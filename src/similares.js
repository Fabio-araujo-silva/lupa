// Os parecidos mais baratos do produto que a pessoa tem na mão, dentro da loja.
//
// Um similar errado queima a confiança de quem está com o produto na mão, e uma lista vazia, não. Por isso a regra é ao
// contrário da busca: os dois nomes têm de dizer a MESMA coisa. Cada palavra que só um deles diz ("morango", "integral",
// "sensitive") desmente a troca, a não ser que seja a marca, a embalagem ou enfeite daquele tipo de produto ("agulhinha"
// no arroz, "almofada" no café). Só depois src/equivalentes.js confere o tipo, o tamanho e os detalhes.
// Remédio não passa por aí: só troca por outro de mesma substância, dose, forma e liberação.

import { principiosDe, remedioDe } from './busca.js';
import { associacao } from './carrinho-farmacia.js';
import { equivalentes, nomeDe, palavrasDe, singular } from './equivalentes.js';
import { capacidade } from './gramatura.js';
import { composicao, lerVariantes, outraComposicao } from './remedio.js';
import { PERTO, distanciaTamanho, tamanhoDe } from './tamanho.js';
import { setorDe } from './texto.js';

const FORA = 3;                 // das outras lojas, só os melhores: a pessoa está nesta
const VALE = 0.03;              // por menos que isto ninguém devolve o produto à prateleira
const BARATO_DEMAIS = 2 / 3;    // a um terço do preço costuma ser outra coisa, ou o tamanho lido errado
const GENERICO = 0.95;          // mas o genérico custa mesmo um décimo da marca, e ali a substância e a dose já conferem
const TRES_VEZES = Math.log(3.01);

/** Leite de bebê se troca com o pediatra, e nunca por preço. */
const FORMULA = new RegExp('\\b(?:formulas? infanti(?:l|s)|compostos? lacteos?|primeira infancia|aptamil|aptanutri|nestogeno|nestonutri|nan|nanlac|neslac|milnutri|'
  + 'enfamil|enfagrow|similac|neocate|pregomin|alfare|alfamino|profutura|ninho fases)\\b');

// ---------- o que cada nome diz ----------

// a mesma coisa escrita de dois jeitos
const IGUAIS = [
  [/\bextra ?forte\b/g, 'extraforte'], [/\bdolce ?gusto\b/g, 'dolcegusto'], [/\b(?:spaghett?i|spaguett?i)\b/g, 'espaguete'], [/\bpena\b/g, 'penne'],
  [/\b(?:lamen|miojo|noodles?)\b/g, 'instantaneo'], [/\b(?:mussarela|mozz?arell?a)\b/g, 'mucarela'], [/\bmaisena\b/g, 'maizena'],
  [/\bpuro? malte?\b/g, 'puromalte'], [/\blong neck\b/g, ' '], [/\bextra virgem\b/g, 'extravirgem'], [/\b(?:mint|hortela|menthol)\b/g, 'menta'],
  [/\b(?:white|whitening|branqueador|branqueamento|clareador|clareamento|dentes brancos)\b/g, 'branco'],
  [/\b(?:sensibilidade|sensivel|sensiveis|sensitive)\b/g, 'sensivel'], [/\b(?:men|masculino)\b/g, 'masculino'],
  [/\b(?:women|feminino)\b/g, 'feminino'], [/\binvisivel\b/g, 'invisible'], [/\b(?:caes|cachorros?)\b/g, 'cao'], [/\bcitrus\b/g, 'citrico'],
  [/\bcool menta\b/g, 'menta'], [/(?<=^sabao\b.*)\b(?:pedra|pedacos?)\b/g, 'barra'], [/\b(?:tablets?|tabletes?)\b/g, 'tablete'],
  [/\b(?:shortinho|calca|roupinha)\b/g, 'pants'], [/(?<=^macarrao\b.*)\bn\d+\b/g, ' '],
];
/** "branca" e "branco", "carnes," e "carne": a mesma palavra. */
const raiz = (w) => singular(w.replace(/[^a-z0-9]+/g, '')).replace(/^(.{4,})a$/, '$1o');
const raizes = (s) => new Set(s.split(' ').map(raiz));

// rótulo, embalagem e propaganda: não dizem nada do que vem dentro
const ENFEITE = raizes('tradicional original classico classic novo nova un unid ml kg gr lt litro metro leve pague mais menos gratis lv pg preco especial oferta desconto '
  + 'semgluten promo promocional promocao economico super vegano display multipack pack sabor sabores tp t1 tipo1 tpo qualidade brasil nacional uht '
  + 'tetra pak caixinha vidro stand sleek vd emb brinde tamanho familia tradicao ao na no necessario vasilhame retornavel');
