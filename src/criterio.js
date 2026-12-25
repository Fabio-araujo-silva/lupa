// O critério que a pessoa digita junto com a busca: "proteína por kg mais barata da cidade", "arroz mais barato",
// "cerveja em promoção". É regra, e não IA: vale para quem não entrou na conta e não gasta nada. O que ela não
// reconhece segue para a IA, que devolve os mesmos campos (`ordenar` e `nutriente`, em src/ia.js).

import { ehComida } from './alimentos.js';
import { doTipo } from './mercados/index.js';
import { distancia, normalizar } from './texto.js';

// ---------- as palavras do pedido ----------

const NUTRIENTE = [
  ['proteina', /\b(?:prot(?:e|ei|i)nas?|proteic[oa]s?|protein)\b/g],
  ['fibra', /\bfibras?\b/g],
  ['carboidrato', /\b(?:carboidratos?|carbos?)\b/g],
  ['kcal', /\b(?:calorias?|kcals?|caloric[oa]s?)\b/g],
];

const letras = (w) => [...w].sort().join('');
/** "protenia", "porteina" e "proteinha" são proteína digitada com pressa; "protegida" e "prolina" são outras palavras. */
function digitada(w) {
  if (!/^p[a-z]{5,9}$/.test(w) || /^prot(?:(?:e|ei|i)nas?|eic[oa]s?|ein)$/.test(w)) return w;
  const uma = w.replace(/s$/, ''), erros = distancia(uma, 'proteina');
  return erros <= 1 || (erros === 2 && letras(uma) === letras('proteina')) ? 'proteina' : w;
}

// a resposta é uma lista em ordem de preço
const BARATO = new RegExp(`\\b(?:${[
  '(?:o |a |os |as )?mai?s (?:barr?at+[oa]s?|economic[oa]s?)', '(?:mai?s )?em conta', 'menos car[oa]s?', '(?:precos? )?(?:mai?s )?acessive(?:l|is)',
  '(?:(?:bem|muito|super|bo(?:m|a|ns|as) e) )?barr?at+(?:[oa]s?|inh[oa]s?|issim[oa]s?)(?: e bo(?:m|a|ns|as))?',
  '(?:menor|melhor)(?:es)? (?:precos?|valor(?:es)?)', 'precos? (?:mai?s |bem )?baix[oa]s?', 'custo beneficio', 'que (?:mais )?vale[m]? (?:mais )?a pena',
  'gast(?:ando|ar) (?:pouco|menos)(?: dinheiro)?', '(?:com|por) (?:pouco|menos)(?: dinheiro| grana|(?= *$))', 'sem gastar (?:muito|tanto)', 'que custam? (?:menos|pouco)',
].join('|')})\\b`, 'g');
const POR = /\b(?:(?:por|pelo|a cada) (?:cada )?|(?:quanto (?:custa|sai|esta|ta)|precos?|valor|custo) (?:d?[oa] )?)(?:1 ?|100 ?|1000 ?|mil |um )?(?:kgs?|kilos?|quilos?|gramas?|g|litros?|l|unidades?|rolos?|latas?|comprimidos?|capsulas?|real|reais)\b/g;
// no mercado, "café por cápsula" é o de cápsula, e não o preço de cada comprimido
const POR_CAPSULA = /\b(?:por|pela|a cada) (?:cada )?(?=capsulas?\b)/g;
// "comida para gato": tirada a moldura, sobraria o gato, e com ele a areia
const DO_BICHO = /\b(?:comidas?|alimentos?|alimentacao) (?:de|para|pra|pro|p) (?:[oa]s? |meus? )?(?=(?:gat[oa]s?|gatinh[oa]s?|cachorr[oa]s?|cachorrinh[oa]s?|caes|cao|pets?|dogs?|cats?|filhotes?)\b)/g;
// "isca para baratas" e "mata barata": aqui a barata é o bicho, e só "mais barata" fala do preço
const INSETO = /\b(?:para|pra|contra|de|mata|anti) baratas?\b|\b(?:formigas?|moscas?|mosquitos?|insetos?|ratos?|cupins?|aranhas?) (?:e|ou|,) baratas?\b|\bbaratas?(?= (?:e|ou|,) (?:formigas?|moscas?|mosquitos?|insetos?|ratos?|cupins?|aranhas?)\b)/g;
// "por grama de proteína", "1 kg de proteína", "R$/kg de proteína": o que se quer medir está dito com todas as letras.
// Já "20 g de proteína" é o que a barra tem
const MEDIDA = '(?<!\\d )(?:(?:1|100|1000) ?|mil |um |cada )?(?:kgs?|kilos?|quilos?|gramas?|g)(?: d[aeo])?';
const MEDIDO = `(?:(?:(?:preco|valor|custo|r|reais) )*(?:d?[oa] )?(?:(?:por|pelo|pela|a cada) )?${MEDIDA}|pel[oa]|por) `;
// "até 10 reais", "por menos de R$ 10,00", "com 10 reais" e, no fim da frase, "arroz até 20"; já "ovo com 30" são trinta ovos
const DINHEIRO = '(\\d{1,4}(?:[.,]\\d{1,2})?)', REAIS = ' ?(?:reais|real|contos?|pilas?)', LIMITE = 'ate|no maximo|menos (?:de|que)|abaixo de';
const TETO = new RegExp(`\\b(?:(?:por|custando|que custem?) )?(?:(?:${LIMITE}|com) (?:rs? ${DINHEIRO}(?:${REAIS})?|${DINHEIRO}${REAIS})|(?:${LIMITE}) ${DINHEIRO}(?= *$))(?!\\d)`);
const PROMOCAO = /\b(?:(?:em|na|com|de|maior(?:es)?|melhor(?:es)?) )?(?:promo(?:c|ss)(?:ao|oes)|promos?|ofertas?|descontos?)\b/g;
// com o nutriente no texto, basta uma destas para saber que se quer comparar
const COMPARA = /\b(?:quanto custam?|precos?|valor(?:es)?|ranking|top|melhor(?:es)?|rende[mr]?|compensam?|compar\w+|economi\w+)\b/;

