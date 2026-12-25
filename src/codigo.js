// O código de barras do produto: como se guarda, como se confere e o que ele não diz.
//
// Cada loja o escreve de um jeito. "70330728509", "070330728509" e "0070330728509" são o mesmo produto: os zeros da
// frente só completam o tamanho. A Lupa guarda sem eles, e mostra como está na embalagem.

/** Como se guarda: sem os zeros da frente. null = não é um código de barras. */
export function limparCodigo(v) {
  const c = String(v ?? '').trim().replace(/^0+/, '');
  return /^\d{7,14}$/.test(c) ? c : null;
}

/** Como está na embalagem: 8, 12 ou 13 dígitos (com 14, é o da caixa fechada). */
export const comoImpresso = (codigo) => codigo.padStart([8, 12, 13, 14].find((n) => codigo.length <= n), '0');

/** Os jeitos de uma loja o escrever: ela só acha o produto pelo dela. */
export const comoEscrevem = (codigo) => [...new Set([codigo, comoImpresso(codigo), codigo.padStart(13, '0')])];
