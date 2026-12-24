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

