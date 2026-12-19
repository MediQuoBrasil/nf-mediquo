/**
 * @file Validação defensiva dos arquivos recebidos antes de qualquer parsing.
 *
 * Extensão e MIME são informados pelo navegador e não são confiáveis; a
 * decisão final usa a assinatura binária "%PDF-" no início do arquivo.
 */

import { LIMITS } from '../config/app.js';
import { AppError, ERROR_CODES } from './errors.js';

/** Bytes iniciais inspecionados em busca da assinatura (a spec tolera lixo antes do cabeçalho). */
const SIGNATURE_WINDOW = 1024;
/** "%PDF-" em ASCII. */
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];

/**
 * Pré-filtro síncrono (barato) por extensão e tamanho.
 * @param {File} file
 * @returns {AppError|null} Erro encontrado ou `null` se passou.
 */
export const precheckFile = (file) => {
  if (!(file instanceof File)) return new AppError(ERROR_CODES.INVALID_FILE, 'entrada não é File');
  if (!/\.pdf$/i.test(file.name)) return new AppError(ERROR_CODES.INVALID_FILE, 'extensão diferente de .pdf');
  if (file.size === 0) return new AppError(ERROR_CODES.INVALID_FILE, 'arquivo vazio');
  if (file.size > LIMITS.maxFileBytes) return new AppError(ERROR_CODES.FILE_TOO_LARGE, `tamanho ${file.size}`);
  return null;
};

/**
 * Procura a assinatura PDF dentro da janela inicial.
 * @param {Uint8Array} bytes
 * @returns {boolean}
 */
const hasPdfSignature = (bytes) => {
  const limit = Math.min(bytes.length, SIGNATURE_WINDOW) - PDF_SIGNATURE.length;
  for (let offset = 0; offset <= limit; offset += 1) {
    if (PDF_SIGNATURE.every((byte, index) => bytes[offset + index] === byte)) return true;
  }
  return false;
};

/**
 * Lê o arquivo para memória e confirma que é PDF de verdade.
 * @param {File} file
 * @returns {Promise<Uint8Array>} Conteúdo do arquivo.
 * @throws {AppError} INVALID_FILE quando a assinatura não confere.
 */
export const readVerifiedPdfBytes = async (file) => {
  const precheckError = precheckFile(file);
  if (precheckError) throw precheckError;

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasPdfSignature(bytes)) {
    throw new AppError(ERROR_CODES.INVALID_FILE, 'assinatura %PDF- ausente');
  }
  return bytes;
};
