/**
 * @file Regras tributárias verificadas nas notas (fonte: planilha
 * "Cálculo_Impostos.xlsx" da MediQuo).
 *
 *  - Retenções federais sobre o valor do serviço: PIS 0,65% · COFINS 3% ·
 *    CSLL 1% · IRRF 1,5% · total 6,15%.
 *    Ex.: NF de R$ 1.000,00 → PIS 6,50 · COFINS 30,00 · CSLL 10,00 ·
 *    IRRF 15,00 · total 61,50 · líquido 938,50.
 *  - ISS: retenção obrigatória quando o PRESTADOR é de Belo Horizonte/MG e
 *    proibida quando é de qualquer outro município.
 *
 * Alíquotas em pontos-base (1% = 100) para o cálculo ser feito em centavos
 * inteiros, sem erro de ponto flutuante.
 */

/**
 * @typedef {Object} RetentionRate
 * @property {string} field         Chave lógica (usada no resultado).
 * @property {string} label         Nome exibido.
 * @property {number} basisPoints   Alíquota em pontos-base (0,65% = 65).
 */

/** @type {Readonly<RetentionRate>} */
export const PIS = Object.freeze({ field: 'pis', label: 'PIS', basisPoints: 65 });
/** @type {Readonly<RetentionRate>} */
export const COFINS = Object.freeze({ field: 'cofins', label: 'COFINS', basisPoints: 300 });
/** @type {Readonly<RetentionRate>} */
export const CSLL = Object.freeze({ field: 'csll', label: 'CSLL', basisPoints: 100 });
/** @type {Readonly<RetentionRate>} */
export const IRRF = Object.freeze({ field: 'irrf', label: 'IRRF', basisPoints: 150 });

/**
 * PIS + COFINS + CSLL somados (4,65%) — formato do DANFSe Nacional
 * ("Contribuições Sociais - Retidas").
 * @type {Readonly<RetentionRate>}
 */
export const CONTRIBUICOES_SOCIAIS = Object.freeze({
  field: 'contribuicoesSociais', label: 'Contribuições sociais retidas', basisPoints: 465,
});

/** Total das retenções federais (6,15%). @type {Readonly<RetentionRate>} */
export const TOTAL_RETENCOES = Object.freeze({
  field: 'retencoesFederais', label: 'Retenções federais', basisPoints: 615,
});

/**
 * Código do campo "Descrição Contrib. Sociais - Retidas" (DANFSe Nacional)
 * que aprova a nota na análise de impostos: "0 - PIS/COFINS/CSLL Não Retidos".
 * @type {string}
 */
export const CONTRIB_SOCIAIS_NAO_RETIDAS_CODE = '0';

/**
 * Diferença tolerada, em centavos, entre o valor da nota e o esperado.
 * Cobre arredondamento × truncamento do emissor (ex.: 1.234,56 × 0,65% =
 * 8,02464 → 8,02). Somas toleram 1 centavo por parcela arredondada.
 * @type {Readonly<{item: number, aggregate: number}>}
 */
export const TOLERANCE_CENTS = Object.freeze({ item: 1, aggregate: 2 });

/**
 * @typedef {Object} IssRetentionCity
 * @property {string} name     Nome no formato limpo (`toCleanText`).
 * @property {string} display
 * @property {string} ibge     Código IBGE (7 dígitos).
 */

/**
 * Único município cujo prestador tem o ISS retido pela MediQuo (nos demais, não pode reter).
 * @type {Readonly<IssRetentionCity>}
 */
export const ISS_RETENTION_CITY = Object.freeze({
  name: 'BELO HORIZONTE',
  display: 'Belo Horizonte/MG',
  ibge: '3106200',
});
