// Lupa: lê o código de barras de um produto (EAN-13, EAN-8 e UPC-A) num quadro da câmera.
//
// 1. Acha onde há muitas bordas paralelas: em cada ladrilho da imagem, para que lado o cinza muda.
// 2. Atravessa cada mancha dessas com algumas linhas, já na direção certa, e tira o perfil claro/escuro.
// 3. Em cada perfil, acha onde cada dígito começa: pelas bordas, se dá para contá-las; senão, seguindo o desenho.
// 4. Compara cada dígito com o desenho dele borrado e com a tinta mais grossa ou mais fina, e soma as linhas.
// Só entrega quando todos os dígitos ganham com folga, a paridade e o verificador fecham e mais de uma linha concorda:
// ler errado mostra o preço de outro produto.

/** O último dígito confere com os outros? "7891000100103" -> true. Vale para 8, 12, 13 e 14 dígitos. */
export function digitoCerto(codigo) {
  if (!/^(\d{8}|\d{12,14})$/.test(codigo)) return false;
  let soma = 0;
  for (let i = 0; i < codigo.length; i++) soma += Number(codigo[codigo.length - 1 - i]) * (i % 2 ? 3 : 1);
  return soma % 10 === 0;
}

/** Quase só o vermelho: é a luz para a qual o código é feito. Azul em cima de vermelho some na luminância comum. */
export function paraCinza(rgba, largura, altura) {
  const cinza = new Uint8Array(largura * altura);
  for (let i = 0, j = 0; i < cinza.length; i++, j += 4) cinza[i] = (rgba[j] * 3 + rgba[j + 1]) >> 2;
  return cinza;
}

// ---------- o desenho dos dígitos ----------

// larguras de claro, escuro, claro, escuro de cada dígito do lado esquerdo; o G é o mesmo de trás para a frente, e o
// lado direito é o L com as cores trocadas
const LARGURAS = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'];
// quais dos seis da esquerda são G conta qual é o primeiro dígito, que não tem barras
const PARIDADES = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
// `lado`: dígitos de cada lado; `claro`: a menor margem aceita, em módulos (um pedaço de EAN-13 não pode virar EAN-8)
const FORMATOS = [{ lado: 6, modulos: 95, bordas: 60, claro: 3 }, { lado: 4, modulos: 67, bordas: 44, claro: 5 }];

const FATIAS = 14; // meio módulo cada
const BORROES = [0.25, 0.42, 0.6, 0.8]; // desvio do borrão, em módulos
const TINTAS = [-0.36, -0.18, 0, 0.18, 0.36]; // quanto a barra engrossou, em módulos
const NORMAL = 2;

const degrau = (x) => 1 / (1 + Math.exp(-1.7 * x));

/** O perfil de 7 módulos com estas barras [de, até], borrado, com média zero e tamanho 1. */
function desenhar(barras, borrao) {
  const v = new Float64Array(FATIAS);
  for (let i = 0; i < FATIAS; i++) {
    for (let k = 0; k < 4; k++) {
      const x = (i + (k + 0.5) / 4) / 2;
      for (const [de, ate] of barras) v[i] -= degrau((x - de) / borrao) - degrau((x - ate) / borrao);
    }
  }
  const media = v.reduce((s, x) => s + x, 0) / FATIAS;
  const norma = Math.hypot(...v.map((x) => x - media));
  return v.map((x) => (x - media) / norma);
}

/** Dígito do lado esquerdo, medido entre bordas de mesma cor: a tinta só mexe nas bordas de dentro. */
function desenharDigito([a, b, c], tinta, borrao) {
  return desenhar([[-1.5, 0], [a - tinta, a + b], [a + b + c - tinta, 7], [8.7, 10]], borrao);
}

const MODELOS = BORROES.map((borrao) => TINTAS.map((tinta) => {
  const l = LARGURAS.map((t) => [...t].map(Number));
  const digitos = [...l, ...l.map((t) => [...t].reverse())].map((t) => desenharDigito(t, tinta, borrao));
  const inicio = desenhar([[3 - tinta, 4], [5 - tinta, 6], [7.6 - tinta, 9.4]], borrao);
  const meio = desenhar([[-1, 1], [2 - tinta, 3], [4 - tinta, 5], [6 - tinta, 8]], borrao);
  return {
    // os 20 em fila num vetor só, que se percorre mais depressa
    digitos: Float64Array.from(digitos.flatMap((d) => [...d])),
    // cada guarda medida a partir do dígito encostado nela: a do começo, a do meio dos dois lados e a do fim
    guardas: [inicio, meio, meio.slice().reverse(), inicio.slice().reverse()],
  };
}));

// ---------- onde pode haver um código ----------

const LADRILHO = 16;

