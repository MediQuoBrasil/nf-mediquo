/**
 * @file Rodadas de WhatsApp e o enviador da fila (spec §12.4).
 *
 * | Quando                                             | Atendente     | Para quem               |
 * | No OK                                              | NF Disponível | valor > 0               |
 * | Diárias, do dia seguinte ao OK até o dia do prazo  | NF Disponível | sem NF aceita           |
 * | Dia do prazo, nos `fila.critico_horarios`          | NF Crítico    | sem NF aceita           |
 * Gatilhos: `agendarRodadas` a cada 10 min (idempotente) e `enviarFila` a cada minuto
 * (até `fila.por_minuto` envios, 30 s entre eles, ritmo global guardado em Script Properties).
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
 * @returns {Array<{cpf: string, destino: 'D'|'E'}>}
 */
const destinatariosDaRodada = (config, indice, area, valores, comNf) => {
  const elegiveis = [...valores.values()].filter((v) => v.valorFinalCentavos > 0 && !comNf.has(v.cpf));
  if (!config.teste.ativo) {
    return elegiveis.flatMap((v) => {
      const pessoa = buscarPessoa(indice, v.cpf);
      const registro = pessoa ? pessoa.registros.find((r) => r.area === area) : null;
      return registro ? telefonesDoRegistro(registro).map((t) => ({ cpf: v.cpf, destino: t.destino })) : [];
    });
  }
  const permitidos = cpfsPermitidosNoTeste(indice);
  const daArea = elegiveis.filter((v) => permitidos.has(v.cpf)).map((v) => v.cpf);
  const extras = [...permitidos].filter((cpf) => !valores.has(cpf) && !comNf.has(cpf));
  return [...daArea, ...extras].map((cpf) => ({ cpf, destino: 'D' }));
};

/**
 * Rodada "NF Disponível" do OK. Chamar dentro do lock.
 * @param {ConfigPortal} config
 * @param {IndiceCadastro} indice
 * @param {RegistroCiclo} registro
 * @param {number} instante
 * @returns {number}
 */
const criarRodadaOk = (config, indice, registro, instante) => {
  const valores = valoresDoCiclo(config, registro.chave, registro.versao, { semCache: true });
  return incluirRodada(config, {
    ciclo: registro.chave,
    area: registro.area,
    tipo: TIPOS_FILA.DISPONIVEL,
    rodada: 'OK',
    prioridade: PRIORIDADES_FILA.OK,
    validoAte: registro.marcos.prazoNf + UM_MINUTO_MS - 1,
    destinatarios: destinatariosDaRodada(config, indice, registro.area, valores, nfsAceitasDoCiclo(config, registro.chave)),
  }, instante);
};

/**
 * Rodadas vencidas de um ciclo aberto (puro): diária e críticas do dia, no relógio do ciclo.
 * @param {ConfigPortal} config
 * @param {Ciclo} marcos
 * @param {number} okEmCiclo   OK no relógio do ciclo.
 * @param {number} instanteCiclo
 * @returns {Array<{tipo: string, rodada: string, prioridade: number}>}
 */
const rodadasVencidas = (config, marcos, okEmCiclo, instanteCiclo) => {
  if (!estaAteOMinuto(instanteCiclo, marcos.prazoNf)) return [];
  const agora = partesLocais(instanteCiclo);
  const hoje = { ano: agora.ano, mes: agora.mes, dia: agora.dia };
  const ok = partesLocais(okEmCiclo);
  const prazo = partesLocais(marcos.prazoNf);
  const diaPrazo = { ano: prazo.ano, mes: prazo.mes, dia: prazo.dia };
  const hojeIso = dataParaIso(hoje);
  const rodadas = [];
  const depoisDoOk = compararDatas(hoje, { ano: ok.ano, mes: ok.mes, dia: ok.dia }) > 0;
  if (depoisDoOk && compararDatas(hoje, diaPrazo) <= 0 && instanteCiclo >= localParaInstante(hoje, config.fila.inicioDiario)) {
    rodadas.push({ tipo: TIPOS_FILA.DISPONIVEL, rodada: `DIARIO-${hojeIso}`, prioridade: PRIORIDADES_FILA.DIARIO });
  }
  if (compararDatas(hoje, diaPrazo) === 0) {
    config.fila.criticoHorarios.forEach((h) => {
      const marco = localParaInstante(hoje, h);
      if (instanteCiclo >= marco && marco < marcos.prazoNf && marco > okEmCiclo) {
        rodadas.push({
          tipo: TIPOS_FILA.CRITICO,
          rodada: `CRITICO-${hojeIso}T${doisDigitos(h.hora)}:${doisDigitos(h.minuto)}`,
          prioridade: PRIORIDADES_FILA.CRITICO,
        });
      }
    });
  }
  return rodadas;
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
 * Separa os próximos itens a enviar (marca ENVIANDO). Dentro do lock.
 * @param {ConfigPortal} config
 * @param {number} agora
 * @returns {{itens: ItemFila[], vazia: boolean}}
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
  const ultimo = Number(props.getProperty(FILA.PROP_ULTIMO_ENVIO)) || 0;
  const vagas = agora - ultimo < FILA.INTERVALO_MS ? 0 : config.fila.porMinuto;
  const itens = elegiveis.slice(0, vagas).map((i) => ({ ...i, situacao: SITUACOES_FILA.ENVIANDO, proximaTentativa: agora }));
  regravarItensFila(config, itens);
  if (itens.length > 0) props.setProperty(FILA.PROP_ULTIMO_ENVIO, String(agora + ((itens.length - 1) * FILA.INTERVALO_MS)));
  return { itens, vazia: prontos.length === 0 };
});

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
  return telefone ? { nome: registro.nome, numero: telefone.numero } : null;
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
    return { ...item, situacao: SITUACOES_FILA.ERRO, ultimoErro: 'telefone inválido ou ausente' };
  }
  const atendente = item.tipo === TIPOS_FILA.CRITICO ? config.agendazap.atendentes.critico : config.agendazap.atendentes.disponivel;
  const recusados = new Set();
  let ultimo = { resultado: RESULTADOS_AZ.HORARIO, motivo: 'sem horário disponível' };
  for (let tentativa = 0; tentativa < AGENDAZAP.TENTATIVAS_HORARIO && ultimo.resultado === RESULTADOS_AZ.HORARIO; tentativa += 1) {
    const dataHora = proximoHorario(config, atendente, agora, memoria, recusados);
    if (dataHora === null) break;
    ultimo = criarAgendamentoAz(config, {
      chave: item.chave, atendente, dataHora, nome: contato.nome, telefone: `55${numero}`, cpf: item.cpf,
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
    ...item, situacao: SITUACOES_FILA.ERRO, tentativas, ultimoErro: ultimo.motivo,
  };
};

/**
 * Gatilho (1 min): envia até `fila.por_minuto` itens, 30 s entre eles.
 * @returns {void}
 */
const enviarFila = () => {
  if (cacheLerJson(FILA.CACHE_VAZIA) !== null) return;
  const config = obterConfig();
  const agora = Date.now();
  const { itens, vazia } = reservarItensFila(config, agora);
  if (vazia) {
    cacheGravarJson(FILA.CACHE_VAZIA, true, 600);
    return;
  }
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
    if (i > 0) Utilities.sleep(FILA.INTERVALO_MS);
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
  });
};
