// Lupa: o cartão de um produto na lista e as peças que a ficha reaproveita.

import { h, s, icone, brl, valor, pct, pctDesconto, plural, nomeMercado, ICONE_GRUPO } from './util.js';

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

// ---------- linha "anunciado x real" ----------

function descontos(c) {
  const partes = [];
  const anunciado = c.descAnunciado != null && c.descAnunciado > 0.004;
  const temReal = c.descReal != null && c.grupo !== 'conferindo';
  if (anunciado) {
    partes.push(h('span', { class: `desc${c.grupo === 'falsa' ? ' riscado' : ''}` }, 'anunciado ', h('b', null, pctDesconto(c.descAnunciado))));
  }
  if (temReal && (anunciado || Math.abs(c.descReal) >= 0.03)) {
    const tom = c.descReal >= 0.03 ? 'bom' : c.descReal <= -0.03 ? 'ruim' : null;
    const txt = Math.abs(c.descReal) < 0.005 ? '0%' : pctDesconto(c.descReal);
    partes.push(h('span', { class: 'desc', 'data-tom': tom }, anunciado ? 'real ' : 'contra o de costume ', h('b', null, txt)));
  }
  if (!partes.length && c.diasPreco > 1) partes.push(h('span', { class: 'desc' }, `neste preço há ${plural(c.diasPreco, 'dia', 'dias')}`));
  return partes;
}

// ---------- o mesmo produto nos outros mercados ----------

const DICA_CIDADE = 'Compara o mesmo código de barras nos mercados que a Lupa acompanha nesta cidade.';

/**
 * A frase da comparação entre mercados: um destaque curto e o resto da explicação.
 * c.cidade: 1 = ninguém vende mais barato, -1 = há mais barato; c.outro = o concorrente mais barato.
 * @returns {{ tom: 'bom'|'aviso'|null, destaque: string, resto: string } | null}
 */
export function fraseCidade(c, { longa = false } = {}) {
  const o = c.outro;
  if (!o) return null;
  const onde = nomeMercado(o.mercado);
  const dif = Math.abs(c.preco - o.preco);
  if (!c.disponivel) return { tom: null, destaque: 'Sem estoque aqui.', resto: ` No ${onde} tem, por ${brl(o.preco)}.` };
  if (c.cidade === 1) {
    if (dif < 0.005) return { tom: 'bom', destaque: 'Menor preço da cidade', resto: `, igual ao do ${onde}.` };
    return { tom: 'bom', destaque: 'Menor preço da cidade.', resto: longa ? ` No ${onde} o mesmo produto custa ${brl(o.preco)}, ${brl(dif)} a mais.` : ` No ${onde} custa ${brl(o.preco)}.` };
  }
  if (c.cidade === -1) {
    return { tom: 'aviso', destaque: `${brl(o.preco)} no ${onde}`, resto: longa ? `: o mesmo produto, ${brl(dif)} a menos (${pct(dif / c.preco)}).` : `: o mesmo produto, ${brl(dif)} a menos.` };
  }
  return null;
}

// Sem histórico, o motivo do veredito é só "acompanhando desde tal dia": aí a comparação entre mercados
// é o que o cartão tem de mais útil a dizer, e ocupa o lugar do motivo.
const cidadeNoMotivo = (c) => Boolean(c.outro) && (c.grupo === 'conferindo' || c.codigo === 'normal') && fraseCidade(c) != null;

function motivo(c) {
  const f = cidadeNoMotivo(c) ? fraseCidade(c) : null;
  if (!f) return h('p', { class: 'porque' }, c.resumo || '');
  return h('p', { class: 'porque', title: DICA_CIDADE }, h('b', { 'data-tom': f.tom }, f.destaque), f.resto);
}

// ---------- etiquetas do rodapé ----------

function etiquetas(c) {
  const out = [];
  if (c.reduflacao) out.push(h('span', { class: 'etq encolheu', title: 'A embalagem ficou menor' }, `encolheu ${pct(c.reduflacao.variacao)}`));
  if (c.outro && !cidadeNoMotivo(c)) {
    if (c.cidade === 1) out.push(h('span', { class: 'etq cidade', title: DICA_CIDADE }, 'menor da cidade'));
    else if (c.cidade === -1 || !c.disponivel) out.push(h('span', { class: 'etq perde', title: DICA_CIDADE }, `${brl(c.outro.preco)} no ${nomeMercado(c.outro.mercado)}`));
  }
  if (c.atacado) out.push(h('span', { class: 'etq', title: 'Preço por unidade levando a quantidade mínima' }, `${brl(c.atacado.preco)} levando ${c.atacado.qtd}`));
  if (c.selo) out.push(h('span', { class: 'etq' }, c.selo));
  return out.slice(0, 2);
}

/** O cartão. O link do nome cobre o cartão inteiro (uma única área de clique, um único foco). */
export function criarCartao(c) {
  const de = c.precoDe && c.precoDe > c.preco + 0.004 ? h('s', { class: 'de num' }, brl(c.precoDe)) : null;
  const foto = c.img
    ? h('img', { src: c.img, alt: '', width: 84, height: 84, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' })
    : icone('etiqueta', 'sem-foto');
  const un = unidade(c.unit);
  return h('article', { class: `cartao${c.disponivel ? '' : ' indisponivel'}`, 'data-id': c.id },
    h('div', { class: 'cartao-topo' }, mercadoEl(c.mercado), carimbo(c)),
    h('div', { class: 'foto' }, foto),
    h('h3', { class: 'nome' }, h('a', { class: 'abre', href: `?p=${c.id}`, 'data-fonte': c.fonte, 'data-item': c.item }, c.nome)),
    h('div', { class: 'precos' }, precoEl(c.preco), de, c.disponivel ? null : h('span', { class: 'de' }, 'sem estoque')),
    h('div', { class: 'descontos' }, descontos(c)),
    miniGrafico(c),
    motivo(c),
    h('div', { class: 'rodape' }, un ? h('span', { class: 'unit num' }, un) : null, h('span', { class: 'etqs' }, etiquetas(c))),
  );
}
