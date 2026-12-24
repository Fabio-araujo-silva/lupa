// Que comida é cada produto, e quanto ela tem de proteína, fibra, carboidrato e caloria. É o que deixa a Lupa
// dizer "R$ 45 por quilo de proteína", que não é o preço do quilo da comida.
//
// Os valores são por 100 g (ou 100 ml) da parte que se come: da TACO (4ª edição, UNICAMP) quando ela tem o
// alimento, senão da USDA, senão do rótulo mais comum no Brasil. Entre duas fontes, fica a menor.
// `com` é a parte que se come: o osso, a casca e o óleo da lata vão no peso e no preço, mas não são comida.
//
// A ordem importa: vale a primeira regra que casa, então o específico vem antes do geral, e o `fora` diz que o
// produto não é o que parece ("Torta de Frango" não é frango).

import { normalizar } from './texto.js';

const REGRAS = [];

/**
 * @param id      apelido do alimento
 * @param nome    como a tela mostra
 * @param valores "kcal proteína carboidrato gordura fibra"; "-" é "a fonte não diz"
 * @param chave   palavras do nome do produto: sem uma delas a regra nem é testada
 * @param se      expressão que o nome tem de casar (nome sem acento, em minúsculas)
 * @param o.nao     e a que ele não pode casar
 * @param o.com     fração que se come
 * @param o.grupo   os que são a mesma coisa para quem compra (todo whey é "whey")
 * @param o.un      'g' ou 'ml': só embalagem medida assim
 * @param o.setor   setores do mercado em que a regra vale
 * @param o.especial 'ovo' | 'lata' | 'declara': quem conta os gramas é outra função (src/nutrientes.js)
 * @param o.fraca   proteína incompleta (pele, colágeno)
 * @param o.fonte   de onde vêm os números, se não for a TACO
 */
function a(id, nome, valores, chave, se, o = {}) {
  const [kcal, proteina, carboidrato, gordura, fibra] = valores.split(' ').map((v) => (v === '-' ? null : Number(v)));
  REGRAS.push({ id, nome, classe, kcal, proteina, carboidrato, gordura, fibra, chave: chave.split(' '), se, com: 1, grupo: id, fonte: 'TACO', ...o });
}
/** Daqui para baixo, quem casar com isto não é comida desta tabela. */
const fora = (chave, se, o = {}) => REGRAS.push({ id: null, chave: chave.split(' '), se, ...o });
let classe = null; // a prateleira das próximas regras: é o que "proteína de frango" procura

const ROTULO = { fonte: 'rótulo' };
const USDA = { fonte: 'USDA' };

fora('kit combo cesta', /\b(?:kit|combo|cesta)\b/);
fora('racao caes cao gatos gato cachorro cachorros filhotes', /\b(?:racao|caes|cao|(?<!lingua de )gatos?|cachorros?|filhotes)\b/);
fora('hidratante desodorante desod shampoo condicionador sabonete locao capilar cabelo cabelos corporal esmalte', /\b(?:hidratante|desodorante|desod|shampoo|condicionador|sabonete|locao|capilar|cabelos?|corporal|esmalte)\b/);
fora('vegetal vegano vegana incrivel', /\b(?:frango|carne|linguica|kibe|empanado|tiras|hamburguer|burger)\b.*\b(?:vegetal|vegan[oa]|futuro|incrivel)\b|\b(?:vegetal|vegan[oa]|incrivel)\b.*\b(?:frango|carne|linguica|burger)\b/);
fora('prato pure bowls menu marmita', /^prato pronto|\bpure de\b|hot bowls|meu menu|\bmarmita\b/);

// ---------- suplementos ----------
classe = 'suplemento';

// colágeno é proteína no rótulo, mas incompleta, e subiria ao topo; e creatina não é proteína
fora('colageno collagen verisol dermup carnibol semavy equaliv', /\b(?:colageno|collagen|verisol|dermup|carnibol|semavy)\b|body protein/, { nao: /nutren protein|\bbarra\b/ });
fora('creatina creatine bcaa glutamina capsulas comprimidos gomas gummy gummies multivitaminico vitamina', /\b(?:creatin[ae]|bcaa|glutamina|capsulas?|comprimidos?|gomas?|gummy|gummies|multivitaminico)\b/, { nao: /\bbar(?:ra)?\b/ });
fora('formula infantil lactentes aptamil aptanutri milnutri fortini papinha mucilon', /formula (?:infantil|para nutricao|nutricional|pediatrica)|lactentes|aptamil|aptanutri|milnutri|fortini|papinha|mucilon|neslac|nestonutri|\bfases\b|nutriadvance/);

a('hipercalorico', 'Hipercalórico', '387 10.6 84.4 0.75 -', 'hipercalorico mass massa', /hipercalorico|\bmass (?:titanium|max)|massa nitro/, { un: 'g', ...ROTULO });

// barras: quando o nome diz os gramas ("14g de proteína"), vale o nome
const barra = (id, valores, se, o = {}) => a(id, 'Barra de proteína', valores, 'barra wafer snack tortinha pinati cereal chocolate', se, { un: 'g', grupo: 'barra-proteina', especial: 'declara', ...ROTULO, ...o });
fora('barra', /barra (?:de )?(?:cerea(?:l|is)|nuts|frutas|chocolate(?! .*protein))/, { nao: /protein/ });
barra('barra-bold-crunch', '348 30 28 16 10', /bold.*crunch/);
barra('barra-bold-wafer', '447 25 27.5 30 5', /bold.*(?:tube|wafer)|wafer bold/);
barra('barra-bold', '335 33.3 30 13.3 8.3', /^barra.*\bbold\b/);
barra('barra-doctor', '421 33.9 33.9 19.4 3.2', /^barra.*\b(?:doctor|doutor|dr\.? peanut)\b(?!.*41g)/);
barra('barra-max-crisp', '415 34.1 36 19 -', /^barra.*\bmax\b.*44 ?g/);
barra('barra-max', '- 29.3 - - -', /^barra.*\b(?:max titanium|doutor bar milk)\b/, { rica: true });
barra('barra-integralmedica', '427 26.7 44 18 -', /^barra.*(?:integralmedica|crisp bar)/);
barra('barra-charge', '436 24.4 33 22 -', /^barra.*\bcharge\b/);
barra('barra-caramel', '367 22.2 29 20 8.9', /^barra.*nutrata.*caramel/);
barra('barra-yopro', '416 27.3 27 20 9', /^barra.*yopro/);
barra('barra-nutrata', '435 27.5 37.5 18.8 -', /^barra.*nutrata/);
barra('barra-dux', '368 33.3 23 16.5 14', /^barra.*\bdux\b/);
barra('barra-probiotica', '424 26.3 39.5 20.5 4.5', /^barra.*probiotica/);
barra('barra-3-coracoes', '454 30 34 22 -', /^barra.*3 coracoes/);
barra('barra-best-whey', '- 23.1 - - -', /^barra.*(?:best whey|atlhetica)/, { rica: true });
barra('barra-nutry', '427 30 50 12 -', /^barra.*(?:nutry crispy|crispy protein)/);
barra('barra-emana', '447 30 - - -', /^barra.*emana/);
barra('barra-everlast', '- 30 - - -', /^barra.*everlast/, { rica: true });
barra('barra-absolut', '387 33.3 - - -', /^barra.*absolut/);
barra('barra-black-skull', '- 26.7 - - -', /^barra.*(?:black skull|dark lab)/, { rica: true });
barra('barra-joy', '437 31.2 31.2 - -', /^barra.*\bjoy\b/);
barra('barra-true', '279 25.7 28.6 6.9 -', /^barra.*true/);
barra('barra-body-action', '414 20 - - -', /^barra.*body action/, { rica: true });
barra('barra-pinati-simple', '434 18 - - -', /pinati simple/, { rica: true });
barra('barra-pinati', '360 28.5 37 14 -', /pinati (?:slim|double|crunch)/);
barra('barra-pinati-copo', '- 23.8 - - -', /pinati.*cups?\b/, { rica: true });
barra('wafer-proteico', '472 24 - 20 -', /^wafer proteico.*(?:wheyfer|true)/);
barra('wafer-naked', '- 13.1 - - -', /^wafer proteico/);
barra('chocolate-proteico', '520 21 37 32 -', /chocolate proteico/);
barra('barra-proteina', '- 22 - - -', /^(?:cereal )?barra.*protei|^snack proteico/, { rica: true });

