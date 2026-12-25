// Extrai peso/volume/unidades do NOME do produto. É o que permite comparar R$/kg entre
// embalagens e perceber quando a embalagem encolheu (reduflação).
// Adaptado do parser do mercado-otimizador (mesmo dono), portado para JS puro.

import { normalizar } from './texto.js';
import { familiaFarmacia, precoUnitarioFarmacia, tamanhoFarmacia } from './remedio.js';

const PACK =
  /(?:\bc\/?\s*|\bcom\s+|\bpack\s+(?:c\/\s*)?|\bfardo\s*(?:com\s*)?|\bcaixa\s*(?:com\s*)?|\bcx\s*(?:com\s*)?|\bleve\s+|\bkit\s*(?:com\s*)?)(\d{1,3})\b(?!\s*(?:g|gr|kg|ml|l|lt)\b)/gi;
const MEDIDA =
  /(\d+(?:[.,]\d+)?)\s*(kg|kilo|quilo|kgs|g|gr|grs|gramas?|mg|l|lt|lts|litros?|ml|un|und|unid|unidades?|caps?|capsulas?|comp|comprimidos?|rolos?|folhas?|saches?)\b/gi;
// nestes o peso do nome já é o da bandeja ou da caixa: "Activia 450g pack com 6 unidades"
const PESO_DO_TODO = /\b(?:iogurtes?|leites? fermentados?|bombo(?:m|ns)|capsulas?)\b/;
// e nestes, até este tamanho e esta quantidade, é o de cada um: "Sabonete Dove 8 Unidades 90g", "Cerveja Império 350ml com 15"
const PESO_DE_UM = [
  [/\bpet com \d{1,2}$/, 3000, 12], // "Guaraná Antarctica 1L Pet com 2": são duas garrafas de um litro
  [/^(?:kit |pack )?(?:sabonetes?|creme dental|gel dental|desodorantes?|hamburguer|sabao)\b(?!.*\blencos?\b)/, 200, 60],
  [/^(?:kit |pack )?(?:refrigerantes?|cervejas?|energeticos?|lava loucas liquido)\b/, 600, 60],
  [/^(?:kit |pack )?(?:limpador|tira manchas?|difusor|odorizador|desodorizador|shampoo|condicionador|hidratante|locao|amaciante|repelente)\b/, 3000, 6],
  [/^(?:kit |pack )?(?:picole|ampola)\b/, 100, 60],
  [/^(?:kit |pack )?(?:ketchup|catchup|maionese|isotonicos?)\b.*\bcom 0?\d/, 600, 12],
];
// "2 unidades de 400ml", "50ml cada", "Kit Limpador 3 Unidades 500ml": aqui o próprio nome diz que a medida é a de um
const DE_CADA = /\b\d{1,3} ?un(?:id\w*)? de \d+(?:\.\d+)? ?(?:kg|g|ml|l)\b|\d ?(?:kg|g|ml|l) cada\b|\bkit (?:com )?\d{1,2} ?un|^kit (?!.*\b(?:gratis|com [a-z]{4})).*\d ?un(?:id\w*)?\b/;
// "Leve 12 Pague 11", "L3P2un": o que se leva é o primeiro número
const LEVE_PAGUE = /\b(?:leve|lv|l) ?(\d{1,3}) ?(?:un\w* )?(?:e )?(?:pague|pg|p) ?(\d{1,3})(?![\d.]| ?(?:kg|g|ml|l)\b)/;
// "Ref. 2151 un", "Vela Nº 9 un", "Pneu R14 un": é o número do produto, e não quantos vêm
const NUMERO_DELE = /(?:\b(?:ref|n|nr|cod|mod)[ .]*|[a-wyz])$/;
// nestes o volume é quanto cabe, e não o que vem: "Saco de Lixo 50L 30 un" se compara por unidade
const VASILHA = /^(?:(?:kit|jogo|conjunto|mini) (?:(?:com )?\d+ )?(?:de )?)?(?:sacos?|sacolas?|copos?|canecas?|xicaras?|tacas?|jarras?|garrafas?|potes?|tigelas?|saladeiras?|travessas?|assadeiras?|formas?|bandejas?|marmitas?|mamadeiras?|baldes?|bacias?|lixeiras?|cestos?|caixas? (?:organizadoras?|termicas?|plasticas?)|organizador|porta|dispenser|bules?|chaleiras?|panelas?|regador|pulverizador|air fryer|fritadeiras?|forno|liquidificador)\b/;

