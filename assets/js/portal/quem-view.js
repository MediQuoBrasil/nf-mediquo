/**
 * @file Depois do login do profissional: "Quem está acessando?" (Profissional / Contabilidade).
 */

import { byId, createEl } from '../ui/dom.js';

/** @type {ReadonlyArray<string>} */
const OPCOES_QUEM = Object.freeze(['Profissional', 'Contabilidade']);

/**
 * @typedef {Object} QuemView
 * @property {(tratador: (quem: string) => Promise<void>) => void} aoEscolher
 * @property {() => void} abrir
 * @property {() => void} fechar
 * @property {(ocupado: boolean) => void} ocupado
 */

/**
 * Liga a tela `#telaQuem` (`#opcoesQuem`).
 * @returns {QuemView}
 */
const criarQuemView = () => {
  const tela = byId('telaQuem');
  const opcoesEl = byId('opcoesQuem');
  /** @type {(quem: string) => Promise<void>} */
  let tratador = async () => {};

  const botoesQuem = OPCOES_QUEM.map((quem) => {
    const botao = /** @type {HTMLButtonElement} */ (createEl('button', {
      className: 'btn btn-primary btn-block', text: quem, attrs: { type: 'button' },
    }));
    botao.addEventListener('click', () => tratador(quem));
    return botao;
  });
  opcoesEl.replaceChildren(...botoesQuem);

  return Object.freeze({
    aoEscolher: (novo) => { tratador = novo; },
    abrir: () => { tela.hidden = false; },
    fechar: () => { tela.hidden = true; },
    ocupado: (estado) => botoesQuem.forEach((b) => b.toggleAttribute('disabled', estado)),
  });
};

export default criarQuemView;
