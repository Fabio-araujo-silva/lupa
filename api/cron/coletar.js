// Vercel: a coleta do dia, em pedaços (ver src/coleta.js e src/nuvem.js).
// Chamada pelo agendador (vercel.json "crons"), pelo botão do dono e por ela mesma, até acabar.
// Responde na hora (202) e trabalha em segundo plano até perto do limite da função.

import { waitUntil } from '@vercel/functions';
import { abrirBanco, gravarMeta } from '../../src/banco.js';
import { config } from '../../src/config.js';
import { criarColeta } from '../../src/coleta.js';
import { manterBanco } from '../../src/manutencao.js';
import { garantirPracaPadrao } from '../../src/pracas.js';
import { chamarColeta, lerSo } from '../../src/nuvem.js';

const PRAZO = 240_000; // a função vive 300 s; sobra folga para a conferência final e para encadear

let pronto = null;
const motor = () => (pronto ??= (async () => {
  const db = await abrirBanco(config.banco);
  await garantirPracaPadrao(db);
  await manterBanco(db); // a primeira a rodar depois de publicar pode ser esta, e não o site
  return { db, coleta: criarColeta(db) };
})().catch((e) => { pronto = null; throw e; }));

export default async function handler(req, res) {
  const inicio = Date.now();
  if (!config.segredoCron || req.headers.authorization !== `Bearer ${config.segredoCron}`) {
    res.statusCode = 401;
    res.end('Não autorizado.');
    return;
  }
  const pedido = new URL(req.url, 'http://x').searchParams;
  const forcar = pedido.get('forcar') === '1';
  const so = lerSo(pedido.get('so'));

  waitUntil((async () => {
    const { db, coleta } = await motor();
    const r = await coleta.trabalhar({ prazo: inicio + PRAZO, forcar, so });
    console.log(`coleta: ${JSON.stringify(r.lojas)} em ${Math.round((Date.now() - inicio) / 1000)} s`);
    // só quem ficou sem tempo chama a próxima (quem achou a loja ocupada deixa para quem está com ela)
    try { if (Object.values(r.lojas).includes('continua')) return await chamarColeta({ so }); } catch (e) {
      console.error('a coleta parou no meio:', e.message);
      await gravarMeta(db, 'coleta_parou', `${new Date().toISOString()} ${e.message}`); // o registro da Vercel some em uma hora
    }
    await coleta.mostrarMetades(r.lojas);
  })().catch((e) => console.error('coleta falhou:', e)));

  res.statusCode = 202;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ ok: true, forcar, so }));
}
