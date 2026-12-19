/**
 * @file Cronograma do ciclo financeiro — funções puras (spec §7 e §8.1).
 *
 * Sem nenhuma API do Google: roda igual no Apps Script e no Node (testes via `vm`).
 * Depende apenas de `ConfigError` (04_Erros.gs), usado em tempo de chamada.
 *
 * Convenções:
 * - Data civil: string `AAAA-MM-DD` (vigência, pagamento).
 * - Instante: epoch em ms (UTC). Todo marco com hora aponta para o **início do minuto**;
 *   o corte é inclusivo no minuto: "até 18:00" vale até 18:00:59,999 (`estaAteOMinuto`).
 * - Fuso fixo America/Sao_Paulo, convertido via `Intl` (independe do fuso do runtime).
 */

const FUSO_CRONOGRAMA = 'America/Sao_Paulo';
const UM_MINUTO_MS = 60 * 1000;

/** @type {ReadonlyArray<string>} */
const NOMES_MESES = Object.freeze([
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]);

/**
 * @readonly
 * @enum {string}
 */
const MODELOS_CRONOGRAMA = Object.freeze({
  VIGENCIA_21_20: 'vigencia_21_20',
  MES_FECHADO: 'mes_fechado',
});

/**
 * Estado do ciclo de uma área (§8.1). Calculado, nunca gravado.
 * @readonly
 * @enum {string}
 */
const ESTADOS_CICLO = Object.freeze({
  AGUARDANDO_RELATORIO: 'AGUARDANDO_RELATORIO',
  ABERTO: 'ABERTO',
  ATRASO: 'ATRASO',
  FECHADO: 'FECHADO',
});

/**
 * Chaves da aba `Parametros` lidas por este módulo.
 * @readonly
 */
const CHAVES_CRONOGRAMA = Object.freeze({
  modelo: 'cronograma.modelo',
  prazoRelatorioDias: 'cronograma.prazo_relatorio_dias',
  prazoNfDias: 'cronograma.prazo_nf_dias',
  prazoNfHora: 'cronograma.prazo_nf_hora',
  emailNoPrazoMinutos: 'cronograma.email_no_prazo_minutos',
  janelaAtrasoHora: 'cronograma.janela_atraso_hora',
  emailAtrasadosHora: 'cronograma.email_atrasados_hora',
  pagamentoDia: 'cronograma.pagamento_dia',
});

/**
 * @typedef {Object} DataCivil
 * @property {number} ano
 * @property {number} mes  1–12.
 * @property {number} dia  1–31.
 */

/**
 * @typedef {Object} HoraMinuto
 * @property {number} hora    0–23.
 * @property {number} minuto  0–59.
 */

/**
 * @typedef {Object} ConfigCronograma
 * @property {string} modelo                Um de MODELOS_CRONOGRAMA.
 * @property {number} prazoRelatorioDias    Dias após o fim da vigência (corte 23:59).
 * @property {number} prazoNfDias           Dias após o fim da vigência.
 * @property {HoraMinuto} prazoNfHora       Hora do prazo da NF.
 * @property {number} emailNoPrazoMinutos   Minutos após o prazo da NF (≥ 1).
 * @property {HoraMinuto} janelaAtrasoHora  Hora do fim da janela (último dia do mês do prazo).
 * @property {HoraMinuto} emailAtrasadosHora Hora do e-mail dos atrasados (mesmo dia).
 * @property {number} pagamentoDia          Dia do mês seguinte ao fim da vigência (1–28).
 */

/**
 * @typedef {Object} MesReferencia
 * @property {number} ano
 * @property {number} mes
 * @property {string} nome  Mês por extenso, inicial maiúscula.
 */

/**
 * Marcos de um ciclo. Pode ser congelado em `Ciclos` (JSON) no OK.
 * @typedef {Object} Ciclo
 * @property {string} chave            `AAAA-MM` do mês de referência.
 * @property {string} modelo
 * @property {MesReferencia} mesReferencia
 * @property {string} vigenciaInicio   `AAAA-MM-DD`.
 * @property {string} vigenciaFim      `AAAA-MM-DD`.
 * @property {number} fimVigencia      Instante em que a vigência terminou (00:00 do dia seguinte).
 * @property {number} prazoRelatorio   Marco (início do minuto).
 * @property {number} prazoNf          Marco.
 * @property {number} emailNoPrazo     Marco.
 * @property {number} fimJanelaAtraso  Marco.
 * @property {number} emailAtrasados   Marco.
 * @property {string} pagamento        `AAAA-MM-DD`.
 */

/* ───────────────────────── Datas civis ───────────────────────── */

/**
 * Cria uma data civil normalizada (aceita estouro: mês 0 = dezembro do ano anterior).
 * @param {number} ano
 * @param {number} mes
 * @param {number} dia
 * @returns {DataCivil}
 */
