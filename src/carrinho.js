// O carrinho do agente: dada a lista já entendida (itens com termos, marca e tamanho), escolhe o produto
// de cada item em cada mercado e monta o carrinho mais barato no modo pedido:
//   'um'       tudo num mercado só (o que cobre mais itens e, entre esses, sai mais barato)
//   'mercado'  tudo no mercado que a pessoa escolheu
//   'qualquer' cada item no mercado onde ele está mais barato
// Funções puras sobre o índice da busca: quem transforma em cartões é o app.js.
// O tamanho pedido vem antes do preço: 1 kg de arroz não é o pacote de 5 kg "mais barato".
// Na farmácia quem escolhe os candidatos é src/carrinho-farmacia.js, que não deixa trocar dose nem remédio; e o que foi
// escolhido a dedo no mercado é procurado nos outros por src/equivalentes.js.

import { casarGrupo, corrigir, ehDaFeira, grafiaComum, semTipo, soNaMarca } from './busca.js';
import { candidatosFarmacia, conferir, disputam, outraCaixa, referencia } from './carrinho-farmacia.js';
import { palavrasDaComida } from './criterio.js';
import { equivalentes, soPeloNome } from './equivalentes.js';
import { miniaturaEntre } from './gramatura.js';
import { PERTO, distanciaTamanho, lerTamanho, outraConta, tamanhoDe } from './tamanho.js';
import { normalizar, setorDe, soComoIngrediente } from './texto.js';

export { lerTamanho, soComoIngrediente };
export const MODOS = ['um', 'mercado', 'qualquer'];
const OLHAR = 14;      // quantos candidatos do topo da busca entram na escolha
const ALTERNATIVAS = 8; // similares oferecidos para troca

const chaves = (indice) => (indice.porChave ??= new Map(indice.linhas.map((l) => [`${l.fonte}-${l.item}`, l])));
const vetoDe = (veto, item) => (veto instanceof Set ? veto : veto?.get(item.id) || null);
/** O produto que a pessoa escolheu a dedo; undefined se ele não está mais no catálogo. */
const escolhido = (indice, item) => item.fixo && chaves(indice).get(`${item.fixo.fonte}-${item.fixo.item}`);

/**
 * Os candidatos de um item, já em ordem de preferência, separados por mercado.
 * O melhor de cada mercado é o primeiro da lista. `veto`: ids de itens que a IA disse que não servem.
 */
export function candidatos(indice, item, veto = null) {
  const fixa = escolhido(indice, item);
  const porMercado = indice.tipo === 'farmacia' ? candidatosFarmacia(indice, item, veto)
    : item.fixo ? equivalentes(indice, fixa ?? soPeloNome(indice, item.fixo.nome || item.titulo), veto)
      : candidatosMercado(indice, item, veto);
  // o produto que a pessoa escolheu vem primeiro no mercado dele, se ainda está à venda
  if (fixa?.disp) porMercado.set(fixa.mercado, [fixa, ...(porMercado.get(fixa.mercado) || []).filter((l) => l !== fixa)]);
  return porMercado;
}

/** "arros", "nescal", "macarao": a palavra que nenhum produto tem, ou só um com o mesmo erro, é corrigida como na busca. */
const bemEscrito = (indice, it) => (it.fixo || it.termos?.length !== 1 ? it
  : { ...it, termos: [normalizar(it.termos[0]).split(' ').map((w) => corrigir(indice, grafiaComum(indice, w))).join(' ')] });

/** A compra guardada quando o nome inteiro ainda não ia junto: se levou o mesmo produto, vale o nome dele. */
const comONome = (it, a) => (it.fixo && a?.fonte === it.fixo.fonte && a.item === it.fixo.item && a.nome?.length > it.fixo.nome.length
  ? { ...it, fixo: { ...it.fixo, nome: a.nome } } : it);

/**
 * O que não pode mudar em cada item é decidido uma vez, antes de perguntar à IA e de montar. A referência só existe na
 * farmácia; no mercado, completa-se o nome do que foi escolhido a dedo.
 * @param anteriores a compra que está sendo repetida: a referência passa a ser o que a pessoa levou
 */
export function preparar(indice, itens, anteriores = [], veto = null) {
  const antes = new Map(anteriores.map((a) => [a.id, a]));
  if (indice.tipo !== 'farmacia') return itens.map((it) => bemEscrito(indice, comONome(it, antes.get(it.id))));
  return itens.map((it) => ({ ...it, ref: referencia(indice, { ...it, antes: antes.get(it.id) }, vetoDe(veto, it)) }));
}

