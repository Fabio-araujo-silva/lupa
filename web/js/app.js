// Lupa: a tela. Junta as peças: filtros, lista de ofertas, busca, ficha do produto.

import { $, $$, h, por, icone, num, plural, aviso, rotulos, nomeMercado, noMercado, entendido } from './util.js';
import { api, login } from './api.js';
import { definirTipo, diz, lembrarTipo, tipoAtual, tipoLembrado } from './modo.js';
import { OUTRA, codigoDe, criarLeitor } from './escanear.js';
import { criarFundo } from './fundo.js';
import { iniciarVidro, segmentado } from './vidro.js';
import { criarCartao, marcarLargos, pintarMais } from './cartao.js';
import { criarJanela, barraFixa } from './janela.js';
import { criarFicha } from './ficha.js';
import { criarPaineis } from './lojas.js';
import { criarAgente } from './agente.js';

const TAMANHO = 48;
const GRUPOS = ['real', 'parcial', 'falsa', 'conferindo', 'reduflacao', 'absurdo'];
// o mesmo produto nas outras lojas: 'menor' = ninguém vende mais barato, 'outro' = há mais barato
const CIDADES = ['menor', 'outro'];
const NO_ENDERECO = ['modo', 'q', 'mercado', 'grupo', 'cidade', 'setor', 'ordem', 'p', 'em'];
const TODA = 'todos'; // no endereço e na busca: a cidade toda, mesmo que a frase diga uma loja

const st = {
  dados: null,            // /api/estado
  mercado: '', grupo: '', setor: '', cidade: '', ordem: 'melhores', q: '',
  // a loja também pode vir na frase ("arroz no Tenda"): vale quando ela acabou de ser escrita (`nova`) ou ninguém
  // mexeu no filtro; `toda` = a pessoa clicou em "Toda a cidade", e aí é a cidade toda mesmo
  nova: false, toda: false,
  dita: null,             // a loja (ou as lojas) da frase: aparece no filtro, e a busca seguinte já não a tem
  falhou: false,          // a última lista não carregou: o mesmo texto pode ser buscado de novo
  pagina: 0, temMais: false, total: 0, carregando: false, serie: 0,
  busca: null,            // última resposta de /api/busca
  ritmo: null,            // cartões largos da lista de ofertas: quantos passaram desde o último (vale entre páginas)
  cartoes: new Map(),     // id -> dados do cartão (para abrir a ficha com prévia)
};

const lista = $('#lista');
barraFixa($('.topo')); // as listas passam por baixo da barra: a fileira "em leitura" é a primeira abaixo dela
const cabeca = $('#cabeca');
const setores = $('#setores');
const fim = $('#fim');
const form = $('#busca');
const campo = $('#busca-campo');
const ordemSel = $('#ordem');
const ordemEl = $('.ordem'); // mora no cabeçalho da lista e é recolocado a cada vez que ele é refeito
let cancelar = null;
let janelas = []; // as listas na página (só as fileiras perto da tela existem): uma nas ofertas, uma por grupo na busca

// ---------- endereço da página <-> filtros ----------

/**
 * @param {boolean} [partida] a página acabou de abrir: endereço limpo volta no modo da última visita
 * @returns {{p:string|null, em:string}} o produto aberto e a loja em que a pessoa está, com ele na mão
 */
function lerEndereco(partida = false) {
  const p = new URLSearchParams(location.search);
  const limpo = !NO_ENDERECO.some((k) => p.has(k));
  const visita = performance.getEntriesByType('navigation')[0]?.type === 'navigate'; // recarregar fica onde estava
  definirTipo(partida && limpo && visita ? tipoLembrado() : p.get('modo'));
  const q = (p.get('q') || '').trim().slice(0, 120);
  if (q !== st.q || p.get('mercado')) st.dita = null;
  st.q = q;
  st.toda = p.get('mercado') === TODA;
  st.mercado = st.toda ? '' : p.get('mercado') || '';
  st.grupo = GRUPOS.includes(p.get('grupo')) ? p.get('grupo') : '';
  st.setor = p.get('setor') || '';
  st.cidade = CIDADES.includes(p.get('cidade')) ? p.get('cidade') : '';
  st.ordem = p.get('ordem') || 'melhores';
  return { p: p.get('p'), em: p.get('em') || '' };
}

/** A loja que vai no pedido e no endereço. A da frase não vai: a própria frase a diz. */
const lojaPedida = () => (st.dita ? '' : st.mercado || (st.toda ? TODA : ''));

function endereco(extra = {}) {
  const p = new URLSearchParams();
  const campos = { modo: tipoAtual() === 'mercado' ? '' : tipoAtual(), q: st.q, mercado: lojaPedida(), grupo: st.grupo, cidade: st.cidade, setor: st.q ? '' : st.setor, ordem: st.ordem === 'melhores' ? '' : st.ordem, ...extra };
  for (const [k, v] of Object.entries(campos)) if (v) p.set(k, v);
  const t = p.toString();
  return t ? `?${t}` : location.pathname;
}

const gravarEndereco = () => history.replaceState(null, '', endereco());

// ---------- controles ----------

