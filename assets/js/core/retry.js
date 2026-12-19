/**
 * @file Retry com backoff exponencial para operações de rede.
 */

import { createLogger } from './logger.js';

const log = createLogger('retry');

/**
 * @typedef {Object} RetryOptions
 * @property {string} label                         Nome da operação (para logs).
 * @property {number} attempts                      Total de tentativas (≥ 1).
 * @property {number} baseDelayMs                   Espera da 1ª nova tentativa; dobra a cada falha.
 * @property {(error: unknown) => boolean} [isRetryable] Decide se a falha é transitória.
 */

/**
 * Pausa assíncrona.
 * @param {number} ms
 * @returns {Promise<void>}
 */
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Falhas de rede/carregamento são transitórias; erros de lógica, não.
 * @param {unknown} error
 * @returns {boolean}
 */
export const isTransientError = (error) => {
  const message = error instanceof Error ? error.message : String(error);
  return /network|fetch|failed to load|load failed|timeout|importing a module script failed|\b5\d\d\b/i.test(message);
};

/**
 * Executa `operation` com tentativas controladas.
 * @template T
 * @param {() => Promise<T>} operation
 * @param {RetryOptions} options
 * @returns {Promise<T>}
 * @throws {unknown} O último erro, quando esgotadas as tentativas ou a falha é permanente.
 */
export const withRetry = async (operation, options) => {
  const {
    label, attempts, baseDelayMs, isRetryable = isTransientError,
  } = options;
  const maxAttempts = Math.max(1, Math.floor(attempts));

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop -- tentativas são sequenciais por definição.
      const result = await operation();
      if (attempt > 1) log.info(`${label}: sucesso após nova tentativa`, { attempt });
      return result;
    } catch (error) {
      const retryable = isRetryable(error);
      const isLast = attempt === maxAttempts;
      log.warn(`${label}: tentativa falhou`, {
        attempt,
        maxAttempts,
        retryable,
        reason: error instanceof Error ? error.message : String(error),
      });
      if (!retryable || isLast) {
        log.error(`${label}: desistindo`, error, { attempt, maxAttempts });
        throw error;
      }
      // eslint-disable-next-line no-await-in-loop -- backoff intencional entre tentativas.
      await sleep(baseDelayMs * (2 ** (attempt - 1)));
    }
  }
  // Inalcançável: o laço sempre retorna ou lança.
  throw new Error(`${label}: retry sem resultado`);
};
