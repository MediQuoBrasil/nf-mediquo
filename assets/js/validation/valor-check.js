/**
 * @file 5ª frente (D7): valor bruto do serviço/operação = valor final esperado, tolerância zero, em centavos.
 * OCR com divergência → alerta ("Revisar"); valor não localizado → alerta.
 */

import { VALUE_LABELS } from '../config/layout-terms.js';
import { formatMoney, parseMoney } from '../core/money-utils.js';
import { findLabeledValue } from './labeled-values.js';

/** @typedef {import('./field-checks.js').FieldCheck} FieldCheck */
/** @typedef {import('../core/text-layout.js').TextRow} TextRow */

/**
 * @param {string} text
 * @returns {number|null}
 */
const parsePositive = (text) => {
  const cell = parseMoney(text);
  return cell?.kind === 'valor' && cell.cents > 0 ? cell.cents : null;
};

/**
 * Valor bruto lido da nota (centavos) ou null.
 * @param {ReadonlyArray<TextRow>} rows
 * @returns {number|null}
 */
export const lerValorServico = (rows) => findLabeledValue(rows, VALUE_LABELS.valorServico, parsePositive)?.value ?? null;

/**
 * @param {{rows: ReadonlyArray<TextRow>, isOcr: boolean, esperadoCentavos: number}} input
 * @returns {FieldCheck}
 */
export const checkValor = ({ rows, isOcr, esperadoCentavos }) => {
  const base = { field: 'valor', label: 'Valor', expected: formatMoney(esperadoCentavos) };
  const lido = lerValorServico(rows);
  if (lido === null) {
    return {
      ...base, status: 'alerta', found: '', note: 'Valor do serviço não localizado na nota.',
    };
  }
  if (lido === esperadoCentavos) {
    return {
      ...base, status: 'ok', found: formatMoney(lido), note: '',
    };
  }
  return {
    ...base,
    status: isOcr ? 'alerta' : 'erro',
    found: formatMoney(lido),
    note: isOcr ? 'Leitura por imagem: confira o valor.' : 'O valor bruto da nota precisa ser igual ao valor final do ciclo.',
  };
};

export default checkValor;
