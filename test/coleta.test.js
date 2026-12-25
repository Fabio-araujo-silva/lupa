// A coleta em pedaços: cada chamada faz o que der até o prazo e a próxima continua de onde parou.
// Um mercado de mentira faz o papel do site (sem rede).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../src/banco.js';
import { garantirPracaPadrao, fontesAtivas } from '../src/pracas.js';
import { criarColeta, ordenarTarefas } from '../src/coleta.js';
import { criarConsultas } from '../src/consulta.js';
import { criarRotina } from '../src/rotina.js';
import { guardando } from '../src/historico.js';
import { MERCADOS } from '../src/mercados/index.js';
import { hojeSP, horaSP, somaDias } from '../src/tempo.js';

// Aqui é meio-dia, seja a hora que for: antes das 6h a coleta não vale o dia. O relógio anda normalmente.
const Relogio = Date;
let adianta;
/** Que horas são daqui em diante; o dia não muda. */
const asHoras = (h) => { adianta = (h - horaSP(new Relogio())) * 3_600_000; };
asHoras(12);
globalThis.Date = class extends Relogio {
  constructor(...args) { super(...(args.length ? args : [Relogio.now() + adianta])); }

  static now() { return Relogio.now() + adianta; }
};

let db, fonte, original;
const lidas = []; // [tarefa, página] na ordem em que o "site" foi lido
let falharUmaVez = true;
let devagar = false;

// catálogo de mentira: dois departamentos com 3 páginas de 2 produtos cada
const pagina = (dep, n) => [1, 2].map((k) => ({
  idExterno: `${dep}-${n}-${k}`, nome: `Produto ${dep} ${n}.${k} 500g`, marca: 'Marca', categoria: `Mercearia > ${dep}`,
  preco: 10 + n + k / 10, disponivel: true,
}));

const falso = {
  info: { slug: 'savegnago', nome: 'Savegnago' },
  planejar: async () => [
    { chave: 'dep:a', tipo: 'departamento', nome: 'Departamento A', dados: { dep: 'a' } },
    { chave: 'dep:b', tipo: 'departamento', nome: 'Departamento B', dados: { dep: 'b' } },
  ],
  async executar(f, tarefa, cursor, { prazo, aoLote }) {
    let n = cursor?.n ?? 1;
    let paginas = 0;
    while (n <= 3) {
      if (tarefa.dados.dep === 'b' && n === 2 && falharUmaVez) { falharUmaVez = false; throw new Error('site fora do ar'); }
      lidas.push([tarefa.dados.dep, n]);
      await aoLote(pagina(tarefa.dados.dep, n));
      paginas++;
      n++;
      // site lento: no modo "devagar" cada página gasta o tempo todo da chamada
      if (devagar) while (Date.now() < prazo) await new Promise((r) => setTimeout(r, 5));
      if (n <= 3 && Date.now() >= prazo) return { cursor: { n }, paginas, erros: 0 };
    }
    return { cursor: null, paginas, erros: 0 };
  },
};

before(async () => {
  db = await abrirBanco(':memory:');
  const praca = await garantirPracaPadrao(db);
  fonte = (await fontesAtivas(db, praca.slug)).find((f) => f.mercado === 'savegnago');
  original = MERCADOS.savegnago.modulo;
  MERCADOS.savegnago.modulo = falso;
});

after(async () => {
  MERCADOS.savegnago.modulo = original;
  await db.fechar();
});

