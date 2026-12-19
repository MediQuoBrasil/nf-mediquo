/**
 * @file Valores publicados por ciclo (aba `Valores`, spec §4.3).
 *
 * Uma linha por pessoa (CPF) e versão do ciclo. Vale a versão do registro do ciclo.
 * Gravação em bloco no OK (um `setValues`). Valores em centavos.
 * Cache `val:{ciclo}:{versao}` (Script, 6 h). A versão faz parte da chave: um reenvio
 * nunca lê valor antigo. O ID do PDF individual é lido sem cache (muda depois do OK).
 */

/**
 * @readonly
 */
const CACHE_VALORES = Object.freeze({ PREFIXO: 'val:', TTL_S: 21600 });

/**
 * @typedef {Object} AjusteValor
 * @property {1|-1} sinal
 * @property {number} valorCentavos
 * @property {string} justificativa
 */

/**
 * @typedef {Object} RegistroValor
 * @property {string} ciclo
 * @property {string} cpf
 * @property {number} versao
 * @property {string} nomeRelatorio
 * @property {string} nomeCadastro
 * @property {number} totalCentavos
 * @property {AjusteValor[]} ajustes
 * @property {number} valorFinalCentavos
 * @property {{tipo: 'dias'|'plantoes', linhas: Array<Record<string, unknown>>}} detalhe
 * @property {{adicoes: string[], subtracoes: string[]}} justificativas
 * @property {string} pdfId
 * @property {number} linha
 */

/**
 * @param {LinhaTabela} l
 * @returns {RegistroValor}
 */
const registroValorDaLinha = (l) => {
  const v = l.valores;
  return {
    ciclo: String(v[0]),
    cpf: normalizarCpf(v[1]),
    versao: Number(v[2]) || 0,
    nomeRelatorio: String(v[3] ?? ''),
    nomeCadastro: String(v[4] ?? ''),
    totalCentavos: Number(v[5]) || 0,
    ajustes: jsonDaCelula(v[6], []),
    valorFinalCentavos: Number(v[7]) || 0,
    detalhe: jsonDaCelula(v[8], { tipo: 'dias', linhas: [] }),
    justificativas: jsonDaCelula(v[9], { adicoes: [], subtracoes: [] }),
    pdfId: String(v[10] ?? ''),
    linha: l.linha,
  };
};

/**
 * @param {Omit<RegistroValor, 'linha'|'pdfId'>} r
 * @returns {unknown[]}
 */
const linhaDoRegistroValor = (r) => [
  r.ciclo, celulaTextoDigitos(r.cpf), r.versao, celulaSegura(r.nomeRelatorio), celulaSegura(r.nomeCadastro),
  r.totalCentavos, JSON.stringify(r.ajustes), r.valorFinalCentavos, JSON.stringify(r.detalhe),
  JSON.stringify(r.justificativas), '',
];

/**
 * Todas as linhas de valores (sem cache).
 * @param {ConfigPortal} config
 * @returns {RegistroValor[]}
 */
const lerTodosValores = (config) => lerTabela(abaEstado(config, ABAS_ESTADO.VALORES), ABAS_ESTADO.VALORES)
  .map(registroValorDaLinha);

/**
 * Valores de um ciclo numa versão, por CPF.
 * @param {ConfigPortal} config
 * @param {string} ciclo  Chave do ciclo.
 * @param {number} versao
 * @param {{semCache?: boolean, todos?: RegistroValor[]}} [opcoes] `todos`: linhas já lidas.
 * @returns {Map<string, RegistroValor>}
 */
const valoresDoCiclo = (config, ciclo, versao, opcoes = {}) => {
  const chaveCache = `${CACHE_VALORES.PREFIXO}${ciclo}:${versao}`;
  if (!opcoes.semCache && !opcoes.todos) {
    const emCache = cacheLerJson(chaveCache);
    if (emCache !== null) return new Map(emCache);
  }
  const linhas = (opcoes.todos || lerTodosValores(config)).filter((r) => r.ciclo === ciclo && r.versao === versao);
  const mapa = new Map(linhas.map((r) => [r.cpf, r]));
  if (!opcoes.semCache) cacheGravarJson(chaveCache, [...mapa.entries()], CACHE_VALORES.TTL_S);
  return mapa;
};

/**
 * Grava os valores publicados num único `setValues`. Chamar dentro do lock.
 * @param {ConfigPortal} config
 * @param {Array<Omit<RegistroValor, 'linha'|'pdfId'>>} registros
 * @returns {void}
 */
const gravarValores = (config, registros) => {
  anexarLinhas(abaEstado(config, ABAS_ESTADO.VALORES), registros.map(linhaDoRegistroValor));
};

/**
 * Grava os IDs de PDF individual (linhas já existentes).
 * @param {ConfigPortal} config
 * @param {Array<{linha: number, pdfId: string}>} itens
 * @returns {void}
 */
const gravarPdfsIndividuais = (config, itens) => {
  const aba = abaEstado(config, ABAS_ESTADO.VALORES);
  const coluna = CABECALHOS_ESTADO[ABAS_ESTADO.VALORES].indexOf('ID PDF individual') + 1;
  itens.forEach((i) => aba.getRange(i.linha, coluna).setValue(i.pdfId));
};