/** O mesmo item à procura de substitutos (os "parecidos"), com as mesmas travas; null se não há o que procurar. */
export function substituto(item) {
  // do que foi escolhido a dedo, tudo o que tem o mesmo primeiro nome: onde não há feijão preto, os outros feijões
  const termos = item.ref?.parecidos ?? (item.fixo && !item.parecidos?.length ? item.termos?.slice(-1) : item.parecidos);
  if (!termos?.length) return null;
  return { termos, evitar: item.evitar, tamanho: item.tamanho, parecido: true, ...(item.ref && { ref: { ...item.ref, termos: null } }) };
}

/** No singular e sem as palavras de ligação: "Ovos Grandes" e "Ovo Branco" abrem os dois com ovo. */
const emSingular = (t) => `${palavrasDaComida(t).join(' ')} `;
/** (linha) => o nome abre com um dos termos inteiro? "Refrigerante guaraná" abre com guaraná, e "saco para lixo", com saco de lixo. */
function comecaPor(termos) {
  const comecos = termos.map(emSingular);
  return (l) => [l.n, semTipo(l.n)].some((n) => comecos.some((c) => emSingular(n).startsWith(c)));
}

/** O pedido lido sem a IA: uma palavra só, e ninguém confere depois se o que se achou é mesmo aquilo. */
const semIA = (item) => !item.marca && !item.fixo && item.termos?.length === 1 && !item.evitar?.length && !item.parecidos?.length;

function candidatosMercado(indice, item, veto) {
  const porChave = chaves(indice);
  const alvo = lerTamanho(item.tamanho);
  const termos = (item.termos || []).map(normalizar).filter(Boolean);
  // sem limite: quem tem o tamanho pedido, ou o abacaxi atrás de tudo o que tem gosto de abacaxi, fica longe do topo
  // o feijão comum vem antes do fradinho, menos quando já se procura o que pôr no lugar de outro
  const achar = (marca, nomes) => casarGrupo(indice, { marca, termos: nomes, evitar: item.evitar }, { escolher: !item.parecido, limite: Infinity }).itens
    .map((x) => ({ l: porChave.get(`${x.fonte}-${x.item}`), faixa: x.faixa, nivel: x.nivel }))
    .filter(({ l }) => l?.disp && !veto?.has(l.item) && !soComoIngrediente(l.n, termos));
  let achados = achar(item.marca, item.termos);
  const certos = achados.filter((c) => c.nivel < 1).length;
  // "heineken", "coca cola": quem escreve só a marca quer o produto dela, e não o que por acaso leva o nome
  const daMarca = !item.marca && termos.length === 1 && (!achados.length || indice.marcas?.get(termos[0]) >= 3) ? achar(termos[0], []) : [];
  const dela = daMarca.filter(({ l }) => soNaMarca(l, termos[0])); // o copo da Nadir com o logotipo não é da Coca-Cola
  if (dela.length > certos) achados = dela;
  else if (!achados.length) achados = daMarca;
  // havendo o produto mesmo na cidade, "não achei" é melhor que pão de mel; e a gelatina de abacaxi nunca é a fruta
  else if (semIA(item) && (certos || ehDaFeira(termos[0]))) achados = achados.filter((c) => c.nivel < 1);
  const abre = comecaPor(termos);
  for (const c of achados) c.nome = Number(abre(c.l));
  const longe = ({ l }) => (alvo ? distanciaTamanho(l, alvo) ?? 9 : 0);
  // com tamanho pedido, serve quem o tem; sem, quem não é miniatura perto do que a cidade vende (no atacado, o comum é o
  // pacote de 5 kg). A fruta se leva até por unidade
  const [topo] = [...achados].sort((a, b) => a.faixa - b.faixa || a.nivel - b.nivel);
  const mini = alvo || termos.some(ehDaFeira) ? () => false
    : miniaturaEntre(achados.filter((c) => c.faixa === topo.faixa && c.nivel === topo.nivel).map((c) => tamanhoDe(c.l)));
  const serve = ({ l }) => Number(alvo ? !outroTamanho(l, alvo) : !mini(tamanhoDe(l)));
  const porMercado = new Map();
  for (const c of achados) {
    if (!porMercado.has(c.l.mercado)) porMercado.set(c.l.mercado, []);
    porMercado.get(c.l.mercado).push(c);
  }
  for (const [m, todos] of porMercado) {
    // os primeiros da busca entre os que são o que se pediu e servem; com marca pedida, a busca já os pôs na ordem dela
    const antes = !item.marca ? (a, b) => a.nivel - b.nivel || serve(b) - serve(a) : (a, b) => (alvo ? serve(b) - serve(a) : 0);
    const melhores = [...todos].sort(antes);
    const lista = semIA(item) ? melhores.filter((c) => c.nivel === melhores[0].nivel) : melhores.slice(0, OLHAR);
    // só a melhor faixa conta (com marca pedida: a marca; sem: o tipo do produto)
    const melhor = Math.min(...lista.map((c) => c.faixa));
    // e então o mais barato; no mesmo preço, o tamanho mais perto
    porMercado.set(m, lista.filter((c) => c.faixa === melhor)
      .sort((a, b) => a.nivel - b.nivel || b.nome - a.nome || serve(b) - serve(a) || a.l.preco - b.l.preco || longe(a) - longe(b)).map((c) => c.l));
  }
  porMercado.nivel = new Map(achados.map((c) => [c.l, c.nivel]));
  if (item.marca) {
    porMercado.faixa = new Map(achados.map((c) => [c.l, c.faixa]));
    // o mesmo produto, de outras marcas: a troca mostra quanto se economiza com elas
    porMercado.deOutra = achados.filter((c) => c.faixa === 2 && c.nivel <= topo.nivel && serve(c)).map((c) => c.l).sort((a, b) => a.preco - b.preco);
  }
  porMercado.serve = (l) => serve({ l }) === 1;
  return porMercado;
}

