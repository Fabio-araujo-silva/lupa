// Lupa: a tela. Junta as peças: filtros, lista de ofertas, busca, ficha do produto.

import { $, $$, h, por, icone, num, plural, aviso, rotulos, nomeMercado } from './util.js';
import { api, login } from './api.js';
import { criarFundo } from './fundo.js';
import { iniciarVidro, segmentado } from './vidro.js';
import { criarCartao } from './cartao.js';
import { criarJanela, barraFixa } from './janela.js';
import { criarFicha } from './ficha.js';
import { criarPaineis } from './lojas.js';

const TAMANHO = 48;
const GRUPOS = ['real', 'parcial', 'falsa', 'conferindo', 'reduflacao'];
// o mesmo produto nos outros mercados: 'menor' = ninguém vende mais barato, 'outro' = há mais barato
const CIDADES = ['menor', 'outro'];

const st = {
  dados: null,            // /api/estado
  mercado: '', grupo: '', setor: '', cidade: '', ordem: 'melhores', q: '',
  pagina: 0, temMais: false, total: 0, carregando: false, serie: 0,
  busca: null,            // última resposta de /api/busca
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

function lerEndereco() {
  const p = new URLSearchParams(location.search);
  st.q = (p.get('q') || '').trim().slice(0, 120);
  st.mercado = p.get('mercado') || '';
  st.grupo = GRUPOS.includes(p.get('grupo')) ? p.get('grupo') : '';
  st.setor = p.get('setor') || '';
  st.cidade = CIDADES.includes(p.get('cidade')) ? p.get('cidade') : '';
  st.ordem = p.get('ordem') || 'melhores';
  return p.get('p');
}

function endereco(extra = {}) {
  const p = new URLSearchParams();
  const campos = { q: st.q, mercado: st.mercado, grupo: st.grupo, cidade: st.cidade, setor: st.q ? '' : st.setor, ordem: st.ordem === 'melhores' ? '' : st.ordem, ...extra };
  for (const [k, v] of Object.entries(campos)) if (v) p.set(k, v);
  const t = p.toString();
  return t ? `?${t}` : location.pathname;
}

const gravarEndereco = () => history.replaceState(null, '', endereco());

// ---------- controles ----------

const segMercado = segmentado($('#seg-mercado'), (v) => {
  st.mercado = v;
  aplicarFiltros();
});

function sincronizarControles() {
  segMercado.escolher(st.mercado, { silencioso: true, animar: false });
  for (const b of $$('#chips-grupo .chip')) b.setAttribute('aria-pressed', String(b.dataset.grupo === st.grupo));
  // vendo o que está mais barato em outro mercado, "melhores" não faz sentido: sobem as maiores diferenças
  ordemSel.options[0].textContent = st.q ? 'Mais relevantes' : st.cidade === 'outro' ? 'Maior diferença primeiro' : 'Melhores primeiro';
  ordemSel.options[3].hidden = Boolean(st.q);
  if (st.q && st.ordem === 'recentes') st.ordem = 'melhores';
  ordemSel.value = [...ordemSel.options].some((o) => o.value === st.ordem) ? st.ordem : (st.ordem = 'melhores');
  if (document.activeElement !== campo) campo.value = st.q;
  form.classList.toggle('com-texto', Boolean(campo.value));
  $('#busca-limpar').hidden = !campo.value;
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

ordemSel.addEventListener('change', () => {
  st.ordem = ordemSel.value;
  aplicarFiltros({ soPintar: true });
});

setores.addEventListener('click', (ev) => {
  const b = ev.target.closest('.setor');
  if (!b) return;
  st.setor = st.setor === b.dataset.setor ? '' : b.dataset.setor;
  aplicarFiltros();
});

function buscar(texto) {
  const q = String(texto || '').trim().slice(0, 120);
  if (q === st.q) return;
  st.q = q;
  if (!q) st.busca = null;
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
  if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && !$('#ficha').open) {
    ev.preventDefault();
    campo.focus();
    campo.select();
  } else if (ev.key === 'Escape' && document.activeElement === campo) {
    campo.blur();
  }
});

$('.marca').addEventListener('click', (ev) => {
  ev.preventDefault();
  Object.assign(st, { q: '', mercado: '', grupo: '', setor: '', cidade: '', ordem: 'melhores', busca: null });
  campo.value = '';
  aplicarFiltros();
});

