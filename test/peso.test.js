// O que a loja vende por peso (queijo em peça, carne em bandeja, fruta): o site dá o preço do quilo e a Lupa
// guarda o da unidade, que é o que o carrinho cobra.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { reprocessarGramaturas } from '../src/manutencao.js';
import { guardarAntigos } from '../src/historico.js';
import { mapearProduto } from '../src/mercados/vtex.js';
import { extrairGramatura } from '../src/gramatura.js';

let db, fonte, coletor;

// produto como vem da busca da VTEX
const daVtex = (preco, medida, vezes, lista = preco) => mapearProduto({
  productId: '1', productName: 'Produto', categories: ['/Carnes/'],
  items: [{ measurementUnit: medida, unitMultiplier: vezes, sellers: [{ sellerDefault: true, commertialOffer: { Price: preco, ListPrice: lista, AvailableQuantity: 9 } }] }],
}, { base: 'https://loja.exemplo' });

// produto como o coletor recebe; `quilo` é o preço do quilo no site
const porPeso = (id, nome, quilo, peso, extra = {}) => ({
  idExterno: String(id), nome, marca: 'Marca', categoria: 'Carnes > Bovina', disponivel: true,
  preco: Math.floor(quilo * peso * 100 + 1e-6) / 100, peso, ...extra,
});
const idDe = async (externo) => (await db.prepare("SELECT id FROM itens WHERE mercado = 'savegnago' AND id_externo = ?").get(String(externo))).id;
const precos = async (externo) => (await db.prepare('SELECT desde, ate, preco, preco_de AS precoDe FROM precos WHERE item_id = ? ORDER BY desde').all(await idDe(externo)));
const historia = async (externo) => (await db.prepare('SELECT desde, preco FROM historico WHERE item_id = ? ORDER BY desde').all(await idDe(externo))).map((p) => [p.desde, p.preco]);
const veredito = async (externo) => db.prepare('SELECT preco, unit, unit_un AS un, codigo, em_oferta AS emOferta, reduflacao FROM vereditos WHERE item_id = ?').get(await idDe(externo));

before(async () => {
  db = await abrirBanco(':memory:');
  const praca = await garantirPracaPadrao(db);
  fonte = (await fontesAtivas(db, praca.slug)).find((f) => f.mercado === 'savegnago');
  coletor = criarColetor(db);
});

after(() => db.fechar());

test('o preço do quilo vira o da unidade, com a conta que o carrinho da loja faz', () => {
  // conferido na simulação do carrinho do Savegnago em 24/12/2026
  assert.equal(daVtex(13.9, 'kg', 2.5).preco, 34.75);
  assert.equal(daVtex(39.9, 'kg', 4).preco, 159.6);
  assert.equal(daVtex(19.9, 'kg', 4.1).preco, 81.59);
  assert.equal(daVtex(21.95, 'kg', 0.5).preco, 10.97, 'a fração de centavo é cortada, não arredondada');
  assert.equal(daVtex(49.9, 'kg', 0.6).preco, 29.94);

  const comDe = daVtex(20, 'kg', 0.5, 30);
  assert.equal(comDe.precoDe, 15, 'o preço "de" também é do quilo');
  assert.equal(comDe.peso, 0.5);
});

test('o que é vendido por unidade não muda', () => {
  const r = daVtex(8.99, 'un', 1);
  assert.equal(r.preco, 8.99);
  assert.equal(r.peso, null);
  assert.equal(daVtex(8.99, 'un', 6).preco, 8.99, 'caixa de 6: o preço já é o da caixa');
  assert.equal(daVtex(8.99, undefined, undefined).preco, 8.99);
});

