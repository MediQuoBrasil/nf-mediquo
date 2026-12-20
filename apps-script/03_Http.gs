/**
 * @file Entrada do Web App: valida a requisição e despacha a ação.
 *
 * POST (corpo JSON, enviado como text/plain pelo navegador para evitar preflight CORS):
 *   `{acao, dados, cid, sessao}`
 *   - `acao`: nome registrado em `obterAcoes` (ex.: 'sistema.ping').
 *   - `dados`: objeto da ação (opcional).
 *   - `cid`: ID de correlação (UUID) gerado pelo navegador, só para log.
 *   - `sessao`: token da sessão (opcional; 64 hex). Exigido pelas ações que pedem sessão.
 * GET: diagnóstico simples (abrir a URL /exec no navegador mostra a hora do servidor).
 *
 * Sempre responde 200; o resultado vai no corpo `{ok, codigo, dados|mensagem}`.
 * Nada do que chega é confiável: identidade e permissões vêm da sessão guardada
 * no servidor e reconferida no cadastro (11_Auth.gs). O instante é sempre o relógio do Apps Script.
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
  SESSAO: /^[0-9a-f]{64}$/,
});

/**
 * @typedef {Object} Requisicao
 * @property {string} acao
 * @property {Record<string, unknown>} dados
 * @property {string} cid
 * @property {string} sessao   Token ('' quando não enviado).
 */

/**
 * @typedef {Object} ContextoAcao
 * @property {string} cid       ID de correlação.
 * @property {number} instante  Relógio do Apps Script no recebimento (ms).
 * @property {string} [token]   Token da sessão enviado ('' se nenhum).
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
 * @typedef {Object} RegistroAcao
 * @property {Acao} executar
 * @property {string|null} sessao Um de REQUISITOS_SESSAO, ou `null` (ação pública).
 * @property {boolean} [limitada] Ação que só grava log: no máximo LIMITE_LOG.MAXIMO por sessão
 *   em LIMITE_LOG.JANELA_S (contém quem tente encher a planilha de logs).
 */

/**
 * @readonly
 */
const LIMITE_LOG = Object.freeze({ MAXIMO: 30, JANELA_S: 600, PREFIXO: 'lim:' });

/**
 * Registro de ações. Montado na chamada (não no carregamento) para enxergar
 * funções de arquivos avaliados depois deste.
 * @returns {Readonly<Record<string, RegistroAcao>>}
 */
const obterAcoes = () => Object.freeze({
  'sistema.ping': { executar: acaoPing, sessao: null },
  'auth.login': { executar: acaoLoginProfissional, sessao: null },
  'auth.quem': { executar: acaoQuemAcessa, sessao: REQUISITOS_SESSAO.PROF_QUEM },
  'auth.sessao': { executar: acaoSessaoAtual, sessao: REQUISITOS_SESSAO.QUALQUER },
  'auth.logout': { executar: acaoLogout, sessao: null },
  'gestao.login': { executar: acaoLoginGestao, sessao: null },
  'gestao.bloqueados': { executar: acaoListarBloqueados, sessao: REQUISITOS_SESSAO.ADMIN },
  'gestao.desbloquear': { executar: acaoDesbloquear, sessao: REQUISITOS_SESSAO.ADMIN },
  'pacote.obter': { executar: acaoObterPacote, sessao: null },
  'prof.painel': { executar: acaoPainelProfissional, sessao: REQUISITOS_SESSAO.QUALQUER },
  'prof.nf': { executar: acaoEnviarNf, sessao: REQUISITOS_SESSAO.PROF },
  'prof.registrarRecusa': { executar: acaoRegistrarRecusaNf, sessao: REQUISITOS_SESSAO.PROF, limitada: true },
  'sistema.registrarFalha': { executar: acaoRegistrarFalhaNavegador, sessao: REQUISITOS_SESSAO.QUALQUER, limitada: true },
  'gestao.conferir': { executar: acaoConferirRelatorio, sessao: REQUISITOS_SESSAO.GESTAO },
  'gestao.ok': { executar: acaoPublicarRelatorio, sessao: REQUISITOS_SESSAO.GESTAO },
  'gestao.registrarUpload': { executar: acaoRegistrarUploadPlanilha, sessao: REQUISITOS_SESSAO.GESTAO, limitada: true },
  'gestao.publicado': { executar: acaoRelacaoPublicada, sessao: REQUISITOS_SESSAO.GESTAO },
  'gestao.liberarReenvio': { executar: acaoLiberarReenvio, sessao: REQUISITOS_SESSAO.ADMIN },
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
  const sessao = bruto && bruto.sessao !== undefined && bruto.sessao !== null ? bruto.sessao : '';
  const valida = bruto !== null && typeof bruto === 'object'
    && typeof bruto.acao === 'string' && PADROES_REQUISICAO.ACAO.test(bruto.acao)
    && typeof bruto.cid === 'string' && PADROES_REQUISICAO.CID.test(bruto.cid)
    && dados !== null && typeof dados === 'object' && !Array.isArray(dados)
    && typeof sessao === 'string' && (sessao === '' || PADROES_REQUISICAO.SESSAO.test(sessao));
  if (!valida) throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'requisição fora do formato');
  return {
    acao: bruto.acao, dados, cid: bruto.cid, sessao,
  };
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
    const resposta = { ok: false, codigo: erro.codigo, mensagem: erro.mensagemUsuario };
    return erro.detalhes === undefined ? resposta : { ...resposta, dados: erro.detalhes };
  }
  logErroTecnico('http', 'falha inesperada', erro, contexto);
  return {
    ok: false,
    codigo: CODIGOS_ERRO.ERRO_INTERNO,
    mensagem: MENSAGENS_USUARIO[CODIGOS_ERRO.ERRO_INTERNO],
  };
};

/**
 * Fluxo completo de uma requisição: forma → ação registrada → sessão (se exigida) → execução.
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
    const registro = acoes[requisicao.acao];
    const base = { cid: requisicao.cid, instante, token: requisicao.sessao };
    const autenticado = registro.sessao === null ? {} : exigirSessao(registro.sessao, requisicao.sessao, instante);
    if (registro.limitada && !consumirLimite(`${LIMITE_LOG.PREFIXO}${requisicao.sessao}`, LIMITE_LOG.MAXIMO, LIMITE_LOG.JANELA_S)) {
      throw new ErroPortal(CODIGOS_ERRO.LIMITE_REGISTROS, `limite de registros da sessão (${requisicao.acao})`);
    }
    const dados = registro.executar(requisicao.dados, { ...base, ...autenticado });
    logTecnico('info', 'http', 'ação concluída', { ...contexto, ms: Date.now() - instante });
    return { ok: true, codigo: 'OK', dados };
  } catch (erro) {
    return respostaDeErro(erro, { ...contexto, ms: Date.now() - instante });
  }
};
