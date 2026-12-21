/**
 * @file Login, "Quem está acessando?", sessão e desbloqueio (spec §5).
 *
 * Credencial (D3): campo 1 = CPF (11 dígitos) + código; campo 2 = nascimento `ddmmaaaa` + código.
 * Sem código: só CPF e só data. Comparação só no servidor, contra o cadastro normalizado.
 *
 * Profissional (`/`): abas de área. Gestão (`/gestao/`): aba "Gestão".
 * CPF fora do escopo da tela: resposta genérica, sem contar tentativa.
 * CPF no escopo: tentativa contada sob lock; 3 falhas seguidas bloqueiam (12_Bloqueio.gs).
 * Quem está em mais de uma área entra em todas de uma vez: o painel mostra uma por bloco e cada
 * envio diz a sua área, conferida aqui contra as áreas da sessão (`areaDaAcao`).
 *
 * Toda ação autenticada reconfere a pessoa no cadastro atual (IDOR, §5.8):
 * quem saiu da área ou da Gestão perde a sessão; admin e áreas da gestão vêm do cadastro.
 */

/**
 * @readonly
 */
const PADROES_CREDENCIAL = Object.freeze({
  CAMPO1: /^\d{11}\d{0,6}$/,
  CAMPO2: /^\d{8}\d{0,6}$/,
});

/** @type {ReadonlyArray<string>} */
const OPCOES_QUEM = Object.freeze(['Profissional', 'Contabilidade']);

/**
 * Exigência de sessão de uma ação (03_Http.gs).
 * @readonly
 * @enum {string}
 */
const REQUISITOS_SESSAO = Object.freeze({
  QUALQUER: 'qualquer',
  PROF_QUEM: 'prof-quem',
  PROF: 'prof',
  GESTAO: 'gestao',
  ADMIN: 'admin',
});

/**
 * @readonly
 * @enum {string}
 */
const RESULTADOS_TENTATIVA = Object.freeze({
  SUCESSO: 'SUCESSO',
  FALHA: 'FALHA',
  BLOQUEOU: 'BLOQUEOU',
  BLOQUEADO: 'BLOQUEADO',
});

/**
 * @typedef {Object} Credencial
 * @property {string} cpf
 * @property {string} nascimento
 * @property {string} codigo1 Código digitado no campo 1.
 * @property {string} codigo2 Código digitado no campo 2.
 */

/**
 * @typedef {Object} DecisaoTentativa
 * @property {string} resultado          Um de RESULTADOS_TENTATIVA.
 * @property {RegistroBloqueio} registro Estado depois da tentativa.
 * @property {boolean} gravar            Se o registro mudou.
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Valida o formato e separa as partes. Só dígitos (o navegador já tira máscara).
 * @param {Record<string, unknown>} dados
 * @returns {Credencial}
 * @throws {ErroPortal} CREDENCIAL_INVALIDA (formato).
 */
const lerCredencial = (dados) => {
  const campo1 = typeof dados.campo1 === 'string' ? dados.campo1 : '';
  const campo2 = typeof dados.campo2 === 'string' ? dados.campo2 : '';
  if (!PADROES_CREDENCIAL.CAMPO1.test(campo1) || !PADROES_CREDENCIAL.CAMPO2.test(campo2)) {
    throw new ErroPortal(CODIGOS_ERRO.CREDENCIAL_INVALIDA, 'credencial fora do formato');
  }
  return {
    cpf: campo1.slice(0, 11),
    nascimento: campo2.slice(0, 8),
    codigo1: campo1.slice(11),
    codigo2: campo2.slice(8),
  };
};

/**
 * O CPF já casou pelo índice; confere nascimento e o mesmo código nos dois campos.
 * @param {{nascimento: string, codigo: string}} registro
 * @param {Credencial} credencial
 * @returns {boolean}
 */
const credencialConfere = (registro, credencial) => registro.nascimento === credencial.nascimento
  && registro.codigo === credencial.codigo1
  && registro.codigo === credencial.codigo2;

