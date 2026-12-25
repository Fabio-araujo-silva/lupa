// Arrumações feitas quando o banco é aberto por uma versão mais nova da Lupa. Cada uma roda uma vez só
// (ou é barata o bastante para rodar sempre) e não depende de rede.

import { lerMeta, gravarMeta, transacao } from './banco.js';
import { guardando } from './historico.js';
import { leitorDe, tamanhoPorPeso } from './gramatura.js';
import { avisar } from './catalogo.js';
import { cruzarMercados } from './cidade.js';
import { limparCodigo } from './codigo.js';
import { tipoDe } from './mercados/index.js';

// Sobe quando o leitor de gramatura (src/gramatura.js) passa a dar outro resultado para o mesmo nome.
//   2: "Shampoo 2x1 650ml" deixou de ser lido como 2 embalagens; idem "23x38cm", "11X15".
//   3: "Fígado Bovino Congelado Kg" passou a ser lido como 1 kg.
//   4: "Reparação Total 5+ L'Oréal" deixou de ser lido como 5 litros.
//   5: "Sabonete 8 Unidades 90g" passou a ser lido como oito, e "Ref. 2151 un" deixou de ser quantidade.
export const VERSAO_GRAMATURA = '5';

const ler = (mercado, nome, kg) => {
  const doNome = leitorDe(tipoDe(mercado)).tamanho(nome || '');
  const g = kg ? tamanhoPorPeso(kg, doNome) : doNome;
  return g.confianca === 'baixa' ? { total: null, un: null } : { total: g.total, un: g.un };
};
const mesma = (a, b) => (a.total == null && b.total == null)
  || (a.total != null && b.total != null && a.un === b.un && Math.abs(a.total - b.total) <= Math.max(a.total, b.total) * 0.005);

/** Roda `sql` com as linhas em colunas (`unnest`), mil por vez: uma instrução por linha deixaria o site minutos parado. */
async function emPacotes(db, sql, linhas) {
  for (let i = 0; i < linhas.length; i += 1000) {
    const parte = linhas.slice(i, i + 1000);
    await db.prepare(sql).run(...parte[0].map((_, k) => parte.map((l) => l[k])));
  }
}

/**
 * Relê o tamanho de todos os produtos com o leitor atual.
 *
 * Sem isto, uma correção no leitor apareceria na próxima coleta como "a embalagem encolheu": o tamanho
 * guardado (errado) seria comparado com o novo (certo). O histórico de embalagens guarda o nome da época,
 * então cada linha pode ser relida do próprio nome.
 * @returns {Promise<number>} produtos cujo tamanho mudou
 */
export async function reprocessarGramaturas(db) {
  const mudados = [];
  await transacao(db, async () => {
    const pesos = new Map((await db.prepare('SELECT item_id AS item, kg FROM pesos ORDER BY desde').all()).map((p) => [p.item, p.kg]));
    const embs = await db.prepare(`SELECT e.item_id AS item, e.dia, e.nome, e.gram_total AS total, e.gram_un AS un, i.mercado
      FROM embalagens e JOIN itens i ON i.id = e.item_id ORDER BY e.item_id, e.dia`).all();
    // some só a linha que não conta mudança nenhuma, e o nome que estava nela fica em `nomes`, até a véspera da linha seguinte
    await guardando(db);
    await db.prepare(`INSERT INTO nomes (item_id, nome, ate) SELECT e.item_id, e.nome, MAX(e.ate) FROM (SELECT item_id, nome,
        COALESCE((LEAD(dia) OVER (PARTITION BY item_id ORDER BY dia)::date - 1)::text, dia) AS ate FROM embalagens) e JOIN itens i ON i.id = e.item_id
      WHERE e.nome <> i.nome AND NOT EXISTS (SELECT 1 FROM nomes n WHERE n.item_id = e.item_id AND n.nome = e.nome) GROUP BY e.item_id, e.nome
      ON CONFLICT DO NOTHING`).run();
    const saem = [], relidas = [];
    let anterior = null; // última linha mantida do mesmo produto
    for (const e of embs) {
      if (anterior && anterior.item !== e.item) anterior = null;
      const g = ler(e.mercado, e.nome, pesos.get(e.item));
      // linha sem tamanho legível, ou igual à anterior: não é uma mudança de embalagem
      if (g.total == null || (anterior && mesma(anterior, g))) { saem.push([e.item, e.dia]); continue; }
      if (!mesma(g, e)) relidas.push([g.total, g.un, e.item, e.dia]);
      anterior = { item: e.item, ...g };
    }
    await emPacotes(db, `DELETE FROM embalagens e USING unnest(?::int[], ?::text[]) AS x (item, dia)
      WHERE e.item_id = x.item AND e.dia = x.dia`, saem);
    await emPacotes(db, `UPDATE embalagens e SET gram_total = x.total, gram_un = x.un
      FROM unnest(?::float8[], ?::text[], ?::int[], ?::text[]) AS x (total, un, item, dia) WHERE e.item_id = x.item AND e.dia = x.dia`, relidas);

    const novos = new Map();
    for (const i of await db.prepare('SELECT id, mercado, nome, gram_total AS total, gram_un AS un FROM itens').all()) {
      const g = ler(i.mercado, i.nome, pesos.get(i.id));
      if (mesma(g, i)) continue;
      mudados.push([g.total, g.un, i.id]);
      novos.set(i.id, { ...g, mercado: i.mercado });
    }
    await emPacotes(db, `UPDATE itens i SET gram_total = x.total, gram_un = x.un
      FROM unnest(?::float8[], ?::text[], ?::int[]) AS x (total, un, item) WHERE i.id = x.item`, mudados);

    // o preço por quilo sai do tamanho; o aviso de reduflação é refeito na próxima coleta
    const vereditos = await db.prepare('SELECT fonte_id AS fonte, item_id AS item, preco FROM vereditos WHERE item_id = ANY(?::int[])').all([...novos.keys()]);
    await emPacotes(db, `UPDATE vereditos v SET unit = x.unit, unit_un = x.un, reduflacao = NULL
      FROM unnest(?::float8[], ?::text[], ?::int[], ?::int[]) AS x (unit, un, fonte, item) WHERE v.fonte_id = x.fonte AND v.item_id = x.item`,
    vereditos.map((v) => {
      const g = novos.get(v.item);
      const u = g.total ? leitorDe(tipoDe(g.mercado)).precoUnitario(v.preco, { total: g.total, un: g.un, confianca: 'alta' }) : null;
      return [u?.valor ?? null, u?.un ?? null, v.fonte, v.item];
    }));
  });
  return mudados.length;
}

