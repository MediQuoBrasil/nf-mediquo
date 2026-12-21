/**
 * @file Rodadas de WhatsApp e o enviador da fila (spec §12.4).
 *
 * | Quando                                             | Atendente     | Para quem               |
 * | No OK                                              | NF Disponível | valor > 0               |
 * | Diárias, do dia seguinte ao OK até o dia do prazo  | NF Disponível | sem NF aceita           |
 * | Dia do prazo, nos `fila.critico_horarios`          | NF Crítico    | sem NF aceita           |
 * Gatilhos: `agendarRodadas` a cada 10 min (idempotente) e `enviarFila` a cada minuto, num gatilho
 * só dele (até `fila.por_minuto` envios, 30 s entre eles, numa escala global de horários guardada
 * em Script Properties: a execução espera a vez em vez de pular o minuto).
 * Datas das rodadas seguem o relógio do ciclo; o `data_hora` do AgendaZap, o relógio real.
 * Modo teste: ver 07_ModoTeste.gs (só a aba Gestão, só o número da coluna D).
 */

/**
 * Destinatários de uma rodada.
 * @param {ConfigPortal} config
 * @param {IndiceCadastro} indice
 * @param {string} area
 * @param {Map<string, RegistroValor>} valores
 * @param {Set<string>} comNf CPFs com NF aceita.
 * @param {Set<string>|null} [apenas] Só estes CPFs (reenvio da planilha: quem entrou ou mudou de valor).
 * @returns {Array<{cpf: string, destino: 'D'|'E'}>}
 */
const destinatariosDaRodada = (config, indice, area, valores, comNf, apenas = null) => {
  const elegiveis = [...valores.values()]
    .filter((v) => v.valorFinalCentavos > 0 && !comNf.has(v.cpf) && (apenas === null || apenas.has(v.cpf)));
  if (!config.teste.ativo) {
    return elegiveis.flatMap((v) => {
      const pessoa = buscarPessoa(indice, v.cpf);
      const registro = pessoa ? pessoa.registros.find((r) => r.area === area) : null;
      return registro ? telefonesDoRegistro(registro).map((t) => ({ cpf: v.cpf, destino: t.destino })) : [];
    });
  }
  const permitidos = cpfsPermitidosNoTeste(indice);
  const daArea = elegiveis.filter((v) => permitidos.has(v.cpf)).map((v) => v.cpf);
  const extras = apenas === null ? [...permitidos].filter((cpf) => !valores.has(cpf) && !comNf.has(cpf)) : [];
  return [...daArea, ...extras].map((cpf) => ({ cpf, destino: 'D' }));
};

/**
 * CPFs que entraram no relatório ou mudaram de valor de uma versão para a outra (puro).
 * @param {Map<string, RegistroValor>} antes
 * @param {Map<string, RegistroValor>} depois
 * @returns {Set<string>}
 */
const cpfsNovosOuAlterados = (antes, depois) => new Set([...depois.values()]
  .filter((v) => !antes.has(v.cpf) || antes.get(v.cpf).valorFinalCentavos !== v.valorFinalCentavos)
  .map((v) => v.cpf));

/**
 * Rodada "NF Disponível" do OK. Chamar dentro do lock.
 * Versão 1: todos com valor. Reenvio (versão > 1): só quem entrou no relatório ou mudou
 * de valor (rodada `OK-v{n}`); os demais seguem com os diários.
 * @param {ConfigPortal} config
 * @param {IndiceCadastro} indice
 * @param {RegistroCiclo} registro
 * @param {number} instante
 * @returns {number}
 */
const criarRodadaOk = (config, indice, registro, instante) => {
  const valores = valoresDoCiclo(config, registro.chave, registro.versao, { semCache: true });
  const apenas = registro.versao === 1
    ? null
    : cpfsNovosOuAlterados(valoresDoCiclo(config, registro.chave, registro.versao - 1, { semCache: true }), valores);
  if (apenas !== null && apenas.size === 0) return 0;
  return incluirRodada(config, {
    ciclo: registro.chave,
    area: registro.area,
    tipo: TIPOS_FILA.DISPONIVEL,
    rodada: registro.versao === 1 ? 'OK' : `OK-v${registro.versao}`,
    prioridade: PRIORIDADES_FILA.OK,
    validoAte: registro.marcos.prazoNf + UM_MINUTO_MS - 1,
    destinatarios: destinatariosDaRodada(config, indice, registro.area, valores, nfsAceitasDoCiclo(config, registro.chave), apenas),
  }, instante);
};

