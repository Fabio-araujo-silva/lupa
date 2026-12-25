// A busca sem IA no catálogo inteiro: número, unidade e tamanho escritos de qualquer jeito.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comoNoCatalogo, criarIndice, interpretarSimples, resolver, separarTamanhoDito } from '../src/busca.js';
import { normalizar } from '../src/texto.js';

const FONTE = { savegnago: 1, atacadao: 2, tenda: 3, americanas: 4, drogariasp: 5, rosario: 6, nissei: 7 };
let item = 0;
const p = (mercado, categoria, nome, preco, marca = null) => ({
  fonte: FONTE[mercado], item: ++item, mercado, nome, marca, categoria, n: normalizar(nome), m: normalizar(marca || ''),
  c: categoria.split(' > ').map(normalizar).join(' > '), preco, unit: null, un: null, ordem: 0, oferta: 0, disp: 1, p: item,
});
const indice = (linhas, tipo) => criarIndice({ prepare: () => ({ all: async () => linhas }) }, 'sao-carlos', tipo);
/** Os nomes do que a caixa de pesquisa acha, na ordem. */
const achar = (ind, q) => resolver(ind, interpretarSimples(ind, q)).flatMap((g) => g.itens.map((x) => ind.linhas.find((l) => l.item === x.item && l.fonte === x.fonte))).map((l) => nomes.get(l.item));
const nomes = new Map();
const guardar = (linhas) => { for (const l of linhas) nomes.set(l.item, l.nome); return linhas; };
const kg = (l, unit, un = 'kg') => ({ ...l, unit, un });
const maisBarato = (ind, q) => resolver(ind, interpretarSimples(ind, q), { ordenar: 'unidade' }).flatMap((g) => g.itens.map((x) => nomes.get(x.item)));

test('mercado: "guaraná 2", "2 l" e "2 litros" são a mesma garrafa', async () => {
  const B = 'Bebidas > Refrigerantes';
  const ind = await indice(guardar([
    p('savegnago', B, 'Refrigerante Guaraná Antarctica 2L', 8.99, 'Antarctica'), p('tenda', B, 'Refrigerante Guaraná Antarctica 2 Litros', 8.49, 'Antarctica'),
    p('savegnago', B, 'Refrigerante Guaraná Antarctica 350ml', 3.49, 'Antarctica'), p('atacadao', B, 'Refrigerante Coca-Cola 2L', 9.99, 'Coca-Cola'),
  ]), 'mercado');
  for (const q of ['guarana 2 litros', 'guarana 2 l', 'guarana 2l']) {
    assert.deepEqual(achar(ind, q).slice(0, 2).sort(), ['Refrigerante Guaraná Antarctica 2 Litros', 'Refrigerante Guaraná Antarctica 2L'], q);
  }
  assert.ok(achar(ind, 'guarana 2').includes('Refrigerante Guaraná Antarctica 2L'));
  assert.equal(achar(ind, 'coca cola 2 l')[0], 'Refrigerante Coca-Cola 2L');
});

test('mercado: o peso com espaço, com vírgula ou sem a unidade', async () => {
  const M = 'Mercearia > Grãos';
  const ind = await indice(guardar([
    p('savegnago', M, 'Arroz Agulhinha Tipo 1 Camil 5kg', 27.9, 'Camil'), p('tenda', M, 'Arroz Agulhinha Tipo 1 Camil 1kg', 6.9, 'Camil'),
    p('savegnago', 'Bebidas > Sucos', 'Suco de Uva Integral Aurora 1,5L', 19.9, 'Aurora'), p('savegnago', 'Bebidas > Sucos', 'Suco de Uva Integral Aurora 300ml', 6.9, 'Aurora'),
  ]), 'mercado');
  assert.equal(achar(ind, 'arroz 5 kg')[0], 'Arroz Agulhinha Tipo 1 Camil 5kg');
  assert.ok(achar(ind, 'arroz 5').includes('Arroz Agulhinha Tipo 1 Camil 5kg'));
  assert.equal(achar(ind, 'suco uva 1,5l')[0], 'Suco de Uva Integral Aurora 1,5L');
});

test('mercado: "leite" não é a marca Elite, nem "vinho", Ninho; já "nescal" continua sendo Nescau', async () => {
  const ind = await indice(guardar([
    ...['Integral', 'Desnatado', 'Semidesnatado'].map((x) => p('savegnago', 'Bebidas > Leites', `Leite ${x} Italac 1L`, 4.5, 'Italac')),
    ...['Tinto', 'Branco', 'Rosé'].map((x) => p('tenda', 'Bebidas > Vinhos', `Vinho ${x} San Martin 750ml`, 15.9, 'San Martin')),
    ...['Hambúrguer', 'Hot Dog', 'Forma'].map((x) => p('atacadao', 'Padaria > Pães', `Pão de ${x} Elite 280g`, 5.29, 'Elite')),
    ...['Integral', 'Zero Lactose', 'Fases'].map((x) => p('atacadao', 'Mercearia > Leite em Pó', `Composto ${x} Ninho 380g`, 19.9, 'Ninho')),
    ...['Pote', 'Sachê', 'Lata'].map((x) => p('atacadao', 'Mercearia > Achocolatados', `Achocolatado em Pó Nescau ${x} 370g`, 9.9, 'Nescau')),
  ]), 'mercado');
  assert.ok(achar(ind, 'leite').every((n) => n.startsWith('Leite')), achar(ind, 'leite').join(' | '));
  assert.ok(achar(ind, 'vinho').every((n) => n.startsWith('Vinho')), achar(ind, 'vinho').join(' | '));
  assert.ok(achar(ind, 'nescal').every((n) => n.includes('Nescau')));
  assert.equal(achar(ind, 'elite').length, 3, 'a marca escrita certo continua achando');
});

