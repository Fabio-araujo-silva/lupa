// Farmácias Nissei. O preço que o site mostra é o da loja virtual (para entrega).

import { getPagina } from '../http.js';
import { NOME_SETOR } from '../texto.js';
import { abrirPagina, executarVitrine, lerMapa, perguntar, planejarVitrine, semHtml, setorDoCaminho } from './vitrine.js';

export const info = { slug: 'nissei', nome: 'Farmácia Nissei', base: 'https://www.farmaciasnissei.com.br' };

const BASE = info.base;
const ENTRADA = '/categorias/medicamentos/calmante';
const CODIGOS_POR_DIA = 200; // páginas de produto abertas por dia atrás do código de barras (o site recusa quem pede demais)

// Seção (e subseção) do site -> setor da Lupa; null = não entra (o site também vende chocolate e batom)
const SETORES = {
  medicamentos: 'medicamentos', 'medicamentos/vitaminas-e-minerais': 'vitaminas',
  'medicamentos/vitaminas-e-minerais/emagrecedores': 'medicamentos', // o site pôs ali 640 remédios controlados
  saude: 'saude', 'saude/nutricao-adulto': 'vitaminas', 'saude/cuidado-adulto': 'pessoal',
  beleza: 'pele', 'beleza/cuidado-com-cabelo': 'cabelos', 'beleza/depilacao': 'pessoal',
  'beleza/eletroportateis': null, 'beleza/maquiagem': null, 'beleza/perfume': null,
  dermocosmeticos: 'pele', 'dermocosmeticos/cabelo': 'cabelos', 'dermocosmeticos/nutricosmeticos': 'vitaminas',
  'higiene-pessoal': 'pessoal',
  infantil: 'bebe',
  'mercearia/nutricao-saudavel/nutricao-esportiva': 'vitaminas', 'mercearia/nutricao-saudavel/proteicos': 'vitaminas',
};

const numero = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

/** O nome da categoria como o próprio menu da página escreve. */
function nomeNoMenu(html, caminho) {
  const i = html.indexOf(`href="/categorias/${caminho}"`);
  return i < 0 ? null : semHtml(html.slice(html.indexOf('>', i) + 1, html.indexOf('</a>', i))) || null;
}

