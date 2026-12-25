// Arrumações feitas quando o banco é aberto por uma versão mais nova da Lupa. Cada uma roda uma vez só
// (ou é barata o bastante para rodar sempre) e não depende de rede.

import { lerMeta, gravarMeta, transacao } from './banco.js';
import { leitorDe, tamanhoPorPeso } from './gramatura.js';
import { cruzarMercados } from './cidade.js';
import { tipoDe } from './mercados/index.js';

// Sobe quando o leitor de gramatura (src/gramatura.js) passa a dar outro resultado para o mesmo nome.
//   2: "Shampoo 2x1 650ml" deixou de ser lido como 2 embalagens; idem "23x38cm", "11X15".
//   3: "Fígado Bovino Congelado Kg" passou a ser lido como 1 kg.
//   4: "Reparação Total 5+ L'Oréal" deixou de ser lido como 5 litros.
export const VERSAO_GRAMATURA = '4';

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
  let mudados = 0;
  await transacao(db, async () => {
    const pesos = new Map((await db.prepare('SELECT item_id AS item, kg FROM pesos ORDER BY desde').all()).map((p) => [p.item, p.kg]));
    const embs = await db.prepare(`SELECT e.item_id AS item, e.dia, e.nome, e.gram_total AS total, e.gram_un AS un, i.mercado
      FROM embalagens e JOIN itens i ON i.id = e.item_id ORDER BY e.item_id, e.dia`).all();
    const atualiza = db.prepare('UPDATE embalagens SET gram_total = ?, gram_un = ? WHERE item_id = ? AND dia = ?');
    const apaga = db.prepare('DELETE FROM embalagens WHERE item_id = ? AND dia = ?');
    let anterior = null; // última linha mantida do mesmo produto
    for (const e of embs) {
      if (anterior && anterior.item !== e.item) anterior = null;
      const g = ler(e.mercado, e.nome, pesos.get(e.item));
      // linha sem tamanho legível, ou igual à anterior: não é uma mudança de embalagem
      if (g.total == null || (anterior && mesma(anterior, g))) { await apaga.run(e.item, e.dia); continue; }
      if (!mesma(g, e)) await atualiza.run(g.total, g.un, e.item, e.dia);
      anterior = { item: e.item, ...g };
    }

    const itens = await db.prepare('SELECT id, mercado, nome, gram_total AS total, gram_un AS un FROM itens').all();
    const atualizaItem = db.prepare('UPDATE itens SET gram_total = ?, gram_un = ? WHERE id = ?');
    const vereditos = db.prepare('SELECT fonte_id AS fonte, preco FROM vereditos WHERE item_id = ?');
    // o preço por quilo sai do tamanho; o aviso de reduflação é refeito na próxima coleta
    const atualizaVeredito = db.prepare('UPDATE vereditos SET unit = ?, unit_un = ?, reduflacao = NULL WHERE fonte_id = ? AND item_id = ?');
    for (const i of itens) {
      const g = ler(i.mercado, i.nome, pesos.get(i.id));
      if (mesma(g, i)) continue;
      mudados++;
      await atualizaItem.run(g.total, g.un, i.id);
      for (const v of await vereditos.all(i.id)) {
        const u = g.total ? leitorDe(tipoDe(i.mercado)).precoUnitario(v.preco, { total: g.total, un: g.un, confianca: 'alta' }) : null;
        await atualizaVeredito.run(u?.valor ?? null, u?.un ?? null, v.fonte, i.id);
      }
    }
  });
  return mudados;
}

// Sobe quando a regra da comparação entre mercados (src/cidade.js) muda.
export const VERSAO_CRUZAMENTO = '1';

/** Deixa o banco no formato que esta versão espera. Chamado logo depois de abrir; não faz nada se já está em dia. */
export async function manterBanco(db) {
  const feito = { gramaturas: 0, cruzados: 0 };
  if ((await lerMeta(db, 'gramatura_versao')) !== VERSAO_GRAMATURA) {
    feito.gramaturas = await reprocessarGramaturas(db);
    await gravarMeta(db, 'gramatura_versao', VERSAO_GRAMATURA);
  }
  // a coleta mantém a comparação em dia; aqui só quando a regra muda (ou o banco é de antes dela)
  if ((await lerMeta(db, 'cruzamento_versao')) !== VERSAO_CRUZAMENTO) {
    for (const p of await db.prepare('SELECT slug FROM pracas').all()) feito.cruzados += await cruzarMercados(db, p.slug);
    await gravarMeta(db, 'cruzamento_versao', VERSAO_CRUZAMENTO);
  }
  return feito;
}
