/**
 * @file Situação do profissional numa área (spec §8.2) — pura.
 *
 * Prioridade: TRAVADO > AGUARDANDO > SEM_VALOR > NF_ACEITA > PENDENTE > PENDENTE_ATRASO.
 * O estado do ciclo é recalculado com o relógio do servidor (+ deslocamento do modo teste),
 * porque o pacote pode ter sido montado horas antes. O servidor decide de novo no envio.
 */

const UM_MINUTO_MS = 60 * 1000;

/**
 * @typedef {Object} CicloPublico
 * @property {string} mes
 * @property {string} vigencia
 * @property {number} prazoNf
 * @property {number} fimJanelaAtraso
 * @property {string} pagamento
 * @property {boolean} publicado
 */

/**
 * @typedef {'TRAVADO'|'AGUARDANDO'|'SEM_VALOR'|'NF_ACEITA'|'PENDENTE'|'PENDENTE_ATRASO'} Situacao
 */

/**
 * Estado do ciclo agora (§8.1).
 * @param {CicloPublico|undefined} ciclo
 * @param {number} agora Relógio do ciclo (ms).
 * @returns {'AGUARDANDO_RELATORIO'|'ABERTO'|'ATRASO'|'FECHADO'}
 */
export const estadoDoCiclo = (ciclo, agora) => {
  if (!ciclo) return 'AGUARDANDO_RELATORIO';
  if (agora >= ciclo.fimJanelaAtraso + UM_MINUTO_MS) return 'FECHADO';
  if (!ciclo.publicado) return 'AGUARDANDO_RELATORIO';
  return agora < ciclo.prazoNf + UM_MINUTO_MS ? 'ABERTO' : 'ATRASO';
};

/**
 * @param {{valores: {valorFinalCentavos: number}|null, nf: unknown, trava: unknown}} area
 * @param {CicloPublico|undefined} ciclo
 * @param {number} agora
 * @returns {Situacao}
 */
export const situacaoDaArea = (area, ciclo, agora) => {
  if (area.trava) return 'TRAVADO';
  const estado = estadoDoCiclo(ciclo, agora);
  if (estado === 'AGUARDANDO_RELATORIO' || estado === 'FECHADO') return 'AGUARDANDO';
  if (!area.valores || area.valores.valorFinalCentavos === 0) return 'SEM_VALOR';
  if (area.nf) return 'NF_ACEITA';
  return estado === 'ABERTO' ? 'PENDENTE' : 'PENDENTE_ATRASO';
};

/**
 * `dd/mm/aaaa HH:MM` no fuso de São Paulo.
 * @param {number} instante
 * @returns {string}
 */
export const formatarInstante = (instante) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
}).format(new Date(instante)).replace(',', '');
