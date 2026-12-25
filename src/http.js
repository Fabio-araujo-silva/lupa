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

/** O site não quis responder (é diferente de ter falhado): insistir só piora. */
export const recusou = (e) => e?.status === 403 || e?.status === 429;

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
        method: o.corpo === undefined ? 'GET' : 'POST',
        body: o.corpo,
        headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9', ...o.headers },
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
      return ler(texto, r, alvo);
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

const ACEITA_JSON = 'application/json, text/plain, */*';

function lerJson(texto, r, alvo) {
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErroHttp(r.status, alvo, 'resposta não é JSON: ' + texto.slice(0, 120));
  }
}

/**
 * GET que devolve JSON.
 * @param {string} url
 * @param {{params?:object, headers?:object, intervalo?:number, tentativas?:number, timeout?:number, vazioOk?:boolean}} o
 *   vazioOk: resposta 200 sem corpo devolve null em vez de erro (há API que termina a lista assim)
 */
export const getJson = (url, o = {}) => pedir(url, { ...o, corpo: undefined, headers: { Accept: ACEITA_JSON, ...o.headers } },
  (texto, r, alvo) => (o.vazioOk && !texto.trim() ? null : lerJson(texto, r, alvo)));

/** GET de uma página: o HTML e os cookies que ela deu ("nome=valor"), para o pedido seguinte da mesma visita. */
export const getPagina = (url, o = {}) => pedir(url, { ...o, corpo: undefined, headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', ...o.headers } },
  (texto, r) => ({ texto, cookies: r.headers.getSetCookie().map((c) => c.split(';')[0]) }));

/** POST que devolve JSON. `corpo`: URLSearchParams vai como formulário; o resto, como JSON. */
export function postJson(url, corpo, o = {}) {
  const form = corpo instanceof URLSearchParams;
  return pedir(url, {
    ...o,
    corpo: form ? corpo.toString() : JSON.stringify(corpo),
    headers: { Accept: ACEITA_JSON, 'Content-Type': form ? 'application/x-www-form-urlencoded; charset=UTF-8' : 'application/json', ...o.headers },
  }, lerJson);
}
