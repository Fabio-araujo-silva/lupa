// Gravação: o que chega dos sites vira itens, períodos de preço e vereditos.
//
// O histórico é guardado como PERÍODOS: enquanto o que a loja diz do preço não muda (o preço, o "de", a marca de
// oferta, a etiqueta, o de atacado), o mesmo período só tem a data final esticada. Mudou qualquer um, abre-se outro.
//
// Quem decide o que ler e quando é src/coleta.js (a coleta do dia em pedaços); aqui só se grava.

import { MERCADOS, doTipo, tipoDe } from './mercados/index.js';
import { transacao } from './banco.js';
import { normalizar, normalizarCategoria, setorDe } from './texto.js';
import { leitorDe, tamanhoPorPeso } from './gramatura.js';
import { avaliar, mudancaDeEmbalagem, substituicoes, TROCA } from './veredito.js';
import { paraJulgar } from './falta.js';
import { guardando, lerPeriodos } from './historico.js';
import { cruzarMercados } from './cidade.js';
import { limparCodigo } from './codigo.js';
import { avisar } from './catalogo.js';
import { diaNum, somaDias } from './tempo.js';

const LACUNA_MAX = 10; // dias sem ver o produto em que o período ainda é emendado
export const HISTORICO = 400; // dias de histórico lidos para avaliar
const SEM_CODIGO = 60; // dias até reabrir a página que não trazia o código de barras
const DE_NOVO = 3; // e a que falhou
const MESMO = 0.00005; // preços iguais até a quarta casa: o que se vende por peso tem fração de centavo
const MESMO_PESO = 0.0005; // em quilos
const SEM_PESO = '2026-12-24'; // até este dia o preço do quilo era guardado como se fosse o da unidade

