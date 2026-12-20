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
  avancarVersaoPacote();
  logTecnico('info', 'gatilho', 'configuração alterada: cache limpo');
}

/**
 * Mudança no cadastro.
 * @returns {void}
 */
function aoMudarCadastro() {
  cacheRemover([CACHE_CADASTRO.CHAVE, CACHE_CONFIG.CHAVE]);
  avancarVersaoPacote();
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
  GATILHOS_TEMPO.forEach(({ handler, minutos }) => {
    if (existentes.some((t) => t.getHandlerFunction() === handler)) return;
    ScriptApp.newTrigger(handler).timeBased().everyMinutes(minutos).create();
    feitos.push(`gatilho ${handler} criado (${minutos} min)`);
  });
  return feitos;
};

/**
 * Gatilhos de tempo (6 de 20 permitidos por script, contando os 2 onChange). A fila tem
 * gatilho próprio: não espera retomada de OK nem geração de PDFs (até 2 min) na mesma execução.
 */
const GATILHOS_TEMPO = Object.freeze([
  Object.freeze({ handler: 'gatilhoMinuto', minutos: 1 }),
  Object.freeze({ handler: 'gatilhoFila', minutos: 1 }),
  Object.freeze({ handler: 'gatilhoDezMinutos', minutos: 10 }),
  Object.freeze({ handler: 'gatilhoCincoMinutos', minutos: 5 }),
]);

/**
 * Executa uma tarefa de gatilho sem derrubar as outras; ConfigError vira alerta.
 * @param {string} nome
 * @param {() => void} tarefa
 * @returns {void}
 */
const rodarTarefa = (nome, tarefa) => {
  const inicio = Date.now();
  try {
    tarefa();
  } catch (erro) {
    logErroTecnico('gatilho', `falha em ${nome}`, erro);
    if (erro instanceof ConfigError) {
      try {
        alertarAdmin(obterConfig(), `Gatilho ${nome} parado`, erro.message);
      } catch (erroConfig) {
        logErroTecnico('gatilho', 'alerta impossível: configuração inválida', erroConfig);
      }
    }
  } finally {
    const ms = Date.now() - inicio;
    if (ms > 2000) logTecnico('info', 'gatilho', `${nome} concluído`, { ms });
  }
};

/**
 * A cada minuto: retomar publicações e gerar PDFs individuais.
 * @returns {void}
 */
function gatilhoMinuto() {
  rodarTarefa('retomarPublicacoes', retomarPublicacoes);
  rodarTarefa('gerarPdfsIndividuais', () => gerarPdfsIndividuais(2 * 60 * 1000));
}

/**
 * A cada minuto: enviar a fila de WhatsApp.
 * @returns {void}
 */
function gatilhoFila() {
  rodarTarefa('enviarFila', enviarFila);
}

/**
 * A cada 10 minutos: criar as rodadas de WhatsApp vencidas.
 * @returns {void}
 */
function gatilhoDezMinutos() {
  rodarTarefa('agendarRodadas', agendarRodadas);
}

/**
 * A cada 5 minutos: e-mails ao financeiro e razão social das NFs aceitas no cadastro (coluna B).
 * @returns {void}
 */
function gatilhoCincoMinutos() {
  rodarTarefa('processarEmails', processarEmails);
  rodarTarefa('preencherRazoesNoCadastro', preencherRazoesNoCadastro);
}
