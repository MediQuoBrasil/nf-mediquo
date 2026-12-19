/**
 * @file Bloqueio de login por CPF (spec §5.3 e D3).
 *
 * 3 falhas consecutivas de um CPF existente bloqueiam o acesso até um Admin desbloquear.
 * Sucesso zera o contador. Vale para o login do profissional e da gestão.
 *
 * Aba `Bloqueios` da planilha "Portal NF · Estado":
 *   A CPF · B Tentativas · C Bloqueado em · D Desbloqueado em · E Desbloqueado por
 * Sem cache: lida e gravada na hora, sempre dentro do lock de script (quem chama segura o lock).
 */

const ABA_BLOQUEIOS = 'Bloqueios';

/** @type {ReadonlyArray<string>} */
const CABECALHO_BLOQUEIOS = Object.freeze(['CPF', 'Tentativas', 'Bloqueado em', 'Desbloqueado em', 'Desbloqueado por']);

/** Falhas consecutivas que bloqueiam (D3: fixo, não configurável). */
const MAX_TENTATIVAS_LOGIN = 3;

/**
 * @typedef {Object} RegistroBloqueio
 * @property {string} cpf
 * @property {number} tentativas         Falhas consecutivas.
 * @property {number|null} bloqueadoEm   Epoch ms.
 * @property {number|null} desbloqueadoEm
 * @property {string} desbloqueadoPor
 * @property {number} linha              Linha da planilha (1-based); 0 = ainda não gravado.
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * @param {string} cpf
 * @returns {RegistroBloqueio}
 */
const registroBloqueioVazio = (cpf) => ({
  cpf, tentativas: 0, bloqueadoEm: null, desbloqueadoEm: null, desbloqueadoPor: '', linha: 0,
});

/**
 * Bloqueado = há bloqueio posterior ao último desbloqueio.
 * @param {RegistroBloqueio} registro
 * @returns {boolean}
 */
const estaBloqueado = (registro) => registro.bloqueadoEm !== null
  && (registro.desbloqueadoEm === null || registro.bloqueadoEm > registro.desbloqueadoEm);

/**
 * Soma uma falha; na 3ª, bloqueia.
 * @param {RegistroBloqueio} registro
 * @param {number} instante
 * @returns {RegistroBloqueio}
 */
const aplicarFalhaLogin = (registro, instante) => {
  const tentativas = registro.tentativas + 1;
  return { ...registro, tentativas, bloqueadoEm: tentativas >= MAX_TENTATIVAS_LOGIN ? instante : registro.bloqueadoEm };
};

/**
 * @param {RegistroBloqueio} registro
 * @returns {RegistroBloqueio}
 */
const aplicarSucessoLogin = (registro) => ({ ...registro, tentativas: 0 });

/**
 * @param {RegistroBloqueio} registro
 * @param {number} instante
 * @param {string} por Quem desbloqueou (nome ou e-mail).
 * @returns {RegistroBloqueio}
 */
const aplicarDesbloqueio = (registro, instante, por) => ({
  ...registro, tentativas: 0, desbloqueadoEm: instante, desbloqueadoPor: por,
});

/* ───────────────────────── Planilha ───────────────────────── */

/**
 * @param {ConfigPortal} config
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 * @throws {ConfigError} Aba ausente.
 */
const abrirAbaBloqueios = (config) => {
  const aba = abrirPlanilhaConfigurada(config.planilhas.estadoId, CHAVES_CONFIG.estadoId).getSheetByName(ABA_BLOQUEIOS);
  if (!aba) throw new ConfigError(`Estado: aba ${ABA_BLOQUEIOS} não encontrada (rode instalarPortal)`);
  return aba;
};

/**
 * @param {unknown} celula
 * @returns {number|null}
 */
const instanteDaCelula = (celula) => (
  Object.prototype.toString.call(celula) === '[object Date]' && !Number.isNaN(celula.getTime()) ? celula.getTime() : null
);

/**
 * Lê todos os registros num único `getValues()`.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @returns {Map<string, RegistroBloqueio>}
 */
const lerRegistrosBloqueio = (aba) => {
  const ultima = aba.getLastRow();
  const linhas = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, CABECALHO_BLOQUEIOS.length).getValues();
  return linhas.reduce((mapa, l, i) => {
    const cpf = normalizarCpf(l[0]);
    if (cpf === '') return mapa;
    const tentativas = Number(l[1]);
    return mapa.set(cpf, {
      cpf,
      tentativas: Number.isInteger(tentativas) && tentativas > 0 ? tentativas : 0,
      bloqueadoEm: instanteDaCelula(l[2]),
      desbloqueadoEm: instanteDaCelula(l[3]),
      desbloqueadoPor: String(l[4] ?? ''),
      linha: i + 2,
    });
  }, new Map());
};

/**
 * Grava um registro (atualiza a linha ou inclui no fim).
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {RegistroBloqueio} registro
 * @returns {void}
 */
const gravarRegistroBloqueio = (aba, registro) => {
  const valores = [
    celulaTextoDigitos(registro.cpf),
    registro.tentativas,
    registro.bloqueadoEm === null ? '' : new Date(registro.bloqueadoEm),
    registro.desbloqueadoEm === null ? '' : new Date(registro.desbloqueadoEm),
    celulaSegura(registro.desbloqueadoPor),
  ];
  if (registro.linha > 0) {
    aba.getRange(registro.linha, 1, 1, valores.length).setValues([valores]);
  } else {
    aba.appendRow(valores);
  }
};

/**
 * Registro atual de um CPF (vazio se nunca falhou). Chamar dentro do lock.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {string} cpf
 * @returns {RegistroBloqueio}
 */
const registroBloqueioDe = (aba, cpf) => lerRegistrosBloqueio(aba).get(cpf) || registroBloqueioVazio(cpf);

/**
 * CPFs bloqueados agora.
 * @param {ConfigPortal} config
 * @returns {RegistroBloqueio[]}
 */
const listarBloqueados = (config) => [...lerRegistrosBloqueio(abrirAbaBloqueios(config)).values()]
  .filter(estaBloqueado);

/**
 * Desbloqueia um CPF, sob lock.
 * @param {ConfigPortal} config
 * @param {string} cpf
 * @param {string} por
 * @param {number} instante
 * @returns {boolean} `false` se o CPF não estava bloqueado.
 */
const desbloquearCpf = (config, cpf, por, instante) => comLockDoScript('bloqueio.desbloquear', () => {
  const aba = abrirAbaBloqueios(config);
  const registro = registroBloqueioDe(aba, cpf);
  if (!estaBloqueado(registro)) return false;
  gravarRegistroBloqueio(aba, aplicarDesbloqueio(registro, instante, por));
  return true;
});
