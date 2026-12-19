/**
 * @file Criptografia do pacote do navegador — funções puras (sem API do Google).
 *
 * O Apps Script não tem PBKDF2 nem AES nativos, e o navegador decifra com a WebCrypto.
 * Por isso este arquivo implementa, em JavaScript puro e compatível byte a byte com a WebCrypto:
 *   - SHA-256 e HMAC-SHA-256;
 *   - PBKDF2-HMAC-SHA-256 com saída de 32 bytes (um bloco);
 *   - AES-128-GCM (só cifrar; IV de 12 bytes; tag de 16 bytes no fim, como a WebCrypto espera).
 * A compatibilidade é conferida no teste local contra a WebCrypto do Node.
 *
 * Uso (14_Pacote.gs): da credencial sai PBKDF2(credencial, sal) = 32 bytes;
 * os 16 primeiros são o identificador público do registro e os 16 últimos, a chave AES.
 */

/**
 * @readonly
 */
const CRIPTO = Object.freeze({
  ITERACOES_PBKDF2: 10000,
  BYTES_IV: 12,
});

/** Constantes de rodada do SHA-256. */
const K_SHA256 = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Estado inicial do SHA-256. */
const H0_SHA256 = Object.freeze([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

/* ───────────────────────── Bytes e texto ───────────────────────── */

/**
 * Texto → bytes UTF-8.
 * @param {string} texto
 * @returns {Uint8Array}
 */
const utf8Bytes = (texto) => {
  const saida = [];
  for (let i = 0; i < texto.length; i += 1) {
    let cp = texto.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < texto.length) {
      const baixo = texto.charCodeAt(i + 1);
      if (baixo >= 0xdc00 && baixo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (baixo - 0xdc00);
        i += 1;
      }
    }
    if (cp < 0x80) {
      saida.push(cp);
    } else if (cp < 0x800) {
      saida.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    } else if (cp < 0x10000) {
      saida.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    } else {
      saida.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    }
  }
  return Uint8Array.from(saida);
};

/**
 * @param {Uint8Array} bytes
 * @returns {string} Hexadecimal minúsculo.
 */
const bytesParaHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * @param {string} hex
 * @returns {Uint8Array}
 * @throws {Error} Hex inválido (erro de programação).
 */
const hexParaBytes = (hex) => {
  if (!/^(?:[0-9a-f]{2})*$/.test(hex)) throw new Error('hex inválido');
  const saida = new Uint8Array(hex.length / 2);
  for (let i = 0; i < saida.length; i += 1) saida[i] = parseInt(hex.substr(i * 2, 2), 16);
  return saida;
};

const ALFABETO_B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Bytes → base64 padrão (com `=`), legível por `atob` no navegador.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
const bytesParaBase64 = (bytes) => {
  const partes = [];
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    partes.push(ALFABETO_B64[n >> 18] + ALFABETO_B64[(n >> 12) & 63] + ALFABETO_B64[(n >> 6) & 63] + ALFABETO_B64[n & 63]);
  }
  const resto = bytes.length - i;
  if (resto === 1) {
    const n = bytes[i] << 16;
    partes.push(`${ALFABETO_B64[n >> 18]}${ALFABETO_B64[(n >> 12) & 63]}==`);
  } else if (resto === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    partes.push(`${ALFABETO_B64[n >> 18]}${ALFABETO_B64[(n >> 12) & 63]}${ALFABETO_B64[(n >> 6) & 63]}=`);
  }
  return partes.join('');
};

/* ───────────────────────── SHA-256 ───────────────────────── */

/**
 * Comprime um bloco de 16 palavras sobre o estado (8 palavras), no próprio estado.
 * @param {Int32Array} estado 8 palavras (alterado).
 * @param {Int32Array} bloco  16 palavras big-endian.
 * @param {Int32Array} w      Área de trabalho de 64 palavras (reaproveitada).
 * @returns {void}
 */
const comprimirSha256 = (estado, bloco, w) => {
  for (let t = 0; t < 16; t += 1) w[t] = bloco[t];
  for (let t = 16; t < 64; t += 1) {
    const a = w[t - 15];
    const b = w[t - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
  }
  let a = estado[0];
  let b = estado[1];
  let c = estado[2];
  let d = estado[3];
  let e = estado[4];
  let f = estado[5];
  let g = estado[6];
  let h = estado[7];
  for (let t = 0; t < 64; t += 1) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + K_SHA256[t] + w[t]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }
  estado[0] = (estado[0] + a) | 0;
  estado[1] = (estado[1] + b) | 0;
  estado[2] = (estado[2] + c) | 0;
  estado[3] = (estado[3] + d) | 0;
  estado[4] = (estado[4] + e) | 0;
  estado[5] = (estado[5] + f) | 0;
  estado[6] = (estado[6] + g) | 0;
  estado[7] = (estado[7] + h) | 0;
};

