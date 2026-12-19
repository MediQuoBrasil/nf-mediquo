/**
 * @file Casos da spec §7.2 para 20_Cronograma.gs (função pura, sem APIs do Google).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { carregarGs } from './helpers/gas-vm.mjs';

const { obter } = carregarGs(['04_Erros.gs', '20_Cronograma.gs']);
const normalizar = obter('normalizarConfigCronograma');
const calcularCiclo = obter('calcularCiclo');
const calcularCicloDoMes = obter('calcularCicloDoMes');
const estadoDoCiclo = obter('estadoDoCiclo');
const fmt = obter('formatarInstante');

/** Parâmetros como chegam da aba `Parametros` (getDisplayValues → texto). */
const PARAMS_21_20 = Object.freeze({
  'cronograma.modelo': 'vigencia_21_20',
  'cronograma.prazo_relatorio_dias': '3',
  'cronograma.prazo_nf_dias': '6',
  'cronograma.prazo_nf_hora': '18:00',
  'cronograma.email_no_prazo_minutos': '1',
  'cronograma.janela_atraso_hora': '23:50',
  'cronograma.email_atrasados_hora': '23:59',
  'cronograma.pagamento_dia': '10',
});
const CFG_21_20 = normalizar(PARAMS_21_20);
const CFG_FECHADO = normalizar({
  ...PARAMS_21_20, 'cronograma.modelo': 'mes_fechado', 'cronograma.pagamento_dia': '15',
});

/**
 * Instante a partir do relógio de São Paulo (UTC−3, sem horário de verão desde 2019).
 * @returns {number}
 */
const sp = (ano, mes, dia, h = 0, min = 0, s = 0, ms = 0) => (
  Date.UTC(ano, mes - 1, dia, h + 3, min, s, ms)
);

const ehConfigError = (e) => e?.name === 'ConfigError' && e?.codigo === 'CONFIG_INVALIDA';

describe('calcularCiclo — casos da spec §7.2', () => {
  it('Dezembro, dentro do prazo (26/12/2026 18:00:30)', () => {
    const instante = sp(2026, 12, 26, 18, 0, 30);
    const c = calcularCiclo(CFG_21_20, instante);
    assert.equal(c.chave, '2026-12');
    assert.deepEqual({ ...c.mesReferencia }, { ano: 2026, mes: 12, nome: 'Dezembro' });
    assert.equal(c.vigenciaInicio, '2026-11-21');
    assert.equal(c.vigenciaFim, '2026-12-20');
    assert.equal(fmt(c.prazoRelatorio), '23/12/2026 23:59');
    assert.equal(fmt(c.prazoNf), '26/12/2026 18:00');
    assert.equal(fmt(c.emailNoPrazo), '26/12/2026 18:01');
    assert.equal(fmt(c.fimJanelaAtraso), '31/12/2026 23:50');
    assert.equal(fmt(c.emailAtrasados), '31/12/2026 23:59');
    assert.equal(c.pagamento, '2027-01-10');
    assert.equal(estadoDoCiclo(c, instante, sp(2026, 12, 22, 10)), 'ABERTO');
  });

  it('18:01:00 no dia do prazo: mesmo ciclo, em atraso', () => {
    const instante = sp(2026, 12, 26, 18, 1, 0);
    const c = calcularCiclo(CFG_21_20, instante);
    assert.equal(c.chave, '2026-12');
    assert.equal(estadoDoCiclo(c, instante, sp(2026, 12, 22, 10)), 'ATRASO');
    assert.equal(estadoDoCiclo(c, instante - 1, sp(2026, 12, 22, 10)), 'ABERTO');
  });

  it('Virada de ano (22/01/2027)', () => {
    const c = calcularCiclo(CFG_21_20, sp(2027, 1, 22, 9));
    assert.equal(c.chave, '2027-01');
    assert.equal(c.vigenciaInicio, '2026-12-21');
    assert.equal(c.vigenciaFim, '2027-01-20');
    assert.equal(fmt(c.prazoNf), '26/01/2027 18:00');
    assert.equal(fmt(c.fimJanelaAtraso), '31/01/2027 23:50');
    assert.equal(c.pagamento, '2027-02-10');
  });

  it('Mês de 30 dias (Nov/2026)', () => {
    const c = calcularCicloDoMes(CFG_21_20, 2026, 11);
    assert.equal(c.vigenciaInicio, '2026-10-21');
    assert.equal(c.vigenciaFim, '2026-11-20');
    assert.equal(fmt(c.fimJanelaAtraso), '30/11/2026 23:50');
  });

  it('Fevereiro bissexto (Fev/2028)', () => {
    const c = calcularCicloDoMes(CFG_21_20, 2028, 2);
    assert.equal(c.vigenciaInicio, '2028-01-21');
    assert.equal(c.vigenciaFim, '2028-02-20');
    assert.equal(fmt(c.fimJanelaAtraso), '29/02/2028 23:50');
  });

  it('Fevereiro comum (Fev/2027)', () => {
    const c = calcularCicloDoMes(CFG_21_20, 2027, 2);
    assert.equal(fmt(c.fimJanelaAtraso), '28/02/2027 23:50');
  });

  it('Mês fechado (01/03/2028)', () => {
    const c = calcularCiclo(CFG_FECHADO, sp(2028, 3, 1, 0, 0));
    assert.equal(c.chave, '2028-02');
    assert.equal(c.modelo, 'mes_fechado');
    assert.equal(c.vigenciaInicio, '2028-02-01');
    assert.equal(c.vigenciaFim, '2028-02-29');
    assert.equal(c.pagamento, '2028-03-15');
  });

  it('Fechado sem OK (05/01/2027): Dez/2026, depois da janela', () => {
    const instante = sp(2027, 1, 5, 10);
    const c = calcularCiclo(CFG_21_20, instante);
    assert.equal(c.chave, '2026-12');
    assert.equal(estadoDoCiclo(c, instante, null), 'FECHADO');
  });
});

