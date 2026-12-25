// As farmácias: como cada site vira registro da Lupa (com recortes do que eles devolvem de verdade).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { porQuantidade } from '../src/mercados/promocao.js';
import { executarVitrine, lerMapa, perguntar, planejarVitrine } from '../src/mercados/vitrine.js';
import * as drogariasp from '../src/mercados/drogariasp.js';
import * as rosario from '../src/mercados/rosario.js';
import * as nissei from '../src/mercados/nissei.js';
import { doTipo, lerTipo, tipoDe } from '../src/mercados/index.js';
import { hojeSP, somaDias } from '../src/tempo.js';

const perto = (a, b) => assert.ok(Math.abs(a - b) < 0.006, `${a} x ${b}`);

test('tipos: cada rede é mercado ou farmácia; o que vier errado de fora vira mercado', () => {
  assert.equal(tipoDe('savegnago'), 'mercado');
  assert.equal(tipoDe('drogariasp'), 'farmacia');
  assert.equal(tipoDe('desconhecida'), 'mercado');
  assert.ok(doTipo('mercado').includes('americanas') && !doTipo('mercado').includes('drogariasp'));
  assert.ok(doTipo('farmacia').includes('drogariasp') && !doTipo('farmacia').includes('savegnago'));
  assert.equal(lerTipo('farmacia'), 'farmacia');
  assert.equal(lerTipo('__proto__'), 'mercado');
});

test('promoção por quantidade: quanto sai cada um', () => {
  const p = porQuantidade('LEVE 3 PAGUE 2', 22.59);
  assert.equal(p.qtd, 3);
  assert.equal(p.selo, 'Leve 3, pague 2');
  perto(p.preco, 15.06);
  perto(porQuantidade('50% OFF NA 2° UNIDADE', 5.99).preco, 4.49);
  perto(porQuantidade('80% OFF NA 4º UNIDADE', 17.64).preco, 14.11);
  assert.equal(porQuantidade('50% OFF NA 2º UNIDADE', 10).selo, '50% na 2ª unidade');
  assert.equal(porQuantidade('FRETE GRÁTIS', 10), null);
  assert.equal(porQuantidade('LEVE 2 PAGUE 2', 10), null);
});

// ---------- Drogaria São Paulo ----------

const dsp = (extra = {}, oferta = {}) => ({
  productId: '314625', productName: 'Rosuvastatina Cálcica 20mg Genérico EMS 30 Comprimidos Revestidos', brand: 'EMS',
  link: '/rosuvastatina-calcica-20mg-generico-30-comprimidos-revestidos/p', categories: ['/Medicamentos/'],
  properties: [{ name: 'Princípio Ativo', values: ['Com Rosuvastatina Cálcica'] }],
  items: [{
    ean: '7896004728858', images: [{ imageUrl: 'https://drogariasp.vtexassets.com/arquivos/ids/957751/x.jpg?v=1' }],
    sellers: [{ sellerId: '1', sellerDefault: true, commertialOffer: { Price: 22.59, ListPrice: 211.85, AvailableQuantity: 10000, teasers: [{ name: 'LEVE 3 PAGUE 2 ' }], ...oferta } }],
  }],
  ...extra,
});

test('Drogaria São Paulo: remédio arquivado pelo princípio ativo, com o preço por quantidade', () => {
  const r = drogariasp.mapear(dsp());
  assert.equal(r.idExterno, '314625');
  assert.equal(r.ean, '7896004728858');
  assert.equal(r.categoria, 'Medicamentos > Rosuvastatina Cálcica');
  assert.equal(r.preco, 22.59);
  assert.equal(r.precoDe, 211.85);
  assert.equal(r.selo, 'Leve 3, pague 2');
  assert.equal(r.qtdAtacado, 3);
  perto(r.precoAtacado, 15.06);
  assert.equal(r.link, 'https://www.drogariasaopaulo.com.br/rosuvastatina-calcica-20mg-generico-30-comprimidos-revestidos/p');

  const composto = drogariasp.mapear(dsp({ categories: ['/Remédios/'], properties: [{ name: 'Princípio Ativo', values: ['Com Dipirona', 'Com Citrato De Orfenadrina', 'Com Cafeína'] }] }));
  assert.equal(composto.categoria, 'Medicamentos > Cafeína + Citrato de Orfenadrina + Dipirona');
  assert.equal(drogariasp.mapear(dsp({ properties: [] })).categoria, 'Medicamentos > Outros medicamentos');
});

