/**
 * @file Pacote do navegador: login imediato e painel sem esperar o servidor.
 *
 * Pedido: levar ao navegador, ao abrir a página, os dados de login e os valores, para o login
 * e o painel serem instantâneos (IndexedDB, com versão). Para não publicar CPF, nascimento,
 * código e valores de todos para qualquer visitante da URL, cada pessoa vira um registro cifrado:
 *   PBKDF2-SHA-256(credencial, sal do pacote, 10.000 iterações) = 32 bytes
 *     16 primeiros → `k`, identificador público do registro;
 *     16 últimos   → chave AES-128-GCM do conteúdo (`c`, com `iv`).
 * Credencial = `{CPF}|{nascimento ddmmaaaa}|{código}` ('' sem código), igual ao que o login confere.
 * Quem não sabe a credencial não acha nem lê o registro; o navegador faz a mesma derivação
 * (WebCrypto, ~10 ms) e abre só o próprio registro.
 *
 * Dois pacotes: `prof` (painel por área) e `gestao` (nome, Admin, áreas). Parte pública: ciclos
 * por área (sem dado pessoal), relógio do servidor e modo teste.
 *
 * Versão = `{contador}.{ciclo operacional}`. O contador (Script Properties) avança em toda
 * mudança (OK, NF, trava, cadastro, configuração); o ciclo muda sozinho quando uma vigência termina.
 * O navegador manda a versão que tem; se for a mesma, a resposta é só `{igual: true}`.
 * Pacote montado fica no cache de script em partes (6 h, chave com a versão: nunca fica velho).
 * As derivações (a parte cara) ficam em Script Properties por impressão digital da credencial
 * e só são refeitas quando a credencial ou o sal mudam.
 */

/**
 * @readonly
 */
const PACOTE = Object.freeze({
  PROP_VERSAO: 'PACOTE_VERSAO',
  PROP_SAL: 'PACOTE_SAL',
  PROP_KDF: 'PACOTE_KDF_',
  CACHE: 'pac:',
  TTL_S: 21600,
  PARTE_CHARS: 80000,
  KDF_POR_PROP: 60,
  TIPOS: Object.freeze(['prof', 'gestao']),
});

/**
 * Avança o contador de versão (qualquer mudança que o navegador precisa ver).
 * @returns {void}
 */
const avancarVersaoPacote = () => {
  PropertiesService.getScriptProperties().setProperty(PACOTE.PROP_VERSAO, String(Date.now()));
};

/**
 * Versão atual do pacote.
 * @param {ConfigPortal} config
 * @param {Record<string, string>} props Script Properties já lidas.
 * @param {number} instante
 * @returns {string}
 */
const versaoDoPacote = (config, props, instante) => {
  const ciclo = calcularCiclo(config.cronograma, instanteDoCiclo(config, instante));
  return `${props[PACOTE.PROP_VERSAO] || '0'}.${prefixoDoModo(config)}${ciclo.chave}`;
};

/**
 * Sal do pacote (criado uma vez, sob lock).
 * @param {Record<string, string>} props
 * @returns {string} 64 hex.
 */
const salDoPacote = (props) => {
  if (props[PACOTE.PROP_SAL]) return props[PACOTE.PROP_SAL];
  return comLockDoScript('pacote.sal', () => {
    const store = PropertiesService.getScriptProperties();
    const existente = store.getProperty(PACOTE.PROP_SAL);
    if (existente) return existente;
    const sal = `${Utilities.getUuid()}${Utilities.getUuid()}`.replace(/-/g, '').toLowerCase();
    store.setProperty(PACOTE.PROP_SAL, sal);
    return sal;
  });
};

/**
 * @typedef {Object} CredencialPacote
 * @property {string} credencial `{cpf}|{nascimento}|{codigo}`.
 * @property {unknown} conteudo  O que vai cifrado.
 */

/**
 * Derivações de todas as credenciais, reaproveitando as guardadas.
 * @param {string} tipo
 * @param {string} sal
 * @param {string[]} credenciais
 * @param {Record<string, string>} props
 * @returns {Map<string, Uint8Array>} credencial → 32 bytes.
 */
