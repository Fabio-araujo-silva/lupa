// O histórico é para sempre: nada o apaga, mudar para o formato compacto não muda o que se lê, e a gravação que só
// trata o que mudou guarda o mesmo que a que tratava tudo.

import fs from 'node:fs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { criarConsultas } from '../src/consulta.js';
import { guardando, guardarAntigos, espaco, lerPeriodos, RECENTE } from '../src/historico.js';
import { somaDias } from '../src/tempo.js';

let db, fontes, coletor;
before(async () => {
  db = await abrirBanco(':memory:');
  const praca = await garantirPracaPadrao(db);
  fontes = Object.fromEntries((await fontesAtivas(db, praca.slug)).map((f) => [f.mercado, f]));
  coletor = criarColetor(db);
});
after(() => db.fechar());

/** Sorteio que se repete: o mesmo teste dá sempre o mesmo resultado. */
function sorteio(semente) {
  let s = semente;
  const proximo = () => { s = (s * 1103515245 + 12345) % 2 ** 31; return s / 2 ** 31; };
  return { chance: (p) => proximo() < p, um: (lista) => lista[Math.floor(proximo() * lista.length)], entre: (a, b) => a + Math.floor(proximo() * (b - a + 1)) };
}

const item = (id, nome, preco, extra = {}) => ({
  idExterno: String(id), nome, marca: null, categoria: 'Mercearia > Outros', preco, precoDe: null, anunciada: false, disponivel: true, link: 'l', imagem: null, ...extra,
});
const idDe = async (externo, mercado = 'tenda') => (await db.prepare('SELECT id FROM itens WHERE mercado = ? AND id_externo = ?').get(mercado, String(externo)))?.id;
const lerTudo = (fonteId, banco = db) => banco.prepare(`SELECT item_id, desde, ate, round(preco::numeric, 4) AS preco, round(preco_de::numeric, 4) AS preco_de, anunciada, selo,
    round(preco_atacado::numeric, 4) AS preco_atacado, qtd_atacado, disponivel, obs, origem FROM historico WHERE fonte_id = ? ORDER BY item_id, desde`).all(fonteId);

test('o banco recusa apagar o que conta a história', async () => {
  await coletor.gravarLote(fontes.tenda, [item(1, 'Arroz Tipo 1 Prato Fino 5kg', 25.9)], '2026-12-24');
  for (const t of ['precos', 'precos_antigos', 'itens', 'produtos', 'fontes', 'nomes', 'embalagens', 'pesos', 'coletas']) {
    await assert.rejects(db.prepare(`DELETE FROM ${t}`).run(), /não se apaga/, t);
    await assert.rejects(db.prepare(`TRUNCATE ${t}`).run(), /não se apaga/, t);
  }
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM precos').get()).n, 1);
  await assert.rejects(db.transacao(async () => {
    await guardando(db);
    assert.equal((await db.prepare('DELETE FROM precos').run()).changes, 1, 'quem põe em outro lugar pode');
    throw new Error('desiste');
  }), /desiste/);
  await db.transacao(() => guardando(db));
  await assert.rejects(db.prepare('DELETE FROM precos').run(), /não se apaga/, 'a licença acaba com a transação');
});

// ---------- o arquivo ----------

/** Três anos de um produto: preço que sobe e desce, promoção, atacado, falta, dia sem coleta. */
async function escreverAnos(fonteId, itemId, inicio, dias, semente) {
  const s = sorteio(semente), linhas = [];
  let preco = s.entre(200, 9000) / 100;
  for (let d = 0; d < dias;) {
    const dura = s.entre(0, 25), oferta = s.chance(0.3), atacado = s.chance(0.2);
    if (s.chance(0.7)) preco = Math.max(0.5, Math.round(preco * s.entre(85, 118)) / 100);
    if (s.chance(0.1)) preco = preco * 1.23457; // vendido por peso: tem fração de centavo
    linhas.push([fonteId, itemId, somaDias(inicio, d), somaDias(inicio, d + dura), preco, oferta ? preco * 1.3 : null, oferta ? 1 : 0, s.chance(0.2) ? `Leve ${s.entre(2, 9)}, "à vontade"` : null,
      atacado ? preco * 0.9 : null, atacado ? s.entre(2, 12) : null, s.chance(0.1) ? 0 : 1, Math.max(1, dura + 1 - s.entre(0, 3)), s.chance(0.1) ? 'otimizador' : null]);
    d += dura + 1 + (s.chance(0.1) ? s.entre(1, 40) : 0);
  }
  for (const l of linhas) {
    await db.prepare(`INSERT INTO precos (fonte_id, item_id, desde, ate, preco, preco_de, anunciada, selo, preco_atacado, qtd_atacado, disponivel, obs, origem)
      VALUES (${l.map(() => '?').join(', ')})`).run(...l);
  }
  return linhas.length;
}

