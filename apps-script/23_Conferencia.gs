/**
 * @file Conferência do relatório no servidor (spec §9).
 *
 * O navegador lê a planilha (adaptador do modelo da área) e manda o relatório normalizado.
 * Aqui, sem confiar em nada do que chegou:
 *  1. a estrutura é refeita campo a campo (tipos, tamanhos, datas, centavos inteiros);
 *  2. as somas são conferidas (Pega Plantão: total = Σ coluna K; Pega Plantão, v2 e v3:
 *     final = total ± ajustes manuais, com justificativa e só com `ajuste_manual` ligado;
 *     todos: total geral = Σ finais). No v1 os totais são os da planilha (E34/E35/E36); no v2/v3,
 *     o total do geral; divergências de recálculo viram aviso, vindas do navegador;
 *  3. cada nome do relatório é vinculado a um CPF do cadastro (regras de §9.5);
 *  4. os avisos e bloqueios são montados;
 *  5. o hash (SHA-256 do relatório refeito) amarra a conferência ao OK.
 * Funções puras, exceto onde indicado.
 */

/**
 * @readonly
 */
const LIMITES_RELATORIO = Object.freeze({
  PROFISSIONAIS: 500,
  LINHAS_DETALHE: 400,
  TEXTO: 300,
  JUSTIFICATIVA: 1000,
  AVISOS_NAVEGADOR: 300,
  CENTAVOS_MAX: 100000000000,
});

/**
 * Tipo de detalhe esperado por modelo: dias (v1 e individual do v2), plantões (Pega Plantão)
 * e resumo (v3, só o geral: uma linha com horas e valores, sem dias).
 */
const DETALHE_DO_MODELO = Object.freeze({
  v1_atual: 'dias', pega_plantao: 'plantoes', v2_geral_mais_individual: 'dias', v3_so_geral: 'resumo',
});

/**
 * @typedef {Object} ProfissionalRelatorio
 * @property {string} nomeNoRelatorio
 * @property {{tipo: string, linhas: Array<Record<string, unknown>>}} detalhe
 * @property {number} totalCentavos
 * @property {AjusteValor[]} ajustes
 * @property {{adicoes: string[], subtracoes: string[]}} justificativas
 * @property {number} valorFinalCentavos
 */

/**
 * @typedef {Object} RelatorioNormalizado
 * @property {string} modelo
 * @property {string} area
 * @property {string} vigenciaInicio  `AAAA-MM-DD`.
 * @property {string} vigenciaFim
 * @property {string} geradoEm
 * @property {ProfissionalRelatorio[]} profissionais
 * @property {number} totalGeralCentavos
 * @property {Array<{codigo: string, profissional: string, mensagem: string}>} avisos
 */

/**
 * @typedef {Object} AvisoConferencia
 * @property {string} codigo
 * @property {string} profissional  '' quando geral.
 * @property {string} mensagem
 */

/* ───────────────────────── Estrutura (pura) ───────────────────────── */

/**
 * @param {string} motivo
 * @returns {ErroPortal}
 */
const relatorioInvalido = (motivo) => new ErroPortal(CODIGOS_ERRO.RELATORIO_INVALIDO, motivo);

/**
 * @param {unknown} valor
 * @param {number} max
 * @returns {string}
 */
const textoLimpo = (valor, max) => normalizarEspacos(typeof valor === 'string' || typeof valor === 'number' ? valor : '')
  .slice(0, max);

/**
 * @param {unknown} valor
 * @param {string} rotulo
 * @param {boolean} [permitirNegativo]
 * @returns {number}
 */
const centavosValidos = (valor, rotulo, permitirNegativo = false) => {
  const ok = Number.isSafeInteger(valor) && Math.abs(valor) <= LIMITES_RELATORIO.CENTAVOS_MAX
    && (permitirNegativo || valor >= 0);
  if (!ok) throw relatorioInvalido(`${rotulo}: centavos inválidos`);
  return valor;
};

/**
 * @param {unknown} valor
 * @param {string} rotulo
 * @returns {string} `AAAA-MM-DD`.
 */
const dataIsoValida = (valor, rotulo) => {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw relatorioInvalido(`${rotulo}: data inválida`);
  const d = isoParaData(valor);
  const real = criarDataCivil(d.ano, d.mes, d.dia);
  if (dataParaIso(real) !== valor) throw relatorioInvalido(`${rotulo}: data inexistente`);
  return valor;
};