const LUGAR = /\b(?:d[aeo]s?|n[ao]s?|em|pel[ao]s?|aqui(?: em| n[ao])?) (?:tod[ao]s? )?(?:[ao]s? )?(?:cidade|regiao|bairro|sao carlos|mercados?|supermercados?|farmacias?|lojas?)\b|\b(?:aqui )?perto(?: de (?:mim|casa))?\b/g;
const TEMPO = /\b(?:d[aeo]|n[ao]|(?:d|n)?ess[ae]|(?:d|n)?est[ae]) (?:dia|semana|mes|momento)\b/g;
const FALA = /\b(?:por favor|por gentileza|pfvr?|obrigad[oa]|valeu)\b/g;
const LOJA = {
  savegnago: 'savegnagos?', atacadao: 'atacadao', tenda: 'tenda', americanas: '(?:lojas )?americanas',
  drogariasp: 'drogaria (?:sao paulo|sp)|drogasp', rosario: '(?:farmacia )?rosario', nissei: '(?:farmacia )?nissei',
};

// "alimentos ricos em proteína", "com mais proteína": quer as fontes, e não um produto com esse nome
const RICO = '(?:ric[oa]s? em|chei[oa]s? de|(?:melhor(?:es)? |boas? )?fontes? de|(?:com )?(?:alt[oa]|maior|muit[oa]|boa) (?:teor|quantidade) de|com (?:mais|muit[oa]|bastante)|muit[oa]|bastante|mais) ';
// "sem fibra", "baixo carboidrato": aí o nutriente não é o critério
const SEM = '(?:sem|zero|baix[oa]s?(?: em| teor de)?|pouc[oa]s?|menos|low|reduzid[oa]s?(?: em)?|livre de) ';

// a palavra "proteína" que faz parte do nome do produto: "barra de proteína", "proteína de soja", "whey protein"
// (já em "a proteína DA soja" ou "DO arroz", é a da comida)
const PRODUTO = /\b(?:barr(?:a|inha)s?|shakes?|iogurtes?|bebidas?|leites?|p(?:ao|aes)|pastas?|wheys?|po|suplementos?|snacks?|cookies?|biscoitos?|wafers?|doces?|chocolates?|cremes?|sorvetes?|panquecas?|misturas?|cerea(?:l|is)|granolas?|pipocas?|macarrao|cafes?|cappuccinos?|achocolatados?|sobremesas?|pudi(?:m|ns)|gelatinas?|bolos?|hamburguer(?:es)?|requeijao|queijos?|tortinhas?) (?:de |com |em )?(?:proteinas?|proteic[oa]s?|proteins?)\b|\bproteinas? (?:de )?(?:soja|ervilha|arroz|texturizada|isolada|concentrada|hidrolisada|em po|whey)\b|\bprotein (?:bar|shake|crisp)\b/;

