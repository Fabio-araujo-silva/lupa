// O pedido do carrinho lido sem IA (desligada, sem login ou no limite): cada linha ou vírgula vira um item.

import { rotuloGramatura } from './gramatura.js';
import { lerRemedio, nomeSemMedidas, separarTamanho } from './remedio.js';
import { normalizar } from './texto.js';

