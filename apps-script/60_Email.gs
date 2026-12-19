/**
 * @file E-mails ao financeiro (spec §13) e alertas ao Admin.
 *
 * Um e-mail por área e tipo. Gatilho de 5 min envia os vencidos (relógio do ciclo):
 *  - `no_prazo` (prazo da NF + N min): planilha base + NFs aceitas no prazo + todos os PDFs
 *    individuais. Sempre enviado;
 *  - `atrasados` (último dia, 23:59): planilha base + NFs aceitas na janela de atraso + PDFs
 *    individuais dos atrasados. Só se houver nota.
 * Quarentena nunca entra. Anexos ≤ 24 MB por mensagem; acima disso, partes "(1/2)", "(2/2)"
 * (a parte 1 leva a planilha e os PDFs individuais). Todo corpo traz o link da pasta do ciclo.
 * No máximo uma vez: `ENVIANDO` sem `ENVIADO` (execução caiu no meio) vira alerta, sem reenvio.
 * Modo teste: vai para `email.alerta`, com "[TESTE]" no assunto.
 */

/**
 * @readonly
 */
const EMAIL = Object.freeze({
  MAX_BYTES: 24 * 1024 * 1024,
  SITUACOES: Object.freeze({
    ENVIANDO: 'ENVIANDO', ENVIADO: 'ENVIADO', ERRO: 'ERRO', SEM_NOTAS: 'SEM_NOTAS',
  }),
  CACHE_ALERTA: 'alerta:',
});

/**
 * Alerta ao Admin, no máximo um por assunto a cada hora. Nunca lança.
 * @param {ConfigPortal} config
 * @param {string} assunto
 * @param {string} corpo
 * @returns {void}
 */
const alertarAdmin = (config, assunto, corpo) => {
  try {
    const chave = `${EMAIL.CACHE_ALERTA}${bytesParaHex(sha256Bytes(utf8Bytes(assunto))).slice(0, 16)}`;
    if (cacheLerJson(chave) !== null) return;
    MailApp.sendEmail({ to: config.email.alerta.join(','), subject: `[Portal NF] ${assunto}`, body: corpo });
    cacheGravarJson(chave, true, 3600);
  } catch (erro) {
    logErroTecnico('email', 'falha ao enviar alerta', erro, { assunto });
  }
};

/**
 * "dia 26 às 18h" (ou "18h30").
 * @param {number} instante
 * @returns {string}
 */
const textoPrazoNf = (instante) => {
  const p = partesLocais(instante);
  return `dia ${p.dia} às ${p.hora}h${p.minuto ? doisDigitos(p.minuto) : ''}`;
};

/**
 * Preenche um template (placeholders já validados na configuração).
 * @param {string} texto
 * @param {Record<string, string>} valores
 * @returns {string}
 */
const preencherTemplate = (texto, valores) => texto.replace(/\{([a-z_]+)\}/g, (trecho, nome) => (
  Object.prototype.hasOwnProperty.call(valores, nome) ? valores[nome] : trecho
));

/**
 * Divide os anexos em partes de até 24 MB, mantendo a ordem (a parte 1 começa pelos fixos).
 * @param {Array<{bytes: number}>} anexos
 * @param {number} maxBytes
 * @returns {number[][]} Índices por parte.
 */
const dividirAnexos = (anexos, maxBytes) => anexos.reduce((partes, anexo, i) => {
  const atual = partes[partes.length - 1];
  const usados = atual.reduce((acc, j) => acc + anexos[j].bytes, 0);
  if (atual.length > 0 && usados + anexo.bytes > maxBytes) partes.push([i]);
  else atual.push(i);
  return partes;
}, [[]]);

/**
 * @param {ConfigPortal} config
 * @returns {Map<string, {situacao: string, linha: number}>}
 */
const lerEmails = (config) => new Map(lerTabela(abaEstado(config, ABAS_ESTADO.EMAILS), ABAS_ESTADO.EMAILS)
  .map((l) => [String(l.valores[0]), { situacao: String(l.valores[5]), linha: l.linha }]));

