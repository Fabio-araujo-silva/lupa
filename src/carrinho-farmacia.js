// O carrinho da farmácia: o que ele nunca troca por conta própria.
//
// No mercado, "arroz" é qualquer arroz. Na farmácia, 500 mg e 1 g são compras diferentes, e a mais barata não pode
// ganhar por ser a dose errada. Então, antes de olhar preço, cada item ganha uma referência: substância, dose,
// forma, liberação e tamanho da caixa. Ela sai, nesta ordem:
//   1. do produto que a pessoa escolheu (na ficha ou na compra passada);
//   2. do que ela pediu ("Losartana 50mg", "Dipirona gotas");
//   3. da apresentação mais comum na cidade, e aí a tela pede para conferir.
// Só entra no item o que bate com a referência. Se uma farmácia não tem, o item fica sem produto lá, nunca com outro.

import { casarGrupo, principiosDe, remedioDe, temMarca } from './busca.js';
import { corDaTintura } from './equivalentes.js';
import { faixaComum } from './gramatura.js';
import { comoTermo, nomeCurto } from './principios.js';
import { composicao, dosesSeNegam, lerRemedio, lerVariantes, outraComposicao, separarDose, variantesBatem } from './remedio.js';
import { contemPrefixo, normalizar, setorDe, soComoIngrediente } from './texto.js';

const OLHAR = 14; // quantos candidatos de cada farmácia seguem para a escolha
const TRES_VEZES = Math.log(3.01); // quem pede 500 ml não quer o de 10 ml
const GUARDAR = 200; // buscas lembradas por índice

const iguais = (a, b) => !!a && !!b && a.length === b.length && a.every((d, i) => d === b[i]);
const setor = (l) => (l.s ??= setorDe(l.c || '', 'farmacia'));
/** Remédio e vitamina: a dose manda. No resto (fralda, protetor, xampu) só conta o que os dois nomes dizem. */
const estrito = (l) => setor(l) === 'medicamentos' || setor(l) === 'vitaminas';
const linhaDe = (indice, x) => (indice.porChave ??= new Map(indice.linhas.map((l) => [`${l.fonte}-${l.item}`, l]))).get(`${x.fonte}-${x.item}`);
const tamanhoDe = (r) => (r.total ? { v: r.total, u: r.un } : null);

// quem pede "comprimido" aceita cápsula, e as farmácias chamam o mesmo produto ora de um, ora de outro
const formaDe = (r) => (r.forma === 'capsula' ? 'comprimido' : r.forma);
// nome que não diz a forma: o que se conta não é xarope, e o que vem em ml não é comprimido
const MEDIDA_DA_FORMA = { comprimido: 'un', efervescente: 'un', pastilha: 'un', sache: 'un', supositorio: 'un', ovulo: 'un', adesivo: 'un', liquido: 'ml', colirio: 'ml', nasal: 'ml', xampu: 'ml', creme: 'g', 'pomada oftalmica': 'g' };
const naForma = (r, forma) => !forma || (r.forma ? formaDe(r) === forma : !r.un || !MEDIDA_DA_FORMA[forma] || MEDIDA_DA_FORMA[forma] === r.un);
// a seringa e o diluente acompanham o remédio; o resto que vem depois do "+" é outra substância
const ACOMPANHA = /^\W*(?:\d|seringas?|copos?|colher|diluente|canetas?|aplicador|agulhas?|dosador|refil|sistema)/;
export const associacao = (l) => (l.as ??= remedioDe(l).doses.length > 1 || l.nome.split('+').slice(1).some((p) => !ACOMPANHA.test(normalizar(p))));
const INFANTIL = /\b(?:infantil|pediatric[oa]|bebe|baby|criancas?|kids|junior)\b/;
const SUFIXO = /\b(?:xr|sr|mr|retard|cr|od|er|lp|xl|hbs)\b/;
const FRALDA = /\bfraldas?\b/;
const DE_ADULTO = /\b(?:geriatric|adult|idos|incontinencia|bigfral|plenitud|tena\b)/;
/** Fralda de bebê e de adulto têm os mesmos tamanhos no nome (P, M, G, XG) e não são a mesma compra. */
const publico = (texto, adulto = DE_ADULTO.test(texto)) => (FRALDA.test(texto) ? [adulto ? 'adulto' : 'bebe'] : []);
const achados = (n, re) => [...new Set([...n.matchAll(re)].map((m) => (/^\d/.test(m[1]) ? String(Number(m[1].replace(',', '.'))) : m[1])))];
// um produto mais outro: "Shampoo + Condicionador", "360ml +120ml". O "+" colado é do nome dele: "Antiqueda+", "Bambu+Ricino"
const SOMA = /\s\+(?:\s|\d+\s?(?:ml|g)\b)|\b(?:shampoo|condicionador|sabonete|creme)\+\p{L}/iu;