/**
 * @param {unknown} valor
 * @param {string} rotulo
 * @returns {number} Número finito ≥ 0.
 */
const numeroValido = (valor, rotulo) => {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > 100000) {
    throw relatorioInvalido(`${rotulo}: número inválido`);
  }
  return valor;
};

/**
 * Linha de detalhe do v1 (um dia).
 * @param {Record<string, unknown>} l
 * @param {string} rotulo
 * @returns {Record<string, unknown>}
 */
const linhaDia = (l, rotulo) => ({
  data: dataIsoValida(l.data, `${rotulo}.data`),
  diaSemana: textoLimpo(l.diaSemana, 20),
  horas: numeroValido(l.horas, `${rotulo}.horas`),
  valorHoraCentavos: centavosValidos(l.valorHoraCentavos, `${rotulo}.valorHora`),
  valorCentavos: centavosValidos(l.valorCentavos, `${rotulo}.valor`),
  destaque: l.destaque === true,
});

/**
 * Linha de detalhe do Pega Plantão (um plantão). A coluna L é só informativa; a coluna "Tipo"
 * da planilha é ignorada (não é aceita nem guardada).
 * @param {Record<string, unknown>} l
 * @param {string} rotulo
 * @returns {Record<string, unknown>}
 */
const linhaPlantao = (l, rotulo) => ({
  inicio: textoLimpo(l.inicio, 20),
  fim: textoLimpo(l.fim, 20),
  entrada: textoLimpo(l.entrada, 20),
  saida: textoLimpo(l.saida, 20),
  obsProfissional: textoLimpo(l.obsProfissional, LIMITES_RELATORIO.TEXTO),
  obsInterna: textoLimpo(l.obsInterna, LIMITES_RELATORIO.TEXTO),
  duracao: textoLimpo(l.duracao, 10),
  duracaoConsiderada: textoLimpo(l.duracaoConsiderada, 10),
  valorCentavos: centavosValidos(l.valorCentavos, `${rotulo}.valor`),
  valorConsideradoCentavos: centavosValidos(l.valorConsideradoCentavos, `${rotulo}.valorConsiderado`),
});

/**
 * Linha do resumo do v3 (o geral de um profissional).
 * @param {Record<string, unknown>} l
 * @param {string} rotulo
 * @returns {Record<string, unknown>}
 */
const linhaResumo = (l, rotulo) => ({
  horas: numeroValido(l.horas, `${rotulo}.horas`),
  valorHorasCentavos: centavosValidos(l.valorHorasCentavos, `${rotulo}.valorHoras`),
  valorMarketplaceCentavos: centavosValidos(l.valorMarketplaceCentavos, `${rotulo}.valorMarketplace`),
  atendimentos: numeroValido(l.atendimentos, `${rotulo}.atendimentos`),
  faltas: numeroValido(l.faltas, `${rotulo}.faltas`),
});

/** Leitor de linha por tipo de detalhe. */
const LEITORES_DETALHE = Object.freeze({ dias: linhaDia, plantoes: linhaPlantao, resumo: linhaResumo });

/**
 * @param {unknown} lista
 * @returns {string[]}
 */
const listaTextos = (lista) => (Array.isArray(lista) ? lista : [])
  .slice(0, 50)
  .map((t) => textoLimpo(t, LIMITES_RELATORIO.JUSTIFICATIVA))
  .filter(Boolean);

/**
 * @param {unknown} ajustes
 * @param {string} rotulo
 * @returns {AjusteValor[]}
 */
const ajustesValidos = (ajustes, rotulo) => {
  if (!Array.isArray(ajustes) || ajustes.length > 20) throw relatorioInvalido(`${rotulo}: ajustes inválidos`);
  return ajustes.map((a, i) => {
    if (a === null || typeof a !== 'object' || (a.sinal !== 1 && a.sinal !== -1)) {
      throw relatorioInvalido(`${rotulo}.ajustes[${i}]: sinal inválido`);
    }
    return {
      sinal: a.sinal,
      valorCentavos: centavosValidos(a.valorCentavos, `${rotulo}.ajustes[${i}]`),
      justificativa: textoLimpo(a.justificativa, LIMITES_RELATORIO.JUSTIFICATIVA),
    };
  });
};

/**
 * Refaz um profissional do relatório e confere as somas do modelo.
 * @param {Record<string, unknown>} p
 * @param {number} i
 * @param {string} modelo
 * @param {boolean} ajusteManual
 * @returns {ProfissionalRelatorio}
 */
