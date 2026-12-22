/**
 * @file Demonstração: lado do profissional. Usa as telas reais do portal ("Quem está acessando?",
 * painel, quarentena, envio da NF) e troca só o servidor: a "leitura" do PDF vem do arquivo
 * de exemplo escolhido, e a decisão segue a mesma ordem de `app-profissional.js`.
 */

import criarQuemView from '../portal/quem-view.js?v=13';
import criarPainelView from '../portal/painel-view.js?v=13';
import showToast from '../ui/toast.js';
import { byId } from '../ui/dom.js';
import { ARQUIVOS_NF, errosContraValor, nfPorNome } from './arquivos.js';
import { PROFISSIONAIS } from './dados.js';

/** @typedef {import('./dados.js').Pessoa} Pessoa */
/** @typedef {import('./servidor.js').Servidor} Servidor */
/** @typedef {import('./bastidores.js').Bastidores} Bastidores */
/** @typedef {import('../portal/nf-upload-view.js').NfUploadView} NfUploadView */

const MAX_BYTES_NF = 4 * 1024 * 1024;

/**
 * Pausa (imita o tempo de leitura e de rede).
 * @param {number} ms
 * @returns {Promise<void>}
 */
export const esperar = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * @typedef {Object} ProfDemo
 * @property {(pessoa: Pessoa) => void} irParaQuem
 * @property {(pessoa: Pessoa, quem: string) => void} abrirPainel
 * @property {() => void} render
 * @property {() => void} fechar
 * @property {(input: HTMLInputElement) => import('./seletor.js').OpcoesSeletor|null} opcoesArquivo
 */

/**
 * @param {{servidor: Servidor, bastidores: Bastidores, sugerido: () => string,
 *   aoSair: () => void, alerta: {limpar: () => void}}} deps
 * @returns {ProfDemo}
 */
