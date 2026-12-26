/**
 * @file Apresentação: abertura. Cada quadradinho é uma ação manual da gestão num mês, para uma área.
 */

import { byId, createEl } from '../ui/dom.js';
import { criarEscolha } from './componentes.js';

/** @typedef {{rotulo: string, fixo: number, porPessoa: number}} Tarefa */

/** @type {Readonly<Record<'antes'|'agora', ReadonlyArray<Tarefa>>>} */
const TAREFAS = Object.freeze({
  antes: [
    { rotulo: 'Fazer o relatório', fixo: 1, porPessoa: 0 },
    { rotulo: 'Enviar o print do relatório de cada um', fixo: 0, porPessoa: 1 },
    { rotulo: 'Baixar a nota de cada um', fixo: 0, porPessoa: 1 },
    { rotulo: 'Subir as notas no verificador', fixo: 1, porPessoa: 0 },
    { rotulo: 'Bater o valor de cada nota', fixo: 0, porPessoa: 1 },
    { rotulo: 'Anexar notas e relatórios', fixo: 0, porPessoa: 2 },
    { rotulo: 'Enviar o e-mail', fixo: 1, porPessoa: 0 },
  ],
  agora: [
    { rotulo: 'Fazer o relatório', fixo: 1, porPessoa: 0 },
    { rotulo: 'Enviar e confirmar no portal', fixo: 1, porPessoa: 0 },
  ],
});

/** @returns {void} */
const criarAbertura = () => {
  const campo = byId('aberturaCampo');
  const total = byId('aberturaTotal');
  const controle = /** @type {HTMLInputElement} */ (byId('aberturaPessoas'));
  /** @type {'antes'|'agora'} */
  let processo = 'antes';

  const desenhar = () => {
    const pessoas = Number(controle.value);
    const linhas = TAREFAS[processo].map((t) => ({ rotulo: t.rotulo, acoes: t.fixo + (t.porPessoa * pessoas) }));
    byId('aberturaPessoasValor').textContent = String(pessoas);
    total.textContent = String(linhas.reduce((acc, l) => acc + l.acoes, 0));
    campo.setAttribute('data-processo', processo);
    campo.replaceChildren(...linhas.map((l) => createEl('div', {
      className: 'acoes-linha',
      children: [
        createEl('span', { className: 'acoes-rotulo', text: l.rotulo }),
        createEl('span', { className: 'acoes-qtd', text: String(l.acoes) }),
        createEl('span', {
          className: 'acoes-blocos', attrs: { 'aria-hidden': 'true' }, children: Array.from({ length: l.acoes }, () => createEl('i')),
        }),
      ],
    })));
  };

  controle.addEventListener('input', desenhar);
  criarEscolha(byId('aberturaProcesso'), [
    { id: 'antes', rotulo: 'Processo antigo' }, { id: 'agora', rotulo: 'Processo novo' },
  ], (id) => {
    processo = id;
    desenhar();
  });
};

export default criarAbertura;
