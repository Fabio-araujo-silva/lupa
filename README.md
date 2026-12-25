# Lupa

Ofertas de mercado e de farmácia em São Carlos, conferidas contra o histórico de preços guardado aqui mesmo.
Para cada oferta a Lupa diz se o desconto é de verdade, se o "de" foi inflado, se é o preço de sempre, se a
embalagem encolheu (reduflação) e se o mesmo produto sai mais barato em outra loja.

No topo da tela você escolhe o modo. Ofertas, busca, comparação e carrinho são só daquele lado:

- **Mercado**: Savegnago, Atacadão, Tenda e Americanas (loja on-line).
- **Farmácia**: Drogaria São Paulo (a loja do Centro), Farmácia Rosário e Farmácia Nissei (nas duas últimas, o
  preço do site, para entrega).

No ar em **https://lupa-fabio-araujo.vercel.app** (ver "Na nuvem", abaixo). Também roda inteira no PC.

## Rodar

```
npm install
npm start          # http://127.0.0.1:4141
```

Ou dê dois cliques em `iniciar.bat`.

Com o servidor ligado, a coleta roda uma vez por dia, a partir das 6h, em pedaços que continuam de onde
pararam (se o PC desligar no meio, ela retoma). A primeira coleta de todas as lojas leva uns 30 minutos; as
seguintes, menos. O histórico só se forma se o servidor ficar ligado: dá para pô-lo no Agendador de Tarefas do
Windows ("ao fazer logon", rodando o `iniciar.bat`), mas isso não vem configurado.

- `node coletar.js`: coleta uma vez e sai (`--so=rosario,nissei` limita às lojas citadas). O banco do PC é de um programa
  por vez: feche a Lupa antes.
- `npm run demo`: abre com 120 dias de histórico **simulado** (banco separado em `dados/pg-demo`, faixa "SIMULADO" na tela).
  Use `LUPA_PORTA=4142` para rodar ao lado do servidor real.
- `npm run historico`: copia o histórico de preços inteiro para arquivos CSV (ver "O histórico é para sempre").
- `npm test`: os testes.

## Como o veredito sai

- **De verdade / baixou**: o preço está abaixo do que o produto costuma custar aqui.
- **Desconto inflado**: o "de" anunciado está acima do preço que o produto de fato tinha.
- **Só no cartaz (preço de sempre)**: anunciado como oferta, mas é o preço habitual.
- **Encolheu**: a embalagem diminuiu e o preço por kg/L subiu.
- **Conferindo**: ainda não há histórico. O veredito preliminar sai com 5 dias de coleta e o firme com 14.

Ninguém precisa fazer nada para o veredito mudar: a coleta diária grava o preço de cada dia e o veredito
é recalculado a cada visita (`src/veredito.js`). A referência é a mediana no tempo dos últimos 90 dias
(o preço que valeu na maior parte dos dias). Dois casos já saem como "Só no cartaz" antes dos 5 dias: o
mesmo preço visto antes de a loja chamá-lo de oferta, e o preço "de" que subiu de um dia para o outro.

**Comparação entre lojas** (útil já no primeiro dia): o mesmo código de barras nas outras lojas do mesmo modo.
Para não comparar coisas diferentes com o mesmo código, os preços só entram na comparação se a diferença
for menor que 3 vezes e, quando as duas embalagens têm peso no nome, se o peso diferir no máximo 12%. Em
farmácia o limite é de 6 vezes, com o tamanho igual nos dois nomes: genérico varia muito de uma para a outra.
Ainda assim, um mesmo código de barras pode ser uma embalagem diferente: a ficha mostra o nome de cada uma.

**O que está em falta**: o site do Savegnago troca o preço do que acabou por outro (o pão de R$ 12,95 aparece a R$ 9,50).
O que o site disse fica guardado, mas o que se julga e se mostra é o último preço de quando havia (`src/falta.js`).

**O que se vende por peso** (carne, queijo, fruta): a loja anuncia o quilo, e a Lupa mostra o preço da bandeja ou da peça,
com o peso que o carrinho da própria loja usa. Quando esse peso muda, o histórico passa inteiro para o de hoje: uma bandeja
maior não é aumento. A tabela `pesos` diz qual era o de cada época.

## O mais barato por um critério

