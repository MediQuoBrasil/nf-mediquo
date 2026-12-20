/**
 * @file Análise da NF no navegador (D1): lê o PDF, roda as 5 frentes e classifica.
 *
 * Resultado:
 *  - `nao_nfse`  → recusa no navegador (sem envio);
 *  - `cancelada` → contém CANCELADA/CANCELADO (só serve para destravar);
 *  - `revisar`   → leitura inconclusiva: recusa sem travar e pede o PDF original.
 *                  Inclui PDF lido por imagem (OCR) com erro em alguma frente: a leitura por imagem
 *                  pode ter trocado um dígito, e quarentena obrigaria a cancelar uma nota talvez certa;
 *  - `erro`      → alguma frente com erro em PDF com texto digital: vai para a quarentena e trava;
 *  - `ok`        → as 5 frentes passaram.
 */

import readDocumentText from '../core/document-reader.js';
import detectarCancelada from './cancel-detector.js';
import ehNfse from './nfse-detector.js';
import extrairMetadados from './nf-metadata.js';
import validateDocument from './validator.js';
import { checkValor } from './valor-check.js';

/** @typedef {import('./field-checks.js').FieldCheck} FieldCheck */

/** Campo → frente (nomes do log: "Falha - Valor e Competência"). */
const FRENTE_DO_CAMPO = Object.freeze({
  competencia: 'Competência',
  pis: 'Impostos',
  cofins: 'Impostos',
  csll: 'Impostos',
  irrf: 'Impostos',
  contribuicoesSociais: 'Impostos',
  retencoesFederais: 'Impostos',
  issRetido: 'ISS',
  valor: 'Valor',
});
export const ORDEM_FRENTES = Object.freeze(['Tomador', 'Competência', 'Impostos', 'ISS', 'Valor']);

/**
 * Frente de uma verificação (campos do tomador caem em "Tomador").
 * @param {string} field
 * @returns {string}
 */
export const frenteDoCampo = (field) => FRENTE_DO_CAMPO[field] ?? 'Tomador';

/**
 * @typedef {Object} AnaliseNf
 * @property {'nao_nfse'|'cancelada'|'revisar'|'erro'|'ok'} tipo
 * @property {string[]} frentes        Com erro (ordem fixa).
 * @property {FieldCheck[]} checks
 * @property {string} resumo
 * @property {import('./nf-metadata.js').MetadadosNf|null} metadados
 */

/**
 * @param {FieldCheck[]} checks
 * @param {'erro'|'alerta'} status
 * @returns {string[]}
 */
const frentesCom = (checks, status) => {
  const achadas = new Set(checks.filter((c) => c.status === status).map((c) => frenteDoCampo(c.field)));
  return ORDEM_FRENTES.filter((f) => achadas.has(f));
};

/**
 * Lê e analisa o PDF.
 * @param {File} arquivo
 * @param {{valorEsperadoCentavos: number|null, referencia: Date, onProgress: (p: {label: string}) => void}} opcoes
 *   `valorEsperadoCentavos` null = modo "cancelada" (só detecta o cancelamento).
 * @returns {Promise<AnaliseNf>}
 * @throws {import('../core/errors.js').AppError} Falha de leitura (sistema): nada é enviado.
 */
const analisarNf = async (arquivo, opcoes) => {
  const doc = await readDocumentText(arquivo, opcoes.onProgress);
  const cancelada = detectarCancelada(doc);
  if (opcoes.valorEsperadoCentavos === null || cancelada) {
    return {
      tipo: cancelada ? 'cancelada' : 'revisar',
      frentes: [],
      checks: [],
      resumo: cancelada ? 'NF cancelada' : 'Não é uma NF cancelada',
      metadados: extrairMetadados(doc),
    };
  }
  if (!ehNfse(doc)) {
    return {
      tipo: 'nao_nfse', frentes: [], checks: [], resumo: 'O arquivo não parece uma NFS-e', metadados: null,
    };
  }
  const resultado = validateDocument(doc, opcoes.referencia);
  const valor = checkValor({ rows: doc.rows, isOcr: doc.method !== 'texto', esperadoCentavos: opcoes.valorEsperadoCentavos });
  const checks = [...resultado.checks, valor];
  const frentes = frentesCom(checks, 'erro');
  if (resultado.verdict === 'erro' && !frentes.includes('Tomador') && resultado.checks.every((c) => c.status !== 'erro')) {
    frentes.unshift('Tomador');
  }
  const metadados = extrairMetadados(doc);
  if (frentes.length > 0 && doc.method !== 'texto') {
    return {
      tipo: 'revisar',
      frentes: [],
      checks: checks.map((c) => (c.status === 'erro' ? { ...c, status: 'alerta', note: c.note || 'Leitura por imagem.' } : c)),
      resumo: `Leitura por imagem com possível erro em ${frentes.join(', ')}`,
      metadados,
    };
  }
  if (frentes.length > 0) {
    return {
      tipo: 'erro',
      frentes,
      checks,
      resumo: resultado.verdict === 'erro' ? resultado.summary : `Erro em ${frentes.join(', ')}`,
      metadados,
    };
  }
  if (resultado.verdict === 'revisar' || valor.status === 'alerta') {
    const alertas = frentesCom(checks, 'alerta');
    return {
      tipo: 'revisar',
      frentes: [],
      checks,
      resumo: resultado.verdict === 'revisar' ? resultado.summary : `Revisar ${alertas.join(', ')}`,
      metadados,
    };
  }
  return {
    tipo: 'ok', frentes: [], checks, resumo: 'Sem erro', metadados,
  };
};

export default analisarNf;
