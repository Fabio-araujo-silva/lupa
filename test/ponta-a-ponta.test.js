// Do que o coletor grava até o que a tela recebe: lista de ofertas, comparação entre mercados e busca simples.
// Usa um banco de verdade (arquivo temporário), sem rede.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { criarConsultas } from '../src/consulta.js';
import { criarIndice, interpretarSimples, resolver } from '../src/busca.js';

const DIA = '2026-12-13';
let pasta, db, praca, fontes, consultas;

const CAT_ACHOC = 'Mercearia > Matinais > Achocolatado em Pó';
const CAT_CEREAL = 'Mercearia > Matinais > Cereais';
const CAT_LA = 'Limpeza > Utensílios de Limpeza > Esponja e Lã de Aço';

const item = (id, nome, marca, categoria, preco, extra = {}) => ({ idExterno: String(id), nome, marca, categoria, preco, disponivel: true, ...extra });

before(() => {
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'lupa-teste-'));
  db = abrirBanco(path.join(pasta, 'lupa.db'));
  praca = garantirPracaPadrao(db);
  fontes = Object.fromEntries(fontesAtivas(db, praca.slug).map((f) => [f.mercado, f]));
  const coletor = criarColetor(db);

  coletor.gravarLote(fontes.savegnago, [
    item(1, 'Achocolatado em Pó Nescau Lata 350g', 'NESCAU', CAT_ACHOC, 10.9, { ean: '7891000000011', anunciada: true, precoDe: 13.9 }),
    item(2, 'Achocolatado em Pó Nescau 2.0 Sachê 700g', 'NESCAU', CAT_ACHOC, 17.9, { ean: '7891000000012' }),
    item(3, 'Achocolatado em Pó Nescau Light 280g', 'NESCAU', CAT_ACHOC, 12.5, { ean: '7891000000013' }),
    item(4, 'Achocolatado em Pó Toddy Original 370g', 'TODDY', CAT_ACHOC, 9.49, { ean: '7891000000021', anunciada: true, precoDe: 11.99 }),
    item(5, 'Achocolatado em Pó Toddy Pote 750g', 'TODDY', CAT_ACHOC, 16.9, { ean: '7891000000022' }),
    item(6, 'Achocolatado em Pó Italac 400g', 'ITALAC', CAT_ACHOC, 6.99, { ean: '7891000000031' }),
    item(7, 'Achocolatado em Pó Ovomaltine Flocos 300g', 'OVOMALTINE', CAT_ACHOC, 19.9, { ean: '7891000000041' }),
    item(8, 'Cereal Matinal Nescau Duo 210g', 'NESCAU', CAT_CEREAL, 14.9, { ean: '7891000000051' }),
    item(9, 'Cereal Matinal Sucrilhos Kelloggs 240g', 'KELLOGGS', CAT_CEREAL, 15.9, { ean: '7891000000052' }),
    item(10, 'Cereal Matinal Snow Flakes Nestlé 230g', 'NESTLE', CAT_CEREAL, 13.9, { ean: '7891000000053' }),
    item(11, 'Cereal Matinal Froot Loops Kelloggs 230g', 'KELLOGGS', CAT_CEREAL, 16.5, { ean: '7891000000054' }),
    item(12, 'Cereal Matinal Nesfit Nestlé 220g', 'NESTLE', CAT_CEREAL, 12.9, { ean: '7891000000055' }),
    item(13, 'Cereal Matinal Crunch Nestlé 230g', 'NESTLE', CAT_CEREAL, 15.5, { ean: '7891000000056' }),
    item(20, 'Lã de Aço Bombril 60g com 8 Unidades', 'BOMBRIL', CAT_LA, 3.59, { ean: '7891000000061' }),
    item(21, 'Lã de Aço Bombril 45g', 'BOMBRIL', CAT_LA, 2.99, { ean: '7891000000062' }),
    item(22, 'Lã de Aço Assolan 60g com 8 Unidades', 'ASSOLAN', CAT_LA, 2.89, { ean: '7891000000063' }),
    item(23, 'Lã de Aço Assolan 44g', 'ASSOLAN', CAT_LA, 2.49, { ean: '7891000000064' }),
    item(24, 'Esponja Multiuso Scotch-Brite 3 Unidades', 'SCOTCH-BRITE', CAT_LA, 6.99, { ean: '7891000000065' }),
    item(25, 'Esponja Multiuso Esfrebom 4 Unidades', 'ESFREBOM', CAT_LA, 4.99, { ean: '7891000000066' }),
  ], DIA);

  // o Tenda vende o mesmo Nescau de lata (mesmo código de barras), mais barato, e só informa o departamento
  coletor.gravarLote(fontes.tenda, [
    item(901, 'Achocolatado em Pó Nescau Lata 350g', 'Nescau', 'Mercearia', 9.19, { ean: '7891000000011' }),
    item(902, 'Achocolatado em Pó Chocolate Garoto 200g', 'Garoto', 'Mercearia', 8.49, { ean: '7891000000071', anunciada: true, precoDe: 9.99 }),
    item(903, 'Achocolatado em Pó Toddy Original 370g', 'Toddy', 'Mercearia', 8.99, { ean: '7891000000021', anunciada: true, precoDe: 10.99 }),
  ], DIA);

  for (const f of Object.values(fontes)) {
    db.prepare('UPDATE fontes SET primeira_coleta = ?, ultima_coleta = ?, ultima_completa = ? WHERE id = ?').run(DIA, DIA, DIA, f.id);
  }
  consultas = criarConsultas(db, { foto: (mercado, id) => (mercado === 'tenda' ? `/mini/${id}.jpg` : null) });
});

