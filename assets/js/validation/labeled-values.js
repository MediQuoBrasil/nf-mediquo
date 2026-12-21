/**
 * @file Localizador genérico "rótulo → valor" sobre as linhas com posição.
 *
 * Para cada ocorrência do rótulo (na ordem de prioridade dos rótulos e, em
 * seguida, na ordem do documento), o valor é procurado em:
 *  1. o restante da mesma coluna ("VALOR DO SERVIÇO: R$ 2.000,00");
 *  2. a coluna seguinte da mesma linha ("Retenções Federais | 27,39");
 *  3. a linha de baixo, na coluna que ocupa a mesma faixa horizontal do
 *     rótulo (layouts em grade: DANFSe Nacional, Prefeitura de Santos,
 *     Uberaba...); sem sobreposição (rótulo curto à esquerda e valor à direita da
 *     célula, como na Prefeitura de BH), vale o valor contido na coluna do rótulo.
 *     Casar pela posição — e não pela ordem das colunas — evita
 *     erro quando uma célula está vazia ou o título da seção ocupa a 1ª coluna.
 *     Exceção: no OCR as posições são aproximadas (caracteres) e "escorregam"
 *     entre linhas; ali vale a mesma ordem de coluna e, na falta dela, a posição.
 *
 * O primeiro candidato que o `parse` aceitar vence.
 */

import { xSpanOf } from '../core/text-layout.js';
import { toUpperAscii } from '../core/text-utils.js';

/** @typedef {import('../core/text-layout.js').TextRow} TextRow */
/** @typedef {import('../core/text-layout.js').TextSegment} TextSegment */
/** @typedef {import('../config/layout-terms.js').ValueLabelSpec} ValueLabelSpec */

/**
 * @template T
 * @typedef {Object} LabeledValue
 * @property {T} value         Resultado do `parse`.
 * @property {string} text     Texto bruto da célula (para exibição).
 * @property {number} rowIndex Linha do rótulo.
 */

/** Linhas abaixo do rótulo em que o valor pode estar (pula 1 linha de ruído). */
const VALUE_ROW_LOOKAHEAD = 2;

/**
 * Regex de um rótulo como palavras inteiras, com pontuação flexível entre elas.
 * @param {string} label  Ex.: "VALOR DA OPERACAO SERVICO".
 * @returns {RegExp}
 */
const labelRegExp = (label) => new RegExp(
  `(?<![A-Z0-9])${label.split(' ').join('[^A-Z0-9|]+')}(?![A-Z0-9])`,
);

/**
 * Coluna da linha que mais se sobrepõe à faixa horizontal informada.
 * @param {TextRow} row
 * @param {{x0: number, x1: number}} span
 * @returns {TextSegment|null}
 */
const segmentUnder = (row, span) => row.segments.reduce(
  (/** @type {{segment: TextSegment|null, overlap: number}} */ best, segment) => {
    const overlap = Math.min(segment.x1, span.x1) - Math.max(segment.x0, span.x0);
    return overlap > best.overlap ? { segment, overlap } : best;
  },
  { segment: null, overlap: 0 },
).segment;

/**
 * Coluna da linha contida entre o início do rótulo e o início do rótulo seguinte.
 * @param {TextRow} row
 * @param {number} x0      Início do rótulo.
 * @param {number} nextX0  Início do rótulo seguinte (`Infinity` no último).
 * @returns {TextSegment|null}
 */
const segmentWithin = (row, x0, nextX0) => row.segments
  .find((segment) => segment.x0 >= x0 && segment.x1 <= nextX0) ?? null;

/**
 * Procura o valor de uma ocorrência de rótulo (mesma coluna → coluna seguinte → linha de baixo).
 * @template T
 * @param {ReadonlyArray<TextRow>} rows
 * @param {number} rowIndex
 * @param {number} segmentIndex
 * @param {{start: number, end: number}} match  Posição do rótulo no texto da coluna.
 * @param {(text: string) => T|null} parse
 * @returns {LabeledValue<T>|null}
 */
const valueAfterLabel = (rows, rowIndex, segmentIndex, match, parse) => {
  const { segments } = rows[rowIndex];
  const segment = segments[segmentIndex];

  /**
   * @param {string} text
   * @returns {LabeledValue<T>|null}
   */
  const tryText = (text) => {
    if (text.trim() === '') return null;
    const value = parse(text);
    return value === null ? null : { value, text: text.trim(), rowIndex };
  };

  const sameColumn = tryText(segment.text.slice(match.end));
  if (sameColumn) return sameColumn;

  const nextColumn = segments[segmentIndex + 1];
  const sameRow = nextColumn ? tryText(nextColumn.text) : null;
  if (sameRow) return sameRow;

  const span = xSpanOf(segment, match.start, match.end);
  for (let offset = 1; offset <= VALUE_ROW_LOOKAHEAD; offset += 1) {
    const below = rows[rowIndex + offset];
    if (!below) return null;
    const cell = rows[rowIndex].fromOcr
      ? below.segments[segmentIndex] ?? segmentUnder(below, span)
      : segmentUnder(below, span) ?? segmentWithin(below, span.x0, nextColumn?.x0 ?? Infinity);
    // A primeira linha com algo sob o rótulo decide (valor ou outro rótulo).
    if (cell) return tryText(cell.text);
  }
  return null;
};

/**
 * Localiza o valor de um campo pelo seu rótulo.
 * @template T
 * @param {ReadonlyArray<TextRow>} rows
 * @param {Readonly<ValueLabelSpec>} spec
 * @param {(text: string) => T|null} parse  Interpreta o texto candidato
 *                                          (`null` = não é um valor deste campo).
 * @returns {LabeledValue<T>|null}
 */
export const findLabeledValue = (rows, spec, parse) => {
  const upperRows = rows.map((row) => row.segments.map((segment) => toUpperAscii(segment.text)));
  for (let labelIndex = 0; labelIndex < spec.labels.length; labelIndex += 1) {
    const pattern = labelRegExp(spec.labels[labelIndex]);
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      for (let segmentIndex = 0; segmentIndex < upperRows[rowIndex].length; segmentIndex += 1) {
        const text = upperRows[rowIndex][segmentIndex];
        const match = spec.exclude?.test(text) ? null : pattern.exec(text);
        if (match) {
          const found = valueAfterLabel(rows, rowIndex, segmentIndex, {
            start: match.index, end: match.index + match[0].length,
          }, parse);
          if (found) return found;
        }
      }
    }
  }
  return null;
};

export default findLabeledValue;
