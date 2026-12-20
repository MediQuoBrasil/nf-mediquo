/**
 * @file Ajustes manuais da conferência (spec §9.3, §9.4 e D14): adição ou subtração com
 * justificativa obrigatória, por profissional. Funções puras.
 *
 * Valem para Pega Plantão, v2 e v3, quando `ajuste_manual.{Área} = sim`. No v1 os ajustes vêm
 * da própria planilha (E35) e não há ajuste manual. O servidor confere tudo de novo
 * (justificativa, valor > 0, final = total ± ajustes, área com ajuste ligado).
 */

/** @typedef {import('./relatorio-tipos.js').RelatorioNormalizado} RelatorioNormalizado */
/** @typedef {import('./relatorio-tipos.js').AjusteRelatorio} AjusteRelatorio */

/** Limites (os mesmos do servidor). */
export const LIMITES_AJUSTE = Object.freeze({ POR_PROFISSIONAL: 20, JUSTIFICATIVA: 1000 });

/**
 * O modelo aceita ajuste manual?
 * @param {string} modelo
 * @param {boolean} ajusteManual `ajuste_manual.{Área}` da config.
 * @returns {boolean}
 */
export const aceitaAjusteManual = (modelo, ajusteManual) => ajusteManual && modelo !== 'v1_atual';

/**
 * Confere um ajuste novo (mensagem para a tela, ou '' se válido).
 * @param {AjusteRelatorio} ajuste
 * @param {number} finalAtualCentavos  Valor final do profissional antes deste ajuste.
 * @param {number} quantidadeAtual
 * @returns {string}
 */
export const problemaDoAjuste = (ajuste, finalAtualCentavos, quantidadeAtual) => {
  if (quantidadeAtual >= LIMITES_AJUSTE.POR_PROFISSIONAL) return `No máximo ${LIMITES_AJUSTE.POR_PROFISSIONAL} ajustes por profissional.`;
  if (!Number.isSafeInteger(ajuste.valorCentavos) || ajuste.valorCentavos <= 0) return 'Informe um valor maior que zero.';
  if (ajuste.justificativa.trim() === '') return 'A justificativa é obrigatória.';
  if (ajuste.justificativa.length > LIMITES_AJUSTE.JUSTIFICATIVA) return 'Justificativa longa demais.';
  if (ajuste.sinal === -1 && ajuste.valorCentavos > finalAtualCentavos) return 'A subtração deixaria o valor final negativo.';
  return '';
};

/**
 * Aplica os ajustes manuais sobre o relatório lido do arquivo (nunca muda o original).
 * Valor final = total ± ajustes; total geral = Σ finais.
 * @param {RelatorioNormalizado} base
 * @param {Map<string, AjusteRelatorio[]>} ajustes Por `nomeNoRelatorio`.
 * @returns {RelatorioNormalizado}
 */
export const aplicarAjustes = (base, ajustes) => {
  const profissionais = base.profissionais.map((p) => {
    const lista = ajustes.get(p.nomeNoRelatorio) ?? [];
    if (lista.length === 0) return p;
    const delta = lista.reduce((acc, a) => acc + (a.sinal * a.valorCentavos), 0);
    return {
      ...p,
      ajustes: lista.map((a) => ({ sinal: a.sinal, valorCentavos: a.valorCentavos, justificativa: a.justificativa.trim() })),
      valorFinalCentavos: p.totalCentavos + delta,
    };
  });
  return {
    ...base,
    profissionais,
    totalGeralCentavos: profissionais.reduce((acc, p) => acc + p.valorFinalCentavos, 0),
  };
};

/**
 * "R$ 1.234,56", "1234,56" ou "1234.56" → centavos (null se inválido).
 * @param {string} texto
 * @returns {number|null}
 */
export const centavosDoTexto = (texto) => {
  const t = String(texto ?? '').replace(/R\$|\s/g, '');
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const inteiro = Number(m[1].replace(/\./g, ''));
  const centavos = Number((m[2] ?? '0').padEnd(2, '0'));
  const total = (inteiro * 100) + centavos;
  return Number.isSafeInteger(total) ? total : null;
};
