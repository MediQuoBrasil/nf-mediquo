/**
 * @file Adaptador `v1_atual` (Psicologia; spec §3.2 e §9.2).
 *
 * Abas: "Geral" (conferência), "CNPJ" (ignorada) e uma aba por profissional:
 * A1 nome, A3:E33 dias (data, dia, horas, R$/hora, valor), E34 total, E35 adição, E36 final,
 * justificativas em G13:G24 (adições) e G26 em diante (subtrações). Dia com C preenchida = destaque.
 * Os totais usados são os da planilha; recálculos divergentes viram aviso.
 * Fórmula usada sem valor gravado → recusa (o arquivo não veio do "Baixar .xlsx" do Sheets).
 */

import { ErroPlanilha, paraCentavos, serieParaIso } from '../xlsx-reader.js';

/** @typedef {import('../xlsx-reader.js').Aba} Aba */
/** @typedef {import('../relatorio-tipos.js').RelatorioNormalizado} RelatorioNormalizado */
/** @typedef {import('../relatorio-tipos.js').AvisoRelatorio} AvisoRelatorio */

const ABAS_IGNORADAS = Object.freeze(['GERAL', 'CNPJ']);
const LINHAS_DIAS = Object.freeze({ inicio: 3, fim: 33 });
/** Fim da vigência na "Geral": a coluna muda com a mesclagem (Psicologia: D2; Medicina veterinária: E2). */
const CELULAS_FIM_VIGENCIA = Object.freeze(['C2', 'D2', 'E2', 'F2']);

/**
 * @param {Aba} aba
 * @param {string} ref
 * @returns {import('../xlsx-reader.js').Celula|undefined}
 */
const celula = (aba, ref) => aba.celulas.get(ref);

/**
 * Valor numérico de uma célula usada; fórmula sem valor → recusa.
 * @param {Aba} aba
 * @param {string} ref
 * @returns {number}
 * @throws {ErroPlanilha}
 */
const numero = (aba, ref) => {
  const c = celula(aba, ref);
  if (!c) return 0;
  if (c.erro) throw new ErroPlanilha(`A aba "${aba.nome}" tem erro em ${ref}. Corrija no Google Sheets e baixe de novo.`);
  if (c.formula && c.v === null) {
    throw new ErroPlanilha(`A aba "${aba.nome}" tem fórmula sem valor em ${ref}. Abra no Google Sheets e baixe de novo (.xlsx).`);
  }
  if (c.v === null || c.v === '') return 0;
  if (typeof c.v === 'number') return c.v;
  const n = Number(String(c.v).replace(/[R$\s.]/g, '').replace(',', '.'));
  if (Number.isNaN(n)) throw new ErroPlanilha(`A aba "${aba.nome}" tem texto onde deveria haver número (${ref}).`);
  return n;
};

/**
 * Data de uma célula (número de série ou dd/mm/aaaa) → ISO; vazia → ''.
 * @param {Aba} aba
 * @param {string} ref
 * @returns {string}
 */
const dataIso = (aba, ref) => {
  const c = celula(aba, ref);
  if (!c || c.v === null || c.v === '') return '';
  if (typeof c.v === 'number') return serieParaIso(c.v);
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(c.v).trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};

/**
 * Textos não vazios de G{de}..G{ate}.
 * @param {Aba} aba
 * @param {number} de
 * @param {number} ate
 * @returns {string[]}
 */
const textos = (aba, de, ate) => {
  const saida = [];
  for (let l = de; l <= ate; l += 1) {
    const c = celula(aba, `G${l}`);
    const t = c && typeof c.v === 'string' ? c.v.trim() : '';
    if (t) saida.push(t);
  }
  return saida;
};

/**
 * Lê uma aba individual.
 * @param {Aba} aba
 * @param {AvisoRelatorio[]} avisos
 * @returns {{profissional: RelatorioNormalizado['profissionais'][number], inicio: string, fim: string}}
 */
