// O pedido escrito do jeito que as pessoas escrevem, sem IA, até a escolha do carrinho. Os nomes e os preços são os
// das três farmácias em 24/12/2026. Cada teste é um erro que já aconteceu: remédio trocado sem ninguém avisar.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarIndice } from '../src/busca.js';
import { limparItens, montarCarrinho } from '../src/carrinho.js';
import { pedidoSimples } from '../src/pedido-simples.js';
import { normalizar } from '../src/texto.js';

const FONTE = { drogariasp: 5, rosario: 6, nissei: 7 };
const LOJAS = Object.keys(FONTE);
let item = 0;
const p = (mercado, categoria, nome, preco, extra = {}) => ({
  fonte: FONTE[mercado], item: ++item, mercado, nome, marca: null, categoria, n: normalizar(nome), m: '',
  c: categoria.split(' > ').map(normalizar).join(' > '), preco, unit: null, un: null, ordem: 0, oferta: 0, disp: 1, p: item, ...extra,
});
const dsp = (folha, nome, preco, extra) => p('drogariasp', `Medicamentos > ${folha}`, nome, preco, extra);
const ros = (nome, preco, extra) => p('rosario', 'Medicamentos > Outros medicamentos', nome, preco, extra);
const nis = (nome, preco, extra) => p('nissei', 'Medicamentos', nome, preco, extra);
const indice = (linhas) => criarIndice({ prepare: () => ({ all: async () => linhas }) }, 'sao-carlos', 'farmacia');

/** O que o carrinho põe em cada item do pedido: [{ titulo, nome, confira }]. */
function pedir(ind, texto) {
  const r = montarCarrinho(ind, limparItens(pedidoSimples(texto, 'farmacia').itens), { modo: 'qualquer', mercados: LOJAS });
  return r.linhas.map((l) => ({ titulo: l.titulo, nome: l.escolha ? ind.linhas.find((x) => x.item === l.escolha.item).nome : null, confira: l.confira }));
}
const um = (ind, texto) => { const r = pedir(ind, texto); assert.equal(r.length, 1, `"${texto}" é um item só`); return r[0]; };

const LOSARTANA = 'Losartana Potássica';
const losartanas = [
  dsp(LOSARTANA, 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos', 3.99),
  dsp(LOSARTANA, 'Losartana Potássica 100mg Genérico EMS 30 Comprimidos', 9.99),
  dsp('Hidroclorotiazida + Losartana Potássica', 'Losartana Potássica 50mg + Hidroclorotiazida 12,5mg Genérico EMS 30 Comprimidos', 2.5),
];

test('a dose depois da vírgula é do remédio de antes, e uma dose sozinha não é item', async () => {
  const ind = await indice(losartanas);
  assert.equal(um(ind, 'losartana, 50mg').nome, 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos');
  assert.deepEqual(pedir(ind, 'losartana 50mg e 100mg').map((x) => x.nome), ['Losartana Potássica 50mg Genérico EMS 30 Comprimidos', 'Losartana Potássica 100mg Genérico EMS 30 Comprimidos']);
  assert.deepEqual(pedir(ind, '50mg'), []);
});

test('"vitamina e" não é cortada no "e"', async () => {
  const V = 'Vitaminas e suplementos > Vitamina';
  const ind = await indice([
    p('drogariasp', V, 'Vitamina E 400mg Biolab 30 Gelatinosas Moles', 32.39),
    p('drogariasp', V, 'Vitamina C 500mg Neo Química 30 Comprimidos', 12.9),
  ]);
  assert.equal(um(ind, 'vitamina e 400mg').nome, 'Vitamina E 400mg Biolab 30 Gelatinosas Moles');
});
