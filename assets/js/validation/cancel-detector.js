/**
 * @file Detecta NF cancelada (D6): "CANCELADA"/"CANCELADO" em qualquer texto do PDF,
 * inclusive itens girados (marca d'água), que só aparecem nos textos brutos do pdf.js.
 */

import { CANCEL_TERMS } from '../config/cancel-terms.js';
import { toCleanText } from '../core/text-utils.js';

/**
 * @param {{rawTexts?: string[], lines: string[]}} documentText
 * @returns {boolean}
 */
const detectarCancelada = (documentText) => [...(documentText.rawTexts ?? []), ...documentText.lines]
  .some((texto) => CANCEL_TERMS.test(toCleanText(texto).replace(/\s+/g, '')) || CANCEL_TERMS.test(toCleanText(texto)));

export default detectarCancelada;
