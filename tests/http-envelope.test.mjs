/**
 * @file Contrato BFF ↔ Apps Script: o envelope assinado pelo BFF (server/gas-client.js)
 * passa na conferência do 03_Http.gs, e qualquer adulteração é recusada.
 */

import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { montarEnvelope } from '../server/gas-client.js';
import { carregarGs } from './helpers/gas-vm.mjs';

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres';
const CID = '0f8fad5b-d9cb-469f-a165-70867728950e';

/** Bytes com sinal (−128..127), como os do Apps Script. */
const comSinal = (buffer) => (
  Array.from(new Int8Array(buffer.buffer, buffer.byteOffset, buffer.length))
);

const Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' },
  Charset: { UTF_8: 'utf8' },
  computeDigest: (alg, valor) => comSinal(createHash(alg).update(valor, 'utf8').digest()),
  computeHmacSha256Signature: (valor, chave) => comSinal(createHmac('sha256', chave).update(valor, 'utf8').digest()),
};

/** CacheService em memória (sem TTL: suficiente para replay dentro do teste). */
const criarCacheService = () => {
  const mapa = new Map();
  const cache = {
    get: (k) => (mapa.has(k) ? mapa.get(k) : null),
    put: (k, v) => { mapa.set(k, v); },
    remove: (k) => { mapa.delete(k); },
  };
  return { getScriptCache: () => cache };
};

const carregar = (segredo = SEGREDO) => carregarGs(
  ['01_Cache.gs', '02_Lock.gs', '03_Http.gs', '04_Erros.gs', '20_Cronograma.gs', '71_LogTecnico.gs'],
  {
    Utilities,
    CacheService: criarCacheService(),
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => segredo }) },
  },
);

const requisicao = (envelope) => ({ postData: { contents: JSON.stringify(envelope) } });
const novoEnvelope = (extra = {}) => ({
  ...montarEnvelope({
    acao: 'sistema.ping', dados: { a: 'ação ç' }, cid: CID, ts: Date.now(), segredo: SEGREDO,
  }),
  ...extra,
});

describe('03_Http — conferência do envelope', () => {
  it('aceita o envelope do BFF e responde o ping com hora de São Paulo', () => {
    const { obter } = carregar();
    const r = obter('tratarRequisicao')(requisicao(novoEnvelope()));
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.codigo, 'OK');
    assert.equal(r.dados.pong, true);
    assert.equal(r.dados.fuso, 'America/Sao_Paulo');
    assert.match(r.dados.horaServidor, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  });

  it('recusa replay do mesmo nonce', () => {
    const { obter } = carregar();
    const tratar = obter('tratarRequisicao');
    const envelope = novoEnvelope();
    assert.equal(tratar(requisicao(envelope)).ok, true);
    const replay = tratar(requisicao(envelope));
    assert.equal(replay.codigo, 'NAO_AUTORIZADO');
  });

  it('recusa payload adulterado, ação trocada e assinatura de outro segredo', () => {
    const { obter } = carregar();
    const tratar = obter('tratarRequisicao');
    const base = novoEnvelope();
    assert.equal(tratar(requisicao({ ...base, payload: '{"a":"x"}' })).codigo, 'NAO_AUTORIZADO');
    assert.equal(tratar(requisicao({ ...base, acao: 'sistema.outra' })).codigo, 'NAO_AUTORIZADO');
    const outro = montarEnvelope({
      acao: 'sistema.ping', dados: {}, cid: CID, ts: Date.now(), segredo: `${SEGREDO}-outro`,
    });
    assert.equal(tratar(requisicao(outro)).codigo, 'NAO_AUTORIZADO');
  });

  it('recusa ts fora de ±120 s', () => {
    const { obter } = carregar();
    const velho = montarEnvelope({
      acao: 'sistema.ping', dados: {}, cid: CID, ts: Date.now() - 121000, segredo: SEGREDO,
    });
    assert.equal(obter('tratarRequisicao')(requisicao(velho)).codigo, 'NAO_AUTORIZADO');
  });

  it('ação não registrada (assinada corretamente) → ACAO_DESCONHECIDA', () => {
    const { obter } = carregar();
    const env = montarEnvelope({
      acao: 'sistema.inexistente', dados: {}, cid: CID, ts: Date.now(), segredo: SEGREDO,
    });
    assert.equal(obter('tratarRequisicao')(requisicao(env)).codigo, 'ACAO_DESCONHECIDA');
  });

  it('corpo inválido → REQUISICAO_INVALIDA, sem detalhe interno na mensagem', () => {
    const { obter } = carregar();
    const tratar = obter('tratarRequisicao');
    const vazio = tratar({});
    assert.equal(vazio.codigo, 'REQUISICAO_INVALIDA');
    assert.equal(vazio.mensagem, 'Requisição inválida.');
    assert.equal(tratar({ postData: { contents: 'não-json' } }).codigo, 'REQUISICAO_INVALIDA');
    assert.equal(tratar(requisicao({ ...novoEnvelope(), cid: 'x' })).codigo, 'REQUISICAO_INVALIDA');
    assert.equal(tratar(requisicao({ ...novoEnvelope(), acao: 'constructor' })).codigo, 'REQUISICAO_INVALIDA');
  });

  it('segredo ausente → CONFIG_INVALIDA com mensagem genérica', () => {
    const { obter } = carregar(null);
    const r = obter('tratarRequisicao')(requisicao(novoEnvelope()));
    assert.equal(r.codigo, 'CONFIG_INVALIDA');
    assert.equal(r.mensagem, 'Sistema temporariamente indisponível.');
  });
});
