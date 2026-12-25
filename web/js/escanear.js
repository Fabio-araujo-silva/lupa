// Lupa: ler o código de barras de um produto, na loja. Primeiro a câmera (ou o número digitado, ou uma foto),
// depois a pergunta "em qual loja você está?". O que se mostra em seguida é a ficha, em ordem de loja (js/ficha.js).

import { $, h, por, icone, fecharFora, guarda, noMercado, nomeMercado } from './util.js';
import { api } from './api.js';
import { tipoAtual } from './modo.js';
import { ligarCamera, lerFoto } from './camera.js';
import { digitoCerto } from './leitor.js';

export const OUTRA = 'outra'; // a pessoa está numa loja que a Lupa não acompanha
const CHAVE = 'lupa.loja';
const AINDA_LA = 30 * 60_000; // tanto tempo sem ler nada e a pessoa já pode ter mudado de loja: pergunta de novo
const DEMORA = 9_000; // sem conseguir ler, a dica muda
const GRUPOS = { mercado: 'Mercados', farmacia: 'Farmácias' };
const SEM_CAMERA = {
  negada: 'A câmera está bloqueada para este site. Libere nos ajustes do navegador, digite os números ou mande uma foto.',
  ocupada: 'Outro aplicativo está usando a câmera. Feche-o, digite os números ou mande uma foto.',
  sem: 'Não encontrei uma câmera aqui. Digite os números ou mande uma foto do código.',
};

/** Só os números do que foi digitado ou lido, se formam um código de barras. */
export function codigoDe(texto) {
  const n = String(texto ?? '').replace(/[\s.-]/g, '');
  return /^\d{8}$|^\d{12,14}$/.test(n) && digitoCerto(n) ? n : null;
}

/** A loja da última leitura, se foi há pouco. */
export function lojaLembrada() {
  const [loja, quando] = (guarda.ler(CHAVE) ?? '').split('|');
  return loja && Date.now() - Number(quando) < AINDA_LA ? loja : null;
}
const lembrar = (loja) => guarda.gravar(CHAVE, `${loja}|${Date.now()}`);

export const ondeEsta = (loja) => (loja === OUTRA ? 'Fora das lojas acompanhadas' : `Você está ${noMercado(loja)}`);

