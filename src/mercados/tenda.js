// Tenda Atacado (API própria, pública). Lista 20 produtos por página.
//
// O que se coleta, todo dia:
//   1. a vitrine "Descontou!" inteira (~25 páginas): são as promoções do dia;
//   2. todos os departamentos (~630 páginas): o preço normal de cada produto;
//   3. um a um, os produtos que estavam em promoção e não apareceram em nenhuma listagem:
//      é aí que se vê se o preço voltou mesmo para o "de".
//
// Manhas da API (medidas em 13/12/2026):
//   - sem o parâmetro "order" ela ignora "page" nos departamentos e devolve sempre a página 1;
//   - "total_pages" vem inflado (Pet Shop: 30 anunciadas, 11 com produtos): o fim é a página vazia
//     (lista vazia nos departamentos, resposta sem corpo na vitrine);
//   - a vitrine muda de tamanho de um pedido para o outro (servidores com versões diferentes);
//   - a ordem é sempre a mesma e repete produtos entre páginas (o mesmo produto em duas seções).
//
// O preço que vem sem carrinho é a tabela padrão do site; o estoque vem por filial, então só
// entra o que a filial da cidade trabalha. A "oferta" do Tenda é o preço especial do app.

import { getJson } from '../http.js';

export const info = { slug: 'tenda', nome: 'Tenda', base: 'https://www.tendaatacado.com.br' };

const API = 'https://api.tendaatacado.com.br/api';
const INTERVALO = 1300;
const VITRINE = 'vitrine-descontou';
const POR_PAGINA = 20;
const MAX_PAGINAS = 500; // por listagem
// "departamentos" que são só vitrines de produtos que já estão nos corredores de verdade
const SEM_CORREDOR = new Set(['produtos-select', 'linha-food-service']);
const MAX_ACOMPANHAR = 120;
const MAX_FALHAS = 30;

export async function listarLojas() {
  const d = await getJson(`${API}/public/branch/all`, { intervalo: INTERVALO });
  return (Array.isArray(d) ? d : []).filter((b) => !b.storeClosed && !b.comingSoon).map((b) => {
    const a = b.address || {};
    return {
      ref: String(b.id),
      nome: `Tenda ${b.name}`,
      cidade: a.city || b.name,
      uf: a.state || 'SP',
      endereco: [a.addressLine1, a.number].filter(Boolean).join(', '),
      cep: String(a.zipCode || '').replace(/\D/g, ''),
      lat: a.latitude ?? null,
      lng: a.longitude ?? null,
    };
  });
}

const dinheiro = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',');

// "Vigência da promoção: Até 16/12/2026 às 23h00" -> "até 16/12"
function validade(promo) {
  const txt = promo?.restriction?.rules?.find((r) => r.type === 'PERIOD_OF_VALIDITY')?.description || '';
  const m = txt.match(/(\d{2})\/(\d{2})\/\d{4}/);
  return m ? `até ${m[1]}/${m[2]}` : null;
}

export function mapear(p, filial, departamento) {
  const estoque = (p.inventory || []).find((i) => String(i.branchId) === String(filial));
  if (!estoque) return null; // a filial não trabalha com este produto
  const regular = p.price;
  if (!(regular > 0)) return null;

  const promos = (p.promotions || []).filter((x) => x.price > 0 && x.price < regular * 0.995);
  // DESCONTOU = preço para qualquer um no app; DESCONTOU_PLUS = só pagando com o Cartão Tenda
  const app = promos.filter((x) => x.template !== 'DESCONTOU_PLUS').sort((a, b) => a.price - b.price)[0];
  const cartao = promos.filter((x) => x.template === 'DESCONTOU_PLUS').sort((a, b) => a.price - b.price)[0];
  const promo = app || null;
  const atacado = (p.wholesalePrices || [])
    .filter((w) => w.price > 0 && w.minQuantity > 1)
    .sort((a, b) => a.minQuantity - b.minQuantity)[0];

  const partes = [];
  if (promo) partes.push(['Preço no app', validade(promo)].filter(Boolean).join(' '));
  if (cartao) partes.push(`${dinheiro(cartao.price)} no Cartão Tenda`);

  return {
    idExterno: String(p.id),
    ean: /^\d{8,14}$/.test(p.barcode || '') ? p.barcode : null,
    nome: p.name,
    marca: p.brand || null,
    categoria: p.department?.name || departamento || '',
    link: p.url || (p.token ? `${info.base}/produto/${p.token}` : null),
    imagem: p.thumbnail || null,
    preco: promo ? promo.price : regular,
    precoDe: promo ? regular : null,
    anunciada: Boolean(promo),
    selo: partes.length ? partes.join(' · ') : null,
    precoAtacado: atacado ? atacado.price : null,
    qtdAtacado: atacado ? atacado.minQuantity : null,
    disponivel: estoque.totalAvailable > 0,
  };
}

