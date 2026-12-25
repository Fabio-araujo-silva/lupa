// Busca de produtos. A interpretação do que a pessoa quis dizer vem de fora (IA ou modo
// simples) no formato { grupos: [{ titulo, marca, termos, evitar }] }; aqui ela vira uma lista
// ordenada: primeiro a marca pedida, depois o mesmo tipo de produto em outras marcas.

import { ALIMENTOS, ehComida } from './alimentos.js';
import { lerComidas, naPrateleira, palavrasDaComida } from './criterio.js';
import { normalizar, normalizarCategoria, tokens, palavras, distancia, contemFrase, contemPrefixo, setorDe } from './texto.js';
import { MERCADOS } from './mercados/index.js';
import { alimentoDaLinha } from './nutrientes.js';
import { comoTermo, criarPrincipios } from './principios.js';
import { lerRemedio, separarDose } from './remedio.js';

const MAX_POR_GRUPO = 96;
// a Rosário cola o número na palavra: "30Comprimidos"
const COLADO = /(\d)(?=(?:comprimidos?|capsulas?|drageas?|saches?|unidades?|pastilhas?|ampolas?|gomas?|envelopes?|frascos?|doses|tabletes?|supositorios?|ovulos?|adesivos?)\b)/g;
// "FPS70", "FPS 70" e "PFS70": metade dos protetores está de um jeito e metade do outro
const FATOR = /\b(?:fps|pfs) ?(?=\d)/g;
const separarFator = (n) => n.replace(FATOR, 'fps ');

// Chave fonética bem simples do português: aproxima "nescal" de "nescau", "toddy" de "todi".
export function fonetica(s) {
  return normalizar(s)
    .replace(/ph/g, 'f').replace(/th/g, 't').replace(/sh|ch/g, 'x').replace(/lh/g, 'li').replace(/nh/g, 'ni')
    .replace(/y/g, 'i').replace(/w/g, 'u').replace(/k/g, 'c').replace(/qu(?=[ei])/g, 'c').replace(/q/g, 'c')
    .replace(/c(?=[ei])/g, 's').replace(/z/g, 's').replace(/ss/g, 's')
    .replace(/(.)\1+/g, '$1')
    .replace(/l(?=[^aeiou ]|$| )/g, 'u').replace(/m(?=$| )/g, 'n')
    .replace(/\bh/g, '');
}

/** Índice da busca de uma praça (só das lojas de um tipo): uma leitura só do banco, o resto em memória. */
export async function criarIndice(db, praca, tipo = 'mercado') {
  // farmácia anuncia "de/por" em quase metade do catálogo: ali só conta a oferta que o histórico confirmou
  const oferta = tipo === 'farmacia' ? "(v.em_oferta = 1 AND v.grupo = 'real')::int" : 'v.em_oferta';
  const todas = await db.prepare(`SELECT v.fonte_id AS fonte, v.item_id AS item, f.mercado, i.nome_norm AS n, i.marca_norm AS m, i.cat_norm AS c,
      v.preco, v.unit, v.unit_un AS un, v.ordem, ${oferta} AS oferta, v.em_oferta AS anuncia, v.disponivel AS disp, i.produto_id AS p,
      i.nome, i.marca, i.categoria
    FROM vereditos v JOIN fontes f ON f.id = v.fonte_id JOIN itens i ON i.id = v.item_id
    WHERE f.praca = ? AND f.ativa = 1 AND f.mercado = ANY(?::text[])`).all(praca, doTipo(tipo));
  const escrita = criarEscrita(todas);
  // o índice fica só com o que a busca usa (os textos originais já viraram a "escrita"); na farmácia o nome
  // fica inteiro, porque é dele que saem a dose e a forma
  const linhas = todas.map(({ nome, marca, categoria, ...l }) => (tipo === 'farmacia' ? { ...l, n: separarFator(l.n).replace(COLADO, '$1 '), nome } : { ...l, n: separarFator(l.n) }));

  const porCategoria = new Map(); // mercado|categoria -> quantos produtos
  const marcas = new Map(); // marca -> quantos produtos
  const vocab = new Map(); // palavra -> quantas vezes aparece
  for (const l of linhas) {
    l.c = l.c || '';
    l.k = `${l.mercado}|${l.c}`;
    // só categorias finas servem para "votar" (o Tenda só tem o departamento)
    l.fina = l.c.includes(' > ');
    porCategoria.set(l.k, (porCategoria.get(l.k) || 0) + 1);
    if (l.m) marcas.set(l.m, (marcas.get(l.m) || 0) + 1);
    for (const t of l.n.split(' ')) if (t.length > 2) vocab.set(t, (vocab.get(t) || 0) + 1);
  }
  const marcasFon = new Map();
  for (const [m, n] of marcas) {
    const k = fonetica(m);
    if (!marcasFon.has(k) || marcas.get(marcasFon.get(k)) < n) marcasFon.set(k, m);
  }
  const vocabFon = new Map(); // chave fonética -> palavra mais comum com esse som
  for (const [w, n] of vocab) {
    if (n < 2) continue;
    const k = fonetica(w);
    if (!vocabFon.has(k) || vocab.get(vocabFon.get(k)) < n) vocabFon.set(k, w);
  }
  return { linhas, porCategoria, marcas, marcasFon, vocab, vocabFon, escrita, praca, tipo, feitoEm: Date.now() };
}

/**
 * Como as coisas se escrevem de verdade. O índice trabalha sem acento e em minúsculas;
 * os textos que a tela mostra ("outras marcas de achocolatado em pó") saem daqui.
 */
