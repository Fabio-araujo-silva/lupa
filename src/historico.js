// O histórico de preços é para sempre. Quem cuida disso:
//
//   historico       a tabela de onde se lê o passado: os períodos de `precos` e os guardados, com as mesmas colunas
//   precos_antigos  onde o período vai morar quando envelhece: em vez de uma linha para cada um, uma linha por produto,
//                   loja e ano, com os períodos em listas. Ocupa um sexto, e assim dez anos cabem no banco
//   nomes           como cada produto já se chamou: o preço de 2026 só diz alguma coisa se der para saber de quê
//   nao_apagar      o próprio banco recusa DELETE e TRUNCATE nas tabelas que contam a história
//
// Mudar de lugar não muda nada: a troca só vale se o que se lia antes e o que se lê depois forem iguais.

import { numDia, somaDias } from './tempo.js';

/** Dias que um período fica em `precos` depois de terminar. As telas e a coleta olham no máximo 60. */
export const RECENTE = 120;
const POR_VEZ = 4000;   // produtos guardados de cada vez, por loja: o que se acumular sai aos poucos
const CABE = 200_000;   // preço maior que isto (em reais) não cabe no formato compacto e fica onde está

/** O que conta a história: o que custou, onde, de que produto, com que nome, tamanho e peso. */
const PARA_SEMPRE = ['precos', 'precos_antigos', 'itens', 'fontes', 'nomes', 'embalagens', 'pesos'];

const LISTAS = 'desde, dias, preco, preco_de, marcas, faltas, selo, preco_atacado, qtd_atacado, origem';
const ABERTAS = `unnest(${LISTAS.split(', ').map((c) => `a.${c}`).join(', ')}) AS x (${LISTAS})`;
