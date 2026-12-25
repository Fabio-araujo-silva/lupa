// Lupa: utilidades da tela. Nada aqui usa innerHTML: texto de produto entra sempre como texto.

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

const SVG_NS = 'http://www.w3.org/2000/svg';

function aplicar(el, attrs, svg) {
  if (!attrs) return;
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class' && !svg) el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'hidden' || k === 'disabled' || k === 'checked') el[k] = Boolean(v);
    else el.setAttribute(k, v === true ? '' : v);
  }
}

function anexar(el, filhos) {
  for (const f of filhos.flat(Infinity)) {
    if (f == null || f === false || f === '') continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
}

/** h('div', { class: 'x', onclick }, filho, 'texto') */
export function h(tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  aplicar(el, attrs, false);
  anexar(el, filhos);
  return el;
}

/** O mesmo, para elementos SVG. */
export function s(tag, attrs, ...filhos) {
  const el = document.createElementNS(SVG_NS, tag);
  aplicar(el, attrs, true);
  anexar(el, filhos);
  return el;
}

export function icone(nome, classe = '') {
  return s('svg', { class: `ic ${classe}`.trim(), 'aria-hidden': 'true' }, s('use', { href: `#i-${nome}` }));
}

export function limpar(el) {
  el.replaceChildren();
  return el;
}

// ---------- rótulos vindos do servidor (preenchidos uma vez em app.js) ----------

export const rotulos = { mercados: {}, tipos: {}, grupos: {}, codigos: {}, setores: {} };
export const nomeMercado = (m) => rotulos.mercados[m] || m;
// no cartão, que é estreito
const CURTOS = { drogariasp: 'Drogaria SP', rosario: 'Rosário', nissei: 'Nissei' };
export const nomeCurto = (m) => CURTOS[m] || nomeMercado(m);
// "no Savegnago", mas "na Americanas", "na Drogaria São Paulo"
const FEMININOS = new Set(['americanas', 'drogariasp', 'rosario', 'nissei']);
export const noMercado = (m) => `${FEMININOS.has(m) ? 'na' : 'no'} ${nomeMercado(m)}`;
export const doMercado = (m) => `${FEMININOS.has(m) ? 'da' : 'do'} ${nomeMercado(m)}`;
export const oMercado = (m) => `${FEMININOS.has(m) ? 'a' : 'o'} ${nomeMercado(m)}`;
export const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export const ICONE_GRUPO = { real: 'certo', parcial: 'meio', falsa: 'cartaz', conferindo: 'relogio' };

// ---------- números e datas ----------

const fmt2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const fmt1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const fmt3 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const valor = (v) => (v == null ? '' : fmt2.format(v));
export const brl = (v) => (v == null ? '' : `R$ ${fmt2.format(v)}`);
/** Centavos quebrados: o grama da proteína custa R$ 0,028. */
export const brlFino = (v) => (v == null ? '' : `R$ ${fmt3.format(v)}`);
export const num = (v) => fmt0.format(v ?? 0);
export const num1 = (v) => fmt1.format(v ?? 0);
export const pct = (f) => `${Math.round(Math.abs(f) * 100)}%`;
/** Desconto (positivo = ficou mais barato) com sinal de preço: −12% ou +5%. */
export const pctDesconto = (f) => (f >= 0 ? `−${pct(f)}` : `+${pct(f)}`);
export const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SEMANA = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];

/** 'AAAA-MM-DD' -> dias desde 1970 (contas de intervalo sem fuso no meio). */
export const diaNum = (d) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000);
export const numDia = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
export const diaCurto = (d) => `${+d.slice(8, 10)}/${MESES[+d.slice(5, 7) - 1]}`;
export const diaComAno = (d) => `${diaCurto(d)}/${d.slice(0, 4)}`;
export const mesComAno = (d) => `${MESES[+d.slice(5, 7) - 1]}/${d.slice(0, 4)}`;
export const diaDaSemana = (d) => SEMANA[new Date(diaNum(d) * 86400000).getUTCDay()];

/** "hoje", "ontem", "há 5 dias" ou a data. */
export function quando(d, hoje) {
  if (!d) return 'nunca';
  const n = diaNum(hoje) - diaNum(d);
  if (n <= 0) return 'hoje';
  if (n === 1) return 'ontem';
  if (n < 30) return `há ${n} dias`;
  return `em ${d.slice(0, 4) === hoje.slice(0, 4) ? diaCurto(d) : diaComAno(d)}`;
}

// ---------- tempo ----------

export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

// ---------- avisos rápidos ----------

/** Um diálogo aberto cobre a página toda: os avisos vão para dentro do que está por cima e, quando ele fecha, para o de baixo. */
function subirAvisos(caixa) {
  // o leitor abre por cima da ficha, e ela, por cima do assistente
  const alvo = $('#leitor[open]') ?? $('#ficha[open]') ?? $('#agente[open]') ?? $('dialog[open]') ?? document.body;
  if (caixa.parentElement === alvo) return;
  alvo.append(caixa);
  if (alvo !== document.body) alvo.addEventListener('close', () => subirAvisos(caixa), { once: true });
}

export function aviso(texto, ms = 4200) {
  const caixa = $('#avisos');
  subirAvisos(caixa);
  const el = h('div', { class: 'aviso' }, texto);
  caixa.append(el);
  setTimeout(() => el.remove(), ms);
}

// ---------- guarda local (pode estar bloqueada; a tela funciona sem) ----------

export const guarda = {
  ler(chave) {
    try { return localStorage.getItem(chave); } catch { return null; }
  },
  gravar(chave, v) {
    try {
      if (v == null) localStorage.removeItem(chave);
      else localStorage.setItem(chave, v);
    } catch { /* sem armazenamento: segue sem lembrar */ }
  },
};

/** Quanto o que acabou de abrir espera para aceitar cliques: o segundo de um clique duplo não é para ele. */
export const SEGURA = 380;

/** Clicar fora da caixa fecha o diálogo; arrastar a seleção de um texto até lá, ou abri-lo com um clique duplo, não. */
export function fecharFora(dlg) {
  let apertou = false, abriu = 0;
  new MutationObserver(() => { abriu = performance.now(); }).observe(dlg, { attributeFilter: ['open'] });
  dlg.addEventListener('pointerdown', (ev) => { apertou = ev.target === dlg && performance.now() - abriu > SEGURA; });
  dlg.addEventListener('click', (ev) => { if (apertou && ev.target === dlg) dlg.close(); });
}

/** O que a busca entendeu, como frase. */
export const entendido = (r) => maiuscula((r.entendi || '').replace(/^Busca simples:\s*/i, ''));

/** Troca o conteúdo de um elemento (como h(), ignora nulos). */
export function por(el, ...filhos) {
  el.replaceChildren();
  anexar(el, filhos);
  return el;
}
