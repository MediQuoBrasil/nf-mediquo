/**
 * @file Configuração do Portal NF (spec §4.2 e §4.5).
 *
 * Fonte: planilha "Portal NF · Configuração" (a que hospeda este script), abas
 * `Parametros`, `Templates_Email`, `Siglas`, `Particulas` e `DePara_Relatorio`.
 * A lista de áreas vem das abas do cadastro (todas menos "Gestão").
 *
 * Cache `cfg` (Script, 6 h). Invalidação: menu "Recarregar configuração" e gatilhos
 * `onChange` da configuração e do cadastro (80_Gatilhos.gs). Config inválida nunca
 * é gravada no cache e nunca ganha valor padrão: a operação para com `ConfigError`.
 *
 * Nada de chamadas a serviços no carregamento do arquivo: tudo é lido sob demanda.
 */

/** Aba do cadastro que não é área. */
const ABA_GESTAO = 'Gestão';

/**
 * @readonly
 */
const ABAS_CONFIG = Object.freeze({
  PARAMETROS: 'Parametros',
  TEMPLATES_EMAIL: 'Templates_Email',
  SIGLAS: 'Siglas',
  PARTICULAS: 'Particulas',
  DE_PARA: 'DePara_Relatorio',
});

/**
 * @readonly
 */
const CACHE_CONFIG = Object.freeze({ CHAVE: 'cfg', TTL_S: 21600 });

/** @type {ReadonlyArray<string>} */
const MODELOS_RELATORIO = Object.freeze([
  'v1_atual', 'pega_plantao', 'v2_geral_mais_individual', 'v3_so_geral',
]);

/** @type {ReadonlyArray<string>} */
const PLACEHOLDERS_EMAIL = Object.freeze(['area', 'mes', 'inicio', 'fim', 'pendentes', 'prazo_nf']);

/** @type {ReadonlyArray<string>} */
const PLACEHOLDERS_PASTA = Object.freeze(['Mes', 'inicio', 'fim']);

/**
 * @readonly
 */
const PADROES_CONFIG = Object.freeze({
  ID_DRIVE: /^[A-Za-z0-9_-]{20,100}$/,
  ID_NUMERICO: /^\d{1,12}$/,
  EMAIL: /^[^\s@;,]+@[^\s@;,]+\.[^\s@;,]+$/,
});

/**
 * Chaves fixas da aba `Parametros` (as de cronograma estão em CHAVES_CRONOGRAMA;
 * as por área são `modelo_relatorio.{Área}` e `ajuste_manual.{Área}`).
 * @readonly
 */
const CHAVES_CONFIG = Object.freeze({
  cadastroId: 'planilha.cadastro_id',
  estadoId: 'planilha.estado_id',
  logsId: 'planilha.logs_id',
  raizId: 'drive.raiz_id',
  pastaCicloTemplate: 'drive.pasta_ciclo_template',
  filaInicioDiario: 'fila.inicio_diario',
  filaCriticoHorarios: 'fila.critico_horarios',
  filaPorMinuto: 'fila.por_minuto',
  azServico: 'agendazap.servico',
  azDisponivel: 'agendazap.atendente.disponivel',
  azLembrete: 'agendazap.atendente.lembrete',
  azCritico: 'agendazap.atendente.critico',
  emailDestinatario: 'email.destinatario',
  emailAlerta: 'email.alerta',
  emailSemPendentes: 'email.texto_sem_pendentes',
  testeAtivo: 'teste.ativo',
  testeDeslocamentoDias: 'teste.deslocamento_dias',
});

/** Tipos de template de e-mail exigidos (§13). */
const TEMPLATES_EXIGIDOS = Object.freeze(['no_prazo', 'atrasados']);

/**
 * @readonly
 */
const PREFIXOS_AREA = Object.freeze({
  modelo: 'modelo_relatorio.',
  ajuste: 'ajuste_manual.',
});

/**
 * @typedef {Object} ConfigArea
 * @property {string} modeloRelatorio Um de MODELOS_RELATORIO.
 * @property {boolean} ajusteManual
 */

/**
 * @typedef {Object} DeParaRelatorio
 * @property {string} area
 * @property {string} nomeRelatorio  Como está no relatório.
 * @property {string} nomeCadastro   Como está no cadastro.
 */

/**
 * @typedef {Object} TemplateEmail
 * @property {string} assunto
 * @property {string} corpo
 */

