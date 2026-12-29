# Pontos de restauração — um por PR mesclado

Pedido do cliente (2026-11-27): "a cada PR que subir, registre uma posição atual do sistema
para podermos resgatar se houver a necessidade". Cada linha abaixo é um PR mesclado no `main`
(= produção na Railway), com o **estado do sistema logo antes dele** e o SHA da mescla.

O ponto de restauração é o **SHA da coluna "Estado antes"**: um commit do `main`, que fica no
histórico para sempre (o `main` não é reescrito). A linha de um PR entra no próprio PR, com o
"antes" já conhecido; o SHA da mescla é completado no PR seguinte.

Etiquetas git (`restauracao/pr-NNN`) seriam o atalho natural, mas o proxy das sessões do Claude
recusa enviar etiqueta ao GitHub (HTTP 403, só a branch de trabalho passa). Se quiser tê-las,
quem tem acesso ao repositório cria todas de uma vez com o script no fim deste documento.

## Como voltar

**Desfazer UM PR, mantendo os que vieram depois** (o caminho normal):

```bash
git fetch origin main && git checkout -B volta-pr-NNN origin/main
git revert -m 1 <SHA da mescla do PR NNN>     # cria um commit que desfaz só aquele PR
# rodar as suítes, abrir PR "Reverte #NNN", mesclar
```

Foi assim que o #153 e o #154 foram desfeitos no #155.

**Voltar o sistema inteiro para um ponto** (descarta tudo o que veio depois — só em emergência):
abrir na Railway › Deployments o deploy daquele ponto e usar *Redeploy* (volta a tela em
minutos, sem mexer no git); depois, com calma, reverter no git os PRs posteriores, do mais
novo para o mais velho, para o `main` voltar a bater com o que está no ar.

**O banco não volta junto com o código.** O `database/migrate.php` só ACRESCENTA (cria tabela,
coluna, carga) e nunca apaga lançamento — regra do cliente de 2026-11-26, provada por
`testes/lancamentos_intocados.php`. Voltar o código deixa as tabelas novas sem uso, o que é
inofensivo. A coluna "Banco" diz quais PRs mexeram em `database/`: ao reverter um deles,
confira se a carga/estrutura precisa de algum ajuste manual (nenhum dado lançado é apagado).

## Marcos nomeados

