/**
 * @file Erros de domínio do Portal NF (Apps Script).
 *
 * As classes ficam todas neste arquivo porque `extends` exige a classe-base
 * já avaliada no carregamento, e o Apps Script avalia os arquivos em ordem.
 * `mensagemUsuario` é sempre segura para exibir; `message` é só para log.
 */

/**
 * Códigos de erro devolvidos ao navegador no campo `codigo`.
 * @readonly
 * @enum {string}
 */
const CODIGOS_ERRO = Object.freeze({
  CONFIG_INVALIDA: 'CONFIG_INVALIDA',
  NAO_AUTORIZADO: 'NAO_AUTORIZADO',
  REQUISICAO_INVALIDA: 'REQUISICAO_INVALIDA',
  ACAO_DESCONHECIDA: 'ACAO_DESCONHECIDA',
  LOCK_INDISPONIVEL: 'LOCK_INDISPONIVEL',
  ERRO_INTERNO: 'ERRO_INTERNO',
  CREDENCIAL_INVALIDA: 'CREDENCIAL_INVALIDA',
  BLOQUEADO: 'BLOQUEADO',
  SESSAO_INVALIDA: 'SESSAO_INVALIDA',
  PROIBIDO: 'PROIBIDO',
  RELATORIO_INVALIDO: 'RELATORIO_INVALIDO',
  CONFERENCIA_MUDOU: 'CONFERENCIA_MUDOU',
  OK_BLOQUEADO: 'OK_BLOQUEADO',
  PUBLICACAO_EM_ANDAMENTO: 'PUBLICACAO_EM_ANDAMENTO',
  REENVIO_SEM_JUSTIFICATIVA: 'REENVIO_SEM_JUSTIFICATIVA',
  REENVIO_FORA_DO_PRAZO: 'REENVIO_FORA_DO_PRAZO',
  REENVIO_BLOQUEADO: 'REENVIO_BLOQUEADO',
  REENVIO_NAO_LIBERADO: 'REENVIO_NAO_LIBERADO',
  CICLO_NAO_PUBLICADO: 'CICLO_NAO_PUBLICADO',
  PRAZO_NF_PASSOU: 'PRAZO_NF_PASSOU',
  ARQUIVO_INVALIDO: 'ARQUIVO_INVALIDO',
  NF_FORA_DO_PRAZO: 'NF_FORA_DO_PRAZO',
  NF_SEM_VALOR: 'NF_SEM_VALOR',
  NF_JA_RECEBIDA: 'NF_JA_RECEBIDA',
  NF_REPETIDA: 'NF_REPETIDA',
  NF_TRAVADA: 'NF_TRAVADA',
  NF_NAO_TRAVADA: 'NF_NAO_TRAVADA',
  FALHA_GRAVACAO: 'FALHA_GRAVACAO',
  VALOR_MUDOU: 'VALOR_MUDOU',
  LIMITE_REGISTROS: 'LIMITE_REGISTROS',
});

