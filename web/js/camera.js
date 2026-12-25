// Lupa: a câmera do leitor. Abre a de trás do celular e procura um código de barras em cada quadro.
//
// O Android traz um leitor pronto (BarcodeDetector); o iPhone e o PC, não: ali quem lê é js/leitor.js.
// Nenhuma imagem sai do aparelho.

import { criarLeitura, lerCodigo, paraCinza } from './leitor.js';

const DESCANSO = 70; // ms entre uma leitura e outra: sobra tempo para a tela
const LARGURA = 1280, ALTURA = 800; // o meio do quadro, no tamanho em que veio: encolher apaga as barras finas
const LADOS_DA_FOTO = [1600, 1000, 2400]; // a foto do celular é grande demais para uma tentativa só

/** Os pontos em cinza de um pedaço da imagem. `lado` encolhe o maior lado até esse tanto. */
function pontos(tela, fonte, [x, y, l, a], lado = Infinity) {
  const k = Math.min(1, lado / Math.max(l, a));
  tela.width = Math.round(l * k);
  tela.height = Math.round(a * k);
  const lapis = tela.getContext('2d', { willReadFrequently: true });
  lapis.drawImage(fonte, x, y, l, a, 0, 0, tela.width, tela.height);
  const { data } = lapis.getImageData(0, 0, tela.width, tela.height);
  return [paraCinza(data, tela.width, tela.height), tela.width, tela.height];
}

async function leitorDoNavegador() {
  try {
    const formatos = await window.BarcodeDetector?.getSupportedFormats();
    return formatos?.includes('ean_13') ? new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'].filter((f) => formatos.includes(f)) }) : null;
  } catch {
    return null;
  }
}

/** Por que a câmera não abriu: 'negada', 'ocupada' ou 'sem' (não há, ou o navegador não deixa usar). */
const motivo = (e) => (/NotAllowed|Security/.test(e?.name) ? 'negada' : /NotReadable|Abort/.test(e?.name) ? 'ocupada' : 'sem');