// Sobe quando muda a forma de guardar o código de barras (src/codigo.js).
//   1: sem os zeros da frente. "070330728509" e "0070330728509" eram dois produtos, e as lojas deles não se comparavam.
export const VERSAO_CODIGOS = '1';

/**
 * Põe os códigos guardados na forma de agora. Quem ficou com o código de outro passa a ser o mesmo produto.
 * @returns {Promise<number[]>} os itens que mudaram de produto
 */
export async function juntarCodigos(db) {
  const mudados = [];
  await transacao(db, async () => {
    const guardados = await db.prepare("SELECT id, ean FROM produtos WHERE ean LIKE '0%' ORDER BY id").all();
    for (const p of guardados) {
      const ean = limparCodigo(p.ean);
      if (!ean) continue;
      const mesmo = await db.prepare('SELECT id FROM produtos WHERE ean = ?').get(ean);
      if (!mesmo) await db.prepare('UPDATE produtos SET ean = ? WHERE id = ?').run(ean, p.id);
      else mudados.push(...(await db.prepare('UPDATE itens SET produto_id = ? WHERE produto_id = ? RETURNING id').all(mesmo.id, p.id)).map((i) => i.id));
    }
  });
  return mudados;
}

// Sobe quando a regra da comparação entre mercados (src/cidade.js) muda.
export const VERSAO_CRUZAMENTO = '1';

/** Deixa o banco no formato que esta versão espera. Chamado logo depois de abrir; não faz nada se já está em dia. */
export async function manterBanco(db) {
  const feito = { codigos: 0, gramaturas: 0, cruzados: 0 };
  if ((await lerMeta(db, 'codigos_versao')) !== VERSAO_CODIGOS) {
    const itens = await juntarCodigos(db);
    feito.codigos = itens.length;
    await gravarMeta(db, 'codigos_versao', VERSAO_CODIGOS);
    if (itens.length) {
      for (const p of await db.prepare('SELECT slug FROM pracas').all()) await cruzarMercados(db, p.slug, { itens });
      for (const f of await db.prepare('SELECT id FROM fontes').all()) await avisar(db, f.id); // o catálogo guardado diz de que produto é cada item
    }
  }
  if ((await lerMeta(db, 'gramatura_versao')) !== VERSAO_GRAMATURA) {
    feito.gramaturas = await reprocessarGramaturas(db);
    await gravarMeta(db, 'gramatura_versao', VERSAO_GRAMATURA);
    for (const f of await db.prepare('SELECT id FROM fontes').all()) await avisar(db, f.id); // o preço por quilo mudou
  }
  // a coleta mantém a comparação em dia; aqui só quando a regra muda (ou o banco é de antes dela)
  if ((await lerMeta(db, 'cruzamento_versao')) !== VERSAO_CRUZAMENTO) {
    for (const p of await db.prepare('SELECT slug FROM pracas').all()) feito.cruzados += await cruzarMercados(db, p.slug);
    await gravarMeta(db, 'cruzamento_versao', VERSAO_CRUZAMENTO);
  }
  return feito;
}
