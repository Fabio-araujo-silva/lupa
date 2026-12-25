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

