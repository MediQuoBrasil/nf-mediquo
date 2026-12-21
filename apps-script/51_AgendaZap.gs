/**
 * @file Cliente do AgendaZap (api-agendazap-v3.md; spec §12). Só o sentido nosso → AgendaZap.
 *
 * Token: Script Properties `AGENDAZAP_TOKEN` (nunca na planilha nem no código).
 * `POST /agendamentos` com `Idempotency-Key` = `chaveIdempotenciaDoItem` (chave do item + instante
 * de criação; cache de 24 h no AgendaZap).
 * Horário: `GET /horarios` uma vez por execução (guardado em memória) e o primeiro horário
 * ≥ agora; sem horário hoje, `GET /datas-disponiveis` e a próxima data. O serviço tem
 * 99 reservas por horário (D15), então uma rodada cabe num horário.
 * Erros: rede, timeout, 5xx e 429 → transitório; horário recusado → tenta o seguinte (até 3);
 * outros 4xx ou `status != success` → permanente. Corpo da resposta só no log técnico.
 * CPF é único por cliente no AgendaZap: a contabilidade (coluna E) nunca usa o CPF do profissional,
 * e sim um CPF fictício gerado a partir do telefone dela (`cpfFicticio`).
 */

/**
 * @readonly
 */
const AGENDAZAP = Object.freeze({
  BASE: 'https://agendazap.top/index.php/api',
  PROP_TOKEN: 'AGENDAZAP_TOKEN',
  CACHE_FORM: 'az:form',
  TTL_FORM_S: 21600,
  TENTATIVAS_HORARIO: 3,
});

/**
 * @readonly
 * @enum {string}
 */
const RESULTADOS_AZ = Object.freeze({
  SUCESSO: 'SUCESSO',
  TRANSITORIO: 'TRANSITORIO',
  PERMANENTE: 'PERMANENTE',
  HORARIO: 'HORARIO',
  CPF_REPETIDO: 'CPF_REPETIDO',
});

/**
 * @returns {string}
 * @throws {ConfigError} Token ausente.
 */
const tokenAgendaZap = () => {
  const token = PropertiesService.getScriptProperties().getProperty(AGENDAZAP.PROP_TOKEN);
  if (!token) throw new ConfigError(`Script Properties sem ${AGENDAZAP.PROP_TOKEN}`);
  return token;
};

/**
 * @param {Record<string, string|number>} query
 * @returns {string}
 */
