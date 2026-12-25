import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capacidade, chaveFamilia, extrairGramatura, faixaComum, miniaturaEntre, precoUnitario } from '../src/gramatura.js';
import { normalizar, distancia, contemFrase, setorDe } from '../src/texto.js';

const g = (nome) => { const r = extrairGramatura(nome); return [r.total, r.un]; };

test('peso, volume e unidades saem do nome', () => {
  assert.deepEqual(g('Achocolatado em Pó Nescau 370g'), [370, 'g']);
  assert.deepEqual(g('Arroz Branco Namorado Tipo 1 5kg'), [5000, 'g']);
  assert.deepEqual(g('Refrigerante Sabor Uva Fanta 2L'), [2000, 'ml']);
  assert.deepEqual(g('Leite de Coco Sococo 200ml'), [200, 'ml']);
  assert.deepEqual(g('Caixa de Variedades Lacta Favoritos 250,6g'), [250.6, 'g']);
  assert.deepEqual(g('Chocolate Kit Kat Nestlé Ao Leite 41,5g'), [41.5, 'g']);
  assert.deepEqual(g('Lã de Aço Bombril 8 unidades'), [8, 'un']);
});

test('packs multiplicam quando o nome diz "N x"', () => {
  assert.deepEqual(g('Cerveja Budweiser 12 x 350ml'), [4200, 'ml']);
  assert.deepEqual(g('Cerveja Pilsen Lata 350ml Pack com 12'), [4200, 'ml']);
  assert.deepEqual(g('Chá Preto Leão 16g 10 Unidades'), [16, 'g']);
});

test('"leve X pague Y" vale o que vai na embalagem', () => {
  assert.deepEqual(g('Sabão em Pó Omo Leve 1,6kg Pague 1,4kg'), [1600, 'g']);
});

test('peso impossível é erro de digitação do site', () => {
  assert.deepEqual(g('Lombo Frimesa Congelado Temperado 1 500kg'), [1500, 'g']);
  assert.deepEqual(g('Tempero Select Colorofico 1050KG'), [1050, 'g']);
  assert.deepEqual(g('Farinha de Trigo Suprema 25kg'), [25000, 'g']);
});

test('"Total 5 L\'Oréal" não são 5 litros', () => {
  assert.deepEqual(g("Shampoo Elseve Reparação Total 5+ L'Oréal Paris 400ml"), [400, 'ml']);
  assert.deepEqual(g('Creme para Pentear Reparação Total 5 L’oréal Paris Elseve 500ml'), [500, 'ml']);
  assert.deepEqual(g('Água Mineral Bonafont 5 L'), [5000, 'ml']);
});

test('o peso da bandeja ou da caixa não é multiplicado pelas unidades', () => {
  assert.deepEqual(g('Biscoito BelVita Mel E Cacau Pack Econômico 225g com 9 Unidades de 25g'), [225, 'g']);
  assert.deepEqual(g('Leite Fermentado Activia 450g pack com 6 unidades'), [450, 'g']);
  assert.deepEqual(g('Café em Cápsulas LOr Espresso Sontuoso - Caixa com 10 Unidades (52g)'), [52, 'g']);
  assert.deepEqual(g('Bombom Ferrero Rocher Caixa 4 Unidades - 50g'), [50, 'g']);
  assert.deepEqual(g('Garoto Chocolate Crocante com Amendoim 2x12,5g (25g)'), [25, 'g']);
  // estes são o peso de cada um
  assert.deepEqual(g('Bala Halls Menta Caixa Com 21 Unidades De 28g'), [588, 'g']);
  assert.deepEqual(g('Cerveja Eisenbahn Lata 355ml - Pack 6 unidades'), [2130, 'ml']);
  assert.deepEqual(g('Iogurte Grego 4x90g Pack'), [360, 'g']);
});

test('caixa de sachês, com cem ou mais', () => {
  assert.deepEqual(g('Ketchup Tradicional Ekma 168x7g'), [1176, 'g']);
  assert.deepEqual(g('Sal Lebre 1000x0,8g'), [800, 'g']);
  assert.deepEqual(g('Molho de Pimenta Predilecta 3ml 144 Unidades'), [432, 'ml']);
  assert.deepEqual(g('Adoçante em Pó Linea Sucralose 500 Sachês de 0,5 g'), [250, 'g']);
  // aqui o peso já é o de tudo
  assert.deepEqual(g('Chá de Camomila Leão 10g 10 Sachês'), [10, 'g']);
  assert.deepEqual(g('Adoçante Stevia Lowçucar 40g 50 Sachês'), [40, 'g']);
});

