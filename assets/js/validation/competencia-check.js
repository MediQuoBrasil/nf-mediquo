/**
 * @file Regra da competência: a competência da NFS-e deve estar no MESMO
 * MÊS/ANO da data de emissão da NFS-e (o dia pode ser diferente).
 *
 *  - Competência 21/09/2026 × emissão 21/09/2026 16:22:09 → ok
 *  - Competência 20/09/2026 × emissão 21/09/2026 12:21:05 → ok
 *  - Competência 21/08/2026 × emissão 21/09/2026 16:22:09 → erro
 *
 * Fallback: se a data de emissão não for localizada, a competência é
 * comparada com o mês atual (ex.: em outubro, precisa ser xx/10/aaaa).
 * Em leitura por OCR, divergências viram "alerta" (o OCR pode trocar dígitos).
 */

import { formatMonthYear, isSameMonth, toMonthValue } from '../core/date-utils.js';
import { findDateFields } from './date-fields.js';

/** @typedef {import('./field-checks.js').FieldCheck} FieldCheck */
/** @typedef {import('./field-checks.js').CheckStatus} CheckStatus */

/**
 * @typedef {Object} CompetenciaInput
 * @property {ReadonlyArray<string>} lines   Linhas do documento inteiro.
 * @property {boolean} isOcr                 Texto (ao menos parcialmente) vindo de OCR.
 * @property {Date} referenceDate            "Hoje" — usado só no fallback.
 */

const FIELD = 'competencia';
const LABEL = 'Competência';

/**
 * Fábrica de resultado no mesmo formato de `FieldCheck`.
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
 * Verifica se a competência está no mesmo mês da emissão (ou do mês atual).
 * @param {CompetenciaInput} input
 * @returns {FieldCheck}
 * @throws {TypeError} Se `referenceDate` for inválida.
 */
export const checkCompetencia = ({ lines, isOcr, referenceDate }) => {
  const { competencia, emissao } = findDateFields(lines);
  const reference = emissao ?? toMonthValue(referenceDate);
  const expected = emissao
    ? `${formatMonthYear(emissao)} (mês da emissão: ${emissao.display})`
    : `${formatMonthYear(reference)} (mês atual)`;

  if (!competencia) {
    return makeResult('alerta', expected, '', 'Competência não localizada — confira o campo no PDF.');
  }
  if (isSameMonth(competencia, reference)) {
    const note = emissao ? '' : 'Data de emissão não localizada — competência comparada com o mês atual.';
    return makeResult('ok', expected, competencia.display, note);
  }

  const status = isOcr ? 'alerta' : 'erro';
  if (!emissao) {
    return makeResult(status, expected, competencia.display, 'Data de emissão não localizada e competência fora do mês atual.');
  }
  const note = isOcr
    ? 'OCR leu a competência em mês diferente da emissão — confira no PDF.'
    : 'Competência em mês diferente da emissão da NFS-e. Reemita com a competência correta.';
  return makeResult(status, expected, competencia.display, note);
};

export default checkCompetencia;
