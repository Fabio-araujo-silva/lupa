// Produto em falta: o preço que o site mostra ainda é o dele?
//
// No Tenda é: em dezembro de 2026, de 932 produtos que acabaram, 738 ficaram com o mesmo preço. O Savegnago põe
// outro no lugar: das 163 vezes em que algo acabou, o preço continuou igual em uma, e 1.914 dos 3.054 períodos em
// falta custavam exatamente R$ 9,50. Se contasse, o pão de R$ 12,95 que volta ao estoque teria "subido 36%".
//
// O que o site disse fica guardado como veio; aqui se decide o que vale (`semPrecoNaFalta`, em src/mercados/index.js).

import { MERCADOS } from './mercados/index.js';

const emFalta = (p) => p.disponivel === 0 || p.disponivel === false;

/** Os períodos para mostrar: em falta, vale o último preço de quando havia (e, se nunca houve, nenhum). */
export function semPrecoInventado(mercado, periodos) {
  if (!MERCADOS[mercado]?.semPrecoNaFalta) return periodos;
  let havia = null;
  return periodos.flatMap((p) => {
    if (!emFalta(p)) { havia = p; return [p]; }
    return havia ? [{ ...havia, desde: p.desde, ate: p.ate, disponivel: p.disponivel }] : [];
  });
}

/** Os períodos para julgar a oferta: dia em falta não é dia naquele preço. Só fica o de agora, que diz como o produto está. */
export function paraJulgar(mercado, periodos) {
  if (!MERCADOS[mercado]?.semPrecoNaFalta) return periodos;
  const valem = semPrecoInventado(mercado, periodos);
  const haviaAte = valem.findLastIndex((p) => !emFalta(p));
  const agora = valem.slice(haviaAte + 1);
  const havia = valem.filter((p) => !emFalta(p));
  return agora.length ? [...havia, { ...agora.at(-1), desde: agora[0].desde, precoDe: null, anunciada: 0 }] : havia;
}
