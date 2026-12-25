// O produto que a pessoa escolheu a dedo num mercado, procurado nos outros.
//
// Vale o mesmo código de barras ou, sem ele, o nome mais parecido. Preço não entra na conta aqui: o mais barato não
// pode ganhar por ser outra coisa. Então a troca nunca muda, por conta própria:
//   1. o tipo do produto (pneu não é limpa pneu; de comida, só a mesma comida);
//   2. o que ele anuncia não ter ("sem açúcar", "sem lactose", "sem gás");
//   3. o detalhe que faz dele outra compra (tamanho da fralda, FPS, voltagem, em pó ou líquido);
//   4. o tamanho da embalagem, acima de três vezes.
// Sem ninguém assim, o mercado não tem: a pessoa vê que falta e troca se quiser.

import { ehDeBicho, temMarca } from './busca.js';
import { extrairGramatura, precoUnitario } from './gramatura.js';
import { alimentoDaLinha } from './nutrientes.js';
import { lerVariantes, variantesBatem } from './remedio.js';
import { PERTO, distanciaTamanho, tamanhoDe } from './tamanho.js';
import { contemFrase, normalizar, setorDe } from './texto.js';

const OLHAR = 14;                  // quantos de cada mercado seguem para a escolha
const TRES_VEZES = Math.log(3.01); // o sachê de 85 g não é o saco de 15 kg
const SEIS_VEZES = Math.log(6);    // de litro para quilo a conta é grossa, mas o pote de 1,3 L não é o picolé de 106 g

// ---------- o nome, escrito igual em todas as lojas ----------

// cada loja chama de um jeito
const SINONIMOS = [
  [/\b(?:creme|gel|pasta) (?:dental|de dentes?)\b/g, 'dentifricio'],
  [/\b(?:antisseptico|enxaguante|enxaguatorio) bucal\b/g, 'enxaguante'], [/\bescovas? (?:dental|dentais|de dentes?)\b/g, 'escovadental'],
  [/\blava roupas?\b/g, 'sabao'],
  [/\balimento (?:umido |seco |completo )*(?:para|p) (?=caes|cao|cachorros?|gatos?)/g, 'racao '],
  [/\bgomas?(?: de)? mascar\b/g, 'chiclete'],
  [/\b(?:coloracao|tonalizante)\b/g, 'tintura'],
  [/\b(?:odorizante|odorizador|aromatizante|aromatizador|purificador de ar|difusor)\b/g, 'desodorizador'],
  [/\b(?:deo |desodorante )?(?:locao|creme|leite|emulsao)(?: deo| desodorante)? (?:hidratante|corporal)\b|\bdeo hidratante\b/g, 'hidratante'],
  [/\bdesodorante sanitario\b/g, 'desodorizador sanitario'], [/\bantitranspirante\b|\bdeo\b/g, 'desodorante'],
  [/\b(?:limpa|multiuso|desengordurante|saponaceo)\b/g, 'limpador'],
  [/\bbebida (?:com|mista de|mista|a base de) suco\b/g, 'suco'],
  [/\bcafe em capsulas?\b|\bcapsulas? (?:de |com )?(?=cafe\b)/g, 'cafe capsula '],
  [/\bchocolate para cobertura\b/g, 'cobertura chocolate'], [/\bchocolate (?:em )?po\b/g, 'chocopo'], [/\bcacau (?:em )?po\b/g, 'cacaupo'], [/\bdrops\b/g, 'bala'],
  [/^creme (?:de )?chantilly\b/g, 'chantilly'], [/\bcereais\b/g, 'cereal'], [/\bbarr(?:a|inha)s? (?:de )?(?:cereal|nuts)\b|\bcereal (?:em )?barra\b/g, 'barracereal'],
  [/\bpe (?:de )?moleque\b/g, 'pedemoleque'], [/^alimento a base (?:de )?soja\b/g, 'bebida soja'], [/^alimento a base (?:de )?/g, ''], [/^lasanha (?=.*\b(?:ovos|semola|grano duro)\b)/g, 'massa lasanha '],
  [/^multi inseticida\b/g, 'inseticida multi'], [/\bla (?:de )?aco\b/g, 'esponja aco'], [/\bassadeiras?\b/g, 'forma'], [/\bchinelos?\b/g, 'sandalia'],
  [/^suplemento alimentar\b/g, 'suplemento'], [/^passata\b/g, 'molho passata'], [/^desinfetante (?=.*\bcloro\b)/g, 'cloro '],
  [/\b(?:toalhas?|lencos?) umedecid[ao]s?\b/g, 'lenco umedecido'], [/\btoalhas? (?:de )?papel\b/g, 'papel toalha'],
  [/\bsemi desnatad[ao]\b/g, 'semidesnatado'], [/\bxampu\b/g, 'shampoo'], [/\bcond\b/g, 'condicionador'], [/\bbolachas?\b/g, 'biscoito'], [/\bchopp?\b/g, 'cerveja'], [/\b(?:aguardente|pinga)\b/g, 'cachaca'],
  [/\bgiovanna baby\b/g, 'giovanna'], [/\b(?:perfume|cheir(?:o|inho)) de bebe\b/g, 'perfume'], [/\b(?:baby|bebes?|kids|junior|criancas?)\b/g, 'infantil'], [/\broupinhas?\b/g, 'pants'], [/\b(fralda|roupa intima|absorvente|aparelho (?:de )?barbear)s? descartave(?:l|is)\b/g, '$1'],
  [/\bsnacks?\b/g, 'salgadinho'], [/^(?:salgadinhos? (?:de )?batata|batata (?:frita|chips|ondulada|lisa))\b(?!.*congelad)/g, 'chips'], [/\bcamisinhas?\b/g, 'preservativo'], [/\bfita dental\b/g, 'fio dental'], [/\bducha\b/g, 'chuveiro'],
  [/\baparelhos? (?:descartave(?:l|is) )?(?:de |para )?barbear\b/g, 'barbeador'], [/\baparelhos? (?:descartave(?:l|is) )?(?:de |para )?(?:depilar|depilacao)\b/g, 'barbeador feminino'], [/\bbarbeador (?!feminino)(?=.*\b(?:venus|soleil|women)\b)/g, 'barbeador feminino '],
  [/\barborio\b/g, 'arboreo'],
];

