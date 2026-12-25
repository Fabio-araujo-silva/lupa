// O catálogo de cada loja, para a busca: o que está à venda, lido do banco só quando muda.
//
// A Neon grátis para o site até o fim do mês quando o banco manda 5 GB, e o catálogo de cada modo tem uns 8 MB: lido por
// cada instância que acorda, bastavam vinte por dia para chegar lá. Por isso:
//   - só se lê de novo a loja que foi conferida depois da última leitura (é o que `avisar` anota);
//   - ele vem em listas, uma linha por prateleira: um terço do tamanho;
//   - na nuvem fica também num cofre fora do banco (o cache da Vercel), para a próxima instância que acordar.

import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { montarIndice } from './busca.js';
import { doTipo, tipoDe } from './mercados/index.js';
import { pracaAtual } from './pracas.js';

const FORMATO = 1; // sobe quando as colunas mudam: o que ficou no cofre do outro jeito não serve mais
export const HORA = 60 * 60_000;
const PRESSA = 3000; // ms que a busca espera pelo cofre: ele poupa o banco, mas não pode segurá-la
const [apertar, abrir] = [promisify(gzip), promisify(gunzip)];

/**
 * O catálogo da loja mudou: quem for buscar lê de novo.
 * @param {number} [aCada] não avisa se o último aviso tem menos que isto (ms): durante a coleta, cada produto é novidade
 * @returns {Promise<{versao:string}|undefined>} a versão nova, se avisou
 */
export const avisar = (db, fonteId, aCada = 0) => db.prepare(`INSERT INTO meta (chave, valor) VALUES ('catalogo:' || ?1::int, ?2::text)
  ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor WHERE meta.valor::bigint <= ?3::bigint RETURNING valor AS versao`)
  .get(fonteId, String(Date.now()), Date.now() - aCada);

/** O que a promessa der; null se ela falhar ou não responder logo. */
function semEsperar(promessa) {
  let relogio;
  const desistir = new Promise((ok) => { relogio = setTimeout(ok, PRESSA, null); });
  return Promise.race([promessa.catch(() => null), desistir]).finally(() => clearTimeout(relogio));
}

/** Os produtos de uma loja, em listas. `externos`: só estes, pelo código que o site dá a eles. */
function ler(db, fonteId, externos = null) {
  const lista = (c, apelido) => `array_agg(${c} ORDER BY v.item_id) AS ${apelido}`;
  return db.prepare(`SELECT i.categoria, v.unit_un AS un, ${lista('v.item_id', 'item')}, ${lista('i.nome', 'nome')}, ${lista('i.marca', 'marca')},
      ${lista('i.produto_id', 'p')}, ${lista('v.preco', 'preco')}, ${lista('round(v.unit::numeric, 4)::float8', 'unit')},
      ${lista('round(v.ordem::numeric, 3)::float8', 'ordem')}, ${lista("v.disponivel + 2 * v.em_oferta + 4 * (v.em_oferta = 1 AND v.grupo = 'real')::int", 'marcas')}
    FROM vereditos v JOIN itens i ON i.id = v.item_id WHERE v.fonte_id = ?1${externos ? ' AND i.id_externo = ANY(?2::text[])' : ''}
    GROUP BY i.categoria, v.unit_un ORDER BY i.categoria, v.unit_un`).all(fonteId, ...(externos ? [externos] : []));
}

/** Das listas para uma linha por produto. O que vem depois vale mais: é o que a busca ao vivo acabou de trazer. */
function produtosDe({ id, mercado }, linhas) {
  // farmácia anuncia "de/por" em quase metade do catálogo: ali só conta a oferta que o histórico confirmou
  const oferta = tipoDe(mercado) === 'farmacia' ? 2 : 1;
  const porItem = new Map();
  for (const { categoria, un, ...l } of linhas) {
    l.item.forEach((item, k) => porItem.set(item, {
      fonte: id, item, mercado, nome: l.nome[k], marca: l.marca[k], categoria, p: l.p[k], preco: l.preco[k], unit: l.unit[k], un, ordem: l.ordem[k],
      disp: l.marcas[k] & 1, anuncia: (l.marcas[k] >> 1) & 1, oferta: (l.marcas[k] >> oferta) & 1,
    }));
  }
  return [...porItem.values()];
}

