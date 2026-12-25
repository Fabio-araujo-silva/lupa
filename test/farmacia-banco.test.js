// Mercado e farmácia no mesmo banco, sem se misturar: ofertas, números do topo, ficha, busca e comparação.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { criarConsultas } from '../src/consulta.js';
import { interpretarSimples, resolver } from '../src/busca.js';
import { criarCatalogo } from '../src/catalogo.js';
import { repetirCarrinho } from '../src/carrinho.js';

const DIA = '2026-12-24';
const REMEDIO = 'Medicamentos > Dipirona';
let db, praca, fontes, coletor, consultas;
const item = (id, nome, preco, extra = {}) => ({
  idExterno: String(id), nome, marca: null, categoria: REMEDIO, preco, precoDe: preco * 1.5, anunciada: true, disponivel: true, link: 'l', imagem: null, ...extra,
});

before(async () => {
  db = await abrirBanco(':memory:');
  praca = await garantirPracaPadrao(db);
  fontes = Object.fromEntries((await fontesAtivas(db, praca.slug)).map((f) => [f.mercado, f]));
  coletor = criarColetor(db);
  consultas = criarConsultas(db);
  const fralda = '7890000000017', novalgina = '7890000000024';
  await coletor.gravarLote(fontes.savegnago, [
    item(1, 'Fralda Pampers XG 58 Unidades', 80, { ean: fralda, categoria: 'Bebês > Fraldas' }),
    item(2, 'Creme de Leite Nestlé 200g', 4, { categoria: 'Mercearia > Cremes' }),
  ], DIA);
  await coletor.gravarLote(fontes.drogariasp, [
    item(1, 'Fralda Pampers XG 58 Unidades', 95, { ean: fralda, categoria: 'Mãe e bebê > Fraldas' }),
    item(2, 'Analgésico Novalgina 1g Dipirona 10 Comprimidos', 22, { ean: novalgina, marca: 'Novalgina' }),
    item(3, 'Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos', 9, { marca: 'EMS' }),
    item(4, 'Dipirona Monoidratada 1g Genérico EMS 20 Comprimidos', 16, { marca: 'EMS' }),
  ], DIA);
  await coletor.gravarLote(fontes.rosario, [
    item(7, 'Novalgina 1G 10Comprimidos', 18.5, { ean: novalgina, marca: 'NOVALGINA', categoria: 'Medicamentos > Analgésicos e antitérmicos' }),
  ], DIA);
});
after(() => db.fechar());

test('a praça já vem com as farmácias, cada uma com o seu tipo', async () => {
  assert.deepEqual(Object.keys(fontes), ['savegnago', 'atacadao', 'tenda', 'americanas', 'drogariasp', 'rosario', 'nissei']);
});

test('o mesmo código de barras só é comparado entre lojas do mesmo tipo', async () => {
  const f = await consultas.ofertas({ praca: praca.slug, tipo: 'farmacia', ordem: 'preco' });
  const por = Object.fromEntries(f.itens.map((c) => [`${c.mercado}:${c.nome}`, c]));
  assert.equal(por['drogariasp:Fralda Pampers XG 58 Unidades'].outro, null, 'a fralda do Savegnago não entra na conta da farmácia');
  assert.equal(por['rosario:Novalgina 1G 10Comprimidos'].menorDaCidade, true);
  assert.deepEqual(por['drogariasp:Analgésico Novalgina 1g Dipirona 10 Comprimidos'].outro.mercado, 'rosario');
});

test('a lista de ofertas é de um tipo só, e a loja do outro tipo não filtra nada', async () => {
  const mercado = await consultas.ofertas({ praca: praca.slug });
  assert.deepEqual([...new Set(mercado.itens.map((c) => c.mercado))], ['savegnago'], 'sem dizer o tipo, é mercado');
  assert.deepEqual(mercado.contagem.mercado, { savegnago: 2 });
  const farmacia = await consultas.ofertas({ praca: praca.slug, tipo: 'farmacia' });
  assert.equal(farmacia.total, 5);
  assert.deepEqual(farmacia.contagem.mercado, { drogariasp: 4, rosario: 1 });
  assert.deepEqual(farmacia.contagem.setor, { medicamentos: 4, bebe: 1 });
  assert.equal((await consultas.ofertas({ praca: praca.slug, tipo: 'farmacia', mercado: 'savegnago' })).total, 5);
  assert.equal((await consultas.ofertas({ praca: praca.slug, tipo: 'farmacia', mercado: 'rosario' })).total, 1);
  assert.equal((await consultas.ofertas({ praca: praca.slug, mercado: 'rosario' })).total, 1, 'só a loja já diz o tipo');
});

