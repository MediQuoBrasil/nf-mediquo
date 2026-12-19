/**
 * @file Tema claro/escuro (mesmo comportamento do ui.js de referência:
 * escuro por padrão, preferência salva no navegador).
 */

/** @typedef {'dark'|'light'} Theme */

const STORAGE_KEY = 'theme';

/**
 * Lê a preferência salva com segurança (storage pode estar bloqueado).
 * @returns {Theme}
 */
const readSavedTheme = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch (_error) {
    // Storage indisponível (modo privado/bloqueado): usa o padrão.
    return 'dark';
  }
};

/**
 * Aplica o tema e alterna os ícones.
 * @param {Theme} theme
 * @param {{moon: Element|null, sun: Element|null}} icons
 * @returns {void}
 */
const applyTheme = (theme, icons) => {
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch (_error) {
    // Preferência apenas não persiste; tema já aplicado.
  }
  // SVGElement não tem a propriedade `hidden`; o atributo precisa ser alternado.
  icons.moon?.toggleAttribute('hidden', theme !== 'dark');
  icons.sun?.toggleAttribute('hidden', theme !== 'light');
};

/**
 * Inicializa o tema e o botão de alternância.
 * @param {HTMLButtonElement} toggle
 * @param {{moon: Element|null, sun: Element|null}} icons
 * @returns {void}
 */
const initTheme = (toggle, icons) => {
  applyTheme(readSavedTheme(), icons);
  toggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark', icons);
  });
};

export default initTheme;
