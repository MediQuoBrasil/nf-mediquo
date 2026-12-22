/**
 * @file Demonstração: arquivos de exemplo do seletor simulado e o resultado da "leitura" de cada um.
 *
 * NF: o resultado imita a saída de `analisarNf` (tipo, frentes, erros por campo, metadados).
 * A frente Valor é calculada na hora, contra o valor final da área (como no portal).
 * Relatório: o resultado diz qual conferência a gestão vê.
 */

import { formatMoney } from '../core/money-utils.js';
import { TOMADOR_DISPLAY } from '../config/tomador.js';
import { ISS_RETENTION_CITY } from '../config/tributos.js';

/** @typedef {import('../portal/erros-nf.js').ErroNf} ErroNf */

/**
 * @typedef {'ok'|'erro'|'cancelada'|'nao_nfse'|'revisar'|'nao_pdf'} TipoNf
 */

/**
 * @typedef {Object} ArquivoNf
 * @property {string} nome
 * @property {string} descricao        Para o apresentador (o portal não mostra).
 * @property {TipoNf} tipo
 * @property {string} numero
 * @property {number} valorCentavos    Valor do serviço lido (0 = não se aplica).
 * @property {ErroNf[]} erros          Erros fixos da nota (sem a frente Valor).
 * @property {Array<{rotulo: string, texto: string}>} [alertas] Tipo "revisar".
 */

/**
 * @typedef {Object} ArquivoRelatorio
 * @property {string} nome
 * @property {string} descricao
 * @property {string} area
 * @property {string} vigencia          Vigência lida do arquivo.
 * @property {boolean} vigenciaCerta
 */

const EMISSAO = '22/12/2026';

/** Erros reutilizados nas notas de exemplo. */
const ERROS = Object.freeze({
  competencia: {
    frente: 'Competência',
    campos: [{
      campo: 'Competência',
      naNota: '26/10/2026',
      correto: `Uma data do mês 12/2026. É o mesmo mês da data de emissão da nota (${EMISSAO}).`,
    }],
  },
  tomador: {
    frente: 'Tomador',
    campos: [
      { campo: 'Razão social', naNota: 'CLINICA EXEMPLO SERVICOS LTDA', correto: TOMADOR_DISPLAY.razaoSocial },
      { campo: 'CNPJ', naNota: '12.345.678/0001-90', correto: TOMADOR_DISPLAY.cnpj },
    ],
  },
  impostos: {
    frente: 'Impostos',
    campos: [
      { campo: 'COFINS', naNota: 'R$ 33,30 (1,00%)', correto: 'R$ 99,90 (3,00%)' },
      { campo: 'Retenções federais', naNota: 'R$ 138,20 (4,15%)', correto: 'R$ 204,80 (6,15%)' },
    ],
  },
  iss: {
    frente: 'ISS',
    campos: [{
      campo: 'ISS',
      naNota: 'ISS não retido',
      correto: `ISS retido. O ISS sempre deve ser retido para CNPJ de endereço registrado em ${ISS_RETENTION_CITY.display}.`,
    }],
  },
});

/**
 * @param {Partial<ArquivoNf> & {nome: string, descricao: string, tipo: TipoNf}} a
 * @returns {ArquivoNf}
 */
const nf = (a) => Object.freeze({
  numero: '', valorCentavos: 0, erros: [], ...a,
});

/** Notas comuns a qualquer pessoa. */
const COMUNS = Object.freeze([
  nf({ nome: 'Comprovante_de_residencia.pdf', descricao: 'PDF que não é nota fiscal', tipo: 'nao_nfse' }),
  nf({
    nome: 'NF_escaneada_ilegivel.pdf',
    descricao: 'Nota escaneada, leitura duvidosa',
    tipo: 'revisar',
    alertas: [
      { rotulo: 'CNPJ', texto: 'OCR leu o CNPJ com 1 dígito diferente — confira no PDF.' },
      { rotulo: 'Competência', texto: 'Leitura por OCR inconclusiva.' },
    ],
  }),
  nf({ nome: 'Relatorio_de_horas.xlsx', descricao: 'Arquivo que não é PDF', tipo: 'nao_pdf' }),
]);