const profissionalValido = (p, i, modelo, ajusteManual) => {
  const rotulo = `profissionais[${i}]`;
  if (p === null || typeof p !== 'object') throw relatorioInvalido(`${rotulo}: inválido`);
  const nome = textoLimpo(p.nomeNoRelatorio, 200);
  if (nome === '') throw relatorioInvalido(`${rotulo}: sem nome`);
  const detalhe = /** @type {{tipo?: unknown, linhas?: unknown}} */ (p.detalhe || {});
  const tipo = DETALHE_DO_MODELO[modelo];
  if (detalhe.tipo !== tipo || !Array.isArray(detalhe.linhas) || detalhe.linhas.length > LIMITES_RELATORIO.LINHAS_DETALHE) {
    throw relatorioInvalido(`${rotulo}: detalhe fora do modelo`);
  }
  if (tipo === 'resumo' && detalhe.linhas.length > 1) throw relatorioInvalido(`${rotulo}: resumo com mais de uma linha`);
  const linhas = detalhe.linhas.map((l, j) => LEITORES_DETALHE[tipo](
    /** @type {Record<string, unknown>} */ (l || {}),
    `${rotulo}.${tipo}[${j}]`,
  ));
  const totalCentavos = centavosValidos(p.totalCentavos, `${rotulo}.total`);
  const ajustes = ajustesValidos(p.ajustes, rotulo);
  const valorFinalCentavos = centavosValidos(p.valorFinalCentavos, `${rotulo}.final`);
  const justificativas = {
    adicoes: listaTextos(p.justificativas && p.justificativas.adicoes),
    subtracoes: listaTextos(p.justificativas && p.justificativas.subtracoes),
  };

  if (modelo === 'pega_plantao') {
    const soma = linhas.reduce((acc, l) => acc + /** @type {number} */ (l.valorCentavos), 0);
    if (soma !== totalCentavos) throw relatorioInvalido(`${rotulo}: total ≠ soma da coluna Valor`);
  }
  if (modelo !== 'v1_atual') {
    // Ajustes manuais (§9.3, §9.4, D14): só com a área ligada, sempre com justificativa, e o final fecha.
    if (!ajusteManual && ajustes.length > 0) throw relatorioInvalido(`${rotulo}: ajuste manual desligado na área`);
    if (ajustes.some((a) => a.justificativa === '' || a.valorCentavos === 0)) {
      throw relatorioInvalido(`${rotulo}: ajuste sem justificativa ou sem valor`);
    }
    const final = totalCentavos + ajustes.reduce((acc, a) => acc + (a.sinal * a.valorCentavos), 0);
    if (final !== valorFinalCentavos) throw relatorioInvalido(`${rotulo}: final ≠ total ± ajustes`);
  }
  return {
    nomeNoRelatorio: nome, detalhe: { tipo, linhas }, totalCentavos, ajustes, justificativas, valorFinalCentavos,
  };
};

/**
 * Refaz o relatório inteiro (forma canônica, base do hash).
 * @param {unknown} bruto
 * @param {string} area
 * @param {ConfigPortal} config
 * @returns {RelatorioNormalizado}
 * @throws {ErroPortal} RELATORIO_INVALIDO.
 */