test('prazo curto: lê uma página por chamada e continua de onde parou', async () => {
  const coleta = criarColeta(db);
  // site lento: cada chamada só dá conta de uma página e guarda o cursor
  devagar = true;
  const curto = () => Date.now() + 400;
  let r = await coleta.trabalhar({ prazo: curto(), so: ['savegnago'] });
  assert.equal(r.lojas.savegnago, 'continua');
  assert.deepEqual(lidas, [['a', 1]]);
  const a = (await coleta.andamento()).get(fonte.id);
  assert.equal(a.status, 'coletando');
  assert.equal(a.etapa, 'Departamento A');

  let chamadas = 1;
  while (r.falta && chamadas < 30) {
    r = await coleta.trabalhar({ prazo: curto(), so: ['savegnago'] });
    chamadas++;
  }
  // a conferência final precisa de folga no prazo: com prazo curto ela fica para a próxima
  assert.equal(r.falta, true);
  devagar = false;
  assert.deepEqual(lidas.map((x) => x.join('')), ['a1', 'a2', 'a3', 'b1', 'b2', 'b3'], 'nenhuma página repetida nem pulada (a que falhou foi lida de novo)');

  r = await coleta.trabalhar({ prazo: Date.now() + 120_000, so: ['savegnago'] });
  assert.equal(r.lojas.savegnago, 'ok');
  assert.equal(r.falta, false);
  const f = await db.prepare('SELECT * FROM fontes WHERE id = ?').get(fonte.id);
  assert.equal(f.ultima_coleta, hojeSP());
  assert.equal(f.ultima_completa, hojeSP());
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM vereditos WHERE fonte_id = ?').get(fonte.id)).n;
  assert.equal(n, 12, '2 departamentos x 3 páginas x 2 produtos');
  const col = await db.prepare('SELECT * FROM coletas WHERE fonte_id = ? ORDER BY id DESC LIMIT 1').get(fonte.id);
  assert.equal(col.status, 'ok');
  assert.equal(col.produtos, 12);
});

test('depois de completa, a loja fica em dia; forçar começa de novo', async () => {
  const coleta = criarColeta(db);
  assert.equal(await coleta.pendente(), true, 'Atacadão e Tenda ainda não coletaram');
  const r = await coleta.trabalhar({ prazo: Date.now() + 60_000, so: ['savegnago'] });
  assert.equal(r.lojas.savegnago, 'em dia');
  const antes = lidas.length;
  const r2 = await coleta.trabalhar({ prazo: Date.now() + 120_000, so: ['savegnago'], forcar: true });
  assert.equal(r2.lojas.savegnago, 'ok');
  assert.equal(lidas.length - antes, 6, 'leu o catálogo inteiro de novo');
});

test('duas chamadas ao mesmo tempo: só uma lê o site', async () => {
  const c1 = criarColeta(db);
  const c2 = criarColeta(db);
  const antes = lidas.length;
  const [r1, r2] = await Promise.all([
    c1.trabalhar({ prazo: Date.now() + 120_000, so: ['savegnago'], forcar: true }),
    c2.trabalhar({ prazo: Date.now() + 120_000, so: ['savegnago'], forcar: true }),
  ]);
  const resultados = [r1.lojas.savegnago, r2.lojas.savegnago].sort();
  assert.deepEqual(resultados, ['ocupada', 'ok']);
  assert.equal(lidas.length - antes, 6, 'o catálogo foi lido uma vez só');
  // na nuvem, dois pedidos podem cair na mesma instância, e aí o motor é um só
  const juntos = await Promise.all([1, 2].map(() => c1.trabalhar({ prazo: Date.now() + 120_000, so: ['savegnago'], forcar: true })));
  assert.deepEqual(juntos.map((r) => r.lojas.savegnago).sort(), ['ocupada', 'ok']);
  assert.equal(lidas.length - antes, 12);
});

test('site que recusa um pedido atrás do outro: para por hoje e guarda o que ficou sem vez', async () => {
  const rosario = MERCADOS.rosario.modulo;
  const pedidas = [];
  let recebido;
  MERCADOS.rosario.modulo = {
    info: rosario.info,
    planejar: async (f, tentadas) => {
      recebido = tentadas;
      return ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((c) => ({ chave: `lista:${c}`, tipo: 'lista', nome: c, dados: { c } }));
    },
    async executar(f, tarefa, cursor, { aoLote }) {
      pedidas.push(tarefa.dados.c);
      if (tarefa.dados.c === 'b') throw Object.assign(new Error('HTTP 403 em b'), { status: 403 });
      if (tarefa.dados.c > 'c') throw Object.assign(new Error('HTTP 403'), { status: 403 });
      await aoLote(pagina(tarefa.dados.c, 1));
      return { cursor: null, paginas: 1, erros: tarefa.dados.c === 'c' ? 1 : 0, detalhe: tarefa.dados.c === 'c' ? 'uma página falhou' : undefined };
    },
  };
  try {
    const coleta = criarColeta(db);
    const r = await coleta.trabalhar({ prazo: Date.now() + 120_000, so: ['rosario'] });
    assert.deepEqual(r, { falta: false, lojas: { rosario: 'parcial' } });
    assert.equal(pedidas.join(''), 'abbbcdddef', 'b recusada sozinha não para nada; d, e, f seguidas param a loja antes de g (e só a primeira tem três chances)');
    const { id } = await db.prepare("SELECT id FROM fontes WHERE mercado = 'rosario'").get();
    const t = Object.fromEntries((await db.prepare("SELECT nome, estado, tentativas, detalhe FROM tarefas WHERE fonte_id = ? AND tipo = 'lista'").all(id)).map((x) => [x.nome, x]));
    assert.deepEqual([t.c.estado, t.c.detalhe], ['feita', 'uma página falhou'], 'o motivo do erro fica anotado');
    assert.deepEqual([t.f.estado, t.f.tentativas, t.f.detalhe], ['falhou', 1, 'HTTP 403']);
    assert.deepEqual([t.g.estado, t.g.tentativas], ['falhou', 0]);
    await coleta.trabalhar({ prazo: Date.now() + 120_000, so: ['rosario'], forcar: true });
    const hoje = hojeSP();
    assert.equal(recebido.get('lista:a'), `${hoje} feita`);
    assert.match(recebido.get('lista:b'), new RegExp(`^${hoje} 0\\.\\d+$`), 'entre as que falharam vale um sorteio');
    assert.ok(recebido.get('lista:b') < recebido.get('lista:a'), 'e elas contam como mais antigas que as lidas no mesmo dia');
    assert.equal(recebido.has('lista:g'), false, 'e a que nem foi pedida, como nunca lida');
  } finally {
    MERCADOS.rosario.modulo = rosario;
  }
});

