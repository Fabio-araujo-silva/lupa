#!/usr/bin/env node
// Lupa: servidor local. Serve a tela (web/), a API e roda a coleta diária em segundo plano.
//   node servidor.js               uso normal
//   node servidor.js --demo        banco de demonstração (histórico simulado, sem coleta)
//   node servidor.js --sem-coleta  não dispara coleta (útil quando o coletar.js já está rodando)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { abrirBanco } from './src/banco.js';
import { manterBanco } from './src/manutencao.js';
import { config } from './src/config.js';
import { criarRotina } from './src/rotina.js';
import { criarConsultas } from './src/consulta.js';
import { criarIndice, interpretarSimples, resolver } from './src/busca.js';
import { criarIA } from './src/ia.js';
import { criarMiniaturas } from './src/miniaturas.js';
import { cruzarMercados } from './src/cidade.js';
import { MERCADOS, ORDEM } from './src/mercados/index.js';
import { GRUPOS, ROTULOS } from './src/veredito.js';
import { NOME_SETOR, normalizar } from './src/texto.js';
import { hojeSP } from './src/tempo.js';
import {
  garantirPracaPadrao, pracaAtual, fontesAtivas, descreverFonte, cidades, lojasDaCidade, trocarLoja, escolherCidade, atualizarLojas,
} from './src/pracas.js';

const db = abrirBanco(config.banco);
garantirPracaPadrao(db);
manterBanco(db);
const miniaturas = criarMiniaturas(db, path.join(path.dirname(config.banco), 'miniaturas'));
const consultas = criarConsultas(db, { foto: miniaturas.endereco });
const ia = criarIA(db, { modelo: config.iaModelo, desligada: config.iaDesligada });

// ---------- índice da busca (em memória, refeito quando os dados mudam) ----------
let indice = null;
let indiceVelho = true;
function pegarIndice() {
  const praca = pracaAtual(db);
  const coletando = rotina.coletor.ocupado();
  const idade = indice ? Date.now() - indice.feitoEm : Infinity;
  if (!indice || indice.praca !== praca.slug || (indiceVelho && (!coletando || idade > 30_000)) || (coletando && idade > 45_000)) {
    indice = criarIndice(db, praca.slug);
    indiceVelho = false;
  }
  return indice;
}

const rotina = criarRotina(db, { aoAtualizar: () => { indiceVelho = true; } });

// ---------- API ----------

function estado() {
  const praca = pracaAtual(db);
  const fontes = fontesAtivas(db, praca.slug).map((f) => {
    const a = rotina.coletor.andamento.get(f.id);
    return {
      ...descreverFonte(f),
      coleta: a ? { status: a.status, feito: a.feito, total: a.total, etapa: a.etapa, produtos: a.produtos, erros: a.erros, completa: a.completa } : null,
    };
  });
  return {
    hoje: hojeSP(), demo: config.demo,
    praca: { slug: praca.slug, nome: praca.nome, uf: praca.uf },
    fontes, coletando: rotina.coletor.ocupado(),
    resumo: consultas.resumo(praca.slug),
    ia: ia.estado(),
    rotulos: { grupos: GRUPOS, codigos: ROTULOS, setores: NOME_SETOR, mercados: Object.fromEntries(ORDEM.map((m) => [m, MERCADOS[m].nome])) },
  };
}

async function buscar(q, mercado) {
  const praca = pracaAtual(db);
  const consulta = String(q || '').trim().slice(0, 120);
  if (normalizar(consulta).length < 2) return { consulta, modo: 'simples', entendi: '', grupos: [], total: 0 };
  let ind = pegarIndice();
  let interp = (await ia.interpretar(consulta)) || interpretarSimples(ind, consulta);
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
    await Promise.all(fontesAtivas(db, praca.slug).filter((f) => !mercado || f.mercado === mercado).map(async (f) => {
      for (const termo of termos) {
        try {
          const regs = await MERCADOS[f.mercado].modulo.buscarAoVivo(f, termo);
          if (regs.length) { rotina.coletor.gravarLote(f, regs, dia); aoVivo = true; }
        } catch { /* um site fora do ar não derruba a busca */ }
      }
    }));
    if (aoVivo) {
      indice = null;
      ind = pegarIndice();
      grupos = resolver(ind, interp, { mercado });
      if (vazio(grupos)) grupos = resolver(ind, interpretarSimples(ind, consulta), { mercado });
    }
  }

  const saida = grupos.filter((g) => g.itens.length).map((g) => {
    const faixas = new Map(g.itens.map((x) => [`${x.fonte}-${x.item}`, x.faixa]));
    return {
      titulo: g.titulo, marca: g.marca, total: g.total, daMarca: g.daMarca,
      itens: consultas.cartoes(g.itens.map((x) => [x.fonte, x.item]), praca.slug).map((c) => ({ ...c, faixa: faixas.get(c.id) })),
    };
  });
  return {
    consulta, modo: interp.modo, entendi: interp.entendi || '', aoVivo,
    grupos: saida, total: saida.reduce((s, g) => s + g.total, 0),
    ia: ia.estado(),
  };
}