/**
 * Grava (inclui ou atualiza) a linha de um e-mail.
 * @param {ConfigPortal} config
 * @param {{chave: string, ciclo: string, area: string, tipo: string, parte: string, situacao: string, enviadoEm: number|null,
 *   anexos: number, bytes: number}} r
 * @param {number} linha 0 = nova.
 * @returns {number} Linha.
 */
const gravarEmail = (config, r, linha) => {
  const aba = abaEstado(config, ABAS_ESTADO.EMAILS);
  const valores = [r.chave, r.ciclo, r.area, r.tipo, r.parte, r.situacao, 1, celulaData(r.enviadoEm), r.anexos, r.bytes];
  if (linha > 0) {
    regravarLinhas(aba, [{ linha, valores }]);
    return linha;
  }
  anexarLinhas(aba, [valores]);
  return aba.getLastRow();
};

/**
 * Anexos e pendentes de um e-mail.
 * @param {ConfigPortal} config
 * @param {RegistroCiclo} ciclo
 * @param {string} tipo 'no_prazo' | 'atrasados'.
 * @returns {{anexos: GoogleAppsScript.Base.Blob[], tamanhos: number[], notas: number, pendentes: string[]}}
 */
const montarAnexosEmail = (config, ciclo, tipo) => {
  const janela = tipo === 'no_prazo' ? 'NO_PRAZO' : 'ATRASO';
  const nfs = lerNfs(config).filter((n) => n.ciclo === ciclo.chave && n.situacao === SITUACOES_NF.ACEITA);
  const daJanela = nfs.filter((n) => n.janela === janela);
  const valores = [...valoresDoCiclo(config, ciclo.chave, ciclo.versao, { semCache: true }).values()].filter((v) => v.valorFinalCentavos > 0);
  const comNf = new Set(nfs.map((n) => n.cpf));
  const atrasados = new Set(daJanela.map((n) => n.cpf));
  const individuais = valores.filter((v) => v.pdfId !== '' && (tipo === 'no_prazo' || atrasados.has(v.cpf)));
  const blobs = [
    DriveApp.getFileById(ciclo.arquivoBaseId).getBlob(),
    ...individuais.map((v) => DriveApp.getFileById(v.pdfId).getBlob()),
    ...daJanela.map((n) => DriveApp.getFileById(n.arquivoId).getBlob()),
  ];
  return {
    anexos: blobs,
    tamanhos: blobs.map((b) => b.getBytes().length),
    notas: daJanela.length,
    pendentes: valores.filter((v) => !comNf.has(v.cpf)).map((v) => v.nomeCadastro || v.nomeRelatorio).sort(),
  };
};

/**
 * Envia um tipo de e-mail de um ciclo (todas as partes).
 * @param {ConfigPortal} config
 * @param {RegistroCiclo} ciclo
 * @param {string} tipo
 * @param {Map<string, {situacao: string, linha: number}>} registros
 * @returns {void}
 */