/** O que faz dele outra compra: a cor da tintura, o tom da base, a caixa que é um kit, a medida da seringa, a idade da chupeta. */
const variantesDe = (l) => (l.v ??= {
  ...lerVariantes(l.nome), publico: publico(`${l.n} ${l.c || ''}`, setor(l) !== 'bebe' || DE_ADULTO.test(l.n)),
  // "Mach3 + 2 Cargas" sem dizer que é kit pode ser um dos dois
  kit: /\bkit\b/.test(l.n) && (SOMA.test(l.nome) || /\bshampoo\b.*\bcondicionador\b/.test(l.n)) ? ['kit'] : SOMA.test(l.nome) ? [] : ['um'],
  cor: corDaTintura(l.n), cabelo: /\b(?:tintura|coloracao|tonalizante|tinta (?:de |para )?cabelos?)\b/.test(l.n) ? achados(l.n, /\b(louro|castanho|preto|ruivo|vermelho|marsala|acaju|chocolate|cinza)\b/g) : [],
  tom: achados(l.n, /\b(?:cor|tom) (\d+(?:[.,]\d)?)(?![\d.,]| ?(?:g|gr|ml|un)\b)/g), pele: achados(l.n, /\b(?:pele|cor|tom(?: \d+)?) (clar|medi|moren|escur|beg|negr)[ao]?\b/g),
  colorido: /\bsem cor\b/.test(l.n) ? ['sem'] : /\b(?:com cor|cor (?:universal|\d|clar|medi|moren|escur|beg))/.test(l.n) ? ['com'] : [],
  abas: /\babsorventes?\b/.test(l.n) ? (/\bsem abas?\b/.test(l.n) ? ['sem'] : /\babas?\b/.test(l.n) ? ['com'] : []) : [],
  // a de insulina se mede em unidades (100 UI = 1 ml)
  seringa: !/^seringas?\b/.test(l.n) ? [] : /\binsulina\b|\d ?ui\b/.test(l.n) ? ['insulina'] : achados(l.n, /\b(\d+(?:[.,]\d)?) ?ml\b/g),
  preservativo: /\b(?:preservativos?|camisinhas?)\b/.test(l.n) ? [/\b(?:xl|large|extra ?large|extra grande|magnum)\b/.test(l.n) ? 'grande' : 'comum'] : [],
  escova: /\bescovas? (?:dental|dentais|de dentes?)\b/.test(l.n) ? [INFANTIL.test(l.n) || /\banos\b/.test(l.n) ? 'infantil' : 'todos'] : [],
  meses: /\b(?:chupetas?|mamadeiras?|bicos?)\b/.test(l.n) ? achados(l.n, /\b(\d+)(?: ?(?:a|-|\+)? ?\d*)? ?(?:m|mes|meses)\b/g) : [],
});

// "Sabonete Dove 90g 6 unidades", "Leve 3": quantos vêm, quando não se sabe o conteúdo ao todo
const QUANTOS = [/\bleve (\d{1,2})\b(?! ?(?:g|ml)\b)/, /(?<![\d.,])(\d{1,2}) ?(?:unidades?|unids?|unds?|un|frascos|tubos)\b/];
const quantos = (l) => Number(QUANTOS.map((re) => re.exec(l.n)?.[1]).find(Boolean) ?? 1);

/** Um nome diz creme e o outro, pomada? No remédio são duas compras; no resto cada farmácia chama de um jeito, e o igual só vem antes. */
const APLICA = /\b(?:creme|pomada|gel|locao|unguento)\b/g;
const outroJeito = (ref, l) => {
  const seu = l.n.match(APLICA);
  if (ref.jeito?.length && seu) return !seu.some((w) => ref.jeito.includes(w));
  return [String(ref.forma), String(formaDe(remedioDe(l)))].sort().join() === 'creme,liquido'; // a pomada e o aerossol
};

/** Quantas vezes um tamanho é o outro, em log; null = não dá para comparar. ml e g valem igual (protetor de 200 ml ou 200 g). */
const distancia = (a, b) => (!a || !b || (a.u === 'un') !== (b.u === 'un') ? null : Math.abs(Math.log(a.v / b.v)));

/**
 * As doses de um produto. Quando o nome é só a marca ("Dorflex 36 comprimidos"), vale a única em que ela é vendida
 * naquela forma. [] = ninguém diz a dose desse nome; null = não dá para saber ("Naridrin 12 Horas" não é o comum, e
 * "Novalgina 10 comprimidos" pode ser a de 500 mg ou a de 1 g).
 */
function dosesDe(indice, l) {
  const r = remedioDe(l);
  if (r.doses.length || setor(l) !== 'medicamentos') return r.doses;
  if (l.d !== undefined) return l.d;
  const { irmaos, simples } = principiosDe(indice);
  if (!simples(l)) return (l.d = null);
  const ditas = new Map();
  // "Flexive CDM 350mg/g 50g" não diz que é creme, mas também se vende por grama
  const mesmaForma = (y) => (y.forma && r.forma ? formaDe(y) === formaDe(r) : y.un === r.un);
  for (const x of irmaos(l)) {
    const y = remedioDe(x);
    if (y.doses.length && mesmaForma(y) && y.prolongada === r.prolongada && simples(x)) ditas.set(y.doses.join('+'), y.doses);
  }
  return (l.d = ditas.size > 1 ? null : [...ditas.values()][0] ?? []);
}

