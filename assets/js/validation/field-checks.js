/**
 * @file Verificações individuais de cada campo do tomador.
 *
 * Regras gerais de status:
 *  - `ok`      valor esperado encontrado (exato; ou aproximado quando veio de OCR).
 *  - `alerta`  provável acerto com divergência de grafia, ou leitura OCR inconclusiva.
 *  - `erro`    valor diferente do esperado (ou campo obrigatório ausente em texto digital).
 *  - `ausente` campo opcional não informado no layout (neutro, não gera erro).
 *
 * Campos obrigatórios: razão social, CNPJ, município e logradouro.
 * Campos opcionais ("se existir"): número, bairro, complemento, UF e CEP.
 */

import { LIMITS } from '../config/app.js';
import { BRAZILIAN_UFS, FIELD_LABELS, NUMBER_PREFIXES } from '../config/layout-terms.js';
import { EXPECTED_TOMADOR, TOMADOR_DISPLAY } from '../config/tomador.js';
import {
  findBestWindow, formatCep, formatCnpj, formatCpf, isValidCnpj, minHammingDistance,
} from '../core/text-utils.js';
import { extractLabelValue, hasLabel } from './tomador-section.js';

/** @typedef {import('./tomador-section.js').SectionText} SectionText */
/** @typedef {import('../core/text-utils.js').WindowMatch} WindowMatch */

/** @typedef {'ok'|'erro'|'alerta'|'ausente'} CheckStatus */

/**
 * @typedef {Object} FieldCheck
 * @property {string} field       Chave lógica (ex.: "cnpj").
 * @property {string} label       Nome exibido (ex.: "CNPJ").
 * @property {CheckStatus} status
 * @property {string} expected    Valor esperado (exibição).
 * @property {string} found       Valor encontrado (exibição) ou "".
 * @property {string} note        Explicação curta para o usuário.
 */

/**
 * @typedef {Object} CheckContext
 * @property {SectionText} section
 * @property {boolean} isOcr   Texto (ao menos parcialmente) vindo de OCR.
 */

const OCR_NOTE = 'Lido por OCR com pequenas variações — confira visualmente se necessário.';
const OCR_INCONCLUSIVE = 'Leitura OCR inconclusiva — confira este campo no PDF.';

/**
 * Fábrica de resultado (mantém o formato estável).
 * @param {string} field
 * @param {string} label
 * @param {CheckStatus} status
 * @param {string} expected
 * @param {string} found
 * @param {string} note
 * @returns {FieldCheck}
 */
const makeCheck = (field, label, status, expected, found, note) => ({
  field, label, status, expected, found, note,
});

/**
 * Converte o resultado de uma busca aproximada em status (ou `null` se não casou).
 * @param {WindowMatch} match
 * @param {boolean} isOcr
 * @returns {CheckStatus|null}
 */
const statusFromMatch = (match, isOcr) => {
  if (match.similarity === 1) return 'ok';
  if (match.similarity >= LIMITS.fuzzyThreshold) return isOcr ? 'ok' : 'alerta';
  return null;
};

/**
 * Nota explicativa para um casamento aproximado.
 * @param {CheckStatus} status
 * @param {WindowMatch} match
 * @returns {string}
 */
const noteFromMatch = (status, match) => {
  if (match.similarity === 1) return '';
  return status === 'ok' ? OCR_NOTE : `Grafia diferente do cadastro: "${match.text}".`;
};

/**
 * @typedef {Object} TextFieldSpec
 * @property {string} field
 * @property {string} label
 * @property {string[]} targets          Grafias aceitas (formato limpo).
 * @property {string} expectedDisplay
 * @property {ReadonlyArray<string>} labels
 * @property {boolean} required
 * @property {string} mismatchNote
 * @property {(ctx: CheckContext) => boolean} [acceptIf]  Atalho de aceitação (ex.: código IBGE).
 */

/**
 * Verificação genérica de campo textual (razão social, município, logradouro, bairro).
 * @param {CheckContext} ctx
 * @param {TextFieldSpec} spec
 * @returns {FieldCheck}
 */
