/**
 * @file Instalação idempotente da estrutura do Portal NF.
 *
 * Rodar `instalarPortal` no editor (ou pelo menu "Portal NF"). Ela:
 *  1. cria as abas da configuração que faltarem e inclui as chaves de `Parametros` que faltarem,
 *     com os valores da spec (nunca sobrescreve um valor existente);
 *  2. cria "Portal NF · Estado" e "Portal NF · Logs" na mesma pasta da configuração,
 *     se os IDs estiverem vazios, e as abas que faltarem nelas;
 *  3. acha ou cria a pasta "Sistema de notas fiscais" se `drive.raiz_id` estiver vazio;
 *  4. instala os gatilhos `onChange`;
 *  5. valida a configuração e devolve um resumo.
 * Pode ser rodada de novo a cada incremento.
 */

/**
 * @readonly
 */
const NOMES_INSTALACAO = Object.freeze({
  ESTADO: 'Portal NF · Estado',
  LOGS: 'Portal NF · Logs',
  RAIZ: 'Sistema de notas fiscais',
  CADASTRO_ID_PADRAO: '185Piup2W3RhUezHXBmQHa-i07NwE5e1a1KGo4pive10',
});

/** Área que usa o Pega Plantão e admite ajuste manual (D12, D14). */
const AREA_PLANTAO = 'Clínica geral';

/**
 * Linhas padrão de `Parametros`: [chave, valor, descrição]. Valor '' = preenchido pela instalação.
 * @param {string} emailOperacional
 * @returns {Array<[string, string, string]>}
 */
const parametrosPadrao = (emailOperacional) => [
  [CHAVES_CONFIG.cadastroId, NOMES_INSTALACAO.CADASTRO_ID_PADRAO, 'ID da planilha dados_profissionais'],
  [CHAVES_CONFIG.estadoId, '', 'ID da planilha "Portal NF · Estado" (criada pela instalação)'],
  [CHAVES_CONFIG.logsId, '', 'ID da planilha "Portal NF · Logs" (criada pela instalação)'],
  [CHAVES_CONFIG.raizId, '', 'ID da pasta "Sistema de notas fiscais"'],
  [CHAVES_CONFIG.pastaCicloTemplate, '{Mes}: {inicio} a {fim}', 'Nome da pasta do ciclo; datas dd-mm-aa'],
  [CHAVES_CRONOGRAMA.modelo, 'vigencia_21_20', 'vigencia_21_20 ou mes_fechado'],
  [CHAVES_CRONOGRAMA.prazoRelatorioDias, '3', 'Dias após o fim da vigência (até 23:59)'],
  [CHAVES_CRONOGRAMA.prazoNfDias, '6', 'Dias após o fim da vigência'],
  [CHAVES_CRONOGRAMA.prazoNfHora, '18:00', 'Hora do prazo da NF (inclusiva no minuto)'],
  [CHAVES_CRONOGRAMA.emailNoPrazoMinutos, '1', 'Minutos após o prazo da NF'],
  [CHAVES_CRONOGRAMA.janelaAtrasoHora, '23:50', 'Fim da janela de atraso (último dia do mês do prazo)'],
  [CHAVES_CRONOGRAMA.emailAtrasadosHora, '23:59', 'E-mail dos atrasados (mesmo dia)'],
  [CHAVES_CRONOGRAMA.pagamentoDia, '10', 'Dia do pagamento no mês seguinte ao fim da vigência'],
  [CHAVES_CONFIG.filaInicioDiario, '08:00', 'Início das rodadas diárias de WhatsApp'],
  [CHAVES_CONFIG.filaCriticoHorarios, '12:00;16:00', 'Horários do "NF Crítico" no dia do prazo'],
  [CHAVES_CONFIG.filaPorMinuto, '2', 'Envios por minuto (global)'],
  [CHAVES_CONFIG.azServico, '1938', 'Serviço do AgendaZap'],
  [CHAVES_CONFIG.azDisponivel, '140665', 'Atendente "NF Disponível"'],
  [CHAVES_CONFIG.azLembrete, '140667', 'Atendente "NF Lembrete" (sem uso)'],
  [CHAVES_CONFIG.azCritico, '140668', 'Atendente "NF Crítico"'],
  [CHAVES_CONFIG.emailDestinatario, 'nfe@mediquo.com.br', 'Destino das NFs'],
  [CHAVES_CONFIG.emailAlerta, emailOperacional, 'E-mails de alerta (separados por ;)'],
  [CHAVES_CONFIG.emailSemPendentes, 'Todos os profissionais enviaram a nota no prazo.', 'Texto de {pendentes} sem pendentes'],
  [CHAVES_CONFIG.testeAtivo, 'nao', 'sim = modo teste (WhatsApp só para a aba Gestão, e-mails para email.alerta, dados separados)'],
  [CHAVES_CONFIG.testeDeslocamentoDias, '0', 'Modo teste: adianta o relógio do ciclo em N dias (0 a 60)'],
];