// bebidas prontas: o pote de 250 ml quase sempre diz os gramas
const gole = (id, valores, se, o = {}) => a(id, 'Bebida proteica', valores, 'whey protein proteina proteinas proteica yopro shake wheyfit hydro hidro power play', se, { un: 'ml', grupo: 'bebida-proteica', especial: 'declara', ...ROTULO, ...o });
fora('lactea amendoas castanha', /bebida (?:vegetal|a base de)|almond/);
gole('leite-proteico', '- 5 - - -', /^leite\b.*protein/, { nome: 'Leite com mais proteína', classe: 'leite', grupo: 'leite-proteico', rica: true });
gole('hydro-protein', '18 4 - - -', /h[iy]dro protein/, { fraca: true });
gole('bebida-emana', '- 9.2 - - -', /emana/, { rica: true });
gole('yopro-recovery', '- 9.2 - - -', /yopro.*recovery/, { rica: true });
gole('piracanjuba-23g', '- 9.2 - - -', /piracanjuba.*(?:cacau|frutas ver)/, { rica: true });
gole('danone-proteina', '- 4.5 - - -', /^iogurte danone.*protein/, { rica: true });
gole('whey-drink', '20 4 1 0 -', /whey drink/);
gole('nutren-protein-pronto', '- 5.8 - - -', /nutren protein/, { rica: true });
gole('ensure-protein-pronto', '- 7.7 - - -', /ensure protein/, { rica: true });
gole('nutridrink-pronto', '- 9 - - -', /nutridrink/, { rica: true });
gole('power-whey', '56 5.8 4 1.2 -', /power whey|3 coracoes.*\bpower\b/);
gole('bebida-proteica', '47 5.6 5.1 0.3 -', /whey|protein|yopro|pro play/);

// pó: cada marca tem o seu teor, e "100% whey" no nome não diz quanto
const po = (id, valores, se, o = {}) => a(id, 'Whey', valores, 'whey protein iso', se, { un: 'g', grupo: 'whey', ...ROTULO, ...o });
po('iso-clear', '322 74.1 6.7 0 -', /iso clear/);
po('wheyfit', '- 67.7 - - -', /wheyfit/, { chave: ['wheyfit'], rica: true });
po('just-protein', '347 86.7 - - -', /just protein/);
// o "Whey Max" do Atacadão tem o código de barras do Super Whey: 30 g de proteína em 120 g de pó
po('super-whey', '383 25 66 2.3 -', /super whey|whey (?:protein )?super|super max|whey max\b(?! titanium)/, { nao: /pure|integralmedica/ });
po('whey-pro', '408 37.5 50 7.5 -', /whey (?:protein )?pro max|whey pro (?!glutat)/);
po('whey-one', '373 33.3 50 3.8 -', /whey one/);
po('whey-tasty', '400 50 32.5 7.5 -', /whey.*(?:dr\.? peanut|double tasty|maltad|pistache)/);
po('whey-hd-gourmet', '- 40 - - -', /whey.*hd gourmet/, { rica: true });
po('whey-npro', '375 52.5 32.5 5 -', /whey.*(?:nutrata|\bn ?pro\b)/);
po('whey-mu', '- 51.4 - - -', /whey.*\bmu\b.*avela/, { rica: true });
po('whey-mu', '- 58.1 - - -', /whey.*\bmu\b/, { rica: true });
po('best-whey', '425 62.5 32.5 5 -', /whey.*(?:atlhetica|best whey)|best whey/);
po('fresh-whey', '406 64.5 14.1 10.3 3.2', /fresh whey|whey.*dux.*fresh/);
po('cleanpro', '- 70 - - -', /cleanpro/, { rica: true });
po('colflex-whey', '- 70.2 - - -', /whey.*colflex|colflex.*whey/, { rica: true });
po('bold-whey', '393 73.3 9 6.6 -', /bold whey|whey.*\bbold\b/);
po('essential-immuno', '345 71 5.8 2.6 7.7', /whey.*immuno|immuno whey/);
po('essential-cacao', '- 72 - - -', /whey.*essential.*cacao/, { rica: true });
po('essential-baunilha', '352 88 0 0 -', /whey.*essential.*(?:baunilha|vanilla)/);
po('whey-isolado', '360 80 3.3 0 -', /(?:whey|protein).*isolad[oa]|iso triple|isolate/);
po('whey-concentrado', '407 66.7 18 7 -', /whey.*(?:max titanium|integralmedica|probiotica|black skull|\bdux\b|emana|piracanjuba|proforce|parmalat|puravida|pura vida)|(?:integralmedica|emana|parmalat|puravida|piracanjuba).*whey/);
po('whey-concentrado-outros', '400 60 - - -', /whey.*concentrad[oa]/);
po('whey-outros', '400 37.5 - - -', /^(?:suplemento .*)?whey\b/);

const lataDe = (id, nome, valores, chave, se, o = {}) => a(id, nome, valores, chave, se, { un: 'g', ...ROTULO, ...o });
lataDe('nutren-kids', 'Complemento infantil', '436 8.7 - 13.1 -', 'nutren', /nutren kids/);
lataDe('nutren-senior', 'Nutren Senior', '416 34.9 44.4 10.2 -', 'nutren', /nutren senior/, { nao: /sopa/ });
lataDe('nutren-protein', 'Nutren Protein', '375 41.3 - - -', 'nutren', /nutren protein/);
lataDe('nutren-active', 'Nutren Active', '380 22.8 61 3.8 12', 'nutren', /nutren active/);
lataDe('nutren-mulher', 'Nutren Mulher', '352 24.8 - - -', 'nutren', /nutren (?:mulher|beauty)/);
lataDe('nutren-control', 'Nutren Control', '- 35.7 - - -', 'nutren', /nutren control/, { rica: true });
lataDe('nutren-fortify', 'Nutren Fortify', '438 30 - - -', 'nutren', /nutren fortify/);
lataDe('sustagen-kids', 'Complemento infantil', '- 4.8 - - -', 'sustagen', /sustagen.*kids|kids.*sustagen|infantil.*sustagen/);
lataDe('sustagen-senior', 'Sustagen Senior', '350 27.5 - - -', 'sustagen', /sustagen.*(?:senior|\b50\b)/);
lataDe('sustagen-fit', 'Sustagen Fit', '367 27.7 46.7 9.3 -', 'sustagen', /sustagen.*\bfit\b/);
lataDe('sustagen', 'Sustagen', '380 23.7 62.5 3.5 -', 'sustagen', /sustagen/);
lataDe('ensure', 'Ensure', '434 15 - - -', 'ensure', /ensure/);
lataDe('nutridrink-senior', 'Nutridrink Senior', '- 24 - - -', 'nutridrink', /nutridrink protein senior/, { rica: true });
lataDe('nutridrink-protein', 'Nutridrink Protein', '- 30 - - -', 'nutridrink', /nutridrink protein/, { rica: true });
lataDe('suprasenior', 'Suprasenior', '- 30 - - -', 'suprasenior', /supravit.*diabetics|suprasenior.*diabetics/, { rica: true });
a('nutren-senior-pronto', 'Nutren Senior', '- 8 - - -', 'nutren', /nutren senior/, { un: 'ml', grupo: 'nutren-senior', rica: true, ...ROTULO });
a('nutren-control-pronto', 'Nutren Control', '- 7.5 - - -', 'nutren', /nutren control/, { un: 'ml', grupo: 'nutren-control', rica: true, ...ROTULO });
a('ensure-pronto', 'Ensure', '150 9.1 - - -', 'ensure', /ensure plus/, { un: 'ml', grupo: 'ensure', ...ROTULO });
fora('nutren sustagen ensure nutridrink suprasenior glucerna trophic isosource', /nutren|sustagen|ensure|nutridrink|suprasenior|glucerna|trophic|isosource/);
lataDe('albumina', 'Albumina', '346 78.6 7.9 0.4 0', 'albumina', /albumina/);
lataDe('caseina', 'Caseína', '431 66.7 23 8 0', 'caseina', /caseina/);

// ---------- soja, feijão e companhia ----------
classe = 'grao';

fora('farofa hidratada', /^farofa/);
a('pts', 'Proteína de soja', '300 50 20 0 20', 'soja pts', /protein.*(?:texturizada|soja)|\bpts\b|soja texturizada/, { un: 'g', nao: /molho|pronta|hidratada/, ...ROTULO });
a('soja', 'Soja em grão', '446 36.5 30.2 19.9 9.3', 'soja', /^soja\b/, { un: 'g', nao: /molho|bebida|suco|oleo/, ...USDA });
a('soja-po', 'Leite de soja em pó', '408 32.8 - - -', 'soja', /^(?:leite|extrato) (?:de )?soja.*\bpo\b/, { un: 'g', nao: /supra|preparo/, fonte: 'IBGE' });
a('farinha-soja', 'Farinha de soja', '404 36 38.4 14.6 20.2', 'soja', /farinha (?:de )?soja/);
a('tofu', 'Tofu', '64 6 2.1 4 0.8', 'tofu', /tofu/);

