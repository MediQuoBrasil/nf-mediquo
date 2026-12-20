/**
 * @file Normalização de texto — funções puras (sem API do Google).
 *
 * Usadas pelo cadastro (CPF, datas, códigos, nomes), pela configuração
 * (siglas, de-para) e pelos logs de negócio (células seguras).
 */

/**
 * Remove tudo que não for dígito.
 * @param {unknown} valor
 * @returns {string}
 */
const somenteDigitos = (valor) => (valor === null || valor === undefined ? '' : String(valor).replace(/\D/g, ''));

/**
 * `trim` + espaços internos simples.
 * @param {unknown} valor
 * @returns {string}
 */
const normalizarEspacos = (valor) => (
  valor === null || valor === undefined ? '' : String(valor).replace(/\s+/g, ' ').trim()
);

/**
 * Forma de comparação de nomes (spec §9.5): espaços simples, maiúsculas, sem acento.
 * @param {unknown} valor
 * @returns {string}
 */
const normalizarNomeComparacao = (valor) => normalizarEspacos(valor)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toUpperCase();

/**
 * Neutraliza texto vindo de fora antes de ir para uma célula: valores que começam
 * com `= + - @`, tab ou CR (fórmula/injeção) ganham apóstrofo e ficam como texto.
 * Números e datas passam intactos.
 * @param {unknown} valor
 * @returns {unknown}
 */
const celulaSegura = (valor) => {
  if (typeof valor !== 'string') return valor;
  return /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
};

/**
 * Dígitos que precisam continuar texto na planilha (CPF com zero à esquerda).
 * @param {string} digitos
 * @returns {string}
 */
const celulaTextoDigitos = (digitos) => (digitos ? `'${digitos}` : '');
