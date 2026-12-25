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

// busca que não acha nada pergunta às lojas ao vivo: aqui, nunca
const tentouRede = [];
globalThis.fetch = async (url) => { tentouRede.push(String(url)); throw new Error('os testes não usam a rede'); };

// o índice da busca é montado na primeira pergunta: o catálogo de mentira entra antes dela
before(async () => { app = await criarApp({ publico: false, disparar: (o) => pedidos.push(o) }); await gravarComida(); });
after(() => app.db.fechar());

test('o estado diz o tipo de cada loja e traz os números dos dois modos', async () => {
  const e = await pedir('GET', '/api/estado');
  assert.deepEqual(e.fontes.filter((f) => f.tipo === 'farmacia').map((f) => f.mercado), FARMACIAS);
  assert.deepEqual([e.resumos.mercado.lojas, e.resumos.farmacia.lojas], [4, 3]);
  assert.deepEqual(e.resumo, e.resumos.mercado, 'a página aberta antes dos dois modos ainda lê este');
});

test('"Coletar agora" vale para as lojas do modo da tela; sem dizer o modo, para todas', async () => {
  await pedir('POST', '/api/coletar', { forcar: true, tipo: 'farmacia' });
  await pedir('POST', '/api/coletar', { forcar: true });
  assert.deepEqual(pedidos, [{ forcar: true, so: FARMACIAS }, { forcar: true, so: null }]);
});

test('na nuvem, a lista de lojas viaja no endereço da coleta', async (t) => {
  const chamados = [];
  t.mock.method(globalThis, 'fetch', async (url, o) => { chamados.push([String(url), o.headers.authorization]); return new Response('{}', { status: 202 }); });
  await chamarColeta({ forcar: true, so: ['rosario', 'nissei'] });
  await chamarColeta();
  const [comLojas, todas] = chamados.map(([u]) => new URL(u));
  assert.equal(chamados[0][1], 'Bearer segredo-de-teste');
  assert.equal(comLojas.searchParams.get('forcar'), '1');
  assert.deepEqual(lerSo(comLojas.searchParams.get('so')), ['rosario', 'nissei']);
  assert.equal(todas.search, '');
  assert.equal(lerSo(null), null);
  assert.equal(lerSo('constructor,outra'), null, 'nome desconhecido não vira filtro');
});

test('na nuvem, a chamada que se perde é repetida; a que a Vercel corta por andar em círculo, não', async (t) => {
  const respostas = [new Error('fetch failed'), 202, 508, 202];
  t.mock.method(globalThis, 'fetch', async () => {
    const r = respostas.shift();
    if (r instanceof Error) throw r;
    return new Response('{}', { status: r });
  });
  await chamarColeta();
  assert.equal(respostas.length, 2);
  await assert.rejects(chamarColeta(), /508/);
  assert.equal(respostas.length, 1, 'o que sobrou fica para o próximo horário');
});

const linha = async (titulo, extra = {}) => {
  const r = await pedir('POST', '/api/carrinho/montar', { tipo: 'farmacia', modo: 'qualquer', itens: [{ id: 'a', titulo, termos: [titulo], ...extra }] });
  const [l] = r.linhas;
  return { ...l, nome: l.escolha ? r.produtos[`${l.escolha.fonte}-${l.escolha.item}`].nome : null, mercados: r.mercados };
};

