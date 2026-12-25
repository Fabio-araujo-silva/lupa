// O tamanho de uma embalagem, sempre no mesmo formato: { v: 1, u: 'kg' }. O que a pessoa pediu sai do texto; o de um
// produto do índice, do preço dividido pelo preço por quilo (o índice não guarda a gramatura).

import { capacidade, extrairGramatura } from './gramatura.js';
import { normalizar } from './texto.js';

/** Até ~40% de diferença ainda é "o tamanho pedido": 900 g serve para quem quer 1 kg. */
export const PERTO = 0.35;

/** "1kg" -> { v: 1, u: 'kg' }; "500 g" -> 0,5 kg; "2 litros" -> 2 L; "12 unidades", "dúzia" -> 12 un. */
export function lerTamanho(texto) {
  const t = normalizar(texto || '').replace(',', '.');
  if (!t) return null;
  if (/\bduzias?\b/.test(t)) return { v: 12 * (Number(t.match(/[\d.]+/)?.[0]) || (/\bmeia\b/.test(t) ? 0.5 : 1)), u: 'un' };
  const m = t.match(/([\d.]+)\s*(kg|quilos?|g|gramas?|l|litros?|ml|un|unidades?|rolos?|pacotes?)\b/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!(n > 0)) return null;
  const u = m[2];
  if (/^(kg|quilo)/.test(u)) return { v: n, u: 'kg' };
  if (/^g/.test(u)) return { v: n / 1000, u: 'kg' };
  if (u === 'ml') return { v: n / 1000, u: 'L' };
  if (/^l/.test(u)) return { v: n, u: 'L' };
  return { v: n, u: 'un' };
}

/** O tamanho de um produto do índice, ou null se o nome não diz. O do saco de lixo e o do pote é quanto cabe neles. */
export function tamanhoDe(l) {
  const cabe = capacidade(l.n);
  if (cabe) return { v: cabe, u: 'L' };
  if (!(l.unit > 0) || !l.un) return null;
  return { v: l.preco / l.unit, u: l.un };
}

/** Quão longe uma embalagem está de um tamanho (0 = igual; 0,69 = metade ou o dobro); null = não dá para comparar. */
export function distanciaTamanho(l, alvo) {
  const t = tamanhoDe(l);
  if (!alvo || !t || t.u !== alvo.u) return null;
  return Math.abs(Math.log(t.v / alvo.v));
}

// quantas o nome diz que vêm; "com 5 cereais" e "com 50% de desconto" não são cinco nem cinquenta
const QUANTAS = [
  /(?<![\d.,])(\d{1,3}) ?(?:unidades?|unids?|unds?|un|capsulas|barras)\b/,
  /\b(?:com|c|leve|kit) 0?(\d{1,2})\b(?! ?(?:%|(?:g|gr|kg|ml|l|x|em|graos|cereais|camadas|laminas|folhas|fibras|vitaminas)\b))/,
];
function quantasVem(l) {
  if (capacidade(l.n)) return { n: l.un === 'un' && l.unit > 0 ? Math.round(l.preco / l.unit) : 1, exata: true };
  const { qtd } = extrairGramatura(l.n);
  return qtd > 1 ? { n: qtd, somada: true } : { n: Number(QUANTAS.map((re) => re.exec(l.n)?.[1]).find(Boolean) ?? 1) };
}

/** Duas embalagens do mesmo tamanho não trazem a mesma quantidade? "Goma Mentos 8,5g 15 Unidades" e a avulsa, 100 sacos e 30. */
export function outraConta(a, b) {
  if (a.p && a.p === b.p) return false;
  const [x, y] = [a, b].map(quantasVem);
  if (x.exata && y.exata) return Math.abs(Math.log(x.n / y.n)) > PERTO;
  if (![a, b].every((l) => l.un === 'kg' || l.un === 'L')) return false;
  // o peso já pode ser o de todas ("Pit Stop 137g 6 Unidades"): só vale quando não entrou na conta e o preço confirma
  const [menos, mais] = [{ ...x, l: a }, { ...y, l: b }].sort((p, q) => p.n - q.n);
  return mais.n > menos.n && !mais.somada && mais.l.preco >= 1.5 * menos.l.preco;
}
