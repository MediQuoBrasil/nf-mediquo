/**
 * @file Fila de processamento: analisa um arquivo por vez (OCR é pesado em
 * CPU/memória e o worker é único) e registra o resultado no store.
 */

import readDocumentText from '../core/document-reader.js';
import { toUserMessage } from '../core/errors.js';
import { createLogger } from '../core/logger.js';
import { terminateOcr } from '../core/ocr.js';
import validateDocument from '../validation/validator.js';

const log = createLogger('processor');

/** @typedef {ReturnType<import('./store.js').createStore>} Store */
/** @typedef {import('./store.js').FileEntry} FileEntry */

/**
 * Analisa uma entrada e atualiza o store (nunca lança: falhas viram fase "falha").
 * @param {Store} store
 * @param {FileEntry} entry
 * @returns {Promise<void>}
 */
const processEntry = async (store, entry) => {
  const stopTimer = log.time(`arquivo ${entry.id}`);
  log.info('início da análise', { id: entry.id, sizeBytes: entry.file.size });
  store.update(entry.id, { phase: 'processando', progressLabel: 'Iniciando' });

  try {
    const documentText = await readDocumentText(entry.file, ({ label }) => {
      store.update(entry.id, { progressLabel: label });
    });
    const result = validateDocument(documentText);
    store.update(entry.id, {
      phase: 'concluido', method: documentText.method, result, progressLabel: '',
    });
    log.info('fim da análise', {
      id: entry.id,
      verdict: result.verdict,
      method: documentText.method,
      fieldsWithError: result.checks.filter((check) => check.status === 'erro').map((check) => check.field),
      elapsedMs: stopTimer(),
    });
  } catch (error) {
    log.error('falha na análise', error, { id: entry.id, elapsedMs: stopTimer() });
    store.update(entry.id, { phase: 'falha', errorMessage: toUserMessage(error), progressLabel: '' });
  }
};

/**
 * Cria o processador da fila.
 * @param {Store} store
 * @param {{onBatchDone: () => void}} hooks
 * @returns {{run: () => Promise<void>, isRunning: () => boolean}}
 */
const createProcessor = (store, { onBatchDone }) => {
  let running = false;

  return {
    isRunning: () => running,
    run: async () => {
      if (running) return; // a execução corrente consumirá os novos itens
      running = true;
      log.info('lote iniciado', { pending: store.all().filter((entry) => entry.phase === 'fila').length });
      try {
        let entry = store.next();
        while (entry) {
          // eslint-disable-next-line no-await-in-loop -- fila sequencial intencional.
          await processEntry(store, entry);
          entry = store.next();
        }
      } finally {
        running = false;
        await terminateOcr();
        log.info('lote finalizado', { total: store.all().length });
        onBatchDone();
      }
    },
  };
};

export default createProcessor;