const derivarCredenciais = (tipo, sal, credenciais, props) => {
  const prefixo = `${PACOTE.PROP_KDF}${tipo}_`;
  const guardadas = Object.keys(props).filter((k) => k.startsWith(prefixo))
    .reduce((acc, k) => ({ ...acc, ...jsonDaCelula(props[k], {}) }), {});
  const salBytes = utf8Bytes(`${sal}|${tipo}`);
  const novas = {};
  let calculadas = 0;
  const resultado = new Map(credenciais.map((cred) => {
    const impressao = bytesParaHex(sha256Bytes(utf8Bytes(`${tipo}|${sal}|${cred}`))).slice(0, 24);
    let hex = guardadas[impressao];
    if (!hex) {
      hex = bytesParaHex(pbkdf2Sha256(utf8Bytes(cred), salBytes, CRIPTO.ITERACOES_PBKDF2));
      calculadas += 1;
    }
    novas[impressao] = hex;
    return [cred, hexParaBytes(hex)];
  }));
  const mudou = calculadas > 0 || Object.keys(guardadas).length !== Object.keys(novas).length;
  if (mudou) {
    const store = PropertiesService.getScriptProperties();
    Object.keys(props).filter((k) => k.startsWith(prefixo)).forEach((k) => store.deleteProperty(k));
    const chaves = Object.keys(novas);
    const partes = {};
    for (let i = 0; i < chaves.length; i += PACOTE.KDF_POR_PROP) {
      partes[`${prefixo}${i / PACOTE.KDF_POR_PROP}`] = JSON.stringify(chaves.slice(i, i + PACOTE.KDF_POR_PROP)
        .reduce((acc, k) => ({ ...acc, [k]: novas[k] }), {}));
    }
    store.setProperties(partes);
    logTecnico('info', 'pacote', 'derivações atualizadas', { tipo, calculadas, total: chaves.length });
  }
  return resultado;
};

/**
 * 12 bytes aleatórios (gerador seguro do Apps Script).
 * @returns {Uint8Array}
 */
const ivAleatorio = () => hexParaBytes(Utilities.getUuid().replace(/-/g, '').slice(0, 24));

/**
 * Cifra os conteúdos (um registro por credencial).
 * @param {string} tipo
 * @param {CredencialPacote[]} itens
 * @param {string} sal
 * @param {Record<string, string>} props
 * @returns {Array<{k: string, iv: string, c: string}>}
 */
const cifrarRegistros = (tipo, itens, sal, props) => {
  const chaves = derivarCredenciais(tipo, sal, itens.map((i) => i.credencial), props);
  return itens.map((item) => {
    const derivada = chaves.get(item.credencial);
    const iv = ivAleatorio();
    const cifrado = cifrarAesGcm(derivada.slice(16), iv, utf8Bytes(JSON.stringify(item.conteudo)));
    return { k: bytesParaHex(derivada.slice(0, 16)), iv: bytesParaBase64(iv), c: bytesParaBase64(cifrado) };
  });
};

/**
 * Itens do pacote dos profissionais: um por pessoa e credencial (as linhas de áreas
 * diferentes com o mesmo nascimento e código entram juntas, como no login).
 * @param {ConfigPortal} config
 * @param {IndiceCadastro} indice
 * @param {DadosPainel} dados
 * @returns {CredencialPacote[]}
 */
const itensPacoteProf = (config, indice, dados) => {
  const indices = indexarDadosPainel(dados);
  return Object.keys(indice.pessoas).flatMap((cpf) => {
    const grupos = indice.pessoas[cpf].registros.reduce((m, r) => {
      const chave = `${r.nascimento}|${r.codigo}`;
      return m.set(chave, [...(m.get(chave) || []), r]);
    }, new Map());
    return [...grupos.entries()].map(([chave, registros]) => ({
      credencial: `${cpf}|${chave}`,
      conteudo: montarPainelPessoa(config, cpf, registros, dados, indices),
    }));
  });
};

/**
 * Itens do pacote da gestão.
 * @param {IndiceCadastro} indice
 * @returns {CredencialPacote[]}
 */
