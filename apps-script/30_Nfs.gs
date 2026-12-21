/**
 * @file Upload da NF (spec §8.3, §10, D1).
 *
 * O navegador lê o PDF, roda as 5 frentes e manda o veredito com os metadados e o arquivo.
 * Aqui (sob lock) só se decide o que depende do estado (`decidirEnvioNf`, pura): trava, ciclo aberto
 * no instante do recebimento, valor > 0, NF já aceita, NF repetida e se o valor que o navegador usou
 * na 5ª frente ainda é o publicado (reenvio da planilha no meio do caminho → recusa sem travar).
 * O veredito do navegador é registrado como veio (risco assumido, §15).
 * Ordem: Drive → planilha. Se a planilha falhar, o arquivo vai para `_orfaos/`.
 * Falha de sistema nunca quarentena nem trava: só `Log_Falhas_Sistema` e "tente novamente".
 *
 * Na quarentena também guarda o detalhe dos erros (coluna `Erros (JSON)`), que o painel mostra
 * até a NF cancelada chegar. É só exibição: vem do navegador, é validado no formato e não decide nada.
 *
 * Ações: `prof.nf` (envio), `prof.registrarRecusa` (recusa feita no navegador, só log),
 * `sistema.registrarFalha` (falha de leitura/biblioteca no navegador, só log).
 */

/**
 * @readonly
 * @enum {string}
 */
const SITUACOES_NF = Object.freeze({
  ACEITA: 'ACEITA',
  QUARENTENA: 'QUARENTENA',
  CANCELADA: 'CANCELADA',
});

/** Frentes de validação (nomes usados no log e na tela). */
const FRENTES_NF = Object.freeze(['Tomador', 'Competência', 'Impostos', 'ISS', 'Valor']);

/** Maior PDF aceito (D8). */
const MAX_BYTES_NF = 4 * 1024 * 1024;

/**
 * @typedef {Object} RegistroNf
 * @property {string} nfId
 * @property {string} ciclo
 * @property {string} cpf
 * @property {string} area
 * @property {string} situacao
 * @property {string} janela          'NO_PRAZO' | 'ATRASO' | ''.
 * @property {number|null} recebidaEm
 * @property {string} quem
 * @property {string} numero
 * @property {string} chave
 * @property {string} cnpj
 * @property {string} razao
 * @property {number} valorCentavos
 * @property {string} competencia
 * @property {string} emissao
 * @property {string} frentes
 * @property {string} arquivoId
 * @property {string} nomeArquivo
 * @property {string} sha256
 * @property {string} vinculadaA
 * @property {string} erros           JSON de ErroNf[] (só QUARENTENA; '' nas demais).
 * @property {number} linha
 */

/**
 * @param {LinhaTabela} l
 * @returns {RegistroNf}
 */
const registroNfDaLinha = (l) => {
  const v = l.valores;
  return {
    nfId: String(v[0]),
    ciclo: String(v[1]),
    cpf: normalizarCpf(v[2]),
    area: String(v[3]),
    situacao: String(v[4]),
    janela: String(v[5] ?? ''),
    recebidaEm: instanteDaCelulaEstado(v[6]),
    quem: String(v[7] ?? ''),
    numero: String(v[8] ?? ''),
    chave: String(v[9] ?? ''),
    cnpj: String(v[10] ?? ''),
    razao: String(v[11] ?? ''),
    valorCentavos: Number(v[12]) || 0,
    competencia: String(v[13] ?? ''),
    emissao: String(v[14] ?? ''),
    frentes: String(v[15] ?? ''),
    arquivoId: String(v[16] ?? ''),
    nomeArquivo: String(v[17] ?? ''),
    sha256: String(v[18] ?? ''),
    vinculadaA: String(v[19] ?? ''),
    erros: String(v[20] ?? ''),
    linha: l.linha,
  };
};

/**
 * @param {RegistroNf} r
 * @returns {unknown[]}
 */