test('mercado: comida de cachorro não aparece na busca de comida, e o vinho Gato Negro não é de gato', async () => {
  const ind = await indice(guardar([
    ...['Camil', 'Tio João', 'Prato Fino', 'Namorado'].map((m) => p('savegnago', 'Mercearia > Arroz', `Arroz Tipo 1 ${m} 5kg`, 25, m)), p('tenda', 'Pet Shop > Cães', 'Arroz para Cachorros Au Au 5kg', 12),
    ...['Tinto', 'Branco', 'Rosé'].map((x) => p('tenda', 'Bebidas > Vinhos', `Vinho ${x} San Martin 750ml`, 15.9)), p('atacadao', 'Bebidas > Vinhos', 'Vinho Chileno Gato Negro 750ml', 34.9),
    ...['Monange', 'Seda', 'Pantene', 'Skala', 'Palmolive', 'Dove'].map((m) => p('savegnago', 'Higiene > Shampoo', `Shampoo ${m} 325ml`, 9.9, m)), ...['Neutro', 'Antipulgas'].map((x) => p('atacadao', 'Pet Shop > Shampoo', `Shampoo Sanol Dog ${x} 500ml`, 15.9, 'Sanol')),
    ...['Elseve', 'Clear', 'Salon Line'].map((m) => p('atacadao', 'Higiene > Shampoo', `Shampoo ${m} 325ml`, 9.9, m)), ...['Ibasa', 'Petlab'].map((m) => p('atacadao', 'Pet Shop > Shampoo', `Shampoo para Cães ${m} 500ml`, 12.9, m)),
    p('atacadao', 'Pet Shop > Areia', 'Areia Higiênica para Gatos Pipicat 4kg', 8.98), p('savegnago', 'Pet Shop > Areia', 'Areia Sanitária Baw Waw 4kg', 13.3),
  ]), 'mercado');
  assert.ok(!achar(ind, 'arroz').some((n) => /Cachorro/.test(n)));
  assert.ok(achar(ind, 'arroz para cachorro').includes('Arroz para Cachorros Au Au 5kg'), 'quem pede, acha');
  assert.ok(achar(ind, 'vinho').includes('Vinho Chileno Gato Negro 750ml'));
  assert.equal(achar(ind, 'areia').length, 2, 'onde quase tudo é de bicho, fica');
  assert.ok(!achar(ind, 'shampoo').some((n) => /Dog/.test(n)));
  assert.ok(achar(ind, 'sanol').slice(0, 2).every((n) => /Sanol Dog/.test(n)), 'a marca que a pessoa pediu nunca sai, e vem primeiro');
});

test('mercado: o plural acha o mesmo que o singular', async () => {
  const C = 'Bebidas > Cervejas';
  const ind = await indice(guardar([
    ...['Crystal', 'Skol', 'Brahma', 'Itaipava'].map((m) => p('atacadao', C, `Cerveja ${m} Lata 350ml`, 2.99, m)), p('tenda', 'Bebidas', 'Kit Cervejas Especiais 3 Garrafas', 39.9),
    ...['Tahiti', 'Siciliano'].map((x) => p('tenda', 'Hortifruti', `Limão ${x} 1kg`, 5.9)), ...['Neutro', 'Coco'].map((x) => p('tenda', 'Limpeza', `Detergente ${x} Ypê 500ml`, 2.19)),
    ...['Rosa', 'Azul', 'Branca'].map((x) => p('atacadao', 'Festa > Velas', `Vela Aniversário Junco ${x} un`, 4.9)), ...['20W50', '5W30', '15W40'].map((x) => p('atacadao', 'Automotivo > Óleos', `Óleo Lubrificante Vegas ${x} 1L`, 27.9, 'Vegas')),
    ...['Neve', 'Personal'].map((m) => p('tenda', 'Higiene', `Papel Higiênico ${m} 12 Rolos`, 19.9, m)), ...['Umedecido Pampers 48un', 'Umedecidos Huggies 48un', 'Umedecidos Turma da Mônica 100un'].map((x) => p('tenda', 'Bebê', `Lenços ${x}`, 9.9)),
  ]), 'mercado');
  assert.equal(achar(ind, 'cervejas').length, 5);
  assert.ok(achar(ind, 'cervejas').includes('Kit Cervejas Especiais 3 Garrafas'), 'quem já está no plural não some');
  assert.deepEqual(achar(ind, 'limões').sort(), ['Limão Siciliano 1kg', 'Limão Tahiti 1kg']);
  assert.equal(achar(ind, 'detergentes').length, 2);
  assert.equal(achar(ind, 'papéis higiênicos').length, 2);
  assert.equal(achar(ind, 'lenços').length, 3, 'e o que só existe no plural continua achando');
  assert.ok(achar(ind, 'velas').every((n) => n.startsWith('Vela')), '"velas" não é a marca Vegas escrita errado');
});

test('mercado: mussarela e muçarela são o mesmo queijo, e o nome inteiro abre com ele', async () => {
  const Q = 'Frios > Queijos';
  const ind = await indice(guardar([
    p('tenda', Q, 'Queijo Mussarela Fatiado Zero Lactose Président 130g', 12.39, 'Président'), p('savegnago', Q, 'Queijo Muçarela Président 150g Fatiado', 12.95, 'Président'), p('savegnago', Q, 'Queijo Muçarela Italac 150g Fatiado', 11.95, 'Italac'),
    p('tenda', Q, 'Queijo Parmesão Ralado Président 50g', 5.49, 'Président'), p('tenda', 'Congelados > Pizzas', 'Pizza Mussarela Aurora 440g', 18.49, 'Aurora'), p('savegnago', 'Congelados > Pizzas', 'Pizza Seara Muçarela 220g', 15.9, 'Seara'),
  ]), 'mercado');
  for (const q of ['mussarela', 'muçarela', 'queijo mussarela']) assert.equal(achar(ind, q).filter((n) => /^Queijo Mu/.test(n)).length, 3, q);
  assert.equal(achar(ind, 'Queijo Mussarela Fatiado Zero Lactose Président 130g')[0], 'Queijo Mussarela Fatiado Zero Lactose Président 130g');
  assert.equal(achar(ind, 'pizza mussarela').length, 2);
});

