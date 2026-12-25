// Lupa: a câmera do leitor. Abre a de trás do celular e procura um código de barras em cada quadro.
//
// O Android traz um leitor pronto (BarcodeDetector); o iPhone e o PC, não: ali quem lê é js/leitor.js.
// Nenhuma imagem sai do aparelho.

import { criarLeitura, lerCodigo, paraCinza } from './leitor.js';

const DESCANSO = 70; // ms entre uma leitura e outra: sobra tempo para a tela
const LARGURA = 1280, ALTURA = 800; // o meio do quadro, no tamanho em que veio: encolher apaga as barras finas
const LADOS_DA_FOTO = [1600, 1000, 2400]; // a foto do celular é grande demais para uma tentativa só

