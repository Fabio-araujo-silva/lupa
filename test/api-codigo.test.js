// O código de barras lido na loja: em que lojas o produto está, o que se pergunta na hora e a comparação com todas.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = ':memory:';
process.env.LUPA_IA = 'off';
const { criarApp } = await import('../src/app.js');
const { MERCADOS } = await import('../src/mercados/index.js');
const { fontesAtivas } = await import('../src/pracas.js');
const { hojeSP } = await import('../src/tempo.js');
const { avisar } = await import('../src/catalogo.js');

const LEITE = '7891000100103', AMERICANO = '070330728509', EXTRATO = '7896036000809', NOVO = '7896002301060', SUMIDO = '7894900011517', SELENE = '7891317020033', IRMA = '7891317020026';
const REMEDIO = { categoria: 'Medicamentos > Anticoncepcional' };
const produto = (id, nome, preco, ean, extra = {}) => ({ idExterno: String(id), nome, categoria: 'Mercearia > Básicos', preco, ean, link: 'l', ...extra });

// cada loja responde pelo código de barras o que o teste mandar, e nenhuma usa a rede
const originais = new Map(Object.entries(MERCADOS).map(([m, x]) => [m, x.modulo]));
const perguntas = [], respostas = {}, paginas = {}, abertas = [];
let app, fontes, fim;
const pedir = async (caminho) => {
  const [status, r] = await app.api({ method: 'GET', headers: {} }, new URL(caminho, 'http://x'));
  await fim;
  return { status, ...r };
};
const lojas = (r) => r.produtos.map((c) => `${c.mercado} ${c.preco}`);

before(async () => {
  for (const [m, modulo] of originais) {
    const { buscarPorCodigo, ...resto } = modulo;
    MERCADOS[m].modulo = { ...resto, buscarAoVivo: async () => [] };
    if (buscarPorCodigo) MERCADOS[m].modulo.buscarPorCodigo = async (f, codigo) => { perguntas.push(`${m} ${codigo}`); return respostas[`${m} ${codigo}`] ?? []; };
  }
  // o site da Nissei só mostra o código na página do produto
  MERCADOS.nissei.modulo.codigoNaPagina = async ({ idExterno }) => { abertas.push(Number(idExterno)); return paginas[idExterno] ?? { codigo: null, falhou: false }; };
  app = await criarApp({ publico: false, depois: (p) => { fim = p; } });
  fontes = Object.fromEntries((await fontesAtivas(app.db, 'sao-carlos')).map((f) => [f.mercado, f]));
  const gravar = (mercado, ...itens) => app.coleta.coletor.gravarLote(fontes[mercado], itens, hojeSP());
  await gravar('savegnago', produto(1, 'Leite Condensado Moça 395g', 7.99, LEITE), produto(2, 'Isqueiro Bic Maxi', 6.5, '70330728509'), produto(3, 'Extrato de Tomate Elefante 275g', 5.49, EXTRATO));
  await gravar('atacadao', produto(1, 'Leite Condensado Moça Lata 395g', 6.89, LEITE), produto(2, 'Isqueiro Bic Maxi Unidade', 5.2, '0070330728509'));
  await gravar('tenda', produto(1, 'Extrato de Tomate Elefante 275g', 5.25, '17896036000806'), produto(2, 'Leite Condensado Moça 395g', 7.2, LEITE, { disponivel: false }));
  await gravar('drogariasp', produto(1, 'Leite Condensado Moça 395g', 9.9, LEITE, { categoria: 'Conveniência' }),
    produto(2, 'Selene Etinilestradiol 0,035mg + Acetato de Ciproterona 2mg 63 Comprimidos', 89.9, SELENE, REMEDIO));
  await gravar('nissei', produto(1, 'Selene 63 Comprimidos Bayer', 79.9, null, REMEDIO), produto(2, 'Dipirona 500mg 10 Comprimidos EMS', 4.9, null, REMEDIO),
    produto(3, 'Selene 63 Comprimidos', 69.9, null, REMEDIO), ...['Losartana 50mg 30', 'Ibuprofeno 600mg 20', 'Loratadina 10mg 12', 'Yaz 24', 'Diclin 21', 'Elani 63'].map((n, i) => produto(10 + i, `${n} Comprimidos`, 9 + i, null, REMEDIO)));
});
after(async () => {
  for (const [m, modulo] of originais) MERCADOS[m].modulo = modulo;
  await app.db.fechar();
});

test('o código lido mostra o produto em cada loja, mercado ou farmácia', async () => {
  const r = await pedir(`/api/codigo?ean=${LEITE}`);
  assert.deepEqual([r.status, r.codigo, r.interno], [200, LEITE, false]);
  assert.deepEqual(lojas(r), ['savegnago 7.99', 'atacadao 6.89', 'tenda 7.2', 'drogariasp 9.9']);
  assert.equal(r.produtos[2].disponivel, false, 'a loja sem estoque aparece, e diz isso');
  assert.deepEqual(perguntas, [], 'quem já sabe não pergunta');
});