/** É o mesmo código de barras? Há cadastro errado: o mesmo código no Brasart de 160 mg e no de 80 mg não vale. */
const gemeoDe = (ref, l) => ref.produto != null && l.p === ref.produto && !dosesSeNegam({ doses: ref.doses ?? [], cruas: ref.cruas ?? [] }, remedioDe(l));

/** O produto pode ocupar o lugar da referência? */
function combina(indice, ref, l) {
  if (gemeoDe(ref, l)) return true;
  if (ref.estrito && estrito(l) && outroJeito(ref, l)) return false;
  const v = variantesDe(l);
  if (!variantesBatem(ref.variantes, v) || ref.exige?.some((k) => !v[k].length)) return false;
  const r = remedioDe(l);
  const d = distancia(tamanhoDe(r), ref.pedido);
  if (ref.pedido && r.total && (d == null || d > TRES_VEZES)) return false;
  const { de, marcaDe, rotuloDe } = principiosDe(indice);
  if (!estrito(l)) {
    // "Vitamina C" não é o creme facial com vitamina C; já a pomada Hipoglós pode estar em "bebê" numa delas. Mas a
    // mesma marca vende o comprimido e o antisséptico: o que se conta não troca com o que vem em ml ou g
    const cabe = ref.tamanho && r.total ? distancia(tamanhoDe(r), ref.tamanho) != null : naForma(r, ref.forma);
    if (ref.estrito && !(ref.comercial && marcaDe(l) === ref.comercial && cabe)) return false;
    if (!ref.estrito && ref.forma && formaDe(r) !== ref.forma) return false;
    return !ref.doses?.length || !r.doses.length || iguais(ref.doses, r.doses);
  }
  // a mesma dose ou, quando nenhum dos dois diz, o mesmo rótulo
  const doses = dosesDe(indice, l);
  const mesmaDose = ref.doses?.length ? iguais(ref.doses, doses) : !doses?.length && rotuloDe(l) === ref.rotulo && (!!ref.rotulo || (!ref.incerta && !!doses));
  if (ref.doses && !mesmaDose) return false;
  if (ref.composicao && (ref.vitamina || setor(l) === 'vitaminas') && outraComposicao(ref.composicao, composicao(l.nome))) return false;
  if (ref.variantes.insulina?.length && v.insulina.length) return true; // a ação e a dose já dizem tudo
  if (ref.substancia && !de(l) && setor(l) === 'medicamentos' && !(ref.comercial && marcaDe(l) === ref.comercial)) {
    // ninguém sabe o que é: só vale se a substância estiver escrita no nome ("Dore" não é paracetamol)
    if (!ref.substancia.split(' ').every((w) => l.n.includes(w.slice(0, 7)))) return false;
  }
  if (ref.substancia && de(l) && de(l) !== ref.substancia) {
    // "Neosaldina Dipirona" só conta parte da fórmula: com as mesmas três doses, a mesma marca é o mesmo remédio, e
    // também o genérico em que um dos nomes está incompleto ou escrito errado
    const parte = (a, b) => a.split(' ').every((w) => b.split(' ').includes(w));
    const mesmaMarca = !!ref.comercial && marcaDe(l) === ref.comercial;
    if (!(mesmaDose && ref.doses.length > 1 && (mesmaMarca || parte(ref.substancia, de(l)) || parte(de(l), ref.substancia)))) return false;
  }
  if (ref.infantil != null && INFANTIL.test(l.n) !== ref.infantil) return false;
  if (ref.prolongada != null && r.prolongada !== ref.prolongada) return false;
  return naForma(r, ref.forma);
}

/** "A losartana é a de 50mg?" Não: a dose chega na lista do que evitar. */
const negadas = (item) => (item.evitar || []).map(separarDose).filter((x) => !x.nome && x.doses.length).map((x) => x.doses);

const ATRIBUTO = /^(?:infantil|pediatric[oa]|adulto|gotas?|xarope|comprimidos?|capsulas?|drageas?|pomada|creme|gel|colirio|injetavel|ampolas?|spray|suspensao|solucao|oral|nasal|oftalmic[ao]|topic[ao]|efervescentes?|saches?|supositorios?)$/;
/** O sal ("sódico"; no diclofenaco, também "de sódio") e a água da molécula, que cada farmácia escreve de um jeito. */
const ehSal = (w, termo) => lerVariantes(w).sal.length > 0 || (/^(?:sodio|potassio)$/.test(normalizar(w)) && /diclofenaco/i.test(termo))
  || /^(?:(?:mono|di|tri|sesqui)?[hi]?idratad[ao]|anidr[ao]|calcic[ao]|cilexetila|medoxomila|etexilato)$/.test(normalizar(w));