/** A embalagem não é a do tamanho procurado (nem perto), ou o nome não diz. */
const outroTamanho = (l, alvo) => (distanciaTamanho(l, alvo) ?? Infinity) > PERTO;

/** (linha) => a embalagem é de outro tamanho que o pedido ou, contando as unidades, que o do produto escolhido a dedo? */
function conferirTamanho(indice, item) {
  if (indice.tipo === 'farmacia') return (l) => outraCaixa(item, l);
  const fixa = escolhido(indice, item);
  const alvo = fixa ? tamanhoDe(fixa) : lerTamanho(item.tamanho);
  return (l) => l !== fixa && ((Boolean(alvo) && outroTamanho(l, alvo)) || Boolean(fixa && outraConta(fixa, l)));
}

/** A palavra que diz o que o produto é: "refrigerante guaraná" abre com guaraná, e "queijo mussarela", com mussarela. */
const abertura = (t) => palavrasDaComida(semTipo(normalizar(t)))[0]?.replace(/^muss?arela$/, 'mucarela');
/** (linha) => o nome dela abre com o que foi pedido? */
function abreCom(item) {
  const pedidas = new Set((item.termos || []).map(abertura).filter(Boolean));
  return (l) => pedidas.has(abertura(l.n));
}

/** (linha) => é de outra marca, havendo na cidade a que foi pedida? O Toddy da loja sem Nescau não é o Nescau das outras. */
function conferirMarca(porMercado) {
  const faixa = (l) => porMercado.faixa?.get(l) ?? 0;
  const melhor = Math.min(...[...porMercado.values()].filter((ls) => ls.length).map(([l]) => faixa(l)));
  return (l) => faixa(l) > melhor;
}

/**
 * Quem disputa o menor preço entre os mercados. O macarrão com ovos do mercado que não tem ovo é mais barato que a dúzia
 * dos outros, mas não é ovo: lido sem a IA, só concorre quem mais perto chega do que foi pedido; com ela, que já tirou o
 * que não serve, se ao menos metade abre o nome com o que foi pedido, só esses.
 */
function doMesmoNome(item, primeiros, nivel) {
  if (semIA(item)) {
    const menor = Math.min(...primeiros.map((l) => nivel.get(l)));
    const certos = primeiros.filter((l) => nivel.get(l) === menor), termo = normalizar(item.termos[0]);
    // "peixe" é também a sardinha em lata, mas havendo quem se chame peixe, é ele
    const chamados = termo.includes(' ') ? [] : certos.filter(comecaPor([termo]));
    return chamados.length ? chamados : certos;
  }
  const bons = primeiros.filter(abreCom(item));
  return bons.length * 2 >= primeiros.length && bons.length ? bons : primeiros;
}

/**
 * "3 kg de batata", "2 litros de leite": se ninguém vende uma embalagem assim, e sim a de 1 kg ou 1 litro, são três dela.
 * Vale para o pedido lido sem IA, antes de ir para a tela.
 */
