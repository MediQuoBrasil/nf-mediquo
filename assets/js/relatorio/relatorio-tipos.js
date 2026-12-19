/**
 * @file Tipos do relatório normalizado (spec §9.1) e escolha do adaptador por modelo.
 */

import adaptarV1 from './adapters/v1.js';
import adaptarPegaPlantao from './adapters/pega-plantao.js';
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
 * @property {{tipo: 'dias'|'plantoes', linhas: Array<Record<string, unknown>>}} detalhe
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

/** @type {Readonly<Record<string, (abas: import('./xlsx-reader.js').Aba[], area: string) => RelatorioNormalizado>>} */
const ADAPTADORES = Object.freeze({
  v1_atual: adaptarV1,
  pega_plantao: adaptarPegaPlantao,
});

/**
 * Lê o arquivo e aplica o adaptador do modelo da área.
 * @param {ArrayBuffer} buffer
 * @param {string} modelo
 * @param {string} area
 * @returns {Promise<RelatorioNormalizado>}
 * @throws {ErroPlanilha}
 */
const lerRelatorio = async (buffer, modelo, area) => {
  const adaptador = ADAPTADORES[modelo];
  if (!adaptador) throw new ErroPlanilha(`O modelo de relatório "${modelo}" ainda não é lido pelo portal.`);
  return adaptador(await lerXlsx(buffer), area);
};

export default lerRelatorio;
