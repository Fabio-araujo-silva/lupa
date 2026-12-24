// Lê o NOME dos produtos de farmácia: separa a dose (500 mg, 50 mg/ml) do que vem na embalagem (10
// comprimidos, 20 ml, 30 g). No mercado "1 g" é um tamanho; na farmácia é a dose, e o que se compara é
// o preço de cada comprimido.
//
// Na dúvida (kit, "90g 3 unidades"), não diz tamanho nenhum: melhor sem preço por unidade do que com um errado.

import { normalizar } from './texto.js';

/** Minúsculas, sem acento, mas com a barra e o "+", que na farmácia querem dizer alguma coisa ("50mg/ml"). */
const limpar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[µμ]g/g, 'mcg').replace(/\bu\s?\.\s?i\b\.?/g, 'ui').replace(/\s*\/\s*/g, '/').replace(/[®™()[\],;:!?]+(?=\s|$)/g, ' ')
  .replace(COLADO, '$1 ').replace(/\s+/g, ' ').trim();

/** "10.000" -> 10000; "12,5" -> 12.5; "0.125" -> 0.125 */
function numero(s) {
  if (s.includes(',')) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  return parseFloat(/^[1-9]\d{0,2}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);
}