/**
 * Horários da fila do ciclo: os congelados no primeiro OK (`marcos.fila`) ou, em ciclo
 * publicado antes deste campo existir, os da config atual.
 * @param {ConfigPortal} config
 * @param {Ciclo & {fila?: {inicioDiario: HoraMinuto, criticoHorarios: HoraMinuto[]}}} marcos
 * @returns {{inicioDiario: HoraMinuto, criticoHorarios: HoraMinuto[]}}
 */
const horariosDaFila = (config, marcos) => marcos.fila || config.fila;

/**
 * Rodadas vencidas de um ciclo aberto (puro): diária ou crítica do dia, no relógio do ciclo.
 * Gatilho atrasado (casos de borda): só a rodada mais recente já vencida é devolvida —
 * no dia do prazo, se algum horário crítico já passou, sai só o último crítico (sem a diária
 * e sem os críticos anteriores), para a pessoa não receber duas mensagens seguidas.
 * Nada depois do prazo da NF.
 * @param {{fila: {inicioDiario: HoraMinuto, criticoHorarios: HoraMinuto[]}}} config Só a fila é usada.
 * @param {Ciclo} marcos
 * @param {number} okEmCiclo   OK no relógio do ciclo.
 * @param {number} instanteCiclo
 * @returns {Array<{tipo: string, rodada: string, prioridade: number}>}
 */
const rodadasVencidas = (config, marcos, okEmCiclo, instanteCiclo) => {
  if (!estaAteOMinuto(instanteCiclo, marcos.prazoNf)) return [];
  const fila = horariosDaFila(config, marcos);
  const agora = partesLocais(instanteCiclo);
  const hoje = { ano: agora.ano, mes: agora.mes, dia: agora.dia };
  const ok = partesLocais(okEmCiclo);
  const prazo = partesLocais(marcos.prazoNf);
  const diaPrazo = { ano: prazo.ano, mes: prazo.mes, dia: prazo.dia };
  const hojeIso = dataParaIso(hoje);
  if (compararDatas(hoje, diaPrazo) === 0) {
    const criticos = fila.criticoHorarios
      .map((h) => ({ h, marco: localParaInstante(hoje, h) }))
      .filter((x) => instanteCiclo >= x.marco && x.marco < marcos.prazoNf && x.marco > okEmCiclo)
      .sort((a, b) => b.marco - a.marco);
    if (criticos.length > 0) {
      const { h } = criticos[0];
      return [{
        tipo: TIPOS_FILA.CRITICO,
        rodada: `CRITICO-${hojeIso}T${doisDigitos(h.hora)}:${doisDigitos(h.minuto)}`,
        prioridade: PRIORIDADES_FILA.CRITICO,
      }];
    }
  }
  const depoisDoOk = compararDatas(hoje, { ano: ok.ano, mes: ok.mes, dia: ok.dia }) > 0;
  if (depoisDoOk && compararDatas(hoje, diaPrazo) <= 0 && instanteCiclo >= localParaInstante(hoje, fila.inicioDiario)) {
    return [{ tipo: TIPOS_FILA.DISPONIVEL, rodada: `DIARIO-${hojeIso}`, prioridade: PRIORIDADES_FILA.DIARIO }];
  }
  return [];
};

/**
 * Gatilho (10 min): cria as rodadas vencidas de cada área com ciclo aberto.
 * @returns {void}
 */