const montarQuery = (query) => Object.keys(query)
  .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(query[k]))}`)
  .join('&');

/**
 * Chamada HTTP ao AgendaZap. Nunca lança por HTTP: devolve status 0 em falha de rede.
 * @param {'get'|'post'} metodo
 * @param {string} rota
 * @param {{query?: Record<string, string|number>, corpo?: unknown, idempotencia?: string}} [opcoes]
 * @returns {{status: number, json: Record<string, unknown>|null, ms: number}}
 */
const chamarAgendaZap = (metodo, rota, opcoes = {}) => {
  const inicio = Date.now();
  const url = `${AGENDAZAP.BASE}${rota}${opcoes.query ? `?${montarQuery(opcoes.query)}` : ''}`;
  const headers = { Authorization: `Bearer ${tokenAgendaZap()}` };
  if (opcoes.idempotencia) headers['Idempotency-Key'] = opcoes.idempotencia;
  const params = { method: metodo, headers, muteHttpExceptions: true };
  if (opcoes.corpo !== undefined) {
    params.contentType = 'application/json';
    params.payload = JSON.stringify(opcoes.corpo);
  }
  try {
    const resposta = UrlFetchApp.fetch(url, params);
    const status = resposta.getResponseCode();
    const texto = resposta.getContentText();
    let json = null;
    try {
      json = JSON.parse(texto);
    } catch (erro) {
      json = null;
    }
    const ms = Date.now() - inicio;
    logTecnico(status >= 200 && status < 300 ? 'info' : 'warn', 'agendazap', `${metodo.toUpperCase()} ${rota}`, {
      status, ms, corpo: status >= 200 && status < 300 ? undefined : texto.slice(0, 500),
    });
    return { status, json, ms };
  } catch (erro) {
    logErroTecnico('agendazap', `${metodo.toUpperCase()} ${rota} sem resposta`, erro);
    return { status: 0, json: null, ms: Date.now() - inicio };
  }
};

/**
 * Aplica a máscara do AgendaZap (`0`/`9` dígito, `S` letra, `A` letra ou dígito; resto literal).
 * @param {string} valor  Só os caracteres significativos (ex.: dígitos do CPF).
 * @param {string} mascara
 * @returns {string}
 */
const aplicarMascara = (valor, mascara) => {
  if (!mascara) return valor;
  let i = 0;
  let saida = '';
  for (let p = 0; p < mascara.length && i < valor.length; p += 1) {
    if ('09SA'.includes(mascara[p])) {
      saida += valor[i];
      i += 1;
    } else {
      saida += mascara[p];
    }
  }
  return saida;
};

/**
 * Dígito verificador do CPF (módulo 11).
 * @param {string} digitos 9 ou 10 dígitos.
 * @returns {number}
 */
const digitoVerificadorCpf = (digitos) => {
  const soma = [...digitos].reduce((acc, d, i) => acc + (Number(d) * (digitos.length + 1 - i)), 0);
  const resto = (soma * 10) % 11;
  return resto === 10 ? 0 : resto;
};

/**
 * CPF fictício (matematicamente válido) para agendar uma contabilidade (pura).
 * Sai do telefone: o mesmo telefone gera sempre o mesmo CPF, então os lembretes seguintes caem no
 * mesmo cliente do AgendaZap, sem depender de serviço externo e sem guardar nada.
 * @param {string} telefone Só dígitos.
 * @param {number} variacao 0 na primeira tentativa; 1, 2… se o AgendaZap disser que o CPF já existe.
 * @returns {string} 11 dígitos.
 */
const cpfFicticio = (telefone, variacao) => {
  const hash = sha256Bytes(utf8Bytes(`contabilidade|${telefone}|${variacao}`));
  const numero = hash.slice(0, 6).reduce((acc, b) => (acc * 256) + b, 0) % 1e9;
  const base = String(numero).padStart(9, '0');
  const primeiro = digitoVerificadorCpf(base);
  return `${base}${primeiro}${digitoVerificadorCpf(`${base}${primeiro}`)}`;
};

/**
 * Campo CPF do formulário do serviço (cache `az:form`, 6 h).
 * @param {ConfigPortal} config
 * @returns {{id: number, mascara: string}}
 * @throws {ConfigError} Endereço obrigatório, sem campo CPF ou formulário indisponível.
 */
const campoCpfAgendaZap = (config) => {
  const emCache = cacheLerJson(AGENDAZAP.CACHE_FORM);
  if (emCache !== null) return emCache;
  const { status, json } = chamarAgendaZap('get', '/formulario', { query: { id_servico: config.agendazap.servico } });
  if (status !== 200 || !json || json.status !== 'success') throw new ConfigError(`AgendaZap /formulario indisponível (${status})`);
  if (json.campos_endereco_obrigatorios === true) throw new ConfigError('AgendaZap: serviço exige endereço');
  const campo = (Array.isArray(json.campos) ? json.campos : [])
    .find((c) => c && normalizarNomeComparacao(c.nome) === 'CPF');
  if (!campo || !Number.isInteger(campo.id)) throw new ConfigError('AgendaZap: formulário sem campo CPF');
  const resultado = { id: campo.id, mascara: typeof campo.mascara === 'string' ? campo.mascara : '' };
  cacheGravarJson(AGENDAZAP.CACHE_FORM, resultado, AGENDAZAP.TTL_FORM_S);
  return resultado;
};

/**
 * `AAAA-MM-DD` e `HH:MM` locais de um instante real.
 * @param {number} instante
 * @returns {{data: string, hora: string}}
 */
const dataHoraLocal = (instante) => {
  const p = partesLocais(instante);
  return { data: `${p.ano}-${doisDigitos(p.mes)}-${doisDigitos(p.dia)}`, hora: `${doisDigitos(p.hora)}:${doisDigitos(p.minuto)}` };
};

/**
 * Horários livres de um dia (memória da execução).
 * @param {ConfigPortal} config
 * @param {number} atendente
 * @param {string} data
 * @param {Map<string, string[]>} memoria
 * @returns {string[]}
 */
const horariosDoDia = (config, atendente, data, memoria) => {
  const chave = `${atendente}|${data}`;
  if (!memoria.has(chave)) {
    const { status, json } = chamarAgendaZap('get', '/horarios', {
      query: { id_servico: config.agendazap.servico, id_atendente: atendente, data },
    });
    const lista = status === 200 && json && Array.isArray(json.horarios)
      ? json.horarios.filter((h) => typeof h === 'string' && /^\d{2}:\d{2}$/.test(h)).sort() : [];
    memoria.set(chave, lista);
  }
  return memoria.get(chave);
};

/**
 * Próximo `data_hora` disponível a partir de agora (hoje ou próximas datas do mês e do seguinte).
 * @param {ConfigPortal} config
 * @param {number} atendente
 * @param {number} agora Real.
 * @param {Map<string, string[]>} memoria
 * @param {Set<string>} recusados `data_hora` já recusados nesta execução.
 * @returns {string|null}
 */
const proximoHorario = (config, atendente, agora, memoria, recusados) => {
  const { data, hora } = dataHoraLocal(agora);
  const hoje = horariosDoDia(config, atendente, data, memoria).find((h) => h >= hora && !recusados.has(`${data} ${h}`));
  if (hoje) return `${data} ${hoje}`;
  const meses = [data.slice(0, 7), dataHoraLocal(agora + (32 * UM_DIA_MS)).data.slice(0, 7)];
  const datasDoMes = (mes) => {
    const chave = `${atendente}|mes|${mes}`;
    if (!memoria.has(chave)) {
      const { status, json } = chamarAgendaZap('get', '/datas-disponiveis', {
        query: { id_servico: config.agendazap.servico, id_atendente: atendente, mes },
      });
      memoria.set(chave, status === 200 && json && Array.isArray(json.disponiveis) ? json.disponiveis.filter((d) => d > data).sort() : []);
    }
    return memoria.get(chave);
  };
  let achado = null;
  meses.some((mes) => datasDoMes(mes).some((dia) => {
    const h = horariosDoDia(config, atendente, dia, memoria).find((x) => !recusados.has(`${dia} ${x}`));
    if (h) achado = `${dia} ${h}`;
    return Boolean(h);
  }));
  return achado;
};

/**
 * @typedef {Object} ResultadoAgendamento
 * @property {string} resultado Um de RESULTADOS_AZ.
 * @property {string} motivo
 * @property {string} [id]
 * @property {string} [hash]
 */

/**
 * Cria um agendamento.
 * @param {ConfigPortal} config
 * @param {{chave: string, atendente: number, dataHora: string, nome: string, telefone: string, cpf: string}} pedido
 * @returns {ResultadoAgendamento}
 */
const criarAgendamentoAz = (config, pedido) => {
  const campo = campoCpfAgendaZap(config);
  const { status, json } = chamarAgendaZap('post', '/agendamentos', {
    idempotencia: pedido.chave,
    corpo: {
      id_servico: config.agendazap.servico,
      id_atendente: String(pedido.atendente),
      data_hora: pedido.dataHora,
      cliente: {
        nome: pedido.nome,
        telefone: pedido.telefone,
        extras: [{ id: campo.id, valor: aplicarMascara(pedido.cpf, campo.mascara) }],
      },
    },
  });
  if (status >= 200 && status < 300 && json && json.status === 'success' && json.agendamento) {
    return {
      resultado: RESULTADOS_AZ.SUCESSO, motivo: '', id: String(json.agendamento.id ?? ''), hash: String(json.agendamento.hash ?? ''),
    };
  }
  if (status === 0 || status === 429 || status >= 500) return { resultado: RESULTADOS_AZ.TRANSITORIO, motivo: `HTTP ${status}` };
  const mensagem = json && typeof json.message === 'string' ? json.message : JSON.stringify(json || {}).slice(0, 200);
  if (/cpf\s+j[aá]\s+cadastrado/i.test(mensagem)) {
    return { resultado: RESULTADOS_AZ.CPF_REPETIDO, motivo: `HTTP ${status}: ${mensagem}` };
  }
  if (status === 409 || /hor[aá]rio|indispon|ocupad|conflit|lotad/i.test(mensagem)) {
    return { resultado: RESULTADOS_AZ.HORARIO, motivo: `HTTP ${status}: ${mensagem}` };
  }
  return { resultado: RESULTADOS_AZ.PERMANENTE, motivo: `HTTP ${status}: ${mensagem}` };
};
