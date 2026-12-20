/**
 * @file Gestão: ajustes manuais na conferência (spec §9.3, §9.4 e D14).
 *
 * Formulário: profissional, adição/subtração, valor e justificativa (obrigatória) + lista dos
 * ajustes já lançados, com "Remover". Cada mudança chama o tratador; quem chama reconfere
 * no servidor (o hash muda, então o OK sempre publica o que foi conferido por último).
 * Texto vindo do relatório entra por textContent (createEl).
 */

import { createEl } from '../ui/dom.js';
import { formatMoney } from '../core/money-utils.js';
import { centavosDoTexto, LIMITES_AJUSTE, problemaDoAjuste } from '../relatorio/ajustes.js';

/** @typedef {import('../relatorio/relatorio-tipos.js').AjusteRelatorio} AjusteRelatorio */

/**
 * @typedef {Object} OpcoesAjustes
 * @property {Array<{nomeNoRelatorio: string, totalCentavos: number, valorFinalCentavos: number}>} profissionais
 * @property {Map<string, AjusteRelatorio[]>} ajustes             Lançados (por nome no relatório).
 * @property {(nome: string, ajuste: AjusteRelatorio) => void} aoAdicionar
 * @property {(nome: string, indice: number) => void} aoRemover
 * @property {boolean} ocupado
 */

/**
 * Monta o bloco de ajustes.
 * @param {OpcoesAjustes} o
 * @returns {HTMLElement}
 */
const criarAjustesView = (o) => {
  const id = (sufixo) => `ajuste-${sufixo}`;
  const select = createEl('select', {
    className: 'field-input',
    attrs: { id: id('prof') },
    children: o.profissionais.map((p) => createEl('option', { text: p.nomeNoRelatorio, attrs: { value: p.nomeNoRelatorio } })),
  });
  const sinal = createEl('select', {
    className: 'field-input',
    attrs: { id: id('sinal') },
    children: [
      createEl('option', { text: 'Adição (+)', attrs: { value: '1' } }),
      createEl('option', { text: 'Subtração (−)', attrs: { value: '-1' } }),
    ],
  });
  const valor = createEl('input', {
    className: 'field-input',
    attrs: {
      id: id('valor'), type: 'text', inputmode: 'decimal', placeholder: '0,00', maxlength: '15', autocomplete: 'off',
    },
  });
  const justificativa = createEl('textarea', {
    className: 'field-input',
    attrs: { id: id('just'), rows: '2', maxlength: String(LIMITES_AJUSTE.JUSTIFICATIVA) },
  });
  const erro = createEl('span', { className: 'field-error', attrs: { 'aria-live': 'polite' } });
  const botao = createEl('button', { className: 'btn btn-outline btn-sm', text: 'Adicionar ajuste', attrs: { type: 'button' } });
  botao.disabled = o.ocupado;

  botao.addEventListener('click', () => {
    const nome = /** @type {HTMLSelectElement} */ (select).value;
    const prof = o.profissionais.find((p) => p.nomeNoRelatorio === nome);
    const centavos = centavosDoTexto(/** @type {HTMLInputElement} */ (valor).value);
    /** @type {AjusteRelatorio} */
    const ajuste = {
      sinal: /** @type {HTMLSelectElement} */ (sinal).value === '-1' ? -1 : 1,
      valorCentavos: centavos ?? 0,
      justificativa: /** @type {HTMLTextAreaElement} */ (justificativa).value.trim(),
    };
    const problema = prof
      ? problemaDoAjuste(ajuste, prof.valorFinalCentavos, (o.ajustes.get(nome) ?? []).length)
      : 'Escolha o profissional.';
    erro.textContent = problema;
    if (problema) return;
    o.aoAdicionar(nome, ajuste);
  });

  const lancados = [...o.ajustes.entries()].flatMap(([nome, lista]) => lista.map((a, i) => {
    const remover = createEl('button', { className: 'btn btn-outline btn-sm', text: 'Remover', attrs: { type: 'button' } });
    remover.disabled = o.ocupado;
    remover.addEventListener('click', () => o.aoRemover(nome, i));
    return createEl('li', {
      className: 'ajuste-item',
      children: [
        createEl('span', { text: `${nome} · ${a.sinal > 0 ? '+' : '−'} ${formatMoney(a.valorCentavos)} · ${a.justificativa}` }),
        remover,
      ],
    });
  }));

  const campo = (rotulo, alvo, el) => createEl('div', {
    className: 'field-group',
    children: [createEl('label', { className: 'field-label', text: rotulo, attrs: { for: alvo } }), el],
  });
  return createEl('details', {
    className: 'detalhe ajustes',
    attrs: lancados.length ? { open: '' } : {},
    children: [
      createEl('summary', { text: `Ajustes manuais (${lancados.length})` }),
      createEl('p', {
        className: 'field-hint',
        text: 'O ajuste entra no valor final da NF e aparece para o profissional com a justificativa.',
      }),
      createEl('div', {
        className: 'ajustes-form',
        children: [
          campo('Profissional', id('prof'), select),
          campo('Tipo', id('sinal'), sinal),
          campo('Valor (R$)', id('valor'), valor),
        ],
      }),
      campo('Justificativa', id('just'), justificativa),
      erro,
      botao,
      lancados.length ? createEl('ul', { className: 'lista-simples ajustes-lista', children: lancados }) : null,
    ],
  });
};

export default criarAjustesView;