const linhaDaNf = (r) => [
  r.nfId, r.ciclo, celulaTextoDigitos(r.cpf), r.area, r.situacao, r.janela, celulaData(r.recebidaEm), r.quem,
  celulaTextoDigitos(r.numero), celulaTextoDigitos(r.chave), celulaTextoDigitos(r.cnpj), celulaSegura(r.razao),
  r.valorCentavos, celulaSegura(r.competencia), celulaSegura(r.emissao), r.frentes, r.arquivoId,
  celulaSegura(r.nomeArquivo), r.sha256, r.vinculadaA, celulaSegura(r.erros || ''),
];

/**
 * NFs do modo atual.
 * @param {ConfigPortal} config
 * @returns {RegistroNf[]}
 */
const lerNfs = (config) => lerTabela(abaEstado(config, ABAS_ESTADO.NFS), ABAS_ESTADO.NFS)
  .map(registroNfDaLinha)
  .filter((r) => chaveDoModo(config, r.ciclo));

/**
 * CPFs com NF aceita num ciclo (a chave do ciclo já inclui a área).
 * @param {ConfigPortal} config
 * @param {string} chaveDoCiclo
 * @param {RegistroNf[]} [nfs] Já lidas.
 * @returns {Set<string>}
 */
const nfsAceitasDoCiclo = (config, chaveDoCiclo, nfs) => new Set((nfs || lerNfs(config))
  .filter((r) => r.ciclo === chaveDoCiclo && r.situacao === SITUACOES_NF.ACEITA)
  .map((r) => r.cpf));

/* ───────────────────────── Entrada (pura) ───────────────────────── */

/** Limites do detalhe dos erros (só exibição; vem do navegador e não decide nada). */
const LIMITES_ERROS_NF = Object.freeze({ CAMPOS: 12, TEXTO: 200 });

/**
 * Um campo com erro, já no texto da tela.
 * @typedef {Object} CampoComErroNf
 * @property {string} campo    Ex.: "Endereço".
 * @property {string} naNota   Como está na nota.
 * @property {string} correto  Como deveria estar.
 */

/**
 * Erros de uma frente (mostrados ao profissional até a NF cancelada chegar).
 * @typedef {Object} ErroNf
 * @property {string} frente   Um de FRENTES_NF.
 * @property {CampoComErroNf[]} campos
 */

/**
 * Valida o detalhe dos erros (formato e tamanho; só entram frentes que estão no veredito). Pura.
 * Uma frente sem campo válido fica de fora: a tela mostra só o título dela (pelas `frentes`).
 * @param {unknown} bruto
 * @param {string[]} frentes Já validadas.
 * @returns {ErroNf[]} Na ordem de FRENTES_NF, uma entrada por frente.
 */
const lerErrosNf = (bruto, frentes) => {
  const lista = Array.isArray(bruto) ? bruto : [];
  return frentes.reduce((acc, frente) => {
    const item = /** @type {Record<string, unknown>|undefined} */ (lista
      .find((e) => e && typeof e === 'object' && /** @type {Record<string, unknown>} */ (e).frente === frente));
    const campos = (item && Array.isArray(item.campos) ? item.campos : [])
      .filter((c) => c && typeof c === 'object')
      .slice(0, LIMITES_ERROS_NF.CAMPOS)
      .map((c) => ({
        campo: textoLimpo(c.campo, LIMITES_ERROS_NF.TEXTO),
        naNota: textoLimpo(c.naNota, LIMITES_ERROS_NF.TEXTO),
        correto: textoLimpo(c.correto, LIMITES_ERROS_NF.TEXTO),
      }))
      .filter((c) => c.campo !== '' && c.correto !== '');
    return campos.length > 0 ? [...acc, { frente, campos }] : acc;
  }, /** @type {ErroNf[]} */ ([]));
};

/**
 * Frentes com erro gravadas na NF ("Competência, Valor" → ['Competência', 'Valor']).
 * @param {RegistroNf} r
 * @returns {string[]}
 */
const frentesDaNf = (r) => r.frentes.split(',').map((f) => f.trim()).filter((f) => FRENTES_NF.includes(f));

