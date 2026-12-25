// A cópia do histórico em arquivos traz tudo o que o banco sabe, e nunca troca uma cópia boa por uma pior.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { abrirBanco, gravarMeta, lerMeta } from '../src/banco.js';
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
  await db.prepare("INSERT INTO coletas (fonte_id, dia, status, produtos) VALUES (?, '2026-03-01', 'parcial', 2)").run(tenda.id);
  await g(tenda, '2026-03-01', item(1, 'Arroz Camil 5kg', 27.9), item(2, 'Queijo "Minas", Fresco Kg', 39.9, { peso: 0.4 }));
  await g(tenda, '2026-03-02', item(1, 'Arroz Camil 5kg', 27.9), item(2, 'Queijo "Minas", Fresco Kg', 39.9, { peso: 0.4 }));
  await g(tenda, '2026-12-30', item(1, 'Arroz Agulhinha Camil 5kg', 31.555, { precoDe: 35, anunciada: true, selo: 'Leve 3, pague 2', precoAtacado: 29, qtdAtacado: 3, ean: '0789600000001' }));
  await g(tenda, '2027-01-03', item(1, 'Arroz Agulhinha Camil 5kg', 31.555, { precoDe: 35, anunciada: true, selo: 'Leve 3, pague 2', precoAtacado: 29, qtdAtacado: 3, ean: '0789600000001' }));
  await g(rosario, '2027-01-03', item(1, 'Dipirona 500mg 10 Comprimidos', 4.5, { disponivel: false }));
});
after(async () => { await db.fechar(); fs.rmSync(raiz, { recursive: true }); });

const pasta = (nome) => path.join(raiz, nome);
const ler = (nome, arquivo) => gunzipSync(fs.readFileSync(path.join(pasta(nome), arquivo))).toString('utf8').trimEnd().split('\n');

test('cada tabela vira um CSV que se abre sozinho', async () => {
  await guardarAntigos(db, tenda.id, '2027-01-03'); // parte já está no formato compacto: na cópia não se nota
  await exportar(db, pasta('a'), { hoje: '2027-01-04' });
  assert.deepEqual(fs.readdirSync(pasta('a')).sort(), [
    'LEIA-ME.txt', 'leituras.csv.gz', 'lojas.csv.gz', 'nomes.csv.gz', 'pesos.csv.gz', 'precos-2026.csv.gz', 'precos-2027.csv.gz', 'produtos.csv.gz', 'resumo.json', 'tamanhos.csv.gz',
  ]);
  const [t, r] = [tenda.id, rosario.id];
  assert.deepEqual(ler('a', 'precos-2026.csv.gz'), [
    'loja,item,desde,ate,preco,preco_de,anunciada,selo,preco_atacado,qtd_atacado,disponivel,dias_vistos,kg',
    `${t},1,2026-03-01,2026-03-02,27.9,,0,,,,1,2,`,
    `${t},2,2026-03-01,2026-03-02,39.9,,0,,,,1,2,0.4`,
  ]);
  assert.deepEqual(ler('a', 'precos-2027.csv.gz').slice(1), [
    `${t},1,2026-12-30,2027-01-03,31.555,35,1,"Leve 3, pague 2",29,3,1,2,`,
    `${r},3,2027-01-03,2027-01-03,4.5,,0,,,,0,1,`,
  ]);
  const [cabecalho, arroz, queijo] = ler('a', 'produtos.csv.gz');
  assert.equal(cabecalho, 'item,mercado,codigo_no_site,codigo_de_barras,produto,nome,marca,categoria,tamanho,unidade,visto_primeiro,visto_ultimo');
  assert.match(arroz, /^1,tenda,"1",0789600000001,\d+,"Arroz Agulhinha Camil 5kg",,"Mercearia > Grãos",5000,g,2026-03-01,2027-01-03$/);
  assert.match(queijo, /"Queijo ""Minas"", Fresco Kg"/);
  assert.deepEqual(ler('a', 'nomes.csv.gz'), ['item,ate,nome,codigo_de_barras', '1,2026-03-02,"Arroz Camil 5kg",']);
  assert.equal(ler('a', 'lojas.csv.gz').length, 8);
  assert.deepEqual(ler('a', 'leituras.csv.gz'), ['loja,dia,resultado,produtos', `${t},2026-03-01,parcial,2`]);
});

