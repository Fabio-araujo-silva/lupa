// O produto escolhido a dedo num mercado, procurado nos outros: o que pode e o que nunca pode ocupar o lugar dele.
// Os nomes são de produtos de verdade; os casos "nada" já foram parar no carrinho de alguém.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equivalentes, soPeloNome } from '../src/equivalentes.js';
import { extrairGramatura, precoUnitario } from '../src/gramatura.js';
import { normalizar } from '../src/texto.js';

let n = 0;
const linha = (nome, { preco = 10, marca = '', c = 'mercearia', p = null, mercado = 'tenda' } = {}) => {
  const u = precoUnitario(preco, extrairGramatura(nome));
  return { fonte: mercado === 'tenda' ? 3 : 1, item: ++n, mercado, nome, n: normalizar(nome), m: normalizar(marca), c: normalizar(c), k: 'x', p, disp: 1, preco, unit: u?.valor ?? null, un: u?.un ?? null, oferta: 0 };
};
const indice = (linhas) => ({ linhas, marcas: new Map(linhas.filter((l) => l.m).map((l) => [l.m, 1])) });
/** Os nomes que servem no lugar de `fixa`, o melhor primeiro. Cada um é "nome" ou ["nome", { marca, c, p, preco }]. */
const noLugarDe = (fixa, outros) => {
  const f = linha(...[fixa].flat());
  const ls = outros.map((o) => linha(...[o].flat()));
  return (equivalentes(indice([f, ...ls]), f).get('tenda') ?? []).map((l) => l.nome);
};
const serve = (a, b, o) => assert.deepEqual(noLugarDe([a, o], [[b, o]]), [b], `${b} serve no lugar de ${a}`);
const naoServe = (a, b, o) => assert.deepEqual(noLugarDe([a, o], [[b, o]]), [], `${b} não serve no lugar de ${a}`);

test('o tipo do produto não muda', () => {
  const c = 'limpeza';
  naoServe('Garrafa Plástica SanRemo', 'Luva Plástica Descartável 100 un', { c });
  naoServe('Pneu Dunlop Aro 14', 'Limpa Pneu Luxcar 500ml', { c });
  naoServe('Ducha Fame Evidence 127v', 'Resistência Hydra Minha Ducha', { c });
  naoServe('Pudim Dr. Oetker Baunilha 50g', 'Essência de Baunilha Dr. Oetker 30ml', { marca: 'Dr. Oetker' });
  naoServe('Shampoo Pantene Diamond Glow 200ml', 'Máscara Capilar Pantene Pro-V Diamond Glow 270ml', { c: 'higiene', marca: 'Pantene' });
  naoServe('Gelatina em pó Royal limão 25g', 'Bala de Gelatina Framboesa Dori 30g');
  naoServe('Pipoca Doce Caramelo Pop Up 50g', 'Tempero Sazón Pipoca Manteiga 60g');
  naoServe('Chocolate em Pó Dona Jura 70% Cacau 200g', 'Barra de Chocolate Nestlé Classic ao Leite 150g');
});

test('o ingrediente não é o produto, nem o sabor é o tipo', () => {
  naoServe('Leite de Coco Ducoco 200ml', 'Biscoito Leite Maltado e Coco Piraquê 132g');
  naoServe('Pão de Mel Bolamel 75g', 'Mel Silvestre Nosso Mel 220g');
  naoServe('Polvilho Doce Siamar 500g', 'Biscoito de Polvilho Cassini 200g');
  naoServe('Chocolate Bel Moranguete 450g', 'Biscoito Bauducco Chocolate 335g');
  naoServe('Molho para Hambúrguer Big Bob 200g', 'Hambúrguer Misto Sabor Picanha 180g');
  naoServe('Licor Espanhol 43 Horchata 700ml', 'Vinho Espanhol Tinto Seco 750ml', { c: 'bebidas' });
  serve('Suco Soja Ades Uva 1L', 'Bebida de Soja Ades Uva 1L', { c: 'bebidas', marca: 'Ades' });
});