/** Em cada ladrilho, para que lado o cinza muda (ux, uy) e com que força; força 0 onde as bordas não concordam. */
function acharDirecoes({ cinza, largura }, cols, lins) {
  // de cada ladrilho, quanto o cinza muda em x, em y e nos dois juntos: dá a direção das bordas e se elas concordam
  const xx = new Float32Array(cols * lins), yy = new Float32Array(cols * lins), xy = new Float32Array(cols * lins);
  for (let y = 1; y <= lins * LADRILHO; y += 4) {
    const linha = ((y - 1) >> 4) * cols;
    for (let c = 0; c < cols; c++) {
      let a = 0, b = 0, d = 0;
      for (let i = y * largura + c * LADRILHO + 1, fim = i + LADRILHO; i < fim; i += 2) {
        const gx = cinza[i + 1] - cinza[i - 1], gy = cinza[i + largura] - cinza[i - largura];
        a += gx * gx;
        b += gy * gy;
        d += gx * gy;
      }
      xx[linha + c] += a;
      yy[linha + c] += b;
      xy[linha + c] += d;
    }
  }
  // com os vizinhos: um ladrilho só pode cair inteiro dentro de uma barra larga
  const forca = new Float32Array(cols * lins), ux = new Float32Array(cols * lins), uy = new Float32Array(cols * lins);
  for (let l = 0; l < lins; l++) {
    for (let c = 0; c < cols; c++) {
      let a = 0, b = 0, d = 0;
      for (let v = Math.max(0, l - 1); v <= Math.min(lins - 1, l + 1); v++) {
        for (let u = Math.max(0, c - 1); u <= Math.min(cols - 1, c + 1); u++) {
          a += xx[v * cols + u];
          b += yy[v * cols + u];
          d += xy[v * cols + u];
        }
      }
      const lado = Math.hypot(a - b, 2 * d), i = l * cols + c;
      if (lado < 0.4 * (a + b) || lado < 9 * 32 * 30) continue;
      forca[i] = lado;
      // o dobro do ângulo: para a borda, 0 e 180 graus são a mesma direção
      ux[i] = (a - b) / lado;
      uy[i] = (2 * d) / lado;
    }
  }
  return { forca, ux, uy };
}

/** Manchas de bordas paralelas, a mais forte e mais central primeiro. (dx, dy) atravessa as barras; u se mede nessa direção e v ao longo delas. */
function acharManchas(imagem, quantas) {
  const { largura, altura } = imagem, cols = Math.floor((largura - 2) / LADRILHO), lins = Math.floor((altura - 2) / LADRILHO);
  if (cols < 3 || lins < 3) return [];
  const { forca, ux, uy } = acharDirecoes(imagem, cols, lins);
  const ordem = [...forca.keys()].filter((i) => forca[i] > 0).sort((i, j) => forca[j] - forca[i]);
  const manchas = [];
  for (const semente of ordem) {
    if (!forca[semente]) continue;
    const m = crescer(semente, forca, ux, uy, cols, lins);
    if (m) manchas.push(m);
  }
  const longe = Math.hypot(largura, altura) / 2;
  for (const m of manchas) {
    const v = m.altura(0.5), x = m.u * m.dx - v * m.dy, y = m.u * m.dy + v * m.dx;
    m.peso *= 1 - 0.6 * (Math.hypot(x - largura / 2, y - altura / 2) / longe);
  }
  return manchas.sort((a, b) => b.peso - a.peso).slice(0, quantas);
}

/** Junta à semente os ladrilhos vizinhos que têm bordas na mesma direção. */
function crescer(semente, forca, ux, uy, cols, lins) {
  // o contorno apagado de uma foto, ao lado das barras e na mesma direção, não é do código
  const pilha = [semente], dentro = [], fraca = 0.06 * forca[semente];
  let sx = ux[semente] * forca[semente], sy = uy[semente] * forca[semente], peso = 0;
  const pegar = (i) => {
    dentro.push({ i, f: forca[i] });
    sx += ux[i] * forca[i];
    sy += uy[i] * forca[i];
    peso += forca[i];
    forca[i] = 0;
  };
  pegar(semente);
  while (pilha.length) {
    const i = pilha.pop(), c = i % cols, l = (i - c) / cols, norma = Math.hypot(sx, sy);
    for (const [u, v] of [[c - 1, l], [c + 1, l], [c, l - 1], [c, l + 1]]) {
      const j = v * cols + u;
      if (u < 0 || v < 0 || u >= cols || v >= lins || forca[j] < fraca || (ux[j] * sx + uy[j] * sy) < 0.88 * norma) continue;
      pegar(j);
      pilha.push(j);
    }
  }
  if (dentro.length < 5) return null;
  const angulo = Math.atan2(sy, sx) / 2, dx = Math.cos(angulo), dy = Math.sin(angulo);
  const pontos = dentro.map(({ i, f }) => {
    const x = ((i % cols) + 0.5) * LADRILHO + 1, y = (Math.floor(i / cols) + 0.5) * LADRILHO + 1;
    return { u: x * dx + y * dy, v: y * dx - x * dy, f };
  }).sort((a, b) => a.v - b.v);
  const us = pontos.map((q) => q.u), u0 = Math.min(...us), u1 = Math.max(...us);
  if (u1 - u0 < 3 * LADRILHO) return null;
  // a altura em que ficou para trás tanto da força da mancha: as linhas se espalham por onde há barras
  const altura = (parte) => {
    let falta = parte * peso;
    return pontos.find((q) => (falta -= q.f) <= 0)?.v ?? pontos.at(-1).v;
  };
  return { u: (u0 + u1) / 2, dx, dy, meio: (u1 - u0) / 2, altura, peso };
}

// ---------- o perfil de uma linha ----------

const TIRAS = 5; // linhas vizinhas de que cada ponto é a média
// O borrão mistura luz, mas a câmera grava os escuros esticados: sem desfazer isso, a barra fina desfocada some e o 2 vira 8.
// Desfazer por inteiro (2,2) aumenta o ruído e o reflexo; 1,5 leu mais.
const LUZ = Float64Array.from({ length: 256 }, (_, i) => 255 * (i / 255) ** 1.5);

