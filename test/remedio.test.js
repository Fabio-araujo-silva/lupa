import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composicao, dosesSeNegam, familiaFarmacia, lerRemedio, lerVariantes, outraComposicao, precoUnitarioFarmacia, tamanhoFarmacia, variantesBatem } from '../src/remedio.js';

const tamanho = (nome) => { const g = tamanhoFarmacia(nome); return g.confianca === 'baixa' ? null : `${g.total} ${g.un}`; };

test('tamanho: comprimidos contam, dose não', () => {
  const casos = {
    'Dipirona 500mg 10 Comprimidos': '10 un',
    'Dipirona 1g 10cpr Medley Genérico': '10 un',
    'Analgésico, Antitérmico e Anti-inflamatório Neosaldina 30mg + 300mg + 30mg 10 Drágeas': '10 un',
    'Vitamina D3 50.000 UI 8 Cápsulas': '8 un',
    'Koli D3 7.000Ui 10Comprimidos Revestidos': '10 un',
    'Dprev 2.000UI 60 Comp rev': '60 un',
    'Puran T4 Levotiroxina Sódica 88mcg 30 Comprimidos': '30 un',
    'Diad Levonorgestrel 1,5mg 1 Comprimido': '1 un',
    'Alginac 1000 15 Comprimidos Revestidos': '15 un',
    'Liromag 50/2,8Mg 30 Saches 1G': '30 un',
    'Carti Master Colágeno Hidrolisado em Pó 30 Sachês 12g cada': '30 un',
    'Pidomag Flac 12 Flaconetes 10ML': '12 un',
    'Lavitan A-Z Leve 90 Pague 60 Comprimidos': '90 un',
    'Yasmin 3 Cartelas de 21 Comprimidos': '63 un',
    'Centrum 60 + 30 comprimidos': '90 un',
    'Aerolin 100mcg Spray 200 Doses': '200 un',
    // nomes como os sites escrevem: número colado na palavra, abreviação, erro de digitação
    'Propranolol 40MG 30Comprimidos': '30 un',
    'Hidraplex Po Natural 4Env': '4 un',
    'Plenance Rosuvastatina Cálcica 10mg 90 Comprimdios Revestidos': '90 un',
    'Flogoral Pastilha X 12 Menta': '12 un',
    // somas: a cartela do anticoncepcional soma; "50+" é a idade de quem toma
    'Yasmin 21+7 Comprimidos': '28 un',
    'Yaz Drospirenona 3mg + Etinilestradiol 0,02mg 24 Comprimidos Revestidos + 4 Comprimidos Placebos': '28 un',
    'Adoless Gestodeno 0,060mg + Etinilestradiol 0,015mg 3 blísteres 28 Comprimidos Revestidos': '84 un',
    'Polivitamínico Centrum Select Mulher 50+ 30 comprimidos': '30 un',
    'Mounjaro Tirzepatida 7,5mg 4 Canetas preenchidas de 0,5ml Solução Injetável Subcutâneo': '4 un',
    'Volare 40MG Solução Injetável 6 Seringas 0,4ML Cada': '6 un',
  };
  for (const [nome, certo] of Object.entries(casos)) assert.equal(tamanho(nome), certo, nome);
});

test('tamanho: líquido em ml, creme em g; o que vem depois da barra é dose', () => {
  const casos = {
    'Dipirona 500mg/ml Gotas 20ml': '20 ml',
    'Dipirona 50mg/mL Solução Oral 100mL Medley Genérico': '100 ml',
    'Amoxicilina 250mg/5ml Suspensão 150ml': '150 ml',
    'Risperidona 1mg/ml 30ml + Seringa': '30 ml',
    'Ad-Til 50.000 U.I/ml + 10.000 U.I/ml Solução Oral com 20ml': '20 ml',
    'Cetoconazol 20mg/g + Dipropionato de Betametasona 0,64mg/g Genérico Cimed 30g Creme': '30 g',
    'Aciclovir 50mg/g Genérico Cimed 10g Creme': '10 g',
    'Shampoo Pantene Liso Extremo 400mL': '400 ml',
    'Shampoo Anticaspa Bozzano 3x1 200mL': '200 ml',
    'Souvenaid Kit 4x125ml Morango': '500 ml',
    'Whey Protein 1,8kg': '1800 g',
    'DIPIRONA 20ML GEOLAB': '20 ml',
  };
  for (const [nome, certo] of Object.entries(casos)) assert.equal(tamanho(nome), certo, nome);
});

