// O pedido do carrinho lido sem IA (desligada, sem login ou no limite): cada linha ou vírgula vira um item.

import { comoNoCatalogo, separarTamanhoDito } from './busca.js';
import { MAXIMO } from './carrinho.js';
import { soOProduto } from './criterio.js';
import { rotuloGramatura } from './gramatura.js';
import { separarDose, separarTamanho } from './remedio.js';
import { normalizar } from './texto.js';

// a vírgula de "12,5mg" e de "1,5kg" não separa itens, nem o "e" de "vitamina e"
const SEPARA = /[\n;]+|(?<!\d),|,(?!\d)|(?<!\bvitamina)\s+e\s+/i;
const QUANTIDADE = /^(\d{1,2})(?![\d.,])\s*(?:x\s*)?(.+)$/i;
const VASILHA = /^(?:caixas?|cxs?|frascos?|vidros?|pacotes?|cartelas?|tubos?|potes?|latas?)\s+(?:de\s+)?/i;

const itemDe = (nome, quantidade, tamanho = null) => ({ titulo: nome, emoji: '🛒', quantidade, tamanho, marca: null, termos: [nome], evitar: [], parecidos: [] });

// ---------- no mercado ----------

const NUMEROS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, doze: 12, meio: 0.5, meia: 0.5 };
const NUMERO = '\\d+(?:[.,]\\d+)?|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|doze';
const contar = (s) => NUMEROS[normalizar(s)] ?? Number(s.replace(',', '.'));
// o número é do nome: café 3 Corações, bala 7 Belo, cachaça 51
const DO_NOME = /^(?:(?:3|tr[eê]s) cora|(?:7|sete) ?(?:belo|up)|\d em 1|51)/i;
// "1kg de arroz", "meio quilo de carne moída", "2 litros de leite"
const NA_MEDIDA = new RegExp(`^(${NUMERO}|meio)\\s*(kgs?|kilos?|quilos?|gramas?|grs?|g|litros?|lts?|l|ml)\\s+(?:de\\s+|d[ao]\\s+)?(?=\\p{L})(.+)$`, 'iu');
const NA_DUZIA = new RegExp(`^(?:(${NUMERO}|meia)\\s+)?d[uú]zias?\\s+(?:de\\s+)?(.+)$`, 'iu');
const EM_NUMERO = new RegExp(`^(${NUMERO})(?![\\d.,])\\s*(?:x\\s*)?(?=\\p{L})(.+)$`, 'iu');
// a vasilha não é o produto; já a caixa de som, o saco de lixo e a caixa de bombom são
const VASILHA_DE = /^(?:caix(?:inh)?as?|cxs?|pacot(?:inh)?es?|pcts?|lat(?:inh)?as?|garraf(?:inh)?as?|pot(?:inh)?es?|vidr(?:inh)?os?|sac(?:o|inho|ola)s?|saquinhos?|bandej(?:inh)?as?|cartelas?|pentes?|ma[cç]os?|cabe[cç]as?|cachos?|tubos?|frascos?|rolos?|unidades?|unids?|uns?)\.?\s+(?:de|d[ao]s?|com)\s+(?!(?:som|lixo|vidro|pl[aá]stico|papel[aã]o|ferramentas?|presente|areia|gordura|luz|descarga|correio|bombo[mn]s?|chocolates?|\d)\b)/i;
// a lista copiada das notas: "1. arroz", "leite x2", "café (2 pacotes)"
const DA_LISTA = /^\d{1,2}[.)]\s+(?=\p{L})/u;
const NO_FIM = /^(.*\p{L}.*?)[\s:(–-]+(?:x\s*(\d{1,2})|(\d{1,2})\s*(?:x|pacotes?|pcts?|caixas?|cxs?|latas?|garrafas?|potes?|sacos?|bandejas?|ma[cç]os?))\)?$/iu;
const medida = (n, un) => `${String(n).replace('.', ',')} ${/^(?:k|q)/i.test(un) ? 'kg' : /^g/i.test(un) ? 'g' : /^ml/i.test(un) ? 'ml' : 'L'}`;

