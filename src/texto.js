// Normalização de texto para casar nomes de produto: sem acento, minúsculo, sem pontuação.

export function normalizar(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9,.% ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Mercearia > Grãos e Cereais" -> "mercearia > graos e cereais". */
export const normalizarCategoria = (c) => String(c || '').split('>').map((x) => normalizar(x)).filter(Boolean).join(' > ');

const VAZIAS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'com', 'para', 'pra', 'em', 'no', 'na', 'a', 'o', 'os', 'as',
  'um', 'uma', 'tipo', 'sabor', 'c', 'p', 'ao',
]);

export function palavras(s) {
  return normalizar(s).replace(/[.,%]/g, ' ').split(' ').filter(Boolean);
}

export function tokens(s) {
  return palavras(s).filter((t) => !VAZIAS.has(t));
}

// "preço": R$ 12,90
export const brl = (v) =>
  v == null ? '' : 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export const pct = (f) => `${Math.round(Math.abs(f) * 100)}%`;

// Distância de edição (Damerau-Levenshtein restrita) com corte: devolve max+1 se passar de max.
export function distancia(a, b, max = 2) {
  if (a === b) return 0;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let ant2 = null;
  let ant = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const cur = [i];
    let menor = i;
    for (let j = 1; j <= lb; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + custo);
      if (ant2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, ant2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < menor) menor = v;
    }
    if (menor > max) return max + 1;
    ant2 = ant;
    ant = cur;
  }
  return ant[lb];
}

// A frase aparece no texto como palavras inteiras? (os dois já normalizados)
export function contemFrase(texto, frase) {
  if (!frase) return false;
  const i = texto.indexOf(frase);
  if (i < 0) return false;
  let pos = i;
  while (pos >= 0) {
    const antes = pos === 0 || texto[pos - 1] === ' ';
    const fim = pos + frase.length;
    const depois = fim === texto.length || texto[fim] === ' ' || texto[fim] === 's';
    if (antes && depois) return true;
    pos = texto.indexOf(frase, pos + 1);
  }
  return false;
}

// Alguma palavra do texto começa com o token? ("nesc" casa "nescau")
export function contemPrefixo(texto, token) {
  if (texto.startsWith(token)) return true;
  return texto.includes(' ' + token);
}

// "Macarrão com Ovos" não é ovo; "Biscoito sabor Chocolate" não é chocolate
const INGREDIENTE = new Set(['com', 'c', 'sabor', 'sabores', 'aroma', 'recheio', 'recheado', 'recheada', 'cobertura', 'coberto', 'coberta', 'gosto']);

/** O termo só aparece no nome como ingrediente ou sabor de outro produto? */
export function soComoIngrediente(nome, termos) {
  const n = ` ${nome} `;
  let achou = false;
  for (const t of termos) {
    let i = n.indexOf(` ${t} `);
    while (i >= 0) {
      achou = true;
      const antes = n.slice(0, i).trim().split(' ').pop();
      if (!INGREDIENTE.has(antes)) return false;
      i = n.indexOf(` ${t} `, i + 1);
    }
  }
  return achou;
}

// Setor canônico a partir do nome do departamento de cada mercado. Nas farmácias os sites não se parecem
// (um tem 1.600 departamentos, outro tem 8), então cada coletor já traduz o departamento e grava o nome do
// setor no primeiro nível da categoria.
const SETORES = [
  ['hortifruti', /horti|frutas|legumes|verduras/],
  ['carnes', /carne|aves|peixe|acougue/],
  ['frios', /frio|laticinio|congelad|rotisserie/],
  ['padaria', /padaria|paes|bolos|matinais|cafeteria/],
  ['bebidas', /bebida/],
  ['limpeza', /limpeza|lavanderia/],
  ['higiene', /higiene|perfumaria|beleza|bebe|drogaria|bem estar/],
  ['pet', /pet/],
  ['mercearia', /mercearia|bomboniere|suplemento|marca propria|food service|select/],
  ['casa', /bazar|utilidade|descartave|eletr|papelaria|jardin|flores|automotivo|vestuario|esporte|brinde/],
];
export const NOME_SETOR = {
  mercearia: 'Mercearia', bebidas: 'Bebidas', frios: 'Frios e congelados', carnes: 'Carnes',
  hortifruti: 'Hortifrúti', padaria: 'Padaria', limpeza: 'Limpeza', higiene: 'Higiene e beleza',
  pet: 'Pet', casa: 'Casa e bazar',
  // só nas farmácias
  medicamentos: 'Medicamentos', vitaminas: 'Vitaminas e suplementos', saude: 'Curativos e aparelhos', pele: 'Pele',
  cabelos: 'Cabelos', pessoal: 'Higiene pessoal', bebe: 'Mãe e bebê',
  outros: 'Outros',
};
const POR_NOME = new Map(Object.entries(NOME_SETOR).map(([slug, nome]) => [normalizar(nome), slug]));

/** @param {'mercado'|'farmacia'} tipo de loja de onde veio a categoria */
export function setorDe(categoriaNorm, tipo = 'mercado') {
  const topo = (categoriaNorm || '').split(' > ')[0];
  if (tipo === 'farmacia') return POR_NOME.get(topo) ?? 'outros';
  for (const [slug, re] of SETORES) if (re.test(topo)) return slug;
  return 'outros';
}
