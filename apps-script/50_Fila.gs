/**
 * @file Fila de WhatsApp (aba `Fila`, spec §8.4 e §12.4).
 *
 * Item: `PENDENTE → ENVIANDO → ENVIADO` · `PENDENTE → DESCARTADO` · `ENVIANDO → PENDENTE`
 * (falha transitória, até 3 tentativas, espera 1/2/4 min) · `→ ERRO` (4xx, telefone inválido,
 * tentativas esgotadas). `ENVIANDO` parado há mais de 10 min volta a `PENDENTE`: a mesma
 * `Idempotency-Key` impede duplicar no AgendaZap (cache de 24 h lá).
 * Chave do item: `{ciclo}|{CPF}|{D/E}|{tipo}|{rodada}` (o ciclo já traz a área).
 * `Idempotency-Key` no AgendaZap: chave do item + `|{criadoEm em ms}` (`chaveIdempotenciaDoItem`),
 * para que um item recriado depois de apagar a fila (reset do teste) não caia no cache de 24 h.
 * Na contabilidade (destino E) a chave ainda ganha `|cf{n}` (variação do CPF fictício, ver 52_Rodadas.gs).
 * O telefone não fica na fila: o enviador lê o cadastro na hora. Só quando o item termina em
 * `ERRO` depois de tentar, o telefone e o nome usados vão para as colunas R e S (achar a falha).
 */

/**
 * @readonly
 * @enum {string}
 */
const SITUACOES_FILA = Object.freeze({
  PENDENTE: 'PENDENTE',
  ENVIANDO: 'ENVIANDO',
  ENVIADO: 'ENVIADO',
  DESCARTADO: 'DESCARTADO',
  ERRO: 'ERRO',
});

/**
 * @readonly
 * @enum {string}
 */
const TIPOS_FILA = Object.freeze({ DISPONIVEL: 'DISPONIVEL', CRITICO: 'CRITICO' });

/** Prioridade (maior sai antes): Crítico > Disponível do OK > diários. */
const PRIORIDADES_FILA = Object.freeze({ CRITICO: 3, OK: 2, DIARIO: 1 });

/**
 * @readonly
 */
const FILA = Object.freeze({
  MAX_TENTATIVAS: 3,
  ESPERAS_MIN: Object.freeze([1, 2, 4]),
  ENVIANDO_PARADO_MS: 10 * 60 * 1000,
  INTERVALO_MS: 30 * 1000,
  ESPERA_MAX_MS: 30 * 1000,
  CACHE_VAZIA: 'fila:vazia',
  PROP_ULTIMO_ENVIO: 'FILA_ULTIMO_ENVIO',
});

/**
 * @typedef {Object} ItemFila
 * @property {string} chave
 * @property {string} ciclo
 * @property {string} area
 * @property {string} cpf
 * @property {'D'|'E'} destino
 * @property {string} tipo
 * @property {string} rodada
 * @property {number} prioridade
 * @property {number} validoAte
 * @property {string} situacao
 * @property {number} tentativas
 * @property {string} ultimoErro
 * @property {string} dataHora
 * @property {string} azId
 * @property {string} azHash
 * @property {number} proximaTentativa
 * @property {number} criadoEm
 * @property {string} telefoneTentativa Telefone enviado ao AgendaZap na tentativa que terminou em ERRO (coluna R).
 * @property {string} nomeTentativa      Nome enviado nessa tentativa (coluna S).
 * @property {number} linha
 */

/**
 * @param {LinhaTabela} l
 * @returns {ItemFila}
 */
const itemFilaDaLinha = (l) => {
  const v = l.valores;
  return {
    chave: String(v[0]),
    ciclo: String(v[1]),
    area: String(v[2]),
    cpf: normalizarCpf(v[3]),
    destino: v[4] === 'E' ? 'E' : 'D',
    tipo: String(v[5]),
    rodada: String(v[6]),
    prioridade: Number(v[7]) || 0,
    validoAte: instanteDaCelulaEstado(v[8]) || 0,
    situacao: String(v[9]),
    tentativas: Number(v[10]) || 0,
    ultimoErro: String(v[11] ?? ''),
    dataHora: String(v[12] ?? ''),
    azId: String(v[13] ?? ''),
    azHash: String(v[14] ?? ''),
    proximaTentativa: Number(v[15]) || 0,
    criadoEm: instanteDaCelulaEstado(v[16]) || 0,
    telefoneTentativa: String(v[17] ?? '').replace(/\D/g, ''),
    nomeTentativa: String(v[18] ?? ''),
    linha: l.linha,
  };
};

/**
 * @param {ItemFila} i
 * @returns {unknown[]}
 */
