/**
 * @file Modo teste (parâmetros `teste.ativo` e `teste.deslocamento_dias`).
 *
 * Com `teste.ativo = sim`:
 *  - Tudo o que é gravado fica separado da produção: as chaves de ciclo ganham o prefixo
 *    `TESTE-` (Ciclos, Valores, NFs, Fila, Emails), as travas também, e as pastas do Drive
 *    ganham "[TESTE] " no nome. Desligar o modo teste não herda nada do teste.
 *  - WhatsApp: só recebe quem está na aba "Gestão" do cadastro, e só no número da coluna D
 *    (o da própria pessoa; nunca o da contabilidade). Quem é da Gestão mas não está na área
 *    publicada recebe também, como destinatário extra.
 *  - E-mails ao financeiro vão para `email.alerta`, com "[TESTE]" no assunto.
 *  - `teste.deslocamento_dias` adianta o relógio do ciclo (prazos e estados) em N dias,
 *    para testar antes da data real. Logs, Drive e o AgendaZap usam sempre o relógio real.
 * Login, bloqueio e logs funcionam igual nos dois modos.
 */

const UM_DIA_MS = 24 * 60 * 60 * 1000;

/** Prefixo das chaves gravadas no modo teste. */
const PREFIXO_TESTE = 'TESTE-';

/**
 * Instante usado nas regras do ciclo (relógio real + deslocamento do modo teste).
 * @param {ConfigPortal} config
 * @param {number} instanteReal
 * @returns {number}
 */
const instanteDoCiclo = (config, instanteReal) => (
  config.teste.ativo ? instanteReal + (config.teste.deslocamentoDias * UM_DIA_MS) : instanteReal
);

/**
 * Deslocamento aplicado ao relógio do ciclo (ms).
 * @param {ConfigPortal} config
 * @returns {number}
 */
const deslocamentoDoCiclo = (config) => instanteDoCiclo(config, 0);

/**
 * Prefixo das chaves gravadas ('' em produção).
 * @param {ConfigPortal} config
 * @returns {string}
 */
const prefixoDoModo = (config) => (config.teste.ativo ? PREFIXO_TESTE : '');

/**
 * A chave pertence ao modo atual? (teste não enxerga produção e vice-versa)
 * @param {ConfigPortal} config
 * @param {string} chave
 * @returns {boolean}
 */
const chaveDoModo = (config, chave) => String(chave).startsWith(PREFIXO_TESTE) === config.teste.ativo;

/**
 * CPFs que podem receber WhatsApp no modo teste (aba "Gestão").
 * @param {IndiceCadastro} indice
 * @returns {Set<string>}
 */
const cpfsPermitidosNoTeste = (indice) => new Set(
  Object.keys(indice.pessoas).filter((cpf) => indice.pessoas[cpf].gestao !== null),
);

/**
 * Destinatários de e-mail ao financeiro conforme o modo.
 * @param {ConfigPortal} config
 * @returns {string[]}
 */
const destinatariosEmail = (config) => (config.teste.ativo ? config.email.alerta : [config.email.destinatario]);