test('tamanho: fralda pela quantidade (o kg é o do bebê) e objeto sem ml', () => {
  assert.equal(tamanho('Fralda Huggies Máxima Proteção G 9 a 12,5kg 92 Unidades'), '92 un');
  assert.equal(tamanho('Fralda Huggies Little Swimmers Praia e Piscina P/M 11 Fraldas'), '11 un');
  assert.equal(tamanho('Seringa Descartável 5ml 10 Unidades'), '10 un');
  assert.equal(tamanho('Mamadeira Avent 260ml'), null);
  assert.equal(tamanho('Balança Digital 180kg'), null);
});

test('tamanho: em "FPS30 L\'Oréal" não há 30 litros', () => {
  const g = tamanhoFarmacia('Creme Facial Antimarcas Dia FPS30 L’Oréal Paris Glycolic-Bright 49g');
  assert.deepEqual([g.total, g.un], [49, 'g']);
});

test('tamanho: "N unidades de X" e "X cada" multiplicam', () => {
  const casos = {
    'Sabonete Barra Protex Limpeza Profunda 3 Unidades de 85g': '255 g',
    'Probiótico Enterogermina Cabe no Bolso 5 Frascos de 5ml Cada': '25 ml',
    'Probiótico Enterogermina 5ml Sanofi 20 Frascos': '100 ml',
    'Tiras Accu-Chek Guide Kit Economy 3 Unidades 50 Cada': '150 un',
    'Tiras Accu-Chek Kit 3 Unidades com 50 Tiras Cada': '150 un',
    'Rinosoro Alto Volume Sachê cloreto de sódio 0,9% (30 sachês de 2,16g)': '30 un',
  };
  for (const [nome, certo] of Object.entries(casos)) assert.equal(tamanho(nome), certo, nome);
});

test('tamanho: na dúvida, nenhum', () => {
  assert.equal(tamanho('Kit Corega Creme Menta 40g + Centrum Select Homem 50+ 30 Comprimidos'), null, 'o preço é dos dois produtos');
  assert.equal(tamanho('Kit Pantene Micelar Shampoo 400mL + Condicionador 175mL'), null);
  assert.equal(tamanho('Kit Shampoo e Condicionador Probelle Liso 500mL'), null);
  assert.equal(tamanho('Creme Dental Colgate Total 12 90g 3 Unidades'), null);
  assert.equal(tamanho('Redoxon 1G Sabor Laranja'), null, '1 g é a dose');
  assert.equal(tamanho('Termômetro Digital'), null);
});

test('dose: escrita sempre do mesmo jeito', () => {
  const doses = (n) => lerRemedio(n).doses.join(' ');
  assert.equal(doses('Dipirona 1g 10 Comprimidos'), '1000mg');
  assert.equal(doses('Dipirona 1.000mg 10 Comprimidos'), '1000mg');
  assert.equal(doses('Puran T4 88mcg 30 Comprimidos'), '0.088mg');
  assert.equal(doses('Vitamina D3 50.000 UI 8 Cápsulas'), '50000ui');
  assert.equal(doses('Amoxicilina 250mg/5ml Suspensão 150ml'), '50mg/x');
  assert.equal(doses('Cetoconazol 2% Creme 30g'), doses('Cetoconazol 20mg/g 30g Creme'));
  assert.equal(doses('Liromag 50/2,8Mg 30 Saches 1G'), '1000mg 2.8mg 50mg');
  assert.equal(doses('Dorflex 50 Comprimidos'), '');
  assert.equal(doses('Ibuprofeno 50Mg Gotas 30Ml'), doses('Ibuprofeno 50mg/ml Genérico Medley 30ml'), 'vendido em ml, a dose é por ml');
  assert.equal(doses('Benicar TRIPLO 40/12,5/5Mg 30Comprimidos'), '12.5mg 40mg 5mg');
  assert.equal(doses('Sorine SSC 0,9% Jet Baby 0,9% 100ml'), '9mg/x');
  assert.equal(doses('Trezete 10MG + 10MG 60Comprimidos Revestidos'), '10mg 10mg', 'dois princípios ativos');
  assert.equal(doses('Amome Furoato De Mometasona 50mcg 9g 60 Doses Spray Nasal'), '0.05mg', '9 g é o peso do frasco');
  assert.equal(lerRemedio('Cloridrato de Metformina 500mg 30 Comprimidos de Liberação Prolongada').prolongada, true);
  assert.equal(lerRemedio('Amoxicilina 500mg Genérico EMS 21 Cápsulas').forma, 'capsula');
  assert.equal(lerRemedio('Dipirona 500mg/ml Gotas 20ml').forma, 'liquido');
  for (const nome of ['Massageol Aerosol 120Ml', 'Cataflam Pro Aerossol 60g']) assert.equal(lerRemedio(nome).forma, 'liquido', nome);
  assert.equal(lerRemedio('Propranolol 40MG 30Comprimidos').forma, 'comprimido');
  assert.equal(lerRemedio('Dprev 2.000UI 60 Comp rev').forma, 'comprimido');
  assert.equal(lerRemedio('Dexametasona 4,0mg Genérico EMS 10 Comprimdos').forma, 'comprimido');
  for (const nome of ['Complemento Alimentar Nutren Senior 370g', 'Systane Complete Lubrificante Ocular 10ml', 'Compressa de Gaze 10 Unidades', 'Drenison Curativo 200cm de Comprimento']) assert.equal(lerRemedio(nome).forma, null, nome);
  assert.equal(lerRemedio('Addera D3 5.000 UI 30 Capsulas Gel').forma, 'capsula');
  assert.equal(lerRemedio('Clexane Enoxaparina Sódica 40mg/0,4ml 6 Seringas + Safety Lock').forma, 'injetavel');
  assert.equal(lerRemedio('Risperidona 1mg/ml 30ml Solução Oral + Seringa Dosadora').forma, 'liquido');
});

