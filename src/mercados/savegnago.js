// Savegnago (VTEX). Cada loja física é um "vendedor" com preço próprio; a busca aceita a
// loja pelo regionId, então dá para ler o preço de qualquer loja sem login.

import { getJson } from '../http.js';
import { planejarCatalogo, executarCatalogo, mapearProduto, paginarBusca, regiaoDoCep, regiaoDoVendedor, peloCodigo } from './vtex.js';

export const info = { slug: 'savegnago', nome: 'Savegnago', base: 'https://www.savegnago.com.br' };

const BASE = info.base;
// Vendedor central que atende qualquer CEP com sortimento reduzido: não é uma loja da cidade.
const VENDEDOR_GENERICO = 'savegnagocampinas64';
// CEPs públicos (o de São Carlos é o do campus da USP). A lista de retirada devolve as lojas a até ~100 km do CEP; estes CEPs cobrem a rede toda.
const CEPS_ANCORA = ['13566590', '14010000', '13010000', '14400000', '14780000'];

const mapear = (p) => mapearProduto(p, { base: BASE });

export async function listarLojas() {
  const vistas = new Map();
  for (const cep of CEPS_ANCORA) {
    let d;
    try {
      d = await getJson(`${BASE}/api/checkout/pub/pickup-points`, {
        params: { postalCode: cep, countryCode: 'BRA', page: 1, pageSize: 100 },
      });
    } catch { continue; }
    for (const it of d.items || []) {
      const p = it.pickupPoint || it;
      const ref = String(p.id || '').split('_')[0];
      if (!ref || vistas.has(ref)) continue;
      const a = p.address || {};
      const num = ref.match(/(\d+)$/)?.[1];
      const geo = a.geoCoordinates || [];
      vistas.set(ref, {
        ref,
        nome: `Loja ${num ? +num : ''}${a.neighborhood ? ' · ' + a.neighborhood : ''}`.trim(),
        cidade: a.city || '',
        uf: a.state || 'SP',
        endereco: [a.street, a.number].filter(Boolean).join(', '),
        cep: String(a.postalCode || '').replace(/\D/g, ''),
        lng: geo[0] ?? null,
        lat: geo[1] ?? null,
      });
    }
  }
  return [...vistas.values()];
}

/** Loja que entrega no CEP (a mesma que o site escolhe quando você digita o CEP). */
export async function lojaDoCep(cep) {
  const r = await regiaoDoCep(BASE, cep);
  const v = r?.vendedores.find((v) => v.id !== VENDEDOR_GENERICO);
  return v ? v.id : null;
}

const params = (fonte) => ({ regionId: regiaoDoVendedor(fonte.ref) });

/** Tarefas da coleta do dia (ver src/coleta.js). */
export const planejar = () => planejarCatalogo(BASE);

export const executar = (fonte, tarefa, cursor, o) =>
  executarCatalogo({ base: BASE, params: params(fonte), mapear }, tarefa, cursor, o);

export async function buscarAoVivo(fonte, termo) {
  const out = [];
  for await (const pg of paginarBusca(BASE, '', { ...params(fonte), query: termo }, { maxPaginas: 1 })) {
    out.push(...pg.produtos.map(mapear).filter(Boolean));
  }
  return out;
}

/** O produto de um código de barras, se a loja o vende. */
export const buscarPorCodigo = (fonte, codigo) => buscarAoVivo(fonte, peloCodigo(codigo));