test('Drogaria São Paulo: 9999876 quer dizer "sem preço de lista", e não um desconto de 100%', () => {
  const p = dsp();
  p.items[0].sellers[0].commertialOffer.ListPrice = 9999876;
  const r = drogariasp.mapear(p);
  assert.deepEqual([r.preco, r.precoDe, r.anunciada], [22.59, null, false]);
});

test('Drogaria São Paulo: departamento vira setor; lojista parceiro e falta de estoque ficam de fora', () => {
  assert.equal(drogariasp.mapear(dsp({ categories: ['/Tinta de Cabelo/'] })).categoria, 'Cabelos > Tinta de Cabelo');
  assert.equal(drogariasp.mapear(dsp({ categories: ['/Fraldas/'] })).categoria, 'Mãe e bebê > Fraldas');
  assert.equal(drogariasp.mapear(dsp({ categories: ['/Perfume/'] })).categoria, 'Outros > Perfume');
  assert.equal(drogariasp.mapear(dsp({}, { AvailableQuantity: 0 })), null);
  const parceiro = dsp();
  parceiro.items[0].sellers[0].sellerId = 'lojista99';
  assert.equal(drogariasp.mapear(parceiro), null);
});

test('Drogaria São Paulo: remédios vão por faixa de preço (a VTEX para em 5.000 por consulta)', () => {
  const t = drogariasp.planejar();
  assert.equal(new Set(t.map((x) => x.chave)).size, t.length, 'chaves não se repetem');
  assert.ok(t[0].dados.caminho.startsWith('category-1/medicamentos/price/0:'), 'remédio primeiro');
  assert.equal(t.filter((x) => x.dados.caminho.startsWith('category-1/medicamentos')).length, 5);
  assert.ok(t.every((x) => x.tipo !== 'departamento'), 'nenhuma tarefa cai na divisão por subcategoria');
});

// ---------- sites em que o preço vem à parte (Rosário e Nissei) ----------

const cartaoRosario = (id, nome, ean) => `<div data-target="pesquisa-produto-linear" data-cd-produto="${id}">
  <a href="/x-${id}"><script src="/a.js"></script><img loading="lazy" class="w" src="https://storage.googleapis.com/retailon-publico/rosario/produto/${ean}_0_200x200.webp" alt="Imagem">
  <span class="min-h" data-target="nome-produto">
     ${nome}
  </span></a></div>`;

test('Rosário: lê os cartões e pula o molde em JavaScript', () => {
  const html = 'x<div data-target="pesquisa-produto-linear" data-cd-produto="${produto_id}"><a href="/${url}"></a></div>'
    + cartaoRosario(36192, 'Polivitam&#xED;nico Complexo B &amp; C 20 Comprimidos', '7896004772325') + cartaoRosario(38369, 'Lavitan A-Z', '7897947606517');
  const c = rosario.lerCartoes(html);
  assert.equal(c.length, 2);
  assert.deepEqual(c[0], {
    idExterno: '36192', nome: 'Polivitamínico Complexo B & C 20 Comprimidos', link: 'https://www.farmaciarosario.com.br/x-36192',
    imagem: 'https://storage.googleapis.com/retailon-publico/rosario/produto/7896004772325_0_200x200.webp',
  });
});

