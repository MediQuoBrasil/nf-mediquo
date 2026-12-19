/**
 * @file Escolha da área na gestão. Só organiza a tela: toda ação da gestão
 * manda a área e o servidor confere se ela está entre as permitidas da sessão.
 */

import { byId, createEl } from '../ui/dom.js';

/**
 * @typedef {Object} AreaPicker
 * @property {(areas: string[]) => void} montar
 * @property {() => string} areaAtual '' até escolher.
 * @property {(tratador: (area: string) => void) => void} aoMudar
 */

/**
 * Liga `#areasGestao` e `#areaSelecionada`.
 * @returns {AreaPicker}
 */
const criarAreaPicker = () => {
  const lista = byId('areasGestao');
  const selecionada = byId('areaSelecionada');
  let atual = '';
  /** @type {(area: string) => void} */
  let tratador = () => {};

  const marcar = (area) => {
    atual = area;
    [...lista.children].forEach((b) => b.classList.toggle('active', b.getAttribute('data-area') === area));
    selecionada.textContent = area ? `Área selecionada: ${area}` : 'Escolha uma área.';
    tratador(area);
  };

  return Object.freeze({
    montar: (areas) => {
      lista.replaceChildren(...areas.map((area) => {
        const botao = createEl('button', { className: 'tab-btn', text: area, attrs: { type: 'button', 'data-area': area } });
        botao.addEventListener('click', () => marcar(area));
        return botao;
      }));
      marcar(areas.length === 1 ? areas[0] : '');
    },
    areaAtual: () => atual,
    aoMudar: (novo) => { tratador = novo; },
  });
};

export default criarAreaPicker;
