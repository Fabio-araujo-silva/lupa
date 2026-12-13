import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avaliar, eventos, medianaNoTempo, mudancaDeEmbalagem, substituicoes } from '../src/veredito.js';
import { somaDias } from '../src/tempo.js';

const HOJE = '2026-12-13';

// Monta os períodos a partir de blocos [dias, preço, preçoDe?, anunciada?], o último terminando hoje.
function historico(blocos, fim = HOJE) {
  const total = blocos.reduce((s, b) => s + b[0], 0);
  let dia = somaDias(fim, -(total - 1));
  return blocos.map(([dias, preco, precoDe = null, anunciada = precoDe != null]) => {
    const p = { desde: dia, ate: somaDias(dia, dias - 1), preco, precoDe, anunciada, disponivel: true };
    dia = somaDias(dia, dias);
    return p;
  });
}

test('mediana no tempo fica com o preço que valeu mais dias', () => {
  assert.equal(medianaNoTempo([[10, 50], [12, 10], [8, 5]]), 10);
  assert.equal(medianaNoTempo([]), null);
});

test('oferta de verdade: caiu bem abaixo do que custava', () => {
  const v = avaliar(historico([[60, 12.9], [4, 9.9, 12.9]]), HOJE);
  assert.equal(v.codigo, 'oferta-real');
  assert.equal(v.grupo, 'real');
  assert.equal(v.emOferta, true);
  assert.equal(v.ref, 12.9);
  assert.ok(Math.abs(v.descReal - (1 - 9.9 / 12.9)) < 1e-9);
  assert.equal(v.preliminar, false);
  assert.equal(v.menorEm, 64);
});

test('preço de sempre: o "de" nunca foi cobrado', () => {
  const v = avaliar(historico([[50, 9.9], [6, 9.9, 13.9]]), HOJE);
  assert.equal(v.codigo, 'preco-de-sempre');
  assert.equal(v.grupo, 'falsa');
  assert.equal(v.ofertaChegouDepois, true);
  assert.equal(v.deNuncaCobrado, true);
  assert.match(v.resumo, /Já custava R\$ 9,90/);
});

test('preço de sempre também quando o preço varia centavos', () => {
  const v = avaliar(historico([[40, 10.0], [5, 9.85, 13.0]]), HOJE);
  assert.equal(v.codigo, 'preco-de-sempre');
});

test('subiu antes de baixar: alta curta e volta ao preço antigo', () => {
  const v = avaliar(historico([[45, 10.0], [8, 13.0], [3, 10.0, 13.0]]), HOJE);
  assert.equal(v.codigo, 'maquiada');
  assert.equal(v.grupo, 'falsa');
  assert.equal(v.ref, 10.0);
  assert.equal(v.precoAnterior, 13.0);
  assert.match(v.resumo, /Subiu para R\$ 13,00/);
});

test('alta curta, mas o preço caiu abaixo do antigo: desconto inflado', () => {
  const v = avaliar(historico([[45, 10.0], [8, 14.0], [3, 9.3, 14.0]]), HOJE);
  assert.equal(v.codigo, 'desconto-inflado');
  assert.equal(v.grupo, 'parcial');
  assert.ok(v.descAnunciado > 0.33 && v.descReal < 0.08);
});

test('alta longa não é maquiagem: virou o preço habitual', () => {
  const v = avaliar(historico([[20, 10.0], [50, 12.0], [3, 10.0, 12.0]]), HOJE);
  assert.equal(v.codigo, 'oferta-real');
  assert.equal(v.ref, 12.0);
});

test('mais caro que antes, mesmo marcado como oferta', () => {
  const v = avaliar(historico([[40, 8.0], [5, 9.0, 11.0]]), HOJE);
  assert.equal(v.codigo, 'mais-caro');
  assert.equal(v.grupo, 'falsa');
});

test('oferta eterna: um mês seguido no mesmo preço "promocional"', () => {
  const v = avaliar(historico([[45, 7.9, 9.9]]), HOJE);
  assert.equal(v.codigo, 'oferta-eterna');
  assert.equal(v.diasEmOferta, 45);
  const comAntes = avaliar(historico([[30, 9.9], [35, 7.9, 9.9]]), HOJE);
  assert.equal(comAntes.codigo, 'oferta-eterna');
});

test('preço "de" inflado: o "de" cresce e o preço fica parado', () => {
  const v = avaliar(historico([[3, 20.0, 24.0], [3, 20.0, 29.9]]), HOJE);
  assert.equal(v.codigo, 'de-inflado');
  assert.equal(v.deInicial, 24.0);
});

test('sem histórico no primeiro dia: não julga', () => {
  const v = avaliar(historico([[1, 9.9, 12.9]]), HOJE);
  assert.equal(v.codigo, 'sem-historico');
  assert.equal(v.grupo, 'conferindo');
  assert.equal(v.emOferta, true);
  assert.match(v.resumo, /Anuncia −23%/);
  const semDe = avaliar(historico([[2, 9.9, null, true]]), HOJE);
  assert.equal(semDe.codigo, 'sem-historico');
  assert.match(semDe.resumo, /Sem preço anterior/);
});

test('histórico curto dá veredito preliminar', () => {
  const v = avaliar(historico([[8, 12.0], [2, 9.0, 12.0]]), HOJE);
  assert.equal(v.codigo, 'oferta-real');
  assert.equal(v.preliminar, true);
  const curto = avaliar(historico([[3, 12.0], [2, 9.0, 12.0]]), HOJE);
  assert.equal(curto.codigo, 'sem-historico');
});

