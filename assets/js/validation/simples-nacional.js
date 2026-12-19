/**
 * @file Identifica se o prestador é optante do Simples Nacional.
 *
 * Optantes do Simples não sofrem retenção de PIS, COFINS, CSLL
 * (IN RFB 1.234/2012) nem de IRRF (IN SRF 765/2007) — por isso uma nota de
 * optante SEM retenção federal está correta (ex.: "ISS_corrigido.pdf").
 *
 * Formatos reconhecidos: "( ) Sim (X) Não" (Santos), "Optante - Microempresa…"
 * / "Não Optante" (DANFSe), "Sim"/"Não" em grade (Uberaba) e a frase livre
 * "Optante do Simples Nacional".
 */

import { FREE_TEXT_TERMS, VALUE_LABELS } from '../config/layout-terms.js';
import { toCleanText, toUpperAscii } from '../core/text-utils.js';
import { findLabeledValue } from './labeled-values.js';

/** @typedef {import('../core/text-layout.js').TextRow} TextRow */

/** @typedef {'optante'|'nao-optante'|'desconhecido'} SimplesStatus */

/**
 * Interpreta o valor do campo "Simples Nacional".
 * @param {string} text
 * @returns {boolean|null} `true` optante, `false` não optante, `null` não é um valor do campo.
 */
export const parseSimplesValue = (text) => {
  const upper = toUpperAscii(text).replace(/^[\s:.\-–]+/, '').trim();
  if (/\(\s*X\s*\)\s*SIM\b/.test(upper)) return true;
  if (/\(\s*X\s*\)\s*NAO\b/.test(upper)) return false;
  if (/\bNAO\s+OPTANTE\b/.test(upper)) return false;
  if (/\bOPTANTE\b/.test(upper)) return true;
  if (/^SIM\b/.test(upper)) return true;
  if (/^NAO\b/.test(upper)) return false;
  return null;
};

/**
 * Situação do prestador no Simples Nacional.
 * @param {ReadonlyArray<TextRow>} rows
 * @returns {SimplesStatus}
 */
export const detectSimplesNacional = (rows) => {
  const labeled = findLabeledValue(rows, VALUE_LABELS.simplesNacional, parseSimplesValue);
  if (labeled) return labeled.value ? 'optante' : 'nao-optante';

  const fullText = toCleanText(rows.map((row) => row.text).join(' '));
  if (FREE_TEXT_TERMS.simplesNaoOptante.test(fullText)) return 'nao-optante';
  if (FREE_TEXT_TERMS.simplesOptante.test(fullText)) return 'optante';
  return 'desconhecido';
};

export default detectSimplesNacional;
