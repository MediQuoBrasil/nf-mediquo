/**
 * @file Demonstração: servidor simulado (em memória). Faz o papel do Web App do Apps Script:
 * login com bloqueio de 3 tentativas, painel, envio da NF (quarentena, trava, cancelada),
 * conferência e OK do relatório, envios, relação publicada, liberação e desbloqueio.
 * Cada ação registra em "Nos bastidores" o que o sistema real gravaria (log, Drive, WhatsApp…).
 * As mensagens de recusa são as mesmas de `04_Erros.gs`.
 */

import { formatMoney } from '../core/money-utils.js';
import { estadoDoCiclo, formatarInstante } from '../portal/situacao.js';
import {
  AVISOS_EXTRAS, ENVIOS_FIXOS, FORA_DO_RELATORIO, GESTORES, MARCOS, MOMENTOS, PROFISSIONAIS, RELATORIOS,
} from './dados.js';

/** @typedef {import('./dados.js').Pessoa} Pessoa */
/** @typedef {import('./dados.js').Momento} Momento */
/** @typedef {import('./dados.js').ProfissionalRelatorio} ProfissionalRelatorio */
/** @typedef {import('./arquivos.js').ArquivoRelatorio} ArquivoRelatorio */
/** @typedef {import('./bastidores.js').Bastidores} Bastidores */
/** @typedef {import('../portal/erros-nf.js').ErroNf} ErroNf */

/**
 * @typedef {Object} Resposta
 * @property {boolean} ok
 * @property {string} codigo
 * @property {string} [mensagem]
 * @property {any} [dados]
 */

/** Mensagens das recusas (as mesmas do servidor real). */
const MENSAGENS = Object.freeze({
  CREDENCIAL_INVALIDA: 'CPF, data de nascimento ou código incorretos.',
  BLOQUEADO: 'Acesso bloqueado. Procure a gestão.',
  NF_FORA_DO_PRAZO: 'O envio de NF não está aberto agora.',
  NF_SEM_VALOR: 'Não há valor a receber neste ciclo.',
  NF_JA_RECEBIDA: 'Já existe NF recebida neste ciclo.',
  NF_REPETIDA: 'Esta NF já foi registrada antes.',
  REENVIO_SEM_JUSTIFICATIVA: 'Este ciclo já foi publicado. Para reenviar, escreva a justificativa.',
  REENVIO_NAO_LIBERADO: 'O relatório deste ciclo já foi publicado. Um novo envio só com liberação de um Admin.',
  PRAZO_NF_PASSOU: 'O prazo da NF deste ciclo já passou. Só um Admin publica, informando o novo prazo.',
  OK_BLOQUEADO: 'O OK não é possível: veja os bloqueios da conferência.',
});

const MAX_TENTATIVAS = 3;

/**
 * @param {string} codigo
 * @returns {Resposta}
 */
const recusa = (codigo) => ({ ok: false, codigo, mensagem: MENSAGENS[codigo] ?? 'Não foi possível concluir.' });

/**
 * @param {any} [dados]
 * @returns {Resposta}
 */
const sucesso = (dados) => ({ ok: true, codigo: 'OK', dados });

/**
 * Nome no padrão do Drive: "ANA RIBEIRO - NF 27 - 3.330,00.pdf".
 * @param {string} nome
 * @param {string} numero
 * @param {number} valorCentavos
 * @returns {string}
 */
const nomeArquivoDrive = (nome, numero, valorCentavos) => `${nome.toUpperCase()} - NF ${numero || 'SN'} - ${formatMoney(valorCentavos).replace('R$ ', '')}.pdf`;

/**
 * @typedef {Object} SituacaoNf
 * @property {{recebidaEm: number, numero: string, janela: string, quem: string}|null} nf
 * @property {{numero: string, desde: number, frentes: string[], erros: ErroNf[]}|null} trava
 */

