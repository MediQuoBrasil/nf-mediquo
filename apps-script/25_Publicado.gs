/**
 * @file Gestão: relação do que foi publicado e liberação de novo envio (pós-OK).
 *
 * `gestao.publicado` {area}: ciclo da área e, se publicado, a relação da versão vigente: geral
 *   (nome, total, ajustes, valor final) e individual (detalhe e justificativas, como o profissional vê).
 *   Só leitura; valores pelo cache `val:{ciclo}:{versao}` (22_Valores). Sem vínculo com o cadastro
 *   não entra (não é gravado em `Valores`).
 * `gestao.liberarReenvio` {area} (só Admin): marca no ciclo publicado a liberação de um novo envio,
 *   até o prazo da NF. O reenvio seguinte (24_Publicacao) consome a liberação.
 */

/**
 * @typedef {Object} ProfissionalPublicado
 * @property {string} nomeRelatorio
 * @property {string} nomeCadastro
 * @property {number} totalCentavos
 * @property {AjusteValor[]} ajustes
 * @property {number} valorFinalCentavos
 * @property {RegistroValor['detalhe']} detalhe
 * @property {RegistroValor['justificativas']} justificativas
 */

/**
 * @typedef {Object} RelacaoPublicada
 * @property {number} versao
 * @property {number|null} okEm
 * @property {string} okPor
 * @property {string} liberadoPor   Admin que liberou um novo envio ('' se não há liberação).
 * @property {number} totalCentavos Soma dos valores finais publicados.
 * @property {ProfissionalPublicado[]} profissionais Na ordem do relatório.
 */

/**
 * Ciclo público com o estado calculado.
 * @param {CicloDaArea} ciclo
 * @returns {CicloPublico & {estado: string}}
 */
const cicloPublicoComEstado = (ciclo) => ({ ...cicloPublico(ciclo), estado: ciclo.estado });

/**
 * Relação publicada de um ciclo (pura).
 * @param {RegistroCiclo} registro
 * @param {RegistroValor[]} valores Da versão do registro, na ordem do relatório.
 * @returns {RelacaoPublicada}
 */
const montarRelacaoPublicada = (registro, valores) => ({
  versao: registro.versao,
  okEm: registro.okEm,
  okPor: registro.okPor,
  liberadoPor: registro.reenvioLiberado ? registro.reenvioLiberado.por : '',
  totalCentavos: valores.reduce((acc, v) => acc + v.valorFinalCentavos, 0),
  profissionais: valores.map((v) => ({
    nomeRelatorio: v.nomeRelatorio,
    nomeCadastro: v.nomeCadastro,
    totalCentavos: v.totalCentavos,
    ajustes: v.ajustes,
    valorFinalCentavos: v.valorFinalCentavos,
    detalhe: v.detalhe,
    justificativas: v.justificativas,
  })),
});

/**
 * `gestao.publicado`.
 * @param {Record<string, unknown>} dados `{area}`.
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {{ciclo: CicloPublico & {estado: string}, publicacao: RelacaoPublicada|null}}
 */
const acaoRelacaoPublicada = (dados, contexto) => {
  const { sessao, config } = contexto;
  const area = areaPermitida(sessao, dados.area);
  const inicio = Date.now();
  const ciclo = cicloDaArea(config, area, instanteDoCiclo(config, contexto.instante), lerCiclos(config));
  if (!ciclo.publicado) return { ciclo: cicloPublicoComEstado(ciclo), publicacao: null };
  const valores = [...valoresDoCiclo(config, ciclo.chave, ciclo.registro.versao).values()];
  logTecnico('info', 'gestao', 'relação publicada lida', {
    cid: contexto.cid, versao: ciclo.registro.versao, linhas: valores.length, ms: Date.now() - inicio,
  });
  return { ciclo: cicloPublicoComEstado(ciclo), publicacao: montarRelacaoPublicada(ciclo.registro, valores) };
};

/**
 * Confere se um ciclo aceita liberação de novo envio (pura).
 * @param {CicloDaArea} ciclo
 * @param {number} instanteCiclo
 * @returns {void}
 * @throws {ErroPortal} CICLO_NAO_PUBLICADO / REENVIO_FORA_DO_PRAZO.
 */
const validarLiberacaoReenvio = (ciclo, instanteCiclo) => {
  if (!ciclo.publicado) throw new ErroPortal(CODIGOS_ERRO.CICLO_NAO_PUBLICADO, 'liberação sem ciclo publicado');
  if (!estaAteOMinuto(instanteCiclo, ciclo.marcos.prazoNf)) {
    throw new ErroPortal(CODIGOS_ERRO.REENVIO_FORA_DO_PRAZO, 'liberação depois do prazo da NF');
  }
};

/**
 * `gestao.liberarReenvio` (Admin). Idempotente: já liberado devolve o ciclo sem gravar.
 * @param {Record<string, unknown>} dados `{area}`.
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {{liberado: true, jaLiberado: boolean, ciclo: CicloPublico & {estado: string}}}
 * @throws {ErroPortal}
 */
const acaoLiberarReenvio = (dados, contexto) => {
  const { sessao, config } = contexto;
  const area = areaPermitida(sessao, dados.area);
  const instanteCiclo = instanteDoCiclo(config, contexto.instante);
  return comLockDoScript('gestao.liberarReenvio', () => {
    const ciclo = cicloDaArea(config, area, instanteCiclo, lerCiclos(config));
    validarLiberacaoReenvio(ciclo, instanteCiclo);
    if (ciclo.registro.reenvioLiberado) return { liberado: true, jaLiberado: true, ciclo: cicloPublicoComEstado(ciclo) };
    const registro = gravarCiclo(config, { ...ciclo.registro, reenvioLiberado: { por: sessao.nome, em: contexto.instante } });
    avancarVersaoPacote();
    registrarLogGestao(config, {
      tipo: 'Liberação de reenvio',
      gestor: sessao.nome,
      area,
      status: `Sucesso - publicado v${registro.versao}`,
      cpf: sessao.cpf,
      cid: contexto.cid,
      instante: contexto.instante,
    });
    const atualizado = cicloDaArea(config, area, instanteCiclo, new Map([[registro.chave, registro]]));
    return { liberado: true, jaLiberado: false, ciclo: cicloPublicoComEstado(atualizado) };
  });
};
