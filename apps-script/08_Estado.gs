/**
 * @file Acesso às abas da planilha "Portal NF · Estado" (spec §4.3).
 *
 * Só o Apps Script escreve aqui. Leitura sempre em bloco (`getValues` da aba inteira),
 * processamento em memória e escrita em bloco (`setValues`) — nunca leitura/escrita
 * alternadas em laço. Decisões que dependem do estado (trava, NF aceita, publicação)
 * são lidas na hora, dentro do lock de script.
 *
 * A planilha aberta é guardada só durante a execução (sem chamada de serviço no carregamento).
 */

/**
 * @readonly
 */
const ABAS_ESTADO = Object.freeze({
  CICLOS: 'Ciclos',
  VALORES: 'Valores',
  NFS: 'NFs',
  TRAVAMENTOS: 'Travamentos',
  FILA: 'Fila',
  EMAILS: 'Emails',
});

/**
 * Cabeçalhos (a ordem é o contrato das colunas).
 * @type {Readonly<Record<string, ReadonlyArray<string>>>}
 */
const CABECALHOS_ESTADO = Object.freeze({
  [ABAS_ESTADO.CICLOS]: Object.freeze([
    'Chave', 'Área', 'Mês ref.', 'Vigência', 'Modelo', 'Marcos (JSON)', 'Publicação', 'Versão',
    'OK em', 'OK por', 'Hash', 'ID arquivo base', 'ID pasta', 'Etapas (JSON)', 'ID relatório (JSON)',
    'Reenvio liberado (JSON)',
  ]),
  [ABAS_ESTADO.VALORES]: Object.freeze([
    'Ciclo', 'CPF', 'Versão', 'Nome no relatório', 'Nome no cadastro', 'Total (centavos)',
    'Ajustes (JSON)', 'Valor final (centavos)', 'Detalhe (JSON)', 'Justificativas (JSON)', 'ID PDF individual',
  ]),
  [ABAS_ESTADO.NFS]: Object.freeze([
    'nf_id', 'Ciclo', 'CPF', 'Área', 'Situação', 'Janela', 'Recebida em', 'Quem', 'Número', 'Chave',
    'CNPJ prestador', 'Razão prestador', 'Valor (centavos)', 'Competência', 'Emissão', 'Frentes com erro',
    'ID arquivo', 'Nome do arquivo', 'SHA-256', 'Vinculada a', 'Erros (JSON)',
  ]),
  [ABAS_ESTADO.TRAVAMENTOS]: Object.freeze([
    'Pessoa', 'CPF', 'Área', 'NF original', 'Nº NF original', 'Desde', 'Liberado em', 'NF cancelada', 'Ciclo',
  ]),
  [ABAS_ESTADO.FILA]: Object.freeze([
    'Chave', 'Ciclo', 'Área', 'CPF', 'Destino', 'Tipo', 'Rodada', 'Prioridade', 'Válido até', 'Situação',
    'Tentativas', 'Último erro', 'data_hora', 'ID AgendaZap', 'Hash AgendaZap', 'Próxima tentativa', 'Criado em',
    'Telefone (tentativa)', 'Nome (tentativa)',
  ]),
  [ABAS_ESTADO.EMAILS]: Object.freeze([
    'Chave', 'Ciclo', 'Área', 'Tipo', 'Parte', 'Situação', 'Tentativas', 'Enviado em', 'Anexos', 'Bytes',
  ]),
});

/** @type {Map<string, GoogleAppsScript.Spreadsheet.Spreadsheet>} */
const PLANILHAS_ABERTAS = new Map();

/**
 * Planilha "Estado", aberta uma vez por execução.
 * @param {ConfigPortal} config
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
const planilhaEstado = (config) => {
  const id = config.planilhas.estadoId;
  if (!PLANILHAS_ABERTAS.has(id)) PLANILHAS_ABERTAS.set(id, abrirPlanilhaConfigurada(id, CHAVES_CONFIG.estadoId));
  return PLANILHAS_ABERTAS.get(id);
};

/**
 * @param {ConfigPortal} config
 * @param {string} nome Um de ABAS_ESTADO.
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 * @throws {ConfigError} Aba ausente (rodar instalarPortal).
 */
const abaEstado = (config, nome) => {
  const aba = planilhaEstado(config).getSheetByName(nome);
  if (!aba) throw new ConfigError(`Estado: aba ${nome} não encontrada (rode instalarPortal)`);
  return aba;
};

/**
 * @typedef {Object} LinhaTabela
 * @property {number} linha     Linha na planilha (1-based).
 * @property {unknown[]} valores
 */

/**
 * Corpo inteiro de uma aba (sem cabeçalho), num único `getValues()`.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {string} nome
 * @returns {LinhaTabela[]}
 */
const lerTabela = (aba, nome) => {
  const colunas = CABECALHOS_ESTADO[nome].length;
  const ultima = aba.getLastRow();
  if (ultima < 2) return [];
  return aba.getRange(2, 1, ultima - 1, colunas).getValues()
    .map((valores, i) => ({ linha: i + 2, valores }))
    .filter((l) => String(l.valores[0] ?? '') !== '');
};

/**
 * Inclui linhas no fim, num único `setValues`. Chamar dentro do lock.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {unknown[][]} linhas
 * @returns {void}
 */
const anexarLinhas = (aba, linhas) => {
  if (linhas.length === 0) return;
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, linhas[0].length).setValues(linhas);
};

/**
 * Regrava linhas existentes. Linhas contíguas viram um só `setValues`.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {LinhaTabela[]} linhas
 * @returns {void}
 */
const regravarLinhas = (aba, linhas) => {
  const ordenadas = [...linhas].sort((a, b) => a.linha - b.linha);
  let i = 0;
  while (i < ordenadas.length) {
    let j = i;
    while (j + 1 < ordenadas.length && ordenadas[j + 1].linha === ordenadas[j].linha + 1) j += 1;
    const bloco = ordenadas.slice(i, j + 1).map((l) => l.valores);
    aba.getRange(ordenadas[i].linha, 1, bloco.length, bloco[0].length).setValues(bloco);
    i = j + 1;
  }
};

/**
 * Lê JSON de uma célula; inválido ou vazio vira o padrão.
 * @template T
 * @param {unknown} celula
 * @param {T} padrao
 * @returns {T}
 */
const jsonDaCelula = (celula, padrao) => {
  const texto = String(celula ?? '').trim();
  if (texto === '') return padrao;
  try {
    return JSON.parse(texto);
  } catch (erro) {
    return padrao;
  }
};

/**
 * Instante (ms) de uma célula de data; vazio → null.
 * @param {unknown} celula
 * @returns {number|null}
 */
const instanteDaCelulaEstado = (celula) => {
  if (Object.prototype.toString.call(celula) === '[object Date]') {
    const ms = celula.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  return typeof celula === 'number' && Number.isFinite(celula) ? celula : null;
};

/**
 * Data para gravar (null → célula vazia).
 * @param {number|null} instante
 * @returns {Date|string}
 */
const celulaData = (instante) => (instante === null ? '' : new Date(instante));