export function emPartes(indice, itens) {
  return itens.map((it) => {
    const alvo = it.quantidade === 1 && lerTamanho(it.tamanho);
    if (!alvo || alvo.u === 'un' || alvo.v < 2 || alvo.v > 99 || !Number.isInteger(alvo.v)) return it;
    const ls = [...candidatos(indice, bemEscrito(indice, it)).values()].flat().filter(abreCom(it));
    const um = { v: 1, u: alvo.u };
    return ls.some((l) => !outroTamanho(l, alvo)) || !ls.some((l) => !outroTamanho(l, um)) ? it : { ...it, quantidade: alvo.v, tamanho: `1 ${alvo.u}` };
  });
}

const r2 = (v) => Math.round(v * 100) / 100;
const qtdDe = (item) => Math.max(1, Math.min(99, Math.round(Number(item.quantidade) || 1)));

/**
 * Monta o carrinho.
 * @param indice   índice da busca (busca.js)
 * @param itens    [{ id, titulo, quantidade, tamanho, marca, termos, evitar }]
 * @param o.modo   'um' | 'mercado' | 'qualquer'
 * @param o.mercado o mercado escolhido, no modo 'mercado'
 * @param o.mercados os mercados da praça, na ordem da tela
 * @param o.veto    por item do pedido (Map id -> Set de ids de itens), o que a IA julgou que não é o item;
 *                 um Set sozinho vale para todos. Fica de fora da escolha e da troca
 * @param o.vetoParecidos idem para os substitutos (julgados à parte: substituto vale, sabor e limpeza não)
 * @returns {{ modo, mercado, linhas, porMercado, total }} porMercado com quanto sairia tudo em cada um, quantos itens
 *   `faltam` lá e quantos só há em `outroTamanho` ou de `outraMarca`; linhas com { escolha: {fonte,item,...}|null, alternativas: [...] }
 *   e, na farmácia, `confira`: o que o carrinho supôs (os casos estão em carrinho-farmacia.js), e `remedio`:
 *   a troca só oferece a mesma substância, dose e forma
 */
