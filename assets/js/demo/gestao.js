/**
 * @file Demonstração: lado da gestão. Usa as telas reais (área, relatório e conferência, OK,
 * envio de NF, relação publicada, desbloqueio) com o servidor simulado, na mesma ordem de
 * `app-gestao.js`.
 */

import criarAreaPicker from '../gestao/area-picker.js';
import criarDesbloqueioView from '../gestao/desbloqueio-view.js';
import criarRelatorioView from '../gestao/relatorio-view.js';
import criarPublicadoView from '../gestao/publicado-view.js';
import criarEnviosView from '../gestao/envios-view.js';
import showToast from '../ui/toast.js';
import { byId } from '../ui/dom.js';
import { ARQUIVOS_RELATORIO } from './arquivos.js';
import { MODELO_POR_AREA } from './dados.js';
import { esperar } from './prof.js';

/** @typedef {import('./dados.js').Pessoa} Pessoa */
/** @typedef {import('./servidor.js').Servidor} Servidor */
/** @typedef {import('./bastidores.js').Bastidores} Bastidores */
/** @typedef {import('./arquivos.js').ArquivoRelatorio} ArquivoRelatorio */

/** Áreas com ajuste manual ligado no `Parametros` da demonstração. */
const AREAS_COM_AJUSTE = Object.freeze(['Clínica geral']);

/**
 * @typedef {Object} GestaoDemo
 * @property {(gestor: Pessoa) => void} entrar
 * @property {(area: string) => void} escolherArea
 * @property {(nome: string) => Promise<void>} carregarRelatorio
 * @property {() => void} render
 * @property {() => void} fechar
 * @property {(input: HTMLInputElement) => import('./seletor.js').OpcoesSeletor|null} opcoesArquivo
 */

/**
 * @param {{servidor: Servidor, bastidores: Bastidores, sugerido: () => string, aoSair: () => void,
 *   alerta: {mostrar: (m: string) => void, limpar: () => void}}} deps
 * @returns {GestaoDemo}
 */