test('os números do topo saem separados', async () => {
  const r = await consultas.resumos(praca.slug);
  assert.deepEqual([r.mercado.lojas, r.mercado.produtos, r.mercado.ofertas], [4, 2, 2]);
  assert.deepEqual([r.farmacia.lojas, r.farmacia.produtos, r.farmacia.ofertas], [3, 5, 5]);
  assert.deepEqual(r.farmacia.cidade, { menor: 1, outro: 1, comparadas: 2 });
});

test('na ficha: o preço de cada comprimido, a mesma dose em outra caixa e só as farmácias', async () => {
  const achar = async (nome) => (await consultas.ofertas({ praca: praca.slug, tipo: 'farmacia' })).itens.find((c) => c.nome === nome);
  const g = await achar('Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos');
  assert.deepEqual(g.unit, { valor: 0.9, un: 'un' });
  const ficha = await consultas.produto(g.fonte, g.item, praca.slug);
  assert.deepEqual(ficha.tamanhos.map((t) => t.nome), ['Dipirona Monoidratada 1g Genérico EMS 20 Comprimidos']);
  const fralda = await achar('Fralda Pampers XG 58 Unidades');
  assert.deepEqual((await consultas.produto(fralda.fonte, fralda.item, praca.slug)).mercados.map((m) => m.mercado), ['drogariasp']);
});

test('a busca olha só as lojas do modo escolhido', async () => {
  const nomes = async (tipo, q) => {
    const indice = await criarCatalogo(db).indice(tipo);
    const pares = resolver(indice, interpretarSimples(indice, q)).flatMap((g) => g.itens.map((x) => [x.fonte, x.item]));
    return (await consultas.cartoes(pares)).map((c) => `${c.mercado}:${c.nome}`);
  };
  assert.deepEqual(await nomes('mercado', 'fralda'), ['savegnago:Fralda Pampers XG 58 Unidades']);
  assert.deepEqual(await nomes('farmacia', 'fralda'), ['drogariasp:Fralda Pampers XG 58 Unidades']);
  assert.deepEqual(await nomes('mercado', 'dipirona'), []);
  assert.equal((await nomes('farmacia', 'dipirona')).length, 3);
});

test('ao repetir a compra, o "de/por" da farmácia só é oferta depois que o histórico confirma', async () => {
  const mudancas = async (tipo, nome) => {
    const indice = await criarCatalogo(db).indice(tipo);
    const { id } = await db.prepare('SELECT i.id FROM itens i JOIN fontes f ON f.mercado = i.mercado WHERE i.nome = ? AND f.id = ANY(?::int[])').get(nome, [fontes.savegnago.id, fontes.drogariasp.id]);
    const l = indice.linhas.find((x) => x.item === Number(id));
    const itens = [{ id: 'a', titulo: nome, termos: [nome], evitar: [], parecidos: [] }];
    return repetirCarrinho(indice, itens, [{ id: 'a', fonte: l.fonte, item: l.item, preco: l.preco, nome, qtd: 1 }], { mercados: [l.mercado] }).mudancas.map((m) => m.tipo);
  };
  assert.deepEqual(await mudancas('farmacia', 'Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos'), []);
  assert.deepEqual(await mudancas('mercado', 'Creme de Leite Nestlé 200g'), ['oferta'], 'no mercado continua como era');
});

