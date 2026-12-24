// Farmácia Rosário, rede da cidade. O site junta tudo numa página só por categoria (a página 5 traz as
// cinco primeiras) e responde preço, código de barras, marca e categoria de até 400 produtos por pedido.

import { NOME_SETOR, normalizar } from '../texto.js';
import { abrirPagina, executarVitrine, perguntar, planejarVitrine, semHtml, setorDoCaminho } from './vitrine.js';