// o que se diz em volta do pedido e não faz parte dele
const MOLDURA = new Set(`a o as os um uma uns umas de da do das dos em no na nos nas com por para pra pro e ou que se me eu ,
  quero queria gostaria preciso busco procuro procura procurar pesquisa pesquise pesquisar busca busque buscar acha ache achar
  encontra encontre encontrar mostra mostre mostrar lista liste listar ver ve veja saber diga
  qual quais quanto quantos quanta quantas onde como tem tenha ter ser seja sejam eh sao sai saem esta estao ta custa custam hoje agora aqui
  comprar compro comprando compra compras existe existem possivel houver tiver consigo mim gente ai
  item itens produto produtos coisa coisas alimento alimentos comida comidas opcao opcoes marca marcas tipo tipos cada todo todos
  toda todas mais maior maiores melhor melhores preco precos valor valores ranking top so sozinho sozinhos ordem`.split(/\s+/));

// "café da manhã com muita proteína", "compras ricas em proteína": quer o carrinho pronto, e não a lista de proteínas
const CARRINHO = /\b(?:listas? (?:de|do|da|para o|pro) (?:compras?|mercado|supermercado|feira)|compras|carrinho|cestas?|cardapios?|dietas?|receitas?|refeic(?:ao|oes)|marmitas?|cafe da manha|almocos?|jantar(?:es)?|jantas?|lanches?|ceias?|churrascos?)\b.* (?:prot|fibra|carbo|calor|kcal)/;
export const pedeCarrinho = (texto) => CARRINHO.test(normalizar(texto));
// é para uma hora do dia: a lista é a mesma, mas a IA, se estiver ligada, sabe o que combina
const OCASIAO = /\b(?:cafe da manha|(?:pre|pos) treino|lanches?|almocos?|almocar|jantar(?:es)?|jantas?|ceias?|marmitas?)\b/;

// com o nutriente dito, isto também não é comida: é o plano da pessoa ("comer mais proteína no dia a dia")
const PLANO = new Set([...MOLDURA, ...`comer consumir tomar bater meta dieta dia dias diaria diario semana mes quem treina treinar treino academia malhar
  almoco almocar janta jantar lanche lanches ceia marmita marmitas refeicao refeicoes cardapio receita receitas lista carrinho comparar compare comparando
  comparacao diferenca entre economizar economizando economia economico economica rende rendem render compensa compensam teor quantidade fonte fontes
  bom boa bons boas otimo otima saudavel saudaveis facil rapido rapida pratico pratica fazer preparar`.split(/\s+/)]);
// "pra ganhar massa" é para quê, e não macarrão
const OBJETIVO = /\b(?:(?:ganh(?:ar|o|ando)|aument(?:ar|o|ando)|constru(?:ir|indo)) (?:de |a |mais )?(?:massa|musculos?|peso)(?: (?:muscular|magra))?|massa (?:muscular|magra)|hipertrofia|emagrec(?:er|imento)|perd(?:er|a de) peso|(?:cafe )?da manha|(?:pre|pos) treino)\b/g;
// "1 kg", "100g" e o 10 de "10 alimentos"; já "20 g" é quanta proteína a barra tem, e escolhe produto
const PESO = 'kgs?|kilos?|quilos?|gramas?|g|r|reais|real';
const MEDIDA_SOLTA = `(?:(?:(?:1|100|1000|mil|um) ?)?(?:${PESO})|\\d+(?! ?(?:${PESO})\\b))`;
const SO_MEDIDA = new RegExp(`^${MEDIDA_SOLTA}(?: ${MEDIDA_SOLTA})*$`);

// "vitamina e", "leite tipo a": aqui a letra é o nome, e não uma palavra de ligação
const TEM_LETRA = /^(?:vitaminas?|vit|tipo|hepatite)$/;

/** Marca com cara de pedido: "Veja multiuso" (já "veja o arroz" é pedido), "milho Quero", "dipirona Aché". */
function ehMarca(ws, k) {
  if (ws[k] === 'veja') return !/^(?:[oa]s?|uma?|qua(?:l|is)|quant[oa]s?|onde|se)$/.test(ws[k + 1] ?? '');
  return k > 0 && /^(?:quero|ache)$/.test(ws[k]) && !/^(?:eu|que)$/.test(ws[k - 1]);
}