/**
 * O termo só com o nome do remédio. A forma, a idade e o sal são conferidos à parte: como texto, "paracetamol infantil"
 * só acharia o antigripal que escreve as duas palavras, e "diclofenaco sódico" não acharia o "de sódio".
 */
function soONome(indice, termo) {
  const ws = termo.trim().split(/\s+/);
  const resto = ws.filter((w) => !ATRIBUTO.test(normalizar(w)) && !/^(?:de|do|da)$/i.test(w) && !ehSal(w, termo)).join(' ');
  return resto && resto !== ws.join(' ') && principiosDe(indice).conhece(separarDose(resto).nome.replace(/ \d[\d.,]*$/, '')) ? resto : termo;
}

/**
 * Os produtos à venda que casam com o pedido: [{ l, faixa }]. Remédio só entra pelo nome, nunca pela categoria.
 * A mesma busca serve à referência, às perguntas para a IA e à montagem, então fica lembrada no índice.
 */
function procurar(indice, { marca, termos = [], evitar }, veto, soPeloNome = false) {
  const buscas = (indice.buscas ??= new Map());
  const chave = JSON.stringify([marca || '', termos, evitar || [], soPeloNome]);
  let achados = buscas.get(chave);
  if (!achados) {
    termos = termos.map((t) => soONome(indice, t));
    const nomes = termos.map((t) => normalizar(separarDose(t).nome || t)).filter(Boolean);
    const fora = negadas({ evitar });
    const serve = (l, { direto }) => l.disp && (direto || !nomes.length || !(soPeloNome || estrito(l))) && !soComoIngrediente(l.n, nomes)
      && !(fora.length && fora.some((d) => iguais(d, dosesDe(indice, l))));
    achados = casarGrupo(indice, { marca, termos, evitar }, { serve, limite: Infinity }).itens.map((x) => ({ l: linhaDe(indice, x), faixa: x.faixa }));
    if (buscas.size >= GUARDAR) buscas.clear();
    buscas.set(chave, achados);
  }
  return veto?.size ? achados.filter((x) => !veto.has(x.l.item)) : achados;
}

/** O valor mais comum: primeiro o que está em mais farmácias, depois o que tem mais produtos. */
function eleger(linhas, valorDe) {
  const votos = new Map();
  for (const l of linhas) {
    const k = valorDe(l);
    if (k == null || k === '') continue;
    const v = votos.get(k) || votos.set(k, { lojas: new Set(), n: 0 }).get(k);
    v.lojas.add(l.mercado);
    v.n++;
  }
  return [...votos].sort(([a, x], [b, y]) => y.lojas.size - x.lojas.size || y.n - x.n || (String(a) < String(b) ? -1 : 1))[0]?.[0] ?? null;
}

/** "Água Oxigenada 20 Volumes Cremosa Farmax": o nome curto para no número, e a marca vem depois dele. */
function marcaDepois(indice, l, curto) {
  const ditas = curto.split(' '), ws = l.n.split(' ');
  const daLoja = (l.m || '').split(' ')[0];
  if (daLoja.length > 2) return ws.includes(daLoja) && !ditas.includes(daLoja) ? daLoja : '';
  const ehMarca = (w) => w.length > 2 && (indice.marcas?.get(w) ?? 0) >= 3; // a Nissei não diz a marca à parte
  return ditas.some(ehMarca) ? '' : ws.find((w) => !ditas.includes(w) && ehMarca(w)) ?? '';
}

/** A referência de um produto que a pessoa escolheu. */
function doProduto(indice, item, base) {
  const r = remedioDe(base);
  const { de, marcaDe, rotuloDe } = principiosDe(indice);
  const doses = dosesDe(indice, base);
  const variantes = variantesDe(base);
  const ref = {
    estrito: estrito(base), doses: doses ?? [], cruas: r.cruas, incerta: !doses, vitamina: setor(base) === 'vitaminas', composicao: composicao(base.nome), rotulo: rotuloDe(base), forma: formaDe(r), prolongada: r.prolongada, variantes, tamanho: tamanhoDe(r), quantos: quantos(base),
    exige: ['insulina', 'linha'].filter((k) => variantes[k].length),
    // com a dose igual, dizer ou não "infantil" é só rótulo
    infantil: estrito(base) && !doses?.length ? INFANTIL.test(base.n) : null,
    substancia: de(base), comercial: marcaDe(base), produto: base.p ?? null, jeito: base.n.match(APLICA) ?? [], confira: null,
  };
  if (!item.fixo) return ref;
  // Como achar nas outras farmácias o que foi escolhido na ficha quem diz é o catálogo, não as primeiras palavras do
  // nome ("Analgésico e Antitérmico…"): o nome comercial ou, no genérico, a substância. Os de outro nome com a mesma
  // substância, dose e forma (e, fora dos remédios, os do mesmo tipo) ficam para a pessoa trocar, se quiser.
  const nome = nomeCurto(base.nome);
  const tipo = (item.termos || []).slice(0, 1);
  if (!ref.estrito) return { ...ref, termos: [comoTermo(`${nome} ${marcaDepois(indice, base, nome)}`.trim())], parecidos: tipo };
  return { ...ref, termos: [comoTermo(ref.comercial || ref.substancia || nome)], parecidos: ref.substancia && doses?.length ? [comoTermo(ref.substancia)] : [] };
}