const FALTA = 'acucar|lactose|alcool|sal|gas|gluten';
const SEM_X = new RegExp(`\\b(?:sem|zero|livre de|s)(?: adicao)?(?: de)? (${FALTA})(?:es)?\\b`, 'g');
/** "zero" sozinho é sem álcool na cerveja, sem lactose no leite (não no fermentado) e sem açúcar no resto. */
const zeroDeQue = (n) => (/\b(?:cerveja|chopp?|sidra|espumante|vinho|enxaguante|antisseptico)\b/.test(n) ? 'semalcool' : /^(?:leite(?! fermentado)|requeijao|queijo|creme de leite)\b/.test(n) ? 'semlactose' : 'semacucar');

/** O nome com as mesmas palavras em qualquer loja: "Lava Roupas Líquido s/ Perfume" -> "sabao liquido s perfume". */
export function nomeDe(l) {
  if (l.nd !== undefined) return l.nd;
  let n = l.n;
  for (const [de, para] of SINONIMOS) n = n.replace(de, para);
  n = n.replace(/\bacucares\b/g, 'acucar').replace(/\b0[.,]0 ?%?/g, 'zero ').replace(SEM_X, 'sem$1').replace(/\b(?:diet|sugar free|pepsi black)\b/g, '$& semacucar').replace(/\bzero\b/g, () => zeroDeQue(l.n));
  // água que não diz nada é sem gás
  if (/^agua (?!tonica|sanitaria|oxigenada|micelar|de coco|boricada|termal|perfumada|para )/.test(n) && !/\b(?:c|com) gas\b|\bgaseificada\b|semgas/.test(n)) n += ' semgas';
  return (l.nd = n.replace(/\s+/g, ' ').trim());
}

// ---------- 1. o tipo ----------

const LIGA = /^(?:d[aeo]s?|em|para|por|tipo|e|p)$/;
const PARA = /^(?:com|c|sabor|sabores|recheio|sem\w*)$/; // daqui em diante é o que vai dentro
// anunciam a família, e o nome de verdade pode vir logo depois: "Biscoito Wafer", "Doce Suspiro", "Pão Bisnaguinha"
const FAMILIA = /^(?:kit|molho|biscoito|doce|pao|barra|tablete|refil|mini|peixe|empanado|refrigerante|cerveja|vinho|licor|bebida|suco|alvejante|chuveiro|po|cogumelo|acendedor|cafe|capsula|bombom|desodorante|absorvente|petisco|spray|suplemento)$/;
// já dizem tudo sozinhas: o que vem depois é a marca, a linha, o cheiro ou a promessa
const SOZINHA = /^(?:shampoo|condicionador|sabonete|dentifricio|escovadental|enxaguante|desodorante|hidratante|amaciante|detergente|desinfetante|desodorizador|chiclete|fralda|chips|barracereal|pedemoleque)$/;
// famílias que são comida pronta: o biscoito de polvilho não é polvilho, e o vinho espanhol não é o licor espanhol
const PRATO = /^(?:molho|biscoito|pao|doce|bebida|licor|suco|refrigerante|cerveja|vinho|peixe|empanado)$/;
const INGREDIENTE = /^(?:leite|chocolate|mel|polvilho|coco|amendoim|castanha|gergelim|acai|soja|milho|aveia|arroz|trigo|queijo|manteiga|cafe|cacau|canela|gengibre|banana|morango|uva|laranja|limao|maca|manga|pessego|goiaba|maracuja|ameixa|abobora|tomate|pimenta|batata|cebola|alho|azeitona|carne|frango|calabresa|presunto|picanha|sal|ovo|hamburguer|pizza|salada|lasanha|macarrao|churrasco)$/;
// não é tipo de nada: "Bombom Recheado" não é "Biscoito Recheado"
const QUALIDADE = /^(?:super|natal|rechead[ao]|tradicional|original|torrado|integral|cremos[ao])$/;
// sozinhas não dizem que produto é: "Papel Chamex A4" não é papel higiênico, e "Creme Io-Iô" não é desodorante
const VAGA = /^(?:creme|oleo|gel|pasta|po|papel|saco|pano|toalha|agua|massa|mix|mistura|caixa|conjunto|escova|mousse|cera|palito|fio|filme|fita|suporte|porta|cabo|jogo|suplemento)$/;
export const singular = (w) => (w.length > 4 ? w.replace(/s$/, '') : w);