/** Tira das pontas as palavras de moldura: "do peito de frango" -> "peito de frango". */
export function semMoldura(t, moldura = MOLDURA) {
  const ws = t.split(' ').filter(Boolean);
  while (ws.length && moldura.has(ws[0]) && !ehMarca(ws, 0)) ws.shift();
  while (ws.length && moldura.has(ws.at(-1)) && !ehMarca(ws, ws.length - 1) && !(ws.at(-1).length === 1 && TEM_LETRA.test(ws.at(-2)))) ws.pop();
  return ws.join(' ');
}

/** Com o nutriente dito, o que sobra só interessa se for comida: nem o plano da pessoa, nem a medida ("100g"). */
function semPlano(t) {
  const resto = semMoldura(t.replace(OBJETIVO, ' '), PLANO);
  return SO_MEDIDA.test(resto) ? '' : resto;
}

// ---------- as prateleiras: "de frango", "vegetal", "sem carne" ----------

const CARNES = ['carne', 'porco', 'frango', 'peixe', 'embutido'];
const DE_ANIMAL = [...CARNES, 'ovo', 'leite'];
const PRATELEIRAS = [
  [/\b(?:proteinas?|suplementos?) (?:em )?po\b/g, { classes: ['suplemento'], po: true, rotulo: 'em pó', adjetivo: true }],
  [/\bsuplementos?(?: (?:de |em )?(?:proteinas?|proteic[oa]s?))?\b/g, { classes: ['suplemento'], rotulo: 'suplementos' }],
  [/\b(?:carnes? )?(?:bovin[oa]s?|de (?:boi|vaca)|boi|vaca|vermelhas?)\b/g, { classes: ['carne'], rotulo: 'carne bovina' }],
  [/\b(?:carnes? )?(?:suin[oa]s?|de porco|porco)\b/g, { classes: ['porco'], rotulo: 'carne de porco' }],
  [/\bovos?(?: (?:de )?galinhas?)?\b/g, { classes: ['ovo'], rotulo: 'ovo' }],
  [/\b(?:carnes? (?:de )?)?(?:frangos?|aves?|galinhas?)\b/g, { classes: ['frango'], rotulo: 'frango' }],
  [/\b(?:carnes? de )?(?:peixes?|pescados?|frutos do mar)\b/g, { classes: ['peixe'], rotulo: 'peixe' }],
  [/\b(?:carnes?|acougue|churrasco)\b/g, { classes: ['carne', 'porco', 'frango'], rotulo: 'carne' }],
  [/\b(?:laticinios?|derivados d[eo] leite)\b/g, { classes: ['leite'], rotulo: 'laticínios' }],
  [/\b(?:embutidos?|frios)\b/g, { classes: ['embutido'], rotulo: 'embutidos' }],
  [/\b(?:graos?|leguminosas?)\b/g, { classes: ['grao'], rotulo: 'grãos' }],
  [/\b(?:castanhas|oleaginosas?|sementes)\b/g, { classes: ['castanha'], rotulo: 'castanhas e sementes' }],
  [/\b(?:(?:de )?origem )?(?:vegeta(?:l|is)|vegan[oa]s?|plant based)\b/g, { fora: DE_ANIMAL, vegano: true, rotulo: 'vegetal', adjetivo: true }],
  [/\bvegetarian[oa]s?\b/g, { fora: CARNES, rotulo: 'sem carne', adjetivo: true }],
  [/\b(?:(?:de )?origem )?anima(?:l|is)\b/g, { classes: DE_ANIMAL, rotulo: 'animal', adjetivo: true }],
  [/\b(?:magr[oa]s?|(?:com )?pouc[oa]s? (?:gorduras?|calorias?))\b/g, { magra: true, rotulo: 'magra', adjetivo: true }],
  [/\b(?:com )?pouc[oa]s? carboidratos?\b/g, { carbo: true, rotulo: 'com pouco carboidrato', adjetivo: true }],
];

/** A comida é dessa prateleira? "Proteína em pó" é o suplemento que não é barra nem bebida pronta. */
export const naPrateleira = (c, a) => c.classes.includes(a.classe) && (!c.po || (a.un !== 'ml' && a.grupo !== 'barra-proteina'));

