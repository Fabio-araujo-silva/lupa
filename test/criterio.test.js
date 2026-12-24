// O critério dito na busca, lido sem IA: "proteína por kg mais barata", "arroz mais barato no Tenda", "café em promoção".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerComidas, lerCriterio, palavrasDaComida } from '../src/criterio.js';

/** Como o critério fica por dentro, em uma linha: "proteina: frango | ovo @tenda". */
function resumo(frase, tipo) {
  const c = lerCriterio(frase, tipo);
  if (!c) return null;
  const comida = (x) => x.rotulo ?? (x.palavras ? x.palavras.join('+') : x.texto);
  const oque = c.nutriente ? c.comidas.map(comida).join(' | ') : c.texto;
  return [`${c.nutriente ?? c.ordenar}:`, oque, c.mercado && `@${c.mercado}`].filter(Boolean).join(' ');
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

