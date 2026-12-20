/**
 * @file Leitura de relatórios em tabela (v2/v3, spec §3.4 e §9.4): CSV ou XLSX → linhas por cabeçalho.
 *
 * CSV: separador `;`, UTF-8 com ou sem BOM, aspas duplas com `""` como escape, fim de linha LF ou CRLF.
 * XLSX: primeira aba, cabeçalho na linha 1 (leitor próprio, sem biblioteca: `xlsx-reader.js`).
 * Tudo vira texto; quem interpreta números (ponto decimal), datas (ISO) e `true/false` é o adaptador.
 */

import { ErroPlanilha, lerXlsx, serieParaIso } from './xlsx-reader.js';

/** Maior arquivo aceito (bytes). */
const MAX_BYTES = 5 * 1024 * 1024;

/** Mais linhas que isso não é um relatório de horas. */
const MAX_LINHAS = 5000;

/**
 * @typedef {Object} Tabela
 * @property {string} nome                       Nome do arquivo.
 * @property {string[]} cabecalho
 * @property {Array<Record<string, string>>} linhas  Por nome de coluna (linhas vazias ficam de fora).
 */

/**
 * Quebra um CSV em células (máquina de estados: dentro/fora de aspas).
 * @param {string} texto
 * @returns {string[][]}
 */
const celulasCsv = (texto) => {
  const linhas = [];
  let linha = [];
  let celula = '';
  let aspas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') {
        celula += '"';
        i += 1;
      } else if (c === '"') {
        aspas = false;
      } else {
        celula += c;
      }
    } else if (c === '"' && celula === '') {
      aspas = true;
    } else if (c === ';') {
      linha.push(celula);
      celula = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i += 1;
      linha.push(celula);
      linhas.push(linha);
      linha = [];
      celula = '';
    } else {
      celula += c;
    }
  }
  if (aspas) throw new ErroPlanilha('CSV com aspas sem fechamento.');
  if (celula !== '' || linha.length > 0) {
    linha.push(celula);
    linhas.push(linha);
  }
  return linhas;
};

/**
 * Matriz (1ª linha = cabeçalho) → tabela.
 * @param {string} nome
 * @param {string[][]} matriz
 * @returns {Tabela}
 * @throws {ErroPlanilha}
 */
const tabelaDaMatriz = (nome, matriz) => {
  const [cabecalhoBruto = [], ...corpo] = matriz;
  const cabecalho = cabecalhoBruto.map((c) => c.trim());
  if (cabecalho.length === 0 || cabecalho.every((c) => c === '')) throw new ErroPlanilha(`${nome}: arquivo sem cabeçalho.`);
  if (corpo.length > MAX_LINHAS) throw new ErroPlanilha(`${nome}: linhas demais para um relatório.`);
  const linhas = corpo
    .filter((l) => l.some((c) => c.trim() !== ''))
    .map((l) => Object.fromEntries(cabecalho.map((col, i) => [col, (l[i] ?? '').trim()])));
  return { nome, cabecalho, linhas };
};

/**
 * Coluna (0 = A) → letras.
 * @param {number} indice
 * @returns {string}
 */
const letrasDaColuna = (indice) => {
  let n = indice + 1;
  let letras = '';
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return letras;
};

/**
 * Primeira aba de um .xlsx → matriz de texto.
 * @param {ArrayBuffer} buffer
 * @returns {Promise<string[][]>}
 * @throws {ErroPlanilha}
 */
const matrizDoXlsx = async (buffer) => {
  const [aba] = await lerXlsx(buffer);
  if (!aba) throw new ErroPlanilha('Planilha sem abas.');
  const textoDe = (ref) => {
    const c = aba.celulas.get(ref);
    if (!c || c.v === null) return '';
    if (c.erro) throw new ErroPlanilha(`Célula ${ref} com erro de fórmula.`);
    if (c.data && typeof c.v === 'number') return serieParaIso(c.v);
    return String(c.v);
  };
  let colunas = 0;
  while (textoDe(`${letrasDaColuna(colunas)}1`) !== '') colunas += 1;
  const matriz = [];
  for (let l = 1; l <= aba.ultimaLinha; l += 1) {
    matriz.push(Array.from({ length: colunas }, (_x, c) => textoDe(`${letrasDaColuna(c)}${l}`)));
  }
  return matriz;
};

/**
 * Lê um arquivo de relatório em tabela (.csv ou .xlsx).
 * @param {string} nome
 * @param {ArrayBuffer} buffer
 * @returns {Promise<Tabela>}
 * @throws {ErroPlanilha}
 */
const lerTabela = async (nome, buffer) => {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) throw new ErroPlanilha(`${nome}: arquivo vazio ou maior que 5 MB.`);
  if (/\.xlsx$/i.test(nome)) return tabelaDaMatriz(nome, await matrizDoXlsx(buffer));
  if (!/\.csv$/i.test(nome)) throw new ErroPlanilha(`${nome}: envie o relatório em .csv ou .xlsx.`);
  let texto;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (erro) {
    throw new ErroPlanilha(`${nome}: o CSV precisa estar em UTF-8.`, { cause: erro });
  }
  return tabelaDaMatriz(nome, celulasCsv(texto.replace(/^\uFEFF/, '')));
};

export default lerTabela;
