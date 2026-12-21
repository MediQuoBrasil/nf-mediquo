/**
 * @file Página do profissional (`/`): login → "Quem está acessando?" → painel → NF.
 * Quem está em mais de uma área vê todas no painel, cada uma com o seu envio; toda ação leva a área.
 *
 * Rápido por padrão (pedido de desempenho):
 *  - o pacote cifrado (IndexedDB) abre o painel na hora, sem esperar o servidor;
 *  - o login de verdade (sessão, bloqueio de 3 tentativas, log) roda em segundo plano
 *    e é a autoridade: recusa do servidor desfaz o login local; o painel do servidor substitui o local;
 *  - o pdf.js é pré-carregado quando o envio da NF aparece.
 * A chave derivada fica no sessionStorage (aba atual) para recarregar sem digitar de novo.
 */

import { chamarApi } from './api-client.js';
import criarSessaoStore from './sessao-store.js';
import criarLoginView from './login-view.js';
import criarQuemView from './quem-view.js?v=13';
import criarPainelView, { SITUACOES_COM_ENVIO } from './painel-view.js?v=13';
import criarPacoteStore from './pacote/pacote-store.js';
import { credencialCanonica } from './pacote/cripto.js';
import { iniciarPagina, criarAlerta, mensagemDeFalha } from './pagina.js';
import analisarNf from '../validation/nf-pipeline.js';
import errosDaAnalise from './erros-nf.js';
import { createLogger } from '../core/logger.js';
import { byId } from '../ui/dom.js';
import showToast from '../ui/toast.js';

const log = createLogger('app-profissional');

/**
 * @typedef {import('./painel-view.js').AreaDoPainel} AreaDoPainel
 * @typedef {{nome: string, areas: AreaDoPainel[]}} PainelPessoa
 * @typedef {import('./api-client.js').RespostaApi} RespostaApi
 */

const CHAVE_LOCAL = 'portalnf.local.prof';
const MAX_BYTES_NF = 4 * 1024 * 1024;
/** Recusas do `prof.nf` que indicam painel desatualizado (relido do servidor). */
const CODIGOS_ESTADO_NF = Object.freeze([
  'VALOR_MUDOU', 'NF_FORA_DO_PRAZO', 'NF_JA_RECEBIDA', 'NF_SEM_VALOR', 'NF_TRAVADA', 'NF_NAO_TRAVADA',
]);
const CODIGOS_SEM_SESSAO = Object.freeze(['SESSAO_INVALIDA', 'PROIBIDO']);
const CODIGOS_CREDENCIAL = Object.freeze(['CREDENCIAL_INVALIDA', 'BLOQUEADO']);

/**
 * Outra área da pessoa, ainda sem NF, cujo valor final é o desta nota (NF enviada no botão errado).
 * @param {AreaDoPainel[]} areas
 * @param {string} atual Área do botão usado.
 * @param {number} valorCentavos Valor do serviço lido da nota (0 = não lido).
 * @returns {string} Nome da área ('' se nenhuma).
 */
const areaDoValor = (areas, atual, valorCentavos) => (valorCentavos > 0
  ? areas.find((a) => a.area !== atual && !a.nf && !a.trava && a.valores?.valorFinalCentavos === valorCentavos)?.area ?? ''
  : '');

/**
 * sessionStorage tolerante (modo privado).
 * @returns {{ler: () => any, salvar: (v: unknown) => void, limpar: () => void}}
 */
const criarLocal = () => ({
  ler: () => { try { return JSON.parse(sessionStorage.getItem(CHAVE_LOCAL) ?? 'null'); } catch (_e) { return null; } },
  salvar: (v) => { try { sessionStorage.setItem(CHAVE_LOCAL, JSON.stringify(v)); } catch (_e) { /* só memória */ } },
  limpar: () => { try { sessionStorage.removeItem(CHAVE_LOCAL); } catch (_e) { /* nada */ } },
});

/**
 * Arquivo → base64 (sem o prefixo data:).
 * @param {File} arquivo
 * @returns {Promise<string>}
 */
const paraBase64 = (arquivo) => new Promise((resolve, reject) => {
  const leitor = new FileReader();
  leitor.onload = () => resolve(String(leitor.result).replace(/^data:[^,]*,/, ''));
  leitor.onerror = () => reject(leitor.error);
  leitor.readAsDataURL(arquivo);
});

