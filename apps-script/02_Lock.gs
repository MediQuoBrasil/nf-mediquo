/**
 * @file Exclusão mútua com LockService (lock de script).
 *
 * Estado do ciclo, trava, duplicidade e gravações são decididos dentro deste lock
 * (spec §2 e §8.3). Uploads simultâneos esperam até 30 s.
 */

const LOCK_ESPERA_PADRAO_MS = 30 * 1000;

/**
 * Executa `operacao` com o lock de script e sempre o libera.
 * @template T
 * @param {string} etapa          Nome da operação (para log).
 * @param {() => T} operacao
 * @param {number} [esperaMs]     Tempo máximo de espera pelo lock.
 * @returns {T}
 * @throws {ErroPortal} LOCK_INDISPONIVEL se o lock não vier a tempo.
 */
const comLockDoScript = (etapa, operacao, esperaMs = LOCK_ESPERA_PADRAO_MS) => {
  const lock = LockService.getScriptLock();
  const inicio = Date.now();
  if (!lock.tryLock(esperaMs)) {
    logTecnico('warn', 'lock', 'lock não obtido', { operacao: etapa, esperaMs });
    throw new ErroPortal(CODIGOS_ERRO.LOCK_INDISPONIVEL, `lock não obtido: ${etapa}`);
  }
  const esperouMs = Date.now() - inicio;
  try {
    return operacao();
  } finally {
    lock.releaseLock();
    logTecnico('info', 'lock', 'lock liberado', { operacao: etapa, esperouMs, totalMs: Date.now() - inicio });
  }
};
