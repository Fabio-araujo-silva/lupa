// Aproveita o histórico que o mercado-otimizador já tinha gravado (mesmos três mercados, mesmo
// CEP de São Carlos). São observações reais, antigas: entram só na linha do tempo.

import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { transacao, lerMeta, gravarMeta } from './banco.js';
import { hojeSP, diaNum } from './tempo.js';

const perto = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.005);

/** @returns {number} períodos importados (0 se já tinha sido feito ou não há o que importar) */
export function importarOtimizador(db, fonte, caminho) {
  const chave = `otimizador:${fonte.id}`;
  if (lerMeta(db, chave) != null || !caminho || !fs.existsSync(caminho)) return 0;

  let linhas;
  try {
    const o = new DatabaseSync(caminho, { readOnly: true });
    linhas = o.prepare(`SELECT e.ean, p.preco, p.precoDe, p.disponivel, p.coletadoEm
      FROM Preco p JOIN Oferta f ON f.id = p.ofertaId JOIN Mercado m ON m.id = f.mercadoId
      JOIN ProdutoEan e ON e.id = f.produtoEanId
      WHERE m.slug = ? AND e.ean IS NOT NULL AND p.preco > 0 ORDER BY e.ean, p.coletadoEm`).all(fonte.mercado);
    o.close();
  } catch {
    return 0;
  }

  const itemDoEan = db.prepare('SELECT i.id FROM itens i JOIN produtos p ON p.id = i.produto_id WHERE i.mercado = ? AND p.ean = ? LIMIT 1');
  const primeiro = db.prepare('SELECT MIN(desde) AS d FROM precos WHERE fonte_id = ? AND item_id = ?');
  const insere = db.prepare(`INSERT OR IGNORE INTO precos (fonte_id, item_id, desde, ate, preco, preco_de, anunciada, disponivel, obs, origem)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'otimizador')`);
  let gravados = 0;

  transacao(db, () => {
    for (let a = 0; a < linhas.length;) {
      let b = a;
      while (b < linhas.length && linhas[b].ean === linhas[a].ean) b++;
      const item = itemDoEan.get(fonte.mercado, linhas[a].ean);
      if (item) {
        const limite = primeiro.get(fonte.id, item.id)?.d || hojeSP();
        // uma leitura por dia (a última do dia), emendada em períodos
        const porDia = new Map();
        for (const l of linhas.slice(a, b)) {
          const dia = hojeSP(new Date(Number(l.coletadoEm)));
          if (dia < limite) porDia.set(dia, l);
        }
        let per = null;
        const fecha = () => {
          if (!per) return;
          insere.run(fonte.id, item.id, per.desde, per.ate, per.preco, per.de, per.de ? 1 : 0, per.disp, per.obs);
          gravados++;
        };
        for (const [dia, l] of [...porDia].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
          const de = l.precoDe > l.preco * 1.005 ? l.precoDe : null;
          const disp = l.disponivel === 0 ? 0 : 1;
          if (per && perto(per.preco, l.preco) && perto(per.de, de) && per.disp === disp && diaNum(dia) - diaNum(per.ate) <= 10) {
            per.ate = dia;
            per.obs++;
          } else {
            fecha();
            per = { desde: dia, ate: dia, preco: l.preco, de, disp, obs: 1 };
          }
        }
        fecha();
      }
      a = b;
    }
  });
  gravarMeta(db, chave, gravados);
  return gravados;
}
