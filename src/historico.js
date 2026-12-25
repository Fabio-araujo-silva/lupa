// O histórico de preços é para sempre. Quem cuida disso:
//
//   historico       a tabela de onde se lê o passado: os períodos de `precos` e os guardados, com as mesmas colunas
//   precos_antigos  onde o período vai morar quando envelhece: em vez de uma linha para cada um, uma linha por produto,
//                   loja e ano, com os períodos em listas. Ocupa um quinto (de quem muda de preço umas 25 vezes
//                   por ano, como nos mercados), e assim muitos anos cabem no banco
//   nomes           como cada produto já se chamou, e com que código de barras: o preço de 2026 só diz alguma coisa se
//                   der para saber de quê
//   nao_apagar      o próprio banco recusa DELETE e TRUNCATE nas tabelas que contam a história
//
// Mudar de lugar não muda nada: a troca só vale se o que se lia antes e o que se lê depois forem iguais.

import { numDia, somaDias } from './tempo.js';

/** Dias que um período fica em `precos` depois de terminar. As telas e a coleta olham no máximo 60. */
export const RECENTE = 120;
const POR_VEZ = 4000;   // produtos guardados de cada vez, por loja: o que se acumular sai aos poucos
const RUINS = 20;       // produtos que não dá para guardar: mais que isto numa vez é outro problema, e para

/** O que conta a história: o que custou, onde, de que produto, com que código, nome, tamanho e peso, e que dias foram lidos. */
const PARA_SEMPRE = ['precos', 'precos_antigos', 'itens', 'produtos', 'fontes', 'nomes', 'embalagens', 'pesos', 'coletas'];

const LISTAS = 'desde, dias, preco, preco_de, marcas, faltas, selo, preco_atacado, qtd_atacado, origem';
const ABERTAS = `unnest(${LISTAS.split(', ').map((c) => `a.${c}`).join(', ')}) AS x (${LISTAS})`;

export const ESQUEMA_HISTORICO = `
CREATE TABLE IF NOT EXISTS precos_antigos (
  fonte_id INTEGER NOT NULL, item_id INTEGER NOT NULL,
  ano SMALLINT NOT NULL,        -- em que os períodos desta linha terminaram
  -- um elemento por período, do mais antigo ao mais novo, em todas as listas
  desde SMALLINT[] NOT NULL,    -- o dia em que começou, contado de 1º de janeiro do ano (negativo = começou antes dele)
  dias SMALLINT[] NOT NULL,     -- o período vai de desde a desde + dias
  preco BIGINT[] NOT NULL,      -- em décimos de milésimo de real: o que se vende por peso tem fração de centavo
  -- nas outras listas, a que não teria nada para dizer é nula
  preco_de BIGINT[],
  marcas SMALLINT[],            -- 1 = anunciada como oferta, 2 = em falta
  faltas SMALLINT[],            -- dias do período em que o produto não foi visto
  selo TEXT[], preco_atacado BIGINT[], qtd_atacado INTEGER[], origem TEXT[],
  PRIMARY KEY (fonte_id, item_id, ano)
);

-- o que o item era até o dia ate: num dia qualquer, vale a primeira linha dali em diante; se não há, o que está em itens
CREATE TABLE IF NOT EXISTS nomes (item_id INTEGER NOT NULL, ate TEXT NOT NULL, nome TEXT, ean TEXT, PRIMARY KEY (item_id, ate));

DO $feito$
DECLARE t TEXT;
BEGIN
  -- só quando muda: criar de novo a cada abertura travaria quem está lendo
  IF obj_description(to_regclass('historico'), 'pg_class') IS DISTINCT FROM 'versão 1' THEN
    DROP VIEW IF EXISTS historico;
    CREATE VIEW historico AS
      SELECT fonte_id, item_id, left(ate, 4)::int AS ano, desde, ate, preco, preco_de, anunciada, selo, preco_atacado, qtd_atacado,
        disponivel, obs, origem FROM precos
      UNION ALL
      SELECT a.fonte_id, a.item_id, a.ano::int, to_char(make_date(a.ano, 1, 1) + x.desde, 'YYYY-MM-DD'), to_char(make_date(a.ano, 1, 1) + x.desde + x.dias, 'YYYY-MM-DD'),
        x.preco / 10000::float8, x.preco_de / 10000::float8, COALESCE(x.marcas, 0) & 1, x.selo, x.preco_atacado / 10000::float8, x.qtd_atacado,
        1 - (COALESCE(x.marcas, 0) >> 1), x.dias + 1 - COALESCE(x.faltas, 0), x.origem
      FROM precos_antigos a CROSS JOIN LATERAL ${ABERTAS};
    COMMENT ON VIEW historico IS 'versão 1';
  END IF;

  IF to_regproc('nao_apagar') IS NULL THEN
    CREATE FUNCTION nao_apagar() RETURNS trigger LANGUAGE plpgsql AS $corpo$
    BEGIN
      IF current_setting('lupa.guardando', true) IS DISTINCT FROM 'sim' THEN
        RAISE EXCEPTION 'O histórico da Lupa não se apaga (% em %).', TG_OP, TG_TABLE_NAME;
      END IF;
      RETURN NULL;
    END $corpo$;
  END IF;
  FOREACH t IN ARRAY ARRAY[${PARA_SEMPRE.map((t) => `'${t}'`).join(', ')}] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'nao_apagar' AND tgrelid = to_regclass(t)) THEN
      EXECUTE format('CREATE TRIGGER nao_apagar BEFORE DELETE OR TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION nao_apagar()', t);
    END IF;
  END LOOP;
END $feito$;
`;

