/**
 * @file Peças comuns às páginas do portal (`/` e `/gestao/`): tema, rodapé,
 * banner de alerta e conversão de falhas em mensagem segura.
 */

import { byId } from '../ui/dom.js';
import initTheme from '../ui/theme.js';
import { ErroApi } from './api-client.js';
import { createLogger } from '../core/logger.js';

const log = createLogger('pagina');

const MENSAGEM_PADRAO = 'Não foi possível concluir. Tente novamente.';

/**
 * @typedef {Object} Alerta
 * @property {(mensagem: string, tipo?: 'erro'|'info') => void} mostrar
 * @property {() => void} limpar
 */

/**
 * Tema claro/escuro e ano do rodapé.
 * @returns {void}
 */
export const iniciarPagina = () => {
  byId('yearFooter').textContent = String(new Date().getFullYear());
  initTheme(byId('themeToggle'), { moon: document.getElementById('iconMoon'), sun: document.getElementById('iconSun') });
};

/**
 * Banner `#alerta` (texto sempre via textContent).
 * @returns {Alerta}
 */
export const criarAlerta = () => {
  const el = byId('alerta');
  return Object.freeze({
    mostrar: (mensagem, tipo = 'erro') => {
      el.textContent = mensagem;
      el.classList.toggle('alert-info', tipo === 'info');
      el.hidden = false;
    },
    limpar: () => {
      el.hidden = true;
      el.textContent = '';
    },
  });
};

/**
 * Mensagem exibível para uma exceção (rede/infra ou erro de programação).
 * @param {unknown} erro
 * @returns {string}
 */
export const mensagemDeFalha = (erro) => {
  if (erro instanceof ErroApi) return erro.mensagemUsuario;
  log.error('falha inesperada na página', erro);
  return MENSAGEM_PADRAO;
};
