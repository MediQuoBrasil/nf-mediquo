/**
 * @file Log técnico estruturado (console → Cloud Logging).
 *
 * Usado para diagnóstico de infraestrutura. Nunca recebe payloads, credenciais
 * ou conteúdo de NF: só etapa, códigos, tempos e IDs de correlação.
 * Os logs de negócio (planilha "Portal NF · Logs") ficam em 70_LogNegocio.gs.
 */

/**
 * @typedef {'info'|'warn'|'error'} NivelLog
 */

/**
 * Emite uma linha estruturada. O objeto vira `jsonPayload` no Cloud Logging.
 * @param {NivelLog} nivel
 * @param {string} etapa    Módulo/etapa de origem (ex.: 'http', 'lock').
 * @param {string} mensagem
 * @param {Record<string, unknown>} [contexto] Sem dados sensíveis.
 * @returns {void}
 */
const logTecnico = (nivel, etapa, mensagem, contexto) => {
  const linha = {
    nivel,
    etapa,
    mensagem,
    ...(contexto || {}),
    em: new Date().toISOString(),
  };
  if (nivel === 'error') {
    console.error(linha);
  } else if (nivel === 'warn') {
    console.warn(linha);
  } else {
    console.log(linha);
  }
};

/**
 * Registra uma falha com nome, código, mensagem e pilha (pilha só no log técnico).
 * @param {string} etapa
 * @param {string} mensagem
 * @param {unknown} erro
 * @param {Record<string, unknown>} [contexto]
 * @returns {void}
 */
const logErroTecnico = (etapa, mensagem, erro, contexto) => {
  const e = erro instanceof Error ? erro : null;
  logTecnico('error', etapa, mensagem, {
    ...(contexto || {}),
    erroNome: e ? e.name : typeof erro,
    erroMensagem: e ? e.message : String(erro),
    erroCodigo: e && 'codigo' in e ? e.codigo : undefined,
    pilha: e ? e.stack : undefined,
  });
};
