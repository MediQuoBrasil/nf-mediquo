/**
 * @file Adaptador `v2_geral_mais_individual` (spec §9.4 e §18.1): geral + um individual por profissional.
 *
 * O individual não traz o profissional no conteúdo: ele é identificado pelo **nome do arquivo**,
 * que contém o `professionalId` do geral (ex.: `0ac802ee-a15a-171c-81a1-5aebafe10007.csv`).
 * Formato do individual (`;`): date;holiday;holidayName;scheduleMinutes;holidayMinutes;blockMinutes;
 * extraMinutes;marketplaceMinutes;paidMinutes;paidHours;hourlyRate;hoursValue;marketplaceValue;total
 *
 * Total de cada profissional = coluna `total` do geral (como o E34 do v1). Recalculado e conferido
 * contra os dias: divergência vira aviso. Dia de feriado ganha destaque.
 */

import { ErroPlanilha } from '../xlsx-reader.js';
import {
  booleano, centavosPonto, exigirColunas, lerGeral, numeroPonto, profissionalDoGeral, vigenciaDoCiclo,
} from './agenda-comum.js';

/** @typedef {import('../tabela-reader.js').Tabela} Tabela */
/** @typedef {import('../relatorio-tipos.js').RelatorioNormalizado} RelatorioNormalizado */
/** @typedef {import('../relatorio-tipos.js').AvisoRelatorio} AvisoRelatorio */

/** Colunas do individual que o portal usa. */
const COLUNAS_INDIVIDUAL = Object.freeze([
  'date', 'holiday', 'paidHours', 'hourlyRate', 'hoursValue', 'marketplaceValue', 'total',
]);

const DIAS_SEMANA = Object.freeze(['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);

/** Identificador (UUID) no nome do arquivo. */
const PADRAO_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Dia da semana de uma data ISO (sem fuso: é data civil).
 * @param {string} iso
 * @returns {string}
 */
const diaDaSemana = (iso) => {
  const [a, m, d] = iso.split('-').map(Number);
  return DIAS_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
};

/**
 * Data ISO válida.
 * @param {string} texto
 * @param {string} onde
 * @returns {string}
 * @throws {ErroPlanilha}
 */
const dataIso = (texto, onde) => {
  const t = String(texto ?? '').trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const d = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
  if (!d || d.toISOString().slice(0, 10) !== t) throw new ErroPlanilha(`Data inválida em ${onde} (esperado AAAA-MM-DD).`);
  return t;
};

/**
 * Dias de um individual.
 * @param {Tabela} tabela
 * @param {string} nome Do profissional (para avisos).
 * @param {{inicio: string, fim: string}} vigencia
 * @param {AvisoRelatorio[]} avisos
 * @returns {Array<Record<string, unknown>>}
 * @throws {ErroPlanilha}
 */
const diasDoIndividual = (tabela, nome, vigencia, avisos) => {
  exigirColunas(tabela, COLUNAS_INDIVIDUAL, 'individual');
  let foraDaVigencia = 0;
  const dias = tabela.linhas.map((l, i) => {
    const onde = `${tabela.nome}, linha ${i + 2}`;
    const data = dataIso(l.date, onde);
    const horas = numeroPonto(l.paidHours, `${onde} (paidHours)`);
    const valorHoraCentavos = centavosPonto(l.hourlyRate, `${onde} (hourlyRate)`);
    const valorHorasCentavos = centavosPonto(l.hoursValue, `${onde} (hoursValue)`);
    const valorCentavos = centavosPonto(l.total, `${onde} (total)`);
    const feriado = booleano(l.holiday, `${onde} (holiday)`);
    if (data < vigencia.inicio || data > vigencia.fim) foraDaVigencia += 1;
    const dataBr = data.split('-').reverse().join('/');
    if (Math.round(horas * valorHoraCentavos) !== valorHorasCentavos) {
      avisos.push({ codigo: 'DIA_DIVERGENTE', profissional: nome, mensagem: `Dia ${dataBr}: horas × R$/hora ≠ valor das horas` });
    }
    if (valorHorasCentavos + centavosPonto(l.marketplaceValue, `${onde} (marketplaceValue)`) !== valorCentavos) {
      avisos.push({ codigo: 'DIA_DIVERGENTE', profissional: nome, mensagem: `Dia ${dataBr}: horas + marketplace ≠ total do dia` });
    }
    return {
      data,
      diaSemana: feriado ? `${diaDaSemana(data)} · feriado` : diaDaSemana(data),
      horas,
      valorHoraCentavos,
      valorCentavos,
      destaque: feriado,
    };
  });
  if (foraDaVigencia > 0) {
    avisos.push({ codigo: 'DIA_FORA_VIGENCIA', profissional: nome, mensagem: `${foraDaVigencia} dia(s) fora da vigência do ciclo` });
  }
  return dias.sort((a, b) => (a.data < b.data ? -1 : 1));
};

/**
 * @param {{geral: Tabela, individuais: Tabela[]}} arquivos
 * @param {string} area
 * @param {{vigencia?: string}|undefined} ciclo Ciclo público da área (vigência).
 * @returns {RelatorioNormalizado}
 * @throws {ErroPlanilha}
 */
const adaptarV2 = (arquivos, area, ciclo) => {
  const vigencia = vigenciaDoCiclo(ciclo);
  /** @type {AvisoRelatorio[]} */
  const avisos = [];
  const geral = lerGeral(arquivos.geral, area, avisos);
  /** @type {Map<string, Tabela>} */
  const porId = new Map();
  arquivos.individuais.forEach((t) => {
    const id = (PADRAO_ID.exec(t.nome) || [''])[0].toLowerCase();
    if (id === '') throw new ErroPlanilha(`${t.nome}: o nome do arquivo individual precisa ter o professionalId.`);
    if (porId.has(id)) throw new ErroPlanilha(`Dois arquivos individuais para o mesmo profissional (${id}).`);
    porId.set(id, t);
  });
  const ids = new Set(geral.map((g) => g.id));
  [...porId.keys()].filter((id) => !ids.has(id)).forEach((id) => avisos.push({
    codigo: 'INDIVIDUAL_SEM_GERAL', profissional: '', mensagem: `Arquivo ${porId.get(id).nome} sem linha no geral (ignorado)`,
  }));

  const profissionais = geral.map((g) => {
    const tabela = porId.get(g.id);
    if (!tabela) {
      avisos.push({ codigo: 'SEM_INDIVIDUAL', profissional: g.nome, mensagem: 'Sem relatório individual (só o total do geral)' });
      return profissionalDoGeral(g, { tipo: 'dias', linhas: [] });
    }
    const linhas = diasDoIndividual(tabela, g.nome, vigencia, avisos);
    const soma = linhas.reduce((acc, l) => acc + /** @type {number} */ (l.valorCentavos), 0);
    if (soma !== g.totalCentavos) {
      avisos.push({ codigo: 'TOTAL_DIVERGENTE', profissional: g.nome, mensagem: 'Soma dos dias do individual ≠ total do geral' });
    }
    return profissionalDoGeral(g, { tipo: 'dias', linhas });
  });
  return {
    modelo: 'v2_geral_mais_individual',
    area,
    vigenciaInicio: vigencia.inicio,
    vigenciaFim: vigencia.fim,
    geradoEm: '',
    profissionais,
    totalGeralCentavos: profissionais.reduce((acc, p) => acc + p.valorFinalCentavos, 0),
    avisos,
  };
};

export default adaptarV2;
