/**
 * @file Apresentação do processo de notas fiscais ao financeiro (`/apresentacao/`).
 * Telas e regras reais do portal com dados fictícios; nada é enviado a servidor nenhum.
 */

import { byId } from '../ui/dom.js';
import criarAbertura from './abertura.js';
import criarAcompanhamento from './acompanhamento.js';
import criarCalendario from './calendario.js';
import criarEmail from './email.js';
import criarGestaoRelatorio from './gestao-relatorio.js';
import criarNavegacao from './navegacao.js';
import criarRelatorio from './relatorio.js';
import criarSimulador from './simulador.js';
import criarWhatsapp from './whatsapp.js';

const iniciar = () => {
  criarAbertura();
  criarCalendario();
  criarGestaoRelatorio();
  criarWhatsapp();
  criarRelatorio();
  const simulador = criarSimulador();
  criarAcompanhamento();
  criarEmail();
  criarNavegacao();

  const observador = new IntersectionObserver((entradas) => {
    if (!entradas.some((e) => e.isIntersecting)) return;
    observador.disconnect();
    simulador.aquecer();
  }, { rootMargin: '100% 0px' });
  observador.observe(byId('simulador'));
};

iniciar();