/**
 * @typedef {Object} ConfigPortal
 * @property {{cadastroId: string, estadoId: string, logsId: string}} planilhas
 * @property {{raizId: string, pastaCicloTemplate: string}} drive
 * @property {ConfigCronograma} cronograma
 * @property {string[]} listaAreas                 Ordem das abas do cadastro.
 * @property {Record<string, ConfigArea>} areas
 * @property {{inicioDiario: HoraMinuto, criticoHorarios: HoraMinuto[], porMinuto: number}} fila
 * @property {{servico: number, atendentes: {disponivel: number, lembrete: number, critico: number}}} agendazap
 * @property {{destinatario: string, alerta: string[], textoSemPendentes: string}} email
 * @property {Record<string, TemplateEmail>} templatesEmail
 * @property {string[]} siglas                     Normalizadas (maiúsculas, sem acento).
 * @property {string[]} particulas                 Normalizadas.
 * @property {DeParaRelatorio[]} deParaRelatorio
 * @property {{ativo: boolean, deslocamentoDias: number}} teste  Modo teste (ver 07_ModoTeste.gs).
 */

/**
 * Conteúdo bruto das abas, já como texto exibido.
 * @typedef {Object} ConfigBruta
 * @property {Array<Array<string>>} parametros     Linhas [chave, valor].
 * @property {Array<Array<string>>} templatesEmail Linhas [tipo, assunto, corpo].
 * @property {Array<Array<string>>} siglas         Linhas [sigla].
 * @property {Array<Array<string>>} particulas     Linhas [partícula].
 * @property {Array<Array<string>>} dePara         Linhas [área, nome no relatório, nome no cadastro].
 */

/* ───────────────────────── Leitores de valor (puros) ───────────────────────── */

/**
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {string}
 * @throws {ConfigError} Vazio ou ausente.
 */
const lerTextoConfig = (parametros, chave) => {
  const valor = normalizarEspacos(parametros[chave]);
  if (valor === '') throw new ConfigError(`${chave}: vazio`);
  return valor;
};

/**
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {string}
 * @throws {ConfigError}
 */
const lerIdDriveConfig = (parametros, chave) => {
  const valor = lerTextoConfig(parametros, chave);
  if (!PADROES_CONFIG.ID_DRIVE.test(valor)) throw new ConfigError(`${chave}: ID do Google inválido`);
  return valor;
};

/**
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {number}
 * @throws {ConfigError}
 */
const lerIdNumericoConfig = (parametros, chave) => {
  const valor = lerTextoConfig(parametros, chave);
  if (!PADROES_CONFIG.ID_NUMERICO.test(valor)) throw new ConfigError(`${chave}: esperado ID numérico`);
  return Number(valor);
};

/**
 * Lista separada por `;` ou `,`. Cada item precisa ser e-mail.
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {string[]}
 * @throws {ConfigError}
 */
const lerEmailsConfig = (parametros, chave) => {
  const itens = lerTextoConfig(parametros, chave).split(/[;,]/).map(normalizarEspacos).filter(Boolean);
  if (itens.length === 0 || !itens.every((item) => PADROES_CONFIG.EMAIL.test(item))) {
    throw new ConfigError(`${chave}: e-mail inválido`);
  }
  return itens;
};

/**
 * Lista de `HH:MM` separada por `;`.
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {HoraMinuto[]}
 * @throws {ConfigError}
 */
const lerHorasConfig = (parametros, chave) => lerTextoConfig(parametros, chave)
  .split(';')
  .map(normalizarEspacos)
  .map((hora, i) => lerHoraConfig({ [`${chave}[${i}]`]: hora }, `${chave}[${i}]`));

/**
 * Confere os placeholders de um texto contra os permitidos.
 * @param {string} texto
 * @param {ReadonlyArray<string>} permitidos
 * @param {string} rotulo Para a mensagem de erro.
 * @returns {string[]} Placeholders usados.
 * @throws {ConfigError} Placeholder desconhecido ou chave solta.
 */
const conferirPlaceholders = (texto, permitidos, rotulo) => {
  const usados = [];
  const semPlaceholders = texto.replace(/\{([^{}]*)\}/g, (_trecho, nome) => {
    if (!permitidos.includes(nome)) throw new ConfigError(`${rotulo}: placeholder desconhecido {${nome}}`);
    usados.push(nome);
    return '';
  });
  if (/[{}]/.test(semPlaceholders)) throw new ConfigError(`${rotulo}: chave { } sem par`);
  return usados;
};

/**
 * Template do nome da pasta do ciclo: precisa de `{inicio}` e `{fim}` (datas com ano, D9).
 * @param {Record<string, string>} parametros
 * @returns {string}
 * @throws {ConfigError}
 */
