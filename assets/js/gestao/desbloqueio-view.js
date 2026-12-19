/**
 * @file Tela de desbloqueio de CPF (só Admin; o servidor confere a cada chamada).
 *
 * Desbloquear exige dois cliques no mesmo botão ("Desbloquear" → "Confirmar").
 */

import { byId, createEl } from '../ui/dom.js';

/**
 * @typedef {Object} Bloqueado
 * @property {string} cpf
 * @property {string} nome
 * @property {string[]} areas
 * @property {string} bloqueadoEm
 */

/**
 * @typedef {Object} DesbloqueioView
 * @property {(bloqueados: Bloqueado[]) => void} mostrar
 * @property {() => void} esconder
 * @property {(tratador: () => Promise<void>) => void} aoAtualizar
 * @property {(tratador: (cpf: string) => Promise<void>) => void} aoDesbloquear
 */

/**
 * CPF exibido com o meio oculto: ***.456.789-**.
 * @param {string} cpf 11 dígitos.
 * @returns {string}
 */
const mascararCpf = (cpf) => `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`;

/**
 * Liga `#telaDesbloqueio` (`#listaBloqueados`, `#btnAtualizarBloqueados`).
 * @returns {DesbloqueioView}
 */
const criarDesbloqueioView = () => {
  const tela = byId('telaDesbloqueio');
  const lista = byId('listaBloqueados');
  /** @type {(cpf: string) => Promise<void>} */
  let aoDesbloquear = async () => {};
  /** @type {() => Promise<void>} */
  let aoAtualizar = async () => {};
  byId('btnAtualizarBloqueados').addEventListener('click', () => { aoAtualizar(); });

  /**
   * @param {Bloqueado} item
   * @returns {HTMLElement}
   */
  const linha = (item) => {
    const botao = /** @type {HTMLButtonElement} */ (createEl('button', {
      className: 'btn btn-outline btn-sm', text: 'Desbloquear', attrs: { type: 'button' },
    }));
    botao.addEventListener('click', async () => {
      if (botao.getAttribute('data-confirmar') !== 'sim') {
        botao.setAttribute('data-confirmar', 'sim');
        botao.textContent = 'Confirmar';
        return;
      }
      botao.disabled = true;
      await aoDesbloquear(item.cpf);
    });
    return createEl('li', {
      className: 'bloqueio-item',
      children: [
        createEl('div', {
          className: 'bloqueio-info',
          children: [
            createEl('strong', { text: item.nome || 'Sem cadastro' }),
            createEl('span', {
              className: 'bloqueio-meta',
              text: `${mascararCpf(item.cpf)} · ${item.areas.join(', ') || '—'} · desde ${item.bloqueadoEm}`,
            }),
          ],
        }),
        botao,
      ],
    });
  };

  return Object.freeze({
    mostrar: (bloqueados) => {
      lista.replaceChildren(...(bloqueados.length > 0
        ? bloqueados.map(linha)
        : [createEl('li', { className: 'bloqueio-vazio', text: 'Nenhum CPF bloqueado.' })]));
      tela.hidden = false;
    },
    esconder: () => { tela.hidden = true; },
    aoAtualizar: (novo) => { aoAtualizar = novo; },
    aoDesbloquear: (novo) => { aoDesbloquear = novo; },
  });
};

export default criarDesbloqueioView;
