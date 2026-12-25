import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairGramatura, precoUnitario } from '../src/gramatura.js';
import { PERTO, distanciaTamanho, lerTamanho, outraConta, tamanhoDe } from '../src/tamanho.js';
import { normalizar } from '../src/texto.js';

const l = (preco, unit, un) => ({ n: '', preco, unit, un });
const produto = (nome, preco) => { const u = precoUnitario(preco, extrairGramatura(nome)); return { n: normalizar(nome), preco, unit: u?.valor ?? null, un: u?.un ?? null }; };
const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} x ${b}`);

test('o tamanho escrito, de qualquer jeito', () => {
  assert.deepEqual(lerTamanho('dúzia'), { v: 12, u: 'un' });
  assert.deepEqual(lerTamanho('meia dúzia'), { v: 6, u: 'un' });
  assert.deepEqual(lerTamanho('2 dúzias'), { v: 24, u: 'un' });
  assert.deepEqual(lerTamanho('1,5 litros'), { v: 1.5, u: 'L' });
  assert.deepEqual(lerTamanho('350ml'), { v: 0.35, u: 'L' });
  assert.deepEqual(lerTamanho('8 rolos'), { v: 8, u: 'un' });
  assert.equal(lerTamanho('0 kg'), null);
  assert.equal(lerTamanho(null), null);
});

test('o tamanho do produto sai do preço por quilo, que o índice já tem', () => {
  const t = tamanhoDe(l(25, 5, 'kg'));
  assert.equal(t.u, 'kg');
  perto(t.v, 5);
  assert.equal(tamanhoDe(l(25, null, null)), null);
  assert.equal(tamanhoDe(l(25, 0, 'kg')), null);
});

test('900 g serve para quem quer 1 kg; meio quilo não; litro e quilo não se comparam', () => {
  const alvo = { v: 1, u: 'kg' };
  assert.equal(distanciaTamanho(l(10, 10, 'kg'), alvo), 0);
  assert.ok(distanciaTamanho(l(9, 10, 'kg'), alvo) <= PERTO);
  assert.ok(distanciaTamanho(l(5, 10, 'kg'), alvo) > PERTO);
  assert.equal(distanciaTamanho(l(10, 10, 'L'), alvo), null);
  assert.equal(distanciaTamanho(l(10, 10, 'kg'), null), null);
});

test('o tamanho do saco de lixo e do copo é quanto cabe neles', () => {
  assert.deepEqual(tamanhoDe(produto('Saco para Lixo Embalixo 50L 50un', 7.98)), { v: 50, u: 'L' });
  assert.deepEqual(tamanhoDe(produto('Copo Nadir Bristol Rocks 410ml un', 6.99)), { v: 0.41, u: 'L' });
});

test('do mesmo tamanho, mas com outra quantidade dentro: é outra compra', () => {
  const outra = (a, b) => outraConta(produto(...a), produto(...b));
  assert.equal(outra(['Goma de Mascar Mentos Pure Fresh 8,5g 15 Unidades', 29.9], ['Goma de Mascar Mentos Pure Fresh 8,5g', 2.49]), true);
  assert.equal(outra(['Saco de Lixo Embalixo 50L 100 un', 19.98], ['Saco Lixo Preto 50L com 30', 9.98]), true);
  assert.equal(outra(['Saco de Lixo Embalixo 50L 50 un', 7.98], ['Saco Lixo Preto 50L com 50', 9.98]), false);
  // o peso já é o de todos, ou o número não é de quantos vêm: o preço parecido desmente
  assert.equal(outra(['Biscoito Pit Stop 137g 6 Unidades', 5.49], ['Biscoito Pit Stop 137g', 5.29]), false);
  assert.equal(outra(['Pão Integral com 5 cereais Wickbold 500g', 13.9], ['Pão Integral Wickbold 500g', 8.9]), false);
  assert.equal(outraConta({ ...produto('Goma Mentos 8,5g 15 Unidades', 29.9), p: 7 }, { ...produto('Goma Mentos 8,5g', 2.49), p: 7 }), false, 'o mesmo código de barras é o mesmo produto');
});