describe('calcularCiclo — fronteiras', () => {
  it('ciclo operacional troca à meia-noite após o fim da vigência', () => {
    assert.equal(calcularCiclo(CFG_21_20, sp(2026, 12, 20, 23, 59, 59, 999)).chave, '2026-11');
    assert.equal(calcularCiclo(CFG_21_20, sp(2026, 12, 21, 0, 0)).chave, '2026-12');
  });

  it('mês fechado: último dia ainda é o ciclo anterior', () => {
    assert.equal(calcularCiclo(CFG_FECHADO, sp(2028, 2, 29, 23, 59)).chave, '2028-01');
  });

  it('sem OK: AGUARDANDO_RELATORIO até o fim da janela', () => {
    const c = calcularCiclo(CFG_21_20, sp(2026, 12, 21));
    assert.equal(estadoDoCiclo(c, sp(2026, 12, 21), null), 'AGUARDANDO_RELATORIO');
    assert.equal(estadoDoCiclo(c, sp(2026, 12, 31, 23, 50, 59, 999), null), 'AGUARDANDO_RELATORIO');
  });

  it('janela de atraso inclusiva no minuto (23:50:59,999 ainda é atraso)', () => {
    const c = calcularCicloDoMes(CFG_21_20, 2026, 12);
    const ok = sp(2026, 12, 22);
    assert.equal(estadoDoCiclo(c, sp(2026, 12, 31, 23, 50, 59, 999), ok), 'ATRASO');
    assert.equal(estadoDoCiclo(c, sp(2026, 12, 31, 23, 51), ok), 'FECHADO');
  });

  it('OK registrado depois do instante consultado não abre o ciclo', () => {
    const c = calcularCicloDoMes(CFG_21_20, 2026, 12);
    assert.equal(estadoDoCiclo(c, sp(2026, 12, 22), sp(2026, 12, 23)), 'AGUARDANDO_RELATORIO');
  });

  it('instante ainda dentro da vigência é erro de programação', () => {
    const c = calcularCicloDoMes(CFG_21_20, 2026, 12);
    assert.throws(() => estadoDoCiclo(c, sp(2026, 12, 20, 12), null), /em vigência/);
  });

  it('resultado é imutável e serializável (snapshot no OK)', () => {
    const c = calcularCicloDoMes(CFG_21_20, 2026, 12);
    assert.ok(Object.isFrozen(c));
    assert.deepEqual(JSON.parse(JSON.stringify(c)).prazoNf, c.prazoNf);
  });

  it('instante inválido é recusado', () => {
    assert.throws(() => calcularCiclo(CFG_21_20, '2026-12-26'), /Instante inválido/);
    assert.throws(() => calcularCiclo(CFG_21_20, NaN), /Instante inválido/);
  });
});

describe('normalizarConfigCronograma — config inválida nunca vira padrão', () => {
  const casos = [
    ['modelo desconhecido', { 'cronograma.modelo': 'quinzenal' }],
    ['chave ausente', { 'cronograma.prazo_nf_dias': undefined }],
    ['hora fora do formato', { 'cronograma.prazo_nf_hora': '18h' }],
    ['hora impossível', { 'cronograma.janela_atraso_hora': '24:00' }],
    ['inteiro com decimal', { 'cronograma.prazo_nf_dias': '6.5' }],
    ['e-mail no próprio minuto do prazo', { 'cronograma.email_no_prazo_minutos': '0' }],
    ['dia de pagamento 31', { 'cronograma.pagamento_dia': '31' }],
  ];
  casos.forEach(([nome, troca]) => {
    it(nome, () => {
      assert.throws(() => normalizar({ ...PARAMS_21_20, ...troca }), ehConfigError);
    });
  });

  it('aceita números vindos de getValues()', () => {
    const cfg = normalizar({ ...PARAMS_21_20, 'cronograma.prazo_nf_dias': 6, 'cronograma.pagamento_dia': 10 });
    assert.equal(cfg.prazoNfDias, 6);
  });

  it('marcos fora de ordem viram ConfigError no cálculo', () => {
    const janelaAntesDoEmail = normalizar({
      ...PARAMS_21_20, 'cronograma.janela_atraso_hora': '23:59', 'cronograma.email_atrasados_hora': '23:50',
    });
    assert.throws(() => calcularCicloDoMes(janelaAntesDoEmail, 2026, 12), ehConfigError);
    const relatorioDepoisDaNf = normalizar({ ...PARAMS_21_20, 'cronograma.prazo_relatorio_dias': '7' });
    assert.throws(() => calcularCicloDoMes(relatorioDepoisDaNf, 2026, 12), ehConfigError);
  });
});