export function montarCarrinho(indice, itens, { modo = 'qualquer', mercado = null, mercados = [], veto = null, vetoParecidos = veto } = {}) {
  if (!itens.every((it) => it.ref)) itens = preparar(indice, itens, [], veto);
  const cands = itens.map((it) => candidatos(indice, it, vetoDe(veto, it)));
  const deOutroTamanho = itens.map((it) => conferirTamanho(indice, it)), deOutraMarca = cands.map(conferirMarca);

  // quanto sairia cada mercado sozinho; com `precos`, a tela refaz a conta quando a quantidade muda ou um item sai
  const porMercado = mercados.map((m) => {
    let total = 0, cobertos = 0, outroTamanho = 0, outraMarca = 0;
    const precos = {};
    itens.forEach((it, k) => {
      const l = cands[k].get(m)?.[0];
      if (!l) return;
      const tamanho = Number(deOutroTamanho[k](l)), marca = Number(deOutraMarca[k](l));
      total += l.preco * qtdDe(it); cobertos++; outroTamanho += tamanho; outraMarca += marca;
      precos[it.id] = [l.preco, tamanho, marca];
    });
    return { mercado: m, total: r2(total), cobertos, faltam: itens.length - cobertos, outroTamanho, outraMarca, precos };
  });

  let daVez = null; // o mercado, quando é um só
  if (modo === 'mercado' && mercados.includes(mercado)) daVez = mercado;
  else if (modo === 'um') {
    // o que tem mais itens; entre esses, o que os tem na marca e no tamanho pedidos; e só então o mais barato
    const outros = (m) => m.outroTamanho + m.outraMarca;
    const melhor = [...porMercado].sort((a, b) => b.cobertos - a.cobertos || outros(a) - outros(b) || a.total - b.total)[0];
    daVez = melhor?.cobertos ? melhor.mercado : null;
  } else modo = 'qualquer';

  const linhas = itens.map((it, k) => {
    const c = cands[k];
    // de outro tamanho que o pedido; ou a miniatura do mercado que só tem ela
    const foraDoTamanho = (l, mapa = c) => Number(deOutroTamanho[k](l) || mapa.serve?.(l) === false);
    let escolha = null;
    if (daVez) escolha = c.get(daVez)?.[0] || null;
    else {
      const primeiros = [...c.values()].map((lista) => lista[0]).filter(Boolean);
      const fixa = escolhido(indice, it);
      // escolhido a dedo: fica ele, mesmo que outro mercado tenha um parecido mais barato; se acabou, o mesmo em outro
      escolha = fixa && (primeiros.find((l) => l === fixa) ?? primeiros.filter((l) => fixa.p && l.p === fixa.p).sort((a, b) => a.preco - b.preco)[0]);
      if (!escolha) {
        const disputa = indice.tipo === 'farmacia' ? disputam(it, primeiros) : doMesmoNome(it, primeiros.filter((l) => !deOutraMarca[k](l)), c.nivel);
        escolha = [...disputa].sort((a, b) => foraDoTamanho(a) - foraDoTamanho(b) || a.preco - b.preco)[0] ?? null;
      }
    }
    // similares para troca: os outros candidatos do item e depois os substitutos que a IA sugeriu ("parecidos")
    // de todos os mercados, primeiro o que é mesmo o pedido (da marca pedida) e tem o tamanho dele; e então o mais barato
    const doMercado = (mapa) => (daVez ? (mapa.get(daVez) || []) : [...mapa.values()].flat()
      .map((l) => ({ l, faixa: mapa.faixa?.get(l) ?? 0, nivel: mapa.nivel?.get(l) ?? 0, fora: foraDoTamanho(l, mapa) }))
      .sort((a, b) => a.faixa - b.faixa || a.nivel - b.nivel || a.fora - b.fora || a.l.preco - b.l.preco).map(({ l }) => l));
    const demais = doMercado(c).filter((l) => l !== escolha);
    // com marca pedida, sobra lugar para duas mais baratas, de outra: a tela mostra quanto se economiza, e a pessoa decide
    const deOutra = (c.deOutra ?? []).filter((l) => l !== escolha && l.preco < escolha?.preco && (!daVez || l.mercado === daVez)).slice(0, 2);
    const pool = [...demais.filter((l) => !deOutra.includes(l)).slice(0, ALTERNATIVAS - deOutra.length), ...deOutra];
    const vistos = new Set([escolha, ...pool]);
    // substituto fica no setor do item (carne troca por carne, nunca por produto de limpeza)
    const setores = new Set([...c.values()].flat().map((l) => setorDe(l.c, indice.tipo)));
    const outro = substituto(it);
    const subst = outro
      ? doMercado(candidatos(indice, outro, vetoDe(vetoParecidos, it)))
        .filter((l) => !vistos.has(l) && (!setores.size || setores.has(setorDe(l.c, indice.tipo)))).slice(0, ALTERNATIVAS)
      : [];
    const alternativas = [...pool.map((l) => ({ l, tipo: 'mesmo' })), ...subst.map((l) => ({ l, tipo: 'parecido' }))];
    const qtd = qtdDe(it);
    return {
      id: it.id, titulo: it.titulo, emoji: it.emoji || null, qtd, tamanho: it.tamanho || null,
      escolha: escolha ? { fonte: escolha.fonte, item: escolha.item } : null,
      alternativas: alternativas.map(({ l, tipo }) => ({ fonte: l.fonte, item: l.item, tipo })),
      subtotal: escolha ? r2(escolha.preco * qtd) : 0,
      ...(it.ref && { confira: escolha ? conferir(it, escolha) : null, remedio: it.ref.estrito }),
    };
  });
  return {
    modo, mercado: daVez, linhas, porMercado,
    total: r2(linhas.reduce((s, l) => s + l.subtotal, 0)),
  };
}

/**
 * Repetir uma compra: parte do que a pessoa levou da outra vez e aponta o que mudou.
 * @param anteriores [{ id, fonte, item, preco, nome, qtd }] o que ela levou (preço da época)
 * @returns o carrinho (com o produto de antes onde ele ainda existe) e `mudancas` para o chat
 */
