// O pedido escrito do jeito que as pessoas escrevem, sem IA, até a escolha do carrinho. Os nomes e os preços são os dos
// mercados em 24/12/2026. Quem entra sem conta usa isto: aqui não há quem confira depois.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarIndice } from '../src/busca.js';
import { emPartes, limparItens, montarCarrinho, preparar } from '../src/carrinho.js';
import { extrairGramatura, precoUnitario } from '../src/gramatura.js';
import { pedidoSimples } from '../src/pedido-simples.js';
import { normalizar } from '../src/texto.js';