const lerTemplatePastaConfig = (parametros) => {
  const chave = CHAVES_CONFIG.pastaCicloTemplate;
  const template = lerTextoConfig(parametros, chave);
  const usados = conferirPlaceholders(template, PLACEHOLDERS_PASTA, chave);
  if (!usados.includes('inicio') || !usados.includes('fim')) {
    throw new ConfigError(`${chave}: precisa de {inicio} e {fim}`);
  }
  if (/[/\\]/.test(template)) throw new ConfigError(`${chave}: barra não é permitida no nome da pasta`);
  return template;
};

/* ───────────────────────── Abas (puras) ───────────────────────── */

/**
 * Linhas [chave, valor] → mapa. Chave repetida é erro (qual valor valeria?).
 * @param {Array<Array<string>>} linhas
 * @returns {Record<string, string>}
 * @throws {ConfigError}
 */
const mapearParametros = (linhas) => linhas.reduce((mapa, linha) => {
  const chave = normalizarEspacos(linha[0]);
  if (chave === '') return mapa;
  if (Object.prototype.hasOwnProperty.call(mapa, chave)) {
    throw new ConfigError(`${ABAS_CONFIG.PARAMETROS}: chave repetida ${chave}`);
  }
  return { ...mapa, [chave]: String(linha[1] ?? '').trim() };
}, {});

/**
 * @param {Record<string, string>} parametros
 * @param {string[]} listaAreas
 * @returns {Record<string, ConfigArea>}
 * @throws {ConfigError} Área do cadastro sem modelo ou sem ajuste definido.
 */
const lerConfigAreas = (parametros, listaAreas) => listaAreas.reduce((acc, area) => {
  const chaveModelo = `${PREFIXOS_AREA.modelo}${area}`;
  const chaveAjuste = `${PREFIXOS_AREA.ajuste}${area}`;
  const modelo = normalizarEspacos(parametros[chaveModelo]);
  if (!MODELOS_RELATORIO.includes(modelo)) {
    throw new ConfigError(`${chaveModelo}: esperado ${MODELOS_RELATORIO.join(', ')}`);
  }
  const ajuste = normalizarEspacos(parametros[chaveAjuste]).toLowerCase();
  if (ajuste !== 'sim' && ajuste !== 'nao') throw new ConfigError(`${chaveAjuste}: esperado sim ou nao`);
  return { ...acc, [area]: { modeloRelatorio: modelo, ajusteManual: ajuste === 'sim' } };
}, {});

/**
 * Templates de e-mail: tipo único, assunto e corpo preenchidos, placeholders conhecidos.
 * @param {Array<Array<string>>} linhas
 * @returns {Record<string, TemplateEmail>}
 * @throws {ConfigError}
 */
const lerTemplatesEmail = (linhas) => linhas.reduce((acc, linha) => {
  const tipo = normalizarEspacos(linha[0]);
  if (tipo === '') return acc;
  const rotulo = `${ABAS_CONFIG.TEMPLATES_EMAIL}.${tipo}`;
  if (Object.prototype.hasOwnProperty.call(acc, tipo)) throw new ConfigError(`${rotulo}: tipo repetido`);
  const assunto = String(linha[1] ?? '').trim();
  const corpo = String(linha[2] ?? '').trim();
  if (assunto === '' || corpo === '') throw new ConfigError(`${rotulo}: assunto e corpo são obrigatórios`);
  conferirPlaceholders(assunto, PLACEHOLDERS_EMAIL, `${rotulo}.assunto`);
  conferirPlaceholders(corpo, PLACEHOLDERS_EMAIL, `${rotulo}.corpo`);
  return { ...acc, [tipo]: { assunto, corpo } };
}, {});

/**
 * Confere se os templates exigidos existem.
 * @param {Record<string, TemplateEmail>} templates
 * @returns {Record<string, TemplateEmail>}
 * @throws {ConfigError}
 */
const exigirTemplates = (templates) => {
  const falta = TEMPLATES_EXIGIDOS.find((tipo) => !Object.prototype.hasOwnProperty.call(templates, tipo));
  if (falta) throw new ConfigError(`${ABAS_CONFIG.TEMPLATES_EMAIL}: falta o tipo ${falta}`);
  return templates;
};

/**
 * `sim`/`nao` estrito.
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {boolean}
 * @throws {ConfigError}
 */
