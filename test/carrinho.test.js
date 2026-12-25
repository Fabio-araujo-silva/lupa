import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerTamanho, montarCarrinho, preparar, repetirCarrinho, soComoIngrediente, limparItens } from '../src/carrinho.js';
import { pedidoSimples, repartir } from '../src/pedido-simples.js';
import { normalizar } from '../src/texto.js';

let n = 0;
const linha = (mercado, nome, preco, extra = {}) => {
  n++;
  return { fonte: { savegnago: 1, atacadao: 2, tenda: 3 }[mercado], item: n, mercado, n: normalizar(nome), m: normalizar(extra.marca || ''), c: normalizar(extra.c || ''), k: 'x', fina: false, disp: 1, preco, unit: extra.unit ?? null, un: extra.un ?? null, oferta: extra.oferta ? 1 : 0, nome };
};
const contar = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
const indice = (linhas) => ({ linhas, porCategoria: new Map([['x', linhas.length]]), vocab: contar(linhas.flatMap((l) => l.n.split(' '))) });
const nomeDe = (ind, l) => (l.escolha ? ind.linhas.find((x) => x.fonte === l.escolha.fonte && x.item === l.escolha.item).nome : null);
const MERCADOS = ['savegnago', 'atacadao', 'tenda'];

test('tamanho pedido vira número comparável', () => {
  assert.deepEqual(lerTamanho('1kg'), { v: 1, u: 'kg' });
  assert.deepEqual(lerTamanho('500 g'), { v: 0.5, u: 'kg' });
  assert.deepEqual(lerTamanho('2 litros'), { v: 2, u: 'L' });
  assert.deepEqual(lerTamanho('12 unidades'), { v: 12, u: 'un' });
  assert.equal(lerTamanho('tanto faz'), null);
});

test('"ovos" não casa com "macarrão com ovos"', () => {
  assert.equal(soComoIngrediente(normalizar('Macarrão com Ovos Floriani 500g'), ['ovos']), true);
  assert.equal(soComoIngrediente(normalizar('Ovos Brancos Grandes 12 unidades'), ['ovos']), false);
  assert.equal(soComoIngrediente(normalizar('Biscoito Recheado sabor Chocolate'), ['chocolate']), true);
});

const ITENS = [
  { id: 'ovos', titulo: 'Ovos', quantidade: 1, termos: ['ovos'], evitar: [], parecidos: [] },
  { id: 'farinha', titulo: 'Farinha', quantidade: 2, termos: ['farinha de trigo'], evitar: [], parecidos: [] },
];

test('modo "qualquer": cada item onde está mais barato, sem cair no macarrão com ovos', () => {
  const ind = indice([
    linha('savegnago', 'Ovos Brancos 12 unidades', 12),
    linha('atacadao', 'Macarrão com Ovos 500g', 3),
    linha('tenda', 'Ovos Vermelhos 12 unidades', 10),
    linha('savegnago', 'Farinha de Trigo 1kg', 5),
    linha('atacadao', 'Farinha de Trigo 1kg', 4),
  ]);
  const r = montarCarrinho(ind, ITENS, { modo: 'qualquer', mercados: MERCADOS });
  assert.equal(nomeDe(ind, r.linhas[0]), 'Ovos Vermelhos 12 unidades');
  assert.equal(nomeDe(ind, r.linhas[1]), 'Farinha de Trigo 1kg');
  assert.equal(r.total, 10 + 4 * 2);
});