fora('tempero caldinho sopa sopao', /^(?:tempero|sopa|sopao|caldinho|caldo)\b/);
a('feijoada', 'Feijoada pronta', '104 6.3 5.4 6.2 -', 'feijoada', /^feijoada/, { un: 'g', nao: /tempero/, ...ROTULO });
a('feijao-vapza', 'Feijão pronto', '95 5.3 - - -', 'feijao', /^feijao.*vapza/, { un: 'g', grupo: 'feijao-pronto', ...ROTULO });
a('feijao-pronto', 'Feijão pronto', '74 3.3 10 1 4.1', 'feijao', /^feijao.*(?:pronto|vapza|cozido|fugini|bonare|temperad)/, { un: 'g', ...ROTULO });
fora('feijao', /^feijao.*(?:tropeiro|broto de)|feijao (?:bacon|e carne)/);
a('feijao-preto', 'Feijão preto', '324 21.3 58.8 1.2 21.8', 'feijao', /^feijao.*preto/, { un: 'g' });
a('feijao-carioca', 'Feijão carioca', '329 20 61.2 1.3 18.4', 'feijao', /^feijao.*cario/, { un: 'g' });
a('feijao-fradinho', 'Feijão fradinho', '339 20.2 61.2 2.4 23.6', 'feijao', /^feijao.*(?:fradinho|corda)/, { un: 'g' });
a('feijao-rajado', 'Feijão rajado', '326 17.3 62.9 1.2 24', 'feijao', /^feijao.*rajado/, { un: 'g' });
a('feijao-branco', 'Feijão branco', '267 20 43.3 0 -', 'feijao', /^feijao.*branco/, { un: 'g', ...ROTULO });
a('feijao-outros', 'Feijão', '328 20 60 1.2 20.6', 'feijao', /^feijao/, { un: 'g' });
a('lentilha-pronta', 'Lentilha pronta', '93 6.3 16.3 0.5 7.9', 'lentilha', /^lentilha.*(?:vapza|cozida|pronta)/, { un: 'g' });
a('lentilha', 'Lentilha', '339 23.2 62 0.8 16.9', 'lentilha', /^lentilha/, { un: 'g' });
a('grao-de-bico-pronto', 'Grão-de-bico pronto', '124 6.5 20 2 4', 'bico', /^graos? (?:de )?bico.*(?:vapza|cozido|pronto|conserva|bonduelle|bonare|salsaretti|quero|predilecta|congelado|\b(?:170|200|265|280|400) ?g.*lata)/, { un: 'g', especial: 'conserva', ...ROTULO });
a('grao-de-bico', 'Grão-de-bico', '355 20.5 57.9 5.4 12.4', 'bico', /^graos? (?:de )?bico/, { un: 'g' });
a('ervilha-seca', 'Ervilha seca', '333 20 60 0 -', 'ervilha', /^ervilha.*(?:partida|seca)/, { un: 'g', ...ROTULO });
fora('ervilha', /^ervilha.*(?:milho|torta|cenoura)/);
a('ervilha-congelada', 'Ervilha congelada', '77 5.2 13.6 0.4 4.5', 'ervilha ervilhas', /^ervilhas?.*(?:congelad|pratigel|daucy|de marchi|seara)/, { un: 'g', ...USDA });
a('ervilha-lata', 'Ervilha em conserva', '74 3.8 13.4 0.4 5.1', 'ervilha', /^ervilha/, { un: 'g', especial: 'conserva' });
a('tremoco', 'Tremoço', '121 11.1 12.4 3.8 14.4', 'tremoco', /^tremoco/, { un: 'g' });

// ---------- castanhas, amendoim e sementes ----------
classe = 'castanha';

a('pasta-dr-peanut', 'Pasta de amendoim com sabor', '556 17 29 43 4', 'pasta', /pasta.*amendoim.*(?:dr\.? peanut|avela|cookies|brigadeiro|leite|cacau e|acucar mascavo)/, { un: 'g', grupo: 'pasta-amendoim', nao: /^(?:tubes|biscoito)/, ...ROTULO });
a('pasta-amendoim', 'Pasta de amendoim', '600 22 16.7 49.3 8', 'pasta', /pasta (?:de )?amendoim/, { un: 'g', grupo: 'pasta-amendoim', nao: /^(?:tubes|biscoito)/, ...ROTULO });
a('pacoca', 'Paçoca', '487 11 52.4 26.1 7.3', 'pacoca pacoquinha pacoquita', /^(?:doce (?:de |santa helena )?)?paco(?:ca|quinha|quita)\b/, { un: 'g', nao: /licor|farofa|carne/, ...ROTULO });
fora('amendoim', /^(?:creme|doce|confeito|disqueti|batida|mix|barra|bombom|tubes)\b|amendoim.*(?:doce|praline|caramel|nesquik|colorido|pe de moleque)/);
a('amendoim-coberto', 'Amendoim crocante', '448 16.8 44 22.8 4.8', 'amendoim amendoins', /^amendo.*(?:japones|crocante|pettiz|mendorato|crokissimo|ovinho|hitt nuts|cebola)/, { un: 'g', nao: /sem pele|boteco/, ...ROTULO });
a('amendoim-casca', 'Amendoim com casca', '544 25.8 20.3 43.9 8', 'amendoim', /^amendoim.*com casca/, { un: 'g', com: 0.69, nao: /\bfrito\b/ });
a('amendoim-torrado', 'Amendoim torrado', '606 22.5 18.7 54 7.8', 'amendoim', /^amendoim.*(?:torrad|salgad|frit|grelhad|sem pele|boteco|despeliculado|com sal|sem sal|vo delia|elma)/, { un: 'g' });
a('amendoim-cru', 'Amendoim cru', '544 25.8 20.3 43.9 8', 'amendoim', /^amendoim.*(?:\bcru\b|branco|runner|graos?|tipo 2|com pele)/, { un: 'g' });
a('amendoim-sabor', 'Amendoim crocante', '448 16.8 44 22.8 4.8', 'amendoim', /^amendoim\b/, { un: 'g', grupo: 'amendoim-coberto', ...ROTULO });
a('ovinhos-amendoim', 'Amendoim crocante', '448 11 - - -', 'ovinhos', /^ovinhos (?:de )?amendoim/, { un: 'g', grupo: 'amendoim-coberto', ...ROTULO });
fora('castanha castanhas', /castanha (?:da |de )?(?:india|portuguesa)|^(?:mix|barra|bebida|torrone|biscoito|leite|oleo|bolo|granola|cookie|chocolate)/);
a('castanha-para-casca', 'Castanha-do-pará com casca', '643 14.3 15.1 63.5 7.9', 'castanha', /castanha.*(?:para|brasil).*com casca/, { un: 'g', com: 0.46 });
a('castanha-para', 'Castanha-do-pará', '643 14.3 15.1 63.5 7.9', 'castanha', /^castanha.*(?:\bpara\b|brasil)/, { un: 'g' });
a('castanha-caju', 'Castanha-de-caju', '570 17.7 29.1 46.3 3.7', 'castanha', /^castanha.*caju/, { un: 'g', nao: /caramel/ });
a('amendoa', 'Amêndoa', '581 18.6 29.5 47.3 11.6', 'amendoa amendoas', /^amendoas?\b/, { un: 'g' });
a('nozes', 'Nozes', '620 14 18.4 59.4 7.2', 'nozes noz', /^noz(?:es)?\b/, { un: 'g', nao: /moscada/ });
a('chia', 'Chia', '486 16.5 42.1 30.7 34.4', 'chia', /^(?:semente (?:de )?)?chia\b/, { un: 'g', ...USDA });
a('linhaca', 'Linhaça', '495 14.1 43.3 32.3 33.5', 'linhaca', /^(?:semente (?:de )?)?linhaca|^farinha de linhaca/, { un: 'g' });
a('gergelim', 'Gergelim', '584 21.2 21.6 50.4 11.9', 'gergelim', /^(?:semente (?:de )?)?gergelim/, { un: 'g' });
a('girassol', 'Semente de girassol', '584 20.8 20 51.5 8.6', 'girassol', /^sementes? (?:de )?girassol/, { un: 'g', ...USDA });
a('abobora-semente', 'Semente de abóbora', '559 30.2 10.7 49 6', 'abobora', /^sementes? (?:de )?abobora/, { un: 'g', ...USDA });

// ---------- ovos ----------
classe = 'ovo';

a('massa-lasanha', 'Macarrão', '371 10 77.9 1.3 2.9', 'lasanha', /^(?:massa|macarrao)\b.*lasanha/, { un: 'g', grupo: 'macarrao', classe: 'cereal', nao: /fresca|refrigerad|massa leve|pastel|select|sem gluten|bolonhesa|frango|queijo/ });
fora('ovo ovos', /^(?!ovos?\b|macarrao)|ovos? (?:de )?(?:pascoa|chocolate|maltine)|surpresa/);
a('ovo-codorna-conserva', 'Ovo de codorna em conserva', '130 11 - - -', 'codorna', /^ovos?.*codorna.*(?:conserva|balde)/, { un: 'g', especial: 'conserva', ...ROTULO });
a('ovo-codorna', 'Ovo de codorna', '177 13.1 0.8 12.7 0', 'codorna', /^ovos?.*codorna/, { especial: 'ovo' });
a('ovo', 'Ovo', '143 12.6 1.6 8.9 0', 'ovo ovos', /^ovos?\b/, { especial: 'ovo' });

// ---------- peixe em lata ----------
classe = 'peixe';

