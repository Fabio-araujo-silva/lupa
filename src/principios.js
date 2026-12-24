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
const FORMA = 'comprimidos?|capsulas?|drageas?|gotas?|xarope|solucao|suspensao|spray|aeross?ol|creme|pomada|gel|locao|pastilhas?|saches?|envelopes?|granulado|po|colirio|ampolas?|injetavel|'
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
  const ws = juntar(palavras(nome).join(' ').replace(/(?<=[a-z]{3}) sabor .*$/, '')).split(' ');
  const numero = ws.findIndex((w) => /^\d/.test(w));
  const inteiro = (numero > 0 ? ws.slice(0, numero) : ws.filter((w) => !/^\d/.test(w))).join(' ');
  const curto = inteiro.replace(COMECO, '').replace(FIM, '');
  return essencia(curto || inteiro).join(' ');
}

