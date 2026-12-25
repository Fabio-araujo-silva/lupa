// O histórico fora do banco: CSV comprimido, que qualquer programa abre hoje e vai abrir daqui a dez anos.
//
// Serve para analisar (Python, R, Excel) e para não perder a história se um dia o banco sumir. O banco já entrega o
// texto pronto, em páginas: linha por linha, a mesma cópia gastaria o dobro do que a Neon grátis deixa sair no mês.

import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { lerMeta } from './banco.js';
import { hojeSP } from './tempo.js';

const PAGINA = 2000; // produtos de cada vez

const valor = (c) => `COALESCE((${c})::text, '')`;
const texto = (c) => `COALESCE('"' || replace(${c}, '"', '""') || '"', '')`;
const numero = (c) => valor(`trim_scale(round((${c})::numeric, 4))`);

/** Cada arquivo: as colunas (nome -> como sai), de onde vêm, a coluna que divide em páginas e, se não é tudo, só o quê. */
const PRECOS = {
  colunas: {
    loja: valor('h.fonte_id'), item: valor('h.item_id'), desde: valor('h.desde'), ate: valor('h.ate'), preco: numero('h.preco'), preco_de: numero('h.preco_de'),
    anunciada: valor('COALESCE(h.anunciada, 0)'), selo: texto('h.selo'), preco_atacado: numero('h.preco_atacado'), qtd_atacado: valor('h.qtd_atacado'),
    disponivel: valor('COALESCE(h.disponivel, 1)'), dias_vistos: valor('h.obs'), kg: numero('k.kg'),
  },
  de: `historico h LEFT JOIN LATERAL (SELECT kg FROM pesos WHERE item_id = h.item_id ORDER BY desde DESC LIMIT 1) k ON true`,
  chave: 'h.item_id', ordem: 'h.item_id, h.desde', so: 'h.fonte_id = ?3 AND h.ano = ?4',
};
const ARQUIVOS = {
  lojas: {
    colunas: {
      loja: valor('f.id'), mercado: valor('f.mercado'), nome: texto('f.nome'), cidade: texto('p.nome'), uf: valor('p.uf'), ativa: valor('f.ativa'),
      primeira_coleta: valor('f.primeira_coleta'), ultima_coleta: valor('f.ultima_coleta'),
    },
    de: 'fontes f LEFT JOIN pracas p ON p.slug = f.praca', chave: 'f.id', ordem: 'f.id',
  },
  produtos: {
    colunas: {
      item: valor('i.id'), mercado: valor('i.mercado'), codigo_no_site: texto('i.id_externo'), codigo_de_barras: valor('p.ean'), produto: valor('i.produto_id'),
      nome: texto('i.nome'), marca: texto('i.marca'), categoria: texto('i.categoria'), tamanho: numero('i.gram_total'), unidade: valor('i.gram_un'),
      visto_primeiro: valor('i.visto_primeiro'), visto_ultimo: valor('i.visto_ultimo'),
    },
    de: 'itens i LEFT JOIN produtos p ON p.id = i.produto_id', chave: 'i.id', ordem: 'i.id',
  },
  nomes: {
    colunas: { item: valor('n.item_id'), ate: valor('n.ate'), nome: texto('n.nome'), codigo_de_barras: valor('n.ean') },
    de: 'nomes n', chave: 'n.item_id', ordem: 'n.item_id, n.ate',
  },
  tamanhos: {
    colunas: { item: valor('e.item_id'), desde: valor('e.dia'), tamanho: numero('e.gram_total'), unidade: valor('e.gram_un'), nome: texto('e.nome') },
    de: 'embalagens e', chave: 'e.item_id', ordem: 'e.item_id, e.dia',
    so: 'e.item_id IN (SELECT item_id FROM embalagens GROUP BY item_id HAVING COUNT(*) > 1)', // o de quem nunca mudou está em produtos
  },
  pesos: { colunas: { item: valor('k.item_id'), desde: valor('k.desde'), kg: numero('k.kg') }, de: 'pesos k', chave: 'k.item_id', ordem: 'k.item_id, k.desde' },
  leituras: {
    colunas: { loja: valor('c.fonte_id'), dia: valor('c.dia'), resultado: valor('c.status'), produtos: valor('c.produtos') },
    de: 'coletas c', chave: 'c.id', ordem: 'c.id',
  },
};

