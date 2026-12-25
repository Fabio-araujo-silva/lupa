// O coração da Lupa: dado o histórico de preço de um produto numa loja, diz se a "oferta" de
// hoje é desconto de verdade. Funções puras: recebem os períodos de preço e devolvem o veredito.
//
// Um "período" é um intervalo de dias em que preço, preço "de" e a marca de oferta não mudaram:
//   { desde:'2026-11-01', ate:'2026-11-20', preco:9.9, precoDe:12.9|null, anunciada:true|false }

import { diaNum, numDia, diaCurto } from './tempo.js';
import { brl, pct } from './texto.js';

export const LIMITES = {
  banda: 0.03,           // até 3% de diferença conta como "mesmo preço"
  quedaSemAnuncio: 0.05, // queda mínima para virar oferta quando a loja não anuncia
  janela: 90,            // dias de histórico usados como referência
  firme: 14,             // dias de histórico para um veredito firme
  minimo: 5,             // com menos que isso, não dá para julgar
  eterna: 30,            // dias seguidos "em oferta" no mesmo preço = preço normal
  quedaRecente: 21,      // queda sem anúncio só conta como oferta por este tempo
  pico: 30,              // alta de até N dias antes da oferta = "subiu antes de baixar"
  inflado: 0.6,          // desconto real abaixo de 60% do anunciado = inflado
  lacuna: 15,            // buraco maior que isso quebra a sequência
  frescor: 1,            // oferta precisa ter sido vista até N dias antes da última coleta
};

export const GRUPOS = {
  real: 'De verdade',
  parcial: 'Desconto inflado',
  falsa: 'Só no cartaz',
  conferindo: 'Conferindo',
  nenhum: 'Sem oferta',
};

export const ROTULOS = {
  'oferta-real': 'Oferta de verdade',
  baixou: 'Baixou sem anunciar',
  'desconto-inflado': 'Desconto inflado',
  'preco-de-sempre': 'Preço de sempre',
  maquiada: 'Subiu antes de baixar',
  'de-inflado': 'Preço "de" inflado',
  'mais-caro': 'Mais caro que antes',
  'oferta-eterna': 'Oferta eterna',
  'sem-historico': 'Conferindo',
  normal: 'Preço normal',
  subiu: 'Subiu',
};

const igual = (a, b, banda = 0.005) => Math.abs(a - b) <= Math.max(a, b) * banda;

// Mediana ponderada pelo tempo: o preço que valeu na maior parte dos dias.
export function medianaNoTempo(pares /* [preco, dias][] */) {
  const validos = pares.filter(([, d]) => d > 0).sort((a, b) => a[0] - b[0]);
  const total = validos.reduce((s, [, d]) => s + d, 0);
  if (!total) return null;
  let soma = 0;
  for (const [p, d] of validos) {
    soma += d;
    if (soma >= total / 2) return p;
  }
  return validos[validos.length - 1][0];
}

// Preços cobrados numa janela [ini, fim] (em número de dia), recortando os períodos.
function recorte(R, ini, fim, ate = R.length) {
  const pares = [];
  let dias = 0;
  let maior = null;
  let menor = null;
  for (let k = 0; k < ate; k++) {
    const a = Math.max(R[k].d0, ini);
    const b = Math.min(R[k].d1, fim);
    if (b < a) continue;
    const n = b - a + 1;
    pares.push([R[k].preco, n]);
    dias += n;
    if (maior == null || R[k].preco > maior) maior = R[k].preco;
    if (menor == null || R[k].preco < menor) menor = R[k].preco;
  }
  return { pares, dias, maior, menor, ref: medianaNoTempo(pares) };
}

/**
 * @param {Array} periodos períodos de preço do produto na loja, do mais antigo ao mais novo
 * @param {string} hoje dia da última coleta da loja ('AAAA-MM-DD')
 * @param {{limites?:object}} [o]
 */
