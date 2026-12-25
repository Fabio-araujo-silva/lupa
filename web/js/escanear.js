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

/**
 * @param {object} o
 * @param {(r:{em:string, produto:object, trocou:boolean}) => void} o.aoAchar em: a loja escolhida (ou OUTRA); produto: o
 *        cartão a mostrar, o desta loja ou, se o site dela não o tem, o mais barato das outras; trocou: é o mesmo, noutra loja
 * @param {() => void} o.aoProcurar a pessoa desistiu do código e quer procurar pelo nome
 */
export function criarLeitor({ estado, aoAchar, aoProcurar }) {
  const dlg = $('#leitor'), corpo = $('#leitor-corpo');
  let camera = null, pedido = null, relogio = 0;

  /** Encerra o que o passo anterior deixou andando. Devolve o sinal do passo novo. */
  function trocarPasso(classe) {
    camera?.parar();
    camera = null;
    clearTimeout(relogio);
    pedido?.abort();
    pedido = new AbortController();
    dlg.dataset.passo = classe;
    return pedido.signal;
  }

  dlg.addEventListener('close', () => { if (!dlg.open) { trocarPasso(''); por(corpo); } });
  fecharFora(dlg);
  $('#leitor-fechar').addEventListener('click', () => dlg.close());

  const mostrar = () => { if (!dlg.open) dlg.showModal(); };
  const titulo = (texto) => h('h2', { class: 'l-titulo', id: 'leitor-titulo', tabindex: '-1' }, texto);
  const lojas = () => (estado()?.fontes ?? []).map((f) => ({ loja: f.mercado, tipo: f.tipo }));
  const conhecida = (loja) => (loja === OUTRA || lojas().some((l) => l.loja === loja) ? loja : null);

  // ---------- 1. a câmera ----------

  function verCamera() {
    trocarPasso('camera');
    const loja = conhecida(lojaLembrada());
    const video = h('video', { class: 'l-video', playsinline: true, autoplay: true });
    video.muted = true; // sem som, o iPhone deixa tocar sem um toque a mais
    const dica = h('p', { class: 'l-dica', role: 'status' }, 'Aponte para o código de barras');
    const luz = h('button', { type: 'button', class: 'l-luz', 'aria-pressed': 'false', 'aria-label': 'Lanterna', hidden: true }, icone('luz'));
    const quadro = h('div', { class: 'l-quadro' }, video, h('div', { class: 'l-mira', 'aria-hidden': 'true' }), dica, luz);
    const campo = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'go', placeholder: 'ou digite os números', 'aria-label': 'Números do código de barras' });
    const foto = h('input', { type: 'file', accept: 'image/*', class: 'so-leitor', 'aria-label': 'Ler de uma foto' });
    const dizer = (texto) => { dica.textContent = texto; };

    por(corpo,
      h('div', { class: 'l-cab' },
        h('h2', { class: loja ? 'so-leitor' : 'l-titulo', id: 'leitor-titulo' }, 'Ler código de barras'),
        loja ? h('button', { type: 'button', class: 'l-loja', onclick: () => perguntar(null, { depois: verCamera }) }, icone('pino'), h('span', null, ondeEsta(loja), ' ', h('u', null, 'trocar'))) : null),
      quadro,
      h('form', {
        class: 'l-digitar',
        onsubmit: (ev) => {
          ev.preventDefault();
          const codigo = codigoDe(campo.value);
          if (codigo) lido(codigo);
          else dizer(campo.value.trim() ? 'Confira os números: falta ou sobra algum.' : 'Digite os números que ficam embaixo das barras.');
        },
      }, campo, h('button', { class: 'botao', type: 'submit' }, 'Ver'), h('label', { class: 'botao claro', title: 'Ler de uma foto' }, icone('foto'), foto)));

    foto.addEventListener('change', async () => {
      if (!foto.files[0]) return;
      dizer('Procurando na foto…');
      const codigo = await lerFoto(foto.files[0]).catch(() => null);
      foto.value = '';
      if (dlg.dataset.passo !== 'camera') return;
      if (codigo) lido(codigo);
      else dizer('Não achei um código de barras nessa foto. Tente mais de perto.');
    });

    camera = ligarCamera(video, {
      aoLer: (codigo) => { navigator.vibrate?.(50); lido(codigo); },
      aoAbrir: ({ luz: acender }) => {
        quadro.classList.add('ligada');
        relogio = setTimeout(dizer, DEMORA, 'Um palmo de distância, com o código dentro do quadro. Se não ler, digite os números.');
        if (!acender) return;
        luz.hidden = false;
        luz.onclick = () => {
          const ligar = luz.getAttribute('aria-pressed') !== 'true';
          luz.setAttribute('aria-pressed', String(ligar));
          acender(ligar).catch(() => { luz.hidden = true; });
        };
      },
      aoFalhar: (motivo) => { quadro.classList.add('sem-camera'); dizer(SEM_CAMERA[motivo]); },
    });
    mostrar();
  }

  function lido(codigo) {
    const loja = conhecida(lojaLembrada());
    if (loja) procurar(codigo, loja);
    else perguntar(codigo);
  }

  // ---------- 2. em qual loja você está? ----------

  /**
   * @param {string|null} codigo o que foi lido; null: só a loja muda, e quem perguntou sabe o que fazer com ela
   * @param {{depois?:(loja:string) => void, trocou?:boolean}} [o] trocou: o produto já está na tela, e é a loja que muda
   */
  function perguntar(codigo, { depois = null, trocou = false } = {}) {
    const sinal = trocarPasso('loja');
    const quem = h('div', { class: 'l-produto', 'aria-live': 'polite' });
    // enquanto a pessoa responde, a Lupa já procura quem vende o produto
    const resposta = codigo && api.codigo({ ean: codigo }, sinal);
    resposta?.then((r) => {
      if (sinal.aborted) return;
      if (!r.produtos.length) { naoAchei(r); return; }
      const [p] = r.produtos;
      por(quem, p.img ? h('img', { src: p.img, alt: '', width: 48, height: 48, referrerpolicy: 'no-referrer' }) : icone('etiqueta'), h('b', null, p.nome));
    }, () => {}); // a falha é mostrada depois da escolha
    if (codigo) por(quem, icone('codigo'), h('span', null, codigo));

    const escolher = (loja) => () => {
      lembrar(loja);
      if (depois) depois(loja);
      else procurar(codigo, loja, { antes: resposta, trocou });
    };
    const tipos = Object.keys(GRUPOS).sort((a, b) => (b === tipoAtual()) - (a === tipoAtual()));
    por(corpo,
      codigo ? quem : null,
      titulo('Em qual mercado ou farmácia você está?'),
      tipos.map((tipo) => {
        const deste = lojas().filter((l) => l.tipo === tipo);
        return deste.length ? h('div', { class: 'l-grupo' }, h('h3', null, GRUPOS[tipo]), h('div', { class: 'l-lojas' }, deste.map(({ loja }) =>
          h('button', { type: 'button', onclick: escolher(loja) }, h('i', { class: 'ponto', 'data-mercado': loja }), nomeMercado(loja))))) : null;
      }),
      h('button', { type: 'button', class: 'l-outra', onclick: escolher(OUTRA) }, 'Em outro lugar'));
    mostrar();
    corpo.scrollTop = 0;
  }

  // ---------- 3. o produto ----------

  /** O cartão a mostrar quando a loja não o tem: do mesmo tipo de loja, com estoque, o mais barato. */
  function melhor(produtos, em) {
    const tipo = lojas().find((l) => l.loja === em)?.tipo ?? tipoAtual();
    const tipoDe = new Map(lojas().map((l) => [l.loja, l.tipo]));
    const fora = (c) => (tipoDe.get(c.mercado) !== tipo) * 2 + !c.disponivel;
    return [...produtos].sort((a, b) => fora(a) - fora(b) || a.preco - b.preco)[0];
  }

  async function procurar(codigo, em, { antes = null, trocou = false } = {}) {
    const loja = em === OUTRA ? null : em;
    // a pergunta feita enquanto a pessoa escolhia a loja continua valendo: ela não é cancelada aqui
    const deAntes = antes && pedido;
    if (deAntes) pedido = null;
    const sinal = trocarPasso('procurando');
    sinal.addEventListener('abort', () => deAntes?.abort());
    por(corpo, h('div', { class: 'l-procurando', role: 'status' }, icone('codigo'), titulo(loja ? `Procurando ${noMercado(loja)}…` : 'Procurando…'), h('p', null, codigo)));
    mostrar();
    try {
      const daqui = (r) => r.produtos.find((c) => c.mercado === loja);
      let r = await antes;
      if (!r || (loja && !r.interno && !daqui(r))) r = await api.codigo({ ean: codigo, em: loja }, sinal);
      if (sinal.aborted) return;
      const produto = daqui(r) ?? melhor(r.produtos, em);
      if (!produto) { naoAchei(r); return; }
      lembrar(em);
      dlg.close();
      aoAchar({ em, produto, trocou });
    } catch (e) {
      if (e.name === 'AbortError' || sinal.aborted) return;
      recado('Não deu para procurar', e.message, h('button', { type: 'button', class: 'botao', onclick: () => procurar(codigo, em, { trocou }) }, 'Tentar de novo'));
    }
  }

  function recado(nome, texto, ...botoes) {
    trocarPasso('recado');
    por(corpo, h('div', { class: 'l-recado' }, titulo(nome), h('p', null, texto), h('div', { class: 'l-botoes' }, botoes)));
    mostrar();
    $('#leitor-titulo').focus();
  }

  function naoAchei(r) {
    const nomes = h('button', { type: 'button', class: 'botao', onclick: () => { dlg.close(); aoProcurar(); } }, 'Procurar pelo nome');
    const outro = h('button', { type: 'button', class: 'botao claro', onclick: verCamera }, icone('codigo'), 'Ler outro');
    if (r.interno) recado('Esta etiqueta é da própria loja', 'É a que sai da balança: o número só vale aqui, e muda com o peso.', nomes, outro);
    else recado('Não achei este produto', `Nenhum site acompanhado tem o código ${r.codigo}.`, nomes, outro);
  }

  return {
    /** Abre a câmera. */
    abrir: verCamera,
    /** O código já é conhecido (foi digitado na busca). */
    comCodigo: lido,
    /** Pergunta a loja de novo, para o produto que está na ficha. */
    trocarLoja(p) {
      const codigo = codigoDe(p.ean);
      if (codigo) perguntar(codigo, { trocou: true });
      else perguntar(null, { depois: (em) => { dlg.close(); aoAchar({ em, produto: p, trocou: true }); } });
    },
    fechar: () => { if (dlg.open) dlg.close(); },
  };
}