/** O claro/escuro ao longo da linha que atravessa a mancha na altura v, com sobra dos dois lados. */
function tirarPerfil({ cinza, largura, altura }, m, v) {
  const { dx, dy } = m, ox = m.u * dx - v * dy, oy = m.u * dy + v * dx, sobra = (TIRAS + 1) / 2;
  // até onde a linha (com as vizinhas) fica dentro da imagem
  let de = -Math.min(2.2 * m.meio, m.meio + 250) - 60, ate = -de;
  for (const [o, d, lado] of [[ox, dx, largura], [oy, dy, altura]]) {
    if (Math.abs(d) < 1e-6) {
      if (o < sobra || o > lado - 1 - sobra) return null;
      continue;
    }
    const a = (sobra - o) / d, b = (lado - 1 - sobra - o) / d;
    de = Math.max(de, Math.min(a, b));
    ate = Math.min(ate, Math.max(a, b));
  }
  const n = Math.floor(ate - de);
  if (n < 80) return null;
  const p = new Float64Array(n);
  for (let t = 0; t < TIRAS; t++) {
    const k = t - (TIRAS - 1) / 2;
    let x = ox + de * dx - k * dy, y = oy + de * dy + k * dx;
    for (let i = 0; i < n; i++, x += dx, y += dy) {
      const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, j = yi * largura + xi;
      const a = LUZ[cinza[j]], b = LUZ[cinza[j + 1]], c = LUZ[cinza[j + largura]], d = LUZ[cinza[j + largura + 1]];
      const cima = a + (b - a) * fx;
      p[i] += cima + (c + (d - c) * fx - cima) * fy;
    }
  }
  // a soma corrida dá a média de qualquer trecho numa conta só
  const soma = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) soma[i + 1] = soma[i] + p[i];
  return { p, soma, de, x: ox + de * dx, y: oy + de * dy, dx, dy };
}

const alisar = (p) => p.map((v, i) => (i < 2 || i > p.length - 3 ? v : (p[i - 2] + p[i + 2] + 2 * (p[i - 1] + p[i + 1]) + 3 * v) / 9));

/** Onde o perfil troca de claro para escuro (sinal -1) e de volta (+1), com fração de ponto. */
function acharBordas(p) {
  const n = p.length, blocos = Math.ceil(n / 16);
  const menor = new Float64Array(blocos).fill(Infinity), maior = new Float64Array(blocos).fill(-Infinity);
  for (let i = 0; i < n; i++) {
    const b = i >> 4;
    if (p[i] < menor[b]) menor[b] = p[i];
    if (p[i] > maior[b]) maior[b] = p[i];
  }
  // o que conta como borda depende do contraste ali perto: na sombra as barras são mais apagadas
  const folga = new Float64Array(blocos), tudo = Math.max(...maior) - Math.min(...menor);
  for (let b = 0; b < blocos; b++) {
    let lo = Infinity, hi = -Infinity;
    for (let k = Math.max(0, b - 3); k <= Math.min(blocos - 1, b + 3); k++) {
      lo = Math.min(lo, menor[k]);
      hi = Math.max(hi, maior[k]);
    }
    folga[b] = Math.max(0.045 * tudo, 1.5 * TIRAS, 0.16 * (hi - lo));
  }
  const xs = [], sinais = [], extremos = [];
  let topo = 0, fundo = 0, subindo = 0;
  const cruzar = (a, b, sinal) => {
    const nivel = (p[a] + p[b]) / 2;
    let i = a;
    while (i < b && (p[i + 1] - nivel) * sinal < 0) i++;
    xs.push(i + (nivel - p[i]) / (p[i + 1] - p[i]));
    sinais.push(sinal);
    extremos.push([a, b]);
  };
  for (let i = 1; i < n; i++) {
    const f = folga[i >> 4];
    if (subindo >= 0 && p[i] > p[topo]) topo = i;
    if (subindo <= 0 && p[i] < p[fundo]) fundo = i;
    if (subindo >= 0 && p[topo] - p[i] > f) {
      if (subindo) cruzar(fundo, topo, 1);
      subindo = -1;
      fundo = i;
    } else if (subindo <= 0 && p[i] - p[fundo] > f) {
      if (subindo || fundo > topo) cruzar(topo, fundo, -1);
      subindo = 1;
      topo = i;
    }
  }
  if (subindo > 0) cruzar(fundo, topo, 1);
  if (subindo < 0) cruzar(topo, fundo, -1);
  return { xs, sinais, extremos };
}

// ---------- onde começa cada dígito ----------
// Os cortes de um código: [começo, 7 (ou 5) divisas da esquerda, 7 (ou 5) da direita, fim]. O código de cabeça para
// baixo tem os cortes no mesmo lugar; o sentido só se decide no fim, pelos dígitos.

const parecido = (a, b, tanto) => a < b * tanto && b < a * tanto;

