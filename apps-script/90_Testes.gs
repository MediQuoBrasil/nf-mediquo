/**
 * @file Testes executados no próprio Apps Script.
 *
 * Como rodar: no editor, selecione `testarTudo` no menu de funções e clique em Executar.
 * O Registro de execução mostra cada falha e o resumo. Se algo falhar, a execução
 * termina com erro (fica vermelha em "Execuções").
 * Os testes não gravam em planilha; usam só chaves de cache próprias, removidas ao final.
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
  ];
  const falhas = resultados.filter((r) => !r.ok);
  falhas.forEach((f) => console.error(`❌ [${f.suite}] ${f.caso} → ${f.erro}`));
  const resumo = `${resultados.length - falhas.length}/${resultados.length} testes passaram`;
  if (falhas.length > 0) throw new Error(`❌ ${resumo}`);
  console.log(`✅ ${resumo}`);
}