/**
 * Aplica uma tentativa ao registro de bloqueio.
 * @param {RegistroBloqueio} registro
 * @param {boolean} confere
 * @param {number} instante
 * @returns {DecisaoTentativa}
 */
const decidirTentativa = (registro, confere, instante) => {
  if (estaBloqueado(registro)) return { resultado: RESULTADOS_TENTATIVA.BLOQUEADO, registro, gravar: false };
  if (confere) {
    return { resultado: RESULTADOS_TENTATIVA.SUCESSO, registro: aplicarSucessoLogin(registro), gravar: registro.tentativas > 0 };
  }
  const novo = aplicarFalhaLogin(registro, instante);
  return {
    resultado: estaBloqueado(novo) ? RESULTADOS_TENTATIVA.BLOQUEOU : RESULTADOS_TENTATIVA.FALHA,
    registro: novo,
    gravar: true,
  };
};

/**
 * Reconfere a sessão contra o cadastro atual.
 * @param {Sessao} sessao
 * @param {IndiceCadastro} indice
 * @returns {Sessao} Com áreas/admin atuais.
 * @throws {ErroPortal} SESSAO_INVALIDA se a pessoa saiu do escopo.
 */
const reconferirSessao = (sessao, indice) => {
  const pessoa = buscarPessoa(indice, sessao.cpf);
  if (sessao.tipo === 'prof') {
    const areasAtuais = pessoa ? pessoa.registros.map((r) => r.area) : [];
    const areas = sessao.areas.filter((area) => areasAtuais.includes(area));
    if (areas.length === 0 || (sessao.area !== '' && !areas.includes(sessao.area))) {
      throw new ErroPortal(CODIGOS_ERRO.SESSAO_INVALIDA, 'profissional fora da área no cadastro');
    }
    return { ...sessao, areas };
  }
  if (!pessoa || !pessoa.gestao) throw new ErroPortal(CODIGOS_ERRO.SESSAO_INVALIDA, 'gestor fora do cadastro');
  return { ...sessao, admin: pessoa.gestao.admin, areas: pessoa.gestao.areas };
};

/**
 * @param {Sessao} sessao
 * @param {string} requisito Um de REQUISITOS_SESSAO.
 * @returns {boolean}
 */
const sessaoAtende = (sessao, requisito) => {
  const R = REQUISITOS_SESSAO;
  if (requisito === R.QUALQUER) return true;
  if (requisito === R.PROF_QUEM) return sessao.tipo === 'prof' && sessao.etapa === ETAPAS_SESSAO.QUEM;
  if (requisito === R.PROF) return sessao.tipo === 'prof' && sessao.etapa === ETAPAS_SESSAO.ATIVA;
  if (requisito === R.GESTAO) return sessao.tipo === 'gestao';
  if (requisito === R.ADMIN) return sessao.tipo === 'gestao' && sessao.admin === true;
  return false;
};

/**
 * Área de uma ação do profissional: a informada no pedido, desde que seja uma das áreas da sessão
 * (IDOR). Sem área no pedido (página aberta antes desta versão), vale a escolhida no login.
 * @param {Record<string, unknown>} dados
 * @param {Sessao} sessao
 * @returns {string}
 * @throws {ErroPortal} REQUISICAO_INVALIDA.
 */
const areaDaAcao = (dados, sessao) => {
  const area = dados.area === undefined ? sessao.area : dados.area;
  if (typeof area !== 'string' || !sessao.areas.includes(area)) {
    throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'área fora da sessão');
  }
  return area;
};

/**
 * Texto da coluna Área do Log_Gestão no login.
 * @param {RegistroGestao} gestao
 * @returns {string}
 */
const areasParaLog = (gestao) => (gestao.admin ? 'Admin' : gestao.areas.join('; '));

/* ───────────────────────── Sessão nas ações ───────────────────────── */