export function avaliar(periodos, hoje, o = {}) {
  if (!periodos?.length) return null;
  const L = { ...LIMITES, ...o.limites };
  const R = periodos.map((r) => ({ ...r, d0: diaNum(r.desde), d1: diaNum(r.ate) }));
  const H = diaNum(hoje);
  const atual = R[R.length - 1];
  const preco = atual.preco;
  const precoDe = atual.precoDe > preco * 1.005 ? atual.precoDe : null;
  const anunciada = Boolean(atual.anunciada);
  const visto = numDia(atual.d1);
  const fresco = H - atual.d1 <= L.frescor;

  // desde quando custa o preço de hoje
  let iBloco = R.length - 1;
  while (iBloco > 0 && igual(R[iBloco - 1].preco, preco) && R[iBloco].d0 - R[iBloco - 1].d1 <= L.lacuna) iBloco--;
  const inicioPreco = R[iBloco].d0;
  const diasNoPreco = atual.d1 - inicioPreco + 1;

  // desde quando está marcado como oferta
  let iOferta = R.length - 1;
  if (anunciada) while (iOferta > 0 && R[iOferta - 1].anunciada && R[iOferta].d0 - R[iOferta - 1].d1 <= L.lacuna) iOferta--;
  const inicioOferta = anunciada ? R[iOferta].d0 : null;
  const diasEmOferta = anunciada ? atual.d1 - inicioOferta + 1 : 0;

  // o que custava antes do preço de hoje
  const antes = recorte(R, inicioPreco - L.janela, inicioPreco - 1, iBloco);
  let ref = antes.ref;
  let diasHist = antes.dias;

  // preço imediatamente anterior, e desde quando valia
  let pAnt = null;
  let inicioPAnt = null;
  let base = null; // o que custava antes da alta
  if (iBloco > 0) {
    pAnt = R[iBloco - 1].preco;
    let k = iBloco - 1;
    while (k > 0 && igual(R[k - 1].preco, pAnt) && R[k].d0 - R[k - 1].d1 <= L.lacuna) k--;
    inicioPAnt = R[k].d0;
    if (k > 0) base = recorte(R, inicioPAnt - L.janela, inicioPAnt - 1, k);
  }
  const diasPAnt = pAnt != null ? inicioPreco - inicioPAnt : 0;
  // "subiu antes de baixar": alta curta logo antes do preço de hoje
  const houvePico = Boolean(
    base && base.ref && base.dias >= 3 && diasPAnt <= L.pico && pAnt >= base.ref * (1 + L.banda),
  );
  if (houvePico) {
    ref = base.ref;
    diasHist = base.dias + diasPAnt;
  }

  const descAnunciado = precoDe ? 1 - preco / precoDe : null;
  const descReal = ref ? 1 - preco / ref : null;

  // o preço "de" alguma vez foi cobrado? (olhando tudo o que temos, até 90 dias)
  const tudo = recorte(R, H - L.janela, H, R.length);
  const deNuncaCobrado = Boolean(precoDe && tudo.dias >= L.firme && tudo.maior < precoDe * (1 - L.banda));

  // dentro do preço de hoje: o "de" cresceu? a marca de oferta chegou depois?
  let deInicial = null;
  for (let k = iBloco; k < R.length; k++) if (R[k].precoDe > preco * 1.005) { deInicial = R[k].precoDe; break; }
  const deSubiu = Boolean(precoDe && deInicial && precoDe > deInicial * (1 + L.banda));
  const ofertaChegouDepois = anunciada && inicioOferta - inicioPreco >= 2;

  // menor preço em quantos dias?
  // (só conta o trecho acompanhado sem buracos: não dá para afirmar nada sobre dias não vistos)
  let menorEm = 0;
  if (iBloco > 0) {
    let k = iBloco - 1;
    let inicioVisto = inicioPreco;
    while (k >= 0 && R[k].preco >= preco * 0.995 && R[k + 1].d0 - R[k].d1 <= L.lacuna) { inicioVisto = R[k].d0; k--; }
    const parouPorPreco = k >= 0 && R[k + 1].d0 - R[k].d1 <= L.lacuna;
    menorEm = parouPorPreco ? atual.d1 - R[k].d1 : atual.d1 - inicioVisto + 1;
    if (menorEm < L.firme || inicioVisto === inicioPreco) menorEm = 0;
  }

  const f = {
    hoje, visto, fresco, preco, precoDe, anunciada, ref, descAnunciado, descReal,
    diasHist, diasNoPreco, diasEmOferta, menorEm, deNuncaCobrado,
    inicioPreco: numDia(inicioPreco),
    inicioOferta: inicioOferta != null ? numDia(inicioOferta) : null,
    precoAnterior: pAnt,
    inicioPrecoAnterior: inicioPAnt != null ? numDia(inicioPAnt) : null,
    precoAntesDaAlta: houvePico ? base.ref : null,
    deInicial: deSubiu ? deInicial : null,
  };

  const temHistorico = diasHist >= L.minimo && ref != null;
  let codigo;

  if (anunciada && ofertaChegouDepois && !(temHistorico && descReal >= L.banda)) {
    // vimos o mesmo preço ANTES de a loja chamar de oferta
    codigo = 'preco-de-sempre';
  } else if (anunciada && deSubiu && !(temHistorico && descReal >= L.banda)) {
    codigo = 'de-inflado';
  } else if (!temHistorico) {
    if (anunciada && diasEmOferta >= L.eterna && diasNoPreco >= L.eterna) codigo = 'oferta-eterna';
    else codigo = anunciada ? 'sem-historico' : 'normal';
  } else if (descReal <= -L.banda) {
    codigo = anunciada ? 'mais-caro' : diasNoPreco <= L.quedaRecente && descReal <= -L.quedaSemAnuncio ? 'subiu' : 'normal';
  } else if (descReal < L.banda) {
    if (!anunciada) codigo = 'normal';
    else if (houvePico) codigo = 'maquiada';
    else codigo = 'preco-de-sempre';
  } else if (anunciada) {
    if (diasEmOferta >= L.eterna && diasNoPreco >= L.eterna) codigo = 'oferta-eterna';
    else if (descAnunciado != null && descReal < descAnunciado * L.inflado && descAnunciado - descReal >= 0.05) codigo = 'desconto-inflado';
    else codigo = 'oferta-real';
  } else {
    codigo = descReal >= L.quedaSemAnuncio && diasNoPreco <= L.quedaRecente ? 'baixou' : 'normal';
  }

  const grupo = {
    'oferta-real': 'real', baixou: 'real', 'desconto-inflado': 'parcial',
    'preco-de-sempre': 'falsa', maquiada: 'falsa', 'de-inflado': 'falsa', 'mais-caro': 'falsa', 'oferta-eterna': 'falsa',
    'sem-historico': 'conferindo', normal: 'nenhum', subiu: 'nenhum',
  }[codigo];

  const preliminar = grupo !== 'conferindo' && grupo !== 'nenhum' && diasHist < L.firme &&
    !(codigo === 'preco-de-sempre' && ofertaChegouDepois) && codigo !== 'de-inflado' && codigo !== 'oferta-eterna';

  return {
    codigo, grupo, rotulo: ROTULOS[codigo], preliminar,
    emOferta: fresco && grupo !== 'nenhum',
    ...f,
    ofertaChegouDepois,
    resumo: resumir(codigo, { ...f, ofertaChegouDepois, houvePico }),
  };
}