/**
 * O produto que saiu do catálogo, de que só resta o nome. O setor é o de quem tem o nome mais parecido, porque a fralda
 * que sumiu não segue as regras de remédio; no empate, ou sem ninguém parecido, vale a mais rígida.
 */
function soONomeDele(indice, nome) {
  const n = normalizar(nome);
  const ws = [...new Set(n.split(' '))].filter((w) => w.length > 2 && !/^\d/.test(w));
  let c = 'medicamentos', melhor = Math.min(2, ws.length) - 1;
  for (const l of indice.linhas) {
    const k = ws.reduce((s, w) => s + l.n.includes(w), 0);
    if (k > melhor || (k === melhor && estrito(l) && setor({ c }) !== 'medicamentos')) { melhor = k; c = l.c; }
  }
  return { nome, n, c, p: null, disp: 0 };
}

// "insulina nph" não está escrito em lugar nenhum: as humanas se chamam Humulin, Novolin e Insunorm, e a ação é a letra do nome
const HUMANAS = ['insulina humana', 'humulin', 'novolin', 'insunorm'];
const DOSE_SOLTA = /^(.*\p{L}.*?\s)(\d+(?:[.,]\d+)?)$/u;

/**
 * O que não pode mudar neste item.
 * @returns {{ estrito, doses, rotulo, incerta, forma, prolongada, variantes, tamanho, substancia, comercial, infantil, produto, confira, exige?, pedido?, termos?, parecidos? }}
 *   null em doses, forma, prolongada ou infantil = tanto faz; doses [] = o nome não diz, compara-se o rótulo.
 *   `confira`, o que o carrinho supôs: 'remedio' (o pedido serve a vários), 'associado' (só existe junto com outra
 *   substância), 'dose', 'sal' e 'forma' (a pessoa não disse e há mais de um), 'liberacao' (existe a comum e a prolongada) ou null
 */
export function referencia(indice, item, veto = null) {
  const x = item.antes ?? item.fixo; // o que ela levou da outra vez ou, sem isso, o que escolheu na ficha
  const base = x && (linhaDe(indice, x) || ((x.nome || item.antes) && soONomeDele(indice, x.nome || '')));
  if (base) return doProduto(indice, item, base);

  const titulo = item.titulo || '';
  const acao = lerVariantes(titulo).insulina[0];
  if ((acao === 'nph' || acao === 'regular') && !HUMANAS.some((m) => normalizar(titulo).includes(m))) {
    return { ...doPedido(indice, { ...item, termos: HUMANAS }, veto), termos: HUMANAS };
  }
  const escrito = doPedido(indice, item, veto);
  if (!escrito.estrito || !DOSE_SOLTA.test(titulo)) return escrito;
  // "concor 5", "puran t4 50", "vitamina d 2000": a unidade é a que existir naquele remédio
  const ditas = new Set(procurar(indice, item, veto).flatMap(({ l }) => remedioDe(l).doses.map((d) => d.replace('/x', ''))));
  const lidas = [];
  for (const un of ['mg', 'mcg', 'ui', '%', 'g']) {
    const com = (t) => t.replace(DOSE_SOLTA, `$1$2${un}`);
    if (!ditas.has(separarDose(com(titulo)).doses[0]?.replace('/x', ''))) continue;
    const termos = (item.termos || []).map(com);
    const x = doPedido(indice, { ...item, titulo: com(titulo), termos }, veto);
    if (x.achou && x.pedidas) lidas.push({ ...x, termos });
  }
  if (lidas.length) return lidas.length > 1 ? { ...lidas[0], confira: lidas[0].confira ?? 'dose' } : lidas[0];
  // o número era outra coisa ("dorflex 36", "nicotina 7"): se há mais de uma dose, a pessoa precisa conferir
  const sem = (t) => t.replace(DOSE_SOLTA, '$1').trim();
  return { ...escrito, confira: escrito.confira ?? doPedido(indice, { ...item, titulo: sem(titulo), termos: (item.termos || []).map(sem) }, veto).confira };
}