a('pate-atum', 'Patê de atum', '165 9 9.8 9.9 -', 'pate', /^pate.*atum|^pate.*coqueiro/, { un: 'g', ...ROTULO });
a('file-atum-lata', 'Atum em lata', '207 28.3 0 10.2 0', 'atum', /^files? (?:de )?atum/, { un: 'g', especial: 'lata', grupo: 'atum-lata', ...ROTULO });
a('atum-ralado-tomate', 'Atum em lata', '99 15 0 4.3 -', 'atum', /^atum.*tomate/, { un: 'g', especial: 'lata', grupo: 'atum-lata', ...ROTULO });
a('atum-ralado-natural', 'Atum em lata', '75 14.3 0 1.3 0', 'atum', /^atum.*(?:ralado.*natural|natural.*ralado|sache|pouch)/, { un: 'g', especial: 'lata', grupo: 'atum-lata', ...ROTULO });
a('atum-ralado', 'Atum em lata', '160 16.6 0 10.3 0', 'atum', /^atum.*ralado/, { un: 'g', especial: 'lata', grupo: 'atum-lata', ...ROTULO });
a('atum-natural', 'Atum em lata', '110 23.3 0 0.8 0', 'atum', /^atum.*(?:solido.*natural|natural.*solido)/, { un: 'g', especial: 'lata', grupo: 'atum-lata', ...ROTULO });
a('atum-lata', 'Atum em lata', '132 20 0 5.8 0', 'atum', /^atum\b/, { un: 'g', especial: 'lata', grupo: 'atum-lata', nao: /fresco|congelado|posta/, ...ROTULO });
a('sardinha-ralada', 'Sardinha em lata', '136 16 0 8 0', 'sardinha', /^sardinha ralada/, { un: 'g', especial: 'lata', grupo: 'sardinha-lata', ...ROTULO });
const EM_LATA = /gomes|coqueiro|pescador|\b88\b|robinson|oleo|tomate|molho|limao/;
a('sardinha-file-lata', 'Sardinha em lata', '135 20 0 5.7 0', 'sardinha', /^files? (?:de )?sardinha/, { un: 'g', tambem: EM_LATA, especial: 'lata', grupo: 'sardinha-lata', ...ROTULO });
a('sardinha-tomate', 'Sardinha em lata', '113 16.6 - 3.7 -', 'sardinha', /^sardinha.*tomate/, { un: 'g', tambem: EM_LATA, especial: 'lata', grupo: 'sardinha-lata', ...ROTULO });
a('sardinha-lata', 'Sardinha em lata', '227 18.6 0 17.3 0', 'sardinha', /^sardinha/, { un: 'g', tambem: EM_LATA, especial: 'lata', grupo: 'sardinha-lata', ...ROTULO });

// ---------- embutidos e industrializados ----------
classe = 'embutido';

fora('empanado empanada steak queijo aneis', /empanad.*(?:queijo mucarela|stick|vegan)|steak de queijo|aneis|tempura.*legume/, { nao: /frango/ });
a('peixe-empanado', 'Peixe empanado', '229 10 17 13 -', 'empanado empanada empanados empanadas tirinhas isca iscas fishggets steak', /(?:empanad|isca|tirinha|steak|fishgget).*(?:tilapia|merluza|peixe|pescada|camarao)|(?:tilapia|merluza|peixe).*(?:empanad|isca|tirinha|fishgget)/, { un: 'g', classe: 'peixe', setor: 'carnes frios outros', ...ROTULO });
a('steak', 'Steak de frango', '214 10 18 12 2.9', 'steak', /^steak/, { un: 'g', nao: /tilapia|peixe/, ...ROTULO });
fora('empanado empanada empanadas tirinhas isca iscas fishggets steak', /(?:empanad|isca|tirinha|steak|fishgget).*(?:tilapia|merluza|peixe|pescada|camarao)|(?:tilapia|merluza|peixe).*(?:empanad|isca|tirinha|fishgget)/);
a('empanado-osso', 'Empanado de frango', '242 12.3 16.9 13.8 -', 'empanado empanada', /coxinha (?:da )?asa/, { un: 'g', setor: 'carnes frios outros', com: 0.7, grupo: 'nugget', ...ROTULO });
a('empanado-recheado', 'Empanado recheado', '214 10 18 12 2.9', 'empanado empanada', /empanad.*(?:reche|presunto|mucarela|mussarela)/, { un: 'g', setor: 'carnes frios outros', ...ROTULO });
a('nugget', 'Empanado de frango', '242 12.3 16.9 13.8 -', 'empanado empanados empanada empanadas empananados empando nuggets nugget tekitos chicken auroggets pipoquinha tirinhas iscas crispy', /empanad|empanan|empando|nugget|tekitos|\bchicken\b|auroggets|pipoquinha de frango|tirinhas|iscas (?:de )?frango|chicken crispy/, { un: 'g', setor: 'carnes frios outros', nao: /cebola|vegan|\bbalas?\b/, ...ROTULO });
a('almondega', 'Almôndega', '189 12 9.8 11.2 0', 'almondega almondegas', /^almondegas?/, { un: 'g', setor: 'carnes frios outros' });
a('kibe', 'Quibe', '109 11 10.8 1.7 1.6', 'kibe quibe', /^(?:mini )?[kq]u?ibe/, { un: 'g', setor: 'carnes frios outros', nao: /batata|catupiry|requeij|queijo|cheddar/ });
fora('hamburguer hamburguers hamburger hamburgers burger burguer', /\bpao\b|\bpaes\b|molho|maionese|lanche|sanduiche|\bx\b|bala|tempero|cerveja|ketchup|forma|prensa/);
a('hamburguer', 'Hambúrguer', '215 13.2 4.2 16.2 0', 'hamburguer hamburguers hamburger hamburgers burger burguer', /hamb.rgu?er|burg[u]?er/, { un: 'g', setor: 'carnes frios outros' });
fora('linguica choripan', /^(?:choripan|espeto|pizza|torta|caldo|prato|feijao|arroz)/);
a('paio', 'Paio', '312 15.8 0 27.5 -', 'paio', /\bpaio\b/, { un: 'g', setor: 'carnes frios outros', ...ROTULO });
a('linguica-frango', 'Linguiça de frango', '178 13 1.5 13 1.6', 'linguica', /^linguica.*(?:frango|chester)/, { un: 'g', ...ROTULO });
a('calabresa', 'Linguiça calabresa', '288 16 0.4 25 0', 'linguica', /^linguica.*(?:calabresa|defumad)/, { un: 'g', ...ROTULO });
a('linguica', 'Linguiça toscana', '206 13.8 1.6 16 0', 'linguica', /^linguica/, { un: 'g', ...ROTULO });
a('salsicha-lata', 'Salsicha em lata', '80 8.8 - - -', 'salsicha salsichas', /^salsicha.*(?:viena|anglo|bordon|lata|vinagrete)/, { un: 'g', rica: true, ...ROTULO });
a('salsicha', 'Salsicha', '229 12 2.6 19 -', 'salsicha salsichas salsichao', /^salsich/, { un: 'g', ...ROTULO });
a('bacon', 'Bacon', '417 12 0 41 -', 'bacon', /^bacon\b/, { un: 'g', setor: 'carnes frios outros', ...ROTULO });
fora('presunto', /presunto (?:cru|serrano|parma|iberico|royale)|^(?!presunto|pate)/);
a('presunto', 'Presunto', '94 14.3 2.1 2.7 0', 'presunto', /^presunto/, { un: 'g' });
a('apresuntado', 'Apresuntado', '129 13 2.9 6.7 0', 'apresuntado', /^apresuntado/, { un: 'g' });
a('mortadela', 'Mortadela', '269 12 5.8 21.6 0', 'mortadela', /^mortadela/, { un: 'g' });
a('salame', 'Salame', '398 22.5 2.9 30.6 0', 'salame salaminho salamitos', /^(?:mini )?sala(?:me|minho|mitos)\b/, { un: 'g' });
a('copa', 'Copa', '338 28 0.75 23.75 0', 'copa', /^copa\b/, { un: 'g', setor: 'frios', nao: /lombo|copo/, ...ROTULO });
a('pate', 'Patê', '248 8 4 20 -', 'pate', /^pate\b/, { un: 'g', nao: /cao|gato|maionese|alho|beringela|pimenta|proni/, ...ROTULO });
a('peito-peru', 'Peito de peru', '87 16 1.5 1.1 0', 'peru', /^(?:embutido (?:de )?)?peito (?:de )?peru|^blanquet/, { un: 'g', setor: 'carnes frios outros', ...ROTULO });
a('fiambre', 'Carne enlatada', '170 12 - - -', 'fiambre kitut', /fiambre|kitut/, { un: 'g', ...ROTULO });
a('lombo-cozido', 'Lombo cozido', '105 16 1.5 3.5 0', 'lombo mignoneto', /^embutido.*(?:lombo|mignon)|^lombo.*(?:cozido|canadense)/, { un: 'g', setor: 'carnes frios outros', ...ROTULO });
fora('embutido levissimo mignoneto lombo canadense', /^embutido|levissimo|mignoneto|canadense|lombo.*(?:cozido|defumado)/);

a('creme-ricota-light', 'Creme de ricota', '145 9 - - -', 'creme', /^creme (?:de )?(?:queijo )?ricota.*light/, { un: 'g', classe: 'leite', grupo: 'creme-ricota', ...ROTULO });
a('creme-ricota', 'Creme de ricota', '213 8.5 - - -', 'creme', /^creme (?:de )?(?:queijo )?(?:ricota|minas frescal)/, { un: 'g', classe: 'leite', ...ROTULO });

// ---------- pão e raízes: ficam antes do "prato pronto", que tem pão de queijo e batata frita ----------
classe = 'cereal';