function mudarModo(tipo) {
  definirTipo(tipo);
  lembrarTipo(tipo);
  // o que foi digitado e o veredito valem nos dois modos; a loja e o corredor são só de um
  Object.assign(st, { q: campo.value.trim().slice(0, 120), mercado: '', dita: null, setor: '', busca: null, toda: false, nova: false });
  aplicarModo();
  aplicarFiltros();
}
const segModo = segmentado($('#seg-modo'), mudarModo);

// em tela estreita a barra não tem espaço para ele: vai para o começo da faixa dos filtros
const estreita = window.matchMedia('(max-width: 900px)');
function acomodarModo() {
  if (estreita.matches) $('.filtros-rolo').prepend($('#seg-modo'));
  else $('.marca').after($('#seg-modo'));
}
estreita.addEventListener('change', acomodarModo);
acomodarModo();

/** As lojas e as palavras do modo atual. */
function aplicarModo() {
  const fontes = st.dados?.fontes;
  segModo.escolher(tipoAtual(), { silencioso: true });
  for (const b of $$('#seg-mercado button[data-tipo]')) {
    // só aparecem as lojas deste modo que existem nesta cidade
    b.hidden = b.dataset.tipo !== tipoAtual() || Boolean(fontes && !fontes.some((f) => f.mercado === b.dataset.valor));
  }
  campo.placeholder = diz('campo');
  $('#seg-mercado').setAttribute('aria-label', diz('loja'));
  $('#chips-cidade').setAttribute('aria-label', diz('mesmoProduto'));
  $('#chips-cidade [data-cidade="menor"]').title = diz('ninguemMenos');
  $('#chips-cidade [data-cidade="outro"]').title = diz('menosFora');
  ordemSel.options[3].textContent = diz('porUnidade');
  agente.pintarBotao();
  if (st.dados) {
    document.title = diz('titulo', st.dados.praca.nome);
    paineis.atualizar();
  }
}

const segMercado = segmentado($('#seg-mercado'), (v) => {
  Object.assign(st, { mercado: v, dita: null, toda: !v && Boolean(st.q), nova: false });
  aplicarFiltros();
});

/** Na tela estreita os filtros rolam de lado: traz para a vista a loja que está valendo. */
function mostrarLoja() {
  const rolo = $('.filtros-rolo'), b = $('#seg-mercado [aria-checked="true"]');
  if (!b || rolo.scrollWidth <= rolo.clientWidth) return;
  const r = rolo.getBoundingClientRect(), x = b.getBoundingClientRect();
  if (x.left < r.left || x.right > r.right) rolo.scrollBy({ left: x.left - r.left - (r.width - x.width) / 2, behavior: 'smooth' });
}

function sincronizarControles() {
  // duas lojas na frase ("no Tenda e no Savegnago") não cabem no filtro: nenhum botão fica marcado
  segMercado.escolher(Array.isArray(st.dita) ? null : st.dita ?? st.mercado, { animar: false });
  for (const b of $$('#chips-grupo .chip')) b.setAttribute('aria-pressed', String(b.dataset.grupo === st.grupo));
  for (const b of $$('#chips-cidade .chip')) b.setAttribute('aria-pressed', String(b.dataset.cidade === st.cidade));
  pintarOrdem();
  if (document.activeElement !== campo) campo.value = st.q;
  form.classList.toggle('com-texto', Boolean(campo.value));
  $('#busca-limpar').hidden = !campo.value;
}

/** As opções de ordem. A primeira é a da casa, a não ser que a busca já diga a dela ("arroz mais barato"). */
function pintarOrdem() {
  const criterio = st.q && st.busca?.consulta === st.q ? st.busca.criterio : null;
  // vendo o que está mais barato em outra loja, "melhores" não faz sentido: sobem as maiores diferenças
  ordemSel.options[0].textContent = st.q ? criterio?.rotulo ?? 'Mais relevantes' : st.cidade === 'outro' ? 'Maior diferença primeiro' : 'Melhores primeiro';
  // na lista da proteína o "por kg" é o quilo da proteína: a ordem pelo quilo da comida só confundiria
  for (const o of ordemSel.options) o.hidden = Boolean(st.q) && (o.value === 'recentes' || o.value === criterio?.ordenar || (o.value === 'unidade' && Boolean(criterio?.nutriente)));
  if (![...ordemSel.options].some((o) => o.value === st.ordem && !o.hidden)) st.ordem = 'melhores';
  ordemSel.value = st.ordem;
}

function aplicarFiltros({ soPintar = false } = {}) {
  gravarEndereco();
  sincronizarControles();
  if (soPintar && st.q && st.busca) pintarBusca();
  else carregar();
  if (window.scrollY > 0) window.scrollTo({ top: 0 });
}

$('#chips-grupo').addEventListener('click', (ev) => {
  const b = ev.target.closest('.chip');
  if (!b || b.disabled) return;
  st.grupo = st.grupo === b.dataset.grupo ? '' : b.dataset.grupo;
  aplicarFiltros({ soPintar: true }); // na busca, o filtro é aplicado no que já veio
});

$('#chips-cidade').addEventListener('click', (ev) => {
  const b = ev.target.closest('.chip');
  if (!b || b.disabled) return;
  st.cidade = st.cidade === b.dataset.cidade ? '' : b.dataset.cidade;
  aplicarFiltros({ soPintar: true });
});

