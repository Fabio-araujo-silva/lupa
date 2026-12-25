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

/**
 * Liga a câmera no <video> e lê até achar um código.
 * @param {{aoLer:(codigo:string)=>void, aoAbrir?:(c:{luz:((ligada:boolean)=>Promise)|null})=>void, aoFalhar:(motivo:string)=>void}} o
 *   luz: liga e desliga a lanterna; null se o aparelho não deixa
 * @returns {{parar:()=>void}}
 */
export function ligarCamera(video, { aoLer, aoAbrir = () => {}, aoFalhar }) {
  const tela = document.createElement('canvas'), leitura = criarLeitura();
  let fluxo = null, relogio = 0, parou = false, pronto = null;

  function parar() {
    parou = true;
    clearTimeout(relogio);
    for (const t of fluxo?.getTracks() ?? []) t.stop();
    video.srcObject = null;
  }

  async function verQuadro() {
    const { videoWidth: L, videoHeight: A } = video;
    if (pronto) {
      try {
        const [achado] = await pronto.detect(video);
        return achado ? { codigo: achado.rawValue } : null;
      } catch {
        pronto = null; // o do aparelho falhou: segue com o nosso
      }
    }
    const l = Math.min(L, LARGURA), a = Math.min(A, ALTURA);
    return lerCodigo(...pontos(tela, video, [(L - l) / 2, (A - a) / 2, l, a]));
  }

  async function procurar() {
    if (parou) return;
    if (!document.hidden && video.readyState >= 2 && video.videoWidth) {
      const codigo = leitura.ver(await verQuadro());
      if (parou) return;
      if (codigo) { aoLer(codigo); return; }
    }
    relogio = setTimeout(procurar, DESCANSO);
  }

  (async () => {
    try {
      const pedido = { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } };
      fluxo = await navigator.mediaDevices.getUserMedia(pedido);
      if (parou) { parar(); return; } // a pessoa fechou antes de a câmera abrir
      const [faixa] = fluxo.getVideoTracks();
      const sabe = faixa.getCapabilities?.() ?? {}, ajustar = (o) => faixa.applyConstraints({ advanced: [o] });
      if (sabe.focusMode?.includes('continuous')) ajustar({ focusMode: 'continuous' }).catch(() => {});
      // de perto a câmera dos celulares novos não foca: com 2x, o código enche a tela a um palmo de distância
      const agora = faixa.getSettings?.().zoom ?? sabe.zoom?.min;
      if (agora > 0 && sabe.zoom.max >= agora * 2) ajustar({ zoom: agora * 2 }).catch(() => {});
      video.srcObject = fluxo;
      await video.play();
      pronto = await leitorDoNavegador();
      if (parou) return;
      aoAbrir({ luz: sabe.torch ? (ligada) => ajustar({ torch: ligada }) : null });
      procurar();
    } catch (e) {
      if (parou) return;
      parar();
      aoFalhar(motivo(e));
    }
  })();

  return { parar };
}

/** O código de barras que aparece numa foto, ou null. */
export async function lerFoto(arquivo) {
  const foto = await createImageBitmap(arquivo), tela = document.createElement('canvas');
  try {
    for (const lado of LADOS_DA_FOTO) {
      const achado = lerCodigo(...pontos(tela, foto, [0, 0, foto.width, foto.height], lado), { aFundo: true });
      if (achado) return achado.codigo;
    }
    return null;
  } finally {
    foto.close();
  }
}
