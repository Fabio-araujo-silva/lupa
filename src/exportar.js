// O histórico fora do banco: CSV comprimido, que qualquer programa abre hoje e vai abrir daqui a dez anos.
//
// Serve para analisar (Python, R, Excel) e para não perder a história se um dia o banco sumir. O banco já entrega o
// texto pronto, em páginas: linha por linha, a mesma cópia gastaria o dobro do que a Neon grátis deixa sair no mês.

import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { hojeSP } from './tempo.js';

const PAGINA = 2000; // produtos de cada vez

const valor = (c) => `COALESCE((${c})::text, '')`;
const texto = (c) => `COALESCE('"' || replace(${c}, '"', '""') || '"', '')`;
const numero = (c) => valor(`trim_scale(round((${c})::numeric, 4))`);