/** Há mesmo papel claro antes do começo e depois do fim? Quem seguiu o desenho pode ter parado no meio de um código maior. */
function temMargem({ p }, cortes, { claro }) {
  const m0 = (cortes[2] - cortes[1]) / 7, m1 = (cortes.at(-2) - cortes.at(-3)) / 7;
  return [[cortes[0], -m0], [cortes.at(-1), m1]].every(([x, m]) => {
    const trechoDe = (a, b) => p.subarray(Math.max(0, Math.ceil(Math.min(x + a * m, x + b * m))), Math.max(0, Math.floor(Math.max(x + a * m, x + b * m))));
    const guarda = trechoDe(-3, 0), nivel = (Math.min(...guarda) + Math.max(...guarda)) / 2;
    // fora da imagem não se sabe: o código pode continuar
    return x + claro * m >= 0 && x + claro * m <= p.length && trechoDe(0.7, claro).every((v) => v > nivel);
  });
}

/** Quando todas as bordas aparecem, os cortes são elas: a cada quatro, um dígito. */
function cortesDasBordas({ xs, sinais }, { lado, bordas, claro }, n) {
  const achados = [];
  for (let i = 0; i + bordas <= xs.length; i++) {
    if (sinais[i] > 0) continue;
    const cortes = [xs[i]];
    for (let k = 0; k <= lado; k++) cortes.push(xs[i + 3 + 4 * k]);
    for (let k = 0; k <= lado; k++) cortes.push(xs[i + 8 + 4 * lado + 4 * k]);
    cortes.push(xs[i + bordas - 1]);
    const antes = xs[i] - (i ? xs[i - 1] : 0), depois = (xs[i + bordas] ?? n) - xs[i + bordas - 1];
    if (cortesBons(cortes, lado, antes / claro, depois / claro)) achados.push(cortes);
  }
  return achados;
}

/** O módulo muda devagar de um dígito para o outro, as guardas têm o tamanho certo e as margens não são menores que `antes` e `depois`. */
function cortesBons(cortes, lado, antes, depois) {
  const m = [];
  for (let k = 0; k < 2 * lado; k++) {
    const [a, b] = trecho(cortes, lado, k);
    m.push((b - a) / 7);
  }
  const ultimo = m.length - 1;
  if (antes < m[0] || depois < m[ultimo]) return false;
  if (!parecido((cortes[1] - cortes[0]) / 3, m[0], 1.5)) return false;
  if (!parecido((cortes.at(-1) - cortes.at(-2)) / 3, m[ultimo], 1.5)) return false;
  if (!parecido((cortes[lado + 2] - cortes[lado + 1]) / 5, (m[lado - 1] + m[lado]) / 2, 1.4)) return false;
  for (let k = 1; k <= ultimo; k++) if (!parecido(m[k], m[k - 1], 1.35)) return false;
  return true;
}

/** O trecho de 7 módulos que o pedaço k ocupa: os dígitos em ordem e, depois deles, as quatro guardas. */
function trecho(cortes, lado, k) {
  if (k < 2 * lado) return k < lado ? [cortes[k + 1], cortes[k + 2]] : [cortes[k + 2], cortes[k + 3]];
  const guarda = k - 2 * lado, [a, b] = trecho(cortes, lado, [0, lado - 1, lado, 2 * lado - 1][guarda]), m = (b - a) / 7;
  return guarda % 2 ? [b - m, b + 6 * m] : [a - 6 * m, a + m];
}

/** Pares de bordas que podem ser o começo e o fim de um código em que não dá para contar todas as barras. */
function pontas(perfil, { xs, sinais, extremos }, formato) {
  const { modulos, bordas, claro } = formato, achadas = [];
  for (let i = 0; i < xs.length; i++) {
    if (sinais[i] > 0) continue;
    const antes = xs[i] - (i ? xs[i - 1] : 0);
    let vao = 0; // o maior claro lá dentro: num código passa pouco de 4 módulos, a não ser que o reflexo tenha coberto barras
    for (let j = i + 1; j < xs.length && j < i + bordas + 12; j += 2) {
      const m = (xs[j] - xs[i]) / modulos, depois = (xs[j + 1] ?? perfil.p.length) - xs[j], maior = vao;
      vao = Math.max(vao, depois);
      if (antes < claro * m) break;
      if (j < i + bordas / 2 || m < 1.2 || depois < claro * m) continue;
      const x0 = beira(perfil.p, ...extremos[i]), x1 = beira(perfil.p, extremos[j][1], extremos[j][0]);
      let cara = caraDeGuarda(perfil, x0 - 3 * m, m, 0);
      if (cara < 0.6) cara += caraDeGuarda(perfil, x1 - 4 * m, m, 3);
      if (cara < 0.8) achadas.push({ perfil, formato, x0, x1, ordem: cara + Math.min(0.5, 0.1 * Math.max(0, maior / m - 5)) });
    }
  }
  return achadas;
}

/** Onde a margem clara acaba. Borrada, a guarda é um degrau cinza entre a margem e a barra seguinte: a borda cai depois dela. */
function beira(p, claro, escuro) {
  const passo = Math.sign(escuro - claro), nivel = 0.7 * p[claro] + 0.3 * p[escuro];
  let i = claro;
  while (p[i + passo] > nivel) i += passo;
  return i + passo * (p[i] - nivel) / (p[i] - p[i + passo]);
}

/** 0 = igual ao desenho da guarda, nítido ou borrado; 1 = nada a ver. */
function caraDeGuarda(perfil, x, modulo, guarda) {
  const forca = medir(perfil, x, x + 7 * modulo) || 1;
  return 1 - Math.max(...MODELOS.map((m) => semelhanca(m[NORMAL].guardas[guarda], 0, 1))) ** 2 / forca;
}

