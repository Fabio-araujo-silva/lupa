// Miniaturas locais das fotos pesadas.
//
// Savegnago e Atacadão (VTEX) entregam a foto no tamanho que a URL pedir: a tela usa 160 px, ~4 KB.
// O Tenda só publica a foto grande: de 600 a 1500 px de lado, até 250 KB, para aparecer num
// quadrado de 84 px. Decodificar isso durante a rolagem custa caro num computador sem placa de vídeo.
// Aqui a foto é baixada uma vez, reduzida e guardada em dados/miniaturas; a tela pede /mini/<item>.jpg.
// Na nuvem a pasta é a temporária da função, e quem guarda de verdade é o cache da Vercel (s-maxage).
//
// A biblioteca de imagens (sharp) é opcional: sem ela, a tela recebe o endereço original da foto.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

let sharp = null;
try {
  sharp = (await import('sharp')).default;
} catch { /* sem a biblioteca: segue com as fotos originais */ }

const LADO = 168; // o dobro dos 84 px do cartão: nítido também em tela de alta densidade
const PESADOS = new Set(['tenda']);
const SIMULTANEAS = 3;

const marca = (url) => crypto.createHash('sha1').update(url).digest('hex').slice(0, 16);

export function criarMiniaturas(db, pasta) {
  const ativa = Boolean(sharp);
  if (ativa) fs.mkdirSync(pasta, { recursive: true });
  const lerItem = db.prepare('SELECT mercado, imagem FROM itens WHERE id = ?');
  const emCurso = new Map(); // arquivo -> promessa
  const falhas = new Map(); // arquivo -> quando falhou (não insiste por 10 min)
  let rodando = 0;
  const fila = [];

  const serve = (mercado, url) => ativa && PESADOS.has(mercado) && /^https:\/\//.test(url || '');
  const arquivoDe = (url) => path.join(pasta, `${marca(url)}.jpg`);

  /** Endereço que a tela deve usar para a foto de um item (null = este item usa a foto do próprio site). */
  function endereco(mercado, item, url) {
    return serve(mercado, url) ? `/mini/${item}.jpg?v=${marca(url).slice(0, 8)}` : null;
  }

  function vez() {
    if (rodando < SIMULTANEAS) { rodando++; return Promise.resolve(); }
    return new Promise((ok) => fila.push(ok));
  }
  function soltar() {
    const proximo = fila.shift();
    if (proximo) proximo();
    else rodando--;
  }

  async function gerar(url, arquivo) {
    await vez();
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'Mozilla/5.0 (Lupa; miniatura)' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const original = Buffer.from(await r.arrayBuffer());
      if (original.length > 12_000_000) throw new Error('foto grande demais');
      const pequeno = await sharp(original, { failOn: 'none' })
        .resize(LADO, LADO, { fit: 'contain', background: '#ffffff' })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 82, mozjpeg: true })
        .toBuffer();
      const provisorio = `${arquivo}.${process.pid}.tmp`;
      await fs.promises.writeFile(provisorio, pequeno);
      await fs.promises.rename(provisorio, arquivo);
      return true;
    } finally {
      soltar();
    }
  }

  /** Garante a miniatura no disco. Devolve o caminho do arquivo, ou null se não deu. */
  async function garantir(url) {
    const arquivo = arquivoDe(url);
    if (fs.existsSync(arquivo)) return arquivo;
    const falhou = falhas.get(arquivo);
    if (falhou && Date.now() - falhou < 600_000) return null;
    let p = emCurso.get(arquivo);
    if (!p) {
      p = gerar(url, arquivo).then(() => arquivo, () => { falhas.set(arquivo, Date.now()); return null; }).finally(() => emCurso.delete(arquivo));
      emCurso.set(arquivo, p);
    }
    return p;
  }

  /** Atende GET /mini/<item>.jpg. */
  async function servir(req, res, item) {
    const l = Number.isInteger(item) ? await lerItem.get(item) : null;
    if (!l || !l.imagem) { res.writeHead(404).end(); return; }
    if (!serve(l.mercado, l.imagem)) { res.writeHead(302, { Location: l.imagem, 'Cache-Control': 'no-store' }).end(); return; }
    const arquivo = await garantir(l.imagem);
    // não deu para reduzir agora: a tela fica com a foto original, e a próxima visita tenta de novo
    if (!arquivo) { res.writeHead(302, { Location: l.imagem, 'Cache-Control': 'no-store' }).end(); return; }
    fs.stat(arquivo, (erro, st) => {
      if (erro) { res.writeHead(302, { Location: l.imagem, 'Cache-Control': 'no-store' }).end(); return; }
      // o endereço leva a marca da foto (?v=), então o navegador pode guardar para sempre
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': st.size, 'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable' });
      fs.createReadStream(arquivo).pipe(res);
    });
  }

  /**
   * Prepara de antemão as miniaturas do que está em oferta (o que a tela inicial mostra),
   * para a primeira rolagem já encontrar tudo pronto. Devolve quantas fez.
   */
  async function aquecer() {
    if (!ativa) return 0;
    const itens = await db.prepare(`SELECT DISTINCT i.imagem FROM vereditos v JOIN fontes f ON f.id = v.fonte_id JOIN itens i ON i.id = v.item_id
      WHERE f.ativa = 1 AND v.em_oferta = 1 AND f.mercado IN (${[...PESADOS].map(() => '?').join(', ')}) AND i.imagem LIKE 'https://%'`).all(...PESADOS);
    const faltam = itens.map((l) => l.imagem).filter((u) => !fs.existsSync(arquivoDe(u)));
    let feitas = 0;
    // de duas em duas, para não disputar a máquina com a tela
    for (let i = 0; i < faltam.length; i += 2) {
      const r = await Promise.all(faltam.slice(i, i + 2).map((u) => garantir(u)));
      feitas += r.filter(Boolean).length;
    }
    return feitas;
  }

  return { ativa, endereco, servir, aquecer };
}
