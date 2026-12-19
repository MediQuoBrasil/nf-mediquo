/**
 * @file Cliente BFF → Apps Script com envelope assinado (spec §2.1).
 *
 * `sig = hex(HMAC-SHA256(segredo, `${ts}|${nonce}|${acao}|${hex(sha256(payload))}`))`,
 * com `payload` já serializado: o Apps Script confere exatamente os mesmos bytes.
 * O Web App sempre responde 200 com `{ok, codigo, dados|mensagem}`; `ok:false` é
 * resposta de negócio (devolvida), não exceção. Exceção = infraestrutura.
 */

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createLogger } from '../assets/js/core/logger.js';
import { CODIGOS_BFF, ErroBff } from './erros.js';
import { obterEnv } from './env.js';

const log = createLogger('gas-client');

const TIMEOUT_PADRAO_MS = 25 * 1000;
const TENTATIVAS_IDEMPOTENTE = 3;
const ESPERA_BASE_MS = 300;
const PADRAO_ACAO = /^[a-z]+(\.[a-z][A-Za-z]*)+$/;

/**
 * @typedef {Object} CamposAssinados
 * @property {number} ts
 * @property {string} nonce
 * @property {string} acao
 * @property {string} payload JSON serializado.
 */

/**
 * @typedef {CamposAssinados & {cid: string, sig: string}} Envelope
 */

/**
 * @typedef {Object} RespostaGas
 * @property {boolean} ok
 * @property {string} codigo
 * @property {unknown} [dados]
 * @property {string} [mensagem] Segura para o usuário final.
 */

/**
 * @typedef {Object} OpcoesChamada
 * @property {string} cid                    ID de correlação da requisição.
 * @property {boolean} [idempotente=false]   Só ações idempotentes ganham novas tentativas.
 * @property {typeof fetch} [fetchImpl]      Injeção para testes.
 * @property {() => number} [agora]          Relógio (ms). Injeção para testes.
 * @property {import('./env.js').EnvBff} [env]
 * @property {number} [timeoutMs]
 */

/**
 * @param {string} texto
 * @returns {string} SHA-256 em hex minúsculo (UTF-8).
 */
export const sha256Hex = (texto) => createHash('sha256').update(texto, 'utf8').digest('hex');

/**
 * Texto canônico assinado — idêntico ao `assinaturaEsperada` do 03_Http.gs.
 * @param {CamposAssinados} campos
 * @returns {string}
 */
export const textoCanonico = ({
  ts, nonce, acao, payload,
}) => `${ts}|${nonce}|${acao}|${sha256Hex(payload)}`;

/**
 * @param {CamposAssinados} campos
 * @param {string} segredo
 * @returns {string} HMAC-SHA256 em hex minúsculo.
 */
export const assinar = (campos, segredo) => createHmac('sha256', segredo)
  .update(textoCanonico(campos), 'utf8')
  .digest('hex');

/**
 * Monta um envelope novo (nonce e ts novos a cada tentativa).
 * @param {{acao: string, dados: unknown, cid: string, ts: number, segredo: string}} entrada
 * @returns {Envelope}
 */
export const montarEnvelope = ({
  acao, dados, cid, ts, segredo,
}) => {
  const payload = JSON.stringify(dados ?? {});
  const nonce = randomBytes(18).toString('base64url');
  const campos = {
    ts, nonce, acao, payload,
  };
  return { ...campos, cid, sig: assinar(campos, segredo) };
};

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
const esperar = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Valida a forma da resposta do Web App.
 * @param {string} texto
 * @returns {RespostaGas}
 * @throws {ErroBff} GAS_RESPOSTA_INVALIDA.
 */
