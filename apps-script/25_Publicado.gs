/**
 * @file Gestão: relação do que foi publicado e liberação de novo envio (pós-OK).
 *
 * `gestao.publicado` {area}: ciclo da área e, se publicado, a relação da versão vigente: geral
 *   (nome, total, ajustes, valor final) e individual (detalhe e justificativas, como o profissional vê).
 *   Só leitura; valores pelo cache `val:{ciclo}:{versao}` (22_Valores). Sem vínculo com o cadastro
 *   não entra (não é gravado em `Valores`).
 *   Também devolve o envio de NF da área: todos da aba da área no cadastro mais quem está na relação
 *   publicada, com a situação lida da aba `NFs` e das travas (sem cache: muda a cada envio). Sem CPF
 *   na resposta. A área é conferida contra a sessão (`areaPermitida`): o gestor só vê as suas.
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
 * @readonly
 * @enum {string}
 */
const SITUACOES_ENVIO_NF = Object.freeze({
  PENDENTE: 'PENDENTE',
  TRAVADA: 'TRAVADA',
  ENVIADA: 'ENVIADA',
  SEM_VALOR: 'SEM_VALOR',
});

/** Ordem da lista de envios: quem ainda deve vem primeiro. */
const ORDEM_ENVIO_NF = Object.freeze([
  SITUACOES_ENVIO_NF.PENDENTE, SITUACOES_ENVIO_NF.TRAVADA, SITUACOES_ENVIO_NF.ENVIADA, SITUACOES_ENVIO_NF.SEM_VALOR,
]);

/**
 * Envio de NF de uma pessoa no ciclo da área (sem CPF: vai para o navegador).
 * @typedef {Object} EnvioNfGestao
 * @property {string} nome
 * @property {number|null} valorFinalCentavos Valor publicado (null = fora da relação publicada).
 * @property {string} situacao        Um de SITUACOES_ENVIO_NF.
 * @property {number|null} recebidaEm NF aceita (ENVIADA) ou início da trava (TRAVADA).
 * @property {string} janela          'NO_PRAZO' | 'ATRASO' (ENVIADA); '' nas demais.
 * @property {string} quem            Quem enviou a NF aceita (Profissional / Contabilidade).
 * @property {string} numero          Número da NF aceita ou da NF que travou.
 */

/**
 * Pessoas da aba da área no cadastro (pura).
 * @param {IndiceCadastro} indice
 * @param {string} area
 * @returns {Map<string, string>} CPF → nome.
 */
const pessoasDaAreaNoCadastro = (indice, area) => new Map(Object.values(indice.pessoas)
  .map((p) => [p.cpf, p.registros.find((r) => r.area === area)])
  .filter(([, registro]) => registro !== undefined)
  .map(([cpf, registro]) => [cpf, registro.nome]));

/**
 * Situação de envio de NF de cada pessoa (pura). Lista = cadastro da área ∪ relação publicada.
 * Prioridade: NF aceita no ciclo → trava ativa na área → valor > 0 (pendente) → sem valor.
 * @param {Map<string, string>} cadastro        CPF → nome (aba da área).
 * @param {Map<string, RegistroValor>} valores  Versão publicada, por CPF.
 * @param {Map<string, RegistroNf>} aceitas     NF aceita no ciclo, por CPF.
 * @param {Map<string, RegistroTrava>} travas   Trava ativa na área, por CPF.
 * @returns {EnvioNfGestao[]} Na ordem de ORDEM_ENVIO_NF e, dentro dela, por nome.
 */
const montarEnviosNf = (cadastro, valores, aceitas, travas) => {
  const cpfs = [...new Set([...cadastro.keys(), ...valores.keys()])];
  return cpfs.map((cpf) => {
    const valor = valores.get(cpf);
    const nf = aceitas.get(cpf);
    const trava = travas.get(cpf);
    const base = {
      nome: cadastro.get(cpf) || (valor ? valor.nomeCadastro || valor.nomeRelatorio : ''),
      valorFinalCentavos: valor ? valor.valorFinalCentavos : null,
      recebidaEm: null,
      janela: '',
      quem: '',
      numero: '',
    };
    if (nf) {
      return {
        ...base, situacao: SITUACOES_ENVIO_NF.ENVIADA, recebidaEm: nf.recebidaEm, janela: nf.janela, quem: nf.quem, numero: nf.numero,
      };
    }
    if (trava) return { ...base, situacao: SITUACOES_ENVIO_NF.TRAVADA, recebidaEm: trava.desde, numero: trava.numeroOriginal };
    const deve = valor !== undefined && valor.valorFinalCentavos > 0;
    return { ...base, situacao: deve ? SITUACOES_ENVIO_NF.PENDENTE : SITUACOES_ENVIO_NF.SEM_VALOR };
  }).sort((a, b) => (ORDEM_ENVIO_NF.indexOf(a.situacao) - ORDEM_ENVIO_NF.indexOf(b.situacao))
    || a.nome.localeCompare(b.nome, 'pt-BR'));
};

/**
 * Lê o que a lista de envios usa (cadastro do cache; `NFs` e `Travamentos` sem cache, uma leitura cada).
 * @param {ConfigPortal} config
 * @param {string} area
 * @param {string} chaveDoCiclo
 * @param {Map<string, RegistroValor>} valores
 * @returns {EnvioNfGestao[]}
 */
const enviosNfDaArea = (config, area, chaveDoCiclo, valores) => {
  const aceitas = new Map(lerNfs(config)
    .filter((r) => r.ciclo === chaveDoCiclo && r.situacao === SITUACOES_NF.ACEITA)
    .sort((a, b) => (a.recebidaEm || 0) - (b.recebidaEm || 0))
    .map((r) => [r.cpf, r]));
  const travas = new Map([...travasAtivas(config).values()].filter((t) => t.area === area).map((t) => [t.cpf, t]));
  return montarEnviosNf(pessoasDaAreaNoCadastro(obterIndiceCadastro(config), area), valores, aceitas, travas);
};

/**
 * `gestao.publicado`.
 * @param {Record<string, unknown>} dados `{area}`.
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {{ciclo: CicloPublico & {estado: string}, publicacao: RelacaoPublicada|null, envios: EnvioNfGestao[]|null}}
 *   `envios`: null enquanto o ciclo não está publicado (ninguém envia NF antes do OK).
 */
const acaoRelacaoPublicada = (dados, contexto) => {
  const { sessao, config } = contexto;
  const area = areaPermitida(sessao, dados.area);
  const inicio = Date.now();
  const ciclo = cicloDaArea(config, area, instanteDoCiclo(config, contexto.instante), lerCiclos(config));
  if (!ciclo.publicado) return { ciclo: cicloPublicoComEstado(ciclo), publicacao: null, envios: null };
  const porCpf = valoresDoCiclo(config, ciclo.chave, ciclo.registro.versao);
  const valores = [...porCpf.values()];
  const envios = enviosNfDaArea(config, area, ciclo.chave, porCpf);
  logTecnico('info', 'gestao', 'relação publicada lida', {
    cid: contexto.cid,
    versao: ciclo.registro.versao,
    linhas: valores.length,
    envios: envios.length,
    enviadas: envios.filter((e) => e.situacao === SITUACOES_ENVIO_NF.ENVIADA).length,
    ms: Date.now() - inicio,
  });
  return { ciclo: cicloPublicoComEstado(ciclo), publicacao: montarRelacaoPublicada(ciclo.registro, valores), envios };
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
