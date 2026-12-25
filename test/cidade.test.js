// A comparação entre mercados (mesmo código de barras) e a releitura de gramaturas.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco, lerMeta } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { criarConsultas } from '../src/consulta.js';
import { comparavel, comparar, cruzarMercados, resumoDaCidade, MENOR, MAIS_CARO } from '../src/cidade.js';
import { manterBanco, reprocessarGramaturas, VERSAO_CODIGOS, VERSAO_GRAMATURA } from '../src/manutencao.js';

// ---------- regras (sem banco) ----------

const p = (mercado, preco, extra = {}) => ({ mercado, preco, disponivel: 1, gramTotal: null, gramUn: null, ...extra });

test('comparável: mesma embalagem e diferença de preço plausível', () => {
  assert.equal(comparavel(p('a', 10), p('b', 12)), true);
  assert.equal(comparavel(p('a', 10), p('b', 29.9)), true, 'atacado x varejo chega perto de 3 vezes');
  assert.equal(comparavel(p('a', 3.85), p('b', 48.09)), false, 'unidade x caixa fechada com o mesmo código de barras');
  assert.equal(comparavel(p('a', 10), p('b', 30)), false, '3 vezes já não compara');
  assert.equal(comparavel(p('a', 0), p('b', 5)), false);
});

test('comparável: o tamanho da embalagem tem de bater quando os dois sites informam', () => {
  const g = (total, un) => ({ gramTotal: total, gramUn: un });
  assert.equal(comparavel(p('a', 5.99, g(430, 'g')), p('b', 4.99, g(450, 'g'))), true, 'nome de catálogo desatualizado (430 g x 450 g)');
  assert.equal(comparavel(p('a', 19.9, g(1000, 'g')), p('b', 22.9, g(500, 'g'))), false, '2 potes x 1 pote');
  assert.equal(comparavel(p('a', 8.99, g(125, 'g')), p('b', 6.79, g(75, 'g'))), false, 'peso líquido x peso drenado: na dúvida, não compara');
  assert.equal(comparavel(p('a', 9.99, g(250, 'g')), p('b', 4.99, g(10, 'un'))), true, 'unidades diferentes (g x un) não dá para conferir o tamanho');
  assert.equal(comparavel(p('a', 9.99, g(4, 'un')), p('b', 4.99, g(1, 'un'))), false, 'pacote com 4 x avulso');
  assert.equal(comparavel(p('a', 9.99), p('b', 8.99, g(500, 'g'))), true, 'um dos sites não informa o tamanho');
});

test('comparável: remédio com a mesma caixa nos dois nomes pode custar bem mais de 3 vezes', () => {
  const g = (total, un) => ({ gramTotal: total, gramUn: un });
  assert.equal(comparavel(p('drogariasp', 19.99, g(30, 'un')), p('rosario', 5.09, g(30, 'un'))), true, 'enalapril 5 mg, 24/12/2026');
  assert.equal(comparavel(p('drogariasp', 19.99), p('rosario', 5.09, g(30, 'un'))), false, 'sem o tamanho nos dois, vale o limite de sempre');
  assert.equal(comparavel(p('drogariasp', 60, g(30, 'un')), p('rosario', 5.09, g(30, 'un'))), false, 'acima disso é cadastro errado');
  assert.equal(comparavel(p('savegnago', 19.99, g(500, 'g')), p('tenda', 5.09, g(500, 'g'))), false, 'mercado continua em 3 vezes');
  const nome = (n) => ({ ...g(30, 'un'), nome: n });
  assert.equal(comparavel(p('rosario', 37.18, nome('Brasart 160Mg 30Comprimidos')), p('drogariasp', 45.34, nome('Brasart Valsartana 80mg 30 Comprimidos Revestidos'))), false, 'o mesmo código em duas doses é cadastro errado');
  assert.equal(comparavel(p('rosario', 37.18, nome('Brasart 80Mg 30Comprimidos')), p('drogariasp', 45.34, nome('Brasart Valsartana 80mg 30 Comprimidos Revestidos'))), true);
});

