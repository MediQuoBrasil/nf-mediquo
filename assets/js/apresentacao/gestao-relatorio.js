/**
 * @file Apresentação: as duas etapas da gestão (enviar o relatório e publicar), com a tela real
 * da gestão (`relatorio-view.js`) e o servidor simulado. Usa sempre o relatório de exemplo.
 */

import criarRelatorioView from '../gestao/relatorio-view.js';
import criarServidor from '../demo/servidor.js';
import { ARQUIVOS_RELATORIO } from '../demo/arquivos.js';
import { GESTORES, MODELO_POR_AREA } from '../demo/dados.js';
import { byId } from '../ui/dom.js';
import { criarRegistro, interceptarArquivo } from './componentes.js';
import { AREA, CICLO, PUBLICADO_EM } from './dados.js';

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
const esperar = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** @returns {void} */
const criarGestaoRelatorio = () => {
  const registro = criarRegistro(byId('gestaoRegistro'), 'Publique o relatório para ver o que o sistema faz em seguida.');
  const servidor = criarServidor(registro);
  const view = criarRelatorioView();
  const passos = [...byId('gestaoPassos').children];
  /** @type {Record<string, any>|null} */
  let conferencia = null;

  /** @param {number} atual */
  const marcarPasso = (atual) => passos.forEach((p, i) => {
    p.classList.toggle('feito', i < atual);
    p.classList.toggle('atual', i === atual);
  });

  const abrir = () => {
    const ciclo = servidor.cicloGestao(AREA);
    view.abrir(AREA, {
      ...ciclo, prazoRelatorio: CICLO.prazoRelatorio, okEm: ciclo.okEm === null ? null : PUBLICADO_EM,
    }, MODELO_POR_AREA[AREA]);
  };

  const recomecar = () => {
    servidor.definirPublicado(AREA, false);
    conferencia = null;
    registro.limpar();
    marcarPasso(0);
    abrir();
  };

  const carregar = async () => {
    view.ocupado(true);
    view.status('Lendo o relatório…');
    await esperar(500);
    view.status('Conferindo com o cadastro…');
    await esperar(600);
    view.ocupado(false);
    view.status('');
    registro.limpar();
    conferencia = servidor.conferir(ARQUIVOS_RELATORIO[AREA][0], new Map());
    view.mostrarConferencia(/** @type {any} */ (conferencia), null);
    marcarPasso(1);
  };

  view.aoEscolher(carregar);
  view.aoPublicar(async () => {
    if (!conferencia) return;
    view.ocupado(true);
    view.status('Publicando… (pode levar alguns segundos)');
    await esperar(900);
    view.ocupado(false);
    servidor.publicar(AREA, /** @type {any} */ (conferencia), GESTORES[0], {}, new Map());
    abrir();
    byId('gestaoJanela').scrollTop = 0;
    marcarPasso(2);
  });
  interceptarArquivo((input) => {
    if (input.id !== 'arquivoRelatorio') return false;
    if (!input.disabled) carregar();
    return true;
  });
  byId('gestaoRecomecar').addEventListener('click', recomecar);
  recomecar();
};

export default criarGestaoRelatorio;