// janelinhas: abrem logo abaixo do botão que as chamou
for (const botao of $$('[popovertarget]')) {
  const pop = document.getElementById(botao.getAttribute('popovertarget'));
  pop?.addEventListener('beforetoggle', (ev) => {
    if (ev.newState !== 'open') return;
    const r = botao.getBoundingClientRect();
    const largura = Math.min(380, window.innerWidth - 24);
    const esquerda = Math.max(12, Math.min(window.innerWidth - largura - 12, r.right - largura));
    pop.style.top = `${Math.round(r.bottom + 12)}px`;
    pop.style.left = `${Math.round(esquerda)}px`;
    pop.style.setProperty('--origem', `${Math.round(r.left + r.width / 2 - esquerda)}px -12px`);
  });
}

// ---------- cabeçalho, pastilhas e corredores ----------

function pintarChips(contagem) {
  for (const b of $$('#chips-grupo .chip')) {
    const n = contagem?.[b.dataset.grupo] || 0;
    b.querySelector('.n').textContent = n ? num(n) : '';
    b.disabled = !n && st.grupo !== b.dataset.grupo;
  }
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
    nos.push(h('button', { type: 'button', class: 'setor', 'data-setor': slug, 'aria-pressed': String(st.setor === slug) }, nome, h('span', { class: 'n' }, num(n))));
  }
  setores.replaceChildren(...(nos.length > 1 || st.setor ? nos : []));
}

// Filtro pela comparação entre mercados: duas pastilhas que se excluem.
function pastilhasCidade(contagem) {
  const c = contagem || { menor: 0, outro: 0 };
  if (!c.menor && !c.outro && !st.cidade) return null;
  const mercados = st.dados.fontes.map((f) => nomeMercado(f.mercado));
  const quais = mercados.length > 1 ? `${mercados.slice(0, -1).join(', ')} e ${mercados.at(-1)}` : mercados[0];
  const pastilha = (valor, ic, texto, n, dica) => h('button', {
    type: 'button', class: 'pastilha', 'data-cidade': valor, title: dica,
    'aria-pressed': String(st.cidade === valor), disabled: !n && st.cidade !== valor,
    onclick: () => {
      st.cidade = st.cidade === valor ? '' : valor;
      aplicarFiltros({ soPintar: true });
    },
  }, icone(ic), h('span', null, texto), h('b', { class: 'n' }, num(n)));
  return h('div', { class: 'cidade-filtros', role: 'group', 'aria-label': 'Comparação com os outros mercados' },
    h('span', { class: 'rotulo' }, 'O mesmo produto nos outros mercados:'),
    pastilha('menor', 'medalha', 'Menor preço da cidade', c.menor, `Nenhum outro mercado acompanhado (${quais}) vende o mesmo código de barras por menos.`),
    pastilha('outro', 'troca', 'Mais barato em outro mercado', c.outro, 'O mesmo código de barras custa menos em outro mercado acompanhado, hoje.'));
}

function notaDeHistorico() {
  const r = st.dados.resumo;
  if (st.dados.demo || r.diasDeHistorico >= 14 || !r.produtos) return null;
  const c = r.cidade;
  return h('div', { class: 'nota' }, icone('relogio'), h('p', null,
    h('b', null, `A Lupa acompanha estes preços há ${plural(r.diasDeHistorico, 'dia', 'dias')}. `),
    'O veredito de uma oferta sai da comparação com o preço que o produto costuma ter: preliminar com 5 dias de coleta, firme com 14. Até lá ela aparece como “Conferindo”.',
    c?.comparadas ? [' ', h('b', null, 'O que já dá para conferir hoje'),
      ` é o preço do mesmo produto nos outros mercados: ${plural(c.comparadas, 'oferta tem', 'ofertas têm')} com o que comparar.`] : null));
}

function exemplos() {
  const ia = st.dados.ia?.ligada !== false;
  const termos = ia ? ['nescal', 'bombril', 'coisa pra fazer brigadeiro'] : ['nescal', 'bombril', 'maizena'];
  return h('p', { class: 'exemplos' }, 'Experimente buscar: ', termos.map((t) => h('button', { type: 'button', class: 'exemplo', onclick: () => buscar(t) }, t)));
}

function porMercado(contagem) {
  const partes = [];
  for (const [m, nome] of Object.entries(rotulos.mercados)) {
    if (!st.dados.fontes.some((f) => f.mercado === m)) continue;
    partes.push(h('span', { class: 'mercado' }, h('i', { class: 'ponto', 'data-mercado': m }), `${nome} `, h('b', null, num(contagem?.[m] || 0))));
  }
  return partes;
}

