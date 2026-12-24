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

/**
 * Pedido JSON dentro de uma visita. Token recusado (403): abre outra visita e tenta mais uma vez.
 * @param {{base:string, entrada:string, caminho:string, corpo:(token:string)=>any}} o entrada: página que abre a visita
 */
export async function perguntar({ base, entrada, caminho, corpo }) {
  for (let nova = false; ; nova = true) {
    let v = visitas.get(base);
    if (nova || !v || Date.now() - v.em > VISITA) {
      await abrirPagina(base, entrada);
      v = visitas.get(base);
      if (!v) throw new Error('o site não abriu a visita (sem token)');
    }
    try {
      return await postJson(base + caminho, corpo(v.token), {
        headers: { Referer: base + entrada, Cookie: v.cookies.join('; '), 'X-CSRFToken': v.token, 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch (e) {
      visitas.delete(base);
      if (e.status !== 403 || nova) throw e;
    }
  }
}

// ---------- texto do HTML ----------

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const semHtml = (s) => String(s ?? '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, dec, hex, nome) =>
    (dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTIDADES[nome.toLowerCase()] ?? m))
  .replace(/\s+/g, ' ').trim();

/** O setor do endereço mais específico que estiver na tabela "seção/subseção" -> setor (null = não entra na Lupa). */
export function setorDoCaminho(caminho, tabela) {
  for (let c = caminho; c; c = c.slice(0, Math.max(c.lastIndexOf('/'), 0))) if (c in tabela) return tabela[c];
  return null;
}

// ---------- coleta em tarefas ----------

/** Tarefas do dia. `categorias`: [{ caminho, nome }] do catálogo todo. */
export function planejarVitrine(fonte, categorias) {
  const primeira = !fonte.primeira_coleta;
  const vez = diaNum(hojeSP()) % RODIZIO;
  const lista = categorias.filter((_, i) => primeira || i % RODIZIO === vez)
    .map((c) => ({ chave: `lista:${c.caminho}`, tipo: 'lista', nome: c.nome, dados: { caminho: c.caminho } }));
  return primeira ? lista : [{ chave: 'precos', tipo: 'precos', nome: 'Preços de hoje', dados: null }, ...lista];
}

/** Junta o que se sabe do produto com o preço de agora. Sem preço, não há o que gravar. */
function juntar(produto, preco) {
  if (!preco) return null;
  const achado = Object.fromEntries(Object.entries(preco).filter(([, v]) => v !== null && v !== undefined));
  return { ean: null, marca: null, categoria: null, precoDe: null, selo: null, precoAtacado: null, qtdAtacado: null, ...produto, ...achado };
}

