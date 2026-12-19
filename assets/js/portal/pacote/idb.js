/**
 * @file IndexedDB mínimo (chave → valor) para o pacote do portal.
 *
 * Assíncrono, não bloqueia a página (ao contrário do localStorage). Sem IndexedDB
 * (modo privado restrito), tudo segue funcionando só em memória: o pacote vem da rede.
 */

const BANCO = 'portal-nf';
const LOJA = 'kv';

/** @type {Promise<IDBDatabase|null>|null} */
let abertura = null;

/**
 * Abre o banco uma vez.
 * @returns {Promise<IDBDatabase|null>}
 */
const abrir = () => {
  if (abertura) return abertura;
  abertura = new Promise((resolve) => {
    try {
      const pedido = indexedDB.open(BANCO, 1);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore(LOJA);
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => resolve(null);
      pedido.onblocked = () => resolve(null);
    } catch (_erro) {
      resolve(null);
    }
  });
  return abertura;
};

/**
 * @template T
 * @param {string} chave
 * @returns {Promise<T|null>}
 */
export const lerIdb = async (chave) => {
  const db = await abrir();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const pedido = db.transaction(LOJA, 'readonly').objectStore(LOJA).get(chave);
      pedido.onsuccess = () => resolve(pedido.result ?? null);
      pedido.onerror = () => resolve(null);
    } catch (_erro) {
      resolve(null);
    }
  });
};

/**
 * @param {string} chave
 * @param {unknown} valor Clonável (structured clone).
 * @returns {Promise<void>}
 */
export const gravarIdb = async (chave, valor) => {
  const db = await abrir();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(LOJA, 'readwrite');
      tx.objectStore(LOJA).put(valor, chave);
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => resolve(undefined);
    } catch (_erro) {
      resolve(undefined);
    }
  });
};