test('comparar: acha o concorrente mais barato e diz quem ganha', () => {
  const sav = p('savegnago', 10.9);
  const ten = p('tenda', 9.19);
  const ata = p('atacadao', 9.5);
  const g = [sav, ten, ata];
  assert.deepEqual(comparar(sav, g), { cidade: MAIS_CARO, outro: ten });
  assert.deepEqual(comparar(ten, g), { cidade: MENOR, outro: ata }, 'o mais barato olha para o segundo colocado');
  assert.deepEqual(comparar(ata, g), { cidade: MAIS_CARO, outro: ten });
});

test('comparar: empate conta como menor da cidade para os dois', () => {
  const a = p('savegnago', 7.99);
  const b = p('tenda', 7.99);
  assert.equal(comparar(a, [a, b]).cidade, MENOR);
  assert.equal(comparar(b, [a, b]).cidade, MENOR);
});

test('comparar: ignora o próprio mercado, o que está sem estoque e a embalagem diferente', () => {
  const sav = p('savegnago', 36.4);
  const caixa = p('tenda', 164.94);                 // caixa com 6: mesma barra, outro produto
  const semEstoque = p('tenda', 20, { disponivel: 0 });
  const duplicado = p('savegnago', 30);             // o mesmo mercado listou duas vezes
  assert.deepEqual(comparar(sav, [sav, caixa, semEstoque, duplicado]), { cidade: null, outro: null });
  const unidade = p('tenda', 27.49);
  assert.deepEqual(comparar(sav, [sav, caixa, semEstoque, duplicado, unidade]), { cidade: MAIS_CARO, outro: unidade });
});

test('comparar: produto sem estoque não é "menor da cidade", mas sabe onde tem', () => {
  const sav = p('savegnago', 5, { disponivel: 0 });
  const ten = p('tenda', 6);
  assert.deepEqual(comparar(sav, [sav, ten]), { cidade: null, outro: ten });
});

// ---------- no banco, pelo caminho da coleta ----------

const DIA = '2026-12-13';
const AMANHA = '2026-12-14';
let db, praca, fontes, coletor, consultas;
const item = (id, nome, preco, extra = {}) => ({ idExterno: String(id), nome, marca: 'Marca', categoria: 'Mercearia > Matinais', preco, disponivel: true, ...extra });
const veredito = (mercado, idExterno) => db.prepare(`SELECT v.cidade, v.outro_preco AS outroPreco, v.outro_mercado AS outroMercado, v.unit, v.unit_un AS unitUn, v.reduflacao
  FROM vereditos v JOIN itens i ON i.id = v.item_id WHERE i.mercado = ? AND i.id_externo = ?`).get(mercado, String(idExterno));

before(async () => {
  db = await abrirBanco(':memory:');
  praca = await garantirPracaPadrao(db);
  fontes = Object.fromEntries((await fontesAtivas(db, praca.slug)).map((f) => [f.mercado, f]));
  coletor = criarColetor(db);
  consultas = criarConsultas(db);
  await coletor.gravarLote(fontes.savegnago, [
    item(1, 'Café Torrado 500g', 18.9, { ean: '789000000001', anunciada: true, precoDe: 24.9 }),
    item(2, 'Biscoito Recheado 130g', 2.49, { ean: '789000000002', anunciada: true, precoDe: 3.29 }),
    item(3, 'Goma de Mascar 8g', 3.85, { ean: '789000000003', anunciada: true, precoDe: 4.5 }),
    item(4, 'Sabão em Pó 800g', 9.9, { ean: '789000000004', anunciada: true, precoDe: 12.9 }),
  ], DIA);
  await coletor.gravarLote(fontes.tenda, [
    item(11, 'Café Torrado e Moído 500g', 16.5, { ean: '789000000001' }),
    item(12, 'Biscoito Recheado 130g', 2.99, { ean: '789000000002' }),
    item(13, 'Goma de Mascar Caixa com 21 unidades de 8g', 48.09, { ean: '789000000003' }),
  ], DIA);
  await coletor.gravarLote(fontes.atacadao, [
    item(21, 'Café Torrado 500g', 17.2, { ean: '789000000001' }),
  ], DIA);
});

after(() => db.fechar());