async function pagina(categoriaId, n) {
  // depois da última página a API responde 200 sem corpo
  return getJson(`${API}/public/store/category/${categoriaId}/products`, { params: { page: n, order: 'relevance' }, intervalo: INTERVALO, vazioOk: true });
}

/**
 * @param {object} fonte {ref: id da filial}
 * @param {object} o
 * @param {() => Array<{token:string}>} [o.acompanhar] chamada depois das listagens: produtos a rever um a um
 */
export async function coletar(fonte, { acompanhar, aoLote, aoProgresso }) {
  let feito = 0;
  let falhas = 0;
  let nesta = 0; // páginas que ainda se espera ler na listagem em curso
  let porVir = 700; // idem, nas listagens que ainda não começaram
  const avisar = (etapa, erro) => aoProgresso?.({ feito, total: feito + nesta + porVir + 1, etapa, erro });

  /** Lê uma listagem até a página vazia. Devolve true se leu tudo sem erro. */
  async function listagem(id, etapa, departamento, previstas) {
    let vazias = 0;
    let errosSeguidos = 0;
    let inteira = true;
    nesta = previstas;
    for (let n = 1; n <= MAX_PAGINAS; n++) {
      if (falhas > MAX_FALHAS) { inteira = false; break; }
      let produtos = null;
      let erro = null;
      try { produtos = (await pagina(id, n))?.products || []; } catch (e) { erro = e.message; }
      feito++;
      nesta = Math.max(nesta - 1, 0);
      if (!produtos) {
        falhas++;
        inteira = false;
        avisar(etapa, erro);
        if (++errosSeguidos >= 3) break;
        continue;
      }
      errosSeguidos = 0;
      if (!produtos.length) {
        // passou do previsto e veio vazia: acabou. Antes disso, confirma com mais uma.
        if (n > previstas || ++vazias >= 2) break;
        avisar(etapa);
        continue;
      }
      vazias = 0;
      const regs = produtos.map((p) => mapear(p, fonte.ref, departamento)).filter(Boolean);
      if (regs.length) aoLote(regs);
      avisar(etapa);
    }
    nesta = 0;
    return inteira;
  }

  // departamentos primeiro: dão o tamanho do trabalho
  let deps = [];
  let catalogoCompleto = true;
  try {
    const d = await getJson(`${API}/public/store/departments`, { intervalo: INTERVALO });
    deps = (Array.isArray(d) ? d : []).map((c) => ({
      id: c.id,
      nome: SEM_CORREDOR.has(c.link) ? '' : c.name,
      rotulo: c.name,
      paginas: Math.ceil((c.countProducts || 0) / POR_PAGINA) + 1,
    }));
    // as vitrines ficam por último: quem já tem corredor de verdade não perde a categoria
    deps.sort((a, b) => (a.nome ? 0 : 1) - (b.nome ? 0 : 1));
  } catch (e) { falhas++; catalogoCompleto = false; avisar('Departamentos', e.message); }
  if (!deps.length) catalogoCompleto = false;
  porVir = deps.reduce((s, d) => s + d.paginas, 0);

  // 1) vitrine de promoções
  let promocoesCompletas = false;
  try {
    const vit = await getJson(`${API}/public/store/category/link/${VITRINE}`, { intervalo: INTERVALO });
    if (vit?.id) promocoesCompletas = await listagem(vit.id, 'Promoções', '', 25);
  } catch (e) { falhas++; avisar('Promoções', e.message); }

  // 2) catálogo, departamento a departamento
  for (const dep of deps) {
    porVir = Math.max(porVir - dep.paginas, 0);
    if (falhas > MAX_FALHAS) { catalogoCompleto = false; break; }
    if (!(await listagem(dep.id, dep.rotulo, dep.nome, dep.paginas))) catalogoCompleto = false;
  }
  porVir = 0;

  // 3) quem estava em promoção e não apareceu hoje: confere um a um
  const lista = falhas > MAX_FALHAS ? [] : (acompanhar?.() || []).slice(0, MAX_ACOMPANHAR);
  nesta = lista.length;
  for (const it of lista) {
    if (falhas > MAX_FALHAS) break;
    try {
      const p = await getJson(`${API}/public/store/product/${encodeURIComponent(it.token)}`, { intervalo: INTERVALO, tentativas: 2 });
      const reg = mapear(p, fonte.ref, '');
      if (reg) aoLote([reg]);
    } catch (e) {
      if (e.status !== 404 && e.status !== 400) { falhas++; avisar('Fim de promoção', e.message); }
    }
    feito++;
    nesta = Math.max(nesta - 1, 0);
    avisar('Fim de promoção');
  }

  return { paginas: feito, falhas, completa: catalogoCompleto && falhas === 0, promocoesCompletas };
}

export async function buscarAoVivo(fonte, termo) {
  const d = await getJson(`${API}/public/store/search`, { params: { query: termo, page: 1 }, intervalo: INTERVALO });
  return (d.products || []).map((p) => mapear(p, fonte.ref, '')).filter(Boolean);
}
