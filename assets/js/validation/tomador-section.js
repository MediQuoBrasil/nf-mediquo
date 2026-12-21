/**
 * @file Localiza a seção do tomador no texto e prepara suas representações
 * (linhas limpas, tokens, dígitos) para as verificações de campo.
 */

import {
  ADDRESS_ABBREVIATIONS, AUXILIARY_LABELS, FIELD_LABELS, SECTION_END_PATTERNS,
  SECTION_MAX_LINES, SECTION_START_EXCLUSIONS, SECTION_START_PATTERNS,
} from '../config/layout-terms.js';
import { onlyDigits, toCleanText, toUpperAscii } from '../core/text-utils.js';

/**
 * @typedef {Object} SectionText
 * @property {string[]} cleanLines  Linhas limpas (com separador " | ").
 * @property {string} raw           Linhas em maiúsculas sem acento, com pontuação
 *                                  (usado nas regex de CEP/CNPJ).
 * @property {string} compact       Texto limpo, sem separadores, abreviações expandidas.
 * @property {string[]} tokens      `compact` dividido em palavras.
 * @property {string} digits        Todos os dígitos da seção, em sequência.
 */

/**
 * @typedef {Object} SectionLocation
 * @property {boolean} found
 * @property {number} start     Índice da linha de cabeçalho (-1 se não achou).
 * @property {number} end       Índice exclusivo de fim.
 * @property {boolean} closed   Se um cabeçalho de fim foi encontrado.
 */

/**
 * Todos os rótulos conhecidos, do mais longo para o mais curto
 * (garante que "MUNICIPIO SIGLA UF" seja testado antes de "UF").
 * @type {ReadonlyArray<string>}
 */
const ALL_LABELS = Object.freeze(
  [...new Set([...Object.values(FIELD_LABELS).flat(), ...AUXILIARY_LABELS])]
    .sort((left, right) => right.length - left.length),
);

/**
 * Escapa texto para uso literal em RegExp.
 * @param {string} text
 * @returns {string}
 */
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Cria regex que casa o rótulo como palavra(s) inteira(s).
 * @param {string} label
 * @returns {RegExp}
 */
const labelRegExp = (label) => new RegExp(`(?:^|[ |])${escapeRegExp(label)}(?=$|[ |])`);

/**
 * Expande abreviações comuns de endereço ("STA" → "SANTA").
 * @param {string} cleanText
 * @returns {string}
 */
const expandAbbreviations = (cleanText) => ADDRESS_ABBREVIATIONS
  .reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), cleanText);

/**
 * "Tomador" sozinho como VALOR do campo da linha de cima ("Responsável pela
 * Retenção", na NFS-e da Prefeitura de BH) não abre a seção do tomador.
 * @param {ReadonlyArray<string>} cleanLines
 * @param {number} index
 * @returns {boolean}
 */
const isRetentionFieldValue = (cleanLines, index) => cleanLines[index] === 'TOMADOR'
  && SECTION_START_EXCLUSIONS.test(cleanLines[index - 1] ?? '');

/**
 * Encontra início e fim da seção do tomador.
 * @param {ReadonlyArray<string>} cleanLines
 * @returns {SectionLocation}
 */
export const locateTomadorSection = (cleanLines) => {
  const start = cleanLines.findIndex((line, index) => !SECTION_START_EXCLUSIONS.test(line)
    && !isRetentionFieldValue(cleanLines, index)
    && SECTION_START_PATTERNS.some((pattern) => pattern.test(line)));
  if (start === -1) {
    return {
      found: false, start: -1, end: -1, closed: false,
    };
  }

  const limit = Math.min(cleanLines.length, start + 1 + SECTION_MAX_LINES);
  for (let index = start + 1; index < limit; index += 1) {
    if (SECTION_END_PATTERNS.some((pattern) => pattern.test(cleanLines[index]))) {
      return {
        found: true, start, end: index, closed: true,
      };
    }
  }
  return {
    found: true, start, end: limit, closed: false,
  };
};