test('a coleta já grava a comparação: quem é o menor da cidade e quem perde', async () => {
  assert.deepEqual((await veredito('savegnago', 1)).cidade, MAIS_CARO);
  assert.equal((await veredito('savegnago', 1)).outroMercado, 'tenda');
  assert.equal((await veredito('savegnago', 1)).outroPreco, 16.5);
  assert.equal((await veredito('tenda', 11)).cidade, MENOR);
  assert.equal((await veredito('tenda', 11)).outroMercado, 'atacadao', 'o mais barato aponta o segundo colocado');
  assert.equal((await veredito('atacadao', 21)).cidade, MAIS_CARO);
  assert.equal((await veredito('savegnago', 2)).cidade, MENOR);
  assert.equal((await veredito('tenda', 12)).cidade, MAIS_CARO);
  assert.equal((await veredito('savegnago', 3)).cidade, null, 'unidade x caixa fechada não se compara');
  assert.equal((await veredito('savegnago', 4)).cidade, null, 'só um mercado vende');
  assert.deepEqual(await resumoDaCidade(db, praca.slug), { menor: 1, outro: 1, comparadas: 2 }, 'só conta o que está em oferta');
});

test('a lista filtra, conta e ordena pela comparação', async () => {
  const tudo = await consultas.ofertas({ praca: praca.slug });
  assert.equal(tudo.total, 4);
  assert.deepEqual(tudo.contagem.cidade, { menor: 1, outro: 1 });
  // sem histórico, a ordem é: menor da cidade, sem comparação (pelo desconto anunciado), mais caro que o vizinho
  assert.deepEqual(tudo.itens.map((c) => c.nome), ['Biscoito Recheado 130g', 'Sabão em Pó 800g', 'Goma de Mascar 8g', 'Café Torrado 500g']);
  const biscoito = tudo.itens[0];
  assert.equal(biscoito.menorDaCidade, true);
  assert.deepEqual({ mercado: biscoito.outro.mercado, preco: biscoito.outro.preco }, { mercado: 'tenda', preco: 2.99 });
  const cafe = tudo.itens[3];
  assert.equal(cafe.cidade, MAIS_CARO);
  assert.deepEqual({ mercado: cafe.outro.mercado, preco: cafe.outro.preco }, { mercado: 'tenda', preco: 16.5 });

  const menor = await consultas.ofertas({ praca: praca.slug, cidade: 'menor' });
  assert.deepEqual(menor.itens.map((c) => c.nome), ['Biscoito Recheado 130g']);
  assert.deepEqual(menor.contagem.cidade, { menor: 1, outro: 1 }, 'o próprio filtro não muda os números dele');
  const outro = await consultas.ofertas({ praca: praca.slug, cidade: 'outro' });
  assert.deepEqual(outro.itens.map((c) => c.nome), ['Café Torrado 500g']);
  assert.equal((await consultas.ofertas({ praca: praca.slug, cidade: 'bobagem' })).total, 4, 'valor desconhecido é ignorado');
  assert.deepEqual((await consultas.resumos(praca.slug)).mercado.cidade, { menor: 1, outro: 1, comparadas: 2 });
});

test('a ficha separa o que é o mesmo produto do que é outra embalagem', async () => {
  const goma = (await consultas.ofertas({ praca: praca.slug })).itens.find((c) => c.nome.startsWith('Goma'));
  const ficha = await consultas.produto(goma.fonte, goma.item, praca.slug);
  const caixa = ficha.mercados.find((m) => m.mercado === 'tenda');
  assert.equal(caixa.comparavel, false);
  assert.equal(caixa.nome, 'Goma de Mascar Caixa com 21 unidades de 8g');
  assert.equal(ficha.mercados.find((m) => m.atual).comparavel, true);
  assert.equal(ficha.outro, null);
});

