/**
 * @file Pacote do portal no navegador: login imediato e painel sem esperar o servidor.
 *
 * Ao abrir a página: lê o pacote do IndexedDB (instantâneo) e, em paralelo, pergunta ao
 * servidor se há versão nova (`pacote.obter` com a versão local; resposta curta se for igual).
 * O login abre o registro da pessoa localmente (derivação ~10 ms). O servidor continua sendo
 * a autoridade: o login de verdade (sessão, bloqueio, log) roda em segundo plano e corrige a tela.
 *
 * Relógio: o servidor manda `agora`; a diferença para o relógio local corrige telas que dependem
 * de prazo (a decisão final é sempre do servidor, no envio).
 */

import { chamarApi } from '../api-client.js';
import { lerIdb, gravarIdb } from './idb.js';
import { decifrar, derivar } from './cripto.js';
import { createLogger } from '../../core/logger.js';

const log = createLogger('pacote');

/**
 * @typedef {Object} Pacote
 * @property {string} versao
 * @property {'prof'|'gestao'} tipo
 * @property {string} sal
 * @property {number} iteracoes
 * @property {number} deslocamentoMs  Modo teste: adianto do relógio do ciclo.
 * @property {boolean} teste
 * @property {Record<string, Record<string, unknown>>} ciclos
 * @property {import('./cripto.js').RegistroCifrado[]} registros
 */

/**
 * @typedef {Object} PacoteStore
 * @property {() => Promise<Pacote|null>} pronto          Local, ou o da rede se não houver local.
 * @property {() => Promise<Pacote|null>} sincronizado    Depois da conferência com o servidor.
 * @property {(credencial: string) => Promise<{conteudo: unknown, chave: string, k: string}|null>} abrir
 * @property {(k: string, chave: string) => Promise<unknown|null>} reabrir  Com a chave já derivada.
 * @property {() => Pacote|null} atual
 * @property {(agoraServidor: number) => void} ajustarRelogio
 * @property {() => number} agoraDoCiclo   Relógio do servidor + deslocamento do modo teste.
 * @property {(tratador: (p: Pacote) => void) => void} aoAtualizar
 */

/**
 * Cria o armazenamento de um tipo de pacote.
 * @param {'prof'|'gestao'} tipo
 * @returns {PacoteStore}
 */
const criarPacoteStore = (tipo) => {
  const chaveIdb = `pacote:${tipo}`;
  /** @type {Pacote|null} */
  let pacote = null;
  let diferencaMs = 0;
  /** @type {Array<(p: Pacote) => void>} */
  const ouvintes = [];

  const usar = (novo) => {
    pacote = novo;
    ouvintes.forEach((o) => o(novo));
  };

  const local = lerIdb(chaveIdb).then((salvo) => {
    if (salvo && !pacote) pacote = /** @type {Pacote} */ (salvo);
    return pacote;
  });

  const sincronizado = local.then(async () => {
    try {
      const resposta = await chamarApi('pacote.obter', { tipo, versao: pacote?.versao ?? '' }, { idempotente: true });
      if (!resposta.ok) return pacote;
      const { dados } = /** @type {{dados: {igual?: boolean, pacote?: string, agora: number}}} */ (resposta);
      diferencaMs = dados.agora - Date.now();
      if (dados.igual || !dados.pacote) return pacote;
      const novo = /** @type {Pacote} */ (JSON.parse(dados.pacote));
      usar(novo);
      gravarIdb(chaveIdb, novo);
      log.info('pacote atualizado', { tipo, registros: novo.registros.length });
      return novo;
    } catch (erro) {
      log.warn('pacote não sincronizado (segue com o local)', { tipo, erro: String(erro) });
      return pacote;
    }
  });

  const pronto = async () => (await local) ?? sincronizado;

  /**
   * @param {Pacote} p
   * @param {string} k
   * @param {string} chave
   * @returns {Promise<unknown|null>}
   */
  const decifrarDe = async (p, k, chave) => {
    const registro = p.registros.find((r) => r.k === k);
    return registro ? decifrar(registro, chave) : null;
  };

  return Object.freeze({
    pronto,
    sincronizado: () => sincronizado,
    atual: () => pacote,
    abrir: async (credencial) => {
      const p = await pronto();
      if (!p) return null;
      const { k, chave } = await derivar(credencial, p.sal, p.iteracoes);
      const conteudo = await decifrarDe(p, k, chave);
      return conteudo === null ? null : { conteudo, chave, k };
    },
    reabrir: async (k, chave) => {
      const p = await pronto();
      return p ? decifrarDe(p, k, chave) : null;
    },
    ajustarRelogio: (agoraServidor) => { diferencaMs = agoraServidor - Date.now(); },
    agoraDoCiclo: () => Date.now() + diferencaMs + (pacote?.deslocamentoMs ?? 0),
    aoAtualizar: (tratador) => { ouvintes.push(tratador); },
  });
};

export default criarPacoteStore;
