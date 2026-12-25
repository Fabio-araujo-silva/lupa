// Para quem está na loja com o produto na mão: do código de barras ao produto em cada loja.

import { config } from './config.js';
import { comoImpresso, daPropriaLoja, digitoCerto, limparCodigo } from './codigo.js';
import { MERCADOS, TIPOS, tipoDe } from './mercados/index.js';
import { fontesAtivas, pracaAtual } from './pracas.js';
import { similares } from './similares.js';
import { normalizar } from './texto.js';
import { hojeSP } from './tempo.js';

const PRESSA = 6_000; // quanto a pessoa espera pelos sites (ms)
// Loja que só mostra o código na página do produto (a Nissei): abre a dos que têm o nome mais parecido com o das outras.
// Medido em 25/12/2026 com 264 pares conhecidos: a primeira é a certa em 71% das vezes, e uma das cinco primeiras em 97%.
const PAGINAS = 5;
const PAGINAS_POR_DIA = 300; // o site recusa quem pede demais

const palavras = (nome) => new Set(nome.split(/[^a-z0-9,.]+/).filter(Boolean));

/** Os produtos de uma loja, do nome mais parecido ao menos. A palavra rara ("selene") vale mais que a comum ("comprimidos"). */
export function porNome(linhas, nome) {
  const nomes = linhas.map((l) => palavras(l.n)), vezes = new Map();
  for (const ws of nomes) for (const w of ws) vezes.set(w, (vezes.get(w) ?? 0) + 1);
  const peso = (w) => Math.log((linhas.length + 1) / vezes.get(w)) ** 2;
  const dito = palavras(normalizar(nome));
  const notas = nomes.map((ws) => {
    let comum = 0, tudo = 0;
    for (const w of ws) { const p = peso(w); tudo += p; if (dito.has(w)) comum += p; }
    return tudo ? comum / Math.sqrt(tudo) : 0;
  });
  return linhas.map((l, i) => i).filter((i) => notas[i] > 0).sort((a, b) => notas[b] - notas[a] || a - b).map((i) => linhas[i]);
}

/**
 * @param {object} o
 * @param {(fontes:object[], termos:string[], como:string, espera:number) => Promise<object>} o.perguntarAsLojas (src/app.js)
 * @param {(chave:string) => boolean} o.jaTentou cada pergunta aos sites é feita uma vez por dia
 * @param {(promessa:Promise) => void} o.depois o que acaba depois da resposta
 */
