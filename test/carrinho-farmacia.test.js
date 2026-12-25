// O carrinho da farmácia nunca troca dose, forma, liberação nem remédio. Os nomes são reais, das três farmácias.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarIndice } from '../src/busca.js';
import { candidatos, montarCarrinho, preparar, repetirCarrinho } from '../src/carrinho.js';
import { normalizar } from '../src/texto.js';

const FONTE = { drogariasp: 5, rosario: 6, nissei: 7 };
const LOJAS = Object.keys(FONTE);
let item = 0;
const p = (mercado, categoria, nome, preco, extra = {}) => ({
  fonte: FONTE[mercado], item: ++item, mercado, nome, marca: null, categoria, n: normalizar(nome), m: '',
  c: categoria.split(' > ').map(normalizar).join(' > '), preco, unit: null, un: null, ordem: 0, oferta: 0, disp: 1, p: item, ...extra,
});
const indice = (linhas) => criarIndice({ prepare: () => ({ all: async () => linhas }) }, 'sao-carlos', 'farmacia');
const pedir = (titulo, extra = {}) => ({ id: titulo, titulo, termos: [titulo], evitar: [], parecidos: [], qtd: 1, ...extra });

const nomeDe = (ind, x) => (x ? ind.linhas.find((l) => l.item === x.item).nome : null);
/** O primeiro de cada farmácia, a escolha e o aviso de um pedido só. */
function montar(ind, it, opcoes = {}) {
  const [pronto] = preparar(ind, [it]);
  const porLoja = candidatos(ind, pronto);
  const linha = montarCarrinho(ind, [pronto], { modo: 'qualquer', mercados: LOJAS, ...opcoes }).linhas[0];
  return { ...Object.fromEntries(LOJAS.map((m) => [m, nomeDe(ind, porLoja.get(m)?.[0])])), escolha: nomeDe(ind, linha.escolha), trocas: linha.alternativas.map((x) => nomeDe(ind, x)), confira: linha.confira };
}

