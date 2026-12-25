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

/** A conta do código: os dígitos valem 3, 1, 3, 1... de trás para a frente, e o último completa a dezena. */
const soma = (codigo) => [...codigo.padStart(14, '0')].reduce((s, d, i) => s + Number(d) * (i % 2 ? 1 : 3), 0);

/** O último dígito confere os outros. Pega quase todo erro de digitação, mas 1 em cada 10 ainda passa. */
export const digitoCerto = (codigo) => soma(codigo) % 10 === 0;

/** Etiqueta de balança ou número interno: em cada loja, o mesmo 2... é outra coisa. */
export const daPropriaLoja = (codigo) => /^2\d{12}$/.test(codigo);

/**
 * O código da unidade e os das caixas em que ela chega à loja: um dígito na frente e outra conta no fim.
 * O Tenda cadastra 1 em cada 100 produtos com o da caixa, embora venda a unidade. Quem usa confere o preço e o tamanho.
 */
export function unidadeECaixas(codigo) {
  const miolo = codigo.padStart(14, '0').slice(1, 13);
  return [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => limparCodigo(`${n}${miolo}${(10 - (soma(`${n}${miolo}0`) % 10)) % 10}`));
}
