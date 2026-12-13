// Lupa: papel de parede.
//
// É pintado UMA vez num canvas fixo e opaco, do tamanho exato da janela. Parado, ele custa uma
// cópia de memória por quadro e nada mais: quem se mexe por cima é o conteúdo.
//
// Também pinta a "borda do topo": uma cópia da faixa de cima do papel de parede que vai ficando
// transparente para baixo. No nível leve do vidro ela fica entre o conteúdo e a barra flutuante,
// então o conteúdo dissolve no papel de parede antes de passar por baixo do vidro.

import { debounce } from './util.js';

// manchas grandes e macias: as cores dos três mercados, bem lavadas, mais lilás e amarelo
const MANCHAS = [
  { x: 0.06, y: 0.00, r: 0.58, cor: [128, 172, 255], a: 0.66 },
  { x: 0.94, y: 0.04, r: 0.50, cor: [255, 186, 142], a: 0.62 },
  { x: 0.52, y: 0.46, r: 0.44, cor: [202, 186, 255], a: 0.40 },
  { x: 0.14, y: 0.98, r: 0.56, cor: [128, 228, 198], a: 0.58 },
  { x: 0.98, y: 0.90, r: 0.48, cor: [255, 224, 140], a: 0.46 },
];

// discos de luz (como luzes fora de foco): dão ao vidro alguma coisa para dobrar na borda
const DISCOS = [
  { x: 0.215, y: 0.105, r: 0.150, a: 0.30 },
  { x: 0.470, y: 0.020, r: 0.085, a: 0.26 },
  { x: 0.705, y: 0.150, r: 0.205, a: 0.24 },
  { x: 0.905, y: 0.070, r: 0.070, a: 0.28 },
  { x: 0.090, y: 0.560, r: 0.190, a: 0.20 },
  { x: 0.360, y: 0.350, r: 0.075, a: 0.22 },
  { x: 0.860, y: 0.540, r: 0.130, a: 0.20 },
  { x: 0.600, y: 0.840, r: 0.240, a: 0.18 },
  { x: 0.300, y: 0.780, r: 0.095, a: 0.20 },
];

export function criarFundo(canvas, borda) {
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  const ouvintes = new Set();
  const fundo = { canvas, ctx, escala: 1, largura: 0, altura: 0 };

  function pintar() {
    const escala = Math.min(window.devicePixelRatio || 1, 2);
    const lc = canvas.clientWidth || window.innerWidth;
    const ac = canvas.clientHeight || window.innerHeight;
    const L = Math.max(1, Math.round(lc * escala));
    const A = Math.max(1, Math.round(ac * escala));
    canvas.width = L;
    canvas.height = A;
    Object.assign(fundo, { escala, largura: lc, altura: ac });

    const base = ctx.createLinearGradient(0, 0, 0, A);
    base.addColorStop(0, '#eef2fb');
    base.addColorStop(1, '#e3e9f6');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, L, A);

    const lado = Math.max(L, A);
    for (const m of MANCHAS) {
      const g = ctx.createRadialGradient(m.x * L, m.y * A, 0, m.x * L, m.y * A, m.r * lado);
      const [r, gg, b] = m.cor;
      g.addColorStop(0, `rgba(${r},${gg},${b},${m.a})`);
      g.addColorStop(0.55, `rgba(${r},${gg},${b},${m.a * 0.42})`);
      g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, L, A);
    }

    const menor = Math.min(L, A * 1.4);
    for (const d of DISCOS) {
      const cx = d.x * L, cy = d.y * A, raio = d.r * menor;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, raio);
      g.addColorStop(0, `rgba(255,255,255,${d.a * 0.30})`);
      g.addColorStop(0.78, `rgba(255,255,255,${d.a * 0.62})`);
      g.addColorStop(0.955, `rgba(255,255,255,${d.a})`);
      g.addColorStop(0.985, `rgba(255,255,255,${Math.min(1, d.a * 1.9)})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, raio, 0, Math.PI * 2);
      ctx.fill();
    }

    // grão fino: esconde os degraus que um degradê tão suave deixa em 8 bits
    const img = ctx.getImageData(0, 0, L, A);
    const px = img.data;
    let semente = 20261213;
    for (let i = 0; i < px.length; i += 4) {
      semente = (Math.imul(semente, 1664525) + 1013904223) >>> 0;
      const n = ((semente >>> 24) / 255 - 0.5) * 5;
      px[i] += n;
      px[i + 1] += n;
      px[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);

    pintarBorda();
    for (const fn of ouvintes) fn(fundo);
  }

  function pintarBorda() {
    const leve = document.documentElement.dataset.vidro === 'leve';
    const topo = document.getElementById('topo');
    if (!leve || !topo || !canvas.width) {
      borda.hidden = true;
      return;
    }
    const fim = topo.getBoundingClientRect().bottom; // onde acaba a faixa flutuante
    const altura = Math.ceil(fim + 34);
    const e = fundo.escala;
    borda.hidden = false;
    borda.width = canvas.width;
    borda.height = Math.round(altura * e);
    borda.style.height = `${altura}px`;
    const b = borda.getContext('2d');
    b.globalCompositeOperation = 'copy';
    b.drawImage(canvas, 0, 0, canvas.width, borda.height, 0, 0, borda.width, borda.height);
    b.globalCompositeOperation = 'destination-in';
    const g = b.createLinearGradient(0, 0, 0, borda.height);
    const ini = Math.max(0, (fim - 10) / altura);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(ini, 'rgba(0,0,0,1)');
    for (const [t, a] of [[0.2, 0.9], [0.4, 0.65], [0.6, 0.35], [0.8, 0.1]]) g.addColorStop(ini + (1 - ini) * t, `rgba(0,0,0,${a})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = g;
    b.fillRect(0, 0, borda.width, borda.height);
    b.globalCompositeOperation = 'source-over';
  }

  let ultimo = '';
  const aoRedimensionar = debounce(() => {
    const chave = `${canvas.clientWidth}x${canvas.clientHeight}@${window.devicePixelRatio}`;
    if (chave !== ultimo) {
      ultimo = chave;
      pintar();
    }
  }, 140);
  window.addEventListener('resize', aoRedimensionar, { passive: true });

  fundo.pintar = () => {
    ultimo = `${canvas.clientWidth}x${canvas.clientHeight}@${window.devicePixelRatio}`;
    pintar();
  };
  fundo.pintarBorda = pintarBorda;
  fundo.aoPintar = (fn) => ouvintes.add(fn);
  return fundo;
}
