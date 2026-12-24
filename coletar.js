#!/usr/bin/env node
// Coleta os preços de hoje pela linha de comando (o servidor faz o mesmo sozinho quando está ligado).
//   node coletar.js                 coleta o que ainda falta hoje
//   node coletar.js --forcar        coleta de novo mesmo que já tenha coletado hoje
//   node coletar.js --so=savegnago  só estas lojas, separadas por vírgula (savegnago, atacadao, tenda, americanas,
//                                   drogariasp, rosario, nissei)
// Com DATABASE_URL no .env, coleta direto no banco da nuvem.

import { abrirBanco } from './src/banco.js';
import { manterBanco } from './src/manutencao.js';
import { config } from './src/config.js';
import { criarRotina } from './src/rotina.js';
import { atualizarLojas, garantirPracaPadrao, pracaAtual, fontesAtivas } from './src/pracas.js';
import { MERCADOS } from './src/mercados/index.js';

const db = await abrirBanco(config.banco);
await garantirPracaPadrao(db);
await manterBanco(db);
await atualizarLojas(db).catch(() => {});

const so = config.args.find((a) => a.startsWith('--so='))?.slice(5).split(',') ?? null;
const rotina = criarRotina(db);
const praca = await pracaAtual(db);
const fontes = await fontesAtivas(db, praca.slug);
console.log(`Praça: ${praca.nome}. Lojas: ${fontes.map((f) => `${MERCADOS[f.mercado].nome} (${f.nome})`).join(', ')}`);

// andamento a cada 15 s
const relogio = setInterval(async () => {
  const a = await rotina.coleta.andamento().catch(() => new Map());
  for (const f of fontes) {
    const p = a.get(f.id);
    if (!p || p.status !== 'coletando') continue;
    const pc = Math.round((p.feito / Math.max(1, p.total)) * 100);
    console.log(`[${new Date().toLocaleTimeString('pt-BR')}] ${MERCADOS[f.mercado].nome.padEnd(18)} ${String(pc).padStart(3)}%  ${p.etapa || ''}  (${p.produtos} produtos${p.erros ? `, ${p.erros} falhas` : ''})`);
  }
}, 15_000);

const inicio = Date.now();
const r = await rotina.coletarAgora({ forcar: config.args.includes('--forcar'), so });
clearInterval(relogio);
const a = await rotina.coleta.andamento();
for (const f of fontes) {
  if (so && !so.includes(f.mercado)) continue;
  const p = a.get(f.id);
  console.log(`${MERCADOS[f.mercado].nome}: ${r.lojas[f.mercado] ?? '-'}${p ? ` · ${p.produtos} produtos · ${p.erros ? `${p.erros} falhas` : 'sem falhas'}` : ''}`);
}
console.log(`Levou ${((Date.now() - inicio) / 60000).toFixed(1)} min.`);
await db.fechar();
