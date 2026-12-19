/**
 * @file Erros de domínio do Portal NF (Apps Script).
 *
 * As classes ficam todas neste arquivo porque `extends` exige a classe-base
 * já avaliada no carregamento, e o Apps Script avalia os arquivos em ordem.
 * `mensagemUsuario` é sempre segura para exibir; `message` é só para log.
 */

/**
 * Códigos de erro devolvidos ao navegador no campo `codigo`.
 * @readonly
 * @enum {string}
 */
const CODIGOS_ERRO = Object.freeze({
  CONFIG_INVALIDA: 'CONFIG_INVALIDA',
  NAO_AUTORIZADO: 'NAO_AUTORIZADO',
  REQUISICAO_INVALIDA: 'REQUISICAO_INVALIDA',
  ACAO_DESCONHECIDA: 'ACAO_DESCONHECIDA',
  LOCK_INDISPONIVEL: 'LOCK_INDISPONIVEL',
  ERRO_INTERNO: 'ERRO_INTERNO',
  CREDENCIAL_INVALIDA: 'CREDENCIAL_INVALIDA',
  BLOQUEADO: 'BLOQUEADO',
  SESSAO_INVALIDA: 'SESSAO_INVALIDA',
  PROIBIDO: 'PROIBIDO',
});

/** @type {Readonly<Record<string, string>>} */
const MENSAGENS_USUARIO = Object.freeze({
  [CODIGOS_ERRO.CONFIG_INVALIDA]: 'Sistema temporariamente indisponível.',
  [CODIGOS_ERRO.NAO_AUTORIZADO]: 'Requisição não autorizada.',
  [CODIGOS_ERRO.REQUISICAO_INVALIDA]: 'Requisição inválida.',
  [CODIGOS_ERRO.ACAO_DESCONHECIDA]: 'Requisição inválida.',
  [CODIGOS_ERRO.LOCK_INDISPONIVEL]: 'Sistema ocupado. Tente novamente em instantes.',
  [CODIGOS_ERRO.ERRO_INTERNO]: 'Falha inesperada. Tente novamente.',
  [CODIGOS_ERRO.CREDENCIAL_INVALIDA]: 'CPF, data de nascimento ou código incorretos.',
  [CODIGOS_ERRO.BLOQUEADO]: 'Acesso bloqueado. Procure a gestão.',
  [CODIGOS_ERRO.SESSAO_INVALIDA]: 'Sua sessão terminou. Entre novamente.',
  [CODIGOS_ERRO.PROIBIDO]: 'Acesso não permitido.',
});

/**
 * Erro de domínio. Código desconhecido vira ERRO_INTERNO (nunca fail open).
 */
class ErroPortal extends Error {
  /**
   * @param {string} codigo            Um dos CODIGOS_ERRO.
   * @param {string} [mensagemInterna] Detalhe técnico, só para log.
   */
  constructor(codigo, mensagemInterna) {
    super(mensagemInterna || codigo);
    this.name = 'ErroPortal';
    const conhecido = Object.prototype.hasOwnProperty.call(MENSAGENS_USUARIO, codigo);
    /** @type {string} */
    this.codigo = conhecido ? codigo : CODIGOS_ERRO.ERRO_INTERNO;
    /** @type {string} */
    this.mensagemUsuario = MENSAGENS_USUARIO[this.codigo];
  }
}

/**
 * Configuração ausente ou inválida. A operação para; nunca há valor padrão silencioso.
 */
class ConfigError extends ErroPortal {
  /**
   * @param {string} mensagemInterna Qual chave/valor está inválido (para log técnico).
   */
  constructor(mensagemInterna) {
    super(CODIGOS_ERRO.CONFIG_INVALIDA, mensagemInterna);
    this.name = 'ConfigError';
  }
}
