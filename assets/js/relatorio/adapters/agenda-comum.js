/**
 * @file Peças comuns aos relatórios do sistema de agenda (v2 e v3, spec §3.4 e §9.4).
 *
 * Formato do geral (`;`): professionalId;professionalName;specialityId;specialityName;paidByHour;
 * paidByMarketplace;scheduleMinutes;holidayMinutes;blockMinutes;extraMinutes;marketplaceMinutes;
 * paidMinutes;paidHours;hoursValue;attendedCount;noShowCount;marketplaceValue;total;rateMissing
 * Números com ponto decimal; `true/false` em texto. A vigência não vem no arquivo: é a do ciclo
 * operacional da área (a conferência no servidor compara as duas de qualquer forma).
 */

import { ErroPlanilha } from '../xlsx-reader.js';

/** @typedef {import('../tabela-reader.js').Tabela} Tabela */
/** @typedef {import('../relatorio-tipos.js').AvisoRelatorio} AvisoRelatorio */

/** Colunas do geral que o portal usa. */
export const COLUNAS_GERAL = Object.freeze([
  'professionalId', 'professionalName', 'specialityName', 'paidHours', 'hoursValue', 'attendedCount',
  'noShowCount', 'marketplaceValue', 'total', 'rateMissing',
]);

/**
 * @typedef {Object} LinhaGeral
 * @property {string} id
 * @property {string} nome
 * @property {number} horas
 * @property {number} valorHorasCentavos
 * @property {number} valorMarketplaceCentavos
 * @property {number} totalCentavos
 * @property {number} atendimentos
 * @property {number} faltas
 * @property {boolean} taxaAusente
 */

/**
 * Confere se a tabela tem as colunas pedidas.
 * @param {Tabela} tabela
 * @param {ReadonlyArray<string>} colunas
 * @param {string} rotulo "geral" ou "individual".
 * @returns {void}
 * @throws {ErroPlanilha}
 */
export const exigirColunas = (tabela, colunas, rotulo) => {
  const faltam = colunas.filter((c) => !tabela.cabecalho.includes(c));
  if (faltam.length > 0) {
    throw new ErroPlanilha(`${tabela.nome}: não parece o relatório ${rotulo} da agenda (faltam ${faltam.join(', ')}).`);
  }
};

/**
 * Número com ponto decimal (vazio = 0).
 * @param {string} texto
 * @param {string} onde
 * @returns {number}
 * @throws {ErroPlanilha}
 */
export const numeroPonto = (texto, onde) => {
  const t = String(texto ?? '').trim();
  if (t === '') return 0;
  if (!/^-?\d+(\.\d+)?$/.test(t)) throw new ErroPlanilha(`Número inválido em ${onde}: "${t.slice(0, 20)}".`);
  return Number(t);
};

/**
 * Reais com ponto decimal → centavos inteiros (≥ 0).
 * @param {string} texto
 * @param {string} onde
 * @returns {number}
 * @throws {ErroPlanilha}
 */
export const centavosPonto = (texto, onde) => {
  const n = numeroPonto(texto, onde);
  if (n < 0) throw new ErroPlanilha(`Valor negativo em ${onde}.`);
  return Math.round(n * 100);
};

/**
 * `true`/`false` em texto (vazio = false).
 * @param {string} texto
 * @param {string} onde
 * @returns {boolean}
 * @throws {ErroPlanilha}
 */
export const booleano = (texto, onde) => {
  const t = String(texto ?? '').trim().toLowerCase();
  if (t === '' || t === 'false') return false;
  if (t === 'true') return true;
  throw new ErroPlanilha(`Esperado true/false em ${onde}.`);
};

/**
 * Maiúsculas, sem acento e com espaços simples (para comparar área e especialidade).
 * @param {string} texto
 * @returns {string}
 */
const normalizar = (texto) => String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase()
  .replace(/\s+/g, ' ')
  .trim();