function numeroBr(s) {
  s = s.trim();
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return parseFloat(s);
}

function canonica(u) {
  const x = u.toLowerCase();
  if (/^(kg|kilo|quilo|kgs)$/.test(x)) return { un: 'g', fator: 1000 };
  if (/^(g|gr|grs|grama|gramas)$/.test(x)) return { un: 'g', fator: 1 };
  if (x === 'mg') return { un: 'g', fator: 0.001 };
  if (/^(l|lt|lts|litro|litros)$/.test(x)) return { un: 'ml', fator: 1000 };
  if (x === 'ml') return { un: 'ml', fator: 1 };
  return { un: 'un', fator: 1 };
}

/** Quantos litros cabem no saco, no copo ou no pote; null se não é um deles ou se o nome (já normalizado) não diz. */
export function capacidade(n) {
  if (!VASILHA.test(n)) return null;
  const litros = [...n.matchAll(/(\d+(?:[.,]\d+)?) ?(ml|l|lts?|litros?)\b/g)].map(([, v, u]) => numeroBr(v) / (u === 'ml' ? 1000 : 1));
  return litros.length ? Math.max(...litros) : null;
}

/** @returns {{valor:number, un:'g'|'ml'|'un', qtd:number, total:number, confianca:'alta'|'media'|'baixa'}} */
export function extrairGramatura(nome) {
  // em "Total 5 L'Oréal" não há 5 litros
  const texto = normalizar(nome).replace(/(\d),(\d)/g, '$1.$2').replace(/\bl[^a-z0-9]*oreal\b/g, 'loreal')
    .replace(/\b(\d) (\d{3}) ?kg\b/g, '$1.$2kg'); // "1 500kg": faltou a vírgula
  // "leve 770g pague 620g", "L 500 P 350ml": o que vai na embalagem é o "leve"
  const leve = texto.match(/leve\s+(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b/)
    ?? texto.match(/\b(?:leve|lv|l) ?(\d+(?:\.\d+)?) ?(?:e )?(?:pague|pg|p) ?\d+(?:\.\d+)? ?(kg|g|ml|l)\b/);

  let qtd = 1;
  let m;
  PACK.lastIndex = 0;
  while ((m = PACK.exec(texto)) !== null) {
    const n = parseInt(m[1], 10);
    if (n >= 2 && n <= 144 && !/^(?:%| ?em 1\b)/.test(texto.slice(PACK.lastIndex))) qtd = n; // "com 50% de desconto" não são cinquenta
  }

  const cands = [], vasilha = VASILHA.test(texto);
  MEDIDA.lastIndex = 0;
  while ((m = MEDIDA.exec(texto)) !== null) {
    const c = canonica(m[2]);
    if (c.un === 'un' && NUMERO_DELE.test(texto.slice(0, m.index))) continue;
    let valor = numeroBr(m[1]) * c.fator;
    if (vasilha && (c.un === 'ml' || valor > 1000)) continue; // "Mamadeira 240ml 2451 un"
    if (c.fator === 1000 && c.un === 'g' && valor >= 100_000) valor /= 1000; // "1050KG" são 1.050 g: ninguém vende 100 kg de uma vez
    if (Number.isFinite(valor) && valor > 0) cands.push({ valor, un: c.un });
  }

  if (leve) {
    const c = canonica(leve[2]);
    const valor = numeroBr(leve[1]) * c.fator;
    return { valor, un: c.un, qtd: 1, total: valor, confianca: 'alta' };
  }
  const [, leva, paga] = LEVE_PAGUE.exec(texto)?.map(Number) ?? [];
  if (leva > paga) {
    qtd = leva;
    if (cands.every((c) => c.un === 'un')) {
      // "Lenço com 48 unidades, leve 4 pague 3" são 192; já "leve 4 pague 3, 176 unidades" é a conta feita
      const cada = cands.find((c) => c.valor !== leva && c.valor !== paga)?.valor ?? 1;
      const total = cada > 100 ? cada : cada * leva;
      return { valor: total, un: 'un', qtd: 1, total, confianca: 'media' };
    }
  }

  // "Fígado Bovino Congelado Kg": sem número, o preço é o do quilo
  if (cands.length === 0 && /\bkg$/.test(texto)) return { valor: 1000, un: 'g', qtd: 1, total: 1000, confianca: 'media' };
  if (cands.length === 0 && qtd > 1 && (vasilha || /^ovos? /.test(texto))) return { valor: qtd, un: 'un', qtd: 1, total: qtd, confianca: 'media' }; // "Ovo Caipira c/10", "Saco Lixo 50L com 30"
  if (cands.length === 0) return { valor: 1, un: 'un', qtd, total: qtd, confianca: 'baixa' };

  const pesoVol = cands.filter((c) => c.un !== 'un');
  // com peso/volume, as "unidades" do nome viram multiplicador ("450g com 6 unidades" é um pack só)
  const escolha = (pesoVol.length ? pesoVol : cands).sort((a, b) => b.valor - a.valor)[0];

  // "6 x 350ml", "2x500g": o número depois do x tem de ser a medida.
  // ("Shampoo 2x1 650ml" é um 2 em 1, não duas embalagens.)
  const x = texto.match(/(?<![\d.])(\d{1,4})\s*x\s*(\d+(?:\.\d+)?)\s*(?:kg|kgs|g|gr|grs|mg|ml|l|lt|lts|litros?|gramas?|un|und|unid|unidades?)\b/);
  if (x && qtd === 1) {
    const n = parseInt(x[1], 10);
    if (n >= 2 && n <= 1000) qtd = n; // a caixa de sachês do restaurante: "Ketchup 168x7g"
  }
  // "Catchup Sachê 7g 190 un": cem unidades não cabem em 7 g, então o peso é o de cada uma
  const cento = !x && escolha.un !== 'un' && escolha.valor <= 10 && !/\b(?:comp|comprimidos?|caps?|capsulas?)\b/.test(texto) && cands.find((c) => c.un === 'un' && c.valor >= 100 && c.valor <= 1000);
  if (cento) return { valor: escolha.valor, un: escolha.un, qtd: cento.valor, total: escolha.valor * cento.valor, confianca: 'alta' };
  if (escolha.un === 'un') {
    // "Toalha Umedecida 4x60 un"; já "Pano 48 x 70 un" é a medida, e "Prato 50x 10 un", a caixa do atacado
    const total = x && x[1] <= 12 && Number(x[2]) === escolha.valor ? escolha.valor * Number(x[1]) : escolha.valor;
    return { valor: escolha.valor, un: 'un', qtd: 1, total, confianca: 'media' };
  }
  const varios = qtd > 1 ? qtd : cands.find((c) => c.un === 'un' && c.valor > 1 && c.valor <= 60)?.valor ?? 1;
  const deles = PESO_DE_UM.find(([re]) => re.test(texto));
  const deUm = deles ? escolha.valor <= deles[1] && varios <= deles[2] : (leva > paga || DE_CADA.test(texto)) && !PESO_DO_TODO.test(texto);
  if (deUm) qtd = varios;
  // "450g com 6 unidades" já traz o peso total; só multiplica quando o nome diz "6 x 350ml"
  // e em "225g com 9 unidades de 25g" os dois pesos confirmam que o maior é o de tudo
  const somado = qtd > 1 && pesoVol.some((c) => c.un === escolha.un && Math.abs(c.valor * qtd - escolha.valor) <= escolha.valor * 0.02);
  const multiplica = !somado && (deUm || Boolean(x) || (/\b(fardo|pack|caixa|cx)\b/.test(texto) && !PESO_DO_TODO.test(texto)));
  const total = multiplica ? escolha.valor * qtd : escolha.valor;
  return { valor: escolha.valor, un: escolha.un, qtd: multiplica ? qtd : 1, total, confianca: 'alta' };
}

/**
 * Tamanho do que é vendido por peso: vale o que a loja cobra, não o que o nome diz ("Bandeja 600g" cobrada por 480 g).
 * Peso 1 é o que a plataforma põe quando ninguém preenche: aí, se o nome diz menos ("Panetone 400g"), vale o nome.
 * @param {number} kg quilos por unidade
 * @param doNome o que extrairGramatura leu
 */
export function tamanhoPorPeso(kg, doNome) {
  const nomeVale = kg === 1 && doNome.un === 'g' && doNome.confianca !== 'baixa' && doNome.total < 1000;
  return nomeVale ? doNome : { total: Math.round(kg * 1000), un: 'g', confianca: 'alta' };
}

/** Preço por unidade de referência (kg, L ou unidade). */
export function precoUnitario(preco, g) {
  if (!g || !(g.total > 0) || g.confianca === 'baixa') return null;
  if (g.un === 'g') return { valor: (preco / g.total) * 1000, un: 'kg' };
  if (g.un === 'ml') return { valor: (preco / g.total) * 1000, un: 'L' };
  if (g.total > 1) return { valor: preco / g.total, un: 'un' };
  return null;
}

export function rotuloGramatura(total, un) {
  if (un === 'g') return total >= 1000 ? `${+(total / 1000).toFixed(2)} kg`.replace('.', ',') : `${+total.toFixed(1)} g`.replace('.', ',');
  if (un === 'ml') return total >= 1000 ? `${+(total / 1000).toFixed(2)} L`.replace('.', ',') : `${+total.toFixed(0)} ml`;
  return `${total} un.`;
}

// "Família": o mesmo produto em tamanhos diferentes cai na mesma chave (marca + nome sem medidas).
export function chaveFamilia(nome, marca) {
  const semMedida = normalizar(nome)
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\b\d+(?:\.\d+)?\s*(kg|g|gr|ml|l|lt|un|und|unid|unidades?|rolos?|folhas?)\b/g, ' ')
    .replace(/\b(leve|pague|gratis|embalagem|economica|promocional|pack|fardo|caixa|cx|com|c|x|lata|garrafa|pet|sache|sachet|pote|pacote|refil|vidro|unidade)\b/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${normalizar(marca)}|${semMedida}`;
}

/** Quem lê o tamanho pelo nome: mercado compara por quilo e litro; farmácia, por comprimido e por 100 ml. */
export const leitorDe = (tipo) => (tipo === 'farmacia'
  ? { tamanho: tamanhoFarmacia, precoUnitario: precoUnitarioFarmacia, familia: familiaFarmacia }
  : { tamanho: extrairGramatura, precoUnitario, familia: chaveFamilia });

const FOLGA = 2.2; // de meio quilo a um quilo ainda é a mesma compra

/**
 * O tamanho mais comum, na medida mais comum: o café é por quilo, embora a cápsula seja por unidade.
 * @param tamanhos [{ v, u } | null] o de cada candidato
 * @param fracao   onde ele fica, da menor para a maior: a metade ou, com o atacado no meio, o terço de baixo
 */
function tamanhoComum(tamanhos, fracao) {
  const [[u, certos] = []] = [...Map.groupBy(tamanhos.filter(Boolean), (t) => t.u)].sort((a, b) => b[1].length - a[1].length);
  return certos ? { v: certos.map((t) => t.v).sort((a, b) => a - b)[Math.floor(certos.length * fracao)], u } : null;
}

/** Sem tamanho pedido, vale o perto do mais comum: nem a miniatura nem a embalagem gigante. O que não se sabe passa. */
export function faixaComum(tamanhos) {
  const c = tamanhoComum(tamanhos, 1 / 2);
  return (t) => !c || t?.u !== c.u || (t.v >= c.v / FOLGA && t.v <= c.v * FOLGA);
}

/** (tamanho) => é uma miniatura perto do que se costuma levar? A gigante não atrapalha: já perde no preço. */
export function miniaturaEntre(tamanhos) {
  const c = tamanhoComum(tamanhos, 1 / 3);
  return (t) => c !== null && t?.u === c.u && t.v < c.v / FOLGA;
}