test('queda sem anúncio vira oferta por três semanas', () => {
  const v = avaliar(historico([[40, 20.0], [5, 17.0]]), HOJE);
  assert.equal(v.codigo, 'baixou');
  assert.equal(v.emOferta, true);
  const antiga = avaliar(historico([[40, 20.0], [30, 17.0]]), HOJE);
  assert.equal(antiga.codigo, 'normal');
  assert.equal(antiga.emOferta, false);
  const pequena = avaliar(historico([[40, 20.0], [5, 19.5]]), HOJE);
  assert.equal(pequena.codigo, 'normal');
});

test('produto estável sem anúncio não é oferta; alta recente é sinalizada', () => {
  assert.equal(avaliar(historico([[60, 5.0]]), HOJE).emOferta, false);
  const v = avaliar(historico([[40, 5.0], [4, 5.6]]), HOJE);
  assert.equal(v.codigo, 'subiu');
  assert.equal(v.emOferta, false);
});

test('oferta que não foi vista na última coleta sai da lista', () => {
  const p = historico([[60, 12.9], [4, 9.9, 12.9]], somaDias(HOJE, -3));
  const v = avaliar(p, HOJE);
  assert.equal(v.fresco, false);
  assert.equal(v.emOferta, false);
});

test('observações esparsas (coleta semanal) continuam valendo', () => {
  const p = [
    { desde: '2026-10-01', ate: '2026-11-20', preco: 30, precoDe: null, anunciada: false },
    { desde: '2026-12-10', ate: HOJE, preco: 24, precoDe: 30, anunciada: true },
  ];
  const v = avaliar(p, HOJE);
  assert.equal(v.codigo, 'oferta-real');
  assert.equal(v.diasHist, 51);
});

test('"menor preço em N dias" não atravessa buracos no histórico', () => {
  const p = [
    { desde: '2026-06-09', ate: '2026-06-11', preco: 30, precoDe: null, anunciada: false },
    { desde: '2026-11-01', ate: '2026-12-08', preco: 28, precoDe: null, anunciada: false },
    { desde: '2026-12-09', ate: HOJE, preco: 24, precoDe: 28, anunciada: true },
  ];
  const v = avaliar(p, HOJE);
  assert.equal(v.codigo, 'oferta-real');
  assert.equal(v.menorEm, 43); // desde 1/nov, não desde junho
  // já foi mais barato há pouco: conta só até lá
  const q = historico([[20, 9.0], [30, 12.0], [3, 10.0, 12.0]]);
  assert.equal(avaliar(q, HOJE).menorEm, 33);
});

test('eventos contam a história em ordem do mais recente', () => {
  const ev = eventos(historico([[30, 10.0], [5, 12.0], [3, 10.0, 12.0]]));
  assert.deepEqual(ev.map((e) => e.tipo), ['baixou', 'oferta', 'subiu', 'inicio']);
  assert.match(ev[0].texto, /de R\$ 12,00 para R\$ 10,00/);
});

test('reduflação: o mesmo produto encolheu', () => {
  const m = mudancaDeEmbalagem(
    [{ dia: '2026-09-01', total: 400, un: 'g' }, { dia: '2026-11-20', total: 350, un: 'g' }], HOJE,
  );
  assert.ok(m && Math.abs(m.variacao + 0.125) < 1e-9);
  assert.equal(m.de.rotulo, '400 g');
  assert.equal(m.para.rotulo, '350 g');
  assert.equal(mudancaDeEmbalagem([{ dia: '2026-09-01', total: 400, un: 'g' }], HOJE), null);
  assert.equal(mudancaDeEmbalagem([{ dia: '2026-01-01', total: 400, un: 'g' }, { dia: '2026-02-01', total: 350, un: 'g' }], HOJE), null);
  assert.equal(mudancaDeEmbalagem([{ dia: '2026-09-01', total: 400, un: 'g' }, { dia: '2026-11-20', total: 12, un: 'un' }], HOJE), null);
});

test('reduflação: embalagem menor entra no lugar da maior, mais cara por quilo', () => {
  const irmaos = [
    { id: 1, total: 90, un: 'g', primeiro: '2026-09-01', ultimo: '2026-11-18', preco: 6.99 },
    { id: 2, total: 80, un: 'g', primeiro: '2026-11-15', ultimo: HOJE, preco: 6.99 },
    { id: 3, total: 200, un: 'g', primeiro: '2026-09-01', ultimo: HOJE, preco: 13.9 },
  ];
  const r = substituicoes(irmaos, HOJE, '2026-09-01');
  assert.equal(r.length, 1);
  assert.equal(r[0].itemId, 2);
  assert.equal(r[0].substituiu, 1);
  assert.ok(Math.abs(r[0].altaPorUnidade - 0.125) < 1e-9);
  // se a embalagem antiga continua à venda, é só mais um tamanho
  irmaos[0].ultimo = HOJE;
  assert.equal(substituicoes(irmaos, HOJE, '2026-09-01').length, 0);
  // no primeiro dia de coleta tudo é "novo": nada pode ser acusado
  irmaos[0].ultimo = '2026-11-18';
  assert.equal(substituicoes(irmaos, HOJE, '2026-11-14').length, 0);
});
