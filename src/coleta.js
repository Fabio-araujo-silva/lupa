// A coleta do dia, em pedaços.
//
// Na nuvem cada chamada de função tem alguns minutos de vida, e ler um site inteiro leva de 10 a 25. Por
// isso a coleta de cada loja vira uma lista de tarefas no banco (um departamento, a vitrine de
// promoções...). Cada chamada pega as tarefas pendentes, lê o que der até o prazo, guarda onde parou
// e a próxima continua dali. A última tarefa de cada loja confere os preços (vereditos).
//
// No PC é o mesmo motor, só que a rotina chama de novo até acabar.
//
// Duas chamadas ao mesmo tempo não leem o mesmo site: cada loja tem uma trava com validade no banco.

import { randomUUID } from 'node:crypto';
import { MERCADOS } from './mercados/index.js';
import { criarColetor } from './coletor.js';
import { fontesAtivas, pracaAtual } from './pracas.js';
import { lerMeta } from './banco.js';
import { avisar, HORA } from './catalogo.js';
import { guardarAntigos } from './historico.js';
import { diffDias, hojeSP, horaSP, somaDias } from './tempo.js';
import { recusou } from './http.js';

const MAX_TENTATIVAS = 3;      // falhas seguidas antes de desistir de uma tarefa
const RECUSAS = 3;             // tarefas seguidas que o site recusou (403, 429): por hoje, chega
const MAX_COLETAS_DIA = 3;     // tentativas de coletar a mesma loja num dia
const DESCANSO = 3 * 3_600_000; // a loja que veio com falhas espera isto até a Lupa pedir o que faltou
export const HORA_MINIMA = 6;  // os sites viram os preços de madrugada; antes das 6h ainda é "ontem"
const SEM_VALER = 5;           // dias sem uma coleta que valesse: daí em diante, o catálogo pequeno é o catálogo
const FIM = 1_000_000;         // ordem da tarefa final (conferir os preços)
const RASCUNHO = 60;           // dias que as tarefas de uma coleta ficam no banco: são o rascunho dela, não o resultado

const json = (s) => (s ? JSON.parse(s) : null);

const LUGAR = { precos: 0, acompanhar: 2, codigos: 2 }; // os preços abrem o dia; as conferências de um em um fecham
/**
 * A ordem do dia. Entre as seções do site, a que está há mais tempo sem leitura vem primeiro: quando ele recusa depois
 * de tantos pedidos, sem isso ficariam de fora sempre as mesmas, as do fim da lista. A que falhou da última vez alterna
 * com uma que foi lida: três que ele nunca abre, juntas no começo, fariam a coleta desistir da loja sem ler nada.
 * @param {Map<string, string>} vezes chave da tarefa -> quando foi a última vez dela
 */
export function ordenarTarefas(lista, vezes) {
  const vez = (t) => {
    const sua = vezes.get(t.chave) ?? '';
    // o departamento grande vira uma tarefa por subcategoria: conta a mais atrasada
    const partes = t.tipo === 'departamento' ? [...vezes].filter(([c]) => c.startsWith(`sub:${t.dados.slug}/`)).map(([, v]) => v) : [];
    return partes.reduce((a, b) => (b < a ? b : a), sua);
  };
  const ordem = lista.map((t) => ({ t, lugar: LUGAR[t.tipo] ?? 1, vez: vez(t) }))
    .sort((a, b) => a.lugar - b.lugar || (a.vez < b.vez ? -1 : a.vez > b.vez ? 1 : 0));
  const quantas = {};
  for (const x of ordem) {
    const falhou = Number(x.vez !== '' && !x.vez.endsWith('feita')), grupo = `${x.lugar} ${falhou}`;
    quantas[grupo] = (quantas[grupo] ?? 0) + 1;
    x.posicao = 2 * quantas[grupo] + falhou;
  }
  return ordem.sort((a, b) => a.lugar - b.lugar || a.posicao - b.posicao).map((x) => x.t);
}

