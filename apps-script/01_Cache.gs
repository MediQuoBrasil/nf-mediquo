/**
 * @file Acesso ao CacheService (escopo Script) com JSON e limites da plataforma.
 *
 * `null` no `get` é caminho esperado (expirou, foi removido ou nunca existiu),
 * nunca erro. Chaves, escopo e TTL de cada uso estão na spec §4.5.
 */

/**
 * Limites do CacheService.
 * @readonly
 */
const CACHE_LIMITES = Object.freeze({
  TTL_MAX_S: 21600,
  VALOR_MAX_BYTES: 100 * 1024,
  CHAVE_MAX_CHARS: 250,
});

/**
 * @param {string} chave
 * @returns {void}
 * @throws {Error} Chave vazia ou longa demais (erro de programação).
 */
const validarChaveCache = (chave) => {
  if (typeof chave !== 'string' || chave.length === 0 || chave.length > CACHE_LIMITES.CHAVE_MAX_CHARS) {
    throw new Error('Chave de cache inválida');
  }
};

/**
 * Lê um valor JSON do cache de script.
 * @template T
 * @param {string} chave
 * @returns {T|null} `null` quando ausente ou ilegível (a entrada ilegível é removida).
 */
const cacheLerJson = (chave) => {
  validarChaveCache(chave);
  const cache = CacheService.getScriptCache();
  const bruto = cache.get(chave);
  if (bruto === null) return null;
  try {
    return JSON.parse(bruto);
  } catch (erro) {
    logTecnico('warn', 'cache', 'entrada ilegível removida', { chave });
    cache.remove(chave);
    return null;
  }
};

/**
 * Grava um valor JSON no cache de script.
 * @param {string} chave
 * @param {unknown} valor        Serializável em JSON.
 * @param {number} ttlSegundos   1–21600.
 * @returns {boolean} `false` se o valor passar de 100 KB (não grava; quem chamou segue sem cache).
 */
const cacheGravarJson = (chave, valor, ttlSegundos) => {
  validarChaveCache(chave);
  if (!Number.isInteger(ttlSegundos) || ttlSegundos < 1 || ttlSegundos > CACHE_LIMITES.TTL_MAX_S) {
    throw new Error(`TTL de cache inválido: ${ttlSegundos}`);
  }
  const texto = JSON.stringify(valor);
  const bytes = Utilities.newBlob(texto).getBytes().length;
  if (bytes > CACHE_LIMITES.VALOR_MAX_BYTES) {
    logTecnico('warn', 'cache', 'valor acima de 100 KB não gravado', { chave, bytes });
    return false;
  }
  CacheService.getScriptCache().put(chave, texto, ttlSegundos);
  return true;
};

/**
 * Remove chaves do cache de script numa única chamada.
 * @param {string[]} chaves
 * @returns {void}
 */
const cacheRemover = (chaves) => {
  chaves.forEach(validarChaveCache);
  if (chaves.length > 0) CacheService.getScriptCache().removeAll(chaves);
};

/**
 * Contador por janela de tempo (limite de registros por sessão). Aproximado: leitura e escrita
 * não são atômicas, o que basta para conter abuso (o pior caso deixa passar poucos a mais).
 * Escopo Script; TTL = janela; invalidação: expira sozinho. `null` no get = janela nova.
 * @param {string} chave    Sem dado pessoal.
 * @param {number} maximo   Chamadas permitidas na janela.
 * @param {number} janelaS  Segundos (1–21600).
 * @returns {boolean} true se ainda cabe (e conta esta chamada).
 */
const consumirLimite = (chave, maximo, janelaS) => {
  const atual = Number(cacheLerJson(chave)) || 0;
  if (atual >= maximo) return false;
  cacheGravarJson(chave, atual + 1, janelaS);
  return true;
};
