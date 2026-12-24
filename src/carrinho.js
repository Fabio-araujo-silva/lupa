// O carrinho do agente: dada a lista já entendida (itens com termos, marca e tamanho), escolhe o produto
// de cada item em cada mercado e monta o carrinho mais barato no modo pedido:
//   'um'       tudo num mercado só (o que cobre mais itens e, entre esses, sai mais barato)
//   'mercado'  tudo no mercado que a pessoa escolheu
//   'qualquer' cada item no mercado onde ele está mais barato
// Funções puras sobre o índice da busca: quem transforma em cartões é o app.js.
// Na farmácia quem escolhe os candidatos é src/carrinho-farmacia.js, que não deixa trocar dose nem remédio.

import { casarGrupo, ehDeBicho, temMarca } from './busca.js';
import { candidatosFarmacia, disputam, referencia } from './carrinho-farmacia.js';
import { faixaComum } from './gramatura.js';
import { alimentoDaLinha } from './nutrientes.js';
import { normalizar, setorDe, soComoIngrediente } from './texto.js';

export { soComoIngrediente };
export const MODOS = ['um', 'mercado', 'qualquer'];
const OLHAR = 14;      // quantos candidatos do topo da busca entram na escolha
const ALTERNATIVAS = 8; // similares oferecidos para troca

/** "1kg" -> { v: 1, u: 'kg' }; "500 g" -> 0,5 kg; "2 litros" -> 2 L; "12 unidades", "dúzia" -> 12 un. */
export function lerTamanho(texto) {
  const t = normalizar(texto || '').replace(',', '.');
  if (!t) return null;
  if (/\bduzia\b/.test(t)) return { v: 12 * (Number(t.match(/[\d.]+/)?.[0]) || 1), u: 'un' };
  const m = t.match(/([\d.]+)\s*(kg|quilos?|g|gramas?|l|litros?|ml|un|unidades?|rolos?|pacotes?)\b/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!(n > 0)) return null;
  const u = m[2];
  if (/^(kg|quilo)/.test(u)) return { v: n, u: 'kg' };
  if (/^g/.test(u)) return { v: n / 1000, u: 'kg' };
  if (u === 'ml') return { v: n / 1000, u: 'L' };
  if (/^l/.test(u)) return { v: n, u: 'L' };
  return { v: n, u: 'un' };
}

/** Tamanho da embalagem a partir do preço e do preço por unidade (o índice não guarda a gramatura). */
function tamanhoDe(l) {
  if (!(l.unit > 0) || !l.un) return null;
  return { v: l.preco / l.unit, u: l.un };
}

/** Quão longe uma embalagem está do tamanho pedido (0 = igual; 0,69 = metade ou o dobro). */
function distanciaTamanho(l, alvo) {
  const t = tamanhoDe(l);
  if (!alvo || !t || t.u !== alvo.u) return null;
  return Math.abs(Math.log(t.v / alvo.v));
}

const chaves = (indice) => (indice.porChave ??= new Map(indice.linhas.map((l) => [`${l.fonte}-${l.item}`, l])));
const vetoDe = (veto, item) => (veto instanceof Set ? veto : veto?.get(item.id) || null);

/**
 * Os candidatos de um item, já em ordem de preferência, separados por mercado.
 * O melhor de cada mercado é o primeiro da lista. `veto`: ids de itens que a IA disse que não servem.
 */
export function candidatos(indice, item, veto = null) {
  const fixa = item.fixo && chaves(indice).get(`${item.fixo.fonte}-${item.fixo.item}`);
  const porMercado = (indice.tipo === 'farmacia' ? candidatosFarmacia : fixa ? equivalentes : candidatosMercado)(indice, item, veto, fixa);
  // o produto que a pessoa escolheu vem primeiro no mercado dele, se ainda está à venda
  if (fixa?.disp) porMercado.set(fixa.mercado, [fixa, ...(porMercado.get(fixa.mercado) || []).filter((l) => l !== fixa)]);
  return porMercado;
}

/**
 * O que não pode mudar em cada item é decidido uma vez, antes de perguntar à IA e de montar. Só existe na farmácia.
 * @param anteriores a compra que está sendo repetida: a referência passa a ser o que a pessoa levou
 */