// "com menos gordura" e "low carb" pedem pouco, e não que se tire uma comida da lista
const POUCO = [
  [/\b(?:menos|baix[oa]s?|low|reduzid[oa]s? em)(?: (?:em|teor de))? (gorduras?|calorias?|carboidratos?)\b/g, 'pouco $1'],
  [/\b(?:sem|zero|menos|baixo|pouco|low) carb(?:o|os|s)?\b|\b(?:sem|zero) carboidratos?\b/g, 'pouco carboidrato'],
];
const NEGA = /\b(?:sem ser|sem|zero|exceto|menos|tirando|fora|(?:que )?nao (?:seja[m]?|tenha[m]?|e|sao)) (.+)$/;
// o que a embalagem anuncia que não tem: aí a pessoa quer quem anuncia, e não que se tire um alimento da lista
const ANUNCIADO = /^(?:adicao de )?(gluten|acucar|sal|sodio|gordura|conservante|corante)(?:e?s)?$/;
const singular = (w) => (w.length < 4 ? w : w.replace(/oes$|aes$/, 'ao').replace(/([ae])is$/, '$1l').replace(/([aeiou])ns$/, '$1m').replace(/s$/, ''));
const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'em', 'com', 'para', 'pra', 'a', 'o', 'ao', 'no', 'na', 'tipo', 'sabor']);

/** As palavras de um pedaço do pedido, prontas para achar no nome da comida. */
export const palavrasDaComida = (t) => normalizar(t).replace(/\bwhey proteins?\b/g, 'whey').replace(/\bbarrinhas?\b/g, 'barra').split(/[ ,]+/).filter((w) => w && !LIGACAO.has(w))
  .map((w) => (/^prot(?:e|ei|i)n/.test(w) || /^proteic/.test(w) ? 'prote' : singular(w)));

function lerPedaco(t, aparar) {
  const achadas = [];
  let sobra = t;
  for (const [re, p] of PRATELEIRAS) {
    const antes = sobra;
    sobra = sobra.replace(re, ' ');
    if (sobra !== antes) achadas.push(p);
  }
  const resto = aparar(sobra);
  if (achadas.length && !resto) return achadas;
  const palavras = palavrasDaComida(t);
  if (!palavras.length) return [];
  return [achadas.length ? { palavras, texto: t, prateleira: achadas, resto } : { palavras, texto: t }];
}

/** "sem carne nem ovo" tira comidas; "sem lactose" tira o leite que não diz ser sem; "sem glúten" é o que o rótulo anuncia. */
function lerNegado(t, aparar) {
  const c = { fora: [], tira: [], exige: [], adjetivo: true };
  const nomes = [];
  for (const pedaco of t.split(/ (?:e|ou|nem|,) /)) {
    const p = aparar(pedaco.replace(/^ ?(?:sem|nem|zero) /, ''));
    if (!p) continue;
    nomes.push(p);
    if (p === 'lactose') c.lactose = true;
    else if (/^(?:ossos?|peles?|espinhas?|cascas?)$/.test(p)) c.limpa = true;
    else if (ANUNCIADO.test(p)) c.exige.push(ANUNCIADO.exec(p)[1]);
    else if (/^leites?$/.test(p)) c.fora.push('leite');
    else {
      for (const x of lerPedaco(p, aparar)) {
        if (x.classes) c.fora.push(...(x.rotulo === 'carne' ? CARNES : x.classes));
        else if (x.palavras) c.tira.push(x.palavras);
      }
    }
  }
  return nomes.length ? { ...c, texto: `sem ${nomes.join(' e ')}` } : null;
}

/**
 * De quais comidas a pessoa quer a lista: "frango ou ovo", "vegetal", "feijão", "sem carne".
 * @returns {Array<object>} as condições. As de `classes` e `palavras` se somam (basta uma); as outras valem todas:
 *   `fora` (prateleiras que não), `tira` (comidas que não), `exige` (o que o rótulo diz não ter), `lactose` (sem),
 *   `limpa` (sem osso nem pele), `vegano`, `magra`, `carbo` (pouco carboidrato).
 *   As de `palavras` podem trazer também a `prateleira` que o pedaço nomeia e o `resto`: "peixe em lata" -> peixe, "lata".
 *   `rotulo` ou `texto` é como a tela chama a condição; `adjetivo`, se ela vem logo depois de "Proteína"
 */