function pintarCabecaOfertas(r) {
  const praca = st.dados.praca;
  const filtros = [];
  if (st.grupo) filtros.push(st.grupo === 'reduflacao' ? 'embalagem encolheu' : rotulos.grupos[st.grupo]?.toLowerCase());
  if (st.cidade) filtros.push(st.cidade === 'menor' ? 'menor preço da cidade' : 'mais barato em outro mercado');
  if (st.setor) filtros.push(rotulos.setores[st.setor]?.toLowerCase());
  const oQue = st.grupo === 'reduflacao' ? plural(r.total, 'produto', 'produtos') : plural(r.total, 'oferta', 'ofertas');
  por(cabeca, 
    h('h1', null, st.mercado ? `Ofertas do ${nomeMercado(st.mercado)} em ${praca.nome}` : `Ofertas em ${praca.nome}`),
    h('p', { class: 'sub' }, h('b', null, oQue), filtros.length ? ` · ${filtros.filter(Boolean).join(' · ')}` : ' anunciadas hoje'),
    h('p', { class: 'sub mercados' }, porMercado(r.contagem.mercado)),
    ordemEl,
    h('div', { class: 'cabeca-linha' }, pastilhasCidade(r.contagem.cidade), exemplos()),
    notaDeHistorico(),
  );
}

// o servidor já manda marca e título com a grafia certa; aqui só garante a inicial maiúscula
function tituloDe(t) {
  return String(t || '').replace(/^./, (c) => c.toUpperCase());
}

function pintarCabecaBusca(r, visiveis, cidade) {
  const praca = st.dados.praca;
  const ia = r.modo === 'ia';
  const estadoIa = r.ia || st.dados.ia || {};
  let rodape;
  let acao = null;
  if (ia) rodape = `Entendido pela IA${r.aoVivo ? ' · busquei agora nos sites dos mercados' : ''}.`;
  else if (r.recusada === 'login') {
    rodape = 'Busca simples: corrige a digitação e reconhece marcas. Para a IA entender buscas como “coisa pra fazer brigadeiro”,';
    acao = h('button', { type: 'button', class: 'acao', onclick: () => login.entrar() }, 'entre com o Google.');
  } else if (r.recusada === 'limite') {
    const u = r.usoIA || {};
    rodape = `Busca simples: você já fez as ${u.limite || ''} buscas novas com IA de hoje (amanhã libera de novo). Buscas que alguém já fez continuam saindo pela IA.`;
  } else {
    const motivo = estadoIa.motivo ? ` (${estadoIa.motivo})` : '';
    rodape = `Modo simples: a IA não está ligada${motivo}. Ele corrige a digitação e reconhece marcas, mas não entende descrições como “coisa pra fazer brigadeiro”.`;
  }
  const texto = (r.entendi || '').replace(/^Busca simples:\s*/i, '').replace(/^./, (c) => c.toUpperCase());
  por(cabeca, 
    h('h1', null, `“${r.consulta}”`),
    h('p', { class: 'sub' }, h('b', null, plural(visiveis, 'produto', 'produtos')), st.mercado ? ` no ${nomeMercado(st.mercado)}` : ` em ${praca.nome}`,
      st.grupo ? ` · só ${st.grupo === 'reduflacao' ? 'embalagem que encolheu' : rotulos.grupos[st.grupo]?.toLowerCase()}` : ' · em oferta ou não',
      st.cidade ? ` · ${st.cidade === 'menor' ? 'menor preço da cidade' : 'mais barato em outro mercado'}` : ''),
    ordemEl,
    pastilhasCidade(cidade),
    r.grupos.length || texto ? h('div', { class: 'entendi', 'data-modo': r.modo }, icone(ia ? 'faisca' : 'lupa'), h('p', null, texto || 'Busca pelas palavras digitadas.', h('small', null, rodape, acao))) : null,
  );
}

// ---------- lista ----------

const guardar = (itens) => { for (const c of itens) st.cartoes.set(c.id, c); };