const criarGestaoDemo = ({
  servidor, bastidores, sugerido, aoSair, alerta,
}) => {
  const areas = criarAreaPicker();
  const desbloqueio = criarDesbloqueioView();
  const relatorio = criarRelatorioView();
  const publicado = criarPublicadoView();
  const envios = criarEnviosView();
  const telaGestao = byId('telaGestao');

  /** @type {Pessoa|null} */
  let gestor = null;
  /**
   * Relatório conferido: arquivo, ajustes manuais e a última conferência.
   * @type {{arquivo: ArquivoRelatorio, ajustes: Map<string, any[]>, conferencia: any}|null}
   */
  let conferido = null;

  const esconderTelas = () => {
    relatorio.fechar();
    publicado.esconder();
    envios.esconder();
  };

  /**
   * Ciclo, envios e relação publicada da área (como `carregarPublicado`).
   * @param {string} area
   */
  const carregarPublicado = (area) => {
    const ciclo = servidor.cicloGestao(area);
    if (conferido === null) relatorio.abrir(area, ciclo, MODELO_POR_AREA[area] ?? '');
    envios.mostrar(/** @type {any} */ (servidor.envios(area)), ciclo);
    publicado.mostrar(/** @type {any} */ (servidor.publicacao(area)), ciclo, Boolean(gestor?.admin));
  };

  const carregarBloqueados = () => {
    if (gestor?.admin) desbloqueio.mostrar(servidor.bloqueados());
    else desbloqueio.esconder();
  };

  areas.aoMudar((area) => {
    conferido = null;
    alerta.limpar();
    publicado.esconder();
    envios.esconder();
    if (!area) {
      relatorio.fechar();
      return;
    }
    carregarPublicado(area);
  });

  /**
   * Confere o relatório (com os ajustes atuais) e mostra a conferência.
   * @param {string} area
   */
  const conferir = async (area) => {
    if (!conferido) return;
    const atual = conferido;
    relatorio.ocupado(true);
    relatorio.status('Conferindo com o cadastro…');
    await esperar(600);
    relatorio.ocupado(false);
    if (conferido !== atual) return;
    relatorio.status('');
    atual.conferencia = servidor.conferir(atual.arquivo, atual.ajustes);
    relatorio.mostrarConferencia(atual.conferencia, AREAS_COM_AJUSTE.includes(area)
      ? {
        ajustes: atual.ajustes,
        ocupado: false,
        aoAdicionar: (nome, ajuste) => {
          atual.ajustes.set(nome, [...(atual.ajustes.get(nome) ?? []), ajuste]);
          bastidores.registrar('Conferência', `Ajuste manual: ${nome} · ${ajuste.sinal > 0 ? 'adição' : 'subtração'} · "${ajuste.justificativa}"`);
          conferir(area);
        },
        aoRemover: (nome, indice) => {
          const lista = (atual.ajustes.get(nome) ?? []).filter((_a, i) => i !== indice);
          if (lista.length) atual.ajustes.set(nome, lista); else atual.ajustes.delete(nome);
          conferir(area);
        },
      }
      : null);
  };

  relatorio.aoEscolher(async (arquivos) => {
    const area = areas.areaAtual();
    alerta.limpar();
    conferido = null;
    relatorio.ocupado(true);
    relatorio.status('Lendo o relatório…');
    await esperar(500);
    relatorio.ocupado(false);
    const arquivo = (ARQUIVOS_RELATORIO[area] ?? []).find((a) => a.nome === arquivos[0]?.name);
    if (!arquivo) {
      relatorio.status('Relatório fora do formato esperado para a área. Confira o arquivo.');
      bastidores.registrar('Log', `Log_Gestão · Upload planilha · ${area} · Relatório fora do formato`);
      return;
    }
    conferido = {
      arquivo, ajustes: new Map(), conferencia: null,
    };
    await conferir(area);
  });

  relatorio.aoPublicar(async (extras) => {
    const area = areas.areaAtual();
    if (!conferido?.conferencia || !gestor) return;
    alerta.limpar();
    relatorio.ocupado(true);
    relatorio.status('Publicando… (pode levar alguns segundos)');
    await esperar(1200);
    relatorio.ocupado(false);
    relatorio.status('');
    const resposta = servidor.publicar(area, conferido.conferencia, gestor, extras, conferido.ajustes);
    if (!resposta.ok) {
      if (resposta.codigo === 'REENVIO_SEM_JUSTIFICATIVA') relatorio.pedirExtra('justificativa');
      else if (resposta.codigo === 'PRAZO_NF_PASSOU' && gestor.admin) relatorio.pedirExtra('prazo');
      alerta.mostrar(resposta.mensagem ?? 'Não foi possível concluir.');
      return;
    }
    showToast(`Publicado (versão ${resposta.dados.versao}).`, 'success');
    conferido = null;
    carregarPublicado(area);
  });

  envios.aoAtualizar(async () => {
    const area = areas.areaAtual();
    if (!area) return;
    alerta.limpar();
    await esperar(300);
    carregarPublicado(area);
  });

  publicado.aoLiberar(async () => {
    const area = areas.areaAtual();
    if (!gestor) return;
    alerta.limpar();
    await esperar(400);
    servidor.liberarReenvio(area, gestor);
    showToast('Novo envio liberado para esta área.', 'success');
    conferido = null;
    carregarPublicado(area);
  });

  desbloqueio.aoAtualizar(async () => { carregarBloqueados(); });
  desbloqueio.aoDesbloquear(async (cpf) => {
    if (!gestor) return;
    await esperar(300);
    const { desbloqueado } = servidor.desbloquear(cpf, gestor).dados;
    showToast(desbloqueado ? 'CPF desbloqueado.' : 'Esse CPF já estava desbloqueado.', 'success');
    carregarBloqueados();
  });

  const fechar = () => {
    gestor = null;
    conferido = null;
    telaGestao.hidden = true;
    desbloqueio.esconder();
    esconderTelas();
  };

  byId('btnSairGestao').addEventListener('click', () => {
    fechar();
    bastidores.registrar('Sessão', 'Logout da gestão: a sessão é apagada no servidor');
    aoSair();
  });

  return Object.freeze({
    entrar: (g) => {
      fechar();
      gestor = g;
      byId('gestorNome').textContent = `Olá, ${g.nome}`;
      byId('gestorPerfil').textContent = g.admin ? 'Admin · todas as áreas' : 'Gestão';
      telaGestao.hidden = false;
      areas.montar(g.areas);
      carregarBloqueados();
    },
    escolherArea: (area) => {
      /** @type {HTMLElement|null} */ (byId('areasGestao').querySelector(`[data-area="${CSS.escape(area)}"]`))?.click();
    },
    carregarRelatorio: async (nome) => {
      const area = areas.areaAtual();
      const arquivo = (ARQUIVOS_RELATORIO[area] ?? []).find((a) => a.nome === nome);
      if (!arquivo) return;
      conferido = { arquivo, ajustes: new Map(), conferencia: null };
      await conferir(area);
    },
    render: () => {
      const area = areas.areaAtual();
      if (!gestor || !area) return;
      carregarPublicado(area);
      carregarBloqueados();
    },
    fechar,
    opcoesArquivo: (input) => {
      if (input.id !== 'arquivoRelatorio') return null;
      const lista = ARQUIVOS_RELATORIO[areas.areaAtual()] ?? [];
      return { itens: lista.map((a) => ({ nome: a.nome, descricao: a.descricao })), sugerido: sugerido() };
    },
  });
};

export default criarGestaoDemo;