test('outra tentativa no mesmo dia só pede o que faltou', async () => {
  const nissei = MERCADOS.nissei.modulo;
  let pedidas = [], aceita = Infinity;
  MERCADOS.nissei.modulo = {
    info: nissei.info,
    planejar: async () => ['a', 'b', 'c', 'd', 'e', 'f'].map((c) => ({ chave: `lista:${c}`, tipo: 'lista', nome: c, dados: { c } })),
    async executar(f, tarefa, cursor, { aoLote }) {
      pedidas.push(tarefa.dados.c);
      if (aceita-- <= 0) throw Object.assign(new Error('HTTP 403'), { status: 403 });
      await aoLote(pagina(tarefa.dados.c, 1));
      return { cursor: null, paginas: 1, erros: 0 };
    },
  };
  const coletar = async () => {
    pedidas = [];
    return (await criarColeta(db).trabalhar({ prazo: Date.now() + 120_000, so: ['nissei'] })).lojas.nissei;
  };
  try {
    assert.equal(await coletar(), 'ok');
    const { id } = await db.prepare("SELECT id FROM fontes WHERE mercado = 'nissei'").get();
    // a coleta completa foi ontem
    const ontem = somaDias(hojeSP(), -1);
    for (const t of ['tarefas', 'coletas']) await db.prepare(`UPDATE ${t} SET dia = ? WHERE fonte_id = ?`).run(ontem, id);
    await db.prepare('UPDATE precos SET desde = ?, ate = ? WHERE fonte_id = ?').run(ontem, ontem, id);
    await db.prepare('UPDATE fontes SET ultima_coleta = ? WHERE id = ?').run(ontem, id);

    aceita = 2;
    assert.equal(await coletar(), 'falhou', 'um terço do catálogo não vale como coleta do dia');
    assert.equal(pedidas.join(''), 'abcccde');
    aceita = Infinity;
    assert.equal(await coletar(), 'ok');
    assert.equal(pedidas.toSorted().join(''), 'cdef', 'a e b já tinham sido lidas hoje');
    assert.equal(pedidas[0], 'f', 'e a que nem chegou a ser pedida vem antes das recusadas');
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM precos WHERE fonte_id = ? AND ate = ?').get(id, hojeSP())).n, 12);
  } finally {
    MERCADOS.nissei.modulo = nissei;
  }
});

/**
 * Uma loja de mentira pelo tempo de `fn`, que recebe:
 *   coletar(o)  uma chamada da coleta só para ela; devolve o resultado da loja
 *   voltar(n)   faz de conta que tudo o que ela já coletou foi há n dias
 */
