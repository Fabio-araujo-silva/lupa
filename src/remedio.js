// Lê o NOME dos produtos de farmácia: separa a dose (500 mg, 50 mg/ml) do que vem na embalagem (10
// comprimidos, 20 ml, 30 g). No mercado "1 g" é um tamanho; na farmácia é a dose, e o que se compara é
// o preço de cada comprimido.
//
// Na dúvida (kit, "90g 3 unidades"), não diz tamanho nenhum: melhor sem preço por unidade do que com um errado.

import { normalizar } from './texto.js';

/** Minúsculas, sem acento, mas com a barra e o "+", que na farmácia querem dizer alguma coisa ("50mg/ml"). */
const limpar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[µμ]g/g, 'mcg').replace(/\bu\s?\.\s?i\b\.?/g, 'ui').replace(/(\d) ?u(?=\s*\/\s*ml\b)/g, '$1ui').replace(/\s*\/\s*/g, '/').replace(/(?<![®™()[\],;:!?])[®™()[\],;:!?]+(?=\s|$)/g, ' ')
  .replace(/\bl[^a-z0-9]*oreal\b/g, 'loreal') // em "FPS30 L'Oréal" não há 30 litros
  .replace(COLADO, '$1 ').replace(/\s+/g, ' ').trim();

/** "10.000" -> 10000; "12,5" -> 12.5; "0.125" -> 0.125 */
function numero(s) {
  if (s.includes(',')) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  return parseFloat(/^[1-9]\d{0,2}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);
}

const N = String.raw`\d+(?:[.,]\d+)*`;
// o que se conta um a um
const CONTADOS = 'comprimidos?|compridos?|comprimdios?|comps?|compr|cprs?|cpds?|cps?|tabs?|tabletes?|capsulas?|capsuals|caps?|softgels?|drageas?|drgs?|pastilhas?|gomas?|'
  + 'saches?|sachets?|envelopes?|envs?|sticks?|flaconetes?|ampolas?|amps?|supositorios?|ovulos?|adesivos?|emplastros?';
const UNIDADES = 'unidades?|unids?|unds?|uns?|fraldas?|absorventes?|lencos?|preservativos?|curativos?|tiras?|lancetas?|agulhas?|seringas?|canetas?|refis|refil|pares|rolos?|'
  + 'hastes?|discos?|testes?|bisnagas?|frascos?';
const re = (s, f = 'g') => new RegExp(s, f);
const COLADO = re(`(\\d)(?=(?:${CONTADOS}|${UNIDADES})\\b)`); // "30comprimidos" -> "30 comprimidos"