A caixa de busca e o agente do carrinho também entendem pedidos assim. A resposta é uma lista de produtos soltos,
para você escolher o que vai para o carrinho:

- **"proteína por kg mais barata da cidade"**: a ordem é a do preço do quilo **da proteína**, e não do quilo da
  comida. O feijão de R$ 5,99 o quilo tem 213 g de proteína, então o quilo da proteína dele sai por R$ 28. Vale
  também para fibra, carboidrato e caloria.
- **"arroz mais barato"**, **"cerveja em promoção"**, **"café até 20 reais"**, **"leite no Tenda"**.

É regra, e não IA: funciona sem conta e não gasta nada (`src/criterio.js`). O teor de cada alimento é o da tabela
TACO (Unicamp), da USDA ou do rótulo, só da parte que se come, sem osso, casca e óleo da lata (`src/alimentos.js`,
`src/nutrientes.js`). É uma estimativa: de uma marca para outra muda um pouco.

## O carrinho

Escreva a lista do jeito que você fala ("1kg de arroz, leite x2, 30 ovos, nescau") e escolha: tudo em uma loja só, ou cada
coisa onde estiver mais barata.

- **Com conta**, quem lê a lista é a IA; do 25º item em diante, e para quem não entrou, são regras (`src/pedido-simples.js`).
  Elas entendem quantidade, tamanho, marca, plural, erro de digitação e o nome que se fala: bolacha, miojo, pasta de dente.
  Cabem 100 itens.
- **A marca pedida vem de quem a tem**, mesmo que a loja sem ela tenha outra mais barata; em "um mercado só", ganha quem
  a tem. A troca mostra duas mais baratas de outra marca.
- **O tamanho vem antes do preço**: 1 kg de arroz não vira o pacote de 5 kg porque o quilo dele sai mais barato. Saco de lixo,
  copo e pote se comparam por unidade, e não pelos litros que cabem.
- **O que você escolhe à mão** (na busca, na ficha ou na pesquisa) entra como é. Na loja que não o vende, fica o mesmo código
  de barras ou, se não houver, o nome mais parecido. Essa troca nunca muda o tipo do produto, o que ele anuncia não ter (sem
  açúcar, sem lactose, sem gás), o detalhe que faz dele outra compra (tamanho da fralda, FPS, voltagem) nem o tamanho em mais
  de três vezes. Sem ninguém assim, a loja não tem, e a tela diz (`src/equivalentes.js`).

## Na loja, com o produto na mão

O botão ao lado da busca abre a câmera e lê o código de barras. Também dá para digitar os números ou escolher uma foto.
Depois a Lupa pergunta em que loja você está (e lembra por 30 minutos) e mostra, nesta ordem:

1. o histórico de preços;
2. os similares mais baratos, nesta loja e nas outras. De remédio, só os de mesma substância, dose e forma;
3. o mesmo produto nas outras lojas, de mercado e de farmácia.

- **O preço é o do site da loja.** O da prateleira pode ser outro.
- **A leitura é feita no próprio aparelho** (`web/js/leitor.js`): a imagem da câmera não sai dele. O Safari do iPhone não
  tem leitor de código embutido, então a Lupa tem o dela. A câmera só abre em `https://` ou no próprio PC.
- **Se a loja não tem o produto no catálogo do dia**, a Lupa pergunta ao site dela na hora (`src/na-loja.js`). O Tenda e a
  Rosário não respondem por código de barras. A Nissei só o mostra na página do produto: a Lupa abre até cinco, das de
  nome mais parecido.
- **Etiqueta da balança** (começa com 2) é um número interno da loja. Para esses produtos, busque pelo nome.
- Os códigos são guardados sem os zeros da frente, porque cada loja os escreve de um jeito (`src/codigo.js`).

## O histórico é para sempre

Cada preço que a Lupa vê fica guardado, com o "de", o selo, o preço de atacado e se havia estoque. Nada disso é
apagado, para que dê para comparar o preço de hoje com o de daqui a dez anos.

- Preço igual ao de ontem só estica o período; preço diferente abre outro. Quatro meses depois de terminar, o período
  vai para um formato umas cinco vezes menor (`precos_antigos`). A troca só vale se o que se lia antes e o que se lê depois
  forem iguais. Quem quer o passado lê a visão `historico`, que junta os dois (`src/historico.js`).