/** "Nivea Men Desodorante" começa pela marca, e o tipo vem depois. */
const comecaPelaMarca = (l) => Boolean(l.m) && `${l.n} `.startsWith(`${l.m} `);
const COMUM = 8;
/** As palavras que costumam abrir o nome dos produtos: são elas que dizem o tipo quando a marca vem na frente. */
function aberturas(indice) {
  if (indice.aberturas) return indice.aberturas;
  const n = new Map();
  for (const l of indice.linhas) {
    const w = !comecaPelaMarca(l) && nomeDe(l).split(' ').find((x) => x.length > 1 && !/^\d/.test(x) && !LIGA.test(x));
    if (w) n.set(singular(w), (n.get(singular(w)) || 0) + 1);
  }
  return (indice.aberturas = n);
}

/** O que o produto é: a primeira palavra e, se ela só anuncia a família, também a seguinte. [] = o nome não diz. */
function tiposDe(l, abre) {
  if (l.tp) return l.tp;
  const marca = new Set((l.m || '').split(' '));
  let ws = nomeDe(l).split(' ');
  if (comecaPelaMarca(l)) {
    const corte = ws.findIndex((w) => PARA.test(w) || w === 'para'); // o "Finish Secante para Lava-Louças" não lava louça
    const logo = ws.findIndex((w) => !marca.has(w)); // em "Nestlé Chocolate Prestígio" é o tipo; em "Bis ao Leite", o sabor
    const antes = ws.slice(0, corte < 0 ? ws.length : corte)
      .map((w, i) => (marca.has(w) || /^(?:doce|refil|kit|mini|po)$/.test(w) || (INGREDIENTE.test(singular(w)) && !(w === 'chocolate' && i === logo)) ? '' : singular(w)));
    let k = antes.findIndex((w) => SOZINHA.test(w));
    if (k < 0) k = antes.findIndex((w) => abre.get(w) >= COMUM);
    if (k < 0) return (l.tp = []);
    ws = ws.slice(k);
  }
  const tipos = [];
  for (const w of ws) {
    if (w.length < 2 || /^\d/.test(w) || LIGA.test(w) || (tipos.length && marca.has(w))) continue;
    if (PARA.test(w)) break;
    if (QUALIDADE.test(w)) continue;
    tipos.push(singular(w));
    if (!FAMILIA.test(singular(w))) break;
  }
  return (l.tp = tipos);
}
// a peça tem o nome do aparelho inteiro dentro do dela
const PECA = /^(?:resistencia|refil|capa|suporte|tampa|porta|adaptador|cabo|carregador|bico|peca)\b/;
/** As palavras sem as quais o outro não é o mesmo tipo: "papel higienico", "wafer" (de "Biscoito Wafer"), "shampoo". */
function tipoPedido(l, ws = palavrasDe(l)) {
  // na Água de Coco da marca Kero Coco, um dos dois "coco" é o tipo
  const nome = nomeDe(l).split(' '), daMarca = (l.m || '').split(' '), vezes = (xs, w) => xs.filter((x) => x === w).length;
  const marca = new Set(daMarca.filter((w) => vezes(nome, w) <= vezes(daMarca, w))), kit = ws[0] === 'kit';
  // "Kit Infantil Baruel Shampoo" não é qualquer kit de criança: o que vale é o que vem dentro
  ws = ws.filter((w, k) => !(kit && k && (w === 'infantil' || marca.has(w))) && w !== 'sabor');
  ws = VAGA.test(ws[0]) ? ws.filter((w, k) => !k || !marca.has(w)).slice(0, 2) : ws.slice(0, 2).filter((w, k) => !k || !marca.has(w));
  if (SOZINHA.test(ws[0])) return ws.slice(0, 1);
  if (/^(?:biscoito|pao|doce|molho)$/.test(ws[0]) && INGREDIENTE.test(singular(ws[1] ?? ''))) return ws; // o "Bis ao Leite" não é doce de leite
  const certas = ws.filter((w) => !FAMILIA.test(singular(w)));
  return certas.length ? certas : ws;
}
/** "Cebola, Alho e Salsa Kitano" e "Tempero Kitano Cebola, alho e salsa": ao outro só falta a palavra da família. */
const nomeQuaseIgual = (a, b, nome) => palavrasDe(a).length > 2 && PECA.test(a.n) === PECA.test(b.n)
  && palavrasDe(a).every((w) => nome.has(w) || w === 'tempero' || FAMILIA.test(singular(w))) && ![a, b].some((l) => SOZINHA.test(l.tp?.[0]));
