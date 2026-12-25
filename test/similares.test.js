// Os similares mais baratos de quem está na loja com o produto na mão. Os nomes são de produtos de verdade.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarIndice } from '../src/busca.js';
import { extrairGramatura, precoUnitario } from '../src/gramatura.js';
import { precoUnitarioFarmacia, tamanhoFarmacia } from '../src/remedio.js';
import { similares } from '../src/similares.js';

const FONTE = { savegnago: 1, tenda: 3, atacadao: 4, drogariasp: 5, rosario: 6, nissei: 7 };
// o site diz quem fabrica, e é por aí que a regra sabe que "Camil" não descreve o arroz
const MARCAS = ('Tio João|Camil|Biguá|Ypê|Limpol|Pilão|União|Italac|Hellmanns|Colgate|La Violetera|Gallo|Maria|Omo|Gillette|Whiskas|Friskies|Pedigree|'
  + 'Duracell|Rayovac|Pampers|Huggies|Brilhus|Chivas|White Horse|Sadia|Lar|Maguary|Dafruta|Pinho Sol|Urca|Kalipto|Sanol|Coca-Cola|Dolly|Nestlé|'
  + 'Aptamil|Kicaldo|Broto Legal|Pantera|Namorado|Solito|Urbano|Nescau|Batavo|Guarani|Condor|Bettanin|Neve|Mili|Personal|Cisne|Lebre|Caravelas|'
  + 'Colombo|Alto Alegre|Delta|Doce Dia|Catarinense|Lavitan|Nivea|Linea|Queensberry|Molico|Garoto|M&M|Junco|Santepel|Bourbon|Campo Belo|Itambé|Eximia|Paraná|Fiat Lux|'
  + 'Hershey|Elma Chips|Skol|Blue Moon|Del Valle|Natural One|Heinz|Predilecta|Fugini|Tourinho|Tirolez|Galo|Adria|Johnsons|Baruel|Intimus|o.b.|Quero|Daucy|'
  + 'Marba|Perdigão|Sanremo|Pleion|Principia|Ferrofacil|Flexitrex|Malvatrikids|Skala|Acnase|Best Roll|Tena|Bigfral').split('|');
let item = 0;
/** Um produto do catálogo: ["nome", preço, { c, mercado, p, disp }]. */
function produto(tipo, [nome, preco, { c, mercado, p, disp = 1 } = {}]) {
  const loja = mercado ?? (tipo === 'farmacia' ? 'drogariasp' : 'tenda');
  const u = tipo === 'farmacia' ? precoUnitarioFarmacia(preco, tamanhoFarmacia(nome)) : precoUnitario(preco, extrairGramatura(nome));
  return {
    fonte: FONTE[loja], item: ++item, mercado: loja, nome, marca: MARCAS.find((m) => nome.includes(m)) ?? null, categoria: c, preco,
    unit: u?.valor ?? null, un: u?.un ?? null, ordem: 0, oferta: 0, disp, p: p ?? item,
  };
}
/** Os similares do primeiro produto, com a pessoa na loja dele: { aqui, fora } em nomes, economia em porcento. */
function achar(tipo, c, naMao, ...outros) {
  const produtos = [naMao, ...outros].map(([nome, preco, o]) => produto(tipo, [nome, preco, { c, ...o }]));
  const indice = montarIndice(produtos, tipo);
  const r = similares(indice, indice.linhas[0], { mercado: produtos[0].mercado });
  const nomes = (xs) => xs.map(({ l }) => produtos.find((x) => x.item === l.item).nome);
  return { aqui: nomes(r.aqui), fora: nomes(r.fora), economia: r.aqui.map((x) => Math.round(x.economia * 100)), remedio: r.remedio };
}
const troca = (tipo, c, a, b) => assert.deepEqual(achar(tipo, c, [a, 20], [b, 14]).aqui, [b], `${b} serve no lugar de ${a}`);
const naoTroca = (tipo, c, a, b) => assert.deepEqual(achar(tipo, c, [a, 20], [b, 14]).aqui, [], `${b} não serve no lugar de ${a}`);
const mercado = { troca: (...x) => troca('mercado', ...x), naoTroca: (...x) => naoTroca('mercado', ...x) };
const farmacia = { troca: (...x) => troca('farmacia', ...x), naoTroca: (...x) => naoTroca('farmacia', ...x) };
// a Drogaria São Paulo arquiva o remédio pela substância, e é daí que sai o vocabulário
const remedio = (substancia) => `Medicamentos > ${substancia}`;

