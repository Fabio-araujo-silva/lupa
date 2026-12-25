// O mesmo produto (mesmo código de barras) nos outros mercados da praça: quem está mais barato hoje.
// Mercado só se compara com mercado, e farmácia com farmácia.
//
// É a única conferência que já vale no primeiro dia, antes de existir histórico: uma "oferta" que custa
// mais do que o preço comum do concorrente não compensa, seja qual for o desconto anunciado.
//
// O resultado fica guardado em cada veredito (colunas cidade e outro_*), porque a lista filtra, conta e
// ordena por ele. Quem grava vereditos chama cruzarMercados() logo depois.

import { transacao } from './banco.js';
import { doTipo, tipoDe } from './mercados/index.js';
import { dosesSeNegam, lerRemedio } from './remedio.js';

export const MENOR = 1;      // nenhum outro mercado vende mais barato (empate conta)
export const MAIS_CARO = -1; // há outro mercado vendendo o mesmo produto por menos

// O código de barras igual não garante a mesma embalagem: há sites que usam o da unidade na caixa
// fechada (chiclete de R$ 3,85 x caixa com 21 por R$ 48) e há cadastro errado. Medido em 13/12/2026 nos
// três mercados de São Carlos: de 4.050 produtos em comum, 14 tinham preço 3 vezes maior num deles, e
// todos eram embalagem diferente; abaixo disso a diferença costuma ser de verdade (atacado x varejo).
const RAZAO_MAXIMA = 3;
// Remédio varia mais: em 24/12/2026, de 2.206 produtos vendidos nas duas farmácias, 5 custavam mais de 3
// vezes o preço da outra, e era a mesma caixa (enalapril a R$ 5,09 e a R$ 19,99). Vale quando o tamanho
// aparece nos dois nomes e bate; a maior diferença vista foi de 3,9 vezes.
const RAZAO_FARMACIA = 6;
// Nomes de catálogo desatualizados passam (pão de 430 g num site e 450 g no outro); embalagens
// diferentes, não (maionese 500 g x 2 potes de 500 g).
const FOLGA_GRAMATURA = 0.12;
const EMPATE = 0.004;

/** Dá para comparar o preço de `a` com o de `b`? Os dois têm { mercado, preco, gramTotal, gramUn } e, na farmácia, o nome. */
export function comparavel(a, b) {
  if (!(a.preco > 0) || !(b.preco > 0)) return false;
  // o mesmo código de barras no Brasart de 160 mg e no de 80 mg é cadastro errado
  if (a.nome && b.nome && tipoDe(a.mercado) === 'farmacia' && dosesSeNegam(lerRemedio(a.nome), lerRemedio(b.nome))) return false;
  const conferido = a.gramTotal > 0 && b.gramTotal > 0 && a.gramUn === b.gramUn;
  if (conferido && Math.abs(a.gramTotal - b.gramTotal) / Math.max(a.gramTotal, b.gramTotal) > FOLGA_GRAMATURA) return false;
  const razao = a.preco > b.preco ? a.preco / b.preco : b.preco / a.preco;
  return razao < (conferido && tipoDe(a.mercado) === 'farmacia' ? RAZAO_FARMACIA : RAZAO_MAXIMA);
}

/**
 * Entre as ofertas de um mesmo produto, acha para `a` o concorrente mais barato.
 * @param grupo linhas { fonte, item, mercado, preco, disponivel, gramTotal, gramUn } do mesmo produto
 * @returns {{ cidade: 1|-1|null, outro: object|null }}
 */
export function comparar(a, grupo) {
  let outro = null;
  for (const b of grupo) {
    if (b === a || b.mercado === a.mercado || tipoDe(b.mercado) !== tipoDe(a.mercado)) continue;
    if (!b.disponivel || !comparavel(a, b)) continue;
    if (!outro || b.preco < outro.preco) outro = b;
  }
  if (!outro) return { cidade: null, outro: null };
  // sem estoque aqui não há "menor da cidade" a anunciar, mas vale saber onde tem
  if (!a.disponivel) return { cidade: null, outro };
  return { cidade: a.preco <= outro.preco + EMPATE ? MENOR : MAIS_CARO, outro };
}