/** O "Sapólio Radium" tem o tipo na própria marca. */
const naMarca = (tipo, l) => comecaPelaMarca(l) && l.m.split(' ').includes(tipo);
function mesmoTipo(a, b, abre) {
  const x = tiposDe(a, abre), y = tiposDe(b, abre);
  // "Coca-Cola Original 2L" não diz que é refrigerante: não dá para negar pelo tipo
  if (!x.length || !y.length || naMarca(x[0], b) || naMarca(y[0], a)) return true;
  const p = x.find((t) => PRATO.test(t)), q = y.find((t) => PRATO.test(t));
  if (p && q && p !== q && !(/^(?:bebida|suco)$/.test(p) && /^(?:bebida|suco)$/.test(q))) return false;
  return x.some((t) => y.includes(t) && (Boolean(p) === Boolean(q) || !INGREDIENTE.test(t)));
}

// ---------- 2. o que ele anuncia não ter ----------

// em que a falta muda a compra; no resto, dizer ou não é só rótulo
const IMPORTA = {
  acucar: /^(?!adocante|vinagre|agua(?! tonica)|coco\b|cafe|leite(?! condensado)|suco\b.*(?:integral|100%))/,
  lactose: /\b(?:leite|iogurte|queijo|requeijao|manteiga|margarina|cream cheese|bebida lactea|whey|composto)\b/,
  alcool: /\b(?:cerveja|vinho|espumante|sidra|filtrado|coquetel|gin)\b/,
  sal: /^(?!shampoo|condicionador|kit|mascara|hidratante|tratamento|creme (?:para |de )?pentear)/,
  gas: /^agua\b/,
};
const faltas = (l) => (l.ft ??= Object.keys(IMPORTA).filter((x) => nomeDe(l).includes(`sem${x}`) && IMPORTA[x].test(nomeDe(l))).join());
// quem escolheu o macarrão sem glúten ou o chocolate sem lactose não pode comer o outro; já o contrário é só preço
const DE_TRIGO = /\b(?:macarrao|massa|pao|biscoito|bolo|torrada|farinha|cerveja|cereal|granola|aveia|mistura|empanado|pizza|lasanha|cookie|wafer)\b/;
const RESTRICAO = { gluten: DE_TRIGO, lactose: /./, alcool: /^enxaguante\b/ };
const perdeARestricao = (fixa, l) => Object.keys(RESTRICAO).some((x) => nomeDe(fixa).includes(`sem${x}`) && !nomeDe(l).includes(`sem${x}`) && RESTRICAO[x].test(nomeDe(fixa)));

// ---------- 3. o detalhe que faz dele outra compra ----------

const todos = (re, t) => [...new Set([...t.matchAll(re)].map((m) => m[1]))];

/** Em pó, líquido, em barra, moído... O café "em pó" é o moído; o chocolate e o sabonete que não dizem são os de barra. */
function jeitos(l, t) {
  const xs = todos(/\b(em po|po\b|em barra|em gel|gel|liquid|aeross?ol|spray|roll on|bastao|pastilha|soluvel|moido|em graos?)/g, t).map((x) => x.replace('em ', '').replace(/^aeross?ol$/, 'spray').replace(/^graos$/, 'grao'));
  if (/\bcafe\b/.test(t)) return xs.includes('soluvel') ? ['soluvel'] : xs.length ? xs.map((x) => (x === 'po' ? 'moido' : x)) : /\b(?:vacuo|almofada|torrado)\b/.test(t) ? ['moido'] : [];
  if (/^sabao\b/.test(t)) return /\b(?:barra|pedra|pedacos?)\b/.test(t) ? ['barra'] : /\bpasta\b/.test(t) ? ['pasta'] : xs.length || l.un !== 'L' ? xs : ['liquid'];
  if (/^chocolate\b.*\bgranulado\b/.test(t)) return ['granulado'];
  if (/^(?:\S+ ){0,2}(?:barra|tablete) (?:de )?chocolate\b|^(?:chocolate|bombom)\b/.test(t) && !xs.length) return ['barra'];
  if (/^sabonete\b/.test(t) && !xs.length) return [l.un === 'L' ? 'liquid' : 'barra'];
  return xs;
}

const PILHAS = [[/\b(?:aaa|palito)\b/, 'aaa'], [/\b(?:aa|pequenas?|peq|lr6\w*)\b/, 'aa'], [/\b9 ?v(?:ts|olts)?\b/, '9v'], [/\bmedia\b/, 'c'], [/\bgrande\b/, 'd']];
function pilha(t) {
  if (!/^(?:pilha|bateria)\b/.test(t)) return [];
  const x = t.match(/\bcr ?(\d{4})\b/)?.[1] ?? PILHAS.find(([re]) => re.test(t))?.[1];
  return x ? [x] : [];
}

/** A cor da tintura pelo número, que cada loja escreve de um jeito: "7.1", "71"; "5.0", "50", "500". */
export function corDaTintura(t) {
  const n = t.match(/\b(?:tintura|coloracao|tonalizante|tinta (?:de |para )?cabelos?)\b/) && t.replace(/\d+(?:[.,]\d+)? ?(?:g|gr|ml|un|kg|%)(?= |$)|100%/g, ' ').match(/\b(\d{1,4})(?:[.,](\d{1,2}))?[a-z]?\b/);
  return n ? [`${n[1]}${n[2] ?? ''}`.replace(/(?<=\d)0+$/, '')] : [];
}

