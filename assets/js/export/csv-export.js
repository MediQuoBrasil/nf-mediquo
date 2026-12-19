/**
 * @file Exportação do relatório em CSV (separador ";" e BOM UTF-8 para abrir
 * corretamente no Excel pt-BR). Protegido contra CSV/Formula Injection, já
 * que nomes de arquivo e valores lidos da nota são dados não confiáveis.
 */

/** @typedef {import('../app/store.js').FileEntry} FileEntry */

/** @type {Readonly<Record<string, string>>} */
const VERDICT_LABELS = Object.freeze({
  'sem-erro': 'Sem erro', erro: 'Erro', revisar: 'Revisar',
});

/**
 * Neutraliza fórmulas e escapa aspas de uma célula.
 * @param {string} value
 * @returns {string}
 */
export const toCsvCell = (value) => {
  const text = String(value ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

/**
 * Monta o conteúdo CSV do lote.
 * @param {ReadonlyArray<FileEntry>} entries
 * @returns {string}
 */
export const buildCsv = (entries) => {
  const header = ['Arquivo', 'Status', 'Resumo', 'Campos com erro', 'Campos para revisar', 'Leitura', 'Detalhes'];
  const rows = entries.map((entry) => {
    const checks = entry.result?.checks ?? [];
    const labelsWith = (/** @type {string} */ status) => checks
      .filter((check) => check.status === status).map((check) => check.label).join(', ');
    const details = checks
      .filter((check) => check.status === 'erro' || check.status === 'alerta')
      .map((check) => `${check.label}: esperado "${check.expected}", encontrado "${check.found || '—'}"`)
      .join(' | ');

    /** @type {string} */
    let status = 'Pendente';
    if (entry.phase === 'falha') status = 'Falha na leitura';
    if (entry.result) status = VERDICT_LABELS[entry.result.verdict] ?? '';

    return [
      entry.name,
      status,
      entry.phase === 'falha' ? entry.errorMessage : (entry.result?.summary ?? ''),
      labelsWith('erro'),
      labelsWith('alerta'),
      entry.method ?? '',
      details,
    ];
  });
  return `\uFEFF${[header, ...rows].map((row) => row.map(toCsvCell).join(';')).join('\r\n')}`;
};

/**
 * Dispara o download do CSV.
 * @param {ReadonlyArray<FileEntry>} entries
 * @returns {void}
 */
export const downloadCsv = (entries) => {
  const blob = new Blob([buildCsv(entries)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const link = document.createElement('a');
  link.href = url;
  link.download = `verificacao-nf-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
