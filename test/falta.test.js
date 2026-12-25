// Produto em falta: o Savegnago põe outro preço no lugar do verdadeiro, e ele não pode virar oferta, alta nem etiqueta.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { criarConsultas } from '../src/consulta.js';
import { interpretarSimples, resolver } from '../src/busca.js';
import { criarCatalogo } from '../src/catalogo.js';
import { paraJulgar, semPrecoInventado } from '../src/falta.js';

const p = (desde, ate, preco, disponivel = 1, extra = {}) => ({ desde, ate, preco, precoDe: null, anunciada: 0, disponivel, ...extra });

test('em falta no Savegnago vale o último preço de quando havia; nas outras lojas, o que o site diz', () => {
  const vistos = [p('2026-12-01', '2026-12-02', 9.5, 0), p('2026-12-03', '2026-12-10', 12.95), p('2026-12-11', '2026-12-13', 9.5, 0), p('2026-12-14', '2026-12-20', 13.5)];
  assert.deepEqual(semPrecoInventado('savegnago', vistos).map((x) => [x.desde, x.ate, x.preco, x.disponivel]),
    [['2026-12-03', '2026-12-10', 12.95, 1], ['2026-12-11', '2026-12-13', 12.95, 0], ['2026-12-14', '2026-12-20', 13.5, 1]]);
  assert.equal(semPrecoInventado('tenda', vistos), vistos);
  assert.equal(paraJulgar('tenda', vistos), vistos);
});

test('para julgar a oferta, os dias em falta não contam como dias naquele preço', () => {
  const vistos = [p('2026-12-01', '2026-12-08', 8), p('2026-12-09', '2026-12-10', 5, 1, { anunciada: 1, precoDe: 8 }), p('2026-12-11', '2026-12-19', 9.5, 0), p('2026-12-20', '2026-12-20', 8)];
  assert.deepEqual(paraJulgar('savegnago', vistos).map((x) => x.preco), [8, 5, 8]);
});

test('o que está em falta agora fica com um período só, no último preço e sem oferta', () => {
  const vistos = [p('2026-12-01', '2026-12-08', 5, 1, { anunciada: 1, precoDe: 8, selo: 'Leve 2' }), p('2026-12-09', '2026-12-10', 9.5, 0), p('2026-12-11', '2026-12-20', 4.13, 0)];
  const julgados = paraJulgar('savegnago', vistos);
  assert.equal(julgados.length, 2);
  assert.deepEqual([julgados[1].desde, julgados[1].ate, julgados[1].preco, julgados[1].precoDe, julgados[1].anunciada, julgados[1].disponivel],
    ['2026-12-09', '2026-12-20', 5, null, 0, 0]);
  assert.deepEqual(paraJulgar('savegnago', [p('2026-12-01', '2026-12-20', 9.5, 0)]), [], 'nunca foi visto à venda');
});

// ---------- do site até a tela ----------

let db, praca, fontes, coletor, consultas;
const item = (id, nome, preco, extra = {}) => ({
  idExterno: String(id), nome, marca: null, categoria: 'Padaria > Pães', preco, precoDe: null, anunciada: false, disponivel: true, link: 'l', imagem: null, ...extra,
});
const PAO = 'Pão de Forma Artesano Pullman 500g', NUNCA = 'Pão de Forma Integral Nutrella 450g', ACABOU = 'Pão de Hambúrguer Panco 200g';
const vendo = async (mercado, dia, regs) => coletor.gravarLote(fontes[mercado], regs, dia);

before(async () => {
  db = await abrirBanco(':memory:');
  praca = await garantirPracaPadrao(db);
  fontes = Object.fromEntries((await fontesAtivas(db, praca.slug)).map((f) => [f.mercado, f]));
  coletor = criarColetor(db);
  consultas = criarConsultas(db);
  for (let d = 1; d <= 20; d++) {
    const dia = `2026-12-${String(d).padStart(2, '0')}`, sumiu = d >= 10 && d <= 12;
    await vendo('savegnago', dia, [
      item(1, PAO, sumiu ? 9.5 : 12.95, { disponivel: !sumiu }),
      item(2, NUNCA, 9.5, { disponivel: false }),
      item(3, ACABOU, d < 15 ? 7 : 9.5, { disponivel: d < 15 }),
    ]);
    await vendo('tenda', dia, [item(1, PAO, sumiu ? 11 : 12, { disponivel: !sumiu })]);
  }
  for (const m of ['savegnago', 'tenda']) await coletor.avaliarFonte(fontes[m], '2026-12-20');
});
after(() => db.fechar());

