// O princípio ativo de cada remédio, tirado dos próprios catálogos.
//
// A Drogaria São Paulo arquiva cada remédio pela substância ("Medicamentos > Losartana Potássica"). Esse
// vocabulário lê os nomes das outras farmácias ("Aradois Losartana Potássica 50mg") e ainda ensina que nome
// comercial é o quê ("Xarelto" é rivaroxabana), sem lista escrita à mão.
//
// Com ele a busca não confunde remédios: a Rosário e a Nissei arquivam pela classe ("Diuréticos" tem várias
// substâncias), e na própria Drogaria São Paulo há olanzapina arquivada como "Enalapril".

import { palavras, setorDe } from './texto.js';
import { nomeSemMedidas } from './remedio.js';
import { MERCADOS } from './mercados/index.js';

const LIGACAO = new Set('de da do das dos e com c para p em a o ao x'.split(' '));
// o sal e a água da molécula não mudam o nome do remédio ("Cloridrato de Tansulosina" = "Tansulosina")
const SAIS = new Set(('succinato tartarato hemitartarato bitartarato maleato besilato mesilato dimesilato cloridrato dicloridrato bromidrato hidrobrometo '
  + 'hemifumarato fumarato fosfato difosfato sulfato hemissulfato nitrato mononitrato dinitrato citrato acetato valerato dipropionato propionato butirato furoato '
  + 'decanoato enantato undecilato cipionato oxalato pamoato lactato gliconato sodico sodica dissodico dissodica potassico potassica calcica calcico magnesico magnesica '
  + 'benzoato fendizoato isetionato mucato trometamina trometamol dietilamonio monoidratado monoidratada hemi sesqui di diidratado diidratada tri hidratado hidratada anidro anidra micronizado micronizada '
  + 'medoxomila cilexetila etexilato extrato seco').split(' '));
// a mesma substância com dois nomes: cada farmácia usa um
const SINONIMOS = [[/\bcolecalciferol\b|\bvitamina d3\b/g, 'vitamina d'], [/\bacido ascorbico\b/g, 'vitamina c'], [/\bclavulanato (?:de )?potassio\b/g, 'acido clavulanico']];

// o que os sites põem em volta do nome: a classe ("Analgésico e Antitérmico Novalgina") e a forma ("Flexive Creme")
const CLASSE = 'analgesicos?|antitermicos?|anti ?inflamatorios?|anti ?alergicos?|antiacidos?|antigripa(?:l|is)|antissepticos?|antifungicos?|antimicoticos?|anti ?gases|antiespas?modicos?|'
  + 'antitussigenos?|antidiarreicos?|antiemeticos?|anti ?hipertensivos?|anti ?hemorroidarios?|anticoncepciona(?:l|is)|descongestionantes?(?: nasal)?|expectorantes?|laxantes?|calmantes?|'
  + 'digestivos?|probioticos?|hepatoprotetor|protetor hepatico|anestesicos?|relaxantes? musculares?|relaxante muscular|cicatrizantes?|reidratantes?(?: oral)?|fitoterapicos?|homeopaticos?|'
  + 'medicamento|suplemento(?: alimentar| vitaminico| mineral| nutricional)*|polivitaminicos?|regulador intestinal|lubrificante(?: ocular| oftalmico)?|topico|garganta|tosse';
const FORMA = 'comprimidos?|capsulas?|drageas?|gotas?|xarope|solucao|suspensao|spray|aeross?ol|creme|pomada|gel|locao|shampoo|xampu|kit|pastilhas?|saches?|envelopes?|granulado|po|colirio|ampolas?|injetavel|'
  + 'oral|nasal|oftalmic[ao]|vaginal|dermatologic[ao]';
const IDADE = 'adulto|infantil|pediatrico';
const COMECO = new RegExp(`^(?:(?:${CLASSE}|${FORMA}|${IDADE}|e|de|para|em|com) )+(?=[a-z])`);
const FIM = new RegExp(`(?: (?:${CLASSE}|${FORMA}|${IDADE}|e|de|para|em|com|sabor))+$`);
// acabamento e vasilha: também não são o nome
const ENFEITE = new RegExp(`\\b(?:${CLASSE}|${FORMA}|genericos?|revestid[oa]s?|blister|cartelas?|caixas?|embalagem|frascos?|bisnagas?|moles?|duras?|gelatinosas?|aplicador(?:es)?|`
  + 'seringa dosadora|copo medida|unidades?|cada|e|de|da|do|das|dos|com|para|p|em|o|ao|x)\\b', 'g');