export function preparar(indice, itens, anteriores = [], veto = null) {
  if (indice.tipo !== 'farmacia') return itens;
  const antes = new Map(anteriores.map((a) => [a.id, a]));
  return itens.map((it) => ({ ...it, ref: referencia(indice, { ...it, antes: antes.get(it.id) }, vetoDe(veto, it)) }));
}

/** O mesmo item à procura de substitutos (os "parecidos"), com as mesmas travas; null se não há o que procurar. */
export function substituto(item) {
  // do que foi escolhido a dedo, tudo o que tem o mesmo primeiro nome: onde não há feijão preto, os outros feijões
  const termos = item.ref?.parecidos ?? (item.fixo && !item.parecidos?.length ? item.termos?.slice(-1) : item.parecidos);
  if (!termos?.length) return null;
  return { termos, evitar: item.evitar, tamanho: item.tamanho, ...(item.ref && { ref: { ...item.ref, termos: null } }) };
}

// não dizem o que o produto é
const ENFEITE = /^(?:d[aeo]s?|com|sem|em|para|por|tipo|pacote|caixa|garrafa|lata|pet|frasco|bandeja|tampa|peca|vacuo|resfriad[ao]|congelad[ao]|unidades?|longa|vida)$/;
// fazem dele outro produto
const MUDA = /^(?:zero|light|diet|integral|desnatado|semidesnatado|lactose|organic[ao]|descafeinado|infantil|kit|refil)$/;
const semEnfeite = (n) => [...new Set(n.split(' ').filter((w) => w.length > 1 && !/^\d/.test(w) && !ENFEITE.test(w)))];

/**
 * O que foi escolhido a dedo, nos outros mercados: o mesmo código de barras ou, sem ele, o nome mais parecido no mesmo
 * tamanho. De comida, só a mesma (quem escolheu feijão preto não quer fradinho); do resto, o mesmo tipo de produto.
 */
function equivalentes(indice, item, veto, fixa) {
  const ws = semEnfeite(fixa.n);
  const comecos = ws.slice(0, 2);
  const marca = new Set((fixa.m || '').split(' '));
  const tipo = comecos.filter((w, k) => !k || !marca.has(w)); // "papel higienico", "detergente"
  const muda = ws.filter((w) => MUDA.test(w));
  const comida = alimentoDaLinha(fixa);
  const setor = setorDe(fixa.c), bicho = ehDeBicho(fixa);
  const outroSetor = (l) => setor !== 'outros' && ![setor, 'outros'].includes(setorDe(l.c));
  const alvo = tamanhoDe(fixa);
  const porMercado = new Map();
  for (const l of indice.linhas) {
    if (!l.disp || l === fixa || veto?.has(l.item)) continue;
    const mesmo = Boolean(fixa.p) && l.p === fixa.p;
    if (!mesmo && !comecos.some((w) => l.n.includes(w))) continue;
    const nome = new Set(semEnfeite(l.n));
    const parte = ws.filter((w) => nome.has(w)).length / ws.length;
    if (!mesmo && (comida ? alimentoDaLinha(l) !== comida : outroSetor(l) || ehDeBicho(l) !== bicho || !(parte >= 0.6 || tipo.every((w) => nome.has(w))))) continue;
    const d = distanciaTamanho(l, alvo);
    const outro = muda.filter((w) => !nome.has(w)).length + [...nome].filter((w) => MUDA.test(w) && !ws.includes(w)).length;
    const nota = (mesmo ? 9 : 0) + parte + (temMarca(l, fixa.m) ? 0.3 : 0) - outro * 0.5 - (d == null ? 0.3 : d <= 0.35 ? 0 : d <= 0.8 ? 0.4 : 0.6);
    if (!porMercado.has(l.mercado)) porMercado.set(l.mercado, []);
    porMercado.get(l.mercado).push({ l, nota });
  }
  for (const [m, lista] of porMercado) {
    lista.sort((a, b) => b.nota - a.nota || (a.l.unit ?? Infinity) - (b.l.unit ?? Infinity) || a.l.preco - b.l.preco);
    porMercado.set(m, lista.slice(0, OLHAR).map((c) => c.l));
  }
  return porMercado;
}

