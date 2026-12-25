// A lista de "proteína mais barata": o que entra, em que ordem, e o que cada cartão mostra.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarIndice } from '../src/busca.js';
import { lerCriterio } from '../src/criterio.js';
import { extrairGramatura, precoUnitario } from '../src/gramatura.js';
import { comidasDaIA, nutriDoCartao, pesquisar, rankear } from '../src/ranking.js';
import { normalizar } from '../src/texto.js';

const FONTE = { savegnago: 1, atacadao: 2, tenda: 3, americanas: 4, drogariasp: 5 };
let item = 0;
/** Um produto à venda. `mesmo` = o código de barras: dois iguais são o mesmo produto em lojas diferentes. */
function p(mercado, categoria, nome, preco, { mesmo, disp = 1, marca = null } = {}) {
  const u = precoUnitario(preco, extrairGramatura(nome));
  return {
    fonte: FONTE[mercado], item: ++item, mercado, nome, marca, categoria, n: normalizar(nome), m: normalizar(marca || ''), c: categoria.split(' > ').map(normalizar).join(' > '),
    preco, unit: u?.valor ?? null, un: u?.un ?? null, ordem: 0, oferta: 0, disp, p: mesmo ?? `x${item}`,
  };
}
const G = 'Mercearia > Grãos', C = 'Carnes > Aves', F = 'Frios > Iogurtes', L = 'Bebidas > Leites', H = 'Hortifruti > Ovos', S = 'Mercearia > Suplementos';
const LINHAS = [
  p('savegnago', G, 'Feijão Preto Vasconcelos 1kg', 5.99, { mesmo: 'fp' }), p('tenda', G, 'Feijão Preto Vasconcelos 1kg', 6.49, { mesmo: 'fp' }),
  p('tenda', G, 'Feijão Preto Camil 1kg', 8.49, { marca: 'Camil' }), p('tenda', G, 'Feijão Carioca 5 Estrelas 1kg', 6.99),
  p('atacadao', G, 'Proteína de Soja Texturizada Sora 400g', 6.49), p('atacadao', G, 'Arroz Tipo 1 Camil 5kg', 16.89, { marca: 'Camil' }), p('atacadao', G, 'Farinha de Trigo Suprema 5kg', 9.99),
  p('tenda', G, 'Aveia em Flocos Quaker 500g', 7.99, { marca: 'Quaker' }), p('tenda', G, 'Lentilha Kisabor 400g', 7.99),
  p('tenda', C, 'Filé de Peito de Frango Seara 1kg', 19.9, { marca: 'Seara' }), p('savegnago', C, 'Coxa de Frango Congelada Sadia 1kg', 11.9, { marca: 'Sadia' }),
  p('tenda', C, 'Fígado de Frango Congelado Perdigão 1kg', 4.99, { marca: 'Perdigão' }), p('atacadao', C, 'Pé de Frango Congelado 1kg', 4.5),
  p('savegnago', H, 'Ovos Brancos Grandes com 30 Unidades', 16.9), p('savegnago', F, 'Iogurte Natural Desnatado Frutap 150g', 2.79), p('savegnago', F, 'Queijo Mussarela Fatiado Frimesa 200g', 11.9),
  p('savegnago', L, 'Leite Longa Vida Desnatado Nilza 1L', 3.85), p('tenda', L, 'Leite UHT Zero Lactose Italac 1L', 5.49),
  p('atacadao', S, 'Whey Protein Concentrado Integralmedica 900g', 149), p('tenda', 'Frios > Empanados', 'Empanado de Frango Sabor Queijo Sadia 300g', 9.9),
  p('savegnago', G, 'Feijão Preto Barato Demais 1kg', 1.5, { disp: 0 }), p('savegnago', 'Pet > Cães', 'Ração para Cães Sabor Frango 1kg', 5), p('tenda', 'Limpeza > Cozinha', 'Esponja de Fibra Scotch-Brite', 3.5),
];
const indice = (linhas = LINHAS, tipo = 'mercado') => criarIndice({ prepare: () => ({ all: async () => linhas }) }, 'sao-carlos', tipo);
const ind = await indice();
const nomeDe = new Map(LINHAS.map((l) => [l.item, l.nome]));
const pedir = (frase, i = ind) => rankear(i, lerCriterio(frase, i.tipo));
const nomes = (g) => g.itens.map((x) => nomeDe.get(x.l.item));

