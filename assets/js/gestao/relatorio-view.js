/**
 * @file Gestão: upload do relatório da área, conferência e OK (spec §6 e §9.6).
 *
 * O arquivo é lido no navegador (adaptador do modelo da área); a conferência e a publicação
 * são do servidor. O OK pede dois cliques ("Publicar" → "Confirmar publicação").
 * Ciclo já publicado sem liberação de um Admin: a área de envio some (o servidor também recusa).
 * Todo texto vindo do arquivo ou do servidor entra por textContent.
 */

import { byId, createEl } from '../ui/dom.js';
import { formatMoney } from '../core/money-utils.js';
import { formatarInstante } from '../portal/situacao.js';
import { ARQUIVOS_POR_MODELO } from '../relatorio/relatorio-tipos.js';
import criarAjustesView from './ajustes-view.js';

/**
 * @typedef {Object} Conferencia
 * @property {string} hash
 * @property {string} area
 * @property {string} vigencia
 * @property {Record<string, any>} ciclo
 * @property {string} estadoCiclo
 * @property {number} totalGeralCentavos
 * @property {number} quantidade
 * @property {number} linhasDetalhe
 * @property {Array<{nomeNoRelatorio: string, nomeCadastro: string, totalCentavos: number,
 *   ajustes: Array<{sinal: number, valorCentavos: number, justificativa: string}>,
 *   valorFinalCentavos: number, linhas: number}>} profissionais
 * @property {Array<{codigo: string, profissional: string, mensagem: string}>} avisos
 * @property {Array<{codigo: string, profissional: string, mensagem: string}>} bloqueios
 */

/**
 * @typedef {Object} RelatorioView
 * @property {(area: string, ciclo: Record<string, any>|undefined, modelo: string) => void} abrir
 * @property {() => void} fechar
 * @property {(tratador: (arquivos: File[]) => Promise<void>) => void} aoEscolher
 * @property {(tratador: (extras: {justificativa?: string, novoPrazoNf?: string}) => Promise<void>) => void} aoPublicar
 * @property {(c: Conferencia, ajustes: Omit<import('./ajustes-view.js').OpcoesAjustes, 'profissionais'>|null) => void} mostrarConferencia
 * @property {(texto: string) => void} status
 * @property {(tipo: 'justificativa'|'prazo'|'nomes', nomes?: string[]) => void} pedirExtra
 * @property {(ocupado: boolean) => void} ocupado
 */

/**
 * Cabeçalho de tabela (colunas a partir da 3ª alinhadas à direita).
 * @param {string[]} titulos
 * @returns {HTMLElement}
 */
const cabecalhoTabela = (titulos) => createEl('thead', {
  children: [createEl('tr', { children: titulos.map((t, i) => createEl('th', { className: i >= 2 ? 'num' : '', text: t })) })],
});

const ESTADOS = Object.freeze({
  AGUARDANDO_RELATORIO: 'Aguardando relatório',
  ABERTO: 'Aberto para NF',
  ATRASO: 'Prazo da NF encerrado (janela de atraso)',
  FECHADO: 'Fechado',
});

/**
 * Liga `#telaRelatorio`.
 * @returns {RelatorioView}
 */
