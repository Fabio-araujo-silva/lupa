// O que a Farmácia Rosário e as Farmácias Nissei têm em comum: a lista de produtos é uma página HTML sem
// preço, e o preço vem depois, num pedido JSON à parte, para centenas de produtos de uma vez.
//
// Por isso a coleta do dia não relê o catálogo inteiro:
//   precos  o preço de tudo o que a Lupa já conhece (poucos pedidos, todo dia);
//   lista   as páginas do catálogo, em rodízio: um sétimo das categorias por dia (todas na primeira
//           coleta). É o que acha produto novo.