const agendarRodadas = () => {
  const config = obterConfig();
  const instante = Date.now();
  const instanteCiclo = instanteDoCiclo(config, instante);
  const registros = lerCiclos(config);
  const abertos = config.listaAreas
    .map((area) => cicloDaArea(config, area, instanteCiclo, registros))
    .filter((c) => c.publicado && c.estado === ESTADOS_CICLO.ABERTO);
  const planos = abertos.map((c) => ({
    c, rodadas: rodadasVencidas(config, c.marcos, instanteDoCiclo(config, c.registro.okEm), instanteCiclo),
  })).filter((p) => p.rodadas.length > 0);
  if (planos.length === 0) return;
  const existentes = new Set(lerFila(config).map((i) => `${i.ciclo}|${i.rodada}`));
  const faltam = planos.map((p) => ({ ...p, rodadas: p.rodadas.filter((r) => !existentes.has(`${p.c.chave}|${r.rodada}`)) }))
    .filter((p) => p.rodadas.length > 0);
  if (faltam.length === 0) return;
  const indice = obterIndiceCadastro(config);
  comLockDoScript('fila.rodadas', () => {
    const nfs = lerNfs(config);
    faltam.forEach(({ c, rodadas }) => {
      const valores = valoresDoCiclo(config, c.chave, c.registro.versao, { semCache: true });
      const destinatarios = destinatariosDaRodada(config, indice, c.registro.area, valores, nfsAceitasDoCiclo(config, c.chave, nfs));
      rodadas.forEach((r) => incluirRodada(config, {
        ciclo: c.chave, area: c.registro.area, ...r, validoAte: c.marcos.prazoNf + UM_MINUTO_MS - 1, destinatarios,
      }, instante));
    });
  });
};

/* ───────────────────────── Enviador ───────────────────────── */

/**
 * Horários de envio desta execução (puro). Os envios ficam a `FILA.INTERVALO_MS` uns dos
 * outros numa escala global: o primeiro sai em `max(agora, último + intervalo)`. Assim um
 * gatilho que dispara alguns segundos antes do previsto espera a vez, em vez de perder o minuto.
 * Se a vez estiver a mais de `FILA.ESPERA_MAX_MS` (outra execução já reservou), não há vagas.
 * @param {number} agora
 * @param {number} ultimo Horário do último envio reservado (0 = nenhum).
 * @param {number} porExecucao `fila.por_minuto`.
 * @returns {number[]} Instantes dos envios (vazio = deixar para a próxima execução).
 */
const horariosDeEnvio = (agora, ultimo, porExecucao) => {
  const primeiro = Math.max(agora, ultimo + FILA.INTERVALO_MS);
  if (primeiro - agora > FILA.ESPERA_MAX_MS) return [];
  return Array.from({ length: porExecucao }, (_, i) => primeiro + (i * FILA.INTERVALO_MS));
};

/**
 * Separa os próximos itens a enviar (marca ENVIANDO) e seus horários. Dentro do lock.
 * @param {ConfigPortal} config
 * @param {number} agora
 * @returns {{itens: ItemFila[], horarios: number[], vazia: boolean}}
 */
const reservarItensFila = (config, agora) => comLockDoScript('fila.reservar', () => {
  const todos = lerFila(config);
  const prontos = todos
    .map((i) => (i.situacao === SITUACOES_FILA.ENVIANDO && agora - i.proximaTentativa > FILA.ENVIANDO_PARADO_MS
      ? { ...i, situacao: SITUACOES_FILA.PENDENTE } : i))
    .filter((i) => i.situacao === SITUACOES_FILA.PENDENTE);
  const elegiveis = prontos.filter((i) => i.proximaTentativa <= agora)
    .sort((a, b) => (b.prioridade - a.prioridade) || (a.criadoEm - b.criadoEm) || (a.linha - b.linha));
  const props = PropertiesService.getScriptProperties();
  const horarios = horariosDeEnvio(agora, Number(props.getProperty(FILA.PROP_ULTIMO_ENVIO)) || 0, config.fila.porMinuto);
  const itens = elegiveis.slice(0, horarios.length).map((i) => ({ ...i, situacao: SITUACOES_FILA.ENVIANDO, proximaTentativa: agora }));
  regravarItensFila(config, itens);
  if (itens.length > 0) props.setProperty(FILA.PROP_ULTIMO_ENVIO, String(horarios[itens.length - 1]));
  return { itens, horarios, vazia: prontos.length === 0 };
});

/** Prefixo do nome da contabilidade no AgendaZap ("Contabilidade - {nome do profissional}"). */
const PREFIXO_CONTABILIDADE = 'Contabilidade - ';

