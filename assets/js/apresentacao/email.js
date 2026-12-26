/**
 * @file Apresentação: o e-mail que o financeiro recebe (textos de `Templates_Email` e anexos do
 * ciclo de exemplo): no prazo, atrasados e com exceção de atraso.
 */

import { byId, createEl, createIcon } from '../ui/dom.js';
import { criarEscolha } from './componentes.js';
import {
  AREA, CICLO, FIM_JANELA, enviosEm, nomeDaNf, nomeDoIndividual,
} from './dados.js';

/** @typedef {import('../gestao/envios-view.js').EnvioNfGestao} EnvioNfGestao */

const PERIODO = 'Dezembro (21/11/2026 a 20/12/2026)';
const PRAZO = 'dia 26 às 18h';
const EM_EXCECAO = 'Eduarda Gomes';

/** @param {EnvioNfGestao} e */
const semNota = (e) => e.situacao === 'PENDENTE' || e.situacao === 'TRAVADA';

const NO_PRAZO = enviosEm(CICLO.prazoNf);
const NO_FIM = enviosEm(FIM_JANELA);
const PENDENTES = NO_PRAZO.filter(semNota).map((e) => e.nome);
const NOTAS_NO_PRAZO = NO_PRAZO.filter((e) => e.situacao === 'ENVIADA');
const ATRASADAS = NO_FIM.filter((e) => e.situacao === 'ENVIADA' && e.janela === 'ATRASO');

/**
 * @typedef {Object} Email
 * @property {string} id
 * @property {string} rotulo
 * @property {string} hora
 * @property {string} assunto
 * @property {string} corpo
 * @property {EnvioNfGestao[]} notas
 * @property {{nome: string, arquivos: string[]}} zip
 * @property {string} quando
 */

const ABERTURA = `Olá,\n\nSeguem as notas fiscais de ${AREA} recebidas até o prazo (${PRAZO}), a planilha base e os relatórios individuais.\n\nAinda sem nota:\n`;
const ZIP_NO_PRAZO = Object.freeze({
  nome: `Relatorios individuais - ${AREA} - Dezembro 2026.zip`,
  arquivos: NO_PRAZO.filter((e) => e.valorFinalCentavos).map(nomeDoIndividual),
});

/** @type {ReadonlyArray<Email>} */
const EMAILS = Object.freeze([
  {
    id: 'prazo',
    rotulo: 'Notas do prazo',
    hora: '26/12/2026 18:01',
    assunto: `NFs ${AREA} · ${PERIODO}`,
    corpo: `${ABERTURA}${PENDENTES.join('\n')}`,
    notas: NOTAS_NO_PRAZO,
    zip: ZIP_NO_PRAZO,
    quando: 'Sai para cada área logo depois do prazo, a partir das 18h01 do dia 26, mesmo que falte alguém.',
  },
  {
    id: 'atrasadas',
    rotulo: 'Notas em atraso',
    hora: '31/12/2026 23:59',
    assunto: `NFs em atraso ${AREA} · ${PERIODO}`,
    corpo: `Olá,\n\nSeguem as notas fiscais de ${AREA} recebidas depois do prazo (${PRAZO}).\n\nAinda sem nota:\n${
      NO_FIM.filter(semNota).map((e) => e.nome).join('\n')}`,
    notas: ATRASADAS,
    zip: {
      nome: `Relatorios individuais - ${AREA} - Dezembro 2026 - atrasados.zip`,
      arquivos: ATRASADAS.map(nomeDoIndividual),
    },
    quando: 'Sai no último dia do mês, às 23h59, e só se alguma nota chegou depois do prazo.',
  },
  {
    id: 'excecao',
    rotulo: 'Com exceção',
    hora: '26/12/2026 18:01',
    assunto: `NFs ${AREA} · ${PERIODO}`,
    corpo: `${ABERTURA}${PENDENTES.filter((n) => n !== EM_EXCECAO).join('\n')}\n\nEXCEÇÃO DE ATRASO CONCEDIDA\n`
      + 'Os profissionais abaixo não devem ser tratados como atrasados: a nota fiscal será enviada em resposta a este e-mail, '
      + `assim que puder ser emitida.\n\nJustificativa: Prefeitura fora do ar\n${EM_EXCECAO}`,
    notas: NOTAS_NO_PRAZO,
    zip: ZIP_NO_PRAZO,
    quando: 'Quando o atraso é justificado, a gestão registra a exceção e ela aparece no próprio e-mail, com o motivo.',
  },
]);

/**
 * @param {string} nome
 * @returns {HTMLElement}
 */
const anexo = (nome) => createEl('li', {
  className: 'anexo', children: [createIcon('file', 16), createEl('span', { text: nome })],
});

/**
 * ZIP que abre para mostrar o conteúdo.
 * @param {Email['zip']} zip
 * @returns {HTMLElement}
 */
const anexoZip = (zip) => createEl('li', {
  className: 'anexo anexo-zip',
  children: [createEl('details', {
    children: [
      createEl('summary', { children: [createIcon('file', 16), createEl('span', { text: zip.nome }), createIcon('chevron', 16)] }),
      createEl('ul', { children: zip.arquivos.map((a) => createEl('li', { text: a })) }),
    ],
  })],
});

/** @returns {void} */
const criarEmail = () => {
  criarEscolha(byId('emailAbas'), EMAILS, (id) => {
    const e = EMAILS.find((x) => x.id === id) ?? EMAILS[0];
    byId('emailAssunto').textContent = e.assunto;
    byId('emailHora').textContent = e.hora;
    byId('emailCorpo').textContent = e.corpo;
    byId('emailQuando').textContent = e.quando;
    byId('emailQtd').textContent = `${e.notas.length + 2} anexos`;
    byId('emailAnexos').replaceChildren(
      anexo('relatorio_horas_dezembro.xlsx'),
      anexoZip(e.zip),
      ...e.notas.map((n) => anexo(nomeDaNf(n))),
    );
  });
};

export default criarEmail;
