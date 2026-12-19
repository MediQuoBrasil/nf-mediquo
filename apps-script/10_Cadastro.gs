/**
 * @file Cadastro de profissionais e gestores (`dados_profissionais`, spec §3.1 e §4.1).
 *
 * Uma aba por área + "Gestão". Colunas: A Nome · B Razão social · C Quem emite ·
 * D WhatsApp pro · E WhatsApp contabilidade · F Lembrete · G CPF · H Nascimento ·
 * I Código · J Áreas (só Gestão).
 *
 * A chave da pessoa é o CPF normalizado (11 dígitos); a área completa a chave (D18).
 * Leitura: um `getValues()` por aba; índice em memória por CPF.
 * Cache `cad:idx` (Script, 1 h). Invalidação: `onChange` do cadastro e menu.
 * O índice guarda nascimento e código (necessários ao login); nunca vai para log.
 */

/**
 * @readonly
 */
const CACHE_CADASTRO = Object.freeze({ CHAVE: 'cad:idx', TTL_S: 3600 });

/**
 * Posição (0-based) das colunas A–J.
 * @readonly
 */
const COLUNAS_CADASTRO = Object.freeze({
  NOME: 0,
  QUEM_EMITE: 2,
  TELEFONE_PRO: 3,
  TELEFONE_CONTABILIDADE: 4,
  LEMBRETE: 5,
  CPF: 6,
  NASCIMENTO: 7,
  CODIGO: 8,
  AREAS: 9,
  TOTAL: 10,
});

/** Valor da coluna J que dá acesso a todas as áreas. */
const ADMIN_CADASTRO = 'ADMIN';

/**
 * @typedef {Object} RegistroArea
 * @property {string} area
 * @property {string} nome
 * @property {string} nascimento            `ddmmaaaa`.
 * @property {string} codigo                Dígitos; '' quando não tem.
 * @property {string} quemEmite
 * @property {string} lembrete
 * @property {string} telefonePro           Só dígitos.
 * @property {string} telefoneContabilidade Só dígitos ('' se texto).
 */

/**
 * @typedef {Object} RegistroGestao
 * @property {string} nome
 * @property {string} nascimento
 * @property {string} codigo
 * @property {boolean} admin
 * @property {string[]} areas  Áreas permitidas (todas, se admin).
 * @property {string} telefonePro Só dígitos (coluna D). Usado pelo modo teste do WhatsApp.
 */

/**
 * @typedef {Object} PessoaCadastro
 * @property {string} cpf
 * @property {RegistroArea[]} registros   Uma entrada por aba de área.
 * @property {RegistroGestao|null} gestao
 */

/**
 * @typedef {Object} AvisoCadastro
 * @property {string} codigo  SEM_CPF_OU_DATA | CPF_INVALIDO | DATA_INVALIDA | CPF_REPETIDO | AREA_DESCONHECIDA | GESTAO_SEM_AREA.
 * @property {string} aba
 * @property {number} linha   Linha da planilha (1-based). Sem dados pessoais.
 */

/**
 * @typedef {Object} IndiceCadastro
 * @property {Record<string, PessoaCadastro>} pessoas Por CPF.
 * @property {AvisoCadastro[]} avisos
 */

/**
 * Aba lida, com células já convertidas (datas do Sheets → `dd/mm/aaaa`).
 * @typedef {Object} AbaCadastro
 * @property {string} nome
 * @property {Array<Array<unknown>>} linhas Sem o cabeçalho.
 */

/* ───────────────────────── Normalização (pura) ───────────────────────── */

/**
 * CPF → 11 dígitos. Número perde zero à esquerda: recompõe.
 * @param {unknown} valor
 * @returns {string} '' quando inválido.
 */
const normalizarCpf = (valor) => {
  const digitos = typeof valor === 'number' ? String(Math.trunc(valor)).padStart(11, '0') : somenteDigitos(valor);
  return digitos.length === 11 ? digitos : '';
};

/**
 * Data `dd/mm/aaaa` (ou só dígitos `ddmmaaaa`) → `ddmmaaaa` de uma data real.
 * @param {unknown} valor
 * @returns {string} '' quando inválida.
 */
const normalizarNascimento = (valor) => {
  const digitos = somenteDigitos(valor);
  if (digitos.length !== 8) return '';
  const dia = Number(digitos.slice(0, 2));
  const mes = Number(digitos.slice(2, 4));
  const ano = Number(digitos.slice(4));
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  const real = ano >= 1900 && ano <= 2100 && data.getUTCDate() === dia && data.getUTCMonth() === mes - 1;
  return real ? digitos : '';
};

