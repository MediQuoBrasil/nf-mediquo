/**
 * @file Termos de cancelamento e de NFS-e (texto limpo: maiúsculas, sem acento), no padrão de layout-terms.js.
 */

/** Cancelamento (D6): basta aparecer em qualquer texto do PDF, inclusive girado. */
export const CANCEL_TERMS = /CANCELAD[AO]/;

/** Indícios de que o documento é uma NFS-e / DANFSe. */
export const NFSE_TERMS = new RegExp([
  '\\bNFS\\s?-?\\s?E\\b', '\\bDANFS\\s?-?\\s?E\\b', 'NOTA FISCAL (?:ELETRONICA )?DE SERVICOS?',
  'NOTA FISCAL DE PRESTACAO DE SERVICOS?', 'NOTA FISCAL ELETRONICA DE SERVICO',
].join('|'));

/** Seções que toda NFS-e tem. */
export const NFSE_SECTION_TERMS = /\bTOMADOR\b|\bPRESTADOR\b/;

/** Rótulos do número da nota (para o nome do arquivo). */
export const NUMERO_NF_LABELS = Object.freeze({
  labels: Object.freeze([
    'NUMERO DA NFS E', 'NUMERO DA NFSE', 'NUMERO DA NOTA FISCAL', 'NUMERO DA NOTA', 'N DA NFS E', 'NFS E N',
    'NUMERO NFS E', 'NUMERO DA NFS', 'NOTA FISCAL N', 'NFS E', 'NUMERO',
  ]),
  exclude: /DPS|RPS|INSCRICAO|PROCESSO|ENDERECO|TELEFONE|VERIFICACAO|CONTRIBUINTE|LOTE/,
});
