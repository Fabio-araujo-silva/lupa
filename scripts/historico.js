#!/usr/bin/env node
// Copia o histórico de preços inteiro para arquivos que o Excel e o Python abrem.
//   npm run historico                          para dados/historico
//   npm run historico -- "G:/Meu Drive/Lupa"   para outra pasta (a do Google Drive, por exemplo)

import path from 'node:path';
import { abrirBanco } from '../src/banco.js';
import { config, RAIZ } from '../src/config.js';
import { exportar } from '../src/exportar.js';

const pasta = path.resolve(process.argv[2] || path.join(RAIZ, 'dados', 'historico'));
let db;
try {
  db = await abrirBanco(config.banco);
  const arquivos = await exportar(db, pasta);
  for (const [nome, { linhas, em }] of Object.entries(arquivos)) console.log(`${nome.padEnd(20)} ${linhas.toLocaleString('pt-BR').padStart(11)} linhas  (${em})`);
  console.log(`\nEm ${pasta} (o que é cada arquivo: LEIA-ME.txt)`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await db?.fechar();
}
