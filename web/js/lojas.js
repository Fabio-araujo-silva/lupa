// Lupa: as duas janelinhas da barra: cidade e lojas, e a situação da coleta.

import { $, h, por, num, plural, diaCurto, diaComAno, quando, aviso, rotulos, doMercado } from './util.js';
import { api } from './api.js';
import { diz, tipoAtual } from './modo.js';

// site público: só o dono troca loja e cidade ou manda coletar; os outros só olham
const soOlhar = (est) => Boolean(est.conta?.publico && !est.conta.admin);

// as janelinhas só falam das lojas do modo aberto
const fontesDoModo = (est) => est.fontes.filter((f) => f.tipo === tipoAtual());

const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function criarPaineis({ estado, aoMudar }) {
  const popPraca = $('#pop-praca');
  const corpoPraca = $('#praca-corpo');
  const popColeta = $('#pop-coleta');
  const corpoColeta = $('#coleta-corpo');
  const anel = $('#anel-coleta');
  const botaoColeta = $('#abre-coleta');

  // ---------- cidade e lojas ----------

  async function trocar(corpo, mensagem) {
    try {
      const novo = await api.praca(corpo);
      if (mensagem) aviso(mensagem, 7000);
      aoMudar(novo);
      return true;
    } catch (e) {
      aviso(e.message);
      return false;
    }
  }

  function linhaDaFonte(f, lojas, demo) {
    const opcoes = (lojas || []).filter((l) => l.mercado === f.mercado);
    const linha = h('div', { class: 'loja-linha' },
      h('span', { class: 'mercado' }, h('i', { class: 'ponto', 'data-mercado': f.mercado }), f.mercadoNome),
      h('small', null, f.loja || ''));
    if (opcoes.length > 1) {
      const sel = h('select', { 'aria-label': `Loja ${doMercado(f.mercado)}`, disabled: demo },
        opcoes.map((l) => {
          const o = h('option', { value: l.ref }, l.endereco ? `${l.nome} · ${l.endereco}` : l.nome);
          o.selected = l.ref === f.ref;
          return o;
        }));
      sel.addEventListener('change', async () => {
        sel.disabled = true;
        const nome = sel.selectedOptions[0]?.textContent || '';
        const ok = await trocar({ mercado: f.mercado, ref: sel.value }, `Agora acompanhando ${nome}. O histórico de preço dessa loja começa na próxima coleta.`);
        if (!ok) sel.disabled = false;
      });
      linha.append(sel);
    }
    return linha;
  }

  async function montarPraca() {
    const est = estado();
    if (!est) return;
    const visitante = soOlhar(est);
    const demo = est.demo || visitante;
    const fontes = fontesDoModo(est);
    const lista = h('div', { class: 'lojas' }, fontes.map((f) => linhaDaFonte(f, null, demo)));
    const faltam = Object.keys(rotulos.mercados).filter((m) => rotulos.tipos[m] === tipoAtual() && !fontes.some((f) => f.mercado === m));
    const filtro = h('input', { class: 'campo', type: 'search', placeholder: 'Procurar cidade', 'aria-label': 'Procurar cidade', disabled: demo });
    const cidades = h('div', { class: 'cidades' }, h('div', { class: 'esqueleto', style: { height: '96px' } }));
    por(corpoPraca, 
      h('h2', { class: 'pop-titulo' }, diz('lojasEm', est.praca.nome)),
      h('p', { class: 'pop-nota' }, diz('umaDeCada')),
      lista,
      faltam.length ? h('p', { class: 'pop-nota', style: { 'margin-top': '8px' } }, `Sem loja on-line aqui: ${faltam.map((m) => rotulos.mercados[m]).join(', ')}.`) : null,
      h('h2', { class: 'pop-titulo' }, 'Outra cidade'),
      demo ? h('p', { class: 'pop-nota' }, visitante
        ? 'A Lupa pública acompanha estas lojas de São Carlos. Quem quiser outra cidade pode rodar a Lupa no próprio computador (o código é aberto).'
        : 'Na demonstração a cidade e as lojas são fixas.') : h('p', { class: 'pop-nota' }, diz('outraCidade')),
      demo ? null : filtro, demo ? null : cidades,
    );
    if (demo) return;

    const [lojas, lugares] = await Promise.all([api.lojas().catch(() => null), api.cidades().catch(() => null)]);
    if (estado() !== est && estado()?.praca.slug !== est.praca.slug) return;
    if (lojas) lista.replaceChildren(...fontes.map((f) => linhaDaFonte(f, lojas.lojas, demo)));
    if (!lugares) {
      cidades.replaceChildren(h('p', { class: 'pop-nota' }, 'Não consegui carregar a lista de cidades.'));
      return;
    }
    const desenhar = () => {
      const q = semAcento(filtro.value.trim());
      const achadas = lugares.cidades.filter((c) => !q || semAcento(c.nome).includes(q));
      cidades.replaceChildren(...(achadas.length ? achadas.map((c) => h('button', {
        type: 'button', class: 'cidade-op', disabled: demo, 'aria-current': c.slug === lugares.atual ? 'true' : null,
        onclick: async () => {
          if (c.slug === lugares.atual) return;
          popPraca.hidePopover?.();
          await trocar({ cidade: c.nome }, `Passei a acompanhar ${c.nome}. A primeira coleta leva cerca de meia hora e o histórico de lá começa hoje.`);
        },
      }, h('span', null, `${c.nome}${c.uf ? `, ${c.uf}` : ''}`),
      h('small', null, c.mercados.map((m) => h('i', { class: 'ponto', 'data-mercado': m, title: rotulos.mercados[m] || m, style: { 'margin-left': '4px' } })), ` ${plural(c.lojas, 'loja', 'lojas')}`)))
        : [h('p', { class: 'pop-nota' }, 'Nenhuma cidade com esse nome entre as que os mercados atendem.')]));
    };
    filtro.addEventListener('input', desenhar);
    desenhar();
  }

  popPraca.addEventListener('toggle', (ev) => { if (ev.newState === 'open') montarPraca(); });

  // ---------- coleta ----------

  function situacao(f, est) {
    const c = f.coleta;
    if (c?.status === 'coletando') return { texto: `${c.etapa || 'Coletando'} · ${Math.round((c.feito / Math.max(1, c.total)) * 100)}% · ${num(c.produtos)} produtos`, p: c.feito / Math.max(1, c.total) };
    if (c?.status === 'falhou') return { texto: 'A última coleta falhou; a Lupa tenta de novo sozinha.' };
    if (!f.ultimaColeta) return { texto: 'Ainda não coletado.' };
    const parcial = f.ultimaCompleta !== f.ultimaColeta ? ' (incompleta)' : '';
    return { texto: `Última coleta ${quando(f.ultimaColeta, est.hoje)}${parcial}` };
  }

  function montarColeta() {
    const est = estado();
    if (!est) return;
    const r = est.resumos[tipoAtual()];
    const botao = h('button', {
      type: 'button', class: 'botao', disabled: est.demo || est.coletando || soOlhar(est),
      onclick: async () => {
        botao.disabled = true;
        try {
          aoMudar(await api.coletar({ forcar: true, tipo: tipoAtual() }));
          aviso('Coleta iniciada. Dá para continuar usando enquanto ela roda.');
        } catch (e) {
          aviso(e.message);
          botao.disabled = false;
        }
      },
    }, est.coletando ? 'Coletando…' : 'Coletar agora');
    por(corpoColeta, 
      h('h2', { class: 'pop-titulo' }, 'Coleta de preços'),
      h('p', { class: 'pop-nota' }, est.demo
        ? 'Demonstração: os preços de hoje são reais, mas o histórico foi simulado para mostrar todos os tipos de veredito. Nada é coletado neste modo.'
        : est.conta?.publico
          ? `Todo dia de manhã a Lupa visita ${diz('sites')} sozinha e guarda o preço de cada produto. É desse histórico que saem os vereditos.`
          : `Uma vez por dia, enquanto este servidor estiver ligado, a Lupa visita ${diz('sites')} e guarda o preço de cada produto. É desse histórico que saem os vereditos.`),
      h('div', null, fontesDoModo(est).map((f) => {
        const sit = situacao(f, est);
        return h('div', { class: 'coleta-linha' },
          h('i', { class: 'ponto', 'data-mercado': f.mercado }),
          h('b', null, f.mercadoNome),
          h('span', null),
          h('small', null, sit.texto),
          sit.p != null ? h('div', { class: 'trilho' }, h('i', { style: { '--p': sit.p.toFixed(3) } })) : null);
      })),
      h('p', { class: 'pop-nota', style: { 'margin-top': '10px' } },
        `${num(r.produtos)} produtos acompanhados · ${plural(r.diasDeHistorico, 'dia', 'dias')} de histórico${r.inicio ? ` (desde ${r.inicio.slice(0, 4) === est.hoje.slice(0, 4) ? diaCurto(r.inicio) : diaComAno(r.inicio)})` : ''}.`),
      est.conta?.bancoCheio ? h('p', { class: 'pop-nota' }, h('b', null, `O banco está ${Math.round(est.conta.bancoCheio * 100)}% cheio.`),
        ' Quando encher, a Lupa para de guardar preços: é hora de um plano maior.') : null,
      est.demo || soOlhar(est) ? null : botao,
    );
  }

  popColeta.addEventListener('toggle', (ev) => { if (ev.newState === 'open') montarColeta(); });

  /** Atualiza o anel da barra e, se a janelinha estiver aberta, o conteúdo dela. */
  function atualizar() {
    const est = estado();
    if (!est) return;
    const fontes = fontesDoModo(est);
    const ativas = fontes.filter((f) => f.coleta?.status === 'coletando');
    let rotulo;
    if (est.demo) {
      anel.dataset.estado = '';
      anel.style.setProperty('--p', '1');
      rotulo = 'Demonstração: histórico simulado';
    } else if (ativas.length) {
      const p = ativas.reduce((sm, f) => sm + f.coleta.feito / Math.max(1, f.coleta.total), 0) / ativas.length;
      anel.dataset.estado = 'coletando';
      anel.style.setProperty('--p', p.toFixed(3));
      rotulo = `Coletando preços: ${Math.round(p * 100)}%`;
    } else if (fontes.some((f) => f.ultimaColeta !== est.hoje)) {
      anel.dataset.estado = 'atrasada';
      anel.style.setProperty('--p', '1');
      rotulo = 'Coleta de preços: ainda não rodou hoje';
    } else {
      anel.dataset.estado = '';
      anel.style.setProperty('--p', '1');
      rotulo = 'Coleta de preços: em dia';
    }
    botaoColeta.setAttribute('aria-label', rotulo);
    botaoColeta.title = rotulo;
    if (popColeta.matches(':popover-open')) montarColeta();
  }

  return { atualizar };
}
