// Lupa: a linha do tempo do preço.
//
// Forma: linha em degraus (preço vale até mudar), uma por loja, na cor fixa da loja.
// Um único eixo de preço. Buracos na coleta aparecem como buracos: até 15 dias sem dado a linha
// segue pontilhada (o motor de veredito também assume que o preço se manteve); mais que isso, quebra.
// Com mais de três anos à vista os dias não cabem: cada mês vira um degrau, com o preço médio dele.
// A camada de leitura (mira, pontos e dica) é feita de elementos soltos movidos por transform,
// então passar o mouse não redesenha o gráfico.

import { h, s, icone, brl, valor, diaNum, numDia, diaCurto, diaComAno, mesComAno, diaDaSemana, plural, noMercado, rotulos } from './util.js';
import { dizDe } from './modo.js';
import { segmentado } from './vidro.js';

const LACUNA = 15;
const MUITOS_DIAS = 3 * 365;
const cor = (m) => `var(--${m})`;
const f1 = (n) => Math.round(n * 10) / 10;

function passoBonito(bruto) {
  const base = Math.pow(10, Math.floor(Math.log10(Math.max(bruto, 1e-9))));
  const m = bruto / base;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * base;
}

/** O preço médio de cada mês, e o de hoje. O que estava em falta não conta: ali o site pode inventar o preço. */
function porMes(periodos, hoje) {
  const meses = [];
  for (const p of periodos) {
    if (p.disponivel === false) continue;
    const ate = Math.min(p.b, hoje);
    for (let d = p.a; d < ate;) {
      const [ano, mes] = numDia(d).split('-').map(Number);
      const a = Date.UTC(ano, mes - 1, 1) / 86400000, b = Date.UTC(ano, mes, 1) / 86400000;
      if (meses.at(-1)?.a !== a) meses.push({ a, b: Math.min(b, hoje), soma: 0, dias: 0 });
      const m = meses.at(-1), n = Math.min(b, ate) - d;
      m.soma += n * p.preco;
      m.dias += n;
      m.preco = m.soma / m.dias;
      d += n;
    }
  }
  const ultimo = periodos.at(-1);
  return ultimo.b > hoje ? [...meses, { ...ultimo, a: hoje }] : meses;
}

/**
 * @param dados { titulo, mercados:[{mercado, mercadoNome, atual, periodos}], hoje, ref, preco, precoDe, emOferta, diasHist, demo,
 *                marcos:[{dia, texto}] (acontecimentos marcados no eixo do tempo, como a embalagem que encolheu) }
 * @returns {{ el: HTMLElement, destruir: () => void }}
 */
