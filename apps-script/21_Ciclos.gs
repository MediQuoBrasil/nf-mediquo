/**
 * @file Ciclo de cada área: marcos, publicação (OK) e estado (spec §4.3, §7 e §8.1).
 *
 * Aba `Ciclos` (uma linha por ciclo + área, chave `AAAA-MM|Área`, com prefixo no modo teste).
 * O estado (AGUARDANDO_RELATORIO / ABERTO / ATRASO / FECHADO) é calculado, nunca gravado.
 * Marcos são congelados no OK: depois disso, mudança de configuração não mexe no ciclo.
 */

/**
 * @readonly
 * @enum {string}
 */
const PUBLICACAO = Object.freeze({
  PUBLICANDO: 'PUBLICANDO',
  PUBLICADO: 'PUBLICADO',
});

/**
 * @typedef {Object} RegistroCiclo
 * @property {string} chave
 * @property {string} area
 * @property {string} mesRef        `AAAA-MM`.
 * @property {string} modelo        Modelo de relatório usado.
 * @property {Ciclo & {fila?: {inicioDiario: HoraMinuto, criticoHorarios: HoraMinuto[]}}} marcos
 *   Congelados no OK (com os horários da fila).
 * @property {string} publicacao    Um de PUBLICACAO.
 * @property {number} versao        1 no primeiro OK; +1 a cada reenvio.
 * @property {number|null} okEm     Instante real do OK publicado.
 * @property {string} okPor
 * @property {string} hash          Hash da conferência publicada (ou em publicação).
 * @property {string} arquivoBaseId
 * @property {string} pastaId
 * @property {string[]} etapas      Etapas concluídas da publicação em curso.
 * @property {string} relatorioId   Arquivo JSON do relatório normalizado (para retomar).
 * @property {{por: string, em: number}|null} [reenvioLiberado]
 *   Liberação de um Admin para um novo envio no ciclo já publicado; consumida pelo reenvio.
 * @property {number} linha         0 = ainda não gravado.
 */

/**
 * @typedef {Object} CicloDaArea
 * @property {string} chave
 * @property {Ciclo} marcos
 * @property {RegistroCiclo|null} registro
 * @property {string} estado        Um de ESTADOS_CICLO.
 * @property {boolean} publicado
 */

/**
 * @param {ConfigPortal} config
 * @param {Ciclo} ciclo
 * @param {string} area
 * @returns {string}
 */
const chaveCiclo = (config, ciclo, area) => `${prefixoDoModo(config)}${ciclo.chave}|${area}`;

/**
 * @param {LinhaTabela} l
 * @returns {RegistroCiclo}
 */
const registroCicloDaLinha = (l) => {
  const v = l.valores;
  return {
    chave: String(v[0]),
    area: String(v[1]),
    mesRef: String(v[2]),
    modelo: String(v[4]),
    marcos: jsonDaCelula(v[5], null),
    publicacao: String(v[6]),
    versao: Number(v[7]) || 0,
    okEm: instanteDaCelulaEstado(v[8]),
    okPor: String(v[9] ?? ''),
    hash: String(v[10] ?? ''),
    arquivoBaseId: String(v[11] ?? ''),
    pastaId: String(v[12] ?? ''),
    etapas: jsonDaCelula(v[13], []),
    relatorioId: String(v[14] ?? ''),
    reenvioLiberado: jsonDaCelula(v[15], null),
    linha: l.linha,
  };
};

/**
 * @param {RegistroCiclo} r
 * @returns {unknown[]}
 */
const linhaDoRegistroCiclo = (r) => [
  r.chave, r.area, r.mesRef,
  `${formatarDataCivil(r.marcos.vigenciaInicio)} a ${formatarDataCivil(r.marcos.vigenciaFim)}`,
  r.modelo, JSON.stringify(r.marcos), r.publicacao, r.versao, celulaData(r.okEm), celulaSegura(r.okPor),
  r.hash, r.arquivoBaseId, r.pastaId, JSON.stringify(r.etapas), r.relatorioId,
  r.reenvioLiberado ? JSON.stringify(r.reenvioLiberado) : '',
];

/**
 * Todos os ciclos registrados.
 * @param {ConfigPortal} config
 * @returns {Map<string, RegistroCiclo>}
 */
const lerCiclos = (config) => new Map(lerTabela(abaEstado(config, ABAS_ESTADO.CICLOS), ABAS_ESTADO.CICLOS)
  .map(registroCicloDaLinha)
  .filter((r) => r.marcos !== null)
  .map((r) => [r.chave, r]));

