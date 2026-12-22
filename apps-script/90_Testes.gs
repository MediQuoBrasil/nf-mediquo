/**
 * @file Testes executados no próprio Apps Script.
 *
 * Como rodar: no editor, selecione `testarTudo` no menu de funções e clique em Executar.
 * O Registro de execução mostra cada falha e o resumo. Se algo falhar, a execução
 * termina com erro (fica vermelha em "Execuções").
 * Os testes não tocam nas planilhas reais. O de bloqueio cria uma planilha temporária
 * ("Portal NF · teste (apagar)") e a manda para a lixeira no fim; cache só com chaves próprias.
 */

/**
 * @typedef {Object} ResultadoCaso
 * @property {string} suite
 * @property {string} caso
 * @property {boolean} ok
 * @property {string} [erro]
 */

/**
 * @param {unknown} obtido
 * @param {unknown} esperado
 * @param {string} rotulo
 * @returns {void}
 * @throws {Error} Quando diferentes.
 */
const afirmarIgual = (obtido, esperado, rotulo) => {
  if (obtido !== esperado) {
    throw new Error(`${rotulo}: esperado "${esperado}", obtido "${obtido}"`);
  }
};

/**
 * @param {() => unknown} executar
 * @param {(erro: unknown) => boolean} conferir
 * @param {string} rotulo
 * @returns {void}
 * @throws {Error} Quando não lança ou lança outro erro.
 */
const afirmarLanca = (executar, conferir, rotulo) => {
  try {
    executar();
  } catch (erro) {
    if (conferir(erro)) return;
    throw new Error(`${rotulo}: lançou outro erro (${erro && erro.message})`);
  }
  throw new Error(`${rotulo}: deveria ter lançado erro`);
};

/**
 * Executa os casos de uma suíte, sem parar na primeira falha.
 * @param {string} suite
 * @param {Array<[string, () => void]>} casos
 * @returns {ResultadoCaso[]}
 */
const rodarSuite = (suite, casos) => casos.map(([caso, executar]) => {
  try {
    executar();
    return { suite, caso, ok: true };
  } catch (erro) {
    return {
      suite, caso, ok: false, erro: erro && erro.message ? erro.message : String(erro),
    };
  }
});

/* ───────────────────────── Cronograma (spec §7.2) ───────────────────────── */

/** Parâmetros como virão da aba `Parametros` (texto). */
const PARAMS_TESTE_21_20 = Object.freeze({
  'cronograma.modelo': 'vigencia_21_20',
  'cronograma.prazo_relatorio_dias': '3',
  'cronograma.prazo_nf_dias': '6',
  'cronograma.prazo_nf_hora': '18:00',
  'cronograma.email_no_prazo_minutos': '1',
  'cronograma.janela_atraso_hora': '23:50',
  'cronograma.email_atrasados_hora': '23:59',
  'cronograma.pagamento_dia': '10',
});

/**
 * Instante no relógio de São Paulo (UTC−3, sem horário de verão desde 2019).
 * Calculado sem `Intl`, para conferir a conversão do cronograma de forma independente.
 * @returns {number}
 */
const instanteSp = (ano, mes, dia, h = 0, min = 0, s = 0, ms = 0) => (
  Date.UTC(ano, mes - 1, dia, h + 3, min, s, ms)
);

/**
 * @param {unknown} erro
 * @returns {boolean}
 */
const ehConfigError = (erro) => erro instanceof ConfigError;

/**
 * @returns {ResultadoCaso[]}
 */
const testesCronograma = () => {
  const cfg = normalizarConfigCronograma(PARAMS_TESTE_21_20);
  const cfgFechado = normalizarConfigCronograma({
    ...PARAMS_TESTE_21_20, 'cronograma.modelo': 'mes_fechado', 'cronograma.pagamento_dia': '15',
  });
  const okEm = instanteSp(2026, 12, 22, 10);
  const fmt = formatarInstante;

  return rodarSuite('Cronograma', [
    ['Dezembro, dentro do prazo (26/12/2026 18:00:30)', () => {
      const instante = instanteSp(2026, 12, 26, 18, 0, 30);
      const c = calcularCiclo(cfg, instante);
      afirmarIgual(c.chave, '2026-12', 'chave');
      afirmarIgual(c.mesReferencia.nome, 'Dezembro', 'mês');
      afirmarIgual(c.vigenciaInicio, '2026-11-21', 'início');
      afirmarIgual(c.vigenciaFim, '2026-12-20', 'fim');
      afirmarIgual(fmt(c.prazoRelatorio), '23/12/2026 23:59', 'prazo relatório');
      afirmarIgual(fmt(c.prazoNf), '26/12/2026 18:00', 'prazo NF');
      afirmarIgual(fmt(c.emailNoPrazo), '26/12/2026 18:01', 'e-mail no prazo');
      afirmarIgual(fmt(c.fimJanelaAtraso), '31/12/2026 23:50', 'janela');
      afirmarIgual(fmt(c.emailAtrasados), '31/12/2026 23:59', 'e-mail atrasados');
      afirmarIgual(c.pagamento, '2027-01-10', 'pagamento');
      afirmarIgual(estadoDoCiclo(c, instante, okEm), 'ABERTO', 'estado');
    }],
    ['18:01:00 no dia do prazo → ATRASO', () => {
      const instante = instanteSp(2026, 12, 26, 18, 1, 0);
      const c = calcularCiclo(cfg, instante);
      afirmarIgual(c.chave, '2026-12', 'chave');
      afirmarIgual(estadoDoCiclo(c, instante, okEm), 'ATRASO', 'estado 18:01');
      afirmarIgual(estadoDoCiclo(c, instante - 1, okEm), 'ABERTO', 'estado 18:00:59,999');
    }],
    ['Virada de ano (22/01/2027)', () => {
      const c = calcularCiclo(cfg, instanteSp(2027, 1, 22, 9));
      afirmarIgual(c.chave, '2027-01', 'chave');
      afirmarIgual(c.vigenciaInicio, '2026-12-21', 'início');
      afirmarIgual(c.vigenciaFim, '2027-01-20', 'fim');
      afirmarIgual(fmt(c.prazoNf), '26/01/2027 18:00', 'prazo NF');
      afirmarIgual(fmt(c.fimJanelaAtraso), '31/01/2027 23:50', 'janela');
      afirmarIgual(c.pagamento, '2027-02-10', 'pagamento');
    }],
    ['Mês de 30 dias (Nov/2026)', () => {
      const c = calcularCicloDoMes(cfg, 2026, 11);
      afirmarIgual(c.vigenciaInicio, '2026-10-21', 'início');
      afirmarIgual(c.vigenciaFim, '2026-11-20', 'fim');
      afirmarIgual(fmt(c.fimJanelaAtraso), '30/11/2026 23:50', 'janela');
    }],
    ['Fevereiro bissexto (Fev/2028)', () => {
      const c = calcularCicloDoMes(cfg, 2028, 2);
      afirmarIgual(c.vigenciaInicio, '2028-01-21', 'início');
      afirmarIgual(fmt(c.fimJanelaAtraso), '29/02/2028 23:50', 'janela');
    }],
    ['Fevereiro comum (Fev/2027)', () => {
      afirmarIgual(fmt(calcularCicloDoMes(cfg, 2027, 2).fimJanelaAtraso), '28/02/2027 23:50', 'janela');
    }],
    ['Mês fechado (01/03/2028)', () => {
      const c = calcularCiclo(cfgFechado, instanteSp(2028, 3, 1));
      afirmarIgual(c.chave, '2028-02', 'chave');
      afirmarIgual(c.vigenciaInicio, '2028-02-01', 'início');
      afirmarIgual(c.vigenciaFim, '2028-02-29', 'fim');
      afirmarIgual(c.pagamento, '2028-03-15', 'pagamento');
    }],
    ['Fechado sem OK (05/01/2027)', () => {
      const instante = instanteSp(2027, 1, 5, 10);
      const c = calcularCiclo(cfg, instante);
      afirmarIgual(c.chave, '2026-12', 'chave');
      afirmarIgual(estadoDoCiclo(c, instante, null), 'FECHADO', 'estado');
    }],
    ['Ciclo operacional troca à meia-noite após a vigência', () => {
      afirmarIgual(calcularCiclo(cfg, instanteSp(2026, 12, 20, 23, 59, 59, 999)).chave, '2026-11', '20/12 23:59:59');
      afirmarIgual(calcularCiclo(cfg, instanteSp(2026, 12, 21)).chave, '2026-12', '21/12 00:00');
    }],
    ['Sem OK → AGUARDANDO_RELATORIO', () => {
      const c = calcularCicloDoMes(cfg, 2026, 12);
      afirmarIgual(estadoDoCiclo(c, instanteSp(2026, 12, 21), null), 'AGUARDANDO_RELATORIO', 'estado');
    }],
    ['Janela inclusiva no minuto (23:50:59,999 ainda é atraso)', () => {
      const c = calcularCicloDoMes(cfg, 2026, 12);
      afirmarIgual(estadoDoCiclo(c, instanteSp(2026, 12, 31, 23, 50, 59, 999), okEm), 'ATRASO', '23:50:59');
      afirmarIgual(estadoDoCiclo(c, instanteSp(2026, 12, 31, 23, 51), okEm), 'FECHADO', '23:51');
    }],
    ['Config inválida nunca vira padrão', () => {
      [
        { 'cronograma.modelo': 'quinzenal' },
        { 'cronograma.prazo_nf_dias': undefined },
        { 'cronograma.prazo_nf_hora': '18h' },
        { 'cronograma.janela_atraso_hora': '24:00' },
        { 'cronograma.email_no_prazo_minutos': '0' },
        { 'cronograma.pagamento_dia': '31' },
      ].forEach((troca) => {
        afirmarLanca(
          () => normalizarConfigCronograma({ ...PARAMS_TESTE_21_20, ...troca }),
          ehConfigError,
          JSON.stringify(troca),
        );
      });
    }],
    ['Marcos fora de ordem → ConfigError', () => {
      const relatorioDepoisDaNf = normalizarConfigCronograma({
        ...PARAMS_TESTE_21_20, 'cronograma.prazo_relatorio_dias': '7',
      });
      afirmarLanca(() => calcularCicloDoMes(relatorioDepoisDaNf, 2026, 12), ehConfigError, 'relatório após NF');
    }],
  ]);
};

