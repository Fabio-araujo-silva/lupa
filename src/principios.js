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