/**
 * Nome e telefone de quem recebe (cadastro lido na hora).
 * @param {ConfigPortal} config
 * @param {IndiceCadastro} indice
 * @param {ItemFila} item
 * @returns {{nome: string, numero: string}|null}
 */
const contatoDoItem = (config, indice, item) => {
  const pessoa = buscarPessoa(indice, item.cpf);
  if (!pessoa) return null;
  const registro = pessoa.registros.find((r) => r.area === item.area);
  if (config.teste.ativo) {
    if (!pessoa.gestao) return null;
    return { nome: registro ? registro.nome : pessoa.gestao.nome, numero: registro ? registro.telefonePro : pessoa.gestao.telefonePro };
  }
  if (!registro) return null;
  const telefone = telefonesDoRegistro(registro).find((t) => t.destino === item.destino);
  if (!telefone) return null;
  return { nome: item.destino === 'E' ? `${PREFIXO_CONTABILIDADE}${registro.nome}` : registro.nome, numero: telefone.numero };
};

/**
 * Motivo para descartar antes de enviar ('' = pode enviar).
 * @param {ConfigPortal} config
 * @param {ItemFila} item
 * @param {{comNf: Map<string, Set<string>>, valores: Map<string, Map<string, RegistroValor>>, permitidos: Set<string>}} estado
 * @param {number} instanteCiclo
 * @returns {string}
 */
const motivoDescarte = (config, item, estado, instanteCiclo) => {
  if (instanteCiclo > item.validoAte) return 'passou do prazo';
  if ((estado.comNf.get(item.ciclo) || new Set()).has(item.cpf)) return 'NF aceita';
  const noRelatorio = (estado.valores.get(item.ciclo) || new Map()).get(item.cpf);
  const extraTeste = config.teste.ativo && estado.permitidos.has(item.cpf);
  if (config.teste.ativo && !estado.permitidos.has(item.cpf)) return 'fora da lista do modo teste';
  if ((!noRelatorio || noRelatorio.valorFinalCentavos === 0) && !extraTeste) return 'fora do relatório';
  return '';
};

/**
 * Envia um item e devolve o item atualizado.
 * Contabilidade (destino E): CPF fictício do telefone dela, nunca o do profissional. Se o AgendaZap
 * já tiver esse CPF em outro cliente, tenta a variação seguinte (com outra `Idempotency-Key`).
 * @param {ConfigPortal} config
 * @param {IndiceCadastro} indice
 * @param {ItemFila} item
 * @param {Map<string, string[]>} memoria
 * @param {number} agora
 * @returns {ItemFila}
 */
const enviarItemFila = (config, indice, item, memoria, agora) => {
  const contato = contatoDoItem(config, indice, item);
  const numero = contato ? contato.numero : '';
  if (!contato || (numero.length !== 10 && numero.length !== 11)) {
    return {
      ...item,
      situacao: SITUACOES_FILA.ERRO,
      ultimoErro: 'telefone inválido ou ausente',
      telefoneTentativa: numero,
      nomeTentativa: contato ? contato.nome : '',
    };
  }
  const atendente = item.tipo === TIPOS_FILA.CRITICO ? config.agendazap.atendentes.critico : config.agendazap.atendentes.disponivel;
  const daContabilidade = item.destino === 'E';
  const chave = chaveIdempotenciaDoItem(item);
  const recusados = new Set();
  let variacaoCpf = 0;
  const podeRepetir = (resultado) => resultado === RESULTADOS_AZ.HORARIO
    || (daContabilidade && resultado === RESULTADOS_AZ.CPF_REPETIDO);
  let ultimo = { resultado: RESULTADOS_AZ.HORARIO, motivo: 'sem horário disponível' };
  for (let tentativa = 0; tentativa < AGENDAZAP.TENTATIVAS_HORARIO && podeRepetir(ultimo.resultado); tentativa += 1) {
    const dataHora = proximoHorario(config, atendente, agora, memoria, recusados);
    if (dataHora === null) break;
    ultimo = criarAgendamentoAz(config, {
      chave: daContabilidade ? `${chave}|cf${variacaoCpf}` : chave,
      atendente,
      dataHora,
      nome: contato.nome,
      telefone: `55${numero}`,
      cpf: daContabilidade ? cpfFicticio(numero, variacaoCpf) : item.cpf,
    });
    if (ultimo.resultado === RESULTADOS_AZ.SUCESSO) {
      return {
        ...item, situacao: SITUACOES_FILA.ENVIADO, dataHora, azId: ultimo.id, azHash: ultimo.hash, ultimoErro: '', tentativas: item.tentativas + 1,
      };
    }
    if (ultimo.resultado === RESULTADOS_AZ.HORARIO) {
      recusados.add(dataHora);
      memoria.clear();
    }
    if (ultimo.resultado === RESULTADOS_AZ.CPF_REPETIDO) variacaoCpf += 1;
  }
  const tentativas = item.tentativas + 1;
  if (ultimo.resultado === RESULTADOS_AZ.TRANSITORIO && tentativas < FILA.MAX_TENTATIVAS) {
    return {
      ...item,
      situacao: SITUACOES_FILA.PENDENTE,
      tentativas,
      ultimoErro: ultimo.motivo,
      proximaTentativa: agora + (FILA.ESPERAS_MIN[tentativas - 1] * UM_MINUTO_MS),
    };
  }
  return {
    ...item,
    situacao: SITUACOES_FILA.ERRO,
    tentativas,
    ultimoErro: ultimo.motivo,
    telefoneTentativa: `55${numero}`,
    nomeTentativa: contato.nome,
  };
};

