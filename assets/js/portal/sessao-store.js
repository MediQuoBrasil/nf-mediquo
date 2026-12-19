/**
 * @file Guarda o token da sessão no navegador.
 *
 * `sessionStorage`: some ao fechar a aba e não é compartilhado entre abas.
 * O token não dá acesso a nada sozinho além do que o servidor permite à sessão,
 * e o servidor expira a sessão (30 min ociosa, 8 h no total). Sem storage
 * disponível (modo privado/bloqueado), o token fica só em memória.
 */

const PREFIXO = 'portalnf.sessao.';
const PADRAO_TOKEN = /^[0-9a-f]{64}$/;

/**
 * @typedef {Object} SessaoStore
 * @property {() => string} ler      Token salvo ('' se nenhum).
 * @property {(token: string) => void} salvar
 * @property {() => void} limpar
 */

/**
 * Cria o armazenamento do token de um tipo de sessão.
 * @param {'prof'|'gestao'} tipo Separa as sessões de `/` e `/gestao/`.
 * @returns {SessaoStore}
 */
const criarSessaoStore = (tipo) => {
  const chave = `${PREFIXO}${tipo}`;
  let memoria = '';

  const ler = () => {
    try {
      const salvo = sessionStorage.getItem(chave) ?? '';
      return PADRAO_TOKEN.test(salvo) ? salvo : '';
    } catch (_erro) {
      // Storage indisponível: usa a memória.
      return memoria;
    }
  };

  const salvar = (token) => {
    if (!PADRAO_TOKEN.test(token)) return;
    memoria = token;
    try {
      sessionStorage.setItem(chave, token);
    } catch (_erro) {
      // Storage indisponível: fica só em memória.
    }
  };

  const limpar = () => {
    memoria = '';
    try {
      sessionStorage.removeItem(chave);
    } catch (_erro) {
      // Nada a limpar.
    }
  };

  return Object.freeze({ ler, salvar, limpar });
};

export default criarSessaoStore;