test('sabonete, cerveja e hambúrguer: o peso é o de cada um, e o pacote traz vários', () => {
  assert.deepEqual(g('Sabonete em Barra Karité Dove 90g 8 Unidades'), [720, 'g']);
  assert.deepEqual(g('Kit Sabonete em Barra Hidratante Dove 3 Unidades 90g'), [270, 'g']);
  assert.deepEqual(g('Cerveja Império 350ml Lata Com 15 Unidades'), [5250, 'ml']);
  assert.deepEqual(g('Refrigerante Guaraná Antarctica 1L Pet com 2'), [2000, 'ml']);
  assert.deepEqual(g('Hambúrguer Misto Congelado Texas Burguer Seara 56g 36 Unidades'), [2016, 'g']);
  assert.deepEqual(g('Hamburguer Brasa Burguers 56g Picanha'), [56, 'g']);
  assert.deepEqual(g('Kit Desodorante Antitranspirante Feminino Rexona Bamboo 72h 2 Unidades 150ml'), [300, 'ml']);
});

test('"leve 12 pague 11" são doze, escrito de qualquer jeito', () => {
  assert.deepEqual(g('Papel Higiênico Personal Vip Folha dupla - 30m Leve 12 Pague 11 rolos'), [12, 'un']);
  assert.deepEqual(g('Preservativo Prudence Sensitive LEVE 8 PAGUE 6 un'), [8, 'un']);
  assert.deepEqual(g('Escova Dental Oral B Classic L3P2un'), [3, 'un']);
  assert.deepEqual(g('Creme Dental Oral-B 3D White Brilliant Fresh 70g L3P2'), [210, 'g']);
  assert.deepEqual(g('Lenço Umedecido Huggies com 48 unidades leve 4 pague 3'), [192, 'un']);
  assert.deepEqual(g('Toalha Umedecida Piquitucho Promocional 4x60 un'), [240, 'un']);
});

test('"leve 105 pague 90g": o peso é o que se leva, com a unidade só no fim', () => {
  assert.deepEqual(g('Batata Palha Yoki Leve 105 Pague 90g Tradicional'), [105, 'g']);
  assert.deepEqual(g('Enxaguante Bucal Plax Fresh Mint Leve 750 Pague 500ml'), [750, 'ml']);
  assert.deepEqual(g('Shampoo Clear Leve 400 Pague 330ml Anticaspa Anticoceira'), [400, 'ml']);
});

test('desconto não é quantidade', () => {
  assert.deepEqual(g('Limpador Multiuso Veja Gold Original 500ml com 10% de Desconto'), [500, 'ml']);
  assert.deepEqual(g('Limpador Tira Limo Veja X14 para Banheiro 500ml 2 unidades com 50% de desconto na 2ª'), [1000, 'ml']);
});

test('o número da referência, do aro e da vela não é quantos vêm', () => {
  for (const nome of ['Escova de Cabelo Corpus Sírius ABS Ref.014 un', 'Coleira para Cães Furacão Couro N°6 un', 'Pneu Dunlop Touring 175/65 R14 un', 'Pneu Westlake 175/75 R13 Z108 Un', 'Mamadeira Azul Neopan 250ml Ref.2151 un', 'Mamadeira Neopan Azul 240ml 2451 un']) {
    const r = extrairGramatura(nome);
    assert.deepEqual([r.total, r.un, r.confianca], [1, 'un', 'baixa'], nome);
  }
});