test('Rosário: preço, código de barras e categoria; convênio e preço por quantidade não contam', () => {
  const p = { vlr_inicial: 33.48, vlr_final: 30.13, nm_trilha: 'simples', qtd_inicial: null, is_disponivel: true, is_estoque: true, ean: '7891142201638', marca_nome: 'ALIVIUM', categorial_url: 'medicamentos/dores-e-contusoes/analgesicos-e-antitermicos' };
  assert.deepEqual(rosario.lerPreco([{ ...p, nm_trilha: 'pbm', vlr_final: 9 }, { ...p, qtd_inicial: 3, vlr_final: 20 }, p]), {
    preco: 30.13, precoDe: 33.48, anunciada: true, disponivel: true, ean: '7891142201638', marca: 'ALIVIUM', categoria: 'Medicamentos > Analgésicos e antitérmicos',
  });
  assert.equal(rosario.lerPreco([{ ...p, vlr_inicial: 30.13 }]).anunciada, false);
  assert.equal(rosario.lerPreco([{ ...p, is_estoque: false }]).disponivel, false);
  assert.equal(rosario.lerPreco([]), null);
  assert.equal(rosario.categoriaDe('medicamentos/vitaminas/vitamina-d'), 'Vitaminas e suplementos > Vitamina D');
  assert.equal(rosario.categoriaDe('cuidados-pessoais/repelentes/spray'), 'Curativos e aparelhos > Repelentes');
  assert.equal(rosario.categoriaDe('conveniencia/vestuario/chinelos'), 'Outros > Chinelos');
});

test('vitrine: na primeira coleta lê o catálogo todo; depois, preço de tudo e um sétimo das categorias por dia', () => {
  const categorias = Array.from({ length: 20 }, (_, i) => ({ caminho: `medicamentos/c${i}`, nome: 'Medicamentos' }));
  const primeira = planejarVitrine({ primeira_coleta: null }, categorias);
  assert.equal(primeira.length, 20);
  assert.ok(primeira.every((t) => t.tipo === 'lista'));
  const depois = planejarVitrine({ primeira_coleta: '2026-12-24' }, categorias);
  assert.equal(depois[0].tipo, 'precos');
  assert.equal(depois.length - 1, 3);
});

test('vitrine: o rodízio começa pelas categorias que estão há mais tempo sem leitura', () => {
  const categorias = Array.from({ length: 14 }, (_, i) => ({ caminho: `c${i}`, nome: 'Medicamentos' }));
  const daVez = (tentadas) => planejarVitrine({ primeira_coleta: '2026-12-24' }, categorias, new Map(Object.entries(tentadas).map(([c, dia]) => [`lista:${c}`, dia])))
    .slice(1).map((t) => t.dados.caminho);
  const todas = Object.fromEntries(categorias.map((c) => [c.caminho, '2026-12-24 feita']));
  assert.deepEqual(daVez(todas), ['c0', 'c1'], 'empatadas: vale a ordem do catálogo');
  assert.deepEqual(daVez({ ...todas, c0: '2026-12-25 feita', c1: '2026-12-25 feita' }), ['c2', 'c3']);
  assert.deepEqual(daVez({ ...todas, c9: undefined, c12: '2026-12-24' }), ['c9', 'c12'], 'primeiro a que nunca teve vez, depois a que falhou');
});

test('vitrine: loja parada há mais de nove dias volta lendo o catálogo todo', () => {
  const categorias = Array.from({ length: 20 }, (_, i) => ({ caminho: `medicamentos/c${i}`, nome: 'Medicamentos' }));
  const parada = (dias) => planejarVitrine({ primeira_coleta: '2026-12-24', ultima_coleta: somaDias(hojeSP(), -dias) }, categorias);
  assert.equal(parada(9)[0].tipo, 'precos');
  assert.equal(parada(10).length, 20);
  assert.ok(parada(10).every((t) => t.tipo === 'lista'));
});

