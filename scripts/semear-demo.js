#!/usr/bin/env node
// Monta o banco de DEMONSTRAÇÃO (dados/pg-demo): produtos reais já coletados + 120 dias de
// histórico INVENTADO, com um caso de cada tipo de veredito. Serve para ver a tela cheia e
// medir desempenho sem esperar meses de coleta. Os vereditos da demonstração não são reais;
// o servidor avisa isso na tela quando roda com --demo.
//
// Passa pelo mesmo caminho da coleta de verdade (salvarItem, salvarPreco, avaliarFonte).

import fs from 'node:fs';
import path from 'node:path';
import { abrirBanco, transacao } from '../src/banco.js';
import { criarColetor } from '../src/coletor.js';
import { garantirPracaPadrao, fontesAtivas, PRACA_PADRAO } from '../src/pracas.js';
import { hojeSP, somaDias } from '../src/tempo.js';
import { RAIZ, config } from '../src/config.js';

const DIAS = 120;
const POR_MERCADO = 420;
const COMUNS = 170; // por mercado, quantos também são vendidos por outro
const real = config.banco === path.join(RAIZ, 'dados', 'pg-demo') ? path.join(RAIZ, 'dados', 'pg') : process.env.DATABASE_URL || path.join(RAIZ, 'dados', 'pg');
const demo = path.join(RAIZ, 'dados', 'pg-demo');
const centavos = (v) => Math.max(0.49, Math.round(v * 100) / 100);
// preço "de gôndola": termina em 9 (4,99 · 12,49 · 7,29)
const gondola = (v) => centavos(Math.round(v * 10) / 10 - 0.01);