test('o nome que começa pela marca diz o tipo depois dela', () => {
  // o catálogo ensina: "chocolate" é tipo porque abre o nome de muitos produtos
  const abrem = 'abcdefgh'.split('').map((x) => [`Chocolate ${x}${x}${x} 90g`, { mercado: 'savegnago' }]);
  const cafe = ['Neugebauer Barra de Chocolate 1891 Café 90g', { marca: 'Neugebauer' }];
  assert.deepEqual(noLugarDe('Café Caboclo Tradicional 250g', [...abrem, cafe]), []);
  assert.deepEqual(noLugarDe(['Chocolate Arcor ao Leite 80g', { marca: 'Arcor' }], [...abrem, cafe]), [cafe[0]]);
  const n = { c: 'higiene', marca: 'Nivea' };
  serve('Nivea Men Desodorante Aerossol 150ml', 'Desodorante Aerossol Nivea Men 150ml', n);
  naoServe('Nivea Men Desodorante Aerossol 150ml', 'Shampoo Nivea Men 200ml', n);
  serve('Sapólio Cremoso Radium Cloro 300ml', 'Sapólio Radium Cremoso Limão 300ml', { c: 'limpeza', marca: 'Sapólio Radium' }); // aqui o tipo está na marca
  naoServe('Finish Secante para Lava-Louças 250ml', 'Lava-Louças Líquido Maçã Ypê 500ml', { c: 'limpeza', marca: 'Finish' });
});

test('palavra que não diz nada sozinha pede a seguinte', () => {
  const c = 'casa';
  naoServe('Papel Chamex A4 Laser 75g 500 folhas', 'Papel Higiênico Personal Folha Dupla 12 rolos', { c, marca: 'Chamex' });
  serve('Papel Chamex A4 Laser 75g 500 folhas', 'Papel Sulfite Report A4 75g 500 folhas', { c, marca: 'Chamex' });
  naoServe('Creme Io-Iô Mix Duo 41,9g', 'Creme Crocante Ovomaltine 100g');
  naoServe('Mousse Nestlé Suflair 500g', 'Mousse de Maracujá Batavo 400g', { marca: 'Nestlé' });
  naoServe('Suplemento Alimentar Max Creatina 150g', 'Suplemento Alimentar Nutren Senior 370g', { marca: 'Max' });
  serve('Suplemento Alimentar Max Creatina 150g', 'Suplemento Alimentar Integralmedica Creatina 300g', { marca: 'Max' });
  serve('Barra de Cereal Sabor Banana e Mel Kobber 20g', 'Barra de Cereais Nutry Chocolate 22g');
});

test('de um kit, vale o que vem dentro', () => {
  const h = { c: 'higiene' };
  naoServe('Kit Desodorante Rexona 2 Unidades', 'Kit Pentes Marco Boni 2 Unidades', h);
  naoServe('Kit Infantil Baruel Baby Shampoo + Condicionador', 'Kit Manicure Infantil Marco Boni', h);
  naoServe('Kit Escova e Pente Marco Boni', 'Escova de Dente Condor Kit 3 Unidades', h);
  serve('Shampoo 300ml + Condicionador 200ml Neutrox', 'Kit Neutrox Shampoo + Condicionador Purifica', { ...h, marca: 'Neutrox' });
});

test('cada loja chama de um jeito, e é o mesmo produto', () => {
  const c = 'limpeza';
  serve('Lava Roupa Líquido Urca Coco 3L', 'Sabão Líquido Tixan Ypê Coco e Baunilha 3L', { c });
  serve('Creme Dental Colgate Total 90g', 'Gel Dental Colgate Total 90g', { c: 'higiene', marca: 'Colgate' });
  serve('Tempero Kitano Cebola, alho e salsa 40g', 'Cebola, Alho e Salsa Kitano Pouch 40g', { marca: 'Kitano' });
  serve('Cebola, Alho e Salsa Kitano Pouch 40g', 'Tempero Kitano Cebola, alho e salsa 40g', { marca: 'Kitano' });
  serve('Papel Toalha Mili 200 Folhas', 'Toalha Papel Mili Gran Chef 200 Folhas', { c, marca: 'Mili' });
  serve('Salgadinho Batata Lay\'s Natural 62g', 'Batata Frita Lisa Clássica Lay\'s 62g');
  serve('Cápsula de Café Baggio Clássico 10 un', 'Café em Cápsulas 3 Corações Cerrado 10 un');
  serve('Odorizador de Ambiente Glade Lavanda 360ml', 'Aromatizador de Ambiente Bom Ar Lavanda 360ml', { c });
});

