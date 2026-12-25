// Leituras para a tela: lista de ofertas, detalhe de um produto e os números do topo.

import { doTipo, MERCADOS, ORDEM, TIPOS, tipoDe } from './mercados/index.js';
import { avaliar, eventos, GRUPOS, ROTULOS } from './veredito.js';
import { NOME_SETOR } from './texto.js';
import { fontesAtivas } from './pracas.js';
import { somaDias, diaNum } from './tempo.js';
import { comparavel, resumoDaCidade } from './cidade.js';
import { comoImpresso, unidadeECaixas } from './codigo.js';
import { paraJulgar, semPrecoInventado } from './falta.js';

const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);

// Foto pequena: nos sites VTEX dá para pedir o tamanho pela URL.
export function miniatura(url, lado = 160) {
  if (!url) return null;
  return url.replace(/(\/arquivos\/ids\/\d+)(-\d+-\d+)?\//, `$1-${lado}-${lado}/`);
}

// "Melhores primeiro" junta as duas conferências: a nota do histórico (v.ordem, gravada na coleta) e a
// comparação com os outros mercados (src/cidade.js).
//  - Sem histórico ("conferindo") o desconto anunciado não prova nada, então quem manda é a cidade: a
//    oferta que é o menor preço da cidade sobe para a faixa das conferidas, a que perde para outro
//    mercado desce para junto das "só no cartaz".
//  - Com histórico, a cidade só desempata dentro da faixa.
// As economias entram com teto (35% / 50%): diferença enorme entre mercados costuma ser embalagem trocada.
const NOTA = `(v.ordem + CASE
    WHEN v.cidade = 1 THEN CASE WHEN v.grupo = 'conferindo'
      THEN 1000 + LEAST(1 - v.preco / v.outro_preco, 0.35) * 1000 - LEAST(COALESCE(v.desc_anunciado, 0), 0.95) * 500
      ELSE 60 + LEAST(1 - v.preco / v.outro_preco, 0.35) * 200 END
    WHEN v.cidade = -1 THEN CASE WHEN v.grupo = 'conferindo'
      THEN -1000 - LEAST(1 - v.outro_preco / v.preco, 0.5) * 1000
      ELSE -120 - LEAST(1 - v.outro_preco / v.preco, 0.5) * 400 END
    ELSE 0 END)`;

// Desconto absurdo: o quanto a oferta está abaixo do que dá para conferir, o que for maior entre
//   - o preço de costume do próprio mercado (só quando o veredito já é "de verdade") e
//   - o mesmo produto (mesmo código de barras e embalagem) no concorrente mais barato da cidade.
// O "de" anunciado pelo mercado não entra: é justamente o número em que a Lupa não confia.
export const ABSURDO = 0.4;
const ABSURDEZ = `GREATEST(CASE WHEN v.grupo = 'real' THEN v.desc_real END,
  CASE WHEN v.cidade = 1 AND v.outro_preco > 0 THEN 1 - v.preco / v.outro_preco END)`;

const FARMACIAS = doTipo('farmacia').map((m) => `'${m}'`).join(', ');
const ORDENS = {
  melhores: `${NOTA} DESC, v.preco ASC`,
  desconto: `COALESCE(CASE WHEN v.grupo IN ('real','parcial') THEN v.desc_real END, v.desc_anunciado, 0) DESC, v.ordem DESC`,
  preco: 'v.preco ASC',
  // no mercado o quilo e o litro vêm antes ("R$ 0,02/un" da forminha de papel não disputa com eles); na farmácia, a unidade
  unidade: `v.unit IS NULL, (v.unit_un = 'un') <> (f.mercado IN (${FARMACIAS})), v.unit ASC, v.preco ASC`,
  recentes: 'v.inicio_preco DESC NULLS LAST, v.ordem DESC',
};

const CAMPOS = `v.fonte_id AS fonte, v.item_id AS item, f.mercado, i.nome, i.marca, i.imagem, i.link, i.setor, i.produto_id AS produto,
  v.codigo, v.grupo, v.preliminar, v.anunciada, v.em_oferta AS emOferta, v.disponivel, v.visto, v.dia,
  v.preco, v.preco_de AS precoDe, v.ref, v.desc_anunciado AS descAnunciado, v.desc_real AS descReal,
  v.dias_hist AS diasHist, v.dias_preco AS diasPreco, v.dias_oferta AS diasOferta, v.menor_em AS menorEm, v.inicio_preco AS inicioPreco,
  v.reduflacao, v.unit, v.unit_un AS unitUn, v.selo, v.preco_atacado AS precoAtacado, v.qtd_atacado AS qtdAtacado, v.resumo,
  v.cidade, v.outro_preco AS outroPreco, v.outro_mercado AS outroMercado, v.outro_fonte AS outroFonte, v.outro_item AS outroItem,
  ${ABSURDEZ} AS absurdez`;

const CIDADES = { menor: 'v.cidade = 1', outro: 'v.cidade = -1' };

/** @param opcoes.foto (mercado, item, url) => endereço local da miniatura, ou null para usar a foto do site */
export function criarConsultas(db, { foto = () => null } = {}) {
  // "O mesmo produto em outro mercado" parte do produto: itens dele -> vereditos desses itens -> fonte.
  const DO_PRODUTO = 'FROM itens i JOIN vereditos v ON v.item_id = i.id JOIN fontes f ON f.id = v.fonte_id';
  const JANELA = 60;

  /**
   * Mini-séries dos cartões (os últimos 60 dias de preço), numa consulta só para a página inteira.
   * @returns {Promise<Map<string, Array>>} "fonte-item" -> períodos
   */
  async function series(linhas) {
    const mapa = new Map();
    if (!linhas.length) return mapa;
    const ps = await db.prepare(`SELECT p.fonte_id AS fonte, p.item_id AS item, p.desde, p.ate, p.preco, p.preco_de, p.anunciada, p.disponivel
      FROM unnest(?::int[], ?::int[], ?::text[]) AS x (fonte, item, ini)
      JOIN precos p ON p.fonte_id = x.fonte AND p.item_id = x.item AND p.ate >= x.ini
      ORDER BY p.desde`).all(linhas.map((l) => l.fonte), linhas.map((l) => l.item), linhas.map((l) => somaDias(l.dia, -JANELA)));
    for (const p of ps) {
      const k = `${p.fonte}-${p.item}`;
      if (!mapa.has(k)) mapa.set(k, []);
      const antes = mapa.get(k).at(-1);
      // só mudou a etiqueta ou o preço de atacado: no desenho é o mesmo traço
      if (antes && somaDias(antes.ate, 1) === p.desde && ['preco', 'preco_de', 'anunciada', 'disponivel'].every((c) => antes[c] === p[c])) antes.ate = p.ate;
      else mapa.get(k).push(p);
    }
    return mapa;
  }

  /** Transforma linhas do banco nos cartões que a tela desenha. */
  async function cartoesDe(linhas) {
    const s = await series(linhas);
    return linhas.map((l) => cartao(l, semPrecoInventado(l.mercado, s.get(`${l.fonte}-${l.item}`) || [])));
  }

  function cartao(l, periodos) {
    const janela = JANELA;
    const base = diaNum(somaDias(l.dia, -janela));
    // mini-série para o gráfico do cartão: [dia relativo, preço] a cada mudança
    const serie = periodos.map((p) => [Math.max(0, diaNum(p.desde) - base), Math.max(0, diaNum(p.ate) - base), r2(p.preco)]);
    // o concorrente mais barato que vende o mesmo produto (já conferido que é a mesma embalagem)
    const outro = l.outroPreco != null ? { mercado: l.outroMercado, preco: r2(l.outroPreco), fonte: l.outroFonte, item: l.outroItem } : null;
    return {
      id: `${l.fonte}-${l.item}`, fonte: l.fonte, item: l.item, mercado: l.mercado,
      nome: l.nome, marca: l.marca, img: foto(l.mercado, l.item, l.imagem) || miniatura(l.imagem), link: l.link, setor: l.setor,
      codigo: l.codigo, grupo: l.grupo, rotulo: ROTULOS[l.codigo], preliminar: Boolean(l.preliminar),
      emOferta: Boolean(l.emOferta), disponivel: Boolean(l.disponivel), visto: l.visto, dia: l.dia,
      preco: r2(l.preco), precoDe: r2(l.precoDe), ref: r2(l.ref),
      descAnunciado: r3(l.descAnunciado), descReal: r3(l.descReal),
      diasHist: l.diasHist, diasPreco: l.diasPreco, diasOferta: l.diasOferta, menorEm: l.menorEm,
      unit: l.unit ? { valor: r2(l.unit), un: l.unitUn } : null,
      selo: l.selo, atacado: l.precoAtacado ? { preco: r2(l.precoAtacado), qtd: l.qtdAtacado } : null,
      reduflacao: l.reduflacao ? JSON.parse(l.reduflacao) : null,
      resumo: l.resumo, serie, janela,
      cidade: l.cidade ?? null, menorDaCidade: l.cidade === 1, outro,
      absurdez: l.absurdez >= ABSURDO ? r3(l.absurdez) : null,
    };
  }

  function filtro(o, ignorar) {
    // sem o tipo no pedido, vale o da loja escolhida; loja do outro tipo não filtra nada
    const tipo = TIPOS.includes(o.tipo) ? o.tipo : tipoDe(o.mercado);
    const onde = ['f.praca = ?', 'f.ativa = 1', 'f.mercado = ANY(?::text[])'];
    const args = [o.praca, doTipo(tipo)];
    if (o.grupo === 'reduflacao') onde.push('v.reduflacao IS NOT NULL');
    else if (o.grupo === 'absurdo') onde.push('v.em_oferta = 1', `${ABSURDEZ} >= ${ABSURDO}`);
    else {
      onde.push('v.em_oferta = 1');
      if (o.grupo && GRUPOS[o.grupo] && ignorar !== 'grupo') { onde.push('v.grupo = ?'); args.push(o.grupo); }
    }
    if (doTipo(tipo).includes(o.mercado) && ignorar !== 'mercado') { onde.push('f.mercado = ?'); args.push(o.mercado); }
    if (o.setor && NOME_SETOR[o.setor] && ignorar !== 'setor') { onde.push('i.setor = ?'); args.push(o.setor); }
    if (CIDADES[o.cidade] && ignorar !== 'cidade') onde.push(CIDADES[o.cidade]);
    return { onde: onde.join(' AND '), args };
  }

  const DE = 'FROM vereditos v JOIN fontes f ON f.id = v.fonte_id JOIN itens i ON i.id = v.item_id';

  async function ofertas(o) {
    const tamanho = Math.min(Math.max(Number(o.tamanho) || 48, 1), 120);
    const pagina = Math.max(Number(o.pagina) || 1, 1);
    const { onde, args } = filtro(o);
    // Vendo só o que está mais barato em outro mercado, a pergunta é "onde a diferença é maior?"
    const melhores = !ORDENS[o.ordem] || o.ordem === 'melhores';
    const ordem = melhores && o.grupo === 'absurdo' ? `${ABSURDEZ} DESC, v.preco ASC`
      : melhores && o.cidade === 'outro' ? '(1 - v.outro_preco / v.preco) DESC, v.preco DESC' : ORDENS[o.ordem] || ORDENS.melhores;
    const [linhas, { n: total }] = await Promise.all([
      db.prepare(`SELECT ${CAMPOS} ${DE} WHERE ${onde} ORDER BY ${ordem}, v.fonte_id, v.item_id LIMIT ? OFFSET ?`).all(...args, tamanho, (pagina - 1) * tamanho),
      db.prepare(`SELECT COUNT(*) AS n ${DE} WHERE ${onde}`).get(...args),
    ]);
    const itens = await cartoesDe(linhas);

    // os números dos filtros só mudam com os filtros: as páginas seguintes da rolagem não recontam
    if (pagina > 1) return { total, pagina, tamanho, temMais: pagina * tamanho < total, itens, contagem: null };
    const conta = async (coluna, ignorar) => {
      const f = filtro(o, ignorar);
      return Object.fromEntries((await db.prepare(`SELECT ${coluna} AS k, COUNT(*) AS n ${DE} WHERE ${f.onde} GROUP BY ${coluna}`).all(...f.args)).map((x) => [x.k, x.n]));
    };
    const semGrupo = { ...o, grupo: o.grupo === 'reduflacao' || o.grupo === 'absurdo' ? null : o.grupo };
    const fGrupo = filtro(semGrupo, 'grupo');
    const fRedu = filtro({ ...o, grupo: 'reduflacao' });
    const fAbsurdo = filtro({ ...o, grupo: 'absurdo' });
    const fCidade = filtro(o, 'cidade');
    const [porMercado, porGrupo, reduflacao, absurdo, cidade, porSetor] = await Promise.all([
      conta('f.mercado', 'mercado'),
      db.prepare(`SELECT v.grupo AS k, COUNT(*) AS n ${DE} WHERE ${fGrupo.onde} GROUP BY v.grupo`).all(...fGrupo.args)
        .then((ls) => Object.fromEntries(ls.map((x) => [x.k, x.n]))),
      db.prepare(`SELECT COUNT(*) AS n ${DE} WHERE ${fRedu.onde}`).get(...fRedu.args).then((r) => r.n),
      db.prepare(`SELECT COUNT(*) AS n ${DE} WHERE ${fAbsurdo.onde}`).get(...fAbsurdo.args).then((r) => r.n),
      db.prepare(`SELECT COUNT(*) FILTER (WHERE v.cidade = 1) AS menor, COUNT(*) FILTER (WHERE v.cidade = -1) AS outro ${DE} WHERE ${fCidade.onde}`)
        .get(...fCidade.args).then((c) => ({ menor: c.menor, outro: c.outro })),
      conta('i.setor', 'setor'),
    ]);
    const contagem = { mercado: porMercado, grupo: { ...porGrupo, reduflacao, absurdo }, setor: porSetor, cidade };

    return { total, pagina, tamanho, temMais: pagina * tamanho < total, itens, contagem };
  }

  /** Cartões de uma lista de pares (fonte, item), na ordem dada. Usado pela busca. */
  async function cartoes(pares) {
    if (!pares.length) return [];
    const linhas = await db.prepare(`SELECT ${CAMPOS} ${DE}
      JOIN unnest(?::int[], ?::int[]) WITH ORDINALITY AS x (fonte, item, ordem) ON v.fonte_id = x.fonte AND v.item_id = x.item
      ORDER BY x.ordem`).all(pares.map((p) => p[0]), pares.map((p) => p[1]));
    return cartoesDe(linhas);
  }

  /**
   * Quem vende este código de barras na praça, mercado ou farmácia: um cartão por loja, de preferência com estoque.
   * A loja que só o conhece pelo código da caixa fechada também vale, se o preço e o tamanho são os da unidade.
   */
  async function peloCodigo(codigo, praca) {
    const linhas = await db.prepare(`SELECT ${CAMPOS}, i.gram_total AS gramTotal, i.gram_un AS gramUn, pr.ean ${DE} JOIN produtos pr ON pr.id = i.produto_id
      WHERE pr.ean = ANY(?::text[]) AND f.praca = ? AND f.ativa = 1 ORDER BY pr.ean <> ?, v.disponivel DESC, v.preco`).all([codigo, ...unidadeECaixas(codigo)], praca, codigo);
    const certos = linhas.filter((l) => l.ean === codigo);
    const porLoja = new Map();
    for (const l of linhas) {
      if (!porLoja.has(l.mercado) && (l.ean === codigo || !certos.length || certos.some((c) => comparavel(c, l)))) porLoja.set(l.mercado, l);
    }
    return cartoesDe([...porLoja.values()].sort((a, b) => ORDEM.indexOf(a.mercado) - ORDEM.indexOf(b.mercado)));
  }

  /**
   * @param {{todas?: boolean}} [o] todas: compara com as lojas dos dois tipos, e com quem só tem o código da caixa.
   *        É para quem está com o produto na mão. As listas de ofertas só comparam mercado com mercado.
   */
  async function produto(fonteId, itemId, praca, { todas = false } = {}) {
    const l = await db.prepare(`SELECT ${CAMPOS}, i.categoria, i.familia, i.gram_total AS gramTotal, i.gram_un AS gramUn, i.visto_primeiro AS vistoPrimeiro,
        pr.ean, f.nome AS loja, f.primeira_coleta AS primeiraColeta, f.ultima_coleta AS ultimaColeta
      ${DE} JOIN produtos pr ON pr.id = i.produto_id WHERE v.fonte_id = ? AND v.item_id = ?`).get(fonteId, itemId);
    if (!l) return null;
    const qPeriodos = db.prepare(`SELECT desde, ate, preco, preco_de AS precoDe, anunciada, disponivel, origem
      FROM historico WHERE fonte_id = ? AND item_id = ? ORDER BY desde`);
    /** Os períodos para a tela. Se só mudou a etiqueta ou o preço de atacado, continua sendo o mesmo. */
    const limpar = (mercado, ps) => {
      const lista = [];
      for (const { desde, ate, ...p } of semPrecoInventado(mercado, ps)) {
        const este = { preco: r2(p.preco), precoDe: r2(p.precoDe), anunciada: Boolean(p.anunciada), disponivel: p.disponivel !== 0, antigo: p.origem === 'otimizador' };
        const antes = lista.at(-1);
        if (antes && somaDias(antes.ate, 1) === desde && Object.keys(este).every((c) => este[c] === antes[c])) antes.ate = ate;
        else lista.push({ desde, ate, ...este });
      }
      return lista;
    };
    const [periodos, embalagens, irmaos, tamanhosL] = await Promise.all([
      qPeriodos.all(fonteId, itemId),
      db.prepare('SELECT dia, nome, gram_total AS total, gram_un AS un FROM embalagens WHERE item_id = ? ORDER BY dia').all(itemId),
      // o mesmo produto (mesmo código de barras) nas outras lojas da praça
      db.prepare(`SELECT ${CAMPOS}, f.nome AS loja, i.gram_total AS gramTotal, i.gram_un AS gramUn ${DO_PRODUTO}
        WHERE i.produto_id IN (SELECT id FROM produtos WHERE id = ? OR ean = ANY(?::text[])) AND f.praca = ? AND f.ativa = 1 AND f.mercado = ANY(?::text[]) AND NOT (v.fonte_id = ? AND v.item_id = ?)`)
        .all(l.produto, todas && l.ean ? unidadeECaixas(l.ean) : [], praca, todas ? ORDEM : doTipo(tipoDe(l.mercado)), fonteId, itemId),
      // outros tamanhos do mesmo produto, no mesmo mercado
      db.prepare(`SELECT ${CAMPOS} ${DE} WHERE f.id = ? AND i.familia = ? AND i.id <> ? AND v.disponivel = 1 ORDER BY v.preco LIMIT 6`)
        .all(fonteId, l.familia, itemId),
    ]);
    const periodosIrmaos = await Promise.all(irmaos.map((m) => qPeriodos.all(m.fonte, m.item)));
    const v = avaliar(paraJulgar(l.mercado, periodos.filter((p) => p.ate >= somaDias(l.dia, -400))), l.dia);
    const mercados = [{ ...l, atual: true }, ...irmaos].map((m, k) => ({
      fonte: m.fonte, item: m.item, mercado: m.mercado, mercadoNome: MERCADOS[m.mercado].nome, loja: m.loja, atual: Boolean(m.atual),
      // mesmo código de barras, mas outra embalagem (caixa fechada, cadastro trocado): não entra na comparação
      comparavel: Boolean(m.atual) || comparavel(l, m), nome: m.nome,
      preco: r2(m.preco), precoDe: r2(m.precoDe), codigo: m.codigo, grupo: m.grupo, rotulo: ROTULOS[m.codigo], emOferta: Boolean(m.emOferta),
      disponivel: Boolean(m.disponivel), visto: m.visto, link: m.link, selo: m.selo,
      unit: m.unit ? { valor: r2(m.unit), un: m.unitUn } : null,
      periodos: limpar(m.mercado, m.atual ? periodos : periodosIrmaos[k - 1]),
    })).sort((a, b) => ORDEM.indexOf(a.mercado) - ORDEM.indexOf(b.mercado));

    const tamanhos = tamanhosL.map((t) => ({ fonte: t.fonte, item: t.item, nome: t.nome, preco: r2(t.preco), unit: t.unit ? { valor: r2(t.unit), un: t.unitUn } : null, emOferta: Boolean(t.emOferta) }));

    return {
      ...(await cartoesDe([l]))[0],
      categoria: l.categoria, ean: l.ean && comoImpresso(l.ean), loja: l.loja, mercadoNome: MERCADOS[l.mercado].nome,
      comoAnuncia: MERCADOS[l.mercado].comoAnuncia,
      primeiraColeta: l.primeiraColeta, ultimaColeta: l.ultimaColeta, vistoPrimeiro: l.vistoPrimeiro,
      fatos: v ? {
        inicioPreco: v.inicioPreco, inicioOferta: v.inicioOferta, precoAnterior: r2(v.precoAnterior), inicioPrecoAnterior: v.inicioPrecoAnterior,
        precoAntesDaAlta: r2(v.precoAntesDaAlta), deNuncaCobrado: v.deNuncaCobrado, deInicial: r2(v.deInicial),
      } : null,
      eventos: eventos(limpar(l.mercado, periodos), embalagens),
      embalagens, mercados, tamanhos,
    };
  }

  /** Os números do topo, um conjunto para cada tipo de loja: { mercado: {...}, farmacia: {...} }. */
  async function resumos(praca) {
    const [fontes, grupos, produtos, ...cidade] = await Promise.all([
      fontesAtivas(db, praca),
      db.prepare(`SELECT f.mercado, v.grupo, COUNT(*) AS n ${DE} WHERE f.praca = ? AND f.ativa = 1 AND v.em_oferta = 1 GROUP BY f.mercado, v.grupo`).all(praca),
      db.prepare(`SELECT f.mercado, COUNT(*) AS n FROM vereditos v JOIN fontes f ON f.id = v.fonte_id WHERE f.praca = ? AND f.ativa = 1 GROUP BY f.mercado`).all(praca),
      ...TIPOS.map((t) => resumoDaCidade(db, praca, t)),
    ]);
    const soma = (ls) => ls.reduce((a, x) => a + x.n, 0);
    return Object.fromEntries(TIPOS.map((tipo, i) => {
      const dele = (l) => tipoDe(l.mercado) === tipo;
      const ofertas = grupos.filter(dele), lojas = fontes.filter(dele);
      const porGrupo = {};
      for (const g of ofertas) porGrupo[g.grupo] = (porGrupo[g.grupo] || 0) + g.n;
      const inicio = lojas.map((f) => f.primeira_coleta).filter(Boolean).sort()[0] || null;
      const ultima = lojas.map((f) => f.ultima_coleta).filter(Boolean).sort().pop() || null;
      return [tipo, {
        lojas: lojas.length, produtos: soma(produtos.filter(dele)), ofertas: soma(ofertas), porGrupo, inicio, ultima, cidade: cidade[i],
        diasDeHistorico: inicio && ultima ? diaNum(ultima) - diaNum(inicio) + 1 : 0,
      }];
    }));
  }

  return { ofertas, cartoes, cartoesDe, peloCodigo, produto, resumos };
}
