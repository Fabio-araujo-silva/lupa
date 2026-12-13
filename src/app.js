// A Lupa sem o transporte: banco, coleta, busca e as rotas da API.
//
// Quem usa:
//   servidor.js       no PC (http do Node, coleta em segundo plano, tudo liberado para quem está na máquina)
//   api/[...rota].js  na Vercel (uma função por pedido; coleta pelo agendador; conta Google para a IA)
//
// No site público:
//   - qualquer um vê as ofertas e busca; a busca com IA só para quem entrou com o Google, com limite por dia
//     (busca que alguém já fez sai do banco, de graça, para todos);
//   - trocar loja, cidade e mandar coletar é só para o dono (LUPA_ADMINS).

import os from 'node:os';
import path from 'node:path';
import { abrirBanco } from './banco.js';
import { manterBanco } from './manutencao.js';
import { config } from './config.js';
import { criarConsultas } from './consulta.js';
import { criarColeta } from './coleta.js';
import { criarIndice, interpretarSimples, resolver } from './busca.js';
import { criarIA } from './ia.js';
import { criarMiniaturas } from './miniaturas.js';
import { cruzarMercados } from './cidade.js';
import { MERCADOS, ORDEM } from './mercados/index.js';
import { GRUPOS, ROTULOS } from './veredito.js';
import { NOME_SETOR, normalizar } from './texto.js';
import { hojeSP } from './tempo.js';
import { usuarioDoPedido } from './verificar-login.mjs';
import {
  garantirPracaPadrao, pracaAtual, fontesAtivas, descreverFonte, cidades, lojasDaCidade, trocarLoja, escolherCidade, atualizarLojas,
} from './pracas.js';

export const erro = (status, mensagem) => Object.assign(new Error(mensagem), { status });

/**
 * @param {object} o
 * @param {boolean} [o.publico] site público (Vercel): IA com login e limite, comandos só para o dono
 * @param {(opcoes:{forcar?:boolean}) => void} [o.disparar] como começar uma coleta agora
 * @param {() => boolean} [o.coletando] há coleta rodando neste processo (no PC)
 */
