/**
 * @file Regra das retenções federais sobre o valor do serviço
 * (referência: "Cálculo_Impostos.xlsx"):
 *
 *   PIS 0,65% · COFINS 3% · CSLL 1% · IRRF 1,5% · total 6,15%
 *   Ex.: NF de R$ 1.000,00 → 6,50 · 30,00 · 10,00 · 15,00 · total 61,50
 *
 * A nota pode trazer os tributos separados ou só a retenção somada:
 *  - Separados: cada tributo destacado tem de bater com a sua alíquota, e os
 *    quatro precisam estar presentes. O DANFSe Nacional agrupa PIS+COFINS+CSLL
 *    em "Contribuições Sociais - Retidas" (4,65%) — aceito como equivalente.
 *  - Somados: o total ("Retenções Federais") tem de bater 6,15%.
 *  - Havendo os dois, ambos são conferidos.
 *
 * Aprovação automática:
 *  - DANFSe com "Descrição Contrib. Sociais - Retidas: 0 - PIS/COFINS/CSLL
 *    Não Retidos" (regra da MediQuo, vale para qualquer prestador);
 *  - prestador optante do Simples Nacional sem retenção ("não se aplica");
 *  - NFS-e da Prefeitura de BH com PIS, COFINS e CSLL zerados: equivale ao
 *    "0 - PIS/COFINS/CSLL Não Retidos" do DANFSe (o layout não informa o regime).
 * Em leitura por OCR, divergências viram "alerta" (o OCR pode trocar dígitos).
 */

import { VALUE_LABELS } from '../config/layout-terms.js';
import {
  COFINS, CONTRIB_SOCIAIS_NAO_RETIDAS_CODE, CONTRIBUICOES_SOCIAIS, CSLL, IRRF, PIS, TOLERANCE_CENTS,
  TOTAL_RETENCOES,
} from '../config/tributos.js';
import {
  applyRate, centsOf, formatBasisPoints, formatEffectiveRate, formatMoney, parseMoney,
} from '../core/money-utils.js';
import { toCleanText, toUpperAscii } from '../core/text-utils.js';
import { findLabeledValue } from './labeled-values.js';
import { detectSimplesNacional } from './simples-nacional.js';

/** @typedef {import('./field-checks.js').FieldCheck} FieldCheck */
/** @typedef {import('./field-checks.js').CheckStatus} CheckStatus */
/** @typedef {import('../core/text-layout.js').TextRow} TextRow */
/** @typedef {import('../core/money-utils.js').MoneyCell} MoneyCell */
/** @typedef {import('../config/tributos.js').RetentionRate} RetentionRate */

/**
 * @typedef {Object} RetencoesInput
 * @property {ReadonlyArray<TextRow>} rows  Linhas do documento inteiro, com posição.
 * @property {boolean} isOcr
 */

/**
 * @typedef {Object} TaxReading
 * @property {RetentionRate} rate
 * @property {MoneyCell|null} cell   `null` = campo não localizado na nota.
 */

/**
 * NFS-e da Prefeitura de BH (texto limpo do documento). Este layout não informa o
 * regime do prestador (Simples Nacional).
 * @type {RegExp}
 */
const LAYOUT_PREFEITURA_BH = /\bPREFEITURA MUNICIPAL DE BELO HORIZONTE\b.*\bVL TOTAL DOS SERVICOS\b/;

const FULL_RULE = 'PIS 0,65%, COFINS 3%, CSLL 1% e IRRF 1,5% (total 6,15%)';

/**
 * Fábrica de resultado no formato de `FieldCheck`.
 * @param {RetentionRate} rate
 * @param {CheckStatus} status
 * @param {string} expected
 * @param {string} found
 * @param {string} note
 * @returns {FieldCheck}
 */
const makeResult = (rate, status, expected, found, note) => ({
  field: rate.field, label: rate.label, status, expected, found, note,
});

