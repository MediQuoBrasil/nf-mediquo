/**
 * @file Reconstrução de linhas a partir dos itens de texto do pdf.js.
 *
 * O pdf.js devolve fragmentos posicionados (x, y), não linhas. Agrupamos por
 * coordenada vertical e ordenamos por x. Lacunas horizontais grandes viram o
 * separador " | " para preservar a fronteira entre colunas (rótulo × valor
 * de outra coluna), o que evita "vazar" valores entre campos vizinhos.
 */

/**
 * Subconjunto do TextItem do pdf.js usado aqui.
 * @typedef {Object} PdfTextItem
 * @property {string} str
 * @property {number[]} transform  Matriz [a, b, c, d, e(x), f(y)].
 * @property {number} width
 * @property {number} height
 */

/**
 * @typedef {Object} PositionedText
 * @property {string} text
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} fontSize
 */

/** Lacuna (em múltiplos do tamanho da fonte) que indica outra coluna. */
const COLUMN_GAP_FACTOR = 1.6;
/** Lacuna mínima (em múltiplos do tamanho da fonte) que indica espaço entre palavras. */
const WORD_GAP_FACTOR = 0.12;

/**
 * Normaliza um item do pdf.js; descarta itens vazios ou malformados.
 * @param {PdfTextItem} item
 * @returns {PositionedText|null}
 */
const toPositioned = (item) => {
  if (!item || typeof item.str !== 'string' || !Array.isArray(item.transform)) return null;
  if (item.str.trim() === '') return null;
  const [a, b, , , x, y] = item.transform;
  const fontSize = Math.hypot(a, b) || item.height || 10;
  return {
    text: item.str, x, y, width: Number(item.width) || 0, fontSize,
  };
};

/**
 * Trecho de um segmento que veio de um único item do pdf.js (ou de uma coluna
 * do OCR), com sua posição horizontal.
 * @typedef {Object} TextCell
 * @property {number} start  Posição inicial do trecho em `TextSegment.text`.
 * @property {number} end    Posição final (exclusiva).
 * @property {number} x0     Coordenada x inicial (pontos do PDF; caracteres no OCR).
 * @property {number} x1     Coordenada x final.
 */

/**
 * Coluna de uma linha (texto entre separadores " | ").
 * @typedef {Object} TextSegment
 * @property {string} text
 * @property {number} x0
 * @property {number} x1
 * @property {TextCell[]} cells
 */

/**
 * Linha reconstruída: o texto (com " | " entre colunas) e as colunas com
 * posição, usadas para casar rótulo × valor em layouts em grade.
 * @typedef {Object} TextRow
 * @property {string} text
 * @property {TextSegment[]} segments
 * @property {boolean} fromOcr  Posições aproximadas (caracteres), não coordenadas reais.
 */

/**
 * Cria uma coluna nova a partir do seu primeiro trecho.
 * @param {string} text
 * @param {number} x0
 * @param {number} x1
 * @returns {TextSegment}
 */
const createSegment = (text, x0, x1) => ({
  text,
  x0,
  x1,
  cells: [{
    start: 0, end: text.length, x0, x1,
  }],
});

/**
 * Junta fragmentos de uma mesma linha, inserindo espaço ou separador de coluna,
 * e registra a posição de cada coluna.
 * @param {PositionedText[]} fragments  Já ordenados por x.
 * @returns {TextRow}
 */
