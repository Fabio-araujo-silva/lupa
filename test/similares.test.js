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

