/**
 * @file Vocabulário dos layouts de NFS-e (municipais e Padrão Nacional/DANFSe).
 *
 * Todos os termos estão no formato "limpo" produzido por `toCleanText`:
 * maiúsculas, sem acentos, pontuação convertida em espaço.
 * Ex.: "CNPJ / CPF / NIF" → "CNPJ CPF NIF"; "E-mail" → "E MAIL".
 *
 * Para suportar um layout novo, basta acrescentar termos aqui — a lógica
 * de validação não precisa mudar.
 */

/**
 * Cabeçalhos que abrem a seção do tomador.
 * Testados linha a linha; a primeira linha que casar inicia a seção.
 * @type {ReadonlyArray<RegExp>}
 */
export const SECTION_START_PATTERNS = Object.freeze([
  /^(?:DADOS\s+DO\s+|IDENTIFICACAO\s+DO\s+)?TOMADOR\b/,
  /\bTOMADOR\s+(?:ADQUIRENTE|DE\s+SERVICOS?|DO\s+SERVICOS?|DOS\s+SERVICOS)\b/,
  /\bDADOS\s+DO\s+TOMADOR\b/,
  /\bADQUIRENTE\s+DO\s+SERVICO\b/,
  /^\s*DESTINATARIO\b/,
]);

/**
 * Menções a "tomador" que NÃO são cabeçalho de seção (ex.: campos de
 * retenção de ISS). Linhas que casarem aqui são ignoradas como início.
 * @type {RegExp}
 */
export const SECTION_START_EXCLUSIONS = /\b(?:RETID[OA]S?|RETENCAO|RESPONSAVEL|PELO\s+TOMADOR|AO\s+TOMADOR)\b/;

/**
 * Cabeçalhos que encerram a seção do tomador (início da próxima seção).
 * @type {ReadonlyArray<RegExp>}
 */
export const SECTION_END_PATTERNS = Object.freeze([
  /^\s*INTERMEDIARIO\b/,
  /\bINTERMEDIARIO\s+(?:DO|DE)\s+SERVICOS?\b/,
  /^\s*DISCRIMINACAO\b/,
  /^\s*DESCRICAO\s+D[OEA]S?\s+SERVICOS?\b/,
  /^\s*SERVICOS?\s+PRESTADOS?\b/,
  /^\s*DADOS\s+DO\s+SERVICO\b/,
  /^\s*DETALHAMENTO\b/,
  /^\s*CODIGO\s+DE\s+TRIBUTACAO\b/,
  /^\s*TRIBUTACAO\b/,
  /^\s*ATIVIDADE\b/,
  /^\s*VALOR(?:ES)?\s+(?:DO|DOS|TOTAL)\b/,
  /^\s*INFORMACOES\s+(?:COMPLEMENTARES|ADICIONAIS)\b/,
  /^\s*OUTRAS\s+INFORMACOES\b/,
  /^\s*CONSTRUCAO\s+CIVIL\b/,
]);

/**
 * Teto de linhas da seção quando nenhum cabeçalho de fim é encontrado
 * (evita "vazar" para o restante do documento).
 * @type {number}
 */
export const SECTION_MAX_LINES = 22;

/**
 * Rótulos de campo por chave lógica. Ordenados do mais específico para o
 * mais genérico; a extração de valor tenta os mais longos primeiro.
 * @type {Readonly<Record<string, ReadonlyArray<string>>>}
 */
export const FIELD_LABELS = Object.freeze({
  razaoSocial: Object.freeze([
    'NOME RAZAO SOCIAL', 'NOME NOME EMPRESARIAL', 'RAZAO SOCIAL NOME',
    'RAZAO SOCIAL', 'NOME EMPRESARIAL', 'NOME DO TOMADOR', 'NOME',
  ]),
  documento: Object.freeze([
    'CNPJ CPF NIF', 'CPF CNPJ NIF', 'CPF CNPJ', 'CNPJ CPF', 'CNPJ', 'CPF', 'NIF',
  ]),
  municipio: Object.freeze([
    'MUNICIPIO SIGLA UF', 'MUNICIPIO UF', 'MUNICIPIO', 'CIDADE UF', 'CIDADE',
  ]),
  endereco: Object.freeze([
    'ENDERECO E CEP', 'ENDERECO', 'LOGRADOURO',
  ]),
  numero: Object.freeze(['NUMERO', 'NRO', 'NUM']),
  bairro: Object.freeze(['BAIRRO DISTRITO', 'BAIRRO']),
  complemento: Object.freeze(['COMPLEMENTO', 'COMPL']),
  uf: Object.freeze(['SIGLA UF', 'UF', 'ESTADO']),
  cep: Object.freeze(['CEP', 'CODIGO POSTAL']),
});

/**
 * Rótulos usados apenas como delimitadores ao extrair valores
 * (campos que não validamos, mas que podem aparecer na mesma linha).
 * @type {ReadonlyArray<string>}
 */
