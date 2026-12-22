/**
 * @file Demonstração: seletor de arquivo simulado.
 *
 * Intercepta o clique em qualquer `input[type=file]` da página (a área de envio real do portal)
 * e, no lugar da janela do sistema, mostra os arquivos de exemplo. O escolhido vira um `File`
 * de verdade no input (DataTransfer) e dispara `change`: a tela real segue o próprio fluxo.
 */

import { byId, createEl, createIcon } from '../ui/dom.js';

/**
 * @typedef {Object} ItemSeletor
 * @property {string} nome
 * @property {string} descricao
 */

/**
 * @typedef {Object} OpcoesSeletor
 * @property {ItemSeletor[]} itens
 * @property {string} [sugerido] Nome do arquivo sugerido para o passo atual.
 */

/**
 * Tipo MIME pelo nome.
 * @param {string} nome
 * @returns {string}
 */
const tipoDoArquivo = (nome) => {
  if (/\.pdf$/i.test(nome)) return 'application/pdf';
  if (/\.csv$/i.test(nome)) return 'text/csv';
  return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
};

/**
 * Liga `#demoSeletor`.
 * @param {(input: HTMLInputElement) => OpcoesSeletor|null} opcoesPara Arquivos de exemplo para o input.
 * @returns {void}
 */
const instalarSeletor = (opcoesPara) => {
  const modal = byId('demoSeletor');
  const lista = byId('demoArquivos');
  /** @type {HTMLInputElement|null} */
  let alvo = null;
  /** @type {HTMLElement|null} */
  let foco = null;

  const fechar = () => {
    modal.hidden = true;
    alvo = null;
    foco?.focus();
  };

  /**
   * Coloca o arquivo no input e avisa a tela real.
   * @param {HTMLInputElement} input
   * @param {string} nome
   */
  const entregar = (input, nome) => {
    const arquivo = new File([`Arquivo de demonstração: ${nome}`], nome, { type: tipoDoArquivo(nome) });
    const transferencia = new DataTransfer();
    transferencia.items.add(arquivo);
    input.files = transferencia.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  /**
   * @param {HTMLInputElement} input
   * @param {OpcoesSeletor} opcoes
   */
  const abrir = (input, opcoes) => {
    alvo = input;
    foco = /** @type {HTMLElement|null} */ (document.activeElement);
    lista.replaceChildren(...opcoes.itens.map((item) => {
      const sugerido = item.nome === opcoes.sugerido;
      const botao = createEl('button', {
        className: `demo-arquivo${sugerido ? ' demo-arquivo-sugerido' : ''}`,
        attrs: { type: 'button' },
        children: [
          createIcon('file', 18),
          createEl('span', {
            className: 'demo-arquivo-texto',
            children: [
              createEl('span', { className: 'demo-arquivo-nome', text: item.nome }),
              createEl('span', { className: 'demo-arquivo-desc', text: item.descricao }),
            ],
          }),
          sugerido ? createEl('span', { className: 'nf-badge badge-processando', text: 'Sugerido' }) : null,
        ],
      });
      botao.addEventListener('click', () => {
        const destino = alvo;
        fechar();
        if (destino) entregar(destino, item.nome);
      });
      return createEl('li', { children: [botao] });
    }));
    modal.hidden = false;
    (/** @type {HTMLElement|null} */ (lista.querySelector('.demo-arquivo-sugerido') ?? lista.querySelector('button')))?.focus();
  };

  document.addEventListener('click', (e) => {
    const input = /** @type {HTMLElement} */ (e.target);
    if (!(input instanceof HTMLInputElement) || input.type !== 'file') return;
    const opcoes = opcoesPara(input);
    if (!opcoes) return;
    e.preventDefault();
    if (!input.disabled) abrir(input, opcoes);
  }, true);

  byId('demoSeletorFechar').addEventListener('click', fechar);
  modal.addEventListener('click', (e) => { if (e.target === modal) fechar(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) fechar(); });
};

export default instalarSeletor;