const FARMACIAS = doTipo('farmacia').map((m) => `'${m}'`).join(', ');

/**
 * Refaz a comparação entre mercados nos vereditos de uma praça.
 * @param {{itens?: Iterable<number>, fonte?: number}} [o] itens: limita aos produtos destes itens (uma coleta em
 *        andamento grava em lotes); fonte: aos que esta loja vende ou deixou de vender; sem nada, a praça inteira
 * @returns {number} quantos vereditos mudaram
 */
export async function cruzarMercados(db, praca, o = {}) {
  let linhas;
  const campos = `v.fonte_id AS fonte, v.item_id AS item, i.produto_id AS produto, f.mercado, v.preco, v.disponivel,
    i.gram_total AS gramTotal, i.gram_un AS gramUn, CASE WHEN f.mercado IN (${FARMACIAS}) THEN i.nome END AS nome,
    v.cidade, v.outro_preco AS outroPreco, v.outro_fonte AS outroFonte, v.outro_item AS outroItem`;
  if (o.itens) {
    const ids = [...new Set(o.itens)].map(Number).filter(Number.isInteger);
    if (!ids.length) return 0;
    // parte do produto: itens dele -> vereditos -> fonte
    linhas = await db.prepare(`SELECT ${campos}
      FROM itens i JOIN vereditos v ON v.item_id = i.id JOIN fontes f ON f.id = v.fonte_id
      WHERE i.produto_id IN (SELECT produto_id FROM itens WHERE id = ANY(?::int[])) AND f.praca = ? AND f.ativa = 1`).all(ids, praca);
  } else {
    // o que uma loja só vende não tem com o que comparar: é quase tudo, e nem sai do banco
    const daPraca = 'FROM vereditos v JOIN fontes f ON f.id = v.fonte_id JOIN itens i ON i.id = v.item_id WHERE f.praca = ?1 AND f.ativa = 1';
    linhas = await db.prepare(`SELECT ${campos} ${daPraca} AND i.produto_id IN (SELECT i.produto_id ${daPraca} GROUP BY i.produto_id
      HAVING (COUNT(*) > 1 OR COUNT(v.outro_preco) > 0)${o.fonte ? ' AND bool_or(v.fonte_id = ?2 OR v.outro_fonte = ?2)' : ''})`).all(praca, ...(o.fonte ? [o.fonte] : []));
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

  // Uma instrução por pacote de 500 (e não uma por linha). Sempre na mesma ordem (loja, item): duas coletas
  // gravando juntas travam as linhas na mesma sequência e não ficam esperando uma pela outra.
  mudancas.sort((a, b) => a[5] - b[5] || a[6] - b[6]);
  await transacao(db, async () => {
    for (let i = 0; i < mudancas.length; i += 500) {
      const parte = mudancas.slice(i, i + 500);
      const col = (k) => parte.map((m) => m[k]);
      await db.prepare(`UPDATE vereditos v SET cidade = x.cidade, outro_preco = x.preco, outro_mercado = x.mercado,
          outro_fonte = x.fonte, outro_item = x.item
        FROM unnest(?::int[], ?::float8[], ?::text[], ?::int[], ?::int[], ?::int[], ?::int[])
          AS x (cidade, preco, mercado, fonte, item, fonte_id, item_id)
        WHERE v.fonte_id = x.fonte_id AND v.item_id = x.item_id`).run(col(0), col(1), col(2), col(3), col(4), col(5), col(6));
    }
  });
  return mudancas.length;
}

/** Quantas ofertas da praça dá para comparar com outra loja do mesmo tipo, e como se saem. */
export async function resumoDaCidade(db, praca, tipo = 'mercado') {
  const r = await db.prepare(`SELECT COUNT(*) FILTER (WHERE v.cidade = 1) AS menor, COUNT(*) FILTER (WHERE v.cidade = -1) AS outro
    FROM vereditos v JOIN fontes f ON f.id = v.fonte_id
    WHERE f.praca = ? AND f.ativa = 1 AND f.mercado = ANY(?::text[]) AND v.em_oferta = 1`).get(praca, doTipo(tipo));
  return { menor: r.menor, outro: r.outro, comparadas: r.menor + r.outro };
}
