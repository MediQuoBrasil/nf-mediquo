/**
 * @file Localiza as datas de competência e de emissão da NFS-e no texto.
 *
 * Metodologia ("padrão de data + palavras antes"):
 *  1. Cada linha é dividida em colunas (separador " | " da reconstrução) e
 *     todas as datas são reconhecidas (ver `findDates`).
 *  2. Cada data é classificada pelo rótulo que a antecede na mesma coluna
 *     ("Competência: 21/09/2026", "Emissão da NFS-e 21/09/2026 16:22:09").
 *  3. Rótulo sem data na própria coluna procura o valor:
 *     a. na coluna seguinte da mesma linha ("Competência | 21/09/2026");
 *     b. na linha de baixo (layout em grade, como o DANFSe Nacional): mesma
 *        coluna quando o número de colunas coincide; senão, pela ordem
 *        (1º rótulo de data ↔ 1ª data sem rótulo, 2º ↔ 2ª...), só se as
 *        quantidades baterem.
 *  4. Havendo mais de um candidato, vence o rótulo mais específico
 *     ("emissão da NFS-e" > "emissão"); empate → o primeiro do documento.
 *
 * Datas de emissão da DPS/RPS e "Local de emissão" são reconhecidas, mas
 * descartadas (não são a emissão da NFS-e).
 */

import { DATE_LABEL_TERMS } from '../config/layout-terms.js';
import { findDates } from '../core/date-utils.js';
import { toCleanText, toUpperAscii } from '../core/text-utils.js';

/** @typedef {import('../core/date-utils.js').DateValue} DateValue */

/** @typedef {'competencia'|'emissao'|'outra-data'|'nenhum'} DateLabelKind */

/**
 * @typedef {Object} DateLabel
 * @property {DateLabelKind} kind
 * @property {number} score   Especificidade do rótulo (0 = não se aplica).
 */

/**
 * @typedef {Object} LabeledDate
 * @property {DateValue} value
 * @property {DateLabel} label   Rótulo encontrado antes da data na mesma coluna.
 */

/**
 * @typedef {Object} LineSegment
 * @property {LabeledDate[]} dates
 * @property {DateLabel[]} trailing   Rótulos após a última data da coluna (aguardando valor).
 */

/**
 * @typedef {Object} OrphanLabel
 * @property {number} segmentIndex
 * @property {DateLabel} label
 */

/**
 * @typedef {Object} DateHit
 * @property {'competencia'|'emissao'} kind
 * @property {number} score
 * @property {DateValue} value
 */

/**
 * @typedef {Object} DateFields
 * @property {DateValue|null} competencia
 * @property {DateValue|null} emissao
 */

/** @type {Readonly<DateLabel>} */
const NO_LABEL = Object.freeze({ kind: 'nenhum', score: 0 });
/** @type {Readonly<DateLabel>} */
const OTHER_DATE = Object.freeze({ kind: 'outra-data', score: 0 });

/** Linhas abaixo do rótulo em que o valor pode estar (pula 1 linha vazia/ruído de OCR). */
const VALUE_LINE_LOOKAHEAD = 2;

/**
 * Classifica uma palavra-chave pelo contexto imediato.
 * @param {string} keyword
 * @param {string} before   Texto desde a palavra-chave anterior.
 * @param {string} after    Texto até a próxima palavra-chave.
 * @returns {DateLabel}
 */
const classifyKeyword = (keyword, before, after) => {
  const competenciaScore = DATE_LABEL_TERMS.competencia[keyword];
  if (competenciaScore) return { kind: 'competencia', score: competenciaScore };
  if (DATE_LABEL_TERMS.otherDocument.test(after) || DATE_LABEL_TERMS.notADate.test(before)) {
    return OTHER_DATE;
  }
  return { kind: 'emissao', score: DATE_LABEL_TERMS.nfseHint.test(after) ? 2 : 1 };
};

/**
 * Lista, em ordem, os rótulos de data presentes num trecho de texto.
 * @param {string} rawText
 * @returns {DateLabel[]}
 */
const extractLabels = (rawText) => {
  const text = toCleanText(rawText.replace(DATE_LABEL_TERMS.combined, 'COMPETENCIA'));
  const matches = [...text.matchAll(DATE_LABEL_TERMS.keywords)];
  return matches.map((match, index) => {
    const start = match.index ?? 0;
    const previous = matches[index - 1];
    const before = text.slice(previous ? (previous.index ?? 0) + previous[0].length : 0, start);
    const after = text.slice(start + match[0].length, matches[index + 1]?.index ?? text.length);
    return classifyKeyword(match[0], before, after);
  });
};

/**
 * Analisa uma coluna: datas com seus rótulos e rótulos pendentes no fim.
 * @param {string} text  Coluna em maiúsculas sem acentos.
 * @returns {LineSegment}
 */