// e, em cada tipo, o que todos têm ou que ninguém escolhe
const ENFEITE_DE = [
  [/^arroz\b/, 'branco agulhinha grao longo fino polido premium'], [/^feijao\b/, 'premium nobre'],
  [/^cafe\b/, 'almofada torrado moido po cafe instantaneo granulado matinal tradicao sachet'], [/^leite\b/, 'liquido instantaneo'],
  [/^leite condensado\b/, 'integral'], [/^macarrao\b/, 'ovos semola semolado turma massa'], [/^molho (?:de )?tomate\b/, 'refogado pronto caseiro oro'],
  [/^agua\b/, 'mineral natural semgas'], [/^cerveja\b/, 'pilsen lager'], [/^azeite\b/, 'oliva portugues italiano espanhol chileno selecao'],
  [/^(?:margarina|manteiga)\b/, 'cremosa sal extra primeira lipidios'], [/^requeijao\b/, 'cremoso copo'], [/^iogurte\b/, 'polpa batido parcialmente'],
  [/^biscoito\b/, 'recheio fonte calcio'], [/^biscoito\b.*\bcracker\b/, 'amanteigado'], [/^empanado\b/, 'crocante'], [/^presunto\b/, 'cozido'],
  [/^pao\b/, 'macio'], [/^fuba\b/, 'milho'], [/^farinha\b.*\bmandioca\b/, 'crua'], [/^linguica\b/, 'suina fresca'],
  [/^(?:racao|petisco)\b/, 'adulto meses anos'], [/^farinha\b.*\btrigo\b/, 'branca'],
  [/^(?:carne|patinho|acem|musculo|paleta|coxao|contra|file mignon|picanha|alcatra|maminha|fraldinha|costela bovina|lagarto|cupim)\b/, 'bovina peca pedaco porcionada'],
  [/^(?:frango|coxa|sobrecoxa|asa|peito|file de peito|file peito|coracao|moela)\b/, 'frango bandeja'],
  [/^papel (?:higienico|toalha)\b/, 'rolo vip toque seda neutro branco macio compacto softy bianco deluxe'],
  [/^dentifricio\b/, 'menta protecao anticarie fluor acao completa prevencao ativa dentes limpeza ativado tripla triple maxima'],
  [/^enxaguante\b/, 'antisseptico'], [/^lenco umedecido\b/, 'infantil limpeza suavidade'], [/^desodorante\b/, 'protecao'],
  [/^(?:shampoo|condicionador)\b/, 'cabelos'], [/^(?:milho|ervilha)\b/, 'vapor'],
].map(([re, s]) => [re, raizes(s)]);

// Nestes o resto do nome é cheiro e propaganda ("Maçã", "Brisa do Mar", "Lavagem Perfeita"), e quem não acha o mesmo cheiro
// leva outro. Só estas palavras fazem dele outra compra.
const SO_IMPORTA = [
  [/^detergente\b/, 'neutro coco po tablete pastilha maquina sanitario bloco pedra adesivo gel concentrado antibac antibacteriano infantil alcalino '
    + 'acido clorado secante spray capsula acelerador'],
  [/^amaciante\b/, 'concentrado diluido infantil hipoalergenico sensivel carne tempero secadora lenco'],
  [/^desinfetante\b/, 'aerossol spray alcool inpm bruto limo banheiro cozinha extrato gel espuma concentrado infantil limpador carro tira pedra'],
  [/^limpador\b.*\bperfumado\b/, 'cozinha banheiro concentrado cremoso cloro pesada alcool spray tira limo forno aluminio inox gordura diluivel '
    + 'infantil madeira laminado porcelanato moveis desinfetante gel'],
  [/^sabao\b/, 'po liquido barra pedra pasta concentrado infantil coco neutro delicadas fina preta escuras branca coloridas sanitizante amaciante '
    + 'hipoalergenico tira manchas intimo puro limpador la gel capsula alvejante'],
  [/^fralda\b/, 'pants noturna geriatrica adulto incontinencia piscina pisc mar agua swimmers splasher pano recem calca'],
].map(([re, s]) => [re, raizes(`${s} kit refil`)]);

