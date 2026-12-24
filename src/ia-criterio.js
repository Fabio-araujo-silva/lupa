// O pedaço das instruções da busca que fala do critério ("o mais barato", "em promoção", "a proteína mais barata").
// É o mesmo no mercado e na farmácia. O que a pessoa diz com todas as letras já sai de src/criterio.js, sem IA;
// aqui chega o que ela diz de outro jeito ("ganhar massa gastando pouco").

export const CRITERIO = `"ordenar": como a lista deve vir.
- "relevancia": o normal, quando a pessoa só disse o que quer.
- "preco": ela quer a embalagem que custa menos ("o whey de menor valor", "algo até 10 reais").
- "unidade": ela quer o que sai mais barato por quilo, litro ou unidade ("arroz que rende mais", "fralda econômica").
- "desconto": ela quer o que está em promoção.
- "nutriente": ela quer comparar comidas pelo preço da proteína, da fibra, do carboidrato ou da caloria que vem na embalagem, que não é o preço do quilo da comida ("ganhar massa gastando pouco", "o que rende mais proteína"). Aí "grupos" traz só as comidas que ela citou ("peito de frango", "ovo"), uma por grupo; se ela não citou nenhuma, "grupos" fica vazio e o programa compara todas as comidas do catálogo.

"nutriente": "proteina", "fibra", "carboidrato" ou "kcal" quando "ordenar" é "nutriente"; senão, null.`;
