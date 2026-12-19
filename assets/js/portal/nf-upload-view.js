/**
 * @file Envio da NF (dropzone): escolhe o PDF, mostra o progresso da leitura e o resultado.
 * A regra fica em app-profissional.js e em validation/nf-pipeline.js; aqui só a tela.
 */

import { createEl } from '../ui/dom.js';

/**
 * @typedef {Object} ItemResultado
 * @property {string} rotulo
 * @property {string} texto
 * @property {boolean} erro
 */

/**
 * @typedef {Object} NfUploadView
 * @property {(modo: 'nf'|'cancelada', numeroTrava?: string) => void} configurar
 * @property {(tratador: (arquivo: File) => Promise<void>) => void} aoEscolher
 * @property {(texto: string) => void} progresso
 * @property {(tipo: 'ok'|'erro'|'info', titulo: string, itens?: ItemResultado[]) => void} resultado
 * @property {(ocupado: boolean) => void} ocupado
 */

/**
 * Monta a dropzone dentro do slot.
 * @param {HTMLElement} slot
 * @returns {NfUploadView}
 */
const criarNfUploadView = (slot) => {
  const input = /** @type {HTMLInputElement} */ (createEl('input', {
    className: 'sr-only', attrs: { type: 'file', accept: 'application/pdf,.pdf', id: 'arquivoNf' },
  }));
  const titulo = createEl('span', { className: 'dropzone-title', text: 'Arraste o PDF da NF ou clique para escolher' });
  const dica = createEl('span', { className: 'dropzone-hint', text: 'PDF original da prefeitura, até 4 MB.' });
  const zona = createEl('label', {
    className: 'dropzone', attrs: { for: 'arquivoNf', tabindex: '0' }, children: [titulo, dica],
  });
  const status = createEl('p', { className: 'progress-text', attrs: { 'aria-live': 'polite' } });
  const saida = createEl('div', { className: 'nf-resultado', attrs: { 'aria-live': 'polite' } });
  slot.replaceChildren(input, zona, status, saida);
  /** @type {(arquivo: File) => Promise<void>} */
  let tratador = async () => {};
  let bloqueado = false;

  const receber = async (arquivo) => {
    if (bloqueado || !arquivo) return;
    await tratador(arquivo);
  };
  input.addEventListener('change', () => {
    const [arquivo] = input.files ?? [];
    input.value = '';
    receber(arquivo);
  });
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('dragover'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('dragover'));
  zona.addEventListener('drop', (e) => {
    e.preventDefault();
    zona.classList.remove('dragover');
    receber(e.dataTransfer?.files?.[0]);
  });
  zona.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });

  return Object.freeze({
    configurar: (modo, numeroTrava = '') => {
      titulo.textContent = modo === 'cancelada'
        ? `Envie o PDF da NF ${numeroTrava} cancelada`
        : 'Arraste o PDF da NF ou clique para escolher';
      status.textContent = '';
    },
    aoEscolher: (novo) => { tratador = novo; },
    progresso: (texto) => { status.textContent = texto; },
    resultado: (tipo, tituloTexto, itens = []) => {
      status.textContent = '';
      saida.replaceChildren(createEl('div', {
        className: `alert-banner nf-res-${tipo}${tipo === 'info' ? ' alert-info' : ''}`,
        children: [
          createEl('strong', { text: tituloTexto }),
          itens.length ? createEl('ul', {
            className: 'lista-simples',
            children: itens.map((i) => createEl('li', { className: i.erro ? 'item-erro' : '', text: `${i.rotulo}: ${i.texto}` })),
          }) : null,
        ],
      }));
    },
    ocupado: (estado) => {
      bloqueado = estado;
      zona.classList.toggle('ocupado', estado);
      input.disabled = estado;
    },
  });
};

export default criarNfUploadView;