function resumir(codigo, f) {
  const d = (s) => diaCurto(s);
  switch (codigo) {
    case 'oferta-real':
      return `${pct(f.descReal)} abaixo do que costumava custar (${brl(f.ref)})`;
    case 'baixou':
      return `Baixou ${pct(f.descReal)} em ${d(f.inicioPreco)}, sem anúncio de oferta`;
    case 'desconto-inflado':
      return `Anuncia −${pct(f.descAnunciado)}, mas contra o preço habitual é −${pct(f.descReal)}`;
    case 'preco-de-sempre':
      return f.ofertaChegouDepois
        ? `Já custava ${brl(f.preco)} em ${d(f.inicioPreco)}; virou "oferta" em ${d(f.inicioOferta)} sem baixar`
        : `É o preço habitual: ${brl(f.ref)} nos ${f.diasHist} dias anteriores`;
    case 'maquiada':
      return `Subiu para ${brl(f.precoAnterior)} em ${d(f.inicioPrecoAnterior)} e voltou ao que custava (${brl(f.precoAntesDaAlta)})`;
    case 'de-inflado':
      return `O preço "de" foi de ${brl(f.deInicial)} para ${brl(f.precoDe)}; o que você paga não mudou`;
    case 'mais-caro':
      return `Marcado como oferta, mas ${pct(f.descReal)} acima do habitual (${brl(f.ref)})`;
    case 'oferta-eterna':
      return `Em "oferta" há ${f.diasEmOferta} dias seguidos pelo mesmo preço`;
    case 'sem-historico': {
      const ha = f.diasNoPreco > 1 ? `neste preço há ${f.diasNoPreco} dias` : `acompanhando desde ${d(f.inicioPreco)}`;
      return f.descAnunciado != null ? `Anuncia −${pct(f.descAnunciado)}; ${ha}` : `Sem preço anterior informado; ${ha}`;
    }
    case 'subiu':
      return `Subiu ${pct(f.descReal)} em ${d(f.inicioPreco)}`;
    default:
      return f.diasNoPreco > 1 ? `Mesmo preço há ${f.diasNoPreco} dias` : `Acompanhando desde ${d(f.inicioPreco)}`;
  }
}

