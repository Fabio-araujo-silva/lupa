// O preço do quilo da PROTEÍNA, que não é o do quilo da comida: as contas, uma a uma, com produtos reais.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comidaDe, ehFonte, NUTRIENTES, precoDoNutriente } from '../src/nutrientes.js';
import { ALIMENTOS } from '../src/alimentos.js';
import { extrairGramatura, precoUnitario } from '../src/gramatura.js';
import { normalizar } from '../src/texto.js';

/** Uma linha do índice, como a busca a monta: o preço por quilo já vem calculado do nome. */
function linha(nome, preco, extra = {}) {
  const u = precoUnitario(preco, extrairGramatura(nome));
  return { n: normalizar(nome), c: 'mercearia', s: 'carnes', preco, unit: u?.valor ?? null, un: u?.un ?? null, ...extra };
}
const proteina = (nome, preco, extra) => precoDoNutriente(linha(nome, preco, extra), 'proteina');
const perto = (v, esperado, folga = 0.01) => assert.ok(Math.abs(v - esperado) <= esperado * folga, `${v} devia ser perto de ${esperado}`);
/** Quantos gramas de comida (sem osso, casca e líquido) há na embalagem. */
const comida = (nome, extra) => Math.round(comidaDe(linha(nome, 10, extra)).comida);

test('o quilo da proteína não é o quilo da comida', () => {
  // 1 kg de feijão preto custa R$ 5,99 e tem 213 g de proteína: o quilo da PROTEÍNA sai por R$ 28,12
  const f = proteina('Feijão preto Vasconcelos 1kg', 5.99);
  perto(f.gramas, 213);
  perto(f.valor, 28.12);
  assert.notEqual(Math.round(f.valor), 6);
  // o frango custa 3 vezes o feijão por quilo de comida, e a conta por proteína é outra
  const p = proteina('Filé de Peito de Frango Congelado Aurora 1kg', 21.9);
  assert.ok(p.valor > 80 && p.valor < 130, `${p.valor}`);
});

test('dobrar o pacote e o preço não muda nada; dobrar só o preço dobra', () => {
  const um = proteina('Feijão Carioca Tipo 1 Máximo 1kg', 7).valor;
  perto(proteina('Feijão Carioca Tipo 1 Máximo 2kg', 14).valor, um);
  perto(proteina('Feijão Carioca Tipo 1 Máximo 1kg', 14).valor, um * 2);
});

test('o osso vai no peso e no preço, mas não é comida', () => {
  assert.ok(comida('Coxa de frango congelada Sadia 1kg') < 800);
  assert.equal(comida('Filé de Peito de Frango Congelado Aurora 1kg'), 1000);
});

test('ovo: conta por unidade, pelo tamanho e sem a casca', () => {
  const s = { s: 'hortifruti' };
  assert.equal(comida('Ovo Branco Mantiqueira Com 30 Gde Pvc', s), Math.round(30 * 48 * 0.88));
  assert.equal(comida('Ovos Brancos Extra com 12 Unidades', s), Math.round(12 * 58 * 0.88));
  assert.equal(comida('Ovos Vermelhos 2 Dúzias', s), Math.round(24 * 48 * 0.88));
  assert.equal(comida('Ovos de Codorna 30 Unidades', s), Math.round(30 * 10 * 0.88));
  assert.equal(comidaDe(linha('Ovo de Páscoa Lacta 1un', 30, s)), null);
});

test('lata: o peso drenado quando o nome diz, senão a regra da marca', () => {
  const s = { s: 'mercearia' };
  assert.equal(comida('Atum Gomes Da Costa 170g Ralado', s), 119);
  assert.ok(comida('Sardinha 88 Óleo - Abre Fácil 125g', s) < 125);
  assert.equal(comida('Atum Sólido Coqueiro 170g Peso Drenado 120g', s), 120);
});

test('barra e bebida: valem os gramas de proteína escritos no nome', () => {
  const dito = proteina('YoPRO Bebida Láctea UHT Chocolate 15g de proteínas 250ml', 9.99, { s: 'bebidas' });
  perto(dito.gramas, 15);
  perto(dito.valor, (9.99 / 15) * 1000);
  const garrafa = proteina('Leite UHT 10g Proteina Italac Semidesnatado Zero Lactose 1L', 9.9, { s: 'bebidas' });
  assert.ok(garrafa.gramas > 20, '"10g de proteína 1L" é por copo, e não na garrafa inteira');
});

test('o preço por quilo e o por 100 g, que é o da farmácia, dão a mesma conta', () => {
  const l = { n: 'whey protein concentrado growth 900g', c: 'vitaminas', preco: 90 };
  const kg = precoDoNutriente({ ...l, unit: 100, un: 'kg' }, 'proteina', 'farmacia');
  const cem = precoDoNutriente({ ...l, unit: 10, un: '100 g' }, 'proteina', 'farmacia');
  perto(kg.valor, cem.valor);
});

test('sem tamanho confiável, ou barato demais para ser verdade, fica de fora', () => {
  assert.equal(proteina('Feijão Preto Vasconcelos', 5.99), null, 'sem peso no nome não há conta');
  assert.equal(proteina('Feijão Preto Vasconcelos 10kg', 5.99), null, 'R$ 2,81 por quilo de proteína é peso lido errado');
  assert.equal(proteina('Feijão Preto Vasconcelos 1kg', 0), null);
  assert.equal(proteina('Detergente Ypê 500ml', 2.5), null);
});

test('fibra, carboidrato e caloria usam a mesma conta', () => {
  const aveia = linha('Aveia Kodilar Flocos Finos 500g', 5.99, { s: 'mercearia' });
  const fibra = precoDoNutriente(aveia, 'fibra');
  perto(fibra.gramas, 5 * 9.1);
  const kcal = precoDoNutriente(linha('Óleo de Soja Vila Velha 900ml', 7.99, { s: 'mercearia' }), 'kcal');
  perto(kcal.gramas, 900 * 0.92 * 8.84); // o óleo pesa menos que a água
  perto(kcal.valor, (7.99 / kcal.gramas) * 1000);
});

test('fonte de verdade: um quinto das calorias vem da proteína, e colágeno não conta', () => {
  const de = (id) => ALIMENTOS.find((x) => x.id === id);
  for (const id of ['peito-frango', 'ovo', 'feijao-preto', 'whey-concentrado', 'leite-desnatado', 'atum-lata', 'pts']) assert.ok(ehFonte(de(id)), id);
  for (const id of ['arroz', 'farinha-trigo', 'macarrao', 'amendoim-cru', 'pe-suino', 'orelha-suina', 'oleo', 'acucar']) assert.ok(!ehFonte(de(id)), id);
  assert.ok(ehFonte(de('aveia'), 'fibra') && !ehFonte(de('arroz'), 'fibra'));
  assert.ok(ehFonte(de('arroz'), 'carboidrato') && !ehFonte(de('ovo'), 'carboidrato'));
});

test('cada nutriente diz o que está comparando, sem confundir com o quilo da comida', () => {
  for (const [k, n] of Object.entries(NUTRIENTES)) {
    assert.ok(n.nome && n.artigo && n.comparar && n.nota, k);
    if (k !== 'kcal') assert.match(n.comparar, /e não 1 kg da comida/);
  }
});
