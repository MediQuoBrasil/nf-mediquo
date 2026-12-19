/**
 * @file Dados oficiais do tomador (MediQuo) usados como referência na validação.
 *
 * Fonte única de verdade: qualquer mudança cadastral (endereço, CNPJ etc.)
 * deve ser feita SOMENTE aqui. Os valores de comparação estão normalizados
 * (maiúsculas, sem acentos, sem pontuação) para casar com o texto extraído.
 */

/**
 * @typedef {Object} ExpectedTomador
 * @property {string} razaoSocial       Razão social completa normalizada.
 * @property {string} razaoSocialCore   Núcleo obrigatório da razão social (sem "LTDA").
 * @property {string} cnpj              CNPJ somente com dígitos.
 * @property {string} municipio         Nome do município normalizado.
 * @property {string} municipioIbge     Código IBGE do município (aceito como equivalente).
 * @property {string} uf                Sigla da UF.
 * @property {string} logradouro        Logradouro normalizado, sem tipo ("RUA").
 * @property {string} numero            Número do endereço.
 * @property {string[]} bairros         Grafias aceitas para o bairro.
 * @property {string} complemento       Trecho obrigatório do complemento.
 * @property {string} cep               CEP somente com dígitos.
 */

/**
 * @typedef {Object} TomadorDisplay
 * @property {string} razaoSocial
 * @property {string} cnpj
 * @property {string} endereco
 * @property {string} numero
 * @property {string} complemento
 * @property {string} bairro
 * @property {string} municipio
 * @property {string} uf
 * @property {string} cep
 */

/** @type {Readonly<ExpectedTomador>} */
export const EXPECTED_TOMADOR = Object.freeze({
  razaoSocial: 'MEDIQUO SAUDE CONECTADA LTDA',
  razaoSocialCore: 'MEDIQUO SAUDE CONECTADA',
  cnpj: '38545772000181',
  municipio: 'BELO HORIZONTE',
  municipioIbge: '3106200',
  uf: 'MG',
  logradouro: 'SANTA RITA DURAO',
  numero: '20',
  bairros: Object.freeze(['FUNCIONARIOS', 'FUNCIONARIO']),
  complemento: '801',
  cep: '30140110',
});

/**
 * Valores exibidos ao usuário (com acentos e máscara) — usados no cartão de
 * referência, na coluna "Esperado" e na exportação.
 * @type {Readonly<TomadorDisplay>}
 */
export const TOMADOR_DISPLAY = Object.freeze({
  razaoSocial: 'MEDIQUO SAUDE CONECTADA LTDA',
  cnpj: '38.545.772/0001-81',
  endereco: 'Rua Santa Rita Durão',
  numero: '20',
  complemento: 'Sala 801',
  bairro: 'Funcionários',
  municipio: 'Belo Horizonte',
  uf: 'MG',
  cep: '30140-110',
});