// ---------- mercado ----------

test('outra marca do mesmo produto serve, com a economia por quilo e do mais barato ao mais caro', () => {
  const r = achar('mercado', 'mercearia', ['Arroz Tipo 1 Tio João 5kg', 30],
    ['Arroz Agulhinha Tipo 1 Camil 5kg', 27], ['Arroz Branco Tipo 1 Biguá 5kg', 24]);
  assert.deepEqual(r, { aqui: ['Arroz Branco Tipo 1 Biguá 5kg', 'Arroz Agulhinha Tipo 1 Camil 5kg'], fora: [], economia: [20, 10], remedio: false });
  mercado.troca('limpeza', 'Detergente Líquido Ypê Neutro 500ml', 'Detergente Líquido Limpol Neutro 500ml');
  mercado.troca('mercearia', 'Café Pilão Tradicional 500g', 'Café Torrado e Moído Tradicional União 500g');
});

test('a palavra que muda o que ele é desfaz a troca', () => {
  mercado.naoTroca('mercearia', 'Arroz Tipo 1 Camil 1kg', 'Arroz Integral Tipo 1 Camil 1kg');
  mercado.naoTroca('mercearia', 'Leite Longa Vida Integral Italac 1L', 'Leite Longa Vida Desnatado Italac 1L');
  mercado.naoTroca('mercearia', 'Leite Integral Italac 1L', 'Leite Integral Zero Lactose Italac 1L');
  mercado.naoTroca('mercearia', 'Maionese Hellmanns 500g', 'Maionese Light Hellmanns 500g');
  mercado.naoTroca('mercearia', 'Café Pilão 500g', 'Café Descafeinado Pilão 500g');
  mercado.naoTroca('higiene', 'Creme Dental Colgate 90g', 'Creme Dental Infantil Colgate 90g');
  mercado.naoTroca('mercearia', 'Ameixa Seca Com Caroço La Violetera 200g', 'Ameixa Seca Sem Caroço La Violetera 200g');
  mercado.naoTroca('mercearia', 'Azeitona Verde Com Caroço La Violetera 500g', 'Azeitona Verde Sem Caroço Campo Belo 500g');
});

test('a marca que diz o que ele é (sem açúcar, desnatado, confeito) vale mesmo com o nome calado', () => {
  mercado.naoTroca('mercearia', 'Geleia Linea Morango 230g', 'Geleia Queensberry Morango 230g');
  mercado.naoTroca('laticinios', 'Iogurte Molico Morango 850g', 'Iogurte Batavo Morango 850g');
  mercado.naoTroca('mercearia', 'Chocolate ao Leite Garoto 80g', 'Chocolate M&M\'s ao Leite 80g');
  mercado.troca('mercearia', 'Leite Longa Vida Desnatado Molico 1L', 'Leite Longa Vida Desnatado Italac 1L');
});

test('a linha que é um produto só dela (Kit Kat, Ruffles, Blue Moon) não vira a barra, o palito nem a pilsen', () => {
  mercado.naoTroca('mercearia', 'Chocolate Kit Kat Nestlé ao Leite 41,5g', 'Chocolate Garoto ao Leite 40g');
  mercado.troca('mercearia', 'Chocolate Hershey ao Leite 82g', 'Chocolate Garoto ao Leite 80g');
  mercado.naoTroca('mercearia', 'Salgadinho Elma Chips Ruffles Churrasco 115g', 'Salgadinho Elma Chips Fandangos Churrasco 115g');
  mercado.naoTroca('mercearia', "Salgadinho Elma Chips Lay's Clássica 115g", 'Salgadinho Elma Chips Stiksy 115g');
  mercado.naoTroca('mercearia', 'Cereal Matinal Nescau Nestlé 270g', 'Cereal Matinal Snow Flakes Nestlé 270g');
  mercado.naoTroca('bebidas', 'Cerveja Blue Moon Lata 350ml', 'Cerveja Skol Pilsen Lata 350ml');
});