const enviarEmailDoCiclo = (config, ciclo, tipo, registros) => {
  const base = `${ciclo.chave}|${tipo}`;
  const {
    anexos, tamanhos, notas, pendentes,
  } = montarAnexosEmail(config, ciclo, tipo);
  if (tipo === 'atrasados' && notas === 0) {
    gravarEmail(config, {
      chave: `${base}|1`,
      ciclo: ciclo.chave,
      area: ciclo.area,
      tipo,
      parte: '1/1',
      situacao: EMAIL.SITUACOES.SEM_NOTAS,
      enviadoEm: null,
      anexos: 0,
      bytes: 0,
    }, 0);
    return;
  }
  const m = ciclo.marcos;
  const valores = {
    area: ciclo.area,
    mes: `${m.mesReferencia.nome} (${formatarDataCivil(m.vigenciaInicio)} a ${formatarDataCivil(m.vigenciaFim)})`,
    inicio: formatarDataCivil(m.vigenciaInicio),
    fim: formatarDataCivil(m.vigenciaFim),
    pendentes: pendentes.length > 0 ? pendentes.join('\n') : config.email.textoSemPendentes,
    prazo_nf: textoPrazoNf(m.prazoNf),
  };
  const template = config.templatesEmail[tipo];
  const partes = dividirAnexos(tamanhos.map((bytes) => ({ bytes })), EMAIL.MAX_BYTES);
  const link = `\n\nPasta do ciclo: https://drive.google.com/drive/folders/${ciclo.pastaId}`;
  partes.forEach((indices, p) => {
    const parte = `${p + 1}/${partes.length}`;
    const chave = `${base}|${p + 1}`;
    if (registros.has(chave)) return;
    const resumo = {
      chave, ciclo: ciclo.chave, area: ciclo.area, tipo, parte, anexos: indices.length, bytes: indices.reduce((a, i) => a + tamanhos[i], 0),
    };
    const linha = gravarEmail(config, { ...resumo, situacao: EMAIL.SITUACOES.ENVIANDO, enviadoEm: null }, 0);
    try {
      const sufixo = partes.length > 1 ? ` (${parte})` : '';
      MailApp.sendEmail({
        to: destinatariosEmail(config).join(','),
        subject: `${config.teste.ativo ? '[TESTE] ' : ''}${preencherTemplate(template.assunto, valores)}${sufixo}`,
        body: `${preencherTemplate(template.corpo, valores)}${link}`,
        attachments: indices.map((i) => anexos[i]),
      });
      gravarEmail(config, { ...resumo, situacao: EMAIL.SITUACOES.ENVIADO, enviadoEm: Date.now() }, linha);
    } catch (erro) {
      gravarEmail(config, { ...resumo, situacao: EMAIL.SITUACOES.ERRO, enviadoEm: null }, linha);
      logErroTecnico('email', 'falha ao enviar e-mail ao financeiro', erro, { chave });
      const corpoAlerta = `Falha ao enviar ${chave}. Envie manualmente a partir da pasta do ciclo.${link}`;
      alertarAdmin(config, `E-mail não enviado: ${ciclo.area} ${tipo}`, corpoAlerta);
    }
  });
};

/**
 * Gatilho (5 min): e-mails vencidos de cada ciclo publicado do modo atual.
 * @returns {void}
 */
const processarEmails = () => {
  const config = obterConfig();
  const instanteCiclo = instanteDoCiclo(config, Date.now());
  const vencidos = ciclosPublicadosDoModo(config).flatMap((c) => [
    ['no_prazo', c.marcos.emailNoPrazo], ['atrasados', c.marcos.emailAtrasados],
  ].filter(([, marco]) => instanteCiclo >= marco).map(([tipo]) => ({ c, tipo })));
  if (vencidos.length === 0) return;
  const registros = lerEmails(config);
  const pendentes = vencidos.filter(({ c, tipo }) => ![...registros.keys()].some((k) => k.startsWith(`${c.chave}|${tipo}|`)));
  registros.forEach((r, chave) => {
    if (r.situacao === EMAIL.SITUACOES.ENVIANDO) {
      alertarAdmin(config, `E-mail sem confirmação: ${chave}`, 'Confira na caixa de enviados se saiu; não haverá reenvio automático.');
    }
  });
  pendentes.forEach(({ c, tipo }) => {
    const { faltam } = gerarPdfsDoCiclo(config, c, Date.now() + (2 * 60 * 1000));
    if (faltam > 0) return;
    comLockDoScript(`email.${c.chave}.${tipo}`, () => {
      const atuais = lerEmails(config);
      if ([...atuais.keys()].some((k) => k.startsWith(`${c.chave}|${tipo}|`))) return;
      enviarEmailDoCiclo(config, c, tipo, atuais);
    });
  });
};