function criarEscrita(linhas) {
  const votos = { palavras: new Map(), marcas: new Map() };
  const votar = (mapa, chave, forma) => {
    if (!chave || !forma) return;
    let m = mapa.get(chave);
    if (!m) mapa.set(chave, (m = new Map()));
    m.set(forma, (m.get(forma) || 0) + 1);
  };
  const categorias = new Map(); // mercado|categoria -> último nível, como o site escreve
  for (const l of linhas) {
    for (const w of String(l.nome || '').toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
      if (w.length < 3) continue;
      votar(votos.palavras, normalizar(w), w);
    }
    if (l.m && l.marca) votar(votos.marcas, l.m, l.marca.trim());
    const k = `${l.mercado}|${l.c || ''}`;
    if (l.categoria && !categorias.has(k)) categorias.set(k, l.categoria.split(' > ').pop().trim());
  }
  const maisVotada = (m) => [...m].sort((a, b) => b[1] - a[1])[0][0];
  const palavras = new Map();
  for (const [n, m] of votos.palavras) {
    // só guarda o que perdeu acento; muita loja escreve sem, mas um "crème" entre mil "creme" não conta
    const semAcento = m.get(n) || 0;
    m.delete(n);
    if (!m.size) continue;
    const forma = maisVotada(m);
    if (/íc[oa]s?$/.test(forma)) continue; // "proteíco" não existe: nenhuma palavra termina em -íco
    if (m.get(forma) * 20 >= semAcento) palavras.set(n, forma);
  }
  const marcas = new Map();
  for (const [n, m] of votos.marcas) {
    let forma = maisVotada(m);
    // "NESCAU" -> "Nescau" (siglas curtas ficam como estão)
    if (forma.length > 3 && forma === forma.toUpperCase()) forma = forma.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
    marcas.set(n, forma);
  }
  return { palavras, marcas, categorias };
}

// ---------- o que só existe na farmácia ----------

/** Dose, forma e quantidade de um remédio do índice (lido uma vez, quando alguém precisa). */
export const remedioDe = (l) => (l.r ??= lerRemedio(l.nome));

/** O vocabulário de princípios ativos do índice (src/principios.js), montado na primeira vez que faz falta. */
export const principiosDe = (indice) => (indice.principios ??= criarPrincipios(indice.linhas));

/** O nome tem todas essas doses? "1g" acha "1.000mg", e "250mg" acha "250mg/5ml". */
const temDoses = (l, doses) => { const r = remedioDe(l); return doses.every((d) => r.doses.includes(d) || r.cruas.includes(d)); };

/** As palavras que contam, sem as de ligação. "1,5l" é uma só, e a letra fica em "vitamina c", que não é qualquer vitamina. */
function contam(texto) {
  const ws = normalizar(texto).replace(/[.,](?!\d)|(?<!\d)[.,]|%/g, ' ').split(' ').filter(Boolean);
  return ws.filter((w, i) => tokens(w).length > 0 || (ws[i - 1] === 'vitamina' && w.length === 1));
}

// "5 kg" e "2 litros": o número e a unidade são um pedaço só, escrito junto ou separado
const MEDIDA = /(?<![\d.,])(\d+(?:[.,]\d+)?) ?(kgs?|kilos?|quilos?|g|grs?|gramas?|ml|l|lts?|litros?)(?![a-z])/g;
const UNIDADE = { k: 'kg', q: 'kg', g: 'g', m: 'ml', l: 'l' };
/** Os pedaços de um termo, com as medidas inteiras: "arroz 5 kg" -> "arroz", "5kg". */
function pedacos(t) {
  const medidas = [];
  const resto = t.replace(MEDIDA, (_, n, un) => { medidas.push(n + UNIDADE[un[0]]); return ' '; });
  return [...contam(resto), ...medidas];
}

/**
 * Um termo do pedido, pronto para comparar. Na farmácia a dose sai do texto e é comparada como número, e o número solto
 * do fim ("losartana 50") também sai, para a categoria do remédio valer em qualquer dose.
 */
function lerTermo(termo, tipo) {
  if (tipo !== 'farmacia') { const t = separarFator(normalizar(termo)); return { t, toks: pedacos(t) }; }
  const { nome, doses } = separarDose(termo);
  let t = separarFator(normalizar(nome)), numero = null;
  if (!t) return { t: normalizar(termo), toks: pedacos(termo) };
  const solto = /^(.*[a-z].*) (\d+(?:[.,]\d+)?)$/.exec(t);
  if (solto) [, t, numero] = solto;
  return { t, toks: pedacos(t), doses: doses.length ? doses : null, numero };
}

// "limoes" -> "limao", "papeis" -> "papel", "infantis" -> "infantil", "amendoins" -> "amendoim", "licores" -> "licor"
const PLURAIS = [[/[oa]es$/, 'ao'], [/([aeou])is$/, '$1l'], [/(\w{4})is$/, '$1il'], [/ns$/, 'm'], [/([rsz])es$/, '$1'], [/ies$/, 'y'], [/s$/, '']];
/** A palavra no singular, se é assim que o catálogo mais a escreve: "cervejas" -> "cerveja". Doss e Aires são remédios. */
function noSingular(indice, w) {
  if (w.length < 4 || !/[^s]s$/.test(w) || ehNomeDeRemedio(indice, w)) return w;
  const vezes = (x) => indice.vocab.get(x) ?? 0;
  const formas = PLURAIS.filter(([fim]) => fim.test(w)).map(([fim, por]) => w.replace(fim, por));
  return formas.reduce((melhor, x) => (vezes(x) > vezes(melhor) ? x : melhor), w);
}
const tudoNoSingular = (indice, t) => t.split(' ').map((w) => noSingular(indice, w)).join(' ');
const semDobra = (w) => w.replace(/(.)\1/g, '$1');
/** "macarao" está num cadastro, com o mesmo erro de quem digitou: a grafia comum é outra. */
export function grafiaComum(indice, w) {
  const vezes = indice.vocab.get(w), certa = w.length > 4 && vezes <= 2 && indice.vocabFon?.get(fonetica(w));
  return certa && semDobra(certa) === semDobra(w) && indice.vocab.get(certa) >= 20 * vezes ? certa : w;
}
/** Quem pede "cervejas" quer tanto a "Cerveja Lata" quanto o "Kit Cervejas"; e "mussarela" também se escreve "muçarela". */
function formas(indice, x) {
  const t = tudoNoSingular(indice, x.t), outra = t.replace(/\bmu(?:c|ss)arela\b/, (w) => (w === 'mucarela' ? 'mussarela' : 'mucarela'));
  return [...new Set([t, x.t, outra, t.split(' ').map((w) => grafiaComum(indice, w)).join(' ')])].map((f) => (f === x.t ? x : { ...x, t: f, toks: pedacos(f) }));
}

// ---------- como um produto casa com um termo ----------

