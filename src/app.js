// A Lupa sem o transporte: banco, coleta, busca e as rotas da API.
//
// Quem usa:
//   servidor.js       no PC (http do Node, coleta em segundo plano, tudo liberado para quem está na máquina)
//   api/[...rota].js  na Vercel (uma função por pedido; coleta pelo agendador; conta Google para a IA)
//
// No site público:
//   - qualquer um vê as ofertas e busca; a busca com IA só para quem entrou com o Google, com limite por dia
//     (busca que alguém já fez sai do banco, de graça, para todos);
//   - trocar loja, cidade e mandar coletar é só para o dono (LUPA_ADMINS).

import os from 'node:os';
import path from 'node:path';
import { abrirBanco } from './banco.js';
import { manterBanco } from './manutencao.js';
import { config } from './config.js';
import { criarConsultas } from './consulta.js';
import { criarColeta } from './coleta.js';
import { criarCatalogo } from './catalogo.js';
import { daLoja, interpretarSimples, resolver, separarTamanhoDito } from './busca.js';
import { lerCriterio, pedeCarrinho, umaPergunta } from './criterio.js';
import { comidasDaIA, emLista, nutriDoCartao, pesquisar, redondo } from './ranking.js';
import { NUTRIENTES } from './nutrientes.js';
import { criarIA } from './ia.js';
import { candidatos, emPartes, limparAnteriores, limparItens, montarCarrinho, preparar, repetirCarrinho, substituto } from './carrinho.js';
import { pedidoSimples, repartir } from './pedido-simples.js';
import { criarMiniaturas } from './miniaturas.js';
import { cruzarMercados } from './cidade.js';
import { criarNaLoja } from './na-loja.js';
import { espaco } from './historico.js';
import { doTipo, lerTipo, MERCADOS, ORDEM, TIPOS, tipoDe } from './mercados/index.js';
import { GRUPOS, ROTULOS } from './veredito.js';
import { NOME_SETOR, normalizar } from './texto.js';
import { hojeSP } from './tempo.js';
import { usuarioDoPedido } from './verificar-login.mjs';
import {
  garantirPracaPadrao, pracaAtual, fontesAtivas, descreverFonte, cidades, lojasDaCidade, trocarLoja, escolherCidade, atualizarLojas,
} from './pracas.js';

const MAX_PEDIDO = 4000; // letras de um pedido (100 itens de 40)
const QUASE_CHEIO = 0.8; // do espaço do banco: dá anos para o dono decidir o que fazer

export const erro = (status, mensagem) => Object.assign(new Error(mensagem), { status });

/**
 * @param {object} o
 * @param {number} [o.esperaAoVivo] quanto a busca espera pelos sites das lojas (ms)
 * @param {(promessa:Promise) => void} [o.depois] o que acaba depois da resposta: na nuvem, a função dorme assim que responde
 * @param {boolean} [o.publico] site público (Vercel): IA com login e limite, comandos só para o dono
 * @param {(opcoes:{forcar?:boolean, so?:string[]|null}) => void} [o.disparar] como começar uma coleta agora
 * @param {() => boolean} [o.coletando] há coleta rodando neste processo (no PC)
 * @param {object} [o.cofre] onde o catálogo espera pela próxima instância (src/catalogo.js)
 */
