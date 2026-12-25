// Lupa: lê o código de barras de um produto (EAN-13, EAN-8 e UPC-A) num quadro da câmera.
//
// 1. Acha onde há muitas bordas paralelas: em cada ladrilho da imagem, para que lado o cinza muda.
// 2. Atravessa cada mancha dessas com algumas linhas, já na direção certa, e tira o perfil claro/escuro.
// 3. Em cada perfil, acha onde cada dígito começa: pelas bordas, se dá para contá-las; senão, seguindo o desenho.
// 4. Compara cada dígito com o desenho dele borrado e com a tinta mais grossa ou mais fina, e soma as linhas.
// Só entrega quando todos os dígitos ganham com folga, a paridade e o verificador fecham e mais de uma linha concorda:
// ler errado mostra o preço de outro produto.

/** O último dígito confere com os outros? "7891000100103" -> true. Vale para 8, 12, 13 e 14 dígitos. */
export function digitoCerto(codigo) {
  if (!/^(\d{8}|\d{12,14})$/.test(codigo)) return false;
  let soma = 0;
  for (let i = 0; i < codigo.length; i++) soma += Number(codigo[codigo.length - 1 - i]) * (i % 2 ? 3 : 1);
  return soma % 10 === 0;
}

