// O pedido do carrinho lido sem IA (desligada, sem login ou no limite): cada linha ou vírgula vira um item.

import { rotuloGramatura } from './gramatura.js';
import { lerRemedio, nomeSemMedidas, separarTamanho } from './remedio.js';
import { normalizar } from './texto.js';

// a vírgula de "12,5mg" e de "1,5kg" não separa itens, nem o "e" de "vitamina e"
const SEPARA = /[\n;]+|(?<!\d),|,(?!\d)|(?<!\bvitamina)\s+e\s+/i;
const QUANTIDADE = /^(\d{1,2})(?![\d.,])\s*(?:x\s*)?(.+)$/i;
const VASILHA = /^(?:caixas?|cxs?|frascos?|vidros?|pacotes?|cartelas?|tubos?|potes?|latas?)\s+(?:de\s+)?/i;

const itemDe = (nome, quantidade, tamanho = null) => ({ titulo: nome, emoji: '🛒', quantidade, tamanho, marca: null, termos: [nome], evitar: [], parecidos: [] });

function doMercado(partes) {
  return partes.map((p) => {
    const m = p.match(QUANTIDADE);
    return itemDe((m ? m[2] : p).slice(0, 60), m ? Number(m[1]) : 1);
  });
}

/** Na farmácia, "30 comprimidos" é a caixa que se quer, não trinta itens. */
function daFarmacia(partes) {
  const itens = [];
  for (const p of partes) {
    const ultimo = itens.at(-1);
    const { total, un } = lerRemedio(p);
    if (total && ultimo && !nomeSemMedidas(p)) { ultimo.tamanho = rotuloGramatura(total, un); continue; } // "losartana 50mg, 30 comprimidos"
    const m = p.match(QUANTIDADE);
    const conta = m && !/^\d+\s*(?:comp|c[aá]ps|dr[aá]g|un\b|unid|ml\b|g\b|mg\b|mcg\b|ui\b)/i.test(p);
    const x = separarTamanho((conta ? m[2] : p).replace(VASILHA, ''));
    const nome = x.nome.replace(/^de\s+/i, '').slice(0, 60).trim();
    if (nome) itens.push(itemDe(nome, conta ? Number(m[1]) : 1, x.total ? rotuloGramatura(x.total, x.un) : null));
  }
  return itens;
}

export function pedidoSimples(texto, tipo = 'mercado') {
  const partes = String(texto || '').split(SEPARA).map((s) => s.trim()).filter((s) => normalizar(s).length >= 2).slice(0, 25);
  const itens = (tipo === 'farmacia' ? daFarmacia : doMercado)(partes).map((it, k) => ({ id: `i${k}`, ...it }));
  return { resumo: itens.length ? `${itens.length} ${itens.length === 1 ? 'item' : 'itens'} da sua lista.` : '', itens, perguntas: [], modo: 'simples' };
}
