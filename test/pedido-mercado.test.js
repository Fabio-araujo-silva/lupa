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
/** As linhas do carrinho que o pedido vira. */
function montar(ind, texto, opcoes = {}) {
  const itens = preparar(ind, limparItens(emPartes(ind, pedidoSimples(texto).itens)));
  return montarCarrinho(ind, itens, { modo: 'qualquer', mercados: LOJAS, ...opcoes }).linhas;
}
/** O que o carrinho escolhe para cada item. */
const pedir = (ind, texto, opcoes) => montar(ind, texto, opcoes).map((l) => nomes.get(l.escolha?.item) ?? null);
/** O que ele oferece no lugar do primeiro item, na ordem. */
const trocas = (ind, texto, opcoes) => montar(ind, texto, opcoes)[0].alternativas.map((a) => nomes.get(a.item));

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

const MERC = 'Mercearia > Diversos', FEIRA = 'Hortifruti > Frutas', BEB = 'Bebidas > Diversos';
const OVOS = [
  p('savegnago', 'Hortifruti > Ovos', 'Ovo Branco Galinha Pintadinha Mantiqueira Com 12', 7.95), p('savegnago', 'Hortifruti > Ovos', 'Ovo Vermelho Mantiqueira Com 30 Gde Pvc', 19.9),
  p('savegnago', 'Hortifruti > Ovos', 'Ovo Vermelho Coag Grande Com 12', 8.69), p('atacadao', 'Mercearia > Massas', 'Macarrão com Ovos Espaguete 8 Dona Benta 500g', 3.39),
  p('atacadao', 'Mercearia > Massas', 'Macarrão Parafuso com Ovos Flor de Lis 500g', 2.29), p('tenda', 'Hortifruti > Ovos', 'Ovo de Codorna com 30', 5.9),
];

test('a fruta é a fruta, e não o que tem o gosto dela', async () => {
  const ind = await indice([
    p('savegnago', FEIRA, 'Limão Taiti 1kg', 3.35), p('tenda', FEIRA, 'Limão Tahiti Saco 500g', 3.99), p('tenda', FEIRA, 'Abacaxi Fresco Unidade', 9.99),
    p('tenda', BEB, 'Refresco em Pó Sabor Limão Frisco 18g', 0.65, 'Frisco'), p('tenda', BEB, 'Refresco em Pó Sabor Abacaxi Frisco 18g', 0.65, 'Frisco'),
    p('atacadao', BEB, 'Bebida 51 Ice Limão 275ml', 4.99, '51'), p('atacadao', 'Mercearia > Doces', 'Abacaxi em Calda Tozzi 400g', 6.9, 'Tozzi'),
    p('atacadao', 'Limpeza > Cozinha', 'Detergente Ypê Limão 500ml', 1.99, 'Ypê'),
  ]);
  assert.deepEqual(pedir(ind, 'limão, abacaxi'), ['Limão Taiti 1kg', 'Abacaxi Fresco Unidade']);
  assert.deepEqual(pedir(ind, 'limão, abacaxi', { modo: 'mercado', mercado: 'atacadao' }), [null, 'Abacaxi em Calda Tozzi 400g'], 'sem limão, "não achei": o detergente e a bebida não servem');
});

test('o mercado que não tem ovo não ganha com o macarrão com ovos, nem com a codorna', async () => {
  const ind = await indice(OVOS);
  assert.deepEqual(pedir(ind, 'ovos'), ['Ovo Branco Galinha Pintadinha Mantiqueira Com 12']);
  assert.deepEqual(pedir(ind, '30 ovos'), ['Ovo Vermelho Mantiqueira Com 30 Gde Pvc']);
  assert.deepEqual(pedir(ind, 'ovos', { modo: 'um' }), ['Ovo Branco Galinha Pintadinha Mantiqueira Com 12'], 'tudo num lugar só: naquele que tem ovo');
});

