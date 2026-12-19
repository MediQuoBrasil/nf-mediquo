/**
 * @file Estado da sessão: lista de arquivos e seus resultados.
 * Mantido apenas em memória (os PDFs nunca saem do navegador e nada persiste).
 */

/** @typedef {import('../validation/validator.js').ValidationResult} ValidationResult */
/** @typedef {import('../core/document-reader.js').ReadMethod} ReadMethod */

/** @typedef {'fila'|'processando'|'concluido'|'falha'} Phase */
/** @typedef {'todos'|'erro'|'revisar'|'sem-erro'|'falha'} Category */

/**
 * @typedef {Object} FileEntry
 * @property {string} id
 * @property {File} file
 * @property {string} name
 * @property {Phase} phase
 * @property {string} progressLabel
 * @property {ReadMethod|null} method
 * @property {ValidationResult|null} result
 * @property {string} errorMessage        Mensagem segura (falha de leitura).
 */

/** @typedef {(entries: ReadonlyArray<FileEntry>, changed: FileEntry|null) => void} Listener */

/**
 * Categoria de filtro de uma entrada.
 * @param {FileEntry} entry
 * @returns {Category|null} `null` enquanto não houver resultado.
 */
export const categoryOf = (entry) => {
  if (entry.phase === 'falha') return 'falha';
  if (entry.phase !== 'concluido' || !entry.result) return null;
  return entry.result.verdict;
};

/**
 * Cria o armazenamento observável.
 * @returns {{
 *   add: (files: File[]) => FileEntry[],
 *   update: (id: string, patch: Partial<FileEntry>) => void,
 *   next: () => FileEntry|undefined,
 *   all: () => ReadonlyArray<FileEntry>,
 *   has: (file: File) => boolean,
 *   clear: () => void,
 *   subscribe: (listener: Listener) => void,
 * }}
 */
export const createStore = () => {
  /** @type {FileEntry[]} */
  let entries = [];
  /** @type {Listener[]} */
  const listeners = [];
  let sequence = 0;

  /**
   * @param {FileEntry|null} changed
   * @returns {void}
   */
  const notify = (changed) => listeners.forEach((listener) => listener(entries, changed));

  return {
    add: (files) => {
      const created = files.map((file) => {
        sequence += 1;
        return /** @type {FileEntry} */ ({
          id: `nf-${sequence}`,
          file,
          name: file.name,
          phase: 'fila',
          progressLabel: 'Na fila',
          method: null,
          result: null,
          errorMessage: '',
        });
      });
      entries = [...entries, ...created];
      created.forEach((entry) => notify(entry));
      return created;
    },
    update: (id, patch) => {
      const index = entries.findIndex((entry) => entry.id === id);
      if (index === -1) return;
      const updated = { ...entries[index], ...patch };
      entries = [...entries.slice(0, index), updated, ...entries.slice(index + 1)];
      notify(updated);
    },
    next: () => entries.find((entry) => entry.phase === 'fila'),
    all: () => entries,
    has: (file) => entries.some((entry) => entry.name === file.name
      && entry.file.size === file.size && entry.file.lastModified === file.lastModified),
    clear: () => {
      entries = [];
      notify(null);
    },
    subscribe: (listener) => { listeners.push(listener); },
  };
};