const checkTextField = (ctx, spec) => {
  const { section, isOcr } = ctx;
  const {
    field, label, targets, expectedDisplay, labels, required, mismatchNote, acceptIf,
  } = spec;

  if (acceptIf?.(ctx)) return makeCheck(field, label, 'ok', expectedDisplay, expectedDisplay, '');

  const best = targets
    .map((target) => findBestWindow(section.tokens, target))
    .reduce((acc, match) => (match.similarity > acc.similarity ? match : acc));
  const matchStatus = statusFromMatch(best, isOcr);
  if (matchStatus) {
    const found = best.similarity === 1 ? expectedDisplay : best.text;
    const note = noteFromMatch(matchStatus, best);
    return makeCheck(field, label, matchStatus, expectedDisplay, found, note);
  }

  const foundValue = extractLabelValue(section.cleanLines, labels);
  const labelPresent = foundValue !== '' || hasLabel(section.cleanLines, labels);

  if (!required && !labelPresent) {
    return makeCheck(field, label, 'ausente', expectedDisplay, '', 'Campo não informado nesta nota.');
  }
  if (!required && foundValue === '') {
    return makeCheck(field, label, 'ausente', expectedDisplay, '', 'Campo sem valor legível nesta nota.');
  }
  if (isOcr && foundValue === '') {
    return makeCheck(field, label, 'alerta', expectedDisplay, '', OCR_INCONCLUSIVE);
  }
  return makeCheck(field, label, 'erro', expectedDisplay, foundValue, mismatchNote);
};

/**
 * Coleta CPFs/CNPJs presentes na seção (inclui CNPJ alfanumérico, vigente desde 2026).
 * @param {SectionText} section
 * @returns {{cnpjs: string[], cpfs: string[]}} Valores sem máscara, sem duplicatas.
 */
export const collectDocuments = (section) => {
  /** @type {Set<string>} */
  const cnpjs = new Set();
  /** @type {Set<string>} */
  const cpfs = new Set();
  const normalize = (/** @type {string} */ value) => value.replace(/[^A-Z0-9]/g, '');

  [...section.raw.matchAll(/(?<![A-Z0-9])([A-Z0-9]{2}\.?[A-Z0-9]{3}\.?[A-Z0-9]{3}\s?\/\s?[A-Z0-9]{4}\s?-\s?\d{2})(?![A-Z0-9])/g)]
    .forEach((match) => cnpjs.add(normalize(match[1])));
  [...section.raw.matchAll(/(?<!\d)(\d{14})(?!\d)/g)]
    .forEach((match) => cnpjs.add(match[1]));
  [...section.raw.matchAll(/(?<!\d)(\d{3}\.\d{3}\.\d{3}\s?-\s?\d{2})(?!\d)/g)]
    .forEach((match) => cpfs.add(normalize(match[1])));
  [...section.raw.matchAll(/CPF[^0-9\n]{0,15}(\d{11})(?!\d)/g)]
    .forEach((match) => cpfs.add(match[1]));

  return { cnpjs: [...cnpjs], cpfs: [...cpfs] };
};

/**
 * OCR costuma trocar dígitos por letras parecidas (0→O, 1→I/L, 5→S, 8→B).
 * Corrige apenas tokens "majoritariamente numéricos" e devolve os dígitos.
 * @param {string} raw
 * @returns {string}
 */
