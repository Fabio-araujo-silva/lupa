// Lupa: os dois modos da tela, mercado e farmácia. Lojas, filtros, busca e carrinho de um não se misturam com
// os do outro. Aqui moram o modo atual e as palavras que mudam com ele ("outro mercado", "outra farmácia").

import { guarda } from './util.js';

const CHAVE = 'lupa.modo';

const PALAVRAS = {
  mercado: {
    titulo: (cidade) => `Lupa · ofertas em ${cidade}`,
    loja: 'Mercado',
    campo: 'nescal, proteína mais barata, coisa pra brigadeiro…',
    porUnidade: 'Menor preço por kg/L',
    // o mesmo produto em outra loja
    mesmoProduto: 'O mesmo produto nos outros mercados',
    ninguemMenos: 'Nenhum outro mercado vende o mesmo código de barras por menos',
    menosFora: 'O mesmo código de barras custa menos em outro mercado',
    semPar: (ean) => `Não achei este código de barras (${ean}) nos outros mercados acompanhados.`,
    semCodigo: 'O site não informa o código de barras deste produto, então não dá para casar com os outros mercados.',
    emVarias: (n) => `em ${n} mercados`,
    // listas vazias
    tenteOutra: 'Tente outro mercado ou tire um filtro.',
    visitando: 'A Lupa está visitando os sites dos mercados. As ofertas aparecem aqui conforme chegam; a coleta completa leva cerca de meia hora.',
    // janelinhas da barra
    lojasEm: (cidade) => `Mercados em ${cidade}`,
    umaDeCada: 'O preço muda de loja para loja. A Lupa acompanha uma loja de cada mercado e guarda o histórico de cada uma separado.',
    outraCidade: 'Ao trocar, a Lupa começa a coletar a cidade nova. A primeira coleta leva cerca de meia hora.',
    sites: 'os sites dos mercados',
    // o agente do carrinho
    exemplos: ['Bolo de chocolate pra 8 pessoas', 'Churrasco pra 10', 'Café da manhã da semana', 'Arroz, feijão, café, leite e papel higiênico'],
    pedidoEx: 'Ex.: quero fazer um bolo de chocolate, e preciso de café, leite e papel higiênico',
    pedidoSub: 'Fale ou escreva uma lista, uma receita ou só o que você quer fazer. Eu acho tudo nos mercados da cidade.',
    pesquisas: ['Proteína por kg mais barata', 'Proteína vegetal mais barata', 'Fibra por kg mais barata', 'Arroz mais barato', 'Café em promoção'],
    pesquisaEx: 'Ex.: proteína por kg mais barata da cidade',
    procurandoItens: ['Olhando os preços de hoje…', 'Fazendo a conta de cada item…', 'Comparando os mercados…'],
    comLogin: 'para a IA entender receitas e fazer perguntas.',
    nadaNoPedido: 'Não achei itens de mercado nesse pedido. Tente de outro jeito.',
    onde: {
      um: ['Tudo num mercado só', 'Escolho o mercado em que o carrinho inteiro sai mais barato.'],
      mercado: ['Num mercado que eu escolho', 'Você diz qual; eu acho tudo lá.'],
      qualquer: ['Onde estiver mais barato', 'Cada item no mercado mais barato. Mais economia, mais paradas.'],
    },
    predios: ['#257de0', '#f47230', '#00b894'],
    umSo: 'Um mercado só',
    emCada: 'O pedido inteiro em cada mercado',
    maisCaro: 'o mercado mais caro',
    emNenhum: 'Não achei em nenhum mercado.',
    neste: 'Não achei neste mercado.',
    maisItens: 'Adicionar mais: "e um pacote de café"',
    traduzindo: 'Traduzindo para o nome da gôndola…',
    procurando: (daLoja) => `Procurando nas gôndolas ${daLoja}…`,
    comparando: ['Comparando o preço por quilo e por litro…', 'Conferindo o tamanho das embalagens…'],
  },
  farmacia: {
    titulo: (cidade) => `Lupa · farmácias em ${cidade}`,
    loja: 'Farmácia',
    campo: 'novalgna, whey mais barato, dor de garganta…',
    porUnidade: 'Menor preço por unidade',
    mesmoProduto: 'O mesmo produto nas outras farmácias',
    ninguemMenos: 'Nenhuma outra farmácia vende o mesmo código de barras por menos',
    menosFora: 'O mesmo código de barras custa menos em outra farmácia',
    semPar: (ean) => `Não achei este código de barras (${ean}) nas outras farmácias acompanhadas.`,
    semCodigo: 'Ainda não sei o código de barras deste produto, então não dá para casar com as outras farmácias.',
    emVarias: (n) => `em ${n} farmácias`,
    tenteOutra: 'Tente outra farmácia ou tire um filtro.',
    visitando: 'A Lupa está visitando os sites das farmácias. As ofertas aparecem aqui conforme chegam; a coleta completa leva cerca de meia hora.',
    lojasEm: (cidade) => `Farmácias em ${cidade}`,
    umaDeCada: 'A Lupa acompanha o preço que cada farmácia cobra no site, que pode ser diferente do balcão, e guarda o histórico de cada uma separado.',
    outraCidade: 'Farmácia, por enquanto, só em São Carlos: em outra cidade a Lupa acompanha os mercados. A primeira coleta leva cerca de meia hora.',
    sites: 'os sites das farmácias',
    exemplos: ['Dipirona, vitamina C e band-aid', 'Fralda XG, lenço umedecido e pomada', 'Kit de primeiros socorros', 'Losartana 50mg, 30 comprimidos'],
    pedidoEx: 'Ex.: losartana 50mg, dipirona em gotas, protetor solar e fralda XG',
    pedidoSub: 'Fale ou escreva os remédios, com a dose, e o resto da lista. Eu acho tudo nas farmácias da cidade.',
    pesquisas: ['Proteína por kg mais barata', 'Fralda XG mais barata', 'Protetor solar em promoção', 'Vitamina C mais barata'],
    pesquisaEx: 'Ex.: whey com a proteína mais barata',
    procurandoItens: ['Olhando os preços de hoje…', 'Fazendo a conta de cada item…', 'Comparando as farmácias…'],
    comLogin: 'para a IA entender o pedido e fazer perguntas.',
    nadaNoPedido: 'Não achei itens de farmácia nesse pedido. Tente de outro jeito.',
    onde: {
      um: ['Tudo numa farmácia só', 'Escolho a farmácia em que o carrinho inteiro sai mais barato.'],
      mercado: ['Numa farmácia que eu escolho', 'Você diz qual; eu acho tudo lá.'],
      qualquer: ['Onde estiver mais barato', 'Cada item na farmácia mais barata. Mais economia, mais paradas.'],
    },
    predios: ['#c0189d', '#884400', '#2288ee'],
    umSo: 'Uma farmácia só',
    emCada: 'O pedido inteiro em cada farmácia',
    maisCaro: 'a farmácia mais cara',
    emNenhum: 'Não achei em nenhuma farmácia.',
    neste: 'Não achei nesta farmácia.',
    maisItens: 'Adicionar mais: "e um band-aid"',
    traduzindo: 'Traduzindo para o nome da prateleira…',
    procurando: (daLoja) => `Procurando nas prateleiras ${daLoja}…`,
    comparando: ['Conferindo a dose e a forma…', 'Comparando o preço por comprimido…'],
  },
};

let atual = 'mercado';

export const tipoAtual = () => atual;
export const definirTipo = (tipo) => { atual = Object.hasOwn(PALAVRAS, tipo) ? tipo : 'mercado'; };

/** A palavra (ou frase) de um tipo de loja. As que dependem de algo recebem o valor: dizDe('farmacia', 'emVarias', 3). */
export function dizDe(tipo, chave, ...valores) {
  const v = (PALAVRAS[tipo] ?? PALAVRAS[atual])[chave];
  return typeof v === 'function' ? v(...valores) : v;
}
/** A do modo atual. */
export const diz = (chave, ...valores) => dizDe(atual, chave, ...valores);

// o último modo escolhido volta na próxima visita (só neste navegador)
export const tipoLembrado = () => guarda.ler(CHAVE);
export const lembrarTipo = (tipo) => guarda.gravar(CHAVE, tipo === 'mercado' ? null : tipo);
