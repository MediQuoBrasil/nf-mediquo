/**
 * @file server/gas-client.js e server/env.js: assinatura, novas tentativas e respostas inválidas.
 */

import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { ErroBff } from '../server/erros.js';
import { validarEnv } from '../server/env.js';
import { assinar, chamarGas, montarEnvelope } from '../server/gas-client.js';

const ENV = validarEnv({
  GAS_URL: 'https://script.google.com/macros/s/AKfycbTESTE_123-abc/exec',
  GAS_HMAC_SECRET: 'x'.repeat(40),
});
const CID = '0f8fad5b-d9cb-469f-a165-70867728950e';

/**
 * fetch falso que devolve as respostas na ordem e guarda as requisições.
 * @param {Array<Response|Error>} respostas
 */
const fetchFalso = (respostas) => {
  const chamadas = [];
  const impl = async (url, init) => {
    chamadas.push({ url, init, envelope: JSON.parse(init.body) });
    const proxima = respostas[Math.min(chamadas.length - 1, respostas.length - 1)];
    if (proxima instanceof Error) throw proxima;
    return proxima.clone();
  };
  return { impl, chamadas };
};

const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), {
  status, headers: { 'Content-Type': 'application/json' },
});

describe('assinatura', () => {
  it('segue a fórmula ts|nonce|acao|sha256(payload)', () => {
    const campos = {
      ts: 1766786430000, nonce: 'abcdefghijklmnop', acao: 'sistema.ping', payload: '{"x":1}',
    };
    const hash = createHash('sha256').update(campos.payload).digest('hex');
    const esperado = createHmac('sha256', 'k'.repeat(32))
      .update(`${campos.ts}|${campos.nonce}|${campos.acao}|${hash}`).digest('hex');
    assert.equal(assinar(campos, 'k'.repeat(32)), esperado);
  });

  it('cada envelope tem nonce próprio no formato aceito pelo Apps Script', () => {
    const a = montarEnvelope({
      acao: 'sistema.ping', dados: {}, cid: CID, ts: 1, segredo: ENV.gasHmacSecret,
    });
    const b = montarEnvelope({
      acao: 'sistema.ping', dados: {}, cid: CID, ts: 1, segredo: ENV.gasHmacSecret,
    });
    assert.notEqual(a.nonce, b.nonce);
    assert.match(a.nonce, /^[A-Za-z0-9_-]{16,64}$/);
    assert.match(a.sig, /^[0-9a-f]{64}$/);
  });
});

describe('chamarGas', () => {
  it('devolve a resposta de negócio, inclusive ok:false', async () => {
    const { impl, chamadas } = fetchFalso([json({ ok: false, codigo: 'NAO_AUTORIZADO', mensagem: 'Requisição não autorizada.' })]);
    const r = await chamarGas('sistema.ping', {}, { cid: CID, fetchImpl: impl, env: ENV });
    assert.equal(r.ok, false);
    assert.equal(r.codigo, 'NAO_AUTORIZADO');
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].url, ENV.gasUrl);
    assert.equal(chamadas[0].envelope.cid, CID);
  });

  it('ação idempotente: 503 → nova tentativa com nonce novo', async () => {
    const { impl, chamadas } = fetchFalso([new Response('x', { status: 503 }), json({ ok: true, codigo: 'OK', dados: 1 })]);
    const r = await chamarGas('sistema.ping', {}, {
      cid: CID, fetchImpl: impl, env: ENV, idempotente: true,
    });
    assert.equal(r.ok, true);
    assert.equal(chamadas.length, 2);
    assert.notEqual(chamadas[0].envelope.nonce, chamadas[1].envelope.nonce);
  });

  it('ação não idempotente: falha de rede não repete', async () => {
    const { impl, chamadas } = fetchFalso([new TypeError('fetch failed')]);
    await assert.rejects(
      chamarGas('sistema.ping', {}, { cid: CID, fetchImpl: impl, env: ENV }),
      (e) => e instanceof ErroBff && e.codigo === 'GAS_INDISPONIVEL' && e.status === 503,
    );
    assert.equal(chamadas.length, 1);
  });

  it('4xx é permanente, mesmo em ação idempotente', async () => {
    const { impl, chamadas } = fetchFalso([new Response('x', { status: 403 })]);
    await assert.rejects(chamarGas('sistema.ping', {}, {
      cid: CID, fetchImpl: impl, env: ENV, idempotente: true,
    }), ErroBff);
    assert.equal(chamadas.length, 1);
  });

  it('HTML (login do Google) → GAS_RESPOSTA_INVALIDA', async () => {
    const { impl } = fetchFalso([new Response('<html>Sign in</html>', { status: 200 })]);
    await assert.rejects(
      chamarGas('sistema.ping', {}, { cid: CID, fetchImpl: impl, env: ENV }),
      (e) => e.codigo === 'GAS_RESPOSTA_INVALIDA' && e.mensagemUsuario === 'Sistema temporariamente indisponível.',
    );
  });

  it('nome de ação fora do padrão é recusado antes da rede', async () => {
    const { impl, chamadas } = fetchFalso([json({ ok: true, codigo: 'OK' })]);
    await assert.rejects(chamarGas('../x', {}, { cid: CID, fetchImpl: impl, env: ENV }), ErroBff);
    assert.equal(chamadas.length, 0);
  });
});

describe('validarEnv', () => {
  const valido = { GAS_URL: 'https://script.google.com/macros/s/abc_DEF-1/exec', GAS_HMAC_SECRET: 'y'.repeat(32) };
  [
    ['URL ausente', { GAS_URL: undefined }],
    ['outro host (SSRF)', { GAS_URL: 'https://evil.example/macros/s/abc/exec' }],
    ['http', { GAS_URL: 'http://script.google.com/macros/s/abc/exec' }],
    ['caminho de editor', { GAS_URL: 'https://script.google.com/macros/s/abc/dev' }],
    ['query string', { GAS_URL: 'https://script.google.com/macros/s/abc/exec?x=1' }],
    ['segredo curto', { GAS_HMAC_SECRET: 'curto' }],
  ].forEach(([nome, troca]) => {
    it(`recusa ${nome}`, () => {
      assert.throws(() => validarEnv({ ...valido, ...troca }), (e) => e.codigo === 'CONFIG_INVALIDA');
    });
  });
});