test('carrinho no modo farmácia: a dose não muda, a tela sabe o que conferir e o veto da IA vale', async () => {
  const fontes = Object.fromEntries((await fontesAtivas(app.db, 'sao-carlos')).map((f) => [f.mercado, f]));
  const item = (id, nome, preco, categoria = 'Medicamentos > Dipirona') => ({ idExterno: String(id), nome, marca: null, categoria, preco, precoDe: null, anunciada: false, disponivel: true, link: 'l', imagem: null });
  const { gravarLote } = app.coleta.coletor;
  await gravarLote(fontes.drogariasp, [
    item(1, 'Dipirona Monoidratada 500mg Genérico EMS 10 Comprimidos', 3.9), item(2, 'Dipirona Monoidratada 500mg/ml Genérico EMS 20ml Gotas', 6.9),
    item(3, 'Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos', 9.9),
    { ...item(6, 'Protetor Solar Ever Care FPS70 200g', 54.99, 'Dermocosméticos > Protetor Solar'), precoDe: 79.99, anunciada: true },
    item(7, 'Protetor Solar Anasol FPS30 120g', 23.95, 'Dermocosméticos > Protetor Solar'),
  ], '2026-12-24');
  await gravarLote(fontes.rosario, [item(4, 'Dipirona 500Mg 10Comprimidos', 2.9, 'Medicamentos > Analgésicos e antitérmicos')], '2026-12-24');
  await gravarLote(fontes.savegnago, [item(5, 'Dipirona do Mercado 500mg 10 Comprimidos', 0.5, 'Mercearia > Outros')], '2026-12-24');

  const semDose = await linha('Dipirona');
  assert.deepEqual([semDose.nome, semDose.confira], ['Dipirona 500Mg 10Comprimidos', 'dose']);
  assert.deepEqual(semDose.mercados, ['drogariasp', 'rosario'], 'o mercado não entra no carrinho da farmácia');
  const umGrama = await linha('Dipirona 1g');
  assert.deepEqual([umGrama.nome, umGrama.confira], ['Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos', null]);

  // a IA já disse que nenhum comprimido serve para este pedido: a segunda suposição são as gotas
  const comprimidos = (await app.db.prepare("SELECT id FROM itens WHERE nome LIKE '%Comprimidos' AND nome LIKE 'Dipirona%'").all()).map((r) => r.id);
  for (const id of comprimidos) await app.db.prepare("INSERT INTO vereditos_ia (pergunta, item_id, serve, criado) VALUES ('farmacia:item:dipirona|', ?, 0, 'x')").run(id);
  assert.equal((await linha('Dipirona')).nome, 'Dipirona Monoidratada 500mg/ml Genérico EMS 20ml Gotas');
});

test('pedido enorme é cortado antes de ser lido', async () => {
  const t0 = performance.now();
  await pedir('POST', '/api/carrinho/entender', { tipo: 'farmacia', texto: `dipirona 500mg${'!'.repeat(80_000)}a` });
  assert.ok(performance.now() - t0 < 1000, 'uma frase de 80 mil letras não pode prender o servidor');
});

test('pedido escrito sem IA: a dose fica no nome e a caixa vira o tamanho', async () => {
  const ler = (r) => r.itens.map((i) => [i.quantidade, i.titulo, i.tamanho]);
  assert.deepEqual(ler(await pedir('POST', '/api/carrinho/entender', { tipo: 'farmacia', texto: 'hidroclorotiazida 12,5mg, 30 comprimidos, 2 caixas de novalgina 1g e soro fisiológico 500ml' })), [
    [1, 'hidroclorotiazida 12,5mg', '30 un.'], [2, 'novalgina 1g', null], [1, 'soro fisiológico', '500 ml'],
  ]);
  assert.deepEqual(ler(await pedir('POST', '/api/carrinho/entender', { texto: '2 leite, 1,5kg de carne e arroz' })), [[2, 'leite', null], [1, 'carne', '1,5 kg'], [1, 'arroz', null]]);
});

// ---------- a busca por critério ----------

