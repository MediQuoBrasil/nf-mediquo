#!/usr/bin/env node
/**
 * @file Testa a ponte BFF → Apps Script chamando a ação `sistema.ping`.
 *
 * Uso (Node 22, na raiz do repositório):
 *   GAS_URL='https://script.google.com/macros/s/{id}/exec' \
 *   GAS_HMAC_SECRET='{mesmo valor das Script Properties}' \
 *   node tools/ping-gas.mjs
 *
 * Usa o mesmo cliente do BFF (server/gas-client.js): se passar aqui, a assinatura,
 * o relógio, o fuso e a implantação do Web App estão corretos. Nunca imprime o segredo.
 *
 * Atenção: com `--env-file`, uma variável já exportada no terminal **vence** o arquivo.
 * Em caso de dúvida, rode `unset GAS_URL GAS_HMAC_SECRET` antes (ou abra um terminal novo).
 */

/**
 * Tamanho e impressão digital (8 primeiros hex do SHA-256) do segredo local,
 * para comparar com o Apps Script sem expor o valor.
 * @returns {string}
 */
const descreverSegredoLocal = () => {
  const segredo = process.env.GAS_HMAC_SECRET ?? '';
  const impressao = createHash('sha256').update(segredo, 'utf8').digest('hex').slice(0, 8);
  return `tamanho=${segredo.length} impressao=${impressao}`;
};

import { createHash } from 'node:crypto';
import { novoIdCorrelacao } from '../server/correlacao.js';
import { chamarGas } from '../server/gas-client.js';

/**
 * @returns {Promise<number>} Código de saída do processo.
 */
const main = async () => {
  const cid = novoIdCorrelacao();
  try {
    const resposta = await chamarGas('sistema.ping', {}, { cid, idempotente: true });
    if (!resposta.ok) {
      console.error(`Apps Script recusou: ${resposta.codigo} (${resposta.mensagem ?? 'sem mensagem'})`);
      console.error(`ID de correlação para buscar nos logs do Apps Script: ${cid}`);
      if (resposta.codigo === 'NAO_AUTORIZADO') {
        console.error(`Segredo usado neste teste: ${descreverSegredoLocal()} (compare com o Apps Script)`);
      }
      return 1;
    }
    console.log('Ponte OK:', JSON.stringify(resposta.dados));
    return 0;
  } catch (erro) {
    const codigo = erro && typeof erro === 'object' && 'codigo' in erro ? erro.codigo : 'ERRO';
    console.error(`Falha: ${codigo} — ${erro instanceof Error ? erro.message : String(erro)}`);
    console.error(`ID de correlação: ${cid}`);
    return 1;
  }
};

process.exitCode = await main();
