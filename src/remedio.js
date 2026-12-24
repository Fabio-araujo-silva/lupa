// Lê o NOME dos produtos de farmácia: separa a dose (500 mg, 50 mg/ml) do que vem na embalagem (10
// comprimidos, 20 ml, 30 g). No mercado "1 g" é um tamanho; na farmácia é a dose, e o que se compara é
// o preço de cada comprimido.
//
// Na dúvida (kit, "90g 3 unidades"), não diz tamanho nenhum: melhor sem preço por unidade do que com um errado.

import { normalizar } from './texto.js';

/** Minúsculas, sem acento, mas com a barra e o "+", que na farmácia querem dizer alguma coisa ("50mg/ml"). */
const limpar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[µμ]g/g, 'mcg').replace(/\bu\s?\.\s?i\b\.?/g, 'ui').replace(/\s*\/\s*/g, '/').replace(/[®™()[\],;:!?]+(?=\s|$)/g, ' ')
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
const VESTE = /\b(?:fraldas?|roupas? intimas?|roupa descartavel|absorventes?|calca|pants)\b/;

const baixa = { valor: 1, un: 'un', qtd: 1, total: 1, confianca: 'baixa' };
const alta = (total, un, resto) => ({ valor: total, un, qtd: 1, total: Math.round(total * 1000) / 1000, confianca: 'alta', resto });