const LEVE = re(String.raw`\bleve\s*(${N})\s*(kg|g|ml|l|${CONTADOS}|${UNIDADES})?\s*(?:e\s*)?pague\s*(?:apenas\s*|so\s*)?${N}\s*(kg|g|ml|l|${CONTADOS}|${UNIDADES})?\b`, '');
const CARTELAS = re(String.raw`\b(\d{1,2})\s*(?:x|cartelas?\s*(?:de|com|c/)?|blister(?:e?s)?\s*(?:de|com|c/)?)\s*(\d{1,3})\s*(?:${CONTADOS})\b`, '');
const MULTIPLO = re(String.raw`\b(\d{1,3})\s*x\s*(${N})\s*(kg|g|gr|ml|l)\b`, '');
const SOMA = re(String.raw`(?<![\d.,])(\d{1,3})\s*\+\s*(\d{1,3})\s*(?:${CONTADOS})\b`, '');
// "21 comprimidos revestidos + 7 comprimidos"
const PARTES = re(String.raw`(?<![\d.,/])(\d{1,3}) (?:${CONTADOS})(?: [a-z]+){0,2} \+ (\d{1,3}) (?:${CONTADOS})\b`, '');
// "3 unidades de 85g", "10 frascos 5ml cada", "3 unidades com 50 tiras cada"
const DE_CADA = re(String.raw`(?<![\d.,/])(\d{1,3}) (?:${UNIDADES}) (?:(de|com|c/) ?)?(${N})\s*(kg|g|gr|ml|l|${CONTADOS}|${UNIDADES})?(?: (cada))?(?=\s|$)`, '');
const APLICADORES = re(String.raw`(?<![\d.,/])(\d{1,2}) (?:seringas?|canetas?)\b(?! dosad)`, '');
// "Kit Losartana 50mg 30 Comprimidos 10 Unidades": são dez caixas
const CAIXAS_DO_KIT = re(String.raw`\bkit\b.*(?:${CONTADOS})\b.* (\d{1,3}) unidades$`, '');
const PASTILHA_X = /\bpastilhas?\s*x\s*(\d{1,3})\b/;
const CONTAGEM = re(String.raw`(?<![\d.,/])(\d{1,4})\s*(?:${CONTADOS})\b`);
const DOSES = re(String.raw`(?<![\d.,/])(\d{2,4})\s*(?:doses|acionamentos|jatos)\b`);
const CONTAGEM_SOLTA = re(String.raw`(?<![\d.,/])(\d{1,4})\s*(${UNIDADES})\b|\b(?:com|c/|cx|caixa)\s*(\d{1,4})(?=$|\s+[a-z])`);
const RECIPIENTE = /^(?:frascos?|bisnagas?|refis|refil)$/; // "5ml 20 frascos": o volume é o de cada um
// "50mg/ml" e "250mg/5ml" são dose: o que vem depois da barra não conta como tamanho
const VOLUME = re(String.raw`(?<![\d.,/]|por )(${N})\s*(ml|l|lt|lts|litros?)\b`);
const PESO = re(String.raw`(?<![\d.,/]|por )(${N})\s*(kg|kgs|g|gr|grs|gramas?)\b(?!\s*/)`);
const DOSE = re(String.raw`(?<![\d.,])(${N})(?:\s*[/+]\s*(${N}))?(?:\s*[/+]\s*(${N}))?\s*(mg|mcg|ug|g|ui|%)(?![a-z])(?:/\s*(${N})?\s*(ml|g)\b)?`);

// nestes o ml ou o kg do nome é medida do objeto ou de quem usa, não o que vem dentro
const OBJETO = /^(?:kit |conjunto )?(?:seringa|mamadeira|copo|garrafa|squeeze|caneca|bolsa|coletor|inalador|nebulizador|umidificador|balanca|cadeira|andador|bengala|muleta|tipoia|agulha|bico|bomba|extrator)/;
const VESTE = /\b(?:meias?|fraldas?|roupas? intimas?|roupa descartavel|absorventes?|calca|pants)\b/;

const baixa = { valor: 1, un: 'un', qtd: 1, total: 1, confianca: 'baixa' };
const alta = (total, un, resto) => ({ valor: total, un, qtd: 1, total: Math.round(total * 1000) / 1000, confianca: 'alta', resto });

