/**
 * @file Orquestra a leitura de um PDF: texto digital primeiro, OCR apenas nas
 * páginas sem camada de texto (escaneadas).
 */

import { LIMITS } from '../config/app.js';
import { AppError, ERROR_CODES } from './errors.js';
import { readVerifiedPdfBytes } from './file-guard.js';
import { cleanCanvasForOcr } from './image-preprocess.js';
import { createLogger } from './logger.js';
import { recognizeCanvas } from './ocr.js';
import {
  extractPageContent, openPdf, releaseCanvas, renderPageToCanvas,
} from './pdf-reader.js';
import { splitOcrRows } from './text-layout.js';

const log = createLogger('document-reader');

/** @typedef {'texto'|'ocr'|'misto'} ReadMethod */
/** @typedef {import('./text-layout.js').TextRow} TextRow */

/**
 * @typedef {Object} DocumentText
 * @property {string[]} lines       Linhas de todas as páginas lidas, em ordem.
 * @property {TextRow[]} rows       As mesmas linhas, com a posição das colunas
 *                                  (`rows[i].text === lines[i]`).
 * @property {ReadMethod} method    Como o texto foi obtido.
 * @property {number} pagesRead
 * @property {number} totalPages
 * @property {string[]} rawTexts    Textos brutos de todos os itens (inclusive girados) e do OCR.
 */

/**
 * @typedef {Object} ReadProgress
 * @property {string} label   Texto curto para a interface (ex.: "OCR pág. 1 — 40%").
 */

/**
 * Conta caracteres alfanuméricos — medida de "esta página tem texto real?".
 * @param {string[]} lines
 * @returns {number}
 */
const countTextChars = (lines) => lines.join('').replace(/[^\p{L}\p{N}]/gu, '').length;

/**
 * Decide o método final a partir das páginas processadas.
 * @param {number} ocrPages
 * @param {number} pagesRead
 * @returns {ReadMethod}
 */
const resolveMethod = (ocrPages, pagesRead) => {
  if (ocrPages === 0) return 'texto';
  return ocrPages === pagesRead ? 'ocr' : 'misto';
};

/**
 * Lê uma página por OCR, liberando o canvas ao final.
 * @param {any} page                         PDFPageProxy.
 * @param {number} pageNumber
 * @param {(progress: ReadProgress) => void} onProgress
 * @returns {Promise<TextRow[]>}
 */
const readPageWithOcr = async (page, pageNumber, onProgress) => {
  onProgress({ label: `Preparando OCR (pág. ${pageNumber})` });
  const canvas = await renderPageToCanvas(page, LIMITS.ocrTargetWidthPx);
  try {
    cleanCanvasForOcr(canvas);
    const text = await recognizeCanvas(canvas, (ratio) => {
      onProgress({ label: `OCR pág. ${pageNumber} — ${Math.round(ratio * 100)}%` });
    });
    return splitOcrRows(text);
  } finally {
    releaseCanvas(canvas);
  }
};

/**
 * Extrai o texto de um arquivo PDF.
 * @param {File} file
 * @param {(progress: ReadProgress) => void} onProgress
 * @returns {Promise<DocumentText>}
 * @throws {AppError}
 */
const readDocumentText = async (file, onProgress) => {
  const stopTimer = log.time('leitura do documento');
  onProgress({ label: 'Lendo arquivo' });
  const bytes = await readVerifiedPdfBytes(file);
  const pdf = await openPdf(bytes);

  try {
    const totalPages = Number(pdf.numPages) || 0;
    const pagesToRead = Math.min(totalPages, LIMITS.maxPages);
    /** @type {TextRow[]} */
    const rows = [];
    /** @type {string[]} */
    const rawTexts = [];
    let ocrPages = 0;

    // Páginas em sequência: OCR é CPU/memória intensivo e o worker é único.
    for (let pageNumber = 1; pageNumber <= pagesToRead; pageNumber += 1) {
      onProgress({ label: `Extraindo texto (pág. ${pageNumber}/${pagesToRead})` });
      // eslint-disable-next-line no-await-in-loop -- processamento sequencial intencional.
      const page = await pdf.getPage(pageNumber);
      try {
        // eslint-disable-next-line no-await-in-loop
        const content = await extractPageContent(page);
        let pageRows = content.rows;
        rawTexts.push(...content.texts);
        const isScanned = countTextChars(pageRows.map((row) => row.text)) < LIMITS.minTextChars;
        if (isScanned && ocrPages < LIMITS.maxOcrPages) {
          log.info('página sem camada de texto; usando OCR', { pageNumber });
          // eslint-disable-next-line no-await-in-loop
          pageRows = await readPageWithOcr(page, pageNumber, onProgress);
          rawTexts.push(...pageRows.map((row) => row.text));
          ocrPages += 1;
        }
        rows.push(...pageRows);
      } finally {
        page.cleanup();
      }
    }

    const lines = rows.map((row) => row.text);
    if (countTextChars(lines) === 0) {
      throw new AppError(ERROR_CODES.EMPTY_CONTENT, 'nenhum texto extraído');
    }

    const result = {
      lines, rows, method: resolveMethod(ocrPages, pagesToRead), pagesRead: pagesToRead, totalPages, rawTexts,
    };
    log.info('documento lido', {
      method: result.method,
      pagesRead: pagesToRead,
      totalPages,
      lines: lines.length,
      elapsedMs: stopTimer(),
    });
    return result;
  } finally {
    await pdf.destroy();
  }
};

export default readDocumentText;
