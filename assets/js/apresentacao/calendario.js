/**
 * @file Apresentação: o ciclo dia a dia (cronograma "vigência 21 a 20" em produção).
 */

import { byId, createEl } from '../ui/dom.js';

/**
 * @typedef {Object} Marco
 * @property {string} dia
 * @property {string} titulo
 * @property {string} gestao
 * @property {string} profissional
 * @property {string} financeiro
 */

/** @type {ReadonlyArray<Marco>} */
const MARCOS_CICLO = Object.freeze([
  {
    dia: '20/12',
    titulo: 'Fecha a vigência',
    gestao: 'Prepara o relatório de horas de 21/11 a 20/12.',
    profissional: 'Vê no portal que o relatório está sendo finalizado.',
    financeiro: 'Nada a fazer.',
  },
  {
    dia: '21 a 23/12',
    titulo: 'Relatório publicado',
    gestao: 'Envia a planilha, confere os totais e publica. O limite é 23/12.',
    profissional: 'Recebe o primeiro WhatsApp, abre o relatório e já pode enviar a nota.',
    financeiro: 'Nada a fazer.',
  },
  {
    dia: '22 a 25/12',
    titulo: 'Lembretes às 8h',
    gestao: 'Acompanha pela tela quem já enviou. Não precisa cobrar ninguém.',
    profissional: 'Quem não enviou recebe um lembrete por dia. A contabilidade também, quando está no cadastro.',
    financeiro: 'Nada a fazer.',
  },
  {
    dia: '26/12, até 18h',
    titulo: 'Último dia',
    gestao: 'Acompanha os pendentes.',
    profissional: 'Quem falta recebe o lembrete das 8h e o último aviso às 12h e às 16h.',
    financeiro: 'Nada a fazer.',
  },
  {
    dia: '26/12, 18h01',
    titulo: 'E-mail ao financeiro',
    gestao: 'Nada a fazer.',
    profissional: 'O portal passa a marcar a nota como atrasada.',
    financeiro: 'Recebe um e-mail por área em nfe@mediquo.com.br, com notas, planilha, relatórios e a lista de quem falta.',
  },
  {
    dia: '27 a 31/12',
    titulo: 'Notas em atraso',
    gestao: 'Continua vendo quem falta.',
    profissional: 'Ainda pode enviar até 23h50 do dia 31, fora do pagamento regular.',
    financeiro: 'Às 23h59 do dia 31, recebe as atrasadas num e-mail separado, se houver alguma.',
  },
  {
    dia: '10/01',
    titulo: 'Pagamento',
    gestao: 'Nada a fazer.',
    profissional: 'Recebe o pagamento das notas enviadas no prazo.',
    financeiro: 'Paga com as notas do dia 26 em mãos.',
  },
]);

/** @returns {void} */
const criarCalendario = () => {
  const lista = byId('calMarcos');
  const botoes = MARCOS_CICLO.map((m, i) => {
    const botao = createEl('button', {
      className: 'cal-marco',
      attrs: { type: 'button' },
      children: [createEl('strong', { text: m.dia }), createEl('span', { text: m.titulo })],
    });
    botao.addEventListener('click', () => escolher(i));
    return botao;
  });
  /** @param {number} indice */
  function escolher(indice) {
    const m = MARCOS_CICLO[indice];
    botoes.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === indice));
      b.classList.toggle('passado', i < indice);
    });
    byId('calGestao').textContent = m.gestao;
    byId('calProfissional').textContent = m.profissional;
    byId('calFinanceiro').textContent = m.financeiro;
  }
  lista.replaceChildren(...botoes.map((b) => createEl('li', { children: [b] })));
  escolher(4);
};

export default criarCalendario;
