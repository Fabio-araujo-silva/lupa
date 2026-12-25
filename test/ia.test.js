// Testa a chamada de IA sem gastar nada: um servidor local faz o papel da API do Claude,
// confere o pedido que a Lupa manda e devolve uma resposta no formato real.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { abrirBanco } from '../src/banco.js';

let servidor;
let banco;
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
  banco = await abrirBanco(':memory:');
});

after(async () => {
  servidor.close();
  await banco.fechar();
});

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

/** Uma busca entendida pela IA; sem critério, a não ser que o teste diga. */
const busca = (campos) => mensagem({ ordenar: 'relevancia', nutriente: null, ...campos });

/** O mesmo Postgres embutido para todos os testes, sem nenhuma busca guardada. */
async function bancoVazio() {
  await banco.prepare('DELETE FROM buscas_ia').run();
  return banco;
}

test('interpreta a busca, guarda no banco e não chama a API de novo', async () => {
  const { criarIA } = await import('../src/ia.js');
  pedidos = [];
  responder = () => busca({
    entendi: 'Nescau é achocolatado em pó: mostro o Nescau primeiro e depois as outras marcas.',
    grupos: [{ titulo: 'Achocolatado em pó', marca: 'Nescau', termos: ['achocolatado'], evitar: [] }],
  });
  const db = await bancoVazio();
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
  assert.equal((await ia.estado()).ligada, true);
  assert.equal((await ia.estado()).salvas, 1);
});

test('duas listas compridas que só mudam no fim são dois pedidos', async () => {
  const { criarIA } = await import('../src/ia.js');
  const ia = criarIA(await bancoVazio(), { modelo: 'claude-opus-5-5' });
  pedidos = [];
  responder = () => mensagem({ resumo: 'Compra', itens: [{ id: 'a', titulo: 'Arroz', emoji: '🍚', quantidade: 1, tamanho: null, marca: null, termos: ['arroz'], evitar: [], parecidos: [] }], perguntas: [] });
  const comeco = 'arroz tipo um agulhinha, '.repeat(30); // 750 letras
  await ia.entenderPedido(`${comeco} feijão`);
  await ia.entenderPedido(`${comeco} café`);
  assert.equal(pedidos.length, 2);
  assert.equal((await ia.entenderPedido(`${comeco} café`)).doCache, true);
  assert.equal(pedidos.length, 2, 'a lista já lida sai do banco');
});

test('no modo farmácia as instruções são outras e a mesma busca é guardada à parte', async () => {
  const { criarIA } = await import('../src/ia.js');
  pedidos = [];
  responder = () => busca({ entendi: 'ok', grupos: [{ titulo: 'Dipirona', marca: null, termos: ['dipirona'], evitar: [] }] });
  const ia = criarIA(await bancoVazio(), { modelo: 'claude-opus-5-5' });
  await ia.interpretar('creme');
  await ia.interpretar('creme', { tipo: 'farmacia' });
  assert.equal(pedidos.length, 2, 'a resposta do mercado não serve para a farmácia');
  assert.match(pedidos[0].corpo.system, /supermercado/);
  assert.match(pedidos[1].corpo.system, /preços de farmácia/);
  assert.equal((await ia.interpretar('Creme', { tipo: 'farmacia' })).doCache, true);

  responder = () => mensagem({ respostas: [{ pergunta: 1, servem: [1] }] });
  await ia.julgar([{ quer: 'dipirona', nomes: ['Dipirona 1g'] }], { tipo: 'farmacia' });
  assert.match(pedidos.at(-1).corpo.system, /princípio ativo/);
  responder = () => mensagem({ resumo: 'ok', itens: [{ id: 'a', titulo: 'Dipirona 1g', emoji: '💊', quantidade: 1, tamanho: null, marca: null, termos: ['dipirona 1g'], evitar: [], parecidos: [] }], perguntas: [] });
  const pedido = await ia.entenderPedido('dipirona 1g', { tipo: 'farmacia' });
  assert.equal(pedido.itens[0].titulo, 'Dipirona 1g');
  assert.match(pedidos.at(-1).corpo.system, /não indica remédio/);
  assert.equal((await ia.estado()).salvas, 2, 'pedido de carrinho não conta como busca');
});

