/**
 * @file Adaptador `v3_so_geral` (spec §9.4): só o relatório geral da agenda.
 *
 * O detalhamento diário fica no sistema de agenda; o portal mostra o resumo (horas pagas,
 * valor das horas, marketplace, atendimentos) + os ajustes manuais da conferência.
 * Total de cada profissional = coluna `total` do geral.
 */

import { lerGeral, profissionalDoGeral, vigenciaDoCiclo } from './agenda-comum.js';

/** @typedef {import('../tabela-reader.js').Tabela} Tabela */
/** @typedef {import('../relatorio-tipos.js').RelatorioNormalizado} RelatorioNormalizado */

/**
 * @param {{geral: Tabela}} arquivos
 * @param {string} area
 * @param {{vigencia?: string}|undefined} ciclo Ciclo público da área (vigência).
 * @returns {RelatorioNormalizado}
 * @throws {import('../xlsx-reader.js').ErroPlanilha}
 */
const adaptarV3 = (arquivos, area, ciclo) => {
  const vigencia = vigenciaDoCiclo(ciclo);
  /** @type {import('../relatorio-tipos.js').AvisoRelatorio[]} */
  const avisos = [];
  const profissionais = lerGeral(arquivos.geral, area, avisos).map((g) => profissionalDoGeral(g, {
    tipo: 'resumo',
    linhas: [{
      horas: g.horas,
      valorHorasCentavos: g.valorHorasCentavos,
      valorMarketplaceCentavos: g.valorMarketplaceCentavos,
      atendimentos: g.atendimentos,
      faltas: g.faltas,
    }],
  }));
  return {
    modelo: 'v3_so_geral',
    area,
    vigenciaInicio: vigencia.inicio,
    vigenciaFim: vigencia.fim,
    geradoEm: '',
    profissionais,
    totalGeralCentavos: profissionais.reduce((acc, p) => acc + p.valorFinalCentavos, 0),
    avisos,
  };
};

export default adaptarV3;