test('guardar o que é antigo não muda o que se lê, e ocupa uma linha por ano', async () => {
  const f = fontes.atacadao.id, inicio = '2024-01-10', hoje = '2026-12-24';
  let quantos = 0;
  for (let i = 0; i < 8; i++) quantos += await escreverAnos(f, 9000 + i, inicio, 1078, 77 + i);
  const antes = await lerTudo(f);
  assert.equal(antes.length, quantos);
  assert.equal(await guardarAntigos(db, f, hoje, { porVez: 5 }), 5, 'vai aos poucos');
  assert.deepEqual(await lerTudo(f), antes);
  assert.equal(await guardarAntigos(db, f, hoje, { porVez: 5 }), 3);
  assert.equal(await guardarAntigos(db, f, hoje, { porVez: 5 }), 0);
  assert.deepEqual(await lerTudo(f), antes);
  const ficou = await db.prepare('SELECT COUNT(*) AS n, MIN(ate) AS ate FROM precos WHERE fonte_id = ?').get(f);
  assert.ok(ficou.ate >= somaDias(hoje, -RECENTE) && ficou.n < quantos / 5, `ficaram ${ficou.n} de ${quantos}`);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM precos_antigos WHERE fonte_id = ?').get(f)).n, 24, '8 produtos em 3 anos');

  // passam dois meses: o que envelheceu entra na linha do mesmo ano, junto do que já estava lá
  const depois = somaDias(hoje, 60);
  assert.equal(await guardarAntigos(db, f, depois), 8);
  assert.deepEqual(await lerTudo(f), antes);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM precos_antigos WHERE fonte_id = ?').get(f)).n, 24);
});

test('o que não se lê igual depois fica onde está, e não segura os outros', async () => {
  const f = fontes.americanas.id;
  const inserir = (id, desde, ate, preco) => db.prepare('INSERT INTO precos (fonte_id, item_id, desde, ate, preco) VALUES (?, ?, ?, ?, ?)').run(f, id, desde, ate, preco);
  const soltos = async () => (await db.prepare('SELECT item_id FROM precos WHERE fonte_id = ? ORDER BY item_id').all(f)).map((l) => l.item_id);
  for (let id = 9100; id < 9140; id++) await inserir(id, '2026-01-01', '2026-01-10', id === 9100 ? 25_000_000 : 5);
  await inserir(9140, '2026-2-3', '2026-02-10', 5);   // data que o arquivo escreveria de outro jeito
  await inserir(9141, '1800-01-01', '2026-02-10', 5); // e período que não cabe em SMALLINT
  const antes = await lerTudo(f);
  await assert.rejects(guardarAntigos(db, f, '2026-12-24'), /item 9140: .*mudaria o que se lê.*; item 9141: /);
  assert.deepEqual(await soltos(), [9140, 9141]);
  assert.deepEqual(await lerTudo(f), antes);

  // muitos de uma vez é outro problema: para em vez de tentar um por um
  for (let id = 9150; id < 9250; id++) await inserir(id, '2026-2-3', '2026-02-10', 5);
  await assert.rejects(guardarAntigos(db, f, '2026-12-24'), /^Error: guardar mudaria/);
  assert.equal((await soltos()).length, 102);
});