/**
 * @typedef {Object} ContextoAutenticado
 * @property {Sessao} sessao
 * @property {ConfigPortal} config
 * @property {IndiceCadastro} indice
 */

/**
 * Lê, renova e reconfere a sessão de uma ação. Chamado por 03_Http.gs.
 * @param {string} requisito
 * @param {unknown} token
 * @param {number} instante
 * @returns {ContextoAutenticado}
 * @throws {ErroPortal} SESSAO_INVALIDA ou PROIBIDO.
 */
const exigirSessao = (requisito, token, instante) => {
  const lida = lerSessao(token, instante);
  const config = obterConfig();
  const indice = obterIndiceCadastro(config);
  const sessao = reconferirSessao(lida, indice);
  if (!sessaoAtende(sessao, requisito)) {
    throw new ErroPortal(CODIGOS_ERRO.PROIBIDO, `sessão ${sessao.tipo}/${sessao.etapa} sem acesso a ${requisito}`);
  }
  return { sessao, config, indice };
};

/* ───────────────────────── Login ───────────────────────── */

/**
 * Conta a tentativa no registro de bloqueio, sob lock.
 * @param {ConfigPortal} config
 * @param {string} cpf
 * @param {boolean} confere
 * @param {number} instante
 * @returns {DecisaoTentativa}
 */
const contarTentativa = (config, cpf, confere, instante) => comLockDoScript('auth.login', () => {
  const aba = abrirAbaBloqueios(config);
  const decisao = decidirTentativa(registroBloqueioDe(aba, cpf), confere, instante);
  if (decisao.gravar) gravarRegistroBloqueio(aba, decisao.registro);
  return decisao;
});

/**
 * Converte uma tentativa recusada no erro devolvido ao navegador.
 * @param {DecisaoTentativa} decisao
 * @returns {ErroPortal}
 */
const erroDaTentativa = (decisao) => (decisao.resultado === RESULTADOS_TENTATIVA.FALHA
  ? new ErroPortal(CODIGOS_ERRO.CREDENCIAL_INVALIDA, 'credencial não confere')
  : new ErroPortal(CODIGOS_ERRO.BLOQUEADO, `cpf bloqueado (${decisao.resultado})`));

/**
 * @param {DecisaoTentativa} decisao
 * @returns {string}
 */
const resultadoParaLog = (decisao) => (decisao.resultado === RESULTADOS_TENTATIVA.BLOQUEADO
  ? RESULTADOS_LOGIN.BLOQUEADO
  : RESULTADOS_LOGIN.FALHA);

/**
 * `auth.login`: login do profissional. Sucesso → sessão na etapa "quem".
 * @param {Record<string, unknown>} dados `{campo1, campo2}`.
 * @param {ContextoAcao} contexto
 * @returns {{sessao: string} & SessaoPublica}
 * @throws {ErroPortal}
 */
const acaoLoginProfissional = (dados, contexto) => {
  const config = obterConfig();
  const indice = obterIndiceCadastro(config);
  const credencial = lerCredencial(dados);
  const pessoa = buscarPessoa(indice, credencial.cpf);
  if (!pessoa || pessoa.registros.length === 0) {
    logTecnico('warn', 'auth', 'login de profissional com CPF fora das áreas', { cid: contexto.cid });
    throw new ErroPortal(CODIGOS_ERRO.CREDENCIAL_INVALIDA, 'cpf fora do escopo');
  }
  const validos = pessoa.registros.filter((r) => credencialConfere(r, credencial));
  const decisao = contarTentativa(config, pessoa.cpf, validos.length > 0, contexto.instante);

  if (decisao.resultado !== RESULTADOS_TENTATIVA.SUCESSO) {
    registrarLoginAreas(config, pessoa.registros.map((r) => r.area), {
      quem: '', resultado: resultadoParaLog(decisao), nome: nomeDaPessoa(pessoa), cpf: pessoa.cpf, cid: contexto.cid, instante: contexto.instante,
    });
    throw erroDaTentativa(decisao);
  }
  const { token, sessao } = criarSessao({
    tipo: 'prof',
    cpf: pessoa.cpf,
    nome: validos[0].nome,
    areas: validos.map((r) => r.area),
    admin: false,
    etapa: ETAPAS_SESSAO.QUEM,
    area: '',
    quem: '',
  }, contexto.instante);
  return { sessao: token, ...sessaoPublica(sessao), ...painelDaSessao(config, pessoa.cpf, validos, contexto.instante) };
};

