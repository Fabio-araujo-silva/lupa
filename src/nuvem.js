// Coleta na Vercel: o agendador (cron) chama /api/cron/coletar; cada chamada trabalha uns 4 minutos e,
// se a coleta não acabou, chama a próxima antes de sair. O botão "Coletar agora" do dono faz a mesma
// chamada. A Vercel corta a função que chama a si mesma vezes demais (508), e uma loja grande passa
// disso: o que sobrar continua no horário seguinte do agendador (vercel.json).

import { config } from './config.js';
import { dormir } from './http.js';
import { MERCADOS } from './mercados/index.js';

const CHAMADAS = 3; // a coleta anda de uma chamada para a outra: uma que se perca não pode parar o dia
const EM_CIRCULO = 508; // a Vercel recusou por ser a função chamando a si mesma: repetir não adianta

const enderecoColeta = ({ forcar, so }) => {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || new URL(config.origem).host;
  const url = new URL(`https://${host}/api/cron/coletar`);
  if (forcar) url.searchParams.set('forcar', '1');
  if (so?.length) url.searchParams.set('so', so.join(','));
  return url.href;
};

/** "rosario,nissei" -> as lojas que existem com esses nomes; null = todas. */
export function lerSo(texto) {
  const lojas = String(texto || '').split(',').filter((m) => Object.hasOwn(MERCADOS, m));
  return lojas.length ? lojas : null;
}

/**
 * Chama a função de coleta (que responde na hora e trabalha em segundo plano).
 * @param {{forcar?:boolean, so?:string[]|null}} [o] so: só estas lojas
 */
export async function chamarColeta({ forcar = false, so = null } = {}) {
  if (!config.segredoCron) throw new Error('CRON_SECRET não configurado.');
  for (let vez = 1; ; vez++) {
    let status;
    try {
      const r = await fetch(enderecoColeta({ forcar, so }), {
        headers: { authorization: `Bearer ${config.segredoCron}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (r.ok) return;
      status = r.status;
      throw new Error(`a coleta respondeu ${status}`);
    } catch (e) {
      if (vez === CHAMADAS || status === EM_CIRCULO) throw e;
      await dormir(1000 * vez);
    }
  }
}
