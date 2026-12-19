/**
 * @file Painel do profissional: o que a tela precisa para cada área (spec §6 e §8.2).
 *
 * Montado de uma vez para todos (pacote do navegador) ou para uma pessoa (resposta do login).
 * As planilhas são lidas uma vez por montagem (`lerDadosPainel`) e o resto é feito em memória.
 * A situação (TRAVADO, AGUARDANDO, …) é calculada no navegador a partir destes dados
 * e do relógio do servidor; no envio da NF o servidor decide de novo, sob lock.
 */

/**
 * @typedef {Object} DadosPainel
 * @property {Record<string, CicloDaArea>} ciclos   Por área.
 * @property {RegistroValor[]} valores              Todas as linhas.
 * @property {RegistroNf[]} nfs                     Do modo atual.
 * @property {Map<string, RegistroTrava>} travas    Ativas.
 */

/**
 * @typedef {Object} AreaDoPainel
 * @property {string} area
 * @property {string} nome
 * @property {{nomeRelatorio: string, totalCentavos: number, ajustes: AjusteValor[], valorFinalCentavos: number,
 *   detalhe: RegistroValor['detalhe'], justificativas: RegistroValor['justificativas']}|null} valores
 * @property {{recebidaEm: number|null, numero: string, janela: string}|null} nf
 * @property {{numero: string, desde: number|null}|null} trava
 */

/**
 * @typedef {Object} PainelPessoa
 * @property {string} nome
 * @property {AreaDoPainel[]} areas
 */

/**
 * Lê tudo o que o painel usa (uma leitura por aba).
 * @param {ConfigPortal} config
 * @param {number} instante Real.
 * @returns {DadosPainel}
 */
const lerDadosPainel = (config, instante) => {
  const registros = lerCiclos(config);
  const instanteCiclo = instanteDoCiclo(config, instante);
  const ciclos = config.listaAreas.reduce((acc, area) => ({ ...acc, [area]: cicloDaArea(config, area, instanteCiclo, registros) }), {});
  return {
    ciclos,
    valores: lerTodosValores(config),
    nfs: lerNfs(config),
    travas: travasAtivas(config),
  };
};

/**
 * Ciclos públicos por área (com o estado no momento da montagem).
 * @param {DadosPainel} dados
 * @returns {Record<string, CicloPublico & {estado: string}>}
 */
const ciclosPublicos = (dados) => Object.keys(dados.ciclos).reduce((acc, area) => ({
  ...acc, [area]: { ...cicloPublico(dados.ciclos[area]), estado: dados.ciclos[area].estado },
}), {});

/**
 * Índices para montar muitos painéis sem varrer as listas a cada pessoa.
 * @param {DadosPainel} dados
 * @returns {{valores: Map<string, RegistroValor>, nfs: Map<string, RegistroNf>}} Chaves `{ciclo}#{cpf}`.
 */
const indexarDadosPainel = (dados) => {
  const versaoDe = new Map(Object.values(dados.ciclos)
    .filter((c) => c.publicado)
    .map((c) => [c.chave, c.registro.versao]));
  const valores = new Map(dados.valores
    .filter((v) => versaoDe.get(v.ciclo) === v.versao)
    .map((v) => [`${v.ciclo}#${v.cpf}`, v]));
  const nfs = new Map(dados.nfs.filter((n) => n.situacao === SITUACOES_NF.ACEITA).map((n) => [`${n.ciclo}#${n.cpf}`, n]));
  return { valores, nfs };
};

/**
 * Painel de uma pessoa (só as áreas em que a credencial vale).
 * @param {ConfigPortal} config
 * @param {string} cpf
 * @param {RegistroArea[]} registros
 * @param {DadosPainel} dados
 * @param {{valores: Map<string, RegistroValor>, nfs: Map<string, RegistroNf>}} indices
 * @returns {PainelPessoa}
 */
const montarPainelPessoa = (config, cpf, registros, dados, indices) => ({
  nome: registros[0] ? registros[0].nome : '',
  areas: registros.map((r) => {
    const ciclo = dados.ciclos[r.area];
    const valor = ciclo && ciclo.publicado ? indices.valores.get(`${ciclo.chave}#${cpf}`) : undefined;
    const nf = ciclo ? indices.nfs.get(`${ciclo.chave}#${cpf}`) : undefined;
    const trava = dados.travas.get(chavePessoaArea(config, cpf, r.area));
    return {
      area: r.area,
      nome: r.nome,
      valores: valor ? {
        nomeRelatorio: valor.nomeRelatorio,
        totalCentavos: valor.totalCentavos,
        ajustes: valor.ajustes,
        valorFinalCentavos: valor.valorFinalCentavos,
        detalhe: valor.detalhe,
        justificativas: valor.justificativas,
      } : null,
      nf: nf ? { recebidaEm: nf.recebidaEm, numero: nf.numero, janela: nf.janela } : null,
      trava: trava ? { numero: trava.numeroOriginal, desde: trava.desde } : null,
    };
  }),
});