const repairOcrDigits = (raw) => (raw.match(/[0-9OQDILSB.\-/]{8,}/g) ?? [])
  .filter((token) => (token.match(/\d/g) ?? []).length >= 6)
  .map((token) => token
    .replace(/[OQD]/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8'))
  .join(' ')
  .replace(/\D/g, '');

/**
 * CNPJ: comparado pela sequência de dígitos da seção (imune a máscara/espaços).
 * @param {CheckContext} ctx
 * @returns {FieldCheck}
 */
export const checkCnpj = ({ section, isOcr }) => {
  const expected = EXPECTED_TOMADOR.cnpj;
  const display = TOMADOR_DISPLAY.cnpj;
  const label = 'CNPJ';

  if (section.digits.includes(expected)) return makeCheck('cnpj', label, 'ok', display, display, '');

  if (isOcr && repairOcrDigits(section.raw).includes(expected)) {
    return makeCheck('cnpj', label, 'ok', display, display, OCR_NOTE);
  }

  const { cnpjs, cpfs } = collectDocuments(section);
  const foundDisplay = [...cnpjs.map(formatCnpj), ...cpfs.map(formatCpf)].join(', ');

  if (isOcr && minHammingDistance(section.digits, expected) <= 1) {
    return makeCheck('cnpj', label, 'alerta', display, foundDisplay, 'OCR leu o CNPJ com 1 dígito diferente — confira no PDF.');
  }
  if (cnpjs.length === 0 && cpfs.length > 0) {
    return makeCheck('cnpj', label, 'erro', display, foundDisplay, 'Tomador informado com CPF, não com o CNPJ da MediQuo.');
  }
  if (cnpjs.length > 0) {
    const allInvalid = cnpjs.every((value) => /^\d{14}$/.test(value) && !isValidCnpj(value));
    if (isOcr && allInvalid) {
      return makeCheck('cnpj', label, 'alerta', display, foundDisplay, 'CNPJ lido por OCR parece incompleto — confira no PDF.');
    }
    return makeCheck('cnpj', label, 'erro', display, foundDisplay, 'CNPJ do tomador diferente do CNPJ da MediQuo.');
  }
  if (isOcr) return makeCheck('cnpj', label, 'alerta', display, '', OCR_INCONCLUSIVE);
  return makeCheck('cnpj', label, 'erro', display, '', 'CNPJ do tomador não localizado.');
};

/**
 * @param {CheckContext} ctx
 * @returns {FieldCheck}
 */
export const checkRazaoSocial = (ctx) => checkTextField(ctx, {
  field: 'razaoSocial',
  label: 'Razão social',
  targets: [EXPECTED_TOMADOR.razaoSocialCore],
  expectedDisplay: TOMADOR_DISPLAY.razaoSocial,
  labels: FIELD_LABELS.razaoSocial,
  required: true,
  mismatchNote: 'Razão social não corresponde à MediQuo.',
});

/**
 * @param {CheckContext} ctx
 * @returns {FieldCheck}
 */
export const checkMunicipio = (ctx) => checkTextField(ctx, {
  field: 'municipio',
  label: 'Município',
  targets: [EXPECTED_TOMADOR.municipio],
  expectedDisplay: TOMADOR_DISPLAY.municipio,
  labels: FIELD_LABELS.municipio,
  required: true,
  mismatchNote: 'Município diferente de Belo Horizonte.',
  acceptIf: ({ section }) => section.digits.includes(EXPECTED_TOMADOR.municipioIbge),
});

/**
 * @param {CheckContext} ctx
 * @returns {FieldCheck}
 */
export const checkLogradouro = (ctx) => checkTextField(ctx, {
  field: 'logradouro',
  label: 'Endereço',
  targets: [EXPECTED_TOMADOR.logradouro],
  expectedDisplay: TOMADOR_DISPLAY.endereco,
  labels: FIELD_LABELS.endereco,
  required: true,
  mismatchNote: 'Endereço diferente da Rua Santa Rita Durão.',
});

/**
 * @param {CheckContext} ctx
 * @returns {FieldCheck}
 */
export const checkBairro = (ctx) => checkTextField(ctx, {
  field: 'bairro',
  label: 'Bairro',
  targets: [...EXPECTED_TOMADOR.bairros],
  expectedDisplay: TOMADOR_DISPLAY.bairro,
  labels: FIELD_LABELS.bairro,
  required: false,
  mismatchNote: 'Bairro diferente de Funcionários.',
});

/**
 * Número: primeiro procura logo após o logradouro ("SANTA RITA DURAO, 20" ou
 * "... NUMERO 20"); depois por rótulo "Número" em qualquer ponto da seção.
 * @param {CheckContext} ctx
 * @returns {FieldCheck}
 */
export const checkNumero = ({ section }) => {
  const expected = EXPECTED_TOMADOR.numero;
  const label = 'Número';
  const { tokens } = section;

  /** @type {string} */
  let found = '';
  const street = findBestWindow(tokens, EXPECTED_TOMADOR.logradouro);
  if (street.similarity >= LIMITS.fuzzyThreshold) {
    let index = street.end + 1;
    while (index < tokens.length && NUMBER_PREFIXES.has(tokens[index])) index += 1;
    if (/^\d{1,6}$/.test(tokens[index] ?? '')) found = tokens[index];
  }
  if (!found) {
    const labeled = /(?:^| )(?:NUMERO|NRO|NUM)( \d{1,6})(?: |$)/.exec(section.compact);
    found = labeled ? labeled[1].trim() : '';
  }

  if (!found) return makeCheck('numero', label, 'ausente', expected, '', 'Número não informado separadamente.');
  if (found === expected) return makeCheck('numero', label, 'ok', expected, found, '');
  return makeCheck('numero', label, 'erro', expected, found, 'Número do endereço diferente de 20.');
};

/**
 * Complemento: aceita qualquer forma que contenha o token "801" (SALA 801, SL 801…).
 * @param {CheckContext} ctx
 * @returns {FieldCheck}
 */
export const checkComplemento = ({ section }) => {
  const label = 'Complemento';
  const display = TOMADOR_DISPLAY.complemento;
  if (section.tokens.includes(EXPECTED_TOMADOR.complemento)) {
    return makeCheck('complemento', label, 'ok', display, display, '');
  }
  const found = extractLabelValue(section.cleanLines, FIELD_LABELS.complemento);
  if (!found) return makeCheck('complemento', label, 'ausente', display, '', 'Complemento não informado nesta nota.');
  return makeCheck('complemento', label, 'erro', display, found, 'Complemento diferente de Sala 801.');
};

/**
 * UF: "MG" isolado em qualquer ponto da seção; caso contrário, procura outra
 * UF junto ao rótulo ou logo após o município.
 * @param {CheckContext} ctx
 * @returns {FieldCheck}
 */
export const checkUf = ({ section }) => {
  const expected = EXPECTED_TOMADOR.uf;
  const label = 'UF';
  if (section.tokens.includes(expected)) return makeCheck('uf', label, 'ok', expected, expected, '');

  const fromLabel = extractLabelValue(section.cleanLines, FIELD_LABELS.uf)
    .split(' ').reverse().find((token) => BRAZILIAN_UFS.has(token)) ?? '';
  const afterCity = /BELO HORIZONTE ([A-Z]{2})(?: |$)/.exec(section.compact)?.[1] ?? '';
  const found = [fromLabel, afterCity].find((value) => BRAZILIAN_UFS.has(value)) ?? '';

  if (!found) return makeCheck('uf', label, 'ausente', expected, '', 'UF não informada separadamente.');
  return makeCheck('uf', label, 'erro', expected, found, 'UF diferente de MG.');
};

/**
 * CEP: procura padrões com máscara (30140-110, 30.140-110) ou 8 dígitos após "CEP".
 * @param {CheckContext} ctx
 * @returns {FieldCheck}
 */
export const checkCep = ({ section }) => {
  const expected = EXPECTED_TOMADOR.cep;
  const display = TOMADOR_DISPLAY.cep;
  const label = 'CEP';

  /** @type {Set<string>} */
  const candidates = new Set();
  [...section.raw.matchAll(/(?<![\d/])(\d{2})\.?(\d{3})\s?-\s?(\d{3})(?!\d)/g)]
    .forEach((match) => candidates.add(`${match[1]}${match[2]}${match[3]}`));
  [...section.raw.matchAll(/CEP\D{0,4}(\d{8})(?!\d)/g)]
    .forEach((match) => candidates.add(match[1]));

  if (candidates.has(expected)) return makeCheck('cep', label, 'ok', display, display, '');
  if (candidates.size > 0) {
    return makeCheck('cep', label, 'erro', display, [...candidates].map(formatCep).join(', '), 'CEP diferente de 30140-110.');
  }
  if (section.digits.includes(expected)) return makeCheck('cep', label, 'ok', display, display, '');
  return makeCheck('cep', label, 'ausente', display, '', 'CEP não informado nesta nota.');
};

/**
 * Ordem de exibição das verificações.
 * @type {ReadonlyArray<(ctx: CheckContext) => FieldCheck>}
 */
export const FIELD_CHECKS = Object.freeze([
  checkRazaoSocial,
  checkCnpj,
  checkLogradouro,
  checkNumero,
  checkComplemento,
  checkBairro,
  checkMunicipio,
  checkUf,
  checkCep,
]);