test('carrinho com dois itens de mesmo nome: uma pergunta só para o juiz, e o veredito vale para os dois', async () => {
  Object.assign(process.env, { DATABASE_URL: ':memory:', LUPA_IA: 'on' });
  const { criarApp } = await import('../src/app.js');
  const { fontesAtivas } = await import('../src/pracas.js');
  const app = await criarApp({ publico: false });
  try {
    const [fonte] = (await fontesAtivas(app.db, 'sao-carlos')).filter((f) => f.mercado === 'drogariasp');
    const produto = (id, nome, preco) => ({ idExterno: String(id), nome, marca: null, categoria: 'Medicamentos > Dipirona', preco, precoDe: null, anunciada: false, disponivel: true, link: 'l', imagem: null });
    await app.coleta.coletor.gravarLote(fonte, [produto(1, 'Dipirona 1g Genérico EMS 10 Comprimidos', 9.9), produto(2, 'Dipirona 1g Genérico EMS 4 Comprimidos', 4.9)], '2026-12-24');
    pedidos = [];
    responder = ({ corpo }) => mensagem({ respostas: [...corpo.messages[0].content.matchAll(/^Pergunta (\d+)/gm)].map(([, k]) => ({ pergunta: Number(k), servem: [1, 2] })) });
    const item = (id, tamanho) => ({ id, titulo: 'Dipirona 1g', termos: ['dipirona 1g'], tamanho });
    const [status, r] = await app.api({ method: 'POST', headers: {} }, new URL('http://x/api/carrinho/montar'), { tipo: 'farmacia', modo: 'qualquer', itens: [item('a', '10 un.'), item('b', '4 un.')] });
    assert.equal(status, 200, JSON.stringify(r));
    assert.deepEqual(r.linhas.map((l) => r.produtos[`${l.escolha.fonte}-${l.escolha.item}`].nome), ['Dipirona 1g Genérico EMS 10 Comprimidos', 'Dipirona 1g Genérico EMS 4 Comprimidos']);
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0].corpo.messages[0].content.match(/^Pergunta \d+/gm).length, 1);
  } finally {
    await app.db.fechar();
  }
});

test('na farmácia, só a primeira pergunta que muda cada remédio vai para a tela', async () => {
  const { criarIA } = await import('../src/ia.js');
  const item = (id, titulo) => ({ id, titulo, emoji: '💊', quantidade: 1, tamanho: null, marca: null, termos: [titulo], evitar: [], parecidos: [] });
  const nada = { acao: 'manter', marca: null, termos: [], evitar: [] };
  const muda = { acao: 'ajustar', marca: null, termos: ['metformina 500mg'], evitar: [] };
  responder = () => mensagem({
    resumo: 'ok', itens: [item('glifage', 'Glifage 500mg'), item('termometro', 'Termômetro')],
    perguntas: [
      { id: 'xr', item: 'glifage', texto: 'É o comum, não o XR?', sim: nada, nao: muda },
      { id: 'generico', item: 'glifage', texto: 'Pode ser o genérico?', sim: muda, nao: nada },
      { id: 'tem', item: 'termometro', texto: 'Já tem termômetro?', sim: { ...nada, acao: 'remover' }, nao: nada },
    ],
  });
  const ia = criarIA(await bancoVazio(), { modelo: 'claude-opus-5-5' });
  const ids = async (tipo) => (await ia.entenderPedido('glifage 500 e termometro', { tipo })).perguntas.map((p) => p.id);
  assert.deepEqual(await ids('farmacia'), ['xr', 'tem']);
  assert.deepEqual(await ids('mercado'), ['xr', 'generico', 'tem'], 'no mercado continua como era');
});