async function comLoja(mercado, modulo, fn) {
  const original = MERCADOS[mercado].modulo;
  MERCADOS[mercado].modulo = { info: original.info, ...modulo };
  const { id } = await db.prepare('SELECT id FROM fontes WHERE mercado = ?').get(mercado);
  const coletar = async (o) => (await criarColeta(db).trabalhar({ prazo: Date.now() + 120_000, so: [mercado], ...o })).lojas[mercado];
  const voltar = async (n) => {
    const dia = somaDias(hojeSP(), -n);
    for (const t of ['tarefas', 'coletas']) await db.prepare(`UPDATE ${t} SET dia = ? WHERE fonte_id = ?`).run(dia, id);
    await db.prepare('UPDATE precos SET desde = ?, ate = ? WHERE fonte_id = ?').run(dia, dia, id);
    await db.prepare('UPDATE fontes SET ultima_coleta = ? WHERE id = ?').run(dia, id);
  };
  try { await fn({ id, coletar, voltar }); } finally {
    MERCADOS[mercado].modulo = original;
    asHoras(12);
  }
}

test('loja lida de madrugada é lida de novo depois das 6h, e o preço de ontem fica como estava', async () => {
  let preco = 4;
  const modulo = {
    planejar: async () => [{ chave: 'dep:a', tipo: 'departamento', nome: 'A', dados: {} }],
    async executar(f, t, c, { aoLote }) { await aoLote([{ ...pagina('a', 1)[0], preco }]); return { cursor: null, paginas: 1, erros: 0 }; },
  };
  await comLoja('americanas', modulo, async ({ id, coletar, voltar }) => {
    const hoje = hojeSP(), ontem = somaDias(hoje, -1);
    const historico = async () => (await db.prepare('SELECT desde, ate, preco FROM precos WHERE fonte_id = ? ORDER BY desde').all(id)).map((p) => [p.desde, p.ate, p.preco]);
    assert.equal(await coletar(), 'ok');
    await voltar(1);
    asHoras(0);
    preco = 7.99; // o site já virou: a oferta de ontem acabou
    assert.equal(await coletar(), 'em dia', 'sozinha, ela espera as 6h');
    assert.equal(await coletar({ forcar: true }), 'ok');
    assert.deepEqual(await historico(), [[ontem, ontem, 4], [hoje, hoje, 7.99]]);
    asHoras(7);
    preco = 9.59; // ou só virou às 5h
    assert.equal(await coletar(), 'ok');
    assert.deepEqual(await historico(), [[ontem, ontem, 4], [hoje, hoje, 9.59]]);
    assert.equal(await coletar(), 'em dia');
  });
});

test('loja que veio com falhas: horas depois, só o que faltou, pelo plano da primeira tentativa', async () => {
  let planos = 0, fora = true, pedidas = [];
  const secao = (c) => ({ chave: `lista:${c}`, tipo: 'lista', nome: c, dados: { c } });
  const modulo = {
    planejar: async () => { planos++; return ['a', 'b', 'perdeu', 'parou'].map(secao); },
    async executar(f, { dados: { c } }, cursor, { aoLote }) {
      const n = cursor?.n ?? 1;
      pedidas.push(`${c} ${n}`);
      if (fora && (c === 'b' || n === 2)) throw new Error('site fora do ar');
      const perdida = fora && c === 'perdeu'; // a página 1 não veio, e a leitura seguiu para a 2
      if (!perdida) await aoLote(pagina(c, n));
      return { cursor: n === 1 && c.startsWith('p') ? { n: 2 } : null, paginas: 1, erros: Number(perdida) };
    },
  };
  await comLoja('drogariasp', modulo, async ({ coletar }) => {
    assert.equal(await coletar(), 'parcial');
    fora = false;
    pedidas = [];
    assert.equal(await coletar(), 'em dia', 'quem acabou de falhar tem um descanso');
    asHoras(16);
    assert.equal(await coletar(), 'ok');
    assert.deepEqual(pedidas.toSorted(), ['b 1', 'parou 2', 'perdeu 1', 'perdeu 2'], 'a que perdeu uma página recomeça; a que só parou segue dali');
    assert.equal(planos, 1);
    asHoras(23);
    assert.equal(await coletar(), 'em dia');
  });
});