const numeros = new Map(); // "5kg" -> a expressão que o acha em "5kg" e em "5 Kg"
const POR_EXTENSO = { kg: 'k(?:gs?|ilos?)?(?![a-z])', g: 'g(?:rs?|ramas?)?(?![a-z])', l: 'l(?:ts?|itros?)?(?![a-z])' };
function temNumero(nome, t) {
  let r = numeros.get(t);
  if (!r) {
    const [, n, un] = /^([\d.,]+)(.*)$/.exec(t);
    // "2000" também está escrito "2.000"
    const escrito = n.replace(/^(\d{1,3})[.,]?(\d{3})$/, '$1[.,]?$2').replace(/(\d)[.,](\d)/g, '$1[.,]$2');
    if (numeros.size > 500) numeros.clear();
    // sem unidade no pedido vale qualquer uma: "arroz 5" acha "5kg", mas nem "50" nem "2,5"
    numeros.set(t, (r = new RegExp(`(?:^| )${escrito}(?![\\d.,]) ?${POR_EXTENSO[un] || un}`)));
  }
  return r.test(nome);
}
// letra solta só vale como palavra inteira: "vitamina d" não é "Vitamina C Drogaria"
const temPedaco = (nome, t) => (/^\d/.test(t) ? temNumero(nome, t) : t.length > 1 ? contemPrefixo(nome, t) : ` ${nome} `.includes(` ${t} `));

function pontosDoTermo(l, termo, toks, tipo) {
  if (contemFrase(l.n, termo)) {
    // já o remédio é pedido pela marca: "Dorflex" é o produto, não só quem o fabrica
    if (soNaMarca(l, termo) && !(tipo === 'farmacia' && setorDe(l.c, tipo) === 'medicamentos')) return 0;
    return l.n.startsWith(termo) ? 1 : 0.9;
  }
  if (toks.length > 1 && toks.every((t) => temPedaco(l.n, t))) return toks.some((t) => /^[a-z]{2,3}$/.test(t) && !contemFrase(l.n, t)) ? COMECO : 0.7;
  return 0;
}
// "protetor solar com cor" acha também o corporal, mas depois: de palavra tão curta, o começo diz pouco
const COMECO = 0.6;

/**
 * O termo só aparece no nome dentro da marca? Então não diz o que o produto é:
 * "músculo" em "Desengordurante Mr. Músculo", "leite" em "Desodorante Leite de Rosas".
 */
export function soNaMarca(l, termo) {
  if (!l.m || !l.m.includes(termo)) return false; // atalho: quase nenhum produto chega aqui
  const marca = palavras(l.m).join(' ');
  const nome = ` ${palavras(l.n).join(' ')} `;
  if (!contemFrase(marca, termo) || !nome.includes(` ${marca} `)) return false;
  return !contemFrase(nome.split(` ${marca} `).join(' ').trim(), termo);
}

export function temMarca(l, marca) {
  if (!marca) return false;
  return l.m === marca || contemFrase(l.n, marca) || (l.m && (l.m.startsWith(marca + ' ') || l.m.endsWith(' ' + marca)));
}

/** A Coca-Cola fabrica a Fanta, mas quem busca Coca-Cola não quer Fanta: a marca pedida tem de estar no nome. */
function marcaNoNome(l, marca) {
  const ws = palavras(marca), longas = ws.filter((w) => w.length > 3);
  return (longas.length ? longas : ws).some((w) => l.n.includes(w));
}

/** Só os produtos dessa loja, ou dessas; null = de todas. */
export const daLoja = (mercado) => { const lojas = mercado && new Set([mercado].flat()); return (l) => !lojas || lojas.has(l.mercado); };

// nestas, o nome sozinho é uma coisa só: leite não é o fermentado, ovo não é o de codorna, batata não é a doce
const SO_ELA = new Set(['leite', 'ovo', 'batata']);
// e estas não são nome de comida: "creme" não é o de ricota, nem "barra" a de proteína
const VAGAS = new Set(['creme', 'barra', 'pasta', 'bebida', 'composto', 'complemento', 'semente', 'file', 'steak']);
// o que se diz de uma delas sem que ela vire outra: "leite integral" ainda é leite, "leite de coco" não
const AINDA_E = /^(?:(leite) (?:integral|uht|longa vida|tipo [abc]|fresco|gelado)|(ovo)s? (?:brancos?|vermelhos?|caipiras?|grandes?|jumbo|extra)|(batata)s? (?:inglesas?|lavadas?|asterix|comum))$/;
// quem busca "frango" ou "carne" quer os cortes; a orelha, o fígado e o salgado, só quando diz
const MIUDO = /^(?:figado|moela|coracao|orelha|pe|bucho|lingua|rabo|joelho|pate) |salgad[oa] $/;
const nomeDaComida = (t) => `${palavrasDaComida(t).join(' ')} `;
const NOMES = ALIMENTOS.map((a) => [nomeDaComida(a.nome), a]);
const ehSalgado = (a) => Boolean(a) && /\bsalgad[oa]\b/.test(a.nome);

/**
 * A comida que a busca diz com todas as letras, pela tabela de src/alimentos.js: "leite" é o leite, e não o doce nem o
 * condensado; "carne" são os cortes, que quase nunca têm a palavra no nome.
 * @returns {Set<object>|null} as comidas da tabela; null = não é o nome de uma
 */
function comidasDitas(termo) {
  const nome = nomeDaComida(termo);
  if (!nome.trim() || VAGAS.has(nome.trim())) return null;
  const comecam = NOMES.filter(([n]) => n === nome || (n.startsWith(nome) && !MIUDO.test(n)));
  const grupos = new Set(comecam.filter(([n]) => n === nome).map(([, a]) => a.grupo));
  if (grupos.size && SO_ELA.has(nome.trim())) return new Set(ALIMENTOS.filter((a) => grupos.has(a.grupo)));
  const prateleiras = grupos.size ? [] : lerComidas(termo);
  if (prateleiras.length && prateleiras.every((c) => c.classes)) {
    return new Set(NOMES.filter(([n, a]) => prateleiras.some((c) => naPrateleira(c, a)) && !MIUDO.test(n)).map(([, a]) => a));
  }
  return comecam.length ? new Set(comecam.map(([, a]) => a)) : null;
}

