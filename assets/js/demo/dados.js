/**
 * @file Demonstração: dados fictícios (pessoas, ciclos, relatórios). Nenhum dado real.
 * Os formatos são os mesmos que o servidor devolve ao portal, para as telas reais
 * (painel, conferência, relação publicada, envios) renderizarem sem adaptação.
 */

/**
 * Instante (ms) a partir de data/hora de São Paulo.
 * @param {string} iso `aaaa-mm-ddTHH:MM`.
 * @returns {number}
 */
export const instanteSp = (iso) => Date.parse(`${iso}:00-03:00`);

/**
 * @typedef {'ABERTO'|'ATRASO'|'FECHADO'} Momento
 */

/**
 * Relógio do ciclo por momento (o seletor do roteiro troca o momento).
 * Se o relatório já foi publicado é outra coisa: depende do OK da gestão (estado da demonstração).
 */
export const MOMENTOS = Object.freeze({
  ABERTO: { rotulo: 'Prazo da NF aberto (22/12)', agora: instanteSp('2026-12-22T15:00') },
  ATRASO: { rotulo: 'Prazo encerrado, janela de atraso (28/12)', agora: instanteSp('2026-12-28T10:00') },
  FECHADO: { rotulo: 'Ciclo fechado (02/01)', agora: instanteSp('2027-01-02T10:00') },
});

/** Marcos do ciclo de Dezembro/2026 (iguais para todas as áreas da demonstração). */
export const MARCOS = Object.freeze({
  mes: 'Dezembro/2026',
  vigencia: '21/11/2026 a 20/12/2026',
  prazoRelatorio: instanteSp('2026-12-23T18:00'),
  prazoNf: instanteSp('2026-12-26T18:00'),
  fimJanelaAtraso: instanteSp('2026-12-31T23:50'),
  pagamento: '10/01/2027',
});

/** Instante usado como "agora" ao publicar e ao receber NF na demonstração. */
export const AGORA_ABERTO = MOMENTOS.ABERTO.agora;

/**
 * @typedef {Object} Pessoa
 * @property {string} id
 * @property {string} nome
 * @property {string} cpf          11 dígitos (fictício).
 * @property {string} nascimento   ddmmaaaa.
 * @property {string} codigo       Código de acesso ('' = sem código).
 * @property {string[]} areas
 * @property {boolean} [admin]
 */

/** @type {ReadonlyArray<Pessoa>} */
export const PROFISSIONAIS = Object.freeze([
  {
    id: 'ana', nome: 'Ana Ribeiro', cpf: '12345678909', nascimento: '15031990', codigo: '', areas: ['Psicologia'],
  },
  {
    id: 'carla', nome: 'Carla Mendes', cpf: '98765432100', nascimento: '02071985', codigo: '', areas: ['Clínica geral', 'Ginecologia'],
  },
]);

/** @type {ReadonlyArray<Pessoa>} */
export const GESTORES = Object.freeze([
  {
    id: 'gabriela', nome: 'Gabriela Lima', cpf: '11122233344', nascimento: '10101988', codigo: '', areas: ['Psicologia'], admin: false,
  },
  {
    id: 'admin',
    nome: 'Coordenação',
    cpf: '55566677788',
    nascimento: '01011980',
    codigo: '123',
    areas: ['Psicologia', 'Clínica geral', 'Ginecologia'],
    admin: true,
  },
]);

/** Modelo de relatório por área (o mesmo nome do `Parametros`). */
export const MODELO_POR_AREA = Object.freeze({
  Psicologia: 'v1_atual',
  'Clínica geral': 'pega_plantao',
  Ginecologia: 'v1_atual',
});

const DIAS_SEMANA = Object.freeze(['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);

/**
 * Dias úteis da vigência (21/11 a 20/12/2026).
 * @returns {Date[]}
 */
const diasUteis = () => {
  const dias = [];
  for (let d = new Date(Date.UTC(2026, 10, 21)); d <= new Date(Date.UTC(2026, 11, 20)); d = new Date(d.getTime() + 86400000)) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) dias.push(d);
  }
  return dias;
};

/**
 * Detalhe "dias da vigência" cujo total é `totalCentavos` (R$ 42,00/hora; a última linha fecha a conta).
 * @param {number} totalCentavos
 * @param {string} [diaDestacado] `aaaa-mm-dd` destacado (ex.: falta).
 * @returns {{tipo: string, linhas: Array<Record<string, any>>}}
 */
const detalheDias = (totalCentavos, diaDestacado = '') => {
  const dias = diasUteis();
  const valorHora = 4200;
  const porDia = Math.floor(totalCentavos / dias.length);
  return {
    tipo: 'dias',
    linhas: dias.map((d, i) => {
      const valor = i === dias.length - 1 ? totalCentavos - porDia * (dias.length - 1) : porDia;
      const data = d.toISOString().slice(0, 10);
      return {
        data,
        diaSemana: DIAS_SEMANA[d.getUTCDay()],
        horas: Math.round((valor / valorHora) * 10) / 10,
        valorHoraCentavos: valorHora,
        valorCentavos: valor,
        destaque: data === diaDestacado,
      };
    }),
  };
};

/**
 * Detalhe de plantões (modelo Pega Plantão).
 * @param {string[]} datas `dd/mm`.
 * @param {number} valorCentavos Por plantão.
 * @returns {{tipo: string, linhas: Array<Record<string, any>>}}
 */
