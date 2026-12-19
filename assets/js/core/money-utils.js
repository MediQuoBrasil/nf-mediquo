/**
 * @file Utilitários puros de valores monetários (R$), sempre em centavos
 * inteiros para evitar erro de ponto flutuante. Sem dependência de DOM.
 */

import { toUpperAscii } from './text-utils.js';

/**
 * Valor lido de uma célula da nota.
 *  - `valor`: número em centavos (inclui 0,00).
 *  - `vazio`: campo presente, porém sem valor ("-", "*****").
 * @typedef {{kind: 'valor', cents: number}|{kind: 'vazio'}} MoneyCell
 */

/** @type {Readonly<MoneyCell>} */
const EMPTY_CELL = Object.freeze({ kind: 'vazio' });

/** "1.234,56" ou "1234,56" (pt-BR). */
const BRL_PATTERN = /^(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})$/;
/** "1234.56" (ponto decimal, sem milhar). */
const DOT_DECIMAL_PATTERN = /^(\d+)\.(\d{2})$/;
/** Célula preenchida com traço/asteriscos = sem valor. */
const EMPTY_PATTERN = /^[-–—*]+$/;

/**
 * Interpreta o texto de uma célula como valor monetário.
 * Aceita prefixo "R$", ":" e espaços: "R$ 1.234,56", ": 660,00", "-".
 * @param {string} text
 * @returns {MoneyCell|null} `null` quando o texto não é um valor (ex.: outro rótulo).
 */
export const parseMoney = (text) => {
  const compact = toUpperAscii(text).replace(/R\$|[\s:]/g, '');
  if (compact === '') return null;
  if (EMPTY_PATTERN.test(compact)) return EMPTY_CELL;
  const match = BRL_PATTERN.exec(compact) ?? DOT_DECIMAL_PATTERN.exec(compact);
  if (!match) return null;
  const integer = Number(match[1].replace(/\./g, ''));
  return { kind: 'valor', cents: integer * 100 + Number(match[2]) };
};

/**
 * Centavos de uma célula (vazia ou ausente = 0).
 * @param {MoneyCell|null} cell
 * @returns {number}
 */
export const centsOf = (cell) => (cell?.kind === 'valor' ? cell.cents : 0);

/**
 * Valor esperado de uma alíquota sobre a base, arredondado ao centavo.
 * Ex.: base 66000 (R$ 660,00) × 300 pb (3%) → 1980 (R$ 19,80).
 * @param {number} baseCents
 * @param {number} basisPoints  1% = 100.
 * @returns {number}
 */
export const applyRate = (baseCents, basisPoints) => Math.round((baseCents * basisPoints) / 10000);

/** @type {Intl.NumberFormat} */
const BRL_FORMAT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * "R$ 1.234,56".
 * @param {number} cents
 * @returns {string}
 */
export const formatMoney = (cents) => BRL_FORMAT.format(cents / 100).replace(/\s/g, ' ');

/**
 * Percentual em pt-BR com 2 casas: 6,15%.
 * @param {number} basisPoints
 * @returns {string}
 */
export const formatBasisPoints = (basisPoints) => `${(basisPoints / 100).toFixed(2).replace('.', ',')}%`;

/**
 * Percentual efetivo de um valor sobre a base, com 2 casas ("1,00%").
 * @param {number} cents
 * @param {number} baseCents  > 0.
 * @returns {string}
 */
export const formatEffectiveRate = (cents, baseCents) => formatBasisPoints(
  Math.round((cents * 10000) / baseCents),
);
