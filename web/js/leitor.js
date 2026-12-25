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