export function criarGrafico(dados) {
  const hoje = diaNum(dados.hoje);
  const fim = hoje + 1; // cada dia ocupa [d, d+1)
  const ehHoje = !dados.hojeReal || dados.hojeReal === dados.hoje; // a última coleta foi hoje mesmo?
  const anoDeHoje = dados.hoje.slice(0, 4);
  const data = (n) => {
    const d = numDia(n);
    return d.slice(0, 4) === anoDeHoje ? diaCurto(d) : diaComAno(d);
  };

  const series = dados.mercados.map((m) => ({
    mercado: m.mercado, nome: m.mercadoNome, atual: Boolean(m.atual),
    periodos: m.periodos.map((p) => ({ ...p, a: diaNum(p.desde), b: diaNum(p.ate) + 1 })),
  })).filter((sr) => sr.periodos.length);
  const ordem = [...series].sort((a, b) => Number(b.atual) - Number(a.atual)); // legenda e dica: o atual primeiro
  const principal = ordem[0];

  const el = h('section', { class: 'f-secao' }), titulo = h('h3', null, dados.titulo ?? 'Linha do tempo do preço');
  if (!principal) {
    el.append(h('h3', null, 'Linha do tempo do preço'), h('p', { class: 'pop-nota' }, 'Ainda não há preço registrado para este produto.'));
    return { el, destruir() {} };
  }

  const primeiro = Math.min(...series.flatMap((sr) => sr.periodos.map((p) => p.a)));
  const total = fim - primeiro;
  const opcoes = total > 420 ? ['30', '90', '365', 'tudo'] : total > 100 ? ['30', '90', 'tudo'] : total > 35 ? ['30', 'tudo'] : [];
  const diasRecentes = principal.periodos.reduce((n, p) => n + Math.max(0, p.b - Math.max(p.a, fim - 90)), 0);
  let faixa = opcoes.includes('90') && diasRecentes >= 3 ? '90' : 'tudo';
  let modo = 'grafico';
  let geo = null;
  let diaAtivo = null;

  const linhaRef = dados.ref != null && dados.diasHist >= 5;
  const linhaDe = Boolean(dados.emOferta && dados.precoDe && dados.precoDe > dados.preco + 0.004);
  const temFaixa = principal.periodos.some((p) => p.anunciada);
  const temFalta = series.some((sr) => sr.periodos.some((p) => p.disponivel === false));
  const temBuraco = series.some((sr) => sr.periodos.some((p, i) => i > 0 && p.a - sr.periodos[i - 1].b > 0));

  // ---------- cabeçalho, legenda e área ----------
  let seg = null;
  if (opcoes.length) {
    seg = h('div', { class: 'seg pequena', role: 'radiogroup', 'aria-label': 'Período do gráfico' },
      h('span', { class: 'seg-gota', 'aria-hidden': 'true' }),
      opcoes.map((o) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(o === faixa), 'data-valor': o }, o === 'tudo' ? 'Tudo' : o === '365' ? '1 ano' : `${o} dias`)));
    segmentado(seg, (v) => {
      faixa = v;
      esconder();
      desenhar();
    });
  }
  const troca = h('button', { type: 'button', class: 'botao claro', 'aria-pressed': 'false', onclick: alternar }, icone('tabela'), h('span', null, 'Tabela'));

  const legenda = h('div', { class: 'legenda' });
  if (series.length > 1) {
    for (const sr of ordem) {
      const ult = sr.periodos[sr.periodos.length - 1];
      legenda.append(h('span', { class: 'item' }, h('i', { class: 'traco', style: { '--cor': cor(sr.mercado) } }), sr.nome, ' ', h('b', null, brl(ult.preco))));
    }
  }
  // o que só se vê dia a dia
  const detalhes = [
    temFaixa && h('span', { class: 'item' }, h('i', { class: 'faixa-of' }), `anunciado como oferta ${noMercado(principal.mercado)}`),
    temBuraco && h('span', { class: 'item' }, h('i', { class: 'traco tracejado' }), 'dias sem coleta'),
    temFalta && h('span', { class: 'item' }, h('i', { class: 'traco', style: { '--cor': 'var(--apagado)', opacity: '0.6' } }), 'sem estoque (traço claro)'),
  ].filter(Boolean);
  legenda.append(...detalhes);

  const svg = s('svg', { role: 'presentation', 'aria-hidden': 'true' });
  const mira = h('div', { class: 'g-mira', hidden: true });
  const pontos = ordem.map((sr) => h('div', { class: 'g-pto', hidden: true, style: { '--cor': cor(sr.mercado) } }));
  const dica = h('div', { class: 'dica', hidden: true });
  const vivo = h('div', { class: 'so-leitor', 'aria-live': 'polite' });
  const area = h('div', {
    class: 'g-area', tabindex: '0', role: 'group', 'aria-roledescription': 'gráfico interativo',
    'aria-label': `Preço ao longo do tempo${series.length > 1 ? ` ${dizDe(rotulos.tipos[principal.mercado], 'emVarias', series.length)}` : ` ${noMercado(principal.mercado)}`}. Use as setas para percorrer os dias; o botão Tabela mostra os mesmos dados.`,
  }, svg, mira, pontos, dica, vivo);
  const tabela = h('div', { class: 'tabela-rolagem', hidden: true });
  const nota = h('p', { class: 'g-nota', hidden: true });
  const painel = h('div', { class: 'painel grafico' }, legenda.childNodes.length ? legenda : null, area, tabela, nota);

  el.append(
    h('div', { class: 'f-cab' }, h('h3', null, 'Linha do tempo do preço'), h('div', { class: 'direita' }, seg, troca)),
    painel,
  );

  // ---------- desenho ----------
  function desenhar() {
    const L = Math.floor(area.clientWidth);
    if (L < 120) return;
    const estreito = L < 520;
    const A = estreito ? 220 : 270;
    const M = { c: 18, d: estreito ? 58 : 76, b: 26, e: estreito ? 40 : 48 };
    const x0 = M.e, x1 = L - M.d, y0 = M.c, y1 = A - M.b;

    // eixo do tempo: encosta no primeiro dado visível, mas nunca mostra menos de uma semana
    let ini = faixa === 'tudo' ? primeiro : Math.max(primeiro, fim - Number(faixa));
    let visivel = Infinity;
    for (const sr of series) for (const p of sr.periodos) if (p.b > ini) visivel = Math.min(visivel, Math.max(p.a, ini));
    if (visivel !== Infinity) ini = Math.max(ini, visivel);
    ini = Math.min(ini, fim - 7);
    const X = (d) => x0 + ((d - ini) / (fim - ini)) * (x1 - x0);
    const resumido = fim - ini > MUITOS_DIAS;
    const degraus = (sr) => (resumido ? (sr.meses ??= porMes(sr.periodos, hoje)) : sr.periodos);
    for (const d of detalhes) d.hidden = resumido;

    // eixo do preço: um só, com folga; não começa no zero (é linha, não barra), mas nunca estica centavos
    let lo = Infinity, hi = -Infinity;
    const ver = (v) => {
      if (v != null && Number.isFinite(v)) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    };
    for (const sr of series) for (const p of degraus(sr)) if (p.b > ini) ver(p.preco);
    if (linhaRef) ver(dados.ref);
    if (linhaDe) ver(dados.precoDe);
    if (lo === Infinity) { lo = 0; hi = 1; }
    const folga = Math.max((hi - lo) * 0.14, hi * 0.05, 0.05);
    lo = Math.max(0, lo - folga);
    hi += folga;
    const passo = passoBonito((hi - lo) / 4);
    lo = Math.floor(lo / passo + 1e-9) * passo;
    hi = Math.ceil(hi / passo - 1e-9) * passo;
    const Y = (v) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
    geo = { L, A, x0, x1, y0, y1, ini, X, Y, resumido, degraus };

    const nos = [];
    if (dados.demo) nos.push(s('text', { class: 'g-simulado', x: f1((x0 + x1) / 2), y: f1((y0 + y1) / 2 + 16), 'text-anchor': 'middle' }, 'SIMULADO'));

    // grade e rótulos do preço
    const inteiro = passo >= 1 && Number.isInteger(passo);
    for (let v = lo; v <= hi + passo * 0.01; v += passo) {
      const y = Math.round(Y(v)) + 0.5;
      nos.push(s('line', { class: v <= lo + passo * 0.01 ? 'g-base' : 'g-grade', x1: x0, x2: x1, y1: y, y2: y }));
      nos.push(s('text', { class: 'g-rotulo', x: x0 - 8, y: y + 4, 'text-anchor': 'end' }, inteiro ? String(Math.round(v)) : valor(v)));
    }
    nos.push(s('text', { class: 'g-rotulo', x: x0 - 8, y: 10, 'text-anchor': 'end' }, 'R$'));

    // rótulos do tempo: de tantos em tantos dias até hoje ou, resumido, o começo de cada ano
    const rotular = (x, texto) => nos.push(s('text', { class: 'g-rotulo', x: f1(x), y: A - 7, 'text-anchor': 'middle' }, texto));
    if (resumido) {
      rotular(X(hoje + 0.5), ehHoje ? 'hoje' : data(hoje));
      const largura = X(ini + 365) - X(ini);
      const salto = [1, 2, 5, 10].find((anos) => anos * largura >= 44) || 20;
      for (let ano = +anoDeHoje; ; ano -= salto) {
        const x = X(diaNum(`${ano}-01-01`));
        if (x < x0) break;
        if (x < x1 - 40) rotular(x, String(ano));
      }
    } else {
      const dias = fim - ini;
      const passoX = [1, 2, 7, 14, 30, 60, 90, 180, 365].find((p) => dias / p <= (estreito ? 4 : 7)) || 365;
      for (let d = hoje; d >= ini; d -= passoX) {
        const x = X(d + 0.5);
        if (x < x0 + 16) break;
        rotular(x, d === hoje && ehHoje ? 'hoje' : data(d));
      }
    }

    // faixas: quando o mercado deste produto anunciou como oferta
    let aberta = null;
    const fechar = () => {
      if (aberta) nos.push(s('rect', { class: 'g-oferta', x: f1(X(aberta[0])), y: y0, width: f1(Math.max(1, X(aberta[1]) - X(aberta[0]))), height: y1 - y0 }));
      aberta = null;
    };
    for (const p of resumido ? [] : principal.periodos) {
      if (p.b <= ini || !p.anunciada) { fechar(); continue; }
      const a = Math.max(p.a, ini);
      if (aberta && a <= aberta[1]) aberta[1] = p.b;
      else { fechar(); aberta = [a, p.b]; }
    }
    fechar();

    // linhas de referência, com nome e número
    // (o texto entra depois das séries, com contorno, e foge para o lado da linha que estiver livre)
    const refs = [];
    if (linhaRef && linhaDe && Math.abs(dados.ref - dados.precoDe) < 0.005) refs.push({ v: dados.ref, txt: `de costume = “de” anunciado ${brl(dados.ref)}` });
    else {
      if (linhaRef) refs.push({ v: dados.ref, txt: `de costume ${brl(dados.ref)}` });
      if (linhaDe) refs.push({ v: dados.precoDe, txt: `“de” anunciado ${brl(dados.precoDe)}` });
    }
    refs.sort((a, b) => b.v - a.v);
    const temLinha = (xa, xb, ya, yb) => series.some((sr) => degraus(sr).some((p) => {
      if (p.b <= ini) return false;
      const y = Y(p.preco);
      return y > ya && y < yb && X(Math.max(p.a, ini)) < xb && X(p.b) > xa;
    }));
    const rotulosRef = [];
    refs.forEach((r, i) => {
      const y = f1(Y(r.v));
      nos.push(s('line', { class: 'g-ref', x1: x0, x2: x1, y1: y, y2: y }));
      const xb = x0 + 6 + r.txt.length * 6.4;
      const colado = i > 0 && y - Y(refs[i - 1].v) < 15; // muito perto da de cima: escreve embaixo da linha
      const outraLogoAbaixo = i < refs.length - 1 && Y(refs[i + 1].v) - y < 22;
      let emCima = !colado && y - 6 > y0 + 8;
      if (emCima && !outraLogoAbaixo && y + 16 < y1 && temLinha(x0, xb, y - 18, y - 1.5) && !temLinha(x0, xb, y + 1.5, y + 19)) emCima = false;
      rotulosRef.push(s('text', { class: 'g-ref-rotulo', x: x0 + 6, y: emCima ? y - 6 : y + 14 }, r.txt));
    });

    // as séries: as outras primeiro, a deste mercado por cima
    const pontas = [];
    for (const sr of [...ordem].reverse()) {
      const d = { firme: '', buraco: '', falta: '' };
      const traco = (tipo, xa, ya, xb, yb) => { d[tipo] += `M${f1(xa)} ${f1(ya)}L${f1(xb)} ${f1(yb)}`; };
      let ant = null;
      let ponta = null;
      for (const p of degraus(sr)) {
        if (p.b <= ini) continue;
        const a = Math.max(p.a, ini);
        const y = Y(p.preco);
        if (ant) {
          const vao = p.a - ant.b;
          if (vao <= LACUNA) {
            if (vao > 0) traco('buraco', X(ant.b), Y(ant.preco), X(a), Y(ant.preco));
            if (Math.abs(Y(ant.preco) - y) > 0.05) traco('firme', X(a), Y(ant.preco), X(a), y);
          }
        }
        traco(p.disponivel === false ? 'falta' : 'firme', X(a), y, X(p.b), y);
        ponta = { x: X(p.b), y, preco: p.preco, noFim: p.b >= fim };
        ant = p;
      }
      const c = cor(sr.mercado);
      if (d.buraco) nos.push(s('path', { class: 'g-linha g-buraco', d: d.buraco, style: { stroke: c } }));
      if (d.falta) nos.push(s('path', { class: 'g-linha g-falta', d: d.falta, style: { stroke: c } }));
      if (d.firme) nos.push(s('path', { class: 'g-linha', d: d.firme, style: { stroke: c } }));
      if (ponta) pontas.push({ ...ponta, cor: c });
    }
    // marcos: o dia em que algo aconteceu com o produto (não é preço, então é uma linha vertical com nome)
    for (const m of dados.marcos || []) {
      const d = diaNum(m.dia);
      if (d <= ini || d >= fim) continue;
      const x = Math.round(X(d)) + 0.5;
      const naDireita = x > (x0 + x1) / 2;
      nos.push(s('line', { class: 'g-marco', x1: x, x2: x, y1: y0, y2: y1 }));
      rotulosRef.push(s('text', { class: 'g-ref-rotulo g-marco-rotulo', x: naDireita ? x - 6 : x + 6, y: y1 - 8, 'text-anchor': naDireita ? 'end' : 'start' }, `${m.texto} em ${data(d)}`));
    }
    nos.push(...rotulosRef);
    // ponta de cada linha + valor (o texto fica na cor do texto; a bolinha carrega a identidade)
    const rotulos = pontas.filter((p) => p.noFim).sort((a, b) => a.y - b.y).map((p) => ({ ...p, yr: p.y }));
    for (let i = 1; i < rotulos.length; i++) if (rotulos[i].yr - rotulos[i - 1].yr < 14) rotulos[i].yr = rotulos[i - 1].yr + 14;
    for (const p of pontas) nos.push(s('circle', { class: 'g-ponta', cx: f1(p.x), cy: f1(p.y), r: 4.5, style: { fill: p.cor } }));
    for (const r of rotulos) nos.push(s('text', { class: 'g-valor', x: f1(r.x + 9), y: f1(Math.min(r.yr, y1) + 4) }, estreito ? valor(r.preco) : brl(r.preco)));

    svg.setAttribute('viewBox', `0 0 ${L} ${A}`);
    svg.setAttribute('width', L);
    svg.setAttribute('height', A);
    svg.replaceChildren(...nos);
    mira.style.top = `${y0}px`;
    mira.style.height = `${y1 - y0}px`;

    const observados = principal.periodos.reduce((n, p) => n + Math.max(0, p.b - Math.max(p.a, ini)), 0);
    nota.hidden = observados >= 3 && !resumido;
    if (resumido) nota.textContent = 'Preço médio de cada mês.';
    else if (observados < 3) nota.textContent = `Só ${plural(observados, 'dia', 'dias')} de preço neste período: a linha vai se formando a cada coleta diária.`;
    if (diaAtivo != null) mostrar(diaAtivo, false);
  }

  // ---------- leitura: mira + pontos + dica ----------
  function periodoEm(sr, d) {
    for (const p of geo.degraus(sr)) if (p.a <= d && d < p.b) return p;
    return null;
  }

  const nomeDoDia = (d) => (geo.resumido && d < hoje ? mesComAno(numDia(d)) : `${diaDaSemana(numDia(d))} ${data(d)}${d === hoje && ehHoje ? ' (hoje)' : ''}`);

  function linhaDaDica(sr, p) {
    const partes = [];
    if (p) {
      if (p.anunciada) partes.push(p.precoDe && p.precoDe > p.preco ? `em oferta, “de” ${brl(p.precoDe)}` : 'em oferta');
      if (p.disponivel === false) partes.push('sem estoque');
      if (p.antigo) partes.push('coleta avulsa');
    } else partes.push(geo.resumido && diaAtivo < hoje ? 'sem preço neste mês' : 'sem coleta neste dia');
    return h('div', { class: 'l' },
      h('i', { style: { '--cor': cor(sr.mercado) } }),
      h('b', null, p ? brl(p.preco) : '—'),
      h('span', null, sr.nome),
      partes.length ? h('small', null, partes.join(' · ')) : null);
  }

  function mostrar(d, falar) {
    if (!geo || modo !== 'grafico') return;
    d = Math.max(Math.ceil(geo.ini), Math.min(hoje, Math.round(d)));
    const mudou = d !== diaAtivo || dica.hidden;
    diaAtivo = d;
    const cx = Math.round(geo.X(d + 0.5));
    mira.style.transform = `translateX(${cx}px)`;
    mira.hidden = false;
    const achados = ordem.map((sr) => periodoEm(sr, d));
    achados.forEach((p, i) => {
      pontos[i].hidden = !p;
      if (p) pontos[i].style.transform = `translate(${cx}px, ${f1(geo.Y(p.preco))}px)`;
    });
    if (mudou) {
      dica.replaceChildren(h('time', null, nomeDoDia(d)), ...ordem.map((sr, i) => linhaDaDica(sr, achados[i])));
      dica.hidden = false;
      const larg = dica.offsetWidth;
      let tx = cx + 14;
      if (tx + larg > geo.L - 4) tx = cx - 14 - larg;
      dica.style.transform = `translate(${Math.max(4, tx)}px, ${geo.y0 + 6}px)`;
      if (falar) {
        vivo.textContent = `${nomeDoDia(d)}: ` + ordem.map((sr, i) => `${sr.nome} ${achados[i] ? brl(achados[i].preco) : 'sem preço'}`).join('; ');
      }
    }
  }

  function esconder() {
    diaAtivo = null;
    mira.hidden = true;
    dica.hidden = true;
    for (const p of pontos) p.hidden = true;
  }

  /** Onde a seta para: `n` dias adiante ou, no gráfico de meses, `n` meses. Logo antes de hoje vem a média do próprio mês. */
  function vizinho(n) {
    const base = diaAtivo ?? hoje;
    if (!geo.resumido) return base + n;
    const [ano, mes, dia] = numDia(base).split('-').map(Number);
    return Date.UTC(ano, mes - 1 + n + (n < 0 && base === hoje && dia > 1 ? 1 : 0), 1) / 86400000;
  }

  let pedido = 0;
  let ultimoX = 0;
  function aoMover(ev) {
    ultimoX = ev.clientX;
    if (pedido) return;
    pedido = requestAnimationFrame(() => {
      pedido = 0;
      if (!geo) return;
      const px = ultimoX - area.getBoundingClientRect().left;
      mostrar(Math.floor(geo.ini + ((px - geo.x0) / (geo.x1 - geo.x0)) * (fim - geo.ini)), false);
    });
  }
  area.addEventListener('pointermove', aoMover);
  area.addEventListener('pointerdown', aoMover);
  area.addEventListener('pointerleave', () => { if (document.activeElement !== area) esconder(); });
  area.addEventListener('focus', () => { if (area.matches(':focus-visible')) mostrar(diaAtivo ?? hoje, true); });
  area.addEventListener('blur', esconder);
  area.addEventListener('keydown', (ev) => {
    if (!geo) return;
    const passo = ev.shiftKey ? 7 : 1;
    if (ev.key === 'ArrowLeft') mostrar(vizinho(-passo), true);
    else if (ev.key === 'ArrowRight') mostrar(vizinho(passo), true);
    else if (ev.key === 'Home') mostrar(Math.ceil(geo.ini), true);
    else if (ev.key === 'End') mostrar(hoje, true);
    else if (ev.key === 'Escape' && diaAtivo != null) { esconder(); ev.stopPropagation(); } else return;
    ev.preventDefault();
  });

  // ---------- os mesmos dados em tabela ----------
  function montarTabela() {
    const linhas = [];
    for (const sr of ordem) for (const p of sr.periodos) linhas.push({ sr, p });
    linhas.sort((a, b) => b.p.a - a.p.a || ordem.indexOf(a.sr) - ordem.indexOf(b.sr));
    const corpo = linhas.map(({ sr, p }) => {
      const dias = p.b - p.a;
      const situacao = [p.anunciada ? 'em oferta' : 'sem oferta'];
      if (p.disponivel === false) situacao.push('sem estoque');
      if (p.antigo) situacao.push('coleta avulsa');
      return h('tr', null,
        h('td', null, h('span', { class: 'mercado' }, h('i', { class: 'ponto', 'data-mercado': sr.mercado }), sr.nome)),
        h('td', null, dias > 1 ? `${data(p.a)} a ${data(p.b - 1)}` : data(p.a)),
        h('td', { class: 'num' }, String(dias)),
        h('td', { class: 'num' }, brl(p.preco)),
        h('td', { class: 'num' }, p.precoDe ? brl(p.precoDe) : '—'),
        h('td', null, situacao.join(', ')));
    });
    tabela.replaceChildren(h('table', { class: 'tabela' },
      h('caption', { class: 'so-leitor' }, 'Períodos de preço, do mais recente para o mais antigo'),
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, diz('loja')), h('th', { scope: 'col' }, 'Período'), h('th', { scope: 'col', class: 'num' }, 'Dias'),
        h('th', { scope: 'col', class: 'num' }, 'Preço'), h('th', { scope: 'col', class: 'num' }, '“De” anunciado'), h('th', { scope: 'col' }, 'Situação'))),
      h('tbody', null, corpo)));
  }

  function alternar() {
    modo = modo === 'grafico' ? 'tabela' : 'grafico';
    const emTabela = modo === 'tabela';
    if (emTabela && !tabela.firstChild) montarTabela();
    esconder();
    area.hidden = emTabela;
    legenda.hidden = emTabela;
    tabela.hidden = !emTabela;
    if (seg) seg.hidden = emTabela;
    nota.hidden = emTabela || nota.textContent === '';
    troca.setAttribute('aria-pressed', String(emTabela));
    troca.replaceChildren(icone(emTabela ? 'grafico' : 'tabela'), h('span', null, emTabela ? 'Gráfico' : 'Tabela'));
    if (!emTabela) desenhar();
  }

  // redesenha quando a largura muda (e na primeira vez que entra na tela)
  let larguraVista = 0;
  const ro = new ResizeObserver(() => {
    const l = Math.floor(area.clientWidth);
    if (l && l !== larguraVista && modo === 'grafico') {
      larguraVista = l;
      desenhar();
    }
  });
  ro.observe(area);

  return { el, destruir: () => ro.disconnect() };
}
