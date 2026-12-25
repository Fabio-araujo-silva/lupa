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

test('Tenda: na conferência de um em um, três recusas seguidas encerram o dia', async () => {
  const lista = Array.from({ length: 8 }, (_, k) => ({ token: `p${k}` }));
  const r = await comTenda(() => 403, () => tenda.executar({ ref: '9' }, { tipo: 'acompanhar', dados: {} }, null, { prazo: Infinity, aoLote: async () => {}, acompanhar: async () => lista }));
  assert.deepEqual([r.cursor, r.pedidos, r.erros], [null, 3, 3]);
  assert.match(r.detalhe, /HTTP 403/);
});
