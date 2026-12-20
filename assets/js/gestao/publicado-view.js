/**
 * @file Gestão: relação do que foi publicado no ciclo da área (pós-OK).
 *
 * Geral: total, quantidade e tabela por profissional. Individual: um bloco recolhível por
 * profissional com o mesmo conteúdo que ele vê no painel (valor final, ajustes, justificativas
 * e detalhe), montado só quando aberto. Admin: "Liberar novo envio" (dois cliques); a regra
 * fica no servidor (`gestao.liberarReenvio`). Todo texto entra por textContent.
 */

import { byId, createEl } from '../ui/dom.js';
import { formatMoney } from '../core/money-utils.js';
import { formatarInstante } from '../portal/situacao.js';
import { blocoValores } from '../portal/painel-view.js';

/**
 * @typedef {Object} ProfissionalPublicado
 * @property {string} nomeRelatorio
 * @property {string} nomeCadastro
 * @property {number} totalCentavos
 * @property {Array<{sinal: number, valorCentavos: number, justificativa: string}>} ajustes
 * @property {number} valorFinalCentavos
 * @property {{tipo: string, linhas: Array<Record<string, any>>}} detalhe
 * @property {{adicoes: string[], subtracoes: string[]}} justificativas
 */

/**
 * @typedef {Object} RelacaoPublicada
 * @property {number} versao
 * @property {number|null} okEm
 * @property {string} okPor
 * @property {string} liberadoPor
 * @property {number} totalCentavos
 * @property {ProfissionalPublicado[]} profissionais
 */

/**
 * @typedef {Object} PublicadoView
 * @property {(publicacao: RelacaoPublicada|null, ciclo: Record<string, any>, admin: boolean) => void} mostrar
 * @property {() => void} esconder
 * @property {(tratador: () => Promise<void>) => void} aoLiberar
 */

/**
 * Tabela geral da relação publicada.
 * @param {ProfissionalPublicado[]} profissionais
 * @returns {HTMLElement}
 */
const tabelaGeral = (profissionais) => createEl('div', {
  className: 'tabela-rolagem',
  children: [createEl('table', {
    className: 'tabela-detalhe',
    children: [
      createEl('thead', {
        children: [createEl('tr', {
          children: ['No relatório', 'No cadastro', 'Total', 'Ajustes', 'Valor final']
            .map((t, i) => createEl('th', { className: i >= 2 ? 'num' : '', text: t })),
        })],
      }),
      createEl('tbody', {
        children: profissionais.map((p) => createEl('tr', {
          children: [
            createEl('td', { text: p.nomeRelatorio }),
            createEl('td', { text: p.nomeCadastro }),
            createEl('td', { className: 'num', text: formatMoney(p.totalCentavos) }),
            createEl('td', { className: 'num', text: String(p.ajustes.length) }),
            createEl('td', { className: 'num', text: formatMoney(p.valorFinalCentavos) }),
          ],
        })),
      }),
    ],
  })],
});

/**
 * Bloco individual recolhível; o conteúdo é montado na primeira abertura.
 * @param {ProfissionalPublicado} p
 * @returns {HTMLElement}
 */
const blocoIndividual = (p) => {
  const bloco = /** @type {HTMLDetailsElement} */ (createEl('details', {
    className: 'detalhe publicado-individual',
    children: [createEl('summary', { text: `${p.nomeCadastro || p.nomeRelatorio} · ${formatMoney(p.valorFinalCentavos)}` })],
  }));
  bloco.addEventListener('toggle', () => {
    if (bloco.open && bloco.children.length === 1) bloco.appendChild(blocoValores(p));
  });
  return bloco;
};

/**
 * Liga `#telaPublicado` (`#publicadoResumo`, `#publicadoAcoes`, `#publicadoRelacao`).
 * @returns {PublicadoView}
 */
const criarPublicadoView = () => {
  const tela = byId('telaPublicado');
  const resumo = byId('publicadoResumo');
  const acoes = byId('publicadoAcoes');
  const relacao = byId('publicadoRelacao');
  /** @type {() => Promise<void>} */
  let aoLiberar = async () => {};

  /**
   * Botão "Liberar novo envio" (dois cliques; desabilita enquanto o servidor responde).
   * @returns {HTMLElement}
   */
  const botaoLiberar = () => {
    const botao = /** @type {HTMLButtonElement} */ (createEl('button', {
      className: 'btn btn-outline btn-sm', text: 'Liberar novo envio', attrs: { type: 'button' },
    }));
    botao.addEventListener('click', async () => {
      if (botao.getAttribute('data-confirmar') !== 'sim') {
        botao.setAttribute('data-confirmar', 'sim');
        botao.textContent = 'Confirmar liberação';
        return;
      }
      botao.disabled = true;
      await aoLiberar();
    });
    return botao;
  };

  return Object.freeze({
    mostrar: (publicacao, ciclo, admin) => {
      if (!publicacao) {
        tela.hidden = true;
        return;
      }
      resumo.replaceChildren(
        createEl('p', {
          className: 'session-sub',
          text: `Versão ${publicacao.versao} · publicada em ${publicacao.okEm ? formatarInstante(publicacao.okEm) : '—'}`
            + `${publicacao.okPor ? ` por ${publicacao.okPor}` : ''}`,
        }),
        createEl('p', { className: 'valor-final', text: formatMoney(publicacao.totalCentavos) }),
        createEl('p', { className: 'session-sub', text: `${publicacao.profissionais.length} profissionais com vínculo no cadastro` }),
      );
      let textoAcao = 'Novo envio do relatório neste ciclo: só com liberação de um Admin.';
      if (ciclo.reenvioLiberado) textoAcao = `Novo envio liberado por ${publicacao.liberadoPor || 'um Admin'}: o próximo OK publica a versão ${publicacao.versao + 1}.`;
      acoes.replaceChildren(...[
        createEl('p', { className: 'session-sub', text: textoAcao }),
        admin && !ciclo.reenvioLiberado && ciclo.estado === 'ABERTO' ? botaoLiberar() : null,
      ].filter(Boolean));
      relacao.replaceChildren(
        createEl('p', { className: 'field-label', text: 'Geral' }),
        tabelaGeral(publicacao.profissionais),
        createEl('p', { className: 'field-label publicado-titulo-individual', text: 'Individual' }),
        ...publicacao.profissionais.map(blocoIndividual),
      );
      tela.hidden = false;
    },
    esconder: () => { tela.hidden = true; },
    aoLiberar: (novo) => { aoLiberar = novo; },
  });
};

export default criarPublicadoView;
