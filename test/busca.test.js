// A busca sem IA no catálogo inteiro: número, unidade e tamanho escritos de qualquer jeito.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarIndice, interpretarSimples, resolver } from '../src/busca.js';
import { normalizar } from '../src/texto.js';

const FONTE = { savegnago: 1, atacadao: 2, tenda: 3, drogariasp: 5, rosario: 6, nissei: 7 };
let item = 0;
const p = (mercado, categoria, nome, preco, marca = null) => ({
  fonte: FONTE[mercado], item: ++item, mercado, nome, marca, categoria, n: normalizar(nome), m: normalizar(marca || ''),
  c: categoria.split(' > ').map(normalizar).join(' > '), preco, unit: null, un: null, ordem: 0, oferta: 0, disp: 1, p: item,
});
const indice = (linhas, tipo) => criarIndice({ prepare: () => ({ all: async () => linhas }) }, 'sao-carlos', tipo);
/** Os nomes do que a caixa de pesquisa acha, na ordem. */
const achar = (ind, q) => resolver(ind, interpretarSimples(ind, q)).flatMap((g) => g.itens.map((x) => ind.linhas.find((l) => l.item === x.item && l.fonte === x.fonte))).map((l) => nomes.get(l.item));
const nomes = new Map();
const guardar = (linhas) => { for (const l of linhas) nomes.set(l.item, l.nome); return linhas; };

test('mercado: "guaraná 2", "2 l" e "2 litros" são a mesma garrafa', async () => {
  const B = 'Bebidas > Refrigerantes';
  const ind = await indice(guardar([
    p('savegnago', B, 'Refrigerante Guaraná Antarctica 2L', 8.99, 'Antarctica'), p('tenda', B, 'Refrigerante Guaraná Antarctica 2 Litros', 8.49, 'Antarctica'),
    p('savegnago', B, 'Refrigerante Guaraná Antarctica 350ml', 3.49, 'Antarctica'), p('atacadao', B, 'Refrigerante Coca-Cola 2L', 9.99, 'Coca-Cola'),
  ]), 'mercado');
  for (const q of ['guarana 2 litros', 'guarana 2 l', 'guarana 2l']) {
    assert.deepEqual(achar(ind, q).slice(0, 2).sort(), ['Refrigerante Guaraná Antarctica 2 Litros', 'Refrigerante Guaraná Antarctica 2L'], q);
  }
  assert.ok(achar(ind, 'guarana 2').includes('Refrigerante Guaraná Antarctica 2L'));
  assert.equal(achar(ind, 'coca cola 2 l')[0], 'Refrigerante Coca-Cola 2L');
});

test('mercado: o peso com espaço, com vírgula ou sem a unidade', async () => {
  const M = 'Mercearia > Grãos';
  const ind = await indice(guardar([
    p('savegnago', M, 'Arroz Agulhinha Tipo 1 Camil 5kg', 27.9, 'Camil'), p('tenda', M, 'Arroz Agulhinha Tipo 1 Camil 1kg', 6.9, 'Camil'),
    p('savegnago', 'Bebidas > Sucos', 'Suco de Uva Integral Aurora 1,5L', 19.9, 'Aurora'), p('savegnago', 'Bebidas > Sucos', 'Suco de Uva Integral Aurora 300ml', 6.9, 'Aurora'),
  ]), 'mercado');
  assert.equal(achar(ind, 'arroz 5 kg')[0], 'Arroz Agulhinha Tipo 1 Camil 5kg');
  assert.ok(achar(ind, 'arroz 5').includes('Arroz Agulhinha Tipo 1 Camil 5kg'));
  assert.equal(achar(ind, 'suco uva 1,5l')[0], 'Suco de Uva Integral Aurora 1,5L');
});

test('farmácia: o número é a dose, e o genérico puro vem antes da associação', async () => {
  const ind = await indice(guardar([
    p('drogariasp', 'Medicamentos > Hidroclorotiazida + Losartana Potássica', 'Losartana Potássica 50mg + Hidroclorotiazida 12,5mg Genérico EMS 30 Comprimidos', 12.9),
    p('drogariasp', 'Medicamentos > Losartana Potássica', 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos', 3.99),
    p('drogariasp', 'Medicamentos > Losartana Potássica', 'Losartana Potássica 100mg Genérico EMS 30 Comprimidos', 9.99),
    p('rosario', 'Medicamentos > Anti-hipertensivo', 'Concor 5Mg 30Comprimidos', 79.89), p('rosario', 'Curativos e aparelhos > Curativo', 'Gaze Estéril 5 Unidades', 1.9),
    p('drogariasp', 'Vitaminas e suplementos > Vitamina D', 'DPrev Vitamina D 2.000UI 30 Comprimidos', 37.9),
  ]), 'farmacia');
  const losartana = achar(ind, 'losartana 50');
  assert.equal(losartana[0], 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos');
  assert.ok(!losartana.some((n) => /100mg/.test(n)));
  assert.deepEqual(achar(ind, 'concor 5'), ['Concor 5Mg 30Comprimidos'], 'e não a gaze com 5');
  assert.equal(achar(ind, 'vitamina d 2000')[0], 'DPrev Vitamina D 2.000UI 30 Comprimidos', '"2000" é o "2.000" do nome');
});