export async function criarApp({ publico = config.nuvem, disparar = () => {}, coletando = () => false } = {}) {
  const db = await abrirBanco(config.banco);
  await garantirPracaPadrao(db);
  await manterBanco(db);

  const pastaMini = publico ? path.join(os.tmpdir(), 'lupa-miniaturas') : path.join(path.dirname(config.banco), 'miniaturas');
  const miniaturas = criarMiniaturas(db, pastaMini);
  const consultas = criarConsultas(db, { foto: miniaturas.endereco });
  const ia = criarIA(db, { modelo: config.iaModelo, desligada: config.iaDesligada });
  let indiceVelho = true;
  const coleta = criarColeta(db, { aoAtualizar: () => { indiceVelho = true; } });

  // ---------- quem está pedindo ----------

  async function quem(req) {
    if (!publico) return { local: true, admin: true };
    const auth = req.headers.authorization;
    if (!auth) return null;
    try {
      const u = await usuarioDoPedido(auth, config.origem);
      const admin = config.admins.includes(String(u.email).toLowerCase()) || config.admins.includes(String(u.sub).toLowerCase());
      return { ...u, admin };
    } catch {
      return null; // token vencido ou de outro app: segue como visitante
    }
  }

  async function usoIA(usuario) {
    if (!usuario?.sub) return 0;
    return (await db.prepare('SELECT n FROM uso_ia WHERE usuario = ? AND dia = ?').get(usuario.sub, hojeSP()))?.n ?? 0;
  }

  /** Antes de uma busca nova com IA: null = pode; texto = por que não. */
  function autorizador(usuario) {
    if (!publico) return undefined;
    return async () => {
      if (!usuario?.sub) return 'login';
      if (usuario.admin) return null;
      const r = await db.prepare(`INSERT INTO uso_ia (usuario, dia, n) VALUES (?, ?, 1)
        ON CONFLICT (usuario, dia) DO UPDATE SET n = uso_ia.n + 1 WHERE uso_ia.n < ? RETURNING n`).get(usuario.sub, hojeSP(), config.iaLimiteDia);
      return r ? null : 'limite';
    };
  }

  // ---------- índice da busca (em memória, refeito quando os dados mudam) ----------

  let indice = null;
  let montando = null;
  async function pegarIndice() {
    const praca = await pracaAtual(db);
    const idade = indice ? Date.now() - indice.feitoEm : Infinity;
    // no PC a coleta avisa quando muda algo; na nuvem a coleta roda em outra função, então vale a idade
    const velho = !indice || indice.praca !== praca.slug
      || (publico ? idade > 10 * 60_000 : (indiceVelho && (!coletando() || idade > 30_000)) || (coletando() && idade > 45_000));
    if (velho) {
      montando ??= criarIndice(db, praca.slug).then((i) => { indice = i; indiceVelho = false; return i; }).finally(() => { montando = null; });
      return montando;
    }
    return indice;
  }

  // ---------- respostas ----------

  async function estado(usuario) {
    const praca = await pracaAtual(db);
    const [fontesLista, andamento, resumo, estadoIA, usados] = await Promise.all([
      fontesAtivas(db, praca.slug), coleta.andamento(), consultas.resumo(praca.slug), ia.estado(), usoIA(usuario),
    ]);
    const fontes = fontesLista.map((f) => {
      const a = andamento.get(f.id);
      return {
        ...descreverFonte(f),
        coleta: a ? { status: a.status, feito: a.feito, total: a.total, etapa: a.etapa, produtos: a.produtos, erros: a.erros, completa: a.completa } : null,
      };
    });
    return {
      hoje: hojeSP(), demo: config.demo,
      praca: { slug: praca.slug, nome: praca.nome, uf: praca.uf },
      fontes, coletando: coletando() || fontes.some((f) => f.coleta?.status === 'coletando'),
      resumo,
      ia: estadoIA,
      conta: {
        publico,
        usuario: usuario && !usuario.local ? { nome: usuario.nome, email: usuario.email, foto: usuario.foto } : null,
        admin: Boolean(usuario?.admin),
        ia: publico ? { limite: config.iaLimiteDia, usados, ilimitada: Boolean(usuario?.admin) } : null,
      },
      rotulos: { grupos: GRUPOS, codigos: ROTULOS, setores: NOME_SETOR, mercados: Object.fromEntries(ORDEM.map((m) => [m, MERCADOS[m].nome])) },
    };
  }

  async function buscar(q, mercado, usuario) {
    const praca = await pracaAtual(db);
    const consulta = String(q || '').trim().slice(0, 120);
    if (normalizar(consulta).length < 2) return { consulta, modo: 'simples', entendi: '', grupos: [], total: 0 };
    let ind = await pegarIndice();
    const resp = await ia.interpretar(consulta, { autorizar: autorizador(usuario) });
    const recusada = resp?.recusada || null;
    let interp = resp?.modo === 'ia' ? resp : interpretarSimples(ind, consulta);
    let grupos = resolver(ind, interp, { mercado });
    const vazio = (gs) => gs.every((g) => !g.itens.length);

    if (interp.modo === 'ia' && vazio(grupos)) {
      const simples = interpretarSimples(ind, consulta);
      const gs = resolver(ind, simples, { mercado });
      if (!vazio(gs)) { grupos = gs; interp = { ...simples, modo: 'ia', entendi: interp.entendi }; }
    }

    // nada no que já foi coletado: pergunta direto aos sites e guarda o que voltar
    let aoVivo = false;
    if (vazio(grupos) && !config.demo) {
      const termos = [...new Set([consulta, ...(interp.grupos || []).flatMap((g) => [g.marca, g.termos?.[0]])].filter(Boolean).map((t) => normalizar(t)))].slice(0, 2);
      const dia = hojeSP();
      const fontes = (await fontesAtivas(db, praca.slug)).filter((f) => !mercado || f.mercado === mercado);
      await Promise.all(fontes.map(async (f) => {
        for (const termo of termos) {
          try {
            const regs = await MERCADOS[f.mercado].modulo.buscarAoVivo(f, termo);
            if (regs.length) { await coleta.coletor.gravarLote(f, regs, dia); aoVivo = true; }
          } catch { /* um site fora do ar não derruba a busca */ }
        }
      }));
      if (aoVivo) {
        indice = null;
        ind = await pegarIndice();
        grupos = resolver(ind, interp, { mercado });
        if (vazio(grupos)) grupos = resolver(ind, interpretarSimples(ind, consulta), { mercado });
      }
    }

    const saida = await Promise.all(grupos.filter((g) => g.itens.length).map(async (g) => {
      const faixas = new Map(g.itens.map((x) => [`${x.fonte}-${x.item}`, x.faixa]));
      const cartoes = await consultas.cartoes(g.itens.map((x) => [x.fonte, x.item]));
      return { titulo: g.titulo, marca: g.marca, total: g.total, daMarca: g.daMarca, itens: cartoes.map((c) => ({ ...c, faixa: faixas.get(c.id) })) };
    }));
    const [estadoIA, usados] = await Promise.all([ia.estado(), usoIA(usuario)]);
    return {
      consulta, modo: interp.modo, entendi: interp.entendi || '', aoVivo, recusada,
      grupos: saida, total: saida.reduce((s, g) => s + g.total, 0),
      ia: estadoIA,
      usoIA: publico ? { limite: config.iaLimiteDia, usados, ilimitada: Boolean(usuario?.admin) } : null,
    };
  }

  const soDono = (u) => {
    if (config.demo) throw erro(400, 'Na demonstração a loja é fixa.');
    if (!u?.admin) throw erro(403, 'Só o dono da Lupa pode mudar isso.');
  };

  const rotas = {
    // para o monitor da vitrine: o banco responde e diz quando foi a última coleta de cada mercado
    'GET /api/saude': async () => {
      const fontes = await fontesAtivas(db, (await pracaAtual(db)).slug);
      return { ok: true, hoje: hojeSP(), coletas: Object.fromEntries(fontes.map((f) => [f.mercado, f.ultima_coleta ?? null])) };
    },
    'GET /api/estado': (p, c, u) => estado(u),
    'GET /api/ofertas': async (p) => consultas.ofertas({
      praca: (await pracaAtual(db)).slug, mercado: p.get('mercado'), grupo: p.get('grupo'), setor: p.get('setor'),
      cidade: p.get('cidade'), ordem: p.get('ordem'), pagina: p.get('pagina'), tamanho: p.get('tamanho'),
    }),
    'GET /api/busca': (p, c, u) => buscar(p.get('q'), MERCADOS[p.get('mercado')] ? p.get('mercado') : null, u),
    'GET /api/produto': async (p) => {
      const r = await consultas.produto(Number(p.get('fonte')), Number(p.get('item')), (await pracaAtual(db)).slug);
      if (!r) throw erro(404, 'Produto não encontrado.');
      return r;
    },
    'GET /api/cidades': async () => {
      await atualizarLojas(db).catch(() => {});
      return { atual: (await pracaAtual(db)).slug, cidades: await cidades(db) };
    },
    'GET /api/lojas': async (p) => {
      const praca = await pracaAtual(db);
      const ativas = await fontesAtivas(db, praca.slug);
      const lista = (await lojasDaCidade(db, p.get('cidade') || praca.nome)).map((l) => ({
        mercado: l.mercado, ref: l.ref, nome: l.nome, endereco: l.endereco, cidade: l.cidade,
        escolhida: ativas.some((f) => f.mercado === l.mercado && f.ref === l.ref),
      }));
      return { praca: praca.slug, lojas: lista, fontes: ativas.map(descreverFonte) };
    },
    'POST /api/praca': async (p, corpo, u) => {
      soDono(u);
      if (corpo.cidade) await escolherCidade(db, corpo.cidade);
      else if (corpo.mercado && corpo.ref) await trocarLoja(db, (await pracaAtual(db)).slug, corpo.mercado, String(corpo.ref));
      else throw erro(400, 'Informe a cidade ou a loja.');
      await cruzarMercados(db, (await pracaAtual(db)).slug); // outra loja na praça: a comparação entre mercados muda
      indice = null;
      disparar({}); // a loja nova começa a ser acompanhada já
      return estado(u);
    },
    'POST /api/coletar': async (p, corpo, u) => {
      if (config.demo) throw erro(400, 'A demonstração não coleta.');
      soDono(u);
      disparar({ forcar: Boolean(corpo.forcar) });
      return estado(u);
    },
  };

  /** Atende um pedido da API. Devolve [status, objeto]. */
  async function api(req, url, corpo) {
    const rota = rotas[`${req.method} ${url.pathname}`];
    if (!rota) return [404, { erro: 'Rota desconhecida.' }];
    try {
      const u = await quem(req);
      return [200, await rota(url.searchParams, corpo, u)];
    } catch (e) {
      if (!e.status) console.error(e);
      // no site público o detalhe do erro interno fica só no log
      return [e.status || 500, { erro: e.status ? e.message : 'Erro interno.', detalhe: e.status || publico ? undefined : String(e.message || e) }];
    }
  }

  return { db, api, coleta, miniaturas, pegarIndice };
}

/** Lê o corpo JSON de um POST (com limite de tamanho). */
export function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (c) => { dados += c; if (dados.length > 20_000) { reject(erro(413, 'Corpo grande demais.')); req.destroy(); } });
    req.on('end', () => { try { resolve(dados ? JSON.parse(dados) : {}); } catch { reject(erro(400, 'JSON inválido.')); } });
    req.on('error', reject);
  });
}

export function responderJson(res, status, obj) {
  const corpo = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(corpo), 'Cache-Control': 'no-store' });
  res.end(corpo);
}
