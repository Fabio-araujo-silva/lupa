// O pedido escrito do jeito que as pessoas escrevem, sem IA, até a escolha do carrinho. Os nomes e os preços são os
// das três farmácias em 24/12/2026. Cada teste é um erro que já aconteceu: remédio trocado sem ninguém avisar.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarIndice } from '../src/busca.js';
import { limparItens, montarCarrinho } from '../src/carrinho.js';
import { pedidoSimples } from '../src/pedido-simples.js';
import { normalizar } from '../src/texto.js';

const FONTE = { drogariasp: 5, rosario: 6, nissei: 7 };
const LOJAS = Object.keys(FONTE);
let item = 0;
const p = (mercado, categoria, nome, preco, extra = {}) => ({
  fonte: FONTE[mercado], item: ++item, mercado, nome, marca: null, categoria, n: normalizar(nome), m: '',
  c: categoria.split(' > ').map(normalizar).join(' > '), preco, unit: null, un: null, ordem: 0, oferta: 0, disp: 1, p: item, ...extra,
});
const dsp = (folha, nome, preco, extra) => p('drogariasp', `Medicamentos > ${folha}`, nome, preco, extra);
const ros = (nome, preco, extra) => p('rosario', 'Medicamentos > Outros medicamentos', nome, preco, extra);
const nis = (nome, preco, extra) => p('nissei', 'Medicamentos', nome, preco, extra);
const indice = (linhas) => criarIndice({ prepare: () => ({ all: async () => linhas }) }, 'sao-carlos', 'farmacia');

/** O que o carrinho põe em cada item do pedido: [{ titulo, nome, confira }]. */
function pedir(ind, texto) {
  const r = montarCarrinho(ind, limparItens(pedidoSimples(texto, 'farmacia').itens), { modo: 'qualquer', mercados: LOJAS });
  return r.linhas.map((l) => ({ titulo: l.titulo, nome: l.escolha ? ind.linhas.find((x) => x.item === l.escolha.item).nome : null, confira: l.confira }));
}
const um = (ind, texto) => { const r = pedir(ind, texto); assert.equal(r.length, 1, `"${texto}" é um item só`); return r[0]; };

