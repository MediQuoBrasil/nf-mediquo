/**
 * @file Apresentação: as três mensagens de WhatsApp do ciclo (textos cadastrados no AgendaZap).
 */

import { byId, createEl } from '../ui/dom.js';
import { criarEscolha } from './componentes.js';

const PRAZO = '📅 *Prazo:* a nota deve ser emitida e anexada no portal até o dia 26, às 18h.\n\n'
  + '⚠️ *Notas anexadas depois desse prazo não entram no pagamento e ficam pendentes para o próximo ciclo de pagamento.*';

const RODAPE = `🔗 *Portal:* https://nf-mediquo.vercel.app/

⚠️ *Atenção aos dados do tomador:* confira antes de emitir e NÃO utilize os dados de Uberaba. Os dados corretos são:

CNPJ: 38.545.772/0001-81
Razão social: Mediquo Saúde Conectada Ltda
Endereço: Rua Santa Rita Durão, nº 20 – Sala 801
Bairro: Funcionários – Belo Horizonte/MG
CEP: 30140-110
E-mail: adm@mediquo.com.br

*ISS retido:* *prestadores* com CNPJ registrado em *Belo Horizonte* devem emitir a nota com ISS retido.

*Cancelamento:* nenhuma nota deve ser cancelada sem comunicação prévia com o financeiro da MediQuo, principalmente após a virada do mês de competência.`;

/** @type {ReadonlyArray<{id: string, rotulo: string, hora: string, quando: string, quem: string, texto: string}>} */
const MENSAGENS = Object.freeze([
  {
    id: 'disponivel',
    rotulo: 'Nota disponível',
    hora: '16:42',
    quando: 'Assim que a gestão publica o relatório.',
    quem: 'Todos que têm valor a receber no ciclo.',
    texto: 'O relatório para emissão da nota fiscal referente aos serviços de saúde prestados à MediQuo já está disponível no portal.\n\n'
      + `${PRAZO}\n\n${RODAPE}`,
  },
  {
    id: 'lembrete',
    rotulo: 'Lembrete diário',
    hora: '08:00',
    quando: 'Todos os dias, a partir das 8h, do dia seguinte à publicação até o dia 26.',
    quem: 'Só quem ainda não tem nota aceita.',
    texto: 'Até o momento, não identificamos no portal o anexo da nota fiscal referente aos serviços de saúde prestados à MediQuo. '
      + `O relatório para emissão continua disponível no portal.\n\n${PRAZO}\n\n${RODAPE}`,
  },
  {
    id: 'critico',
    rotulo: 'Último aviso',
    hora: '12:00',
    quando: 'No dia 26, às 12h e às 16h.',
    quem: 'Só quem ainda não tem nota aceita.',
    texto: '🚨 *Último aviso: o prazo para anexar a nota fiscal termina HOJE, às 18h.*\n\n'
      + '*Até o momento, não identificamos no portal o anexo da nota fiscal referente aos serviços de saúde prestados à MediQuo.*\n\n'
      + '⚠️ *Se a nota não for anexada até as 18h de hoje, não haverá pagamento neste ciclo, e o valor ficará pendente para o próximo ciclo de pagamento.*\n\n'
      + `${RODAPE}`,
  },
]);

/**
 * `*negrito*` do WhatsApp → nós de texto e <strong>.
 * @param {string} texto
 * @returns {Node[]}
 */
const formatar = (texto) => texto.split(/(\*[^*\n]+\*)/).filter(Boolean).map((parte) => (/^\*[^*\n]+\*$/.test(parte)
  ? createEl('strong', { text: parte.slice(1, -1) })
  : document.createTextNode(parte)));

/** @returns {void} */
const criarWhatsapp = () => {
  const conversa = byId('zapConversa');
  criarEscolha(byId('zapAbas'), MENSAGENS, (id) => {
    const m = MENSAGENS.find((x) => x.id === id) ?? MENSAGENS[0];
    byId('zapQuando').textContent = m.quando;
    byId('zapQuem').textContent = m.quem;
    conversa.replaceChildren(createEl('div', {
      className: 'zap-balao',
      children: [
        createEl('p', { className: 'zap-texto', children: formatar(m.texto) }),
        createEl('span', { className: 'zap-hora', text: m.hora }),
      ],
    }));
    conversa.scrollTop = 0;
  });
};

export default criarWhatsapp;
