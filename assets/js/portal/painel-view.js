/**
 * @file Painel do profissional (provisório: identifica a sessão).
 * O conteúdo por situação (valores, upload da NF, trava) chega no incremento 3.
 */

import { byId } from '../ui/dom.js';

/**
 * @typedef {Object} SessaoPublica
 * @property {'prof'|'gestao'} tipo
 * @property {string} nome
 * @property {string[]} areas
 * @property {boolean} admin
 * @property {string} etapa
 * @property {string} area
 * @property {string} quem
 */

/**
 * @typedef {Object} PainelView
 * @property {(tratador: () => Promise<void>) => void} aoSair
 * @property {(sessao: SessaoPublica) => void} abrir
 * @property {() => void} fechar
 */

/**
 * Liga `#telaPainel` (`#painelNome`, `#painelDetalhe`, `#btnSair`).
 * @returns {PainelView}
 */
const criarPainelView = () => {
  const tela = byId('telaPainel');
  const nome = byId('painelNome');
  const detalhe = byId('painelDetalhe');
  /** @type {() => Promise<void>} */
  let tratador = async () => {};
  byId('btnSair').addEventListener('click', () => { tratador(); });

  return Object.freeze({
    aoSair: (novo) => { tratador = novo; },
    abrir: (sessao) => {
      nome.textContent = `Olá, ${sessao.nome}`;
      detalhe.textContent = `${sessao.area} · acesso como ${sessao.quem}`;
      tela.hidden = false;
    },
    fechar: () => { tela.hidden = true; },
  });
};

export default criarPainelView;
