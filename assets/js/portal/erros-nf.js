/**
 * @file Erros da NF em quarentena, no formato da tela: por frente, cada campo com
 * "como está na sua nota" e "como é o correto". Pura (sem DOM).
 *
 * É montado no navegador no momento do envio e guardado pelo servidor (coluna `Erros (JSON)`),
 * para o painel mostrar os mesmos erros até a NF cancelada chegar, mesmo depois de recarregar.
 * Os títulos e explicações de cada frente ficam em `quarentena-view.js` (não são guardados).
 */

import { TOMADOR_DISPLAY } from '../config/tomador.js';
import { ISS_RETENTION_CITY } from '../config/tributos.js';
import { ORDEM_FRENTES, frenteDoCampo } from '../validation/nf-pipeline.js';

/** @typedef {import('../validation/field-checks.js').FieldCheck} FieldCheck */
/** @typedef {import('../validation/nf-pipeline.js').AnaliseNf} AnaliseNf */

/**
 * @typedef {Object} CampoComErro
 * @property {string} campo    Ex.: "Endereço".
 * @property {string} naNota   Como está na nota.
 * @property {string} correto  Como deveria estar.
 */

/**
 * @typedef {Object} ErroNf
 * @property {string} frente   Um de ORDEM_FRENTES.
 * @property {CampoComErro[]} campos
 */

const NAO_APARECE = 'Não aparece na nota';

/**
 * "09/2026 (mês da emissão: 21/09/2026)" → frase simples. Formato desconhecido: devolve como veio.
 * @param {string} esperado
 * @returns {string}
 */
const competenciaCorreta = (esperado) => {
  const daEmissao = /^(\S+) \(mês da emissão: (.+)\)$/.exec(esperado);
  if (daEmissao) return `Uma data do mês ${daEmissao[1]}. É o mesmo mês da data de emissão da nota (${daEmissao[2]}).`;
  const doMesAtual = /^(\S+) \(mês atual\)$/.exec(esperado);
  if (doMesAtual) return `Uma data do mês ${doMesAtual[1]} (o mês atual).`;
  return esperado;
};

/**
 * Texto de cada campo com erro, por frente.
 * @type {Readonly<Record<string, (c: FieldCheck) => CampoComErro>>}
 */
const CAMPO_POR_FRENTE = Object.freeze({
  Tomador: (c) => ({ campo: c.label, naNota: c.found || NAO_APARECE, correto: c.expected }),
  'Competência': (c) => ({
    campo: 'Competência', naNota: c.found || NAO_APARECE, correto: competenciaCorreta(c.expected),
  }),
  Impostos: (c) => ({
    campo: c.label,
    naNota: c.found || NAO_APARECE,
    correto: c.expected,
  }),
  // O erro é sempre o oposto do exigido: retido fora de BH ou não retido em BH.
  ISS: (c) => (c.found === 'Retido' ? {
    campo: 'ISS',
    naNota: 'ISS retido',
    correto: `ISS não retido. O ISS só deve ser retido para CNPJ de endereço registrado em ${ISS_RETENTION_CITY.display}.`,
  } : {
    campo: 'ISS',
    naNota: c.found === 'Não retido' ? 'ISS não retido' : (c.found || NAO_APARECE),
    correto: `ISS retido. O ISS sempre deve ser retido para CNPJ de endereço registrado em ${ISS_RETENTION_CITY.display}.`,
  }),
  Valor: (c) => ({
    campo: 'Valor do serviço', naNota: c.found || NAO_APARECE, correto: `${c.expected} (valor final do seu ciclo)`,
  }),
});

/** Nota sem tomador identificado (não há verificação de campo com erro). */
const TOMADOR_SEM_IDENTIFICACAO = Object.freeze({
  campo: 'Tomador',
  naNota: 'A nota não mostra para quem o serviço foi feito',
  correto: `${TOMADOR_DISPLAY.razaoSocial} · CNPJ ${TOMADOR_DISPLAY.cnpj}`,
});

/**
 * Erros de uma análise com `tipo: 'erro'`, uma entrada por frente com erro (ordem fixa).
 * @param {Pick<AnaliseNf, 'frentes'|'checks'>} analise
 * @returns {ErroNf[]}
 */
const errosDaAnalise = (analise) => ORDEM_FRENTES
  .filter((frente) => analise.frentes.includes(frente))
  .map((frente) => {
    const campos = analise.checks
      .filter((c) => c.status === 'erro' && frenteDoCampo(c.field) === frente)
      .map(CAMPO_POR_FRENTE[frente]);
    if (campos.length === 0 && frente === 'Tomador') campos.push({ ...TOMADOR_SEM_IDENTIFICACAO });
    return { frente, campos };
  });

export default errosDaAnalise;