/**
 * Painel autoritativo (mesmo formato do conteúdo do pacote) + ciclos e relógio do servidor.
 * @param {ConfigPortal} config
 * @param {string} cpf
 * @param {RegistroArea[]} registros
 * @param {number} instante
 * @returns {{painel: PainelPessoa, ciclos: Record<string, CicloPublico>, agora: number, deslocamentoMs: number, teste: boolean}}
 */
const painelDaSessao = (config, cpf, registros, instante) => {
  const dados = lerDadosPainel(config, instante);
  return {
    painel: montarPainelPessoa(config, cpf, registros, dados, indexarDadosPainel(dados)),
    ciclos: ciclosPublicos(dados),
    agora: instante,
    deslocamentoMs: deslocamentoDoCiclo(config),
    teste: config.teste.ativo,
  };
};

/**
 * `prof.painel`: painel atual da sessão do profissional (recarregar a página, depois da NF).
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {ReturnType<typeof painelDaSessao>}
 * @throws {ErroPortal} PROIBIDO para sessão da gestão.
 */
const acaoPainelProfissional = (_dados, contexto) => {
  const { sessao, config, indice } = contexto;
  if (sessao.tipo !== 'prof') throw new ErroPortal(CODIGOS_ERRO.PROIBIDO, 'painel só para profissional');
  const pessoa = buscarPessoa(indice, sessao.cpf);
  const registros = pessoa.registros.filter((r) => sessao.areas.includes(r.area));
  return painelDaSessao(config, sessao.cpf, registros, contexto.instante);
};

/**
 * `auth.quem`: responde "Quem está acessando?".
 * O login do profissional entra no log só aqui, já com "Quem": no da área informada ou, com área
 * vazia (quem tem mais de uma), no de todas as áreas da sessão.
 * @param {Record<string, unknown>} dados `{area, quem}`; `area` '' = todas.
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {SessaoPublica}
 * @throws {ErroPortal} REQUISICAO_INVALIDA.
 */
const acaoQuemAcessa = (dados, contexto) => {
  const { sessao, config } = contexto;
  const area = typeof dados.area === 'string' ? dados.area : '';
  const quem = typeof dados.quem === 'string' ? dados.quem : '';
  if ((area !== '' && !sessao.areas.includes(area)) || !OPCOES_QUEM.includes(quem)) {
    throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'área ou "quem" fora das opções');
  }
  const ativa = {
    ...sessao, etapa: ETAPAS_SESSAO.ATIVA, area, quem,
  };
  gravarSessao(contexto.token, ativa);
  registrarLoginAreas(config, area === '' ? sessao.areas : [area], {
    quem, resultado: RESULTADOS_LOGIN.SUCESSO_AREA, nome: sessao.nome, cpf: sessao.cpf, cid: contexto.cid, instante: contexto.instante,
  });
  return sessaoPublica(ativa);
};

/**
 * `gestao.login`: login da gestão (aba "Gestão").
 * @param {Record<string, unknown>} dados `{campo1, campo2}`.
 * @param {ContextoAcao} contexto
 * @returns {{sessao: string} & SessaoPublica}
 * @throws {ErroPortal}
 */