/**
 * Processa mensagens completas (com padding) a partir de um estado.
 * @param {Int32Array} estado Alterado.
 * @param {Uint8Array} bytes
 * @param {number} prefixoBytes Bytes já processados antes (para o comprimento no padding).
 * @returns {void}
 */
const absorverSha256 = (estado, bytes, prefixoBytes) => {
  const total = prefixoBytes + bytes.length;
  const blocos = Math.ceil((bytes.length + 9) / 64);
  const msg = new Uint8Array(blocos * 64);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const bits = total * 8;
  const fim = msg.length;
  msg[fim - 4] = (bits >>> 24) & 255;
  msg[fim - 3] = (bits >>> 16) & 255;
  msg[fim - 2] = (bits >>> 8) & 255;
  msg[fim - 1] = bits & 255;
  msg[fim - 5] = Math.floor(total / 0x20000000) & 255;
  const bloco = new Int32Array(16);
  const w = new Int32Array(64);
  for (let b = 0; b < blocos; b += 1) {
    for (let i = 0; i < 16; i += 1) {
      const o = (b * 64) + (i * 4);
      bloco[i] = (msg[o] << 24) | (msg[o + 1] << 16) | (msg[o + 2] << 8) | msg[o + 3];
    }
    comprimirSha256(estado, bloco, w);
  }
};

/**
 * @param {Int32Array} estado
 * @returns {Uint8Array} 32 bytes.
 */
const estadoParaBytes = (estado) => {
  const saida = new Uint8Array(32);
  for (let i = 0; i < 8; i += 1) {
    saida[i * 4] = (estado[i] >>> 24) & 255;
    saida[(i * 4) + 1] = (estado[i] >>> 16) & 255;
    saida[(i * 4) + 2] = (estado[i] >>> 8) & 255;
    saida[(i * 4) + 3] = estado[i] & 255;
  }
  return saida;
};

/**
 * SHA-256 de bytes.
 * @param {Uint8Array} bytes
 * @returns {Uint8Array} 32 bytes.
 */
const sha256Bytes = (bytes) => {
  const estado = Int32Array.from(H0_SHA256);
  absorverSha256(estado, bytes, 0);
  return estadoParaBytes(estado);
};

/**
 * Estados do HMAC depois de absorver ipad e opad (reaproveitados nas iterações).
 * @param {Uint8Array} chave
 * @returns {{interno: Int32Array, externo: Int32Array}}
 */
const estadosHmac = (chave) => {
  const k = chave.length > 64 ? sha256Bytes(chave) : chave;
  const bloco = new Int32Array(16);
  const w = new Int32Array(64);
  const preparar = (xor) => {
    const pad = new Uint8Array(64);
    for (let i = 0; i < 64; i += 1) pad[i] = (i < k.length ? k[i] : 0) ^ xor;
    for (let i = 0; i < 16; i += 1) {
      bloco[i] = (pad[i * 4] << 24) | (pad[(i * 4) + 1] << 16) | (pad[(i * 4) + 2] << 8) | pad[(i * 4) + 3];
    }
    const estado = Int32Array.from(H0_SHA256);
    comprimirSha256(estado, bloco, w);
    return estado;
  };
  return { interno: preparar(0x36), externo: preparar(0x5c) };
};

/**
 * HMAC-SHA-256 de uma mensagem a partir dos estados preparados.
 * @param {{interno: Int32Array, externo: Int32Array}} estados
 * @param {Uint8Array} mensagem
 * @returns {Uint8Array}
 */
const hmacComEstados = (estados, mensagem) => {
  const interno = Int32Array.from(estados.interno);
  absorverSha256(interno, mensagem, 64);
  const externo = Int32Array.from(estados.externo);
  absorverSha256(externo, estadoParaBytes(interno), 64);
  return estadoParaBytes(externo);
};

/**
 * HMAC-SHA-256.
 * @param {Uint8Array} chave
 * @param {Uint8Array} mensagem
 * @returns {Uint8Array}
 */
const hmacSha256 = (chave, mensagem) => hmacComEstados(estadosHmac(chave), mensagem);

/**
 * PBKDF2-HMAC-SHA-256 com 32 bytes de saída (um bloco, como `deriveBits(…, 256)`).
 * As iterações trabalham direto em palavras: duas compressões por iteração.
 * @param {Uint8Array} senha
 * @param {Uint8Array} sal
 * @param {number} iteracoes
 * @returns {Uint8Array}
 */
