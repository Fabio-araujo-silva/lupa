// Tenda Atacado (API própria, pública). Lista 20 produtos por página.
//
// O que se coleta, todo dia:
//   1. a vitrine "Descontou!" inteira (~25 páginas): são as promoções do dia;
//   2. todos os departamentos (~630 páginas): o preço normal de cada produto;
//   3. um a um, os produtos que estavam em promoção e não apareceram em nenhuma listagem:
//      é aí que se vê se o preço voltou mesmo para o "de". Da nuvem, o site recusa essa página (403), e fica sem.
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

import { getJson, recusou } from '../http.js';

export const info = { slug: 'tenda', nome: 'Tenda', base: 'https://www.tendaatacado.com.br' };

const API = 'https://api.tendaatacado.com.br/api';
const INTERVALO = 1300;
const VITRINE = 'vitrine-descontou';
const POR_PAGINA = 20;
const MAX_PAGINAS = 500; // por listagem
// "departamentos" que são só vitrines de produtos que já estão nos corredores de verdade
const SEM_CORREDOR = new Set(['produtos-select', 'linha-food-service']);
const MAX_ACOMPANHAR = 120;
const RECUSAS = 3; // produtos seguidos que o site não quis mostrar: por hoje, chega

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

// ---------- coleta em tarefas (ver src/coleta.js) ----------

/** Tarefas do dia: a vitrine de promoções, cada departamento e, por fim, a conferência um a um. */
export async function planejar() {
  const tarefas = [];
  const vit = await getJson(`${API}/public/store/category/link/${VITRINE}`, { intervalo: INTERVALO });
  if (vit?.id) tarefas.push({ chave: 'promocoes', tipo: 'listagem', nome: 'Promoções', dados: { id: vit.id, departamento: '', previstas: 25 } });

  const d = await getJson(`${API}/public/store/departments`, { intervalo: INTERVALO });
  const deps = (Array.isArray(d) ? d : []).map((c) => ({
    chave: `dep:${c.id}`, tipo: 'listagem', nome: c.name,
    dados: { id: c.id, departamento: SEM_CORREDOR.has(c.link) ? '' : c.name, previstas: Math.ceil((c.countProducts || 0) / POR_PAGINA) + 1 },
  }));
  // as vitrines ficam por último: quem já tem corredor de verdade não perde a categoria
  deps.sort((a, b) => (a.dados.departamento ? 0 : 1) - (b.dados.departamento ? 0 : 1));
  if (!deps.length) throw new Error('O Tenda não devolveu os departamentos.');
  tarefas.push(...deps);
  tarefas.push({ chave: 'acompanhar', tipo: 'acompanhar', nome: 'Fim de promoção', dados: {} });
  return tarefas;
}

/**
 * Faz uma tarefa (ou o que der dela até o prazo).
 * @param {object} o
 * @param {number} o.prazo hora (ms) em que a chamada precisa parar
 * @param {(regs:object[]) => Promise} o.aoLote
 * @param {() => Promise<Array<{token:string}>>} [o.acompanhar] produtos a rever um a um
 */
export async function executar(fonte, tarefa, cursor, { prazo, aoLote, acompanhar }) {
  if (tarefa.tipo === 'acompanhar') {
    const lista = cursor?.lista ?? ((await acompanhar?.()) || []).slice(0, MAX_ACOMPANHAR).map((x) => x.token);
    let i = cursor?.i ?? 0;
    let erros = 0, recusas = 0, detalhe;
    while (i < lista.length && recusas < RECUSAS) {
      try {
        const p = await getJson(`${API}/public/store/product/${encodeURIComponent(lista[i])}`, { intervalo: INTERVALO, tentativas: 2 });
        const reg = mapear(p, fonte.ref, '');
        if (reg) await aoLote([reg]);
        recusas = 0;
      } catch (e) {
        recusas = recusou(e) ? recusas + 1 : 0;
        const sumiu = e.status === 404 || e.status === 400; // o site não tem mais o produto
        if (!sumiu) detalhe = e.message;
        // a recusa não é falha da coleta: os preços vêm das listas, que já foram lidas inteiras
        if (!sumiu && !recusas) erros++;
      }
      i++;
      if (Date.now() >= prazo && i < lista.length) return { cursor: { lista, i }, paginas: i - (cursor?.i ?? 0), erros, detalhe };
    }
    return { cursor: null, paginas: i - (cursor?.i ?? 0), erros, detalhe };
  }

  // listagem: lê até a página vazia
  const { id, departamento, previstas } = tarefa.dados;
  let { n = 1, vazias = 0, seguidos = 0 } = cursor || {};
  let lidas = 0;
  let erros = 0;
  for (; n <= MAX_PAGINAS; n++) {
    if (lidas > 0 && Date.now() >= prazo) return { cursor: { n, vazias, seguidos }, paginas: lidas, erros };
    let produtos = null, erro;
    try { produtos = (await pagina(id, n))?.products || []; } catch (e) { erro = e; }
    lidas++;
    if (!produtos) {
      erros++;
      if (++seguidos < 3) continue; // uma página sozinha não perde o corredor
      if (recusou(erro)) throw erro; // três recusadas: quem decide se insiste ou para é a coleta
      break;
    }
    seguidos = 0;
    if (!produtos.length) {
      // passou do previsto e veio vazia: acabou. Antes disso, confirma com mais uma.
      if (n > previstas || ++vazias >= 2) break;
      continue;
    }
    vazias = 0;
    const regs = produtos.map((p) => mapear(p, fonte.ref, departamento)).filter(Boolean);
    if (regs.length) await aoLote(regs);
  }
  return { cursor: null, paginas: lidas, erros };
}

export async function buscarAoVivo(fonte, termo) {
  const d = await getJson(`${API}/public/store/search`, { params: { query: termo, page: 1 }, intervalo: INTERVALO });
  return (d.products || []).map((p) => mapear(p, fonte.ref, '')).filter(Boolean);
}
