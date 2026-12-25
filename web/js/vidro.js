// Lupa: o vidro.
//
// Três níveis (html[data-vidro]), do mais bonito ao mais barato:
//   cheio  refração de verdade no que passa por baixo da barra (backdrop-filter com mapa de
//          deslocamento: a técnica de Chris Feijoo, kube.io). Pede placa de vídeo e Chromium.
//   fosco  só desfoque.
//   leve   nenhum filtro por quadro. O conteúdo dissolve no papel de parede antes de chegar na
//          barra (fundo.js), então por baixo do vidro só existe papel de parede, que está parado.
//          Por isso a refração dele pode ser calculada UMA vez e guardada como imagem: o vidro
//          continua dobrando a luz na borda, e rolar a página não custa nada a mais.
//
// O nível automático olha se o navegador está desenhando com placa de vídeo. Um medidor de
// quadros confere durante o uso e, se a tela cair de 50 por segundo, baixa um nível (nunca sobe).

import { $, $$, s, guarda, aviso, debounce } from './util.js';

const NOME = { cheio: 'Líquido', fosco: 'Fosco', leve: 'Leve' };
const ORDEM = ['cheio', 'fosco', 'leve'];

// ---------- óptica do bisel ----------

const N_VIDRO = 1.5;   // índice de refração do vidro
const AMOSTRAS = 127;  // amostras do perfil, da borda de fora até o fim do bisel
const BISEL = 16;      // largura do bisel, em px
const ESPESSURA = 30;  // altura do vidro, em px: quanto maior, mais a borda dobra o que está embaixo
const DESFOQUE = 4.6;  // o que passa por baixo fica macio o bastante para o texto da barra continuar legível

/** Perfil do bisel: "squircle" convexo. x = 0 na borda de fora, 1 onde o bisel vira topo plano. */
const alturaDoBisel = (x) => Math.pow(1 - Math.pow(1 - x, 4), 0.25);

let perfilPronto = null;
/** Para cada distância da borda: quantos px para dentro um raio vertical é desviado (lei de Snell). */
function perfilDeRefracao() {
  if (perfilPronto) return perfilPronto;
  const desvio = new Float32Array(AMOSTRAS);
  const d = 0.0005;
  let max = 0;
  for (let i = 0; i < AMOSTRAS; i++) {
    const x = (i + 0.5) / AMOSTRAS;
    const x0 = Math.max(0, x - d);
    const x1 = Math.min(1, x + d);
    const inclinacao = ((alturaDoBisel(x1) - alturaDoBisel(x0)) / (x1 - x0)) * (ESPESSURA / BISEL);
    const incidencia = Math.atan(inclinacao);
    const refratado = Math.asin(Math.sin(incidencia) / N_VIDRO);
    desvio[i] = alturaDoBisel(x) * ESPESSURA * Math.tan(incidencia - refratado);
    if (desvio[i] > max) max = desvio[i];
  }
  perfilPronto = { desvio, max };
  return perfilPronto;
}

/**
 * Campo de deslocamento de um retângulo arredondado: para cada pixel, de onde (dx, dy) a imagem
 * de baixo deve ser buscada. O desvio depende só da distância até a borda e aponta para dentro.
 */
function campoDeRefracao(w, h, raio, bisel, ganho) {
  const perfil = perfilDeRefracao();
  const dx = new Float32Array(w * h);
  const dy = new Float32Array(w * h);
  const r = Math.max(0, Math.min(raio, w / 2, h / 2));
  for (let y = 0; y < h; y++) {
    const cy = y + 0.5;
    const ay = cy < r ? r - cy : cy > h - r ? cy - (h - r) : 0;
    const sy = cy < h / 2 ? 1 : -1;
    for (let x = 0; x < w; x++) {
      const cx = x + 0.5;
      const ax = cx < r ? r - cx : cx > w - r ? cx - (w - r) : 0;
      const sx = cx < w / 2 ? 1 : -1;
      let dist, nx, ny;
      if (ax > 0 && ay > 0) { // dentro de um canto
        const m = Math.hypot(ax, ay);
        dist = r - m;
        nx = sx * (ax / m);
        ny = sy * (ay / m);
      } else { // encostado num lado reto
        const bx = Math.min(cx, w - cx);
        const by = Math.min(cy, h - cy);
        if (bx < by) { dist = bx; nx = sx; ny = 0; } else { dist = by; nx = 0; ny = sy; }
      }
      if (dist <= 0 || dist >= bisel) continue;
      const i = Math.min(AMOSTRAS - 1, Math.floor((dist / bisel) * AMOSTRAS));
      const k = y * w + x;
      dx[k] = nx * perfil.desvio[i] * ganho;
      dy[k] = ny * perfil.desvio[i] * ganho;
    }
  }
  return { dx, dy, max: perfil.max * ganho };
}

