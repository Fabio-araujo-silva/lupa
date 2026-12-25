// O tamanho de uma embalagem, sempre no mesmo formato: { v: 1, u: 'kg' }. O que a pessoa pediu sai do texto; o de um
// produto do índice, do preço dividido pelo preço por quilo (o índice não guarda a gramatura).

import { normalizar } from './texto.js';

/** Até ~40% de diferença ainda é "o tamanho pedido": 900 g serve para quem quer 1 kg. */
export const PERTO = 0.35;