// Hortifrúti: quantos gramas tem, mais ou menos, uma peça ou um maço. Só serve para pôr em ordem, numa lista por quilo, o
// que a loja vende por unidade; o preço que a tela mostra é sempre o dela.
const FEIRA = new Map(Object.entries({
  abacate: 500, abacaxi: 1500, abobora: 2000, abobrinha: 250, acelga: 1000, agriao: 200, alecrim: 30, alface: 250, alho: 50, ameixa: 60,
  banana: 120, batata: 150, berinjela: 300, beterraba: 150, brocolis: 350, caqui: 150, cebola: 150, cebolinha: 100, cenoura: 120, chuchu: 300,
  coentro: 100, couve: 250, escarola: 350, espinafre: 250, gengibre: 100, goiaba: 170, hortela: 50, inhame: 200, jilo: 40, kiwi: 80, laranja: 180,
  limao: 90, maca: 140, mamao: 500, mandioca: 400, manga: 400, manjericao: 50, maracuja: 150, melancia: 8000, melao: 1500, morango: 250, nabo: 200,
  pepino: 250, pera: 170, pessego: 120, pimentao: 180, rabanete: 150, repolho: 1200, rucula: 200, salsa: 100, salsao: 500, tangerina: 130, tomate: 130,
}));
// a fruta que virou outra coisa: "abacaxi" é a fruta, e não a calda
const PREPARADA = /\b(?:sem pele|alho cebola|congelad[oa]s?|calda|conserva|polpa|doce|geleia|desidratad[oa]s?|passas?|chips|cristalizad[oa]s?|crispy|frit[oa]s?|picad[oa]s?|triturad[oa]s?|em (?:po|pasta|creme)|creme de|granulad[oa]s?|flocos|palha|pelados?|secos?|molho|extrato|cubos|vinagre|pre cozid[oa]s?)\b/;
const peca = (l) => FEIRA.get(l.n.split(' ')[0]);
// sem dizer mais nada, é o comum: "café" é o de coar, "sal", o refinado, e "ração", a seca
const INCOMUM = new Map([
  ['cafe', /\b(?:soluvel|instantaneo|capsulas?|cappuccino|gelado|com leite|drip|sach[ea]s?)\b/],
  ['sal', /\b(?:grosso|rosa|light|marinho|temperado|himalaia|defumado|negro|parrill\w+|amoniaco|frutas?)\b/],
  ['achocolatado', /\d ?(?:ml|l)\b|\b(?:pronto|liquido)\b/], ['racao', /\b(?:umid[oa]s?|sach[ea]s?|pates?|latas?|molho|petiscos?)\b/], ['cha', /\d ?(?:ml|l)\b|\b(?:gelado|mate|matte)\b/],
]);
// na busca, todo arroz é arroz; para escolher um só, é o branco. Feijão é o de cozinhar, e farinha, a de trigo
const INCOMUM_PARA_LEVAR = new Map([
  ['arroz', /\b(?:integral|arboreo|japones|sushi|negro|preto|vermelho|basmati|jasmim?n?e?|graos|selvagem|doce|pronto|carreteiro|temperado|cozido)\b/],
  ['feijao', /\b(?:prontos?|cozidos?|lata|tropeiro|fradinho|brancos?|rajado|jalo|vermelho|azuki|adzuki|de corda|verdes?|rosinha|bolinha)\b|\b[1-4]\d\d ?g\b/], // com menos de meio quilo, é o cozido
  ['farinha', /\b(?:rosca|milho|lactea|panko|aveia|arroz|linhaca|amendoas?|amendoim|coco|centeio|soja|tapioca|temperada|mand|mandioca|integral)\b/],
]);
/** "abacaxi", "batata lavada": o que se pede é a fruta ou a verdura, e não o que tem o gosto dela? */
export const ehDaFeira = (termo) => FEIRA.has(termo.split(' ')[0]) && !PREPARADA.test(termo);

// o tipo escrito antes não muda o que o produto é: quem pede guaraná, espaguete ou shoyu quer um destes
const TIPO_ANTES = /^(?:refrigerante (?=guarana|coca|cola\b|fanta|sprite|pepsi|kuat|sukita|soda|tubaina|itubaina|dolly|schweppes)|macarrao (?=espaguete|spaghetti|penne|parafuso|fus+il+i|talharim|ninho|gravat|lamen)|linguica (?=calabresa|toscana)|limpador (?=multi)|queijo (?=parmesao|provolone|gorgonzola|minas|coalho|cheddar|brie|gouda|mucarela|mussarela|cottage)|molho (?:de soja )?(?=shoyu|ingles)|goma (?:pronta )?(?:de |para )?(?=tapioca)|embutido de )/;
export const semTipo = (nome) => nome.replace(TIPO_ANTES, '');

/** "água com gás" não é a sem gás, nem "manteiga sem sal", a com sal: o contrário do que o pedido diz. */
const contrario = (texto) => [...normalizar(texto).matchAll(/\b(com|sem) ([a-z]{3,})/g)]
  .flatMap(([, c, w]) => (c === 'com' ? [`sem ${w}`, `s ${w}`] : [`com ${w}`, `c ${w}`]));

// "Caixa 40x100g", "30g Ref. 1800 un": quando o nome multiplica, o preço pode ser o de uma só
const MULTIPLICA = /\d ?x ?\d|\bref\b/;

/** Como comparar quem casou com o pedido, conforme o critério que a pessoa disse (src/criterio.js). */
function comparador(ordenar, xs) {
  const preco = (a, b) => a.l.preco - b.l.preco;
  if (ordenar === 'preco') return (a, b) => a.nivel - b.nivel || preco(a, b);
  if (ordenar === 'desconto') return (a, b) => a.nivel - b.nivel || b.l.oferta - a.l.oferta || b.l.ordem - a.l.ordem || preco(a, b);
  if (ordenar === 'unidade') {
    // o sabão em pó se compara por quilo e o líquido por litro: vêm primeiro os da medida mais comum
    const votos = Map.groupBy(xs.filter((x) => x.l.disp && !x.nivel && x.l.unit > 0), (x) => x.l.un);
    const [un, iguais = []] = [...votos].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
    // a um décimo do preço dos outros, a caixa é erro de cadastro; já o genérico custa mesmo um décimo da marca
    const suspeito = (iguais.map((x) => x.l.unit).sort((a, b) => a - b)[iguais.length >> 1] ?? 0) / 10;
    const certo = (l) => l.unit > suspeito || (l.unit > 0 && !MULTIPLICA.test(l.n));
    const conta = ({ l }) => (certo(l) ? [Number(l.un !== un), l.unit] : !l.unit && peca(l) ? [0, (l.preco / peca(l)) * 1000] : [2, 0]);
    const contas = new Map(xs.map((x) => [x, conta(x)]));
    return (a, b) => { const [ga, va] = contas.get(a), [gb, vb] = contas.get(b); return a.nivel - b.nivel || ga - gb || va - vb || preco(a, b); };
  }
  return (a, b) => Math.round(b.forca * 10) - Math.round(a.forca * 10) || preco(a, b);
}