/**
 * @typedef {Object} CicloArea
 * @property {boolean} publicado
 * @property {number} versao
 * @property {number|null} okEm
 * @property {string} okPor
 * @property {boolean} reenvioLiberado
 * @property {string} liberadoPor
 * @property {number} prazoNf
 * @property {ProfissionalRelatorio[]} relacao  Vinculados publicados (com valor final).
 */

/**
 * @typedef {Object} EstadoDemo
 * @property {Momento} momento
 * @property {Record<string, CicloArea>} ciclos
 * @property {Record<string, SituacaoNf>} nfs        Chave `pessoa|área`.
 * @property {Set<string>} numeros                   NFs já registradas (nº).
 * @property {Record<string, number>} tentativas     Por CPF.
 * @property {Record<string, number>} bloqueios      CPF → instante.
 */

const AREAS = Object.freeze(Object.keys(RELATORIOS));

/**
 * Valor final de uma linha do relatório.
 * @param {ProfissionalRelatorio} p
 * @returns {number}
 */
export const valorFinal = (p) => p.ajustes.reduce((acc, a) => acc + a.sinal * a.valorCentavos, p.totalCentavos);

/**
 * @typedef {Map<string, Array<{sinal: number, valorCentavos: number, justificativa: string}>>} AjustesManuais
 *   Por nome no relatório.
 */

/**
 * Relatório de exemplo da área com os ajustes manuais da conferência.
 * @param {string} area
 * @param {AjustesManuais} [ajustes]
 * @returns {ProfissionalRelatorio[]}
 */
const relatorioComAjustes = (area, ajustes = new Map()) => RELATORIOS[area].map((p) => (ajustes.has(p.nomeRelatorio)
  ? { ...p, ajustes: [...p.ajustes, ...(ajustes.get(p.nomeRelatorio) ?? [])] }
  : p));

/**
 * Relação publicada de uma área (só os vinculados ao cadastro).
 * @param {string} area
 * @param {AjustesManuais} [ajustes]
 * @returns {ProfissionalRelatorio[]}
 */
const relacaoDe = (area, ajustes) => relatorioComAjustes(area, ajustes).filter((p) => p.nomeCadastro !== '');

/**
 * Ciclo da área, publicado ou não.
 * @param {boolean} publicado
 * @param {string} area
 * @returns {CicloArea}
 */
const novoCiclo = (publicado, area) => ({
  publicado,
  versao: publicado ? 1 : 0,
  okEm: publicado ? Date.parse('2026-12-21T16:40:00-03:00') : null,
  okPor: publicado ? 'Gabriela Lima' : '',
  reenvioLiberado: false,
  liberadoPor: '',
  prazoNf: MARCOS.prazoNf,
  relacao: publicado ? relacaoDe(area) : [],
});

/**
 * Estado inicial: todas as áreas publicadas, ninguém da demonstração enviou NF.
 * @returns {EstadoDemo}
 */
const estadoInicial = () => ({
  momento: 'ABERTO',
  ciclos: Object.fromEntries(AREAS.map((a) => [a, novoCiclo(true, a)])),
  nfs: {},
  numeros: new Set(Object.values(ENVIOS_FIXOS).map((e) => e.numero ?? '').filter(Boolean)),
  tentativas: {},
  bloqueios: {},
});

/**
 * @typedef {ReturnType<typeof criarServidor>} Servidor
 */

/**
 * Cria o servidor simulado.
 * @param {Bastidores} bastidores
 */