const acaoLoginGestao = (dados, contexto) => {
  const config = obterConfig();
  const indice = obterIndiceCadastro(config);
  const credencial = lerCredencial(dados);
  const pessoa = buscarPessoa(indice, credencial.cpf);
  const base = {
    tipo: 'Login', cpf: credencial.cpf, cid: contexto.cid, instante: contexto.instante,
  };
  if (!pessoa || !pessoa.gestao) {
    registrarLogGestao(config, {
      ...base, gestor: '', area: '', status: RESULTADOS_LOGIN.FALHA,
    });
    throw new ErroPortal(CODIGOS_ERRO.CREDENCIAL_INVALIDA, 'cpf fora da Gestão');
  }
  const { gestao } = pessoa;
  const decisao = contarTentativa(config, pessoa.cpf, credencialConfere(gestao, credencial), contexto.instante);
  const ok = decisao.resultado === RESULTADOS_TENTATIVA.SUCESSO;
  registrarLogGestao(config, {
    ...base, gestor: gestao.nome, area: areasParaLog(gestao), status: ok ? RESULTADOS_LOGIN.SUCESSO_GESTAO : resultadoParaLog(decisao),
  });
  if (!ok) throw erroDaTentativa(decisao);

  const { token, sessao } = criarSessao({
    tipo: 'gestao',
    cpf: pessoa.cpf,
    nome: gestao.nome,
    areas: gestao.areas,
    admin: gestao.admin,
    etapa: ETAPAS_SESSAO.ATIVA,
    area: '',
    quem: '',
  }, contexto.instante);
  return {
    sessao: token, ...sessaoPublica(sessao), areasConfig: config.areas, agora: contexto.instante, teste: config.teste.ativo,
  };
};

/**
 * `auth.sessao`: estado da sessão atual (ao recarregar a página).
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {SessaoPublica}
 */
const acaoSessaoAtual = (_dados, contexto) => sessaoPublica(contexto.sessao);

/**
 * `auth.logout`: apaga a sessão (aceita token já expirado).
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAcao} contexto
 * @returns {{saiu: true}}
 */
const acaoLogout = (_dados, contexto) => {
  encerrarSessao(contexto.token);
  return { saiu: true };
};

/* ───────────────────────── Desbloqueio (Admin) ───────────────────────── */

/**
 * `gestao.bloqueados`: CPFs bloqueados, com nome e áreas do cadastro.
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {{bloqueados: Array<{cpf: string, nome: string, areas: string[], bloqueadoEm: string}>}}
 */
const acaoListarBloqueados = (_dados, contexto) => ({
  bloqueados: listarBloqueados(contexto.config).map((r) => {
    const pessoa = buscarPessoa(contexto.indice, r.cpf);
    const areas = pessoa ? pessoa.registros.map((reg) => reg.area) : [];
    if (pessoa && pessoa.gestao) areas.push(ABA_GESTAO);
    return {
      cpf: r.cpf, nome: pessoa ? nomeDaPessoa(pessoa) : '', areas, bloqueadoEm: formatarInstante(r.bloqueadoEm),
    };
  }),
});

/**
 * `gestao.desbloquear`: desbloqueia um CPF e registra no Log_Gestão.
 * @param {Record<string, unknown>} dados `{cpf}`.
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {{desbloqueado: boolean}} `false` se já não estava bloqueado.
 * @throws {ErroPortal} REQUISICAO_INVALIDA.
 */
const acaoDesbloquear = (dados, contexto) => {
  const cpf = typeof dados.cpf === 'string' && /^\d{11}$/.test(dados.cpf) ? dados.cpf : '';
  if (cpf === '') throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'cpf inválido no desbloqueio');
  const { sessao, config } = contexto;
  const desbloqueado = desbloquearCpf(config, cpf, sessao.nome, contexto.instante);
  if (desbloqueado) {
    registrarLogGestao(config, {
      tipo: 'Desbloqueio', gestor: sessao.nome, area: '', status: 'Sucesso', cpf, cid: contexto.cid, instante: contexto.instante,
    });
  }
  return { desbloqueado };
};
