/**
 * @file Configuração pública do Portal NF (vai para o GitHub; nada aqui é segredo).
 *
 * `gasUrl`: URL /exec da implantação do Web App do Apps Script.
 * Para trocar: Implantar → Gerenciar implantações → copiar a URL do app da Web.
 * Atualizar a implantação existente (Nova versão) mantém a mesma URL.
 */

/**
 * @typedef {Object} PortalConfig
 * @property {string} gasUrl     URL do Web App (termina em /exec).
 * @property {number} timeoutMs  Tempo máximo de uma chamada ao Apps Script.
 */

/** @type {Readonly<PortalConfig>} */
// eslint-disable-next-line import/prefer-default-export -- padrão do projeto: exports nomeados.
export const PORTAL_CONFIG = Object.freeze({
  gasUrl: 'https://script.google.com/macros/s/AKfycbzDm_z0b2ULHmyoOQBgeEPPDMHI8Q6KUWM4hvNVeM9CCeZrw14z2ut_953QiG7bMfMWLQ/exec',
  timeoutMs: 25 * 1000,
});
