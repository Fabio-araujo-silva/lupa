// Americanas (VTEX). É loja on-line: o preço é o do site, para entrega, o mesmo no Brasil todo (não o
// da loja física). O CEP só decide o que entrega na cidade. É marketplace: só entra o que a própria
// Americanas vende (vendedor "1"); o resto é de lojista parceiro (ração a R$ 254 numa busca de arroz).
// Do catálogo, só os departamentos de mercado; nos que misturam (bebê, beleza, saúde) só as
// subcategorias de supermercado.

import { comoImpresso } from '../codigo.js';
import { getJson } from '../http.js';
import { executarCatalogo, mapearProduto, regiaoDoCep } from './vtex.js';

export const info = { slug: 'americanas', nome: 'Americanas', base: 'https://www.americanas.com.br' };

const BASE = info.base;
const VENDEDOR = '1'; // AMERICANAS SA

// departamento -> null (inteiro) ou as subcategorias que são de supermercado (nomes como no site)
const DEPARTAMENTOS = {
  'alimentos-e-bebidas': null,
  limpeza: null,
  'beleza-e-perfumaria': ['Banho e higiene pessoal', 'Corpo', 'Remoção de pelos e cuidados'],
  cabelos: ['Shampoo e condicionador', 'Tratamentos capilares', 'Finalizadores de cabelo', 'Coloração e tintura'],
  'bebes-e-higiene-infantil': ['Fraldas e acessórios', 'Higiene infantil', 'Cuidados com o bebê e pós banho'],
  'saude-e-bem-estar': ['Cuidado e higiene bucal', 'Proteção e higiene íntima'],
};

// O setor da Lupa sai do primeiro nível da categoria ("Alimentos e bebidas" viraria tudo "bebidas"):
// troca o departamento da Americanas pelo nome que os outros mercados usam.
function departamentoLupa(dep, sub) {
  if (dep === 'Alimentos e bebidas') {
    if (/^bebidas/i.test(sub)) return 'Bebidas';
    if (/frios|congelados|frescos/i.test(sub)) return 'Frios e congelados';
    if (/^hortifruti/i.test(sub)) return 'Hortifruti';
    if (/^padaria/i.test(sub)) return 'Padaria e matinais';
    return 'Mercearia';
  }
  if (dep === 'Limpeza') return 'Limpeza';
  return 'Higiene e beleza';
}

const NOME_DEP = {
  'Alimentos e bebidas': 'alimentos-e-bebidas', Limpeza: 'limpeza', 'Beleza e perfumaria': 'beleza-e-perfumaria',
  Cabelos: 'cabelos', 'Bebês e higiene infantil': 'bebes-e-higiene-infantil', 'Saúde e bem estar': 'saude-e-bem-estar',
};

/** É produto de mercado? (a busca ao vivo varre o catálogo todo, com celular e sofá) */
function deMercado(dep, sub) {
  const slug = NOME_DEP[dep];
  if (!slug) return false;
  const subs = DEPARTAMENTOS[slug];
  return !subs || subs.includes(sub);
}

export function mapear(p) {
  const r = mapearProduto(p, { base: BASE, vendedor: (s) => String(s.sellerId) === VENDEDOR });
  if (!r) return null;
  const [dep, ...resto] = r.categoria.split(' > ');
  if (!deMercado(dep, resto[0] || '')) return null;
  const nova = departamentoLupa(dep, resto[0] || '');
  r.categoria = [nova, ...(nova === 'Higiene e beleza' ? [dep] : []), ...resto].join(' > ');
  return r;
}

/** Região do CEP (o que entrega na cidade). */
export async function regiao(cep) {
  return (await regiaoDoCep(BASE, cep))?.regionId ?? null;
}

const params = (fonte) => ({ ...(fonte.params?.regionId ? { regionId: fonte.params.regionId } : {}), hideUnavailableItems: 'true' });

/** Tarefas da coleta do dia: os departamentos de mercado, inteiros ou por subcategoria. */
export async function planejar() {
  const arvore = await getJson(`${BASE}/api/catalog_system/pub/category/tree/2`);
  const slug = (url) => String(url || '').replace(/\/+$/, '').split('/').pop();
  const tarefas = [];
  for (const d of Array.isArray(arvore) ? arvore : []) {
    const dep = slug(d.url);
    if (!(dep in DEPARTAMENTOS)) continue;
    const subs = DEPARTAMENTOS[dep];
    if (!subs) {
      tarefas.push({ chave: `dep:${dep}`, tipo: 'departamento', nome: d.name, dados: { slug: dep } });
      continue;
    }
    for (const c of d.children || []) {
      if (!subs.includes(c.name)) continue;
      tarefas.push({ chave: `sub:${dep}/${slug(c.url)}`, tipo: 'subcategoria', nome: d.name, dados: { caminho: `category-1/${dep}/category-2/${slug(c.url)}` } });
    }
  }
  return tarefas;
}

export const executar = (fonte, tarefa, cursor, o) =>
  executarCatalogo({ base: BASE, params: params(fonte), mapear }, tarefa, cursor, o);

// A busca nova responde só um redirecionamento para muitos termos ("shampoo", "chocolate" levam à página
// da categoria, sem produto); a antiga, do catálogo, sempre traz os produtos.
async function procurar(params) {
  const d = await getJson(`${BASE}/api/catalog_system/pub/products/search`, { params });
  return (Array.isArray(d) ? d : []).map(mapear).filter((r) => r && r.disponivel);
}

export const buscarAoVivo = (fonte, termo) => procurar({ ft: termo, _from: 0, _to: 49 });

/** O produto de um código de barras, se a loja o vende. */
export const buscarPorCodigo = (fonte, codigo) => procurar({ fq: `alternateIds_Ean:${comoImpresso(codigo)}` });
