/**
 * @file Ponto de entrada: monta a interface e conecta upload → fila → resultados.
 */

import createProcessor from './app/processor.js';
import { createStore } from './app/store.js';
import { LIMITS } from './config/app.js';
import { precheckFile } from './core/file-guard.js';
import { createLogger } from './core/logger.js';
import { downloadCsv } from './export/csv-export.js';
import { byId } from './ui/dom.js';
import initDropzone from './ui/dropzone.js';
import renderReferenceCard from './ui/reference-card.js';
import createResultsView from './ui/results-view.js';
import createSummaryView, { countEntries } from './ui/summary-view.js';
import initTheme from './ui/theme.js';
import showToast from './ui/toast.js';

const log = createLogger('main');

/**
 * Filtra os arquivos aceitos e informa os recusados.
 * @param {File[]} files
 * @param {ReturnType<typeof createStore>} store
 * @returns {File[]}
 */
const acceptFiles = (files, store) => {
  const capacity = LIMITS.maxFiles - store.all().length;
  /** @type {File[]} */
  const accepted = [];
  let rejected = 0;
  let duplicated = 0;

  files.forEach((file) => {
    const isDuplicate = store.has(file)
      || accepted.some((other) => other.name === file.name && other.size === file.size);
    if (isDuplicate) {
      duplicated += 1;
    } else if (precheckFile(file) || accepted.length >= capacity) {
      rejected += 1;
    } else {
      accepted.push(file);
    }
  });

  if (rejected > 0) {
    showToast(`${rejected} arquivo(s) ignorado(s): apenas PDF de até ${LIMITS.maxFileBytes / 1024 / 1024} MB, no máximo ${LIMITS.maxFiles} por lote.`, 'error');
  } else if (duplicated > 0) {
    showToast(`${duplicated} arquivo(s) já estava(m) na lista.`);
  }
  log.info('arquivos recebidos', {
    received: files.length, accepted: accepted.length, rejected, duplicated,
  });
  return accepted;
};

/**
 * Inicializa a aplicação.
 * @returns {void}
 */
const init = () => {
  byId('yearFooter').textContent = String(new Date().getFullYear());
  initTheme(byId('themeToggle'), { moon: document.getElementById('iconMoon'), sun: document.getElementById('iconSun') });
  renderReferenceCard(byId('referenceRows'));

  const store = createStore();
  const resultsSection = byId('resultsSection');
  const exportButton = /** @type {HTMLButtonElement} */ (byId('btnExport'));
  const clearButton = /** @type {HTMLButtonElement} */ (byId('btnClear'));
  const resultsView = createResultsView(byId('resultsList'));
  const summaryView = createSummaryView({
    tabs: byId('filterTabs'),
    progressBar: byId('progressBar'),
    progressText: byId('progressText'),
    alertBanner: byId('alertBanner'),
    alertText: byId('alertText'),
  }, (category) => resultsView.setFilter(category));

  const processor = createProcessor(store, {
    onBatchDone: () => {
      const counts = countEntries(store.all());
      exportButton.disabled = counts.total === 0;
      clearButton.disabled = false;
      if (counts.erro > 0) {
        showToast(`Atenção: ${counts.erro} nota(s) com erro.`, 'error', 7000);
      } else if (counts.revisar > 0 || counts.falha > 0) {
        showToast('Análise concluída. Há notas para revisar.', 'info');
      } else if (counts.total > 0) {
        showToast('Análise concluída: nenhuma divergência encontrada.', 'success');
      }
    },
  });

  store.subscribe((entries, changed) => {
    if (changed) resultsView.render(changed);
    summaryView.render(entries);
    resultsSection.hidden = entries.length === 0;
  });

  initDropzone({
    zone: byId('dropzone'),
    input: /** @type {HTMLInputElement} */ (byId('fileInput')),
    onFiles: (files) => {
      const accepted = acceptFiles(files, store);
      if (accepted.length === 0) return;
      store.add(accepted);
      exportButton.disabled = true;
      clearButton.disabled = true;
      processor.run().catch((error) => {
        // processEntry já trata falhas por arquivo; isto cobre falhas da própria fila.
        log.error('falha inesperada na fila', error);
        showToast('Ocorreu uma falha inesperada. Recarregue a página e tente novamente.', 'error');
      });
    },
  });

  exportButton.addEventListener('click', () => downloadCsv(store.all()));
  clearButton.addEventListener('click', () => {
    if (processor.isRunning()) return;
    store.clear();
    resultsView.clear();
    exportButton.disabled = true;
  });

  log.info('aplicação iniciada');
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
