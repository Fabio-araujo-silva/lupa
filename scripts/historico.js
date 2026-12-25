#!/usr/bin/env node
// Copia o histórico de preços inteiro para arquivos que o Excel e o Python abrem.
//   npm run historico                          para dados/historico
//   npm run historico -- "G:/Meu Drive/Lupa"   para outra pasta (a do Google Drive, por exemplo)

import path from 'node:path';
import { abrirBanco } from '../src/banco.js';
import { config, RAIZ } from '../src/config.js';
import { exportar } from '../src/exportar.js';