/**
 * Lê o geral: só as linhas da especialidade da área (as outras viram um aviso).
 * @param {Tabela} tabela
 * @param {string} area
 * @param {AvisoRelatorio[]} avisos Recebe os avisos.
 * @returns {LinhaGeral[]}
 * @throws {ErroPlanilha}
 */
export const lerGeral = (tabela, area, avisos) => {
  exigirColunas(tabela, COLUNAS_GERAL, 'geral');
  const daArea = tabela.linhas.filter((l) => l.specialityName === '' || normalizar(l.specialityName) === normalizar(area));
  const outras = tabela.linhas.length - daArea.length;
  if (outras > 0) {
    avisos.push({ codigo: 'OUTRA_ESPECIALIDADE', profissional: '', mensagem: `${outras} linha(s) de outra especialidade ignorada(s)` });
  }
  if (daArea.length === 0) throw new ErroPlanilha(`${tabela.nome}: nenhum profissional de ${area} no relatório geral.`);
  const ids = new Set();
  return daArea.map((l, i) => {
    const onde = `${tabela.nome}, linha ${i + 2}`;
    const id = l.professionalId.trim().toLowerCase();
    const nome = l.professionalName.replace(/\s+/g, ' ').trim();
    if (id === '' || nome === '') throw new ErroPlanilha(`${onde}: profissional sem id ou sem nome.`);
    if (ids.has(id)) throw new ErroPlanilha(`${onde}: profissional repetido no geral (${nome}).`);
    ids.add(id);
    const linha = {
      id,
      nome,
      horas: numeroPonto(l.paidHours, `${onde} (paidHours)`),
      valorHorasCentavos: centavosPonto(l.hoursValue, `${onde} (hoursValue)`),
      valorMarketplaceCentavos: centavosPonto(l.marketplaceValue, `${onde} (marketplaceValue)`),
      totalCentavos: centavosPonto(l.total, `${onde} (total)`),
      atendimentos: numeroPonto(l.attendedCount, `${onde} (attendedCount)`),
      faltas: numeroPonto(l.noShowCount, `${onde} (noShowCount)`),
      taxaAusente: booleano(l.rateMissing, `${onde} (rateMissing)`),
    };
    if (linha.taxaAusente) {
      avisos.push({ codigo: 'TAXA_AUSENTE', profissional: nome, mensagem: 'Valor por hora ausente na agenda (rateMissing)' });
    }
    if (linha.valorHorasCentavos + linha.valorMarketplaceCentavos !== linha.totalCentavos) {
      avisos.push({ codigo: 'GERAL_DIVERGENTE', profissional: nome, mensagem: 'Horas + marketplace ≠ total no geral' });
    }
    return linha;
  });
};

/**
 * `dd/mm/aaaa a dd/mm/aaaa` (vigência do ciclo público) → datas ISO.
 * @param {{vigencia?: string}|undefined} ciclo
 * @returns {{inicio: string, fim: string}}
 * @throws {ErroPlanilha} Ciclo ainda não carregado.
 */
export const vigenciaDoCiclo = (ciclo) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) a (\d{2})\/(\d{2})\/(\d{4})$/.exec(String(ciclo?.vigencia ?? ''));
  if (!m) throw new ErroPlanilha('Ciclo da área ainda não carregado. Atualize a página e tente de novo.');
  return { inicio: `${m[3]}-${m[2]}-${m[1]}`, fim: `${m[6]}-${m[5]}-${m[4]}` };
};

/**
 * Profissional normalizado a partir do geral (sem ajustes: eles entram na conferência).
 * @param {LinhaGeral} g
 * @param {{tipo: 'dias'|'resumo', linhas: Array<Record<string, unknown>>}} detalhe
 * @returns {import('../relatorio-tipos.js').ProfissionalRelatorio}
 */
export const profissionalDoGeral = (g, detalhe) => ({
  nomeNoRelatorio: g.nome,
  detalhe,
  totalCentavos: g.totalCentavos,
  ajustes: [],
  justificativas: { adicoes: [], subtracoes: [] },
  valorFinalCentavos: g.totalCentavos,
});
