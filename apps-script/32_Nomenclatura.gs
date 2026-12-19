/**
 * @file Nome do arquivo da NF (spec §10.1) — funções puras.
 *
 * `{NOME} - NF {número} - {valor}.pdf`, valor `3.330,00` sem "R$".
 * NOME = razão social do prestador, maiúsculas, sem acento, só letras/dígitos/espaço:
 *  - primeira palavra; se for sigla (até 2 letras, sem vogal ou na aba `Siglas`), junta a próxima
 *    (repete enquanto for sigla). Números no começo (CNPJ do MEI na razão) são ignorados;
 *  - conflito na mesma área e ciclo: todos os conflitantes ganham a próxima palavra que não
 *    esteja em `Particulas`, até não haver conflito ou acabarem as palavras.
 * Ex.: "MAYCON L M CORDEIRO SERVICOS PSICOLOGICOS LTDA", NF 27, R$ 3.330,00 → `MAYCON - NF 27 - 3.330,00.pdf`.
 */

/**
 * Palavras da razão social, prontas para o nome.
 * @param {string} razao
 * @returns {string[]}
 */
const palavrasDaRazao = (razao) => {
  const palavras = normalizarNomeComparacao(razao).replace(/[^A-Z0-9 ]/g, ' ').split(' ').filter(Boolean);
  const inicio = palavras.findIndex((p) => !/^\d+$/.test(p));
  return inicio === -1 ? [] : palavras.slice(inicio);
};

/**
 * @param {string} palavra
 * @param {string[]} siglas Normalizadas.
 * @returns {boolean}
 */
const ehSigla = (palavra, siglas) => palavra.length <= 2 || !/[AEIOU]/.test(palavra) || siglas.includes(palavra);

/**
 * Índices das palavras do nome base (regra das siglas).
 * @param {string[]} palavras
 * @param {string[]} siglas
 * @returns {number[]}
 */
const indicesBase = (palavras, siglas) => {
  if (palavras.length === 0) return [];
  const indices = [0];
  while (indices.length < palavras.length && ehSigla(palavras[indices.length - 1], siglas)) indices.push(indices.length);
  return indices;
};

/**
 * Nomes sem conflito para um grupo (mesma área e ciclo). A ordem da entrada é mantida.
 * @param {string[]} razoes
 * @param {string[]} siglas
 * @param {string[]} particulas
 * @returns {string[]}
 */
const nomesSemConflito = (razoes, siglas, particulas) => {
  const palavras = razoes.map(palavrasDaRazao);
  const escolhidos = palavras.map((p) => indicesBase(p, siglas));
  const montar = () => escolhidos.map((idx, i) => (idx.length === 0 ? 'SEM NOME' : idx.map((j) => palavras[i][j]).join(' ')));
  for (let rodada = 0; rodada < 30; rodada += 1) {
    const nomes = montar();
    const contagem = nomes.reduce((m, n) => m.set(n, (m.get(n) || 0) + 1), new Map());
    let mudou = false;
    nomes.forEach((nome, i) => {
      if (contagem.get(nome) < 2) return;
      const idx = escolhidos[i];
      let proximo = idx.length === 0 ? 0 : idx[idx.length - 1] + 1;
      while (proximo < palavras[i].length && particulas.includes(palavras[i][proximo])) proximo += 1;
      if (proximo < palavras[i].length) {
        idx.push(proximo);
        mudou = true;
      }
    });
    if (!mudou) break;
  }
  return montar();
};

/**
 * Centavos → `3.330,00`.
 * @param {number} centavos
 * @returns {string}
 */
const valorParaNomeArquivo = (centavos) => {
  const inteiro = Math.floor(Math.abs(centavos) / 100);
  const cents = Math.abs(centavos) % 100;
  return `${String(inteiro).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${doisDigitos(cents)}`;
};

/**
 * @param {string} base
 * @param {string} numero Só dígitos ('' vira "SN").
 * @param {number} valorCentavos
 * @returns {string}
 */
const nomeArquivoNf = (base, numero, valorCentavos) => `${base} - NF ${numero || 'SN'} - ${valorParaNomeArquivo(valorCentavos)}.pdf`;