test('a pergunta dos preços começa de onde a de ontem parou', async () => {
  const cursores = [];
  const modulo = {
    planejar: async () => [{ chave: 'precos', tipo: 'precos', nome: 'Preços', dados: null }, { chave: 'lista:a', tipo: 'lista', nome: 'a', dados: {} }],
    async executar(f, t, cursor, { aoLote }) {
      if (t.tipo === 'lista') { await aoLote(pagina('a', 1)); return { cursor: null, paginas: 1, erros: 0 }; }
      cursores.push(cursor);
      if (cursores.length > 1 && cursores.length < 5) throw new Error('site fora do ar');
      return { cursor: cursores.length === 1 ? { depois: 7, inicio: 0 } : null, paginas: 1, erros: 0 };
    },
  };
  await comLoja('atacadao', modulo, async ({ coletar, voltar }) => {
    assert.equal(await coletar(), 'parcial');
    await voltar(1);
    assert.equal(await coletar(), 'ok');
    assert.deepEqual(cursores[0], null);
    assert.deepEqual(cursores.at(-1), { depois: 7, inicio: 7 });
  });
});

test('loja que perdeu metade do catálogo: depois de cinco dias sem valer, o catálogo pequeno é o catálogo', async () => {
  let quantos = 5;
  const modulo = {
    planejar: async () => [{ chave: 'dep:a', tipo: 'departamento', nome: 'A', dados: {} }],
    async executar(f, t, c, { aoLote }) {
      for (let n = 1; n <= quantos; n++) await aoLote(pagina('a', n));
      return { cursor: null, paginas: quantos, erros: 0 };
    },
  };
  await comLoja('atacadao', modulo, async ({ id, coletar, voltar }) => {
    assert.equal(await coletar({ forcar: true }), 'ok');
    quantos = 2;
    for (const [dias, resultado] of [[5, 'falhou'], [6, 'ok']]) {
      await db.transacao(async () => {
        await guardando(db);
        await db.prepare('DELETE FROM precos WHERE fonte_id = ? AND ate = ? AND item_id NOT IN (SELECT item_id FROM vereditos WHERE fonte_id = ?)').run(id, hojeSP(), id);
        for (const t of ['tarefas', 'coletas']) await db.prepare(`DELETE FROM ${t} WHERE fonte_id = ? AND dia < ?`).run(id, hojeSP());
      });
      await voltar(dias);
      assert.equal(await coletar(), resultado, `${dias} dias`);
    }
  });
});

test('o fim da coleta guarda o que é antigo; e se não der, a coleta vale do mesmo jeito', async () => {
  const modulo = {
    planejar: async () => [{ chave: 'dep:a', tipo: 'departamento', nome: 'A', dados: {} }],
    async executar(f, t, c, { aoLote }) { await aoLote(pagina('a', 1)); return { cursor: null, paginas: 1, erros: 0 }; },
  };
  await comLoja('nissei', modulo, async ({ id, coletar }) => {
    const velho = (item, desde) => db.prepare("INSERT INTO precos (fonte_id, item_id, desde, ate, preco) VALUES (?, ?, ?, '2025-03-10', 9)").run(id, item, desde);
    await velho(900_001, '2025-03-01');
    await velho(900_002, '2025-3-2'); // data que não se leria igual depois
    const erros = [], dizer = console.error;
    console.error = (...a) => erros.push(a.join(' '));
    try { assert.equal(await coletar({ forcar: true }), 'ok'); } finally { console.error = dizer; }
    assert.deepEqual(await db.prepare('SELECT item_id AS item, ano FROM precos_antigos WHERE fonte_id = ?').all(id), [{ item: 900_001, ano: 2025 }]);
    assert.equal(erros.length, 1);
    assert.match(erros[0], /nissei.*item 900002/);
  });
});

test('loja que não responde há meses: a tela continua com o último dia, desenho e tudo', async () => {
  let responde = true;
  const modulo = {
    planejar: async () => [{ chave: 'dep:a', tipo: 'departamento', nome: 'A', dados: {} }],
    async executar(f, t, c, { aoLote }) {
      if (!responde) throw Object.assign(new Error('HTTP 403'), { status: 403 });
      await aoLote(pagina('a', 1));
      return { cursor: null, paginas: 1, erros: 0 };
    },
  };
  await comLoja('rosario', modulo, async ({ id, coletar, voltar }) => {
    assert.equal(await coletar({ forcar: true }), 'ok');
    await voltar(130);
    responde = false;
    assert.equal(await coletar(), 'falhou');
    const [{ item }] = await db.prepare('SELECT item_id AS item FROM vereditos WHERE fonte_id = ?').all(id);
    const [cartao] = await criarConsultas(db).cartoes([[id, item]]);
    assert.equal(cartao.visto, somaDias(hojeSP(), -130));
    assert.equal(cartao.serie.length, 1);
  });
});