// o que o nome diz sem usar a palavra: a "Geleia Linea" é sem açúcar, o "Iogurte Molico", magro, e o Kit Kat é um wafer.
// [quem, o que ele é (sem isto, a própria palavra achada), a menos que o nome já diga]
const DIZ = [
  [/\b(?:molico|corpus|linea|lowcucar)\b/, 'magro', /^adocante|\b(?:zero|diet|light|sem|desnatad[oa])\b/],
  [/\bsensodyne\b/, 'sensivel'], [/\b(?:parodontax|periogard)\b|(?<=\bdental\b.*)\bprevent\b/, 'gengiva'], [/\bh2oh\b/, 'agua'], [/\bfruit shoot\b/, 'infantil'],
  // o chocolate de linha própria não é a barra: só se troca por ele mesmo
  [new RegExp('(?<=^(?:barra de )?(?:chocolate|bombom)\\b.*)\\b(?:m m ?s|kit ?kat|snickers|twix|bis|kinder|suflair|io io|prestigio|charge|crunch|lollo|'
    + '5 ?star|baton|alpino|talento|galak|laka|shot|oreo)\\b')],
  [/\b(?:ruffles|lay ?s|pringles)\b/, 'batata'], [/\b(?:blue moon|hoegaarden)\b/, 'trigo'], [/\bflying fish\b/, 'limao'],
  [/\bbebida (?:com|mista de|mista|a base de) suco\b/, 'bebida'], // diluída, não é o suco
  [/(?<=^absorvente interno\b.*)\bsuper\b/], [/\b(?:venus|soleil)\b/, 'feminino', /\bfeminin/],
  [/[a-z]kids\b/, 'infantil'], [/\b50\b(?= (?:mulher|homem)\b)|(?<=\b(?:mulher|homem|senior) )50\b/],
  // a caixa de sachês é da lanchonete, não de quem levou o pote
  [/^(?:maionese|ketchup|catchup|mostarda|molho|sal|acucar|azeite)\b.*(?:\b\d{2,4} ?x ?\d{1,2} ?(?:g|ml)\b|\b\d{1,2} ?(?:g|ml)\b.*\b\d{3} ?un)/, 'porcao'],
  [/\b[23] ?(?:x|em) ?1\b/, 'emum'], // o shampoo 2 em 1 já é o condicionador
  [/\bcor \d+/], // o protetor com cor, a base, a tintura
  [/\b[a-z]{2} ?0\d\b/], // "CH-02" e "CH-03" são duas fórmulas
  [/(?<=\bcolageno\b.*)\b(?:tipo|uc) ?(?:2|ii)\b/, 'tipo2'], // o da articulação não é o hidrolisado
  [/(?<=\belastico\b.*)\b\d+(?:[.,]\d+)? ?mm\b/], // o de 2 mm é um fio, e o de 15, uma faixa
  [/^(?:desodorante|antitranspirante)\b.*\b[3-6]\d ?ml\b/, 'rollon', /\b(?:aeros|spray|roll|creme|gel|stick|barra)/], // o aerossol tem 150
];

/** Palavras que são marca: quase sempre estão no nome de quem fabrica ("nestle" no "Cereal Nescau Nestlé"). */
function marcasDe(indice) {
  if (indice.palavrasDeMarca) return indice.palavrasDeMarca;
  const vistas = new Map();
  for (const l of indice.linhas) {
    if (!l.m) continue; // a Nissei não diz a marca de quase nada
    const marca = new Set(l.m.split(' ').map(singular)); // a marca é "Johnsons Baby", e o nome diz "Johnson's"
    for (const w of palavrasDe(l).map(singular)) {
      const v = vistas.get(w) ?? vistas.set(w, { n: 0, dela: 0 }).get(w);
      v.n++;
      if (marca.has(w)) v.dela++;
    }
  }
  return (indice.palavrasDeMarca = new Set([...vistas].filter(([, v]) => v.dela >= v.n * 0.6).map(([w]) => w)));
}

/**
 * O que o nome diz: { marca, tudo, importa }, as palavras em ordem alfabética. `importa` é o que tem de ser igual; quase
 * sempre é `tudo`, menos onde o resto é só cheiro.
 */
