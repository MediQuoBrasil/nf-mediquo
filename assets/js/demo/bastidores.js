/**
 * @file Demonstração: painel "Nos bastidores" — o que o sistema real gravaria a cada ação
 * (log, planilha de estado, Drive, WhatsApp, e-mail). Só exibição; texto via textContent.
 */

import { byId, createEl } from '../ui/dom.js';

/**
 * @typedef {Object} Bastidores
 * @property {(canal: string, texto: string) => void} registrar
 * @property {() => void} limpar
 */

const MAX_ITENS = 60;

/** Hora local (hh:mm:ss) do momento da apresentação. */
const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/**
 * Liga `#demoLog` e `#demoLimparLog`.
 * @returns {Bastidores}
 */
const criarBastidores = () => {
  const lista = byId('demoLog');

  const vazio = () => createEl('li', { className: 'demo-log-vazio', text: 'As ações aparecem aqui: log, Drive, WhatsApp, e-mail.' });

  const limpar = () => { lista.replaceChildren(vazio()); };
  byId('demoLimparLog').addEventListener('click', limpar);
  limpar();

  return Object.freeze({
    registrar: (canal, texto) => {
      lista.querySelector('.demo-log-vazio')?.remove();
      const item = createEl('li', {
        className: 'demo-log-item',
        children: [
          createEl('span', { className: 'demo-log-hora', text: HORA.format(new Date()) }),
          createEl('span', { className: `demo-log-canal demo-canal-${canal.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}`, text: canal }),
          createEl('span', { className: 'demo-log-texto', text: texto }),
        ],
      });
      lista.prepend(item);
      while (lista.children.length > MAX_ITENS) lista.lastElementChild?.remove();
    },
    limpar,
  });
};

export default criarBastidores;