// "Arroz para Cachorros", ração; já o vinho Gato Negro e o molho para cachorro-quente são de gente
const PARA_BICHO = /\bracao\b|\b(?:para|p) (?:caes|cao|gatos?|cachorros?(?! quente)|pets?)\b/;
const PEDE_BICHO = /\b(?:racao|caes|cao|gatos?|cachorros?|pets?|dogs?|cats?|filhotes?|animais|animal)\b/;
export const ehDeBicho = (l) => /^pet\b/.test(l.c || '') || PARA_BICHO.test(l.n);

/**
 * Aplica um grupo da interpretação ao índice e devolve os produtos em ordem.
 * @param grupo { marca, termos, evitar, substancia? }: com a substância, as outras marcas são só do mesmo remédio
 * @param o.mercado só os produtos dessa loja (ou dessas)
 * @param o.serve   (linha, { direto, ehMarca }) => boolean: quem monta o carrinho recusa o que não pode entrar
 * @param o.escolher é para levar um deles (carrinho): o mais comum vem antes
 * @param o.limite  quantos produtos, no máximo
 * @param o.ordenar 'preco' | 'unidade' | 'desconto' | 'relevancia' (o padrão)
 */
export function casarGrupo(indice, grupo, { mercado, serve = null, escolher = false, limite = MAX_POR_GRUPO, ordenar = 'relevancia' } = {}) {
  const marca = normalizar(grupo.marca || '');
  const pedidos = (grupo.termos || []).map((t) => lerTermo(t, indice.tipo)).filter((x) => x.t);
  const termos = pedidos.flatMap((x) => formas(indice, x));
  const evitar = [...(grupo.evitar || []).map(normalizar).filter(Boolean), ...pedidos.flatMap(({ t }) => contrario(t))];
  const ruim = (l) => evitar.some((e) => contemFrase(l.n, e));
  const so = indice.tipo !== 'farmacia' && pedidos.length === 1 ? termos[0].t : null;
  const ditas = so && comidasDitas(so);
  const ehDita = (l) => ditas !== null && ditas.has(alimentoDaLinha(l));
  // "leite integral" não está na tabela, mas é leite: o condensado integral vem depois. E "abacaxi" é a fruta
  const base = so && !ditas ? comidasDitas(AINDA_E.exec(so)?.slice(1).find(Boolean) ?? '') : null;
  const ehBase = (l) => base !== null && base.has(alimentoDaLinha(l));
  const daFeira = so !== null && ehDaFeira(so);
  const semSal = so !== null && !/salgad/.test(so); // e o "pernil suíno" é o fresco
  const [oQue] = (so ?? '').split(' '), incomum = INCOMUM.get(oQue) ?? (escolher && INCOMUM_PARA_LEVAR.get(oQue));
  const foraDoComum = (l) => Boolean(incomum) && incomum.test(l.n) && !incomum.test(so);
  const outraCoisa = (l) => (base !== null && !ehBase(l)) || (daFeira && PREPARADA.test(l.n)) || foraDoComum(l) || (semSal && /salgad/.test(l.n) && ehSalgado(alimentoDaLinha(l)));

  // 1) quem casa direto com o tipo de produto
  const diretos = new Map();
  const votam = [], votos = new Map();
  for (const l of indice.linhas) {
    let p = 0, peloNome = false;
    for (const { t, toks, doses, numero } of termos) {
      const x = pontosDoTermo(l, t, toks, indice.tipo);
      if (x > 0) peloNome = true;
      if (x > p && (!doses || temDoses(l, doses)) && (!numero || temNumero(l.n, numero))) p = x;
    }
    if (ehDita(l)) { p = peloNome ? 1.2 : 0.8; peloNome = true; }
    if (!peloNome || ruim(l)) continue;
    if (p > 0) diretos.set(l, p);
    if (l.fina) votam.push(l); // a categoria é do remédio, em qualquer dose
  }
  // coisa de bicho só entra em busca de gente quando é dela que se fala: quase toda "areia" é a do gato, e quem
  // busca "sanol" quer o xampu de cachorro. Já "salmão" e "carne seca" são comida, por mais ração que haja com o nome
  const bichos = new Set([...diretos.keys()].filter((l) => ehDeBicho(l) && !temMarca(l, marca)));
  const basta = termos.every(({ toks: [w] }) => w && ehComida(w)) ? 1 : 1 / 3;
  if (bichos.size >= diretos.size * basta || termos.some(({ t }) => PEDE_BICHO.test(t))) bichos.clear();
  for (const l of bichos) diretos.delete(l);
  for (const l of votam) if (!bichos.has(l)) votos.set(l.k, (votos.get(l.k) || 0) + 1);
  // 2) categorias em que a maioria casa: os demais produtos delas são do mesmo tipo
  const dominantes = new Set();
  for (const [k, n] of votos) if (n >= 3 && n / indice.porCategoria.get(k) >= 0.5) dominantes.add(k);
  // e os setores delas, mercado a mercado (cada um arquiva diferente: linguiça é "frios" num e "carnes"
  // noutro): acerto fora desses setores é coincidência de nome ("picanha" no miojo sabor picanha, "frango"
  // na ração). Mercado sem categoria fina (o Tenda) não vota e não é cortado; setor desconhecido também não.
  const setores = new Map();
  for (const k of dominantes) {
    const i = k.indexOf('|');
    const m = k.slice(0, i);
    if (!setores.has(m)) setores.set(m, new Set());
    setores.get(m).add(setorDe(k.slice(i + 1), indice.tipo));
  }
  // a Drogaria São Paulo divide a mesma vitamina entre "Medicamentos" e "Vitaminas"
  for (const s of setores.values()) if (s.has('medicamentos') || s.has('vitaminas')) s.add('medicamentos').add('vitaminas');
  const setorDaLinha = (l) => (l.s ??= setorDe(l.c, indice.tipo));
  // o que é de bicho e ficou é o que a pessoa pediu, pela marca ou pelo nome: a prateleira dele também vale
  for (const l of diretos.keys()) if (ehDeBicho(l)) setores.get(l.mercado)?.add(setorDaLinha(l));
  const foraDoSetor = (l) => {
    const doMercado = setores.get(l.mercado);
    return !!doMercado && !doMercado.has('outros') && setorDaLinha(l) !== 'outros' && !doMercado.has(setorDaLinha(l));
  };

  // Remédio que está só na mesma categoria precisa ser a mesma substância, na dose pedida: a categoria pode ser
  // a classe ("Diuréticos") ou estar errada no próprio site (há olanzapina arquivada em "Enalapril").
  const todosComDose = termos.length > 0 && termos.every((x) => x.doses || x.numero);
  let substancias = null;
  const mesmoRemedio = (l) => {
    if (indice.tipo !== 'farmacia' || setorDaLinha(l) !== 'medicamentos') return true;
    const { de } = principiosDe(indice);
    substancias ??= new Set([...diretos.keys()].map(de).filter(Boolean));
    return substancias.has(de(l)) && (!todosComDose || termos.some((x) => (!x.doses || temDoses(l, x.doses)) && (!x.numero || temNumero(l.n, x.numero))));
  };

  // remédio pedido pela substância ("loratadina"): quem é só ela vem antes das associações
  const pedida = indice.tipo !== 'farmacia' ? null
    : grupo.substancia || termos.map(({ t }) => (principiosDe(indice).conhece(t) ? principiosDe(indice).doNome(t)?.chave : null)).find(Boolean) || null;
  const pureza = (l) => (pedida && setorDaLinha(l) === 'medicamentos' ? (principiosDe(indice).de(l) === pedida ? 1 : 0.6) : null);
  // dito só o nome da substância, tanto faz como a caixa o escreve: "cefadroxila" é também o Cefadroxil
  const soEla = pedida !== null && termos.some(({ t }) => principiosDe(indice).conhece(t));

  const comecos = termos.map(({ t }) => t.split(' ')[0]);
  const comeca = (l) => comecos.some((w) => l.n.startsWith(w) || semTipo(l.n).startsWith(w));
  // "Molho de Tomate" está na categoria dos tomates, mas havendo quem se chame tomate, tomate são eles
  const temQuemComeca = [...diretos.keys()].filter((l) => l.disp && comeca(l)).length >= 3;
  const saida = [], naLoja = daLoja(mercado);
  for (const l of indice.linhas) {
    if (!naLoja(l)) continue;
    const dita = ehDita(l);
    const direto = diretos.has(l) && (dita || ehBase(l) || !foraDoSetor(l)) ? diretos.get(l) : 0;
    const porCategoria = !direto && l.fina && dominantes.has(l.k) && !ruim(l) && !bichos.has(l) && mesmoRemedio(l);
    const ehTipo = direto > 0 || porCategoria;
    const ehMarca = temMarca(l, marca);
    if (serve && !serve(l, { direto: direto > 0, ehMarca })) continue;
    if (grupo.substancia && !ehMarca && setorDaLinha(l) === 'medicamentos' && principiosDe(indice).de(l) !== grupo.substancia) continue;
    let faixa;
    if (!termos.length) faixa = ehMarca ? 1 : 0; // a pessoa só deu a marca
    else if (ehTipo && ehMarca) faixa = 1;
    else if (ehTipo) faixa = marca ? 2 : 1;
    else if (ehMarca) faixa = 3;
    else faixa = 0;
    if (!faixa) continue;
    // fora de categoria dominante, um acerto direto vale um pouco menos (ex.: "leite" em "doce de leite")
    const doFabricante = faixa === 1 && marca !== '' && !marcaNoNome(l, marca);
    const outra = outraCoisa(l);
    const puro = pureza(l);
    const forca = (direto ? puro ?? direto * (dominantes.size && l.fina && !dominantes.has(l.k) ? 0.8 : 1) : 0.5) * (doFabricante ? 0.7 : 1) * (outra ? 0.9 : 1);
    // com critério ("o mais barato"), coincidência de nome não pode ir para o topo: "Biscoito de Arroz" não é arroz
    const eOQueSeBuscou = comeca(l) || (dominantes.has(l.k) && !temQuemComeca) || setorDaLinha(l) === 'medicamentos';
    const nivel = (dita || (soEla && puro === 1) ? Number(foraDoComum(l)) / 2 : (direto ? Number(!eOQueSeBuscou) : 2) + Number(ditas !== null) + (outra ? 0.5 : 0))
      + Number(doFabricante) + Number(direto === COMECO) + Number(marca === '' && puro === 0.6); // e quem pede paracetamol não quer a associação com relaxante
    saida.push({ l, faixa, forca, nivel });
  }
  const comparar = comparador(ordenar, saida);
  saida.sort((a, b) => a.faixa - b.faixa || b.l.disp - a.l.disp || comparar(a, b));
  return {
    total: saida.length,
    daMarca: saida.filter((x) => x.faixa === 1 && marca).length,
    // nivel: 0 = é o que se pediu; meio, é, mas já preparado; de 1 em diante, só parece
    itens: saida.slice(0, limite).map((x) => ({ fonte: x.l.fonte, item: x.l.item, faixa: x.faixa, nivel: x.nivel })),
  };
}

