// A busca só pede uma loja ao banco quando ela mudou: o banco da nuvem tem um limite do que pode mandar no mês.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { avisar, criarCatalogo, HORA } from '../src/catalogo.js';
import { interpretarSimples, resolver } from '../src/busca.js';
import { hojeSP } from '../src/tempo.js';

let db, fontes, coletor;
const lidas = []; // cada vez que o catálogo de uma loja é pedido ao banco: [loja, a loja inteira?]
const dia = hojeSP();
const item = (id, nome, preco, extra = {}) => ({ idExterno: String(id), nome, categoria: 'Mercearia > Grãos', preco, link: 'l', ...extra });

before(async () => {
  db = await abrirBanco(':memory:');
  const preparar = db.prepare.bind(db);
  db.prepare = (sql) => {
    const p = preparar(sql);
    return /array_agg\(i\.nome/.test(sql) ? { ...p, all: (...a) => { lidas.push([a[0], a.length === 1]); return p.all(...a); } } : p;
  };
  const praca = await garantirPracaPadrao(db);
  fontes = Object.fromEntries((await fontesAtivas(db, praca.slug)).map((f) => [f.mercado, f]));
  coletor = criarColetor(db);
  await gravar('tenda', [item(1, 'Arroz Camil 5kg', 27.9, { marca: 'Camil' }), item(2, 'Feijão Preto Camil 1kg', 8.49, { marca: 'Camil' })]);
  await gravar('atacadao', [item(1, 'Arroz Tio João 5kg', 31.9, { marca: 'Tio João' })]);
});
after(() => db.fechar());

async function gravar(mercado, regs) {
  await coletor.gravarLote(fontes[mercado], regs, dia);
  await coletor.avaliarFonte(fontes[mercado], dia);
}
/** O que o banco teve de mandar enquanto `fn` rodava: ['tenda'], ['tenda (só alguns)']. */
async function lendo(fn) {
  lidas.length = 0;
  const r = await fn();
  const nome = (id) => Object.keys(fontes).find((m) => fontes[m].id === id);
  return [r, lidas.map(([id, tudo]) => (tudo ? nome(id) : `${nome(id)} (só alguns)`)).sort()];
}
const achar = (ind, q) => resolver(ind, interpretarSimples(ind, q)).flatMap((g) => g.itens.map((x) => ind.linhas.find((l) => l.item === x.item).n));
const MERCADOS = ['americanas', 'atacadao', 'savegnago', 'tenda'];
/** Um cofre como o cache da Vercel: guarda textos. */
const cofre = () => { const m = new Map(); return { m, ler: async (k) => m.get(k) ?? null, guardar: async (k, v) => { m.set(k, await v); } }; };
const guardou = async (c, n) => { while (c.m.size < n) await new Promise((r) => setTimeout(r, 5)); };

test('lê cada loja uma vez, e de novo só a que foi conferida', async () => {
  const catalogo = criarCatalogo(db);
  const [ind, primeira] = await lendo(() => catalogo.indice('mercado'));
  assert.deepEqual(primeira, MERCADOS);
  assert.deepEqual(achar(ind, 'arroz').sort(), ['arroz camil 5kg', 'arroz tio joao 5kg']);
  assert.deepEqual(await lendo(() => catalogo.indice('mercado')), [ind, []], 'nada mudou: o mesmo índice');

  await new Promise((r) => setTimeout(r, 2)); // o aviso é a hora, em milissegundos
  await gravar('tenda', [item(3, 'Arroz Prato Fino 5kg', 25.9)]);
  const [depois, segunda] = await lendo(() => catalogo.indice('mercado'));
  assert.deepEqual(segunda, ['tenda']);
  assert.equal(achar(depois, 'arroz').length, 3);
});

test('duas buscas ao mesmo tempo pedem o catálogo uma vez só', async () => {
  const catalogo = criarCatalogo(db);
  const [[a, b], pedidas] = await lendo(() => Promise.all([catalogo.indice('mercado'), catalogo.indice('mercado')]));
  assert.equal(a, b);
  assert.deepEqual(pedidas, MERCADOS);
});

test('a instância que acorda acha o catálogo no cofre, sem pedir nada ao banco', async () => {
  const c = cofre();
  const [ind] = await lendo(() => criarCatalogo(db, c).indice('mercado'));
  await guardou(c, 4);
  const [outra, pedidas] = await lendo(() => criarCatalogo(db, c).indice('mercado'));
  assert.deepEqual(pedidas, []);
  assert.deepEqual(outra.linhas, ind.linhas);
});

test('sem o cofre, ou com lixo nele, vale o banco', async () => {
  const fora = { ler: async () => { throw new Error('fora do ar'); }, guardar: () => {} };
  assert.deepEqual((await lendo(() => criarCatalogo(db, fora).indice('mercado')))[1], MERCADOS);
  assert.deepEqual((await lendo(() => criarCatalogo(db, { ...cofre(), ler: async () => 'lixo' }).indice('mercado')))[1], MERCADOS);
});

test('cofre que não responde não segura a busca: vale o banco, e a seguinte nem espera', { timeout: 15_000 }, async () => {
  const catalogo = criarCatalogo(db, { ler: () => new Promise(() => {}), guardar: () => {} });
  assert.deepEqual((await lendo(() => catalogo.indice('mercado')))[1], MERCADOS);
  assert.deepEqual((await lendo(() => catalogo.indice('mercado')))[1], []);
});

test('o banco falhou uma vez: a busca seguinte tenta de novo', async () => {
  let falha = true;
  const banco = { ...db, prepare: (sql) => (falha && /array_agg/.test(sql) ? { all: async () => { throw new Error('caiu'); } } : db.prepare(sql)) };
  const catalogo = criarCatalogo(banco);
  await assert.rejects(catalogo.indice('mercado'), /caiu/);
  falha = false;
  assert.equal(achar(await catalogo.indice('mercado'), 'feijao').length, 1);
});

test('durante a coleta, a busca só relê a loja de hora em hora', async () => {
  const { id } = fontes.savegnago;
  assert.ok(await avisar(db, id));
  assert.equal(await avisar(db, id, HORA), undefined);
  await db.prepare("UPDATE meta SET valor = ? WHERE chave = 'catalogo:' || ?::int").run(String(Date.now() - HORA), id);
  assert.ok(await avisar(db, id, HORA));
});

test('o que a busca ao vivo trouxe entra no índice sem reler a loja', async () => {
  const catalogo = criarCatalogo(db), aqui = await catalogo.indice('mercado');
  const { id } = fontes.tenda;
  const [mesmo, lidas] = await lendo(() => catalogo.juntar('mercado', [[id, ['1', '2']]]));
  assert.ok(mesmo === aqui, 'já conhecia tudo: o índice é o mesmo');
  assert.deepEqual(lidas, ['tenda (só alguns)']);

  await coletor.gravarLote(fontes.tenda, [item(9, 'Lentilha Kisabor 400g', 7.99)], dia);
  const [ind, pedidas] = await lendo(() => catalogo.juntar('mercado', [[id, ['9', 'nunca-visto']]]));
  assert.deepEqual(pedidas, ['tenda (só alguns)']);
  assert.deepEqual(achar(ind, 'lentilha'), ['lentilha kisabor 400g']);
  assert.equal(achar(ind, 'arroz').length, 3, 'o resto continua lá');
  assert.deepEqual(await lendo(() => catalogo.indice('mercado')), [ind, []]);
});

const linhaDe = (ind, nome) => ind.linhas.find((l) => l.n === nome);

test('a busca ao vivo traz o que já se conhecia por outro preço, em oferta ou de volta ao estoque', async () => {
  const { id } = fontes.tenda, arroz = (extra) => item(1, 'Arroz Camil 5kg', 27.9, { marca: 'Camil', ...extra });
  const catalogo = criarCatalogo(db);
  assert.equal(linhaDe(await catalogo.indice('mercado'), 'arroz camil 5kg').preco, 27.9);
  await coletor.gravarLote(fontes.tenda, [arroz({ preco: 19.9 })], dia);
  assert.equal(linhaDe(await catalogo.juntar('mercado', [[id, ['1']]]), 'arroz camil 5kg').preco, 19.9);
  await coletor.gravarLote(fontes.tenda, [arroz({ preco: 19.9, disponivel: false })], dia);
  assert.equal(linhaDe(await catalogo.juntar('mercado', [[id, ['1']]]), 'arroz camil 5kg').disp, 0);
  for (const oferta of [0, 1]) {
    await coletor.gravarLote(fontes.tenda, [arroz(oferta ? { anunciada: true, precoDe: 35 } : {})], dia);
    assert.equal(linhaDe(await catalogo.juntar('mercado', [[id, ['1']]]), 'arroz camil 5kg').anuncia, oferta);
  }
  await gravar('tenda', [arroz()]);
});

test('duas buscas ao vivo ao mesmo tempo: nenhuma perde o que a outra trouxe', async () => {
  const { id } = fontes.tenda, catalogo = criarCatalogo(db);
  await catalogo.indice('mercado');
  await coletor.gravarLote(fontes.tenda, [item(10, 'Canjica Yoki 500g', 5.99), item(11, 'Grão de Bico Yoki 500g', 9.99)], dia);
  await Promise.all([catalogo.juntar('mercado', [[id, ['10']]]), catalogo.juntar('mercado', [[id, ['11']]])]);
  const ind = await catalogo.indice('mercado');
  assert.deepEqual([achar(ind, 'canjica'), achar(ind, 'grao de bico')], [['canjica yoki 500g'], ['grao de bico yoki 500g']]);
});

test('quem avisa as outras instâncias também relê a loja: a dela podia ser a de antes da coleta', async () => {
  const { id } = fontes.tenda, catalogo = criarCatalogo(db);
  await catalogo.indice('mercado');
  await db.prepare("UPDATE meta SET valor = ? WHERE chave = 'catalogo:' || ?::int").run(String(Date.now() - 2 * HORA), id);
  await catalogo.indice('mercado');
  await coletor.gravarLote(fontes.tenda, [item(2, 'Feijão Preto Camil 1kg', 4.99, { marca: 'Camil' }), item(12, 'Quinoa Yoki 200g', 15.9)], dia);
  const [ind, pedidas] = await lendo(() => catalogo.juntar('mercado', [[id, ['12']]]));
  assert.deepEqual(pedidas, ['tenda', 'tenda (só alguns)']);
  assert.equal(linhaDe(ind, 'feijao preto camil 1kg').preco, 4.99);
  await gravar('tenda', [item(2, 'Feijão Preto Camil 1kg', 8.49, { marca: 'Camil' })]);
});

test('na farmácia só conta como oferta a que o histórico confirmou', async () => {
  await gravar('rosario', [item(1, 'Dipirona 500mg 10 Comprimidos', 5, { precoDe: 20, anunciada: true, categoria: 'Medicamentos > Dor' })]);
  await gravar('tenda', [item(5, 'Café Pilão 500g', 15, { precoDe: 20, anunciada: true })]);
  const catalogo = criarCatalogo(db);
  const de = async (tipo, nome) => (({ oferta, anuncia, disp }) => ({ oferta, anuncia, disp }))((await catalogo.indice(tipo)).linhas.find((l) => l.n.startsWith(nome)));
  assert.deepEqual(await de('farmacia', 'dipirona'), { oferta: 0, anuncia: 1, disp: 1 });
  assert.deepEqual(await de('mercado', 'cafe'), { oferta: 1, anuncia: 1, disp: 1 });
});
