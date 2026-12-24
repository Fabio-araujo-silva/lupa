// O carrinho da farmácia: o que ele nunca troca por conta própria.
//
// No mercado, "arroz" é qualquer arroz. Na farmácia, 500 mg e 1 g são compras diferentes, e a mais barata não pode
// ganhar por ser a dose errada. Então, antes de olhar preço, cada item ganha uma referência: substância, dose,
// forma, liberação e tamanho da caixa. Ela sai, nesta ordem:
//   1. do produto que a pessoa escolheu (na ficha ou na compra passada);
//   2. do que ela pediu ("Losartana 50mg", "Dipirona gotas");
//   3. da apresentação mais comum na cidade, e aí a tela pede para conferir.
// Só entra no item o que bate com a referência. Se uma farmácia não tem, o item fica sem produto lá, nunca com outro.

import { casarGrupo, principiosDe, remedioDe, temMarca } from './busca.js';
import { faixaComum } from './gramatura.js';
import { comoTermo, nomeCurto } from './principios.js';
import { lerRemedio, lerVariantes, separarDose, variantesBatem } from './remedio.js';
import { normalizar, setorDe, soComoIngrediente } from './texto.js';

