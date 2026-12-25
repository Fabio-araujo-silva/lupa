// O catálogo de cada loja, para a busca: o que está à venda, lido do banco só quando muda.
//
// A Neon grátis para o site até o fim do mês quando o banco manda 5 GB, e o catálogo de cada modo tem uns 8 MB: lido por
// cada instância que acorda, bastavam vinte por dia para chegar lá. Por isso:
//   - só se lê de novo a loja que foi conferida depois da última leitura (é o que `avisar` anota);
//   - ele vem em listas, uma linha por prateleira: um terço do tamanho;
//   - na nuvem fica também num cofre fora do banco (o cache da Vercel), para a próxima instância que acordar.

import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { doTipo, tipoDe } from './mercados/index.js';
import { pracaAtual } from './pracas.js';

const FORMATO = 1; // sobe quando as colunas mudam: o que ficou no cofre do outro jeito não serve mais
export const HORA = 60 * 60_000;
const [apertar, abrir] = [promisify(gzip), promisify(gunzip)];

/**
 * O catálogo da loja mudou: quem for buscar lê de novo.
 * @param {number} [aCada] não avisa se o último aviso tem menos que isto (ms): durante a coleta, cada produto é novidade
 * @returns {Promise<{versao:string}|undefined>} a versão nova, se avisou
 */
export const avisar = (db, fonteId, aCada = 0) => db.prepare(`INSERT INTO meta (chave, valor) VALUES ('catalogo:' || ?1::int, ?2::text)
  ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor WHERE meta.valor::bigint <= ?3::bigint RETURNING valor AS versao`)
  .get(fonteId, String(Date.now()), Date.now() - aCada);