test('o suco não é a bebida com suco, nem o pote de maionese, a caixa de sachês', () => {
  mercado.naoTroca('bebidas', 'Suco Natural One Uva 1L', 'Bebida com Suco Maguary Uva 1L');
  mercado.troca('bebidas', 'Bebida com Suco Del Valle Uva 1L', 'Bebida com Suco Maguary Uva 1L');
  mercado.naoTroca('mercearia', 'Maionese Heinz Tradicional 1kg', 'Maionese Tradicional Predilecta Sachê 7g 144 Unidades');
});

test('o tipo que só um dos nomes diz (sem tampa, 2 em 1, a fórmula CH-03, a cor, o roll-on) desfaz a troca', () => {
  mercado.naoTroca('bazar', 'Caixa Organizadora Pleion Com Tampa 5L', 'Caixa Organizadora Pleion Sem Tampa 5L');
  mercado.naoTroca('higiene', 'Shampoo Skala Anticaspa 2 em 1 325ml', 'Shampoo Palmolive Anticaspa 325ml');
  mercado.naoTroca('higiene', 'Absorvente Interno Intimus Super 8 un', 'Absorvente Interno o.b. 8 un');
  farmacia.naoTroca('Pele > Hidratante', 'Creme Hidratante Principia CH-03 250g', 'Creme Hidratante Principia CH-02 250g');
  farmacia.naoTroca('Pele > Protetor solar', 'Protetor Solar Facial Nivea FPS 50 Cor 20 50g', 'Protetor Solar Facial Nivea FPS 50 Cor 7 50g');
  farmacia.naoTroca('Cabelos > Acessórios Cabelos', 'Elástico Ricca Sem Metal 15mm 10 unidades', 'Elástico Ricca Sem Metal 2mm 12 unidades');
  // de 50 ml é o roll-on, mesmo quando o nome não diz
  assert.deepEqual(achar('mercado', 'higiene', ['Desodorante Masculino Rexona Active Dry 50ml', 12], ['Desodorante Masculino Rexona Active Dry 150ml', 19]).aqui, []);
});

test('o jeito de escrever não esconde o similar: N8, marca no singular, no vapor', () => {
  mercado.troca('mercearia', 'Macarrão Sêmola Galo 500g Espaguete N8', 'Macarrão com Ovos Adria Espaguete 500g');
  mercado.troca('laticinios', 'Manteiga com Sal Tirolez 200g', 'Manteiga com Sal Tourinhos 200g');
  mercado.troca('mercearia', 'Milho Verde no Vapor Predilecta 170g', 'Milho Verde Fugini 170g');
  // a marca é "Johnsons" num site, e o outro não diz marca nenhuma
  const r = achar('farmacia', 'Mãe e Bebê > Banho', ["Shampoo Johnson's Baby Glicerina 400ml", 37, { mercado: 'nissei' }], ['Shampoo Johnsons Baby Glicerina 750ml', 39]);
  assert.deepEqual(r.fora, ['Shampoo Johnsons Baby Glicerina 750ml']);
});

test('outro produto de nome parecido não entra', () => {
  mercado.naoTroca('mercearia', 'Café Torrado e Moído Pilão 200g', 'Café Solúvel Pilão 200g');
  mercado.naoTroca('mercearia', 'Azeite de Oliva Extra Virgem Gallo 500ml', 'Óleo Composto Soja e Oliva Maria 500ml');
  mercado.naoTroca('mercearia', 'Café em Cápsula Nespresso Intenso 10 un', 'Café em Cápsula Dolce Gusto Intenso 10 un');
  mercado.naoTroca('limpeza', 'Sabão em Pó Omo 1kg', 'Sabão Líquido Omo 1L');
  mercado.naoTroca('higiene', 'Aparelho de Barbear Gillette Mach3 2 un', 'Carga Refil para Aparelho de Barbear Gillette Mach3 2 un');
});

test('na ração, o bicho e a idade são os mesmos', () => {
  mercado.troca('pet', 'Ração para Gatos Whiskas Carne 1kg', 'Ração para Gatos Adultos Friskies Carne 1kg');
  mercado.naoTroca('pet', 'Ração para Gatos Whiskas Carne 1kg', 'Ração para Cães Pedigree Carne 1kg');
  mercado.naoTroca('pet', 'Ração para Cães Filhotes Pedigree Carne 1kg', 'Ração para Cães Adultos Pedigree Carne 1kg');
});

