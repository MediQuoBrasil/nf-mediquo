/**
 * @file Formulário de login (CPF + código / nascimento + código), usado em `/` e `/gestao/`.
 *
 * O navegador só limpa a máscara e confere o formato; a credencial é conferida no servidor.
 * Nada do que é digitado vai para log ou storage.
 */

import { byId } from '../ui/dom.js';

/**
 * @readonly
 */
const LIMITES = Object.freeze({
  CPF: 11,
  NASCIMENTO: 8,
  CODIGO_MAX: 6,
});

/**
 * @typedef {Object} Credencial
 * @property {string} campo1 CPF + código, só dígitos.
 * @property {string} campo2 Nascimento ddmmaaaa + código, só dígitos.
 */

/**
 * @typedef {Object} LoginView
 * @property {(tratador: (credencial: Credencial) => Promise<void>) => void} aoEnviar
 *   Registra quem recebe a credencial (formato já conferido).
 * @property {(visivel: boolean) => void} mostrar
 * @property {(ocupado: boolean) => void} ocupado
 * @property {() => void} limpar
 */

/**
 * @param {string} valor
 * @returns {string}
 */
const somenteDigitos = (valor) => valor.replace(/\D/g, '');

/**
 * Confere o formato antes de enviar.
 * @param {string} campo1
 * @param {string} campo2
 * @returns {string} Mensagem de erro ('' quando ok).
 */
const conferirFormato = (campo1, campo2) => {
  const codigo1 = campo1.length - LIMITES.CPF;
  const codigo2 = campo2.length - LIMITES.NASCIMENTO;
  if (codigo1 < 0) return 'Digite os 11 números do CPF.';
  if (codigo2 < 0) return 'Digite a data de nascimento com 8 números (ddmmaaaa).';
  if (codigo1 > LIMITES.CODIGO_MAX || codigo2 > LIMITES.CODIGO_MAX) return 'Confira os números digitados.';
  if (codigo1 !== codigo2) return 'Se você tem código de acesso, ele vai no fim dos dois campos.';
  return '';
};

/**
 * Liga o formulário `#formLogin` (campos `#campo1`, `#campo2`, botão `#btnEntrar`, erro `#erroLogin`).
 * @returns {LoginView}
 */
const criarLoginView = () => {
  const tela = byId('telaLogin');
  const form = /** @type {HTMLFormElement} */ (byId('formLogin'));
  const campo1 = /** @type {HTMLInputElement} */ (byId('campo1'));
  const campo2 = /** @type {HTMLInputElement} */ (byId('campo2'));
  const botao = /** @type {HTMLButtonElement} */ (byId('btnEntrar'));
  const erro = byId('erroLogin');
  /** @type {(credencial: Credencial) => Promise<void>} */
  let tratador = async () => {};

  const mostrarErro = (mensagem) => {
    erro.textContent = mensagem;
    [campo1, campo2].forEach((c) => c.classList.toggle('field-error-state', mensagem !== ''));
  };

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (botao.disabled) return;
    const credencial = { campo1: somenteDigitos(campo1.value), campo2: somenteDigitos(campo2.value) };
    const problema = conferirFormato(credencial.campo1, credencial.campo2);
    mostrarErro(problema);
    if (problema) return;
    await tratador(credencial);
  });

  return Object.freeze({
    aoEnviar: (novo) => { tratador = novo; },
    mostrar: (visivel) => {
      tela.hidden = !visivel;
      if (visivel) campo1.focus();
    },
    ocupado: (estado) => {
      botao.disabled = estado;
      botao.textContent = estado ? 'Entrando…' : 'Entrar';
    },
    limpar: () => {
      form.reset();
      mostrarErro('');
    },
  });
};

export default criarLoginView;
