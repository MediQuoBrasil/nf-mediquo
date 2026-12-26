/**
 * @file Apresentação: simulador da nota errada.
 *
 * O painel é o do portal (`painel-view.js`), a leitura e as 5 frentes são as do portal
 * (`analisarNf`) e a decisão segue a ordem de `app-profissional.js`. Só o servidor é simulado
 * (`demo/servidor.js`): nada é enviado, nem quando alguém arrasta um PDF de verdade.
 */

import criarPainelView from '../portal/painel-view.js?v=13';
import errosDaAnalise from '../portal/erros-nf.js';
import analisarNf from '../validation/nf-pipeline.js';
import criarServidor from '../demo/servidor.js';
import { PROFISSIONAIS } from '../demo/dados.js';
import { byId, createEl } from '../ui/dom.js';
import { criarEscolha, criarRegistro, interceptarArquivo } from './componentes.js';
import { ERROS_POSSIVEIS, montarNota } from './nota.js';
import gerarPdfNota from './pdf-nota.js';

/** @typedef {import('./nota.js').Nota} Nota */
/** @typedef {import('./nota.js').TipoErro} TipoErro */
/** @typedef {import('../portal/nf-upload-view.js').NfUploadView} NfUploadView */
/** @typedef {'montar'|'travado'|'liberado'|'aceita'} Fase */

const ANA = PROFISSIONAIS[0];
const MAX_BYTES_NF = 4 * 1024 * 1024;
const NUMERO_ERRADA = '26';
const NUMERO_CORRIGIDA = '27';

/** O que tentar em cada fase. */
const GUIA = Object.freeze({
  montar: 'Escolha os erros, ou clique num campo da nota e escreva outra coisa. Depois envie.',
  travado: 'A NF 26 ficou retida. Tente enviar só a nota corrigida e veja o que acontece. Depois, envie a cancelada.',
  liberado: 'O portal reconheceu a NF 26 cancelada e liberou o envio. Agora a nota corrigida entra.',
  aceita: 'Nota recebida e guardada na pasta do mês. Os lembretes de WhatsApp param para esta profissional.',
});

/** Passo da lista em destaque por fase. */
const PASSO_DA_FASE = Object.freeze({
  montar: 0, travado: 1, liberado: 3, aceita: 4,
});

/**
 * Papel da nota. Campos editáveis só na fase de montar.
 * @param {Nota} nota
 * @param {{editavel: boolean, aoEditar: (id: string, valor: string) => void}} opcoes
 * @returns {HTMLElement}
 */
const desenharNota = (nota, { editavel, aoEditar }) => {
  const celulas = (linha) => linha.map((c) => {
    const valor = createEl('span', { className: 'nota-valor', text: c.valor });
    if (editavel) {
      valor.setAttribute('contenteditable', 'plaintext-only');
      valor.setAttribute('role', 'textbox');
      valor.setAttribute('aria-label', c.rotulo);
      valor.setAttribute('spellcheck', 'false');
      valor.addEventListener('input', () => aoEditar(c.id, (valor.textContent ?? '').trim()));
      valor.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); valor.blur(); } });
    }
    return createEl('div', {
      className: `nota-celula nota-larg-${c.largura}`,
      attrs: { 'data-campo': c.id },
      children: [createEl('span', { className: 'nota-rotulo', text: c.rotulo }), valor],
    });
  });
  return createEl('div', {
    className: 'nota-papel',
    children: [
      createEl('div', {
        className: 'nota-topo',
        children: [
          createEl('strong', { text: `NFS-e nº ${nota.numero}` }),
          createEl('span', { text: 'Exemplo fictício, sem valor fiscal' }),
        ],
      }),
      ...nota.blocos.map((b) => createEl('div', {
        className: 'nota-bloco',
        children: [
          createEl('p', { className: 'nota-bloco-titulo', text: b.titulo }),
          ...b.linhas.map((l) => createEl('div', { className: 'nota-linha', children: celulas(l) })),
        ],
      })),
      nota.cancelada ? createEl('span', { className: 'nota-carimbo', text: 'CANCELADA' }) : null,
    ],
  });
};

/**
 * Liga a cena do simulador.
 * @returns {{aquecer: () => void}}
 */
