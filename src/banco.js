// Banco local (SQLite embutido no Node). Um arquivo só, em dados/.
//
//   pracas   -> cidade escolhida (ex.: São Carlos)
//   fontes   -> um mercado dentro de uma praça, apontando para a loja escolhida
//   produtos -> o produto em si (unificado por código de barras entre mercados)
//   itens    -> o produto como aparece no catálogo de um mercado
//   precos   -> períodos em que preço e oferta ficaram iguais (a linha do tempo)
//   vereditos-> a leitura de hoje de cada item (oferta de verdade, preço de sempre...)

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const ESQUEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = OFF;

CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT);

CREATE TABLE IF NOT EXISTS lojas (
  id TEXT PRIMARY KEY,            -- 'savegnago:savegnagoiosaocarlos29'
  mercado TEXT NOT NULL, ref TEXT NOT NULL, nome TEXT, cidade TEXT, cidade_norm TEXT, uf TEXT,
  endereco TEXT, cep TEXT, lat REAL, lng REAL, atualizado TEXT
);
CREATE INDEX IF NOT EXISTS lojas_cidade ON lojas (cidade_norm, mercado);

CREATE TABLE IF NOT EXISTS pracas (
  slug TEXT PRIMARY KEY, nome TEXT NOT NULL, uf TEXT, cep TEXT, criada TEXT, ativa INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS fontes (
  id INTEGER PRIMARY KEY, praca TEXT NOT NULL, mercado TEXT NOT NULL, ref TEXT NOT NULL,
  nome TEXT, params TEXT, ativa INTEGER DEFAULT 1,
  primeira_coleta TEXT, ultima_coleta TEXT, ultima_completa TEXT,
  UNIQUE (praca, mercado, ref)
);

CREATE TABLE IF NOT EXISTS produtos (
  id INTEGER PRIMARY KEY, ean TEXT UNIQUE, nome TEXT, marca TEXT, criado TEXT
);

CREATE TABLE IF NOT EXISTS itens (
  id INTEGER PRIMARY KEY, produto_id INTEGER NOT NULL, mercado TEXT NOT NULL, id_externo TEXT NOT NULL,
  nome TEXT, nome_norm TEXT, marca TEXT, marca_norm TEXT, categoria TEXT, cat_norm TEXT, setor TEXT,
  link TEXT, imagem TEXT, gram_total REAL, gram_un TEXT, familia TEXT,
  visto_primeiro TEXT, visto_ultimo TEXT,
  UNIQUE (mercado, id_externo)
);
CREATE INDEX IF NOT EXISTS itens_produto ON itens (produto_id);
CREATE INDEX IF NOT EXISTS itens_familia ON itens (mercado, familia);

CREATE TABLE IF NOT EXISTS precos (
  fonte_id INTEGER NOT NULL, item_id INTEGER NOT NULL, desde TEXT NOT NULL, ate TEXT NOT NULL,
  preco REAL NOT NULL, preco_de REAL, anunciada INTEGER DEFAULT 0, selo TEXT,
  preco_atacado REAL, qtd_atacado INTEGER, disponivel INTEGER DEFAULT 1, obs INTEGER DEFAULT 1,
  origem TEXT,
  PRIMARY KEY (fonte_id, item_id, desde)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS embalagens (
  item_id INTEGER NOT NULL, dia TEXT NOT NULL, nome TEXT, gram_total REAL, gram_un TEXT,
  PRIMARY KEY (item_id, dia)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS vereditos (
  fonte_id INTEGER NOT NULL, item_id INTEGER NOT NULL,
  dia TEXT NOT NULL,           -- dia da coleta em que foi avaliado
  visto TEXT NOT NULL,         -- último dia em que o produto apareceu na loja
  codigo TEXT NOT NULL, grupo TEXT NOT NULL, preliminar INTEGER DEFAULT 0,
  anunciada INTEGER, em_oferta INTEGER, disponivel INTEGER,
  preco REAL, preco_de REAL, ref REAL, desc_anunciado REAL, desc_real REAL,
  dias_hist INTEGER, dias_preco INTEGER, dias_oferta INTEGER, menor_em INTEGER,
  inicio_preco TEXT,
  reduflacao TEXT,             -- JSON com a mudança de embalagem, quando houver
  unit REAL, unit_un TEXT, selo TEXT, preco_atacado REAL, qtd_atacado INTEGER, resumo TEXT,
  ordem REAL DEFAULT 0,        -- nota usada na ordenação "melhores primeiro"
  -- o mesmo produto nos outros mercados da praça (src/cidade.js): 1 = menor preço, -1 = há mais barato
  cidade INTEGER, outro_preco REAL, outro_mercado TEXT, outro_fonte INTEGER, outro_item INTEGER,
  PRIMARY KEY (fonte_id, item_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS vereditos_oferta ON vereditos (fonte_id, em_oferta, grupo);
-- "o mesmo produto nos outros mercados" parte do item: sem este índice cada cartão varria todos os vereditos
CREATE INDEX IF NOT EXISTS vereditos_item ON vereditos (item_id);

CREATE TABLE IF NOT EXISTS coletas (
  id INTEGER PRIMARY KEY, fonte_id INTEGER NOT NULL, dia TEXT, inicio TEXT, fim TEXT, status TEXT,
  completa INTEGER, paginas INTEGER DEFAULT 0, produtos INTEGER DEFAULT 0, erros INTEGER DEFAULT 0, detalhe TEXT
);

CREATE TABLE IF NOT EXISTS buscas_ia (
  consulta TEXT PRIMARY KEY, resposta TEXT NOT NULL, modelo TEXT, criada TEXT
);
`;

// Colunas que entraram depois da primeira versão: um banco antigo ganha as que faltam.
const COLUNAS_NOVAS = {
  vereditos: { cidade: 'INTEGER', outro_preco: 'REAL', outro_mercado: 'TEXT', outro_fonte: 'INTEGER', outro_item: 'INTEGER' },
};

function atualizarEsquema(db) {
  for (const [tabela, colunas] of Object.entries(COLUNAS_NOVAS)) {
    const tem = new Set(db.prepare(`PRAGMA table_info(${tabela})`).all().map((c) => c.name));
    for (const [nome, tipo] of Object.entries(colunas)) {
      if (!tem.has(nome)) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${nome} ${tipo}`);
    }
  }
}

export function abrirBanco(arquivo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const db = new DatabaseSync(arquivo);
  db.exec('PRAGMA busy_timeout = 8000'); // servidor e coleta pela linha de comando podem escrever juntos
  db.exec(ESQUEMA);
  atualizarEsquema(db);
  try { db.exec('PRAGMA optimize'); } catch { /* banco ocupado: fica para a próxima abertura */ } // estatísticas do planejador de consultas
  return db;
}

// Transação simples: tudo ou nada.
export function transacao(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* já desfeita */ }
    throw e;
  }
}

export const lerMeta = (db, chave) =>
  db.prepare('SELECT valor FROM meta WHERE chave = ?').get(chave)?.valor ?? null;
export const gravarMeta = (db, chave, valor) =>
  db.prepare('INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor')
    .run(chave, String(valor));
