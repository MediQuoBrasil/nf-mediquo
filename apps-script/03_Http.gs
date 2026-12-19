/**
 * @file Entrada do Web App: valida a requisição e despacha a ação.
 *
 * POST (corpo JSON, enviado como text/plain pelo navegador para evitar preflight CORS):
 *   `{acao, dados, cid}`
 *   - `acao`: nome registrado em `obterAcoes` (ex.: 'sistema.ping').
 *   - `dados`: objeto da ação (opcional).
 *   - `cid`: ID de correlação (UUID) gerado pelo navegador, só para log.
 * GET: diagnóstico simples (abrir a URL /exec no navegador mostra a hora do servidor).
 *
 * Sempre responde 200; o resultado vai no corpo `{ok, codigo, dados|mensagem}`.
 * Nada do que chega é confiável: identidade e permissões virão da sessão
 * validada no servidor (incremento 1). O instante é sempre o relógio do Apps Script.
 */

/**
 * @readonly
 */
const HTTP_LIMITES = Object.freeze({
  CORPO_MAX_CHARS: 7 * 1024 * 1024,
});

/**
 * @readonly
 */
const PADROES_REQUISICAO = Object.freeze({
  ACAO: /^[a-z]+(\.[a-z][A-Za-z]*)+$/,
  CID: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
});

/**
 * @typedef {Object} Requisicao
 * @property {string} acao
 * @property {Record<string, unknown>} dados
 * @property {string} cid
 */

/**
 * @typedef {Object} ContextoAcao
 * @property {string} cid       ID de correlação.
 * @property {number} instante  Relógio do Apps Script no recebimento (ms).
 */

/**
 * @typedef {Object} Resposta
 * @property {boolean} ok
 * @property {string} codigo
 * @property {unknown} [dados]
 * @property {string} [mensagem] Segura para o usuário final.
 */

/**
 * Entrada POST do Web App. Declarada como `function` porque o runtime a procura pelo nome.
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  return responderJson(tratarRequisicao(e));
}

/**
 * Entrada GET: diagnóstico da implantação (sem dados sensíveis).
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doGet() {
  return responderJson({ ok: true, codigo: 'OK', dados: acaoPing({}, { cid: 'get', instante: Date.now() }) });
}

/**
 * @param {Resposta} resposta
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
const responderJson = (resposta) => ContentService
  .createTextOutput(JSON.stringify(resposta))
  .setMimeType(ContentService.MimeType.JSON);

/**
 * @typedef {(dados: Record<string, unknown>, contexto: ContextoAcao) => unknown} Acao
 */

/**
 * Registro de ações. Montado na chamada (não no carregamento) para enxergar
 * funções de arquivos avaliados depois deste.
 * @returns {Readonly<Record<string, Acao>>}
 */
const obterAcoes = () => Object.freeze({
  'sistema.ping': acaoPing,
});

/**
 * Ação de diagnóstico: confirma implantação, relógio e fuso.
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAcao} contexto
 * @returns {{pong: true, horaServidor: string, fuso: string}}
 */
const acaoPing = (_dados, contexto) => ({
  pong: true,
  horaServidor: formatarInstante(contexto.instante),
  fuso: FUSO_CRONOGRAMA,
});

/**
 * Lê e valida a forma da requisição.
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {Requisicao}
 * @throws {ErroPortal} REQUISICAO_INVALIDA.
 */
const lerRequisicao = (e) => {
  const corpo = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '';
  if (corpo.length === 0 || corpo.length > HTTP_LIMITES.CORPO_MAX_CHARS) {
    throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, `corpo vazio ou grande demais (${corpo.length})`);
  }
  let bruto;
  try {
    bruto = JSON.parse(corpo);
  } catch (erro) {
    throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'corpo não é JSON');
  }
  const dados = bruto && bruto.dados !== undefined ? bruto.dados : {};
  const valida = bruto !== null && typeof bruto === 'object'
    && typeof bruto.acao === 'string' && PADROES_REQUISICAO.ACAO.test(bruto.acao)
    && typeof bruto.cid === 'string' && PADROES_REQUISICAO.CID.test(bruto.cid)
    && dados !== null && typeof dados === 'object' && !Array.isArray(dados);
  if (!valida) throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'requisição fora do formato');
  return { acao: bruto.acao, dados, cid: bruto.cid };
};

/**
 * Converte qualquer falha em resposta segura e registra no log técnico.
 * @param {unknown} erro
 * @param {Record<string, unknown>} contexto
 * @returns {Resposta}
 */
const respostaDeErro = (erro, contexto) => {
  if (erro instanceof ErroPortal) {
    const nivel = erro instanceof ConfigError ? 'error' : 'warn';
    logTecnico(nivel, 'http', 'requisição recusada', { ...contexto, codigo: erro.codigo, motivo: erro.message });
    return { ok: false, codigo: erro.codigo, mensagem: erro.mensagemUsuario };
  }
  logErroTecnico('http', 'falha inesperada', erro, contexto);
  return {
    ok: false,
    codigo: CODIGOS_ERRO.ERRO_INTERNO,
    mensagem: MENSAGENS_USUARIO[CODIGOS_ERRO.ERRO_INTERNO],
  };
};

/**
 * Fluxo completo de uma requisição: forma → ação registrada → execução.
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {Resposta}
 */
const tratarRequisicao = (e) => {
  const instante = Date.now();
  const contexto = { cid: 'sem-cid', acao: 'desconhecida' };
  try {
    const requisicao = lerRequisicao(e);
    contexto.cid = requisicao.cid;
    contexto.acao = requisicao.acao;

    const acoes = obterAcoes();
    if (!Object.prototype.hasOwnProperty.call(acoes, requisicao.acao)) {
      throw new ErroPortal(CODIGOS_ERRO.ACAO_DESCONHECIDA, `ação não registrada: ${requisicao.acao}`);
    }
    logTecnico('info', 'http', 'ação iniciada', contexto);
    const dados = acoes[requisicao.acao](requisicao.dados, { cid: requisicao.cid, instante });
    logTecnico('info', 'http', 'ação concluída', { ...contexto, ms: Date.now() - instante });
    return { ok: true, codigo: 'OK', dados };
  } catch (erro) {
    return respostaDeErro(erro, { ...contexto, ms: Date.now() - instante });
  }
};
