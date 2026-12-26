/**
 * @file Apresentação: nota fiscal de exemplo (fictícia) da bancada do simulador.
 * Um único modelo gera o "papel" na tela e o PDF que o verificador do portal lê.
 */

import { TOMADOR_DISPLAY } from '../config/tomador.js';
import {
  COFINS, CSLL, IRRF, PIS,
} from '../config/tributos.js';
import { applyRate, formatMoney } from '../core/money-utils.js';

/** @typedef {'tomador'|'competencia'|'impostos'|'iss'|'valor'} TipoErro */

/**
 * @typedef {Object} Celula
 * @property {string} id
 * @property {string} rotulo
 * @property {string} valor
 * @property {number} coluna   0 a 3.
 * @property {number} largura  Em colunas.
 */

/**
 * @typedef {Object} BlocoNota
 * @property {string} titulo
 * @property {Celula[][]} linhas
 */

/**
 * @typedef {Object} Nota
 * @property {string} numero
 * @property {boolean} cancelada
 * @property {BlocoNota[]} blocos
 */

/** Valor certo do ciclo da profissional de exemplo (o mesmo do painel): R$ 3.330,00. */
const VALOR_CERTO = 333000;
/** Valor sem o desconto da falta: o erro comum de quem não olha o ajuste. */
const VALOR_ERRADO = 336000;

/** Endereço antigo da MediQuo, que as mensagens pedem para não usar. */
const TOMADOR_ANTIGO = Object.freeze({
  endereco: 'Rua da Constituição, 788, Sala 301, Nossa Senhora da Abadia',
  municipio: 'Uberaba / MG',
  cep: '38025-110',
});

/** @type {ReadonlyArray<{id: TipoErro, rotulo: string}>} */
export const ERROS_POSSIVEIS = Object.freeze([
  { id: 'tomador', rotulo: 'Endereço antigo, de Uberaba' },
  { id: 'competencia', rotulo: 'Competência de outro mês' },
  { id: 'impostos', rotulo: 'COFINS com 1%' },
  { id: 'iss', rotulo: 'ISS não retido em BH' },
  { id: 'valor', rotulo: 'Valor sem o desconto' },
]);

/**
 * @param {string} id
 * @param {string} rotulo
 * @param {string} valor
 * @param {number} coluna
 * @param {number} [largura]
 * @returns {Celula}
 */
const celula = (id, rotulo, valor, coluna, largura = 1) => ({
  id, rotulo, valor, coluna, largura,
});

/**
 * Monta a nota com os erros escolhidos e com o que foi digitado por cima.
 * @param {{numero: string, erros?: ReadonlySet<TipoErro>, edicoes?: ReadonlyMap<string, string>, cancelada?: boolean}} opcoes
 * @returns {Nota}
 */
export const montarNota = ({
  numero, erros = new Set(), edicoes = new Map(), cancelada = false,
}) => {
  const valor = erros.has('valor') ? VALOR_ERRADO : VALOR_CERTO;
  const pis = applyRate(valor, PIS.basisPoints);
  const cofins = applyRate(valor, erros.has('impostos') ? 100 : COFINS.basisPoints);
  const csll = applyRate(valor, CSLL.basisPoints);
  const irrf = applyRate(valor, IRRF.basisPoints);
  const antigo = erros.has('tomador');
  const t = TOMADOR_DISPLAY;
  const blocos = [
    {
      titulo: 'Dados da NFS-e',
      linhas: [[
        celula('numero', 'Número da NFS-e', numero, 0),
        celula('competencia', 'Competência da NFS-e', erros.has('competencia') ? '26/10/2026' : '22/12/2026', 1),
        celula('emissao', 'Data e hora da emissão da NFS-e', '22/12/2026 14:05:10', 2, 2),
      ]],
    },
    {
      titulo: 'Prestador / Fornecedor',
      linhas: [[
        celula('prestadorNome', 'Nome / Nome Empresarial', 'ANA RIBEIRO PSICOLOGIA LTDA', 0, 2),
        celula('prestadorCnpj', 'CNPJ / CPF / NIF', '00.000.000/0001-91', 2),
        celula('prestadorMunicipio', 'Município / Sigla UF', 'Belo Horizonte / MG', 3),
      ]],
    },
    {
      titulo: 'Tomador / Adquirente',
      linhas: [[
        celula('tomadorNome', 'Nome / Nome Empresarial', t.razaoSocial, 0, 2),
        celula('tomadorCnpj', 'CNPJ / CPF / NIF', t.cnpj, 2),
        celula('tomadorMunicipio', 'Município / Sigla UF', antigo ? TOMADOR_ANTIGO.municipio : `${t.municipio} / ${t.uf}`, 3),
      ], [
        celula('tomadorEndereco', 'Endereço', antigo
          ? TOMADOR_ANTIGO.endereco : `${t.endereco}, ${t.numero}, ${t.complemento}, ${t.bairro}`, 0, 3),
        celula('tomadorCep', 'CEP', antigo ? TOMADOR_ANTIGO.cep : t.cep, 3),
      ]],
    },
    {
      titulo: 'Serviço prestado',
      linhas: [[
        celula('descricao', 'Descrição do Serviço', 'Atendimentos de psicologia', 0, 2),
        celula('valor', 'Valor da Operação / Serviço', formatMoney(valor), 2, 2),
      ]],
    },
    {
      titulo: 'Tributação municipal e federal',
      linhas: [[
        celula('iss', 'Retenção do ISSQN', erros.has('iss') ? 'Não Retido' : 'Retido pelo Tomador', 0, 2),
        celula('total', 'Retenções Federais', formatMoney(pis + cofins + csll + irrf), 2, 2),
      ], [
        celula('pis', 'PIS', formatMoney(pis), 0),
        celula('cofins', 'COFINS', formatMoney(cofins), 1),
        celula('csll', 'CSLL', formatMoney(csll), 2),
        celula('irrf', 'IRRF', formatMoney(irrf), 3),
      ]],
    },
  ];
  return {
    numero,
    cancelada,
    blocos: blocos.map((b) => ({
      ...b,
      linhas: b.linhas.map((l) => l.map((c) => ({ ...c, valor: edicoes.get(c.id) ?? c.valor }))),
    })),
  };
};
