// Farmácia Rosário, rede da cidade. O site junta tudo numa página só por categoria (a página 5 traz as
// cinco primeiras) e responde preço, código de barras, marca e categoria de até 400 produtos por pedido.

import { NOME_SETOR, normalizar } from '../texto.js';
import { abrirPagina, executarVitrine, perguntar, planejarVitrine, semHtml, setorDoCaminho } from './vitrine.js';

export const info = { slug: 'rosario', nome: 'Farmácia Rosário', base: 'https://www.farmaciarosario.com.br' };

const BASE = info.base;
const ENTRADA = '/categorias/medicamentos';
const POR_PAGINA = 40;
const MAIOR_LISTA = 700; // produtos numa categoria de 2º nível que ainda dá para ler de uma vez (a maior tem 560)

// Seção (e subseção) do site -> setor da Lupa. O que não está aqui (chinelo, celular, manipulados) não entra.
const SETORES = {
  medicamentos: 'medicamentos', 'medicamentos/vitaminas': 'vitaminas',
  'cuidados-pessoais': 'saude', 'cuidados-pessoais/alimentos-saudaveis': 'vitaminas', 'cuidados-pessoais/higiene-de-ambientes': null,
  ...Object.fromEntries(['higiene-bucal', 'higiene-diaria', 'higiene-feminina', 'higiene-masculina', 'higiene-pessoal', 'hora-do-banho',
    'melhor-idade', 'para-os-pes', 'saude-sexual'].map((s) => [`cuidados-pessoais/${s}`, 'pessoal'])),
  'cuidados-pessoais/melhor-idade/articulacoes': 'vitaminas', 'cuidados-pessoais/sono/melatonina': 'vitaminas',
  'sua-beleza': 'pele', 'sua-beleza/cabelos': 'cabelos',
  infantil: 'bebe',
  dermocosmeticos: 'pele', 'dermocosmeticos/nutricosmeticos': 'vitaminas',
};