const criarProfDemo = ({
  servidor, bastidores, sugerido, aoSair, alerta,
}) => {
  const quemView = criarQuemView();
  const painel = criarPainelView();
  /** @type {{pessoa: Pessoa|null, quem: string}} */
  const sessao = { pessoa: null, quem: '' };

  const render = () => {
    if (!sessao.pessoa || !sessao.quem) return;
    const conteudo = servidor.painel(sessao.pessoa);
    painel.mostrar({
      nome: conteudo.nome,
      quem: sessao.quem,
      areas: /** @type {any} */ (conteudo.areas),
      ciclos: servidor.ciclosDe(sessao.pessoa),
      agora: servidor.agora(),
      teste: false,
    });
  };

  const fechar = () => {
    quemView.fechar();
    painel.fechar();
    sessao.pessoa = null;
    sessao.quem = '';
  };

  quemView.aoEscolher(async (quem) => {
    alerta.limpar();
    sessao.quem = quem;
    quemView.fechar();
    bastidores.registrar('Sessão', `Quem está acessando: ${quem}`);
    render();
  });

  painel.aoSair(async () => {
    fechar();
    bastidores.registrar('Sessão', 'Logout: a sessão é apagada no servidor');
    aoSair();
  });

  /**
   * "Lê" o PDF como o portal: progresso na tela enquanto o pdf.js extrai o texto.
   * @param {NfUploadView} upload
   */
  const simularLeitura = async (upload) => {
    upload.progresso('Lendo arquivo');
    await esperar(350);
    upload.progresso('Extraindo texto (pág. 1/1)');
    await esperar(500);
  };

  painel.aoEscolherArquivo(async (nomeArea, arquivo, upload) => {
    const pessoa = sessao.pessoa;
    if (!pessoa) return;
    const area = servidor.painel(pessoa).areas.find((a) => a.area === nomeArea);
    if (!area) return;
    alerta.limpar();
    if (!/\.pdf$/i.test(arquivo.name) || arquivo.size === 0 || arquivo.size > MAX_BYTES_NF) {
      upload.resultado('erro', 'Envie o PDF da NF com até 4 MB.');
      return;
    }
    const travado = area.trava !== null;
    const recusar = (resultado) => servidor.registrarRecusa(pessoa, nomeArea, resultado, sessao.quem);
    upload.ocupado(true);
    try {
      await simularLeitura(upload);
      const exemplo = nfPorNome(ARQUIVOS_NF[pessoa.id] ?? [], arquivo.name);
      const esperado = travado ? null : area.valores?.valorFinalCentavos ?? 0;
      const erros = exemplo.tipo === 'ok' || exemplo.tipo === 'erro' ? errosContraValor(exemplo, esperado) : [];
      const tipo = exemplo.tipo === 'ok' && erros.length ? 'erro' : exemplo.tipo;
      const frentes = erros.map((e) => e.frente);

      if (travado && tipo !== 'cancelada') {
        recusar('Recusado - não é cancelada');
        upload.resultado('erro', 'Este arquivo não é uma NF cancelada.', [{
          rotulo: 'O que fazer', texto: `Envie o PDF da NF ${area.trava?.numero ?? ''} com a marca de cancelamento.`, erro: false,
        }]);
        return;
      }
      if (!travado && tipo === 'cancelada') {
        recusar('Recusado - NF cancelada');
        upload.resultado('erro', 'Este PDF é de uma NF cancelada. Envie a nota válida.');
        return;
      }
      if (tipo === 'nao_nfse' || tipo === 'nao_pdf') {
        recusar('Recusado - arquivo não é NFS-e');
        upload.resultado('erro', 'O arquivo não parece uma NFS-e. Envie o PDF da nota fiscal de serviço.');
        return;
      }
      if (tipo === 'revisar') {
        recusar(`Recusado - revisar (${(exemplo.alertas ?? []).map((a) => a.rotulo).join(', ')})`);
        upload.resultado('erro', 'Não foi possível conferir a nota com segurança. Envie o PDF original gerado pela prefeitura (não escaneado).',
          (exemplo.alertas ?? []).map((a) => ({ ...a, erro: false })));
        return;
      }
      const outraArea = frentes.includes('Valor')
        ? servidor.painel(pessoa).areas.find((a) => a.area !== nomeArea && !a.nf && !a.trava
          && a.valores?.valorFinalCentavos === exemplo.valorCentavos)?.area ?? ''
        : '';
      if (outraArea) {
        recusar('Recusado - NF de outra área');
        upload.resultado('erro', `Esta nota parece ser de ${outraArea}, não de ${nomeArea}.`, [{
          rotulo: 'O que fazer', texto: `O valor dela é o de ${outraArea}. Envie este arquivo no botão "NF de ${outraArea}".`, erro: false,
        }]);
        return;
      }

      upload.progresso('Enviando…');
      await esperar(600);
      const veredito = { cancelada: 'CANCELADA', erro: 'QUARENTENA', ok: 'ACEITA' }[tipo];
      const resposta = servidor.enviarNf(pessoa, {
        area: nomeArea,
        veredito: /** @type {any} */ (veredito),
        numero: exemplo.numero,
        valorCentavos: exemplo.valorCentavos,
        frentes,
        erros,
        quem: sessao.quem,
        nomeArquivo: arquivo.name,
      });
      if (!resposta.ok) {
        upload.resultado('erro', resposta.mensagem ?? 'Não foi possível enviar.');
        render();
        return;
      }
      const d = resposta.dados;
      if (d.situacao === 'ACEITA') {
        showToast('NF recebida.', 'success');
      } else if (d.situacao === 'QUARENTENA') {
        upload.resultado('erro', 'A NF ficou em quarentena. Veja acima o que está errado e o que fazer.');
      } else {
        const aviso = `NF ${d.destravouNf} cancelada recebida. Agora envie a nota correta.`;
        upload.resultado('info', aviso);
        showToast(aviso, 'success');
      }
      render();
    } finally {
      upload.ocupado(false);
    }
  });

  return Object.freeze({
    irParaQuem: (pessoa) => {
      painel.fechar();
      sessao.pessoa = pessoa;
      sessao.quem = '';
      quemView.abrir();
    },
    abrirPainel: (pessoa, quem) => {
      quemView.fechar();
      painel.fechar();
      sessao.pessoa = pessoa;
      sessao.quem = quem;
      render();
    },
    render,
    fechar,
    opcoesArquivo: (input) => {
      if (!input.id.startsWith('arquivoNf') || !byId('telaPainel').contains(input)) return null;
      const lista = ARQUIVOS_NF[sessao.pessoa?.id ?? ''] ?? ARQUIVOS_NF[PROFISSIONAIS[0].id];
      return { itens: lista.map((a) => ({ nome: a.nome, descricao: a.descricao })), sugerido: sugerido() };
    },
  });
};

export default criarProfDemo;
