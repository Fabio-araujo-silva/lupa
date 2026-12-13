// Leituras para a tela: lista de ofertas, detalhe de um produto e os números do topo.

import { MERCADOS, ORDEM } from './mercados/index.js';
import { avaliar, eventos, GRUPOS, ROTULOS } from './veredito.js';
import { NOME_SETOR } from './texto.js';
import { fontesAtivas, descreverFonte } from './pracas.js';
import { somaDias, diaNum } from './tempo.js';
import { comparavel, resumoDaCidade } from './cidade.js';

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
      THEN 1000 + MIN(1 - v.preco / v.outro_preco, 0.35) * 1000 - MIN(COALESCE(v.desc_anunciado, 0), 0.95) * 500
      ELSE 60 + MIN(1 - v.preco / v.outro_preco, 0.35) * 200 END
    WHEN v.cidade = -1 THEN CASE WHEN v.grupo = 'conferindo'
      THEN -1000 - MIN(1 - v.outro_preco / v.preco, 0.5) * 1000
      ELSE -120 - MIN(1 - v.outro_preco / v.preco, 0.5) * 400 END
    ELSE 0 END)`;

const ORDENS = {
  melhores: `${NOTA} DESC, v.preco ASC`,
  desconto: `COALESCE(CASE WHEN v.grupo IN ('real','parcial') THEN v.desc_real END, v.desc_anunciado, 0) DESC, v.ordem DESC`,
  preco: 'v.preco ASC',
  recentes: 'v.inicio_preco DESC, v.ordem DESC',
};

const CAMPOS = `v.fonte_id AS fonte, v.item_id AS item, f.mercado, i.nome, i.marca, i.imagem, i.link, i.setor, i.produto_id AS produto,
  v.codigo, v.grupo, v.preliminar, v.anunciada, v.em_oferta AS emOferta, v.disponivel, v.visto, v.dia,
  v.preco, v.preco_de AS precoDe, v.ref, v.desc_anunciado AS descAnunciado, v.desc_real AS descReal,
  v.dias_hist AS diasHist, v.dias_preco AS diasPreco, v.dias_oferta AS diasOferta, v.menor_em AS menorEm, v.inicio_preco AS inicioPreco,
  v.reduflacao, v.unit, v.unit_un AS unitUn, v.selo, v.preco_atacado AS precoAtacado, v.qtd_atacado AS qtdAtacado, v.resumo,
  v.cidade, v.outro_preco AS outroPreco, v.outro_mercado AS outroMercado, v.outro_fonte AS outroFonte, v.outro_item AS outroItem`;

const CIDADES = { menor: 'v.cidade = 1', outro: 'v.cidade = -1' };

/** @param opcoes.foto (mercado, item, url) => endereço local da miniatura, ou null para usar a foto do site */
export function criarConsultas(db, { foto = () => null } = {}) {
  const qSpark = db.prepare('SELECT desde, ate, preco FROM precos WHERE fonte_id = ? AND item_id = ? AND ate >= ? ORDER BY desde');
  // "O mesmo produto em outro mercado" parte do produto: itens dele -> vereditos desses itens -> fonte.
  // A ordem é fixada à mão (CROSS JOIN): deixado solto, o SQLite começava pelas fontes e varria
  // todos os vereditos de cada uma (medido: 8 ms por produto).
  const DO_PRODUTO = 'FROM itens i CROSS JOIN vereditos v INDEXED BY vereditos_item ON v.item_id = i.id CROSS JOIN fontes f ON f.id = v.fonte_id';

  /** Transforma uma linha do banco no cartão que a tela desenha. */
  function cartao(l) {
    const janela = 60;
    const ini = somaDias(l.dia, -janela);
    const base = diaNum(ini);
    // mini-série para o gráfico do cartão: [dia relativo, preço] a cada mudança
    const serie = [];
    for (const p of qSpark.all(l.fonte, l.item, ini)) {
      const a = Math.max(0, diaNum(p.desde) - base);
      const b = Math.max(0, diaNum(p.ate) - base);
      serie.push([a, b, r2(p.preco)]);
    }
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
    };
  }

  function filtro(o, ignorar) {
    const onde = ['f.praca = ?', 'f.ativa = 1'];
    const args = [o.praca];
    if (o.grupo === 'reduflacao') onde.push('v.reduflacao IS NOT NULL');
    else {
      onde.push('v.em_oferta = 1');
      if (o.grupo && GRUPOS[o.grupo] && ignorar !== 'grupo') { onde.push('v.grupo = ?'); args.push(o.grupo); }
    }
    if (o.mercado && MERCADOS[o.mercado] && ignorar !== 'mercado') { onde.push('f.mercado = ?'); args.push(o.mercado); }
    if (o.setor && NOME_SETOR[o.setor] && ignorar !== 'setor') { onde.push('i.setor = ?'); args.push(o.setor); }
    if (CIDADES[o.cidade] && ignorar !== 'cidade') onde.push(CIDADES[o.cidade]);
    return { onde: onde.join(' AND '), args };
  }

  const DE = 'FROM vereditos v JOIN fontes f ON f.id = v.fonte_id JOIN itens i ON i.id = v.item_id';

  function ofertas(o) {
    const tamanho = Math.min(Math.max(Number(o.tamanho) || 48, 1), 120);
    const pagina = Math.max(Number(o.pagina) || 1, 1);
    const { onde, args } = filtro(o);
    // Vendo só o que está mais barato em outro mercado, a pergunta é "onde a diferença é maior?"
    const melhores = !ORDENS[o.ordem] || o.ordem === 'melhores';
    const ordem = melhores && o.cidade === 'outro' ? '(1 - v.outro_preco / v.preco) DESC, v.preco DESC' : ORDENS[o.ordem] || ORDENS.melhores;
    const linhas = db.prepare(`SELECT ${CAMPOS} ${DE} WHERE ${onde} ORDER BY ${ordem} LIMIT ? OFFSET ?`).all(...args, tamanho, (pagina - 1) * tamanho);
    const total = db.prepare(`SELECT COUNT(*) AS n ${DE} WHERE ${onde}`).get(...args).n;

    // os números dos filtros só mudam com os filtros: as páginas seguintes da rolagem não recontam
    if (pagina > 1) return { total, pagina, tamanho, temMais: pagina * tamanho < total, itens: linhas.map((l) => cartao(l)), contagem: null };
    const conta = (coluna, ignorar) => {
      const f = filtro(o, ignorar);
      return Object.fromEntries(db.prepare(`SELECT ${coluna} AS k, COUNT(*) AS n ${DE} WHERE ${f.onde} GROUP BY ${coluna}`).all(...f.args).map((x) => [x.k, x.n]));
    };
    const semGrupo = { ...o, grupo: o.grupo === 'reduflacao' ? null : o.grupo };
    const porGrupo = (() => {
      const f = filtro(semGrupo, 'grupo');
      return Object.fromEntries(db.prepare(`SELECT v.grupo AS k, COUNT(*) AS n ${DE} WHERE ${f.onde} GROUP BY v.grupo`).all(...f.args).map((x) => [x.k, x.n]));
    })();
    const reduflacao = (() => {
      const f = filtro({ ...o, grupo: 'reduflacao' });
      return db.prepare(`SELECT COUNT(*) AS n ${DE} WHERE ${f.onde}`).get(...f.args).n;
    })();
    const cidade = (() => {
      const f = filtro(o, 'cidade');
      const c = db.prepare(`SELECT COALESCE(SUM(v.cidade = 1), 0) AS menor, COALESCE(SUM(v.cidade = -1), 0) AS outro ${DE} WHERE ${f.onde}`).get(...f.args);
      return { menor: c.menor, outro: c.outro };
    })();
    const contagem = { mercado: conta('f.mercado', 'mercado'), grupo: { ...porGrupo, reduflacao }, setor: conta('i.setor', 'setor'), cidade };

    return {
      total, pagina, tamanho, temMais: pagina * tamanho < total,
      itens: linhas.map((l) => cartao(l)),
      contagem,
    };
  }

  /** Cartões de uma lista de pares (fonte, item), na ordem dada. Usado pela busca. */
  function cartoes(pares, praca) {
    const q = db.prepare(`SELECT ${CAMPOS} ${DE} WHERE v.fonte_id = ? AND v.item_id = ?`);
    const out = [];
    for (const [fonte, item] of pares) {
      const l = q.get(fonte, item);
      if (l) out.push(cartao(l));
    }
    return out;
  }

  function produto(fonteId, itemId, praca) {
    const l = db.prepare(`SELECT ${CAMPOS}, i.categoria, i.familia, i.gram_total AS gramTotal, i.gram_un AS gramUn, i.visto_primeiro AS vistoPrimeiro,
        pr.ean, f.nome AS loja, f.primeira_coleta AS primeiraColeta, f.ultima_coleta AS ultimaColeta
      ${DE} JOIN produtos pr ON pr.id = i.produto_id WHERE v.fonte_id = ? AND v.item_id = ?`).get(fonteId, itemId);
    if (!l) return null;
    const qPeriodos = db.prepare(`SELECT desde, ate, preco, preco_de AS precoDe, anunciada, disponivel, origem
      FROM precos WHERE fonte_id = ? AND item_id = ? ORDER BY desde`);
    const limpa = (p) => ({ desde: p.desde, ate: p.ate, preco: r2(p.preco), precoDe: r2(p.precoDe), anunciada: Boolean(p.anunciada), disponivel: p.disponivel !== 0, antigo: p.origem === 'otimizador' });
    const periodos = qPeriodos.all(fonteId, itemId);
    const embalagens = db.prepare('SELECT dia, nome, gram_total AS total, gram_un AS un FROM embalagens WHERE item_id = ? ORDER BY dia').all(itemId);
    const v = avaliar(periodos.filter((p) => p.ate >= somaDias(l.dia, -400)), l.dia);

    // o mesmo produto (mesmo código de barras) nos outros mercados da praça
    const irmaos = db.prepare(`SELECT ${CAMPOS}, f.nome AS loja, i.gram_total AS gramTotal, i.gram_un AS gramUn ${DO_PRODUTO}
      WHERE i.produto_id = ? AND f.praca = ? AND f.ativa = 1 AND NOT (v.fonte_id = ? AND v.item_id = ?)`).all(l.produto, praca, fonteId, itemId);
    const mercados = [{ ...l, atual: true }, ...irmaos].map((m) => ({
      fonte: m.fonte, item: m.item, mercado: m.mercado, mercadoNome: MERCADOS[m.mercado].nome, loja: m.loja, atual: Boolean(m.atual),
      // mesmo código de barras, mas outra embalagem (caixa fechada, cadastro trocado): não entra na comparação
      comparavel: Boolean(m.atual) || comparavel(l, m), nome: m.nome,
      preco: r2(m.preco), precoDe: r2(m.precoDe), codigo: m.codigo, grupo: m.grupo, rotulo: ROTULOS[m.codigo], emOferta: Boolean(m.emOferta),
      disponivel: Boolean(m.disponivel), visto: m.visto, link: m.link, selo: m.selo,
      unit: m.unit ? { valor: r2(m.unit), un: m.unitUn } : null,
      periodos: (m.atual ? periodos : qPeriodos.all(m.fonte, m.item)).map(limpa),
    })).sort((a, b) => ORDEM.indexOf(a.mercado) - ORDEM.indexOf(b.mercado));

    // outros tamanhos do mesmo produto, no mesmo mercado
    const tamanhos = db.prepare(`SELECT ${CAMPOS} ${DE} WHERE f.id = ? AND i.familia = ? AND i.id != ? AND v.disponivel = 1 ORDER BY v.preco LIMIT 6`)
      .all(fonteId, l.familia, itemId)
      .map((t) => ({ fonte: t.fonte, item: t.item, nome: t.nome, preco: r2(t.preco), unit: t.unit ? { valor: r2(t.unit), un: t.unitUn } : null, emOferta: Boolean(t.emOferta) }));

    return {
      ...cartao(l),
      categoria: l.categoria, ean: l.ean, loja: l.loja, mercadoNome: MERCADOS[l.mercado].nome,
      comoAnuncia: MERCADOS[l.mercado].comoAnuncia,
      primeiraColeta: l.primeiraColeta, ultimaColeta: l.ultimaColeta, vistoPrimeiro: l.vistoPrimeiro,
      fatos: v ? {
        inicioPreco: v.inicioPreco, inicioOferta: v.inicioOferta, precoAnterior: r2(v.precoAnterior), inicioPrecoAnterior: v.inicioPrecoAnterior,
        precoAntesDaAlta: r2(v.precoAntesDaAlta), deNuncaCobrado: v.deNuncaCobrado, deInicial: r2(v.deInicial),
      } : null,
      eventos: eventos(periodos, embalagens),
      embalagens, mercados, tamanhos,
    };
  }

  function resumo(praca) {
    const fontes = fontesAtivas(db, praca);
    const porGrupo = Object.fromEntries(db.prepare(`SELECT v.grupo AS k, COUNT(*) AS n ${DE} WHERE f.praca = ? AND f.ativa = 1 AND v.em_oferta = 1 GROUP BY v.grupo`).all(praca).map((x) => [x.k, x.n]));
    const produtos = db.prepare(`SELECT COUNT(*) AS n ${DE} WHERE f.praca = ? AND f.ativa = 1`).get(praca).n;
    const inicio = fontes.map((f) => f.primeira_coleta).filter(Boolean).sort()[0] || null;
    const ultima = fontes.map((f) => f.ultima_coleta).filter(Boolean).sort().pop() || null;
    const ofertas = Object.values(porGrupo).reduce((a, b) => a + b, 0);
    return {
      produtos, ofertas, porGrupo, inicio, ultima,
      cidade: resumoDaCidade(db, praca),
      diasDeHistorico: inicio && ultima ? diaNum(ultima) - diaNum(inicio) + 1 : 0,
      fontes: fontes.map(descreverFonte),
    };
  }

  return { ofertas, cartoes, produto, resumo, cartao };
}