function lerNome(indice, l) {
  if (l.lido) return l.lido;
  const marcas = marcasDe(indice), nome = nomeDe(l).split(' '), daMarca = (l.m || '').split(' ');
  // no "Café Pilão" da marca Café Pilão, "café" é o tipo; no Leite de Coco Mais Coco, um dos dois "coco" também
  const vezes = (xs, w) => xs.filter((x) => singular(x) === singular(w)).length; // a marca é "Tourinho", e o nome diz "Tourinhos"
  const ehMarca = (w) => marcas.has(singular(w)) || (w !== nome[0] && vezes(nome, w) <= vezes(daMarca, w));
  // a ameixa sem caroço não é a com, nem a caixa sem tampa; em "Hellmann's Squeeze" não falta nada
  const possessivo = (w) => indice.marcas.has(`${w} s`) || indice.marcas.has(`${w}s`);
  const faltam = new Set(nome.filter((w, k) => /^[a-z]{3}/.test(w) && (nome[k - 1] === 'sem' || (nome[k - 1] === 's' && !possessivo(nome[k - 2])))));
  const ditas = [...palavrasDe(l).filter((w) => !ehMarca(w) && !faltam.has(w)), ...[...faltam].map((w) => `sem${w}`)];
  const texto = IGUAIS.reduce((t, [de, para]) => t.replace(de, para), ditas.join(' '));
  const enfeites = [ENFEITE, ...ENFEITE_DE.filter(([re]) => re.test(texto)).map(([, xs]) => xs)];
  const ws = [...new Set(texto.split(' ').map(raiz))].filter((w) => w.length > 1 && !enfeites.some((xs) => xs.has(w)));
  const teores = [...l.n.matchAll(/(\d+(?:[.,]\d+)?) ?%/g)].map((m) => `${Number(m[1].replace(',', '.'))}%`); // "70% cacau"
  // o whisky de 12 anos não é o de 8, nem o repelente de bebê, o das crianças
  const idade = /^(?:whisky|whiskey|rum|cachaca|brinquedo|repelente)\b/.test(texto) ? l.n.match(/\d+ anos|\b(?:bebe|baby|infantil|kids)\b/g) ?? [] : [];
  const calado = DIZ.filter(([, , dito]) => !dito?.test(l.n)).flatMap(([re, palavra]) => { const m = re.exec(l.n); return m ? [raiz(palavra ?? m[0])] : []; });
  const fator = lerVariantes(l.n).fps.map((n) => `fps${n}`);
  const tudo = [...new Set([...ws, ...teores, ...idade, ...calado, ...fator])].sort().join(' ');
  const solto = SO_IMPORTA.find(([re]) => re.test(texto));
  const importa = solto ? `${texto.split(' ')[0]}: ${ws.filter((w) => solto[1].has(w)).sort().join(' ')}` : tudo;
  return (l.lido = { marca: palavrasDe(l).filter(ehMarca).map(singular).sort().join(' '), tudo, importa });
}

/** Os produtos de um índice pelo que importa no nome deles: quem diz outra coisa nem é olhado. */
const porNome = (indice) => (indice.porNome ??= Map.groupBy(indice.linhas, (l) => lerNome(indice, l).importa));

// ---------- os do mesmo tipo ----------

// sem dizer o sabor ou o formato, o nome não diz o que é: o "Refrigerante Dolly 2L" pode ser qualquer um
const PEDE_SABOR = 'refrigerante suco nectar refresco biscoito cookie wafer bala chiclete pirulito salgadinho chips sorvete picole chocolate bombom barracereal '
  + 'gelatina bolo cha sopa tempero molho pizza pao doce isotonico vinho licor iogurte bebida macarrao mistura sobremesa queijo petisco '
  + 'kit brinquedo acessorio aperitivo whisky sabonete desodorante hidratante shampoo condicionador';
const NAO_E_SABOR = raizes(`${PEDE_SABOR} aerossol aerosol roll on spray barra tinto light zero diet liquido po recheado crocante cremoso mini `
  + 'integral desnatado instantaneo infantil lacteo refrescante refrigerado concentrado pronto fruta misto duplo triplo duo chip elma cereal matinal '
  + 'suplemento complemento polivitaminico multivitaminico alimentar vitaminico nutricional vita capsula comprimido drageas goma softgel revestido '
  + 'mole gelatinosa premium mulher homem senior adulto cabelo');
const pedemSabor = new Set(`${PEDE_SABOR} cereal suplemento vitamina complemento polivitaminico multivitaminico creme gel locao serum pomada`.split(' '));
function dizOSabor(l) {
  const daMarca = l.lido.marca.split(' '), tipo = nomeDe(l).split(' ').find((w) => !daMarca.includes(singular(w))); // "Dersani Creme Hidratante"
  const diz = (w) => w && w !== raiz(tipo ?? '') && !NAO_E_SABOR.has(w) && !/^(?:sem|fps|\d)/.test(w);
  return !pedemSabor.has(tipo) || composicao(l.n).length > 0 || l.lido.tudo.split(' ').some(diz);
}

