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
