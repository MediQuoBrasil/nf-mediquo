/**
 * @file Renderização da lista de notas analisadas (um cartão por arquivo).
 * Atualização incremental por id: apenas o cartão alterado é redesenhado.
 */

import { categoryOf } from '../app/store.js';
import { createEl, createIcon } from './dom.js';

/** @typedef {import('../app/store.js').FileEntry} FileEntry */
/** @typedef {import('../app/store.js').Category} Category */
/** @typedef {import('../validation/field-checks.js').FieldCheck} FieldCheck */

/** @type {Readonly<Record<string, {text: string, className: string}>>} */
const BADGES = Object.freeze({
  fila: { text: 'Na fila', className: 'badge-fila' },
  processando: { text: 'Analisando', className: 'badge-processando' },
  falha: { text: 'Falha', className: 'badge-falha' },
  erro: { text: 'Erro', className: 'badge-erro' },
  revisar: { text: 'Revisar', className: 'badge-revisar' },
  'sem-erro': { text: 'Sem erro', className: 'badge-ok' },
});

/** @type {Readonly<Record<string, {icon: 'check'|'x'|'alert'|'minus', text: string}>>} */
const CHECK_STATUS = Object.freeze({
  ok: { icon: 'check', text: 'Correto' },
  erro: { icon: 'x', text: 'Divergente' },
  alerta: { icon: 'alert', text: 'Revisar' },
  ausente: { icon: 'minus', text: 'Não informado' },
});

/** @type {Readonly<Record<string, string>>} */
const METHOD_LABELS = Object.freeze({ texto: 'PDF digital', ocr: 'OCR', misto: 'Texto + OCR' });

/**
 * Chave do badge para a entrada.
 * @param {FileEntry} entry
 * @returns {string}
 */
const badgeKey = (entry) => categoryOf(entry) ?? entry.phase;

/**
 * Linha de detalhe de um campo.
 * @param {FieldCheck} check
 * @returns {HTMLElement}
 */
const renderCheckRow = (check) => {
  const status = CHECK_STATUS[check.status];
  const icon = createEl('span', {
    className: 'check-icon',
    attrs: { title: status.text },
    children: [createIcon(status.icon, 15)],
  });
  const srOnly = createEl('span', { className: 'sr-only', text: `${status.text}: ` });
  return createEl('div', {
    className: `check-row check-${check.status}`,
    attrs: { role: 'row' },
    children: [
      createEl('div', { className: 'check-field', attrs: { role: 'cell' }, children: [icon, srOnly, document.createTextNode(check.label)] }),
      createEl('div', { className: 'check-expected', text: check.expected, attrs: { role: 'cell', 'data-label': 'Esperado' } }),
      createEl('div', { className: 'check-found', text: check.found || '—', attrs: { role: 'cell', 'data-label': 'Encontrado' } }),
      check.note ? createEl('div', { className: 'check-note', text: check.note, attrs: { role: 'cell' } }) : null,
    ],
  });
};

/**
 * Painel de detalhes (tabela de campos).
 * @param {FieldCheck[]} checks
 * @returns {HTMLElement}
 */
const renderDetails = (checks) => {
  const header = createEl('div', {
    className: 'check-row check-header',
    attrs: { role: 'row' },
    children: ['Campo', 'Esperado', 'Encontrado na nota']
      .map((text) => createEl('div', { text, attrs: { role: 'columnheader' } })),
  });
  return createEl('div', {
    className: 'nf-details',
    attrs: { role: 'table', 'aria-label': 'Verificação dos campos da nota' },
    children: [header, ...checks.map(renderCheckRow)],
  });
};

/**
 * Preenche o conteúdo de um cartão.
 * @param {HTMLElement} card
 * @param {FileEntry} entry
 * @param {boolean} expanded
 * @returns {void}
 */
