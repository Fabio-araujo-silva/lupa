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