test('um mercado escreve "Ovo Branco", e o outro, "Ovos Grandes": disputam o mesmo preço', async () => {
  const ind = await indice([
    p('savegnago', 'Hortifruti > Ovos', 'Ovo Branco Mantiqueira Com 30 Médio PVC', 15.55), p('savegnago', 'Hortifruti > Ovos', 'Ovo Branco Mantiqueira Extra Com 10 Unidades', 8.95),
    p('tenda', 'Hortifruti > Ovos', 'Ovos Grandes Branco 30 Unidades', 17.99), p('tenda', 'Hortifruti > Ovos', 'Ovos Grandes Branco 12 Unidades', 8.49),
    p('atacadao', 'Higiene > Bebês', 'Fralda Descartável Capricho Evolution G 30 un', 16.5), p('atacadao', 'Higiene > Bebês', 'Fralda Descartável Bulnez M 34 un', 19.9),
    p('americanas', 'Higiene > Bebês', 'Fraldas Huggies Rápida Absorção Mega M com 42 unidades', 53.99),
  ]);
  assert.deepEqual(pedir(ind, '30 ovos, uma dúzia de ovos, fraldas'), ['Ovo Branco Mantiqueira Com 30 Médio PVC', 'Ovos Grandes Branco 12 Unidades', 'Fralda Descartável Capricho Evolution G 30 un']);
  assert.deepEqual(pedir(ind, 'ovo, fralda'), ['Ovos Grandes Branco 12 Unidades', 'Fralda Descartável Capricho Evolution G 30 un'], 'no singular dá no mesmo');
});

test('para trocar, primeiro o que tem o tamanho pedido; a amostra e a embalagem menor vêm depois', async () => {
  const C = 'Mercearia > Cafés', ind = await indice([
    p('savegnago', 'Hortifruti > Ovos', 'Ovo Branco Mantiqueira Com 30 Médio PVC', 15.55), p('savegnago', 'Hortifruti > Ovos', 'Ovo Branco Mantiqueira Extra Com 10 Unidades', 7.95),
    p('tenda', 'Hortifruti > Ovos', 'Ovos Grandes Branco 30 Unidades', 17.99), p('tenda', 'Hortifruti > Ovos', 'Ovos Grandes Branco 12 Unidades', 8.49),
    p('savegnago', C, 'Café 3 Corações Portinari 40g', 4.99), p('tenda', C, 'Café Torrado e Moído Extra Forte Jaraguá 250g', 10.89),
    p('tenda', C, 'Café a Vácuo Tradicional 3 Corações 250g', 11.49), p('savegnago', C, 'Café Caboclo Tradicional a Vácuo 250g', 12.95), p('atacadao', C, 'Café Pilão Tradicional 500g', 27.9),
  ]);
  assert.deepEqual(trocas(ind, '30 ovos'), ['Ovos Grandes Branco 30 Unidades', 'Ovo Branco Mantiqueira Extra Com 10 Unidades', 'Ovos Grandes Branco 12 Unidades']);
  assert.deepEqual(trocas(ind, 'café'), ['Café a Vácuo Tradicional 3 Corações 250g', 'Café Caboclo Tradicional a Vácuo 250g', 'Café Pilão Tradicional 500g', 'Café 3 Corações Portinari 40g']);
});

test('sem dizer mais nada, é o comum: café de coar, sal refinado, ração seca, achocolatado em pó', async () => {
  const PET = 'Pet Shop > Rações';
  const ind = await indice([
    p('tenda', MERC, 'Café Torrado e Moído Extra Forte Jaraguá 250g', 11.59, 'Jaraguá'), p('savegnago', MERC, 'Café Tradicional Canecão 500g', 23.99, 'Canecão'),
    p('tenda', MERC, 'Café Solúvel em Pó Pilão Sachê 40g', 4.99, 'Pilão'), p('atacadao', MERC, 'Café em Cápsula Pilão Brasil 10x5,2g', 9.9, 'Pilão'),
    p('tenda', MERC, 'Sal Grosso Select 1Kg', 2.69, 'Select'), p('savegnago', MERC, 'Sal Refinado Cisne 1kg', 5.75, 'Cisne'),
    p('savegnago', PET, 'Ração Úmida Gatos Adultos Friskies Frango 85g', 3.69, 'Friskies'), p('tenda', PET, 'Ração para Gatos Adultos Sabor Mix de Carnes Whiskas 2,7kg', 45.99, 'Whiskas'),
    p('tenda', BEB, 'Achocolatado Italakinho Italac 200ml', 1.49, 'Italac'), p('tenda', MERC, 'Achocolatado em Pó Nescau 350g', 12.39, 'Nescau'),
  ]);
  assert.deepEqual(pedir(ind, 'café, sal, ração para gato, achocolatado'), [
    'Café Torrado e Moído Extra Forte Jaraguá 250g', 'Sal Refinado Cisne 1kg', 'Ração para Gatos Adultos Sabor Mix de Carnes Whiskas 2,7kg', 'Achocolatado em Pó Nescau 350g',
  ]);
  assert.deepEqual(pedir(ind, 'café solúvel, sal grosso'), ['Café Solúvel em Pó Pilão Sachê 40g', 'Sal Grosso Select 1Kg'], 'dito, vale o que foi dito');
});