export function lerComidas(texto, aparar = semMoldura) {
  for (const [de, para] of POUCO) texto = texto.replace(de, para);
  const nega = NEGA.exec(texto);
  const saida = nega ? [lerNegado(nega[1], aparar)].filter(Boolean) : [];
  const t = aparar(nega ? texto.slice(0, nega.index) : texto);
  for (const pedaco of t.split(/ (?:e|ou|x|vs|versus|,) /)) if (aparar(pedaco)) saida.push(...lerPedaco(aparar(pedaco), aparar));
  // "proteína sem gordura" é a magra; já o iogurte sem gordura é o que diz isso no rótulo
  return saida.map((c) => (c.exige?.length === 1 && c.exige[0] === 'gordura' && saida.length === 1 ? { magra: true, rotulo: 'magra', adjetivo: true } : c));
}

// ---------- o critério ----------

/** "Congelada", "defumado": como a comida vem. Vale nos dois gêneros, e nenhuma dessas palavras é nome de comida. */
export const COMO_VEM = /^(congelad|resfriad|refrigerad|defumad|temperad|empanad|cozid|moid|fatiad|ralad|desfiad|salgad|torrad|assad|grelhad)[oa]?$/;

// "sabonete proteína do leite" e "ração com proteína de frango" são produtos: quem pergunta da comida começa por ela
const PARTE = /^(?:claras?|gemas?|file|filezinho|bife|posta|peca|pedaco|fatia)$/;
const falaDaComida = ({ palavras, texto, prateleira, resto }) => !palavras.some((w) => /^\d/.test(w))
  && (ehComida(palavras[0]) || PARTE.test(palavras[0]) || palavras.every((w) => COMO_VEM.test(w)) || Boolean(prateleira && !texto.startsWith(resto.split(' ')[0]))); // "porco defumado"

// Protena, na farmácia, é um suplemento da Aché; com maiúscula, nenhuma regra daqui a confunde com proteína
const lida = (w, tipo) => (tipo === 'farmacia' && w === 'protena' ? 'Protena' : digitada(w));

/** Separa do pedido as palavras de critério, de loja e de cortesia. `t` é o que sobra. */
function separar(consulta, tipo) {
  let t = ` ${normalizar(consulta).replace(/,(?!\d)/g, ' , ').replace(/[.%]+(?!\d)/g, ' ').split(' ').map((w) => lida(w, tipo)).join(' ')} `.replace(/\s+/g, ' ');
  const tirar = (re) => {
    const antes = t;
    t = t.replace(re, ' ').replace(/\s+/g, ' ');
    return t !== antes;
  };

  tirar(FALA);
  t = t.replace(DO_BICHO, 'racao para ');
  t = t.replace(INSETO, (x) => x.replace('barata', 'Barata')); // com maiúscula, não é preço
  const lojas = [];
  let naLoja = false;
  for (const m of doTipo(tipo)) {
    if (!LOJA[m]) continue;
    const dita = tirar(new RegExp(`\\b(?:so )?(?:n[ao]s?|d[ao]s?|em|pel[ao]) (?:${LOJA[m]})\\b`, 'g'));
    if (dita) naLoja = true;
    if (tirar(new RegExp(`\\b(?:${LOJA[m]})\\b`, 'g')) || dita) lojas.push(m);
  }
  tirar(LUGAR);
  tirar(TEMPO);
  const ate = Number(TETO.exec(t)?.slice(1).find(Boolean)?.replace(',', '.')) || null;
  if (ate) tirar(TETO);
  tirar(/^ (?:[oa]s )?\d{1,2}(?= [a-z]{3,}s .*\bbarat[oa]s )/); // "os 5 vinhos mais baratos"
  const custo = /\bcusto beneficio\b/.test(t);
  const barato = tirar(BARATO);
  const medido = NUTRIENTE.find(([, re]) => tirar(new RegExp(`\\b${MEDIDO}(?:${re.source})`, 'g')))?.[0] ?? null;
  const naCapsula = tipo !== 'farmacia' && tirar(POR_CAPSULA);
  const por = tirar(POR) || naCapsula;
  const promocao = tirar(PROMOCAO);
  tirar(/\btop \d+\b/g);
  return { t: t.trim().replace('Barata', 'barata'), mercado: lojas.length > 1 ? lojas : lojas[0] ?? null, naLoja, ate, custo, barato, medido, por, promocao };
}