const conhecido = (id, extra = {}) => ({ id, idExterno: `p${id}`, nome: `Produto ${id}`, marca: 'M', categoria: 'Medicamentos > X', link: 'l', imagem: null, ean: null, disponivel: 1, ...extra });
const preco = (v, disponivel = true) => ({ preco: v, precoDe: null, anunciada: false, disponivel, ean: '7890000000017', marca: null });

test('vitrine: atualiza o preço do que já conhece, guarda onde parou e anota uma vez só o que acabou', async () => {
  const itens = [conhecido(1), conhecido(2), conhecido(3, { disponivel: 0 }), conhecido(4)];
  const gravados = [];
  const site = {
    porPedido: 2,
    precos: async (ids) => new Map(ids.map((id) => [id, { p1: preco(10), p2: preco(20, false), p3: preco(30, false), p4: null }[id]])),
  };
  const o = { aoLote: async (r) => { gravados.push(...r); }, conhecidos: async (depois, n) => itens.filter((i) => i.id > depois).slice(0, n) };
  const tarefa = { tipo: 'precos', dados: null };
  let r = await executarVitrine(site, tarefa, null, { ...o, prazo: 0 });
  assert.deepEqual(r.cursor, { depois: 2, inicio: 0 }, 'o prazo acabou: continua do produto 2');
  r = await executarVitrine(site, tarefa, r.cursor, { ...o, prazo: Date.now() + 60_000 });
  assert.equal(r.cursor, null);
  assert.deepEqual(gravados.map((g) => [g.idExterno, g.preco, g.disponivel]), [['p1', 10, true], ['p2', 20, false]], 'p3 já estava em falta; p4 saiu do site');
  assert.equal(gravados[0].marca, 'M', 'o que o preço não informa continua valendo o que já se sabia');
  assert.equal(gravados[0].ean, '7890000000017');
  assert.ok(!('id' in gravados[0]));
});

test('vitrine: a pergunta dos preços dá a volta na lista; se o site falha no meio, guarda o ponto', async () => {
  const itens = [1, 2, 3, 4, 5].map((id) => conhecido(id));
  let pedidos = [], aceita = Infinity;
  const site = { porPedido: 2, precos: async (ids) => {
    if (aceita-- <= 0) throw new Error('HTTP 403');
    pedidos.push(ids.join(' '));
    return new Map(ids.map((id) => [id, preco(5)]));
  } };
  const o = { aoLote: async () => {}, conhecidos: async (depois, n) => itens.filter((i) => i.id > depois).slice(0, n), prazo: Infinity };
  const perguntarDe = (cursor) => executarVitrine(site, { tipo: 'precos', dados: null }, cursor, o);
  assert.equal((await perguntarDe({ depois: 3, inicio: 3 })).cursor, null);
  assert.deepEqual(pedidos, ['p4 p5', 'p1 p2', 'p3'], 'cada produto uma vez só');
  pedidos = [];
  aceita = 1;
  assert.deepEqual(await perguntarDe({ depois: 3, inicio: 3 }), { cursor: { depois: 0, inicio: 3 }, paginas: 1, erros: 0 }, 'chegou ao fim: falta do começo até o 3');
  await assert.rejects(perguntarDe({ depois: 0, inicio: 3 }), /403/, 'sem nada lido, é a tarefa que falhou');
});