test('modo "qualquer": a marca pedida vem de quem a tem, mesmo com outra mais barata onde ela falta', () => {
  const ind = indice([
    linha('savegnago', 'Achocolatado em Pó Nescau 400g', 9.9, { marca: 'Nescau', unit: 24.75, un: 'kg' }),
    linha('atacadao', 'Achocolatado em Pó Nescau 800g', 17, { marca: 'Nescau', unit: 21.25, un: 'kg' }),
    linha('tenda', 'Achocolatado em Pó Toddy 400g', 7.5, { marca: 'Toddy', unit: 18.75, un: 'kg' }),
  ]);
  const pedir = (extra) => montarCarrinho(ind, [{ id: 'a', titulo: 'Nescau', quantidade: 1, termos: ['achocolatado em pó'], marca: 'Nescau', ...extra }],
    { modo: 'qualquer', mercados: MERCADOS }).linhas[0];
  assert.equal(nomeDe(ind, pedir()), 'Achocolatado em Pó Nescau 400g');
  assert.equal(nomeDe(ind, pedir({ tamanho: '800g' })), 'Achocolatado em Pó Nescau 800g');
  assert.equal(nomeDe(ind, pedir({ marca: 'Ovomaltine' })), 'Achocolatado em Pó Toddy 400g', 'sem a marca na cidade, a mais barata');
  const so = montarCarrinho(ind, [{ id: 'a', titulo: 'Nescau', quantidade: 1, termos: ['achocolatado em pó'], marca: 'Nescau' }], { modo: 'mercado', mercado: 'tenda', mercados: MERCADOS });
  assert.equal(nomeDe(ind, so.linhas[0]), 'Achocolatado em Pó Toddy 400g', 'num mercado só, vale o que há nele');
});

test('com marca pedida, a troca ainda mostra quanto se economiza com outra', () => {
  const ind = indice([
    ...Array.from({ length: 12 }, (_, k) => linha('savegnago', `Leite Condensado Moça Edição ${k} 395g`, 8 + k / 10, { marca: 'Moça' })),
    linha('savegnago', 'Leite Condensado Marca3 395g', 9, { marca: 'Marca3' }), linha('savegnago', 'Leite Condensado Marca4 395g', 7, { marca: 'Marca4' }),
    ...[6.5, 5.9, 6.2].map((preco, k) => linha('tenda', `Leite Condensado Marca${k} 395g`, preco, { marca: `Marca${k}` })),
  ]);
  const [l] = montarCarrinho(ind, [{ id: 'a', titulo: 'Leite Moça', quantidade: 1, termos: ['leite condensado'], marca: 'Moça' }], { modo: 'qualquer', mercados: MERCADOS }).linhas;
  const nomes = l.alternativas.map((escolha) => nomeDe(ind, { escolha }));
  assert.equal(nomeDe(ind, l), 'Leite Condensado Moça Edição 0 395g');
  assert.equal(nomes.length, 8);
  assert.deepEqual(nomes.filter((n) => !n.includes('Moça')), ['Leite Condensado Marca1 395g', 'Leite Condensado Marca2 395g']);
  const [so] = montarCarrinho(ind, [{ id: 'a', titulo: 'Leite Moça', quantidade: 1, termos: ['leite condensado'], marca: 'Moça' }], { modo: 'mercado', mercado: 'savegnago', mercados: MERCADOS }).linhas;
  assert.deepEqual(so.alternativas.map((escolha) => nomeDe(ind, { escolha })).filter((n) => !n.includes('Moça')), ['Leite Condensado Marca4 395g'], 'só o que custa menos, e no mercado escolhido');
});

test('modo "um": o mercado sem a marca pedida não ganha só por vender outra mais barata', () => {
  const ind = indice([
    linha('savegnago', 'Leite Condensado Moça 395g', 8, { marca: 'Moça' }), linha('savegnago', 'Arroz Camil 1kg', 6, { marca: 'Camil' }),
    linha('atacadao', 'Leite Condensado Moça 395g', 8.5, { marca: 'Moça' }), linha('atacadao', 'Arroz Camil 1kg', 5, { marca: 'Camil' }),
    linha('tenda', 'Leite Condensado Marajoara 395g', 4, { marca: 'Marajoara' }), linha('tenda', 'Arroz Camil 1kg', 5.5, { marca: 'Camil' }),
  ]);
  const itens = [{ id: 'm', titulo: 'Leite Moça', quantidade: 1, termos: ['leite condensado'], marca: 'Moça' }, { id: 'a', titulo: 'Arroz', quantidade: 1, termos: ['arroz'], evitar: ['integral'] }];
  const r = montarCarrinho(ind, itens, { modo: 'um', mercados: MERCADOS });
  assert.equal(r.mercado, 'atacadao');
  assert.deepEqual(r.porMercado.map((m) => [m.mercado, m.total, m.outraMarca]), [['savegnago', 14, 0], ['atacadao', 13.5, 0], ['tenda', 9.5, 1]]);
  itens[0].marca = 'Itambé'; // a cidade não tem: nenhum mercado perde por isso
  assert.deepEqual(montarCarrinho(ind, itens, { modo: 'um', mercados: MERCADOS }).porMercado.map((m) => m.outraMarca), [0, 0, 0]);
});

