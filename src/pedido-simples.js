// O pedido do carrinho lido sem IA (desligada, sem login ou no limite): cada linha ou vírgula vira um item.

import { rotuloGramatura } from './gramatura.js';
import { lerRemedio, nomeSemMedidas, separarTamanho } from './remedio.js';
import { normalizar } from './texto.js';

// a vírgula de "12,5mg" e de "1,5kg" não separa itens
const SEPARA = /[\n;]+|(?<!\d),|,(?!\d)|\s+e\s+/;
const QUANTIDADE = /^(\d{1,2})(?![\d.,])\s*(?:x\s*)?(.+)$/i;
const VASILHA = /^(?:caixas?|cxs?|frascos?|vidros?|pacotes?|cartelas?|tubos?|potes?|latas?)\s+(?:de\s+)?/i;

const itemDe = (nome, quantidade, tamanho = null) => ({ titulo: nome, emoji: '🛒', quantidade, tamanho, marca: null, termos: [nome], evitar: [], parecidos: [] });

function doMercado(partes) {
  return partes.map((p) => {
    const m = p.match(QUANTIDADE);
    return itemDe((m ? m[2] : p).slice(0, 60), m ? Number(m[1]) : 1);
  });
}