/**
 * @param {string} consulta o que a pessoa digitou
 * @param {'mercado'|'farmacia'} [tipo]
 * @returns {null | { ordenar: 'nutriente'|'unidade'|'desconto'|'relevancia', nutriente: string|null, texto: string, comidas: Array,
 *   mercado: string|string[]|null, ate: number|null, promocao: boolean, ocasiao: boolean }}
 *   null = busca comum. `texto` é a busca sem as palavras do critério ("arroz"); `comidas`, as condições de lerComidas;
 *   `mercado`, a loja dita (ou as lojas); `ate`, o preço máximo; `promocao`, se é só o que está em oferta;
 *   `ocasiao`, se é para uma refeição ("pro café da manhã")
 */
export function lerCriterio(consulta, tipo = 'mercado') {
  let { t, mercado, naLoja, ate, custo, barato, medido, por, promocao } = separar(consulta, tipo);
  const pedido = { nutriente: null, texto: semMoldura(t), comidas: [], mercado, ate, promocao, ocasiao: OCASIAO.test(t) };
  if (medido) return { ...pedido, ordenar: 'nutriente', nutriente: medido, comidas: lerComidas(semPlano(t), semPlano) };

  const produto = PRODUTO.test(t);
  for (const [nutriente, re] of NUTRIENTE) {
    if (!t.match(re)) continue;
    if (new RegExp(`\\b${SEM}(?:de |em )?(?:${re.source})`).test(t)) break;
    const semRico = t.replace(new RegExp(`\\b${RICO}(?:${re.source})`, 'g'), ' ');
    const rico = semRico !== t;
    t = rico || (nutriente === 'proteina' && produto) ? semRico : t.replace(re, ' ');
    const comidas = lerComidas(semPlano(t.replace(/\s+/g, ' ')), semPlano);
    const pede = barato || por || promocao || rico || ate || COMPARA.test(t);
    // só "proteína", ou "proteína do leite em pó": sem mais nada, é a lista que se quer. "Fibra" sozinha pode ser a de
    // limpeza, e "barra com 20 g de proteína" é um produto
    const sozinha = nutriente === 'proteina' && (!produto || comidas.some((c) => c.po))
      && comidas.every((c) => !c.palavras || falaDaComida(c));
    if (!pede && !sozinha) break;
    return { ...pedido, ordenar: 'nutriente', nutriente, comidas };
  }

  if (!pedido.texto) return null;
  // no whey, custo-benefício é o preço da proteína
  if (custo && /\bwhey\b|\bprote/.test(pedido.texto)) return { ...pedido, ordenar: 'nutriente', nutriente: 'proteina', comidas: lerComidas(pedido.texto) };
  if (barato || por) return { ...pedido, ordenar: 'unidade' };
  if (promocao) return { ...pedido, ordenar: 'desconto' };
  // "café no atacadão", "vinho até 30 reais": sem critério, mas só naquela loja ou até aquele preço
  return naLoja || ate ? { ...pedido, ordenar: 'relevancia' } : null;
}

/** Só o produto, com as palavras da pessoa: "Quero pão francês mais barato, por favor" -> "pão francês". */
export function soOProduto(texto, tipo = 'mercado') {
  const fica = new Set(semMoldura(separar(texto, tipo).t).split(' '));
  const limpa = (w) => lida(normalizar(w).replace(/[.,%]+(?!\d)/g, ' ').trim(), tipo);
  const ditas = String(texto).split(/\s+/).filter((w) => limpa(w).split(' ').some((x) => x && fica.has(x)));
  // "arroz de 5 kg de São Carlos": sem a cidade, o segundo "de" ficou solto na ponta
  while (ditas.length && !semMoldura(limpa(ditas[0]))) ditas.shift();
  while (ditas.length > 1 && !semMoldura(ditas.map(limpa).join(' ')).endsWith(limpa(ditas.at(-1)))) ditas.pop();
  return ditas.join(' ');
}

/** O texto é uma pergunta só, e não uma lista de compras? A vírgula de "…, por favor" ou de "…, sem carne" não faz lista. */
export function umaPergunta(texto, tipo = 'mercado') {
  const continua = /^(?:d[aeo]s?|sem|com|que|por|n[ao]s?|em|ate|pra|para|mas|so|mais) /;
  const partes = String(texto).split(/[\n;]+|,(?!\d)/).map((p) => ({ p: normalizar(p), ...separar(p, tipo) }));
  return partes.filter(({ p, t, medido }, i) => !(i && continua.test(p)) && (medido || semMoldura(t))).length <= 1;
}