/** "Vitamina C" é uma palavra só: sozinhos, "vitamina" e "c" não dizem nada. */
const juntar = (t) => t.replace(/\b(vitamina|complexo) ([a-z]\d{0,2})\b/g, '$1$2');

/** De volta a um trecho que casa com os nomes: "vitaminac" -> "vitamina c". */
export const comoTermo = (t) => t.replace(/\b(vitamina|complexo)([a-z]\d{0,2})\b/g, '$1 $2');

/** As palavras que dizem qual é a substância: sem o sal, sem a água, sem ligação. */
export const essencia = (texto) => {
  const t = SINONIMOS.reduce((s, [r, nome]) => s.replace(r, nome), palavras(texto).join(' '));
  return [...new Set(juntar(t).split(' '))].filter((w) => w && !LIGACAO.has(w) && !SAIS.has(w));
};

/** O nome do produto sem dose, quantidade, classe e forma: "Analgésico Novalgina 1g 10 Comprimidos" -> "novalgina". */
export function nomeCurto(nome) {
  // "leve 8 pague 6" é o pacote; já em "fluxo leve 8 unidades" a palavra é do produto
  const ws = juntar(palavras(nome).join(' ').replace(/^kit (?:com )?\d+ (?:un(?:idades?)? )?(?=[a-z]{3})/, '').replace(/(?<=[a-z]{3}) (?:sabor .*|leve \d+(?: e)?(?: pague .*)?)$/, '')).split(' ');
  const numero = ws.findIndex((w) => /^\d/.test(w));
  const inteiro = (numero > 0 ? ws.slice(0, numero) : ws.filter((w) => !/^\d/.test(w))).join(' ');
  const curto = inteiro.replace(COMECO, '').replace(FIM, '');
  return essencia(curto || inteiro).join(' ');
}

const ehRemedio = (l) => setorDe(l.c, 'farmacia') === 'medicamentos';

/**
 * O vocabulário de uma praça.
 * @param linhas as do índice da busca: { mercado, nome, c: categoria, p: produto }
 */
