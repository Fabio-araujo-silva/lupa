// A busca que não acha nada pergunta às lojas na hora. Aqui, uma delas demora.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = ':memory:';
process.env.LUPA_IA = 'off';
const { criarApp } = await import('../src/app.js');
const { MERCADOS } = await import('../src/mercados/index.js');

const originais = new Map(Object.entries(MERCADOS).map(([m, x]) => [m, x.modulo]));
const responde = (mercado, fn) => { MERCADOS[mercado].modulo = { ...originais.get(mercado), buscarAoVivo: fn }; };
const produto = (id, nome, preco) => ({ idExterno: String(id), nome, categoria: 'Mercearia > Grãos', preco, link: 'l' });
let app, sobrou;
const buscar = async (q) => (await app.api({ method: 'GET', headers: {} }, new URL(`/api/busca?tipo=mercado&q=${q}`, 'http://x')))[1].grupos.flatMap((g) => g.itens.map((x) => x.nome));

before(async () => {
  for (const m of originais.keys()) responde(m, async () => []);
  app = await criarApp({ publico: false, esperaAoVivo: 60, depois: (p) => { sobrou = p; } });
});
after(async () => {
  for (const [m, modulo] of originais) MERCADOS[m].modulo = modulo;
  await app.db.fechar();
});

test('a loja que responde a tempo já aparece', async () => {
  responde('atacadao', async (f, termo) => (termo === 'canjica' ? [produto(1, 'Canjica Yoki 500g', 5.99)] : []));
  assert.deepEqual(await buscar('canjica'), ['Canjica Yoki 500g']);
});

test('a que responde depois do prazo aparece na busca seguinte', async () => {
  responde('tenda', async (f, termo) => {
    if (termo !== 'lentilha') return [];
    await new Promise((ok) => setTimeout(ok, 400));
    return [produto(2, 'Lentilha Kisabor 400g', 7.99)];
  });
  assert.deepEqual(await buscar('lentilha'), []);
  await sobrou;
  assert.deepEqual(await buscar('lentilha'), ['Lentilha Kisabor 400g']);
});
