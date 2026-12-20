/**
 * @file Razão social do prestador no cadastro (`dados_profissionais`, coluna B), a partir das NFs.
 *
 * Gatilho de 5 min (`gatilhoCincoMinutos`). Entram só NFs ACEITAS de produção (ciclo sem `TESTE-`)
 * com a razão lida da NF (aba `NFs`, coluna "Razão prestador"). A coluna B só é preenchida quando
 * está vazia: o que alguém digitou nunca é sobrescrito. Várias NFs da mesma pessoa: vale a mais recente.
 *
 * Marca d'água `RAZAO_ULTIMA_LINHA_NF` (Script Properties): última linha da aba `NFs` já tratada.
 * Sem linha nova, a execução para antes de ler qualquer aba. A marca só avança depois de gravar:
 * se o cadastro estiver inacessível, a próxima execução tenta de novo.
 * Leitura: um `getValues` (B:G) por aba de área com pendência; escrita: `setValue` só nas células
 * vazias, todas depois da leitura (sem alternar leitura e escrita).
 * Escrita por script não dispara o `onChange` do cadastro, e a coluna B não entra no índice de login.
 */

/**
 * @readonly
 */
const RAZAO_CADASTRO = Object.freeze({
  PROP_ULTIMA_LINHA: 'RAZAO_ULTIMA_LINHA_NF',
  MAX_CHARS: 200,
  /** Colunas lidas do cadastro: B (razão) a G (CPF). */
  COLUNA_INICIAL: 2,
  LARGURA: 6,
});

/**
 * Razões a gravar, por área e CPF (pura). NFs depois da marca, aceitas, de produção e com razão;
 * a de linha maior (mais recente) vence.
 * @param {RegistroNf[]} nfs  Todas as linhas da aba (sem filtro de modo).
 * @param {number} ultimaLinha Marca d'água.
 * @returns {Map<string, Map<string, string>>} Área → (CPF → razão).
 */
const razoesNovasPorArea = (nfs, ultimaLinha) => nfs
  .filter((n) => n.linha > ultimaLinha && n.situacao === SITUACOES_NF.ACEITA && !n.ciclo.startsWith(PREFIXO_TESTE)
    && n.cpf !== '' && normalizarEspacos(n.razao) !== '')
  .sort((a, b) => a.linha - b.linha)
  .reduce((porArea, n) => {
    if (!porArea.has(n.area)) porArea.set(n.area, new Map());
    porArea.get(n.area).set(n.cpf, normalizarEspacos(n.razao).slice(0, RAZAO_CADASTRO.MAX_CHARS));
    return porArea;
  }, new Map());

/**
 * Células B a preencher numa aba (pura): CPF com uma única linha na aba e coluna B vazia.
 * @param {Array<Array<unknown>>} linhas Colunas B a G, a partir da linha 2 da planilha.
 * @param {Map<string, string>} razoes CPF → razão.
 * @returns {Array<{linha: number, razao: string}>} `linha` 1-based na planilha.
 */
const celulasRazaoPendentes = (linhas, razoes) => {
  const porCpf = linhas.reduce((m, celulas, i) => {
    const cpf = normalizarCpf(celulas[RAZAO_CADASTRO.LARGURA - 1]);
    if (cpf === '' || !razoes.has(cpf)) return m;
    return m.set(cpf, m.has(cpf) ? null : { indice: i, vazia: normalizarEspacos(celulas[0]) === '' });
  }, new Map());
  return [...porCpf.entries()]
    .filter(([, achado]) => achado !== null && achado.vazia)
    .map(([cpf, achado]) => ({ linha: achado.indice + 2, razao: razoes.get(cpf) }));
};

/**
 * Gatilho: preenche a coluna B do cadastro com as razões das NFs aceitas desde a última execução.
 * @returns {void}
 * @throws {ConfigError} Cadastro inacessível (a marca não avança).
 */
const preencherRazoesNoCadastro = () => {
  const config = obterConfig();
  const props = PropertiesService.getScriptProperties();
  const ultimaLinha = Number(props.getProperty(RAZAO_CADASTRO.PROP_ULTIMA_LINHA)) || 1;
  const abaNfs = abaEstado(config, ABAS_ESTADO.NFS);
  const ultimaDaAba = abaNfs.getLastRow();
  if (ultimaDaAba <= ultimaLinha) return;

  const inicio = Date.now();
  const porArea = razoesNovasPorArea(lerTabela(abaNfs, ABAS_ESTADO.NFS).map(registroNfDaLinha), ultimaLinha);
  let gravadas = 0;
  if (porArea.size > 0) {
    const cadastro = abrirPlanilhaConfigurada(config.planilhas.cadastroId, CHAVES_CONFIG.cadastroId);
    const pendentes = [...porArea.entries()].map(([area, razoes]) => {
      const aba = cadastro.getSheetByName(area);
      if (!aba) {
        logTecnico('warn', 'razao', 'aba da área não encontrada no cadastro', { area });
        return { aba: null, celulas: [] };
      }
      const ultima = aba.getLastRow();
      const linhas = ultima < 2 ? [] : aba.getRange(2, RAZAO_CADASTRO.COLUNA_INICIAL, ultima - 1, RAZAO_CADASTRO.LARGURA).getValues();
      return { aba, celulas: celulasRazaoPendentes(linhas, razoes) };
    });
    pendentes.forEach(({ aba, celulas }) => celulas.forEach((c) => {
      aba.getRange(c.linha, RAZAO_CADASTRO.COLUNA_INICIAL).setValue(celulaSegura(c.razao));
    }));
    gravadas = pendentes.reduce((acc, p) => acc + p.celulas.length, 0);
  }
  props.setProperty(RAZAO_CADASTRO.PROP_ULTIMA_LINHA, String(ultimaDaAba));
  logTecnico('info', 'razao', 'razões sociais conferidas no cadastro', {
    deLinha: ultimaLinha + 1, ateLinha: ultimaDaAba, areas: porArea.size, gravadas, ms: Date.now() - inicio,
  });
};