test('se guardar estragasse qualquer coisa, a conferência perceberia e ficaria tudo como estava', async () => {
  const outro = await abrirBanco(':memory:');
  try {
    const inserir = outro.prepare(`INSERT INTO precos (fonte_id, item_id, desde, ate, preco, preco_de, anunciada, selo, preco_atacado, qtd_atacado, disponivel, obs, origem)
      VALUES (1, ?, ?, ?, 10, 12, 1, 'Leve 3', 9, 3, 0, 2, 'otimizador')`);
    for (const l of [[1, '2024-03-01', '2024-03-05'], [1, '2025-03-01', '2025-03-05'], [2, '2025-04-01', '2025-04-05']]) await inserir.run(...l);
    const antes = await lerTudo(1, outro);
    const danos = { desde: 'ARRAY[(NEW.desde)[1] + 1]', dias: 'ARRAY[(NEW.dias)[1] + 1]', preco: 'ARRAY[(NEW.preco)[1] + 1]', ...Object.fromEntries(['preco_de', 'marcas', 'faltas', 'selo', 'preco_atacado', 'qtd_atacado', 'origem'].map((c) => [c, 'NULL'])) };
    for (const [coluna, dano] of Object.entries(danos)) {
      await outro.exec(`CREATE OR REPLACE FUNCTION estragar() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.ano = 2024 THEN NEW.${coluna} := ${dano}; END IF; RETURN NEW; END $$;
        CREATE OR REPLACE TRIGGER estraga BEFORE INSERT ON precos_antigos FOR EACH ROW EXECUTE FUNCTION estragar();`);
      await assert.rejects(guardarAntigos(outro, 1, '2026-12-24'), /item 1: guardar mudaria o que se lê/, coluna);
      assert.deepEqual(await lerTudo(1, outro), antes, coluna);
    }
    assert.deepEqual(await outro.prepare('SELECT DISTINCT item_id FROM precos').all(), [{ item_id: 1 }], 'o outro produto foi guardado');
    await outro.exec('DROP TRIGGER estraga ON precos_antigos');
    assert.equal(await guardarAntigos(outro, 1, '2026-12-24'), 1);
    assert.deepEqual(await lerTudo(1, outro), antes);
  } finally { await outro.fechar(); }
});

test('para julgar lê só a janela, só quem ainda é visto, e a etiqueta de hoje', async () => {
  const f = fontes.americanas, reg = (preco, extra) => [item(90, 'Achocolatado Nescau 400g', preco, extra)];
  for (const [dia, preco, extra] of [['2025-12-20', 10], ['2025-12-30', 11], ['2026-01-03', 11], ['2026-05-10', 12, { disponivel: false, selo: 'velha' }],
    ['2026-12-24', 13, { precoDe: 15, anunciada: true, selo: 'nova', precoAtacado: 12, qtdAtacado: 3 }]]) await coletor.gravarLote(f, reg(preco, extra), dia);
  await coletor.gravarLote(f, [item(91, 'Achocolatado Toddy 400g', 9)], '2026-12-10');
  const ler = async () => [...await lerPeriodos(db, f.id, { desde: '2026-01-02', visto: '2026-12-20' })];
  const antes = await ler();
  assert.deepEqual(antes, [[await idDe(90, 'americanas'), {
    periodos: [
      { desde: '2025-12-30', ate: '2026-01-03', preco: 11, precoDe: null, anunciada: 0, disponivel: 1 }, // já corria quando a janela começa
      { desde: '2026-05-10', ate: '2026-05-10', preco: 12, precoDe: null, anunciada: 0, disponivel: 0 },
      { desde: '2026-12-24', ate: '2026-12-24', preco: 13, precoDe: 15, anunciada: 1, disponivel: 1, selo: 'nova', preco_atacado: 12, qtd_atacado: 3 },
    ],
    gram: { gram_total: 400, gram_un: 'g' },
  }]]);
  await guardarAntigos(db, f.id, '2026-12-24').catch(() => {}); // os ruins de propósito desta loja reclamam
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM precos WHERE item_id = ?').get(antes[0][0])).n, 1);
  assert.deepEqual(await ler(), antes);
});

test('peso digitado em gramas não derruba o lote nem estraga o que já foi guardado', async () => {
  const f = fontes.atacadao, nome = 'Contra Filé Bovino Peça';
  const peca = (kg, quilo = 64.9) => [item(50, nome, Math.floor(quilo * kg * 100 + 1e-6) / 100, { peso: kg }), item(51, 'Sal Refinado Cisne 1kg', 3.5)];
  await coletor.gravarLote(f, peca(3.5), '2026-01-10');
  await guardarAntigos(db, f.id, '2026-12-01');
  await coletor.gravarLote(f, peca(3500), '2026-12-01');
  assert.equal((await coletor.gravarLote(f, peca(3500), '2026-12-02')).length, 0);
  await coletor.gravarLote(f, peca(3.5), '2026-12-03');
  const ids = [await idDe(50, 'atacadao'), await idDe(51, 'atacadao')];
  assert.deepEqual((await lerTudo(f.id)).filter((l) => ids.includes(l.item_id) && l.desde < '2026-12-01').map((l) => l.preco), [227.15, 3.5]);
});