export const AUXILIARY_LABELS = Object.freeze([
  'TELEFONE', 'FONE', 'E MAIL', 'EMAIL', 'INSCRICAO MUNICIPAL', 'INSCRICAO ESTADUAL',
  'PAIS', 'CODIGO DO MUNICIPIO', 'NOME FANTASIA',
]);

/**
 * Prefixos que podem anteceder o número logo após o logradouro.
 * @type {ReadonlySet<string>}
 */
export const NUMBER_PREFIXES = Object.freeze(new Set(['N', 'NO', 'NUM', 'NRO', 'NUMERO']));

/**
 * Siglas válidas de UF.
 * @type {ReadonlySet<string>}
 */
export const BRAZILIAN_UFS = Object.freeze(new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]));

/**
 * Abreviações expandidas antes da comparação de endereço.
 * @type {ReadonlyArray<[RegExp, string]>}
 */
export const ADDRESS_ABBREVIATIONS = Object.freeze([
  [/\bSTA\b/g, 'SANTA'],
  [/\bS\s+RITA\b/g, 'SANTA RITA'],
  [/\bDUR\b/g, 'DURAO'],
]);

/**
 * Indicadores de nota emitida sem tomador. Só são considerados quando a seção
 * também não contém nenhum CPF/CNPJ (ver validator.js), para não confundir
 * com campos isolados do tipo "Inscrição Municipal: não identificado".
 * @type {RegExp}
 */
export const TOMADOR_NOT_IDENTIFIED = /\bNAO\s+IDENTIFICADO\b|\bCONSUMIDOR\s+FINAL\b/;

/**
 * @typedef {Object} DateLabelTerms
 * @property {RegExp} keywords                         Palavras-chave de rótulo de data
 *                                                     (flag `g`: usar só com `matchAll`).
 * @property {Readonly<Record<string, number>>} competencia  Palavras-chave de competência e
 *                                                     seu peso (maior = mais específica).
 *                                                     As demais palavras-chave indicam emissão.
 * @property {RegExp} combined        Rótulo único "Competência/Emissão" (Prefeitura de BH): lido só como
 *                                    competência; a emissão vem de "Data de Geração da NFS-e".
 * @property {RegExp} otherDocument   Emissão de outro documento (DPS/RPS), não da NFS-e.
 *                                    Testado no texto logo APÓS a palavra-chave.
 * @property {RegExp} notADate        "Local/Município de emissão" — não é data.
 *                                    Testado no texto logo ANTES da palavra-chave.
 * @property {RegExp} nfseHint        "... emissão da NFS-e/nota": rótulo mais específico (peso 2).
 *                                    Testado no texto logo APÓS a palavra-chave.
 */

/**
 * Vocabulário dos rótulos de data (competência × emissão da NFS-e).
 * Cobre, entre outros: "Competência da NFS-e", "Competência", "Data de
 * competência", "Data do fato gerador", "Data e Hora da emissão da NFS-e",
 * "Emissão da NFS-e", "Data de emissão", "Emitida em", "Data de Geração da NFS-e".
 * Cada ocorrência de palavra-chave conta como um rótulo de data.
 * @type {Readonly<DateLabelTerms>}
 */
export const DATE_LABEL_TERMS = Object.freeze({
  keywords: /\b(?:COMPETENCIA|FATO GERADOR|EMISSAO|EMITIDA EM|GERACAO(?= DA NFS))\b/g,
  combined: /\bCOMPETENCIA\s*\/\s*EMISSAO\b/g,
  competencia: Object.freeze({ COMPETENCIA: 2, 'FATO GERADOR': 1 }),
  otherDocument: /^\s*(?:(?:DA|DO|DE)\s+)?(?:DPS|RPS)\b/,
  notADate: /\b(?:LOCAL|MUNICIPIO|CIDADE)\s+(?:(?:DA|DE)\s+)?$/,
  nfseHint: /^\s*(?:(?:DA|DO|DE)\s+)?(?:NFS|NOTA)\b/,
});

/**
 * @typedef {Object} ValueLabelSpec
 * @property {ReadonlyArray<string>} labels  Rótulos em maiúsculas sem acento, por
 *                                           prioridade. A pontuação entre as palavras é
 *                                           flexível: "VALOR DA OPERACAO SERVICO" casa
 *                                           "Valor da Operação / Serviço".
 * @property {RegExp|null} exclude           Colunas que casarem aqui são ignoradas
 *                                           (testado no texto da coluna em maiúsculas sem acento).
 */

/**
 * Colunas que citam um tributo mas não são o valor retido dele
 * (apuração própria, "PIS Próprio", tipo, alíquota, base, descrição combinada "PIS/COFINS/CSLL").
 * @type {RegExp}
 */
const NOT_A_RETAINED_TAX = /APURACAO|\bPROPRI[OA]\b|DEBITO|\bTIPO\b|ALIQ|\bBASE\b|\bPIS\b.*\bCOFINS\b|\bCOFINS\b.*\bCSLL\b/;

