/**
 * @file Regra do ISS: quando o PRESTADOR é de Belo Horizonte/MG, o ISS tem de
 * estar retido pelo tomador. Para prestadores de outros municípios a retenção
 * não é exigida (o resultado é informativo).
 *
 * Formatos reconhecidos para a retenção:
 *  - DANFSe Nacional: "Retenção do ISSQN" → "Não Retido" / "Retido pelo Tomador";
 *  - "ISSQN a Reter ( ) Sim (X) Não" (Santos);
 *  - "ISS Retido (R$)" com valor (Uberaba): valor > 0 = retido;
 *  - frase livre "O valor do ISSQN desta NFS-e foi retido pelo Tomador".
 */

import { FREE_TEXT_TERMS, VALUE_LABELS } from '../config/layout-terms.js';
import { ISS_RETENTION_CITY } from '../config/tributos.js';
import { centsOf, parseMoney } from '../core/money-utils.js';
import { toCleanText, toUpperAscii } from '../core/text-utils.js';
import { findLabeledValue } from './labeled-values.js';
import { detectPrestadorCity } from './prestador-section.js';

/** @typedef {import('./field-checks.js').FieldCheck} FieldCheck */
/** @typedef {import('./field-checks.js').CheckStatus} CheckStatus */
/** @typedef {import('../core/text-layout.js').TextRow} TextRow */

/** @typedef {'retido'|'nao-retido'} IssRetention */

/**
 * @typedef {Object} IssInput
 * @property {ReadonlyArray<string>} lines
 * @property {ReadonlyArray<TextRow>} rows
 * @property {boolean} isOcr
 */

const FIELD = 'issRetido';
const LABEL = 'ISS retido';

/** @type {Readonly<Record<IssRetention, string>>} */
const RETENTION_DISPLAY = Object.freeze({ retido: 'Retido', 'nao-retido': 'Não retido' });

/**
 * Fábrica de resultado no formato de `FieldCheck`.
 * @param {CheckStatus} status
 * @param {string} expected
 * @param {string} found
 * @param {string} note
 * @returns {FieldCheck}
 */
const makeResult = (status, expected, found, note) => ({
  field: FIELD, label: LABEL, status, expected, found, note,
});

/**
 * Interpreta o valor do campo de retenção do ISS.
 * @param {string} text
 * @returns {IssRetention|null} `null` = não é um valor deste campo.
 */
export const parseIssRetention = (text) => {
  const upper = toUpperAscii(text).replace(/^[\s:.]+/, '').trim();
  if (/\(\s*X\s*\)\s*SIM\b/.test(upper)) return 'retido';
  if (/\(\s*X\s*\)\s*NAO\b/.test(upper)) return 'nao-retido';
  if (/\bNAO\s+RETID/.test(upper) || /^NAO\b/.test(upper)) return 'nao-retido';
  if (/\bRETID/.test(upper) || /^SIM\b/.test(upper)) return 'retido';
  const money = parseMoney(upper);
  if (money === null) return null;
  return centsOf(money) > 0 ? 'retido' : 'nao-retido';
};

/**
 * Situação da retenção do ISS na nota.
 * @param {ReadonlyArray<string>} lines
 * @param {ReadonlyArray<TextRow>} rows
 * @returns {IssRetention|null} `null` = campo não localizado.
 */
const detectIssRetention = (lines, rows) => {
  const labeled = findLabeledValue(rows, VALUE_LABELS.issRetido, parseIssRetention);
  if (labeled) return labeled.value;
  return FREE_TEXT_TERMS.issRetido.test(toCleanText(lines.join(' '))) ? 'retido' : null;
};

/**
 * Verifica a retenção do ISS conforme o município do prestador.
 * @param {IssInput} input
 * @returns {FieldCheck}
 */
export const checkIssRetido = ({ lines, rows, isOcr }) => {
  const city = detectPrestadorCity(lines, isOcr);
  const retention = detectIssRetention(lines, rows);
  const found = retention ? RETENTION_DISPLAY[retention] : '';

  if (!city.sectionFound) {
    return makeResult(
      'alerta',
      `Retido, se o prestador for de ${ISS_RETENTION_CITY.display}`,
      found,
      `Dados do prestador não localizados — se ele for de ${ISS_RETENTION_CITY.display}, o ISS precisa estar retido.`,
    );
  }

  // OCR sem rótulo de município: a ausência de "Belo Horizonte" pode ser só leitura falha.
  if (!city.isRetentionCity && isOcr && !city.fromLabel) {
    return makeResult(
      'alerta',
      `Retido, se o prestador for de ${ISS_RETENTION_CITY.display}`,
      found,
      `Município do prestador não lido pelo OCR — se for ${ISS_RETENTION_CITY.display}, o ISS precisa estar retido.`,
    );
  }

  if (!city.isRetentionCity) {
    const where = city.display ? ` (prestador em ${city.display})` : '';
    return makeResult('ok', `Não obrigatório${where}`, found, '');
  }

  const expected = `Retido (prestador em ${ISS_RETENTION_CITY.display})`;
  if (retention === 'retido') return makeResult('ok', expected, found, '');
  if (retention === null) {
    return makeResult('alerta', expected, '', 'Campo de retenção do ISS não localizado — confira no PDF.');
  }
  return makeResult(
    isOcr ? 'alerta' : 'erro',
    expected,
    found,
    isOcr
      ? 'OCR indica ISS não retido — confira no PDF.'
      : `Prestador de ${ISS_RETENTION_CITY.display}: reemita a nota com o ISS retido pelo tomador.`,
  );
};

export default checkIssRetido;