/** O arquivo em páginas: { linhas, n }. */
async function* paginas(db, { colunas, de, chave, ordem, so = 'true' }, ...args) {
  const { ultimo } = await db.prepare(`SELECT GREATEST(${['itens', 'fontes', 'coletas'].map((x) => `(SELECT MAX(id) FROM ${x})`).join(', ')}) AS ultimo`).get();
  const ler = db.prepare(`SELECT string_agg(${Object.values(colunas).join(" || ',' || ")}, chr(10) ORDER BY ${ordem}) AS linhas, COUNT(*) AS n
    FROM ${de} WHERE ${chave} > ?1 AND ${chave} <= ?2 AND ${so}`);
  for (let id = 0; id < ultimo; id += PAGINA) yield ler.get(id, id + PAGINA, ...args);
}

async function* emSequencia(...fontes) { for (const f of fontes) yield* f; }

/** Grava em `<arquivo>.parte`. @returns {Promise<number>} quantas linhas */
async function escrever(arquivo, colunas, partes) {
  const gz = createGzip();
  const fim = pipeline(gz, fs.createWriteStream(`${arquivo}.parte`));
  let n = 0;
  gz.write(`${Object.keys(colunas).join(',')}\n`);
  for await (const p of partes) {
    if (!p.n) continue;
    n += p.n;
    if (!gz.write(`${p.linhas}\n`)) await once(gz, 'drain');
  }
  gz.end();
  await fim;
  return n;
}