test('a proteína mais barata da cidade: o mais barato de cada comida, em ordem', () => {
  const [top, outros, passagem] = pedir('proteína por kg mais barato da cidade');
  assert.equal(top.titulo, 'Proteína mais barata da cidade');
  assert.deepEqual(nomes(top).slice(0, 4), ['Feijão Preto Vasconcelos 1kg', 'Fígado de Frango Congelado Perdigão 1kg', 'Proteína de Soja Texturizada Sora 400g', 'Feijão Carioca 5 Estrelas 1kg']);
  const v = top.itens.map((x) => x.v.valor);
  assert.deepEqual(v, [...v].sort((a, b) => a - b), 'do mais barato ao mais caro, pelo quilo da proteína');
  assert.equal(new Set(top.itens.map((x) => x.v.a.grupo)).size, top.itens.length, 'uma comida de cada');
  // o segundo feijão preto não toma o lugar de outra comida
  assert.equal(outros.titulo, 'Outras marcas e tamanhos');
  assert.ok(nomes(outros).includes('Feijão Preto Camil 1kg'));
  // arroz e farinha têm proteína de passagem; o pé é só pele e colágeno
  assert.match(passagem.titulo, /mais carboidrato, gordura ou colágeno/);
  assert.deepEqual(new Set(nomes(passagem)), new Set(['Farinha de Trigo Suprema 5kg', 'Arroz Tipo 1 Camil 5kg', 'Pé de Frango Congelado 1kg', 'Aveia em Flocos Quaker 500g']));
});

test('o mesmo produto em duas lojas aparece uma vez, na mais barata; com a loja escolhida, é a dela', () => {
  const todos = pedir('proteina mais barata').flatMap((g) => g.itens);
  const feijao = todos.filter((x) => x.l.p === 'fp');
  assert.deepEqual(feijao.map((x) => x.l.mercado), ['savegnago']);
  const [noTenda] = pedir('proteina mais barata no tenda');
  assert.equal(noTenda.titulo, 'Proteína mais barata · Tenda');
  assert.ok(pedir('proteina mais barata no tenda').every((g) => g.itens.every((x) => x.l.mercado === 'tenda')));
  assert.equal(noTenda.itens.find((x) => x.l.p === 'fp').l.preco, 6.49);
});

test('fora de estoque, ração e limpeza não entram', () => {
  const todos = pedir('proteina mais barata').flatMap(nomes);
  for (const n of ['Feijão Preto Barato Demais 1kg', 'Ração para Cães Sabor Frango 1kg', 'Esponja de Fibra Scotch-Brite']) assert.ok(!todos.includes(n), n);
});

test('de uma comida só, a lista é uma', () => {
  const frango = pedir('proteina de frango mais barata');
  assert.equal(frango.length, 1);
  assert.equal(frango[0].titulo, 'Proteína mais barata: frango');
  assert.deepEqual(nomes(frango[0]), ['Fígado de Frango Congelado Perdigão 1kg', 'Pé de Frango Congelado 1kg', 'Filé de Peito de Frango Seara 1kg', 'Coxa de Frango Congelada Sadia 1kg']);
  assert.deepEqual(nomes(pedir('proteina do queijo')[0]), ['Queijo Mussarela Fatiado Frimesa 200g'], 'o empanado sabor queijo não é queijo');
  assert.deepEqual(nomes(pedir('whey protein mais barato')[0]), ['Whey Protein Concentrado Integralmedica 900g']);
  assert.deepEqual(nomes(pedir('proteina do arroz mais barata')[0]), ['Arroz Tipo 1 Camil 5kg'], 'quem pede a do arroz recebe a do arroz');
});