const lerResposta = (texto) => {
  let corpo;
  try {
    corpo = JSON.parse(texto);
  } catch (erro) {
    // Página HTML (login do Google, erro do runtime) indica implantação/acesso errado.
    throw new ErroBff(CODIGOS_BFF.GAS_RESPOSTA_INVALIDA, 'resposta não é JSON', { cause: erro });
  }
  const valida = corpo !== null && typeof corpo === 'object'
    && typeof corpo.ok === 'boolean' && typeof corpo.codigo === 'string';
  if (!valida) throw new ErroBff(CODIGOS_BFF.GAS_RESPOSTA_INVALIDA, 'resposta fora do formato');
  return {
    ok: corpo.ok,
    codigo: corpo.codigo,
    dados: corpo.dados,
    mensagem: typeof corpo.mensagem === 'string' ? corpo.mensagem : undefined,
  };
};

/**
 * Executa uma tentativa. Lança ErroBff marcado como transitório ou não.
 * @param {Envelope} envelope
 * @param {Required<Pick<OpcoesChamada, 'fetchImpl'|'timeoutMs'>> & {gasUrl: string}} opcoes
 * @returns {Promise<RespostaGas>}
 */
const tentar = async (envelope, { fetchImpl, timeoutMs, gasUrl }) => {
  let resposta;
  try {
    // O Web App responde 302 → googleusercontent; `fetch` segue o redirect
    // (POST vira GET, como o Apps Script espera).
    resposta = await fetchImpl(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(envelope),
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (erro) {
    throw new ErroBff(CODIGOS_BFF.GAS_INDISPONIVEL, 'falha de rede ou timeout', {
      cause: erro, transitorio: true,
    });
  }
  if (resposta.status !== 200) {
    throw new ErroBff(CODIGOS_BFF.GAS_INDISPONIVEL, `HTTP ${resposta.status}`, {
      transitorio: resposta.status >= 500 || resposta.status === 429,
    });
  }
  return lerResposta(await resposta.text());
};

/**
 * Chama uma ação do Apps Script.
 * @param {string} acao   Ex.: 'sistema.ping', 'auth.login'.
 * @param {unknown} dados Payload da ação (serializável em JSON).
 * @param {OpcoesChamada} opcoes
 * @returns {Promise<RespostaGas>} Inclusive `ok:false` (recusa de negócio).
 * @throws {ErroBff} Configuração, rede, HTTP ou resposta inválida.
 */
export const chamarGas = async (acao, dados, opcoes) => {
  if (!PADRAO_ACAO.test(acao)) throw new ErroBff(CODIGOS_BFF.ERRO_INTERNO, `ação inválida: ${acao}`);
  const {
    cid,
    idempotente = false,
    fetchImpl = fetch,
    agora = Date.now,
    env = obterEnv(),
    timeoutMs = TIMEOUT_PADRAO_MS,
  } = opcoes;
  const maxTentativas = idempotente ? TENTATIVAS_IDEMPOTENTE : 1;
  const inicio = agora();

  for (let tentativa = 1; tentativa <= maxTentativas; tentativa += 1) {
    const envelope = montarEnvelope({
      acao, dados, cid, ts: agora(), segredo: env.gasHmacSecret,
    });
    try {
      // eslint-disable-next-line no-await-in-loop -- tentativas são sequenciais por definição.
      const resultado = await tentar(envelope, { fetchImpl, timeoutMs, gasUrl: env.gasUrl });
      log.info('ação concluída', {
        cid, acao, tentativa, ok: resultado.ok, codigo: resultado.codigo, ms: agora() - inicio,
      });
      return resultado;
    } catch (erro) {
      const transitorio = erro instanceof ErroBff && erro.transitorio;
      const ultima = tentativa === maxTentativas;
      log.warn('tentativa falhou', {
        cid,
        acao,
        tentativa,
        maxTentativas,
        transitorio,
        motivo: erro instanceof Error ? erro.message : String(erro),
      });
      if (!transitorio || ultima) {
        log.error('desistindo', erro, {
          cid, acao, tentativa, ms: agora() - inicio,
        });
        throw erro;
      }
      // eslint-disable-next-line no-await-in-loop -- backoff intencional entre tentativas.
      await esperar(ESPERA_BASE_MS * (2 ** (tentativa - 1)));
    }
  }
  throw new ErroBff(CODIGOS_BFF.ERRO_INTERNO, 'retry sem resultado');
};