function candidatosMercado(indice, item, veto) {
  const porChave = chaves(indice);
  const r = casarGrupo(indice, { marca: item.marca, termos: item.termos, evitar: item.evitar });
  const alvo = lerTamanho(item.tamanho);
  const termos = (item.termos || []).map(normalizar).filter(Boolean);
  const comeca = (l) => termos.some((t) => l.n.startsWith(`${t} `) || l.n === t);
  const porMercado = new Map();
  for (const x of r.itens) {
    const l = porChave.get(`${x.fonte}-${x.item}`);
    if (!l || !l.disp || veto?.has(l.item) || soComoIngrediente(l.n, termos)) continue;
    const lista = porMercado.get(l.mercado) || [];
    if (lista.length < OLHAR) lista.push({ l, faixa: x.faixa });
    porMercado.set(l.mercado, lista);
  }
  for (const [m, lista] of porMercado) {
    // só a melhor faixa conta (com marca pedida: a marca; sem: o tipo do produto)
    const melhor = Math.min(...lista.map((c) => c.faixa));
    const bons = lista.filter((c) => c.faixa === melhor);
    let ordenada;
    if (alvo) {
      // primeiro quem tem o tamanho pedido (até ~40% de diferença), depois o mais barato
      ordenada = bons.map((c) => ({ ...c, d: distanciaTamanho(c.l, alvo) }))
        .sort((a, b) => comeca(b.l) - comeca(a.l) || ((a.d ?? 1) > 0.35) - ((b.d ?? 1) > 0.35) || a.l.preco - b.l.preco);
    } else {
      // sem tamanho pedido: evita a embalagem gigante e a miniatura, ficando perto do tamanho mais comum
      const comum = faixaComum(bons.map((c) => tamanhoDe(c.l)));
      const normal = (c) => comum(tamanhoDe(c.l));
      ordenada = [...bons].sort((a, b) => comeca(b.l) - comeca(a.l) || normal(b) - normal(a) || a.l.preco - b.l.preco);
    }
    porMercado.set(m, ordenada.map((c) => c.l));
  }
  return porMercado;
}

const r2 = (v) => Math.round(v * 100) / 100;
const qtdDe = (item) => Math.max(1, Math.min(99, Math.round(Number(item.quantidade) || 1)));

/**
 * Monta o carrinho.
 * @param indice   índice da busca (busca.js)
 * @param itens    [{ id, titulo, quantidade, tamanho, marca, termos, evitar }]
 * @param o.modo   'um' | 'mercado' | 'qualquer'
 * @param o.mercado o mercado escolhido, no modo 'mercado'
 * @param o.mercados os mercados da praça, na ordem da tela
 * @param o.veto    por item do pedido (Map id -> Set de ids de itens), o que a IA julgou que não é o item;
 *                 um Set sozinho vale para todos. Fica de fora da escolha e da troca
 * @param o.vetoParecidos idem para os substitutos (julgados à parte: substituto vale, sabor e limpeza não)
 * @returns {{ modo, mercado, linhas, porMercado, total }} linhas com { escolha: {fonte,item,...}|null, alternativas: [...] }
 *   e, na farmácia, `confira`: o que o carrinho supôs (os casos estão em carrinho-farmacia.js), e `remedio`:
 *   a troca só oferece a mesma substância, dose e forma
 */
