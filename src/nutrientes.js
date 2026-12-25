// Quanto custa o quilo da PROTEÍNA (ou da fibra, do carboidrato…) de um produto, que não é o preço do quilo dele:
// é o preço da embalagem dividido pelos gramas de proteína que ela tem, sem contar osso, casca e óleo da lata.
// O que é cada produto e o teor de cada comida vêm de src/alimentos.js; aqui se descobre quanta comida há na embalagem.

import { alimentoDe } from './alimentos.js';
import { extrairGramatura } from './gramatura.js';
import { setorDe } from './texto.js';

const TEOR = 'O teor de cada alimento é o da tabela TACO (Unicamp), da USDA ou do rótulo, só da parte que se come: sem osso, casca e líquido da lata. É uma estimativa: de uma marca para outra muda um pouco.';
export const NUTRIENTES = {
  proteina: { nome: 'proteína', artigo: 'a', comparar: 'Quanto custa 1 kg da proteína que vem em cada alimento, e não 1 kg da comida.', nota: TEOR },
  fibra: { nome: 'fibra', artigo: 'a', comparar: 'Quanto custa 1 kg da fibra que vem em cada alimento, e não 1 kg da comida.', nota: TEOR },
  carboidrato: { nome: 'carboidrato', artigo: 'o', comparar: 'Quanto custa 1 kg do carboidrato que vem em cada alimento, e não 1 kg da comida.', nota: TEOR },
  kcal: { nome: 'caloria', artigo: 'a', comparar: 'Quanto custam 1.000 calorias de cada alimento.', nota: TEOR },
};

// Mais barato que isto por quilo de proteína não existe (o feijão, o mais barato de todos, passa de R$ 25):
// é peso lido errado, e um erro desses iria direto para o topo da lista.
const PISO = 12;

const numero = (s) => Number(String(s).replace(',', '.'));

/** Quanto há na embalagem, em gramas ou ml. `un: 'un'` = só se sabe quantas unidades; null = nada. */
function tamanho(l) {
  // "Caixa com 10 sachês de 28,5 g": as lojas comparam por sachê, aqui interessa o pó
  const saches = /(\d{1,3}) saches? (?:de |com )?(\d+(?:[.,]\d+)?) ?g\b/.exec(l.n);
  if (saches) return { total: numero(saches[1]) * numero(saches[2]), un: 'g' };
  const [, vezes = 1, un = null] = /^(100 )?(kg|l|g|ml)$/i.exec(l.un ?? '') ?? [];
  if (l.unit > 0 && un) {
    const base = /^(?:kg|l)$/i.test(un) ? 1000 : Number(vezes);
    return { total: (l.preco / l.unit) * base, un: /^k?g$/i.test(un) ? 'g' : 'ml' };
  }
  const g = extrairGramatura(l.n);
  if (g.confianca === 'baixa') return { total: null, un: null };
  return { total: g.total, un: g.un };
}

// "56g 36 unidades": até este peso, o que o nome diz é o de cada uma, e não o do pacote
const CADA = { hamburguer: 130, 'leite-fermentado': 100, 'petit-suisse': 45, pacoca: 30, 'barra-proteina': 70, whey: 45, acucar: 10 };

function acertarPacote(n, a, t) {
  const g = extrairGramatura(n);
  // "Activia 450g pack com 6": 450 g é o pacote inteiro
  if (a.classe === 'leite' && t.un === 'g' && g.qtd > 1 && g.valor >= 250) return g.valor;
  const varias = /\b(\d{1,3}) ?(?:unidades?|un|und|barras)\b/.exec(n)
    ?? (a.grupo === 'leite-fermentado' ? /\b(?:c|com) 0?(\d{1,2})\b/.exec(n) : null) ?? (a.grupo === 'acucar' ? /\b(\d{2,3}) ?x ?\d/.exec(n) : null);
  if (varias && Number(varias[1]) > 1 && CADA[a.grupo] >= t.total) return t.total * Number(varias[1]);
  return t.total;
}

// ---------- quem não se resolve com "peso × teor" ----------

const PESO_DO_OVO = [[/codorna/, 10], [/jumbo/, 68], [/extra/, 58], [/medio/, 38], [/./, 48]]; // com a casca, em gramas
/** Ovo se vende por unidade, e o tamanho está no tipo. */
function ovos(n) {
  const quantos = /(\d{1,3}) ?(?:unidades|un|und|ovos)\b/.exec(n) ?? /\b(?:com|c) (\d{1,3})\b(?! ?duzia)/.exec(n);
  const duzias = /(\d{1,2}) ?duzias?\b/.exec(n);
  const total = quantos ? Number(quantos[1]) : duzias ? Number(duzias[1]) * 12 : 0;
  if (total < 4) return null;
  return { comida: total * PESO_DO_OVO.find(([re]) => re.test(n))[1] * 0.88 };
}

/** A lata vem com óleo, água ou molho, e cada marca escreve no nome ora o peso cheio, ora o peso sem o líquido. */
function lata(n, a, t) {
  const pesos = [...n.matchAll(/(\d{2,4}) ?g\b/g)].map((m) => Number(m[1]));
  if (pesos.length > 1) return { comida: Math.min(...pesos) };
  let com;
  if (a.grupo === 'atum-lata') {
    if (a.id === 'file-atum-lata') com = t.total >= 110 ? 0.672 : 1;
    else if (t.total < 138) com = 1;
    else if (/tomate/.test(n)) com = t.total === 140 && /gomes/.test(n) ? 1 : 0.75;
    else if (/pedaco/.test(n) && t.total < 200) com = /gomes/.test(n) ? 0.706 : /coqueiro/.test(n) ? 0.647 : 0.588;
    else com = 0.7;
  } else if (a.id === 'sardinha-ralada') com = t.total < 105 ? 1 : /tomate/.test(n) ? 0.82 : 0.73;
  else if (a.id === 'sardinha-file-lata') com = t.total >= 110 ? 0.68 : 1;
  else com = [125, 250].includes(Math.round(t.total)) ? 0.6 : 1;
  return { comida: t.total * com };
}