ordemSel.addEventListener('change', () => {
  st.ordem = ordemSel.value;
  aplicarFiltros({ soPintar: Boolean(st.busca?.criterio?.nutriente) }); // só a lista da proteína se ordena aqui mesmo
});

setores.addEventListener('click', (ev) => {
  const b = ev.target.closest('.setor');
  if (!b) return;
  st.setor = st.setor === b.dataset.setor ? '' : b.dataset.setor;
  aplicarFiltros();
});

function buscar(texto) {
  const q = String(texto || '').trim().slice(0, 120);
  const codigo = codigoDe(q);
  if (codigo) { // digitado, colado ou vindo de um leitor ligado ao computador
    campo.value = st.q;
    sincronizarControles();
    leitor.comCodigo(codigo);
    return;
  }
  if (q === st.q && !st.falhou) return;
  Object.assign(st, { q, dita: null, busca: null, toda: false, nova: true });
  campo.value = q;
  aplicarFiltros();
}

form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  buscar(campo.value);
  campo.blur();
});
campo.addEventListener('input', () => {
  form.classList.toggle('com-texto', Boolean(campo.value));
  $('#busca-limpar').hidden = !campo.value;
});
campo.addEventListener('search', () => { if (!campo.value && st.q) buscar(''); });
$('#busca-limpar').addEventListener('click', () => {
  campo.value = '';
  buscar('');
  form.classList.remove('com-texto');
  $('#busca-limpar').hidden = true;
  campo.focus();
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && !$('dialog[open]')) {
    ev.preventDefault();
    campo.focus();
    campo.select();
  } else if (ev.key === 'Escape' && document.activeElement === campo) {
    campo.blur();
  }
});

$('.marca').addEventListener('click', (ev) => {
  ev.preventDefault();
  Object.assign(st, { q: '', mercado: '', dita: null, grupo: '', setor: '', cidade: '', ordem: 'melhores', busca: null, toda: false });
  campo.value = '';
  aplicarFiltros();
});

// janelinhas: abrem logo abaixo do botão que as chamou
function ancorar(pop, botaoDe) {
  pop?.addEventListener('beforetoggle', (ev) => {
    if (ev.newState !== 'open') return;
    const r = botaoDe().getBoundingClientRect();
    const largura = Math.min(380, window.innerWidth - 24);
    const esquerda = Math.max(12, Math.min(window.innerWidth - largura - 12, r.right - largura));
    pop.style.top = `${Math.round(r.bottom + 12)}px`;
    pop.style.left = `${Math.round(esquerda)}px`;
    pop.style.setProperty('--origem', `${Math.round(r.left + r.width / 2 - esquerda)}px -12px`);
  });
}
// ajustes e coleta moram no menu da foto quando há conta: aí abrem embaixo dela
for (const botao of $$('[popovertarget]')) ancorar(document.getElementById(botao.getAttribute('popovertarget')), () => (botao.hidden ? $('#abre-conta') : botao));
// o menu da conta: o botão da foto só ganha o popovertarget depois do login, então não entra no laço acima
ancorar($('#pop-conta'), () => $('#abre-conta'));

// ---------- cabeçalho, pastilhas e corredores ----------

function pintarChips(contagem, cidade) {
  for (const b of $$('#chips-grupo .chip')) b.disabled = !contagem?.[b.dataset.grupo] && st.grupo !== b.dataset.grupo;
  for (const b of $$('#chips-cidade .chip')) b.disabled = !cidade?.[b.dataset.cidade] && st.cidade !== b.dataset.cidade;
}

function pintarSetores(contagem) {
  if (!contagem) {
    setores.replaceChildren();
    return;
  }
  const nos = [];
  for (const [slug, nome] of Object.entries(rotulos.setores)) {
    const n = contagem[slug] || 0;
    if (!n && st.setor !== slug) continue;
    nos.push(h('button', { type: 'button', class: 'setor', 'data-setor': slug, 'aria-pressed': String(st.setor === slug), title: plural(n, 'oferta', 'ofertas') }, nome));
  }
  setores.replaceChildren(...(nos.length > 1 || st.setor ? nos : []));
}

function pintarCabecaOfertas() {
  cabeca.dataset.modo = 'ofertas';
  // no filtro de desconto absurdo, um selo discreto (o meme do crédito social)
  const selo = st.grupo === 'absurdo'
    ? h('img', { class: 'selo-absurdo', src: '/img/desconto-absurdo.png', alt: '+30.000.000 de crédito social', title: 'Desconto absurdo', width: 300, height: 202, decoding: 'async' })
    : null;
  por(cabeca, setores, selo, ordemEl);
}

// o servidor já manda marca e título com a grafia certa; aqui só garante a inicial maiúscula
function tituloDe(t) {
  return String(t || '').replace(/^./, (c) => c.toUpperCase());
}

const COMO_BUSCOU = { ia: 'Entendido pela IA', simples: 'Busca simples' };