export function montarCarrinho(indice, itens, { modo = 'qualquer', mercado = null, mercados = [], veto = null, vetoParecidos = veto } = {}) {
  if (!itens.every((it) => it.ref)) itens = preparar(indice, itens, [], veto);
  const cands = itens.map((it) => candidatos(indice, it, vetoDe(veto, it)));

  // quanto sairia cada mercado sozinho
  const porMercado = mercados.map((m) => {
    let total = 0, cobertos = 0;
    itens.forEach((it, k) => {
      const l = cands[k].get(m)?.[0];
      if (l) { total += l.preco * qtdDe(it); cobertos++; }
    });
    return { mercado: m, total: r2(total), cobertos, faltam: itens.length - cobertos };
  });

  let escolhido = null;
  if (modo === 'mercado' && mercados.includes(mercado)) escolhido = mercado;
  else if (modo === 'um') {
    const melhor = [...porMercado].sort((a, b) => b.cobertos - a.cobertos || a.total - b.total)[0];
    escolhido = melhor?.cobertos ? melhor.mercado : null;
  } else modo = 'qualquer';

  const linhas = itens.map((it, k) => {
    const c = cands[k];
    let escolha = null;
    if (escolhido) escolha = c.get(escolhido)?.[0] || null;
    else {
      // escolhido na ficha: fica ele, mesmo que outro mercado tenha um parecido mais barato
      escolha = (it.fixo && [...c.values()].map((x) => x[0]).find((l) => l && l.fonte === it.fixo.fonte && l.item === it.fixo.item)) || null;
      if (!escolha) {
        const primeiros = [...c.values()].map((lista) => lista[0]).filter(Boolean);
        for (const l of indice.tipo === 'farmacia' ? disputam(it, primeiros) : primeiros) if (!escolha || l.preco < escolha.preco) escolha = l;
      }
    }
    // similares para troca: os outros candidatos do item e depois os substitutos que a IA sugeriu ("parecidos")
    const doMercado = (mapa) => (escolhido ? (mapa.get(escolhido) || []) : [...mapa.values()].flat().sort((a, b) => a.preco - b.preco));
    const pool = doMercado(c).filter((l) => l !== escolha).slice(0, ALTERNATIVAS);
    const vistos = new Set([escolha, ...pool]);
    // substituto fica no setor do item (carne troca por carne, nunca por produto de limpeza)
    const setores = new Set([...c.values()].flat().map((l) => setorDe(l.c, indice.tipo)));
    const outro = substituto(it);
    const subst = outro
      ? doMercado(candidatos(indice, outro, vetoDe(vetoParecidos, it)))
        .filter((l) => !vistos.has(l) && (!setores.size || setores.has(setorDe(l.c, indice.tipo)))).slice(0, ALTERNATIVAS)
      : [];
    const alternativas = [...pool.map((l) => ({ l, tipo: 'mesmo' })), ...subst.map((l) => ({ l, tipo: 'parecido' }))];
    const qtd = qtdDe(it);
    return {
      id: it.id, titulo: it.titulo, emoji: it.emoji || null, qtd, tamanho: it.tamanho || null,
      escolha: escolha ? { fonte: escolha.fonte, item: escolha.item } : null,
      alternativas: alternativas.map(({ l, tipo }) => ({ fonte: l.fonte, item: l.item, tipo })),
      subtotal: escolha ? r2(escolha.preco * qtd) : 0,
      ...(it.ref && { confira: escolha ? it.ref.confira : null, remedio: it.ref.estrito }),
    };
  });
  return {
    modo, mercado: escolhido, linhas, porMercado,
    total: r2(linhas.reduce((s, l) => s + l.subtotal, 0)),
  };
}

/**
 * Repetir uma compra: parte do que a pessoa levou da outra vez e aponta o que mudou.
 * @param anteriores [{ id, fonte, item, preco, nome, qtd }] o que ela levou (preço da época)
 * @returns o carrinho (com o produto de antes onde ele ainda existe) e `mudancas` para o chat
 */
