/**
 * @file Erro de domínio com código interno e mensagem segura para o usuário.
 */

/**
 * Códigos de erro conhecidos.
 * @readonly
 * @enum {string}
 */
export const ERROR_CODES = Object.freeze({
  INVALID_FILE: 'INVALID_FILE',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  PDF_PASSWORD: 'PDF_PASSWORD',
  PDF_CORRUPT: 'PDF_CORRUPT',
  LIB_LOAD_FAILED: 'LIB_LOAD_FAILED',
  OCR_FAILED: 'OCR_FAILED',
  EMPTY_CONTENT: 'EMPTY_CONTENT',
  UNKNOWN: 'UNKNOWN',
});

/** @type {Readonly<Record<string, string>>} */
const USER_MESSAGES = Object.freeze({
  [ERROR_CODES.INVALID_FILE]: 'O arquivo não é um PDF válido.',
  [ERROR_CODES.FILE_TOO_LARGE]: 'O arquivo excede o tamanho máximo permitido.',
  [ERROR_CODES.PDF_PASSWORD]: 'O PDF está protegido por senha.',
  [ERROR_CODES.PDF_CORRUPT]: 'O PDF está corrompido ou não pôde ser aberto.',
  [ERROR_CODES.LIB_LOAD_FAILED]: 'Não foi possível carregar o leitor de PDF. Verifique a conexão e tente novamente.',
  [ERROR_CODES.OCR_FAILED]: 'Não foi possível ler o PDF escaneado.',
  [ERROR_CODES.EMPTY_CONTENT]: 'Nenhum texto legível foi encontrado no PDF.',
  [ERROR_CODES.UNKNOWN]: 'Falha inesperada ao analisar o arquivo.',
});

/**
 * Erro da aplicação. `message` é interno (log); `userMessage` é exibível.
 */
export class AppError extends Error {
  /**
   * @param {string} code             Um dos ERROR_CODES.
   * @param {string} [internalMessage] Detalhe técnico para log.
   * @param {{cause?: unknown}} [options]
   */
  constructor(code, internalMessage, options) {
    super(internalMessage ?? code, options);
    this.name = 'AppError';
    /** @type {string} */
    this.code = code;
    /** @type {string} */
    this.userMessage = USER_MESSAGES[code] ?? USER_MESSAGES[ERROR_CODES.UNKNOWN];
  }
}

/**
 * Converte qualquer erro em mensagem segura para a interface.
 * @param {unknown} error
 * @returns {string}
 */
export const toUserMessage = (error) => (
  error instanceof AppError ? error.userMessage : USER_MESSAGES[ERROR_CODES.UNKNOWN]
);