test('histórico gravado pelo quilo é convertido uma vez só, sem virar aumento', async () => {
  // como era: o preço do quilo guardado como se fosse o da peça
  for (const dia of ['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22']) {
    await coletor.gravarLote(fonte, [{ ...porPeso(1, 'Queijo Mussarela Primo Peça 4kg', 39.9, 1), peso: null }], dia);
  }
  await coletor.gravarLote(fonte, [{ ...porPeso(1, 'Queijo Mussarela Primo Peça 4kg', 34.9, 1), peso: null, precoDe: 39.9, anunciada: true }], '2026-11-29');

  await coletor.gravarLote(fonte, [porPeso(1, 'Queijo Mussarela Primo Peça 4kg', 34.9, 4, { precoDe: 159.6, anunciada: true })], '2026-11-30');
  assert.deepEqual(await precos(1), [
    { desde: '2026-11-01', ate: '2026-11-22', preco: 159.6, precoDe: null },
    { desde: '2026-11-29', ate: '2026-11-30', preco: 139.6, precoDe: 159.6 },
  ]);
  const v = await veredito(1);
  assert.equal(v.preco, 139.6);
  assert.equal(v.unit, 34.9, 'o preço por quilo continua o do site');
  assert.equal(v.un, 'kg');
  assert.equal(v.codigo, 'oferta-real');

  await coletor.gravarLote(fonte, [porPeso(1, 'Queijo Mussarela Primo Peça 4kg', 34.9, 4, { precoDe: 159.6, anunciada: true })], '2026-12-01');
  assert.equal((await precos(1))[0].preco, 159.6, 'a segunda coleta não converte de novo');
  assert.equal((await precos(1)).length, 2);
});

test('peça que muda de peso com o quilo no mesmo preço não é oferta nem embalagem menor', async () => {
  for (const dia of ['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22']) {
    await coletor.gravarLote(fonte, [porPeso(2, 'Lagarto Bovino Peça', 40, 2)], dia);
  }
  await coletor.gravarLote(fonte, [porPeso(2, 'Lagarto Bovino Peça', 40, 1.5)], '2026-11-29');
  await coletor.avaliarFonte(fonte, '2026-11-29');

  assert.deepEqual(await precos(2), [{ desde: '2026-11-01', ate: '2026-11-29', preco: 60, precoDe: null }]);
  const v = await veredito(2);
  assert.equal(v.codigo, 'normal');
  assert.equal(v.emOferta, 0);
  assert.equal(v.reduflacao, null);
  assert.equal(v.unit, 40);
  const pesos = await db.prepare('SELECT desde, kg FROM pesos WHERE item_id = ? ORDER BY desde').all(await idDe(2));
  assert.deepEqual(pesos, [{ desde: '2026-11-01', kg: 2 }, { desde: '2026-11-29', kg: 1.5 }], 'os dois pesos ficam anotados');
});

// ---------- a história longa ----------

test('produto de unidade que a loja passa a cadastrar por quilo continua com a história da unidade', async () => {
  const nome = 'Pão de Queijo Forno de Minas 400g', unidade = (preco) => ({ ...porPeso(10, nome, preco, 1), peso: null });
  for (const [dia, preco] of [['2027-01-10', 18.9], ['2027-12-10', 19.9], ['2028-11-29', 22.9]]) await coletor.gravarLote(fonte, [unidade(preco)], dia);
  await guardarAntigos(db, fonte.id, '2028-11-29');
  await coletor.gravarLote(fonte, [porPeso(10, nome, 57.25, 0.4)], '2028-11-30');
  assert.deepEqual(await historia(10), [['2027-01-10', 18.9], ['2027-12-10', 19.9], ['2028-11-29', 22.9]]);
  assert.equal((await veredito(10)).codigo, 'normal');

  // daí em diante é uma peça como as outras: muda de peso, a história acompanha
  await coletor.gravarLote(fonte, [porPeso(10, nome, 57.25, 0.8)], '2028-12-01');
  assert.deepEqual(await historia(10), [['2027-01-10', 37.8], ['2027-12-10', 39.8], ['2028-11-29', 45.8]]);
});