test('"pode ser outra marca" tira a marca pedida; "prefere o desnatado" não', async () => {
  const { criarIA } = await import('../src/ia.js');
  const item = { id: 'lc', titulo: 'Leite Moça', emoji: '🥛', quantidade: 1, tamanho: null, marca: 'Moça', termos: ['leite condensado'], evitar: ['doce de leite'], parecidos: [] };
  const nada = { acao: 'manter', marca: null, termos: [], evitar: [] };
  const muda = (extra) => ({ ...nada, acao: 'ajustar', ...extra });
  const perguntas = [
    ['Pode ser de outra marca?', muda({ termos: ['leite condensado integral'] }), nada, [true, undefined]],
    ['Tem que ser Moça mesmo?', nada, muda({ termos: ['Leite Condensado'], evitar: ['doce de leite'] }), [undefined, true]],
    ['Prefere o desnatado?', muda({ termos: ['leite condensado desnatado'] }), nada, [undefined, undefined]],
    ['Quer sem lactose?', muda({ evitar: ['integral'] }), nada, [undefined, undefined]],
    ['Pode ser da marca Italac?', muda({ marca: 'Italac' }), nada, [undefined, undefined]],
  ];
  responder = () => mensagem({ resumo: 'ok', itens: [item], perguntas: perguntas.map(([texto, sim, nao], k) => ({ id: `p${k}`, item: 'lc', texto, sim, nao })) });
  const r = await criarIA(await bancoVazio(), { modelo: 'claude-opus-5-5' }).entenderPedido('leite moça');
  assert.deepEqual(r.perguntas.map((p) => [p.sim.semMarca, p.nao.semMarca]), perguntas.map((p) => p[3]));
  assert.equal(r.perguntas[4].sim.marca, 'Italac');
});

test('"não" ao pacote de 5 kg: o tamanho que veio nos termos passa a ser o do item', async () => {
  const { criarIA } = await import('../src/ia.js');
  const nada = { acao: 'manter', marca: null, termos: [], evitar: [] };
  const com = (...termos) => ({ ...nada, acao: 'ajustar', termos });
  responder = () => mensagem({
    resumo: 'ok', itens: [{ id: 'arroz', titulo: 'Arroz', emoji: '🍚', quantidade: 1, tamanho: '5kg', marca: null, termos: ['arroz'], evitar: [], parecidos: [] }],
    perguntas: [
      { id: 'p1', item: 'arroz', texto: 'Prefere o pacote de 5kg?', sim: nada, nao: com('arroz branco 1kg', 'arroz tipo 1 1kg') },
      { id: 'p2', item: 'arroz', texto: 'Qual o tamanho?', sim: com('arroz 1kg', 'arroz 2 kg'), nao: com('arroz', 'arroz 2 kg') },
      { id: 'p3', item: 'arroz', texto: 'Tipo 1?', sim: com('arroz tipo 1'), nao: com('arroz 1,5 L') },
    ],
  });
  const r = await criarIA(await bancoVazio(), { modelo: 'claude-opus-5-5' }).entenderPedido('arroz de 5 kg');
  assert.deepEqual(r.perguntas.map((p) => [p.sim.tamanho, p.nao.tamanho]), [[undefined, '1kg'], [undefined, undefined], [undefined, '1,5 l']]);
});

test('recusa da IA ou resposta vazia: devolve null (a busca cai no modo simples)', async () => {
  const { criarIA } = await import('../src/ia.js');
  const db = await bancoVazio();
  const ia = criarIA(db, { modelo: 'claude-opus-5-5' });

  responder = () => ({ status: 200, json: { ...mensagem({}).json, content: [], stop_reason: 'refusal' } });
  assert.equal(await ia.interpretar('qualquer coisa'), null);
  assert.equal((await ia.estado()).ligada, false);

  responder = () => busca({ entendi: 'x', grupos: [] });
  assert.equal(await ia.interpretar('outra coisa'), null);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM buscas_ia').get()).n, 0, 'nada inútil fica guardado');
});