/** O índice da cópia que já está na pasta. Sem ele não há o que conferir, e um banco vazio trocaria uma cópia boa. */
function lerIndice(indice, leiaMe) {
  try { return JSON.parse(fs.readFileSync(indice, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT' && !fs.existsSync(leiaMe)) return {}; // pasta nova
    throw new Error(`O índice da cópia (${indice}) sumiu ou está estragado. Os CSV dela continuam bons: guarde essa pasta e copie para outra.`);
  }
}

/**
 * Copia o histórico inteiro para uma pasta. O ano que já terminou (e já tem cópia) não é pedido de novo ao banco.
 * @returns {Promise<Record<string, {linhas:number, em:string}>>} o que ficou em cada arquivo
 */
export async function exportar(db, pasta, { hoje = hojeSP() } = {}) {
  fs.mkdirSync(pasta, { recursive: true });
  const onde = (nome) => path.join(pasta, nome), indice = onde('resumo.json'), leiaMe = onde('LEIA-ME.txt');
  const antes = lerIndice(indice, leiaMe), banco = await lerMeta(db, 'banco');
  if ((antes.banco ?? banco) !== banco) throw new Error(`A cópia de ${pasta} é de outro banco, onde os produtos têm outros números. Não troquei nada: copie este para outra pasta.`);
  const novos = {};
  for (const [nome, a] of Object.entries(ARQUIVOS)) novos[`${nome}.csv.gz`] = { linhas: await escrever(onde(`${nome}.csv.gz`), a.colunas, paginas(db, a)), em: hoje };

  const lojas = (await db.prepare('SELECT id FROM fontes ORDER BY id').all()).map((f) => f.id);
  const anos = await db.prepare('SELECT DISTINCT ano::int AS ano FROM precos_antigos UNION SELECT DISTINCT left(ate, 4)::int FROM precos ORDER BY ano').all();
  const velhos = {};
  for (const { ano } of anos) {
    const nome = `precos-${ano}.csv.gz`;
    // em janeiro o último período de dezembro ainda pode ser esticado (e mudar de ano); em fevereiro, não mais
    if (antes[nome]?.em >= `${ano + 1}-02-01` && fs.existsSync(onde(nome))) { velhos[nome] = antes[nome]; continue; }
    const partes = lojas.map((id) => paginas(db, PRECOS, id, ano));
    novos[nome] = { linhas: await escrever(onde(nome), PRECOS.colunas, emSequencia(...partes)), em: hoje };
  }

  // a história só cresce: se encolheu, este não é o banco de sempre, e a cópia boa fica
  const depois = { ...velhos, ...novos };
  const soma = (r, prefixo) => Object.entries(r).reduce((s, [nome, a]) => s + (nome.startsWith(prefixo) ? a.linhas : 0), 0);
  for (const parte of ['precos-', 'produtos']) {
    if (soma(depois, parte) >= soma(antes, parte)) continue;
    for (const nome of Object.keys(novos)) fs.rmSync(`${onde(nome)}.parte`);
    throw new Error(`Este banco tem menos história que a cópia de ${pasta} (${soma(depois, parte)} linhas de ${parte.replace('-', '')}, eram ${soma(antes, parte)}). Não troquei nada.`);
  }
  for (const nome of Object.keys(novos)) fs.renameSync(`${onde(nome)}.parte`, onde(nome));
  fs.writeFileSync(`${indice}.parte`, `${JSON.stringify({ banco, ...depois }, null, 2)}\n`, { flush: true });
  fs.renameSync(`${indice}.parte`, indice);
  fs.writeFileSync(leiaMe, LEIA_ME); // por último: onde ele está, o índice já esteve
  return depois;
}

const LEIA_ME = `O histórico de preços da Lupa.

São tabelas em CSV (vírgula, ponto decimal, datas AAAA-MM-DD, UTF-8), comprimidas com gzip.

precos-AAAA    quanto cada produto custou em cada loja. Uma linha é um período em que nada mudou, do dia "desde" ao dia
               "ate"; ela fica no arquivo do ano em que o período terminou.
                 preco         o que se paga por unidade
                 preco_de      o "de" do anúncio "de/por"
                 anunciada     1 = a loja anunciava como oferta
                 disponivel    0 = em falta. Aí o preço pode ser inventado pelo site: não use
                 dias_vistos   em quantos dias do período o produto foi mesmo visto na loja
                 kg            só no que se vende por peso: a unidade tem este peso (preco / kg = preço do quilo). Se ele
                               muda, os anos já copiados ficam na medida antiga: o exemplo abaixo põe tudo na de hoje
produtos       o que é cada "item", como estava na última vez em que foi visto. O mesmo produto em lojas diferentes
               tem o mesmo número em "produto". "tamanho" vem em g, ml ou un.
               "codigo_de_barras" vem sem os zeros da frente, que cada loja escreve de um jeito.
lojas          o que é cada "loja"
nomes          o que o item já foi: o nome e o código de barras que tinha até o dia "ate". Num dia qualquer vale a primeira
               linha dali em diante; se não há, o que está em produtos
tamanhos       só de quem mudou de tamanho: cada um que o item já teve, e desde quando
pesos          quanto pesava a unidade do que se vende por peso
leituras       em que dias cada loja foi lida (às vezes, mais de uma vez), e como terminou: ok, parcial (faltou um pedaço),
               falhou ou coletando (parou no meio; o que já tinha sido lido está em precos)

Dia sem período é dia em que o item não foi visto. Se o período de antes já era de falta, ele continuou em falta; se não, a
loja deixou de vendê-lo ou não foi lida (veja leituras). Até 10 dias sem ver, com tudo igual antes e depois, contam como o
mesmo período.

Em Python, o preço médio de cada mês, por loja:

  import glob, pandas as pd
  precos = pd.concat([pd.read_csv(f, parse_dates=['desde', 'ate']) for f in glob.glob('precos-*.csv.gz')], ignore_index=True)
  kg = precos.sort_values('ate').groupby('item').kg.transform('last')
  precos['preco'] *= (kg / precos.kg).fillna(1)  # o que se vende por peso, todo no peso de hoje
  produtos = pd.read_csv('produtos.csv.gz', dtype={'codigo_de_barras': str})
  quais = produtos[produtos.nome.str.contains('arroz.*camil.*5 ?kg', case=False, na=False)]
  p = precos[precos.item.isin(quais.item) & (precos.disponivel == 1)]
  dias = p.loc[p.index.repeat((p.ate - p.desde).dt.days + 1)]
  dia = dias.desde + pd.to_timedelta(dias.groupby(level=0).cumcount(), unit='D')
  print(dias.groupby([dia.dt.to_period('M'), 'loja']).preco.mean().unstack())

No Excel: extraia o arquivo (com o 7-Zip) e use Dados > De Texto/CSV, com "Não detectar tipos de dados". Depois, nas
colunas de preço, Alterar Tipo > Usando a Localidade > Número Decimal, Inglês (Estados Unidos): em português o Excel lê
27.9 como 279.
`;