/** O tamanho e o nome sem ele. */
function lerEmbalagem(nome) {
  const t = limpar(nome);
  const sem = (m) => `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`;
  const ache = (r) => { r.lastIndex = 0; return [...t.matchAll(r)]; };
  const emBase = (v, u) => (/^k/.test(u) ? [v * 1000, 'g'] : /^g/.test(u) ? [v, 'g'] : u === 'ml' ? [v, 'ml'] : [v * 1000, 'ml']);

  const objeto = OBJETO.test(t), veste = VESTE.test(t);
  const pesos = objeto || veste ? [] : ache(PESO).map((m) => ({ m, v: emBase(numero(m[1]), m[2])[0], un: 'g' })).filter((x) => x.v >= 3 && x.v < 10_000);
  const volumes = objeto || veste ? [] : ache(VOLUME).map((m) => ({ m, v: emBase(numero(m[1]), m[2])[0], un: 'ml' })).filter((x) => x.v > 0);

  const leve = t.match(LEVE);
  if (leve) {
    const un = leve[2] || leve[3] || '';
    const n = numero(leve[1]);
    if (/^(kg|g|ml|l)$/.test(un)) return alta(...emBase(n, un), sem(leve));
    if (re(`^(?:${CONTADOS})$`, '').test(un) || (!pesos.length && !volumes.length)) return alta(n, 'un', sem(leve));
    return { ...baixa, resto: sem(leve) };
  }
  let m = t.match(CARTELAS);
  if (m) return alta(Number(m[1]) * Number(m[2]), 'un', sem(m));
  // "21+7 comprimidos" soma; em "Select Mulher 50+ 30 comprimidos" o 50+ é a idade de quem toma
  if ((m = t.match(SOMA)) && !(/\d\+ /.test(m[0]) && Number(m[1]) + Number(m[2]) > 35)) return alta(Number(m[1]) + Number(m[2]), 'un', sem(m));
  if ((m = t.match(PARTES))) return alta(Number(m[1]) + Number(m[2]), 'un', sem(m));
  if ((m = !objeto && t.match(DE_CADA)) && Number(m[1]) > 1 && (m[2] || m[5])) {
    const [, n, , cada, un = '', repete] = m;
    if (/^(?:kg|g|gr|ml|l)$/.test(un)) {
      const [v, base] = emBase(numero(cada), un);
      return APLICADORES.test(m[0]) ? alta(Number(n), 'un', sem(m)) : alta(Number(n) * v, base, sem(m));
    }
    if (repete) return alta(Number(n) * numero(cada), 'un', sem(m));
  }
  // "Kit creme 40g + vitamina 30 comprimidos": o preço é dos dois, não de cada comprimido
  if (/\bkit\b/.test(t) && / \+ /.test(t)) return { ...baixa, resto: t };
  const contados = ache(CONTAGEM).filter((x) => Number(x[1]) > 0).sort((a, b) => b[1] - a[1]);
  if (contados.length) return alta(Number(contados[0][1]) * Number(t.match(CAIXAS_DO_KIT)?.[1] || 1), 'un', sem(contados[0]));
  if ((m = !objeto && t.match(MULTIPLO)) && Number(m[1]) > 1) {
    const [v, un] = emBase(numero(m[2]), m[3]);
    return alta(Number(m[1]) * v, un, sem(m));
  }
  if ((m = t.match(PASTILHA_X))) return alta(Number(m[1]), 'un', sem(m));
  if ((m = !objeto && t.match(APLICADORES)) && Number(m[1]) > 1) return alta(Number(m[1]), 'un', sem(m));
  const doses = ache(DOSES);
  if (doses.length && !pesos.some((p) => p.v >= 50)) return alta(Number(doses[0][1]), 'un', sem(doses[0]));

  const soltos = ache(CONTAGEM_SOLTA).map((x) => ({ m: x, v: Number(x[1] ?? x[3]), un: x[2] || '' })).filter((x) => x.v > 0);
  const medidas = volumes.length ? volumes : pesos;
  if (medidas.length) {
    // dois frascos no mesmo nome (kit), ou "90g 3 unidades" (é cada uma ou as três?): não dá para saber
    const varios = soltos.filter((x) => x.v > 1);
    const kit = medidas.some((x) => x.v !== medidas[0].v) || /\bkit\b/.test(t);
    if (!kit && varios.length === 1 && RECIPIENTE.test(varios[0].un)) return alta(varios[0].v * medidas[0].v, medidas[0].un, sem(medidas[0].m));
    return kit || varios.length ? { ...baixa, resto: sem(medidas[0].m) } : alta(medidas[0].v, medidas[0].un, sem(medidas[0].m));
  }
  if (soltos.length) {
    const maior = soltos.sort((a, b) => b.v - a.v)[0];
    return alta(maior.v, 'un', sem(maior.m));
  }
  return { ...baixa, resto: t };
}