/* ───────────────────────── HTTP ───────────────────────── */

/**
 * Simula o evento do Web App.
 * @param {unknown} corpo Objeto (vira JSON) ou string crua.
 * @returns {{postData: {contents: string}}}
 */
const eventoPost = (corpo) => ({
  postData: { contents: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) },
});

/**
 * @returns {ResultadoCaso[]}
 */
const testesHttp = () => {
  const cid = Utilities.getUuid().toLowerCase();
  return rodarSuite('HTTP', [
    ['sistema.ping responde com hora de São Paulo', () => {
      const r = tratarRequisicao(eventoPost({ acao: 'sistema.ping', dados: {}, cid }));
      afirmarIgual(r.ok, true, 'ok');
      afirmarIgual(r.dados.fuso, 'America/Sao_Paulo', 'fuso');
      afirmarIgual(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(r.dados.horaServidor), true, 'formato da hora');
    }],
    ['doPost devolve JSON', () => {
      const saida = doPost(eventoPost({ acao: 'sistema.ping', cid }));
      afirmarIgual(JSON.parse(saida.getContent()).codigo, 'OK', 'codigo');
    }],
    ['doGet devolve o ping', () => {
      afirmarIgual(JSON.parse(doGet().getContent()).dados.pong, true, 'pong');
    }],
    ['Ação não registrada → ACAO_DESCONHECIDA', () => {
      afirmarIgual(tratarRequisicao(eventoPost({ acao: 'sistema.inexistente', cid })).codigo, 'ACAO_DESCONHECIDA', 'codigo');
    }],
    ['Requisições malformadas → REQUISICAO_INVALIDA com mensagem genérica', () => {
      [
        {},
        { postData: { contents: 'não-json' } },
        eventoPost({ acao: 'sistema.ping', cid: 'x' }),
        eventoPost({ acao: 'constructor', cid }),
        eventoPost({ acao: 'sistema.ping', cid, dados: [1] }),
      ].forEach((evento, i) => {
        const r = tratarRequisicao(evento);
        afirmarIgual(r.codigo, 'REQUISICAO_INVALIDA', `caso ${i}`);
        afirmarIgual(r.mensagem, 'Requisição inválida.', `mensagem ${i}`);
      });
    }],
  ]);
};

/* ───────────────────────── Cache e Lock ───────────────────────── */

/**
 * @returns {ResultadoCaso[]}
 */
const testesInfra = () => rodarSuite('Cache e Lock', [
  ['Limite por janela conta e barra', () => {
    const chave = `lim:teste-${Utilities.getUuid()}`;
    afirmarIgual([1, 2, 3].map(() => consumirLimite(chave, 2, 60)).join(','), 'true,true,false', 'limite');
    cacheRemover([chave]);
  }],
  ['Cache grava, lê e remove JSON', () => {
    const chave = `teste:${Utilities.getUuid()}`;
    afirmarIgual(cacheGravarJson(chave, { a: 1 }, 60), true, 'gravou');
    afirmarIgual(cacheLerJson(chave).a, 1, 'leu');
    cacheRemover([chave]);
    afirmarIgual(cacheLerJson(chave), null, 'removeu');
  }],
  ['Lock executa e devolve o resultado', () => {
    afirmarIgual(comLockDoScript('teste', () => 42, 5000), 42, 'resultado');
  }],
]);

/* ───────────────────────── Cadastro e credencial (spec §4.1, §5) ───────────────────────── */

/** CPFs e nomes fictícios (dígitos verificadores irrelevantes aqui). */
const CPF_TESTE = Object.freeze({
  CLINICA: '11122233344',
  PSICO: '01234567890',
  PSIQ: '55566677788',
  GESTORA: '99988877766',
  REPETIDO: '44455566677',
});

/**
 * Linha A–J do cadastro.
 * @returns {Array<unknown>}
 */
const linhaCad = (nome, cpf, nasc, codigo, areas = '') => [
  nome, '', 'Profissional', 31999990000, 'Contabilidade nunca emite as Nfs', 'Profissional', cpf, nasc, codigo, areas,
];

/**
 * Abas fictícias como chegam do `lerIndiceCadastro` (datas do Sheets já em dd/mm/aaaa).
 * @returns {AbaCadastro[]}
 */
const abasCadastroTeste = () => [
  {
    nome: 'Clínica geral',
    linhas: [
      linhaCad('Ana Teste  ', '111.222.333-44', '01/02/1990', '083'),
      linhaCad('', '', '', '555'),
      linhaCad('Sem Data', '222.333.444-55', '', '001'),
      linhaCad('Rep Um', '444.555.666-77', '01/01/1980', '001'),
      linhaCad('Rep Dois', '444.555.666-77', '02/02/1980', '002'),
    ],
  },
  { nome: 'Psicologia', linhas: [linhaCad('Bia Teste', '012.345.678-90', '15/06/1985', '')] },
  { nome: 'Psiquiatria', linhas: [linhaCad('Caio Teste', '555.666.777-88', '31/12/1970', 42)] },
  {
    nome: ABA_GESTAO,
    linhas: [
      linhaCad('Admin', '', '', '', 'Admin'),
      linhaCad('Gestora Teste', '999.888.777-66', '20/03/1975', 7, 'Clínica geral; Psicologia; Inexistente'),
    ],
  },
];

/** @type {string[]} */
const AREAS_TESTE = Object.freeze(['Clínica geral', 'Psicologia', 'Psiquiatria']);

/**
 * @returns {ResultadoCaso[]}
 */
const testesCadastro = () => {
  const indice = indexarCadastro(abasCadastroTeste(), [...AREAS_TESTE]);
  const avisos = indice.avisos.map((a) => `${a.codigo}@${a.aba}:${a.linha}`).sort().join(',');
  const cred = (campo1, campo2) => lerCredencial({ campo1, campo2 });
  const confere = (cpf, campo1, campo2) => buscarPessoa(indice, cpf).registros.some((r) => credencialConfere(r, cred(campo1, campo2)));

  return rodarSuite('Cadastro e credencial', [
    ['Normalização: CPF, nascimento e código', () => {
      afirmarIgual(normalizarCpf('012.345.678-90'), '01234567890', 'CPF com máscara');
      afirmarIgual(normalizarCpf(1234567890), '01234567890', 'CPF numérico');
      afirmarIgual(normalizarCpf('123'), '', 'CPF curto');
      afirmarIgual(normalizarNascimento('01/02/1990'), '01021990', 'data');
      afirmarIgual(normalizarNascimento('31/02/1990'), '', 'data inexistente');
      afirmarIgual(normalizarCodigo(42), '042', 'código numérico');
      afirmarIgual(normalizarCodigo('083'), '083', 'código texto');
      afirmarIgual(normalizarCodigo(''), '', 'sem código');
    }],
    ['Índice: trim, linhas ignoradas e avisos', () => {
      afirmarIgual(buscarPessoa(indice, CPF_TESTE.CLINICA).registros[0].nome, 'Ana Teste', 'nome com trim');
      afirmarIgual(buscarPessoa(indice, CPF_TESTE.REPETIDO), null, 'CPF repetido na aba fica de fora');
      afirmarIgual(avisos, [
        'AREA_DESCONHECIDA@Gestão:3', 'CPF_REPETIDO@Clínica geral:5', 'CPF_REPETIDO@Clínica geral:6',
        'SEM_CPF_OU_DATA@Clínica geral:4', 'SEM_CPF_OU_DATA@Gestão:2',
      ].join(','), 'avisos');
    }],
    ['Padrão 1: data em texto + código em texto', () => {
      afirmarIgual(confere(CPF_TESTE.CLINICA, '11122233344083', '01021990083'), true, 'entra');
      afirmarIgual(confere(CPF_TESTE.CLINICA, '11122233344', '01021990'), false, 'sem código não entra');
      afirmarIgual(confere(CPF_TESTE.CLINICA, '11122233344083', '01021990'), false, 'código só no campo 1');
    }],
    ['Padrão 2: data do Sheets, sem código, CPF com zero à esquerda', () => {
      afirmarIgual(confere(CPF_TESTE.PSICO, '01234567890', '15061985'), true, 'entra');
      afirmarIgual(confere(CPF_TESTE.PSICO, '01234567890', '15061986'), false, 'data errada');
    }],
    ['Padrão 3: código numérico ganha zero à esquerda', () => {
      afirmarIgual(confere(CPF_TESTE.PSIQ, '55566677788042', '31121970042'), true, 'entra com 042');
      afirmarIgual(confere(CPF_TESTE.PSIQ, '5556667778842', '3112197042'), false, 'sem o zero não entra');
    }],
    ['Gestão: áreas da coluna J; Admin sem CPF ignorado', () => {
      const { gestao } = buscarPessoa(indice, CPF_TESTE.GESTORA);
      afirmarIgual(gestao.areas.join('|'), 'Clínica geral|Psicologia', 'áreas');
      afirmarIgual(gestao.admin, false, 'não é admin');
      afirmarIgual(credencialConfere(gestao, cred('99988877766007', '20031975007')), true, 'credencial');
      const admin = lerAreasGestao('Admin', [...AREAS_TESTE]);
      afirmarIgual(admin.admin && admin.areas.length === 3, true, 'Admin = todas');
    }],
    ['Formato de credencial inválido → CREDENCIAL_INVALIDA', () => {
      [['123', '01021990'], ['11122233344', '0102'], ['1112223334a', '01021990']].forEach(([c1, c2]) => {
        afirmarLanca(() => cred(c1, c2), (e) => e.codigo === 'CREDENCIAL_INVALIDA', `${c1}/${c2}`);
      });
    }],
  ]);
};