const criarDataCivil = (ano, mes, dia) => {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
};

/**
 * @param {DataCivil} data
 * @param {number} dias
 * @returns {DataCivil}
 */
const somarDias = (data, dias) => criarDataCivil(data.ano, data.mes, data.dia + dias);

/**
 * @param {number} ano
 * @param {number} mes 1–12.
 * @returns {number}
 */
const ultimoDiaDoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/**
 * @param {number} n
 * @returns {string}
 */
const doisDigitos = (n) => String(n).padStart(2, '0');

/**
 * @param {DataCivil} data
 * @returns {string} `AAAA-MM-DD`.
 */
const dataParaIso = (data) => `${data.ano}-${doisDigitos(data.mes)}-${doisDigitos(data.dia)}`;

/**
 * @param {string} iso `AAAA-MM-DD`.
 * @returns {DataCivil}
 * @throws {Error} Formato inválido (erro de programação).
 */
const isoParaData = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) throw new Error(`Data civil inválida: ${iso}`);
  return { ano: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) };
};

/**
 * @param {DataCivil} a
 * @param {DataCivil} b
 * @returns {number} Negativo se a < b, zero se iguais, positivo se a > b.
 */
const compararDatas = (a, b) => (
  Date.UTC(a.ano, a.mes - 1, a.dia) - Date.UTC(b.ano, b.mes - 1, b.dia)
);

/* ───────────────────────── Fuso horário ───────────────────────── */

/**
 * Formatador do fuso, criado sob demanda e reaproveitado.
 * @type {() => Intl.DateTimeFormat}
 */