/**
 * Código: texto → só dígitos; número → inteiro com zero à esquerda até 3 (§4.1).
 * @param {unknown} valor
 * @returns {string}
 */
const normalizarCodigo = (valor) => {
  if (typeof valor === 'number' && Number.isFinite(valor)) return String(Math.trunc(valor)).padStart(3, '0');
  return somenteDigitos(valor);
};

/**
 * Coluna J da Gestão → áreas permitidas.
 * @param {unknown} valor
 * @param {string[]} listaAreas
 * @returns {{admin: boolean, areas: string[], desconhecidas: number}}
 */
const lerAreasGestao = (valor, listaAreas) => {
  const itens = String(valor ?? '').split(';').map(normalizarEspacos).filter(Boolean);
  if (itens.some((item) => normalizarNomeComparacao(item) === ADMIN_CADASTRO)) {
    return { admin: true, areas: [...listaAreas], desconhecidas: 0 };
  }
  const porNome = new Map(listaAreas.map((area) => [normalizarNomeComparacao(area), area]));
  const conhecidas = itens
    .map((item) => porNome.get(normalizarNomeComparacao(item)))
    .filter((area) => area !== undefined);
  return { admin: false, areas: [...new Set(conhecidas)], desconhecidas: itens.length - conhecidas.length };
};

/* ───────────────────────── Índice (puro) ───────────────────────── */

/**
 * Credenciais e dados comuns de uma linha; `null` quando a linha não serve para login.
 * @param {Array<unknown>} celulas
 * @param {string} aba
 * @param {number} linha
 * @param {AvisoCadastro[]} avisos Recebe o aviso, se houver.
 * @returns {{cpf: string, nome: string, nascimento: string, codigo: string}|null}
 */
const lerLinhaCadastro = (celulas, aba, linha, avisos) => {
  const C = COLUNAS_CADASTRO;
  const nome = normalizarEspacos(celulas[C.NOME]);
  const cpfBruto = normalizarEspacos(celulas[C.CPF]);
  if (nome === '' && cpfBruto === '') return null; // vazia ou só com código (§3.1): ignora
  const nascBruto = normalizarEspacos(celulas[C.NASCIMENTO]);
  if (cpfBruto === '' || nascBruto === '') {
    avisos.push({ codigo: 'SEM_CPF_OU_DATA', aba, linha });
    return null;
  }
  const cpf = normalizarCpf(celulas[C.CPF]);
  if (cpf === '') {
    avisos.push({ codigo: 'CPF_INVALIDO', aba, linha });
    return null;
  }
  const nascimento = normalizarNascimento(celulas[C.NASCIMENTO]);
  if (nascimento === '') {
    avisos.push({ codigo: 'DATA_INVALIDA', aba, linha });
    return null;
  }
  return {
    cpf, nome, nascimento, codigo: normalizarCodigo(celulas[C.CODIGO]),
  };
};

/**
 * Linhas válidas de uma aba, descartando CPF repetido na mesma aba (ambíguo: nenhuma entra).
 * @param {AbaCadastro} aba
 * @param {AvisoCadastro[]} avisos
 * @returns {Array<{base: {cpf: string, nome: string, nascimento: string, codigo: string}, celulas: Array<unknown>}>}
 */
const linhasValidasDaAba = (aba, avisos) => {
  const lidas = aba.linhas
    .map((celulas, i) => ({ base: lerLinhaCadastro(celulas, aba.nome, i + 2, avisos), celulas, linha: i + 2 }))
    .filter((l) => l.base !== null);
  const contagem = lidas.reduce((m, l) => m.set(l.base.cpf, (m.get(l.base.cpf) || 0) + 1), new Map());
  return lidas.filter((l) => {
    if (contagem.get(l.base.cpf) === 1) return true;
    avisos.push({ codigo: 'CPF_REPETIDO', aba: aba.nome, linha: l.linha });
    return false;
  });
};

/**
 * Monta o índice por CPF. Pura: recebe as abas já lidas.
 * @param {AbaCadastro[]} abas       Abas de área + "Gestão".
 * @param {string[]} listaAreas      Áreas válidas (da configuração).
 * @returns {IndiceCadastro}
 */
