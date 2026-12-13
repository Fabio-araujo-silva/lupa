// Testa a chamada de IA sem gastar nada: um servidor local faz o papel da API do Claude,
// confere o pedido que a Lupa manda e devolve uma resposta no formato real.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';

let servidor;
let pedidos = [];
let responder;

before(async () => {
  servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const pedido = { url: req.url, headers: req.headers, corpo: JSON.parse(corpo || '{}') };
      pedidos.push(pedido);
      const r = responder(pedido);
      res.writeHead(r.status || 200, { 'content-type': 'application/json', 'request-id': 'req_teste' });
      res.end(JSON.stringify(r.json));
    });
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${servidor.address().port}`;
  process.env.ANTHROPIC_API_KEY = 'chave-de-teste';
});

after(() => servidor.close());

const mensagem = (objeto, extra = {}) => ({
  status: 200,
  json: {
    id: 'msg_teste', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
    content: [{ type: 'text', text: JSON.stringify(objeto) }],
    stop_reason: 'end_turn', stop_sequence: null,
    usage: { input_tokens: 700, output_tokens: 90 },
    ...extra,
  },
});

function bancoVazio() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE buscas_ia (consulta TEXT PRIMARY KEY, resposta TEXT NOT NULL, modelo TEXT, criada TEXT)');
  return db;
}

test('interpreta a busca, guarda no banco e não chama a API de novo', async () => {
  const { criarIA } = await import('../src/ia.js');
  pedidos = [];
  responder = () => mensagem({
    entendi: 'Nescau é achocolatado em pó: mostro o Nescau primeiro e depois as outras marcas.',
    grupos: [{ titulo: 'Achocolatado em pó', marca: 'Nescau', termos: ['achocolatado'], evitar: [] }],
  });
  const db = bancoVazio();
  const ia = criarIA(db, { modelo: 'claude-opus-5-5' });

  const r = await ia.interpretar('Nescal');
  assert.equal(r.modo, 'ia');
  assert.equal(r.doCache, false);
  assert.equal(r.grupos[0].marca, 'Nescau');
  assert.deepEqual(r.grupos[0].termos, ['achocolatado']);

  // o pedido: modelo, esforço baixo, formato estruturado e o fallback automático
  assert.equal(pedidos.length, 1);
  const p = pedidos[0];
  assert.match(p.url, /^\/v1\/messages/);
  assert.equal(p.corpo.model, 'claude-opus-5-5');
  assert.equal(p.corpo.output_config.effort, 'low');
  assert.equal(p.corpo.output_config.format.type, 'json_schema');
  assert.ok(p.corpo.output_config.format.schema.properties.grupos, 'o esquema descreve os grupos');
  assert.equal(p.corpo.fallbacks, 'default');
  assert.match(String(p.headers['anthropic-beta']), /server-side-fallback-2026-07-01/);
  assert.equal(p.corpo.thinking, undefined, 'não manda configuração de raciocínio (o modelo decide)');
  assert.equal(p.corpo.temperature, undefined);
  assert.match(p.corpo.messages[0].content, /Nescal/);

  // segunda vez (até com outra grafia de maiúsculas/acentos): vem do banco
  const de_novo = await ia.interpretar('  NESCAL ');
  assert.equal(de_novo.doCache, true);
  assert.equal(pedidos.length, 1);
  assert.equal(ia.estado().ligada, true);
  assert.equal(ia.estado().salvas, 1);
});

test('recusa da IA ou resposta vazia: devolve null (a busca cai no modo simples)', async () => {
  const { criarIA } = await import('../src/ia.js');
  const db = bancoVazio();
  const ia = criarIA(db, { modelo: 'claude-opus-5-5' });

  responder = () => ({ status: 200, json: { ...mensagem({}).json, content: [], stop_reason: 'refusal' } });
  assert.equal(await ia.interpretar('qualquer coisa'), null);
  assert.equal(ia.estado().ligada, false);

  responder = () => mensagem({ entendi: 'x', grupos: [] });
  assert.equal(await ia.interpretar('outra coisa'), null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM buscas_ia').get().n, 0, 'nada inútil fica guardado');
});

test('chave inválida: devolve null e para de tentar por um tempo', async () => {
  const { criarIA } = await import('../src/ia.js');
  const db = bancoVazio();
  const ia = criarIA(db, { modelo: 'claude-opus-5-5' });
  pedidos = [];
  responder = () => ({ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });

  assert.equal(await ia.interpretar('arroz'), null);
  assert.equal(await ia.interpretar('feijao'), null);
  assert.equal(pedidos.length, 1, 'a segunda busca nem chega a chamar a API');
  assert.equal(ia.estado().ligada, false);
  assert.match(ia.estado().motivo, /credencial/);
});

test('modelo sem fallback automático usa a API estável', async () => {
  const { criarIA } = await import('../src/ia.js');
  const db = bancoVazio();
  const ia = criarIA(db, { modelo: 'claude-haiku-5-5' });
  pedidos = [];
  responder = () => mensagem({ entendi: 'Lã de aço.', grupos: [{ titulo: 'Lã de aço', marca: 'Bombril', termos: ['la de aco', 'esponja de aco'], evitar: [] }] });

  const r = await ia.interpretar('bombril');
  assert.equal(r.grupos[0].termos.length, 2);
  assert.equal(pedidos[0].corpo.model, 'claude-haiku-5-5');
  assert.equal(pedidos[0].corpo.fallbacks, undefined);
  assert.equal(pedidos[0].corpo.output_config.format.type, 'json_schema');
});

test('IA desligada no .env: não chama nada', async () => {
  const { criarIA } = await import('../src/ia.js');
  const ia = criarIA(bancoVazio(), { modelo: 'claude-opus-5-5', desligada: true });
  pedidos = [];
  assert.equal(await ia.interpretar('arroz'), null);
  assert.equal(pedidos.length, 0);
  assert.equal(ia.estado().ligada, false);
});