test('a seção há mais tempo sem leitura vem primeiro; os preços abrem o dia e as conferências fecham', () => {
  const t = (chave, tipo = 'lista', dados = {}) => ({ chave, tipo, dados });
  const lista = [t('a'), t('codigos', 'codigos'), t('b'), t('c'), t('d'), t('e'), t('precos', 'precos')];
  const vezes = new Map([['precos', '2026-12-24 feita'], ['codigos', '2026-12-01'], ['a', '2026-12-24 feita'], ['b', '2026-12-23 feita'], ['c', '2026-12-24'], ['e', '2026-12-24 feita']]);
  assert.deepEqual(ordenarTarefas(lista, vezes).map((x) => x.chave), ['precos', 'd', 'c', 'b', 'a', 'e', 'codigos'],
    'nunca lida, lida ontem, lidas hoje (na ordem do site); a recusada entra depois da primeira');
  assert.deepEqual(ordenarTarefas(lista, new Map()).map((x) => x.chave), ['precos', 'a', 'b', 'c', 'd', 'e', 'codigos'], 'sem histórico, a ordem do site');
  // o departamento que se divide em subcategorias espera pela mais atrasada delas
  const deps = [t('dep:x', 'departamento', { slug: 'x' }), t('dep:y', 'departamento', { slug: 'y' })];
  assert.deepEqual(ordenarTarefas(deps, new Map([['dep:x', '2026-12-24 feita'], ['dep:y', '2026-12-24 feita'], ['sub:y/1', '2026-12-24 feita'], ['sub:y/2', '2026-12-22 feita']])).map((x) => x.chave), ['dep:y', 'dep:x']);
});

test('rotina do PC: espera a loja ocupada sem voltar a insistir na que deu erro', async () => {
  const chamadas = [];
  const respostas = [
    { falta: true, lojas: { a: 'ocupada', b: 'erro: site fora do ar', c: 'ok' } },
    { falta: true, lojas: { a: 'continua' } },
    { falta: false, lojas: { a: 'parcial' } },
  ];
  const quando = [];
  const coleta = { coletor: {}, trabalhar: async ({ so }) => { chamadas.push(so); quando.push(performance.now()); return respostas[chamadas.length - 1]; } };
  const r = await criarRotina(null, { coleta, ocupada: 60 }).coletarAgora();
  assert.deepEqual(chamadas, [null, ['a'], ['a']]);
  assert.ok(quando[1] - quando[0] >= 50 && quando[2] - quando[1] < 50, 'espera só enquanto outra janela está com a loja');
  assert.deepEqual(r.lojas, { a: 'parcial', b: 'erro: site fora do ar', c: 'ok' });
});

test('a corrente parou no meio: a busca fica sabendo do que já foi lido', async () => {
  const praca = await garantirPracaPadrao(db), todas = await fontesAtivas(db, praca.slug);
  const avisos = async () => new Map((await db.prepare("SELECT chave, valor FROM meta WHERE chave LIKE 'catalogo:%'").all()).map((m) => [m.chave, m.valor]));
  await db.prepare("DELETE FROM meta WHERE chave LIKE 'catalogo:%'").run();
  await criarColeta(db).mostrarMetades({ savegnago: 'ok', atacadao: 'continua', tenda: 'presa', americanas: 'erro: caiu', nissei: 'ocupada', rosario: 'parcial' });
  const avisadas = new Set([...(await avisos()).keys()].map((c) => Number(c.split(':')[1])));
  assert.deepEqual(todas.filter((f) => avisadas.has(f.id)).map((f) => f.mercado).sort(), ['americanas', 'atacadao', 'nissei', 'tenda']);
});

test('loja que aceita a conexão e não responde não segura as outras', async () => {
  const tenda = MERCADOS.tenda.modulo;
  let soltar;
  MERCADOS.tenda.modulo = { info: tenda.info, planejar: () => new Promise((r) => { soltar = r; }) };
  try {
    const r = await criarColeta(db).trabalhar({ prazo: Date.now() + 1500, so: ['savegnago', 'tenda'], tolerancia: 100 });
    assert.deepEqual(r, { falta: false, lojas: { savegnago: 'em dia', tenda: 'presa' } }, 'e não chama a próxima só por causa dela');
  } finally {
    soltar([]);
    MERCADOS.tenda.modulo = tenda;
  }
});