test('preço novo num mercado muda o resultado dos outros na hora', async () => {
  // no dia seguinte o Tenda sobe o café: o Atacadão vira o menor da cidade
  await coletor.gravarLote(fontes.tenda, [item(11, 'Café Torrado e Moído 500g', 19.9, { ean: '789000000001' })], AMANHA);
  assert.equal((await veredito('atacadao', 21)).cidade, MENOR);
  assert.equal((await veredito('atacadao', 21)).outroMercado, 'savegnago');
  assert.equal((await veredito('savegnago', 1)).cidade, MAIS_CARO);
  assert.equal((await veredito('savegnago', 1)).outroMercado, 'atacadao');
  assert.equal((await veredito('savegnago', 1)).outroPreco, 17.2);
  assert.equal((await veredito('tenda', 11)).cidade, MAIS_CARO);
  // e o que não foi tocado continua como estava
  assert.equal((await veredito('savegnago', 2)).cidade, MENOR);
});

test('loja desligada sai da comparação; refazer sem mudança não regrava nada', async () => {
  assert.equal(await cruzarMercados(db, praca.slug), 0, 'nada mudou desde a última vez');
  await db.prepare('UPDATE fontes SET ativa = 0 WHERE id = ?').run(fontes.tenda.id);
  assert.ok(await cruzarMercados(db, praca.slug) > 0);
  assert.equal((await veredito('savegnago', 2)).cidade, null, 'o biscoito só existia no Tenda além do Savegnago');
  assert.equal((await veredito('savegnago', 1)).outroMercado, 'atacadao');
  await db.prepare('UPDATE fontes SET ativa = 1 WHERE id = ?').run(fontes.tenda.id);
  await cruzarMercados(db, praca.slug);
  assert.equal((await veredito('savegnago', 2)).cidade, MENOR);
});

// ---------- os códigos de barras que tinham sido guardados com os zeros da frente ----------

test('"0070330728509" e "070330728509" viram um produto só, e as lojas passam a se comparar', async () => {
  await coletor.gravarLote(fontes.savegnago, [item(90, 'Isqueiro Bic Maxi', 6.5, { ean: '70330728509' })], DIA);
  await coletor.gravarLote(fontes.tenda, [item(90, 'Isqueiro Bic Maxi', 5.2, { ean: '7891000000901' }), item(91, 'Isqueiro Bic Mini', 4.1, { ean: '7891000000918' })], DIA);
  const guardado = (mercado, id) => db.prepare(`SELECT p.id, p.ean FROM itens i JOIN produtos p ON p.id = i.produto_id WHERE i.mercado = ? AND i.id_externo = ?`).get(mercado, String(id));
  const maxi = await guardado('savegnago', 90), solto = await guardado('tenda', 90), mini = await guardado('tenda', 91);
  // como a versão antiga guardava: do jeito que cada loja escreve
  await db.prepare("UPDATE produtos SET ean = '0070330728509' WHERE id = ?").run(solto.id);
  await db.prepare("UPDATE produtos SET ean = '070330728493' WHERE id = ?").run(mini.id);
  await db.prepare("DELETE FROM meta WHERE chave = 'codigos_versao'").run();
  assert.equal((await veredito('savegnago', 90)).cidade, null, 'antes, um não via o outro');

  assert.equal((await manterBanco(db)).codigos, 1, 'um item mudou de produto');
  assert.equal(await lerMeta(db, 'codigos_versao'), VERSAO_CODIGOS);
  assert.deepEqual(await guardado('tenda', 90), maxi, 'os dois são o mesmo produto');
  assert.deepEqual(await guardado('tenda', 91), { id: mini.id, ean: '70330728493' }, 'quem não tinha par só mudou a escrita');
  assert.deepEqual([(await veredito('savegnago', 90)).cidade, (await veredito('tenda', 90)).cidade], [MAIS_CARO, MENOR]);
  assert.equal((await manterBanco(db)).codigos, 0, 'na segunda vez não há o que juntar');

  // e a coleta seguinte, com a loja escrevendo do jeito dela, não separa de novo
  await coletor.gravarLote(fontes.tenda, [item(90, 'Isqueiro Bic Maxi', 5.2, { ean: '0070330728509' })], AMANHA);
  assert.deepEqual(await guardado('tenda', 90), maxi);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM nomes n JOIN itens i ON i.id = n.item_id WHERE i.mercado = 'tenda' AND i.id_externo = '90'").get()).n, 0, 'nem anota troca de código');
});

// ---------- releitura das gramaturas ----------