test('o que ele anuncia não ter continua valendo', () => {
  naoServe('Refrigerante Guaraná Sem Açúcar 2L', 'Refrigerante Guaraná Antarctica 2L');
  naoServe('Refrigerante Guaraná Antarctica 2L', 'Refrigerante Guaraná Zero 2L');
  serve('Refrigerante Guaraná Sem Açúcar 2L', 'Refrigerante Guaraná Zero 2L');
  naoServe('Leite Zero Lactose Piracanjuba 1L', 'Leite Integral Piracanjuba 1L', { c: 'laticinios' });
  naoServe('Água Mineral Bonafont 500ml', 'Água Mineral com Gás Crystal 500ml', { c: 'bebidas' });
  serve('Água Mineral Bonafont 500ml', 'Água Mineral sem Gás Crystal 500ml', { c: 'bebidas' });
  naoServe('Cerveja Brahma Zero Álcool 350ml', 'Cerveja Brahma 350ml', { c: 'bebidas', marca: 'Brahma' });
});

test('restrição de saúde só vale numa direção', () => {
  naoServe('Macarrão de Arroz Sem Glúten Urbano 500g', 'Macarrão de Arroz Urbano 500g');
  serve('Biscoito Maisena 200g', 'Biscoito Maisena Sem Glúten 200g');
  naoServe('Chocolate Linea 30g Zero Lactose', 'Chocolate Garoto Baton 30g');
  naoServe('Leite Fermentado Zero Lactose Comevap 900g', 'Leite Fermentado líquido Activia 800g zero morango', { c: 'laticinios' }); // zero de quê?
  serve('Leite Fermentado Zero Lactose Comevap 900g', 'Leite Fermentado Itambé Nolac Baunilha 450g Sem Lactose', { c: 'laticinios' });
  naoServe('Enxaguante Bucal Listerine Sem Álcool 500ml', 'Enxaguante Bucal Listerine Cool Mint 500ml', { c: 'higiene', marca: 'Listerine' });
});

test('o detalhe que faz dele outra compra', () => {
  const h = { c: 'higiene' };
  naoServe('Protetor Solar Nivea FPS 70 200ml', 'Protetor Solar Nivea FPS 30 200ml', { ...h, marca: 'Nivea' });
  naoServe('Chuveiro Lorenzetti Maxi 127v', 'Chuveiro Lorenzetti Maxi 220v', { c: 'casa', marca: 'Lorenzetti' });
  naoServe('Fralda Descartável Pampers Pants M 30un', 'Fralda Pampers Pants Ajuste Total XXG 30un', { c: 'bebe', marca: 'Pampers' });
  naoServe('Pilha Alcalina Duracell AA 4un', 'Pilha Alcalina Duracell AAA 4un', { c: 'casa', marca: 'Duracell' });
  naoServe('Tintura Koleston Louro Médio 70', 'Tintura Koleston 4.0 Castanho Médio', { ...h, marca: 'Koleston' });
  naoServe('Tintura Koleston Vermelho 7744', 'Tintura Koleston Cereja 6646', { ...h, marca: 'Koleston' });
  serve('Tintura Koleston Louro Médio 70', 'Coloração Koleston 7.0 Louro Médio', { ...h, marca: 'Koleston' });
  naoServe('Vinho Português Periquita Rosé 750ml', 'Vinho Português Periquita Tinto 750ml', { c: 'bebidas', marca: 'Periquita' });
  naoServe('Creme Dental Infantil Condor Baby 50g', 'Creme Dental Close Up Menta 50g', h);
  serve('Creme Dental Baby Condor 50g', 'Gel Dental Infantil Condor Barbie 50g', { ...h, marca: 'Condor' });
  naoServe('Shampoo e Condicionador Palmolive Naturals 315ml', 'Shampoo Palmolive Naturals 350ml', { ...h, marca: 'Palmolive' });
  naoServe('Café Caboclo a Vácuo 250g', 'Café Solúvel Nescafé 200g');
  naoServe('Chocolate Granulado Mavalério 120g', 'Chocolate Nestlé ao Leite 90g');
  naoServe('Chá de Camomila Leão 10g', 'Chá Pronto Matte Leão Limão 1,5L', { marca: 'Leão' });
  naoServe('Sandália Havaianas Top 37/38', 'Chinelo Havaianas Top 41/42', { c: 'casa', marca: 'Havaianas' });
  naoServe('Milho Verde Quero Lata 170g', 'Milho de Pipoca Campo Belo 400g');
  naoServe('Filtro de Papel Brigitta 102 30 un', 'Filtro de Papel Brigitta 103 30 un', { c: 'casa', marca: 'Brigitta' });
  naoServe('Esponja Multiuso Ypê 4 un', 'Esponja de Aço Bombril 8 un', { c: 'limpeza' });
  naoServe('Álcool Gel Higienizador Mãos 440g', 'Álcool em Gel Acendedor Zulu 420g', { c: 'limpeza' });
  naoServe('Desinfetante para Hortifruti Utilis 300ml', 'Desinfetante Lysoform Original 360ml', { c: 'limpeza' });
});

