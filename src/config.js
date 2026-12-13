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

export const NUVEM = Boolean(process.env.VERCEL);

const lista = (v) => String(v || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

export const config = {
  porta: Number(process.env.LUPA_PORTA) || 4141,
  // Postgres da Neon quando houver DATABASE_URL; senão um Postgres embutido numa pasta (só no PC)
  banco: process.env.DATABASE_URL || path.join(RAIZ, 'dados', DEMO ? 'pg-demo' : 'pg'),
  web: path.join(RAIZ, 'web'),
  demo: DEMO,
  nuvem: NUVEM,
  iaModelo: process.env.LUPA_IA_MODELO || 'claude-opus-5-5',
  iaDesligada: process.env.LUPA_IA === 'off',
  // site público: a busca com IA é só para quem entrou com o Google, com limite de buscas novas por dia
  iaLimiteDia: Number(process.env.LUPA_IA_LIMITE) || 20,
  // quem pode trocar loja, cidade e mandar coletar no site público (e-mail ou "sub" do Google)
  admins: lista(process.env.LUPA_ADMINS),
  origem: process.env.LUPA_ORIGEM || 'https://lupa-fabio-araujo.vercel.app',
  segredoCron: process.env.CRON_SECRET || '',
  args,
};
