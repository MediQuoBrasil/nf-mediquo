/**
 * @file Gestão: conferência e OK do relatório (spec §9.6, §18.1).
 *
 * `gestao.conferir` {area, relatorio}: confere e devolve a tela de conferência (sem gravar estado).
 * `gestao.ok` {area, relatorio, hash, arquivo, anexos?, justificativa?, novoPrazoNf?}: publica.
 * Depois do primeiro OK, conferir e publicar de novo na mesma vigência só com liberação de um Admin
 * (`gestao.liberarReenvio`, 25_Publicado.gs); o reenvio consome a liberação.
 * `gestao.registrarUpload` {area, status}: registra no Log_Gestão uma planilha recusada no navegador.
 *
 * OK idempotente pelo estado do ciclo, sob lock: mesmo hash já publicado → "já publicado";
 * dois cliques = uma publicação. Etapas: pasta → arquivos (planilha base + relatório normalizado)
 * → valores (um setValues) → fila "NF Disponível" (1ª versão: todos; reenvio: só quem entrou
 * ou mudou de valor) → PUBLICADO.
 * Cada etapa fica marcada em `Ciclos`; se a execução cair depois dos arquivos,
 * o gatilho de minuto (`retomarPublicacoes`) termina o que faltou.
 */

/** Etapas da publicação, em ordem. */
const ETAPAS_OK = Object.freeze(['pasta', 'arquivos', 'valores', 'fila']);

/** Maior planilha aceita no OK (bytes). Base64 de 5 MB ≈ 6,7 M caracteres, dentro do corpo máximo (03_Http). */
const MAX_BYTES_PLANILHA = 5 * 1024 * 1024;

/**
 * Área pedida, se a sessão da gestão tem acesso a ela (IDOR: a lista vem do cadastro).
 * @param {Sessao} sessao
 * @param {unknown} area
 * @returns {string}
 * @throws {ErroPortal} PROIBIDO.
 */
const areaPermitida = (sessao, area) => {
  if (typeof area !== 'string' || !sessao.areas.includes(area)) {
    throw new ErroPortal(CODIGOS_ERRO.PROIBIDO, 'área fora das permitidas da sessão');
  }
  return area;
};

/**
 * Motivo curto para o log a partir de um erro.
 * @param {unknown} erro
 * @returns {string}
 */
const motivoDoErro = (erro) => (erro instanceof ErroPortal ? `${erro.codigo}: ${String(erro.message).slice(0, 120)}` : 'falha interna');

/**
 * `gestao.registrarUpload`: o navegador não conseguiu ler a planilha (formato, fórmula sem valor…).
 * @param {Record<string, unknown>} dados `{area, status}`.
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {{registrado: true}}
 */
const acaoRegistrarUploadPlanilha = (dados, contexto) => {
  const area = areaPermitida(contexto.sessao, dados.area);
  registrarLogGestao(contexto.config, {
    tipo: 'Upload planilha',
    gestor: contexto.sessao.nome,
    area,
    status: `Recusado - ${textoLimpo(dados.status, 150) || 'arquivo ilegível'}`,
    cpf: contexto.sessao.cpf,
    cid: contexto.cid,
    instante: contexto.instante,
  });
  return { registrado: true };
};

/**
 * Ciclo já publicado: novo envio só com liberação de um Admin (pura).
 * @param {CicloDaArea} ciclo
 * @returns {void}
 * @throws {ErroPortal} REENVIO_NAO_LIBERADO.
 */
const exigirReenvioLiberado = (ciclo) => {
  if (ciclo.publicado && !ciclo.registro.reenvioLiberado) {
    throw new ErroPortal(CODIGOS_ERRO.REENVIO_NAO_LIBERADO, 'ciclo publicado sem liberação de reenvio');
  }
};

/**
 * `gestao.conferir`.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {Record<string, unknown>}
 */