/** Tamanho da embalagem, no mesmo formato de extrairGramatura (src/gramatura.js). */
export function tamanhoFarmacia(nome) {
  const { resto, ...g } = lerEmbalagem(nome);
  return g;
}

const limpo = (v) => String(+v.toPrecision(5));

/** "9g" é o peso do frasco, não a dose. */
const pesoNoLugarDaDose = (v, un, porUn) => un === 'g' && v >= 3 && !porUn;

/**
 * As doses do nome, sempre escritas do mesmo jeito: "1g" e "1.000mg" -> "1000mg"; "2%" e "20mg/g" -> "20mg/x".
 * @param {boolean} medido o produto é vendido em ml ou g: "ibuprofeno 50mg gotas 30ml" quer dizer 50 mg por ml
 * @param {boolean} crua sem o "por ml": "250mg/5ml" -> "250mg", como a pessoa costuma pedir
 */
function lerDoses(texto, medido = false, crua = false) {
  const saida = [];
  const emMg = (v, un) => (un === 'g' ? v * 1000 : un === 'mg' ? v : un === 'mcg' || un === 'ug' ? v / 1000 : v);
  for (const m of texto.matchAll(DOSE)) {
    const [, a, b, c, un, porQtd, porUn] = m;
    for (const n of [a, b, c].filter(Boolean)) {
      const v = numero(n);
      if (!(v > 0) || pesoNoLugarDaDose(v, un, porUn)) continue;
      if (un === '%') { // "0,9%" repetido no nome é o mesmo; já "10mg + 10mg" são dois princípios ativos
        const dose = `${limpo(v * 10)}mg/x`;
        if (!saida.includes(dose)) saida.push(dose);
      } else saida.push(`${limpo(emMg(v, un) / (porUn && porQtd && !crua ? numero(porQtd) : 1))}${un === 'ui' ? 'ui' : 'mg'}${(porUn || medido) && !crua ? '/x' : ''}`);
    }
  }
  return saida.sort();
}

const FORMAS = [
  ['injetavel', /\binjeta|\bampolas?\b|\binj\b/], ['supositorio', /\bsupositorio/], ['ovulo', /\bovulo/], ['adesivo', /\badesivo|\bemplastro/],
  ['pomada oftalmica', /\bpomada oftalm/], ['colirio', /\bcolirio|\boftalm/], ['inalatorio', /\binala|\baerolizer|\bturbuhaler|\bdiskus|\brespimat/], ['nasal', /\bnasal/],
  ['efervescente', /\beferv/], ['xampu', /\b(?:shampoo|xampu)\b/], ['creme', /\bcreme\b|\bpomada|(?<!\bcapsulas? )\bgel\b(?! mole)|\bbisnaga|\bunguento/],
  ['liquido', /\bgotas?\b|\bxarope|\bsolucao|\bsuspensao|\bspray|\baeross?ol|\belixir/], ['injetavel', /\b(?:seringas?|canetas?)\b(?! dosad)/],
  ['pastilha', /\bpastilha/], ['sache', /\bsache|\benvelope|\benvs?\b|\bgranulad/], ['capsula', /\bcaps(?:ulas?)?\b/], ['comprimido', /\bcomp(?:s?\b|rs?\b|rim(?!ento))|\bcprs?\b|\bcps?\b|\bdragea|\bdrg/],
];
const PROLONGADA = /\blibera[a-z]* (?:prolongada|controlada|modificada|lenta|retardada)|\b(?:xr|sr|mr|retard|cr|od|er|lp|xl|hbs)\b|\b(?:la|ap) (?=\d)/;

/**
 * O remédio como o nome descreve.
 * @returns {{doses:string[], cruas:string[], forma:string|null, prolongada:boolean, total:number|null, un:string|null}}
 */