/** Templates padrão de e-mail (só entram se o tipo faltar). */
const TEMPLATES_PADRAO = Object.freeze([
  ['no_prazo', 'NFs {area} · {mes}',
    'Olá,\n\nSeguem as notas fiscais de {area} recebidas até o prazo ({prazo_nf}), '
      + 'a planilha base e os relatórios individuais.\n\nAinda sem nota:\n{pendentes}'],
  ['atrasados', 'NFs em atraso {area} · {mes}',
    'Olá,\n\nSeguem as notas fiscais de {area} recebidas depois do prazo ({prazo_nf}).\n\nAinda sem nota:\n{pendentes}'],
]);

/**
 * Inclui os templates de e-mail que faltarem.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @returns {string[]}
 */
const completarTemplates = (ss) => {
  const aba = ss.getSheetByName(ABAS_CONFIG.TEMPLATES_EMAIL);
  const ultima = aba.getLastRow();
  const tipos = new Set((ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, 1).getDisplayValues()).map((l) => normalizarEspacos(l[0])));
  const faltam = TEMPLATES_PADRAO.filter(([tipo]) => !tipos.has(tipo)).map((l) => [...l]);
  if (faltam.length === 0) return [];
  aba.getRange(Math.max(ultima, 1) + 1, 1, faltam.length, 3).setValues(faltam);
  return [`${faltam.length} template(s) de e-mail incluído(s)`];
};

/**
 * Linhas por área: modelo de relatório e ajuste manual.
 * @param {string[]} areas
 * @returns {Array<[string, string, string]>}
 */
const parametrosDeArea = (areas) => areas.flatMap((area) => [
  [`${PREFIXOS_AREA.modelo}${area}`, area === AREA_PLANTAO ? 'pega_plantao' : 'v1_atual', MODELOS_RELATORIO.join(' | ')],
  [`${PREFIXOS_AREA.ajuste}${area}`, area === AREA_PLANTAO ? 'sim' : 'nao', 'sim ou nao'],
]);

/**
 * Cria a aba com cabeçalho (e linhas iniciais) se faltar.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} nome
 * @param {string[]} cabecalho
 * @param {Array<Array<string>>} [iniciais] Só entram se a aba for criada agora.
 * @returns {{aba: GoogleAppsScript.Spreadsheet.Sheet, criada: boolean}}
 */
const garantirAbaComCabecalho = (ss, nome, cabecalho, iniciais = []) => {
  const existente = ss.getSheetByName(nome);
  if (existente) return { aba: existente, criada: false };
  const aba = ss.insertSheet(nome);
  const linhas = [cabecalho, ...iniciais];
  aba.getRange(1, 1, linhas.length, cabecalho.length).setValues(linhas);
  aba.getRange(1, 1, 1, cabecalho.length).setFontWeight('bold');
  aba.setFrozenRows(1);
  return { aba, criada: true };
};

/**
 * Inclui as chaves que faltam em `Parametros` e preenche as vazias que a instalação resolveu.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {Array<[string, string, string]>} desejadas
 * @param {Record<string, string>} resolvidos Chave → valor gerado (IDs).
 * @returns {string[]} Resumo.
 */
const completarParametros = (aba, desejadas, resolvidos) => {
  const ultima = aba.getLastRow();
  const atuais = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, 2).getDisplayValues();
  const linhaDe = new Map(atuais.map((l, i) => [normalizarEspacos(l[0]), { linha: i + 2, valor: String(l[1]).trim() }]));
  const feitos = [];
  Object.keys(resolvidos).forEach((chave) => {
    const atual = linhaDe.get(chave);
    if (atual && atual.valor === '') {
      aba.getRange(atual.linha, 2).setValue(resolvidos[chave]);
      feitos.push(`${chave} preenchido`);
    }
  });
  const novas = desejadas
    .filter(([chave]) => !linhaDe.has(chave))
    .map(([chave, valor, descricao]) => [chave, resolvidos[chave] || valor, descricao]);
  if (novas.length > 0) {
    aba.getRange(ultima + 1, 1, novas.length, 3).setValues(novas);
    feitos.push(`${novas.length} chave(s) incluída(s) em ${ABAS_CONFIG.PARAMETROS}`);
  }
  return feitos;
};