/** Uma página de categoria: os produtos (cada um aparece várias vezes no HTML) e qual é a última página. */
export function lerPagina(html, caminho) {
  const setor = setorDoCaminho(caminho, SETORES);
  const categoria = [NOME_SETOR[setor ?? 'outros'], nomeNoMenu(html, caminho)].filter(Boolean).join(' > ');
  const produtos = new Map();
  for (const bloco of html.split('data-produto_id="').slice(1)) {
    const id = bloco.match(/^(\d+)"/)?.[1];
    if (!id || produtos.has(id)) continue;
    const nome = semHtml(bloco.match(/data-target="nome_produto"[^>]*>([\s\S]*?)<\/span>/)?.[1]);
    const link = bloco.match(/href="(\/[^"]+)"/)?.[1];
    if (!nome || !link) continue;
    const imagem = bloco.match(/<img[^>]*class="imagem-produto[^>]*?src="(https:[^"]+)"/)?.[1];
    produtos.set(id, { idExterno: id, nome, link: BASE + link, imagem: imagem ? new URL(imagem).href : null, categoria });
  }
  // o botão "próxima" existe até na última página (e dali em diante o site repete a última): quem diz onde
  // acaba são os números e o botão "fim"
  const ultima = Math.max(1, ...[...html.matchAll(/(?:data-pagina="|id="next-total-[a-z]+"[^>]*[?&]pagina=)(\d+)/g)].map((m) => Number(m[1])));
  return { produtos: [...produtos.values()], ultima };
}

/**
 * O código de barras, que o site só mostra na página do produto.
 * @returns {string|null|undefined} null = a página não o traz; undefined = não é a página dele (manutenção, bloqueio)
 */
export function lerCodigo(html, id) {
  const ficha = html.match(/"@type":\s*"Product"[\s\S]*?"offers"/)?.[0] ?? '';
  if (ficha.match(/"sku":\s*"(\d+)"/)?.[1] !== String(id)) return undefined;
  return ficha.match(/"gtin":\s*"(?:0(?=\d{13}"))?(\d{8,14})"/)?.[1] ?? null;
}

/** Um preço do site -> o que a Lupa guarda. O do clube e o de convênio (PBM) não entram: não valem para qualquer um. */
export function lerPreco(p) {
  const a = p?.publico;
  const cheio = numero(a?.valor_ini);
  if (!cheio) return null;
  const disponivel = Boolean(a.is_disponivel);
  const base = { preco: cheio, precoDe: null, anunciada: false, disponivel, selo: null, precoAtacado: null, qtdAtacado: null };
  const minimo = Number(a.qtd_ini_desc) || 1;
  const leve = Number(a.qtd_fim_desc) || minimo;
  if (leve > 1) { // "leve 3 por X cada", "leve 4 pague 3": quem leva um paga o preço cheio
    // no "leve 4, pague 3" a referência às vezes é a de outro produto da campanha: vale a conta
    const cada = leve > minimo ? Math.round((cheio * minimo * 100) / leve) / 100 : numero(a.referencia);
    if (!cada || cada >= cheio) return base;
    return { ...base, precoAtacado: cada, qtdAtacado: leve, selo: leve > minimo ? `Leve ${leve}, pague ${minimo}` : `Leve ${leve}` };
  }
  const preco = numero(a.valor_fim) ?? cheio;
  return preco < cheio / 1.005 ? { ...base, preco, precoDe: cheio, anunciada: true } : base;
}

const site = {
  porPedido: 180,
  async precos(ids) {
    const d = await perguntar({
      base: BASE, entrada: ENTRADA, caminho: '/pegar/preco',
      corpo: (token) => new URLSearchParams([['csrfmiddlewaretoken', token], ...ids.map((id) => ['produtos_ids[]', id])]),
    });
    return new Map(Object.entries(d.precos || {}).map(([id, p]) => [id, lerPreco(p)]));
  },
  async lerLista(caminho, cursor) {
    const pagina = cursor?.pagina ?? 1;
    const { produtos, ultima } = lerPagina(await abrirPagina(BASE, `/categorias/${caminho}`, { pagina }), caminho);
    return { produtos, cursor: produtos.length && pagina < ultima ? { pagina: pagina + 1 } : null };
  },
};

/**
 * As pontas da árvore de categorias: juntas, elas trazem 99% do catálogo (medido em 24/12/2026), e as de cima
 * param na 17ª página. Subcategoria sozinha não conta: aí quem tem a lista toda é a de cima.
 */
export function pontas(caminhos) {
  const filhos = (c) => caminhos.filter((x) => x.startsWith(`${c}/`) && x.split('/').length === c.split('/').length + 1);
  const saida = [];
  for (const c of caminhos) {
    const nivel = c.split('/').length;
    if (nivel === 2 && filhos(c).length < 2) saida.push(c);
    if (nivel === 3 && filhos(c.slice(0, c.lastIndexOf('/'))).length > 1) saida.push(c);
  }
  return saida;
}

export async function planejar(fonte, tentadas) {
  const caminhos = await lerMapa(BASE, /\/categorias\/([a-z0-9/-]+?)\/?<\/loc>/g, tentadas);
  const ordem = Object.keys(NOME_SETOR);
  const categorias = pontas(caminhos).map((caminho) => ({ caminho, setor: setorDoCaminho(caminho, SETORES) })).filter((c) => c.setor)
    .sort((a, b) => ordem.indexOf(a.setor) - ordem.indexOf(b.setor) || (a.caminho < b.caminho ? -1 : 1))
    .map((c) => ({ caminho: c.caminho, nome: NOME_SETOR[c.setor] }));
  if (!categorias.length) throw new Error('o mapa de categorias da Nissei veio vazio');
  const tarefas = planejarVitrine(fonte, categorias, tentadas);
  // no primeiro dia o catálogo ainda está chegando: os códigos ficam para o seguinte
  return fonte.primeira_coleta ? [...tarefas, { chave: 'codigos', tipo: 'codigos', nome: 'Códigos de barras', dados: null }] : tarefas;
}

/** Abre a página de um produto atrás do código de barras. `falhou`: não deu para ver, vale tentar outro dia. */
export async function codigoNaPagina({ idExterno, link }, timeout = 20_000) {
  try {
    const codigo = lerCodigo((await getPagina(link, { tentativas: 1, timeout })).texto, idExterno);
    return { codigo: codigo ?? null, falhou: codigo === undefined };
  } catch (e) {
    return { codigo: null, falhou: e.status !== 404 };
  }
}

/** Abre a página de alguns produtos por dia atrás do código de barras. Se o site falhar seguido, fica para amanhã. */
async function lerCodigos(cursor, { prazo, semCodigo, guardarCodigo }) {
  const fila = cursor?.fila ?? await semCodigo(CODIGOS_POR_DIA);
  let paginas = 0, falhas = 0;
  while (fila.length) {
    const item = fila.shift();
    const { codigo, falhou } = await codigoNaPagina(item);
    await guardarCodigo(item.id, codigo, falhou);
    paginas++;
    falhas = falhou ? falhas + 1 : 0;
    if (falhas === 3) break;
    if (fila.length && Date.now() >= prazo) return { cursor: { fila }, paginas, erros: 0 };
  }
  return { cursor: null, paginas, erros: 0 };
}

export const executar = (fonte, tarefa, cursor, o) => (tarefa.tipo === 'codigos' ? lerCodigos(cursor, o) : executarVitrine(site, tarefa, cursor, o));

// a busca do site é vedada a robôs (robots.txt); o catálogo guardado já cobre o que ela acharia
export const buscarAoVivo = async () => [];
