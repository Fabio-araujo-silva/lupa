import test from 'node:test';
import assert from 'node:assert/strict';
import { criarLeitura, digitoCerto, lerCodigo, paraCinza } from '../web/js/leitor.js';

// ---------- um desenhista de códigos de barras, para não depender de fotos ----------

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const R = L.map((t) => [...t].map((b) => 1 - b).join(''));
const G = R.map((t) => [...t].reverse().join(''));
const PARIDADES = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** As barras (1 = escuro) de um EAN-13, um UPC-A (12 dígitos) ou um EAN-8. */
function barras(codigo) {
  if (codigo.length === 12) return barras(`0${codigo}`);
  const lado = codigo.length === 8 ? 4 : 6, digitos = [...codigo].map(Number);
  const letras = lado === 4 ? 'LLLL' : PARIDADES[digitos.shift()];
  const esquerda = digitos.slice(0, lado).map((d, i) => (letras[i] === 'L' ? L : G)[d]);
  return `101${esquerda.join('')}01010${digitos.slice(lado).map((d) => R[d]).join('')}101`;
}

/** "2112" -> "110100": larguras de barra e espaço, alternadas, a partir da barra. */
const deLarguras = (larguras) => [...larguras].map((n, i) => String((i + 1) % 2).repeat(Number(n))).join('');

