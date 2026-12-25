// O banco do PC é de um programa por vez: o segundo é recusado antes de encostar na pasta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { abrirBanco } from '../src/banco.js';

test('outro programa não abre a pasta que está em uso', { skip: process.platform !== 'win32' }, async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'lupa-em-uso-'));
  const abrir = `import { abrirBanco } from ${JSON.stringify(pathToFileURL(path.resolve('src/banco.js')).href)};
    await abrirBanco(${JSON.stringify(pasta)}).then((db) => db.fechar().then(() => console.log('abriu')), (e) => console.log(e.message));`;
  const outro = () => spawnSync(process.execPath, ['--input-type=module', '-e', abrir], { encoding: 'utf8' }).stdout.trim();
  const db = await abrirBanco(pasta);
  assert.match(outro(), /em uso/);
  await db.fechar();
  assert.equal(outro(), 'abriu');
  fs.rmSync(pasta, { recursive: true });
});
