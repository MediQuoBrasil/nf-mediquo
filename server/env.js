/**
 * @file Variáveis de ambiente do BFF, validadas uma vez por instância.
 *
 * Segredos vivem só nas variáveis de ambiente da Vercel. A URL do Apps Script é
 * restrita a `https://script.google.com/macros/s/{id}/exec` (evita SSRF por config).
 */

import { CODIGOS_BFF, ErroBff } from './erros.js';

const SEGREDO_MIN_CHARS = 32;
const PADRAO_CAMINHO_GAS = /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

/**
 * @typedef {Object} EnvBff
 * @property {string} gasUrl         URL do Web App do Apps Script.
 * @property {string} gasHmacSecret  Segredo compartilhado com o Apps Script.
 */

/**
 * Valida as variáveis de uma fonte (process.env ou objeto de teste).
 * @param {Record<string, string|undefined>} fonte
 * @returns {Readonly<EnvBff>}
 * @throws {ErroBff} CONFIG_INVALIDA, sem expor valores.
 */
export const validarEnv = (fonte) => {
  const gasUrl = String(fonte.GAS_URL ?? '').trim();
  let url;
  try {
    url = new URL(gasUrl);
  } catch (_erro) {
    throw new ErroBff(CODIGOS_BFF.CONFIG_INVALIDA, 'GAS_URL ausente ou inválida');
  }
  const urlValida = url.protocol === 'https:'
    && url.hostname === 'script.google.com'
    && url.port === ''
    && url.search === ''
    && PADRAO_CAMINHO_GAS.test(url.pathname);
  if (!urlValida) throw new ErroBff(CODIGOS_BFF.CONFIG_INVALIDA, 'GAS_URL fora do formato do Web App');

  const gasHmacSecret = String(fonte.GAS_HMAC_SECRET ?? '');
  if (gasHmacSecret.length < SEGREDO_MIN_CHARS) {
    throw new ErroBff(CODIGOS_BFF.CONFIG_INVALIDA, 'GAS_HMAC_SECRET ausente ou curto');
  }
  return Object.freeze({ gasUrl: url.toString(), gasHmacSecret });
};

/** @type {Readonly<EnvBff>|null} */
let envEmCache = null;

/**
 * Variáveis do processo, validadas na primeira chamada (lazy, fora do escopo global).
 * @returns {Readonly<EnvBff>}
 */
export const obterEnv = () => {
  if (envEmCache === null) envEmCache = validarEnv(process.env);
  return envEmCache;
};