/** Sorteio que dá sempre o mesmo resultado. */
function sorteio(semente) {
  let s = semente;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const LARGURA = 640, ALTURA = 360, PONTOS = 8; // valores do perfil por módulo

/**
 * A foto de um código no meio do papel branco. `angulo` em graus; `desfoque` e `tinta` (quanto a barra engrossa) em
 * módulos; `ruido` em tons de cinza; `texto`: a quantos módulos do código começam as letras, dos dois lados;
 * `tampa`: o trecho, em módulos, que um papel branco cobre.
 */
function foto(bits, { modulo = 3, angulo = 0, desfoque = 0.15, tinta = 0, ruido = 0, texto = 0, tampa = null } = {}) {
  const FOLGA = 30, perfil = new Float64Array((bits.length + 2 * FOLGA) * PONTOS);
  for (const { index, 0: barra } of bits.matchAll(/1+/g)) {
    const de = (index + FOLGA - tinta / 2) * PONTOS, ate = (index + barra.length + FOLGA + tinta / 2) * PONTOS;
    for (let i = Math.round(de); i < Math.round(ate); i++) perfil[i] = 1;
  }
  const borrado = borrar(perfil, desfoque * PONTOS), acaso = sorteio(7), cinza = new Uint8Array(LARGURA * ALTURA);
  const letras = Array.from({ length: 4096 }, () => acaso() < 0.45);
  const c = Math.cos(angulo * Math.PI / 180), s = Math.sin(angulo * Math.PI / 180);
  for (let y = 0, i = 0; y < ALTURA; y++) {
    for (let x = 0; x < LARGURA; x++, i++) {
      // u anda pelo código, em módulos, a partir da primeira barra; v, ao longo das barras
      const u = ((x - LARGURA / 2) * c + (y - ALTURA / 2) * s) / modulo + bits.length / 2, v = ((y - ALTURA / 2) * c - (x - LARGURA / 2) * s) / modulo;
      let escuro = Math.abs(v) < 20 ? borrado[Math.round((u + FOLGA) * PONTOS)] ?? 0 : 0;
      const fora = Math.max(-u, u - bits.length);
      if (texto && fora > texto) escuro = letras[(Math.floor(u / 1.5) & 63) * 64 + (Math.floor(v / 1.5) & 63)] ? 1 : 0;
      if (tampa && u > tampa[0] && u < tampa[1]) escuro = 0;
      const chuvisco = ruido && ruido * (acaso() + acaso() + acaso() - 1.5) * 2;
      cinza[i] = Math.max(0, Math.min(255, 220 - 180 * escuro + chuvisco));
    }
  }
  return cinza;
}

function borrar(perfil, desvio) {
  const raio = Math.ceil(3 * desvio), pesos = Array.from({ length: 2 * raio + 1 }, (_, i) => Math.exp(-((i - raio) ** 2) / (2 * desvio ** 2)));
  const total = pesos.reduce((a, b) => a + b, 0);
  return perfil.map((_, i) => pesos.reduce((a, p, k) => a + p * (perfil[i + k - raio] ?? 0), 0) / total);
}

const ler = (bits, opcoes, aFundo) => lerCodigo(foto(bits, opcoes), LARGURA, ALTURA, { aFundo });
const codigoLido = (codigo, opcoes) => ler(barras(codigo), opcoes)?.codigo;

const CAFE = '7891000100103', BALA = '78912359', IMPORTADO = '036000291452';

// ---------- o dígito verificador e o cinza ----------

test('digitoCerto confere o último dígito nos quatro tamanhos', () => {
  for (const c of [CAFE, BALA, IMPORTADO, '17891000100100']) assert.equal(digitoCerto(c), true, c);
  for (const c of ['7891000100104', '7891000100130', '789100010010', '', '789100010010a', '17891000100101']) assert.equal(digitoCerto(c), false, c);
});

test('paraCinza: azul em cima de vermelho, que quase some na luminância, fica bem separado', () => {
  const [vermelho, azul] = paraCinza(Uint8ClampedArray.of(220, 30, 30, 255, 20, 40, 150, 255), 2, 1);
  assert.ok(vermelho - azul > 120, `${vermelho} e ${azul}`);
});

// ---------- o que tem de ler ----------

test('lê EAN-13, EAN-8 e UPC-A', () => {
  for (const c of [CAFE, BALA, IMPORTADO]) assert.equal(codigoLido(c), c);
});

test('lê qualquer primeiro dígito, que não tem barras: sai da paridade dos outros', () => {
  for (const c of ['1234567890128', '2000000000015', '4006381333931', '5449000000996', '9780201379624']) assert.equal(codigoLido(c), c);
});

test('lê em pé, de cabeça para baixo e inclinado', () => {
  for (const angulo of [20, 45, 90, 180, 200, 270]) {
    // em pé, 95 módulos têm de caber nos 360 pontos de altura
    for (const c of [CAFE, BALA]) assert.equal(codigoLido(c, { angulo, modulo: 2.8 }), c, `${c} a ${angulo} graus`);
  }
});

test('diz onde leu: as pontas da linha, da primeira à última barra', () => {
  const { x0, y0, x1, y1 } = ler(barras(CAFE), { modulo: 4 });
  assert.ok(Math.abs(x0 - 130) < 4 && Math.abs(x1 - 510) < 4, `${x0} a ${x1}`);
  assert.ok(Math.abs(y0 - y1) < 8 && Math.abs(y0 - 180) < 80, `${y0} e ${y1}`);
  const virado = ler(barras(CAFE), { modulo: 4, angulo: 180 });
  assert.ok(virado.x0 > virado.x1, 'de cabeça para baixo a leitura começa pela direita');
});

test('lê de longe, com a barra mais fina de 1,7 ponto', () => {
  assert.equal(codigoLido(CAFE, { modulo: 1.7, angulo: 5 }), CAFE);
});

test('lê desfocado, quando as barras finas já se misturaram', () => {
  for (const c of [CAFE, BALA, IMPORTADO]) assert.equal(codigoLido(c, { desfoque: 0.65 }), c);
});

test('lê com o chuvisco de pouca luz', () => {
  for (const c of [CAFE, BALA]) assert.equal(codigoLido(c, { ruido: 45 }), c);
});

test('lê com a tinta que engrossou ou afinou as barras', () => {
  // o 1 e o 7, o 2 e o 8 só se separam por onde as barras acabam
  for (const tinta of [-0.3, 0.35]) for (const c of [CAFE, '7898172728111']) assert.equal(codigoLido(c, { tinta }), c, `${c} com tinta ${tinta}`);
});

test('lê com a margem menor que a da norma e letras coladas', () => {
  for (const angulo of [0, 90]) assert.equal(codigoLido(CAFE, { texto: 5, modulo: 2.8, angulo }), CAFE);
});

test('o suplemento da revista não atrapalha nem entra no código', () => {
  const REVISTA = '9771234567003';
  assert.equal(ler(`${barras(REVISTA)}${'0'.repeat(9)}1011${G[1]}01${L[2]}`)?.codigo, REVISTA);
});

test('a foto única também lê, e continua sem inventar', () => {
  assert.equal(ler(barras(CAFE), { angulo: 30, desfoque: 0.7, ruido: 8 }, true)?.codigo, CAFE);
  assert.equal(ler(barras('7891000100104'), {}, true), null);
});

// ---------- o que tem de dar null ----------

test('dígito trocado: as barras são perfeitas, mas a conta não fecha', () => {
  for (const c of ['7891000100104', '7891000100203', '78912358', '036000291453']) assert.equal(codigoLido(c), undefined, c);
});

test('código cortado ou tampado não se completa por palpite', () => {
  const bits = barras(CAFE);
  for (const n of [8, 47]) {
    assert.equal(ler(bits.slice(n)), null, `sem os ${n} primeiros módulos`);
    assert.equal(ler(bits.slice(0, -n)), null, `sem os ${n} últimos módulos`);
  }
  for (const tampa of [[10, 40], [45, 100], [60, 75]]) assert.equal(ler(bits, { tampa }), null, `tampado de ${tampa}`);
});

test('EAN-8 não sai de um pedaço de EAN-13', () => {
  for (const c of [CAFE, '5449000000996']) {
    const bits = barras(c);
    // 67 módulos, o tamanho do EAN-8, a começar de cada barra
    for (let i = 0; i + 67 <= bits.length; i++) {
      if (bits[i] === '1' && bits[i - 1] !== '1') assert.equal(ler(bits.slice(i, i + 67)), null, `${c} a partir de ${i}`);
    }
  }
});

test('outros tipos de código dão null: Code 128, ITF-14 da caixa e Code 39', () => {
  const code128 = deLarguras(['211232', '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '2331112'].join(''));
  const DOIS_DE_CINCO = ['11331', '31113', '13113', '33111', '11313', '31311', '13311', '11133', '31131', '13131'];
  const pares = '17891000100100'.match(/../g).map(([a, b]) => [...DOIS_DE_CINCO[a]].map((n, i) => n + DOIS_DE_CINCO[b][i]).join(''));
  const itf14 = deLarguras(`1111${pares.join('')}311`);
  const code39 = deLarguras(['131131311', '311311113', '113311113', '313311111', '111331113', '311331111', '131131311'].join('1'));
  for (const [nome, bits] of Object.entries({ code128, itf14, code39 })) {
    for (const modulo of [2, 3]) assert.equal(ler(bits, { modulo }), null, nome);
  }
});

test('imagem lisa, chuvisco, letras e pano listrado dão null', () => {
  const acaso = sorteio(3), listras = Array.from({ length: 130 }, () => (acaso() < 0.5 ? '10' : '1100')).join('').slice(0, 200);
  assert.equal(ler('0'), null);
  assert.equal(ler('0', { ruido: 60 }), null);
  assert.equal(ler('0', { texto: 1 }), null);
  assert.equal(ler('10'.repeat(80)), null);
  assert.equal(ler(listras), null);
  assert.equal(lerCodigo(new Uint8Array(30 * 20), 30, 20), null);
});

// ---------- os quadros seguidos ----------

const quadros = (leitura, codigos) => codigos.map((codigo) => leitura.ver(codigo && { codigo }));

test('criarLeitura só entrega quando dois quadros concordam', () => {
  assert.deepEqual(quadros(criarLeitura(), [null, CAFE, null, CAFE, CAFE]), [null, null, null, CAFE, CAFE]);
  assert.deepEqual(quadros(criarLeitura({ precisa: 3 }), [CAFE, CAFE, CAFE]), [null, null, CAFE]);
});

test('criarLeitura: um quadro ruim não apaga o que já se viu, só pede mais um', () => {
  assert.deepEqual(quadros(criarLeitura(), [CAFE, BALA, CAFE, CAFE]), [null, null, null, CAFE]);
});

test('criarLeitura: um código errado repetido por acaso não passa na frente', () => {
  assert.deepEqual(quadros(criarLeitura(), [CAFE, BALA, BALA, CAFE, CAFE]), [null, null, null, null, null]);
});

test('criarLeitura: trocar de produto sem limpar demora, mas troca; limpar() recomeça na hora', () => {
  const leitura = criarLeitura();
  quadros(leitura, [CAFE, CAFE]);
  assert.deepEqual(quadros(leitura, [BALA, BALA, BALA, BALA]), [null, null, null, BALA]);
  leitura.limpar();
  assert.deepEqual(quadros(leitura, [CAFE, CAFE]), [null, CAFE]);
});
