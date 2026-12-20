/**
 * @file Painel do profissional (spec §6 e §8.2): situação da área escolhida, upload no topo
 * e, abaixo, valor final, ajustes com justificativa e o detalhe (dias no v1/v2; plantões no Pega Plantão;
 * resumo no v3).
 * Todo texto vindo de planilha entra por `textContent` (via createEl).
 */

import { byId, createEl } from '../ui/dom.js';
import { formatMoney } from '../core/money-utils.js';
import { formatarInstante, situacaoDaArea } from './situacao.js';
import blocoQuarentena from './quarentena-view.js';

/**
 * @typedef {Object} SessaoPublica
 * @property {'prof'|'gestao'} tipo
 * @property {string} nome
 * @property {string[]} areas
 * @property {boolean} admin
 * @property {string} etapa
 * @property {string} area
 * @property {string} quem
 */

/**
 * @typedef {Object} AreaDoPainel
 * @property {string} area
 * @property {string} nome
 * @property {{nomeRelatorio: string, totalCentavos: number,
 *   ajustes: Array<{sinal: number, valorCentavos: number, justificativa: string}>,
 *   valorFinalCentavos: number, detalhe: {tipo: string, linhas: Array<Record<string, any>>},
 *   justificativas: {adicoes: string[], subtracoes: string[]}}|null} valores
 * @property {{recebidaEm: number|null, numero: string, janela: string}|null} nf
 * @property {{numero: string, desde: number|null, frentes?: string[],
 *   erros?: import('./erros-nf.js').ErroNf[]}|null} trava  `frentes`/`erros`: da NF em quarentena.
 */

/**
 * @typedef {Object} EstadoPainel
 * @property {string} nome
 * @property {string} quem
 * @property {AreaDoPainel} area
 * @property {import('./situacao.js').CicloPublico|undefined} ciclo
 * @property {number} agora    Relógio do ciclo.
 * @property {boolean} teste
 */

/**
 * @typedef {Object} PainelView
 * @property {(tratador: () => Promise<void>) => void} aoSair
 * @property {(estado: EstadoPainel) => import('./situacao.js').Situacao} mostrar
 * @property {() => void} fechar
 * @property {() => HTMLElement} slotUpload
 */

/**
 * Colunas e células por tipo de detalhe: dias (v1/v2), plantões (Pega Plantão), resumo (v3).
 * `num`: índice da primeira coluna alinhada à direita.
 */
/** @type {Readonly<Record<string, {cab: string[], num: number, celulas: (l: Record<string, any>) => string[]}>>} */
const COLUNAS_DETALHE = Object.freeze({
  plantoes: {
    cab: ['Início', 'Fim', 'Duração', 'Valor'],
    num: 1,
    celulas: (l) => [l.inicio, l.fim, l.duracao, formatMoney(l.valorCentavos)],
  },
  dias: {
    cab: ['Data', 'Dia', 'Horas', 'R$/hora', 'Valor'],
    num: 2,
    celulas: (l) => [String(l.data).split('-').reverse().join('/'), l.diaSemana, String(l.horas).replace('.', ','),
      formatMoney(l.valorHoraCentavos), formatMoney(l.valorCentavos)],
  },
  resumo: {
    cab: ['Horas pagas', 'Valor das horas', 'Marketplace', 'Atendimentos'],
    num: 0,
    celulas: (l) => [String(l.horas).replace('.', ','), formatMoney(l.valorHorasCentavos),
      formatMoney(l.valorMarketplaceCentavos), String(l.atendimentos)],
  },
});

/** Título do bloco recolhível por tipo de detalhe. */
const TITULO_DETALHE = Object.freeze({
  plantoes: (n) => `Plantões (${n})`,
  dias: () => 'Dias da vigência',
  resumo: () => 'Resumo da vigência',
});

/**
 * Tabela do detalhe.
 * @param {{tipo: string, linhas: Array<Record<string, any>>}} detalhe
 * @returns {HTMLElement}
 */
const tabelaDetalhe = (detalhe) => {
  const cols = COLUNAS_DETALHE[detalhe.tipo] ?? COLUNAS_DETALHE.dias;
  const { cab } = cols;
  const linhas = detalhe.linhas.map((l) => createEl('tr', {
    className: l.destaque ? 'linha-destaque' : '',
    children: cols.celulas(l).map((t, i) => createEl('td', { className: i >= cols.num ? 'num' : '', text: String(t ?? '') })),
  }));
  return createEl('div', {
    className: 'tabela-rolagem',
    children: [createEl('table', {
      className: 'tabela-detalhe',
      children: [
        createEl('thead', {
          children: [createEl('tr', {
            children: cab.map((t, i) => createEl('th', { className: i >= cols.num ? 'num' : '', text: t })),
          })],
        }),
        createEl('tbody', { children: linhas }),
      ],
    })],
  });
};

/**
 * Bloco de valores (como a aba individual). Também usado na relação publicada da gestão.
 * @param {NonNullable<AreaDoPainel['valores']>} v
 * @returns {HTMLElement}
 */
