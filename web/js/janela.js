// Lupa: lista em janela.
//
// A lista de ofertas é infinita (milhares de cartões), mas só as fileiras perto da tela ficam na página.
// Cada fileira tem posição própria (absoluta): pôr ou tirar uma não empurra as outras, então rolar não
// paga layout nem repintura do que já está na tela.
//
// Por que não deixar tudo na página com content-visibility: de tempos em tempos o navegador refaz o layout
// da página INTEIRA por conta própria (ao extrair o texto da página, numa busca com Ctrl+F, para um leitor
// de tela), e aí o que estava "pulado" é calculado de uma vez. Medido num Chrome sem placa de vídeo:
// ~0,8 ms por cartão. Com 48 cartões é um quadro perdido; com 2.000, mais de um segundo de tela parada.
//
// A busca usa várias listas na mesma página (uma por grupo de resultado). Todas dividem uma agenda só:
// a cada quadro, primeiro todas leem onde estão, depois todas mexem na página. Intercalar leitura e
// escrita obrigaria o navegador a refazer o layout uma vez por lista.

import { h } from './util.js';

const MARGEM = 1000; // px além da tela em que as fileiras já ficam prontas (15 quadros de folga a 4.000 px/s)
const SOBRA = 700;   // px a mais antes de uma fileira ser retirada: evita pôr e tirar a mesma fileira à toa
const LARGURA_MINIMA = 196; // só para o caso de o navegador não informar as colunas (igual ao CSS de .grade)
const POR_QUADRO = 1; // fileiras montadas por quadro fora da tela (e na primeira montagem), somando todas as listas

const limitar = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- a agenda comum ----------

const vivas = new Set(); // na ordem em que foram criadas, que é a ordem em que aparecem na página
let pedido = 0;
let jaJa = false;

function agendar() {
  if (!pedido && vivas.size) pedido = requestAnimationFrame(rodar);
}

/** Roda assim que o código em andamento terminar, ainda antes de a tela ser pintada. */
function agendarJa() {
  if (jaJa) return;
  jaJa = true;
  queueMicrotask(() => {
    jaJa = false;
    cancelAnimationFrame(pedido);
    rodar();
  });
}

/** As listas que estão na página e têm o que mostrar (as que saíram da página são encerradas aqui). */
function ativas() {
  const r = [];
  for (const j of [...vivas]) {
    if (!j.grade.isConnected) j.destruir();
    else if (j.temItens()) r.push(j);
  }
  return r;
}

function rodar() {
  pedido = 0;
  const vh = window.innerHeight;
  const listas = ativas();
  if (linha < 0) linha = medirLinha();
  for (const j of listas) j.situar(j.grade.getBoundingClientRect().top, vh); // todas as leituras
  // num quadro em que a janela mudou de tamanho as posições lidas já são as novas: quem vale é a foto de antes
  if (!redimensionou) fotografar(listas);
  redimensionou = false;
  const orcamento = { filas: POR_QUADRO };
  let falta = false;
  for (const j of listas) if (j.montarVisiveis(orcamento)) falta = true;     // primeiro o que toca a tela
  for (const j of listas) if (j.montarMargem(orcamento)) falta = true;       // depois a folga em volta
  if (falta) agendar();
}

// ---------- o lugar da pessoa na página ----------
//
// Quando a largura muda, as colunas mudam e o cabeçalho quebra em mais (ou menos) linhas: tudo o que está
// para cima da tela muda de altura. Para a pessoa não perder o lugar, a agenda guarda qual cartão encabeça
// a fileira que ela está lendo (a primeira que aparece abaixo da barra fixa) e em que altura da tela essa
// fileira está. Depois de reacomodar as listas, a página rola o que faltar para a fileira desse cartão
// voltar ao mesmo ponto.
//
// O navegador tem um mecanismo próprio para isso (overflow-anchor), desligado nesta página: ele não
// enxerga fileiras de posição absoluta e passava a se guiar pelo rodapé da lista.

let barra = null;          // o que fica fixo no alto da tela, por cima das listas
let linha = -1;            // y da borda de baixo da barra; -1 = medir no próximo quadro
let ancora = null;         // { j, item, y }: lista, índice do cartão e altura da fileira dele na tela
let redimensionou = false; // a janela mudou de tamanho e as listas ainda não foram reacomodadas