const parseSegment = (text) => {
  const matches = findDates(text);
  const dates = matches.map((match, index) => {
    const contextStart = index === 0 ? 0 : matches[index - 1].end;
    const label = extractLabels(text.slice(contextStart, match.index)).pop() ?? NO_LABEL;
    return { value: match.value, label };
  });
  const trailingStart = matches.length === 0 ? 0 : matches[matches.length - 1].end;
  return { dates, trailing: extractLabels(text.slice(trailingStart)) };
};

/**
 * @param {string} line
 * @returns {LineSegment[]}
 */
const parseLine = (line) => toUpperAscii(line).split('|').map(parseSegment);

/**
 * Próxima linha que contém datas (layout em grade). Para se encontrar antes
 * outra linha de rótulos — os valores abaixo dela pertencem a ela.
 * @param {ReadonlyArray<LineSegment[]>} parsed
 * @param {number} lineIndex
 * @returns {LineSegment[]|null}
 */
const findValueLine = (parsed, lineIndex) => {
  for (let offset = 1; offset <= VALUE_LINE_LOOKAHEAD; offset += 1) {
    const candidate = parsed[lineIndex + offset];
    if (!candidate) return null;
    if (candidate.some((segment) => segment.dates.length > 0)) return candidate;
    if (candidate.some((segment) => segment.trailing.length > 0)) return null;
  }
  return null;
};

/**
 * Seleciona o melhor candidato de um tipo (maior especificidade; empate → primeiro).
 * @param {ReadonlyArray<DateHit>} hits
 * @param {'competencia'|'emissao'} kind
 * @returns {DateValue|null}
 */
const pickBest = (hits, kind) => {
  const best = hits
    .filter((hit) => hit.kind === kind)
    .reduce(
      (/** @type {DateHit|null} */ acc, hit) => (!acc || hit.score > acc.score ? hit : acc),
      null,
    );
  return best ? best.value : null;
};

/**
 * Localiza competência e data de emissão da NFS-e.
 * @param {ReadonlyArray<string>} lines  Linhas do documento (texto digital ou OCR).
 * @returns {DateFields}
 */
export const findDateFields = (lines) => {
  const parsed = lines.map(parseLine);
  /** @type {DateHit[]} */
  const hits = [];
  /** @type {Set<LabeledDate>} */
  const used = new Set();

  /**
   * Data ainda sem dono e sem rótulo próprio.
   * @param {LabeledDate} date
   * @returns {boolean}
   */
  const isFree = (date) => date.label.kind === 'nenhum' && !used.has(date);

  /**
   * Associa rótulo e data (consome a data mesmo para rótulos descartados).
   * @param {DateLabel} label
   * @param {LabeledDate} date
   * @returns {void}
   */
  const assign = (label, date) => {
    if (used.has(date)) return;
    used.add(date);
    if (label.kind === 'competencia' || label.kind === 'emissao') {
      hits.push({ kind: label.kind, score: label.score, value: date.value });
    }
  };

  /**
   * Rótulos sem valor na linha → valores da linha de baixo.
   * @param {OrphanLabel[]} orphans
   * @param {LineSegment[]} segments  Linha dos rótulos.
   * @param {LineSegment[]} below     Linha dos valores.
   * @returns {void}
   */
  const assignFromBelow = (orphans, segments, below) => {
    if (below.length === segments.length) {
      segments.forEach((_, segmentIndex) => {
        const free = below[segmentIndex].dates.filter(isFree);
        orphans
          .filter((orphan) => orphan.segmentIndex === segmentIndex)
          .forEach((orphan, order) => { if (free[order]) assign(orphan.label, free[order]); });
      });
      return;
    }
    const free = below.flatMap((segment) => segment.dates.filter(isFree));
    if (free.length !== orphans.length) return;
    orphans.forEach((orphan, order) => assign(orphan.label, free[order]));
  };

  parsed.forEach((segments, lineIndex) => {
    // 1. Rótulo e data na mesma coluna.
    segments.forEach((segment) => segment.dates
      .filter((date) => date.label.kind !== 'nenhum')
      .forEach((date) => assign(date.label, date)));

    // 2. Rótulo no fim de uma coluna, data no início da coluna seguinte.
    /** @type {OrphanLabel[]} */
    const orphans = [];
    segments.forEach((segment, segmentIndex) => {
      if (segment.trailing.length === 0) return;
      const nextDates = segments[segmentIndex + 1]?.dates ?? [];
      const firstLabeled = nextDates.findIndex((date) => date.label.kind !== 'nenhum');
      const leadingEnd = firstLabeled === -1 ? nextDates.length : firstLabeled;
      const leading = nextDates.slice(0, leadingEnd).filter(isFree);
      if (leading.length === segment.trailing.length) {
        segment.trailing.forEach((label, order) => assign(label, leading[order]));
        return;
      }
      segment.trailing.forEach((label) => orphans.push({ segmentIndex, label }));
    });

    // 3. Layout em grade: valor na linha de baixo.
    if (orphans.length === 0) return;
    const below = findValueLine(parsed, lineIndex);
    if (below) assignFromBelow(orphans, segments, below);
  });

  return { competencia: pickBest(hits, 'competencia'), emissao: pickBest(hits, 'emissao') };
};

export default findDateFields;