/**
 * Detalhe dos erros guardado na planilha (JSON inválido ou vazio → []).
 * @param {RegistroNf} r
 * @returns {ErroNf[]}
 */
const errosDaNf = (r) => lerErrosNf(jsonDaCelula(r.erros, []), frentesDaNf(r));

/**
 * @typedef {Object} EnvioNf
 * @property {string} veredito     Um de SITUACOES_NF.
 * @property {string[]} frentes    Com erro (QUARENTENA).
 * @property {ErroNf[]} erros      Detalhe por frente (QUARENTENA; [] nas demais).
 * @property {{numero: string, chave: string, cnpj: string, razao: string, valorCentavos: number,
 *   competencia: string, emissao: string}} meta
 * @property {number[]} bytes
 * @property {string} nomeOriginal
 * @property {number|null} valorEsperadoCentavos  Valor contra o qual o navegador validou (null = não informado).
 */

/**
 * Valida o envio (formato; nada aqui é confiável quanto ao conteúdo).
 * @param {Record<string, unknown>} dados
 * @returns {EnvioNf}
 * @throws {ErroPortal} ARQUIVO_INVALIDO / REQUISICAO_INVALIDA.
 */
const lerEnvioNf = (dados) => {
  const veredito = typeof dados.veredito === 'string' ? dados.veredito : '';
  const frentes = Array.isArray(dados.frentes) ? dados.frentes.filter((f) => FRENTES_NF.includes(f)) : [];
  const coerente = (veredito === SITUACOES_NF.ACEITA && frentes.length === 0)
    || (veredito === SITUACOES_NF.QUARENTENA && frentes.length > 0)
    || veredito === SITUACOES_NF.CANCELADA;
  if (!coerente) throw new ErroPortal(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'veredito e frentes incoerentes');
  const m = /** @type {Record<string, unknown>} */ (dados.metadados || {});
  const digitos = (v, max) => somenteDigitos(v).slice(0, max);
  const arquivo = /** @type {Record<string, unknown>} */ (dados.arquivo || {});
  const bytes = bytesDoBase64(arquivo.base64, MAX_BYTES_NF);
  const inicio = String.fromCharCode(...bytes.slice(0, 1024).map((b) => b & 255));
  if (!inicio.includes('%PDF-')) throw new ErroPortal(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'sem assinatura %PDF- no início do arquivo');
  const valor = Number.isSafeInteger(m.valorCentavos) && m.valorCentavos >= 0 ? m.valorCentavos : 0;
  const frentesValidas = FRENTES_NF.filter((f) => frentes.includes(f));
  return {
    veredito,
    frentes: frentesValidas,
    erros: veredito === SITUACOES_NF.QUARENTENA ? lerErrosNf(dados.erros, frentesValidas) : [],
    meta: {
      numero: digitos(m.numero, 20).replace(/^0+(?=\d)/, ''),
      chave: digitos(m.chave, 50),
      cnpj: digitos(m.cnpj, 14),
      razao: textoLimpo(m.razao, 200),
      valorCentavos: valor,
      competencia: textoLimpo(m.competencia, 10),
      emissao: textoLimpo(m.emissao, 10),
    },
    bytes,
    nomeOriginal: textoLimpo(arquivo.nome, 150),
    valorEsperadoCentavos: Number.isSafeInteger(dados.valorEsperadoCentavos) && dados.valorEsperadoCentavos >= 0
      ? dados.valorEsperadoCentavos : null,
  };
};

/**
 * A NF já foi registrada? Com chave de acesso nas duas, só a chave decide: em Uberaba o número ("202600")
 * se repete entre notas do mesmo prestador. Sem chave em uma delas: mesmo número + CNPJ do prestador.
 * @param {RegistroNf[]} nfs
 * @param {EnvioNf['meta']} meta
 * @returns {boolean}
 */
