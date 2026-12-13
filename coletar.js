#!/usr/bin/env node
// Coleta os preços de hoje pela linha de comando (o servidor faz o mesmo sozinho quando está ligado).
//   node coletar.js                 coleta o que ainda falta hoje
//   node coletar.js --forcar        coleta de novo mesmo que já tenha coletado hoje
//   node coletar.js --so=savegnago  só um mercado (savegnago, atacadao, tenda)

import { abrirBanco } from './src/banco.js';
import { manterBanco } from './src/manutencao.js';
import { config } from './src/config.js';
import { criarRotina } from './src/rotina.js';
import { atualizarLojas, garantirPracaPadrao, pracaAtual, fontesAtivas } from './src/pracas.js';
import { MERCADOS } from './src/mercados/index.js';

const db = abrirBanco(config.banco);
garantirPracaPadrao(db);
manterBanco(db);
await atualizarLojas(db).catch(() => {});

const so = config.args.find((a) => a.startsWith('--so='))?.slice(5).split(',') ?? null;
let ultimaLinha = 0;
const rotina = criarRotina(db, {
  aoMudar: (p) => {
    if (Date.now() - ultimaLinha < 15000 && p.status === 'coletando') return;
    ultimaLinha = Date.now();
    const pc = p.total ? Math.round((p.feito / p.total) * 100) : 0;
    console.log(`[${new Date().toLocaleTimeString('pt-BR')}] ${MERCADOS[p.mercado].nome.padEnd(10)} ${String(pc).padStart(3)}%  ${p.etapa}  (${p.produtos} produtos${p.erros ? `, ${p.erros} falhas` : ''})`);
  },
});

const praca = pracaAtual(db);
console.log(`Praça: ${praca.nome}. Lojas: ${fontesAtivas(db, praca.slug).map((f) => `${MERCADOS[f.mercado].nome} (${f.nome})`).join(', ')}`);
const res = await rotina.coletarAgora({ forcar: config.args.includes('--forcar'), so });
if (!res.length) console.log('Nada a coletar: os preços de hoje já estão no banco.');
for (const p of res) {
  const min = ((p.fim - p.inicio) / 60000).toFixed(1);
  console.log(`${MERCADOS[p.mercado].nome}: ${p.status} · ${p.produtos} produtos em ${p.feito} páginas, ${min} min${p.erros ? ` · ${p.erros} falhas (${p.ultimoErro})` : ''}${p.importados ? ` · ${p.importados} períodos antigos importados` : ''}`);
}
db.close();