// de adulto e de criança são compras diferentes, e só o de criança se anuncia
const HIGIENE = /\b(?:shampoo|condicionador|dentifricio|enxaguante|sabonete|escovadental|hidratante|protetor|desodorante|desodorizador)\b/;
// de beber, o que se vende por quilo é o pó
const BEBIDA = /^(?:refresco|suco|nectar|bebida|cha|cafe|isotonico|energetico|achocolatado|leite(?! (?:condensado|fermentado)))\b/;
// para onde vai: o hidratante labial não é o do corpo, e a pedra do vaso não é o spray da sala
const LUGAR = [[/\bcorp(?:o|oral)\b/, 'comum'], [/\bintim/, 'intimo'], [/\blabial\b/, 'labio'], [/\b(?:facial|rosto)\b/, 'rosto'], [/\bmaos\b/, 'maos'], [/\bpes?\b/, 'pes'], [/\b(?:sanitari[ao]|vaso|acoplada)\b/, 'vaso'], [/\b(?:carros?|automotiv[ao]|auto)\b/, 'carro']];
function lugarDe(l, t) {
  const dito = LUGAR.find(([re]) => re.test(t))?.[1];
  if (dito || !/^desodorizador\b/.test(t)) return [dito ?? 'comum'];
  // o odorizador de carro muitas vezes só diz que é de carro pela prateleira onde está, e "Bazar" não diz nada
  const c = normalizar(l.c);
  return /\bautomotiv|\bcarros?\b/.test(c) ? ['carro'] : /^(?:bazar)?$/.test(c) ? [] : ['comum'];
}
const PAR = /\bshampoo\b.*\bcondicionador\b|\bcondicionador\b.*\bshampoo\b/;

/** O primeiro nome da tabela que o texto diz; sem nenhum, `senao`. */
const qual = (tabela, t, senao = null) => [tabela.find(([, re]) => re.test(t))?.[0] ?? senao].filter(Boolean);
// o que limpa vidro não limpa forno, e a pastilha do vaso não é o limpador da casa
const USO = [['vaso', /\b(?:sanitari[ao]|vaso|privada|acoplada)\b|\bpastilha adesiva\b|^(?!.*\bbanheiro\b).*\bharpic\b/], ['carro', /\b(?:automotiv[ao]|automove(?:l|is)|carros?|pneus?|parabrisas?)\b/], ['vidro', /\b(?:vidros?|vidrex)\b/],
  ['forno', /\bforno\b/], ['metal', /\b(?:aluminio|inox|metais)\b/]];
// a cápsula só serve na máquina dela, e a do Dolce Gusto não serve em nenhuma outra
const MAQUINA = [['dolce gusto', /\bdolce ?gusto\b/], ['outra', /\b(?:capsulas?|nespresso|espresso|ristretto|lungo)\b/]];
const COMODO = [['banheiro', /\b(?:banheiros?|limo|box|sanitari[ao]|vaso|harpic)\b/], ['cozinha', /\b(?:cozinhas?|gordura|desengordura\w*)\b/]];
const LUVA = [['carro', /\bautomove(?:l|is)\b|\bmicrofr?ibra\b/], ['forno', /\bsilicone\b|\btermica\b/], ['descartavel', /\bvinil|\bdescartave(?:l|is)\b|\bnitrilica\b/], ['limpeza', /\blatex\b|\bmultiuso\b|\bconfort\b|\bveloute\b/]];
const NUMERO_DA_LUVA = [['p', /\b(?:p|peq|pequena)\b/], ['m', /\b(?:m|mde|media)\b/], ['xg', /\b(?:xg|gg)\b/], ['g', /\b(?:g|gde|grande)\b/]];
const PAO = [['queijo', /\bpao de queijo\b/], ['mel', /\bpao de mel\b/], ['alho', /\balho\b/], ['tortilha', /\btortilh|\bwraps?\b|\brap ?10\b/], ['bisnaguinha', /\bbisnag/], ['hot dog', /\bhot ?dog\b|\bcachorro quente\b/], ['hamburguer', /\bhamburguer|\bburger\b/], ['sirio', /\b(?:sirio|pita)\b/], ['forma', /\bforma\b/]];
const CARNE = [['moida', /\bmoid[ao]\b/], ['desfiada', /\bdesfiad[ao]\b/]];
// a carga de uma linha não encaixa no aparelho da outra
const BARBEAR = [['mach3', /\bmach ?3\b/], ['fusion', /\b(?:fusion|proglide|proshield)\b/], ['venus', /\bvenus\b/], ['sensor', /\bsensor\b/], ['prestobarba', /\bprestobarba\b/], ['bic', /\bbic\b/]];