test('o ano que terminou não é pedido de novo ao banco; o de dezembro ainda pode mudar em janeiro', async () => {
  const quando = async (hoje) => (await exportar(db, pasta('b'), { hoje }))['precos-2026.csv.gz'].em;
  assert.equal(await quando('2027-01-04'), '2027-01-04');
  assert.equal(await quando('2027-02-01'), '2027-02-01', 'a de janeiro não vale para sempre');
  assert.equal(await quando('2027-06-01'), '2027-02-01', 'a de fevereiro vale');
  fs.rmSync(path.join(pasta('b'), 'precos-2026.csv.gz'));
  assert.equal(await quando('2027-06-02'), '2027-06-02', 'quem apagou o arquivo ganha outro');
});

test('banco com menos história não troca a cópia boa', async () => {
  await exportar(db, pasta('c'), { hoje: '2027-01-04' });
  const antes = Object.fromEntries(fs.readdirSync(pasta('c')).map((f) => [f, fs.readFileSync(path.join(pasta('c'), f), 'latin1')]));
  const vazio = await abrirBanco(':memory:');
  await garantirPracaPadrao(vazio);
  await gravarMeta(vazio, 'banco', await lerMeta(db, 'banco')); // o mesmo banco, de volta a um dia de antes
  await assert.rejects(exportar(vazio, pasta('c'), { hoje: '2027-01-05' }), /menos história/);
  await vazio.fechar();
  assert.deepEqual(Object.fromEntries(fs.readdirSync(pasta('c')).map((f) => [f, fs.readFileSync(path.join(pasta('c'), f), 'latin1')])), antes);
});

test('cada pasta é a cópia de um banco só: outro, mesmo maior, não a troca', async () => {
  await exportar(db, pasta('d'), { hoje: '2027-02-01' });
  const nomes = ler('d', 'produtos.csv.gz');
  const outro = await abrirBanco(':memory:');
  const f = (await fontesAtivas(outro, (await garantirPracaPadrao(outro)).slug)).find((x) => x.mercado === 'tenda');
  await criarColetor(outro).gravarLote(f, Array.from({ length: 9 }, (_, k) => item(90 + k, `Sabão ${k} 1kg`, 10 + k)), '2027-01-20');
  await assert.rejects(exportar(outro, pasta('d'), { hoje: '2027-03-01' }), /outro banco/);
  await outro.fechar();
  assert.deepEqual(ler('d', 'produtos.csv.gz'), nomes);
  await exportar(db, pasta('d'), { hoje: '2027-03-02' });
});

test('índice estragado ou apagado: a cópia boa fica como está, e o erro diz o que fazer', async () => {
  await exportar(db, pasta('e'), { hoje: '2027-02-01' });
  const indice = path.join(pasta('e'), 'resumo.json');
  for (const estrago of ['', '{"produtos', '\0'.repeat(300)]) {
    fs.writeFileSync(indice, estrago);
    await assert.rejects(exportar(db, pasta('e'), { hoje: '2027-02-02' }), /índice da cópia/);
  }
  fs.rmSync(indice);
  await assert.rejects(exportar(db, pasta('e'), { hoje: '2027-02-03' }), /índice da cópia/);
});

test('a primeira cópia caiu no meio: a seguinte termina o serviço', async () => {
  await exportar(db, pasta('f'), { hoje: '2027-02-01' });
  for (const nome of ['resumo.json', 'LEIA-ME.txt', 'produtos.csv.gz']) fs.rmSync(path.join(pasta('f'), nome));
  await exportar(db, pasta('f'), { hoje: '2027-02-02' });
  assert.deepEqual(ler('f', 'produtos.csv.gz'), ler('d', 'produtos.csv.gz'));
});