test('a pilha, a fralda, o pote e o whisky têm a medida deles', () => {
  mercado.naoTroca('bazar', 'Pilha Alcalina Duracell AA 4 un', 'Pilha Alcalina Rayovac AAA 4 un');
  mercado.troca('bebe', 'Fralda Descartável Pampers XG 30 un', 'Fralda Descartável Huggies XG 30 un');
  mercado.naoTroca('bebe', 'Fralda Descartável Pampers XG 30 un', 'Fralda Descartável Huggies M 30 un');
  mercado.naoTroca('bebe', 'Fralda Descartável Pampers XG 30 un', 'Fralda Descartável Huggies 30 un');
  mercado.naoTroca('bebe', 'Fralda para Água Pampers Splashers XG 10 un', 'Fralda Descartável Huggies XG 10 un');
  mercado.naoTroca('bazar', 'Guardanapo de Papel Santepel 32x30cm 50 un', 'Guardanapo de Papel Bourbon 18x20cm 50 un');
  mercado.naoTroca('bazar', 'Balão Metalizado Junco Dourado Nº 5 un', 'Balão Metalizado Junco Dourado Nº 7 un');
  mercado.naoTroca('limpeza', 'Saco de Lixo Brilhus Preto 110L 50 un', 'Saco de Lixo Brilhus Preto 50L 50 un');
  mercado.naoTroca('bebidas', 'Whisky Escocês Chivas 12 Anos 1L', 'Whisky Escocês White Horse 8 Anos 1L');
});

test('a carne resfriada não é a congelada', () => {
  mercado.troca('carnes', 'Filé de Peito de Frango Congelado Sadia 1kg', 'Filé de Peito de Frango Congelado Lar 1kg');
  mercado.naoTroca('carnes', 'Filé de Peito de Frango Resfriado Sadia 1kg', 'Filé de Peito de Frango Congelado Lar 1kg');
  mercado.naoTroca('mercearia', 'Milho Verde Congelado Daucy 300g', 'Milho Verde Quero Lata 300g');
  mercado.naoTroca('mercearia', 'Milho Verde Quero Lata 800g', 'Milho Verde Bandeja 800g');
});

test('o sabor faz do produto outra compra; o cheiro do amaciante, não, mas o mesmo cheiro vem antes', () => {
  mercado.naoTroca('mercearia', 'Suco Concentrado Maguary Goiaba 500ml', 'Suco Concentrado Dafruta Uva 500ml');
  mercado.troca('limpeza', 'Desinfetante Pinho Sol Floral 1L', 'Desinfetante Urca Lavanda 1L');
  const r = achar('mercado', 'limpeza', ['Desinfetante Kalipto Lavanda 2L', 12], ['Desinfetante Urca Floral 2L', 6], ['Desinfetante Sanol Lavanda 2L', 8]);
  assert.deepEqual(r.aqui, ['Desinfetante Sanol Lavanda 2L']);
});

test('o refrigerante que não diz o sabor só troca com o da mesma marca', () => {
  const r = achar('mercado', 'bebidas', ['Refrigerante Coca-Cola 600ml', 6],
    ['Refrigerante Coca-Cola 1,5L', 9], ['Refrigerante Dolly 600ml', 3]);
  assert.deepEqual(r.aqui, ['Refrigerante Coca-Cola 1,5L']);
});

test('leite de bebê nunca tem similar, nem no mercado nem na farmácia', () => {
  mercado.naoTroca('bebe', 'Fórmula Infantil Nan Comfor 1 800g', 'Fórmula Infantil Nestogeno 1 800g');
  farmacia.naoTroca('Mãe e Bebê > Leites', 'Fórmula Infantil Aptamil Premium 1 800g', 'Fórmula Infantil Aptamil 1 800g');
  farmacia.naoTroca('Mãe e Bebê > Leites', 'Aptamil 1 800g', 'Aptamil 1 400g');
  mercado.naoTroca('bebe', 'Leite em Pó Aptamil 800g', 'Leite em Pó Itambé 800g');
});