test('preço de cada comprimido, e de 100 ml ou 100 g', () => {
  assert.deepEqual(precoUnitarioFarmacia(5, tamanhoFarmacia('Dipirona 500mg 10 Comprimidos')), { valor: 0.5, un: 'un' });
  assert.deepEqual(precoUnitarioFarmacia(10, tamanhoFarmacia('Dipirona 500mg/ml 20ml')), { valor: 50, un: '100 ml' });
  assert.deepEqual(precoUnitarioFarmacia(6, tamanhoFarmacia('Pomada 30g')), { valor: 20, un: '100 g' });
  assert.equal(precoUnitarioFarmacia(6, tamanhoFarmacia('Levonorgestrel 1,5mg 1 Comprimido')), null);
});

test('família: a quantidade sai da chave, a dose fica', () => {
  const f = (n) => familiaFarmacia(n, 'EMS');
  assert.equal(f('Losartana Potássica 50mg Genérico EMS 30 Comprimidos'), f('Losartana Potássica 50mg Genérico EMS 60 Comprimidos Revestidos'));
  assert.notEqual(f('Losartana Potássica 50mg Genérico EMS 30 Comprimidos'), f('Losartana Potássica 100mg Genérico EMS 30 Comprimidos'));
  assert.equal(f('Fralda Huggies Máxima Proteção G 92 Unidades'), f('Fralda Huggies Máxima Proteção G 48 Unidades'));
  assert.notEqual(f('Fralda Huggies Máxima Proteção G 92 Unidades'), f('Fralda Huggies Máxima Proteção XG 82 Unidades'));
});

test('insulina: cem unidades por ml, de qualquer jeito que o nome escreva', () => {
  const doses = (n) => lerRemedio(n).doses.join(' ');
  assert.equal(doses('Insulina Lantus 100U/ml Solução Injetável 1 Refil de 3ml'), '100ui/x', '"U/ml" também é unidade');
  assert.equal(doses('Insulina Humulin N Insulina Humana 1000UI 10ml 1 Frasco Ampola'), doses('Insulina Novolin N Insulina Humana 100UI/ml 10ml 1 Frasco Ampola'), 'o nome soma o frasco inteiro');
});

test('insulina: a ação é a letra do nome', () => {
  const acao = (n) => lerVariantes(n).insulina.join();
  assert.equal(acao('Insulina Novolin N Insulina Humana 100UI/ml 10ml'), 'nph');
  assert.equal(acao('Insunorm R Insulina Humana Regular 100UI/mL Frasco com 10mL'), 'regular');
  assert.equal(acao('Humalog Mix 25 KwikPen 3mL'), 'mistura 25');
  assert.equal(acao('Insulina Humulin 70/30 10ml'), 'mistura 70');
  assert.equal(acao('Caneta para Insulina Novo Pen'), '', 'a caneta vazia não é insulina');
  assert.equal(acao('Losartana Potássica 50mg'), '');
});

test('duas doses se negam, a não ser que uma seja a soma, uma parte ou a mesma sem o volume', () => {
  const negam = (a, b) => dosesSeNegam(lerRemedio(a), lerRemedio(b));
  assert.ok(negam('Brasart 160Mg 30Comprimidos', 'Brasart Valsartana 80mg 30 Comprimidos Revestidos'));
  assert.ok(!negam('Daflon 1000mg 30 Comprimidos', 'Daflon Diosmina 900mg + Hesperidina 100mg 30 Comprimidos'), 'a soma');
  assert.ok(!negam('Clexane 40mg 6 Seringas', 'Clexane Enoxaparina 40mg/0,4ml 6 Seringas'), 'a mesma, sem o volume');
  assert.ok(!negam('Neosaldina Dipirona 300mg 20 Drágeas', 'Neosaldina 30mg + 300mg + 30mg 20 Drágeas'), 'parte da fórmula');
  assert.ok(!negam('Dorflex 36 Comprimidos', 'Dorflex 300mg + 35mg + 50mg 36 Comprimidos'), 'um deles não diz');
  assert.ok(!negam('Dexclorfeniramina+Betametasona 2+0,25Mg Xarope 120Ml', 'Dexclorfeniramina 0,4mg/ml + Betametasona 0,05mg/ml Xarope 120ml'), 'uma por colher de 5 ml, a outra por ml');
  assert.ok(negam('Cefalexina 250mg/5ml Suspensão', 'Cefalexina 500mg/5ml Suspensão'), 'o dobro é outra dose');
});

