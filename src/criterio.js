// O critério que a pessoa digita junto com a busca: "proteína por kg mais barata da cidade", "arroz mais barato",
// "cerveja em promoção". É regra, e não IA: vale para quem não entrou na conta e não gasta nada. O que ela não
// reconhece segue para a IA, que devolve os mesmos campos (`ordenar` e `nutriente`, em src/ia.js).

import { ehComida } from './alimentos.js';
import { doTipo } from './mercados/index.js';
import { normalizar } from './texto.js';

// ---------- as palavras do pedido ----------

const NUTRIENTE = [
  ['proteina', /\b(?:prot(?:e|ei|i)nas?|proteic[oa]s?|protein)\b/g],
  ['fibra', /\bfibras?\b/g],
  ['carboidrato', /\b(?:carboidratos?|carbos?)\b/g],
  ['kcal', /\b(?:calorias?|kcals?|caloric[oa]s?)\b/g],
];

