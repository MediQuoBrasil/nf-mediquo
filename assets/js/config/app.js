/**
 * @file Limites operacionais e endereços (versões fixas) das bibliotecas externas.
 *
 * As bibliotecas principais (pdf.js e Tesseract.js) são resolvidas pelo
 * import map do index.html, que também fixa o hash SRI. Aqui ficam apenas os
 * recursos auxiliares que as bibliotecas baixam por conta própria.
 * Ao atualizar uma versão, altere AQUI e no import map (URL + integrity).
 */

/**
 * @typedef {Object} AppLimits
 * @property {number} maxFiles          Máximo de arquivos por lote.
 * @property {number} maxFileBytes      Tamanho máximo por PDF.
 * @property {number} maxPages          Páginas lidas por PDF (texto digital).
 * @property {number} maxOcrPages       Páginas que podem passar por OCR por PDF.
 * @property {number} minTextChars      Abaixo disso a página é tratada como escaneada.
 * @property {number} ocrTargetWidthPx  Largura alvo do render para OCR (~300 dpi em A4).
 * @property {number} fuzzyThreshold    Similaridade mínima (0–1) para aceitar texto aproximado.
 */

/** @type {Readonly<AppLimits>} */
export const LIMITS = Object.freeze({
  maxFiles: 200,
  maxFileBytes: 20 * 1024 * 1024,
  maxPages: 5,
  maxOcrPages: 2,
  minTextChars: 80,
  ocrTargetWidthPx: 2000,
  fuzzyThreshold: 0.85,
});

/**
 * @typedef {Object} CdnResources
 * @property {string} pdfWorker          Worker do pdf.js.
 * @property {string} pdfCMaps           CMaps (fontes CID) do pdf.js.
 * @property {string} pdfStandardFonts   Fontes padrão do pdf.js.
 * @property {string} tesseractWorker    Worker do Tesseract.js.
 * @property {string} tesseractCore      Diretório do núcleo WASM do Tesseract.
 * @property {string} tesseractLang      Diretório do modelo de idioma "por".
 */

/** @type {Readonly<CdnResources>} */
export const CDN = Object.freeze({
  pdfWorker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs',
  pdfCMaps: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/',
  pdfStandardFonts: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/standard_fonts/',
  tesseractWorker: 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
  tesseractCore: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.1.2',
  tesseractLang: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int',
});

/**
 * Política de retry para carregamento de bibliotecas/modelos pela rede.
 * @type {Readonly<{attempts: number, baseDelayMs: number}>}
 */
export const RETRY_POLICY = Object.freeze({
  attempts: 3,
  baseDelayMs: 800,
});