test('o mesmo código duas vezes na página é um preço só, o último', async () => {
  const f = fontes.atacadao;
  for (const dia of ['2026-12-01', '2026-12-02', '2026-12-03']) await coletor.gravarLote(f, [item(60, 'Feijão Carioca Kicaldo 1kg', 5), item(60, 'Feijão Carioca Kicaldo 1kg', 6)], dia);
  assert.deepEqual(await db.prepare('SELECT desde, ate, preco FROM precos WHERE item_id = ?').all(await idDe(60, 'atacadao')), [{ desde: '2026-12-01', ate: '2026-12-03', preco: 6 }]);
});

test('a oferta é julgada igual, esteja o passado onde estiver; e a ficha mostra a vida toda do produto', async () => {
  const f = fontes.tenda, hoje = '2026-12-24';
  const dias = [['2024-05-01', 20], ['2025-03-10', 22], ['2026-01-05', 24], ['2026-06-20', 26], ['2026-11-01', 26]];
  for (const [dia, preco] of dias) await coletor.gravarLote(f, [item(20, 'Café Torrado Pilão 500g', preco)], dia);
  await coletor.gravarLote(f, [item(20, 'Café Torrado Pilão 500g', 26)], '2026-12-23');
  await coletor.gravarLote(f, [item(20, 'Café Torrado Pilão 500g', 19.9, { precoDe: 26, anunciada: true })], hoje);
  const id = await idDe(20), consultas = criarConsultas(db);
  const ver = async () => {
    await coletor.avaliarFonte(f, hoje);
    const p = await consultas.produto(f.id, id, 'sao-carlos');
    return { fatos: p.fatos, eventos: p.eventos, periodos: p.mercados[0].periodos, resumo: p.resumo, menorEm: p.menorEm };
  };
  const antes = await ver();
  assert.equal(antes.periodos.length, 7);
  assert.equal(antes.periodos[0].desde, '2024-05-01');
  assert.ok(await guardarAntigos(db, f.id, hoje) > 0);
  assert.deepEqual(await ver(), antes);
});

// ---------- o que conta como mudança ----------

test('cada coisa que a loja muda abre um período; na segunda leitura do dia, corrige o de hoje', async () => {
  const f = fontes.atacadao, cheio = { precoDe: 12, anunciada: true, selo: 'x', precoAtacado: 9, qtdAtacado: 6 };
  const trocas = [['preco', 10.01, 'preco'], ['precoDe', 12.01, 'preco_de'], ['anunciada', false, 'anunciada', 0], ['disponivel', false, 'disponivel', 0],
    ['selo', 'y', 'selo'], ['precoAtacado', 9.01, 'preco_atacado'], ['qtdAtacado', 12, 'qtd_atacado']];
  for (const [k, [campo, novo, coluna, fica = novo]] of trocas.entries()) {
    const antes = item(80 + k, `Produto ${80 + k} 200g`, 10, cheio), depois = { ...antes, [campo]: novo };
    for (const [dia, reg] of [['2026-12-01', antes], ['2026-12-02', antes], ['2026-12-02', depois], ['2026-12-03', antes], ['2026-12-03', depois]]) await coletor.gravarLote(f, [reg], dia);
    const ps = await db.prepare(`SELECT desde, ate, ${coluna} AS v FROM precos WHERE item_id = ? ORDER BY desde`).all(await idDe(80 + k, 'atacadao'));
    assert.deepEqual(ps.map((p) => [p.desde, p.ate, p.v === fica]), [['2026-12-01', '2026-12-01', false], ['2026-12-02', '2026-12-02', true], ['2026-12-03', '2026-12-03', true]], campo);
  }
});

test('até dez dias sem ver o produto é o mesmo período; onze, não se sabe', async () => {
  const f = fontes.tenda, nome = 'Farinha de Trigo Dona Benta 1kg';
  for (const [dia, preco] of [['2026-11-01', 6], ['2026-11-11', 6], ['2026-11-22', 6], ['2026-11-26', 7]]) await coletor.gravarLote(f, [item(35, nome, preco)], dia);
  const ps = await db.prepare('SELECT desde, ate, preco, obs FROM precos WHERE item_id = ? ORDER BY desde').all(await idDe(35));
  assert.deepEqual(ps.map((p) => Object.values(p)), [['2026-11-01', '2026-11-11', 6, 2], ['2026-11-22', '2026-11-22', 6, 1], ['2026-11-26', '2026-11-26', 7, 1]],
    'entre um preço e outro também não se sabe até quando valeu o de antes');
});

