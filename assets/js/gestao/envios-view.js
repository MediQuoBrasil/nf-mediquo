/**
 * @file Gestão: quem já enviou a NF no ciclo publicado da área.
 *
 * Lista todos da aba da área no cadastro e quem está na relação publicada, com a situação lida
 * pelo servidor da aba `NFs` e das travas (`gestao.publicado` → `envios`). A área é conferida no
 * servidor contra a sessão: o gestor só recebe as áreas dele. Só exibição; todo texto entra por
 * textContent.
 */

import { byId, createEl } from '../ui/dom.js';
import { formatMoney } from '../core/money-utils.js';
import { formatarInstante } from '../portal/situacao.js';

/**
 * @typedef {Object} EnvioNfGestao
 * @property {string} nome
 * @property {number|null} valorFinalCentavos null = fora da relação publicada.
 * @property {'PENDENTE'|'TRAVADA'|'ENVIADA'|'SEM_VALOR'} situacao
 * @property {number|null} recebidaEm
 * @property {string} janela  'NO_PRAZO' | 'ATRASO' | ''.
 * @property {string} quem
 * @property {string} numero
 */

/**
 * @typedef {Object} EnviosView
 * @property {(envios: EnvioNfGestao[]|null, ciclo: Record<string, any>) => void} mostrar
 * @property {() => void} esconder
 * @property {(tratador: () => Promise<void>) => void} aoAtualizar
 */

/**
 * Selo da situação. Pendente muda de texto com o estado do ciclo (prazo da NF já passou?).
 * @param {EnvioNfGestao} e
 * @param {string} estadoCiclo ABERTO | ATRASO | FECHADO | …
 * @returns {{texto: string, classe: string}}
 */
const seloDaSituacao = (e, estadoCiclo) => {
  if (e.situacao === 'ENVIADA') {
    return e.janela === 'ATRASO'
      ? { texto: 'Enviada com atraso', classe: 'badge-revisar' }
      : { texto: 'Enviada', classe: 'badge-ok' };
  }
  if (e.situacao === 'TRAVADA') return { texto: 'NF com erro', classe: 'badge-erro' };
  if (e.situacao === 'SEM_VALOR') return { texto: 'Sem valor no ciclo', classe: 'badge-falha' };
  if (estadoCiclo === 'ATRASO') return { texto: 'Em atraso', classe: 'badge-erro' };
  if (estadoCiclo === 'FECHADO') return { texto: 'Não enviada', classe: 'badge-erro' };
  return { texto: 'Pendente', classe: 'badge-fila' };
};

/**
 * Texto da coluna "Detalhe".
 * @param {EnvioNfGestao} e
 * @returns {string}
 */
const detalheDoEnvio = (e) => {
  const quando = e.recebidaEm ? formatarInstante(e.recebidaEm) : '';
  if (e.situacao === 'ENVIADA') {
    return [quando, e.quem ? `por ${e.quem}` : '', e.numero ? `NF ${e.numero}` : ''].filter(Boolean).join(' · ');
  }
  if (e.situacao === 'TRAVADA') {
    return [e.numero ? `NF ${e.numero} em quarentena` : 'NF em quarentena', quando ? `desde ${quando}` : '']
      .filter(Boolean).join(' ');
  }
  if (e.situacao === 'SEM_VALOR' && e.valorFinalCentavos === null) return 'Fora da relação publicada';
  return '—';
};

/**
 * Contagem por situação, para o resumo.
 * @param {EnvioNfGestao[]} envios
 * @returns {string}
 */
const resumoDosEnvios = (envios) => {
  const conta = (s) => envios.filter((e) => e.situacao === s).length;
  const devem = envios.length - conta('SEM_VALOR');
  return [
    `${conta('ENVIADA')} de ${devem} enviaram`,
    `${conta('PENDENTE')} pendentes`,
    conta('TRAVADA') ? `${conta('TRAVADA')} com NF em quarentena` : '',
    conta('SEM_VALOR') ? `${conta('SEM_VALOR')} sem valor no ciclo` : '',
  ].filter(Boolean).join(' · ');
};

/**
 * Tabela dos envios.
 * @param {EnvioNfGestao[]} envios
 * @param {string} estadoCiclo
 * @returns {HTMLElement}
 */
const tabelaEnvios = (envios, estadoCiclo) => createEl('div', {
  className: 'tabela-rolagem',
  children: [createEl('table', {
    className: 'tabela-detalhe',
    children: [
      createEl('thead', {
        children: [createEl('tr', {
          children: ['Profissional', 'Valor', 'Situação', 'Detalhe']
            .map((t, i) => createEl('th', { className: i === 1 ? 'num' : '', text: t })),
        })],
      }),
      createEl('tbody', {
        children: envios.map((e) => {
          const selo = seloDaSituacao(e, estadoCiclo);
          return createEl('tr', {
            children: [
              createEl('td', { text: e.nome || '—' }),
              createEl('td', { className: 'num', text: e.valorFinalCentavos === null ? '—' : formatMoney(e.valorFinalCentavos) }),
              createEl('td', { children: [createEl('span', { className: `nf-badge ${selo.classe}`, text: selo.texto })] }),
              createEl('td', { text: detalheDoEnvio(e) }),
            ],
          });
        }),
      }),
    ],
  })],
});

/**
 * Liga `#telaEnvios` (`#enviosResumo`, `#enviosLista`, `#btnAtualizarEnvios`).
 * @returns {EnviosView}
 */
const criarEnviosView = () => {
  const tela = byId('telaEnvios');
  const resumo = byId('enviosResumo');
  const lista = byId('enviosLista');
  const botao = /** @type {HTMLButtonElement} */ (byId('btnAtualizarEnvios'));
  /** @type {() => Promise<void>} */
  let aoAtualizar = async () => {};

  botao.addEventListener('click', async () => {
    botao.disabled = true;
    try {
      await aoAtualizar();
    } finally {
      botao.disabled = false;
    }
  });

  return Object.freeze({
    mostrar: (envios, ciclo) => {
      if (!Array.isArray(envios)) {
        tela.hidden = true;
        return;
      }
      resumo.replaceChildren(
        createEl('p', { className: 'session-sub', text: `Ciclo ${ciclo.mes ?? ''} · prazo da NF: ${ciclo.prazoNf ? formatarInstante(ciclo.prazoNf) : '—'}` }),
        createEl('p', { className: 'session-sub', text: resumoDosEnvios(envios) }),
      );
      lista.replaceChildren(envios.length
        ? tabelaEnvios(envios, String(ciclo.estado ?? ''))
        : createEl('p', { className: 'session-sub', text: 'Ninguém desta área no cadastro nem na relação publicada.' }));
      tela.hidden = false;
    },
    esconder: () => { tela.hidden = true; },
    aoAtualizar: (novo) => { aoAtualizar = novo; },
  });
};

export default criarEnviosView;