export const blocoValores = (v) => {
  const ajustes = v.ajustes.map((a) => createEl('li', {
    text: `${a.sinal > 0 ? 'Adição' : 'Subtração'}: ${formatMoney(a.valorCentavos)}`
      + `${a.justificativa ? ` · ${a.justificativa}` : ''}`,
  }));
  const justificativas = [...v.justificativas.adicoes, ...v.justificativas.subtracoes].map((j) => createEl('li', { text: j }));
  return createEl('div', {
    className: 'valores',
    children: [
      createEl('p', { className: 'valor-rotulo', text: 'Valor final da NF' }),
      createEl('p', { className: 'valor-final', text: formatMoney(v.valorFinalCentavos) }),
      createEl('p', { className: 'session-sub', text: `Valor total da vigência: ${formatMoney(v.totalCentavos)}` }),
      ajustes.length ? createEl('ul', { className: 'lista-simples', children: ajustes }) : null,
      justificativas.length ? createEl('p', { className: 'field-label', text: 'Justificativas' }) : null,
      justificativas.length ? createEl('ul', { className: 'lista-simples', children: justificativas }) : null,
      createEl('details', {
        className: 'detalhe',
        children: [
          createEl('summary', { text: (TITULO_DETALHE[v.detalhe.tipo] ?? TITULO_DETALHE.dias)(v.detalhe.linhas.length) }),
          tabelaDetalhe(v.detalhe),
        ],
      }),
    ],
  });
};

/**
 * Mensagem principal por situação.
 * @param {import('./situacao.js').Situacao} s
 * @param {EstadoPainel} e
 * @returns {{titulo: string, texto: string}}
 */
const mensagem = (s, e) => {
  const c = e.ciclo;
  const prazo = c ? formatarInstante(c.prazoNf) : '';
  switch (s) {
    case 'TRAVADO':
      return {
        titulo: `Envie a NF ${e.area.trava?.numero || ''} cancelada`,
        texto: `A sua NF${e.area.trava?.numero ? ` ${e.area.trava.numero}` : ''} tem erro. Por isso, ela ficou parada (em quarentena) `
          + 'e não segue para pagamento. Veja abaixo cada erro e o que fazer.',
      };
    case 'AGUARDANDO':
      return {
        titulo: 'Aguarde a finalização do relatório financeiro',
        texto: c ? `Ciclo ${c.mes} · vigência ${c.vigencia}.` : '',
      };
    case 'SEM_VALOR':
      return { titulo: 'Sem valor a receber neste ciclo', texto: c ? `Ciclo ${c.mes}. Dúvidas: procure a gestão.` : '' };
    case 'NF_ACEITA':
      return {
        titulo: `NF recebida em ${e.area.nf?.recebidaEm ? formatarInstante(e.area.nf.recebidaEm) : ''}`,
        texto: `NF ${e.area.nf?.numero || ''} · pagamento previsto: ${c?.pagamento ?? ''}.`,
      };
    case 'PENDENTE':
      return {
        titulo: `Envie sua NF até ${prazo}`,
        texto: `Ciclo ${c?.mes} · vigência ${c?.vigencia} · pagamento previsto: ${c?.pagamento}.`,
      };
    default:
      return {
        titulo: `Prazo encerrado em ${prazo}`,
        texto: `A NF enviada agora fica para depois do pagamento regular (${c?.pagamento}). Envie o quanto antes.`,
      };
  }
};

/**
 * Liga `#telaPainel`.
 * @returns {PainelView}
 */
const criarPainelView = () => {
  const tela = byId('telaPainel');
  const nome = byId('painelNome');
  const detalhe = byId('painelDetalhe');
  const titulo = byId('painelTitulo');
  const texto = byId('painelTexto');
  const upload = byId('painelUpload');
  const erros = byId('painelErros');
  const valores = byId('painelValores');
  const faixaTeste = byId('faixaTeste');
  /** @type {() => Promise<void>} */
  let tratador = async () => {};
  byId('btnSair').addEventListener('click', () => { tratador(); });

  return Object.freeze({
    aoSair: (novo) => { tratador = novo; },
    mostrar: (e) => {
      const s = situacaoDaArea(e.area, e.ciclo, e.agora);
      const m = mensagem(s, e);
      nome.textContent = `Olá, ${e.nome}`;
      detalhe.textContent = `${e.area.area} · acesso como ${e.quem}`;
      titulo.textContent = m.titulo;
      texto.textContent = m.texto;
      tela.setAttribute('data-estado', s === 'PENDENTE_ATRASO' || s === 'TRAVADO' ? 'atraso' : s.toLowerCase());
      const quarentena = s === 'TRAVADO' && e.area.trava ? blocoQuarentena(e.area.trava) : null;
      erros.replaceChildren(...(quarentena ? [quarentena] : []));
      erros.hidden = quarentena === null;
      upload.hidden = !['TRAVADO', 'PENDENTE', 'PENDENTE_ATRASO'].includes(s);
      const mostrarValores = e.area.valores && !['AGUARDANDO', 'SEM_VALOR'].includes(s);
      valores.replaceChildren(...(mostrarValores ? [blocoValores(e.area.valores)] : []));
      faixaTeste.hidden = !e.teste;
      tela.hidden = false;
      return s;
    },
    fechar: () => { tela.hidden = true; },
    slotUpload: () => upload,
  });
};

export default criarPainelView;