test('mercado: o nome que o povo usa vira o do catálogo', async () => {
  const de = { bolachas: 'biscoito', miojo: 'macarrao instantaneo', 'Pasta de dente': 'creme dental', 'cândida': 'agua sanitaria', 'mussarela fatiada': 'queijo mucarela fatiado', 'queijo muçarela': 'queijo mucarela',
    'pizza de mussarela': 'pizza de mussarela', aipim: 'mandioca', 'bolo de aipim': 'bolo de aipim', 'leite de caixinha': 'leite longa vida', 'asinhas de frango': 'asa de frango', leite: 'leite' };
  for (const [dito, catalogo] of Object.entries(de)) assert.equal(comoNoCatalogo(dito), catalogo, dito);
  const ind = await indice(guardar([
    ...['Marilan', 'Triunfo', 'Bauducco'].map((m) => p('savegnago', 'Mercearia > Biscoitos', `Biscoito Recheado ${m} 130g`, 2.9, m)), ...['Congelada', 'Lanche'].map((x) => p('tenda', 'Frios', `Bolinha de Queijo ${x} 500g`, 19.9)),
  ]), 'mercado');
  assert.ok(achar(ind, 'bolacha').length === 3 && achar(ind, 'bolacha').every((n) => n.startsWith('Biscoito')), 'e não "bolinha"');
});

test('mercado: salmão e carne seca são comida, por mais ração que haja com o nome', async () => {
  const PET = 'Pet Shop > Gatos';
  const ind = await indice(guardar([
    kg(p('tenda', 'Congelados > Pescados', 'Filé de Salmão Aquachile 500g', 46.9), 93.8), ...['Whiskas', 'Friskies', 'Gatsy', 'Balance'].map((m) => kg(p('atacadao', PET, `Alimento para Gatos ${m} Salmão 85g`, 2.49, m), 29.29)),
    kg(p('tenda', 'Açougue > Bovinos', 'Charque Traseiro Vilheto Carne Seca 500g', 23.69), 47.38), ...['Bonzo', 'Dog Chow', 'Pedigree'].map((m) => kg(p('tenda', 'Pet Shop > Cães', `Ração Seca ${m} para Cães Carne 10kg`, 89.9, m), 8.99)),
  ]), 'mercado');
  assert.deepEqual(maisBarato(ind, 'salmão'), ['Filé de Salmão Aquachile 500g']);
  assert.deepEqual(maisBarato(ind, 'carne seca'), ['Charque Traseiro Vilheto Carne Seca 500g']);
  assert.equal(achar(ind, 'ração').length, 3);
  assert.ok(achar(ind, 'whiskas').some((n) => /Whiskas/.test(n)), 'a marca do bicho continua achando');
});

test('mercado: "o mais barato" ordena pelo quilo, e não pelo preço da embalagem', async () => {
  const M = 'Mercearia > Arroz';
  const com = (l, unit, un = 'kg') => ({ ...l, unit, un });
  const ind = await indice(guardar([
    com(p('savegnago', M, 'Arroz Tipo 1 Camil 1kg', 6.9), 6.9), com(p('tenda', M, 'Arroz Tipo 1 Select 5kg', 16.9), 3.38), com(p('atacadao', M, 'Arroz Integral Prato Fino 1kg', 5.9), 5.9),
    com(p('atacadao', 'Mercearia > Biscoitos', 'Biscoito de Arroz Camil 150g', 0.4), 2.67), p('tenda', M, 'Arroz Tipo 1 Sem Peso', 1.99),
  ]), 'mercado');
  const ordem = (ordenar, extra = {}) => resolver(ind, interpretarSimples(ind, 'arroz'), { ordenar, ...extra })[0].itens.map((x) => nomes.get(x.item));
  assert.deepEqual(ordem('unidade'), ['Arroz Tipo 1 Select 5kg', 'Arroz Integral Prato Fino 1kg', 'Arroz Tipo 1 Camil 1kg', 'Arroz Tipo 1 Sem Peso', 'Biscoito de Arroz Camil 150g']);
  assert.deepEqual(ordem('preco').slice(0, 2), ['Arroz Tipo 1 Sem Peso', 'Arroz Integral Prato Fino 1kg']);
  assert.deepEqual(ordem('desconto', { serve: (l) => l.oferta }), [], 'nada em oferta');
});

test('mercado: "leite" é o leite, e não o fermentado, o condensado ou o doce', async () => {
  const ind = await indice(guardar([
    kg(p('savegnago', 'Bebidas > Leites', 'Leite Longa Vida Integral Italac 1L', 4.49), 4.49, 'L'), kg(p('tenda', 'Bebidas > Leites', 'Leite Desnatado Piracanjuba 1L', 3.99), 3.99, 'L'),
    kg(p('tenda', 'Bebidas > Leites', 'Leite Semidesnatado Jussara 1L', 4.19), 4.19, 'L'),
    kg(p('savegnago', 'Frios > Leites Fermentados', 'Leite Fermentado Frutap 900ml', 2.99), 3.32, 'L'), kg(p('tenda', 'Mercearia > Doces', 'Doce de Leite Select 1kg', 3.5), 3.5),
    kg(p('tenda', 'Mercearia > Doces', 'Leite Condensado Semidesnatado 1kg', 3.2), 3.2),
  ]), 'mercado');
  const leites = ['Leite Desnatado Piracanjuba 1L', 'Leite Semidesnatado Jussara 1L', 'Leite Longa Vida Integral Italac 1L'];
  assert.deepEqual(maisBarato(ind, 'leite').slice(0, 3), leites);
  assert.deepEqual(achar(ind, 'leite').slice(0, 3), leites, 'e também sem critério nenhum');
  assert.equal(maisBarato(ind, 'doce de leite')[0], 'Doce de Leite Select 1kg');
  assert.equal(maisBarato(ind, 'leite condensado')[0], 'Leite Condensado Semidesnatado 1kg');
});

