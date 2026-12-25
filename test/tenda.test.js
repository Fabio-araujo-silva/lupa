// O Tenda recusa pedidos de vez em quando (HTTP 403 e 429): a coleta tem de parar, e não insistir.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as tenda from '../src/mercados/tenda.js';

/** O Tenda com um site de mentira, sem a pausa entre os pedidos: `responder(url)` devolve o JSON ou o número do erro. */
async function comTenda(responder, fazer) {
  const { fetch: real, setTimeout: espera } = globalThis, pedidos = [];
  globalThis.setTimeout = (f, ms, ...a) => espera(f, 0, ...a);
  globalThis.fetch = async (url) => {
    pedidos.push(String(url));
    const r = responder(String(url));
    return typeof r === 'number' ? new Response('{}', { status: r }) : new Response(JSON.stringify(r));
  };
  try { return { ...(await fazer()), pedidos: pedidos.length }; } finally { Object.assign(globalThis, { fetch: real, setTimeout: espera }); }
}

test('Tenda: uma página recusada não perde o corredor; três seguidas passam a recusa adiante', async () => {
  const produto = (id) => ({ id, name: `Produto ${id}`, price: 5, inventory: [{ branchId: 9, totalAvailable: 3 }] });
  const tarefa = { tipo: 'listagem', dados: { id: 1, departamento: 'Mercearia', previstas: 4 } };
  const ler = async (recusadas) => {
    const gravados = [], pedidas = [];
    const fazer = () => tenda.executar({ ref: '9' }, tarefa, null, { prazo: Infinity, aoLote: async (ls) => { gravados.push(...ls.map((l) => l.nome.at(-1))); } });
    const r = await comTenda((url) => {
      const n = Number(new URL(url).searchParams.get('page'));
      pedidas.push(n);
      return recusadas(n) ? 403 : { products: n > 4 ? [] : [produto(n)] };
    }, async () => { try { return await fazer(); } catch (e) { return { status: e.status }; } });
    return { ...r, gravados: gravados.join(''), pedidas: pedidas.join('') };
  };
  const uma = await ler((n) => n === 2);
  assert.deepEqual([uma.cursor, uma.erros, uma.gravados], [null, 1, '134']);
  const fechou = await ler((n) => n > 1);
  assert.deepEqual([fechou.status, fechou.gravados, fechou.pedidas], [403, '1', '1234'], 'o que já foi lido está gravado');
});

test('Tenda: na conferência de um em um, três recusas seguidas encerram o dia', async () => {
  const lista = Array.from({ length: 8 }, (_, k) => ({ token: `p${k}` }));
  const r = await comTenda(() => 403, () => tenda.executar({ ref: '9' }, { tipo: 'acompanhar', dados: {} }, null, { prazo: Infinity, aoLote: async () => {}, acompanhar: async () => lista }));
  assert.deepEqual([r.cursor, r.pedidos, r.erros], [null, 3, 0], 'e o dia não conta como incompleto: as listas foram lidas');
  assert.match(r.detalhe, /HTTP 403/);
});

test('Tenda: na conferência de um em um, só conta como falha o que o site não soube responder', async () => {
  const respostas = { some: 404, vazio: 400, cai: 500, recusa: 403 }, lista = [...Object.keys(respostas), 'ok'].map((token) => ({ token }));
  const lidos = [], ver = (url) => respostas[url.split('/').pop()] ?? { id: 1, name: 'Café 500g', price: 5, inventory: [{ branchId: 9, totalAvailable: 3 }] };
  const r = await comTenda(ver, () => tenda.executar({ ref: '9' }, { tipo: 'acompanhar', dados: {} }, null,
    { prazo: Infinity, aoLote: async (ls) => { lidos.push(...ls.map((l) => l.nome)); }, acompanhar: async () => lista }));
  assert.deepEqual([r.cursor, r.paginas, r.erros, lidos], [null, 5, 1, ['Café 500g']]);
});
