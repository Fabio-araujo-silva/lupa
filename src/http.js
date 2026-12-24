// Cliente HTTP dos coletores: cabeçalho de navegador, um pedido por vez por site com pausa
// entre eles, e nova tentativa com espera crescente quando o site reclama.

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const filas = new Map(); // host -> promessa do último pedido (serializa por host)
const ultimo = new Map(); // host -> instante do último pedido

export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function vez(host, intervalo) {
  const anterior = filas.get(host) ?? Promise.resolve();
  let liberar;
  const minha = new Promise((r) => (liberar = r));
  filas.set(host, anterior.then(() => minha));
  await anterior;
  const falta = intervalo + Math.random() * 350 - (Date.now() - (ultimo.get(host) ?? 0));
  if (falta > 0) await dormir(falta);
  ultimo.set(host, Date.now());
  return liberar;
}

// Monta a query com %20 (nunca "+"): o WAF do Savegnago devolve 400 para "+".
export function comQuery(url, params = {}) {
  const qs = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? `${url}${url.includes('?') ? '&' : '?'}${qs}` : url;
}

export class ErroHttp extends Error {
  constructor(status, url, corpo) {
    super(`HTTP ${status} em ${url}`);
    this.status = status;
    this.corpo = corpo;
  }
}

/**
 * Um pedido: espera a vez do site, tenta de novo quando ele reclama e entrega o corpo a `ler`.
 * Erro dentro de `ler` (resposta que não é o que se esperava) também conta como tentativa.
 * @param {string} url
 * @param {{params?:object, headers?:object, corpo?:string, intervalo?:number, tentativas?:number, timeout?:number}} o corpo: manda como POST
 * @param {(texto:string, resposta:Response, alvo:string) => any} ler
 */
async function pedir(url, o, ler) {
  const alvo = comQuery(url, o.params);
  const host = new URL(alvo).host;
  const tentativas = o.tentativas ?? 3;
  let erro;
  for (let i = 0; i < tentativas; i++) {
    const liberar = await vez(host, o.intervalo ?? 1200);
    try {
      const r = await fetch(alvo, {
        headers: {
          'User-Agent': UA,
          Accept: 'application/json, text/plain, */*',
          'Accept-Language': 'pt-BR,pt;q=0.9',
          ...o.headers,
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(o.timeout ?? 30000),
      });
      const texto = await r.text();
      if (r.status === 429 || r.status >= 500) throw new ErroHttp(r.status, alvo, texto.slice(0, 200));
      if (!r.ok) {
        // 4xx não melhora repetindo
        const e = new ErroHttp(r.status, alvo, texto.slice(0, 200));
        e.definitivo = true;
        throw e;
      }
      if (o.vazioOk && !texto.trim()) return null;
      try {
        return JSON.parse(texto);
      } catch {
        throw new ErroHttp(r.status, alvo, 'resposta não é JSON: ' + texto.slice(0, 120));
      }
    } catch (e) {
      erro = e;
      if (e.definitivo) break;
      await dormir(1500 * 2 ** i + Math.random() * 500);
    } finally {
      liberar();
    }
  }
  throw erro;
}
