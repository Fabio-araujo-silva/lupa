// Lupa: o carrinho vira imagem (cupom fiscal estilizado) para mandar no WhatsApp.
// No celular, o menu de compartilhar do sistema já oferece o WhatsApp com a imagem anexada; no computador,
// a imagem é baixada e o WhatsApp Web abre com a lista em texto.

import { brl, nomeMercado } from './util.js';
import { diz } from './modo.js';

const L = 1080;            // largura da imagem
const M = 64;              // margem do cupom
const LINHA = 76;          // altura de cada item
const CORES = {
  savegnago: '#257de0', atacadao: '#f47230', tenda: '#00b894', americanas: '#d6246e',
  drogariasp: '#c0189d', rosario: '#884400', nissei: '#2288ee',
};
const FONTE = '"Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
const EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

function cortar(ctx, texto, largura) {
  if (ctx.measureText(texto).width <= largura) return texto;
  let t = texto;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > largura) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Desenha o cupom. @param c { titulo, quando, modo, linhas: [{ emoji, qtd, nome, mercado, preco }], porMercado: {m: total}, total, economia } */
export function desenharCupom(c) {
  const linhas = c.linhas.filter((l) => l.nome);
  const mercados = Object.entries(c.porMercado || {}).filter(([, v]) => v > 0);
  const alto = 360 + linhas.length * LINHA + mercados.length * 52 + 220 + (c.economia ? 60 : 0);
  const cv = document.createElement('canvas');
  cv.width = L; cv.height = alto;
  const ctx = cv.getContext('2d');

  // fundo e papel
  const fundo = ctx.createLinearGradient(0, 0, L, alto);
  fundo.addColorStop(0, '#dfe9fb'); fundo.addColorStop(1, '#eaf6ef');
  ctx.fillStyle = fundo; ctx.fillRect(0, 0, L, alto);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(14,21,38,0.12)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12;
  ctx.beginPath(); ctx.roundRect(M - 24, 40, L - 2 * (M - 24), alto - 80, 36); ctx.fill();
  ctx.shadowColor = 'transparent';

  // cabeçalho
  let y = 120;
  ctx.fillStyle = '#0e1526';
  ctx.font = `700 52px ${FONTE}`;
  ctx.fillText(cortar(ctx, c.titulo || 'Meu carrinho', L - 2 * M - 80), M, y);
  ctx.font = `48px ${EMOJI}`;
  ctx.fillText('🛒', L - M - 56, y);
  y += 52;
  ctx.font = `400 28px ${FONTE}`;
  ctx.fillStyle = '#5b667a';
  ctx.fillText(`${c.quando} · ${c.modo}`, M, y);
  y += 40;
  ctx.setLineDash([10, 10]); ctx.strokeStyle = '#c9d0dc'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(L - M, y); ctx.stroke(); ctx.setLineDash([]);
  y += 30;

  // itens
  for (const l of linhas) {
    y += 46;
    ctx.font = `38px ${EMOJI}`;
    ctx.fillText(l.emoji || '🛒', M, y);
    ctx.fillStyle = '#0e1526';
    ctx.font = `600 30px ${FONTE}`;
    const preco = brl(l.preco * l.qtd);
    const largPreco = ctx.measureText(preco).width;
    ctx.fillText(cortar(ctx, `${l.qtd > 1 ? `${l.qtd}× ` : ''}${l.nome}`, L - 2 * M - 70 - largPreco - 24), M + 62, y - 8);
    ctx.fillText(preco, L - M - largPreco, y - 8);
    ctx.fillStyle = CORES[l.mercado] || '#5b667a';
    ctx.beginPath(); ctx.arc(M + 70, y + 18, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5b667a';
    ctx.font = `400 24px ${FONTE}`;
    ctx.fillText(`${nomeMercado(l.mercado)}${l.qtd > 1 ? ` · ${brl(l.preco)} cada` : ''}`, M + 84, y + 26);
    y += LINHA - 46;
  }

  y += 24;
  ctx.setLineDash([10, 10]); ctx.strokeStyle = '#c9d0dc';
  ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(L - M, y); ctx.stroke(); ctx.setLineDash([]);
  y += 22;

  // por mercado
  for (const [m, v] of mercados) {
    y += 40;
    ctx.fillStyle = CORES[m] || '#5b667a';
    ctx.beginPath(); ctx.arc(M + 8, y - 10, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#28324a'; ctx.font = `500 28px ${FONTE}`;
    ctx.fillText(nomeMercado(m), M + 28, y);
    const t = brl(v); ctx.fillText(t, L - M - ctx.measureText(t).width, y);
    y += 12;
  }

  // total
  y += 70;
  ctx.fillStyle = '#0e1526';
  ctx.font = `700 34px ${FONTE}`;
  ctx.fillText('Total', M, y);
  ctx.font = `800 60px ${FONTE}`;
  const total = brl(c.total);
  ctx.fillText(total, L - M - ctx.measureText(total).width, y + 4);
  if (c.economia) {
    y += 60;
    ctx.fillStyle = '#006c10'; ctx.font = `600 28px ${FONTE}`;
    const e = `Economia de ${brl(c.economia)} contra fazer tudo no mercado mais caro`;
    ctx.fillText(cortar(ctx, e, L - 2 * M), M, y);
  }
  y += 70;
  ctx.fillStyle = '#98a2b3'; ctx.font = `400 24px ${FONTE}`;
  const rodape = 'Montado pela Lupa · lupa-fabio-araujo.vercel.app';
  ctx.fillText(rodape, (L - ctx.measureText(rodape).width) / 2, y);
  return cv;
}

export function textoDoCarrinho(c) {
  const linhas = c.linhas.filter((l) => l.nome).map((l) => `${l.emoji || '•'} ${l.qtd > 1 ? `${l.qtd}× ` : ''}${l.nome} — ${brl(l.preco * l.qtd)} (${nomeMercado(l.mercado)})`);
  return [`🛒 *${c.titulo || 'Meu carrinho'}*`, ...linhas, '', `*Total: ${brl(c.total)}*`, '', 'Montado pela Lupa: https://lupa-fabio-araujo.vercel.app'].join('\n');
}

/** Compartilha: imagem pelo menu do sistema quando dá; senão baixa a imagem e abre o WhatsApp com o texto. */
export async function compartilharNoWhatsApp(c) {
  const cv = desenharCupom(c);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
  const arquivo = new File([blob], 'carrinho-lupa.png', { type: 'image/png' });
  const texto = textoDoCarrinho(c);
  if (navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo], text: texto });
      return 'compartilhado';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelado';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: 'carrinho-lupa.png' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
  return 'baixado';
}
