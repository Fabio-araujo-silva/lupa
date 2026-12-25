import test from 'node:test';
import assert from 'node:assert/strict';
import { criarLeitura, digitoCerto, lerCodigo, paraCinza } from '../web/js/leitor.js';

// ---------- um desenhista de códigos de barras, para não depender de fotos ----------

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const R = L.map((t) => [...t].map((b) => 1 - b).join(''));
const G = R.map((t) => [...t].reverse().join(''));
const PARIDADES = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** As barras (1 = escuro) de um EAN-13, um UPC-A (12 dígitos) ou um EAN-8. */
function barras(codigo) {
  if (codigo.length === 12) return barras(`0${codigo}`);
  const lado = codigo.length === 8 ? 4 : 6, digitos = [...codigo].map(Number);
  const letras = lado === 4 ? 'LLLL' : PARIDADES[digitos.shift()];
  const esquerda = digitos.slice(0, lado).map((d, i) => (letras[i] === 'L' ? L : G)[d]);
  return `101${esquerda.join('')}01010${digitos.slice(lado).map((d) => R[d]).join('')}101`;
}

/** "2112" -> "110100": larguras de barra e espaço, alternadas, a partir da barra. */
const deLarguras = (larguras) => [...larguras].map((n, i) => String((i + 1) % 2).repeat(Number(n))).join('');

