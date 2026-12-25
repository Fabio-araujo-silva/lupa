// A rotina diária no PC: coletar as lojas da praça uma vez por dia e manter tudo avaliado.
// (Na nuvem quem chama a coleta é o agendador da Vercel: ver api/coletar.js.)

import { criarColeta } from './coleta.js';
import { atualizarLojas, garantirPracaPadrao } from './pracas.js';
import { dormir } from './http.js';

const PEDACO = 10 * 60_000; // no PC não há limite de tempo; o pedaço só dá respiro para salvar o andamento

/** @param {{coleta?: object, aoAtualizar?: Function, ocupada?: number}} [o] coleta: um motor já criado (o da API), para os dois andarem juntos; ocupada: quanto esperar (ms) por uma loja que outra janela está lendo */
export function criarRotina(db, { coleta = null, aoAtualizar, ocupada = 30_000 } = {}) {
  coleta ??= criarColeta(db, { aoAtualizar });
  let rodando = null;
  let relogio = null;

  /** Coleta o que falta hoje (ou tudo de novo, se `forcar`). */
  function coletarAgora({ forcar = false, so = null } = {}) {
    if (rodando) return rodando;
    rodando = (async () => {
      let r = await coleta.trabalhar({ prazo: Date.now() + PEDACO, forcar, so });
      const lojas = { ...r.lojas };
      while (r.falta) {
        // só com quem tem o que fazer: a loja que deu erro ou não valeu espera o próximo tique
        const faltam = Object.keys(r.lojas).filter((m) => r.lojas[m] === 'continua' || r.lojas[m] === 'ocupada');
        // outra janela (o coletar.js, por exemplo) está com a loja: espera em vez de insistir
        if (!faltam.some((m) => r.lojas[m] === 'continua')) await dormir(ocupada);
        r = await coleta.trabalhar({ prazo: Date.now() + PEDACO, so: faltam });
        Object.assign(lojas, r.lojas);
      }
      return { ...r, lojas };
    })().finally(() => { rodando = null; });
    return rodando;
  }

  async function iniciar() {
    await garantirPracaPadrao(db);
    atualizarLojas(db).catch(() => {});
    const tique = async () => {
      try { if (!rodando && (await coleta.pendente())) await coletarAgora(); } catch { /* tenta no próximo tique */ }
    };
    tique();
    relogio = setInterval(tique, 20 * 60 * 1000);
    relogio.unref?.();
  }

  return {
    coleta, coletor: coleta.coletor, coletarAgora, iniciar,
    ocupado: () => Boolean(rodando),
    parar: () => clearInterval(relogio),
  };
}
