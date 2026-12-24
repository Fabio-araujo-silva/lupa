// A lista de um critério de nutriente: cada produto com o preço do quilo de PROTEÍNA (ou de fibra, de carboidrato…),
// do mais barato ao mais caro. Aqui não há busca por nome nem IA: quem diz o que é comida é a tabela
// (src/alimentos.js), e só entra o que está à venda hoje.

import { ehComida } from './alimentos.js';
import { corrigir, temMarca } from './busca.js';
import { palavrasDaComida } from './criterio.js';
import { MERCADOS } from './mercados/index.js';
import { ehFonte, NUTRIENTES, precoDoNutriente } from './nutrientes.js';
import { contemFrase, contemPrefixo, normalizar } from './texto.js';

const MAX_POR_GRUPO = 96;
const POUCAS = 4; // com menos comidas diferentes que isto ("whey", "feijão"), a lista é uma só