/** A referência do que a pessoa escreveu. */
function doPedido(indice, item, veto) {
  const titulo = item.titulo || '';
  const n = normalizar(titulo);
  const lido = lerRemedio(titulo);
  const variantes = { ...lerVariantes(titulo), publico: publico(n) };
  const pedido = tamanhoDe(lerRemedio(item.tamanho || '')) || tamanhoDe(lido);
  // a dose está no título ou, depois de uma pergunta ("é a de 50mg?"), nos termos
  const nosTermos = (item.termos || []).map((t) => separarDose(t).doses).filter((d) => d.length);
  const pedidas = lido.doses.length && (!nosTermos.length || nosTermos.some((d) => iguais(d, lido.doses))) ? [lido.doses] : nosTermos;
  const achados = procurar(indice, item, veto);
  // "losartana potássica" aceita quem não diz o sal, porque só há esse; "succinato de metoprolol" não aceita
  const salDe = (l) => [...variantesDe(l).sal].sort().join('+');
  const outroSal = variantes.sal.length > 0 && achados.some(({ l }) => variantesDe(l).sal.some((s) => !variantes.sal.includes(s)));
  const comum = {
    estrito: false, doses: pedidas.length === 1 ? pedidas[0] : null, forma: null, prolongada: null, infantil: null, substancia: null, comercial: null, produto: null, jeito: n.match(APLICA) ?? [], confira: null,
    variantes, exige: ['tam', 'fps', 'insulina', 'linha', ...(outroSal ? ['sal'] : [])].filter((k) => variantes[k].length), tamanho: pedido, pedido, composicao: composicao(titulo),
  };

  const casaram = achados.filter(({ l }) => variantesBatem(variantes, variantesDe(l)));
  const daMarca = item.marca ? casaram.filter((x) => x.faixa === 1) : [];
  const todas = (daMarca.length ? daMarca : casaram).map((x) => x.l);
  const { de, marcaDe, doNome, comercial, rotulo, rotuloDe, daSubstancia } = principiosDe(indice);
  const substancia = doNome(titulo)?.chave;
  // "dexpantenol creme" está em "pele" e em "bebê": a substância e a forma (se algum nome a diz) continuam valendo
  const nestaForma = !!lido.forma && todas.some((l) => !estrito(l) && formaDe(remedioDe(l)) === formaDe(lido));
  const foraDosRemedios = { ...comum, substancia: substancia ?? null, forma: substancia && nestaForma ? formaDe(lido) : null };
  let linhas = todas.filter(estrito);
  if (linhas.length * 2 <= todas.length) return foraDosRemedios;

  /** Fica só com estas, se houver alguma. */
  const so = (f) => { const x = linhas.filter(f); if (x.length) linhas = x; return x.length > 0; };

  // 1) de que remédio se fala: a substância escrita, a marca escrita ou, sem nenhuma, a mais comum entre os achados
  const marca = comercial(titulo), dito = rotulo(titulo).replace(/^(?:infantil|adulto)$/, '');
  const infantil = INFANTIL.test(n);
  if (variantes.insulina.length) so((l) => variantesDe(l).insulina.length > 0);
  if (infantil) so((l) => INFANTIL.test(l.n) || remedioDe(l).forma === 'liquido'); // para criança, gotas ou xarope
  // "timolol gotas" é o colírio, e "epitezan pomada" é a oftálmica, se não houver outra
  const vizinhas = /\bgotas?\b/.test(n) ? ['colirio', 'nasal'] : /\bpomada\b/.test(n) ? ['pomada oftalmica'] : [];
  if (lido.forma) so((l) => { const f = formaDe(remedioDe(l)); return f && (f === formaDe(lido) || vizinhas.includes(f)); });
  const nesteJeito = so((l) => !outroJeito({ jeito: comum.jeito }, l)); // só há a pomada? Vai ela, e a tela pede para conferir
  // quem deu a dose quer a que tem só ela: "tylenol 500mg" não é o de 500 mg com cafeína
  if (pedidas.length) so((l) => pedidas.some((d) => iguais(d, dosesDe(indice, l))) && (!marca || contemPrefixo(l.n, marca.split(' ')[0])));
  const pelaSubstancia = !!substancia && so((l) => de(l) === substancia);
  const opcoes = new Set(linhas.map(de).filter(Boolean)).size;
  // "Dorflex" é o comum, não o Max; "Naridrin 12 horas" é só esse
  const pelaMarca = !!dito && so((l) => rotuloDe(l) === dito);
  const naMarca = pelaMarca || (!!dito && (so((l) => { const ws = rotuloDe(l).split(' '); return dito.split(' ').every((w) => ws.includes(w)); }) || (!!marca && so((l) => marcaDe(l) === marca))));
  // "colírio", "insulina", "antialérgico": serve a vários remédios, e quem sabe qual é a pessoa
  const vago = !pelaSubstancia && !pelaMarca && opcoes > 1;
  // quem pede "estradiol" quer só ele, não a injeção de algestona com estradiol
  const pedeVarias = /\+/.test(titulo) || lido.doses.length > 1 || (substancia || '').split(' ').filter((w) => doNome(w)).length > 1;
  const associado = !naMarca && !pedeVarias && !so((l) => !associacao(l));
  if (!pelaSubstancia && !naMarca && !variantes.insulina.length) { const s = eleger(linhas, de); if (s) so((l) => de(l) === s); }
  so((l) => !outraComposicao(comum.composicao, composicao(l.nome)));
  const separou = so((l) => INFANTIL.test(l.n) === infantil);

  // 2) em que forma, dose e liberação
  let pedida = formaDe(lido);
  if (pedida && !linhas.some((l) => formaDe(remedioDe(l)) === pedida)) pedida = vizinhas.find((f) => linhas.some((l) => remedioDe(l).forma === f)) ?? pedida;
  // "vitamina c creme" não é a de tomar
  if (nestaForma && !linhas.some((l) => formaDe(remedioDe(l)) === pedida)) return foraDosRemedios;
  linhas = linhas.filter((l) => { const r = remedioDe(l); return naForma(r, pedida) && (!lido.prolongada || r.prolongada); });
  const falta = { ...comum, estrito: true, forma: pedida, doses: pedidas[0] ?? ['?'] }; // ninguém tem o que foi pedido
  if (pedidas.length) {
    // a dose exata; se ninguém tem, a escrita sem o "por ml" ("dipirona gotas 500mg"); e, só na marca pedida, a que
    // é parte da fórmula ("Tylenol DC 500mg" tem também a cafeína)
    const parte = daMarca.length > 0 || naMarca;
    linhas = [(d, l) => iguais(d, dosesDe(indice, l)), (d, l) => iguais(d, remedioDe(l).cruas), (d, l) => parte && d.every((x) => remedioDe(l).doses.includes(x) || remedioDe(l).cruas.includes(x))]
      .map((f) => linhas.filter((l) => pedidas.some((d) => f(d, l)))).find((x) => x.length) || [];
  }
  if (!linhas.length) return falta;
  // creatina: quase nenhum pote diz que é pó, e uns poucos sachês não podem decidir por todos
  const jeito = (l) => formaDe(remedioDe(l)) ?? `em ${remedioDe(l).un}`;
  const jeitoComum = eleger(linhas, jeito);
  const comForma = linhas.filter((l) => remedioDe(l).forma);
  const forma = comForma.some((l) => jeito(l) === jeitoComum) ? jeitoComum : pedida;
  // cetoconazol é creme, comprimido e xampu; já o Dorflex em gel é a exceção
  const variasFormas = !pedida && comForma.filter((l) => jeito(l) === forma).length < comForma.length * 0.75;
  so((l) => jeito(l) === jeitoComum);
  const doseDe = (l) => dosesDe(indice, l)?.join('+');
  // "nicotina" só está escrito no adesivo de 21 mg, mas há de 7 e de 14
  const tudo = pelaSubstancia && !naMarca && forma ? daSubstancia(substancia).filter((l) => l.disp && formaDe(remedioDe(l)) === forma) : [];
  const existem = new Set([...linhas, ...tudo].map(doseDe).filter(Boolean));
  const eleita = eleger(linhas, doseDe);
  if (eleita) so((l) => doseDe(l) === eleita);
  const prolongada = eleger(linhas, (l) => remedioDe(l).prolongada);
  // "tramal 100mg": em comprimido só existe o Retard, e quem pediu talvez não saiba
  const duasLiberacoes = !lido.prolongada && (linhas.some((l) => remedioDe(l).prolongada !== prolongada) || (prolongada && linhas.every((l) => SUFIXO.test(l.n))));
  so((l) => remedioDe(l).prolongada === prolongada);

  // diclofenaco sódico e potássico: a mesma dose, dois remédios
  const sal = !variantes.sal.length && !associado && new Set(linhas.map(salDe).filter(Boolean)).size > 1 && linhas.every((l) => !associacao(l)) ? eleger(linhas, salDe) : null;
  if (sal) so((l) => salDe(l) === sal);

  // 3) em que caixa
  const doses = dosesDe(indice, linhas[0]);
  const rotulos = linhas.map(rotuloDe);
  const [v, u] = eleger(linhas, (l) => { const t = tamanhoDe(remedioDe(l)); return t && `${t.v} ${t.u}`; })?.split(' ') ?? [];
  const vitamina = setor(linhas[0]) === 'vitaminas';
  const junto = associado || (pedidas.length === 1 && doses?.length > pedidas[0].length);
  return {
    ...comum, ...(sal && { variantes: { ...variantes, sal: sal.split('+') } }), ...(!nesteJeito && { jeito: [] }), achou: true, pedidas: pedidas.length > 0, estrito: true, doses: doses ?? [], incerta: !doses, rotulo: rotulos.includes(dito) ? dito : eleger(linhas, rotuloDe) ?? '', forma, prolongada, infantil: separou ? infantil : null,
    substancia: eleger(linhas, de), comercial: eleger(linhas, marcaDe), tamanho: pedido || (v ? { v: Number(v), u } : null),
    vitamina, composicao: comum.composicao.length ? comum.composicao : vitamina ? composicao(linhas[0].nome) : [],
    confira: vago ? 'remedio' : junto ? 'associado' : !pedidas.length && (existem.size > 1 || (!doses && !pelaMarca) || negadas(item).length) ? 'dose'
      : sal ? 'sal' : !nesteJeito || (variasFormas && !vitamina) ? 'forma' : duasLiberacoes ? 'liberacao' : null,
  };
}