const buildRow = (fragments) => {
  let line = '';
  /** @type {TextSegment[]} */
  const segments = [];
  fragments.forEach((fragment, index) => {
    const x1 = fragment.x + fragment.width;
    const previous = fragments[index - 1];
    const gap = previous ? fragment.x - (previous.x + previous.width) : 0;
    const unit = previous ? Math.max(previous.fontSize, fragment.fontSize) : fragment.fontSize;
    if (!previous || gap > unit * COLUMN_GAP_FACTOR) {
      line = previous ? `${line} | ${fragment.text}` : fragment.text;
      segments.push(createSegment(fragment.text, fragment.x, x1));
      return;
    }
    const needsSpace = gap > unit * WORD_GAP_FACTOR && !/\s$/.test(line) && !/^\s/.test(fragment.text);
    const separator = needsSpace ? ' ' : '';
    line = `${line}${separator}${fragment.text}`;
    const segment = segments[segments.length - 1];
    const start = segment.text.length + separator.length;
    segment.text = `${segment.text}${separator}${fragment.text}`;
    segment.cells.push({
      start, end: segment.text.length, x0: fragment.x, x1,
    });
    segment.x1 = Math.max(segment.x1, x1);
  });
  return { text: line.trim(), segments, fromOcr: false };
};

/**
 * Agrupa itens de texto do pdf.js em linhas legíveis (de cima para baixo).
 * @param {ReadonlyArray<PdfTextItem>} items
 * @returns {TextRow[]}
 */
export const groupItemsIntoRows = (items) => {
  const positioned = items
    .map(toPositioned)
    .filter(/** @returns {p is PositionedText} */ (p) => p !== null)
    .sort((left, right) => (right.y - left.y) || (left.x - right.x));

  /** @type {PositionedText[][]} */
  const rows = [];
  positioned.forEach((fragment) => {
    const current = rows[rows.length - 1];
    const tolerance = Math.max(2, fragment.fontSize * 0.45);
    if (current && Math.abs(current[0].y - fragment.y) <= tolerance) {
      current.push(fragment);
    } else {
      rows.push([fragment]);
    }
  });

  return rows
    .map((row) => buildRow([...row].sort((left, right) => left.x - right.x)))
    .filter((row) => row.text.length > 0);
};

/**
 * Quebra o texto do OCR em linhas não vazias. Sequências de 3+ espaços
 * (colunas preservadas pelo Tesseract) viram o separador " | ", igualando o
 * formato do texto digital. A posição das colunas é a posição do caractere
 * na linha (aproximação: o OCR em texto puro não informa coordenadas).
 * @param {string} text
 * @returns {TextRow[]}
 */
export const splitOcrRows = (text) => String(text ?? '')
  .split(/\r?\n/)
  .map((rawLine) => rawLine.trim())
  .filter((line) => line.length > 0)
  .map((line) => {
    /** @type {TextSegment[]} */
    const segments = [];
    let offset = 0;
    line.split(/([ \t]{3,})/).forEach((part, index) => {
      if (index % 2 === 0) segments.push(createSegment(part, offset, offset + part.length));
      offset += part.length;
    });
    return { text: line.replace(/[ \t]{3,}/g, ' | '), segments, fromOcr: true };
  });

/**
 * Coordenada x de uma posição do texto de uma coluna (interpolação linear
 * dentro do trecho que contém o caractere `charIndex`).
 * @param {TextSegment} segment
 * @param {number} charIndex  Caractere de referência.
 * @param {number} offset     Posição a converter (`charIndex` ou `charIndex + 1`).
 * @returns {number}
 */
const xAt = (segment, charIndex, offset) => {
  const cell = segment.cells.find((candidate) => charIndex < candidate.end)
    ?? segment.cells[segment.cells.length - 1];
  const length = Math.max(1, cell.end - cell.start);
  const ratio = Math.min(1, Math.max(0, (offset - cell.start) / length));
  return cell.x0 + ratio * (cell.x1 - cell.x0);
};

/**
 * Faixa horizontal ocupada por um trecho [start, end) do texto de uma coluna.
 * Ex.: em "TRIBUTAÇÃO FEDERAL (EXCETO CBS) IRRF", a faixa de "IRRF".
 * @param {TextSegment} segment
 * @param {number} start
 * @param {number} end    Exclusivo (> start).
 * @returns {{x0: number, x1: number}}
 */
export const xSpanOf = (segment, start, end) => ({
  x0: xAt(segment, start, start),
  x1: xAt(segment, Math.max(start, end - 1), end),
});
