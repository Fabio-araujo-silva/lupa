import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// .env do próprio projeto (nunca vai para o git). Variáveis já definidas no sistema têm prioridade.
const arquivoEnv = path.join(RAIZ, '.env');
if (fs.existsSync(arquivoEnv)) {
  for (const linha of fs.readFileSync(arquivoEnv, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || linha.trim().startsWith('#')) continue;
    const valor = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (valor && process.env[m[1]] === undefined) process.env[m[1]] = valor;
  }
}

const args = process.argv.slice(2);
export const DEMO = args.includes('--demo');

export const config = {
  porta: Number(process.env.LUPA_PORTA) || 4141,
  banco: path.join(RAIZ, 'dados', DEMO ? 'demo.db' : 'lupa.db'),
  web: path.join(RAIZ, 'web'),
  demo: DEMO,
  // histórico antigo do mercado-otimizador, se existir ao lado desta pasta
  otimizador: process.env.LUPA_OTIMIZADOR_DB || path.join(RAIZ, '..', 'mercado-otimizador', 'data', 'mercado.db'),
  iaModelo: process.env.LUPA_IA_MODELO || 'claude-opus-5-5',
  iaDesligada: process.env.LUPA_IA === 'off',
  args,
};
