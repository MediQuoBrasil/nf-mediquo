/**
 * @file Demonstração do Portal de NF (`/demo/`): telas reais do portal com um servidor simulado.
 * Nada é enviado: o login, os PDFs e os relatórios são fictícios e ficam na memória da aba.
 *
 * Peças: roteiro do apresentador (passos, nota, "Nos bastidores"), troca de portal
 * (profissional × gestão), relógio do ciclo e seletor de arquivo simulado.
 */

import criarLoginView from '../portal/login-view.js';
import initTheme from '../ui/theme.js';
import { byId, createEl } from '../ui/dom.js';
import criarBastidores from './bastidores.js';
import criarServidor from './servidor.js';
import criarProfDemo, { esperar } from './prof.js';
import criarGestaoDemo from './gestao.js';
import criarRoteiro from './roteiro.js';
import instalarSeletor from './seletor.js';
import {
  ATALHOS_LOGIN, GESTORES, MOMENTOS, PROFISSIONAIS,
} from './dados.js';

/** @typedef {'prof'|'gestao'} Portal */

/** Cabeçalho, rodapé e endereço de cada portal (os mesmos das páginas reais). */
const PORTAIS = Object.freeze({
  prof: {
    titulo: 'Portal de NF', sub: 'Valores do ciclo e envio da nota fiscal.', rodape: 'MediQuo · Portal de NF', endereco: 'nf-mediquo.vercel.app/',
  },
  gestao: {
    titulo: 'Gestão · Portal de NF', sub: 'Relatórios do ciclo e acessos.', rodape: 'MediQuo · Portal de NF · Gestão', endereco: 'nf-mediquo.vercel.app/gestao/',
  },
});

const CHAVE_PAINEL_OCULTO = 'portalnf.demo.painelOculto';

/**
 * Banner `#alerta` (como `criarAlerta` do portal, sem o cliente da API).
 * @returns {{mostrar: (m: string) => void, limpar: () => void}}
 */
const criarAlerta = () => {
  const el = byId('alerta');
  return Object.freeze({
    mostrar: (mensagem) => {
      el.textContent = mensagem;
      el.hidden = false;
    },
    limpar: () => {
      el.hidden = true;
      el.textContent = '';
    },
  });
};

/**
 * Mostra/oculta o painel do apresentador (lembra a escolha na aba).
 * @param {boolean} [forcar]
 */
const alternarPainel = (forcar) => {
  const oculto = forcar ?? !document.body.classList.contains('demo-painel-oculto');
  document.body.classList.toggle('demo-painel-oculto', oculto);
  byId('demoAlternar').textContent = oculto ? 'Mostrar roteiro' : 'Ocultar roteiro';
  try { sessionStorage.setItem(CHAVE_PAINEL_OCULTO, oculto ? '1' : ''); } catch (_e) { /* só memória */ }
};

