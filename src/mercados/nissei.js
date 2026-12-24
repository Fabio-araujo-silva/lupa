// Farmácias Nissei. O preço que o site mostra é o da loja virtual (para entrega).

import { getPagina } from '../http.js';
import { NOME_SETOR } from '../texto.js';
import { abrirPagina, executarVitrine, perguntar, planejarVitrine, semHtml, setorDoCaminho } from './vitrine.js';

export const info = { slug: 'nissei', nome: 'Farmácias Nissei', base: 'https://www.farmaciasnissei.com.br' };

const BASE = info.base;
const ENTRADA = '/categorias/medicamentos/calmante';
const CODIGOS_POR_DIA = 500; // páginas de produto abertas por dia atrás do código de barras