/** @type {Readonly<Record<string, string>>} */
const MENSAGENS_USUARIO = Object.freeze({
  [CODIGOS_ERRO.CONFIG_INVALIDA]: 'Sistema temporariamente indisponível.',
  [CODIGOS_ERRO.NAO_AUTORIZADO]: 'Requisição não autorizada.',
  [CODIGOS_ERRO.REQUISICAO_INVALIDA]: 'Requisição inválida.',
  [CODIGOS_ERRO.ACAO_DESCONHECIDA]: 'Requisição inválida.',
  [CODIGOS_ERRO.LOCK_INDISPONIVEL]: 'Sistema ocupado. Tente novamente em instantes.',
  [CODIGOS_ERRO.ERRO_INTERNO]: 'Falha inesperada. Tente novamente.',
  [CODIGOS_ERRO.CREDENCIAL_INVALIDA]: 'CPF, data de nascimento ou código incorretos.',
  [CODIGOS_ERRO.BLOQUEADO]: 'Acesso bloqueado. Procure a gestão.',
  [CODIGOS_ERRO.SESSAO_INVALIDA]: 'Sua sessão terminou. Entre novamente.',
  [CODIGOS_ERRO.PROIBIDO]: 'Acesso não permitido.',
  [CODIGOS_ERRO.RELATORIO_INVALIDO]: 'Relatório fora do formato esperado para a área. Confira o arquivo.',
  [CODIGOS_ERRO.CONFERENCIA_MUDOU]: 'O relatório mudou desde a conferência. Confira de novo.',
  [CODIGOS_ERRO.OK_BLOQUEADO]: 'O OK não é possível: veja os bloqueios da conferência.',
  [CODIGOS_ERRO.PUBLICACAO_EM_ANDAMENTO]: 'Há uma publicação em andamento nesta área. Aguarde alguns minutos.',
  [CODIGOS_ERRO.REENVIO_SEM_JUSTIFICATIVA]: 'Este ciclo já foi publicado. Para reenviar, escreva a justificativa.',
  [CODIGOS_ERRO.REENVIO_FORA_DO_PRAZO]: 'O reenvio só é possível até o prazo da NF.',
  [CODIGOS_ERRO.REENVIO_BLOQUEADO]: 'O reenvio mudaria o valor de quem já enviou a NF.',
  [CODIGOS_ERRO.REENVIO_NAO_LIBERADO]: 'O relatório deste ciclo já foi publicado. Um novo envio só com liberação de um Admin.',
  [CODIGOS_ERRO.CICLO_NAO_PUBLICADO]: 'O relatório deste ciclo ainda não foi publicado.',
  [CODIGOS_ERRO.PRAZO_NF_PASSOU]: 'O prazo da NF deste ciclo já passou. Só um Admin publica, informando o novo prazo.',
  [CODIGOS_ERRO.ARQUIVO_INVALIDO]: 'Arquivo inválido. Confira o tipo e o tamanho.',
  [CODIGOS_ERRO.NF_FORA_DO_PRAZO]: 'O envio de NF não está aberto agora.',
  [CODIGOS_ERRO.NF_SEM_VALOR]: 'Não há valor a receber neste ciclo.',
  [CODIGOS_ERRO.NF_JA_RECEBIDA]: 'Já existe NF recebida neste ciclo.',
  [CODIGOS_ERRO.NF_REPETIDA]: 'Esta NF já foi registrada antes.',
  [CODIGOS_ERRO.NF_TRAVADA]: 'Envie a NF cancelada para liberar o envio.',
  [CODIGOS_ERRO.NF_NAO_TRAVADA]: 'Não há NF a cancelar. Atualize a página.',
  [CODIGOS_ERRO.FALHA_GRAVACAO]: 'Não foi possível salvar agora. Tente novamente.',
  [CODIGOS_ERRO.VALOR_MUDOU]: 'O valor do ciclo foi atualizado pela gestão. Confira o novo valor e envie a NF de novo.',
  [CODIGOS_ERRO.LIMITE_REGISTROS]: 'Muitas tentativas seguidas. Aguarde alguns minutos.',
});

/**
 * Erro de domínio. Código desconhecido vira ERRO_INTERNO (nunca fail open).
 */
class ErroPortal extends Error {
  /**
   * @param {string} codigo            Um dos CODIGOS_ERRO.
   * @param {string} [mensagemInterna] Detalhe técnico, só para log.
   * @param {unknown} [detalhes]        Dados seguros devolvidos ao navegador junto do erro.
   */
  constructor(codigo, mensagemInterna, detalhes) {
    super(mensagemInterna || codigo);
    this.name = 'ErroPortal';
    const conhecido = Object.prototype.hasOwnProperty.call(MENSAGENS_USUARIO, codigo);
    /** @type {string} */
    this.codigo = conhecido ? codigo : CODIGOS_ERRO.ERRO_INTERNO;
    /** @type {string} */
    this.mensagemUsuario = MENSAGENS_USUARIO[this.codigo];
    /** @type {unknown} Dados seguros para a tela (ex.: lista de nomes), ou undefined. */
    this.detalhes = detalhes;
  }
}

/**
 * Configuração ausente ou inválida. A operação para; nunca há valor padrão silencioso.
 */
class ConfigError extends ErroPortal {
  /**
   * @param {string} mensagemInterna Qual chave/valor está inválido (para log técnico).
   */
  constructor(mensagemInterna) {
    super(CODIGOS_ERRO.CONFIG_INVALIDA, mensagemInterna);
    this.name = 'ConfigError';
  }
}
