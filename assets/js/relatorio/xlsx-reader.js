/**
 * @file Leitor mínimo de .xlsx (spec §9.1), sem biblioteca externa.
 *
 * Um .xlsx é um ZIP de XMLs. Este módulo lê o ZIP (deflate via `DecompressionStream`, nativo
 * nos navegadores atuais) e extrai, de cada aba, o valor de cada célula **como foi gravado**
 * (o Google Sheets grava o resultado das fórmulas), se a célula tem fórmula e se tem
 * preenchimento sólido. Só o necessário para os relatórios: sem gráficos, sem formatação.
 * Trocar a SheetJS por isto evita uma dependência externa (supply chain e CSP) e ~900 KB de download.
 */

/**
 * @typedef {Object} Celula
 * @property {string|number|boolean|null} v   Valor gravado (null = sem valor).
 * @property {boolean} formula                Tem fórmula.
 * @property {boolean} erro                   Valor de erro (#REF!, #N/A…).
 * @property {boolean} preenchida             Preenchimento sólido diferente de branco.
 * @property {boolean} data                   Formato de data (v é o número de série).
 */

/**
 * @typedef {Object} Aba
 * @property {string} nome
 * @property {Map<string, Celula>} celulas   Por endereço ("A1").
 * @property {number} ultimaLinha
 */

/** Falha de leitura da planilha (mensagem segura para a tela). */
export class ErroPlanilha extends Error {
  /**
   * @param {string} mensagem Exibível.
   * @param {{cause?: unknown}} [opcoes]
   */
  constructor(mensagem, opcoes = {}) {
    super(mensagem, { cause: opcoes.cause });
    this.name = 'ErroPlanilha';
  }
}

const MAX_BYTES = 10 * 1024 * 1024;
const ENTIDADES = Object.freeze({
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'",
});

/**
 * @param {string} texto
 * @returns {string}
 */
const decodificarXml = (texto) => texto
  .replace(/&(amp|lt|gt|quot|apos);/g, (e) => ENTIDADES[e])
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));

/**
 * Atributos de uma tag (`<c r="A1" s="2">` → {r: 'A1', s: '2'}).
 * @param {string} tag
 * @returns {Record<string, string>}
 */
const atributos = (tag) => {
  /** @type {Record<string, string>} */
  const saida = {};
  const re = /([\w:]+)="([^"]*)"/g;
  let m = re.exec(tag);
  while (m) {
    saida[m[1]] = decodificarXml(m[2]);
    m = re.exec(tag);
  }
  return saida;
};

/**
 * Lê as entradas do ZIP (diretório central).
 * @param {Uint8Array} bytes
 * @returns {Map<string, {metodo: number, inicio: number, tamanho: number}>}
 * @throws {ErroPlanilha}
 */
const lerDiretorioZip = (bytes) => {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fim = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new ErroPlanilha('O arquivo não é um .xlsx válido.');
  const total = dv.getUint16(fim + 10, true);
  let p = dv.getUint32(fim + 16, true);
  const decoder = new TextDecoder();
  const entradas = new Map();
  for (let n = 0; n < total; n += 1) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new ErroPlanilha('O arquivo .xlsx está corrompido.');
    const metodo = dv.getUint16(p + 10, true);
    const tamanho = dv.getUint32(p + 20, true);
    const nomeLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const comLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nome = decoder.decode(bytes.subarray(p + 46, p + 46 + nomeLen));
    const inicio = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    entradas.set(nome, { metodo, inicio, tamanho });
    p += 46 + nomeLen + extraLen + comLen;
  }
  return entradas;
};

/**
 * Texto de uma entrada do ZIP.
 * @param {Uint8Array} bytes
 * @param {{metodo: number, inicio: number, tamanho: number}|undefined} entrada
 * @returns {Promise<string>}
 * @throws {ErroPlanilha}
 */
const lerEntrada = async (bytes, entrada) => {
  if (!entrada) return '';
  const dados = bytes.subarray(entrada.inicio, entrada.inicio + entrada.tamanho);
  if (entrada.metodo === 0) return new TextDecoder().decode(dados);
  if (entrada.metodo !== 8) throw new ErroPlanilha('Compressão do .xlsx não suportada.');
  const fluxo = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(fluxo).text();
};

/**
 * Junta os `<t>` de um trecho (rich text).
 * @param {string} xml
 * @returns {string}
 */
const textosDeT = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => decodificarXml(t[1])).join('');

/**
 * Textos compartilhados (rich text concatenado).
 * @param {string} xml
 * @returns {string[]}
 */
const lerTextosCompartilhados = (xml) => [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textosDeT(m[1]));

/** Formatos internos de data do Excel. */
const FORMATOS_DATA = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/**
 * Por índice de estilo: preenchimento sólido e formato de data.
 * @param {string} xml
 * @returns {Array<{preenchida: boolean, data: boolean}>}
 */