test('zeros na frente não separam o mesmo produto', async () => {
  for (const jeito of [AMERICANO, '70330728509', '0070330728509']) {
    const r = await pedir(`/api/codigo?ean=${jeito}`);
    assert.deepEqual(lojas(r), ['savegnago 6.5', 'atacadao 5.2'], jeito);
    assert.equal(r.codigo, AMERICANO, 'mostrado como está na embalagem');
  }
});

test('o Tenda, que cadastrou a unidade com o código da caixa, também aparece', async () => {
  const r = await pedir(`/api/codigo?ean=${EXTRATO}`);
  assert.deepEqual(lojas(r), ['savegnago 5.49', 'tenda 5.25']);
  await app.coleta.coletor.gravarLote(fontes.tenda, [produto(1, 'Extrato de Tomate Elefante 275g', 126, '17896036000806')], hojeSP());
  assert.deepEqual(lojas(await pedir(`/api/codigo?ean=${EXTRATO}`)), ['savegnago 5.49'], 'mas com o preço da caixa, não');
});

test('o que não é código de barras é recusado, e a etiqueta da balança é explicada', async () => {
  for (const c of ['', 'leite', '123', '7891000100104']) assert.equal((await pedir(`/api/codigo?ean=${c}`)).status, 400, c);
  const r = await pedir('/api/codigo?ean=2001234005999');
  assert.deepEqual([r.status, r.interno, r.produtos], [200, true, []]);
  assert.deepEqual(perguntas, []);
});

test('se nenhuma loja o conhece, pergunta a todas que sabem responder, guarda e não pergunta de novo', async () => {
  respostas[`atacadao ${NOVO}`] = [produto(9, 'Farinha de Rosca Yoki 500g', 8.5, NOVO)];
  const r = await pedir(`/api/codigo?ean=${NOVO}`);
  assert.deepEqual(lojas(r), ['atacadao 8.5']);
  assert.deepEqual(perguntas.splice(0).sort(), ['americanas', 'atacadao', 'drogariasp', 'savegnago'].map((m) => `${m} ${NOVO}`));
  assert.deepEqual(lojas(await pedir(`/api/codigo?ean=${NOVO}`)), ['atacadao 8.5']);
  const achou = await pedir('/api/busca?tipo=mercado&q=farinha%20de%20rosca');
  assert.deepEqual(achou.grupos.flatMap((g) => g.itens.map((c) => c.nome)), ['Farinha de Rosca Yoki 500g'], 'e a busca já o conhece');
  assert.deepEqual(perguntas, []);
});

test('dizendo a loja, só ela é perguntada, e só se ainda não tem o produto', async () => {
  await pedir(`/api/codigo?ean=${LEITE}&em=savegnago`);
  assert.deepEqual(perguntas, []);
  respostas[`americanas ${LEITE}`] = [produto(5, 'Leite Condensado Moça 395g', 8.79, LEITE)];
  const r = await pedir(`/api/codigo?ean=${LEITE}&em=americanas`);
  assert.deepEqual(perguntas.splice(0), [`americanas ${LEITE}`]);
  assert.ok(lojas(r).includes('americanas 8.79'));
  await pedir(`/api/codigo?ean=${LEITE}&em=rosario`);
  assert.deepEqual(perguntas, [], 'o site da Rosário não tem como perguntar pelo código');
});

test('a Nissei só mostra o código na página: abre as dos nomes parecidos até achar, e guarda todo código que vir', async () => {
  Object.assign(paginas, { 3: { codigo: IRMA, falhou: false }, 1: { codigo: SELENE, falhou: false } });
  const antes = await pedir(`/api/codigo?ean=${SELENE}`);
  assert.deepEqual(lojas(antes), ['drogariasp 89.9'], 'sem dizer a loja, basta uma que o conheça');
  const r = await pedir(`/api/codigo?ean=${SELENE}&em=nissei`);
  assert.deepEqual(lojas(r), ['drogariasp 89.9', 'nissei 79.9']);
  assert.deepEqual(abertas, [3, 1], 'a de nome igual primeiro; achou na segunda e parou');
  const irma = await app.db.prepare("SELECT p.ean FROM itens i JOIN produtos p ON p.id = i.produto_id WHERE i.mercado = 'nissei' AND i.id_externo = '3'").get();
  assert.equal(irma.ean, IRMA, 'o código da outra caixa também ficou');
  abertas.length = 0;
  assert.deepEqual(lojas(await pedir(`/api/codigo?ean=${SELENE}&em=nissei`)), ['drogariasp 89.9', 'nissei 79.9']);
  assert.deepEqual(abertas, []);
});

