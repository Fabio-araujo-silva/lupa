// O que Savegnago e Atacadão têm em comum: os dois rodam na VTEX e expõem a mesma busca
// pública (Intelligent Search), que devolve produto, preço cobrado, preço "de" e código de barras.

import { comoEscrevem } from '../codigo.js';
import { getJson } from '../http.js';
import { normalizar } from '../texto.js';

const POR_PAGINA = 100;
const MAX_PAGINAS = 50; // limite da própria VTEX: 50 páginas por consulta

export const regiaoDoVendedor = (seller) => Buffer.from(`SW#${seller}`).toString('base64');

export async function regiaoDoCep(base, cep) {
  const d = await getJson(`${base}/api/checkout/pub/regions`, { params: { country: 'BRA', postalCode: cep } });
  const r = Array.isArray(d) ? d[0] : null;
  return r ? { regionId: r.id, vendedores: (r.sellers || []).map((s) => ({ id: s.id, nome: s.name })) } : null;
}

export async function departamentos(base) {
  const d = await getJson(`${base}/api/catalog_system/pub/category/tree/1`);
  return (Array.isArray(d) ? d : []).map((c) => ({
    id: c.id,
    nome: c.name,
    slug: String(c.url || '').replace(/\/+$/, '').split('/').pop(),
  })).filter((c) => c.slug);
}

