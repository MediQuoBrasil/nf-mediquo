/**
 * @file Logs de negócio na planilha "Portal NF · Logs" (spec §4.4 e §14).
 *
 * `Log_{Área}`: A Tipo · B Data/hora · C Quem · D Resultado · E Profissional · F CPF · G ID de correlação
 * `Log_Gestão`: A Tipo · B Data/hora · C Gestor · D Área · E Status · F CPF · G ID de correlação
 * `Log_Falhas_Sistema`: cabeçalho criado aqui; gravação nos incrementos de upload.
 *
 * `appendRow` é atômico para inclusões concorrentes (dispensa lock). Aba que faltar é criada.
 * Falha ao registrar nunca derruba a operação: vai para o log técnico com o mesmo cid.
 * CPF em texto claro é risco assumido (D5).
 */

/**
 * @readonly
 */
const ABAS_LOG = Object.freeze({
  PREFIXO_AREA: 'Log_',
  GESTAO: 'Log_Gestão',
  FALHAS: 'Log_Falhas_Sistema',
});

/**
 * Cabeçalho e coluna de data (1-based) de cada tipo de aba.
 * @readonly
 */
const MODELOS_ABA_LOG = Object.freeze({
  AREA: Object.freeze({
    cabecalho: ['Tipo', 'Data/hora', 'Quem', 'Resultado', 'Profissional', 'CPF', 'ID de correlação'],
    colunaData: 2,
  }),
  GESTAO: Object.freeze({
    cabecalho: ['Tipo', 'Data/hora', 'Gestor', 'Área', 'Status', 'CPF', 'ID de correlação'],
    colunaData: 2,
  }),
  FALHAS: Object.freeze({
    cabecalho: ['Data/hora', 'Tipo de upload', 'Área', 'Quem', 'Nome', 'Etapa', 'Código e mensagem', 'ID de correlação', 'Tentativas'],
    colunaData: 1,
  }),
});

/**
 * Textos da coluna Resultado/Status para login.
 * @readonly
 */
const RESULTADOS_LOGIN = Object.freeze({
  SUCESSO_AREA: '',
  SUCESSO_GESTAO: 'Sucesso',
  FALHA: 'Falha - credencial inválida',
  BLOQUEADO: 'Bloqueado',
});

/**
 * @param {string} area
 * @returns {string}
 */
const nomeAbaLogArea = (area) => `${ABAS_LOG.PREFIXO_AREA}${area}`;

/**
 * Escreve cabeçalho, congela a 1ª linha e formata a coluna de data.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba Vazia.
 * @param {{cabecalho: string[], colunaData: number}} modelo
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
const formatarAbaLog = (aba, modelo) => {
  aba.getRange(1, 1, 1, modelo.cabecalho.length).setValues([modelo.cabecalho]).setFontWeight('bold');
  aba.setFrozenRows(1);
  aba.getRange(2, modelo.colunaData, aba.getMaxRows() - 1, 1).setNumberFormat('dd/mm/yyyy hh:mm:ss');
  return aba;
};

/**
 * Aba de log, criada com cabeçalho congelado e formato de data se faltar.
 * Duas execuções criando a mesma aba ao mesmo tempo: a segunda relê a da primeira.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} nome
 * @param {{cabecalho: string[], colunaData: number}} modelo
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
const garantirAbaLog = (ss, nome, modelo) => {
  const existente = ss.getSheetByName(nome);
  if (existente) return existente;
  try {
    return formatarAbaLog(ss.insertSheet(nome), modelo);
  } catch (erro) {
    const criadaPorOutra = ss.getSheetByName(nome);
    if (criadaPorOutra) return criadaPorOutra;
    throw erro;
  }
};

/**
 * Inclui linhas em abas de log. Nunca lança.
 * @param {ConfigPortal} config
 * @param {Array<{aba: string, modelo: {cabecalho: string[], colunaData: number}, valores: unknown[]}>} itens
 * @param {string} cid
 * @returns {void}
 */
const anexarLogs = (config, itens, cid) => {
  if (itens.length === 0) return;
  try {
    const ss = SpreadsheetApp.openById(config.planilhas.logsId);
    itens.forEach((item) => garantirAbaLog(ss, item.aba, item.modelo).appendRow(item.valores.map(celulaSegura)));
  } catch (erro) {
    logErroTecnico('log-negocio', 'falha ao registrar log de negócio', erro, {
      cid, abas: itens.map((i) => i.aba),
    });
  }
};