/** O melhor da Tenda no lugar de `fixa`, com os produtos das outras lojas em volta. */
const comVizinhos = (fixa, vizinhos, daTenda) => {
  const f = linha(fixa[0], { mercado: 'savegnago', ...fixa[1] });
  const ls = [...vizinhos.map(([nome, c]) => linha(nome, { c, mercado: 'atacadao' })), ...daTenda.map(([nome, c]) => linha(nome, { c }))];
  return equivalentes(indice([f, ...ls]), f).get('tenda')?.map((l) => l.nome) ?? [];
};

test('loja que arquiva no setor errado: vale o setor da maioria', () => {
  const coco = [['Água de Coco Ducoco 200ml', 'bebidas'], ['Água de Coco Sococo 200ml', 'bebidas'], ['Água de Coco Obrigado 200ml', 'bebidas']];
  const fixa = ['Água de Coco Kero Coco 200ml', { c: 'bebidas', marca: 'Kero Coco' }];
  assert.deepEqual(comVizinhos(fixa, coco, [['Água de Coco Nocoko 200ml', 'higiene'], ['Água Oxigenada Beira Alta 90ml', 'higiene'], ['Água Mineral Leven 200ml', 'bebidas']]), ['Água de Coco Nocoko 200ml']);

  const gelatinas = [['Gelatina em Pó Royal Uva 25g', 'mercearia'], ['Gelatina Dr. Oetker Limão 20g', 'mercearia'], ['Gelatina Sol Morango 20g', 'mercearia']];
  assert.deepEqual(comVizinhos(['Gelatina DaBelle Cachos 270g', { c: 'higiene', marca: 'DaBelle' }], gelatinas, [['Gelatina Qualimax Limão 300g', 'higiene']]), [], 'a de comer não vai no cabelo');
  assert.deepEqual(comVizinhos(['Gelatina DaBelle Cachos 270g', { c: 'higiene', marca: 'DaBelle' }], gelatinas, [['Gelatina Skala Super Cachos 300g', 'higiene']]), ['Gelatina Skala Super Cachos 300g']);
});

test('balde e vassoura estão na limpeza de uma loja e na casa de outra', () => {
  assert.deepEqual(noLugarDe(['Balde Plasutil 9l', { c: 'limpeza', marca: 'Plasutil' }], [['Balde Sanremo 8L', { c: 'bazar' }]]), ['Balde Sanremo 8L']);
  const outros = ['Perfumado Zulu', 'Sintético Itaqua', 'Multiuso Búfalo', 'PVC Tigre'].map((x) => [`Removedor ${x} 500ml`, 'limpeza']).concat(['Farmax', 'Ideal', 'Zulu'].map((x) => [`Removedor de Esmalte ${x} 100ml`, 'higiene']));
  assert.deepEqual(comVizinhos(['Removedor Faísca 500ml', { c: 'limpeza', marca: 'Faísca' }], outros, [['Removedor de Esmalte Farmax 500ml', 'higiene']]), [], 'na higiene já é outro produto');
});