/** Notas de exemplo por pessoa da demonstração. */
export const ARQUIVOS_NF = Object.freeze({
  ana: Object.freeze([
    nf({
      nome: 'NF_0027_correta.pdf', descricao: 'NF correta · R$ 3.330,00', tipo: 'ok', numero: '27', valorCentavos: 333000,
    }),
    nf({
      nome: 'NF_0026_competencia_errada.pdf',
      descricao: 'Competência de outubro, emitida em dezembro',
      tipo: 'erro',
      numero: '26',
      valorCentavos: 333000,
      erros: [ERROS.competencia],
    }),
    nf({
      nome: 'NF_0026_tomador_errado.pdf',
      descricao: 'Emitida para outra empresa',
      tipo: 'erro',
      numero: '26',
      valorCentavos: 333000,
      erros: [ERROS.tomador],
    }),
    nf({
      nome: 'NF_0026_impostos_errados.pdf',
      descricao: 'COFINS retida a 1% (correto: 3%)',
      tipo: 'erro',
      numero: '26',
      valorCentavos: 333000,
      erros: [ERROS.impostos],
    }),
    nf({
      nome: 'NF_0026_iss_nao_retido.pdf',
      descricao: 'Prestador de BH sem ISS retido',
      tipo: 'erro',
      numero: '26',
      valorCentavos: 333000,
      erros: [ERROS.iss],
    }),
    nf({
      nome: 'NF_0026_varios_erros.pdf',
      descricao: 'Tomador, competência e valor errados',
      tipo: 'erro',
      numero: '26',
      valorCentavos: 336000,
      erros: [ERROS.tomador, ERROS.competencia],
    }),
    nf({
      nome: 'NF_0026_cancelada.pdf', descricao: 'PDF da NF 26 com a marca CANCELADA', tipo: 'cancelada', numero: '26',
    }),
    nf({
      nome: 'NF_0118_outro_profissional.pdf',
      descricao: 'NF já registrada por outra pessoa',
      tipo: 'ok',
      numero: '118',
      valorCentavos: 333000,
    }),
    ...COMUNS,
  ]),
  carla: Object.freeze([
    nf({
      nome: 'NF_0812_clinica_geral.pdf', descricao: 'NF da Clínica geral · R$ 4.800,00', tipo: 'ok', numero: '812', valorCentavos: 480000,
    }),
    nf({
      nome: 'NF_0813_ginecologia.pdf', descricao: 'NF da Ginecologia · R$ 1.200,00', tipo: 'ok', numero: '813', valorCentavos: 120000,
    }),
    nf({
      nome: 'NF_0811_competencia_errada.pdf',
      descricao: 'Competência errada (Clínica geral)',
      tipo: 'erro',
      numero: '811',
      valorCentavos: 480000,
      erros: [ERROS.competencia],
    }),
    nf({
      nome: 'NF_0811_cancelada.pdf', descricao: 'PDF da NF 811 cancelada', tipo: 'cancelada', numero: '811',
    }),
    ...COMUNS,
  ]),
});

/** Relatórios de exemplo por área. */
export const ARQUIVOS_RELATORIO = Object.freeze({
  Psicologia: Object.freeze([
    {
      nome: 'relatorio_horas_dezembro.xlsx',
      descricao: 'Relatório certo do ciclo (com avisos)',
      area: 'Psicologia',
      vigencia: '21/11/2026 a 20/12/2026',
      vigenciaCerta: true,
    },
    {
      nome: 'relatorio_horas_novembro.xlsx',
      descricao: 'Relatório do mês anterior (aviso de vigência)',
      area: 'Psicologia',
      vigencia: '21/10/2026 a 20/11/2026',
      vigenciaCerta: false,
    },
  ]),
  'Clínica geral': Object.freeze([
    {
      nome: 'pega_plantao_dezembro.xlsx',
      descricao: 'Relatório certo do Pega Plantão',
      area: 'Clínica geral',
      vigencia: '21/11/2026 a 20/12/2026',
      vigenciaCerta: true,
    },
    {
      nome: 'pega_plantao_agosto.xlsx',
      descricao: 'Vigência errada: bloqueia o OK',
      area: 'Clínica geral',
      vigencia: '21/07/2026 a 20/08/2026',
      vigenciaCerta: false,
    },
  ]),
  Ginecologia: Object.freeze([
    {
      nome: 'relatorio_horas_ginecologia_dezembro.xlsx',
      descricao: 'Relatório certo do ciclo',
      area: 'Ginecologia',
      vigencia: '21/11/2026 a 20/12/2026',
      vigenciaCerta: true,
    },
  ]),
});

/** Palavras do nome de um arquivo real arrastado → arquivo de exemplo equivalente. */
const PISTAS_NF = Object.freeze([
  [/cancelad/i, 'cancelada'],
  [/v[aá]rios|multiplos/i, 'varios'],
  [/compet/i, 'competencia'],
  [/tomador/i, 'tomador'],
  [/imposto/i, 'impostos'],
  [/iss/i, 'iss'],
  [/escane|ilegiv/i, 'escaneada'],
  [/outr[oa]|repetid/i, 'outro'],
  [/corret|corrigid|ok/i, 'correta'],
]);

/**
 * Arquivo de exemplo pelo nome (exato ou por pistas, para arquivos reais arrastados na tela).
 * @param {ReadonlyArray<ArquivoNf>} lista
 * @param {string} nome
 * @returns {ArquivoNf}
 */
export const nfPorNome = (lista, nome) => {
  const exato = lista.find((a) => a.nome === nome);
  if (exato) return exato;
  if (!/\.pdf$/i.test(nome)) return COMUNS[2];
  const pista = PISTAS_NF.find(([re]) => re.test(nome));
  const chave = pista ? pista[1] : '';
  const achado = chave ? lista.find((a) => a.nome.toLowerCase().includes(chave.slice(0, 6))) : null;
  return achado ?? COMUNS[0];
};

/**
 * Erros finais de uma nota contra o valor esperado da área (`null` = travado, sem conferir valor).
 * @param {ArquivoNf} arquivo
 * @param {number|null} esperadoCentavos
 * @returns {ErroNf[]}
 */
export const errosContraValor = (arquivo, esperadoCentavos) => {
  const valorErrado = esperadoCentavos !== null && arquivo.valorCentavos > 0 && arquivo.valorCentavos !== esperadoCentavos;
  if (!valorErrado) return [...arquivo.erros];
  return [...arquivo.erros, {
    frente: 'Valor',
    campos: [{
      campo: 'Valor do serviço',
      naNota: formatMoney(arquivo.valorCentavos),
      correto: `${formatMoney(/** @type {number} */ (esperadoCentavos))} (valor final do seu ciclo)`,
    }],
  }];
};