/**
 * Valor monetário positivo (base de cálculo).
 * @param {string} text
 * @returns {number|null} Centavos.
 */
const parsePositiveMoney = (text) => {
  const cell = parseMoney(text);
  return cell?.kind === 'valor' && cell.cents > 0 ? cell.cents : null;
};

/**
 * Código numérico do campo "Descrição Contrib. Sociais - Retidas"
 * (ex.: "0 - PIS/COFINS/CSLL Não Retidos" → "0").
 * @param {string} text
 * @returns {string|null} `null` = não é um valor deste campo.
 */
const parseContribDescriptionCode = (text) => /^\s*(\d+)\s*-/.exec(toUpperAscii(text))?.[1] ?? null;

/**
 * Lê um tributo da nota.
 * @param {ReadonlyArray<TextRow>} rows
 * @param {RetentionRate} rate
 * @param {Readonly<import('../config/layout-terms.js').ValueLabelSpec>} spec
 * @returns {TaxReading}
 */
const readTax = (rows, rate, spec) => ({
  rate, cell: findLabeledValue(rows, spec, parseMoney)?.value ?? null,
});

/**
 * Compara o valor retido com a alíquota sobre a base.
 * @param {TaxReading} reading
 * @param {number} baseCents
 * @param {number} toleranceCents
 * @param {boolean} isOcr
 * @returns {FieldCheck}
 */
const compareWithRate = ({ rate, cell }, baseCents, toleranceCents, isOcr) => {
  const expectedCents = applyRate(baseCents, rate.basisPoints);
  const expected = `${formatMoney(expectedCents)} (${formatBasisPoints(rate.basisPoints)})`;
  const foundCents = centsOf(cell);
  /** @type {string} */
  let found = '';
  if (cell) {
    found = foundCents > 0
      ? `${formatMoney(foundCents)} (${formatEffectiveRate(foundCents, baseCents)})`
      : 'Não retido';
  }

  if (Math.abs(foundCents - expectedCents) <= toleranceCents) {
    return makeResult(rate, 'ok', expected, found, '');
  }
  const rule = `${formatBasisPoints(rate.basisPoints)} de ${formatMoney(baseCents)}`;
  const note = isOcr
    ? 'OCR leu valor diferente do esperado — confira no PDF.'
    : `Valor correto: ${rule} = ${formatMoney(expectedCents)}.`;
  return makeResult(rate, isOcr ? 'alerta' : 'erro', expected, found, note);
};

/**
 * Verifica as retenções federais da nota.
 * @param {RetencoesInput} input
 * @returns {FieldCheck[]} Um resultado por tributo conferido (ou um único
 *                         resultado "Retenções federais" quando não há o que conferir).
 */
