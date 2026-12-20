/**
 * @file Tipos do relatório normalizado (spec §9.1) e escolha do adaptador por modelo
 * (v1, Pega Plantão, v2 geral + individuais, v3 só geral).
 */

import adaptarV1 from './adapters/v1.js';
import adaptarPegaPlantao from './adapters/pega-plantao.js';
import adaptarV2 from './adapters/v2.js';
import adaptarV3 from './adapters/v3.js';
import lerTabela from './tabela-reader.js';
import { ErroPlanilha, lerXlsx } from './xlsx-reader.js';

/**
 * @typedef {Object} AvisoRelatorio
 * @property {string} codigo
 * @property {string} profissional
 * @property {string} mensagem
 */

/**
 * @typedef {Object} AjusteRelatorio
 * @property {1|-1} sinal
 * @property {number} valorCentavos
 * @property {string} justificativa
 */

/**
 * @typedef {Object} ProfissionalRelatorio
 * @property {string} nomeNoRelatorio
 * @property {{tipo: 'dias'|'plantoes'|'resumo', linhas: Array<Record<string, unknown>>}} detalhe
 * @property {number} totalCentavos
 * @property {AjusteRelatorio[]} ajustes
 * @property {{adicoes: string[], subtracoes: string[]}} justificativas
 * @property {number} valorFinalCentavos
 */

/**
 * @typedef {Object} RelatorioNormalizado
 * @property {string} modelo
 * @property {string} area
 * @property {string} vigenciaInicio
 * @property {string} vigenciaFim
 * @property {string} geradoEm
 * @property {ProfissionalRelatorio[]} profissionais
 * @property {number} totalGeralCentavos
 * @property {AvisoRelatorio[]} avisos
 */

/**
 * @typedef {Object} ArquivoEscolhido
 * @property {string} nome
 * @property {ArrayBuffer} buffer
 */

/** Quantos arquivos cada modelo aceita de uma vez (v2: geral + individuais). */
export const ARQUIVOS_POR_MODELO = Object.freeze({
  v1_atual: { multiplos: false, aceita: '.xlsx', dica: 'Relatório de horas (.xlsx baixado do Google Sheets)' },
  pega_plantao: { multiplos: false, aceita: '.xlsx', dica: 'Relatório do Pega Plantão (.xlsx)' },
  v2_geral_mais_individual: {
    multiplos: true,
    aceita: '.csv,.xlsx',
    dica: 'Geral + individuais da agenda (.csv ou .xlsx), todos de uma vez; o nome de cada individual tem o professionalId',
  },
  v3_so_geral: { multiplos: false, aceita: '.csv,.xlsx', dica: 'Relatório geral da agenda (.csv ou .xlsx)' },
});

/**
 * v2: separa o geral (tem `professionalId`) dos individuais (têm `date`).
 * @param {import('./tabela-reader.js').Tabela[]} tabelas
 * @returns {{geral: import('./tabela-reader.js').Tabela, individuais: import('./tabela-reader.js').Tabela[]}}
 * @throws {ErroPlanilha}
 */
const separarGeral = (tabelas) => {
  const gerais = tabelas.filter((t) => t.cabecalho.includes('professionalId'));
  if (gerais.length !== 1) {
    throw new ErroPlanilha(gerais.length === 0
      ? 'Falta o relatório geral (o arquivo com a coluna professionalId).'
      : 'Envie um único relatório geral junto dos individuais.');
  }
  return { geral: gerais[0], individuais: tabelas.filter((t) => t !== gerais[0]) };
};

/**
 * @typedef {Object} RelatorioLido
 * @property {RelatorioNormalizado} relatorio
 * @property {string} principal  Nome do arquivo que vira a "planilha base" (o geral, no v2).
 */

/**
 * Lê os arquivos e aplica o adaptador do modelo da área.
 * @param {ArquivoEscolhido[]} arquivos  v1/Pega Plantão/v3: um; v2: geral + individuais.
 * @param {string} modelo
 * @param {string} area
 * @param {{vigencia?: string}|undefined} ciclo  Ciclo público da área (vigência do v2/v3).
 * @returns {Promise<RelatorioLido>}
 * @throws {ErroPlanilha}
 */
const lerRelatorio = async (arquivos, modelo, area, ciclo) => {
  const regra = ARQUIVOS_POR_MODELO[modelo];
  if (!regra) throw new ErroPlanilha(`O modelo de relatório "${modelo}" não é lido pelo portal.`);
  if (arquivos.length === 0 || (!regra.multiplos && arquivos.length > 1)) {
    throw new ErroPlanilha(regra.multiplos ? 'Escolha os arquivos do relatório.' : 'Escolha um arquivo só.');
  }
  const principal = arquivos[0].nome;
  if (modelo === 'v1_atual') return { relatorio: adaptarV1(await lerXlsx(arquivos[0].buffer), area), principal };
  if (modelo === 'pega_plantao') return { relatorio: adaptarPegaPlantao(await lerXlsx(arquivos[0].buffer), area), principal };
  const tabelas = await Promise.all(arquivos.map((a) => lerTabela(a.nome, a.buffer)));
  if (modelo === 'v3_so_geral') return { relatorio: adaptarV3({ geral: tabelas[0] }, area, ciclo), principal };
  const separados = separarGeral(tabelas);
  return { relatorio: adaptarV2(separados, area, ciclo), principal: separados.geral.nome };
};

export default lerRelatorio;
