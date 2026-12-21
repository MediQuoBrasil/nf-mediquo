/**
 * @file Menu "Portal NF" na planilha de configuração.
 *
 * Só quem edita a planilha vê o menu. O desbloqueio pelo menu registra o e-mail
 * de quem clicou no `Log_Gestão` (evento `Desbloqueio`). A liberação de quarentena também
 * (evento `Liberação de quarentena`, ver `34_LiberarQuarentena`).
 * Handlers são `function` porque o runtime os procura pelo nome.
 */

/**
 * Gatilho simples: monta o menu ao abrir a planilha.
 * @returns {void}
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Portal NF')
    .addItem('Recarregar configuração', 'menuRecarregarConfiguracao')
    .addItem('Desbloquear CPF…', 'menuDesbloquearCpf')
    .addItem('Liberar NF da quarentena…', 'menuLiberarQuarentena')
    .addItem('Atualizar pacote do navegador', 'menuAtualizarPacote')
    .addSeparator()
    .addItem('Instalar / atualizar estrutura', 'menuInstalarPortal')
    .addToUi();
}

/**
 * Mensagem segura para a pessoa que editou a planilha.
 * @param {unknown} erro
 * @returns {string}
 */
const descreverErroMenu = (erro) => (erro instanceof ConfigError ? erro.message : 'falha inesperada (ver Execuções)');

/**
 * Limpa os caches de configuração e cadastro e valida de novo.
 * @returns {void}
 */
function menuRecarregarConfiguracao() {
  const ui = SpreadsheetApp.getUi();
  cacheRemover([CACHE_CONFIG.CHAVE, CACHE_CADASTRO.CHAVE]);
  try {
    const config = obterConfig();
    const indice = obterIndiceCadastro(config);
    ui.alert(`Configuração válida. Cadastro: ${Object.keys(indice.pessoas).length} pessoas, ${indice.avisos.length} avisos (ver Execuções).`);
  } catch (erro) {
    logErroTecnico('menu', 'recarregar configuração', erro);
    ui.alert(`Configuração inválida: ${descreverErroMenu(erro)}`);
  }
}

/**
 * Pede um CPF e desbloqueia.
 * @returns {void}
 */
function menuDesbloquearCpf() {
  const ui = SpreadsheetApp.getUi();
  const resposta = ui.prompt('Desbloquear CPF', 'CPF (com ou sem pontuação):', ui.ButtonSet.OK_CANCEL);
  if (resposta.getSelectedButton() !== ui.Button.OK) return;
  const cpf = normalizarCpf(resposta.getResponseText());
  if (cpf === '') {
    ui.alert('CPF inválido.');
    return;
  }
  try {
    const config = obterConfig();
    const instante = Date.now();
    const por = Session.getActiveUser().getEmail() || 'menu da planilha';
    if (!desbloquearCpf(config, cpf, por, instante)) {
      ui.alert('Esse CPF não está bloqueado.');
      return;
    }
    registrarLogGestao(config, {
      tipo: 'Desbloqueio', gestor: por, area: '', status: 'Sucesso', cpf, cid: Utilities.getUuid(), instante,
    });
    ui.alert('CPF desbloqueado.');
  } catch (erro) {
    logErroTecnico('menu', 'desbloquear CPF', erro);
    ui.alert(`Não foi possível desbloquear: ${descreverErroMenu(erro)}`);
  }
}

/**
 * Pede um CPF, mostra cada NF em quarentena e libera as confirmadas.
 * @returns {void}
 */
function menuLiberarQuarentena() {
  const ui = SpreadsheetApp.getUi();
  const resposta = ui.prompt('Liberar NF da quarentena', 'CPF do profissional (com ou sem pontuação):', ui.ButtonSet.OK_CANCEL);
  if (resposta.getSelectedButton() !== ui.Button.OK) return;
  const cpf = normalizarCpf(resposta.getResponseText());
  if (cpf === '') {
    ui.alert('CPF inválido.');
    return;
  }
  try {
    const config = obterConfig();
    const por = Session.getActiveUser().getEmail() || 'menu da planilha';
    const quarentenas = quarentenasDoCpf([...travasAtivas(config).values()], lerNfs(config), cpf);
    if (quarentenas.length === 0) {
      ui.alert('Esse CPF não tem NF em quarentena.');
      return;
    }
    quarentenas.forEach((q) => {
      const pergunta = `${descreverQuarentena(q)}\n\nLibere só se a nota estiver correta. O profissional vai poder enviar a NF de novo, sem cancelar. Liberar?`;
      if (ui.alert('Liberar NF da quarentena', pergunta, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
      ui.alert(liberarQuarentena(config, q, por, Date.now())
        ? 'NF liberada. Peça ao profissional para recarregar a página e enviar a nota de novo.'
        : 'Essa NF já não estava em quarentena.');
    });
  } catch (erro) {
    logErroTecnico('menu', 'liberar quarentena', erro);
    ui.alert(`Não foi possível liberar: ${descreverErroMenu(erro)}`);
  }
}

/**
 * Força uma nova versão do pacote do navegador (ex.: depois de editar o cadastro à mão).
 * @returns {void}
 */
function menuAtualizarPacote() {
  avancarVersaoPacote();
  SpreadsheetApp.getUi().alert('Pacote marcado para atualizar. Os navegadores recebem a nova versão ao abrir a página.');
}

/**
 * Instalação pelo menu (mostra o resumo na tela).
 * @returns {void}
 */
function menuInstalarPortal() {
  const ui = SpreadsheetApp.getUi();
  try {
    ui.alert(instalarPortal().join('\n'));
  } catch (erro) {
    logErroTecnico('menu', 'instalar portal', erro);
    ui.alert(`Instalação interrompida: ${descreverErroMenu(erro)}`);
  }
}