fora('pao torrada bisnaguinha', /sem gluten/); // é feito de amido: tem bem menos proteína que o de trigo
fora('pao', /^pao\b.*\b(?:queijo|alho|mel|rechead[oa]|recheio|manteiga|croissant|chips|calabresa|catupiry|pate|mistura)\b|^pao frances.*\b\d{2} ?kg\b/);
a('pao-proteico', 'Pão com mais proteína', '261 14 39 5.4 6.8', 'pao', /^pao.*protein/, { un: 'g', ...ROTULO });
a('pao-integral', 'Pão integral', '253 9.4 49.9 3.7 6.9', 'pao', /^pao.*integral/, { un: 'g' });
a('pao-frances', 'Pão francês', '300 8 58.6 3.1 2.3', 'pao', /^pao frances/, { un: 'g', grupo: 'pao', nao: /congelado|torrada/ });
a('pao', 'Pão', '266 8 49.4 3.3 2.3', 'pao bisnaga bisnaguinha bisnaguito', /^pao\b|^bisnagu(?:inha|ito)\b|^bisnaga (?:panco|pullman)/, { un: 'g', ...USDA });
a('torrada', 'Torrada', '377 10.5 74.6 3.3 3.4', 'torrada', /^torrada\b/, { un: 'g', nao: /cacau|queijo|salame|peru|alho|canap/ });

/** @param com a parte que sobra sem a casca; a que já vem descascada vai inteira */
function raiz(id, nome, valores, se, com) {
  const o = { un: 'g', nao: /chips|frit[ao]|palito|congelad|vapza|palha|cozida|farinha|snack|baby/ };
  const chave = se.source.match(/[a-z]{4,}/)[0];
  a(id, nome, valores, chave, se, { ...o, tambem: /descascad|sem casca|ralad|picad|cubos/ });
  a(id, nome, valores, chave, se, { ...o, com });
}
raiz('batata-doce', 'Batata-doce', '118 1.3 28.2 0.1 2.6', /^batata doce/, 0.85);
raiz('batata', 'Batata', '64 1.8 14.7 0 1.2', /^batata (?:lavada|inglesa|escovada|asterix|monalisa|branca|comum|bolinha|primeira|pirulito|especial)/, 0.85);
raiz('mandioca', 'Mandioca', '151 1.1 36.2 0.3 1.9', /^mandioca\b/, 0.8);
raiz('mandioquinha', 'Mandioquinha', '101 1 24 0.2 2.1', /^mandioquinha\b/, 0.85);
raiz('inhame', 'Inhame', '97 2.1 23.2 0.2 1.7', /^inhame\b/, 0.85);
raiz('cenoura', 'Cenoura', '34 1.3 7.7 0.2 3.2', /^cenoura\b/, 0.85);
raiz('beterraba', 'Beterraba', '49 1.9 11.1 0.1 3.4', /^beterraba\b/, 0.85);

// daqui para baixo é carne de verdade: prato pronto, salgado e tempero saem antes
fora('torta tortinha pizza lasanha escondidinho empada empadao pastel coxinha mini bolinho bolinha croquete risole esfiha enroladinho salgadinho biscoito massa ravioli capeletti canelloni nhoque sopa caldo molho tempero amaciante creme farofa batata snack pao sanduiche lanche hot prato marmita arroz fricasse strogonoff moqueca paella bacalhoada espeto espetinho salada alimento macarrao fettuccine yakisoba polpetone extrato sal mistura mix costela pipoca',
  /^(?:torta|tortinha|pizza|lasanha|escondidinho|empada|empadao|pastel|mini|bolinhos?|bolinha|croquete|risole|esfiha|enroladinho|salgadinho|biscoito|massa|ravioli|capeletti|canelloni|nhoque|sopa|caldo|molho|tempero|amaciante|creme|farofa|batata|snack|pao|sanduiche|lanche|hot|prato|marmita|fricasse|strogonoff|moqueca|paella|bacalhoada|espeto|espetinho|salada|fettuccine|yakisoba|polpetone|extrato|sal|mistura|mix|pipoca)\b|^coxinha (?!(?:da )?asa)|^arroz carreteiro|barbecue/);

const CRUA = { un: 'g', setor: 'carnes frios outros' };
const crua = (id, nome, valores, chave, se, o = {}) => a(id, nome, valores, chave, se, { ...CRUA, ...o });

// ---------- peixe e camarão ----------
classe = 'peixe';

crua('camarao-casca', 'Camarão com casca', '47 10 0 0.5 0', 'camarao', /camarao.*(?:com casca|sem cabeca)/, { nao: /descascado|cozido.*sem casca/, com: 0.81 });
crua('camarao-cozido', 'Camarão cozido', '65 14 0 1 0', 'camarao', /camarao.*cozido|cozido.*camarao/, { grupo: 'camarao' });
crua('camarao', 'Camarão', '47 10 0 0.5 0', 'camarao', /camarao/);
crua('bacalhau-posta', 'Bacalhau em posta', '100 22 0 1.3 0', 'bacalhau', /bacalhau.*post|posta.*bacalhau|bacalhau.*(?:morhua|pele|peca)/, { com: 0.55, nao: /dessalgado.*lombo|lombo.*dessalgado/ });
crua('bacalhau', 'Bacalhau', '84 18 0 1.3 0', 'bacalhau', /bacalhau/, { nao: /tipo bacalhau/ });
crua('tilapia-costela', 'Costela de tilápia', '107 17.6 0 3.3 0', 'tilapia', /costela.*tilapia|tilapia.*costela/, { com: 0.51, ...USDA });
crua('tilapia-posta', 'Tilápia em posta', '94 17.6 0 2.1 0', 'tilapia', /post.*tilapia|tilapia.*(?:post|petisco)/, { com: 0.7, ...USDA });
crua('tilapia', 'Filé de tilápia', '93 18 0 2.3 0', 'tilapia', /tilapia/, { ...ROTULO });
crua('merluza', 'Filé de merluza', '89 16.6 0 2 0', 'merluza', /merluza/);
crua('panga', 'Filé de panga', '- 12.5 0 1.1 0', 'panga', /\bpanga\b/, { rica: true, ...ROTULO });
crua('polaca-salgada', 'Polaca salgada', '100 22 0 1.3 0', 'polaca', /\bsalgad[ao].*polaca|polaca.*\bsalgad[ao]/, { ...ROTULO });
crua('polaca', 'Filé de polaca', '56 12.2 0 0.4 0', 'polaca', /\bpolaca\b/, { ...ROTULO });
crua('saithe-posta', 'Saithe em posta', '85 18.3 0 1.3 0', 'saithe', /posta.*saithe|saithe.*posta/, { com: 0.55, ...ROTULO });
crua('saithe', 'Saithe', '85 18.3 0 1.3 0', 'saithe', /\bsaithe\b/, { ...ROTULO });
crua('mapara', 'Filé de mapará', '- 12.8 0 17.2 0', 'mapara', /\bmapara\b/, { ...ROTULO });
crua('pescada-espalmada', 'Pescada espalmada', '76 15.5 0 1.1 0', 'pescada', /pescada.*espalmad/, { com: 0.75 });
crua('pescada', 'Filé de pescada', '107 16.7 0 4 0', 'pescada', /pescada/);
crua('cacao-peixe', 'Cação', '49 10.5 0 0.8 0', 'cacao', /\bcacao\b.*(?:post|pedaco|peixe|congelado)|peixe cacao/, { com: 0.76, setor: 'carnes frios' });
crua('salmao', 'Salmão', '170 19.3 0 9.7 0', 'salmao', /salmao/, { nao: /pate|tempero/ });
crua('sardinha-file', 'Filé de sardinha', '114 19.3 0 2.7 0', 'sardinha', /sardinha.*file|file.*sardinha/);
crua('sardinha-limpa', 'Sardinha limpa', '114 19.3 0 2.7 0', 'sardinha', /sardinha.*(?:espalmad|eviscerad)/, { com: 0.63 });
crua('sardinha', 'Sardinha inteira', '114 19.3 0 2.7 0', 'sardinha', /sardinha/, { com: 0.54 });
crua('manjuba', 'Manjuba', '117 17.7 0 5.1 0', 'manjuba', /manjuba/, { com: 0.73, ...USDA });
crua('kani', 'Kani', '105 7.5 20 0.5 -', 'kani', /\bkani\b/, { ...ROTULO });
fora('peixe', /^(?:file de )?peixe/, { setor: 'carnes frios' });

// ---------- frango e aves ----------
classe = 'frango';