function pintarCabecaBusca(r, visiveis) {
  const ia = r.modo === 'ia';
  const texto = entendido(r);
  let extra = null;
  if (r.recusada === 'login') {
    extra = h('button', { type: 'button', class: 'acao-ia', onclick: () => login.entrar(), title: 'Sem entrar, a busca corrige a digitação e reconhece marcas' }, icone('faisca'), 'Entrar para buscar com IA');
  } else if (r.recusada === 'limite') {
    extra = h('span', { class: 'acao-ia', title: `Você já fez as ${r.usoIA?.limite || ''} buscas novas com IA de hoje. Amanhã libera de novo.` }, 'IA: limite de hoje');
  }
  cabeca.dataset.modo = 'busca';
  por(cabeca,
    h('div', { class: 'entendi', 'data-modo': r.criterio?.nutriente ? 'criterio' : r.modo, title: r.nota ?? COMO_BUSCOU[r.modo] }, icone(ia ? 'faisca' : 'lupa'),
      h('p', null, texto || `“${r.consulta}”`), h('span', { class: 'n' }, num(visiveis))),
    extra, ordemEl);
}

// ---------- lista ----------

const guardar = (itens) => { for (const c of itens) st.cartoes.set(c.id, c); };

// cartão de uma lista em janela: sabe a própria posição, porque nem todos estão na página ao mesmo tempo
function cartaoEm(c, indice, total, largura) {
  // na busca, o cartão põe no carrinho sem abrir a ficha
  const el = criarCartao(c, largura, { noCarrinho: st.q ? agente.quantos(c.id) : null });
  el.setAttribute('aria-posinset', String(indice + 1));
  el.setAttribute('aria-setsize', String(total || -1));
  return el;
}

function soltarJanelas() {
  for (const j of janelas) j.destruir();
  janelas = [];
}

function vazio(titulo, texto, acoes = []) {
  return h('div', { class: 'vazio' }, h('h2', null, titulo), texto ? h('p', null, texto) : null, acoes.length ? h('div', { class: 'acoes' }, acoes) : null);
}

function limparFiltros() {
  Object.assign(st, { grupo: '', setor: '', mercado: '', cidade: '' });
  aplicarFiltros();
}

async function carregarOfertas(serie) {
  const r = await api.ofertas({ tipo: tipoAtual(), mercado: st.mercado, grupo: st.grupo, setor: st.setor, cidade: st.cidade, ordem: st.ordem, pagina: 1, tamanho: TAMANHO }, cancelar.signal);
  if (serie !== st.serie) return;
  Object.assign(st, { pagina: 1, temMais: r.temMais, total: r.total });
  st.cartoes.clear();
  pintarCabecaOfertas();
  pintarChips(r.contagem.grupo, r.contagem.cidade);
  pintarSetores(r.contagem.setor);
  soltarJanelas();
  const grade = h('div', r.itens.length ? { class: 'grade janela', role: 'feed', 'aria-label': 'Ofertas', 'aria-busy': 'false' } : { class: 'grade' });
  lista.replaceChildren(grade);
  if (!r.itens.length) {
    const coletando = !resumo().produtos || st.dados.fontes.some((f) => f.tipo === tipoAtual() && f.coleta?.status === 'coletando');
    grade.append(st.grupo || st.setor || st.mercado || st.cidade
      ? vazio('Nenhuma oferta com esses filtros', diz('tenteOutra'), [h('button', { type: 'button', class: 'botao', onclick: limparFiltros }, 'Limpar filtros')])
      : vazio(coletando ? 'A primeira coleta está em andamento' : 'Nenhuma oferta por aqui ainda',
        coletando ? diz('visitando') : 'Abra o anel de coleta, no alto, para buscar os preços de hoje.'));
    pintarFim();
    return;
  }
  guardar(r.itens);
  st.ritmo = marcarLargos(r.itens);
  janelas = [criarJanela(grade, { criar: (c, i, w) => cartaoEm(c, i, st.total, w), largura: (c) => (c.largo ? 2 : 1) })];
  janelas[0].definir(r.itens);
  pintarFim();
  // a primeira página pode já terminar dentro da folga: o observador não avisa de novo, então confere aqui
  requestAnimationFrame(() => { if (serie === st.serie && pertoDoFim()) maisOfertas(); });
}

async function maisOfertas() {
  if (st.q || !st.temMais || st.carregando) return;
  st.carregando = true;
  const serie = st.serie;
  $('.grade.janela', lista)?.setAttribute('aria-busy', 'true');
  try {
    const r = await api.ofertas({ tipo: tipoAtual(), mercado: st.mercado, grupo: st.grupo, setor: st.setor, cidade: st.cidade, ordem: st.ordem, pagina: st.pagina + 1, tamanho: TAMANHO }, cancelar?.signal);
    if (serie !== st.serie) return;
    st.pagina++;
    st.temMais = r.temMais;
    guardar(r.itens);
    st.ritmo = marcarLargos(r.itens, st.ritmo || undefined);
    janelas[0]?.acrescentar(r.itens);
  } catch (e) {
    if (e.name !== 'AbortError') st.temMais = false;
  } finally {
    st.carregando = false;
    if (serie === st.serie) {
      $('.grade.janela', lista)?.setAttribute('aria-busy', 'false');
      pintarFim();
      requestAnimationFrame(() => { if (pertoDoFim()) maisOfertas(); });
    }
  }
}

function pintarFim() {
  if (st.q) fim.textContent = st.busca?.nota || '';
  else if (st.temMais) fim.textContent = 'Carregando mais ofertas…';
  else fim.textContent = st.total > TAMANHO ? `Fim da lista: ${plural(st.total, 'oferta', 'ofertas')}.` : '';
}

