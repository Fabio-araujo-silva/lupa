// Para quem está na loja com o produto na mão: do código de barras ao produto em cada loja.

import { config } from './config.js';
import { comoImpresso, daPropriaLoja, digitoCerto, limparCodigo } from './codigo.js';
import { MERCADOS, TIPOS, tipoDe } from './mercados/index.js';
import { fontesAtivas, pracaAtual } from './pracas.js';
import { normalizar } from './texto.js';
import { hojeSP } from './tempo.js';

const PRESSA = 6_000; // quanto a pessoa espera pelos sites (ms)
// Loja que só mostra o código na página do produto (a Nissei): abre a dos que têm o nome mais parecido com o das outras.
// Medido em 25/12/2026 com 264 pares conhecidos: a primeira é a certa em 71% das vezes, e uma das cinco primeiras em 97%.
const PAGINAS = 5;
const PAGINAS_POR_DIA = 300; // o site recusa quem pede demais

const palavras = (nome) => new Set(nome.split(/[^a-z0-9,.]+/).filter(Boolean));

/** Os produtos de uma loja, do nome mais parecido ao menos. A palavra rara ("selene") vale mais que a comum ("comprimidos"). */
export function porNome(linhas, nome) {
  const nomes = linhas.map((l) => palavras(l.n)), vezes = new Map();
  for (const ws of nomes) for (const w of ws) vezes.set(w, (vezes.get(w) ?? 0) + 1);
  const peso = (w) => Math.log((linhas.length + 1) / vezes.get(w)) ** 2;
  const dito = palavras(normalizar(nome));
  const notas = nomes.map((ws) => {
    let comum = 0, tudo = 0;
    for (const w of ws) { const p = peso(w); tudo += p; if (dito.has(w)) comum += p; }
    return tudo ? comum / Math.sqrt(tudo) : 0;
  });
  return linhas.map((l, i) => i).filter((i) => notas[i] > 0).sort((a, b) => notas[b] - notas[a] || a - b).map((i) => linhas[i]);
}