const acaoConferirRelatorio = (dados, contexto) => {
  const { sessao, config, indice } = contexto;
  const area = areaPermitida(sessao, dados.area);
  const log = (status) => registrarLogGestao(config, {
    tipo: 'Upload planilha', gestor: sessao.nome, area, status, cpf: sessao.cpf, cid: contexto.cid, instante: contexto.instante,
  });
  try {
    const relatorio = normalizarRelatorioRecebido(dados.relatorio, area, config);
    const ciclo = cicloDaArea(config, area, instanteDoCiclo(config, contexto.instante), lerCiclos(config));
    exigirReenvioLiberado(ciclo);
    const resultado = conferirRelatorio(relatorio, indice, config, ciclo);
    log(resultado.bloqueios.length > 0 ? `Conferido com bloqueio - ${resultado.bloqueios.map((b) => b.codigo).join(', ')}` : 'Sucesso');
    return conferenciaParaTela(resultado, indice);
  } catch (erro) {
    log(`Recusado - ${motivoDoErro(erro)}`);
    throw erro;
  }
};

/** Tipos de arquivo de relatório aceitos (v2/v3 também chegam em CSV, §3.4). */
const MIME_RELATORIO = Object.freeze({
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
});

/** Máximo de arquivos individuais no OK (v2). */
const MAX_ANEXOS_RELATORIO = 300;

/**
 * @typedef {Object} ArquivoRelatorio
 * @property {string} nome
 * @property {number[]} bytes
 * @property {string} mime
 */

/**
 * Lê um arquivo do relatório (`{nome, base64}`): .xlsx com assinatura ZIP ou .csv em texto.
 * @param {unknown} arquivo
 * @param {number} maxBytes
 * @returns {ArquivoRelatorio}
 * @throws {ErroPortal} ARQUIVO_INVALIDO.
 */