test('para onde ele vai: lábio, corpo, vaso, sala, carro', () => {
  const h = { c: 'higiene', marca: 'Nivea' }, c = 'limpeza';
  naoServe('Hidratante Labial Nivea Amora 4,8g', 'Hidratante Nivea Milk 10g', h);
  naoServe('Sabonete Líquido Nivea Creme 200ml', 'Sabonete Líquido Íntimo Nivea Suave 200ml', h);
  serve('Protetor Solar Nivea FPS50 Corpo e Rosto 100ml', 'Protetor Solar Corporal Nivea FPS 50 120ml', h);
  serve('Protetor Diário Carefree sem Perfume 40 un', 'Protetor Diário Higiene Íntima Carefree 40 Unidades', { c: 'higiene' });
  serve('Loção Hidratante Hidramais Perfume de Bebê 500ml', 'Hidratante Corporal Monange 400ml', { c: 'higiene' }); // é o cheiro, não o público
  naoServe('Desodorizador Sanitário Pato Pedra 25g', 'Odorizador de Ambiente Glade Lavanda 25g', { c });
  serve('Desodorante Sanitário Glade Lavanda 25g', 'Desodorizador Sanitário Pato Lavanda 25g', { c });
  const gel = 'Odorizante Gel Luxcar New Fresh 60g';
  assert.deepEqual(noLugarDe([gel, { c: 'bazar > produtos automotivos' }], [['Odorizador de Ambiente Glade Gel 70g', { c }]]), []);
  assert.deepEqual(noLugarDe([gel, { c: 'bazar > produtos automotivos' }], [['Odorizador Gel Nytro 60g', { c: 'bazar' }]]), ['Odorizador Gel Nytro 60g'], 'só "Bazar" não diz que não é de carro');
});

test('fórmula infantil: nem outra fase, nem outra linha, nem o composto lácteo comum', () => {
  const o = { c: 'bebe', marca: 'Nestlé' };
  naoServe('Fórmula Infantil NAN Comfor 1 0 a 6 meses 800g', 'Fórmula Infantil NAN Comfor 2 6 a 12 meses 800g', o);
  serve('Fórmula Infantil NAN Comfor 1 0 a 6 meses 800g', 'Fórmula Infantil Nestlé NAN Comfor 1 800g', o);
  naoServe('Fórmula Infantil Nestogeno 1 800g', 'Composto Lácteo Mococa 800g', o);
});

test('o tamanho mais perto vem primeiro, e acima de três vezes não serve', () => {
  const o = { marca: 'Quero' };
  assert.deepEqual(noLugarDe(['Maionese Quero 200g', o], [['Maionese Quero 3kg', o], ['Maionese Quero 500g', o], ['Maionese Quero 250g', o]]), ['Maionese Quero 250g', 'Maionese Quero 500g']);
  naoServe('Sorvete Nobrelli Flocos 1,3L', 'Mini Sorvete Kibon Flocos 106g', { c: 'congelados' });
  serve('Sorvete Kibon Flocos 1,5L', 'Sorvete Jundiá Flocos 800g', { c: 'congelados' });
  naoServe('Sachê Whiskas Carne 85g', 'Ração Whiskas Carne 10,1kg', { c: 'pet', marca: 'Whiskas' });
});

test('o mesmo código de barras vale com outro nome; sem nada em comum no nome, só no mesmo tamanho', () => {
  const p = 77;
  assert.deepEqual(noLugarDe(['Bisc. Rech. Trakinas Mor. 126g', { p }], [['Biscoito Recheado Trakinas Morango', { p }]]), ['Biscoito Recheado Trakinas Morango']);
  assert.deepEqual(noLugarDe(['Cachaça 51 com casco 965ml', { p }], [['Aguardente 51 Pirassununga 965ml', { p }]]), ['Aguardente 51 Pirassununga 965ml']);
  assert.deepEqual(noLugarDe(['Tempero Ajinomoto 100g', { p }], [['AJI-NO-MOTO Frasco 100g', { p }]]), ['AJI-NO-MOTO Frasco 100g']);
  assert.deepEqual(noLugarDe(['Queijo Prato Scala 3,2kg', { p }], [['NESTON Vitamina Maçã 210g', { p }]]), [], 'cadastro errado da loja');
});

test('produto que saiu do catálogo é procurado pelo nome guardado', () => {
  const ls = [linha('Detergente Ypê Limão 500ml', { marca: 'Ypê', c: 'limpeza', preco: 2.29 }), linha('Desinfetante Ypê Lavanda 500ml', { marca: 'Ypê', c: 'limpeza', preco: 1 })];
  const ix = indice(ls);
  const f = soPeloNome(ix, 'Detergente Ypê Maçã 500ml');
  assert.equal(f.m, 'ype');
  assert.deepEqual([f.un, f.preco / f.unit], ['L', 0.5]);
  assert.deepEqual(equivalentes(ix, f).get('tenda').map((l) => l.nome), ['Detergente Ypê Limão 500ml']);
});

