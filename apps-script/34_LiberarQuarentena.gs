/**
 * @file Liberação manual de uma NF em quarentena (menu "Portal NF" → "Liberar NF da quarentena…").
 *
 * Só para NF correta que o verificador recusou por engano (ex.: layout de prefeitura ainda desconhecido):
 * dispensa a NF cancelada. NF com erro de verdade sai pelo caminho normal (cancelar e reemitir, §8.3).
 *
 * Desfaz o envio: libera a trava e tira a NF da aba `NFs`, para o mesmo PDF poder ser enviado de novo
 * (senão ele seria recusado como "NF repetida"). A NF não é aceita aqui: o novo envio passa por todas
 * as frentes. O PDF antigo continua na pasta Quarentena, com o nome começando por "LIBERADA".
 * A linha da NF é esvaziada, não excluída: excluir deslocaria as linhas de baixo e a marca d'água de
 * `33_RazaoCadastro`. Quem liberou fica no `Log_Gestão`.
 */

/**
 * @typedef {Object} QuarentenaDaPessoa
 * @property {RegistroTrava} trava
 * @property {RegistroNf|null} nf  null = a NF não está mais na aba `NFs`.
 */

/**
 * Travas ativas de um CPF, com a NF de cada uma (uma por área). Pura.
 * @param {RegistroTrava[]} travas Ativas.
 * @param {RegistroNf[]} nfs
 * @param {string} cpf
 * @returns {QuarentenaDaPessoa[]}
 */
const quarentenasDoCpf = (travas, nfs, cpf) => travas
  .filter((t) => t.cpf === cpf)
  .map((trava) => ({ trava, nf: nfs.find((n) => n.nfId === trava.nfOriginal) || null }));

/**
 * Resumo para quem vai decidir: a nota e cada erro apontado. Pura.
 * @param {QuarentenaDaPessoa} quarentena
 * @returns {string}
 */
const descreverQuarentena = ({ trava, nf }) => {
  const numero = `NF ${trava.numeroOriginal || 'sem número'} · ${trava.area}`;
  if (!nf) return `${numero}\nA NF não está mais na aba NFs. Só a trava será liberada.`;
  const erros = errosDaNf(nf).flatMap((e) => e.campos.map((c) => `• ${c.campo}: na nota "${c.naNota}"; esperado "${c.correto}"`));
  return [
    numero,
    `${nf.razao || 'Prestador não lido'} · ${reais(nf.valorCentavos)}`,
    `Erros apontados: ${nf.frentes}`,
    ...erros,
  ].join('\n');
};

/**
 * Libera a trava e esvazia a linha da NF, sob lock. Relê o estado: se a trava já mudou, não faz nada.
 * A trava sai por último: se algo falhar antes, basta repetir.
 * @param {ConfigPortal} config
 * @param {RegistroTrava} trava Como mostrada a quem confirmou.
 * @param {number} instante
 * @returns {boolean} `false` se a trava já não estava ativa.
 */
const desfazerQuarentena = (config, trava, instante) => comLockDoScript('nf.liberarQuarentena', () => {
  const atual = travasAtivas(config).get(trava.pessoa);
  if (!atual || atual.nfOriginal !== trava.nfOriginal) return false;
  const nf = lerNfs(config).find((n) => n.nfId === atual.nfOriginal);
  if (nf) {
    const aba = abaEstado(config, ABAS_ESTADO.NFS);
    aba.getRange(nf.linha, 1, 1, CABECALHOS_ESTADO[ABAS_ESTADO.NFS].length).clearContent();
    // Se era a última linha, a próxima NF ocupa o lugar dela: a marca d'água da razão social recua junto.
    const props = PropertiesService.getScriptProperties();
    const marca = Number(props.getProperty(RAZAO_CADASTRO.PROP_ULTIMA_LINHA)) || 1;
    const ultima = Math.max(1, aba.getLastRow());
    if (marca > ultima) props.setProperty(RAZAO_CADASTRO.PROP_ULTIMA_LINHA, String(ultima));
  }
  liberarTrava(config, atual, '', instante);
  avancarVersaoPacote();
  return true;
});

/**
 * Marca o PDF como liberado na pasta Quarentena. Falha aqui não desfaz a liberação (vai para o log técnico).
 * @param {RegistroNf|null} nf
 * @returns {void}
 */
const marcarPdfLiberado = (nf) => {
  if (!nf || nf.arquivoId === '') return;
  try {
    const arquivo = DriveApp.getFileById(nf.arquivoId);
    arquivo.setName(arquivo.getName().replace(/^(?:QUARENTENA - )?/, 'LIBERADA - '));
  } catch (erro) {
    logErroTecnico('nf', 'liberada, mas o PDF não foi renomeado', erro);
  }
};

/**
 * Libera uma NF em quarentena e registra no `Log_Gestão`.
 * @param {ConfigPortal} config
 * @param {QuarentenaDaPessoa} quarentena
 * @param {string} por E-mail de quem liberou.
 * @param {number} instante
 * @returns {boolean} `false` se a trava já não estava ativa.
 */
const liberarQuarentena = (config, { trava, nf }, por, instante) => {
  if (!desfazerQuarentena(config, trava, instante)) return false;
  marcarPdfLiberado(nf);
  registrarLogGestao(config, {
    tipo: 'Liberação de quarentena',
    gestor: por,
    area: trava.area,
    status: `Sucesso - NF ${trava.numeroOriginal || 'SN'}${nf ? ` (${nf.frentes})` : ''}`,
    cpf: trava.cpf,
    cid: Utilities.getUuid(),
    instante,
  });
  return true;
};