test('sem achar em nenhuma página, para na quinta, e não abre a mesma duas vezes', async () => {
  const r = await pedir(`/api/codigo?ean=${LEITE}&em=nissei`);
  assert.equal(r.produtos.some((c) => c.mercado === 'nissei'), false);
  assert.ok(abertas.length <= 5, 'no máximo cinco páginas');
  abertas.length = 0;
  await pedir(`/api/codigo?ean=${LEITE}&em=nissei`);
  assert.deepEqual(abertas, []);
});

test('pedindo todas, as lojas que não o têm são perguntadas uma vez', async () => {
  perguntas.length = 0;
  respostas[`atacadao ${SELENE}`] = [];
  await pedir(`/api/codigo?ean=${SELENE}&todas=1`);
  assert.deepEqual(perguntas.splice(0).sort(), ['americanas', 'atacadao', 'savegnago'].map((m) => `${m} ${SELENE}`));
  await pedir(`/api/codigo?ean=${SELENE}&todas=1`);
  assert.deepEqual(perguntas, []);
});

test('código que ninguém tem: a resposta é vazia, e os sites só são incomodados uma vez no dia', async () => {
  assert.deepEqual((await pedir(`/api/codigo?ean=${SUMIDO}`)).produtos, []);
  assert.equal(perguntas.splice(0).length, 4);
  assert.deepEqual((await pedir(`/api/codigo?ean=${SUMIDO}`)).produtos, []);
  assert.deepEqual(perguntas, []);
});

test('a ficha compara com as lojas do mesmo tipo; na loja, com todas', async () => {
  const [{ fonte, item }] = (await pedir(`/api/codigo?ean=${LEITE}`)).produtos;
  const comparadas = async (extra) => (await pedir(`/api/produto?fonte=${fonte}&item=${item}${extra}`)).mercados.map((m) => m.mercado);
  assert.deepEqual(await comparadas(''), ['savegnago', 'atacadao', 'tenda', 'americanas']);
  assert.deepEqual(await comparadas('&todas=1'), ['savegnago', 'atacadao', 'tenda', 'americanas', 'drogariasp']);
});

test('os similares mais baratos vêm separados: os desta loja e os das outras', async () => {
  const f = (m) => fontes[m].id, id = async (m, externo) => (await app.db.prepare('SELECT id FROM itens WHERE mercado = ? AND id_externo = ?').get(m, String(externo))).id;
  const arroz = (n, marca, preco) => produto(n, `Arroz Branco ${marca} Tipo 1 5kg`, preco, null, { marca, categoria: 'Mercearia > Arroz' });
  await app.coleta.coletor.gravarLote(fontes.savegnago, [arroz(61, 'Camil', 30), arroz(62, 'Solito', 24)], hojeSP());
  await app.coleta.coletor.gravarLote(fontes.atacadao, [arroz(61, 'Prato Fino', 21)], hojeSP());
  const camil = await id('savegnago', 61), nomes = (xs) => xs.map((c) => `${c.mercado} ${c.preco} ${Math.round(c.economia * 100)}%`);
  for (const m of ['savegnago', 'atacadao']) await avisar(app.db, f(m)); // como no fim da coleta
  const r = await pedir(`/api/similares?fonte=${f('savegnago')}&item=${camil}&em=savegnago`);
  assert.deepEqual([r.status, nomes(r.aqui), nomes(r.fora), r.remedio], [200, ['savegnago 24 20%'], ['atacadao 21 30%'], false]);
  const fora = await pedir(`/api/similares?fonte=${f('savegnago')}&item=${camil}&em=outra`);
  assert.deepEqual([nomes(fora.aqui), nomes(fora.fora).sort()], [[], ['atacadao 21 30%', 'savegnago 24 20%']]);
  assert.equal((await pedir(`/api/similares?fonte=${f('savegnago')}&item=999999`)).status, 404);

  // este só foi achado agora, pelo código: ainda não está no índice da busca, e a rota o põe lá
  await app.coleta.coletor.gravarLote(fontes.tenda, [arroz(61, 'Tio João', 40)], hojeSP());
  const novo = await pedir(`/api/similares?fonte=${f('tenda')}&item=${await id('tenda', 61)}&em=tenda`);
  assert.deepEqual([nomes(novo.aqui), novo.fora.length > 0], [[], true]);
});

test('na loja, a unidade e quem a cadastrou pela caixa se comparam, dos dois lados', async () => {
  await app.coleta.coletor.gravarLote(fontes.tenda, [produto(1, 'Extrato de Tomate Elefante 275g', 5.25, '17896036000806')], hojeSP());
  for (const c of (await pedir(`/api/codigo?ean=${EXTRATO}`)).produtos) {
    const de = async (extra) => (await pedir(`/api/produto?fonte=${c.fonte}&item=${c.item}${extra}`)).mercados.map((m) => m.mercado);
    assert.deepEqual(await de('&todas=1'), ['savegnago', 'tenda'], c.mercado);
    assert.deepEqual(await de(''), [c.mercado]);
  }
});
