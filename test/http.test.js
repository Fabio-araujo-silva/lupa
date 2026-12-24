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

test('postJson manda JSON ou formulário, com os cabeçalhos da visita', async () => {
  pedidos = [];
  responder = (req, res) => res.end('{"precos":{"1":[]}}');
  assert.deepEqual(await postJson(`${base}/p`, { produtos: ['1'] }, { ...o, headers: { Cookie: 'csrftoken=abc', 'X-CSRFToken': 'abc' } }), { precos: { 1: [] } });
  assert.equal(pedidos[0].metodo, 'POST');
  assert.equal(pedidos[0].corpo, '{"produtos":["1"]}');
  assert.equal(pedidos[0].headers['content-type'], 'application/json');
  assert.equal(pedidos[0].headers.cookie, 'csrftoken=abc');
  await postJson(`${base}/p`, new URLSearchParams([['ids[]', '1'], ['ids[]', '2']]), o);
  assert.equal(pedidos[1].corpo, 'ids%5B%5D=1&ids%5B%5D=2');
  assert.match(pedidos[1].headers['content-type'], /x-www-form-urlencoded/);
});

test('4xx não é repetido; getJson aceita corpo vazio só quando pedem', async () => {
  pedidos = [];
  responder = (req, res) => { res.statusCode = 404; res.end('nada'); };
  await assert.rejects(getPagina(`${base}/x`, o), (e) => e.status === 404);
  assert.equal(pedidos.length, 1);
  responder = (req, res) => res.end('');
  assert.equal(await getJson(`${base}/x`, { ...o, vazioOk: true }), null);
  await assert.rejects(getJson(`${base}/x`, { ...o, tentativas: 1 }), /HTTP 200/);
});