/**
 * Pasta onde está a planilha de configuração.
 * @param {string} configId
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const pastaDaConfiguracao = (configId) => {
  const pais = DriveApp.getFileById(configId).getParents();
  return pais.hasNext() ? pais.next() : DriveApp.getRootFolder();
};

/**
 * Cria uma planilha na pasta, no fuso de São Paulo, e devolve o ID.
 * A aba padrão é renomeada para a primeira aba exigida.
 * @param {string} nome
 * @param {GoogleAppsScript.Drive.Folder} pasta
 * @param {string} primeiraAba
 * @returns {string}
 */
const criarPlanilhaNaPasta = (nome, pasta, primeiraAba) => {
  const nova = SpreadsheetApp.create(nome);
  nova.setSpreadsheetTimeZone(FUSO_CRONOGRAMA);
  nova.getSheets()[0].setName(primeiraAba);
  DriveApp.getFileById(nova.getId()).moveTo(pasta);
  return nova.getId();
};

/**
 * Prepara a aba `Bloqueios` (CPF como texto, datas formatadas).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} estado
 * @returns {boolean} Se mexeu na aba.
 */
const prepararEstado = (estado) => {
  let mexeu = false;
  const aba = estado.getSheetByName(ABA_BLOQUEIOS) || estado.insertSheet(ABA_BLOQUEIOS);
  if (aba.getLastRow() === 0) {
    aba.getRange(1, 1, 1, CABECALHO_BLOQUEIOS.length).setValues([[...CABECALHO_BLOQUEIOS]]).setFontWeight('bold');
    aba.setFrozenRows(1);
    aba.getRange(2, 1, aba.getMaxRows() - 1, 1).setNumberFormat('@');
    aba.getRange(2, 3, aba.getMaxRows() - 1, 2).setNumberFormat('dd/mm/yyyy hh:mm:ss');
    mexeu = true;
  }
  Object.keys(CABECALHOS_ESTADO).forEach((nome) => {
    const cabecalho = [...CABECALHOS_ESTADO[nome]];
    const { aba: abaEstadoAtual, criada } = garantirAbaComCabecalho(estado, nome, cabecalho);
    if (criada) {
      mexeu = true;
      return;
    }
    // Aba de versão anterior: completa só os títulos de colunas novas que estão vazios.
    const atual = abaEstadoAtual.getRange(1, 1, 1, cabecalho.length).getValues()[0];
    if (atual.some((celula, i) => String(celula ?? '') === '' && cabecalho[i] !== '')) {
      const completo = atual.map((celula, i) => (String(celula ?? '') === '' ? cabecalho[i] : celula));
      abaEstadoAtual.getRange(1, 1, 1, cabecalho.length).setValues([completo]).setFontWeight('bold');
      mexeu = true;
    }
  });
  return mexeu;
};

/**
 * Garante as abas de log (uma por área + gestão + falhas), com cabeçalho.
 * Aba existente e vazia (ex.: a aba padrão renomeada) recebe o cabeçalho.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} logs
 * @param {string[]} areas
 * @returns {number} Abas criadas ou preparadas.
 */
const prepararLogs = (logs, areas) => {
  const exigidas = [
    ...areas.map((area) => [nomeAbaLogArea(area), MODELOS_ABA_LOG.AREA]),
    [ABAS_LOG.GESTAO, MODELOS_ABA_LOG.GESTAO],
    [ABAS_LOG.FALHAS, MODELOS_ABA_LOG.FALHAS],
  ];
  return exigidas.reduce((total, [nome, modelo]) => {
    const aba = logs.getSheetByName(nome);
    if (!aba) {
      garantirAbaLog(logs, nome, modelo);
      return total + 1;
    }
    if (aba.getLastRow() === 0) {
      formatarAbaLog(aba, modelo);
      return total + 1;
    }
    return total;
  }, 0);
};

/**
 * Cria as abas da configuração que faltarem.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @returns {string[]} Resumo.
 */
const prepararAbasConfig = (ss) => {
  const feitos = [];
  const criar = (nome, cabecalho, iniciais) => {
    if (garantirAbaComCabecalho(ss, nome, cabecalho, iniciais).criada) feitos.push(`aba ${nome} criada`);
  };
  const parametros = garantirAbaComCabecalho(ss, ABAS_CONFIG.PARAMETROS, ['Chave', 'Valor', 'Descrição']);
  if (parametros.criada) feitos.push(`aba ${ABAS_CONFIG.PARAMETROS} criada`);
  parametros.aba.getRange('B:B').setNumberFormat('@');
  criar(ABAS_CONFIG.TEMPLATES_EMAIL, ['Tipo', 'Assunto', 'Corpo']);
  criar(ABAS_CONFIG.SIGLAS, ['Sigla']);
  criar(ABAS_CONFIG.PARTICULAS, ['Partícula'], [['DE'], ['DA'], ['DO'], ['DOS'], ['DAS'], ['E']]);
  criar(ABAS_CONFIG.DE_PARA, ['Área', 'Nome no relatório', 'Nome no cadastro'], [
    ['Psicologia', 'Clara', 'Ana Clara Minghin De Mendonça Corrêa'],
    ['Psicologia', 'Ana Clara Vieira', 'Ana Clara Ferreira Vieira'],
    ['Psicologia', 'Clara Corrêa', 'Ana Clara Minghin De Mendonça Corrêa'],
    ['Psicologia', 'Eduarda Fernandes', 'Maria Eduarda Fernandes Silva Santos'],
  ]);
  return feitos;
};