test('o que era guardado pelo quilo é convertido mesmo se o preço caiu no dia em que o peso apareceu', async () => {
  const nome = 'Alcatra com Maminha 1,2kg', semPeso = (preco) => ({ ...porPeso(17, nome, preco, 1), peso: null });
  await coletor.gravarLote(fonte, [semPeso(60)], '2026-06-09');
  await coletor.gravarLote(fonte, [semPeso(64.9)], '2026-12-14');
  await coletor.gravarLote(fonte, [porPeso(17, nome, 53.9, 1.2)], '2027-03-02');
  assert.deepEqual(await historia(17), [['2026-06-09', 72], ['2026-12-14', 77.88], ['2027-03-02', 64.68]]);
});

test('o peso 1 que a loja corrige depois: só converte se o preço guardado era o do quilo', async () => {
  await coletor.gravarLote(fonte, [porPeso(11, 'Panetone Frutas 400g', 11.95, 1), porPeso(12, 'Queijo Prato Fracionado', 49.9, 1)], '2026-11-29');
  await coletor.gravarLote(fonte, [porPeso(11, 'Panetone Frutas 400g', 29.88, 0.4), porPeso(12, 'Queijo Prato Fracionado', 49.9, 0.3)], '2026-11-30');
  assert.deepEqual(await historia(11), [['2026-11-29', 11.95]], 'já era o preço do panetone');
  assert.deepEqual(await historia(12), [['2026-11-29', 14.97]], 'era o do quilo');
  // a loja perde o peso por uns dias: o panetone de sempre não passa a custar R$ 29,88, nem parece ter crescido
  await coletor.gravarLote(fonte, [porPeso(11, 'Panetone Frutas 400g', 11.95, 1), porPeso(12, 'Queijo Prato Fracionado', 49.9, 1)], '2026-12-01');
  assert.deepEqual([await historia(11), await historia(12)], [[['2026-11-29', 11.95]], [['2026-11-29', 49.9]]]);
  assert.deepEqual(await db.prepare('SELECT gram_total AS g FROM embalagens WHERE item_id = ?').all(await idDe(11)), [{ g: 400 }]);
});

test('mudar de peso muitas vezes não vai comendo o preço', async () => {
  const nome = 'Linguiça Toscana Bandeja';
  await coletor.gravarLote(fonte, [porPeso(13, nome, 21.95, 0.5)], '2025-01-10');
  await coletor.gravarLote(fonte, [porPeso(13, nome, 21.95, 0.5)], '2026-03-01');
  await guardarAntigos(db, fonte.id, '2026-11-01');
  for (let k = 0; k < 20; k++) await coletor.gravarLote(fonte, [porPeso(13, nome, 29.9, k % 2 ? 0.5 : 0.487)], `2026-11-${String(k + 1).padStart(2, '0')}`);
  for (const [dia, preco] of (await historia(13)).slice(0, 2)) assert.ok(Math.abs(preco - 10.97) < 0.0003, `${dia}: ${preco}`);
  assert.equal((await precos(13)).length, 1, 'com o quilo parado em R$ 29,90, vinte pesos são um preço só');
});

test('trinta gramas a mais já são outro peso', async () => {
  const nome = 'Bacon em Cubos Bandeja';
  await coletor.gravarLote(fonte, [porPeso(16, nome, 44.9, 0.25)], '2026-11-29');
  await coletor.gravarLote(fonte, [porPeso(16, nome, 44.9, 0.28)], '2026-11-30');
  assert.deepEqual(await precos(16), [{ desde: '2026-11-29', ate: '2026-11-30', preco: 12.57, precoDe: null }]);
});

