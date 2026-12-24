// Promoção por quantidade, como as farmácias anunciam ("Leve 3 pague 2", "50% OFF na 2ª unidade"):
// quanto sai cada um levando a quantidade pedida.

import { normalizar } from '../texto.js';

/** @returns {{qtd:number, preco:number, selo:string}|null} preco = por unidade */
export function porQuantidade(anuncio, preco) {
  const t = normalizar(anuncio);
  if (!(preco > 0)) return null;
  let m = t.match(/leve (\d+) ?(?:e )?pague (\d+)/);
  if (m) {
    const [leve, pague] = [Number(m[1]), Number(m[2])];
    if (leve < 2 || pague < 1 || pague >= leve) return null;
    return { qtd: leve, preco: (preco * pague) / leve, selo: `Leve ${leve}, pague ${pague}` };
  }
  m = t.match(/(\d+(?:[.,]\d+)?) ?% (?:off|de desconto|desconto) na (\d+) ?[ao]? ?unidade/);
  if (m) {
    const [desconto, qual] = [Number(m[1].replace(',', '.')), Number(m[2])];
    if (qual < 2 || !(desconto > 0) || desconto > 100) return null;
    return { qtd: qual, preco: preco * (1 - desconto / 100 / qual), selo: `${m[1]}% na ${qual}ª unidade` };
  }
  return null;
}
