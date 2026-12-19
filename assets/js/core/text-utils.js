/**
 * @file Utilitários puros de normalização e comparação aproximada de texto.
 * Sem dependência de DOM — testável em Node.
 */

/**
 * @typedef {Object} WindowMatch
 * @property {number} similarity  0–1 (1 = idêntico).
 * @property {number} start       Índice do primeiro token da janela.
 * @property {number} end         Índice do último token da janela (inclusivo).
 * @property {string} text        Tokens da janela unidos por espaço.
 */

/** @type {Readonly<WindowMatch>} */
export const NO_MATCH = Object.freeze({
  similarity: 0, start: -1, end: -1, text: '',
});

/**
 * Remove acentos e converte para maiúsculas.
 * @param {string} text
 * @returns {string}
 */
export const toUpperAscii = (text) => String(text ?? '')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/[‐-―−]/g, '-') // traços tipográficos → hífen
  .replace(/[ºª°]/g, ' ')
  .toUpperCase();

/**
 * Forma "limpa": maiúsculas, sem acentos, apenas [A-Z0-9], espaços e o
 * separador de coluna "|" (inserido na reconstrução de linhas).
 * @param {string} text
 * @returns {string}
 */
export const toCleanText = (text) => toUpperAscii(text)
  .replace(/[^A-Z0-9|]+/g, ' ')
  .replace(/\s*\|\s*/g, ' | ')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * Extrai somente os dígitos.
 * @param {string} text
 * @returns {string}
 */
export const onlyDigits = (text) => String(text ?? '').replace(/\D/g, '');

/**
 * Distância de Levenshtein (duas linhas de DP, O(n·m) tempo, O(m) memória).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export const levenshtein = (a, b) => {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
};

/**
 * Similaridade normalizada (1 - distância / maior comprimento).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export const similarity = (a, b) => {
  const maxLength = Math.max(a.length, b.length);
  if (maxLength === 0) return 1;
  return 1 - levenshtein(a, b) / maxLength;
};

/**
 * Procura, numa lista de tokens, a janela contígua mais parecida com `target`.
 * A comparação ignora espaços, o que tolera palavras coladas ("SANTARITA")
 * ou quebradas pela extração ("SAN TA").
 * @param {ReadonlyArray<string>} tokens
 * @param {string} target  Texto alvo já no formato limpo.
 * @returns {WindowMatch}
 */
export const findBestWindow = (tokens, target) => {
  const targetTokens = target.split(' ').filter(Boolean);
  const targetJoined = targetTokens.join('');
  if (targetTokens.length === 0 || tokens.length === 0) return NO_MATCH;

  const minSize = Math.max(1, targetTokens.length - 1);
  const maxSize = targetTokens.length + 1;
  /** @type {WindowMatch} */
  let best = NO_MATCH;

  for (let size = minSize; size <= maxSize; size += 1) {
    for (let start = 0; start + size <= tokens.length; start += 1) {
      const windowTokens = tokens.slice(start, start + size);
      const joined = windowTokens.join('');
      // Poda barata: diferença de tamanho grande nunca atinge o limiar útil.
      if (Math.abs(joined.length - targetJoined.length) <= targetJoined.length * 0.3) {
        const score = similarity(joined, targetJoined);
        if (score > best.similarity) {
          best = {
            similarity: score, start, end: start + size - 1, text: windowTokens.join(' '),
          };
          if (score === 1) return best;
        }
      }
    }
  }
  return best;
};

/**
 * Formata 14 dígitos como CNPJ; demais tamanhos voltam inalterados.
 * @param {string} value
 * @returns {string}
 */
export const formatCnpj = (value) => (
  /^[A-Z0-9]{12}\d{2}$/.test(value)
    ? value.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5')
    : value
);

/**
 * Formata 11 dígitos como CPF.
 * @param {string} value
 * @returns {string}
 */
export const formatCpf = (value) => (
  /^\d{11}$/.test(value) ? value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : value
);

/**
 * Formata 8 dígitos como CEP.
 * @param {string} value
 * @returns {string}
 */
export const formatCep = (value) => (
  /^\d{8}$/.test(value) ? `${value.slice(0, 5)}-${value.slice(5)}` : value
);

/**
 * Valida dígitos verificadores de CNPJ numérico (14 dígitos).
 * @param {string} digits
 * @returns {boolean}
 */
export const isValidCnpj = (digits) => {
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  /**
   * @param {string} base
   * @returns {number}
   */
  const checkDigit = (base) => {
    const weights = base.length === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = base.split('').reduce((acc, char, index) => acc + Number(char) * weights[index], 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const first = checkDigit(digits.slice(0, 12));
  const second = checkDigit(digits.slice(0, 12) + first);
  return digits.endsWith(`${first}${second}`);
};

/**
 * Menor distância de Hamming entre `target` e qualquer janela de mesmo
 * tamanho em `haystack` (útil para OCR com 1 dígito trocado).
 * @param {string} haystack
 * @param {string} target
 * @returns {number} Distância mínima; `Infinity` se o haystack for menor que o alvo.
 */
export const minHammingDistance = (haystack, target) => {
  let best = Infinity;
  for (let start = 0; start + target.length <= haystack.length; start += 1) {
    let distance = 0;
    for (let i = 0; i < target.length && distance < best; i += 1) {
      if (haystack[start + i] !== target[i]) distance += 1;
    }
    best = Math.min(best, distance);
    if (best === 0) return 0;
  }
  return best;
};
