// Lupa: a ficha de um produto (linha do tempo, por que o veredito, o mesmo produto nas outras lojas).
// Para quem está na loja com o produto na mão ela vem em outra ordem: o histórico, os similares mais baratos, as outras lojas.

import { $, h, por, icone, brl, pct, pctDesconto, plural, diaNum, diaCurto, diaComAno, quando, nomeMercado, noMercado, doMercado, oMercado, maiuscula, rotulos, fecharFora, SEGURA } from './util.js';
import { api } from './api.js';
import { dizDe, tipoAtual } from './modo.js';
import { OUTRA, ondeEsta } from './escanear.js';
import { carimbo, mercadoEl, precoEl, unidade, fraseCidade, precoNutri, detalheNutri, contaNutri } from './cartao.js';
import { criarGrafico } from './grafico.js';

/**
 * @param {object} o
 * @param {(fonte:number, item:number) => void} o.aoTrocar outro produto no lugar deste
 * @param {(c:{fonte:number, item:number}, em?:string) => void} o.aoAbrir outro produto por cima deste: voltar traz este de volta
 * @param {() => boolean} o.aoVoltar volta ao produto de baixo, se há um
 * @param {(p:object) => void} o.aoTrocarLoja a pessoa quer dizer de novo em que loja está
 * @param {() => void} o.aoEscanear ler o código de outro produto
 */
