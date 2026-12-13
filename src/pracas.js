// "Praça" = a cidade onde você compra. Cada praça aponta uma loja por mercado.

import { MERCADOS, ORDEM } from './mercados/index.js';
import * as savegnago from './mercados/savegnago.js';
import * as atacadao from './mercados/atacadao.js';
import * as tenda from './mercados/tenda.js';
import { normalizar } from './texto.js';
import { hojeSP, diffDias } from './tempo.js';
import { transacao, lerMeta, gravarMeta } from './banco.js';

export const PRACA_PADRAO = {
  slug: 'sao-carlos', nome: 'São Carlos', uf: 'SP', cep: '13566590',
  fontes: [
    { mercado: 'savegnago', ref: 'savegnagoiosaocarlos29', nome: 'Loja 29', params: null },
    { mercado: 'atacadao', ref: 'atacadaobr735', nome: 'São Carlos', params: { regionId: 'v2.B54B8613461ADC25A3EC7601F088570A' } },
    { mercado: 'tenda', ref: '4', nome: 'Tenda São Carlos', params: null },
  ],
};

const slugDe = (cidade) => normalizar(cidade).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function lerFonte(linha) {
  if (!linha) return null;
  return { ...linha, params: linha.params ? JSON.parse(linha.params) : null };
}

export function fontesAtivas(db, praca) {
  return db.prepare('SELECT * FROM fontes WHERE praca = ? AND ativa = 1').all(praca).map(lerFonte)
    .sort((a, b) => ORDEM.indexOf(a.mercado) - ORDEM.indexOf(b.mercado));
}

export function pracaAtual(db) {
  const slug = lerMeta(db, 'praca_atual') || PRACA_PADRAO.slug;
  return db.prepare('SELECT * FROM pracas WHERE slug = ?').get(slug) ?? db.prepare('SELECT * FROM pracas LIMIT 1').get();
}

function definirFonte(db, praca, mercado, ref, nome, params) {
  transacao(db, () => {
    db.prepare('UPDATE fontes SET ativa = 0 WHERE praca = ? AND mercado = ?').run(praca, mercado);
    db.prepare(`INSERT INTO fontes (praca, mercado, ref, nome, params, ativa) VALUES (?, ?, ?, ?, ?, 1)
      ON CONFLICT(praca, mercado, ref) DO UPDATE SET ativa = 1, nome = excluded.nome, params = COALESCE(excluded.params, params)`)
      .run(praca, mercado, ref, nome, params ? JSON.stringify(params) : null);
  });
}

export function garantirPracaPadrao(db) {
  const p = PRACA_PADRAO;
  if (!db.prepare('SELECT 1 FROM pracas WHERE slug = ?').get(p.slug)) {
    db.prepare('INSERT INTO pracas (slug, nome, uf, cep, criada) VALUES (?, ?, ?, ?, ?)').run(p.slug, p.nome, p.uf, p.cep, hojeSP());
    for (const f of p.fontes) definirFonte(db, p.slug, f.mercado, f.ref, f.nome, f.params);
  }
  if (!lerMeta(db, 'praca_atual')) gravarMeta(db, 'praca_atual', p.slug);
  return pracaAtual(db);
}

/** Baixa a lista de lojas de Savegnago e Tenda (1 vez por semana basta). */
export async function atualizarLojas(db, { forcar = false } = {}) {
  const ultima = lerMeta(db, 'lojas_atualizadas');
  if (!forcar && ultima && diffDias(ultima, hojeSP()) < 7) return false;
  const hoje = hojeSP();
  let gravou = 0;
  for (const [mercado, mod] of [['savegnago', savegnago], ['tenda', tenda]]) {
    let lista = [];
    try { lista = await mod.listarLojas(); } catch { continue; }
    if (!lista.length) continue;
    transacao(db, () => {
      const ins = db.prepare(`INSERT INTO lojas (id, mercado, ref, nome, cidade, cidade_norm, uf, endereco, cep, lat, lng, atualizado)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, cidade = excluded.cidade, cidade_norm = excluded.cidade_norm,
          uf = excluded.uf, endereco = excluded.endereco, cep = excluded.cep, lat = excluded.lat, lng = excluded.lng, atualizado = excluded.atualizado`);
      for (const l of lista) {
        if (!l.cidade) continue;
        ins.run(`${mercado}:${l.ref}`, mercado, l.ref, l.nome, l.cidade, normalizar(l.cidade), l.uf, l.endereco, l.cep, l.lat, l.lng, hoje);
        gravou++;
      }
    });
  }
  if (gravou) {
    gravarMeta(db, 'lojas_atualizadas', hoje);
    // as lojas já escolhidas ganham o nome completo (com o bairro)
    db.prepare(`UPDATE fontes SET nome = (SELECT l.nome FROM lojas l WHERE l.mercado = fontes.mercado AND l.ref = fontes.ref)
      WHERE EXISTS (SELECT 1 FROM lojas l WHERE l.mercado = fontes.mercado AND l.ref = fontes.ref)`).run();
  }
  return gravou > 0;
}

