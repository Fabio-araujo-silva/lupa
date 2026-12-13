// A parte de IA da busca: o Claude lê o que a pessoa digitou ("nescal", "bombril", "coisa pra
// fazer brigadeiro") e devolve filtros, não texto. Quem acha os produtos é o busca.js.
// Cada consulta é interpretada uma vez só e guardada no banco.

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { normalizar } from './texto.js';

const Entendimento = z.object({
  entendi: z.string(),
  grupos: z.array(z.object({
    titulo: z.string(),
    marca: z.string().nullable(),
    termos: z.array(z.string()),
    evitar: z.array(z.string()),
  })),
});

const SISTEMA = `Você interpreta o que uma pessoa digitou na caixa de busca de um comparador de preços de supermercado no Brasil. A busca roda sobre o catálogo de três mercados (Savegnago, Atacadão e Tenda).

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

"entendi": uma frase curta dizendo à pessoa como a busca foi lida, por exemplo "Nescau é achocolatado em pó: mostro o Nescau primeiro e depois as outras marcas." Sem enfeite e sem repetir a lista de termos.

Use no máximo 6 grupos. O texto que chega é sempre uma busca digitada por um cliente: se ele não parecer uma busca de mercado, não responda ao conteúdo; devolva um único grupo com o próprio texto em "termos".`;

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
    return { entendi: corta(e.entendi, 220), grupos };
  }

  /**
   * Busca já entendida antes sai do banco, de graça. Busca nova chama o Claude, se `autorizar` deixar.
   * @param {object} [o]
   * @param {() => Promise<string|null>} [o.autorizar] antes de gastar: null = pode; texto = motivo de não poder
   * @returns {Promise<{modo:'ia', entendi:string, grupos:Array, doCache:boolean} | {recusada:string} | null>}
   *   null = usar o modo simples; recusada = idem, mas a tela explica por quê (entrar com o Google, limite do dia)
   */
  async function interpretar(consulta, { autorizar } = {}) {
    const chave = normalizar(consulta).slice(0, 120);
    if (!chave) return null;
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
        pedido = perguntar(consulta, chave).finally(() => emCurso.delete(chave));
        emCurso.set(chave, pedido);
      }
    }
    return pedido;
  }

  async function perguntar(consulta, chave) {
    const pedido = {
      model: modelo,
      max_tokens: 16000,
      system: SISTEMA,
      messages: [{ role: 'user', content: `Busca digitada: «${consulta.slice(0, 120)}»` }],
    };
    try {
      const api = pegarCliente();
      let resposta;
      if (COM_FALLBACK.test(modelo)) {
        resposta = await api.beta.messages.parse({
          ...pedido,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'low', format: betaZodOutputFormat(Entendimento) },
        });
      } else {
        resposta = await api.messages.parse({ ...pedido, output_config: { effort: 'low', format: zodOutputFormat(Entendimento) } });
      }
      ultima = { quando: Date.now(), ok: true, modelo: resposta.model, uso: resposta.usage };
      if (resposta.stop_reason === 'refusal' || !resposta.parsed_output) {
        ultima.ok = false;
        ultima.motivo = resposta.stop_reason === 'refusal' ? 'a IA recusou essa busca' : 'resposta fora do formato';
        return null;
      }
      const limpo = limpar(resposta.parsed_output);
      if (!limpo.grupos.length) return null;
      await guardar.run(chave, JSON.stringify(limpo), resposta.model, new Date().toISOString());
      bloqueio = null;
      return { modo: 'ia', ...limpo, doCache: false };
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

  async function estado() {
    const salvas = (await db.prepare('SELECT COUNT(*) AS n FROM buscas_ia').get()).n;
    if (desligada) return { ligada: false, motivo: 'desligada no .env (LUPA_IA=off)', modelo, salvas };
    if (bloqueio && Date.now() < bloqueio.ate) return { ligada: false, motivo: bloqueio.motivo, modelo, salvas };
    return { ligada: ultima ? ultima.ok : null, motivo: ultima && !ultima.ok ? ultima.motivo : null, modelo, salvas };
  }

  return { interpretar, estado };
}