test('modo "um": o mercado que tem tudo e sai mais barato', () => {
  const ind = indice([
    linha('savegnago', 'Ovos Brancos 12 unidades', 13),
    linha('savegnago', 'Farinha de Trigo 1kg', 5),
    linha('tenda', 'Ovos Brancos 12 unidades', 10),
    linha('tenda', 'Farinha de Trigo 1kg', 6),
    linha('atacadao', 'Farinha de Trigo 1kg', 1), // barato, mas não tem ovos
  ]);
  const r = montarCarrinho(ind, ITENS, { modo: 'um', mercados: MERCADOS });
  assert.equal(r.mercado, 'tenda'); // 10 + 12 < 13 + 10; o Atacadão é mais barato mas não tem ovos
  assert.ok(r.linhas.every((l) => l.escolha));
});

test('modo "um" desempata pelo total', () => {
  const ind = indice([
    linha('savegnago', 'Ovos Brancos 12 unidades', 12),
    linha('savegnago', 'Farinha de Trigo 1kg', 5),
    linha('tenda', 'Ovos Brancos 12 unidades', 9),
    linha('tenda', 'Farinha de Trigo 1kg', 6),
  ]);
  const r = montarCarrinho(ind, ITENS, { modo: 'um', mercados: MERCADOS });
  assert.equal(r.mercado, 'tenda');
  assert.equal(r.total, 9 + 12);
});

test('repetir compra: mantém o produto de antes e sugere o mais barato', () => {
  const ind = indice([
    linha('savegnago', 'Peito de Frango Seara 1kg', 12),
    linha('tenda', 'Peito de Frango Sadia 1kg', 5),
  ]);
  const seara = ind.linhas[0];
  const itens = [{ id: 'frango', titulo: 'Peito de frango', quantidade: 1, termos: ['peito de frango'], evitar: [], parecidos: [] }];
  const r = repetirCarrinho(ind, itens, [{ id: 'frango', fonte: seara.fonte, item: seara.item, preco: 10, nome: seara.nome, qtd: 2 }], { modo: 'qualquer', mercados: MERCADOS });
  assert.equal(nomeDe(ind, r.linhas[0]), 'Peito de Frango Seara 1kg');
  assert.equal(r.linhas[0].qtd, 2);
  const tipos = r.mudancas.map((m) => m.tipo);
  assert.ok(tipos.includes('mais-barato'));
  assert.ok(tipos.includes('subiu'));
  assert.equal(r.mudancas[0].tipo, 'mais-barato');
  assert.equal(r.mudancas[0].economia, (12 - 5) * 2);
});

test('troca de carne: "músculo" não traz o desengordurante Mr. Músculo', () => {
  const carne = { c: 'Carnes, Aves e Peixes', marca: 'Tenda' };
  const ind = indice([
    linha('tenda', 'Fraldinha Bovina Resfriada 1kg', 45, carne),
    linha('tenda', 'Músculo Bovino Resfriado Peça 1kg', 30, carne),
    linha('tenda', 'Desengordurante Mr Músculo Cozinha Refil Laranja 400ml', 9.99, { c: 'Limpeza', marca: 'Mr. Músculo' }),
    linha('savegnago', 'Limpador MR. MÚSCULO Banheiro Total Refil 400ml', 9.49, { c: 'Limpeza > Limpadores', marca: 'Mr.Musculo' }),
    linha('tenda', 'Esponja Lagarto Multiuso', 3, { c: 'Limpeza', marca: 'Scotch' }),
    linha('tenda', 'Lagarto Bovino Resfriado 1kg', 38, carne),
  ]);
  const itens = [{ id: 'carne', titulo: 'Carne para churrasco', quantidade: 1, termos: ['fraldinha'], evitar: [], parecidos: ['musculo', 'lagarto'] }];
  const r = montarCarrinho(ind, itens, { modo: 'qualquer', mercados: MERCADOS });
  const nomes = r.linhas[0].alternativas.map((a) => ind.linhas.find((x) => x.fonte === a.fonte && x.item === a.item).nome);
  assert.deepEqual(nomes.sort(), ['Lagarto Bovino Resfriado 1kg', 'Músculo Bovino Resfriado Peça 1kg']);
});