test('o que fica de fora: sem carne, vegetal, sem lactose, sem osso', () => {
  const de = (frase) => pedir(frase).flatMap(nomes).join(' | ');
  assert.doesNotMatch(de('proteina mais barata sem carne'), /Frango|Fígado/);
  assert.match(de('proteina mais barata sem carne'), /Ovos.*|Leite/);
  assert.doesNotMatch(de('proteina vegetal mais barata'), /Frango|Ovos|Leite|Queijo|Whey|Iogurte/);
  assert.match(de('proteina mais barata sem lactose'), /Zero Lactose/);
  assert.doesNotMatch(de('proteina mais barata sem lactose'), /Nilza|Mussarela|Iogurte/);
  assert.doesNotMatch(de('proteina mais barata sem osso'), /Coxa|Pé de/);
  assert.equal(pedir('proteina vegetal mais barata')[0].titulo, 'Proteína vegetal mais barata da cidade');
});

test('fibra, carboidrato e caloria: só quem é fonte de verdade', () => {
  assert.ok(pedir('fibra mais barata').flatMap(nomes).includes('Aveia em Flocos Quaker 500g'));
  assert.ok(!pedir('fibra mais barata').flatMap(nomes).includes('Arroz Tipo 1 Camil 5kg'));
  assert.ok(pedir('carboidrato mais barato').flatMap(nomes).includes('Arroz Tipo 1 Camil 5kg'));
  assert.equal(pedir('carboidrato mais barato')[0].titulo.startsWith('Carboidrato mais barato'), true);
});

test('comida que não existe no catálogo: lista vazia, e a busca comum assume', () => {
  assert.deepEqual(pedir('proteina do tofu'), []);
  assert.deepEqual(pedir('proteina de unicornio mais barata'), []);
});

test('digitado errado, a palavra é corrigida pela do catálogo', () => {
  const [g] = pedir('proteina do feijaum mais barata');
  assert.ok(nomes(g).includes('Feijão Preto Vasconcelos 1kg'));
  assert.equal(g.titulo, 'Proteína mais barata: feijão');
});

/** O caminho da tela: a frase como a pessoa escreveu. */
const pelaFrase = (frase, i = ind) => pesquisar(i, lerCriterio(frase, i.tipo));

test('palavra que não é comida nem marca não esvazia a lista, e a resposta diz qual foi', () => {
  const viagem = pelaFrase('proteína barata pra levar na viagem');
  assert.deepEqual([viagem.sobra, viagem.grupos[0].titulo], [['levar', 'viagem'], 'Proteína mais barata da cidade']);
  const unicornio = pelaFrase('proteina de unicornio mais barata');
  assert.deepEqual([unicornio.sobra, nomes(unicornio.grupos[0])[0]], [['unicornio'], 'Feijão Preto Vasconcelos 1kg']);
  const misto = pelaFrase('proteina de feijão cremoso de panela mais barata');
  assert.ok(misto.grupos.flatMap(nomes).every((n) => n.startsWith('Feijão')), 'o que é comida continua valendo');
  assert.deepEqual(pelaFrase('proteina mais barata'), { ...pelaFrase('proteina mais barata'), sobra: [], semTeto: false });
  // tofu é comida que ninguém vende hoje: aí não há o que inventar
  assert.deepEqual(pelaFrase('proteina do tofu mais barata').grupos, []);
});

test('palavra parecida não vira outra: "comprar" não é Copra, e "queijo minas" não é mini', async () => {
  const outras = [
    p('savegnago', 'Mercearia > Açúcar', 'Açúcar Coco Copra 350g', 53.5, { marca: 'Copra' }), p('tenda', 'Mercearia > Doces', 'Amendoim Coberto Dori 500g', 9.99, { marca: 'Dori' }),
    p('tenda', 'Frios > Queijos', 'Queijo Minas Frescal Ipanema 500g', 19.99), p('tenda', 'Frios > Queijos', 'Queijo Mini Vaquinha 100g', 12.9),
    p('atacadao', 'Mercearia > Enlatados', 'Atum Sólido Gomes da Costa Natural 120g', 12.89, { marca: 'Gomes da Costa' }),
  ];
  for (const l of outras) nomeDe.set(l.item, l.nome);
  const i = await indice([...LINHAS, ...outras]);
  for (const frase of ['comprar proteína barata', 'o que comer com mais proteína']) assert.equal(nomes(pelaFrase(frase, i).grupos[0])[0], 'Feijão Preto Vasconcelos 1kg', frase);
  assert.deepEqual(pelaFrase('proteína do queijo minas', i).grupos.flatMap(nomes), ['Queijo Minas Frescal Ipanema 500g']);
  assert.deepEqual(pelaFrase('proteína do atum gomes da costa', i).grupos.flatMap(nomes), ['Atum Sólido Gomes da Costa Natural 120g']);
});