/** Só há conflito quando os dois nomes dizem e dizem coisas diferentes. */
function detalhes(l) {
  if (l.dt) return l.dt;
  const t = nomeDe(l);
  return (l.dt = {
    ...lerVariantes(l.n), // o tamanho da fralda, o FPS e a fase da fórmula infantil
    volts: /\bbivolt\b/.test(t) ? [] : todos(/\b(110|127|220) ?v(?:olts)?\b/g, t).map((v) => (v === '127' ? '110' : v)),
    jeito: jeitos(l, t), pilha: pilha(t), cor: corDaTintura(t),
    tom: /\btintura\b/.test(t) ? todos(/\b(louro|castanho|preto|ruivo|vermelho|marsala|chocolate|cinza)\b/g, t) : [],
    calcado: /^sandalia\b/.test(t) ? todos(/\b(\d{2}) \d{2}\b/g, t) : [],
    genero: todos(/\b(masculin|men\b|feminin|women\b)/g, t).map((x) => (/^m/.test(x) ? 'm' : 'f')),
    vinho: /^(?:vinho|espumante|frisante)\b/.test(t) ? todos(/\b(tinto|branco|rose)\b/g, t) : [],
    docura: /^(?:vinho|espumante|frisante)\b/.test(t) ? todos(/\b(suave|seco|demi|brut|moscatel)\b/g, t) : [],
    bicho: ehDeBicho(l) ? todos(/\b(ca[eo]|cachorro|gato)/g, t).map((x) => (x === 'gato' ? x : 'cao')) : [],
    idade: ehDeBicho(l) ? todos(/\b(filhote|infantil|adulto|senior)/g, t).map((x) => (x === 'infantil' ? 'filhote' : x)) : [],
    castrado: /\bracao\b/.test(t) ? [/\bcastrad/.test(t) ? 'sim' : 'nao'] : [],
    pronta: /^cha\b/.test(t) ? [l.un === 'L' || (l.un !== 'kg' && /\b(?:pronto|ice tea)\b/.test(t)) ? 'L' : 'kg'] : BEBIDA.test(t) && /^(?:kg|L)$/.test(l.un ?? '') ? [l.un] : [],
    esponja: /^esponja\b/.test(t) ? [/\baco\b/.test(t) ? 'aco' : /\bbanho\b|\binfantil\b/.test(t) ? 'banho' : 'louca'] : [],
    milho: /^milho\b/.test(t) ? [/\bpipoca\b/.test(t) ? 'pipoca' : 'verde'] : [],
    filtro: /^filtro\b/.test(t) ? todos(/\b(10[0-4]|(?<=\bn ?)[1-6])\b/g, t) : [],
    // o álcool acendedor não vai na mão, e o que limpa verdura não é o do chão
    alvo: /^(?:alcool|desinfetante|cloro|sanitizante)\b/.test(t) ? [/\b(?:acendedor|churrasqueira|lareira)\b/.test(t) ? 'fogo' : /\b(?:hortifruti|verduras?|frutas|legumes)\b/.test(t) ? 'comida' : 'casa'] : [],
    capsula: [/\bcapsulas?\b/.test(t) || (/\bdolce ?gusto\b/.test(t) && !/^(?:cafeteira|maquina)\b/.test(t)) ? 'capsula' : 'solto'],
    maquina: qual(MAQUINA, t),
    uso: /\b(?:limpador|removedor|polidor|desodorizador)\b/.test(t) ? qual(USO, t, /\blimpador\b(?!.*\b(?:desinfetante|cloro)\b)/.test(t) && 'casa') : [],
    pao: /^(?:pao|tortilhas?|bisnag\w+|wraps?|rap)\b/.test(t) ? qual(PAO, t) : [],
    carne: /^(?:carnes?|patinho|acem|musculo|paleta|coxao|frango|peito|costela|pernil|lombo|file)\b/.test(t) ? qual(CARNE, t) : [],
    comodo: /\b(?:limpador|desinfetante|removedor)\b/.test(t) ? qual(COMODO, t) : [],
    luva: /^luva\b/.test(t) ? qual(LUVA, t) : [], mao: /^luva\b/.test(t) ? qual(NUMERO_DA_LUVA, t) : [],
    feijao: /^feijao\b/.test(t) ? todos(/\b(preto|carioc|branco|fradinho|vermelho|jalo|rajado|corda|verde)/g, t) : [],
    barbear: /^(?:cargas?|refil|laminas?)\b/.test(t) ? qual(BARBEAR, t) : [],
    fermento: /\bfermento\b/.test(t) ? qual([['biologico', /\bbiologic|\binstantaneo\b|\bfresco\b|\bseco\b/], ['quimico', /\bquimic|\bpo\b|\broyal\b/]], t) : [],
    watts: /^lampada\b/.test(t) ? todos(/\b(\d+(?:[.,]\d)?) ?w\b/g, t) : [],
    volumes: /\bagua oxigenada\b/.test(t) ? todos(/\b(\d+) ?vol/g, t) : [],
    vela: /^vela\b/.test(t) ? todos(/\bn(?:r|umero|[^a-z0-9 ])?\.? ?(\d)\b/g, t) : [],
    lugar: HIGIENE.test(t) && !/\b(?:absorvente|protetor diario)\b/.test(t) ? lugarDe(l, t) : [],
    publico: HIGIENE.test(t) ? [/\binfantil\b/.test(t) ? 'infantil' : 'todos'] : [],
    par: /\b(?:shampoo|condicionador)\b/.test(t) ? [PAR.test(t) && !/\b2 em 1\b/.test(t) ? 'os dois' : 'um'] : [],
    fralda: /\bfralda/.test(t) ? [/geriatric|adult|incontinencia|bigfral|plenitud|\btena\b/.test(t) ? 'adulto' : 'bebe'] : [],
  });
}

// ---------- a procura ----------