test('os do mesmo tamanho têm lugar antes na lista; de três vezes para cima, nada', () => {
  const r = achar('mercado', 'mercearia', ['Feijão Carioca Kicaldo 1kg', 10],
    ['Feijão Carioca Camil 1kg', 9], ['Feijão Carioca Broto Legal 2kg', 14], ['Feijão Carioca Pantera 5kg', 25]);
  assert.deepEqual(r.aqui, ['Feijão Carioca Broto Legal 2kg', 'Feijão Carioca Camil 1kg']);
  const cheia = achar('mercado', 'mercearia', ['Feijão Carioca Kicaldo 1kg', 10], ['Feijão Carioca Broto Legal 2kg', 14],
    ...['Camil', 'Pantera', 'Namorado', 'Solito', 'Urbano'].map((m) => [`Feijão Carioca ${m} 1kg`, 9]));
  assert.equal(cheia.aqui.length, 5);
  assert.ok(!cheia.aqui.includes('Feijão Carioca Broto Legal 2kg'), 'o de 2 kg só completa a lista');
});

test('o mesmo produto em outro tamanho serve quando sai mais barato por quilo', () => {
  const r = achar('mercado', 'mercearia', ['Achocolatado em Pó Nescau 400g', 10], ['Achocolatado em Pó Nescau 800g', 16]);
  assert.deepEqual([r.aqui, r.economia], [['Achocolatado em Pó Nescau 800g'], [20]]);
});

test('iogurte em ml e em gramas se comparam; diferença de centavos e barato demais não contam', () => {
  mercado.troca('laticinios', 'Iogurte Natural Nestlé 170g', 'Iogurte Natural Batavo 170ml');
  const uma = (preco) => achar('mercado', 'mercearia', ['Açúcar Refinado União 1kg', 6], ['Açúcar Refinado Guarani 1kg', preco]).aqui.length;
  assert.deepEqual([uma(5.9), uma(5), uma(1.9)], [0, 1, 0]);
});

test('sem medida nos dois, compara o preço da mesma embalagem', () => {
  mercado.troca('bazar', 'Escova Sanitária Condor com Suporte', 'Escova Sanitária Bettanin com Suporte');
  mercado.naoTroca('bazar', 'Fósforo Longo Paraná Caixa', 'Fósforo Longo Fiat Lux Pacote');
  mercado.naoTroca('frios', 'Mortadela Tradicional Marba Peça', 'Mortadela Tradicional Perdigão Peça');
});

test('o papel higiênico se compara por metro, não por rolo', () => {
  const r = achar('mercado', 'higiene', ['Papel Higiênico Neve Folha Dupla 30m 12 un', 24],
    ['Papel Higiênico Mili Folha Dupla 20m 12 un', 18], ['Papel Higiênico Personal Folha Dupla 30m 12 un', 18]);
  assert.deepEqual([r.aqui, r.economia], [['Papel Higiênico Personal Folha Dupla 30m 12 un'], [25]]);
  const rolao = achar('mercado', 'higiene', ['Papel Higiênico Neve Folha Simples 30m 12 un', 24], ['Papel Higiênico Best Roll Folha Simples 300m 8 un', 73]);
  assert.deepEqual(rolao.aqui, [], 'o rolo de 300 m não serve no banheiro de casa');
});

test('o esgotado não aparece, nem o mesmo produto em outra loja, nem o mesmo duas vezes', () => {
  assert.deepEqual(achar('mercado', 'mercearia', ['Sal Refinado Cisne 1kg', 4], ['Sal Refinado Lebre 1kg', 3, { disp: 0 }]).aqui, []);
  const r = achar('mercado', 'mercearia', ['Sal Refinado Cisne 1kg', 4, { p: 1 }], ['Sal Refinado Cisne 1kg', 3, { p: 1, mercado: 'savegnago' }],
    ['Sal Refinado Lebre 1kg', 3, { p: 2 }], ['Sal Refinado Lebre 1000g', 3.2, { p: 3 }], ['Sal Refinado Lebre 1kg', 2.5, { p: 2, mercado: 'atacadao' }]);
  assert.deepEqual(r.aqui, ['Sal Refinado Lebre 1kg']);
});

test('o que já está em "aqui" aparece em "fora" se lá custa menos ainda', () => {
  const r = achar('mercado', 'mercearia', ['Sal Refinado Cisne 1kg', 4], ['Sal Refinado Lebre 1kg', 3, { p: 2 }],
    ['Sal Refinado Lebre 1kg', 2, { p: 2, mercado: 'atacadao' }], ['Sal Refinado Lebre 1kg', 3, { p: 2, mercado: 'savegnago' }]);
  assert.deepEqual([r.aqui, r.fora], [['Sal Refinado Lebre 1kg'], ['Sal Refinado Lebre 1kg']]);
});