crua('frango-desfiado', 'Frango desfiado', '110 19 2.8 2.5 0', 'desfiado', /(?:frango|peito|chester).*desfiado/, { setor: 'carnes frios outros mercearia', ...ROTULO });
crua('ave-sem-osso', 'Ave natalina sem osso', '124 17 0.3 6.1 0', 'chester ave peru', /(?:chester|^ave |peru).*(?:desossad|sem osso)/, { ...ROTULO });
crua('chester-assa-facil', 'Ave natalina', '167 13 - - 0', 'chester', /chester.*assa facil/, { com: 0.65, grupo: 'ave-natalina', ...ROTULO });
crua('ave-natalina', 'Ave natalina', '167 17 0.3 10.7 0', 'ave chester fiesta', /^ave\b|^chester|^fiesta/, { com: 0.65, ...ROTULO });
crua('peru', 'Peru inteiro', '80 16 0 1.8 0', 'peru', /^peru\b/, { com: 0.61, ...ROTULO });
fora('peito recheio recheado', /peito.*(?:recheio|recheado|defumado)/);
crua('coracao-frango', 'Coração de frango', '222 12.6 0 18.6 0', 'coracao', /coracao/);
crua('moela', 'Moela', '94 17.7 0 2.1 0', 'moela', /moela/, { ...USDA });
crua('figado-frango', 'Fígado de frango', '106 17.6 0 3.5 0', 'figado', /figado.*frango/);
crua('pe-frango', 'Pé de frango', '134 18.2 0 6.3 0', 'pe pes', /^pes? (?:de )?frango/, { com: 0.47, fraca: true, ...USDA });
crua('frango-moido', 'Frango moído', '143 17.4 0 8.1 0', 'moido moida', /(?:frango|peito).*moid[ao]/, { ...USDA });
const PEITO = /sassami|(?:file|filezinhos?|bifes?|iscas?|cubos?).*(?:frango|peito)|peito.*(?:file|bife|cubo|sem osso|desossad)|frango.*(?:file|bife)\b/;
crua('sobrecoxa-sem-osso', 'Coxa e sobrecoxa sem osso', '162 17.6 0 9.6 0', 'coxa sobrecoxa coxas sobrecoxas', /(?:file|sem osso|desossad).*coxa|coxa.*(?:sem osso|desossad|file)/);
crua('coxinha-asa', 'Coxinha da asa', '191 17.5 0 12.9 0', 'coxinha drumette', /coxinha (?:da )?asa|drumette/, { com: 0.68, ...USDA });
crua('meio-asa', 'Meio da asa', '191 17.5 0 12.9 0', 'meio tulipa', /meio (?:da )?asa|tulipa/, { com: 0.73, ...USDA });
crua('asa', 'Asa de frango', '191 17.5 0 12.9 0', 'asa asas', /\basas?\b/, { com: 0.54, ...USDA });
crua('passarinho', 'Frango a passarinho', '226 16.4 0 17.3 0', 'passarinho petisco', /passarinho|petisco.*frango|frango.*petisco/, { com: 0.65 });
crua('coxa-sobrecoxa', 'Coxa e sobrecoxa', '214 15.5 0 16 0', 'sobrecoxa sobrecoxas', /coxas? (?:e |com )?sobrecoxa/, { com: 0.69 });
crua('sobrecoxa', 'Sobrecoxa', '255 15.5 0 20.9 0', 'sobrecoxa sobrecoxas', /sobrecoxa/, { com: 0.76 });
crua('coxa', 'Coxa de frango', '161 17.1 0 9.8 0', 'coxa coxas', /^coxas?\b/, { com: 0.67 });
crua('peito-frango', 'Peito de frango', '119 21.5 0 3 0', 'file filezinho filezinhos sassami peito bife cubos frango', PEITO, { nao: /mignon|bovin|suin|peru/ });
crua('peito-com-osso', 'Peito de frango com osso', '149 20.8 0 6.7 0', 'peito', /^peito/, { com: 0.8, nao: /bovin|peru/ });
crua('galinha', 'Galinha', '251 17.5 0 19.5 0', 'galinha', /^galinha/, { com: 0.68, ...USDA });
crua('frango-inteiro', 'Frango inteiro', '226 16.4 0 17.3 0', 'frango', /^frango.*(?:inteiro|padaria|festivo|caipira|congelado \d|resfriado \d)/, { com: 0.68 });

// ---------- carneiro ----------
classe = 'carne';

crua('cordeiro-costela', 'Costela de cordeiro', '311 15.9 0 27 0', 'cordeiro', /costela.*cordeiro/, { com: 0.67, ...USDA });
crua('cordeiro-paleta', 'Paleta de cordeiro', '259 16.6 0 20.9 0', 'cordeiro', /paleta.*cordeiro/, { com: 0.76, ...USDA });
crua('cordeiro-pernil', 'Pernil de cordeiro', '201 18.8 0 13.4 0', 'cordeiro', /pernil.*cordeiro/, { com: 0.76, ...USDA });

// ---------- porco ----------
classe = 'porco';

crua('carne-desfiada', 'Carne desfiada', '- 20 - - 0', 'vapza', /^carne.*(?:desfiad|curad)a.*vapza/, { setor: 'carnes frios outros mercearia', rica: true, ...ROTULO });
fora('suina suino desfiada desfiado curada', /(?:desfiad|curad)[ao]/);
crua('jerked-suino', 'Jerked suíno', '105 16 0 4.5 0', 'jerked', /jerked.*suin/, { ...ROTULO });
crua('suina-moida', 'Carne suína moída', '263 16.9 0 21.2 0', 'moida', /suin.*moida|moida.*suin/, { ...USDA });
crua('pe-suino', 'Pé suíno', '305 15.8 0 26.3 0', 'pe pes', /^pes? suin/, { com: 0.26, fraca: true, ...USDA });
crua('orelha-suina', 'Orelha suína', '258 18.5 0 19.9 0', 'orelha', /orelha.*suin/, { com: 0.95, fraca: true });
crua('rabo-suino', 'Rabo suíno', '377 15.6 0 34.5 0', 'rabo', /rabo.*suin/, { com: 0.68, fraca: true });
crua('joelho-suino', 'Joelho suíno', '245 17.4 0 18.9 0', 'joelho', /joelho/, { com: 0.5, ...USDA });
crua('barriga-suina', 'Barriga suína', '518 9.3 0 53 0', 'barriga panceta', /barriga|panceta/, { ...USDA });
crua('costela-suina-temperada', 'Costela suína temperada', '256 15 0 19.8 0', 'costela costelinha', /costel(?:a|inha).*suin.*(?:temperad|salgad)/, { com: 0.58, ...ROTULO });
crua('costela-suina', 'Costela suína', '256 18 0 19.8 0', 'costela costelinha', /costel(?:a|inha).*suin|costelinha/, { com: 0.58 });
crua('bisteca', 'Bisteca suína', '186 20.3 0 11 0', 'bisteca', /bisteca/, { com: 0.66, ...USDA });
crua('tender', 'Tender', '102 20 0.75 2 0', 'tender', /^tender/, { ...ROTULO });
crua('lombo-salgado', 'Lombo suíno salgado', '200 16 0 15 0', 'lombo', /^lombo.*\bsalgado/, { ...ROTULO });
crua('pernil-salgado', 'Pernil suíno salgado', '200 16 0 15 0', 'pernil', /^pernil.*\bsalgado/, { com: 0.72, ...ROTULO });
crua('pernil-temperado', 'Pernil temperado', '155 14 0.5 11 0', 'pernil', /pernil.*(?:temperado.*(?:sem|s) osso|(?:sem|s) ?osso.*temperado)/, { ...ROTULO });
crua('pernil-sem-osso', 'Pernil sem osso', '186 20.1 0 11.1 0', 'pernil', /pernil.*(?:sem osso|\bs ?osso|desossad|cubo|bife)/);
crua('pernil-osso-temperado', 'Pernil temperado com osso', '155 14 0.5 11 0', 'pernil', /pernil.*temperado/, { com: 0.72, ...ROTULO });
crua('pernil', 'Pernil com osso', '193 19.9 0 12 0', 'pernil', /pernil/, { com: 0.72, ...USDA });
crua('copa-lombo', 'Copa lombo', '186 17.2 0 12.4 0', 'copa sobrepaleta', /copa lombo|sobrepaleta/, { ...USDA });
crua('paleta-suina-sem-osso', 'Paleta suína sem osso', '236 17.2 0 18 0', 'paleta', /paleta.*suin.*(?:sem osso|\bs osso)/, { ...USDA });
crua('paleta-suina', 'Paleta suína com osso', '236 17.2 0 18 0', 'paleta', /paleta.*suin/, { com: 0.75, ...USDA });
crua('lombo-temperado', 'Lombo suíno temperado', '155 14 0.5 11 0', 'lombo', /^lombo.*temperado/, { ...ROTULO });
crua('lombo', 'Lombo suíno', '176 22.6 0 8.8 0', 'lombo', /^lombo/, { nao: /bacalhau/ });
crua('mignon-suino', 'Filé mignon suíno', '90 14 0.5 3.5 0', 'mignon', /mignon.*suin/, { ...ROTULO });
crua('recorte-suino', 'Recorte suíno', '308 14 0 28 0', 'recorte', /recorte.*suin/, { ...ROTULO });
crua('suino-outros', 'Carne suína', '155 14 0 11 0', 'suina suino', /(?:picanha|alcatra|carne).*suin/, { ...ROTULO });

// ---------- boi ----------
classe = 'carne';