// não dizem o que o produto é, a não ser quando são ele ("Garrafa Plástica")
const ENFEITE = /^(?:d[aeo]s?|com|sem|em|para|por|tipo|pacote|caixa|garrafa|lata|pet|frasco|bandeja|tampa|peca|vacuo|resfriad[ao]|congelad[ao]|unidades?|longa|vida|pouch|sache|pote|squeeze|embalagem|economic[ao])$/;
// diferença que pesa, mas não impede: sem ninguém melhor, serve
const MUDA = /^(?:light|integral|desnatado|semidesnatado|organic[ao]|descafeinado|infantil|pants?|descartavel|kit|refil)$/;
// "Chá Branco" é cheiro, "Galinha Caipira" é sabor e "dupla face" é esponja: estas só contam em quem elas separam
const MUDA_NELE = [[/^(?:ovos?|frango|galinha)\b/, /^(?:caipira|branco|vermelho)$/], [/^arroz\b/, /^(?:branco|parboilizado|basmati|arboreo|japones)$/],
  [/^papel (?:higienico|toalha)\b/, /^(?:simples?|dupla|tripla)$/], [/\bbarbeador\b/, /^feminino$/]];
const mudancas = (l) => (l.mu ??= [...new Set(palavrasDe(l).map(singular).filter((w) => MUDA.test(w) || MUDA_NELE.some(([quem, qual]) => qual.test(w) && quem.test(nomeDe(l)))))]);
export const palavrasDe = (l) => (l.pd ??= [...new Set(nomeDe(l).split(' ').filter((w, k) => w.length > 1 && !/^\d/.test(w) && (!k || !ENFEITE.test(w))))]);

// o escolhido diz que é de hot dog e o outro cala: pode ser, mas quem diz o mesmo vem antes
const MELHOR_DIZER = ['pao', 'feijao', 'carne', 'luva', 'fermento'];

const deLitroParaQuilo = (a, b) => (a && b && /^(?:L,kg|kg,L)$/.test(`${a.u},${b.u}`) ? Math.abs(Math.log(a.v / b.v)) : 0);

// o vinho Gato Negro, a língua de gato e o cachorro-quente são de gente
const DE_BICHO = /\b(?:racao|caes|cao|cachorros?(?! quente)|(?<!lingua de )gatos?(?! negro))\b/;
const inicios = (l) => { const [a, b] = palavrasDe(l); return b ? [`${a} ${b}`, a] : a ? [a] : []; }; // [] = nome só de números
const COMIDA = /^(?:hortifruti|carnes|frios|padaria|mercearia|bebidas)$/;
const DA_CASA = /^(?:limpeza|casa)$/; // o balde está nos dois
// arquiva de tudo em "bem estar": há água de coco junto da água oxigenada
const ARQUIVA_MAL = new Set(['tenda']);
/** A categoria em que a maioria das lojas guarda o que começa com as mesmas palavras. */
function prateleiras(indice) {
  if (indice.prateleiras) return indice.prateleiras;
  const grupos = new Map(), saida = new Map();
  for (const l of indice.linhas) {
    if (ARQUIVA_MAL.has(l.mercado)) continue;
    for (const k of inicios(l)) {
      const g = grupos.get(k) ?? grupos.set(k, new Map()).get(k), s = (l.s ??= setorDe(l.c, indice.tipo));
      if (!g.has(s)) g.set(s, []);
      g.get(s).push(l.c);
    }
  }
  for (const [k, g] of grupos) {
    const total = [...g.values()].reduce((s, cs) => s + cs.length, 0);
    const [setor, cs] = [...g].sort((a, b) => b[1].length - a[1].length)[0];
    const doLado = [...g].reduce((n, [s, xs]) => n + (COMIDA.test(s) === COMIDA.test(setor) ? xs.length : 0), 0);
    if (total >= 3 && setor !== 'outros' && cs.length * 2 >= total) saida.set(k, { categoria: cs[0], certeza: k.includes(' ') ? 1 : doLado / total });
  }
  return (indice.prateleiras = saida);
}
/** "Maçã Pink Lady" fica com as maçãs. Sem categoria, não dá para saber. */
function prateleiraDe(indice, l) {
  const p = prateleiras(indice);
  return p.get(inicios(l).find((x) => p.has(x))) ?? { categoria: '', certeza: 0 };
}
const DE_CORPO = /\b(?:corp(?:o|oral)|cabelos?|capilar|cach(?:os|ead\w*)|fios|volume|definicao|pentea\w+|modelador\w*|pele|pes|banho|massagem|fixacao|antisseptico)\b/;
/** Os setores em que o produto pode estar: o da loja e o da maioria, sem misturar comida com o que não é. */
function setoresDe(indice, l) {
  if (l.ss) return l.ss;
  const { categoria, certeza } = prateleiraDe(indice, l);
  const dela = (l.s ??= setorDe(l.c, indice.tipo)), maioria = setorDe(categoria, indice.tipo), mal = ARQUIVA_MAL.has(l.mercado);
  if (maioria === 'outros') return (l.ss = mal && !COMIDA.test(dela) && !DE_CORPO.test(l.n) ? ['outros'] : [dela]);
  if (dela === 'outros' || COMIDA.test(dela) === COMIDA.test(maioria)) return (l.ss = [dela, maioria]);
  // uma palavra só diz pouco: "gelatina" é de comer e de cabelo
  if (mal && !COMIDA.test(dela)) return (l.ss = certeza >= 0.75 && !DE_CORPO.test(l.n) ? [maioria] : [dela]);
  return (l.ss = certeza === 1 ? [dela, maioria] : [dela]);
}

