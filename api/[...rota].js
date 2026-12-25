// Vercel: toda a API da Lupa numa função (as rotas moram em src/app.js) e as miniaturas (/mini/<id>.jpg).

import { getCache, waitUntil } from '@vercel/functions';
import { config } from '../src/config.js';
import { criarApp, lerCorpo, responderJson } from '../src/app.js';
import { chamarColeta } from '../src/nuvem.js';

let pronto = null;
const cache = getCache({ namespace: 'lupa' });
const app = () => (pronto ??= criarApp({
  publico: true,
  cofre: {
    ler: (chave) => cache.get(chave),
    guardar: (chave, valor) => waitUntil(valor.then((v) => cache.set(chave, v, { ttl: 3 * 86_400 })).catch((e) => console.error('cofre:', e))),
  },
  depois: waitUntil,
  // a coleta roda na função dela (com 5 minutos de vida); aqui só se dá o sinal
  disparar: (o) => waitUntil(chamarColeta(o).catch((e) => console.error('disparar coleta:', e))),
}).catch((e) => { pronto = null; throw e; }));

export default async function handler(req, res) {
  try {
    const a = await app();
    const url = new URL(req.url, 'http://x');
    // /mini/<id>.jpg chega aqui pela reescrita do vercel.json, com o endereço original
    const mini = url.pathname.match(/^\/mini\/(\d+)\.jpg$/);
    if (mini || url.pathname === '/api/mini') {
      await a.miniaturas.servir(req, res, Number(mini ? mini[1] : url.searchParams.get('id')));
      return;
    }
    let corpo = {};
    if (req.method === 'POST') {
      // só a própria página manda comandos
      const origem = req.headers.origin;
      if (origem && origem !== config.origem) { responderJson(res, 403, { erro: 'Origem não permitida.' }); return; }
      if (!/application\/json/.test(req.headers['content-type'] || '')) { responderJson(res, 415, { erro: 'Envie JSON.' }); return; }
      corpo = await lerCorpo(req);
    }
    responderJson(res, ...(await a.api(req, url, corpo)));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) responderJson(res, e.status || 500, { erro: e.status ? e.message : 'Erro interno.' });
  }
}