// a próxima página é pedida com folga, bem antes de o fim aparecer (a rolagem rápida anda uns 4.000 px por segundo)
const FOLGA_DO_FIM = 2600;
const pertoDoFim = () => fim.getBoundingClientRect().top < window.innerHeight + FOLGA_DO_FIM;
new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) maisOfertas(); }, { rootMargin: `0px 0px ${FOLGA_DO_FIM}px 0px` }).observe(fim);

// ---------- busca ----------

// a busca já vem do servidor na ordem pedida; aqui se ordena a lista da proteína, e o desconto pelo tamanho dele
const ORDENADORES = {
  preco: (a, b) => a.preco - b.preco,
  // primeiro o que o mercado anuncia: quem só ficou barato sem avisar não tem selo no cartão
  desconto: (a, b) => Number(b.emOferta) - Number(a.emOferta) || (b.descReal ?? b.descAnunciado ?? 0) - (a.descReal ?? a.descAnunciado ?? 0),
};

async function carregarBusca(serie) {
  const ordem = st.ordem === 'melhores' ? '' : st.ordem;
  const r = await api.busca({ tipo: tipoAtual(), q: st.q, mercado: lojaPedida(), ordem, nova: st.nova ? 1 : '' }, cancelar.signal);
  if (serie !== st.serie) return;
  const antes = `${st.ordem} ${st.dita}`;
  // "proteína mais barata" já diz a ordem: "Menor preço", escolhido na busca anterior, passaria por cima dela
  if (st.nova && r.criterio?.rotulo) st.ordem = 'melhores';
  // a loja da frase vale no lugar da do filtro, e só para esta busca
  const loja = r.criterio?.mercado;
  st.dita = loja && loja !== st.mercado ? loja : null;
  if (st.dita) st.mercado = '';
  const { nova } = st;
  Object.assign(st, { busca: r, temMais: false, nova: false });
  if (`${st.ordem} ${st.dita}` !== antes) {
    gravarEndereco();
    sincronizarControles();
  }
  if (nova) mostrarLoja();
  pintarOrdem();
  if (r.ia) {
    st.dados.ia = r.ia;
    pintarIa();
  }
  pintarBusca();
}

// Na busca os filtros valem sobre o que já veio do servidor (o veredito e a comparação entre lojas).
const passaGrupo = (c) => !st.grupo || (st.grupo === 'reduflacao' ? Boolean(c.reduflacao) : st.grupo === 'absurdo' ? c.emOferta && Boolean(c.absurdez) : c.emOferta && c.grupo === st.grupo);
const passaCidade = (c) => !st.cidade || (st.cidade === 'menor' ? c.cidade === 1 : c.cidade === -1);

function pintarBusca() {
  const r = st.busca;
  st.cartoes.clear();
  const todos = r.grupos.flatMap((g) => g.itens);
  // cada contagem considera o outro filtro, não o próprio (igual à lista de ofertas)
  const contagem = { real: 0, parcial: 0, falsa: 0, conferindo: 0, reduflacao: 0 };
  const cidade = { menor: 0, outro: 0 };
  for (const c of todos) {
    if (passaCidade(c)) {
      if (c.emOferta && contagem[c.grupo] != null) contagem[c.grupo]++;
      if (c.reduflacao) contagem.reduflacao++;
    }
    if (passaGrupo(c)) {
      if (c.cidade === 1) cidade.menor++;
      else if (c.cidade === -1) cidade.outro++;
    }
  }
  pintarChips(contagem, cidade);
  pintarSetores(null);
  const ordenar = r.ordem === st.ordem && st.ordem !== 'desconto' ? null : ORDENADORES[st.ordem];

  // cada grupo vira um título e uma ou mais listas (uma por faixa, quando a busca é por marca)
  const blocos = [];
  let visiveis = 0;
  for (const g of r.grupos) {
    const itens = g.itens.filter((c) => passaGrupo(c) && passaCidade(c));
    if (!itens.length) continue;
    visiveis += itens.length;
    let partes;
    if (ordenar) partes = [{ itens: [...itens].sort(ordenar) }];
    else if (g.marca) {
      // primeiro a marca pedida, depois as outras do mesmo tipo, por fim o resto da marca
      const nomes = { 1: tituloDe(g.marca), 2: 'Outras marcas', 3: `Mais da ${tituloDe(g.marca)}` };
      partes = [1, 2, 3].map((faixa) => ({ titulo: nomes[faixa], itens: itens.filter((c) => (c.faixa || 2) === faixa) })).filter((p) => p.itens.length);
    } else partes = [{ itens }];
    const filtrando = st.grupo || st.cidade;
    const detalhe = g.total > g.itens.length && !filtrando ? `${num(itens.length)} de ${num(g.total)}` : num(itens.length);
    blocos.push({ titulo: tituloDe(g.titulo), detalhe, partes });
  }
  pintarCabecaBusca(r, visiveis);
  pintarFim();
  soltarJanelas();

  if (!blocos.length) {
    const semFiltros = () => { Object.assign(st, { grupo: '', cidade: '' }); aplicarFiltros({ soPintar: true }); };
    const loja = st.dita ?? st.mercado;
    lista.replaceChildren(h('div', { class: 'grade' }, todos.length
      ? vazio('Nada com esse filtro', `A busca achou ${plural(todos.length, 'produto', 'produtos')}, mas nenhum passa nos filtros escolhidos.`, [h('button', { type: 'button', class: 'botao', onclick: semFiltros }, 'Ver todos')])
      : vazio(`Nada encontrado para “${r.consulta}”`, loja ? `Nenhum produto assim ${Array.isArray(loja) ? 'nessas lojas' : noMercado(loja)}. Tente em toda a cidade.` : 'Tente outra palavra, a marca ou o tipo do produto.',
        loja ? [h('button', { type: 'button', class: 'botao', onclick: () => { Object.assign(st, { mercado: '', dita: null, toda: true }); aplicarFiltros(); } }, 'Buscar em toda a cidade')] : [])));
    return;
  }

  // primeiro tudo vai para a página (títulos e listas vazias, já com a altura certa); só então as
  // listas montam as fileiras que estão perto da tela
  const nos = [];
  const listas = [];
  for (const b of blocos) {
    nos.push(h('div', { class: 'grupo-titulo' }, h('h2', null, b.titulo), h('span', null, b.detalhe)));
    for (const p of b.partes) {
      if (p.titulo) nos.push(h('h3', { class: 'faixa-titulo' }, p.titulo));
      const grade = h('div', { class: 'grade janela', role: 'feed', 'aria-label': p.titulo ? `${b.titulo}: ${p.titulo}` : b.titulo });
      nos.push(grade);
      listas.push([grade, p.itens]);
    }
  }
  lista.replaceChildren(...nos);
  janelas = listas.map(([grade, itens]) => {
    guardar(itens);
    // na lista por preço da proteína todos os cartões são iguais: compara-se um número só
    if (!r.criterio?.nutriente) marcarLargos(itens);
    const j = criarJanela(grade, { criar: (c, i, w) => cartaoEm(c, i, itens.length, w), largura: (c) => (c.largo ? 2 : 1) });
    j.definir(itens);
    return j;
  });
}