const iniciar = () => {
  byId('yearFooter').textContent = String(new Date().getFullYear());
  initTheme(byId('themeToggle'), { moon: document.getElementById('iconMoon'), sun: document.getElementById('iconSun') });

  const bastidores = criarBastidores();
  const servidor = criarServidor(bastidores);
  const alerta = criarAlerta();
  const login = criarLoginView();
  /** @type {Portal} */
  let portal = 'prof';
  /** @type {() => string} Preenchido quando o roteiro existe. */
  let sugerido = () => '';

  const credenciais = byId('demoCredenciais');
  const seletorMomento = /** @type {HTMLSelectElement} */ (byId('demoMomento'));

  /** Atalhos de login do portal atual. */
  const montarCredenciais = () => {
    credenciais.replaceChildren(
      createEl('p', { className: 'demo-rotulo', text: 'Demonstração · clique para preencher' }),
      ...ATALHOS_LOGIN[portal].map((a) => {
        const botao = createEl('button', { className: 'demo-chip', text: a.rotulo, attrs: { type: 'button' } });
        botao.addEventListener('click', () => {
          /** @type {HTMLInputElement} */ (byId('campo1')).value = a.campo1;
          /** @type {HTMLInputElement} */ (byId('campo2')).value = a.campo2;
          byId('btnEntrar').focus();
        });
        return botao;
      }),
    );
  };

  const voltarAoLogin = () => {
    login.limpar();
    login.mostrar(true);
  };

  const prof = criarProfDemo({
    servidor, bastidores, alerta, sugerido: () => sugerido(), aoSair: voltarAoLogin,
  });
  const gestao = criarGestaoDemo({
    servidor, bastidores, alerta, sugerido: () => sugerido(), aoSair: voltarAoLogin,
  });

  /**
   * Troca o portal visível e volta para o login dele.
   * @param {Portal} novo
   */
  const irParaPortal = (novo) => {
    portal = novo;
    const p = PORTAIS[novo];
    byId('demoTitulo').textContent = p.titulo;
    byId('demoSubtitulo').textContent = p.sub;
    byId('demoRodape').textContent = p.rodape;
    byId('demoEndereco').textContent = p.endereco;
    document.title = `Demonstração · ${p.titulo} · MediQuo`;
    byId('demoMain').classList.toggle('container-gestao', novo === 'gestao');
    document.querySelectorAll('[data-portal]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-portal') === novo));
    alerta.limpar();
    prof.fechar();
    gestao.fechar();
    montarCredenciais();
    voltarAoLogin();
  };

  login.aoEnviar(async (credencial) => {
    alerta.limpar();
    login.ocupado(true);
    try {
      await esperar(500);
      const resposta = servidor.login(portal, credencial);
      if (!resposta.ok) {
        alerta.mostrar(resposta.mensagem ?? 'Não foi possível entrar.');
        return;
      }
      login.limpar();
      login.mostrar(false);
      if (portal === 'prof') prof.irParaQuem(resposta.dados);
      else gestao.entrar(resposta.dados);
    } finally {
      login.ocupado(false);
    }
  });

  document.querySelectorAll('[data-portal]').forEach((b) => b.addEventListener('click', () => {
    irParaPortal(/** @type {Portal} */ (b.getAttribute('data-portal')));
  }));

  /**
   * Relógio do ciclo (atualiza a tela aberta).
   * @param {import('./dados.js').Momento} m
   */
  const definirMomento = (m) => {
    servidor.definirMomento(m);
    seletorMomento.value = m;
    prof.render();
    gestao.render();
  };
  seletorMomento.replaceChildren(...Object.entries(MOMENTOS)
    .map(([valor, m]) => createEl('option', { text: m.rotulo, attrs: { value: valor } })));
  seletorMomento.addEventListener('change', () => {
    definirMomento(/** @type {any} */ (seletorMomento.value));
    bastidores.registrar('Relógio', MOMENTOS[servidor.momento()].rotulo);
  });

  /** @param {string} id */
  const pessoa = (id) => /** @type {import('./dados.js').Pessoa} */ (PROFISSIONAIS.find((p) => p.id === id));
  /** @param {string} id */
  const gestor = (id) => /** @type {import('./dados.js').Pessoa} */ (GESTORES.find((g) => g.id === id));

  /** @type {import('./roteiro.js').ControleDemo} */
  const controle = {
    servidor,
    momento: definirMomento,
    telaLogin: (p) => irParaPortal(p),
    quem: (id) => {
      irParaPortal('prof');
      login.mostrar(false);
      prof.irParaQuem(pessoa(id));
    },
    painelProf: (id, quem = 'Profissional') => {
      irParaPortal('prof');
      login.mostrar(false);
      prof.abrirPainel(pessoa(id), quem);
    },
    gestao: (id, area) => {
      irParaPortal('gestao');
      login.mostrar(false);
      gestao.entrar(gestor(id));
      gestao.escolherArea(area);
    },
    relatorio: (nome) => gestao.carregarRelatorio(nome),
  };

  const roteiro = criarRoteiro({
    controle,
    registrar: bastidores.registrar,
    antesDoPasso: () => {
      servidor.reiniciar();
      seletorMomento.value = servidor.momento();
      alerta.limpar();
      document.querySelector('.toast')?.remove();
    },
  });
  sugerido = roteiro.sugerido;

  instalarSeletor((input) => prof.opcoesArquivo(input) ?? gestao.opcoesArquivo(input));

  byId('demoReiniciar').addEventListener('click', () => {
    bastidores.limpar();
    roteiro.ir(0);
  });
  byId('demoAlternar').addEventListener('click', () => alternarPainel());

  document.addEventListener('keydown', (e) => {
    const alvo = /** @type {HTMLElement} */ (e.target);
    if (alvo.closest('input, textarea, select') || !byId('demoSeletor').hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); roteiro.proximo(); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); roteiro.anterior(); }
    if (e.key === 'h' || e.key === 'H') alternarPainel();
  });

  try { if (sessionStorage.getItem(CHAVE_PAINEL_OCULTO) === '1') alternarPainel(true); } catch (_e) { /* padrão: visível */ }
  roteiro.ir(0);
};

iniciar();