test('gotas ou xarope, e a fase e a linha da fórmula infantil, separam dois nomes parecidos', () => {
  const batem = (a, b) => variantesBatem(lerVariantes(a), lerVariantes(b));
  assert.ok(!batem('Ambroxol Gotas 50ml', 'Ambroxol Xarope 120ml'));
  assert.ok(batem('Ambroxol 120ml', 'Ambroxol Xarope 120ml'), 'quem não diz não desmente');
  const formula = (nome) => { const { fase, linha } = lerVariantes(nome); return [fase.join(), linha.join()]; };
  assert.deepEqual(formula('Fórmula Infantil Nestlé NAN Comfor 1 800g'), formula('Fórmula Infantil NAN Comfor 0 a 6 meses 800g'));
  assert.deepEqual(formula('Aptamil Profutura Gold 2 800g'), ['6', 'aptamil gold profutura']);
  assert.ok(!batem('Nestogeno 2 800g', 'Nestogeno 1 800g'));
  assert.ok(!batem('NAN Supreme Pro 2 800g', 'NAN Comfor 2 800g'));
  assert.ok(!batem('Aptamil Premium 1 800g', 'Aptanutri Premium 3 800g'));
  assert.deepEqual(formula('Leite em Pó Ninho Integral 380g'), ['', ''], 'leite comum não tem fase');
});

test('kit de caixas: conta os comprimidos de todas', () => {
  assert.equal(tamanhoFarmacia('Kit Losartana Potássica 50mg Genérico EMS 30 Comprimidos 10 Unidades').total, 300);
  assert.equal(tamanhoFarmacia('Losartana Potássica 50mg Genérico EMS 30 Comprimidos').total, 30);
});

test('o que uma vitamina tem, pelo nome', () => {
  assert.deepEqual(composicao('Vitamina D3 2000UI + Zinco 20mg Biolab 30 Cápsulas'), ['d', 'zinco']);
  assert.deepEqual(composicao('Addera Cal 1.000 UI 30 Comprimidos'), ['calcio']);
  assert.deepEqual(composicao('DPrev Colecalciferol 1000UI 30 Comprimidos'), ['d']);
  const outra = (a, b) => outraComposicao(composicao(a), composicao(b));
  assert.ok(outra('Vitamina D 1000UI', 'Vitamina D3 1000UI + Zinco 20mg'));
  assert.ok(outra('Addera D3 1000UI', 'Addera Cal 1.000 UI'));
  assert.ok(!outra('Vitamina D 1000UI', 'DPrev 1000UI 30 Comprimidos'), 'nome que não diz nada não desmente');
});

test('diclofenaco de sódio é o sódico; xampu e pomada oftálmica são formas à parte', () => {
  const batem = (a, b) => variantesBatem(lerVariantes(a), lerVariantes(b));
  assert.ok(batem('Diclofenaco de Sódio 50Mg', 'Diclofenaco Sódico 50mg'));
  assert.ok(!batem('Diclofenaco de Potassio 50Mg', 'Diclofenaco Sódico 50mg'));
  assert.equal(lerRemedio('Shampoo Cetoconazol 20mg/ml Genérico 100ml').forma, 'xampu');
  assert.equal(lerRemedio('Epitezan Pomada Oftálmica 3,5g').forma, 'pomada oftalmica');
  assert.equal(lerRemedio('Prolopa Hbs 100/25mg Com 30 Cápsulas').prolongada, true);
});

test('os volumes da água oxigenada se leem escritos ou abreviados, e 10 não é 40', () => {
  const v = (nome) => lerVariantes(nome);
  assert.deepEqual([v('Água Oxigenada 10 Volumes Farmax 100ml').volumes, v('Água Oxigenada Cremosa 40 Vol Farmax 90ml').volumes], [['10'], ['40']]);
  assert.equal(variantesBatem(v('Água Oxigenada 10 Volumes Farmax 100ml'), v('Água Oxigenada Cremosa 40 Vol Farmax 90ml')), false);
  assert.equal(variantesBatem(v('Água Oxigenada 10 Volumes Farmax 100ml'), v('Água Oxigenada 10vol Rioquímica 1L')), true);
});
