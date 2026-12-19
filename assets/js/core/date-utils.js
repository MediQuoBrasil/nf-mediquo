/**
 * @file Utilitários puros para reconhecer e comparar datas em texto de NFS-e.
 * Sem dependência de DOM — testável em Node.
 *
 * Formatos reconhecidos (texto já em maiúsculas, sem acentos):
 *  - dd/mm/aaaa, dd.mm.aaaa, dd-mm-aaaa (também com ano de 2 dígitos)
 *  - aaaa-mm-dd (ISO)
 *  - mm/aaaa (competência só com mês/ano)
 *  - "SETEMBRO/2026", "SETEMBRO DE 2026", "SET/2026"
 */

/**
 * @typedef {Object} DateValue
 * @property {number|null} day   Dia (1–31) ou `null` quando a data só tem mês/ano.
 * @property {number} month      1–12.
 * @property {number} year       Ano com 4 dígitos.
 * @property {string} display    "dd/mm/aaaa" ou "mm/aaaa".
 */

/**
 * @typedef {Object} DateMatch
 * @property {number} index      Posição inicial no texto.
 * @property {number} end        Posição final (exclusiva).
 * @property {DateValue} value
 */

/**
 * @typedef {Object} DatePattern
 * @property {RegExp} regex   Sempre com flag `g` (usada com matchAll).
 * @property {(match: RegExpMatchArray) => DateValue|null} build
 */

/** Faixa de anos plausível para uma NFS-e (descarta números que só parecem datas). */
const MIN_YEAR = 2000;
const MAX_YEAR = 2099;

/** @type {Readonly<Record<string, number>>} */
const MONTH_NAMES = Object.freeze({
  JANEIRO: 1,
  FEVEREIRO: 2,
  MARCO: 3,
  ABRIL: 4,
  MAIO: 5,
  JUNHO: 6,
  JULHO: 7,
  AGOSTO: 8,
  SETEMBRO: 9,
  OUTUBRO: 10,
  NOVEMBRO: 11,
  DEZEMBRO: 12,
  JAN: 1,
  FEV: 2,
  MAR: 3,
  ABR: 4,
  MAI: 5,
  JUN: 6,
  JUL: 7,
  AGO: 8,
  SET: 9,
  OUT: 10,
  NOV: 11,
  DEZ: 12,
});

/**
 * @param {number} value
 * @returns {string}
 */
const pad2 = (value) => String(value).padStart(2, '0');

/**
 * "mm/aaaa" de qualquer data.
 * @param {{month: number, year: number}} date
 * @returns {string}
 */
export const formatMonthYear = ({ month, year }) => `${pad2(month)}/${year}`;

/**
 * Cria um DateValue validado (mês 1–12, dia existente no mês, ano plausível).
 * @param {number|null} day
 * @param {number} month
 * @param {number} year
 * @returns {DateValue|null} `null` quando a combinação não é uma data válida.
 */
export const toDateValue = (day, month, year) => {
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) return null;
  if (day !== null) {
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (!Number.isInteger(day) || day < 1 || day > daysInMonth) return null;
  }
  const display = day === null
    ? formatMonthYear({ month, year })
    : `${pad2(day)}/${pad2(month)}/${year}`;
  return {
    day, month, year, display,
  };
};

/**
 * Ano de 2 dígitos → 20xx.
 * @param {string} text
 * @returns {number}
 */
const normalizeYear = (text) => (text.length === 2 ? 2000 + Number(text) : Number(text));

/**
 * Padrões de data, do mais completo para o mais curto. As lookarounds
 * impedem casar pedaços de CNPJ, CEP, telefone e valores monetários.
 * @type {ReadonlyArray<DatePattern>}
 */
const DATE_PATTERNS = Object.freeze([
  {
    regex: /(?<![\d/.-])(\d{1,2})\s?[/.-]\s?(\d{1,2})\s?[/.-]\s?(\d{4}|\d{2})(?![\d/.-]?\d)/g,
    build: (match) => toDateValue(Number(match[1]), Number(match[2]), normalizeYear(match[3])),
  },
  {
    regex: /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g,
    build: (match) => toDateValue(Number(match[3]), Number(match[2]), Number(match[1])),
  },
  {
    regex: /(?<![\d/.-])(\d{1,2})\s?[/.-]\s?(\d{4})(?![\d/.-]?\d)/g,
    build: (match) => toDateValue(null, Number(match[1]), Number(match[2])),
  },
  {
    regex: /\b(JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO|JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\s*(?:[/-]|\bDE\b)?\s*(\d{4})(?!\d)/g,
    build: (match) => toDateValue(null, MONTH_NAMES[match[1]], Number(match[2])),
  },
]);

/**
 * Encontra todas as datas válidas de um texto, em ordem, sem sobreposição
 * (quando duas casam no mesmo trecho, vence a que começa antes / é mais longa).
 * @param {string} text  Texto em maiúsculas sem acentos (ver `toUpperAscii`).
 * @returns {DateMatch[]}
 */
export const findDates = (text) => {
  const source = String(text ?? '');
  /** @type {DateMatch[]} */
  const candidates = DATE_PATTERNS.flatMap(({ regex, build }) => [...source.matchAll(regex)]
    .map((match) => {
      const index = match.index ?? 0;
      return { index, end: index + match[0].length, value: build(match) };
    })
    .filter(/** @returns {candidate is DateMatch} */ (candidate) => candidate.value !== null));

  return candidates
    .sort((left, right) => (left.index - right.index) || (right.end - left.end))
    .reduce((/** @type {DateMatch[]} */ kept, candidate) => {
      const last = kept[kept.length - 1];
      return last && candidate.index < last.end ? kept : [...kept, candidate];
    }, []);
};

/**
 * Mesmo mês e mesmo ano (o dia é ignorado).
 * @param {{month: number, year: number}} left
 * @param {{month: number, year: number}} right
 * @returns {boolean}
 */
export const isSameMonth = (left, right) => left.month === right.month && left.year === right.year;

/**
 * Converte um `Date` em DateValue só de mês/ano (fuso local do navegador).
 * @param {Date} date
 * @returns {DateValue}
 * @throws {TypeError} Se `date` não for uma data válida.
 */
export const toMonthValue = (date) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new TypeError('toMonthValue: data de referência inválida');
  }
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  return {
    day: null, month, year, display: formatMonthYear({ month, year }),
  };
};