const medida = new Float64Array(FATIAS);

/** O trecho [a, b] em 14 fatias, com média zero, em `medida`; devolve a força do desenho (a soma dos quadrados). */
function medir({ p, soma }, a, b) {
  const passo = (b - a) / FATIAS, fim = p.length - 1e-6;
  let anterior = 0, media = 0;
  for (let i = 0; i <= FATIAS; i++) {
    const x = Math.min(fim, Math.max(0, a + i * passo + 0.5)), j = x | 0, ate = soma[j] + (x - j) * p[j];
    if (i) medida[i - 1] = (ate - anterior) / passo;
    if (i) media += medida[i - 1] / FATIAS;
    anterior = ate;
  }
  let forca = 0;
  for (let i = 0; i < FATIAS; i++) {
    medida[i] -= media;
    forca += medida[i] * medida[i];
  }
  return forca;
}

/** Quanto `medida` se parece com o modelo que começa em `de`; com sinal -1, com o negativo dele. */
function semelhanca(modelo, de, sinal) {
  let s = 0;
  for (let i = 0; i < FATIAS; i++) s += medida[i] * modelo[de + i];
  return Math.max(0, s * sinal);
}

/** O que sobra do trecho [a, b] depois do dígito que melhor o explica. É onde o tempo vai: a conta aberta leva metade do que levaria um laço. */
function sobra(perfil, a, b, digitos, sinal) {
  const forca = medir(perfil, a, b);
  const m0 = medida[0], m1 = medida[1], m2 = medida[2], m3 = medida[3], m4 = medida[4], m5 = medida[5], m6 = medida[6];
  const m7 = medida[7], m8 = medida[8], m9 = medida[9], m10 = medida[10], m11 = medida[11], m12 = medida[12], m13 = medida[13];
  let melhor = 0;
  for (let k = 0; k < digitos.length; k += FATIAS) {
    const s = m0 * digitos[k] + m1 * digitos[k + 1] + m2 * digitos[k + 2] + m3 * digitos[k + 3] + m4 * digitos[k + 4]
      + m5 * digitos[k + 5] + m6 * digitos[k + 6] + m7 * digitos[k + 7] + m8 * digitos[k + 8] + m9 * digitos[k + 9]
      + m10 * digitos[k + 10] + m11 * digitos[k + 11] + m12 * digitos[k + 12] + m13 * digitos[k + 13];
    if (s * sinal > melhor) melhor = s * sinal;
  }
  return forca - melhor * melhor;
}

// A força de um dígito comum, e o máximo que um só pode custar: o reflexo que estoura dois ou três não condena a linha.
const mediana = (v) => [...v].sort((a, b) => a - b)[v.length >> 1] || 1;
const TETO = 0.6;

const PASSOS = [0.93, 1, 1.07];
const CAMINHOS = 5;

/** Segue o código de ponta a ponta, dígito a dígito, deixando o módulo mudar aos poucos (lata, pacote amassado). */
function seguir({ perfil, formato: { lado, modulos }, x0, x1 }, folego) {
  const m = (x1 - x0) / modulos, { digitos } = MODELOS[1][NORMAL];
  const base = mediana(Array.from({ length: 2 * lado }, (_, k) => medir(perfil, x0 + (3 + 7 * k) * m, x0 + (10 + 7 * k) * m)));
  let caminhos = [0.75, 0.87, 1, 1.13, 1.27].map((f) => {
    const w = m * f, x = x0 + 3 * w;
    return { x, w, custo: caraDeGuarda(perfil, x - 6 * w, w, 0), veio: null };
  });
  for (let k = 0; k < 2 * lado; k++) {
    if (folego.passos-- <= 0) return null;
    const novos = [];
    for (const c of caminhos) {
      const de = c.x + (k === lado ? 5 * c.w : 0);
      if (k === lado) c.custo += caraDeGuarda(perfil, de - 6 * c.w, c.w, 2);
      for (const f of PASSOS) {
        const w = c.w * f, x = de + 7 * w;
        const custo = c.custo + Math.min(TETO, sobra(perfil, de, x, digitos, k < lado ? 1 : -1) / base) + 4 * (f - 1) ** 2;
        novos.push({ x, w, custo, veio: c });
      }
    }
    novos.sort((a, b) => a.custo - b.custo);
    caminhos = [];
    for (const c of novos) {
      if (caminhos.some((o) => Math.abs(o.x - c.x) < 0.25 * m && Math.abs(o.w - c.w) < 0.06 * m)) continue;
      if (caminhos.push(c) === CAMINHOS) break;
    }
    if (caminhos[0].custo > 0.4 * (k + 1) + 0.5) return null;
  }
  // x1 só serviu para o primeiro palpite de módulo: quem diz onde o código acaba é a guarda
  for (const c of caminhos) c.custo += caraDeGuarda(perfil, c.x - c.w, c.w, 3);
  const melhor = caminhos.reduce((a, b) => (b.custo < a.custo ? b : a));
  if (melhor.custo > 0.36 * 2 * lado) return null;
  const cortes = [melhor.x + 3 * melhor.w];
  for (let c = melhor, k = 2 * lado; c; c = c.veio, k--) {
    cortes.unshift(c.x);
    if (k === lado) cortes.splice(1, 0, c.x + 5 * c.w);
  }
  return [x0, ...cortes];
}