// cartão de uma lista em janela: sabe a própria posição, porque nem todos estão na página ao mesmo tempo
function cartaoEm(c, indice, total) {
  const el = criarCartao(c);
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
  const r = await api.ofertas({ mercado: st.mercado, grupo: st.grupo, setor: st.setor, cidade: st.cidade, ordem: st.ordem, pagina: 1, tamanho: TAMANHO }, cancelar.signal);
  if (serie !== st.serie) return;
  Object.assign(st, { pagina: 1, temMais: r.temMais, total: r.total });
  st.cartoes.clear();
  pintarCabecaOfertas(r);
  pintarChips(r.contagem.grupo);
  pintarSetores(r.contagem.setor);
  soltarJanelas();
  const grade = h('div', r.itens.length ? { class: 'grade janela', role: 'feed', 'aria-label': 'Ofertas', 'aria-busy': 'false' } : { class: 'grade' });
  lista.replaceChildren(grade);
  if (!r.itens.length) {
    const coletando = st.dados.coletando || !st.dados.resumo.produtos;
    grade.append(st.grupo || st.setor || st.mercado || st.cidade
      ? vazio('Nenhuma oferta com esses filtros', 'Tente outro mercado ou tire um filtro.', [h('button', { type: 'button', class: 'botao', onclick: limparFiltros }, 'Limpar filtros')])
      : vazio(coletando ? 'A primeira coleta está em andamento' : 'Nenhuma oferta por aqui ainda',
        coletando ? 'A Lupa está visitando os sites dos mercados. As ofertas aparecem aqui conforme chegam; a coleta completa leva cerca de meia hora.' : 'Abra o anel de coleta, no alto, para buscar os preços de hoje.'));
    pintarFim();
    return;
  }
  guardar(r.itens);
  janelas = [criarJanela(grade, { criar: (c, i) => cartaoEm(c, i, st.total) })];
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
    const r = await api.ofertas({ mercado: st.mercado, grupo: st.grupo, setor: st.setor, cidade: st.cidade, ordem: st.ordem, pagina: st.pagina + 1, tamanho: TAMANHO }, cancelar?.signal);
    if (serie !== st.serie) return;
    st.pagina++;
    st.temMais = r.temMais;
    guardar(r.itens);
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
  if (st.q) fim.textContent = '';
  else if (st.temMais) fim.textContent = 'Carregando mais ofertas…';
  else fim.textContent = st.total > TAMANHO ? `Fim da lista: ${plural(st.total, 'oferta', 'ofertas')}.` : '';
}

// a próxima página é pedida com folga, bem antes de o fim aparecer (a rolagem rápida anda uns 4.000 px por segundo)
const FOLGA_DO_FIM = 2600;
const pertoDoFim = () => fim.getBoundingClientRect().top < window.innerHeight + FOLGA_DO_FIM;
new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) maisOfertas(); }, { rootMargin: `0px 0px ${FOLGA_DO_FIM}px 0px` }).observe(fim);

// ---------- busca ----------

const ORDENADORES = {
  preco: (a, b) => a.preco - b.preco,
  desconto: (a, b) => (b.descReal ?? b.descAnunciado ?? 0) - (a.descReal ?? a.descAnunciado ?? 0),
};

async function carregarBusca(serie) {
  form.classList.add('pensando');
  let r;
  try {
    r = await api.busca(st.q, st.mercado, cancelar.signal);
  } finally {
    if (serie === st.serie) form.classList.remove('pensando');
  }
  if (serie !== st.serie) return;
  st.busca = r;
  st.temMais = false;
  if (r.ia) {
    st.dados.ia = r.ia;
    pintarIa();
  }
  pintarBusca();
}

// Na busca os filtros valem sobre o que já veio do servidor (o veredito e a comparação entre mercados).
const passaGrupo = (c) => !st.grupo || (st.grupo === 'reduflacao' ? Boolean(c.reduflacao) : c.emOferta && c.grupo === st.grupo);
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
  pintarChips(contagem);
  pintarSetores(null);
  const ordenar = ORDENADORES[st.ordem];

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
    const detalhe = g.total > g.itens.length && !filtrando ? `${num(itens.length)} de ${num(g.total)} produtos` : plural(itens.length, 'produto', 'produtos');
    blocos.push({ titulo: tituloDe(g.titulo), detalhe, partes });
  }
  pintarCabecaBusca(r, visiveis, cidade);
  pintarFim();
  soltarJanelas();

  if (!blocos.length) {
    const semFiltros = () => { Object.assign(st, { grupo: '', cidade: '' }); aplicarFiltros({ soPintar: true }); };
    lista.replaceChildren(h('div', { class: 'grade' }, todos.length
      ? vazio('Nada com esse filtro', `A busca achou ${plural(todos.length, 'produto', 'produtos')}, mas nenhum passa nos filtros escolhidos.`, [h('button', { type: 'button', class: 'botao', onclick: semFiltros }, 'Ver todos')])
      : vazio(`Nada encontrado para “${r.consulta}”`, st.mercado ? `Nenhum produto assim no ${nomeMercado(st.mercado)}. Tente em toda a cidade.` : 'Tente outra palavra, a marca ou o tipo do produto.',
        st.mercado ? [h('button', { type: 'button', class: 'botao', onclick: () => { st.mercado = ''; aplicarFiltros(); } }, 'Buscar em toda a cidade')] : [])));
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
    const j = criarJanela(grade, { criar: (c, i) => cartaoEm(c, i, itens.length) });
    j.definir(itens);
    return j;
  });
}

