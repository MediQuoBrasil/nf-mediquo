/**
 * @file "É NFS-e?": termos de NFS-e/DANFSe + seção de tomador ou prestador.
 * Não é → recusa no navegador, sem quarentena (log `Recusado - arquivo não é NFS-e`).
 */

import { NFSE_SECTION_TERMS, NFSE_TERMS } from '../config/cancel-terms.js';
import { toCleanText } from '../core/text-utils.js';

/**
 * @param {{lines: string[]}} documentText
 * @returns {boolean}
 */
const ehNfse = (documentText) => {
  const texto = documentText.lines.map(toCleanText).join(' ');
  return NFSE_TERMS.test(texto) && NFSE_SECTION_TERMS.test(texto);
};

export default ehNfse;