// ---------- ler ----------

/**
 * Os períodos de preço de uma loja, por produto, com o tamanho de cada um. Vêm em listas, uma linha por produto: a
 * mesma história em linhas soltas pesa até quatro vezes mais, e a Neon grátis para quando o banco manda 5 GB no mês.
 * @param {{desde:string, visto?:string, itens?:number[]|null}} o desde: até onde voltar; visto: só os produtos vistos
 *        desse dia em diante; itens: só estes
 * @returns {Promise<Map<number, {periodos:object[], gram:{gram_total:number|null, gram_un:string|null}}>>}
 */
export async function lerPeriodos(db, fonteId, { desde, visto = desde, itens = null }) {
  const lista = (c) => `array_agg(${c} ORDER BY h.desde)`;
  const ultimo = (c) => `(array_agg(h.${c} ORDER BY h.desde DESC))[1] AS ${c}`;
  const linhas = await db.prepare(`SELECT h.item_id AS item, i.gram_total, i.gram_un, ${lista("h.desde::date - DATE '1970-01-01'")} AS desde,
      ${lista('h.ate::date - h.desde::date')} AS dias, ${lista('h.preco')} AS preco, CASE WHEN COUNT(h.preco_de) > 0 THEN ${lista('h.preco_de')} END AS preco_de,
      ${lista('COALESCE(h.anunciada, 0) + 2 - 2 * COALESCE(h.disponivel, 1)')} AS marcas, ${['selo', 'preco_atacado', 'qtd_atacado'].map(ultimo).join(', ')}
    FROM historico h JOIN itens i ON i.id = h.item_id
    WHERE h.fonte_id = ?1 AND h.ano >= ?2 AND h.ate >= ?3${itens ? ' AND h.item_id = ANY(?5::int[])' : ''}
    GROUP BY h.item_id, i.gram_total, i.gram_un HAVING MAX(h.ate) >= ?4`)
    .all(fonteId, Number(desde.slice(0, 4)), desde, visto, ...(itens ? [itens] : []));
  return new Map(linhas.map((l) => {
    const periodos = l.desde.map((d, k) => ({
      desde: numDia(d), ate: numDia(d + l.dias[k]), preco: l.preco[k], precoDe: l.preco_de?.[k] ?? null,
      anunciada: l.marcas[k] & 1, disponivel: l.marcas[k] >> 1 ? 0 : 1,
    }));
    Object.assign(periodos.at(-1), { selo: l.selo, preco_atacado: l.preco_atacado, qtd_atacado: l.qtd_atacado });
    return [l.item, { periodos, gram: { gram_total: l.gram_total, gram_un: l.gram_un } }];
  }));
}

// ---------- guardar ----------

/** Deixa a transação em curso apagar do histórico. Só para quem põe a mesma coisa em outro lugar. */
export const guardando = (db) => db.prepare("SELECT set_config('lupa.guardando', 'sim', true)").get();

// o que não pode mudar: quantos períodos se leem, e a soma do que há em cada um
const LEITURA = `SELECT COUNT(*) AS n, COALESCE(SUM(hashtextextended(ROW(h.item_id, h.desde, h.ate, round(h.preco::numeric, 4),
    round(h.preco_de::numeric, 4), COALESCE(h.anunciada, 0), h.selo, round(h.preco_atacado::numeric, 4), h.qtd_atacado,
    COALESCE(h.disponivel, 1), COALESCE(h.obs, 1), h.origem)::text, 0)::numeric), 0)::text AS soma
  FROM historico h WHERE h.fonte_id = ?1 AND h.item_id = ANY(?2::int[]) AND h.ate < ?3 AND h.ano >= ?4`;