const itensPacoteGestao = (indice) => Object.keys(indice.pessoas)
  .filter((cpf) => indice.pessoas[cpf].gestao !== null)
  .map((cpf) => {
    const g = indice.pessoas[cpf].gestao;
    return { credencial: `${cpf}|${g.nascimento}|${g.codigo}`, conteudo: { nome: g.nome, admin: g.admin, areas: g.areas } };
  });

/**
 * Monta um pacote inteiro.
 * @param {string} tipo
 * @param {ConfigPortal} config
 * @param {Record<string, string>} props
 * @param {string} versao
 * @param {number} instante
 * @returns {Record<string, unknown>}
 */
const montarPacote = (tipo, config, props, versao, instante) => {
  const inicio = Date.now();
  const indice = obterIndiceCadastro(config);
  const dados = lerDadosPainel(config, instante);
  const sal = salDoPacote(props);
  const itens = tipo === 'prof' ? itensPacoteProf(config, indice, dados) : itensPacoteGestao(indice);
  const pacote = {
    versao,
    tipo,
    sal: bytesParaBase64(utf8Bytes(`${sal}|${tipo}`)),
    iteracoes: CRIPTO.ITERACOES_PBKDF2,
    geradoEm: instante,
    deslocamentoMs: deslocamentoDoCiclo(config),
    teste: config.teste.ativo,
    ciclos: ciclosPublicos(dados),
    areasConfig: config.areas,
    registros: cifrarRegistros(tipo, itens, sal, props),
  };
  logTecnico('info', 'pacote', 'pacote montado', {
    tipo, versao, registros: pacote.registros.length, ms: Date.now() - inicio,
  });
  return pacote;
};

/**
 * Lê o pacote em partes do cache.
 * @param {string} chave
 * @returns {string|null}
 */
const lerPacoteDoCache = (chave) => {
  const cache = CacheService.getScriptCache();
  const partes = Number(cache.get(chave));
  if (!Number.isInteger(partes) || partes < 1) return null;
  const chaves = Array.from({ length: partes }, (_, i) => `${chave}:${i}`);
  const lidas = cache.getAll(chaves);
  if (chaves.some((k) => typeof lidas[k] !== 'string')) return null;
  return chaves.map((k) => lidas[k]).join('');
};

/**
 * Grava o pacote em partes no cache (uma chamada `putAll`).
 * @param {string} chave
 * @param {string} texto
 * @returns {void}
 */
const gravarPacoteNoCache = (chave, texto) => {
  const valores = {};
  let i = 0;
  for (let o = 0; o < texto.length; o += PACOTE.PARTE_CHARS) {
    valores[`${chave}:${i}`] = texto.slice(o, o + PACOTE.PARTE_CHARS);
    i += 1;
  }
  valores[chave] = String(i);
  CacheService.getScriptCache().putAll(valores, PACOTE.TTL_S);
};

/**
 * `pacote.obter` (pública): `{tipo, versao}` → `{igual: true}` ou `{pacote}` (texto JSON).
 * @param {Record<string, unknown>} dados
 * @param {ContextoAcao} contexto
 * @returns {{igual: true, agora: number}|{pacote: string, agora: number}}
 * @throws {ErroPortal} REQUISICAO_INVALIDA.
 */
const acaoObterPacote = (dados, contexto) => {
  const tipo = typeof dados.tipo === 'string' && PACOTE.TIPOS.includes(dados.tipo) ? dados.tipo : '';
  if (tipo === '') throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'tipo de pacote inválido');
  const config = obterConfig();
  const props = PropertiesService.getScriptProperties().getProperties();
  const versao = versaoDoPacote(config, props, contexto.instante);
  if (dados.versao === versao) return { igual: true, agora: contexto.instante };
  const chave = `${PACOTE.CACHE}${tipo}:${versao}`;
  let texto = lerPacoteDoCache(chave);
  if (texto === null) {
    texto = JSON.stringify(montarPacote(tipo, config, props, versao, contexto.instante));
    gravarPacoteNoCache(chave, texto);
  }
  return { pacote: texto, agora: contexto.instante };
};
