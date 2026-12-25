// O critério dito na busca, lido sem IA: "proteína por kg mais barata", "arroz mais barato no Tenda", "café em promoção".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerComidas, lerCriterio, palavrasDaComida, pedeCarrinho, soOProduto, umaPergunta } from '../src/criterio.js';

/** Como o critério fica por dentro, em uma linha: "proteina: frango | ovo @tenda até 10". */
function resumo(frase, tipo) {
  const c = lerCriterio(frase, tipo);
  if (!c) return null;
  const comida = (x) => x.rotulo ?? (x.palavras ? x.palavras.join('+') : x.texto);
  const oque = c.nutriente ? c.comidas.map(comida).join(' | ') : c.texto;
  return [`${c.nutriente ?? c.ordenar}:`, oque, c.mercado && `@${c.mercado}`, c.ate && `até ${c.ate}`].filter(Boolean).join(' ');
}
const confere = (casos, tipo) => { for (const [frase, esperado] of Object.entries(casos)) assert.equal(resumo(frase, tipo), esperado, frase); };

test('a proteína mais barata da cidade, dita de muitos jeitos', () => {
  confere({
    'proteína por kg mais barato da cidade': 'proteina:', 'proteina por kg mais barata': 'proteina:', 'PROTEÍNA MAIS BARATA': 'proteina:',
    'qual a proteína mais barata?': 'proteina:', 'preço por grama de proteína': 'proteina:', 'proteina': 'proteina:', 'proteínas': 'proteina:',
    'ranking de proteína': 'proteina:', 'top 10 proteinas mais baratas': 'proteina:', 'mais proteína por real': 'proteina:',
    'quais alimentos tem a proteína mais barata em são carlos': 'proteina:', 'alimentos ricos em proteína': 'proteina:',
    'melhores fontes de proteina': 'proteina:', 'me mostra a proteina mais barata hoje': 'proteina:', 'protein mais barata': 'proteina:',
    'o que vale mais a pena pra proteina': 'proteina:',
  });
});

test('o que a pessoa conta sobre si não é comida: compra, dieta, treino, hora do dia', () => {
  confere({
    'comprar proteína barata': 'proteina:', 'dieta com mais proteína': 'proteina:', 'o que comer com mais proteína': 'proteina:', '10 alimentos com mais proteína': 'proteina:',
    'proteína mais barata do dia': 'proteina:', 'proteína para ganhar massa muscular': 'proteina:', 'proteína barata para hipertrofia': 'proteina:', 'proteína barata pra emagrecer': 'proteina:',
    'proteína pra café da manhã': 'proteina:', 'proteína barata para quem treina': 'proteina:', 'proteina pro pré treino': 'proteina:', 'proteína barata perto de mim': 'proteina:',
    'bater a meta de proteína gastando pouco': 'proteina:', 'proteína mais barata, por favor': 'proteina:', 'onde comprar proteína barata essa semana': 'proteina:',
    'ovo barato pra bater a proteína do dia': 'proteina: ovo',
  });
  assert.equal(lerCriterio('proteína pro lanche').ocasiao, true, 'a IA, se houver, sabe o que combina com a hora');
  assert.equal(lerCriterio('proteína mais barata').ocasiao, false);
});

test('o quilo, os 100 g e o real da proteína', () => {
  confere({
    'preço do kg da proteína': 'proteina:', 'quanto custa 100g de proteína': 'proteina:', 'quanto custa 1 kg de proteína': 'proteina:', 'R$ por grama de proteína': 'proteina:',
    'grama de proteína mais barata': 'proteina:', 'r$/kg proteína': 'proteina:', 'proteína/kg': 'proteina:', 'reais por grama de proteina': 'proteina:', 'preço pela proteína': 'proteina:',
    'custo por kg de proteína do frango': 'proteina: frango', 'proteína 100g': 'proteina:',
    'proteína 20g': null, 'barra com 20 g de proteína': null, 'iogurte 15g de proteina': null,
  });
});

test('"protenia" é proteína; proteção, protetor e prótese não são', () => {
  confere({
    'protenia barata': 'proteina:', 'porteina mais barata': 'proteina:', 'proteinha mais barata': 'proteina:', 'portenia mais barata': 'proteina:', 'proteinas mais baratas': 'proteina:', 'protenas do ovo': 'proteina: ovo', 'proteína mais baratinha': 'proteina:', 'proteina mas barata': 'proteina:',
    'protetor solar mais barato': 'unidade: protetor solar', 'prolina mais barata': 'unidade: prolina', 'ponteira mais barata': 'unidade: ponteira', 'proteção': null, 'protese': null, 'creme proteção': null, 'protegida': null, 'pratinho': null,
  });
  confere({ 'protena': null, 'protenia barata': 'proteina:' }, 'farmacia'); // Protena é um suplemento da Aché
});