const nfRepetida = (nfs, meta) => nfs.some((r) => {
  if (r.situacao === SITUACOES_NF.CANCELADA) return false;
  if (meta.chave !== '' && r.chave !== '') return r.chave === meta.chave;
  return meta.numero !== '' && meta.cnpj !== '' && r.numero === meta.numero && r.cnpj === meta.cnpj;
});

/* ───────────────────────── Decisão (pura) ───────────────────────── */

/**
 * O que o servidor sabe no instante do recebimento (lido dentro do lock).
 * @typedef {Object} EstadoEnvioNf
 * @property {boolean} travado          Trava ativa da pessoa na área.
 * @property {string} estadoCiclo       Um de ESTADOS_CICLO.
 * @property {boolean} publicado
 * @property {number|null} valorCentavos Valor final publicado da pessoa (null = fora do relatório).
 * @property {boolean} jaAceita         Já existe NF aceita da pessoa no ciclo.
 * @property {boolean} repetida         Mesma NF já registrada (chave ou número + CNPJ).
 */

/**
 * @typedef {Object} DecisaoEnvioNf
 * @property {boolean} gravar
 * @property {string} codigo     Erro quando `gravar` é false ('' quando true).
 * @property {string} resultado  Texto do log da área quando recusado.
 * @property {string} janela     'NO_PRAZO' | 'ATRASO' quando grava uma NF do ciclo; '' na cancelada.
 */

/**
 * Decide o envio pelo estado (casos de borda de §8.3 e §16 do pedido). Pura.
 * Ordem: trava → cancelada → ciclo aberto → valor → NF aceita (uploads simultâneos: o segundo
 * cai aqui) → NF repetida → valor que o navegador usou (reenvio da planilha no meio do caminho).
 * @param {Pick<EnvioNf, 'veredito'|'valorEsperadoCentavos'>} envio
 * @param {EstadoEnvioNf} e
 * @returns {DecisaoEnvioNf}
 */
const decidirEnvioNf = (envio, e) => {
  const recusa = (codigo, resultado) => ({
    gravar: false, codigo, resultado, janela: '',
  });
  if (envio.veredito === SITUACOES_NF.CANCELADA) {
    return e.travado
      ? {
        gravar: true, codigo: '', resultado: '', janela: '',
      }
      : recusa(CODIGOS_ERRO.NF_NAO_TRAVADA, RESULTADOS_UPLOAD.CANCELADA_SEM_TRAVA);
  }
  if (e.travado) return recusa(CODIGOS_ERRO.NF_TRAVADA, RESULTADOS_UPLOAD.NAO_CANCELADA);
  const aberto = e.publicado && (e.estadoCiclo === ESTADOS_CICLO.ABERTO || e.estadoCiclo === ESTADOS_CICLO.ATRASO);
  if (!aberto) return recusa(CODIGOS_ERRO.NF_FORA_DO_PRAZO, RESULTADOS_UPLOAD.FORA_DO_PRAZO);
  if (e.valorCentavos === null || e.valorCentavos === 0) return recusa(CODIGOS_ERRO.NF_SEM_VALOR, RESULTADOS_UPLOAD.SEM_VALOR);
  if (e.jaAceita) return recusa(CODIGOS_ERRO.NF_JA_RECEBIDA, RESULTADOS_UPLOAD.JA_RECEBIDA);
  if (e.repetida) return recusa(CODIGOS_ERRO.NF_REPETIDA, RESULTADOS_UPLOAD.REPETIDA);
  if (envio.valorEsperadoCentavos !== e.valorCentavos) return recusa(CODIGOS_ERRO.VALOR_MUDOU, RESULTADOS_UPLOAD.VALOR_MUDOU);
  return {
    gravar: true, codigo: '', resultado: '', janela: e.estadoCiclo === ESTADOS_CICLO.ABERTO ? 'NO_PRAZO' : 'ATRASO',
  };
};

/* ───────────────────────── Ação ───────────────────────── */

/**
 * Renomeia as NFs aceitas do mesmo ciclo e área quando a nova cria conflito de nome.
 * @param {ConfigPortal} config
 * @param {RegistroNf[]} aceitas  Do mesmo ciclo (inclui a nova por último, ainda sem linha).
 * @returns {string[]} Nomes finais, na mesma ordem.
 */