/** Empurra cada divisa um tantinho para onde os pedaços que ela separa (dois dígitos, ou um e a guarda) encaixam melhor. */
function ajustar(perfil, cortes, lado, modelo) {
  const n = 2 * lado, m = (cortes.at(-1) - cortes[0]) / (7 * n + 11);
  const custo = (k) => {
    const [a, b] = trecho(cortes, lado, k);
    return k < n ? sobra(perfil, a, b, modelo.digitos, k < lado ? 1 : -1) : medir(perfil, a, b) - semelhanca(modelo.guardas[k - n], 0, 1) ** 2;
  };
  for (const passo of [0.25, 0.12]) {
    for (let i = 1; i <= n + 2; i++) {
      const um = i <= lado + 1 ? i - 2 : i - 3, guarda = [1, lado + 1, lado + 2, n + 2].indexOf(i);
      const vizinhos = guarda < 0 ? [um, um + 1] : [guarda % 2 ? um : um + 1, n + guarda];
      const x = cortes[i], total = () => custo(vizinhos[0]) + custo(vizinhos[1]);
      let menor = total(), fica = x;
      for (const s of [-passo, passo]) {
        cortes[i] = x + s * m;
        const c = total();
        if (c < menor) [menor, fica] = [c, cortes[i]];
      }
      cortes[i] = fica;
    }
  }
  return cortes;
}

// ---------- que dígito é cada um ----------

/** Quanto cada desenho deixa sem explicar em cada posição, com o borrão e a tinta que melhor servem à linha toda. */
function avaliar(perfil, cortes, lado) {
  const n = 2 * lado, medidas = [], forcas = [];
  for (let k = 0; k < n + 4; k++) {
    forcas.push(medir(perfil, ...trecho(cortes, lado, k)));
    medidas.push(medida.slice());
  }
  const base = mediana(forcas.slice(0, n));
  const comModelo = (borrao, tinta) => {
    // do lado direito as cores são trocadas: a tinta que engrossa a barra ali engrossa o claro do desenho
    const modelo = MODELOS[borrao][tinta], espelho = MODELOS[borrao][TINTAS.length - 1 - tinta];
    const tabela = new Float64Array(n * 20), guardas = [];
    let total = 0;
    for (let k = 0; k < n + 4; k++) {
      medida.set(medidas[k]);
      let menor = Infinity;
      if (k >= n) menor = guardas[k - n] = Math.min(TETO, (forcas[k] - semelhanca(modelo.guardas[k - n], 0, 1) ** 2) / base);
      for (let d = 0; d < 20 && k < n; d++) {
        const s = k < lado ? semelhanca(modelo.digitos, d * FATIAS, 1) : semelhanca(espelho.digitos, d * FATIAS, -1);
        tabela[k * 20 + d] = Math.min(TETO, (forcas[k] - s * s) / base);
        menor = Math.min(menor, tabela[k * 20 + d]);
      }
      total += menor;
    }
    return { total, tabela, guardas, modelo, borrao };
  };
  const melhorDe = (lista) => lista.reduce((a, b) => (b.total < a.total ? b : a));
  const { borrao } = melhorDe(BORROES.map((_, b) => comModelo(b, NORMAL)));
  const porTinta = TINTAS.map((_, t) => comModelo(borrao, t)), melhor = melhorDe(porTinta), t = porTinta.indexOf(melhor);
  // cada dígito pode ter um tico mais ou menos de tinta: o que só essa diferença separa (o 1 do 7, o 2 do 8) não tem folga
  const perto = porTinta.slice(Math.max(0, t - 1), t + 2).map((x) => x.tabela);
  return { ...melhor, tabela: melhor.tabela.map((_, i) => Math.min(...perto.map((x) => x[i]))) };
}

/** O código que a tabela diz, num sentido, com a folga do dígito mais apertado (só ela, e perto do que ele deixou sem explicar) e o custo médio. */
function decidir(tabela, lado, avesso) {
  let digitos = '', paridade = '', folga = Infinity, nitidez = Infinity, custo = 0;
  for (let i = 0; i < 2 * lado; i++) {
    // de cabeça para baixo a direita vem primeiro, e o que era L parece G
    const k = avesso ? 2 * lado - 1 - i : i, dosDois = lado === 6 && i < lado;
    const de = dosDois || !avesso ? 0 : 10, ate = dosDois || avesso ? 20 : 10;
    let um = -1, c1 = Infinity, c2 = Infinity;
    for (let d = de; d < ate; d++) {
      const c = tabela[k * 20 + d];
      if (c < c1) [um, c2, c1] = [d, c1, c];
      else if (c < c2) c2 = c;
    }
    digitos += um % 10;
    if (dosDois) paridade += um < 10 !== avesso ? 'L' : 'G';
    folga = Math.min(folga, c2 - c1);
    nitidez = Math.min(nitidez, (c2 - c1) / (c1 + 0.05));
    custo += c1 / (2 * lado);
  }
  const primeiro = PARIDADES.indexOf(paridade);
  return { codigo: lado === 4 ? digitos : primeiro + digitos, folga, nitidez, custo, avesso };
}

/** O sentido que explica melhor; `certo` diz se a paridade e o verificador fecham. */
function lerTabela(tabela, lado) {
  const [a, b] = [false, true].map((avesso) => decidir(tabela, lado, avesso)), melhor = a.custo < b.custo ? a : b;
  return { ...melhor, certo: digitoCerto(melhor.codigo) };
}