test('o preço máximo', () => {
  confere({
    'proteína por menos de 10 reais': 'proteina: até 10', 'proteína até R$ 5': 'proteina: até 5', 'proteína mais barata até 9,90 reais': 'proteina: até 9.9', 'proteina com 20 reais': 'proteina: até 20',
    'vinho até 30 reais': 'relevancia: vinho até 30', 'café por menos de 20 reais': 'relevancia: cafe até 20', 'arroz mais barato até r$20': 'unidade: arroz até 20', 'cerveja em promoção até 4 reais': 'desconto: cerveja até 4',
    'whey abaixo de 100 reais no tenda': 'relevancia: whey @tenda até 100',
    'suco até 1l': null, 'leite até 10 dias': null, 'fralda até 10kg': null,
  });
});

test('mais de uma loja, bom e barato, e o que a pessoa quer com pouco', () => {
  confere({
    'proteína barata no savegnago ou no tenda': 'proteina: @savegnago,tenda', 'arroz mais barato no tenda e no atacadão': 'unidade: arroz @atacadao,tenda',
    'arroz bom e barato': 'unidade: arroz', 'café barato e bom': 'unidade: cafe', 'bom bril barato': 'unidade: bom bril', 'arroz em conta': 'unidade: arroz', 'café em promo': 'desconto: cafe',
    'proteína com menos gordura': 'proteina: magra', 'proteína sem gordura': 'proteina: magra', 'proteína com pouca caloria': 'proteina: magra',
    'proteína low carb': 'proteina: com pouco carboidrato', 'proteína sem carboidrato': 'proteina: com pouco carboidrato',
    'barrinha de proteína barata': 'proteina: barra+prote',
  });
});

test('uma pergunta ou uma lista? E a pergunta que quer o carrinho pronto', () => {
  for (const x of ['proteína mais barata, por favor', 'Proteína por kg mais barata da cidade!', 'proteína mais barata, sem carne', 'por favor, proteína barata', 'proteína barata, no tenda']) assert.ok(umaPergunta(x), x);
  for (const x of ['proteína mais barata\narroz', 'arroz, feijão', 'proteína barata, leite, ovo', 'proteína barata; arroz']) assert.ok(!umaPergunta(x), x);
  for (const x of ['lista de compras rica em proteína', 'compras com muita proteína', 'café da manhã com muita proteína', 'dieta com proteína barata', 'lanche rico em proteínas', 'cardápio com pouca caloria']) assert.ok(pedeCarrinho(x), x);
  for (const x of ['proteína por kg mais barata', 'comprar proteína barata', 'proteína pro lanche', 'lista das proteínas mais baratas', 'proteína mais barata para a dieta']) assert.ok(!pedeCarrinho(x), x);
});

test('a proteína de uma comida', () => {
  confere({
    'proteina de frango mais barata': 'proteina: frango', 'proteína do peito de frango por kg': 'proteina: peito+frango',
    'proteina do ovo': 'proteina: ovo', 'quanto custa a proteina do ovo': 'proteina: ovo', 'proteina frango ou ovo': 'proteina: frango | ovo',
    'preço da proteína do feijão e da lentilha': 'proteina: feijao | lentilha', 'carne bovina proteina mais barata': 'proteina: carne bovina',
    'iogurte com mais proteina': 'proteina: iogurte', 'proteina do pão': 'proteina: pao', 'queijo com mais proteína': 'proteina: queijo',
    'proteína vegetal': 'proteina: vegetal', 'proteina vegana mais barata': 'proteina: vegetal', 'proteina magra mais barata': 'proteina: magra',
    'proteína animal mais barata': 'proteina: animal', 'proteína em pó mais barata': 'proteina: em pó', 'proteína em pó': 'proteina: em pó',
    'suplemento mais barato por proteína': 'proteina: suplementos',
    'proteína do leite em pó': 'proteina: leite+po', 'proteína do pão de forma': 'proteina: pao+forma', 'proteína do ovo caipira': 'proteina: ovo+caipira',
    'proteina do arroz': 'proteina: arroz', 'proteína da soja mais barata': 'proteina: soja',
    'proteína do ovo de galinha': 'proteina: ovo', 'proteína dos amendoins': 'proteina: amendoim', 'proteína da clara do ovo': 'proteina: clara+ovo', 'proteína do filé de tilápia': 'proteina: file+tilapia',
  });
});