// ---------- modo simples (sem IA) ----------

// como se fala, e o catálogo não escreve
const FALADO = [
  [FATOR, 'fps '], [/\bbolachas?\b/g, 'biscoito'], [/\bmiojos?\b/g, 'macarrao instantaneo'], [/\bpastas? de dentes?\b/g, 'creme dental'], [/\bcandida\b/g, 'agua sanitaria'],
  [/\bpingas?\b/g, 'cachaca'], [/\brefris?\b/g, 'refrigerante'], [/\b(?:cervas?|brejas?)\b/g, 'cerveja'], [/\bxampus?\b/g, 'shampoo'], [/\bcatchups?\b/g, 'ketchup'],
  [/\basinhas?\b/g, 'asa'], [/\bsalsinhas?\b/g, 'salsa'], [/\bmacaxeiras?\b|^aipi[mn]s?\b/g, 'mandioca'], [/\bleites? (?:de|em) caix(?:inh)?as?\b/g, 'leite longa vida'],
  [/^(?:queijos? )?(?:mussarelas?|mucarelas?|mozz?arell?as?)\b/g, 'queijo mucarela'], [/^queijos? brancos?\b/g, 'queijo minas'],
  [/\bracao (?:(?:de|para|pra|pro|p) (?:cachorros?|caes|cao|dogs?)|cachorros?|cao)\b/g, 'racao caes'],
  [/\b(?:(?:meia|uma|\d+) )?(?:cartela|bandeja|pente|duzia)s? (?:de |com )?(?=ovos?\b)/g, ''],
  [/^calabresas?\b/g, 'linguica calabresa'], [/^(?:molhos? )?shoyus?\b/g, 'molho shoyu'], [/^colora[ul]\b/g, 'colorifico'],
  [/\b(?:filmes? plasticos?|papel filme|plasticos? filme)\b/g, 'filme pvc'], [/^(?:tangerina|bergamota|pon[ck]an|mexirica)s?$/g, 'mexerica'],
  [/^(biscoito|queijo mucarela) (rechead|salgad|fatiad|ralad)as?\b/g, '$1 $2o'], // a bolacha era recheada; o biscoito é recheado
];
/** O pedido com as palavras do catálogo: "bolacha" -> "biscoito", "pasta de dente" -> "creme dental". */
export const comoNoCatalogo = (texto) => FALADO.reduce((t, [de, para]) => t.replace(de, para), normalizar(texto));

