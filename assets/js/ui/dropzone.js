/**
 * @file Área de upload: clique, teclado (via <label>/<input>) e arrastar-e-soltar.
 */

/**
 * @typedef {Object} DropzoneOptions
 * @property {HTMLElement} zone          Elemento visual da área.
 * @property {HTMLInputElement} input    Input type=file (multiple, accept=.pdf).
 * @property {(files: File[]) => void} onFiles
 */

/**
 * Liga os eventos da área de upload.
 * @param {DropzoneOptions} options
 * @returns {void}
 */
const initDropzone = ({ zone, input, onFiles }) => {
  /**
   * @param {FileList|null} list
   * @returns {void}
   */
  const emit = (list) => {
    const files = Array.from(list ?? []);
    if (files.length > 0) onFiles(files);
  };

  input.addEventListener('change', () => {
    emit(input.files);
    // eslint-disable-next-line no-param-reassign -- permite reenviar o mesmo arquivo.
    input.value = '';
  });

  ['dragenter', 'dragover'].forEach((type) => zone.addEventListener(type, (event) => {
    event.preventDefault();
    zone.classList.add('is-dragging');
  }));
  ['dragleave', 'dragend'].forEach((type) => zone.addEventListener(type, () => {
    zone.classList.remove('is-dragging');
  }));
  zone.addEventListener('drop', (event) => {
    event.preventDefault();
    zone.classList.remove('is-dragging');
    emit(event.dataTransfer?.files ?? null);
  });

  // Evita que o navegador abra o PDF se for solto fora da área.
  ['dragover', 'drop'].forEach((type) => window.addEventListener(type, (event) => {
    if (!zone.contains(/** @type {Node} */ (event.target))) event.preventDefault();
  }));
};

export default initDropzone;