test('de fora, só o que ganha do melhor daqui, e no máximo três', () => {
  const fora = (nome, preco) => [`Açúcar Cristal ${nome} 1kg`, preco, { mercado: 'atacadao' }];
  const r = achar('mercado', 'mercearia', ['Açúcar Cristal União 1kg', 6], ['Açúcar Cristal Guarani 1kg', 5],
    fora('Caravelas', 5.2), fora('Colombo', 4.8), fora('Alto Alegre', 4.6), fora('Delta', 4.4), fora('Doce Dia', 4.2));
  assert.deepEqual(r.aqui, ['Açúcar Cristal Guarani 1kg']);
  assert.deepEqual(achar('mercado', 'mercearia', ['Açúcar Cristal União 1kg', 6], ['Açúcar Cristal Guarani 1kg', 5], fora('Caravelas', 5.2)).fora, []);
  assert.deepEqual(r.fora, ['Açúcar Cristal Doce Dia 1kg', 'Açúcar Cristal Delta 1kg', 'Açúcar Cristal Alto Alegre 1kg']);
});

// ---------- farmácia ----------

test('remédio troca por outro de mesma substância, dose e forma, e avisa que é remédio', () => {
  const r = achar('farmacia', remedio('Dipirona'), ['Novalgina Dipirona 1g 10 Comprimidos', 23], ['Dipirona Monoidratada 1g Genérico Cimed 10 Comprimidos', 10],
    ['Dipirona Monoidratada 500mg Genérico Cimed 10 Comprimidos', 4], ['Dipirona Sódica 500mg/ml Genérico Medley 20ml Gotas', 9]);
  assert.deepEqual([r.aqui, r.remedio], [['Dipirona Monoidratada 1g Genérico Cimed 10 Comprimidos'], true]);
});

test('o genérico pode custar um décimo da marca', () => {
  const r = achar('farmacia', remedio('Rosuvastatina Cálcica'), ['Crestor Rosuvastatina Cálcica 10mg 30 Comprimidos', 258],
    ['Rosuvastatina Cálcica 10mg Genérico EMS 30 Comprimidos', 20]);
  assert.deepEqual(r.economia, [92]);
});

test('uma substância a mais é outro remédio', () => {
  farmacia.naoTroca(remedio('Losartana Potássica'), 'Losartana Potássica 50mg 30 Comprimidos', 'Losartana Potássica 50mg + Hidroclorotiazida 12,5mg 30 Comprimidos');
  farmacia.troca(remedio('Losartana Potássica Hidroclorotiazida'), 'Losartana Potássica 50mg + Hidroclorotiazida 12,5mg Genérico EMS 30 Comprimidos',
    'Losartana Potássica 50mg + Hidroclorotiazida 12,5mg Genérico Medley 30 Comprimidos');
});

test('liberação prolongada não é a comum, nem o XL é o SR, nem o que se desfaz na boca é o de engolir', () => {
  farmacia.naoTroca(remedio('Cloridrato de Metformina'), 'Glifage XR Cloridrato de Metformina 500mg 30 Comprimidos',
    'Cloridrato de Metformina 500mg Genérico Teuto 30 Comprimidos');
  farmacia.naoTroca(remedio('Cloridrato de Bupropiona'), 'Wellbutrin XL Cloridrato de Bupropiona 150mg 30 Comprimidos',
    'Cloridrato de Bupropiona 150mg Genérico EMS 30 Comprimidos de Liberação Prolongada');
  farmacia.naoTroca(remedio('Cloridrato de Ondansetrona'), 'Vonau Flash Cloridrato de Ondansetrona 8mg 10 Comprimidos',
    'Cloridrato de Ondansetrona 8mg Genérico EMS 10 Comprimidos');
});