test('vitrine: sem o mapa de categorias, valem as que já foram lidas', async () => {
  let recusa = false;
  const servidor = http.createServer((req, res) => {
    if (recusa) res.statusCode = 403;
    res.end('<loc>https://x/categorias/medicamentos/dor</loc><loc>https://x/categorias/medicamentos/dor/</loc><loc>https://x/marcas/y</loc>');
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const mapa = (tentadas) => lerMapa(`http://127.0.0.1:${servidor.address().port}`, /\/categorias\/([a-z0-9/-]+?)\/?<\/loc>/g, tentadas);
  const tentadas = new Map([['precos', '2026-12-24 feita'], ['lista:medicamentos/gripe', '2026-12-24 feita']]);
  try {
    assert.deepEqual(await mapa(tentadas), ['medicamentos/dor']);
    recusa = true;
    assert.deepEqual(await mapa(tentadas), ['medicamentos/gripe']);
    await assert.rejects(mapa(), /403/, 'na primeira coleta não há o que pôr no lugar');
  } finally {
    servidor.close();
  }
});

test('vitrine: a lista grava só o que está à venda e segue página a página', async () => {
  const paginas = [{ produtos: [{ idExterno: 'a', nome: 'A', link: 'l' }, { idExterno: 'b', nome: 'B', link: 'l' }], cursor: { pagina: 2 } }, { produtos: [{ idExterno: 'c', nome: 'C', link: 'l' }], cursor: null }];
  const gravados = [];
  const site = { porPedido: 100, precos: async (ids) => new Map(ids.map((id) => [id, preco(5, id !== 'b')])), lerLista: async (caminho, cursor) => paginas[(cursor?.pagina ?? 1) - 1] };
  const o = { aoLote: async (r) => { gravados.push(...r); } };
  const tarefa = { tipo: 'lista', dados: { caminho: 'medicamentos/x' } };
  let r = await executarVitrine(site, tarefa, null, { ...o, prazo: 0 });
  assert.equal(r.cursor.pagina, 2);
  r = await executarVitrine(site, tarefa, r.cursor, { ...o, prazo: 0 });
  assert.equal(r.cursor, null);
  assert.deepEqual(gravados.map((g) => g.idExterno), ['a', 'c']);
});

test('vitrine: site que repete a última página para sempre não prende a coleta', async () => {
  let lidas = 0;
  const site = { porPedido: 100, precos: async (ids) => new Map(ids.map((id) => [id, preco(5)])),
    lerLista: async (caminho, cursor) => {
      const pagina = cursor?.pagina ?? 1;
      if (++lidas > 20) throw new Error('não parou');
      return { produtos: [{ idExterno: `p${Math.min(pagina, 3)}`, nome: 'P', link: 'l' }], cursor: { pagina: pagina + 1 } };
    } };
  const gravados = [];
  const r = await executarVitrine(site, { tipo: 'lista', dados: { caminho: 'x' } }, null, { prazo: Infinity, aoLote: async (ls) => { gravados.push(...ls); } });
  assert.equal(r.cursor, null);
  assert.deepEqual(gravados.map((g) => g.idExterno), ['p1', 'p2', 'p3']);
});

test('vitrine: o token da página acompanha o pedido de preço; recusado, abre outra visita', async () => {
  let visitas = 0;
  const servidor = http.createServer((req, res) => {
    if (req.method === 'GET') { visitas++; res.setHeader('Set-Cookie', `csrftoken=t${visitas}; Path=/`); res.end('<html>'); return; }
    if (req.headers['x-csrftoken'] !== 't2' || req.headers.cookie !== 'csrftoken=t2') { res.statusCode = 403; res.end('csrf'); return; }
    res.end('{"ok":true}');
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  try {
    assert.deepEqual(await perguntar({ base, entrada: '/categorias/x', caminho: '/preco', corpo: () => ({}) }), { ok: true });
    assert.equal(visitas, 2);
  } finally {
    servidor.close();
  }
});

const cartaoNissei = (id, nome) => `<div class="produto p-2" data-produto_id="${id}"><a href="/p-${id}" class="img-produt-style">
  <img src="https://www.farmaciasnissei.com.br/media/icone/correto-vetor.svg">
  <img class="imagem-produto" src="https://www.farmaciasnissei.com.br/media/produtos/Novo Projeto (${id}).webp"></a>
  <span data-target="nome_produto" class="x">${nome}</span></div>`;

test('Nissei: cada produto uma vez só, com a categoria do menu e a última página', () => {
  const html = `<a href="/categorias/medicamentos/calmante">Calmante</a><a href="/categorias/medicamentos/anti-histaminico">Anti-histamínico</a>
    ${cartaoNissei(1172, 'Loratadina 10mg 12 Comprimidos')}${cartaoNissei(1172, 'Loratadina 10mg 12 Comprimidos')}${cartaoNissei(9, 'Polaramine')}
    <a id="next-page-top" href="?pagina=6"></a><a id="next-total-top" class="x" href="?pagina=5"></a><a data-pagina="1" href="?pagina=1">1</a><a data-pagina="2" href="?pagina=2">2</a>`;
  const { produtos, ultima } = nissei.lerPagina(html, 'medicamentos/anti-histaminico');
  assert.equal(ultima, 5, 'quem diz é o botão "fim": o de "próxima" aponta para uma página que não existe');
  assert.equal(produtos.length, 2);
  assert.deepEqual(produtos[0], {
    idExterno: '1172', nome: 'Loratadina 10mg 12 Comprimidos', link: 'https://www.farmaciasnissei.com.br/p-1172',
    imagem: 'https://www.farmaciasnissei.com.br/media/produtos/Novo%20Projeto%20(1172).webp', categoria: 'Medicamentos > Anti-histamínico',
  });
});

test('Nissei: a página "emagrecedores", dentro de vitaminas, é a dos remédios controlados', () => {
  const categoria = (caminho) => nissei.lerPagina(cartaoNissei(1, 'Ritalina 10mg 30 Comprimidos'), caminho).produtos[0].categoria;
  assert.equal(categoria('medicamentos/vitaminas-e-minerais/emagrecedores'), 'Medicamentos');
  assert.equal(categoria('medicamentos/vitaminas-e-minerais/vitamina-c'), 'Vitaminas e suplementos');
});

test('Nissei: preço de quem leva um; o de quantidade vai à parte e o do clube não conta', () => {
  const p = (publico) => nissei.lerPreco({ publico: { is_disponivel: true, qtd_ini_desc: null, qtd_fim_desc: null, ...publico }, clube: { valor_fim: '1.00' } });
  assert.deepEqual(p({ valor_ini: '33.98', valor_fim: '26.90', referencia: '26.90', tipo_desc: 'comumValor', qtd_ini_desc: 1 }), {
    preco: 26.9, precoDe: 33.98, anunciada: true, disponivel: true, selo: null, precoAtacado: null, qtdAtacado: null,
  });
  assert.equal(p({ valor_ini: '26.90', valor_fim: '26.90', tipo_desc: null }).anunciada, false);
  const leve2 = p({ valor_ini: '12.85', valor_fim: '10.95', referencia: '10.95', tipo_desc: 'leve0Valor', qtd_ini_desc: 2 });
  assert.deepEqual([leve2.preco, leve2.anunciada, leve2.precoAtacado, leve2.qtdAtacado, leve2.selo], [12.85, false, 10.95, 2, 'Leve 2']);
  const leve4 = p({ valor_ini: '2.60', valor_fim: '0.00', referencia: '1.95', tipo_desc: 'leve0Pague0', qtd_ini_desc: 3, qtd_fim_desc: 4 });
  assert.deepEqual([leve4.preco, leve4.precoAtacado, leve4.qtdAtacado, leve4.selo], [2.6, 1.95, 4, 'Leve 4, pague 3']);
  const leve2pague1 = p({ valor_ini: '16.89', valor_fim: '0.00', referencia: '11.475', tipo_desc: 'leve0Pague0', qtd_ini_desc: 1, qtd_fim_desc: 2 });
  assert.equal(leve2pague1.precoAtacado, 8.45, 'a referência era a de outro produto da mesma campanha');
  assert.equal(p({ valor_ini: '0.00', valor_fim: '0.00' }), null);
  assert.equal(nissei.lerPreco(undefined), null);
});

const paginaNissei = (id, gtin) => `<h1>Produto</h1><script type="application/ld+json">
    { "@context": "https://schema.org/", "@type": "Product", "name": "Produto ${id}", ${gtin === undefined ? '' : `"gtin": "${gtin}",`}
      "brand": { "@type": "Brand", "name": "LUFTA " }, "sku": "${id}", "offers": { "@type": "Offer", "sku": "${id}", "price": "5.90" } }</script>`;

test('Nissei: o código de barras sai da página do próprio produto', () => {
  assert.equal(nissei.lerCodigo(paginaNissei(29358, '07891035650130'), '29358'), '7891035650130', 'o zero à esquerda é do formato de 14 dígitos');
  assert.equal(nissei.lerCodigo(paginaNissei(1, '7891035650130'), '1'), '7891035650130');
  assert.equal(nissei.lerCodigo(paginaNissei(1, '17891035650137'), '1'), '17891035650137', 'caixa com vários: 14 dígitos de verdade');
  assert.equal(nissei.lerCodigo(paginaNissei(29358, '07891035650130'), '1'), undefined, 'a página é de outro produto');
  assert.equal(nissei.lerCodigo(paginaNissei(1, ''), '1'), null);
  assert.equal(nissei.lerCodigo(paginaNissei(1), '1'), null);
  assert.equal(nissei.lerCodigo('<html>fora do ar</html>', '1'), undefined);
});

test('Nissei: abre as páginas da fila, continua de onde parou e desiste se o site falhar seguido', async () => {
  const servidor = http.createServer((req, res) => {
    const id = req.url.slice(3);
    if (id === '2') { res.statusCode = 404; res.end(); return; }
    res.end(paginaNissei(id, id === '3' ? '' : `0789000000001${id}`));
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const guardados = [];
  const o = { semCodigo: async () => [1, 2, 3].map((id) => ({ id, idExterno: String(id), link: `${base}/p-${id}` })), guardarCodigo: async (id, ean, falhou) => { guardados.push([id, ean, falhou]); } };
  const tarefa = { tipo: 'codigos', dados: null };
  try {
    let r = await nissei.executar({}, tarefa, null, { ...o, prazo: 0 });
    assert.deepEqual([r.cursor.fila.map((x) => x.id), r.paginas], [[2, 3], 1]);
    r = await nissei.executar({}, tarefa, r.cursor, { ...o, semCodigo: () => assert.fail('a fila do dia já existe'), prazo: Infinity });
    assert.equal(r.cursor, null);
    assert.deepEqual(guardados, [[1, '7890000000011', false], [2, null, false], [3, null, false]], 'página que sumiu ou sem código é anotada, para não voltar amanhã');
    guardados.length = 0;
    r = await nissei.executar({}, tarefa, { fila: [7, 8, 9, 6].map((id) => ({ id, idExterno: `outro${id}`, link: `${base}/p-${id}` })) }, { ...o, prazo: Infinity });
    assert.deepEqual([r.cursor, guardados], [null, [[7, null, true], [8, null, true], [9, null, true]]], 'aviso de manutenção no lugar da página também é falha');
  } finally {
    servidor.close();
  }
  guardados.length = 0;
  const fora = Array.from({ length: 5 }, (_, i) => ({ id: i, idExterno: String(i), link: 'http://127.0.0.1:1/p' }));
  const r = await nissei.executar({}, tarefa, { fila: fora }, { ...o, prazo: Infinity });
  assert.deepEqual([r.cursor, r.erros, guardados], [null, 0, [[0, null, true], [1, null, true], [2, null, true]]], 'três falhas seguidas: o site está fora, o resto fica para amanhã');
});

test('Nissei: lê as pontas da árvore de categorias', () => {
  assert.deepEqual(nissei.pontas(['a', 'a/x', 'a/x/1', 'a/x/2', 'a/y', 'a/z', 'a/z/so-uma']), ['a/x/1', 'a/x/2', 'a/y', 'a/z'],
    'com uma subcategoria só, a lista completa é a de cima');
});