const criarSimulador = () => {
  const chips = byId('simErros');
  const abas = byId('simNotas');
  const papel = byId('simPapel');
  const guia = byId('simGuia');
  const passos = [...byId('simPassos').children];
  const botaoEnviar = /** @type {HTMLButtonElement} */ (byId('simEnviar'));
  const janela = byId('simJanela');
  const registro = criarRegistro(byId('simRegistro'), 'Envie uma nota para ver o que o sistema grava.');
  const servidor = criarServidor({
    ...registro,
    // Em produção, o arquivo leva só a primeira palavra da razão social (32_Nomenclatura.gs).
    registrar: (canal, texto) => registro.registrar(canal, texto.replace(`${ANA.nome.toUpperCase()} - NF`, 'ANA - NF')),
  });
  const painel = criarPainelView();

  /** @type {{fase: Fase, erros: Set<TipoErro>, edicoes: Map<string, string>, escolhida: 'errada'|'corrigida'|'cancelada'}} */
  const estado = {
    fase: 'montar', erros: new Set(['impostos']), edicoes: new Map(), escolhida: 'errada',
  };

  /** Nota que está na bancada. @returns {Nota} */
  const notaAtual = () => {
    if (estado.escolhida === 'corrigida') return montarNota({ numero: NUMERO_CORRIGIDA });
    return montarNota({
      numero: NUMERO_ERRADA, erros: estado.erros, edicoes: estado.edicoes, cancelada: estado.escolhida === 'cancelada',
    });
  };

  const nomeDoArquivo = () => ({
    errada: `NF_${NUMERO_ERRADA}.pdf`, corrigida: `NF_${NUMERO_CORRIGIDA}_corrigida.pdf`, cancelada: `NF_${NUMERO_ERRADA}_cancelada.pdf`,
  }[estado.escolhida]);

  const mostrarPapel = () => {
    papel.replaceChildren(desenharNota(notaAtual(), {
      editavel: estado.fase === 'montar',
      aoEditar: (id, valor) => estado.edicoes.set(id, valor),
    }));
  };

  const mostrarPainel = () => painel.mostrar({
    nome: ANA.nome,
    quem: 'Profissional',
    areas: /** @type {any} */ (servidor.painel(ANA).areas),
    ciclos: servidor.ciclosDe(ANA),
    agora: servidor.agora(),
    teste: false,
  });

  /** Fase pelo estado do servidor. @returns {Fase} */
  const faseAtual = () => {
    const [area] = servidor.painel(ANA).areas;
    if (area.nf) return 'aceita';
    if (area.trava) return 'travado';
    return estado.fase === 'travado' || estado.fase === 'liberado' ? 'liberado' : 'montar';
  };

  const montarBancada = () => {
    guia.textContent = GUIA[estado.fase];
    passos.forEach((p, i) => {
      p.classList.toggle('feito', i < PASSO_DA_FASE[estado.fase]);
      p.classList.toggle('atual', i === PASSO_DA_FASE[estado.fase]);
    });
    chips.hidden = estado.fase !== 'montar';
    abas.hidden = estado.fase !== 'travado';
    botaoEnviar.hidden = estado.fase === 'aceita';
    if (estado.fase === 'travado') {
      criarEscolha(abas, [
        { id: 'corrigida', rotulo: `NF ${NUMERO_CORRIGIDA} corrigida` },
        { id: 'cancelada', rotulo: `NF ${NUMERO_ERRADA} cancelada` },
      ], (id) => {
        estado.escolhida = id;
        mostrarPapel();
      });
      return;
    }
    if (estado.fase === 'liberado') estado.escolhida = 'corrigida';
    if (estado.fase === 'montar') estado.escolhida = 'errada';
    mostrarPapel();
  };

  const botoesErro = ERROS_POSSIVEIS.map(({ id, rotulo }) => {
    const botao = createEl('button', { className: 'chip', text: rotulo, attrs: { type: 'button' } });
    botao.addEventListener('click', () => {
      if (!estado.erros.delete(id)) estado.erros.add(id);
      estado.edicoes.clear();
      marcarErros();
      mostrarPapel();
    });
    return botao;
  });
  /** Reflete os erros escolhidos nos botões. */
  function marcarErros() {
    botoesErro.forEach((b, i) => b.setAttribute('aria-pressed', String(estado.erros.has(ERROS_POSSIVEIS[i].id))));
  }
  chips.replaceChildren(...botoesErro);

  const recomecar = () => {
    servidor.reiniciar();
    registro.limpar();
    estado.fase = 'montar';
    estado.erros = new Set(['impostos']);
    estado.edicoes.clear();
    painel.fechar();
    marcarErros();
    montarBancada();
    mostrarPainel();
    janela.scrollTop = 0;
  };

  painel.aoSair(async () => recomecar());

  painel.aoEscolherArquivo(async (nomeArea, arquivo, upload) => {
    const area = servidor.painel(ANA).areas[0];
    if (!/\.pdf$/i.test(arquivo.name) || arquivo.size === 0 || arquivo.size > MAX_BYTES_NF) {
      upload.resultado('erro', 'Envie o PDF da NF com até 4 MB.');
      return;
    }
    const travado = area.trava !== null;
    const recusar = (motivo) => servidor.registrarRecusa(ANA, nomeArea, motivo, 'Profissional');
    upload.ocupado(true);
    botaoEnviar.disabled = true;
    try {
      const analise = await analisarNf(arquivo, {
        valorEsperadoCentavos: travado ? null : area.valores?.valorFinalCentavos ?? 0,
        referencia: new Date(servidor.agora()),
        onProgress: (p) => upload.progresso(p.label),
      });
      if (travado && analise.tipo !== 'cancelada') {
        recusar('Recusado - não é cancelada');
        upload.resultado('erro', 'Este arquivo não é uma NF cancelada.', [{
          rotulo: 'O que fazer', texto: `Envie o PDF da NF ${area.trava?.numero ?? ''} com a marca de cancelamento.`, erro: false,
        }]);
        return;
      }
      if (!travado && analise.tipo === 'cancelada') {
        recusar('Recusado - NF cancelada');
        upload.resultado('erro', 'Este PDF é de uma NF cancelada. Envie a nota válida.');
        return;
      }
      if (analise.tipo === 'nao_nfse') {
        recusar('Recusado - arquivo não é NFS-e');
        upload.resultado('erro', 'O arquivo não parece uma NFS-e. Envie o PDF da nota fiscal de serviço.');
        return;
      }
      if (analise.tipo === 'revisar') {
        recusar('Recusado - revisar');
        upload.resultado(
          'erro',
          'Não foi possível conferir a nota com segurança. Envie o PDF original gerado pela prefeitura (não escaneado).',
          analise.checks.filter((c) => c.status === 'alerta').map((c) => ({ rotulo: c.label, texto: c.note || c.found, erro: false })),
        );
        return;
      }
      const resposta = servidor.enviarNf(ANA, {
        area: nomeArea,
        veredito: /** @type {any} */ ({ cancelada: 'CANCELADA', erro: 'QUARENTENA', ok: 'ACEITA' }[analise.tipo]),
        numero: analise.metadados?.numero ?? '',
        valorCentavos: analise.metadados?.valorCentavos ?? 0,
        frentes: analise.frentes,
        erros: analise.tipo === 'erro' ? errosDaAnalise(analise) : [],
        quem: 'Profissional',
        nomeArquivo: arquivo.name,
      });
      if (!resposta.ok) {
        upload.resultado('erro', resposta.mensagem ?? 'Não foi possível enviar.');
        return;
      }
      if (resposta.dados.situacao === 'QUARENTENA') {
        upload.resultado('erro', 'A NF ficou em quarentena. Veja acima o que está errado e o que fazer.');
      } else if (resposta.dados.situacao === 'CANCELADA') {
        upload.resultado('info', `NF ${resposta.dados.destravouNf} cancelada recebida. Agora envie a nota correta.`);
      }
      estado.fase = faseAtual();
      mostrarPainel();
      montarBancada();
      janela.scrollTop = 0;
    } catch (erro) {
      console.error('[apresentacao] falha ao ler a nota de exemplo', erro);
      upload.resultado('erro', 'Não foi possível ler o PDF agora. Tente novamente.');
    } finally {
      upload.ocupado(false);
      botaoEnviar.disabled = false;
    }
  });

  /** Coloca a nota da bancada no campo de envio do portal, como se a pessoa a tivesse escolhido. */
  const enviarDaBancada = () => {
    const input = /** @type {HTMLInputElement|null} */ (byId('painelAreas').querySelector('input[type=file]'));
    if (!input || input.disabled) return;
    const transferencia = new DataTransfer();
    transferencia.items.add(gerarPdfNota(notaAtual(), nomeDoArquivo()));
    input.files = transferencia.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    const zona = byId('painelAreas').querySelector('.painel-upload');
    if (zona) janela.scrollTop += zona.getBoundingClientRect().top - janela.getBoundingClientRect().top - 16;
  };

  botaoEnviar.addEventListener('click', enviarDaBancada);
  byId('simRecomecar').addEventListener('click', recomecar);
  interceptarArquivo((input) => {
    if (!byId('telaPainel').contains(input)) return false;
    enviarDaBancada();
    return true;
  });

  recomecar();

  return Object.freeze({
    // Igual ao portal: baixa o leitor de PDF antes do primeiro envio.
    aquecer: () => { import('pdfjs-dist').catch(() => {}); },
  });
};

export default criarSimulador;
