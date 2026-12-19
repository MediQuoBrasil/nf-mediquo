/**
 * @file ID de correlação: liga a requisição do navegador, o log do BFF e os logs do Apps Script.
 */

import { randomUUID } from 'node:crypto';

const PADRAO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * @returns {string} UUID v4 em minúsculas.
 */
export const novoIdCorrelacao = () => randomUUID();

/**
 * @param {unknown} valor
 * @returns {valor is string}
 */
export const ehIdCorrelacao = (valor) => typeof valor === 'string' && PADRAO_UUID.test(valor);