/** 0 = a caixa pedida; 1 = parecida (até ~40% de diferença); 2 = outra; 3 = não dá para comparar. */
function longe(ref, l) {
  const d = distancia(tamanhoDe(remedioDe(l)), ref.tamanho);
  return d == null ? 3 : d < 0.02 ? 0 : d <= 0.35 ? 1 : 2;
}

/** A caixa é de outro tamanho que a pedida (ou que a do produto escolhido)? Sem o conteúdo ao todo, conta-se quantos vêm. */
export const outraCaixa = (item, l) => (item.ref?.tamanho ? longe(item.ref, l) > 1
  : Boolean(item.ref?.quantos) && item.ref.quantos !== quantos(l) && !(l.p && l.p === item.ref.produto));

/** O que a pessoa precisa conferir no produto que ficou: o que se supôs do pedido ou o creme no lugar da pomada. */
export const conferir = (item, l) => item.ref.confira ?? (outroJeito(item.ref, l) ? 'forma' : null);

/** Miniatura: na mesma lista há uma com mais que o dobro do conteúdo por quase o mesmo preço. */
function miniatura(l, lista) {
  const t = tamanhoDe(remedioDe(l));
  return !!t && lista.some((o) => {
    const outro = tamanhoDe(remedioDe(o));
    return o.preco <= l.preco * 1.25 && outro?.v > t.v * 2.4 && distancia(t, outro) != null;
  });
}

