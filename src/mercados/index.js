// As lojas que a Lupa acompanha. São de dois tipos, que nunca se misturam na tela nem na comparação de
// preço: mercado e farmácia. (No resto do código, "mercado" é a rede: vale para os dois tipos.)
// Para somar outra: um módulo com `info`, `planejar`, `executar` e `buscarAoVivo`, e uma linha aqui.

import * as savegnago from './savegnago.js';
import * as atacadao from './atacadao.js';
import * as tenda from './tenda.js';
import * as americanas from './americanas.js';
import * as drogariasp from './drogariasp.js';
import * as rosario from './rosario.js';
import * as nissei from './nissei.js';

export const MERCADOS = {
  savegnago: {
    ...savegnago.info,
    modulo: savegnago,
    tipo: 'mercado',
    validade: 2, // dias que um preço continua valendo sem ser visto de novo
    semPrecoNaFalta: true, // o preço que ele mostra no que acabou não é o do produto (src/falta.js)
    comoAnuncia: 'Mostra "de/por" no site. O preço muda de loja para loja.',
  },
  atacadao: {
    ...atacadao.info,
    modulo: atacadao,
    tipo: 'mercado',
    validade: 2,
    comoAnuncia: 'Não mostra preço "de": a oferta é um selo do site ou uma queda que a Lupa mesma flagrou.',
  },
  tenda: {
    ...tenda.info,
    modulo: tenda,
    tipo: 'mercado',
    validade: 3, // a listagem do Tenda às vezes pula um produto de um dia para o outro
    comoAnuncia: 'A oferta é o preço especial do app (Descontou!), que vale para qualquer cliente. Preço só no Cartão Tenda não conta como oferta.',
  },
  americanas: {
    ...americanas.info,
    modulo: americanas,
    tipo: 'mercado',
    validade: 2,
    comoAnuncia: 'Loja on-line: o preço é o do site, para entrega, igual no Brasil todo (não o da loja física). Mostra "de/por". Só entra o que a própria Americanas vende, sem lojista parceiro.',
  },
  drogariasp: {
    ...drogariasp.info,
    modulo: drogariasp,
    tipo: 'farmacia',
    validade: 2,
    porPrincipio: true, // arquiva cada remédio pela substância, e não pela classe (src/principios.js)
    comoAnuncia: 'Mostra "de/por" em quase tudo. Nos remédios, o "de" costuma ser o preço máximo da tabela do governo, bem acima do que se cobra: desconto alto aí é o normal.',
  },
  rosario: {
    ...rosario.info,
    modulo: rosario,
    tipo: 'farmacia',
    validade: 3,
    comoAnuncia: 'O preço é o do site, para entrega. Mostra "de/por" em boa parte dos produtos; preço de convênio (PBM) não conta como oferta.',
  },
  nissei: {
    ...nissei.info,
    modulo: nissei,
    tipo: 'farmacia',
    validade: 3,
    comoAnuncia: 'O preço é o do site, para entrega. Mostra "de/por" e "leve mais, pague menos"; preço do clube e de convênio (PBM) não conta como oferta.',
  },
};

export const ORDEM = ['savegnago', 'atacadao', 'tenda', 'americanas', 'drogariasp', 'rosario', 'nissei'];

export const TIPOS = ['mercado', 'farmacia'];
/** O tipo de uma rede (a desconhecida conta como mercado). */
export const tipoDe = (mercado) => MERCADOS[mercado]?.tipo ?? 'mercado';
/** As redes de um tipo, na ordem em que a tela mostra. */
export const doTipo = (tipo) => ORDEM.filter((m) => tipoDe(m) === tipo);
/** O que veio de fora (endereço, corpo do pedido) vira um tipo que existe. */
export const lerTipo = (t) => (TIPOS.includes(t) ? t : 'mercado');
