// Drogaria São Paulo (VTEX). Cada loja é um "vendedor" com estoque próprio, e a busca aceita a loja pelo
// regionId, como no Savegnago. É também marketplace: só entra o que a própria drogaria vende (vendedor "1").
//
// O site tem 1.600 departamentos soltos, de travesseiro a material de dentista. Aqui ficam os que são de
// farmácia, já agrupados nos setores da Lupa.

import { NOME_SETOR, normalizar } from '../texto.js';
import { executarCatalogo, mapearProduto, paginarBusca, regiaoDoVendedor } from './vtex.js';
import { porQuantidade } from './promocao.js';

export const info = { slug: 'drogariasp', nome: 'Drogaria São Paulo', base: 'https://www.drogariasaopaulo.com.br' };

