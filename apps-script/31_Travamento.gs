/**
 * @file Travas (aba `Travamentos`, spec §8.2 e §8.3).
 *
 * NF com erro → quarentena + trava da pessoa na área. A trava atravessa ciclos e só sai
 * com o envio da NF cancelada (qualquer PDF com "CANCELADA"/"CANCELADO", D6).
 * Chave: `{prefixo do modo}{CPF}|{Área}`. Lida sem cache, dentro do lock.
 */

/**
 * @typedef {Object} RegistroTrava
 * @property {string} pessoa
 * @property {string} cpf
 * @property {string} area
 * @property {string} nfOriginal     nf_id.
 * @property {string} numeroOriginal Número da NF com erro.
 * @property {number|null} desde
 * @property {number|null} liberadoEm
 * @property {string} nfCancelada    nf_id.
 * @property {string} ciclo          Ciclo da NF original.
 * @property {number} linha
 */

/**
 * @param {ConfigPortal} config
 * @param {string} cpf
 * @param {string} area
 * @returns {string}
 */
const chavePessoaArea = (config, cpf, area) => `${prefixoDoModo(config)}${cpf}|${area}`;

/**
 * @param {LinhaTabela} l
 * @returns {RegistroTrava}
 */
const registroTravaDaLinha = (l) => {
  const v = l.valores;
  return {
    pessoa: String(v[0]),
    cpf: normalizarCpf(v[1]),
    area: String(v[2]),
    nfOriginal: String(v[3]),
    numeroOriginal: String(v[4] ?? ''),
    desde: instanteDaCelulaEstado(v[5]),
    liberadoEm: instanteDaCelulaEstado(v[6]),
    nfCancelada: String(v[7] ?? ''),
    ciclo: String(v[8] ?? ''),
    linha: l.linha,
  };
};

/**
 * @param {RegistroTrava} r
 * @returns {unknown[]}
 */
const linhaDaTrava = (r) => [
  r.pessoa, celulaTextoDigitos(r.cpf), r.area, r.nfOriginal, celulaTextoDigitos(r.numeroOriginal),
  celulaData(r.desde), celulaData(r.liberadoEm), r.nfCancelada, r.ciclo,
];

/**
 * Travas ativas do modo atual, por chave de pessoa.
 * @param {ConfigPortal} config
 * @returns {Map<string, RegistroTrava>}
 */
const travasAtivas = (config) => new Map(lerTabela(abaEstado(config, ABAS_ESTADO.TRAVAMENTOS), ABAS_ESTADO.TRAVAMENTOS)
  .map(registroTravaDaLinha)
  .filter((r) => r.liberadoEm === null && chaveDoModo(config, r.pessoa))
  .map((r) => [r.pessoa, r]));

/**
 * Cria a trava. Chamar dentro do lock.
 * @param {ConfigPortal} config
 * @param {Omit<RegistroTrava, 'linha'|'pessoa'|'liberadoEm'|'nfCancelada'>} dados
 * @returns {void}
 */
const criarTrava = (config, dados) => {
  anexarLinhas(abaEstado(config, ABAS_ESTADO.TRAVAMENTOS), [linhaDaTrava({
    ...dados, pessoa: chavePessoaArea(config, dados.cpf, dados.area), liberadoEm: null, nfCancelada: '', linha: 0,
  })]);
};

/**
 * Libera a trava com a NF cancelada. Chamar dentro do lock.
 * @param {ConfigPortal} config
 * @param {RegistroTrava} trava
 * @param {string} nfCancelada
 * @param {number} instante
 * @returns {void}
 */
const liberarTrava = (config, trava, nfCancelada, instante) => {
  regravarLinhas(abaEstado(config, ABAS_ESTADO.TRAVAMENTOS), [{
    linha: trava.linha, valores: linhaDaTrava({ ...trava, liberadoEm: instante, nfCancelada }),
  }]);
};
