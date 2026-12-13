// O mesmo produto (mesmo código de barras) nos outros mercados da praça: quem está mais barato hoje.
//
// É a única conferência que já vale no primeiro dia, antes de existir histórico: uma "oferta" que custa
// mais do que o preço comum do concorrente não compensa, seja qual for o desconto anunciado.
//
// O resultado fica guardado em cada veredito (colunas cidade e outro_*), porque a lista filtra, conta e
// ordena por ele. Quem grava vereditos chama cruzarMercados() logo depois.

import { transacao } from './banco.js';

export const MENOR = 1;      // nenhum outro mercado vende mais barato (empate conta)
export const MAIS_CARO = -1; // há outro mercado vendendo o mesmo produto por menos

// O código de barras igual não garante a mesma embalagem: há sites que usam o da unidade na caixa
// fechada (chiclete de R$ 3,85 x caixa com 21 por R$ 48) e há cadastro errado. Medido em 13/12/2026 nos
// três mercados de São Carlos: de 4.050 produtos em comum, 14 tinham preço 3 vezes maior num deles, e
// todos eram embalagem diferente; abaixo disso a diferença costuma ser de verdade (atacado x varejo).
const RAZAO_MAXIMA = 3;
// Nomes de catálogo desatualizados passam (pão de 430 g num site e 450 g no outro); embalagens
// diferentes, não (maionese 500 g x 2 potes de 500 g).
const FOLGA_GRAMATURA = 0.12;
const EMPATE = 0.004;

/** Dá para comparar o preço de `a` com o de `b`? Os dois têm { preco, gramTotal, gramUn }. */
export function comparavel(a, b) {
  if (!(a.preco > 0) || !(b.preco > 0)) return false;
  const razao = a.preco > b.preco ? a.preco / b.preco : b.preco / a.preco;
  if (razao >= RAZAO_MAXIMA) return false;
  if (a.gramTotal > 0 && b.gramTotal > 0 && a.gramUn === b.gramUn) {
    const maior = Math.max(a.gramTotal, b.gramTotal);
    if (Math.abs(a.gramTotal - b.gramTotal) / maior > FOLGA_GRAMATURA) return false;
  }
  return true;
}

/**
 * Entre as ofertas de um mesmo produto, acha para `a` o concorrente mais barato.
 * @param grupo linhas { fonte, item, mercado, preco, disponivel, gramTotal, gramUn } do mesmo produto
 * @returns {{ cidade: 1|-1|null, outro: object|null }}
 */
export function comparar(a, grupo) {
  let outro = null;
  for (const b of grupo) {
    if (b === a || b.mercado === a.mercado || !b.disponivel || !comparavel(a, b)) continue;
    if (!outro || b.preco < outro.preco) outro = b;
  }
  if (!outro) return { cidade: null, outro: null };
  // sem estoque aqui não há "menor da cidade" a anunciar, mas vale saber onde tem
  if (!a.disponivel) return { cidade: null, outro };
  return { cidade: a.preco <= outro.preco + EMPATE ? MENOR : MAIS_CARO, outro };
}

/**
 * Refaz a comparação entre mercados nos vereditos de uma praça.
 * @param {{itens?: Iterable<number>}} [o] limita aos produtos destes itens (uma coleta em andamento
 *        grava em lotes); sem isso, a praça inteira
 * @returns {number} quantos vereditos mudaram
 */
export function cruzarMercados(db, praca, o = {}) {
  let linhas;
  const campos = `v.fonte_id AS fonte, v.item_id AS item, i.produto_id AS produto, f.mercado, v.preco, v.disponivel,
    i.gram_total AS gramTotal, i.gram_un AS gramUn,
    v.cidade, v.outro_preco AS outroPreco, v.outro_fonte AS outroFonte, v.outro_item AS outroItem`;
  if (o.itens) {
    const ids = [...new Set(o.itens)].map(Number).filter(Number.isInteger);
    if (!ids.length) return 0;
    // parte do produto (itens dele -> vereditos -> fonte); solto, o SQLite começava pelas fontes
    linhas = db.prepare(`SELECT ${campos}
      FROM itens i CROSS JOIN vereditos v INDEXED BY vereditos_item ON v.item_id = i.id CROSS JOIN fontes f ON f.id = v.fonte_id
      WHERE i.produto_id IN (SELECT produto_id FROM itens WHERE id IN (${ids.join(',')})) AND f.praca = ? AND f.ativa = 1`).all(praca);
  } else {
    linhas = db.prepare(`SELECT ${campos}
      FROM vereditos v JOIN fontes f ON f.id = v.fonte_id JOIN itens i ON i.id = v.item_id
      WHERE f.praca = ? AND f.ativa = 1`).all(praca);
  }

  const grupos = new Map();
  for (const l of linhas) {
    const g = grupos.get(l.produto);
    if (g) g.push(l);
    else grupos.set(l.produto, [l]);
  }

  const mudancas = [];
  for (const g of grupos.values()) {
    for (const a of g) {
      const { cidade, outro } = g.length > 1 ? comparar(a, g) : { cidade: null, outro: null };
      const igual = (a.cidade ?? null) === cidade
        && (a.outroFonte ?? null) === (outro?.fonte ?? null)
        && (a.outroItem ?? null) === (outro?.item ?? null)
        && (outro ? a.outroPreco != null && Math.abs(a.outroPreco - outro.preco) < 0.0005 : a.outroPreco == null);
      if (!igual) mudancas.push([cidade, outro?.preco ?? null, outro?.mercado ?? null, outro?.fonte ?? null, outro?.item ?? null, a.fonte, a.item]);
    }
  }
  if (!mudancas.length) return 0;

  const grava = db.prepare(`UPDATE vereditos SET cidade = ?, outro_preco = ?, outro_mercado = ?, outro_fonte = ?, outro_item = ?
    WHERE fonte_id = ? AND item_id = ?`);
  transacao(db, () => { for (const m of mudancas) grava.run(...m); });
  return mudancas.length;
}

/** Quantas ofertas da praça dá para comparar com outro mercado, e como se saem. */
export function resumoDaCidade(db, praca) {
  const r = db.prepare(`SELECT COALESCE(SUM(v.cidade = 1), 0) AS menor, COALESCE(SUM(v.cidade = -1), 0) AS outro
    FROM vereditos v JOIN fontes f ON f.id = v.fonte_id
    WHERE f.praca = ? AND f.ativa = 1 AND v.em_oferta = 1`).get(praca);
  return { menor: r.menor, outro: r.outro, comparadas: r.menor + r.outro };
}