const aplicarNomenclatura = (config, aceitas) => {
  const bases = nomesSemConflito(aceitas.map((r) => r.razao), config.siglas, config.particulas);
  const nomes = aceitas.map((r, i) => nomeArquivoNf(bases[i], r.numero, r.valorCentavos));
  const aba = abaEstado(config, ABAS_ESTADO.NFS);
  const mudar = aceitas.slice(0, -1)
    .map((r, i) => ({ r, nome: nomes[i] }))
    .filter((x) => x.r.nomeArquivo !== x.nome && x.r.arquivoId !== '');
  mudar.forEach((x) => DriveApp.getFileById(x.r.arquivoId).setName(x.nome));
  regravarLinhas(aba, mudar.map((x) => ({ linha: x.r.linha, valores: linhaDaNf({ ...x.r, nomeArquivo: x.nome }) })));
  return nomes;
};

/**
 * Salva no Drive e registra na planilha (com `_orfaos/` se a planilha falhar).
 * @param {ConfigPortal} config
 * @param {GoogleAppsScript.Drive.Folder} pasta
 * @param {EnvioNf} envio
 * @param {string} nomeArquivo
 * @param {(arquivo: GoogleAppsScript.Drive.File) => void} gravarPlanilha
 * @returns {GoogleAppsScript.Drive.File}
 */
const salvarNfComPlanilha = (config, pasta, envio, nomeArquivo, gravarPlanilha) => {
  const arquivo = salvarArquivo(pasta, envio.bytes, 'application/pdf', nomeArquivo);
  try {
    gravarPlanilha(arquivo);
  } catch (erro) {
    try {
      moverParaOrfaos(config, arquivo);
    } catch (erroOrfao) {
      logErroTecnico('nf', 'falha ao mover para _orfaos', erroOrfao);
    }
    throw erro;
  }
  return arquivo;
};

/**
 * `prof.nf`. A área vem no pedido e é conferida contra a sessão.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {Record<string, unknown>}
 * @throws {ErroPortal}
 */