Além da linha por PR, um ponto pode ganhar NOME quando o cliente pede para marcar um momento
antes de uma mudança grande ("faça uma marcação para que, se precisar olhar este ponto atual,
seja possível" — 2026-12-21). O marco é um SHA completo do `main`, que nunca é reescrito.

| Marco | Data | Por quê | Código (SHA completo do `main`) | Banco |
|---|---|---|---|---|
| **antes-acompanhamento-do-plano** | 2026-12-21 | Último estado antes das três fases do Acompanhamento do plano (objetivo → indicador → projeto, pauta de atenção, confiança, financeiro). Avaliação e prévias em [`docs/propostas/2026-12-acompanhamento-do-plano/`](propostas/2026-12-acompanhamento-do-plano/README.md). É o que está no ar desde o PR #192 (05/12). | `0b9ce134141e0ffb6609e7b587d46111b932588c` | Backup nativo do volume do MySQL na Railway, feito em 2026-12-21 com o nome "Antes do Acompanhamento do plano - 2026-12-21 (main 0b9ce13)" (Railway › MySQL › Backups), id `5a5a54f3-c281-4cdd-b388-09465fa06478`, 1.736 MB, sem expiração |

**Ver o sistema como estava no marco** (sem mexer em nada):

```bash
git fetch origin main
git worktree add ../controladoria-marco 0b9ce134141e0ffb6609e7b587d46111b932588c
# subir o PHP local apontando para essa pasta (receita em CLAUDE.md › Rodando localmente)
```

**Voltar o código ao marco:** reverter, do mais novo para o mais velho, os PRs mesclados depois
dele (a tabela abaixo diz quais), ou, em emergência, usar *Redeploy* na Railway › Deployments
no deploy do commit `0b9ce13`.

**Voltar o banco ao marco** substitui o banco INTEIRO pelo do dia do backup, e tudo o que foi
lançado depois se perde. Só com decisão explícita do cliente: Railway › MySQL › Backups ›
o backup acima › *Restore*. Para recuperar UM valor, nunca restaurar o banco inteiro.

## Tabela

| PR | Data | O que entrou | Estado antes (restaurar para) | Mescla (reverter) | Banco (`database/`) |
|---|---|---|---|---|---|
| #218 | 2026-12-29 | Planilha de Excel com todos os planos de ação de todos os negócios (só ADMIN, só leitura): `/api/relatorio/planos-de-acao` | `4268514423` | (no PR seguinte) | — |
| #217 | 2026-12-27 | Revisão de meta com aprovação: mudar ou apagar meta já preenchida pede justificativa e a aprovação de um administrador; meta vazia continua livre. Nenhuma meta lançada muda na implantação | `e9ef6120e2` | `4268514423` | duas tabelas novas (`meta_revisao`, `meta_revisao_item`), vazias. Voltar o código mantém as metas aprovadas |
| #216 | 2026-12-27 | Tratamento do desvio (PDCA) do indicador fora da meta: botão na pauta do Acompanhamento e janela com causas, ações, verificação, giros e histórico. Não muda meta nem realizado | `1aefea6236` | `e9ef6120e2` | quatro tabelas novas (`desvio`, `desvio_giro`, `desvio_causa`, `desvio_acao`), vazias, e `comentario.ref_tipo` aceita DESVIO |
| #215 | 2026-12-27 | BSC nos eixos (Cadastros › Eixos e Acompanhamento agrupado por perspectiva) e ficha do indicador (responsável, tolerância, tipo, fonte, fórmula); bateria paralela em `testes/paralelo/` | `4bbb3dabd9` | `1aefea6236` | colunas novas em `eixo` e `indicador`, vazias, e a perspectiva dos seis eixos (uma vez) |
| #214 | 2026-12-24 | Regra: ação com nome digitado que não é usuário é cobrada do gestor do negócio (relatório do disparo, aviso do gestor, página das ações sem responsável e pauta do Acompanhamento); sem responsável fica só a de "Quem?" em branco ou de plano sem gestor | `fd49e1a70c` | `4bbb3dabd9` | — |
| #213 | 2026-12-23 | Distribuição da meta por regional (Agro, provisória) retirada do sistema; o desenho e as regras ficam no tema 15 do backlog. As três tabelas `regional_*` continuam nas bases existentes, sem uso | `38463f0ff7` | `fd49e1a70c` | `schema.sql`, `migrate.php` (só deixam de criar e carregar; nada é apagado) |
| #212 | 2026-12-23 | E-mail diário do relatório com a lista das ações abertas sem responsável, por negócio, com o motivo e o link "Abrir ação"; o filtro «Sem usuário» do Plano de ação acha também a de nome digitado que não é usuário | `347cb5fdc6` | `38463f0ff7` | — |
| #211 | 2026-12-23 | Metas: cabeçalho da tabela fixo no topo e barra de rolagem lateral sempre visível no pé da janela (`rolagem.js`) | `579716077f` | `347cb5fdc6` | — |
| #210 | 2026-12-23 | Metas: a confiança do indicador é obrigatória — a faixa fica até a resposta (a atualização automática a apagava), com selo "Confiança pendente" na linha e na pauta do Acompanhamento; e o texto de abertura explica os dois percentuais | `6776f3fc24` | `579716077f` | — |
| #209 | 2026-12-23 | Metas: valores dos meses inteiros na tabela (a largura do campo vem do número) e o botão Revisar embaixo do Editar e do Excluir | `37b1d431d9` | `6776f3fc24` | — |
| #208 | 2026-12-23 | Metas, cartões das âncoras, Matriz de Execução e Acompanhamento: dois percentuais no ano em execução — "100% até jan" (meses com realizado contra a meta deles; dá a cor e o "na meta") e "8% do ano"; a meta do ano fica sempre cheia | `8b6bd40951` | `37b1d431d9` | — |
| #207 | 2026-12-23 | Metas: no ano em execução o realizado é só a soma dos meses — valor anual antigo não aparece mais no total com os meses em branco (o valor continua guardado) | `0266bb662a` | `8b6bd40951` | — |
| #206 | 2026-12-23 | Acompanhamento: larguras das três colunas — pauta de atenção encostada na borda direita com a largura do texto, 2ª coluna conforme o conteúdo e o espaço extra para a 1ª; duas colunas com a pauta embaixo entre 768 e 1099 px | `269f1b9410` | `0266bb662a` | — |
| #205 | 2026-12-23 | Acompanhamento, Fase 2 item 4: impedimento do projeto — Bloqueado / Aguardando aprovação com motivo e data, à parte do status (Editar projeto, selo e faixa no cartão, selo na frente, pauta e cartão "Projetos no plano"); cartões do Acompanhamento em três colunas com largura pelo conteúdo | `d453f2abb3` | `269f1b9410` | sim — tabela nova `projeto_impedimento` (só acrescenta) |
| #204 | 2026-12-22 | Só documentação: tema 14 no backlog do site (BSC nos eixos, ficha do indicador, tratamento do desvio, revisão de meta) e as prévias | `a90ad9a348` | `d453f2abb3` | — |
| #203 | 2026-12-22 | Acompanhamento, Fase 2 item 3: confiança do indicador declarada ao lançar o real do mês em Metas (faixa, selo e histórico); selo, comentário e "Confiança: em risco/atenção" no Acompanhamento | `0fd583ad3f` | `a90ad9a348` | sim — tabela nova `indicador_confianca` (só acrescenta) |
| #202 | 2026-12-22 | Acompanhamento: cartões redistribuídos (REAL · META · ATINGIDO lado a lado, progresso e vínculos num rodapé, colunas aproximadas e "Pauta de atenção" alinhada com a coluna dela) | `edfb3cefce` | `0fd583ad3f` | — |
| #201 | 2026-12-22 | Acompanhamento, Fase 2 item 2: vínculo projeto → indicador (Editar projeto com sugestões pela escolha, Confirmar/Dispensar/ligar à mão, contribuição esperada); chips "Movido por"/"Pretende mover" e duas regras âmbar na pauta | `5fd4a1b716` | `edfb3cefce` | sim — tabela nova `projeto_indicador` (só acrescenta) |
| #200 | 2026-12-22 | Acompanhamento, Fase 2 item 1: valor inicial do indicador (Metas › Editar indicador) e barra "do valor inicial à meta" + "Progresso dos indicadores" na escolha | `d1f5fd755b` | `5fd4a1b716` | sim — colunas `indicador.valor_inicial` e `valor_inicial_ref` (só acrescenta, NULL) |
| #199 | 2026-12-22 | Acompanhamento: ao rolar, o subtítulo "Indicadores que medem…" / "Frentes que executam…" fica fixo logo abaixo do título do eixo | `f31b1ea138` | `d1f5fd755b` | — |
| #198 | 2026-12-22 | Acompanhamento: abrir a tela ou trocar de negócio (ou de horizonte) recolhe todos os eixos; o estado não fica mais guardado no navegador | `5705215ecb` | `f31b1ea138` | — |
| #197 | 2026-12-22 | Acompanhamento: a renúncia aparece dentro de cada escolha; subtítulos "Indicadores que medem" e "Frentes que executam" com destaque e contagem; sem a árvore verde: contagem no título de cada eixo, expansor por eixo (Expandir/Recolher todos) e título do eixo fixo ao rolar | `aebcbd0dc0` | `5705215ecb` | — |
| #196 | 2026-12-22 | Escolha e renúncia em tópicos (texto com "- " vira lista no Acompanhamento e na Cascata); pauta de atenção como última coluna das linhas de indicadores e frentes, com os pontos gerais numa faixa no topo; Hub do Planejamento removido do sistema (e o checklist do `/api/contexto`) e Cadastros fora do menu lateral (só a engrenagem) | `7743659459` | `aebcbd0dc0` | — |
| #195 | 2026-12-21 | Acompanhamento do plano — Fase 1, só leitura: escolha da cascata → indicadores que a medem → frentes que a executam, cartões, árvore que filtra e pauta de atenção (primeiro item de Estratégia); rota `GET /api/acompanhamento` | `76d122b682` | `7743659459` | — |
| #194 | 2026-12-21 | Registro da correção do serviço `backup` da Railway (comando de restauração no cron trocado por `./cli/backup.sh`, Volume em `/backups`, primeira execução provada) — só documentação; a correção em si foi na Railway | `59ee2921d4` | `76d122b682` | — |
| #193 | 2026-12-21 | Marco nomeado "antes-acompanhamento-do-plano" (código + backup do banco) e a proposta do Acompanhamento do plano com as prévias — só documentação | `0b9ce13414` | `59ee2921d4` | — |
| #192 | 2026-12-05 | Registro no backlog da Controladoria: desenvolver o plano de trabalho (plano de negócio) da área para 2027 | `f0cc5e12d1` | `0b9ce13414` | backlog_registros.php |
| #191 | 2026-12-05 | Registros no backlog pedidos no chat: `database/backlog_registros.php` (uma linha por pedido, gravada uma vez pelo migrate; cria a área que faltar; não duplica texto) — registros da Controladoria: desafiar as áreas do ADM a montar o plano de trabalho com redução de despesas, e levantamento de custos da Pecuária; quebras de linha valem na fila | `2b8ad0109f` | `f0cc5e12d1` | migrate.php (passo dos registros); backlog_registros.php |
| #190 | 2026-12-05 | Áreas internas do Corporativo e backlog no Plano de ação: seletor "Plano de trabalho" dentro do Corporativo (Direção + 6 áreas, cadastro em Cadastros › Configurações, vínculo por usuário), plano 2027 próprio por área e o backlog como 5ª origem da fila "Aguardando plano de ação"; negócios e Direção inalterados | `231968cf42` | `2b8ad0109f` | schema.sql (tabelas `area_interna`, `usuario_area`, `backlog_item`; `planejamento` ganha escopo AREA, `area_interna_id`, `area_chave` e a chave única refeita); migrate.php; areas_internas_2027.php (carga) |
| #189 | 2026-12-04 | Lista das ações sem responsável (só ADMIN, só leitura): `/api/relatorio/acoes-sem-responsavel`, com o mesmo critério do relatório do disparo — negócio, ciclo, projeto, frente, ação, nome digitado em "Quem?", situação e prazo | `e7c64ee654` | `231968cf42` | — |
| #188 | 2026-12-03 | Distribuição da meta por regional da Agropecuária (provisório, controle paralelo à Projeção): DRE da Agro com Regional 1, 2, 3 e Sem regional editáveis (valor ou %, até a conta reduzida), A distribuir, Restaurar sugestão, filiais de cada regional marcadas na tela e links do painel de oportunidades | `0af1f399ad` | `e7c64ee654` | schema.sql (tabelas `regional_filial`, `regional_cadastro`, `regional_distribuicao`); regional_agro_filiais_2027.php (carga) |
| #187 | 2026-12-02 | Bloqueio dos lançamentos por negócio na Projeção: cartão em Cadastros › Configurações (só ADMIN muda; Bloquear/Liberar todos), faixa na tela, negócio só leitura para todos menos o ADMIN e o servidor recusa as gravações (423) | `2ed17a6dcf` | `0af1f399ad` | schema.sql (tabela `negocio_bloqueio_lancamento`) |
| #186 | 2026-12-02 | Planilha do rateio administrativo de 02/12 — −R$ 36,03 → −36,06 mi, só o 5203 Diretoria Administrativa (−29.208, distribuído pelo critério; Copérdia no desafio R$ 40,26 → 40,23 mi) | `b16ef145fb` | `2ed17a6dcf` | rateio_adm_2027.php |
| #185 | 2026-12-01 | Todo percentual com duas casas decimais na Projeção e no Painel: A.V., Margem Bruta, Desp./ROL, Margem Líquida, Reajuste, variações, premissas e diretrizes (a meta "2%" e a taxa da CBS ficam como estão); planilha do rateio dos negócios de 02/12 — −R$ 37,01 → −37,53 mi, só o 5151 (Agropecuária −514.628; Copérdia no desafio R$ 40,77 → 40,26 mi) | `1b8b907a27` | `b16ef145fb` | rateio_negocios_2027.php |
| #184 | 2026-11-30 | 2ª versão das planilhas de rateio de 30/11 — administrativo −R$ 36,18 → −36,03 mi (+153.200) e negócios −R$ 37,18 → −37,01 mi (+173.300), mesmos centros e regras; Copérdia no desafio R$ 40,45 → 40,77 mi (1,15%) | `927e1a43df` | `1b8b907a27` | rateio_adm_2027.php, rateio_negocios_2027.php |
| #183 | 2026-11-30 | Multas não se repetem ("Cortar em 2027" a 100%; Copérdia R$ 40,13 → 40,25 mi); visão "Distribuição ADM pelo histórico" (chave acima da DRE, sessão de cada um); planilhas de rateio de 30/11 — administrativo −R$ 36,62 → −36,18 mi (+440.227) e negócios −R$ 36,94 → −37,18 mi (5112 de volta na Pecuária; 5163 pelo critério 8, Agro e Super; −239.697) | `72861c4a5b` | `927e1a43df` | migrate.php, desafio_multas_2027.php, rateio_adm_historico.php, rateio_adm_2027.php, rateio_negocios_2027.php |
| #182 | 2026-11-30 | Janela dos apontamentos: o formulário do novo apontamento fica atrás do botão "+ Novo apontamento" (aberto direto só em linha sem apontamento), com Cancelar | `b845f579d2` | `72861c4a5b` | — |
| #181 | 2026-11-30 | Análise por conta reduzida: 168 apontamentos marcados a verificar (cortar, repete?, reduzir pela mediana das filiais, receita que não se repete); opção A — a genérica da linha cede o considerado (Copérdia 1,02% → 1,13%); textos dos 19 pontos da varredura corrigidos (valores em dobro) | `b5ad33095c` | `b845f579d2` | migrate.php, desafio_reduzidas_2027.php, desafio_pontos_verificar_2027.php, desafio_pontos_verificar_2027_correcao.php |
| #180 | 2026-11-30 | Apontamentos: cada clique no gráfico já grava (sem "Gravar os meses"), "↺ Reiniciar análise" zera o valor e volta o % da confiança, % rápido 100/75/50/25 e a origem do valor (meses, sugestão ou digitado) | `b2e1ceaee3` | `b5ad33095c` | — |
| #179 | 2026-11-30 | Só a marca "⚠ Verificar" já grava o apontamento (título padrão, valor zero) e o "Salvar" da janela grava o apontamento do formulário junto com o comentário | `bd60c130e3` | `b2e1ceaee3` | — |
| #178 | 2026-11-30 | Pontos a verificar com o negócio: marca ⚠ nos apontamentos ("✓ Verificado", selo âmbar, quadro e Corporativo), 41 pontos da revisão e da varredura (Copérdia 0,96% → 1,02%), PPR como decisão da empresa | `78f5a7fb41` | `bd60c130e3` | schema.sql, migrate.php, desafio_pontos_verificar_2027.php |
| #177 | 2026-11-30 | Mapeamento das oportunidades: 164 apontamentos sugeridos no desafio 2027, com os meses acima do padrão já marcados (Copérdia 0,04% → 0,96%), apaga o desafio digitado antes; considerado editável em reais | `32f9b74030` | `78f5a7fb41` | schema.sql, migrate.php, desafio_apontamentos_2027.php |
| #176 | 2026-11-29 | Apontamentos do desafio (valor × % considerado, meses marcados no gráfico), quadro abaixo da DRE e Copérdia × 2% no Corporativo; gráfico mês a mês também nas oportunidades; histórico mensal 2024–2025 | `9fe7678bc4` | `32f9b74030` | schema.sql, migrate.php, dre_historico_2024_2025.php |
| #175 | 2026-11-29 | Comentários na coluna Desafio (triângulo, balão, janela) e risquinho só onde o negócio alterou a proposta | `f859834323` | `9fe7678bc4` | schema.sql |
| #174 | 2026-11-29 | Só documentação: regra permanente da distribuição dos rateios ao vivo | `be01f7617d` | `f859834323` | — |
| #173 | 2026-11-27 | DRE nas cores da marca: zebra verde-clara, borda verde no hover, setinhas verdes e a coluna Desafio em verde (sem o azul) | `b722f813ed` | `be01f7617d` | — |
| #172 | 2026-11-27 | Rateio corporativo administrativo (16.1): planilha de 27/11, −R$ 36.619.882,83 (14 centros mudaram; +R$ 394.154,50 de resultado) | `2e8c94ef5c` | `b722f813ed` | rateio_adm_2027.php |
| #171 | 2026-11-27 | Rateio corporativo negócio (14.3): planilha de 27/11, −R$ 36.944.068,77 (seis centros mudaram; +R$ 734.641 de resultado) | `d4ef48d039` | `2e8c94ef5c` | rateio_negocios_2027.php |
| #170 | 2026-11-27 | "Resultado 2026 × 2027": quadro do ano e cartão do desafio num só no negócio (visão sintética e detalhada); as duas colunas comparadas destacadas | `a51cdb24d4` | `d4ef48d039` | — |
| #169 | 2026-11-27 | Padrão visual das tabelas da Projeção (cores da marca, fonte grande, zebra, borda no hover) e "Comparar a proposta com" à direita | `62dcf36f5b` | `a51cdb24d4` | — |
| #168 | 2026-11-27 | "Diretrizes de pessoal" (simulador + pessoas e benefícios num cartão, custo por diretriz) e cabeçalhos com fundo no Corporativo | `4de0a11697` | `62dcf36f5b` | — |
| #167 | 2026-11-27 | Cartão do desafio: "Comparar a proposta com" (desafio, real + realista, real + plan.), variação em %, rateios em itálico | `fbb0bd2c77` | `4de0a11697` | — |
| #166 | 2026-11-27 | Quadro do ano e cartões do desafio = reflexo da DRE (receita bruta sem PIS/COFINS, colunas de 2026, rateios abertos, Corporativo em blocos, fonte grande) | `e6dc74bdc7` | `fbb0bd2c77` | — |
| #165 | 2026-11-27 | Pontos de restauração sem etiqueta (o proxy recusa) e memória da sessão — só documentação | `87d26713f7` | `e6dc74bdc7` | — |
| #164 | 2026-11-27 | Quadro do ano: Resultado do negócio (14) no lugar do após impostos (11); registro dos pontos de restauração | `7395b88fca` | `87d26713f7` | — |
| #163 | 2026-11-26 | Desafio no modo apresentação, somado no Corporativo e com risquinho de efeito | `d8d5b97a6b` | `7395b88fca` | — |
| #162 | 2026-11-26 | Simulador: impacto também em quem digitou o pessoal, e o detalhe de pessoal | `541476513f` | `d8d5b97a6b` | — |
| #161 | 2026-11-26 | Simulador de diretrizes, PPR fixo e diretriz editável pelo administrador | `9615cfaea0` | `541476513f` | schema.sql |
| #160 | 2026-11-26 | Quadro do ano: "Comparar com: Desafio 2027", com a Proposta e a diferença | `b21af45118` | `9615cfaea0` | — |
| #159 | 2026-11-26 | Comparar com a Proposta 2027: só ADMIN, e só sem o modo apresentação | `d12796d524` | `b21af45118` | — |
| #158 | 2026-11-26 | Quadro do ano: comparar 2026 com a Proposta 2027, em todos os indicadores | `6b5185b632` | `d12796d524` | — |
| #157 | 2026-11-26 | Modo apresentação também esconde a coluna Desafio da DRE | `3024bca8a1` | `6b5185b632` | — |
| #156 | 2026-11-26 | Agrupamento de negócios para todo perfil com dois ou mais negócios | `c3eab884d8` | `3024bca8a1` | — |
| #155 | 2026-11-26 | Reverte #153 e #154; regra e prova: atualização não muda número lançado | `3c6300af1a` | `c3eab884d8` | — |
| #154 | 2026-11-26 | CLAUDE.md: perguntas do modo apresentação e da Cascata respondidas | `819efa390d` | `3c6300af1a` | — |
| #153 | 2026-11-26 | DRE: Ctrl + clique marca linhas para chamar a atenção | `2837bad977` | `819efa390d` | — |
| #152 | 2026-11-26 | Plano de ação expansível e Diagnóstico em modo apresentação | `ffd2dcccde` | `2837bad977` | schema.sql |
| #151 | 2026-11-26 | Matriz de Execução: a escolha em primeiro plano | `aece72656c` | `ffd2dcccde` | — |
| #150 | 2026-11-26 | DRE compacta e zebrada: cabe na tela de baixa resolução | `fde7d152d8` | `aece72656c` | — |
| #149 | 2026-11-25 | DRE: Margem Bruta, Desp./ROL e Margem Líquida (%) com a Proposta | `f9134e4dd5` | `fde7d152d8` | — |
| #148 | 2026-11-25 | Rateio corporativo negócio de 2027 com a planilha de 25/11 (−R$ 37,68 mi) | `ab0bbb0b73` | `f9134e4dd5` | rateio_negocios_2027.php |
| #147 | 2026-11-25 | Rateio corporativo administrativo de 2027 com a planilha pronta (−R$ 37,01 mi) | `5c69a80d85` | `ab0bbb0b73` | rateio_adm_2027.php |
| #146 | 2026-11-25 | Depreciação (8.10) editável em todos os negócios | `e3c2958c8f` | `5c69a80d85` | — |
| #145 | 2026-11-25 | Desafio da administração conta a conta, na coluna Desafio da DRE (só ADMIN) | `49cd462632` | `e3c2958c8f` | schema.sql |
| #144 | 2026-11-25 | Pessoal 2027: base sem a 3419, a 3398 e a 3339, projetadas para o ano | `fba6362931` | `49cd462632` | — |
| #143 | 2026-11-25 | Desafio: a coluna Proposta acompanha a DRE em tempo real, faturamento sem a CBS | `1cd6923b81` | `fba6362931` | — |
| #142 | 2026-11-25 | Projeção: atalho "Digitar no total do negócio" no aviso do modo por filial | `51070ef5aa` | `1cd6923b81` | — |
| #141 | 2026-11-25 | Rateio corporativo administrativo de 2027 com a planilha nova (−R$ 37,7 mi) | `f16eaeb63f` | `51070ef5aa` | rateio_adm_2027.php |
| #140 | 2026-11-25 | DRE: aviso de líquido negativo também no Corporativo e moldura verde dos cartões | `6ad916516a` | `f16eaeb63f` | — |
| #139 | 2026-11-25 | Cabeçalho da DRE grudado também no celular | `4ea9d7b3ce` | `6ad916516a` | — |
| #138 | 2026-11-25 | Resultado negativo destacado dentro da DRE; cabeçalho verde-claro / vermelho-claro | `7832743441` | `4ea9d7b3ce` | — |
| #137 | 2026-11-25 | Oportunidades em jan–corte × ano anterior, % de margem bruta no desafio, topos fixos e pre | `381f88b33a` | `7832743441` | — |
| #136 | 2026-11-24 | %; campos do desafio extra em amarelo/Quadro do ano com seletor de linha e R$ / %; campos  | `94c21dd271` | `381f88b33a` | — |
| #135 | 2026-11-24 | Rateio Matriz/Central zerado no planejado, recarga de outubro do Qlik e planilhas dos rate | `0a326a0def` | `94c21dd271` | dre_2026_fechamento_10_r2.php, dre_filiais_acerto_2026_10.php, migrate.php |
| #134 | 2026-11-24 | DRE em três níveis, antes × depois da reforma, desafio extra dos administradores e notas m | `ca9e8e7d85` | `0a326a0def` | schema.sql |
| #133 | 2026-11-24 | Rateios de 2027 travados (16.1, 14.3, 14.2), seletor de negócios com caixas e depreciação  | `925732b08e` | `ca9e8e7d85` | rateio_adm_2027.php, rateio_financeiro_2027.php, rateio_negocios_2027.php |
| #132 | 2026-11-23 | Corporativo: agrupar negócios (só leitura); totais nos questionamentos e nos juros | `83be304b2b` | `925732b08e` | — |
| #131 | 2026-11-23 | Oportunidades: Considerar/Desconsiderar em todas as linhas, sem o selo, com os períodos | `ee52ddb01d` | `83be304b2b` | — |
| #130 | 2026-11-23 | Desafio: despesas operacionais acompanham a receita (só para cima) | `7edfcde066` | `ee52ddb01d` | desafio_2027.php |
| #129 | 2026-11-23 | Depreciação 2027 regravada sem o grupo contábil 1272 dos bens | `a24f839ff9` | `7edfcde066` | depreciacao_2027.php |
| #128 | 2026-11-23 | Depreciação 2027 carregada na 8.10 (conta 3128), por negócio, filial e mês, sem edição | `8d85b02358` | `a24f839ff9` | depreciacao_2027.php, migrate.php, schema.sql |
| #127 | 2026-11-23 | Pessoal 2027: a conta reduzida 3227 (acerto do PPR) sai da base, no negócio e nas filiais | `68008ebd08` | `8d85b02358` | — |
| #126 | 2026-11-23 | CLAUDE.md: resumo do que vale hoje na Projeção 2027 | `364214872f` | `68008ebd08` | — |
| #125 | 2026-11-23 | Projeção volta a jan–out realizado + nov–dez planejado; Leite responde às premissas | `08f8157d75` | `364214872f` | desafio_2027.php |
| #124 | 2026-11-23 | Projeção: base de 12 meses (nov/25–out/26) e desafio 2027 calculado com drivers | `13f022021f` | `08f8157d75` | desafio_2027.php, dre_2025_11_12.php, migrate.php |
| #123 | 2026-11-23 | Projeção: confirma o sinal invertido; Postos de leite a R$ 0,055/L | `0ac1f686d1` | `13f022021f` | — |
| #122 | 2026-11-23 | Oportunidades em 12 meses e avaliação Considerar/Desconsiderar dos itens | `ae990535ea` | `0ac1f686d1` | dre_eventos_2025_11_12.php, dre_nivel3_12m_2026_10.php, migrate.php … |
| #121 | 2026-11-23 | PPR com teto da diretriz e questionamentos 2025 × 2026 nas oportunidades | `ebd481dac2` | `ae990535ea` | dre_nivel3_2025_10.php, migrate.php |
| #120 | 2026-11-23 | Número de salários do PPR vira campo, como os da diretriz | `2e38b96292` | `ebd481dac2` | — |
| #119 | 2026-11-22 | Despesas com Pessoal: lançável com mínimo e ⚠, quadro por filial e PPR à vista | `1eb1f4e37b` | `2e38b96292` | migrate.php, pessoas_2026_11_23.php, schema.sql |
| #118 | 2026-11-22 | Desafio dos Postos de resfriamento pela cota Aurora do Leite × R$ 0,06/L | `4bbd17fafb` | `1eb1f4e37b` | — |
| #117 | 2026-11-21 | Piso do faturamento vale também para o que já estava lançado, em todo negócio e filial | `f627b087ca` | `4bbd17fafb` | — |
| #116 | 2026-11-20 | DRE com 3 níveis, como no Qlik: conta reduzida e oportunidades na língua do Qlik | `d6e0070045` | `f627b087ca` | dre_nivel3_2026_10.php, migrate.php, schema.sql |
| #115 | 2026-11-20 | Pessoal (8.5) calculado, premissas e pessoas num bloco só, piso do faturamento trava | `3b7ce1392b` | `d6e0070045` | — |
| #114 | 2026-11-20 | Cenário: o expansor passa a se chamar "Anexos" e o bloco vazio fica limpo | `a8dcfee0db` | `3b7ce1392b` | — |
| #113 | 2026-11-20 | Anexos: foto ampliada com Fechar de verdade e edição do registro existente | `1b399d6590` | `a8dcfee0db` | — |
| #112 | 2026-11-20 | Cenário: "+" na linha do expansor e foto de borda a borda | `3bb84ea729` | `1b399d6590` | — |
| #111 | 2026-11-20 | Análise de Cenário: anexos e apontamentos em cada item, com a foto inteira no expansor | `08a1bc13bc` | `3bb84ea729` | migrate.php, schema.sql |
| #110 | 2026-11-19 | Pontos de milhar ao digitar a proposta; atingimento sempre realizado ÷ meta e linha % que  | `c5582497c2` | `08a1bc13bc` | — |
| #109 | 2026-11-19 | UTM: plano operacional 2026 e projeto de automação do parque fabril no plano de ação | `4378170485` | `c5582497c2` | migrate.php, plano_acao_utm_2026.php, plano_operacional_racoes_2026.php |
| #108 | 2026-11-19 | Piso do faturamento na proposta: abaixo de IPCA + PIB + crescimento, inconsistência em ver | `67ff87c2f6` | `4378170485` | — |
| #107 | 2026-11-19 | Rações: cascata igual à do Leite e plano operacional 2026 no plano de ação | `b288b7cee5` | `67ff87c2f6` | migrate.php, plano_operacional_racoes_2026.php |
| #106 | 2026-11-19 | Selo "diretriz" no IPCA e no PIB quando o valor é igual ao da diretriz | `a5a077def9` | `b288b7cee5` | migrate.php |
| #105 | 2026-11-19 | Premissas mexem na DRE na hora; crescimento do faturamento aceita negativo | `35043f07d8` | `a5a077def9` | — |
| #104 | 2026-11-19 | Três casas decimais em todos os indicadores, não só nos em % | `d98c97e9bf` | `35043f07d8` | — |
| #103 | 2026-11-19 | Cenário realista da Pecuária, impressão da DRE, destaque das aberturas e três casas em % | `c455eb1e6f` | `d98c97e9bf` | cenario_pecuaria_2027.php, migrate.php, schema.sql |
| #102 | 2026-11-19 | Perdas e acerto de estoque contra a média entre as filiais | `f8b77fbf46` | `c455eb1e6f` | estoque_oportunidade_2026_10.php |
| #101 | 2026-11-18 | Filiais de todos os negócios no corte 10 e totais nas aberturas de lançamentos | `30071c52c7` | `f8b77fbf46` | dre_filiais_agropecuarias_2026_09.php, dre_filiais_agropecuarias_2026_10.php, dre_filiais_cereais_2026_10.php … |
| #100 | 2026-11-18 | Lançamentos por trás do quadro de oportunidades e juros recebidos | `834873cc41` | `30071c52c7` | lancamentos_2026_10.php, migrate.php, schema.sql |
| #99 | 2026-11-18 | Oportunidades do estoque abaixo da DRE e quadro único de oportunidades | `b5e7005443` | `834873cc41` | estoque_oportunidade_2026_10.php, migrate.php, nao_recorrentes_mensal_2026_10.php … |
| #98 | 2026-11-18 | Projeção no formato de 2027 (CBS acima da RB) e eventos pontuais na filial | `b07f0aab35` | `b5e7005443` | eventos_filiais_mensal_2026_10.php, migrate.php, schema.sql |
| #97 | 2026-11-18 | CBS 2027 pelo mesmo valor do PIS/COFINS: sai a estimativa líquida de créditos | `3f5b5112ac` | `b07f0aab35` | — |
| #96 | 2026-11-18 | CBS 2027: a Copérdia optou pelo regime específico das cooperativas | `653c566fb3` | `3f5b5112ac` | — |
| #95 | 2026-11-18 | Projeção 2027: DRE nova, CBS da LC 214, como é × como fica e IPCA/PIB por negócio | `92d98a7a1c` | `653c566fb3` | dre_2026_fechamento_10_nova.php, migrate.php |
| #94 | 2026-11-18 | Projeção: desafio para o negócio com a escada da DRE, PIS/COFINS e oportunidades | `46a486a87a` | `92d98a7a1c` | migrate.php, nao_recorrentes_2026_10.php, schema.sql … |
| #93 | 2026-11-18 | Projeção: diretrizes do planejamento 2027, PPR e trava de meta negativa | `b0a3955e30` | `46a486a87a` | desafio_2027.php, folha_2026_10.php, migrate.php … |
| #92 | 2026-11-18 | Projeção: desafio de 2027, cartões em expansores e um negócio só | `79daf97a7a` | `b0a3955e30` | desafio_2027.php, migrate.php, schema.sql |
| #91 | 2026-11-18 | Projeção: visão realista do ano (só leitura) e A.V. da proposta | `13eccaa6de` | `79daf97a7a` | — |
| #90 | 2026-11-18 | Projeção: botão para recolher e mostrar as subcontas | `235b2bc708` | `13eccaa6de` | — |
| #89 | 2026-11-17 | Percentual de crescimento só aceita valor positivo (0% a 100%) | `12289a30c6` | `235b2bc708` | — |
| #88 | 2026-11-17 | As premissas passam a mover a proposta; vale e abono vão para o painel | `9dc3313d7b` | `12289a30c6` | schema.sql |
| #87 | 2026-11-17 | Pessoas e benefícios por negócio: quadro da DRE, alimentação e abono | `812665be77` | `9dc3313d7b` | migrate.php, pessoas_2026_11.php, schema.sql |
| #86 | 2026-11-17 | Tecla de sinal (−/+) nos campos numéricos, para lançar negativo no celular | `a05e3009c6` | `812665be77` | — |
| #85 | 2026-11-17 | Premissa nova no painel: crescimento das despesas com pessoas | `27163d5d1a` | `a05e3009c6` | schema.sql |
| #84 | 2026-11-17 | Corporativo na Projeção: a soma dos negócios, só para leitura | `9131141396` | `27163d5d1a` | — |
| #83 | 2026-11-17 | DRE de 2026 passa a outubro: realizado jan–out, projetado nov–dez | `8c2dfec103` | `9131141396` | dre_2026_fechamento_10.php, dre_filiais_pecuaria_2026_09.php, dre_filiais_pecuaria_2026_10.php … |
| #82 | 2026-11-17 | IPCA, PIB e crescimento desejado por negócio e por ano | `dcdbe66871` | `8c2dfec103` | migrate.php, schema.sql |
| #81 | 2026-11-17 | IPCA, PIB e meta de crescimento passam a ser do negócio e valem para as filiais | `25f55bdf2f` | `dcdbe66871` | schema.sql |
| #80 | 2026-11-14 | Sai o interruptor "O que considerar" das quatro telas de diagnóstico | `0eefcff3cf` | `25f55bdf2f` | — |
| #79 | 2026-11-13 | Metas de 2027 da Agropecuária: 180 valores dos 15 indicadores | `cd4727c52d` | `0eefcff3cf` | conteudo_metas_agropecuaria_2027.php, migrate.php |
| #78 | 2026-11-12 | SWOT da Pecuária: entram os 21 itens escritos pelos gerentes | `58957c116e` | `cd4727c52d` | conteudo_swot_pecuaria_oficina.php, migrate.php |
| #77 | 2026-11-09 | "Não se repete" sai: a ação de uma data é a lista com uma linha | `b60a4be524` | `58957c116e` | migrate.php, schema.sql |
| #76 | 2026-11-09 | Ação em datas específicas: abril e agosto, e em mais nenhuma data | `1576953a79` | `b60a4be524` | migrate.php, schema.sql |
| #75 | 2026-11-09 | Degrau por coluna na tabela, e o realizado para de mexer na meta do ano | `f2893345bd` | `1576953a79` | — |
| #74 | 2026-11-09 | Atingimento do mês na tabela de Metas | `c0b3218d43` | `f2893345bd` | — |
| #73 | 2026-11-09 | "Mostrar até" passa a valer na Tabela | `7f6b661c5d` | `c0b3218d43` | — |
| #72 | 2026-11-09 | Arrastar para ordenar os indicadores em Metas | `d55dab71a2` | `7f6b661c5d` | migrate.php, schema.sql |
| #71 | 2026-11-06 | Coluna Reajuste: o percentual ganha célula própria | `faa26b0f97` | `d55dab71a2` | — |
| #70 | 2026-11-05 | Carrega Supermercados e Agropecuárias por filial | `318c2e2135` | `faa26b0f97` | dre_filiais_agropecuarias_2026_09.php, dre_filiais_supermercados_2026_09.php, migrate.php |
| #69 | 2026-11-05 | Projeção no Painel e no Dossiê: a fatia 4 fecha o tema 13 | `5aeaaa0977` | `318c2e2135` | — |
| #68 | 2026-11-05 | Projeção por filial: os dois modos de planejar, por negócio (fatia 3) | `25a3ffd6fe` | `5aeaaa0977` | dre_filiais_pecuaria_2026_09.php, migrate.php, schema.sql |
| #67 | 2026-11-05 | Painel de indicadores da Projeção: IPCA e PIB lançados, o resto lido | `174baaf99d` | `25a3ffd6fe` | schema.sql |
| #66 | 2026-11-05 | Projeção de Resultados: a proposta do ano de planejamento (fatia 2) | `28b0073c01` | `174baaf99d` | schema.sql |
| #65 | 2026-11-05 | Projeção de Resultados: a DRE do ano na tela, nos onze negócios | `01a0509b11` | `28b0073c01` | dre_2026_fechamento_09.php, migrate.php, schema.sql |
| #64 | 2026-11-05 | Plano da Projeção de Resultados no backlog (tema 13) | `353004b97e` | `01a0509b11` | — |
| #63 | 2026-11-05 | Negócio 3 (FRUTICULTURA) sai do cadastro | `19b8cda769` | `353004b97e` | migrate.php, seeds.sql |
| #62 | 2026-11-05 | Arrastar para ordenar também no PESTEL, no Porter e na SWOT | `e045f800a4` | `19b8cda769` | migrate.php, schema.sql |
| #61 | 2026-11-04 | Arrastar para ordenar os cartões da Análise de Cenário | `1490c930e6` | `e045f800a4` | — |
| #60 | 2026-11-04 | Diagnóstico da Pecuária: cenário, PESTEL, Porter e SWOT sobre a DRE | `49e5b82157` | `1490c930e6` | conteudo_cenario_pecuaria_2027.php, conteudo_pestel_pecuaria_2027.php, conteudo_porter_pecuaria_2027.php … |
| #59 | 2026-11-03 | Menu sem "Impacto por Negócio" e formulário que pergunta antes de sair | `adb479c567` | `49e5b82157` | — |
| #58 | 2026-11-03 | Avisos por e-mail: o gestor do negócio entra no disparo | `6b14291032` | `adb479c567` | — |
| #57 | 2026-11-03 | Tabela do plano, acumulado até o mês e repetição com data de início | `81b1cebf16` | `6b14291032` | — |
| #56 | 2026-11-02 | Tabela do plano: contraste dos botões e, no celular, a situação sobre o "o quê" | `374e2487f8` | `81b1cebf16` | — |
| #55 | 2026-11-02 | Rodapé do menu diz qual versão está no ar | `e18202f226` | `374e2487f8` | — |
| #54 | 2026-11-02 | Bateria: prova que desvincular não apaga o que foi lançado | `6c99f4cc09` | `e18202f226` | — |
| #53 | 2026-11-02 | Plano de ação e Metas: seis pedidos do cliente, e o menu reagrupado | `021f493a44` | `6c99f4cc09` | — |
| #52 | 2026-10-28 | Plano de ação: filtro por projeto (um ou mais) e a frente editável pela tabela | `b88c534a66` | `021f493a44` | — |
| #51 | 2026-10-28 | Tabela do plano de ação: o total começa onde a coluna começa | `20703b9d8e` | `b88c534a66` | — |
| #50 | 2026-10-28 | Tabela do plano de ação: o total da frente e do projeto centrado na coluna | `3c150ef2a2` | `20703b9d8e` | — |
| #49 | 2026-10-28 | Tabela do plano de ação: o percentual dos três níveis na mesma coluna | `3756a8e2c7` | `3c150ef2a2` | — |
| #48 | 2026-10-28 | Plano de ação — arraste no toque, e a tabela com hierarquia, totais e progresso ajustável | `6330dcc7df` | `3756a8e2c7` | — |
| #47 | 2026-10-28 | A mesma informação, três leituras, num seletor no cabeçalho com a escolha guardada por pes | `dad256ad39` | `6330dcc7df` | — |
| #46 | 2026-10-26 | Os botões "+ Iniciativa" e "+ Ação" passam para a linha do título do projeto, à direita, e | `623537bcfb` | `dad256ad39` | — |
| #45 | 2026-10-26 | Metas — o par meta × real passa a ser o do ano em execução | `2cec165397` | `623537bcfb` | — |
| #44 | 2026-10-26 | Cascata — a escolha passa a ser da FRENTE, não do projeto | `2224b6510d` | `2cec165397` | migrate.php, schema.sql |
| #43 | 2026-10-26 | Metas — o "⟳ Revisar" não alcança mais o ano em execução | `1faa04b2a6` | `2224b6510d` | — |
| #42 | 2026-10-26 | Metas — 2027 como ano em execução, e o restauro da bateria que o apagava | `db166070ff` | `1faa04b2a6` | migrate.php |
| #41 | 2026-10-26 | Metas — reclassificar uma vez os percentuais que ficaram somando | `873cb53e4c` | `db166070ff` | migrate.php |
| #40 | 2026-10-26 | Metas — a agregação do ano à vista, e o aviso de quem soma o que não se soma | `dbc157511b` | `873cb53e4c` | — |
| #39 | 2026-10-26 | Metas — um caminho de lançamento por ano | `11f83b9ae4` | `dbc157511b` | — |
| #38 | 2026-10-26 | Metas — meta e realizado na mesma tela, e o ano em execução mês a mês | `de49688f1c` | `11f83b9ae4` | migrate.php, schema.sql |
| #37 | 2026-10-14 | Navegação — a tela e o negócio sobrevivem à recarga | `d3817cc2fb` | `de49688f1c` | — |
| #36 | 2026-10-07 | Diagnóstico: interruptor "Texto completo" que abre todos os cartões e fica marcado | `a171331a0b` | `d3817cc2fb` | — |
| #35 | 2026-10-01 | Modal: sai o aviso "mais campos abaixo ↓" | `ce02cee6f9` | `a171331a0b` | — |
| #34 | 2026-10-01 | Cascata: o formulário da célula perde a lista de fatores da SWOT | `b6c37624df` | `ce02cee6f9` | — |
| #33 | 2026-10-01 | Cascata: o rótulo da célula passa a dizer a linha, não a tabela | `88f418fe54` | `b6c37624df` | — |
| #32 | 2026-09-29 | Comentários: o botão fechado conta o que há atrás dele | `208c504157` | `88f418fe54` | — |
| #31 | 2026-09-23 | Formulário: a janela também muda de tamanho, puxada pelas bordas | `d528052f71` | `208c504157` | — |
| #30 | 2026-09-23 | Formulário: no computador a janela alarga, sai do meio e clareia o fundo | `515866d554` | `d528052f71` | — |
| #29 | 2026-09-22 | Diagnóstico: interruptor "O que considerar" que abre tudo e fica marcado | `73eee7beeb` | `515866d554` | — |
| #28 | 2026-09-21 | Diagnóstico de 2027: a carga passa a rodar no deploy | `ebd74d9e1a` | `73eee7beeb` | conteudo_cascata_h1_2027.php, conteudo_cenario_2027.php, conteudo_pestel_2027.php … |
| #26 | 2026-09-21 | Carga do diagnóstico de 2027 a partir do dossiê, e duas CLIs que não subiam | `47eacebb1a` | `ebd74d9e1a` | conteudo_cascata_h1_2027.php, conteudo_cenario_2027.php, conteudo_pestel_2027.php … |
| #25 | 2026-09-18 | Bancada: o campo de texto cresce até a ideia inteira caber | `b324e72b34` | `47eacebb1a` | — |
| #24 | 2026-09-04 | Questionário prévio: o ✎ corrige o texto da pergunta | `b8b4bc252b` | `b324e72b34` | — |
| #23 | 2026-09-04 | Fila da Coleta: cada resposta diz de quem é | `1a9564a5fd` | `b8b4bc252b` | — |
| #22 | 2026-09-04 | Questionário prévio: excluir pergunta, com o destino das respostas | `68ac5f6a49` | `1a9564a5fd` | — |
| #21 | 2026-09-04 | CLAUDE.md: receita local, linha de base das baterias e o deploy do PR #20 | `b6fea6731e` | `68ac5f6a49` | — |
| #20 | 2026-09-04 | Revisão pelo time de agentes: 40 achados corrigidos em segurança, corretude, infra, front- | `e2d7cb3b9b` | `b6fea6731e` | migrate.php, schema.sql |
| #19 | 2026-09-03 | Questionário: estrelas depois de concluir, fila da Coleta em blocos por pergunta e filtro  | `e32deed8ac` | `e2d7cb3b9b` | — |
| #18 | 2026-09-03 | Matriz sem o card "Classificando"; a bancada abre pela pergunta que a ideia respondeu | `643f2c120c` | `e32deed8ac` | — |
| #17 | 2026-09-03 | Questionário prévio na Tempestade de ideias: perguntas em ordem, respondidas pelo celular  | `a3c3fa151a` | `643f2c120c` | migrate.php, schema.sql |
| #16 | 2026-09-03 | Excluir ação, frente ou projeto pergunta o destino das origens; a fila ganha o × de tirar  | `372cb4a19a` | `a3c3fa151a` | — |
| #15 | 2026-09-03 | Painel da análise inteira: grade única em ordem de chegada, com a etiqueta do quadrante | `5f1835a6a5` | `372cb4a19a` | — |
| #14 | 2026-09-03 | Celular da análise inteira sem o bloco do topo | `9487544ea3` | `5f1835a6a5` | — |
| #13 | 2026-09-03 | O 🎤 da etapa inteira: o celular escolhe a categoria e lê a orientação | `7146ecb38e` | `9487544ea3` | migrate.php, schema.sql |
| #12 | 2026-09-03 | Painel da sala fica à vista enquanto a análise rola | `89d2db23d1` | `7146ecb38e` | — |
| #11 | 2026-09-02 | Ano da análise abre em 2027, o primeiro ano planejado do ciclo | `7df8fb1d1c` | `89d2db23d1` | — |
| #10 | 2026-09-02 | Análise de Cenário: fotografia de setembro/2026 revisada no lugar, com oito assuntos novos | `2ec9a3d8b7` | `7df8fb1d1c` | conteudo_cenario_macro.php |
| #9 | 2026-09-02 | Comando para zerar o plano de ação: conta, faz backup, confirma e apaga numa transação | `eefc3b9e24` | `2ec9a3d8b7` | — |
| #8 | 2026-09-02 | Menu lateral: um tópico aberto por vez | `93a31b35ce` | `eefc3b9e24` | — |
| #7 | 2026-09-02 | Menu lateral com tópicos recolhíveis, no padrão do CRM Agro | `7a50a29e0f` | `93a31b35ce` | — |
| #6 | 2026-09-02 | Coleta: "Tratar" puxa qualquer ideia da lista para a fila, fora da ordem | `132a1e4f54` | `7a50a29e0f` | — |
| #5 | 2026-09-02 | Excluir um registro nascido da sala apaga a voz do quiz, em vez de devolvê-la | `69eb128fbe` | `132a1e4f54` | — |
| #4 | 2026-09-02 | Claude/acesso planejamento controladoria 9pe28s | `9916d7e7d4` | `69eb128fbe` | migrate.php, schema.sql |

## Criar as etiquetas (opcional, fora da sessão do Claude)

```bash
git fetch origin main
git log origin/main --merges --first-parent --format='%H %P %s' |
  sed -nE 's/^([0-9a-f]+) ([0-9a-f]+) [0-9a-f]+ Merge pull request #([0-9]+).*/\3 \2/p' |
  while read pr antes; do git tag -f "restauracao/pr-$pr" "$antes"; done
git tag -f marco/antes-acompanhamento-do-plano 0b9ce134141e0ffb6609e7b587d46111b932588c
git push origin 'refs/tags/restauracao/*' 'refs/tags/marco/*'
```
