/**
 * @file Apresentação: o ciclo de exemplo (Psicologia, Dezembro/2026). Pessoas, valores e notas
 * são fictícios; datas, horários e textos seguem as regras do sistema em produção.
 * Acompanhamento da gestão e e-mail ao financeiro usam os mesmos fatos, para contar uma história só.
 */

import { formatMoney } from '../core/money-utils.js';
import { MARCOS, instanteSp } from '../demo/dados.js';

/** @typedef {import('../gestao/envios-view.js').EnvioNfGestao} EnvioNfGestao */

export const AREA = 'Psicologia';
export const PUBLICADO_EM = instanteSp('2026-12-21T16:40');
export const FIM_JANELA = instanteSp('2026-12-31T23:59');

/** Ciclo com os prazos do cronograma em produção (relatório até 23/12 às 23:59). */
export const CICLO = Object.freeze({ ...MARCOS, prazoRelatorio: instanteSp('2026-12-23T23:59') });

/**
 * @typedef {Object} FatoNf
 * @property {string} em         `aaaa-mm-ddTHH:MM`.
 * @property {'TRAVADA'|'ENVIADA'} situacao
 * @property {string} numero
 * @property {string} [quem]
 */

/**
 * @typedef {Object} ProfissionalExemplo
 * @property {string} nome
 * @property {number|null} valorCentavos  null = fora da relação publicada.
 * @property {FatoNf[]} fatos             Em ordem.
 */

/** @type {ReadonlyArray<ProfissionalExemplo>} */
const PROFISSIONAIS = Object.freeze([
  {
    nome: 'Ana Ribeiro',
    valorCentavos: 333000,
    fatos: [
      { em: '2026-12-22T14:10', situacao: 'TRAVADA', numero: '26' },
      {
        em: '2026-12-22T15:00', situacao: 'ENVIADA', numero: '27', quem: 'Profissional',
      },
    ],
  },
  {
    nome: 'Bruno Carvalho',
    valorCentavos: 264000,
    fatos: [{
      em: '2026-12-22T09:14', situacao: 'ENVIADA', numero: '118', quem: 'Profissional',
    }],
  },
  {
    nome: 'Camila Duarte',
    valorCentavos: 198000,
    fatos: [{
      em: '2026-12-22T11:02', situacao: 'ENVIADA', numero: '57', quem: 'Contabilidade',
    }],
  },
  {
    nome: 'Daniel Freitas',
    valorCentavos: 412000,
    fatos: [
      { em: '2026-12-23T10:40', situacao: 'TRAVADA', numero: '45' },
      {
        em: '2026-12-24T09:20', situacao: 'ENVIADA', numero: '46', quem: 'Profissional',
      },
    ],
  },
  { nome: 'Eduarda Gomes', valorCentavos: 150000, fatos: [] },
  {
    nome: 'Felipe Hartmann',
    valorCentavos: 285000,
    fatos: [{
      em: '2026-12-23T13:25', situacao: 'ENVIADA', numero: '9', quem: 'Contabilidade',
    }],
  },
  { nome: 'Helena Ito', valorCentavos: 0, fatos: [] },
  {
    nome: 'Juliana Moraes',
    valorCentavos: 310000,
    fatos: [{
      em: '2026-12-26T12:37', situacao: 'ENVIADA', numero: '31', quem: 'Profissional',
    }],
  },
  {
    nome: 'Lucas Nogueira',
    valorCentavos: 176000,
    fatos: [{
      em: '2026-12-29T10:05', situacao: 'ENVIADA', numero: '12', quem: 'Contabilidade',
    }],
  },
  { nome: 'Marina Prado', valorCentavos: null, fatos: [] },
]);

/**
 * Situação de cada profissional num instante, no formato da tela da gestão.
 * @param {number} instante
 * @returns {EnvioNfGestao[]}
 */
export const enviosEm = (instante) => PROFISSIONAIS.map((p) => {
  const base = {
    nome: p.nome, valorFinalCentavos: p.valorCentavos, recebidaEm: null, janela: '', quem: '', numero: '',
  };
  if (!p.valorCentavos) return { ...base, situacao: 'SEM_VALOR' };
  const fato = p.fatos.filter((f) => instanteSp(f.em) <= instante).at(-1);
  if (!fato) return { ...base, situacao: 'PENDENTE' };
  const recebidaEm = instanteSp(fato.em);
  return {
    ...base,
    situacao: fato.situacao,
    recebidaEm,
    numero: fato.numero,
    quem: fato.quem ?? '',
    janela: recebidaEm <= CICLO.prazoNf ? 'NO_PRAZO' : 'ATRASO',
  };
});

/**
 * Nome do arquivo da NF, como o sistema grava no Drive e anexa ao e-mail.
 * @param {EnvioNfGestao} e
 * @returns {string}
 */
export const nomeDaNf = (e) => `${e.nome.split(' ')[0].toUpperCase()} - NF ${e.numero} - ${formatMoney(e.valorFinalCentavos ?? 0).replace('R$ ', '')}.pdf`;

/**
 * Nome do PDF individual dentro do ZIP.
 * @param {EnvioNfGestao} e
 * @returns {string}
 */
export const nomeDoIndividual = (e) => `${e.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()} - Dezembro 2026.pdf`;