test('feijão é o de cozinhar, farinha é a de trigo e arroz é o branco, a não ser que se diga outro', async () => {
  const ind = await indice([
    p('atacadao', MERC, 'Feijão Carioca Bonare 280g', 3.45, 'Bonare'), p('savegnago', MERC, 'Feijão Fradinho Broto Legal 500g', 3.85, 'Broto Legal'), p('savegnago', MERC, 'Feijão Preto Vasconcelos 1kg', 5.99, 'Vasconcelos'),
    p('tenda', MERC, 'Feijão Fradinho Temperado e Cozido Camil 380g', 7.49, 'Camil'), p('tenda', MERC, 'Farinha de Milho Flocada Maratá 500g', 2.49, 'Maratá'), p('atacadao', MERC, 'Farinha de Trigo Três Coroas Tipo 1 1kg', 2.99, 'Três Coroas'),
    p('tenda', MERC, 'Arroz Integral Urbano 1Kg', 3.99, 'Urbano'), p('tenda', MERC, 'Arroz Tipo 1 Select 1Kg', 4.09, 'Select'),
  ]);
  assert.deepEqual(pedir(ind, 'feijão, farinha, arroz'), ['Feijão Preto Vasconcelos 1kg', 'Farinha de Trigo Três Coroas Tipo 1 1kg', 'Arroz Tipo 1 Select 1Kg']);
  assert.deepEqual(pedir(ind, 'feijão fradinho, farinha de milho, arroz integral, feijão cozido'),
    ['Feijão Fradinho Broto Legal 500g', 'Farinha de Milho Flocada Maratá 500g', 'Arroz Integral Urbano 1Kg', 'Feijão Fradinho Temperado e Cozido Camil 380g']);
});

test('só a marca: o produto dela, e não o que leva o nome', async () => {
  const R = 'Bebidas > Refrigerantes', C = 'Bebidas > Cervejas';
  const ind = await indice([
    p('savegnago', R, 'Refrigerante Coca Cola Zero 2,5L', 10.49, 'Coca Cola'), p('savegnago', R, 'Refrigerante Coca Cola 2L', 9.49, 'Coca Cola'), p('tenda', R, 'Refrigerante Coca-Cola Lata 350ml', 3.69, 'Coca-Cola'),
    p('tenda', R, 'Refrigerante Coca-Cola 2L', 9.99, 'Coca-Cola'), p('atacadao', 'Bazar > Copos', 'Copo de Vidro Coca Cola Nadir 300ml', 2.5, 'Nadir'),
    p('atacadao', C, 'Cerveja Heineken 350ml', 4.89, 'Heineken'), p('tenda', C, 'Cerveja Heineken Lata 350ml', 5.29, 'Heineken'), p('savegnago', C, 'Cerveja Lata Sleek 350ml Heineken', 5.99, 'Heineken'),
    p('atacadao', C, 'Cerveja Crystal 350ml', 2.39, 'Crystal'),
  ]);
  const [coca, heineken] = pedir(ind, 'coca cola, heineken');
  assert.match(coca, /^Refrigerante Coca/);
  assert.equal(heineken, 'Cerveja Heineken 350ml');
});

test('a miniatura não ganha da embalagem comum, nem no mercado que só tem ela', async () => {
  const S = 'Higiene > Cabelo', ind = await indice([
    p('atacadao', S, 'Shampoo Monange Viagem 30ml', 1.99, 'Monange'), p('savegnago', S, 'Shampoo Monange Detox 325ml', 7.19, 'Monange'), p('tenda', S, 'Shampoo Palmolive Naturals 350ml', 9.9, 'Palmolive'),
    p('savegnago', S, 'Shampoo Seda Ceramidas 325ml', 9.49, 'Seda'), p('tenda', S, 'Shampoo Clear Men 400ml', 21.9, 'Clear'),
  ]);
  assert.deepEqual(pedir(ind, 'shampoo'), ['Shampoo Monange Detox 325ml']);
});