const normalizarRelatorioRecebido = (bruto, area, config) => {
  if (bruto === null || typeof bruto !== 'object') throw relatorioInvalido('relatório ausente');
  const r = /** @type {Record<string, unknown>} */ (bruto);
  const configArea = config.areas[area];
  if (!configArea) throw relatorioInvalido('área sem configuração');
  if (r.modelo !== configArea.modeloRelatorio) throw relatorioInvalido('modelo diferente do configurado para a área');
  if (!Object.prototype.hasOwnProperty.call(DETALHE_DO_MODELO, configArea.modeloRelatorio)) {
    throw relatorioInvalido(`modelo ${configArea.modeloRelatorio} ainda não suportado`);
  }
  if (r.area !== area) throw relatorioInvalido('área do relatório diferente da escolhida');
  if (!Array.isArray(r.profissionais) || r.profissionais.length === 0
    || r.profissionais.length > LIMITES_RELATORIO.PROFISSIONAIS) {
    throw relatorioInvalido('lista de profissionais inválida');
  }
  const profissionais = r.profissionais.map((p, i) => profissionalValido(
    /** @type {Record<string, unknown>} */ (p),
    i,
    configArea.modeloRelatorio,
    configArea.ajusteManual,
  ));
  const nomes = new Set();
  profissionais.forEach((p) => {
    const n = normalizarNomeComparacao(p.nomeNoRelatorio);
    if (nomes.has(n)) throw relatorioInvalido(`nome repetido no relatório: ${p.nomeNoRelatorio}`);
    nomes.add(n);
  });
  const totalGeralCentavos = centavosValidos(r.totalGeralCentavos, 'totalGeral');
  const soma = profissionais.reduce((acc, p) => acc + p.valorFinalCentavos, 0);
  if (soma !== totalGeralCentavos) throw relatorioInvalido('total geral ≠ soma dos valores finais');
  const avisos = (Array.isArray(r.avisos) ? r.avisos : []).slice(0, LIMITES_RELATORIO.AVISOS_NAVEGADOR).map((a) => ({
    codigo: textoLimpo(a && a.codigo, 40).replace(/[^A-Z_]/g, '') || 'AVISO',
    profissional: textoLimpo(a && a.profissional, 200),
    mensagem: textoLimpo(a && a.mensagem, LIMITES_RELATORIO.TEXTO),
  }));
  return {
    modelo: configArea.modeloRelatorio,
    area,
    vigenciaInicio: dataIsoValida(r.vigenciaInicio, 'vigenciaInicio'),
    vigenciaFim: dataIsoValida(r.vigenciaFim, 'vigenciaFim'),
    geradoEm: textoLimpo(r.geradoEm, 60),
    profissionais,
    totalGeralCentavos,
    avisos,
  };
};

/**
 * Hash da forma canônica.
 * @param {RelatorioNormalizado} relatorio
 * @returns {string} 64 hex.
 */
const hashRelatorio = (relatorio) => bytesParaHex(sha256Bytes(utf8Bytes(JSON.stringify(relatorio))));

/* ───────────────────────── Vínculo (puro, §9.5) ───────────────────────── */

/**
 * @typedef {Object} PessoaDaArea
 * @property {string} cpf
 * @property {string} nome
 * @property {RegistroArea} registro
 */

/**
 * Pessoas de uma área do cadastro.
 * @param {IndiceCadastro} indice
 * @param {string} area
 * @returns {PessoaDaArea[]}
 */
const pessoasDaArea = (indice, area) => Object.keys(indice.pessoas).flatMap((cpf) => indice.pessoas[cpf].registros
  .filter((r) => r.area === area)
  .map((registro) => ({ cpf, nome: registro.nome, registro })));

/**
 * Regra 3 (v1, e também v2/v3, que trazem nome curto como "Alicia Rodrigues"): mesma primeira
 * palavra e todas as palavras do relatório como palavras inteiras do nome do cadastro.
 * @param {string} nomeAba
 * @param {string} nomeCadastro
 * @returns {boolean}
 */
const abaCasaComNome = (nomeAba, nomeCadastro) => {
  const aba = normalizarNomeComparacao(nomeAba).split(' ');
  const nome = normalizarNomeComparacao(nomeCadastro).split(' ');
  return aba[0] === nome[0] && aba.every((palavra) => nome.includes(palavra));
};

/**
 * Vincula cada nome do relatório a um CPF (ou null).
 * @param {string[]} nomesRelatorio
 * @param {string} area
 * @param {string} modelo
 * @param {PessoaDaArea[]} pessoas
 * @param {DeParaRelatorio[]} dePara
 * @returns {Array<string|null>} CPF por posição.
 */
const vincularNomes = (nomesRelatorio, area, modelo, pessoas, dePara) => {
  const porNome = new Map();
  pessoas.forEach((p) => {
    const n = normalizarNomeComparacao(p.nome);
    porNome.set(n, porNome.has(n) ? null : p.cpf);
  });
  const deParaArea = new Map(dePara.filter((d) => d.area === area)
    .map((d) => [normalizarNomeComparacao(d.nomeRelatorio), normalizarNomeComparacao(d.nomeCadastro)]));

  const candidatos = nomesRelatorio.map((nome) => {
    const n = normalizarNomeComparacao(nome);
    if (deParaArea.has(n)) return porNome.get(deParaArea.get(n)) || null;
    if (modelo !== 'pega_plantao') {
      const achados = pessoas.filter((p) => abaCasaComNome(nome, p.nome));
      return achados.length === 1 ? achados[0].cpf : null;
    }
    return porNome.get(n) || null;
  });
  const usos = candidatos.reduce((m, cpf) => (cpf ? m.set(cpf, (m.get(cpf) || 0) + 1) : m), new Map());
  return candidatos.map((cpf) => (cpf && usos.get(cpf) === 1 ? cpf : null));
};

