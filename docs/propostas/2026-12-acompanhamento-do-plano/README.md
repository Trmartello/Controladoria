# Proposta: Acompanhamento do plano (objetivo → indicador → projeto)

Situação: **Fase 1 implementada no PR #195** (2026-12-21, só leitura; ver `CLAUDE.md` › Acompanhamento do plano). Fases 2 e 3 não implementadas. Marco de restauração antes
de começar: `antes-acompanhamento-do-plano` = `main` em
`0b9ce134141e0ffb6609e7b587d46111b932588c`, mais o backup nativo do MySQL na Railway do mesmo dia (id `5a5a54f3-c281-4cdd-b388-09465fa06478`, 1.736 MB)
(ver `docs/PONTOS-DE-RESTAURACAO.md` › Marcos nomeados).

## De onde veio

O cliente mandou o post de um produto de mercado ("BPE", tela "Plano estratégico 2027": objetivo →
KR → projeto, com progresso, confiança, orçamento e uma pauta de atenção) e pediu a comparação
com o nosso site. O link do Instagram não abriu na sessão (domínio bloqueado e exige login); a
comparação foi feita pela imagem, que mostra a tela inteira.

## O que já temos (com outros nomes)

| Na imagem | No sistema |
|---|---|
| Objetivo | Escolha da Cascata (horizonte × driver × eixo, com a renúncia) |
| KR | Indicador em Metas (meta × real mensal, sentido, métrica-âncora), ligado às escolhas que mede (`indicador_cascata`) |
| Projeto | Projeto → frente → ação (5W2H); a frente executa a escolha (`iniciativa.cascata_id`) |
| Orçamento | Investimentos (`investimento`: valor, situação, realizado), ligado ao projeto |
| Visão do todo | Matriz de Execução (Cascata, um horizonte por vez, em tabela) e Painel |

O que falta não é cadastro, é a LEITURA numa tela só, e quatro peças de modelo.

## O que falta, por ordem de valor

1. **Tela de Acompanhamento em árvore**: eixo → escolha → indicadores → projetos, com barras de %,
   cabeçalho de números e árvore lateral que filtra.
2. **Pauta de atenção automática**: ação atrasada, indicador abaixo da meta ou em risco, projeto
   sem dono, escolha sem projeto, projeto sem indicador, investimento aprovado sem realizado,
   indicador sem real do mês.
3. **Vínculo direto projeto → indicador** ("o que este projeto pretende mover"), com contribuição
   esperada. Hoje os dois só se encontram pela escolha.
4. **Progresso % do indicador**: precisa de **valor inicial**. Hoje é só atingiu × não atingiu.
5. **Confiança do indicador** (no ritmo / atenção / em risco), declarada na atualização do mês, com
   comentário e histórico.
6. **Orçamento no cartão do projeto** (previsto, aprovado, realizado, data da atualização, ganhos
   previstos) e **aba Financeiro**.
7. **Bloqueado / Aguardando aprovação** no projeto, com motivo e data.
8. Detalhes: carimbo "Dados até", filtro por trimestre, premissas do plano recolhíveis.

## Fases

- **Fase 1 — só leitura, sem tabela nova**: itens 1 e 2, com os vínculos que já existem.
- **Fase 2 — modelo**: itens 3, 4, 5 e 7 (campos e tabelas novos, todos opcionais).
- **Fase 3 — financeiro**: itens 6 e 8 (lê Investimentos; acrescenta a data da última atualização).

Nenhuma fase apaga tela ou dado, nem toca Projeção/DRE/desafio (regra dos lançamentos intocados).
Uma fase por PR, com ponto de restauração; revert isolado se não agradar.

## Decisões do cliente para a Fase 2 (2026-12-22)

1. Valor inicial: **vazio até preencher**, sem sugestão.
2. Vínculo projeto → indicador: **sugestão pela escolha, confirmada uma a uma, e manual**.
3. Confiança: **no lançamento do real do mês**, em Metas, com comentário e histórico.
4. Entrega: **um PR por item** (1 valor inicial/% → 2 vínculo → 3 confiança → 4 Bloqueado/Aguardando).
5. Bloqueado/Aguardando como marca à parte; % da escolha = média do progresso dos indicadores (recomendação mantida).

Item 1 (valor inicial e progresso): prévia aprovada e implementado — ver `CLAUDE.md` › Acompanhamento do plano.
Item 2 (vínculo projeto → indicador): prévia aprovada e implementado — idem.
Item 3 (confiança no lançamento do real): prévia aprovada e implementado — idem.
Item 4 (Bloqueado / Aguardando aprovação, marca à parte com motivo e data): prévia aprovada e implementado — idem.
Com ele, a Fase 2 está completa; a Fase 3 (financeiro) espera decisão do cliente.

## Decisões que estavam pendentes (antes da Fase 2)

1. **Valor inicial** dos indicadores existentes: fica "—" até alguém preencher; sugerir o real do
   ano anterior só com confirmação.
2. **"Projeto sem indicador"** na pauta: propor o vínculo pela escolha que a frente executa; cada
   sugestão só vale confirmada.
3. **Bloqueado / Aguardando aprovação**: marca à parte (motivo + data) por cima do status
   calculado das ações, que continua como é (`consolidarProjetos`).
4. **% do objetivo** nas prévias = média do progresso dos seus indicadores (alternativa: pesar
   também o andamento dos projetos).

## Prévias (números ilustrativos; textos das escolhas = cascata H1 real do Corporativo)

1. Acompanhamento — ![](1-acompanhamento.jpg)
2. Financeiro — ![](2-financeiro.jpg)
3. Janela do indicador (valor inicial, progresso, confiança, projetos que o movem) — ![](3-indicador.jpg)
4. Cartão do projeto no Plano de ação (pretende mover, Bloqueado, orçamento) — ![](4-projeto.jpg)
5. Celular — ![](5-celular.jpg)

As prévias foram feitas injetando HTML estático no próprio site local (mesmo cabeçalho e CSS),
sem alterar código.
