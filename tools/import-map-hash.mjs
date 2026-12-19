#!/usr/bin/env node
/**
 * @file Recalcula o hash CSP do import map inline do verificador/index.html.
 *
 * Uso: `node tools/import-map-hash.mjs`
 * Rode sempre que alterar o bloco <script type="importmap"> e cole o valor
 * impresso na diretiva script-src do vercel.json (substituindo o anterior).
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const indexPath = fileURLToPath(new URL('../verificador/index.html', import.meta.url));
const html = readFileSync(indexPath, 'utf8');
const match = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);

if (!match) {
  // eslint-disable-next-line no-console
  console.error('Import map não encontrado em verificador/index.html');
  process.exit(1);
}

const hash = createHash('sha256').update(match[1], 'utf8').digest('base64');
// eslint-disable-next-line no-console
console.log(`'sha256-${hash}'`);
