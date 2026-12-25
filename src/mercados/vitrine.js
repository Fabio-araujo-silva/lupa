// O que a Farmácia Rosário e as Farmácias Nissei têm em comum: a lista de produtos é uma página HTML sem
// preço, e o preço vem depois, num pedido JSON à parte, para centenas de produtos de uma vez.
//
// Por isso a coleta do dia não relê o catálogo inteiro:
//   precos  o preço de tudo o que a Lupa já conhece (poucos pedidos, todo dia);
//   lista   as páginas do catálogo, em rodízio: um sétimo das categorias por dia, a começar pelas que estão
//           há mais tempo sem leitura (todas na primeira coleta). É o que acha produto novo.

import { getPagina, postJson } from '../http.js';
import { diaNum, hojeSP } from '../tempo.js';

const RODIZIO = 7;            // dias para dar a volta no catálogo
const PARADA = 9;             // dias sem coleta até reler o catálogo inteiro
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

/**
 * Os caminhos das categorias, pelo mapa que o site publica. Se ele não abrir, valem os que a Lupa já leu: os preços
 * do dia não dependem do mapa, e um pedido recusado não pode custar o dia todo.
 * @param {RegExp} endereco como o mapa escreve uma categoria (o grupo 1 é o caminho)
 * @param {Map<string, string>} tentadas chave da tarefa -> quando foi a última vez dela
 */
export async function lerMapa(base, endereco, tentadas = new Map()) {
  try {
    const mapa = await abrirPagina(base, '/sitemaps/categorias.xml');
    return [...new Set([...mapa.matchAll(endereco)].map((m) => m[1]))];
  } catch (e) {
    const lidas = [...tentadas.keys()].filter((c) => c.startsWith('lista:')).map((c) => c.slice('lista:'.length));
    if (!lidas.length) throw e;
    return lidas;
  }
}

/**
 * Tarefas do dia.
 * @param {Array<{caminho:string, nome:string}>} categorias o catálogo todo
 * @param {Map<string, string>} tentadas chave da tarefa -> quando foi a última vez dela (ver src/coleta.js)
 */
export function planejarVitrine(fonte, categorias, tentadas = new Map()) {
  // loja que passou dias sem coleta: o que se conhecia dela já não serve, e um sétimo por dia deixaria preço velho na tela
  const parada = fonte.ultima_coleta && diaNum(hojeSP()) - diaNum(fonte.ultima_coleta) > PARADA;
  const primeira = !fonte.primeira_coleta || parada;
  const lista = categorias.map((c) => ({ chave: `lista:${c.caminho}`, tipo: 'lista', nome: c.nome, dados: { caminho: c.caminho } }));
  if (primeira) return lista;
  const vez = (t) => tentadas.get(t.chave) ?? ''; // a que nunca teve vez (o site caiu ou recusou antes dela) é a primeira
  const daVez = lista.toSorted((a, b) => (vez(a) < vez(b) ? -1 : vez(a) > vez(b) ? 1 : 0)).slice(0, Math.ceil(lista.length / RODIZIO));
  return [{ chave: 'precos', tipo: 'precos', nome: 'Preços de hoje', dados: null }, ...daVez];
}

/** Junta o que se sabe do produto com o preço de agora. Sem preço, não há o que gravar. */
function juntar(produto, preco) {
  if (!preco) return null;
  const achado = Object.fromEntries(Object.entries(preco).filter(([, v]) => v !== null && v !== undefined));
  return { ean: null, marca: null, categoria: null, precoDe: null, selo: null, precoAtacado: null, qtdAtacado: null, ...produto, ...achado };
}

const emLotes = async (regs, aoLote) => {
  for (let i = 0; i < regs.length; i += LOTE) await aoLote(regs.slice(i, i + LOTE));
};

/** Lê e grava uma página do catálogo. null = é a mesma de antes: há site que repete a última para sempre. */
async function lerPagina(site, caminho, onde, aoLote) {
  const { produtos, cursor } = await site.lerLista(caminho, onde);
  const cara = produtos.length ? `${produtos[0].idExterno}:${produtos.at(-1).idExterno}:${produtos.length}` : null;
  if (cara && cara === onde?.cara) return null;
  for (let i = 0; i < produtos.length; i += site.porPedido) {
    const parte = produtos.slice(i, i + site.porPedido);
    const precos = await site.precos(parte.map((p) => p.idExterno));
    await emLotes(parte.map((p) => juntar(p, precos.get(p.idExterno))).filter((r) => r?.disponivel), aoLote);
  }
  return { cursor: cursor && { ...cursor, cara } };
}

/**
 * Faz uma tarefa (ou o que der dela até o prazo), como nos outros mercados.
 * @param {object} site
 * @param {(ids:string[]) => Promise<Map<string, object>>} site.precos preço (e o que mais vier junto) por produto
 * @param {number} site.porPedido quantos preços pedir de uma vez
 * @param {(caminho:string, cursor:object|null) => Promise<{produtos:object[], cursor:object|null}>} site.lerLista uma página do catálogo
 */
export async function executarVitrine(site, tarefa, cursor, { prazo, aoLote, conhecidos }) {
  let paginas = 0;
  /** O site falhou: o que já foi lido está salvo, e a próxima tentativa segue dali. Sem nada lido, é erro da tarefa. */
  const parar = (e, onde) => {
    if (!paginas) throw e;
    return { cursor: onde, paginas, erros: 0 };
  };
  if (tarefa.tipo === 'precos') {
    let depois = cursor?.depois ?? 0;
    for (;;) {
      const itens = await conhecidos(depois, site.porPedido);
      if (!itens.length) return { cursor: null, paginas, erros: 0 };
      const precos = await site.precos(itens.map((i) => i.idExterno));
      const regs = [];
      for (const { id, disponivel, ...produto } of itens) {
        const r = juntar(produto, precos.get(produto.idExterno));
        // o que acabou é anotado uma vez; se continuar em falta, para de ser acompanhado sozinho
        if (r && (r.disponivel || disponivel)) regs.push(r);
      }
      await emLotes(regs, aoLote);
      paginas++;
      depois = itens[itens.length - 1].id;
      if (Date.now() >= prazo) return { cursor: { depois }, paginas, erros: 0 };
    }
  }

  let onde = cursor;
  for (;;) {
    const { produtos, cursor: proximo } = await site.lerLista(tarefa.dados.caminho, onde);
    // site que repete a última página para sempre: a mesma página duas vezes seguidas é o fim
    const cara = produtos.length ? `${produtos[0].idExterno}:${produtos.at(-1).idExterno}:${produtos.length}` : null;
    if (cara && cara === onde?.cara) return { cursor: null, paginas, erros: 0 };
    for (let i = 0; i < produtos.length; i += site.porPedido) {
      const parte = produtos.slice(i, i + site.porPedido);
      const precos = await site.precos(parte.map((p) => p.idExterno));
      await emLotes(parte.map((p) => juntar(p, precos.get(p.idExterno))).filter((r) => r?.disponivel), aoLote);
    }
    paginas++;
    if (!proximo) return { cursor: null, paginas, erros: 0 };
    onde = { ...proximo, cara };
    if (Date.now() >= prazo) return { cursor: onde, paginas, erros: 0 };
  }
}