test('mercado: "carne", "peixe" e "ovo" trazem os cortes, os peixes e os ovos, que quase nunca têm a palavra no nome', async () => {
  const ind = await indice(guardar([
    kg(p('savegnago', 'Açougue > Bovinos', 'Acém Bovino em Pedaços 1kg', 32.9), 32.9), kg(p('tenda', 'Açougue > Aves', 'Coxa e Sobrecoxa de Frango Congelada 1kg', 9.9), 9.9),
    kg(p('savegnago', 'Mercearia > Massas', 'Macarrão Instantâneo Sabor Carne 85g', 0.5), 5.88), kg(p('tenda', 'Pet Shop > Cães', 'Alimento para Cães Adultos Carne 15kg', 89.9), 5.99),
    kg(p('tenda', 'Congelados > Pescados', 'Sardinha Inteira Congelada Costa Sul 800g', 13.9), 17.38), kg(p('savegnago', 'Congelados > Pescados', 'Filé de Tilápia Copacol 800g', 39.9), 49.88),
    ...['Álcool', 'Maçã', 'Limão'].map((x) => kg(p('atacadao', 'Mercearia > Vinagres', `Vinagre de ${x} Peixe 750ml`, 2.09, 'Peixe'), 2.79, 'L')),
    kg(p('tenda', 'Hortifruti > Ovos', 'Ovos Brancos Grandes 30 Unidades', 17.99), 0.6, 'un'), kg(p('savegnago', 'Mercearia > Massas', 'Macarrão com Ovos Parafuso 500g', 2.5), 5),
  ]), 'mercado');
  assert.deepEqual(maisBarato(ind, 'carne').slice(0, 2), ['Coxa e Sobrecoxa de Frango Congelada 1kg', 'Acém Bovino em Pedaços 1kg']);
  assert.deepEqual(maisBarato(ind, 'peixe').slice(0, 2), ['Sardinha Inteira Congelada Costa Sul 800g', 'Filé de Tilápia Copacol 800g']);
  assert.ok(achar(ind, 'vinagre peixe').every((n) => n.startsWith('Vinagre')), 'com a palavra vinagre, Peixe é a marca');
  for (const q of ['ovo', 'ovos', 'ovos de galinha']) assert.equal(maisBarato(ind, q)[0], 'Ovos Brancos Grandes 30 Unidades', q);
});

test('mercado: o molho de tomate não passa na frente do tomate', async () => {
  const T = 'Mercearia > Tomate';
  const ind = await indice(guardar([
    ...['Val', 'Quero', 'Pomarola', 'Fugini'].map((m) => kg(p('atacadao', T, `Molho de Tomate ${m} 300g`, 1.19), 3.97)),
    kg(p('savegnago', 'Hortifruti > Legumes', 'Tomate Italiano 1kg', 13.9), 13.9), kg(p('tenda', T, 'Tomate Pelado Inteiro 400g', 4.49), 11.23), kg(p('atacadao', T, 'Tomate sem Pele Olé Inteiro 240g', 5.69), 23.71), kg(p('tenda', 'Hortifruti > Legumes', 'Tomate Cereja 300g', 8.99), 29.97),
  ]), 'mercado');
  assert.deepEqual(maisBarato(ind, 'tomate').slice(0, 4), ['Tomate Italiano 1kg', 'Tomate Cereja 300g', 'Tomate Pelado Inteiro 400g', 'Tomate sem Pele Olé Inteiro 240g'], 'o fresco, depois o de lata, e só então o molho');
  assert.equal(maisBarato(ind, 'tomate pelado')[0], 'Tomate Pelado Inteiro 400g');
  assert.match(maisBarato(ind, 'molho de tomate')[0], /^Molho de Tomate/);
});

test('mercado: preço de um décimo dos outros é caixa anunciada com o preço de uma unidade', async () => {
  const C = 'Mercearia > Chocolates';
  const ind = await indice(guardar([
    kg(p('americanas', C, 'Chocolate ao Leite Lacta Caixa 40x100g', 3.8), 0.95), kg(p('tenda', C, 'Chocolate ao Leite Garoto 80g', 5.2), 65),
    kg(p('savegnago', C, 'Chocolate Branco Nestlé 80g', 5.6), 70), kg(p('atacadao', C, 'Chocolate Meio Amargo 1kg', 39.9), 39.9),
  ]), 'mercado');
  assert.deepEqual(maisBarato(ind, 'chocolate'), ['Chocolate Meio Amargo 1kg', 'Chocolate ao Leite Garoto 80g', 'Chocolate Branco Nestlé 80g', 'Chocolate ao Leite Lacta Caixa 40x100g']);
});

