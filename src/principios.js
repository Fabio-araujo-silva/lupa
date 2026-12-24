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
