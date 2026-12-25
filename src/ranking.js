// A lista de um critério de nutriente: cada produto com o preço do quilo de PROTEÍNA (ou de fibra, de carboidrato…),
// do mais barato ao mais caro. Aqui não há busca por nome nem IA: quem diz o que é comida é a tabela
// (src/alimentos.js), e só entra o que está à venda hoje.

import { ALIMENTOS, ehComida } from './alimentos.js';
import { corrigir, daLoja, temMarca } from './busca.js';
import { COMO_VEM, naPrateleira, palavrasDaComida, semMoldura } from './criterio.js';
import { MERCADOS } from './mercados/index.js';
import { ehFonte, NUTRIENTES, precoDoNutriente } from './nutrientes.js';
import { brl, contemFrase, contemPrefixo, distancia, normalizar } from './texto.js';

const MAX_POR_GRUPO = 96;
const POUCAS = 4; // com menos comidas diferentes que isto ("whey", "feijão"), a lista é uma só

/** Todos os produtos do índice que têm o nutriente, em ordem. Feita uma vez: o índice é refeito quando os preços mudam. */
function tabela(indice, nutriente) {
  indice.nutrientes ??= new Map();
  let xs = indice.nutrientes.get(nutriente);
  if (!xs) {
    xs = [];
    for (const l of indice.linhas) {
      const v = l.disp ? precoDoNutriente(l, nutriente, indice.tipo) : null;
      if (v) xs.push({ l, v });
    }
    xs.sort((a, b) => a.v.valor - b.v.valor);
    indice.nutrientes.set(nutriente, xs);
  }
  return xs;
}

// ---------- de quais comidas ----------

// o que sobra de bicho nas prateleiras de grão e massa; a soja "sabor carne" não tem carne
const DE_BICHO = /\b(?:ovos?|leite(?! de soja)|queijo|mel|manteiga|whey|bacon|calabresa|feijoada)\b/;
const DE_PLANTA = /\b(?:vegan[oa]?|vegetal|soja|ervilha|arroz)\b/;
const PODE_TER_LACTOSE = new Set(['leite', 'suplemento', 'embutido']);
/** O rótulo anuncia que não tem: "zero açúcar", "sem adição de sal". */
const anunciaSem = (n, w) => new RegExp(`\\b(?:sem|zero|livre de) (?:adicao de )?${w}`).test(n) || (w === 'acucar' && /\bdiet\b|\bzero\b(?! (?:lac|gord))/.test(n));

const temPalavra = (texto, w) => (w.length > 3 ? contemPrefixo(texto, w) : contemFrase(texto, w)); // "pé" não é "peito"

const CORTE = /^(?:file|filezinho|posta|peca|pedaco|bife)$/;
// em "leite de vaca" e "macarrão com ovos" pede-se leite e macarrão, e não o que há nas prateleiras de carne e de ovo
const NOMES = new Set(ALIMENTOS.map((a) => palavrasDaComida(a.nome)[0]).filter((w) => !CORTE.test(w)));
const soPrateleira = (c) => Boolean(c.prateleira?.some((p) => p.classes)) && !palavrasDaComida(c.resto).some((w) => NOMES.has(w));

/**
 * O produto é o que o termo diz? As palavras podem estar no nome dele ou no da comida (a "Mussarela Fatiada" é queijo),
 * e a primeira que é nome de comida tem de ser a da comida: o empanado sabor queijo não é queijo, nem a barra ao leite, leite.
 */
function ehOTermo(l, a, termo) {
  if (!termo.every((w) => temPalavra(l.n, w) || temPalavra(a.busca, w))) return false;
  const nome = termo.find((w) => !CORTE.test(w) && !COMO_VEM.test(w) && ehComida(w));
  return !nome || temPalavra(a.busca, nome);
}

/**
 * A palavra do pedido como o catálogo a escreve ("feijaum" -> "feijao"). null = ele não a conhece: "comprar" não é a
 * marca Copra escrita errado, nem "comer", Cober.
 */