test('código de barras que chega depois: a fila começa pelo que as outras vendem, e o produto passa a ser comparado', async () => {
  await coletor.gravarLote(fontes.nissei, [
    item(50, 'Escova Dental Curaprox 5460', 40, { categoria: 'Higiene pessoal > Escova dental' }),
    item(51, 'Analgésico Novalgina 1g 10 Comprimidos', 17, { anunciada: false, precoDe: null }),
    item(52, 'Novalgina 1g 20 Comprimidos', 30),
  ], DIA);
  const fila = await coletor.semCodigo(fontes.nissei, DIA, 10);
  assert.deepEqual(fila.map((f) => f.idExterno), ['51', '50', '52'], 'a Novalgina de 10 as outras também vendem; a de 20, não');
  assert.deepEqual(Object.keys(fila[0]), ['id', 'idExterno', 'link']);
  assert.equal((await coletor.semCodigo(fontes.nissei, DIA, 1)).length, 1);

  const produto = async (id) => (await db.prepare('SELECT p.id, p.ean FROM itens i JOIN produtos p ON p.id = i.produto_id WHERE i.id = ?').get(id));
  const veredito = async (id) => db.prepare('SELECT cidade, outro_preco AS outro FROM vereditos WHERE item_id = ?').get(id);
  const rosario = (await db.prepare("SELECT id FROM itens WHERE mercado = 'rosario' AND id_externo = '7'").get()).id;
  const antigo = (await produto(fila[0].id)).id;
  await coletor.guardarCodigo(fontes.nissei, fila[0].id, '7890000000024', DIA);
  assert.deepEqual(await produto(fila[0].id), await produto(rosario), 'virou o mesmo produto da Rosário');
  assert.equal(await db.prepare('SELECT 1 FROM produtos WHERE id = ?').get(antigo), undefined, 'o cadastro antigo ficou vazio e saiu');
  assert.deepEqual([(await veredito(fila[0].id)).cidade, (await veredito(rosario)).cidade, (await veredito(rosario)).outro], [1, -1, 17], 'os dois lados da comparação');

  // código que ninguém mais tem; página sem código; e a próxima coleta não desfaz nada
  await coletor.guardarCodigo(fontes.nissei, fila[1].id, '7890000000031', DIA);
  await coletor.guardarCodigo(fontes.nissei, fila[2].id, null, DIA);
  assert.equal((await produto(fila[1].id)).ean, '7890000000031');
  assert.deepEqual(await coletor.semCodigo(fontes.nissei, DIA, 10), []);
  assert.deepEqual((await coletor.semCodigo(fontes.nissei, '2027-03-01', 10)).length, 0, 'sumiu do site: não vale abrir');
  await coletor.guardarCodigo(fontes.nissei, fila[2].id, null, DIA, true);
  assert.deepEqual([(await coletor.semCodigo(fontes.nissei, '2026-12-26', 10)).length, (await coletor.semCodigo(fontes.nissei, '2026-12-28', 10)).length], [0, 1], 'a página que falhou volta à fila em três dias');
  await coletor.gravarLote(fontes.nissei, [item(51, 'Analgésico Novalgina 1g 10 Comprimidos', 16.5)], '2026-12-25');
  assert.equal((await produto(fila[0].id)).ean, '7890000000024');
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM precos WHERE item_id = ?').get(fila[0].id)).n, 2, 'o histórico do produto continua com ele');
});

test('a página geral do site não apaga a categoria fina que outra página deu', async () => {
  const categoria = async () => (await db.prepare("SELECT categoria FROM itens WHERE mercado = 'nissei' AND id_externo = '60'").get()).categoria;
  await coletor.gravarLote(fontes.nissei, [item(60, 'Ritalina 10mg 30 Comprimidos', 45.9, { categoria: 'Medicamentos > Neurológico' })], DIA);
  await coletor.gravarLote(fontes.nissei, [item(60, 'Ritalina 10mg 30 Comprimidos', 45.9, { categoria: 'Medicamentos' })], DIA);
  assert.equal(await categoria(), 'Medicamentos > Neurológico');
  await coletor.gravarLote(fontes.nissei, [item(60, 'Ritalina 10mg 30 Comprimidos', 45.9, { categoria: 'Vitaminas e suplementos' })], DIA);
  assert.equal(await categoria(), 'Vitaminas e suplementos', 'outra seção é mudança de verdade');
});