test('o que a IA vetou não é escolhido nem oferecido na troca', () => {
  const ind = indice([
    linha('tenda', 'Picanha Bovina 1,6kg', 99),
    linha('savegnago', 'Macarrão Instantâneo Lámen Cremoso Picanha 88g', 1.99),
    linha('savegnago', 'Picanha Maturatta 1,5kg', 120),
  ]);
  const miojo = ind.linhas[1];
  const itens = [{ id: 'picanha', titulo: 'Picanha', quantidade: 1, termos: ['picanha'], evitar: [], parecidos: [] }];
  const r = montarCarrinho(ind, itens, { modo: 'qualquer', mercados: MERCADOS, veto: new Set([miojo.item]) });
  assert.equal(nomeDe(ind, r.linhas[0]), 'Picanha Bovina 1,6kg');
  assert.ok(!r.linhas[0].alternativas.some((a) => a.item === miojo.item));
  assert.ok(!r.porMercado.find((m) => m.mercado === 'savegnago').faltam); // a Maturatta cobre o Savegnago
});

test('produto escolhido na ficha fica no carrinho, mesmo mais caro; noutro mercado vale o parecido de lá', () => {
  const ind = indice([
    linha('savegnago', 'Picanha Maturatta 1,5kg', 109.9),
    linha('tenda', 'Picanha Bovina 1,6kg', 99),
  ]);
  const maturatta = ind.linhas[0];
  const itens = limparItens([{ id: 'p1', titulo: 'Picanha Maturatta 1,5kg', termos: ['picanha'], fixo: { fonte: maturatta.fonte, item: maturatta.item } }]);
  assert.deepEqual(itens[0].fixo, { fonte: maturatta.fonte, item: maturatta.item, nome: 'Picanha Maturatta 1,5kg' });
  const r = montarCarrinho(ind, itens, { modo: 'qualquer', mercados: MERCADOS });
  assert.equal(nomeDe(ind, r.linhas[0]), 'Picanha Maturatta 1,5kg');
  const noTenda = montarCarrinho(ind, itens, { modo: 'mercado', mercado: 'tenda', mercados: MERCADOS });
  assert.equal(nomeDe(ind, noTenda.linhas[0]), 'Picanha Bovina 1,6kg');
});

test('escolhido a dedo: nos outros mercados vale o mesmo produto ou a mesma comida, no mesmo tamanho', () => {
  const kg = (preco, tam) => ({ unit: preco / tam, un: 'kg', c: 'mercearia' });
  const ind = indice([
    linha('savegnago', 'Feijão preto Vasconcelos 1kg', 5.99, kg(5.99, 1)),
    linha('atacadao', 'Feijão Camil Fradinho 500g', 4.19, kg(4.19, 0.5)),
    linha('atacadao', 'Feijão Preto Camil 500g', 4.49, kg(4.49, 0.5)),
    linha('atacadao', 'Feijão Preto Kicaldo 1kg', 6.99, kg(6.99, 1)),
    linha('atacadao', 'Feijão Preto Camil 1kg', 7.99, kg(7.99, 1)),
    linha('tenda', 'Feijão Carioca Tenda 1kg', 4.99, kg(4.99, 1)),
    linha('tenda', 'Feijão Preto Vasconcelos Tipo 1 1kg', 8.49, kg(8.49, 1)),
    linha('tenda', 'Feijão Preto Tenda 1kg', 6.49, kg(6.49, 1)),
  ]);
  ind.linhas[0].p = ind.linhas[6].p = 77; // o mesmo código de barras no Tenda
  const [vasconcelos] = ind.linhas;
  const itens = limparItens([{ id: 'p1', titulo: vasconcelos.nome, termos: ['feijao preto vasconcelos', 'feijao preto', 'feijao'], fixo: { fonte: vasconcelos.fonte, item: vasconcelos.item } }]);
  const em = (mercado) => montarCarrinho(ind, itens, { modo: 'mercado', mercado, mercados: MERCADOS }).linhas[0];
  assert.equal(nomeDe(ind, em('savegnago')), 'Feijão preto Vasconcelos 1kg');
  assert.equal(nomeDe(ind, em('atacadao')), 'Feijão Preto Kicaldo 1kg');
  assert.equal(nomeDe(ind, em('tenda')), 'Feijão Preto Vasconcelos Tipo 1 1kg');
  // para trocar: primeiro os outros feijões pretos, e depois, como parecido, o fradinho
  const trocas = em('atacadao').alternativas.map((a) => `${a.tipo}: ${ind.linhas.find((l) => l.item === a.item).nome}`);
  assert.deepEqual(trocas, ['mesmo: Feijão Preto Camil 1kg', 'mesmo: Feijão Preto Camil 500g', 'parecido: Feijão Camil Fradinho 500g']);
  // onde só há fradinho, não se põe outro no lugar: a pessoa vê que falta e troca se quiser
  const so = indice([vasconcelos, ind.linhas[1]]);
  const falta = montarCarrinho(so, itens, { modo: 'mercado', mercado: 'atacadao', mercados: MERCADOS }).linhas[0];
  assert.equal(falta.escolha, null);
  assert.equal(falta.alternativas.length, 1);
});