const indexarCadastro = (abas, listaAreas) => {
  const C = COLUNAS_CADASTRO;
  /** @type {AvisoCadastro[]} */
  const avisos = [];
  /** @type {Record<string, PessoaCadastro>} */
  const pessoas = {};
  const pessoa = (cpf) => {
    if (!pessoas[cpf]) pessoas[cpf] = { cpf, registros: [], gestao: null };
    return pessoas[cpf];
  };

  abas.forEach((aba) => {
    const ehGestao = aba.nome === ABA_GESTAO;
    if (!ehGestao && !listaAreas.includes(aba.nome)) return;
    linhasValidasDaAba(aba, avisos).forEach(({ base, celulas, linha }) => {
      if (!ehGestao) {
        pessoa(base.cpf).registros.push({
          area: aba.nome,
          nome: base.nome,
          nascimento: base.nascimento,
          codigo: base.codigo,
          quemEmite: normalizarEspacos(celulas[C.QUEM_EMITE]),
          lembrete: normalizarEspacos(celulas[C.LEMBRETE]),
          telefonePro: somenteDigitos(celulas[C.TELEFONE_PRO]),
          telefoneContabilidade: somenteDigitos(celulas[C.TELEFONE_CONTABILIDADE]),
        });
        return;
      }
      const acesso = lerAreasGestao(celulas[C.AREAS], listaAreas);
      if (acesso.desconhecidas > 0) avisos.push({ codigo: 'AREA_DESCONHECIDA', aba: aba.nome, linha });
      if (!acesso.admin && acesso.areas.length === 0) {
        avisos.push({ codigo: 'GESTAO_SEM_AREA', aba: aba.nome, linha });
        return;
      }
      pessoa(base.cpf).gestao = {
        nome: base.nome,
        nascimento: base.nascimento,
        codigo: base.codigo,
        admin: acesso.admin,
        areas: acesso.areas,
        telefonePro: somenteDigitos(celulas[C.TELEFONE_PRO]),
      };
    });
  });
  return { pessoas, avisos };
};

/* ───────────────────────── Leitura e cache ───────────────────────── */

/**
 * Converte datas do Sheets para `dd/mm/aaaa` no fuso da planilha (a data civil gravada).
 * @param {Array<Array<unknown>>} linhas
 * @param {string} fuso
 * @returns {Array<Array<unknown>>}
 */
const converterDatasCadastro = (linhas, fuso) => linhas.map((linha) => linha.map((celula) => (
  Object.prototype.toString.call(celula) === '[object Date]' ? Utilities.formatDate(celula, fuso, 'dd/MM/yyyy') : celula
)));

/**
 * Lê o cadastro inteiro (um `getValues()` por aba) e indexa.
 * @param {ConfigPortal} config
 * @returns {IndiceCadastro}
 * @throws {ConfigError} Cadastro inacessível ou aba de área sumiu.
 */
const lerIndiceCadastro = (config) => {
  const inicio = Date.now();
  const ss = abrirPlanilhaConfigurada(config.planilhas.cadastroId, CHAVES_CONFIG.cadastroId);
  const fuso = ss.getSpreadsheetTimeZone();
  const abas = [...config.listaAreas, ABA_GESTAO].map((nome) => {
    const aba = ss.getSheetByName(nome);
    if (!aba) throw new ConfigError(`cadastro: aba ${nome} não encontrada`);
    const ultima = aba.getLastRow();
    const linhas = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, COLUNAS_CADASTRO.TOTAL).getValues();
    return { nome, linhas: converterDatasCadastro(linhas, fuso) };
  });
  const indice = indexarCadastro(abas, config.listaAreas);
  logTecnico(indice.avisos.length > 0 ? 'warn' : 'info', 'cadastro', 'cadastro indexado', {
    pessoas: Object.keys(indice.pessoas).length,
    avisos: indice.avisos,
    ms: Date.now() - inicio,
  });
  return indice;
};

/**
 * Índice do cadastro, do cache ou da planilha.
 * @param {ConfigPortal} config
 * @returns {IndiceCadastro}
 */
const obterIndiceCadastro = (config) => {
  const emCache = cacheLerJson(CACHE_CADASTRO.CHAVE);
  if (emCache !== null) return emCache;
  const indice = lerIndiceCadastro(config);
  cacheGravarJson(CACHE_CADASTRO.CHAVE, indice, CACHE_CADASTRO.TTL_S);
  return indice;
};

/**
 * @param {IndiceCadastro} indice
 * @param {string} cpf
 * @returns {PessoaCadastro|null}
 */
const buscarPessoa = (indice, cpf) => (
  Object.prototype.hasOwnProperty.call(indice.pessoas, cpf) ? indice.pessoas[cpf] : null
);

/**
 * Nome de exibição de uma pessoa (primeiro registro de área, senão o da Gestão).
 * @param {PessoaCadastro} pessoa
 * @returns {string}
 */
const nomeDaPessoa = (pessoa) => {
  if (pessoa.registros.length > 0) return pessoa.registros[0].nome;
  return pessoa.gestao ? pessoa.gestao.nome : '';
};
