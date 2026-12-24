/**
 * @file Pré-processamento da página renderizada antes do OCR.
 *
 * Separa tinta e fundo pelo limiar de Otsu (luminância): o fundo vira branco e a tinta
 * mantém seu tom de cinza; depois apaga as linhas longas das grades.
 * Motivo: no DANFSe nacional os rótulos de seção ("TOMADOR / ADQUIRENTE",
 * "VALOR TOTAL DA NFS-e") ficam sobre faixas cinza e logo abaixo de linhas grossas
 * da grade; o Tesseract junta essas linhas ao texto ("WVALORTOTALDANFSe —") e os
 * rótulos deixam de ser reconhecidos. Com fundo branco e linhas apagadas, sai legível.
 * Só roda no caminho do OCR: PDF com texto digital não passa por aqui.
 *
 * Tudo em memória, num único `getImageData`/`putImageData` (~22 MB numa página
 * A4 a 2000 px) — custo de dezenas de ms, desprezível perto do OCR (segundos).
 */

import { createLogger } from './logger.js';

const log = createLogger('image-preprocess');

/** Pesos da luminância (ITU-R BT.601), em inteiros (soma 256) para evitar float. */
const LUMA = Object.freeze({ r: 77, g: 150, b: 29 });

/**
 * Traço preto contínuo (px) a partir do qual é linha de tabela, não letra.
 * Na largura de OCR (~2000 px) uma letra tem ~25 px de altura e nenhum traço
 * passa de ~40 px; as linhas das grades das notas têm centenas de pixels.
 * Proporcional à largura para valer em outras resoluções.
 * @param {number} width
 * @returns {number}
 */
const minLineRun = (width) => Math.max(60, Math.round(width * 0.06));

/**
 * Limiar de Otsu: o valor de cinza que melhor separa as duas classes do histograma.
 * @param {Uint32Array} histogram  256 posições.
 * @param {number} total           Total de pixels.
 * @returns {number} Limiar (0–255); pixel com luminância > limiar vira branco.
 */
export const otsuThreshold = (histogram, total) => {
  let sumAll = 0;
  for (let value = 0; value < 256; value += 1) sumAll += value * histogram[value];

  let sumBackground = 0;
  let weightBackground = 0;
  let bestVariance = -1;
  let threshold = 127;
  for (let value = 0; value < 256; value += 1) {
    weightBackground += histogram[value];
    sumBackground += value * histogram[value];
    const weightForeground = total - weightBackground;
    if (weightForeground === 0) break;
    if (weightBackground > 0) {
      const meanBackground = sumBackground / weightBackground;
      const meanForeground = (sumAll - sumBackground) / weightForeground;
      const variance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
      if (variance > bestVariance) {
        bestVariance = variance;
        threshold = value;
      }
    }
  }
  return threshold;
};

/**
 * Apaga (marca como branco) as sequências de pixels pretos mais longas que `minRun`,
 * na horizontal e na vertical: são as linhas das grades. Coladas ao texto, elas fazem o
 * Tesseract embaralhar a linha inteira ("WVALORTOTALDANFSe —").
 * @param {Uint8Array} ink     1 = preto, 0 = branco (alterado no lugar).
 * @param {number} width
 * @param {number} height
 * @param {number} minRun
 * @returns {number} Pixels apagados.
 */
export const removeLongLines = (ink, width, height, minRun) => {
  /** @type {number[]} Índices a apagar (marcados nas duas direções antes de apagar). */
  const toClear = [];
  /**
   * Percorre uma sequência de pixels e marca os trechos pretos longos.
   * @param {number} start  Índice do primeiro pixel.
   * @param {number} step   1 (linha) ou `width` (coluna).
   * @param {number} length
   * @returns {void}
   */
  const scan = (start, step, length) => {
    let runStart = -1;
    for (let i = 0; i <= length; i += 1) {
      const black = i < length && ink[start + i * step] === 1;
      if (black && runStart < 0) runStart = i;
      if (!black && runStart >= 0) {
        if (i - runStart >= minRun) {
          for (let k = runStart; k < i; k += 1) toClear.push(start + k * step);
        }
        runStart = -1;
      }
    }
  };
  for (let y = 0; y < height; y += 1) scan(y * width, 1, width);
  for (let x = 0; x < width; x += 1) scan(x, width, height);
  toClear.forEach((index) => { ink[index] = 0; }); // eslint-disable-line no-param-reassign
  return toClear.length;
};

/**
 * Limpa o canvas no próprio lugar: fundo (inclusive faixas cinza) vira branco, linhas das
 * grades são apagadas e a tinta mantém o tom de cinza original.
 * Falha no acesso aos pixels não interrompe a leitura: o OCR segue com a imagem original.
 * @param {HTMLCanvasElement} canvas
 * @returns {void}
 */
export const cleanCanvasForOcr = (canvas) => {
  const stopTimer = log.time('limpeza da imagem');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || canvas.width === 0 || canvas.height === 0) {
    log.warn('canvas indisponível para limpeza; OCR segue com a imagem original');
    return;
  }
  try {
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = image;
    const total = data.length / 4;
    const luma = new Uint8Array(total);
    const histogram = new Uint32Array(256);
    for (let pixel = 0, offset = 0; pixel < total; pixel += 1, offset += 4) {
      // eslint-disable-next-line no-bitwise -- divisão inteira por 256.
      const value = (data[offset] * LUMA.r + data[offset + 1] * LUMA.g + data[offset + 2] * LUMA.b) >> 8;
      luma[pixel] = value;
      histogram[value] += 1;
    }

    const threshold = otsuThreshold(histogram, total);
    const ink = new Uint8Array(total);
    for (let pixel = 0; pixel < total; pixel += 1) ink[pixel] = luma[pixel] > threshold ? 0 : 1;
    const linePixels = removeLongLines(ink, canvas.width, canvas.height, minLineRun(canvas.width));

    // Fundo (e linhas apagadas) → branco; tinta mantém o tom de cinza original:
    // o reconhecedor LSTM usa a borda suavizada das letras, e o preto puro afina dígitos
    // de escaneamentos reais ("0" virava "6", "801" virava "BO1").
    for (let pixel = 0, offset = 0; pixel < total; pixel += 1, offset += 4) {
      const gray = ink[pixel] === 1 ? luma[pixel] : 255;
      data[offset] = gray;
      data[offset + 1] = gray;
      data[offset + 2] = gray;
      data[offset + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    log.info('página limpa para OCR', { threshold, linePixels, elapsedMs: stopTimer() });
  } catch (error) {
    // Ex.: canvas "tainted" ou falta de memória. A leitura continua sem o pré-processamento.
    log.warn('não foi possível limpar a imagem; OCR segue com a imagem original', {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
};

export default cleanCanvasForOcr;
