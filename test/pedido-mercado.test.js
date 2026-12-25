// O pedido escrito do jeito que as pessoas escrevem, sem IA, até a escolha do carrinho. Os nomes e os preços são os dos
// mercados em 24/12/2026. Quem entra sem conta usa isto: aqui não há quem confira depois.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarIndice } from '../src/busca.js';
import { emPartes, limparItens, montarCarrinho, preparar } from '../src/carrinho.js';
import { extrairGramatura, precoUnitario } from '../src/gramatura.js';
import { pedidoSimples } from '../src/pedido-simples.js';
import { normalizar } from '../src/texto.js';

const FONTE = { savegnago: 1, atacadao: 2, tenda: 3, americanas: 4 };
const LOJAS = Object.keys(FONTE);
let item = 0;
const nomes = new Map(); // o índice do mercado não guarda o nome como está na loja
const p = (mercado, categoria, nome, preco, marca = null) => {
  const u = precoUnitario(preco, extrairGramatura(nome));
  nomes.set(item + 1, nome);
  return {
    fonte: FONTE[mercado], item: ++item, mercado, nome, marca, categoria, n: normalizar(nome), m: normalizar(marca || ''),
    c: categoria.split(' > ').map(normalizar).join(' > '), preco, unit: u?.valor ?? null, un: u?.un ?? null, ordem: 0, oferta: 0, disp: 1, p: item,
  };
};
const indice = (linhas) => criarIndice({ prepare: () => ({ all: async () => linhas }) }, 'sao-carlos', 'mercado');

/** Como o pedido é lido: "2x leite [1 L]". */
const lido = (texto) => pedidoSimples(texto).itens.map((i) => `${i.quantidade}x ${i.titulo}${i.tamanho ? ` [${i.tamanho}]` : ''}`);
const confere = (casos) => { for (const [texto, esperado] of Object.entries(casos)) assert.deepEqual(lido(texto), [esperado].flat(), texto); };
/** O que o carrinho escolhe para cada item. */
function pedir(ind, texto, opcoes = {}) {
  const itens = preparar(ind, limparItens(emPartes(ind, pedidoSimples(texto).itens)));
  const r = montarCarrinho(ind, itens, { modo: 'qualquer', mercados: LOJAS, ...opcoes });
  return r.linhas.map((l) => nomes.get(l.escolha?.item) ?? null);
}

test('a quantidade: na frente, no fim, por extenso, com a vasilha ou copiada das notas', () => {
  confere({
    '2 leites': '2x leites', 'dois leites': '2x leites', '2x leite': '2x leite', 'leite x2': '2x leite', 'café (2 pacotes)': '2x café', '2 caixas de leite': '2x leite',
    'uma lata de milho': '1x milho', '3 pacotes de macarrão': '3x macarrão', '1. arroz': '1x arroz', '2) feijão': '1x feijão',
  });
});

test('a medida: "1kg de arroz" é um pacote de 1 kg, e "meio quilo", o de 500 g', () => {
  confere({
    '1kg de arroz': '1x arroz [1 kg]', '5 kg de arroz': '1x arroz [5 kg]', 'meio quilo de carne moída': '1x carne moída [0,5 kg]', '500g de queijo': '1x queijo [500 g]',
    '2 litros de leite': '1x leite [2 L]', '2 arroz 5kg': '2x arroz 5kg [5kg]',
  });
});

test('ovos: "30 ovos" é uma cartela de 30, e "2 dúzias", duas de 12', () => {
  confere({
    '30 ovos': '1x ovos [30 un]', '2 dúzias de ovos': '2x ovos [12 un]', 'meia dúzia de ovos': '1x ovos [6 un]', 'uma dúzia de ovos': '1x ovos [12 un]',
    'cartela de 30 ovos': '1x ovos [30 un]', 'uma dúzia de bananas': '12x bananas', '2 ovos': '2x ovos',
  });
});

test('o número que é da marca não é quantidade, e a vasilha que é o produto fica', () => {
  confere({ '3 corações': '1x 3 corações', 'café 3 corações': '1x café 3 corações', 'saco de lixo': '1x saco de lixo', 'caixa de som': '1x caixa de som', 'caixa de bombom': '1x caixa de bombom' });
});

test('o que se diz em volta do pedido não vira item', () => {
  confere({ 'quero arroz, feijão e um café, por favor': ['1x arroz', '1x feijão', '1x café'], 'veja multiuso, detergente': ['1x veja multiuso', '1x detergente'] });
});