/** Os candidatos de um item em cada farmácia, o melhor primeiro. Mesmo formato do mercado (src/carrinho.js). */
export function candidatosFarmacia(indice, item, veto = null) {
  const ref = item.ref ?? referencia(indice, item, veto);
  const termos = ref.termos ?? item.termos ?? [];
  const bons = procurar(indice, { ...item, termos }, veto, !!ref.termos).filter(({ l }) => combina(indice, ref, l));
  if (ref.produto != null) {
    // o mesmo código de barras vale mesmo com o nome escrito de outro jeito
    const ja = new Set(bons.map((x) => x.l));
    for (const l of indice.linhas) if (l.p === ref.produto && l.disp && !veto?.has(l.item) && !ja.has(l) && gemeoDe(ref, l)) bons.push({ l, faixa: 1 });
  }
  const porMercado = new Map();
  for (const x of bons) { if (!porMercado.has(x.l.mercado)) porMercado.set(x.l.mercado, []); porMercado.get(x.l.mercado).push(x); }

  const nomes = termos.map((t) => normalizar(separarDose(t).nome || t)).filter(Boolean);
  const gemeo = (l) => gemeoDe(ref, l);
  for (const [m, lista] of porMercado) {
    const melhor = Math.min(...lista.map((x) => x.faixa));
    const linhas = lista.filter((x) => x.faixa === melhor).map((x) => x.l);
    const comum = ref.tamanho ? null : faixaComum(linhas.map((l) => tamanhoDe(remedioDe(l))));
    const comeca = (l) => nomes.some((t) => l.n.startsWith(`${t} `) || l.n === t);
    const nota = ref.tamanho ? (l) => longe(ref, l) : (l) => (comeca(l) ? 0 : 2) + (comum(tamanhoDe(remedioDe(l))) ? 0 : 1);
    linhas.sort((a, b) => gemeo(b) - gemeo(a) || outroJeito(ref, a) - outroJeito(ref, b) || nota(a) - nota(b) || a.preco - b.preco);
    // sem tamanho pedido, a de bolso não passa na frente da normal que custa quase o mesmo
    const topo = linhas.filter((l) => nota(l) === nota(linhas[0]));
    const pequenas = ref.tamanho || gemeo(linhas[0]) ? new Set() : new Set(topo.filter((l) => miniatura(l, topo)));
    porMercado.set(m, [...linhas.filter((l) => !pequenas.has(l)), ...pequenas].slice(0, OLHAR));
  }
  return porMercado;
}

/**
 * Entre a melhor opção de cada farmácia, quais disputam o preço: as da marca pedida, se alguma tiver, as do mesmo jeito
 * (creme, pomada ou gel) e as da caixa mais próxima. Uma caixa com 10 não é "mais barata" que a de 30, nem o protetor de bolso que o de 110 ml.
 */
export function disputam(item, linhas) {
  const marca = normalizar(item.marca || '');
  const daMarca = marca ? linhas.filter((l) => temMarca(l, marca)) : [];
  let x = daMarca.length ? daMarca : linhas;
  const doJeito = item.ref ? x.filter((l) => !outroJeito(item.ref, l)) : x; // a pomada pedida antes do creme mais barato
  if (doJeito.length) x = doJeito;
  if (!item.ref?.tamanho) return x.filter((l) => !miniatura(l, x));
  const melhor = Math.min(...x.map((l) => longe(item.ref, l)));
  return x.filter((l) => longe(item.ref, l) === melhor);
}