/** Cidades onde há pelo menos uma loja conhecida, com os mercados presentes. */
export function cidades(db) {
  const linhas = db.prepare(`SELECT cidade_norm, MAX(cidade) AS cidade, MAX(uf) AS uf,
      GROUP_CONCAT(DISTINCT mercado) AS mercados, COUNT(*) AS lojas
    FROM lojas GROUP BY cidade_norm ORDER BY cidade_norm`).all();
  return linhas.map((l) => ({ slug: slugDe(l.cidade), nome: l.cidade, uf: l.uf, mercados: l.mercados.split(','), lojas: l.lojas }));
}

export function lojasDaCidade(db, cidade) {
  return db.prepare('SELECT * FROM lojas WHERE cidade_norm = ? ORDER BY mercado, nome').all(normalizar(cidade));
}

/** Troca a loja de um mercado na praça (o histórico de cada loja é guardado à parte). */
export function trocarLoja(db, pracaSlug, mercado, ref) {
  const loja = db.prepare('SELECT * FROM lojas WHERE mercado = ? AND ref = ?').get(mercado, ref);
  if (!loja) throw new Error('Loja desconhecida.');
  definirFonte(db, pracaSlug, mercado, ref, loja.nome, null);
  return fontesAtivas(db, pracaSlug);
}

/** Passa a acompanhar outra cidade: descobre a loja de cada mercado que atende lá. */
export async function escolherCidade(db, cidade) {
  const lojas = lojasDaCidade(db, cidade);
  if (!lojas.length) throw new Error('Não conheço lojas nessa cidade.');
  const slug = slugDe(lojas[0].cidade);
  let praca = db.prepare('SELECT * FROM pracas WHERE slug = ?').get(slug);
  if (!praca) {
    const cep = (lojas.find((l) => l.cep?.length === 8) || {}).cep || null;
    db.prepare('INSERT INTO pracas (slug, nome, uf, cep, criada) VALUES (?, ?, ?, ?, ?)').run(slug, lojas[0].cidade, lojas[0].uf, cep, hojeSP());
    praca = db.prepare('SELECT * FROM pracas WHERE slug = ?').get(slug);

    // Savegnago: a loja que o próprio site escolhe para o CEP; senão, a primeira da cidade
    const sav = lojas.filter((l) => l.mercado === 'savegnago');
    if (sav.length) {
      let ref = null;
      try { ref = cep ? await savegnago.lojaDoCep(cep) : null; } catch { /* segue com a primeira */ }
      const escolhida = sav.find((l) => l.ref === ref) || sav[0];
      definirFonte(db, slug, 'savegnago', escolhida.ref, escolhida.nome, null);
    }
    const ten = lojas.find((l) => l.mercado === 'tenda');
    if (ten) definirFonte(db, slug, 'tenda', ten.ref, ten.nome, null);
    // Atacadão: não publica lista de lojas; pergunta pelo CEP
    if (cep) {
      try {
        const a = await atacadao.lojaDoCep(cep);
        if (a) definirFonte(db, slug, 'atacadao', a.ref, a.nome, { regionId: a.regionId });
      } catch { /* sem Atacadão online nessa cidade */ }
    }
  }
  gravarMeta(db, 'praca_atual', slug);
  return praca;
}

export function descreverFonte(f) {
  const m = MERCADOS[f.mercado];
  return {
    id: f.id, mercado: f.mercado, mercadoNome: m.nome, loja: f.nome, ref: f.ref,
    primeiraColeta: f.primeira_coleta, ultimaColeta: f.ultima_coleta, ultimaCompleta: f.ultima_completa,
    comoAnuncia: m.comoAnuncia,
  };
}