const criarServidor = (bastidores) => {
  /** @type {EstadoDemo} */
  let estado = estadoInicial();

  const agora = () => MOMENTOS[estado.momento].agora;

  /**
   * Ciclo no formato público (painel do profissional).
   * @param {string} area
   * @returns {import('../portal/situacao.js').CicloPublico & Record<string, any>}
   */
  const cicloPublico = (area) => {
    const c = estado.ciclos[area];
    return {
      mes: MARCOS.mes,
      vigencia: MARCOS.vigencia,
      prazoNf: c.prazoNf,
      fimJanelaAtraso: MARCOS.fimJanelaAtraso,
      pagamento: MARCOS.pagamento,
      publicado: c.publicado,
    };
  };

  /**
   * @param {string} pessoaId
   * @param {string} area
   * @returns {SituacaoNf}
   */
  const situacao = (pessoaId, area) => {
    const chave = `${pessoaId}|${area}`;
    if (!estado.nfs[chave]) estado.nfs[chave] = { nf: null, trava: null };
    return estado.nfs[chave];
  };

  /**
   * Linha publicada da pessoa na área (null = sem valor ou ciclo não publicado).
   * @param {string} nome
   * @param {string} area
   * @returns {ProfissionalRelatorio|null}
   */
  const linhaPublicada = (nome, area) => estado.ciclos[area].relacao.find((p) => p.nomeCadastro === nome) ?? null;

  /**
   * Valores no formato do painel (`blocoValores`).
   * @param {ProfissionalRelatorio} p
   * @returns {Record<string, any>}
   */
  const valoresDoPainel = (p) => ({
    nomeRelatorio: p.nomeRelatorio,
    nomeCadastro: p.nomeCadastro,
    totalCentavos: p.totalCentavos,
    ajustes: p.ajustes,
    valorFinalCentavos: valorFinal(p),
    detalhe: p.detalhe,
    justificativas: { adicoes: [], subtracoes: [] },
  });

  // ─── Login ───────────────────────────────────────────────

  /**
   * Login (profissional ou gestão), com 3 tentativas por CPF.
   * @param {'prof'|'gestao'} portal
   * @param {{campo1: string, campo2: string}} credencial
   * @returns {Resposta}
   */
  const login = (portal, credencial) => {
    const pessoas = portal === 'prof' ? PROFISSIONAIS : GESTORES;
    const cpf = credencial.campo1.slice(0, 11);
    const pessoa = pessoas.find((p) => p.cpf === cpf);
    const logDe = (p) => (portal === 'gestao' ? 'Log_Gestão' : `Log_${p.areas[0]}`);
    if (!pessoa) {
      bastidores.registrar('Log', `${portal === 'gestao' ? 'Log_Gestão' : 'Log da área'} · Login · CPF fora do cadastro (resposta genérica, não conta tentativa)`);
      return recusa('CREDENCIAL_INVALIDA');
    }
    if (estado.bloqueios[cpf]) {
      bastidores.registrar('Log', `${logDe(pessoa)} · Login · ${pessoa.nome} · Bloqueado`);
      return recusa('BLOQUEADO');
    }
    const certa = credencial.campo1 === `${pessoa.cpf}${pessoa.codigo}` && credencial.campo2 === `${pessoa.nascimento}${pessoa.codigo}`;
    if (!certa) {
      const tentativas = (estado.tentativas[cpf] ?? 0) + 1;
      estado.tentativas[cpf] = tentativas;
      if (tentativas >= MAX_TENTATIVAS) {
        estado.bloqueios[cpf] = agora();
        bastidores.registrar('Log', `${logDe(pessoa)} · Login · ${pessoa.nome} · Bloqueado (3ª tentativa errada)`);
        bastidores.registrar('Planilha', `Bloqueios · CPF de ${pessoa.nome} bloqueado. Só um Admin desbloqueia.`);
        return recusa('BLOQUEADO');
      }
      bastidores.registrar('Log', `${logDe(pessoa)} · Login · ${pessoa.nome} · Falha - credencial inválida (tentativa ${tentativas} de ${MAX_TENTATIVAS})`);
      return recusa('CREDENCIAL_INVALIDA');
    }
    estado.tentativas[cpf] = 0;
    bastidores.registrar('Log', `${logDe(pessoa)} · Login · ${pessoa.nome} · Sucesso`);
    bastidores.registrar('Sessão', 'Token aleatório de 256 bits no CacheService (30 min de inatividade, 8 h no máximo)');
    return sucesso(pessoa);
  };

  // ─── Profissional ────────────────────────────────────────

  /**
   * Painel do profissional (o mesmo formato de `prof.painel`).
   * @param {Pessoa} pessoa
   * @returns {{nome: string, areas: Array<Record<string, any>>}}
   */
  const painel = (pessoa) => ({
    nome: pessoa.nome,
    areas: pessoa.areas.map((area) => {
      const linha = estado.ciclos[area].publicado ? linhaPublicada(pessoa.nome, area) : null;
      const s = situacao(pessoa.id, area);
      return {
        area,
        nome: pessoa.nome,
        valores: linha ? valoresDoPainel(linha) : null,
        nf: s.nf ? { ...s.nf } : null,
        trava: s.trava ? { ...s.trava } : null,
      };
    }),
  });

  /**
   * Ciclos públicos das áreas da pessoa.
   * @param {Pessoa} pessoa
   * @returns {Record<string, any>}
   */
  const ciclosDe = (pessoa) => Object.fromEntries(pessoa.areas.map((a) => [a, cicloPublico(a)]));

  /**
   * Recusa feita no navegador (registrada no log da área).
   * @param {Pessoa} pessoa
   * @param {string} area
   * @param {string} resultado
   * @param {string} quem
   */
  const registrarRecusa = (pessoa, area, resultado, quem) => {
    bastidores.registrar('Log', `Log_${area} · Upload NF · ${quem} · ${pessoa.nome} · ${resultado}`);
  };

  /**
   * Envio da NF já analisada no navegador (`prof.nf`).
   * @param {Pessoa} pessoa
   * @param {{area: string, veredito: 'ACEITA'|'QUARENTENA'|'CANCELADA', numero: string, valorCentavos: number,
   *   frentes: string[], erros: ErroNf[], quem: string, nomeArquivo: string}} envio
   * @returns {Resposta}
   */
  const enviarNf = (pessoa, envio) => {
    const { area, quem } = envio;
    const s = situacao(pessoa.id, area);
    const log = (resultado) => bastidores.registrar('Log', `Log_${area} · Upload NF · ${quem} · ${pessoa.nome} · ${resultado}`);
    const ciclo = cicloPublico(area);
    const estadoCiclo = estadoDoCiclo(ciclo, agora());
    if (envio.veredito === 'CANCELADA') {
      const numero = s.trava?.numero ?? '';
      s.trava = null;
      log(`Sucesso - cancelada (destrava NF ${numero || 'SN'})`);
      bastidores.registrar('Drive', `${area}/Quarentena/CANCELADA - NF ${numero || 'SN'} - ${envio.nomeArquivo}`);
      bastidores.registrar('Planilha', `Travamentos · trava de ${pessoa.nome} liberada (envio da NF reaberto)`);
      return sucesso({ situacao: 'CANCELADA', destravouNf: numero });
    }
    if (estadoCiclo === 'AGUARDANDO_RELATORIO' || estadoCiclo === 'FECHADO') {
      log('Recusado - envio fechado');
      return recusa('NF_FORA_DO_PRAZO');
    }
    const linha = linhaPublicada(pessoa.nome, area);
    if (!linha || valorFinal(linha) === 0) {
      log('Recusado - sem valor no ciclo');
      return recusa('NF_SEM_VALOR');
    }
    if (s.nf) {
      log('Recusado - NF já recebida');
      return recusa('NF_JA_RECEBIDA');
    }
    if (estado.numeros.has(envio.numero)) {
      log('Recusado - NF repetida');
      return recusa('NF_REPETIDA');
    }
    estado.numeros.add(envio.numero);
    if (envio.veredito === 'QUARENTENA') {
      s.trava = {
        numero: envio.numero, desde: agora(), frentes: envio.frentes, erros: envio.erros,
      };
      log(`Falha - ${envio.frentes.join(' e ')}`);
      bastidores.registrar('Drive', `${area}/Quarentena/QUARENTENA - ${nomeArquivoDrive(pessoa.nome, envio.numero, envio.valorCentavos)}`);
      bastidores.registrar('Planilha', `Travamentos · ${pessoa.nome} travado(a) em ${area} até enviar a NF ${envio.numero} cancelada`);
      return sucesso({ situacao: 'QUARENTENA', numero: envio.numero });
    }
    const janela = estadoCiclo === 'ABERTO' ? 'NO_PRAZO' : 'ATRASO';
    s.nf = {
      recebidaEm: agora(), numero: envio.numero, janela, quem,
    };
    log(janela === 'NO_PRAZO' ? 'Sucesso' : 'Sucesso - atraso');
    bastidores.registrar('Drive', `${area}/Notas fiscais/${janela === 'ATRASO' ? 'Atrasadas/' : ''}${nomeArquivoDrive(pessoa.nome, envio.numero, envio.valorCentavos)}`);
    bastidores.registrar('WhatsApp', `${pessoa.nome} sai da fila de lembretes do AgendaZap`);
    if (janela === 'ATRASO') bastidores.registrar('E-mail', `A NF vai no e-mail "[ATRASADOS]" ao financeiro, no fim da janela de atraso (${formatarInstante(MARCOS.fimJanelaAtraso)})`);
    return sucesso({ situacao: 'ACEITA', numero: envio.numero, janela });
  };

  // ─── Gestão ──────────────────────────────────────────────

  /**
   * Ciclo no formato da gestão (relatório, envios, relação publicada).
   * @param {string} area
   * @returns {Record<string, any>}
   */
  const cicloGestao = (area) => {
    const c = estado.ciclos[area];
    const publico = cicloPublico(area);
    return {
      ...publico,
      prazoRelatorio: MARCOS.prazoRelatorio,
      okEm: c.okEm,
      versao: c.versao,
      reenvioLiberado: c.reenvioLiberado,
      estado: estadoDoCiclo(publico, agora()),
    };
  };

  /**
   * Conferência do relatório (o mesmo formato de `gestao.conferir`).
   * @param {ArquivoRelatorio} arquivo
   * @param {AjustesManuais} ajustes
   * @returns {Record<string, any>}
   */
  const conferir = (arquivo, ajustes) => {
    const { area } = arquivo;
    const profissionais = relatorioComAjustes(area, ajustes).map((p) => ({
      nomeNoRelatorio: p.nomeRelatorio,
      nomeCadastro: p.nomeCadastro,
      totalCentavos: p.totalCentavos,
      ajustes: p.ajustes,
      valorFinalCentavos: valorFinal(p),
      linhas: p.detalhe.linhas.length,
    }));
    const avisos = [
      ...profissionais.filter((p) => !p.nomeCadastro)
        .map((p) => ({ codigo: 'SEM_CADASTRO', profissional: p.nomeNoRelatorio, mensagem: 'Sem vínculo com o cadastro da área' })),
      ...profissionais.filter((p) => p.valorFinalCentavos === 0)
        .map((p) => ({ codigo: 'VALOR_ZERADO', profissional: p.nomeNoRelatorio, mensagem: 'Valor final R$ 0,00' })),
      ...AVISOS_EXTRAS[area],
    ];
    const bloqueios = [];
    if (!arquivo.vigenciaCerta) {
      const item = {
        codigo: 'VIGENCIA_DIFERENTE', profissional: '', mensagem: `Vigência do arquivo (${arquivo.vigencia}) diferente do ciclo ${MARCOS.mes}`,
      };
      (area === 'Clínica geral' ? bloqueios : avisos).push(item);
    }
    const estadoCiclo = cicloGestao(area).estado;
    if (estadoCiclo === 'FECHADO') bloqueios.push({ codigo: 'CICLO_FECHADO', profissional: '', mensagem: 'A janela deste ciclo já terminou' });
    bastidores.registrar('Log', `Log_Gestão · Upload planilha · ${area} · ${bloqueios.length ? 'Bloqueado na conferência' : 'Sucesso'}`);
    return {
      hash: `demo-${area}-${arquivo.nome}`,
      area,
      vigencia: arquivo.vigencia,
      ciclo: cicloGestao(area),
      estadoCiclo,
      totalGeralCentavos: profissionais.reduce((acc, p) => acc + p.valorFinalCentavos, 0),
      quantidade: profissionais.length,
      linhasDetalhe: profissionais.reduce((acc, p) => acc + p.linhas, 0),
      profissionais,
      avisos,
      bloqueios,
    };
  };

  /**
   * OK da gestão (`gestao.ok`).
   * @param {string} area
   * @param {{bloqueios: unknown[]}} conferencia
   * @param {Pessoa} gestor
   * @param {{justificativa?: string, novoPrazoNf?: string}} extras
   * @param {AjustesManuais} ajustes
   * @returns {Resposta}
   */
  const publicar = (area, conferencia, gestor, extras, ajustes) => {
    const c = estado.ciclos[area];
    if (conferencia.bloqueios.length) return recusa('OK_BLOQUEADO');
    if (c.publicado && !c.reenvioLiberado) return recusa('REENVIO_NAO_LIBERADO');
    if (c.publicado && !extras.justificativa) return recusa('REENVIO_SEM_JUSTIFICATIVA');
    const estadoCiclo = cicloGestao(area).estado;
    if (estadoCiclo !== 'ABERTO' && estadoCiclo !== 'AGUARDANDO_RELATORIO' && !extras.novoPrazoNf) {
      return recusa('PRAZO_NF_PASSOU');
    }
    if (extras.novoPrazoNf) c.prazoNf = Date.parse(`${extras.novoPrazoNf}:00-03:00`) || c.prazoNf;
    c.publicado = true;
    c.versao += 1;
    c.okEm = agora();
    c.okPor = gestor.nome;
    c.reenvioLiberado = false;
    c.liberadoPor = '';
    c.relacao = relacaoDe(area, ajustes);
    const versao = c.versao;
    bastidores.registrar('Log', `Log_Gestão · OK · ${gestor.nome} · ${area} · Sucesso${versao > 1 ? ` - reenvio v${versao}` : ''}`);
    bastidores.registrar('Planilha', `Estado → Ciclos: ${area} PUBLICADO (versão ${versao}) · Valores: ${c.relacao.length} linhas`);
    bastidores.registrar('Drive', `${area}/Dezembro: 21-11-26 a 20-12-26/Planilha base · em minutos, Relatórios individuais (um PDF por profissional)`);
    bastidores.registrar('WhatsApp', `Fila "NF Disponível": ${c.relacao.filter((p) => valorFinal(p) > 0).length} profissionais (AgendaZap, 2 por minuto)`);
    return sucesso({ versao, ciclo: cicloGestao(area) });
  };

  /**
   * Relação publicada (`gestao.publicado` → publicacao).
   * @param {string} area
   * @returns {Record<string, any>|null}
   */
  const publicacao = (area) => {
    const c = estado.ciclos[area];
    if (!c.publicado) return null;
    const profissionais = c.relacao.map(valoresDoPainel);
    return {
      versao: c.versao,
      okEm: c.okEm,
      okPor: c.okPor,
      liberadoPor: c.liberadoPor,
      totalCentavos: profissionais.reduce((acc, p) => acc + p.valorFinalCentavos, 0),
      profissionais,
    };
  };

  /**
   * Quem já enviou a NF (`gestao.publicado` → envios).
   * @param {string} area
   * @returns {Array<Record<string, any>>|null}
   */
  const envios = (area) => {
    const c = estado.ciclos[area];
    if (!c.publicado) return null;
    const daDemo = PROFISSIONAIS.filter((p) => p.areas.includes(area));
    const linhas = c.relacao.map((p) => {
      const valor = valorFinal(p);
      const pessoa = daDemo.find((d) => d.nome === p.nomeCadastro);
      const base = {
        nome: p.nomeCadastro, valorFinalCentavos: valor, recebidaEm: null, janela: '', quem: '', numero: '',
      };
      if (valor === 0) return { ...base, situacao: 'SEM_VALOR' };
      if (pessoa) {
        const s = situacao(pessoa.id, area);
        if (s.trava) return { ...base, situacao: 'TRAVADA', numero: s.trava.numero, recebidaEm: s.trava.desde };
        if (s.nf) return { ...base, situacao: 'ENVIADA', ...s.nf };
        return { ...base, situacao: 'PENDENTE' };
      }
      const fixo = ENVIOS_FIXOS[p.nomeCadastro];
      return fixo ? { ...base, ...fixo } : { ...base, situacao: 'PENDENTE' };
    });
    const fora = FORA_DO_RELATORIO[area].map((nome) => ({
      nome, valorFinalCentavos: null, situacao: 'SEM_VALOR', recebidaEm: null, janela: '', quem: '', numero: '',
    }));
    return [...linhas, ...fora];
  };

  /**
   * Liberação de novo envio (Admin).
   * @param {string} area
   * @param {Pessoa} gestor
   * @returns {Resposta}
   */
  const liberarReenvio = (area, gestor) => {
    const c = estado.ciclos[area];
    c.reenvioLiberado = true;
    c.liberadoPor = gestor.nome;
    bastidores.registrar('Log', `Log_Gestão · Liberação de reenvio · ${gestor.nome} · ${area} · Sucesso - publicado v${c.versao}`);
    return sucesso();
  };

  /**
   * CPFs bloqueados (Admin).
   * @returns {Array<{cpf: string, nome: string, areas: string[], bloqueadoEm: string}>}
   */
  const bloqueados = () => Object.entries(estado.bloqueios).map(([cpf, instante]) => {
    const pessoa = [...PROFISSIONAIS, ...GESTORES].find((p) => p.cpf === cpf);
    return {
      cpf, nome: pessoa?.nome ?? '', areas: pessoa?.areas ?? [], bloqueadoEm: formatarInstante(instante),
    };
  });

  /**
   * Desbloqueio (Admin).
   * @param {string} cpf
   * @param {Pessoa} gestor
   * @returns {Resposta}
   */
  const desbloquear = (cpf, gestor) => {
    const estava = Boolean(estado.bloqueios[cpf]);
    delete estado.bloqueios[cpf];
    estado.tentativas[cpf] = 0;
    if (estava) bastidores.registrar('Log', `Log_Gestão · Desbloqueio de CPF · ${gestor.nome} · Sucesso`);
    return sucesso({ desbloqueado: estava });
  };

  // ─── Preparação dos passos do roteiro ─────────────────────

  return Object.freeze({
    agora,
    momento: () => estado.momento,
    /** @param {Momento} m */
    definirMomento: (m) => { estado.momento = m; },
    reiniciar: () => { estado = estadoInicial(); },
    /**
     * Publica ou volta a área para "aguardando relatório".
     * @param {string} area
     * @param {boolean} publicado
     */
    definirPublicado: (area, publicado) => { estado.ciclos[area] = novoCiclo(publicado, area); },
    /**
     * Coloca a pessoa numa situação de NF (para pular direto a um passo).
     * @param {string} pessoaId
     * @param {string} area
     * @param {SituacaoNf} s
     */
    definirSituacao: (pessoaId, area, s) => {
      estado.nfs[`${pessoaId}|${area}`] = { nf: s.nf ? { ...s.nf } : null, trava: s.trava ? { ...s.trava } : null };
      [s.nf?.numero, s.trava?.numero].filter(Boolean).forEach((n) => estado.numeros.add(/** @type {string} */ (n)));
    },
    /** @param {string} numero */
    esquecerNumero: (numero) => { estado.numeros.delete(numero); },
    /** @param {string} cpf */
    bloquear: (cpf) => {
      estado.bloqueios[cpf] = agora();
      estado.tentativas[cpf] = MAX_TENTATIVAS;
    },
    login,
    painel,
    ciclosDe,
    registrarRecusa,
    enviarNf,
    cicloGestao,
    conferir,
    publicar,
    publicacao,
    envios,
    liberarReenvio,
    bloqueados,
    desbloquear,
  });
};

export default criarServidor;
