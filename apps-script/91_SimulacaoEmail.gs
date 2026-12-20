/**
 * @file Simulação do e-mail de atrasados (só para conferir layout, texto e anexos).
 *
 * Como usar: preencha SIMULACAO_EMAIL abaixo, selecione `simularEmailAtrasados` no editor e
 * clique em Executar. O Registro de execução mostra o que foi montado.
 *
 * Garantias:
 *  - Vai SEMPRE e só para `email.alerta`, com "[SIMULAÇÃO]" no assunto (nunca ao financeiro),
 *    em qualquer modo (teste ou produção).
 *  - Não grava nada nas abas de estado (Emails, NFs, Fila): o e-mail real de atrasados do
 *    ciclo continua pendente e sai normalmente no horário.
 *  - Não dispara WhatsApp.
 *  - Única escrita possível: PDFs individuais que ainda não existam são gerados (o gatilho
 *    os geraria de qualquer forma antes do e-mail real).
 *
 * Usa o ciclo PUBLICADO mais recente da área no modo atual (teste.ativo). Monta como o real:
 * planilha base + ZIP dos relatórios individuais dos "atrasados" + NF(s). Aqui, os atrasados
 * são os profissionais listados em `profissionais` (ou o primeiro em ordem alfabética), e a NF
 * é o arquivo do Drive em `nfUrl` (opcional; sem ela, o e-mail sai sem NF, só para ver o resto).
 */

/**
 * Parâmetros da simulação. Edite aqui antes de executar.
 * @readonly
 * @type {{area: string, mesRef: string, nfUrl: string, profissionais: string[]}}
 */
const SIMULACAO_EMAIL = Object.freeze({
  /** Área exatamente como na configuração (ex.: 'Psicologia', 'Clínica geral'). */
  area: 'Psicologia',
  /** `AAAA-MM` para escolher um ciclo específico; '' = o publicado mais recente. */
  mesRef: '',
  /** URL (ou ID) de um PDF no Drive para anexar como NF atrasada; '' = sem NF. */
  nfUrl: '',
  /** Nomes (como no cadastro ou no relatório) dos "atrasados"; [] = o primeiro em ordem alfabética. */
  profissionais: [],
});

/**
 * Extrai o ID de um arquivo do Drive de uma URL (`/d/ID/`, `?id=ID`) ou de um ID puro (puro).
 * @param {string} entrada
 * @returns {string} '' quando não reconhece.
 */
const idArquivoDrive = (entrada) => {
  const texto = String(entrada ?? '').trim();
  if (/^[\w-]{20,}$/.test(texto)) return texto;
  const achado = texto.match(/\/d\/([\w-]{20,})/) || texto.match(/[?&]id=([\w-]{20,})/);
  return achado ? achado[1] : '';
};

/**
 * Ciclo publicado da área no modo atual (o mais recente, ou o do `mesRef`).
 * @param {ConfigPortal} config
 * @param {string} area
 * @param {string} mesRef
 * @returns {RegistroCiclo|null}
 */
const cicloParaSimulacao = (config, area, mesRef) => ciclosPublicadosDoModo(config)
  .filter((c) => c.area === area && (mesRef === '' || c.mesRef === mesRef))
  .sort((a, b) => (b.mesRef.localeCompare(a.mesRef)) || (b.versao - a.versao))[0] || null;

/**
 * Profissionais que farão o papel de atrasados (puro).
 * @param {RegistroValor[]} valores Só os com valor > 0 e PDF.
 * @param {string[]} nomes
 * @returns {{escolhidos: RegistroValor[], naoEncontrados: string[]}}
 */
const atrasadosSimulados = (valores, nomes) => {
  const nomeDe = (v) => v.nomeCadastro || v.nomeRelatorio;
  if (nomes.length === 0) {
    const primeiro = [...valores].sort((a, b) => nomeDe(a).localeCompare(nomeDe(b)))[0];
    return { escolhidos: primeiro ? [primeiro] : [], naoEncontrados: [] };
  }
  const alvo = nomes.map((n) => ({ original: n, normal: normalizarNomeComparacao(n) }));
  const casa = (v, n) => [v.nomeCadastro, v.nomeRelatorio].some((x) => x && normalizarNomeComparacao(x) === n.normal);
  return {
    escolhidos: valores.filter((v) => alvo.some((n) => casa(v, n))),
    naoEncontrados: alvo.filter((n) => !valores.some((v) => casa(v, n))).map((n) => n.original),
  };
};

