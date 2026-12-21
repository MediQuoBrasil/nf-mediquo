/**
 * @file Metadados da NF para o registro e o nome do arquivo (spec §10):
 * número, chave de acesso, CNPJ e razão social do prestador, valor, competência e emissão.
 */

import { FIELD_LABELS } from '../config/layout-terms.js';
import { NUMERO_NF_LABELS } from '../config/cancel-terms.js';
import { onlyDigits, toCleanText } from '../core/text-utils.js';
import { findDateFields } from './date-fields.js';
import { findLabeledValue } from './labeled-values.js';
import { extractPrestadorSection } from './prestador-section.js';
import { extractLabelValue } from './tomador-section.js';
import { lerValorServico } from './valor-check.js';

/**
 * @typedef {Object} MetadadosNf
 * @property {string} numero
 * @property {string} chave
 * @property {string} cnpj
 * @property {string} razao
 * @property {number} valorCentavos
 * @property {string} competencia
 * @property {string} emissao
 */

/**
 * @param {string} texto
 * @returns {string|null}
 */
const parseNumero = (texto) => {
  const m = /^\s*[:#]?\s*(?:N[ºO°.]?\s*)?(\d{1,15})\s*$/i.exec(texto);
  return m ? m[1].replace(/^0+(?=\d)/, '') : null;
};

/** CNPJ com ou sem pontuação, isolado de outros dígitos (ex.: os 50 da chave de acesso). */
const CNPJ_PATTERN = /(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?!\d)/;

/** Código IBGE de Uberaba: começo da chave de acesso das notas de lá. */
const IBGE_UBERABA = '3170107';

/**
 * Número da NFS-e pela chave de acesso nacional (50 dígitos: município nas posições 1 a 7, CNPJ do
 * prestador nas 10 a 23 e número nas 24 a 36). Para layouts em que o número é uma imagem.
 * Uberaba (regra da MediQuo): só a linha "Nota:", que são os 6 primeiros dígitos (ex.: "202600").
 * Ela se repete entre notas do mesmo ano: o que distingue uma nota da outra é a chave de acesso.
 * @param {string} chave
 * @param {string} cnpj  Do prestador; precisa ser o mesmo da chave.
 * @returns {string} "" se a chave não for nacional ou não for deste prestador.
 */
const numeroDaChave = (chave, cnpj) => {
  if (chave.length !== 50 || chave.slice(9, 23) !== cnpj) return '';
  if (chave.startsWith(IBGE_UBERABA)) return chave.slice(23, 29);
  return chave.slice(23, 36).replace(/^0+(?=\d)/, '');
};

/** Linha de endereço: o "Número" dela é o do imóvel, não o da nota. */
const ADDRESS_LINE = /\b(?:ENDERECO|LOGRADOURO)\b/;

/** Rótulo da razão social no fim da coluna, com o valor na coluna ao lado (Santos). */
const RAZAO_AO_LADO = /(?:^|\| )(?:NOME RAZAO SOCIAL|RAZAO SOCIAL NOME|RAZAO SOCIAL) \| ([^|]+)/;

/** Marca do layout da Prefeitura de BH, que traz o nome do prestador sem rótulo. */
const PRESTADOR_SEM_ROTULO = /^DATA DE GERACAO DA NFS E$/;

/**
 * Razão social do prestador: pelo rótulo; na coluna ao lado dele (Santos); ou, no layout da
 * Prefeitura de BH (sem rótulo), a primeira coluna da linha seguinte a "Data de Geração da NFS-e".
 * @param {ReadonlyArray<string>} cleanLines  Linhas limpas da seção do prestador.
 * @returns {string} "" se não localizada.
 */
const lerRazaoPrestador = (cleanLines) => {
  const rotulada = extractLabelValue(cleanLines, FIELD_LABELS.razaoSocial).replace(/\|/g, ' ').trim();
  if (rotulada) return rotulada;
  const aoLado = cleanLines.map((line) => RAZAO_AO_LADO.exec(line)?.[1].trim()).find(Boolean);
  if (aoLado) return aoLado;
  const marca = cleanLines.findIndex((line) => PRESTADOR_SEM_ROTULO.test(line));
  const nome = marca === -1 ? '' : (cleanLines[marca + 1] ?? '').split('|')[0].trim();
  return /[A-Z]/.test(nome) ? nome : '';
};

/**
 * @param {{lines: string[], rows: import('../core/text-layout.js').TextRow[]}} doc
 * @returns {MetadadosNf}
 */
const extrairMetadados = (doc) => {
  const linhasSemEndereco = doc.rows.filter((row) => !ADDRESS_LINE.test(toCleanText(row.text)));
  const numero = findLabeledValue(linhasSemEndereco, NUMERO_NF_LABELS, parseNumero)?.value ?? '';
  const chave = doc.lines.map((l) => onlyDigits(l)).find((d) => d.length === 50 || d.length === 44) ?? '';
  const secao = extractPrestadorSection(doc.lines);
  const cnpjMatch = secao ? CNPJ_PATTERN.exec(secao.raw) : null;
  const cnpj = cnpjMatch ? onlyDigits(cnpjMatch[0]) : '';
  const razao = secao ? lerRazaoPrestador(secao.cleanLines) : '';
  const datas = findDateFields(doc.lines);
  return {
    numero: numero || numeroDaChave(chave, cnpj),
    chave,
    cnpj,
    razao,
    valorCentavos: lerValorServico(doc.rows) ?? 0,
    competencia: datas.competencia?.display ?? '',
    emissao: datas.emissao?.display ?? '',
  };
};

export default extrairMetadados;
