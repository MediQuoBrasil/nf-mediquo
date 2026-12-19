/**
 * @file Pastas e arquivos no Google Drive (spec §11).
 *
 * Sistema de notas fiscais/
 *   {Área}/
 *     {Mes}: {inicio} a {fim}/          (template `drive.pasta_ciclo_template`, datas dd-mm-aa)
 *       Relatórios individuais/ · Planilha base/ · Notas fiscais/Atrasadas/ · Quarentena/
 *   _orfaos/
 * No modo teste, a pasta do ciclo ganha "[TESTE] " no começo.
 * Criação idempotente (busca pelo nome dentro do pai); quem chama segura o lock de script.
 * Nenhum compartilhamento é criado.
 */

/**
 * @readonly
 */
const PASTAS_CICLO = Object.freeze({
  INDIVIDUAIS: 'Relatórios individuais',
  BASE: 'Planilha base',
  NOTAS: 'Notas fiscais',
  ATRASADAS: 'Atrasadas',
  QUARENTENA: 'Quarentena',
  ORFAOS: '_orfaos',
});

/**
 * `AAAA-MM-DD` → `dd-mm-aa`.
 * @param {string} iso
 * @returns {string}
 */
const dataCurtaPasta = (iso) => {
  const d = isoParaData(iso);
  return `${doisDigitos(d.dia)}-${doisDigitos(d.mes)}-${String(d.ano).slice(-2)}`;
};

/**
 * Nome da pasta do ciclo (puro).
 * @param {ConfigPortal} config
 * @param {Ciclo} marcos
 * @returns {string}
 */
const nomePastaCiclo = (config, marcos) => {
  const nome = config.drive.pastaCicloTemplate
    .replace(/\{Mes\}/g, marcos.mesReferencia.nome)
    .replace(/\{inicio\}/g, dataCurtaPasta(marcos.vigenciaInicio))
    .replace(/\{fim\}/g, dataCurtaPasta(marcos.vigenciaFim));
  return config.teste.ativo ? `[TESTE] ${nome}` : nome;
};

/**
 * Subpasta pelo nome; cria se faltar.
 * @param {GoogleAppsScript.Drive.Folder} pai
 * @param {string} nome
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const pastaFilha = (pai, nome) => {
  const existentes = pai.getFoldersByName(nome);
  return existentes.hasNext() ? existentes.next() : pai.createFolder(nome);
};

/**
 * @param {ConfigPortal} config
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const pastaRaiz = (config) => DriveApp.getFolderById(config.drive.raizId);

/**
 * Pasta do ciclo com as subpastas (cria o que faltar).
 * @param {ConfigPortal} config
 * @param {string} area
 * @param {Ciclo} marcos
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const pastaDoCiclo = (config, area, marcos) => {
  const ciclo = pastaFilha(pastaFilha(pastaRaiz(config), area), nomePastaCiclo(config, marcos));
  [PASTAS_CICLO.INDIVIDUAIS, PASTAS_CICLO.BASE, PASTAS_CICLO.QUARENTENA].forEach((n) => pastaFilha(ciclo, n));
  pastaFilha(pastaFilha(ciclo, PASTAS_CICLO.NOTAS), PASTAS_CICLO.ATRASADAS);
  return ciclo;
};

/**
 * Subpasta de uma pasta de ciclo já criada (caminho com "/").
 * @param {string} pastaCicloId
 * @param {string} caminho Ex.: 'Notas fiscais/Atrasadas'.
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const subpastaDoCiclo = (pastaCicloId, caminho) => caminho.split('/')
  .reduce((pasta, nome) => pastaFilha(pasta, nome), DriveApp.getFolderById(pastaCicloId));

/**
 * Salva bytes como arquivo na pasta.
 * @param {GoogleAppsScript.Drive.Folder} pasta
 * @param {number[]|Uint8Array} bytes
 * @param {string} mime
 * @param {string} nome
 * @returns {GoogleAppsScript.Drive.File}
 */
const salvarArquivo = (pasta, bytes, mime, nome) => pasta.createFile(Utilities.newBlob(bytes, mime, nome));

/**
 * Move um arquivo para `_orfaos/` (gravação na planilha falhou depois do Drive).
 * @param {ConfigPortal} config
 * @param {GoogleAppsScript.Drive.File} arquivo
 * @returns {void}
 */
const moverParaOrfaos = (config, arquivo) => {
  arquivo.moveTo(pastaFilha(pastaRaiz(config), PASTAS_CICLO.ORFAOS));
};

/**
 * Base64 recebido do navegador → bytes, com limite de tamanho.
 * @param {unknown} base64
 * @param {number} maxBytes
 * @returns {number[]}
 * @throws {ErroPortal} ARQUIVO_INVALIDO.
 */
const bytesDoBase64 = (base64, maxBytes) => {
  if (typeof base64 !== 'string' || base64.length === 0 || base64.length > Math.ceil(maxBytes / 3) * 4 + 4
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new ErroPortal(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'base64 ausente, grande demais ou fora do alfabeto');
  }
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length === 0 || bytes.length > maxBytes) throw new ErroPortal(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'tamanho fora do limite');
  return bytes;
};

/**
 * Bytes com sinal do Apps Script → Uint8Array (para o hash puro).
 * @param {number[]} bytes
 * @returns {Uint8Array}
 */
const bytesSemSinal = (bytes) => Uint8Array.from(bytes, (b) => b & 255);