const emLista = (c, nada = 'IS NULL') => `CASE WHEN bool_and(${c} ${nada}) THEN NULL ELSE array_agg(${c} ORDER BY desde) END`;
const GUARDAR = `WITH saem AS (
    DELETE FROM precos WHERE fonte_id = ?1 AND item_id = ANY(?2::int[]) AND ate < ?3 RETURNING *
  ), novos AS (
    SELECT item_id, left(ate, 4)::int AS ano, desde::date - make_date(left(ate, 4)::int, 1, 1) AS desde, ate::date - desde::date AS dias, round(preco::numeric * 10000)::bigint AS preco,
      round(preco_de::numeric * 10000)::bigint AS preco_de, COALESCE(anunciada, 0) + 2 - 2 * COALESCE(disponivel, 1) AS marcas,
      ate::date - desde::date + 1 - COALESCE(obs, 1) AS faltas, selo, round(preco_atacado::numeric * 10000)::bigint AS preco_atacado, qtd_atacado, origem
    FROM saem
  ), todos AS (
    SELECT * FROM novos
    UNION ALL
    SELECT a.item_id, a.ano, x.desde, x.dias, x.preco, x.preco_de, COALESCE(x.marcas, 0), COALESCE(x.faltas, 0), x.selo, x.preco_atacado, x.qtd_atacado, x.origem
    FROM precos_antigos a CROSS JOIN LATERAL ${ABERTAS}
    WHERE a.fonte_id = ?1 AND EXISTS (SELECT 1 FROM novos n WHERE n.item_id = a.item_id AND n.ano = a.ano)
  )
  INSERT INTO precos_antigos (fonte_id, item_id, ano, ${LISTAS})
  SELECT ?1::int, item_id, ano, array_agg(desde ORDER BY desde), array_agg(dias ORDER BY desde), array_agg(preco ORDER BY desde), ${emLista('preco_de')},
    ${emLista('marcas', '= 0')}, ${emLista('faltas', '= 0')}, ${emLista('selo')}, ${emLista('preco_atacado')}, ${emLista('qtd_atacado')}, ${emLista('origem')}
  FROM todos GROUP BY item_id, ano
  ON CONFLICT (fonte_id, item_id, ano) DO UPDATE SET ${LISTAS.split(', ').map((c) => `${c} = excluded.${c}`).join(', ')}`;

/** Muda de lugar os períodos destes produtos que terminaram antes do corte. Se algo se lesse diferente depois, desfaz. */
const mudarDeLugar = (db, fonteId, produtos, corte) => db.transacao(async () => {
  const onde = [fonteId, produtos.map((p) => p.id), corte];
  const ano = produtos.reduce((menor, p) => Math.min(menor, p.ano), Infinity); // os anos de antes ninguém toca
  await guardando(db);
  const antes = await db.prepare(LEITURA).get(...onde, ano);
  await db.prepare(GUARDAR).run(...onde);
  const depois = await db.prepare(LEITURA).get(...onde, ano);
  if (antes.n !== depois.n || antes.soma !== depois.soma) {
    throw Object.assign(new Error(`guardar mudaria o que se lê (${antes.n} períodos antes, ${depois.n} depois)`), { code: '22000' });
  }
  return produtos.length;
});

/**
 * Leva para `precos_antigos` os períodos de uma loja que terminaram há mais de RECENTE dias. O produto que não der para
 * guardar fica onde está, e não segura os outros: a lista é partida ao meio até ele ficar sozinho.
 * @returns {Promise<number>} de quantos produtos
 */
export async function guardarAntigos(db, fonteId, dia, { porVez = POR_VEZ } = {}) {
  const corte = somaDias(dia, -RECENTE);
  const ficaram = [];
  const guardar = async (produtos) => {
    if (!produtos.length) return 0;
    try {
      return await mudarDeLugar(db, fonteId, produtos, corte);
    } catch (e) {
      if (!/^22/.test(e.code) || ficaram.length >= RUINS) throw e; // 22 = o que está escrito neles; o resto é o banco
      if (produtos.length === 1) { ficaram.push(`item ${produtos[0].id}: ${e.message}`); return 0; }
      const meio = produtos.length >> 1;
      return await guardar(produtos.slice(0, meio)) + await guardar(produtos.slice(meio));
    }
  };
  const n = await guardar(await db.prepare(`SELECT item_id AS id, MIN(left(ate, 4))::int AS ano FROM precos WHERE fonte_id = ? AND ate < ?
    GROUP BY item_id ORDER BY item_id LIMIT ?`).all(fonteId, corte, porVez));
  if (ficaram.length) throw new Error(`histórico: não deu para guardar ${ficaram.join('; ')}`);
  return n;
}

/** Quanto do banco está ocupado, em bytes. `limite` nulo = o banco não tem um (só o da Neon diz). */
export const espaco = (db) => db.prepare(`SELECT pg_database_size(current_database()) AS usado,
  NULLIF(GREATEST(pg_size_bytes(current_setting('neon.max_cluster_size', true)), 0), 0) AS limite`).get();
