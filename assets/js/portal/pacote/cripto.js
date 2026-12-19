/**
 * @file Abre o registro do pacote com a credencial (WebCrypto; espelho de apps-script/14_Pacote.gs).
 *
 * PBKDF2-SHA-256(`{CPF}|{nascimento}|{código}`, sal, iterações) = 32 bytes:
 * 16 primeiros = identificador do registro; 16 últimos = chave AES-128-GCM.
 * A chave derivada pode ficar no sessionStorage (aba atual) para reabrir o painel ao recarregar.
 */

/**
 * @typedef {Object} RegistroCifrado
 * @property {string} k   Identificador (32 hex).
 * @property {string} iv  Base64.
 * @property {string} c   Base64 (cifrado ‖ tag).
 */

/**
 * @typedef {Object} Derivacao
 * @property {string} k      Identificador (hex).
 * @property {string} chave  Chave AES (hex).
 */

/**
 * @param {string} b64
 * @returns {Uint8Array}
 */
const deBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
const paraHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * @param {string} hex
 * @returns {Uint8Array}
 */
const deHex = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));

/**
 * Credencial canônica a partir dos dois campos do login (só dígitos, formato já conferido).
 * @param {string} campo1 CPF + código.
 * @param {string} campo2 Nascimento + código.
 * @returns {string} '' quando os códigos dos dois campos diferem.
 */
export const credencialCanonica = (campo1, campo2) => {
  const codigo = campo1.slice(11);
  if (codigo !== campo2.slice(8)) return '';
  return `${campo1.slice(0, 11)}|${campo2.slice(0, 8)}|${codigo}`;
};

/**
 * Deriva identificador e chave.
 * @param {string} credencial
 * @param {string} salB64
 * @param {number} iteracoes
 * @returns {Promise<Derivacao>}
 */
export const derivar = async (credencial, salB64, iteracoes) => {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(credencial), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: deBase64(salB64), iterations: iteracoes,
  }, base, 256));
  return { k: paraHex(bits.slice(0, 16)), chave: paraHex(bits.slice(16)) };
};

/**
 * Decifra um registro.
 * @template T
 * @param {RegistroCifrado} registro
 * @param {string} chaveHex
 * @returns {Promise<T|null>} null quando a chave não confere (tag inválida).
 */
export const decifrar = async (registro, chaveHex) => {
  try {
    const chave = await crypto.subtle.importKey('raw', deHex(chaveHex), 'AES-GCM', false, ['decrypt']);
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deBase64(registro.iv) }, chave, deBase64(registro.c));
    return JSON.parse(new TextDecoder().decode(claro));
  } catch (_erro) {
    return null;
  }
};
