// Drogaria São Paulo (VTEX). Cada loja é um "vendedor" com estoque próprio, e a busca aceita a loja pelo
// regionId, como no Savegnago. É também marketplace: só entra o que a própria drogaria vende (vendedor "1").
//
// O site tem 1.600 departamentos soltos, de travesseiro a material de dentista. Aqui ficam os que são de
// farmácia, já agrupados nos setores da Lupa.

import { NOME_SETOR, normalizar } from '../texto.js';
import { executarCatalogo, mapearProduto, paginarBusca, regiaoDoVendedor, peloCodigo } from './vtex.js';
import { porQuantidade } from './promocao.js';

export const info = { slug: 'drogariasp', nome: 'Drogaria São Paulo', base: 'https://www.drogariasaopaulo.com.br' };

const BASE = info.base;
const VENDEDOR = '1'; // a própria Drogaria São Paulo

const DEPARTAMENTOS = {
  medicamentos: 'medicamentos remedios pastilha',
  vitaminas: 'vitamina polivitaminicos suplemento-alimentar complemento-alimentar colageno omega-3 melatonina whey-protein creatina barra-de-proteina',
  saude: `curativo repelente soro-fisiologico agua-oxigenada algodao antisseptico esparadrapo gaze alcool termometro teste-de-gravidez
    medidor-de-glicose tiras-para-glicose aparelho-de-pressao inalador seringa solucao-para-lente-de-contato`,
  pele: `dermocosmeticos hidratante protetor-solar creme-corporal serum esfoliante oleo-corporal hidratante-labial protetor-labial
    gel-de-limpeza gel-facial agua-micelar agua-termal demaquilante bronzeador pos-sol`,
  cabelos: 'shampoo condicionador tinta-de-cabelo creme-para-cabelo mascara-para-cabelo leave-in oleo-para-cabelo tonico-capilar gel-de-cabelo',
  pessoal: `sabonete desodorante escova-de-dente pasta-de-dente enxaguante-bucal fio-dental fixador-de-dentadura absorvente camisinha lubrificante
    barbeador lamina-de-barbear espuma-de-barbear creme-de-barbear pos-barba creme-depilatorio folha-depilatoria hastes-flexiveis talco`,
  bebe: 'fraldas lenco-umedecido formula-infantil creme-para-assadura leite mamadeira chupeta',
};
const SETOR_DO_DEPARTAMENTO = new Map(Object.entries(DEPARTAMENTOS).flatMap(([setor, deps]) => deps.split(/\s+/).map((d) => [d, setor])));

// "Medicamentos" passa dos 5.000 produtos que uma consulta da VTEX alcança e não tem subcategoria: vai por faixa de preço
const FAIXAS = ['0:30', '30:60', '60:120', '120:300', '300:100000'];
// "Suplemento alimentar" é quase todo de lojista parceiro; os da farmácia estão nas primeiras páginas
const PAGINAS = { 'suplemento-alimentar': 20 };

const slugDe = (departamento) => normalizar(departamento).replace(/ /g, '-');
const propriedade = (p, nome) => (p.properties || []).find((x) => x.name === nome)?.values || [];

/** "Com Dipirona", "Com Citrato De Orfenadrina" -> "Citrato de Orfenadrina + Dipirona" (sempre na mesma ordem). */
function principioAtivo(p) {
  const ativos = [...new Set(propriedade(p, 'Princípio Ativo')
    .map((v) => String(v).replace(/^com\s+/i, '').replace(/ (De|Do|Da|E) /g, (m) => m.toLowerCase()).trim()).filter(Boolean))];
  if (!ativos.length || ativos.length > 4) return null; // mistura longa (polivitamínico) não vira categoria
  return ativos.sort((a, b) => a.localeCompare(b, 'pt-BR')).join(' + ');
}

export function mapear(p) {
  const r = mapearProduto(p, { base: BASE, vendedor: (s) => String(s.sellerId) === VENDEDOR });
  if (!r || !r.disponivel) return null;
  const departamento = r.categoria.split(' > ')[0];
  const setor = SETOR_DO_DEPARTAMENTO.get(slugDe(departamento)) ?? 'outros';
  // remédio é arquivado pelo princípio ativo: a busca por "novalgina" acha as outras dipironas
  const dentro = setor === 'medicamentos' ? principioAtivo(p) ?? 'Outros medicamentos' : departamento;
  r.categoria = [NOME_SETOR[setor], dentro].filter(Boolean).join(' > ');

  const oferta = p.items[0].sellers.find((s) => String(s.sellerId) === VENDEDOR).commertialOffer;
  const promo = (oferta.teasers || []).map((t) => porQuantidade(t.name, r.preco)).find(Boolean);
  r.selo = promo?.selo ?? null;
  r.precoAtacado = promo?.preco ?? null;
  r.qtdAtacado = promo?.qtd ?? null;
  return r;
}

const params = (fonte) => ({ regionId: regiaoDoVendedor(fonte.ref), hideUnavailableItems: 'true' });

/** Tarefas da coleta do dia: um departamento (ou uma faixa de preço dele) por vez, remédio primeiro. */
export function planejar() {
  const tarefas = [];
  for (const [dep, setor] of SETOR_DO_DEPARTAMENTO) {
    const nova = (chave, caminho) => tarefas.push({ chave, tipo: 'caminho', nome: NOME_SETOR[setor], dados: { caminho, paginas: PAGINAS[dep] } });
    if (dep === 'medicamentos') for (const f of FAIXAS) nova(`preco:${dep}/${f}`, `category-1/${dep}/price/${f}`);
    else nova(`dep:${dep}`, `category-1/${dep}`);
  }
  return tarefas;
}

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
