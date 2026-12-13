// O que Savegnago e Atacadão têm em comum: os dois rodam na VTEX e expõem a mesma busca
// pública (Intelligent Search), que devolve produto, preço cobrado, preço "de" e código de barras.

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
 * Converte um produto da VTEX no registro que o coletor grava.
 * @param {object} p produto como vem da busca
 * @param {{base:string, seloDeColecao?:RegExp}} o
 */
export function mapearProduto(p, o) {
  const item = p.items?.[0];
  if (!item) return null;
  const vend = item.sellers?.find((s) => s.sellerDefault) ?? item.sellers?.[0];
  const of = vend?.commertialOffer;
  const preco = of?.Price;
  if (!(preco > 0)) return null; // sem preço na região = não vendido nesta loja
  const lista = of.ListPrice;
  const precoDe = lista > preco * 1.005 ? lista : null;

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
    link: p.link ? o.base + p.link : null,
    imagem: img ? img.split('?')[0] : null,
    preco,
    precoDe,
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

/** Subcategorias de um departamento (para dividir quando passa de 5.000 produtos). */
export async function subcategorias(base, slugDepartamento, params) {
  const d = await getJson(`${base}/api/io/_v/api/intelligent-search/facets/category-1/${slugDepartamento}`, {
    params: { locale: 'pt-BR', ...params },
  });
  const f = (d.facets || []).find((f) => (f.values || []).some((v) => v.key === 'category-2'));
  return (f?.values || []).filter((v) => v.key === 'category-2').map((v) => ({ slug: v.value, total: v.quantity }));
}

/**
 * Coleta o catálogo inteiro de uma loja VTEX, departamento por departamento.
 * Chama aoLote(registros) a cada página e aoProgresso({feito,total,etapa}).
 */
export async function coletarCatalogo({ base, params, mapear, aoLote, aoProgresso }) {
  const deps = await departamentos(base);
  let paginasFeitas = 0;
  let paginasTotal = deps.length; // estimativa inicial: 1 página por departamento
  let falhas = 0;
  const conhecidas = new Map(); // caminho -> páginas

  const percorrer = async (caminho, etapa) => {
    for await (const pg of paginarBusca(base, caminho, params)) {
      if (!conhecidas.has(caminho)) {
        conhecidas.set(caminho, pg.paginas);
        paginasTotal += Math.max(0, pg.paginas - 1);
      }
      const regs = pg.produtos.map(mapear).filter(Boolean);
      if (regs.length) aoLote(regs);
      paginasFeitas++;
      aoProgresso?.({ feito: paginasFeitas, total: Math.max(paginasTotal, paginasFeitas), etapa });
    }
  };

  for (const dep of deps) {
    try {
      // primeira página diz o tamanho; se passar do limite de 5.000, divide por subcategoria
      const primeira = await getJson(`${base}/api/io/_v/api/intelligent-search/product_search/category-1/${dep.slug}`, {
        params: { page: 1, count: 1, locale: 'pt-BR', ...params },
      });
      const total = primeira.recordsFiltered ?? 0;
      if (total === 0) { paginasTotal = Math.max(paginasTotal - 1, paginasFeitas); continue; }
      if (total > POR_PAGINA * MAX_PAGINAS) {
        const subs = await subcategorias(base, dep.slug, params);
        paginasTotal += subs.length - 1;
        for (const s of subs) await percorrer(`category-1/${dep.slug}/category-2/${s.slug}`, dep.nome);
      } else {
        await percorrer(`category-1/${dep.slug}`, dep.nome);
      }
    } catch (e) {
      falhas++;
      aoProgresso?.({ feito: paginasFeitas, total: paginasTotal, etapa: dep.nome, erro: e.message });
    }
  }
  return { departamentos: deps.length, paginas: paginasFeitas, falhas };
}

export const normCategoria = (c) => normalizar(c).replace(/ , /g, ' ');
