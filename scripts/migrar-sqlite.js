#!/usr/bin/env node
// Passa o banco antigo (SQLite, dados/lupa.db) para o Postgres: a nuvem (DATABASE_URL) ou o embutido do PC.
//   node scripts/migrar-sqlite.js                       dados/lupa.db -> banco configurado
//   node scripts/migrar-sqlite.js caminho/do/lupa.db
// Pode rodar de novo: o que já foi copiado fica como está.

import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { abrirBanco } from '../src/banco.js';
import { config, RAIZ } from '../src/config.js';

const origem = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(RAIZ, 'dados', 'lupa.db');
const TABELAS = ['meta', 'lojas', 'pracas', 'fontes', 'produtos', 'itens', 'precos', 'embalagens', 'vereditos', 'coletas', 'buscas_ia'];
const COM_ID = ['fontes', 'produtos', 'itens', 'coletas'];

const velho = new DatabaseSync(origem, { readOnly: true });
const db = await abrirBanco(config.banco);
const alvo = db.tipo === 'postgres' ? 'Postgres da nuvem' : `Postgres embutido (${config.banco})`;
console.log(`De ${origem} para ${alvo}.`);

for (const tabela of TABELAS) {
  const colunasPg = new Set((await db.prepare(`SELECT column_name AS c FROM information_schema.columns WHERE table_name = ?`).all(tabela)).map((r) => r.c));
  const colunas = velho.prepare(`PRAGMA table_info(${tabela})`).all().map((c) => c.name).filter((c) => colunasPg.has(c));
  const total = velho.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get().n;
  const porVez = Math.max(1, Math.floor(30_000 / colunas.length));
  const ler = velho.prepare(`SELECT ${colunas.join(', ')} FROM ${tabela} LIMIT ? OFFSET ?`);
  let copiadas = 0;
  const t0 = Date.now();
  // o preço antigo muda de tabela (src/historico.js): lá também conta como copiado
  const periodo = (l) => `${l.fonte_id} ${l.item_id} ${l.desde}`;
  const jaTem = new Set(tabela === 'precos' ? (await db.prepare('SELECT fonte_id, item_id, desde FROM historico').all()).map(periodo) : []);
  for (let offset = 0; offset < total; offset += porVez) {
    const linhas = ler.all(porVez, offset).filter((l) => !jaTem.has(periodo(l)));
    if (!linhas.length) continue;
    const valores = [];
    const grupos = linhas.map((l) => `(${colunas.map((c) => { valores.push(l[c]); return '?'; }).join(', ')})`);
    const r = await db.prepare(`INSERT INTO ${tabela} (${colunas.join(', ')}) VALUES ${grupos.join(', ')} ON CONFLICT DO NOTHING`).run(...valores);
    copiadas += r.changes;
    process.stdout.write(`\r${tabela.padEnd(10)} ${Math.min(offset + porVez, total)}/${total}`);
  }
  // as próximas linhas novas continuam a numeração de onde o SQLite parou
  if (COM_ID.includes(tabela)) {
    await db.prepare(`SELECT setval(pg_get_serial_sequence('${tabela}', 'id'), GREATEST((SELECT MAX(id) FROM ${tabela}), 1))`).get();
  }
  console.log(`\r${tabela.padEnd(10)} ${total} linhas, ${copiadas} novas (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}

velho.close();
await db.fechar();
console.log('Pronto.');
