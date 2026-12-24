// O pedido do carrinho lido sem IA (desligada, sem login ou no limite): cada linha ou vírgula vira um item.

import { rotuloGramatura } from './gramatura.js';
import { lerRemedio, nomeSemMedidas, separarTamanho } from './remedio.js';
import { normalizar } from './texto.js';

// a vírgula de "12,5mg" e de "1,5kg" não separa itens
const SEPARA = /[\n;]+|(?<!\d),|,(?!\d)|\s+e\s+/;
const QUANTIDADE = /^(\d{1,2})(?![\d.,])\s*(?:x\s*)?(.+)$/i;
const VASILHA = /^(?:caixas?|cxs?|frascos?|vidros?|pacotes?|cartelas?|tubos?|potes?|latas?)\s+(?:de\s+)?/i;

