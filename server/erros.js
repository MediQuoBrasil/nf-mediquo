/**
 * @file Erros do BFF: código interno, status HTTP e mensagem segura.
 */

/**
 * @readonly
 * @enum {string}
 */
export const CODIGOS_BFF = Object.freeze({
  CONFIG_INVALIDA: 'CONFIG_INVALIDA',
  GAS_INDISPONIVEL: 'GAS_INDISPONIVEL',
  GAS_RESPOSTA_INVALIDA: 'GAS_RESPOSTA_INVALIDA',
  ERRO_INTERNO: 'ERRO_INTERNO',
});

/**
 * @typedef {Object} DefinicaoErro
 * @property {number} status          Status HTTP devolvido ao navegador.
 * @property {string} mensagemUsuario Texto seguro para a interface.
 */

/** @type {Readonly<Record<string, DefinicaoErro>>} */
const DEFINICOES = Object.freeze({
  [CODIGOS_BFF.CONFIG_INVALIDA]: { status: 503, mensagemUsuario: 'Sistema temporariamente indisponível.' },
  [CODIGOS_BFF.GAS_INDISPONIVEL]: { status: 503, mensagemUsuario: 'Sistema temporariamente indisponível. Tente novamente.' },
  [CODIGOS_BFF.GAS_RESPOSTA_INVALIDA]: { status: 502, mensagemUsuario: 'Sistema temporariamente indisponível.' },
  [CODIGOS_BFF.ERRO_INTERNO]: { status: 500, mensagemUsuario: 'Falha inesperada. Tente novamente.' },
});

/**
 * Erro de infraestrutura do BFF. `message` é interno (log); `mensagemUsuario` é exibível.
 */
export class ErroBff extends Error {
  /**
   * @param {string} codigo              Um de CODIGOS_BFF.
   * @param {string} [mensagemInterna]
   * @param {{cause?: unknown, transitorio?: boolean}} [opcoes]
   *   `transitorio`: falha que pode mudar numa nova tentativa (rede, 5xx, 429).
   */
  constructor(codigo, mensagemInterna, opcoes = {}) {
    super(mensagemInterna ?? codigo, { cause: opcoes.cause });
    this.name = 'ErroBff';
    const definicao = DEFINICOES[codigo] ?? DEFINICOES[CODIGOS_BFF.ERRO_INTERNO];
    /** @type {string} */
    this.codigo = DEFINICOES[codigo] ? codigo : CODIGOS_BFF.ERRO_INTERNO;
    /** @type {number} */
    this.status = definicao.status;
    /** @type {string} */
    this.mensagemUsuario = definicao.mensagemUsuario;
    /** @type {boolean} */
    this.transitorio = opcoes.transitorio === true;
  }
}
