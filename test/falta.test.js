// Produto em falta: o Savegnago põe outro preço no lugar do verdadeiro, e ele não pode virar oferta, alta nem etiqueta.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { criarConsultas } from '../src/consulta.js';
import { criarIndice, interpretarSimples, resolver } from '../src/busca.js';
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
