/**
 * @file Apresentação: acompanhamento dos envios pela gestão, em momentos diferentes do ciclo.
 * Tela real (`envios-view.js`) com o ciclo de exemplo.
 */

import criarEnviosView from '../gestao/envios-view.js';
import { estadoDoCiclo } from '../portal/situacao.js';
import { instanteSp } from '../demo/dados.js';
import { byId } from '../ui/dom.js';
import { criarEscolha } from './componentes.js';
import { CICLO, FIM_JANELA, enviosEm } from './dados.js';

/** @type {ReadonlyArray<{id: string, rotulo: string, instante: number, nota: string}>} */
const MOMENTOS = Object.freeze([
  {
    id: 'publicado', rotulo: '21/12, 17h', instante: instanteSp('2026-12-21T17:00'), nota: 'O relatório acabou de ser publicado. Todos recebem o primeiro WhatsApp.',
  },
  {
    id: 'erro', rotulo: '22/12, 14h30', instante: instanteSp('2026-12-22T14:30'), nota: 'Duas notas recebidas. A da Ana tinha erro e ficou retida, com a explicação na tela dela.',
  },
  {
    id: 'meio', rotulo: '23/12, 18h', instante: instanteSp('2026-12-23T18:00'), nota: 'A Ana corrigiu a nota no mesmo dia. Quem está pendente recebe lembrete todo dia às 8h.',
  },
  {
    id: 'prazo', rotulo: '26/12, 11h', instante: instanteSp('2026-12-26T11:00'), nota: 'Dia do prazo. Os três pendentes recebem o último aviso às 12h e às 16h.',
  },
  {
    id: 'fechou', rotulo: '26/12, 18h01', instante: instanteSp('2026-12-26T18:01'), nota: 'Prazo encerrado. O sistema envia ao financeiro as notas recebidas.',
  },
  {
    id: 'fim', rotulo: '31/12, 23h59', instante: FIM_JANELA, nota: 'A nota do Lucas chegou depois do prazo: vai no e-mail de atrasados, separada do pagamento regular.',
  },
]);

/** @returns {void} */
const criarAcompanhamento = () => {
  const view = criarEnviosView();
  const nota = byId('acompNota');
  criarEscolha(byId('acompMomentos'), MOMENTOS, (id) => {
    const m = MOMENTOS.find((x) => x.id === id) ?? MOMENTOS[0];
    nota.textContent = m.nota;
    view.mostrar(enviosEm(m.instante), { ...CICLO, estado: estadoDoCiclo({ ...CICLO, publicado: true }, m.instante) });
  });
};

export default criarAcompanhamento;
