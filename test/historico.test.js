// O histórico é para sempre: nada o apaga, mudar para o formato compacto não muda o que se lê, e a gravação que só
// trata o que mudou guarda o mesmo que a que tratava tudo.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColetor } from '../src/coletor.js';
import { criarConsultas } from '../src/consulta.js';
import { guardando, guardarAntigos, espaco, RECENTE } from '../src/historico.js';
import { somaDias } from '../src/tempo.js';

let db, fontes, coletor;
before(async () => {
  db = await abrirBanco(':memory:');
  const praca = await garantirPracaPadrao(db);
  fontes = Object.fromEntries((await fontesAtivas(db, praca.slug)).map((f) => [f.mercado, f]));
  coletor = criarColetor(db);
});
after(() => db.fechar());