const HOJE = '2026-12-24';
const produto = (id, nome, preco, categoria, extra = {}) => ({ idExterno: String(id), nome, marca: null, categoria, preco, precoDe: null, anunciada: false, disponivel: true, link: 'l', imagem: null, ean: null, ...extra });
async function gravarComida() {
  const fontes = Object.fromEntries((await fontesAtivas(app.db, 'sao-carlos')).map((f) => [f.mercado, f]));
  const { gravarLote } = app.coleta.coletor;
  await gravarLote(fontes.savegnago, [
    produto(101, 'Feijão Preto Vasconcelos 1kg', 5.99, 'Mercearia > Grãos > Feijão', { ean: '7890000000017' }), produto(102, 'Arroz Tipo 1 Camil 1kg', 6.9, 'Mercearia > Grãos > Arroz'),
    produto(103, 'Filé de Peito de Frango Seara 1kg', 21.9, 'Carnes > Aves'), produto(104, 'Ovos Brancos Grandes com 30 Unidades', 16.9, 'Hortifruti > Ovos'),
  ], HOJE);
  await gravarLote(fontes.tenda, [
    produto(201, 'Feijão Preto Vasconcelos 1kg', 6.99, 'Mercearia > Grãos', { ean: '7890000000017' }), produto(202, 'Arroz Tipo 1 Select 5kg', 16.89, 'Mercearia > Arroz'),
    produto(203, 'Fígado de Frango Congelado Perdigão 1kg', 4.99, 'Carnes > Aves'), produto(204, 'Lentilha Kisabor 500g', 8.99, 'Mercearia > Grãos'), produto(205, 'Leite UHT Desnatado Italac 1L', 4.29, 'Bebidas > Leites'),
    produto(206, 'Café Torrado e Moído Jaraguá 500g', 14.9, 'Mercearia > Café', { precoDe: 21.9, anunciada: true }), produto(207, 'Café Torrado e Moído União 500g', 13.9, 'Mercearia > Café'),
  ], HOJE);
  const sabao = (k, preco, peso) => produto(9000 + k, `Sabão em Pó Marca ${String.fromCharCode(65 + (k % 26))}${k} ${peso}`, preco, 'Limpeza > Roupas > Sabão em pó');
  await gravarLote(fontes.atacadao, [...Array.from({ length: 110 }, (_, k) => sabao(k, 9 + k / 100, '500g')), sabao(200, 40, '5kg'), sabao(201, 5, '100g')], HOJE);
}
const buscar = (q, extra = '') => pedir('GET', `/api/busca?tipo=mercado&q=${encodeURIComponent(q)}${extra}`);
const nomesDe = (g) => g.itens.map((c) => c.nome);

test('"proteína por kg mais barata": só os itens, cada um com o preço do quilo da proteína, e sem IA', async () => {
  const r = await buscar('proteína por kg mais barato da cidade');
  assert.equal(r.modo, 'criterio');
  assert.deepEqual([r.criterio.ordenar, r.criterio.nutriente, r.criterio.rotulo], ['nutriente', 'proteina', 'Proteína mais barata']);
  assert.match(r.entendi, /1 kg da proteína .* e não 1 kg da comida/);
  assert.match(r.nota, /estimativa/);
  assert.equal(r.recusada, null, 'não pede login nem gasta IA');
  const [top] = r.grupos;
  assert.equal(top.titulo, 'Proteína mais barata da cidade');
  assert.deepEqual(nomesDe(top).slice(0, 2), ['Feijão Preto Vasconcelos 1kg', 'Fígado de Frango Congelado Perdigão 1kg']);
  assert.deepEqual(top.itens.map((c) => c.nutri.valor), top.itens.map((c) => c.nutri.valor).sort((a, b) => a - b));
  const f = top.itens[0];
  assert.deepEqual([f.preco, f.unit.valor, f.nutri.valor, f.nutri.un, f.nutri.gramas], [5.99, 5.99, 28.12, 'kg', 213], 'o quilo do feijão e o quilo da proteína são contas diferentes');
  assert.equal(r.grupos.flatMap(nomesDe).filter((n) => n.startsWith('Feijão Preto')).length, 1, 'o mesmo código de barras em duas lojas é um item só');
  assert.equal(r.total, r.grupos.reduce((s, g) => s + g.total, 0));
});

test('o critério com a loja: pela frase ou pelo filtro da tela', async () => {
  const naFrase = await buscar('proteína mais barata no tenda');
  assert.deepEqual([naFrase.criterio.mercado, naFrase.grupos[0].titulo], ['tenda', 'Proteína mais barata · Tenda']);
  assert.ok(naFrase.grupos.every((g) => g.itens.every((c) => c.mercado === 'tenda')));
  const noFiltro = await buscar('proteína mais barata', '&mercado=savegnago');
  assert.ok(noFiltro.grupos.every((g) => g.itens.every((c) => c.mercado === 'savegnago')));
});