/**
 * Executa a simulação do e-mail de atrasados (ver @file).
 * @returns {void}
 * @throws {Error} Configuração da simulação inválida, ciclo inexistente ou PDFs ainda em geração.
 */
const simularEmailAtrasados = () => {
  const inicio = Date.now();
  const config = obterConfig();
  const { area, mesRef, nfUrl } = SIMULACAO_EMAIL;
  const ciclo = cicloParaSimulacao(config, area, mesRef);
  if (!ciclo) {
    throw new Error(`Nenhum ciclo publicado de "${area}"${mesRef ? ` em ${mesRef}` : ''} no modo `
      + `${config.teste.ativo ? 'teste' : 'produção'}. Confira SIMULACAO_EMAIL.area/mesRef e teste.ativo.`);
  }
  const nfId = nfUrl.trim() === '' ? '' : idArquivoDrive(nfUrl);
  if (nfUrl.trim() !== '' && nfId === '') throw new Error('SIMULACAO_EMAIL.nfUrl não parece uma URL/ID de arquivo do Drive.');

  const { faltam } = gerarPdfsDoCiclo(config, ciclo, Date.now() + (2 * 60 * 1000));
  if (faltam > 0) throw new Error(`Ainda faltam ${faltam} PDFs individuais; execute de novo para continuar gerando.`);

  const valores = [...valoresDoCiclo(config, ciclo.chave, ciclo.versao, { semCache: true }).values()]
    .filter((v) => v.valorFinalCentavos > 0);
  const { escolhidos, naoEncontrados } = atrasadosSimulados(valores.filter((v) => v.pdfId !== ''), SIMULACAO_EMAIL.profissionais);
  if (naoEncontrados.length > 0) throw new Error(`Profissionais não encontrados no ciclo: ${naoEncontrados.join(', ')}`);
  if (escolhidos.length === 0) throw new Error('O ciclo não tem profissional com PDF individual para simular.');

  const comNf = new Set(lerNfs(config)
    .filter((n) => n.ciclo === ciclo.chave && n.situacao === SITUACOES_NF.ACEITA).map((n) => n.cpf));
  escolhidos.forEach((v) => comNf.add(v.cpf));
  const pendentes = valores.filter((v) => !comNf.has(v.cpf)).map((v) => v.nomeCadastro || v.nomeRelatorio).sort();

  const anexos = [
    DriveApp.getFileById(ciclo.arquivoBaseId).getBlob(),
    zipIndividuais(ciclo, 'atrasados', escolhidos.map((v) => DriveApp.getFileById(v.pdfId).getBlob())),
    ...(nfId ? [DriveApp.getFileById(nfId).getBlob()] : []),
  ];
  const partes = dividirAnexos(anexos.map((b) => ({ bytes: b.getBytes().length })), EMAIL.MAX_BYTES);
  const template = config.templatesEmail.atrasados;
  const valoresTemplate = valoresTemplateEmail(config, ciclo, pendentes);
  const corpo = preencherTemplate(template.corpo, valoresTemplate);
  const assunto = `[SIMULAÇÃO] ${preencherTemplate(template.assunto, valoresTemplate)}`;

  partes.forEach((indices, p) => {
    const sufixo = partes.length > 1 ? ` (${p + 1}/${partes.length})` : '';
    MailApp.sendEmail({
      to: config.email.alerta.join(','),
      subject: `${assunto}${sufixo}`,
      body: corpo,
      htmlBody: corpoHtmlEmail(corpo),
      attachments: indices.map((i) => anexos[i]),
    });
  });

  const resumo = {
    ciclo: ciclo.chave,
    versao: ciclo.versao,
    atrasadosSimulados: escolhidos.length,
    comNf: nfId !== '',
    anexos: anexos.length,
    partes: partes.length,
    pendentes: pendentes.length,
    ms: Date.now() - inicio,
  };
  logTecnico('info', 'email', 'simulação do e-mail de atrasados enviada', resumo);
  console.log(`Simulação enviada para ${config.email.alerta.length} endereço(s) de email.alerta.`, JSON.stringify(resumo));
};
