/**
 * @file Página da gestão (`/gestao/`): login → escolha da área → (Admin) desbloqueio de CPF.
 * O upload do relatório e a conferência entram no incremento 2.
 */

import { chamarApi } from '../portal/api-client.js';
import criarSessaoStore from '../portal/sessao-store.js';
import criarLoginView from '../portal/login-view.js';
import { iniciarPagina, criarAlerta, mensagemDeFalha } from '../portal/pagina.js';
import criarAreaPicker from './area-picker.js';
import criarDesbloqueioView from './desbloqueio-view.js';
import { byId } from '../ui/dom.js';
import showToast from '../ui/toast.js';

/**
 * @typedef {import('../portal/painel-view.js').SessaoPublica} SessaoPublica
 * @typedef {import('../portal/api-client.js').RespostaApi} RespostaApi
 * @typedef {import('./desbloqueio-view.js').Bloqueado} Bloqueado
 */

/** Códigos que encerram a sessão no navegador. */
const CODIGOS_SEM_SESSAO = Object.freeze(['SESSAO_INVALIDA', 'PROIBIDO']);

/**
 * Monta a página e liga os fluxos.
 * @returns {void}
 */
const iniciar = () => {
  iniciarPagina();
  const store = criarSessaoStore('gestao');
  const alerta = criarAlerta();
  const login = criarLoginView();
  const areas = criarAreaPicker();
  const desbloqueio = criarDesbloqueioView();
  const telaGestao = byId('telaGestao');

  const voltarAoLogin = () => {
    store.limpar();
    telaGestao.hidden = true;
    desbloqueio.esconder();
    login.mostrar(true);
  };

  /**
   * @param {RespostaApi} resposta
   * @returns {void}
   */
  const tratarRecusa = (resposta) => {
    alerta.mostrar(resposta.mensagem ?? 'Não foi possível concluir.');
    if (CODIGOS_SEM_SESSAO.includes(resposta.codigo)) voltarAoLogin();
  };

  const carregarBloqueados = async () => {
    try {
      const resposta = await chamarApi('gestao.bloqueados', {}, { sessao: store.ler(), idempotente: true });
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
   * @param {SessaoPublica} sessao
   * @returns {void}
   */
  const aplicarSessao = (sessao) => {
    login.mostrar(false);
    byId('gestorNome').textContent = `Olá, ${sessao.nome}`;
    byId('gestorPerfil').textContent = sessao.admin ? 'Admin · todas as áreas' : 'Gestão';
    areas.montar(sessao.areas);
    telaGestao.hidden = false;
    if (sessao.admin) {
      carregarBloqueados();
    } else {
      desbloqueio.esconder();
    }
  };

  login.aoEnviar(async (credencial) => {
    alerta.limpar();
    login.ocupado(true);
    try {
      const resposta = await chamarApi('gestao.login', credencial);
      if (!resposta.ok) {
        alerta.mostrar(resposta.mensagem ?? 'Não foi possível entrar.');
        return;
      }
      const { sessao, ...publica } = /** @type {{sessao: string} & SessaoPublica} */ (resposta.dados);
      store.salvar(sessao);
      login.limpar();
      aplicarSessao(publica);
    } catch (erro) {
      alerta.mostrar(mensagemDeFalha(erro));
    } finally {
      login.ocupado(false);
    }
  });

  desbloqueio.aoAtualizar(carregarBloqueados);
  desbloqueio.aoDesbloquear(async (cpf) => {
    alerta.limpar();
    try {
      const resposta = await chamarApi('gestao.desbloquear', { cpf }, { sessao: store.ler() });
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
    const token = store.ler();
    alerta.limpar();
    voltarAoLogin();
    try {
      await chamarApi('auth.logout', {}, { sessao: token });
    } catch (_erro) {
      // A sessão expira sozinha no servidor; o token já saiu do navegador.
    }
  });

  const retomar = async () => {
    const token = store.ler();
    if (!token) {
      login.mostrar(true);
      return;
    }
    try {
      const resposta = await chamarApi('auth.sessao', {}, { sessao: token, idempotente: true });
      if (resposta.ok && /** @type {SessaoPublica} */ (resposta.dados).tipo === 'gestao') {
        aplicarSessao(/** @type {SessaoPublica} */ (resposta.dados));
        return;
      }
      voltarAoLogin();
    } catch (erro) {
      alerta.mostrar(mensagemDeFalha(erro));
      login.mostrar(true);
    }
  };

  retomar().finally(() => { byId('carregando').hidden = true; });
};

iniciar();
