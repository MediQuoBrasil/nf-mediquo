/**
 * @file Resumo do lote: contadores por categoria (que também filtram a
 * lista), barra de progresso e alerta de notas com erro.
 */

import { categoryOf } from '../app/store.js';

/** @typedef {import('../app/store.js').FileEntry} FileEntry */
/** @typedef {import('../app/store.js').Category} Category */

/**
 * @typedef {Object} SummaryElements
 * @property {HTMLElement} tabs          Contêiner com botões [data-filter].
 * @property {HTMLElement} progressBar   Elemento <progress> ou div com largura.
 * @property {HTMLElement} progressText
 * @property {HTMLElement} alertBanner
 * @property {HTMLElement} alertText
 */

/**
 * @typedef {Object} BatchCounts
 * @property {number} total
 * @property {number} done
 * @property {number} erro
 * @property {number} revisar
 * @property {number} semErro
 * @property {number} falha
 */

/**
 * Conta entradas por categoria.
 * @param {ReadonlyArray<FileEntry>} entries
 * @returns {BatchCounts}
 */
export const countEntries = (entries) => entries.reduce((acc, entry) => {
  const category = categoryOf(entry);
  return {
    total: acc.total + 1,
    done: acc.done + (category ? 1 : 0),
    erro: acc.erro + (category === 'erro' ? 1 : 0),
    revisar: acc.revisar + (category === 'revisar' ? 1 : 0),
    semErro: acc.semErro + (category === 'sem-erro' ? 1 : 0),
    falha: acc.falha + (category === 'falha' ? 1 : 0),
  };
}, {
  total: 0, done: 0, erro: 0, revisar: 0, semErro: 0, falha: 0,
});

/**
 * Pluraliza "nota".
 * @param {number} count
 * @returns {string}
 */
const notas = (count) => `${count} nota${count === 1 ? '' : 's'}`;

/**
 * Cria a visão de resumo.
 * @param {SummaryElements} elements
 * @param {(category: Category) => void} onFilter
 * @returns {{render: (entries: ReadonlyArray<FileEntry>) => void}}
 */
const createSummaryView = (elements, onFilter) => {
  const {
    tabs, progressBar, progressText, alertBanner, alertText,
  } = elements;

  tabs.addEventListener('click', (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest('[data-filter]');
    if (!(button instanceof HTMLElement)) return;
    tabs.querySelectorAll('[data-filter]').forEach((tab) => {
      const isActive = tab === button;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-pressed', String(isActive));
    });
    onFilter(/** @type {Category} */ (button.dataset.filter ?? 'todos'));
  });

  return {
    render: (entries) => {
      const counts = countEntries(entries);
      /** @type {Record<string, number>} */
      const byFilter = {
        todos: counts.total, erro: counts.erro, revisar: counts.revisar, 'sem-erro': counts.semErro, falha: counts.falha,
      };
      tabs.querySelectorAll('[data-filter]').forEach((tab) => {
        const countEl = tab.querySelector('.tab-count');
        if (countEl) countEl.textContent = String(byFilter[/** @type {HTMLElement} */ (tab).dataset.filter ?? 'todos'] ?? 0);
      });

      const ratio = counts.total === 0 ? 0 : counts.done / counts.total;
      progressBar.style.width = `${Math.round(ratio * 100)}%`;
      progressText.textContent = counts.done === counts.total
        ? `${notas(counts.total)} analisada${counts.total === 1 ? '' : 's'}`
        : `Analisando ${counts.done + 1} de ${counts.total}…`;

      alertBanner.hidden = counts.erro === 0;
      alertText.textContent = counts.erro === 0 ? ''
        : `${notas(counts.erro)} com erro (tomador, competência, impostos ou ISS). Corrija e reemita antes de enviar.`;
    },
  };
};

export default createSummaryView;