// ---------- carregar ----------

async function carregar() {
  const serie = ++st.serie;
  cancelar?.abort();
  cancelar = new AbortController();
  st.carregando = false;
  lista.classList.add('trocando');
  try {
    if (st.q) await carregarBusca(serie);
    else await carregarOfertas(serie);
  } catch (e) {
    if (e.name === 'AbortError' || serie !== st.serie) return;
    soltarJanelas();
    lista.replaceChildren(h('div', { class: 'grade' }, vazio('Não deu para carregar', e.message, [h('button', { type: 'button', class: 'botao', onclick: carregar }, 'Tentar de novo')])));
    fim.textContent = '';
  } finally {
    if (serie === st.serie) lista.classList.remove('trocando');
  }
}

// ---------- ficha ----------

const ficha = criarFicha({
  estado: () => st.dados,
  aoFechar: () => {
    if (history.state?.p) history.back();
    else gravarEndereco();
  },
  aoTrocar: (fonte, item) => {
    history.replaceState(history.state?.p ? { p: `${fonte}-${item}` } : null, '', endereco({ p: `${fonte}-${item}` }));
    ficha.abrir(fonte, item, null);
  },
});

function abrirProduto(id, { empurrar = true } = {}) {
  const [fonte, item] = String(id).split('-').map(Number);
  if (!fonte || !item) return;
  if (empurrar) history.pushState({ p: id }, '', endereco({ p: id }));
  ficha.abrir(fonte, item, st.cartoes.get(id) || null);
}

lista.addEventListener('click', (ev) => {
  const a = ev.target.closest('a.abre');
  if (!a || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
  ev.preventDefault();
  abrirProduto(`${a.dataset.fonte}-${a.dataset.item}`);
});

window.addEventListener('popstate', () => {
  const antes = { q: st.q, mercado: st.mercado, grupo: st.grupo, setor: st.setor, cidade: st.cidade, ordem: st.ordem };
  const p = lerEndereco();
  if (p) abrirProduto(p, { empurrar: false });
  else ficha.fechar({ avisar: false });
  if (Object.keys(antes).some((k) => antes[k] !== st[k])) {
    sincronizarControles();
    carregar();
  }
});

// ---------- estado do servidor ----------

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
  if (botao.hidden) return;
  const u = login.usuario();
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
  por($('#conta-corpo'),
    h('div', { class: 'conta-cabeca' },
      u.foto ? h('img', { src: u.foto, alt: '', referrerpolicy: 'no-referrer' }) : null,
      h('div', null, h('b', null, u.nome || 'Você'), h('small', null, u.email || ''))),
    h('p', { class: 'pop-nota' }, ia.ilimitada
      ? 'Dono da Lupa: busca com IA sem limite, e dá para trocar loja e mandar coletar.'
      : `Buscas novas com IA hoje: ${ia.usados || 0} de ${ia.limite}. Buscas que alguém já fez não contam.`),
    h('button', { type: 'button', class: 'botao', onclick: () => { login.sair(); pop.hidePopover?.(); location.reload(); } }, 'Sair'));
}

function receberEstado(dados) {
  st.dados = dados;
  Object.assign(rotulos, dados.rotulos);
  $('#praca-nome').textContent = dados.praca.nome;
  $('#faixa-demo').hidden = !dados.demo;
  document.title = `Lupa · ofertas em ${dados.praca.nome}`;
  // só aparecem no seletor os mercados que têm loja nesta cidade
  for (const b of $$('#seg-mercado button[data-valor]')) {
    if (b.dataset.valor) b.hidden = !dados.fontes.some((f) => f.mercado === b.dataset.valor);
  }
  if (st.mercado && !dados.fontes.some((f) => f.mercado === st.mercado)) st.mercado = '';
  paineis.atualizar();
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
      const chegou = !st.q && !lista.querySelector('.cartao') && novo.resumo.ofertas > 0;
      const virou = antes.hoje !== novo.hoje || antes.resumo.ultima !== novo.resumo.ultima;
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

  const produtoAberto = lerEndereco();
  try {
    receberEstado(await api.estado());
  } catch (e) {
    lista.replaceChildren(h('div', { class: 'grade' }, vazio('A Lupa não conseguiu falar com o servidor', e.message, [h('button', { type: 'button', class: 'botao', onclick: () => location.reload() }, 'Tentar de novo')])));
    return;
  }
  sincronizarControles();
  await carregar();
  if (produtoAberto) abrirProduto(produtoAberto, { empurrar: false });
  vigiarColeta();
}

iniciar();
