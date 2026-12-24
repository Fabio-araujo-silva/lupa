// As farmácias: como cada site vira registro da Lupa (com recortes do que eles devolvem de verdade).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { porQuantidade } from '../src/mercados/promocao.js';
import { executarVitrine, perguntar, planejarVitrine } from '../src/mercados/vitrine.js';
import * as drogariasp from '../src/mercados/drogariasp.js';
import * as rosario from '../src/mercados/rosario.js';
import * as nissei from '../src/mercados/nissei.js';
import { doTipo, lerTipo, tipoDe } from '../src/mercados/index.js';

const perto = (a, b) => assert.ok(Math.abs(a - b) < 0.006, `${a} x ${b}`);

test('tipos: cada rede é mercado ou farmácia; o que vier errado de fora vira mercado', () => {
  assert.equal(tipoDe('savegnago'), 'mercado');
  assert.equal(tipoDe('drogariasp'), 'farmacia');
  assert.equal(tipoDe('desconhecida'), 'mercado');
  assert.ok(doTipo('mercado').includes('americanas') && !doTipo('mercado').includes('drogariasp'));
  assert.ok(doTipo('farmacia').includes('drogariasp') && !doTipo('farmacia').includes('savegnago'));
  assert.equal(lerTipo('farmacia'), 'farmacia');
  assert.equal(lerTipo('__proto__'), 'mercado');
});