// ---------- a leitura ----------

const NITIDO = 0.12; // folga com que um dígito não é mais dúvida
const VOTOS = 3; // linhas que leram, cada uma sozinha, o mesmo código

/** Junta as linhas que viram um código no mesmo lugar: um dígito que o reflexo apagou numa aparece na outra. */
function criarSoma() {
  const grupos = [];
  return (perfil, formato, cortes) => {
    const { lado } = formato;
    let l = avaliar(perfil, cortes, lado), d = lerTabela(l.tabela, lado);
    // no desfoque a borda sai do lugar, e quem seguiu o desenho foi de meio em meio módulo
    if ((!d.certo || d.folga < NITIDO) && l.total < 0.5 * (2 * lado + 4)) {
      l = avaliar(perfil, ajustar(perfil, cortes, lado, l.modelo), lado);
      d = lerTabela(l.tabela, lado);
    }
    const media = l.total / (2 * lado + 4), de = perfil.de + cortes[0], ate = perfil.de + cortes.at(-1);
    if (media > 0.3 || !temMargem(perfil, cortes, formato)) return { serve: false };
    const perto = 0.04 * (ate - de);
    let g = grupos.find((o) => o.lado === lado && Math.abs(o.de - de) < perto && Math.abs(o.ate - ate) < perto);
    if (!g) grupos.push(g = { lado, tabela: new Float64Array(l.tabela.length), guardas: [0, 0, 0, 0], linhas: [] });
    const lida = { serve: true, boa: media < 0.15, de, ate };
    // a mesma linha, a que se chegou por outro palpite, não é mais um voto
    if (g.linhas.some((o) => o.perfil === perfil)) return lida;
    Object.assign(g, { de, ate });
    g.linhas.push({ perfil, cortes, codigo: d.certo && d.codigo });
    l.tabela.forEach((c, i) => { g.tabela[i] += c; });
    l.guardas.forEach((c, i) => { g.guardas[i] += c; });
    return { ...lida, ...concluir(g) };
  };
}

/** { lido } quando há certeza; { errado: true } quando está nítido e a conta não fecha: insistir seria esperar um acaso. */
function concluir({ lado, tabela, guardas, linhas }) {
  const n = linhas.length;
  if (n < 2) return {};
  const d = lerTabela(tabela.map((x) => x / n), lado), votos = linhas.filter((l) => l.codigo === d.codigo);
  const contra = linhas.filter((l) => l.codigo && l.codigo !== d.codigo).length;
  const guarda = guardas.reduce((s, x) => s + x) / 4 / n;
  if (!d.certo) return { errado: n > 2 && d.folga > NITIDO && d.custo < 0.1 };
  // Folga menor que o custo é desenho que só lembra o dos dígitos: um Code 39 com chuvisco encaixou em doze linhas seguidas
  // e a conta fechou (folga 0,06, custo 0,16). Nas 640 imagens lidas certo da medição, muitas borradas, ela nunca foi menor.
  if (votos.length < VOTOS || votos.length <= 2 * contra || d.folga < Math.max(0.06, d.custo) || d.nitidez < 0.25 || d.custo > 0.2 || guarda > 0.5) return {};
  const { perfil: p, cortes } = votos[0], [a, b] = d.avesso ? [cortes.at(-1), cortes[0]] : [cortes[0], cortes.at(-1)];
  return { lido: {
    codigo: lado === 6 && d.codigo[0] === '0' ? d.codigo.slice(1) : d.codigo,
    x0: p.x + a * p.dx, y0: p.y + a * p.dy, x1: p.x + b * p.dx, y1: p.y + b * p.dy,
  } };
}

const PASSA = 3; // linhas que decidem se a mancha merece as outras

/** Tenta os cortes que saem das bordas contadas de um perfil. `recusou` diz se já deu para desistir da mancha. */
function lerPelasBordas(perfil, m, somar, recusou) {
  let bordas = acharBordas(perfil.p), serviu = false;
  // com pouca luz o chuvisco cria bordas; alisar as desfaz, mas só cabe onde as barras são largas
  for (let liso = 0; liso < 2 && !serviu; liso++) {
    const cabem = FORMATOS.filter(({ modulos }) => !liso || 2 * m.meio > 2.7 * modulos);
    if (!cabem.length) break;
    if (liso) bordas = acharBordas(alisar(perfil.p));
    for (const formato of cabem) {
      for (const cortes of cortesDasBordas(bordas, formato, perfil.p.length)) {
        const { lido, errado, serve } = somar(perfil, formato, cortes);
        if (lido || errado || (!serve && recusou())) return { lido, acabou: true };
        serviu ||= serve;
      }
    }
  }
  return { bordas, serviu };
}

/** Segue o desenho a partir dos melhores pares de pontas, enquanto houver fôlego. */
function lerPelasPontas(pares, perfis, somar, folego) {
  // o mesmo começo errado aparece em todas as linhas: se já falhou em duas com um módulo parecido, a vez é de outro
  const falhas = [], igual = (a, b) => a.formato === b.formato && Math.abs(a.x0 - b.x0) < 0.02 * (a.x1 - a.x0) && parecido(a.x1 - a.x0, b.x1 - b.x0, 1.12);
  pares.sort((a, b) => a.ordem - b.ordem);
  let mostrou = false;
  while (pares.length && folego.passos > 0) {
    const par = pares.shift();
    if (falhas.filter((o) => igual(par, o)).length > 1) continue;
    const cortes = seguir(par, folego), { serve, boa, de, ate, lido, errado } = cortes ? somar(par.perfil, par.formato, cortes) : {};
    if (lido || errado) return lido;
    if (!serve) falhas.push(par);
    if (!boa || mostrou) continue;
    // achou onde o código começa e acaba: as outras linhas vão direto ao lugar
    mostrou = true;
    folego.passos += 100;
    pares.unshift(...perfis.filter((p) => p !== par.perfil).map((perfil) => ({ perfil, formato: par.formato, x0: de - perfil.de, x1: ate - perfil.de })));
  }
  return null;
}