test('os produtos já conhecidos, para perguntar só o preço de hoje', async () => {
  const r = await coletor.conhecidos(fontes.drogariasp, DIA, 0, 2);
  assert.deepEqual(r.map((i) => [i.idExterno, i.disponivel]), [['1', 1], ['2', 1]]);
  assert.equal((await coletor.conhecidos(fontes.drogariasp, DIA, r[1].id, 50)).length, 2, 'continua de onde parou');
  assert.equal((await coletor.conhecidos(fontes.drogariasp, '2027-01-10', 0, 50)).length, 0, 'o que sumiu há muito tempo não é mais acompanhado');
});

test('quem só perguntou o preço grava só o preço: o cadastro continua o que era', async () => {
  const ficha = () => db.prepare(`SELECT i.nome, i.marca, i.categoria, i.setor, i.link, i.imagem, i.familia, i.gram_total, i.visto_ultimo, p.ean
    FROM itens i JOIN produtos p ON p.id = i.produto_id WHERE i.mercado = 'drogariasp' AND i.id_externo = '70'`).get();
  const precos = () => db.prepare(`SELECT p.desde, p.ate, p.preco FROM precos p JOIN itens i ON i.id = p.item_id
    WHERE i.mercado = 'drogariasp' AND i.id_externo = '70' ORDER BY p.desde`).all();
  const so = (preco) => ({ idExterno: '70', preco, precoDe: null, anunciada: false, disponivel: true, ean: null, marca: null, categoria: null });
  await coletor.gravarLote(fontes.drogariasp, [item(70, 'Losartana Potássica 50mg EMS 30 Comprimidos', 12.9,
    { ean: '7890000000700', marca: 'EMS', categoria: 'Medicamentos > Pressão', link: 'https://loja/losartana', imagem: 'https://loja/losartana.jpg', precoDe: null, anunciada: false })], DIA);
  const antes = await ficha();
  assert.deepEqual(await coletor.gravarLote(fontes.drogariasp, [so(12.9)], '2026-12-25'), [], 'o mesmo preço não é novidade');
  assert.deepEqual(await ficha(), { ...antes, visto_ultimo: '2026-12-25' });
  assert.equal((await coletor.gravarLote(fontes.drogariasp, [so(9.9)], '2026-12-26')).length, 1);
  assert.deepEqual(await ficha(), { ...antes, visto_ultimo: '2026-12-26' }, 'mudou o preço, e só');
  assert.deepEqual(await precos(), [{ desde: DIA, ate: '2026-12-25', preco: 12.9 }, { desde: '2026-12-26', ate: '2026-12-26', preco: 9.9 }]);
  assert.deepEqual(await coletor.gravarLote(fontes.drogariasp, [{ ...so(5), idExterno: 'nunca visto' }], '2026-12-26'), [], 'sem nome não se cria produto');
});

test('menor preço por unidade: no mercado o quilo vem antes, e na farmácia, o comprimido', async () => {
  const nomes = async (tipo) => (await consultas.ofertas({ praca: praca.slug, tipo, ordem: 'unidade' })).itens.map((c) => c.nome);
  assert.deepEqual(await nomes('mercado'), ['Creme de Leite Nestlé 200g', 'Fralda Pampers XG 58 Unidades'], 'R$ 1,38 por fralda não disputa com R$ 20 por quilo');
  await coletor.gravarLote(fontes.drogariasp, [item(9, 'Xarope de Guaco Herbarium 120ml', 1, { categoria: 'Medicamentos > Tosse' })], DIA);
  const f = await nomes('farmacia');
  assert.deepEqual(f.slice(0, 2), ['Dipirona Monoidratada 1g Genérico EMS 20 Comprimidos', 'Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos'], 'R$ 0,80 e R$ 0,90 o comprimido');
  assert.ok(f.indexOf('Xarope de Guaco Herbarium 120ml') > f.indexOf('Analgésico Novalgina 1g Dipirona 10 Comprimidos'), 'o que se mede em ml, mesmo o mais barato, vem depois');
  assert.equal(f.at(-1), 'Escova Dental Curaprox 5460', 'e quem não diz o tamanho, por último');
});