// gerador com semente: a demonstração sai igual toda vez
function sorteio(semente) {
  let a = 0;
  for (const c of semente) a = (Math.imul(a, 31) + c.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- catálogo ----------

async function catalogoReal() {
  if (!/^postgres/.test(real) && !fs.existsSync(real)) return null;
  const o = await abrirBanco(real);
  const linhas = await o.prepare(`SELECT i.mercado, i.id_externo AS idExterno, i.nome, i.marca, i.categoria, i.link, i.imagem, p.ean,
      v.preco, v.preco_de AS precoDe, v.anunciada, v.selo, v.preco_atacado AS precoAtacado, v.qtd_atacado AS qtdAtacado
    FROM itens i JOIN produtos p ON p.id = i.produto_id
    JOIN vereditos v ON v.item_id = i.id JOIN fontes f ON f.id = v.fonte_id AND f.mercado = i.mercado
    WHERE v.disponivel = 1 AND v.preco BETWEEN 1.5 AND 180 AND i.imagem IS NOT NULL AND i.setor NOT IN ('casa', 'outros')
    ORDER BY i.mercado, i.id_externo`).all();
  const lojas = await o.prepare('SELECT * FROM lojas').all();
  await o.fechar();
  if (linhas.length < 300) return null;
  const sorte = sorteio('catalogo');
  for (const l of linhas) l.r = sorte();

  // 1) Produtos vendidos em mais de um mercado entram juntos (o mesmo código de barras em todos os
  //    mercados que o vendem): é o que dá assunto para a comparação "menor da cidade".
  const porEan = new Map();
  for (const l of linhas) {
    if (!l.ean) continue;
    const g = porEan.get(l.ean);
    if (g) g.push(l);
    else porEan.set(l.ean, [l]);
  }
  const grupos = [...porEan.values()]
    .map((g) => [...new Map(g.map((l) => [l.mercado, l])).values()]) // um por mercado
    .filter((g) => g.length > 1)
    .sort((a, b) => b.some((l) => l.anunciada) - a.some((l) => l.anunciada) || a[0].r - b[0].r);
  const itens = [];
  const usados = new Set();
  const quantos = {};
  for (const g of grupos) {
    if (g.some((l) => (quantos[l.mercado] || 0) >= COMUNS)) continue;
    for (const l of g) {
      itens.push(l);
      usados.add(l);
      quantos[l.mercado] = (quantos[l.mercado] || 0) + 1;
    }
  }

  // 2) Cada mercado é completado com o que só ele vende: primeiro o que está anunciado hoje.
  const porMercado = {};
  for (const l of linhas) if (!usados.has(l)) (porMercado[l.mercado] ||= []).push(l);
  for (const [mercado, lista] of Object.entries(porMercado)) {
    lista.sort((a, b) => b.anunciada - a.anunciada || a.r - b.r);
    const anunciados = lista.filter((l) => l.anunciada).slice(0, 130);
    const falta = POR_MERCADO - (quantos[mercado] || 0) - anunciados.length;
    itens.push(...anunciados, ...lista.filter((l) => !l.anunciada).slice(0, Math.max(0, falta)));
  }
  return { itens, lojas };
}

function catalogoInventado() {
  const base = [
    ['Achocolatado em Pó Cacauzinho 370g', 'Cacauzinho', 'Mercearia > Cafés e achocolatados > Achocolatado em pó', 8.99],
    ['Lã de Aço Brilhante 60g 8 Unidades', 'Brilhante', 'Limpeza > Limpeza de cozinha > Esponja e lã de aço', 3.49],
    ['Leite UHT Integral Serra Alta 1L', 'Serra Alta', 'Bebidas > Leites > Leite longa vida', 4.99],
    ['Arroz Branco Tipo 1 Grão Bom 5kg', 'Grão Bom', 'Mercearia > Grãos > Arroz', 27.9],
    ['Feijão Carioca Grão Bom 1kg', 'Grão Bom', 'Mercearia > Grãos > Feijão', 7.49],
    ['Café Torrado e Moído Serra Alta 500g', 'Serra Alta', 'Mercearia > Cafés e achocolatados > Café', 21.9],
    ['Sabão em Pó Limpa Mais 1,6kg', 'Limpa Mais', 'Limpeza > Lavanderia > Sabão em pó', 18.9],
    ['Papel Higiênico Folha Dupla Macio 12 Rolos', 'Macio', 'Higiene > Papel > Papel higiênico', 19.9],
    ['Refrigerante Cola Gelada 2L', 'Gelada', 'Bebidas > Refrigerantes > Cola', 8.49],
    ['Biscoito Recheado Chocolate Crocante 120g', 'Crocante', 'Mercearia > Biscoitos > Recheado', 2.99],
    ['Óleo de Soja Dourado 900ml', 'Dourado', 'Mercearia > Óleos > Óleo de soja', 7.99],
    ['Detergente Líquido Limpa Mais 500ml', 'Limpa Mais', 'Limpeza > Limpeza de cozinha > Detergente', 2.59],
  ];
  const remedios = [
    ['Dipirona 500mg/ml Genérico Saúde Boa 20ml Gotas', 'Saúde Boa', 'Medicamentos > Dipirona', 6.49],
    ['Paracetamol 750mg Genérico Saúde Boa 20 Comprimidos', 'Saúde Boa', 'Medicamentos > Paracetamol', 12.9],
    ['Losartana Potássica 50mg Genérico Saúde Boa 30 Comprimidos', 'Saúde Boa', 'Medicamentos > Losartana Potássica', 9.99],
    ['Vitamina C 1g Vitaminada 10 Comprimidos Efervescentes', 'Vitaminada', 'Vitaminas e suplementos > Vitamina C', 14.9],
    ['Protetor Solar Facial Sombra Fresca FPS 60 50g', 'Sombra Fresca', 'Pele > Proteção solar', 49.9],
    ['Fralda Descartável Soninho G 36 Unidades', 'Soninho', 'Mãe e bebê > Fraldas', 44.9],
    ['Shampoo Cacho Solto 300ml', 'Cacho Solto', 'Cabelos > Shampoo', 19.9],
  ];
  const itens = [];
  let n = 0;
  const vender = (mercado, produtos, codigo, fator) => {
    for (const [i, [nome, marca, categoria, preco]] of produtos.entries()) {
      itens.push({ mercado, idExterno: `demo-${++n}`, nome, marca, categoria, link: null, imagem: null, ean: `${codigo}${String(i).padStart(4, '0')}`,
        preco: gondola(preco * fator), precoDe: null, anunciada: 0, selo: null });
    }
  };
  for (const [mercado, fator] of [['savegnago', 1], ['atacadao', 0.93], ['tenda', 0.96]]) vender(mercado, base, '789000000', fator);
  for (const [mercado, fator] of [['drogariasp', 1], ['rosario', 0.94], ['nissei', 1.05]]) vender(mercado, remedios, '789000001', fator);
  return { itens, lojas: [] };
}

// ---------- roteiros de preço ----------
// Cada roteiro devolve, para o dia d (0 = hoje, 119 = mais antigo), o que o site mostraria.

const ROTEIROS = {
  // nada acontece
  estavel: (p) => () => ({ preco: p }),
  // oferta de verdade: baixou há poucos dias e o "de" é o preço que vinha sendo cobrado
  ofertaReal: (p, s) => { const ha = 2 + Math.floor(s() * 9); const q = gondola(p * (0.68 + s() * 0.16)); return (d) => (d < ha ? { preco: q, precoDe: p, anunciada: true } : { preco: p }); },
  // o desconto existe, mas o "de" está acima do que se cobrava
  inflado: (p, s) => { const ha = 3 + Math.floor(s() * 8); const q = gondola(p * (0.86 + s() * 0.06)); const de = gondola(p * (1.22 + s() * 0.2)); return (d) => (d < ha ? { preco: q, precoDe: de, anunciada: true } : { preco: p }); },
  // "de X por Y", só que Y é o preço de sempre
  deSempre: (p, s) => { const ha = 4 + Math.floor(s() * 12); const de = gondola(p * (1.2 + s() * 0.25)); return (d) => (d < ha ? { preco: p, precoDe: de, anunciada: true } : { preco: p }); },
  // subiu uns dias antes e "baixou" de volta para o preço antigo
  maquiada: (p, s) => { const ha = 3 + Math.floor(s() * 6); const antes = ha + 6 + Math.floor(s() * 12); const alto = gondola(p * (1.22 + s() * 0.16)); return (d) => (d < ha ? { preco: p, precoDe: alto, anunciada: true } : d < antes ? { preco: alto } : { preco: p }); },
  // está "em oferta" mais caro do que costuma custar
  maisCaro: (p, s) => { const ha = 3 + Math.floor(s() * 8); const q = gondola(p * (1.08 + s() * 0.1)); const de = gondola(q * 1.25); return (d) => (d < ha ? { preco: q, precoDe: de, anunciada: true } : { preco: p }); },
  // em "oferta" há meses
  eterna: (p, s) => { const ha = 45 + Math.floor(s() * 60); const de = gondola(p * (1.25 + s() * 0.2)); return (d) => (d < ha ? { preco: p, precoDe: de, anunciada: true } : { preco: gondola(p * 1.04) }); },
  // baixou sem ninguém anunciar
  baixou: (p, s) => { const ha = 2 + Math.floor(s() * 12); const q = gondola(p * (0.8 + s() * 0.12)); return (d) => (d < ha ? { preco: q } : { preco: p }); },
  // subiu
  subiu: (p, s) => { const ha = 2 + Math.floor(s() * 15); const q = gondola(p * (1.08 + s() * 0.14)); return (d) => (d < ha ? { preco: q } : { preco: p }); },
  // sobe e desce várias vezes (promoção que vai e volta)
  vaivem: (p, s) => { const q = gondola(p * (0.78 + s() * 0.1)); const fase = Math.floor(s() * 21); return (d) => ((d + fase) % 21 < 6 ? { preco: q, precoDe: p, anunciada: true } : { preco: p }); },
  // chegou há poucos dias: ainda não dá para dizer nada firme
  novo: (p, s) => { const ha = 1 + Math.floor(s() * 11); const de = gondola(p * (1.2 + s() * 0.3)); return (d) => (d < ha ? { preco: p, precoDe: de, anunciada: true } : null); },
  // a embalagem encolheu e o preço ficou
  encolheu: (p) => () => ({ preco: p }),
  // sumiu três semanas e voltou em oferta
  voltou: (p, s) => { const q = gondola(p * 0.85); return (d) => (d < 5 ? { preco: q, precoDe: p, anunciada: true } : d < 5 + 22 ? null : { preco: p }); },
};

const PESOS_ANUNCIADO = [['ofertaReal', 30], ['inflado', 14], ['deSempre', 16], ['maquiada', 8], ['maisCaro', 4], ['eterna', 8], ['vaivem', 8], ['novo', 8], ['voltou', 4]];
const PESOS_COMUM = [['estavel', 56], ['baixou', 9], ['subiu', 11], ['encolheu', 6], ['ofertaReal', 6], ['deSempre', 5], ['maquiada', 3], ['vaivem', 4]];

function escolher(pesos, r) {
  const total = pesos.reduce((s, [, w]) => s + w, 0);
  let x = r * total;
  for (const [nome, w] of pesos) { x -= w; if (x <= 0) return nome; }
  return pesos[0][0];
}

// "… 350g" -> "… 400g": como o produto se chamava antes de encolher
function nomeMaior(nome, fator) {
  const m = [...nome.matchAll(/(\d+(?:[.,]\d+)?)\s?(kg|g|ml|l)\b/gi)].pop();
  if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  const maior = v * fator;
  const arred = v >= 100 ? Math.round(maior / 10) * 10 : v >= 10 ? Math.round(maior) : Math.round(maior * 10) / 10;
  if (arred === v) return null;
  return nome.slice(0, m.index) + String(arred).replace('.', ',') + m[2] + nome.slice(m.index + m[0].length);
}

// ---------- montagem ----------

fs.rmSync(demo, { recursive: true, force: true });
// com a Lupa ligada o banco do PC está em uso: a demonstração sai com produtos inventados
const { itens, lojas } = (await catalogoReal().catch((e) => console.log(e.message))) ?? catalogoInventado();
const db = await abrirBanco(demo);
await garantirPracaPadrao(db);
const coletor = criarColetor(db);
const hoje = hojeSP();
const fontes = await fontesAtivas(db, PRACA_PADRAO.slug);

if (lojas.length) {
  const colunas = Object.keys(lojas[0]);
  const ins = db.prepare(`INSERT INTO lojas (${colunas.join(', ')}) VALUES (${colunas.map(() => '?').join(', ')}) ON CONFLICT (id) DO NOTHING`);
  await transacao(db, async () => { for (const l of lojas) await ins.run(...colunas.map((c) => l[c])); });
}

// o mesmo código de barras tem o mesmo roteiro-base em todos os mercados? Não: cada mercado faz a sua.
const planos = [];
const contagem = {};
for (const it of itens) {
  const s = sorteio(`${it.mercado}:${it.idExterno}`);
  const fonte = fontes.find((f) => f.mercado === it.mercado);
  if (!fonte) continue;
  let roteiro = escolher(it.anunciada ? PESOS_ANUNCIADO : PESOS_COMUM, s());
  const base = gondola(it.anunciada && it.precoDe ? it.precoDe : it.preco);
  let antigo = null;
  if (roteiro === 'encolheu') {
    antigo = nomeMaior(it.nome, 1.1 + s() * 0.15);
    if (!antigo) roteiro = 'estavel';
  }
  contagem[roteiro] = (contagem[roteiro] || 0) + 1;
  // o Atacadão de verdade não publica preço "de": lá a oferta é só um selo do site. A demonstração imita isso.
  const semDe = it.mercado === 'atacadao';
  const selo = it.selo ?? (semDe ? (s() < 0.7 ? 'Comparou Compensou' : 'Boa do dia') : null);
  planos.push({ it, fonte, s, semDe, selo, preco: ROTEIROS[roteiro](base, s), roteiro, antigo, encolheuHa: 12 + Math.floor(s() * 40), falhas: s() < 0.12 ? 1 + Math.floor(s() * 3) : 0 });
}

const ids = new Map();
for (let d = DIAS - 1; d >= 0; d--) {
  const dia = somaDias(hoje, -d);
  await transacao(db, async () => {
    for (const p of planos) {
      const estado = p.preco(d);
      if (!estado) continue; // fora do catálogo neste dia
      // alguns dias o site não respondeu para este produto
      if (p.falhas && d > 0 && p.s() < p.falhas * 0.02) continue;
      const nome = p.antigo && d >= p.encolheuHa ? p.antigo : p.it.nome;
      const reg = {
        idExterno: p.it.idExterno, ean: p.it.ean, nome, marca: p.it.marca, categoria: p.it.categoria, link: p.it.link, imagem: p.it.imagem,
        preco: estado.preco, precoDe: p.semDe ? null : estado.precoDe ?? null, anunciada: Boolean(estado.anunciada),
        selo: estado.anunciada ? p.selo : null,
        precoAtacado: p.it.precoAtacado && p.it.precoAtacado < estado.preco ? p.it.precoAtacado : null, qtdAtacado: p.it.qtdAtacado ?? null,
        disponivel: true,
      };
      const chave = `${p.it.mercado}:${p.it.idExterno}`;
      let id = ids.get(chave);
      // o cadastro só é regravado quando nasce, quando muda de nome e no último dia
      if (id == null || d === 0 || (p.antigo && d === p.encolheuHa - 1)) { id = (await coletor.salvarItem(p.it.mercado, reg, dia)).id; ids.set(chave, id); }
      await coletor.salvarPreco(p.fonte.id, id, reg, dia);
    }
  });
}

const primeiro = somaDias(hoje, -(DIAS - 1));
for (const f of fontes) {
  await db.prepare('UPDATE fontes SET primeira_coleta = ?, ultima_coleta = ?, ultima_completa = ? WHERE id = ?').run(primeiro, hoje, hoje, f.id);
  await db.prepare('INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor').run(`primeira_completa:${f.id}`, primeiro);
  await coletor.avaliarFonte({ ...f, primeira_coleta: primeiro, ultima_coleta: hoje, ultima_completa: hoje, primeira_completa_dia: primeiro }, hoje);
}
await db.prepare("INSERT INTO meta (chave, valor) VALUES ('demo', '1') ON CONFLICT (chave) DO NOTHING").run();

const resumo = await db.prepare(`SELECT v.grupo, v.codigo, COUNT(*) AS n FROM vereditos v GROUP BY v.grupo, v.codigo ORDER BY n DESC`).all();
console.log(`Demonstração pronta em ${path.relative(RAIZ, demo)}: ${planos.length} produtos, ${DIAS} dias de histórico simulado.`);
console.log('Roteiros:', Object.entries(contagem).map(([k, n]) => `${k} ${n}`).join(' · '));
console.log('Vereditos:', resumo.map((r) => `${r.codigo} ${r.n}`).join(' · '));
console.log('Embalagens que encolheram:', (await db.prepare('SELECT COUNT(*) AS n FROM vereditos WHERE reduflacao IS NOT NULL').get()).n);
await db.fechar();