test('só com o nome guardado: o setor vem dos vizinhos, e o de bicho não vira o de gente', () => {
  const nomes = ['Biscoito Mabel 300g', 'Biscoito Bauducco 300g', 'Biscoito Marilan 300g'];
  const ls = [...nomes.map((x) => linha(x, { mercado: 'atacadao' })), linha('Biscoito Pedigree para Cães 500g', { c: 'pet' }), linha('Biscoito Tostines 300g')];
  const ix = indice(ls);
  assert.equal(soPeloNome(ix, 'Biscoito Aymoré 300g').c, 'mercearia');
  const deCao = soPeloNome(ix, 'Biscoito Pedigree Cães Adultos 500g');
  assert.equal(deCao.c, 'pet');
  assert.deepEqual(equivalentes(ix, deCao).get('tenda').map((l) => l.nome), ['Biscoito Pedigree para Cães 500g']);
  assert.notEqual(soPeloNome(ix, 'Vinho Gato Negro Cabernet 750ml').c, 'pet');
});

test('palavra que abre muitos nomes não é marca, mesmo cadastrada como marca', () => {
  const coqueteis = Array.from({ length: 8 }, (_, k) => linha(`Coquetel Sabor ${k} Alcoólico 900ml`, { c: 'bebidas' }));
  const ix = indice([...coqueteis, linha('Revista Coquetel Palavras', { marca: 'Coquetel', c: 'bazar' })]);
  assert.equal(soPeloNome(ix, 'Coquetel Alcoólico Catuaba 900ml').m, '');
});

test('o que só serve num aparelho: cápsula, carga de barbear, lâmpada', () => {
  const c = 'mercearia';
  naoServe('Café em Cápsula Nescafé Dolce Gusto Espresso 10 Cápsulas', 'Café em Cápsula Compatível com Nespresso 3 Corações 10 un', { c });
  naoServe('Café em Cápsula Starbucks Colombia by Nespresso 10 cápsulas', 'Café em Cápsulas Dolce Gusto Cappuccino 10 un', { c });
  serve('Café em Cápsula Dolce Gusto Espresso 10 Cápsulas', 'Bebida em Cápsula Café Dolce Gusto Lungo 10 un', { c, marca: 'Dolce Gusto' });
  naoServe('Café em Cápsula Dolce Gusto Espresso 10 Cápsulas', 'Café Torrado e Moído Pilão 500g', { c });
  const h = { c: 'higiene', marca: 'Gillette' };
  naoServe('Carga Gillette Mach3 2 un', 'Carga Barbear Gillette Venus Pele Sensível 2 un', h);
  naoServe('Carga Gillette Mach3 2 un', 'Carga Gillette Fusion Proglide 2 un', h);
  serve('Carga Gillette Mach3 2 un', 'Carga para Aparelho de Barbear Gillette Mach3 Sensitive 2 un', h);
  assert.deepEqual(noLugarDe(['Aparelho de Barbear Gillette Venus 2 un', h], [['Barbeador Gillette Prestobarba 2 un', h], ['Aparelho de Depilar Gillette Venus 2 un', h]])[0], 'Aparelho de Depilar Gillette Venus 2 un');
  naoServe('Lâmpada Ledvance 9W Bivolt un', 'Lâmpada Ledvance 15W Bivolt un', { c: 'casa', marca: 'Ledvance' });
  serve('Lâmpada Ledvance 9W Bivolt un', 'Lâmpada Led Ourolux 9w Bivolt un', { c: 'casa' });
});

test('ração: a idade e o castrado', () => {
  const c = 'pet', marca = 'Whiskas';
  naoServe('Ração para Gatos Filhotes Whiskas Carne 900g', 'Ração para Gatos Adultos Whiskas Carne 900g', { c, marca });
  naoServe('Ração para Gatos Castrados Adultos Whiskas Carne 900g', 'Ração para Gatos Adultos Whiskas Carne 900g', { c, marca });
  serve('Ração para Gatos Castrados Adultos Whiskas Carne 900g', 'Ração Whiskas Gatos Adultos Castrados Peixe 1kg', { c, marca });
  serve('Ração para Cães Filhotes Pedigree Carne 1kg', 'Ração Pedigree Cães Júnior e Filhotes 900g', { c, marca: 'Pedigree' });
});

