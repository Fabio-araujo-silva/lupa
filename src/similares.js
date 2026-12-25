// Os parecidos mais baratos do produto que a pessoa tem na mão, dentro da loja.
//
// Um similar errado queima a confiança de quem está com o produto na mão, e uma lista vazia, não. Por isso a regra é ao
// contrário da busca: os dois nomes têm de dizer a MESMA coisa. Cada palavra que só um deles diz ("morango", "integral",
// "sensitive") desmente a troca, a não ser que seja a marca, a embalagem ou enfeite daquele tipo de produto ("agulhinha"
// no arroz, "almofada" no café). Só depois src/equivalentes.js confere o tipo, o tamanho e os detalhes.
// Remédio não passa por aí: só troca por outro de mesma substância, dose, forma e liberação.

import { principiosDe, remedioDe } from './busca.js';
import { associacao } from './carrinho-farmacia.js';
import { equivalentes, nomeDe, palavrasDe, singular } from './equivalentes.js';
import { capacidade } from './gramatura.js';
import { composicao, lerVariantes, outraComposicao } from './remedio.js';
import { PERTO, distanciaTamanho, tamanhoDe } from './tamanho.js';
import { setorDe } from './texto.js';

const FORA = 3;                 // das outras lojas, só os melhores: a pessoa está nesta
const VALE = 0.03;              // por menos que isto ninguém devolve o produto à prateleira
const BARATO_DEMAIS = 2 / 3;    // a um terço do preço costuma ser outra coisa, ou o tamanho lido errado
const GENERICO = 0.95;          // mas o genérico custa mesmo um décimo da marca, e ali a substância e a dose já conferem
const TRES_VEZES = Math.log(3.01);

/** Leite de bebê se troca com o pediatra, e nunca por preço. */
const FORMULA = new RegExp('\\b(?:formulas? infanti(?:l|s)|compostos? lacteos?|primeira infancia|aptamil|aptanutri|nestogeno|nestonutri|nan|nanlac|neslac|milnutri|'
  + 'enfamil|enfagrow|similac|neocate|pregomin|alfare|alfamino|profutura|ninho fases)\\b');