/**
 * Rótulos dos valores usados nas regras de impostos e ISS.
 * Para um layout novo, acrescente o rótulo na lista do campo.
 * @type {Readonly<Record<string, Readonly<ValueLabelSpec>>>}
 */
export const VALUE_LABELS = Object.freeze({
  valorServico: Object.freeze({
    labels: Object.freeze([
      'VALOR DO SERVICO', 'VALOR DOS SERVICOS', 'VALOR DA OPERACAO SERVICO', 'VALOR DA OPERACAO',
      'VALOR BRUTO', 'VALOR TOTAL DO SERVICO', 'VALOR TOTAL DOS SERVICOS', 'VALOR TOTAL DA NOTA',
      'VALOR TOTAL DA NFS E', 'VALOR TOTAL DA NFSE', 'VALOR DA NOTA', 'VL TOTAL DOS SERVICOS',
    ]),
    exclude: /LIQUIDO|APROXIMADO|\bIBS\b|\bCBS\b|DEDUC|DESCONTO/,
  }),
  pis: Object.freeze({ labels: Object.freeze(['PIS PASEP', 'PIS']), exclude: NOT_A_RETAINED_TAX }),
  cofins: Object.freeze({ labels: Object.freeze(['COFINS']), exclude: NOT_A_RETAINED_TAX }),
  csll: Object.freeze({ labels: Object.freeze(['CSLL']), exclude: NOT_A_RETAINED_TAX }),
  irrf: Object.freeze({
    labels: Object.freeze(['IRRF', 'IMPOSTO DE RENDA', 'IR RETIDO', 'IR']),
    exclude: NOT_A_RETAINED_TAX,
  }),
  contribuicoesSociais: Object.freeze({
    labels: Object.freeze(['CONTRIBUICOES SOCIAIS RETIDAS', 'PIS COFINS CSLL RETIDO']),
    exclude: /DESCRICAO/,
  }),
  totalRetencoes: Object.freeze({
    labels: Object.freeze(['RETENCOES FEDERAIS', 'TRIBUTOS FEDERAIS RETIDOS']),
    exclude: /\bISS|APROXIMAD/,
  }),
  issRetido: Object.freeze({
    labels: Object.freeze([
      'RETENCAO DO ISSQN', 'RETENCAO DO ISS', 'ISSQN A RETER', 'ISS A RETER',
      'ISSQN RETIDO', 'ISS RETIDO',
    ]),
    exclude: /TOTAL|\bBASE\b/,
  }),
  simplesNacional: Object.freeze({
    labels: Object.freeze(['SIMPLES NACIONAL']),
    exclude: /REGIME DE APURACAO/,
  }),
  descricaoContribSociais: Object.freeze({
    labels: Object.freeze(['DESCRICAO CONTRIB SOCIAIS RETIDAS', 'DESCRICAO CONTRIBUICOES SOCIAIS RETIDAS']),
    exclude: null,
  }),
});

/**
 * Frases livres (texto limpo do documento) usadas quando o campo rotulado
 * não é encontrado.
 * @type {Readonly<{issRetido: RegExp, simplesOptante: RegExp, simplesNaoOptante: RegExp}>}
 */
export const FREE_TEXT_TERMS = Object.freeze({
  issRetido: /\bISS(?:QN)?\b.{0,60}?(?<!\bNAO )\bFOI RETIDO\b|(?<!\bNAO )\bISS(?:QN)? RETIDO (?:NA FONTE|PELO TOMADOR)\b(?!(?: \|)? NAO\b)/,
  simplesOptante: /(?<!\bNAO )\bOPTANTE (?:DO|PELO) SIMPLES NACIONAL\b/,
  simplesNaoOptante: /\bNAO OPTANTE (?:DO|PELO) SIMPLES NACIONAL\b/,
});

/**
 * Cabeçalhos que abrem a seção do PRESTADOR (texto limpo), do mais específico
 * para o mais genérico: vence o primeiro padrão que casar com alguma linha.
 * (No DANFSe, "Emitente da NFS-e: Prestador" aparece antes de "PRESTADOR / FORNECEDOR".)
 * @type {ReadonlyArray<RegExp>}
 */
export const PRESTADOR_START_PATTERNS = Object.freeze([
  /\bPRESTADOR\s+FORNECEDOR\b/,
  /\bPRESTADOR\s+(?:DE|DO|DOS)\s+SERVICOS?\b/,
  /\b(?:DADOS|IDENTIFICACAO)\s+DO\s+PRESTADOR\b/,
  /^\s*PRESTADOR\b/,
]);

/**
 * Menções ao prestador que não são cabeçalho de seção.
 * @type {RegExp}
 */
export const PRESTADOR_START_EXCLUSIONS = /\b(?:PELO|AO)\s+PRESTADOR\b|RESPONSAVEL/;