const lerArquivoRelatorio = (arquivo, maxBytes) => {
  const a = /** @type {Record<string, unknown>} */ (arquivo || {});
  const nome = textoLimpo(a.nome, 150).replace(/[\\/:*?"<>|]/g, '_');
  const extensao = (/\.(xlsx|csv)$/i.exec(nome) || [])[1];
  if (!extensao) throw new ErroPortal(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'relatório sem extensão .xlsx ou .csv');
  const bytes = bytesDoBase64(a.base64, maxBytes);
  const tipo = extensao.toLowerCase();
  if (tipo === 'xlsx' && ((bytes[0] & 255) !== 0x50 || (bytes[1] & 255) !== 0x4b)) {
    throw new ErroPortal(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'xlsx sem assinatura ZIP');
  }
  if (tipo === 'csv' && bytes.slice(0, 4096).some((b) => b === 0)) throw new ErroPortal(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'csv binário');
  return { nome, bytes, mime: MIME_RELATORIO[tipo] };
};

/**
 * Arquivos enviados junto do OK: o principal (planilha base: xlsx do v1/Pega Plantão ou o geral
 * do v2/v3) e, no v2, os individuais. Soma limitada a MAX_BYTES_PLANILHA.
 * @param {Record<string, unknown>} dados `{arquivo, anexos?}`.
 * @returns {{principal: ArquivoRelatorio, anexos: ArquivoRelatorio[]}}
 * @throws {ErroPortal} ARQUIVO_INVALIDO.
 */
const lerArquivosRelatorio = (dados) => {
  const principal = lerArquivoRelatorio(dados.arquivo, MAX_BYTES_PLANILHA);
  const brutos = Array.isArray(dados.anexos) ? dados.anexos : [];
  if (brutos.length > MAX_ANEXOS_RELATORIO) throw new ErroPortal(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'individuais demais');
  let restante = MAX_BYTES_PLANILHA - principal.bytes.length;
  const anexos = brutos.map((b) => {
    if (restante <= 0) throw new ErroPortal(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'arquivos do relatório acima do limite');
    const arquivo = lerArquivoRelatorio(b, restante);
    restante -= arquivo.bytes.length;
    return arquivo;
  });
  return { principal, anexos };
};

/**
 * `AAAA-MM-DDTHH:MM` (São Paulo) → instante.
 * @param {unknown} texto
 * @returns {number|null}
 */
const lerDataHoraLocal = (texto) => {
  const m = typeof texto === 'string' ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(texto) : null;
  if (!m) return null;
  const hora = { hora: Number(m[4]), minuto: Number(m[5]) };
  if (hora.hora > 23 || hora.minuto > 59) return null;
  return localParaInstante({ ano: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) }, hora);
};

/**
 * Marcos do primeiro OK: congelados (com os horários da fila, para uma mudança de config
 * no meio do ciclo não criar rodadas novas); depois do prazo da NF, só Admin, com novo prazo.
 * @param {ConfigPortal} config
 * @param {CicloDaArea} ciclo
 * @param {Sessao} sessao
 * @param {Record<string, unknown>} dados
 * @param {number} instanteCiclo
 * @returns {Ciclo}
 * @throws {ErroPortal} PRAZO_NF_PASSOU.
 */
const marcosDoPrimeiroOk = (config, ciclo, sessao, dados, instanteCiclo) => {
  const fila = { inicioDiario: config.fila.inicioDiario, criticoHorarios: config.fila.criticoHorarios };
  if (estaAteOMinuto(instanteCiclo, ciclo.marcos.prazoNf)) return { ...ciclo.marcos, fila };
  const novo = lerDataHoraLocal(dados.novoPrazoNf);
  const valido = sessao.admin && novo !== null && novo > instanteCiclo && novo < ciclo.marcos.fimJanelaAtraso;
  if (!valido) throw new ErroPortal(CODIGOS_ERRO.PRAZO_NF_PASSOU, 'OK depois do prazo da NF sem Admin ou sem novo prazo válido');
  return {
    ...ciclo.marcos,
    prazoNf: novo,
    emailNoPrazo: novo + (config.cronograma.emailNoPrazoMinutos * UM_MINUTO_MS),
    fila,
  };
};

/**
 * Valida um reenvio (ciclo já publicado, hash diferente).
 * @param {ConfigPortal} config
 * @param {CicloDaArea} ciclo
 * @param {ResultadoConferencia} conf
 * @param {Record<string, unknown>} dados
 * @param {number} instanteCiclo
 * @returns {string} Justificativa.
 * @throws {ErroPortal}
 */
const validarReenvio = (config, ciclo, conf, dados, instanteCiclo) => {
  if (!estaAteOMinuto(instanteCiclo, ciclo.marcos.prazoNf)) {
    throw new ErroPortal(CODIGOS_ERRO.REENVIO_FORA_DO_PRAZO, 'reenvio depois do prazo da NF');
  }
  const justificativa = textoLimpo(dados.justificativa, LIMITES_RELATORIO.JUSTIFICATIVA);
  if (justificativa === '') throw new ErroPortal(CODIGOS_ERRO.REENVIO_SEM_JUSTIFICATIVA, 'reenvio sem justificativa');
  const atuais = valoresDoCiclo(config, ciclo.chave, ciclo.registro.versao, { semCache: true });
  const novos = new Map(conf.cpfs.map((cpf, i) => [cpf, conf.relatorio.profissionais[i].valorFinalCentavos]));
  const comNf = nfsAceitasDoCiclo(config, ciclo.chave);
  const mudariam = [...comNf].filter((cpf) => {
    const antes = atuais.has(cpf) ? atuais.get(cpf).valorFinalCentavos : null;
    const depois = novos.has(cpf) ? novos.get(cpf) : null;
    return antes !== depois;
  }).map((cpf) => (atuais.has(cpf) ? atuais.get(cpf).nomeCadastro : cpf.slice(0, 3)));
  if (mudariam.length > 0) {
    throw new ErroPortal(CODIGOS_ERRO.REENVIO_BLOQUEADO, 'reenvio muda valor de quem tem NF aceita', { nomes: mudariam });
  }
  return justificativa;
};

/**
 * Linhas de `Valores` de uma versão (só vinculados entram: sem vínculo não aparece para ninguém).
 * @param {RegistroCiclo} registro
 * @param {RelatorioNormalizado} relatorio
 * @param {Array<string|null>} cpfs
 * @param {IndiceCadastro} indice
 * @returns {Array<Omit<RegistroValor, 'linha'|'pdfId'>>}
 */
const linhasDeValores = (registro, relatorio, cpfs, indice) => relatorio.profissionais
  .map((p, i) => ({ p, cpf: cpfs[i] }))
  .filter((x) => x.cpf !== null)
  .map(({ p, cpf }) => {
    const reg = buscarPessoa(indice, cpf).registros.find((r) => r.area === registro.area);
    return {
      ciclo: registro.chave,
      cpf,
      versao: registro.versao,
      nomeRelatorio: p.nomeNoRelatorio,
      nomeCadastro: reg ? reg.nome : '',
      totalCentavos: p.totalCentavos,
      ajustes: p.ajustes,
      valorFinalCentavos: p.valorFinalCentavos,
      detalhe: p.detalhe,
      justificativas: p.justificativas,
    };
  });

/**
 * Executa as etapas que faltam de uma publicação. Chamar dentro do lock.
 * @param {ConfigPortal} config
 * @param {IndiceCadastro} indice
 * @param {RegistroCiclo} inicial
 * @param {{relatorio: RelatorioNormalizado, cpfs: Array<string|null>}} conteudo
 * @param {{principal: ArquivoRelatorio, anexos: ArquivoRelatorio[]}|null} arquivos  Só disponíveis na requisição do OK.
 * @param {number} instante Real.
 * @returns {RegistroCiclo}
 */
const executarEtapasOk = (config, indice, inicial, conteudo, arquivos, instante) => {
  let registro = inicial;
  const feita = (etapa) => registro.etapas.includes(etapa);
  const marcar = (etapa, mudancas) => {
    registro = gravarCiclo(config, { ...registro, ...mudancas, etapas: [...registro.etapas, etapa] });
  };
  if (!feita('pasta')) marcar('pasta', { pastaId: pastaDoCiclo(config, registro.area, registro.marcos).getId() });
  if (!feita('arquivos')) {
    if (arquivos === null) throw new ErroPortal(CODIGOS_ERRO.CONFERENCIA_MUDOU, 'retomada sem os arquivos: refazer o OK');
    const base = subpastaDoCiclo(registro.pastaId, PASTAS_CICLO.BASE);
    const { principal } = arquivos;
    const planilha = salvarArquivo(base, principal.bytes, principal.mime, `v${registro.versao} - ${principal.nome}`);
    arquivos.anexos.forEach((a) => salvarArquivo(base, a.bytes, a.mime, `v${registro.versao} - individual - ${a.nome}`));
    const json = salvarArquivo(
      base,
      Utilities.newBlob(JSON.stringify(conteudo)).getBytes(),
      'application/json',
      `_relatorio-normalizado-v${registro.versao}.json`,
    );
    marcar('arquivos', { arquivoBaseId: planilha.getId(), relatorioId: json.getId() });
  }
  if (!feita('valores')) {
    const existentes = valoresDoCiclo(config, registro.chave, registro.versao, { semCache: true });
    if (existentes.size === 0) gravarValores(config, linhasDeValores(registro, conteudo.relatorio, conteudo.cpfs, indice));
    marcar('valores', {});
  }
  if (!feita('fila')) {
    criarRodadaOk(config, indice, registro, instante);
    marcar('fila', {});
  }
  registro = gravarCiclo(config, {
    ...registro, publicacao: PUBLICACAO.PUBLICADO, okEm: registro.okEm === null ? instante : registro.okEm,
  });
  avancarVersaoPacote();
  return registro;
};

/**
 * `gestao.ok`.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {Record<string, unknown>}
 * @throws {ErroPortal}
 */
const acaoPublicarRelatorio = (dados, contexto) => {
  const { sessao, config, indice } = contexto;
  const area = areaPermitida(sessao, dados.area);
  const relatorio = normalizarRelatorioRecebido(dados.relatorio, area, config);
  if (dados.hash !== hashRelatorio(relatorio)) throw new ErroPortal(CODIGOS_ERRO.CONFERENCIA_MUDOU, 'hash diferente do conferido');
  const arquivos = lerArquivosRelatorio(dados);
  const instanteCiclo = instanteDoCiclo(config, contexto.instante);
  const logOk = (status) => registrarLogGestao(config, {
    tipo: 'OK', gestor: sessao.nome, area, status, cpf: sessao.cpf, cid: contexto.cid, instante: contexto.instante,
  });

  return comLockDoScript('gestao.ok', () => {
    const ciclo = cicloDaArea(config, area, instanteCiclo, lerCiclos(config));
    const conf = conferirRelatorio(relatorio, indice, config, ciclo);
    if (conf.bloqueios.length > 0) throw new ErroPortal(CODIGOS_ERRO.OK_BLOQUEADO, 'conferência com bloqueios', { bloqueios: conf.bloqueios });
    const atual = ciclo.registro;
    const conteudo = { relatorio, cpfs: conf.cpfs };

    if (atual && atual.hash === conf.hash && atual.publicacao === PUBLICACAO.PUBLICADO) {
      return { jaPublicado: true, versao: atual.versao, ciclo: cicloPublico(ciclo) };
    }
    if (atual && atual.publicacao === PUBLICACAO.PUBLICANDO && atual.hash !== conf.hash) {
      throw new ErroPortal(CODIGOS_ERRO.PUBLICACAO_EM_ANDAMENTO, 'outra publicação em curso');
    }
    /** @type {RegistroCiclo} */
    let registro;
    let status = 'Sucesso';
    if (atual && atual.publicacao === PUBLICACAO.PUBLICANDO) {
      registro = atual;
      status = 'Sucesso - retomado';
    } else if (atual) {
      exigirReenvioLiberado(ciclo);
      const justificativa = validarReenvio(config, ciclo, conf, dados, instanteCiclo);
      registro = gravarCiclo(config, {
        ...atual,
        publicacao: PUBLICACAO.PUBLICANDO,
        versao: atual.versao + 1,
        hash: conf.hash,
        etapas: [],
        okPor: sessao.nome,
        reenvioLiberado: null,
      });
      status = `Sucesso - reenvio v${registro.versao} (liberado por ${atual.reenvioLiberado.por}): ${justificativa}`;
    } else {
      const marcos = marcosDoPrimeiroOk(config, ciclo, sessao, dados, instanteCiclo);
      if (marcos.prazoNf !== ciclo.marcos.prazoNf) status = `Sucesso - Admin, novo prazo NF ${formatarInstante(marcos.prazoNf)}`;
      else if (!estaAteOMinuto(instanteCiclo, ciclo.marcos.prazoRelatorio)) status = 'Sucesso - depois do prazo do relatório';
      registro = gravarCiclo(config, {
        chave: ciclo.chave,
        area,
        mesRef: marcos.chave,
        modelo: relatorio.modelo,
        marcos,
        publicacao: PUBLICACAO.PUBLICANDO,
        versao: 1,
        okEm: null,
        okPor: sessao.nome,
        hash: conf.hash,
        arquivoBaseId: '',
        pastaId: '',
        etapas: [],
        relatorioId: '',
        reenvioLiberado: null,
        linha: 0,
      });
    }
    const final = executarEtapasOk(config, indice, registro, conteudo, arquivos, contexto.instante);
    logOk(status);
    const publicado = cicloDaArea(config, area, instanteCiclo, new Map([[final.chave, final]]));
    return { publicado: true, versao: final.versao, ciclo: cicloPublico(publicado) };
  });
};

/**
 * Gatilho: termina publicações que caíram depois de salvar os arquivos.
 * @returns {void}
 */
const retomarPublicacoes = () => {
  const config = obterConfig();
  const pendentes = [...lerCiclos(config).values()]
    .filter((r) => r.publicacao === PUBLICACAO.PUBLICANDO && r.etapas.includes('arquivos') && chaveDoModo(config, r.chave));
  if (pendentes.length === 0) return;
  const indice = obterIndiceCadastro(config);
  comLockDoScript('ok.retomar', () => {
    pendentes.forEach((r) => {
      const atual = lerCiclos(config).get(r.chave);
      if (!atual || atual.publicacao !== PUBLICACAO.PUBLICANDO) return;
      const conteudo = JSON.parse(DriveApp.getFileById(atual.relatorioId).getBlob().getDataAsString());
      executarEtapasOk(config, indice, atual, conteudo, null, Date.now());
      logTecnico('info', 'ok', 'publicação retomada', { chave: atual.chave, versao: atual.versao });
    });
  });
};