// ---------- carregar ----------

async function carregar() {
  const serie = ++st.serie;
  cancelar?.abort();
  cancelar = new AbortController();
  Object.assign(st, { carregando: false, falhou: false });
  form.classList.toggle('pensando', Boolean(st.q));
  lista.classList.add('trocando');
  try {
    if (st.q) await carregarBusca(serie);
    else await carregarOfertas(serie);
  } catch (e) {
    if (e.name === 'AbortError' || serie !== st.serie) return;
    console.error('Lupa, ao carregar a lista:', e);
    st.falhou = true;
    soltarJanelas();
    if (st.q) por(cabeca, ordemEl); // a frase que estava ali é da busca anterior
    lista.replaceChildren(h('div', { class: 'grade' }, vazio('Não deu para carregar', e.message, [h('button', { type: 'button', class: 'botao', onclick: carregar }, 'Tentar de novo')])));
    fim.textContent = '';
  } finally {
    if (serie === st.serie) { lista.classList.remove('trocando'); form.classList.remove('pensando'); }
  }
}

// ---------- ficha ----------

let fechando = false; // a ficha fechou, e o navegador está voltando à entrada da lista

const ficha = criarFicha({
  estado: () => st.dados,
  aoAdicionar: (p) => agente.adicionarProduto(p),
  noCarrinho: (p) => agente.quantos(`${p.fonte}-${p.item}`),
  // sem voltar no histórico: a entrada anterior pode ser do outro modo, e trocar de modo fecha o carrinho
  aoVerCarrinho: () => { ficha.fechar({ avisar: false }); gravarEndereco(); agente.abrir(); },
  aoFechar: () => {
    const n = history.state?.n ?? 0;
    if (!n) { gravarEndereco(); return; }
    fechando = true;
    history.go(-Math.min(n, history.length - 1)); // todas as fichas empilhadas, de uma vez
  },
  aoTrocar: (fonte, item) => abrirProduto(`${fonte}-${item}`, { noLugar: true }),
  aoAbrir: (c, em) => abrirProduto(`${c.fonte}-${c.item}`, { em, previa: c.visto ? c : null }),
  aoVoltar: () => {
    if (!history.state?.volta) return false;
    history.back();
    return true;
  },
  aoTrocarLoja: (p) => leitor.trocarLoja(p),
  aoEscanear: () => leitor.abrir(),
});

const agente = criarAgente({
  estado: () => st.dados,
  abrirProduto: (fonte, item, previa) => {
    if (previa) st.cartoes.set(previa.id, previa);
    abrirProduto(`${fonte}-${item}`);
  },
  entrar: () => login.entrar(),
  aoMudar: () => {
    for (const b of $$('button.mais', lista)) pintarMais(b, agente.quantos(b.dataset.mais));
  },
});

/**
 * Abre a ficha de um produto. No histórico do navegador, cada uma guarda quantas fichas há entre a lista e ela (n) e
 * se há um produto logo abaixo (volta).
 * @param {object} [o]
 * @param {boolean} [o.empurrar] false: o endereço já é o dela
 * @param {boolean} [o.noLugar] troca o produto da ficha aberta, sem entrada nova
 * @param {string} [o.em] a loja em que a pessoa está, com o produto na mão
 */