const lerAbaIndividual = (aba, avisos) => {
  const nome = aba.nome.trim();
  const linhas = [];
  for (let l = LINHAS_DIAS.inicio; l <= LINHAS_DIAS.fim; l += 1) {
    const data = dataIso(aba, `A${l}`);
    if (data) {
      const horas = numero(aba, `C${l}`);
      const valorHoraCentavos = paraCentavos(numero(aba, `D${l}`));
      const valorCentavos = paraCentavos(numero(aba, `E${l}`));
      const dia = celula(aba, `B${l}`);
      if (Math.round(horas * valorHoraCentavos) !== valorCentavos) {
        const dataBr = data.split('-').reverse().join('/');
        avisos.push({ codigo: 'DIA_DIVERGENTE', profissional: nome, mensagem: `Dia ${dataBr}: horas × R$/hora ≠ valor do dia` });
      }
      linhas.push({
        data,
        diaSemana: dia && typeof dia.v === 'string' ? dia.v : '',
        horas,
        valorHoraCentavos,
        valorCentavos,
        destaque: celula(aba, `C${l}`)?.preenchida === true,
      });
    }
  }
  if (linhas.length === 0) throw new ErroPlanilha(`A aba "${aba.nome}" não tem dias (A3:A33).`);
  const totalCentavos = paraCentavos(numero(aba, 'E34'));
  const adicao = paraCentavos(numero(aba, 'E35'));
  const valorFinalCentavos = paraCentavos(numero(aba, 'E36'));
  const soma = linhas.reduce((acc, d) => acc + d.valorCentavos, 0);
  if (soma !== totalCentavos) {
    avisos.push({ codigo: 'TOTAL_DIVERGENTE', profissional: nome, mensagem: 'Soma dos dias ≠ total da vigência (E34)' });
  }
  if (totalCentavos + adicao !== valorFinalCentavos) {
    avisos.push({ codigo: 'FINAL_DIVERGENTE', profissional: nome, mensagem: 'Total + adição ≠ valor final (E36)' });
  }
  return {
    profissional: {
      nomeNoRelatorio: nome,
      detalhe: { tipo: 'dias', linhas },
      totalCentavos,
      ajustes: adicao === 0 ? [] : [{ sinal: adicao > 0 ? 1 : -1, valorCentavos: Math.abs(adicao), justificativa: '' }],
      justificativas: { adicoes: textos(aba, 13, 24), subtracoes: textos(aba, 26, aba.ultimaLinha) },
      valorFinalCentavos,
    },
    inicio: linhas[0].data,
    fim: linhas[linhas.length - 1].data,
  };
};

/**
 * Fim da vigência na aba "Geral": a primeira data à direita de B2; sem data → ''.
 * @param {Aba} geral
 * @returns {string}
 */
const fimVigenciaGeral = (geral) => CELULAS_FIM_VIGENCIA.map((ref) => dataIso(geral, ref)).find(Boolean) ?? '';

/**
 * Confere a aba "Geral" (vigência em B2 e na próxima data da linha 2, total C3 e a lista A18:B).
 * @param {Aba|undefined} geral
 * @param {RelatorioNormalizado['profissionais']} profissionais
 * @param {{inicio: string, fim: string}} vigencia
 * @param {AvisoRelatorio[]} avisos
 * @returns {void}
 */
const conferirGeral = (geral, profissionais, vigencia, avisos) => {
  if (!geral) {
    avisos.push({ codigo: 'SEM_GERAL', profissional: '', mensagem: 'Aba "Geral" não encontrada' });
    return;
  }
  if (dataIso(geral, 'B2') !== vigencia.inicio || fimVigenciaGeral(geral) !== vigencia.fim) {
    avisos.push({ codigo: 'GERAL_VIGENCIA', profissional: '', mensagem: 'Vigência da aba Geral diferente das abas individuais' });
  }
  const soma = profissionais.reduce((acc, p) => acc + p.valorFinalCentavos, 0);
  const c3 = celula(geral, 'C3');
  if (c3 && typeof c3.v === 'number' && paraCentavos(c3.v) !== soma) {
    avisos.push({ codigo: 'GERAL_DIFERENTE', profissional: '', mensagem: 'Total da aba Geral ≠ soma dos valores finais' });
  }
  const porNome = new Map(profissionais.map((p) => [p.nomeNoRelatorio.toUpperCase(), p.valorFinalCentavos]));
  for (let l = 18; l <= geral.ultimaLinha; l += 1) {
    const a = celula(geral, `A${l}`);
    const b = celula(geral, `B${l}`);
    const nome = a && typeof a.v === 'string' ? a.v.trim() : '';
    const chave = nome.toUpperCase();
    if (nome && b && typeof b.v === 'number' && porNome.has(chave) && porNome.get(chave) !== paraCentavos(b.v)) {
      avisos.push({
        codigo: 'GERAL_DIFERENTE', profissional: nome, mensagem: 'Valor na aba Geral ≠ valor final da aba individual',
      });
    }
  }
};

/**
 * Converte a planilha v1 no relatório normalizado.
 * @param {Aba[]} abas
 * @param {string} area
 * @returns {RelatorioNormalizado}
 * @throws {ErroPlanilha}
 */
const adaptarV1 = (abas, area) => {
  /** @type {AvisoRelatorio[]} */
  const avisos = [];
  const individuais = abas.filter((a) => !ABAS_IGNORADAS.includes(a.nome.trim().toUpperCase()));
  if (individuais.length === 0) throw new ErroPlanilha('A planilha não tem abas de profissionais.');
  const lidas = individuais.map((a) => lerAbaIndividual(a, avisos));
  const { inicio, fim } = lidas[0];
  lidas.filter((l) => l.inicio !== inicio || l.fim !== fim).forEach((l) => avisos.push({
    codigo: 'VIGENCIA_ABA', profissional: l.profissional.nomeNoRelatorio, mensagem: 'Datas da aba diferentes da primeira aba',
  }));
  const profissionais = lidas.map((l) => l.profissional);
  conferirGeral(abas.find((a) => a.nome.trim().toUpperCase() === 'GERAL'), profissionais, { inicio, fim }, avisos);
  return {
    modelo: 'v1_atual',
    area,
    vigenciaInicio: inicio,
    vigenciaFim: fim,
    geradoEm: '',
    profissionais,
    totalGeralCentavos: profissionais.reduce((acc, p) => acc + p.valorFinalCentavos, 0),
    avisos,
  };
};

export default adaptarV1;