function limparSelo(nome) {
  const s = String(nome || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const m = s.match(/leve\s*(\d+)/i);
  return m ? `Leve ${m[1]} (preço por quantidade)` : null;
}

/**
 * Vendido por peso (queijo em peça, carne em bandeja, fruta): a busca traz o preço do QUILO, e cada unidade leva
 * `unitMultiplier` quilos. Conferido em 24/12/2026 na simulação do carrinho do Savegnago: a muçarela de "R$ 39,90"
 * sai por R$ 159,60 (peça de 4 kg) e a linguiça de "R$ 21,95", por R$ 10,97 (500 g).
 */
const pesoDaUnidade = (item) => (item.measurementUnit === 'kg' && item.unitMultiplier > 0 ? item.unitMultiplier : null);
/** O carrinho corta os centavos que sobram, sem arredondar. */
const daUnidade = (preco, peso) => (peso ? Math.floor(preco * peso * 100 + 1e-6) / 100 : preco);

/**
 * Converte um produto da VTEX no registro que o coletor grava.
 * @param {object} p produto como vem da busca
 * @param {{base:string, seloDeColecao?:RegExp, vendedor?:(s:object)=>boolean}} o vendedor: só aceita a oferta de quem passar (marketplace)
 */
export function mapearProduto(p, o) {
  const item = p.items?.[0];
  if (!item) return null;
  const vend = o.vendedor ? item.sellers?.find(o.vendedor) : item.sellers?.find((s) => s.sellerDefault) ?? item.sellers?.[0];
  const of = vend?.commertialOffer;
  if (!(of?.Price > 0)) return null; // sem preço na região = não vendido nesta loja
  const peso = pesoDaUnidade(item);
  const preco = daUnidade(of.Price, peso);
  const lista = daUnidade(of.ListPrice, peso);
  // sem preço de lista, a loja manda 9999876
  const precoDe = lista > preco * 1.005 && of.ListPrice < 999_999 ? lista : null;

  let selo = null;
  for (const t of of.teasers || []) selo ??= limparSelo(t.name);
  if (!selo && o.seloDeColecao) {
    const c = (p.productClusters || []).find((c) => o.seloDeColecao.test(c.name));
    if (c) selo = c.name.trim();
  }

  const caminho = (p.categories?.[0] || '').split('/').map((x) => x.trim()).filter(Boolean);
  const ean = /^\d{8,14}$/.test(item.ean || '') ? item.ean : null;
  const img = item.images?.[0]?.imageUrl || null;

  return {
    idExterno: String(p.productId),
    ean,
    nome: p.productName,
    marca: p.brand || null,
    categoria: caminho.join(' > '),
    link: p.link ? (/^https?:\/\//.test(p.link) ? p.link : o.base + p.link) : null, // a busca antiga já manda o endereço completo
    imagem: img ? img.split('?')[0] : null,
    preco,
    precoDe,
    peso, // kg por unidade, só no que é vendido por peso
    anunciada: precoDe != null || Boolean(selo && o.seloEhOferta),
    selo,
    precoAtacado: null,
    qtdAtacado: null,
    disponivel: (of.AvailableQuantity ?? 0) > 0,
  };
}

/**
 * Percorre uma consulta da busca página a página.
 * @param {string} base
 * @param {string} caminho ex.: 'category-1/mercearia' (vazio = catálogo todo)
 * @param {object} params regionId, query, hideUnavailableItems...
 * @param {{maxPaginas?:number, aoPaginar?:(info:{pagina:number,paginas:number,total:number})=>void}} o
 */
export async function* paginarBusca(base, caminho, params, o = {}) {
  const url = `${base}/api/io/_v/api/intelligent-search/product_search${caminho ? '/' + caminho : ''}`;
  const limite = Math.min(o.maxPaginas ?? MAX_PAGINAS, MAX_PAGINAS);
  for (let pagina = 1; pagina <= limite; pagina++) {
    const d = await getJson(url, { params: { page: pagina, count: POR_PAGINA, locale: 'pt-BR', ...params } });
    const produtos = d.products || [];
    const total = d.recordsFiltered ?? 0;
    const paginas = Math.min(Math.ceil(total / POR_PAGINA), MAX_PAGINAS);
    o.aoPaginar?.({ pagina, paginas, total });
    yield { produtos, total, pagina, paginas };
    if (produtos.length < POR_PAGINA || pagina >= paginas) break;
  }
}

/** O que escrever na busca da VTEX para ela trazer só o produto deste código de barras. */
export const peloCodigo = (codigo) => `sku.ean:${comoEscrevem(codigo).join(';')}`;

/** Subcategorias de um departamento (para dividir quando passa de 5.000 produtos). */
export async function subcategorias(base, slugDepartamento, params) {
  const d = await getJson(`${base}/api/io/_v/api/intelligent-search/facets/category-1/${slugDepartamento}`, {
    params: { locale: 'pt-BR', ...params },
  });
  const f = (d.facets || []).find((f) => (f.values || []).some((v) => v.key === 'category-2'));
  return (f?.values || []).filter((v) => v.key === 'category-2').map((v) => ({ slug: v.value, total: v.quantity }));
}

// ---------- coleta em tarefas ----------
//
// A coleta do dia é dividida em tarefas que cabem numa chamada de função (src/coleta.js):
// uma por departamento (ou por um caminho qualquer da busca, com limite de páginas em `dados.paginas`). Cada tarefa lê página por página e, se o prazo da chamada acaba no meio,
// devolve onde parou (cursor) para a próxima chamada continuar dali.

/** Tarefas do dia: uma por departamento do site. */
export async function planejarCatalogo(base) {
  return (await departamentos(base)).map((d) => ({ chave: `dep:${d.slug}`, tipo: 'departamento', nome: d.nome, dados: { slug: d.slug } }));
}

/**
 * Faz uma tarefa (ou o que der dela até o prazo).
 * @returns {Promise<{cursor:object|null, novas?:object[], paginas:number, erros:number}>} cursor null = terminou
 */
export async function executarCatalogo({ base, params, mapear }, tarefa, cursor, { prazo, aoLote }) {
  let caminho = cursor?.caminho;
  if (!caminho) {
    const { slug } = tarefa.dados;
    if (tarefa.tipo === 'departamento') {
      // a primeira página diz o tamanho; acima do limite de 5.000 da VTEX, divide por subcategoria
      const primeira = await getJson(`${base}/api/io/_v/api/intelligent-search/product_search/category-1/${slug}`, {
        params: { page: 1, count: 1, locale: 'pt-BR', ...params },
      });
      const total = primeira.recordsFiltered ?? 0;
      if (total === 0) return { cursor: null, paginas: 1, erros: 0 };
      if (total > POR_PAGINA * MAX_PAGINAS) {
        const subs = await subcategorias(base, slug, params);
        return {
          cursor: null, paginas: 2, erros: 0,
          novas: subs.map((s) => ({ chave: `sub:${slug}/${s.slug}`, tipo: 'subcategoria', nome: tarefa.nome, dados: { caminho: `category-1/${slug}/category-2/${s.slug}` } })),
        };
      }
      caminho = `category-1/${slug}`;
    } else {
      caminho = tarefa.dados.caminho;
    }
  }

  const url = `${base}/api/io/_v/api/intelligent-search/product_search/${caminho}`;
  const limite = Math.min(tarefa.dados.paginas ?? MAX_PAGINAS, MAX_PAGINAS);
  let pagina = cursor?.pagina ?? 1;
  let lidas = 0;
  while (pagina <= limite) {
    const d = await getJson(url, { params: { page: pagina, count: POR_PAGINA, locale: 'pt-BR', ...params } });
    const produtos = d.products || [];
    const paginas = Math.min(Math.ceil((d.recordsFiltered ?? 0) / POR_PAGINA), limite);
    const regs = produtos.map(mapear).filter(Boolean);
    if (regs.length) await aoLote(regs);
    lidas++;
    if (produtos.length < POR_PAGINA || pagina >= paginas) return { cursor: null, paginas: lidas, erros: 0 };
    pagina++;
    if (Date.now() >= prazo) return { cursor: { caminho, pagina }, paginas: lidas, erros: 0 };
  }
  return { cursor: null, paginas: lidas, erros: 0 };
}

export const normCategoria = (c) => normalizar(c).replace(/ , /g, ' ');