const rotas = {
  'GET /api/estado': () => estado(),
  'GET /api/ofertas': (p) => consultas.ofertas({
    praca: pracaAtual(db).slug, mercado: p.get('mercado'), grupo: p.get('grupo'), setor: p.get('setor'),
    cidade: p.get('cidade'), ordem: p.get('ordem'), pagina: p.get('pagina'), tamanho: p.get('tamanho'),
  }),
  'GET /api/busca': (p) => buscar(p.get('q'), MERCADOS[p.get('mercado')] ? p.get('mercado') : null),
  'GET /api/produto': (p) => {
    const r = consultas.produto(Number(p.get('fonte')), Number(p.get('item')), pracaAtual(db).slug);
    if (!r) throw Object.assign(new Error('Produto não encontrado.'), { status: 404 });
    return r;
  },
  'GET /api/cidades': async () => {
    await atualizarLojas(db).catch(() => {});
    const praca = pracaAtual(db);
    return { atual: praca.slug, cidades: cidades(db) };
  },
  'GET /api/lojas': (p) => {
    const praca = pracaAtual(db);
    const ativas = fontesAtivas(db, praca.slug);
    const lista = lojasDaCidade(db, p.get('cidade') || praca.nome).map((l) => ({
      mercado: l.mercado, ref: l.ref, nome: l.nome, endereco: l.endereco, cidade: l.cidade,
      escolhida: ativas.some((f) => f.mercado === l.mercado && f.ref === l.ref),
    }));
    return { praca: praca.slug, lojas: lista, fontes: ativas.map(descreverFonte) };
  },
  'POST /api/praca': async (_, corpo) => {
    if (config.demo) throw Object.assign(new Error('Na demonstração a loja é fixa.'), { status: 400 });
    if (corpo.cidade) await escolherCidade(db, corpo.cidade);
    else if (corpo.mercado && corpo.ref) trocarLoja(db, pracaAtual(db).slug, corpo.mercado, String(corpo.ref));
    else throw Object.assign(new Error('Informe a cidade ou a loja.'), { status: 400 });
    cruzarMercados(db, pracaAtual(db).slug); // outra loja na praça: a comparação entre mercados muda
    indice = null;
    rotina.coletarAgora().catch(() => {}); // a loja nova começa a ser acompanhada já
    return estado();
  },
  'POST /api/coletar': (_, corpo) => {
    if (config.demo) throw Object.assign(new Error('A demonstração não coleta.'), { status: 400 });
    rotina.coletarAgora({ forcar: Boolean(corpo.forcar) }).catch(() => {});
    return estado();
  },
};

// ---------- HTTP ----------

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
};

function servirArquivo(req, res, caminhoUrl) {
  const rel = caminhoUrl === '/' ? 'index.html' : decodeURIComponent(caminhoUrl).replace(/^\/+/, '');
  const arquivo = path.resolve(config.web, rel);
  if (!arquivo.startsWith(config.web + path.sep) && arquivo !== path.join(config.web, 'index.html')) { res.writeHead(403).end(); return; }
  fs.stat(arquivo, (erro, st) => {
    if (erro || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não encontrado'); return; }
    const etag = `"${st.size}-${Math.round(st.mtimeMs)}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304).end(); return; }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream', 'Content-Length': st.size, ETag: etag, 'Cache-Control': 'no-cache' });
    fs.createReadStream(arquivo).pipe(res);
  });
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (c) => { dados += c; if (dados.length > 20_000) { reject(Object.assign(new Error('Corpo grande demais.'), { status: 413 })); req.destroy(); } });
    req.on('end', () => { try { resolve(dados ? JSON.parse(dados) : {}); } catch { reject(Object.assign(new Error('JSON inválido.'), { status: 400 })); } });
    req.on('error', reject);
  });
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  const mini = /^\/mini\/(\d+)\.jpg$/.exec(url.pathname);
  if (mini) { miniaturas.servir(req, res, Number(mini[1])).catch(() => { if (!res.headersSent) res.writeHead(500).end(); }); return; }
  if (!url.pathname.startsWith('/api/')) { servirArquivo(req, res, url.pathname); return; }
  const rota = rotas[`${req.method} ${url.pathname}`];
  const json = (status, obj) => {
    const corpo = JSON.stringify(obj);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(corpo), 'Cache-Control': 'no-store' });
    res.end(corpo);
  };
  if (!rota) { json(404, { erro: 'Rota desconhecida.' }); return; }
  try {
    let corpo = {};
    if (req.method === 'POST') {
      // só a própria página pode mandar comandos (um site qualquer aberto no navegador, não)
      const origem = req.headers.origin;
      if (origem && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origem)) { json(403, { erro: 'Origem não permitida.' }); return; }
      if (!/application\/json/.test(req.headers['content-type'] || '')) { json(415, { erro: 'Envie JSON.' }); return; }
      corpo = await lerCorpo(req);
    }
    json(200, await rota(url.searchParams, corpo));
  } catch (e) {
    json(e.status || 500, { erro: e.status ? e.message : 'Erro interno.', detalhe: e.status ? undefined : String(e.message || e) });
  }
});

servidor.listen(config.porta, '127.0.0.1', () => {
  console.log(`Lupa no ar: http://127.0.0.1:${config.porta}${config.demo ? '  (DEMONSTRAÇÃO: histórico simulado)' : ''}`);
  if (!config.demo && !config.args.includes('--sem-coleta')) rotina.iniciar();
  // monta o índice da busca já agora (leva ~1 s no banco real): a primeira busca não paga essa espera
  setTimeout(() => { try { pegarIndice(); } catch { /* fica para a primeira busca */ } }, 400);
  // miniaturas das fotos pesadas do que está em oferta: prepara agora e confere de novo a cada meia hora
  // (uma coleta nova traz ofertas novas); o que faltar é feito na hora em que a tela pedir
  if (miniaturas.ativa) {
    const aquecer = () => miniaturas.aquecer().then((n) => { if (n) console.log(`Miniaturas: ${n} fotos reduzidas.`); }).catch(() => {});
    setTimeout(aquecer, 3000);
    setInterval(aquecer, 30 * 60_000).unref();
  } else {
    console.log('Miniaturas desligadas (biblioteca sharp não instalada): as fotos vêm direto dos sites.');
  }
});