test('saco, copo e pote se comparam por unidade: o volume é quanto cabe neles', () => {
  assert.deepEqual(g('Saco para Lixo Embalixo Super econômico 50L 50un'), [50, 'un']);
  assert.deepEqual(g('Saco Lixo Preto 100L com 30'), [30, 'un']);
  assert.deepEqual(g('Copo Descartável Kerocopo Transparente ABNT 200ml 100 un'), [100, 'un']);
  assert.deepEqual(g('Kit Pote Plasvale Mais 530ml Cjo 4 un'), [4, 'un']);
  assert.equal(extrairGramatura('Copo Nadir Bristol Rocks - 410ml un').confianca, 'baixa', 'um só: sem preço por litro');
  const cabe = (nome) => capacidade(normalizar(nome));
  assert.deepEqual(['Saco de Lixo Embalixo 50L 100 un', 'Copo Descartável 200ml 100 un', 'Jarra de Vidro 1,5 litros'].map(cabe), [50, 0.2, 1.5]);
  assert.deepEqual(['Leite Integral Italac 1L', 'Saco para Presente'].map(cabe), [null, null]);
});

test('o tamanho de sempre: da medida mais comum, sem a miniatura', () => {
  const kg = (v) => ({ v, u: 'kg' }), cafes = [kg(0.5), kg(0.5), kg(0.25), kg(0.5), kg(1), { v: 10, u: 'un' }];
  const comum = faixaComum(cafes);
  assert.deepEqual([kg(0.25), kg(0.5), kg(1), kg(3)].map(comum), [true, true, true, false]);
  assert.equal(comum({ v: 10, u: 'un' }), true, 'a cápsula é contada, e não pesada: não se sabe');
  const mini = miniaturaEntre([kg(0.03), kg(0.5), kg(0.5), kg(1), kg(5), kg(5)]);
  assert.deepEqual([kg(0.03), kg(0.5), kg(5), null].map(mini), [true, false, false, false]);
  assert.equal(miniaturaEntre([])(kg(0.01)), false);
});

test('"Ovo Caipira c/10" são dez ovos', () => {
  assert.deepEqual(precoUnitario(12.9, extrairGramatura('Ovo Caipira Coag c/10')), { valor: 1.29, un: 'un' });
  assert.deepEqual(precoUnitario(15, extrairGramatura('Ovo Branco Mantiqueira Com 30 Médio PVC')), { valor: 0.5, un: 'un' });
});

test('sem medida no nome: confiança baixa e sem preço por quilo', () => {
  const r = extrairGramatura('Abacaxi Pérola');
  assert.equal(r.confianca, 'baixa');
  assert.equal(precoUnitario(5, r), null);
});

test('preço por quilo e por litro', () => {
  assert.deepEqual(precoUnitario(7.4, extrairGramatura('Biscoito 370g')), { valor: 20, un: 'kg' });
  assert.deepEqual(precoUnitario(8, extrairGramatura('Suco 2L')), { valor: 4, un: 'L' });
});

test('família junta tamanhos diferentes do mesmo produto', () => {
  assert.equal(chaveFamilia('Chocolate Ao Leite Lacta 90g', 'Lacta'), chaveFamilia('Chocolate ao Leite Lacta 80 g', 'LACTA'));
  assert.notEqual(chaveFamilia('Chocolate Ao Leite Lacta 90g', 'Lacta'), chaveFamilia('Chocolate Branco Lacta 90g', 'Lacta'));
});

test('texto: normalização, distância e frase inteira', () => {
  assert.equal(normalizar('Lã de Aço  BOMBRIL®'), 'la de aco bombril');
  assert.equal(distancia('nescal', 'nescau'), 1);
  assert.equal(distancia('bombril', 'bombril'), 0);
  assert.ok(distancia('nescal', 'toddy') > 2);
  assert.ok(contemFrase('achocolatado em po nescau 370g', 'achocolatado'));
  assert.ok(contemFrase('biscoitos recheados', 'biscoito'));
  assert.ok(!contemFrase('leite condensado', 'leit'));
  assert.equal(setorDe('mercearia > cafes'), 'mercearia');
  assert.equal(setorDe('higiene e perfumaria > sabonetes'), 'higiene');
  // farmácia: o coletor já escreve o nome do setor; o que não for um deles vai para "outros"
  assert.equal(setorDe('medicamentos > dipirona', 'farmacia'), 'medicamentos');
  assert.equal(setorDe('mae e bebe > fraldas', 'farmacia'), 'bebe');
  assert.equal(setorDe('perfume', 'farmacia'), 'outros');
});
