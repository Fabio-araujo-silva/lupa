// Código de barras: a forma única de guardar, a conta do último dígito e o que não é código de produto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comoEscrevem, comoImpresso, daPropriaLoja, digitoCerto, limparCodigo, unidadeECaixas } from '../src/codigo.js';

test('com zeros na frente ou sem eles, é o mesmo código', () => {
  for (const c of ['70330728509', '070330728509', '0070330728509', ' 0070330728509 ', 70330728509]) assert.equal(limparCodigo(c), '70330728509');
  assert.equal(limparCodigo('7891000100103'), '7891000100103');
});

test('o que não é código de barras não vira um', () => {
  for (const c of [null, undefined, '', 'SEM GTIN', '0000000000000', '00000123', '789100010010X', '789100010010312']) assert.equal(limparCodigo(c), null);
});

test('na tela, o código sai como está na embalagem', () => {
  assert.equal(comoImpresso('78914940'), '78914940', 'EAN-8');
  assert.equal(comoImpresso('70330728509'), '070330728509', 'o americano, de 12 dígitos, começa com zero');
  assert.equal(comoImpresso('7891000100103'), '7891000100103');
  assert.equal(comoImpresso('17896036000806'), '17896036000806', 'o da caixa');
});

test('o último dígito confere os outros, em qualquer tamanho', () => {
  for (const c of ['7891000100103', '78914940', '70330728509', '070330728509', '17896036000806']) assert.ok(digitoCerto(c), c);
  assert.ok(!digitoCerto('7891000100104'), 'último dígito errado');
  assert.ok(!digitoCerto('7891000100130'), 'dois dígitos trocados de lugar');
});

test('etiqueta da balança é da loja, não do produto', () => {
  assert.ok(daPropriaLoja('2001234005997'));
  assert.ok(!daPropriaLoja('7891000100103'));
  assert.ok(!daPropriaLoja('27891112290970'), 'com 14 dígitos é uma caixa, que pode começar com 2');
});

test('da unidade chega-se à caixa, e da caixa à unidade', () => {
  const codigos = unidadeECaixas('7896036000809');
  assert.equal(codigos.length, 9);
  assert.equal(codigos[0], '7896036000809', 'o da unidade vem primeiro');
  assert.ok(codigos.includes('17896036000806'), 'o extrato de tomate que o Tenda cadastrou pela caixa');
  assert.ok(codigos.every(digitoCerto));
  assert.deepEqual(unidadeECaixas('17896036000806'), codigos);
  assert.equal(unidadeECaixas('070330728509')[0], '70330728509', 'na forma em que se guarda');
});

test('a loja só acha pelo jeito dela de escrever: pergunta-se por todos', () => {
  assert.deepEqual(comoEscrevem('7891000100103'), ['7891000100103']);
  assert.deepEqual(comoEscrevem('70330728509'), ['70330728509', '070330728509', '0070330728509']);
});
