// Lupa: as compras montadas pelo agente ficam só neste navegador (nada vai para o servidor).
// "Repetir compra" parte da última: os itens (como a IA os entendeu) e o que foi levado, com o preço da época.

import { guarda } from './util.js';

const CHAVE = 'lupa.compras';
const MAXIMO = 12; // de mercado e de farmácia, cada um com as suas

const tipoDa = (c) => c.tipo || 'mercado'; // as compras de antes das farmácias não dizem

/**
 * As compras guardadas, a mais recente primeiro; com `tipo`, só as daquele modo da tela.
 * [{ id, tipo, quando, pedido, modo, mercado, itens, linhas: [{ id, titulo, emoji, qtd, fonte, item, nome, preco, mercado }], total }]
 */
export function compras(tipo = null) {
  try {
    const v = JSON.parse(guarda.ler(CHAVE) || '[]');
    return Array.isArray(v) ? v.filter((c) => c && Array.isArray(c.linhas) && Array.isArray(c.itens) && (!tipo || tipoDa(c) === tipo)) : [];
  } catch {
    return [];
  }
}

/** Guarda (ou atualiza, pelo id) uma compra; a mais recente fica primeiro. */
export function guardarCompra(compra) {
  const quantas = {};
  const cabe = (c) => (quantas[tipoDa(c)] = (quantas[tipoDa(c)] || 0) + 1) <= MAXIMO;
  guarda.gravar(CHAVE, JSON.stringify([compra, ...compras().filter((c) => c.id !== compra.id)].filter(cabe)));
}

export function esquecerCompra(id) {
  guarda.gravar(CHAVE, JSON.stringify(compras().filter((c) => c.id !== id)));
}
