/**
 * @file Apresentação: barra do topo, sumário e setas do teclado (← →) entre as cenas.
 */

import { byId, createEl } from '../ui/dom.js';

/** Elementos em que as setas já têm função. */
const CAMPOS = 'input, textarea, select, [contenteditable]';

/** @returns {void} */
const criarNavegacao = () => {
  const cenas = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('[data-cena]')]);
  const sumario = /** @type {HTMLDetailsElement} */ (byId('navSumario'));
  const anterior = /** @type {HTMLButtonElement} */ (byId('navAnterior'));
  const proxima = /** @type {HTMLButtonElement} */ (byId('navProxima'));
  let atual = -1;

  const links = cenas.map((c) => {
    const link = createEl('a', { text: c.getAttribute('data-cena') ?? '', attrs: { href: `#${c.id}` } });
    link.addEventListener('click', () => { sumario.open = false; });
    return link;
  });
  byId('navLista').replaceChildren(...links.map((l) => createEl('li', { children: [l] })));

  /** Cena que ocupa o terço de cima da tela. */
  const atualizar = () => {
    const linha = window.innerHeight / 3;
    const achada = cenas.findLastIndex((c) => c.getBoundingClientRect().top <= linha);
    const fim = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const nova = fim ? cenas.length - 1 : Math.max(0, achada);
    if (nova === atual) return;
    atual = nova;
    byId('navTitulo').textContent = cenas[atual].getAttribute('data-cena');
    byId('navConta').textContent = `${atual + 1} de ${cenas.length}`;
    anterior.disabled = atual === 0;
    proxima.disabled = atual === cenas.length - 1;
    links.forEach((l, i) => l.setAttribute('aria-current', String(i === atual)));
  };

  /** @param {number} passo */
  const ir = (passo) => {
    cenas[atual + passo]?.scrollIntoView();
  };

  anterior.addEventListener('click', () => ir(-1));
  proxima.addEventListener('click', () => ir(1));
  window.addEventListener('scroll', atualizar, { passive: true });
  window.addEventListener('resize', atualizar);
  document.addEventListener('click', (e) => {
    if (sumario.open && !sumario.contains(/** @type {Node} */ (e.target))) sumario.open = false;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') sumario.open = false;
    if (e.altKey || e.ctrlKey || e.metaKey || /** @type {Element} */ (e.target).closest?.(CAMPOS)) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); ir(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); ir(-1); }
  });
  // Link direto (#simulador): a altura das cenas muda com o script e com as fontes, então a posição é refeita.
  const alvo = cenas.find((c) => `#${c.id}` === window.location.hash);
  if (alvo) {
    const reposicionar = async () => {
      await document.fonts.ready;
      requestAnimationFrame(() => alvo.scrollIntoView({ behavior: 'instant' }));
    };
    if (document.readyState === 'complete') reposicionar();
    else window.addEventListener('load', reposicionar, { once: true });
  }
  atualizar();
};

export default criarNavegacao;
