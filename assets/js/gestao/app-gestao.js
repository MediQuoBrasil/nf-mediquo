/**
 * @file Página da gestão (`/gestao/`): login → área → relatório (conferência e OK) → envio de NF
 * (quem já enviou) → relação publicada (geral e individual) · Admin: liberação de novo envio e desbloqueio.
 *
 * Login imediato pelo pacote cifrado da gestão (IndexedDB); o login no servidor roda em
 * segundo plano e é a autoridade (sessão, bloqueio, log). A conferência e o OK são do servidor.
 */

import { chamarApi } from '../portal/api-client.js';
import criarSessaoStore from '../portal/sessao-store.js';
import criarLoginView from '../portal/login-view.js';
import criarPacoteStore from '../portal/pacote/pacote-store.js';
import { credencialCanonica } from '../portal/pacote/cripto.js';
import { iniciarPagina, criarAlerta, mensagemDeFalha } from '../portal/pagina.js';
import criarAreaPicker from './area-picker.js';
import criarDesbloqueioView from './desbloqueio-view.js';
import criarRelatorioView from './relatorio-view.js';
import criarPublicadoView from './publicado-view.js';
import criarEnviosView from './envios-view.js';
import lerRelatorio from '../relatorio/relatorio-tipos.js';
import { aceitaAjusteManual, aplicarAjustes } from '../relatorio/ajustes.js';
import { ErroPlanilha } from '../relatorio/xlsx-reader.js';
import { byId } from '../ui/dom.js';
import showToast from '../ui/toast.js';

/**
 * @typedef {import('../portal/painel-view.js').SessaoPublica} SessaoPublica
 * @typedef {import('../portal/api-client.js').RespostaApi} RespostaApi
 * @typedef {import('./desbloqueio-view.js').Bloqueado} Bloqueado
 * @typedef {import('../relatorio/relatorio-tipos.js').RelatorioNormalizado} RelatorioNormalizado
 * @typedef {import('../relatorio/relatorio-tipos.js').AjusteRelatorio} AjusteRelatorio
 */

/**
 * Relatório conferido: o lido do arquivo (`base`), os ajustes manuais e o que foi conferido por
 * último no servidor (`relatorio` + `hash`). O OK manda exatamente `relatorio` + `hash`.
 * @typedef {Object} Conferido
 * @property {RelatorioNormalizado} base
 * @property {Map<string, AjusteRelatorio[]>} ajustes
 * @property {RelatorioNormalizado|null} relatorio
 * @property {string} hash
 * @property {{nome: string, buffer: ArrayBuffer}} principal
 * @property {Array<{nome: string, buffer: ArrayBuffer}>} anexos  Individuais do v2.
 */

const CODIGOS_SEM_SESSAO = Object.freeze(['SESSAO_INVALIDA', 'PROIBIDO']);

/** Soma máxima dos arquivos do relatório no OK (a mesma do servidor, 24_Publicacao.gs). */
const MAX_BYTES_RELATORIO = 5 * 1024 * 1024;
const CODIGOS_CREDENCIAL = Object.freeze(['CREDENCIAL_INVALIDA', 'BLOQUEADO']);