const detalhePlantoes = (datas, valorCentavos) => ({
  tipo: 'plantoes',
  linhas: datas.map((d) => ({
    inicio: `${d}/2026 07:00`, fim: `${d}/2026 19:00`, duracao: '12h', valorCentavos,
  })),
});

/**
 * @typedef {Object} ProfissionalRelatorio
 * @property {string} nomeRelatorio
 * @property {string} nomeCadastro  '' = sem vínculo no cadastro.
 * @property {number} totalCentavos
 * @property {Array<{sinal: number, valorCentavos: number, justificativa: string}>} ajustes
 * @property {{tipo: string, linhas: Array<Record<string, any>>}} detalhe
 */

/**
 * Linha de relatório.
 * @param {string} nome
 * @param {number} totalCentavos
 * @param {Partial<ProfissionalRelatorio>} [extra]
 * @returns {ProfissionalRelatorio}
 */
const prof = (nome, totalCentavos, extra = {}) => ({
  nomeRelatorio: nome,
  nomeCadastro: nome,
  totalCentavos,
  ajustes: [],
  detalhe: detalheDias(totalCentavos),
  ...extra,
});

/** Relatórios de exemplo por área (o que a "leitura" do arquivo devolveria). */
export const RELATORIOS = Object.freeze({
  Psicologia: [
    prof('Ana Ribeiro', 336000, {
      ajustes: [{ sinal: -1, valorCentavos: 3000, justificativa: 'Falta em 02/12 (meio período)' }],
      detalhe: detalheDias(336000, '2026-12-02'),
    }),
    prof('Bruno Carvalho', 264000),
    prof('Camila Duarte', 198000),
    prof('Daniel Freitas', 412000),
    prof('Eduarda Gomes', 150000),
    prof('Felipe Hartmann', 285000),
    prof('Helena Ito', 0),
    prof('Igor Lopes', 225000, { nomeCadastro: '' }),
    prof('Juliana Moraes', 310000),
    prof('Lucas Nogueira', 176000),
  ],
  'Clínica geral': [
    prof('Carla Mendes', 480000, { detalhe: detalhePlantoes(['24/11', '02/12', '09/12', '16/12'], 120000) }),
    prof('Marcos Teixeira', 360000, { detalhe: detalhePlantoes(['27/11', '05/12', '12/12'], 120000) }),
    prof('Paula Vasconcelos', 240000, { detalhe: detalhePlantoes(['30/11', '14/12'], 120000) }),
  ],
  Ginecologia: [
    prof('Carla Mendes', 120000),
    prof('Renata Zanetti', 264000),
  ],
});

/** Avisos da conferência por área (além dos calculados: sem cadastro e valor zerado). */
export const AVISOS_EXTRAS = Object.freeze({
  Psicologia: [
    { codigo: 'FORA_DO_RELATORIO', profissional: 'Marina Prado', mensagem: 'Cadastrado na área e fora do relatório' },
    { codigo: 'TELEFONE_FIXO', profissional: 'Bruno Carvalho', mensagem: 'WhatsApp D com 10 dígitos (fixo)' },
  ],
  'Clínica geral': [],
  Ginecologia: [],
});

/** Cadastrados na área que não estão no relatório (aparecem em "Envio de NF" como sem valor). */
export const FORA_DO_RELATORIO = Object.freeze({
  Psicologia: ['Marina Prado'],
  'Clínica geral': [],
  Ginecologia: [],
});

/**
 * Situação fixa dos outros profissionais em "Envio de NF" (os da demonstração vêm do estado).
 * @type {Readonly<Record<string, {situacao: string, recebidaEm?: number, janela?: string, quem?: string, numero?: string}>>}
 */
export const ENVIOS_FIXOS = Object.freeze({
  'Bruno Carvalho': {
    situacao: 'ENVIADA', recebidaEm: instanteSp('2026-12-22T09:14'), janela: 'NO_PRAZO', quem: 'Profissional', numero: '118',
  },
  'Camila Duarte': {
    situacao: 'ENVIADA', recebidaEm: instanteSp('2026-12-22T11:02'), janela: 'NO_PRAZO', quem: 'Contabilidade', numero: '57',
  },
  'Daniel Freitas': { situacao: 'TRAVADA', recebidaEm: instanteSp('2026-12-22T10:40'), numero: '45' },
  'Felipe Hartmann': {
    situacao: 'ENVIADA', recebidaEm: instanteSp('2026-12-22T13:25'), janela: 'NO_PRAZO', quem: 'Profissional', numero: '9',
  },
  'Marcos Teixeira': {
    situacao: 'ENVIADA', recebidaEm: instanteSp('2026-12-22T08:50'), janela: 'NO_PRAZO', quem: 'Contabilidade', numero: '311',
  },
});

/**
 * Credenciais mostradas na tela de login da demonstração (atalhos para preencher).
 * `cpf`/`nascimento` já vêm com o código no fim, como a pessoa digitaria.
 */
export const ATALHOS_LOGIN = Object.freeze({
  prof: [
    { rotulo: 'Ana Ribeiro · Psicologia', campo1: '12345678909', campo2: '15031990' },
    { rotulo: 'Carla Mendes · 2 áreas', campo1: '98765432100', campo2: '02071985' },
    { rotulo: 'Senha errada (Ana)', campo1: '12345678909', campo2: '15031991' },
  ],
  gestao: [
    { rotulo: 'Gabriela Lima · Gestão', campo1: '11122233344', campo2: '10101988' },
    { rotulo: 'Coordenação · Admin (com código 123)', campo1: '55566677788123', campo2: '01011980123' },
  ],
});