const cartao = async (mercado, nome) => {
  const v = await db.prepare('SELECT v.fonte_id AS f, v.item_id AS i FROM vereditos v JOIN itens i ON i.id = v.item_id WHERE i.mercado = ? AND i.nome = ?').get(mercado, nome);
  return v ? consultas.produto(v.f, v.i, praca.slug) : null;
};

test('o pão que voltou ao estoque pelo mesmo preço não "subiu"', async () => {
  const c = await cartao('savegnago', PAO);
  assert.deepEqual([c.preco, c.codigo, c.disponivel], [12.95, 'normal', true]);
  assert.equal(c.fatos.precoAnterior, null);
  assert.equal(c.fatos.inicioPreco, '2026-12-01');
});

test('na ficha, os dias em falta aparecem no último preço, e a linha do tempo conta que acabou e que voltou', async () => {
  const c = await cartao('savegnago', PAO);
  assert.deepEqual(c.mercados[0].periodos.map((x) => [x.desde, x.preco, x.disponivel]), [['2026-12-01', 12.95, true], ['2026-12-10', 12.95, false], ['2026-12-13', 12.95, true]]);
  assert.deepEqual(c.eventos.map((e) => [e.dia, e.tipo]), [['2026-12-13', 'estoque'], ['2026-12-10', 'falta'], ['2026-12-01', 'inicio']]);
  assert.deepEqual([...new Set(c.serie.map((s) => s[2]))], [12.95], 'nem a miniatura do cartão mostra o preço inventado');
});

test('o que acabou continua na busca com o último preço de verdade', async () => {
  const c = await cartao('savegnago', ACABOU);
  assert.deepEqual([c.preco, c.disponivel, c.emOferta, c.visto], [7, false, false, '2026-12-20']);
});

test('o que nunca foi visto à venda não tem preço para mostrar, mas o que o site disse fica guardado', async () => {
  assert.equal(await cartao('savegnago', NUNCA), null);
  const ix = await criarCatalogo(db).indice('mercado');
  const nomes = resolver(ix, interpretarSimples(ix, 'pão de forma')).flatMap((g) => g.itens).map((x) => x.fonte);
  assert.deepEqual(nomes.sort(), [fontes.savegnago.id, fontes.tenda.id].sort(), 'só o Pullman, nas duas lojas');
  const guardado = await db.prepare('SELECT COUNT(*) AS n, SUM(obs) AS dias FROM precos p JOIN itens i ON i.id = p.item_id WHERE i.nome = ?').get(NUNCA);
  assert.deepEqual([guardado.n, guardado.dias], [1, 20]);
});

test('no Tenda, o preço do que está em falta é o dele mesmo', async () => {
  const c = await cartao('tenda', PAO);
  assert.deepEqual(c.mercados.find((m) => m.atual).periodos.map((x) => x.preco), [12, 11, 12]);
});

test('a embalagem menor é comparada com o último preço de verdade da maior', async () => {
  const f = { ...fontes.savegnago, primeira_coleta: '2026-12-01' };
  for (let d = 1; d <= 20; d++) {
    const regs = [];
    if (d <= 10) regs.push(item(4, 'Bisnaguinha Seven Boys 300g', d < 9 ? 8 : 12.5, { disponivel: d < 9 })); // acabou, e depois sumiu
    if (d >= 9) regs.push(item(5, 'Bisnaguinha Seven Boys 250g', 8));
    await coletor.gravarLote(f, regs, `2026-12-${String(d).padStart(2, '0')}`);
  }
  await coletor.avaliarFonte(f, '2026-12-20');
  const v = await db.prepare("SELECT v.reduflacao FROM vereditos v JOIN itens i ON i.id = v.item_id WHERE i.mercado = 'savegnago' AND i.id_externo = '5'").get();
  const r = JSON.parse(v.reduflacao);
  assert.deepEqual([r.tipo, r.nomeAntes, r.de.preco, r.para.preco, Math.round(r.altaPorUnidade * 100)], ['substituto', 'Bisnaguinha Seven Boys 300g', 8, 8, 20]);
});