/** O escolhido que já não está no catálogo: só resta o nome que a tela guardou. */
export function soPeloNome(indice, nome) {
  const n = normalizar(nome);
  const u = precoUnitario(1, extrairGramatura(nome));
  const abre = aberturas(indice); // há quem cadastre "Coquetel" como marca
  const m = [...indice.marcas.keys()].filter((x) => x.length > 2 && contemFrase(n, x) && !(abre.get(singular(x)) >= COMUM)).sort((a, b) => b.length - a.length)[0] ?? '';
  const l = { n, m, c: '', p: null, disp: 0, preco: 1, unit: u?.valor ?? null, un: u?.un ?? null };
  l.c = DE_BICHO.test(n) ? 'pet' : prateleiraDe(indice, l).categoria;
  return l;
}

/**
 * Os equivalentes em cada mercado, o melhor primeiro.
 * @param fixa a linha do índice que a pessoa escolheu
 * @param veto ids de itens que não servem
 * @param entre só destas linhas, e todas as que servirem: quem vai olhar o preço (src/similares.js) já separou as dele
 */
export function equivalentes(indice, fixa, veto = null, entre = null) {
  const ws = palavrasDe(fixa), abre = aberturas(indice);
  // "Nivea Men Desodorante" tem o tipo depois da marca, e vale tanto o começo do nome quanto ele
  const dito = comecaPelaMarca(fixa) ? tiposDe(fixa, abre) : [];
  const tipos = [tipoPedido(fixa), ...(dito.length ? [tipoPedido(fixa, dito)] : [])];
  const comecos = [...ws.slice(0, 2), ...tipos.flat()];
  const muda = mudancas(fixa);
  const comida = alimentoDaLinha(fixa, indice.tipo);
  const setores = setoresDe(indice, fixa), bicho = ehDeBicho(fixa);
  const outroSetor = (l) => setores[0] !== 'outros' && setoresDe(indice, l)[0] !== 'outros' && !setoresDe(indice, l).some((s) => s !== 'outros' && setores.some((x) => x === s || (DA_CASA.test(x) && DA_CASA.test(s))));
  const alvo = tamanhoDe(fixa);
  const porMercado = new Map();
  for (const l of entre ?? indice.linhas) {
    if (!l.disp || l === fixa || veto?.has(l.item)) continue;
    const mesmoCodigo = Boolean(fixa.p) && l.p === fixa.p;
    if (!mesmoCodigo && !comecos.some((w) => nomeDe(l).includes(w))) continue;
    const nome = new Set(palavrasDe(l));
    const parte = ws.filter((w) => nome.has(w)).length / ws.length;
    const d = distanciaTamanho(l, alvo);
    // a Cachaça e a Aguardente 51 só têm em comum o tamanho; o queijo prato e a vitamina de aveia, nada: é cadastro errado
    const gemeo = mesmoCodigo && (parte > 0 || (d != null && d <= PERTO));
    if (!gemeo) {
      if (comida) { if (alimentoDaLinha(l, indice.tipo) !== comida) continue; }
      else if (outroSetor(l) || ehDeBicho(l) !== bicho || !(parte >= 0.6 || tipos.some((t) => t.every((w) => nome.has(w)))) || !(mesmoTipo(fixa, l, abre) || nomeQuaseIgual(fixa, l, nome))) continue;
      if (d > TRES_VEZES || (d == null && deLitroParaQuilo(tamanhoDe(l), alvo) > SEIS_VEZES) || faltas(l) !== faltas(fixa) || perdeARestricao(fixa, l) || !variantesBatem(detalhes(fixa), detalhes(l))) continue;
      if (String(detalhes(l).linha) !== String(detalhes(fixa).linha)) continue; // o composto lácteo comum não é a fórmula do bebê
    }
    const outro = muda.filter((w) => !mudancas(l).includes(w)).length + mudancas(l).filter((w) => !muda.includes(w)).length;
    const nota = (gemeo ? 9 : 0) + parte + (temMarca(l, fixa.m) ? 0.3 : 0) - outro * 0.5 - (d == null ? 0.3 : d <= PERTO ? 0 : d <= 0.8 ? 0.4 : 0.6)
      - (detalhes(l).lugar.length === detalhes(fixa).lugar.length ? 0 : 0.2) - MELHOR_DIZER.filter((k) => detalhes(fixa)[k].length && !detalhes(l)[k].length).length * 0.2;
    if (!porMercado.has(l.mercado)) porMercado.set(l.mercado, []);
    porMercado.get(l.mercado).push({ l, nota });
  }
  for (const [m, lista] of porMercado) {
    lista.sort((a, b) => b.nota - a.nota || (a.l.unit ?? Infinity) - (b.l.unit ?? Infinity) || a.l.preco - b.l.preco || a.l.item - b.l.item);
    porMercado.set(m, (entre ? lista : lista.slice(0, OLHAR)).map((c) => c.l));
  }
  return porMercado;
}
