/**
 * @file Cartão "Dados corretos do tomador", com botão de copiar por campo —
 * atalho para o profissional corrigir a nota no emissor da prefeitura.
 */

import { TOMADOR_DISPLAY } from '../config/tomador.js';
import { createEl } from './dom.js';
import showToast from './toast.js';

/** @type {ReadonlyArray<[string, string]>} Rótulo exibido × valor. */
const ROWS = Object.freeze([
  ['Razão social', TOMADOR_DISPLAY.razaoSocial],
  ['CNPJ', TOMADOR_DISPLAY.cnpj],
  ['Endereço', TOMADOR_DISPLAY.endereco],
  ['Número', TOMADOR_DISPLAY.numero],
  ['Complemento', TOMADOR_DISPLAY.complemento],
  ['Bairro', TOMADOR_DISPLAY.bairro],
  ['Município', TOMADOR_DISPLAY.municipio],
  ['UF', TOMADOR_DISPLAY.uf],
  ['CEP', TOMADOR_DISPLAY.cep],
]);

/**
 * Copia texto para a área de transferência com feedback.
 * @param {string} label
 * @param {string} value
 * @returns {Promise<void>}
 */
const copyValue = async (label, value) => {
  try {
    await navigator.clipboard.writeText(value);
    showToast(`${label} copiado`, 'success', 2000);
  } catch (_error) {
    // Clipboard bloqueado (permissão/contexto inseguro): orienta cópia manual.
    showToast('Não foi possível copiar automaticamente. Selecione o texto e copie.', 'error');
  }
};

/**
 * Renderiza as linhas do cartão de referência.
 * @param {HTMLElement} container
 * @returns {void}
 */
const renderReferenceCard = (container) => {
  const rows = ROWS.map(([label, value]) => {
    const button = createEl('button', {
      className: 'btn-copy',
      text: 'Copiar',
      attrs: { type: 'button', 'aria-label': `Copiar ${label}` },
    });
    button.addEventListener('click', () => { copyValue(label, value); });
    return createEl('div', {
      className: 'ref-row',
      children: [
        createEl('span', { className: 'ref-label', text: label }),
        createEl('span', { className: 'ref-value', text: value }),
        button,
      ],
    });
  });
  container.replaceChildren(...rows);
};

export default renderReferenceCard;