/** Linha do tempo em frases: o que aconteceu com o preço, do mais recente para o mais antigo. */
export function eventos(periodos, embalagens = []) {
  const ev = [];
  for (let i = 0; i < periodos.length; i++) {
    const r = periodos[i];
    const a = periodos[i - 1];
    if (!a) {
      ev.push({ dia: r.desde, tipo: 'inicio', texto: `Começamos a acompanhar: ${brl(r.preco)}${r.precoDe ? ` (anunciado "de ${brl(r.precoDe)}")` : ''}` });
      continue;
    }
    const lacuna = diaNum(r.desde) - diaNum(a.ate);
    if (lacuna > LIMITES.lacuna) ev.push({ dia: r.desde, tipo: 'volta', texto: `Voltou ao catálogo depois de ${lacuna} dias fora` });
    if (!igual(r.preco, a.preco)) {
      const v = r.preco / a.preco - 1;
      ev.push({
        dia: r.desde, tipo: v < 0 ? 'baixou' : 'subiu',
        texto: `${v < 0 ? 'Baixou' : 'Subiu'} ${pct(v)}: de ${brl(a.preco)} para ${brl(r.preco)}`,
      });
    }
    if (r.anunciada && !a.anunciada) {
      ev.push({ dia: r.desde, tipo: 'oferta', texto: r.precoDe ? `Virou oferta: "de ${brl(r.precoDe)} por ${brl(r.preco)}"` : 'Passou a ser destacado como oferta' });
    } else if (!r.anunciada && a.anunciada) {
      ev.push({ dia: r.desde, tipo: 'fim-oferta', texto: `Saiu de oferta; ficou em ${brl(r.preco)}` });
    } else if (r.anunciada && a.anunciada && r.precoDe && a.precoDe && !igual(r.precoDe, a.precoDe)) {
      ev.push({ dia: r.desde, tipo: 'de', texto: `O preço "de" mudou de ${brl(a.precoDe)} para ${brl(r.precoDe)}` });
    }
    if (r.disponivel === false && a.disponivel !== false) ev.push({ dia: r.desde, tipo: 'falta', texto: 'Ficou sem estoque' });
    if (r.disponivel !== false && a.disponivel === false) ev.push({ dia: r.desde, tipo: 'estoque', texto: 'Voltou ao estoque' });
  }
  for (let i = 1; i < embalagens.length; i++) {
    const m = mudancaDeEmbalagem(embalagens.slice(0, i + 1), embalagens[i].dia, 100000);
    if (m) ev.push({ dia: m.dia, tipo: 'embalagem', texto: `Embalagem ${m.variacao < 0 ? 'encolheu' : 'aumentou'} ${pct(m.variacao)}: de ${m.de.rotulo} para ${m.para.rotulo}` });
  }
  return ev.sort((x, y) => (x.dia < y.dia ? 1 : x.dia > y.dia ? -1 : 0));
}

// ---------- reduflação ----------