const lerSimNaoConfig = (parametros, chave) => {
  const valor = lerTextoConfig(parametros, chave).toLowerCase();
  if (valor !== 'sim' && valor !== 'nao') throw new ConfigError(`${chave}: esperado sim ou nao`);
  return valor === 'sim';
};

/**
 * Lista de palavras de uma coluna (siglas, partículas), normalizadas e sem repetição.
 * @param {Array<Array<string>>} linhas
 * @param {string} aba
 * @returns {string[]}
 * @throws {ConfigError} Item com espaço (precisa ser uma palavra).
 */
const lerListaPalavras = (linhas, aba) => {
  const itens = linhas.map((l) => normalizarNomeComparacao(l[0])).filter(Boolean);
  const comEspaco = itens.find((item) => item.includes(' '));
  if (comEspaco) throw new ConfigError(`${aba}: "${comEspaco}" deve ser uma palavra só`);
  return [...new Set(itens)];
};

/**
 * @param {Array<Array<string>>} linhas
 * @param {string[]} listaAreas
 * @returns {DeParaRelatorio[]}
 * @throws {ConfigError} Área desconhecida, nome vazio ou par repetido.
 */
const lerDeParaRelatorio = (linhas, listaAreas) => {
  const vistos = new Set();
  return linhas
    .map((l) => ({
      area: normalizarEspacos(l[0]),
      nomeRelatorio: normalizarEspacos(l[1]),
      nomeCadastro: normalizarEspacos(l[2]),
    }))
    .filter((d) => d.area !== '' || d.nomeRelatorio !== '' || d.nomeCadastro !== '')
    .map((d, i) => {
      const rotulo = `${ABAS_CONFIG.DE_PARA} linha ${i + 2}`;
      if (!listaAreas.includes(d.area)) throw new ConfigError(`${rotulo}: área desconhecida`);
      if (d.nomeRelatorio === '' || d.nomeCadastro === '') throw new ConfigError(`${rotulo}: nomes obrigatórios`);
      const chave = `${d.area}|${normalizarNomeComparacao(d.nomeRelatorio)}`;
      if (vistos.has(chave)) throw new ConfigError(`${rotulo}: nome no relatório repetido na área`);
      vistos.add(chave);
      return d;
    });
};

/**
 * Valida e tipa toda a configuração. Pura: testável sem planilhas.
 * @param {ConfigBruta} bruta
 * @param {string[]} listaAreas Abas de área do cadastro.
 * @returns {ConfigPortal}
 * @throws {ConfigError} Primeiro problema encontrado.
 */
const validarConfig = (bruta, listaAreas) => {
  if (!Array.isArray(listaAreas) || listaAreas.length === 0) throw new ConfigError('cadastro sem abas de área');
  const p = mapearParametros(bruta.parametros);
  const C = CHAVES_CONFIG;
  return {
    planilhas: {
      cadastroId: lerIdDriveConfig(p, C.cadastroId),
      estadoId: lerIdDriveConfig(p, C.estadoId),
      logsId: lerIdDriveConfig(p, C.logsId),
    },
    drive: { raizId: lerIdDriveConfig(p, C.raizId), pastaCicloTemplate: lerTemplatePastaConfig(p) },
    cronograma: normalizarConfigCronograma(p),
    listaAreas: [...listaAreas],
    areas: lerConfigAreas(p, listaAreas),
    fila: {
      inicioDiario: lerHoraConfig(p, C.filaInicioDiario),
      criticoHorarios: lerHorasConfig(p, C.filaCriticoHorarios),
      porMinuto: lerInteiroConfig(p, C.filaPorMinuto, 1, 2),
    },
    agendazap: {
      servico: lerIdNumericoConfig(p, C.azServico),
      atendentes: {
        disponivel: lerIdNumericoConfig(p, C.azDisponivel),
        lembrete: lerIdNumericoConfig(p, C.azLembrete),
        critico: lerIdNumericoConfig(p, C.azCritico),
      },
    },
    email: {
      destinatario: lerEmailsConfig(p, C.emailDestinatario)[0],
      alerta: lerEmailsConfig(p, C.emailAlerta),
      textoSemPendentes: lerTextoConfig(p, C.emailSemPendentes),
    },
    templatesEmail: exigirTemplates(lerTemplatesEmail(bruta.templatesEmail)),
    siglas: lerListaPalavras(bruta.siglas, ABAS_CONFIG.SIGLAS),
    particulas: lerListaPalavras(bruta.particulas, ABAS_CONFIG.PARTICULAS),
    deParaRelatorio: lerDeParaRelatorio(bruta.dePara, listaAreas),
    teste: {
      ativo: lerSimNaoConfig(p, C.testeAtivo),
      deslocamentoDias: lerInteiroConfig(p, C.testeDeslocamentoDias, 0, 60),
    },
  };
};

