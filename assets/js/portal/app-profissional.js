/**
 * @file Página do profissional (`/`): login → área / "Quem está acessando?" → painel.
 *
 * O token fica no sessionStorage (aba atual). Ao recarregar, a sessão é retomada
 * pelo servidor (`auth.sessao`). Sessão recusada pelo servidor → volta ao login.
 */

import { chamarApi } from './api-client.js';
import criarSessaoStore from './sessao-store.js';
import criarLoginView from './login-view.js';
import criarQuemView from './quem-view.js';
import criarPainelView from './painel-view.js';
import { iniciarPagina, criarAlerta, mensagemDeFalha } from './pagina.js';
import { byId } from '../ui/dom.js';

/**
 * @typedef {import('./painel-view.js').SessaoPublica} SessaoPublica
 * @typedef {import('./api-client.js').RespostaApi} RespostaApi
 */

/** Códigos que encerram a sessão no navegador. */
const CODIGOS_SEM_SESSAO = Object.freeze(['SESSAO_INVALIDA', 'PROIBIDO']);

/**
 * Monta a página e liga os fluxos.
 * @returns {void}
 */
const iniciar = () => {
  iniciarPagina();
  const store = criarSessaoStore('prof');
  const alerta = criarAlerta();
  const login = criarLoginView();
  const quem = criarQuemView();
  const painel = criarPainelView();

  const voltarAoLogin = () => {
    store.limpar();
    quem.fechar();
    painel.fechar();
    login.mostrar(true);
  };

  /**
   * @param {SessaoPublica} sessao
   * @returns {void}
   */
  const aplicarSessao = (sessao) => {
    login.mostrar(false);
    if (sessao.etapa === 'quem') {
      painel.fechar();
      quem.abrir(sessao.areas);
      return;
    }
    quem.fechar();
    painel.abrir(sessao);
  };

  /**
   * Recusa do servidor: mostra a mensagem e, se a sessão caiu, volta ao login.
   * @param {RespostaApi} resposta
   * @returns {void}
   */
  const tratarRecusa = (resposta) => {
    alerta.mostrar(resposta.mensagem ?? 'Não foi possível concluir.');
    if (CODIGOS_SEM_SESSAO.includes(resposta.codigo)) voltarAoLogin();
  };

  login.aoEnviar(async (credencial) => {
    alerta.limpar();
    login.ocupado(true);
    try {
      const resposta = await chamarApi('auth.login', credencial);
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

  quem.aoEscolher(async (escolha) => {
    alerta.limpar();
    quem.ocupado(true);
    try {
      const resposta = await chamarApi('auth.quem', escolha, { sessao: store.ler() });
      if (!resposta.ok) {
        tratarRecusa(resposta);
        return;
      }
      aplicarSessao(/** @type {SessaoPublica} */ (resposta.dados));
    } catch (erro) {
      alerta.mostrar(mensagemDeFalha(erro));
    } finally {
      quem.ocupado(false);
    }
  });

  painel.aoSair(async () => {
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
      if (resposta.ok) {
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
