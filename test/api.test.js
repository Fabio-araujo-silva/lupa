// A API por dentro (sem HTTP): o que depende do modo escolhido na tela, mercado ou farmácia.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = ':memory:';
process.env.LUPA_IA = 'off';
process.env.CRON_SECRET = 'segredo-de-teste';
const { criarApp } = await import('../src/app.js');
const { chamarColeta, lerSo } = await import('../src/nuvem.js');
const { fontesAtivas } = await import('../src/pracas.js');

const FARMACIAS = ['drogariasp', 'rosario', 'nissei'];
const pedidos = [];
let app;
const pedir = async (metodo, caminho, corpo) => {
  const [status, r] = await app.api({ method: metodo, headers: {} }, new URL(caminho, 'http://x'), corpo);
  assert.equal(status, 200, JSON.stringify(r));
  return r;
};

before(async () => { app = await criarApp({ publico: false, disparar: (o) => pedidos.push(o) }); });
after(() => app.db.fechar());

test('o estado diz o tipo de cada loja e traz os números dos dois modos', async () => {
  const e = await pedir('GET', '/api/estado');
  assert.deepEqual(e.fontes.filter((f) => f.tipo === 'farmacia').map((f) => f.mercado), FARMACIAS);
  assert.deepEqual([e.resumos.mercado.lojas, e.resumos.farmacia.lojas], [4, 3]);
});

test('"Coletar agora" vale para as lojas do modo da tela; sem dizer o modo, para todas', async () => {
  await pedir('POST', '/api/coletar', { forcar: true, tipo: 'farmacia' });
  await pedir('POST', '/api/coletar', { forcar: true });
  assert.deepEqual(pedidos, [{ forcar: true, so: FARMACIAS }, { forcar: true, so: null }]);
});