const linhaDoItemFila = (i) => [
  i.chave, i.ciclo, i.area, celulaTextoDigitos(i.cpf), i.destino, i.tipo, i.rodada, i.prioridade, celulaData(i.validoAte),
  i.situacao, i.tentativas, celulaSegura(i.ultimoErro.slice(0, 300)), i.dataHora, i.azId, i.azHash, i.proximaTentativa,
  celulaData(i.criadoEm), celulaTextoDigitos(i.telefoneTentativa), celulaSegura(i.nomeTentativa),
];

/**
 * `Idempotency-Key` enviada ao AgendaZap (pura): chave do item + instante de criação (ms).
 * As novas tentativas do mesmo item leem a mesma linha e repetem a chave (sem duplicar);
 * um item recriado depois de apagar a fila nasce com outro instante e ganha chave nova.
 * Sem instante (célula vazia ou inválida), usa só a chave do item.
 * @param {ItemFila} item
 * @returns {string}
 */
const chaveIdempotenciaDoItem = (item) => (item.criadoEm > 0 ? `${item.chave}|${item.criadoEm}` : item.chave);

/**
 * Itens do modo atual.
 * @param {ConfigPortal} config
 * @returns {ItemFila[]}
 */
const lerFila = (config) => lerTabela(abaEstado(config, ABAS_ESTADO.FILA), ABAS_ESTADO.FILA)
  .map(itemFilaDaLinha)
  .filter((i) => chaveDoModo(config, i.ciclo));

/**
 * Regrava itens já existentes.
 * @param {ConfigPortal} config
 * @param {ItemFila[]} itens
 * @returns {void}
 */
const regravarItensFila = (config, itens) => {
  regravarLinhas(abaEstado(config, ABAS_ESTADO.FILA), itens.map((i) => ({ linha: i.linha, valores: linhaDoItemFila(i) })));
};

/**
 * @typedef {Object} RodadaFila
 * @property {string} ciclo
 * @property {string} area
 * @property {string} tipo
 * @property {string} rodada
 * @property {number} prioridade
 * @property {number} validoAte
 * @property {Array<{cpf: string, destino: 'D'|'E'}>} destinatarios
 */

/**
 * Inclui uma rodada de forma idempotente e descarta os pendentes da mesma pessoa e destino
 * no ciclo que sejam do mesmo tipo ou de prioridade menor (o crítico substitui a diária pendente).
 * Chamar dentro do lock.
 * @param {ConfigPortal} config
 * @param {RodadaFila} rodada
 * @param {number} instante
 * @returns {number} Itens incluídos.
 */
const incluirRodada = (config, rodada, instante) => {
  const existentes = lerFila(config);
  const chaves = new Set(existentes.map((i) => i.chave));
  const novos = rodada.destinatarios
    .map((d) => ({
      chave: `${rodada.ciclo}|${d.cpf}|${d.destino}|${rodada.tipo}|${rodada.rodada}`,
      ciclo: rodada.ciclo,
      area: rodada.area,
      cpf: d.cpf,
      destino: d.destino,
      tipo: rodada.tipo,
      rodada: rodada.rodada,
      prioridade: rodada.prioridade,
      validoAte: rodada.validoAte,
      situacao: SITUACOES_FILA.PENDENTE,
      tentativas: 0,
      ultimoErro: '',
      dataHora: '',
      azId: '',
      azHash: '',
      proximaTentativa: 0,
      criadoEm: instante,
      telefoneTentativa: '',
      nomeTentativa: '',
      linha: 0,
    }))
    .filter((i) => !chaves.has(i.chave));
  if (novos.length === 0) return 0;
  const novasPessoas = new Set(novos.map((i) => `${i.cpf}|${i.destino}`));
  const substituidos = existentes
    .filter((i) => i.situacao === SITUACOES_FILA.PENDENTE && i.ciclo === rodada.ciclo
      && (i.tipo === rodada.tipo || i.prioridade < rodada.prioridade)
      && novasPessoas.has(`${i.cpf}|${i.destino}`))
    .map((i) => ({ ...i, situacao: SITUACOES_FILA.DESCARTADO, ultimoErro: `substituído pela rodada ${rodada.rodada}` }));
  regravarItensFila(config, substituidos);
  anexarLinhas(abaEstado(config, ABAS_ESTADO.FILA), novos.map(linhaDoItemFila));
  cacheRemover([FILA.CACHE_VAZIA]);
  logTecnico('info', 'fila', 'rodada incluída', {
    ciclo: rodada.ciclo, rodada: rodada.rodada, itens: novos.length, substituidos: substituidos.length,
  });
  return novos.length;
};
