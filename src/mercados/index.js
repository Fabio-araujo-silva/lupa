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
};

export const ORDEM = ['savegnago', 'atacadao', 'tenda', 'americanas'];