const acaoEnviarNf = (dados, contexto) => {
  const { sessao, config } = contexto;
  const { cpf, quem } = sessao;
  const area = areaDaAcao(dados, sessao);
  const envio = lerEnvioNf(dados);
  const sha256 = bytesParaHex(bytesSemSinal(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, envio.bytes)));
  const instanteCiclo = instanteDoCiclo(config, contexto.instante);
  const evento = (resultado) => ({
    quem, resultado, nome: sessao.nome, cpf, cid: contexto.cid, instante: contexto.instante,
  });
  const recusar = (codigo, resultado, motivo, detalhes) => {
    registrarUploadArea(config, area, evento(resultado));
    return new ErroPortal(codigo, motivo, detalhes);
  };
  const falhaSistema = (etapa, erro) => {
    registrarFalhaSistema(config, {
      tipoUpload: 'NF',
      area,
      quem,
      nome: sessao.nome,
      etapa,
      codigoMensagem: motivoDoErro(erro),
      cid: contexto.cid,
      tentativas: 1,
      instante: contexto.instante,
    });
    logErroTecnico('nf', `falha de sistema em ${etapa}`, erro, { cid: contexto.cid });
    return new ErroPortal(CODIGOS_ERRO.FALHA_GRAVACAO, `falha em ${etapa}`);
  };

  return comLockDoScript('prof.nf', () => {
    const nfs = lerNfs(config);
    const trava = travasAtivas(config).get(chavePessoaArea(config, cpf, area)) || null;
    const ciclo = cicloDaArea(config, area, instanteCiclo, lerCiclos(config));
    const valor = ciclo.publicado ? valoresDoCiclo(config, ciclo.chave, ciclo.registro.versao).get(cpf) : null;
    const decisao = decidirEnvioNf(envio, {
      travado: trava !== null,
      estadoCiclo: ciclo.estado,
      publicado: ciclo.publicado,
      valorCentavos: valor ? valor.valorFinalCentavos : null,
      jaAceita: ciclo.publicado && nfsAceitasDoCiclo(config, ciclo.chave, nfs).has(cpf),
      repetida: nfRepetida(nfs, envio.meta),
    });
    if (!decisao.gravar) {
      throw recusar(decisao.codigo, decisao.resultado, `recusa no estado ${ciclo.estado}`, decisao.codigo === CODIGOS_ERRO.VALOR_MUDOU
        ? { valorCentavos: valor.valorFinalCentavos } : undefined);
    }
    const base = {
      nfId: Utilities.getUuid(), cpf, area, recebidaEm: contexto.instante, quem, ...envio.meta, sha256, vinculadaA: '', linha: 0,
    };

    if (envio.veredito === SITUACOES_NF.CANCELADA) {
      const original = nfs.find((r) => r.nfId === trava.nfOriginal);
      let pasta;
      try {
        pasta = original && original.arquivoId ? DriveApp.getFileById(original.arquivoId).getParents().next() : pastaRaiz(config);
      } catch (erro) {
        throw falhaSistema('drive-pasta', erro);
      }
      const nome = `CANCELADA - NF ${trava.numeroOriginal || 'SN'} - ${base.nfId.slice(0, 8)}.pdf`;
      try {
        salvarNfComPlanilha(config, pasta, envio, nome, (arquivo) => {
          anexarLinhas(abaEstado(config, ABAS_ESTADO.NFS), [linhaDaNf({
            ...base,
            ciclo: trava.ciclo,
            situacao: SITUACOES_NF.CANCELADA,
            janela: '',
            frentes: '',
            erros: '',
            arquivoId: arquivo.getId(),
            nomeArquivo: nome,
            vinculadaA: trava.nfOriginal,
          })]);
          liberarTrava(config, trava, base.nfId, contexto.instante);
        });
      } catch (erro) {
        throw falhaSistema('gravar-cancelada', erro);
      }
      registrarUploadArea(config, area, evento(`Sucesso - cancelada (destrava NF ${trava.numeroOriginal || 'SN'})`));
      avancarVersaoPacote();
      return { situacao: SITUACOES_NF.CANCELADA, destravouNf: trava.numeroOriginal };
    }

    const { janela } = decisao;
    const aceita = envio.veredito === SITUACOES_NF.ACEITA;
    const registro = {
      ...base,
      ciclo: ciclo.chave,
      situacao: envio.veredito,
      janela,
      frentes: envio.frentes.join(', '),
      erros: aceita ? '' : JSON.stringify(envio.erros),
      arquivoId: '',
      nomeArquivo: '',
    };
    let nomeArquivo;
    let pasta;
    try {
      const caminho = aceita ? `${PASTAS_CICLO.NOTAS}${janela === 'ATRASO' ? `/${PASTAS_CICLO.ATRASADAS}` : ''}` : PASTAS_CICLO.QUARENTENA;
      pasta = subpastaDoCiclo(ciclo.registro.pastaId, caminho);
      if (aceita) {
        const doCiclo = nfs.filter((r) => r.ciclo === ciclo.chave && r.situacao === SITUACOES_NF.ACEITA);
        nomeArquivo = aplicarNomenclatura(config, [...doCiclo, registro]).pop();
      } else {
        const [baseNome] = nomesSemConflito([envio.meta.razao], config.siglas, config.particulas);
        nomeArquivo = `QUARENTENA - ${nomeArquivoNf(baseNome, envio.meta.numero, envio.meta.valorCentavos)}`;
      }
    } catch (erro) {
      throw falhaSistema('drive-pasta', erro);
    }
    try {
      salvarNfComPlanilha(config, pasta, envio, nomeArquivo, (arquivo) => {
        anexarLinhas(abaEstado(config, ABAS_ESTADO.NFS), [linhaDaNf({ ...registro, arquivoId: arquivo.getId(), nomeArquivo })]);
        if (!aceita) {
          criarTrava(config, {
            cpf, area, nfOriginal: registro.nfId, numeroOriginal: envio.meta.numero, desde: contexto.instante, ciclo: ciclo.chave,
          });
        }
      });
    } catch (erro) {
      throw falhaSistema('gravar-nf', erro);
    }
    let resultado = `Falha - ${joinPtBr(envio.frentes)}`;
    if (aceita) resultado = janela === 'NO_PRAZO' ? RESULTADOS_UPLOAD.SUCESSO : RESULTADOS_UPLOAD.SUCESSO_ATRASO;
    registrarUploadArea(config, area, evento(resultado));
    avancarVersaoPacote();
    return {
      situacao: envio.veredito,
      janela,
      nomeArquivo: aceita ? nomeArquivo : '',
      recebidaEm: formatarInstante(contexto.instante),
      numero: envio.meta.numero,
    };
  });
};