function abrirProduto(id, { empurrar = true, noLugar = false, em = '', previa = st.cartoes.get(id) ?? null } = {}) {
  const [fonte, item] = String(id).split('-').map(Number);
  if (!fonte || !item) return;
  if (em !== OUTRA && !rotulos.mercados[em]) em = '';
  if (noLugar) history.replaceState(history.state, '', endereco({ p: id, em }));
  else if (empurrar) history.pushState({ n: (history.state?.n ?? 0) + 1, volta: ficha.aberta }, '', endereco({ p: id, em }));
  ficha.abrir(fonte, item, previa, { em, volta: history.state?.volta });
}

const leitor = criarLeitor({
  estado: () => st.dados,
  aoAchar: ({ em, produto, trocou }) => {
    const tipo = rotulos.tipos[em] ?? rotulos.tipos[produto.mercado];
    if (tipo !== tipoAtual()) { // entrou na farmácia: a busca e o carrinho passam a ser os dela
      const aberta = ficha.aberta && [history.state, '', location.href];
      mudarModo(tipo);
      if (aberta) history.replaceState(...aberta); // a entrada do produto anterior continua sendo dele
    }
    abrirProduto(produto.id, { em, previa: produto, noLugar: trocou });
  },
  aoProcurar: () => {
    ficha.fechar();
    campo.focus();
  },
});
$('#busca-codigo').addEventListener('click', () => leitor.abrir());

lista.addEventListener('click', (ev) => {
  const mais = ev.target.closest('button.mais');
  if (mais) {
    agente.adicionarProduto(st.cartoes.get(mais.dataset.mais));
    return;
  }
  const a = ev.target.closest('a.abre');
  if (!a || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
  ev.preventDefault();
  abrirProduto(`${a.dataset.fonte}-${a.dataset.item}`);
});

window.addEventListener('popstate', () => {
  const antes = { q: st.q, mercado: st.mercado, toda: st.toda, grupo: st.grupo, setor: st.setor, cidade: st.cidade, ordem: st.ordem };
  const tipoAntes = tipoAtual();
  const { p, em } = lerEndereco();
  leitor.fechar();
  if (fechando) {
    // vale a lista que está à vista, mesmo que a entrada seja de antes de trocar de modo ou o link direto do produto
    fechando = false;
    definirTipo(tipoAntes);
    Object.assign(st, antes);
    gravarEndereco();
    return;
  }
  if (tipoAntes !== tipoAtual()) { agente.fechar(); aplicarModo(); }
  if (p) abrirProduto(p, { empurrar: false, em });
  else ficha.fechar({ avisar: false });
  if (tipoAntes !== tipoAtual() || Object.keys(antes).some((k) => antes[k] !== st[k])) {
    sincronizarControles();
    carregar();
  }
});

// ---------- estado do servidor ----------

/** Os números do modo atual (produtos, ofertas, dias de histórico, última coleta). */
const resumo = (dados = st.dados) => dados.resumos[tipoAtual()];

const paineis = criarPaineis({
  estado: () => st.dados,
  aoMudar: (novo) => {
    const outraPraca = novo.praca.slug !== st.dados.praca.slug || novo.fontes.map((f) => f.id).join() !== st.dados.fontes.map((f) => f.id).join();
    receberEstado(novo);
    if (outraPraca) {
      Object.assign(st, { setor: '', grupo: '', cidade: '', busca: null });
      aplicarFiltros();
    }
    vigiarColeta();
  },
});

function pintarIa() {
  const ia = st.dados.ia || {};
  const nota = $('#ia-nota');
  const conta = st.dados.conta;
  if (conta?.publico) {
    nota.textContent = conta.usuario
      ? `Ligada (${ia.modelo}). Cada busca nova faz uma chamada à IA para entender o que você quis dizer; as que alguém já fez saem do banco, de graça (${plural(ia.salvas || 0, 'busca guardada', 'buscas guardadas')}).`
      : 'Entre com o Google para a IA entender o que você quis dizer. Sem entrar, a busca corrige a digitação e reconhece marcas, e as buscas que alguém já fez saem pela IA do mesmo jeito.';
    return;
  }
  if (ia.ligada === false) {
    nota.replaceChildren(`Desligada: ${ia.motivo || 'sem credencial'}. A busca funciona no modo simples. Para ligar, rode `, h('code', null, 'ant auth login'), ' ou ponha ', h('code', null, 'ANTHROPIC_API_KEY'), ' no arquivo ', h('code', null, '.env'), ' da Lupa e reinicie o servidor.');
  } else {
    nota.textContent = `${ia.ligada ? 'Ligada' : 'Pronta'} (${ia.modelo}). Cada busca nova faz uma chamada à IA para entender o que você quis dizer; as repetidas saem da memória local (${plural(ia.salvas || 0, 'busca guardada', 'buscas guardadas')}).`;
  }
}

function pintarConta(conta) {
  const botao = $('#abre-conta');
  const pop = $('#pop-conta');
  botao.hidden = !conta?.publico || !login.disponivel();
  const u = botao.hidden ? null : login.usuario();
  // com a foto no canto, os botões de ajustes e da coleta passam para o menu dela
  $('#abre-ajustes').hidden = Boolean(u);
  $('#abre-coleta').hidden = Boolean(u);
  if (botao.hidden) return;
  const foto = $('#conta-foto');
  botao.toggleAttribute('data-logado', Boolean(u));
  $('#conta-icone').style.display = u && u.foto ? 'none' : '';
  foto.hidden = !(u && u.foto);
  if (u?.foto && foto.src !== u.foto) foto.src = u.foto;
  if (!u) {
    botao.removeAttribute('popovertarget');
    botao.setAttribute('aria-label', 'Entrar com o Google para usar a busca com IA');
    botao.onclick = () => login.entrar();
    return;
  }
  botao.onclick = null;
  botao.setAttribute('popovertarget', 'pop-conta');
  botao.setAttribute('aria-label', `Conta: ${u.nome || u.email}`);
  const ia = conta.ia || {};
  const abrir = (id) => () => { pop.hidePopover?.(); document.getElementById(id).showPopover?.(); };
  por($('#conta-corpo'),
    h('div', { class: 'conta-cabeca' },
      u.foto ? h('img', { src: u.foto, alt: '', referrerpolicy: 'no-referrer' }) : null,
      h('div', null, h('b', null, u.nome || 'Você'), h('small', null, u.email || ''))),
    h('p', { class: 'pop-nota' }, ia.ilimitada
      ? 'Dono da Lupa: busca com IA sem limite, e dá para trocar loja e mandar coletar.'
      : `Buscas novas com IA hoje: ${ia.usados || 0} de ${ia.limite}. Buscas que alguém já fez não contam.`),
    h('div', { class: 'conta-menu' },
      h('button', { type: 'button', onclick: abrir('pop-ajustes') }, icone('ajustes'), 'Ajustes'),
      h('button', { type: 'button', onclick: abrir('pop-coleta') }, icone('relogio'), 'Coleta de preços')),
    h('button', { type: 'button', class: 'botao', onclick: () => { login.sair(); pop.hidePopover?.(); location.reload(); } }, 'Sair'));
}

function receberEstado(dados) {
  st.dados = dados;
  Object.assign(rotulos, dados.rotulos);
  $('#praca-nome').textContent = dados.praca.nome;
  $('#faixa-demo').hidden = !dados.demo;
  // cidade sem farmácia acompanhada: a tela é só de mercado, como antes
  const tipos = new Set(dados.fontes.map((f) => f.tipo));
  $('#seg-modo').hidden = tipos.size < 2;
  if (!tipos.has(tipoAtual())) definirTipo('mercado');
  if (st.mercado && !dados.fontes.some((f) => f.mercado === st.mercado && f.tipo === tipoAtual())) st.mercado = '';
  aplicarModo();
  pintarIa();
  pintarConta(dados.conta);
}

let relogio = 0;
function vigiarColeta() {
  clearTimeout(relogio);
  const coletando = st.dados?.coletando;
  relogio = setTimeout(async () => {
    if (document.hidden) return vigiarColeta();
    try {
      const antes = st.dados;
      const novo = await api.estado();
      receberEstado(novo);
      const acabou = antes.coletando && !novo.coletando;
      const chegou = !st.q && !lista.querySelector('.cartao') && resumo(novo).ofertas > 0;
      const virou = antes.hoje !== novo.hoje || resumo(antes).ultima !== resumo(novo).ultima;
      if (acabou) aviso('Coleta concluída: preços de hoje atualizados.');
      if ((acabou || chegou || virou) && !ficha.aberta && window.scrollY < 200) carregar();
    } catch { /* servidor fora do ar: tenta de novo no próximo ciclo */ }
    vigiarColeta();
  }, coletando ? 3000 : 120000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) vigiarColeta(); });

