/**
 * @file Regra do ISS, conforme o município do PRESTADOR:
 *  - Belo Horizonte/MG: o ISS tem de estar retido pelo tomador;
 *  - qualquer outro município: o ISS não pode estar retido.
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

/** Regra completa, para quando o município do prestador não foi lido. */
const EXPECTED_UNKNOWN_CITY = `Retido se o prestador for de ${ISS_RETENTION_CITY.display}; não retido se for de outro município`;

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
  const upper = toUpperAscii(text).replace(/^(?:\(R\$\)|[\s:.])+/, '').trim();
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
      EXPECTED_UNKNOWN_CITY,
      found,
      'Dados do prestador não localizados — confira no PDF o município dele e a retenção do ISS.',
    );
  }

  // OCR sem rótulo de município: a ausência de "Belo Horizonte" pode ser só leitura falha.
  if (!city.isRetentionCity && isOcr && !city.fromLabel) {
    return makeResult(
      'alerta',
      EXPECTED_UNKNOWN_CITY,
      found,
      'Município do prestador não lido pelo OCR — confira no PDF o município dele e a retenção do ISS.',
    );
  }

  /** @type {IssRetention} */
  const required = city.isRetentionCity ? 'retido' : 'nao-retido';
  const cityDisplay = city.isRetentionCity ? ISS_RETENTION_CITY.display : city.display;
  const where = cityDisplay ? `em ${cityDisplay}` : `fora de ${ISS_RETENTION_CITY.display}`;
  const expected = `${RETENTION_DISPLAY[required]} (prestador ${where})`;

  if (retention === required) return makeResult('ok', expected, found, '');
  if (retention === null) {
    return makeResult('alerta', expected, '', 'Campo de retenção do ISS não localizado — confira no PDF.');
  }
  if (isOcr) {
    return makeResult('alerta', expected, found, `OCR indica ISS ${found.toLowerCase()} — confira no PDF.`);
  }
  return makeResult(
    'erro',
    expected,
    found,
    city.isRetentionCity
      ? `Prestador de ${ISS_RETENTION_CITY.display}: reemita a nota com o ISS retido pelo tomador.`
      : `Prestador fora de ${ISS_RETENTION_CITY.display}: reemita a nota com o ISS não retido.`,
  );
};

export default checkIssRetido;