/** Informa o que fica fixo no alto da tela. A fileira "em leitura" é a primeira que aparece abaixo dele. */
export function barraFixa(el) {
  barra = el;
  linha = -1;
}

const medirLinha = () => (barra?.isConnected ? Math.max(0, barra.getBoundingClientRect().bottom) : 0);

/** Só contas, com as posições que as listas acabaram de ler. */
function fotografar(listas) {
  const antes = ancora;
  ancora = null;
  let alvo = null;
  for (const j of listas) {
    const l = j.lugar();
    if (!alvo && l.topo >= linha) return; // o cabeçalho da página ainda aparece: ela fica como está
    l.j = j;
    alvo = l;
    if (l.topo + l.altura > linha) break; // a linha passa por esta lista (ou pelo título logo acima dela)
  }
  if (!alvo) return;
  // se a linha cai no vão depois de uma fileira, quem está em leitura é a seguinte
  const fila = limitar(Math.floor((linha - alvo.topo + alvo.vao) / alvo.passo), 0, alvo.filas - 1);
  // enquanto a fileira em leitura for a do mesmo cartão, ele continua sendo a referência: assim, estreitar e
  // alargar a janela de volta devolve exatamente o ponto de partida
  const mesmo = antes && antes.j === alvo.j && alvo.j.filaDe(antes.item) === fila;
  ancora = { j: alvo.j, item: mesmo ? antes.item : alvo.j.inicio(fila), y: alvo.topo + fila * alvo.passo };
}

/** A largura das listas mudou: refaz as colunas de todas e devolve a pessoa ao ponto em que estava. */
function reacomodar() {
  const listas = ativas();
  if (!listas.length) return;
  const medidas = listas.map((j) => j.ler());                                   // todas as leituras
  let refez = false;
  listas.forEach((j, i) => { if (j.reformar(medidas[i])) refez = true; });      // todas as escritas
  // Onde a fileira de referência foi parar, já com as alturas novas. A conta usa a posição lida agora, e
  // não uma diferença calculada antes: se a página encolheu, o navegador já puxou a rolagem para o novo fim.
  linha = medirLinha();
  const a = ancora;
  if (a && vivas.has(a.j) && a.j.temItens()) {
    const falta = Math.round(a.j.grade.getBoundingClientRect().top + a.j.topoDe(a.item) - a.y);
    if (falta) window.scrollBy({ top: falta, behavior: 'instant' });
  }
  if (!refez) return;
  // o que toca a tela volta na hora (a tela não pisca vazia ao cruzar uma largura); a folga vem depois
  const vh = window.innerHeight;
  for (const j of listas) j.situar(j.grade.getBoundingClientRect().top, vh);
  for (const j of listas) j.montarVisiveis({ filas: Infinity });
  agendar();
}

// Quem avisa da mudança de largura é uma régua dentro de cada lista: um elemento sem altura que acompanha a
// largura da grade. Vigiar a própria grade faria o aviso disparar também a cada mudança de altura feita aqui.
const porRegua = new WeakMap();
const vigia = 'ResizeObserver' in window
  ? new ResizeObserver((entradas) => {
    let mudou = false;
    for (const e of entradas) {
      const j = porRegua.get(e.target);
      if (j && Math.abs(e.contentRect.width - j.largura()) > 0.01) mudou = true;
    }
    if (mudou) reacomodar();
  })
  : null;

function aoRedimensionar() {
  redimensionou = true;
  agendar();
}

function ligar(j) {
  if (!vivas.size) {
    window.addEventListener('scroll', agendar, { passive: true });
    window.addEventListener('resize', aoRedimensionar, { passive: true });
  }
  vivas.add(j);
  porRegua.set(j.regua, j);
  vigia?.observe(j.regua);
}

function desligar(j) {
  vivas.delete(j);
  vigia?.unobserve(j.regua);
  if (ancora?.j === j) ancora = null;
  if (vivas.size) return;
  window.removeEventListener('scroll', agendar);
  window.removeEventListener('resize', aoRedimensionar);
  cancelAnimationFrame(pedido);
  pedido = 0;
  redimensionou = false;
}