/**
 * Instala ou completa a estrutura. Selecione no editor e clique em Executar.
 * @returns {string[]} Resumo (também vai para o registro de execução).
 */
function instalarPortal() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const resumo = prepararAbasConfig(ss);
  const abaParametros = ss.getSheetByName(ABAS_CONFIG.PARAMETROS);
  resumo.push(...completarParametros(abaParametros, parametrosPadrao(Session.getEffectiveUser().getEmail()), {}));

  const parametros = mapearParametros(lerCorpoAbaConfig(ss, ABAS_CONFIG.PARAMETROS, 2));
  const cadastro = abrirPlanilhaConfigurada(lerIdDriveConfig(parametros, CHAVES_CONFIG.cadastroId), CHAVES_CONFIG.cadastroId);
  const areas = listarAreasDoCadastro(cadastro);
  const pasta = pastaDaConfiguracao(ss.getId());

  const resolvidos = {};
  if (!parametros[CHAVES_CONFIG.estadoId]) {
    resolvidos[CHAVES_CONFIG.estadoId] = criarPlanilhaNaPasta(NOMES_INSTALACAO.ESTADO, pasta, ABA_BLOQUEIOS);
    resumo.push(`planilha "${NOMES_INSTALACAO.ESTADO}" criada`);
  }
  if (!parametros[CHAVES_CONFIG.logsId]) {
    resolvidos[CHAVES_CONFIG.logsId] = criarPlanilhaNaPasta(NOMES_INSTALACAO.LOGS, pasta, ABAS_LOG.GESTAO);
    resumo.push(`planilha "${NOMES_INSTALACAO.LOGS}" criada`);
  }
  if (!parametros[CHAVES_CONFIG.raizId]) {
    const existentes = pasta.getFoldersByName(NOMES_INSTALACAO.RAIZ);
    resolvidos[CHAVES_CONFIG.raizId] = existentes.hasNext()
      ? existentes.next().getId()
      : pasta.createFolder(NOMES_INSTALACAO.RAIZ).getId();
    resumo.push(`pasta "${NOMES_INSTALACAO.RAIZ}" vinculada`);
  }
  resumo.push(...completarParametros(abaParametros, parametrosDeArea(areas), resolvidos));

  const final = mapearParametros(lerCorpoAbaConfig(ss, ABAS_CONFIG.PARAMETROS, 2));
  if (prepararEstado(abrirPlanilhaConfigurada(final[CHAVES_CONFIG.estadoId], CHAVES_CONFIG.estadoId))) {
    resumo.push('abas da planilha Estado preparadas');
  }
  resumo.push(...completarTemplates(ss));
  if (!PropertiesService.getScriptProperties().getProperty(AGENDAZAP.PROP_TOKEN)) {
    resumo.push(`⚠️ Falta a propriedade de script ${AGENDAZAP.PROP_TOKEN} (Configurações do projeto → Propriedades do script)`);
  }
  avancarVersaoPacote();
  const abasLog = prepararLogs(abrirPlanilhaConfigurada(final[CHAVES_CONFIG.logsId], CHAVES_CONFIG.logsId), areas);
  if (abasLog > 0) resumo.push(`${abasLog} aba(s) de log criada(s)`);
  resumo.push(...instalarGatilhos(ss.getId(), final[CHAVES_CONFIG.cadastroId]));

  cacheRemover([CACHE_CONFIG.CHAVE, CACHE_CADASTRO.CHAVE]);
  try {
    const config = obterConfig();
    const indice = obterIndiceCadastro(config);
    resumo.push(`✅ Configuração válida · cadastro com ${Object.keys(indice.pessoas).length} pessoas e ${indice.avisos.length} aviso(s)`);
  } catch (erro) {
    resumo.push(`❌ Configuração inválida: ${erro instanceof ConfigError ? erro.message : 'falha inesperada (ver Execuções)'}`);
  }
  resumo.forEach((linha) => console.log(linha));
  return resumo;
}