export function criarNaLoja({ db, consultas, coletor, catalogo, perguntarAsLojas, jaTentou, depois }) {
  let paginas = { dia: '', abertas: 0 };

  /** Abre as páginas dos produtos com nome parecido, uma a uma, e guarda todo código que vir, até achar este. */
  async function abrirPaginas(fonte, nome, codigo) {
    const { codigoNaPagina } = MERCADOS[fonte.mercado].modulo, dia = hojeSP();
    if (paginas.dia !== dia) paginas = { dia, abertas: 0 };
    if (paginas.abertas >= PAGINAS_POR_DIA) return;
    const { linhas } = await catalogo.indice(tipoDe(fonte.mercado));
    const itens = porNome(linhas.filter((l) => l.fonte === fonte.id), nome).slice(0, 12).map((l) => l.item);
    for (const i of (await coletor.semCodigoEntre(itens, dia)).slice(0, PAGINAS)) {
      paginas.abertas++;
      const { codigo: lido, falhou } = await codigoNaPagina(i, PRESSA);
      await coletor.guardarCodigo(fonte, i.id, lido, dia, falhou);
      if (falhou || limparCodigo(lido) === codigo) return;
    }
  }

  /**
   * O produto de um código lido na loja, em cada loja que o vende (o cartão diz onde e por quanto).
   * O que falta é perguntado na hora, uma vez por dia: à loja em que a pessoa está ou, se nenhuma o conhece, a todas.
   * @param {{em?: string|null, todas?: boolean}} [o] em: a loja em que a pessoa está; todas: pergunta a todas as que não o têm
   */
  async function peloCodigo(texto, { em = null, todas = false } = {}) {
    const codigo = limparCodigo(texto);
    if (!codigo || !digitoCerto(codigo)) throw Object.assign(new Error('Este número não é um código de barras.'), { status: 400 });
    if (daPropriaLoja(codigo)) return { codigo: comoImpresso(codigo), interno: true, produtos: [] };
    const praca = await pracaAtual(db);
    let produtos = await consultas.peloCodigo(codigo, praca.slug);
    const tem = (m) => produtos.some((c) => c.mercado === m);
    const faltam = config.demo ? [] : (await fontesAtivas(db, praca.slug))
      .filter((f) => !tem(f.mercado) && (todas || !produtos.length || f.mercado === em));
    const perguntar = (fontes) => fontes.filter((f) => !jaTentou(`${hojeSP()}|codigo|${codigo}|${f.mercado}`));

    const respondem = perguntar(faltam.filter((f) => MERCADOS[f.mercado].modulo.buscarPorCodigo));
    if (respondem.length) {
      const achados = await perguntarAsLojas(respondem, [codigo], 'buscarPorCodigo', PRESSA);
      const tipos = TIPOS.filter((t) => achados[t].length);
      if (tipos.length) produtos = await consultas.peloCodigo(codigo, praca.slug);
      // montar o índice da busca leva mais que a pergunta: a pessoa não espera por ele
      depois(Promise.all(tipos.map((t) => catalogo.juntar(t, achados[t]))).catch(() => {}));
    }

    // sem saber o nome, não há página para abrir; e só vale o esforço se é produto de farmácia, ou se a pessoa está lá
    const daFarmacia = produtos.some((c) => tipoDe(c.mercado) === 'farmacia');
    const naPagina = faltam.filter((f) => MERCADOS[f.mercado].modulo.codigoNaPagina);
    if (produtos.length && naPagina.length) {
      for (const f of perguntar(naPagina.filter((x) => daFarmacia || x.mercado === em))) {
        const nome = (produtos.find((c) => tipoDe(c.mercado) === tipoDe(f.mercado)) ?? produtos[0]).nome;
        await abrirPaginas(f, nome, codigo).catch(() => {}); // site fora do ar: mostra o que se sabe
      }
      produtos = await consultas.peloCodigo(codigo, praca.slug);
    }
    return { codigo: comoImpresso(codigo), interno: false, produtos };
  }

  /**
   * Os parecidos com este produto que custam menos pela mesma medida.
   * @param {string|null} em a loja em que a pessoa está; null = nenhuma das acompanhadas, e vêm todos em `fora`
   * @returns {Promise<{aqui: object[], fora: object[], remedio: boolean}>} cartões, com `economia` (0.18 = 18% mais barato)
   */
  async function parecidos(fonteId, itemId, em) {
    const item = await db.prepare(`SELECT f.mercado, i.id_externo AS idExterno FROM fontes f JOIN itens i ON i.mercado = f.mercado
      WHERE f.id = ? AND i.id = ? AND f.ativa = 1`).get(fonteId, itemId);
    if (!item) return null;
    const tipo = tipoDe(item.mercado), acha = (indice) => indice.linhas.find((l) => l.fonte === fonteId && l.item === itemId);
    let indice = await catalogo.indice(tipo), linha = acha(indice);
    if (!linha) { // acabou de ser achado no site: ainda não está no índice da busca
      indice = await catalogo.juntar(tipo, [[fonteId, [item.idExterno]]]);
      linha = acha(indice);
    }
    if (!linha) return { aqui: [], fora: [], remedio: false };
    const { aqui, fora, remedio } = similares(indice, linha, { mercado: em });
    const cartoes = await consultas.cartoes([...aqui, ...fora].map(({ l }) => [l.fonte, l.item]));
    const comEconomia = (xs) => xs.flatMap(({ l, economia }) => {
      const c = cartoes.find((x) => x.fonte === l.fonte && x.item === l.item);
      return c ? [{ ...c, economia }] : [];
    });
    return { aqui: comEconomia(aqui), fora: comEconomia(fora), remedio };
  }

  return { peloCodigo, parecidos };
}