function arrumarMarca(m) {
  if (!m) return null;
  const s = String(m).trim();
  if (s !== s.toUpperCase() || s.length <= 3) return s;
  return s.toLowerCase().replace(/(^|[\s\-/.&'])([a-zà-ú])/g, (_, a, b) => a + b.toUpperCase());
}

const perto = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < MESMO);
const mesmoPeso = (a, b) => Math.abs(a - b) < MESMO_PESO;

/** O que a loja disse de um produto, do jeito que se guarda. Nulo é o que ela não disse desta vez. */
function lerRegistro(tipo, r) {
  const leitor = leitorDe(tipo), marca = arrumarMarca(r.marca), cat = normalizarCategoria(r.categoria);
  const doNome = leitor.tamanho(r.nome || '');
  const g = r.peso ? tamanhoPorPeso(r.peso, doNome) : doNome;
  const legivel = g.confianca !== 'baixa';
  return {
    externo: String(r.idExterno), nome: r.nome || null, nome_norm: normalizar(r.nome), marca, marca_norm: normalizar(marca),
    categoria: r.categoria || null, cat_norm: cat, setor: setorDe(cat, tipo), link: r.link ?? null, imagem: r.imagem ?? null,
    total: legivel ? g.total : null, un: legivel ? g.un : null, familia: leitor.familia(r.nome || '', marca || ''),
    ean: limparCodigo(r.ean), kg: r.peso || null, preco: r.preco, preco_de: r.precoDe ?? null, anunciada: r.anunciada ? 1 : 0,
    selo: r.selo ?? null, atacado: r.precoAtacado ?? null, qtd: r.qtdAtacado ?? null, disponivel: r.disponivel === false ? 0 : 1,
  };
}
const TIPOS_REGISTRO = {
  externo: 'text', nome: 'text', nome_norm: 'text', marca: 'text', marca_norm: 'text', categoria: 'text', cat_norm: 'text', setor: 'text',
  link: 'text', imagem: 'text', total: 'float8', un: 'text', familia: 'text', ean: 'text', kg: 'float8', preco: 'float8', preco_de: 'float8',
  anunciada: 'int', selo: 'text', atacado: 'float8', qtd: 'int', disponivel: 'int',
};

// Nota para a ordem "melhores primeiro": ofertas de verdade no topo, as só no cartaz por último.
function nota(v, disponivel) {
  const base = { real: 3000, parcial: 2000, conferindo: 1000, falsa: 0, nenhum: -1000 }[v.grupo];
  const desc = v.grupo === 'real' || v.grupo === 'parcial' ? v.descReal ?? 0 : v.descAnunciado ?? 0;
  return base + Math.min(desc, 0.95) * 1000 + (v.menorEm ? 40 : 0) - (v.preliminar ? 150 : 0) - (disponivel ? 0 : 5000);
}

/** Os preços de um item (?2) em todas as lojas do mercado dele (?1), pelo índice. */
const DO_ITEM = 'fonte_id = ANY(ARRAY(SELECT id FROM fontes WHERE mercado = ?1)) AND item_id = ?2';

export function criarColetor(db) {
  const q = {
    item: db.prepare(`SELECT i.id, i.produto_id, i.nome, i.categoria, i.marca, i.visto_ultimo, p.ean
      FROM itens i LEFT JOIN produtos p ON p.id = i.produto_id WHERE i.mercado = ? AND i.id_externo = ?`),
    cadastro: db.prepare('SELECT id_externo AS idExterno, nome, link, imagem FROM itens WHERE mercado = ? AND id_externo = ANY(?::text[])'),
    produtoPorEan: db.prepare('SELECT id FROM produtos WHERE ean = ?'),
    // duas lojas podem trazer o mesmo código de barras ao mesmo tempo: quem chega depois fica com o mesmo produto
    novoProdutoEan: db.prepare(`INSERT INTO produtos (ean, nome, marca, criado) VALUES (?, ?, ?, ?)
      ON CONFLICT (ean) DO UPDATE SET ean = excluded.ean RETURNING id`),
    novoProduto: db.prepare('INSERT INTO produtos (ean, nome, marca, criado) VALUES (NULL, ?, ?, ?) RETURNING id'),
    novoItem: db.prepare(`INSERT INTO itens (produto_id, mercado, id_externo, nome, nome_norm, marca, marca_norm, categoria, cat_norm,
        setor, link, imagem, gram_total, gram_un, familia, visto_primeiro, visto_ultimo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`),
    atualizaItem: db.prepare(`UPDATE itens SET produto_id = ?, nome = ?, nome_norm = ?, marca = ?, marca_norm = ?, categoria = ?, cat_norm = ?,
        setor = ?, link = ?, imagem = ?, gram_total = ?, gram_un = ?, familia = ?, visto_ultimo = ? WHERE id = ?`),
    // o que o item era, e até quando: daqui a anos, é isto que diz de que produto era aquele preço. Cem vezes bastam:
    // a loja que alternasse entre dois nomes todo dia encheria o banco
    comoEra: db.prepare(`INSERT INTO nomes (item_id, ate, nome, ean) SELECT ?1::int, ?2::text, ?3::text, ?4::text
      WHERE (SELECT COUNT(*) FROM nomes WHERE item_id = ?1) < 100 ON CONFLICT DO NOTHING`),
    ultimaEmbalagem: db.prepare('SELECT gram_total, gram_un FROM embalagens WHERE item_id = ? ORDER BY dia DESC LIMIT 1'),
    novaEmbalagem: db.prepare(`INSERT INTO embalagens (item_id, dia, nome, gram_total, gram_un) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (item_id, dia) DO UPDATE SET nome = excluded.nome, gram_total = excluded.gram_total, gram_un = excluded.gram_un`),
    ultimoPeriodo: db.prepare(`SELECT desde, ate, preco, preco_de, anunciada, disponivel, selo, preco_atacado, qtd_atacado
      FROM precos WHERE fonte_id = ? AND item_id = ? ORDER BY desde DESC LIMIT 1`),
    estica: db.prepare('UPDATE precos SET ate = ?, obs = obs + 1 WHERE fonte_id = ? AND item_id = ? AND desde = ?'),
    ateVespera: db.prepare('UPDATE precos SET ate = ? WHERE fonte_id = ? AND item_id = ? AND desde = ?'),
    // hoje já tinha sido contado neste período, e não é mais dele
    encolhe: db.prepare('UPDATE precos SET ate = ?, obs = GREATEST(obs - 1, 1) WHERE fonte_id = ? AND item_id = ? AND desde = ?'),
    regrava: db.prepare(`UPDATE precos SET preco = ?, preco_de = ?, anunciada = ?, selo = ?, preco_atacado = ?, qtd_atacado = ?, disponivel = ?
      WHERE fonte_id = ? AND item_id = ? AND desde = ?`),
    novoPeriodo: db.prepare(`INSERT INTO precos (fonte_id, item_id, desde, ate, preco, preco_de, anunciada, selo, preco_atacado, qtd_atacado, disponivel, obs, origem)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`),
    peso: db.prepare('SELECT desde, kg FROM pesos WHERE item_id = ? ORDER BY desde DESC LIMIT 1'),
    guardaPeso: db.prepare(`INSERT INTO pesos (item_id, desde, kg) VALUES (?, ?, ?)
      ON CONFLICT (item_id, desde) DO UPDATE SET kg = excluded.kg`),
    ultimoPreco: db.prepare(`SELECT preco FROM historico WHERE ${DO_ITEM} ORDER BY COALESCE(disponivel, 1) DESC, desde DESC LIMIT 1`),
    // O último período fica com o preço exato de hoje, se a diferença é só a fração de centavo que a loja corta. Os
    // outros guardam quatro casas: cortar a cada troca de peso iria comendo o preço
    precosPeloPeso: db.prepare(`UPDATE precos p SET ${[['preco', '?4'], ['preco_de', '?5']].map(([c, hoje]) => `${c} = CASE
        WHEN abs(p.${c} * ?3::float8 - ${hoje}::float8) < 0.01 * GREATEST(?3::float8, 1) + 1e-6
          AND p.desde = (SELECT MAX(desde) FROM precos WHERE fonte_id = p.fonte_id AND item_id = p.item_id) THEN ${hoje}::float8
        ELSE round((p.${c} * ?3::float8)::numeric, 4)::float8 END`).join(', ')} WHERE ${DO_ITEM}`),
    antigosPeloPeso: db.prepare(`UPDATE precos_antigos SET ${['preco', 'preco_de'].map((c) => `${c} = (
      SELECT array_agg(round(x.p * ?3::float8)::bigint ORDER BY x.n) FROM unnest(${c}) WITH ORDINALITY AS x (p, n))`).join(', ')} WHERE ${DO_ITEM}`),
    embalagensPeloPeso: db.prepare("UPDATE embalagens SET gram_total = ?, gram_un = 'g' WHERE item_id = ?"),
  };

  const mesmoPreco = (a, b) => `(${a} IS NOT DISTINCT FROM ${b} OR abs(${a} - ${b}) < ${MESMO})`;
  // O dia comum: a loja repete quase tudo o que já dizia. A comparação é feita no banco, que devolve só o número de
  // quem mudou; os iguais ganham a data de hoje ali mesmo. Trazer cada produto para comparar aqui gastava, em um mês,
  // o que a Neon grátis deixa sair do banco.
  // Preço igual não quer dizer veredito igual: a oferta escondida por falta de notícia volta à lista, e a loja que não
  // foi conferida ontem tem de ser julgada. Esses também vêm.
  // Itens, preços, vereditos: a ordem em que o resto do código mexe nas tabelas. Em outra, duas gravações se travam.
  const novidades = db.prepare(`WITH r AS (
      SELECT * FROM unnest(${Object.values(TIPOS_REGISTRO).map((t, k) => `?${k + 5}::${t}[]`).join(', ')}) WITH ORDINALITY AS x (${Object.keys(TIPOS_REGISTRO).join(', ')}, n)
    ), iguais AS (
      SELECT r.n, i.id, u.desde FROM r JOIN itens i ON i.mercado = ?1 AND i.id_externo = r.externo
        JOIN produtos p ON p.id = i.produto_id JOIN vereditos v ON v.fonte_id = ?2 AND v.item_id = i.id
        CROSS JOIN LATERAL (SELECT * FROM precos WHERE fonte_id = ?2 AND item_id = i.id ORDER BY desde DESC LIMIT 1) u
        LEFT JOIN LATERAL (SELECT gram_total, gram_un FROM embalagens WHERE item_id = i.id ORDER BY dia DESC LIMIT 1) e ON true
        LEFT JOIN LATERAL (SELECT kg FROM pesos WHERE item_id = i.id ORDER BY desde DESC LIMIT 1) k ON true
      WHERE u.desde <= ?3 AND u.ate BETWEEN ?4 AND ?3
        AND u.anunciada = r.anunciada AND u.disponivel = r.disponivel AND ${mesmoPreco('u.preco', 'r.preco')} AND ${mesmoPreco('u.preco_de', 'r.preco_de')}
        AND u.selo IS NOT DISTINCT FROM r.selo AND u.qtd_atacado IS NOT DISTINCT FROM r.qtd AND ${mesmoPreco('u.preco_atacado', 'r.atacado')}
        AND (r.nome IS NULL OR (i.nome = r.nome AND i.nome_norm = r.nome_norm AND i.link IS NOT DISTINCT FROM r.link AND i.imagem IS NOT DISTINCT FROM r.imagem
          AND i.gram_total IS NOT DISTINCT FROM r.total AND i.gram_un IS NOT DISTINCT FROM r.un
          AND (r.total IS NULL OR (e.gram_un = r.un AND abs(e.gram_total - r.total) <= r.total * 0.005))
          AND (i.familia = r.familia OR (r.marca IS NULL AND i.marca IS NOT NULL))))
        AND (r.marca IS NULL OR (i.marca = r.marca AND i.marca_norm = r.marca_norm))
        AND (r.categoria IS NULL OR starts_with(i.categoria, r.categoria || ' > ') OR (i.categoria = r.categoria AND i.cat_norm = r.cat_norm AND i.setor IS NOT DISTINCT FROM r.setor))
        AND (r.ean IS NULL OR p.ean = r.ean) AND (r.kg IS NULL OR abs(k.kg - r.kg) < ${MESMO_PESO})
        AND NOT (v.em_oferta = 0 AND v.disponivel = 1 AND v.grupo <> 'nenhum')
        AND COALESCE((SELECT ultima_coleta FROM fontes WHERE id = ?2), ?3) >= (?3::date - 1)::text
    ), vistos AS (
      UPDATE itens i SET visto_ultimo = ?3 FROM iguais x WHERE i.id = x.id
    ), esticados AS (
      UPDATE precos p SET ate = ?3, obs = p.obs + 1 FROM iguais x WHERE p.fonte_id = ?2 AND p.item_id = x.id AND p.desde = x.desde AND p.ate < ?3
    ), conferidos AS (
      UPDATE vereditos v SET visto = ?3, dia = ?3 FROM iguais x WHERE v.fonte_id = ?2 AND v.item_id = x.id
    )
    SELECT n FROM r WHERE n NOT IN (SELECT n FROM iguais) ORDER BY n`);

  const COLUNAS_VEREDITO = ['fonte_id', 'item_id', 'dia', 'visto', 'codigo', 'grupo', 'preliminar', 'anunciada', 'em_oferta', 'disponivel',
    'preco', 'preco_de', 'ref', 'desc_anunciado', 'desc_real', 'dias_hist', 'dias_preco', 'dias_oferta', 'menor_em', 'inicio_preco',
    'unit', 'unit_un', 'selo', 'preco_atacado', 'qtd_atacado', 'resumo', 'ordem'];
  const TIPOS_VEREDITO = ['int', 'int', 'text', 'text', 'text', 'text', 'int', 'int', 'int', 'int',
    'float8', 'float8', 'float8', 'float8', 'float8', 'int', 'int', 'int', 'int', 'text',
    'float8', 'text', 'text', 'float8', 'int', 'text', 'float8'];
  // muitos vereditos de uma vez: uma instrução por pacote (colunas como listas), não uma por linha
  const gravaVereditos = db.prepare(`INSERT INTO vereditos (${COLUNAS_VEREDITO.join(', ')})
    SELECT * FROM unnest(${TIPOS_VEREDITO.map((t) => `?::${t}[]`).join(', ')})
    ON CONFLICT (fonte_id, item_id) DO UPDATE SET ${COLUNAS_VEREDITO.slice(2).map((c) => `${c} = excluded.${c}`).join(', ')}`);

  async function gravarVereditos(linhas) {
    for (let i = 0; i < linhas.length; i += 1000) {
      const parte = linhas.slice(i, i + 1000);
      await gravaVereditos.run(...COLUNAS_VEREDITO.map((_, k) => parte.map((l) => l[k])));
    }
  }

  // ---------- gravação ----------

  /**
   * Anota quantos quilos leva uma unidade do que é vendido por peso e põe o histórico dela nessa medida.
   *
   * A loja cobra o quilo: se a peça muda de peso, o preço da unidade muda junto sem ninguém ter mexido no preço. E,
   * até SEM_PESO, a Lupa guardava o preço do quilo como se fosse o da unidade. Para nada disso parecer oferta ou
   * aumento, o histórico fica todo no peso de hoje. Nada se perde: `pesos` diz o de cada época.
   * @param antes o último peso anotado
   * @param visto o último dia em que o produto foi visto
   */
  async function acertarPeso(mercado, itemId, antes, l, dia, visto) {
    if (antes && mesmoPeso(antes, l.kg)) return;
    const vezes = l.kg / (antes ?? 1);
    let doQuilo = true;
    if (antes && (antes === 1 || l.kg === 1)) {
      // 1 é o que a loja deixa quando não preenche o peso: o "quilo" de R$ 11,95 do panetone de 400 g é o preço do
      // panetone. Vale o que fizer o de hoje dar o menor salto; se o de hoje é inventado, espera o produto voltar.
      if (!l.disponivel && MERCADOS[mercado].semPrecoNaFalta) return;
      const { preco } = await q.ultimoPreco.get(mercado, itemId) ?? {}, salto = (p) => Math.abs(Math.log(p / l.preco));
      doQuilo = preco > 0 && salto(preco * vezes) <= salto(preco);
    }
    await q.guardaPeso.run(itemId, dia, l.kg);
    if (!antes && visto > SEM_PESO) return; // era vendido por unidade: o preço e o tamanho guardados já são os dela
    if (doQuilo) {
      await q.precosPeloPeso.run(mercado, itemId, vezes, l.preco, l.preco_de);
      await q.antigosPeloPeso.run(mercado, itemId, vezes);
    }
    await q.embalagensPeloPeso.run(l.total, itemId);
  }

  /** Grava (ou atualiza) o item. Devolve o id; `velha` = a leitura é de antes do que já se sabe, e nada foi gravado. */
  async function salvarItem(mercado, r, dia) {
    const tipo = tipoDe(mercado), l = lerRegistro(tipo, r);
    const existente = await q.item.get(mercado, l.externo);
    // a coleta de ontem que passou da meia-noite não mexe no que uma busca já leu hoje
    if (existente?.visto_ultimo > dia) return { id: existente.id, velha: true };
    const peso = l.kg && existente ? await q.peso.get(existente.id) : null;
    // o que o site não disse desta vez continua valendo o que já se sabia
    const marca = l.marca ?? existente?.marca ?? null;
    // a página geral do site ("Medicamentos") não apaga a categoria que outra página já deu ("Medicamentos > Pressão")
    const categoria = !l.categoria || existente?.categoria?.startsWith(`${l.categoria} > `) ? existente?.categoria || '' : l.categoria;
    const cat = normalizarCategoria(categoria);

    let produtoId = existente?.produto_id ?? null;
    if (l.ean) produtoId = (await q.produtoPorEan.get(l.ean) ?? await q.novoProdutoEan.get(l.ean, l.nome, marca, dia)).id;
    else if (!existente) produtoId = (await q.novoProduto.get(l.nome, marca, dia)).id;

    const campos = [l.nome, l.nome_norm, marca, normalizar(marca), categoria, cat, setorDe(cat, tipo), l.link, l.imagem, l.total, l.un,
      leitorDe(tipo).familia(l.nome, marca || '')];
    let id;
    if (existente) {
      id = existente.id;
      const { nome, ean } = existente;
      if ((nome && nome !== l.nome) || (ean && l.ean && ean !== l.ean)) await q.comoEra.run(id, existente.visto_ultimo ?? dia, nome, ean);
      await q.atualizaItem.run(produtoId, ...campos, dia, id);
    } else {
      id = (await q.novoItem.get(produtoId, mercado, l.externo, ...campos, dia, dia)).id;
    }
    if (l.kg) await acertarPeso(mercado, id, peso?.kg, l, dia, existente?.visto_ultimo);

    if (l.total != null) {
      const e = await q.ultimaEmbalagem.get(id);
      if (!e || e.gram_un !== l.un || Math.abs(e.gram_total - l.total) > l.total * 0.005) {
        await q.novaEmbalagem.run(id, dia, l.nome, l.total, l.un);
      }
    }
    return { id };
  }

  async function salvarPreco(fonteId, itemId, r, dia, origem = null) {
    const anunciada = r.anunciada ? 1 : 0;
    const disp = r.disponivel === false ? 0 : 1;
    const de = r.precoDe ?? null;
    const u = await q.ultimoPeriodo.get(fonteId, itemId);
    const extras = [r.selo ?? null, r.precoAtacado ?? null, r.qtdAtacado ?? null];
    if (u && u.desde <= dia) {
      const mesmoPreco = perto(u.preco, r.preco) && perto(u.preco_de, de) && u.anunciada === anunciada && u.disponivel === disp;
      const igual = mesmoPreco && u.selo === extras[0] && perto(u.preco_atacado, extras[1]) && u.qtd_atacado === extras[2];
      const lacuna = diaNum(dia) - diaNum(u.ate);
      if (igual && lacuna <= LACUNA_MAX) {
        if (u.ate < dia) await q.estica.run(dia, fonteId, itemId, u.desde);
        return;
      }
      if (u.desde === dia) { // segunda leitura no mesmo dia com valor diferente: vale a mais nova
        await q.regrava.run(r.preco, de, anunciada, ...extras, disp, fonteId, itemId, dia);
        return;
      }
      if (u.ate >= dia) await q.encolhe.run(somaDias(dia, -1), fonteId, itemId, u.desde);
      // a etiqueta mudou enquanto o produto estava fora da lista: naqueles dias o preço era o mesmo
      else if (mesmoPreco && lacuna > 1 && lacuna <= LACUNA_MAX) await q.ateVespera.run(somaDias(dia, -1), fonteId, itemId, u.desde);
    } else if (u) {
      return; // já existe período mais novo que este dia (só acontece ao importar histórico)
    }
    await q.novoPeriodo.run(fonteId, itemId, dia, dia, r.preco, de, anunciada, ...extras, disp, origem);
  }

  /** Lê o veredito dos períodos (os que valem: src/falta.js). Devolve a linha pronta para gravar, ou null. */
  function linhaVeredito(fonte, itemId, periodos, dia, g) {
    const v = avaliar(periodos, dia);
    if (!v) return null;
    const ult = periodos[periodos.length - 1];
    const disponivel = ult.disponivel !== 0;
    const unit = g?.gram_total
      ? leitorDe(tipoDe(fonte.mercado)).precoUnitario(v.preco, { total: g.gram_total, un: g.gram_un, confianca: 'alta' }) : null;
    return [
      fonte.id, itemId, dia, v.visto, v.codigo, v.grupo, v.preliminar ? 1 : 0, v.anunciada ? 1 : 0,
      v.emOferta && disponivel ? 1 : 0, disponivel ? 1 : 0,
      v.preco, v.precoDe, v.ref, v.descAnunciado, v.descReal, v.diasHist, v.diasNoPreco, v.diasEmOferta, v.menorEm, v.inicioPreco,
      unit?.valor ?? null, unit?.un ?? null, ult.selo ?? null, ult.preco_atacado ?? null, ult.qtd_atacado ?? null,
      v.resumo, nota(v, disponivel),
    ];
  }

  /** Os vereditos dos produtos lidos por `lerPeriodos`, prontos para gravar. */
  const julgar = (fonte, produtos, dia) => [...produtos]
    .map(([item, { periodos, gram }]) => linhaVeredito(fonte, item, paraJulgar(fonte.mercado, periodos), dia, gram)).filter(Boolean);

  /**
   * Grava um lote de produtos lidos de uma loja. Registro sem nome é de quem só perguntou o preço (`conhecidos`).
   * @returns {Promise<number[]>} os itens que são novos ou disseram alguma coisa diferente
   */
  async function gravarLote(fonte, regs, dia) {
    // o mesmo código duas vezes na página: vale o último, senão o preço alternaria a cada dia
    const lidos = [...new Map(regs.filter((r) => r?.idExterno && r.preco > 0).map((r) => [String(r.idExterno), r])).values()];
    if (!lidos.length) return [];
    const mudaram = new Set();
    await transacao(db, async () => {
      mudaram.clear(); // o banco pode ter pedido para refazer
      const linhas = lidos.map((r) => lerRegistro(tipoDe(fonte.mercado), r));
      const novos = (await novidades.all(fonte.mercado, fonte.id, dia, somaDias(dia, -LACUNA_MAX), ...Object.keys(TIPOS_REGISTRO).map((c) => linhas.map((l) => l[c]))))
        .map((l) => lidos[l.n - 1]);
      const semNome = novos.filter((r) => !r.nome).map((r) => r.idExterno);
      const cadastro = new Map(semNome.length ? (await q.cadastro.all(fonte.mercado, semNome)).map((i) => [i.idExterno, i]) : []);
      for (const r of novos.map((r) => ({ ...r, ...cadastro.get(r.idExterno) }))) {
        if (!r.nome) continue;
        const { id, velha } = await salvarItem(fonte.mercado, r, dia);
        if (velha) continue;
        await salvarPreco(fonte.id, id, r, dia);
        mudaram.add(id);
      }
      if (mudaram.size) await gravarVereditos(julgar(fonte, await lerPeriodos(db, fonte.id, { desde: somaDias(dia, -HISTORICO), itens: [...mudaram] }), dia));
    });
    // o preço destes produtos mudou: quem é o mais barato da cidade pode ter mudado também
    if (fonte.praca && mudaram.size) await cruzarMercados(db, fonte.praca, { itens: mudaram });
    return [...mudaram];
  }

  // ---------- avaliação da loja inteira (fim da coleta) ----------

  async function avaliarFonte(fonte, dia) {
    const { validade } = MERCADOS[fonte.mercado];
    const vereditos = julgar(fonte, await lerPeriodos(db, fonte.id, { desde: somaDias(dia, -HISTORICO), visto: somaDias(dia, -validade) }), dia);

    // reduflação (a): o mesmo produto mudou de tamanho
    const marcas = []; // [json, item]
    const recente = somaDias(dia, -TROCA);
    const emb = await db.prepare(`SELECT e.item_id, e.dia, e.gram_total AS total, e.gram_un AS un, e.nome
      FROM embalagens e JOIN itens i ON i.id = e.item_id
      WHERE i.mercado = ? AND e.item_id IN (SELECT item_id FROM embalagens GROUP BY item_id HAVING COUNT(*) > 1 AND MAX(dia) >= ?)
      ORDER BY e.item_id, e.dia`).all(fonte.mercado, recente);
    for (let a = 0; a < emb.length;) {
      let b = a;
      while (b < emb.length && emb[b].item_id === emb[a].item_id) b++;
      const m = mudancaDeEmbalagem(emb.slice(a, b), dia);
      if (m && m.variacao < 0) marcas.push([JSON.stringify({ tipo: 'mesmo', ...m, nomeAntes: emb[b - 2].nome }), emb[a].item_id]);
      a = b;
    }

    // reduflação (b): embalagem menor entrou no lugar da maior. Farmácia vende o mesmo remédio em caixas de
    // 10, 20 e 30: uma acabar e outra chegar não quer dizer nada.
    const inicio = fonte.primeira_completa_dia || fonte.ultima_completa || fonte.primeira_coleta;
    if (inicio && tipoDe(fonte.mercado) === 'mercado') {
      // só a família em que alguém chegou e alguém sumiu, com o último preço de quando cada um esteve à venda
      const fam = await db.prepare(`SELECT i.id, i.nome, i.familia, i.gram_total AS total, i.gram_un AS un, i.visto_primeiro AS primeiro, i.visto_ultimo AS ultimo, u.preco
        FROM itens i CROSS JOIN LATERAL (SELECT h.preco FROM historico h
          WHERE h.fonte_id = ?1 AND h.item_id = i.id AND COALESCE(h.disponivel, 1) = 1 ORDER BY h.desde DESC LIMIT 1) u
        WHERE i.mercado = ?2 AND i.gram_total IS NOT NULL AND i.familia IN (
          SELECT familia FROM itens WHERE mercado = ?2 AND gram_total IS NOT NULL GROUP BY familia
          HAVING bool_or(visto_primeiro >= ?3) AND bool_or(visto_ultimo < ?4))
        ORDER BY i.familia, i.id`).all(fonte.id, fonte.mercado, recente > inicio ? recente : inicio, dia);
      for (let a = 0; a < fam.length;) {
        let b = a;
        while (b < fam.length && fam[b].familia === fam[a].familia) b++;
        const irmaos = fam.slice(a, b);
        for (const s of substituicoes(irmaos, dia, inicio)) {
          marcas.push([JSON.stringify({ tipo: 'substituto', ...s, nomeAntes: irmaos.find((x) => x.id === s.substituiu).nome }), s.itemId]);
        }
        a = b;
      }
    }

    await transacao(db, async () => {
      await db.prepare('DELETE FROM vereditos WHERE fonte_id = ?').run(fonte.id);
      await gravarVereditos(vereditos);
      for (let k = 0; k < marcas.length; k += 500) {
        const parte = marcas.slice(k, k + 500);
        await db.prepare(`UPDATE vereditos v SET reduflacao = x.j FROM unnest(?::text[], ?::int[]) AS x (j, item)
          WHERE v.fonte_id = ? AND v.item_id = x.item`).run(parte.map((m) => m[0]), parte.map((m) => m[1]), fonte.id);
      }
      await avisar(db, fonte.id);
    });
    // os vereditos desta loja foram refeitos do zero: refaz a comparação com as outras
    if (fonte.praca) await cruzarMercados(db, fonte.praca, { fonte: fonte.id });
    return vereditos.length;
  }

  /** Tenda: produtos que estavam em promoção (ou acabaram de sair) e não foram vistos hoje. */
  async function pendentesDoTenda(fonte, dia) {
    const linhas = await db.prepare(`SELECT i.link FROM precos p JOIN itens i ON i.id = p.item_id
      WHERE p.fonte_id = ?1
        AND p.desde = (SELECT MAX(desde) FROM precos WHERE fonte_id = ?1 AND item_id = p.item_id)
        AND p.ate < ?2 AND p.ate >= ?3
        AND (p.anunciada = 1 OR (p.desde >= ?4 AND EXISTS (
              SELECT 1 FROM precos x WHERE x.fonte_id = ?1 AND x.item_id = p.item_id AND x.anunciada = 1 AND x.ate >= ?5)))
      ORDER BY p.anunciada DESC, p.ate DESC LIMIT 150`).all(fonte.id, dia, somaDias(dia, -12), somaDias(dia, -5), somaDias(dia, -8));
    return linhas.map((l) => ({ token: String(l.link || '').split('/').filter(Boolean).pop() })).filter((x) => x.token);
  }

  /** O que a loja vendia nos últimos dias, em ordem: para perguntar o preço de hoje sem reler o catálogo. */
  const conhecidos = (fonte, dia, depois, quantos) => db.prepare(`SELECT i.id, i.id_externo AS idExterno, COALESCE(v.disponivel, 0) AS disponivel
    FROM itens i LEFT JOIN vereditos v ON v.item_id = i.id AND v.fonte_id = ?1
    WHERE i.mercado = ?2 AND i.id > ?3 AND i.visto_ultimo >= ?4 ORDER BY i.id LIMIT ?5`)
    .all(fonte.id, fonte.mercado, depois, somaDias(dia, -LACUNA_MAX), quantos);

  // ---------- código de barras, para a loja que só o mostra na página do produto ----------

  /**
   * Os produtos da loja ainda sem código de barras, começando pelos que as outras do mesmo tipo também
   * parecem vender (mesmas palavras no mesmo tamanho): o código serve para comparar com elas.
   */
  async function semCodigo(fonte, dia, quantos) {
    const recente = somaDias(dia, -LACUNA_MAX);
    const daqui = await db.prepare(`SELECT i.id, i.id_externo AS idExterno, i.link, i.nome_norm AS nome, i.gram_total AS total, i.gram_un AS un,
        COALESCE(v.em_oferta, 0) AS oferta
      FROM itens i JOIN produtos p ON p.id = i.produto_id LEFT JOIN vereditos v ON v.item_id = i.id AND v.fonte_id = ?1
      WHERE i.mercado = ?2 AND p.ean IS NULL AND i.visto_ultimo >= ?3
        AND NOT EXISTS (SELECT 1 FROM sem_codigo s WHERE s.item_id = i.id AND s.dia >= ?4)`)
      .all(fonte.id, fonte.mercado, recente, somaDias(dia, -SEM_CODIGO));
    if (!daqui.length) return [];
    const outras = await db.prepare(`SELECT i.nome_norm AS nome, i.gram_total AS total, i.gram_un AS un FROM itens i JOIN produtos p ON p.id = i.produto_id
      WHERE i.mercado = ANY(?::text[]) AND p.ean IS NOT NULL AND i.visto_ultimo >= ?`).all(doTipo(tipoDe(fonte.mercado)).filter((m) => m !== fonte.mercado), recente);
    const pistas = (l) => [...new Set(l.nome.split(/[^a-z0-9]+/))].filter((w) => /[a-z]{3}/.test(w)).map((w) => `${w}|${l.total}${l.un}`);
    const conhecidas = new Set(outras.flatMap(pistas));
    const nota = (ps) => ps.filter((p) => conhecidas.has(p)).length / (ps.length || 1);
    return daqui.map((l) => ({ ...l, nota: nota(pistas(l)) }))
      .sort((a, b) => b.nota - a.nota || b.oferta - a.oferta || a.id - b.id)
      .slice(0, quantos).map(({ id, idExterno, link }) => ({ id, idExterno, link }));
  }

  /** Destes itens, os que ainda não têm código de barras e cuja página não foi aberta há pouco. Na mesma ordem. */
  async function semCodigoEntre(itens, dia) {
    const linhas = await db.prepare(`SELECT i.id, i.id_externo AS idExterno, i.link FROM itens i JOIN produtos p ON p.id = i.produto_id
      WHERE i.id = ANY(?::int[]) AND p.ean IS NULL AND NOT EXISTS (SELECT 1 FROM sem_codigo s WHERE s.item_id = i.id AND s.dia >= ?)`)
      .all(itens, somaDias(dia, -SEM_CODIGO));
    return linhas.sort((a, b) => itens.indexOf(a.id) - itens.indexOf(b.id));
  }

  /**
   * Anota o código de barras achado: o item passa a ser o mesmo produto das outras lojas. Sem código, anota que já olhou:
   * a página que não o traz volta à fila em 60 dias, e a que `falhou` (site fora do ar), em 3.
   */
  async function guardarCodigo(fonte, itemId, codigo, dia, falhou = false) {
    const ean = limparCodigo(codigo);
    if (!ean) {
      await db.prepare('INSERT INTO sem_codigo (item_id, dia) VALUES (?, ?) ON CONFLICT (item_id) DO UPDATE SET dia = excluded.dia')
        .run(itemId, falhou ? somaDias(dia, DE_NOVO - SEM_CODIGO) : dia);
      return;
    }
    await transacao(db, async () => {
      const i = await db.prepare('SELECT produto_id AS antes, nome, marca FROM itens WHERE id = ?').get(itemId);
      const { id } = await q.novoProdutoEan.get(ean, i.nome, i.marca, dia);
      await db.prepare('UPDATE itens SET produto_id = ? WHERE id = ?').run(id, itemId);
      // o cadastro sem código que ficou vazio não serve mais para nada
      await guardando(db);
      await db.prepare('DELETE FROM produtos WHERE id = ?1 AND ean IS NULL AND NOT EXISTS (SELECT 1 FROM itens WHERE produto_id = ?1)').run(i.antes);
    });
    if (fonte.praca) await cruzarMercados(db, fonte.praca, { itens: [itemId] });
  }

  return { gravarLote, avaliarFonte, salvarItem, salvarPreco, pendentesDoTenda, conhecidos, semCodigo, semCodigoEntre, guardarCodigo };
}