/** Milho, ervilha e grão em conserva: a lata pequena anuncia o peso sem a água; a grande, quase sempre com ela. */
const conserva = (n, a, t) => ({
  comida: t.total * (/drenado|vapza|congelad/.test(n) || (t.total <= 270 && a.classe !== 'ovo') ? 1 : 0.6),
});

/**
 * Barra e bebida costumam dizer os gramas de proteína no nome ("15g de proteínas 250ml"): vale o que está escrito.
 * Em garrafa grande não: "10g de proteína 1L" é por copo.
 */
function declarada(n, a, t) {
  if (!(t.total <= 350)) return null;
  const bebida = t.un === 'ml' || a.classe === 'leite';
  const dito = /(\d{1,2}(?:[.,]\d+)?) ?g(?:r|ramas?)? (?:de )?(?:[a-z]+ ){0,2}?(?:prot(?:ei?n?i?|einas?)?|whey(?:fit)?)\b/.exec(n)
    ?? /\bwhey (\d{1,2}) ?g\b/.exec(n) ?? (t.un === 'ml' ? /\b(\d{1,2}) ?g\b/.exec(n) : null);
  const g = dito && numero(dito[1]);
  const teor = (g / t.total) * 100;
  return g && teor >= 3 && teor <= (bebida ? 12 : 40) ? { teor } : null;
}

const ESPECIAL = { ovo: ovos, lata, conserva, declara: declarada };

/** Que comida é este produto: a regra de src/alimentos.js, ou null. A resposta fica guardada na linha do índice. */
export function alimentoDaLinha(l, tipo = 'mercado', t = null) {
  if (l.a === undefined) {
    const { un } = t ?? tamanho(l); // só na primeira vez: a busca pergunta isto de cada produto do catálogo
    // na farmácia não há açougue: tudo o que se come ali é de pacote
    const s = tipo === 'farmacia' ? 'mercearia' : (l.s ??= setorDe(l.c, tipo));
    const a = alimentoDe({ n: l.n, s, un: un === 'un' ? null : un });
    l.a = a && !(a.un && un === 'un') ? a : null;
  }
  return l.a;
}

/**
 * O que um produto tem para comer.
 * @param l linha do índice da busca (n, c, preco, unit, un)
 * @returns {{ a: object, comida: number, un: 'g'|'ml', teor: (nutriente) => number|null }|null} `comida` = gramas (ou ml)
 *   da parte que se come; null = não é comida conhecida, ou não dá para saber quanto vem
 */
export function comidaDe(l, tipo = 'mercado') {
  const t = tamanho(l);
  const a = alimentoDaLinha(l, tipo, t);
  if (!a) return null;
  if (a.especial === 'ovo') {
    const o = ovos(l.n);
    return o && { a, un: 'g', ...o };
  }
  if (!t.total || t.un === 'un') return null;
  t.total = acertarPacote(l.n, a, t);
  const e = a.especial ? ESPECIAL[a.especial](l.n, a, t) : null;
  return { a, un: t.un, comida: e?.comida ?? t.total * a.com, declarado: e?.teor ?? null };
}

/**
 * O preço do nutriente num produto.
 * @returns {{ a, valor: number, gramas: number, teor: number }|null} `valor` = R$ por quilo de proteína (ou por 1.000 kcal);
 *   `gramas` = quanto vem na embalagem; `teor` = em 100 g (ou ml) da parte que se come
 */
export function precoDoNutriente(l, nutriente = 'proteina', tipo = 'mercado') {
  const c = comidaDe(l, tipo);
  if (!c || !(l.preco > 0)) return null;
  const teor = nutriente === 'proteina' && c.declarado ? c.declarado : c.a[nutriente];
  if (!(teor > 0)) return null;
  const gramas = (c.comida * (c.a.densidade ?? 1) * teor) / 100;
  const valor = (l.preco / gramas) * 1000;
  if (nutriente === 'proteina' && valor < PISO) return null;
  return { a: c.a, valor, gramas, teor, un: c.un };
}

/**
 * Fonte de verdade do nutriente, e não algo que só o tem de passagem. A régua é a europeia (Regulamento CE 1924/2006):
 * "alto teor de proteína" é um quinto das calorias vir dela, o que deixa farinha, arroz e amendoim de fora; "fonte de
 * fibra" são 3 g em 100 g. Pele e orelha têm proteína, mas é colágeno, que é incompleta: também não contam.
 */
export function ehFonte(a, nutriente = 'proteina') {
  const parte = (n, kcal) => a.kcal > 0 && (a[n] * kcal) / a.kcal;
  if (nutriente === 'proteina') return !a.fraca && (a.rica || parte('proteina', 4) >= 0.2);
  if (nutriente === 'fibra') return a.fibra >= 3;
  if (nutriente === 'carboidrato') return parte('carboidrato', 4) >= 0.5;
  return true;
}