fora('hot sabor', /\bsabor\b/, { setor: 'mercearia padaria bebidas' });
crua('charque', 'Charque', '215 16 0 16.8 0', 'charque jerked seca', /charque|jerked|carne seca/, { setor: 'carnes frios outros mercearia', ...ROTULO });
crua('figado', 'Fígado bovino', '141 20.7 1.1 5.4 0', 'figado', /figado/);
crua('bucho', 'Bucho', '85 12.1 0 3.7 0', 'bucho', /bucho/, { fraca: true, ...USDA });
crua('lingua', 'Língua bovina', '215 17.1 0 15.8 0', 'lingua', /lingua.*bovin|^lingua/);
crua('rabo', 'Rabo bovino', '218 15.8 0 17.2 0', 'rabo rabada', /\brab(?:o|ada)\b/, { com: 0.45, ...USDA });
fora('mocoto', /mocoto/);
crua('ossobuco', 'Ossobuco', '142 21.6 0 5.5 0', 'ossobuco', /ossobuco/, { com: 0.6 });
crua('chuleta', 'Chuleta', '223 20.1 0 15.2 0', 'chuleta tibone t', /^chuleta|tibone|t ?bone/, { com: 0.75, ...USDA });
crua('prime-rib', 'Prime rib', '322 16.3 0 27.9 0', 'prime', /prime ribs?/, { com: 0.83, ...USDA });
crua('costela-janela', 'Costela janela', '324 16.2 0 28.4 0', 'costela', /costela.*janela/, { com: 0.48, ...USDA });
crua('costela', 'Costela bovina', '358 16.7 0 31.8 0', 'costela', /costela/, { com: 0.73 });
crua('patinho', 'Patinho', '133 21.7 0 4.5 0', 'patinho', /patinho/);
crua('acem-moido', 'Acém moído', '137 19.4 0 5.9 0', 'acem', /acem.*moid|moid.*acem/);
crua('coxao-mole', 'Coxão mole', '169 21.2 0 8.7 0', 'coxao', /coxao mole/);
crua('carne-moida', 'Carne moída', '216 15 1.5 17 -', 'moida', /moida/, { ...ROTULO });
crua('acem', 'Acém', '144 20.8 0 6.1 0', 'acem', /\bacem\b/);
crua('coxao-duro', 'Coxão duro', '148 21.5 0 6.2 0', 'coxao', /coxao duro/);
crua('lagarto', 'Lagarto', '135 20.5 0 5.2 0', 'lagarto', /lagarto/);
crua('musculo', 'Músculo', '142 21.6 0 5.5 0', 'musculo', /musculo/);
crua('cupim', 'Cupim', '221 19.5 0 15.3 0', 'cupim', /cupim/);
crua('fraldinha', 'Fraldinha', '221 17.6 0 16.1 0', 'fraldinha', /fraldinha/);
crua('maminha', 'Maminha', '153 20.9 0 7 0', 'maminha', /^maminha/);
crua('picanha', 'Picanha', '213 18.8 0 14.7 0', 'picanha', /^picanha/);
crua('alcatra', 'Alcatra', '163 21.6 0 7.8 0', 'alcatra baby', /alcatra|baby beef/);
crua('aranha', 'Aranha bovina', '148 20.5 0 6.8 0', 'aranha', /^aranha/, { ...ROTULO });
crua('cordao-mignon', 'Cordão de filé mignon', '216 18 0 16 0', 'cordao', /cordao.*mignon/, { ...ROTULO });
crua('mignon', 'Filé mignon', '143 21.6 0 5.6 0', 'mignon', /mignon/);
crua('capa-file', 'Capa de filé', '217 19.2 0 15 0', 'capa', /capa de file/);
crua('contra-file', 'Contrafilé', '206 21.2 0 12.8 0', 'contra contrafile ancho chorizo', /contra ?file|bife ancho|chorizo/);
crua('paleta', 'Paleta bovina', '141 21 0 5.7 0', 'paleta peixinho', /paleta|peixinho/);
crua('peito-bovino', 'Peito bovino', '259 17.6 0 20.4 0', 'peito', /peito.*bovin/);

// ---------- leite, iogurte e queijo ----------
classe = 'leite';

const pote = (id, nome, valores, se, o = {}) => a(id, nome, valores, 'iogurte iogurtes activia danone coalhada skyr yopro', se, o);
const PROTEICO = { grupo: 'iogurte-proteico', rica: true, ...ROTULO };
pote('parmalat-fit-liquido', 'Iogurte com proteína', '- 5 - - -', /iogurte liquido.*parmalat fit/, PROTEICO); // os "10g" são do copo de 200 g
pote('parmalat-fit', 'Iogurte com proteína', '- 8.3 - - -', /parmalat fit.*\b120 ?g/, PROTEICO);
pote('vigor-protein', 'Iogurte com proteína', '- 10 - - -', /vigor protein/, PROTEICO);
pote('yopro', 'Iogurte com proteína', '- 6 - - -', /\byopro\b/, { especial: 'declara', ...PROTEICO });
pote('iogurte-proteico', 'Iogurte com proteína', '- 5 - - -', /(?:iogurte|danone).*(?:protei|\bprotn?\b|whey|parmalat fit)/, { especial: 'declara', ...PROTEICO });
a('trio-whey', 'Iogurte com proteína', '- 6.9 - - -', 'whey', /trio whey/, PROTEICO);

fora('leite', /leite (?:de )?(?:condensado|coco|rosas|colonia|soja|magnesia|aveia|amendoas?|castanha|arroz|facial)\b|\b(?:soy|soja|creme|doce|sobremesa|biscoito|bolo|balas?|sabonete|bronzeador)\b/);
a('composto-molico', 'Composto lácteo', '360 24 - - -', 'molico', /molico (?:fibras|zero lactose)/, { un: 'g', ...ROTULO });
a('composto-ninho', 'Composto lácteo', '447 13 53 20 3.1', 'leite', /^leite em po zero lactose nestle/, { un: 'g', grupo: 'composto-lacteo', ...ROTULO });
a('leite-po-semi', 'Leite em pó semidesnatado', '427 29.1 45.5 14.1 0', 'leite', /^leite.*\bpo\b.*(?:semi ?desnatado|adulto)/, { un: 'g', grupo: 'leite-po', ...ROTULO });
a('leite-po-desnatado', 'Leite em pó desnatado', '362 32.5 53 0.9 0', 'leite', /^leite.*\bpo\b.*(?:desnatado|molico)/, { un: 'g', grupo: 'leite-po-desnatado' });
a('leite-po', 'Leite em pó', '497 25.2 39.2 26.9 0', 'leite', /^leite (?:em )?po\b/, { un: 'g' });
a('composto-lacteo', 'Composto lácteo', '447 13 53 20 3.1', 'composto', /composto lacteo/, { un: 'g', ...ROTULO });
a('leite-fermentado', 'Leite fermentado', '70 1.9 15.7 0.1 0', 'leite yakult chamyto', /leite ferment|^yakult|^chamyto/, { nao: /protein|whey|iogurte/ });
fora('leite', /sabor|chocolate|achocolatado|morango|cabra/);
const CAIXA = /^(?:caixa com \d+ )?leite\b/;
a('leite-desnatado', 'Leite desnatado', '31 3 4.7 0 0', 'leite', CAIXA, { un: 'ml', tambem: /(?<!semi ?)(?<!parcialmente )desnat|molico|magro/, nao: /semi ?desnat|semi desnat/, grupo: 'leite', ...ROTULO });
a('leite', 'Leite', '57 3 4.5 3 0', 'leite', CAIXA, { un: 'ml', ...ROTULO });

fora('iogurte danone activia', /^(?:biscoito|barra|sorvete|bala|creme|hidratante|bebida|composto|papinha)/);
pote('skyr', 'Skyr', '74 9.4 4.2 2 -', /skyr/, { ...ROTULO });
pote('grego-vigor-zero', 'Iogurte grego', '67 6.7 - - -', /grego.*(?:vigor zero|zero.*vigor)/, { grupo: 'iogurte-grego', ...ROTULO });
pote('grego-vigor', 'Iogurte grego', '151 5.1 - - -', /grego.*vigor/, { grupo: 'iogurte-grego', ...ROTULO });
pote('iogurte-grego', 'Iogurte grego', '128 3.4 14 6.5 0', /grego/, { ...ROTULO });
pote('iogurte-natural', 'Iogurte natural', '51 3.6 1.9 3 0', /natural|coalhada/, { nao: /\b(?:mel|cenoura|laranja|ameixa|coco|morango|granola|jamava 150|graos|tangerina|gengibre|batido)\b/ });
pote('iogurte', 'Iogurte', '70 2.5 9.7 2.3 0.2', /^(?:iogurte|activia|danone)/);
a('petit-suisse', 'Petit suisse', '121 5.8 18.5 2.8 0', 'petit danoninho chambinho', /petit (?:suisse|batavinho|chambinho)|^danoninho|^chambinho/, { un: 'g', nao: /ice|gateau/ });