/* ───────────────────────── Telefones (puro) ───────────────────────── */

/**
 * @typedef {Object} TelefoneDestino
 * @property {'D'|'E'} destino
 * @property {string} numero   Só dígitos ('' se a célula é texto).
 * @property {boolean} valido  10 ou 11 dígitos.
 * @property {boolean} fixo    10 dígitos.
 */

/**
 * Telefones que recebem WhatsApp, pela coluna F (Profissional / Contabilidade / Ambos).
 * Texto na coluna E ("Contabilidade nunca emite…") = sem número da contabilidade.
 * Com "Ambos" e o mesmo número nas duas colunas, sai uma mensagem só, para o profissional (o cliente
 * do AgendaZap é o telefone: um segundo agendamento trocaria o nome e o CPF dele pelos da contabilidade).
 * @param {RegistroArea} registro
 * @returns {TelefoneDestino[]}
 */
const telefonesDoRegistro = (registro) => {
  const lembrete = normalizarNomeComparacao(registro.lembrete);
  const destinos = [];
  if (lembrete === 'PROFISSIONAL' || lembrete === 'AMBOS' || lembrete === '') destinos.push(['D', registro.telefonePro]);
  const mesmoNumero = destinos.length > 0 && registro.telefoneContabilidade === registro.telefonePro;
  if ((lembrete === 'CONTABILIDADE' || lembrete === 'AMBOS') && registro.telefoneContabilidade !== '' && !mesmoNumero) {
    destinos.push(['E', registro.telefoneContabilidade]);
  }
  return destinos.map(([destino, numero]) => ({
    destino, numero, valido: numero.length === 10 || numero.length === 11, fixo: numero.length === 10,
  }));
};

/**
 * Aviso da conferência para um telefone (pura). 10 dígitos (fixo) só avisa no WhatsApp do
 * profissional (D): o da contabilidade (E) com 10 dígitos é comum e correto (WhatsApp Business em fixo).
 * @param {TelefoneDestino} t
 * @param {string} nome Nome no relatório.
 * @returns {AvisoConferencia|null}
 */
const avisoDoTelefone = (t, nome) => {
  if (!t.valido) return { codigo: 'TELEFONE_INVALIDO', profissional: nome, mensagem: `WhatsApp ${t.destino} inválido` };
  if (t.fixo && t.destino === 'D') {
    return { codigo: 'TELEFONE_FIXO', profissional: nome, mensagem: `WhatsApp ${t.destino} com 10 dígitos (fixo)` };
  }
  return null;
};

/**
 * Aviso para quem está em mais de uma área com código ou nascimento diferente entre as linhas (pura):
 * o login abre só as áreas em que a credencial confere, então as linhas precisam ser iguais.
 * @param {PessoaCadastro} pessoa
 * @param {RegistroArea} registro Da área do relatório.
 * @param {string} nome Nome no relatório.
 * @returns {AvisoConferencia|null}
 */
const avisoCredencialDiferente = (pessoa, registro, nome) => {
  const areas = pessoa.registros
    .filter((r) => r.nascimento !== registro.nascimento || r.codigo !== registro.codigo)
    .map((r) => r.area);
  if (areas.length === 0) return null;
  return {
    codigo: 'CREDENCIAL_DIFERENTE',
    profissional: nome,
    mensagem: `Também está em ${joinPtBr(areas)} com outro código ou nascimento: no login só uma das áreas vai aparecer. `
      + 'Deixe as linhas iguais no cadastro',
  };
};

/* ───────────────────────── Conferência ───────────────────────── */

/**
 * @typedef {Object} ResultadoConferencia
 * @property {string} hash
 * @property {RelatorioNormalizado} relatorio
 * @property {Array<string|null>} cpfs          Vínculo por posição.
 * @property {AvisoConferencia[]} avisos
 * @property {AvisoConferencia[]} bloqueios     Impedem o OK.
 * @property {CicloDaArea} ciclo
 */

/**
 * Confere o relatório contra o cadastro e o ciclo operacional. Lê só o que já veio no contexto.
 * @param {RelatorioNormalizado} relatorio
 * @param {IndiceCadastro} indice
 * @param {ConfigPortal} config
 * @param {CicloDaArea} ciclo
 * @returns {ResultadoConferencia}
 */