/** A palavra como o catálogo a escreve: "nescal" -> "nescau". */
export function corrigir(indice, tok) {
  if (indice.vocab.has(tok) || tok.length < 4 || /^\d/.test(tok)) return tok;
  const uma = noSingular(indice, tok);
  if (uma !== tok) return uma;
  const som = indice.vocabFon.get(fonetica(tok));
  if (som) return som;
  const max = tok.length >= 7 ? 2 : 1;
  let melhor = null;
  for (const [w, n] of indice.vocab) {
    if (n < 2 || Math.abs(w.length - tok.length) > max || w[0] !== tok[0]) continue;
    const d = distancia(w, tok, max);
    if (d > max) continue;
    if (!melhor || d < melhor.d || (d === melhor.d && n > melhor.n)) melhor = { w, d, n };
  }
  return melhor ? melhor.w : tok;
}

/**
 * O que já está nos nomes dos produtos não é marca escrita errado: "leite" não é Elite, "vinho" não é Ninho, nem "velas",
 * Vegas. No mercado, uma ou duas vezes ainda pode ser erro de quem cadastrou.
 */
function jaTemNome(indice, dito) {
  const texto = tudoNoSingular(indice, dito);
  if (indice.tipo === 'farmacia') return texto.split(' ').every((w) => indice.vocab.has(w));
  if (!texto.includes(' ')) return indice.vocab.get(texto) >= 3;
  let vezes = 0;
  return indice.linhas.some((l) => contemFrase(l.n, texto) && ++vezes >= 3);
}

function acharMarca(indice, texto) {
  if (indice.marcas.has(texto)) return texto;
  if (jaTemNome(indice, texto)) return null;
  const fon = indice.marcasFon.get(fonetica(texto));
  if (fon) return fon;
  if (texto.length < 5) return null;
  let melhor = null;
  for (const [m, n] of indice.marcas) {
    if (Math.abs(m.length - texto.length) > 1) continue;
    const d = distancia(m, texto, 1);
    if (d <= 1 && (!melhor || n > melhor.n)) melhor = { m, n };
  }
  return melhor?.m ?? null;
}

const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'em', 'com', 'para', 'e', 'a', 'o', 'p', 'c', 'sem', 'tipo', 'sabor']);

/**
 * "O que essa marca é": a categoria em que ela pesa mais (fatia dos produtos da categoria),
 * e as palavras com que os produtos dessa categoria costumam começar.
 * Nescau -> achocolatado em pó (28% da prateleira), não cereais (15%).
 */
function tipoDaMarca(indice, marca) {
  const conta = new Map();
  for (const l of indice.linhas) if (l.m === marca && l.fina) conta.set(l.k, (conta.get(l.k) || 0) + 1);
  let melhor = null;
  for (const [k, n] of conta) {
    const fatia = n / indice.porCategoria.get(k);
    const nota = fatia * Math.min(n, 4); // 1 produto sozinho numa categoria pequena não decide
    if (!melhor || nota > melhor.nota) melhor = { k, n, nota };
  }
  if (!melhor) return null;
  // como os produtos dessa categoria começam: "achocolatado em po", "la de aco", "esponja"
  const comecos = new Map();
  let total = 0;
  for (const l of indice.linhas) {
    if (l.k !== melhor.k) continue;
    total++;
    const toks = l.n.split(' ');
    const marcaToks = new Set((l.m || '').split(' '));
    const cabeca = [];
    for (const t of toks) {
      if (marcaToks.has(t) || /\d/.test(t) || cabeca.length >= 3) break;
      cabeca.push(t);
    }
    while (cabeca.length && LIGACAO.has(cabeca[cabeca.length - 1])) cabeca.pop();
    if (!cabeca.length) continue;
    // conta o começo inteiro e a primeira palavra (se ela disser algo sozinha)
    const chaves = new Set([cabeca.join(' ')]);
    if (cabeca[0].length >= 5) chaves.add(cabeca[0]);
    for (const c of chaves) comecos.set(c, (comecos.get(c) || 0) + 1);
  }
  const ordenados = [...comecos].filter(([, n]) => n >= 2 && n / total >= 0.12).sort((x, y) => y[1] - x[1]);
  // se "esponja" já entrou, "esponja multiuso" não acrescenta nada
  const termos = [];
  for (const [c] of ordenados) {
    if (termos.some((t) => c.startsWith(t + ' ') || c === t)) continue;
    termos.push(c);
    if (termos.length >= 4) break;
  }
  const folha = indice.escrita?.categorias.get(melhor.k) || melhor.k.split('|')[1].split(' > ').pop();
  return { folha: folha.toLowerCase(), termos };
}

/** Na farmácia a marca do remédio é o nome dele ("Concor"), e não só quem o fabrica ("Merck"). */
const ehNomeDeRemedio = (indice, t) => indice.tipo === 'farmacia' && principiosDe(indice).conhece(t) && !principiosDe(indice).doNome(t);

/**
 * De que remédio é a marca: "advil" -> ibuprofeno.
 * @returns {{ chave: string|null, nome?: string }|null} o nome como a farmácia escreve ("Ibuprofeno"); chave null =
 *   laboratório, que faz de tudo; null = a marca não é de remédio
 */