const LOSARTANA = 'Medicamentos > Losartana Potássica', DIPIRONA = 'Medicamentos > Dipirona', DOR = 'Medicamentos > Dor e febre', PRESSAO = 'Medicamentos > Anti-hipertensivos';
const losartanas = [
  p('drogariasp', LOSARTANA, 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos', 12.9),
  p('drogariasp', LOSARTANA, 'Losartana Potássica 25mg Genérico EMS 30 Comprimidos', 2.9),
  p('drogariasp', LOSARTANA, 'Losartana Potássica 100mg Genérico EMS 30 Comprimidos', 19.9),
  p('rosario', PRESSAO, 'Losartana Potassica 50Mg 30Comprimidos', 14.13),
  p('nissei', 'Medicamentos > Pressão', 'Losartana Potássica 50mg 10 Comprimidos EMS Genérico', 4.98),
];

test('a dose pedida não muda, nem para sair mais barato', async () => {
  const ind = await indice(losartanas);
  const r = montar(ind, pedir('Losartana 50mg'));
  assert.equal(r.drogariasp, 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos');
  assert.equal(r.confira, null);
  assert.ok(!r.trocas.some((n) => /25mg|100mg/.test(n)), 'nem como troca');
  const falta = montar(ind, pedir('Losartana 75mg'));
  assert.deepEqual([falta.drogariasp, falta.rosario, falta.nissei, falta.escolha], [null, null, null, null], 'não tem 75 mg: não achei, em vez de outra dose');
});

test('sem dose no pedido, vale a mais comum da cidade e a tela pede para conferir', async () => {
  const ind = await indice(losartanas);
  const r = montar(ind, pedir('Losartana'));
  assert.match(r.escolha, /50mg/i);
  assert.equal(r.confira, 'dose');
});

test('respondeu que não é a de 50mg: vale a outra mais comum, ainda para conferir', async () => {
  const ind = await indice([...losartanas, p('rosario', PRESSAO, 'Aradois Losartana Potássica 100mg 30 comprimidos', 21.9)]);
  const r = montar(ind, pedir('Losartana', { evitar: ['hidroclorotiazida', '50mg'] }));
  assert.match(r.escolha, /100mg/);
  assert.equal(r.confira, 'dose');
  assert.ok([r.drogariasp, r.rosario, r.nissei, ...r.trocas].every((n) => !n || !/50 ?mg/i.test(n)));
});

test('"pode ser o genérico": sem a marca, os genéricos disputam na mesma dose', async () => {
  const ind = await indice([
    p('drogariasp', DOR, 'Analgésico e Antitérmico Novalgina 1g Dipirona Adulto 10 comprimidos', 23.09),
    p('drogariasp', DIPIRONA, 'Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos', 9.9),
    p('drogariasp', DIPIRONA, 'Dipirona Monoidratada 500mg Genérico EMS 10 Comprimidos', 3.9),
    p('rosario', DOR, 'Novalgina 1G 10Comprimidos', 22.67),
  ]);
  const termos = ['dipirona 1g', 'dipirona monoidratada 1g'];
  assert.equal(montar(ind, pedir('Novalgina 1g', { marca: null, termos })).escolha, 'Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos');
  assert.equal(montar(ind, pedir('Novalgina 1g', { marca: 'Novalgina', termos: ['novalgina 1g', ...termos] })).escolha, 'Novalgina 1G 10Comprimidos');
});

test('a caixa de 10 não é mais barata que a de 30', async () => {
  const ind = await indice(losartanas);
  const r = montar(ind, pedir('Losartana 50mg', { tamanho: '30 comprimidos' }));
  assert.equal(r.nissei, 'Losartana Potássica 50mg 10 Comprimidos EMS Genérico', 'é o que a Nissei tem');
  assert.equal(r.escolha, 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos', 'mas quem disputa o preço são as de 30');
});

test('liberação prolongada é outra compra', async () => {
  const M = 'Medicamentos > Cloridrato de Metformina';
  const ind = await indice([
    p('drogariasp', M, 'Metformina 500mg Genérico Prati Donaduzzi 30 Comprimidos Revestidos', 7.99),
    p('drogariasp', M, 'Glifage XR Cloridrato De Metformina 500mg 30 comprimidos', 9.99),
    p('rosario', 'Medicamentos > Antidiabéticos', 'Glifage XR 500Mg 30 Comprimidos de liberação prolongada', 6.42),
    p('nissei', 'Medicamentos > Diabetes', 'Cloridrato de Metformina 500mg 30 Comprimidos Prati-Donaduzzi Genérico', 8.78),
  ]);
  const comum = montar(ind, pedir('Metformina 500mg'));
  assert.equal(comum.rosario, null);
  assert.match(comum.escolha, /^Metformina 500mg/);
  assert.equal(comum.confira, 'liberacao', 'a pessoa não disse, e existem as duas');
  const xr = montar(ind, pedir('Glifage XR 500mg'));
  assert.deepEqual([xr.nissei, xr.confira], [null, null]);
  assert.match(xr.escolha, /^Glifage XR 500Mg 30 Comprimidos de libera/);
});

test('gotas não viram comprimido; 250mg/5ml é o que se chama de 250mg', async () => {
  const A = 'Medicamentos > Amoxicilina';
  const ind = await indice([
    p('drogariasp', DIPIRONA, 'Dipirona Monoidratada 500mg/ml Genérico EMS 20ml Gotas', 6.9),
    p('drogariasp', DIPIRONA, 'Dipirona Monoidratada 500mg Genérico EMS 10 Comprimidos', 3.9),
    p('rosario', DOR, 'Dipirona 500Mg/Ml Gotas 20Ml', 7.5),
    p('nissei', DOR, 'Dipirona 500mg 10 Comprimidos Cimed Genérico', 2.98),
    p('drogariasp', A, 'Amoxicilina 250mg/5ml Genérico EMS 150ml Suspensão', 13.99),
    p('drogariasp', A, 'Amoxicilina 500mg Genérico EMS 21 Cápsulas', 11.99),
  ]);
  const gotas = montar(ind, pedir('Dipirona gotas', { termos: ['dipirona'] }));
  assert.equal(gotas.nissei, null);
  assert.match(gotas.escolha, /20ml Gotas$/);
  assert.match(montar(ind, pedir('Amoxicilina 250mg')).escolha, /250mg\/5ml/);
});

test('quem pediu a marca leva a marca; genérico é a pessoa que decide', async () => {
  const ind = await indice([
    p('drogariasp', DIPIRONA, 'Analgésico e Antitérmico Novalgina 1g Dipirona Adulto 10 comprimidos', 23.09, { m: 'novalgina' }),
    p('nissei', DOR, 'Dipirona 1g 10 Comprimidos Cimed Genérico', 6.98),
    p('rosario', DOR, 'Dipirona 1G 10Comprimidos', 10.29),
  ]);
  const termos = ['dipirona 1g', 'novalgina 1g'];
  assert.match(montar(ind, pedir('Novalgina 1g', { marca: 'Novalgina', termos })).escolha, /Novalgina/);
  assert.match(montar(ind, pedir('Dipirona 1g', { termos })).escolha, /Cimed Genérico/, 'sem marca, vale o mais barato');
});

test('produto escolhido na ficha é achado nas outras pelo nome de verdade', async () => {
  const ind = await indice([
    p('drogariasp', DIPIRONA, 'Analgésico e Antitérmico Novalgina 1g Dipirona Adulto 10 comprimidos', 23.09),
    p('drogariasp', 'Medicamentos > Paracetamol', 'Analgésico e Antitérmico Tylenol 750mg 20 Comprimidos', 9.9),
    p('rosario', DOR, 'Novalgina 1G 10Comprimidos', 22.67),
    p('nissei', DOR, 'Analgésico Novalgina 1g 10 Comprimidos', 22.89),
    p('nissei', DOR, 'Dipirona 1g 10 Comprimidos Cimed Genérico', 6.98),
  ]);
  const base = ind.linhas[0];
  // a tela manda as primeiras palavras do nome, e na farmácia elas são a classe
  const r = montar(ind, pedir(base.nome, { termos: ['Analgésico e Antitérmico'], fixo: { fonte: base.fonte, item: base.item } }));
  assert.equal(r.escolha, base.nome, 'fica o que a pessoa escolheu');
  assert.equal(r.rosario, 'Novalgina 1G 10Comprimidos');
  assert.equal(r.nissei, 'Analgésico Novalgina 1g 10 Comprimidos');
  assert.ok(r.trocas.includes('Dipirona 1g 10 Comprimidos Cimed Genérico'), 'o genérico aparece para trocar');
  assert.ok(!r.trocas.some((n) => /Tylenol/.test(n)));
});

test('o mesmo código de barras vale com o nome escrito de outro jeito', async () => {
  const C = 'Medicamentos > Hepatoprotetores';
  const ind = await indice([
    p('drogariasp', 'Medicamentos > Silimarina', 'Hepatoprotetor Silimalon 100mg + 70mg 30 Comprimidos Revestidos', 60, { p: 9001 }),
    p('rosario', C, 'Silimalon 100Mg 30Drageas', 52, { p: 9001 }),
  ]);
  const base = ind.linhas[0];
  assert.equal(montar(ind, pedir(base.nome, { fixo: { fonte: base.fonte, item: base.item } })).rosario, 'Silimalon 100Mg 30Drageas');
});

const NASAL = 'Medicamentos > Alergia e rinite';
const naridrins = [
  p('drogariasp', 'Medicamentos > Cloridrato de Nafazolina', 'Naridrin Cloridrato de Nafazolina 1mg/ml + Maleato de Mepiramina 0,2mg/ml + Dexpantenol 5mg/ml 30ml Solução Nasal', 19.59),
  p('nissei', NASAL, 'Naridrin 12 Horas Solução Nasal 30mL', 17.49),
  p('nissei', NASAL, 'Naridrin Adulto Solução Nasal 15mL EMS', 13.39),
  p('nissei', NASAL, 'Naridrin Infantil Solução Nasal 15mL', 12.95),
];

test('mesma marca não é o mesmo remédio: nome sem dose e com palavra a mais não herda a fórmula', async () => {
  const ind = await indice(naridrins);
  const comum = montar(ind, pedir('Naridrin'));
  assert.match(comum.escolha, /Nafazolina/);
  assert.equal(comum.nissei, null, 'nenhum dos três da Nissei diz que é o comum');
  assert.equal(montar(ind, pedir('Naridrin infantil')).escolha, 'Naridrin Infantil Solução Nasal 15mL');
  assert.equal(montar(ind, pedir('Naridrin 12 horas', { termos: ['naridrin'] })).escolha, 'Naridrin 12 Horas Solução Nasal 30mL');
});

test('nome sem dose vale quando a marca só tem uma', async () => {
  const D = 'Medicamentos > Cafeína + Citrato de Orfenadrina + Dipirona';
  const ind = await indice([
    p('drogariasp', D, 'Analgésico e Relaxante Muscular Dorflex 300mg + 35mg + 50mg 36 Comprimidos', 19.9, { m: 'dorflex' }),
    p('drogariasp', D, 'Analgésico, Relaxante Muscular e Antitérmico Dorflex Max 600mg + 70mg + 100mg 8 Comprimidos', 15.99, { m: 'dorflex' }),
    p('drogariasp', DIPIRONA, 'Analgésico Dorflex Uno Enxaqueca 1g 20 Comprimidos', 29.19, { m: 'dorflex' }),
    p('rosario', DOR, 'Dorflex Analgésico e Relaxante Muscular 36 comprimidos', 21.81),
    p('nissei', DOR, 'Dorflex 36 Comprimidos', 19.95),
    p('nissei', DOR, 'Dorflex Max 8 Comprimidos', 14.39),
    p('drogariasp', DIPIRONA, 'Analgésico e Antitérmico Novalgina 1g 10 Comprimidos', 23.09),
    p('drogariasp', DIPIRONA, 'Analgésico e Antitérmico Novalgina 500mg 10 Comprimidos', 13.09),
    p('nissei', DOR, 'Novalgina 10 Comprimidos', 9.9),
  ]);
  const r = montar(ind, pedir('Dorflex'));
  assert.deepEqual([r.rosario, r.nissei], ['Dorflex Analgésico e Relaxante Muscular 36 comprimidos', 'Dorflex 36 Comprimidos']);
  assert.match(r.drogariasp, /300mg \+ 35mg \+ 50mg/);
  assert.equal(montar(ind, pedir('Dorflex Max')).nissei, 'Dorflex Max 8 Comprimidos');
  assert.equal(montar(ind, pedir('Novalgina 1g')).nissei, null, 'pode ser a de 500 mg: na dúvida, não');
});

test('categoria errada do site não entra no carrinho', async () => {
  const E = 'Medicamentos > Maleato de Enalapril';
  const ind = await indice([
    ...['EMS', 'Biolab', 'Germed'].map((lab) => p('drogariasp', E, `Maleato de Enalapril 5mg Genérico ${lab} 30 Comprimidos`, 19.99)),
    p('drogariasp', E, 'Olanzapina 5mg Genérico Biolab 30 Comprimidos', 1.99),
    p('drogariasp', 'Medicamentos > Olanzapina', 'Olanzapina 10mg Genérico Biolab 30 Comprimidos', 30),
  ]);
  const r = montar(ind, pedir('Enalapril 5mg'));
  assert.match(r.escolha, /Enalapril/);
  assert.ok(!r.trocas.some((n) => /Olanzapina/.test(n)));
});

test('fora dos remédios: fralda, protetor, soro e vitamina', async () => {
  const BEBE = 'Mãe e bebê > Fraldas', SOL = 'Pele > Protetor solar', SORO = 'Curativos e aparelhos > Soro Fisiológico';
  const ind = await indice([
    p('drogariasp', BEBE, 'Fralda Huggies Máxima Proteção XG 58 Unidades', 103.99),
    p('drogariasp', BEBE, 'Fralda Huggies Máxima Proteção G 66 Unidades', 63.99),
    p('rosario', 'Higiene pessoal > Fralda adulto', 'Fralda Bigfral Moviment Unissex G/XG 7 unidades', 28.49),
    p('rosario', 'Higiene pessoal > Fralda adulto', 'Roupa Íntima Plenitud Protect Plus G/XG 8 unidades', 39.9),
    p('drogariasp', SOL, 'Protetor Solar Sundown Praia e Piscina FPS50 200ml', 29.99),
    p('rosario', SOL, "Protetor Solar Expertise Facial L'Oréal PFS30 Antirrugas 40G", 26.99),
    p('drogariasp', SORO, 'Soro Fisiológico ADV 0,9% 500ml', 10.99),
    p('nissei', SORO, 'Soro Fisiológico 0.9% ADV 10 Ampolas de 5ml', 6.9),
    p('rosario', SORO, 'Soro Fisiologico Ampola 10ML', 1.99),
    p('drogariasp', 'Vitaminas e suplementos > Vitamina C', 'Vitamina C 1g Genérico EMS 10 Comprimidos Efervescentes', 9.9),
    p('nissei', 'Vitaminas e suplementos > Vitamina C', 'Vitamina C 1g 10 Comprimidos Efervescentes', 8.9),
    p('rosario', 'Pele > Rosto', 'Garnier Skinactive Facial Uniform&Matte Vitamina C 15G', 5.99),
  ]);
  const fralda = montar(ind, pedir('Fralda XG', { termos: ['fralda'] }));
  assert.match(fralda.escolha, /Huggies Máxima Proteção XG/);
  assert.equal(fralda.rosario, null, 'fralda de adulto tem o mesmo tamanho no nome');
  assert.match(montar(ind, pedir('Fralda geriátrica G', { termos: ['fralda'] })).escolha, /Bigfral|Plenitud/);
  assert.equal(montar(ind, pedir('Protetor solar FPS 50', { termos: ['protetor solar'] })).rosario, null);
  const soro = montar(ind, pedir('Soro fisiológico', { tamanho: '500ml' }));
  assert.deepEqual([soro.escolha, soro.rosario, soro.nissei], ['Soro Fisiológico ADV 0,9% 500ml', null, null]);
  assert.equal(montar(ind, pedir('Vitamina C')).rosario, null, 'creme com vitamina C não é vitamina C');
});

/** Um produto escolhido na ficha: `i` é a posição dele no índice. */
const daFicha = (ind, i, extra = {}) => { const l = ind.linhas[i]; return pedir(l.nome.slice(0, 60), { termos: [l.nome.split(' ').slice(0, 2).join(' ')], fixo: { fonte: l.fonte, item: l.item, nome: l.nome }, ...extra }); };

test('a mesma marca em outra forma não serve: o comprimido não vira o antisséptico em spray', async () => {
  const ind = await indice([
    p('drogariasp', 'Medicamentos > Cetoprofeno', 'Anti-inflamatório Profenid Cetoprofeno 100mg 20 Comprimidos', 45.9),
    p('rosario', 'Curativos e aparelhos > Dor muscular', 'Profenid Spray 45Ml', 18.9),
    p('nissei', DOR, 'Profenid 100mg 20 Comprimidos', 46.9),
  ]);
  const r = montar(ind, daFicha(ind, 0));
  assert.deepEqual([r.rosario, r.nissei], [null, 'Profenid 100mg 20 Comprimidos']);
});

test('a mesma marca, guardada em outro setor e com a forma escrita de outro jeito, serve', async () => {
  const OLHOS = 'Medicamentos > Colírio';
  const ind = await indice([
    p('nissei', OLHOS, 'Colírio Lubrificante Systane Complete 10ml', 89.9),
    p('drogariasp', 'Pele > Olhos', 'Systane Complete Lubrificante Ocular 10ml', 84.9),
    p('nissei', OLHOS, 'Alphagan Z 0,10% Solução 5ml', 99.9),
    p('rosario', 'Pele > Olhos', 'Alphagan Z Colírio 5Ml', 95.9),
  ]);
  assert.equal(montar(ind, daFicha(ind, 0)).drogariasp, 'Systane Complete Lubrificante Ocular 10ml');
  assert.equal(montar(ind, daFicha(ind, 2)).rosario, 'Alphagan Z Colírio 5Ml');
});

test('gotas e xarope não se trocam, porque a dose de cada colher é outra', async () => {
  const S = 'Medicamentos > Maleato de Dexclorfeniramina + Betametasona';
  const gotas = p('drogariasp', S, 'Celestamine Maleato de Dexclorfeniramina 2mg/ml + Betametasona 0,25mg/ml Gotas 20ml', 60.3);
  // o nome da Rosário dá a dose da colher de 5 ml; o da Drogaria São Paulo, a de 1 ml
  const nela = p('rosario', 'Medicamentos > Alergia e rinite', 'Dexclorfeniramina+Betametasona 2+0,25Mg Xarope 120Ml', 17.39, { p: 7001 });
  const igual = p('drogariasp', S, 'Maleato de Dexclorfeniramina 0,4mg/ml + Betametasona 0,05mg/ml Genérico EMS 120ml Xarope', 8.59, { p: 7001 });
  const com = async (...ls) => montar(await indice([nela, ...ls]), pedir('Dexclorfeniramina+Betametasona', { termos: ['Dexclorfeniramina+Betametasona'], fixo: { fonte: nela.fonte, item: nela.item, nome: nela.nome } })).drogariasp;
  assert.equal(await com(gotas, igual), igual.nome, 'o mesmo código de barras, com a dose escrita de outro jeito');
  assert.equal(await com(gotas), null);
});

test('creme, pomada e gel do mesmo remédio são compras diferentes', async () => {
  const PELE = 'Medicamentos > Antifúngicos';
  const ind = await indice([
    p('drogariasp', PELE, 'Candicort Creme Dermatológico 30g', 44.59),
    p('nissei', PELE, 'Candicort Pomada 30g', 30.9),
    p('nissei', PELE, 'Candicort Creme 30g', 39.9),
    p('rosario', PELE, 'Candicort Pomada 30G', 32.9),
  ]);
  for (const it of [daFicha(ind, 0), pedir('Candicort creme')]) {
    const r = montar(ind, it);
    assert.deepEqual([r.nissei, r.rosario, r.confira], ['Candicort Creme 30g', null, null], it.titulo);
  }
  // pediu o gel e só há creme e pomada na cidade: vai um deles, e a tela pede para conferir
  const gel = montar(ind, pedir('Candicort gel'));
  assert.ok(gel.escolha);
  assert.equal(gel.confira, 'forma');
});

test('a pomada que outra farmácia guarda em "bebê": o nome igual vem antes, e o creme pede para conferir', async () => {
  const BEBE = 'Mãe e bebê > Assaduras';
  const ind = await indice([
    p('rosario', 'Medicamentos > Assaduras', 'Hipoglós Pomada 45G', 25.9),
    p('nissei', BEBE, 'Creme Hipoglós 45g', 19.9),
    p('nissei', BEBE, 'Pomada Hipoglós 45g', 23.9),
    p('drogariasp', BEBE, 'Creme Hipoglós 45g', 21.9),
  ]);
  const it = daFicha(ind, 0);
  const r = montar(ind, it);
  assert.deepEqual([r.nissei, r.drogariasp, r.confira], ['Pomada Hipoglós 45g', 'Creme Hipoglós 45g', null]);
  assert.equal(montar(ind, it, { modo: 'mercado', mercado: 'drogariasp' }).confira, 'forma');
});

test('a pomada que está em outro setor vem antes do aerossol da mesma marca, mesmo mais cara', async () => {
  const DOR = 'Curativos e aparelhos > Dor muscular';
  const ind = await indice([
    p('rosario', 'Medicamentos > Anti-inflamatórios', 'Massageol Pomada 15G', 12.9),
    p('nissei', DOR, 'Massageol Aerossol 120mL', 18.9),
    p('nissei', DOR, 'Massageol 30g Pomada Dermatológica', 21.9),
  ]);
  assert.equal(montar(ind, daFicha(ind, 0)).nissei, 'Massageol 30g Pomada Dermatológica');
});

test('fórmula infantil: cada fase é outra compra, e a linha também', async () => {
  const BEBE = 'Mãe e bebê > Fórmula infantil';
  const ind = await indice([
    p('drogariasp', BEBE, 'Fórmula Infantil NAN Comfor 1 Nestlé 0 a 6 meses 800g', 79.9),
    p('rosario', BEBE, 'NAN Comfor 2 800G', 60),
    p('rosario', BEBE, 'NAN Supreme Pro 1 800G', 70),
    p('nissei', BEBE, 'Fórmula Infantil Nestlé NAN Comfor 1 800g', 82.9),
  ]);
  const r = montar(ind, daFicha(ind, 0));
  assert.deepEqual([r.rosario, r.nissei], [null, 'Fórmula Infantil Nestlé NAN Comfor 1 800g']);
});

test('o que saiu do catálogo: a dose vem do nome inteiro, e a fralda não segue regra de remédio', async () => {
  const DIABETES = 'Medicamentos > Diabetes', BEBE = 'Mãe e bebê > Fraldas';
  const ind = await indice([
    p('drogariasp', 'Medicamentos > Cloridrato de Metformina + Glibenclamida', 'Glucovance Cloridrato De Metformina 500mg + Glibenclamida 2,5mg 30 Comprimidos Revestidos', 47.9),
    p('nissei', DIABETES, 'Glucovance 500mg + 2,5mg 30 Comprimidos', 46.27),
    p('rosario', DIABETES, 'Glucovance 500Mg+5Mg 30Comprimidos', 59.9),
    p('drogariasp', BEBE, 'Fralda Huggies Máxima Proteção G 66 Unidades', 63.99),
    p('nissei', BEBE, 'Fralda Pampers Confort Sec G 60 Unidades', 69.9),
  ]);
  const sumiu = (nome, termo) => montar(ind, pedir(nome.slice(0, 60), { termos: [termo], fixo: { fonte: 5, item: 987654, nome } }));
  const g = sumiu('Glucovance Cloridrato De Metformina 500mg + Glibenclamida 5mg 30 Comprimidos Revestidos', 'glucovance');
  assert.equal(g.escolha, 'Glucovance 500Mg+5Mg 30Comprimidos');
  assert.equal(g.nissei, null, 'cortado em 60 letras, o nome perdia o "mg" do 5 e valia a de 2,5');
  assert.equal(sumiu('Fralda Huggies Máxima Proteção G 70 Unidades', 'fralda huggies').drogariasp, 'Fralda Huggies Máxima Proteção G 66 Unidades');
});

test('sem tamanho pedido, a embalagem de bolso não ganha da normal que custa quase o mesmo', async () => {
  const PELE = 'Pele > Protetor solar';
  const ind = await indice([
    p('drogariasp', PELE, 'Protetor Solar Loção FPS 50 Cenoura & Bronze Frasco 110ml', 37.44),
    p('nissei', PELE, 'Protetor Solar Facial Sunmax Sensitive Pocket FPS 50 25mL', 32.95),
    p('nissei', PELE, 'Protetor Solar Facial Sunmax Sensitive FPS 50 50mL', 89.9),
    p('rosario', PELE, 'Mustela Protetor Solar Infantil FPS50 Loção 100Ml', 135.49),
  ]);
  const r = montar(ind, pedir('protetor solar fps 50'));
  assert.equal(r.escolha, 'Protetor Solar Loção FPS 50 Cenoura & Bronze Frasco 110ml');
  assert.equal(r.nissei, 'Protetor Solar Facial Sunmax Sensitive Pocket FPS 50 25mL', 'lá a normal custa bem mais: fica a mais barata');
  assert.equal(montar(ind, pedir('protetor solar fps 50 25ml')).escolha, 'Protetor Solar Facial Sunmax Sensitive Pocket FPS 50 25mL', 'pediu a pequena, leva a pequena');
});

test('repetir a compra: a referência é o que a pessoa levou, não o que ela escreveu', async () => {
  const ind = await indice(losartanas);
  const it = pedir('Losartana');
  const cem = ind.linhas.find((l) => /100mg/.test(l.nome));
  const r = repetirCarrinho(ind, [it], [{ id: it.id, fonte: cem.fonte, item: cem.item, preco: 19.9, nome: cem.nome }], { modo: 'qualquer', mercados: LOJAS }).linhas[0];
  assert.match(nomeDe(ind, r.escolha), /100mg/);
  assert.ok(r.alternativas.every((x) => /100mg/i.test(nomeDe(ind, x))));
  // o produto saiu do site: vale o nome guardado
  const sumiu = repetirCarrinho(ind, [it], [{ id: it.id, fonte: 5, item: 999999, preco: 9, nome: 'Losartana Potássica 25mg Genérico Medley 30 Comprimidos' }], { modo: 'qualquer', mercados: LOJAS }).linhas[0];
  assert.match(nomeDe(ind, sumiu.escolha), /25mg/);
});

test('o que a IA vetou sai da conta', async () => {
  const ind = await indice(losartanas);
  const it = pedir('Losartana 50mg');
  const primeiro = montarCarrinho(ind, [it], { modo: 'qualquer', mercados: LOJAS }).linhas[0].escolha;
  const veto = new Map([[it.id, new Set([primeiro.item])]]);
  const depois = montarCarrinho(ind, preparar(ind, [it], [], veto), { modo: 'qualquer', mercados: LOJAS, veto }).linhas[0];
  assert.notEqual(depois.escolha.item, primeiro.item);
  assert.match(nomeDe(ind, depois.escolha), /50mg/i);
});

/** O que a Nissei tem no lugar do produto da Drogaria São Paulo escolhido na ficha. */
const naOutra = async (categoria, meu, ...delas) => {
  const ind = await indice([p('drogariasp', categoria, meu, 50), ...delas.map((nome, k) => p('nissei', categoria, nome, 20 + k))]);
  return montar(ind, daFicha(ind, 0)).nissei;
};
const troca = async (categoria, meu, dela) => assert.equal(await naOutra(categoria, meu, dela), dela, `${dela} serve no lugar de ${meu}`);
const naoTroca = async (categoria, meu, dela) => assert.equal(await naOutra(categoria, meu, dela), null, `${dela} não serve no lugar de ${meu}`);

test('tintura: o número e a cor são a compra', async () => {
  const c = 'Cabelos > Tinturas';
  await naoTroca(c, 'Tintura Biocolor Mini Kit Creme 5.0 Castanho Claro', 'Tintura Biocolor Mini Kit Creme 7.3 Louro Leve');
  await naoTroca(c, 'Tintura Koleston Louro Médio', 'Tintura Koleston Castanho Médio');
  await troca(c, 'Tintura Biocolor Mini Kit 5.0 Castanho Claro', 'Tintura Biocolor Mini Kit 50 Castanho Claro');
});

test('água oxigenada: a de 10 volumes limpa machucado, a de 40 descolore o cabelo', async () => {
  const c = 'Curativos e Aparelhos > Água Oxigenada';
  await naoTroca(c, 'Água Oxigenada 10 Volumes Farmax 100ML', 'Água Oxigenada Cremosa Farmax 40 Volumes 90ml');
  await troca(c, 'Água Oxigenada 10 Volumes Farmax 100ML', 'Água Oxigenada Farmax 10 Vol 100ml');
});

test('a marca que vem depois do número também conta', async () => {
  const c = 'Pele > Protetor Solar', meu = 'Protetor Solar Facial com Cor 01 FPS 60 Bioderma Photoderm XDefense 40ml';
  const ind = await indice([
    p('drogariasp', c, meu, 102.99, { m: 'bioderma' }), p('nissei', c, 'Protetor Solar Facial com Cor FPS 60 Darrow Actine 40g', 59.95), p('rosario', c, 'Protetor Solar Facial Bioderma Photoderm com Cor 1 FPS60 40ml', 99.9, { m: 'bioderma' }),
  ]);
  const r = montar(ind, daFicha(ind, 0));
  assert.deepEqual([r.nissei, r.rosario], [null, 'Protetor Solar Facial Bioderma Photoderm com Cor 1 FPS60 40ml']);
});

test('protetor com cor: nem sem cor, nem de outro tom de pele', async () => {
  const c = 'Pele > Protetor Solar';
  await naoTroca(c, 'Protetor Solar Facial Ever Care FPS70 Sem Cor 40g', 'Protetor Solar Facial Ever Care FPS 70 com Cor Médio 40g');
  await naoTroca(c, 'Protetor Solar Facial Episol FPS 50 Color Pele Morena 10g', 'Protetor Solar Facial Episol FPS 50 Color Pele Clara 10g');
  // "Sem Cor 40g" não é o tom 4, e "FPS70" é o mesmo que "FPS 70"
  await troca(c, 'Protetor Solar Facial Ever Care FPS70 Sem Cor 40g', 'Protetor Solar Facial Ever Care FPS 70 Sem Cor 50g');
});

test('absorvente com e sem abas, preservativo grande, escova de criança', async () => {
  await naoTroca('Higiene Pessoal > Absorvente', 'Absorvente Externo Sempre Livre Adapt Sem Abas 8 Unidades', 'Absorvente Sempre Livre Adapt com Abas 8 Unidades');
  await troca('Higiene Pessoal > Absorvente', 'Absorvente Sempre Livre Adapt com Abas 8 Unidades', 'Absorvente Externo Sempre Livre Adapt com Abas 8 Unidades');
  await naoTroca('Higiene Pessoal > Preservativo', 'Preservativo Prudence Extra Large 3 Unidades', 'Preservativo Prudence Clássico 3 Unidades');
  await naoTroca('Higiene Pessoal > Escova Dental', 'Escova Dental Colgate Infantil Minions 1 Unidade', 'Escova Dental Colgate Classic Clean 1 Unidade');
});

test('a medida: seringa em ml, meia de compressão pelo tamanho, chupeta pelos meses', async () => {
  const c = 'Curativos e Aparelhos > Seringa';
  await naoTroca(c, 'Seringa Medix 3mL Estéril', 'Seringa Medix 5mL');
  await naoTroca(c, 'Seringa Medix 1mL Insulina', 'Seringa Medix 1mL Luer Slip');
  await troca(c, 'Seringa Medix 5mL', 'Seringa SR Medix Luer Slip 5ml');
  const m = 'Curativos e Aparelhos > Meias Compressão';
  await naoTroca(m, 'Meia Calça Média Compressão 18-21 Natural M Ativa', 'Meia Calça Média Compressão 18-21 Natural G Ativa');
  await naoTroca('Mãe e Bebê > Chupetas', 'Chupeta NUK Genius 0-6 meses', 'Chupeta NUK Genius 6-18 meses');
});

test('o kit não é o produto sozinho; o "+" colado no nome não faz dele um kit', async () => {
  const c = 'Cabelos > Shampoo e Condicionador';
  await naoTroca(c, 'Kit Seda Ceramidas Shampoo 325ml + Condicionador 325ml', 'Shampoo Seda Ceramidas 325ml');
  await troca(c, 'Kit Seda Ceramidas Shampoo 325ml + Condicionador 325ml', 'Seda Ceramidas Shampoo 325ml + Condicionador 325ml');
  await naoTroca(c, 'Kit Seda Bambu Shampoo 325ml + Condicionador 325ml', 'Shampoo Seda Bambu+Ricino 325ml');
  await troca(c, 'Shampoo Antiqueda+ Darrow 200ml', 'Shampoo Darrow Antiqueda 200ml');
});

test('sem o tamanho no nome, vale quantos vêm: o sabonete avulso não faz o preço do pacote', async () => {
  const c = 'Higiene Pessoal > Sabonetes';
  const ind = await indice([
    p('drogariasp', c, 'Sabonete em Barra Dove Original Leve 6', 24), p('nissei', c, 'Sabonete em Barra Dove Original', 4.5), p('rosario', c, 'Sabonete em Barra Dove Original 6 Unidades', 26),
  ]);
  const r = montar(ind, daFicha(ind, 0));
  assert.equal(r.escolha, 'Sabonete em Barra Dove Original Leve 6');
  const linha = montarCarrinho(ind, preparar(ind, [daFicha(ind, 0)]), { modo: 'um', mercados: LOJAS });
  assert.deepEqual(linha.porMercado.map((m) => [m.mercado, m.outroTamanho]), [['drogariasp', 0], ['rosario', 0], ['nissei', 1]], 'a tela avisa que lá é outra quantidade');
});