const iniciar = () => {
  iniciarPagina();
  const tokenStore = criarSessaoStore('prof');
  const local = criarLocal();
  const pacotes = criarPacoteStore('prof');
  const alerta = criarAlerta();
  const login = criarLoginView();
  const quem = criarQuemView();
  const painel = criarPainelView();

  /** @type {{conteudo: PainelPessoa|null, ciclos: Record<string, any>, quem: string, k: string, chave: string}} */
  const estado = {
    conteudo: null, ciclos: {}, quem: '', k: '', chave: '',
  };
  const relogio = { diferencaMs: 0, deslocamentoMs: 0, teste: false };
  /** @type {Promise<string>|null} Token do servidor (login em segundo plano). */
  let token = null;
  let pdfAquecido = false;

  const agoraCiclo = () => Date.now() + relogio.diferencaMs + relogio.deslocamentoMs;
  /**
   * Área do painel atual (o painel pode ter sido relido do servidor durante um envio).
   * @param {string} nome
   * @returns {AreaDoPainel|null}
   */
  const areaDoPainel = (nome) => estado.conteudo?.areas.find((a) => a.area === nome) ?? null;

  const usarPacote = (p) => {
    if (!p) return;
    estado.ciclos = p.ciclos;
    relogio.deslocamentoMs = p.deslocamentoMs;
    relogio.teste = p.teste;
  };

  const render = () => {
    if (!estado.conteudo || estado.conteudo.areas.length === 0 || estado.quem === '') return;
    const situacoes = painel.mostrar({
      nome: estado.conteudo.nome,
      quem: estado.quem,
      areas: estado.conteudo.areas,
      ciclos: estado.ciclos,
      agora: agoraCiclo(),
      teste: relogio.teste,
    });
    if (situacoes.some((s) => SITUACOES_COM_ENVIO.includes(s)) && !pdfAquecido) {
      pdfAquecido = true;
      const aquecer = () => import('pdfjs-dist').catch(() => { pdfAquecido = false; });
      if ('requestIdleCallback' in window) window.requestIdleCallback(aquecer); else setTimeout(aquecer, 300);
    }
  };

  const voltarAoLogin = (mensagem) => {
    tokenStore.limpar();
    local.limpar();
    Object.assign(estado, {
      conteudo: null, quem: '', k: '', chave: '',
    });
    token = null;
    quem.fechar();
    painel.fechar();
    login.mostrar(true);
    if (mensagem) alerta.mostrar(mensagem);
  };

  const salvarLocal = () => local.salvar({ k: estado.k, chave: estado.chave, quem: estado.quem });

  const irParaQuem = () => {
    login.mostrar(false);
    painel.fechar();
    quem.abrir();
  };

  /**
   * Resposta do login no servidor (autoridade).
   * @param {RespostaApi} resposta
   * @returns {string} Token ('' se recusado).
   */
  const aplicarLoginServidor = (resposta) => {
    if (!resposta.ok) {
      if (CODIGOS_CREDENCIAL.includes(resposta.codigo)) voltarAoLogin(resposta.mensagem);
      else alerta.mostrar(resposta.mensagem ?? 'Não foi possível entrar.');
      return '';
    }
    const { dados } = /** @type {{dados: any}} */ (resposta);
    tokenStore.salvar(dados.sessao);
    relogio.diferencaMs = dados.agora - Date.now();
    relogio.deslocamentoMs = dados.deslocamentoMs;
    relogio.teste = dados.teste;
    estado.ciclos = dados.ciclos;
    const novo = /** @type {PainelPessoa} */ (dados.painel);
    const semConteudo = estado.conteudo === null;
    estado.conteudo = novo;
    if (semConteudo) irParaQuem();
    else render();
    return dados.sessao;
  };

  login.aoEnviar(async (credencial) => {
    alerta.limpar();
    login.ocupado(true);
    const servidor = chamarApi('auth.login', credencial);
    token = servidor.then(aplicarLoginServidor).catch((erro) => {
      alerta.mostrar(`${mensagemDeFalha(erro)} O envio da NF precisa de conexão.`);
      return '';
    });
    try {
      const canonica = credencialCanonica(credencial.campo1, credencial.campo2);
      const aberto = canonica ? await pacotes.abrir(canonica) : null;
      if (aberto) {
        usarPacote(pacotes.atual());
        estado.conteudo = /** @type {PainelPessoa} */ (aberto.conteudo);
        estado.k = aberto.k;
        estado.chave = aberto.chave;
        login.limpar();
        irParaQuem();
        return;
      }
      await token;
    } catch (erro) {
      alerta.mostrar(mensagemDeFalha(erro));
    } finally {
      login.ocupado(false);
    }
  });

  quem.aoEscolher(async (escolha) => {
    alerta.limpar();
    estado.quem = escolha;
    salvarLocal();
    quem.fechar();
    render();
    const t = await (token ?? Promise.resolve(tokenStore.ler()));
    if (!t) return;
    try {
      // Com mais de uma área, vai vazia: a sessão vale para todas e cada envio diz a sua.
      const areas = estado.conteudo?.areas ?? [];
      const dados = { area: areas.length === 1 ? areas[0].area : '', quem: escolha };
      const resposta = await chamarApi('auth.quem', dados, { sessao: t });
      if (!resposta.ok && CODIGOS_SEM_SESSAO.includes(resposta.codigo)) voltarAoLogin(resposta.mensagem);
    } catch (erro) {
      log.warn('auth.quem sem resposta', { erro: String(erro) });
    }
  });

  painel.aoSair(async () => {
    const t = tokenStore.ler();
    alerta.limpar();
    voltarAoLogin();
    if (t) chamarApi('auth.logout', {}, { sessao: t }).catch(() => {});
  });

  /** Atualiza o painel pelo servidor (depois de enviar a NF ou ao recarregar). */
  const atualizarDoServidor = async () => {
    const t = tokenStore.ler();
    if (!t) return;
    const resposta = await chamarApi('prof.painel', {}, { sessao: t, idempotente: true });
    if (!resposta.ok) {
      if (CODIGOS_SEM_SESSAO.includes(resposta.codigo)) voltarAoLogin('Sua sessão expirou. Entre de novo.');
      return;
    }
    const { dados } = /** @type {{dados: any}} */ (resposta);
    relogio.diferencaMs = dados.agora - Date.now();
    relogio.deslocamentoMs = dados.deslocamentoMs;
    relogio.teste = dados.teste;
    estado.ciclos = dados.ciclos;
    estado.conteudo = dados.painel;
    render();
  };

  /**
   * Recusa feita no navegador: registra no log da área (sem esperar).
   * @param {string} area
   * @param {string} motivo
   * @param {string} [detalhe]
   */
  const registrarRecusa = (area, motivo, detalhe = '') => {
    const t = tokenStore.ler();
    if (t) chamarApi('prof.registrarRecusa', { area, motivo, detalhe }, { sessao: t }).catch(() => {});
  };

  painel.aoEscolherArquivo(async (nomeArea, arquivo, upload) => {
    const area = areaDoPainel(nomeArea);
    if (!area) return;
    alerta.limpar();
    if (!/\.pdf$/i.test(arquivo.name) || arquivo.size === 0 || arquivo.size > MAX_BYTES_NF) {
      upload.resultado('erro', 'Envie o PDF da NF com até 4 MB.');
      return;
    }
    const travado = area.trava !== null;
    upload.ocupado(true);
    try {
      let analise;
      try {
        analise = await analisarNf(arquivo, {
          valorEsperadoCentavos: travado ? null : area.valores?.valorFinalCentavos ?? 0,
          referencia: new Date(agoraCiclo()),
          onProgress: (p) => upload.progresso(p.label),
        });
      } catch (erro) {
        log.error('falha ao ler a NF', erro);
        upload.resultado('erro', 'Não foi possível ler o PDF agora. Tente novamente.');
        const t = tokenStore.ler();
        const falha = {
          area: nomeArea, tipoUpload: 'NF', etapa: 'leitura-pdf', codigo: String(erro?.code ?? erro?.name ?? 'erro'),
        };
        if (t) chamarApi('sistema.registrarFalha', falha, { sessao: t }).catch(() => {});
        return;
      }
      if (travado && analise.tipo !== 'cancelada') {
        registrarRecusa(nomeArea, 'nao_cancelada');
        upload.resultado('erro', 'Este arquivo não é uma NF cancelada.', [{
          rotulo: 'O que fazer', texto: `Envie o PDF da NF ${area.trava?.numero ?? ''} com a marca de cancelamento.`, erro: false,
        }]);
        return;
      }
      if (!travado && analise.tipo === 'cancelada') {
        registrarRecusa(nomeArea, 'cancelada');
        upload.resultado('erro', 'Este PDF é de uma NF cancelada. Envie a nota válida.');
        return;
      }
      if (analise.tipo === 'nao_nfse') {
        registrarRecusa(nomeArea, 'nao_nfse');
        upload.resultado('erro', 'O arquivo não parece uma NFS-e. Envie o PDF da nota fiscal de serviço.');
        return;
      }
      if (analise.tipo === 'revisar') {
        registrarRecusa(nomeArea, 'revisar', analise.resumo.slice(0, 100));
        const texto = 'Não foi possível conferir a nota com segurança. '
          + 'Envie o PDF original gerado pela prefeitura (não escaneado).';
        upload.resultado('erro', texto, analise.checks
          .filter((c) => c.status === 'alerta').map((c) => ({ rotulo: c.label, texto: c.note || c.found, erro: false })));
        return;
      }
      const outraArea = analise.frentes.includes('Valor')
        ? areaDoValor(estado.conteudo?.areas ?? [], nomeArea, analise.metadados?.valorCentavos ?? 0) : '';
      if (outraArea) {
        registrarRecusa(nomeArea, 'outra_area');
        upload.resultado('erro', `Esta nota parece ser de ${outraArea}, não de ${nomeArea}.`, [{
          rotulo: 'O que fazer', texto: `O valor dela é o de ${outraArea}. Envie este arquivo no botão "NF de ${outraArea}".`, erro: false,
        }]);
        return;
      }
      upload.progresso('Enviando…');
      const t = await (token ?? Promise.resolve(tokenStore.ler()));
      if (!t) {
        upload.resultado('erro', 'Sem conexão com o servidor. Entre de novo e tente outra vez.');
        return;
      }
      const veredito = { cancelada: 'CANCELADA', erro: 'QUARENTENA', ok: 'ACEITA' }[analise.tipo];
      const erros = analise.tipo === 'erro' ? errosDaAnalise(analise) : [];
      const resposta = await chamarApi('prof.nf', {
        area: nomeArea,
        veredito,
        frentes: analise.frentes,
        erros,
        metadados: analise.metadados,
        valorEsperadoCentavos: travado ? null : area.valores?.valorFinalCentavos ?? null,
        arquivo: { nome: arquivo.name, base64: await paraBase64(arquivo) },
      }, { sessao: t });
      if (!resposta.ok) {
        if (CODIGOS_SEM_SESSAO.includes(resposta.codigo)) {
          voltarAoLogin('Sua sessão expirou. Entre de novo.');
          return;
        }
        upload.resultado('erro', resposta.mensagem ?? 'Não foi possível enviar.');
        // Recusa pelo estado (prazo virou, valor mudou, NF já recebida pela outra pessoa, trava…):
        // a tela local está desatualizada, então o painel é relido do servidor.
        if (CODIGOS_ESTADO_NF.includes(resposta.codigo)) atualizarDoServidor().catch(() => {});
        return;
      }
      const d = /** @type {any} */ (resposta.dados);
      const atual = areaDoPainel(nomeArea) ?? area;
      if (d.situacao === 'ACEITA') {
        atual.nf = { recebidaEm: Date.now() + relogio.diferencaMs, numero: d.numero, janela: d.janela };
        showToast('NF recebida.', 'success');
      } else if (d.situacao === 'QUARENTENA') {
        // Os erros ficam no painel (e voltam do servidor ao recarregar) até a NF cancelada chegar.
        atual.trava = {
          numero: d.numero, desde: Date.now(), frentes: analise.frentes, erros,
        };
        upload.resultado('erro', 'A NF ficou em quarentena. Veja acima o que está errado e o que fazer.');
      } else {
        atual.trava = null;
        const aviso = `NF ${d.destravouNf} cancelada recebida. Agora envie a nota correta.`;
        upload.resultado('info', aviso);
        showToast(aviso, 'success');
      }
      render();
      atualizarDoServidor().catch(() => {});
    } catch (erro) {
      upload.resultado('erro', mensagemDeFalha(erro));
    } finally {
      upload.ocupado(false);
    }
  });

  pacotes.aoAtualizar(async (p) => {
    if (!estado.k) return;
    const conteudo = await pacotes.reabrir(estado.k, estado.chave);
    if (conteudo) {
      usarPacote(p);
      estado.conteudo = /** @type {PainelPessoa} */ (conteudo);
      render();
    }
  });

  setInterval(render, 60 * 1000);

  const retomar = async () => {
    const t = tokenStore.ler();
    const salvo = local.ler();
    if (!t) {
      login.mostrar(true);
      return;
    }
    if (salvo?.k) {
      const conteudo = await pacotes.reabrir(salvo.k, salvo.chave);
      if (conteudo) {
        usarPacote(pacotes.atual());
        Object.assign(estado, {
          conteudo, k: salvo.k, chave: salvo.chave, quem: salvo.quem,
        });
        if (estado.quem) render(); else irParaQuem();
      }
    }
    try {
      const resposta = await chamarApi('auth.sessao', {}, { sessao: t, idempotente: true });
      if (!resposta.ok) {
        voltarAoLogin();
        return;
      }
      const sessao = /** @type {any} */ (resposta.dados);
      if (sessao.etapa === 'ativa') {
        estado.quem = sessao.quem;
        await atualizarDoServidor();
      } else if (!estado.conteudo) {
        voltarAoLogin();
      }
    } catch (erro) {
      if (!estado.conteudo) {
        alerta.mostrar(mensagemDeFalha(erro));
        login.mostrar(true);
      }
    }
  };

  retomar().finally(() => { byId('carregando').hidden = true; });
};

iniciar();