const obterFormatadorFuso = (() => {
  /** @type {Intl.DateTimeFormat|null} */
  let formatador = null;
  return () => {
    if (formatador === null) {
      formatador = new Intl.DateTimeFormat('en-US', {
        timeZone: FUSO_CRONOGRAMA,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    }
    return formatador;
  };
})();

/**
 * @typedef {Object} PartesLocais
 * @property {number} ano
 * @property {number} mes
 * @property {number} dia
 * @property {number} hora
 * @property {number} minuto
 * @property {number} segundo
 */

/**
 * Decompõe um instante no relógio de parede de São Paulo.
 * @param {number} instante Epoch ms.
 * @returns {PartesLocais}
 */
const partesLocais = (instante) => {
  /** @type {Record<string, number>} */
  const p = {};
  obterFormatadorFuso().formatToParts(new Date(instante)).forEach(({ type, value }) => {
    if (type !== 'literal') p[type] = Number(value);
  });
  return {
    ano: p.year, mes: p.month, dia: p.day, hora: p.hour, minuto: p.minute, segundo: p.second,
  };
};

/**
 * Diferença (ms) entre o relógio local e o UTC num instante.
 * @param {number} instante
 * @returns {number}
 */
const deslocamentoDoFuso = (instante) => {
  const p = partesLocais(instante);
  const localComoUtc = Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
  return localComoUtc - (instante - (((instante % 1000) + 1000) % 1000));
};

/**
 * Converte data + hora de São Paulo em instante (ms). Duas passadas cobrem troca de offset.
 * @param {DataCivil} data
 * @param {HoraMinuto} horaMinuto
 * @returns {number}
 */
const localParaInstante = (data, horaMinuto) => {
  const palpite = Date.UTC(data.ano, data.mes - 1, data.dia, horaMinuto.hora, horaMinuto.minuto);
  const primeiro = palpite - deslocamentoDoFuso(palpite);
  const segundo = palpite - deslocamentoDoFuso(primeiro);
  return segundo;
};

/**
 * Formata um instante como `dd/mm/aaaa HH:MM` (São Paulo).
 * @param {number} instante
 * @returns {string}
 */
const formatarInstante = (instante) => {
  const p = partesLocais(instante);
  return `${doisDigitos(p.dia)}/${doisDigitos(p.mes)}/${p.ano} ${doisDigitos(p.hora)}:${doisDigitos(p.minuto)}`;
};

/**
 * Formata `AAAA-MM-DD` como `dd/mm/aaaa`.
 * @param {string} iso
 * @returns {string}
 */
const formatarDataCivil = (iso) => {
  const d = isoParaData(iso);
  return `${doisDigitos(d.dia)}/${doisDigitos(d.mes)}/${d.ano}`;
};

/* ───────────────────────── Configuração ───────────────────────── */

/**
 * Lê um inteiro estrito (número inteiro ou texto só de dígitos) dentro da faixa.
 * @param {Record<string, unknown>} parametros
 * @param {string} chave
 * @param {number} minimo
 * @param {number} maximo
 * @returns {number}
 * @throws {ConfigError}
 */
const lerInteiroConfig = (parametros, chave, minimo, maximo) => {
  const bruto = parametros[chave];
  let valor = NaN;
  if (typeof bruto === 'number' && Number.isInteger(bruto)) valor = bruto;
  if (typeof bruto === 'string' && /^\d+$/.test(bruto.trim())) valor = Number(bruto.trim());
  if (!Number.isInteger(valor) || valor < minimo || valor > maximo) {
    throw new ConfigError(`${chave}: esperado inteiro entre ${minimo} e ${maximo}`);
  }
  return valor;
};

/**
 * Lê `HH:MM` (24 h). A aba deve ser lida com `getDisplayValues()`:
 * em `getValues()` uma célula de hora vira Date.
 * @param {Record<string, unknown>} parametros
 * @param {string} chave
 * @returns {HoraMinuto}
 * @throws {ConfigError}
 */
const lerHoraConfig = (parametros, chave) => {
  const bruto = parametros[chave];
  const m = typeof bruto === 'string' ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(bruto.trim()) : null;
  if (!m) throw new ConfigError(`${chave}: esperado HH:MM`);
  return { hora: Number(m[1]), minuto: Number(m[2]) };
};

/**
 * Valida e tipa os parâmetros `cronograma.*` da aba `Parametros`.
 * @param {Record<string, unknown>} parametros Mapa chave → valor (texto ou número).
 * @returns {Readonly<ConfigCronograma>}
 * @throws {ConfigError} Qualquer chave ausente, fora de faixa ou de tipo errado.
 */
const normalizarConfigCronograma = (parametros) => {
  if (parametros === null || typeof parametros !== 'object') {
    throw new ConfigError('cronograma: parâmetros ausentes');
  }
  const modelo = String(parametros[CHAVES_CRONOGRAMA.modelo] ?? '').trim();
  const modelosValidos = Object.keys(MODELOS_CRONOGRAMA).map((k) => MODELOS_CRONOGRAMA[k]);
  if (!modelosValidos.includes(modelo)) {
    throw new ConfigError(`${CHAVES_CRONOGRAMA.modelo}: esperado ${modelosValidos.join(' ou ')}`);
  }
  const C = CHAVES_CRONOGRAMA;
  return Object.freeze({
    modelo,
    prazoRelatorioDias: lerInteiroConfig(parametros, C.prazoRelatorioDias, 0, 31),
    prazoNfDias: lerInteiroConfig(parametros, C.prazoNfDias, 0, 31),
    prazoNfHora: lerHoraConfig(parametros, C.prazoNfHora),
    emailNoPrazoMinutos: lerInteiroConfig(parametros, C.emailNoPrazoMinutos, 1, 1440),
    janelaAtrasoHora: lerHoraConfig(parametros, C.janelaAtrasoHora),
    emailAtrasadosHora: lerHoraConfig(parametros, C.emailAtrasadosHora),
    pagamentoDia: lerInteiroConfig(parametros, C.pagamentoDia, 1, 28),
  });
};

/* ───────────────────────── Ciclo ───────────────────────── */

/**
 * Vigência do mês de referência conforme o modelo.
 * @param {string} modelo
 * @param {number} ano
 * @param {number} mes
 * @returns {{inicio: DataCivil, fim: DataCivil}}
 */
const vigenciaDoMes = (modelo, ano, mes) => {
  if (modelo === MODELOS_CRONOGRAMA.VIGENCIA_21_20) {
    return { inicio: criarDataCivil(ano, mes - 1, 21), fim: criarDataCivil(ano, mes, 20) };
  }
  return {
    inicio: criarDataCivil(ano, mes, 1),
    fim: criarDataCivil(ano, mes, ultimoDiaDoMes(ano, mes)),
  };
};

/**
 * Garante a ordem dos marcos. Uma config pode ser válida num mês e incoerente em outro.
 * @param {Ciclo} ciclo
 * @returns {void}
 * @throws {ConfigError}
 */
const validarCoerenciaDoCiclo = (ciclo) => {
  const ordem = [
    ['fimVigencia', ciclo.fimVigencia],
    ['prazoRelatorio', ciclo.prazoRelatorio],
    ['prazoNf', ciclo.prazoNf],
    ['fimJanelaAtraso', ciclo.fimJanelaAtraso],
    ['emailAtrasados', ciclo.emailAtrasados],
  ];
  for (let i = 1; i < ordem.length; i += 1) {
    if (ordem[i][1] <= ordem[i - 1][1]) {
      throw new ConfigError(`cronograma ${ciclo.chave}: ${ordem[i][0]} não é posterior a ${ordem[i - 1][0]}`);
    }
  }
  if (ciclo.emailNoPrazo > ciclo.fimJanelaAtraso) {
    throw new ConfigError(`cronograma ${ciclo.chave}: emailNoPrazo depois do fim da janela`);
  }
};

/**
 * Calcula os marcos do ciclo de um mês de referência.
 * @param {ConfigCronograma} config Já normalizada (`normalizarConfigCronograma`).
 * @param {number} ano
 * @param {number} mes 1–12.
 * @returns {Readonly<Ciclo>}
 * @throws {ConfigError} Marcos fora de ordem.
 */
const calcularCicloDoMes = (config, ano, mes) => {
  const anoValido = Number.isInteger(ano) && ano >= 2000 && ano <= 2100;
  const mesValido = Number.isInteger(mes) && mes >= 1 && mes <= 12;
  if (!anoValido || !mesValido) {
    throw new Error(`Mês de referência inválido: ${ano}-${mes}`);
  }
  const { inicio, fim } = vigenciaDoMes(config.modelo, ano, mes);
  const diaPrazoNf = somarDias(fim, config.prazoNfDias);
  const ultimoDiaPrazo = criarDataCivil(
    diaPrazoNf.ano,
    diaPrazoNf.mes,
    ultimoDiaDoMes(diaPrazoNf.ano, diaPrazoNf.mes),
  );
  const prazoNf = localParaInstante(diaPrazoNf, config.prazoNfHora);

  /** @type {Ciclo} */
  const ciclo = {
    chave: `${ano}-${doisDigitos(mes)}`,
    modelo: config.modelo,
    mesReferencia: { ano, mes, nome: NOMES_MESES[mes - 1] },
    vigenciaInicio: dataParaIso(inicio),
    vigenciaFim: dataParaIso(fim),
    fimVigencia: localParaInstante(somarDias(fim, 1), { hora: 0, minuto: 0 }),
    prazoRelatorio: localParaInstante(
      somarDias(fim, config.prazoRelatorioDias),
      { hora: 23, minuto: 59 },
    ),
    prazoNf,
    emailNoPrazo: prazoNf + (config.emailNoPrazoMinutos * UM_MINUTO_MS),
    fimJanelaAtraso: localParaInstante(ultimoDiaPrazo, config.janelaAtrasoHora),
    emailAtrasados: localParaInstante(ultimoDiaPrazo, config.emailAtrasadosHora),
    pagamento: dataParaIso(criarDataCivil(fim.ano, fim.mes + 1, config.pagamentoDia)),
  };
  validarCoerenciaDoCiclo(ciclo);
  return Object.freeze(ciclo);
};

/**
 * Ciclo operacional num instante: o mais recente cuja vigência já terminou (§7.2).
 * @param {ConfigCronograma} config Já normalizada.
 * @param {number} instante Epoch ms.
 * @returns {Readonly<Ciclo>}
 * @throws {Error} Instante inválido.
 * @throws {ConfigError} Marcos fora de ordem.
 */
const calcularCiclo = (config, instante) => {
  if (typeof instante !== 'number' || !Number.isFinite(instante)) {
    throw new Error('Instante inválido: esperado epoch em ms');
  }
  const p = partesLocais(instante);
  const hoje = { ano: p.ano, mes: p.mes, dia: p.dia };
  const { fim } = vigenciaDoMes(config.modelo, p.ano, p.mes);
  const referencia = compararDatas(hoje, fim) > 0
    ? { ano: p.ano, mes: p.mes }
    : criarDataCivil(p.ano, p.mes - 1, 1);
  return calcularCicloDoMes(config, referencia.ano, referencia.mes);
};

/**
 * Corte inclusivo no minuto: o marco 18:00 aceita até 18:00:59,999.
 * @param {number} instante
 * @param {number} marco Início do minuto.
 * @returns {boolean}
 */
const estaAteOMinuto = (instante, marco) => instante < marco + UM_MINUTO_MS;

/**
 * Estado do ciclo de uma área num instante (§8.1).
 * @param {Ciclo} ciclo          Marcos (calculados ou congelados no OK).
 * @param {number} instante      Epoch ms.
 * @param {number|null} okEm     Instante do OK publicado, ou null.
 * @returns {string} Um de ESTADOS_CICLO.
 * @throws {Error} Instante antes do fim da vigência (o ciclo ainda não é operacional).
 */
const estadoDoCiclo = (ciclo, instante, okEm) => {
  if (instante < ciclo.fimVigencia) {
    throw new Error(`Ciclo ${ciclo.chave} ainda em vigência no instante informado`);
  }
  if (!estaAteOMinuto(instante, ciclo.fimJanelaAtraso)) return ESTADOS_CICLO.FECHADO;
  const temOk = typeof okEm === 'number' && okEm <= instante;
  if (!temOk) return ESTADOS_CICLO.AGUARDANDO_RELATORIO;
  return estaAteOMinuto(instante, ciclo.prazoNf) ? ESTADOS_CICLO.ABERTO : ESTADOS_CICLO.ATRASO;
};