export function lerRemedio(nome) {
  const g = lerEmbalagem(nome);
  const t = limpar(nome);
  const certo = g.confianca !== 'baixa';
  let forma = FORMAS.find(([, r]) => r.test(t))?.[0] ?? null;
  // "Allegra Pediátrico Seringa 6mg/ml 150ml": a seringa é para dar o xarope
  if (forma === 'injetavel' && certo && g.un === 'ml' && g.total >= 50 && !/\binj|\bampola/.test(t)) forma = 'liquido';
  let doses = lerDoses(g.resto, certo && g.un !== 'un');
  // "Humulin N 1000UI 10ml" soma o frasco inteiro: é a mesma de 100 UI por ml
  if (INSULINA.test(t) && g.un === 'ml') doses = doses.map((d) => ([100, 300].includes(parseFloat(d) / g.total) ? `${parseFloat(d) / g.total}ui/x` : d));
  return {
    doses,
    cruas: lerDoses(g.resto, false, true),
    forma,
    prolongada: PROLONGADA.test(t),
    total: certo ? g.total : null,
    un: certo ? g.un : null,
  };
}

/** Tira a dose de um trecho de busca: "Losartana 50mg" -> { nome: 'losartana', doses: ['50mg'] }. */
export function separarDose(texto) {
  const t = limpar(texto);
  const nome = t.replace(DOSE, (tudo, a, b, c, un, porQtd, porUn) => (pesoNoLugarDaDose(numero(a), un, porUn) ? tudo : ' ')).replace(/\s+/g, ' ').replace(/^[\s+]+|[\s+]+$/g, '');
  return { nome, doses: lerDoses(t) };
}

/** O nome sem a quantidade e sem as doses: "Citoneurin 5000 20 Drágeas" -> "citoneurin 5000". */
export const nomeSemMedidas = (nome) => separarDose(lerEmbalagem(nome).resto).nome;

/** Tira a caixa de um pedido escrito: "Losartana 50mg 30 comprimidos" -> { nome: 'Losartana 50mg', total: 30, un: 'un' }. */
export function separarTamanho(texto) {
  const g = lerEmbalagem(texto);
  if (g.confianca === 'baixa') return { nome: texto.trim(), total: null, un: null };
  // o resto vem sem acento; o nome volta com as palavras como a pessoa escreveu
  const ficam = limpar(g.resto).split(' ');
  const nome = texto.trim().split(/\s+/).filter((w) => {
    const i = ficam.indexOf(limpar(w));
    if (i >= 0) ficam.splice(i, 1);
    return i >= 0;
  }).join(' ');
  return { nome, total: g.total, un: g.un };
}

// o sal que faz de um remédio outro: diclofenaco sódico (Voltaren) e potássico (Cataflam) não são o mesmo
const SAL = /\b(?:succinato|dipropionato|propionato|valerato|furoato|butirato|acetato|maleato|besilato|mesilato|nitrato|sulfato|citrato|fosfato|decanoato|enantato|undecilato|cipionato)\b|tartarato\b|fumarato\b|(?:clorid|bromid)rato\b|\b(?:sodi|potassi|magnesi)c[ao]\b|\bdietilamonio\b|(?<=\bdiclofenaco (?:de )?)(?:sodio|potassio)\b/g;
const TAMANHOS = /(?<![\d.,] ?)\b(rn|x{0,3}g|eg|gg|pp?|m)\b/g;
const FPS = /\b(?:fps|pfs) ?(\d{2,3})/g; // "PFS30" está escrito assim no site
const VOLUMES = /\b(\d{2}) ?vol(?:umes?|s)?\b/g; // a água oxigenada de 10 limpa machucado; a de 40 descolore o cabelo e queima a pele

const INSULINA = /\b(?:insulinas?|humulin|novolin|insunorm|humalog|novomix|novorapid|fiasp)\b/;
/** NPH age devagar e a regular, rápido; a mistura das duas é outra. Trocar uma pela outra é perigoso, e só uma letra no nome as separa. */
function acaoDaInsulina(t) {
  if (!INSULINA.test(t) || /\b(?:seringas?|agulhas?|canetas? para)\b/.test(t)) return [];
  const mistura = t.match(/\b(?:novo)?mix ?(\d{2})\b|\b(70)\/30\b/);
  if (mistura) return [`mistura ${mistura[1] ?? mistura[2]}`];
  return /\b(?:n|nph|isofana)\b/.test(t) ? ['nph'] : /\b(?:r|regular)\b/.test(t) ? ['regular'] : /\bfiasp\b/.test(t) ? ['ultrarrapida'] : [];
}

