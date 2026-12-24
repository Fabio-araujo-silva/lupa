// Drogaria São Paulo (VTEX). Cada loja é um "vendedor" com estoque próprio, e a busca aceita a loja pelo
// regionId, como no Savegnago. É também marketplace: só entra o que a própria drogaria vende (vendedor "1").
//
// O site tem 1.600 departamentos soltos, de travesseiro a material de dentista. Aqui ficam os que são de
// farmácia, já agrupados nos setores da Lupa.

import { NOME_SETOR, normalizar } from '../texto.js';
import { executarCatalogo, mapearProduto, paginarBusca, regiaoDoVendedor } from './vtex.js';
import { porQuantidade } from './promocao.js';

export const info = { slug: 'drogariasp', nome: 'Drogaria São Paulo', base: 'https://www.drogariasaopaulo.com.br' };

const BASE = info.base;
const VENDEDOR = '1'; // a própria Drogaria São Paulo

const DEPARTAMENTOS = {
  medicamentos: 'medicamentos remedios pastilha',
  vitaminas: 'vitamina polivitaminicos suplemento-alimentar complemento-alimentar colageno omega-3 melatonina whey-protein creatina barra-de-proteina',
  saude: `curativo repelente soro-fisiologico agua-oxigenada algodao antisseptico esparadrapo gaze alcool termometro teste-de-gravidez
    medidor-de-glicose tiras-para-glicose aparelho-de-pressao inalador seringa solucao-para-lente-de-contato`,
  pele: `dermocosmeticos hidratante protetor-solar creme-corporal serum esfoliante oleo-corporal hidratante-labial protetor-labial
    gel-de-limpeza gel-facial agua-micelar agua-termal demaquilante bronzeador pos-sol`,
  cabelos: 'shampoo condicionador tinta-de-cabelo creme-para-cabelo mascara-para-cabelo leave-in oleo-para-cabelo tonico-capilar gel-de-cabelo',
  pessoal: `sabonete desodorante escova-de-dente pasta-de-dente enxaguante-bucal fio-dental fixador-de-dentadura absorvente camisinha lubrificante
    barbeador lamina-de-barbear espuma-de-barbear creme-de-barbear pos-barba creme-depilatorio folha-depilatoria hastes-flexiveis talco`,
  bebe: 'fraldas lenco-umedecido formula-infantil creme-para-assadura leite mamadeira chupeta',
};