test('a IA também diz o critério: nutriente sem grupo vale para qualquer comida, e fica guardado', async () => {
  const { criarIA } = await import('../src/ia.js');
  const db = await bancoVazio();
  const ia = criarIA(db, { modelo: 'claude-opus-5-5' });
  pedidos = [];
  responder = () => busca({ entendi: 'Comparo pela proteína.', ordenar: 'nutriente', nutriente: 'proteina', grupos: [] });
  const r = await ia.interpretar('ganhar massa gastando pouco');
  assert.deepEqual([r.ordenar, r.nutriente, r.grupos], ['nutriente', 'proteina', []]);
  assert.equal((await ia.interpretar('Ganhar massa gastando pouco')).doCache, true);
  for (const campo of ['ordenar', 'nutriente']) assert.ok(pedidos[0].corpo.output_config.format.schema.required.includes(campo), campo);
  assert.match(pedidos[0].corpo.system, /não é o preço do quilo da comida/);

  // fora de "nutriente" o campo não quer dizer nada
  responder = () => busca({ entendi: 'x', ordenar: 'unidade', nutriente: 'fibra', grupos: [{ titulo: 'Arroz', marca: null, termos: ['arroz'], evitar: [] }] });
  const outra = await ia.interpretar('arroz que rende mais');
  assert.deepEqual([outra.ordenar, outra.nutriente], ['unidade', null]);
});

test('chave inválida: devolve null e para de tentar por um tempo', async () => {
  const { criarIA } = await import('../src/ia.js');
  const db = await bancoVazio();
  const ia = criarIA(db, { modelo: 'claude-opus-5-5' });
  pedidos = [];
  responder = () => ({ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });

  assert.equal(await ia.interpretar('arroz'), null);
  assert.equal(await ia.interpretar('feijao'), null);
  assert.equal(pedidos.length, 1, 'a segunda busca nem chega a chamar a API');
  assert.equal((await ia.estado()).ligada, false);
  assert.match((await ia.estado()).motivo, /credencial/);
});

test('modelo sem fallback automático usa a API estável', async () => {
  const { criarIA } = await import('../src/ia.js');
  const db = await bancoVazio();
  const ia = criarIA(db, { modelo: 'claude-haiku-5-5' });
  pedidos = [];
  responder = () => busca({ entendi: 'Lã de aço.', grupos: [{ titulo: 'Lã de aço', marca: 'Bombril', termos: ['la de aco', 'esponja de aco'], evitar: [] }] });

  const r = await ia.interpretar('bombril');
  assert.equal(r.grupos[0].termos.length, 2);
  assert.equal(pedidos[0].corpo.model, 'claude-haiku-5-5');
  assert.equal(pedidos[0].corpo.fallbacks, undefined);
  assert.equal(pedidos[0].corpo.output_config.format.type, 'json_schema');
});

test('IA desligada no .env: não chama nada', async () => {
  const { criarIA } = await import('../src/ia.js');
  const ia = criarIA(await bancoVazio(), { modelo: 'claude-opus-5-5', desligada: true });
  pedidos = [];
  assert.equal(await ia.interpretar('arroz'), null);
  assert.equal(pedidos.length, 0);
  assert.equal((await ia.estado()).ligada, false);
});

test('site público: busca nova sem autorização não chama a API; a já guardada sai para todos', async () => {
  const { criarIA } = await import('../src/ia.js');
  const db = await bancoVazio();
  const ia = criarIA(db, { modelo: 'claude-opus-5-5' });
  pedidos = [];
  responder = () => busca({ entendi: 'Lã de aço.', grupos: [{ titulo: 'Lã de aço', marca: 'Bombril', termos: ['la de aco'], evitar: [] }] });

  assert.deepEqual(await ia.interpretar('bombril', { autorizar: async () => 'login' }), { recusada: 'login' });
  assert.equal(pedidos.length, 0, 'sem login, nada é gasto');

  let perguntas = 0;
  const r = await ia.interpretar('bombril', { autorizar: async () => { perguntas++; return null; } });
  assert.equal(r.modo, 'ia');
  assert.equal(pedidos.length, 1);

  const deNovo = await ia.interpretar('Bombril', { autorizar: async () => 'limite' });
  assert.equal(deNovo.doCache, true, 'quem já estourou o limite ainda vê o que alguém já buscou');
  assert.equal(pedidos.length, 1);
  assert.equal(perguntas, 1, 'a autorização só é pedida quando vai gastar');
});