- O próprio banco recusa apagar essas tabelas: nem um erro no código nem um `DELETE` digitado sem querer passam.
- Nome, código de barras, tamanho e peso antigos também ficam (`nomes`, `embalagens`, `pesos`): o preço de 2026 só diz
  alguma coisa se der para saber de que produto era.
- Ao fazer contas direto no banco, só use preço com `disponivel = 1` (o do que está em falta pode ser inventado pelo site).
  Dia sem período é dia em que o produto não foi visto; `coletas` diz se a loja foi lida.
- Na ficha do produto, "Tudo" vai até o primeiro dia; com mais de três anos, mostra o preço médio de cada mês.

`npm run historico` copia tudo para `dados/historico` (ou para a pasta que você disser): CSV comprimido, um arquivo de
preços por ano, para abrir em Python, R ou Excel. O `LEIA-ME.txt` que vai junto explica cada coluna e traz um exemplo
de análise. Com o `DATABASE_URL` do site em `.env.local`, a cópia é a do site. Vale rodar de vez em quando para uma pasta
fora do PC (`npm run historico -- "G:/Meu Drive/Lupa"`): se um dia o banco sumir, a história não some junto. Ano que já
terminou não é copiado de novo. Cada pasta é a cópia de um banco só: nem outro banco, nem o mesmo com menos história,
substituem uma cópia boa.

## Modo farmácia

- **"De" de remédio quase sempre é alto.** Ele costuma ser o preço máximo da tabela do governo, então "60% off" é
  o normal. A Lupa só chama de oferta confirmada o que caiu em relação ao que a própria farmácia cobrava.
- **Remédio se acha pela substância.** A Drogaria São Paulo arquiva cada um pelo princípio ativo; a Lupa aprende
  daí que Novalgina é dipirona e usa isso para ler os nomes das outras (`src/principios.js`, `src/remedio.js`).
- **O carrinho não troca remédio.** Dose, forma (comprimido, gotas, pomada), liberação prolongada e versão infantil
  têm de bater; se não houver igual, ele diz que não achou. Sem dose no pedido, usa a mais comum e avisa para
  conferir (`src/carrinho-farmacia.js`). A Lupa compara preços: não indica remédio nem substitui a receita.
- **Preço de clube e de convênio (PBM) fica de fora**: não vale para qualquer pessoa.
- **Como se lê cada site**: a Drogaria São Paulo tem a API de catálogo da VTEX, como o Savegnago; a Rosário e a
  Nissei têm a página da categoria e um pedido JSON só de preços, para até 180 produtos de uma vez
  (`src/mercados/vitrine.js`). Depois da primeira coleta, o preço do que já é conhecido se atualiza todo dia, e o
  catálogo é relido em rodízio, um sétimo por dia, atrás de produto novo.
- **O código de barras da Nissei chega aos poucos.** O site só o mostra na página de cada produto, e a Lupa abre no máximo 200
  por dia, começando pelos que as outras farmácias também parecem vender. Até lá, o produto fica fora da comparação.
- **Quem não entrou**: Drogasil e Droga Raia recusam leitura automática; a Pague Menos pede, no `robots.txt`, que
  robôs não usem a API dela.

## Busca com IA

A busca entende o que a pessoa quis dizer: "nescal" traz Nescau primeiro e depois os outros
achocolatados; "bombril" traz lã de aço. Cada busca nova faz uma chamada ao Claude
(`claude-opus-5-5`, esforço baixo); o resultado fica guardado no banco, e repetir a busca não custa nada.
Custo estimado: 3 a 4 centavos de real por busca nova. Para gastar menos, `LUPA_IA_MODELO=claude-haiku-5-5`.

Depois, o Claude confere o que o nome achou (o "juiz", `julgar` em `src/ia.js`): miojo sabor picanha, Sazón
picanha e hambúrguer de picanha não são picanha; o desengordurante Mr. Músculo não é músculo. Cada veredito
fica na tabela `vereditos_ia` (pergunta + produto), então cada produto é julgado uma vez por busca; produto novo
no catálogo é julgado na próxima busca. No agente do carrinho o item é julgado à risca e os parecidos, à parte,
aceitando substituto. Grupo que fica vazio faz a Lupa perguntar direto aos sites, com a grafia que a IA corrigiu.

No modo farmácia as instruções são outras (`src/ia-farmacia.js`): remédio com receita só aparece quando pedido
pelo nome; busca por sintoma ("dor de cabeça") traz só o que é de venda livre.