export function repetirCarrinho(indice, itens, anteriores, opcoes = {}) {
  if (!itens.every((it) => it.ref)) itens = preparar(indice, itens, anteriores, opcoes.veto);
  const base = montarCarrinho(indice, itens, opcoes);
  const porChave = chaves(indice);
  const antes = new Map(anteriores.map((a) => [a.id, a]));
  const mudancas = [];
  base.linhas = base.linhas.map((linha) => {
    const a = antes.get(linha.id);
    if (!a) return linha;
    const qtd = Math.max(1, Math.min(99, Math.round(Number(a.qtd) || linha.qtd)));
    const agora = porChave.get(`${a.fonte}-${a.item}`);
    const melhor = linha.escolha && porChave.get(`${linha.escolha.fonte}-${linha.escolha.item}`);
    const pode = agora && agora.disp && (!base.mercado || agora.mercado === base.mercado);
    if (!pode) {
      mudancas.push({ id: linha.id, tipo: 'sumiu', antes: { nome: a.nome, preco: a.preco }, sugestao: linha.escolha });
      return { ...linha, qtd, subtotal: melhor ? r2(melhor.preco * qtd) : 0 };
    }
    // o mesmo produto de antes continua sendo a escolha; a troca mais barata vira pergunta
    const escolha = { fonte: agora.fonte, item: agora.item };
    const alternativas = [linha.escolha && { ...linha.escolha, tipo: 'mesmo' }, ...linha.alternativas]
      .filter((x) => x && !(x.fonte === agora.fonte && x.item === agora.item));
    if (agora.preco > a.preco * 1.03) mudancas.push({ id: linha.id, tipo: 'subiu', antes: { nome: a.nome, preco: a.preco }, agora: agora.preco });
    else if (agora.preco < a.preco * 0.97) mudancas.push({ id: linha.id, tipo: 'caiu', antes: { nome: a.nome, preco: a.preco }, agora: agora.preco });
    if (melhor && melhor !== agora && melhor.preco <= agora.preco * 0.95) {
      mudancas.push({ id: linha.id, tipo: 'mais-barato', antes: { nome: a.nome, preco: agora.preco }, sugestao: linha.escolha, economia: r2((agora.preco - melhor.preco) * qtd) });
    } else if (agora.oferta) mudancas.push({ id: linha.id, tipo: 'oferta', agora: agora.preco });
    return { ...linha, qtd, escolha, alternativas, subtotal: r2(agora.preco * qtd) };
  });
  // itens que estavam na compra de antes e já não estão na lista entram como sumidos só se a lista os trouxe
  base.total = r2(base.linhas.reduce((s, l) => s + l.subtotal, 0));
  // o que mais economiza primeiro
  const peso = { 'mais-barato': 0, sumiu: 1, subiu: 2, oferta: 3, caiu: 4 };
  mudancas.sort((x, y) => peso[x.tipo] - peso[y.tipo] || (y.economia || 0) - (x.economia || 0));
  return { ...base, mudancas };
}

/** Confere e limpa a compra anterior que a tela guardou (localStorage). */
export function limparAnteriores(v) {
  return (Array.isArray(v) ? v : []).slice(0, 40).map((a) => ({
    id: String(a?.id ?? '').slice(0, 40), fonte: Number(a?.fonte), item: Number(a?.item),
    preco: Number(a?.preco) || 0, nome: String(a?.nome ?? '').slice(0, 120), qtd: Number(a?.qtd) || 1,
  })).filter((a) => a.id && Number.isInteger(a.fonte) && Number.isInteger(a.item));
}

/** Confere e limpa a lista que chega da tela (o corpo do POST não é confiável). */
export function limparItens(itens) {
  const corta = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const lista = (v, n) => (Array.isArray(v) ? v : []).map((x) => corta(x, 60)).filter(Boolean).slice(0, n);
  return (Array.isArray(itens) ? itens : []).slice(0, 40).map((it, k) => ({
    id: corta(it?.id, 40) || `i${k}`,
    titulo: corta(it?.titulo, 60),
    quantidade: Math.max(1, Math.min(99, Math.round(Number(it?.quantidade) || 1))),
    tamanho: it?.tamanho ? corta(it.tamanho, 30) : null,
    marca: it?.marca ? corta(it.marca, 40) : null,
    termos: lista(it?.termos, 6),
    evitar: lista(it?.evitar, 16), // os da IA e mais os que vieram das respostas
    parecidos: lista(it?.parecidos, 5),
    emoji: it?.emoji ? corta(it.emoji, 8) : null,
    fixo: Number(it?.fixo?.fonte) > 0 && Number(it?.fixo?.item) > 0 ? { fonte: Number(it.fixo.fonte), item: Number(it.fixo.item) } : null,
  })).filter((it) => it.titulo && (it.termos.length || it.marca));
}
