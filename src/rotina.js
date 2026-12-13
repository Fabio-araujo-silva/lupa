// A rotina diária: coletar as lojas da praça atual uma vez por dia e manter tudo avaliado.

import { criarColetor } from './coletor.js';
import { importarOtimizador } from './importar.js';
import { atualizarLojas, fontesAtivas, garantirPracaPadrao, pracaAtual, PRACA_PADRAO } from './pracas.js';
import { hojeSP, horaSP } from './tempo.js';
import { config } from './config.js';

const HORA_MINIMA = 6; // os sites viram os preços de madrugada; antes das 6h ainda é "ontem"

export function criarRotina(db, { aoMudar, aoAtualizar } = {}) {
  const coletor = criarColetor(db, {
    aoMudar,
    aoTerminar: (fonte, p) => {
      // primeira coleta completa das lojas padrão de São Carlos: junta o histórico antigo
      const padrao = PRACA_PADRAO.fontes.some((f) => f.mercado === fonte.mercado && f.ref === fonte.ref) && fonte.praca === PRACA_PADRAO.slug;
      if (padrao && p.status === 'ok' && p.completa && !config.demo) {
        try {
          const n = importarOtimizador(db, fonte, config.otimizador);
          if (n > 0) {
            const f = db.prepare('SELECT * FROM fontes WHERE id = ?').get(fonte.id);
            const primeira = db.prepare('SELECT valor FROM meta WHERE chave = ?').get(`primeira_completa:${fonte.id}`)?.valor;
            coletor.avaliarFonte({ ...f, primeira_completa_dia: primeira }, f.ultima_coleta);
            p.importados = n;
          }
        } catch (e) { p.avisoImportacao = e.message; }
      }
      aoAtualizar?.(fonte, p);
    },
  });

  let relogio = null;

  function pendentes() {
    const praca = pracaAtual(db);
    if (!praca) return [];
    const hoje = hojeSP();
    return fontesAtivas(db, praca.slug).filter((f) => f.ultima_coleta !== hoje && !coletor.coletando(f.id));
  }

  /** Coleta o que falta hoje (ou tudo, se `forcar`). Não espera terminar se `emSegundoPlano`. */
  function coletarAgora({ forcar = false, so = null } = {}) {
    const praca = pracaAtual(db);
    let fontes = forcar ? fontesAtivas(db, praca.slug).filter((f) => !coletor.coletando(f.id)) : pendentes();
    if (so) fontes = fontes.filter((f) => so.includes(f.mercado));
    if (!fontes.length) return Promise.resolve([]);
    return coletor.coletarFontes(fontes);
  }

  function iniciar() {
    garantirPracaPadrao(db);
    atualizarLojas(db).catch(() => {});
    const tique = () => {
      if (horaSP() >= HORA_MINIMA || pendentes().some((f) => !f.ultima_coleta)) coletarAgora().catch(() => {});
    };
    tique();
    relogio = setInterval(tique, 20 * 60 * 1000);
    relogio.unref?.();
  }

  return { coletor, coletarAgora, iniciar, pendentes, parar: () => clearInterval(relogio) };
}
