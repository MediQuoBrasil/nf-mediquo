/**
 * @file Cliente do navegador para o Web App do Apps Script.
 *
 * Envia `{acao, dados, cid, sessao}` como `text/plain` (requisição simples: sem preflight
 * CORS, que o Apps Script não atende). `sessao` é o token devolvido no login (quando houver).
 * O Web App responde 200 com `{ok, codigo, dados|mensagem}`;
 * `ok:false` é resposta de negócio (devolvida). Exceção = falha de rede/infra.
 */

import { PORTAL_CONFIG } from '../config/portal.js';
import { createLogger } from '../core/logger.js';
import { withRetry } from '../core/retry.js';

const log = createLogger('api-client');

const PADRAO_ACAO = /^[a-z]+(\.[a-z][A-Za-z]*)+$/;
const MENSAGEM_INDISPONIVEL = 'Sistema temporariamente indisponível. Tente novamente.';

/**
 * @typedef {Object} RespostaApi
 * @property {boolean} ok
 * @property {string} codigo
 * @property {unknown} [dados]
 * @property {string} [mensagem] Segura para exibir.
 */

/**
 * Falha de comunicação com o Apps Script. `message` é interno; `mensagemUsuario` é exibível.
 */
export class ErroApi extends Error {
  /**
   * @param {string} mensagemInterna
   * @param {{transitorio?: boolean, cause?: unknown}} [opcoes]
   */
  constructor(mensagemInterna, opcoes = {}) {
    super(mensagemInterna, { cause: opcoes.cause });
    this.name = 'ErroApi';
    /** @type {boolean} */
    this.transitorio = opcoes.transitorio === true;
    /** @type {string} */
    this.mensagemUsuario = MENSAGEM_INDISPONIVEL;
  }
}

/**
 * @param {string} texto
 * @returns {RespostaApi}
 * @throws {ErroApi}
 */
const lerResposta = (texto) => {
  let corpo;
  try {
    corpo = JSON.parse(texto);
  } catch (erro) {
    throw new ErroApi('resposta não é JSON (implantação ou acesso do Web App)', { cause: erro });
  }
  if (corpo === null || typeof corpo !== 'object' || typeof corpo.ok !== 'boolean' || typeof corpo.codigo !== 'string') {
    throw new ErroApi('resposta fora do formato');
  }
  return {
    ok: corpo.ok,
    codigo: corpo.codigo,
    dados: corpo.dados,
    mensagem: typeof corpo.mensagem === 'string' ? corpo.mensagem : undefined,
  };
};

/**
 * Uma tentativa de chamada.
 * @param {string} acao
 * @param {Record<string, unknown>} dados
 * @param {string} cid
 * @param {string} sessao Token ('' quando não há).
 * @returns {Promise<RespostaApi>}
 */
const tentar = async (acao, dados, cid, sessao) => {
  let resposta;
  try {
    resposta = await fetch(PORTAL_CONFIG.gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(sessao ? {
        acao, dados, cid, sessao,
      } : { acao, dados, cid }),
      redirect: 'follow',
      credentials: 'omit',
      signal: AbortSignal.timeout(PORTAL_CONFIG.timeoutMs),
    });
  } catch (erro) {
    throw new ErroApi('falha de rede ou timeout', { transitorio: true, cause: erro });
  }
  if (!resposta.ok) {
    throw new ErroApi(`HTTP ${resposta.status}`, { transitorio: resposta.status >= 500 || resposta.status === 429 });
  }
  return lerResposta(await resposta.text());
};

/**
 * Chama uma ação do Apps Script.
 * @param {string} acao             Ex.: 'sistema.ping'.
 * @param {Record<string, unknown>} [dados]
 * @param {{idempotente?: boolean, sessao?: string}} [opcoes] Só ações idempotentes ganham
 *   novas tentativas. `sessao`: token da sessão, para ações autenticadas.
 * @returns {Promise<RespostaApi>} Inclusive `ok:false` (recusa de negócio).
 * @throws {ErroApi} Rede, HTTP ou resposta inválida.
 */
export const chamarApi = async (acao, dados = {}, { idempotente = false, sessao = '' } = {}) => {
  if (!PADRAO_ACAO.test(acao)) throw new ErroApi(`ação inválida: ${acao}`);
  const cid = crypto.randomUUID();
  const terminar = log.time(`api ${acao}`);
  const resultado = await withRetry(() => tentar(acao, dados, cid, sessao), {
    label: `api ${acao}`,
    attempts: idempotente ? 3 : 1,
    baseDelayMs: 400,
    isRetryable: (erro) => erro instanceof ErroApi && erro.transitorio,
  });
  log.info('ação concluída', {
    acao, cid, ok: resultado.ok, codigo: resultado.codigo, ms: terminar(),
  });
  return resultado;
};
