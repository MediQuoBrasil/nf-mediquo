/**
 * @file PDF individual de cada profissional (spec §11.2).
 *
 * Gerado de um modelo HTML (o mesmo conteúdo da tela do profissional) → PDF, salvo em
 * "Relatórios individuais". Job retomável: roda no gatilho de minuto, gera enquanto houver
 * tempo (orçamento de 4 min) e grava os IDs no fim (try/finally), continuando na próxima execução.
 * Todo texto vindo da planilha é escapado antes de entrar no HTML.
 */

/** Orçamento de tempo por execução (ms). */
const ORCAMENTO_PDF_MS = 4 * 60 * 1000;

/**
 * @param {unknown} texto
 * @returns {string}
 */
const escaparHtml = (texto) => String(texto ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

/**
 * Centavos → `R$ 1.234,56`.
 * @param {number} centavos
 * @returns {string}
 */
const reais = (centavos) => `${centavos < 0 ? '-' : ''}R$ ${valorParaNomeArquivo(centavos)}`;

/**
 * Tabela do detalhe (dias do v1/v2, plantões do Pega Plantão ou resumo do v3).
 * @param {RegistroValor['detalhe']} detalhe
 * @returns {string}
 */
const tabelaDetalheHtml = (detalhe) => {
  if (detalhe.tipo === 'resumo') {
    const linhas = detalhe.linhas.map((l) => `<tr><td class="n">${escaparHtml(String(l.horas).replace('.', ','))}</td>`
      + `<td class="n">${reais(Number(l.valorHorasCentavos) || 0)}</td><td class="n">${reais(Number(l.valorMarketplaceCentavos) || 0)}</td>`
      + `<td class="n">${escaparHtml(String(l.atendimentos))}</td></tr>`).join('');
    return '<table><thead><tr><th class="n">Horas pagas</th><th class="n">Valor das horas</th><th class="n">Marketplace</th>'
      + `<th class="n">Atendimentos</th></tr></thead><tbody>${linhas}</tbody></table>`;
  }
  if (detalhe.tipo === 'plantoes') {
    const linhas = detalhe.linhas.map((l) => `<tr><td>${escaparHtml(l.tipo)}</td><td>${escaparHtml(l.inicio)}</td>`
      + `<td>${escaparHtml(l.fim)}</td><td>${escaparHtml(l.duracao)}</td><td class="n">${reais(Number(l.valorCentavos) || 0)}</td></tr>`).join('');
    return '<table><thead><tr><th>Tipo</th><th>Início</th><th>Fim</th><th>Duração</th><th class="n">Valor</th></tr></thead>'
      + `<tbody>${linhas}</tbody></table>`;
  }
  const linhas = detalhe.linhas.map((l) => `<tr${l.destaque ? ' class="d"' : ''}><td>${escaparHtml(formatarDataCivil(String(l.data)))}</td>`
    + `<td>${escaparHtml(l.diaSemana)}</td><td class="n">${escaparHtml(String(l.horas).replace('.', ','))}</td>`
    + `<td class="n">${reais(Number(l.valorHoraCentavos) || 0)}</td><td class="n">${reais(Number(l.valorCentavos) || 0)}</td></tr>`).join('');
  return '<table><thead><tr><th>Data</th><th>Dia</th><th class="n">Horas</th><th class="n">R$/hora</th><th class="n">Valor</th></tr></thead>'
    + `<tbody>${linhas}</tbody></table>`;
};

/**
 * HTML do relatório individual (puro).
 * @param {RegistroValor} valor
 * @param {RegistroCiclo} ciclo
 * @returns {string}
 */
const htmlRelatorioIndividual = (valor, ciclo) => {
  const m = ciclo.marcos;
  const ajustes = valor.ajustes.map((a) => `<li>${a.sinal > 0 ? 'Adição' : 'Subtração'}: ${reais(a.valorCentavos)}`
    + `${a.justificativa ? ` · ${escaparHtml(a.justificativa)}` : ''}</li>`).join('');
  const justificativas = [...valor.justificativas.adicoes, ...valor.justificativas.subtracoes]
    .map((j) => `<li>${escaparHtml(j)}</li>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
body{font-family:Arial,sans-serif;color:#1a1a2e;font-size:11px;margin:24px}
h1{font-size:18px;margin:0 0 4px}.sub{color:#555;margin:0 0 16px}
.total{font-size:16px;font-weight:bold;margin:12px 0}table{width:100%;border-collapse:collapse;margin-top:12px}
th,td{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left}.n{text-align:right}tr.d td{background:#efe6ff}
</style></head><body>
<h1>${escaparHtml(valor.nomeCadastro || valor.nomeRelatorio)}</h1>
<p class="sub">${escaparHtml(ciclo.area)} · ${escaparHtml(m.mesReferencia.nome)}/${m.mesReferencia.ano}
 · vigência ${formatarDataCivil(m.vigenciaInicio)} a ${formatarDataCivil(m.vigenciaFim)}${ciclo.versao > 1 ? ` · versão ${ciclo.versao}` : ''}</p>
<p>Valor total da vigência: ${reais(valor.totalCentavos)}</p>
${ajustes ? `<ul>${ajustes}</ul>` : ''}
<p class="total">Valor final: ${reais(valor.valorFinalCentavos)}</p>
${justificativas ? `<p><strong>Justificativas</strong></p><ul>${justificativas}</ul>` : ''}
${tabelaDetalheHtml(valor.detalhe)}
</body></html>`;
};

/**
 * Nome do arquivo do PDF individual.
 * @param {RegistroValor} valor
 * @param {RegistroCiclo} ciclo
 * @returns {string}
 */
const nomePdfIndividual = (valor, ciclo) => {
  const nome = normalizarNomeComparacao(valor.nomeCadastro || valor.nomeRelatorio).replace(/[^A-Z0-9 ]/g, '');
  return `${nome} - ${ciclo.marcos.mesReferencia.nome} ${ciclo.marcos.mesReferencia.ano}${ciclo.versao > 1 ? ` v${ciclo.versao}` : ''}.pdf`;
};

/**
 * Gera os PDFs que faltam de um ciclo publicado, dentro do prazo informado.
 * @param {ConfigPortal} config
 * @param {RegistroCiclo} ciclo
 * @param {number} limite Instante (ms) em que deve parar.
 * @returns {{gerados: number, faltam: number}}
 */
const gerarPdfsDoCiclo = (config, ciclo, limite) => {
  const valores = [...valoresDoCiclo(config, ciclo.chave, ciclo.versao, { semCache: true }).values()]
    .filter((v) => v.pdfId === '' && v.valorFinalCentavos > 0);
  if (valores.length === 0) return { gerados: 0, faltam: 0 };
  const pasta = subpastaDoCiclo(ciclo.pastaId, PASTAS_CICLO.INDIVIDUAIS);
  const feitos = [];
  try {
    for (let i = 0; i < valores.length && Date.now() < limite; i += 1) {
      const html = htmlRelatorioIndividual(valores[i], ciclo);
      const pdf = Utilities.newBlob(html, 'text/html', 'relatorio.html').getAs('application/pdf').setName(nomePdfIndividual(valores[i], ciclo));
      feitos.push({ linha: valores[i].linha, pdfId: pasta.createFile(pdf).getId() });
    }
  } finally {
    if (feitos.length > 0) gravarPdfsIndividuais(config, feitos);
  }
  return { gerados: feitos.length, faltam: valores.length - feitos.length };
};

/**
 * Ciclos publicados do modo atual.
 * @param {ConfigPortal} config
 * @returns {RegistroCiclo[]}
 */
const ciclosPublicadosDoModo = (config) => [...lerCiclos(config).values()]
  .filter((r) => r.publicacao === PUBLICACAO.PUBLICADO && chaveDoModo(config, r.chave));

/**
 * Gatilho: gera PDFs individuais pendentes (só ciclos ainda dentro da janela).
 * @param {number} [orcamentoMs]
 * @returns {void}
 */
const gerarPdfsIndividuais = (orcamentoMs = ORCAMENTO_PDF_MS) => {
  const config = obterConfig();
  const limite = Date.now() + orcamentoMs;
  const instanteCiclo = instanteDoCiclo(config, Date.now());
  ciclosPublicadosDoModo(config)
    .filter((c) => estaAteOMinuto(instanteCiclo, c.marcos.emailAtrasados + UM_DIA_MS))
    .forEach((c) => {
      if (Date.now() >= limite) return;
      const r = gerarPdfsDoCiclo(config, c, limite);
      if (r.gerados > 0) logTecnico('info', 'pdf', 'PDFs individuais gerados', { chave: c.chave, ...r });
    });
};
