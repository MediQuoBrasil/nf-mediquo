/**
 * @file Toast de feedback (mesmo padrão visual do ui.js de referência).
 */

/** @typedef {'success'|'error'|'info'} ToastType */

/** @type {ReturnType<typeof setTimeout>|undefined} */
let hideTimer;

/**
 * Exibe uma mensagem temporária no rodapé da tela.
 * @param {string} message
 * @param {ToastType} [type]
 * @param {number} [durationMs]
 * @returns {void}
 */
const showToast = (message, type = 'info', durationMs = 4500) => {
  document.querySelector('.toast')?.remove();

  const toast = document.createElement('div');
  toast.className = type === 'info' ? 'toast' : `toast toast-${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.textContent = message;
  document.body.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('show'));

  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 400);
  }, durationMs);
};

export default showToast;