const EMBALAGEM = /\b(?:lata|garrafa|caixa|pacote|sache|pote|vidro|pet|bandeja|galao|balde|maco|refil)\b/g;
const embalagem = (l) => [...new Set(l.n.match(EMBALAGEM) ?? [])].sort().join();
/** "Panela 20cm", "Pilha 9V", "Balão Nº 5 un": os números que são da peça, e não quanto vem. */
const numeros = (l) => (l.n.replace(/(?<!\bn[ .o]*|\d)\d+(?:[.,]\d+)? ?(?:un\w*|ml|l|kg|g|gr)\b/g, ' ').match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join();
const tamanhoDaFralda = (l) => (/\bfralda\b/.test(nomeDe(l)) ? lerVariantes(l.n).tam.join() || '?' : '');
/** A carne resfriada não é a congelada, nem o milho da lata, o do freezer. */
const CONSERVADO = [['congelado', /\bcongelad/], ['cozido', /\bvapza\b|\bcozid/], ['fresco', /\b(?:resfriad|fresc|bandeja)/]];
const conservado = (l) => CONSERVADO.find(([, re]) => re.test(l.n))?.[0];
function outroFrio(indice, a, b) {
  const [x, y] = [conservado(a), conservado(b)];
  if (x && y) return x !== y;
  // sem dizer, o da feira é fresco e o da mercearia, de prateleira; já no balcão de carnes e frios pode ser qualquer um
  const calado = setorDe((x ? b : a).c, indice.tipo), dito = x ?? y;
  return Boolean(dito) && ((calado === 'hortifruti' && dito !== 'fresco') || (calado === 'mercearia' && dito !== 'cozido'));
}

/** O pote de 800 ml não é o de 530, nem o saco de lixo de 50 litros, o de 110. */
function cabeOMesmo(a, b) {
  const [x, y] = [capacidade(a.n), capacidade(b.n)];
  return x === y || (x !== null && y !== null && Math.abs(Math.log(x / y)) < 0.15);
}

/** O "Eximia Fortalize S" não é o Eximia Fortalize, nem a vitamina D, a E, nem o ômega 3-6-9, o 3. O S de "Johnson's" não diz nada. */
function letras(l) {
  const n = /['’´`]s\b/i.test(l.nome) ? l.n.replace(/ s\b/g, '') : l.n;
  return (n.match(/\bvitamina [a-z]\b|\b[bdks]\b|\b3\W?6\W?9\b/g) ?? []).sort().join();
}
/** Na farmácia, fora dos remédios: a mesma vitamina, com a mesma dose; o creme com 10% de ureia não é o de 20%. */
const mesmaDose = (a, b) => setorDe(b.c, 'farmacia') !== 'medicamentos' && remedioDe(a).cruas.join() === remedioDe(b).cruas.join() && letras(a) === letras(b)
  && !outraComposicao(composicao(a.nome), composicao(b.nome));

/** Os que uma pessoa aceitaria no lugar de `linha`, em qualquer loja e a qualquer preço. */
function mesmoTipo(indice, linha) {
  if (FORMULA.test(linha.n)) return [];
  const { importa, marca } = lerNome(indice, linha), setor = setorDe(linha.c, indice.tipo);
  const outraMarcaServe = dizOSabor(linha), fralda = tamanhoDaFralda(linha), peca = setor === 'casa' || setor === 'outros';
  // do mesmo fabricante, outra marca é outra linha; a Nissei não diz o fabricante, e aí vale o que está no nome
  const outroFabricante = (l) => (l.m || linha.m ? l.m !== linha.m : !marca.split(' ').some((w) => w && lerNome(indice, l).marca.split(' ').includes(w)));
  const serve = (l) => !FORMULA.test(l.n)
    && (lerNome(indice, l).marca === marca || (outraMarcaServe && outroFabricante(l)))
    && fralda !== '?' && tamanhoDaFralda(l) === fralda
    && (!peca || numeros(l) === numeros(linha))
    && cabeOMesmo(linha, l) && !outroFrio(indice, linha, l)
    && (indice.tipo !== 'farmacia' || mesmaDose(linha, l));
  return [...equivalentes(indice, linha, null, porNome(indice).get(importa) ?? []).values()].flat().filter(serve);
}

// ---------- remédio ----------

// o XL dura 24 horas e o SR, 12: os dois são de liberação prolongada, e um não faz o serviço do outro. O AAS Protect só se
// desfaz no intestino, o Lamitor CD se dissolve na água, e o Alenia Refil vem sem o inalador
const JEITO = new RegExp('\\b(?:xl|sr|la|dr|hbs|oros|retard|flash|odt|cd|desintegracao|enteric[oa]|protect|prevent|cardio|tamponad[oa]|refil|inalador|turb[ou]haler|diskus|'
  + 'gotas?|xarope|suspensao|solucao|spray|aeross?ol|elixir|creme|pomada|gel|locao|unguento|'
  + 'mastigave(?:l|is)|sublingua(?:l|is)|orodispersive(?:l|is)|dispersive(?:l|is)|gastrorresistentes?|soluve(?:l|is))\\b', 'g');
const LINHA = /\b(?:infantil|pediatric[oa]|bebe|baby|kids|criancas?|composto|plus|max|duo|dc|sinus|dia|noite|\d+ ?(?:h|hrs|horas)|(?:sem|zero) acucar|diet)\b/g;
const achadas = (re, n) => [...new Set(n.match(re) ?? [])].map(singular).sort().join();

// "Kit Glifage XR 30 comprimidos 10 Unidades" e "24 + 4 comprimidos": quantos vêm, ou quantos têm remédio, ninguém garante. E em
// "70 Cápsulas + 14 Comprimidos" cada parte é um remédio: não há preço por unidade
const CONTA_INCERTA = /\bkit\b|\d+ ?\+ ?\d+ (?:comprimidos?|dr[aá]geas?|c[aá]psulas?)\b|\d+ c[aá]psulas? ?\+ ?\d+ comprimidos?\b/i;
// o comprimido com gosto se mastiga ou se desfaz na boca: não é o de engolir
const GOSTO = /\b(?:sabor|morango|menta|hortela|limao|laranja|cereja|framboesa|abacaxi|tutti)\b/;
/** O creme ginecológico: às vezes só a prateleira diz que é. */
const vaginal = (l, forma) => /\b(?:intra)?vagina(?:l|is)\b|\bginecologic|\bovulos?\b/.test(l.n) || (forma === 'creme' && /ginecolog/.test(l.c));

/** A cartela da pílula: a de 28 traz comprimidos de pausa, e quem toma a de 21 não troca por ela. As caixas de 63 são três de 21. */
const cartela = (substancia, total) => (/estradiol|gestrel|drospirenona|gestodeno|noretisterona/.test(substancia) ? [28, 24, 21].find((n) => total % n === 0) ?? total : 0);

// a substância às vezes vem só da prateleira da farmácia, e estas não dizem nenhuma: dois fitoterápicos de 50 mg são dois remédios
const VAGA = /^(?:remedio|medicament)|fitoterapic|homeopatic|associac/;

/** "Allestra 30 ... Etinilestradiol 20mcg": o número da marca da pílula é a dose do hormônio, e aqui um dos dois está errado. */
function doseDesmentida(substancia, { n }, doses) {
  const daMarca = /etinilestradiol/.test(substancia) && /^[a-z]+ ([23][05]) /.exec(n)?.[1];
  return Boolean(daMarca) && !doses.includes(`${daMarca / 1000}mg`);
}

const salDito = (nome) => lerVariantes(nome).sal.sort().join();
/** O que não pode mudar de um remédio para o outro; null = o nome não deixa ter certeza. */
function formulaDe(indice, l) {
  if (l.fo !== undefined) return l.fo;
  const r = remedioDe(l), substancia = principiosDe(indice).de(l), v = lerVariantes(l.nome);
  if (!substancia || VAGA.test(substancia) || !r.doses.length || !r.forma || !r.total || v.insulina.length || CONTA_INCERTA.test(l.nome)
    || doseDesmentida(substancia, l, r.doses)) return (l.fo = null);
  const dito = achadas(JEITO, l.n.replace(/\bsl\b/, 'sublingual')) || (r.forma === 'comprimido' && GOSTO.test(l.n) ? 'com gosto' : '');
  const jeito = [dito, vaginal(l, r.forma) ? 'vaginal' : /\baplicador/.test(l.n) && 'aplicador'].filter(Boolean).join();
  const chave = [substancia, r.doses, r.forma, r.un, r.prolongada, associacao(l), cartela(substancia, r.total), jeito, achadas(LINHA, l.n)];
  return (l.fo = { chave: JSON.stringify(chave), sal: salDito(l.nome) });
}

/**
 * As marcas que têm o de pôr debaixo da língua ou o que se desfaz na boca, sem outro nome para ele: o "Rivotril 0,25mg" que
 * não diz qual dos dois é deixa dúvida. Já o "Miosan" é o comum, porque o outro se chama "Miosan ODT".
 */
function marcasNaBoca(marcaDe, iguais) {
  const chave = (l) => `${marcaDe(l).split(' ')[0]}|${remedioDe(l).doses}`;
  const naBoca = ({ n }) => /\b(?:sl|sublingua(?:l|is)|mastigave(?:l|is)|(?:oro)?dispersive(?:l|is))\b/.test(n) || (GOSTO.test(n) && !/\beferv/.test(n));
  const semOutroNome = (l) => naBoca(l) && !/\b(?:odt|flash|jet)\b/.test(l.n);
  const marcas = new Set(iguais.filter((l) => marcaDe(l) && semOutroNome(l)).map(chave));
  return (l) => !naBoca(l) && remedioDe(l).forma === 'comprimido' && marcas.has(chave(l));
}

/** O sal de um remédio. "Primogyna 1mg" não diz, mas a caixa ao lado diz "Primogyna Valerato de Estradiol". */
function salDe(indice, l) {
  const f = formulaDe(indice, l), { de, marcaDe, irmaos } = principiosDe(indice);
  if (f.salCerto !== undefined) return f.salCerto;
  const outros = f.sal || !marcaDe(l) ? [] : irmaos(l).filter((x) => de(x) === de(l) && remedioDe(x).forma === remedioDe(l).forma);
  const ditos = new Set([f.sal, ...outros.map((x) => salDito(x.nome))].filter(Boolean));
  return (f.salCerto = ditos.size === 1 ? [...ditos][0] : '');
}

/** "Sulfato" e "sulfato sódico" são o mesmo sal, um dito por inteiro. */
function salBate(a, b) {
  const [x, y] = [a.split(','), b.split(',')];
  return x.every((s) => y.includes(s)) || y.every((s) => x.includes(s));
}
// 1 mg de valerato de estradiol não é 1 mg de estradiol: o éster entra no peso, e aí calar não basta
const ESTER = /valerat|enantat|cipionat|decanoat|undecilat/;
/** Mesma substância, dose, forma e liberação. O sal que um nome cala só passa se a substância é vendida com um só. */
function mesmoRemedio(indice, linha) {
  const f = formulaDe(indice, linha);
  if (!f) return [];
  const { de, daSubstancia, marcaDe } = principiosDe(indice);
  const daMesma = daSubstancia(de(linha)), semCerteza = marcasNaBoca(marcaDe, daMesma);
  if (semCerteza(linha)) return [];
  const iguais = daMesma.filter((l) => formulaDe(indice, l)?.chave === f.chave && !semCerteza(l));
  const sal = salDe(indice, linha), ditos = iguais.map((l) => salDe(indice, l)).filter(Boolean);
  const umSal = ditos.every((x) => salBate(x, ditos[0])), pesa = ditos.some((x) => ESTER.test(x));
  // dois que se calam são o mesmo, menos no éster e no diclofenaco: o potássico age logo, e o sódico, devagar
  const calados = !pesa && (umSal || !ditos.some((x) => /potassic/.test(x)));
  function mesmoSal(l) {
    const s = salDe(indice, l);
    if (s && sal) return salBate(s, sal);
    return s || sal ? umSal && !pesa : calados || (marcaDe(l) !== '' && marcaDe(l) === marcaDe(linha));
  }
  return iguais.filter((l) => l.disp && mesmoSal(l));
}

// ---------- quanto custa pela mesma medida ----------

// pesam quase o mesmo que a água: 170 g e 170 ml são o mesmo pote
const POTE = /^(?:iogurte|leite fermentado|bebida lactea|requeijao|ketchup|catchup|maionese|mostarda|molho|condicionador|hidratante|dentifricio)\b/;
const metros = (l) => (/^papel higienico\b/.test(l.n) ? Number(/(\d+) ?m(?:ts?|etros?)?\b/.exec(l.n)?.[1] ?? 0) : 0);
/** "Azitromicina 900mg 12ml" e "22,5ml": colher nenhuma leva 600 mg, então a dose é a do frasco inteiro, com mais ou menos água. */
function doseDoFrasco(l) {
  const { forma, un, cruas } = remedioDe(l);
  return forma === 'liquido' && un === 'ml' && cruas.length === 1 && parseFloat(cruas[0]) >= 600 && !/mg ?\//i.test(l.nome);
}
/** Quanto `l` é mais barato que `fixa` pela mesma medida (0.18 = 18%); null = não dá para comparar. */
function economiaDe(fixa, l, remedio) {
  if (remedio && doseDoFrasco(fixa)) return 1 - l.preco / fixa.preco;
  if (!(fixa.unit > 0) && !(l.unit > 0)) {
    if (/\b(?:peca|inteir[oa])\b/.test(`${fixa.n} ${l.n}`)) return null; // a mortadela em peça pode ter um quilo e meio ou cinco
    return embalagem(l) === embalagem(fixa) && numeros(l) === numeros(fixa) ? 1 - l.preco / fixa.preco : null;
  }
  if (!(fixa.unit > 0 && l.unit > 0)) return null;
  const [a, b] = [metros(fixa), metros(l)]; // o rolo de 20 m não sai pelo preço do de 30 m
  if (Boolean(a) !== Boolean(b) || Math.abs(Math.log(a / b)) > TRES_VEZES) return null; // nem o rolo de 300 m serve no banheiro de casa
  if (fixa.un !== l.un && !(/^(?:kg,L|L,kg|100 g,100 ml|100 ml,100 g)$/.test(`${fixa.un},${l.un}`) && POTE.test(nomeDe(l)))) return null;
  return 1 - (l.unit / (b || 1)) / (fixa.unit / (a || 1));
}

// ---------- a escolha ----------

/**
 * Os parecidos que custam menos pela mesma medida.
 * @param {object} indice   o índice do tipo de loja (catalogo.indice(tipo), montado por montarIndice de src/busca.js)
 * @param {object} linha    a linha do índice do produto que a pessoa tem na mão: na loja onde ela está ou, se o site de lá
 *   não o mostra, na loja mais barata que o tem
 * @param {{ mercado: string|null, quantos?: number }} o   mercado = a loja onde a pessoa está
 * @returns {{ aqui: {l, economia}[], fora: {l, economia}[], remedio: boolean }} economia = 0.18: 18% mais barato por kg, litro
 *   ou unidade; aqui = na loja dela; fora = nas outras, só o que ganha do melhor de aqui; remedio = trocar pede o farmacêutico
 */
export function similares(indice, linha, { mercado, quantos = 5 } = {}) {
  const remedio = indice.tipo === 'farmacia' && setorDe(linha.c, 'farmacia') === 'medicamentos';
  const alvo = tamanhoDe(linha), longe = (l) => distanciaTamanho(l, alvo) ?? 0;
  const dela = remedio ? null : lerNome(indice, linha);
  const mesmoNome = (l) => { const { marca, tudo } = lerNome(indice, l); return marca === dela.marca && tudo === dela.tudo; };
  const oMesmo = (l) => l === linha || (l.p && l.p === linha.p) || (!remedio && longe(l) < 0.03 && mesmoNome(l));
  const achados = (remedio ? mesmoRemedio(indice, linha) : mesmoTipo(indice, linha)).map((l) => ({ l, economia: economiaDe(linha, l, remedio) }))
    .filter(({ l, economia }) => economia > VALE && economia < (remedio ? GENERICO : BARATO_DEMAIS) && longe(l) <= TRES_VEZES && !oMesmo(l))
    .sort((a, b) => b.economia - a.economia || a.l.preco - b.l.preco);

  function escolher(xs, n) {
    const vistos = new Set(); // um por lista: o que já está em "aqui" pode custar a metade na outra loja, e isso interessa
    const mesmoCheiro = remedio ? xs : xs.filter(({ l }) => lerNome(indice, l).tudo === dela.tudo);
    const chave = (l) => (remedio ? `${l.n}|${l.mercado}` : mesmoCheiro.length ? `${lerNome(indice, l).marca}|${dela.tudo}` : lerNome(indice, l).marca);
    const perto = Map.groupBy(mesmoCheiro.length ? mesmoCheiro : xs, ({ l }) => longe(l) <= PERTO);
    const saida = [];
    // quem pegou 500 g quer outro de 500 g; o de um quilo e meio só completa a lista
    for (const x of [...perto.get(true) ?? [], ...perto.get(false) ?? []]) {
      if (saida.length === n || vistos.has(x.l.p ?? x.l) || vistos.has(chave(x.l))) continue;
      vistos.add(x.l.p ?? x.l).add(chave(x.l));
      saida.push(x);
    }
    return saida.sort((a, b) => b.economia - a.economia);
  }
  const aqui = escolher(achados.filter(({ l }) => l.mercado === mercado), quantos);
  const fora = escolher(achados.filter(({ l, economia }) => l.mercado !== mercado && economia > (aqui[0]?.economia ?? 0)), FORA);
  return { aqui, fora, remedio };
}
