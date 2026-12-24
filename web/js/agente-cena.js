// Lupa: as cenas de espera do agente. Tudo anima com transform e opacity (Web Animations e CSS), então a
// placa de vídeo compõe sem refazer a página e a cena segue a 60 fps mesmo com a rede trabalhando.

import { h, s, nomeMercado, doMercado } from './util.js';
import { diz } from './modo.js';

const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Carrinho de supermercado em SVG (também usado no botão flutuante). */
export function svgCarrinho({ cheio = false, classe = '' } = {}) {
  return s('svg', { viewBox: '0 0 64 64', class: classe, 'aria-hidden': 'true' },
    cheio && s('g', { class: 'ag-cai' },
      s('rect', { x: 26, y: 8, width: 12, height: 14, rx: 3, fill: '#fbb315' }),
      s('rect', { x: 27, y: 6, width: 10, height: 4, rx: 2, fill: '#dc3c3d' })),
    s('g', { class: 'cesto' },
      s('path', { d: 'M4 10h8l6 30h32l6-22H16', fill: 'none', stroke: 'currentColor', 'stroke-width': 4.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
      s('path', { d: 'M20 26h32M22 33h27', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.55 })),
    s('circle', { class: 'ag-roda', cx: 22, cy: 50, r: 5, fill: 'none', stroke: 'currentColor', 'stroke-width': 4, 'stroke-dasharray': '6 3' }),
    s('circle', { class: 'ag-roda', cx: 46, cy: 50, r: 5, fill: 'none', stroke: 'currentColor', 'stroke-width': 4, 'stroke-dasharray': '6 3' }));
}

/** Frases que se revezam embaixo da cena, com troca suave. */
function revezar(el, frases, intervalo = 1700) {
  let i = 0;
  let atual = h('span', null, frases[0]);
  el.replaceChildren(atual);
  const t = setInterval(() => {
    i = (i + 1) % frases.length;
    const novo = h('span', { class: 'entra' }, frases[i]);
    atual.classList.add('sai');
    const velho = atual;
    setTimeout(() => velho.remove(), 450);
    el.append(novo);
    requestAnimationFrame(() => requestAnimationFrame(() => novo.classList.remove('entra')));
    atual = novo;
  }, intervalo);
  return { parar: () => clearInterval(t), trocar: (txt) => { atual.textContent = txt; } };
}

/** Barra de progresso que anda sozinha (nunca chega ao fim antes do resultado). */
function progresso(el) {
  const i = el.querySelector('i');
  let v = 0;
  const t = setInterval(() => { v += (0.92 - v) * 0.08; i.style.transform = `scaleX(${v})`; }, 300);
  return { fim: () => { clearInterval(t); i.style.transform = 'scaleX(1)'; }, parar: () => clearInterval(t) };
}

/** Confete de mercado (etiquetas coloridas) a partir do centro de um elemento. */
export function explodir(alvo, n = 22) {
  if (calmo()) return;
  const caixa = h('div', { class: 'ag-explosao' });
  alvo.append(caixa);
  const cores = ['#1f5fd0', '#0aac23', '#fbb315', '#f47230', '#dc3c3d', '#5b3fc4', '#00b894'];
  for (let k = 0; k < n; k++) {
    const p = h('i', { style: { background: cores[k % cores.length] } });
    caixa.append(p);
    const ang = (Math.PI * 2 * k) / n + Math.random() * 0.5;
    const dist = 90 + Math.random() * 120;
    const dx = Math.cos(ang) * dist;
    const dy = Math.sin(ang) * dist - 40;
    p.animate([
      { transform: 'translate(0,0) rotate(0) scale(0.4)', opacity: 1 },
      { transform: `translate(${dx * 0.7}px, ${dy * 0.7}px) rotate(${180 + k * 25}deg) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy + 80}px) rotate(${360 + k * 40}deg) scale(0.8)`, opacity: 0 },
    ], { duration: 1100 + Math.random() * 400, easing: 'cubic-bezier(0.2,0.7,0.2,1)', fill: 'forwards' });
  }
  setTimeout(() => caixa.remove(), 1700);
}

/**
 * Cena 1: a lupa passa pela lista que a pessoa escreveu, marcando as palavras (a IA está lendo).
 * @returns {{ el, pronto: () => Promise<void>, parar }}
 */
export function cenaLendo(texto, { textos = ['Lendo o seu pedido…', 'Separando os itens…', 'Pensando nas quantidades…', 'Vendo o que vale perguntar…', diz('traduzindo')], fim = 'Entendi!' } = {}) {
  const pedacos = String(texto).split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
  const linhas = (pedacos.length > 1 ? pedacos : String(texto).match(/.{1,30}(\s|$)/g) || [texto]).slice(0, 6);
  const faiscas = h('div', { class: 'ag-faiscas', 'aria-hidden': 'true' },
    ...Array.from({ length: 6 }, (_, i) => h('i', { style: {
      '--i': i, left: `${20 + ((i * 37) % 60)}%`, top: `${15 + ((i * 23) % 60)}%`,
      '--dx': `${((i % 3) - 1) * 40}px`, '--dy': `${-30 - (i % 2) * 30}px`,
    } })));
  const papel = h('div', { class: 'ag-papel' },
    ...linhas.map((l, i) => h('div', { class: 'l', style: { '--i': i } }, l.trim())),
    h('div', { class: 'ag-lupa-voa', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 64 64', width: 64, height: 64 },
      s('circle', { cx: 26, cy: 26, r: 17, fill: 'rgba(200,225,255,0.35)', stroke: '#1f5fd0', 'stroke-width': 6 }),
      s('path', { d: 'M39 39l16 16', stroke: '#0e1526', 'stroke-width': 8, 'stroke-linecap': 'round' }),
      s('path', { d: 'M17 20a10 10 0 0 1 9-6', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round', fill: 'none' }))),
    faiscas);
  const status = h('div', { class: 'ag-status', role: 'status' });
  const barra = h('div', { class: 'ag-barra' }, h('i'));
  const el = h('div', { class: 'ag-cena' }, papel, status, barra);
  const frases = revezar(status, ['Lendo o seu pedido…', 'Separando os itens…', 'Pensando nas quantidades…', 'Vendo o que vale perguntar…', diz('traduzindo')]);
  const prog = progresso(barra);
  return { el, pronto: async () => { prog.fim(); frases.trocar('Entendi!'); await espera(350); }, parar: () => { frases.parar(); prog.parar(); } };
}

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Cena 2: os itens do pedido passam pela esteira do caixa, levam o bipe do leitor e caem no carrinho,
 * enquanto as gôndolas dos mercados acendem e o cupom vai sendo impresso.
 * @param {string[]} emojis um por item
 * @param {string[]} mercados
 */
export function cenaCaixa(emojis, mercados, { frases: textos } = {}) {
  const lista = emojis.length ? emojis : ['🛒'];
  const gondolas = h('div', { class: 'ag-gondolas' },
    ...mercados.map((m, i) => h('span', { class: 'ag-gondola', style: { '--i': i } }, h('i', { class: 'ponto', 'data-mercado': m }), nomeMercado(m))));
  const esteira = h('div', { class: 'ag-esteira' });
  const laser = h('div', { class: 'ag-laser' });
  const visor = h('div', { class: 'visor' }, '0,00');
  const scanner = h('div', { class: 'ag-scanner' }, visor);
  const carro = h('div', { class: 'ag-carro' }, svgCarrinho());
  const contador = h('div', { class: 'ag-contador' }, '0');
  const papel = h('div', { class: 'papel' }, ...Array.from({ length: 12 }, () => h('i')));
  const cupom = h('div', { class: 'ag-cupom' }, papel);
  const loja = h('div', { class: 'ag-loja' }, gondolas, cupom, scanner, laser, esteira, carro, contador);
  const status = h('div', { class: 'ag-status', role: 'status' });
  const barra = h('div', { class: 'ag-barra' }, h('i'));
  const el = h('div', { class: 'ag-cena' }, loja, status, barra);
  const frases = revezar(status, textos || [
    ...mercados.map((m) => diz('procurando', doMercado(m))), ...diz('comparando'), 'Montando o carrinho mais barato…',
  ], 1500);
  const prog = progresso(barra);

  let vivo = true;
  let caidos = 0;
  let soma = 0;
  const timers = [];
  const PASSO = calmo() ? 900 : 620;   // um produto a cada
  const VIAGEM = 2300;                 // da direita até o carrinho

  function lancar(k) {
    if (!vivo) return;
    const largura = loja.clientWidth || 560;
    const inicio = largura * 0.96 - 40;
    const noLeitor = largura / 2 - 20;
    const noCarro = 40;
    const p = h('div', { class: 'ag-produto' }, lista[k % lista.length], h('span', { class: 'tag' }, '✓'));
    p.style.left = '0px'; p.style.right = 'auto';
    loja.append(p);
    // anda pela esteira, para no leitor, segue e pula no carrinho (um arco: sobe e cai)
    const a = p.animate([
      { transform: `translate(${inicio}px, 0) scale(0.7)`, opacity: 0 },
      { transform: `translate(${inicio - 30}px, 0) scale(1)`, opacity: 1, offset: 0.06 },
      { transform: `translate(${noLeitor}px, 0) scale(1)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${noLeitor}px, -6px) scale(1.12)`, opacity: 1, offset: 0.46 },
      { transform: `translate(${noLeitor - 10}px, 0) scale(1)`, opacity: 1, offset: 0.52 },
      { transform: `translate(${noCarro + 70}px, 0) rotate(0deg) scale(1)`, opacity: 1, offset: 0.8 },
      { transform: `translate(${noCarro + 30}px, -70px) rotate(-25deg) scale(0.95)`, opacity: 1, offset: 0.9 },
      { transform: `translate(${noCarro}px, 30px) rotate(-40deg) scale(0.6)`, opacity: 0 },
    ], { duration: VIAGEM, easing: 'linear', fill: 'forwards' });
    // o bipe e a etiqueta no meio do caminho
    timers.push(setTimeout(() => {
      if (!vivo) return;
      laser.classList.remove('bip'); void laser.offsetWidth; laser.classList.add('bip');
      p.querySelector('.tag').animate([{ opacity: 0, transform: 'translateY(6px) scale(0.6)' }, { opacity: 1, transform: 'translateY(-8px) scale(1)', offset: 0.4 }, { opacity: 0, transform: 'translateY(-22px)' }], { duration: 700, easing: 'ease-out' });
      soma += 3 + ((k * 7.3) % 9);
      visor.textContent = soma.toFixed(2).replace('.', ',');
    }, VIAGEM * 0.44));
    // cai no carrinho: o cesto balança, o contador sobe e o cupom imprime mais uma linha
    timers.push(setTimeout(() => {
      if (!vivo) return;
      caidos++;
      contador.textContent = String(caidos);
      contador.animate([{ transform: 'scale(1.45)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(0.175,0.885,0.32,2.2)' });
      carro.querySelector('.cesto').animate([{ transform: 'none' }, { transform: 'translateY(4px) scaleY(0.92) rotate(-3deg)' }, { transform: 'none' }], { duration: 360, easing: 'ease-out' });
      papel.style.transform = `translateY(${Math.max(0, 100 - Math.min(caidos, 12) * 9)}%)`;
    }, VIAGEM * 0.96));
    a.onfinish = () => p.remove();
    timers.push(setTimeout(() => lancar(k + 1), PASSO));
  }
  requestAnimationFrame(() => lancar(0));

  return {
    el,
    async pronto() {
      prog.fim();
      frases.trocar('Carrinho pronto!');
      explodir(carro, 26);
      await espera(calmo() ? 200 : 900);
    },
    parar() { vivo = false; frases.parar(); prog.parar(); timers.forEach(clearTimeout); },
  };
}

/** Conta de um número até outro no texto do elemento (preço do total). */
export function contar(el, ate, formatar, ms = 900) {
  if (calmo()) { el.textContent = formatar(ate); return; }
  const de = Number(el.dataset.v || 0);
  el.dataset.v = ate;
  const t0 = performance.now();
  const passo = (t) => {
    const x = Math.min(1, (t - t0) / ms);
    const e = 1 - (1 - x) ** 3;
    el.textContent = formatar(de + (ate - de) * e);
    if (x < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}
