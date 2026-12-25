// Atacadão (VTEX). A loja é escolhida pelo CEP; o catálogo é nacional, então pedimos só o que
// está disponível na região. Ele quase não usa "de/por": a oferta aparece como coleção
// promocional ("Boa do dia" etc.), e o preço de atacado por quantidade não vem nesta API.

import { planejarCatalogo, executarCatalogo, mapearProduto, paginarBusca, regiaoDoCep, peloCodigo } from './vtex.js';

export const info = { slug: 'atacadao', nome: 'Atacadão', base: 'https://www.atacadao.com.br' };

const BASE = info.base;
// Coleções que são campanha de preço. As temáticas ("Fim de Ano", "Páscoa"...) ficam de fora:
// continuam no cadastro muito depois de a data passar.
const SELO_OFERTA = /^(boa do dia|comparou compensou)$|oferta|promo[cç][aã]o|sald[aã]o|black friday|queima/i;
const mapear = (p) => mapearProduto(p, { base: BASE, seloDeColecao: SELO_OFERTA, seloEhOferta: true });

/** Loja que atende o CEP. Devolve null se o Atacadão não vende online para a cidade. */
export async function lojaDoCep(cep) {
  const r = await regiaoDoCep(BASE, cep);
  const v = r?.vendedores[0];
  return v ? { ref: v.id, nome: v.nome || 'Atacadão', regionId: r.regionId } : null;
}

const params = (fonte) => ({ regionId: fonte.params?.regionId, hideUnavailableItems: 'true' });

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
