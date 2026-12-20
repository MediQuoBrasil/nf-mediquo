/**
 * @file Adaptador `pega_plantao` (Clínica geral; spec §3.3 e §9.3).
 *
 * Uma aba: A1 "gerado em …", A3 vigência `dd/mm/aaaa~dd/mm/aaaa`; um bloco por profissional
 * (linha `Nome  -  CRM/UF`, cabeçalho "Setor", plantões, linha "Total"); "Total Geral" no fim.
 * As somas do "Total" de cada bloco são fórmulas sem valor gravado: o sistema soma os plantões.
 * Valor final = Σ coluna K ("Valor"), em centavos. A coluna L ("Valor Considerado") é só
 * informação no detalhe e nunca entra em cálculo (D13). A coluna B ("Tipo") é ignorada: não é
 * lida, guardada nem exibida.
 */

import { ErroPlanilha, paraCentavos } from '../xlsx-reader.js';

/** @typedef {import('../xlsx-reader.js').Aba} Aba */
/** @typedef {import('../relatorio-tipos.js').RelatorioNormalizado} RelatorioNormalizado */
/** @typedef {import('../relatorio-tipos.js').AvisoRelatorio} AvisoRelatorio */

/**
 * Texto de uma célula ('' quando vazia).
 * @param {Aba} aba
 * @param {string} ref
 * @returns {string}
 */
const texto = (aba, ref) => {
  const c = aba.celulas.get(ref);
  return c && c.v !== null ? String(c.v).trim() : '';
};

/**
 * Número de uma célula (vazia → 0).
 * @param {Aba} aba
 * @param {string} ref
 * @returns {number}
 * @throws {ErroPlanilha}
 */
const numero = (aba, ref) => {
  const c = aba.celulas.get(ref);
  if (!c || c.v === null || String(c.v).trim() === '') return 0;
  if (typeof c.v === 'number') return c.v;
  const n = Number(String(c.v).replace(',', '.'));
  if (Number.isNaN(n)) throw new ErroPlanilha(`Valor inválido em ${ref}.`);
  return n;
};

/**
 * `dd/mm/aaaa` → ISO.
 * @param {string} d
 * @returns {string}
 */
const iso = (d) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};

/**
 * Converte o relatório do Pega Plantão no relatório normalizado.
 * @param {Aba[]} abas
 * @param {string} area
 * @returns {RelatorioNormalizado}
 * @throws {ErroPlanilha}
 */
const adaptarPegaPlantao = (abas, area) => {
  const aba = abas[0];
  const vig = /^(\d{2}\/\d{2}\/\d{4})\s*~\s*(\d{2}\/\d{2}\/\d{4})$/.exec(texto(aba, 'A3'));
  if (!vig) {
    throw new ErroPlanilha('Vigência não encontrada em A3 (esperado dd/mm/aaaa~dd/mm/aaaa). Este é o relatório do Pega Plantão?');
  }
  /** @type {AvisoRelatorio[]} */
  const avisos = [];
  const profissionais = [];
  let totalGeral = null;
  let plantoesGeral = null;
  let l = 4;
  while (l <= aba.ultimaLinha) {
    const a = texto(aba, `A${l}`);
    if (a === 'Total Geral') {
      totalGeral = paraCentavos(numero(aba, `K${l}`));
      plantoesGeral = numero(aba, `D${l}`);
      break;
    }
    if (texto(aba, `A${l + 1}`) === 'Setor' && /\s-\s/.test(a)) {
      const nome = a.split(/\s+-\s+/)[0].trim();
      const linhas = [];
      l += 2;
      while (l <= aba.ultimaLinha && texto(aba, `C${l}`) !== 'Total') {
        if (texto(aba, `A${l}`) !== '') {
          linhas.push({
            inicio: texto(aba, `C${l}`),
            fim: texto(aba, `D${l}`),
            entrada: texto(aba, `E${l}`),
            saida: texto(aba, `F${l}`),
            obsProfissional: texto(aba, `G${l}`),
            obsInterna: texto(aba, `H${l}`),
            duracao: texto(aba, `I${l}`),
            duracaoConsiderada: texto(aba, `J${l}`),
            valorCentavos: paraCentavos(numero(aba, `K${l}`)),
            valorConsideradoCentavos: paraCentavos(numero(aba, `L${l}`)),
          });
        }
        l += 1;
      }
      const total = linhas.reduce((acc, x) => acc + x.valorCentavos, 0);
      profissionais.push({
        nomeNoRelatorio: nome,
        detalhe: { tipo: 'plantoes', linhas },
        totalCentavos: total,
        ajustes: [],
        justificativas: { adicoes: [], subtracoes: [] },
        valorFinalCentavos: total,
      });
    }
    l += 1;
  }
  if (profissionais.length === 0) throw new ErroPlanilha('Nenhum profissional encontrado no relatório do Pega Plantão.');
  const soma = profissionais.reduce((acc, p) => acc + p.totalCentavos, 0);
  const plantoes = profissionais.reduce((acc, p) => acc + p.detalhe.linhas.length, 0);
  const aviso = (codigo, mensagem) => avisos.push({ codigo, profissional: '', mensagem });
  if (totalGeral === null) aviso('SEM_TOTAL_GERAL', 'Linha "Total Geral" não encontrada');
  else if (totalGeral !== soma) aviso('GERAL_DIFERENTE', 'Soma da coluna Valor ≠ "Total Geral"');
  if (plantoesGeral !== null && plantoesGeral !== plantoes) {
    aviso('PLANTOES_DIFERENTE', `Plantões lidos (${plantoes}) ≠ "Total Geral" (${plantoesGeral})`);
  }
  return {
    modelo: 'pega_plantao',
    area,
    vigenciaInicio: iso(vig[1]),
    vigenciaFim: iso(vig[2]),
    geradoEm: texto(aba, 'A1').replace(/^gerado em\s*/i, ''),
    profissionais,
    totalGeralCentavos: soma,
    avisos,
  };
};

export default adaptarPegaPlantao;
