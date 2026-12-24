// Farmácia Rosário, rede da cidade. O site junta tudo numa página só por categoria (a página 5 traz as
// cinco primeiras) e responde preço, código de barras, marca e categoria de até 400 produtos por pedido.

import { NOME_SETOR, normalizar } from '../texto.js';
import { abrirPagina, executarVitrine, perguntar, planejarVitrine, semHtml, setorDoCaminho } from './vitrine.js';

export const info = { slug: 'rosario', nome: 'Farmácia Rosário', base: 'https://www.farmaciarosario.com.br' };

const BASE = info.base;
const ENTRADA = '/categorias/medicamentos';
const POR_PAGINA = 40;
const MAIOR_LISTA = 700; // produtos numa categoria de 2º nível que ainda dá para ler de uma vez (a maior tem 560)

// Seção (e subseção) do site -> setor da Lupa. O que não está aqui (chinelo, celular, manipulados) não entra.
const SETORES = {
  medicamentos: 'medicamentos', 'medicamentos/vitaminas': 'vitaminas',
  'cuidados-pessoais': 'saude', 'cuidados-pessoais/alimentos-saudaveis': 'vitaminas', 'cuidados-pessoais/higiene-de-ambientes': null,
  ...Object.fromEntries(['higiene-bucal', 'higiene-diaria', 'higiene-feminina', 'higiene-masculina', 'higiene-pessoal', 'hora-do-banho',
    'melhor-idade', 'para-os-pes', 'saude-sexual'].map((s) => [`cuidados-pessoais/${s}`, 'pessoal'])),
  'cuidados-pessoais/melhor-idade/articulacoes': 'vitaminas', 'cuidados-pessoais/sono/melatonina': 'vitaminas',
  'sua-beleza': 'pele', 'sua-beleza/cabelos': 'cabelos',
  infantil: 'bebe',
  dermocosmeticos: 'pele', 'dermocosmeticos/nutricosmeticos': 'vitaminas',
};

// O site só dá o endereço da categoria, sem acento: "infeccao-urinaria" -> "Infecção urinária"
const COM_ACENTO = new Map(`acessórios adoçantes água algodão alimentação analgésicos anestésicos antiácidos antialérgicos antiglicêmicos
  antiparasitário antipsicóticos antissépticos antitérmicos articulações balanças balanço bebê coagulação colágeno colônias compressão contusão contusões convulsão coração
  cutâneo dentição depilação depilatórios depressão dermatológica digestão disfunção distúrbios diuréticos ejaculação elétricos erétil
  esterilização flexíveis fórmulas genético geriátricos ginecológica ginecológicos higiênico hormônios inalação infecção infecções
  íntimas íntimo irritações lápis lenços líquido loção loções má mãos náuseas nootrópicos óleos ortopédicos oxímetro pés pinças pó
  polivitamínicos pós pressão próstata reposição respiratória termômetros triglicérides úlcera urinária`.split(/\s+/).map((p) => [normalizar(p), p]));
const TROCAS = {
  antiinflamatorio: 'anti-inflamatório', antiinflamatorios: 'anti-inflamatórios', antiidade: 'anti-idade', antihipertensivo: 'anti-hipertensivo',
  gastroinstestinal: 'gastrointestinal', umidecidos: 'umedecidos', umidecidas: 'umedecidas', hiv: 'HIV', c: 'C', d: 'D',
};
export const nomeDaCategoria = (slug) => slug.split('-')
  .map((p) => TROCAS[p] ?? COM_ACENTO.get(p) ?? p).join(' ').replace(/^\p{L}/u, (c) => c.toUpperCase());

/** "medicamentos/vitaminas/vitamina-d" -> "Vitaminas e suplementos > Vitamina D" */
export function categoriaDe(caminho) {
  if (!caminho) return null;
  const niveis = caminho.split('/');
  // "spray" e "loção" só dizem alguma coisa junto de "repelentes"
  const nome = niveis[1] === 'repelentes' ? niveis[1] : niveis[niveis.length - 1];
  return [NOME_SETOR[setorDoCaminho(caminho, SETORES) ?? 'outros'], nomeDaCategoria(nome)].join(' > ');
}