Sem credencial, a busca funciona em modo simples: corrige digitação e reconhece marcas, mas não entende
descrições como "coisa pra fazer brigadeiro". Para ligar a IA:

```
ant auth login        # ou defina ANTHROPIC_API_KEY num .env nesta pasta
```

Se o Claude Code avisar que o `/login` dele está vencendo ou acabou, rode `/login` antes: senão ele pode
passar a usar esta credencial, cobrando a conversa na conta do Console.

`LUPA_IA=off` desliga a IA de vez.

No site público a IA só atende quem entrou com o Google (o login da vitrine fabio-araujo), com um limite de
buscas novas por pessoa por dia (`LUPA_IA_LIMITE`, 20). Buscas que alguém já fez saem do banco para todos,
de graça, com ou sem login.

## Desempenho

Meta: 60 quadros por segundo nesta máquina (i3-1005G1, Chrome com a aceleração de hardware desligada).

- O vidro tem três níveis (`cheio`, `fosco`, `leve`). Sem placa de vídeo a Lupa escolhe o `leve` sozinha,
  e um vigia rebaixa o nível se os quadros caírem abaixo de 50 por segundo.
- As listas são "em janela": só as fileiras perto da tela existem na página. Por isso o Ctrl+F do navegador
  não acha cartões fora da tela: para isso existe a busca.
- As fotos pesadas (as do Tenda, por exemplo) viram miniaturas locais de 168 px (`dados/miniaturas`, precisa do `sharp`, que é
  opcional; sem ele as fotos vêm do site).

## Dados

O banco é Postgres. No PC, sem `DATABASE_URL`, é o Postgres embutido (PGlite) em `dados/pg`, sem instalar
nada; com `DATABASE_URL`, é o Postgres dessa URL (o Neon, no site público).

- `node scripts/migrar-sqlite.js [arquivo]`: copia um banco antigo em SQLite (`dados/lupa.db`, de antes da
  mudança para Postgres) para o banco atual. Pode rodar de novo: o que já está lá não é duplicado.

## Na nuvem (Vercel + Neon)

- A tela é a pasta `web/`, servida como site estático. A API inteira é uma função (`api/[...rota].js`) que
  usa as mesmas rotas do servidor do PC (`src/app.js`).
- A coleta é a função `api/cron/coletar.js`. O agendador da Vercel a chama de manhã (`vercel.json`,
  `crons`); cada chamada trabalha uns 4 minutos, guarda onde parou e chama a próxima até acabar.
- São três horários porque a Vercel corta a função que chama a si mesma muitas vezes seguidas (erro 508), e
  uma manhã inteira não cabe numa corrente só: o segundo, uma hora depois, continua de onde o primeiro parou.
  Quando a corrente quebra, a hora e o motivo ficam no banco (`meta.coleta_parou`).
- A loja que terminou com falhas é visitada de novo 3 horas depois, só no que faltou. Se o site recusar
  várias vezes (403 ou 429), a Lupa para e deixa a loja em paz até essa visita ou o dia seguinte, que começa pelo
  que ficou para trás.
- Da nuvem, o Tenda não abre a página de cada produto. A promoção que some da lista dele só se sabe que acabou quando o
  produto volta a aparecer; até lá, depois de dois dias, a Lupa para de chamá-la de oferta.
- **O que cabe no plano grátis**: a Neon dá 1 GB de disco e 5 GB de saída por mês; sem saída, o banco para até o mês
  virar. Por isso a coleta compara os preços dentro do banco e só recebe de volta o que mudou, e o catálogo da busca
  (uns 8 MB por modo) só é relido quando a loja foi conferida de novo; entre uma visita e outra ele fica no Runtime
  Cache da Vercel (`src/catalogo.js`). Com 80% do disco cheio, o dono vê um aviso na janelinha da coleta, e
  `/api/saude` diz sempre quanto já foi usado.
- Só os e-mails em `LUPA_ADMINS` trocam a loja e mandam coletar.
- Variáveis: ver `.env.example`. Push na `main` publica.

## Créditos do vidro

- Lucas Romero: anatomia das camadas, brilho por sombra interna, curva de mola.
- Chris Feijoo (kube.io): borda em squircle e refração de Snell como mapa de deslocamento.
