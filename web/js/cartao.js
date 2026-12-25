// Lupa: o cartão de um produto na lista e as peças que a ficha reaproveita.

import { h, s, icone, brl, brlFino, valor, num1, pct, pctDesconto, nomeMercado, nomeCurto, noMercado, doMercado, maiuscula, ICONE_GRUPO } from './util.js';

/** Carimbo do veredito: sempre ícone + texto (a cor nunca vai sozinha). */
export function carimbo(c, { grande = false } = {}) {
  const ic = ICONE_GRUPO[c.grupo];
  const el = h('span', {
    class: `carimbo${c.preliminar ? ' preliminar' : ''}${grande ? ' grande' : ''}`,
    'data-grupo': c.grupo,
    title: c.preliminar ? 'Veredito preliminar: ainda há pouco histórico deste produto.' : null,
  }, ic ? icone(ic) : null, h('span', null, c.rotulo + (c.preliminar ? ' (preliminar)' : '')));
  return el;
}

export function mercadoEl(mercado) {
  return h('span', { class: 'mercado' }, h('i', { class: 'ponto', 'data-mercado': mercado }), nomeMercado(mercado));
}

export function precoEl(v) {
  return h('span', { class: 'preco num' }, h('small', null, 'R$'), valor(v));
}

export function unidade(u) {
  if (!u) return '';
  return `${brl(u.valor)}/${u.un}`;
}

// ---------- o preço do nutriente ("proteína mais barata") ----------
// x = nutri do cartão, que o servidor calcula: quanto custa 1 kg da PROTEÍNA que vem ali, e não 1 kg da comida

const DE_CALORIA = (x) => x.nutriente === 'kcal';

/** "R$ 28,12/kg de proteína" */
export const precoNutri = (x) => (DE_CALORIA(x) ? `${brl(x.valor)} por ${x.un}` : `${brl(x.valor)}/${x.un} de ${x.nome}`);

/** "R$ 0,028/g · tem 213 g" */
export const detalheNutri = (x) => (DE_CALORIA(x) ? `tem ${num1(x.gramas)} kcal` : `${brlFino(x.porGrama)}/g · tem ${num1(x.gramas)} g`);

/** De onde saiu a conta: "Feijão preto: 21,3 g de proteína em 100 g." */
export const contaNutri = (x) => `${x.comida}: ${num1(x.teor)} ${DE_CALORIA(x) ? 'kcal' : `g de ${x.nome}`} em 100 ${x.base}.`;

// ---------- mini-gráfico: os últimos 60 dias em degraus ----------

const ML = 200, MA = 26, MP = 4; // caixa do desenho; o SVG estica na largura, o traço não

function miniVazio(texto) {
  return h('div', { class: 'mini-vazio' }, texto);
}

