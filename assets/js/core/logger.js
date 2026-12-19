/**
 * @file Logger estruturado com mascaramento de dados sensíveis.
 *
 * Nunca registra conteúdo extraído das notas. Sequências longas de dígitos
 * (CNPJ, CPF, telefone, CEP) são mascaradas automaticamente em qualquer
 * mensagem ou contexto. Nível "debug" é ativado com `?debug=1` na URL.
 */

/** @typedef {'debug'|'info'|'warn'|'error'} LogLevel */

/** @type {Readonly<Record<LogLevel, number>>} */
const LEVEL_WEIGHT = Object.freeze({
  debug: 10, info: 20, warn: 30, error: 40,
});

/**
 * Lê o nível mínimo uma única vez, sob demanda.
 * @returns {LogLevel}
 */
const resolveMinLevel = (() => {
  /** @type {LogLevel|null} */
  let cached = null;
  return () => {
    if (cached !== null) return cached;
    try {
      const isDebug = new URLSearchParams(globalThis.location?.search ?? '').get('debug') === '1';
      cached = isDebug ? 'debug' : 'info';
    } catch (_error) {
      // Ambiente sem `location` (ex.: testes em Node): mantém o padrão.
      cached = 'info';
    }
    return cached;
  };
})();

/**
 * Mascara sequências numéricas longas (≥ 6 dígitos, com ou sem pontuação).
 * @param {string} text
 * @returns {string}
 */
export const maskSensitive = (text) => String(text)
  .replace(/\d[\d.\-/\s]{4,}\d/g, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length < 6) return match;
    return `${digits.slice(0, 2)}${'*'.repeat(digits.length - 4)}${digits.slice(-2)}`;
  });

/**
 * Serializa e mascara o contexto de log.
 * @param {Record<string, unknown>} [context]
 * @returns {string}
 */
const formatContext = (context) => {
  if (!context) return '';
  try {
    return maskSensitive(JSON.stringify(context));
  } catch (_error) {
    return '[contexto não serializável]';
  }
};

/**
 * Emite uma linha de log se o nível estiver habilitado.
 * @param {LogLevel} level
 * @param {string} scope   Módulo/etapa de origem.
 * @param {string} message
 * @param {Record<string, unknown>} [context]
 * @returns {void}
 */
const emit = (level, scope, message, context) => {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[resolveMinLevel()]) return;
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] [${scope}] ${maskSensitive(message)} ${formatContext(context)}`;
  // eslint-disable-next-line no-console
  (console[level] ?? console.log)(line.trim());
};

/**
 * @typedef {Object} Logger
 * @property {(message: string, context?: Record<string, unknown>) => void} debug
 * @property {(message: string, context?: Record<string, unknown>) => void} info
 * @property {(message: string, context?: Record<string, unknown>) => void} warn
 * @property {(message: string, error?: unknown, context?: Record<string, unknown>) => void} error
 * @property {(label: string) => () => number} time
 *   Inicia um cronômetro; a função retornada encerra e devolve os ms decorridos.
 */

/**
 * Cria um logger com escopo fixo.
 * @param {string} scope
 * @returns {Logger}
 */
export const createLogger = (scope) => ({
  debug: (message, context) => emit('debug', scope, message, context),
  info: (message, context) => emit('info', scope, message, context),
  warn: (message, context) => emit('warn', scope, message, context),
  error: (message, error, context) => {
    const err = error instanceof Error ? error : null;
    emit('error', scope, message, {
      ...context,
      errorName: err?.name ?? typeof error,
      errorMessage: err?.message ?? String(error),
      errorCode: /** @type {{code?: string}} */ (error ?? {}).code,
    });
    if (err?.stack) emit('debug', scope, 'stack', { stack: err.stack });
  },
  time: (label) => {
    const start = performance.now();
    return () => {
      const elapsedMs = Math.round(performance.now() - start);
      emit('debug', scope, `${label} concluído`, { elapsedMs });
      return elapsedMs;
    };
  },
});