/**
 * "A", "A e B", "A, B e C".
 * @param {string[]} itens
 * @returns {string}
 */
const joinPtBr = (itens) => (itens.length <= 1 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`);

/**
 * Motivos de recusa feitos no navegador (função: RESULTADOS_UPLOAD está num arquivo carregado depois).
 * @returns {Readonly<Record<string, string>>}
 */
const motivosRecusa = () => Object.freeze({
  nao_nfse: RESULTADOS_UPLOAD.NAO_NFSE,
  nao_cancelada: RESULTADOS_UPLOAD.NAO_CANCELADA,
  cancelada: RESULTADOS_UPLOAD.CANCELADA_SEM_TRAVA,
  outra_area: RESULTADOS_UPLOAD.OUTRA_AREA,
  revisar: 'Recusado - revisar',
});

/**
 * `prof.registrarRecusa`: o navegador recusou o arquivo (não chega a ser enviado).
 * @param {Record<string, unknown>} dados `{area, motivo, detalhe}`.
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {{registrado: true}}
 */
const acaoRegistrarRecusaNf = (dados, contexto) => {
  const MOTIVOS_RECUSA = motivosRecusa();
  const motivo = typeof dados.motivo === 'string' && Object.prototype.hasOwnProperty.call(MOTIVOS_RECUSA, dados.motivo)
    ? dados.motivo : 'revisar';
  const detalhe = textoLimpo(dados.detalhe, 120);
  const resultado = motivo === 'revisar' && detalhe ? `${MOTIVOS_RECUSA.revisar} (${detalhe})` : MOTIVOS_RECUSA[motivo];
  const { sessao } = contexto;
  registrarUploadArea(contexto.config, areaDaAcao(dados, sessao), {
    quem: sessao.quem, resultado, nome: sessao.nome, cpf: sessao.cpf, cid: contexto.cid, instante: contexto.instante,
  });
  return { registrado: true };
};

/**
 * `sistema.registrarFalha`: falha técnica no navegador (biblioteca, leitura).
 * @param {Record<string, unknown>} dados `{area, tipoUpload, etapa, codigo, tentativas}`.
 * @param {ContextoAcao & ContextoAutenticado} contexto
 * @returns {{registrado: true}}
 */
const acaoRegistrarFalhaNavegador = (dados, contexto) => {
  const { sessao } = contexto;
  registrarFalhaSistema(contexto.config, {
    tipoUpload: dados.tipoUpload === 'Planilha' ? 'Planilha' : 'NF',
    area: sessao.areas.find((a) => a === dados.area) || sessao.area,
    quem: sessao.tipo === 'prof' ? sessao.quem : 'Gestão',
    nome: sessao.nome,
    etapa: textoLimpo(dados.etapa, 60) || 'navegador',
    codigoMensagem: textoLimpo(dados.codigo, 200) || 'falha no navegador',
    cid: contexto.cid,
    tentativas: Number.isInteger(dados.tentativas) ? Math.min(Math.max(dados.tentativas, 1), 10) : 1,
    instante: contexto.instante,
  });
  return { registrado: true };
};