const raioDe = (el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;

// ---------- nível cheio: o mapa vira filtro SVG usado em backdrop-filter ----------

let serie = 0;
function filtroDeRefracao(el) {
  const caixa = el.getBoundingClientRect();
  const w = Math.round(caixa.width);
  const h = Math.round(caixa.height);
  if (w < 8 || h < 8) return;
  const raio = raioDe(el);
  const chave = `f${w}x${h}r${raio}`;
  if (el.dataset.refr === chave) return;
  el.dataset.refr = chave;

  const campo = campoDeRefracao(w, h, raio, Math.min(BISEL, h / 2 - 1), 1);
  const tela = document.createElement('canvas');
  tela.width = w;
  tela.height = h;
  const ctx = tela.getContext('2d');
  const img = ctx.createImageData(w, h);
  const p = img.data;
  const esc = 127 / campo.max; // vermelho = eixo x, verde = eixo y, 128 = parado
  for (let k = 0, i = 0; k < campo.dx.length; k++, i += 4) {
    p[i] = 128 + Math.round(campo.dx[k] * esc);
    p[i + 1] = 128 + Math.round(campo.dy[k] * esc);
    p[i + 2] = 128;
    p[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const id = `refr-${++serie}`;
  const filtro = s('filter', { id, 'color-interpolation-filters': 'sRGB' },
    s('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: String(DESFOQUE), result: 'macio' }),
    s('feImage', { href: tela.toDataURL('image/png'), x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'mapa' }),
    // pela norma do SVG o desvio vai de -scale/2 a +scale/2
    s('feDisplacementMap', { in: 'macio', in2: 'mapa', scale: (campo.max * 2).toFixed(2), xChannelSelector: 'R', yChannelSelector: 'G', result: 'dobrado' }),
    s('feColorMatrix', { in: 'dobrado', type: 'saturate', values: '1.5' }),
  );
  const velho = el._filtro;
  $('#filtros-vidro').append(filtro);
  el._filtro = filtro;
  el.style.setProperty('--refracao', `url(#${id})`);
  if (velho) requestAnimationFrame(() => velho.remove());
}

// ---------- nível leve: a mesma refração, aplicada uma vez no papel de parede parado ----------

function fundoRefratado(el, fundo, geracao) {
  const caixa = el.getBoundingClientRect();
  const e = fundo.escala;
  const w = Math.round(caixa.width * e);
  const h = Math.round(caixa.height * e);
  if (w < 8 || h < 8 || !fundo.canvas.width) return;
  const x0 = Math.round(caixa.left * e);
  const y0 = Math.round(caixa.top * e);
  const raio = raioDe(el) * e;
  const chave = `l${x0},${y0},${w}x${h}r${raio}g${geracao}`;
  if (el.dataset.refr === chave) return;
  el.dataset.refr = chave;

  let origem;
  try { origem = fundo.ctx.getImageData(x0, y0, w, h).data; } catch { return; }
  const campo = campoDeRefracao(w, h, raio, Math.min(BISEL * e, h / 2 - 1), e);
  const saida = new ImageData(w, h);
  const o = saida.data;
  const SAT = 1.3; // o vidro puxa um pouco a cor do que está embaixo
  for (let y = 0, k = 0; y < h; y++) {
    for (let x = 0; x < w; x++, k++) {
      const i = k * 4;
      let r, g, b;
      const ddx = campo.dx[k];
      const ddy = campo.dy[k];
      if (ddx === 0 && ddy === 0) {
        r = origem[i]; g = origem[i + 1]; b = origem[i + 2];
      } else { // busca bilinear no ponto desviado
        const fx = Math.min(w - 1.001, Math.max(0, x + ddx));
        const fy = Math.min(h - 1.001, Math.max(0, y + ddy));
        const ix = fx | 0, iy = fy | 0;
        const tx = fx - ix, ty = fy - iy;
        const a = (iy * w + ix) * 4, c = a + w * 4;
        const p00 = (1 - tx) * (1 - ty), p10 = tx * (1 - ty), p01 = (1 - tx) * ty, p11 = tx * ty;
        r = origem[a] * p00 + origem[a + 4] * p10 + origem[c] * p01 + origem[c + 4] * p11;
        g = origem[a + 1] * p00 + origem[a + 5] * p10 + origem[c + 1] * p01 + origem[c + 5] * p11;
        b = origem[a + 2] * p00 + origem[a + 6] * p10 + origem[c + 2] * p01 + origem[c + 6] * p11;
      }
      const luz = 0.299 * r + 0.587 * g + 0.114 * b;
      o[i] = luz + (r - luz) * SAT;
      o[i + 1] = luz + (g - luz) * SAT;
      o[i + 2] = luz + (b - luz) * SAT;
      o[i + 3] = 255;
    }
  }
  let tela = el.querySelector(':scope > .vidro-fundo');
  if (!tela) {
    tela = document.createElement('canvas');
    tela.className = 'vidro-fundo';
    tela.setAttribute('aria-hidden', 'true');
    el.prepend(tela);
  }
  tela.width = w;
  tela.height = h;
  tela.getContext('2d').putImageData(saida, 0, 0);
}

// ---------- detecção ----------

function placaDeVideo() {
  try {
    const tela = document.createElement('canvas');
    const gl = tela.getContext('webgl') || tela.getContext('experimental-webgl');
    if (!gl) return { software: true, nome: 'sem WebGL' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const nome = String((ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || 'desconhecida');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { software: /swiftshader|basic render|llvmpipe|softpipe|software/i.test(nome), nome };
  } catch {
    return { software: true, nome: 'desconhecida' };
  }
}

function nomeCurto(nome) {
  const m = /ANGLE \(([^,]+),\s*([^,(]+)/.exec(nome);
  return (m ? m[2] : nome).replace(/\s+Direct3D.*$/i, '').trim().slice(0, 60);
}

function nivelAutomatico(placa) {
  const temFiltro = CSS.supports('backdrop-filter', 'blur(2px)') || CSS.supports('-webkit-backdrop-filter', 'blur(2px)');
  if (!temFiltro || placa.software) return 'leve';
  if (window.matchMedia('(prefers-reduced-transparency: reduce)').matches) return 'leve';
  const chromium = Boolean(navigator.userAgentData?.brands?.some((b) => b.brand === 'Chromium'));
  const fraco = (navigator.hardwareConcurrency || 4) <= 2 || (navigator.deviceMemory || 8) <= 2;
  return chromium && !fraco ? 'cheio' : 'fosco';
}

// ---------- medidor de quadros ----------

function criarMedidor(aoMedir) {
  let rodando = false, sempre = false, fim = 0, ultimo = 0, janela = 0, intervalos = [];
  function fechar(t) {
    if (intervalos.length >= 20) {
      const soma = intervalos.reduce((a, b) => a + b, 0);
      aoMedir({ fps: (1000 * intervalos.length) / soma, lentos: intervalos.filter((d) => d > 25).length, quadros: intervalos.length });
    }
    intervalos = [];
    janela = t;
  }
  function quadro(t) {
    if (ultimo) {
      const d = t - ultimo;
      if (d < 250) intervalos.push(d); // acima disso a aba estava escondida
    }
    ultimo = t;
    if (t - janela >= 1000) fechar(t);
    if (sempre || t < fim) requestAnimationFrame(quadro);
    else {
      fechar(t);
      rodando = false;
      ultimo = 0;
    }
  }
  function acordar() {
    fim = performance.now() + 700;
    if (rodando) return;
    rodando = true;
    ultimo = 0;
    janela = performance.now();
    requestAnimationFrame(quadro);
  }
  return {
    acordar,
    sempre(v) {
      sempre = v;
      if (v) acordar();
    },
  };
}

// ---------- o vidro da página ----------

export function iniciarVidro(fundo) {
  const raiz = document.documentElement;
  const placa = placaDeVideo();
  const est = {
    escolha: ORDEM.includes(guarda.ler('lupa.vidro')) ? guarda.ler('lupa.vidro') : 'auto',
    teto: ORDEM.includes(guarda.ler('lupa.vidro.teto')) ? guarda.ler('lupa.vidro.teto') : null,
    nivel: 'leve', fps: guarda.ler('lupa.fps') === '1', ultimoFps: null, geracao: 0, ruins: 0,
  };
  const ouvintes = new Set();

  function resolver() {
    if (est.escolha !== 'auto') return est.escolha;
    const auto = nivelAutomatico(placa);
    return est.teto && ORDEM.indexOf(est.teto) > ORDEM.indexOf(auto) ? est.teto : auto;
  }

  function refazer() {
    for (const el of $$('[data-refracao]')) {
      if (est.nivel === 'cheio') filtroDeRefracao(el);
      else if (est.nivel === 'leve') fundoRefratado(el, fundo, est.geracao);
    }
  }
  const refazerLogo = debounce(refazer, 90);

  function aplicar() {
    est.nivel = resolver();
    raiz.dataset.vidro = est.nivel;
    for (const el of $$('[data-refracao]')) delete el.dataset.refr;
    fundo.pintarBorda();
    refazer();
    vigiar();
    descrever();
    for (const fn of ouvintes) fn(est.nivel);
  }

  // medidor: só fica ligado quando há o que fazer com a medida
  const medidor = criarMedidor((m) => {
    est.ultimoFps = m.fps;
    if (est.fps) $('#fps').textContent = `${Math.round(m.fps)} fps · ${NOME[est.nivel].toLowerCase()}`;
    if (est.escolha !== 'auto' || est.nivel === 'leve') return;
    if (m.fps < 50) {
      if (++est.ruins >= 2) {
        est.ruins = 0;
        est.teto = ORDEM[ORDEM.indexOf(est.nivel) + 1];
        guarda.gravar('lupa.vidro.teto', est.teto);
        aviso(`A tela estava a ${Math.round(m.fps)} quadros por segundo: troquei o vidro para o ${NOME[est.teto].toLowerCase()}.`);
        aplicar();
      }
    } else if (m.fps > 56) est.ruins = 0;
  });
  let vigiando = false;
  const acordar = () => medidor.acordar();
  function vigiar() {
    const precisa = est.fps || (est.escolha === 'auto' && est.nivel !== 'leve');
    if (precisa && !vigiando) {
      window.addEventListener('scroll', acordar, { passive: true, capture: true });
      window.addEventListener('pointerdown', acordar, { passive: true });
      window.addEventListener('keydown', acordar, { passive: true });
    } else if (!precisa && vigiando) {
      window.removeEventListener('scroll', acordar, { capture: true });
      window.removeEventListener('pointerdown', acordar);
      window.removeEventListener('keydown', acordar);
    }
    vigiando = precisa;
    medidor.sempre(est.fps);
    $('#fps').hidden = !est.fps;
    if (est.fps && !est.ultimoFps) $('#fps').textContent = `… fps · ${NOME[est.nivel].toLowerCase()}`;
  }

  // ---------- ajustes ----------
  const nota = $('#vidro-nota');
  function descrever() {
    const quem = nomeCurto(placa.nome);
    let txt;
    if (est.escolha === 'auto') {
      if (placa.software) txt = `Automático: este navegador está desenhando tudo no processador, sem placa de vídeo (${quem}). Por isso a Lupa usa o vidro leve, que não aplica filtro nenhum a cada quadro e mantém a rolagem fluida.`;
      else if (est.teto && est.nivel === est.teto) txt = `Automático: baixei para o vidro ${NOME[est.nivel].toLowerCase()} porque a tela ficou abaixo de 50 quadros por segundo com o nível acima.`;
      else txt = `Automático: placa de vídeo ativa (${quem}), vidro ${NOME[est.nivel].toLowerCase()}. Se a tela cair de 50 quadros por segundo, a Lupa baixa um nível sozinha.`;
    } else if (est.nivel === 'leve') txt = 'Leve: sem filtro por quadro. A refração da borda é calculada uma vez sobre o papel de parede.';
    else txt = `${NOME[est.nivel]}: ${est.nivel === 'cheio' ? 'refração de verdade no que passa por baixo' : 'desfoque do que passa por baixo'}.${placa.software ? ' Sem placa de vídeo, este nível tende a ficar abaixo de 60 quadros por segundo.' : ''}`;
    if (nota) nota.textContent = txt;
  }

  const seg = $('#seg-vidro');
  const controle = seg ? segmentado(seg, (v) => {
    est.escolha = v;
    guarda.gravar('lupa.vidro', v === 'auto' ? null : v);
    if (v === 'auto') {
      est.teto = null;
      guarda.gravar('lupa.vidro.teto', null);
    }
    est.ruins = 0;
    aplicar();
  }) : null;
  controle?.escolher(est.escolha, { silencioso: true });

  const caixaFps = $('#mostra-fps');
  if (caixaFps) {
    caixaFps.checked = est.fps;
    caixaFps.addEventListener('change', () => {
      est.fps = caixaFps.checked;
      guarda.gravar('lupa.fps', est.fps ? '1' : null);
      vigiar();
    });
  }

  // refaz os mapas quando o papel de parede é repintado ou uma barra muda de tamanho
  fundo.aoPintar(() => {
    est.geracao++;
    refazer();
  });
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => {
      fundo.pintarBorda();
      refazerLogo();
    });
    for (const el of $$('[data-refracao]')) ro.observe(el);
  }

  aplicar();
  return {
    get nivel() { return est.nivel; },
    get placa() { return placa; },
    refazer,
    aoMudar: (fn) => ouvintes.add(fn),
  };
}

// ---------- controle segmentado: a "gota" escorrega e estica até a opção escolhida ----------

export function segmentado(el, aoEscolher) {
  const gota = el.querySelector('.seg-gota');
  const botoes = [...el.querySelectorAll('button')];
  let atual = botoes.find((b) => b.getAttribute('aria-checked') === 'true') || botoes[0];
  let pos = null;

  function posicionar(animar) {
    if (!atual) return;
    const novo = { x: atual.offsetLeft, w: atual.offsetWidth };
    if (!novo.w) return; // escondido (dentro de uma janelinha fechada)
    const antes = pos;
    pos = novo;
    el.style.setProperty('--x', `${novo.x}px`);
    el.style.setProperty('--w', `${novo.w}px`);
    if (animar && antes && gota?.animate && (antes.x !== novo.x || antes.w !== novo.w)) {
      // só transform: a gota sai da posição antiga esticada e assenta na nova com um quique
      gota.animate(
        [
          { transform: `translateX(${antes.x}px) scaleX(${antes.w / novo.w})` },
          { transform: `translateX(${novo.x}px) scaleX(1)` },
        ],
        { duration: 460, easing: 'cubic-bezier(0.3, 1.36, 0.5, 1)' },
      );
    }
  }

  function marcar(b, { silencioso = false, animar = true } = {}) {
    const mudou = b !== atual;
    atual = b;
    el.toggleAttribute('data-nenhum', !b);
    for (const x of botoes) {
      x.setAttribute('aria-checked', String(x === b));
      x.tabIndex = x === (b ?? botoes[0]) ? 0 : -1;
    }
    posicionar(animar && mudou);
    if (mudou && !silencioso) aoEscolher(b.dataset.valor, b);
  }

  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (b && el.contains(b)) marcar(b);
  });
  el.addEventListener('keydown', (ev) => {
    const visiveis = botoes.filter((b) => !b.hidden);
    const i = visiveis.indexOf(document.activeElement);
    if (i < 0) return;
    let j = i;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') j = (i + 1) % visiveis.length;
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') j = (i - 1 + visiveis.length) % visiveis.length;
    else if (ev.key === 'Home') j = 0;
    else if (ev.key === 'End') j = visiveis.length - 1;
    else return;
    ev.preventDefault();
    visiveis[j].focus();
    marcar(visiveis[j]);
  });

  for (const x of botoes) x.tabIndex = x === atual ? 0 : -1;
  posicionar(false);
  if ('ResizeObserver' in window) new ResizeObserver(() => posicionar(false)).observe(el);

  return {
    get valor() { return atual?.dataset.valor; },
    /** null = nenhum dos botões diz o que está valendo. */
    escolher(v, opcoes) {
      marcar(v === null ? null : botoes.find((b) => b.dataset.valor === v) || botoes[0], { silencioso: true, ...opcoes });
    },
  };
}