test('"proteína" que é nome de produto só vira critério quando a pessoa pede o mais barato', () => {
  confere({
    'sabonete proteína do leite': null, 'ração com proteína de frango': null, 'shampoo com proteína de trigo': null,
    'whey protein': null, 'barra de proteína': null, 'proteína de soja': null, 'proteina texturizada': null, 'pão com proteína': null,
    'whey protein mais barato': 'proteina: whey', 'barra de proteína mais barata': 'proteina: barra+prote', 'proteina de soja mais barata': 'proteina: prote+soja',
    'whey mais barato por grama de proteina': 'proteina: whey', 'whey custo-benefício': 'proteina: whey', 'iogurte proteico mais barato': 'proteina: iogurte+prote',
  });
});

test('o que tem de ficar de fora', () => {
  confere({
    'proteína mais barata sem carne': 'proteina: sem carne', 'proteina mais barata que não seja carne nem ovo': 'proteina: sem carne e ovo',
    'proteina mais barata sem ovo e sem leite': 'proteina: sem ovo e leite', 'proteina vegetariana mais barata': 'proteina: sem carne',
  });
  const [semCarne] = lerComidas('sem carne');
  assert.deepEqual(semCarne.fora, ['carne', 'porco', 'frango', 'peixe', 'embutido'], 'carne, dito assim, é qualquer bicho');
  const [semSoja] = lerComidas('que nao seja soja nem feijao');
  assert.deepEqual([semSoja.fora, semSoja.tira], [[], [['soja'], ['feijao']]]);
  const [semLactose] = lerComidas('sem lactose');
  assert.deepEqual([semLactose.lactose, semLactose.tira, semLactose.exige], [true, [], []]);
  const [semOsso, frango] = lerComidas('peito de frango sem osso e sem pele');
  assert.equal(semOsso.limpa, true);
  assert.deepEqual(frango.palavras, ['peito', 'frango']);
  assert.deepEqual(lerComidas('iogurte zero acucar')[0].exige, ['acucar']);
});

test('fibra, carboidrato e caloria: só com o pedido de comparar, porque também são nome de outras coisas', () => {
  confere({
    'fibra mais barata': 'fibra:', 'alimentos ricos em fibras': 'fibra:', 'aveia fibra mais barata': 'fibra: aveia',
    'carboidrato mais barato': 'carboidrato:', 'caloria mais barata': 'kcal:', 'mais calorias por real': 'kcal:',
    'fibra': null, 'esponja de fibra': null, 'baixo carboidrato': null, 'zero carboidrato': null, 'cerveja baixa caloria': null, 'sem fibra': null,
  });
});

test('o mais barato e o que está em oferta', () => {
  confere({
    'arroz mais barato': 'unidade: arroz', 'arroz por kg': 'unidade: arroz', 'o arroz mais barato da cidade': 'unidade: arroz', 'leite por litro': 'unidade: leite',
    'os 5 vinhos mais baratos': 'unidade: vinhos', '10 cervejas mais baratas da cidade': 'unidade: cervejas', '3 corações mais barato': 'unidade: 3 coracoes',
    'leite em pó mais barato da cidade': 'unidade: leite em po', 'menor preço de fralda xg': 'unidade: fralda xg', 'pao de queijo barato': 'unidade: pao de queijo',
    'café em promoção': 'desconto: cafe', 'ofertas de cerveja': 'desconto: cerveja', 'cerveja com desconto': 'desconto: cerveja',
  });
});

test('a barata também é um bicho', () => {
  confere({
    'isca para baratas': null, 'mata barata': null, 'veneno contra barata': null, 'inseticida moscas e baratas': null, 'spray baratas e formigas': null,
    'isca para barata mais barata': 'unidade: isca para barata', 'banana barata': 'unidade: banana', 'arroz e feijão baratos': 'unidade: arroz e feijao',
  });
});

test('o limite sem dizer reais, só no fim da frase; já "ovo com 30" são trinta ovos', () => {
  confere({ 'arroz até 20': 'relevancia: arroz até 20', 'arroz mais barato até 20': 'unidade: arroz até 20', 'proteína por menos de 15': 'proteina: até 15', 'ovo com 30': null, 'papel higienico com 12': null });
});

test('por rolo, por lata, por comprimido; no mercado, a cápsula é o café', () => {
  confere({ 'papel higiênico por rolo': 'unidade: papel higienico', 'preço por lata de cerveja': 'unidade: cerveja', 'café por cápsula': 'unidade: cafe capsula' });
  confere({ 'losartana preço por comprimido': 'unidade: losartana', 'omega 3 por cápsula': 'unidade: omega 3' }, 'farmacia');
});