export async function criarApp({ publico = config.nuvem, disparar = () => {}, coletando = () => false, cofre = null, depois = () => {}, esperaAoVivo = 15_000 } = {}) {
  const db = await abrirBanco(config.banco);
  await garantirPracaPadrao(db);
  await manterBanco(db);

  // ao lado do banco no PC; na pasta temporária quando o banco não é uma pasta (nuvem, memória)
  const semPasta = publico || /^(:memory:|postgres)/.test(config.banco);
  const pastaMini = semPasta ? path.join(os.tmpdir(), 'lupa-miniaturas') : path.join(path.dirname(config.banco), 'miniaturas');
  const miniaturas = criarMiniaturas(db, pastaMini);
  const consultas = criarConsultas(db, { foto: miniaturas.endereco });
  const ia = criarIA(db, { modelo: config.iaModelo, desligada: config.iaDesligada });
  const catalogo = criarCatalogo(db, cofre);
  const coleta = criarColeta(db, publico ? {} : { aCada: 45_000 }); // no PC ler o catálogo de novo não custa nada

  // ---------- quem está pedindo ----------

  async function quem(req) {
    if (!publico) return { local: true, admin: true };
    const auth = req.headers.authorization;
    if (!auth) return null;
    try {
      const u = await usuarioDoPedido(auth, config.origem);
      const admin = config.admins.includes(String(u.email).toLowerCase()) || config.admins.includes(String(u.sub).toLowerCase());
      return { ...u, admin };
    } catch {
      return null; // token vencido ou de outro app: segue como visitante
    }
  }

  async function usoIA(usuario) {
    if (!usuario?.sub) return 0;
    return (await db.prepare('SELECT n FROM uso_ia WHERE usuario = ? AND dia = ?').get(usuario.sub, hojeSP()))?.n ?? 0;
  }

  /** Antes de uma busca nova com IA: null = pode; texto = por que não. */
  function autorizador(usuario) {
    if (!publico) return undefined;
    return async () => {
      if (!usuario?.sub) return 'login';
      if (usuario.admin) return null;
      const r = await db.prepare(`INSERT INTO uso_ia (usuario, dia, n) VALUES (?, ?, 1)
        ON CONFLICT (usuario, dia) DO UPDATE SET n = uso_ia.n + 1 WHERE uso_ia.n < ? RETURNING n`).get(usuario.sub, hojeSP(), config.iaLimiteDia);
      return r ? null : 'limite';
    };
  }

  // ---------- respostas ----------

  async function estado(usuario) {
    const praca = await pracaAtual(db);
    const [fontesLista, andamento, resumos, estadoIA, usados, disco] = await Promise.all([
      fontesAtivas(db, praca.slug), coleta.andamento(), consultas.resumos(praca.slug), ia.estado(), usoIA(usuario), usuario?.admin ? espaco(db) : null,
    ]);
    const fontes = fontesLista.map((f) => {
      const a = andamento.get(f.id);
      return {
        ...descreverFonte(f),
        coleta: a ? { status: a.status, feito: a.feito, total: a.total, etapa: a.etapa, produtos: a.produtos, erros: a.erros, completa: a.completa } : null,
      };
    });
    return {
      hoje: hojeSP(), demo: config.demo,
      praca: { slug: praca.slug, nome: praca.nome, uf: praca.uf },
      fontes, coletando: coletando() || fontes.some((f) => f.coleta?.status === 'coletando'),
      resumos,
      resumo: resumos.mercado, // quem estava com a página aberta antes dos dois modos ainda lê este
      ia: estadoIA,
      conta: {
        publico,
        usuario: usuario && !usuario.local ? { nome: usuario.nome, email: usuario.email, foto: usuario.foto } : null,
        admin: Boolean(usuario?.admin),
        bancoCheio: disco?.limite && disco.usado > disco.limite * QUASE_CHEIO ? disco.usado / disco.limite : null,
        ia: publico ? { limite: config.iaLimiteDia, usados, ilimitada: Boolean(usuario?.admin) } : null,
      },
      rotulos: { grupos: GRUPOS, codigos: ROTULOS, setores: NOME_SETOR, mercados: Object.fromEntries(ORDEM.map((m) => [m, MERCADOS[m].nome])), tipos: Object.fromEntries(ORDEM.map((m) => [m, tipoDe(m)])) },
    };
  }

  // ---------- o que o catálogo do dia não tem: pergunta aos sites na hora ----------

  const tentouAoVivo = new Set(); // "dia|tipo|busca|mercado" que já perguntou aos sites hoje
  /** Cada pergunta é feita uma vez por dia. */
  const jaTentou = (chave) => tentouAoVivo.has(chave) || !tentouAoVivo.add(chave);

  /**
   * Pergunta às lojas e guarda o que voltar, sem esperar mais que `espera` (ms) por elas.
   * @param {string[]} termos o que perguntar a cada uma, um depois do outro
   * @param {'buscarAoVivo'|'buscarPorCodigo'} como a pergunta, no módulo da loja (nem toda loja responde a todas)
   * @returns {Promise<Object<string, [fonteId:number, externos:string[]][]>>} por tipo de loja, o que pôr no índice (catalogo.juntar)
   */
  async function perguntarAsLojas(fontes, termos, como, espera = esperaAoVivo) {
    const dia = hojeSP(), achados = Object.fromEntries(TIPOS.map((t) => [t, []]));
    let tarde = false;
    const perguntar = Promise.all(fontes.map(async (f) => {
      for (const termo of termos) {
        try {
          const regs = await MERCADOS[f.mercado].modulo[como]?.(f, termo) ?? [];
          await coleta.coletor.gravarLote(f, regs, dia);
          if (!regs.length) continue;
          const tipo = tipoDe(f.mercado), achado = [f.id, regs.map((r) => String(r.idExterno))];
          if (tarde) await catalogo.juntar(tipo, [achado]); // quem perguntou já respondeu: fica para a próxima
          else achados[tipo].push(achado);
        } catch { /* um site fora do ar não derruba a busca */ }
      }
    }));
    await Promise.race([perguntar, new Promise((ok) => setTimeout(ok, espera))]);
    tarde = true;
    depois(perguntar);
    return achados;
  }

  // ---------- o juiz da IA: o que o nome achou serve mesmo? ----------

  const prefixo = (tipo) => (tipo === 'mercado' ? '' : `${tipo}:`); // a mesma pergunta vale coisas diferentes no mercado e na farmácia
  const marcas = (n) => Array.from({ length: n }, () => '?').join(', ');

  /**
   * Vereditos guardados valem para sempre; o que ainda não foi julgado vai para o Claude se `pode`.
   * @param perguntas [{ chave, quer, substituto?, itens: [id do item] }]
   * @returns {Promise<Map<string, Set<number>>>} por pergunta, os itens que NÃO servem
   */
  async function conferir(perguntas, pode, tipo) {
    // dois itens com o mesmo título ("dipirona 500mg" em duas caixas) são uma pergunta só
    perguntas = [...Map.groupBy(perguntas, (p) => p.chave).values()].map((ps) => ({ ...ps[0], itens: ps.flatMap((p) => p.itens) }));
    const nao = new Map(perguntas.map((p) => [p.chave, new Set()]));
    const chaves = [...nao.keys()];
    if (!chaves.length) return nao;
    const julgados = new Map(chaves.map((k) => [k, new Set()]));
    for (const r of await db.prepare(`SELECT pergunta, item_id, serve FROM vereditos_ia WHERE pergunta IN (${marcas(chaves.length)})`).all(...chaves)) {
      julgados.get(r.pergunta)?.add(Number(r.item_id));
      if (!Number(r.serve)) nao.get(r.pergunta)?.add(Number(r.item_id));
    }
    if (!pode) return nao;
    const falta = perguntas.map((p) => ({ ...p, novos: [...new Set(p.itens)].filter((id) => !julgados.get(p.chave).has(id)).slice(0, 120) }))
      .filter((p) => p.novos.length).slice(0, 12);
    if (!falta.length) return nao;
    const ids = [...new Set(falta.flatMap((p) => p.novos))];
    const nomes = new Map((await db.prepare(`SELECT id, nome FROM itens WHERE id IN (${marcas(ids.length)})`).all(...ids)).map((r) => [Number(r.id), r.nome]));
    for (const p of falta) p.novos = p.novos.filter((id) => nomes.get(id));
    const lote = falta.filter((p) => p.novos.length);
    const r = await ia.julgar(lote.map((p) => ({ quer: p.quer, substituto: p.substituto, nomes: p.novos.map((id) => nomes.get(id)) })), { tipo });
    if (!r) return nao;
    const linhas = [];
    const agora = new Date().toISOString();
    lote.forEach((p, k) => {
      if (!r[k]) return; // a IA pulou essa pergunta: fica para a próxima
      p.novos.forEach((id, i) => {
        const serve = r[k].has(i) ? 1 : 0;
        if (!serve) nao.get(p.chave).add(id);
        linhas.push(p.chave, id, serve, agora);
      });
    });
    for (let i = 0; i < linhas.length; i += 4 * 500) {
      const parte = linhas.slice(i, i + 4 * 500);
      await db.prepare(`INSERT INTO vereditos_ia (pergunta, item_id, serve, criado) VALUES ${Array.from({ length: parte.length / 4 }, () => '(?, ?, ?, ?)').join(', ')}
        ON CONFLICT (pergunta, item_id) DO UPDATE SET serve = excluded.serve, criado = excluded.criado`).run(...parte);
    }
    return nao;
  }

  /**
   * "Proteína por kg mais barata": só os itens, cada um com o preço do quilo do NUTRIENTE (src/ranking.js).
   * Não gasta IA e não precisa de juiz: quem diz o que é comida é a tabela.
   * @returns {Promise<{ lista: object, sobra: string[] } | null>} `sobra` = palavras do pedido que ficaram de fora
   */
  async function porNutriente(ind, { nutriente, comidas, mercado, ate = null, promocao = false }, explica = null) {
    const { grupos: achados, sobra, semTeto, semOferta } = pesquisar(ind, { nutriente, comidas, mercado, ate, promocao });
    const grupos = await Promise.all(achados.map(async (g) => {
      const conta = new Map(g.itens.map(({ l, v }) => [`${l.fonte}-${l.item}`, v]));
      const cartoes = (await consultas.cartoes(g.itens.map(({ l }) => [l.fonte, l.item]))).filter((c) => c.disponivel && c.preco > 0);
      const itens = cartoes.map((c) => ({ ...c, nutri: nutriDoCartao(c.preco, nutriente, conta.get(c.id)) })).sort((a, b) => a.nutri.valor - b.nutri.valor);
      return { titulo: g.titulo, marca: null, total: g.total, daMarca: 0, itens };
    }));
    if (!grupos.some((g) => g.itens.length)) return null;
    const { nome, artigo, comparar, nota } = NUTRIENTES[nutriente];
    const lista = {
      modo: 'criterio', nota, grupos: grupos.filter((g) => g.itens.length),
      entendi: [
        sobra.length ? `Não achei “${sobra.join(' ')}”.` : '', semOferta ? nadaEmOferta(semTeto ? null : ate) : '', semTeto ? nadaAte(ate) : '', explica || comparar,
      ].filter(Boolean).join(' '),
      criterio: { ordenar: 'nutriente', nutriente, mercado, rotulo: `${nome.replace(/^./, (c) => c.toUpperCase())} mais barat${artigo}` },
    };
    return { lista, sobra };
  }

  const nadaAte = (ate) => `Nada até ${redondo(ate)} hoje: a lista é sem o limite.`;
  const nadaEmOferta = (ate = null) => `Nada disso em oferta${ate ? ` até ${redondo(ate)}` : ''} hoje.`;
  /** "no Tenda", "na Nissei e na Rosário". */
  const nasLojas = (mercado) => emLista([mercado].flat().map((m) => `${tipoDe(m) === 'farmacia' || m === 'americanas' ? 'na' : 'no'} ${MERCADOS[m].nome}`));

  /** O que a tela diz quando a pessoa pediu uma ordem ("arroz mais barato", "café em promoção"). */
  const ORDENADA = {
    preco: () => ({ rotulo: 'Menor preço', frase: 'Do menor para o maior preço.' }),
    unidade: (tipo) => (tipo === 'farmacia'
      ? { rotulo: 'Menor preço por unidade', frase: 'Do menor para o maior preço por unidade.' }
      : { rotulo: 'Menor preço por kg/L', frase: 'Do menor para o maior preço por quilo, litro ou unidade.' }),
    desconto: (tipo) => ({ rotulo: 'Em oferta', frase: tipo === 'farmacia' ? 'Só o que a farmácia anuncia com desconto hoje.' : 'Só o que está em oferta hoje.' }),
  };

  /**
   * `daFrase`: a loja escrita na busca ("arroz no Tenda") vale mais que a do filtro. `ordem`: a escolhida na tela; numa
   * busca `nova`, a que a frase diz ("arroz mais barato") vem antes dela.
   */
  async function buscar(q, { tipo, mercado, daFrase = !mercado, ordem = null, nova = false }, usuario) {
    const praca = await pracaAtual(db);
    const consulta = String(q || '').trim().slice(0, 120);
    if (normalizar(consulta).length < 2) return { consulta, modo: 'simples', entendi: '', grupos: [], total: 0 };
    let ind = await catalogo.indice(tipo);
    const responder = async (r) => {
      const [estadoIA, usados] = await Promise.all([ia.estado(), usoIA(usuario)]);
      return {
        consulta, aoVivo: false, recusada: null, criterio: null, ordem: null, nota: null, ...r,
        total: r.grupos.reduce((s, g) => s + g.total, 0), ia: estadoIA,
        usoIA: publico ? { limite: config.iaLimiteDia, usados, ilimitada: Boolean(usuario?.admin) } : null,
      };
    };

    // o critério dito na busca ("proteína mais barata", "arroz mais barato no Tenda") é lido sem IA
    const crit = lerCriterio(consulta, tipo);
    const dita = daFrase && crit?.mercado;
    if (dita) mercado = dita;
    const ate = crit?.ate ?? null;
    let reserva = null; // a lista da regra, para quando a IA não puder ajudar
    if (crit?.nutriente) {
      const r = await porNutriente(ind, { ...crit, mercado });
      // sobrou palavra que a regra não conhece, ou é para uma refeição: a IA pode saber o que combina
      if (r && !r.sobra.length && !crit.ocasiao) return responder(r.lista);
      reserva = r?.lista;
    }
    // sem as palavras do critério, a busca é a de sempre: "arroz mais barato" aproveita o que a IA já disse de "arroz"
    const texto = crit && !crit.nutriente ? crit.texto : consulta;
    const resp = await ia.interpretar(texto, { tipo, autorizar: autorizador(usuario) });
    const recusada = resp?.recusada || null;
    if (reserva && resp?.modo !== 'ia') return responder({ ...reserva, recusada });
    const simples = () => interpretarSimples(ind, crit?.texto || texto);
    let interp = resp?.modo === 'ia' ? resp : simples();
    if (interp.ordenar === 'nutriente') {
      const r = await porNutriente(ind, { nutriente: interp.nutriente, comidas: comidasDaIA(interp.grupos), mercado, ate, promocao: crit?.promocao }, interp.entendi);
      if (r) return responder(r.lista);
      if (!interp.grupos.length) interp = { ...simples(), modo: 'ia', entendi: interp.entendi };
    }
    let ordenar = crit?.nutriente ? 'unidade' : [crit?.ordenar, interp.ordenar].find((o) => ORDENADA[o]) ?? 'relevancia';
    let teto = ate ?? Infinity;
    // quem ordena é o servidor: a tela só tem os primeiros, e o mais barato pode ter ficado de fora
    const daTela = Object.hasOwn(ORDENADA, ordem) && !(nova && ordenar !== 'relevancia') ? ordem : null;
    const resolverEm = (i) => resolver(ind, i, { mercado, ordenar: daTela ?? ordenar, serve: ordenar === 'desconto' || ate ? (l) => l.preco <= teto && (ordenar !== 'desconto' || l.anuncia) : null });
    let grupos = resolverEm(interp);
    const vazio = (gs) => gs.every((g) => !g.itens.length);
    const semOferta = ordenar === 'desconto' && vazio(grupos);
    if (semOferta) { // nada em oferta: mostra o mais barato, e diz isso
      ordenar = 'unidade';
      grupos = resolverEm(interp);
    }
    if (ate && vazio(grupos)) { // nada até esse preço: mostra os outros, e diz isso
      teto = Infinity;
      grupos = resolverEm(interp);
      if (vazio(grupos)) teto = ate; // nem sem o limite: o produto é que não há
    }

    if (interp.modo === 'ia' && vazio(grupos)) {
      const outra = simples();
      const gs = resolverEm(outra);
      if (!vazio(gs)) { grupos = gs; interp = { ...outra, modo: 'ia', entendi: interp.entendi }; }
    }

    // o Claude confere o que o nome achou: miojo sabor picanha não é picanha
    const pode = interp.modo === 'ia' && (!publico || Boolean(usuario?.sub));
    const chaveDe = (g) => `${prefixo(tipo)}busca:${normalizar(texto)}|${normalizar(g.titulo)}`;
    const peneirar = async (gs) => {
      const nao = await conferir(gs.map((g) => ({
        chave: chaveDe(g), itens: g.itens.map((x) => x.item),
        quer: `a pessoa buscou «${texto}». ${interp.entendi || ''} Grupo: ${g.titulo}${g.marca ? ` (marca ${g.marca})` : ''}.`,
      })), pode, tipo);
      return gs.map((g) => {
        const fora = nao.get(chaveDe(g));
        if (!fora?.size) return g;
        const itens = g.itens.filter((x) => !fora.has(x.item));
        return { ...g, itens, total: Math.max(itens.length, g.total - (g.itens.length - itens.length)) };
      });
    };
    grupos = await peneirar(grupos);
    if (reserva && vazio(grupos)) return responder({ ...reserva, recusada });

    // grupo vazio depois do juiz: pergunta direto aos sites, com a grafia que a IA corrigiu, e guarda o que
    // voltar (uma vez por dia para cada busca; no máximo 15 s de espera)
    let aoVivo = false; // trouxe o que a busca ainda não conhecia
    const vazios = grupos.filter((g) => !g.itens.length);
    const chaveVivo = `${hojeSP()}|${tipo}|${normalizar(consulta)}|${mercado || ''}`;
    if (vazios.length && ordenar !== 'desconto' && !config.demo && !jaTentou(chaveVivo)) {
      const daIA = (interp.grupos || []).filter((g) => vazios.some((v) => v.titulo === g.titulo)).map((g) => g.termos?.[0] || g.marca);
      const termos = [...new Set([...daIA, crit?.texto || texto].filter(Boolean).map((t) => normalizar(t)))].slice(0, 2);
      const fontes = (await fontesAtivas(db, praca.slug)).filter((f) => (mercado ? daLoja(mercado)(f) : tipoDe(f.mercado) === tipo));
      const novo = await catalogo.juntar(tipo, (await perguntarAsLojas(fontes, termos, 'buscarAoVivo'))[tipo]);
      if (novo !== ind) {
        aoVivo = true;
        ind = novo;
        grupos = await peneirar(resolverEm(interp));
        if (vazio(grupos)) grupos = resolverEm(simples());
      }
    }

    // "nescau 400g", que ninguém vende: mostra os outros tamanhos, e diz isso. Na farmácia não: a dose é outro remédio
    const dito = tipo === 'mercado' && vazio(grupos) ? separarTamanhoDito(texto) : null;
    if (dito) {
      const outra = interpretarSimples(ind, dito.resto);
      const gs = resolverEm(outra);
      if (!vazio(gs)) { grupos = gs; interp = { ...outra, generica: false, entendi: `Não achei “${dito.tamanho}”: estes são os outros tamanhos.` }; }
    }

    const saida = await Promise.all(grupos.filter((g) => g.itens.length).map(async (g) => {
      const faixas = new Map(g.itens.map((x) => [`${x.fonte}-${x.item}`, x.faixa]));
      const cartoes = await consultas.cartoes(g.itens.map((x) => [x.fonte, x.item]));
      return { titulo: g.titulo, marca: g.marca, total: g.total, daMarca: g.daMarca, itens: cartoes.map((c) => ({ ...c, faixa: faixas.get(c.id) })) };
    }));
    const dela = ORDENADA[ordenar]?.(tipo);
    const jaDisse = interp.modo === 'ia' && interp.ordenar === ordenar; // foi a IA que leu o critério, e ela o explica
    const entendi = [
      semOferta ? nadaEmOferta() : '',
      dela && interp.generica ? '' : interp.entendi,
      jaDisse ? '' : dela?.frase, dita ? `Só ${nasLojas(dita)}.` : '',
      ate ? (teto === ate ? `Só até ${redondo(ate)}.` : nadaAte(ate)) : '',
    ].filter(Boolean).join(' ');
    return responder({
      modo: interp.modo, entendi, aoVivo, recusada, grupos: saida, ordem: daTela,
      criterio: dela || dita ? { ordenar, nutriente: null, mercado, rotulo: dela?.rotulo ?? null } : null,
    });
  }

  const naLoja = criarNaLoja({ db, consultas, coletor: coleta.coletor, catalogo, perguntarAsLojas, jaTentou, depois });

  // ---------- o agente do carrinho ----------

  /** Cartão enxuto para o carrinho (sem a série do gráfico). */
  const enxuto = (c) => ({
    id: c.id, fonte: c.fonte, item: c.item, mercado: c.mercado, nome: c.nome, marca: c.marca, img: c.img, link: c.link,
    preco: c.preco, precoDe: c.precoDe, unit: c.unit, grupo: c.grupo, rotulo: c.rotulo, emOferta: c.emOferta, descReal: c.descReal, absurdez: c.absurdez,
  });

  async function entenderPedido(texto, tipo, usuario) {
    const inteiro = String(texto || '').trim(), limpo = inteiro.slice(0, MAX_PEDIDO);
    if (normalizar(limpo).length < 2) throw erro(400, 'Diga o que você quer comprar.');
    // "proteína por kg mais barata" não é uma lista de compras: a tela mostra os itens, para a pessoa escolher
    const crit = limpo.length <= 120 && umaPergunta(limpo, tipo) ? lerCriterio(limpo, tipo) : null;
    const pesquisa = crit?.nutriente && pesquisar(await catalogo.indice(tipo), crit).grupos.length
      ? { pesquisa: true, consulta: limpo, resumo: '', itens: [], perguntas: [], modo: 'criterio' } : null;
    // já "café da manhã com muita proteína" é carrinho; sem a IA para montar, a lista ajuda mais que nada
    if (pesquisa && !pedeCarrinho(limpo)) return pesquisa;
    const itemPorItem = async (t) => {
      const r = pedidoSimples(t, tipo);
      if (tipo === 'mercado') r.itens = emPartes(await catalogo.indice(tipo), r.itens);
      return { ...r, cortado: r.cortado || inteiro.length > MAX_PEDIDO }; // a tela avisa que não leu a lista toda
    };
    // a IA para no 25º item: da compra do mês, o resto é lido item por item
    const [paraIA, resto] = repartir(limpo);
    const r = await ia.entenderPedido(paraIA, { tipo, autorizar: autorizador(usuario) });
    if (r && !r.recusada) {
      if (!resto) return { ...r, modo: 'ia' };
      const mais = await itemPorItem(resto);
      return { ...r, modo: 'simples', resumo: '', cortado: mais.cortado, itens: [...r.itens, ...mais.itens.map((i, k) => ({ ...i, id: `mais-${k}` }))] };
    }
    if (pesquisa) return pesquisa;
    return { ...await itemPorItem(limpo), recusada: r?.recusada || null };
  }

  async function montar(corpo, usuario) {
    const limpos = limparItens(corpo.itens);
    if (!limpos.length) throw erro(400, 'O carrinho está vazio.');
    const tipo = lerTipo(corpo.tipo);
    const ind = await catalogo.indice(tipo);
    const anteriores = limparAnteriores(corpo.anteriores);
    let itens = preparar(ind, limpos, anteriores); // na farmácia: a dose, a forma e a caixa de que nada pode sair
    const mercados = [...new Set(ind.linhas.map((l) => l.mercado))].sort((a, b) => ORDEM.indexOf(a) - ORDEM.indexOf(b));
    // o Claude confere os candidatos de cada item (e dos parecidos): o Mr. Músculo não entra no lugar da carne
    // o item em si é julgado à risca; os parecidos (para a troca) aceitam substituto
    const ids = (m) => [...m.values()].flat().map((l) => l.item);
    const perguntar = (lista) => lista.flatMap((it) => {
      const outro = substituto(it);
      const chave = `${normalizar(it.titulo)}|${normalizar(it.marca || '')}`;
      const quer = `item da lista de compras: ${it.titulo}${it.marca ? ` (a pessoa pediu a marca ${it.marca})` : ''}${it.tamanho ? `, ${it.tamanho}` : ''}.`;
      return [
        { id: it.id, papel: 'item', chave: `${prefixo(tipo)}item:${chave}`, quer, itens: ids(candidatos(ind, it)) },
        ...(outro ? [{ id: it.id, papel: 'parecido', chave: `${prefixo(tipo)}parecido:${chave}`, quer, substituto: true, itens: ids(candidatos(ind, outro)) }] : []),
      ];
    });
    const veto = new Map(), vetoParecidos = new Map();
    const julgar = async (lista) => {
      const perguntas = perguntar(lista);
      const nao = await conferir(perguntas, !publico || Boolean(usuario?.sub), tipo);
      for (const p of perguntas) (p.papel === 'item' ? veto : vetoParecidos).set(p.id, nao.get(p.chave));
    };
    await julgar(itens);
    // o Claude recusou tudo que se supôs de um item (era outra apresentação): supõe de novo sem os recusados, uma vez
    const vazios = tipo !== 'farmacia' ? [] : itens.filter((it) => it.ref.produto == null && veto.get(it.id)?.size && !candidatos(ind, it, veto.get(it.id)).size);
    if (vazios.length) {
      const refeitos = new Map(preparar(ind, vazios.map(({ ref, ...it }) => it), anteriores, veto).map((it) => [it.id, it]));
      itens = itens.map((it) => refeitos.get(it.id) || it);
      await julgar([...refeitos.values()]);
    }
    const opcoes = { modo: corpo.modo, mercado: mercados.includes(corpo.mercado) ? corpo.mercado : null, mercados, veto, vetoParecidos };
    const r = anteriores.length ? repetirCarrinho(ind, itens, anteriores, opcoes) : montarCarrinho(ind, itens, opcoes);
    // um pedido só ao banco para todos os cartões (escolhas e similares)
    const pares = new Map();
    for (const l of r.linhas) for (const x of [l.escolha, ...l.alternativas]) if (x) pares.set(`${x.fonte}-${x.item}`, [x.fonte, x.item]);
    for (const m of r.mudancas || []) if (m.sugestao) pares.set(`${m.sugestao.fonte}-${m.sugestao.item}`, [m.sugestao.fonte, m.sugestao.item]);
    const produtos = Object.fromEntries((await consultas.cartoes([...pares.values()])).map((c) => [c.id, enxuto(c)]));
    return { ...r, mercados, produtos };
  }

  /** Token de uso único para o navegador falar direto com a transcrição da ElevenLabs (a chave fica aqui). */
  async function tokenDeVoz(usuario) {
    const chave = process.env.ELEVENLABS_API_KEY;
    if (!chave) return { disponivel: false };
    if (publico && !usuario?.sub) return { disponivel: false, motivo: 'login' };
    const r = await fetch('https://api.elevenlabs.io/v1/single-use-token/realtime_scribe', {
      method: 'POST', headers: { 'xi-api-key': chave }, body: '', signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!r?.ok) return { disponivel: false, motivo: 'servico' };
    const { token } = await r.json();
    return { disponivel: Boolean(token), token };
  }

  const soDono = (u) => {
    if (config.demo) throw erro(400, 'Na demonstração a loja é fixa.');
    if (!u?.admin) throw erro(403, 'Só o dono da Lupa pode mudar isso.');
  };

  /** A loja em que a pessoa diz estar, se é uma das acompanhadas. */
  const lojaDe = (p) => (ORDEM.includes(p.get('em')) ? p.get('em') : null);

  const rotas = {
    // para o monitor da vitrine: o banco responde, diz quando foi a última coleta de cada mercado e quanto já ocupa (em bytes)
    'GET /api/saude': async () => {
      const [fontes, banco] = await Promise.all([fontesAtivas(db, (await pracaAtual(db)).slug), espaco(db)]);
      return { ok: true, hoje: hojeSP(), coletas: Object.fromEntries(fontes.map((f) => [f.mercado, f.ultima_coleta ?? null])), banco };
    },
    'GET /api/estado': (p, c, u) => estado(u),
    'GET /api/ofertas': async (p) => consultas.ofertas({
      praca: (await pracaAtual(db)).slug, tipo: p.get('tipo'), mercado: p.get('mercado'), grupo: p.get('grupo'), setor: p.get('setor'),
      cidade: p.get('cidade'), ordem: p.get('ordem'), pagina: p.get('pagina'), tamanho: p.get('tamanho'),
    }),
    'GET /api/busca': (p, c, u) => {
      const mercado = MERCADOS[p.get('mercado')] ? p.get('mercado') : null;
      const tipo = lerTipo(p.get('tipo') ?? tipoDe(mercado));
      // a loja da frase vale se a frase é nova ou se ninguém mexeu no filtro ("todos" = clicou em "Toda a cidade")
      const daFrase = p.has('nova') || !p.get('mercado');
      return buscar(p.get('q'), { tipo, mercado: mercado && tipoDe(mercado) === tipo ? mercado : null, daFrase, ordem: p.get('ordem'), nova: p.has('nova') }, u);
    },
    'GET /api/codigo': (p) => naLoja.peloCodigo(p.get('ean'), { em: lojaDe(p), todas: p.has('todas') }),
    'GET /api/similares': async (p) => {
      const r = await naLoja.parecidos(Number(p.get('fonte')), Number(p.get('item')), lojaDe(p));
      if (!r) throw erro(404, 'Produto não encontrado.');
      return r;
    },
    'GET /api/produto': async (p) => {
      const r = await consultas.produto(Number(p.get('fonte')), Number(p.get('item')), (await pracaAtual(db)).slug, { todas: p.has('todas') });
      if (!r) throw erro(404, 'Produto não encontrado.');
      return r;
    },
    'GET /api/cidades': async () => {
      await atualizarLojas(db).catch(() => {});
      return { atual: (await pracaAtual(db)).slug, cidades: await cidades(db) };
    },
    'GET /api/lojas': async (p) => {
      const praca = await pracaAtual(db);
      const ativas = await fontesAtivas(db, praca.slug);
      const lista = (await lojasDaCidade(db, p.get('cidade') || praca.nome)).map((l) => ({
        mercado: l.mercado, ref: l.ref, nome: l.nome, endereco: l.endereco, cidade: l.cidade,
        escolhida: ativas.some((f) => f.mercado === l.mercado && f.ref === l.ref),
      }));
      return { praca: praca.slug, lojas: lista, fontes: ativas.map(descreverFonte) };
    },
    'POST /api/carrinho/entender': (p, corpo, u) => entenderPedido(corpo.texto, lerTipo(corpo.tipo), u),
    'POST /api/carrinho/montar': (p, corpo, u) => montar(corpo, u),
    'POST /api/voz/token': (p, c, u) => tokenDeVoz(u),
    'POST /api/praca': async (p, corpo, u) => {
      soDono(u);
      if (corpo.cidade) await escolherCidade(db, corpo.cidade);
      else if (corpo.mercado && corpo.ref) await trocarLoja(db, (await pracaAtual(db)).slug, corpo.mercado, String(corpo.ref));
      else throw erro(400, 'Informe a cidade ou a loja.');
      await cruzarMercados(db, (await pracaAtual(db)).slug); // outra loja na praça: a comparação entre mercados muda
      disparar({}); // a loja nova começa a ser acompanhada já
      return estado(u);
    },
    'POST /api/coletar': async (p, corpo, u) => {
      if (config.demo) throw erro(400, 'A demonstração não coleta.');
      soDono(u);
      // o botão da tela coleta as lojas do modo em que a pessoa está; sem tipo, todas
      disparar({ forcar: Boolean(corpo.forcar), so: TIPOS.includes(corpo.tipo) ? doTipo(corpo.tipo) : null });
      return estado(u);
    },
  };

  /** Atende um pedido da API. Devolve [status, objeto]. */
  async function api(req, url, corpo) {
    const rota = rotas[`${req.method} ${url.pathname}`];
    if (!rota) return [404, { erro: 'Rota desconhecida.' }];
    try {
      const u = await quem(req);
      return [200, await rota(url.searchParams, corpo, u)];
    } catch (e) {
      if (!e.status) console.error(e);
      // no site público o detalhe do erro interno fica só no log
      return [e.status || 500, { erro: e.status ? e.message : 'Erro interno.', detalhe: e.status || publico ? undefined : String(e.message || e) }];
    }
  }

  return { db, api, coleta, miniaturas, catalogo };
}

/** Lê o corpo JSON de um POST (com limite de tamanho). */
export function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (c) => { dados += c; if (dados.length > 80_000) { reject(erro(413, 'Corpo grande demais.')); req.destroy(); } });
    req.on('end', () => { try { resolve(dados ? JSON.parse(dados) : {}); } catch { reject(erro(400, 'JSON inválido.')); } });
    req.on('error', reject);
  });
}

export function responderJson(res, status, obj) {
  const corpo = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(corpo), 'Cache-Control': 'no-store' });
  res.end(corpo);
}
