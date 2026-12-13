// Arrumações feitas quando o banco é aberto por uma versão mais nova da Lupa. Cada uma roda uma vez só
// (ou é barata o bastante para rodar sempre) e não depende de rede.

import { lerMeta, gravarMeta, transacao } from './banco.js';
import { extrairGramatura, precoUnitario } from './gramatura.js';
import { cruzarMercados } from './cidade.js';

// Sobe quando o leitor de gramatura (src/gramatura.js) passa a dar outro resultado para o mesmo nome.
//   2: "Shampoo 2x1 650ml" deixou de ser lido como 2 embalagens; idem "23x38cm", "11X15".
export const VERSAO_GRAMATURA = '2';

const ler = (nome) => {
  const g = extrairGramatura(nome || '');
  return g.confianca === 'baixa' ? { total: null, un: null } : { total: g.total, un: g.un };
};
const mesma = (a, b) => (a.total == null && b.total == null)
  || (a.total != null && b.total != null && a.un === b.un && Math.abs(a.total - b.total) <= Math.max(a.total, b.total) * 0.005);

/**
 * Relê o tamanho de todos os produtos com o leitor atual.
 *
 * Sem isto, uma correção no leitor apareceria na próxima coleta como "a embalagem encolheu": o tamanho
 * guardado (errado) seria comparado com o novo (certo). O histórico de embalagens guarda o nome da época,
 * então cada linha pode ser relida do próprio nome.
 * @returns {number} produtos cujo tamanho mudou
 */
export function reprocessarGramaturas(db) {
  let mudados = 0;
  transacao(db, () => {
    const embs = db.prepare('SELECT item_id AS item, dia, nome, gram_total AS total, gram_un AS un FROM embalagens ORDER BY item_id, dia').all();
    const atualiza = db.prepare('UPDATE embalagens SET gram_total = ?, gram_un = ? WHERE item_id = ? AND dia = ?');
    const apaga = db.prepare('DELETE FROM embalagens WHERE item_id = ? AND dia = ?');
    let anterior = null; // última linha mantida do mesmo produto
    for (const e of embs) {
      if (anterior && anterior.item !== e.item) anterior = null;
      const g = ler(e.nome);
      // linha sem tamanho legível, ou igual à anterior: não é uma mudança de embalagem
      if (g.total == null || (anterior && mesma(anterior, g))) { apaga.run(e.item, e.dia); continue; }
      if (!mesma(g, e)) atualiza.run(g.total, g.un, e.item, e.dia);
      anterior = { item: e.item, ...g };
    }

    const itens = db.prepare('SELECT id, nome, gram_total AS total, gram_un AS un FROM itens').all();
    const atualizaItem = db.prepare('UPDATE itens SET gram_total = ?, gram_un = ? WHERE id = ?');
    const vereditos = db.prepare('SELECT fonte_id AS fonte, preco FROM vereditos WHERE item_id = ?');
    // o preço por quilo sai do tamanho; o aviso de reduflação é refeito na próxima coleta
    const atualizaVeredito = db.prepare('UPDATE vereditos SET unit = ?, unit_un = ?, reduflacao = NULL WHERE fonte_id = ? AND item_id = ?');
    for (const i of itens) {
      const g = ler(i.nome);
      if (mesma(g, i)) continue;
      mudados++;
      atualizaItem.run(g.total, g.un, i.id);
      for (const v of vereditos.all(i.id)) {
        const u = g.total ? precoUnitario(v.preco, { total: g.total, un: g.un, confianca: 'alta' }) : null;
        atualizaVeredito.run(u?.valor ?? null, u?.un ?? null, v.fonte, i.id);
      }
    }
  });
  return mudados;
}

/** Deixa o banco no formato que esta versão espera. Chamado uma vez, logo depois de abrir. */
export function manterBanco(db) {
  const feito = { gramaturas: 0, cruzados: 0 };
  if (lerMeta(db, 'gramatura_versao') !== VERSAO_GRAMATURA) {
    feito.gramaturas = reprocessarGramaturas(db);
    gravarMeta(db, 'gramatura_versao', VERSAO_GRAMATURA);
  }
  // a comparação entre mercados é barata de refazer e cobre os bancos criados antes de ela existir
  for (const p of db.prepare('SELECT slug FROM pracas').all()) feito.cruzados += cruzarMercados(db, p.slug);
  return feito;
}
