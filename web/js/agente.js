// Lupa: o agente do carrinho. A pessoa fala ou escreve uma lista, uma receita ou uma vontade; a IA transforma
// em itens e faz perguntas de sim ou não; a pessoa diz onde quer comprar; o servidor monta o carrinho mais barato.
// Depois dá para trocar cada item por um similar, mudar quantidades, mandar a imagem no WhatsApp e, numa
// próxima vez, repetir a compra vendo o que mudou de preço.
// Ou só pesquisar ("proteína por kg mais barata"): os itens vêm soltos, e a pessoa escolhe o que vai para o carrinho.
// Mercado e farmácia têm cada um o seu carrinho: trocar de modo na tela não mistura nem perde o outro.

import { $, h, por, icone, brl, num, nomeMercado, noMercado, aviso, entendido, fecharFora, SEGURA } from './util.js';
import { api } from './api.js';
import { precoNutri, detalheNutri, contaNutri, unidade } from './cartao.js';
import { ouvir, vozDisponivel } from './voz.js';
import { cenaLendo, cenaCaixa, contar, explodir, svgCarrinho } from './agente-cena.js';
import { compras, guardarCompra, esquecerCompra } from './historico.js';
import { compartilharNoWhatsApp, textoDoCarrinho } from './compartilhar.js';
import { diz, tipoAtual } from './modo.js';

const MINIMO_CAIXA = 4200;     // a cena do caixa dura pelo menos isso (é rápida no servidor, mas é a parte bonita)
const MINIMO_REPETIR = 2600;
const PRIMEIROS = 12;          // quantos itens de cada grupo a pesquisa mostra de saída, e quantos a mais por vez
const MAIS = 24;
const MAXIMO = 100;            // itens num carrinho: o servidor não monta mais que isso
const CHEIO = `O carrinho vai até ${MAXIMO} itens diferentes.`;
// o que o carrinho da farmácia supôs e a pessoa precisa conferir
const CONFIRA = {
  remedio: 'O pedido serve a mais de um remédio: confira se é este.',
  associado: 'Vem junto com outra substância: confira se serve.',
  dose: 'Você não disse a dose: confira se é esta.',
  sal: 'Existe mais de um tipo com essa dose (sódico, potássico…): confira se é este.',
  forma: 'Existe em mais de uma forma: confira se é esta.',
  liberacao: 'Existe a comum e a de liberação prolongada (XR): confira se é esta.',
};
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dataCurta = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });

function ilustracao(tipo) {
  const svg = (conteudo) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.setAttribute('viewBox', '0 0 48 48');
    el.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of conteudo) {
      const c = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) c.setAttribute(k, v);
      el.append(c);
    }
    return el;
  };
  const predio = (x, w, cor) => [
    ['rect', { x, y: 16, width: w, height: 24, rx: 3, fill: cor }],
    ['rect', { x: x - 1, y: 12, width: w + 2, height: 6, rx: 2, fill: '#0e1526', opacity: 0.18 }],
    ['rect', { x: x + w / 2 - 3, y: 30, width: 6, height: 10, rx: 1, fill: '#fff', opacity: 0.9 }],
  ];
  if (tipo === 'um') return svg([...predio(10, 28, '#1f5fd0'), ['path', { d: 'M24 4l2.5 5 5.5.8-4 3.9.9 5.5L24 16.6 19.1 19.2l.9-5.5-4-3.9 5.5-.8z', fill: '#fbb315' }]]);
  if (tipo === 'mercado') return svg([...predio(10, 28, '#0b8f6a'), ['path', { d: 'M24 2c-4 0-7 3-7 7 0 5 7 11 7 11s7-6 7-11c0-4-3-7-7-7z', fill: '#dc3c3d' }], ['circle', { cx: 24, cy: 9, r: 2.6, fill: '#fff' }]]);
  const [a, b, c] = diz('predios');
  return svg([...predio(3, 13, a), ...predio(17.5, 13, b), ...predio(32, 13, c), ['path', { d: 'M8 8h32', stroke: '#0aac23', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-dasharray': '1 6' }]]);
}

/**
 * @param {object} o
 * @param {() => object} o.estado  o /api/estado da tela (mercados, conta)
 * @param {(fonte:number, item:number, previa?:object) => void} o.abrirProduto
 * @param {() => void} o.entrar     login com o Google
 * @param {() => void} [o.aoMudar]  o carrinho ganhou ou perdeu itens
 */
export function criarAgente({ estado, abrirProduto, entrar, aoMudar }) {
  const dialogo = $('#agente');
  const palco = $('#ag-palco');
  const voltar = $('#ag-voltar');
  const botao = $('#ag-botao');

  let cena = null;           // cena animada em curso (para parar quando sai da etapa)
  let escuta = null;         // microfone ligado
  let pilha = [];            // etapas anteriores (botão voltar)
  let repintar = null;       // o que a etapa na tela refaz quando o carrinho muda por fora dela
  let serie = 0;             // descarta respostas de pedidos abandonados
  let solta = 0;             // relógio de segurarCliques()
  let fecharTroca = null;    // fecha a folha "Trocar", quando ela está aberta

  const sacola = (tipo) => ({
    tipo, texto: '', pedido: null, itens: [], modo: 'qualquer', mercado: null,
    destino: null,           // onde a pessoa acabou de escolher comprar; só vira `modo` e `mercado` quando o carrinho chega
    montados: new Set(),     // os itens do pedido que já foram para o carrinho: o que não está mais lá, ela tirou
    resp: null,              // resposta do /montar
    linhas: [],              // [{ id, titulo, emoji, qtd, escolha: id|null, alternativas: [{id,tipo}], confira, remedio, it: o item do pedido }]
    produtos: new Map(),     // id -> cartão enxuto
    feito: null,             // o pedido que montou o carrinho na tela: { modo, resumo, texto }. O de cima já pode ser outro
    compraId: null, origem: null, anteriores: null,
    fazer: 'montar',         // 'montar' o carrinho de um pedido ou 'pesquisar' itens soltos
    procura: '', achados: null, abertos: [], rolagem: 0, // a última pesquisa: texto, resposta, quantos de cada grupo à vista
  });
  const sacolas = { mercado: sacola('mercado'), farmacia: sacola('farmacia') };
  let s = sacolas.mercado;   // a do modo em que a pessoa está

  const mercadosDaPraca = () => (estado()?.fontes || []).filter((f) => f.tipo === s.tipo).map((f) => f.mercado).filter((m, i, a) => a.indexOf(m) === i);
  const logado = () => !estado()?.conta?.publico || Boolean(estado()?.conta?.usuario);

  // ---------- troca de etapas (a antiga sai para a esquerda, a nova entra pela direita) ----------

  const etapaNaTela = () => palco.querySelector('.ag-etapa:not(.saindo)');

  /** A etapa nova entra debaixo do ponteiro: o segundo clique de um clique duplo não pode cair num botão dela. */
  function segurarCliques() {
    palco.style.pointerEvents = 'none';
    clearTimeout(solta);
    solta = setTimeout(() => { palco.style.pointerEvents = ''; }, SEGURA);
  }

  function mostrar(conteudo, { centro = false, empilhar = true, nome = '', rolagem = 0 } = {}) {
    pararCena();
    pararEscuta();
    repintar = null;
    const velha = etapaNaTela();
    const nova = h('section', { class: `ag-etapa${centro ? ' centro' : ''}`, 'data-etapa': nome }, conteudo);
    if (velha && !empilhar && nome && velha.dataset.etapa === nome) { // a mesma etapa, refeita: fica no lugar
      const onde = velha.scrollTop;
      nova.classList.add('quieta');
      velha.replaceWith(nova);
      nova.scrollTop = onde;
      voltar.hidden = !pilha.length;
      return nova;
    }
    if (velha?.dataset.etapa === 'achados') s.rolagem = velha.scrollTop;
    if (velha) {
      if (empilhar && velha.dataset.etapa && !/lendo|caixa|chat/.test(velha.dataset.etapa)) pilha.push(velha.dataset.etapa);
      velha.classList.add('saindo');
      velha.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-28px)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' })
        .onfinish = () => velha.remove();
    }
    palco.append(nova);
    segurarCliques();
    // quem usa leitor de tela ouve o que chegou: o foco vai para o título (a etapa que tem campo o leva para ele depois)
    const titulo = nova.querySelector('.ag-h, .ag-total-caixa');
    if (titulo) { titulo.tabIndex = -1; titulo.focus({ preventScroll: true }); }
    nova.scrollTop = rolagem;
    nova.animate([{ opacity: 0, transform: 'translateX(32px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.3,1.36,0.5,1)', delay: velha ? 90 : 0, fill: 'backwards' });
    voltar.hidden = !pilha.length || /lendo|caixa/.test(nome);
    return nova;
  }
  function pararCena() { cena?.parar(); cena = null; }
  function pararEscuta() { if (escuta) { escuta.parar(); escuta = null; } }

  const ETAPAS = { pedido: etapaPedido, onde: etapaOnde, perguntas: etapaPerguntas, achados: etapaAchados, carrinho: etapaCarrinho };
  function recuar() {
    serie++; // o que ainda estiver chegando era da etapa que a pessoa deixou
    const refazer = ETAPAS[pilha.pop()] ?? etapaPedido;
    refazer({ empilhar: false, animar: false });
  }
  voltar.addEventListener('click', recuar);

  // ---------- abrir e fechar ----------

  function abrir() {
    if (dialogo.open) { // a ficha, aberta por cima, pediu o carrinho
      if (s.linhas.length && etapaNaTela()?.dataset.etapa !== 'carrinho') etapaCarrinho();
      return;
    }
    serie++; // o que ainda estiver chegando é do outro carrinho
    s = sacolas[tipoAtual()];
    pilha = [];
    dialogo.showModal();
    segurarCliques();
    if (s.linhas.length && s.resp) etapaCarrinho({ empilhar: false, animar: false });
    else etapaPedido({ empilhar: false });
  }
  botao.addEventListener('click', abrir);
  $('#ag-fechar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('close', () => { pararCena(); pararEscuta(); fecharTroca?.(); serie++; pintarBotao(); aoMudar?.(); });
  dialogo.addEventListener('cancel', (ev) => { if (fecharTroca) { ev.preventDefault(); fecharTroca(); } }); // Esc fecha primeiro a folha de cima
  fecharFora(dialogo);
  const rotulo = h('span', { class: 'rot' });
  const contagem = h('span', { class: 'ag-ia' });
  por(botao, svgCarrinho({ cheio: true, classe: 'ag-carrinho' }), rotulo, contagem);

  /** O botão flutuante: convida a montar o carrinho ou, quando já há um, mostra quantos itens tem. */
  function pintarBotao() {
    const n = sacolas[tipoAtual()].linhas.length;
    rotulo.textContent = n ? 'Ver carrinho' : 'Montar carrinho';
    contagem.textContent = n || 'IA';
    botao.setAttribute('aria-label', n ? `Ver carrinho: ${n} ${n === 1 ? 'item' : 'itens'}` : 'Montar carrinho com IA');
  }
  pintarBotao();

  // ---------- 1. o pedido ----------

  function etapaPedido({ empilhar = true } = {}) {
    const pesquisando = () => s.fazer === 'pesquisar';
    let escreveu = false;
    const lembrar = () => { escreveu = true; s[pesquisando() ? 'procura' : 'texto'] = campo.value; };
    const campo = h('textarea', { id: 'ag-texto' });
    campo.value = pesquisando() ? s.procura : s.texto;
    const aoVivo = h('div', { class: 'ag-ao-vivo', 'aria-live': 'polite' });
    const motor = h('span', { class: 'ag-mic-motor' });
    const mic = h('button', { class: 'ag-mic', type: 'button', 'aria-label': 'Falar o pedido', title: 'Falar o pedido' }, icone('mic'));
    const continuar = h('button', { class: 'ag-primario', type: 'button', disabled: !campo.value.trim() });
    campo.addEventListener('input', () => { lembrar(); continuar.disabled = !campo.value.trim(); });
    campo.addEventListener('keydown', (ev) => {
      // a pesquisa é uma frase só: o Enter já procura. No pedido ele quebra a linha da lista
      if (ev.key === 'Enter' && !ev.isComposing && (ev.ctrlKey || ev.metaKey || (pesquisando() && !ev.shiftKey))) { ev.preventDefault(); continuar.click(); }
    });

    // microfone: o texto confirmado entra no campo; o trecho que ainda está mudando aparece embaixo, mais claro
    let base = '';
    mic.hidden = !vozDisponivel();
    mic.addEventListener('click', async () => {
      if (escuta) { mic.classList.remove('ouvindo'); const e = escuta; escuta = null; await e.parar(); return; }
      base = campo.value.trim();
      mic.classList.add('conectando');
      try {
        escuta = await ouvir({
          aoTexto: (confirmado, parcial) => {
            campo.value = [base, confirmado].filter(Boolean).join(base && confirmado ? ', ' : '');
            lembrar();
            continuar.disabled = !campo.value.trim();
            aoVivo.textContent = parcial;
          },
          aoNivel: (n) => mic.style.setProperty('--nivel', n.toFixed(2)),
          aoComecar: (m) => {
            mic.classList.remove('conectando'); mic.classList.add('ouvindo');
            mic.setAttribute('aria-label', 'Parar de ouvir');
            motor.textContent = m === 'elevenlabs' ? 'ElevenLabs' : 'ditado';
          },
          aoParar: (erro) => {
            mic.classList.remove('ouvindo', 'conectando'); mic.setAttribute('aria-label', 'Falar o pedido');
            aoVivo.textContent = ''; motor.textContent = ''; escuta = null;
            if (erro) aviso(erro);
          },
        });
      } catch (e) {
        mic.classList.remove('conectando', 'ouvindo');
        aviso(e.message);
      }
    });
    continuar.addEventListener('click', () => (pesquisando() ? pesquisar : entender)(campo.value.trim()));

    const exemplos = h('div', { class: 'ag-exemplos' });
    const exemplo = (x) => h('button', {
      class: 'ag-exemplo', type: 'button',
      onclick: () => { campo.value = x; lembrar(); continuar.disabled = false; if (pesquisando()) pesquisar(x); else campo.focus(); },
    }, x);

    const aDedo = escolhidosADedo().length;
    const antigas = aDedo ? [] : compras(s.tipo).slice(0, 6); // repetir uma compra trocaria o que já foi escolhido
    const repetir = antigas.length ? h('div', { class: 'ag-repetir' },
      h('h3', null, icone('atualiza'), 'Compras passadas'),
      h('div', { class: 'ag-compras' }, ...antigas.map((c) => {
        const caixa = h('div', { class: 'ag-compra-caixa' },
          h('button', { class: 'ag-compra', type: 'button', onclick: () => repetirCompra(c) },
            h('span', { class: 'emojis' }, c.linhas.map((l) => l.emoji || '🛒').slice(0, 8).join('')),
            h('span', { class: 't' }, c.titulo || c.pedido),
            h('span', { class: 'd' }, `${dataCurta(c.quando)} · ${c.linhas.length} itens · `, h('span', { class: 'v' }, brl(c.total))),
            h('span', { class: 'rep' }, 'Repetir com os preços de hoje', icone('seta'))),
          h('button', {
            class: 'ag-apagar', type: 'button', 'aria-label': `Apagar a compra ${c.titulo || ''} de ${dataCurta(c.quando)}`, title: 'Apagar',
            onclick: () => {
              esquecerCompra(c.id);
              const lista = caixa.parentElement;
              caixa.remove();
              if (!lista.children.length) lista.parentElement.remove();
              aviso('Compra apagada.');
            },
          }, icone('fechar')));
        return caixa;
      }))) : null;

    const semLogin = !logado() ? h('p', { class: 'ag-nota' }, 'Sem entrar, cada linha vira um item. ',
      h('button', { class: 'lnk', type: 'button', onclick: entrar }, 'Entre com o Google'), ` ${diz('comLogin')}`) : null;

    const ficam = aDedo ? h('p', { class: 'ag-nota' }, aDedo === 1 ? 'O item que você já escolheu continua no carrinho.' : `Os ${aDedo} itens que você já escolheu continuam no carrinho.`) : null;

    // montar o carrinho de um pedido ou pesquisar itens soltos: a mesma tela, com outras palavras
    const titulo = h('h2', { class: 'ag-h' });
    const sub = h('p', { class: 'ag-sub' });
    const entrada = h('div', { class: 'ag-entrada' }, campo, aoVivo, mic, motor);
    const seg = h('div', { class: 'ag-seg', role: 'group', 'aria-label': 'O que fazer' }, ...[['montar', 'Montar carrinho'], ['pesquisar', 'Pesquisar itens']].map(([v, rot]) => h('button', {
      type: 'button', 'data-fazer': v, onclick: () => {
        s.fazer = v;
        // cada aba tem o seu texto; vazia, herda o que a pessoa acabou de escrever na outra
        campo.value = (pesquisando() ? s.procura : s.texto) || (escreveu ? campo.value : '');
        continuar.disabled = !campo.value.trim();
        pintar();
        campo.focus();
      },
    }, rot)));
    const pintar = () => {
      const p = pesquisando();
      for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.fazer === s.fazer));
      titulo.textContent = p ? 'O que você quer achar?' : 'O que vamos comprar?';
      sub.textContent = p ? 'Mostro só os itens, em ordem. Você escolhe o que vai para o carrinho.' : diz('pedidoSub');
      campo.placeholder = diz(p ? 'pesquisaEx' : 'pedidoEx');
      campo.setAttribute('aria-label', titulo.textContent);
      entrada.classList.toggle('curta', p);
      por(exemplos, diz(p ? 'pesquisas' : 'exemplos').map(exemplo));
      por(continuar, p ? [icone('lupa'), 'Pesquisar'] : ['Continuar', icone('seta')]);
      for (const el of [repetir, semLogin, ficam]) if (el) el.hidden = p;
    };
    pintar();

    mostrar([
      seg, titulo, sub, entrada, exemplos, semLogin, ficam,
      h('div', { class: 'ag-acoes' }, s.linhas.length ? h('button', { class: 'ag-secundario', type: 'button', onclick: () => etapaCarrinho() }, `Ver carrinho · ${s.linhas.length}`) : null,
        h('span', { class: 'espaco' }), continuar),
      repetir,
    ], { empilhar, nome: 'pedido' });
    requestAnimationFrame(() => campo.focus());
  }

  /** Os produtos que a pessoa pôs um a um (na ficha, na busca): um pedido novo não os tira do carrinho. */
  const foiADedo = (i) => Boolean(i.fixo) && !i.trocado;
  const escolhidosADedo = () => itensDoCarrinho().filter(foiADedo);

  /** A pessoa trocou por este produto ou mandou manter: ele fica até ela mudar, mesmo com o carrinho montado de novo. */
  const fixar = (l, p) => { l.it = { ...l.it, trocado: l.it.trocado ?? !l.it.fixo, fixo: { fonte: p.fonte, item: p.item, nome: p.nome } }; };

  // ---------- lendo (a IA entende o pedido) ----------

  async function entender(texto) {
    if (!texto) return;
    const minha = ++serie;
    s.texto = texto;
    const c = cenaLendo(texto);
    mostrar(c.el, { centro: true, nome: 'lendo' }); // mostrar() para a cena anterior; a nova só vale depois
    cena = c;
    try {
      const r = await api.entender(texto, s.tipo);
      if (minha !== serie) return;
      if (r.pesquisa) { // "proteína por kg mais barata" não é uma lista de compras: mostra os itens
        s.texto = '';
        pesquisar(r.consulta);
        return;
      }
      await c.pronto();
      if (minha !== serie) return;
      if (!r.itens?.length) { aviso(diz('nadaNoPedido')); recuar(); return; }
      const ids = new Set(r.itens.map((i) => i.id));
      const aDedo = escolhidosADedo().map((i) => { let { id } = i; while (ids.has(id)) id += 'x'; ids.add(id); return { ...i, id }; });
      s.pedido = { ...r, itens: [...aDedo, ...r.itens].slice(0, MAXIMO) };
      if (r.cortado || aDedo.length + r.itens.length > MAXIMO) aviso(CHEIO);
      s.itens = s.pedido.itens.map((i) => ({ ...i }));
      s.montados = new Set();
      s.anteriores = null; s.origem = null; s.compraId = null; s.somando = '';
      if (r.recusada === 'limite') aviso('Você usou as buscas com IA de hoje: montei a lista item por item.');
      etapaOnde();
    } catch (e) {
      if (minha !== serie) return;
      aviso(e.message);
      recuar();
    }
  }

  // ---------- pesquisar: só os itens, para a pessoa escolher ----------

  async function pesquisar(texto) {
    if (!texto) return;
    const minha = ++serie;
    s.fazer = 'pesquisar';
    s.procura = texto;
    const c = cenaLendo(texto, { textos: diz('procurandoItens'), fim: 'Pronto!' });
    mostrar(c.el, { centro: true, nome: 'lendo' });
    cena = c;
    try {
      const r = await api.busca({ tipo: s.tipo, q: texto });
      if (minha !== serie) return;
      await c.pronto();
      if (minha !== serie) return;
      r.grupos = r.grupos.map((g) => ({ ...g, itens: g.itens.filter((x) => x.disponivel) })).filter((g) => g.itens.length);
      if (!r.grupos.length) { aviso(`Não achei nada para “${texto}”. Tente de outro jeito.`); recuar(); return; }
      Object.assign(s, { achados: r, abertos: r.grupos.map(() => PRIMEIROS), rolagem: 0 });
      etapaAchados();
    } catch (e) {
      if (minha !== serie) return;
      aviso(e.message);
      recuar();
    }
  }

  /** Uma linha da pesquisa: o número que a pessoa pediu em destaque, o resto embaixo, e o "+" que vira "− 2 +". */
  function achadoEl(c, i, criterio) {
    const n = c.nutri;
    const porUnidade = !n && criterio?.ordenar === 'unidade' && c.unit;
    const menos = h('button', { type: 'button', 'aria-label': `Menos um: ${c.nome}`, onclick: () => tirarProduto(c.id) }, '−');
    const qtd = h('span', { 'aria-live': 'polite' });
    const mais = h('button', { type: 'button', onclick: () => adicionarProduto(c) }, '+');
    const passo = h('div', { class: 'ag-qtd' }, menos, qtd, mais);
    const pintar = () => {
      const x = quantos(c.id);
      if (!x && document.activeElement === menos) mais.focus({ preventScroll: true });
      menos.hidden = qtd.hidden = !x;
      qtd.textContent = x;
      mais.setAttribute('aria-label', `${x ? 'Mais um' : 'Pôr no carrinho'}: ${c.nome}`);
    };
    pintar();
    const el = h('div', { class: 'ag-linha ag-achado', style: { '--i': i } },
      h('div', { class: 'foto' }, c.img ? h('img', { src: c.img, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : icone('etiqueta')),
      h('div', { class: 'meio' },
        h('button', { class: 'nome', type: 'button', title: 'Ver o histórico de preço', onclick: () => abrirProduto(c.fonte, c.item, c) }, c.nome),
        h('div', { class: 'destaque num', title: n ? contaNutri(n) : null }, n ? precoNutri(n) : porUnidade ? unidade(c.unit) : brl(c.preco)),
        h('div', { class: 'det num' },
          h('span', null, h('i', { class: 'ponto', 'data-mercado': c.mercado }), nomeMercado(c.mercado)),
          n || porUnidade ? h('b', null, brl(c.preco)) : c.unit ? h('span', null, unidade(c.unit)) : null,
          n ? h('span', null, detalheNutri(n)) : null,
          c.grupo === 'real' ? h('span', { class: 'selo-o' }, 'oferta de verdade') : null)),
      passo);
    return { el, pintar };
  }

  function etapaAchados({ empilhar = true } = {}) {
    const r = s.achados;
    const linhas = [];
    // com um assunto só, o título da página já é o do grupo
    const umSo = r.grupos.length === 1 || Boolean(r.criterio?.nutriente);
    const blocos = r.grupos.map((g, k) => {
      const lista = h('div', { class: 'ag-linhas' });
      const mais = h('button', { class: 'ag-secundario ag-ver-mais', type: 'button' });
      const por_ = (de, ate) => {
        const novas = g.itens.slice(de, ate).map((c, i) => achadoEl(c, Math.min(i, PRIMEIROS), r.criterio));
        linhas.push(...novas);
        lista.append(...novas.map((x) => x.el));
        mais.hidden = ate >= g.itens.length;
        mais.textContent = `Ver mais ${num(Math.min(MAIS, g.itens.length - ate))}`;
      };
      mais.addEventListener('click', () => {
        const de = s.abertos[k];
        s.abertos[k] += MAIS;
        por_(de, s.abertos[k]);
        if (mais.hidden) $('.nome', lista.children[de])?.focus({ preventScroll: true }); // o botão saiu: o teclado segue do primeiro que chegou
      });
      por_(0, s.abertos[k]);
      return h('div', { class: 'ag-grupo-m' }, umSo && k === 0 ? null : h('h3', null, g.titulo), lista, mais);
    });

    const ver = h('button', { class: 'ag-primario', type: 'button', onclick: () => etapaCarrinho() });
    const pintarVer = () => {
      ver.hidden = !s.linhas.length;
      por(ver, `Ver carrinho · ${s.linhas.length}`, icone('seta'));
    };
    pintarVer();

    mostrar([
      h('h2', { class: 'ag-h' }, umSo ? r.grupos[0].titulo : `“${r.consulta}”`),
      h('p', { class: 'ag-sub' }, entendido(r)),
      r.recusada === 'login' ? h('p', { class: 'ag-nota' }, h('button', { class: 'lnk', type: 'button', onclick: entrar }, 'Entre com o Google'), ' para a IA entender o que você quer.')
        : r.recusada === 'limite' ? h('p', { class: 'ag-nota' }, 'Suas buscas com IA de hoje acabaram: procurei só pelas palavras.') : null,
      ...blocos,
      r.nota ? h('p', { class: 'ag-nota' }, r.nota) : null,
      h('div', { class: 'ag-rodape-acoes' }, h('button', { class: 'ag-secundario', type: 'button', onclick: novaPesquisa }, icone('lupa'), 'Nova pesquisa'), h('span', { class: 'espaco' }), ver),
    ], { empilhar, nome: 'achados', rolagem: s.rolagem });
    repintar = () => { for (const l of linhas) l.pintar(); pintarVer(); };
  }

  function novaPesquisa() {
    s.fazer = 'pesquisar';
    s.procura = '';
    const antes = pilha.lastIndexOf('pedido'); // a página de onde a pesquisa saiu: volta a ela, sem repetir no botão voltar
    if (antes >= 0) pilha.length = antes;
    etapaPedido({ empilhar: antes < 0 });
  }

  // ---------- 2. onde comprar ----------

  function etapaOnde({ empilhar = true } = {}) {
    const mercados = mercadosDaPraca();
    const chips = h('div', { class: 'ag-itens-chips' }, ...s.itens.map((it, i) => h('span', { class: 'ag-item-chip', style: { 'animation-delay': `${i * 40}ms` } },
      h('span', { class: 'e' }, it.emoji || '🛒'), it.titulo, it.quantidade > 1 ? h('span', { class: 'q' }, `×${it.quantidade}`) : null)));
    const escolher = (modo, mercado = null) => {
      s.destino = { modo, mercado };
      if (perguntasDoPedido().length && !s.pedido.respondido) etapaPerguntas();
      else montar();
    };
    const antes = s.destino?.modo ?? s.modo;
    const lista = h('div', { class: 'ag-onde' });
    for (const [modo, [t, d]] of Object.entries(diz('onde'))) {
      const op = h('button', { class: 'ag-opcao', type: 'button', 'aria-pressed': String(antes === modo && empilhar === false) },
        h('span', { class: 'ilu' }, ilustracao(modo)),
        h('span', null, h('div', { class: 't' }, t), h('div', { class: 'd' }, d)),
        h('span', { class: 'seta' }, icone('seta')));
      if (modo === 'mercado') {
        const quais = h('div', { class: 'ag-mercados-escolha', hidden: true }, ...mercados.map((m) => h('button', {
          class: 'ag-mercado-btn', type: 'button', onclick: (ev) => { ev.stopPropagation(); escolher('mercado', m); },
        }, h('i', { class: 'ponto', 'data-mercado': m }), nomeMercado(m))));
        op.append(quais);
        op.addEventListener('click', () => {
          quais.hidden = !quais.hidden;
          op.setAttribute('aria-pressed', String(!quais.hidden));
          if (!quais.hidden) quais.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.3,1.36,0.5,1)' });
        });
      } else op.addEventListener('click', () => escolher(modo));
      lista.append(op);
    }
    const nota = s.pedido?.modo === 'simples' && s.pedido?.recusada === 'login'
      ? h('p', { class: 'ag-nota' }, 'Montei a lista item por item. ', h('button', { class: 'lnk', type: 'button', onclick: entrar }, 'Entre com o Google'), ' para a IA entender o pedido.')
      : null;
    const aDedo = s.itens.filter(foiADedo).length;
    const mais = !aDedo ? '' : aDedo === 1 ? ' Mais o que você já escolheu.' : ` Mais os ${aDedo} que você já escolheu.`;
    mostrar([
      h('h2', { class: 'ag-h' }, 'Onde você quer comprar?'),
      h('p', { class: 'ag-sub' }, resumoDoPedido(s.itens.length - aDedo) + mais),
      chips, lista, nota,
    ], { empilhar, nome: 'onde' });
  }

  // ---------- 3. perguntas de sim ou não ----------

  function aplicarResposta(p, sim) {
    const r = sim ? p.sim : p.nao;
    const it = s.itens.find((x) => x.id === p.item);
    if (!it) return;
    if (r.acao === 'remover') s.itens = s.itens.filter((x) => x.id !== p.item);
    else if (r.acao === 'ajustar') {
      if (it.trocado) Object.assign(it, { fixo: null, trocado: undefined }); // agora é outro o item
      if (r.termos?.length) it.termos = r.termos;
      if (r.tamanho) it.tamanho = r.tamanho;
      if (s.tipo === 'farmacia') { // vale como veio: "pode ser o genérico" tira a marca, "é o XR" deixa de evitar o XR
        it.marca = r.marca || null;
        it.evitar = r.evitar || [];
      } else {
        if (r.marca || r.semMarca) it.marca = r.marca;
        if (r.evitar?.length) it.evitar = [...new Set([...(it.evitar || []), ...r.evitar])];
      }
    }
  }

  const tirado = (id) => s.montados.has(id) && !s.linhas.some((l) => l.id === id);
  /** As perguntas da IA, menos as de item que a pessoa já tirou do carrinho. */
  const perguntasDoPedido = () => (s.pedido?.perguntas || []).filter((p) => !tirado(p.item));

  function etapaPerguntas({ empilhar = true } = {}) {
    const perguntas = perguntasDoPedido();
    if (!perguntas.length) { etapaOnde({ empilhar }); return; }
    // recomeça das respostas zeradas (responder de novo não acumula); o que a pessoa mudou no carrinho continua
    const agora = new Map(s.itens.map((i) => [i.id, i]));
    const doPedido = new Set(s.pedido.itens.map((i) => i.id));
    s.itens = [
      ...s.pedido.itens.filter((i) => !tirado(i.id)).map((i) => {
        const { quantidade = i.quantidade, fixo = i.fixo, trocado } = agora.get(i.id) ?? {};
        return { ...i, quantidade, fixo, trocado };
      }),
      ...s.itens.filter((i) => !doPedido.has(i.id)),
    ];
    s.pedido.respondido = false;
    const pilhaCartas = h('div', { class: 'ag-perguntas' });
    const pontos = h('div', { class: 'ag-pontos', 'aria-hidden': 'true' }, ...perguntas.map(() => h('i')));
    const emojiDe = (p) => s.pedido.itens.find((i) => i.id === p.item)?.emoji || '🛒';
    const tituloDe = (p) => s.pedido.itens.find((i) => i.id === p.item)?.titulo || '';
    let atual = 0;
    let livre = 0; // um clique duplo vale uma resposta: a carta seguinte aparece debaixo do ponteiro
    const cartas = perguntas.map((p, k) => {
      const sim = h('button', { class: 'ag-sim', type: 'button' }, icone('certo'), 'Sim');
      const nao = h('button', { class: 'ag-nao', type: 'button' }, icone('fechar'), 'Não');
      const carta = h('div', { class: 'ag-carta', 'data-pos': String(Math.min(k, 3)), role: 'group', 'aria-label': p.texto },
        h('div', { class: 'e', 'aria-hidden': 'true' }, emojiDe(p)),
        h('div', { class: 'item' }, tituloDe(p)),
        h('div', { class: 'q' }, p.texto),
        h('div', { class: 'botoes' }, nao, sim));
      sim.addEventListener('click', () => responder(true));
      nao.addEventListener('click', () => responder(false));
      return carta;
    });
    for (let k = cartas.length - 1; k >= 0; k--) pilhaCartas.append(cartas[k]);
    const marcar = () => [...pontos.children].forEach((p, k) => { p.className = k < atual ? 'feito' : k === atual ? 'agora' : ''; });
    marcar();

    function responder(sim) {
      const p = perguntas[atual];
      if (!p || performance.now() < livre) return;
      livre = performance.now() + SEGURA;
      aplicarResposta(p, sim);
      const carta = cartas[atual];
      carta.classList.add(sim ? 'sai-sim' : 'sai-nao');
      carta.setAttribute('aria-hidden', 'true');
      setTimeout(() => carta.remove(), 500);
      atual++;
      cartas.slice(atual).forEach((c, k) => c.setAttribute('data-pos', String(Math.min(k, 3))));
      marcar();
      if (atual >= perguntas.length) {
        s.pedido.respondido = true;
        const minha = serie;
        setTimeout(() => { if (minha === serie) montar(); }, 420);
      } else cartas[atual].querySelector('.ag-sim').focus({ preventScroll: true });
    }

    const etapa = mostrar([
      h('h2', { class: 'ag-h', style: { 'text-align': 'center' } }, 'Só umas perguntas rápidas'),
      h('p', { class: 'ag-sub', style: { 'text-align': 'center' } }, `${perguntas.length} ${perguntas.length === 1 ? 'pergunta' : 'perguntas'} para acertar o carrinho.`),
      pilhaCartas, pontos,
      h('p', { class: 'ag-dica-teclas' }, 'Atalhos: S para sim, N para não'),
    ], { empilhar, nome: 'perguntas' });
    etapa.tabIndex = -1;
    etapa.addEventListener('keydown', (ev) => {
      if (ev.repeat) return;
      if (ev.key === 's' || ev.key === 'S' || ev.key === 'ArrowRight') responder(true);
      else if (ev.key === 'n' || ev.key === 'N' || ev.key === 'ArrowLeft') responder(false);
    });
    requestAnimationFrame(() => etapa.focus({ preventScroll: true }));
  }

  // ---------- 4. o caixa (o servidor monta) ----------

  /** @returns {Promise<boolean|undefined>} o carrinho chegou? undefined: a pessoa saiu antes, e nada na tela é dele */
  async function montar({ modo, mercado = null } = s.destino ?? s, cenaCurta = false) {
    const minha = ++serie;
    fecharTroca?.();
    const refazendo = etapaNaTela()?.dataset.etapa === 'carrinho'; // o mesmo carrinho: não vira mais uma página no voltar
    const mercados = mercado ? [mercado] : mercadosDaPraca();
    const c = cenaCaixa(s.itens.map((i) => i.emoji || '🛒'), mercados);
    mostrar(c.el, { centro: true, nome: 'caixa', empilhar: !refazendo });
    cena = c;
    const t0 = performance.now();
    try {
      const r = await api.montar({ tipo: s.tipo, itens: s.itens, modo, mercado, anteriores: s.anteriores || undefined });
      const falta = (cenaCurta ? MINIMO_REPETIR : MINIMO_CAIXA) - (performance.now() - t0);
      if (falta > 0) await espera(falta);
      if (minha !== serie) return;
      await c.pronto();
      if (minha !== serie) return;
      Object.assign(s, { modo, mercado, destino: null }); // só agora: quem fecha no meio fica com o carrinho que tinha
      receber(r);
      if (!refazendo) s.feito = { modo: s.pedido?.modo, resumo: s.pedido?.resumo, texto: s.texto };
      if (r.mudancas) etapaChat(r);
      else etapaCarrinho();
      return true;
    } catch (e) {
      if (minha !== serie) return;
      aviso(e.message);
      if (refazendo) etapaCarrinho({ empilhar: false, animar: false });
      else recuar();
      return false;
    }
  }

  function receber(r) {
    s.resp = r;
    for (const [id, p] of Object.entries(r.produtos)) s.produtos.set(id, p);
    const chave = (x) => (x ? `${x.fonte}-${x.item}` : null);
    s.linhas = r.linhas.map((l) => ({
      id: l.id, titulo: l.titulo, emoji: l.emoji, qtd: l.qtd, escolha: chave(l.escolha),
      alternativas: l.alternativas.map((a) => ({ id: chave(a), tipo: a.tipo })), confira: l.confira, remedio: l.remedio,
      it: s.itens.find((i) => i.id === l.id),
    }));
    for (const l of s.linhas) s.montados.add(l.id);
    // repetindo uma compra, o produto que continua o mesmo é escolha da pessoa: não muda quando ela somar outro item
    for (const a of s.anteriores ?? []) {
      const l = s.linhas.find((x) => x.id === a.id), p = s.produtos.get(l?.escolha);
      if (p?.fonte === a.fonte && p.item === a.item) fixar(l, p);
    }
    s.compraId ??= `c${Date.now().toString(36)}`;
  }

  // ---------- 5. o carrinho ----------

  /** Quanto o pedido da tela sairia inteiro em cada mercado: a conta acompanha a quantidade e o que saiu. */
  const emCada = () => (s.resp?.porMercado || []).map(({ mercado, precos }) => {
    const r = { mercado, total: 0, faltam: 0, outroTamanho: 0, outraMarca: 0 };
    for (const l of s.linhas) {
      const [preco, tamanho, marca] = precos[l.id] ?? [];
      if (preco === undefined) r.faltam++;
      else { r.total += preco * l.qtd; r.outroTamanho += tamanho; r.outraMarca += marca; }
    }
    return r;
  });
  const diferentes = (m) => m.outroTamanho + m.outraMarca;
  /** O produto escolhido à mão não está nessa conta: ela some até o carrinho ser montado de novo. */
  const semComparar = () => { s.resp = { ...s.resp, porMercado: [] }; };

  function contas() {
    const porMercado = {};
    let total = 0;
    for (const l of s.linhas) {
      const p = s.produtos.get(l.escolha);
      if (!p) continue;
      const v = p.preco * l.qtd;
      total += v;
      porMercado[p.mercado] = (porMercado[p.mercado] || 0) + v;
    }
    // quanto sairia o mesmo pedido no mercado mais caro que tem tudo, como foi pedido (a economia de usar a Lupa)
    const pior = Math.max(0, ...emCada().filter((m) => !m.faltam && !diferentes(m)).map((m) => m.total));
    const economia = pior > total + 0.5 ? pior - total : 0;
    return { total: Math.round(total * 100) / 100, porMercado, economia: Math.round(economia * 100) / 100 };
  }

  function guardar() {
    const c = contas();
    const linhas = s.linhas.filter((l) => s.produtos.get(l.escolha)).map((l) => {
      const p = s.produtos.get(l.escolha);
      return { id: l.id, titulo: l.titulo, emoji: l.emoji, qtd: l.qtd, fonte: p.fonte, item: p.item, nome: p.nome, preco: p.preco, mercado: p.mercado };
    });
    if (!linhas.length) return;
    s.compraId ??= `c${Date.now().toString(36)}`; // carrinho montado pela ficha ainda não tem
    guardarCompra({
      id: s.compraId, tipo: s.tipo, quando: new Date().toISOString(), pedido: s.feito?.texto || '', titulo: tituloDaCompra(),
      modo: s.modo, mercado: s.mercado, itens: itensDoCarrinho(), linhas, total: c.total,
    });
  }
  /** O pedido que o carrinho na tela é agora: a quantidade mudada continua, e o que saiu não volta. */
  const itensDoCarrinho = () => s.linhas.map((l) => ({ ...l.it, quantidade: l.qtd }));

  /** Tira uma linha do carrinho na tela. O foco fica por perto: na linha de baixo ou, se era a última, na de cima. */
  function tirarLinha(l) {
    const pedeFoco = palco.contains(document.activeElement);
    const ids = [...etapaNaTela().querySelectorAll('.ag-linha')].map((el) => el.dataset.id);
    const k = ids.indexOf(l.id);
    s.linhas = s.linhas.filter((x) => x !== l);
    etapaCarrinho({ empilhar: false, animar: false });
    const perto = ids[k + 1] ?? ids[k - 1];
    if (!pedeFoco || !perto) return;
    // na linha, e não no "−" dela: com o Enter segurado, o carrinho se esvaziaria sozinho
    const linha = etapaNaTela().querySelector(`.ag-linha[data-id="${CSS.escape(perto)}"]`);
    if (linha) { linha.tabIndex = -1; linha.focus({ preventScroll: true }); }
  }

  /** O pedido numa frase. Sem a IA ela é só a contagem, que muda quando a pessoa tira ou põe um item. */
  const resumoDoPedido = (n, pedido = s.pedido) => (pedido?.modo === 'simples' ? `${n} ${n === 1 ? 'item' : 'itens'} da sua lista.` : pedido?.resumo || '');
  const SO_A_CONTAGEM = /^\d+ (?:item|itens) da sua lista$/;
  const tituloDaCompra = () => (resumoDoPedido(s.linhas.length, s.feito) || s.feito?.texto || 'Compra').split(':')[0].replace(/\.$/, '').slice(0, 60);

  function linhaEl(l, i) {
    const p = s.produtos.get(l.escolha);
    if (!p) {
      return h('div', { class: 'ag-linha falta', style: { '--i': i }, 'data-id': l.id },
        h('div', { class: 'foto' }, l.emoji || '🛒'),
        h('div', { class: 'meio' }, h('div', { class: 'titulo' }, l.titulo), h('div', { class: 'nome', role: 'text' }, diz(s.modo === 'qualquer' ? 'emNenhum' : 'neste'))),
        h('div', null, l.alternativas.length ? h('button', { class: 'ag-secundario', type: 'button', onclick: () => abrirTroca(l) }, 'Ver parecidos') : null,
          h('button', { class: 'ag-secundario', type: 'button', 'aria-label': `Tirar: ${l.titulo}`, onclick: () => tirarLinha(l) }, 'Tirar')));
    }
    const sub = h('div', { class: 'sub' }, brl(p.preco * l.qtd));
    const qtd = h('span', { 'aria-live': 'polite' }, String(l.qtd));
    const mudar = (d) => {
      const n = Math.max(0, Math.min(99, l.qtd + d));
      if (n === 0) { tirarLinha(l); return; }
      if (n === l.qtd) return;
      l.qtd = n; s.itens = itensDoCarrinho(); qtd.textContent = String(n); sub.textContent = brl(p.preco * n);
      sub.classList.remove('pulsa'); void sub.offsetWidth; sub.classList.add('pulsa');
      atualizarTotais();
    };
    const oferta = p.absurdez ? h('span', { class: 'selo-o' }, `🔥 −${Math.round(p.absurdez * 100)}%`)
      : p.grupo === 'real' ? h('span', { class: 'selo-o' }, 'oferta de verdade') : null;
    return h('div', { class: 'ag-linha', style: { '--i': i }, 'data-id': l.id },
      h('div', { class: 'foto' }, p.img ? h('img', { src: p.img, alt: '', loading: 'lazy' }) : null, h('span', { class: 'e' }, l.emoji || '')),
      h('div', { class: 'meio' },
        l.titulo === p.nome ? null : h('div', { class: 'titulo' }, l.titulo), // o escolhido a dedo já é o próprio produto
        h('button', { class: 'nome', type: 'button', title: 'Ver o histórico de preço', onclick: () => abrirProduto(p.fonte, p.item) }, p.nome),
        h('div', { class: 'det' }, `${brl(p.preco)}${p.unit ? ` · ${brl(p.unit.valor)}/${p.unit.un}` : ''}`, oferta,
          l.alternativas.length ? h('button', { class: 'trocar', type: 'button', onclick: () => abrirTroca(l) }, icone('troca'), 'Trocar') : null),
        CONFIRA[l.confira] ? h('div', { class: 'confira' }, CONFIRA[l.confira]) : null),
      h('div', { class: 'ag-qtd' }, h('button', { type: 'button', 'aria-label': `Menos um: ${p.nome}`, onclick: () => mudar(-1) }, '−'), qtd, h('button', { type: 'button', 'aria-label': `Mais um: ${p.nome}`, onclick: () => mudar(1) }, '+')),
      sub);
  }

  let refs = null; // elementos do carrinho que mudam sem refazer tudo
  const resumoDoTotal = (c) => `Carrinho: ${s.linhas.length} ${s.linhas.length === 1 ? 'item' : 'itens'}, ${brl(c.total)}`;

  function atualizarTotais() {
    if (!refs) return;
    const c = contas();
    contar(refs.total, c.total, brl, 500);
    refs.caixaTotal.setAttribute('aria-label', resumoDoTotal(c));
    refs.eco.hidden = !c.economia;
    refs.ecoTxt.textContent = `Economia de ${brl(c.economia)} contra ${diz('maisCaro')}`;
    for (const [m, el] of refs.subs) el.textContent = brl(c.porMercado[m] || 0);
    pintarBarras(refs.barras);
  }

  function pintarBarras(barras, { animar = true } = {}) {
    const porM = emCada();
    const maior = Math.max(1, ...porM.map((m) => m.total));
    // o melhor tem tudo, na marca e no tamanho pedidos: o pacote menor custa menos, mas é outra compra
    const melhor = porM.filter((m) => !m.faltam).sort((a, b) => diferentes(a) - diferentes(b) || a.total - b.total)[0];
    porM.forEach((m, k) => {
      const { el, barra, v } = barras[k];
      const esticar = () => { barra.style.transform = `scaleX(${m.total / maior})`; };
      if (animar) requestAnimationFrame(() => requestAnimationFrame(esticar));
      else esticar();
      el.classList.toggle('melhor', m === melhor);
      por(v, brl(m.total), m.faltam ? h('small', { class: 'falta' }, m.faltam === 1 ? 'falta 1' : `faltam ${m.faltam}`) : null,
        m.outroTamanho ? h('small', null, `${m.outroTamanho} em outro tamanho`) : null,
        m.outraMarca ? h('small', null, `${m.outraMarca} de outra marca`) : null);
    });
  }

  function etapaCarrinho({ empilhar = true, animar = true } = {}) {
    if (!s.linhas.length) { // saiu o último item: recomeça
      esvaziar();
      pilha = [];
      etapaPedido({ empilhar: false });
      return;
    }
    s.itens = itensDoCarrinho();
    const c = contas();
    const total = h('div', { class: 'v' }, brl(animar ? 0 : c.total));
    total.dataset.v = animar ? 0 : c.total;
    const ecoTxt = h('span');
    const eco = h('div', { class: 'eco', hidden: !c.economia }, '💸', ecoTxt);
    const modoTxt = s.modo === 'mercado' ? `Tudo ${noMercado(s.mercado)}` : s.modo === 'um' && s.resp?.mercado ? `Tudo ${noMercado(s.resp.mercado)}` : 'Cada item onde está mais barato';
    const caixaTotal = h('div', { class: 'ag-total-caixa', role: 'group', 'aria-label': resumoDoTotal(c) },
      h('div', null, h('div', { class: 'rot' }, `${s.linhas.length} ${s.linhas.length === 1 ? 'item' : 'itens'}`), total),
      h('div', { class: 'modo' }, modoTxt), eco);

    // trocar o modo refaz o carrinho com as mesmas quantidades
    const seg = h('div', { class: 'ag-seg', role: 'group', 'aria-label': 'Onde comprar' },
      ...[['um', diz('umSo')], ['qualquer', 'Mais barato de cada'], ...mercadosDaPraca().map((m) => [`m:${m}`, nomeMercado(m)])].map(([v, rot]) => {
        const ativo = v === s.modo || (v === `m:${s.mercado}` && s.modo === 'mercado');
        return h('button', { type: 'button', 'aria-pressed': String(ativo), onclick: () => {
          if (ativo) return;
          s.anteriores = null;
          montar(v.startsWith('m:') ? { modo: 'mercado', mercado: v.slice(2) } : { modo: v }, true);
        } }, rot);
      }));

    // comparação dos mercados (quanto sairia o pedido inteiro em cada um)
    const barras = (s.resp?.porMercado || []).map(({ mercado }) => {
      const barra = h('i'), v = h('span', { class: 'v' });
      const el = h('div', { class: 'ag-barra-m', 'data-mercado': mercado },
        h('span', { class: 'nome' }, h('i', { class: 'ponto', 'data-mercado': mercado }), nomeMercado(mercado)),
        h('span', { class: 'ag-trilho' }, barra), v);
      return { el, barra, v };
    });
    pintarBarras(barras, { animar });
    const comparar = barras.length ? h('div', { class: 'ag-comparar', 'aria-label': diz('emCada') }, h('div', { class: 'ag-comparar-t' }, diz('emCada')), ...barras.map((b) => b.el)) : null;

    // itens agrupados por mercado
    const grupos = new Map();
    for (const l of s.linhas) {
      const m = s.produtos.get(l.escolha)?.mercado || '_falta';
      if (!grupos.has(m)) grupos.set(m, []);
      grupos.get(m).push(l);
    }
    const subs = new Map();
    let i = 0;
    const blocos = [...grupos].sort(([a], [b]) => (a === '_falta') - (b === '_falta')).map(([m, ls]) => {
      const sub = h('span', { class: 'sub' }, m === '_falta' ? '' : brl(c.porMercado[m] || 0));
      if (m !== '_falta') subs.set(m, sub);
      return h('div', { class: 'ag-grupo-m' },
        h('h3', null, m === '_falta' ? '⚠️' : h('i', { class: 'ponto', 'data-mercado': m }), m === '_falta' ? 'Não achei' : nomeMercado(m), sub),
        h('div', { class: 'ag-linhas' }, ...ls.map((l) => linhaEl(l, i++))));
    });

    // adicionar mais itens (passa pela IA e entra no mesmo carrinho)
    const novo = h('input', { type: 'text', placeholder: diz('maisItens'), 'aria-label': 'Adicionar itens' });
    novo.value = s.somando || ''; // o carrinho foi redesenhado no meio da frase: ela continua lá
    novo.addEventListener('input', () => { s.somando = novo.value; });
    const add = h('button', { class: 'ag-secundario', type: 'button', 'aria-label': 'Adicionar' }, '+', h('span', { class: 'ag-so-largo' }, 'Adicionar'));
    const lupa = h('button', { class: 'ag-secundario ag-so-icone', type: 'button', title: 'Pesquisar itens', 'aria-label': 'Pesquisar itens' }, icone('lupa'));
    lupa.addEventListener('click', () => {
      const t = novo.value.trim();
      if (t) { s.somando = ''; pesquisar(t); return; }
      serie++; // se um item ainda estava sendo somado, a pessoa já foi para outro lugar
      Object.assign(s, { fazer: 'pesquisar', procura: '' });
      etapaPedido();
    });
    const adicionar = async () => {
      const t = novo.value.trim();
      if (!t) return;
      add.disabled = true; novo.disabled = true;
      const minha = serie;
      const falhou = (m) => { aviso(m); novo.disabled = false; novo.focus(); }; // o texto continua lá, para corrigir
      try {
        const r = await api.entender(t, s.tipo);
        if (minha !== serie) return;
        if (r.pesquisa) { s.somando = ''; pesquisar(r.consulta); return; }
        const ids = idsUsados();
        const extras = (r.itens || []).map((x) => { let id = x.id; while (ids.has(id)) id += '2'; ids.add(id); return { ...x, id }; });
        if (!extras.length) { falhou('Não achei itens nisso.'); return; }
        if (r.cortado || s.itens.length + extras.length > MAXIMO) { falhou(CHEIO); return; }
        const antes = { itens: s.itens, anteriores: s.anteriores };
        Object.assign(s, { itens: [...s.itens, ...extras], anteriores: null, somando: '' });
        if (await montar(s, true) === false) { // o carrinho volta como estava, e o que a pessoa escreveu também
          Object.assign(s, antes, { somando: t });
          const campo = $('.ag-adicionar input', etapaNaTela());
          if (campo) { campo.value = t; campo.focus(); }
        }
      } catch (e) { falhou(e.message); } finally { add.disabled = false; novo.disabled = false; }
    };
    add.addEventListener('click', adicionar);
    novo.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') adicionar(); });

    const dadosDoCupom = () => {
      const cc = contas();
      const linhas = s.linhas.map((l) => ({ ...l, p: s.produtos.get(l.escolha) })).filter((l) => l.p)
        .map((l) => ({ emoji: l.emoji, qtd: l.qtd, nome: l.p.nome, mercado: l.p.mercado, preco: l.p.preco }));
      return {
        titulo: tituloDaCompra(), quando: new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }),
        modo: modoTxt, linhas, porMercado: cc.porMercado, total: cc.total, economia: cc.economia,
      };
    };
    // mandou (ou copiou para mandar): conta como compra feita e vai para as compras passadas
    const zap = h('button', { class: 'ag-primario ag-zap', type: 'button' }, icone('zap'), 'Mandar no WhatsApp');
    zap.addEventListener('click', async () => {
      const r = await compartilharNoWhatsApp(dadosDoCupom());
      if (r === 'cancelado') return;
      guardar();
      aviso(r === 'baixado' ? 'Imagem baixada e WhatsApp aberto. A compra foi para as compras passadas.' : 'A compra foi para as compras passadas.');
    });
    const copiar = h('button', { class: 'ag-secundario', type: 'button' }, icone('copiar'), 'Copiar mensagem');
    copiar.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(textoDoCarrinho(dadosDoCupom()));
      } catch {
        aviso('O navegador não deixou copiar.');
        return;
      }
      guardar();
      aviso('Mensagem copiada. A compra foi para as compras passadas.');
    });

    const etapa = mostrar([
      h('div', { class: 'ag-carrinho' },
        seg, caixaTotal, comparar, ...blocos,
        h('div', { class: 'ag-adicionar' }, novo, lupa, add)),
      h('div', { class: 'ag-rodape-acoes' },
        h('button', { class: 'ag-secundario', type: 'button', onclick: novoPedido }, 'Novo pedido'),
        h('span', { class: 'espaco' }), copiar, zap),
    ], { empilhar, nome: 'carrinho' });
    refs = { total, caixaTotal, eco, ecoTxt, subs, barras, etapa };
    repintar = () => etapaCarrinho({ empilhar: false, animar: false });
    ecoTxt.textContent = `Economia de ${brl(c.economia)} contra ${diz('maisCaro')}`;
    if (animar) {
      contar(total, c.total, brl, 1100);
      setTimeout(() => explodir(caixaTotal, 18), 350);
    }
  }

  /** Carrinho vazio: o próximo é outra compra, e não uma mudança na que já foi guardada. */
  const esvaziar = () => Object.assign(s, { pedido: null, itens: [], linhas: [], resp: null, feito: null, somando: '', compraId: null, anteriores: null, destino: null, montados: new Set() });

  function novoPedido() {
    serie++;
    esvaziar();
    Object.assign(s, { texto: '', fazer: 'montar' });
    pilha = [];
    etapaPedido({ empilhar: false });
  }

  // ---------- troca por similar ----------

  function abrirTroca(l) {
    const corpo = $('.ag-caixa', dialogo);
    const fundo = h('div', { class: 'ag-folha-fundo' });
    const atual = s.produtos.get(l.escolha);
    const veioDe = document.activeElement;
    const atras = [$('.ag-topo', dialogo), palco]; // com a folha aberta, o teclado não passeia pelo que está atrás dela
    const fechar = () => {
      if (fecharTroca !== fechar) return;
      fecharTroca = null;
      for (const el of atras) el.inert = false;
      if (veioDe?.isConnected) veioDe.focus({ preventScroll: true });
      folha.classList.remove('aberta'); fundo.classList.remove('aberta');
      setTimeout(() => { folha.remove(); fundo.remove(); }, 450);
    };
    fecharTroca = fechar;
    fundo.addEventListener('click', fechar);
    const opcoes = l.alternativas.map((a) => ({ ...a, p: s.produtos.get(a.id) })).filter((a) => a.p)
      .sort((a, b) => (a.tipo === 'parecido') - (b.tipo === 'parecido') || a.p.preco - b.p.preco);
    const lista = h('div', { class: 'lista' }, ...opcoes.map((a, i) => {
      const dif = atual ? a.p.preco - atual.preco : 0;
      return h('button', { class: 'ag-similar', type: 'button', style: { '--i': i }, onclick: () => {
        const antes = l.escolha;
        l.escolha = a.id;
        l.confira = null; // a pessoa acabou de olhar as opções e escolheu
        fixar(l, a.p);
        semComparar();
        // o produto que saiu vira uma alternativa (dá para voltar)
        l.alternativas = [{ id: antes, tipo: 'mesmo' }, ...l.alternativas.filter((x) => x.id !== a.id && x.id !== antes)].filter((x) => x.id);
        fechar();
        const naTela = () => etapaNaTela().querySelector(`.ag-linha[data-id="${CSS.escape(l.id)}"]`);
        const altura = naTela()?.getBoundingClientRect().top;
        etapaCarrinho({ empilhar: false, animar: false });
        const el = naTela();
        if (el && altura !== undefined) etapaNaTela().scrollTop += el.getBoundingClientRect().top - altura; // sem as barras em cima, a linha subiria
        el?.classList.add('vira');
        $('.trocar', el)?.focus({ preventScroll: true });
      } },
      a.p.img ? h('img', { src: a.p.img, alt: '', loading: 'lazy' }) : h('span'),
      h('span', null, h('div', { class: 'n' }, a.p.nome),
        h('div', { class: 'm' }, h('i', { class: 'ponto', 'data-mercado': a.p.mercado }), nomeMercado(a.p.mercado),
          a.p.unit ? ` · ${brl(a.p.unit.valor)}/${a.p.unit.un}` : '', a.tipo === 'parecido' ? h('span', { class: 'tipo' }, 'parecido') : null)),
      h('span', { class: 'p' }, brl(a.p.preco), atual && Math.abs(dif) >= 0.01 ? h('small', { class: dif > 0 ? 'mais' : 'menos' }, `${dif > 0 ? '+' : '−'}${brl(Math.abs(dif))}`) : null));
    }));
    const quais = l.remedio ? 'Só aparecem opções com a mesma substância, dose e forma.'
      : opcoes.some((a) => a.tipo === 'parecido') ? 'Os "parecidos" são substitutos que a IA sugeriu.' : '';
    const folha = h('div', { class: 'ag-folha', role: 'dialog', 'aria-label': `Trocar ${l.titulo}` },
      h('div', { class: 'cab' }, h('h3', null, `${l.emoji || ''} Trocar ${l.titulo.toLowerCase()}`), h('span', { class: 'espaco' }),
        h('button', { class: 'botao-vidro so-icone', type: 'button', 'aria-label': 'Fechar', onclick: fechar }, icone('fechar'))),
      h('p', { class: 'aba' }, atual ? `Agora: ${atual.nome} · ${brl(atual.preco)}${quais && `. ${quais}`}` : l.remedio ? quais : 'Substitutos que a IA sugeriu.'),
      lista);
    corpo.append(fundo, folha);
    for (const el of atras) el.inert = true;
    $('.cab button', folha).focus({ preventScroll: true });
    requestAnimationFrame(() => requestAnimationFrame(() => { fundo.classList.add('aberta'); folha.classList.add('aberta'); }));
  }

  // ---------- repetir uma compra (chat do que mudou) ----------

  function repetirCompra(c) {
    s.texto = c.pedido;
    s.itens = c.itens.map((i) => ({
      ...i, quantidade: c.linhas.find((l) => l.id === i.id)?.qtd ?? i.quantidade,
      ...(i.trocado && { fixo: null, trocado: undefined }), // o que foi trocado daquela vez pode ganhar uma sugestão melhor hoje
    }));
    s.pedido = { modo: SO_A_CONTAGEM.test(c.titulo) ? 'simples' : 'ia', resumo: c.titulo, itens: s.itens, perguntas: [], respondido: true };
    s.origem = c; s.compraId = null; s.montados = new Set();
    s.somando = '';
    s.anteriores = c.linhas.map((l) => ({ id: l.id, fonte: l.fonte, item: l.item, preco: l.preco, nome: l.nome, qtd: l.qtd }));
    montar({ modo: c.modo || 'qualquer', mercado: c.mercado || null }, true);
  }

  function etapaChat(r) {
    const chat = h('div', { class: 'ag-chat', 'aria-live': 'polite' });
    const fim = h('div', { class: 'ag-acoes', hidden: true });
    mostrar([h('h2', { class: 'ag-h' }, 'Conferi sua última compra'), chat, fim], { nome: 'chat' });
    const origem = s.origem;
    const produto = (x) => (x ? s.produtos.get(`${x.fonte}-${x.item}`) : null);
    const linhaDe = (id) => s.linhas.find((l) => l.id === id);
    const cartaoProd = (p) => (p ? h('div', { class: 'prod' }, p.img ? h('img', { src: p.img, alt: '' }) : null, h('span', null, `${p.nome} · ${brl(p.preco)} ${noMercado(p.mercado)}`)) : null);

    const msgs = [];
    const antes = origem?.total || 0;
    msgs.push({ texto: [`Da outra vez (${origem ? dataCurta(origem.quando) : '—'}) esse carrinho deu `, h('b', null, brl(antes)), '. Olhei os preços de hoje:'] });
    for (const m of r.mudancas) {
      const l = linhaDe(m.id);
      const tit = `${l?.emoji || ''} ${l?.titulo || ''}`.trim();
      if (m.tipo === 'mais-barato') {
        const p = produto(m.sugestao);
        msgs.push({
          texto: [h('b', null, tit), `: você levou ${m.antes.nome}, que hoje está ${brl(m.antes.preco)}. Achei mais barato:`, cartaoProd(p),
            m.economia ? h('span', { class: 'economia' }, `economia de ${brl(m.economia)}`) : null, ' Troco?'],
          sim: 'Trocar', nao: 'Manter',
          aoSim: () => { if (l && p) { l.alternativas = [{ id: l.escolha, tipo: 'mesmo' }, ...l.alternativas.filter((a) => a.id !== p.id)]; l.escolha = p.id; fixar(l, p); } },
          aoNao: semComparar, // o que ficou custa mais que o da conta de cada mercado
        });
      } else if (m.tipo === 'sumiu' || m.tipo === 'outro-mercado') { // 'outro-mercado': existe, mas não onde tudo vai ser comprado
        const p = produto(m.sugestao);
        msgs.push({
          texto: [h('b', null, tit), `: ${m.antes.nome} ${m.tipo === 'sumiu' ? 'não apareceu hoje' : `não tem ${noMercado(m.mercado)}`}. `, p ? ['Coloquei no lugar:', cartaoProd(p), ' Pode ser?'] : 'Não achei substituto.'],
          sim: p ? 'Pode' : null, nao: 'Tirar item', aoSim: () => { if (l && p) fixar(l, p); }, aoNao: () => { s.linhas = s.linhas.filter((x) => x.id !== m.id); },
        });
      } else if (m.tipo === 'subiu') msgs.push({ texto: [h('b', null, tit), ` subiu: de ${brl(m.antes.preco)} para `, h('b', null, brl(m.agora)), '.'] });
      else if (m.tipo === 'caiu') msgs.push({ texto: [h('b', null, tit), ` caiu: de ${brl(m.antes.preco)} para `, h('b', null, brl(m.agora)), ' 👍'] });
      else if (m.tipo === 'oferta') msgs.push({ texto: ['🔥 ', h('b', null, tit), ` está em oferta hoje: ${brl(m.agora)}.`] });
    }
    if (!r.mudancas.length) msgs.push({ texto: 'Nada mudou: os mesmos produtos, com os mesmos preços.' });

    (async () => {
      for (const m of msgs) {
        if (!dialogo.open) return;
        const dig = h('div', { class: 'ag-digitando', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
        chat.append(dig);
        dig.scrollIntoView({ block: 'end', behavior: 'smooth' });
        await espera(520 + Math.min(700, String(m.texto).length * 3));
        dig.remove();
        const bolha = h('div', { class: 'ag-msg' }, m.texto);
        chat.append(bolha);
        if (m.sim || m.nao) {
          const botoes = h('div', { class: 'botoes' });
          const escolha = await new Promise((ok) => {
            if (m.sim) botoes.append(h('button', { class: 's', type: 'button', onclick: () => ok(true) }, m.sim));
            if (m.nao) botoes.append(h('button', { class: 'n', type: 'button', onclick: () => ok(false) }, m.nao));
            bolha.append(botoes);
            bolha.scrollIntoView({ block: 'end', behavior: 'smooth' });
          });
          botoes.setAttribute('aria-disabled', 'true');
          chat.append(h('div', { class: 'ag-msg eu' }, escolha ? m.sim : m.nao));
          if (escolha) m.aoSim?.(); else m.aoNao?.();
          await espera(250);
        } else await espera(250);
      }
      const total = contas().total;
      const dif = Math.round((total - antes) * 100) / 100;
      chat.append(h('div', { class: 'ag-msg' }, 'Fechado! Hoje o carrinho sai ', h('b', null, brl(total)),
        !antes ? '.' : dif ? ` (${brl(Math.abs(dif))} ${dif < 0 ? 'a menos' : 'a mais'} que da outra vez).` : ', o mesmo da outra vez.'));
      fim.hidden = false;
      por(fim, h('span', { class: 'espaco' }), h('button', { class: 'ag-primario', type: 'button', onclick: () => { s.anteriores = null; etapaCarrinho(); } }, 'Ver carrinho', icone('seta')));
      fim.scrollIntoView({ block: 'end', behavior: 'smooth' });
    })();
  }

  // ---------- produto escolhido na ficha, na busca ou na pesquisa ----------

  /** Quantos desse produto ("fonte-item") há no carrinho. */
  const quantos = (id) => Object.values(sacolas).flatMap((x) => x.linhas).find((l) => l.escolha === id)?.qtd ?? 0;

  /** O carrinho mudou por fora da etapa dele: atualiza o que estiver na tela. */
  function avisarMudanca() {
    if (dialogo.open) { repintar?.(); return; } // a página, que está por trás, é atualizada quando ele fecha
    pintarBotao();
    aoMudar?.();
  }

  /** Um id novo não pode repetir o de um item do pedido, nem o de um que já saiu do carrinho. */
  const idsUsados = () => new Set([...s.linhas, ...s.itens, ...(s.pedido?.itens ?? [])].map((x) => x.id));

  function tirarProduto(id) {
    const linha = s.linhas.find((l) => l.escolha === id);
    if (!linha) return;
    linha.qtd -= 1;
    if (linha.qtd < 1) s.linhas = s.linhas.filter((l) => l !== linha);
    if (!s.linhas.length) esvaziar();
    avisarMudanca();
  }

  // "Picanha Bovina Fatiada 1,2kg" -> ["picanha bovina fatiada", "picanha bovina", "picanha"]: o mesmo produto
  // nos outros mercados (para "um mercado só" e para a troca); o juiz da IA confere o que vier
  function termosDoNome(nome) {
    const ws = String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\d+([.,]\d+)?\s*(kg|g|gr|mg|mcg|ui|ml|l|lt|un|unid|unidades?)\b/g, ' ').replace(/[^a-z ]+/g, ' ')
      .split(/\s+/).filter((w) => w.length > 1);
    // sem terminar em ligação: "proteína de soja" e "proteína", não "proteína de"
    return [...new Set([3, 2, 1].map((n) => ws.slice(0, n).join(' ').replace(/( (de|da|do|das|dos|com|sem|em|para))+$/, '')))].filter(Boolean);
  }

  /** Põe no carrinho um produto (ou soma mais um, se já está). Devolve quantos desse há no carrinho: 0 se não coube. */
  function adicionarProduto(p) {
    s = sacolas[estado()?.rotulos?.tipos?.[p.mercado]] || sacolas[tipoAtual()];
    const chave = `${p.fonte}-${p.item}`;
    s.produtos.set(chave, p);
    let linha = s.linhas.find((l) => l.escolha === chave);
    if (linha) {
      linha.qtd = Math.min(99, linha.qtd + 1);
    } else if (s.linhas.length >= MAXIMO) {
      aviso(CHEIO);
      return 0;
    } else {
      const ids = idsUsados();
      let id = `p${p.item}`;
      while (ids.has(id)) id += 'x';
      const titulo = String(p.nome || 'Produto').slice(0, 60);
      const it = { id, titulo, emoji: '🛒', quantidade: 1, tamanho: null, marca: null, termos: termosDoNome(p.nome), evitar: [], parecidos: [], fixo: { fonte: p.fonte, item: p.item, nome: p.nome } };
      linha = { id, titulo, emoji: '🛒', qtd: 1, escolha: chave, alternativas: [], it };
      s.linhas.push(linha);
      // produto de outra loja: não é mais "tudo num mercado só"
      if (s.modo !== 'qualquer' && p.mercado !== (s.mercado ?? s.resp?.mercado)) Object.assign(s, { modo: 'qualquer', mercado: null });
      semComparar();
    }
    s.anteriores = null;
    avisarMudanca();
    if (!dialogo.open) botao.animate([{ transform: 'none' }, { transform: 'scale(1.1)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    return linha.qtd;
  }

  return { abrir, fechar: () => dialogo.close(), adicionarProduto, quantos, pintarBotao };
}
