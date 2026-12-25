// A cópia do histórico em arquivos traz tudo o que o banco sabe, e nunca troca uma cópia boa por uma pior.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { guardarAntigos } from '../src/historico.js';
import { exportar } from '../src/exportar.js';

let db, tenda, rosario, coletor, raiz;
const item = (id, nome, preco, extra = {}) => ({ idExterno: String(id), nome, marca: null, categoria: 'Mercearia > Grãos', preco, link: 'l', ...extra });
before(async () => {
  raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'lupa-exportar-'));
  db = await abrirBanco(':memory:');
  const praca = await garantirPracaPadrao(db);
  const fontes = Object.fromEntries((await fontesAtivas(db, praca.slug)).map((f) => [f.mercado, f]));
  ({ tenda, rosario } = fontes);
  coletor = criarColetor(db);
  const g = (f, dia, ...regs) => coletor.gravarLote(f, regs, dia);
  await g(tenda, '2026-03-01', item(1, 'Arroz Camil 5kg', 27.9), item(2, 'Queijo "Minas", Fresco Kg', 39.9, { peso: 0.4 }));
  await g(tenda, '2026-03-02', item(1, 'Arroz Camil 5kg', 27.9), item(2, 'Queijo "Minas", Fresco Kg', 39.9, { peso: 0.4 }));
  await g(tenda, '2026-12-30', item(1, 'Arroz Agulhinha Camil 5kg', 31.555, { precoDe: 35, anunciada: true, selo: 'Leve 3, pague 2', precoAtacado: 29, qtdAtacado: 3, ean: '0789600000001' }));
  await g(tenda, '2027-01-03', item(1, 'Arroz Agulhinha Camil 5kg', 31.555, { precoDe: 35, anunciada: true, selo: 'Leve 3, pague 2', precoAtacado: 29, qtdAtacado: 3, ean: '0789600000001' }));
  await g(rosario, '2027-01-03', item(1, 'Dipirona 500mg 10 Comprimidos', 4.5, { disponivel: false }));
});
after(async () => { await db.fechar(); fs.rmSync(raiz, { recursive: true }); });

const pasta = (nome) => path.join(raiz, nome);
const ler = (nome, arquivo) => gunzipSync(fs.readFileSync(path.join(pasta(nome), arquivo))).toString('utf8').trimEnd().split('\n');