test('preço máximo: só o que cabe; se nada cabe, a lista vem inteira e a resposta diz', () => {
  const ate = pelaFrase('proteína por menos de 7 reais');
  assert.equal(ate.grupos[0].titulo, 'Proteína mais barata da cidade, até R$ 7');
  assert.ok(ate.grupos.every((g) => g.itens.every((x) => x.l.preco <= 7)));
  assert.equal(ate.semTeto, false);
  const nada = pelaFrase('proteína até 1 real');
  assert.deepEqual([nada.semTeto, nada.grupos[0].titulo], [true, 'Proteína mais barata da cidade']);
});

test('duas lojas na mesma frase', () => {
  const { grupos } = pelaFrase('proteína barata no savegnago ou no atacadão');
  assert.equal(grupos[0].titulo, 'Proteína mais barata · Savegnago e Atacadão');
  assert.deepEqual(new Set(grupos.flatMap((g) => g.itens.map((x) => x.l.mercado))), new Set(['savegnago', 'atacadao']));
});

test('em pó, magra e com pouco carboidrato', async () => {
  const outras = [
    p('tenda', 'Bebidas > Lácteas', 'Bebida Láctea Whey Piracanjuba Cacau 250ml', 5.99), p('tenda', S, 'Barra de Proteína Bold Leite 60g', 5.9), p('tenda', S, 'Whey Protein Concentrado Max Titanium 1kg', 94.49),
  ];
  for (const l of outras) nomeDe.set(l.item, l.nome);
  const i = await indice([...LINHAS, ...outras]);
  const [po] = pelaFrase('proteína em pó', i).grupos;
  assert.equal(po.titulo, 'Proteína em pó mais barata da cidade');
  assert.deepEqual(nomes(po), ['Whey Protein Concentrado Max Titanium 1kg', 'Whey Protein Concentrado Integralmedica 900g'], 'barra e bebida pronta não são pó');
  const de = (frase) => pelaFrase(frase, i).grupos.flatMap(nomes).join(' | ');
  assert.doesNotMatch(de('proteína com menos gordura'), /Mussarela|Coxa/);
  assert.match(de('proteína com menos gordura'), /Filé de Peito/);
  assert.doesNotMatch(de('proteína low carb'), /Feijão|Lentilha|Arroz/);
  assert.match(de('proteína low carb'), /Ovos|Filé de Peito/);
});

test('os grupos que a IA devolve viram condições: marca, termos e o que evitar', () => {
  const pela = (...grupos) => rankear(ind, { nutriente: 'proteina', comidas: comidasDaIA(grupos) }).flatMap(nomes);
  assert.deepEqual(pela({ titulo: 'Feijão', marca: null, termos: ['feijao'], evitar: ['carioca'] }), ['Feijão Preto Vasconcelos 1kg', 'Feijão Preto Camil 1kg']);
  assert.deepEqual(pela({ titulo: 'Camil', marca: 'Camil', termos: ['feijao'], evitar: [] }), ['Feijão Preto Camil 1kg']);
  assert.equal(rankear(ind, { nutriente: 'proteina', comidas: comidasDaIA([]) })[0].titulo, 'Proteína mais barata da cidade');
});