/** Dias em que a troca de tamanho ainda é notícia. Depois disso, o tamanho novo é o tamanho do produto. */
export const TROCA = 180;

const rotuloMedida = (total, un) => {
  if (un === 'g') return total >= 1000 ? `${String(+(total / 1000).toFixed(2)).replace('.', ',')} kg` : `${String(+total.toFixed(1)).replace('.', ',')} g`;
  if (un === 'ml') return total >= 1000 ? `${String(+(total / 1000).toFixed(2)).replace('.', ',')} L` : `${+total.toFixed(0)} ml`;
  return `${total} un.`;
};

/**
 * O MESMO produto mudou de tamanho? (última mudança, dentro da janela)
 * @param {Array<{dia:string,total:number,un:string}>} embalagens histórico de tamanhos, do antigo ao novo
 */
export function mudancaDeEmbalagem(embalagens, hoje, janela = TROCA) {
  if (!embalagens || embalagens.length < 2) return null;
  const para = embalagens[embalagens.length - 1];
  const de = embalagens[embalagens.length - 2];
  if (!de.total || !para.total || de.un !== para.un) return null;
  if (diaNum(hoje) - diaNum(para.dia) > janela) return null;
  const variacao = para.total / de.total - 1;
  if (Math.abs(variacao) < 0.02 || variacao < -0.5 || variacao > 1) return null;
  return {
    dia: para.dia, variacao,
    de: { total: de.total, un: de.un, rotulo: rotuloMedida(de.total, de.un) },
    para: { total: para.total, un: para.un, rotulo: rotuloMedida(para.total, para.un) },
  };
}

/**
 * Dentro de uma "família" (mesma marca e mesmo nome sem a medida), acha a embalagem menor que
 * entrou no lugar de uma maior que sumiu, custando mais por quilo/litro.
 * @param {Array<{id:number,total:number,un:string,primeiro:string,ultimo:string,preco:number}>} irmaos
 * @param {string} hoje
 * @param {string} inicioDaColeta primeira coleta completa da loja (antes disso, nada é "novo")
 */
export function substituicoes(irmaos, hoje, inicioDaColeta) {
  const H = diaNum(hoje);
  const base = diaNum(inicioDaColeta);
  const achados = [];
  for (const novo of irmaos) {
    if (!novo.total || !(novo.preco > 0)) continue;
    const n0 = diaNum(novo.primeiro);
    if (n0 <= base + 2 || H - n0 > TROCA) continue; // já estava lá quando começamos, ou chegou faz tempo
    if (H - diaNum(novo.ultimo) > 3) continue; // o novo precisa estar à venda
    let melhor = null;
    for (const velho of irmaos) {
      if (velho === novo || velho.un !== novo.un || !velho.total || !(velho.preco > 0)) continue;
      const razao = novo.total / velho.total;
      if (razao >= 0.98 || razao < 0.6) continue;
      const v1 = diaNum(velho.ultimo);
      if (diaNum(velho.primeiro) > n0 - 5) continue; // o maior tem de ser mais antigo
      if (H - v1 < 5) continue; // e ter sumido
      if (Math.abs(v1 - n0) > 45) continue; // troca próxima no tempo
      const unitNovo = novo.preco / novo.total;
      const unitVelho = velho.preco / velho.total;
      if (unitNovo <= unitVelho * 1.02) continue; // por quilo ficou igual ou mais barato: não é reduflação
      if (!melhor || Math.abs(1 - razao) < Math.abs(1 - melhor.razao)) melhor = { velho, razao, unitNovo, unitVelho };
    }
    if (melhor) {
      achados.push({
        itemId: novo.id, substituiu: melhor.velho.id, dia: novo.primeiro,
        variacao: melhor.razao - 1,
        altaPorUnidade: melhor.unitNovo / melhor.unitVelho - 1,
        de: { total: melhor.velho.total, un: novo.un, rotulo: rotuloMedida(melhor.velho.total, novo.un), preco: melhor.velho.preco },
        para: { total: novo.total, un: novo.un, rotulo: rotuloMedida(novo.total, novo.un), preco: novo.preco },
      });
    }
  }
  return achados;
}