/** Os cartões da página de categoria. */
export function lerCartoes(html) {
  const out = [];
  for (const bloco of html.split('data-target="pesquisa-produto-linear" data-cd-produto="').slice(1)) {
    const id = bloco.match(/^(\d+)"/)?.[1]; // o primeiro bloco é um molde em JavaScript, sem número
    const nome = semHtml(bloco.match(/data-target="nome-produto">([\s\S]*?)<\/span>/)?.[1]);
    const link = bloco.match(/href="(\/[^"]+)"/)?.[1];
    if (!id || !nome || !link) continue;
    out.push({ idExterno: id, nome, link: BASE + link, imagem: bloco.match(/<img loading="lazy"[^>]*?src="(https:[^"]+)"/)?.[1] ?? null });
  }
  return out;
}

/** Um preço do site -> o que a Lupa guarda. Preço de convênio (PBM) e de quantidade não é o de quem leva um. */
export function lerPreco(opcoes) {
  const p = (opcoes || []).filter((x) => x.nm_trilha !== 'pbm' && !(x.qtd_inicial > 1) && x.vlr_final > 0)
    .sort((a, b) => a.vlr_final - b.vlr_final)[0];
  if (!p) return null;
  const precoDe = p.vlr_inicial > p.vlr_final * 1.005 ? p.vlr_inicial : null;
  return {
    preco: p.vlr_final, precoDe, anunciada: precoDe != null, disponivel: Boolean(p.is_disponivel && p.is_estoque),
    ean: /^\d{8,14}$/.test(p.ean || '') ? p.ean : null, marca: p.marca_nome || null, categoria: categoriaDe(p.categorial_url),
  };
}

const site = {
  porPedido: 360,
  async precos(ids) {
    const d = await perguntar({ base: BASE, entrada: ENTRADA, caminho: '/core/produto/buscar/precos', corpo: () => ({ produtos: ids }) });
    return new Map(Object.entries(d.precos || {}).map(([id, opcoes]) => [id, lerPreco(opcoes)]));
  },
  // a página N traz da 1 à N: a primeira diz o total, a segunda leitura pega tudo
  async lerLista(caminho, cursor) {
    const ler = async (pagina) => {
      try {
        return await abrirPagina(BASE, `/categorias/${caminho}`, { pagina });
      } catch (e) {
        if (e.status === 404) return ''; // categoria do mapa do site que está vazia
        throw e;
      }
    };
    if (cursor?.pagina) return { produtos: lerCartoes(await ler(cursor.pagina)), cursor: null };
    const html = await ler(1);
    const total = Math.min(Number(html.match(/data-total="(\d+)"/)?.[1]) || 0, MAIOR_LISTA);
    if (total <= POR_PAGINA) return { produtos: lerCartoes(html), cursor: null };
    return { produtos: [], cursor: { pagina: Math.ceil(total / POR_PAGINA) } };
  },
};

/** Categorias de 2º nível (elas somam o catálogo todo), remédio primeiro. */
export async function planejar(fonte, tentadas) {
  const mapa = await abrirPagina(BASE, '/sitemaps/categorias.xml');
  const caminhos = [...mapa.matchAll(/\/categorias\/([a-z0-9-]+\/[a-z0-9-]+)\/?<\/loc>/g)].map((m) => m[1]);
  const ordem = Object.keys(NOME_SETOR);
  const categorias = [...new Set(caminhos)].map((caminho) => ({ caminho, setor: setorDoCaminho(caminho, SETORES) })).filter((c) => c.setor)
    .sort((a, b) => ordem.indexOf(a.setor) - ordem.indexOf(b.setor) || (a.caminho < b.caminho ? -1 : 1))
    .map((c) => ({ caminho: c.caminho, nome: NOME_SETOR[c.setor] }));
  if (!categorias.length) throw new Error('o mapa de categorias da Rosário veio vazio');
  return planejarVitrine(fonte, categorias, tentadas);
}

export const executar = (fonte, tarefa, cursor, o) => executarVitrine(site, tarefa, cursor, o);

// a busca do site é vedada a robôs (robots.txt); o catálogo guardado já cobre o que ela acharia
export const buscarAoVivo = async () => [];
