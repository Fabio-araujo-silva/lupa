// Que comida é cada produto. Os nomes são reais, copiados das lojas de São Carlos (umas vinte comidas não estavam à venda no dia, e o nome é inventado),
// um para cada comida da tabela: assim uma regra nova não pode tomar o lugar de outra sem ninguém ver.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALIMENTOS, alimentoDe, ehComida } from '../src/alimentos.js';
import { extrairGramatura } from '../src/gramatura.js';
import { normalizar } from '../src/texto.js';

/** O id da comida, ou null se a tabela não a conhece. */
function comida(nome, s) {
  const n = normalizar(nome);
  const { un } = extrairGramatura(n);
  return alimentoDe({ n, s, un: un === 'un' ? null : un })?.id ?? null;
}

const REAIS = {
  'suplementos': `
    hipercalorico: Suplemento em Pó Probiótica Massa Nitro Baunilha Refil 2,52kg
    barra-bold-crunch: Barra de Proteína Cookies & Cream Bold Crunch Pacote 60g
    barra-bold-wafer: Barra de Proteína Pistache Bold Tube Pacote 40g
    barra-bold: Barra de Proteína Bold Snacks Doce de Leite 60g
    barra-doctor: Barra de Proteína Max Titanium Doutor Bar Doce de Leite 62g
    barra-max-crisp: Barra Proteica Max Titanium Power Protein Crisp Banoffe 44g
    barra-max: Barra de Proteína Max Titanium Cookies Recheio Cremoso 41g
    barra-integralmedica: Barra de Proteína Protein Crisp Bar Integralmedica Avelã 45g
    barra-charge: Barra Proteica Nutrata Charge Dark 45g
    barra-caramel: Barra de Proteína Nutrata Dark Caramel Protein 45g
    barra-yopro: Barra de Proteína Nutrata Yopro Cappuccino 55g
    barra-nutrata: Barra De Proteína Nutrata Whey Grego Dulce De Leche Havanna 40g
    barra-dux: Barra de Proteína Dux Nutrition Lab Torta de Limão 60g
    barra-probiotica: Barra de Proteína Probiótica Whey Bar Low Carb Chocolate 40g
    barra-3-coracoes: Barra de Proteína 3 Corações Caramelo Salgado - 50g
    barra-best-whey: Barra de Proteína Atlhetica Best Whey Perfetto Morango 12g de Proteína 49g
    barra-nutry: Barra Proteica Nutry Crispy Protein Zero Caramelo 30g
    barra-emana: Barra de Proteína Emana Cacau Crispy 40g
    barra-everlast: Barra de Proteína Everlast Pão de Mel 50g
    barra-absolut: Barra de Proteína Absolut Nutrition Sense Morango com Chantilly 45g
    barra-black-skull: Barra de Proteína Black Skull Whey Bar Gourmet Café 45g
    barra-joy: Barra de Proteína &Joy Banana + Chocolate 48g
    barra-true: Barra de Proteína True Source True Protein Bar Chocolate Meio Amargo 35g
    barra-body-action: Barra de Proteína Body Action Chocolate com Baunilha 55g
    barra-pinati-simple: Barra de Proteína Pinati Simple Whey Pistache com Cobertura de Chocolate Branco 35g
    barra-pinati: Barra de Proteína Pinati Slim Whey Beijinho 35g
    barra-pinati-copo: Tortinha Proteica Pinati Protein Cups Avelã 21g
    wafer-proteico: Wafer Proteico True Source True Crunch Pro Chocolate Branco com Amendoim 25g
    wafer-naked: Wafer Proteico Naked Chocolate Branco Zero Açúcar 26g
    chocolate-proteico: Chocolate Proteico VITAO Soul Pro ao Leite Zero 40g
    barra-proteina: Barra de Proteína Pinati Crispy Whey Macchiato 45g
    hydro-protein: Suplemento Alimentar Hydro Protein Melancia e Limão 500ml
    bebida-emana: Bebida Láctea UHT Caramel Coffee Zero Lactose Protein Emana 250ml
    yopro-recovery: Bebida Láctea UHT Shake Yopro + Recovery Boost Baunilha Zero Lactose 250mL
    piracanjuba-23g: Bebida Láctea Whey Piracanjuba Sem Lactose Cacau 250ml
    danone-proteina: Danone Iogurte Líquido com proteína Morango 220ml
    whey-drink: Whey Drink Max Titanium Morango com Limão 300mL
    nutren-protein-pronto: Bebida Láctea Nutren Protein 15g de proteínas Baunilha 260ml
    ensure-protein-pronto: Suplemento Adulto Ensure Protein Baunilha 220mL
    nutridrink-pronto: Suplemento Nutridrink Protein Chocolate 200mL
    power-whey: Bebida Láctea Cappuccino Power Whey 15g Chocolate 3 Corações 250ml
    bebida-proteica: YoPRO Bebida Láctea UHT Chocolate 15g de proteínas 250ml
    iso-clear: Whey Isolado Max Titanium Iso Clear Abacaxi com Coco 405g
    wheyfit: Suplemento Alimentar Parmalat Wheyfit Baunilha 450g
    just-protein: Suplemento Alimentar Nutren Just Protein Whey Isolado Sem Sabor 280g
    super-whey: Suplemento Alimentar Whey Max Chocolate 900g
    whey-pro: Whey Protein Pro Max Titanium Pó Baunilha 1kg
    whey-one: Whey Protein Concentrado Dark Lab Whey One Chocolate Refil 900g
    whey-tasty: Whey Protein 100% Max Titanium Dr. Peanut Sabor Avelã 900g Pó
    whey-hd-gourmet: Whey Protein HD Gourmet Black Skull Chocolate 900g
    whey-npro: Whey Protein Nutrata NPro 100% Whey Morango 900g
    whey-mu: Whey Concentrado +Mu Sabor Cookies 31g
    best-whey: Blend de Proteínas Atlhetica Best Whey Dadinho Sachê 40g
    fresh-whey: Fresh Whey Dux Nutrition Lab Chocolate e Avelã 900g
    cleanpro: Whey Protein Integralmedica Nutrify Zero Lactose CleanPro Baunilha 450g
    colflex-whey: Whey Protein Colflex 20g de Proteína Sabor Chocolate Caixa com 10 Sachês de 28,5g Cada
    bold-whey: Suplemento Proteico Bold Whey Mousse de Morango 30g em Pó
    essential-immuno: Whey Protein Immuno Whey Pro-Glutathione Essential Nutrition Chocolate 465g
    essential-cacao: Whey Protein Essential Nutrition Cacao 15 Doses 420g
    essential-baunilha: Whey Protein Essential Nutrition Baunilha 375g
    whey-isolado: Whey Protein Isolado Integralmédica Iso Triple Zero Chocolate 900g
    whey-concentrado: Whey Protein Integralmedica 100% Pure Chocolate 907g
    whey-concentrado-outros: Whey Protein Concentrado Growth Baunilha 1kg
    whey-outros: Whey Protein Growth Morango 900g
    nutren-kids: Alimento Nutren Kids Nestlé Chocolate 350g
    nutren-senior: Complemento Alimentar Nutren Senior Chocolate 740g
    nutren-protein: Suplemento Alimentar Nutren Protein Baunilha 400g
    nutren-active: Complemento Alimentar Nutren Active Baunilha 400g
    nutren-mulher: Complemento Alimentar Nutren Mulher Dark Chocolate 400g
    nutren-control: Complemento Alimentar Nutren Control Sabor Baunilha 740g
    nutren-fortify: Complemento Alimentar Nutren Fortify Sem Sabor 360g
    sustagen-kids: Complemento Alimentar Sustagen Kids Sabor Chocolate 350g
    sustagen-senior: Sustagen Senior Complemento Alimentar 50+ Sem Sabor Lata 370g
    sustagen-fit: Sustagen Fit Protein Baunilha 450g
    sustagen: Complemento Alimentar Sustagen Baunilha Adultos+ 400g
    ensure: Suplemento Adulto Ensure Pó Sabor Baunilha 400g
    nutridrink-senior: Suplemento Alimentar Nutridrink Protein Senior Chocolate 750g
    nutridrink-protein: Suplemento Danone Nutridrink Protein Pó sem Sabor 350g
    suprasenior: Suplemento Alimentar Proteico Supravit Nutri Diabetics Baunilha Suprasenior 400g
    nutren-senior-pronto: Complemento Alimentar Nutren Senior Chocolate Zero Lactose 200ml
    nutren-control-pronto: Bebida Nutricional Nutren Control Café com Leite 200mL
    ensure-pronto: Ensure Plus Advance 220ml Sabor Baunilha
    albumina: Albumina Naturovos Natural 500g
    caseina: Caseína Micelar Probiótica Chocolate 900g
  `,
  'leite e derivados': `
    leite-proteico: Leite UHT 10g Proteina Italac Semidesnatado Zero Lactose 1L
    creme-ricota-light: Creme Queijo Ricota Tirolez 200g Light
    creme-ricota: Creme de Ricota Original Tirolez 200g
    parmalat-fit-liquido: Iogurte Líquido 10G Protein Parmalat Fit Morango 850g
    parmalat-fit: Iogurte 10G Proteínas Parmalat Fit Tradicional 120g
    vigor-protein: Iogurte Grego Vigor Protein Cappuccino 100g
    yopro: Iogurte YoPRO Pouch Morango 15g de proteínas 160g
    iogurte-proteico: Iogurte Verde Campo Natural Whey 250g 21g Prot Coco
    trio-whey: Leite Fermentado Frutap Trio Whey Zero 160g
    composto-molico: Leite em pó Molico Fibras Lata 260g
    composto-ninho: Leite em Pó Zero Lactose Nestlé 380g Lata Fortificado
    leite-po-semi: Leite em Pó Semidesnatado Ninho Adulto 350g
    leite-po-desnatado: Leite em Pó Itambé Zero Lactose Desnatado 300g
    leite-po: Leite em Pó Ninho Integral Instantâneo 380g
    composto-lacteo: Composto Lácteo Nestonutri 1 a 3 Anos 800g
    leite-fermentado: Leite Fermentado Desnatado Light Yakult 40 6x80g
    leite-desnatado: Leite Longa Vida Nilza com Tampa Desnatado 1l
    leite: Leite Longa Vida Bulnez Integral com Tampa 1L
    skyr: Iogurte Skyr Verde Campo Natural 160g
    grego-vigor-zero: Iogurte Grego Vigor Zero Flocos 90g
    grego-vigor: Iogurte Grego Calda Banoffee Vigor 90g
    iogurte-grego: Iogurte Grego Carolina Tradicional 450g
    iogurte-natural: Iogurte Natural Desnatado Batavo 170g
    iogurte: Iogurte Líquido Zero Frutap Ameixa - 850g
    petit-suisse: Danoninho Petit Suisse Morango 480g 12 unidades
    cream-cheese: Cream Cheese Bisnaga Sulminas 1,2Kg
    requeijao-pro: Requeijão Tirolez Pro+ 180g
    requeijao-tirolez: Requeijao Tirolez 200g Crem Light
    requeijao: Requeijãp Catupiry 250g 4 Queijos
    cottage: Queijo Cottage Tirolez 200g
    ricota: Ricota Fresca Tirolez 250g
    queijo-processado: Queijo Processado Cheddar Polenghi 2,27kg
    queijo-ralado: Queijo Ralado Teixeira 40g
    parmesao: Queijo Parmesão Scala Fracionado 180g
    coalho: Queijo Coalho Espeto Frimesa 380g
    provolone: Queijo Provolone Pedaço Tirolez 360g
    gouda: Queijo Gouda Nacon Fracionado 150g
    gorgonzola: Queijo Azul Pedaço Tirolez 200g
    camembert: Queijo Brie Vigor forma menor kg
    emmental: Queijo Gruyère Fracionado Quatá 170g
    minas-frescal: Queijo Minas Frescal Pedaço Comevap 350g
    minas-meia-cura: Queijo Minas Meia Cura Pedaço Scala 500g
    minas-padrao: Queijo Minas Padrão Pedaço Frimesa 500g
    bufala-bom-destino: Queijo Muçarela Búfala Bom Destino 160g Bola Cereja
    mussarela-bufala: Queijo Muçarela de Búfala Levitare 200g
    mussarela: Queijo Mussarela Monte Castelo 0.5 Kg
    queijo-prato: Queijo Prato Ipanema Fatiado 200g
  `,
  'grãos': `
    pts: Proteína de Soja Texturizada para Carne Camil 400g
    soja: Soja Grao Siamar 500g
    soja-po: Leite de Soja em Pó Natu's 500g
    farinha-soja: Farinha de Soja Mais Vita 400g
    tofu: Tofu Orgânico Ecobras 250g
    feijoada: Feijoada Bordon 830g
    feijao-vapza: Feijão Carioca Vapza 200g
    feijao-pronto: Feijão Pronto Branco Camil 247g TP
    feijao-preto: Feijão preto Vasconcelos 1kg
    feijao-carioca: Feijão Carioca Tipo 1 Máximo 1kg
    feijao-fradinho: Feijão Fradinho Camil Tipo 1 2kg
    feijao-rajado: Feijão Rajado Kicaldo Tipo 1 1kg
    feijao-branco: Feijão Branco Broto Legal 500g
    feijao-outros: Feijão Bolinha Broto Legal 500g
    lentilha-pronta: Lentilha Vapza 250g
    lentilha: Lentilha Kisabor 400g
    grao-de-bico-pronto: Grão Bico Salsaretti 170g Lata
    grao-de-bico: Grão-de-Bico Kicaldo 500g
    ervilha-seca: Ervilha Da Terrinha Partida 350g
    ervilha-congelada: Ervilha Congelada De Marchi 1,02kg
    ervilha-lata: Ervilha Sachê Fugini 170g
    tremoco: Tremoço em Conserva La Violetera 300g
  `,
  'castanhas e sementes': `
    pasta-dr-peanut: Pasta de Amendoim Dr. Peanut Cookies 250g
    pasta-amendoim: Pasta de Amendoim Natural Life 450G Whey Protein Sem Glúten
    pacoca: Paçoca Rolha Paçoquita - Maçã Amor 120g
    amendoim-coberto: Amendoim Crocante Sabor Cebola e Salsa 150g
    amendoim-casca: Amendoim Crock Gold Torrado Com Casca 1Kg
    amendoim-torrado: Amendoim Frito com Pele Amendupã 50g Vegano
    amendoim-cru: Amendoim Branco Siamar 400g
    amendoim-sabor: Amendoim Sta Helena Sabor Buffalo Wings 90g
    ovinhos-amendoim: Ovinhos De Amendoim Elma Chips 235G
    castanha-para-casca: Castanha do Pará com Casca 100g
    castanha-para: Castanha Pará Raiz Do Bem140G Sem Casca
    castanha-caju: Castanha de Caju Tradicional Dunorte 30g Vegano
    amendoa: Amêndoa La Violetera Sem casca 150g
    nozes: Nozes Raiz do Bem Sem Casca 100g
    chia: Semente Chia Kodilar 100g
    linhaca: Semente Linhaca Siamar 150g Triturada
    gergelim: Semente de Gergelim PQ 500g
    girassol: Semente de Girassol sem Casca Siamar 200g
    abobora-semente: Semente de Abóbora sem Casca 150g
  `,
  'cereais e raízes': `
    massa-lasanha: Massa Lasanha Dona Benta Ovos 200g
    pao-proteico: Pão Pullman Vital Sabor + Proteínas 370g
    pao-integral: Pão de Forma Wickbold Integral 450g
    pao-frances: Pão Francês 500g
    pao: Pão de Forma Artesano Pullman 500g
    torrada: Torrada Tradicional Bauducco 142g
    batata-doce: Batata Doce Roxa Bandeja 900g
    batata: Batata Primeira 1,4kg
    mandioca: Mandioca Descascada 1kg
    mandioquinha: Mandioquinha Bandeja 400g
    inhame: Inhame Bandeja 750g
    cenoura: Cenoura Bandeja 500g
    beterraba: Beterraba Saco 1Kg
    macarrao-lentilha: Macarrão de Lentilha Fit Food Fusilli 200g
    macarrao-grao-de-bico: Macarrão de Grão Bico Sem Glúten Fit Food Penne 200g
    macarrao: Macarrão Ovos Renata 500g Pene Tricolori
    aveia: Aveia Jasmine 400g Flocos Finos
    quinoa: Quinoa em Grãos Jasmine 200g
    farinha-integral: Farinha de Trigo Venturelli Integral 1kg
    farinha-trigo: Farinha de Trigo Venturelli Pizza 5kg
    farinha-lactea: Farinha Láctea NESTLÉ Tradicional 600g
    farinha-rosca: Farinha de Rosca Yoki 500g
    farinha-mandioca: Farinha Mand Deusa 250g Biju Picanha
    farinha-milho: Farinha de Milho Campo Belo 1kg
    fuba: Fubá Mimoso Kisabor 1kg
    arroz-integral: Arroz Orgânico Tio Joao 1kg Integral
    arroz: Arroz Parboilizado Prato Fino 5kg
    canjica: Canjica Branca Select 500g
    acucar: Açúcar DaColônia Mascavo 500g
    oleo: Óleo de Girassol Liza 900ml
    azeite: Azeite de Oliva Andorinha Extra Virgem 500ml
  `,
  'ovos': `
    ovo-codorna-conserva: Ovos de Codorna em Conserva Corbalan 1,5Kg
    ovo-codorna: Ovos de Codorna 30 Unidades
    ovo: Ovo Branco Mantiqueira Com 30 Médio PVC
  `,
  'peixes': `
    pate-atum: Pate Gomes Da Costa 150g Atum Azeitona
    file-atum-lata: Filés de Atum Gomes Da Costa 125g Azeite Oliva
    atum-ralado-tomate: Atum Gomes Da Costa Ralado em Molho De Tomate 170g
    atum-ralado-natural: Atum Ralado Natural Pescador 140g
    atum-ralado: Atum Ralado em Óleo Select 140g
    atum-natural: Atum Sólido Ao Natural Coqueiro 170g
    atum-lata: Atum Sólido Robinson Crusoe Óleo 120g
    sardinha-ralada: Sardinha Ralada em Óleo 88 110g
    sardinha-file-lata: Filé de Sardinha Gomes da Costa Molho de Tomate 85g
    sardinha-tomate: Sardinha 88 Tomate - Abre Fácil 75g
    sardinha-lata: Sardinha 88 Óleo - Abre Fácil 75g
    peixe-empanado: Filé de tilápia empanada Seara Pescados 400g
    camarao-casca: Camarão Sem Cabeça Congelado 50/80 Qualimar 300g
    camarao-cozido: Camarão Cozido 50/80 Qualimar Congelado 300g
    camarao: Camarão descascado 30/50 Seara Pescados 400g
    bacalhau-posta: Bacalhau Gadus Morhua com Pele Porto 2,4kg
    bacalhau: Bacalhau Desfiado Riberalves 400g
    tilapia-costela: Peixe Costela Tilápia Copacol 600g
    tilapia-posta: Postas de Tilápia Congelada Aurora 800g
    tilapia: Filé de tilápia Seara Pescados 600g
    merluza: Filé de Merluza Congelado Bom Peixe 1Kg
    panga: Filé de Peixe Panga Congelado Costa Sul 500g
    polaca-salgada: Peixe Salgado Polaca Do Alasca Pul 400g
    polaca: Filé Peixe Polaca Mar E Rio Sem Pele Congelado 800g
    saithe-posta: Posta de Peixe Congelado Saithe Caxamar - 800g
    saithe: Peixe Saithe Riberalves Lombo 800g
    mapara: Filé Mapara Sem Pele Bom Peixe Congelado 500 g
    pescada-espalmada: Peixe Congelado Pescada Espalmada Costa Sul 800g
    pescada: Filé de Pescada Congelado Costa Sul 500g
    cacao-peixe: Cação em Pedaços Congelado Karams Mar 500g
    salmao: Peixe Salmão Bom Peixe Filé 300g
    sardinha-file: Sardinha File Congelado Costa Sul 800g
    sardinha-limpa: Peixe Congelado Sardinha Espalmado Inteiro Oceani 800g
    sardinha: Sardinha Inteira Congelada Costa Sul 800g
    manjuba: Peixe Manjuba Bom Peixe Inteira Congelada Pacote 500g
    kani: Kani Kama Congelado Costa Sul 200g
  `,
  'embutidos e congelados': `
    steak: Steak tradicional Seara 100g
    empanado-osso: Coxinha da Asa Tradicional Empanado Crocante Seara 400g
    empanado-recheado: Empanado Peito Frango Recheado Presunto Queijo Seara 110g
    nugget: Empanado Chicken Crispy provolone Seara 300g
    almondega: Almôndega Bovina Congelada Brasil Burger 1kg
    kibe: Mini Kibe Congelado Select 1kg
    hamburguer: Hambúrguer Perdigão Nabrasa Linguiça Suína 150g
    paio: Linguiça Paio Aurora Pacote 2,5kg
    linguica-frango: Linguiça Frango Congelada Aurora Pacote 5kg
    calabresa: Linguiça Calabresa Defumada Aurora 400g
    linguica: Linguiça Toscana Perdigão Na Brasa 500g
    salsicha-lata: Salsicha Viena Anglo 180g Lata
    salsicha: Salsicha Hot Dog Nobre 2,5kg
    bacon: Bacon em fatias 250g Perdigão
    presunto: Presunto cozido fatiado Perdigão 200g
    apresuntado: Apresuntado Frimesa Fatiado 200g
    mortadela: Mortadela Sadilar Familiar 1kg
    salame: Salame Sweet Chili Salamito Sadia 36g
    copa: Copa Speciale Sadia 675g
    pate: Patê de Presunto Sadia 100g
    peito-peru: Peito de Peru Defumado Fatiado Sadia 200g
    fiambre: Fiambre Bovino Kitut 320g
    lombo-cozido: Embutido Lombo Cozido Levíssimo Seara 210g
  `,
  'aves': `
    frango-desfiado: Frango Desfiado Temperado Cozido Sadia 400G
    ave-sem-osso: Chester Temperado Desossado Perdigão 2.3kg (Aprox.)
    chester-assa-facil: Ave Chester Assa Fácil 3,5 Kg Perdigão
    ave-natalina: Ave Blesser Preparo Fácil Aurora 3.6kg (Aprox.)
    peru: Peru Temperado Sadia 4.0kg (Aprox.)
    coracao-frango: Coração Frango Sadia 1kg Bandeja
    moela: Moela Frango Perdigão Congelada 1Kg
    figado-frango: Fígado de Frango Congelado Perdigão 1kg
    pe-frango: Pé de Frango Resfriado 2kg
    frango-moido: Filé de Peito de Frango Moído Congelado Copacol 400 g
    sobrecoxa-sem-osso: File de Coxa e Sobrecoxa de Frango Congelada 1,5kg
    coxinha-asa: Coxinha da Asa Temperada Suculentíssimo Seara 1kg
    meio-asa: Meio da Asa de Frango Congelada Aurora 1kg
    asa: Asa de Frango Resfriada bandeja 600g
    passarinho: Frango à Passarinho Congelado Aurora 1kg
    coxa-sobrecoxa: Coxa Sobrecoxa Frango Copacol Congelada Com Osso 1kg
    sobrecoxa: Sobrecoxa congelada bandeja Seara 1kg
    coxa: Coxa de frango congelada Sadia 1kg
    peito-frango: Filé de Peito de Frango Congelado Aurora 1kg
    peito-com-osso: Peito de Frango com osso resfriado bandeja 600g
    galinha: Galinha Congelada 3,38kg Big Frango
    frango-inteiro: Frango inteiro caipira Nhô Bento Seara 2,2kg
  `,
  'carne bovina e de cordeiro': `
    cordeiro-costela: Costela de Cordeiro Congelado 1,93kg
    cordeiro-paleta: Paleta de Cordeiro Congelado 1,93kg
    cordeiro-pernil: Pernil de Cordeiro Congelado 2,48kg
    charque: Jerked Beef Friboi Traseiro 400g
    figado: Fígado Bovino Congelado Kg
    bucho: Carne Bovina Resfriada Bucho em Tiras Bandeja 400g
    lingua: Língua Bovina Congelada 1,5kg
    rabo: Carne Bovina Resfriada Rabo Bandeja 600g
    ossobuco: Ossobuco Bovino Resfriado 1kg
    chuleta: Tibone Bovino Congelado Bassi Sadia 650g
    prime-rib: Prime Ribs Bovino Bassi Sadia 800g
    costela-janela: Costela Bovina Congelada Janela 6,5kg
    costela: Costela Bovina Costela Ripa 900g
    patinho: Patinho bovino em Bifes Resfriado bandeja 400g
    acem-moido: Acém bovino moído resfriado Oranges bandeja 500g
    coxao-mole: Capa de Coxão Mole Bovino 2,2kg
    carne-moida: Carne Moída Bovina Congelada Chuletão 1kg
    acem: Acém Bovino Resfriado Pedaço 1kg
    coxao-duro: Coxão Duro Para Bife Role 500g Bandeja
    lagarto: Lagarto Bovino 2,800kg Peca Vacuo
    musculo: Músculo Traseiro Cubo 500g Bandeja
    cupim: Cupim Pedaço 600g Bandeja
    fraldinha: Fraldinha Grill Pul 1,400kg Peca Vacuo
    maminha: Maminha Grill Pul 1,600kg Peca Vacuo
    picanha: Picanha Pul Selection 1,6kg peça vácuo
    alcatra: Miolo da Alcatra Bovina Resfriado em Bifes bandeja 400g
    aranha: Aranha Bovina Peça 1,8kg
    cordao-mignon: Cordão de Filé Mignon Bovino 1,2kg
    mignon: Filé Mignon 2,096Kg Peça Vácuo
    capa-file: Capa de Filé Bovino 1,8kg
    contra-file: Contra Filé Maturatta 1,400kg Peça Vácuo
    paleta: Maça Da Paleta Sem Osso Bife 500g Bandeja
    peito-bovino: Peito Bovino Resfriado 1kg
  `,
  'porco': `
    carne-desfiada: Carne Seca Desfiada Vapza 400g
    jerked-suino: Jerked suíno Seara 400g
    suina-moida: Carne Suína Moída Congelada Pamplona 500g
    pe-suino: Pé Suíno Salgado Vog 500g
    orelha-suina: Orelha Suína Salgada Vog 500g
    rabo-suino: Rabo Suíno Salgado Vog 500g
    joelho-suino: Joelho Suíno Congelado 1kg
    barriga-suina: Panceta Suína Resfriada Pamplona temperada 1,1kg
    costela-suina-temperada: Costela suína salgada Prieto 400g
    costela-suina: Costelinha Suína Resfriado 500g
    bisteca: Bisteca Suína Congelada 700g Bandeja
    tender: Tender Bolinha 1,200Kg Sadia
    lombo-salgado: Lombo Suíno Salgado Vog 500g
    pernil-salgado: Pernil Suíno salgado 400g
    pernil-temperado: Pernil Sem Osso Frimesa Congelado Temperado 1,900kg
    pernil-sem-osso: Pernil Suíno Sem Osso Resfriado 500g
    pernil-osso-temperado: Pernil Temperado c/ Osso Aurora 6.5kg (Aprox.)
    pernil: Pernil Suíno com Osso 1,300Kg Congelado
    copa-lombo: Sobrepaleta Suína Resfriada Pamplona temperada 1,1kg
    paleta-suina-sem-osso: Paleta Suína Sem Osso Resfriado 500g
    paleta-suina: Paleta Suína Com Osso Resfriado 500g
    lombo-temperado: Lombo suíno Resfriado Pamplona temperado 1,01kg
    lombo: Lombo Suíno Seara 1,100g Congelado
    mignon-suino: Filé Mignon Suíno Resfriado Pamplona Temperado 1,1kg
    recorte-suino: Recorte Suíno Congelado Nobre 2kg
    suino-outros: Picanha suína porcionada Seara
  `,
};
const lista = Object.entries(REAIS).flatMap(([secao, linhas]) => linhas.trim().split('\n').map((x) => [secao, ...x.trim().split(/: (.*)/)]));

