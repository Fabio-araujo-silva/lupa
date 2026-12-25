// A busca de remédio não pode confundir substâncias. Os nomes e as categorias são reais, das três farmácias.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { casarGrupo, criarIndice, principiosDe } from '../src/busca.js';
import { nomeCurto } from '../src/principios.js';
import { lerRemedio, lerVariantes, separarDose, variantesBatem } from '../src/remedio.js';
import { normalizar } from '../src/texto.js';

const FONTE = { drogariasp: 5, rosario: 6, nissei: 7 };
let item = 0;
const p = (mercado, categoria, nome, extra = {}) => ({
  fonte: FONTE[mercado], item: ++item, mercado, nome, marca: null, categoria, n: normalizar(nome), m: '',
  c: categoria.split(' > ').map(normalizar).join(' > '), preco: 10, unit: null, un: null, ordem: 0, oferta: 0, disp: 1, p: item, ...extra,
});
const indice = (linhas) => criarIndice({ prepare: () => ({ all: async () => linhas }) }, 'sao-carlos', 'farmacia');
const achados = (ind, termos) => casarGrupo(ind, { termos, evitar: [] }).itens.map((x) => ind.linhas.find((l) => l.item === x.item).nome);

const ENALAPRIL = 'Medicamentos > Maleato de Enalapril';
const linhas = [
  p('drogariasp', ENALAPRIL, 'Maleato de Enalapril 5mg Genérico EMS 30 Comprimidos'),
  p('drogariasp', ENALAPRIL, 'Maleato de Enalapril 10mg Genérico EMS 30 Comprimidos'),
  p('drogariasp', ENALAPRIL, 'Renitec Maleato De Enalapril 5mg 30 Comprimidos'),
  p('drogariasp', ENALAPRIL, 'Eupressin 5mg 30 Comprimidos'), // só a categoria diz o que é
  p('drogariasp', ENALAPRIL, 'Olanzapina 5mg Genérico Biolab 30 Comprimidos'), // arquivada errado pelo próprio site
  p('drogariasp', 'Medicamentos > Olanzapina', 'Olanzapina 10mg Genérico Biolab 30 Comprimidos'),
  p('drogariasp', 'Medicamentos > Hidroclorotiazida', 'Hidroclorotiazida 25mg Genérico Medley 30 Comprimidos'),
  p('drogariasp', 'Medicamentos > Espironolactona', 'Aldactone Espironolactona 25mg 30 Comprimidos'),
  p('drogariasp', 'Medicamentos > Outros medicamentos', 'Produto Misterioso 25mg 30 Comprimidos'),
  // a Rosário arquiva pela classe: dois terços dos diuréticos dela são hidroclorotiazida
  ...['EMS', 'Medley', 'Cimed', 'Teuto'].map((lab) => p('rosario', 'Medicamentos > Diuréticos', `Hidroclorotiazida 25mg ${lab} 30Comprimidos`)),
  p('rosario', 'Medicamentos > Diuréticos', 'Aldactone 25Mg 30Comprimidos'),
  p('rosario', 'Medicamentos > Diuréticos', 'Diurix 25Mg 30Comprimidos'),
];

test('categoria não troca um remédio por outro', async () => {
  const ind = await indice(linhas);
  const enalapril = achados(ind, ['enalapril']);
  assert.ok(enalapril.includes('Eupressin 5mg 30 Comprimidos'), 'a categoria ainda ajuda quando o nome não diz a substância');
  assert.ok(!enalapril.some((n) => /Olanzapina/.test(n)));
  const hidro = achados(ind, ['hidroclorotiazida']);
  assert.equal(hidro.length, 5);
  assert.ok(hidro.every((n) => /^Hidroclorotiazida/.test(n)), 'da mesma classe não quer dizer o mesmo remédio');
});

test('o vocabulário aprende que nome comercial é o quê', async () => {
  const ind = await indice(linhas);
  const { de, comercial } = principiosDe(ind);
  const sub = (nome) => de(ind.linhas.find((l) => l.nome === nome));
  assert.equal(sub('Aldactone 25Mg 30Comprimidos'), 'espironolactona', 'a Rosário não diz, mas a Drogaria São Paulo diz');
  assert.equal(sub('Olanzapina 5mg Genérico Biolab 30 Comprimidos'), 'olanzapina', 'o nome vale mais que a categoria');
  assert.equal(sub('Diurix 25Mg 30Comprimidos'), null, 'sem saber, não chuta');
  assert.equal(sub('Produto Misterioso 25mg 30 Comprimidos'), null);
  assert.equal(comercial('Renitec Maleato De Enalapril 5mg 30 Comprimidos'), 'renitec');
  assert.equal(comercial('Maleato de Enalapril 5mg Genérico EMS 30 Comprimidos'), '', 'genérico não tem nome comercial');
});