export function miniGrafico(c) {
  const serie = c.serie || [];
  if (!serie.length) return miniVazio('sem histórico ainda');
  const fim = c.janela;
  const primeiro = serie[0][0];
  if (fim - primeiro < 2) return miniVazio(c.diasHist <= 1 ? 'histórico começa hoje' : `${c.diasHist} dias de histórico`);

  let min = Infinity, max = -Infinity;
  for (const [, , p] of serie) {
    if (p < min) min = p;
    if (p > max) max = p;
  }
  // a altura nunca representa menos de 8% do preço: variação de centavos não vira montanha
  const faixa = Math.max(max - min, max * 0.08);
  const meio = (max + min) / 2;
  const ini = Math.min(primeiro, fim - 14);
  const x = (d) => +(MP + ((d - ini) / (fim - ini)) * (ML - 2 * MP)).toFixed(1);
  const y = (p) => +(MA / 2 - ((p - meio) / faixa) * (MA - 2 * MP)).toFixed(1);

  let antes = '';
  let agora = '';
  serie.forEach(([a, b, p], i) => {
    const ant = serie[i - 1];
    const emenda = ant && a - ant[1] <= 1; // sem buraco entre os dois períodos
    if (i === serie.length - 1) {
      if (emenda) antes += `H${x(a)}`;
      agora = emenda ? `M${x(a)} ${y(ant[2])}V${y(p)}H${x(b)}` : `M${x(a)} ${y(p)}H${x(b)}`;
    } else {
      antes += `${emenda ? `H${x(a)}V${y(p)}` : `M${x(a)} ${y(p)}`}H${x(b)}`;
    }
  });
  const ult = serie[serie.length - 1];
  const ponta = `M${x(ult[1])} ${y(ult[2])}h0.01`;
  return s('svg', { class: 'mini', viewBox: `0 0 ${ML} ${MA}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    antes ? s('path', { class: 'm-linha', d: antes }) : null,
    s('path', { class: 'm-atual', d: agora }),
    s('path', { class: 'm-anel', d: ponta }),
    s('path', { class: 'm-ponto', d: ponta }),
  );
}

// ---------- o mesmo produto nos outros mercados ----------

/**
 * A frase da comparação entre mercados: um destaque curto e o resto da explicação.
 * c.cidade: 1 = ninguém vende mais barato, -1 = há mais barato; c.outro = o concorrente mais barato.
 * @returns {{ tom: 'bom'|'aviso'|null, destaque: string, resto: string } | null}
 */
export function fraseCidade(c, { longa = false } = {}) {
  const o = c.outro;
  if (!o) return null;
  const no = noMercado(o.mercado);
  const No = maiuscula(no);
  const dif = Math.abs(c.preco - o.preco);
  if (!c.disponivel) return { tom: null, destaque: 'Sem estoque aqui.', resto: ` ${No} tem, por ${brl(o.preco)}.` };
  if (c.cidade === 1) {
    if (dif < 0.005) return { tom: 'bom', destaque: 'Menor preço da cidade', resto: `, igual ao ${doMercado(o.mercado)}.` };
    return { tom: 'bom', destaque: 'Menor preço da cidade.', resto: longa ? ` ${No} o mesmo produto custa ${brl(o.preco)}, ${brl(dif)} a mais.` : ` ${No} custa ${brl(o.preco)}.` };
  }
  if (c.cidade === -1) {
    return { tom: 'aviso', destaque: `${brl(o.preco)} ${no}`, resto: longa ? `: o mesmo produto, ${brl(dif)} a menos (${pct(dif / c.preco)}).` : `: o mesmo produto, ${brl(dif)} a menos.` };
  }
  return null;
}

// ---------- tamanho do cartão ----------

/**
 * Quanto um cartão tem a dizer além de foto, nome e preço. Só quem tem uma história (veredito firme, embalagem
 * que encolheu, diferença grande para outro mercado) ganha o cartão largo, com espaço para contá-la.
 */
export function pesoDestaque(c) {
  if (!c.disponivel) return 0;
  if (c.reduflacao) return 3;
  if (c.grupo === 'real' && !c.preliminar && (c.descReal ?? 0) >= 0.15) return 3;
  if ((c.grupo === 'falsa' || c.grupo === 'parcial') && !c.preliminar) return 2;
  if (c.cidade === -1 && c.outro && c.outro.preco <= c.preco * 0.85) return 2;
  if (c.cidade === 1 && c.outro && c.outro.preco >= c.preco * 1.3) return 1;
  return 0;
}

/**
 * Marca os cartões largos de uma lista, com ritmo: nunca dois largos muito perto um do outro.
 * ritmo = { desde } guarda quantos cartões passaram desde o último largo (vale entre páginas).
 */
export function marcarLargos(itens, ritmo = { desde: 99 }) {
  for (const c of itens) {
    const p = pesoDestaque(c);
    c.largo = p > 0 && ritmo.desde >= (p >= 3 ? 3 : 5);
    ritmo.desde = c.largo ? 0 : ritmo.desde + 1;
  }
  return ritmo;
}

// ---------- peças pequenas ----------

const VEREDITO_VISIVEL = new Set(['real', 'parcial', 'falsa']);

/** O selo do veredito, só o ícone (no cartão largo, com o nome). Conferindo e "sem oferta" não ganham selo. */
function selo(c, comTexto) {
  if (!VEREDITO_VISIVEL.has(c.grupo)) return null;
  const nome = c.rotulo + (c.preliminar ? ' (preliminar)' : '');
  return h('span', { class: `selo${c.preliminar ? ' preliminar' : ''}`, 'data-grupo': c.grupo, title: nome, 'aria-label': comTexto ? null : nome },
    icone(ICONE_GRUPO[c.grupo]), comTexto ? h('span', null, c.rotulo) : null);
}

/** O desconto anunciado, em cima da foto. Riscado quando a Lupa sabe que é só cartaz. */
function pilulaDesconto(c) {
  // desconto absurdo: mostra o número conferido (contra o costume ou o concorrente), não o anunciado
  if (c.absurdez) return h('span', { class: 'pilula absurda', title: `Desconto absurdo: ${pct(c.absurdez)} abaixo do que dá para conferir` }, icone('fogo'), pctDesconto(c.absurdez));
  if (c.descAnunciado == null || c.descAnunciado <= 0.004) return null;
  return h('span', { class: `pilula${c.grupo === 'falsa' ? ' riscada' : ''}`, 'data-grupo': c.grupo }, pctDesconto(c.descAnunciado));
}

// ---------- pôr no carrinho direto da lista ----------

/** O "+" do canto da foto. Com algum já no carrinho, mostra quantos. */
export function pintarMais(b, n) {
  b.textContent = n ? String(n) : '+';
  b.classList.toggle('tem', n > 0);
  b.setAttribute('aria-label', `${n ? `${n} no carrinho. Pôr mais um` : 'Pôr no carrinho'}: ${b.title}`);
}

function botaoMais(c, n) {
  const b = h('button', { class: 'mais', type: 'button', title: c.nome, 'data-mais': c.id });
  pintarMais(b, n);
  return b;
}

/** Uma dica só, a mais útil: embalagem menor, comparação com os outros mercados ou preço de atacado. */
function dica(c) {
  if (c.reduflacao) return h('span', { class: 'pista', 'data-tom': 'encolheu', title: 'A embalagem ficou menor' }, icone('encolheu'), `encolheu ${pct(c.reduflacao.variacao)}`);
  const o = c.outro;
  if (o && (c.cidade === -1 || !c.disponivel)) {
    return h('span', { class: 'pista', 'data-tom': 'aviso', title: `O mesmo produto custa ${brl(o.preco)} ${noMercado(o.mercado)}` }, icone('troca'), `${brl(o.preco)} ${noMercado(o.mercado)}`);
  }
  if (o && c.cidade === 1) {
    const t = `Menor preço da cidade. ${maiuscula(noMercado(o.mercado))}: ${brl(o.preco)}`;
    return h('span', { class: 'pista so-icone', 'data-tom': 'bom', title: t, 'aria-label': t }, icone('medalha'));
  }
  if (c.atacado) return h('span', { class: 'pista', title: 'Preço por unidade levando a quantidade mínima' }, `${brl(c.atacado.preco)} levando ${c.atacado.qtd}`);
  return null;
}

/** A frase do cartão largo: o porquê do veredito, ou a comparação entre mercados quando ainda não há veredito. */
function porque(c) {
  if (VEREDITO_VISIVEL.has(c.grupo) && c.resumo) return h('p', { class: 'porque' }, c.resumo);
  const f = fraseCidade(c);
  if (f) return h('p', { class: 'porque' }, h('b', { 'data-tom': f.tom }, f.destaque), f.resto);
  return c.resumo ? h('p', { class: 'porque' }, c.resumo) : null;
}

/**
 * O cartão. O link do nome cobre o cartão inteiro (uma única área de clique, um único foco).
 * noCarrinho = quantos desse já estão no carrinho; null = lista sem o "+".
 */
export function criarCartao(c, largura = 1, { noCarrinho = null } = {}) {
  const largo = largura > 1;
  const de = c.precoDe && c.precoDe > c.preco + 0.004 ? h('s', { class: 'de num' }, brl(c.precoDe)) : null;
  const img = c.img
    ? h('img', { src: c.img, alt: '', width: 112, height: 112, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' })
    : icone('etiqueta', 'sem-foto');
  const historia = largo && c.serie?.length && c.janela - c.serie[0][0] >= 2 ? miniGrafico(c) : null;
  const n = c.nutri;
  return h('article', { class: `cartao${largo ? ' largo' : ''}${c.disponivel ? '' : ' indisponivel'}`, 'data-id': c.id },
    h('div', { class: 'foto' }, img, pilulaDesconto(c), selo(c, false), h('span', { class: 'onde', title: nomeMercado(c.mercado) }, h('i', { class: 'ponto', 'data-mercado': c.mercado }), nomeCurto(c.mercado)),
      noCarrinho != null && c.disponivel ? botaoMais(c, noCarrinho) : null),
    h('div', { class: 'info' },
      largo ? selo(c, true) : null,
      h('h3', { class: 'nome' }, h('a', { class: 'abre', href: `?p=${c.id}`, 'data-fonte': c.fonte, 'data-item': c.item }, c.nome)),
      h('div', { class: 'precos' }, precoEl(c.preco), de, c.disponivel ? null : h('span', { class: 'de' }, 'sem estoque')),
      // o preço por quilo (ou litro): é por ele que se compara carne, granel e embalagens de tamanhos diferentes
      n ? h('div', { class: 'por-un nutri num', title: contaNutri(n) }, precoNutri(n)) : c.unit ? h('div', { class: 'por-un num' }, unidade(c.unit)) : null,
      largo ? porque(c) : null,
      historia,
      // no largo, a frase já conta a comparação entre mercados: o pé só fica com o que ela não disse
      h('div', { class: 'pe' }, n ? h('span', { class: 'conta num', title: contaNutri(n) }, detalheNutri(n))
        : largo && !VEREDITO_VISIVEL.has(c.grupo) && !c.reduflacao && !c.atacado ? null : dica(c))),
  );
}
