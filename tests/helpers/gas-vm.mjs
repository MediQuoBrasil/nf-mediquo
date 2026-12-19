/**
 * @file Carrega arquivos .gs num contexto `vm`, como o Apps Script faz (escopo global único).
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const PASTA_GAS = fileURLToPath(new URL('../../apps-script/', import.meta.url));

/**
 * Console silencioso que guarda as linhas para inspeção.
 * @returns {{linhas: unknown[], log: Function, warn: Function, error: Function}}
 */
export const criarConsoleCaptura = () => {
  const linhas = [];
  const guardar = (nivel) => (...args) => { linhas.push({ nivel, args }); };
  return {
    linhas, log: guardar('log'), warn: guardar('warn'), error: guardar('error'),
  };
};

/**
 * @param {string[]} arquivos      Nomes em apps-script/, na ordem do clasp.
 * @param {Record<string, unknown>} [globais] Serviços simulados (Utilities, CacheService…).
 * @returns {{obter: (expressao: string) => any, contexto: vm.Context}}
 */
export const carregarGs = (arquivos, globais = {}) => {
  const contexto = vm.createContext({ console: criarConsoleCaptura(), ...globais });
  arquivos.forEach((nome) => {
    const codigo = readFileSync(`${PASTA_GAS}${nome}`, 'utf8');
    vm.runInContext(codigo, contexto, { filename: nome });
  });
  return { obter: (expressao) => vm.runInContext(expressao, contexto), contexto };
};
