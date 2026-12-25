#!/usr/bin/env node
// Lupa: servidor local. Serve a tela (web/), a API e roda a coleta diária em segundo plano.
//   node servidor.js               uso normal
//   node servidor.js --demo        banco de demonstração (histórico simulado, sem coleta)
//   node servidor.js --sem-coleta  não dispara coleta (útil quando o coletar.js já está rodando)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './src/config.js';
import { criarApp, lerCorpo, responderJson } from './src/app.js';
import { criarRotina } from './src/rotina.js';

let rotina = null;
const app = await criarApp({
  publico: false,
  disparar: (o) => rotina?.coletarAgora(o).catch(() => {}),
  coletando: () => Boolean(rotina?.ocupado()),
});
// a rotina e a API dividem o mesmo motor de coleta (e o aviso de "dados mudaram" para o índice da busca)
rotina = criarRotina(app.db, { coleta: app.coleta });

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

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  const mini = /^\/mini\/(\d+)\.jpg$/.exec(url.pathname);
  if (mini) { app.miniaturas.servir(req, res, Number(mini[1])).catch(() => { if (!res.headersSent) res.writeHead(500).end(); }); return; }
  if (!url.pathname.startsWith('/api/')) { servirArquivo(req, res, url.pathname); return; }
  const json = (status, obj) => responderJson(res, status, obj);
  try {
    let corpo = {};
    if (req.method === 'POST') {
      // só a própria página pode mandar comandos (um site qualquer aberto no navegador, não)
      const origem = req.headers.origin;
      if (origem && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origem)) { json(403, { erro: 'Origem não permitida.' }); return; }
      if (!/application\/json/.test(req.headers['content-type'] || '')) { json(415, { erro: 'Envie JSON.' }); return; }
      corpo = await lerCorpo(req);
    }
    json(...(await app.api(req, url, corpo)));
  } catch (e) {
    json(e.status || 500, { erro: e.status ? e.message : 'Erro interno.' });
  }
});

servidor.listen(config.porta, '127.0.0.1', () => {
  console.log(`Lupa no ar: http://127.0.0.1:${config.porta}${config.demo ? '  (DEMONSTRAÇÃO: histórico simulado)' : ''}`);
  if (!config.demo && !config.args.includes('--sem-coleta')) rotina.iniciar();
  // monta o índice da busca já agora (leva ~1 s no banco real): a primeira busca não paga essa espera
  setTimeout(() => { app.catalogo.indice().catch(() => { /* fica para a primeira busca */ }); }, 400);
  // miniaturas das fotos pesadas do que está em oferta: prepara agora e confere de novo a cada meia hora
  // (uma coleta nova traz ofertas novas); o que faltar é feito na hora em que a tela pedir
  if (app.miniaturas.ativa) {
    const aquecer = () => app.miniaturas.aquecer().then((n) => { if (n) console.log(`Miniaturas: ${n} fotos reduzidas.`); }).catch(() => {});
    setTimeout(aquecer, 3000);
    setInterval(aquecer, 30 * 60_000).unref();
  } else {
    console.log('Miniaturas desligadas (biblioteca sharp não instalada): as fotos vêm direto dos sites.');
  }
});