/**
 * Monta as representações de um conjunto de linhas.
 * @param {ReadonlyArray<string>} rawLines  Linhas originais.
 * @returns {SectionText}
 */
export const buildSectionText = (rawLines) => {
  const cleanLines = rawLines.map(toCleanText);
  const compact = expandAbbreviations(cleanLines.join(' ').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim());
  return {
    cleanLines,
    raw: rawLines.map(toUpperAscii).join('\n'),
    compact,
    tokens: compact.split(' ').filter(Boolean),
    digits: onlyDigits(rawLines.join(' ')),
  };
};

/**
 * Recorta a seção do tomador a partir das linhas do documento.
 * @param {ReadonlyArray<string>} documentLines
 * @returns {{location: SectionLocation, section: SectionText|null}}
 */
export const extractTomadorSection = (documentLines) => {
  const cleanLines = documentLines.map(toCleanText);
  const location = locateTomadorSection(cleanLines);
  if (!location.found) return { location, section: null };
  return { location, section: buildSectionText(documentLines.slice(location.start, location.end)) };
};

/**
 * Corta o texto no primeiro rótulo conhecido.
 * @param {string} text
 * @returns {string}
 */
const cutAtNextLabel = (text) => {
  const cutAt = ALL_LABELS
    .map((other) => labelRegExp(other).exec(text)?.index ?? -1)
    .filter((index) => index >= 0)
    .reduce((min, index) => Math.min(min, index), text.length);
  return text.slice(0, cutAt).trim();
};

/**
 * Layout em grade (DANFSe Nacional): rótulos numa linha e valores na linha
 * seguinte, alinhados por coluna. Devolve o valor da mesma coluna.
 * @param {string} labelLine
 * @param {string|undefined} nextLine
 * @param {number} labelIndex  Posição do rótulo em `labelLine`.
 * @returns {string}
 */
const valueFromNextLineColumn = (labelLine, nextLine, labelIndex) => {
  if (!nextLine) return '';
  const column = (labelLine.slice(0, labelIndex).match(/\|/g) ?? []).length;
  const labelColumns = labelLine.split('|');
  const valueColumns = nextLine.split('|');
  if (labelColumns.length !== valueColumns.length) return '';
  return cutAtNextLabel(valueColumns[column] ?? '');
};

/**
 * Extrai o valor de um rótulo: primeiro na mesma linha (parando no próximo
 * rótulo ou separador de coluna); se vazio, na mesma coluna da linha seguinte.
 * Ex.: "MUNICIPIO CONTAGEM UF MG" + rótulos de município → "CONTAGEM".
 * @param {ReadonlyArray<string>} cleanLines
 * @param {ReadonlyArray<string>} labels
 * @returns {string} Valor encontrado ou string vazia.
 */
export const extractLabelValue = (cleanLines, labels) => {
  const ordered = [...labels].sort((left, right) => right.length - left.length);
  for (let lineIndex = 0; lineIndex < cleanLines.length; lineIndex += 1) {
    const line = cleanLines[lineIndex];
    const label = ordered.find((candidate) => labelRegExp(candidate).test(line));
    const match = label ? labelRegExp(label).exec(line) : null;
    if (match) {
      const afterLabel = line.slice(match.index + match[0].length);
      const sameLine = cutAtNextLabel(afterLabel.split('|')[0]);
      if (sameLine) return sameLine;
      const below = valueFromNextLineColumn(line, cleanLines[lineIndex + 1], match.index + 1);
      if (below) return below;
    }
  }
  return '';
};

/**
 * Informa se algum dos rótulos aparece na seção.
 * @param {ReadonlyArray<string>} cleanLines
 * @param {ReadonlyArray<string>} labels
 * @returns {boolean}
 */
export const hasLabel = (cleanLines, labels) => cleanLines
  .some((line) => labels.some((label) => labelRegExp(label).test(line)));
