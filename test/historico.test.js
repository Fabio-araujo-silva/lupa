// O histórico é para sempre: nada o apaga, mudar para o formato compacto não muda o que se lê, e a gravação que só
// trata o que mudou guarda o mesmo que a que tratava tudo.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { criarConsultas } from '../src/consulta.js';
import { guardando, guardarAntigos, espaco, RECENTE } from '../src/historico.js';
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
  for (const t of ['precos', 'precos_antigos', 'itens', 'fontes', 'nomes', 'embalagens', 'pesos']) {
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