/* ───────────────────────── Bloqueio (regras) ───────────────────────── */

/**
 * @returns {ResultadoCaso[]}
 */
const testesRegrasBloqueio = () => rodarSuite('Bloqueio (regras)', [
  ['3 falhas seguidas bloqueiam; correta não entra depois', () => {
    let r = registroBloqueioVazio(CPF_TESTE.PSICO);
    const resultados = [1, 2, 3].map((t) => {
      const d = decidirTentativa(r, false, t);
      r = d.registro;
      return d.resultado;
    });
    afirmarIgual(resultados.join(','), 'FALHA,FALHA,BLOQUEOU', 'sequência');
    afirmarIgual(decidirTentativa(r, true, 4).resultado, 'BLOQUEADO', 'credencial correta bloqueada');
  }],
  ['Sucesso zera o contador', () => {
    const duas = aplicarFalhaLogin(aplicarFalhaLogin(registroBloqueioVazio('x'), 1), 2);
    const d = decidirTentativa(duas, true, 3);
    afirmarIgual(d.resultado, 'SUCESSO', 'entra');
    afirmarIgual(d.registro.tentativas, 0, 'zerou');
    afirmarIgual(d.gravar, true, 'grava a mudança');
    afirmarIgual(decidirTentativa(registroBloqueioVazio('x'), true, 1).gravar, false, 'sem falhas não grava');
  }],
  ['Desbloqueio libera e recomeça a contagem', () => {
    let r = registroBloqueioVazio('x');
    [1, 2, 3].forEach((t) => { r = aplicarFalhaLogin(r, t); });
    r = aplicarDesbloqueio(r, 10, 'Admin');
    afirmarIgual(estaBloqueado(r), false, 'liberado');
    afirmarIgual(decidirTentativa(r, false, 11).resultado, 'FALHA', '1ª falha após desbloqueio');
  }],
]);

/* ───────────────────────── Configuração ───────────────────────── */

/**
 * Configuração bruta válida (como vem das abas).
 * @returns {ConfigBruta}
 */
const configBrutaTeste = () => {
  const ids = {
    [CHAVES_CONFIG.estadoId]: 'ESTADO_aaaaaaaaaaaaaaaaaaaa',
    [CHAVES_CONFIG.logsId]: 'LOGS_aaaaaaaaaaaaaaaaaaaaaa',
    [CHAVES_CONFIG.raizId]: 'RAIZ_aaaaaaaaaaaaaaaaaaaaaa',
  };
  return {
    parametros: [...parametrosPadrao('alerta@exemplo.com'), ...parametrosDeArea([...AREAS_TESTE])]
      .map(([chave, valor]) => [chave, ids[chave] || valor]),
    templatesEmail: [['no_prazo', 'NFs {area} · {mes}', 'Pendentes:\n{pendentes}'], ['atrasados', 'Atraso {area}', '{pendentes}']],
    siglas: [['vl'], ['ME']],
    particulas: [['de'], ['DA']],
    dePara: [['Psicologia', 'Clara', 'Ana Clara Minghin De Mendonça Corrêa']],
  };
};

/**
 * Troca o valor de uma chave da configuração bruta.
 * @param {ConfigBruta} bruta
 * @param {string} chave
 * @param {string} valor
 * @returns {ConfigBruta}
 */
const trocarParametro = (bruta, chave, valor) => ({
  ...bruta,
  parametros: bruta.parametros.map(([c, v]) => [c, c === chave ? valor : v]),
});

/**
 * @returns {ResultadoCaso[]}
 */
const testesConfig = () => {
  const areas = [...AREAS_TESTE];
  const invalida = (bruta, rotulo) => afirmarLanca(() => validarConfig(bruta, areas), ehConfigError, rotulo);
  return rodarSuite('Configuração', [
    ['Configuração da instalação é válida', () => {
      const c = validarConfig(configBrutaTeste(), areas);
      afirmarIgual(c.areas['Clínica geral'].modeloRelatorio, 'pega_plantao', 'Clínica geral');
      afirmarIgual(c.areas.Psicologia.ajusteManual, false, 'ajuste v1');
      afirmarIgual(c.fila.criticoHorarios.length, 2, 'horários críticos');
      afirmarIgual(c.siglas.join(','), 'VL,ME', 'siglas normalizadas');
      afirmarIgual(c.email.alerta[0], 'alerta@exemplo.com', 'alerta');
    }],
    ['Valores inválidos → ConfigError (nunca padrão silencioso)', () => {
      [
        [CHAVES_CONFIG.filaInicioDiario, '8h'],
        [CHAVES_CONFIG.filaCriticoHorarios, '12:00;25:00'],
        [CHAVES_CONFIG.filaPorMinuto, '3'],
        [CHAVES_CONFIG.azServico, 'abc'],
        [CHAVES_CONFIG.emailAlerta, 'sem-arroba'],
        [CHAVES_CONFIG.raizId, ''],
        [CHAVES_CONFIG.pastaCicloTemplate, '{Mes}: {inicio}'],
        [CHAVES_CONFIG.pastaCicloTemplate, '{Mes} {ano} {inicio} {fim}'],
        ['modelo_relatorio.Psicologia', 'v9'],
        ['ajuste_manual.Psiquiatria', 'talvez'],
        [CHAVES_CRONOGRAMA.prazoNfHora, '18h'],
      ].forEach(([chave, valor]) => invalida(trocarParametro(configBrutaTeste(), chave, valor), `${chave}=${valor}`));
    }],
    ['Área do cadastro sem modelo → ConfigError', () => {
      afirmarLanca(() => validarConfig(configBrutaTeste(), [...areas, 'Nutrição']), ehConfigError, 'Nutrição');
    }],
    ['Chave repetida, template e de-para inválidos → ConfigError', () => {
      const base = configBrutaTeste();
      invalida({ ...base, parametros: [...base.parametros, [CHAVES_CONFIG.filaPorMinuto, '1']] }, 'repetida');
      invalida({ ...base, templatesEmail: [['x', 'Oi {nome}', 'corpo']] }, 'placeholder desconhecido');
      invalida({ ...base, templatesEmail: [['x', 'Oi {area', 'corpo']] }, 'chave sem par');
      invalida({ ...base, dePara: [['Odontologia', 'A', 'B']] }, 'de-para área desconhecida');
      invalida({ ...base, dePara: [['Psicologia', 'Clara', 'X'], ['Psicologia', 'CLARA ', 'Y']] }, 'de-para repetido');
    }],
    ['ConfigError vira CONFIG_INVALIDA com mensagem genérica', () => {
      const r = respostaDeErro(new ConfigError('teste'), { cid: 'teste', acao: 'teste' });
      afirmarIgual(r.codigo, 'CONFIG_INVALIDA', 'código');
      afirmarIgual(r.mensagem, 'Sistema temporariamente indisponível.', 'mensagem');
    }],
  ]);
};

/* ───────────────────────── Sessão ───────────────────────── */

/**
 * @returns {ResultadoCaso[]}
 */
