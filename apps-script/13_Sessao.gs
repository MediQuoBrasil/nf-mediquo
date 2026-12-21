/**
 * @file Sessão do Portal NF (spec §5.6, adaptada à arquitetura sem BFF).
 *
 * O navegador chama o Web App direto, e o Apps Script não emite cookie HttpOnly.
 * Por isso a sessão é um token aleatório de 256 bits, guardado no servidor:
 *   Cache `sess:{token}` (Script). TTL = 30 min de inatividade (renovado a cada uso,
 *   no máximo uma escrita por minuto); 8 h absolutas a partir do login; logout remove.
 * O navegador guarda só o token (sessionStorage) e o envia em cada requisição.
 * Identidade, áreas e permissões vêm sempre daqui, nunca do que o navegador manda.
 * Se o cache perder a entrada antes do prazo, a pessoa só precisa entrar de novo.
 */

/**
 * @readonly
 */
const SESSAO = Object.freeze({
  PREFIXO: 'sess:',
  OCIOSA_S: 30 * 60,
  ABSOLUTA_MS: 8 * 60 * 60 * 1000,
  RENOVAR_APOS_MS: 60 * 1000,
  PADRAO_TOKEN: /^[0-9a-f]{64}$/,
});

/**
 * @readonly
 * @enum {string}
 */
const ETAPAS_SESSAO = Object.freeze({
  QUEM: 'quem',
  ATIVA: 'ativa',
});

/**
 * @typedef {Object} Sessao
 * @property {'prof'|'gestao'} tipo
 * @property {string} cpf          Chave da pessoa (nunca devolvida ao navegador).
 * @property {string} nome
 * @property {string[]} areas      Prof: áreas onde a credencial vale. Gestão: áreas permitidas.
 * @property {boolean} admin
 * @property {string} etapa        Um de ETAPAS_SESSAO.
 * @property {string} area         Prof: a área, se tiver uma só ('' antes de "quem" ou com mais de uma).
 * @property {string} quem         'Profissional' | 'Contabilidade' | ''.
 * @property {number} iat          Login (epoch ms).
 * @property {number} renovadaEm   Última renovação do TTL.
 */

/**
 * @typedef {Object} SessaoPublica
 * @property {'prof'|'gestao'} tipo
 * @property {string} nome
 * @property {string[]} areas
 * @property {boolean} admin
 * @property {string} etapa
 * @property {string} area
 * @property {string} quem
 */

/**
 * Token de 256 bits (dois UUID v4 de gerador seguro, sem hífens).
 * @returns {string}
 */
const gerarTokenSessao = () => `${Utilities.getUuid()}${Utilities.getUuid()}`.replace(/-/g, '').toLowerCase();

/**
 * @param {string} token
 * @param {Sessao} sessao
 * @returns {void}
 */
const gravarSessao = (token, sessao) => {
  cacheGravarJson(`${SESSAO.PREFIXO}${token}`, sessao, SESSAO.OCIOSA_S);
};

/**
 * Cria a sessão depois de uma credencial aceita.
 * @param {Omit<Sessao, 'iat'|'renovadaEm'>} dados
 * @param {number} instante
 * @returns {{token: string, sessao: Sessao}}
 */
const criarSessao = (dados, instante) => {
  const token = gerarTokenSessao();
  const sessao = { ...dados, iat: instante, renovadaEm: instante };
  gravarSessao(token, sessao);
  return { token, sessao };
};

/**
 * Lê e renova a sessão.
 * @param {unknown} token
 * @param {number} instante
 * @returns {Sessao}
 * @throws {ErroPortal} SESSAO_INVALIDA (ausente, expirada ou formato errado).
 */
const lerSessao = (token, instante) => {
  if (typeof token !== 'string' || !SESSAO.PADRAO_TOKEN.test(token)) {
    throw new ErroPortal(CODIGOS_ERRO.SESSAO_INVALIDA, 'sem token de sessão');
  }
  const chave = `${SESSAO.PREFIXO}${token}`;
  const sessao = cacheLerJson(chave);
  if (sessao === null) throw new ErroPortal(CODIGOS_ERRO.SESSAO_INVALIDA, 'sessão inexistente ou ociosa');
  if (instante - sessao.iat > SESSAO.ABSOLUTA_MS) {
    cacheRemover([chave]);
    throw new ErroPortal(CODIGOS_ERRO.SESSAO_INVALIDA, 'sessão passou de 8 h');
  }
  if (instante - sessao.renovadaEm > SESSAO.RENOVAR_APOS_MS) {
    const renovada = { ...sessao, renovadaEm: instante };
    gravarSessao(token, renovada);
    return renovada;
  }
  return sessao;
};

/**
 * @param {string} token
 * @returns {void}
 */
const encerrarSessao = (token) => {
  if (typeof token === 'string' && SESSAO.PADRAO_TOKEN.test(token)) cacheRemover([`${SESSAO.PREFIXO}${token}`]);
};

/**
 * O que o navegador pode ver da sessão (sem CPF).
 * @param {Sessao} sessao
 * @returns {SessaoPublica}
 */
const sessaoPublica = (sessao) => ({
  tipo: sessao.tipo,
  nome: sessao.nome,
  areas: sessao.areas,
  admin: sessao.admin,
  etapa: sessao.etapa,
  area: sessao.area,
  quem: sessao.quem,
});
