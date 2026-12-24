// Farmácias Nissei. O preço que o site mostra é o da loja virtual (para entrega).

import { getPagina } from '../http.js';
import { NOME_SETOR } from '../texto.js';
import { abrirPagina, executarVitrine, perguntar, planejarVitrine, semHtml, setorDoCaminho } from './vitrine.js';

export const info = { slug: 'nissei', nome: 'Farmácias Nissei', base: 'https://www.farmaciasnissei.com.br' };

const BASE = info.base;
const ENTRADA = '/categorias/medicamentos/calmante';
const CODIGOS_POR_DIA = 500; // páginas de produto abertas por dia atrás do código de barras

// Seção (e subseção) do site -> setor da Lupa; null = não entra (o site também vende chocolate e batom)
const SETORES = {
  medicamentos: 'medicamentos', 'medicamentos/vitaminas-e-minerais': 'vitaminas',
  saude: 'saude', 'saude/nutricao-adulto': 'vitaminas', 'saude/cuidado-adulto': 'pessoal',
  beleza: 'pele', 'beleza/cuidado-com-cabelo': 'cabelos', 'beleza/depilacao': 'pessoal',
  'beleza/eletroportateis': null, 'beleza/maquiagem': null, 'beleza/perfume': null,
  dermocosmeticos: 'pele', 'dermocosmeticos/cabelo': 'cabelos', 'dermocosmeticos/nutricosmeticos': 'vitaminas',
  'higiene-pessoal': 'pessoal',
  infantil: 'bebe',
  'mercearia/nutricao-saudavel/nutricao-esportiva': 'vitaminas', 'mercearia/nutricao-saudavel/proteicos': 'vitaminas',
};