test('a letra que é o nome da vitamina não some com as de ligação', () => {
  confere({ 'vitamina e mais barata': 'unidade: vitamina e', 'vitamina c mais barata': 'unidade: vitamina c' }, 'farmacia');
  assert.equal(soOProduto('leite tipo a'), 'leite tipo a');
});

test('"comida para gato" é a ração', () => {
  confere({ 'comida para gato mais barata': 'unidade: racao para gato', 'comida de cachorro mais barata': 'unidade: racao para cachorro' });
});

test('como a comida vem: em lata, congelada, defumada', () => {
  confere({ 'proteína de peixe em lata': 'proteina: peixe+lata', 'proteína congelada mais barata': 'proteina: congelada', 'proteína de porco defumado': 'proteina: porco+defumado' });
  const [c] = lerCriterio('proteína do peixe em lata mais barata').comidas;
  assert.deepEqual([c.prateleira.length, c.resto], [1, 'lata'], 'a prateleira de peixe, e o que sobrou para procurar nela');
});

test('proteína em oferta: a promoção vai junto com o nutriente', () => {
  assert.deepEqual([lerCriterio('proteína em promoção').nutriente, lerCriterio('proteína em promoção').promocao], ['proteina', true]);
  assert.equal(lerCriterio('proteína mais barata').promocao, false);
});

test('de um pedido, só o produto, com as palavras da pessoa', () => {
  const casos = {
    'Quero pão francês mais barato, por favor': 'pão francês', 'arroz de 5 kg de São Carlos': 'arroz de 5 kg', 'café em promoção no Tenda': 'café',
    'leite': 'leite', 'me vê um detergente aí': 'detergente', 'vitamina e': 'vitamina e',
  };
  for (const [frase, esperado] of Object.entries(casos)) assert.equal(soOProduto(frase), esperado, frase);
});

test('Veja, Quero e Aché são marcas, embora também sejam jeitos de pedir', () => {
  confere({ 'limpador veja mais barato': 'unidade: limpador veja', 'veja mais barato': 'unidade: veja', 'veja o arroz mais barato': 'unidade: arroz', 'molho de tomate quero mais barato': 'unidade: molho de tomate quero' });
  for (const nome of ['veja', 'Veja multiuso', 'milho Quero', 'dipirona Aché']) assert.equal(soOProduto(nome), nome);
  for (const pedido of ['quero milho', 'me vê um milho', 'veja o milho', 'ache milho', 'o milho que eu quero']) assert.equal(soOProduto(pedido), 'milho', pedido);
});

test('a loja dita na busca', () => {
  confere({
    'proteina mais barata no tenda': 'proteina: @tenda', 'proteína mais barata do Atacadão': 'proteina: @atacadao', 'arroz mais barato no savegnago': 'unidade: arroz @savegnago',
    'café no atacadão': 'relevancia: cafe @atacadao', 'tenda': null, 'proteina de frango mais barata na americanas': 'proteina: frango @americanas',
  });
  confere({ 'dipirona mais barata na nissei': 'unidade: dipirona @nissei', 'whey mais barato na drogaria são paulo': 'unidade: whey @drogariasp', 'fralda no rosário': 'relevancia: fralda @rosario' }, 'farmacia');
  assert.equal(resumo('arroz mais barato na nissei'), 'unidade: arroz na nissei', 'farmácia não é loja do modo mercado');
});

test('busca comum não é critério', () => {
  for (const q of ['nescal', 'bombril', 'leite de coco', 'coisa pra brigadeiro', 'arroz 5 kg', 'picanha', 'ofertas', 'mais barato', 'barato', 'sem glúten', '', '   ', 'feijão 1,5kg']) assert.equal(lerCriterio(q), null, q);
});

test('as palavras da comida saem no singular e sem as de ligação', () => {
  assert.deepEqual(palavrasDaComida('Barras de Proteínas'), ['barra', 'prote']);
  assert.deepEqual(palavrasDaComida('pães integrais'), ['pao', 'integral']);
  assert.deepEqual(palavrasDaComida('atuns, amendoins, pastéis e queijo minas'), ['atum', 'amendoim', 'pastel', 'e', 'queijo', 'mina']);
  assert.deepEqual(palavrasDaComida('Whey Protein Isolado'), ['whey', 'isolado']);
});

test('frase enorme ou estranha não prende o servidor', () => {
  const t0 = performance.now();
  for (const q of ['proteina '.repeat(200), `proteina sem ${'carne e '.repeat(100)}`, '((((', 'proteina \\ [', `mais barato ${'a '.repeat(500)}`, 'por '.repeat(300)]) lerCriterio(q);
  assert.ok(performance.now() - t0 < 500, `${Math.round(performance.now() - t0)} ms`);
});