/** @param {{aCada?: number}} [o] de quanto em quanto tempo (ms), durante a coleta, a busca passa a ver o que já chegou */
export function criarColeta(db, { aCada = HORA } = {}) {
  const coletor = criarColetor(db);

  // ---------- travas ----------

  async function travar(nome, dono, ms) {
    const agora = Date.now();
    const r = await db.prepare(`INSERT INTO travas (nome, dono, ate) VALUES (?, ?, ?)
      ON CONFLICT (nome) DO UPDATE SET dono = excluded.dono, ate = excluded.ate
      WHERE travas.ate < ? OR travas.dono = excluded.dono RETURNING dono`).get(nome, dono, agora + ms, agora);
    return Boolean(r);
  }
  const soltar = (nome, dono) => db.prepare('DELETE FROM travas WHERE nome = ? AND dono = ?').run(nome, dono);

  // ---------- planejamento ----------

  const contar = (fonte, dia) => db.prepare(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE estado = 'pendente') AS pendentes
    FROM tarefas WHERE fonte_id = ? AND dia = ?`).get(fonte.id, dia);

  /** O que fazer com a loja agora: 'trabalhar' (há tarefas), 'planejar' (o dia, ou o que faltou dele), 'recomecar' (ler tudo) ou null. */
  async function situacao(fonte, dia, forcar) {
    const t = await contar(fonte, dia);
    if (t.pendentes) return 'trabalhar';
    if (forcar) return 'recomecar';
    const deManha = horaSP() >= HORA_MINIMA;
    const ultima = await db.prepare(`SELECT inicio, fim, status, COUNT(*) OVER () AS n FROM coletas
      WHERE fonte_id = ? AND dia = ? ORDER BY id DESC LIMIT 1`).get(fonte.id, dia);
    if (!ultima) return fonte.ultima_coleta !== dia && (deManha || !fonte.ultima_coleta) ? 'planejar' : null;
    // lida de madrugada (o botão, uma loja nova): o site ainda podia estar com os preços de ontem
    if (deManha && horaSP(new Date(ultima.inicio)) < HORA_MINIMA) return 'recomecar';
    if (ultima.status === 'ok' || ultima.n >= MAX_COLETAS_DIA) return null;
    // veio com falhas, ou nem valeu: outra tentativa, poucas vezes e sem insistir com quem acabou de responder mal
    return ultima.status === 'parcial' && Date.now() - Date.parse(ultima.fim) < DESCANSO ? null : 'planejar';
  }

  /**
   * Quando cada tarefa da loja foi tentada pela última vez. No mesmo dia, a que falhou conta como mais antiga que as
   * lidas, e entre as que falharam vale um sorteio: na ordem do site, as últimas podiam perder a vez para sempre.
   */
  const tentadas = async (fonte) => new Map((await db.prepare(`SELECT chave, MAX(dia || CASE estado WHEN 'feita' THEN ' feita' ELSE '' END) AS vez
    FROM tarefas WHERE fonte_id = ? AND (estado = 'feita' OR tentativas > 0) GROUP BY chave`).all(fonte.id))
    .map((t) => [t.chave, t.vez.endsWith('feita') ? t.vez : `${t.vez} ${Math.random().toFixed(9)}`]));

  /** A pergunta dos preços segue de onde a de ontem parou, e depois dá a volta: senão faltaria sempre o fim da lista. */
  async function ondeParou(fonte, dia) {
    const ultima = await db.prepare(`SELECT cursor FROM tarefas WHERE fonte_id = ? AND tipo = 'precos' AND dia < ? ORDER BY dia DESC LIMIT 1`).get(fonte.id, dia);
    const depois = json(ultima?.cursor)?.depois;
    return depois ? { depois, inicio: depois } : null;
  }

  async function planejar(fonte, dia, deNovo) {
    const vezes = await tentadas(fonte);
    // outra tentativa no mesmo dia: vale o plano da primeira, sem perguntar de novo ao site o que ele tem
    const doDia = deNovo ? [] : await db.prepare(`SELECT chave, tipo, nome, dados FROM tarefas
      WHERE fonte_id = ? AND dia = ? AND tipo <> 'avaliar' ORDER BY ordem, chave`).all(fonte.id, dia);
    const plano = doDia.length ? doDia.map((t) => ({ ...t, dados: json(t.dados) })) : await MERCADOS[fonte.mercado].modulo.planejar(fonte, vezes);
    const lista = ordenarTarefas(plano, vezes);
    const antes = (await db.prepare('SELECT COUNT(*) AS n FROM vereditos WHERE fonte_id = ?').get(fonte.id)).n;
    await db.transacao(async () => {
      // o que já foi lido hoje fica lido; o que faltou volta para a fila, e a tarefa que perdeu uma página recomeça do início
      await db.prepare(`DELETE FROM tarefas WHERE fonte_id = ?1 AND (dia < ?3 OR dia = ?2 AND (tipo = 'avaliar' OR ?4 = 1))`)
        .run(fonte.id, dia, somaDias(dia, -RASCUNHO), deNovo ? 1 : 0);
      await db.prepare(`UPDATE tarefas SET estado = 'pendente', tentativas = 0, detalhe = NULL,
          cursor = CASE WHEN erros > 0 THEN NULL ELSE cursor END, erros = 0
        WHERE fonte_id = ? AND dia = ? AND (estado = 'falhou' OR erros > 0)`).run(fonte.id, dia);
      const ins = db.prepare(`INSERT INTO tarefas (fonte_id, dia, chave, ordem, tipo, nome, dados, cursor) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (fonte_id, dia, chave) DO UPDATE SET ordem = excluded.ordem`);
      for (const [i, t] of lista.entries()) {
        const cursor = t.tipo === 'precos' ? await ondeParou(fonte, dia) : null;
        await ins.run(fonte.id, dia, t.chave, i, t.tipo, t.nome, JSON.stringify(t.dados ?? null), cursor && JSON.stringify(cursor));
      }
      await ins.run(fonte.id, dia, 'avaliar', FIM, 'avaliar', 'Conferindo os preços', null, null);
      await db.prepare(`INSERT INTO coletas (fonte_id, dia, inicio, status, completa, antes) VALUES (?, ?, ?, 'coletando', 1, ?)`)
        .run(fonte.id, dia, new Date().toISOString(), antes);
    });
  }

  // ---------- trabalho ----------

  /**
   * @param {number} recusas quantas tarefas seguidas o site acabou de recusar: a próxima só tem uma chance
   * @returns {Promise<'feita'|'de novo'|'falhou'|'recusada'>} recusada: falhou porque o site não quis responder
   */
  async function fazerTarefa(fonte, dia, t, prazo, recusas) {
    const mod = MERCADOS[fonte.mercado].modulo;
    const onde = [fonte.id, dia, t.chave];
    try {
      const r = await mod.executar(fonte, { ...t, dados: json(t.dados) }, json(t.cursor), {
        prazo,
        aoLote: (regs) => coletor.gravarLote(fonte, regs, dia),
        acompanhar: () => coletor.pendentesDoTenda(fonte, dia),
        conhecidos: (depois, quantos) => coletor.conhecidos(fonte, dia, depois, quantos),
        semCodigo: (quantos) => coletor.semCodigo(fonte, dia, quantos),
        guardarCodigo: (itemId, ean, falhou) => coletor.guardarCodigo(fonte, itemId, ean, dia, falhou),
      });
      await db.transacao(async () => {
        const ins = db.prepare(`INSERT INTO tarefas (fonte_id, dia, chave, ordem, tipo, nome, dados) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT DO NOTHING`);
        for (const n of r.novas || []) await ins.run(fonte.id, dia, n.chave, t.ordem, n.tipo, n.nome, JSON.stringify(n.dados ?? null));
        await db.prepare(`UPDATE tarefas SET cursor = ?, estado = ?, tentativas = 0, paginas = paginas + ?, erros = erros + ?,
            detalhe = COALESCE(?, detalhe) WHERE fonte_id = ? AND dia = ? AND chave = ?`)
          .run(r.cursor ? JSON.stringify(r.cursor) : null, r.cursor ? 'pendente' : 'feita', r.paginas || 0, r.erros || 0, r.detalhe?.slice(0, 300) ?? null, ...onde);
      });
      return 'feita';
    } catch (e) {
      const desiste = t.tentativas + 1 >= (recusas && recusou(e) ? 1 : MAX_TENTATIVAS);
      await db.prepare(`UPDATE tarefas SET tentativas = tentativas + 1, estado = ?, detalhe = ?
        WHERE fonte_id = ? AND dia = ? AND chave = ?`).run(desiste ? 'falhou' : 'pendente', String(e.message).slice(0, 300), ...onde);
      if (!desiste) return 'de novo';
      return recusou(e) ? 'recusada' : 'falhou';
    }
  }

  /** Site que recusa um pedido atrás do outro: não se insiste. O que faltou é o primeiro da próxima coleta. */
  const deixarEmPaz = (fonte, dia) => db.prepare(`UPDATE tarefas SET estado = 'falhou', detalhe = 'o site recusou as anteriores'
    WHERE fonte_id = ? AND dia = ? AND estado = 'pendente' AND tipo <> 'avaliar'`).run(fonte.id, dia);

  /** Última tarefa da loja: decide se a coleta valeu e refaz os vereditos. */
  async function concluir(fonte, dia) {
    const col = await db.prepare(`SELECT * FROM coletas WHERE fonte_id = ? AND dia = ? ORDER BY id DESC LIMIT 1`).get(fonte.id, dia);
    const vistos = (await db.prepare('SELECT COUNT(*) AS n FROM precos WHERE fonte_id = ? AND ate = ?').get(fonte.id, dia)).n;
    const t = await db.prepare(`SELECT COALESCE(SUM(paginas), 0) AS paginas, COALESCE(SUM(erros), 0) AS erros,
        COUNT(*) FILTER (WHERE estado = 'falhou') AS falhas, MAX(detalhe) FILTER (WHERE estado = 'falhou') AS detalhe
      FROM tarefas WHERE fonte_id = ? AND dia = ?`).get(fonte.id, dia);
    const antes = col?.antes ?? 0;

    // só vale como "coleta do dia" se veio uma parte razoável do catálogo, ou se é assim há dias: a loja encolheu
    const encolheu = fonte.ultima_coleta && diffDias(fonte.ultima_coleta, dia) > SEM_VALER;
    const valeu = vistos > 0 && (antes === 0 || encolheu || vistos >= antes * 0.6);
    const completou = valeu && t.falhas === 0 && t.erros === 0;
    if (valeu) {
      await db.prepare(`UPDATE fontes SET primeira_coleta = COALESCE(primeira_coleta, ?1), ultima_coleta = ?1,
        ultima_completa = CASE WHEN ?2 = 1 THEN ?1 ELSE ultima_completa END WHERE id = ?3`).run(dia, completou ? 1 : 0, fonte.id);
      if (completou) {
        await db.prepare('INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO NOTHING').run(`primeira_completa:${fonte.id}`, dia);
      }
    }
    const f = await db.prepare('SELECT * FROM fontes WHERE id = ?').get(fonte.id);
    const primeira = await lerMeta(db, `primeira_completa:${fonte.id}`);
    const quando = valeu ? dia : f.ultima_coleta || dia; // sem coleta que valha, a tela continua mostrando aquele dia
    await coletor.avaliarFonte({ ...fonte, ...f, params: fonte.params, primeira_completa_dia: primeira }, quando);
    // o que não der para guardar fica onde está, e amanhã tenta de novo: a coleta do dia não depende disto
    await guardarAntigos(db, fonte.id, quando).catch((e) => console.error(`guardar o histórico (${fonte.mercado}):`, e.message));
    const status = valeu ? (completou ? 'ok' : 'parcial') : 'falhou';
    if (col) {
      await db.prepare('UPDATE coletas SET fim = ?, status = ?, completa = ?, paginas = ?, produtos = ?, erros = ?, detalhe = ? WHERE id = ?')
        .run(new Date().toISOString(), status, completou ? 1 : 0, t.paginas, vistos, t.erros + t.falhas, t.detalhe, col.id);
    }
    return status;
  }

  async function trabalharFonte(fonte, dia, prazo, forcar) {
    // o dono é esta chamada, e não o processo: dois pedidos na mesma instância leriam o site em dobro
    const trava = `coleta:${fonte.id}`, dono = randomUUID();
    if (!(await travar(trava, dono, Math.max(prazo - Date.now(), 0) + 60_000))) return 'ocupada';
    try {
      const s = await situacao(fonte, dia, forcar);
      if (!s) return 'em dia';
      if (s !== 'trabalhar') await planejar(fonte, dia, s === 'recomecar');
      for (let recusas = 0; ;) {
        if (Date.now() >= prazo) return 'continua';
        const t = await db.prepare(`SELECT * FROM tarefas WHERE fonte_id = ? AND dia = ? AND estado = 'pendente'
          ORDER BY ordem, chave LIMIT 1`).get(fonte.id, dia);
        if (!t) return 'em dia';
        if (t.tipo === 'avaliar') {
          // a conferência só começa com tempo de sobra; senão fica para a próxima chamada
          if (prazo - Date.now() < 45_000) return 'continua';
          const status = await concluir(fonte, dia);
          await db.prepare(`UPDATE tarefas SET estado = 'feita', detalhe = ? WHERE fonte_id = ? AND dia = ? AND chave = 'avaliar'`)
            .run(status, fonte.id, dia);
          return status;
        }
        const fim = await fazerTarefa(fonte, dia, t, prazo, recusas);
        recusas = fim === 'recusada' ? recusas + 1 : fim === 'feita' ? 0 : recusas;
        if (recusas === RECUSAS) await deixarEmPaz(fonte, dia);
        await avisar(db, fonte.id, aCada);
      }
    } finally {
      await soltar(trava, dono);
    }
  }

  /**
   * Trabalha na coleta de hoje até o prazo. Os mercados andam ao mesmo tempo (sites diferentes).
   * @param {{prazo?:number, forcar?:boolean, so?:string[]|null, tolerancia?:number}} [o] tolerancia: quanto esperar, depois do prazo, uma loja travada
   * @returns {Promise<{falta:boolean, lojas:object}>} falta = ainda há tarefa para a próxima chamada
   */
  async function trabalhar({ prazo = Date.now() + 240_000, forcar = false, so = null, tolerancia = 35_000 } = {}) {
    const praca = await pracaAtual(db);
    if (!praca) return { falta: false, lojas: {} };
    const dia = hojeSP();
    let fontes = await fontesAtivas(db, praca.slug);
    if (so) fontes = fontes.filter((f) => so.includes(f.mercado));
    // site que aceita a conexão e não responde não segura os outros: a função da nuvem morreria antes de chamar a próxima
    const presa = new Promise((r) => { setTimeout(r, Math.min(Math.max(prazo - Date.now(), 0) + tolerancia, 2 ** 31 - 1), 'presa').unref(); });
    const res = await Promise.all(fontes.map((f) => Promise.race([trabalharFonte(f, dia, prazo, forcar).catch((e) => `erro: ${e.message}`), presa])));
    const lojas = Object.fromEntries(fontes.map((f, i) => [f.mercado, res[i]]));
    return { falta: res.some((r) => r === 'continua' || r === 'ocupada'), lojas };
  }

  /** Ninguém vai continuar agora: a busca passa a ver o que já se leu das lojas que ficaram pela metade. */
  async function mostrarMetades(lojas) {
    for (const f of await fontesAtivas(db, (await pracaAtual(db)).slug)) if (/^(continua|ocupada|presa|erro)/.test(lojas[f.mercado])) await avisar(db, f.id);
  }

  /** Há coleta por fazer hoje (para a rotina decidir se chama de novo). */
  async function pendente() {
    const praca = await pracaAtual(db);
    if (!praca) return false;
    const dia = hojeSP();
    for (const f of await fontesAtivas(db, praca.slug)) if (await situacao(f, dia, false)) return true;
    return false;
  }

  /** Andamento de hoje, por loja, para a tela. */
  async function andamento() {
    const dia = hojeSP();
    const linhas = await db.prepare(`SELECT t.fonte_id,
        COUNT(*) AS total, COUNT(*) FILTER (WHERE t.estado <> 'pendente') AS feito,
        COALESCE(SUM(t.erros), 0) + COUNT(*) FILTER (WHERE t.estado = 'falhou') AS erros,
        (SELECT nome FROM tarefas x WHERE x.fonte_id = t.fonte_id AND x.dia = t.dia AND x.estado = 'pendente' ORDER BY ordem, chave LIMIT 1) AS etapa,
        (SELECT status FROM coletas c WHERE c.fonte_id = t.fonte_id AND c.dia = t.dia ORDER BY id DESC LIMIT 1) AS status,
        (SELECT completa FROM coletas c WHERE c.fonte_id = t.fonte_id AND c.dia = t.dia ORDER BY id DESC LIMIT 1) AS completa,
        (SELECT COUNT(*) FROM precos p WHERE p.fonte_id = t.fonte_id AND p.ate = t.dia) AS produtos
      FROM tarefas t WHERE t.dia = ? GROUP BY t.fonte_id, t.dia`).all(dia);
    return new Map(linhas.map((l) => [l.fonte_id, { ...l, completa: Boolean(l.completa) }]));
  }

  return { coletor, trabalhar, mostrarMetades, pendente, andamento };
}