function certa(indice, w) {
  // "mina" é o singular de "minas"
  if (w.length < 3 || w === 'prote' || indice.vocab.has(w) || indice.vocab.has(`${w}s`) || ehComida(w)) return w;
  const c = corrigir(indice, w);
  return c !== w && (ehComida(c) || (indice.marcas.has(c) && distancia(c, w, 1) <= 1)) ? c : null;
}

const nosDoisGeneros = (w) => w.replace(COMO_VEM, '$1');

/** Os grupos que a IA devolve, no formato das condições de lerComidas. */
export const comidasDaIA = (grupos) => grupos.map((g) => ({
  rotulo: g.titulo, marca: normalizar(g.marca || ''), termos: g.termos.map(palavrasDaComida).filter((t) => t.length), evitar: g.evitar.map(normalizar).filter(Boolean),
}));

function filtroDe(indice, comidas) {
  const dentro = comidas.filter((c) => c.classes || c.palavras || c.termos)
    .map((c) => (c.classes ? c : { marca: c.marca, evitar: c.evitar ?? [], termos: (c.termos ?? [c.palavras]).map((t) => t.map((w) => nosDoisGeneros(certa(indice, w) ?? w))) }));
  const fora = new Set(comidas.flatMap((c) => c.fora ?? []));
  const tira = comidas.flatMap((c) => c.tira ?? []).map((t) => t.map((w) => certa(indice, w))).filter((t) => t.every(Boolean));
  const exige = comidas.flatMap((c) => c.exige ?? []);
  const [vegano, magra, carbo, lactose, limpa] = ['vegano', 'magra', 'carbo', 'lactose', 'limpa'].map((k) => comidas.some((c) => c[k]));

  return ({ l, v: { a } }) => {
    if (fora.has(a.classe)) return false;
    if (vegano && (DE_BICHO.test(l.n) || (a.classe === 'suplemento' && !DE_PLANTA.test(l.n)))) return false;
    if (magra && !(a.kcal > 0 && (a.proteina * 4) / a.kcal >= 0.5)) return false;
    if (carbo && !(a.kcal > 0 && (a.carboidrato * 4) / a.kcal <= 0.15)) return false; // o feijão é metade carboidrato
    if (lactose && PODE_TER_LACTOSE.has(a.classe) && !/\blactose\b|\bzero lac\b/.test(l.n) && !DE_PLANTA.test(l.n)) return false;
    if (limpa && (a.com < 0.9 || /\bcom (?:osso|pele|casca)\b/.test(l.n))) return false;
    if (!exige.every((w) => anunciaSem(l.n, w))) return false;
    if (tira.some((t) => t.every((w) => temPalavra(l.n, w) || temPalavra(a.busca, w)))) return false;
    if (!dentro.length) return true;
    return dentro.some((c) => {
      if (c.classes) return naPrateleira(c, a) && (c.com ?? []).every((w) => temPalavra(l.n, w) || temPalavra(a.busca, w));
      if (c.marca && !temMarca(l, c.marca)) return false;
      if (c.evitar.some((e) => contemFrase(l.n, e))) return false;
      return !c.termos.length || c.termos.some((t) => ehOTermo(l, a, t));
    });
  };
}

// ---------- a lista ----------

/** Separa o mais barato de cada comida dos outros tamanhos e marcas dela. */
function umDeCada(xs) {
  const vistos = new Set();
  const melhores = [], outros = [];
  for (const x of xs) {
    if (vistos.has(x.v.a.grupo)) outros.push(x);
    else { vistos.add(x.v.a.grupo); melhores.push(x); }
  }
  return [melhores, outros];
}

/**
 * @param indice     da busca (src/busca.js)
 * @param o.nutriente 'proteina' | 'fibra' | 'carboidrato' | 'kcal'
 * @param o.comidas  condições de lerComidas ou comidasDaIA; vazio = qualquer comida
 * @param o.mercado  só dessa loja (ou dessas)
 * @param o.ate      só o que custa até isto
 * @param o.promocao só o que a loja anuncia em oferta
 * @returns {Array<{ titulo: string, total: number, itens: Array<{ l: object, v: object }> }>} vazio = nada com esse nutriente
 */