export function criarPrincipios(linhas) {
  const porPalavra = new Map(); // palavra -> princípios que a têm
  const chaves = new Set();
  const remedios = linhas.filter(ehRemedio);
  const folhaDe = (l) => {
    if (!MERCADOS[l.mercado]?.porPrincipio) return null;
    const folha = l.c.split(' > ')[1] || '';
    return !folha || /^outros|nao associado/.test(folha) ? null : essencia(folha);
  };
  const chaveDe = (toks) => [...new Set(toks)].sort().join(' ');
  for (const l of remedios) {
    const toks = folhaDe(l);
    if (!toks?.length) continue;
    const chave = chaveDe(toks);
    if (chaves.has(chave)) continue;
    chaves.add(chave);
    const x = { chave, toks: [...new Set(toks)] };
    for (const w of x.toks) { if (!porPalavra.has(w)) porPalavra.set(w, []); porPalavra.get(w).push(x); }
  }

  /** O princípio escrito no nome (o mais completo: "losartana hidroclorotiazida" ganha de "losartana"). */
  function doNome(nome) {
    const ws = new Set(essencia(nome));
    let melhor = null;
    for (const w of ws) for (const x of porPalavra.get(w) || []) if ((!melhor || x.toks.length > melhor.toks.length) && x.toks.every((t) => ws.has(t))) melhor = x;
    return melhor;
  }

  // os laboratórios, tirados dos genéricos ("Genérico EMS 30 Comprimidos"), não fazem parte do nome comercial
  const vistos = new Map();
  for (const l of remedios) for (const w of (/\bgenerico ((?:[a-z]{3,} ){1,2})(?=\d)/.exec(l.n)?.[1] || '').split(' ')) if (w && !porPalavra.has(w)) vistos.set(w, (vistos.get(w) || 0) + 1);
  const laboratorio = (w) => vistos.get(w) >= 3 || w === 'farma' || w === 'pharma';

  /** O nome comercial: o que vem antes da substância. Genérico não tem. */
  function comercial(nome, p = doNome(nome)) {
    let ws = nomeCurto(nome).split(' ').filter(Boolean);
    const i = p ? ws.findIndex((w) => p.toks.includes(w)) : -1;
    if (i >= 0) ws = ws.slice(0, i);
    while (ws.length > 1 && laboratorio(ws.at(-1))) ws.pop();
    while (ws.length > 1 && laboratorio(ws[0])) ws.shift();
    return ws.join(' ');
  }

  /** O nome comercial de uma linha do índice (lido uma vez). */
  const marcaDe = (l) => (l.co ??= comercial(l.nome));

  const chaveDoRotulo = (ws, p) => [...new Set(ws)].filter((w) => w && !SAIS.has(w) && !laboratorio(w) && !p?.toks.includes(w)).sort().join(' ');
  /**
   * Tudo que o nome diz fora a substância, a dose, a forma e a quantidade: "Naridrin 12 Horas Solução Nasal 30ml" ->
   * "12 horas naridrin". É o que resta para comparar quando nenhum dos dois nomes traz a dose.
   */
  const rotulo = (nome, p = doNome(nome)) => chaveDoRotulo(
    juntar(palavras(nomeSemMedidas(nome)).join(' ')).replace(/(?<=[a-z]{3}) sabor .*$/, '').replace(/\b(?:pediatric[oa]|criancas?|kids|junior)\b/g, 'infantil').replace(ENFEITE, ' ').split(' '), p);
  const rotuloDe = (l) => (l.ro ??= rotulo(l.nome));
  /** O nome não diz nada além da marca? "Dorflex 36 comprimidos" sim; "Naridrin 12 Horas" e "Naridrin Infantil" não. */
  const simples = (l) => rotuloDe(l) === chaveDoRotulo(marcaDe(l).split(' '), null);

  // cada produto e cada nome comercial votam na substância; o que está arquivado errado perde a votação
  const porProduto = new Map(), porMarca = new Map(), escrita = new Map();
  for (const l of remedios) {
    const p = doNome(l.nome);
    escrita.set(l, p?.chave);
    l.co = comercial(l.nome, p);
    const chave = p?.chave || (folhaDe(l)?.length ? chaveDe(folhaDe(l)) : null);
    if (!chave) continue;
    if (l.p != null && !porProduto.has(l.p)) porProduto.set(l.p, chave);
    const m = l.co;
    if (!m) continue;
    if (!porMarca.has(m)) porMarca.set(m, new Map());
    porMarca.get(m).set(chave, (porMarca.get(m).get(chave) || 0) + 1);
  }
  /** A substância de uma marca, se o nome for só a marca: "Naridrin 12 Horas" não é o Naridrin comum. */
  const pelaMarca = (l) => (simples(l) ? daMarca(marcaDe(l)) : null);
  const daMarca = (m) => {
    const votos = porMarca.get(m);
    if (!votos) return null;
    const [[chave, n]] = [...votos].sort((a, b) => b[1] - a[1]);
    return n > [...votos.values()].reduce((s, v) => s + v, 0) / 2 ? chave : null;
  };

  /** O texto é só o nome de um remédio (a substância ou a marca), sem mais nada? */
  const conhece = (nome) => { const p = doNome(nome); return p ? essencia(nome).every((w) => p.toks.includes(w)) : porMarca.has(essencia(nome).join(' ')); };

  /** A substância de um remédio do índice, ou null se nada a diz. */
  const de = (l) => (l.pa !== undefined ? l.pa : (l.pa = !ehRemedio(l) ? null
    : (escrita.has(l) ? escrita.get(l) : doNome(l.nome)?.chave) || pelaMarca(l) || porProduto.get(l.p) || (folhaDe(l)?.length ? chaveDe(folhaDe(l)) : null)));

  // a mesma marca ou, nos genéricos, a mesma substância
  const nomeDe = (l) => marcaDe(l) || (de(l) ? `=${de(l)}` : '');
  let porNome = null;
  /** Os remédios vendidos com o mesmo nome, em qualquer dose, forma e farmácia. */
  const irmaos = (l) => { porNome ??= Map.groupBy(remedios, nomeDe); return (nomeDe(l) && porNome.get(nomeDe(l))) || []; };
  let porSubstancia = null;
  /** Os remédios de uma substância, com qualquer nome. */
  const daSubstancia = (chave) => (porSubstancia ??= Map.groupBy(remedios, de)).get(chave) || [];

  return { de, doNome, comercial, marcaDe, rotulo, rotuloDe, simples, irmaos, daSubstancia, conhece, total: chaves.size };
}
