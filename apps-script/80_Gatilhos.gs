/**
 * @file Gatilhos instaláveis (spec §4.5).
 *
 * `onChange` da planilha de configuração → limpa `cfg`.
 * `onChange` do cadastro → limpa `cad:idx` e `cfg` (a lista de áreas vem das abas do cadastro).
 * Os handlers são `function` porque o runtime os procura pelo nome.
 */

/**
 * @readonly
 */
const GATILHOS = Object.freeze({
  CONFIG: 'aoMudarConfiguracao',
  CADASTRO: 'aoMudarCadastro',
});

/**
 * Mudança na planilha de configuração.
 * @returns {void}
 */
function aoMudarConfiguracao() {
  cacheRemover([CACHE_CONFIG.CHAVE]);
  logTecnico('info', 'gatilho', 'configuração alterada: cache limpo');
}

/**
 * Mudança no cadastro.
 * @returns {void}
 */
function aoMudarCadastro() {
  cacheRemover([CACHE_CADASTRO.CHAVE, CACHE_CONFIG.CHAVE]);
  logTecnico('info', 'gatilho', 'cadastro alterado: cache limpo');
}

/**
 * Cria os dois gatilhos se faltarem. O do cadastro é recriado se o ID mudou.
 * @param {string} configId
 * @param {string} cadastroId
 * @returns {string[]} O que foi feito (para o resumo da instalação).
 */
const instalarGatilhos = (configId, cadastroId) => {
  const feitos = [];
  const existentes = ScriptApp.getProjectTriggers();
  const garantir = (handler, origemId) => {
    const doHandler = existentes.filter((t) => t.getHandlerFunction() === handler);
    if (doHandler.some((t) => t.getTriggerSourceId() === origemId)) return;
    doHandler.forEach((t) => ScriptApp.deleteTrigger(t));
    ScriptApp.newTrigger(handler).forSpreadsheet(origemId).onChange().create();
    feitos.push(`gatilho ${handler} criado`);
  };
  garantir(GATILHOS.CONFIG, configId);
  garantir(GATILHOS.CADASTRO, cadastroId);
  return feitos;
};