const testesSessao = () => {
  const indice = indexarCadastro(abasCadastroTeste(), [...AREAS_TESTE]);
  const t0 = Date.now();
  const base = {
    tipo: 'prof', cpf: CPF_TESTE.PSICO, nome: 'Bia Teste', areas: ['Psicologia'], admin: false, etapa: 'quem', area: '', quem: '',
  };
  const ehSessaoInvalida = (e) => e.codigo === 'SESSAO_INVALIDA';
  const tokens = [];
  const casos = rodarSuite('Sessão', [
    ['Cria, lê e encerra', () => {
      const { token } = criarSessao(base, t0);
      tokens.push(token);
      afirmarIgual(SESSAO.PADRAO_TOKEN.test(token), true, 'token 64 hex');
      afirmarIgual(lerSessao(token, t0 + 1000).nome, 'Bia Teste', 'lida');
      encerrarSessao(token);
      afirmarLanca(() => lerSessao(token, t0 + 2000), ehSessaoInvalida, 'após logout');
    }],
    ['Expira em 8 h mesmo com uso', () => {
      const { token } = criarSessao(base, t0);
      tokens.push(token);
      afirmarLanca(() => lerSessao(token, t0 + SESSAO.ABSOLUTA_MS + 1), ehSessaoInvalida, '8 h');
    }],
    ['Token ausente ou mal formado', () => {
      afirmarLanca(() => lerSessao('', t0), ehSessaoInvalida, 'vazio');
      afirmarLanca(() => lerSessao('a'.repeat(64), t0), ehSessaoInvalida, 'inexistente');
    }],
    ['Sessão pública não expõe CPF', () => {
      afirmarIgual('cpf' in sessaoPublica({ ...base, iat: 0, renovadaEm: 0 }), false, 'sem cpf');
    }],
    ['Reconfere cadastro e exigências (IDOR)', () => {
      const prof = { ...base, iat: t0, renovadaEm: t0 };
      afirmarIgual(reconferirSessao(prof, indice).areas.join(), 'Psicologia', 'na área');
      afirmarLanca(() => reconferirSessao({ ...prof, areas: ['Psiquiatria'] }, indice), ehSessaoInvalida, 'fora da área');
      afirmarIgual(sessaoAtende(prof, 'prof-quem'), true, 'etapa quem');
      afirmarIgual(sessaoAtende(prof, 'prof'), false, 'ainda sem "quem"');
      afirmarIgual(sessaoAtende(prof, 'admin'), false, 'prof não é admin');
      const gestora = reconferirSessao({
        ...prof, tipo: 'gestao', cpf: CPF_TESTE.GESTORA, admin: true,
      }, indice);
      afirmarIgual(gestora.admin, false, 'admin vem do cadastro, não da sessão');
      afirmarIgual(sessaoAtende(gestora, 'admin'), false, 'gestora sem Admin');
      afirmarIgual(sessaoAtende(gestora, 'gestao'), true, 'gestão');
    }],
    ['HTTP: ação com sessão exige token válido', () => {
      const cid = Utilities.getUuid().toLowerCase();
      afirmarIgual(tratarRequisicao(eventoPost({ acao: 'auth.sessao', cid })).codigo, 'SESSAO_INVALIDA', 'sem token');
      afirmarIgual(tratarRequisicao(eventoPost({ acao: 'auth.sessao', cid, sessao: 'xyz' })).codigo, 'REQUISICAO_INVALIDA', 'token mal formado');
      afirmarIgual(tratarRequisicao(eventoPost({ acao: 'auth.logout', cid, sessao: 'f'.repeat(64) })).ok, true, 'logout sempre ok');
    }],
  ]);
  tokens.forEach(encerrarSessao);
  return casos;
};

/* ───────────────────────── Bloqueio (planilha temporária) ───────────────────────── */

/**
 * Ciclo completo em planilha temporária: 3 falhas → bloqueio → desbloqueio → login.
 * @returns {ResultadoCaso[]}
 */
const testesBloqueioPlanilha = () => {
  const temporaria = SpreadsheetApp.create('Portal NF · teste (apagar)');
  temporaria.getSheets()[0].setName(ABA_BLOQUEIOS);
  prepararEstado(temporaria);
  const config = /** @type {ConfigPortal} */ ({ planilhas: { estadoId: temporaria.getId() } });
  const cpf = CPF_TESTE.PSICO;
  try {
    return rodarSuite('Bloqueio (planilha)', [
      ['3 falhas bloqueiam; Admin desbloqueia; login volta', () => {
        const r = [1, 2, 3].map((t) => contarTentativa(config, cpf, false, t * 1000).resultado);
        afirmarIgual(r.join(','), 'FALHA,FALHA,BLOQUEOU', 'falhas');
        afirmarIgual(contarTentativa(config, cpf, true, 4000).resultado, 'BLOQUEADO', 'bloqueado');
        afirmarIgual(listarBloqueados(config).map((b) => b.cpf).join(), cpf, 'listado (zero à esquerda preservado)');
        afirmarIgual(desbloquearCpf(config, cpf, 'Admin Teste', 5000), true, 'desbloqueou');
        afirmarIgual(desbloquearCpf(config, cpf, 'Admin Teste', 5001), false, 'já desbloqueado');
        afirmarIgual(contarTentativa(config, cpf, true, 6000).resultado, 'SUCESSO', 'entra');
        afirmarIgual(abrirAbaBloqueios(config).getLastRow(), 2, 'uma linha por CPF');
      }],
    ]);
  } finally {
    DriveApp.getFileById(temporaria.getId()).setTrashed(true);
  }
};

/* ───────────────────────── Incrementos 2–8 (puras) ───────────────────────── */

/**
 * Criptografia do pacote: vetores oficiais (FIPS 180-2, RFC 4231, RFC 7914 §11, NIST GCM caso 2).
 * @returns {ResultadoCaso[]}
 */
const testesCripto = () => rodarSuite('Criptografia do pacote', [
  ['SHA-256("abc")', () => afirmarIgual(
    bytesParaHex(sha256Bytes(utf8Bytes('abc'))),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    'sha256',
  )],
  ['HMAC RFC 4231 caso 2', () => afirmarIgual(
    bytesParaHex(hmacSha256(utf8Bytes('Jefe'), utf8Bytes('what do ya want for nothing?'))),
    '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    'hmac',
  )],
  ['PBKDF2 c=1 e c=2', () => {
    afirmarIgual(
      bytesParaHex(pbkdf2Sha256(utf8Bytes('password'), utf8Bytes('salt'), 1)),
      '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b',
      'c=1',
    );
    afirmarIgual(
      bytesParaHex(pbkdf2Sha256(utf8Bytes('password'), utf8Bytes('salt'), 2)),
      'ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43',
      'c=2',
    );
  }],
  ['AES-128-GCM NIST caso 2', () => afirmarIgual(
    bytesParaHex(cifrarAesGcm(new Uint8Array(16), new Uint8Array(12), new Uint8Array(16))),
    '0388dace60b6a392f328c2b971b2fe78ab6e47d42cec13bdf53a67b21257bddf',
    'gcm',
  )],
  ['PBKDF2 10.000 iterações em tempo aceitável', () => {
    const inicio = Date.now();
    pbkdf2Sha256(utf8Bytes('12345678901|01021990|'), utf8Bytes('sal|prof'), CRIPTO.ITERACOES_PBKDF2);
    const ms = Date.now() - inicio;
    if (ms > 2000) throw new Error(`PBKDF2 levou ${ms} ms`);
  }],
]);

/**
 * Nome do arquivo, vínculo, telefones, máscara, rodadas e anexos.
 * @returns {ResultadoCaso[]}
 */
const testesRegrasPortal = () => rodarSuite('Regras do portal', [
  ['Nome do arquivo (Maycon)', () => afirmarIgual(
    nomeArquivoNf(nomesSemConflito(['MAYCON L M CORDEIRO SERVICOS PSICOLOGICOS LTDA'], [], [])[0], '27', 333000),
    'MAYCON - NF 27 - 3.330,00.pdf',
    'nome',
  )],
  ['Siglas, conflitos e partículas', () => afirmarIgual(
    nomesSemConflito(['VL TREINAMENTO LTDA', 'ANA DE SOUZA', 'ANA DE LIMA'], [], ['DE']).join('|'),
    'VL TREINAMENTO|ANA SOUZA|ANA LIMA',
    'nomes',
  )],
  ['Vínculo v1: aba, de-para e ambiguidade', () => {
    const pessoas = [
      { cpf: '1', nome: 'Ana Clara Ferreira Vieira' }, { cpf: '2', nome: 'Ana Clara Minghin De Mendonça Corrêa' },
      { cpf: '3', nome: 'Renata Pinheiro de Souza' }, { cpf: '4', nome: 'Renata Rocha Bento' }, { cpf: '5', nome: 'Gabriela Marques' },
    ];
    const dePara = [{ area: 'Psicologia', nomeRelatorio: 'Clara', nomeCadastro: 'Ana Clara Minghin De Mendonça Corrêa' }];
    const r = vincularNomes(['Clara', 'Renata Rocha', 'Renata', 'Gabriela', 'Elaine'], 'Psicologia', 'v1_atual', pessoas, dePara);
    afirmarIgual(r.join(','), '2,4,,5,', 'vínculos');
  }],
  ['Telefones pela coluna F', () => {
    const t = telefonesDoRegistro({
      lembrete: 'Ambos', telefonePro: '31999990000', telefoneContabilidade: '3133334444',
    });
    afirmarIgual(t.map((x) => `${x.destino}${x.fixo ? 'f' : ''}`).join(','), 'D,Ef', 'destinos');
  }],
  ['Máscara do CPF no AgendaZap', () => afirmarIgual(aplicarMascara('01234567890', '000.000.000-00'), '012.345.678-90', 'máscara')],
  ['Rodadas: diária e críticas no dia do prazo', () => {
    const config = { fila: { inicioDiario: { hora: 8, minuto: 0 }, criticoHorarios: [{ hora: 12, minuto: 0 }, { hora: 16, minuto: 0 }] } };
    const marcos = calcularCicloDoMes(normalizarConfigCronograma(PARAMS_TESTE_21_20), 2026, 12);
    const ok = instanteSp(2026, 12, 22, 10);
    afirmarIgual(rodadasVencidas(config, marcos, ok, instanteSp(2026, 12, 22, 11)).length, 0, 'dia do OK');
    afirmarIgual(rodadasVencidas(config, marcos, ok, instanteSp(2026, 12, 23, 7, 59)).length, 0, 'antes das 8h');
    afirmarIgual(rodadasVencidas(config, marcos, ok, instanteSp(2026, 12, 23, 8)).map((r) => r.rodada).join(), 'DIARIO-2026-12-23', 'diária');
    afirmarIgual(rodadasVencidas(config, marcos, ok, instanteSp(2026, 12, 26, 9)).map((r) => r.rodada).join(), 'DIARIO-2026-12-26', 'prazo, 9h');
    afirmarIgual(
      rodadasVencidas(config, marcos, ok, instanteSp(2026, 12, 26, 16, 5)).map((r) => r.rodada).join(),
      'CRITICO-2026-12-26T16:00',
      'dia do prazo: só o último crítico vencido',
    );
    afirmarIgual(rodadasVencidas(config, marcos, ok, instanteSp(2026, 12, 26, 18, 1)).length, 0, 'depois do prazo');
  }],
  ['Anexos em partes de até 24 MB', () => afirmarIgual(
    JSON.stringify(dividirAnexos([{ bytes: 10 }, { bytes: 10 }, { bytes: 10 }, { bytes: 25 }], 24)),
    '[[0,1],[2],[3]]',
    'partes',
  )],
  ['Fila: escala de envios espera a vez em vez de pular o minuto', () => {
    const t = 1000000;
    afirmarIgual(horariosDeEnvio(t, 0, 2).join(), `${t},${t + 30000}`, 'primeira execução');
    afirmarIgual(horariosDeEnvio(t + 55000, t + 30000, 2).join(), `${t + 60000},${t + 90000}`, 'gatilho 5 s adiantado espera');
    afirmarIgual(horariosDeEnvio(t + 70000, t + 30000, 2)[0], t + 70000, 'gatilho atrasado sai na hora');
    afirmarIgual(horariosDeEnvio(t + 20000, t + 30000, 2).length, 0, 'outra execução já reservou');
  }],
]);

