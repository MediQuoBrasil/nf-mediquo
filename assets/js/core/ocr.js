/**
 * @file OCR com Tesseract.js (idioma "por"), carregado sob demanda.
 *
 * Um único worker é criado no primeiro PDF escaneado e reutilizado em todo o
 * lote (criar worker custa ~1–3 s e baixa o modelo de ~1,4 MB, que o próprio
 * Tesseract guarda em IndexedDB para as próximas visitas). Ao fim do lote,
 * `terminateOcr` libera a memória (~100 MB de WASM).
 */

import { CDN, RETRY_POLICY } from '../config/app.js';
import { AppError, ERROR_CODES } from './errors.js';
import { createLogger } from './logger.js';
import { withRetry } from './retry.js';

const log = createLogger('ocr');

/** @typedef {any} TesseractWorker Worker do Tesseract.js (tipagem externa). */
/** @typedef {(progress: number) => void} OcrProgressHandler Recebe 0–1. */

/** @type {Promise<TesseractWorker>|null} */
let workerPromise = null;
/** @type {OcrProgressHandler|null} Handler do reconhecimento em andamento. */
let activeProgressHandler = null;

/**
 * Repassa o progresso do Tesseract para quem estiver reconhecendo agora.
 * @param {{status?: string, progress?: number}} message
 * @returns {void}
 */
const handleTesseractLog = (message) => {
  if (message?.status === 'recognizing text' && typeof message.progress === 'number') {
    activeProgressHandler?.(message.progress);
  }
};

/**
 * Cria (uma vez) o worker de OCR, com retry para falhas de rede.
 * @returns {Promise<TesseractWorker>}
 * @throws {AppError} LIB_LOAD_FAILED
 */
const getWorker = () => {
  if (workerPromise) return workerPromise;
  const stopTimer = log.time('inicialização do OCR');
  workerPromise = withRetry(async () => {
    const tesseract = await import('tesseract.js');
    // O build ESM expõe a API no export default; o de Node, como export nomeado.
    const createWorker = tesseract.createWorker ?? tesseract.default?.createWorker;
    if (typeof createWorker !== 'function') throw new Error('API do Tesseract.js indisponível');
    return createWorker('por', 1, {
      workerPath: CDN.tesseractWorker,
      corePath: CDN.tesseractCore,
      langPath: CDN.tesseractLang,
      logger: handleTesseractLog,
      errorHandler: (error) => log.error('erro interno do worker de OCR', error),
    });
  }, { label: 'inicializar OCR', ...RETRY_POLICY })
    .then(async (worker) => {
      await worker.setParameters({ preserve_interword_spaces: '1' });
      log.info('OCR pronto', { elapsedMs: stopTimer() });
      return worker;
    })
    .catch((error) => {
      workerPromise = null;
      throw new AppError(ERROR_CODES.LIB_LOAD_FAILED, 'falha ao iniciar Tesseract', { cause: error });
    });
  return workerPromise;
};

/**
 * Reconhece o texto de um canvas.
 * Chamadas devem ser sequenciais (o worker é único); o orquestrador garante isso.
 * @param {HTMLCanvasElement} canvas
 * @param {OcrProgressHandler} [onProgress]
 * @returns {Promise<string>}
 * @throws {AppError} LIB_LOAD_FAILED | OCR_FAILED
 */
export const recognizeCanvas = async (canvas, onProgress) => {
  const worker = await getWorker();
  activeProgressHandler = onProgress ?? null;
  const stopTimer = log.time('OCR de página');
  try {
    const { data } = await worker.recognize(canvas);
    log.info('OCR concluído', { elapsedMs: stopTimer(), confidence: Math.round(data?.confidence ?? 0) });
    return typeof data?.text === 'string' ? data.text : '';
  } catch (error) {
    throw new AppError(ERROR_CODES.OCR_FAILED, 'recognize falhou', { cause: error });
  } finally {
    activeProgressHandler = null;
  }
};

/**
 * Encerra o worker (se existir) e libera memória.
 * @returns {Promise<void>}
 */
export const terminateOcr = async () => {
  if (!workerPromise) return;
  const pending = workerPromise;
  workerPromise = null;
  try {
    const worker = await pending;
    await worker.terminate();
    log.info('worker de OCR encerrado');
  } catch (error) {
    // Falha ao encerrar não afeta resultados; registrada para diagnóstico.
    log.warn('não foi possível encerrar o OCR', { reason: error instanceof Error ? error.message : String(error) });
  }
};