test('etiqueta e preço de atacado também são história; a tela não os mostra como outro preço', async () => {
  const f = fontes.tenda, reg = (extra) => [item(30, 'Leite Integral Italac 1L', 4.99, extra)];
  await coletor.gravarLote(f, reg({ precoAtacado: 4.79, qtdAtacado: 12 }), '2026-12-20');
  await coletor.gravarLote(f, reg({ precoAtacado: 4.79, qtdAtacado: 12 }), '2026-12-21');
  await coletor.gravarLote(f, reg({ precoAtacado: 4.59, qtdAtacado: 12 }), '2026-12-22');
  await coletor.gravarLote(f, reg({ precoAtacado: 4.59, qtdAtacado: 12, selo: 'R$ 4,49 no Cartão Tenda' }), '2026-12-23');
  const id = await idDe(30);
  assert.deepEqual(await db.prepare('SELECT desde, ate, preco_atacado, selo, obs FROM precos WHERE item_id = ? ORDER BY desde').all(id), [
    { desde: '2026-12-20', ate: '2026-12-21', preco_atacado: 4.79, selo: null, obs: 2 },
    { desde: '2026-12-22', ate: '2026-12-22', preco_atacado: 4.59, selo: null, obs: 1 },
    { desde: '2026-12-23', ate: '2026-12-23', preco_atacado: 4.59, selo: 'R$ 4,49 no Cartão Tenda', obs: 1 },
  ]);
  const p = await criarConsultas(db).produto(f.id, id, 'sao-carlos');
  assert.deepEqual(p.mercados[0].periodos.map((x) => [x.desde, x.ate]), [['2026-12-20', '2026-12-23']]);
  assert.equal((await criarConsultas(db).cartoes([[f.id, id]]))[0].serie.length, 1, 'e o desenho do cartão é um traço só');
});

test('etiqueta que muda enquanto o produto está fora da lista não encurta o histórico', async () => {
  const f = fontes.tenda, reg = (selo) => [item(33, 'Café Torrado 3 Corações 500g', 10, { selo })];
  for (const [dia, selo] of [['2026-12-01', 'até 05/12'], ['2026-12-05', 'até 12/12'], ['2026-12-20', 'até 26/12']]) await coletor.gravarLote(f, reg(selo), dia);
  assert.deepEqual(await db.prepare('SELECT desde, ate, obs FROM precos WHERE item_id = ? ORDER BY desde').all(await idDe(33)), [
    { desde: '2026-12-01', ate: '2026-12-04', obs: 1 }, { desde: '2026-12-05', ate: '2026-12-05', obs: 1 }, { desde: '2026-12-20', ate: '2026-12-20', obs: 1 },
  ], 'até dez dias sem ver é o mesmo preço; quinze, não se sabe');
});

test('a segunda leitura do dia vale mais: o período de antes volta para ontem, e conta um dia a menos', async () => {
  const f = fontes.tenda, reg = (preco) => [item(31, 'Açúcar União 1kg', preco)];
  for (const [dia, preco] of [['2026-12-22', 5], ['2026-12-23', 5], ['2026-12-23', 4.5], ['2026-12-23', 4.4]]) await coletor.gravarLote(f, reg(preco), dia);
  assert.deepEqual(await db.prepare('SELECT desde, ate, preco, obs FROM precos WHERE item_id = ? ORDER BY desde').all(await idDe(31)),
    [{ desde: '2026-12-22', ate: '2026-12-22', preco: 5, obs: 1 }, { desde: '2026-12-23', ate: '2026-12-23', preco: 4.4, obs: 1 }]);
});

