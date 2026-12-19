/**
 * @file Metadados da NF para o registro e o nome do arquivo (spec §10):
 * número, chave de acesso, CNPJ e razão social do prestador, valor, competência e emissão.
 */

import { FIELD_LABELS } from '../config/layout-terms.js';
import { NUMERO_NF_LABELS } from '../config/cancel-terms.js';
import { onlyDigits } from '../core/text-utils.js';
import { findDateFields } from './date-fields.js';
import { findLabeledValue } from './labeled-values.js';
import { extractPrestadorSection } from './prestador-section.js';
import { extractLabelValue } from './tomador-section.js';
import { lerValorServico } from './valor-check.js';

/**
 * @typedef {Object} MetadadosNf
 * @property {string} numero
 * @property {string} chave
 * @property {string} cnpj
 * @property {string} razao
 * @property {number} valorCentavos
 * @property {string} competencia
 * @property {string} emissao
 */

/**
 * @param {string} texto
 * @returns {string|null}
 */
const parseNumero = (texto) => {
  const m = /^\s*[:#]?\s*(?:N[ºO°.]?\s*)?(\d{1,15})\s*$/i.exec(texto);
  return m ? m[1].replace(/^0+(?=\d)/, '') : null;
};

/**
 * @param {{lines: string[], rows: import('../core/text-layout.js').TextRow[]}} doc
 * @returns {MetadadosNf}
 */
const extrairMetadados = (doc) => {
  const numero = findLabeledValue(doc.rows, NUMERO_NF_LABELS, parseNumero)?.value ?? '';
  const chave = doc.lines.map((l) => onlyDigits(l)).find((d) => d.length === 50 || d.length === 44) ?? '';
  const secao = extractPrestadorSection(doc.lines);
  const cnpjMatch = secao ? /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/.exec(secao.compact) : null;
  const razao = secao ? extractLabelValue(secao.cleanLines, FIELD_LABELS.razaoSocial).replace(/\|/g, ' ').trim() : '';
  const datas = findDateFields(doc.lines);
  return {
    numero,
    chave,
    cnpj: cnpjMatch ? onlyDigits(cnpjMatch[0]) : '',
    razao,
    valorCentavos: lerValorServico(doc.rows) ?? 0,
    competencia: datas.competencia?.display ?? '',
    emissao: datas.emissao?.display ?? '',
  };
};

export default extrairMetadados;
