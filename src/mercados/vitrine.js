// O que a Farmácia Rosário e as Farmácias Nissei têm em comum: a lista de produtos é uma página HTML sem
// preço, e o preço vem depois, num pedido JSON à parte, para centenas de produtos de uma vez.
//
// Por isso a coleta do dia não relê o catálogo inteiro:
//   precos  o preço de tudo o que a Lupa já conhece (poucos pedidos, todo dia);
//   lista   as páginas do catálogo, em rodízio: um sétimo das categorias por dia (todas na primeira
//           coleta). É o que acha produto novo.

import { getPagina, postJson } from '../http.js';
import { diaNum, hojeSP } from '../tempo.js';

const RODIZIO = 7;            // dias para dar a volta no catálogo
const VISITA = 15 * 60_000;   // de quanto em quanto tempo abre uma visita nova (cookie e token)
const LOTE = 120;             // produtos gravados por vez

// ---------- a visita: a página dá um cookie e um token, o pedido de preço devolve os dois ----------

const visitas = new Map(); // site -> { cookies, token, em }

/** Lê uma página do site; a visita que ela abre serve para os pedidos de preço seguintes. */
export async function abrirPagina(base, caminho, params) {
  const { texto, cookies } = await getPagina(base + caminho, { params, timeout: 45_000 });
  const token = cookies.find((c) => c.startsWith('csrftoken='))?.slice('csrftoken='.length);
  if (token) visitas.set(base, { cookies, token, em: Date.now() });
  return texto;
}

