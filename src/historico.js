// O histórico de preços é para sempre. Quem cuida disso:
//
//   historico       a tabela de onde se lê o passado: os períodos de `precos` e os guardados, com as mesmas colunas
//   precos_antigos  onde o período vai morar quando envelhece: em vez de uma linha para cada um, uma linha por produto,
//                   loja e ano, com os períodos em listas. Ocupa um sexto, e assim dez anos cabem no banco
//   nomes           como cada produto já se chamou: o preço de 2026 só diz alguma coisa se der para saber de quê
//   nao_apagar      o próprio banco recusa DELETE e TRUNCATE nas tabelas que contam a história
//
// Mudar de lugar não muda nada: a troca só vale se o que se lia antes e o que se lê depois forem iguais.

import { numDia, somaDias } from './tempo.js';

/** Dias que um período fica em `precos` depois de terminar. As telas e a coleta olham no máximo 60. */
export const RECENTE = 120;
const POR_VEZ = 4000;   // produtos guardados de cada vez, por loja: o que se acumular sai aos poucos
const CABE = 200_000;   // preço maior que isto (em reais) não cabe no formato compacto e fica onde está

/** O que conta a história: o que custou, onde, de que produto, com que nome, tamanho e peso. */
const PARA_SEMPRE = ['precos', 'precos_antigos', 'itens', 'fontes', 'nomes', 'embalagens', 'pesos'];

const LISTAS = 'desde, dias, preco, preco_de, marcas, faltas, selo, preco_atacado, qtd_atacado, origem';
const ABERTAS = `unnest(${LISTAS.split(', ').map((c) => `a.${c}`).join(', ')}) AS x (${LISTAS})`;

export const ESQUEMA_HISTORICO = `
CREATE TABLE IF NOT EXISTS precos_antigos (
  fonte_id INTEGER NOT NULL, item_id INTEGER NOT NULL,
  ano SMALLINT NOT NULL,        -- em que os períodos desta linha terminaram
  -- um elemento por período, do mais antigo ao mais novo, em todas as listas
  desde SMALLINT[] NOT NULL,    -- o dia em que começou, contado de 1º de janeiro do ano (negativo = começou antes dele)
  dias SMALLINT[] NOT NULL,     -- o período vai de desde a desde + dias
  preco INTEGER[] NOT NULL,     -- em décimos de milésimo de real: o que se vende por peso tem fração de centavo
  -- nas outras listas, a que não teria nada para dizer é nula
  preco_de INTEGER[],
  marcas SMALLINT[],            -- 1 = anunciada como oferta, 2 = em falta
  faltas SMALLINT[],            -- dias do período em que o produto não foi visto
  selo TEXT[], preco_atacado INTEGER[], qtd_atacado INTEGER[], origem TEXT[],
  PRIMARY KEY (fonte_id, item_id, ano)
);

-- como cada produto já se chamou, e até quando (o nome de hoje está em itens)
CREATE TABLE IF NOT EXISTS nomes (item_id INTEGER NOT NULL, nome TEXT NOT NULL, ate TEXT NOT NULL, PRIMARY KEY (item_id, nome));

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
