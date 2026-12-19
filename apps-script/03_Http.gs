/**
 * @file Entrada do Web App: confere o envelope assinado pelo BFF e despacha a ação (spec §2.1).
 *
 * Corpo (JSON): `{acao, payload, ts, nonce, cid, sig}`
 * - `payload`: **string** JSON. É assinada byte a byte e só é parseada depois da assinatura.
 * - `sig` = hex(HMAC-SHA256(GAS_HMAC_SECRET, `${ts}|${nonce}|${acao}|${hex(sha256(payload))}`)).
 * - `ts`: relógio do BFF (ms). Fora de ±120 s → recusa. Dentro, vale como instante de recebimento.
 * - `nonce`: uso único (cache de script, 5 min).
 * - `cid`: ID de correlação (UUID), só para log.
 *
 * O Web App sempre responde 200; o resultado vai no corpo `{ok, codigo, dados|mensagem}`.
 */

/**
 * @readonly
 */
const HTTP_LIMITES = Object.freeze({
  JANELA_TS_MS: 120 * 1000,
  NONCE_TTL_S: 5 * 60,
  CORPO_MAX_CHARS: 7 * 1024 * 1024,
  SEGREDO_MIN_CHARS: 32,
});

/**
 * @readonly
 */
const PADROES_ENVELOPE = Object.freeze({
  ACAO: /^[a-z]+(\.[a-z][A-Za-z]*)+$/,
  NONCE: /^[A-Za-z0-9_-]{16,64}$/,
  CID: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  SIG: /^[0-9a-f]{64}$/,
});

/**
 * @typedef {Object} Envelope
 * @property {string} acao
 * @property {string} payload  JSON serializado pelo BFF.
 * @property {number} ts       Epoch ms do BFF.
 * @property {string} nonce
 * @property {string} cid
 * @property {string} sig      Hex minúsculo, 64 caracteres.
 */

/**
 * @typedef {Object} ContextoAcao
 * @property {string} cid       ID de correlação.
 * @property {number} instante  Instante de recebimento (relógio do BFF, conferido).
 */

/**
 * @typedef {Object} Resposta
 * @property {boolean} ok
 * @property {string} codigo
 * @property {unknown} [dados]
 * @property {string} [mensagem] Segura para o usuário final.
 */

/**
 * Ponto de entrada do Web App. Declarado como `function` porque o runtime
 * o procura pelo nome no escopo global.
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  return ContentService
    .createTextOutput(JSON.stringify(tratarRequisicao(e)))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Registro de ações. Montado na chamada (não no carregamento) para enxergar
 * funções de arquivos avaliados depois deste.
 * @returns {Readonly<Record<string, (payload: unknown, contexto: ContextoAcao) => unknown>>}
 */
const obterAcoes = () => Object.freeze({
  'sistema.ping': acaoPing,
});

/**
 * Ação de diagnóstico: confirma assinatura, relógio e fuso do servidor.
 * @param {unknown} _payload
 * @param {ContextoAcao} contexto
 * @returns {{pong: true, horaServidor: string, horaRecebimento: string, fuso: string}}
 */
const acaoPing = (_payload, contexto) => ({
  pong: true,
  horaServidor: formatarInstante(Date.now()),
  horaRecebimento: formatarInstante(contexto.instante),
  fuso: FUSO_CRONOGRAMA,
});

/**
 * Converte bytes do Apps Script (−128..127) em hex minúsculo.
 * @param {number[]} bytes
 * @returns {string}
 */
const bytesParaHex = (bytes) => bytes
  .map((b) => ((b + 256) % 256).toString(16).padStart(2, '0'))
  .join('');

/**
 * Comparação em tempo constante para strings do mesmo tamanho.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
const iguaisEmTempoConstante = (a, b) => {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i += 1) {
    // eslint-disable-next-line no-bitwise -- comparação sem curto-circuito.
    diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diferenca === 0;
};

/**
 * Assinatura esperada para os campos do envelope.
 * @param {Pick<Envelope, 'ts'|'nonce'|'acao'|'payload'>} campos
 * @param {string} segredo
 * @returns {string} Hex minúsculo.
 */
const assinaturaEsperada = (campos, segredo) => {
  const hashPayload = bytesParaHex(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    campos.payload,
    Utilities.Charset.UTF_8,
  ));
  const canonico = `${campos.ts}|${campos.nonce}|${campos.acao}|${hashPayload}`;
  return bytesParaHex(
    Utilities.computeHmacSha256Signature(canonico, segredo, Utilities.Charset.UTF_8),
  );
};

/**
 * Lê e valida a forma do envelope (sem conferir a assinatura).
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {Envelope}
 * @throws {ErroPortal} REQUISICAO_INVALIDA.
 */