test('o nome sem classe, dose e forma', () => {
  assert.equal(nomeCurto('Analgésico e Antitérmico Novalgina 1g Dipirona Adulto 10 comprimidos'), 'novalgina');
  assert.equal(nomeCurto('Relaxante Muscular, Analgésico e Antitérmico Dorflex 36 Comprimidos'), 'dorflex');
  assert.equal(nomeCurto('Analgésico e Relaxante Muscular Lisador Muscular 600mg 16 Comprimidos'), 'lisador muscular');
  assert.equal(nomeCurto('Flexive Creme 25G'), 'flexive');
  assert.equal(nomeCurto('Xarope de Guaco Herbarium 120mL'), 'guaco herbarium');
  assert.equal(nomeCurto('Vitamina C 1g 30 Comprimidos'), 'vitaminac');
  // o pacote não é o nome: "kit 2" e "leve 6 pague 5" saem, e o "leve" do fluxo fica
  assert.equal(nomeCurto('Kit 2 Hipoglós Amêndoas 120g'), 'hipoglos amendoas');
  assert.equal(nomeCurto('Kit com 2 unidades Sabonete Granado Glicerina 90g'), 'sabonete granado glicerina');
  assert.equal(nomeCurto('Sabonete Dove Original 90g Leve 6 Pague 5'), 'sabonete dove original');
  assert.equal(nomeCurto('Absorvente Intimus Fluxo Leve 8 Unidades'), 'absorvente intimus fluxo leve');
});

test('a dose é comparada como número, não como texto', async () => {
  const D = 'Medicamentos > Dipirona', V = 'Medicamentos > Vitamina D';
  const ind = await indice([
    p('drogariasp', D, 'Dipirona Monoidratada 1.000mg Genérico Cimed 10 Comprimidos'),
    p('nissei', 'Medicamentos > Dor e febre', 'Dipirona Monoidratada 1 g 10 Comprimidos EMS Genérico'),
    p('rosario', 'Medicamentos > Analgésicos', 'Dipirona 500Mg 10Comprimidos'),
    p('drogariasp', V, 'DPrev Vitamina D 2.000UI 30 Comprimidos'),
    p('drogariasp', V, 'DPrev Vitamina D 7.000UI 30 Comprimidos'),
    p('drogariasp', 'Vitaminas e suplementos > Vitamina C', 'Vitamina C Drogaria São Paulo 500mg 30 Comprimidos'),
  ]);
  assert.deepEqual(achados(ind, ['dipirona 1g']).sort(), ['Dipirona Monoidratada 1 g 10 Comprimidos EMS Genérico', 'Dipirona Monoidratada 1.000mg Genérico Cimed 10 Comprimidos']);
  assert.deepEqual(achados(ind, ['vitamina d 2000ui']), ['DPrev Vitamina D 2.000UI 30 Comprimidos']);
  assert.ok(!achados(ind, ['vitamina d']).some((n) => /Vitamina C/.test(n)), 'o "d" não é o começo de "Drogaria"');
});

test('separa a dose de um trecho de busca', () => {
  assert.deepEqual(separarDose('Losartana 50 mg'), { nome: 'losartana', doses: ['50mg'] });
  assert.deepEqual(separarDose('amoxicilina 250mg/5ml'), { nome: 'amoxicilina', doses: ['50mg/x'] });
  assert.deepEqual(separarDose('sal de andrews 5g'), { nome: 'sal de andrews 5g', doses: [] }, '5 g é o peso do envelope');
  const susp = lerRemedio('Amoxicilina 250mg/5ml Pó para Suspensão 150ml');
  assert.deepEqual([susp.doses, susp.cruas], [['50mg/x'], ['250mg']]);
  assert.equal(lerRemedio('Antialérgico Allegra Pediátrico Seringa 6mg/ml 150ml').forma, 'liquido', 'a seringa é para dar o xarope');
  assert.equal(lerRemedio('Enoxaparina 40mg 2 Seringas 0,4ml').forma, 'injetavel');
});

test('sal, tamanho de fralda e FPS separam produtos de nome parecido', () => {
  const batem = (a, b) => variantesBatem(lerVariantes(a), lerVariantes(b));
  assert.ok(!batem('Diclofenaco Sódico 50mg', 'Diclofenaco Potássico 50mg'));
  assert.ok(batem('Losartana Potássica 50mg', 'Losartana 50mg'), 'quem não diz o sal não é conflito');
  assert.ok(!batem('Fralda Pampers XG 58 un', 'Fralda Huggies G 60 un'));
  assert.ok(batem('Fralda Plenitud G/XG 8 un', 'Fralda Bigfral XG 8 un'));
  assert.ok(!batem('Protetor Solar Nivea FPS30 200ml', 'Protetor Solar Nivea FPS 50 200ml'));
  assert.deepEqual(lerVariantes('Lenço Umedecido 100 g').tam, [], 'grama não é tamanho');
});