const criarRelatorioView = () => {
  const tela = byId('telaRelatorio');
  const resumo = byId('relatorioCiclo');
  const input = /** @type {HTMLInputElement} */ (byId('arquivoRelatorio'));
  const statusEl = byId('relatorioStatus');
  const saida = byId('conferencia');
  const extras = byId('okExtras');
  const btnOk = /** @type {HTMLButtonElement} */ (byId('btnOk'));
  const zona = byId('zonaRelatorio');
  /** @type {(arquivos: File[]) => Promise<void>} */
  let aoEscolher = async () => {};
  /** @type {(e: {justificativa?: string, novoPrazoNf?: string}) => Promise<void>} */
  let aoPublicar = async () => {};

  input.addEventListener('change', () => {
    const arquivos = [...(input.files ?? [])];
    input.value = '';
    if (arquivos.length > 0) aoEscolher(arquivos);
  });

  /**
   * O arquivo tem uma das extensões do `accept` atual do input (definido pelo modelo da área)?
   * @param {File} arquivo
   * @returns {boolean}
   */
  const extensaoAceita = (arquivo) => input.accept.split(',')
    .map((ext) => ext.trim().toLowerCase())
    .some((ext) => ext !== '' && arquivo.name.toLowerCase().endsWith(ext));

  // Arrastar-e-soltar: mesmas regras do clique (accept do modelo; ignorado enquanto ocupado).
  ['dragenter', 'dragover'].forEach((tipo) => zona.addEventListener(tipo, (e) => {
    e.preventDefault();
    if (!input.disabled) zona.classList.add('is-dragging');
  }));
  zona.addEventListener('dragleave', (e) => {
    // dragleave também dispara ao passar sobre os <span> internos: só sai de fato se deixou a área.
    if (!zona.contains(/** @type {Node|null} */ (e.relatedTarget))) zona.classList.remove('is-dragging');
  });
  zona.addEventListener('drop', (e) => {
    e.preventDefault();
    zona.classList.remove('is-dragging');
    if (input.disabled) return;
    const arquivos = [...(e.dataTransfer?.files ?? [])];
    if (arquivos.length === 0) return;
    if (!arquivos.every(extensaoAceita)) {
      statusEl.textContent = `Arquivo não aceito para este modelo. Use ${input.accept}.`;
      return;
    }
    aoEscolher(arquivos);
  });
  // Arquivo solto fora da área: sem isto o navegador abre o arquivo e sai da página.
  ['dragover', 'drop'].forEach((tipo) => window.addEventListener(tipo, (e) => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  }));
  btnOk.addEventListener('click', () => {
    if (btnOk.getAttribute('data-confirmar') !== 'sim') {
      btnOk.setAttribute('data-confirmar', 'sim');
      btnOk.textContent = 'Confirmar publicação';
      return;
    }
    const justificativa = /** @type {HTMLTextAreaElement|null} */ (extras.querySelector('textarea'))?.value ?? '';
    const prazo = /** @type {HTMLInputElement|null} */ (extras.querySelector('input'))?.value ?? '';
    aoPublicar({ justificativa: justificativa || undefined, novoPrazoNf: prazo || undefined });
  });

  const resetarOk = (visivel) => {
    btnOk.hidden = !visivel;
    btnOk.removeAttribute('data-confirmar');
    btnOk.textContent = 'Publicar (OK)';
  };

  return Object.freeze({
    abrir: (area, ciclo, modelo) => {
      const travado = Boolean(ciclo?.publicado && !ciclo.reenvioLiberado);
      const partes = ciclo
        ? [`${area} · ciclo ${ciclo.mes} · vigência ${ciclo.vigencia}`,
          `Situação: ${ciclo.publicado
            ? `publicado em ${formatarInstante(ciclo.okEm)} (v${ciclo.versao})`
            : ESTADOS[ciclo.estado] ?? ciclo.estado}`,
          `Prazo do relatório: ${formatarInstante(ciclo.prazoRelatorio)} · prazo da NF: ${formatarInstante(ciclo.prazoNf)}`]
        : [area];
      if (travado) partes.push('Relatório publicado. Um novo envio nesta vigência só com liberação de um Admin.');
      else if (ciclo?.publicado) partes.push('Novo envio liberado por um Admin: o OK pede a justificativa do reenvio.');
      resumo.replaceChildren(...partes.map((t) => createEl('p', { className: 'session-sub', text: t })));
      const regra = ARQUIVOS_POR_MODELO[modelo];
      byId('relatorioModelo').textContent = regra ? regra.dica : 'Modelo de relatório não configurado para a área.';
      input.accept = regra ? regra.aceita : '.xlsx';
      input.multiple = Boolean(regra?.multiplos);
      zona.hidden = travado;
      saida.replaceChildren();
      extras.replaceChildren();
      statusEl.textContent = '';
      resetarOk(false);
      tela.hidden = false;
    },
    fechar: () => { tela.hidden = true; },
    aoEscolher: (t) => { aoEscolher = t; },
    aoPublicar: (t) => { aoPublicar = t; },
    status: (texto) => { statusEl.textContent = texto; },
    mostrarConferencia: (c, ajustes) => {
      const lista = (itens, classe) => createEl('ul', {
        className: `lista-simples ${classe}`,
        children: itens.map((a) => createEl('li', { text: `${a.profissional ? `${a.profissional}: ` : ''}${a.mensagem}` })),
      });
      const linhas = c.profissionais.map((p) => createEl('tr', {
        className: p.nomeCadastro ? '' : 'linha-aviso',
        children: [
          createEl('td', { text: p.nomeNoRelatorio }),
          createEl('td', { text: p.nomeCadastro || 'sem cadastro' }),
          createEl('td', { className: 'num', text: String(p.linhas) }),
          createEl('td', { className: 'num', text: formatMoney(p.totalCentavos) }),
          createEl('td', { className: 'num', text: formatMoney(p.valorFinalCentavos) }),
        ],
      }));
      // replaceChildren converte null em texto "null": os itens condicionais são filtrados.
      saida.replaceChildren(...[
        createEl('p', { className: 'valor-final', text: formatMoney(c.totalGeralCentavos) }),
        createEl('p', {
          className: 'session-sub',
          text: `${c.quantidade} profissionais · ${c.linhasDetalhe} linhas de detalhe · vigência do arquivo ${c.vigencia}`,
        }),
        c.bloqueios.length
          ? createEl('p', { className: 'field-label texto-erro', text: `Bloqueios (${c.bloqueios.length})` })
          : null,
        c.bloqueios.length ? lista(c.bloqueios, 'item-erro') : null,
        c.avisos.length ? createEl('p', { className: 'field-label', text: `Avisos (${c.avisos.length})` }) : null,
        c.avisos.length ? lista(c.avisos, '') : null,
        createEl('div', {
          className: 'tabela-rolagem',
          children: [createEl('table', {
            className: 'tabela-detalhe',
            children: [
              cabecalhoTabela(['No relatório', 'No cadastro', 'Linhas', 'Total', 'Valor final']),
              createEl('tbody', { children: linhas }),
            ],
          })],
        }),
        ajustes ? criarAjustesView({ ...ajustes, profissionais: c.profissionais }) : null,
      ].filter(Boolean));
      extras.replaceChildren();
      resetarOk(c.bloqueios.length === 0);
    },
    pedirExtra: (tipo, nomes = []) => {
      if (tipo === 'justificativa') {
        extras.replaceChildren(
          createEl('label', { className: 'field-label', text: 'Justificativa do reenvio', attrs: { for: 'justReenvio' } }),
          createEl('textarea', { className: 'field-input', attrs: { id: 'justReenvio', rows: '3', maxlength: '1000' } }),
        );
      } else if (tipo === 'prazo') {
        extras.replaceChildren(
          createEl('label', { className: 'field-label', text: 'Novo prazo da NF (só Admin)', attrs: { for: 'novoPrazo' } }),
          createEl('input', { className: 'field-input', attrs: { id: 'novoPrazo', type: 'datetime-local' } }),
        );
      } else {
        extras.replaceChildren(
          createEl('p', { className: 'field-label texto-erro', text: 'O reenvio mudaria o valor de quem já enviou a NF:' }),
          createEl('ul', { className: 'lista-simples', children: nomes.map((n) => createEl('li', { text: n })) }),
        );
      }
      resetarOk(tipo !== 'nomes');
    },
    ocupado: (estado) => {
      btnOk.disabled = estado;
      input.disabled = estado;
    },
  });
};

export default criarRelatorioView;