const pbkdf2Sha256 = (senha, sal, iteracoes) => {
  const estados = estadosHmac(senha);
  const primeira = new Uint8Array(sal.length + 4);
  primeira.set(sal);
  primeira[sal.length + 3] = 1;
  const u1 = hmacComEstados(estados, primeira);

  const u = new Int32Array(8);
  const t = new Int32Array(8);
  for (let i = 0; i < 8; i += 1) {
    u[i] = (u1[i * 4] << 24) | (u1[(i * 4) + 1] << 16) | (u1[(i * 4) + 2] << 8) | u1[(i * 4) + 3];
    t[i] = u[i];
  }
  // Bloco de 32 bytes depois do pad de 64: 0x80, zeros e comprimento 96 bytes = 768 bits.
  const bloco = new Int32Array(16);
  bloco[8] = 0x80000000 | 0;
  bloco[15] = 768;
  const w = new Int32Array(64);
  const interno = new Int32Array(8);
  const externo = new Int32Array(8);
  for (let n = 1; n < iteracoes; n += 1) {
    for (let i = 0; i < 8; i += 1) {
      bloco[i] = u[i];
      interno[i] = estados.interno[i];
      externo[i] = estados.externo[i];
    }
    comprimirSha256(interno, bloco, w);
    for (let i = 0; i < 8; i += 1) bloco[i] = interno[i];
    comprimirSha256(externo, bloco, w);
    for (let i = 0; i < 8; i += 1) {
      u[i] = externo[i];
      t[i] ^= externo[i];
    }
  }
  return estadoParaBytes(t);
};

/* ───────────────────────── AES-128 ───────────────────────── */

/**
 * S-box do AES, calculada uma vez sob demanda.
 * @type {() => Uint8Array}
 */
const sboxAes = (() => {
  /** @type {Uint8Array|null} */
  let sbox = null;
  return () => {
    if (sbox !== null) return sbox;
    const s = new Uint8Array(256);
    let p = 1;
    let q = 1;
    do {
      p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
      q ^= q << 1;
      q ^= q << 2;
      q ^= q << 4;
      q &= 0xff;
      if (q & 0x80) q ^= 0x09;
      const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
      s[p] = (x ^ 0x63) & 0xff;
    } while (p !== 1);
    s[0] = 0x63;
    sbox = s;
    return s;
  };
})();

/**
 * Expande a chave de 16 bytes em 11 chaves de rodada (176 bytes).
 * @param {Uint8Array} chave
 * @returns {Uint8Array}
 * @throws {Error} Chave sem 16 bytes.
 */
const expandirChaveAes = (chave) => {
  if (chave.length !== 16) throw new Error('chave AES-128 precisa de 16 bytes');
  const s = sboxAes();
  const r = new Uint8Array(176);
  r.set(chave);
  let rcon = 1;
  for (let i = 16; i < 176; i += 4) {
    let t0 = r[i - 4];
    let t1 = r[i - 3];
    let t2 = r[i - 2];
    let t3 = r[i - 1];
    if (i % 16 === 0) {
      const tmp = t0;
      t0 = s[t1] ^ rcon;
      t1 = s[t2];
      t2 = s[t3];
      t3 = s[tmp];
      rcon = ((rcon << 1) ^ (rcon & 0x80 ? 0x1b : 0)) & 0xff;
    }
    r[i] = r[i - 16] ^ t0;
    r[i + 1] = r[i - 15] ^ t1;
    r[i + 2] = r[i - 14] ^ t2;
    r[i + 3] = r[i - 13] ^ t3;
  }
  return r;
};

/**
 * Multiplica por x em GF(2^8).
 * @param {number} b
 * @returns {number}
 */
const xtime = (b) => ((b << 1) ^ (b & 0x80 ? 0x1b : 0)) & 0xff;

/**
 * Cifra um bloco de 16 bytes (sobrescreve `bloco`).
 * @param {Uint8Array} chaves Saída de `expandirChaveAes`.
 * @param {Uint8Array} bloco  16 bytes.
 * @returns {void}
 */
const cifrarBlocoAes = (chaves, bloco) => {
  const s = sboxAes();
  const st = bloco;
  for (let i = 0; i < 16; i += 1) st[i] ^= chaves[i];
  const tmp = new Uint8Array(16);
  for (let rodada = 1; rodada <= 10; rodada += 1) {
    // SubBytes + ShiftRows (estado em colunas: índice = 4*coluna + linha).
    for (let c = 0; c < 4; c += 1) {
      for (let l = 0; l < 4; l += 1) tmp[(4 * c) + l] = s[st[(4 * ((c + l) % 4)) + l]];
    }
    if (rodada < 10) {
      for (let c = 0; c < 4; c += 1) {
        const a0 = tmp[4 * c];
        const a1 = tmp[(4 * c) + 1];
        const a2 = tmp[(4 * c) + 2];
        const a3 = tmp[(4 * c) + 3];
        const todos = a0 ^ a1 ^ a2 ^ a3;
        st[4 * c] = a0 ^ todos ^ xtime(a0 ^ a1);
        st[(4 * c) + 1] = a1 ^ todos ^ xtime(a1 ^ a2);
        st[(4 * c) + 2] = a2 ^ todos ^ xtime(a2 ^ a3);
        st[(4 * c) + 3] = a3 ^ todos ^ xtime(a3 ^ a0);
      }
    } else {
      st.set(tmp);
    }
    const base = rodada * 16;
    for (let i = 0; i < 16; i += 1) st[i] ^= chaves[base + i];
  }
};

