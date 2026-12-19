/**
 * @file Depois do login do profissional: escolha da área (se tiver mais de uma)
 * e "Quem está acessando?" (Profissional / Contabilidade).
 */

import { byId, createEl } from '../ui/dom.js';

/** @type {ReadonlyArray<string>} */
const OPCOES_QUEM = Object.freeze(['Profissional', 'Contabilidade']);

/**
 * @typedef {Object} EscolhaQuem
 * @property {string} area
 * @property {string} quem
 */

/**
 * @typedef {Object} QuemView
 * @property {(tratador: (escolha: EscolhaQuem) => Promise<void>) => void} aoEscolher
 * @property {(areas: string[]) => void} abrir
 * @property {() => void} fechar
 * @property {(ocupado: boolean) => void} ocupado
 */

/**
 * Liga a tela `#telaQuem` (`#areasQuem`, `#blocoArea`, `#opcoesQuem`).
 * @returns {QuemView}
 */
const criarQuemView = () => {
  const tela = byId('telaQuem');
  const blocoArea = byId('blocoArea');
  const areasEl = byId('areasQuem');
  const opcoesEl = byId('opcoesQuem');
  let areaEscolhida = '';
  /** @type {(escolha: EscolhaQuem) => Promise<void>} */
  let tratador = async () => {};

  const marcarArea = (area) => {
    areaEscolhida = area;
    [...areasEl.children].forEach((b) => b.classList.toggle('active', b.getAttribute('data-area') === area));
  };

  const montarAreas = (areas) => {
    areasEl.replaceChildren(...areas.map((area) => {
      const botao = createEl('button', { className: 'tab-btn', text: area, attrs: { type: 'button', 'data-area': area } });
      botao.addEventListener('click', () => marcarArea(area));
      return botao;
    }));
    blocoArea.hidden = areas.length < 2;
    marcarArea(areas.length === 1 ? areas[0] : '');
  };

  const botoesQuem = OPCOES_QUEM.map((quem) => {
    const botao = /** @type {HTMLButtonElement} */ (createEl('button', {
      className: 'btn btn-primary btn-block', text: quem, attrs: { type: 'button' },
    }));
    botao.addEventListener('click', async () => {
      if (areaEscolhida === '') {
        areasEl.classList.add('field-error-state');
        return;
      }
      areasEl.classList.remove('field-error-state');
      await tratador({ area: areaEscolhida, quem });
    });
    return botao;
  });
  opcoesEl.replaceChildren(...botoesQuem);

  return Object.freeze({
    aoEscolher: (novo) => { tratador = novo; },
    abrir: (areas) => {
      montarAreas(areas);
      tela.hidden = false;
    },
    fechar: () => { tela.hidden = true; },
    ocupado: (estado) => botoesQuem.forEach((b) => b.toggleAttribute('disabled', estado)),
  });
};

export default criarQuemView;