/** "2 caixas de leite" são dois; "1kg de arroz" é um, de 1 kg; "30 ovos" é uma cartela de 30. */
function doMercado(partes) {
  return partes.map((p) => {
    let nome = p, quantidade = 1, tamanho = null;
    const noFim = NO_FIM.exec(nome);
    if (noFim) return { ...doMercado([noFim[1]])[0], quantidade: Number(noFim[2] ?? noFim[3]) || 1 };
    const porPeso = NA_MEDIDA.exec(nome), emDuzia = !porPeso && NA_DUZIA.exec(nome);
    if (porPeso) [nome, tamanho] = [porPeso[3], medida(contar(porPeso[1]), porPeso[2])];
    else if (emDuzia) {
      const n = contar(emDuzia[1] ?? '1');
      nome = emDuzia[2];
      if (!/^ovos?\b/i.test(nome)) quantidade = Math.round(n * 12);
      else [quantidade, tamanho] = n < 1 ? [1, '6 un'] : [Math.round(n), '12 un'];
    } else {
      const m = !DO_NOME.test(nome) && EM_NUMERO.exec(nome);
      if (m) [quantidade, nome] = [Math.max(1, Math.round(contar(m[1]))), m[2]];
      nome = nome.replace(VASILHA_DE, '').replace(/^(?:cartela|bandeja|pente)s?\s+(?:de|com)\s+(?=\d)/i, '');
      const ovos = /^(\d+)?\s*(ovos?\b.*)$/i.exec(nome);
      if (ovos && (ovos[1] || quantidade > 3)) [nome, tamanho, quantidade] = [ovos[2], `${ovos[1] ?? quantidade} un`, ovos[1] ? quantidade : 1];
    }
    const dito = tamanho ? null : separarTamanhoDito(nome), comUnidade = dito !== null && /[a-z]/.test(dito.tamanho); // o 1 de "arroz tipo 1" não é
    const titulo = nome.slice(0, 60).trim();
    return { ...itemDe(titulo, Math.min(99, quantidade), comUnidade ? dito.tamanho : tamanho), termos: [comoNoCatalogo(comUnidade ? dito.resto : titulo)] };
  });
}

/**
 * Na farmácia, "30 comprimidos" é a caixa que se quer, não trinta itens. E um pedaço que só tem dose ou tamanho fala do
 * item anterior: sozinho, "50mg" acharia qualquer remédio de 50 mg.
 */
function daFarmacia(partes) {
  const itens = [];
  for (const p of partes) {
    const m = p.match(QUANTIDADE);
    const conta = m && !/^\d+\s*(?:comp|c[aá]ps|dr[aá]g|un\b|unid|ml\b|g\b|mg\b|mcg\b|ui\b)/i.test(p);
    const x = separarTamanho((conta ? m[2] : p).replace(VASILHA, ''));
    const nome = x.nome.replace(/^de\s+|\s+(?:com|de)\s*$/gi, '').slice(0, 60).trim();
    const tamanho = x.total ? rotuloGramatura(x.total, x.un) : null;
    if (/\p{L}/u.test(separarDose(nome).nome)) { itens.push(itemDe(nome, conta ? Number(m[1]) : 1, tamanho)); continue; }
    const ultimo = itens.at(-1);
    if (!ultimo) continue;
    if (nome) { // "losartana, 50mg" completa o item; "losartana 50mg e 100mg" pede o mesmo remédio em outra dose
      const antes = separarDose(ultimo.titulo);
      if (antes.doses.length) { itens.push(itemDe(`${antes.nome} ${nome}`, conta ? Number(m[1]) : 1, tamanho)); continue; }
      ultimo.titulo += ` ${nome}`;
      ultimo.termos = [ultimo.titulo];
    }
    if (tamanho) ultimo.tamanho = tamanho; // "losartana 50mg, 30 comprimidos"
  }
  return itens;
}

export function pedidoSimples(texto, tipo = 'mercado') {
  const partes = String(texto || '').split(SEPARA).map((s) => soOProduto(s.trim().replace(DA_LISTA, ''), tipo)).filter((s) => normalizar(s).length >= 2);
  const itens = (tipo === 'farmacia' ? daFarmacia : doMercado)(partes.slice(0, MAXIMO)).map((it, k) => ({ id: `i${k}`, ...it }));
  return { resumo: itens.length ? `${itens.length} ${itens.length === 1 ? 'item' : 'itens'} da sua lista.` : '', itens, perguntas: [], modo: 'simples', cortado: partes.length > MAXIMO };
}

/** A lista comprida em duas: o começo, que a IA lê, e o resto. A que cabe nela vai inteira. */
export function repartir(texto, itens = 25, letras = 1500) {
  const partes = String(texto || '').split(SEPARA).map((s) => s.trim()).filter((s) => normalizar(s).length >= 2);
  let n = 0, soma = 0;
  while (n < Math.min(partes.length, itens) && (soma += partes[n].length + 2) <= letras) n++;
  return n && n < partes.length ? [partes.slice(0, n).join(', '), partes.slice(n).join(', ')] : [texto, ''];
}