function remedioDaMarca(indice, marca) {
  if (indice.tipo !== 'farmacia') return null;
  const { de, daSubstancia } = principiosDe(indice);
  const maisComum = (xs) => [...Map.groupBy(xs, (x) => x)].sort((a, b) => b[1].length - a[1].length)[0];
  const dela = indice.linhas.filter((l) => temMarca(l, marca)).map(de).filter(Boolean);
  const [chave, votos] = maisComum(dela) ?? [];
  if (!chave) return null;
  if (votos.length * 2 <= dela.length) return new Set(dela).size > 4 ? { chave: null } : null;
  const [folha] = maisComum(daSubstancia(chave).filter((l) => MERCADOS[l.mercado]?.porPrincipio && l.fina).map((l) => l.k)) ?? [];
  return { chave, nome: indice.escrita?.categorias.get(folha) || comoTermo(chave) };
}

/** Sem IA: corrige a digitação e, se for uma marca, descobre pelos próprios dados o que ela é. */
export function interpretarSimples(indice, consulta) {
  const r = lerSimples(indice, consulta), evitar = contrario(consulta);
  return evitar.length ? { ...r, grupos: r.grupos.map((g) => ({ ...g, evitar })) } : r;
}

function lerSimples(indice, consulta) {
  const dito = indice.tipo === 'farmacia' ? consulta : comoNoCatalogo(consulta); // na farmácia, "cândida" é a doença
  const toks = contam(dito).map((t) => corrigir(indice, t));
  const texto = toks.join(' ');
  if (!texto) return { modo: 'simples', entendi: '', grupos: [] };
  const titulo = (t) => t.replace(/^./, (c) => c.toUpperCase());
  // o índice não tem acento; para mostrar, cada palavra volta a ser escrita como nos produtos
  const frase = (t) => t.split(' ').map((w) => indice.escrita?.palavras.get(w) || w).join(' ');
  const nomeMarca = (m) => indice.escrita?.marcas.get(m) || titulo(m);
  const soMarca = (m) => ({ modo: 'simples', entendi: `Busca simples pela marca ${nomeMarca(m)}.`, grupos: [{ titulo: nomeMarca(m), marca: nomeMarca(m), termos: [], evitar: [] }] });
  /** Marca de remédio: as outras marcas são as da mesma substância, na mesma dose ou forma (`resto`). */
  const deRemedio = (m, resto = '') => {
    const r = remedioDaMarca(indice, m);
    if (!r?.chave) return r && !resto ? soMarca(m) : null;
    if (r.chave.startsWith('vitamina')) resto = resto.replace(/(?:^| )[a-k]\d{0,2}(?= |$)/g, '').trim(); // "addera d3" já é a vitamina D
    return {
      modo: 'simples',
      entendi: `Busca simples: ${nomeMarca(m)} primeiro, depois outras marcas de ${r.nome.toLowerCase()}.`,
      grupos: [{ titulo: titulo([r.nome.toLowerCase(), frase(resto)].filter(Boolean).join(' ')), marca: nomeMarca(m), termos: [comoTermo(r.chave), m].map((t) => `${t} ${resto}`.trim()), evitar: [], substancia: r.chave }],
    };
  };

  // "peixe" é comida, e não a marca de vinagre Peixe
  const comida = indice.tipo !== 'farmacia' && comidasDitas(texto) !== null;
  const marca = comida ? null : acharMarca(indice, texto) ?? (ehNomeDeRemedio(indice, texto) ? texto : null);
  if (marca) {
    const remedio = deRemedio(marca);
    if (remedio) return remedio;
    const tipo = tipoDaMarca(indice, marca);
    if (tipo && tipo.termos.length) {
      return {
        modo: 'simples',
        entendi: `Busca simples: ${nomeMarca(marca)} primeiro, depois outras marcas de ${tipo.folha}.`,
        grupos: [{ titulo: titulo(tipo.folha), marca: nomeMarca(marca), termos: tipo.termos, evitar: [] }],
      };
    }
    return soMarca(marca);
  }

  // marca + tipo na mesma busca ("leite italac"): separa os dois
  if (toks.length > 1) {
    for (let i = 0; i < toks.length; i++) {
      const m = indice.marcas.get(toks[i]) >= 3 || ehNomeDeRemedio(indice, toks[i]) ? toks[i] : null;
      if (!m) continue;
      const resto = toks.filter((_, j) => j !== i).join(' ');
      const remedio = deRemedio(m, resto);
      if (remedio) return remedio;
      if (!/(?:^| )[a-z]/.test(resto)) continue; // "omo 5": o que sobra não diz o que é
      return { modo: 'simples', entendi: `Busca simples: ${frase(resto)}, com ${nomeMarca(m)} primeiro.`, grupos: [{ titulo: titulo(frase(resto)), marca: nomeMarca(m), termos: [resto], evitar: [] }] };
    }
  }
  const corrigiu = texto !== normalizar(consulta);
  return {
    modo: 'simples', generica: !corrigiu, // a frase não diz nada que a pessoa já não saiba
    entendi: corrigiu ? `Busca simples por “${frase(texto)}”.` : 'Busca simples pelas palavras digitadas.',
    grupos: [{ titulo: titulo(frase(texto)), marca: null, termos: [texto], evitar: [] }],
  };
}

const TAMANHO_DITO = /\b(?:no? )?\d+(?:[.,]\d+)?(?: ?(?:kgs?|grs?|g|gramas?|mls?|l|lts?|litros?|uns?|unidades?|rolos?)\b|(?= *$))/g;
/** Separa o tamanho do resto da busca: "nescau 400g" -> { resto: 'nescau', tamanho: '400g' }. null = não há um dito. */
export function separarTamanhoDito(consulta) {
  const t = normalizar(consulta);
  const ditos = t.match(TAMANHO_DITO);
  const resto = t.replace(TAMANHO_DITO, ' ').replace(/\s+/g, ' ').trim();
  return ditos && /[a-z]{2}/.test(resto) ? { resto, tamanho: ditos.map((x) => x.trim()).join(' ') } : null;
}

/** Junta interpretação + índice no resultado que a tela mostra (ainda sem os cartões). */
export function resolver(indice, interpretacao, opcoes = {}) {
  const vistos = new Set();
  const grupos = [];
  for (const g of interpretacao.grupos || []) {
    const r = casarGrupo(indice, g, opcoes);
    const itens = r.itens.filter((x) => { const k = `${x.fonte}-${x.item}`; if (vistos.has(k)) return false; vistos.add(k); return true; });
    grupos.push({ titulo: g.titulo, marca: g.marca || null, total: r.total, daMarca: r.daMarca, itens });
  }
  return grupos;
}