test('escolhido a dedo que não é comida: a mesma marca e o mesmo tamanho primeiro, e o tipo tem de ser o mesmo', () => {
  const de = (c, preco, tam, un = 'L') => ({ unit: preco / tam, un, c });
  const ind = indice([
    linha('savegnago', 'Refrigerante Coca-Cola 2L', 9.99, { ...de('bebidas', 9.99, 2), marca: 'Coca-Cola' }),
    linha('savegnago', 'Papel Higiênico Neve Folha Dupla 12 rolos', 19.9, { ...de('higiene', 19.9, 12, 'un'), marca: 'Neve' }),
    linha('atacadao', 'Refrigerante Guaraná Antarctica 2L', 7.99, de('bebidas', 7.99, 2)),
    linha('atacadao', 'Refrigerante Coca-Cola Zero 2L', 9.49, de('bebidas', 9.49, 2)),
    linha('atacadao', 'Refrigerante Coca-Cola 350ml', 3.49, de('bebidas', 3.49, 0.35)),
    linha('atacadao', 'Coca-Cola Original 2L', 10.49, { ...de('bebidas', 10.49, 2), marca: 'Coca-Cola' }),
    linha('atacadao', 'Papel Toalha Kitchen 2 rolos', 4.99, de('higiene', 4.99, 2, 'un')),
    linha('tenda', 'Refrigerante Guaraná Antarctica 2L', 7.49, de('bebidas', 7.49, 2)),
    linha('tenda', 'Papel Higiênico Personal Folha Simples 12 rolos', 12.9, de('higiene', 12.9, 12, 'un')),
  ]);
  const itens = limparItens(ind.linhas.slice(0, 2).map((l, k) => ({ id: `p${k}`, titulo: l.nome, termos: [l.n.split(' ')[0]], fixo: { fonte: l.fonte, item: l.item } })));
  const em = (mercado) => montarCarrinho(ind, itens, { modo: 'mercado', mercado, mercados: MERCADOS }).linhas.map((l) => nomeDe(ind, l));
  assert.deepEqual(em('atacadao'), ['Coca-Cola Original 2L', null]); // papel toalha não é papel higiênico
  assert.deepEqual(em('tenda'), ['Refrigerante Guaraná Antarctica 2L', 'Papel Higiênico Personal Folha Simples 12 rolos']);
});