/**
 * Gatilho (1 min, só dele): envia até `fila.por_minuto` itens, cada um no seu horário da escala.
 * @returns {void}
 */
const enviarFila = () => {
  if (cacheLerJson(FILA.CACHE_VAZIA) !== null) return;
  const config = obterConfig();
  const agora = Date.now();
  const { itens, horarios, vazia } = reservarItensFila(config, agora);
  if (vazia) {
    cacheGravarJson(FILA.CACHE_VAZIA, true, 600);
    return;
  }
  logTecnico('info', 'fila', 'envios reservados', { itens: itens.length, esperaMs: itens.length > 0 ? horarios[0] - agora : null });
  if (itens.length === 0) return;
  const indice = obterIndiceCadastro(config);
  const nfs = lerNfs(config);
  const todos = lerTodosValores(config);
  const registros = lerCiclos(config);
  const ciclos = [...new Set(itens.map((i) => i.ciclo))];
  const estado = {
    comNf: new Map(ciclos.map((c) => [c, nfsAceitasDoCiclo(config, c, nfs)])),
    valores: new Map(ciclos.map((c) => [c, registros.has(c) ? valoresDoCiclo(config, c, registros.get(c).versao, { todos }) : new Map()])),
    permitidos: cpfsPermitidosNoTeste(indice),
  };
  const memoria = new Map();
  itens.forEach((item, i) => {
    const espera = horarios[i] - Date.now();
    if (espera > 0) Utilities.sleep(espera);
    const momento = Date.now();
    let final;
    try {
      const motivo = motivoDescarte(config, item, estado, instanteDoCiclo(config, momento));
      final = motivo ? { ...item, situacao: SITUACOES_FILA.DESCARTADO, ultimoErro: motivo } : enviarItemFila(config, indice, item, memoria, momento);
    } catch (erro) {
      logErroTecnico('fila', 'falha ao enviar item', erro, { chave: item.chave });
      final = erro instanceof ConfigError
        ? {
          ...item, situacao: SITUACOES_FILA.PENDENTE, ultimoErro: `config: ${erro.message}`, proximaTentativa: momento + (10 * UM_MINUTO_MS),
        }
        : {
          ...item,
          situacao: item.tentativas + 1 >= FILA.MAX_TENTATIVAS ? SITUACOES_FILA.ERRO : SITUACOES_FILA.PENDENTE,
          tentativas: item.tentativas + 1,
          ultimoErro: motivoDoErro(erro),
          proximaTentativa: momento + UM_MINUTO_MS,
        };
      if (erro instanceof ConfigError) alertarAdmin(config, 'Fila de WhatsApp parada', `Configuração do AgendaZap inválida: ${erro.message}`);
    }
    regravarItensFila(config, [final]);
    logTecnico('info', 'fila', 'item processado', { situacao: final.situacao, tentativas: final.tentativas, ms: Date.now() - momento });
  });
};
