// Quanto custa o quilo da PROTEÍNA (ou da fibra, do carboidrato…) de um produto, que não é o preço do quilo dele:
// é o preço da embalagem dividido pelos gramas de proteína que ela tem, sem contar osso, casca e óleo da lata.
// O que é cada produto e o teor de cada comida vêm de src/alimentos.js; aqui se descobre quanta comida há na embalagem.

import { alimentoDe } from './alimentos.js';
import { extrairGramatura } from './gramatura.js';
import { setorDe } from './texto.js';

