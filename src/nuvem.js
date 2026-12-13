// Coleta na Vercel: o agendador (cron) chama /api/cron/coletar uma vez por dia; cada chamada trabalha
// uns 4 minutos e, se a coleta não acabou, chama a próxima antes de sair. O botão "Coletar agora" do
// dono faz a mesma chamada.

import { config } from './config.js';

const enderecoColeta = (forcar) => {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || new URL(config.origem).host;
  return `https://${host}/api/cron/coletar${forcar ? '?forcar=1' : ''}`;
};

/** Chama a função de coleta (que responde na hora e trabalha em segundo plano). */
export async function chamarColeta({ forcar = false } = {}) {
  if (!config.segredoCron) throw new Error('CRON_SECRET não configurado.');
  const r = await fetch(enderecoColeta(forcar), {
    headers: { authorization: `Bearer ${config.segredoCron}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok && r.status !== 202) throw new Error(`a coleta respondeu ${r.status}`);
}