const lerEnvelope = (e) => {
  const corpo = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '';
  if (corpo.length === 0 || corpo.length > HTTP_LIMITES.CORPO_MAX_CHARS) {
    throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, `corpo vazio ou grande demais (${corpo.length})`);
  }
  let bruto;
  try {
    bruto = JSON.parse(corpo);
  } catch (erro) {
    throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'corpo não é JSON');
  }
  const valido = bruto !== null && typeof bruto === 'object'
    && typeof bruto.acao === 'string' && PADROES_ENVELOPE.ACAO.test(bruto.acao)
    && typeof bruto.payload === 'string'
    && Number.isSafeInteger(bruto.ts)
    && typeof bruto.nonce === 'string' && PADROES_ENVELOPE.NONCE.test(bruto.nonce)
    && typeof bruto.cid === 'string' && PADROES_ENVELOPE.CID.test(bruto.cid)
    && typeof bruto.sig === 'string' && PADROES_ENVELOPE.SIG.test(bruto.sig);
  if (!valido) throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'envelope fora do formato');
  return {
    acao: bruto.acao,
    payload: bruto.payload,
    ts: bruto.ts,
    nonce: bruto.nonce,
    cid: bruto.cid,
    sig: bruto.sig,
  };
};

/**
 * Confere janela de tempo e assinatura.
 * @param {Envelope} envelope
 * @param {string} segredo
 * @param {number} agora Relógio do Apps Script (ms).
 * @returns {void}
 * @throws {ErroPortal} NAO_AUTORIZADO.
 */
const conferirEnvelope = (envelope, segredo, agora) => {
  if (Math.abs(agora - envelope.ts) > HTTP_LIMITES.JANELA_TS_MS) {
    throw new ErroPortal(CODIGOS_ERRO.NAO_AUTORIZADO, `ts fora da janela (${agora - envelope.ts} ms)`);
  }
  if (!iguaisEmTempoConstante(assinaturaEsperada(envelope, segredo), envelope.sig)) {
    throw new ErroPortal(CODIGOS_ERRO.NAO_AUTORIZADO, 'assinatura inválida');
  }
};

/**
 * Segredo HMAC das Script Properties (nunca em planilha ou código).
 * @returns {string}
 * @throws {ConfigError}
 */
const lerSegredoHmac = () => {
  const segredo = PropertiesService.getScriptProperties().getProperty('GAS_HMAC_SECRET');
  if (typeof segredo !== 'string' || segredo.length < HTTP_LIMITES.SEGREDO_MIN_CHARS) {
    throw new ConfigError('GAS_HMAC_SECRET ausente ou curto');
  }
  return segredo;
};

/**
 * Marca o nonce como usado. Chamado só depois da assinatura conferida.
 * @param {string} nonce
 * @returns {void}
 * @throws {ErroPortal} NAO_AUTORIZADO em replay.
 */
const registrarNonce = (nonce) => {
  const cache = CacheService.getScriptCache();
  const chave = `nonce:${nonce}`;
  if (cache.get(chave) !== null) {
    throw new ErroPortal(CODIGOS_ERRO.NAO_AUTORIZADO, 'nonce repetido');
  }
  cache.put(chave, '1', HTTP_LIMITES.NONCE_TTL_S);
};

/**
 * Converte qualquer falha em resposta segura e registra no log técnico.
 * @param {unknown} erro
 * @param {Record<string, unknown>} contexto
 * @returns {Resposta}
 */
const respostaDeErro = (erro, contexto) => {
  if (erro instanceof ErroPortal) {
    const nivel = erro instanceof ConfigError ? 'error' : 'warn';
    logTecnico(nivel, 'http', 'requisição recusada', { ...contexto, codigo: erro.codigo, motivo: erro.message });
    return { ok: false, codigo: erro.codigo, mensagem: erro.mensagemUsuario };
  }
  logErroTecnico('http', 'falha inesperada', erro, contexto);
  return {
    ok: false,
    codigo: CODIGOS_ERRO.ERRO_INTERNO,
    mensagem: MENSAGENS_USUARIO[CODIGOS_ERRO.ERRO_INTERNO],
  };
};

/**
 * Fluxo completo de uma requisição: forma → assinatura → nonce → ação.
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {Resposta}
 */
const tratarRequisicao = (e) => {
  const inicio = Date.now();
  const contexto = { cid: 'sem-cid', acao: 'desconhecida' };
  try {
    const envelope = lerEnvelope(e);
    contexto.cid = envelope.cid;
    contexto.acao = envelope.acao;
    conferirEnvelope(envelope, lerSegredoHmac(), Date.now());
    registrarNonce(envelope.nonce);

    const acoes = obterAcoes();
    if (!Object.prototype.hasOwnProperty.call(acoes, envelope.acao)) {
      throw new ErroPortal(CODIGOS_ERRO.ACAO_DESCONHECIDA, `ação não registrada: ${envelope.acao}`);
    }
    let payload;
    try {
      payload = JSON.parse(envelope.payload);
    } catch (erro) {
      throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'payload não é JSON');
    }

    logTecnico('info', 'http', 'ação iniciada', contexto);
    const dados = acoes[envelope.acao](payload, { cid: envelope.cid, instante: envelope.ts });
    logTecnico('info', 'http', 'ação concluída', { ...contexto, ms: Date.now() - inicio });
    return { ok: true, codigo: 'OK', dados };
  } catch (erro) {
    return respostaDeErro(erro, { ...contexto, ms: Date.now() - inicio });
  }
};
