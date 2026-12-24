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

// a resposta é uma lista em ordem de preço
const BARATO = /\b(?:mais (?:barat[oa]s?|em conta|economic[oa]s?)|barat(?:o|a|os|as|inh[oa]s?|issim[oa]s?)|(?:menor|melhor)(?:es)? (?:precos?|valor(?:es)?)|custo beneficio|que (?:mais )?vale[m]? (?:mais )?a pena|gastando (?:pouco|menos)|que custam? (?:menos|pouco))\b/g;
const POR = /\b(?:por|pelo|a cada) (?:cada )?(?:1 ?|100 ?|1000 ?|mil )?(?:kgs?|kilos?|quilos?|gramas?|g|litros?|l|unidades?|real|reais)\b/g;
// "por grama de proteína", "pela proteína": o que se quer medir está dito com todas as letras
const MEDIDO = '(?:(?:preco |valor |custo )?(?:por|pelo|a cada) (?:cada )?(?:1 ?|100 ?|1000 ?|mil )?(?:kgs?|kilos?|quilos?|gramas?|g) d[ea]|pel[oa]|por) ';
const PROMOCAO = /\b(?:(?:em|na|com|de|maior(?:es)?|melhor(?:es)?) )?(?:promoc(?:ao|oes)|ofertas?|descontos?)\b/g;
// com o nutriente no texto, basta uma destas para saber que se quer comparar
const COMPARA = /\b(?:quanto custam?|precos?|valor(?:es)?|ranking|top|melhor(?:es)?|rende[mr]?|compensam?|compar\w+|economi\w+)\b/;

const LUGAR = /\b(?:d[aeo]s?|n[ao]s?|em|pel[ao]s?|aqui(?: em| n[ao])?) (?:tod[ao]s? )?(?:[ao]s? )?(?:cidade|regiao|sao carlos|mercados?|supermercados?|farmacias?|lojas?)\b/g;
const LOJA = {
  savegnago: 'savegnagos?', atacadao: 'atacadao', tenda: 'tenda', americanas: '(?:lojas )?americanas',
  drogariasp: 'drogaria (?:sao paulo|sp)|drogasp', rosario: '(?:farmacia )?rosario', nissei: '(?:farmacia )?nissei',
};

// "alimentos ricos em proteína", "com mais proteína": quer as fontes, e não um produto com esse nome
const RICO = '(?:ric[oa]s? em|(?:melhor(?:es)? )?fontes? de|com (?:mais|muit[oa]|bastante)|(?:com )?alto teor de|muit[oa]|bastante|mais) ';
// "sem fibra", "baixo carboidrato": aí o nutriente não é o critério
const SEM = '(?:sem|zero|baix[oa]s?(?: em| teor de)?|pouc[oa]s?|menos|low|reduzid[oa]s?(?: em)?|livre de) ';