test('a coleta de ontem que passa da meia-noite não mexe no que uma busca já leu hoje', async () => {
  const f = fontes.tenda, nome = 'Achocolatado Toddy 370g';
  const ver = async () => [await lerTudo(f.id), await db.prepare("SELECT nome, visto_ultimo FROM itens WHERE mercado = 'tenda' ORDER BY id").all(), await db.prepare('SELECT * FROM nomes ORDER BY item_id, ate').all()];
  for (const [dia, preco] of [['2026-12-08', 10], ['2026-12-10', 10]]) await coletor.gravarLote(f, [item(36, nome, preco), item(37, nome, dia.endsWith('08') ? 9 : preco)], dia);
  const antes = await ver();
  for (const reg of [item(36, nome, 12), item(36, nome, 10, { selo: 'até 12/12' }), item(36, 'Achocolatado Toddy Original 370g', 10), item(37, nome, 12)]) {
    await coletor.gravarLote(f, [reg], '2026-12-09');
    assert.deepEqual(await ver(), antes);
  }
});

test('em cada dia, como o produto se chamava e que código de barras tinha', async () => {
  const f = fontes.tenda, [a, b] = ['Panetone Bauducco 400g', 'Panetone Bauducco Edição de Natal 400g'];
  const vidas = [['2024-01-10', a, null], ['2024-06-01', a, '7891000000011'], ['2024-11-01', b, '7891000000011'], ['2025-01-10', a, '7891000000011'],
    ['2025-06-01', a, '7891000000028'], ['2025-11-01', b, '7891000000028'], ['2026-01-10', a, null]];
  for (const [dia, nome, ean] of vidas) await coletor.gravarLote(f, [item(32, nome, 30, { ean })], dia);
  const id = await idDe(32);
  const era = db.prepare(`SELECT nome, ean FROM (SELECT nome, ean, ate FROM nomes WHERE item_id = ?1 AND ate >= ?2
    UNION ALL SELECT i.nome, p.ean, 'hoje' FROM itens i JOIN produtos p ON p.id = i.produto_id WHERE i.id = ?1) x ORDER BY ate LIMIT 1`);
  const ao = [];
  for (const [dia] of vidas) { const e = await era.get(id, dia); ao.push([e.nome === a ? 'a' : 'b', e.ean]); }
  assert.deepEqual(ao.map((x) => x.join(' ').replace('78910000000', '')), ['a 11', 'a 11', 'b 11', 'a 11', 'a 28', 'b 28', 'a 28'],
    'o código que só apareceu depois já era o dele; o que o site deixou de dizer continua valendo');

  // a loja que alterna entre dois nomes não enche o banco
  for (let k = 0; k < 120; k++) await coletor.gravarLote(f, [item(34, k % 2 ? a : b, 30)], somaDias('2026-01-01', k));
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM nomes WHERE item_id = ?').get(await idDe(34))).n, 100);
});

test('a peça que muda de peso leva junto o preço que já estava guardado', async () => {
  const f = fontes.savegnago;
  const reg = (kg, extra) => [item(40, 'Queijo Prato Peça', Math.floor(40 * kg * 100) / 100, { peso: kg, ...extra }), item(41, 'Queijo Ralado 50g', 5, { precoDe: 6 })];
  await coletor.gravarLote(f, reg(2, { precoDe: 100, anunciada: true }), '2026-01-10');
  await coletor.gravarLote(f, reg(2), '2026-05-10');
  await coletor.gravarLote(f, reg(2), '2026-12-20');
  assert.equal(await guardarAntigos(db, f.id, '2026-12-20'), 2);
  await coletor.gravarLote(f, reg(1.5), '2026-12-21');
  assert.deepEqual((await lerTudo(f.id)).map((p) => [p.desde, p.ate, p.preco, p.preco_de]), [
    ['2026-01-10', '2026-01-10', 60, 75], ['2026-05-10', '2026-05-10', 60, null], ['2026-12-20', '2026-12-21', 60, null],
    ['2026-01-10', '2026-01-10', 5, 6], ['2026-05-10', '2026-05-10', 5, 6], ['2026-12-20', '2026-12-21', 5, 6], // o vizinho não muda
  ]);
});

// ---------- o caminho curto ----------

test('no mesmo preço, o veredito ganha a data de hoje; e quem tinha ficado sem volta a ter', async () => {
  const f = fontes.tenda, lote = [item(72, 'Óleo de Soja Liza 900ml', 7)];
  const ver = async () => db.prepare('SELECT dia, visto, preco FROM vereditos WHERE item_id = ?').get(await idDe(72));
  await coletor.gravarLote(f, lote, '2026-12-01');
  assert.equal((await coletor.gravarLote(f, lote, '2026-12-02')).length, 0);
  assert.deepEqual(await ver(), { dia: '2026-12-02', visto: '2026-12-02', preco: 7 });
  await db.prepare('DELETE FROM vereditos WHERE item_id = ?').run(await idDe(72)); // a conferência tira quem some por uns dias
  assert.equal((await coletor.gravarLote(f, lote, '2026-12-09')).length, 1);
  assert.deepEqual(await ver(), { dia: '2026-12-09', visto: '2026-12-09', preco: 7 });
});