/**
 * ArrayBuffer → base64.
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
const base64DeBuffer = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
};

const iniciar = () => {
  iniciarPagina();
  const tokenStore = criarSessaoStore('gestao');
  const pacotes = criarPacoteStore('gestao');
  const alerta = criarAlerta();
  const login = criarLoginView();
  const areas = criarAreaPicker();
  const desbloqueio = criarDesbloqueioView();
  const relatorio = criarRelatorioView();
  const publicado = criarPublicadoView();
  const envios = criarEnviosView();
  const telaGestao = byId('telaGestao');

  /** @type {Promise<string>|null} */
  let token = null;
  /** @type {{nome: string, admin: boolean, areas: string[]}|null} */
  let gestor = null;
  /** @type {Record<string, {modeloRelatorio: string, ajusteManual: boolean}>} */
  let areasConfig = {};
  /** @type {Conferido|null} */
  let conferido = null;

  const sessao = async () => (await (token ?? Promise.resolve(tokenStore.ler()))) || tokenStore.ler();

  const voltarAoLogin = (mensagem) => {
    tokenStore.limpar();
    token = null;
    gestor = null;
    telaGestao.hidden = true;
    desbloqueio.esconder();
    relatorio.fechar();
    publicado.esconder();
    envios.esconder();
    login.mostrar(true);
    if (mensagem) alerta.mostrar(mensagem);
  };

  /**
   * @param {RespostaApi} resposta
   */
  const tratarRecusa = (resposta) => {
    alerta.mostrar(resposta.mensagem ?? 'Não foi possível concluir.');
    if (CODIGOS_SEM_SESSAO.includes(resposta.codigo)) voltarAoLogin();
  };

  const carregarBloqueados = async () => {
    try {
      const resposta = await chamarApi('gestao.bloqueados', {}, { sessao: await sessao(), idempotente: true });
      if (!resposta.ok) {
        tratarRecusa(resposta);
        return;
      }
      desbloqueio.mostrar(/** @type {{bloqueados: Bloqueado[]}} */ (resposta.dados).bloqueados);
    } catch (erro) {
      alerta.mostrar(mensagemDeFalha(erro));
    }
  };

  /**
   * @param {{nome: string, admin: boolean, areas: string[]}} g
   */
  const aplicarGestor = (g) => {
    const primeira = gestor === null;
    gestor = g;
    login.mostrar(false);
    byId('gestorNome').textContent = `Olá, ${g.nome}`;
    byId('gestorPerfil').textContent = g.admin ? 'Admin · todas as áreas' : 'Gestão';
    byId('faixaTesteGestao').hidden = !(pacotes.atual()?.teste);
    if (primeira) areas.montar(g.areas);
    telaGestao.hidden = false;
    if (g.admin) token?.then((t) => { if (t) carregarBloqueados(); });
    else desbloqueio.esconder();
  };

  /**
   * Ciclo e relação publicada da área, do servidor (autoridade sobre o pacote). Não apaga uma
   * conferência em curso: só reabre o relatório se nada foi escolhido enquanto carregava.
   * @param {string} area
   * @returns {Promise<void>}
   */
  const carregarPublicado = async (area) => {
    try {
      const t = await sessao();
      if (!t) return; // login recusado: quem trata é o login
      const resposta = await chamarApi('gestao.publicado', { area }, { sessao: t, idempotente: true });
      if (areas.areaAtual() !== area) return;
      if (!resposta.ok) {
        tratarRecusa(resposta);
        return;
      }
      const d = /** @type {{ciclo: Record<string, any>, publicacao: any, envios: any}} */ (resposta.dados);
      if (conferido === null) relatorio.abrir(area, d.ciclo, areasConfig[area]?.modeloRelatorio ?? '');
      envios.mostrar(d.envios ?? null, d.ciclo);
      publicado.mostrar(d.publicacao, d.ciclo, Boolean(gestor?.admin));
    } catch (erro) {
      alerta.mostrar(mensagemDeFalha(erro));
    }
  };

  areas.aoMudar((area) => {
    conferido = null;
    publicado.esconder();
    envios.esconder();
    if (!area) {
      relatorio.fechar();
      return;
    }
    const pacote = pacotes.atual();
    if (pacote?.areasConfig) areasConfig = pacote.areasConfig;
    relatorio.abrir(area, pacote?.ciclos?.[area], areasConfig[area]?.modeloRelatorio ?? '');
    carregarPublicado(area);
  });

  envios.aoAtualizar(async () => {
    const area = areas.areaAtual();
    if (!area) return;
    alerta.limpar();
    await carregarPublicado(area);
  });

  publicado.aoLiberar(async () => {
    const area = areas.areaAtual();
    alerta.limpar();
    try {
      const resposta = await chamarApi('gestao.liberarReenvio', { area }, { sessao: await sessao() });
      if (!resposta.ok) {
        tratarRecusa(resposta);
      } else {
        showToast('Novo envio liberado para esta área.', 'success');
      }
    } catch (erro) {
      alerta.mostrar(mensagemDeFalha(erro));
    }
    conferido = null;
    await carregarPublicado(area);
  });

  login.aoEnviar(async (credencial) => {
    alerta.limpar();
    login.ocupado(true);
    token = chamarApi('gestao.login', credencial).then((resposta) => {
      if (!resposta.ok) {
        if (CODIGOS_CREDENCIAL.includes(resposta.codigo)) voltarAoLogin(resposta.mensagem);
        else alerta.mostrar(resposta.mensagem ?? 'Não foi possível entrar.');
        return '';
      }
      const { sessao: t, ...publica } = /** @type {any} */ (resposta.dados);
      tokenStore.salvar(t);
      areasConfig = publica.areasConfig;
      aplicarGestor(publica);
      return t;
    }).catch((erro) => {
      alerta.mostrar(mensagemDeFalha(erro));
      return '';
    });
    try {
      const canonica = credencialCanonica(credencial.campo1, credencial.campo2);
      const aberto = canonica ? await pacotes.abrir(canonica) : null;
      if (aberto) {
        login.limpar();
        aplicarGestor(/** @type {any} */ (aberto.conteudo));
        return;
      }
      await token;
    } finally {
      login.ocupado(false);
    }
  });

  /**
   * Confere no servidor o relatório com os ajustes atuais e mostra a conferência.
   * @param {string} area
   * @returns {Promise<void>}
   */
  const conferir = async (area) => {
    if (!conferido) return;
    const atual = conferido;
    const enviado = aplicarAjustes(atual.base, atual.ajustes);
    atual.relatorio = null;
    relatorio.ocupado(true);
    relatorio.status('Conferindo com o cadastro…');
    try {
      const resposta = await chamarApi('gestao.conferir', { area, relatorio: enviado }, { sessao: await sessao() });
      if (conferido !== atual) return;
      relatorio.status('');
      if (!resposta.ok) {
        tratarRecusa(resposta);
        return;
      }
      const c = /** @type {any} */ (resposta.dados);
      atual.relatorio = enviado;
      atual.hash = c.hash;
      const cfg = areasConfig[area];
      relatorio.mostrarConferencia(c, aceitaAjusteManual(cfg?.modeloRelatorio ?? '', Boolean(cfg?.ajusteManual))
        ? {
          ajustes: atual.ajustes,
          ocupado: false,
          aoAdicionar: (nome, ajuste) => {
            atual.ajustes.set(nome, [...(atual.ajustes.get(nome) ?? []), ajuste]);
            conferir(area);
          },
          aoRemover: (nome, indice) => {
            const lista = (atual.ajustes.get(nome) ?? []).filter((_a, i) => i !== indice);
            if (lista.length) atual.ajustes.set(nome, lista); else atual.ajustes.delete(nome);
            conferir(area);
          },
        }
        : null);
    } catch (erro) {
      relatorio.status('');
      alerta.mostrar(mensagemDeFalha(erro));
    } finally {
      relatorio.ocupado(false);
    }
  };

  relatorio.aoEscolher(async (arquivos) => {
    const area = areas.areaAtual();
    alerta.limpar();
    conferido = null;
    relatorio.ocupado(true);
    try {
      relatorio.status('Lendo o relatório…');
      const lidos = await Promise.all(arquivos.map(async (a) => ({ nome: a.name, buffer: await a.arrayBuffer() })));
      if (lidos.reduce((acc, a) => acc + a.buffer.byteLength, 0) > MAX_BYTES_RELATORIO) {
        relatorio.status('Os arquivos do relatório passam de 5 MB juntos.');
        return;
      }
      let lido;
      try {
        lido = await lerRelatorio(lidos, areasConfig[area]?.modeloRelatorio ?? '', area, pacotes.atual()?.ciclos?.[area]);
      } catch (erro) {
        const mensagem = erro instanceof ErroPlanilha ? erro.message : 'Não foi possível ler o relatório.';
        relatorio.status(mensagem);
        chamarApi('gestao.registrarUpload', { area, status: mensagem.slice(0, 150) }, { sessao: await sessao() }).catch(() => {});
        return;
      }
      conferido = {
        base: lido.relatorio,
        ajustes: new Map(),
        relatorio: null,
        hash: '',
        principal: lidos.find((a) => a.nome === lido.principal),
        anexos: lidos.filter((a) => a.nome !== lido.principal),
      };
    } catch (erro) {
      relatorio.status('');
      alerta.mostrar(mensagemDeFalha(erro));
      return;
    } finally {
      relatorio.ocupado(false);
    }
    await conferir(area);
  });

  relatorio.aoPublicar(async (extras) => {
    if (!conferido || !conferido.relatorio) return;
    alerta.limpar();
    relatorio.ocupado(true);
    relatorio.status('Publicando… (pode levar alguns segundos)');
    try {
      const resposta = await chamarApi('gestao.ok', {
        area: areas.areaAtual(),
        relatorio: conferido.relatorio,
        hash: conferido.hash,
        arquivo: { nome: conferido.principal.nome, base64: base64DeBuffer(conferido.principal.buffer) },
        anexos: conferido.anexos.map((a) => ({ nome: a.nome, base64: base64DeBuffer(a.buffer) })),
        ...extras,
      }, { sessao: await sessao() });
      relatorio.status('');
      if (!resposta.ok) {
        if (resposta.codigo === 'REENVIO_SEM_JUSTIFICATIVA') relatorio.pedirExtra('justificativa');
        else if (resposta.codigo === 'PRAZO_NF_PASSOU' && gestor?.admin) relatorio.pedirExtra('prazo');
        else if (resposta.codigo === 'REENVIO_BLOQUEADO') {
          relatorio.pedirExtra('nomes', /** @type {any} */ (resposta.dados)?.nomes ?? []);
        }
        tratarRecusa(resposta);
        return;
      }
      const d = /** @type {any} */ (resposta.dados);
      showToast(d.jaPublicado ? 'Este relatório já estava publicado.' : `Publicado (versão ${d.versao}).`, 'success');
      conferido = null;
      relatorio.abrir(areas.areaAtual(), { ...d.ciclo, estado: 'ABERTO' }, areasConfig[areas.areaAtual()]?.modeloRelatorio ?? '');
      carregarPublicado(areas.areaAtual());
    } catch (erro) {
      relatorio.status('');
      alerta.mostrar(mensagemDeFalha(erro));
    } finally {
      relatorio.ocupado(false);
    }
  });

  desbloqueio.aoAtualizar(carregarBloqueados);
  desbloqueio.aoDesbloquear(async (cpf) => {
    alerta.limpar();
    try {
      const resposta = await chamarApi('gestao.desbloquear', { cpf }, { sessao: await sessao() });
      if (!resposta.ok) {
        tratarRecusa(resposta);
        return;
      }
      const { desbloqueado } = /** @type {{desbloqueado: boolean}} */ (resposta.dados);
      showToast(desbloqueado ? 'CPF desbloqueado.' : 'Esse CPF já estava desbloqueado.', 'success');
    } catch (erro) {
      alerta.mostrar(mensagemDeFalha(erro));
    }
    await carregarBloqueados();
  });

  byId('btnSairGestao').addEventListener('click', async () => {
    const t = tokenStore.ler();
    alerta.limpar();
    voltarAoLogin();
    if (t) chamarApi('auth.logout', {}, { sessao: t }).catch(() => {});
  });

  const retomar = async () => {
    const t = tokenStore.ler();
    if (!t) {
      login.mostrar(true);
      return;
    }
    token = Promise.resolve(t);
    try {
      const resposta = await chamarApi('auth.sessao', {}, { sessao: t, idempotente: true });
      const s = /** @type {SessaoPublica} */ (resposta.dados);
      if (resposta.ok && s.tipo === 'gestao') {
        const pacote = await pacotes.pronto();
        if (pacote?.areasConfig) areasConfig = pacote.areasConfig;
        aplicarGestor(s);
        return;
      }
      voltarAoLogin();
    } catch (erro) {
      alerta.mostrar(mensagemDeFalha(erro));
      login.mostrar(true);
    }
  };

  pacotes.aoAtualizar((p) => { if (p.areasConfig) areasConfig = p.areasConfig; });
  retomar().finally(() => { byId('carregando').hidden = true; });
};

iniciar();