/* ───────────────────────── Leitura das planilhas ───────────────────────── */

/**
 * Corpo de uma aba (sem cabeçalho) como texto exibido, num único `getDisplayValues()`.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} nomeAba
 * @param {number} colunas
 * @returns {Array<Array<string>>}
 * @throws {ConfigError} Aba ausente.
 */
const lerCorpoAbaConfig = (ss, nomeAba, colunas) => {
  const aba = ss.getSheetByName(nomeAba);
  if (!aba) throw new ConfigError(`aba ${nomeAba} não encontrada (rode instalarPortal)`);
  const ultima = aba.getLastRow();
  if (ultima < 2) return [];
  return aba.getRange(2, 1, ultima - 1, colunas).getDisplayValues();
};

/**
 * Abre uma planilha por ID; falta de acesso vira ConfigError.
 * @param {string} id
 * @param {string} rotulo
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 * @throws {ConfigError}
 */
const abrirPlanilhaConfigurada = (id, rotulo) => {
  try {
    return SpreadsheetApp.openById(id);
  } catch (erro) {
    throw new ConfigError(`${rotulo}: planilha inacessível (${erro && erro.message})`);
  }
};

/**
 * Abas de área do cadastro (todas menos "Gestão"), na ordem da planilha.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} cadastro
 * @returns {string[]}
 * @throws {ConfigError} Sem aba "Gestão".
 */
const listarAreasDoCadastro = (cadastro) => {
  const nomes = cadastro.getSheets().map((aba) => aba.getName());
  if (!nomes.includes(ABA_GESTAO)) throw new ConfigError(`cadastro sem a aba ${ABA_GESTAO}`);
  return nomes.filter((nome) => nome !== ABA_GESTAO);
};

/**
 * Lê as planilhas, confere acessos e valida. Só roda quando o cache está vazio.
 * @returns {ConfigPortal}
 * @throws {ConfigError}
 */
const lerConfigDasPlanilhas = () => {
  const inicio = Date.now();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new ConfigError('script fora da planilha de configuração');
  const bruta = {
    parametros: lerCorpoAbaConfig(ss, ABAS_CONFIG.PARAMETROS, 2),
    templatesEmail: lerCorpoAbaConfig(ss, ABAS_CONFIG.TEMPLATES_EMAIL, 3),
    siglas: lerCorpoAbaConfig(ss, ABAS_CONFIG.SIGLAS, 1),
    particulas: lerCorpoAbaConfig(ss, ABAS_CONFIG.PARTICULAS, 1),
    dePara: lerCorpoAbaConfig(ss, ABAS_CONFIG.DE_PARA, 3),
  };
  const parametros = mapearParametros(bruta.parametros);
  const cadastro = abrirPlanilhaConfigurada(lerIdDriveConfig(parametros, CHAVES_CONFIG.cadastroId), CHAVES_CONFIG.cadastroId);
  const config = validarConfig(bruta, listarAreasDoCadastro(cadastro));

  abrirPlanilhaConfigurada(config.planilhas.estadoId, CHAVES_CONFIG.estadoId);
  abrirPlanilhaConfigurada(config.planilhas.logsId, CHAVES_CONFIG.logsId);
  try {
    DriveApp.getFolderById(config.drive.raizId).getName();
  } catch (erro) {
    throw new ConfigError(`${CHAVES_CONFIG.raizId}: pasta inacessível`);
  }
  logTecnico('info', 'config', 'configuração lida e validada', {
    areas: config.listaAreas.length, ms: Date.now() - inicio,
  });
  return config;
};

/**
 * Configuração validada, do cache ou das planilhas.
 * @returns {ConfigPortal}
 * @throws {ConfigError} Config inválida (registrada no log técnico; nunca cacheada).
 */
const obterConfig = () => {
  const emCache = cacheLerJson(CACHE_CONFIG.CHAVE);
  if (emCache !== null) return emCache;
  try {
    const config = lerConfigDasPlanilhas();
    cacheGravarJson(CACHE_CONFIG.CHAVE, config, CACHE_CONFIG.TTL_S);
    return config;
  } catch (erro) {
    if (erro instanceof ConfigError) logTecnico('error', 'config', 'configuração inválida', { motivo: erro.message });
    throw erro;
  }
};
