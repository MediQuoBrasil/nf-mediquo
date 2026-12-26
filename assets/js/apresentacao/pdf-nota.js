/**
 * @file Apresentação: gera, no navegador, o PDF da nota de exemplo (uma página, só texto).
 * O arquivo é um PDF de verdade: passa pelo mesmo leitor e pelas mesmas regras do portal.
 */

/** @typedef {import('./nota.js').Nota} Nota */

const COLUNAS_X = Object.freeze([36, 170, 304, 438]);
const TOPO_Y = 790;
const FONTE_ROTULO = 6;
const FONTE_VALOR = 7;
const MAX_TEXTO = 90;

/**
 * Texto seguro para uma string literal do PDF (WinAnsi): sem controle, sem caractere fora do
 * Latin-1, com parênteses e barra escapados.
 * @param {string} texto
 * @returns {string}
 */
const escaparPdf = (texto) => [...String(texto).normalize('NFC').slice(0, MAX_TEXTO)]
  .map((c) => {
    const codigo = c.codePointAt(0) ?? 0;
    return codigo < 32 || codigo > 255 ? ' ' : c;
  })
  .join('')
  .replace(/[\\()]/g, '\\$&');

/**
 * Operadores de um texto posicionado.
 * @param {string} texto
 * @param {number} x
 * @param {number} y
 * @param {number} tamanho
 * @returns {string}
 */
const escrever = (texto, x, y, tamanho) => `BT /F1 ${tamanho} Tf 1 0 0 1 ${x} ${y} Tm (${escaparPdf(texto)}) Tj ET`;

/**
 * Conteúdo da página.
 * @param {Nota} nota
 * @returns {string}
 */
const conteudoDaPagina = (nota) => {
  const ops = [
    escrever('DANFSe - Documento Auxiliar da NFS-e', COLUNAS_X[0], TOPO_Y, 10),
    escrever('EXEMPLO FICTÍCIO, SEM VALOR FISCAL', COLUNAS_X[2], TOPO_Y, FONTE_VALOR),
  ];
  let y = TOPO_Y - 30;
  nota.blocos.forEach((bloco) => {
    ops.push(escrever(bloco.titulo.toUpperCase(), COLUNAS_X[0], y, FONTE_VALOR));
    y -= 14;
    bloco.linhas.forEach((linha) => {
      linha.forEach((c) => {
        ops.push(escrever(c.rotulo, COLUNAS_X[c.coluna], y, FONTE_ROTULO));
        ops.push(escrever(c.valor, COLUNAS_X[c.coluna], y - 10, FONTE_VALOR));
      });
      y -= 26;
    });
    y -= 6;
  });
  if (nota.cancelada) ops.push('BT /F1 70 Tf 0.7 0.7 -0.7 0.7 150 330 Tm (CANCELADA) Tj ET');
  return ops.join('\n');
};

/**
 * @param {Nota} nota
 * @param {string} nome Nome do arquivo.
 * @returns {File}
 */
const gerarPdfNota = (nota, nome) => {
  const conteudo = conteudoDaPagina(nota);
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const posicoes = objetos.map((objeto, i) => {
    const inicio = pdf.length;
    pdf += `${i + 1} 0 obj\n${objeto}\nendobj\n`;
    return inicio;
  });
  const inicioXref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${
    posicoes.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF`;
  // Latin-1: um caractere = um byte (as posições do xref dependem disso).
  return new File([Uint8Array.from(pdf, (c) => c.charCodeAt(0))], nome, { type: 'application/pdf' });
};

export default gerarPdfNota;