fora('queijo queijos mussarela mucarela requeijao', /^(?!queijos?\b|mussarela|mucarela|mozz?arell?a|requeij|creme (?:de )?queijo|cream|ricota|cottage)|^queijo.*(?:burrata|fondue)|fondue|^creme|tabua|ralador|sorvete/);
a('cream-cheese', 'Cream cheese', '257 4.7 4 24.7 -', 'cream', /cream cheese/, { un: 'g', setor: 'frios', ...ROTULO });
a('requeijao-pro', 'Requeijão com mais proteína', '185 17 - - -', 'requeijao', /^requeijao tirolez pro\b/, { un: 'g', fraca: true, ...ROTULO });
a('requeijao-tirolez', 'Requeijão', '240 5.7 - - -', 'requeijao', /^requeij.*tirolez/, { un: 'g', grupo: 'requeijao', ...ROTULO });
a('requeijao', 'Requeijão', '257 9.6 2.4 23.4 0', 'requeijao requeijap', /^requeij/, { un: 'g', nao: /amido|culinari|arca de noe|\breke\b|cheddar/ });
fora('requeijao requeijap', /^requeij/);
a('cottage', 'Cottage', '73 9.5 3.1 2.5 -', 'cottage', /cottage/, { un: 'g', ...ROTULO });
a('ricota', 'Ricota', '140 12.6 3.8 8.1 0', 'ricota', /^(?:queijo )?ricota/, { un: 'g' });
const queijo = (id, nome, valores, se, o = {}) => a(id, nome, valores, 'queijo queijos mussarela mucarela mozzarela mozzarella mozarela', se, { un: 'g', setor: 'frios outros mercearia', ...o });
queijo('queijo-processado', 'Queijo processado', '258 11 8.8 19 -', /processado|polenguinho|sandwich|sabor|cheddar/, { ...ROTULO });
queijo('queijo-ralado', 'Queijo ralado', '400 28 - - -', /ralado/, { nao: /parmesao/, ...ROTULO }); // pode misturar queijo mais úmido
queijo('parmesao', 'Queijo parmesão', '453 35.6 1.7 33.5 0', /parmesao/, { nao: /gouda|reino/ });
queijo('coalho', 'Queijo coalho', '342 22.5 0.7 27 0', /coalho/, { ...ROTULO });
queijo('provolone', 'Queijo provolone', '363 23 0 30 0', /provolone/, { ...ROTULO });
queijo('gouda', 'Queijo gouda', '340 23.3 0 27.3 0', /gouda/, { ...ROTULO });
queijo('gorgonzola', 'Queijo gorgonzola', '369 19 1 32 0', /gorgonzola|\bazul\b|blue/, { nao: /faixa azul/, ...ROTULO });
queijo('camembert', 'Queijo brie', '300 19.8 0.5 24.3 0', /brie|camembert/, { ...USDA });
queijo('emmental', 'Queijo suíço', '393 27 1.4 31 0', /emmental|suico|gruyere/, { ...USDA });
queijo('minas-frescal', 'Queijo minas frescal', '264 17.4 3.2 20.2 0', /frescal/);
queijo('minas-meia-cura', 'Queijo meia cura', '321 21.2 3.6 24.6 0', /meia cura|colonial|montanhes/);
queijo('minas-padrao', 'Queijo minas padrão', '373 21.2 3.6 32 0', /minas/, { ...ROTULO });
queijo('bufala-bom-destino', 'Queijo de búfala', '282 19 - - -', /bufala.*bom destino/, { grupo: 'mussarela-bufala', ...ROTULO });
queijo('mussarela-bufala', 'Queijo muçarela de búfala', '310 13 0 27.6 0', /bufala/, { ...ROTULO });
queijo('mussarela', 'Queijo muçarela', '330 22.6 3 25.2 0', /mussarela|mucarela|mozz?arell?a/);
queijo('queijo-prato', 'Queijo prato', '360 22.7 1.9 29.1 0', /\bprato\b|estepe|reino/);

// ---------- cereais, massas e farinhas ----------
classe = 'cereal';

a('macarrao-lentilha', 'Macarrão de lentilha', '261 24 - 3.1 -', 'macarrao', /macarrao.*lentilha/, { un: 'g', ...ROTULO });
a('macarrao-grao-de-bico', 'Macarrão de grão-de-bico', '- 15 - - -', 'macarrao', /macarrao.*grao/, { un: 'g', rica: true, ...ROTULO });
fora('macarrao', /instantaneo|lamen|miojo|cup|talharim ao|molho|sabor|yakisoba|arroz|milho|queijo|bolonhesa|sem gluten/);
a('macarrao', 'Macarrão', '371 10 77.9 1.3 2.9', 'macarrao', /^macarrao/, { un: 'g', nao: /bifum|oriental|gnoc/ });
fora('aveia', /^(?!aveia|farelo|farinha|flocos)|bebida|leite|biscoito|mingau/);
a('aveia', 'Aveia', '379 13.2 67.7 6.5 9.1', 'aveia', /aveia/, { un: 'g' });
a('quinoa', 'Quinoa', '368 13.8 64.2 6.1 7', 'quinoa', /^quinoa/, { un: 'g', ...USDA });
a('farinha-integral', 'Farinha de trigo integral', '320 10 64 2.2 11', 'farinha', /^farinha.*trigo.*integral/, { un: 'g', ...ROTULO });
a('farinha-trigo', 'Farinha de trigo', '360 9.8 75.1 1.4 2.3', 'farinha', /^farinha.*(?:trigo|\b101\b)/, { un: 'g' });
a('farinha-lactea', 'Farinha láctea', '415 11.9 77.8 5.8 1.9', 'farinha', /^farinha lactea/, { un: 'g' });
a('farinha-rosca', 'Farinha de rosca', '371 11.4 75.8 1.5 4.8', 'farinha', /^farinha (?:de )?rosca/, { un: 'g' });
a('farinha-mandioca', 'Farinha de mandioca', '361 1.6 87.9 0.3 6.4', 'farinha', /^farinha.*mand/, { un: 'g', nao: /temp/ });
a('farinha-milho', 'Farinha de milho', '351 7.2 79.1 1.5 5.5', 'farinha flocao', /^farinha.*milho|^flocao de milho/, { un: 'g', nao: /temp/ });
a('fuba', 'Fubá', '353 7.2 78.9 1.9 4.7', 'fuba', /^fuba/, { un: 'g' });
a('arroz-integral', 'Arroz integral', '360 7.3 77.5 1.9 4.8', 'arroz', /^arroz.*integral/, { un: 'g', nao: /graos|cereais|pronto|vapza|cozido|biscoito/ });
a('arroz', 'Arroz', '358 7.2 78.8 0.3 1.6', 'arroz', /^arroz/, { un: 'g', nao: /doce|pronto|vapza|cozido|carreteiro|risoto|graos|cereais|bebida|farinha|tempero|flocos|crispies|caramelizado|coz ?sab|cozinha facil/ });
a('canjica', 'Canjica', '358 7.2 78.1 1 5.5', 'canjica', /^canjica/, { un: 'g', nao: /vapza|cozida|doce/ });
a('acucar', 'Açúcar', '387 0.3 99.5 0 0', 'acucar', /^acucar/, { un: 'g', nao: /baunilha|confeit|light|impalpavel|colorido|mascarado/ });
a('oleo', 'Óleo vegetal', '884 0 0 100 0', 'oleo', /^oleo (?:de )?(?:soja|girassol|milho|canola|algodao)/, { un: 'ml', densidade: 0.92, nao: /ozonizado/ });
a('azeite', 'Azeite', '884 0 0 100 0', 'azeite', /^azeite/, { un: 'ml', densidade: 0.92, nao: /dende|composto/ });

/** Palavra -> as regras que ela pode disparar, na ordem em que foram escritas. */
const POR_PALAVRA = new Map();
REGRAS.forEach((r, i) => {
  r.i = i;
  for (const w of r.chave) POR_PALAVRA.set(w, [...(POR_PALAVRA.get(w) ?? []), r]);
});

// o Savegnago abrevia e troca letra: "Coxa Fgo", "Iorgute", "Iog Grego"
const ABREVIADO = [[/\bfgo\b/g, 'frango'], [/\b(?:iog|iorgurte|iorgute)\b/g, 'iogurte'], [/\bmand\b/g, 'mandioca'], [/^danone iogurte/, 'iogurte danone']];

/**
 * A regra que reconhece um produto.
 * @param {{ n: string, s?: string, un: 'g'|'ml'|'un'|null }} p nome sem acento, setor do mercado e unidade da embalagem
 * @returns a linha da tabela, ou null se o produto não é comida desta tabela
 */
export function alimentoDe({ n, s, un }) {
  if (s === 'pet' || s === 'limpeza') return null;
  let nome = n;
  for (const [de, para] of ABREVIADO) nome = nome.replace(de, para);
  const candidatas = new Set();
  for (const w of nome.split(' ')) for (const r of POR_PALAVRA.get(w) ?? []) candidatas.add(r);
  if (!candidatas.size) return null;
  for (const r of [...candidatas].sort((x, y) => x.i - y.i)) {
    if (r.setor && s && !r.setor.split(' ').includes(s)) continue;
    if (r.un && un && r.un !== un) continue;
    if (!r.se.test(nome) || r.nao?.test(nome) || (r.tambem && !r.tambem.test(nome))) continue;
    return r.id ? r : null;
  }
  return null;
}

/** Todos os alimentos da tabela. */
export const ALIMENTOS = REGRAS.filter((r) => r.id);

// as palavras com que a tabela chama as comidas: "queijo" é nome de comida, "isolado" é só um detalhe do rótulo
const NOMES = new Set();
for (const r of ALIMENTOS) {
  r.busca = normalizar(`${r.nome} ${r.grupo}`);
  for (const w of r.busca.split(' ')) if (w.length > 2) NOMES.add(w);
}
const conhecidas = new Map();
/** A palavra é o nome (ou o começo do nome) de alguma comida da tabela? */
export function ehComida(w) {
  if (!conhecidas.has(w)) conhecidas.set(w, NOMES.has(w) || (w.length > 3 && [...NOMES].some((n) => n.startsWith(w))));
  return conhecidas.get(w);
}
