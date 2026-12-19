/**
 * @file Helpers de DOM seguros: todo texto entra via `textContent`, nunca via
 * `innerHTML`. Nomes de arquivo e trechos de PDF são dados não confiáveis.
 */

/**
 * @typedef {Object} ElementOptions
 * @property {string} [className]
 * @property {string} [text]                       Inserido com textContent.
 * @property {Record<string, string>} [attrs]      Atributos (valores convertidos em string).
 * @property {ReadonlyArray<Node|null|undefined>} [children]
 */

/**
 * Busca um elemento obrigatório por id.
 * @template {HTMLElement} T
 * @param {string} id
 * @returns {T}
 * @throws {Error} Quando o elemento não existe (erro de montagem da página).
 */
export const byId = (id) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemento #${id} não encontrado`);
  return /** @type {T} */ (element);
};

/**
 * Cria um elemento com classe, texto, atributos e filhos.
 * @param {string} tag
 * @param {ElementOptions} [options]
 * @returns {HTMLElement}
 */
export const createEl = (tag, options = {}) => {
  const element = document.createElement(tag);
  if (options.className) element.className = options.className;
  if (options.text !== undefined) element.textContent = options.text;
  Object.entries(options.attrs ?? {})
    .forEach(([name, value]) => element.setAttribute(name, String(value)));
  (options.children ?? []).forEach((child) => { if (child) element.appendChild(child); });
  return element;
};

/** @type {string} */
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Ícones estáticos (paths fixos definidos no código — nunca dados externos).
 * @type {Readonly<Record<string, ReadonlyArray<[string, Record<string, string>]>>>}
 */
const ICONS = Object.freeze({
  check: [['polyline', { points: '20 6 9 17 4 12' }]],
  x: [['line', {
    x1: '18', y1: '6', x2: '6', y2: '18',
  }], ['line', {
    x1: '6', y1: '6', x2: '18', y2: '18',
  }]],
  alert: [['circle', { cx: '12', cy: '12', r: '10' }], ['line', {
    x1: '12', y1: '8', x2: '12', y2: '12',
  }], ['line', {
    x1: '12', y1: '16', x2: '12.01', y2: '16',
  }]],
  minus: [['line', {
    x1: '5', y1: '12', x2: '19', y2: '12',
  }]],
  file: [['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }], ['polyline', { points: '14 2 14 8 20 8' }]],
  chevron: [['polyline', { points: '6 9 12 15 18 9' }]],
});

/**
 * Cria um ícone SVG (estilo stroke, igual ao padrão do ui.js de referência).
 * @param {keyof typeof ICONS} name
 * @param {number} [size]
 * @returns {SVGSVGElement}
 */
export const createIcon = (name, size = 16) => {
  const svg = /** @type {SVGSVGElement} */ (document.createElementNS(SVG_NS, 'svg'));
  [['width', String(size)], ['height', String(size)], ['viewBox', '0 0 24 24'], ['fill', 'none'],
    ['stroke', 'currentColor'], ['stroke-width', '2'], ['stroke-linecap', 'round'],
    ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]
    .forEach(([attr, value]) => svg.setAttribute(attr, value));
  (ICONS[name] ?? []).forEach(([tag, attrs]) => {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([attr, value]) => node.setAttribute(attr, value));
    svg.appendChild(node);
  });
  return svg;
};