export const checkRetencoesFederais = ({ rows, isOcr }) => {
  const description = findLabeledValue(rows, VALUE_LABELS.descricaoContribSociais, parseContribDescriptionCode);
  if (description?.value === CONTRIB_SOCIAIS_NAO_RETIDAS_CODE) {
    return [makeResult(
      TOTAL_RETENCOES,
      'ok',
      'Aprovada (PIS/COFINS/CSLL não retidos)',
      description.text,
      'Nota declara "0 - PIS/COFINS/CSLL Não Retidos": aprovada na análise de impostos.',
    )];
  }

  const pis = readTax(rows, PIS, VALUE_LABELS.pis);
  const cofins = readTax(rows, COFINS, VALUE_LABELS.cofins);
  const csll = readTax(rows, CSLL, VALUE_LABELS.csll);
  const irrf = readTax(rows, IRRF, VALUE_LABELS.irrf);
  const social = readTax(rows, CONTRIBUICOES_SOCIAIS, VALUE_LABELS.contribuicoesSociais);
  const total = readTax(rows, TOTAL_RETENCOES, VALUE_LABELS.totalRetencoes);
  const separateContribs = [pis, cofins, csll];
  const readings = [...separateContribs, irrf, social, total];
  const hasRetention = readings.some((reading) => centsOf(reading.cell) > 0);

  if (!hasRetention && detectSimplesNacional(rows) === 'optante') {
    return [makeResult(
      TOTAL_RETENCOES,
      'ok',
      'Não se aplica (Simples Nacional)',
      'Sem retenção',
      'Prestador optante do Simples Nacional: não há retenção de PIS, COFINS, CSLL e IRRF.',
    )];
  }

  const contribsZeradas = separateContribs.every((reading) => reading.cell?.kind === 'valor');
  if (!hasRetention && contribsZeradas
    && LAYOUT_PREFEITURA_BH.test(toCleanText(rows.map((row) => row.text).join(' ')))) {
    return [makeResult(
      TOTAL_RETENCOES,
      'ok',
      'Aprovada (PIS/COFINS/CSLL não retidos)',
      'Sem retenção',
      'NFS-e da Prefeitura de BH com PIS, COFINS e CSLL zerados: aprovada na análise de impostos.',
    )];
  }

  const baseCents = findLabeledValue(rows, VALUE_LABELS.valorServico, parsePositiveMoney)?.value ?? null;
  if (baseCents === null) {
    return [makeResult(
      TOTAL_RETENCOES,
      'alerta',
      '6,15% do valor do serviço',
      '',
      'Valor do serviço não localizado — confira as retenções manualmente.',
    )];
  }

  const totalExpected = `${formatMoney(applyRate(baseCents, TOTAL_RETENCOES.basisPoints))} (6,15%)`;
  if (!hasRetention) {
    const anyFieldFound = readings.some((reading) => reading.cell !== null);
    if (!anyFieldFound) {
      return [makeResult(
        TOTAL_RETENCOES,
        'alerta',
        totalExpected,
        '',
        'Campos de retenção federal não localizados — confira no PDF.',
      )];
    }
    return [makeResult(
      TOTAL_RETENCOES,
      isOcr ? 'alerta' : 'erro',
      totalExpected,
      'Sem retenção',
      `Nenhuma retenção federal destacada. Retenha ${FULL_RULE}.`,
    )];
  }

  const hasSeparate = separateContribs.some((reading) => centsOf(reading.cell) > 0);
  const hasGrouped = centsOf(social.cell) > 0;
  const isItemized = hasSeparate || hasGrouped || centsOf(irrf.cell) > 0;
  /** @type {Array<[TaxReading, number]>} Tributo destacado × tolerância. */
  let itemized = [];
  if (isItemized) {
    const contribs = hasSeparate || !hasGrouped
      ? separateContribs.map((reading) => /** @type {[TaxReading, number]} */ ([reading, TOLERANCE_CENTS.item]))
      : [([social, TOLERANCE_CENTS.aggregate])];
    itemized = [...contribs, [irrf, TOLERANCE_CENTS.item]];
  }
  const checks = itemized.map(([reading, tolerance]) => compareWithRate(reading, baseCents, tolerance, isOcr));
  if (centsOf(total.cell) === 0) return checks;

  const totalCheck = compareWithRate(total, baseCents, TOLERANCE_CENTS.aggregate, isOcr);
  // Emissor que trunca cada tributo: o total é a soma exata dos itens corretos
  // (ex.: 8,02 + 37,03 + 12,34 + 18,51 = 75,90 para 6,15% de 1.234,56 = 75,93).
  const itemsSum = itemized.reduce((sum, [reading]) => sum + centsOf(reading.cell), 0);
  const isSumOfValidItems = checks.length > 0 && checks.every((check) => check.status === 'ok')
    && Math.abs(centsOf(total.cell) - itemsSum) <= TOLERANCE_CENTS.item;
  return [...checks, isSumOfValidItems ? { ...totalCheck, status: 'ok', note: '' } : totalCheck];
};

export default checkRetencoesFederais;