test('escolhido a dedo que saiu de linha não fica no carrinho', () => {
  const ind = indice([linha('savegnago', 'Detergente Ypê Coco 500ml', 2.85, { c: 'limpeza', marca: 'Ypê' }), linha('savegnago', 'Detergente Ypê Neutro 500ml', 2.95, { c: 'limpeza', marca: 'Ypê' })]);
  ind.linhas[0].disp = 0;
  const itens = limparItens([{ id: 'd', titulo: 'Detergente Ypê Coco 500ml', termos: ['detergente'], fixo: { fonte: ind.linhas[0].fonte, item: ind.linhas[0].item } }]);
  assert.equal(nomeDe(ind, montarCarrinho(ind, itens, { modo: 'qualquer', mercados: MERCADOS }).linhas[0]), 'Detergente Ypê Neutro 500ml');
});

const doTamanho = (mercado, nome, preco, v, un, extra = {}) => linha(mercado, nome, preco, { unit: preco / v, un, ...extra });

test('tamanho pedido à parte do nome (é assim que a IA devolve) vem antes do preço', () => {
  const arroz = [{ id: 'a', titulo: 'Arroz', quantidade: 1, tamanho: '5kg', termos: ['arroz'], evitar: [], parecidos: [] }];
  // vinte pacotes de 1 kg baratos não podem esconder o de 5 kg
  const ind = indice([
    ...Array.from({ length: 20 }, (_, k) => doTamanho('savegnago', `Arroz Marca${k} 1kg`, 4 + k / 100, 1, 'kg')),
    doTamanho('savegnago', 'Arroz Camil 5kg', 27, 5, 'kg'), doTamanho('atacadao', 'Arroz Solito 5kg', 25, 5, 'kg'), doTamanho('tenda', 'Arroz Select 1kg', 3, 1, 'kg'),
  ]);
  const r = montarCarrinho(ind, arroz, { modo: 'qualquer', mercados: MERCADOS });
  assert.equal(nomeDe(ind, r.linhas[0]), 'Arroz Solito 5kg');
  assert.deepEqual(r.porMercado.map((m) => [m.mercado, m.total, m.outroTamanho]), [['savegnago', 27, 0], ['atacadao', 25, 0], ['tenda', 3, 1]]);
  assert.equal(montarCarrinho(ind, arroz, { modo: 'um', mercados: MERCADOS }).mercado, 'atacadao', 'o Tenda é mais barato porque o pacote é menor');
});

test('escolhido a dedo que saiu do catálogo é procurado pelo nome inteiro, não pelo título cortado', () => {
  const ind = indice([linha('tenda', 'Refrigerante Cola Black Zero Açúcar Pepsi 350ml', 4, { marca: 'Pepsi' }), linha('tenda', 'Refrigerante Cola Pepsi 350ml', 3, { marca: 'Pepsi' })]);
  const it = { id: 'x', titulo: 'Refrigerante Cola Pepsi', quantidade: 1, termos: ['refrigerante cola pepsi'], fixo: { fonte: 9, item: 9 } };
  const com = (nome) => nomeDe(ind, montarCarrinho(ind, limparItens([{ ...it, fixo: { ...it.fixo, nome } }]), { modo: 'qualquer', mercados: MERCADOS }).linhas[0]);
  ind.marcas = new Map([['pepsi', 2]]);
  assert.equal(com('Refrigerante Cola Pepsi Black Sem Açúcar 350ml'), 'Refrigerante Cola Black Zero Açúcar Pepsi 350ml');
  assert.equal(com('Refrigerante Cola Pepsi 350ml'), 'Refrigerante Cola Pepsi 350ml');
});

test('compra guardada antes de o escolhido ter nome: vale o nome que a compra guardou', () => {
  const it = { id: 'a', titulo: 'Macarrão', termos: ['macarrao'], fixo: { fonte: 1, item: 999, nome: 'Macarrão' } };
  const antes = { id: 'a', fonte: 1, item: 999, nome: 'Macarrão Espaguete Renata 500g' };
  const nome = (a) => preparar({ tipo: 'mercado' }, [it], [a])[0].fixo.nome;
  assert.equal(nome(antes), 'Macarrão Espaguete Renata 500g');
  assert.equal(nome({ ...antes, item: 5 }), 'Macarrão', 'a compra era de outro produto');
  assert.equal(nome({ ...antes, nome: undefined }), 'Macarrão');
});