for (const secao of Object.keys(REAIS)) {
  test(`cada produto na sua comida: ${secao}`, () => {
    for (const [s, id, nome] of lista) if (s === secao) assert.equal(comida(nome), id, nome);
  });
}

test('toda comida da tabela tem um exemplo aqui, e um só id', () => {
  const comExemplo = new Set(lista.map(([, id]) => id));
  assert.deepEqual([...new Set(ALIMENTOS.map((a) => a.id))].filter((id) => !comExemplo.has(id)), []);
  assert.equal(comExemplo.size, lista.length);
});

test('o que parece comida da tabela, mas não é', () => {
  const FORA = `
    Torta de Frango com Catupiry Sadia 500g
    Pão de Queijo Congelado Forno de Minas 400g
    Pão de Alho Tradicional Santa Massa 300g
    Pão de Forma Schar Sem Glúten Sem Lactose 200g
    Torrada Schar 87g Sem Glúten Clássica
    Caldo de Galinha Knorr 57g
    Tempero para Carne Kitano 60g
    Macarrão Instantâneo Nissin Galinha Caipira 85g
    Molho de Tomate com Carne Moída Quero 300g
    Salgadinho de Bacon Torcida 70g
    Batata Palha Yoki 105g
    Batata Pré Frita Congelada McCain 1,5kg
    Biscoito de Arroz Integral Camil 150g
    Bebida de Arroz Jasmine 1L
    Arroz Doce Pronto Ferla 200g
    Leite de Coco Sococo 200ml
    Leite Condensado Moça 395g
    Doce de Leite Aviação 400g
    Chocolate ao Leite Lacta 80g
    Sorvete de Iogurte Kibon 1,5L
    Colágeno Hidrolisado Sanavita 300g
    Creatina Monohidratada Max Titanium 300g
    Fórmula Infantil Aptamil 1 800g
    Papinha Nestlé Carne com Legumes 115g
    Ração para Cães Pedigree Carne 10kg
    Petisco para Gatos Friskies Sabor Salmão 40g
    Shampoo Ovo e Mel Skala 325ml
    Sabonete Leite e Aveia Nivea 85g
    Óleo Corporal de Amêndoas Paixão 200ml
    Hambúrguer Vegetal Futuro Burger 230g
    Prato Pronto Sadia Strogonoff de Frango 350g
    Kit Churrasco Linguiça e Picanha 2kg
  `.trim().split('\n').map((x) => x.trim());
  for (const nome of FORA) assert.equal(comida(nome), null, nome);
});