after(() => {
  db.close();
  fs.rmSync(pasta, { recursive: true, force: true });
});

test('lista de ofertas: só o que está anunciado, com a contagem dos filtros', () => {
  const r = consultas.ofertas({ praca: praca.slug });
  assert.equal(r.total, 4);
  assert.deepEqual(r.itens.map((c) => c.nome).sort(), [
    'Achocolatado em Pó Chocolate Garoto 200g',
    'Achocolatado em Pó Nescau Lata 350g',
    'Achocolatado em Pó Toddy Original 370g',
    'Achocolatado em Pó Toddy Original 370g',
  ]);
  assert.deepEqual(r.contagem.mercado, { savegnago: 2, tenda: 2 });
  assert.equal(r.temMais, false);
  // no primeiro dia de coleta não há histórico: nada pode ser chamado de oferta de verdade
  assert.ok(r.itens.every((c) => c.grupo === 'conferindo'), 'sem histórico, tudo fica "conferindo"');
});

test('filtro por mercado muda a lista e mantém a contagem dos outros mercados', () => {
  const r = consultas.ofertas({ praca: praca.slug, mercado: 'tenda' });
  assert.equal(r.total, 2);
  assert.ok(r.itens.every((c) => c.mercado === 'tenda'));
  assert.deepEqual(r.contagem.mercado, { savegnago: 2, tenda: 2 });
});

test('páginas seguintes da rolagem não recontam os filtros', () => {
  const p1 = consultas.ofertas({ praca: praca.slug, tamanho: 2, pagina: 1 });
  const p2 = consultas.ofertas({ praca: praca.slug, tamanho: 2, pagina: 2 });
  assert.equal(p1.itens.length, 2);
  assert.equal(p1.temMais, true);
  assert.ok(p1.contagem);
  assert.equal(p2.itens.length, 2);
  assert.equal(p2.temMais, false);
  assert.equal(p2.contagem, null);
  const ids = new Set([...p1.itens, ...p2.itens].map((c) => c.id));
  assert.equal(ids.size, 4, 'as páginas não repetem nem pulam cartões');
});

test('o mesmo produto (mesmo código de barras) é comparado entre os mercados', () => {
  const r = consultas.ofertas({ praca: praca.slug });
  const nescau = r.itens.find((c) => c.mercado === 'savegnago' && c.nome.includes('Nescau'));
  assert.equal(nescau.outro.mercado, 'tenda');
  assert.equal(nescau.outro.preco, 9.19);
  assert.equal(nescau.cidade, -1, 'R$ 10,90 no Savegnago contra R$ 9,19 no Tenda');
  assert.equal(nescau.menorDaCidade, false);
  const garoto = r.itens.find((c) => c.nome.includes('Garoto'));
  assert.equal(garoto.outro, null, 'produto que só um mercado vende não tem com quem comparar');
  assert.equal(garoto.cidade, null);
  assert.equal(garoto.menorDaCidade, false);
  // os dois mercados anunciam o Toddy como oferta: só um é o menor preço da cidade
  const toddys = r.itens.filter((c) => c.nome.includes('Toddy'));
  assert.deepEqual(toddys.map((c) => [c.mercado, c.menorDaCidade]).sort(), [['savegnago', false], ['tenda', true]]);
  assert.deepEqual(r.contagem.cidade, { menor: 1, outro: 2 });
  // sem histórico, quem é o menor da cidade vem primeiro e quem perde para o vizinho vai para o fim
  assert.deepEqual(r.itens.map((c) => `${c.mercado}: ${c.nome.split(' ').slice(3).join(' ')}`), [
    'tenda: Toddy Original 370g', 'tenda: Chocolate Garoto 200g', 'savegnago: Toddy Original 370g', 'savegnago: Nescau Lata 350g',
  ]);

  // pelo lado do Tenda (o Nescau de lá não está anunciado, então vem pela ficha do produto)
  const ficha = consultas.produto(fontes.savegnago.id, nescau.item, praca.slug);
  const tenda = ficha.mercados.find((m) => m.mercado === 'tenda');
  assert.ok(tenda, 'a ficha traz o outro mercado');
  assert.equal(tenda.preco, 9.19);
  assert.equal(tenda.comparavel, true);
  assert.equal(ficha.mercados.length, 2);
});