/* ───────────────────────── GCM ───────────────────────── */

/**
 * Multiplicação em GF(2^128) (convenção do GCM), sobre 4 palavras de 32 bits sem sinal.
 * @param {number[]} x 4 palavras (alterado com o produto).
 * @param {number[]} h 4 palavras.
 * @returns {void}
 */
const multiplicarGf128 = (x, h) => {
  let z0 = 0;
  let z1 = 0;
  let z2 = 0;
  let z3 = 0;
  let v0 = h[0];
  let v1 = h[1];
  let v2 = h[2];
  let v3 = h[3];
  for (let i = 0; i < 128; i += 1) {
    const bit = (x[i >>> 5] >>> (31 - (i & 31))) & 1;
    if (bit) {
      z0 ^= v0;
      z1 ^= v1;
      z2 ^= v2;
      z3 ^= v3;
    }
    const lsb = v3 & 1;
    v3 = (v3 >>> 1) | ((v2 & 1) << 31);
    v2 = (v2 >>> 1) | ((v1 & 1) << 31);
    v1 = (v1 >>> 1) | ((v0 & 1) << 31);
    v0 >>>= 1;
    if (lsb) v0 ^= 0xe1000000;
  }
  x[0] = z0 >>> 0;
  x[1] = z1 >>> 0;
  x[2] = z2 >>> 0;
  x[3] = z3 >>> 0;
};

/**
 * @param {Uint8Array} b 16 bytes.
 * @param {number} o Deslocamento.
 * @returns {number[]}
 */
const palavrasDeBloco = (b, o) => [0, 1, 2, 3].map((i) => (
  ((b[o + (i * 4)] << 24) | (b[o + (i * 4) + 1] << 16) | (b[o + (i * 4) + 2] << 8) | b[o + (i * 4) + 3]) >>> 0
));

/**
 * AES-128-GCM (sem dados adicionais). Saída = cifrado ‖ tag de 16 bytes.
 * @param {Uint8Array} chave 16 bytes.
 * @param {Uint8Array} iv    12 bytes.
 * @param {Uint8Array} texto
 * @returns {Uint8Array}
 * @throws {Error} IV sem 12 bytes.
 */
const cifrarAesGcm = (chave, iv, texto) => {
  if (iv.length !== CRIPTO.BYTES_IV) throw new Error('IV do GCM precisa de 12 bytes');
  const chaves = expandirChaveAes(chave);
  const hBloco = new Uint8Array(16);
  cifrarBlocoAes(chaves, hBloco);
  const h = palavrasDeBloco(hBloco, 0);

  const contador = new Uint8Array(16);
  contador.set(iv);
  contador[15] = 1;
  const tagMascara = Uint8Array.from(contador);
  cifrarBlocoAes(chaves, tagMascara);

  const saida = new Uint8Array(texto.length + 16);
  const fluxo = new Uint8Array(16);
  const ghash = [0, 0, 0, 0];
  const bloco = new Uint8Array(16);
  for (let o = 0; o < texto.length; o += 16) {
    for (let i = 15; i >= 12; i -= 1) {
      contador[i] = (contador[i] + 1) & 0xff;
      if (contador[i] !== 0) break;
    }
    fluxo.set(contador);
    cifrarBlocoAes(chaves, fluxo);
    const n = Math.min(16, texto.length - o);
    bloco.fill(0);
    for (let i = 0; i < n; i += 1) {
      saida[o + i] = texto[o + i] ^ fluxo[i];
      bloco[i] = saida[o + i];
    }
    const p = palavrasDeBloco(bloco, 0);
    for (let i = 0; i < 4; i += 1) ghash[i] = (ghash[i] ^ p[i]) >>> 0;
    multiplicarGf128(ghash, h);
  }
  const bits = texto.length * 8;
  ghash[2] = (ghash[2] ^ Math.floor(bits / 0x100000000)) >>> 0;
  ghash[3] = (ghash[3] ^ (bits >>> 0)) >>> 0;
  multiplicarGf128(ghash, h);
  for (let i = 0; i < 16; i += 1) {
    saida[texto.length + i] = ((ghash[i >>> 2] >>> (24 - ((i & 3) * 8))) & 255) ^ tagMascara[i];
  }
  return saida;
};