const conferirRelatorio = (relatorio, indice, config, ciclo) => {
  const { area, modelo } = relatorio;
  const pessoas = pessoasDaArea(indice, area);
  const cpfs = vincularNomes(relatorio.profissionais.map((p) => p.nomeNoRelatorio), area, modelo, pessoas, config.deParaRelatorio);
  /** @type {AvisoConferencia[]} */
  const avisos = [...relatorio.avisos];
  /** @type {AvisoConferencia[]} */
  const bloqueios = [];

  relatorio.profissionais.forEach((p, i) => {
    const nome = p.nomeNoRelatorio;
    if (cpfs[i] === null) avisos.push({ codigo: 'SEM_CADASTRO', profissional: nome, mensagem: 'Sem vínculo com o cadastro da área' });
    if (p.valorFinalCentavos === 0) avisos.push({ codigo: 'VALOR_ZERADO', profissional: nome, mensagem: 'Valor final R$ 0,00' });
    if (cpfs[i] === null) return;
    const pessoa = pessoas.find((x) => x.cpf === cpfs[i]);
    telefonesDoRegistro(pessoa.registro).forEach((t) => {
      const aviso = avisoDoTelefone(t, nome);
      if (aviso) avisos.push(aviso);
    });
    const credencial = avisoCredencialDiferente(buscarPessoa(indice, pessoa.cpf), pessoa.registro, nome);
    if (credencial) avisos.push(credencial);
  });
  const vinculados = new Set(cpfs.filter(Boolean));
  pessoas.filter((p) => !vinculados.has(p.cpf)).forEach((p) => avisos.push({
    codigo: 'FORA_DO_RELATORIO', profissional: p.nome, mensagem: 'Cadastrado na área e fora do relatório',
  }));

  const vigenciaIgual = relatorio.vigenciaInicio === ciclo.marcos.vigenciaInicio && relatorio.vigenciaFim === ciclo.marcos.vigenciaFim;
  if (!vigenciaIgual) {
    const item = {
      codigo: 'VIGENCIA_DIFERENTE',
      profissional: '',
      mensagem: `Vigência do arquivo (${formatarDataCivil(relatorio.vigenciaInicio)} a ${formatarDataCivil(relatorio.vigenciaFim)}) `
        + `diferente do ciclo ${ciclo.marcos.mesReferencia.nome}/${ciclo.marcos.mesReferencia.ano}`,
    };
    (modelo === 'pega_plantao' ? bloqueios : avisos).push(item);
  }
  if (ciclo.estado === ESTADOS_CICLO.FECHADO) {
    bloqueios.push({ codigo: 'CICLO_FECHADO', profissional: '', mensagem: 'A janela deste ciclo já terminou' });
  }
  return {
    hash: hashRelatorio(relatorio), relatorio, cpfs, avisos, bloqueios, ciclo,
  };
};

/**
 * Resposta da conferência para a tela da gestão.
 * @param {ResultadoConferencia} r
 * @param {IndiceCadastro} indice
 * @returns {Record<string, unknown>}
 */
const conferenciaParaTela = (r, indice) => ({
  hash: r.hash,
  area: r.relatorio.area,
  modelo: r.relatorio.modelo,
  vigencia: `${formatarDataCivil(r.relatorio.vigenciaInicio)} a ${formatarDataCivil(r.relatorio.vigenciaFim)}`,
  ciclo: cicloPublico(r.ciclo),
  estadoCiclo: r.ciclo.estado,
  totalGeralCentavos: r.relatorio.totalGeralCentavos,
  quantidade: r.relatorio.profissionais.length,
  linhasDetalhe: r.relatorio.profissionais.reduce((acc, p) => acc + p.detalhe.linhas.length, 0),
  profissionais: r.relatorio.profissionais.map((p, i) => {
    const pessoa = r.cpfs[i] ? buscarPessoa(indice, r.cpfs[i]) : null;
    const registro = pessoa ? pessoa.registros.find((x) => x.area === r.relatorio.area) : null;
    return {
      nomeNoRelatorio: p.nomeNoRelatorio,
      nomeCadastro: registro ? registro.nome : '',
      totalCentavos: p.totalCentavos,
      ajustes: p.ajustes,
      valorFinalCentavos: p.valorFinalCentavos,
      linhas: p.detalhe.linhas.length,
    };
  }),
  avisos: r.avisos,
  bloqueios: r.bloqueios,
});