test('mercado: "frango" e "carne" são os cortes; o fígado, a orelha e o salgado, só quando a pessoa diz', async () => {
  const A = 'Açougue > Aves', P = 'Açougue > Suínos';
  const ind = await indice(guardar([
    kg(p('tenda', A, 'Fígado de Frango Congelado Perdigão 1kg', 4.99), 4.99), kg(p('tenda', A, 'Coxa e Sobrecoxa de Frango Resfriada 600g', 7.19), 11.99), kg(p('savegnago', A, 'Filé de Peito de Frango Seara 1kg', 19.9), 19.9),
    kg(p('tenda', P, 'Orelha Suína Salgada 400g', 5.56), 13.89), kg(p('tenda', P, 'Pernil Suíno Salgado 400g', 5.56), 13.89), kg(p('tenda', P, 'Pernil Suíno com Osso Resfriado 500g', 7.95), 15.9),
  ]), 'mercado');
  assert.deepEqual(maisBarato(ind, 'frango').slice(0, 2), ['Coxa e Sobrecoxa de Frango Resfriada 600g', 'Filé de Peito de Frango Seara 1kg']);
  assert.ok(maisBarato(ind, 'frango').includes('Fígado de Frango Congelado Perdigão 1kg'), 'não some, só não abre a lista');
  assert.ok(!/Fígado|Orelha|Salgado/.test(achar(ind, 'carne para churrasco')[0]));
  assert.equal(achar(ind, 'pernil suíno')[0], 'Pernil Suíno com Osso Resfriado 500g');
  assert.equal(maisBarato(ind, 'fígado')[0], 'Fígado de Frango Congelado Perdigão 1kg');
  assert.equal(maisBarato(ind, 'orelha suína')[0], 'Orelha Suína Salgada 400g');
});

test('mercado: "leite integral" ainda é leite, e não o condensado integral', async () => {
  const ind = await indice(guardar([
    kg(p('atacadao', 'Bebidas > Leites', 'Leite Longa Vida Integral Italac 1L', 5.09), 5.09, 'L'), kg(p('tenda', 'Bebidas > Leites', 'Leite Longa Vida Integral Jussara 1L', 5.29), 5.29, 'L'),
    ...['Italac', 'Moça', 'Itambé'].map((m) => kg(p('tenda', 'Mercearia > Doces', `Leite Condensado Integral ${m} 395g`, 1.79), 4.53)),
    ...['CCGL', 'Ninho'].map((m) => kg(p('atacadao', 'Mercearia > Leite em Pó', `Leite em Pó ${m} Integral 1kg`, 4.9), 4.9)),
  ]), 'mercado');
  assert.deepEqual(maisBarato(ind, 'leite integral').slice(0, 2), ['Leite Longa Vida Integral Italac 1L', 'Leite Longa Vida Integral Jussara 1L']);
  assert.equal(maisBarato(ind, 'leite condensado')[0], 'Leite Condensado Integral Italac 395g');
});

test('mercado: a fruta e a verdura vendidas por unidade ou maço não vão para o fim da lista', async () => {
  const H = 'Hortifruti > Verduras';
  const ind = await indice(guardar([
    p('tenda', H, 'Alface Crespa Unidade', 4.99), p('tenda', H, 'Alface Lisa Unidade', 4.49), kg(p('savegnago', H, 'Alface Americana Regina 180g', 8.45), 46.94),
    p('tenda', 'Hortifruti > Frutas', 'Abacaxi Fresco Unidade', 9.99), kg(p('tenda', 'Mercearia > Conservas', 'Abacaxi em Calda Tozzi 400g', 2.99), 7.48), kg(p('savegnago', 'Bebidas > Refrigerantes', 'Refrigerante Jaboti Abacaxi 2L', 4.79), 2.4, 'L'),
    kg(p('savegnago', 'Hortifruti > Frutas', 'Banana Nanica 1kg', 6.99), 6.99), p('tenda', 'Hortifruti > Frutas', 'Banana Prata Unidade', 1.48),
  ]), 'mercado');
  assert.deepEqual(maisBarato(ind, 'alface'), ['Alface Lisa Unidade', 'Alface Crespa Unidade', 'Alface Americana Regina 180g']);
  assert.deepEqual(maisBarato(ind, 'abacaxi'), ['Abacaxi Fresco Unidade', 'Abacaxi em Calda Tozzi 400g', 'Refrigerante Jaboti Abacaxi 2L']);
  assert.equal(maisBarato(ind, 'banana')[0], 'Banana Nanica 1kg', 'R$ 1,48 por uma banana não é o mais barato');
  assert.equal(maisBarato(ind, 'abacaxi em calda')[0], 'Abacaxi em Calda Tozzi 400g');
});

test('mercado: a marca pedida tem de estar no nome, e não só ser de quem fabrica', async () => {
  const R = 'Bebidas > Refrigerantes';
  const ind = await indice(guardar([
    kg(p('tenda', R, 'Refrigerante Guaraná Kuat 2L', 7.49, 'Coca-Cola'), 3.75, 'L'), kg(p('tenda', R, 'Refrigerante Fanta Uva 200ml', 1.59, 'Coca-Cola'), 7.95, 'L'),
    kg(p('savegnago', R, 'Refrigerante Coca Cola Zero 2,5L', 10.49, 'Coca-Cola'), 4.2, 'L'), kg(p('atacadao', R, 'Refrigerante Coca-Cola 200ml', 2.29, 'Coca-Cola'), 11.45, 'L'),
  ]), 'mercado');
  assert.deepEqual(maisBarato(ind, 'coca cola').slice(0, 2), ['Refrigerante Coca Cola Zero 2,5L', 'Refrigerante Coca-Cola 200ml']);
  assert.match(achar(ind, 'coca cola')[0], /Coca/);
  assert.equal(achar(ind, 'coca cola').length, 4, 'as outras da mesma fábrica vêm depois');
});

test('mercado: o tamanho dito se separa do resto, e o número da marca fica', () => {
  const sep = (q) => { const r = separarTamanhoDito(q); return r && [r.resto, r.tamanho]; };
  assert.deepEqual(sep('nescau 400g'), ['nescau', '400g']);
  assert.deepEqual(sep('macarrão nº 8'), ['macarrao', 'n 8']);
  assert.deepEqual(sep('café 3 corações 1kg'), ['cafe 3 coracoes', '1kg']);
  assert.deepEqual(sep('coca cola 2,5 l zero'), ['coca cola zero', '2,5 l']);
  for (const q of ['leite', '400g', '51 ice', 'h2o', '']) assert.equal(sep(q), null, q);
});

