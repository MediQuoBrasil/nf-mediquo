/**
 * @file Apresentação: peças pequenas usadas por mais de uma cena.
 */

import { createEl } from '../ui/dom.js';

/**
 * Botões de escolha única (visual de abas do portal).
 * @template {string} T
 * @param {HTMLElement} container
 * @param {ReadonlyArray<{id: T, rotulo: string}>} opcoes
 * @param {(id: T) => void} aoMudar Chamado também na montagem, com a primeira opção.
 * @returns {{escolher: (id: T) => void}}
 */
export const criarEscolha = (container, opcoes, aoMudar) => {
  const botoes = opcoes.map(({ id, rotulo }) => {
    const botao = createEl('button', { className: 'tab-btn', text: rotulo, attrs: { type: 'button' } });
    botao.addEventListener('click', () => escolher(id));
    return botao;
  });
  /** @param {T} id */
  function escolher(id) {
    botoes.forEach((b, i) => {
      const ativo = opcoes[i].id === id;
      b.classList.toggle('active', ativo);
      b.setAttribute('aria-pressed', String(ativo));
    });
    aoMudar(id);
  }
  container.replaceChildren(...botoes);
  escolher(opcoes[0].id);
  return Object.freeze({ escolher });
};

/**
 * Troca a janela de arquivos do sistema por uma ação da apresentação.
 * @param {(input: HTMLInputElement) => boolean} atende Devolve true quando tratou o clique.
 * @returns {void}
 */
export const interceptarArquivo = (atende) => {
  document.addEventListener('click', (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file') return;
    if (atende(input)) e.preventDefault();
  }, true);
};

/** Nome de cada canal do servidor simulado, para quem não é da área técnica. */
const CANAIS = Object.freeze({
  Log: 'Histórico', Drive: 'Google Drive', Planilha: 'Controle', WhatsApp: 'WhatsApp', 'E-mail': 'E-mail',
});

/**
 * Lista "o que o sistema fez sozinho", ligada ao servidor simulado da demonstração.
 * @param {HTMLElement} lista
 * @param {string} vazio Texto enquanto nada aconteceu.
 * @returns {import('../demo/bastidores.js').Bastidores}
 */
export const criarRegistro = (lista, vazio) => {
  const limpar = () => { lista.replaceChildren(createEl('li', { className: 'registro-vazio', text: vazio })); };
  limpar();
  return Object.freeze({
    limpar,
    registrar: (canal, texto) => {
      const nome = CANAIS[canal];
      if (!nome) return;
      lista.querySelector('.registro-vazio')?.remove();
      lista.append(createEl('li', {
        children: [createEl('strong', { text: nome }), createEl('span', { text: texto })],
      }));
    },
  });
};
