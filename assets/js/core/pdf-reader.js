/**
 * @file Acesso ao pdf.js: carregamento sob demanda, abertura do documento,
 * extração de linhas de texto e renderização de página para OCR.
 *
 * A biblioteca é resolvida pelo import map ("pdfjs-dist" → CDN com SRI) e só
 * é baixada no primeiro PDF processado.
 */

import { CDN, RETRY_POLICY } from '../config/app.js';
import { AppError, ERROR_CODES } from './errors.js';
import { createLogger } from './logger.js';
import { withRetry } from './retry.js';
import { groupItemsIntoRows } from './text-layout.js';

const log = createLogger('pdf-reader');

/** @typedef {any} PdfJsLib Módulo pdf.js (tipagem externa). */
/** @typedef {any} PdfDocumentProxy */
/** @typedef {any} PdfPageProxy */

/** @type {Promise<PdfJsLib>|null} Singleton preguiçoso da biblioteca. */
let pdfJsPromise = null;

/**
 * Carrega o pdf.js uma única vez (com retry). Em caso de falha, o cache é
 * limpo para permitir nova tentativa no próximo arquivo.
 * @returns {Promise<PdfJsLib>}
 * @throws {AppError} LIB_LOAD_FAILED
 */
const loadPdfJs = () => {
  if (pdfJsPromise) return pdfJsPromise;
  pdfJsPromise = withRetry(() => import('pdfjs-dist'), { label: 'carregar pdf.js', ...RETRY_POLICY })
    .then((lib) => {
      // eslint-disable-next-line no-param-reassign -- configuração global exigida pela biblioteca.
      lib.GlobalWorkerOptions.workerSrc = CDN.pdfWorker;
      log.info('pdf.js carregado', { version: lib.version });
      return lib;
    })
    .catch((error) => {
      pdfJsPromise = null;
      throw new AppError(ERROR_CODES.LIB_LOAD_FAILED, 'falha ao importar pdf.js', { cause: error });
    });
  return pdfJsPromise;
};

/**
 * Abre um PDF a partir dos bytes já validados.
 * Execução de JS embutido e XFA ficam desativados (superfície de ataque mínima).
 * @param {Uint8Array} bytes
 * @returns {Promise<PdfDocumentProxy>}
 * @throws {AppError} PDF_PASSWORD | PDF_CORRUPT | LIB_LOAD_FAILED
 */
export const openPdf = async (bytes) => {
  const pdfjs = await loadPdfJs();
  try {
    const task = pdfjs.getDocument({
      data: bytes,
      isEvalSupported: false,
      enableXfa: false,
      disableFontFace: false,
      useSystemFonts: false,
      cMapUrl: CDN.pdfCMaps,
      cMapPacked: true,
      standardFontDataUrl: CDN.pdfStandardFonts,
      stopAtErrors: false,
    });
    return await task.promise;
  } catch (error) {
    const { name } = /** @type {{name?: string}} */ (error ?? {});
    if (name === 'PasswordException') {
      throw new AppError(ERROR_CODES.PDF_PASSWORD, 'PDF com senha', { cause: error });
    }
    throw new AppError(ERROR_CODES.PDF_CORRUPT, `getDocument falhou: ${name ?? 'desconhecido'}`, { cause: error });
  }
};

/** @typedef {import('./text-layout.js').TextRow} TextRow */

/**
 * Linhas da página e também os textos brutos de todos os itens, inclusive os girados
 * (marca d'água "CANCELADA"), que a reconstrução de linhas pode deixar de fora.
 * @param {PdfPageProxy} page
 * @returns {Promise<{rows: TextRow[], texts: string[]}>}
 */
export const extractPageContent = async (page) => {
  const content = await page.getTextContent({ includeMarkedContent: false });
  const texts = content.items.map((item) => String(item.str ?? '')).filter((text) => text.trim() !== '');
  return { rows: groupItemsIntoRows(content.items), texts };
};

/**
 * Extrai as linhas de texto digital de uma página, com a posição das colunas.
 * @param {PdfPageProxy} page
 * @returns {Promise<TextRow[]>}
 */
export const extractPageRows = async (page) => (await extractPageContent(page)).rows;

/**
 * Renderiza a página num canvas com largura próxima de `targetWidthPx`.
 * O chamador é responsável por liberar o canvas (`releaseCanvas`).
 * @param {PdfPageProxy} page
 * @param {number} targetWidthPx
 * @returns {Promise<HTMLCanvasElement>}
 */
export const renderPageToCanvas = async (page, targetWidthPx) => {
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(4, Math.max(1, targetWidthPx / baseViewport.width));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new AppError(ERROR_CODES.OCR_FAILED, 'canvas 2d indisponível');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
};

/**
 * Libera a memória de um canvas grande imediatamente.
 * @param {HTMLCanvasElement} canvas
 * @returns {void}
 */
export const releaseCanvas = (canvas) => {
  // eslint-disable-next-line no-param-reassign -- zerar dimensões libera o buffer de pixels.
  canvas.width = 0;
  // eslint-disable-next-line no-param-reassign
  canvas.height = 0;
};
