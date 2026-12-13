# Lupa

Ofertas do Savegnago, do Atacadão e do Tenda em São Carlos, conferidas contra o histórico de preços
guardado aqui mesmo. Para cada oferta a Lupa diz se o desconto é de verdade, se o "de" foi inflado, se é o
preço de sempre, se a embalagem encolheu (reduflação) e se o mesmo produto sai mais barato em outro mercado.

## Rodar

```
npm install
npm start          # http://127.0.0.1:4141
```

Ou dê dois cliques em `iniciar.bat`.

Com o servidor ligado, a coleta roda uma vez por dia, a partir das 6h. Uma coleta completa dos três
mercados leva uns 30 minutos. O histórico só se forma se o servidor ficar ligado: dá para pô-lo no
Agendador de Tarefas do Windows ("ao fazer logon", rodando o `iniciar.bat`), mas isso não vem configurado.

- `node coletar.js`: coleta uma vez e sai.
- `npm run demo`: abre com 120 dias de histórico **simulado** (banco separado, faixa "SIMULADO" na tela).
  Use `LUPA_PORTA=4142` para rodar ao lado do servidor real.
- `npm test`: os testes (53).

## Como o veredito sai

- **De verdade / baixou**: o preço está abaixo do que o produto costuma custar aqui.
- **Desconto inflado**: o "de" anunciado está acima do preço que o produto de fato tinha.
- **Só no cartaz (preço de sempre)**: anunciado como oferta, mas é o preço habitual.
- **Encolheu**: a embalagem diminuiu e o preço por kg/L subiu.
- **Conferindo**: ainda não há histórico. O veredito preliminar sai com 5 dias de coleta e o firme com 14.

**Comparação entre mercados** (útil já no primeiro dia): o mesmo código de barras nos outros mercados.
Para não comparar coisas diferentes com o mesmo código, os preços só entram na comparação se a diferença
for menor que 3 vezes e, quando as duas embalagens têm peso no nome, se o peso diferir no máximo 12%.
Ainda assim, um mesmo código de barras pode ser uma embalagem diferente: a ficha mostra o nome de cada uma.

## Busca com IA

A busca entende o que a pessoa quis dizer: "nescal" traz Nescau primeiro e depois os outros
achocolatados; "bombril" traz lã de aço. Cada busca nova faz uma chamada ao Claude
(`claude-opus-5-5`, esforço baixo); o resultado fica guardado no banco, e repetir a busca não custa nada.
Custo estimado: 3 a 4 centavos de real por busca nova. Para gastar menos, `LUPA_IA_MODELO=claude-haiku-5-5`.

Sem credencial, a busca funciona em modo simples: corrige digitação e reconhece marcas, mas não entende
descrições como "coisa pra fazer brigadeiro". Para ligar a IA:

```
ant auth login        # ou defina ANTHROPIC_API_KEY num .env nesta pasta
```

Se o Claude Code avisar que o `/login` dele está vencendo ou acabou, rode `/login` antes: senão ele pode
passar a usar esta credencial, cobrando a conversa na conta do Console.

`LUPA_IA=off` desliga a IA de vez.

## Desempenho

Meta: 60 quadros por segundo nesta máquina (i3-1005G1, Chrome com a aceleração de hardware desligada).

- O vidro tem três níveis (`cheio`, `fosco`, `leve`). Sem placa de vídeo a Lupa escolhe o `leve` sozinha,
  e um vigia rebaixa o nível se os quadros caírem abaixo de 50 por segundo.
- As listas são "em janela": só as fileiras perto da tela existem na página. Por isso o Ctrl+F do navegador
  não acha cartões fora da tela: para isso existe a busca.
- As fotos do Tenda viram miniaturas locais de 168 px (`dados/miniaturas`, precisa do `sharp`, que é
  opcional; sem ele as fotos vêm do site).

## Dados

- `dados/lupa.db`: o banco (SQLite). Cópias de segurança em `dados/backup/`.
- Na primeira vez, o histórico do `mercado-otimizador` (se existir ao lado) é importado.

## Créditos do vidro

- Lucas Romero: anatomia das camadas, brilho por sombra interna, curva de mola.
- Chris Feijoo (kube.io): borda em squircle e refração de Snell como mapa de deslocamento.