/**
 * Grava (inclui ou regrava) um ciclo. Chamar dentro do lock.
 * @param {ConfigPortal} config
 * @param {RegistroCiclo} registro
 * @returns {RegistroCiclo} Com a linha preenchida.
 */
const gravarCiclo = (config, registro) => {
  const aba = abaEstado(config, ABAS_ESTADO.CICLOS);
  if (registro.linha > 0) {
    regravarLinhas(aba, [{ linha: registro.linha, valores: linhaDoRegistroCiclo(registro) }]);
    return registro;
  }
  anexarLinhas(aba, [linhaDoRegistroCiclo(registro)]);
  return { ...registro, linha: aba.getLastRow() };
};

/**
 * Ciclo já publicado da área cuja janela ainda não terminou e que é mais recente que o
 * calculado pela config atual. Cobre a troca de modelo de cronograma no meio de um ciclo
 * (ex.: `vigencia_21_20` → `mes_fechado` em 23/12 faria o calculado voltar para Novembro):
 * os marcos congelados no OK continuam valendo até o fim da janela de atraso.
 * @param {ConfigPortal} config
 * @param {string} area
 * @param {number} instanteCiclo
 * @param {Map<string, RegistroCiclo>} ciclos
 * @param {Ciclo} calculado
 * @returns {RegistroCiclo|null}
 */
const cicloPublicadoEmAndamento = (config, area, instanteCiclo, ciclos, calculado) => [...ciclos.values()]
  .filter((r) => r.area === area && chaveDoModo(config, r.chave) && r.publicacao === PUBLICACAO.PUBLICADO
    && r.marcos.fimVigencia > calculado.fimVigencia && r.marcos.fimVigencia <= instanteCiclo
    && estaAteOMinuto(instanteCiclo, r.marcos.fimJanelaAtraso))
  .sort((a, b) => b.marcos.fimVigencia - a.marcos.fimVigencia)[0] || null;

/**
 * Ciclo operacional de uma área num instante (do relógio do ciclo).
 * Marcos: os congelados no OK (registro) ou os calculados pela config atual (ainda sem OK).
 * @param {ConfigPortal} config
 * @param {string} area
 * @param {number} instanteCiclo
 * @param {Map<string, RegistroCiclo>} ciclos
 * @returns {CicloDaArea}
 */
const cicloDaArea = (config, area, instanteCiclo, ciclos) => {
  const calculado = calcularCiclo(config.cronograma, instanteCiclo);
  const emAndamento = cicloPublicadoEmAndamento(config, area, instanteCiclo, ciclos, calculado);
  const chave = emAndamento ? emAndamento.chave : chaveCiclo(config, calculado, area);
  const registro = emAndamento || ciclos.get(chave) || null;
  const marcos = registro ? registro.marcos : calculado;
  const publicado = registro !== null && registro.publicacao === PUBLICACAO.PUBLICADO;
  const estado = estadoDoCiclo(marcos, instanteCiclo, publicado ? registro.okEm : null);
  return {
    chave, marcos, registro, estado, publicado,
  };
};

/**
 * @typedef {Object} CicloPublico
 * @property {string} chave           Sem o prefixo de teste.
 * @property {string} mes             "Dezembro/2026".
 * @property {string} vigencia        "21/11/2026 a 20/12/2026".
 * @property {number} fimVigencia
 * @property {number} prazoRelatorio
 * @property {number} prazoNf
 * @property {number} fimJanelaAtraso
 * @property {string} pagamento       dd/mm/aaaa.
 * @property {boolean} publicado
 * @property {number|null} okEm
 * @property {number} versao
 * @property {boolean} reenvioLiberado Um Admin liberou um novo envio do relatório publicado.
 */

/**
 * O que o navegador precisa saber do ciclo (nada pessoal).
 * @param {CicloDaArea} c
 * @returns {CicloPublico}
 */
const cicloPublico = (c) => ({
  chave: c.marcos.chave,
  mes: `${c.marcos.mesReferencia.nome}/${c.marcos.mesReferencia.ano}`,
  vigencia: `${formatarDataCivil(c.marcos.vigenciaInicio)} a ${formatarDataCivil(c.marcos.vigenciaFim)}`,
  fimVigencia: c.marcos.fimVigencia,
  prazoRelatorio: c.marcos.prazoRelatorio,
  prazoNf: c.marcos.prazoNf,
  fimJanelaAtraso: c.marcos.fimJanelaAtraso,
  pagamento: formatarDataCivil(c.marcos.pagamento),
  publicado: c.publicado,
  okEm: c.publicado ? c.registro.okEm : null,
  versao: c.registro ? c.registro.versao : 0,
  reenvioLiberado: Boolean(c.publicado && c.registro.reenvioLiberado),
});
