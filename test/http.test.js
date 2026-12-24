// O cliente HTTP dos coletores, contra um servidor local: página com cookie, POST com o token e novas tentativas.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { getJson, getPagina, postJson } from '../src/http.js';

let servidor, base;
let pedidos = [];
let responder;

before(async () => {
  servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      pedidos.push({ metodo: req.method, url: req.url, headers: req.headers, corpo });
      responder(req, res);
    });
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => servidor.close());

const o = { intervalo: 0 };

test('getPagina devolve o HTML e os cookies da visita, sem os atributos', async () => {
  pedidos = [];
  responder = (req, res) => { res.setHeader('Set-Cookie', ['csrftoken=abc123; Path=/; SameSite=Lax', 'sessionid=zz; HttpOnly']); res.end('<p>oi</p>'); };
  const r = await getPagina(`${base}/categorias/x`, { ...o, params: { pagina: 2 } });
  assert.equal(r.texto, '<p>oi</p>');
  assert.deepEqual(r.cookies, ['csrftoken=abc123', 'sessionid=zz']);
  assert.equal(pedidos[0].metodo, 'GET');
  assert.equal(pedidos[0].url, '/categorias/x?pagina=2');
  assert.match(pedidos[0].headers.accept, /text\/html/);
});
