/**
 * @file Demonstração: passos do roteiro da reunião e o painel lateral do apresentador.
 * Cada passo deixa o portal no ponto certo (estado + tela), para pular direto a qualquer
 * situação; dali em diante o apresentador clica nas telas normalmente.
 */

import { byId, createEl } from '../ui/dom.js';

/**
 * @typedef {Object} ControleDemo
 * @property {(m: import('./dados.js').Momento) => void} momento
 * @property {(portal: 'prof'|'gestao') => void} telaLogin
 * @property {(pessoaId: string) => void} quem
 * @property {(pessoaId: string, quem?: string) => void} painelProf
 * @property {(gestorId: string, area: string) => void} gestao
 * @property {(nome: string) => Promise<void>} relatorio
 * @property {import('./servidor.js').Servidor} servidor
 */

/**
 * @typedef {Object} Passo
 * @property {'Profissional'|'Gestão'} grupo
 * @property {string} titulo
 * @property {string} nota       O que acontece (para explicar na reunião).
 * @property {string} [faca]     O que clicar.
 * @property {string} [sugerido] Arquivo sugerido no seletor.
 * @property {(c: ControleDemo) => void|Promise<void>} preparar
 */

/** Erro de competência da NF 26 (trava usada em vários passos). */
const TRAVA_COMPETENCIA = Object.freeze({
  numero: '26',
  desde: Date.parse('2026-12-22T14:10:00-03:00'),
  frentes: ['Competência'],
  erros: [{
    frente: 'Competência',
    campos: [{
      campo: 'Competência',
      naNota: '26/10/2026',
      correto: 'Uma data do mês 12/2026. É o mesmo mês da data de emissão da nota (22/12/2026).',
    }],
  }],
});