test('a oferta que falta uns dias na lista e volta no mesmo preço é oferta de novo na hora', async () => {
  const f = { ...fontes.tenda, primeira_coleta: '2026-10-01' }, normal = item(70, 'Arroz Tipo 1 Camil 5kg', 27.9);
  const oferta = { ...normal, preco: 19.9, precoDe: 27.9, anunciada: true };
  const ver = async () => db.prepare('SELECT em_oferta, dias_preco, visto FROM vereditos WHERE item_id = ?').get(await idDe(70));
  for (let k = 0; k < 20; k++) await coletor.gravarLote(f, [normal], somaDias('2026-10-01', k));
  for (const dia of ['2026-10-21', '2026-10-22', '2026-10-23']) await coletor.gravarLote(f, [oferta], dia);
  await coletor.avaliarFonte(f, '2026-10-25');
  assert.equal((await ver()).em_oferta, 0, 'dois dias sem notícia: não se sabe se ainda vale');
  await coletor.gravarLote(f, [oferta], '2026-10-26');
  assert.deepEqual(await ver(), { em_oferta: 1, dias_preco: 6, visto: '2026-10-26' });
  assert.equal((await coletor.gravarLote(f, [oferta], '2026-10-27')).length, 0, 'e amanhã volta ao caminho curto');
});

test('loja que não foi conferida ontem é julgada na gravação', async () => {
  const f = { ...fontes.tenda, primeira_coleta: '2026-10-01' }, codigo = async () => (await db.prepare('SELECT codigo, em_oferta FROM vereditos WHERE item_id = ?').get(await idDe(71)));
  const conferida = (dia) => db.prepare('UPDATE fontes SET ultima_coleta = ? WHERE id = ?').run(dia, f.id);
  try {
    for (let k = 0; k < 41; k++) await coletor.gravarLote(f, [item(71, 'Macarrão Espaguete Renata 500g', k < 20 ? 30 : 24)], somaDias('2026-10-01', k));
    const queda = await codigo();
    assert.equal(queda.em_oferta, 1, 'baixou há menos de três semanas');
    await conferida('2026-11-10');
    assert.equal((await coletor.gravarLote(f, [item(71, 'Macarrão Espaguete Renata 500g', 24)], '2026-11-11')).length, 0);
    assert.deepEqual(await codigo(), queda);
    assert.equal((await coletor.gravarLote(f, [item(71, 'Macarrão Espaguete Renata 500g', 24)], '2026-11-12')).length, 1);
    assert.deepEqual(await codigo(), { codigo: 'normal', em_oferta: 0 }, 'o preço que baixou já é o de sempre');
  } finally { await conferida(null); }
});

test('a gravação mexe nas tabelas na ordem em que a abertura do banco as trava', () => {
  // fora dela, uma função da Vercel que acorda e outra que grava ficam uma esperando a outra (40P01)
  const textos = [];
  criarColetor({ ...db, prepare: (sql) => { textos.push(sql); return db.prepare(sql); } });
  const gravacao = textos.find((t) => t.includes('esticados AS')).match(/(?<=UPDATE )\w+/g);
  const abertura = fs.readFileSync(new URL('../src/banco.js', import.meta.url), 'utf8').matchAll(/CREATE INDEX IF NOT EXISTS \w+ ON (\w+)/g);
  assert.deepEqual(gravacao, [...new Set([...abertura].map((m) => m[1]))].filter((t) => gravacao.includes(t)));
  assert.equal(gravacao.length, 3);
});