test('duas lojas de uma vez', async () => {
  const ind = await indice(guardar(['savegnago', 'atacadao', 'tenda'].map((m) => p(m, 'Mercearia > Arroz', `Arroz Tipo 1 Camil 5kg ${m}`, 20))), 'mercado');
  const em = (mercado) => resolver(ind, interpretarSimples(ind, 'arroz'), { mercado }).flatMap((g) => g.itens).length;
  assert.deepEqual([em(null), em('tenda'), em(['tenda', 'atacadao'])], [3, 1, 2]);
});

/** As três farmácias, cada uma do seu jeito: por substância, por classe e só "Medicamentos". */
const dsp = (folha, nome, preco, marca) => p('drogariasp', `Medicamentos > ${folha}`, nome, preco, marca);
const ros = (nome, preco, marca) => p('rosario', 'Medicamentos > Analgésicos e antitérmicos', nome, preco, marca);
const nis = (nome, preco, marca) => p('nissei', 'Medicamentos', nome, preco, marca);
const analgesicos = () => guardar([
  dsp('Ibuprofeno', 'Analgésico e Anti-inflamatório Advil 400mg 8 Cápsulas', 17.9, 'Advil'), dsp('Ibuprofeno', 'Ibuprofeno 400mg Genérico Cimed 10 Cápsulas', 8.9),
  dsp('Ibuprofeno', 'Ibuprofeno 600mg Genérico EMS 20 Comprimidos', 12.9), dsp('Ibuprofeno', 'Alivium Ibuprofeno 400mg 10 Cápsulas', 19.9, 'Alivium'),
  dsp('Dipirona', 'Analgésico e Antitérmico Novalgina 1g Dipirona 10 Comprimidos', 23.09, 'Novalgina'), dsp('Dipirona', 'Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos', 9.9),
  dsp('Dipirona', 'Analgésico e Antitérmico Maxalgina 500mg Dipirona 10 Comprimidos', 7.9, 'Maxalgina'), dsp('Secnidazol', 'Secnidazol 1g Genérico EMS 2 Comprimidos', 11.9),
  dsp('Secnidazol', 'Secnidazol 1g Genérico Medley 4 Comprimidos', 14.9),
  ros('Advil 400Mg 20Capsulas', 29.9, 'Advil'), ros('Novalgina 1G 10Comprimidos', 22.67, 'Novalgina'), ros('Maxalgina 500Mg 10Comprimidos', 6.9, 'Maxalgina'), ros('Sinvastatina 20Mg 30Comprimidos', 9.9),
  nis('Advil Extra Alívio 400mg 16 Cápsulas', 27.9, 'Advil'), nis('Novalgina Dipirona 1g 20 comprimidos', 39.9, 'Novalgina'),
]);

test('farmácia: as outras marcas do remédio são as da mesma substância', async () => {
  const ind = await indice(analgesicos(), 'farmacia');
  const advil = achar(ind, 'advil');
  assert.equal(advil.filter((n) => /Advil/.test(n)).length, 3, 'o Advil das três farmácias');
  assert.ok(advil.slice(0, 3).every((n) => /Advil/.test(n)), 'a marca pedida vem primeiro');
  assert.ok(advil.some((n) => /Alivium/.test(n)));
  assert.ok(!advil.some((n) => /Dipirona|Maxalgina|Secnidazol/.test(n)), 'dipirona não é outra marca de Advil');
  assert.match(interpretarSimples(ind, 'advil').entendi, /outras marcas de ibuprofeno/);
});

test('farmácia: marca com dose procura a mesma dose da mesma substância', async () => {
  const ind = await indice(analgesicos(), 'farmacia');
  const n = achar(ind, 'novalgina 1g');
  assert.deepEqual(n.filter((x) => /Novalgina/.test(x)).length, 3);
  assert.ok(n.includes('Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos'));
  assert.ok(!n.some((x) => /Secnidazol|500mg/i.test(x)), 'nem outro remédio de 1g, nem outra dose');
  assert.deepEqual(achar(ind, 'novalgna'), achar(ind, 'novalgina'), 'erro de digitação ainda é a marca');
});

test('farmácia: o plural vale para o produto, e não para o nome do remédio', async () => {
  const ind = await indice(guardar([
    ...['30', '50', '70'].map((x) => p('drogariasp', 'Pele > Protetor Solar', `Protetor Solar Anasol FPS ${x} 120g`, 39.9, 'Anasol')),
    ros('Doss 7000Ui 4Capsulas', 25.9, 'Doss'), dsp('Colecalciferol', 'Doss Colecalciferol 10.000UI 4 Cápsulas', 29.9, 'Doss'), dsp('Colecalciferol', 'Addera Colecalciferol 7.000UI 4 Cápsulas', 39.9, 'Addera'),
    ...['Creme dos Pés 50g', 'Lixa dos Pés', 'Talco dos Pés 100g'].map((nome) => nis(nome, 9.9)),
  ]), 'farmacia');
  assert.equal(achar(ind, 'protetores solares').length, 3);
  assert.ok(achar(ind, 'doss').length >= 2 && !achar(ind, 'doss').some((n) => / dos /.test(n)), 'Doss não é "dos" no plural');
});

test('farmácia: "30Comprimidos" colado é achado por "30 comprimidos"', async () => {
  const ind = await indice(analgesicos(), 'farmacia');
  assert.deepEqual(achar(ind, 'sinvastatina 20mg 30 comprimidos'), ['Sinvastatina 20Mg 30Comprimidos']);
});