/** O código de uma mancha: primeiro contando bordas, que é rápido; se não der, seguindo o desenho. */
function lerMancha(imagem, m, folego, linhas) {
  const alto = m.altura(0.96) - m.altura(0.04), quantas = Math.max(PASSA, Math.min(linhas, Math.floor(alto / 9)));
  // do meio para as beiradas
  const alturas = Array.from({ length: quantas }, (_, i) => m.altura(0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) / (quantas + 1)));
  const somar = criarSoma(), pares = [], perfis = [];
  let serviram = 0, recusas = 0;
  // barras nítidas que não são dígitos: é outro tipo de código, ou um pano listrado
  const recusou = () => ++recusas > 3 && !serviram;
  for (let i = 0; i < alturas.length; i++) {
    const perfil = tirarPerfil(imagem, m, alturas[i]);
    if (!perfil) continue;
    const { lido, acabou, bordas, serviu } = lerPelasBordas(perfil, m, somar, recusou);
    if (acabou) return lido;
    perfis.push(perfil);
    if (!serviu) pares.push(...FORMATOS.flatMap((formato) => pontas(perfil, bordas, formato)));
    // esta serviu: as vizinhas, que não repetem nenhum ponto dela, confirmam ou desmentem
    else if (serviram++ < 3) alturas.splice(i + 1, 0, alturas[i] - TIRAS - 1, alturas[i] + TIRAS + 1);
    if (i === PASSA - 1 && !serviram && !pares.length) return null;
  }
  return lerPelasPontas(pares, perfis, somar, folego);
}

/** A mesma mancha, atravessada um pouco de viés: com perspectiva forte, ou letras em volta, a direção sai torta. */
function girar(m, angulo) {
  const v = m.altura(0.5), x = m.u * m.dx - v * m.dy, y = m.u * m.dy + v * m.dx;
  const c = Math.cos(angulo), s = Math.sin(angulo), dx = m.dx * c - m.dy * s, dy = m.dx * s + m.dy * c;
  return { ...m, dx, dy, u: x * dx + y * dy, altura: (parte) => m.altura(parte) - v + y * dx - x * dy };
}

/** A imagem pela metade: junta a luz de quatro pontos, que é menos chuvisco e menos desfoque por ponto. */
function reduzir({ cinza, largura, altura }) {
  const l = largura >> 1, a = altura >> 1, menor = new Uint8Array(l * a);
  for (let y = 0, j = 0; y < a; y++) {
    for (let x = 0, i = 2 * y * largura; x < l; x++, i += 2) menor[j++] = (cinza[i] + cinza[i + 1] + cinza[i + largura] + cinza[i + largura + 1] + 2) >> 2;
  }
  return { cinza: menor, largura: l, altura: a };
}

/** Uma foto só, sem próximo quadro para tentar de novo: mais manchas, mais direções e a imagem também pela metade. */
function lerFoto(imagem) {
  for (const giro of [0, 0.05, -0.05]) {
    for (const m of acharManchas(imagem, giro ? 4 : 12)) {
      const lido = lerMancha(imagem, girar(m, giro), { passos: 400 }, 15);
      if (lido) return lido;
    }
  }
  if (Math.min(imagem.largura, imagem.altura) < 400) return null;
  const lido = lerFoto(reduzir(imagem));
  return lido && { codigo: lido.codigo, x0: 2 * lido.x0, y0: 2 * lido.y0, x1: 2 * lido.x1, y1: 2 * lido.y1 };
}

/** O código de barras que está na imagem (um byte por ponto), e as pontas da linha em que ele foi lido; ou null. */
export function lerCodigo(cinza, largura, altura, { aFundo = false } = {}) {
  const imagem = { cinza, largura, altura };
  if (aFundo) return lerFoto(imagem);
  for (const [i, m] of acharManchas(imagem, 5).entries()) {
    const lido = lerMancha(imagem, m, { passos: 120 / (i + 1) }, i < 2 ? 9 : 5);
    if (lido) return lido;
  }
  return null;
}

/** Junta os quadros da câmera: ver() devolve o código quando `precisa` quadros a mais disseram ele do que qualquer outra coisa. */
export function criarLeitura({ precisa = 2 } = {}) {
  let vistos = [];
  return {
    ver(resultado) {
      // o quadro em que nada se leu só empurra os antigos para fora: em uns 12 quadros a pessoa já pode ter trocado de produto
      vistos = [...vistos, resultado?.codigo ?? null].slice(-6 * precisa);
      const codigo = vistos.at(-1), saldo = vistos.reduce((n, c) => n + (c === null ? 0 : c === codigo ? 1 : -1), 0);
      return codigo !== null && saldo >= precisa ? codigo : null;
    },
    limpar() { vistos = []; },
  };
}