export function repetirCarrinho(indice, itens, anteriores, opcoes = {}) {
  if (!itens.every((it) => it.ref)) itens = preparar(indice, itens, anteriores, opcoes.veto);
  const base = montarCarrinho(indice, itens, opcoes);
  const porChave = chaves(indice);
  const antes = new Map(anteriores.map((a) => [a.id, a]));
  const mudancas = [];
  base.linhas = base.linhas.map((linha) => {
    const a = antes.get(linha.id);
    if (!a) return linha;
    const qtd = Math.max(1, Math.min(99, Math.round(Number(a.qtd) || linha.qtd)));
    const agora = porChave.get(`${a.fonte}-${a.item}`);
    const melhor = linha.escolha && porChave.get(`${linha.escolha.fonte}-${linha.escolha.item}`);
    const vende = agora?.disp, aqui = !base.mercado || agora?.mercado === base.mercado;
    if (!vende || !aqui) {
      // "sumiu" é não estar à venda; tudo num mercado só, o que ela levou de outro continua lá
      mudancas.push({ id: linha.id, tipo: vende ? 'outro-mercado' : 'sumiu', antes: { nome: a.nome, preco: a.preco }, ...(vende && { mercado: base.mercado }), sugestao: linha.escolha });
      return { ...linha, qtd, subtotal: melhor ? r2(melhor.preco * qtd) : 0 };
    }
    // o mesmo produto de antes continua sendo a escolha; a troca mais barata vira pergunta
    const escolha = { fonte: agora.fonte, item: agora.item };
    const alternativas = [linha.escolha && { ...linha.escolha, tipo: 'mesmo' }, ...linha.alternativas]
      .filter((x) => x && !(x.fonte === agora.fonte && x.item === agora.item));
    if (agora.preco > a.preco * 1.03) mudancas.push({ id: linha.id, tipo: 'subiu', antes: { nome: a.nome, preco: a.preco }, agora: agora.preco });
    else if (agora.preco < a.preco * 0.97) mudancas.push({ id: linha.id, tipo: 'caiu', antes: { nome: a.nome, preco: a.preco }, agora: agora.preco });
    if (melhor && melhor !== agora && melhor.preco <= agora.preco * 0.95) {
      mudancas.push({ id: linha.id, tipo: 'mais-barato', antes: { nome: a.nome, preco: agora.preco }, sugestao: linha.escolha, economia: r2((agora.preco - melhor.preco) * qtd) });
    } else if (agora.oferta) mudancas.push({ id: linha.id, tipo: 'oferta', agora: agora.preco });
    return { ...linha, qtd, escolha, alternativas, subtotal: r2(agora.preco * qtd) };
  });
  // itens que estavam na compra de antes e já não estão na lista entram como sumidos só se a lista os trouxe
  base.total = r2(base.linhas.reduce((s, l) => s + l.subtotal, 0));
  // o que mais economiza primeiro
  const peso = { 'mais-barato': 0, sumiu: 1, 'outro-mercado': 2, subiu: 3, oferta: 4, caiu: 5 };
  mudancas.sort((x, y) => peso[x.tipo] - peso[y.tipo] || (y.economia || 0) - (x.economia || 0));
  return { ...base, mudancas };
}

export const MAXIMO = 100; // itens num carrinho: a tela avisa antes de passar disso

/** Confere e limpa a compra anterior que a tela guardou (localStorage). */
export function limparAnteriores(v) {
  return (Array.isArray(v) ? v : []).slice(0, MAXIMO).map((a) => ({
    id: String(a?.id ?? '').slice(0, 40), fonte: Number(a?.fonte), item: Number(a?.item),
    preco: Number(a?.preco) || 0, nome: String(a?.nome ?? '').slice(0, 120), qtd: Number(a?.qtd) || 1,
  })).filter((a) => a.id && Number.isInteger(a.fonte) && Number.isInteger(a.item));
}

/** Confere e limpa a lista que chega da tela (o corpo do POST não é confiável). */
export function limparItens(itens) {
  const corta = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const lista = (v, n) => (Array.isArray(v) ? v : []).map((x) => corta(x, 60)).filter(Boolean).slice(0, n);
  return (Array.isArray(itens) ? itens : []).slice(0, MAXIMO).map((it, k) => ({
    id: corta(it?.id, 40) || `i${k}`,
    titulo: corta(it?.titulo, 60),
    quantidade: Math.max(1, Math.min(99, Math.round(Number(it?.quantidade) || 1))),
    tamanho: it?.tamanho ? corta(it.tamanho, 30) : null,
    marca: it?.marca ? corta(it.marca, 40) : null,
    termos: lista(it?.termos, 6),
    evitar: lista(it?.evitar, 16), // os da IA e mais os que vieram das respostas
    parecidos: lista(it?.parecidos, 5),
    emoji: it?.emoji ? corta(it.emoji, 8) : null,
    // o nome inteiro: se o produto sair do catálogo, é por ele que se acha outro (o título é cortado para a tela)
    fixo: Number(it?.fixo?.fonte) > 0 && Number(it?.fixo?.item) > 0
      ? { fonte: Number(it.fixo.fonte), item: Number(it.fixo.item), nome: corta(it.fixo.nome || it.titulo, 200) } : null,
  })).filter((it) => it.titulo && (it.termos.length || it.marca));
}