/** @type {ReadonlyArray<Passo>} */
export const PASSOS = Object.freeze([
  {
    grupo: 'Profissional',
    titulo: 'Login do prestador',
    nota: 'O prestador entra com CPF e data de nascimento, só números. Quem tem código de acesso digita o mesmo código no fim dos dois campos. O painel abre na hora (dados cifrados no navegador) e o servidor confirma em segundo plano.',
    faca: 'Clique em “Ana Ribeiro · Psicologia” (abaixo do botão) e depois em Entrar.',
    preparar: (c) => c.telaLogin('prof'),
  },
  {
    grupo: 'Profissional',
    titulo: 'Quem está acessando?',
    nota: 'Depois do login, a pessoa diz se é o próprio profissional ou a contabilidade. O log de cada envio registra quem enviou.',
    faca: 'Clique em Profissional.',
    preparar: (c) => c.quem('ana'),
  },
  {
    grupo: 'Profissional',
    titulo: 'Painel: valor e prazo',
    nota: 'O painel mostra o prazo da NF, o valor final (já com ajustes e justificativa) e os dias da vigência. É o mesmo valor que a gestão publicou no OK.',
    faca: 'Abra “Dias da vigência”: o dia da falta (02/12) aparece destacado.',
    preparar: (c) => c.painelProf('ana'),
  },
  {
    grupo: 'Profissional',
    titulo: 'Arquivo que não é nota fiscal',
    nota: 'O navegador lê o PDF antes de enviar. Se não é uma NFS-e, recusa na hora. Nada trava: o envio continua liberado.',
    faca: 'Clique na área de envio e escolha o arquivo sugerido.',
    sugerido: 'Comprovante_de_residencia.pdf',
    preparar: (c) => c.painelProf('ana'),
  },
  {
    grupo: 'Profissional',
    titulo: 'PDF de NF cancelada fora de hora',
    nota: 'Sem nota em quarentena, um PDF cancelado não serve para nada: o portal pede a nota válida.',
    faca: 'Escolha o arquivo sugerido.',
    sugerido: 'NF_0026_cancelada.pdf',
    preparar: (c) => c.painelProf('ana'),
  },
  {
    grupo: 'Profissional',
    titulo: 'Nota escaneada ou ilegível',
    nota: 'Quando a leitura não é segura (OCR duvidoso), o portal não arrisca: pede o PDF original da prefeitura. Nada trava.',
    faca: 'Escolha o arquivo sugerido.',
    sugerido: 'NF_escaneada_ilegivel.pdf',
    preparar: (c) => c.painelProf('ana'),
  },
  {
    grupo: 'Profissional',
    titulo: 'NF com erro → quarentena',
    nota: 'Nota com erro não segue para pagamento: fica em quarentena e a pessoa fica travada na área. O painel fica vermelho e explica cada erro (como está na nota e como é o correto) e o passo a passo para sair.',
    faca: 'Escolha a nota com competência errada. Para ver outros erros, repita o passo com tomador, impostos ou ISS.',
    sugerido: 'NF_0026_competencia_errada.pdf',
    preparar: (c) => c.painelProf('ana'),
  },
  {
    grupo: 'Profissional',
    titulo: 'Vários erros na mesma nota',
    nota: 'Cada erro vem numerado, com a explicação em linguagem simples. Aqui: tomador, competência e valor diferente do ciclo.',
    faca: 'Escolha o arquivo sugerido e role até o bloco vermelho.',
    sugerido: 'NF_0026_varios_erros.pdf',
    preparar: (c) => c.painelProf('ana'),
  },
  {
    grupo: 'Profissional',
    titulo: 'Em quarentena: tentar outra nota',
    nota: 'Enquanto a NF 26 não for cancelada, nenhuma outra nota entra. Se a pessoa manda a nota corrigida antes da cancelada, o portal recusa e pede a cancelada. A trava continua (e atravessa ciclos).',
    faca: 'Escolha a nota correta (NF 27).',
    sugerido: 'NF_0027_correta.pdf',
    preparar: (c) => {
      c.servidor.definirSituacao('ana', 'Psicologia', { nf: null, trava: { ...TRAVA_COMPETENCIA } });
      c.painelProf('ana');
    },
  },
  {
    grupo: 'Profissional',
    titulo: 'Enviar a NF cancelada',
    nota: 'Com o PDF da NF cancelada, a trava sai e o envio volta ao normal. A cancelada fica guardada na pasta Quarentena.',
    faca: 'Escolha a NF 26 cancelada.',
    sugerido: 'NF_0026_cancelada.pdf',
    preparar: (c) => {
      c.servidor.definirSituacao('ana', 'Psicologia', { nf: null, trava: { ...TRAVA_COMPETENCIA } });
      c.painelProf('ana');
    },
  },
  {
    grupo: 'Profissional',
    titulo: 'Enviar a nota correta',
    nota: 'Nota certa: recebida na hora, salva na pasta de notas e a pessoa sai da fila de lembretes do WhatsApp. O painel mostra quando chegou e o pagamento previsto.',
    faca: 'Escolha a nota correta (NF 27).',
    sugerido: 'NF_0027_correta.pdf',
    preparar: (c) => {
      c.servidor.definirSituacao('ana', 'Psicologia', { nf: null, trava: { ...TRAVA_COMPETENCIA } });
      c.servidor.definirSituacao('ana', 'Psicologia', { nf: null, trava: null });
      c.painelProf('ana');
    },
  },
  {
    grupo: 'Profissional',
    titulo: 'Nota já registrada',
    nota: 'O servidor confere o número e o CNPJ: nota já registrada (por exemplo, a de outra pessoa) é recusada, sem travar ninguém.',
    faca: 'Escolha o arquivo sugerido.',
    sugerido: 'NF_0118_outro_profissional.pdf',
    preparar: (c) => c.painelProf('ana'),
  },
  {
    grupo: 'Profissional',
    titulo: 'Prazo encerrado',
    nota: 'Depois do prazo (26/12 às 18:00), o painel fica vermelho. A nota ainda é aceita, mas como atrasada: vai para a pasta Atrasadas e para o e-mail de atrasados, fora do pagamento regular.',
    faca: 'Envie a nota correta e veja o registro "Sucesso - atraso" nos bastidores.',
    sugerido: 'NF_0027_correta.pdf',
    preparar: (c) => {
      c.momento('ATRASO');
      c.painelProf('ana');
    },
  },
  {
    grupo: 'Profissional',
    titulo: 'Ciclo fechado',
    nota: 'Depois da janela de atraso (31/12 às 23:50), o envio fecha até o próximo ciclo. A mesma tela aparece antes do OK da gestão.',
    preparar: (c) => {
      c.momento('FECHADO');
      c.painelProf('ana');
    },
  },
  {
    grupo: 'Profissional',
    titulo: 'Profissional em duas áreas',
    nota: 'Quem atende em mais de uma área vê um bloco por área, cada um com a sua NF e o seu botão (nome da área em vermelho). Se a nota de uma área é enviada no botão da outra, o portal percebe pelo valor e avisa.',
    faca: 'No botão “NF de Clínica geral”, escolha a nota da Ginecologia.',
    sugerido: 'NF_0813_ginecologia.pdf',
    preparar: (c) => c.painelProf('carla'),
  },
  {
    grupo: 'Profissional',
    titulo: 'Senha errada e bloqueio',
    nota: 'Três tentativas erradas seguidas bloqueiam o CPF. Só um Admin desbloqueia (último passo). CPF que não está no cadastro recebe a mesma mensagem, sem contar tentativa.',
    faca: 'Clique em “Senha errada (Ana)” e em Entrar três vezes. Depois tente com a credencial certa.',
    preparar: (c) => c.telaLogin('prof'),
  },
  {
    grupo: 'Gestão',
    titulo: 'Login da gestão',
    nota: 'A gestão entra pela mesma tela, em /gestao/. Cada gestor vê só as suas áreas; o Admin vê todas.',
    faca: 'Clique em “Gabriela Lima · Gestão” e em Entrar.',
    preparar: (c) => {
      c.servidor.definirPublicado('Psicologia', false);
      c.telaLogin('gestao');
    },
  },
  {
    grupo: 'Gestão',
    titulo: 'Upload do relatório e conferência',
    nota: 'A gestão sobe o relatório de horas. O sistema confere com o cadastro: total, quem está sem cadastro, valor zerado, telefone. Avisos não impedem o OK. Antes do OK, o profissional vê "Aguarde a finalização do relatório financeiro".',
    faca: 'Clique na área de envio e escolha o relatório sugerido.',
    sugerido: 'relatorio_horas_dezembro.xlsx',
    preparar: (c) => {
      c.servidor.definirPublicado('Psicologia', false);
      c.gestao('gabriela', 'Psicologia');
    },
  },
  {
    grupo: 'Gestão',
    titulo: 'Publicar (OK)',
    nota: 'O OK pede dois cliques. Ao publicar, os valores vão para o painel de cada profissional, a planilha base e os PDFs individuais vão para o Drive, e o WhatsApp "NF disponível" sai para todos com valor.',
    faca: 'Clique em Publicar (OK) e em Confirmar publicação. Depois, troque para Profissional e entre como Ana.',
    preparar: async (c) => {
      c.servidor.definirPublicado('Psicologia', false);
      c.gestao('gabriela', 'Psicologia');
      await c.relatorio('relatorio_horas_dezembro.xlsx');
    },
  },
  {
    grupo: 'Gestão',
    titulo: 'Relatório com bloqueio',
    nota: 'Bloqueio impede o OK: o botão de publicar nem aparece. Aqui, a vigência do arquivo é de outro mês. Com o arquivo certo, esta área aceita ajustes manuais com justificativa, que aparecem para o profissional.',
    faca: 'Escolha o relatório de agosto. Depois, o de dezembro, e abra “Ajustes manuais”.',
    sugerido: 'pega_plantao_agosto.xlsx',
    preparar: (c) => {
      c.servidor.definirPublicado('Clínica geral', false);
      c.gestao('admin', 'Clínica geral');
    },
  },
  {
    grupo: 'Gestão',
    titulo: 'Envio de NF: quem já enviou',
    nota: 'Depois do OK, a gestão acompanha quem enviou (e quando, por quem), quem está pendente e quem tem NF em quarentena. Abaixo, a relação publicada: geral e individual, igual ao que cada profissional vê.',
    faca: 'Veja a Ana com "NF com erro". Abra um profissional em "Individual".',
    preparar: (c) => {
      c.servidor.definirSituacao('ana', 'Psicologia', { nf: null, trava: { ...TRAVA_COMPETENCIA } });
      c.gestao('gabriela', 'Psicologia');
    },
  },
  {
    grupo: 'Gestão',
    titulo: 'Admin: novo envio e desbloqueio',
    nota: 'Só o Admin libera um novo envio do relatório já publicado (o reenvio pede justificativa) e desbloqueia CPFs.',
    faca: 'Role até “CPFs bloqueados”: Desbloquear e Confirmar. Em “Relação publicada”: Liberar novo envio e Confirmar liberação.',
    preparar: (c) => {
      c.servidor.bloquear('12345678909');
      c.gestao('admin', 'Psicologia');
    },
  },
]);