// Fórmula infantil não se troca nem de fase (a idade do bebê) nem de linha (a de soja, a sem lactose, a do refluxo).
// "Premium", "Comfor", "Science Pro" e "HMO" estão em quase todas e não separam nada.
const FORMULA = /\b(?:formula infantil|composto lacteo|nestogeno|aptamil|aptanutri|nanlac|neslac|milnutri|ninho fases|nan (?:comfor|supreme|science))/;
const LINHAS = /\b(?:nan|nanlac|nestogeno|nestonutri|neslac|ninho|nutrigold|aptamil|aptanutri|milnutri|plura|enfamil|neocate|pregomin|alfare|alfamino|nutren|profutura|gold|supreme|espessar|sensitive|pepti|soja|ar|rr|sl|ha)\b/g;
const FASES = [[0, 6], [6, 12], [12, 36], [36, 72]]; // em meses
function formulaInfantil(t) {
  if (!FORMULA.test(t)) return { fase: [], linha: [] };
  const n = t.replace(/\b(?:sem|zero) lactose\b/g, 'sl').replace(/\b([a-z])\.([a-z])\b/g, '$1$2');
  const linha = [...new Set(n.match(LINHAS))].sort().join(' ');
  const idade = n.match(/\b(\d{1,2})(?: a | ?- ?| )(\d{1,2}) ?(mes|m\b|ano)/);
  const [de, ate] = idade ? [idade[1], idade[2]].map((x) => x * (idade[3] === 'ano' ? 12 : 1))
    : /\bninho fases 3|\bneslac\b/.test(n) ? FASES[3]
      : /\b(?:nanlac|aptanutri|nestonutri|milnutri|plura|ninho fases|nutrigold)\b|primeira infancia/.test(n) ? FASES[2]
        // "Nestogeno 1", "Aptamil Premium 2": o número é a fase
        : FASES[n.match(/\b(?:nan|nestogeno|aptamil|enfamil)\b(?: [a-z]+)* ([123])(?= |$)(?! ?(?:kg|g|un|latas?)\b)/)?.[1] - 1] ?? [0, 0];
  return { fase: FASES.filter(([a, b]) => de < b && ate > a).map(([a]) => String(a)), linha: linha ? [linha] : [] };
}

/**
 * O que separa dois produtos de nome parecido: o sal do remédio, a ação da insulina, gotas ou xarope, o tamanho da
 * fralda, o FPS do protetor, os volumes da água oxigenada, a fase e a linha da fórmula infantil.
 */
export function lerVariantes(nome) {
  const t = limpar(nome);
  const todos = (r) => [...new Set([...t.matchAll(r)].map((m) => m[1] ?? m[0]))];
  return {
    // "diclofenaco sódico" e "diclofenaco de sódio" são o mesmo sal
    sal: todos(SAL).map((s) => s.replace(/[ao]$/, '').replace(/^(sodi|potassi)$/, '$1c')),
    insulina: acaoDaInsulina(t),
    // as gotas costumam ser bem mais fortes, e o nome do xarope nem sempre diz que a dose é "em 5 ml"
    liquido: todos(/\b(gotas?|xarope)\b/g).map((w) => w.replace(/^gotas$/, 'gota')),
    tam: VESTE.test(t) ? todos(TAMANHOS) : [],
    fps: todos(FPS),
    volumes: todos(VOLUMES),
    ...formulaInfantil(t),
  };
}