/* ───────────────────────── Casos de borda (incremento 9) ───────────────────────── */

/**
 * Estado-base do envio: ciclo aberto, valor 3.330,00, nada travado, nada aceito.
 * @param {Partial<EstadoEnvioNf>} [troca]
 * @returns {EstadoEnvioNf}
 */
const estadoEnvio = (troca = {}) => ({
  travado: false, estadoCiclo: ESTADOS_CICLO.ABERTO, publicado: true, valorCentavos: 333000, jaAceita: false, repetida: false, ...troca,
});

/** Envio de uma NF aceita validada contra 3.330,00. */
const ENVIO_OK = Object.freeze({ veredito: 'ACEITA', valorEsperadoCentavos: 333000 });

/**
 * Seção 16 do pedido: cortes de horário, uploads simultâneos, várias frentes, saída do relatório,
 * gatilho atrasado, mudança de config no meio do ciclo e virada de ano. Tudo puro.
 * @returns {ResultadoCaso[]}
 */
const testesCasosDeBorda = () => {
  const cfg = normalizarConfigCronograma(PARAMS_TESTE_21_20);
  const dez = calcularCicloDoMes(cfg, 2026, 12);
  const okEm = instanteSp(2026, 12, 22, 10);
  const janela = (instante) => decidirEnvioNf(ENVIO_OK, estadoEnvio({ estadoCiclo: estadoDoCiclo(dez, instante, okEm) }));
  const fila = { fila: { inicioDiario: { hora: 8, minuto: 0 }, criticoHorarios: [{ hora: 12, minuto: 0 }, { hora: 16, minuto: 0 }] } };
  const rodadas = (marcos, ok, instante) => rodadasVencidas(fila, marcos, ok, instante).map((r) => r.rodada).join();
  return rodarSuite('Casos de borda', [
    ['Recebida 18:00:00 e 18:00:59 → no prazo; 18:01 → atraso', () => {
      afirmarIgual(janela(instanteSp(2026, 12, 26, 18, 0, 0)).janela, 'NO_PRAZO', '18:00:00');
      afirmarIgual(janela(instanteSp(2026, 12, 26, 18, 0, 59, 999)).janela, 'NO_PRAZO', '18:00:59');
      afirmarIgual(janela(instanteSp(2026, 12, 26, 18, 1, 0)).janela, 'ATRASO', '18:01');
    }],
    ['Iniciada em atraso e recebida depois das 23:50 → recusa sem travar', () => {
      afirmarIgual(janela(instanteSp(2026, 12, 31, 23, 50, 59)).janela, 'ATRASO', '23:50:59');
      const d = janela(instanteSp(2026, 12, 31, 23, 51, 0));
      afirmarIgual(`${d.gravar}|${d.codigo}`, `false|${CODIGOS_ERRO.NF_FORA_DO_PRAZO}`, '23:51');
    }],
    ['Dois envios simultâneos: o segundo vira "NF já recebida"', () => {
      const d = decidirEnvioNf(ENVIO_OK, estadoEnvio({ jaAceita: true }));
      afirmarIgual(`${d.codigo}|${d.resultado}`, `${CODIGOS_ERRO.NF_JA_RECEBIDA}|${RESULTADOS_UPLOAD.JA_RECEBIDA}`, 'segundo');
      afirmarIgual(
        decidirEnvioNf({ veredito: 'QUARENTENA', valorEsperadoCentavos: 333000 }, estadoEnvio({ jaAceita: true })).codigo,
        CODIGOS_ERRO.NF_JA_RECEBIDA,
        'segundo com erro não trava',
      );
    }],
    ['Várias frentes: ordem fixa e todas no log', () => {
      const envio = lerEnvioNf({
        veredito: 'QUARENTENA',
        frentes: ['Valor', 'Competência', 'Inventada'],
        metadados: {},
        arquivo: { nome: 'a.pdf', base64: 'JVBERi0xLjQ=' },
      });
      afirmarIgual(envio.frentes.join(','), 'Competência,Valor', 'frentes');
      afirmarIgual(`Falha - ${joinPtBr(envio.frentes)}`, 'Falha - Competência e Valor', 'log');
      afirmarIgual(joinPtBr(['Tomador', 'Impostos', 'ISS']), 'Tomador, Impostos e ISS', 'três');
    }],
    ['Detalhe dos erros da quarentena: só frentes do veredito, campos limpos, volta da planilha', () => {
      const envio = lerEnvioNf({
        veredito: 'QUARENTENA',
        frentes: ['Tomador', 'ISS'],
        erros: [
          { frente: 'ISS', campos: [{ campo: 'ISS retido', naNota: 'ISS não retido', correto: 'ISS retido pelo tomador' }] },
          { frente: 'Valor', campos: [{ campo: 'Valor', naNota: 'R$ 1,00', correto: 'R$ 2,00' }] },
          { frente: 'Tomador', campos: [{ campo: '  Endereço ', naNota: 'Rua Santa Durão', correto: 'Rua Santa Rita Durão' }, 'x', { campo: '' }] },
        ],
        metadados: {},
        arquivo: { nome: 'a.pdf', base64: 'JVBERi0xLjQ=' },
      });
      afirmarIgual(envio.erros.map((e) => e.frente).join(','), 'Tomador,ISS', 'frentes do detalhe');
      afirmarIgual(envio.erros[0].campos.length, 1, 'campos inválidos descartados');
      afirmarIgual(envio.erros[0].campos[0].campo, 'Endereço', 'texto limpo');
      const registro = { frentes: 'Tomador, ISS', erros: JSON.stringify(envio.erros) };
      afirmarIgual(JSON.stringify(errosDaNf(registro)), JSON.stringify(envio.erros), 'ida e volta');
      afirmarIgual(errosDaNf({ frentes: 'Tomador', erros: '' }).length, 0, 'NF antiga sem detalhe');
      const aceita = lerEnvioNf({
        veredito: 'ACEITA', frentes: [], erros: envio.erros, metadados: {}, arquivo: { nome: 'a.pdf', base64: 'JVBERi0xLjQ=' },
      });
      afirmarIgual(aceita.erros.length, 0, 'aceita não guarda erros');
    }],
    ['Valor mudou no reenvio da planilha → recusa sem travar', () => {
      afirmarIgual(decidirEnvioNf(ENVIO_OK, estadoEnvio({ valorCentavos: 336000 })).codigo, CODIGOS_ERRO.VALOR_MUDOU, 'valor novo');
      const semValorInformado = decidirEnvioNf({ veredito: 'ACEITA', valorEsperadoCentavos: null }, estadoEnvio());
      afirmarIgual(semValorInformado.codigo, CODIGOS_ERRO.VALOR_MUDOU, 'sem valor informado');
    }],
    ['Saiu do relatório após reenvio → sem valor', () => {
      afirmarIgual(decidirEnvioNf(ENVIO_OK, estadoEnvio({ valorCentavos: null })).resultado, RESULTADOS_UPLOAD.SEM_VALOR, 'fora');
      afirmarIgual(decidirEnvioNf(ENVIO_OK, estadoEnvio({ valorCentavos: 0 })).codigo, CODIGOS_ERRO.NF_SEM_VALOR, 'zero');
      afirmarIgual(
        [...cpfsNovosOuAlterados(
          new Map([['1', { cpf: '1', valorFinalCentavos: 100 }], ['2', { cpf: '2', valorFinalCentavos: 200 }]]),
          new Map([
            ['1', { cpf: '1', valorFinalCentavos: 100 }], ['3', { cpf: '3', valorFinalCentavos: 50 }],
            ['2', { cpf: '2', valorFinalCentavos: 250 }],
          ]),
        )].sort().join(','),
        '2,3',
        'rodada do reenvio',
      );
    }],
    ['NF repetida, trava e cancelada', () => {
      afirmarIgual(decidirEnvioNf(ENVIO_OK, estadoEnvio({ repetida: true })).codigo, CODIGOS_ERRO.NF_REPETIDA, 'repetida');
      afirmarIgual(decidirEnvioNf(ENVIO_OK, estadoEnvio({ travado: true })).codigo, CODIGOS_ERRO.NF_TRAVADA, 'travado');
      const cancelada = { veredito: 'CANCELADA', valorEsperadoCentavos: null };
      const comCicloFechado = decidirEnvioNf(cancelada, estadoEnvio({ travado: true, estadoCiclo: ESTADOS_CICLO.FECHADO }));
      afirmarIgual(comCicloFechado.gravar, true, 'cancelada com ciclo fechado');
      afirmarIgual(decidirEnvioNf(cancelada, estadoEnvio()).codigo, CODIGOS_ERRO.NF_NAO_TRAVADA, 'cancelada sem trava');
    }],
    ['NF repetida: com chave nas duas, só a chave decide; sem chave, número + CNPJ', () => {
      const nota = (chave, troca = {}) => ({
        chave, numero: '63', cnpj: '11222333000144', situacao: 'QUARENTENA', ...troca,
      });
      afirmarIgual(nfRepetida([nota('1')], nota('1')), true, 'mesma chave');
      afirmarIgual(nfRepetida([nota('1')], nota('2')), false, 'mesmo número, outra chave');
      afirmarIgual(nfRepetida([nota('')], nota('2')), true, 'registro sem chave');
      afirmarIgual(nfRepetida([nota('')], nota('', { numero: '7' })), false, 'sem chave, outro número');
      afirmarIgual(nfRepetida([nota('1', { situacao: 'CANCELADA' })], nota('1')), false, 'cancelada não conta');
    }],
    ['Gatilho atrasado: só a rodada mais recente, nada depois do prazo', () => {
      afirmarIgual(rodadas(dez, okEm, instanteSp(2026, 12, 26, 12, 30)), 'CRITICO-2026-12-26T12:00', '12:30');
      afirmarIgual(rodadas(dez, okEm, instanteSp(2026, 12, 26, 18, 0, 59)), 'CRITICO-2026-12-26T16:00', '18:00:59');
      afirmarIgual(rodadasVencidas(fila, dez, okEm, instanteSp(2026, 12, 27, 9)).length, 0, 'dia seguinte ao prazo');
    }],
    ['Mudança de config no meio do ciclo: horários da fila congelados no OK', () => {
      const congelados = { ...dez, fila: { inicioDiario: { hora: 9, minuto: 0 }, criticoHorarios: [{ hora: 13, minuto: 0 }] } };
      afirmarIgual(rodadas(congelados, okEm, instanteSp(2026, 12, 26, 12, 30)), 'DIARIO-2026-12-26', '12:30');
      afirmarIgual(rodadas(congelados, okEm, instanteSp(2026, 12, 26, 13, 1)), 'CRITICO-2026-12-26T13:00', '13:01');
      afirmarIgual(rodadasVencidas(fila, congelados, okEm, instanteSp(2026, 12, 23, 8, 30)).length, 0, 'diária às 9h');
    }],
    ['Mudança de modelo de cronograma no meio do ciclo: o ciclo publicado continua', () => {
      const fechado = normalizarConfigCronograma({
        ...PARAMS_TESTE_21_20, 'cronograma.modelo': 'mes_fechado', 'cronograma.pagamento_dia': '15',
      });
      const config = { cronograma: fechado, teste: { ativo: false, deslocamentoDias: 0 } };
      const registro = {
        chave: '2026-12|Psicologia', area: 'Psicologia', marcos: dez, publicacao: PUBLICACAO.PUBLICADO, okEm, versao: 1,
      };
      const c = cicloDaArea(config, 'Psicologia', instanteSp(2026, 12, 23, 10), new Map([[registro.chave, registro]]));
      afirmarIgual(`${c.chave}|${c.estado}`, '2026-12|Psicologia|ABERTO', 'continua Dezembro');
      const depois = cicloDaArea(config, 'Psicologia', instanteSp(2027, 1, 2, 10), new Map([[registro.chave, registro]]));
      afirmarIgual(depois.chave, '2026-12|Psicologia', 'janela de Novembro (mês fechado) ainda aberta, Dezembro já fechou');
    }],
    ['Virada de ano: vigência 21/12 a 20/01, rodadas em janeiro', () => {
      const jan = calcularCicloDoMes(cfg, 2027, 1);
      afirmarIgual(`${formatarDataCivil(jan.vigenciaInicio)}-${formatarDataCivil(jan.vigenciaFim)}`, '21/12/2026-20/01/2027', 'vigência');
      const ok = instanteSp(2027, 1, 22, 10);
      afirmarIgual(rodadasVencidas(fila, jan, ok, instanteSp(2027, 1, 23, 8)).map((r) => r.rodada).join(), 'DIARIO-2027-01-23', 'diária');
      afirmarIgual(rodadas(jan, ok, instanteSp(2027, 1, 26, 16)), 'CRITICO-2027-01-26T16:00', 'crítico');
    }],
    ['Célula com tab ou CR vira texto', () => {
      afirmarIgual(celulaSegura('\t=1'), "'\t=1", 'tab');
      afirmarIgual(celulaSegura('Ana'), 'Ana', 'normal');
    }],
  ]);
};