test('a loja da frase e a do filtro: vale a última coisa que a pessoa fez', async () => {
  const lojas = async (q, extra) => {
    const r = await buscar(q, extra);
    return [[...new Set(r.grupos.flatMap((g) => g.itens.map((c) => c.mercado)))].sort().join(), r.criterio?.mercado ?? null];
  };
  for (const q of ['proteína mais barata no tenda', 'arroz mais barato no tenda']) {
    assert.deepEqual(await lojas(q, '&mercado=savegnago&nova=1'), ['tenda', 'tenda'], 'frase nova: a loja escrita vale mais que o filtro que já estava lá');
    assert.deepEqual(await lojas(q, '&mercado=savegnago'), ['savegnago', 'savegnago'], 'clicou em outra loja depois');
    assert.deepEqual(await lojas(q, '&mercado=todos'), ['savegnago,tenda', null], 'clicou em "Toda a cidade"');
  }
  assert.equal((await buscar('arroz no tenda', '&mercado=todos')).entendi.includes('Só no'), false);
});

test('"arroz mais barato" vem pelo quilo; "café em promoção", só com oferta, e avisa quando não há', async () => {
  const arroz = await buscar('arroz mais barato');
  assert.deepEqual(nomesDe(arroz.grupos[0]), ['Arroz Tipo 1 Select 5kg', 'Arroz Tipo 1 Camil 1kg']);
  assert.deepEqual([arroz.criterio.ordenar, arroz.criterio.rotulo, arroz.entendi], ['unidade', 'Menor preço por kg/L', 'Do menor para o maior preço por quilo, litro ou unidade.']);
  assert.equal(arroz.grupos[0].itens[0].nutri, undefined);

  const cafe = await buscar('café em promoção');
  assert.deepEqual(nomesDe(cafe.grupos[0]), ['Café Torrado e Moído Jaraguá 500g']);
  const semOferta = await buscar('arroz em promoção');
  assert.match(semOferta.entendi, /^Nada disso em oferta hoje\./);
  assert.equal(semOferta.grupos[0].itens.length, 2);

  const loja = await buscar('arroz no savegnago');
  assert.deepEqual([nomesDe(loja.grupos[0]), loja.entendi], [['Arroz Tipo 1 Camil 1kg'], 'Busca simples pelas palavras digitadas. Só no Savegnago.']);
});

test('na farmácia, "em promoção" mostra o desconto anunciado, como a página inicial', async () => {
  const r = await pedir('GET', `/api/busca?tipo=farmacia&q=${encodeURIComponent('protetor solar em promoção')}`);
  assert.deepEqual(nomesDe(r.grupos[0]), ['Protetor Solar Ever Care FPS70 200g']);
  assert.equal(r.entendi, 'Só o que a farmácia anuncia com desconto hoje.');
});

test('busca comum continua igual, sem critério', async () => {
  const r = await buscar('arroz');
  assert.equal(r.criterio, null);
  assert.equal(r.modo, 'simples');
  assert.equal(r.grupos[0].itens.length, 2);
});

test('no carrinho, "proteína mais barata" vira pesquisa; lista de compras continua lista', async () => {
  const p = await pedir('POST', '/api/carrinho/entender', { texto: 'proteína por kg mais barata da cidade' });
  assert.deepEqual([p.pesquisa, p.consulta, p.itens, p.perguntas], [true, 'proteína por kg mais barata da cidade', [], []]);
  for (const texto of ['arroz, feijão e proteína de soja', 'proteína mais barata\narroz', 'proteina do tofu mais barata']) {
    const r = await pedir('POST', '/api/carrinho/entender', { texto });
    assert.equal(r.pesquisa, undefined, texto);
    assert.ok(r.itens.length, texto);
  }
});

test('a frase inteira de uma pessoa: o que não é comida fica de fora, e a resposta diz', async () => {
  const viagem = await buscar('proteína barata pra levar na viagem');
  assert.deepEqual([viagem.modo, viagem.criterio.nutriente], ['criterio', 'proteina']);
  assert.match(viagem.entendi, /^Não achei “levar viagem”\. Preço de 1 kg da proteína|^Não achei “levar viagem”\./);
  assert.equal(nomesDe(viagem.grupos[0])[0], 'Feijão Preto Vasconcelos 1kg');
  const cafe = await buscar('proteína pro café da manhã'); // sem IA, vale a lista da regra
  assert.deepEqual([cafe.modo, nomesDe(cafe.grupos[0])[0]], ['criterio', 'Feijão Preto Vasconcelos 1kg']);
});