test('fotos pesadas saem pela miniatura local; as outras, no tamanho pedido ao site', () => {
  const r = consultas.ofertas({ praca: praca.slug });
  const doTenda = r.itens.find((c) => c.mercado === 'tenda');
  assert.equal(doTenda.img, `/mini/${doTenda.item}.jpg`);
  const doSavegnago = r.itens.find((c) => c.mercado === 'savegnago');
  assert.equal(doSavegnago.img, null, 'sem foto cadastrada, sem miniatura');
});

test('busca simples: "nescal" vira Nescau primeiro e depois os outros achocolatados', () => {
  const indice = criarIndice(db, praca.slug);
  const interp = interpretarSimples(indice, 'nescal');
  assert.equal(interp.grupos.length, 1);
  assert.equal(interp.grupos[0].marca, 'Nescau');
  assert.match(interp.entendi, /Nescau primeiro, depois outras marcas de achocolatado em pó/);

  const [g] = resolver(indice, interp);
  const cartoes = consultas.cartoes(g.itens.map((x) => [x.fonte, x.item]), praca.slug);
  const faixas = g.itens.map((x) => x.faixa);
  assert.deepEqual([...faixas].sort((a, b) => a - b), faixas, 'a ordem é: a marca pedida, as outras marcas, o resto da marca');
  // faixa 1: achocolatados Nescau (os três do Savegnago e o do Tenda)
  const f1 = cartoes.filter((_, i) => faixas[i] === 1);
  assert.equal(f1.length, 4);
  assert.ok(f1.every((c) => /nescau/i.test(c.nome) && /achocolatado/i.test(c.nome)));
  // faixa 2: achocolatados de outras marcas, inclusive o do Tenda, que nem tem categoria fina
  const f2 = cartoes.filter((_, i) => faixas[i] === 2).map((c) => c.marca);
  assert.ok(f2.includes('Toddy') && f2.includes('Italac') && f2.includes('Ovomaltine') && f2.includes('Garoto'), `outras marcas: ${f2}`);
  // faixa 3: o que mais existe da marca (o cereal), por último
  const f3 = cartoes.filter((_, i) => faixas[i] === 3);
  assert.deepEqual(f3.map((c) => c.nome), ['Cereal Matinal Nescau Duo 210g']);
  // nenhum cereal de outra marca entra
  assert.ok(!cartoes.some((c) => /Sucrilhos|Snow Flakes|Froot/.test(c.nome)));
});

test('busca simples: "bombril" entende que é lã de aço e traz as outras marcas', () => {
  const indice = criarIndice(db, praca.slug);
  const interp = interpretarSimples(indice, 'bombril');
  assert.equal(interp.grupos[0].marca, 'Bombril');
  assert.ok(interp.grupos[0].termos.some((t) => t.includes('la de aco')), `termos: ${interp.grupos[0].termos}`);
  const [g] = resolver(indice, interp);
  const cartoes = consultas.cartoes(g.itens.map((x) => [x.fonte, x.item]), praca.slug);
  assert.deepEqual(cartoes.slice(0, 2).map((c) => c.marca), ['Bombril', 'Bombril']);
  assert.ok(cartoes.some((c) => c.marca === 'Assolan'), 'a concorrente aparece depois');
  assert.ok(!cartoes.some((c) => /Achocolatado|Cereal/.test(c.nome)));
});

test('busca simples corrige a digitação e separa marca de tipo', () => {
  const indice = criarIndice(db, praca.slug);
  const a = interpretarSimples(indice, 'achocolatdo');
  assert.deepEqual(a.grupos[0].termos, ['achocolatado']);
  assert.match(a.entendi, /achocolatado/);
  const b = interpretarSimples(indice, 'cereal nescau');
  assert.equal(b.grupos[0].marca, 'Nescau');
  assert.deepEqual(b.grupos[0].termos, ['cereal']);
  const [g] = resolver(indice, b);
  const cartoes = consultas.cartoes(g.itens.map((x) => [x.fonte, x.item]), praca.slug);
  assert.equal(cartoes[0].nome, 'Cereal Matinal Nescau Duo 210g');
});