/* ───────────────────────── Modelos v2/v3 e ajustes (incremento 10) ───────────────────────── */

/**
 * Relatório mínimo de um modelo, com um profissional.
 * @param {string} modelo
 * @param {Record<string, unknown>} profissional
 * @returns {Record<string, unknown>}
 */
const relatorioTeste = (modelo, profissional) => ({
  modelo,
  area: 'Psicologia',
  vigenciaInicio: '2026-11-21',
  vigenciaFim: '2026-12-20',
  geradoEm: '',
  profissionais: [profissional],
  totalGeralCentavos: profissional.valorFinalCentavos,
  avisos: [],
});

/**
 * @param {string} modelo
 * @param {boolean} ajusteManual
 * @returns {Record<string, unknown>}
 */
const configModeloTeste = (modelo, ajusteManual) => ({ areas: { Psicologia: { modeloRelatorio: modelo, ajusteManual } } });

/**
 * Conferência do v2/v3 no servidor, ajustes manuais e arquivos do OK.
 * @returns {ResultadoCaso[]}
 */
const testesModelosV2V3 = () => {
  const resumo = {
    nomeNoRelatorio: 'Alicia Rodrigues',
    detalhe: {
      tipo: 'resumo',
      linhas: [{
        horas: 10.5, valorHorasCentavos: 31500, valorMarketplaceCentavos: 0, atendimentos: 0, faltas: 0,
      }],
    },
    totalCentavos: 31500,
    ajustes: [{ sinal: 1, valorCentavos: 5000, justificativa: 'Palestra' }],
    justificativas: { adicoes: [], subtracoes: [] },
    valorFinalCentavos: 36500,
  };
  const dias = {
    ...resumo,
    detalhe: {
      tipo: 'dias',
      linhas: [{
        data: '2026-12-16', diaSemana: 'Qua', horas: 3, valorHoraCentavos: 3000, valorCentavos: 9000, destaque: false,
      }],
    },
  };
  const relancar = (modelo, ajuste, p) => () => normalizarRelatorioRecebido(
    relatorioTeste(modelo, p),
    'Psicologia',
    configModeloTeste(modelo, ajuste),
  );
  const ehRelatorioInvalido = (erro) => erro instanceof ErroPortal && erro.codigo === CODIGOS_ERRO.RELATORIO_INVALIDO;
  return rodarSuite('Modelos v2/v3 e ajustes', [
    ['v3: resumo + ajuste com justificativa', () => {
      const r = relancar('v3_so_geral', true, resumo)();
      const [p] = r.profissionais;
      afirmarIgual(`${p.detalhe.tipo}|${p.valorFinalCentavos}|${r.totalGeralCentavos}`, 'resumo|36500|36500', 'v3');
    }],
    ['v2: dias + ajuste', () => {
      const r = relancar('v2_geral_mais_individual', true, dias)();
      afirmarIgual(r.profissionais[0].detalhe.linhas.length, 1, 'v2');
    }],
    ['Ajuste com a área desligada → recusa', () => afirmarLanca(relancar('v3_so_geral', false, resumo), ehRelatorioInvalido, 'desligado')],
    ['Ajuste sem justificativa → recusa', () => afirmarLanca(
      relancar('v3_so_geral', true, { ...resumo, ajustes: [{ sinal: 1, valorCentavos: 5000, justificativa: '  ' }] }),
      ehRelatorioInvalido,
      'sem justificativa',
    )],
    ['Final ≠ total ± ajustes → recusa', () => afirmarLanca(
      relancar('v2_geral_mais_individual', true, { ...dias, valorFinalCentavos: 40000 }),
      ehRelatorioInvalido,
      'final',
    )],
    ['Pega Plantão: ajuste opcional da Clínica geral (D14)', () => {
      const plantao = {
        ...resumo,
        detalhe: {
          tipo: 'plantoes',
          linhas: [{
            inicio: '',
            fim: '',
            entrada: '',
            saida: '',
            obsProfissional: '',
            obsInterna: '',
            duracao: '03:00',
            duracaoConsiderada: '03:00',
            valorCentavos: 31500,
            valorConsideradoCentavos: 31500,
          }],
        },
      };
      afirmarIgual(relancar('pega_plantao', true, plantao)().profissionais[0].valorFinalCentavos, 36500, 'com ajuste');
      afirmarLanca(relancar('pega_plantao', false, plantao), ehRelatorioInvalido, 'desligado');
    }],
    ['Resumo com duas linhas → recusa', () => afirmarLanca(
      relancar('v3_so_geral', true, {
        ...resumo, detalhe: { tipo: 'resumo', linhas: [resumo.detalhe.linhas[0], resumo.detalhe.linhas[0]] },
      }),
      ehRelatorioInvalido,
      'duas linhas',
    )],
    ['Vínculo v2/v3 pelo nome curto da agenda', () => {
      const pessoas = [
        { cpf: '1', nome: 'Alícia Rodrigues dos Santos' }, { cpf: '2', nome: 'Ana Clara Ferreira Vieira' },
        { cpf: '3', nome: 'Ana Paula Santos de Andrade' },
      ];
      afirmarIgual(
        vincularNomes(['Alicia Rodrigues', 'Ana Clara Vieira', 'Ana'], 'Psicologia', 'v2_geral_mais_individual', pessoas, []).join(','),
        '1,2,',
        'v2',
      );
    }],
    ['Arquivos do OK: csv aceito, outros recusados', () => {
      const csv = Utilities.base64Encode(Utilities.newBlob('professionalId;total\n1;2\n').getBytes());
      const r = lerArquivosRelatorio({ arquivo: { nome: 'geral.csv', base64: csv }, anexos: [{ nome: 'x.csv', base64: csv }] });
      afirmarIgual(`${r.principal.mime}|${r.anexos.length}`, 'text/csv|1', 'csv');
      const ehArquivoInvalido = (erro) => erro instanceof ErroPortal && erro.codigo === CODIGOS_ERRO.ARQUIVO_INVALIDO;
      afirmarLanca(() => lerArquivosRelatorio({ arquivo: { nome: 'geral.txt', base64: csv } }), ehArquivoInvalido, 'txt');
      afirmarLanca(() => lerArquivosRelatorio({ arquivo: { nome: 'geral.xlsx', base64: csv } }), ehArquivoInvalido, 'xlsx sem ZIP');
    }],
  ]);
};