export function rankear(indice, { nutriente, comidas = [], mercado = null, ate = null, promocao = false }) {
  if (indice.tipo === 'farmacia' && nutriente !== 'proteina') return []; // lá a tabela só conhece os suplementos de proteína
  const passa = filtroDe(indice, comidas), naLoja = daLoja(mercado);
  const vistos = new Set();
  let lista = tabela(indice, nutriente).filter((x) => {
    // o mesmo produto em três lojas aparece uma vez, na mais barata
    if (!naLoja(x.l) || vistos.has(x.l.p) || (ate && x.l.preco > ate) || (promocao && !x.l.anuncia) || !passa(x)) return false;
    vistos.add(x.l.p);
    return true;
  });
  // proteína quase toda comida tem, e a pessoa pode querer a do macarrão; já o iogurte não entra numa lista de fibra
  if (nutriente !== 'proteina') lista = lista.filter((x) => ehFonte(x.v.a, nutriente));
  if (!lista.length) return [];

  const titulo = tituloDe(indice, { nutriente, comidas, mercado, ate, promocao });
  const grupo = (t, xs, max = MAX_POR_GRUPO) => ({ titulo: t, total: xs.length, itens: xs.slice(0, max) });

  const [melhores, outros] = umDeCada(lista.filter((x) => ehFonte(x.v.a, nutriente)));
  if (melhores.length < POUCAS) return [grupo(titulo, lista)];
  const [dePassagem] = umDeCada(lista.filter((x) => !ehFonte(x.v.a, nutriente)));
  return [
    grupo(titulo, melhores),
    grupo('Outras marcas e tamanhos', outros),
    grupo('Têm proteína, mas são mais carboidrato, gordura ou colágeno', dePassagem),
  ].filter((g) => g.itens.length);
}

/**
 * A condição só com as palavras que servem; null = nenhuma serve. As outras vão para `sobra`.
 * @param serve (palavra) => boolean
 */
function enxugar(c, serve, sobra) {
  if (!c.palavras) return c; // prateleira, "sem carne", grupo da IA: não há palavra solta
  const texto = semMoldura(c.texto.split(' ').filter((w) => {
    const [s] = palavrasDaComida(w);
    if (!s || serve(s)) return true;
    sobra.push(w);
    return false;
  }).join(' '));
  const palavras = palavrasDaComida(texto);
  return palavras.length ? { ...c, texto, palavras } : null;
}

/** "Peixe em lata": o que está na prateleira de peixe e diz "lata". O "congelado" do peixe é o "congelada" da tilápia. */
function daPrateleira(indice, c, sobra) {
  const com = [];
  for (const w of palavrasDaComida(c.resto)) {
    const x = certa(indice, w);
    if (x) com.push(x.length > 5 ? x.replace(/[ao]$/, '') : x);
    else sobra.push(w);
  }
  return c.prateleira.map((p) => (p.classes ? { ...p, com, rotulo: null, texto: c.texto } : p));
}

/**
 * A lista de um pedido como a pessoa escreveu, que pode trazer o que não é comida ("pra levar na viagem"), um preço em
 * que nada cabe ou uma promoção que não há. Em vez de lista vazia, vem a que dá, e o que ficou de fora.
 * @param pedido de lerCriterio
 * @returns {{ grupos: Array, sobra: string[], semTeto: boolean, semOferta: boolean }} `sobra` = palavras que ficaram de
 *   fora da conta; `semTeto` = nada custa até o que ela disse, e a lista é a de qualquer preço; `semOferta` = nada
 *   disso está em oferta, e a lista é a de sempre
 */