// "cal" é o cálcio de "Addera Cal"; "de A a Zinco" é só jeito de dizer que tem de tudo
const NUTRIENTE = /\bvitamina ([a-k])\d{0,2}\b|(?<!\ba )\b(cal|calcio|zinco|magnesio|ferro|selenio|omega|colageno|cafeina|melatonina|biotina|creatina|propolis)\b|\b([bdk])\d{1,2}\b/g;
/** O que o nome de uma vitamina ou suplemento diz que tem: "Vitamina D3 2000UI + Zinco" -> ['d', 'zinco']. */
export function composicao(nome) {
  const t = limpar(nome).replace(/\bcolecalciferol\b/g, 'vitamina d').replace(/\b(?:acido ascorbico|vit c)\b/g, 'vitamina c');
  return [...new Set([...t.matchAll(NUTRIENTE)].map((m) => m[1] ?? m[3] ?? (m[2] === 'cal' ? 'calcio' : m[2])))];
}

/** `outro` tem o que `este` não tem (ou o contrário)? "Addera Cal" não é a vitamina D pura. Nome que não diz nada não desmente. */
export function outraComposicao(este, outro) {
  if (!outro.length) return false;
  if (!este.length) return outro.length > 1 || outro[0].length > 1;
  return outro.some((x) => !este.includes(x)) || este.some((x) => !outro.includes(x));
}

/** Só é conflito quando os dois dizem e dizem coisas diferentes. */
export const variantesBatem = (a, b) => Object.keys(a).every((k) => !a[k].length || !b[k]?.length || a[k].some((v) => b[k].includes(v)));

/**
 * As doses de dois nomes se contradizem? "Brasart 160mg" e "Brasart 80mg", sim. "Daflon 1000mg" e "900mg + 100mg" (a
 * soma), "40mg" e "40mg/0,4ml" (a mesma, sem o volume), "2mg" no xarope e "0,4mg/ml" (em 5 ml e em 1 ml) e um nome que
 * só diz parte da fórmula, não. Só se pergunta isto de dois produtos com o mesmo código de barras.
 * @param a, b o que lerRemedio devolve
 */
export function dosesSeNegam(a, b) {
  if (!a.doses.length || !b.doses.length) return false;
  const [menos, mais] = a.doses.length <= b.doses.length ? [a, b] : [b, a];
  if (menos.doses.every((d) => mais.doses.includes(d)) || menos.cruas.every((d) => mais.cruas.includes(d))) return false;
  const porMl = a.doses.length === b.doses.length && [...a.doses, ...b.doses].every((d) => d.endsWith('mg/x'));
  if (porMl) {
    const [x, y] = [a, b].map((r) => r.doses.map(parseFloat).sort((p, q) => p - q));
    if ([5, 1 / 5].some((k) => x.every((v, i) => Math.abs(v / y[i] / k - 1) < 0.02))) return false;
  }
  const soma = (r) => (r.cruas.every((d) => /mg$/.test(d)) ? r.cruas.reduce((s, d) => s + parseFloat(d), 0) : NaN);
  return !(Math.abs(soma(a) - soma(b)) < 0.001);
}

/** Preço de cada comprimido (ou fralda, ou sachê) e, no que se mede, de 100 ml ou 100 g. */
export function precoUnitarioFarmacia(preco, g) {
  if (!g || !(g.total > 0) || g.confianca === 'baixa') return null;
  if (g.un === 'un') return g.total > 1 ? { valor: preco / g.total, un: 'un' } : null;
  return { valor: (preco / g.total) * 100, un: `100 ${g.un}` };
}

/** O mesmo produto em outras quantidades cai na mesma chave. A dose fica: 20 mg e 40 mg são remédios diferentes. */
export function familiaFarmacia(nome, marca) {
  const sem = normalizar(lerEmbalagem(nome).resto)
    .replace(/\b(leve|pague|gratis|embalagem|economica|promocional|pack|caixa|cx|com|c|frasco|bisnaga|blister|unidades?|revestidos?|comprimidos?|capsulas?)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return `${normalizar(marca)}|${sem}`;
}