test('farmácia: palavra comum não é marca parecida, e laboratório não tem "outras marcas"', async () => {
  const C = 'Perfumaria e cosméticos > Creme';
  const ind = await indice(guardar([
    p('rosario', C, 'Creme Hidratante Nivea 100g', 12.9, 'Nivea'), p('rosario', C, 'Creme Hidratante Dove 100g', 13.9, 'Dove'), p('nissei', 'Curativos', 'Gaze Cremer 10 Unidades', 5.9, 'Cremer'),
    p('nissei', 'Curativos', 'Esparadrapo Cremer', 7.9, 'Cremer'), p('drogariasp', 'Vitaminas e suplementos > Probiótico', 'Probiótico Enterogermina 10 Flaconetes', 59.9, 'Enterogermina'),
    p('nissei', 'Vitaminas e suplementos', 'Creatina Probiótica 300g', 79.9, 'Probiótica'),
    ...['Dipirona', 'Losartana', 'Sinvastatina', 'Omeprazol', 'Atenolol'].map((s, i) => dsp(s, `${s} 20mg Genérico Medley 30 Comprimidos`, 5 + i, 'Medley')),
    dsp('Dipirona', 'Dipirona 20mg Genérico EMS 30 Comprimidos', 4.9, 'EMS'),
  ]), 'farmacia');
  assert.deepEqual(achar(ind, 'creme').sort(), ['Creme Hidratante Dove 100g', 'Creme Hidratante Nivea 100g']);
  assert.deepEqual(achar(ind, 'probiótico'), ['Probiótico Enterogermina 10 Flaconetes']);
  assert.equal(achar(ind, 'medley').length, 5);
  assert.ok(achar(ind, 'medley').every((n) => /Medley/.test(n)));
});

test('farmácia: a vitamina aparece esteja ela em "Vitaminas" ou em "Medicamentos"', async () => {
  const D = 'Vitamina D';
  const ind = await indice(guardar([
    ...[1000, 2000, 5000].map((ui) => p('drogariasp', `Vitaminas e suplementos > ${D}`, `DPrev Vitamina D ${ui}UI 30 Comprimidos`, 30 + ui / 1000)),
    ...[7000, 10000].map((ui) => dsp('Colecalciferol', `Addera Vitamina D ${ui}UI 10 Comprimidos`, 60 + ui / 1000, 'Addera')),
  ]), 'farmacia');
  assert.equal(achar(ind, 'vitamina d').length, 5);
});

test('farmácia: pedida a substância, quem é só ela vem antes da associação, com a classe na frente do nome ou não', async () => {
  const ind = await indice(guardar([
    dsp('Loratadina + Pseudoefedrina', 'Loratadina 1mg/ml + Sulfato de Pseudoefedrina 12mg/ml Genérico Biosintética 60ml Xarope', 5.99),
    dsp('Loratadina', 'Antialérgico Loratadina 10mg Genérico Cimed 12 Comprimidos', 9.59), dsp('Loratadina', 'Antialérgico Loratadina 10mg Genérico Neo Química 12 Comprimidos', 8.9),
    nis('Loratadina 10mg 12 Comprimidos Neo Química Genérico', 9.2), ros('Antialergico Loratadina 10Mg 12Comprimidos', 7.5),
  ]), 'farmacia');
  assert.deepEqual(achar(ind, 'loratadina').map((n) => ind.linhas.find((l) => l.nome === n).preco), [7.5, 8.9, 9.2, 9.59, 5.99], 'do mais barato ao mais caro, e a associação por último');
});

