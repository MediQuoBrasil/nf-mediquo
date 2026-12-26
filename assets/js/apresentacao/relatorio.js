/**
 * @file Apresentação: o relatório que cada profissional vê no portal (bloco real do painel).
 */

import { blocoValores } from '../portal/painel-view.js?v=13';
import { RELATORIOS } from '../demo/dados.js';
import { valorFinal } from '../demo/servidor.js';
import { byId } from '../ui/dom.js';
import { AREA } from './dados.js';

/** @returns {void} */
const criarRelatorio = () => {
  const linha = RELATORIOS[AREA][0];
  const bloco = blocoValores(/** @type {any} */ ({
    ...linha, valorFinalCentavos: valorFinal(linha), justificativas: { adicoes: [], subtracoes: [] },
  }));
  bloco.querySelector('details')?.setAttribute('open', '');
  byId('relatorioProf').replaceChildren(bloco);
};

export default criarRelatorio;