test('o número faz parte: vela de aniversário, tamanho da luva, volume da água oxigenada', () => {
  const festa = { c: 'bazar', marca: 'Junco' };
  naoServe('Vela Aniversário Junco Rosa Nº2 un', 'Vela Aniversário Junco Branca Número 9', festa);
  serve('Vela Aniversário Junco Rosa Nº2 un', 'Vela Aniversário Junco Glitter Número 2', festa);
  const luva = { c: 'limpeza', marca: 'Danny' };
  naoServe('Luva Látex Danny Amarela G Par', 'Luva Látex Danny Amarela P Par', luva);
  naoServe('Luva Látex Danny Amarela G Par', 'Luva Vinil Descartável Danny G 100 un', luva);
  serve('Luva Látex Danny Amarela G Par', 'Luva Látex Danny Silver Grande Par', luva);
  naoServe('Água Oxigenada Cremosa Farmax 30 Volumes 90ml', 'Água Oxigenada Cremosa Farmax 40 Volumes 90ml', { c: 'higiene', marca: 'Farmax' });
  serve('Água Oxigenada Cremosa Farmax 30 Volumes 90ml', 'Água Oxigenada Beira Alta 30 volumes 90ml', { c: 'higiene' });
});

test('o que limpa vidro não limpa forno, e o sabão em barra não é o líquido', () => {
  const c = 'limpeza';
  naoServe('Limpador Veja Vidrex 500ml', 'Limpador Veja Limpa Forno 500ml', { c, marca: 'Veja' });
  naoServe('Limpador Sanitário Pato Gel Marine 750ml', 'Limpador Multiuso Pato Lavanda 750ml', { c, marca: 'Pato' });
  serve('Limpador Sanitário Pato Gel Marine 750ml', 'Limpador para Vaso Sanitário Harpic Gel 750ml', { c });
  naoServe('Sabão em Barra Ypê Neutro 800g', 'Sabão Líquido Ypê Neutro 1L', { c, marca: 'Ypê' });
  serve('Sabão em Barra Ypê Neutro 800g', 'Sabão em Pedra Ypê Coco 900g', { c, marca: 'Ypê' });
});

test('pão, feijão, carne e fermento: o tipo dito nos dois tem de ser o mesmo', () => {
  naoServe('Pão de Hambúrguer Select 480g', 'Pão de Forma Select 500g', { marca: 'Select' });
  naoServe('Feijão Preto Picinin 1kg', 'Feijão Carioca Picinin 1kg', { marca: 'Picinin' });
  naoServe('Carne Moída Bovina Friboi 500g', 'Carne Bovina Desfiada Friboi 500g', { c: 'carnes', marca: 'Friboi' });
  naoServe('Fermento Biológico Fleischmann 10g', 'Fermento em Pó Químico Fleischmann 10g', { marca: 'Fleischmann' });
  // quem diz o mesmo vem antes de quem não diz
  assert.deepEqual(noLugarDe('Pão de Hambúrguer Wickbold 200g', ['Pão Artesanal Panco 200g', 'Pão de Hambúrguer Panco 200g'])[0], 'Pão de Hambúrguer Panco 200g');
});

test('a mesma coisa com outro nome: aparelho de barbear, semi desnatado', () => {
  serve('Aparelho de Barbear Bic 2 un', 'Barbeador Bic 2 un', { c: 'higiene', marca: 'Bic' });
  serve('Leite Semi Desnatado Italac 1L', 'Leite Semidesnatado Italac 1L', { marca: 'Italac' });
  assert.deepEqual(noLugarDe('Leite Semidesnatado Italac 1L', ['Leite Integral Parmalat 1L', 'Leite Semidesnatado Parmalat 1L'])[0], 'Leite Semidesnatado Parmalat 1L');
  assert.deepEqual(noLugarDe('Ovo Caipira 10 un', ['Ovo Branco 10 un', 'Ovos Caipira Sítio 10 un'])[0], 'Ovos Caipira Sítio 10 un');
});

test('nome só de números não derruba a lista, e no empate a ordem é sempre a mesma', () => {
  assert.deepEqual(noLugarDe('1001', ['Biscoito Maizena 200g']), []);
  const iguais = ['Detergente Ypê Coco 500ml', 'Detergente Ypê Maçã 500ml', 'Detergente Ypê Clear 500ml'];
  const [a, b] = [0, 1].map(() => noLugarDe(['Detergente Ypê Neutro 500ml', { c: 'limpeza', marca: 'Ypê' }], iguais.map((x) => [x, { c: 'limpeza', marca: 'Ypê' }])));
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
});