/**
 * @typedef {Object} Roteiro
 * @property {(indice: number) => Promise<void>} ir
 * @property {() => Promise<void>} proximo
 * @property {() => Promise<void>} anterior
 * @property {() => string} sugerido
 * @property {() => number} atual
 */

/**
 * Liga a lista de passos, a nota e os botões de navegação.
 * @param {{controle: ControleDemo, antesDoPasso: () => void, registrar: (canal: string, texto: string) => void}} deps
 * @returns {Roteiro}
 */
const criarRoteiro = ({ controle, antesDoPasso, registrar }) => {
  const lista = byId('demoPassos');
  const nota = byId('demoNota');
  const contador = byId('demoContador');
  let atual = -1;

  const itens = PASSOS.map((p, i) => {
    const botao = createEl('button', {
      className: 'demo-passo',
      attrs: { type: 'button', 'data-grupo': p.grupo },
      children: [
        createEl('span', { className: 'demo-passo-num', text: String(i + 1) }),
        createEl('span', { className: 'demo-passo-titulo', text: p.titulo }),
      ],
    });
    botao.addEventListener('click', () => { ir(i); });
    return botao;
  });
  /** Títulos de grupo antes do primeiro passo de cada grupo. */
  lista.replaceChildren(...itens.flatMap((botao, i) => [
    i === 0 || PASSOS[i - 1].grupo !== PASSOS[i].grupo
      ? createEl('li', { className: 'demo-grupo', text: PASSOS[i].grupo })
      : null,
    createEl('li', { children: [botao] }),
  ].filter(Boolean)));

  const mostrarNota = () => {
    const p = PASSOS[atual];
    nota.replaceChildren(...[
      createEl('p', { className: 'demo-rotulo', text: `Passo ${atual + 1} de ${PASSOS.length} · ${p.grupo}` }),
      createEl('h2', { className: 'demo-nota-titulo', text: p.titulo }),
      createEl('p', { className: 'demo-nota-texto', text: p.nota }),
      p.faca ? createEl('p', { className: 'demo-nota-faca', text: p.faca }) : null,
      p.sugerido ? createEl('p', { className: 'demo-nota-arquivo', text: `Arquivo: ${p.sugerido}` }) : null,
    ].filter(Boolean));
    contador.textContent = `${atual + 1}/${PASSOS.length}`;
    itens.forEach((b, i) => b.classList.toggle('ativo', i === atual));
    itens[atual].scrollIntoView({ block: 'nearest' });
  };

  /**
   * @param {number} indice
   * @returns {Promise<void>}
   */
  async function ir(indice) {
    if (indice < 0 || indice >= PASSOS.length) return;
    atual = indice;
    antesDoPasso();
    registrar('Passo', `${indice + 1}. ${PASSOS[indice].titulo}`);
    mostrarNota();
    await PASSOS[indice].preparar(controle);
  }

  byId('demoProximo').addEventListener('click', () => { ir(atual + 1); });
  byId('demoAnterior').addEventListener('click', () => { ir(atual - 1); });

  return Object.freeze({
    ir,
    proximo: () => ir(atual + 1),
    anterior: () => ir(atual - 1),
    sugerido: () => PASSOS[atual]?.sugerido ?? '',
    atual: () => atual,
  });
};

export default criarRoteiro;