test('no modo farmácia só há proteína para comparar', async () => {
  const V = 'Vitaminas e suplementos';
  const linhas = [p('drogariasp', V, 'Whey Protein Concentrado Emana 450g', 72.95), p('drogariasp', V, 'Barra de Proteína Bold Leite 60g', 12.9), p('drogariasp', 'Medicamentos', 'Dipirona 1g 10 Comprimidos', 9.9), p('drogariasp', 'Higiene pessoal', 'Sabonete Leite e Aveia 90g', 3)];
  const f = await indice(linhas, 'farmacia');
  assert.deepEqual(rankear(f, lerCriterio('proteina mais barata', 'farmacia'))[0].itens.map((x) => x.l.item), [linhas[0].item, linhas[1].item]);
  assert.deepEqual(rankear(f, { nutriente: 'fibra' }), []);
});

test('o cartão: por quilo e por grama da proteína, com o preço do cartão', () => {
  const x = pedir('proteina do feijao')[0].itens[0];
  const n = nutriDoCartao(5.99, 'proteina', x.v);
  assert.deepEqual(n, { nutriente: 'proteina', nome: 'proteína', valor: 28.12, un: 'kg', porGrama: 0.0281, gramas: 213, teor: 21.3, base: 'g', comida: 'Feijão preto' });
  assert.equal(nutriDoCartao(11.98, 'proteina', x.v).valor, 56.24, 'o preço do cartão pode ser mais novo que o do índice');
  const k = nutriDoCartao(5.99, 'kcal', pedir('caloria do feijao mais barata')[0].itens[0].v);
  assert.equal(k.un, '1.000 kcal');
  assert.equal(k.porGrama, null);
});

test('"em promoção": só o que está em oferta; se nada está, a lista vem inteira e a resposta diz', async () => {
  const em = LINHAS.map((l) => (/Coxa de Frango|Feijão Carioca/.test(nomeDe.get(l.item)) ? { ...l, anuncia: 1 } : l));
  const i = await indice(em);
  const r = pelaFrase('proteína barata em promoção', i);
  assert.deepEqual(nomes(r.grupos[0]), ['Feijão Carioca 5 Estrelas 1kg', 'Coxa de Frango Congelada Sadia 1kg']);
  assert.equal(r.semOferta, false);
  const nada = pelaFrase('proteína barata em promoção');
  assert.ok(nada.semOferta && nada.grupos.flatMap(nomes).length > 5);
});

test('o jeito que a comida vem: em lata, congelada, de segunda, defumada', async () => {
  const outras = [
    p('savegnago', 'Mercearia > Enlatados', 'Atum Sólido em Óleo Gomes da Costa Lata 170g', 9.9), p('savegnago', 'Mercearia > Enlatados', 'Sardinha com Óleo Coqueiro Lata 125g', 5.9), p('savegnago', 'Mercearia > Enlatados', 'Milho Verde Quero Lata 170g', 3.9),
    p('tenda', 'Peixaria > Congelados', 'Filé de Tilápia Congelado Copacol 400g', 22.9), p('tenda', 'Carnes > Bovinas', 'Acém Bovino em Pedaços 1kg', 29.9), p('tenda', 'Carnes > Bovinas', 'Filé Mignon Bovino 1kg', 79.9),
    p('tenda', 'Carnes > Suínas', 'Lombo Suíno Defumado Sadia 1kg', 45.9), p('tenda', 'Carnes > Suínas', 'Lombo Suíno 1kg', 19.9),
  ];
  for (const l of outras) nomeDe.set(l.item, l.nome);
  const i = await indice([...LINHAS, ...outras]);
  const de = (frase) => pelaFrase(frase, i).grupos.flatMap(nomes);
  assert.deepEqual(de('proteína de peixe em lata').sort(), ['Atum Sólido em Óleo Gomes da Costa Lata 170g', 'Sardinha com Óleo Coqueiro Lata 125g']);
  // o que nenhum cadastro diz não esvazia a lista, e a resposta conta que ficou de fora
  assert.ok(de('proteína de carne de segunda').includes('Acém Bovino em Pedaços 1kg'));
  assert.deepEqual(pelaFrase('proteína de carne de segunda', i).sobra, ['segunda']);
  assert.ok(de('proteína de porco defumado').includes('Lombo Suíno 1kg'));
  assert.ok(de('proteína congelada').includes('Filé de Tilápia Congelado Copacol 400g') && !de('proteína congelada').includes('Atum Sólido em Óleo Gomes da Costa Lata 170g'));
});