test('a coleta de ontem que passa da meia-noite não desfaz o peso de hoje', async () => {
  const nome = 'Maminha Bovina Peça', ver = async () => ({
    precos: await precos(14), pesos: await db.prepare('SELECT desde, kg FROM pesos WHERE item_id = ? ORDER BY desde').all(await idDe(14)),
    tamanhos: await db.prepare('SELECT dia, gram_total FROM embalagens WHERE item_id = ? ORDER BY dia').all(await idDe(14)),
    item: await db.prepare('SELECT gram_total, visto_ultimo FROM itens WHERE id = ?').get(await idDe(14)),
  });
  await coletor.gravarLote(fonte, [porPeso(14, nome, 40, 2)], '2026-11-28');
  await coletor.gravarLote(fonte, [porPeso(14, nome, 40, 1.5)], '2026-11-30'); // uma busca, à 0h05
  const antes = await ver();
  assert.equal(antes.item.gram_total, 1500);
  await coletor.gravarLote(fonte, [porPeso(14, nome, 40, 2)], '2026-11-29'); // a página que a coleta de ontem leu
  assert.deepEqual(await ver(), antes);
});

test('com o preço inventado do que está em falta não dá para saber se o 1 era o peso: espera voltar', async () => {
  const nome = 'Queijo Gouda Peça';
  await coletor.gravarLote(fonte, [porPeso(15, nome, 60, 1)], '2026-11-20');
  await coletor.gravarLote(fonte, [{ ...porPeso(15, nome, 9.5, 3), disponivel: false }], '2026-11-28');
  assert.deepEqual(await db.prepare('SELECT kg FROM pesos WHERE item_id = ?').all(await idDe(15)), [{ kg: 1 }]);
  await coletor.gravarLote(fonte, [porPeso(15, nome, 60, 3)], '2026-12-02');
  assert.equal((await historia(15))[0][1], 180);
  const v = await veredito(15);
  assert.deepEqual([v.preco, v.unit, v.codigo], [180, 60, 'normal']);
});

test('o tamanho é o que a loja cobra, mesmo quando o nome diz outra coisa', async () => {
  await coletor.gravarLote(fonte, [porPeso(3, 'Coxão Mole Bovino Bandeja 1kg', 50, 0.5)], '2026-12-01');
  const tamanho = () => idDe(3).then((id) => db.prepare('SELECT gram_total AS total, gram_un AS un FROM itens WHERE id = ?').get(id));
  assert.deepEqual(await tamanho(), { total: 500, un: 'g' });
  assert.equal((await veredito(3)).unit, 50);

  // reler os nomes (quando a regra dos tamanhos muda) também respeita o peso
  await reprocessarGramaturas(db);
  assert.deepEqual(await tamanho(), { total: 500, un: 'g' });
  assert.equal((await veredito(3)).unit, 50);
});

test('peso 1 não preenchido pela loja: vale o tamanho do nome, se for menor', async () => {
  await coletor.gravarLote(fonte, [
    porPeso(4, 'Panetone Frutas Tradicional 400g Poli', 11.95, 1),
    porPeso(5, 'Banana Prata 1,5kg', 9.45, 1), // aqui a loja cobra 1 kg mesmo
    porPeso(6, 'Tender Suíno Gourmet', 67.9, 1),
  ], '2026-12-01');
  const porQuilo = async (externo) => Math.round((await veredito(externo)).unit * 100) / 100;
  assert.equal(await porQuilo(4), 29.88);
  assert.equal(await porQuilo(5), 9.45);
  assert.equal(await porQuilo(6), 67.9);
});

test('nome que termina em "Kg", sem número: o preço é o do quilo', () => {
  const le = (nome) => { const r = extrairGramatura(nome); return [r.total, r.un, r.confianca]; };
  assert.deepEqual(le('Fígado Bovino Congelado Kg'), [1000, 'g', 'media']);
  assert.deepEqual(le('Linguiça de Pernil Resfriada KG'), [1000, 'g', 'media']);
  assert.equal(extrairGramatura('Balança Digital 5kg').total, 5000);
  assert.equal(extrairGramatura('Peito de Frango').confianca, 'baixa');
});