test('gravar só o que mudou deixa o banco como ficaria se gravasse tudo', async () => {
  const outro = await abrirBanco(':memory:');
  try {
    const praca = await garantirPracaPadrao(outro);
    const fontesLa = Object.fromEntries((await fontesAtivas(outro, praca.slug)).map((f) => [f.mercado, f]));
    const la = criarColetor(outro), s = sorteio(2026);
    const aqui = await abrirBanco(':memory:');
    await garantirPracaPadrao(aqui);
    const ca = criarColetor(aqui);
    const mudancas = {
      nome: (r) => `${r.nome.replace(/ \d+g$/, '')} ${s.um([100, 200, 201, 500])}g`, marca: () => s.um([null, 'NESTLÉ', 'Nestlé', 'Garoto']), link: () => s.um(['l', 'm', null]),
      categoria: () => s.um(['', 'Mercearia', 'Mercearia > Doces', 'Bebidas > Sucos']), imagem: () => s.um([null, 'a.jpg']), ean: () => s.um([null, '7891000000011', '7891000000028']),
      preco: () => s.entre(100, 900) / 100, precoDe: () => s.um([null, 12.5]), anunciada: () => s.chance(0.5), disponivel: () => s.chance(0.7),
      selo: () => s.um([null, 'Leve 3']), precoAtacado: () => s.um([null, 1.5]), qtdAtacado: () => s.um([null, 6]), peso: () => s.um([null, null, 0.5, 2]),
    };
    let iguais = 0, todos = 0;
    for (const mercado of ['savegnago', 'rosario']) {
      const f = fontesLa[mercado];
      const produtos = Array.from({ length: 24 }, (_, k) => item(k, `Produto ${k} 200g`, 5, { precoAtacado: null, qtdAtacado: null, selo: null, ean: null, peso: null }));
      let dia = '2026-11-01';
      for (let d = 0; d < 25; d++) {
        const lote = [];
        for (const p of produtos) {
          if (s.chance(0.12)) continue; // não apareceu hoje
          if (s.chance(0.25)) { const c = s.um(Object.keys(mudancas)); p[c] = mudancas[c](p); }
          lote.push({ ...p });
        }
        todos += lote.length;
        iguais += lote.length - (await ca.gravarLote(f, lote, dia)).length;
        for (const r of lote) await la.salvarPreco(f.id, (await la.salvarItem(mercado, r, dia)).id, r, dia);
        if (s.chance(0.8)) dia = somaDias(dia, s.um([1, 1, 1, 1, 2, 12])); // às vezes lê de novo no mesmo dia, ou some por dias
      }
      for (const [b, c] of [[aqui, ca], [outro, la]]) await c.avaliarFonte({ ...f, primeira_coleta: '2026-11-01' }, dia), b;
    }
    assert.ok(iguais > todos / 2, `o caminho curto cuidou de ${iguais} de ${todos}`);
    const chave = 'mercado, id_externo';
    for (const [tabela, sql] of Object.entries({
      itens: `SELECT ${chave}, nome, nome_norm, marca, marca_norm, categoria, cat_norm, setor, link, imagem, gram_total, gram_un, familia, visto_primeiro, visto_ultimo,
        (SELECT ean FROM produtos p WHERE p.id = produto_id) AS ean FROM itens ORDER BY ${chave}`,
      precos: `SELECT ${chave}, desde, ate, preco, preco_de, anunciada, selo, preco_atacado, qtd_atacado, disponivel, obs FROM precos JOIN itens i ON i.id = item_id ORDER BY ${chave}, desde`,
      embalagens: `SELECT ${chave}, e.dia, e.nome, e.gram_total, e.gram_un FROM embalagens e JOIN itens i ON i.id = item_id ORDER BY ${chave}, dia`,
      pesos: `SELECT ${chave}, desde, kg FROM pesos JOIN itens i ON i.id = item_id ORDER BY ${chave}, desde`,
      nomes: `SELECT ${chave}, n.nome, ate FROM nomes n JOIN itens i ON i.id = item_id ORDER BY ${chave}, ate, n.nome`,
      vereditos: `SELECT ${chave}, dia, visto, codigo, grupo, em_oferta, v.preco, preco_de, ref, dias_hist, dias_preco, menor_em, unit, selo, preco_atacado, resumo, ordem, reduflacao
        FROM vereditos v JOIN itens i ON i.id = item_id ORDER BY ${chave}`,
    })) {
      assert.deepEqual(await aqui.prepare(sql).all(), await outro.prepare(sql).all(), tabela);
    }
    await aqui.fechar();
  } finally {
    await outro.fechar();
  }
});

test('quanto do banco está ocupado', async () => {
  const { usado, limite } = await espaco(db);
  assert.ok(usado > 1e6);
  assert.equal(limite, null, 'fora da Neon não há limite para vigiar');
});
