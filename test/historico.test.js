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