test('o setor da loja: ração e limpeza nunca são comida, e carne crua fica no açougue ou nos frios', () => {
  assert.equal(comida('Peito de Frango 1kg', 'pet'), null);
  assert.equal(comida('Aveia 200g', 'limpeza'), null);
  assert.equal(comida('Filé de Peito de Frango 1kg', 'carnes'), 'peito-frango');
  assert.equal(comida('Peito de Frango 1kg', 'carnes'), 'peito-com-osso', 'sem dizer que é filé, conta com o osso');
  assert.equal(comida('Peito de Frango 1kg', 'mercearia'), null, 'na mercearia é tempero, caldo ou sopa');
  // o Tenda põe muita comida no setor errado
  assert.equal(comida('Ovos de Codorna 30 Unidades', 'higiene'), 'ovo-codorna');
  assert.equal(comida('Mandioca Descascada 1kg', 'higiene'), 'mandioca');
});

test('a mandioca descascada vai inteira para a panela; a com casca, não', () => {
  const parte = (nome) => { const n = normalizar(nome); return alimentoDe({ n, un: 'g' }).com; };
  assert.equal(parte('Mandioca Descascada 1kg'), 1);
  assert.equal(parte('Mandioca 1kg'), 0.8);
});

test('os números da tabela fecham', () => {
  for (const a of ALIMENTOS) {
    const quem = `${a.id}: ${JSON.stringify([a.kcal, a.proteina, a.carboidrato, a.gordura, a.fibra])}`;
    assert.ok(a.proteina >= 0 && a.proteina <= 90, quem);
    assert.ok(a.com > 0 && a.com <= 1, quem);
    for (const k of ['kcal', 'carboidrato', 'gordura', 'fibra']) assert.ok(a[k] === null || (a[k] >= 0 && Number.isFinite(a[k])), `${k} de ${quem}`);
    // 4 kcal por grama de proteína e de carboidrato, 9 de gordura; a fibra conta pela metade
    if ([a.kcal, a.carboidrato, a.gordura].some((v) => v === null)) continue;
    const alto = 4 * a.proteina + 4 * a.carboidrato + 9 * a.gordura;
    const baixo = alto - 2 * (a.fibra ?? 0);
    assert.ok(a.kcal >= baixo * 0.8 - 5 && a.kcal <= alto * 1.2 + 5, `${quem} dá de ${Math.round(baixo)} a ${Math.round(alto)} kcal`);
  }
});

test('a palavra que é nome de comida, e a que é só detalhe', () => {
  for (const w of ['frango', 'queijo', 'ovo', 'feijao', 'whey', 'leite', 'atum', 'soja']) assert.ok(ehComida(w), w);
  for (const w of ['isolado', 'barato', 'tenda', 'grande', 'nissei']) assert.ok(!ehComida(w), w);
});