test('corrigir o leitor de gramatura não vira "a embalagem encolheu"', async () => {
  await coletor.gravarLote(fontes.tenda, [item(30, 'Shampoo Darling 2x1 650ml', 10.99, { ean: '789000000030' })], DIA);
  const id = (await db.prepare("SELECT id FROM itens WHERE mercado = 'tenda' AND id_externo = '30'").get()).id;
  // simula o banco gravado pela versão antiga, que lia "2x1 650ml" como duas embalagens
  await db.prepare('UPDATE itens SET gram_total = 1300 WHERE id = ?').run(id);
  await db.prepare('UPDATE embalagens SET gram_total = 1300 WHERE item_id = ?').run(id);
  await db.prepare("UPDATE vereditos SET unit = 8.45, reduflacao = '{\"tipo\":\"mesmo\"}' WHERE item_id = ?").run(id);
  await db.prepare("DELETE FROM meta WHERE chave = 'gramatura_versao'").run();

  const feito = await manterBanco(db);
  assert.equal(feito.gramaturas, 1);
  assert.equal(await lerMeta(db, 'gramatura_versao'), VERSAO_GRAMATURA);
  assert.equal((await db.prepare('SELECT gram_total FROM itens WHERE id = ?').get(id)).gram_total, 650);
  assert.deepEqual((await db.prepare('SELECT gram_total AS t FROM embalagens WHERE item_id = ?').all(id)).map((e) => e.t), [650]);
  const v = await veredito('tenda', 30);
  assert.equal(Math.round(v.unit * 100) / 100, 16.91, 'R$ 10,99 por 650 ml = R$ 16,91 o litro');
  assert.equal(v.reduflacao, null);

  // a coleta do dia seguinte lê o mesmo nome e não registra troca de embalagem
  await coletor.gravarLote(fontes.tenda, [item(30, 'Shampoo Darling 2x1 650ml', 10.99, { ean: '789000000030' })], AMANHA);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM embalagens WHERE item_id = ?').get(id)).n, 1);
  assert.equal((await manterBanco(db)).gramaturas, 0, 'na segunda vez não há o que reler');
});

test('releitura: linhas do histórico de embalagens que ficaram iguais se juntam', async () => {
  await coletor.gravarLote(fontes.savegnago, [item(40, 'Molho 3X1 Hellmanns 360g', 9.9, { ean: '789000000040' })], DIA);
  const id = (await db.prepare("SELECT id FROM itens WHERE mercado = 'savegnago' AND id_externo = '40'").get()).id;
  // versão antiga: 1080 g; depois o site mudou o nome e ela leu 360 g, registrando uma "troca"
  await db.prepare('UPDATE embalagens SET gram_total = 1080 WHERE item_id = ?').run(id);
  await db.prepare("INSERT INTO embalagens (item_id, dia, nome, gram_total, gram_un) VALUES (?, ?, 'Molho Hellmanns 360g', 360, 'g')").run(id, AMANHA);
  await reprocessarGramaturas(db);
  const linhas = await db.prepare('SELECT dia, gram_total AS t FROM embalagens WHERE item_id = ? ORDER BY dia').all(id);
  assert.deepEqual(linhas.map((l) => [l.dia, l.t]), [[DIA, 360]], 'sobrou uma linha só, a mais antiga');
});

test('releitura: o nome que só estava nas embalagens vale até a véspera do tamanho seguinte', async () => {
  await coletor.gravarLote(fontes.savegnago, [item(41, 'Chocolate Lacta 90g', 9.9)], '2026-12-13');
  const { id } = await db.prepare("SELECT id FROM itens WHERE mercado = 'savegnago' AND id_externo = '41'").get();
  await db.prepare("INSERT INTO embalagens (item_id, dia, nome, gram_total, gram_un) VALUES (?, '2026-11-02', 'Chocolate Lacta 100g', 100, 'g')").run(id);
  await reprocessarGramaturas(db);
  assert.deepEqual(await db.prepare('SELECT nome, ate FROM nomes WHERE item_id = ?').all(id), [{ nome: 'Chocolate Lacta 100g', ate: '2026-12-12' }]);
});