test('farmácia: o número é a dose, e o genérico puro vem antes da associação', async () => {
  const ind = await indice(guardar([
    p('drogariasp', 'Medicamentos > Hidroclorotiazida + Losartana Potássica', 'Losartana Potássica 50mg + Hidroclorotiazida 12,5mg Genérico EMS 30 Comprimidos', 12.9),
    p('drogariasp', 'Medicamentos > Losartana Potássica', 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos', 3.99),
    p('drogariasp', 'Medicamentos > Losartana Potássica', 'Losartana Potássica 100mg Genérico EMS 30 Comprimidos', 9.99),
    p('rosario', 'Medicamentos > Anti-hipertensivo', 'Concor 5Mg 30Comprimidos', 79.89), p('rosario', 'Curativos e aparelhos > Curativo', 'Gaze Estéril 5 Unidades', 1.9),
    p('drogariasp', 'Vitaminas e suplementos > Vitamina D', 'DPrev Vitamina D 2.000UI 30 Comprimidos', 37.9),
  ]), 'farmacia');
  const losartana = achar(ind, 'losartana 50');
  assert.equal(losartana[0], 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos');
  assert.ok(!losartana.some((n) => /100mg/.test(n)));
  assert.deepEqual(achar(ind, 'concor 5'), ['Concor 5Mg 30Comprimidos'], 'e não a gaze com 5');
  assert.equal(achar(ind, 'vitamina d 2000')[0], 'DPrev Vitamina D 2.000UI 30 Comprimidos', '"2000" é o "2.000" do nome');
});

test('mercado: cadastro com erro de digitação não esconde o produto escrito certo', async () => {
  const M = 'Mercearia > Massas';
  const ind = await indice(guardar([
    p('tenda', M, 'Macarao Espaguete Renata 500g', 4.9, 'Renata'),
    ...Array.from({ length: 20 }, (_, k) => p('savegnago', M, `Macarrão Penne Adria ${400 + k}g`, 5.9, 'Adria')),
  ]), 'mercado');
  assert.equal(achar(ind, 'macarao').filter((n) => n.startsWith('Macarrão')).length, 20);
});

test('mercado: a caixa fechada com o preço de uma vai para o fim; a marca barata continua em primeiro', async () => {
  const E = 'Limpeza > Esponjas';
  const ind = await indice(guardar([
    kg(p('americanas', E, 'Esponja Multiuso Bettanin Caixa 40x100g', 1.2), 0.03, 'un'), kg(p('tenda', E, 'Esponja Multiuso Qualitá 1 un', 0.99), 0.99, 'un'),
    kg(p('savegnago', E, 'Esponja Multiuso Scotch-Brite 1 un', 3.49), 3.49, 'un'), kg(p('atacadao', E, 'Esponja Multiuso Bombril 3 un', 5.97), 1.99, 'un'),
  ]), 'mercado');
  const r = maisBarato(ind, 'esponja');
  assert.deepEqual([r[0], r.at(-1)], ['Esponja Multiuso Qualitá 1 un', 'Esponja Multiuso Bettanin Caixa 40x100g']);
});

test('mercado: o que o povo fala e o catálogo escreve de outro jeito', async () => {
  const ind = await indice(guardar([
    p('savegnago', 'Mercearia > Biscoitos', 'Biscoito Recheado Chocolate Trakinas 126g', 3.5, 'Trakinas'), p('savegnago', 'Frios > Linguiças', 'Linguiça Calabresa Sadia 400g', 15.9, 'Sadia'),
    p('tenda', 'Mercearia > Molhos', 'Molho Shoyu Sakura 150ml', 5.9, 'Sakura'), p('tenda', 'Hortifruti > Frutas', 'Mexerica Poncã 1kg', 6.9), p('tenda', 'Utilidades > Descartáveis', 'Filme PVC Wyda 28cm x 15m', 6.5, 'Wyda'),
    p('savegnago', 'Bebidas > Leites', 'Leite Longa Vida Integral Italac 1L', 4.9, 'Italac'), p('savegnago', 'Higiene > Bucal', 'Creme Dental Colgate Total 90g', 7.9, 'Colgate'),
  ]), 'mercado');
  for (const [dito, nome] of [['bolacha recheada', 'Biscoito Recheado'], ['calabresa', 'Linguiça Calabresa'], ['shoyu', 'Molho Shoyu'], ['tangerina', 'Mexerica'], ['papel filme', 'Filme PVC'], ['leite de caixinha', 'Leite Longa Vida'], ['pasta de dente', 'Creme Dental']]) {
    assert.ok(achar(ind, dito)[0]?.startsWith(nome), `${dito}: ${achar(ind, dito).join(' | ')}`);
  }
});

test('mercado: "com" e "sem" são compras diferentes', async () => {
  const A = 'Bebidas > Águas';
  const ind = await indice(guardar([
    p('savegnago', A, 'Água Mineral Bonafont sem Gás 1,5L', 2.9), p('savegnago', A, 'Água Mineral Crystal com Gás 1,5L', 3.2), p('tenda', A, 'Água Mineral Minalba com Gás 510ml', 1.9), p('tenda', A, 'Água Mineral Minalba sem Gás 510ml', 1.7),
  ]), 'mercado');
  assert.ok(achar(ind, 'água com gás').length === 2 && achar(ind, 'água com gás').every((n) => /com Gás/.test(n)));
  assert.ok(achar(ind, 'água sem gás').every((n) => /sem Gás/.test(n)));
});

test('"FPS70", "FPS 70" e "PFS70" são o mesmo fator, no nome e no pedido', async () => {
  const S = 'Pele > Protetor Solar';
  const linhas = guardar([p('drogariasp', S, 'Protetor Solar Ever Care FPS70 40g', 29.99), p('nissei', S, 'Protetor Solar Sundown FPS 70 200ml', 65), p('rosario', S, 'Protetor Solar Anasol PFS70 60g', 44.9), p('rosario', S, 'Protetor Solar Anasol FPS30 60g', 30)]);
  const ind = await indice(linhas, 'farmacia');
  for (const q of ['protetor solar fps70', 'protetor solar fps 70', 'protetor solar 70']) assert.equal(achar(ind, q).filter((n) => /70/.test(n)).length, 3, q);
  assert.ok(!achar(ind, 'protetor solar fps70').some((n) => /FPS30/.test(n)));
});

test('farmácia: a substância escrita de dois jeitos; e quem busca a marca acha a associação dela', async () => {
  const ind = await indice(guardar([
    dsp('Cefadroxila', 'Cefadroxila 500mg Genérico EMS 8 Cápsulas', 25.9), dsp('Cefadroxila', 'Cefadroxil 500mg Genérico Eurofarma 8 Cápsulas', 21.9),
    dsp('Cefadroxila', 'Cefadroxila 500mg Genérico Medley 8 Cápsulas', 27.9), dsp('Cefadroxila', 'Cefadroxila 500mg Genérico Teuto 8 Cápsulas', 28.9),
    dsp('Paracetamol', 'Paracetamol 750mg Genérico EMS 20 Comprimidos', 9.9), dsp('Paracetamol + Cafeína', 'Tylenol DC Paracetamol 500mg + Cafeína 65mg 20 Comprimidos', 25.9, 'Tylenol'),
    dsp('Paracetamol', 'Tylenol Paracetamol 750mg 20 Comprimidos', 29.9, 'Tylenol'),
  ]), 'farmacia');
  const porPreco = resolver(ind, interpretarSimples(ind, 'cefadroxila'), { ordenar: 'preco' }).flatMap((g) => g.itens.map((x) => nomes.get(x.item)));
  assert.deepEqual(porPreco, ['Cefadroxil 500mg Genérico Eurofarma 8 Cápsulas', 'Cefadroxila 500mg Genérico EMS 8 Cápsulas', 'Cefadroxila 500mg Genérico Medley 8 Cápsulas', 'Cefadroxila 500mg Genérico Teuto 8 Cápsulas'], 'pelo preço, e não pela escrita');
  assert.equal(achar(ind, 'paracetamol').at(-1), 'Tylenol DC Paracetamol 500mg + Cafeína 65mg 20 Comprimidos', 'a associação vem depois da pura');
  assert.ok(achar(ind, 'tylenol').slice(0, 2).every((n) => n.startsWith('Tylenol')));
});