/** @param {{ler:(chave:string) => Promise<string|null>, guardar:(chave:string, valor:Promise<string>) => void}} [cofre] onde guardar entre uma instância e outra */
export function criarCatalogo(db, cofre = null) {
  const lojas = new Map(); // fonte -> { versao, linhas: Promise }
  const indices = new Map(); // tipo de loja -> { versao, indice: Promise }

  async function lerLoja({ id, versao }) {
    const chave = `catalogo:${FORMATO}:${id}:${versao}`;
    const guardado = cofre && await semEsperar(cofre.ler(chave).then(async (v) => v && JSON.parse(await abrir(Buffer.from(v, 'base64')))));
    if (guardado) return guardado;
    const linhas = await ler(db, id);
    cofre?.guardar(chave, apertar(JSON.stringify(linhas)).then((v) => v.toString('base64')));
    return linhas;
  }

  /** O índice da busca nas lojas de um tipo, em dia com a última conferência de cada uma. */
  async function indice(tipo = 'mercado') {
    const fontes = await db.prepare(`SELECT f.id, f.mercado, m.valor AS versao FROM fontes f LEFT JOIN meta m ON m.chave = 'catalogo:' || f.id
      WHERE f.praca = ? AND f.ativa = 1 AND f.mercado = ANY(?::text[]) ORDER BY f.id`).all((await pracaAtual(db)).slug, doTipo(tipo));
    const versao = fontes.map((f) => `${f.id}:${f.versao}`).join();
    if (indices.get(tipo)?.versao === versao) return indices.get(tipo).indice;
    const montando = Promise.all(fontes.map(async (f) => {
      if (lojas.get(f.id)?.versao !== f.versao) lojas.set(f.id, { versao: f.versao, linhas: lerLoja(f) });
      return produtosDe(f, await lojas.get(f.id).linhas);
    })).then((produtos) => montarIndice(produtos.flat(), tipo));
    indices.set(tipo, { versao, indice: montando });
    montando.catch(() => { indices.delete(tipo); fontes.forEach((f) => lojas.delete(f.id)); }); // a próxima busca tenta de novo
    return montando;
  }

  /**
   * Põe no índice o que a busca ao vivo trouxe, sem ler a loja inteira outra vez.
   * @param {[fonteId:number, externos:string[]][]} achados
   * @returns {Promise<object>} o mesmo índice, se ele já conhecia tudo
   */
  async function juntar(tipo, achados) {
    const atual = await indice(tipo);
    // o preço também: a busca ao vivo pode trazer o que já se conhecia mais barato, em oferta ou de volta ao estoque
    const conhece = new Set(atual.linhas.map((l) => `${l.fonte}-${l.item}-${l.preco}-${l.disp + 2 * l.anuncia}`));
    for (const [id, externos] of achados) {
      const linhas = await ler(db, id, externos);
      if (linhas.every((l) => l.item.every((item, k) => conhece.has(`${id}-${item}-${l.preco[k]}-${l.marcas[k] & 3}`)))) continue;
      // sem pressa: cada aviso faz todas as instâncias relerem a loja, e esta também, que pode estar com a de antes da coleta
      await avisar(db, id, HORA);
      const loja = lojas.get(id); // só agora: outra busca pode ter juntado o dela enquanto esta esperava
      if (loja) lojas.set(id, { versao: loja.versao, linhas: loja.linhas.then((antes) => [...antes, ...linhas]) });
      indices.delete(tipo);
    }
    return indice(tipo);
  }

  return { indice, juntar };
}