export function pesquisar(indice, { comidas = [], ate = null, promocao = false, ...pedido }) {
  const conhece = (w) => certa(indice, w) !== null;
  const nomeia = (w) => { const c = certa(indice, w); return c !== null && (ehComida(c) || indice.marcas.has(c)); };
  const enxuta = (serve) => (c, sobra) => enxugar(c, serve, sobra) ?? [];
  // da leitura mais fiel à mais frouxa: "carne de segunda", que nenhum nome diz, acaba na prateleira de carne
  const leituras = [enxuta(conhece), enxuta(nomeia)];
  if (comidas.some(soPrateleira)) {
    leituras.unshift((c, sobra) => (soPrateleira(c) ? daPrateleira(indice, c, sobra) : enxuta(conhece)(c, sobra)));
    leituras.splice(2, 0, (c, sobra) => {
      if (!soPrateleira(c)) return enxuta(nomeia)(c, sobra);
      sobra.push(c.resto);
      return c.prateleira;
    });
  }
  const limites = [ate, null].flatMap((teto) => [promocao, false].map((oferta) => ({ ate: teto, promocao: oferta })))
    .filter((x, i, xs) => xs.findIndex((y) => y.ate === x.ate && y.promocao === x.promocao) === i);
  let faltou = null;
  for (const ler of leituras) {
    const sobra = [], quais = comidas.flatMap((c) => ler(c, sobra));
    faltou ??= sobra;
    for (const limite of limites) {
      const grupos = rankear(indice, { ...pedido, ...limite, comidas: quais });
      if (grupos.length) return { grupos, sobra, semTeto: limite.ate !== ate, semOferta: limite.promocao !== promocao };
    }
  }
  return { grupos: [], sobra: faltou, semTeto: false, semOferta: false };
}

/** O índice não tem acento; para mostrar, cada palavra volta a ser escrita como nos produtos. */
const escrever = (indice, t) => t.split(' ').map((w) => certa(indice, w) ?? w).map((w) => indice.escrita?.palavras.get(w) || w).join(' ');

/** "Proteína vegetal mais barata da cidade", "Proteína em oferta mais barata: peito de frango, até R$ 10 · Tenda". */
function tituloDe(indice, { nutriente, comidas, mercado, ate, promocao }) {
  const { nome, artigo } = NUTRIENTES[nutriente];
  const rotulos = (adjetivo) => [...new Set(comidas.filter((c) => Boolean(c.adjetivo) === adjetivo).map((c) => c.rotulo ?? escrever(indice, c.texto)))];
  const quais = rotulos(false).join(', ');
  return [
    [nome.replace(/^./, (c) => c.toUpperCase()), ...rotulos(true), ...(promocao ? ['em oferta'] : []), `mais barat${artigo}`].join(' '),
    quais ? `: ${quais}` : mercado ? '' : ' da cidade',
    ate ? `, até ${redondo(ate)}` : '',
    mercado ? ` · ${emLista([mercado].flat().map((m) => MERCADOS[m].nome))}` : '',
  ].join('');
}

/** "Tenda, Atacadão e Savegnago". */
export const emLista = (xs) => new Intl.ListFormat('pt-BR').format(xs);

/** "R$ 10", e "R$ 9,90". */
export const redondo = (v) => brl(v).replace(',00', '');

const casas = (v, n) => Math.round(v * 10 ** n) / 10 ** n;

/** O que o cartão mostra. A conta usa o preço do cartão, que pode ser mais novo que o do índice. */
export function nutriDoCartao(preco, nutriente, v) {
  const valor = (preco / v.gramas) * 1000;
  return {
    nutriente, nome: NUTRIENTES[nutriente].nome,
    valor: casas(valor, 2), un: nutriente === 'kcal' ? '1.000 kcal' : 'kg',
    porGrama: nutriente === 'kcal' ? null : casas(valor / 1000, 4),
    gramas: casas(v.gramas, v.gramas < 10 ? 1 : 0), teor: casas(v.teor, 1), base: v.un,
    comida: v.a.nome,
  };
}