/**
 * @typedef {Object} EventoLoginArea
 * @property {string} quem       'Profissional' | 'Contabilidade' | '' (antes da escolha).
 * @property {string} resultado  Um de RESULTADOS_LOGIN.
 * @property {string} nome
 * @property {string} cpf
 * @property {string} cid
 * @property {number} instante
 */

/**
 * Registra o mesmo evento de login no log de cada área informada.
 * @param {ConfigPortal} config
 * @param {string[]} areas
 * @param {EventoLoginArea} evento
 * @returns {void}
 */
const registrarLoginAreas = (config, areas, evento) => anexarLogs(config, areas.map((area) => ({
  aba: nomeAbaLogArea(area),
  modelo: MODELOS_ABA_LOG.AREA,
  valores: ['Login', new Date(evento.instante), evento.quem, evento.resultado, evento.nome,
    celulaTextoDigitos(evento.cpf), evento.cid],
})), evento.cid);

/**
 * @typedef {Object} EventoGestao
 * @property {string} tipo     'Login' | 'Upload planilha' | 'OK' | 'Desbloqueio'.
 * @property {string} gestor   Nome ('' quando não identificado) ou e-mail (menu da planilha).
 * @property {string} area     Área, lista de áreas ou 'Admin'.
 * @property {string} status
 * @property {string} cpf      CPF do gestor (login) ou do desbloqueado.
 * @property {string} cid
 * @property {number} instante
 */

/**
 * @param {ConfigPortal} config
 * @param {EventoGestao} evento
 * @returns {void}
 */
const registrarLogGestao = (config, evento) => anexarLogs(config, [{
  aba: ABAS_LOG.GESTAO,
  modelo: MODELOS_ABA_LOG.GESTAO,
  valores: [evento.tipo, new Date(evento.instante), evento.gestor, evento.area, evento.status,
    celulaTextoDigitos(evento.cpf), evento.cid],
}], evento.cid);

/**
 * Textos da coluna Resultado para upload de NF (§4.4).
 * @readonly
 */
const RESULTADOS_UPLOAD = Object.freeze({
  SUCESSO: 'Sucesso',
  SUCESSO_ATRASO: 'Sucesso - atraso',
  NAO_CANCELADA: 'Recusado - não é cancelada',
  NAO_NFSE: 'Recusado - arquivo não é NFS-e',
  JA_RECEBIDA: 'Recusado - NF já recebida',
  REPETIDA: 'Recusado - NF repetida',
  CANCELADA_SEM_TRAVA: 'Recusado - NF cancelada',
  FORA_DO_PRAZO: 'Recusado - envio fechado',
  SEM_VALOR: 'Recusado - sem valor no ciclo',
  VALOR_MUDOU: 'Recusado - valor desatualizado',
  OUTRA_AREA: 'Recusado - NF de outra área',
});

/**
 * Upload de NF no log da área (coluna Tipo = "Upload").
 * @param {ConfigPortal} config
 * @param {string} area
 * @param {EventoLoginArea} evento `resultado` livre (ver RESULTADOS_UPLOAD).
 * @returns {void}
 */
const registrarUploadArea = (config, area, evento) => anexarLogs(config, [{
  aba: nomeAbaLogArea(area),
  modelo: MODELOS_ABA_LOG.AREA,
  valores: ['Upload', new Date(evento.instante), evento.quem, evento.resultado, evento.nome,
    celulaTextoDigitos(evento.cpf), evento.cid],
}], evento.cid);

/**
 * @typedef {Object} EventoFalhaSistema
 * @property {string} tipoUpload  'NF' | 'Planilha'.
 * @property {string} area
 * @property {string} quem
 * @property {string} nome
 * @property {string} etapa
 * @property {string} codigoMensagem
 * @property {string} cid
 * @property {number} tentativas
 * @property {number} instante
 */

/**
 * Falha de sistema (nunca aparece como "Falha - …" no log da área).
 * @param {ConfigPortal} config
 * @param {EventoFalhaSistema} e
 * @returns {void}
 */
const registrarFalhaSistema = (config, e) => anexarLogs(config, [{
  aba: ABAS_LOG.FALHAS,
  modelo: MODELOS_ABA_LOG.FALHAS,
  valores: [new Date(e.instante), e.tipoUpload, e.area, e.quem, e.nome, e.etapa, e.codigoMensagem.slice(0, 300), e.cid, e.tentativas],
}], e.cid);