test('repetir num mercado só: o que está à venda em outro não "sumiu"', () => {
  const cafe = linha('savegnago', 'Café Pilão 500g', 20), pao = linha('savegnago', 'Pão de Forma 400g', 8);
  const ind = indice([cafe, pao, linha('tenda', 'Café Caboclo 500g', 15), linha('tenda', 'Pão de Forma Wickbold 400g', 6)]);
  const itens = [{ id: 'c', titulo: 'Café', quantidade: 1, termos: ['cafe'], evitar: [], parecidos: [] }, { id: 'p', titulo: 'Pão de forma', quantidade: 1, termos: ['pao de forma'], evitar: [], parecidos: [] }];
  const levou = [{ id: 'c', fonte: cafe.fonte, item: cafe.item, preco: 20, nome: cafe.nome, qtd: 1 }, { id: 'p', fonte: 1, item: 9999, preco: 8, nome: 'Pão que não existe mais', qtd: 1 }];
  const r = repetirCarrinho(ind, itens, levou, { modo: 'um', mercados: MERCADOS });
  assert.equal(r.mercado, 'tenda');
  assert.deepEqual(r.mudancas.map((m) => [m.id, m.tipo, m.mercado]), [['p', 'sumiu', undefined], ['c', 'outro-mercado', 'tenda']]);
});

test('pedido sem IA: a quantidade sai da frase e o nome do povo vira o do catálogo', () => {
  const [bolacha, leite] = pedidoSimples('2 bolachas, leite').itens;
  assert.deepEqual([bolacha.titulo, bolacha.quantidade, bolacha.termos], ['bolachas', 2, ['biscoito']]);
  assert.deepEqual([leite.quantidade, leite.termos], [1, ['leite']]);
});

test('limpa o que chega da tela', () => {
  const r = limparItens([{ id: 'a', titulo: '  Leite ', quantidade: 500, termos: ['leite integral', ''], marca: '' }, { titulo: 'sem termos' }]);
  assert.equal(r.length, 1);
  assert.equal(r[0].quantidade, 99);
  assert.equal(r[0].titulo, 'Leite');
});

test('a lista vai até 100 itens, e a tela sabe quando passou disso', () => {
  const lista = (n) => Array.from({ length: n }, (_, k) => `bala${k}`).join('\n');
  const cabe = pedidoSimples(lista(100)), passa = pedidoSimples(lista(130));
  assert.deepEqual([cabe.itens.length, cabe.cortado, passa.itens.length, passa.cortado], [100, false, 100, true]);
  assert.equal(limparItens(passa.itens).length, 100);
});

test('lista comprida: a IA lê o começo e o resto é lido item a item, sem perder nenhum', () => {
  const nomes = Array.from({ length: 40 }, (_, k) => `item${k}`);
  const [paraIA, resto] = repartir(nomes.join('\n'));
  assert.deepEqual([paraIA.split(', ').length, resto.split(', ').length], [25, 15]);
  assert.deepEqual([...paraIA.split(', '), ...resto.split(', ')], nomes);
  assert.deepEqual(repartir('leite, pão e ovos'), ['leite, pão e ovos', ''], 'a que cabe vai inteira, do jeito que foi escrita');
  const [curta] = repartir(Array.from({ length: 20 }, () => 'x'.repeat(200)).join('\n'));
  assert.ok(curta.length <= 1500, 'nem passa das letras que ela lê');
});

test('cada mercado diz o preço e se lá é outro tamanho, para as barras seguirem a quantidade', () => {
  const ind = indice([
    doTamanho('savegnago', 'Leite Integral Italac 1L', 4.5, 1, 'L'), doTamanho('tenda', 'Leite Integral Italac 1L', 4.2, 1, 'L'), doTamanho('atacadao', 'Leite Integral Italac 5L', 20, 5, 'L'),
  ]);
  const itens = preparar(ind, limparItens([{ id: 'l', titulo: 'leite 1L', termos: ['leite'], tamanho: '1 L', quantidade: 2 }]));
  const r = montarCarrinho(ind, itens, { modo: 'um', mercados: MERCADOS });
  assert.deepEqual(Object.fromEntries(r.porMercado.map((m) => [m.mercado, m.precos.l])), { tenda: [4.2, 0, 0], savegnago: [4.5, 0, 0], atacadao: [20, 1, 0] });
});