/* ───────────────────────── Pós-OK, telefones e razão social (incremento 11) ───────────────────────── */

/**
 * Relação publicada, liberação de reenvio, aviso de telefone e razão social no cadastro.
 * @returns {ResultadoCaso[]}
 */
const testesPosOk = () => {
  const ehCodigo = (codigo) => (erro) => erro instanceof ErroPortal && erro.codigo === codigo;
  const dez = calcularCicloDoMes(normalizarConfigCronograma(PARAMS_TESTE_21_20), 2026, 12);
  const nf = (linha, troca = {}) => ({
    linha, ciclo: '2026-12|Psicologia', cpf: '11122233344', area: 'Psicologia', situacao: 'ACEITA', razao: 'ANA LTDA', ...troca,
  });
  return rodarSuite('Pós-OK e cadastro', [
    ['Ciclo publicado: novo envio só com liberação do Admin', () => {
      afirmarLanca(
        () => exigirReenvioLiberado({ publicado: true, registro: { reenvioLiberado: null } }),
        ehCodigo(CODIGOS_ERRO.REENVIO_NAO_LIBERADO),
        'sem liberação',
      );
      exigirReenvioLiberado({ publicado: true, registro: { reenvioLiberado: { por: 'Admin', em: 1 } } });
      exigirReenvioLiberado({ publicado: false, registro: null });
    }],
    ['Liberação: só ciclo publicado e até o prazo da NF', () => {
      afirmarLanca(() => validarLiberacaoReenvio({ publicado: false, marcos: dez }, dez.prazoNf), ehCodigo(CODIGOS_ERRO.CICLO_NAO_PUBLICADO), 'não publicado');
      afirmarLanca(
        () => validarLiberacaoReenvio({ publicado: true, marcos: dez }, dez.prazoNf + UM_MINUTO_MS),
        ehCodigo(CODIGOS_ERRO.REENVIO_FORA_DO_PRAZO),
        'depois do prazo',
      );
      validarLiberacaoReenvio({ publicado: true, marcos: dez }, dez.prazoNf);
    }],
    ['Ciclos: liberação gravada e lida na coluna P', () => {
      const registro = {
        chave: '2026-12|Psicologia', area: 'Psicologia', mesRef: '2026-12', modelo: 'v1_atual', marcos: dez, publicacao: PUBLICACAO.PUBLICADO,
        versao: 1, okEm: 1, okPor: 'Gabriela', hash: 'h', arquivoBaseId: '', pastaId: '', etapas: [], relatorioId: '',
        reenvioLiberado: { por: 'Admin', em: 2 }, linha: 0,
      };
      const lido = registroCicloDaLinha({ linha: 5, valores: linhaDoRegistroCiclo(registro) });
      afirmarIgual(`${lido.reenvioLiberado.por}|${lido.reenvioLiberado.em}`, 'Admin|2', 'liberação');
      const semLiberacao = registroCicloDaLinha({ linha: 5, valores: linhaDoRegistroCiclo({ ...registro, reenvioLiberado: null }) });
      afirmarIgual(semLiberacao.reenvioLiberado, null, 'sem liberação');
    }],
    ['Relação publicada: total dos valores finais e ordem do relatório', () => {
      const v = (nome, final) => ({
        nomeRelatorio: nome, nomeCadastro: nome, totalCentavos: final, ajustes: [], valorFinalCentavos: final,
        detalhe: { tipo: 'dias', linhas: [] }, justificativas: { adicoes: [], subtracoes: [] },
      });
      const r = montarRelacaoPublicada({ versao: 2, okEm: 1, okPor: 'G', reenvioLiberado: null }, [v('Bia', 100), v('Ana', 250)]);
      afirmarIgual(`${r.totalCentavos}|${r.profissionais.map((p) => p.nomeRelatorio).join(',')}|${r.liberadoPor}`, '350|Bia,Ana|', 'relação');
    }],
    ['Envio de NF na gestão: cadastro ∪ relação, situação e ordem', () => {
      const valor = (cpf, nome, final) => [cpf, { nomeCadastro: nome, nomeRelatorio: nome, valorFinalCentavos: final }];
      const envios = montarEnviosNf(
        new Map([['1', 'Bia'], ['2', 'Ana'], ['3', 'Caio'], ['4', 'Duda'], ['5', 'Eva']]),
        new Map([valor('1', 'Bia', 100), valor('2', 'Ana', 200), valor('3', 'Caio', 300), valor('6', 'Fábio', 50), valor('5', 'Eva', 0)]),
        new Map([['2', { recebidaEm: 9, janela: 'NO_PRAZO', quem: 'Profissional', numero: '12' }]]),
        new Map([['3', { desde: 7, numeroOriginal: '99' }], ['2', { desde: 1, numeroOriginal: '1' }]]),
      );
      afirmarIgual(
        envios.map((e) => `${e.nome}:${e.situacao}:${e.valorFinalCentavos}`).join(','),
        'Bia:PENDENTE:100,Fábio:PENDENTE:50,Caio:TRAVADA:300,Ana:ENVIADA:200,Duda:SEM_VALOR:null,Eva:SEM_VALOR:0',
        'envios',
      );
      afirmarIgual(envios.some((e) => Object.prototype.hasOwnProperty.call(e, 'cpf')), false, 'sem CPF na resposta');
    }],
    ['Envio de NF na gestão: só a aba da área no cadastro', () => {
      const registro = (area, nome) => ({ area, nome });
      const indice = {
        pessoas: {
          111: { cpf: '111', registros: [registro('Psicologia', 'Ana')], gestao: null },
          222: { cpf: '222', registros: [registro('Nutrição', 'Bia')], gestao: null },
          333: { cpf: '333', registros: [registro('Clínica geral', 'Nat'), registro('Psicologia', 'Nat P')], gestao: null },
          444: { cpf: '444', registros: [], gestao: { nome: 'Gestora' } },
        },
      };
      afirmarIgual([...pessoasDaAreaNoCadastro(indice, 'Psicologia').entries()].map((e) => e.join('=')).join(','), '111=Ana,333=Nat P', 'psicologia');
    }],
    ['WhatsApp com 10 dígitos: avisa só o do profissional', () => {
      const t = telefonesDoRegistro({ lembrete: 'Ambos', telefonePro: '3133334444', telefoneContabilidade: '4141010021' });
      afirmarIgual(t.map((x) => (avisoDoTelefone(x, 'Michele') || { codigo: '-' }).codigo).join(','), 'TELEFONE_FIXO,-', 'avisos');
      const invalido = telefonesDoRegistro({ lembrete: 'Contabilidade', telefonePro: '', telefoneContabilidade: '414101002' });
      afirmarIgual(avisoDoTelefone(invalido[0], 'Michele').codigo, 'TELEFONE_INVALIDO', 'contabilidade inválida ainda avisa');
    }],
    ['Razão social: só aceitas de produção depois da marca; a mais recente vence', () => {
      const r = razoesNovasPorArea([
        nf(2, { razao: 'ANTIGA LTDA' }),
        nf(4, { razao: ' ANA  SAUDE LTDA ' }),
        nf(3, { razao: 'ANA ME' }),
        nf(5, { ciclo: 'TESTE-2026-12|Psicologia', razao: 'TESTE LTDA' }),
        nf(6, { situacao: 'QUARENTENA', razao: 'ERRADA' }),
        nf(7, { cpf: '99988877766', razao: '' }),
      ], 2);
      afirmarIgual(`${r.size}|${r.get('Psicologia').size}|${r.get('Psicologia').get('11122233344')}`, '1|1|ANA SAUDE LTDA', 'razões');
    }],
    ['Razão social: preenche só B vazia e CPF único na aba', () => {
      const linha = (razao, cpf) => [razao, 'Profissional', '', '', '', cpf];
      const celulas = celulasRazaoPendentes(
        [linha('', '111.222.333-44'), linha('JÁ TEM LTDA', '55566677788'), linha('', '99988877766'), linha('', '99988877766')],
        new Map([['11122233344', 'ANA LTDA'], ['55566677788', 'OUTRA'], ['99988877766', 'DUPLA']]),
      );
      afirmarIgual(celulas.map((c) => `${c.linha}:${c.razao}`).join(','), '2:ANA LTDA', 'células');
    }],
    ['Liberar quarentena: só as travas do CPF, com a NF e os erros', () => {
      const trava = (cpf, area, nfOriginal) => ({ cpf, area, nfOriginal, numeroOriginal: '' });
      const erros = JSON.stringify([{ frente: 'Valor', campos: [{ campo: 'Valor do serviço', naNota: 'R$ 1,00', correto: 'R$ 2,00' }] }]);
      const lista = quarentenasDoCpf(
        [trava('11122233344', 'Psicologia', 'a'), trava('99988877766', 'Psicologia', 'b'), trava('11122233344', 'Nutrição', 'c')],
        [{ nfId: 'a', razao: 'ANA LTDA', valorCentavos: 100, frentes: 'Valor', erros }, { nfId: 'b' }],
        '11122233344',
      );
      afirmarIgual(lista.map((q) => `${q.trava.area}:${q.nf ? q.nf.nfId : '-'}`).join(','), 'Psicologia:a,Nutrição:-', 'quarentenas');
      const texto = descreverQuarentena(lista[0]);
      afirmarIgual(texto.includes('na nota "R$ 1,00"; esperado "R$ 2,00"'), true, 'detalhe do erro');
      afirmarIgual(descreverQuarentena(lista[1]).includes('Só a trava será liberada'), true, 'sem a NF');
    }],
  ]);
};