test('o preço máximo dito na busca', async () => {
  const p = await buscar('proteína até 5 reais');
  assert.ok(p.grupos.flatMap((g) => g.itens).every((c) => c.preco <= 5));
  assert.match(p.grupos[0].titulo, /, até R\$ 5$/);
  const arroz = await buscar('arroz até 10 reais');
  assert.deepEqual(nomesDe(arroz.grupos[0]), ['Arroz Tipo 1 Camil 1kg']);
  assert.match(arroz.entendi, /Só até R\$ 10\.$/);
  const nenhum = await buscar('arroz até 2 reais');
  assert.equal(nenhum.grupos[0].itens.length, 2);
  assert.match(nenhum.entendi, /Nada até R\$ 2 hoje: a lista é sem o limite\.$/);
  assert.match((await buscar('proteína até 1 real')).entendi, /^Nada até R\$ 1 hoje/);
});

test('duas lojas na frase', async () => {
  const r = await buscar('arroz mais barato no savegnago e no tenda');
  assert.deepEqual(new Set(r.grupos.flatMap((g) => g.itens.map((c) => c.mercado))), new Set(['savegnago', 'tenda']));
  assert.match(r.entendi, /Só no Savegnago e no Tenda\.$/);
});

test('no carrinho: a cortesia não faz lista, e quem quer o carrinho pronto não recebe só a lista se houver IA', async () => {
  const entender = (texto) => pedir('POST', '/api/carrinho/entender', { texto });
  for (const t of ['proteína por kg mais barata, por favor', 'proteína mais barata, sem carne']) assert.equal((await entender(t)).pesquisa, true, t);
  assert.equal((await entender('café da manhã com muita proteína')).pesquisa, true, 'sem IA para montar, a lista ajuda mais que um item chamado "café da manhã com muita proteína"');
});

test('nenhuma destas buscas precisou perguntar às lojas ao vivo', () => assert.deepEqual(tentouRede, []));

test('tamanho que ninguém vende: mostra os outros, e diz', async () => {
  const r = await buscar('arroz camil 700g');
  assert.match(r.entendi, /^Não achei “700g”: estes são os outros tamanhos\.$/);
  assert.ok(nomesDe(r.grupos[0]).includes('Arroz Tipo 1 Camil 1kg'));
  assert.ok(tentouRede.length, 'antes disso, perguntou às lojas');
  const remedio = await pedir('GET', `/api/busca?tipo=farmacia&q=${encodeURIComponent('dipirona 750mg')}`);
  assert.equal(remedio.grupos.length, 0, 'na farmácia, outra dose é outro remédio');
});

test('a ordem escolhida na tela vale para a lista inteira, e não só para os 96 primeiros', async () => {
  const nomes = async (extra) => { const r = await buscar('sabão em pó', extra); return [r.ordem, nomesDe(r.grupos[0])[0]]; };
  assert.deepEqual(await nomes('&ordem=unidade'), ['unidade', 'Sabão em Pó Marca S200 5kg'], 'o pacote grande tem o menor preço por quilo e o maior preço');
  assert.deepEqual(await nomes('&ordem=preco'), ['preco', 'Sabão em Pó Marca T201 100g']);
  assert.equal((await nomes('&ordem=constructor'))[0], null, 'ordem que não existe é como não dizer nada');
});

test('a ordem dita na frase vence a da tela numa busca nova; mexeu no seletor, vale ele', async () => {
  const nova = await buscar('arroz mais barato', '&ordem=preco&nova=1'), depois = await buscar('arroz mais barato', '&ordem=preco');
  assert.deepEqual([nova.ordem, nomesDe(nova.grupos[0])[0]], [null, 'Arroz Tipo 1 Select 5kg'], 'o mais barato por quilo');
  assert.deepEqual([depois.ordem, nomesDe(depois.grupos[0])[0]], ['preco', 'Arroz Tipo 1 Camil 1kg'], 'o de menor preço');
});

test('lista de compras comprida: todos os itens chegam, e o que passa de 100 é avisado', async () => {
  const lista = (n) => Array.from({ length: n }, (_, k) => `bala${k}`).join('\n');
  const ler = async (n) => { const r = await pedir('POST', '/api/carrinho/entender', { texto: lista(n) }); return [r.itens.length, Boolean(r.cortado)]; };
  assert.deepEqual([await ler(30), await ler(100), await ler(120)], [[30, false], [100, false], [100, true]]);
});
