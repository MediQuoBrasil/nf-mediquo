/**
 * @file Bloco "o que está errado na sua NF" (situação TRAVADO).
 *
 * Fica na tela enquanto a trava existir (vem do servidor com o painel), então o profissional
 * vê os erros mesmo depois de recarregar a página. Linguagem curta e direta: uma ideia por frase,
 * cada erro numerado, e em cada campo "Como está na sua nota" e "Como é o correto".
 * Todo texto entra por `textContent` (via createEl).
 */

import { createEl } from '../ui/dom.js';
import { formatBasisPoints } from '../core/money-utils.js';
import {
  COFINS, CSLL, IRRF, ISS_RETENTION_CITY, PIS, TOTAL_RETENCOES,
} from '../config/tributos.js';

/** @typedef {import('./erros-nf.js').ErroNf} ErroNf */
/** @typedef {import('./erros-nf.js').CampoComErro} CampoComErro */

/**
 * @typedef {Object} TravaComErros
 * @property {string} numero      Número da NF em quarentena.
 * @property {string[]} [frentes] Frentes com erro.
 * @property {ErroNf[]} [erros]   Detalhe por frente.
 */

/**
 * "3,00%" → "3%", "1,50%" → "1,5%".
 * @param {number} basisPoints
 * @returns {string}
 */
const percentual = (basisPoints) => formatBasisPoints(basisPoints).replace(/,?0+%$/, '%');

const ALIQUOTAS = [PIS, COFINS, CSLL, IRRF].map((t) => `${t.label} ${percentual(t.basisPoints)}`);
const REGRA_IMPOSTOS = `${ALIQUOTAS.slice(0, -1).join(', ')} e ${ALIQUOTAS[ALIQUOTAS.length - 1]}. `
  + `Somados, dão ${percentual(TOTAL_RETENCOES.basisPoints)}.`;

/**
 * Título e explicação de cada frente (o detalhe de cada campo vem guardado com a NF).
 * @type {Readonly<Record<string, {titulo: string, explicacao: string}>>}
 */
const TEXTO_DA_FRENTE = Object.freeze({
  Tomador: {
    titulo: 'Erro nos dados do tomador',
    explicacao: 'O tomador é a empresa que contratou o seu serviço. Na nota, o tomador precisa ser a MediQuo. '
      + 'Cada dado abaixo precisa ficar igual ao correto.',
  },
  'Competência': {
    titulo: 'Erro na competência (mês do serviço)',
    explicacao: 'A competência é o mês em que o serviço foi feito. '
      + 'Ela precisa ser do mesmo mês e do mesmo ano da data de emissão da nota.',
  },
  Impostos: {
    titulo: 'Erro nos impostos federais retidos',
    explicacao: `Os impostos federais retidos na nota precisam ter o valor correto. Eles são calculados sobre o valor do serviço: ${REGRA_IMPOSTOS}`,
  },
  ISS: {
    titulo: 'Erro na retenção do ISS',
    explicacao: `Se o CNPJ da sua empresa tem endereço em ${ISS_RETENTION_CITY.display}, o ISS precisa estar retido na nota. `
      + 'Se o endereço é em qualquer outra cidade, o ISS não pode estar retido.',
  },
  Valor: {
    titulo: 'Erro no valor da nota fiscal',
    explicacao: 'O valor do serviço na nota precisa ser igual ao valor final do seu ciclo. Até os centavos precisam ser iguais.',
  },
});

const SEM_DETALHE = 'Os detalhes deste erro não ficaram guardados. Se tiver dúvida, fale com a gestão.';

/**
 * Uma linha "Rótulo: valor".
 * @param {string} rotulo
 * @param {string} valor
 * @param {'nota'|'correto'} tipo
 * @returns {HTMLElement}
 */
const linha = (rotulo, valor, tipo) => createEl('p', {
  className: `erro-linha erro-linha-${tipo}`,
  children: [
    createEl('span', { className: 'erro-linha-rotulo', text: `${rotulo} ` }),
    createEl('span', { className: 'erro-linha-valor', text: valor }),
  ],
});

/**
 * @param {CampoComErro} c
 * @returns {HTMLElement}
 */
const blocoCampo = (c) => createEl('div', {
  className: 'erro-campo',
  children: [
    createEl('p', { className: 'erro-campo-nome', text: c.campo }),
    linha('Como está na sua nota:', c.naNota, 'nota'),
    linha('Como é o correto:', c.correto, 'correto'),
  ],
});

/**
 * Um erro numerado ("1 - Erro nos dados do tomador").
 * @param {string} frente
 * @param {number} indice
 * @param {ErroNf|undefined} erro
 * @returns {HTMLElement}
 */
const blocoErro = (frente, indice, erro) => {
  const texto = TEXTO_DA_FRENTE[frente] ?? { titulo: `Erro em ${frente}`, explicacao: '' };
  const campos = erro?.campos ?? [];
  return createEl('li', {
    className: 'erro-nf',
    children: [
      createEl('h3', { className: 'erro-nf-titulo', text: `${indice + 1} - ${texto.titulo}` }),
      texto.explicacao ? createEl('p', { className: 'erro-nf-explicacao', text: texto.explicacao }) : null,
      ...(campos.length ? campos.map(blocoCampo) : [createEl('p', { className: 'erro-nf-explicacao', text: SEM_DETALHE })]),
    ],
  });
};

/**
 * Passo a passo para sair da quarentena.
 * @param {string} numero
 * @returns {HTMLElement}
 */
const blocoPassos = (numero) => {
  const nf = numero ? `NF ${numero}` : 'NF com erro';
  return createEl('div', {
    className: 'quarentena-passos',
    children: [
      createEl('h3', { className: 'erro-nf-titulo', text: 'O que fazer agora' }),
      createEl('ol', {
        children: [
          `Cancele a ${nf} no site da prefeitura.`,
          'Envie aqui o PDF dessa nota cancelada.',
          'Emita uma nota nova, já com as correções acima.',
          'Envie aqui a nota nova.',
        ].map((t) => createEl('li', { text: t })),
      }),
    ],
  });
};

/**
 * Bloco com os erros da NF em quarentena, ou null se não houver o que mostrar
 * (trava antiga cuja NF não foi encontrada).
 * @param {TravaComErros} trava
 * @returns {HTMLElement|null}
 */
const blocoQuarentena = (trava) => {
  const erros = trava.erros ?? [];
  const frentes = trava.frentes?.length ? trava.frentes : erros.map((e) => e.frente);
  if (frentes.length === 0) return null;
  const total = frentes.length === 1 ? 'Encontramos 1 erro.' : `Encontramos ${frentes.length} erros.`;
  return createEl('section', {
    className: 'quarentena',
    attrs: { 'aria-label': 'Erros da NF em quarentena' },
    children: [
      createEl('h3', { className: 'quarentena-titulo', text: `O que está errado na NF ${trava.numero || ''}`.trim() }),
      createEl('p', { className: 'erro-nf-explicacao', text: `${total} Veja cada um abaixo.` }),
      createEl('ol', {
        className: 'erros-nf',
        children: frentes.map((f, i) => blocoErro(f, i, erros.find((e) => e.frente === f))),
      }),
      blocoPassos(trava.numero),
    ],
  });
};

export default blocoQuarentena;
