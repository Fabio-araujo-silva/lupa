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