const lerEstilos = (xml) => {
  const fmtsData = new Set(FORMATOS_DATA);
  [...xml.matchAll(/<numFmt\s[^>]*>/g)].forEach((m) => {
    const a = atributos(m[0]);
    const codigo = (a.formatCode || '').replace(/"[^"]*"|\[[^\]]*\]/g, '').toLowerCase();
    if (/[dmy]/.test(codigo) && !/^[#0.,%\s]+$/.test(codigo)) fmtsData.add(Number(a.numFmtId));
  });
  const fills = [...(xml.match(/<fills[\s\S]*?<\/fills>/) || [''])[0].matchAll(/<fill>([\s\S]*?)<\/fill>|<fill\/>/g)]
    .map((m) => {
      const conteudo = m[1] || '';
      if (!/patternType="solid"/.test(conteudo)) return false;
      const cor = /<fgColor\s[^>]*rgb="([0-9A-Fa-f]{8})"/.exec(conteudo);
      return !cor || !/^FF?FFFFFF$/i.test(cor[1].replace(/^00/, 'FF'));
    });
  const xfs = (xml.match(/<cellXfs[\s\S]*?<\/cellXfs>/) || [''])[0];
  return [...xfs.matchAll(/<xf\s[^>]*?(?:\/>|>)/g)].map((m) => {
    const a = atributos(m[0]);
    return { preenchida: fills[Number(a.fillId || 0)] === true, data: fmtsData.has(Number(a.numFmtId || 0)) };
  });
};

/**
 * Células de uma aba.
 * @param {string} xml
 * @param {string[]} textos
 * @param {Array<{preenchida: boolean, data: boolean}>} estilos
 * @returns {{celulas: Map<string, Celula>, ultimaLinha: number}}
 */
const lerCelulas = (xml, textos, estilos) => {
  const celulas = new Map();
  let ultimaLinha = 0;
  const re = /<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let m = re.exec(xml);
  while (m) {
    const a = atributos(m[1]);
    const corpo = m[2] || '';
    const estilo = estilos[Number(a.s || 0)] || { preenchida: false, data: false };
    const bruto = /<v>([\s\S]*?)<\/v>/.exec(corpo);
    const inline = /<is>([\s\S]*?)<\/is>/.exec(corpo);
    let v = null;
    if (a.t === 's' && bruto) v = textos[Number(bruto[1])] ?? '';
    else if (a.t === 'inlineStr' && inline) v = textosDeT(inline[1]);
    else if ((a.t === 'str' || a.t === 'e') && bruto) v = decodificarXml(bruto[1]);
    else if (a.t === 'b' && bruto) v = bruto[1] === '1';
    else if (bruto && bruto[1] !== '') v = Number(bruto[1]);
    const linha = Number((/\d+$/.exec(a.r) || ['0'])[0]);
    if (linha > ultimaLinha) ultimaLinha = linha;
    celulas.set(a.r, {
      v, formula: /<f[\s>/]/.test(corpo), erro: a.t === 'e', preenchida: estilo.preenchida, data: estilo.data,
    });
    m = re.exec(xml);
  }
  return { celulas, ultimaLinha };
};

/**
 * Lê um arquivo .xlsx inteiro.
 * @param {ArrayBuffer} buffer
 * @returns {Promise<Aba[]>} Na ordem das abas.
 * @throws {ErroPlanilha}
 */
export const lerXlsx = async (buffer) => {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) throw new ErroPlanilha('Planilha vazia ou maior que 10 MB.');
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new ErroPlanilha('O arquivo não é um .xlsx. Baixe do Google Sheets em Microsoft Excel (.xlsx).');
  }
  try {
    const zip = lerDiretorioZip(bytes);
    const [workbook, rels, compartilhados, estilosXml] = await Promise.all([
      lerEntrada(bytes, zip.get('xl/workbook.xml')),
      lerEntrada(bytes, zip.get('xl/_rels/workbook.xml.rels')),
      lerEntrada(bytes, zip.get('xl/sharedStrings.xml')),
      lerEntrada(bytes, zip.get('xl/styles.xml')),
    ]);
    const alvos = new Map([...rels.matchAll(/<Relationship\s[^>]*>/g)].map((r) => {
      const a = atributos(r[0]);
      return [a.Id, a.Target.replace(/^\/?(xl\/)?/, 'xl/')];
    }));
    const textos = lerTextosCompartilhados(compartilhados);
    const estilos = lerEstilos(estilosXml);
    const abas = [...workbook.matchAll(/<sheet\s[^>]*>/g)].map((s) => atributos(s[0]));
    return await Promise.all(abas.map(async (a) => {
      const xml = await lerEntrada(bytes, zip.get(alvos.get(a['r:id'])));
      return { nome: a.name, ...lerCelulas(xml, textos, estilos) };
    }));
  } catch (erro) {
    if (erro instanceof ErroPlanilha) throw erro;
    throw new ErroPlanilha('Não foi possível ler a planilha. Baixe de novo do Google Sheets (.xlsx).', { cause: erro });
  }
};

/**
 * Número de série do Excel → `AAAA-MM-DD`.
 * @param {number} serie
 * @returns {string}
 */
export const serieParaIso = (serie) => new Date(Math.round((serie - 25569) * 86400000)).toISOString().slice(0, 10);

/**
 * Reais (número) → centavos inteiros.
 * @param {number} valor
 * @returns {number}
 */
export const paraCentavos = (valor) => Math.round(valor * 100);