test('o tamanho pedido que ninguém vende vira várias embalagens de um', async () => {
  const L = 'Bebidas > Leites', ind = await indice([
    p('savegnago', L, 'Leite Longa Vida Nilza Desnatado 1l', 3.85), p('tenda', L, 'Leite Longa Vida Integral Jussara 1L', 5.09),
    p('tenda', MERC, 'Arroz Tipo 1 Select 1Kg', 4.09), p('atacadao', MERC, 'Arroz Rosalito Agulhinha Tipo 1 5kg', 21.49),
  ]);
  const partes = (texto) => emPartes(ind, pedidoSimples(texto).itens).map((i) => [i.quantidade, i.tamanho]);
  assert.deepEqual(partes('2 litros de leite'), [[2, '1 L']]);
  assert.deepEqual(partes('5kg de arroz'), [[1, '5 kg']], 'o pacote de 5 kg existe');
  assert.deepEqual(partes('3kg de arroz'), [[3, '1 kg']]);
  assert.deepEqual(partes('30 ovos'), [[1, '30 un']], 'unidade não se reparte');
});

test('digitado errado: a palavra é corrigida, mesmo que um cadastro tenha o mesmo erro', async () => {
  const M = 'Mercearia > Massas', ind = await indice([
    ...Array.from({ length: 45 }, (_, k) => p('tenda', M, `Macarrão ${['Espaguete', 'Parafuso', 'Penne'][k % 3]} Marca${k} 500g`, 3 + k / 10)),
    p('savegnago', M, 'Macarao Instantaneo Xyz 80g', 1.2),
    ...['Pote', 'Sachê', 'Lata'].map((x) => p('atacadao', MERC, `Achocolatado em Pó Nescau ${x} 370g`, 9.9, 'Nescau')),
    ...['Branco', 'Integral', 'Parboilizado'].map((x) => p('atacadao', MERC, `Arroz ${x} Camil 1kg`, 5.9, 'Camil')),
  ]);
  const [macarrao, nescau, arroz] = pedir(ind, 'macarao, nescal, arros');
  assert.match(macarrao, /^Macarrão/);
  assert.match(nescau, /Nescau/);
  assert.match(arroz, /^Arroz/);
});

test('cada um chama de um jeito: guaraná, shoyu, calabresa, colorau, filme plástico, tangerina, bolacha', async () => {
  const ind = await indice([
    p('atacadao', 'Bebidas > Refrigerantes', 'Refrigerante Guaraná Antarctica 2L', 8.29, 'Antarctica'), p('tenda', BEB, 'Guaraná Natural Guaraviton 500ml', 4.49),
    p('atacadao', MERC, 'Molho Shoyu Campo Belo 150ml', 2.49), p('tenda', MERC, 'Amendoim Japonês Toque de Shoyu Yoki 120g', 1.99),
    p('savegnago', 'Frios > Linguiças', 'Linguiça Calabresa Defumada Sadia 1kg', 24.9), p('savegnago', 'Congelados > Pizzas', 'Pizza Calabresa Sadia 460g', 12.9),
    p('tenda', MERC, 'Colorífico Select 90g', 2.15), p('atacadao', 'Descartáveis > Embalagens', 'Filme de PVC Bulnez 28cmx15m 1 rolo', 4.98), p('tenda', 'Bazar > Fotos', 'Filme Fotográfico Kodak', 3),
    p('savegnago', FEIRA, 'Mexerica Ponkan 1kg', 6.98), p('tenda', BEB, 'Refresco em Pó Sabor Tangerina Frisco 18g', 0.65), p('tenda', 'Mercearia > Biscoitos', 'Biscoito Recheado Trakinas 126g', 2.79),
  ]);
  assert.deepEqual(pedir(ind, 'shoyu, calabresa, colorau, filme plástico, tangerina, bolacha recheada'), [
    'Molho Shoyu Campo Belo 150ml', 'Linguiça Calabresa Defumada Sadia 1kg', 'Colorífico Select 90g', 'Filme de PVC Bulnez 28cmx15m 1 rolo', 'Mexerica Ponkan 1kg', 'Biscoito Recheado Trakinas 126g',
  ]);
});

test('"saco de lixo" é também o "Saco para Lixo" e o "Saco Lixo", e o barato dos três', async () => {
  const D = 'Limpeza > Sacos', ind = await indice([
    p('atacadao', D, 'Saco de Lixo Embalixo 50L 50 un', 12.98), p('tenda', D, 'Saco Lixo Preto 50L 50 un', 9.9), p('savegnago', D, 'Saco para Lixo Dover Roll 50L 50 un', 11.5),
    p('savegnago', 'Bazar > Lixeiras', 'Lixeira para Saco de Lixo 50L', 8),
  ]);
  assert.deepEqual(pedir(ind, 'saco de lixo'), ['Saco Lixo Preto 50L 50 un']);
});