test('o sal que muda o remédio não se troca', () => {
  farmacia.naoTroca(remedio('Diclofenaco'), 'Diclofenaco Potássico 50mg 20 Comprimidos', 'Diclofenaco Sódico 50mg 20 Comprimidos');
  farmacia.naoTroca(remedio('Estradiol'), 'Natifa Estradiol 1mg 28 Comprimidos', 'Primogyna Valerato de Estradiol 1mg 28 Comprimidos');
  const r = achar('farmacia', remedio('Estradiol'), ['Natifa 1mg 28 Comprimidos', 60], ['Primogyna 1mg 28 Comprimidos', 50],
    ['Primogyna Valerato de Estradiol 1mg 28 Drágeas', 62], ['Natifa Estradiol 1mg 28 Comprimidos', 61]);
  assert.deepEqual(r.aqui, [], 'a Primogyna que não diz o sal é a mesma da caixa ao lado, que diz');
  farmacia.troca(remedio('Losartana Potássica'), 'Losartana 50mg 30 Comprimidos', 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos');
});

test('o creme ginecológico não serve na pele, mesmo quando só os aplicadores ou a prateleira dizem que é', () => {
  const pele = 'Vodol Nitrato de Miconazol 20mg/g Creme Dermatológico 28g';
  farmacia.naoTroca(remedio('Nitrato de Miconazol'), pele, 'Nitrato de Miconazol 20mg/g Genérico Prati 80g Creme + 14 Aplicadores');
  const r = achar('farmacia', remedio('Nitrato de Miconazol'), [pele, 20], ['Nitrato de Miconazol 20mg/g Creme 40g', 10, { c: 'Medicamentos > Ginecológico' }]);
  assert.deepEqual(r.aqui, []);
  farmacia.troca(remedio('Nitrato de Miconazol'), pele, 'Nitrato de Miconazol 20mg/g Genérico Cimed 28g Creme');
});

test('o comprimido com gosto não é o de engolir, nem o solúvel, nem o xarope sem açúcar, o comum', () => {
  farmacia.naoTroca(remedio('Cloridrato de Ondansetrona'), 'Listo Cloridrato de Ondansetrona 8mg Morango 10 Comprimidos',
    'Cloridrato de Ondansetrona 8mg Genérico EMS 10 Comprimidos');
  farmacia.naoTroca(remedio('Cloridrato de Ambroxol'), 'Cloridrato de Ambroxol 6mg/ml Genérico EMS Xarope Sem Açúcar 120ml',
    'Cloridrato de Ambroxol 6mg/ml Genérico Cimed Xarope 120ml');
  farmacia.naoTroca(remedio('Diclofenaco'), 'Cataflam Diclofenaco Potássico 50mg 20 Drágeas', 'Cataflam Diclofenaco Potássico 50mg 20 Comprimidos Solúveis');
});

test('o pó para suspensão se compara pelo frasco: a dose é a do frasco inteiro, com mais ou menos água', () => {
  const r = achar('farmacia', remedio('Azitromicina'), ['Azitromicina 900mg Genérico EMS 22,5ml Suspensão Oral', 100],
    ['Azitromicina 900mg Genérico Eurofarma 12ml Suspensão Oral', 45]);
  assert.deepEqual(r.economia, [55]);
});

test('a pílula de 21 não se troca pela de 28, mas a caixa de três cartelas serve', () => {
  farmacia.naoTroca(remedio('Desogestrel Etinilestradiol'), 'Desogestrel 150mcg + Etinilestradiol 20mcg 21 Comprimidos',
    'Mercilon Conti Desogestrel 150mcg + Etinilestradiol 20mcg 28 Comprimidos');
  const r = achar('farmacia', remedio('Gestodeno Etinilestradiol'), ['Gestodeno 75mcg + Etinilestradiol 20mcg Genérico EMS 21 Comprimidos', 40],
    ['Gestodeno 75mcg + Etinilestradiol 20mcg Genérico EMS 63 Comprimidos', 90]);
  assert.deepEqual(r.economia, [25]);
});

test('a marca que tem o sublingual e não diz qual é este fica sem troca', () => {
  const r = achar('farmacia', remedio('Trometamol Cetorolaco'), ['Deocil Trometamol Cetorolaco 10mg 10 Comprimidos', 40],
    ['Trometamol Cetorolaco 10mg Genérico EMS 10 Comprimidos', 20], ['Deocil SL Trometamol Cetorolaco 10mg 10 Comprimidos Sublinguais', 25]);
  assert.deepEqual(r.aqui, []);
});

test('sem saber a dose, a conta ou a substância, a lista fica vazia', () => {
  farmacia.naoTroca(remedio('Losartana Potássica'), 'Losartana Potássica 30 Comprimidos', 'Losartana Potássica 50mg 30 Comprimidos');
  farmacia.naoTroca(remedio('Cloridrato de Metformina'), 'Glifage XR Cloridrato de Metformina 500mg 30 Comprimidos',
    'Kit Glifage XR Cloridrato de Metformina 500mg 30 Comprimidos 3 Unidades');
  farmacia.naoTroca(remedio('Clormadinona Etinilestradiol'), 'Amora Clormadinona 2mg + Etinilestradiol 0,02mg 28 Comprimidos',
    'Belarina Clormadinona 2mg + Etinilestradiol 0,02mg 24 + 4 Comprimidos');
  const kit = 'Lansoprazol 30mg + Claritromicina 500mg + Amoxicilina 500mg';
  farmacia.naoTroca(remedio('Lansoprazol Claritromicina Amoxicilina'), `Pyloripac IBP ${kit} 28 Cápsulas`, `Pyloripac ${kit} 42 Cápsulas + 14 Comprimidos`);
  farmacia.naoTroca(remedio('Etinilestradiol Gestodeno'), 'Allestra 30 Gestodeno 75mcg + Etinilestradiol 20mcg 63 Comprimidos', // é a de 30, com a dose digitada errado
    'Tamisa 20 Gestodeno 75mcg + Etinilestradiol 20mcg 63 Comprimidos');
  farmacia.naoTroca(remedio('Fitoterápicos'), 'Calmante Pasalix 50mg 30 Comprimidos', 'Laxante Tamarine 50mg 30 Comprimidos');
});

test('vitamina: a mesma, com a mesma dose', () => {
  const c = 'Vitaminas e Suplementos > Vitaminas';
  farmacia.troca(c, 'Ômega 3 Catarinense 1000mg 60 Cápsulas', 'Ômega 3 Lavitan 1000mg 60 Cápsulas');
  farmacia.naoTroca(c, 'Vitamina D 2.000UI 30 Cápsulas', 'Vitamina D 1.000UI 30 Cápsulas');
  farmacia.naoTroca(c, 'Vitamina D 400UI 30 Cápsulas', 'Vitamina E 400UI 30 Cápsulas');
  farmacia.naoTroca(c, 'Ômega 3-6-9 Catarinense 1000mg 60 Cápsulas', 'Ômega 3 Lavitan 1000mg 60 Cápsulas');
  farmacia.naoTroca(c, 'Eximia Fortalize S 30 Comprimidos', 'Eximia Fortalize 60 Comprimidos');
  farmacia.naoTroca(c, 'Suplemento Alimentar Ferrofacil 30 Cápsulas', 'Suplemento Alimentar Flexitrex 30 Cápsulas');
  farmacia.naoTroca(c, 'Suplemento Alimentar 50+ Mulher Lavitan 60 Comprimidos', 'Suplemento Alimentar Mulher Lavitan 90 Comprimidos');
  farmacia.naoTroca(c, 'Colágeno Tipo 2 Flexitrex 60 Cápsulas', 'Lavitan Colágeno 60 Cápsulas');
});

test('na higiene da farmácia vale a regra do mercado, e o fator do protetor é o mesmo', () => {
  const r = achar('farmacia', 'Higiene pessoal > Creme dental', ['Creme Dental Colgate Total Whitening 90g', 12], ['Creme Dental Colgate Total Whitening 140g', 15]);
  assert.deepEqual([r.aqui, r.remedio], [['Creme Dental Colgate Total Whitening 140g'], false]);
  farmacia.naoTroca('Pele > Protetor solar', 'Protetor Solar Nivea FPS 50 200ml', 'Protetor Solar Nivea FPS 30 200ml');
  farmacia.naoTroca('Pele > Protetor solar', 'Protetor Solar Nivea Bronzer FPS30 120g', 'Protetor Solar Nivea Bronzer FPS8 200g');
  farmacia.naoTroca('Higiene pessoal > Creme dental', 'Gel Dental Malvatrikids 70g', 'Creme Dental Colgate 90g');
  farmacia.naoTroca('Pele > Tratamento', 'Acnase Creme 25g', 'Creme Nivea 29g');
});
