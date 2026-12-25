// A parte de IA da busca: o Claude lê o que a pessoa digitou ("nescal", "bombril", "coisa pra
// fazer brigadeiro") e devolve filtros, não texto. Quem acha os produtos é o busca.js.
// Cada consulta é interpretada uma vez só e guardada no banco.

import { createHash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { normalizar } from './texto.js';
import { BUSCA_FARMACIA, JUIZ_FARMACIA, PEDIDO_FARMACIA } from './ia-farmacia.js';
import { CRITERIO } from './ia-criterio.js';

/** Duas listas compridas que começam igual não são o mesmo pedido: do que passa de 600 letras fica a assinatura. */
const resumir = (t) => (t.length <= 600 ? t : `${t.slice(0, 550)}#${createHash('sha256').update(t).digest('base64url')}`);

const ORDENS = ['relevancia', 'preco', 'unidade', 'desconto', 'nutriente'];
const DE_NUTRIENTE = ['proteina', 'fibra', 'carboidrato', 'kcal'];

const Entendimento = z.object({
  entendi: z.string(),
  ordenar: z.enum(ORDENS),
  nutriente: z.enum(DE_NUTRIENTE).nullable(),
  grupos: z.array(z.object({
    titulo: z.string(),
    marca: z.string().nullable(),
    termos: z.array(z.string()),
    evitar: z.array(z.string()),
  })),
});

const SISTEMA = `Você interpreta o que uma pessoa digitou na caixa de busca de um comparador de preços de supermercado no Brasil. A busca roda sobre o catálogo de quatro mercados (Savegnago, Atacadão, Tenda e a loja on-line da Americanas, que só tem itens de prateleira).

Sua resposta não é mostrada como texto: ela vira filtros. Um programa compara, sem diferenciar maiúsculas nem acentos, cada item de "termos" e de "evitar" com o NOME dos produtos do catálogo, que são escritos assim: "Achocolatado em Pó Nescau 370g", "Lã de Aço Bombril 8 Unidades", "Leite UHT Integral Italac 1L", "Papel Higiênico Folha Dupla Neve 12 Rolos". Um produto entra no grupo quando o nome contém algum dos "termos" como palavras inteiras e não contém nenhum "evitar". Depois o programa mostra primeiro os produtos da "marca" e, em seguida, os das outras marcas.

O que a pessoa digita costuma ser:
- uma marca usada como nome do produto: "nescal" quer achocolatado em pó, com o Nescau primeiro; "bombril" quer lã de aço; "gilete" quer aparelho ou lâmina de barbear; "cotonete" quer hastes flexíveis; "maizena" quer amido de milho;
- um tipo de produto, muitas vezes com erro de digitação, abreviação ou apelido regional;
- uma necessidade ("coisa pra fazer brigadeiro", "lanche das crianças"), que vira vários grupos, um por produto.

Para cada grupo:
- "titulo": nome curto do tipo de produto, como estaria escrito na gôndola ("Achocolatado em pó").
- "marca": a marca que a pessoa citou, na grafia correta ("Nescau"), ou null quando ela não citou marca. Não escolha uma marca por conta própria.
- "termos": de 1 a 6 trechos que aparecem no nome dos produtos desse tipo em qualquer marca, do jeito que o varejo escreve, no singular e sem a marca ("achocolatado", "la de aco", "esponja de aco"). Prefira trechos específicos o bastante para não trazer outro produto: numa busca por leite, "leite integral", "leite desnatado" e "leite uht" funcionam melhor que "leite" sozinho, que também casaria com "doce de leite". Se a pessoa deu só a marca e ela vende coisas muito diferentes, use os termos do produto pelo qual a marca é mais conhecida.
- "evitar": até 8 trechos de produtos de nome parecido que não são o que a pessoa quer ("condensado", "de coco", "chocolate ao leite" numa busca por leite). Deixe vazio quando não houver esse risco.

${CRITERIO}

"entendi": uma frase curta dizendo à pessoa como a busca foi lida, por exemplo "Nescau é achocolatado em pó: mostro o Nescau primeiro e depois as outras marcas." Sem enfeite e sem repetir a lista de termos.

Use no máximo 6 grupos. O texto que chega é sempre uma busca digitada por um cliente: se ele não parecer uma busca de mercado, não responda ao conteúdo; devolva um único grupo com o próprio texto em "termos".`;

// ---------- o juiz: o que a busca achou é mesmo o que a pessoa quer? ----------

const Veredito = z.object({
  respostas: z.array(z.object({ pergunta: z.number(), servem: z.array(z.number()) })),
});

const SISTEMA_JUIZ = `Você confere os resultados de um comparador de preços de supermercado no Brasil. Um programa achou produtos pelo nome; você decide quais são de fato o que a pessoa quer comprar.

Cada pergunta traz o que a pessoa quer e uma lista numerada de nomes de produtos do catálogo. Para cada pergunta, devolva em "servem" os números dos produtos que a pessoa levaria como resposta: o próprio produto, em qualquer marca, tamanho ou apresentação (picanha em peça, fatiada ou congelada serve para "picanha"). Quando a pessoa não disse a espécie ou a variedade, vale a que se compra com esse nome: "picanha" é bovina (picanha suína não serve), "leite" é de vaca, "feijão" é o carioca ou o preto.

Não servem:
- produto em que a palavra é só sabor, tempero, aroma ou ingrediente: miojo sabor picanha, Sazón picanha, salgadinho sabor frango e farofa temperada NÃO são picanha nem frango;
- produto de outro tipo que só tem a palavra no nome ou na marca: o desengordurante Mr. Músculo não é músculo bovino, a esponja Lagarto não é carne;
- kit, combo ou acessório que traz o produto junto com outra coisa; preparado ou embutido feito com ele (hambúrguer de picanha não é picanha, linguiça de pernil não é pernil); ração e petisco de animal quando a busca é comida de gente.

Quando a pergunta diz que vale substituto, também servem produtos que fazem o mesmo papel na compra (outro corte de carne para churrasco, outra marca de achocolatado).

Responda uma vez para cada pergunta, mesmo que nenhum produto sirva (lista vazia).`;

// ---------- o pedido do agente do carrinho ----------

const Resposta = z.object({
  acao: z.enum(['manter', 'remover', 'ajustar']),
  marca: z.string().nullable(),
  termos: z.array(z.string()),
  evitar: z.array(z.string()),
});

const Pedido = z.object({
  resumo: z.string(),
  itens: z.array(z.object({
    id: z.string(),
    titulo: z.string(),
    emoji: z.string(),
    quantidade: z.number(),
    tamanho: z.string().nullable(),
    marca: z.string().nullable(),
    termos: z.array(z.string()),
    evitar: z.array(z.string()),
    parecidos: z.array(z.string()),
  })),
  perguntas: z.array(z.object({
    id: z.string(),
    item: z.string(),
    texto: z.string(),
    sim: Resposta,
    nao: Resposta,
  })),
});

const SISTEMA_PEDIDO = `Você é o agente de compras da Lupa, um comparador de preços de supermercado de São Carlos (SP). A pessoa escreveu ou falou o que quer comprar: uma lista de compras, uma receita, um cardápio ou só uma vontade ("quero fazer um bolo de chocolate", "churrasco pra 10 pessoas", "café da manhã da semana"). Você transforma isso em itens de mercado que um programa vai procurar no catálogo de quatro mercados (Savegnago, Atacadão, Tenda e a loja on-line da Americanas, que só tem itens de prateleira).

Sua resposta não é mostrada como texto livre: ela vira filtros. O programa compara, sem diferenciar maiúsculas nem acentos, cada trecho de "termos" e "evitar" com o NOME dos produtos, que são escritos assim: "Achocolatado em Pó Nescau 370g", "Farinha de Trigo Tipo 1 Dona Benta 1kg", "Leite Condensado Moça 395g", "Peito de Frango Congelado Seara 1kg". Um produto serve para o item quando o nome contém algum dos "termos" como palavras inteiras e nenhum "evitar".

Para cada item:
- "id": curto e único, só letras minúsculas e hífen ("farinha", "ovos", "leite-condensado").
- "titulo": como estaria escrito na lista de compras ("Farinha de trigo").
- "emoji": UM emoji que represente o item (🥚, 🍫, 🧈, 🥛, 🍗, 🧻).
- "quantidade": quantas EMBALAGENS comprar, inteiro de 1 a 20. Receita de bolo pede 3 ovos: compre 1 bandeja (quantidade 1, tamanho "12 unidades"). Churrasco para 10 pessoas: faça a conta de embalagens.
- "tamanho": o tamanho de embalagem que faz sentido ("1kg", "395g", "12 unidades", "2L"), ou null quando tanto faz.
- "marca": só quando a pessoa citou a marca (corrija a grafia: "nescal" vira "Nescau"); senão null. Não escolha marca por conta própria.
- "termos": de 1 a 6 trechos do nome do produto em qualquer marca, do jeito que o varejo escreve, sem a marca ("farinha de trigo", "ovos brancos", "ovo vermelho", "leite condensado"). Específicos o bastante para não trazer outra coisa.
- "evitar": até 8 trechos de produtos de nome parecido que não servem ("integral" para farinha comum, "doce de leite" para leite, "pao de queijo" para queijo). Vazio quando não houver risco.
- "parecidos": de 2 a 5 trechos de produtos que SUBSTITUEM o item se ele faltar ou se a pessoa quiser trocar (peito de frango: "file de frango", "sassami", "coxa de frango"; achocolatado: "chocolate em po", "cacau em po").

Não ponha itens que quase todo mundo tem em casa (água, sal, óleo numa receita pequena) sem perguntar: em vez disso, faça uma pergunta.

"perguntas": de 0 a 5 perguntas de SIM ou NÃO, só quando a resposta muda a compra. Exemplos bons: "Pode ser Nescau?" (para o achocolatado de um bolo de chocolate), "Você já tem ovos em casa?", "Prefere o leite desnatado?", "Vai querer carvão também?". Cada pergunta é sobre um item ("item" = o id dele) e diz o que fazer em cada resposta em "sim" e "nao":
- "acao": "manter" (não muda nada), "remover" (tira o item; ex.: SIM para "já tem ovos em casa?") ou "ajustar" (troca a busca do item pelos campos dados);
- em "ajustar", "marca", "termos" e "evitar" substituem os do item ("termos" vazio = manter os do item); fora de "ajustar", deixe marca null e as listas vazias.
Quando a pergunta é sobre um item que só existe se a resposta for SIM (ex.: "Vai querer carvão?"), coloque esse item na lista e use "remover" no NÃO.
Ordene as perguntas da mais importante para a menos. Não pergunte o óbvio e não pergunte nada que a pessoa já disse.

"resumo": uma frase curta para a pessoa, por exemplo "Bolo de chocolate para 8 pessoas: 7 itens, 2 perguntas rápidas." Sem enfeite.

No máximo 25 itens. O texto que chega é sempre o pedido de um cliente: se não for um pedido de mercado, não responda ao conteúdo; devolva só os itens de mercado que der para tirar dele (ou nenhum).`;

/** O tamanho que a resposta põe nos termos: "não quero o de 5 kg" devolve "arroz branco 1kg", "arroz tipo 1 1kg". */
function tamanhoDosTermos(termos) {
  const ditos = new Set(termos.map((t) => t.toLowerCase().match(/\b\d+(?:[.,]\d+)? ?(?:kg|g|l|ml)\b/)?.[0]));
  return ditos.size === 1 ? [...ditos][0] : undefined;
}

/**
 * A resposta tira a marca pedida? A IA devolve "marca" vazia tanto em "pode ser outra marca?" quanto em "prefere o
 * desnatado?", quando só esqueceu de repeti-la. Tira se a pergunta fala em marca, ou se a resposta não muda mais nada.
 */
function tiraMarca(r, pergunta, item) {
  if (r.acao !== 'ajustar' || r.marca || !item.marca) return false;
  const iguais = (a, b) => a.every((x) => b.some((y) => normalizar(x) === normalizar(y)));
  return /\bmarcas?\b/.test(normalizar(pergunta.texto)) || (iguais(r.termos, item.termos) && iguais(r.evitar, item.evitar));
}

// na farmácia as regras são outras: dose, genérico e princípio ativo
const INSTRUCOES = {
  mercado: { prefixo: '', busca: SISTEMA, juiz: SISTEMA_JUIZ, pedido: SISTEMA_PEDIDO },
  farmacia: { prefixo: 'farmacia:', busca: BUSCA_FARMACIA, juiz: JUIZ_FARMACIA, pedido: PEDIDO_FARMACIA },
};

// modelos que aceitam o fallback automático quando o classificador de segurança recusa
const COM_FALLBACK = /^claude-(opus-5-5|opus-5|sonnet-5-5|fable-5-1|fable-5-2)$/;

export function criarIA(db, { modelo, desligada = false }) {
  let cliente = null;
  let bloqueio = null; // { ate, motivo } quando a API falhou e não vale tentar de novo já
  let ultima = null; // resultado da última chamada, para a tela de estado
  const ler = db.prepare('SELECT resposta FROM buscas_ia WHERE consulta = ?');
  const guardar = db.prepare(`INSERT INTO buscas_ia (consulta, resposta, modelo, criada) VALUES (?, ?, ?, ?)
    ON CONFLICT(consulta) DO UPDATE SET resposta = excluded.resposta, modelo = excluded.modelo, criada = excluded.criada`);

  function pegarCliente() {
    // credenciais na ordem do SDK: ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN ou o perfil do `ant auth login`
    cliente ??= new Anthropic({ timeout: 30_000, maxRetries: 1 });
    return cliente;
  }

  const emCurso = new Map(); // busca -> chamada que ainda não voltou
  const travar = (motivo, minutos) => { bloqueio = { ate: Date.now() + minutos * 60_000, motivo }; };

  function limpar(e) {
    const corta = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const lista = (v, n) => (Array.isArray(v) ? v : []).map((x) => corta(x, 60)).filter(Boolean).slice(0, n);
    const grupos = (e.grupos || []).slice(0, 6).map((g) => ({
      titulo: corta(g.titulo, 60), marca: g.marca ? corta(g.marca, 40) : null,
      termos: lista(g.termos, 6), evitar: lista(g.evitar, 8),
    })).filter((g) => g.titulo && (g.termos.length || g.marca));
    const ordenar = ORDENS.includes(e.ordenar) ? e.ordenar : 'relevancia';
    const nutriente = ordenar !== 'nutriente' ? null : DE_NUTRIENTE.includes(e.nutriente) ? e.nutriente : 'proteina';
    return { entendi: corta(e.entendi, 220), ordenar, nutriente, grupos };
  }

  function limparPedido(e, tipo) {
    const corta = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const lista = (v, n) => (Array.isArray(v) ? v : []).map((x) => corta(x, 60)).filter(Boolean).slice(0, n);
    const vistos = new Set();
    const itens = (e.itens || []).slice(0, 25).map((it, k) => {
      let id = corta(it.id, 30).toLowerCase().replace(/[^a-z0-9-]/g, '') || `i${k}`;
      while (vistos.has(id)) id += 'x';
      vistos.add(id);
      return {
        id, titulo: corta(it.titulo, 60), emoji: corta(it.emoji, 8) || '🛒',
        quantidade: Math.max(1, Math.min(20, Math.round(Number(it.quantidade) || 1))),
        tamanho: it.tamanho ? corta(it.tamanho, 30) : null, marca: it.marca ? corta(it.marca, 40) : null,
        termos: lista(it.termos, 6), evitar: lista(it.evitar, 8), parecidos: lista(it.parecidos, 5),
      };
    }).filter((it) => it.titulo && (it.termos.length || it.marca));
    const porId = new Map(itens.map((i) => [i.id, i]));
    const resp = (r, p) => {
      const x = {
        acao: ['manter', 'remover', 'ajustar'].includes(r?.acao) ? r.acao : 'manter',
        marca: r?.marca ? corta(r.marca, 40) : null, termos: lista(r?.termos, 6), evitar: lista(r?.evitar, 8),
      };
      const tamanho = tamanhoDosTermos(x.termos);
      return { ...x, ...(tiraMarca(x, p, porId.get(p.item)) && { semMarca: true }), ...(tamanho && { tamanho }) };
    };
    let perguntas = (e.perguntas || []).filter((p) => porId.has(p.item) && p.texto).slice(0, 5)
      .map((p, k) => ({ id: corta(p.id, 30) || `p${k}`, item: p.item, texto: corta(p.texto, 140), sim: resp(p.sim, p), nao: resp(p.nao, p) }));
    if (tipo === 'farmacia') {
      // duas perguntas que mudam o mesmo remédio podem se anular ("é o XR?" e depois "pode ser o genérico?"): fica a primeira
      const mudados = new Set();
      perguntas = perguntas.filter((p) => (p.sim.acao !== 'ajustar' && p.nao.acao !== 'ajustar') || (!mudados.has(p.item) && mudados.add(p.item)));
    }
    return { resumo: corta(e.resumo, 220), itens, perguntas };
  }

  /**
   * O pedido do agente do carrinho: mesma regra da busca (guardado no banco; novo só se autorizar).
   * @returns {Promise<{resumo, itens, perguntas, doCache:boolean} | {recusada:string} | null>}
   */
  async function entenderPedido(texto, { tipo = 'mercado', autorizar } = {}) {
    const modo = INSTRUCOES[tipo];
    const limpo = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 1500);
    const chave = `pedido:${modo.prefixo}${resumir(normalizar(limpo))}`;
    if (normalizar(limpo).length < 2) return null;
    const salvo = await ler.get(chave);
    if (salvo) return { ...JSON.parse(salvo.resposta), doCache: true };
    if (desligada || (bloqueio && Date.now() < bloqueio.ate)) return null;
    let pedido = emCurso.get(chave);
    if (!pedido) {
      const motivo = autorizar ? await autorizar() : null;
      if (motivo) return { recusada: motivo };
      pedido = emCurso.get(chave);
      if (!pedido) {
        pedido = chamar({
          chave, sistema: modo.pedido, esquema: Pedido, limpar: (e) => limparPedido(e, tipo), maxTokens: 24000,
          conteudo: `Pedido do cliente: «${limpo}»`, vazio: (r) => !r.itens.length,
        }).then((r) => r && { ...r, doCache: false }).finally(() => emCurso.delete(chave));
        emCurso.set(chave, pedido);
      }
    }
    return pedido;
  }

  /**
   * Busca já entendida antes sai do banco, de graça. Busca nova chama o Claude, se `autorizar` deixar.
   * @param {object} [o]
   * @param {'mercado'|'farmacia'} [o.tipo] em que tipo de loja a pessoa está buscando
   * @param {() => Promise<string|null>} [o.autorizar] antes de gastar: null = pode; texto = motivo de não poder
   * @returns {Promise<{modo:'ia', entendi:string, ordenar?:string, nutriente?:string|null, grupos:Array, doCache:boolean} | {recusada:string} | null>}
   *   null = usar o modo simples; recusada = idem, mas a tela explica por quê (entrar com o Google, limite do dia)
   */
  async function interpretar(consulta, { tipo = 'mercado', autorizar } = {}) {
    const modo = INSTRUCOES[tipo];
    const texto = normalizar(consulta).slice(0, 120);
    if (!texto) return null;
    const chave = modo.prefixo + texto;
    const salvo = await ler.get(chave);
    if (salvo) return { modo: 'ia', ...JSON.parse(salvo.resposta), doCache: true };
    if (desligada) return null;
    if (bloqueio && Date.now() < bloqueio.ate) return null;
    // a mesma busca pedida duas vezes ao mesmo tempo (Enter repetido, duas abas) vira uma chamada só
    let pedido = emCurso.get(chave);
    if (!pedido) {
      const motivo = autorizar ? await autorizar() : null;
      if (motivo) return { recusada: motivo };
      pedido = emCurso.get(chave); // alguém pode ter começado enquanto a autorização era conferida
      if (!pedido) {
        pedido = chamar({
          chave, sistema: modo.busca, esquema: Entendimento, limpar, maxTokens: 16000,
          conteudo: `Busca digitada: «${consulta.slice(0, 120)}»`,
          vazio: (r) => !r.grupos.length && r.ordenar !== 'nutriente', // sem grupo, o nutriente vale para qualquer comida
        }).then((r) => r && { modo: 'ia', ...r, doCache: false }).finally(() => emCurso.delete(chave));
        emCurso.set(chave, pedido);
      }
    }
    return pedido;
  }

  async function chamar({ chave, sistema, esquema, limpar: limpeza, maxTokens, conteudo, vazio }) {
    const pedido = {
      model: modelo,
      max_tokens: maxTokens,
      system: sistema,
      messages: [{ role: 'user', content: conteudo }],
    };
    try {
      const api = pegarCliente();
      let resposta;
      if (COM_FALLBACK.test(modelo)) {
        resposta = await api.beta.messages.parse({
          ...pedido,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'low', format: betaZodOutputFormat(esquema) },
        });
      } else {
        resposta = await api.messages.parse({ ...pedido, output_config: { effort: 'low', format: zodOutputFormat(esquema) } });
      }
      ultima = { quando: Date.now(), ok: true, modelo: resposta.model, uso: resposta.usage };
      if (resposta.stop_reason === 'refusal' || !resposta.parsed_output) {
        ultima.ok = false;
        ultima.motivo = resposta.stop_reason === 'refusal' ? 'a IA recusou esse pedido' : 'resposta fora do formato';
        return null;
      }
      const limpo = limpeza(resposta.parsed_output);
      if (vazio(limpo)) return null;
      if (chave) await guardar.run(chave, JSON.stringify(limpo), resposta.model, new Date().toISOString());
      bloqueio = null;
      return limpo;
    } catch (e) {
      let motivo;
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) { motivo = 'sem credencial válida da API do Claude'; travar(motivo, 10); }
      else if (e instanceof Anthropic.RateLimitError) { motivo = 'limite de uso da API atingido'; travar(motivo, 1); }
      else if (e instanceof Anthropic.NotFoundError) { motivo = `modelo "${modelo}" não encontrado`; travar(motivo, 10); }
      else if (e instanceof Anthropic.BadRequestError) { motivo = `pedido recusado pela API: ${e.message}`; travar(motivo, 5); }
      else if (e instanceof Anthropic.APIConnectionError) { motivo = 'sem conexão com a API do Claude'; travar(motivo, 1); }
      else if (e instanceof Anthropic.APIError) { motivo = `erro ${e.status} da API`; travar(motivo, 1); }
      else { motivo = /api.?key|auth|credential/i.test(e?.message || '') ? 'sem credencial da API do Claude' : `falha: ${e?.message || e}`; travar(motivo, 10); }
      ultima = { quando: Date.now(), ok: false, motivo };
      return null;
    }
  }

  /**
   * O juiz: para cada pergunta { quer, nomes }, quais nomes servem. Quem guarda os vereditos é o app.
   * @returns {Promise<Set<number>[] | null>} índices (0..n-1) que servem, na ordem das perguntas; null = sem IA agora
   */
  async function julgar(perguntas, { tipo = 'mercado' } = {}) {
    if (!perguntas.length) return [];
    if (desligada || (bloqueio && Date.now() < bloqueio.ate)) return null;
    const corta = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
    const conteudo = perguntas.map((p, k) =>
      `Pergunta ${k + 1}: ${corta(p.quer)}${p.substituto ? ' (vale substituto)' : ''}\n${p.nomes.map((n, i) => `${i + 1}. ${corta(n)}`).join('\n')}`).join('\n\n');
    const r = await chamar({
      chave: null, sistema: INSTRUCOES[tipo].juiz, esquema: Veredito, maxTokens: 8000, conteudo,
      limpar: (e) => e, vazio: (e) => !Array.isArray(e?.respostas),
    });
    if (!r) return null;
    const saida = perguntas.map(() => new Set());
    for (const x of r.respostas) {
      const k = Math.round(x.pergunta) - 1;
      if (!saida[k]) continue;
      for (const i of x.servem || []) if (i >= 1 && i <= perguntas[k].nomes.length) saida[k].add(Math.round(i) - 1);
    }
    // pergunta sem resposta fica sem veredito (não vira "nada serve")
    const respondidas = new Set(r.respostas.map((x) => Math.round(x.pergunta) - 1));
    return saida.map((s, k) => (respondidas.has(k) ? s : null));
  }

  async function estado() {
    const salvas = (await db.prepare("SELECT COUNT(*) AS n FROM buscas_ia WHERE consulta NOT LIKE 'pedido:%'").get()).n;
    if (desligada) return { ligada: false, motivo: 'desligada no .env (LUPA_IA=off)', modelo, salvas };
    if (bloqueio && Date.now() < bloqueio.ate) return { ligada: false, motivo: bloqueio.motivo, modelo, salvas };
    return { ligada: ultima ? ultima.ok : null, motivo: ultima && !ultima.ok ? ultima.motivo : null, modelo, salvas };
  }

  return { interpretar, entenderPedido, julgar, estado };
}