const LOSARTANA = 'Losartana Potássica';
const losartanas = [
  dsp(LOSARTANA, 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos', 3.99),
  dsp(LOSARTANA, 'Losartana Potássica 100mg Genérico EMS 30 Comprimidos', 9.99),
  dsp('Hidroclorotiazida + Losartana Potássica', 'Losartana Potássica 50mg + Hidroclorotiazida 12,5mg Genérico EMS 30 Comprimidos', 2.5),
];

test('a dose depois da vírgula é do remédio de antes, e uma dose sozinha não é item', async () => {
  const ind = await indice(losartanas);
  assert.equal(um(ind, 'losartana, 50mg').nome, 'Losartana Potássica 50mg Genérico EMS 30 Comprimidos');
  assert.deepEqual(pedir(ind, 'losartana 50mg e 100mg').map((x) => x.nome), ['Losartana Potássica 50mg Genérico EMS 30 Comprimidos', 'Losartana Potássica 100mg Genérico EMS 30 Comprimidos']);
  assert.deepEqual(pedir(ind, '50mg'), []);
});

test('"vitamina e" não é cortada no "e"', async () => {
  const V = 'Vitaminas e suplementos > Vitamina';
  const ind = await indice([
    p('drogariasp', V, 'Vitamina E 400mg Biolab 30 Gelatinosas Moles', 32.39),
    p('drogariasp', V, 'Vitamina C 500mg Neo Química 30 Comprimidos', 12.9),
  ]);
  assert.equal(um(ind, 'vitamina e 400mg').nome, 'Vitamina E 400mg Biolab 30 Gelatinosas Moles');
});

const insulinas = [
  dsp('Insulina Humana', 'Insulina Novolin N Insulina Humana 100UI/ml 10ml 1 Frasco Ampola', 41.59),
  dsp('Insulina Humana', 'Insulina Humulin N Insulina Humana 1000UI 10ml 1 Frasco Ampola', 69.59),
  dsp('Insulina Lispro', 'Insulina Humalog Insulina Lispro 100UI/ml 2 Unidades com 3ml Refil', 130.99),
  ros('Insulina Humulin N 100Ui 10Ml', 79.76),
  nis('Insunorm R Insulina Humana Regular 100UI/mL Frasco com 10mL', 80.26),
  nis('Insunorm N 100UI/mL Frasco 10mL Suspensão Injetável', 80.26),
  nis('Humalog Mix 25 KwikPen 3mL', 84.47),
];

test('insulina: a NPH, a regular e a mistura não se trocam, mesmo que só uma letra as separe', async () => {
  const ind = await indice(insulinas);
  assert.deepEqual(um(ind, 'insulina nph'), { titulo: 'insulina nph', nome: 'Insulina Novolin N Insulina Humana 100UI/ml 10ml 1 Frasco Ampola', confira: null });
  assert.equal(um(ind, 'insulina regular').nome, 'Insunorm R Insulina Humana Regular 100UI/mL Frasco com 10mL');
  assert.equal(um(ind, 'novolin n').nome, 'Insulina Novolin N Insulina Humana 100UI/ml 10ml 1 Frasco Ampola');
  assert.equal(um(ind, 'novolin r').nome, null, 'não tem a R dessa marca: não achei, em vez da N');
  assert.equal(um(ind, 'humalog mix 25').nome, 'Humalog Mix 25 KwikPen 3mL');
  assert.equal(um(ind, 'insulina').confira, 'remedio', 'sem dizer qual, a pessoa precisa conferir');
});

test('o número solto é a dose, na unidade daquele remédio', async () => {
  const ind = await indice([
    dsp('Hemifumarato de Bisoprolol', 'Concor Hemifumarato de Bisoprolol 5mg 30 Comprimidos', 82.9),
    dsp('Hemifumarato de Bisoprolol + Hidroclorotiazida', 'Concor HCT Hemifumarato de Bisoprolol 5mg + Hidroclorotiazida 12,5mg 30 Comprimidos', 59.9),
    ros('Concor 5Mg 30Comprimidos', 79.89), ros('Concor HCT 5/12,5Mg 30Comprimidos', 13.6),
    dsp('Levotiroxina Sódica', 'Puran T4 Levotiroxina Sódica 50mcg 30 Comprimidos', 18.9),
    dsp('Levotiroxina Sódica', 'Puran T4 Levotiroxina Sódica 100mcg 30 Comprimidos', 8.9),
    p('drogariasp', 'Vitaminas e suplementos > Vitamina D', 'DPrev Vitamina D 2.000UI 30 Comprimidos', 37.9),
    p('drogariasp', 'Vitaminas e suplementos > Vitamina D', 'DPrev Vitamina D 7.000UI 30 Comprimidos', 27.9),
    p('rosario', 'Curativos e aparelhos > Curativo', 'Gaze Concor 5 Unidades', 1.9),
  ]);
  assert.deepEqual(um(ind, 'concor 5'), { titulo: 'concor 5', nome: 'Concor 5Mg 30Comprimidos', confira: null });
  assert.equal(um(ind, 'puran t4 50').nome, 'Puran T4 Levotiroxina Sódica 50mcg 30 Comprimidos');
  assert.equal(um(ind, 'vitamina d 2000').nome, 'DPrev Vitamina D 2.000UI 30 Comprimidos');
});

test('o número solto que não é dose de ninguém pede para conferir', async () => {
  const ind = await indice([
    dsp('Nicotina', 'Para Parar De Fumar NiQuitin 21mg 7 Adesivos Transparentes', 121.99),
    dsp('Nicotina', 'Para Parar De Fumar NiQuitin 14mg 7 Adesivos Transparentes', 133.12),
    dsp('Nicotina', 'Para Parar De Fumar NiQuitin 7mg 7 Adesivos Transparentes', 127.14),
    nis('NiQuitin Adesivo 21mg com 7 Adesivos de Nicotina', 117.89),
    dsp('Cafeína + Citrato de Orfenadrina + Dipirona', 'Analgésico e Relaxante Muscular Dorflex 300mg + 35mg + 50mg 36 Comprimidos', 19.9),
    dsp('Cafeína + Citrato de Orfenadrina + Dipirona', 'Analgésico e Relaxante Muscular Dorflex 300mg + 35mg + 50mg 10 Comprimidos', 8.9),
  ]);
  assert.equal(um(ind, 'nicotina 7').confira, 'dose', 'só o de 21 mg tem "nicotina" no nome, mas há de 7 e de 14');
  assert.deepEqual(um(ind, 'dorflex 36'), { titulo: 'dorflex 36', nome: 'Analgésico e Relaxante Muscular Dorflex 300mg + 35mg + 50mg 36 Comprimidos', confira: null }, 'aqui o número é a caixa');
});

test('a forma pedida vale mais que a dose escrita igual', async () => {
  const ind = await indice([
    dsp('Desloratadina', 'Antialérgico Desloratadina 5mg Genérico Biosintética 10 Comprimidos', 9.19),
    dsp('Desloratadina', 'Desloratadina 0,5mg/ml Genérico Eurofarma 60ml Xarope', 12.49),
    ros('Desloratadina Xarope 5MG/ML 60ML', 21.83),
    dsp('Dipirona', 'Analgésico Novalgina 500mg Dipirona 30 Comprimidos', 40.84),
    nis('Novalgina Gotas 500mg/mL 20mL Solução Oral', 25.95),
  ]);
  assert.equal(um(ind, 'desloratadina xarope 5mg').nome, 'Desloratadina Xarope 5MG/ML 60ML');
  assert.equal(um(ind, 'novalgina gotas 500mg').nome, 'Novalgina Gotas 500mg/mL 20mL Solução Oral');
  assert.equal(um(ind, 'desloratadina creme').nome, null);
});

test('infantil é a gota ou o xarope, não o antigripal que escreve "infantil"', async () => {
  const ind = await indice([
    dsp('Paracetamol', 'Paracetamol 200mg/ml Genérico Medley 15ml Gotas', 9.9),
    dsp('Paracetamol', 'Paracetamol 750mg Genérico EMS 20 Comprimidos', 7.9),
    dsp('Dipirona', 'Analgésico e Antitérmico Infantil Novalgina Pediátrico 50mg/ml Dipirona 100ml Solução Oral + Seringa Dosadora', 35.99),
    dsp('Dipirona', 'Dipirona Monoidratada 1g Genérico EMS 10 Comprimidos', 3.9),
    ros('Cimegripe Infantil Cloridrato Fenillefrina 2mg/ml + Paracetamol 100mg/ml + Maleato de Clorfeniramina 2mg/ml', 2.29),
  ]);
  assert.equal(um(ind, 'paracetamol infantil').nome, 'Paracetamol 200mg/ml Genérico Medley 15ml Gotas');
  assert.match(um(ind, 'dipirona infantil').nome, /Novalgina Pediátrico/, 'a seringa que vem junto não é outra substância');
});

test('o nome não diz a dose, e quem pediu também não: a tela manda conferir', async () => {
  // a de bebê tem 100 mg por ml e a de criança, 32: aqui só se sabe que é "Bebe"
  const ind = await indice([
    ros('Paracetamol Bebe 15Ml', 17.35),
    dsp('Paracetamol', 'Paracetamol 750mg Genérico EMS 20 Comprimidos', 7.9),
  ]);
  assert.deepEqual(um(ind, 'paracetamol infantil'), { titulo: 'paracetamol infantil', nome: 'Paracetamol Bebe 15Ml', confira: 'dose' });
  assert.equal(um(ind, 'paracetamol bebe').confira, null, 'pediu esse mesmo, pelo nome');
});

test('quem pede uma substância não leva outra junto; se só existe junto, a tela avisa', async () => {
  const ind = await indice([
    dsp('Latanoprosta', 'Latanoprosta 50mcg/ml Genérico EMS 2,5ml Solução Oftalmica', 96.59),
    dsp('Latanoprosta + Maleato de Timolol', 'Xalacom Latanoprosta 50mcg/ml + Maleato de Timolol 5mg/ml 2,5ml Gotas', 22.32),
    dsp('Dimeticona + Metoclopramida + Pepsina', 'Digeplus Dimeticona 40mg + Pepsina 50mg + Cloridrato de Metoclopramida Monoidratado 7mg 30 Cápsulas', 45.99),
    ros('Tylenol Paracetamol 500mg + Cafeína 65mg 20 comprimidos', 9.74),
    dsp('Paracetamol', 'Analgésico Tylenol 500mg Múltiplas Dores 20 Comprimidos', 40.67),
  ]);
  assert.equal(um(ind, 'latanoprosta').nome, 'Latanoprosta 50mcg/ml Genérico EMS 2,5ml Solução Oftalmica');
  assert.equal(um(ind, 'latanoprosta gotas').nome, 'Latanoprosta 50mcg/ml Genérico EMS 2,5ml Solução Oftalmica', '"gotas" também é o colírio');
  assert.equal(um(ind, 'dimeticona').confira, 'associado');
  assert.equal(um(ind, 'tylenol 500mg').nome, 'Analgésico Tylenol 500mg Múltiplas Dores 20 Comprimidos', 'não o que vem com cafeína');
});

test('vitamina d não é a que vem com cálcio', async () => {
  const V = 'Vitaminas e suplementos > Vitamina D';
  const ind = await indice([
    p('nissei', V, 'Addera D3 1.000 UI 30 Comprimidos', 39.9), p('nissei', V, 'Addera Cal 1.000 UI 30 Comprimidos', 19.9),
    p('drogariasp', V, 'Vitamina D3 1000UI + Zinco 20mg Biolab 30 Cápsulas', 9.9), p('drogariasp', V, 'Vitamina D 1000UI DPrev 30 Comprimidos', 29.9),
  ]);
  assert.equal(um(ind, 'vitamina d 1000ui').nome, 'Vitamina D 1000UI DPrev 30 Comprimidos');
  assert.equal(um(ind, 'addera d3 1000ui').nome, 'Addera D3 1.000 UI 30 Comprimidos');
});

test('o mesmo código de barras em duas doses é cadastro errado, e não vale como o mesmo remédio', async () => {
  const ind = await indice([
    dsp('Valsartana', 'Brasart Valsartana 80mg 30 Comprimidos Revestidos', 45.34, { p: 900 }),
    ros('Brasart 160Mg 30Comprimidos', 37.18, { p: 900 }),
  ]);
  assert.equal(um(ind, 'brasart 80mg').nome, 'Brasart Valsartana 80mg 30 Comprimidos Revestidos');
  assert.equal(um(ind, 'brasart 160mg').nome, 'Brasart 160Mg 30Comprimidos');
});

test('diclofenaco de sódio e de potássio são dois', async () => {
  const ind = await indice([
    ros('Diclofenaco de Potassio 50Mg 20Comprimidos', 5.5), ros('Diclofenaco de Sódio 50Mg 20Comprimidos', 9.5),
    dsp('Diclofenaco Potássico', 'Diclofenaco Potássico 50mg Genérico EMS 20 Comprimidos', 4.9), dsp('Diclofenaco Sódico', 'Diclofenaco Sódico 50mg Genérico EMS 20 Comprimidos', 12.9),
  ]);
  assert.equal(um(ind, 'diclofenaco sodico 50mg').nome, 'Diclofenaco de Sódio 50Mg 20Comprimidos');
  assert.equal(um(ind, 'diclofenaco potassico 50mg').nome, 'Diclofenaco Potássico 50mg Genérico EMS 20 Comprimidos');
  assert.equal(um(ind, 'diclofenaco de sodio 50mg').nome, 'Diclofenaco de Sódio 50Mg 20Comprimidos');
  assert.deepEqual(um(ind, 'diclofenaco 50mg'), { titulo: 'diclofenaco 50mg', nome: 'Diclofenaco Potássico 50mg Genérico EMS 20 Comprimidos', confira: 'sal' }, 'sem dizer qual, a tela avisa');
});

test('só existe de liberação prolongada, ou em mais de uma forma: a tela avisa', async () => {
  const ind = await indice([
    nis('Tramal Retard 100mg 10 Comprimidos de Liberação Prolongada', 101.9), dsp('Cloridrato de Tramadol', 'Tramal Cloridrato de Tramadol 50mg 10 Cápsulas', 59.9),
    nis('Concerta 36mg 30 Comprimidos de Liberação Prolongada', 330),
    dsp('Cetoconazol', 'Shampoo Cetoconazol 20mg/ml Genérico 100ml', 12.89), dsp('Cetoconazol', 'Cetoconazol 20mg/g Genérico EMS 30g Creme', 15.9), dsp('Cetoconazol', 'Cetoconazol 200mg Genérico EMS 10 Comprimidos', 14.9),
  ]);
  assert.equal(um(ind, 'tramal 100mg').confira, 'liberacao');
  assert.equal(um(ind, 'tramal retard 100mg').confira, null);
  assert.equal(um(ind, 'concerta 36mg').confira, null, 'essa só existe assim: não há o que conferir');
  assert.ok(['forma', 'dose'].includes(um(ind, 'cetoconazol').confira));
  assert.deepEqual(um(ind, 'cetoconazol creme'), { titulo: 'cetoconazol creme', nome: 'Cetoconazol 20mg/g Genérico EMS 30g Creme', confira: null });
});

test('o que as lojas arquivam em "pele" ainda precisa ser a substância e a forma pedidas', async () => {
  const ind = await indice([
    dsp('Cloridrato de Nafazolina', 'Naridrin Cloridrato de Nafazolina 1mg/ml + Maleato de Mepiramina 0,2mg/ml + Dexpantenol 5mg/ml 15ml Solução Nasal Adulto', 7.89),
    dsp('Dexpantenol', 'Epitegel Dexpantenol 50mg/g 10g Gel Oftálmico', 52.99),
    p('drogariasp', 'Mãe e bebê > Creme Para Assadura', 'Pomada para Assaduras Bepantriz Dexpantenol 30g', 21.59),
    p('drogariasp', 'Pele > Hidratante', 'Creme Hidratante Bepantriz Derma Dexpantenol 20g', 22.59),
    p('nissei', 'Pele > Facial', 'Creme Hidratante Bepantriz Derma com Dexpantenol 20g', 29.9),
    p('nissei', 'Mãe e bebê > Assadura', 'Bepantriz Pomada para Assaduras Dexpantenol 30g', 28.95),
  ]);
  assert.match(um(ind, 'dexpantenol creme').nome, /Bepantriz/, 'não o descongestionante, que tem dexpantenol na fórmula');
  assert.match(um(ind, 'dexpantenol pomada').nome, /Bepantriz/);
});

test('poucos sachês não decidem a forma de um suplemento que quase todos vendem em pote', async () => {
  const V = 'Vitaminas e suplementos > Nutrição esportiva';
  const ind = await indice([
    p('rosario', V, 'Creatina Suport 100% Pura 300G', 59.99), p('nissei', V, 'Creatina Monohidratada Dux 300g', 89.9), p('drogariasp', V, 'Creatina Max Titanium 300g', 99.9),
    p('nissei', V, 'Suplemento Alimentar Creatina Colflex Curcuma 7,3g com 30 Sachês', 219.95),
  ]);
  assert.equal(um(ind, 'creatina').nome, 'Creatina Suport 100% Pura 300G');
});