/* ───────────────────────── Contabilidade no AgendaZap e mais de uma área ───────────────────────── */

/**
 * Cadastro com uma pessoa em duas áreas (linhas iguais) e outra com o código diferente entre elas.
 * @returns {IndiceCadastro}
 */
const indiceDuasAreasTeste = () => indexarCadastro([
  {
    nome: 'Clínica geral',
    linhas: [linhaCad('Nina Teste', CPF_TESTE.CLINICA, '01/02/1990', '083'), linhaCad('Caio Teste', CPF_TESTE.PSIQ, '31/12/1970', '042')],
  },
  {
    nome: 'Psiquiatria',
    linhas: [linhaCad('Nina Teste', CPF_TESTE.CLINICA, '01/02/1990', '083'), linhaCad('Caio Teste', CPF_TESTE.PSIQ, '31/12/1970', '999')],
  },
], [...AREAS_TESTE]);

/**
 * @returns {ResultadoCaso[]}
 */
const testesContabilidadeEAreas = () => {
  const indice = indiceDuasAreasTeste();
  const cpfValido = (cpf) => /^\d{11}$/.test(cpf)
    && digitoVerificadorCpf(cpf.slice(0, 9)) === Number(cpf[9])
    && digitoVerificadorCpf(cpf.slice(0, 10)) === Number(cpf[10]);
  const contabil = {
    area: 'Clínica geral', nome: 'Ana Teste', lembrete: 'Ambos', telefonePro: '31999990000', telefoneContabilidade: '3133334444',
  };
  const indiceContabil = { pessoas: { [CPF_TESTE.CLINICA]: { cpf: CPF_TESTE.CLINICA, registros: [contabil], gestao: null } }, avisos: [] };
  const item = (destino) => ({ cpf: CPF_TESTE.CLINICA, area: 'Clínica geral', destino });
  const producao = { teste: { ativo: false, deslocamentoDias: 0 } };
  const sessao = { areas: ['Clínica geral', 'Psiquiatria'], area: '' };
  const ehRequisicaoInvalida = (e) => e.codigo === CODIGOS_ERRO.REQUISICAO_INVALIDA;

  return rodarSuite('Contabilidade e mais de uma área', [
    ['CPF fictício: válido, fixo por telefone e diferente a cada variação', () => {
      afirmarIgual(`${digitoVerificadorCpf('123456789')}${digitoVerificadorCpf('1234567890')}`, '09', 'dígitos de 123.456.789-09');
      const telefones = Array.from({ length: 50 }, (_, i) => `319${String(i).padStart(8, '0')}`);
      const cpfs = telefones.flatMap((t) => [cpfFicticio(t, 0), cpfFicticio(t, 1)]);
      afirmarIgual(cpfs.every(cpfValido), true, 'todos válidos');
      afirmarIgual(new Set(cpfs).size, 100, 'sem repetição');
      afirmarIgual(cpfFicticio(telefones[0], 0), cpfs[0], 'mesmo telefone, mesmo CPF');
    }],
    ['Contabilidade: nome "Contabilidade - {nome}" e o telefone dela; profissional sem prefixo', () => {
      const pro = contatoDoItem(producao, indiceContabil, item('D'));
      const contabilidade = contatoDoItem(producao, indiceContabil, item('E'));
      afirmarIgual(`${pro.nome}|${pro.numero}`, 'Ana Teste|31999990000', 'profissional');
      afirmarIgual(`${contabilidade.nome}|${contabilidade.numero}`, 'Contabilidade - Ana Teste|3133334444', 'contabilidade');
    }],
    ['Mesmo telefone nas colunas D e E: uma mensagem só, para o profissional', () => {
      const destinos = telefonesDoRegistro({ ...contabil, telefoneContabilidade: contabil.telefonePro }).map((t) => t.destino).join('');
      afirmarIgual(destinos, 'D', 'destinos');
    }],
    ['Duas áreas: a mesma credencial abre as duas, num registro só do pacote', () => {
      const painel = {
        ciclos: {}, valores: [], nfs: [], travas: new Map(),
      };
      const itens = itensPacoteProf(producao, indice, painel).filter((i) => i.credencial.startsWith(CPF_TESTE.CLINICA));
      afirmarIgual(itens.length, 1, 'registros');
      afirmarIgual(itens[0].conteudo.areas.map((a) => a.area).join('|'), 'Clínica geral|Psiquiatria', 'áreas');
    }],
    ['Área da ação: só as da sessão; sem área, a escolhida no login', () => {
      afirmarIgual(areaDaAcao({ area: 'Psiquiatria' }, sessao), 'Psiquiatria', 'informada');
      afirmarLanca(() => areaDaAcao({ area: 'Psicologia' }, sessao), ehRequisicaoInvalida, 'área de outra pessoa');
      afirmarLanca(() => areaDaAcao({}, sessao), ehRequisicaoInvalida, 'duas áreas sem dizer qual');
      afirmarIgual(areaDaAcao({}, { areas: ['Psicologia'], area: 'Psicologia' }), 'Psicologia', 'página antiga, uma área');
    }],
    ['Conferência avisa código diferente entre as áreas da mesma pessoa', () => {
      const aviso = (cpf) => {
        const pessoa = buscarPessoa(indice, cpf);
        return avisoCredencialDiferente(pessoa, pessoa.registros[0], 'X');
      };
      afirmarIgual(aviso(CPF_TESTE.CLINICA), null, 'linhas iguais');
      afirmarIgual(aviso(CPF_TESTE.PSIQ).codigo, 'CREDENCIAL_DIFERENTE', 'código diferente');
    }],
  ]);
};

/* ───────────────────────── Entrada ───────────────────────── */

/**
 * Roda todas as suítes. Selecione esta função no editor e clique em Executar.
 * @returns {void}
 * @throws {Error} Se algum caso falhar (a execução fica marcada como falha).
 */
function testarTudo() {
  const resultados = [
    ...testesCronograma(),
    ...testesHttp(),
    ...testesInfra(),
    ...testesCadastro(),
    ...testesRegrasBloqueio(),
    ...testesConfig(),
    ...testesSessao(),
    ...testesBloqueioPlanilha(),
    ...testesCripto(),
    ...testesRegrasPortal(),
    ...testesCasosDeBorda(),
    ...testesModelosV2V3(),
    ...testesPosOk(),
    ...testesContabilidadeEAreas(),
  ];
  const falhas = resultados.filter((r) => !r.ok);
  falhas.forEach((f) => console.error(`❌ [${f.suite}] ${f.caso} → ${f.erro}`));
  const resumo = `${resultados.length - falhas.length}/${resultados.length} testes passaram`;
  if (falhas.length > 0) throw new Error(`❌ ${resumo}`);
  console.log(`✅ ${resumo}`);
}