export function criarFicha({ aoFechar, aoTrocar, aoAbrir, aoVoltar, estado, aoAdicionar, noCarrinho, aoVerCarrinho, aoTrocarLoja, aoEscanear }) {
  const dlg = $('#ficha');
  const corpo = $('#ficha-corpo');
  const barra = $('#ficha-barra');
  let em = ''; // a loja em que a pessoa está, com o produto na mão (ou OUTRA); '' na ficha comum
  let grafico = null;
  let pedido = null;
  let atual = null;
  let calado = false;

  const data = (d) => (d.slice(0, 4) === estado().hoje.slice(0, 4) ? diaCurto(d) : diaComAno(d));

  dlg.addEventListener('close', () => {
    pedido?.abort();
    grafico?.destruir();
    grafico = null;
    atual = null;
    document.documentElement.classList.remove('com-ficha');
    if (!calado) aoFechar();
    calado = false;
  });
  fecharFora(dlg);
  $('#ficha-fechar').addEventListener('click', () => dlg.close());
  $('#ficha-voltar').addEventListener('click', () => aoVoltar());
  // Esc no teclado e o gesto de voltar do Android: um produto por vez
  dlg.addEventListener('cancel', (ev) => { if (ev.target === dlg && aoVoltar()) ev.preventDefault(); });

  function foto(img, lado, classe = 'f-foto') {
    return h('div', { class: classe }, img
      ? h('img', { src: img, alt: '', width: lado, height: lado, decoding: 'async', referrerpolicy: 'no-referrer' })
      : icone('etiqueta', 'sem-foto'));
  }

  // a comparação com as outras lojas, logo abaixo do veredito
  function cidade(p) {
    const f = fraseCidade(p, { longa: true });
    if (!f) return null;
    return h('p', { class: 'f-cidade', 'data-tom': f.tom }, icone(f.tom === 'bom' ? 'medalha' : 'troca'),
      h('span', null, h('b', null, f.destaque), f.resto),
      h('button', { type: 'button', onclick: () => aoTrocar(p.outro.fonte, p.outro.item) }, `Ver ${noMercado(p.outro.mercado)}`));
  }

  /** Os botões do carrinho: põe um e, depois, mostra quantos há. */
  function comprar(p, { curto = false } = {}) {
    let livre = 0; // o segundo clique de um clique duplo não abre o carrinho
    const botao = h('button', { class: `botao${curto ? ' claro' : ''}`, type: 'button' });
    const mais = h('button', { class: 'botao claro pouco', type: 'button', title: 'Mais um' });
    const pintar = (n) => {
      botao.textContent = curto ? (n ? '✓ Ver carrinho' : '+ Carrinho') : n ? '✓ No carrinho · ver' : '+ Adicionar ao carrinho';
      botao.onclick = () => {
        if (performance.now() < livre) return;
        if (n) { aoVerCarrinho?.(); return; }
        livre = performance.now() + SEGURA;
        pintar(aoAdicionar(p));
      };
      mais.hidden = !n;
      mais.textContent = n > 1 ? `+1 (${n})` : '+1';
      mais.setAttribute('aria-label', `Adicionar mais um: ${n} no carrinho`);
    };
    mais.addEventListener('click', () => pintar(aoAdicionar(p)));
    pintar(noCarrinho?.(p) ?? 0);
    return [botao, mais];
  }

  function topo(p, completo) {
    const de = p.precoDe && p.precoDe > p.preco + 0.004 ? h('s', { class: 'de num' }, brl(p.precoDe)) : null;
    const extras = [];
    if (completo) {
      if (aoAdicionar && p.disponivel) extras.push(...comprar(p));
      if (p.link) extras.push(h('a', { class: 'botao claro', href: p.link, target: '_blank', rel: 'noopener noreferrer' }, `Ver no site ${doMercado(p.mercado)}`, icone('seta')));
      extras.push(h('span', null, p.disponivel ? `visto ${quando(p.visto, estado().hoje)}` : `sem estoque (visto ${quando(p.visto, estado().hoje)})`));
      const un = unidade(p.unit);
      if (un) extras.push(h('span', { class: 'num' }, un));
      if (p.atacado) extras.push(h('span', { class: 'num' }, `${brl(p.atacado.preco)} levando ${p.atacado.qtd}`));
      if (p.selo) extras.push(h('span', null, p.selo));
    }
    return h('header', { class: 'f-topo' },
      foto(p.img, 128),
      h('div', null,
        h('div', { class: 'f-onde' }, mercadoEl(p.mercado), p.loja ? h('span', null, p.loja) : null),
        h('h2', { class: 'f-nome', id: 'ficha-nome' }, p.nome),
        h('div', { class: 'f-precos' }, precoEl(p.preco), de, carimbo(p, { grande: true })),
        p.nutri ? h('p', { class: 'f-nutri num' }, h('b', null, precoNutri(p.nutri)), ` · ${detalheNutri(p.nutri)}`, h('small', null, contaNutri(p.nutri))) : null,
        h('p', { class: 'f-veredito' }, p.resumo || '',
          p.preliminar ? h('small', null, `Veredito preliminar: ${plural(p.diasHist, 'dia', 'dias')} de histórico. Fica firme com 14 dias.`) : null,
          p.codigo === 'sem-historico' ? h('small', null, 'Para dizer se é oferta de verdade a Lupa compara com o preço que o produto costuma ter aqui. Com 5 dias de coleta sai um veredito preliminar; com 14, o firme.') : null),
        cidade(p),
        extras.length ? h('div', { class: 'f-acoes' }, extras) : null));
  }

  function reduflacao(r) {
    if (!r) return null;
    let texto;
    if (r.tipo === 'substituto') {
      texto = `Esta embalagem de ${r.para.rotulo} entrou no lugar da de ${r.de.rotulo} em ${data(r.dia)}. `
        + `Ficou ${pct(r.variacao)} menor e, por ${r.para.un === 'ml' ? 'litro' : r.para.un === 'g' ? 'quilo' : 'unidade'}, ${pct(r.altaPorUnidade)} mais cara.`;
    } else {
      texto = `A embalagem encolheu ${pct(r.variacao)} em ${data(r.dia)}: de ${r.de.rotulo} para ${r.para.rotulo}.`;
      // só pelo tamanho, sem contar mudança de preço: quanto a mesma quantia compra a menos
      const alta = r.de.total > 0 && r.para.total > 0 ? r.de.total / r.para.total - 1 : 0;
      if (alta > 0.004) texto += ` Pelo mesmo preço, ${r.para.un === 'ml' ? 'o litro' : r.para.un === 'g' ? 'o quilo' : 'a unidade'} sai ${pct(alta)} mais ${r.para.un === 'ml' || r.para.un === 'g' ? 'caro' : 'cara'}.`;
    }
    return h('div', { class: 'f-secao chamada' }, icone('encolheu'), h('p', null, h('b', null, 'Reduflação. '), texto,
      r.nomeAntes ? h('small', null, `Antes: ${r.nomeAntes}`) : null));
  }

  function fatos(p) {
    const f = p.fatos || {};
    const linhas = [];
    const fato = (dt, dd, sub) => linhas.push(h('div', null, h('dt', null, dt), h('dd', null, dd, sub ? h('small', null, sub) : null)));
    if (p.ref != null && p.diasHist >= 5) fato('Preço de costume', brl(p.ref), 'o que valeu na maior parte dos últimos 90 dias');
    if (p.descAnunciado != null && p.descAnunciado > 0.004) fato('Desconto anunciado', pctDesconto(p.descAnunciado), p.precoDe ? `“de” ${brl(p.precoDe)}` : null);
    if (p.descReal != null && p.grupo !== 'conferindo') {
      fato('Desconto de verdade', Math.abs(p.descReal) < 0.005 ? 'nenhum' : pctDesconto(p.descReal),
        p.descReal < -0.005 ? 'mais caro que o de costume' : 'contra o preço de costume');
    }
    if (f.deNuncaCobrado && p.precoDe) fato('Preço “de”', 'nunca cobrado', `${brl(p.precoDe)} não aparece no histórico`);
    if (f.precoAntesDaAlta != null) fato('Antes da alta', brl(f.precoAntesDaAlta));
    if (f.inicioPreco) fato('Neste preço', `há ${plural(p.diasPreco, 'dia', 'dias')}`, `desde ${data(f.inicioPreco)}`);
    if (f.inicioOferta && p.emOferta) fato('Em oferta', `há ${plural(p.diasOferta, 'dia', 'dias')}`, `desde ${data(f.inicioOferta)}`);
    if (f.precoAnterior != null) fato('Preço anterior', brl(f.precoAnterior), f.inicioPrecoAnterior ? `desde ${data(f.inicioPrecoAnterior)}` : null);
    if (p.menorEm > 0) fato('Menor preço em', plural(p.menorEm, 'dia', 'dias'));
    // o histórico que o veredito usa é o dos últimos 90 dias; o que a Lupa tem pode ser de anos
    if (p.vistoPrimeiro && diaNum(estado().hoje) - diaNum(p.vistoPrimeiro) > 90) fato('Acompanhado desde', data(p.vistoPrimeiro));
    else if (p.diasHist < 1) fato('Acompanhado', 'desde hoje');
    else fato('Acompanhado há', plural(p.diasHist, 'dia', 'dias'), p.vistoPrimeiro ? `visto pela primeira vez em ${data(p.vistoPrimeiro)}` : null);
    return h('div', null, h('h3', null, 'Por que este veredito'), h('dl', { class: 'fatos' }, linhas));
  }

  function acontecimentos(p) {
    const evs = p.eventos || [];
    const item = (e) => h('li', { 'data-tipo': e.tipo }, h('time', { datetime: e.dia }, data(e.dia)), h('i', { class: 'marca-ev' }), h('span', null, e.texto));
    const lista = h('ul', { class: 'eventos' }, evs.slice(0, 7).map(item));
    const mais = evs.length > 7
      ? h('button', { type: 'button', class: 'eventos-mais', onclick: () => { lista.append(...evs.slice(7).map(item)); mais.remove(); } }, `Mostrar os ${evs.length} acontecimentos`)
      : null;
    return h('div', null, h('h3', null, 'O que aconteceu'),
      evs.length ? lista : h('p', { class: 'pop-nota' }, 'Nada ainda: o histórico deste produto começa agora.'), mais);
  }

  function outrasLojas(p) {
    const tipo = rotulos.tipos[p.mercado];
    // primeiro o que dá para comparar, do mais barato ao mais caro
    const outros = p.mercados.filter((m) => !m.atual)
      .sort((a, b) => (b.comparavel - a.comparavel) || (b.disponivel - a.disponivel) || a.preco - b.preco);
    // com o produto na mão, a comparação é com mercado e farmácia
    const titulo = h('h3', null, em ? 'O mesmo produto nas outras lojas' : dizDe(tipo, 'mesmoProduto'));
    if (!outros.length) {
      return h('div', { class: 'f-secao' }, titulo, h('p', { class: 'pop-nota' }, !p.ean ? dizDe(tipo, 'semCodigo')
        : em ? `Não achei este código de barras (${p.ean}) em outra loja acompanhada.` : dizDe(tipo, 'semPar', p.ean)));
    }
    return h('div', { class: 'f-secao' }, titulo, h('div', { class: 'comparar' }, outros.map((m) => {
      const dif = m.preco - p.preco;
      let nota;
      // o código de barras é o mesmo, mas o site vende outra embalagem (caixa fechada, pacote): o preço não se compara
      if (!m.comparavel) nota = `outra embalagem com o mesmo código de barras: ${m.nome}`;
      else if (!m.disponivel) nota = 'sem estoque';
      else nota = Math.abs(dif) < 0.005 ? 'mesmo preço' : `${brl(Math.abs(dif))} ${dif < 0 ? 'mais barato' : 'mais caro'}`;
      return h('button', { type: 'button', class: `comparar-linha${m.comparavel ? '' : ' outra-embalagem'}`, onclick: () => (em ? aoAbrir({ fonte: m.fonte, item: m.item }) : aoTrocar(m.fonte, m.item)) },
        h('span', { class: 'quem' }, mercadoEl(m.mercado), h('small', null, [m.comparavel ? m.loja : null, nota].filter(Boolean).join(' · '))),
        carimbo(m),
        h('span', { class: 'valor' }, brl(m.preco)));
    })));
  }

  function tamanhos(p) {
    if (!p.tamanhos?.length) return null;
    return h('div', { class: 'f-secao' }, h('h3', null, `Outros tamanhos ${noMercado(p.mercado)}`), h('div', { class: 'comparar' }, p.tamanhos.map((t) =>
      h('button', { type: 'button', class: 'comparar-linha', onclick: () => aoTrocar(t.fonte, t.item) },
        h('span', { class: 'quem' }, h('span', null, t.nome), h('small', null, [unidade(t.unit), t.emOferta ? 'em oferta' : null].filter(Boolean).join(' · '))),
        h('span', null),
        h('span', { class: 'valor' }, brl(t.preco))))));
  }

  // ---------- na loja, com o produto na mão ----------

  function topoNaLoja(p) {
    // só se diz que a loja não o tem depois de ver em quais ele está
    const semEla = em !== OUTRA && p.mercados && !p.mercados.some((m) => m.mercado === em);
    const onde = p.mercado === em ? 'no site' : noMercado(p.mercado);
    return h('header', { class: 'n-topo' },
      h('div', { class: 'n-onde' }, icone('pino'), ondeEsta(em), h('button', { type: 'button', onclick: () => aoTrocarLoja(p) }, 'trocar')),
      h('div', { class: 'n-produto' }, foto(p.img, 54, 'n-foto'), h('div', null,
        h('h2', { id: 'ficha-nome' }, p.nome),
        h('div', { class: 'n-precos' }, precoEl(p.preco), h('span', null, `${onde}, ${p.disponivel ? quando(p.visto, estado().hoje) : 'sem estoque'}`), carimbo(p)))),
      semEla ? h('p', { class: 'n-aviso' }, `Não achei este produto no site ${doMercado(em)}. O preço acima é ${doMercado(p.mercado)}.`) : null);
  }

  function pintarSimilares(secao, r) {
    const linha = (c) => h('button', { type: 'button', class: 'comparar-linha n-similar', onclick: () => aoAbrir(c, em) },
      foto(c.img, 38, 'n-foto'),
      h('span', { class: 'quem' }, h('span', { class: 'nome' }, c.nome), h('small', null, [c.mercado === em ? null : nomeMercado(c.mercado), unidade(c.unit)].filter(Boolean).join(' · '))),
      h('span', { class: 'valor' }, brl(c.preco), h('small', null, `${pctDesconto(c.economia)}${c.unit ? ` por ${c.unit.un}` : ''}`)));
    const grupo = (texto, itens) => (itens.length ? [texto && h('p', { class: 'n-grupo' }, texto), h('div', { class: 'comparar' }, itens.map(linha))] : null);
    por(secao, h('h3', null, 'Similares mais baratos'),
      !r ? h('p', { class: 'pop-nota' }, 'Não deu para procurar os similares agora.')
        : !r.aqui.length && !r.fora.length ? h('p', { class: 'pop-nota' }, 'Não achei um similar mais barato.')
          : [
            r.remedio ? h('p', { class: 'pop-nota' }, 'Mesma substância, dose e forma. Confirme a troca com o farmacêutico.') : null,
            grupo(em === OUTRA ? '' : maiuscula(noMercado(em)), r.aqui),
            grupo(em === OUTRA ? '' : r.aqui.length ? 'Ainda mais baratos, em outras lojas' : `Nenhum ${noMercado(em)}. Em outras lojas:`, r.fora),
          ]);
  }

  /** O que fica à mão embaixo: ler o próximo produto e pôr este no carrinho (o do modo em que a tela está). */
  function pintarBarra(p) {
    barra.hidden = !em;
    por(barra, em ? [
      h('button', { type: 'button', class: 'botao', onclick: aoEscanear }, icone('codigo'), 'Escanear outro'),
      p?.disponivel && rotulos.tipos[p.mercado] === tipoAtual() ? comprar(p, { curto: true }) : null,
    ] : null);
  }

  /** @returns {(r:object|null) => void} recebe os similares, que chegam depois */
  function montarNaLoja(p) {
    const tipo = rotulos.tipos[p.mercado];
    // mercado com mercado e farmácia com farmácia: as cores das sete lojas juntas se confundiriam
    linhaDoTempo(p, p.mercados.filter((m) => m.comparavel !== false && rotulos.tipos[m.mercado] === tipo), 'Histórico de preços');
    const similares = h('div', { class: 'f-secao' }, h('h3', null, 'Similares mais baratos'), h('div', { class: 'esqueleto n-espera' }));
    por(corpo,
      topoNaLoja(p),
      grafico.el,
      p.resumo ? h('p', { class: 'n-resumo' }, p.resumo) : null,
      similares,
      outrasLojas(p),
      h('button', { type: 'button', class: 'n-tudo', onclick: () => aoAbrir(p) }, 'Ver tudo sobre este produto'));
    pintarBarra(p);
    corpo.classList.remove('trocando');
    corpo.scrollTop = 0;
    return (r) => pintarSimilares(similares, r);
  }

  // ---------- a ficha comum ----------

  function linhaDoTempo(p, mercados, titulo) {
    grafico?.destruir();
    // vai até o último dia em que alguma das lojas foi coletada
    let ultimo = p.dia;
    for (const m of mercados) for (const q of m.periodos) if (q.ate > ultimo) ultimo = q.ate;
    grafico = criarGrafico({
      titulo, mercados, hoje: ultimo, hojeReal: estado().hoje, ref: p.ref, preco: p.preco, precoDe: p.precoDe,
      emOferta: p.emOferta, diasHist: p.diasHist, demo: estado().demo,
      marcos: p.reduflacao?.dia ? [{ dia: p.reduflacao.dia, texto: p.reduflacao.tipo === 'substituto' ? 'embalagem trocada' : `encolheu ${pct(p.reduflacao.variacao)}` }] : [],
    });
  }

  function montar(p) {
    // no gráfico entram só as lojas que vendem a mesma embalagem (uma caixa fechada achataria a escala)
    linhaDoTempo(p, p.mercados.filter((m) => m.comparavel !== false));
    por(corpo,
      topo(p, true),
      reduflacao(p.reduflacao),
      grafico.el,
      h('div', { class: 'f-secao f-duas' }, fatos(p), acontecimentos(p)),
      outrasLojas(p),
      tamanhos(p),
      h('p', { class: 'f-rodape' },
        h('b', null, `Como ${oMercado(p.mercado)} anuncia. `), p.comoAnuncia || '',
        p.ean ? ` Código de barras: ${p.ean}.` : '',
        p.categoria ? ` Categoria no site: ${p.categoria}.` : '',
        // a Lupa compara preço; não indica remédio
        /^medicamentos\b/i.test(p.categoria || '') ? ' Remédio: siga a receita e a bula.' : ''),
    );
    pintarBarra();
    corpo.classList.remove('trocando');
    corpo.scrollTop = 0;
  }

  function esqueleto(previa) {
    por(corpo,
      previa ? (em ? topoNaLoja(previa) : topo(previa, false)) : h('div', { class: 'esqueleto', style: { height: em ? '96px' : '148px' } }),
      h('div', { class: 'f-secao esqueleto', style: { height: '300px' } }),
      h('div', { class: 'f-secao esqueleto', style: { height: '160px' } }),
    );
  }

  /** @param {{em?:string, volta?:boolean}} [o] em: a loja em que a pessoa está (ou OUTRA); volta: há outro produto por baixo deste */
  async function abrir(fonte, item, previa, { em: loja = '', volta = false } = {}) {
    pedido?.abort();
    pedido = new AbortController();
    const chave = `${fonte}-${item}-${loja}`;
    const { signal } = pedido;
    atual = chave;
    em = loja;
    $('#ficha-voltar').hidden = !volta;
    corpo.classList.remove('trocando');
    // outro produto lido: o anterior sai logo da tela, para ninguém ler o preço dele achando que é o deste
    if (!dlg.open || (em && previa)) {
      grafico?.destruir();
      grafico = null;
      esqueleto(previa);
      pintarBarra();
      corpo.scrollTop = 0;
    } else corpo.classList.add('trocando');
    if (!dlg.open) {
      dlg.showModal();
      document.documentElement.classList.add('com-ficha');
    }
    const similares = em ? api.similares({ fonte, item, em }, signal).catch(() => null) : null;
    try {
      const p = await api.produto({ fonte, item, todas: em ? 1 : '' }, signal);
      p.nutri = previa?.nutri; // veio da lista da proteína mais barata: a conta continua à vista
      if (atual !== chave) return;
      if (!em) { montar(p); return; }
      const pintar = montarNaLoja(p);
      const r = await similares;
      if (atual === chave) pintar(r);
    } catch (e) {
      if (e.name === 'AbortError' || atual !== chave) return;
      corpo.classList.remove('trocando');
      por(corpo, h('div', { class: 'vazio' }, h('h2', null, 'Não consegui abrir este produto'), h('p', null, e.message)));
    }
  }

  return {
    abrir,
    get aberta() { return dlg.open; },
    fechar({ avisar = true } = {}) {
      if (!dlg.open) return;
      calado = !avisar;
      dlg.close();
    },
  };
}