const fillCard = (card, entry, expanded) => {
  const key = badgeKey(entry);
  const badge = BADGES[key] ?? BADGES.fila;
  // eslint-disable-next-line no-param-reassign -- o cartão é o alvo da renderização.
  card.className = `nf-card nf-card-${key}`;

  const meta = [entry.method ? METHOD_LABELS[entry.method] : '', `${(entry.file.size / 1024).toFixed(0)} KB`]
    .filter(Boolean).join(' · ');

  const head = createEl('div', {
    className: 'nf-card-head',
    children: [
      createEl('div', {
        className: 'nf-file',
        children: [
          createEl('span', { className: 'nf-file-icon', children: [createIcon('file', 18)] }),
          createEl('div', {
            className: 'nf-file-text',
            children: [
              createEl('div', { className: 'nf-file-name', text: entry.name, attrs: { title: entry.name } }),
              createEl('div', { className: 'nf-file-meta', text: meta }),
            ],
          }),
        ],
      }),
      createEl('span', { className: `nf-badge ${badge.className}`, text: badge.text }),
    ],
  });

  /** @type {string} */
  let summaryText = entry.progressLabel;
  if (entry.phase === 'falha') summaryText = entry.errorMessage;
  if (entry.phase === 'concluido' && entry.result) summaryText = entry.result.summary;

  const summary = createEl('p', {
    className: 'nf-summary',
    children: [
      entry.phase === 'processando' ? createEl('span', { className: 'spinner spinner-inline', attrs: { 'aria-hidden': 'true' } }) : null,
      document.createTextNode(summaryText),
    ],
  });

  const checks = entry.result?.checks ?? [];
  /** @type {HTMLElement|null} */
  let toggle = null;
  /** @type {HTMLElement|null} */
  let details = null;
  if (checks.length > 0) {
    const detailsId = `${entry.id}-details`;
    toggle = createEl('button', {
      className: 'nf-toggle',
      attrs: { type: 'button', 'aria-expanded': String(expanded), 'aria-controls': detailsId },
      children: [document.createTextNode(expanded ? 'Ocultar detalhes' : 'Ver detalhes'), createIcon('chevron', 14)],
    });
    details = renderDetails(checks);
    details.id = detailsId;
    details.hidden = !expanded;
  }

  card.replaceChildren(...[head, summary, toggle, details].filter(Boolean));
};

/**
 * @typedef {Object} ResultsView
 * @property {(entry: FileEntry) => void} render  Cria ou atualiza o cartão da entrada.
 * @property {(category: Category) => void} setFilter
 * @property {() => void} clear
 */

/**
 * Cria a visão de resultados sobre um contêiner.
 * @param {HTMLElement} container
 * @returns {ResultsView}
 */
const createResultsView = (container) => {
  /** @type {Map<string, {card: HTMLElement, entry: FileEntry, expanded: boolean}>} */
  const cards = new Map();
  /** @type {Category} */
  let filter = 'todos';

  /**
   * @param {HTMLElement} card
   * @param {FileEntry} entry
   * @returns {void}
   */
  const applyVisibility = (card, entry) => {
    const category = categoryOf(entry);
    // eslint-disable-next-line no-param-reassign
    card.hidden = filter !== 'todos' && category !== filter;
  };

  container.addEventListener('click', (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest('.nf-toggle');
    const card = button?.closest('.nf-card');
    const item = card ? cards.get(/** @type {HTMLElement} */ (card).dataset.id ?? '') : undefined;
    if (!item) return;
    item.expanded = !item.expanded;
    fillCard(item.card, item.entry, item.expanded);
  });

  return {
    render: (entry) => {
      const existing = cards.get(entry.id);
      if (existing) {
        // Expande automaticamente na primeira vez que a nota termina com erro.
        const justFinishedWithError = existing.entry.phase !== 'concluido'
          && entry.phase === 'concluido' && entry.result?.verdict === 'erro';
        existing.entry = entry;
        existing.expanded = existing.expanded || justFinishedWithError;
        fillCard(existing.card, entry, existing.expanded);
        applyVisibility(existing.card, entry);
        return;
      }
      const card = createEl('article', { attrs: { 'data-id': entry.id } });
      cards.set(entry.id, { card, entry, expanded: false });
      fillCard(card, entry, false);
      applyVisibility(card, entry);
      container.appendChild(card);
    },
    setFilter: (category) => {
      filter = category;
      cards.forEach(({ card, entry }) => applyVisibility(card, entry));
    },
    clear: () => {
      cards.clear();
      container.replaceChildren();
    },
  };
};

export default createResultsView;