// botão de voltar ao topo: aparece quando o cabeçalho da lista já ficou bem para trás (sem ouvir a rolagem)
const sobe = $('#sobe');
new IntersectionObserver(([e]) => { sobe.hidden = e.isIntersecting; }, { rootMargin: '900px 0px 0px 0px' }).observe(cabeca);
sobe.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

// ---------- partida ----------

async function iniciar() {
  const fundo = criarFundo($('#fundo'), $('#borda-topo'));
  fundo.pintar();
  const vidro = iniciarVidro(fundo);
  window.lupa = { st, vidro, get janela() { return janelas[0] ?? null; }, get janelas() { return janelas; } }; // para inspeção no console

  const { p: produtoAberto, em } = lerEndereco(true);
  aplicarModo();
  try {
    const dados = await api.estado();
    // link direto de um produto: o modo é o da loja dele, ou o da loja em que a pessoa está
    const dono = produtoAberto && dados.fontes.find((f) => f.id === Number(produtoAberto.split('-')[0]));
    if (dono) definirTipo(dados.rotulos.tipos[em] ?? dono.tipo);
    receberEstado(dados);
  } catch (e) {
    console.error('Lupa, ao abrir:', e);
    lista.replaceChildren(h('div', { class: 'grade' }, vazio('A Lupa não conseguiu falar com o servidor', e.message, [h('button', { type: 'button', class: 'botao', onclick: () => location.reload() }, 'Tentar de novo')])));
    return;
  }
  if (!produtoAberto) gravarEndereco(); // o modo lembrado da última visita aparece no endereço
  sincronizarControles();
  await carregar();
  if (produtoAberto) abrirProduto(produtoAberto, { empurrar: false, em });
  vigiarColeta();
}

iniciar();
