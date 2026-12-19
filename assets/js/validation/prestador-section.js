/**
 * @file Localiza a seção do PRESTADOR e identifica o município do endereço
 * dele (usado na regra do ISS retido).
 *
 * A seção vai do cabeçalho do prestador até o início da seção do tomador
 * (ou de outra seção conhecida), com teto de linhas — assim o endereço da
 * MediQuo (tomador, também em Belo Horizonte) nunca é confundido com o do
 * prestador.
 */

import { LIMITS } from '../config/app.js';
import {
  FIELD_LABELS, PRESTADOR_START_EXCLUSIONS, PRESTADOR_START_PATTERNS,
  SECTION_END_PATTERNS, SECTION_MAX_LINES, SECTION_START_PATTERNS,
} from '../config/layout-terms.js';
import { ISS_RETENTION_CITY } from '../config/tributos.js';
import { findBestWindow, onlyDigits, toCleanText } from '../core/text-utils.js';
import { buildSectionText, extractLabelValue } from './tomador-section.js';

/** @typedef {import('./tomador-section.js').SectionText} SectionText */

/**
 * @typedef {Object} PrestadorCity
 * @property {boolean} sectionFound
 * @property {boolean} isRetentionCity  Prestador em Belo Horizonte/MG.
 * @property {string} display           Município lido (ou "" se não houver rótulo).
 * @property {boolean} fromLabel        Município lido de um rótulo (e não por menção no texto).
 */

/**
 * Recorta as linhas da seção do prestador.
 * @param {ReadonlyArray<string>} documentLines
 * @returns {SectionText|null}
 */
export const extractPrestadorSection = (documentLines) => {
  const cleanLines = documentLines.map(toCleanText);
  const start = PRESTADOR_START_PATTERNS
    .map((pattern) => cleanLines.findIndex((line) => !PRESTADOR_START_EXCLUSIONS.test(line)
      && pattern.test(line)))
    .find((index) => index !== -1) ?? -1;
  if (start === -1) return null;

  const limit = Math.min(cleanLines.length, start + 1 + SECTION_MAX_LINES);
  const endPatterns = [...SECTION_START_PATTERNS, ...SECTION_END_PATTERNS];
  let end = limit;
  for (let index = start + 1; index < limit; index += 1) {
    if (endPatterns.some((pattern) => pattern.test(cleanLines[index]))) {
      end = index;
      break;
    }
  }
  return buildSectionText(documentLines.slice(start, end));
};

/**
 * Indica se o texto cita Belo Horizonte (nome ou código IBGE 3106200).
 * Em OCR, aceita grafia aproximada.
 * @param {string} cleanText  Texto no formato limpo.
 * @param {boolean} isOcr
 * @returns {boolean}
 */
const mentionsRetentionCity = (cleanText, isOcr) => {
  const tokens = cleanText.split(' ').filter(Boolean);
  const match = findBestWindow(tokens, ISS_RETENTION_CITY.name);
  const threshold = isOcr ? LIMITS.fuzzyThreshold : 1;
  return match.similarity >= threshold || onlyDigits(cleanText).includes(ISS_RETENTION_CITY.ibge);
};

/**
 * Município do prestador.
 * Com rótulo de município na seção, decide pelo valor do rótulo; sem rótulo
 * (endereço em texto corrido, ex.: Uberaba), decide pela menção a Belo
 * Horizonte em qualquer ponto da seção.
 * @param {ReadonlyArray<string>} documentLines
 * @param {boolean} isOcr
 * @returns {PrestadorCity}
 */
export const detectPrestadorCity = (documentLines, isOcr) => {
  const section = extractPrestadorSection(documentLines);
  if (!section) {
    return {
      sectionFound: false, isRetentionCity: false, display: '', fromLabel: false,
    };
  }

  const labeled = extractLabelValue(section.cleanLines, FIELD_LABELS.municipio).replace(/\|/g, ' ').trim();
  if (labeled) {
    return {
      sectionFound: true,
      isRetentionCity: mentionsRetentionCity(labeled, isOcr),
      display: labeled,
      fromLabel: true,
    };
  }
  return {
    sectionFound: true,
    isRetentionCity: mentionsRetentionCity(section.compact, isOcr),
    display: '',
    fromLabel: false,
  };
};

export default detectPrestadorCity;