// ---------- uma lista ----------

/**
 * @param grade  elemento .grade.janela (vazio e já na página); a janela cuida da altura e das fileiras dele
 * @param criar    (dado, indice, largura) => elemento do cartão
 * @param largura  (dado) => quantas colunas o cartão quer ocupar (1 ou 2). Um cartão largo que não cabe no
 *                 resto da fileira entra estreito: a fileira nunca fica com buraco.
 */
export function criarJanela(grade, { criar, largura: quer = () => 1 }) {
  let itens = [];
  let inicios = []; // índice do primeiro cartão de cada fileira
  let larguras = []; // colunas que cada cartão ocupa de fato
  let colunas = 0, passo = 0, vao = 0, altura = 0, largura = -1;
  const filas = new Map(); // índice da fileira -> elemento
  let vivo = true, topoAntes = null, sentido = 1;
  let entrando = false; // lista recém-trocada: as fileiras da tela entram uma por quadro, de cima para baixo
  let fx = null;        // as faixas de fileiras calculadas na leitura deste quadro
  const regua = h('div', { class: 'regua', 'aria-hidden': 'true' });
  grade.append(regua);

  /** Quantas colunas cabem agora. Só leitura. */
  function ler() {
    const cs = getComputedStyle(grade);
    const trilhas = cs.gridTemplateColumns.split(' ').filter((t) => /^[\d.]+px$/.test(t)).length;
    const novoVao = parseFloat(cs.columnGap) || 0;
    const alt = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cartao-alt')) || 338;
    return {
      colunas: trilhas || Math.max(1, Math.floor((grade.clientWidth + novoVao) / (LARGURA_MINIMA + novoVao))),
      vao: novoVao,
      passo: alt + novoVao,
      largura: regua.getBoundingClientRect().width,
    };
  }

  /** Passa a valer a medida nova. Devolve true se as colunas ou a altura das fileiras mudaram. */
  function adotar(m) {
    largura = m.largura;
    if (m.colunas === colunas && m.passo === passo && m.vao === vao) return false;
    ({ colunas, vao, passo } = m);
    grade.style.setProperty('--colunas', String(colunas));
    return true;
  }

  function empacotar() {
    inicios = [];
    larguras = new Array(itens.length);
    let livre = 0;
    for (let k = 0; k < itens.length; k++) {
      if (!livre) { inicios.push(k); livre = colunas; }
      let w = Math.min(quer(itens[k]) || 1, colunas);
      if (w > livre) w = 1;
      larguras[k] = w;
      livre -= w;
    }
  }

  const totalFilas = () => inicios.length;

  /** A fileira em que está o cartão de índice i (busca binária nos inícios). */
  function filaDe(i) {
    let a = 0, b = inicios.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (inicios[m] <= i) a = m; else b = m - 1;
    }
    return a;
  }

  function dimensionar() {
    const n = totalFilas();
    altura = n ? n * passo - vao : 0;
    grade.style.height = n ? `${altura}px` : '';
  }

  function encher(el, i) {
    const ini = inicios[i];
    const ate = inicios[i + 1] ?? itens.length;
    for (let k = ini; k < ate; k++) el.append(criar(itens[k], k, larguras[k]));
    el.dataset.n = String(ate - ini);
  }

  function porFila(i) {
    const el = h('div', { class: 'fila', role: 'presentation', style: { top: `${i * passo}px` } });
    encher(el, i);
    // a ordem na página acompanha a ordem da lista: é ela que o Tab e os leitores de tela seguem
    let depois = null, menor = Infinity;
    for (const [j, outro] of filas) if (j > i && j < menor) { menor = j; depois = outro; }
    grade.insertBefore(el, depois);
    filas.set(i, el);
  }

  function esvaziar() {
    for (const el of filas.values()) el.remove();
    filas.clear();
  }

  /** Leitura do quadro: dado onde a lista está em relação à tela, quais fileiras importam. */
  function situar(topo, vh) {
    const n = totalFilas();
    const fila = (px) => px / passo;
    const pulo = topoAntes == null ? 0 : topo - topoAntes;
    topoAntes = topo;
    if (pulo) sentido = pulo < 0 ? 1 : -1; // a lista subiu na tela = a pessoa está descendo
    fx = {
      v0: limitar(Math.floor(fila(-topo)), 0, n), v1: limitar(Math.ceil(fila(vh - topo)), 0, n),
      m0: limitar(Math.floor(fila(-topo - MARGEM)), 0, n), m1: limitar(Math.ceil(fila(vh - topo + MARGEM)), 0, n),
      g0: Math.floor(fila(-topo - MARGEM - SOBRA)), g1: Math.ceil(fila(vh - topo + MARGEM + SOBRA)),
      // salto grande (arrastar a barra, tecla End): espera a tela parar em vez de montar o que só passa voando
      salto: Math.abs(pulo) > vh * 1.5,
    };
  }

  /** Tira o que ficou longe e monta o que toca a tela. Devolve true se ficou devendo alguma fileira. */
  function montarVisiveis(orcamento) {
    for (const [i, el] of filas) {
      if (i < fx.g0 || i >= fx.g1) { el.remove(); filas.delete(i); }
    }
    if (fx.salto) return true;
    for (let i = fx.v0; i < fx.v1; i++) {
      if (filas.has(i)) continue;
      // rolando, o que toca a tela entra já, custe o que custar; lista nova entra aos poucos
      if (entrando && orcamento.filas <= 0) return true;
      porFila(i);
      orcamento.filas--;
    }
    entrando = false;
    return false;
  }

  /** A folga em volta da tela entra aos poucos, primeiro no sentido da rolagem. */
  function montarMargem(orcamento) {
    if (fx.salto || entrando) return false; // já avisou em montarVisiveis
    const { v0, v1, m0, m1 } = fx;
    const frente = sentido > 0 ? [v1, m1, 1] : [v0 - 1, m0 - 1, -1];
    const tras = sentido > 0 ? [v0 - 1, m0 - 1, -1] : [v1, m1, 1];
    for (const [de, ate, d] of [frente, tras]) {
      for (let i = de; d > 0 ? i < ate : i > ate; i += d) {
        if (filas.has(i)) continue;
        if (orcamento.filas <= 0) return true;
        porFila(i);
        orcamento.filas--;
      }
    }
    return false;
  }

  /** Mudou a largura. Se as colunas mudaram, esvazia e redimensiona (quem remonta é a agenda). */
  function reformar(m) {
    if (!adotar(m)) return false;
    empacotar();
    esvaziar();
    dimensionar();
    topoAntes = null;
    entrando = false;
    return true;
  }

  const eu = {
    grade, regua,
    temItens: () => itens.length > 0 && colunas > 0,
    situar, montarVisiveis, montarMargem, ler, reformar,
    largura: () => largura,
    /** Onde a lista estava na última leitura e como ela está dividida. */
    lugar: () => ({ topo: topoAntes, altura, passo, vao, colunas, filas: totalFilas() }),
    /** Distância do alto da lista até a fileira do cartão de índice i. */
    topoDe: (i) => filaDe(limitar(i, 0, itens.length - 1)) * passo,
    filaDe,
    inicio: (f) => inicios[limitar(f, 0, inicios.length - 1)] ?? 0,
    destruir() {
      if (!vivo) return;
      vivo = false;
      desligar(eu);
      regua.remove();
    },
  };
  ligar(eu);

  return {
    /** Troca a lista inteira. */
    definir(novos) {
      itens = novos.slice();
      esvaziar();
      adotar(ler());
      empacotar();
      dimensionar();
      topoAntes = null;
      entrando = true;
      agendarJa();
    },
    /** Mais itens no fim (rolagem infinita). */
    acrescentar(mais) {
      if (!mais.length) return;
      const ultima = inicios.length - 1;
      itens.push(...mais);
      empacotar();
      dimensionar();
      // a última fileira podia estar incompleta: refaz só ela (as de cima não mudam)
      const el = ultima >= 0 ? filas.get(ultima) : null;
      if (el && el.childElementCount !== (inicios[ultima + 1] ?? itens.length) - inicios[ultima]) {
        el.replaceChildren();
        encher(el, ultima);
      }
      agendar();
    },
    get tamanho() { return itens.length; },
    get naPagina() { return filas.size; },
    destruir: eu.destruir,
  };
}
