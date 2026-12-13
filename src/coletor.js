// Coleta: lê o catálogo de cada loja, grava o que mudou e recalcula os vereditos.
//
// O histórico é guardado como PERÍODOS: enquanto preço, preço "de" e marca de oferta não mudam,
// o mesmo período só tem a data final esticada. Mudou qualquer um, abre-se um período novo.

import { MERCADOS } from './mercados/index.js';
import { transacao } from './banco.js';
import { normalizar, setorDe } from './texto.js';
import { extrairGramatura, precoUnitario, chaveFamilia } from './gramatura.js';
import { avaliar, mudancaDeEmbalagem, substituicoes } from './veredito.js';
import { cruzarMercados } from './cidade.js';
import { hojeSP, diaNum, somaDias } from './tempo.js';

const LACUNA_MAX = 10; // dias sem ver o produto em que o período ainda é emendado
const HISTORICO = 400; // dias de histórico lidos para avaliar

const normCat = (c) => String(c || '').split('>').map((x) => normalizar(x)).filter(Boolean).join(' > ');

function arrumarMarca(m) {
  if (!m) return null;
  const s = String(m).trim();
  if (s !== s.toUpperCase() || s.length <= 3) return s;
  return s.toLowerCase().replace(/(^|[\s\-/.&'])([a-zà-ú])/g, (_, a, b) => a + b.toUpperCase());
}

const perto = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.005);

// Nota para a ordem "melhores primeiro": ofertas de verdade no topo, as só no cartaz por último.
function nota(v, disponivel) {
  const base = { real: 3000, parcial: 2000, conferindo: 1000, falsa: 0, nenhum: -1000 }[v.grupo];
  const desc = v.grupo === 'real' || v.grupo === 'parcial' ? v.descReal ?? 0 : v.descAnunciado ?? 0;
  return base + Math.min(desc, 0.95) * 1000 + (v.menorEm ? 40 : 0) - (v.preliminar ? 150 : 0) - (disponivel ? 0 : 5000);
}

export function criarColetor(db, { aoMudar, aoTerminar } = {}) {
  const q = {
    item: db.prepare('SELECT id, produto_id, categoria FROM itens WHERE mercado = ? AND id_externo = ?'),
    produtoPorEan: db.prepare('SELECT id FROM produtos WHERE ean = ?'),
    novoProduto: db.prepare('INSERT INTO produtos (ean, nome, marca, criado) VALUES (?, ?, ?, ?)'),
    eanDoProduto: db.prepare('SELECT ean FROM produtos WHERE id = ?'),
    novoItem: db.prepare(`INSERT INTO itens (produto_id, mercado, id_externo, nome, nome_norm, marca, marca_norm, categoria, cat_norm,
        setor, link, imagem, gram_total, gram_un, familia, visto_primeiro, visto_ultimo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    atualizaItem: db.prepare(`UPDATE itens SET produto_id = ?, nome = ?, nome_norm = ?, marca = ?, marca_norm = ?, categoria = ?, cat_norm = ?,
        setor = ?, link = ?, imagem = ?, gram_total = ?, gram_un = ?, familia = ?, visto_ultimo = ? WHERE id = ?`),
    ultimaEmbalagem: db.prepare('SELECT gram_total, gram_un FROM embalagens WHERE item_id = ? ORDER BY dia DESC LIMIT 1'),
    novaEmbalagem: db.prepare('INSERT OR REPLACE INTO embalagens (item_id, dia, nome, gram_total, gram_un) VALUES (?, ?, ?, ?, ?)'),
    ultimoPeriodo: db.prepare('SELECT * FROM precos WHERE fonte_id = ? AND item_id = ? ORDER BY desde DESC LIMIT 1'),
    estica: db.prepare(`UPDATE precos SET ate = ?, obs = obs + ?, selo = ?, preco_atacado = ?, qtd_atacado = ?
      WHERE fonte_id = ? AND item_id = ? AND desde = ?`),
    encolhe: db.prepare('UPDATE precos SET ate = ? WHERE fonte_id = ? AND item_id = ? AND desde = ?'),
    regrava: db.prepare(`UPDATE precos SET preco = ?, preco_de = ?, anunciada = ?, selo = ?, preco_atacado = ?, qtd_atacado = ?, disponivel = ?
      WHERE fonte_id = ? AND item_id = ? AND desde = ?`),
    novoPeriodo: db.prepare(`INSERT INTO precos (fonte_id, item_id, desde, ate, preco, preco_de, anunciada, selo, preco_atacado, qtd_atacado, disponivel, obs, origem)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`),
    periodos: db.prepare(`SELECT desde, ate, preco, preco_de AS precoDe, anunciada, disponivel, selo, preco_atacado, qtd_atacado
      FROM precos WHERE fonte_id = ? AND item_id = ? AND ate >= ? ORDER BY desde`),
    gram: db.prepare('SELECT gram_total, gram_un FROM itens WHERE id = ?'),
    gravaVeredito: db.prepare(`INSERT INTO vereditos (fonte_id, item_id, dia, visto, codigo, grupo, preliminar, anunciada, em_oferta, disponivel,
        preco, preco_de, ref, desc_anunciado, desc_real, dias_hist, dias_preco, dias_oferta, menor_em, inicio_preco,
        unit, unit_un, selo, preco_atacado, qtd_atacado, resumo, ordem)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(fonte_id, item_id) DO UPDATE SET dia = excluded.dia, visto = excluded.visto, codigo = excluded.codigo, grupo = excluded.grupo,
        preliminar = excluded.preliminar, anunciada = excluded.anunciada, em_oferta = excluded.em_oferta, disponivel = excluded.disponivel,
        preco = excluded.preco, preco_de = excluded.preco_de, ref = excluded.ref, desc_anunciado = excluded.desc_anunciado,
        desc_real = excluded.desc_real, dias_hist = excluded.dias_hist, dias_preco = excluded.dias_preco, dias_oferta = excluded.dias_oferta,
        menor_em = excluded.menor_em, inicio_preco = excluded.inicio_preco, unit = excluded.unit, unit_un = excluded.unit_un,
        selo = excluded.selo, preco_atacado = excluded.preco_atacado, qtd_atacado = excluded.qtd_atacado, resumo = excluded.resumo,
        ordem = excluded.ordem`),
  };

  const andamento = new Map(); // fonteId -> progresso da coleta em curso (ou da última)
  const emCurso = new Set();

  // ---------- gravação ----------

  function salvarItem(mercado, r, dia) {
    const g = extrairGramatura(r.nome);
    const gramTotal = g.confianca === 'baixa' ? null : g.total;
    const gramUn = g.confianca === 'baixa' ? null : g.un;
    const marca = arrumarMarca(r.marca);
    const existente = q.item.get(mercado, r.idExterno);
    const categoria = r.categoria || existente?.categoria || '';
    const cat = normCat(categoria);

    let produtoId = existente?.produto_id ?? null;
    if (r.ean) {
      const p = q.produtoPorEan.get(r.ean);
      if (p) produtoId = p.id;
      else if (!existente || q.eanDoProduto.get(existente.produto_id)?.ean !== r.ean) {
        produtoId = Number(q.novoProduto.run(r.ean, r.nome, marca, dia).lastInsertRowid);
      }
    } else if (!existente) {
      produtoId = Number(q.novoProduto.run(null, r.nome, marca, dia).lastInsertRowid);
    }

    const campos = [r.nome, normalizar(r.nome), marca, normalizar(marca), categoria, cat, setorDe(cat),
      r.link ?? null, r.imagem ?? null, gramTotal, gramUn, chaveFamilia(r.nome, r.marca || '')];
    let id;
    if (existente) {
      id = existente.id;
      q.atualizaItem.run(produtoId, ...campos, dia, id);
    } else {
      id = Number(q.novoItem.run(produtoId, mercado, r.idExterno, ...campos, dia, dia).lastInsertRowid);
    }

    if (gramTotal != null) {
      const e = q.ultimaEmbalagem.get(id);
      if (!e || e.gram_un !== gramUn || Math.abs(e.gram_total - gramTotal) > gramTotal * 0.005) {
        q.novaEmbalagem.run(id, dia, r.nome, gramTotal, gramUn);
      }
    }
    return id;
  }

  function salvarPreco(fonteId, itemId, r, dia, origem = null) {
    const anunciada = r.anunciada ? 1 : 0;
    const disp = r.disponivel === false ? 0 : 1;
    const de = r.precoDe ?? null;
    const u = q.ultimoPeriodo.get(fonteId, itemId);
    const extras = [r.selo ?? null, r.precoAtacado ?? null, r.qtdAtacado ?? null];
    if (u && u.desde <= dia) {
      const igual = perto(u.preco, r.preco) && perto(u.preco_de, de) && u.anunciada === anunciada && u.disponivel === disp;
      const lacuna = diaNum(dia) - diaNum(u.ate);
      if (igual && lacuna <= LACUNA_MAX) {
        if (u.ate <= dia) q.estica.run(dia, u.ate < dia ? 1 : 0, ...extras, fonteId, itemId, u.desde);
        return;
      }
      if (u.desde === dia) { // segunda leitura no mesmo dia com valor diferente: vale a mais nova
        q.regrava.run(r.preco, de, anunciada, ...extras, disp, fonteId, itemId, dia);
        return;
      }
      if (u.ate >= dia) q.encolhe.run(somaDias(dia, -1), fonteId, itemId, u.desde);
    } else if (u) {
      return; // já existe período mais novo que este dia (só acontece ao importar histórico)
    }
    q.novoPeriodo.run(fonteId, itemId, dia, dia, r.preco, de, anunciada, ...extras, disp, origem);
  }

  function gravarVeredito(fonte, itemId, periodos, dia, gram) {
    const v = avaliar(periodos, dia);
    if (!v) return null;
    const ult = periodos[periodos.length - 1];
    const disponivel = ult.disponivel !== 0;
    const g = gram ?? q.gram.get(itemId);
    const unit = g?.gram_total ? precoUnitario(v.preco, { total: g.gram_total, un: g.gram_un, confianca: 'alta' }) : null;
    q.gravaVeredito.run(
      fonte.id, itemId, dia, v.visto, v.codigo, v.grupo, v.preliminar ? 1 : 0, v.anunciada ? 1 : 0,
      v.emOferta && disponivel ? 1 : 0, disponivel ? 1 : 0,
      v.preco, v.precoDe, v.ref, v.descAnunciado, v.descReal, v.diasHist, v.diasNoPreco, v.diasEmOferta, v.menorEm, v.inicioPreco,
      unit?.valor ?? null, unit?.un ?? null, ult.selo ?? null, ult.preco_atacado ?? null, ult.qtd_atacado ?? null,
      v.resumo, nota(v, disponivel),
    );
    return v;
  }

  /** Grava um lote de produtos lidos de uma loja. Devolve quantos entraram. */
  function gravarLote(fonte, regs, dia) {
    const desde = somaDias(dia, -HISTORICO);
    const itens = [];
    transacao(db, () => {
      for (const r of regs) {
        if (!r?.idExterno || !(r.preco > 0) || !r.nome) continue;
        const id = salvarItem(fonte.mercado, r, dia);
        salvarPreco(fonte.id, id, r, dia);
        gravarVeredito(fonte, id, q.periodos.all(fonte.id, id, desde), dia);
        itens.push(id);
      }
    });
    // o preço destes produtos mudou: quem é o mais barato da cidade pode ter mudado também
    if (fonte.praca) cruzarMercados(db, fonte.praca, { itens });
    return regs.length;
  }

  // ---------- avaliação da loja inteira (fim da coleta) ----------

  function avaliarFonte(fonte, dia) {
    const validade = MERCADOS[fonte.mercado].validade;
    const limite = somaDias(dia, -validade);
    const grams = new Map(db.prepare('SELECT id, gram_total, gram_un FROM itens WHERE mercado = ?').all(fonte.mercado).map((r) => [r.id, r]));
    const linhas = db.prepare(`SELECT item_id, desde, ate, preco, preco_de AS precoDe, anunciada, disponivel, selo, preco_atacado, qtd_atacado
      FROM precos WHERE fonte_id = ? AND ate >= ? ORDER BY item_id, desde`).all(fonte.id, somaDias(dia, -HISTORICO));
    const ultimoPreco = new Map();
    let avaliados = 0;

    transacao(db, () => {
      db.prepare('DELETE FROM vereditos WHERE fonte_id = ?').run(fonte.id);
      let i = 0;
      while (i < linhas.length) {
        let j = i;
        while (j < linhas.length && linhas[j].item_id === linhas[i].item_id) j++;
        const periodos = linhas.slice(i, j);
        const ult = periodos[periodos.length - 1];
        ultimoPreco.set(ult.item_id, ult.preco);
        if (ult.ate >= limite) { gravarVeredito(fonte, ult.item_id, periodos, dia, grams.get(ult.item_id)); avaliados++; }
        i = j;
      }

      // reduflação (a): o mesmo produto mudou de tamanho
      const marca = db.prepare('UPDATE vereditos SET reduflacao = ? WHERE fonte_id = ? AND item_id = ?');
      const emb = db.prepare(`SELECT e.item_id, e.dia, e.gram_total AS total, e.gram_un AS un, e.nome
        FROM embalagens e JOIN itens i ON i.id = e.item_id
        WHERE i.mercado = ? AND e.item_id IN (SELECT item_id FROM embalagens GROUP BY item_id HAVING COUNT(*) > 1)
        ORDER BY e.item_id, e.dia`).all(fonte.mercado);
      for (let a = 0; a < emb.length;) {
        let b = a;
        while (b < emb.length && emb[b].item_id === emb[a].item_id) b++;
        const m = mudancaDeEmbalagem(emb.slice(a, b), dia);
        if (m && m.variacao < 0) marca.run(JSON.stringify({ tipo: 'mesmo', ...m, nomeAntes: emb[b - 2].nome }), fonte.id, emb[a].item_id);
        a = b;
      }

      // reduflação (b): embalagem menor entrou no lugar da maior
      const inicio = fonte.primeira_completa_dia || fonte.ultima_completa || fonte.primeira_coleta;
      if (inicio) {
        const fam = db.prepare(`SELECT id, nome, familia, gram_total AS total, gram_un AS un, visto_primeiro AS primeiro, visto_ultimo AS ultimo
          FROM itens WHERE mercado = ? AND gram_total IS NOT NULL AND familia IN (
            SELECT familia FROM itens WHERE mercado = ? AND gram_total IS NOT NULL GROUP BY familia HAVING COUNT(*) > 1)
          ORDER BY familia`).all(fonte.mercado, fonte.mercado);
        for (let a = 0; a < fam.length;) {
          let b = a;
          while (b < fam.length && fam[b].familia === fam[a].familia) b++;
          const irmaos = fam.slice(a, b).map((x) => ({ ...x, preco: ultimoPreco.get(x.id) })).filter((x) => x.preco > 0);
          if (irmaos.length > 1) {
            for (const s of substituicoes(irmaos, dia, inicio)) {
              const velho = irmaos.find((x) => x.id === s.substituiu);
              marca.run(JSON.stringify({ tipo: 'substituto', ...s, nomeAntes: velho?.nome }), fonte.id, s.itemId);
            }
          }
          a = b;
        }
      }
    });
    // os vereditos desta loja foram refeitos do zero: refaz a comparação com os outros mercados
    if (fonte.praca) cruzarMercados(db, fonte.praca);
    return avaliados;
  }

  // ---------- coleta ----------

  // Tenda: produtos que estavam em promoção (ou acabaram de sair) e não foram vistos hoje.
  function pendentesDoTenda(fonte, dia) {
    const linhas = db.prepare(`SELECT i.link FROM precos p JOIN itens i ON i.id = p.item_id
      WHERE p.fonte_id = ?1
        AND p.desde = (SELECT MAX(desde) FROM precos WHERE fonte_id = ?1 AND item_id = p.item_id)
        AND p.ate < ?2 AND p.ate >= ?3
        AND (p.anunciada = 1 OR (p.desde >= ?4 AND EXISTS (
              SELECT 1 FROM precos x WHERE x.fonte_id = ?1 AND x.item_id = p.item_id AND x.anunciada = 1 AND x.ate >= ?5)))
      ORDER BY p.anunciada DESC, p.ate DESC LIMIT 150`).all(fonte.id, dia, somaDias(dia, -12), somaDias(dia, -5), somaDias(dia, -8));
    return linhas.map((l) => ({ token: String(l.link || '').split('/').filter(Boolean).pop() })).filter((x) => x.token);
  }

  async function coletarFonte(fonte) {
    if (emCurso.has(fonte.id)) return andamento.get(fonte.id);
    emCurso.add(fonte.id);
    const mod = MERCADOS[fonte.mercado].modulo;
    const dia = hojeSP();
    const completa = true; // os três mercados são lidos por inteiro todo dia
    const antes = db.prepare('SELECT COUNT(*) AS n FROM vereditos WHERE fonte_id = ?').get(fonte.id).n;
    const idColeta = Number(db.prepare('INSERT INTO coletas (fonte_id, dia, inicio, status, completa) VALUES (?, ?, ?, ?, ?)')
      .run(fonte.id, dia, new Date().toISOString(), 'coletando', completa ? 1 : 0).lastInsertRowid);
    const vistos = new Set();
    const p = { fonte: fonte.id, mercado: fonte.mercado, status: 'coletando', dia, feito: 0, total: 1, etapa: 'Começando', produtos: 0, erros: 0, inicio: Date.now(), completa };
    andamento.set(fonte.id, p);
    aoMudar?.(p);

    try {
      const res = await mod.coletar(fonte, {
        acompanhar: () => pendentesDoTenda(fonte, dia),
        aoLote: (regs) => {
          gravarLote(fonte, regs, dia);
          for (const r of regs) vistos.add(r.idExterno);
          p.produtos = vistos.size;
        },
        aoProgresso: (i) => {
          p.feito = i.feito; p.total = i.total; p.etapa = i.etapa;
          if (i.erro) { p.erros++; p.ultimoErro = i.erro; }
          aoMudar?.(p);
        },
      });

      // só vale como "coleta do dia" se veio uma parte razoável do catálogo
      const valeu = p.produtos > 0 && (antes === 0 || p.produtos >= antes * 0.6);
      const completou = Boolean(res.completa) && valeu;
      if (valeu) {
        db.prepare(`UPDATE fontes SET primeira_coleta = COALESCE(primeira_coleta, ?1), ultima_coleta = ?1,
          ultima_completa = CASE WHEN ?2 = 1 THEN ?1 ELSE ultima_completa END WHERE id = ?3`).run(dia, completou ? 1 : 0, fonte.id);
        if (completou && !fonte.ultima_completa) {
          db.prepare("INSERT OR IGNORE INTO meta (chave, valor) VALUES (?, ?)").run(`primeira_completa:${fonte.id}`, dia);
        }
      }
      const diaAvaliado = valeu ? dia : fonte.ultima_coleta || dia;
      const primeira = db.prepare('SELECT valor FROM meta WHERE chave = ?').get(`primeira_completa:${fonte.id}`)?.valor;
      p.etapa = 'Conferindo os preços';
      aoMudar?.(p);
      p.avaliados = avaliarFonte({ ...fonte, primeira_completa_dia: primeira }, diaAvaliado);
      p.status = valeu ? (completou ? 'ok' : 'parcial') : 'falhou';
      p.fim = Date.now();
      db.prepare('UPDATE coletas SET fim = ?, status = ?, paginas = ?, produtos = ?, erros = ?, detalhe = ? WHERE id = ?')
        .run(new Date().toISOString(), p.status, p.feito, p.produtos, p.erros, p.ultimoErro ?? null, idColeta);
    } catch (e) {
      p.status = 'falhou';
      p.ultimoErro = e.message;
      p.fim = Date.now();
      db.prepare('UPDATE coletas SET fim = ?, status = ?, paginas = ?, produtos = ?, erros = ?, detalhe = ? WHERE id = ?')
        .run(new Date().toISOString(), 'falhou', p.feito, p.produtos, p.erros + 1, e.message, idColeta);
    } finally {
      emCurso.delete(fonte.id);
      aoMudar?.(p);
      aoTerminar?.(fonte, p);
    }
    return p;
  }

  /** Coleta as lojas dadas, cada mercado no seu ritmo (um pedido por vez por site). */
  async function coletarFontes(fontes) {
    return Promise.all(fontes.map((f) => coletarFonte(f)));
  }

  return {
    coletarFonte, coletarFontes, gravarLote, avaliarFonte, salvarItem, salvarPreco,
    andamento, ocupado: () => emCurso.size > 0, coletando: (id) => emCurso.has(id),
  };
}
