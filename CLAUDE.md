# CLAUDE.md — Guia do projeto Controladoria

Sistema de planejamento estratégico da Copérdia (one-page app em PHP 8 + MySQL,
deploy no Railway). Idioma do código, commits e UI: **português**.

**Este é o sistema do PE.** Existe um segundo repositório,
`Trmartello/PE_PLAN_ESTRATEGICO` — um app React que põe em tela a planilha do
plano **2026–2030** (dashboard para o Conselho e simulador de cenários), servido
na Railway atrás de senha. Ele **não** é este sistema, não tem login nem banco,
e o backlog dele (gestão de metas, importação de Excel) é provavelmente
redundante com o que já existe aqui. Pergunta sobre "o backlog do PE" se
responde a partir de `docs/BACKLOG-EVOLUCAO.md` **deste** repositório — a
confusão já custou uma resposta errada. Fica em aberto com o cliente qual ciclo
vale: o 2026–2030 de lá ou o 2027–2035 daqui.

## Projeção de Resultados 2027 — o que vale hoje (resumo, 2026-11-23)

> **Regra do cliente (2026-11-26): nenhuma alteração do sistema muda número
> lançado pelos negócios — nem quando o sinal está errado.** O que foi digitado
> (`projecao_valor` e as demais tabelas de lançamento) fica como foi digitado;
> corrigir lançamento é do próprio negócio, na tela. Linha **calculada** (rateios
> travados, sugestão de pessoal, totais) pode mudar com regra nova, mas só com o
> cliente aprovando antes o que muda e quanto. Garantia automática:
> `testes/lancamentos_intocados.php` roda o `migrate.php` (o que a Railway roda a
> cada publicação) duas vezes sobre um custo gravado com sinal trocado e falha se
> qualquer tabela de lançamento mudar. Rode-o em toda entrega, com as suítes PHP.

> **Regra do cliente (2026-11-29), PERMANENTE: a distribuição dos rateios é AO VIVO e
> essa regra nunca muda.** Cliente: "vamos manter a distribuição ao vivo, assim como
> planejamos anteriormente. Essa regra nunca deve mudar." A planilha de rateio que sobe
> grava só o TOTAL a ratear (por mês e, na 14.3, por centro de custo); a parte de cada
> negócio é recalculada a cada abertura da tela, das propostas lançadas naquele momento:
> 16.1 (ADM) pelas 8 linhas de despesa (`CRITERIO_RATEIO_ADM`) de TODOS os negócios; 14.3
> (negócio) pelo critério de cada centro, só entre os negócios/filiais da regra dele.
> Quando um negócio muda uma despesa (ou a receita, nos critérios de faturamento), a parte
> dele e a dos outros mudam; o total não. **Não congelar** a distribuição (gravar o % de
> cada negócio numa data), não guardar "foto" do rateio, não oferecer isso de novo: foi
> oferecido em 29/11 e recusado. A 14.2 (financeiro, valor por negócio na planilha) e a
> 14.1 (zero) não têm critério e seguem como estão.

> **Quadro do ano e cartões do desafio = reflexo da DRE (2026-11-27, PR #166).** Cliente:
> "essas duas tabelas devem ser o reflexo da DRE"; respostas: SIM (tirar o PIS/COFINS de
> todas as colunas, 2026 inclusive), OK (colunas "Real + Plan. 2026" e "Real + realista
> 2026"), aceitou as sugestões para o Corporativo, pediu os rateios do negócio abertos, a
> borda azul no passar o mouse e "a maior fonte possível".
> - **Receita bruta sem PIS/COFINS no quadro inteiro**: `semPisCofins` (em `brutosDoAno`,
>   por negócio, antes do realista e do total) tira do realizado o PIS/COFINS da carga de
>   tributos (no mesmo corte; senão a taxa × 1.1 realizada) e do planejado a taxa × 1.1
>   planejada do período — a regra de `Reforma::pisCofinsDoNegocio`, que faz a linha CBS
>   da DRE. O que sai vira a pseudo-linha `CBS` (no realista, aderência, como a receita).
>   Conferido: realizado e Real + Plan. = linha 1 da DRE ao centavo nos 11 negócios.
>   `propostaDaVisao` recebe o "como é × como fica" e tira a CBS da proposta/desafio.
>   O **Painel Balanço** (slide do cliente) segue com PIS/COFINS; `visao_realista.php`
>   confere a regra contra ele somando a CBS de volta.
> - **Cartão do negócio**: `escadaDoDesafio` já manda a receita bruta sem a CBS (sem
>   `taxaCbsDoCartao` na tela), `escada.cbs` (desafio, proposta, real_plan, realista) e
>   `real_plan`/`realista` — os degraus do ano corrente, de `visaoDoAno(..., LINHAS_ESCADA_ANO)`.
>   Os rateios do negócio (12) abrem em Matriz/Central (14.1, só com valor), financeiros (14.2)
>   e corporativos do negócio (14.3). Na carga de 2026 linha e partes diferem por até R$ 4
>   (arredondamento do Qlik). Colunas de 2026 marcadas `data-col-2026`.
> - **Cartão do Corporativo**: blocos Desafio | Proposta com as MESMAS cinco colunas
>   (receita bruta sem PIS/COFINS, receita líquida, despesas, resultado do negócio (14),
>   resultado líquido em negrito com a margem embaixo) e a diferença do resultado líquido;
>   `colunasComparar` + `total_comparar`. Saiu a coluna "PIS + COFINS · estimado" (está na
>   tabela de tributos) e as margens antes dos rateios e do negócio. `data-col` nomeado.
> - Zebra, borda azul no hover (igual à DRE) e fonte 1,3rem no cartão do negócio; 1,12rem no
>   Corporativo e nos tributos (o maior que cabe em 1850 px sem rolar).
> - **"Comparar a proposta com"** no cartão do negócio (2026-11-27, PR #167, prévia aprovada:
>   "perfeito"): botões Desafio | Real + realista 2026 | Real + Plan. 2026
>   (`desafioComparar`, em memória); a coluna escolhida em destaque (`coluna-comparada`),
>   "Diferença" = proposta − ela e "Var. %" = diferença ÷ |comparada| (nas linhas de %, p.p.
>   sem a variação). Os rateios abertos em itálico.
> - Provas: `testes/reflexo_dre.php` (só lê, pela API) e `provasReflexoDre`.
> **"Diretrizes de pessoal" (2026-11-27, PR #168; cliente: "SIM" à unificação, "já pode
> implementar e mesclar").** Para o ADMIN no Corporativo/agrupamento, o simulador e o "Pessoas e
> benefícios" viraram um cartão só (`cartaoSimulador`, expansor `simulador`; `cartaoPessoas`
> some quando `temSimulador`): em cima, uma linha por diretriz — folha (base sem PPR e
> benefícios, no quadro planejado), reajuste, PPR, vale, abono assiduidade e abono resultado —
> com o vigente, o campo de simular, a despesa no ano vigente × simulada e o impacto; a soma é
> a 8.5 da DRE (`itensPessoal`, das peças de `pessoalDaDiretriz`; os benefícios na parte que vai
> à DESPESA, `parte_despesa`). O servidor manda `pessoal_itens` no Corporativo e `itens`
> {atual, simulado} na simulação. No meio, o quadro de colaboradores e benefícios
> (`#pessoas-quadro`, despesa + custo); embaixo, o impacto por negócio com o "Analisar". Os
> demais perfis seguem com o "Pessoas e benefícios" de antes. Provas em
> `simulador_diretriz.php` (só o item PPR muda; impacto dos itens = o da 8.5) e no bloco do
> simulador de `provasVisaoDoAno`.
> **Estética do Corporativo (mesmo PR):** a faixa Desafio | Proposta | Diferença com fundo azul
> mais forte, os títulos das colunas e o cabeçalho dos tributos com fundo claro, as linhas de
> total em cinza mais escuro, fonte 1,2rem (ainda cabe em 1850 px sem rolar).

> **Padrão visual das tabelas da Projeção (2026-11-27, PR #169; cliente: "criar um padrão
> visual para essa tela e replicar"; "gostei muito, ficou muito mais amigável").** Toda tabela
> de números da Projeção — MENOS a DRE (`tabela-projecao`), que é a referência e mantém a estrutura
> própria (desde o #173 nas mesmas cores: zebra `--tp-zebra`, borda `--tp-borda` no hover,
> setinhas verde-escuro e a coluna Desafio em verde — cabeçalho `--tp-cab-forte`, coluna
> `--tp-proposta`, campo branco com borda verde —, sem o azul; cliente: "ainda está no background
> azul clarinho") — leva `tabela-padrao` (listas longas: + `tabela-detalhe`): fonte 1,2rem (1,05rem nas longas),
> números em peso 500, linha compacta (.2rem), cabeçalho verde-claro com título verde-escuro,
> faixa de grupo (`cabeca-bloco`) verde médio, zebra verde quase branco, borda verde no hover,
> totais em cinza, um âmbar claro só para destaque (realista, simulado, comparada, desafio). As
> cores vêm do design system da Copérdia (verde vivo #00B560, verde-escuro #003B2D, âmbar do
> selo 44 #FFD26E — âmbar só como acento) e ficam em variáveis `--tp-*` no `:root`; o cliente
> trocou o azul da prévia pelas cores da marca. Sem `tabular-nums` (nesta fonte alarga e o
> cartão do Corporativo deixava de caber). Referência: tela de 1850–1920 px (em 1366 as mais
> largas rolam de lado, aceito). Só a Projeção: as demais telas ficam como estão. Os botões
> ativos ("Comparar com", "Comparar a proposta com", este alinhado à direita) são `btn-verde`.
> Prova: `provasPadraoProjecao` (negócio e Corporativo, 1850 px).

> **"Resultado 2026 × 2027" (2026-11-27, PR #170; cliente: "esses dois quadrantes praticamente
> é a mesma coisa… transformar em uma análise só"; prévia aprovada: "muito top").** Na tela do
> NEGÓCIO, o quadro "2026: realizado, planejado e visão realista" sai (`cartaoVisaoAno` devolve
> vazio quando há `desafio.escada.realizado`) e mora no cartão do desafio, renomeado. Dois
> botões: **Visão: Sintética | Detalhada** (`desafioVisao`, em memória; sintética = o cartão de
> antes) e **Comparar a proposta com** (Desafio | Real + realista | Real + Plan.). A detalhada
> abre faixas "Jan–out 2026" (realizado, planejado, desvio), "nov–dez 2026" (planejado, visão
> realista), "Ano 2026" (planejado, real + plan., real + realista) e "2027" (desafio, proposta,
> diferença, var. %), para TODAS as linhas da escada (o servidor manda `realizado`, `plan_ate`,
> `plan_resto`, `plan_ano` e `realista_resto` na `escada`, de `visaoDoAno`); fonte 1,06rem, rótulos
> sem o parêntese, CBS "(informativa)" — cabe em 1850 px. As DUAS colunas comparadas sempre
> destacadas: a Proposta em verde-claro (`coluna-proposta-cartao`) e a comparada em âmbar, ambas
> em negrito. Saíram do negócio a "Diferença %" de 2026 e o "Realista × plano" (o desvio e o
> comparar cobrem). O Corporativo não muda (lá os dois quadros têm uma linha por negócio).

Índice das decisões do cliente na aba **Projeção de Resultados**. O detalhe e o
histórico de cada uma estão em "Regras de negócio importantes"; este bloco existe
porque elas mudaram muito num dia só, e uma delas foi revertida horas depois. Antes
de mexer na Projeção, leia isto. Não reabra uma decisão daqui sem o cliente.

**Base da DRE.** Colunas: **Realizado jan–out/26 | Planejado nov–dez/26 (orçado,
`tipo = META`) | Projeção 2026**. A projeção do ano é a base da proposta, do piso da
receita e do desafio, no negócio, na filial, no Painel e no Corporativo
(`linhasDaDre`, `linhasDaFilial`, `Projecao::resumoDosNegocios`). A "base de 12
meses nov/25–out/26" valeu por algumas horas (PR #124) e foi **revertida** (PR #125:
"jan–out deve ser de 2026 e nov–dez deve pegar o planejado de 2026"). A DRE de
nov–dez/25 continua carregada (`database/dre_2025_11_12.php`,
`CargaApoio::drePeriodo`). Ela só alimenta as oportunidades em 12 meses e o preço
médio do Leite.

**Desafio 2027 = proposta padrão** (PR #124/#125). É a proposta de cada negócio sem
lançamento nenhum (`$linhasDesafio` em `montar`). Composição:
- receita: projeção × (1 + IPCA + PIB + % crescimento), ou o driver de volume;
- pessoal pela diretriz;
- custo e deduções acompanham a receita (margem bruta preservada);
- **demais despesas operacionais também acompanham a receita** (pedido do cliente,
  2026-11-23: "o Desafio para o negócio deve levar em consideração um crescimento
  proporcional das despesas"): cada subconta da linha 7, menos Pessoal (diretriz)
  e Depreciação (carga), cresce na proporção da Receita de Vendas
  (`Projecao::acompanhamReceitaNoDesafio`). **Só para cima**: onde a receita cai
  (Pecuária, realista da planilha 11,8% abaixo da projeção, pelo preço base do suíno
  de R$ 6,35 para R$ 5,13/kg), as despesas ficam na projeção — "as despesas não vão
  diminuir… nem as despesas da operação vão encolher proporcional à receita"
  (cliente, 2026-11-23). Custo e deduções seguem a receita nos dois sentidos;
- rateios na projeção.

Só no desafio. Na **proposta** a despesa não lançada continua na projeção (diretriz
de 2027, "sem crescimento sobre 2026"), então a Diferença do cartão passa a mostrar
também o quanto a proposta segura as despesas abaixo da receita.

`desafio_ano` guarda só o cabeçalho (`database/desafio_2027.php`, `calculado =>
true`). `negocio_desafio` não é mais lido. No banco local: R$ 3,68 bi de
faturamento, +R$ 1,43 mi de resultado, margem +0,04% (a meta de 2% pediria R$ 70,97
mi), desde a planilha de 27/11 do rateio administrativo (16.1 de R$ 37,01 para R$ 36,62 mi;
+R$ 1,04 mi e +0,03% desde a de 27/11 do rateio corporativo negócio, 14.3 de R$ 37,68 para R$ 36,94
mi; +R$ 0,30 mi e +0,01% desde a de 25/11, 14.3 de R$ 38,35 para R$ 37,68
mi; −R$ 0,37 mi e −0,01% desde a 2ª planilha do rateio administrativo (25/11: 16.1 de R$ 37,7 para R$ 37,0 mi;
−R$ 1,1 mi e −0,03% desde a base do pessoal sem a 3419, a 3398 e a 3339 (25/11; −R$ 1,5 mi e −0,04%
desde a planilha nova do rateio administrativo (25/11: 16.1 de R$ 59,0 para R$ 37,7
mi))). Antes dela, −R$ 22,8 mi e −0,64%, com os rateios de 2027 travados: 16.1
administrativo (−R$ 9,8 mi), 14.3 negócio (−R$ 16,9 mi) e 14.2 financeiro (−R$ 22,8 mi) — abaixo. Era R$ 45,6 mi e 1,28%; R$ 45,8 mi e 1,29% com a 3227 fora da base do pessoal;
R$ 32,4 mi com a depreciação carregada na 8.10 (ver abaixo); R$ 34,6 mi com a
depreciação regravada sem o grupo contábil 1272; R$ 30,9 mi com as despesas
operacionais acompanhando a receita no desafio; R$ 29,6 mi com elas só acompanhando
para cima (a Pecuária deixa de encolher as dela).

**Drivers do faturamento** (`App\Services\DesafioDrivers`). Viram o crescimento
padrão da 1.1 e, portanto, o PISO dela:

| Negócio | Faturamento | Premissas mexem? |
|---|---|---|
| Pecuária (2) | realista da planilha, R$ 732.218.693,78 (`BASE[2027]`) | não (já em 2027) |
| Leite (4) | cota Aurora × (Receita de Vendas nov/25–out/26 ÷ 107.904.705 L) × (1 + IPCA + PIB + cresc.) | **sim**, no preço |
| Postos de leite (12) | cota Aurora × **R$ 0,055**/L (`DesafioCota::RS_POR_LITRO`) | não ("sem reajuste") |
| Rações (6) | meta de bovinos das Agropecuárias (indicador com "bovino"; < 1 mi = t) × R$ 100/t + (projeção − 53.575,85 t × 100) × premissas | sim, no resto |
| Cereais (1), UTM (7), UBS (13) | projeção × premissas, nota "driver a definir" | sim |
| Agropecuárias, Supermercados, Postos de Combustíveis | projeção × premissas (margem bruta preservada) | sim |
| Usina (17) | sem receita: só resultado | — |

Cota e bovinos são METAS DO SITE (lidas na hora). O banco local não as tem, então
lá Leite, Postos e Rações caem em projeção × premissas com a nota "sem a meta".

**Diretriz 2027** (`Projecao::DIRETRIZES`):
- IPCA 4,5% e PIB 1,5%: sugeridos, editáveis por negócio; a filial herda.
- Pessoal 5,5%, vale R$ 500, assiduidade R$ 200, abono de resultado R$ 500 e **PPR de
  1,5 salário**: FIXOS, iguais para todos os negócios. O PPR foi teto (o negócio baixava)
  de 2026-11-23 a 2026-11-26; o cliente fixou: "nenhum negócio poderia alterar o número
  de salários de PPR; é uma decisão corporativa e impacta todos os negócios".
- **O administrador troca a diretriz** (simulador no Corporativo → "Aplicar"): o que
  difere do documento vai para `diretriz_valor`, e `Projecao::diretriz()` junta o código
  com o gravado. Ver "Simulador de diretrizes".

**Lançamento.** Na mesma linha valem valor (Proposta) e % (Reajuste); o último
gravado sobrescreve o outro. A célula espelhada fica em cinza itálico e é
editável. Valor com sinal oposto ao da projeção pede confirmação (`gravar` no
`projecao.js`, PR #123). Lançamentos já gravados com sinal trocado NÃO são
corrigidos sozinhos.

**Piso da Receita de Vendas.** Projeção × (1 + crescimento padrão), ou o driver.
Lançamento abaixo é recusado e a linha fica no piso (`piso_aplicado`).

**Despesas com Pessoal (8.5).** Lançável. Abaixo do mínimo (quadro × custo × 5,5%)
grava com ⚠ no negócio, na filial e no Painel.

**A base da 8.5 sai SEM a conta reduzida 3227** (PARTICIPACAO NOS RESULTADOS, o
acerto do PPR; pedido do cliente, 2026-11-23: "estornando esses 1 milhão de PPR da
conta reduzida 3227. A base tem que ir para 44 milhões e pouco. Faça isso para
todos os negócios e filiais"). Agropecuárias: 43.464.705 + 1.049.311 (estorno) =
**44.514.016**. O "PPR de 2026" que sai da base passa a ser só a provisão (3419,
R$ 2,71 mi nas Agropecuárias). Cada filial cresce sobre a projeção DELA sem a 3227
DELA, e o mínimo da filial também. Como a conta anterior já tirava o PPR líquido
(estorno dentro), o total do negócio quase não muda (Agropecuárias −R$ 78 mil); muda
a distribuição entre filiais. Detalhe em "Regras de negócio", `pessoalDaDiretriz`.

**E sem a 3419, a 3398 e a 3339, projetadas para o ano** (pedido do cliente,
2026-11-25: "estornar a provisão atual de PPR conta 3419, projetar esse estorno de
novembro e dezembro também; fazer a mesma questão para as contas 3398 e 3339 — dividir
por 10 e multiplicar por 12"; a 3419 confirmada também por ÷10 × 12). No lugar da parte
proporcional da folha (vale + prêmio + provisão ÷ pessoal, 15,1% nas Agropecuárias),
sai da base o realizado de jan até o corte de cada conta ÷ corte × 12
(`Projecao::CONTAS_ESTORNO_PESSOAL`, `estornosPessoal`, do nível 3 do negócio).
Agropecuárias: 44.514.016 − 3.252.588 (3419) − 1.359.956 (3398) − 2.869.460 (3339) =
**37.032.011** de base. Sem o nível 3 dessas contas vale a parte da folha. As filiais
seguem crescendo sobre a projeção delas sem a 3227 delas, com o % do negócio. No
desafio: Corporativo −R$ 1,09 mi (era −R$ 1,51 mi), Cereais −R$ 19,65 mi.

**Depreciação (8.10): TODOS os negócios editam** desde 2026-11-25 (pedido do cliente:
"libera o campo de depreciação para a fábrica de ração ou todos os negócios";
`Projecao::DEPRECIACAO_EDITAVEL_EM_TODOS`): a carga é o padrão da 8.10 em todo negócio e
filial, sem cadeado, e o lançado vale. A trava do motor continua no código (e provada em
`testes/depreciacao.php` com `livre` desligado), para o caso de a liberação ser revertida.
Histórico — **só a PECUÁRIA e os CEREAIS editavam** (regra do cliente, 2026-11-24:
"somente o negócio Pecuária deve poder editar a depreciação conforme desejar; os demais
negócios não"; e 2026-11-25: "para o negócio Cereais, também permita editar o campo de
depreciação"). Na Pecuária (cód. 2) e nos Cereais (cód. 1),
`Projecao::NEGOCIOS_DEPRECIACAO_EDITAVEL`, a 8.10 vem com a carga como PADRÃO, sem
cadeado: o que lançarem vale, e a API aceita. No modo filial, a 8.10 deles é a soma das
filiais (nos Cereais, a carga menos os R$ 553,56 das filiais 47 e 100, fora do cadastro).
Nos demais negócios, a carga continua travada e a API recusa. Não estenda a outro
negócio sem o cliente.

**Depreciação (8.10) CARREGADA e TRAVADA** (pedido do cliente, 2026-11-23: "Pegue
na depreciação por negócio, por filial e por mês. Na conta número 3128. E este
campo não deve permitir edição, pois esse já é o total da depreciação"). Fonte:
duas planilhas do cliente somadas — bens existentes **sem o grupo contábil 1272**
(regravação pedida pelo cliente em 2026-11-23: "desconsidere o grupo 1272"; R$
2,17 mi em 350 linhas, 44 filiais) + investimentos **sem os destinos contábeis 1
(Despesa) e 3 (Ativo Diferido)** — em
`database/depreciacao_2027.php` (`CargaDepreciacao` → `negocio_depreciacao`, mês a
mês, 4 casas como a fonte). Na proposta a 8.10 vale a carga no negócio, em cada
filial (filial sem carga = 0) e no desafio, com cadeado e sem célula; o lançado
não vale e a API recusa (apagar continua aceito). Negócio sem carga no ano: a
8.10 volta a ser lançável. Os negócios **18 e 20** da planilha (R$ 262 mil) ficam
FORA — decisão do cliente, 2026-11-23: "18 e 20 não devem compor o sistema"; não
os mapeie para outro negócio. As filiais 47 e 100 de Cereais (fora do cadastro dele, R$
553,56) só entram no total do negócio (resíduo a distribuir). **Pendente com o
cliente:** a carga dá R$ 16,16 mi (era R$ 18,33 mi com o grupo 1272) contra R$ 4,99 mi
projetados na 8.10 para 2026 (Cereais 8,76 mi × 0,55 mi; Rações 2,99 × 0,12; UBS
0,58 × 0,06; Pecuária cai a 6 mil) — o resultado do desafio cai de R$ 45,8 mi para
R$ 34,6 mi (antes de as despesas acompanharem a receita). Em 2026 parte
da depreciação está fora da 3128 (3388/3389 variação fiscal × societária, 9852
rateio em 4.1/14.3/16.1, 3342 direito de uso na 8.9): confirmar se a planilha
não soma o que já está nessas contas. Provas: `testes/depreciacao.php`.

**Oportunidades.** Desde 2026-11-25 (pedido do cliente: "considere 2025 de janeiro a
dezembro e 2026 de janeiro até o mês que tem rateio"): o período é o **ano corrente
até o corte** (jan–out/26) e a comparação, o **ano anterior inteiro** (jan–dez/25) —
`Oportunidades::periodoAtual`/`periodoAnterior`; entre 23/11 e 25/11 eram janelas de
12 meses (nov a out). Itens, meses fora do padrão (mediana dos meses do período),
lançamentos e questionamentos seguem o mesmo par. Os questionamentos precisam de 2025
inteiro por conta reduzida, que não tem carga própria e não precisa: ano anterior =
nível 3 jan–corte dele (`dre_reduzida_valor`) + janela de 12 meses que termina no
corte deste ano (`dre_reduzida_12m`) − nível 3 jan–corte deste. As chaves vêm das três
fontes (conta que soma zero na janela não está nela: a 9.2.5 das Agropecuárias, com
−R$ 1.230.088 em dez/25 estornado em jun/26). Conferido contra a DRE de nov–dez/2025:
as 32 linhas batem. Considerar / Desconsiderar em TODAS as linhas — itens e meses fora
do padrão —, sem o selo "avaliado" (`negocio_item_avaliacao`); desde 25/11 pequenos
(`.btn-avaliar`) e no INÍCIO da célula do item.

**Topos fixos na Projeção** (2026-11-25): o título do cartão aberto
(`details.expansor[open] > summary`) gruda abaixo da `.topbar` enquanto o cartão passa,
e um clique nele fecha; a barra da DRE (`.barra-dre`: antes × depois, imprimir, Detalhe
da DRE) gruda também, e os títulos das colunas logo abaixo dela (altura medida em
`--altura-barra-dre` pelo `ligar`). Para a página ser o scrollport, a caixa da tabela
deixa de rolar de lado a partir de 992px (como a 5W2H); abaixo disso o cabeçalho não
gruda. **No celular** (abaixo de 992px, 2026-11-25, com a foto do iPhone): a caixa da tabela
vira a área de rolagem nos dois sentidos, com a altura da tela que sobra abaixo da topbar e da
barra (`100dvh − --topo-app − --altura-barra-dre`), e o cabeçalho gruda no topo DELA. Na
impressão nada gruda.

**Resultado líquido negativo DENTRO da DRE** (2026-11-25: o aviso ficava "perdido junto com
os apontamentos acima"): `#projecao-meta-negativa` logo acima do cabeçalho, um segundo aviso
no fim da tabela (`#projecao-meta-negativa-fim`) e a borda da DRE em vermelho
(`.tabela-projecao.dre-negativa`) enquanto a proposta do líquido for negativa;
`pintarMetaNegativa` refaz os três a cada gravação. O cabeçalho das colunas é verde-claro (a cor dos
títulos dos cartões, `#eef6f1`) e vira vermelho-claro (`#fdecea`) com a `.dre-negativa`.
Vale **também no Corporativo e nos grupos** (2026-11-25: "mesmo quando eu selecionar todos
os negócios"): o aviso diz "somada dos negócios (Corporativo)" ou "somada destes negócios".
A DRE tem a **moldura dos cartões** (`details.expansor`): borda verde suave, faixa verde de
5px à esquerda, cantos redondos e sombra; com o líquido negativo, a mesma moldura em vermelho.

**As linhas de % da DRE trazem a Proposta** (2026-11-26: "na linha da margem líquida […]
traga o valor na coluna da proposta. Isso para todos os negócios"): Margem Bruta (6),
Desp./ROL (8) e Margem Líquida (19) não têm proposta própria e caíam no "—" do "sem
proposta"; agora o `corpo` testa `percentual` antes e mostra a linha que medem (5, 7, 18)
sobre a ROL proposta, em `[data-pct-proposta]` — negócio, filial e Corporativo.

**DRE compacta e zebrada** (2026-11-26, prévia aprovada pelo cliente em 1366×768: "o
objetivo é que toda a DRE caiba na tela com baixa resolução"): cabeçalho mais baixo com
os subtítulos abreviados (% ROL, % ROL proposta, vs. projeção 26, 2027 · adm.); no Resumo
fonte um pouco maior e linhas mais baixas (cabe inteiro em 768 px); divisórias verdes
antes da Proposta e depois da A.V. dela (`th/td:nth-child(6|7)`); uma linha sim, outra
não em azul-claro (`pintarZebra`, só nas linhas visíveis e fora as reduzidas; refeita em
`ligar`, `definirNivelDre` e `alternarReduzidas`), sem cobrir o amarelo do formato 2027,
o vermelho do resultado negativo nem o azul da coluna Desafio; a linha sob o mouse ganha
borda azul (box-shadow por dentro — a tabela não pula).

**Bloqueio dos lançamentos por negócio na Projeção** (2026-12-02, prévia aprovada: "coloque uma opção
junto às configurações do planejamento para bloquear o lançamento de dados dos negócios, aonde apenas os
Admins podem mudar"; respostas: só a Projeção, **por negócio**, o ADMIN continua lançando com aviso,
bloqueia todos os perfis menos o ADMIN). Tabela `negocio_bloqueio_lancamento` (negócio, bloqueado, quem e
quando — a linha fica ao liberar, para guardar quem liberou); `ConfiguracaoController::bloqueios()` /
`bloqueioDe()`, `GET/POST /api/configuracoes/bloqueios` (todos leem; só ADMIN grava, um negócio ou
`todos: 1`). Na Projeção, `pode_editar` sai `false` para quem não é ADMIN no negócio bloqueado — e a tela
inteira já obedece a ele (proposta, Reajuste, modo, premissas, benefícios, Considerar/Desconsiderar) —, com
`bloqueio` para a faixa (`avisoBloqueio`: "Lançamentos bloqueados pela administração" para o negócio; "você
continua lançando" para o ADMIN). As cinco rotas de gravação dos negócios (`valor`, `premissa`, `modo`,
`beneficio`, `avaliacao`) chamam `exigirLiberado` logo depois do escopo e recusam com **423** — cobre a aba
aberta antes do bloqueio. Nada é apagado. Cartão em Cadastros › Configurações (`cartaoBloqueios`: uma chave
por negócio, situação, quem/quando, Bloquear/Liberar todos com confirmação). Provas:
`testes/bloqueio_lancamento.php` (19, por HTTP, com um gestor de prova) e `provasBloqueioLancamento` na bateria.

**Lista das ações sem responsável** (2026-12-04: "quais são as ações que totalizam 29 sem a definição de
responsável? quais negócios e projetos?"). O relatório do disparo (`Avisos::carteira`) conta como "— sem
responsável —" a ação sem USUÁRIO ligado (`quem_usuario_id` vazio), em todos os planejamentos — inclusive a que
tem um nome DIGITADO em "Quem?" que não é de nenhum usuário (na tela ela parece ter dono). `GET
/api/relatorio/acoes-sem-responsavel` (`RelatorioController::acoesSemResponsavel`, só ADMIN, só leitura) devolve
uma página HTML com negócio, ciclo, projeto, frente, ação, nome digitado, situação e prazo, no critério do
relatório. O migrate só liga o nome digitado ao usuário quando é IGUAL ao nome de um usuário ativo.
**Desde 2026-12-23 (prévia aprovada: "recebo diariamente esse relatório e tem esses 28 itens") a lista vai no próprio
e-mail do relatório**: `Avisos::blocoSemResponsavel`, só as ABERTAS, por negócio, com o motivo (nome digitado que não é
usuário | "Quem?" em branco), prazo e "Abrir ação"; teto de 80 linhas (acima de ~100 KB o leitor de e-mail corta). A
consulta é UMA, `Avisos::acoesSemUsuario(bool $soAbertas)`, lida pelo e-mail e pela página. O **«Sem usuário»** do
Plano de ação passou a usar o mesmo critério: `data-sem-dono` (sem `quem_usuario_id`), e não mais o "Quem?" vazio.
**QUEM RESPONDE POR UMA AÇÃO — regra do sistema (cliente, 2026-12-24: "tem um responsável pela ação […] nesses casos
[…] o gestor do negócio cadastrado […] é o responsável por fazer acontecer e cobrar as pessoas")**: (1) o usuário ligado
em "Quem?"; (2) nome digitado que não é usuário → essa pessoa executa, e quem responde e é cobrado é o **gestor do
negócio** (`Avisos::gestoresPorNegocio`: o campo da tela de Negócios vale sozinho; sem ele, os de perfil Gestor ligados ao
negócio); (3) **sem responsável** só a de "Quem?" em branco e a de nome digitado em plano sem gestor (negócio sem gestor,
Corporativo, áreas). Vale no relatório do disparo (a ação soma na linha do gestor, "inclui N que cobra como gestor"; com
dois ou mais gestores, uma linha do negócio, para não contar em dobro; bloco "Cobradas pelo gestor do negócio"), na
página, no aviso do gestor ("Executa: Fulano · não é usuário: a cobrança é do gestor") e na pauta do Acompanhamento. A
regra é calculada na leitura: **não regrava `quem` nem `quem_usuario_id`**, e trocar o gestor vale na hora. O filtro
«Sem usuário» do Plano de ação continua literal (sem usuário ligado): é por ele que se acha quem executa e não tem acesso.
**"Abrir ação" = `/?acao=<id>`**: `GET /api/desdobramentos/{id}/lugar` diz ciclo, negócio ou área (com o portão do
plano); `App.abrirAcaoDoLink` troca o contexto, limpa o endereço e realça o cartão; sem sessão o id atravessa o
`/login` (só dígitos). O link depende de `APP_URL` no serviço que envia; sem ela a lista sai sem link. Provas:
`testes/acoes_sem_responsavel.php` (32), `testes/email.sh` e `provasFiltroResponsavel`.

**Planilha com todos os planos de ação** (2026-12-29: "Liste para mim todos os planos de ação de cada negócio em uma
planilha de Excel"). `GET /api/relatorio/planos-de-acao` (`RelatorioController::planosDeAcao`, só ADMIN, só leitura) baixa
um `.xlsx` com os dados do momento: **Resumo** (todo negócio ativo, mesmo sem plano, mais Corporativo e áreas), **Todas as
ações** (uma linha por ação, com filtro) e **uma aba por negócio** que tem plano. Projeto e frente sem ação também saem, com
a ação em branco. Todos os ciclos entram (coluna Ciclo). "Quem responde" segue a regra de `Avisos::gestoresPorNegocio`, e a
situação é reconciliada antes, como na tela. `App\Services\Planilha` escreve o `.xlsx` na mão (ZIP + XML): a imagem de
produção não tem a extensão `zip`. Texto digitado sai sempre como texto, nunca como fórmula. É para reusar em outra
exportação. Sem botão na tela: abre pelo endereço, como a lista das ações sem responsável. Provas:
`testes/planos_de_acao_excel.php` (16).

**Distribuição da meta por regional (Agro): REMOVIDA em 2026-12-23** a pedido do cliente ("vamos remover 100% dessa
redistribuição por regional do sistema […] porém deixe isso no backlog"). Era provisória (PR #188) e só lia a Projeção.
Saíram tela, menu, rotas `/api/regional*`, serviço, carga, estilos e provas. O desenho, as regras que valeram e onde está
o código: **tema 15 de `docs/BACKLOG-EVOLUCAO.md`**. As tabelas `regional_filial`, `regional_cadastro` e
`regional_distribuicao` saíram do `schema.sql`, mas **não foram apagadas das bases que já existem**: guardam as filiais
marcadas e os ajustes à mão, e nada as lê. Apagá-las só com ordem do cliente. Não devolver a tela sem pedido.

**Diagnóstico só leitura — modo apresentação** (2026-11-26, prévia aprovada: "nas configurações
crie um flag que oculta os botões de edição, redirecionamento, exclusão, plano de ação e adicionar
anexos; mantenha só abrir os anexos que existirem […] na Situação Atual e Tendência, SWOT"; "somente
o perfil ADM aciona"; "priorize a fonte grande"; "mantenha a numeração"). Tabela `configuracao`
(chave → valor) e `ConfiguracaoController` (`GET/POST /api/configuracoes`; todos leem, só ADMIN grava;
chave fora de `CHAVES` é recusada); a sessão (`/api/me`) traz `configuracoes`, e
`App.leituraDiagnostico()`/`aplicarConfiguracoes()` (classe `diagnostico-leitura` no body). Ligada,
vale para TODOS: no Cenário (Situação Atual e Tendências) e na SWOT somem ✎, ⇄, ×, → Plano de
ação, a alça de arrastar e o + / ✎ de anexo; o cartão sem anexo perde o expansor, o com anexo abre
sem ✎/× (`Comentarios.render({ somenteLeitura })`); "Virou ação ↗" e selos (navegação) ficam; texto
de 18 px, inteiro (sem o corte de 3 linhas); a SWOT ganha numeração por quadrante
(`data-numero-swot`). Os botões de incluir (+ da coluna, 🎤, + Novo item/fator) continuam — o
cliente não pediu para escondê-los. **Também esconde a coluna Desafio da DRE** (cliente, 2026-11-26: "quando esta opção estiver acionada
tbm retire / oculte a coluna de desafio da DRE"): `temColunaDesafio` devolve falso com
`App.leituraDiagnostico()` — só a tela; os valores do desafio continuam gravados e a coluna volta ao
desligar. Interruptor em Cadastros › Configurações. Provas:
`testes/configuracao.php` e `provasModoApresentacao` (liga, confere, DESLIGA).
**Sub-opção "mostrar as análises"** (cliente, 2026-11-27: "dentro dela eu tenho que ter ainda a
opção […] de mostrar ou não a coluna de desafio"; "libera para todas as opções possíveis"):
chave `apresentacao_mostra_analises`, interruptor recuado abaixo do principal, só habilitado com
ele ligado. `ConfiguracaoController::analisesLiberadas()` (= modo desligado OU sub-opção marcada)
é a trava do servidor para o "Comparar com" (`propostaNoQuadro`), o simulador e o Aplicar da
diretriz; na tela, `App.escondeAnalisesAdm()` substitui `leituraDiagnostico()` em
`temColunaDesafio`. Continua tudo só do ADMIN — os demais perfis não recebem nada disso.
**Coluna Desafio no Corporativo/agrupamento** (mesmo pedido: "se for selecionado mais de um
negócio, ela só totaliza e não permite mais edições"; "SIM" para aparecer também fora do modo
apresentação): `montarCorporativo` soma o `desafio_linhas` de cada negócio
(`somarLinhasDesafio`, todas `proposta_travada`) e o `desafio_tributos_dre`; a tela mostra
"Desafio 2027 · soma" (`thDesafio`, também no cabeçalho do consolidado) e `celulaDesafio` não
abre campo com `d.corporativo`. **Risquinho na borda do campo** (cliente, 2026-11-27: verde se o
desafio diferente da proposta ajuda o resultado da última linha, vermelho se prejudica; "as
linhas totalizadoras são consequências, não precisam ser identificadas"): `marcaDesafio`, só nos
`<input>` do Desafio — nunca na CBS informativa, nas linhas de % nem nos totalizadores. Regra:
desafio − proposta > 0 melhora (as linhas entram no resultado pela soma com o próprio sinal;
custo é negativo), < 0 piora, |dif| < R$ 1 não marca; a dica (`title`) dá o valor e o efeito.
**Desde 2026-11-29 só marca onde o NEGÓCIO alterou a proposta** (cliente: "essa diferença só pode
ser marcada quando o valor da proposta do negócio foi alterado percentualmente ou nominalmente. Aí
devemos comparar com o desafio"): `l.proposta_origem` em `ORIGENS_LANCADAS` (VALOR, PERCENTUAL ou
FILIAIS — lançado no negócio ou nas filiais; valor igual à projeção também conta). A proposta por
omissão (PROJECAO, PREMISSA, pessoal pela diretriz) não marca — antes marcava quase toda a coluna,
porque o desafio padrão acompanha a receita e a proposta não. Provas: `testes/configuracao.php`
(13), `provasModoApresentacao` (sub-opção e Corporativo sem campo) e `provasRisquinhoDesafio`.

**Comentários na coluna Desafio** (cliente, 2026-11-29: "assim como numa planilha de Excel, você
pode colocar os comentários […] o porquê que aquele número está sendo sugerido"; prévia aprovada):
tabela `desafio_comentario` (negócio, ano do desafio, conta, texto, `origem` ADMIN|SUGESTAO, autor,
data; vários por célula; não se edita, exclui-se). `DesafioComentario`; `POST
/api/projecao/desafio-comentario` (`acao` criar|excluir; só ADMIN e `analisesLiberadas()`, a regra
da coluna); a tela do negócio recebe `desafio_comentarios` por código de conta (só ADMIN; não na
filial nem no Corporativo). Na DRE: triângulo laranja `#b85a0e` no canto da célula
(`comMarcaComentario`, `.marca-comentario`, clicável), balão ao passar o mouse (os dois mais
recentes), janela com o histórico ao clicar no triângulo ou com o **botão direito** na célula
(como "Inserir comentário" no Excel). Comentar não muda número nenhum. Provas:
`testes/desafio_comentario.php` (10) e `provasComentarioDesafio`.

**Apontamentos do desafio** (cliente, 2026-11-29: "nem toda oportunidade ou risco é aplicado 100%
conforme sugerido […] o Adm deveria poder lançar o quanto do valor apontado deveria ser
considerado e também inserir mais apontamentos e os valores a serem considerados e termos ao final
um total"; prévias aprovadas; "aceito suas sugestões"). Tabela `desafio_apontamento` (negócio, ano
do desafio, conta de nível 2, título, justificativa, valor apontado — **positivo melhora o
resultado** —, confiança ALTA|MEDIA|BAIXA, `pct_considerar`, `meses` marcados, `serie` opcional,
`origem` ADMIN|SUGESTAO, autor). **A célula do Desafio = proposta padrão + Σ(valor × %)**, pelo
mesmo motor (`DesafioApontamento::aplicarNoDesafio` → `Projecao::aplicar`: a conta apontada vira
lançamento em VALOR do desafio; a **Receita de Vendas vai primeiro**, para custos e despesas
acompanharem, e o valor dela é sem a CBS, na régua da tela). A célula **não se digita mais**: é
botão (`button.celula-desafio`, com o nº de apontamentos) que abre a **janela dos apontamentos**
(`abrirApontamentos`; a dos comentários virou a parte de baixo dela, mesmos ids `#jc-*`): desafio
padrão · soma considerada · desafio da conta; cada apontamento com confiança (padrão Alta 100%,
Média 50%, Baixa 25%), % editável na linha, editar/excluir e **📊 ver meses**; novo apontamento por
valor ou **marcando os meses no gráfico** — o valor é o quanto os meses marcados passam do padrão,
**a mediana dos meses não marcados** (cliente: "considerar somente a diferença […] deixar um valor
factível em relação aos demais meses"), calculado no servidor (`valorDosMeses`) e na tela com a
mesma conta. **Gráfico mês a mês** (`graficoMeses`): rótulo em toda barra, os meses do valor em
verde-escuro (com padrão, só a parte além dele; a parte dentro, verde-médio), linha tracejada
laranja do padrão, sinal da DRE (despesa para baixo), R$ mil ou R$ milhões (≥ 1 mi); período
**2024 e 2025 completos + o ano até o corte** (`DesafioApontamento::historico`: `dre_historico_mes`
+ `dre_valor`, que manda onde existe). **Quadro "Apontamentos do desafio" LOGO ABAIXO DA DRE**
(`cartaoApontamentos`; "coloque esse quadro logo abaixo da DRE"): cada linha apontável com desafio
padrão, nº, apontado, considerado, desafio da conta e situação — "✓ considerado ok: …" quando os
apontamentos da linha têm valor zero e título "Considerado ok…" (é assim que se registra a linha
analisada e ok; o de valor zero "A avaliar…" aparece pelo título, como pendência); no pé, o
resultado líquido e a margem do desafio sem → com os apontamentos. **No Corporativo**, o quadro da
**Copérdia × 2%** (`cartaoApontamentosCorporativo`, `desafio_apontamentos_negocios`): por negócio a
receita líquida e o resultado do desafio sem e com, e meta 2% da receita líquida, resultado e
quanto falta ("a meta é da Copérdia toda, não negócio a negócio"). `POST
/api/projecao/desafio-apontamento` (`acao` criar|editar|excluir; só ADMIN e `analisesLiberadas()`;
recusa soma, %, travadas — rateios, depreciação carregada —, % fora de 0–100, todos os meses
marcados). A tela traz `desafio_apontamentos`, `desafio_considerados`, `desafio_visao(_padrao)` e
`desafio_historico` (só ADMIN, só no negócio). O selo "ajustado" do cartão do desafio acende também
com apontamento. A API antiga do desafio digitado (`/api/projecao/desafio`, `negocio_desafio_valor`)
continua e soma por baixo; a tela não a usa mais.
**Considerado em reais** (2026-11-30: "na hora de aplicar o usuário pode redefinir o percentual ou o
valor absoluto"): `desafio_apontamento.valor_considerado` (nulo = valor × %); na janela, a coluna
Considerado é campo (`data-ap-cons`, fixado = fundo amarelo) e o % vira referência
(`pct_efetivo`, em itálico); digitar um % ou trocar a confiança volta ao valor × %.
**Mapeamento das oportunidades — apontamentos SUGERIDOS 2027** (carga
`database/desafio_apontamentos_2027.php`, uma vez por `carga_conteudo`,
`DesafioApontamento::carregarSugestoes`; gerada das telas do sistema, só leitura): 164 sugestões
(SUGESTAO, sem autor) com o % da confiança escolhido pelo cliente (Alta 100, Média 50, Baixa 25):
**meses de 2026 acima do padrão JÁ MARCADOS** nas despesas (abaixo), itens não recorrentes de 2026 e
meses fora do padrão nas receitas (Média; com a série e os meses destacados para o gráfico), PPR com
0,5 salário a menos (Alta, "aplicar o cálculo de 0,5 salários a menos"), margem
bruta abaixo da melhor de jan–out 2024–2025 (Baixa), despesa/receita líquida acima do melhor ano
(Baixa/Média), "Considerado ok" (valor zero, com o motivo) e "A avaliar" (valor zero: Rações 8.1 mudou
de patamar em 2026; UBS margem bruta instável; e as linhas que mudaram de patamar). Desafio da
Copérdia: R$ 1,43 mi (0,04%) → **R$ 34,06 mi (0,96%)**; a meta de 2% é R$ 70,97 mi (faltam R$ 36,91
mi). **Meses acima do padrão já marcados** (cliente, 2026-11-30: "todos os valores acima da média já
viessem marcados e totalizados […] o usuário só desmarca o que entende que não faz sentido, ou marca
novos, ou ajusta o valor total"; critério escolhido: **mais de 10% acima da mediana**, contando **só os
meses de 2026**, a base do desafio): nas despesas `LINHAS_PRE_MARCADAS` (8.x menos 8.10, 8.16 e 8.17;
9.2; 11.2 — não no custo e nas deduções, que andam com o volume, nem nas receitas), a sugestão vem
com `meses` marcados de verdade e o valor da régua da janela (`valorDosMeses`: o excesso sobre a
mediana dos não marcados), sobre a série da linha sem os itens não recorrentes apontados à parte
(`serie.pontos`); desmarcar recalcula. Na janela, o **novo apontamento** abre com o gráfico aberto e
esses meses marcados (`mesesPreMarcados`), menos os que outro apontamento da conta já marcou. Linha que
mudou de patamar no ano (mais de 3× o maior ano anterior) vira "A avaliar", sem marcação. A carga
**apaga `negocio_desafio_valor` do ano** (autorizado: "pode apagar tudo que o Adm lançou") e as
sugestões de uma carga anterior, mantém os apontamentos dos administradores e **respeita a
avaliação do negócio na produção**: "Considerar" tira a sugestão, "Desconsiderar" a leva a Alta.
**Visão "Distribuição ADM pelo histórico"** (cliente, 2026-11-30: "uma segunda visão ele mudaria os
valores do rateio corp adm com base nesse percentual"). Chave à esquerda da barra da DRE
(`#projecao-adm-historico`), **todos os perfis, na SESSÃO de cada um** (`$_SESSION['adm_historico']`,
`POST /api/projecao/visao-adm`); nada é gravado. Ligada, `Projecao::rateioAdmDe` troca a parte de cada
negócio (proporção do critério) pelo % da tabela do cliente em `database/rateio_adm_historico.php` (2026
jan–out; 2024 e 2025 também guardados; normalizado a 100%; Usina 0): muda o 16.1 da proposta e do desafio
2027 e o que deriva dele, no negócio e no Corporativo; o total e a divisão entre as filiais não mudam;
realizado e projeção de 2026 também não. Aviso âmbar com os %. A API traz `adm_historico` (ano, rótulo,
pct por cód. do negócio). **Não é congelamento** da distribuição (recusado): a oficial segue ao vivo. Os %
da tabela diferem do realizado do sistema (Agro 34,48% × 36,84%): a fonte é a tabela do cliente.
**Multas não se repetem** (cliente, 2026-11-30: "verifique também se as multas estão sendo mapeadas,
porque multas não deveriam se repetir"). Carga `database/desafio_multas_2027.php`
(`DesafioApontamento::carregarMultas`): as sugestões de multa (reduzidas 3103 estaduais, 3095/9095
federais, 3109 municipais, 3314 por atraso) que ninguém editou e estavam como não recorrentes viram
**"Cortar em 2027", Alta 100%**, marcadas a verificar (3: Pecuária, Supermercados e UBS, de 50%); as que não
tinham apontamento (abaixo do mínimo da análise por reduzida) entram a 100% **sem valor mínimo** (9); a
genérica da linha cede o aumento (`cederGenericas`, a opção A extraída de `carregarReduzidas`). A 3413
(indenização/multa comercial/reposição) **fica como pergunta** — mistura reposição de mercadoria. Copérdia
R$ 40,13 mi → **R$ 40,25 mi (1,13%)**, faltam R$ 30,72 mi.
**Novo apontamento atrás de um botão** (cliente, 2026-11-30: "apenas deixe um botão para adicionar
mais um apontamento […] pensando em otimizar a tela"): com apontamentos na linha, a janela mostra só
**"+ Novo apontamento"** (`data-ap-novo-abrir`); o clique abre o formulário com o cursor no título e um
**"Cancelar"** (`data-ap-novo-fechar`); incluir fecha o formulário. Linha sem apontamento abre com o
formulário aberto; "editar" também o abre (`st.novoAberto`, guardado no redesenho). Os meses acima do padrão
continuam pré-marcados ao abrir. Na bateria, `abrirNovoApontamento(page)` abre o formulário antes de usá-lo.
**Análise por CONTA REDUZIDA** (cliente, 2026-11-30: "analisasse todas as contas reduzidas, quais são as
possibilidades que nós temos de reduzir a conta, de questionar o negócio e se isso vai acontecer
novamente"; brindes "não deveria mais acontecer […] 2027, que é um ano difícil"; mediana por filial como
régua das recorrentes; mínimo R$ 10 mil; sobreposição: **opção A**). Carga `database/desafio_reduzidas_2027.php`
(`DesafioApontamento::carregarReduzidas`, marca `carga`): **168 SUGESTÕES marcadas `verificar`**, gerada
por script só de leitura (base `dre_reduzida_12m` e `dre_reduzida_valor` com **`filial_id = 0` = o
negócio** — a tabela traz o negócio E as filiais; somar tudo DOBRA o valor, erro que saiu nos textos dos
19 pontos da varredura do #178 e foi corrigido por `desafio_pontos_verificar_2027_correcao.php` /
`corrigirTextos`, só onde ninguém editou). Valor = o que a conta leva ao desafio 2027 = 12 meses até
out/2026 × (desafio padrão da linha ÷ 12 meses da linha). Classes: **Cortar em 2027** (brindes, multas
fiscais, juros de mora, viagens indedutíveis; Alta 100%), **Repete em 2027?** (não recorrentes; Média 50%
se nova em 2026, Baixa 25% se também em 2025), **Reduzir** (recorrentes com estratégia; Baixa 25%; régua
= mediana das filiais em despesa ÷ receita líquida, o que as filiais acima gastam a mais, **teto 30% da
conta**; sem 3 filiais comparáveis ou com uma filial com mais da metade da conta, a meta da estratégia) e
**Receita que se repete?** (risco). Fora: contas já apontadas uma a uma (número da reduzida no texto),
rateios, depreciação e o prêmio por desempenho (decisão do PPR). **Opção A**: na linha com itens de
despesa, as sugestões genéricas (`GENERICAS_DA_LINHA`: meses acima do padrão, margem bruta abaixo,
despesa/receita acima do melhor ano) **que ninguém editou** cedem o mesmo considerado (fixado em reais,
razão na justificativa) — 47 genéricas cederam R$ 5,56 mi. Copérdia **R$ 36,06 mi (1,02%) → R$ 40,13
mi (1,13%)**, faltam R$ 30,83 mi.
**Cada clique no gráfico GRAVA** (cliente, 2026-11-30: "conforme eu for clicando, ele já deve
considerar o valor […] para no final só dizer daquele valor quanto queremos aceitar, 75, 25 ou um
percentual que o usuário possa digitar"): no gráfico de um apontamento, marcar ou desmarcar um mês grava
na hora os meses e o valor (não há mais "Gravar os meses"); desmarcar o último = valor zero.
**"↺ Reiniciar análise"** (`data-ap-reiniciar`, sempre que o valor ≠ 0: meses, sugestão ou digitado)
desmarca tudo, zera valor e considerado e volta o % ao da confiança; **"Desfazer"** volta ao estado de
antes do primeiro clique (`st.original`, por apontamento, enquanto a janela está aberta). **% rápido**
100/75/50/25 abaixo do % (`data-ap-pct-rapido`, o ativo em verde; o campo segue digitável). Sob o valor
apontado, a origem: "de N meses marcados", "sugestão (N meses)" ou "digitado". A régua segue a mediana
dos meses não marcados (o cliente escolheu mantê-la em vez de média + desvio padrão).
**Pontos a VERIFICAR COM O NEGÓCIO** (cliente, 2026-11-30, revisão da administração por negócio:
"precisamos confirmar com o negócio. Garanta que essas informações estejam destacadas nos
apontamentos"): `desafio_apontamento.verificar` (+ `verificado_em`, `verificado_por`, `carga`).
Marcado e sem `verificado_em` = **pendente** (`pendente` no `formatar`): linha amarela com
"⚠ Verificar com o negócio" e botão **"✓ Verificado"** na janela (`acao: 'verificado'`, `verificado`
true|false; "desfazer" volta a pendência; não mexe no valor), selo âmbar (`n-apont-verificar`) na
célula do Desafio, linha amarela e "⚠ Verificar" + título no quadro abaixo da DRE, contagem no resumo
e coluna **"A verificar"** no Corporativo (`desafio_apontamentos_negocios[].verificar`). Checkbox
"⚠ Verificar com o negócio" no formulário (criar/editar); **só a marca basta** (2026-11-30: "não
consegui salvar. apenas marquei para validar com o negócio. e cliquei em salvar"): sem título vira
"Verificar com o negócio", sem valor e sem mês vira valor zero (nas despesas o formulário novo já abre
com os meses pré-marcados e grava o valor que o campo mostra). O botão de baixo da janela é **"Salvar"**
(era "Salvar comentário") e grava o que estiver preenchido: o comentário e/ou o apontamento do
formulário (`formularioPreenchido` → `salvarApontamento`); vazio, pede um dos dois. **Linhas travadas** (rateios, depreciação
carregada) aceitam só a pendência de **valor zero** (sem meses e sem considerado): a célula travada
com apontamento vira botão (`celula-desafio-travada`). Carga `database/desafio_pontos_verificar_2027.php`
(`DesafioApontamento::carregarPontos`, idempotente pela marca `carga`): **41 pontos** ADMIN sem autor,
Alta 100% — os **22 da revisão** (com valor só Cereais brindes +350 mil, Agro hedge +900 mil e Agro
acerto de estoque +750 mil: "100% já, marcado a verificar") e **19 da varredura** da Controladoria
(contas reduzidas jan–out/2026 × jan–out/2025 sem apontamento próprio, todos aprovados como perguntas
de valor zero; ficaram de fora a taxa de cartão — reclassificação dos descontos concedidos na mesma
11.2 —, PIS/COFINS de não sócio, AVP do Agro e receitas já sugeridas como risco). A mesma carga põe nas
10 sugestões do PPR o título "1 PPR em 2027 — decisão da empresa (diretriz 1,5)" e o prefixo da decisão
("valor fixo para toda a empresa; o negócio não ajusta"), uma vez só, **sem** a marca. Copérdia:
**R$ 36,06 mi (1,02%)**, faltam R$ 34,91 mi para os 2%.
As suítes que provam o **desafio padrão** (`desafio`, `desafio_ajuste`, `desafio_drivers`,
`rateio_matriz`, `desafio_apontamento`) suspendem os apontamentos e os devolvem no fim
(`testes/apoio/suspender_apontamentos.php`, fora do laço `testes/*.php`); a bateria não tem banco e
roda com as sugestões — as âncoras dela (Cereais −11.587.575, −2,16%; Copérdia +34.060.391, 0,96%,
faltam R$ 36,91 mi) já as contam, e as provas que lançam e apagam mexem só no próprio apontamento.
No Corporativo, o selo "ajustado" do desafio fica embaixo do nome (todo negócio o tem com as sugestões;
ao lado, a tabela passava 42 px de 1850).
**Histórico mensal** (`dre_historico_mes`, carga `database/dre_historico_2024_2025.php`, uma vez por
`carga_conteudo`): Qlik *DRE - Gerencial Filiais*, nível 2, jan/24–dez/25, por negócio — só para os
gráficos, **nenhum cálculo lê**. Os rateios (14.x) ficaram fora: naquele app a 14.3 traz a 16.1
somada (conferido contra `dre_2025_11_12.php`: 706 de 726 pares iguais, os 20 diferentes eram todos
a 14.3). **Oportunidades com "📊 ver meses"** (cliente: "aqui também deveríamos ter a mesma opção"):
cada linha do quadro traz `serie` (`Oportunidades::quadro`/`picos`) com **nov–dez do ano anterior
só no gráfico** (faixa amarela, "nov e dez fica no gráfico"; fora da mediana e dos meses fora do
padrão — o cálculo de 25/11 não mudou: conferido igual ao `main` nos 11 negócios e no Corporativo).
Item: todos os meses do ano formam o valor; mês fora do padrão: só a parte além da mediana. Provas:
`testes/desafio_apontamento.php` (18) e `provasApontamentoDesafio`; a prova do desafio digitado em
`provasDesafioEExpansores` passou a lançar um apontamento.

**Plano de ação, Tabela: clicar abre o nível de baixo; fonte de projetor** (2026-11-26, prévia
aprovada: "ao clicar em um projeto ele abra as frentes; ao clicar em uma frente abra as ações
específicas da frente […] aumentar a fonte para o data show"): seta ▸/▾ e nome clicável nas
linhas de projeto (`data-alterna-proj`) e de frente (`data-alterna-ini`), no MESMO estado do
"Mostrar até" e da Lista (`projetosFechados`, `iniciativasFechadas`); a tabela sobe de 13,8 para
16 px, o projeto para 18,4 px e a frente para 16,8 px.

**Matriz de Execução (Cascata): a escolha em primeiro plano** (2026-11-26, prévia aprovada:
"diminua a largura do eixo e de indicadores; priorize maior visibilidade na escolha; a
maior fonte possível"): o eixo vira faixa de 44 px com o nome na vertical; a escolha tem
fonte de 18 px (renúncia 16 px) e ~46% da largura; indicadores ~13% e meta ~8%
(`.col-*` em `cascata.js`, larguras com `table-layout: fixed` a partir de 992 px; abaixo,
mínimos e a caixa rola de lado). No celular a página já rolava 21 px de lado antes disso,
por um botão de menu no topo da Cascata — não é da tabela.

**Premissas em três faixas** (2026-11-25, só layout): "O que o negócio define" (todos os
campos de digitar, com o bloco de pessoas), "Fixado pela diretriz" (só leitura:
`fixa(chave)` nas premissas e `diretriz.beneficios` nos benefícios; mesma regra de antes,
só muda de lugar) e "O que a proposta dá hoje" (Cresc. Real, Total, % Custos). Ids e
classes que a bateria lê (`.bloco-pessoas`, `#pessoas-quadro`, `#abono-total`,
`[data-diretriz]`, `.aviso-leituras`) ficaram.

**% de margem bruta no desafio extra** (2026-11-25, substituído no mesmo dia pela coluna
Desafio da DRE, conta a conta — ver "Desafio da administração" em Regras de negócio).

**Cartão do desafio = a DRE, em tempo real** (2026-11-25: a coluna Proposta "deve refletir
conforme o que ele for preenchendo na DRE … precisa atualizar em tempo real"):
`repintarProposta` (cada gravação de célula da DRE) repinta também o `.painel-desafio`. E o
**faturamento do cartão sai SEM a CBS**, como a linha 1 da DRE de 2027: o motor e o desafio
guardam a receita bruta COM o PIS/COFINS (formato da carga); a tela tira a mesma parte, na
taxa `taxaCbsDoCartao` (linha CBS ÷ receita bruta da proposta), nas duas colunas — a Proposta
fica igual à linha 1, e a linha de baixo vira "CBS". (O desafio se lança na coluna Desafio
da DRE desde o fim do mesmo dia; o cartão só resume.)

**Rateio Corporativo Administrativo (16.1) CALCULADO e TRAVADO** (pedido do cliente,
2026-11-24: "gere um critério de rateio por negócio, olhando para a coluna K 'saldo' e
por período / mês […] numa proporção de valor orçado. Bloqueia o campo"). O total a
ratear é o saldo planejado dos 43 centros de custo corporativos da Matriz, mês a mês
(`database/rateio_adm_2027.php`, gerado da `Rateio Corporativo 2027.xlsm`, coluna Saldo:
**−R$ 36.055.664,44** desde a planilha de 02/12 (mesmos 43 centros e regra; só o 5203 Diretoria Administrativa
mudou, −R$ 1.385.713,11 → −R$ 1.414.921,58, em novembro: −R$ 29.208,47 de resultado, R$ 11,9 mil na Agropecuária);
antes, −R$ 36.026.455,97 desde a 2ª planilha de 30/11 (mesmos 43 centros e regra; 22 centros caíram, TI −R$ 27,6 mil,
Financeiro −R$ 24 mil e Contabilidade +R$ 22,8 mil de crédito os maiores; +R$ 153.200,00 de resultado, R$ 62 mil na
Agropecuária); antes, −R$ 36.179.655,97 desde a 1ª planilha de 30/11 (mesmos 43 centros e regra; 22 mudaram, Direção Geral
+R$ 104,8 mil, TI +R$ 61,8 mil e Contabilidade +R$ 49,7 mil os maiores, Ambiental −R$ 50,2 mil; +R$ 440.226,86 de
resultado, R$ 179 mil na Agropecuária); antes, −R$ 36.619.882,83 desde a planilha de 27/11 ("Rateio Corporativo ADM 2027.xlsm",
mesmos 43 centros e mesma regra; 14 mudaram, 5237 Infraestrutura −R$ 282 mil e 5160 Logística
+R$ 111 mil os maiores; +R$ 394.154,50 de resultado, R$ 161 mil na Agropecuária);
antes, −R$ 37.014.037,33 desde a 2ª planilha de 25/11 (sem as colunas de débito e crédito; o
gerador lê as colunas pelo nome do cabeçalho; 22 centros mudaram, Direção Geral −R$ 386 mil
e Marketing −R$ 250 mil os maiores); antes, −R$ 37.735.231,41 desde a planilha nova de 25/11 — o cliente mandou "Rateio Corporativo
ADM 2027.xlsm", guardada com o nome antigo; nela a 5205 CONTABILIDADE ganhou R$ 21,48 mi de
créditos em sete meses e a 5162 MARKETING R$ 203 mil de despesa; era −R$ 59.011.744,41). A parte de cada negócio é a proporção da proposta de 2027 dele
nas linhas de `Projecao::CRITERIO_RATEIO_ADM` (8.1 vendas, 8.2 promoções, 8.5 pessoal,
8.7 serviços profissionais, 8.8 serviços em geral, 8.11 manutenção, 8.12 materiais,
8.14 viagens; as contas "sem valor" da planilha de critério são custo na DRE e já
estão fora). **Ao vivo** (decisão do cliente): `Projecao::rateioAdm` recalcula o
critério de todos a cada tela (≈0,1 s), então a parte de um negócio muda quando
outro lança despesa. Travada no negócio, no desafio, no Painel e nas filiais (estas
pela parte de cada uma no critério do negócio); a API recusa o lançamento. **A 14.3
continua como está, lançável** (decisão do cliente, 2026-11-24, ciente de que a
planilha cobre quase todo o corporativo que em 2026 se dividia entre 14.3 e 16.1).
Provas: `testes/rateio_adm.php`.

**Rateio Corporativo Negócio (14.3) CALCULADO e TRAVADO** (pedido do cliente,
2026-11-24: "distribua o valor mensalmente por negócios […] respeitar a distribuição
somente para o Negócio que está mencionado na coluna H; quando a coluna F menciona as
filiais, observar somente essas […]; lançar na célula rateio corporativo negócio,
bloquear célula"). `database/rateio_negocios_2027.php`, gerado de duas planilhas:
`Rateio Corporativo Negocios 2027.xlsm` (coluna "Saldo" por centro de custo e mês;
**−R$ 37.525.093,31** desde a planilha de 02/12 (mesmos 28 centros e regras; só o 5151 Agropecuária Compra/Venda
mudou, −R$ 1.016.910,23 → −R$ 1.531.538,23, inteiro na Agropecuária: −R$ 514.628,00 de resultado); antes,
−R$ 37.010.465,31 desde a 2ª planilha de 30/11 (mesmos 28 centros e regras; 18 centros caíram, 5170 Mercado-Geral
−R$ 50,6 mil, 5192 Engenheiros Agrônomos −R$ 46,1 mil e 5152 Agropecuária Geral −R$ 33,4 mil os maiores; o 5112 ficou em
−R$ 708.521,44; +R$ 173.300,00 de resultado, R$ 91 mil na Agropecuária e R$ 61 mil nos Supermercados); antes,
−R$ 37.183.765,31 desde a 1ª planilha de 30/11 (28 centros: volta o **5112 GERÊNCIA SUINOCULTURA**
(−R$ 709.721,44), que a planilha de critérios dá à Pecuária, critério 3, filiais 1, 60, 117 e 124; e o **5163
CENTRAL DE COMPRAS** (−R$ 116.424), que por **decisão do cliente (30/11: "Critério 8, para o 5163, utilizar o
critério 8 distribuindo para agropecuária e supermercado")** entra pelo critério 8, negócios 8 e 9, todas as
filiais — `DECISOES` no `scripts/gerar_rateio_neg.py`; outros 15 centros caíram R$ 586 mil; −R$ 239.696,54 de
resultado, −R$ 709.548 na Pecuária e +R$ 255 mil na Agropecuária); antes, −R$ 36.944.068,77 desde a planilha de 27/11 (mesmos 26 centros e regras; mudaram 5151,
5152, 5192, 5196, 5224 Tecnoeste e 5232 Tecnorte — +R$ 734.641 de resultado, R$ 521 mil na
Agropecuária; ver o README de `fontes/planejamento-2027/rateios/`); antes, −R$ 37.678.709,77
desde a de 25/11, que já não traz o 5163 nem o 5112 GERÊNCIA
SUINOCULTURA — a Pecuária fica só com a parte do Tecnoeste —, com pequenos acréscimos em 15
centros; antes, −R$ 38.463.558,85) e `Critérios de rateios.xlsx` (por centro de custo: critério,
filiais, negócios; e as contas de cada critério). Por centro de custo, a parte de cada
negócio é a proporção da proposta de 2027 no critério — DESPESAS (as linhas de
`CRITERIO_RATEIO_ADM`) ou FATURAMENTO (receita bruta; critérios 16, 22, 33, 37) —, só
nos negócios da regra e, quando ela lista filiais, só nelas (o negócio pesa pela soma
delas); "Todas" = o negócio inteiro. Um negócio só leva o centro inteiro. Nas filiais,
pelo critério de cada uma. Ao vivo, da MESMA base da 16.1 (`Projecao::rateios`, uma
chamada a `resumoDosNegocios` com as filiais). Decisões (padrões aceitos pelo cliente,
2026-11-24): o 5163 CENTRAL DE COMPRAS ("apenas planejar", sem regra) ficava FORA
(−R$ 116.424) — **desde 30/11 entra pelo critério 8, Agropecuária e Supermercados** (decisão do cliente); as contas de CUSTO dos critérios 1 e 2 ficam fora (a proposta não as
separa no Custo das Vendas); o 5191 (sem critério) vai inteiro à Agropecuária. Rateado:
−R$ 37.525.093,31 (era −R$ 37.010.465,31; antes, −R$ 37.183.765,31, −R$ 36.944.068,77, −R$ 37.678.709,77 e −R$ 38.347.134,85). O gerador lê as colunas pelo nome do cabeçalho. Provas: `testes/rateio_negocios.php`.

**Rateio Financeiro (14.2) CARREGADO e TRAVADO** (pedido do cliente, 2026-11-24:
"atualize o rateio financeiro por negócio no projetado / orçado de 2027, totalizando por
ano, ou seja na coluna proposta. E bloqueie a célula"). `database/rateio_financeiro_2027.php`,
gerado de `Rateio_Financeiro - site planejamento.xlsx` (coluna "Rateio_fin_negocio": o
valor de cada negócio em cada mês de nov/25 a out/26). Cada mês do calendário vai para o
mesmo mês de 2027; o ano é a soma dos 12: −R$ 95.923.100 (Agropecuárias −52,60 mi,
Cereais −19,93 mi, Pecuária −12,75 mi). Carga fixa, sem critério (a planilha já traz o
valor por negócio). Nas filiais, pela projeção de 2026 da 14.2 de cada uma. Provas:
`testes/rateio_financeiro.php`.

**Só as linhas de rateio (14.2, 14.3, 16.1) e a depreciação (8.10, menos na Pecuária)
ficam travadas** (cliente, 2026-11-24: "mantenha os campos de edição, somente bloqueie os
campos de rateios"); a 14.1 continua lançável. A tela descarta resposta que não é do último pedido
(`SecaoProjecao.pedido`): com os rateios as respostas ficaram ~0,2 s mais lentas, e a de
um negócio anterior chegava depois e repintava o negócio errado.

**Agrupamento no Corporativo** (pedido do cliente, 2026-11-24: "preciso poder
selecionar e totalizar mais de um negócio, por exemplo Leite mais Postos de
resfriamento de leite"; e no mesmo dia: o checkbox DENTRO do seletor de negócio, soma
automática). O seletor da Projeção (`seletorNegocios`) tem "Corporativo — todos os
negócios" e uma caixa por negócio: um marcado = a tela dele (editável); dois ou mais =
a soma, sozinha, sem botão (700 ms depois do último clique); o `<select>` de antes fica
escondido e é ele que escreve no contexto do menu. A soma recarrega a tela só com eles
(`GET /api/projecao?corporativo=1&negocios=4,12`, `ProjecaoController::grupoPedido`:
ids fora da lista são ignorados, e nenhum válido ou todos = o Corporativo). É a MESMA
soma do Corporativo (`montarCorporativo` com a lista filtrada), então DRE, desafio,
oportunidades, tributos e pessoas saem do agrupamento. O nome diz quais negócios
são; a escolha fica no `localStorage` (`projecao.grupo`); o dossiê imprime sempre o
Corporativo inteiro. **Agrupar é de todo perfil com dois ou mais negócios** (cliente,
2026-11-26: "não consigo mais selecionar mais de um negócio […] volte como estava" — o
pedido de 2026-11-24 nunca restringiu por perfil; a trava "mesmo perfil do Corporativo"
foi decisão minha, herdada do consolidado, e escondia as caixas de um GESTOR). Quem
enxerga todos (ADMIN, CONTROLADORIA, DIRECAO) tem as caixas **e** o "Corporativo —
todos"; os demais têm só as caixas dos negócios DELES (`pode_agrupar`), e a soma vai
direto (`agrupadoEm`), sem passar pelo Corporativo do menu, que esse perfil não tem.
No servidor, `grupoDoEscopo`: só ids do escopo do usuário, no mínimo dois ("todos os
meus" vale — não é o Corporativo da cooperativa); menos que isso, a tela do negócio.
Só para ver, como o resto do agrupamento. Prova: `testes/agrupamento_escopo.php`
(gestor de prova com três negócios; soma = soma das telas; Cereais forjado é ignorado).

**Quadro "realizado, planejado e visão realista": comparar com a Proposta do ano seguinte**
(cliente, 2026-11-26: "traga o projetado para 2027 e compare com o projetado 2026, para cada um
dos indicadores"; prévia aprovada). Seletor "Comparar com: Visão realista | Proposta 2027" no
quadro do Corporativo e no do negócio (`seletorBlocoVisao`, `SecaoProjecao.visaoBloco`, abre na
visão realista): o bloco da direita mostra a visão realista OU três colunas azuis — Proposta 2027,
2027 × 2026 em R$ e em % (em % da receita líquida, a diferença em p.p.) —, sempre contra o "Real +
Plan." do ano. Um bloco por vez, para a tabela caber em 1366 px sem diminuir a fonte (com os dois
eram 14 colunas). O servidor põe `proposta` em cada conta de `visao_ano`, `visao_ano_negocios` e
`visao_ano_total` (`propostaDaVisao` = a coluna Proposta da DRE; o total é a soma). **Na receita
bruta a proposta soma a CBS proposta**: o quadro sai da DRE carregada, em que a Receita Bruta
INCLUI o PIS/COFINS, enquanto a DRE do formato 2027 o põe na linha informativa CBS — conferido:
quadro(1) = DRE(1) + CBS em todos os negócios. Prova em `provasVisaoDoAno`.
**Só do ADMIN e só com o modo apresentação desligado** (cliente, 2026-11-26: "essa tela deve ser
apenas para os administradores […] dos negócios que estiverem selecionados; a flag deve estar
desativada" — a do Diagnóstico só leitura): `propostaNoQuadro` passa por TODA resposta da
Projeção (as três do `listar` e as das gravações) e, sem a permissão, tira `proposta` de
`visao_ano`, `visao_ano_negocios` e `visao_ano_total` — a trava é do servidor; a tela só esconde
o seletor (`pode_comparar_proposta`) e volta à visão realista. Os demais perfis continuam com o
quadro de antes. Os negócios do quadro são os selecionados: Corporativo, o agrupamento ou o negócio.
Provas: `testes/agrupamento_escopo.php` (gestor sem, ADMIN com, ADMIN com a flag ligada sem) e
`provasModoApresentacao`.
**Terceiro bloco: "Desafio 2027"** (cliente, 2026-11-26, prévia aprovada): Proposta 2027, Desafio
2027 (a coluna Desafio da DRE do ADMIN, `desafio_linhas`, pela mesma `propostaDaVisao` — na
receita bruta com a CBS) e Proposta × desafio (R$; p.p. no modo %). Três colunas, como os outros
blocos, para caber em 1366 px. Mesma trava: só ADMIN, flag desligada (`propostaNoQuadro` tira
`desafio` junto com `proposta`).

**Simulador de diretrizes e diretriz editável** (cliente, 2026-11-26: "se eu, como diretor,
quiser visualizar o impacto no resultado de todos os negócios apenas reduzindo o PPR de 1,5 para
1, ou aumentando para 2 […]"; prévia aprovada, com "analisar em diferentes cenários: despesas
operacionais, despesa com pessoal, resultado do negócio após rateios corporativos e financeiro, e
resultado líquido"; e "faça as diretrizes editáveis pelo administrador, com o botão Aplicar").
Cartão no Corporativo (e no agrupamento), só ADMIN e com o modo apresentação desligado — a mesma
regra do "Comparar com". Campos: PPR (salários), reajuste de pessoal, vale, abono assiduidade,
abono resultado. **Simular** (`GET /api/projecao/simulacao`) refaz a conta de cada negócio pelo
MESMO motor com `Projecao::$diretrizSimulada` (vale só naquela requisição; nada se grava) — o
rateio administrativo inclusive, que se distribui pelas despesas propostas — e devolve as linhas
3, 7, 8.5, 15 e 18 com a diretriz vigente e com a simulada; a tela mostra a linha escolhida, o %
da receita líquida e o impacto. A diretriz vigente dá impacto zero (prova). PPR 1,5 → 1 na base
local: +R$ 2.338.000 no resultado líquido consolidado (a receita líquida não muda). **Aplicar**
(`POST /api/projecao/diretriz`, com `confirm()` que mostra o impacto) grava em `diretriz_valor`
só o que difere do documento (`Projecao::DIRETRIZES`, que continua no código); `{restaurar:true}`
apaga tudo e volta ao documento. A partir daí `Projecao::diretriz()` devolve o documento com o
gravado por cima (lido uma vez por requisição; `esquecerDiretrizesGravadas` depois de gravar) e a
fonte diz "alterada pelo administrador em …". Muda a proposta das linhas de pessoal que o negócio
NÃO digitou; lançamento não é tocado (`lancamentos_intocados.php`). Provas:
`testes/simulador_diretriz.php` (zero impacto na vigente, PPR 1, só ADMIN, flag, aplicar = o
simulado, nenhum lançamento muda, restaurar) e o bloco do simulador em `provasVisaoDoAno`. Na
limpeza do banco depois da bateria: `diretriz_valor` = 0.
**Negócio com pessoal digitado à mão** (cliente, 2026-11-27: vários negócios davam impacto zero —
"isso não faz sentido"): o motor respeita o lançamento da 8.5, então a diretriz simulada não chegava
neles. O simulador agora põe sobre o lançamento a diferença que a diretriz provoca na conta de
pessoal DELE (`pessoal_diretriz.proposta` simulado − vigente: PPR sobre a folha, reajuste, vale e
abonos × o % de atingimento previsto — assiduidade e meses com resultado), nas linhas 8.5, 7, 15 e
18, e marca o negócio (✎, `pessoal_lancado`; `ajuste_lancado` = essa parte). "Aplicar" NÃO muda
lançamento: a confirmação mostra o impacto de aplicar (simulado − Σ `ajuste_lancado`) e, à parte, o
que chega quando os negócios marcados relançarem. Em "Despesas operacionais" a tabela traz também
"dos quais pessoal" (8.5), vigente e simulada (cliente, 2026-11-27).

**Pendências com o cliente** (não implementar sem resposta):
- Fábrica de Rações, ração de suínos: as 4 perguntas sem resposta (como a Fábrica
  ganha, de onde vem o volume, valorização da matéria-prima, faturamento).
- Drivers de Cereais, UTM e UBS.
- Cereais com desafio NEGATIVO (−R$ 6,8 mi no banco local): a diretriz não aceita
  meta negativa; a tela só destaca.
- **Produção:** os Custos do Leite estão lançados como +300.000.000 (sinal
  trocado). Isso infla o Corporativo (linha 8 com cerca de R$ 793 mi). Quem corrige
  é o negócio, relançando com sinal negativo; dá para oferecer um alerta de
  "lançamento gravado com sinal oposto".
- Tabelas da Projeção no celular (rolagem lateral): proposto, não aprovado.
- Lançamentos de nov–dez/25 no quadro, estoque e juros em jan–out: oferecidos.

**Fontes do Qlik usadas nos drivers e na DRE de nov–dez/25** (extraídas em
23/11/2026):
- DRE - Gerencial Nova `3aa6bf76-…`: `[Valor Realizado]` por `[Cód Indicador]`;
  filiais com duas dimensões (`[Cód. Negócio]`, `[Cód. Filial]`) e
  `Concat(Aggr(…))`, um mês por consulta, `Repeat('#',1500)` para a saída ir a
  arquivo.
- App Leite `e5ed18f6-0e4a-4c29-94e6-18b951d67fe9`: `[Qtde Líquida Item]`,
  naturezas 1101 e 1102.
- Comercial Global `4aed35d9-…`: Linha `'RACOES BOVINOS IND.'`, Qtde × Peso Padrão
  ÷ 1.000.

**Provas da Projeção:**
- PHP: `projecao_base.php`, `desafio.php`, `desafio_drivers.php` (cria cota e
  bovinos de prova), `cenario.php`, `oportunidades.php`, `diretriz_2027.php`,
  `pessoas.php`, `questionamentos.php`.
- Na bateria de tela (`sistema.js`), as provas do MECANISMO das premissas usam
  `NEGOCIO_PREMISSAS = 'SUPERMERCADO'`, porque a Pecuária tem driver e não responde
  ao IPCA. `comPremissasNeutras(page, fn, alvo)` recebe o negócio.
- Depois da bateria, confira: `projecao_valor` só com `VALOR 731798725.00`
  (Pecuária) e `negocio_item_avaliacao` vazia.

## Arquitetura

- **Onde fica o quê**: `app/` (Core, Controllers, Services), `views/` na RAIZ —
  não em `app/Views/` — com as três telas que existem (`shell.php`, o one-page
  atrás do login, com as 19 `<section class="secao d-none">`; `login.php`; e
  `participante.php`, a do celular sem login), `public/` (front controller e
  assets), `database/`, `cli/`, `config/`, `testes/`, `docs/`.
  Qual arquivo atende qual seção **não está escrito aqui de propósito**: o mapa
  vive em `App.recarregarSecaoAtiva()` (`app.js`), e uma segunda cópia num
  documento é a que ninguém atualiza. Este guia cita o arquivo quando explica
  uma regra, não como catálogo.
- **Front controller**: `public/index.php` — tabela de rotas em `switch (true)`.
  Todo método de controller termina em `Json::ok()`/`Json::erro()` (ambos
  encerram a execução), mas cada `case` ainda leva `break;` defensivo.
  Ele também **serve os assets** ele mesmo, por um mapa de extensão→MIME no
  topo do arquivo. Isso tem uma consequência prática: **tipo de asset novo que
  não esteja no mapa vira 404**, não arquivo entregue — é uma linha a
  acrescentar, mas quem não souber vai procurar o defeito no HTML. A forma
  antiga (devolver `false` e deixar o servidor embutido resolver) foi
  abandonada por duas medições: o arquivo saía sem `Content-Type`, sem cache e
  sem `nosniff`; e o `php -S` respondia a esse `false` **incluindo o
  `index.php` de novo na mesma requisição**, onde a redeclaração de
  `versao_asset()` derrubava o pedido com erro fatal — bastava um robô pedir
  `/index.php`. Por isso os cabeçalhos de segurança aparecem **duas vezes** no
  arquivo: este bloco sai antes do bloco geral, e sem repeti-los `/index.php` e
  `/.htaccess` respondiam sem CSP nenhuma.
- **Cabeçalhos de segurança**, no topo do front controller e **antes de abrir a
  sessão**: `X-Content-Type-Options`, `X-Frame-Options: DENY`,
  `Referrer-Policy: same-origin`, `Content-Security-Policy`, HSTS quando a
  requisição chegou por HTTPS, e `header_remove('X-Powered-By')`. A ordem é
  deliberada e custou um defeito: o handler de sessão consulta o MySQL, e uma
  queda do banco estourava a exceção **antes** dessas linhas — a resposta 500
  saía sem CSP, sem `X-Frame-Options` e com a versão do PHP à mostra,
  justamente nas rotas autenticadas.
  A CSP é `default-src 'self'` com `style-src` liberando `'unsafe-inline'` e
  mais nada. Ela não é decoração: é o que **proíbe**, na aplicação inteira,
  `<script>` embutido no HTML, `onclick=` no atributo e qualquer `eval` — hoje
  não existe uma única ocorrência dos três, e código novo que use qualquer um
  deles simplesmente não roda no navegador. É também a razão de fundo das
  bibliotecas vendoradas: sem `script-src` para um CDN, referenciar um CDN é
  código morto, não escolha de estilo. E é o que faz a bateria de sistema não
  poder usar `page.waitForFunction` (ele avalia string como JS) — está anotado
  em `testes/README.md`, mas a causa é esta linha.
- **Fuso horário — o servidor e o banco precisam concordar.** O contêiner roda
  em UTC e a cooperativa trabalha em UTC−3, então das 21h à meia-noite o
  servidor já estava no dia seguinte. Isso marcava como ATRASADA a ação que só
  vence amanhã, podia disparar o relatório semanal num domingo à noite e
  gravava `data_reg` do dia errado no diário. `config/config.php` resolve com
  `date_default_timezone_set(env('TZ_APP', 'America/Sao_Paulo'))`, e o arquivo é
  carregado por **todos** os pontos de entrada — front controller, migração e
  CLI de avisos —, então o fuso vale para os três.
  Só que metade das decisões de data é tomada no **SQL**, não no PHP:
  `Avisos::despachar` usa `date('Y-m-d')`, `Consolidacao::sincronizarAtrasos`
  usa `CURDATE()`, e os dois decidem a mesma coisa. Por isso o `Database`
  manda `SET time_zone` na abertura da conexão, com o **deslocamento**
  (`date('P')`, e não o nome da zona: nome exige as tabelas de fuso carregadas
  no MySQL, o que nem sempre acontece). Data nova, venha de `NOW()` ou de
  `date()`, já nasce concordando — mas só porque essa linha existe.
- **Core** (`app/Core/`): `Auth` (sessão, perfis ADMIN/CONTROLADORIA/DIRECAO/
  GESTOR/LEITURA, escopo usuário×negócio, CSRF via header `X-CSRF-Token`),
  `Database` (PDO, sempre prepared statements; é ele que acerta o fuso da
  conexão — ver o bullet do fuso horário), `Json`, `SessaoBanco`
  (sessões em MySQL na tabela `sessao` — sobrevivem a deploys; cookie 30 dias),
  `Versao` (o **pulso**: um contador por planejamento que sobe a cada escrita,
  marcado DENTRO de `Auth::exigirEdicaoPlanejamento()` para que endpoint novo
  não precise lembrar de marcá-lo — ver "Duas telas juntas") e `Email` (cliente
  SMTP/API escrito à mão: sem Composer, não há biblioteca para isso).
- **Serviços** (`app/Services/`): `QlikSync`, `Recorrencia` (repetição das
  ações por GRADE de dias — usada pelo cadastro), `Periodos` (as datas avulsas
  da ação: qual manda agora e como ela avança), `Avisos` (e-mails do plano
  de ação), `Consolidacao` (reconciliação do que é *consequência*: atraso da
  ação e período/status do projeto). `Consolidacao::reconciliar($planId)` roda
  no começo de **toda leitura** que exibe esses campos — Projetos, Painel e
  Relatório. Deixá-la só em Projetos fazia o painel da direção contar zero
  atraso até alguém abrir a seção, e os números mudavam sozinhos depois.
  `Fatores::exigirSemAcao` é a guarda **compartilhada** por `FatorController` e
  `ColetaController`: excluir um fator (ou a ideia que virou fator) apaga junto
  o promovido à SWOT, e ele também pode carregar o `desdobramento_id` — a guarda
  confere `f.id IN (…) OR f.promovido_de_id IN (…)`, senão a ação ficava no
  plano sem origem nenhuma. Ela é uma casca sobre **`Fatores::acoesQuePrendem`**,
  que devolve `[fator => ação]` para uma lista inteira: é a MESMA consulta que
  alimenta o `acao_trava` da listagem, com que a tela desabilita o × antes do
  clique. Uma definição só de "está preso" — a tela e o servidor não podem
  discordar.
  Os quatro serviços mais novos existem pelo MESMO motivo do `Fatores`: uma
  regra que passou a ter **dois chamadores**. `Quiz` (o que cada alvo de
  pergunta significa — o lado da resposta, o limite de texto, o contexto que
  desce ao celular: nasceu repartido entre controller e tela), `Cruzamentos`
  (a regra do par da TOWS, pedida pela tela autenticada **e pela rota
  pública**), `Bloqueio` (o cadeado de edição, com as guardas que o servidor
  aplica) e `CargaConteudo` (texto redigido fora do sistema, aplicado pelo
  migrate e pela CLI). Serviço aqui não é camada por gosto: é onde a regra fica
  escrita **uma vez**, para que a segunda cópia — que na prática é a frouxa, e
  no caso do `Cruzamentos` seria a exposta sem login — não chegue a existir.
  Cada um está explicado na sua seção de regra de negócio, abaixo.
  Autoload PSR-4 caseiro em `public/index.php`
  (`App\` → `app/`);
  **não há Composer nem `vendor/`** — nada de dependência externa em PHP.
- **Contexto: ciclo × negócio.** O **negócio** é seletor do menu lateral — troca
  o dia inteiro. O **ciclo** não: ele é escolhido em **Cadastros › Ciclos &
  Horizontes** (`#sel-ciclo-uso`), e o menu apenas MOSTRA qual está em uso
  (`#ciclo-atual`, com atalho para a aba). Lado a lado no menu, os dois pediam o
  mesmo gesto para decisões de escalas muito diferentes — a do ciclo se toma uma
  vez por ano. Quem guarda a escolha continua sendo o núcleo
  (`App.trocarCiclo`), não a seção: o ciclo alimenta `contextoParams()` de todas
  as telas, e estado desses em seção que se repinta some no primeiro redesenho.
  O rótulo tem uma fonte só (`App.rotuloCiclo`), usada pelo menu e pela topbar.
  O cabeçalho do menu é **espaço tirado da navegação** — ele empurra as
  dezoito seções para baixo. Por isso rótulo, valor e o ⚙ dividem UMA linha,
  o subtítulo "Planejamento Estratégico" só aparece onde a topbar o esconde
  (`d-sm-none`, abaixo de 576px) e no menu vai só o NOME do ciclo, com o
  ano-base no `title`: numa linha só, "2027–2035 (base 2026)" era cortado
  justamente no ano-base, e meia informação engana mais que informação nenhuma.
  Medido: 238px → **144px** antes do primeiro item (desktop), 173px no celular.
  A engrenagem é a MESMA da topbar, por `<use href="#i-engrenagem">` — o
  símbolo é desenhado uma vez no `shell.php`, senão as duas cópias divergiriam
  na primeira revisão do ícone e o leitor lê "mesmo símbolo" como "mesmo
  destino".
- **Menu sem Hub e sem Cadastros** (cliente, 2026-12-22: "o Hub do planejamento remover totalmente. o Cadastro
  apenas remova a opção do menu […] e mantenha ele aonde já está"). O **Hub saiu do sistema inteiro**: tela
  (`secoes/hub.js`), `<section id="secao-hub">`, item do menu, chave em `recarregarSecaoAtiva` e o
  `PlanejamentoController::checklist()` — doze consultas a cada `/api/contexto`, que agora devolve só
  `{planejamento}`. Os **Cadastros** continuam inteiros, só fora do `#nav-secoes`: abrem pela engrenagem ⚙ da
  topbar (`#btn-cadastros`) e pela do cabeçalho do menu (`#link-trocar-ciclo`), e `App.mostrarSecao('cadastros')`
  segue valendo. O menu tem 18 links desde então (prova "nenhuma seção se perdeu", com `hub` e `cadastros` em
  `FORA_DO_MENU`). Não devolver nenhum dos dois ao menu sem pedido.
- **Menu lateral com tópicos recolhíveis** (2026-09-02, pedido do cliente, no
  padrão do CRM Agro): Painel solto (até 2026-12-22 também o Hub e os Cadastros —
  ver *Menu sem Hub e sem Cadastros*); Diagnóstico, Estratégia,
  **Relatórios** e Encontro como tópicos com cabeçalho
  (`<button class="cabecalho-grupo">`, `aria-expanded`) e chevron. Nascem
  fechados e **só um fica aberto por vez** (abrir um fecha os outros, como uma
  sanfona — segundo pedido do cliente, no mesmo dia); `App.mostrarSecao` abre o
  tópico da tela ativa, e o aberto fica em `localStorage` (`menu.grupos`). Os links continuam sendo
  `#nav-secoes .nav-link` / `[data-secao]`: o contrato é o atributo, não a
  profundidade. Prova em `sistema.js` (`provasMenuRecolhido`).
  **Reagrupado em 2026-11-02**, a pedido: eram seis tópicos e três tinham UM
  item só — Execução (Plano de ação), Capital (Investimentos) e Gestão (Metas,
  Relatório, Dossiê). Um tópico que esconde um link é um clique a mais para
  chegar a qualquer lugar, e "execução × capital × gestão" é vocabulário de
  método, não a pergunta de quem abre o menu. Ficaram **Estratégia** (Cascata,
  Plano de ação, Metas · Indicadores e Investimentos — o plano na ordem em que
  se constrói) e **Relatórios** (Status e Dossiê, as duas saídas em papel).
  Nenhuma seção saiu do sistema: as 18 continuam no menu, e a prova conta.
- **O rodapé do menu diz qual versão está no ar** (2026-11-02): `versao_app()`
  no front controller devolve o commit (`RAILWAY_GIT_COMMIT_SHA`, que o Railway
  injeta sozinho) e a data do `filemtime` do próprio `index.php` — que dentro
  do contêiner é a hora do `COPY` do Dockerfile, ou seja, quando a IMAGEM foi
  montada. Nasceu de uma entrega que ficou presa sem deploy: a tela continuava
  velha, o cliente dizia "não mudou nada" e descobrir a causa exigia abrir o
  Railway. Com o marcador, data anterior ao merge = deploy não chegou; data
  posterior com tela velha = cache do navegador. O `title` traz o hash inteiro.
  Está em `docs/DEPLOY-RAILWAY.md` §4 e tem prova em `provasMenuRecolhido`
  (inclusive a de que ele CABE na barra: `nowrap` em menu de 300px estoura).
- **A tela e o negócio sobrevivem à recarga** (2026-10-14, pedido do cliente):
  o F5 devolvia todo mundo ao Painel com o escopo corporativo. Não é só
  incômodo — quem acompanha um negócio passa o dia numa tela só, e a recarga
  (a do navegador, a do deploy, a do celular que dormiu) jogava fora as duas
  escolhas de uma vez. `App.secaoInicial()` abre a última tela e
  `montarSeletores` restaura o último negócio, guardados em `localStorage` sob
  `pe_secao` e `pe_negocio` por `guardarLugar`/`lugarGuardado` (os dois em
  try/catch: navegador sem armazenamento não pode derrubar o arranque). As
  duas **guardas** são o que a prova mais defende: `mostrarSecao` acende o
  item do menu e estoura no `classList` se o nome não estiver lá, então um
  `pe_secao` gravado por versão anterior — ou de uma tela que este perfil não
  tem — derrubaria o sistema no ARRANQUE, sem tela para mostrar o erro; e o
  vínculo usuário×negócio muda num navegador compartilhado, então id fora da
  lista cai no padrão em vez de ser aplicado por teimosia. O **ciclo ficou de
  fora** de propósito: ele é o recorte do planejamento inteiro e vem do
  servidor como o ativo — fixá-lo no navegador faria alguém trabalhar num
  ciclo encerrado sem perceber. Prova em `provasLugarGuardado`, nas duas
  larguras, que também devolve o contexto (CORP + Painel) e apaga as duas
  chaves no fim: elas são do navegador e atravessariam as provas seguintes.
- **Atalho ⚙ na topbar** (`#btn-cadastros`, ao lado do ☰): abre os Cadastros —
  a tela de AJUSTAR o sistema, que não faz parte do percurso do planejamento e
  se procurava no meio de dezoito seções. É um `<a data-secao>`, o mesmo
  contrato dos itens do menu, e por isso o ouvinte de navegação casa por
  `[data-secao]` sem prefixo de container (ele não alcança o
  `data-secao-pergunta` do quiz: seletor de atributo casa por nome exato). O
  estado "esta é a tela dele" é `aria-current`, não `.active` — ele não é item
  de lista, e dois atributos para o mesmo estado divergiriam. Botão novo na
  topbar é espaço tirado de alguém: com ele, "Planejamento Estratégico" passou a
  quebrar em duas linhas numa barra de 52px no celular, e o subtítulo virou
  `d-none d-sm-inline`. A bateria confere isso contando **linhas de texto** com
  um `Range` — a altura da topbar é fixa (continua 52px com o texto quebrado) e
  `elemento.getClientRects()` devolve um retângulo só, porque item de flex é
  blocificado; as duas medidas óbvias passavam com o defeito de pé.
- **Frontend**: JS vanilla, sem build. Seções em `public/assets/js/secoes/*.js`
  registradas em `App.recarregarSecaoAtiva()` (`app.js`).
  Seção com **abas que buscam dados** serializa as pinturas
  (`SecaoCadastros.carregar` enfileira `pintar`): cada renderizador escreve no
  container e liga os botões DEPOIS do `await`, então trocar de aba com a
  anterior ainda carregando fazia a antiga escrever no conteúdo que já era de
  outra e procurar um botão inexistente — `null.addEventListener`, e a tela
  inteira virava alerta vermelho. Formulários via
  fábrica declarativa `Modal.abrir({campos, url, valores, transformar, extra,
  aoSalvar, enviar, aoMudar, bloqueio})` (`modal.js`) — `bloqueio:
  {recurso, registro_id, planejamento_id}` é tudo o que um formulário precisa
  dizer para ganhar o cadeado de edição; `enviar` substitui o POST padrão quando
  salvar exige mais de uma chamada (o 409 de sala aberta virando confirmação).
  Componentes usados por VÁRIAS seções ficam soltos em `public/assets/js/` e
  carregam antes das seções no `shell.php`: `quiz.js` (`QuizSala`, a condução
  do 🎤 — cascata, coleta, cruzamentos, diagnóstico e sala), `vinculos.js`
  (`Vinculos.aviso()`, o que some junto ao excluir), `relatorio-analise.js`
  (`RelatorioAnalise`, o corpo comum do relatório de uma análise), `vivo.js`
  (`Vivo`, o relógio de 4s que lê o pulso), `cadeado.js` (`Cadeado`, o
  contador do item travado) e `ordenar.js` (`Ordenar`, arrastar para
  reordenar).
  **`Ordenar.ligar(caixa, {item, aoSoltar, depois})`** serve linha de tabela
  (cadastro de drivers e eixos) e cartão (Análise de Cenário, pedido do cliente
  em 2026-11-04) com a mesma implementação — nasceu privada no cadastro e foi
  generalizada quando a segunda tela precisou do gesto. Três decisões que não
  devem ser desfeitas: o arraste é de **ponteiro** (`pointerdown/move/up`), que
  cobre mouse, caneta e dedo — o HTML5 não existe no toque, e é por isso que o
  quadro do plano de ação não se arrasta no celular; os ouvintes ficam no
  **`document`**, porque mover o item no DOM cancela a captura de ponteiro da
  alça e o arraste morreria no primeiro reposicionamento; e a alça (`⠿`,
  `Ordenar.alca()`) é um `<button>`, o que dá o caminho de teclado
  (**Ctrl/Alt + setas**) sem código extra. `touch-action: none` na alça é o que
  faz o dedo arrastar o item em vez de rolar a página. No cenário a gravação é
  **por coluna** (`POST /api/cenario/reordenar`), porque a ordem é por coluna, e
  o servidor confere que **todo id é do planejamento do corpo** — `ordem` é
  escrita, e `exigirEdicaoPlanejamento` autoriza o plano, não o dono de cada
  linha. Provas em `provasOrdenarCenario`.
  **PESTEL, Porter e SWOT arrastam igual** (pedido do cliente, 2026-11-05, logo
  depois de ver o gesto no cenário): coluna `fator.ordem`, leitura sempre por
  `ORDER BY f.categoria, f.ordem, f.id`, gravação em `POST /api/fatores/reordenar`
  com a mesma guarda de dono, e `Diag.ligarOrdenarFatores(el, planId)` ligando
  **uma caixa por categoria** — a ordem é dentro da coluna (ECONOMICO, RIVALIDADE,
  FORCA…), e um arraste entre colunas seria mover o fator de categoria, que é
  outro gesto, com outra rota. O fator nasce no FIM da sua coluna por
  `Fatores::proximaOrdem($plan, $ano, $etapa, $categoria)`, e são **quatro** os
  caminhos que criam fator — a tela da análise, o ⇄ do cenário, a ideia promovida
  na Coleta e a promoção para a SWOT: esquecer um deles devolve `ordem = 0`, e
  item com 0 cola no topo. A carga de conteúdo conta a ordem por conta própria
  (`MAX+1` em SQL), porque o `migrate.php` carrega só `CargaConteudo.php` e não
  vê a classe `Fatores`. Provas em `provasOrdenarFatores`, nas três etapas.
  **Metas arrasta os INDICADORES** (pedido do cliente, 2026-11-09): coluna
  `indicador.ordem`, gravação em `POST /api/indicadores/reordenar` com a mesma
  guarda de dono. O que esta tela tem de diferente é a **unidade do arraste**:
  o indicador ocupa três linhas (Meta, Real e o % de atingimento) amarradas por
  `rowspan`, então cada um ganhou um **`<tbody>` próprio** e o item é `tbody[data-id]`, com a
  tabela inteira como caixa. Voltar para `tr[data-id]` levaria metade do
  indicador e quebraria a tabela no meio do gesto — é a primeira prova de
  `provasOrdenarIndicadores`. A leitura é `ORDER BY ordem, metrica_ancora DESC,
  nome` **nos três lugares** que listam indicador (a tela, o Relatório e a
  Matriz de Execução): divergir deixaria a reunião com duas listas da mesma
  coisa em ordens diferentes, nenhuma errada o bastante para alguém
  desconfiar. Com a coluna toda em zero nada muda de lugar — a ordem continua
  sendo âncora em cima, depois alfabética —, e a primeira arrastada numera o
  planejamento inteiro (1..N). A partir daí **a ordem escolhida vale sobre a
  métrica-âncora**: quem arrasta uma âncora para baixo quer vê-la ali. Indicador
  novo nasce com `MAX+1` do planejamento, e aqui há um caminho só de criação
  (`IndicadorController::salvar`), ao contrário dos quatro do fator.
  Os dois últimos ninguém liga na seção: `App.recarregarSecaoAtiva()` arma e
  para o `Vivo` (depois de a pintura terminar — armar antes tomaria a versão de
  referência com a tela ainda lendo, e uma escrita nesse intervalo passaria por
  "já vista"), e o `Modal.abrir` toma e solta o `Cadeado` sozinho, a partir do
  `bloqueio:` do formulário. É a mesma escolha do `Versao::alvo()` no servidor —
  seção nova que esquecesse de chamá-los não quebraria nada visível, e defeito
  que se contorna com F5 é defeito que fica.
  **A janela PERGUNTA antes de sair levando o que foi escrito** (pedido do
  cliente, 2026-11-03: "clico fora dele, ele simplesmente fecha o formulário e
  não salva o conteúdo"). O modal é criado com `backdrop: 'static'` e
  `keyboard: false` — não para travar nada, mas para o Bootstrap disparar
  `hidePrevented` no clique fora e no Esc, onde `Modal.tentarFechar` decide:
  formulário limpo fecha como sempre; sujo abre a faixa `#modal-sair` com
  **Salvar e sair · Descartar · Continuar editando**. "Sujo" é a fotografia da
  abertura (`marcarLimpo`, tirada no `shown`, depois de os ligadores rodarem)
  contra `coletar()` de agora — escrever e apagar de volta não conta, e a
  máscara da data tampouco. Três coisas que não devem ser desfeitas: fechar por
  CÓDIGO (`bsModal.hide()`) nunca é barrado — é o caminho do próprio sistema
  depois de salvar, e travá-lo deixaria janela presa na tela; o × e o Cancelar
  fecham direto, porque ali a pessoa já disse que quer sair; e "Continuar
  editando" devolve o FOCO ao formulário — sem isso o foco cai no documento,
  o Esc deixa de ser do modal (o ouvinte do Bootstrap é no elemento dele) e a
  pergunta não apareceria na segunda tentativa. O que escapa: arquivo escolhido
  e não enviado, que `coletar()` não lê. Provas: `provasSaidaDoModal`, nas duas
  larguras — e é por isso que a bateria fecha formulário com o helper
  `fecharModal` (que chama `hide()`), nunca com Esc.
  **Quem mexeu antes da fotografia conta como sujo** (`Modal.tocado`, 2026-11-05).
  Entre o `show()` e o `shown` cabe um teclado rápido — e cabia a bateria, que
  ficou vermelha uma vez em duas: o texto digitado nessa fresta entrava no
  retrato como se fosse o estado inicial, o formulário se dizia limpo e o clique
  fora o fechava levando tudo, que é exatamente o defeito relatado. Agora um
  ouvinte de captura em `#modal-campos` marca `tocado` nos `input`/`change` com
  **`isTrusted`** — só a tecla e o clique de gente, nunca os ligadores, a máscara
  ou o combo que escolhe sozinho, que fariam a janela nascer tocada e perguntar a
  toda saída —, o `shown` só retrata se ninguém mexeu, e `sujo()` sem retrato
  responde pelo `tocado`. "Descartar" limpa os dois, senão o `hide()` seguinte
  seria barrado de novo. Na bateria, `abrir()` espera `Modal.retrato !== null`
  antes de escrever: esperar a classe `show` é esperar a janela, não a
  fotografia.
  `App.api` põe `codigo` e `status` no `Error` que lança: erro que a tela
  precisa DECIDIR (e não só mostrar) vem por código, nunca por texto.
  Bootstrap 5.3.3 e o `qrcode.js` (o QR da sala) são as duas ÚNICAS
  bibliotecas de terceiros, **vendoradas** em `public/assets/vendor/` — CDNs
  são bloqueados no ambiente de execução E pela CSP da própria aplicação
  (`default-src 'self'`), então nunca referencie CDN: não é preferência, é
  código que não carrega.
- **Tipos de campo do modal**: `text`, `textarea`, `select`, `multiselect`,
  `checkbox`, `password`, `number`, `date`, `hidden`, `periodo` (duas datas),
  `info` (bloco só de leitura, com barra colorida opcional; com `itens:
  [{rotulo, texto, cor}]` mostra PEÇAS distintas, cada uma na sua caixa
  colorida, e o bloco perde o teto de ~10 linhas — dois registros emendados num
  parágrafo só, como era o par de um cruzamento da SWOT, liam-se como uma frase
  única. Transbordando, `Modal.marcarInfoRolavel` acende o esmaecido do rodapé
  (`.info-tem-mais`): sem ele o corte no meio da frase parecia defeito, e no
  celular é ali que um par longo é segurado dentro da tela), `botoes` (option
  buttons), `quadrantes` (matriz SWOT 2×2), `selecao_livre` (combobox com
  busca que aceita nome novo), `faixa` (slider), `lista_marcavel` (itens
  marcáveis com selos coloridos, descrição cortada em 3 linhas com “ver mais”,
  pesquisa acima de 5 itens e contador — usar sempre que o usuário precise ler
  o item antes de marcar; `multiselect` só serve para listas curtas e não
  funciona no celular, onde não existe tecla Ctrl), `dias` (os dias de uma
  repetição: `grade: 'semana'` são os sete nomes em fichas marcáveis, que fluem
  e quebram a linha; com `estilo: 'select'` — hoje o dia do MÊS — a escolha sai
  por lista e o que foi escolhido vira ficha com ×, e o valor mora no
  `data-dias` do bloco. A escolha é MÚLTIPLA nos dois. A grade de 31 números em
  sete colunas existiu até 2026-11-03 e saiu a pedido do cliente: gastava cinco
  fileiras do celular para mostrar, na maior parte, dias que ninguém marca),
  `moeda` (dinheiro; ver abaixo) e
  `arquivos` (input de arquivo para formulário cujo envio é multipart —
  `coletar()` o pula, arquivo não viaja em JSON, e o `enviar` do formulário lê
  os escolhidos por `Modal.arquivosDe(nome)`; opções `multiplo` e `aceita`).
  Opções auxiliares: `obrigatorio`, `visivelSe: {campo, valores}`, `exemplo`,
  `ajuda`, `nota`, `sufixo`, `passo`, `separador` (desenha um filete acima do
  campo, para separar duas perguntas dentro de uma caixa), `unico` (no
  `lista_marcavel`: escolhe UM item, os quadrados viram redondos e o campo
  devolve o valor em vez da lista), `linha` (campos **consecutivos** com a mesma
  `linha` dividem uma fileira — `.grade-campos`) e `caixa` (campos
  **consecutivos** com a mesma `caixa` ficam dentro de um painel —
  `.caixa-campos`). As duas são montadas por `Modal.renderCampos`, que agrupa em
  DUAS camadas: primeiro a caixa, depois as linhas de dentro. Campo curto
  ocupando a largura inteira custa uma faixa de tela cada, e o Salvar mora no
  rodapé fixo: o que sobra de altura é rolagem.
  A **caixa** é para uma decisão e tudo o que ela revela — a repetição da ação,
  que mostra a grade da semana, a do mês ou o prazo de execução conforme a
  escolha. Soltos, os campos revelados pareciam pertencer ao resto do
  formulário, e trocar "todo mês" por "não se repete" trocava blocos sem relação
  aparente. Ela não leva padding embaixo: o respiro é a margem do último campo,
  porque **qual é o último muda** com o `visivelSe` — um padding fixo sobraria
  sozinho quando o último estivesse escondido.
  Três cautelas: o agrupamento é **por vizinhança** nas duas camadas (juntar
  campos distantes reordenaria o formulário por baixo do pano, e a ordem é
  decisão de quem escreveu a lista) — por isso os `hidden` do formulário da ação
  vão todos juntos no topo, senão um deles no meio cortaria a vizinhança; a
  grade da linha é `auto-fit`, nunca coluna fixa, porque há campo que some com o
  `visivelSe` e coluna fixa deixaria buraco no lugar do escondido; e o que está
  FORA de caixa nenhuma também é um bloco **só** — um bloco por campo solto
  entregava um campo de cada vez ao agrupador de linhas, que nunca via dois
  vizinhos para juntar. **`obrigatorio` desenha o asterisco, não recusa o
  envio**: quem valida é o servidor, e marcar um campo na tela sem a guarda lá
  deixa o formulário mentindo.
- **Campo de dinheiro** (`moeda`, `Modal.ligarMoedas`): é `type=text`, e isso é
  decisão. O `type=number` do navegador ACEITA `e`, `E`, `+` e `-` e, com
  qualquer um deles dentro, devolve `.value` **vazio** — o formulário mandava
  `null` para um campo preenchido, sem nada na tela dizendo isso. Pior: ele não
  expõe `selectionStart`, então não há como recusar UM caractere sem apagar o
  resto. O filtro roda no `beforeinput`, o único evento que alcança teclado,
  colar e arrastar antes de o valor mudar. `Modal.pedacoMoeda` normaliza o que
  entra: sobrando mais de um separador, o **último** é o decimal e os outros são
  de milhar (é o que distingue `1.234,56` de `1,50`, e sem isso colar um valor
  de planilha esvaziava o campo); o sinal de menos recusa o texto **inteiro**,
  porque ele é parte do número e não enfeite como o "R$" — colar `-99` e ver
  `99` seria o campo mentindo sobre o que recebeu. A tela é pt-BR (vírgula) e
  `coletar()` devolve número; vazio é `null`, nunca zero. No cartão, o valor sai
  sempre com **dois centavos** (`minimumFractionDigits: 2`): `toLocaleString`
  sozinho corta o zero à direita, e `R$ 1.500,50` aparecia como `R$ 1.500,5`.
  `Modal.abrir` aceita ainda `aoMudar(dados, raiz)`, chamado ao abrir e a cada
  mudança de campo, para formulário cujo TEXTO depende do que já foi escolhido —
  o bloco do cruzamento da SWOT, que depende de DOIS campos e por isso não cabe
  no `visivelSe`. O ouvinte fica no formulário (o `change` sobe por
  borbulhamento) e o `selecao_livre` dispara o evento à mão, porque o valor dele
  mora num `input[type=hidden]`, que não emite nada quando escrito por código. O gatilho do `visivelSe` pode ser de qualquer tipo, mas o
  valor precisa sair de `Modal.valorAtual()`: em `botoes` e `quadrantes` o id
  fica na **div** que agrupa os rádios, e ler `.value` dela devolvia `undefined`
  — o campo dependente ficava escondido para sempre.
  Datas aparecem sempre como dd/mm/aaaa (`ligarDatasBr`).
  Textareas crescem com o texto até 60% da altura da tela e depois rolam por
  dentro (`crescerTextarea`). Medida que depende de layout (o que transborda,
  quanto o texto ocupa) vai em `Modal.aoAparecer`, disparada no
  `shown.bs.modal` — com o modal escondido toda altura vale zero.
  **Todo campo de texto do modal tem o mesmo par de controles**: a **seta** de
  ver mais/ver menos no canto superior direito (`.linha-rotulo` /
  `.campo-ferramentas`) e a **alça** de arrastar a altura no canto inferior
  direito (`.alca-campo`, `Modal.ligarAlcas`). A alça é NOSSA, movida por
  eventos de ponteiro: a nativa (`resize: vertical`) **não existe no celular** —
  o iOS não a desenha nem responde ao arraste —, e era justamente lá que o campo
  apertava. Por isso o `resize` nativo fica **desligado**: duas alças no mesmo
  canto deixariam a de baixo inalcançável. A altura arrastada MANDA a partir
  dali (`data-ajustado`, mais `altura-manual` no bloco, que desliga o
  esticamento do flex do modal), e **"ver menos" a desfaz** — é a única saída de
  quem esticou demais.
  O mesmo par vale para o **bloco de leitura** (`info`): a seta abre o cartão
  inteiro (`.info-aberto`) e a alça arrasta a altura do corpo. Lá a seta só
  aparece quando o conteúdo **realmente** não cabe (medido em
  `marcarInfoRolavel`, com o modal já na tela) ou quando ela própria abriu o
  bloco — seta que não faz nada ensina a ignorar a seta.
  Com **`maxLinhas`** o campo nasce COMPACTO (as `rows` declaradas), cresce até
  esse teto e ali passa a rolar; a seta troca o teto pelas mesmas 60% da tela.
  Sem `maxLinhas`, a seta leva o campo direto às 60% (quem a toca quer espaço
  para escrever, e um campo que só cresce com o que já foi digitado não daria
  nenhum) e "ver menos" devolve o padrão do CSS. A seta é o MESMO caractere `▾`/`▴`
  com que as frentes de trabalho e os projetos abrem e fecham um bloco
  (`.seta-projeto`) — ícone próprio aqui ensinaria um segundo vocabulário para o
  gesto que o sistema inteiro já escreve assim; e ela VIRA ao abrir, senão o
  mesmo desenho diria as duas coisas.
  O **microfone não sobe** com ela: fica dentro da caixa, no canto inferior
  direito, como em todo campo de texto do sistema (decisão do cliente; um lugar
  só neste formulário seria um segundo padrão). Ele desvia da alça de
  redimensionar **pelo lado** (`right: 1.6rem`, 2.2rem no celular, onde a alça é
  maior), não pela altura: subir era o que se fazia antes e quebrou quando o
  campo passou a nascer com UMA linha — 1.6rem de fundo mais 1.75rem de botão
  passam da altura inteira, e o microfone saía por cima da borda. O desvio e o
  recuo do texto são condicionados a `:has(> .alca-campo)`: campo sem alça
  (a tela do participante) não pode perder essa faixa à toa. E o recuo repete o
  id — `#modal-campos .campo-voz:has(> .alca-campo) > textarea.form-control` —
  porque `#modal-campos .form-control` tem um id e vence qualquer regra só de
  classes: sem repeti-lo, a última linha digitada passava por baixo do
  microfone dentro do modal, e só ali.
  O botão muda o TETO, nunca a altura: escrevê-la direto criaria duas fontes
  para a mesma medida e a tecla seguinte desfaria a expansão. E ele limpa o
  `data-ajustado`, senão não teria efeito nenhum em quem já esticou o campo pela
  alça — que é justamente quem mais mexe nele.
  Duas armadilhas de medida já pagas: o Chrome conta o texto de **exemplo** no
  `scrollHeight`, então o campo nasce com duas linhas quando o exemplo quebra
  (é o certo — com o piso rígido, a segunda linha do exemplo ficaria escondida
  atrás de uma barra de rolagem no campo VAZIO); e a regra genérica
  `> div:has(textarea) > textarea.form-control` **vence** um
  `textarea[data-max-linhas]` sozinho na especificidade (o `:has` soma um tipo),
  por isso existe o seletor longo repetindo o atributo nos dois lados — sem ele
  o campo nascia com o dobro do tamanho, que ninguém chama de erro.
  **Não há aviso de "mais campos abaixo".** Existiu um (`#modal-mais`,
  `Modal.ligarAvisoRolagem`, `.aviso-rolagem`): uma pílula grudada no fim da
  área visível, porque o corpo do modal rola e o Salvar mora no rodapé FIXO —
  numa janela de notebook, o formulário de quatro perguntas da GUT mostrava
  três e o botão, e quem respondia o que via deixava o esforço "não estimado"
  sem ter escolhido isso. **O cliente mandou removê-la de todas as telas em
  2026-10-01**, e os três pedaços saíram juntos. O defeito que ela cobria não
  deixou de existir: ele ficou menor porque a janela do computador agora nasce
  com 48rem de altura e é redimensionável, mas num notebook baixo ainda há
  formulário que não cabe inteiro. Se voltar a aparecer, o caminho combinado é
  um esmaecido na borda (como o `.info-tem-mais` do bloco de leitura), não a
  pílula — e a prova em `provasGut` prende a ausência dela.
  A recusa do servidor passa por `Modal.mostrarErro`, que dá `scrollIntoView`
  na mensagem (sem mexer no foco): com o corpo rolado até o fim — o estado de
  quem acabou de preencher e clicou em Salvar — ela nascia fora da vista e o
  formulário parecia ter ignorado o clique.
  **No computador o formulário de digitação é uma JANELA**: 48rem de largura
  (contra os 500px padrão do Bootstrap), 48rem de altura no máximo,
  **arrastável pelo cabeçalho** (`Modal.ligarArraste`; a alça é o atributo
  `data-arrastar` no `shell.php`) e **redimensionável pelas bordas**
  (`Modal.ligarRedimensionar`, `data-redimensionar` nas três alças). Dois
  cliques no cabeçalho devolvem o padrão — tamanho e posição de uma vez, porque
  quem alargou a janela e a empurrou para o canto não tem por que desfazer em
  duas etapas. Tudo isso nasceu de uma queixa de LEITURA, não de conforto: com
  o modal estreito no meio da tela, quem escreve uma tendência não consegue ler
  as colunas do cenário que está resumindo — e alargar sozinho pioraria isso,
  porque janela maior tapa mais. Daí o pedaço que de fato resolve: **fora do
  centro, o escurecido do fundo clareia** (`modal-movido` no `body`, opacidade
  0,5 → 0,12). A 50% de preto, tirar a janela da frente não faz ninguém ler
  nada atrás. As medidas do CSS são **padrão, não limite**: a partir da
  primeira alça puxada, quem manda é `[data-dimensionada]` (medida inline do
  JS, entre 20rem × 14rem e a tela menos a folga). O teto de altura existe pelo
  mesmo motivo do resto: a altura CHEIA é regra do celular, e no computador ela
  zerava o espaço de manobra vertical. Posição e tamanho são do MODAL e
  **sobrevivem ao fechamento** (memória da página, não `localStorage`) — quem
  ajusta a janela para ler uma coluna vai lançar vários itens seguidos, e
  repetir o gesto a cada item era o defeito a evitar; a cada abertura os dois
  são reconferidos contra a tela, e somem inteiros abaixo de 992px, onde o
  modal ocupa tudo (junto com a dica do cabeçalho, que ali prometeria um gesto
  inexistente — por isso ela mora no JS, e não num `title` fixo).
  Quatro armadilhas já pagas: os limites são medidos pelo **`.modal-content`**,
  não pelo `.modal-dialog` — com `modal-dialog-scrollable` o diálogo tem toda a
  altura disponível mesmo com o formulário curto, e medi-lo daria faixa
  vertical zero em todo formulário do sistema; sem deslocamento o `transform`
  **sai** do elemento em vez de virar `translate(0px, 0px)`, porque é por ele
  que o Bootstrap anima a entrada de todo modal (durante o gesto, `.arrastando`
  desliga essa transição de 300ms, senão a janela vem atrás do ponteiro como se
  estivesse presa por um elástico); a largura cresce pelo **dobro** do que o
  ponteiro andou, porque o diálogo é centrado e cresce pelos dois lados — sem
  isso a borda acompanha metade do gesto e a alça parece escorregar (a altura
  não, que a janela é ancorada no topo); e as alças de tamanho são **faixas de
  borda**, não um canto grande, porque o canto inferior direito é onde mora o
  Salvar. Provas em `sistema.js` (`provasJanelaModal`), nas duas larguras.
- Bibliotecas vendoradas do front ficam em `public/assets/vendor/` e **vão
  para o repositório**. O `.gitignore` usa `/vendor/` (só a raiz, do Composer);
  um `vendor/` solto engoliria essa pasta e o `git add -A` deixaria o arquivo
  para trás em silêncio — o deploy serviria 404.
- **Cache busting**: todo asset é referenciado nas views com
  `versao_asset('/assets/...')` (acrescenta `?v=filemtime`). Assets novos em
  views devem usar esse helper, senão o cache de 24h serve versão velha.
- **Segurança**: CSP sem script inline (JS sempre em arquivo externo), headers
  em `public/index.php` — eles vêm **antes** do `session_start()`, porque o
  handler de sessão consulta o MySQL e uma queda do banco devolvia 500 sem
  cabeçalho nenhum. Não introduzir `onclick=` ou `<script>` inline.
  `Auth::exigirLogin()` relê perfil e `ativo` no banco a cada requisição (com
  cache por requisição): sem isso, desativar ou rebaixar alguém não revogava
  nada até a sessão expirar — e o cookie é de 30 dias, deslizante.
  A expiração de sessão é conferida no `SessaoBanco::read()`, não só no `gc()`:
  o coletor do PHP roda por probabilidade e há ambiente com ela em zero.
  Login tem trava de força bruta (`login_tentativa`, balde por e-mail e por
  origem). Nunca usar `usleep` como defesa: ele roda dentro do trabalhador do
  `php -S` e vira amplificador de DoS.
  Arquivo real de `public/` fora de `/assets/` responde **404**: devolver
  `false` fazia o cli-server incluir o `index.php` de novo na mesma requisição
  e a redeclaração de `versao_asset()` derrubava o pedido com fatal.

## Regras de negócio importantes

- **Diagnóstico da PECUÁRIA, montado sobre a DRE** (2026-11-04, a pedido do
  cliente): cenário, PESTEL, Porter e SWOT do negócio 2, ano 2027, entregues
  como carga de conteúdo (`database/conteudo_*_pecuaria_2027.php`). É a
  primeira análise do repositório que nasce de **extração**, e não de oficina —
  e por isso o cabeçalho de cada arquivo registra fonte, janela e âncoras de
  sanidade. O que a extração do Qlik (DRE Gerencial, espaço Filiais, `Cód.
  Negócio = 2`, sem participação societária) mostrou em jan–set/2026, os meses
  fechados: receita líquida parada (+0,5%) contra custo das vendas +3,0%,
  lucro bruto de R$ 49,0 mi para R$ 35,2 mi, resultado líquido de R$ 28,5 mi
  para R$ 12,5 mi (−56,2%), e **73% da queda numa filial só** (Enéas Marques,
  de +R$ 4,4 mi para −R$ 7,3 mi) enquanto São Gabriel do Oeste melhorava.
  Outubro e novembro foram **descartados** por Rateios = 0 (mês aberto); o
  outubro aberto exibia resultado de R$ 53,9 mi, artefato que entraria como
  recuperação se ninguém testasse o fechamento. Duas lacunas ficam declaradas
  no próprio conteúdo, e não devem ser preenchidas com estimativa: o **custo do
  capital de giro por negócio** (a DRE Gerencial não aloca saldo patrimonial
  por negócio — o Ativo da Pecuária volta em R$ −0,4 mil, o que prova a
  ausência de alocação, não capital zero) e a separação **preço × volume**, que
  exige o Comercial Global.
- **Horizontes (H1/H2/H3) valem para o ciclo (plurianual); análises de
  diagnóstico (cenário, PESTEL, Porter, SWOT, GUT) são anuais** — coluna `ano`
  em `fator` e `cenario_item`, seletor de ano compartilhado em
  `diagnostico.js` (`Diag`), limitado a [ano_base, ano_fim] do ciclo.
  **Ao logar, o ano da análise é o `ano_inicio` do ciclo em uso** (2027 no
  ciclo 2027–2035), não o ano do relógio — pedido do cliente em 2026-09-03: o
  `ano_base` é o de diagnóstico, e o preenchimento é do primeiro ano planejado.
  O que o usuário escolher no seletor vale até fechar a página
  (`Diag.anoSelecionado` não é persistido); prova em `provasAnoPadrao`.
- Promoção PESTEL/Porter → SWOT copia o `ano`; o botão do fator promovido
  mostra a categoria SWOT na cor do quadrante e reabre a edição.
- **Duas telas juntas** (`planejamento_versao`, `App\Core\Versao`,
  `public/assets/js/vivo.js`): mais de um ADMIN preenchendo ao mesmo tempo, e o
  que um grava aparece no outro em ~4s sem ninguém apertar F5. Nasceu do custo
  real de uma reunião com a direção, onde "atualiza aí" se repete dezenas de
  vezes.
  **O pulso é um contador por planejamento**, não `MAX(atualizado_em)`: a maioria
  das tabelas não tem carimbo, e as que têm não registram DELETE — apagar um
  fator não mexeria em carimbo nenhum e a outra tela seguiria mostrando o que já
  não existe. `GET /api/pulso?ciclo_id=` devolve `{versoes, bloqueios}` e é
  **a rota mais chamada do sistema** quando há gente preenchendo junto: por isso
  lê uma tabela de duas colunas e nada mais.
  **A marcação tem duas metades, cada uma num ponto de passagem obrigatório**, e
  é isso que a torna impossível de esquecer: `Auth::exigirEdicaoPlanejamento`
  diz QUAL plano (é o portão de toda escrita de conteúdo) e `Database::executar`
  diz que HOUVE escrita (é o único caminho de INSERT/UPDATE/DELETE). O contador
  sobe uma vez por requisição, num `register_shutdown_function` — o fim do
  switch nunca é alcançado, porque `Json::ok()` termina com `exit`. Chamar
  `bumpar()` em cada endpoint foi rejeitado: esquecer um não quebra nada
  visível, a pessoa aperta F5 e o defeito fica.
  **A exceção é uma só e é explícita:** `ImpactoController::salvar` chama
  `Versao::alvo()` na mão, porque autoriza pelo NEGÓCIO da célula e não pelo
  planejamento. Os cadastros (ciclo, negócio, usuário, driver, eixo) ficam fora
  de propósito — mudam a moldura, não o conteúdo de um plano.
  **`Vivo.armar` é chamado num lugar só**, em `App.recarregarSecaoAtiva`, DEPOIS
  de `carregar()` resolver: armar antes capturaria a referência com a tela ainda
  lendo, e uma escrita nesse intervalo passaria por "já vista". Um relógio só em
  todo o sistema — há uma seção visível por vez, e um por seção deixaria batendo
  o da tela que esqueceu de desarmar.
  **As guardas são o coração disso** e vieram do relógio da Sala, que já rodou em
  oficina: não repinta com **modal aberto** (descartaria o formulário) nem com o
  **foco num campo**; desarma quando a seção ganha `d-none`; nem arma em
  `App.modoDossie`; e ignora a batida se a rede piscar. Represar não perde a
  atualização: a versão de referência só avança quando a repintura acontece, e a
  batida seguinte à liberação traz o que ficou. Seções com relógio próprio
  (`coleta`, `sala`) e o `dossie` declaram `planosVigiados() { return []; }`;
  a `impacto` declara DOIS planos, porque é lida no contexto de um negócio e o
  conteúdo dela vive no corporativo.
- **Um item por vez: o cadeado de edição** (`edicao_bloqueio`,
  `App\Services\Bloqueio`, `public/assets/js/cadeado.js`). Continuação do
  pulso: duas telas se acompanharem não impede duas pessoas de abrirem o MESMO
  item e a segunda a salvar apagar o trabalho da primeira. Enquanto um admin tem
  o item aberto, ninguém mais grava nele. **5 minutos**, contador dentro do
  formulário e **"+1 minuto" manual, sem teto** — a renovação automática foi
  descartada porque *um batimento prova que o navegador está aberto, não que
  existe uma pessoa ali*: uma aba esquecida renovaria para sempre, que é o caso
  que o batimento deveria cobrir.
  **O ciclo de vida mora num lugar só:** `Modal.abrir({ bloqueio: { recurso,
  registro_id, planejamento_id } })` toma antes de pintar, solta no
  `hidden.bs.modal` e desenha a faixa. As seções passam o par e não cuidam de
  nada — quem esquecesse de soltar prenderia o item por cinco minutos.
  **`Versao::ignorar()` nas rotas do cadeado, e é obrigatório:** tomar e renovar
  escrevem, e o pulso marca escrita na infraestrutura; sem a exceção, cada
  renovação subiria a versão e todas as telas repintariam a cada 4 s.
  **`GREATEST(expira_em, NOW()) + 60`, nunca `NOW() + 60`:** o segundo
  ENCURTARIA um cadeado recém-tomado — o botão de ganhar tempo tirando tempo.
  **Aos 0:00 o cadeado cai, o texto não:** `exigirMeu` volta calado quando o
  item está `livre`, então quem perdeu o cadeado ainda grava se ninguém assumiu.
  Um cadeado vencido pode ser assumido por **qualquer admin** (decisão do
  cliente). **Falha ABERTA em todo o caminho do navegador**: um sistema de
  cadeados capaz de impedir todo mundo de trabalhar é pior que a sobrescrita que
  ele previne. Alcance: `fator`, `cenario_item`, `cascata_escolha`, `projeto` e
  `desdobramento` — os disputados de verdade numa reunião. O nome de quem edita
  aparece no item dos outros via `data-cadeado="recurso:id"` + `Vivo`; o
  atributo leva o RECURSO junto porque `data-card-fator` sozinho casaria um item
  de cenário nº 5 com o fator nº 5.
- **Matriz de Impacto por Negócio** (`impacto_negocio`, `ImpactoController`,
  `secoes/impacto.js`) — **fora do menu desde 2026-11-03**, a pedido do
  cliente. A tela, a rota `/api/impacto` e a tabela continuam de pé, com o que
  já foi lançado: tirar do menu é decisão de método; apagar o que foi escrito
  seria outra, e não foi pedida. Devolvê-la é um `<li>` no `shell.php`, depois
  do GUT. Duas consequências que a remoção pagou: `App.mostrarSecao` passou a
  tolerar seção SEM item de menu (acendia o item sem conferir, e estourava), e
  `secaoInicial` continua restaurando só o que está no menu — abrir numa tela
  que a pessoa não consegue reencontrar é pior do que abrir no painel.
  O que a tela faz, enquanto existir: mostra o que o diagnóstico CORPORATIVO
  faz com cada negócio.
  Linha = ameaça/oportunidade da SWOT corporativa do ano, **sem curadoria
  própria** (a SWOT já é a lista curada e o GUT já é a priorização, então a
  ordem é `ORDER BY g.score DESC`); coluna = negócio; célula = sinal + como.
  A tabela **não tem `planejamento_id` nem `ano`** — os dois vêm do fator, e
  guardá-los criaria uma célula que discorda da própria linha.
  **Duas telas, uma tabela:** contexto Corporativo → grade; contexto de um
  negócio → a lista da coluna dele, com a contagem. A segunda é o motivo de a
  tela existir.
  **A autorização é a exceção única do sistema** (decisão do cliente 2026-09-01,
  escrita em `PLANEJAMENTO-SISTEMA.md §5`): GESTOR **lê** a descrição dos fatores
  corporativos e as células dos negócios dele — com o `score` da GUT removido do
  payload, não só da tela — e **grava** a célula dos negócios dele. Isso é seguro
  por modelagem, não por exceção: **a célula pertence à MATRIZ, não ao plano
  corporativo**, e só cita um fator. Por isso a regra é a do NEGÓCIO ("você mexe
  na célula de um negócio que você já mexe"), e o `fator_id` é conferido contra o
  plano corporativo do ciclo — ninguém cria linha pela borda. Nenhum dos dois
  métodos usa `exigirAcessoPlanejamento` no corporativo: ele devolve 403 ao
  gestor, que é justamente quem mais precisa da coluna dele.
  **Sinal é FORMA (▲/▼), não só cor** — cor sozinha não sobrevive ao daltonismo
  nem à impressão em P&B, e a tela vai impressa à reunião. Célula ausente já
  significa "sem impacto relevante": não existe `NEUTRO`, e `sinal` vazio apaga.
  **Cabeçalho grudado com outra solução que a Matriz de Execução:** aqui a tabela
  precisa de ~1450px, então a caixa não pode parar de rolar — ela ganha
  `max-height` e vira o container, e o `sticky` usa `top: 0` (o topo da caixa).
  A coluna do fator é `sticky left`, e a quina precisa de `z-index` acima das
  duas. `border-collapse: separate` pelo mesmo motivo da outra grade.
- **Mover um fator de análise** (`⇄`, `FatorController::mover`): PESTEL ⇄ Porter
  ⇄ SWOT. **A etapa e a categoria andam juntas, sempre** — as listas não se
  correspondem, e herdar a antiga produziria um fator invisível nas duas telas
  (a SWOT filtra por categoria dela, o PESTEL por etapa), que é o mesmo defeito
  que o `salvar()` já corrigiu por outro caminho. O modal tem **um campo de
  categoria por destino**, revelado por `visivelSe`: com um campo repintado,
  trocar de destino e voltar perdia a escolha já feita.
  **SEIS amarras RECUSAM o movimento**, cada uma dizendo o que desfazer: já
  virou ação (a mesma `Fatores::acoesQuePrendem` da exclusão — uma definição só
  de "está preso"), promoção nos **dois** sentidos, nota na Matriz GUT (que é da
  SWOT), citação num cruzamento (o par escolhe interno × externo por quadrante),
  **célula na Matriz de Impacto** e **vínculo com a Cascata**. As duas últimas
  entraram depois e não por simetria: elas perdiam dado **em silêncio**. Saindo
  da SWOT, as células do Impacto continuam no banco e somem da grade (ninguém
  apaga nada e ninguém consegue mais ler); o vínculo da Cascata é pior porque
  demora — a célula segue exibindo o fator, mas o `salvar` dela só reinsere
  fatores da SWOT, então o **próximo salvamento da mesma célula**, feito por
  outra pessoa e por outro motivo, derruba o vínculo. Os motivos chegam à tela
  em `mover_trava` (array — as amarras se acumulam) pela **mesma** consulta da
  recusa, e o `⇄` já nasce desabilitado com todos eles no `title`.
  **Promover ≠ mover:** promover COPIA (a origem fica no PESTEL, o par visível
  nas duas telas), mover TRANSFERE; os dois são legítimos, mas não no mesmo
  fator — e é por isso que a promoção trava o `⇄`.
- **Mover ATRAVESSANDO a tabela** (Cenário ⇄ fator): o quarto destino do `⇄`,
  e o `⇄` novo no cartão do Cenário (`CenarioController::mover`). Entre análises
  mover é `UPDATE fator SET etapa` — o id não muda, e por isso nada mais precisa
  mudar. Para o Cenário o **id morre**: é outra tabela, e o que ele sustentava
  vai à mão. **A ordem é a garantia, no lugar da transação** (o repositório não
  usa `beginTransaction`): cria o destino, leva as vozes (`Quiz::mudarDestino`),
  e só então apaga a origem — morrendo no meio, o pior caso é registro repetido,
  visível e apagável, e nunca voz apontando para id morto.
  **As vozes da sala VIAJAM** em vez de voltarem à fila: o item já existe no
  destino, e triar a ideia de novo criaria um segundo registro dizendo a mesma
  coisa. Isso obrigou a apertar o "solta quem saiu do conjunto" dos dois
  `vincularSugestoes` com um `JOIN quiz_pergunta`: a voz carregada veio de uma
  pergunta de outro alvo, nunca aparece no painel do destino, e a primeira
  edição do item a soltava calada — perdendo exatamente o que a travessia
  preservou. O catálogo de categorias mudou de casa por causa disto
  (`FatorController` → `Fatores::CATEGORIAS`): duas telas criam fator agora.
  Salvando, a tela **leva a pessoa até o item novo** (`Diag.irParaFator`) —
  cartão que some sem dizer para onde foi é indistinguível de cartão excluído.
- **Orientações do diagnóstico**: cada categoria (PESTEL, Porter, SWOT, Cenário)
  tem uma dica curta num ícone **ⓘ** ao lado do título, não em texto de topo —
  `Diag.ORIENTACOES_CATEGORIA` (mapa por código) + `iconeOrientacao` /
  `painelOrientacao` / `ligarOrientacoes`. Os títulos da SWOT trazem o eixo entre
  parênteses (“Forças (Interno · Ajuda)”). Não reintroduzir parágrafos de
  introdução acima das listas — a orientação mora no ⓘ.
- **Impressão das análises** (o "PDF" do ⤓ Relatório): o **canvas é uma tabela de
  verdade** (`<table class="canvas-analise">`, cabeçalho no `<thead>`) —
  neutralizada na tela (todas as partes viram bloco, o layout é o de sempre) e
  ativa no papel, onde o `<thead>` vira o cabeçalho **repetido em toda página**.
  Foi medido no Chromium: `display: table-header-group` num `<div>` sai **só na
  primeira** folha, e `position: fixed` deslocado para a margem some **na
  última** — o `<thead>` real é o único que repete em todas. Na tela quem gruda
  é o **`<thead>`**, não o bloco de dentro: `sticky` só se move dentro do bloco
  container, e o container virou a célula, que tem a altura exata do cabeçalho.
  No papel o corpo é **uma coluna**: título da categoria, traço e os cartões
  dela em largura cheia, um bloco depois do outro — em coluna estreita o mesmo
  texto gasta três vezes mais linhas. E `break-inside: avoid` fica **só no
  cartão**: na coluna inteira, ela era empurrada para a folha seguinte e a
  primeira saía em branco.
- **Relatório da análise** (PESTEL, Porter, SWOT, Cenário): botão **⤓ Relatório**
  no cabeçalho, com dois caminhos — **Word**, um `.doc` de HTML baixado por
  `Blob` (o mesmo caminho do `.xls` do Relatório de Status: sem Composer não há
  `.docx` de verdade), e **PDF**, que é `window.print()` — quem gera o arquivo é
  o navegador, em "Salvar como PDF". O documento é montado **no front**
  (`public/assets/js/relatorio-analise.js`, `RelatorioAnalise`) porque é lá que
  moram os rótulos e as cores das categorias; no servidor seria uma segunda
  cópia do catálogo, divergindo na primeira revisão. A folha `@media print`
  desliga menu, topbar, botões, `position: sticky` e **o corte de três linhas
  dos cartões** — conforto de tela que no papel viraria relatório truncado.
  `montar()` só roda no clique: montado a cada pintura, o relatório seria
  refeito a cada batida do polling. Uma seção pode pedir **tabela em vez de
  lista** declarando `colunas` (e `detalhe` no item): é o que os Cruzamentos
  usam, porque o item ali são dois lados de peso igual — o par e a estratégia.
- **Dossiê do plano** (`public/assets/js/secoes/dossie.js`): as etapas em
  sequência, por negócio, num documento só. O caro nunca foi imprimir — é que
  **só existe na tela a seção ativa**: as outras `#secao-X` estão vazias até
  alguém abri-las. O dossiê pinta cada etapa **de lado** e tira a **foto** do
  `innerHTML` dela. A foto é inerte por construção (atribuir `innerHTML` não
  carrega ouvinte), então a cópia não age e a tela viva fica intocada; e é o que
  permite onze negócios no mesmo documento, já que as seções são elementos FIXOS
  no shell. **Não** se montou uma tela que desenha o documento do zero: seria a
  segunda cópia do desenho de cada análise, que é o que `RelatorioAnalise`
  existe para evitar. Três coisas que a pintura de lado exige:
  - **`App.modoDossie`** — bandeira lida por `QuizSala.armarRelogio`, para que a
    pintura não arme relógio de polling que só se desarmaria na batida seguinte.
  - **A vista é zerada e devolvida.** Filtros e recolhimentos moram na seção e
    sobrevivem à repintura (`Diag.busca`, `Diag.filtroMovel`,
    `SecaoProjetos.filtroStatus`, `projetosFechados`). Sem zerá-los, quem
    tivesse "atrasado" no filtro de Projetos levaria ao Conselho um plano em que
    só existem projetos atrasados — **e nada na folha diria que houve filtro**.
    O `finally` devolve a vista de quem clicou, e o contexto do menu junto.
  - **Os `id` saem da foto.** Ela duplicaria todo id da seção, e a partir daí um
    `getElementById` poderia cair na cópia morta — defeito que só apareceria
    depois, longe dali.
  No papel, dentro de `.dossie-doc` a regra é a **geral** ("comando nenhum"),
  com duas exceções declaradas que são conteúdo desenhado como botão: o par do
  cruzamento e o "Virou ação ↗". A lista por atributo do `@media print` nomeia
  as telas uma a uma e por isso fica atrás de cada tela nova; ali, onde tudo é
  cópia inerte, a regra pode ser a larga. Ficam de fora do dossiê a Coleta
  (mostra uma `situacao` por vez, sem visão "todas"), o Painel (é do
  ciclo, não do negócio) e o Relatório de Status (é o outro documento).
- **Cabeçalho fixo das análises** (PESTEL, Porter, SWOT, Cenário): título, ano,
  "+ Novo" e o selo da sala moram num bloco só (`.cabecalho-analise`,
  `data-cabecalho-analise`) que fica **fixo abaixo da topbar** — o condutor
  percorre os cartões sem perder de vista que análise, que ano e onde a sala
  está. O degrau é feito de duas variáveis: `--topo-app` (a altura da `.topbar`,
  em `:root`) e `--altura-cabecalho`, **medida no JS** por
  `Diag.ligarCabecalhoFixo` a cada pintura, com um `ResizeObserver` — o bloco
  quebra em duas ou três linhas conforme a largura, e um palpite em `rem` curto
  demais deixaria o cabeçalho da coluna por cima do da análise. As margens
  negativas do bloco cobrem a sarjeta do `.row`, senão o cartão aparecia pelas
  beiradas ao passar por baixo. O selo da sala fica **na mesma linha do
  título**, logo depois dele: numa linha própria custava uma faixa inteira do
  cabeçalho fixo, que é altura roubada de todas as telas o tempo todo. A largura
  das colunas vem do **`row-cols-*` da fila**, calculado com o número de
  categorias da análise — com um `col-*` fixo o Porter (cinco forças num
  `col-xl-2`) deixava um sexto da tela vazio e espremia os cartões à toa.
  **O painel de vozes da sala mora DENTRO do fixo** (o `<thead>` do
  `RelatorioAnalise.canvas`), nas quatro análises e nos Cruzamentos. Ele já
  ficou fora, para não engolir a tela numa oficina cheia — e o resultado foi o
  relato do cliente (2026-09-03): o cabeçalho grudava e o painel rolava para
  fora, e quem conduzia a reunião perdia de vista o que a sala respondia. Dentro
  do fixo, o `ResizeObserver` já o mede junto, e a grade de vozes tem **teto
  (30vh) com rolagem própria** — é isso que segura o crescimento, não o lugar.
  O "Recolher" continua para quem quer só os cartões; na impressão o painel não
  vai. Prova: `provasPainelSalaFixo`.
- **Colunas das análises** (as mesmas quatro): o cabeçalho de cada
  categoria é `position: sticky` logo abaixo do cabeçalho da análise
  (`.cabecalho-coluna`) e, no computador, o corpo rola **por dentro** da caixa
  (`.corpo-coluna` dentro de `.caixa-coluna`, teto de `100dvh - 5rem`). Rolando
  a página, o título saía de vista e a pilha de cartões virava coluna anônima —
  ninguém sabia mais o que era de quê. Quatro detalhes que não podem ser
  desfeitos: o flex e o teto vão na **caixa**, nunca na coluna do grid (o filtro
  de categoria do celular pendura `d-md-block` nela, e o `display: block
  !important` desmontaria a rolagem); o **fundo é declarado no cabeçalho
  também**, porque sob ele passam cartões e transparente eles apareceriam atrás
  do título (a tinta do quadrante da SWOT chega por `--tinta-coluna`, empilhada
  sobre branco — translúcida sozinha, não esconderia nada); **nada de
  `overscroll-behavior: contain`** no corpo, senão o cursor parado sobre a
  coluna mais longa trava a rolagem da página; e no **celular não há rolagem
  interna** — só o cabeçalho grudado, que ali já resolve, e rolagem aninhada no
  dedo é o que não se quer.
- **Fila de tratativa da Coleta** (sem rodada aberta): um card por vez, na
  ordem de chegada, com Pular. Desde 2026-09-02 cada cartão de "A tratar" da
  lista tem um **Tratar** que puxa a ideia para a fila fora da ordem (pedido
  do cliente); o cartão puxado ganha o selo "na fila" e perde o botão, e
  depois de tratada ou pulada a fila volta à ordem. O foco (`foco`) e o
  Pular (`pulados`) vivem só na sessão, porque a fila recarrega do servidor
  a cada ação. Prova em `sistema.js` (`provasTratarForaDaOrdem`).
- **Matriz de prioridade** (condução da tempestade): gráfico de **quatro
  quadrantes**, Impacto no eixo horizontal e Esforço no vertical. É a **única
  matriz do sistema** e fica **acima** da fila — a bancada não tem matriz
  nenhuma (refatoração GTD; ver `docs/REFATORACAO-GTD-COLETA.md`). No celular os
  rótulos das linhas vêm inteiros (“pouco esforço”/“muito esforço”) e a coluna do
  eixo some, para a largura ir toda para os quadrantes. Não há filtro de situação
  nessa tela.
- **Matriz GUT** (`Gravidade × Urgência × Tendência`, 1–125): cada dimensão tem
  **pergunta-guia** no modal de avaliação; a prioridade é **Pequeno** (<27,
  verde), **Médio** (27–63, dourado) e **Grande** (≥64, vermelho — tratar
  agora), com a legenda distribuída na barra da matriz (`.gut-legenda-barra`).
  O botão **Redefinir** (`extra.manterAberto`) zera os valores **sem fechar** o
  modal, para continuar editando.
  **A avaliação é G, U e T — e nada mais.** A quarta pergunta, o *esforço* de
  enfrentar a ameaça (`gut.esforco`, ENUM PEQUENO/MEDIO/GRANDE), **saiu** por
  decisão do cliente: quase ninguém estimava — a coluna vivia de traços —, a
  pergunta alongava um formulário que existe para ser respondido em segundos, e
  P/M/G aparecia na mesma tela com dois sentidos opostos (vermelho no score é
  "tratar agora"; no esforço era "caro de resolver"). Hoje a tela tem **uma
  leitura só**.
  A coluna virou **Prioridade**: a LETRA da faixa do score (`seloFaixa`,
  `.selo-faixa`, selo redondo), sempre preenchida quando há avaliação — P (<27,
  verde), M (27–63, dourado), G (≥64, vermelho), exatamente as faixas da barra
  da legenda. Quem produz a letra, a cor e o corte é **uma fonte só**
  (`SecaoGut.FAIXAS` → `faixaDoScore`): escritos separados, o selo e a legenda
  divergiriam na primeira revisão de paleta ou de limite, e a legenda passaria a
  explicar uma cor que a tabela não usa. **Sem avaliação não se pinta nada**:
  fica o traço (`.selo-faixa.vazio`), porque cor ali afirmaria uma prioridade
  que ninguém deu. A ordenação é só por score — o desempate por esforço
  (`pesoEsforco`) saiu junto com a estimativa.
  A coluna do banco **fica onde está, com as estimativas antigas**: nada foi
  apagado, e `FatorController::gut` só toca em `esforco` quando o corpo
  **declara** o campo (`array_key_exists`). Sem essa guarda, reabrir e salvar
  uma avaliação já feita apagaria calado o que tinha sido estimado antes — o
  `?? ''` vira NULL e `VALUES(esforco)` o grava.
  O que cada letra significa mora no **ⓘ** da legenda (chave `PMG`,
  `Diag.ligarOrientacoes`, o mesmo padrão das análises) e no `title` de cada
  selo — não num parágrafo acima da tabela, que custava uma faixa inteira da
  tela.
  **Ponto aberto medido, não resolvido**: sobre branco, o verde `#007a45` dá
  5,43:1 e o vermelho `#8f3b3b` 7,35:1, mas o dourado `#b08d4f` dá **3,10:1** —
  abaixo do 4,5:1 da WCAG AA para texto pequeno. Hoje a letra e a faixa
  numérica carregam a informação sem depender da cor, então nada fica
  ilegível; numa revisão de paleta o dourado deve subir (`#8a6a2a` dá 5,03:1 e
  mantém o tom).
  O cabeçalho da seção (`.cabecalho-gut`) e o `<thead>` da tabela **grudam**
  abaixo da topbar, em degraus: `--topo-app` e `--altura-cabecalho`, medida por
  `Diag.ligarCabecalhoFixo` (o mesmo helper das análises). Rolando o ranking,
  G, U, T, Score e Prioridade saíam de vista e viravam cinco colunas anônimas.
  A tabela **não** usa `.table-responsive`: `overflow-x: auto` faria da própria
  caixa o scrollport do `sticky`, e o cabeçalho grudaria numa caixa que nunca
  rola na vertical — ou seja, nunca. Ela só aparece a partir de `md`, onde
  cabe; no celular são cartões, cada um com os próprios rótulos, e ali nada
  gruda (o título quebra em duas linhas e custaria um quinto da tela).
- Metas plurianuais versionadas: `indicador_valor` única por
  (indicador, ano, **mês**, tipo, versão); leitura usa a MAIOR versão de cada ano.
- **O mês entrou no grão** (2026-10-26, pedido do cliente: "o ano em execução
  deve abrir mês a mês e totalizar o ano no final"). Três regras que não se
  afrouxam:
  - **`mes = 0` é o ano inteiro**; 1–12 são os meses. **Zero e não `NULL`**: com
    `NULL` a chave única não impediria duplicata nenhuma (o MySQL trata cada
    `NULL` como distinto) e dois valores anuais do mesmo ano passariam a
    conviver, com a leitura escolhendo um por sorte. O `DEFAULT 0` é também o
    que converte o que já estava lançado, sem passo de dados. A troca da chave
    `uk_ind_ano` → `uk_ind_ano_mes` é **um ALTER só** (DROP e ADD separados
    deixariam a tabela um instante sem unicidade), e o migrate a faz só quando a
    nova ainda não existe — instalação nova já nasce com ela pelo `schema.sql`.
  - **Agregar não é somar** (`indicador.agregacao`: SOMA/MEDIA/ULTIMO). R$ e
    tonelada somam; margem e índice tiram média; estoque, dívida e cobertura
    valem pelo **último mês com valor** — são saldos. Somar tudo seria o mais
    simples e o mais perigoso: o erro não aparece na tela, aparece na decisão.
    Valor desconhecido cai em SOMA, que é o comportamento de quem só lança no
    ano. Mês em branco não entra na conta (nem numerador, nem denominador),
    senão a média de um trimestre lançado sairia dividida por doze.
    A agregação fica **à vista na linha** ("ano: soma dos meses") e o cadastro a
    **sugere pela unidade** no indicador novo (`agregacaoSugerida`: `%`, `x`,
    índice e dias → média), enquanto ninguém escolher à mão. Quem some os meses
    de um percentual ganha o selo **"revisar o ano"** na linha — os indicadores
    anteriores à coluna nasceram todos com SOMA, e sem o selo a conferência
    seria abrir um cadastro por vez. O selo **avisa e não conserta**: há
    percentual que soma de propósito (pontos de participação ganhos no ano), e
    nas metas um conserto automático errado só apareceria meses adiante, no
    fechamento. **A unidade não sabe distinguir saldo de fluxo** — estoque e
    dívida são R$ como o faturamento e valem pelo último mês —, então ali ela
    não sugere nada, em vez de sugerir soma com cara de acerto. Prova em
    `provasAvisoAgregacao`.
    Um passo do migrate **reclassifica uma única vez** os que ficaram em SOMA e
    cuja unidade denuncia (`reclassificar_agregacao_percentual`), a pedido do
    cliente. **A marca em `carga_conteudo` é o ponto**: o passo não é
    idempotente no que importa — quem puser um percentual de volta em SOMA (há
    caso legítimo) veria a escolha desfeita no deploy seguinte, em silêncio.
    Com a marca ele roda uma vez por banco e nunca mais, e os NOMES
    reclassificados vão para o log, não só a contagem — é a única chance de
    alguém reconhecer um que não devia ter entrado. Duas armadilhas de SQL pagas
    ali: o `%` precisa de `ESCAPE` (sem ele o próprio sinal vira o coringa e a
    condição casa com TODAS as unidades, reclassificando o plano inteiro) e a
    busca por índice é por **`'%ndice%'`, sem a letra acentuada** — apesar de
    `utf8mb4_unicode_ci` prometer insensibilidade a acento, o teste mostrou
    "Índice" NÃO casando com `'%indice%'`, porque quem decide é a collation do
    PAR coluna×literal. Saldo (estoque, dívida) **não entra** no passo, pela
    mesma razão de a tela não o sugerir.
    Sobra daí **uma conferência do cliente, depois do deploy** (pendente):
    ler no log do passo os nomes reclassificados — é a única chance de pegar um
    que somava de propósito — e marcar à mão como **último mês** os indicadores
    de saldo em R$ (estoque, dívida, capital de giro). Eles nasceram todos em
    SOMA e **nem o selo nem o passo os alcança**: a unidade deles é a mesma do
    faturamento.
  - **Um caminho de lançamento por ano** (decisão do cliente no mesmo dia,
    revendo a primeira versão): **o ano em execução é lançado mês a mês e o ano
    é a agregação dos meses — na meta e no realizado**; os demais anos recebem o
    **valor anual**, e não têm meses. Havendo mês, mandam os meses; o anual
    digitado só vale enquanto não houver mês nenhum (e continua guardado, em
    `anual`, para voltar a valer se o último mês for apagado).
    **Exceção (cliente, 2026-12-23): no REALIZADO do ano em execução só os meses
    contam.** Um anual antigo aparecia no total ("43" em Faturamento Nutrição
    animal, "14" em Veterinária) com os doze meses em branco, numa célula que não
    se digita. `Metas::anexarSeries` busca o ano em execução pelo ciclo
    (`anosEmExecucao`) e a série não usa o anual nele; a linha do banco **não é
    apagada**. A meta anual sem meses continua valendo. Prova que lança realizado
    no ano em execução usa `mes: 1`, nunca o anual.
    A primeira versão era outra: a meta anual mandava, os meses eram a
    distribuição dela e a tela apontava a diferença ("os meses somam 43 de 45").
    Funcionava, mas pedia que alguém conciliasse dois números do mesmo ano na
    mesma linha. **Não reabra isso sem o cliente**: a regra atual é dele, e é a
    que a tela e as duas baterias assumem.
  - **O ano em execução tem DOIS percentuais** (cliente, 2026-12-23, prévia
    aprovada): **"100% até jan"** — os meses com realizado lançado contra a meta
    DESSES meses; dá a cor, o "na meta/abaixo" e a contagem — e, menor, **"8% do
    ano"**, contra a meta cheia. Ele lançou janeiro igual à meta e a coluna dizia
    "8%". Mês sem realizado (inclusive no meio) não derruba o percentual; com o
    ano todo lançado, ou com meta só anual, há um percentual só. A janela é
    `SecaoMetas.janelaLancada` (pelos DADOS, não pelo calendário) e o texto é
    `atingimentoDoAno` — a mesma função em Metas, cartões das âncoras, Matriz de
    Execução e Acompanhamento.
    **A META da coluna do ano é sempre a do ano inteiro** (pedido de 2026-11-09:
    "quando lança o realizado não deve interferir na meta total do ano"); o que
    anda com o lançamento é o percentual. O corte pelo mês do calendário
    (2026-11-03), que mostrava meta e real acumulados "até <mês>", **saiu**:
    `mesDeCorte` só serve hoje ao aviso "Sem realizado de <mês>" da pauta do
    Acompanhamento.
  - **O valor do mês aparece inteiro** (cliente, 2026-12-23: "6.438.67…"
    cortado). Campo de texto não cresce com o conteúdo, então a largura mínima é
    calculada do número (`SecaoMetas.larguraCelula`: algarismos em `ch`, ponto e
    vírgula pela metade) e refeita ao digitar, gravar e sair. A coluna fica do
    tamanho do maior número dela. As ações (`.acoes-metas`) têm ✎ e × lado a
    lado e o **⟳ Revisar embaixo**, para a coluna fixa da direita ocupar menos.
  O **mês é RECUSADO fora de 0–12** (`Mês inválido`), como o texto que não é
  número: um 13 encaixado em dezembro gravaria no lugar errado sem ninguém ver.
  Limpar um valor apaga só o **grão enviado** — limpar o anual não leva junto os
  doze meses, que são lançamento próprio. Provas: funcional §5b.
- **A leitura das séries é UMA**: `App\Services\Metas::anexarSeries`. Eram três
  consultas próprias — Metas, Matriz de Execução e Relatório —, cada uma com a
  sua cópia do `MAX(versao_meta)`. Enquanto o grão era o ano isso era
  redundância tolerável; com o mês deixou de ser, porque quem não souber da
  coluna nova lê a linha de dezembro como se fosse o ano inteiro e mostra um
  número plausível e errado. O serviço devolve `{ano, valor, anual, meses,
  meses_total}` (mais `versao_meta` nas metas) e **tudo como número**, não como
  a string do DECIMAL: metade da série vem do banco e metade é calculada, e a
  tela compara as duas entre si.
- **Lançar e corrigir acontecem NA CÉLULA** (2026-10-25, pedido do cliente:
  "lançar a meta e o realizado da mesma tela e editar da mesma forma"). Eram
  dois botões (M e R) abrindo um modal com a série inteira — corrigir um ano
  exigia achar o campo no meio de dez e salvar tudo. Quatro decisões que não se
  afrouxam:
  - **`type=text` com `inputmode=decimal`**, nunca `type=number`: o campo
    numérico do navegador devolve `.value` **vazio** quando o conteúdo não casa
    com o locale dele, e quem digitasse "13,5" gravaria nada, em silêncio. O
    filtro de digitação é o do campo de dinheiro (`Modal.ligarMoedas`, agora com
    `seletor` e `negativos`), **com negativos permitidos** — meta de resultado
    financeiro e de dívida é negativa. No campo de ganhos o sinal segue
    recusado, que é regra de lá e tem prova própria.
  - **A gravação sai do `blur`, com marca de sujeira no `input` — não do
    `change`.** O filtro cancela a entrada original (`preventDefault`) e escreve
    por `setRangeText`: para o navegador o campo foi alterado por PROGRAMA, e
    valor alterado por programa **não dispara `change`** ao perder o foco. Com
    `change`, a gravação simplesmente não acontecia, sem erro em lugar nenhum —
    custou uma rodada da bateria. `Esc` limpa a marca ANTES do `blur`, e é o que
    o faz desfazer sem gravar.
  - **Célula derivada não se digita.** A célula do ANO no ano em execução é só
    leitura, nas duas linhas: editável, aceitaria um número que a leitura ignora
    na linha seguinte — o pior tipo de campo, o que parece ter funcionado. Quem
    lança ali é o mês.
  - **A resposta da gravação traz a série recalculada**, e é dela que a tela se
    serve: refazer a agregação no JS seria a segunda cópia da regra, no idioma
    errado. Recarregar a seção mataria o foco de quem percorre a linha com Tab —
    por isso só os cartões do horizonte e as células derivadas são repintados.
  **Meta já preenchida não se corrige por cima** (cliente, 2026-12-27, tema 14c): digitar na célula ou usar o
  **⟳ Revisar** abre o pedido de revisão, com justificativa — ver *Revisão de meta com aprovação*. O realizado não tem
  equivalente: o que aconteceu não se revisa.
  O **⟳ Revisar** mostra os anos lado a lado, vigente × proposta, e o histórico das revisões.
  Ele cobre **só os anos de lançamento anual**: o ano em execução ficou de fora
  (achado do cliente olhando a tela pronta, 2026-10-26) porque ali um campo
  anual é campo que parece ter funcionado — o número some atrás dos meses na
  leitura seguinte, ou aparece enquanto não há mês e desaparece no primeiro
  lançado. O formulário **diz** por que aquele ano falta, senão quem viesse
  revisá-lo procuraria um defeito que não existe; num ciclo de um ano só, que é
  o em execução, o botão não é desenhado. A mesma regra já valia na tabela — foi
  do formulário que ela tinha escapado.
  Provas em `provasCelulaMetas` e `provasRevisarSemAnoAtual`, nas duas larguras.
- **O ano em execução abre MÊS A MÊS, com o total no fim** (`SecaoMetas.anoAberto`,
  `anoExecucao`, `celulasDoAno`, `cabecalhoAno`). Ele nasce aberto, os doze meses
  vêm primeiro e a coluna do ano fecha a faixa, na ordem que o cliente pediu. O
  `▸`/`▾` existe **só nele**: os demais anos são um número e um campo anual, sem
  meses — oferecer os doze em todo ano convidaria a lançar mensal num ano que o
  plano trata como anual, e aí o mesmo ano teria duas verdades. Recolher o ano em
  execução é leitura: a célula mostra o total e o lançamento continua sendo no
  mês. Três cuidados:
  - **`anoAberto` distingue três estados**: `undefined` (ninguém escolheu — vale
    o ano em execução), um número, e `null` (**fechado de propósito**). Sem o
    `null`, a gravação seguinte repinta a seção e o ano reabre sozinho: o botão
    pareceria quebrado. E **não vai para o `localStorage`** — o ano em execução
    é do ciclo justamente para ser o mesmo para todo mundo; guardar por
    navegador qual ano cada um deixou aberto desfaria a decisão.
  - **A célula troca de FORMA sem a seção repintar**: lançar o primeiro mês do
    realizado transforma a célula do ano em derivada (campo vira texto) e apagar
    o último a traz de volta. Quem faz isso é `repintarDerivadas`, com
    `outerHTML` — e `outerHTML` **descarta os ouvintes**. Por isso existe
    `ligarCelula` (uma célula de cada vez, marcada com `data-ligado`): sem
    religar, a célula redesenhada para de gravar e nada na tela diz isso.
  - **Abrir e fechar o ano vale para o perfil de LEITURA também** — é jeito de
    ler, não de escrever —, então a fiação dos dois botões fica ANTES da guarda
    de `podeEditar()`.
  Prova em `provasMesAMes`, nas duas larguras.
- **`.conteudo` precisa de `min-width: 0` em toda largura.** Ele é item de flex
  (ao lado do menu), e item de flex nasce com `min-width: auto`: recusa-se a
  ficar menor que o próprio conteúdo. Com isso o `.table-responsive` de dentro
  **nunca** chega a rolar sozinho — quem estica é a página, levando cabeçalho e
  menu para fora da tela. A regra existia só no celular; a tabela de metas com
  doze meses (23 colunas, 2232px num monitor de 1500px) é que a cobrou no
  desktop, e quem pegou foi a prova "não rola na horizontal".
- **O ano em execução é do CICLO** (`ciclo.ano_execucao`), não do navegador de
  quem olha (decisão do cliente, 2026-10-26): é o mesmo para todos os negócios e
  para o relatório, e guardá-lo como preferência de tela faria cada pessoa ver um
  ano diferente do mesmo plano. Em branco vale o ano corrente **quando ele cabe
  no ciclo**; fora dele, o primeiro ano — sem essa segunda regra, um ciclo que
  ainda não começou abriria expandido num ano que não existe na tabela. Ano fora
  do período é **recusado** no cadastro, não corrigido. Quem resolve é
  `Metas::anoEmExecucao`, e a leitura de `/api/indicadores` já devolve o número
  pronto em `ano_execucao`.
  Um passo do migrate grava **2027** nos ciclos ainda sem escolha cujo período o
  cobre (`ano_execucao_2027`, pedido do cliente em 2026-10-26); ciclo encerrado
  que não alcança 2027 fica sem ano em execução, que é o certo para ele. Marcado
  uma vez só pela mesma razão do passo da agregação: na virada do ano alguém põe
  2028 ali, e um passo que rodasse de novo devolveria 2027 em silêncio.
  **Armadilha paga na bateria funcional:** o POST de ciclo grava o corpo
  INTEIRO, então o restauro da §5b precisa devolver `ano_execucao` junto — sem
  ele, a limpeza apagava o ano configurado e a tela seguinte abria o ano errado
  mês a mês, sem ninguém ligar uma coisa à outra.
- **Qual par meta × real se mostra** é `SecaoMetas.metaReal(i, anoRef)`, e existe
  **uma vez só**: o ano de referência é o **ano em EXECUÇÃO** do ciclo, passado
  pelo chamador (`SecaoMetas.anoExecucao` na tela de Metas, `dados.ano_execucao`
  na Cascata — as duas leituras já trazem o número pronto do servidor).
  Era o ano do ÚLTIMO real lançado até 2026-10-26, quando o cliente apontou o
  efeito: a Matriz de Execução mostrava "35 (2030) / meta 30" enquanto o plano
  executava 2027, e cada linha falava de um ano diferente conforme onde alguém
  tinha lançado real pela última vez. A objeção que justificava a regra antiga
  (num ciclo que começa em 2027, "o ano corrente" deixaria tudo em "—" durante
  2026) morreu quando o ano em execução virou cadastro: `Metas::anoEmExecucao`
  devolve sempre um ano dentro do ciclo. Sem `anoRef` a função cai na regra
  antiga, para nenhuma tela nascer vazia — mas as duas que chamam passam o ano, e
  a bateria prova isso com um real plantado num ano POSTERIOR: com a regra velha,
  ele apareceria.
  A Matriz chama a mesma função: duplicá-la faria duas telas vizinhas dizerem
  números diferentes do mesmo indicador.
- **O percentual de atingimento** (`atingimento` / `celulaAtingimento`, pedido
  do cliente em 2026-11-09) é a **terceira linha** de cada indicador, debaixo de
  Meta e Real: `%`, em cada mês e também na coluna do ano. Linha própria e não
  um segundo número dentro da célula do Real, porque ali mora o campo de
  lançamento — o percentual encostado nele viraria coisa que parece digitável.
  Três decisões que não devem ser desfeitas:
  **O percentual é sempre `realizado ÷ meta`** (decisão do cliente, 2026-11-19;
  até ali «menor melhor» dividia ao contrário, `meta ÷ real`). O número diz
  quanto do pedido se realizou; quem diz se é bom é a COR, que sai da mesma
  comparação de `metaReal` — em «menor melhor», 80% da meta é verde e 120% é
  vermelho. Realizado negativo também fica sem percentual (regra abaixo).
  **Negativo não vira percentual.** Meta de resultado financeiro e de dívida é
  negativa, e `−50 ÷ −100 = 50%` diria "metade do caminho" a quem, em «maior
  melhor», já superou a meta. Não há divisão honesta aí: a célula mostra "—" e
  explica no balão, e a cor continua certa, porque a comparação funciona com
  negativo. Meta zero cai na mesma regra, por divisão por zero.
  **A conta divide o que a tela MOSTRA.** `valorDaCelula(ind, ano, entrada, mes)`
  é a mesma função que a célula de leitura usa, e por isso o acumulado do ano —
  que respeita o mês de corte e a agregação do indicador — é exatamente o número
  dividido. Duas contas separadas dariam um percentual que não fecha com as duas
  linhas logo acima, e cada número, sozinho, pareceria certo.
- **Os rótulos da Cascata não falam de tabela.** A célula aberta traz
  **"Síntese — Aonde Jogar"** (a linha, pelo nome) e as aberturas seguem como
  "Eixo · Mercado". Era "Síntese da célula (texto da matriz)", e os dois termos
  saíram por pedido do cliente (2026-10-01): "célula" é coordenada de tabela e
  "texto da matriz" explica a engrenagem — vocabulário de quem CONSTRUIU a
  cascata, não de quem a lê na reunião. Onde o rótulo vale para todas as linhas
  de uma vez — a raia da Matriz de Execução, a opção do roteiro da sala, o item
  do relatório — ele é só **"Síntese"**, porque ali a linha já está dita na
  coluna, no selo ou no próprio item. Prova em `provasRotuloCelula`.
- **O formulário da célula é só escolha e renúncia.** A lista "Fatores que
  fundamentam (SWOT/GUT)" saiu dele por pedido do cliente (2026-10-01): com
  todos os fatores da SWOT marcáveis ali dentro, os dois campos que se vem
  escrever ficavam fora da vista, e a evidência atrapalhava a decisão em vez de
  apoiá-la. **O vínculo continua existindo** (`cascata_fator`): o que já foi
  amarrado segue no cartão da célula, no relatório e na marca do fator na SWOT
  — o que deixou de haver é por onde amarrar um novo pela tela.
  Junto veio a guarda que torna isso seguro: `CascataController::salvar` só
  mexe em `cascata_fator` quando a chave `fatores` **vem no corpo**
  (`array_key_exists`, a mesma regra de `sugestoes` e de
  `IndicadorController::gravarCascatas`). Sem ela, como a tela passou a gravar
  sem a chave, o primeiro ajuste de texto apagaria em silêncio evidências que
  continuam à vista em três telas. Provas: `9l` na funcional (salvar sem a
  chave preserva, com a chave vazia solta) e `provasRotuloCelula` na de
  sistema (o campo não existe mais no formulário).
- **Matriz de Execução** (aba da Cascata): por eixo, a escolha com a renúncia, os
  indicadores que a medem, o par meta × real de cada um e as **frentes** que a
  executam. Os dois lados do vínculo são `indicador_cascata` (N:N, clone de
  `cascata_fator`) e **`iniciativa.cascata_id`**.
  **O vínculo é da FRENTE, não do projeto** (decisão do cliente, 2026-10-26; era
  `projeto.cascata_id`): um projeto toca pedaços de mais de uma decisão, e pelo
  projeto a matriz dizia que o projeto inteiro executava uma escolha só. O que
  mudou junto: o campo saiu do formulário do projeto e entrou no da frente, o
  "↳ Escolha da cascata" saiu do cartão do projeto e foi para o da frente, e a
  coluna da matriz mostra **"projeto › frente"** (composto no servidor — o nome
  da frente sozinho não diz de que projeto ela é, e a matriz é lida longe da
  tela de Projetos). `projeto.cascata_id` **continua na tabela, sem uso**: é o
  rastro de onde o vínculo morava, e o `UPDATE` do projeto deixou de tocá-la
  para não apagá-lo na primeira edição. Um passo do migrate copiou o valor do
  projeto para **todas** as frentes dele (`cascata_do_projeto_para_frentes`,
  opção escolhida pelo cliente — nada se perde e sobra o que não se aplica),
  marcado uma vez só: um passo que rodasse de novo devolveria o vínculo onde
  alguém tivesse DESMARCADO a frente de propósito. Projeto vinculado **sem
  frente nenhuma** não tinha para onde copiar e sai nomeado no log do deploy.
  Excluir a escolha solta as duas pontas (frente e o rastro do projeto): a FK
  não tem `ON DELETE`, e esquecer a segunda faria o `DELETE` ser recusado pelo
  banco. `salvarIniciativa` só toca o vínculo quando a chave `cascata_id`
  **vem no corpo** (`array_key_exists`, a mesma regra de `fatores` e
  `cascatas`) e confere a escolha contra o planejamento. Provas: `9m` na
  funcional e `provasMatrizExecucao` na de sistema. **Não é um mapa estratégico**: não há
  raias com setas nem `objetivo_estrategico` — a caixa é a própria
  `cascata_escolha`, que já traz a renúncia (que o BSC não tem) e os fatores
  SWOT/GUT que a fundamentam; as raias são os eixos já cadastrados. A linha da
  tabela é o INDICADOR (a escolha e as iniciativas ganham `rowspan` sobre ele),
  senão o nome do KPI e o número dele desalinham na primeira quebra de linha.
  Um horizonte por vez, com seletor: os três dariam mais de cem linhas.
  `IndicadorController::gravarCascatas` confere **cada escolha** contra o
  planejamento — `Auth::exigirEdicaoPlanejamento` valida o planejamento, não os
  filhos —, e só toca a tabela quando a chave `cascatas` vem no corpo: tratar a
  ausência como "lista vazia" apagaria vínculos que ninguém mandou apagar.
  **Pendente, e pedido do cliente: o indicador deve medir UMA escolha**
  (2026-10-26, ao ver "Faturamento Nutrição animal" medindo a Síntese e mais
  duas aberturas na mesma matriz). Hoje o modelo é N:N de propósito e **nada
  impede o múltiplo** — a regra nova **não está implementada**. O que ela pede:
  o campo "Escolhas da cascata que este indicador mede" vira escolha única (o
  `lista_marcavel` já tem o modo `unico` em `Modal.coletar` — não precisa de
  controle novo, mas ele vira **radio**, e radio não se desmarca: hoje o campo
  pode ficar em branco, e manter isso pede uma opção "nenhuma" explícita ou
  indicador algum voltaria a não medir escolha nenhuma depois de medir uma),
  `gravarCascatas` passa a **recusar** mais de uma em vez de guardar a primeira
  (guardar em silêncio é o campo que parece ter funcionado), e os rótulos da
  matriz e do `.como-amarrar` deixam o plural. A tabela
  `indicador_cascata` pode continuar como está, com uma linha por indicador:
  trocá-la por `indicador.cascata_id` é migração sem ganho de leitura, e a
  matriz agrupa por escolha do mesmo jeito.
  **A decisão que falta é do cliente e não se adivinha**: o que fazer com os
  indicadores que já medem várias em produção — fica a Síntese, fica a abertura
  por eixo, ou cada um é revisado à mão com um selo na tela. Qualquer passo de
  dados aqui **descarta vínculo que alguém amarrou de propósito**, então ele vai
  marcado em `carga_conteudo` e com os nomes no log, como os três passos de
  2026-10-26.
  **A aba é LEITURA**: as três colunas da direita não se preenchem ali, e o
  bloco `.como-amarrar` (`SecaoCascata.comoAmarrar`) diz o campo exato de cada
  uma e leva à tela — a frase solta que existia antes era lida como legenda, e a
  pergunta "como eu amarro isto?" veio mesmo com ela na tela. Editar daqui
  exigiria repetir os dois formulários na matriz, e duas telas gravando o mesmo
  vínculo divergem na primeira mudança.
  **Cabeçalho grudado** (`top: var(--topo-app)`, como Projetos e as análises),
  com duas condições que não são detalhe: (1) `.caixa-execucao` só deixa de
  rolar acima de 992px — `overflow-x: auto` faz o `overflow-y` computar `auto`
  junto, e um `sticky` dentro de um container de rolagem gruda no topo DELE, que
  sai da tela com a página; o corte de 992 saiu de medir (a tabela tem 911px
  intrínsecos, a caixa fica em 944), não de somar os `min-width`. (2) a tabela
  usa `border-collapse: separate` — com `collapse` os fundos pertencem à tabela
  e o TEXTO das `<td>` atravessa o cabeçalho grudado, e `z-index` na célula não
  resolve; o preço é redesenhar a grade do `table-bordered` com borda direita e
  de baixo por célula.
- **Governança de investimentos** (`investimento`, `envelope_capital`,
  `InvestimentoController`, `secoes/investimentos.js`): o funil é **envelope**
  (quanto há) → **papel** (agrupa antes de ordenar: OBRIGATORIO, MANUTENCAO,
  EFICIENCIA, CRESCIMENTO, ESTRATEGICO) → **ranking** por taxa de retorno →
  **decisão** com critério escrito → **auditoria +12M** (prometido × realizado).
  A situação nasce sozinha: com taxa de retorno informada entra `RANQUEADO`,
  sem ela `PROPOSTO`.
  As mudanças de situação passam por `TRANSICOES`, uma tabela explícita, e não
  por um conjunto de estados intercambiáveis — era por ali que vazava o que a
  regra proíbe: um PROPOSTO pulava direto a EXECUTADO sem decisão nenhuma, e um
  EXECUTADO voltava a PROPOSTO e **sumia do comprometido do painel**. Decidir e
  auditar têm ações próprias (`POST /api/investimentos/{id}/decidir` e
  `/auditar`), e `decidir()` repete a guarda pela mão: sem ela um item já
  EXECUTADO podia ser reprovado, o valor saía do comprometido e o envelope
  mostrava folga inexistente. O critério da decisão é **obrigatório** — "a
  cascata dá direção, não aprovação".
  **O envelope é um por horizonte** (`planejamento_id` + `horizonte_id`), e por
  isso `salvarEnvelope` recusa mover o envelope A para o horizonte de B: sem a
  recusa, editar um sobrescreveria o outro em silêncio.
  Duas coisas a saber antes de mexer: **`flex_percentual` é declarativo** — a
  tela o mostra como `±N%` ao lado do limite, mas nada no servidor o usa, e a
  barra satura em 100% do `valor_limite`; e **o "comprometido" está escrito em
  três lugares** (`investimentos.js`, e duas consultas do
  `RelatorioController`), sempre como `situacao IN ('APROVADO','EXECUTADO',
  'AUDITADO')`. É a duplicação que este projeto normalmente extrai para um
  serviço; ela sobreviveu porque nasceu antes da regra, e mudar o conjunto sem
  mudar os três faz o relatório e a tela discordarem sem ninguém errar nada.
- **Ata de reunião** (`reuniao`, `RelatorioController::listarReunioes` /
  `salvarReuniao` / `excluirReuniao`, `/api/reunioes`): data, período coberto,
  participantes, decisões e próximos passos, presa ao planejamento. O servidor
  exige as três datas com `periodo_ate >= periodo_de` e **exige as decisões** —
  ata sem o que foi decidido é lista de presença, não registro. O `autor_id` é
  **anulável de propósito**: excluir um usuário não pode levar junto o que ele
  escreveu, então na exclusão a ata vai para a pessoa indicada ou fica sem
  vínculo e a tela mostra «Sem usuário» (grupo `autoria` de
  `UsuarioController::excluir` — o mesmo contrato dos comentários).
- Negócios vêm do Qlik (`FlagFilialNegocio`, códigos oficiais em
  `App\Services\QlikSync::NEGOCIOS_FONTE` — a fonte da verdade, que o
  `seeds.sql` e o passo "negócios oficiais" do `migrate.php` espelham); linhas
  manuais nunca são sobrescritas pela sincronização. O **Corporativo** não é
  linha de `negocio`: é opção própria do seletor (`app.js`, valor `CORP`) e
  vira `planejamento.escopo = 'CORPORATIVO'` com `negocio_id` NULL.
  O código **5 (JUROS S. COTA CAPITAL) existe no ERP e fica fora da lista** de
  propósito: é resultado financeiro, não unidade que planeja. O **3
  (FRUTICULTURA) saiu a pedido do cliente em 05/11/2026**, depois de ter entrado
  na revisão de 03/08/2026.
  **Tirar um negócio é tirá-lo da FONTE, não da tela.** Desativar pelo Cadastro
  não basta (o passo "negócios oficiais" recria quem falta) e excluir pelo
  Cadastro menos ainda (a linha volta no deploy seguinte). Fora de
  `NEGOCIOS_FONTE`, o passo **"negócio que saiu da lista oficial"** do migrate
  o desativa — mesma regra da sincronização, só linha `origem = 'QLIK'`, nunca
  cadastro manual —, e a faxina seguinte o apaga **só** se ele não tiver
  planejamento nem usuário vinculado. Tendo, a linha fica inativa: some do
  seletor, do Painel (`negocio WHERE ativo = 1`) e dos relatórios, e **nada do
  que está pendurado nela se perde**. Devolver é repor a linha na fonte.
  A identidade do negócio é o **código**, não o nome: `QlikSync` casa por
  `cod_negocio` e só depois por nome. Casar por nome primeiro fazia de toda
  renomeação na fonte uma troca de linha — a antiga era desativada e uma nova
  inserida, o negócio sumia do seletor e o planejamento dele ficava pendurado
  numa linha inativa. Como o `seeds.sql` só age com a tabela vazia e a rota
  `POST /api/negocios/sync` **não tem botão na interface**, quem aplica uma
  revisão da lista a uma instalação em uso é o migrate.
  **Desativar ≠ excluir.** Desativar tira das seleções e preserva tudo; excluir
  (`POST /api/negocios/{id}/excluir`) só vale para negócio **ainda sem uso em
  cadastro nenhum** — o ✕ aparece (ativo ou não) apenas quando `excluivel`,
  calculado no `listar()` do servidor: sem planejamento, sem escopo de usuário
  e fora da lista oficial. Quem já foi atribuído em algum lugar só se desativa.
  O servidor recusa três vezes, e as recusas existem para não iludir quem
  clica: negócio **com planejamento** (a FK é RESTRICT — o DELETE morreria, e
  junto iria o diagnóstico do negócio), **com escopo de usuário** (o CASCADE
  apagaria o vínculo em silêncio) e **código da lista oficial** (a
  sincronização recriaria a linha no deploy seguinte). O migrate faz a faxina
  dos inativos que sobraram de carga antiga, com as mesmas guardas.
- Excluir um fator de PESTEL/Porter/SWOT remove também o promovido para a SWOT
  e a linha correspondente na matriz GUT (`FatorController::excluir`).
- **Pesquisa dentro da análise** (`Diag.campoBusca` / `Diag.ligarBusca`): campo
  no cabeçalho fixo das **seis** telas do diagnóstico — Cenário, PESTEL,
  Porter, SWOT, Matriz GUT e Cruzamentos —, que esconde os itens que não casam
  com o texto digitado. **São quatro renderizadores para ligar**, não um:
  `Diag.etapaFatores` (PESTEL e Porter), `SecaoSwot`, `SecaoCenario`,
  `SecaoGut` e `SecaoCruzamentos`. Mexer em um e esquecer o outro é o defeito
  natural aqui, e foi cometido na primeira tentativa — PESTEL e Porter ganharam
  o campo e a SWOT, que era o pedido, não. O motor é um só, parametrizado:
  - `itens`: o seletor da unidade pesquisável (`[data-card-fator]` por padrão,
    `[data-card-cruzamento]` nos Cruzamentos);
  - `aposFiltrar`: gancho para quem tem "ver mais" PRÓPRIO — os Cruzamentos
    expandem o cartão inteiro por um botão só, que o helper genérico não
    alcança, e caixa escondida mede zero;
  - `Diag.textoBusca` decide o que é varrido: `[data-busca-texto]` primeiro (a
    LINHA da Matriz GUT marca só a descrição — varrer a linha inteira faria "5"
    casar com nota, score e ranking), depois `.texto-fator` e
    `.selo-cruz-texto` (nos Cruzamentos são os DOIS lados do par mais a
    estratégia), e o texto do item como último recurso;
  - a contagem é por **id do registro**, não por nó: a GUT desenha a mesma
    avaliação duas vezes (tabela no computador, cartões no celular, com o mesmo
    `data-card-fator`), e contar nós diria "12 de 48" onde há 24 fatores;
  - sem colunas para contar (a GUT), o vazio é anunciado por
    `[data-busca-vazio-geral]`; com colunas, por `[data-busca-vazio]` em cada.

  O que não pode mudar sem motivo:
  - filtra a TELA, não o dado. O relatório (`RelatorioAnalise`) é montado a
    partir de `fatores`, e continua saindo com a análise inteira: ele é o
    documento da análise, não a vista de quem está procurando;
  - o texto de cada cartão é lido UMA vez, na ligação. Reler o DOM a cada tecla
    varreria também os selos, e buscar "gut" casaria com todo cartão que tem
    score — resultado plausível e errado;
  - o `d-none` da busca vai no **cartão**; o do filtro de categoria do celular
    vai na **coluna**. No mesmo elemento, um desfaria o outro;
  - `ligarVerMais` roda de novo ao fim de cada filtragem: `scrollHeight` de
    elemento escondido é zero, e o cartão que reaparece precisa ser remedido;
  - o estado é por etapa (`Diag.busca`, como `filtroMovel`), e `irParaFator` o
    limpa — quem foi MANDADO a um card tem de vê-lo, e cair num "nenhum fator
    encontrado" pareceria registro apagado;
  - o contador do quadrante vira `visíveis/total` durante a busca. Só o número
    dos visíveis faria parecer que fatores sumiram do plano.
- **Cruzamentos da SWOT (TOWS)** (`swot_cruzamento`, `CruzamentoController`,
  `secoes/cruzamentos.js`): o par de um fator INTERNO com um EXTERNO e a
  estratégia que nasce dele — a quinta análise, entre a GUT e a Cascata. O
  **bloco não é escolhido, é consequência do par** (força+oportunidade só pode
  ser ATACAR) e por isso o `tipo` é calculado no SERVIDOR e nunca lido do corpo;
  aceitá-lo do cliente gravaria a linha no quadro errado, que é o mesmo defeito
  que a etapa/ano do fator já custou. O par é **único por ano** (sem a chave, o
  mesmo cruzamento entraria duas vezes com redações diferentes e o bloco viraria
  discussão em vez de decisão) e o **`ano` sai dos FATORES**, não do corpo — par
  de anos diferentes não é leitura de ano nenhum. Na edição o **par sai da
  LINHA**: ele é a identidade do registro; para outro par, outro cruzamento.
  As FKs dos dois fatores são `ON DELETE CASCADE` — não existe cruzamento de um
  lado só —, e quem avisa é a tela: `FatorController::listar` devolve
  `cruzamentos` (a contagem dos DOIS lados) e a confirmação da SWOT diz o que vai
  junto. **Não existe grade 4×4 clicável**, e é decisão: com seis fatores por
  quadrante seriam 36 células por bloco, e na prática se escolhem três — a grade
  convidaria a preencher tudo.
  **A etapa tem sala** (o 🎤 por bloco, `alvo_tipo = 'CRUZAMENTO'`): a direção
  propõe o PAR pelo celular e o condutor aceita. O "Usar" abre o formulário com
  o par JÁ escolhido pela pessoa e a estratégia dela como rascunho — aceitar é
  ato de quem conduz, e o texto final é dele. A voz fica amarrada por
  `destino_tipo = 'CRUZAMENTO'`, com a mesma guarda de alvo das outras telas, e
  é apagada junto se o cruzamento for excluído (`Quiz::excluirVozes`). O cartão
  ganha o selo 🎤 com quantas vozes o sustentam. A ficha do painel mostra o
  **par** acima do texto (`QuizSala.parDaVoz`), que é o que o condutor lê para
  decidir; o lado cujo fator foi excluído aparece como tal em vez de sumir.
  **O cartão tem UM "ver mais" para o cartão inteiro**
  (`SecaoCruzamentos.ligarVerMaisCartao`), não um por texto como o
  `Diag.ligarVerMais` do resto do diagnóstico: são três caixas cortadas (os dois
  selos do par e a estratégia) e um rodapé só — com o genérico seriam três
  botões empilhados no mesmo lugar, nenhum dizendo a qual texto pertence. Os
  textos saem marcados com `data-ver-mais="1"` para o helper genérico não
  encostar neles. O rodapé é uma linha: **expandir à esquerda** (é leitura) e
  **agir à direita** (selo do plano, ✎, ×). O botão só existe quando alguma
  caixa foi mesmo cortada, medido com o cartão **recolhido** — aberto, nada está
  cortado e ele sumiria de quem acabou de usá-lo —, e o filtro de categoria do
  celular obriga a religá-lo, porque caixa escondida por `d-none` mede zero. O
  estado mora em `expandidos` (um `Set` na seção), nunca no DOM: a tela se
  repinta com o relógio da sala e o texto voltaria a ser cortado no meio da
  leitura. A altura é animada com o destino **medido** (`animarAltura`), com o
  `max-height` limpo no fim — mantê-lo prenderia o cartão numa altura fixa e
  esconderia o que crescesse depois — e respeitando `prefers-reduced-motion`.
  O selo do par é cortado em UMA linha por
  `line-clamp`, **nunca por `nowrap`**: com `nowrap` a largura mínima do selo
  vira o parágrafo inteiro, e essa mínima sobe pela coluna e pela fila até o
  `<main>` (item de flex) — a página inteira passava a rolar na horizontal no
  computador. O clamp mora num `<span>` de dentro porque o Chrome não aplica
  `-webkit-box` a um `<button>`, e o `white-space: normal` precisa ser declarado
  para desfazer o `.badge` do Bootstrap. Plano, decisões e o que falta:
  `docs/CRUZAMENTOS-SWOT.md`.
  O cruzamento **vira ação** pelo mesmo caminho do fator da SWOT (`acao_em`,
  `acao_por`, `desdobramento_id`; `POST /api/cruzamentos/{id}/plano-acao`), e a
  guarda contra ação órfã precisou de um caminho novo: como as FKs do par são
  CASCATA, apagar um fator leva junto o cruzamento que o cita — e se ele já
  virou ação, ela ficaria no plano sem origem. Por isso `Fatores::exigirSemAcao`
  olha também os cruzamentos dos fatores pedidos **e dos promovidos a partir
  deles**.
- **Excluir o que está amarrado: o aviso vem ANTES do clique.** O × fica
  **desabilitado** onde o servidor vai recusar (fator, cruzamento e ideia da
  Coleta que viraram ação), com o motivo e o que fazer no `title`, e sem o
  `data-excluir` pendurado. Quem decide continua sendo o servidor — isto é o
  aviso, não a guarda. Duas armadilhas medidas: a marcação **tem de sair da
  mesma consulta da recusa** (`Fatores::acoesQuePrendem`), senão erra no
  promovido e no cruzamento, que são os casos comuns; e o Bootstrap põe
  `pointer-events: none` em todo `.btn:disabled`, o que esconderia o `title` —
  `.btn[aria-disabled="true"]` devolve o ponteiro sem destravar o clique, que
  continua bloqueado pelo atributo `disabled`.
  O `confirm()` diz **o que sai junto, com números**, montado por
  `public/assets/js/vinculos.js`: `Vinculos.aviso()` separa o que **some** do que
  **continua existindo sem o vínculo** (o comentário some; o investimento sem
  projeto continua sendo um investimento), e `Vinculos.quantos()` devolve vazio
  no zero — sem isso a frase saía "Sai junto: .". Os números vêm de contagens
  agregadas nas listagens que a tela já busca, **nunca de uma chamada por
  cartão**. Uniformizou-se o **aviso**, não a regra: recusar, cascatear e soltar
  o vínculo continuam sendo respostas diferentes para relações diferentes.
- **Quiz — a sala do PROJETO** (`coleta_rodada.modo = 'QUIZ'`): a MESMA sala da
  tempestade — PIN, token, tetos, trava de força bruta — servindo a TODAS as
  análises. **Um PIN para o encontro inteiro**: o participante escaneia uma vez
  e o celular acompanha a tela que o condutor abre. Uma pergunta ativa por vez
  (`quiz_pergunta.situacao` é a única fonte da verdade; não existe coluna
  "pergunta ativa" na rodada).
  A pergunta tem **alvo polimórfico** (`quiz_pergunta.alvo_tipo`):
  `CASCATA` (célula driver×horizonte×eixo), `CENARIO` (ano), `FATOR` (ano +
  etapa + categoria), `CRUZAMENTO` (ano + o BLOCO do TOWS, guardado em
  `categoria`) e `LIVRE` (a tempestade dentro do roteiro). Colunas nulas
  por tipo — e por isso a unicidade é a coluna gerada `alvo_chave`, que junta
  todas elas: NULL nunca colide com NULL num UNIQUE comum, e a mesma célula
  entraria duas vezes no roteiro.
  **O alvo `CRUZAMENTO` é o único em que o celular ESCOLHE registros**, e não
  só escreve: a pessoa marca dois fatores da SWOT (um de cada lado do bloco) e
  escreve a estratégia do encontro. Foi decisão do cliente — a alternativa era
  a sala escrever a estratégia de um par montado pela condução, que reaproveita
  tudo e não mexe na rota pública. Como a escolhida faz a **única escrita sem
  login do sistema aceitar ids de registro**, três coisas passaram a valer:
  a regra do par mora em **`App\Services\Cruzamentos::parValidado`** e é a
  MESMA dos dois lados (com login e sem — duas escritas divergiriam, e a frouxa
  seria a exposta); o `planejamento_id` vem da RODADA, nunca do corpo; e o
  bloco derivado do par tem de ser o bloco PERGUNTADO, senão a pergunta "Forças
  × Oportunidades" aceitaria força com ameaça e o painel encheria de resposta
  fora do assunto. O par viaja em `coleta_item.fator_interno_id`/
  `fator_externo_id` (FK **SET NULL**: apagar um fator não pode apagar o que
  alguém escreveu na oficina), e as duas listas descem ao celular por
  `Cruzamentos::doQuadrante`, que devolve só id e descrição — a decisão do que
  expor numa tela sem login mora num lugar só.
  O que cada alvo SIGNIFICA (o lado da resposta, o limite de texto, o rótulo, o
  contexto que o celular lê) mora em **`App\Services\Quiz`** — cinco telas
  reescrevendo isso divergiriam na primeira análise nova.
  **O 🎤 da ETAPA INTEIRA** (2026-09-03, pedido do cliente): além do 🎤 de
  cada coluna, o cabeçalho do PESTEL, do Porter e da SWOT tem um 🎤 que abre a
  análise toda — a pergunta é FATOR com `categoria` **NULL** (o front manda
  `alvos: ['']`, que `Quiz::validarAlvos` lê como "toda a etapa"), e é o
  **celular que escolhe a categoria**, em cartões iguais aos do formulário do
  fator, lendo ao escolher a orientação do ⓘ daquela categoria. Quem diz se
  uma pergunta tem lados, e quais, é **`Quiz::ladosDe`** (`escolheCategoria`),
  nunca a tabela `LADOS` sozinha: nessa pergunta os lados são as categorias,
  cada uma com cor, dica e orientação. O celular recebe `escolhe_categoria`
  e **não marca nenhuma por padrão**; o servidor **recusa a resposta sem
  categoria** em vez de "cair na primeira" (a regra dos alvos de dois lados) —
  cair em "Político" mandaria a voz para um quadrante que ninguém escolheu. A
  categoria viaja em `coleta_item.tipo_resposta`, que por isso virou
  **VARCHAR(40)** (o ENUM cresceria a cada análise nova; a lista branca já era
  "derivada do alvo"). O painel do condutor é **uma grade só, em ordem de
  chegada, com a etiqueta do quadrante em cada voz** (`.selo-categoria-voz`;
  já foi uma coluna por categoria, e cinco colunas vazias comiam a faixa fixa —
  o cliente pediu a grade única no mesmo dia); o "Usar" abre o fator com a
  categoria marcada; a guarda de
  `FatorController::vincularSugestoes` aceita a voz dessa pergunta
  (`qp.categoria IS NULL`) para QUALQUER categoria da etapa — a escolha do
  celular é sugestão, o quadrante final é de quem conduz. O catálogo das
  categorias (`Quiz::CATALOGO_CATEGORIA`, servido em `/api/me` como
  `categorias`) é uma cópia do `Diag.CATEGORIAS_ETAPA`/`CORES_QUADRANTE`/
  `DICAS_QUADRANTE`, porque a tela do participante não carrega o `Diag`;
  `provasEtapaNaSala` compara as duas e fica vermelha na primeira divergência.
  **O interruptor "ⓘ O que considerar" SAIU** (2026-11-14, pedido do cliente:
  "remova essa parte da orientação de como preencher os campos abaixo"). Ele
  nasceu em 2026-09-22 porque o ⓘ de cada tópico abre um por vez e a escolha
  morre no desenho seguinte — a seção repinta ao trocar o ano, ao pesquisar e ao
  chegar voz da sala, então quem conduz abria os seis do PESTEL e os perdia no
  primeiro gesto. O botão da barra abria todos de uma vez e guardava a escolha
  no `localStorage`, sob `pe_orientacoes_abertas`. Saiu das **quatro** telas
  (Cenário, PESTEL, Porter e SWOT: deixar uma de fora seria inconsistência). O
  que ficou: o **ⓘ de cada título**, que abre só o próprio tópico, e o painel
  (`painelOrientacao`), que agora **nasce sempre fechado**. O que se perdeu, e
  foi escolha do cliente: o ⓘ de cada tópico volta a morrer no próximo desenho.
  A tela do celular (`participante.js`) tem a orientação própria, escolhida pelo
  participante, e não foi tocada.
  **A chave `pe_orientacoes_abertas` fica órfã no navegador de quem a gravou, e
  nada a lê — de propósito. Não reintroduza a leitura "para respeitar a
  preferência antiga".** Quem a tinha em `'1'` abriria todos os painéis a cada
  desenho da seção, sem botão para fechá-los de uma vez. Foi medido: contra o
  código anterior, a chave em `'1'` abre 6 de 6 painéis no PESTEL e 4 de 4 na
  SWOT ao carregar. A prova (`provasOrientacoes`) cobre as duas pontas — o botão
  não existe nas quatro telas (com o "Texto completo", que mora na mesma barra,
  de testemunha, para não passar à toa com a barra por desenhar) e a chave antiga
  não abre nada. **Ela RECARREGA a página** ao gravar a chave, e não é detalhe: o
  código antigo lia o `localStorage` uma vez e guardava em memória, então gravar
  com a página aberta não mudava nada e a prova passava contra o código que
  devia acusar — só se viu rodando-a contra o `diagnostico.js` original. E
  espera a seção **parar de se repintar** (`assentar`) antes de clicar: as seções
  não são destruídas ao navegar, então revisitar uma deixa o DOM velho na tela e
  a recarga o substitui ~40 ms depois do `esperar` voltar.
  **O interruptor "▾ Texto completo"** (2026-10-07, pedido do cliente) foi o
  irmão do "O que considerar" — que saiu, ver acima — e hoje é o único
  interruptor da barra. Nasceu do mesmo defeito, uma camada adiante: o "ver
  mais" de cada cartão abre um por vez e morria na mesma repintura — numa oficina de Porter, quem conduz abre os onze
  cartões para ler as evidências em voz alta e os perde ao trocar o ano.
  `Diag.interruptorTextoCompleto` + `ligarTextoCompleto`, preferência em
  `pe_texto_completo`, **separada** da das orientações de propósito: são duas
  leituras diferentes — "quero a instrução de preenchimento" e "quero o texto
  inteiro do que já foi escrito" — e quem conduz costuma querer uma sem a
  outra. O que faz a escolha atravessar o desenho novo é `ligarVerMais`: o
  cartão **nasce** no estado escolhido. Duas armadilhas ali: a medida do
  transbordo vem ANTES de aplicar a classe (com o texto já expandido,
  `scrollHeight` iguala `clientHeight`, o cartão pareceria caber e ficaria
  aberto SEM botão para fechar), e só o cartão que transborda recebe o estado —
  por isso a prova conta `.texto-fator[data-ver-mais]`, e não todos os textos,
  erro que a deixou vermelha na primeira rodada. Os dois interruptores ganharam
  junto o estado visível no CSS (`[aria-pressed="true"]` em verde): sem ele,
  ligado e desligado eram o mesmo botão cinza assim que o ponteiro saía, e quem
  chegava com a preferência já ligada não sabia que havia o que desligar.
  Prova em `provasTextoCompleto`, nas duas larguras.
  Regras que não podem ser afrouxadas, além das da tempestade: o teto de envios
  conta por **(pergunta, tipo)** dentro do INSERT, com `<=>` e não `=` (alvo sem
  lado grava `tipo_resposta` NULL, e o `=` devolveria NULL — o teto virava
  decoração justamente nas telas sem lado); o corpo declara o `pergunta_id` que
  o participante VIA e o servidor recusa com 409 se divergir da ativa (nunca
  grava "na ativa" às cegas); o lado é lista branca **derivada do alvo**, nunca
  um ENUM fixo; o limite de texto vem do alvo, **no servidor**.
  **A fase da ESTRELA** abre sozinha quando o condutor fecha o 🎤: sem pergunta
  ativa, o celular passa a votar nas respostas da **última pergunta fechada**
  (`Quiz::encerradaRecente`, ordenada por `aberta_em` como a `ativa()` — reabrir
  atualiza essa data). Com pergunta ativa não há estrela: responder é o
  trabalho, e a estrela dividiria a atenção de quem escreve. O teto é **por
  PERGUNTA** (`coleta_rodada.max_votos`, escolhido ao abrir a sessão, padrão 3)
  — o da tempestade conta por rodada e, num encontro de dez perguntas, acabaria
  na segunda. As rotas são `GET /api/publico/estrelas` e
  `POST /api/publico/estrela/{id}`, com as mesmas guardas das outras públicas
  (token registrado, `Content-Type` JSON, isenção de CSRF na lista **explícita**)
  e o teto **dentro do INSERT**. Quem decide qual pergunta está em votação é
  `perguntaComEstrela()`, uma fonte só para a leitura e a escrita: separadas, o
  celular mostraria uma pergunta e o toque gravaria em outra. O condutor vê a
  fase pelo selo **★ a sala está pontuando**, que vem de `estrelas_em` no
  `estado()` — sem ele, fechar o 🎤 pareceria "sala parada" justamente no
  momento de ler a sala.
  Com a pergunta tendo LADOS (a cascata, o cenário), o celular mostra as
  respostas em **blocos por lado** — todas as escolhas juntas, todas as
  renúncias juntas, com o selo virando título do bloco. Misturadas, obrigavam a
  ler o selo de cada ficha para saber de que lado ela era.
  O isolamento entre os ritos é **`coleta_item.origem`** (`TEMPESTADE`/`QUIZ`),
  nunca `pergunta_id` (FK SET NULL) e **nunca mais `tipo_resposta IS NULL`**:
  alvo sem lado responde com `tipo_resposta` nulo e vazaria para a fila da
  Coleta. `origem` filtra o `listar()` e o `exigirItem()` da Coleta, o
  `liderEquivalente()` do agrupamento automático e o vínculo de sugestões. As
  rotas públicas guardam o modo nos DOIS sentidos — `resposta()` recusa
  TEMPESTADE, `ideia()`/`votar()`/`paraVotar()` recusam QUIZ (sem o espelho,
  participante do quiz plantava ideia de 400 chars direto na fila de triagem).
  O `estado()` do quiz **omite o PIN para perfil LEITURA**, como
  `RodadaController::listar` — o PIN é credencial de escrita.
  **A sala TROCA DE RITO sem trocar de PIN**: com a tempestade aberta, o 🎤 de
  uma análise não a encerra — `Quiz::assumirTempestade` vira o `modo` da MESMA
  rodada para QUIZ (409/`ASSUMIR_TEMPESTADE`, código próprio porque essa tela
  não pede nome de encontro: a sala já tem um). Encerrar e abrir outra rodada
  criava um PIN novo e deixava todo mundo preso em "Esta rodada foi encerrada",
  sem aviso e sem caminho — o celular está amarrado ao PIN que escaneou. É
  seguro porque quem separa os dois ritos é `coleta_item.origem`, não a rodada:
  as ideias já enviadas continuam TEMPESTADE e seguem na Coleta, e os
  participantes continuam registrados com o mesmo token.
  **Uma sala aberta por planejamento**, e a colisão é PERGUNTA, não recusa:
  `Quiz::liberarSala` devolve 409 com o código **`SALA_ABERTA`** e o nome da
  tela em que ela ficou; com `confirmar_encerrar` no corpo, encerra a anterior e
  abre a nova **num pedido só** (dois deixariam uma janela sem sala nenhuma, e o
  segundo pode falhar depois de o primeiro ter encerrado). Sem a confirmação a
  recusa continua — encerrar calado derrubaria a discussão de outra pessoa por
  um clique distraído. `Json::erro` ganhou o terceiro parâmetro `codigo` para
  isso: mensagem é para ler, código é para decidir (casar por texto seria refém
  da redação).
  **Unificar respostas** é o gesto de CONSOLIDAR, e só com a pergunta **já
  fechada** (`POST /api/quiz/sugestao/{id}/unir`; `separar` desfaz): o condutor
  arrasta uma ficha sobre a outra e as duas viram um cartão só — o texto de
  cada uma vira uma LINHA dele, com o ↩ que a devolve ao lugar. Nada é apagado:
  o vínculo é o mesmo `coleta_item.agrupado_em_id` da tempestade, e cada linha
  guarda o próprio texto, autor, data e votos. O que a unificação acrescenta é
  a rastreabilidade — `unido_por`, `unido_em` e, principalmente, `unido_de_id`,
  o líder de ONDE a ficha veio, que é o que faz o desfazer devolver o grupo
  inteiro ao lugar de antes. Com a pergunta ATIVA o servidor recusa
  (409/`SALA_ABERTA`) e a tela nem desenha o arraste: unir enquanto a sala
  responde mexeria na lista embaixo de quem ainda está escrevendo. O contador
  do painel conta **cartões**, não linhas, e o "Usar" leva o texto de todas e
  amarra **todas** (`QuizSala.grupoDe`) — amarrar só o líder deixaria as
  absorvidas no painel, prometendo trabalho já feito.
  Sem pergunta ATIVA o `estado()` põe o foco na **última encerrada**: fechar o
  🎤 apagava o painel inteiro, e é exatamente aí que começa o trabalho de ler as
  estrelas, unir o parecido e transformar em registro.
  Vincular sugestão ao registro é **conjunto** (campo `sugestoes`, como
  `fatores`): muitas vozes com `destino_tipo` + situacao ACEITO (congela a
  edição do autor), UM texto redigido pelo condutor — **aceitar é ato de quem
  conduz**, em todos os alvos. A guarda do vínculo é o ALVO da pergunta (JOIN
  por `quiz_pergunta`), nunca a rodada: encontros diferentes podem ter
  perguntado o mesmo alvo e todas essas vozes valem.
  **O PIN e o QR moram numa aba só** — `Sala · PIN e QR code`, a ÚLTIMA do menu
  (`sala.js`): é a tela de PROJEÇÃO do encontro (QR e PIN grandes) e a casa do
  roteiro. **Os DOIS ritos projetam dali**: a tempestade (`modo` TEMPESTADE) e o
  encontro com roteiro (`modo` QUIZ) dividem o mesmo cartão de projeção
  (`cartaoProjecao`), porque a sala é uma só por planejamento e antes o PIN
  aparecia em telas diferentes conforme o rito — quem procurava "onde está o
  PIN" tinha de saber de antemão qual dos dois havia sido aberto. A Coleta ficou
  com uma linha de contexto e um atalho, sem PIN, sem QR e sem comando: comando
  em duas telas é sala em dois lugares. Junto do PIN vão **Copiar link** e
  **Compartilhar no WhatsApp** (`QuizSala.compartilhar`, um `wa.me` comum, sem
  SDK): nem toda sala tem telão nem todo participante consegue mirar o QR.
  A rodada da tempestade é buscada **sem filtro de ano** — ela pode ter nascido
  num ano diferente do seletor do diagnóstico, e filtrando por ano a aba dizia
  "nenhuma sessão" com a sala no ar. Ela tem **relógio próprio** (o de
  `QuizSala.armarRelogio` acompanha a sessão de roteiro e sai fora quando não há
  uma) e, com a tempestade no ar, o `aoBater` do quiz não repinta: o estado dele
  é "sem sessão" e apagaria o PIN do telão.
  **A pergunta da tempestade é da condução, não do cadastro**: o ✎ ao lado dela
  (`POST /api/rodadas/{id}/pergunta`, só com a rodada ABERTA e só para quem edita
  o planejamento) reescreve o `tema`, que chega ao celular na batida seguinte —
  ideias e votos já enviados ficam onde estão. Encerrar a rodada só para
  reformular jogaria fora PIN, participantes e o que já foi coletado. O campo é
  **`QuizSala.campoPergunta`**, um só para o formulário que abre e o que edita, e
  é `textarea` de propósito: é o campo de composição do sistema, o que traz o
  botão de ditado (`Modal.botaoDitar`) e cresce com o texto — numa linha só, a
  pergunta ditada saía da vista no meio da frase.
  As análises ficam com duas coisas: o **selo** (`QuizSala.selo`), uma
  linha dizendo onde a sala está — e ela fala mesmo quando está LONGE, com
  atalho ("a sala está em Porter · Rivalidade"), porque o silêncio seria lido
  como "não tem sala aberta", que é justamente quando alguém abre uma segunda —
  e o **painel de sugestões**, que não é sujeira: é onde a voz vira fator.
  **A sala muda quando o condutor ESCOLHE, nunca por navegar** (a regra
  "Navegar ≠ ativar" continua valendo, e pelo mesmo motivo: abrir a SWOT só para
  conferir um fator não pode interromper a discussão de Porter). O gesto é o
  **🎤 de cada categoria/lado/cartão** → `POST /api/quiz/tela`, um alvo por vez.
  Três guardas dessa rota: já sendo a ativa **não faz nada** (reativar zeraria o
  cronômetro da pergunta, e o 🎤 é tocado duas vezes sem querer o tempo todo);
  sem sala aberta responde 409/**`SEM_SALA`** para a tela perguntar antes (sessão
  que nasce sozinha é sessão sem nome, que ninguém sabe que abriu); e o 🎤 da
  categoria que já está na sala **é o interruptor dela**: tocar de novo
  **fecha** a pergunta (`POST /api/quiz/pergunta/{id}/encerrar`) e a sala para
  de receber respostas ali mesmo, sem passar pela aba Sala — tocar mais uma vez
  reabre, com as vozes que já tinha. Aceso ele fica vermelho ao encostar o mouse
  (verde = a sala está aqui; vermelho = vou fechar) e **fechar pede confirmação,
  sempre**: o 🎤 é tocado duas vezes sem querer o tempo todo, e a segunda tocada
  não pode calar a sala no meio da oficina. Quem fecha guarda a pergunta em
  `perguntaFoco`, senão o painel de vozes se esvazia junto com o fechamento.
  O painel de vozes tem o **mesmo interruptor em botão**: no lugar do "Reabrir
  para a sala" aparece **"Fechar para a sala"** quando a pergunta está ativa —
  mesmo `data-mic-fechar`, mesma confirmação, mesmo pedido.
  Lições da revisão adversarial desta fase: **o servidor nunca fabrica a
  confirmação do usuário** — o `abrir_sala` do 🎤 inventava `confirmar_encerrar`
  e derrubava a sala de outra pessoa entre o SELECT (fora da trava) e o
  `GET_LOCK`; **na edição, etapa e ano saem da LINHA, nunca do corpo** (são a
  identidade do registro, não campos do formulário: aceitá-los do corpo gravava
  categoria de PESTEL numa linha SWOT, e o fator sumia das duas telas);
  **vínculo é um UPDATE só, com teto e com a categoria na guarda**; **`ano` nulo
  recusa o vínculo** em vez de falhar calado (o "solta quem saiu" não depende do
  ano e desamarraria o que já estava); e **quem toca o 🎤 tem o foco devolvido
  ao padrão** — sem isso o painel ficava preso na pergunta EXAMINADA e o condutor
  lia vozes velhas enquanto a sala respondia outra coisa.
  O selo só diz "na sala" quando **a seção E o contexto** batem: o ano do
  diagnóstico é um seletor à parte, e "na sala" com a tela num ano e a sala em
  outro deixava o condutor sem painel, sem 🎤 aceso e sem atalho.
  A batida do polling **sai cedo quando a seção não é mais a ativa**: o relógio
  só confere `d-none` no começo, e `recarregarSecaoAtiva` recarregaria a tela de
  agora. E a assinatura é **semeada ao pintar**, senão a primeira batida repinta
  de graça — na aba Sala isso regenerava o SVG do QR, uma piscada no telão.
  A pergunta que a sala lê vem de `Quiz::PERGUNTA_CATEGORIA`, uma por categoria:
  montá-la do rótulo dava "Quais político você vê para 2026?" — as categorias do
  PESTEL são adjetivos, e pergunta torta é resposta torta.
  As vozes aparecem em **grade** (`.grade-sugestoes`), não em pilha: resposta de
  oficina tem duas ou três palavras, e uma ficha por linha na largura da página
  gastava metade da tela com cinco respostas. A grade nasce com **duas fileiras
  de fichas** e o resto rola por dentro — ou o condutor **arrasta o canto**
  (`resize: vertical`) até a altura que quiser; o painel ainda **recolhe**
  (`quizUi.painelRecolhido`), porque numa oficina cheia ele empurraria as
  colunas da análise para fora da tela. Fileira é medida de layout: quem calcula
  as duas é `QuizSala.ligarVozes`, **depois de pintar** (com o elemento
  escondido toda altura vale zero), e a altura escolhida no arraste mora no DONO
  (`quizUi.alturaGrade`) — no DOM, a batida seguinte do polling a devolveria ao
  padrão no meio de uma leitura. O `pointerup` que a guarda compara com
  `alturaPadrao`: clique comum dentro da grade também solta o ponteiro ali e
  congelaria a altura sem ninguém ter pedido.
  A ficha mostra **três linhas** e rola por dentro; o **👁** do rodapé abre a
  resposta inteira e só existe na ficha que não coube (medida, não palpite) —
  numa resposta de duas palavras ele seria ruído. Ele vem antes do
  `podeEditar()`: ler a resposta é direito de quem só acompanha também.
  A ficha é uma só (`QuizSala.fichas`), usada pelas
  três telas: escrita em cada uma, este layout divergiria na primeira mudança.
  **O "Usar" tem duas leituras, conforme o que o rito faz com a voz**, e a
  ficha as distingue pela opção `marcar`:
  - onde cada voz vira **um registro próprio** (um fator, um item de cenário),
    ela **SAI do painel** — o lugar dela passa a ser o quadrante de destino, e
    mantê-la ali com um ✓ fazia a fila de trabalho crescer com o que já foi
    feito (o contador vira "abertas de total");
  - onde **muitas vozes viram um texto só** (a síntese da célula da cascata),
    ela **FICA onde está**, marcada de verde, e o "Usar" é um **interruptor**
    (`Usar` ↔ `Usado ✓`). Tirá-la da grade escondia justamente o que compõe a
    síntese, e desmarcar ficava sem onde ser clicado. O estado é do **cartão
    inteiro** — marcada uma resposta unida, o bloco está marcado — e o contador
    **não muda** ao marcar (`contarCartoes(…, {marcar:true})`), senão marcar
    prometia trabalho a menos do que a coluna mostra.
  Nesse segundo caso, marcar **não salva nada**: a intenção mora em
  `SecaoCascata.usoQuiz[perguntaId] = {mais, menos}` (o que foi marcado e o que
  foi desmarcado agora) sobre a verdade do servidor (`vinculada`), e `comUso()`
  é a **única** fonte do verde e do texto composto — duas leituras separadas
  divergiriam no primeiro clique. Guardar só uma lista pronta faria a marca de
  outro condutor, chegando pelo polling, sumir da tela. O compromisso acontece
  UMA vez, ao salvar a célula ("Redigir com os marcados"): o texto de cada lado
  chega **composto na ordem dos cartões da coluna** — nunca na ordem dos
  cliques, que embaralharia a frase a cada desmarcar/remarcar — e é editável,
  porque a voz da sala é matéria-prima e a redação final é do condutor. O texto
  guardado só é recomposto enquanto ainda for o composto automaticamente
  (comparação com a composição do que está **vinculado**); reescrito à mão, ele
  é de quem escreveu e trocá-lo exige confirmação. Só o lado da pergunta EM
  FOCO é composto: com o painel na síntese, editar o cartão de um eixo não pode
  reescrever o texto nem os vínculos dele.
  **A célula não mostra pílula de voz** (as antigas "E ×"/"R ×"): ela publica o
  TEXTO, e o rastro de uso é o cartão verde no painel. Duas siglas com um ✕ cada
  empilhavam-se debaixo da síntese sem dizer nada legível, e o ✕ escondia uma
  ação destrutiva (desvincular) num lugar de leitura. O texto composto vai um
  cartão por linha e por isso a célula usa `.texto-celula` (`white-space:
  pre-line`) — sem ele as contribuições se emendam numa frase só no HTML.
  Quando o destino é apagado sem ser descartado (hoje, só a reclassificação da
  ideia da tempestade), a voz **volta sozinha e JÁ REDIGIDA**: `Quiz::guardarRedacao` guarda o
  texto do registro no vínculo (a cada salvamento, não só ao amarrar — senão a
  edição seguinte deixaria a redação velha; na cascata, por LADO, porque a
  célula tem dois textos) e `Quiz::soltarVozes` **promove** esse
  `texto_tratado` a `texto`, limpando-o. Deixá-lo por cima do original criaria
  duas verdades, e a correção do participante pelo celular escreve em `texto` e
  ficaria invisível.
  Selo de origem (`Coleta · Fulano`, `🎤 N`) mora **dentro da faixa dos botões**
  do cartão, nunca numa linha própria: cada um numa linha custava duas linhas
  por cartão, e um cartão de três palavras ficava com a altura de um parágrafo.
  No front, as peças (`selo`, `microfone`, `roteiro`, `perguntar`, `fichas`,
  `cabecalhoPainel`) são o componente compartilhado
  **`public/assets/js/quiz.js`** (`QuizSala`), que não
  guarda estado: quem guarda é a seção dona (`plan`, `quiz`, `perguntaFoco`,
  `quizUi`, `secaoId`, `aoNavegar`, `aoBater`). PESTEL/Porter/SWOT nascem de
  `secaoEtapa()` justamente por isso — as três coexistem no DOM (navegar só põe
  `d-none`) e um estado compartilhado faria o polling de uma repintar a outra. `Modal.abrir`
  ganhou `enviar` para o 409 virar confirmação em vez de erro morto no modal.
  Armadilhas já pagas: o rádio focado do par de lados NÃO conta como
  "digitando" (congelava o polling); o rascunho atravessa redesenhos por
  `rascunhoPendente`; o 409 de pergunta trocada rebusca e redesenha com o
  rascunho (senão vira beco); o ditado dispara `input` manualmente para o
  contador; o polling do condutor rebusca os dados da tela junto com o estado,
  senão o modal reenviava conjunto velho de vínculos; e `ladoAtual()` valida o
  lado contra a pergunta ATUAL — a sala troca de análise e o lado guardado pode
  não existir no alvo novo. Toda tela que resolve "a pergunta é minha?" precisa
  conferir o `alvo_tipo` **antes** dos ids: pergunta de cenário tem
  `driver_id`/`horizonte_id` nulos e casaria com qualquer célula.
  Mais três lições da revisão adversarial: **"qual é a pergunta ativa" tem uma
  fonte só** (`Quiz::ativa`) e ativar é **um UPDATE só** — dois critérios
  faziam o condutor ver uma pergunta e a sala responder outra; **lista vinda do
  corpo é medida antes de tocar o banco** (`alvos` com 50 mil elementos = um
  SELECT cada, e `php -S` é single-threaded: doze segundos de servidor travado
  por um pedido que ia falhar de qualquer jeito); e **excluir um item de
  cenário, um fator ou um cruzamento apaga as vozes do quiz de vez** por
  `Quiz::excluirVozes` (a ideia da tempestade volta a SELECIONADO, na matriz da
  Coleta). Até 2026-09-02 a voz voltava a NOVO e reaparecia no painel como
  sugestão nova depois de o condutor excluir o registro — o cliente viu isso
  numa voz que atravessou do Cenário para a SWOT e pediu a exclusão definitiva;
  `soltarVozes` (voz volta a NOVO, redigida) ficou só para a reclassificação
  da ideia, em que o conteúdo continua noutra análise. O encerra-e-abre é serializado por
  `GET_LOCK` por planejamento: era check-then-act, e dois condutores passavam
  os dois — o segundo encerrando a sala que o primeiro acabou de abrir.
  Plano e decisões: `docs/CASCATA-QUIZ-COLABORATIVO.md`.
- **Questionário prévio da tempestade** (2026-09-03, pedido do cliente): a
  rodada de tempestade pode nascer com **perguntas em ordem**, respondidas
  pelo celular ANTES do encontro (QR ou link do WhatsApp) — o encontro começa
  com as respostas na mesa. Só a tempestade tem isso; as análises (PESTEL,
  Porter, SWOT, Cenário) continuam ao vivo, pelo 🎤. As perguntas são linhas
  **LIVRE de `quiz_pergunta`** na própria rodada, com `ordem` e todas
  `ATIVA` ao mesmo tempo (`Quiz::perguntasDaTempestade`,
  `gravarPerguntasLivres`); a ideia aponta para a pergunta em
  `coleta_item.pergunta_id`, e o **teto `max_ideias` vale POR PERGUNTA**
  (`<=>` no INSERT: sem questionário a pergunta é NULL). Regras do cliente:
  as fichas numeradas deixam escolher qual pergunta responder; "Pular" passa
  sem responder; **atingido o teto, o celular passa sozinho à próxima**; a
  pergunta em que parou fica no `localStorage` por PIN; depois da última, o
  resumo. A rodada tem **`prazo`** e fecha sozinha ao passar dele
  (`Quiz::fecharVencidas`, chamado em toda leitura pública e na lista do
  condutor — não há cron) ou quando o condutor encerra. Perguntas novas só
  entram ao FIM (`POST /api/rodadas/{id}/perguntas`): reordenar trocaria a
  "pergunta 2" que alguém já respondeu. Na Coleta, a ideia leva a etiqueta
  `P2` e o painel da rodada tem o filtro por pergunta; a votação por ★ vem em
  blocos por pergunta. Só conta quem entrou — sem lista de convidados.
  **As ★ do questionário não esperam o condutor** (2026-09-04): com
  questionário, `paraVotar`/`votar` ficam liberados enquanto a rodada está
  aberta (`PublicoController::estrelasLiberadas`), o resumo depois de
  "Concluir" lista as respostas de todos por pergunta com a ★, e o **teto
  `max_votos` conta POR PERGUNTA** (`<=>` no INSERT, como o de ideias). A
  resposta traz `votacao` (a chave da sala, que segue mandando no campo de
  escrever) e `estrelas` separadas — no questionário elas divergem. Sem
  questionário nada mudou: ★ só com a sala fechada. Na Coleta, a **fila vem
  em blocos por pergunta** (a pergunta em cima, as respostas embaixo —
  `SecaoColeta.blocosPorPergunta`; ideia sem pergunta cai num bloco final),
  a bancada abre pela pergunta que a ideia respondeu, e a matriz não repete
  o texto em foco. Provas: funcional 8c e `provasQuestionarioTempestade`.
  **De quem é a resposta, DENTRO da ficha** (2026-09-05, pedido do cliente):
  `SecaoColeta.autorDaFicha` põe o nome na ficha da fila, no título da caixa
  agrupada e em cada palavra dentro dela (`.fn-autor`). O nome já vinha na
  listagem (`COALESCE(a.nome, ci.autor_nome, 'Participante') AS autor`) e já
  era desenhado na bancada, no painel da sala e nos cartões — **na fila ele
  existia só no `title`**, que é dica de MOUSE: no celular, que é onde a fila
  em blocos é lida com a sala em volta, não existe. Quem conduzia tocava em
  cada resposta para descobrir o autor na bancada. Regra do cliente: "o nome
  só serve para identificar de quem é a ideia". O genérico `'Participante'`
  (registro perdido) e a ideia lançada por dentro do sistema **não** repetem
  nome — seria ruído em toda ficha. A cor é própria e não `opacity`: a ficha
  selecionada fica verde, e cinza transparente sobre ela some. Nada mudou no
  celular do participante: **nenhuma rota pública devolve `autor_nome`**, e
  `paraVotar` desce só id, texto, pergunta e `votei` — entre participantes
  ninguém vê o nome de ninguém, e isso não deve regredir.
  **Excluir pergunta** (2026-09-04, pedido do cliente): o × de cada pergunta
  na lista da Sala (`POST /api/rodadas/{id}/perguntas/{pid}/excluir`,
  `RodadaController::excluirPergunta`; só rodada ABERTA, só o rito da
  tempestade). Sem resposta, sai com o `confirm` de sempre. Com resposta, é
  um **modal do sistema** com o destino delas em `ideias`: `manter` (ficam
  na Coleta sem pergunta, no bloco final da fila, e somem do celular) ou
  `apagar` (saem com as estrelas, pelo CASCADE dos votos); "manter" nasce
  marcada. **Sem a chave, o servidor recusa com 409/`PERGUNTA_RESPONDIDA`**:
  a tela decide pelo número que tem, e ele envelhece (o celular escreve a
  qualquer hora) — a recusa é o que impede uma tela desatualizada de apagar
  resposta que ninguém viu, e ao recebê-la a Sala abre o modal em vez de
  mostrar erro. `apagar` é recusado quando alguma resposta já virou registro
  (fator, cenário, ação): o vínculo se desfaz pela Coleta, uma a uma. As que
  ficam são **renumeradas** (`Quiz::renumerarPerguntasLivres`): o celular
  conta por posição ("2 de 3") e a Coleta pela `ordem` (`P2`), e com buraco
  as duas chamariam a mesma pergunta por números diferentes — a resposta
  segue presa ao `pergunta_id`, é só o rótulo que anda, então a regra de
  "pergunta nova só no fim" não é ferida. No celular,
  `Participante.seguirPerguntaVista` segue a pergunta pelo **id** entre um
  desenho e outro (a posição guardada apontaria para a vizinha depois da
  exclusão, e a pessoa leria uma pergunta e responderia outra); sumindo a
  própria, fica a posição com o aviso do porquê. Navegação explícita zera a
  referência (`irParaPergunta`). Provas: funcional 8c (as recusas, o
  `manter`, o `apagar`, a renumeração e a rodada encerrada) e o fim de
  `provasQuestionarioTempestade` (o ×, o confirm, o modal e o celular que
  segue para a próxima).
  **Corrigir o texto da pergunta** (2026-09-05, pedido do cliente): o ✎ ao
  lado do × (`POST /api/rodadas/{id}/perguntas/{pid}/editar`,
  `RodadaController::editarPergunta`; mesmas guardas do ×). O erro de
  digitação aparece com o QR já circulando, e encerrar a rodada para
  reformular jogaria fora PIN, participantes e respostas. **As respostas
  FICAM, sempre** — decisão do cliente contra a alternativa de deixar
  escolher o destino delas: editar é corrigir a REDAÇÃO, não trocar a
  pergunta por outra; quem quer perguntar outra coisa exclui pelo × (que
  decide o destino) e acrescenta no fim. Por isso o método **não toca em
  `coleta_item`**, e a `ordem` também não muda (renumerar trocaria a
  "pergunta 2" de quem já respondeu). Respondida, o modal **avisa** quantas
  respostas já chegaram e de quantas pessoas — o aviso é o que separa este
  gesto do ×. Texto repetido é recusado com mensagem, não com erro de banco:
  o enunciado entra na chave única da rodada (`uk_pergunta_alvo`, MD5 do
  texto para LIVRE), e sem a guarda o condutor levaria um 500. Quem está com
  a pergunta aberta no celular vê o texto novo no desenho seguinte sem
  perder o que digitou — `seguirPerguntaVista` acompanha pelo ID, não pelo
  texto. Provas: funcional 8c (+8) e `provasQuestionarioTempestade` (+3).
- **Tempestade de ideias**: rodada com PIN de 6 dígitos (`coleta_rodada`), tela
  do participante em `/entrar/{pin}` — **as únicas rotas de escrita sem
  autenticação do sistema**. Regras que não podem ser afrouxadas: o token do
  participante é registrado em `coleta_participante` (sem isso seria
  auto-emitido); o nome vem do registro, nunca do corpo; tetos de ideias e
  votos vão **dentro do INSERT** (`INSERT ... SELECT ... WHERE (SELECT COUNT
  ...) < max`), senão dois envios simultâneos furam a contagem; PIN errado
  conta contra a origem em `coleta_tentativa`; exige `Content-Type` JSON, o
  que obriga preflight e impede escrita cross-site; `/entrar` e
  `/api/publico/*` **não iniciam sessão**. A isenção de CSRF é lista
  explícita, nunca prefixo.
  A tela ao vivo usa **consulta periódica**, nunca SSE: `php -S` é
  single-threaded e uma conexão presa trava a oficina inteira. O polling
  **nunca redesenha com um campo em foco ou com texto digitado** — nas duas
  telas. Redesenhar tira o foco e, no celular, isso **fecha o teclado no meio
  da frase**: o participante não consegue escrever.
  Em "suas sugestões", a ficha do participante **flutua** o selo do lado e o
  ✎ (`float-start`/`float-end`): a frase começa ao lado do selo e as linhas
  seguintes ocupam a largura toda. Ao lado do texto em coluna (o que era), o
  selo comia um terço da tela do celular e uma resposta de quatro linhas descia
  em sete. A **listra da borda segue o lado** — `.ideia-minha.lado-success`
  (verde, primeiro lado) e `.lado-danger` (vermelho, segundo) —, os mesmos do
  par de botões: tudo verde obrigava a ler o selo para saber de que lado era
  cada uma, e o selo é justamente o que se quer parar de ler.
  **A sala tem duas fases, e a chave é uma só** (`coleta_rodada.votacao`):
  *aberta · recolhendo ideias* e *fechada · escolhendo com ★*. Fechar a sala
  tira o campo de escrever do celular de todo mundo e põe no lugar a lista do
  encontro para cada pessoa eleger as mais importantes — as **suas próprias vêm
  marcadas** ("sua", via `minha` em `paraVotar()`, com `<=>` porque a ideia
  cadastrada pela condução tem token NULL). O botão mora no painel da **Coleta**
  (é onde quem conduz está, vendo a nuvem) e também na aba Sala, com o MESMO par
  de rótulos nos dois: "Fechar a sala" / "Reabrir a sala". Ele só aparece **com
  alguém conectado** (`participantes > 0`), como o ✎ da pergunta: sem sala não há
  fase para trocar. No corpo da requisição a fase continua sendo `votacao`
  (`abrir: true` = abre as ★ = fecha a sala) — o rótulo fala do gesto, a rodada
  guarda o estado.
  Fechada, o servidor **recusa escrita** (`exigirSalaRecolhendo` em `ideia()` e
  `editarIdeia()`): sem isso um celular que ainda não bateu o polling seguia
  gravando ideia com a sala inteira já votando. A recusa repete a condição da
  tela — **fechada com a lista vazia não é fase nenhuma**: sem nada para votar o
  celular volta a recolher (senão seria um beco: não dá para escrever nem para
  votar), e recusar ali transformaria o contorno em erro na cara de quem digita.
  O polling da Coleta compara também o **retrato da rodada** (fase, pergunta,
  participantes): só as ideias no retrato deixavam o painel do outro condutor
  dizendo "sala aberta" com a sala já fechada.
  Vozes iguais são agrupadas na nuvem e tratadas **em grupo**: N ideias
  apontam para UM destino. Por isso `FatorController`/`CenarioController`
  fazem o JOIN pelo `MIN(id)` — juntar direto multiplicaria o card.
  O grupo é `coleta_item.agrupado_em_id` (o líder), e serve tanto ao
  automático — texto equivalente já chega apontando para o líder, via
  `PublicoController::normalizar()`, que usa tabela e **não** `Normalizer`
  (a extensão `intl` não está na imagem) — quanto ao manual, arrastando uma
  ficha sobre a outra. O arraste usa eventos de ponteiro (a API de arrastar do
  HTML não existe no toque) com os listeners no `document`, porque a ficha se
  move no DOM durante o gesto. Expandir o grupo é sempre server-side: a lista
  nunca vem do cliente.
  **Fluxo GTD da condução** (capturar → esclarecer → organizar): a bancada é só
  editor (texto, dividir, desagrupar, tratar depois, excluir) — e o campo de
  texto dela **acompanha o conteúdo** (2026-09-18, pedido do cliente):
  `SecaoColeta.ligarCampoBancada` chama `Modal.crescerTextarea` no desenho e a
  cada tecla. Ele nascia com `rows="3"` fixo e escondia o fim da resposta atrás
  da rolagem justamente na tela onde se LÊ a ideia inteira antes de tratá-la.
  A conta é a **do modal, não uma segunda** — duas divergiriam na primeira
  correção de uma delas; sem `maxLinhas` declarado o campo sobe até 60% da tela
  e só ali rola, e o teto de 400 caracteres mantém isso longe. Prova em
  `provasQuestionarioTempestade`, e ela **devolve o campo ao texto original no
  fim**: com valor alterado o polling para de repintar a seção
  (`ligarRelogio`), e as provas seguintes olhariam uma tela congelada.
  A prioridade é
  decidida **arrastando o cartão da fila até o quadrante**, que já define impacto
  e esforço — sem popup nem tela intermediária. Reclassificar é arrastar entre
  quadrantes. Regras do arraste: o **quadrante tem precedência** sobre a ficha na
  resolução do alvo (soltar sobre uma pílula dentro do quadrante classifica,
  nunca agrupa — agrupar é coisa da fila); soltar no mesmo quadrante **não**
  desfaz; e todo gesto iniciado numa ficha **engole o clique seguinte**
  (`gestoEmFicha`), senão um arraste curto vira toque no quadrante e reposiciona
  sozinho. **O quadrante onde a ideia já está nunca é alvo**: sai sem
  `data-quadrante`, sem `clicavel`, e o arraste também o ignora — tocar no
  quadrante realçado é o gesto de confirmar a posição, e enquanto ele
  desclassificava a ideia sumia da matriz sem ninguém pedir. Tirar da matriz é
  só o "Remover do quadrante" (`priorizar` com `limpar`), que pergunta antes.
  No celular há **auto-scroll** perto das bordas, com o alvo
  recalculado a cada quadro. O painel do QR recolhe depois que a sala entrou, e
  "Tratar depois" (`adiado = 1`) fica anexado à fila, recolhido.
  Na nuvem, ideia sozinha é uma ficha; grupo vira uma **caixa** (`.grupo-caixa`)
  **compacta**: só o título, e a contagem do rodapé é o botão que revela as
  palavras (`caixaAberta`, uma por vez). Tocar na caixa leva o grupo à bancada —
  a tratativa é sempre da caixa inteira, e o texto salvo é o **título** dela. A
  caixa arrasta e é alvo de arraste como a ficha (`touch-action: none` nela e nos
  filhos; `manipulation` nos botões). Cada palavra tem um ✕ que a tira só dela do
  grupo (`removerDoGrupo`, rota `/api/coleta/{id}/remover-grupo`) — juntou por
  engano, tira uma sem desfazer o resto; se sai o líder, o próximo é promovido, e
  quem sai **volta ao próprio texto** (o `texto_tratado` é o título da mãe). O ✕
  para propagação (não seleciona nem arrasta a caixa).
- **Coleta de Ideias** é o passo 0 do diagnóstico: ideia crua → triagem item a
  item → item de cenário, fator **ou plano de ação** (ou descarte com motivo,
  visível ao autor). `coleta_item.destino_tipo` é ENUM
  `CENARIO`/`FATOR`/`ACAO`. Com rodada aberta o destino é escolhido no **menu da
  pílula** na matriz (`MENU_DESTINOS`: Cenário · Framework SWOT/PESTEL/Porter ·
  Resultados Plano de ação); a fila antiga usa `DESTINOS_TRIAGEM`. O registro
  criado herda o `ano` da **ideia**, nunca o do seletor da tela.
  O vínculo vale nos dois sentidos (selo “Coleta · Fulano” no card do
  diagnóstico, “Virou fator ↗” na ideia); apagar o destino limpa
  `destino_tipo`/`destino_id` em vez de deixar link quebrado.
  **A ideia encaminhada não some**: continua na matriz com a etiqueta do destino
  (`rotuloDestino()`), e por isso `listar()` faz `LEFT JOIN fator` para trazer a
  **etapa** — `destino_tipo` só diz `FATOR`, não se virou SWOT, PESTEL ou Porter.
  Consequência que já causou três defeitos: **guardas escritas quando `ACEITO`
  significava “fora de vista” precisam ser revisitadas**. Hoje `priorizar()` e
  `complementar()` aceitam `ACEITO` (o complementar **propaga o texto** para o
  fator/item de cenário, senão os dois divergem), e `grupo()` inclui `ACEITO`;
  `dividir()` e `descartar()` recusam de propósito.
  Saídas da encaminhada, todas explícitas: mover de quadrante (só a posição),
  **desmarcar o destino** (`reabrir` apaga o registro no diagnóstico e a ideia
  fica no quadrante), **remover do quadrante** (volta à fila **com a etiqueta**;
  pergunta se deve sair também da análise) e **excluir**. `reabrir()` e
  `excluir()` valem para o **grupo inteiro** e recusam ideia que já virou ação em
  projeto — desfazer ali deixaria a ação órfã. O `excluir()` apaga junto o fator
  (com os promovidos a partir dele) ou o item de cenário, e solta
  `dividido_de_id`/`agrupado_em_id`, que **não têm chave estrangeira**.
  Na fila de "Aguardando plano de ação", o **selo de origem e o botão são um
  bloco só**, encostado à direita (`.acoes-pendencia`, com `ms-auto`): soltos,
  eles quebravam em lugares diferentes conforme o tamanho de cada pendência. A
  linha é `flex-wrap flex-sm-nowrap` — num flex que quebra, **o navegador quebra
  a linha antes de encolher o item**, então com `flex-wrap` no computador um
  texto longo empurrava o grupo para baixo mesmo sobrando espaço depois de ele
  se acomodar em duas linhas. No celular a quebra continua ligada (os dois não
  cabem em 390px) e o `ms-auto` mantém o grupo à direita, porque margem
  automática vale por LINHA.
  Ideia cadastrada **manualmente** enquanto uma tempestade está aberta herda o
  `rodada_id` da rodada aberta (validado no back-end) e cai na nuvem, em vez de
  sumir. Listagens que juntam ideias da tempestade (autor_id NULL) usam
  `LEFT JOIN`/`COALESCE`, nunca `INNER JOIN` — senão o card some (ex.:
  `aguardandoAcao()`).
  O encaminhamento usa **reserva atômica** (`Database::afetadas()` num UPDATE
  com a condição no WHERE) em vez de transação — o repositório não usa
  `beginTransaction` e `Json::erro()` encerra a execução.
  **A exclusividade da reserva vem de a SITUAÇÃO mudar** (`NOVO`/`SELECIONADO`
  → `ACEITO`), e mexer nisso já custou caro: aceitar `ACEITO` no `reservar()`
  abriu uma corrida real — `destino_id` só é gravado no FIM do `encaminhar()`,
  então na janela entre a reserva e essa gravação um segundo pedido casava com
  o mesmo WHERE, e um duplo clique do condutor criava DOIS fatores, um deles
  sem vínculo nenhum com a Coleta (nem "Desmarcar" nem excluir a ideia o
  alcançavam). Quem está aceito **sem registro criado** — parado em "Plano de
  ação", ou órfão de um fator excluído — é destravado antes, por `liberar()`,
  que é exclusivo de propósito: exige `destino_tipo` declarado **ou**
  `triado_em` de mais de um minuto, de modo que nunca alcança uma reserva em
  voo. Qualquer mudança aqui precisa de teste de concorrência de verdade.
  Escrita passa por `Auth::exigirRespostaColeta()` / `exigirTriagemColeta()`:
  existem para a regra do brainstorm poder mudar sem afrouxar a autorização
  geral. Eles **autorizam** (via `exigirEdicaoPlanejamento`) e **devolvem o
  usuário logado** — o controller grava `autor_id`/`triado_por` com esse id.
  Cuidado: `exigirEdicaoPlanejamento`/`exigirAcessoPlanejamento` retornam a
  linha do **planejamento**, não o usuário; usar esse retorno como `$u` gravava
  o id do plano em `autor_id` e estourava a FK para `usuario` (coincidia só
  quando os ids batiam). Quem precisa do usuário chama `Auth::exigirLogin()`
  além da autorização (como `DiarioController`/`RelatorioController`).
  - **Destino “Plano de ação” (`ACAO`)**: a ideia não vira fator nem cenário; o
    `encaminhar()` grava `destino_tipo='ACAO'` com `destino_id` NULL e a ideia
    fica **aguardando alocação**. `GET /api/coleta/aguardando-acao` lista as
    ideias `destino_tipo='ACAO' AND destino_id IS NULL AND situacao='ACEITO'`,
    exibidas num card na seção **Projetos** (“Ideias aguardando plano de ação”).
    Converter (`ProjetoController::salvarDesdobramento`) exige um destino de três
    níveis — **projeto → iniciativa → ação** — e pode **criar projeto e/ou
    iniciativa na hora** (`criarProjetoRapido`/`criarIniciativaRapida`); ao criar
    a ação o `destino_id` recebe o id e a ideia sai da fila. **Validar a ação
    primeiro**: sem transação (e com `Json::erro()` encerrando a execução), criar
    projeto/iniciativa antes de validar os campos da ação deixa os dois órfãos a
    cada tentativa inválida — toda a validação/cálculo da ação roda antes de
    qualquer INSERT de projeto ou iniciativa.
    Na tela (`modalConverterAcao`), a escolha é uma **pergunta explícita** —
    “Onde esta ideia vira ação?”, com *Iniciativa que já existe · Nova
    iniciativa · Projeto novo* — e cada caminho abre só os campos dele. Um
    seletor único misturando os três (como era) escondia as duas decisões e
    fazia um mesmo campo “nome” servir ora ao projeto, ora à iniciativa, ora a
    nada. Só entram os caminhos possíveis (sem projeto cadastrado, sobra
    “Projeto novo”), a iniciativa existente viaja junto com o projeto dela na
    mesma opção (`pid:iid`) — o servidor recusa par de projetos diferentes — e o
    **ano do projeto novo é campo**: herdado calado da ideia, um ano fora dos
    horizontes matava o salvamento sem oferecer correção.
  - **Reclassificar** (duplo clique num item já triado, na análise de origem):
    `Diag.reclassificar()` **não** apaga nada — só navega de volta à tempestade,
    que abre um **painel próprio** (`painelReclassificar`, independente da
    rodada) com a ideia e a classificação de origem. Só ao escolher o **novo**
    destino é que `POST /api/coleta/{id}/reabrir` desfaz o registro anterior
    (apaga o fator — com `promovido_de_id` e cascata GUT — ou o `cenario_item`,
    volta a ideia a `SELECIONADO`) e o novo encaminhamento é gravado. Não-
    destrutivo: desistir da reclassificação deixa o destino original intacto.

### Áreas internas do Corporativo e backlog (cliente, 2026-12-05; PR #190)

Pedido: "um plano de trabalho da controladoria […] disponível sobre o plano de ação"; depois "no Corporativo, além do
plano da direção, um plano específico para cada área administrativa" e "isso não deve interferir a maneira como os
negócios estão atuando". Tudo é **aditivo** — nenhuma tela ou consulta de negócio mudou.

- **Modelo:** `area_interna` (nome, ordem, ativo; as áreas se desativam, nunca se excluem), `usuario_area`
  (quem enxerga qual área), `backlog_item` (plano da área, texto, prioridade ALTA/MEDIA/BAIXA, `NA_FILA`/`RETIRADO`,
  `desdobramento_id` ON DELETE SET NULL) e **`planejamento.escopo = 'AREA'`** (+ `area_interna_id` e a coluna gerada
  `area_chave`; a chave única passou a `(ciclo_id, escopo, negocio_chave, area_chave)`). Tudo que filtra
  `escopo = 'CORPORATIVO'` ou `'NEGOCIO'` ignora as áreas por construção. Seis áreas de partida (Ambiental, Auditoria,
  Contabilidade, Controladoria, Financeiro, Logística) e 6 itens de backlog da Controladoria vêm da carga
  `database/areas_internas_2027.php` (uma vez, marca em `carga_conteudo`); o resto se cadastra em **Cadastros ›
  Configurações › Áreas internas** (ADMIN/CONTROLADORIA).
- **Acesso:** ADMIN/CONTROLADORIA/DIRECAO veem todas as áreas; os demais só as ligadas em `usuario_area` (campo `areas`
  do formulário de usuário — só regravado quando a chave vem no corpo). Edita quem edita o plano (LEITURA nunca).
  Ramo próprio em `Auth::exigirAcessoPlanejamento`, no `contexto` (`escopo=AREA&area_id=`), em `Versao::doCiclo`,
  `Avisos`, `responsaveis`/`usuarioPorNome` e no relatório das ações sem responsável. Quem só tem áreas vê a opção
  Corporativo no menu e cai sempre no Plano de ação (as outras telas pedem o plano da Direção).
- **Tela:** o seletor **"Plano de trabalho"** mora DENTRO do Plano de ação e só aparece com o Corporativo; Direção
  primeiro (o plano de sempre), depois as áreas com a contagem do backlog; a escolha fica em `localStorage`
  (`pe_plano_area`). Num negócio nada aparece. O backlog é a **5ª origem** da fila (chave `b<id>`, selo de prioridade +
  "Backlog · área", ✎ editar, "Transformar em ação" via `backlog_item_id`, × retira; "+ Novo item no backlog").
  Apagar a ação devolve o item à fila; o × (`tirar`) marca `RETIRADO`.
- **API:** `GET /api/areas`, `GET /api/areas/cadastro`, `POST /api/areas[/{id}]`, `GET /api/backlog/aguardando-acao`,
  `POST /api/backlog[/{id}[/retirar]]` (planos que não são de área: 422).
- **Provas:** `testes/areas_internas.php` (52: carga, acesso por perfil, CRUD, conversão em ação, cadastro, e a "foto" dos
  planos de negócio/Direção igual antes e depois) e `provasAreasInternas` no `sistema.js` (negócio sem seletor; Corporativo
  com Direção + 6 áreas; backlog na fila; Configurações). Banco local limpo: `area_interna` = 6, `backlog_item` = 6 da carga + um por
  linha de `backlog_registros.php` (9 em 2026-12-05), `usuario_area` = 0.
- Relatório de Status/Impacto continuam só da Direção; as outras telas do Corporativo ignoram a área escolhida.

#### Registro no backlog pelo chat (cliente, 2026-12-05; PR #191) — procedimento permanente

Pedido: "sempre que eu falar *registro no backlog* e passar o nome do setor (controladoria, auditoria, contabilidade,
TI…) […] grave diretamente, sem pedir a minha permissão. Já podem mesclar automaticamente." A prioridade é palpite
nosso; o cliente reclassifica ao montar o plano de trabalho.

1. Acrescentar NO FIM de `database/backlog_registros.php` uma linha `['id' => 'AAAA-MM-DD-NN', 'area' => '<Área>',
   'ano' => 2027, 'prioridade' => 'ALTA|MEDIA|BAIXA', 'texto' => …]` — texto fiel ao que o cliente ditou, organizado
   (pontos numerados com `\n`, até 1000 caracteres). Nunca editar nem apagar linha já mesclada; o `id` não se reusa.
   Nome da área como no cadastro (ex.: "Controladoria", "TI"); se não existir, o migrate cria.
2. Provar: `php testes/backlog_registros.php` (confere o arquivo e o mecanismo) e o migrate local duas vezes (a 2ª não
   grava nada). Registro só de dado NÃO precisa da bateria `sistema.js`.
3. Commit, PR com a linha em `docs/PONTOS-DE-RESTAURACAO.md` e **mescla sem perguntar** (autorização permanente do
   cliente, SÓ para PR que só acrescenta registros em `backlog_registros.php`; qualquer outra mudança segue pedindo
   "pode mesclar"). Branch recriada do `main`, esperar o deploy e avisar o cliente com o texto gravado.

O migrate grava cada registro UMA vez (marca `backlog_registro:<id>` em `carga_conteudo`): editar ou retirar o item na
tela vale, e o deploy seguinte não o devolve. Texto igual já no plano não duplica. Na fila, os itens do backlog
respeitam as quebras de linha (`.texto-backlog`, `white-space: pre-line`).

### Acompanhamento do plano — Fase 1 (cliente, 2026-12-21; PR #195)

Tela **Acompanhamento do plano**, primeiro item de *Estratégia* (`#acompanhamento`,
`secoes/acompanhamento.js`, rota `GET /api/acompanhamento`, `App\Services\Acompanhamento`). Nasceu da
comparação com um produto de mercado que o cliente mandou (objetivo → KR → projeto); a proposta inteira, as
três fases, as decisões pendentes e as prévias estão em `docs/propostas/2026-12-acompanhamento-do-plano/`.
Marco de restauração antes de começar: `antes-acompanhamento-do-plano` (`docs/PONTOS-DE-RESTAURACAO.md`).

- **Só leitura, de propósito (Fase 1).** Nenhuma tabela, coluna ou cadastro novo; a rota só faz SELECT, mais a
  reconciliação dos status derivados (`Consolidacao::reconciliar`, a mesma de Projetos/Painel/Relatório). A
  suíte prova com `CHECKSUM TABLE` do banco inteiro que leituras seguidas não mudam um byte.
- **O que mostra**, por horizonte (padrão: o do ano em execução): cada **escolha da cascata** (síntese e
  aberturas, por eixo), os **indicadores que a medem** (`indicador_cascata`) e as **frentes que a executam**
  (`iniciativa.cascata_id`, título "projeto › frente", progresso = média das ações vivas, status do projeto).
  Quatro cartões (indicadores na meta, cobertura das escolhas, projetos do plano por status, ações atrasadas
  do plano) e, até 2026-12-22, a árvore (eixo → escolha) que filtrava a tela — ver *Sem a árvore verde* abaixo.
- **Regras que NÃO se reescrevem aqui**: meta × real, mês de corte e "atingiu" saem de
  `SecaoMetas.metaReal`, chamada com um objeto que herda de `SecaoMetas` e tem o `anoExecucao` do plano (sem
  mexer no estado da tela de Metas); % = **real ÷ meta** (cliente, 2026-11-19), "—" com meta zero ou sinal
  negativo. Por isso **não se tira média** do % entre indicadores: a escolha mostra as **duas leituras
  aprovadas** — "indicadores na meta: X de Y" e "execução das frentes: %". O progresso do indicador desde
  um valor inicial é da Fase 2.
- **Pauta de atenção NAS LINHAS** (cliente, 2026-12-22, prévia aprovada: "como se fosse mais um item da tabela
  central"). Não há mais coluna à direita: o ponto de cada indicador e de cada frente é a **última coluna da linha
  dela** (`celulaPauta`, cabeçalho "Pauta de atenção" nas sub-linhas; indicador na meta mostra só o selo). O que não
  tem linha na tela fica nos **pontos gerais**, numa faixa no topo do centro (`[data-acp-gerais]`, com o resumo
  "N pontos estão nas linhas abaixo · M pontos gerais"). `pauta()` devolve `{porIndicador, porFrente, gerais,
  nasLinhas}`: ação atrasada/sem responsável vai para a linha da frente quando a frente aparece; senão, um ponto
  geral por projeto ("frente fora das escolhas deste horizonte"). No celular a célula desce para baixo do nome, na
  largura inteira — cuidado com regra `:last-child` nas linhas: a célula da pauta é a última. As regras:
  ações atrasadas por projeto (maior atraso em dias); indicador abaixo da meta; ação sem responsável (sem
  USUÁRIO ligado, só as que têm o que fazer — critério do disparo); indicador sem realizado no ano ou sem o
  último mês fechado; investimento APROVADO sem valor realizado; cobertura das escolhas (um ponto por eixo, ou
  **um só** quando há lacuna em mais de três eixos — sete linhas cinza iguais empurravam os vermelhos para
  fora da tela); indicador que não mede nenhuma escolha (como o aviso da Matriz de Execução); frente de
  projeto **estratégico** sem escolha (operacional fica fora). Com a árvore num eixo/escolha, só os pontos
  dele (ações pela frente; investimento e frente sem escolha só no plano inteiro).
- **Leitura**: eixo sem nenhuma escolha ligada vai para uma caixa só no fim (no plano inteiro); escolha
  vazia vira um link na linha "N escolhas sem indicador e sem frente". Celular: pontos gerais primeiro, sem
  árvore, linhas em camadas (a pauta embaixo). Impressão: uma coluna, pontos gerais no topo, sem links.
- **Texto em tópicos** (cliente, 2026-12-22): escolha e renúncia escritas com "- " (ou •, –, *) viram lista
  (`Modal.topicos`, `ul.lista-topicos`) aqui e na Cascata (célula, detalhe, dossiê do eixo e Matriz de
  Execução). Vira lista quando o texto COMEÇA com o marcador ou tem 2+ linhas marcadas e sobram 2+ itens; um
  travessão no meio do texto corrido não quebra nada. O item continua escapado; o texto gravado não muda.
- **Renúncia e subtítulos** (cliente, 2026-12-22, prévia aprovada): a rota devolve `renuncia` com a escolha e
  a tela a pinta dentro do bloco (`[data-acp-renuncia]`, quadro rosado com filete vermelho, também em tópicos);
  "Indicadores que medem…" e "Frentes que executam…" viraram faixas verde-claras com filete, fonte maior e a
  contagem (`.acp-sub-n`).
- **Sem a árvore verde; eixos recolhíveis e título fixo** (cliente, 2026-12-22, prévia aprovada — substituiu no
  mesmo dia a árvore "só com eixos"): a tela tem uma coluna. O título de cada eixo é um botão
  (`[data-acp-expandir]`, `aria-expanded`) com ▾/▸, o nome e a contagem "X/Y indicadores na meta" à esquerda
  (`[data-acp-meta-eixo]`: verde todos, âmbar parte, vermelho nenhum, cinza sem indicador); recolhe/expande o
  `.acp-bloco-corpo`. "Expandir todos · Recolher todos" acima dos eixos. **Toda abertura da tela, troca de negócio
  ou de horizonte recolhe todos** (cliente, 2026-12-22, depois do #197: "sempre que trocar de negócio ou abrir deve
  recolher todos os expanders") — `carregar()` refaz `recolhidos` com todos os eixos; nada fica no navegador (o
  `localStorage` do #197 saiu). Clicar no link de um eixo/escolha vazio abre o eixo dele. O título é `position: sticky` abaixo da
  topbar e o do eixo seguinte toma o lugar (o sticky vive dentro do bloco). Sem a árvore, cartões e pauta mostram
  sempre o plano inteiro; o filtro só sobra nos links de eixo/escolha vazios, com "← Plano completo" para voltar.
  Impressão: tudo aberto, título não fixo. No celular o título fixo traz só nome e contagem.
- **Subtítulo do grupo fixo abaixo do título do eixo** (cliente, 2026-12-22): "◎ Indicadores que medem…" e "⚑ Frentes
  que executam…" ficam em `.acp-grupo` (`[data-acp-grupo="ind"|"fr"]`) e são `sticky` em `top: topo-app +
  --acp-cab-h` — encostados no título fixo do eixo, cuja altura passou a ser fixa (`--acp-cab-h: 3.1rem`) para o
  encaixe ser exato. Acabado o grupo, o subtítulo sai e o seguinte toma o lugar. Prova: o subtítulo das frentes encosta
  no título do eixo ao rolar (com espaçador, porque a massa de prova é curta).
- **Áreas internas** não entram: o plano de área não tem cascata (a tela usa o plano do contexto — Direção ou
  negócio). Quem só tem área continua sendo levado ao Plano de ação (`recarregarSecaoAtiva`).
- Provas: `testes/acompanhamento.php` (22; `MANTER=1` deixa o cenário para olhar a tela, `LIMPAR=1` apaga) e
  `provasAcompanhamento` no `sistema.js` (escolhe uma escolha sem nada ligado, para as contas ficarem exatas;
  limpeza que falha é prova vermelha).
- **Fase 2 — decisões do cliente (2026-12-22)**: valor inicial **vazio até preencher** (sem sugerir o real do ano
  anterior); vínculo projeto → indicador por **sugestão (indicadores da mesma escolha) confirmada + manual**;
  confiança declarada **no lançamento do real do mês** em Metas, com comentário e histórico; **um PR por item**, na
  ordem 1 valor inicial/% → 2 vínculo → 3 confiança → 4 Bloqueado/Aguardando (marca à parte, motivo e data, sem
  mexer no status calculado). % da escolha = média do progresso dos indicadores dela.
- **Fase 2, item 1 — valor inicial e progresso (prévia aprovada)**: colunas `indicador.valor_inicial`
  (DECIMAL 18,3, NULL) e `valor_inicial_ref` (texto livre, "média de 2026"), no formulário Editar indicador de Metas
  (tipo de campo novo `numero` no `Modal`: o de dinheiro com sinal e três casas; vazio = NULL, não zero; texto
  recusado). No Acompanhamento, embaixo do nome do indicador, **"Do valor inicial à meta"**: (real − inicial) ÷
  (meta − inicial), entre 0 e 100%, com real e meta **dos meses com realizado lançado** ("até mar"); indicador que SOMA
  os meses usa o inicial **proporcional à janela** (corte ÷ 12), senão o progresso do começo do ano sairia zero;
  "menor é melhor" funciona sem caso à parte. Sem inicial: "— defina em Metas". A escolha ganha a terceira leitura
  **"Progresso dos indicadores"** = média das barras dos que têm inicial ("média de X de Y (Z sem valor inicial)").
  O % da coluna continua real ÷ meta. Nada mais lê a coluna: metas e realizados intocados (prova).
- **Fase 2, item 2 — vínculo projeto → indicador (prévia aprovada, 2026-12-22)**: tabela `projeto_indicador`
  (projeto, indicador, `estado` LIGADO|DISPENSADO, `contribuicao` em texto, quem/quando; CASCADE dos dois lados).
  Serviço `App\Services\ProjetoIndicador`: `ligados()` e `sugestoes()` (indicadores das escolhas que as FRENTES do
  projeto executam, menos ligados e dispensados — sugestão nunca vale sozinha). Rotas `GET|POST
  /api/projetos/{id}/indicadores` (ações `ligar`, `dispensar`, `desligar` — volta a ser sugestão —, `contribuicao`;
  leitura para quem lê, gravação para quem edita). No **Editar projeto** (só ao editar), seção "Indicadores que este
  projeto pretende mover", fora dos `campos` do Modal e montada DEPOIS do `await Modal.abrir` (o cadeado é
  assíncrono): cada clique grava na hora. No Acompanhamento: chips **"Movido por"** (indicador) e **"Pretende mover"**
  (frente), e duas regras âmbar na pauta — **"Nenhum projeto o move"** (só indicador FORA da meta: o que já está na
  meta não pede projeto) e **"Projeto sem indicador ligado · N sugestões"** (na frente). `porIndicador` virou lista
  (vários pontos por linha, vermelho antes do âmbar). A contribuição esperada não entra em conta nenhuma.
- **Cartões em TRÊS COLUNAS no computador (cliente, 2026-12-23, prévias aprovadas: "divida em três colunas para melhor
  separar os tópicos" e "não precisam ser do mesmo tamanho; redimensionadas, otimizando o espaçamento horizontal")** —
  substituiu as "três zonas + rodapé" do #202. Cada linha tem três filhos `.acp-col`: `.acp-ident` (nome, unidade ·
  sentido · janela, confiança; embaixo, em `.acp-col-pe`, "Movido por"/"Pretende mover"), `.acp-medida` (REAL · META ·
  ATINGIDO + "Do valor inicial à meta" no indicador; `.acp-exec` com barra, status e o selo do impedimento na frente) e a
  pauta (continua o ÚLTIMO filho — provas). **Larguras (cliente, 2026-12-23, prévia
  aprovada: "a pauta sempre ajustada da direita para a esquerda; a 1ª e a 2ª conforme o conteúdo, e o espaço extra é da
  1ª")**: `--acp-cols: minmax(15rem, 1fr) minmax(19rem, min-content) fit-content(22rem)` e, a partir de 1600 px,
  `minmax(24rem, 1fr) fit-content(30rem) fit-content(24rem)` — a pauta encosta na borda direita com a largura do texto (com
  teto), a 2ª com a do conteúdo e só a 1ª cresce. De 768 a 1099 px são duas colunas e a pauta desce, na largura toda. A
  barra do progresso (`.acp-medida .acp-prog-faixa`) cede largura para o % não cair sozinho na linha de baixo. Para as colunas baterem entre as linhas, a
  partir de 768 px a `.acp-escolha` é a grade e `.acp-grupo`, os subtítulos e os cartões a herdam (`subgrid`); as larguras
  podem mudar de uma escolha para outra. O subtítulo nomeia as três colunas ("Indicadores… | Números e progresso | Pauta de
  atenção"; "Frentes… | Execução | Pauta de atenção"). Traço entre as colunas. Celular: uma coluna, traço entre os blocos,
  os títulos 2 e 3 do subtítulo escondidos, REAL/META/ATINGIDO em `repeat(3, minmax(0, 1fr))`.
- **Fase 2, item 3 — confiança (prévia aprovada, 2026-12-22)**: tabela `indicador_confianca` (indicador, ano, mês,
  `nivel` NO_RITMO|ATENCAO|EM_RISCO, comentário, quem/quando; uma por mês — declarar de novo substitui). Serviço
  `App\Services\Confianca` (`ultimas`, `historico`); rotas `GET|POST /api/indicadores/{id}/confianca`. Em **Metas**, depois
  de `gravarCelula` gravar o REAL de um MÊS (não vazio, quem edita), abre a faixa `.conf-faixa` abaixo do indicador
  ("qual a confiança de que a meta do ano será atingida?" — três botões, comentário, Salvar/Agora não; não rouba o foco;
  `position: sticky` à esquerda para não sumir na rolagem da tabela). O selo da última confiança fica na célula do nome
  (`[data-conf-selo]`) e abre o histórico (Modal `info`, "Fechar"). No **Acompanhamento**: selo ao lado do nome, comentário
  em itálico embaixo, e a pauta ganha "Confiança: em risco (mês)" vermelho / "Confiança: atenção (mês)" âmbar — só para a
  declaração do ano em execução. A confiança não entra em conta nenhuma.
  **A confiança é OBRIGATÓRIA e a faixa fica até a resposta** (cliente, 2026-12-23, prévia aprovada). O número nunca
  espera: grava na hora. Pergunta-se só do ÚLTIMO mês com realizado do ano em execução
  (`SecaoMetas.confiancaPendente(ind, ano)` → mês ou `null`); enquanto falta, a faixa não tem como fechar, a linha leva o
  selo tracejado "⚠ Confiança pendente · mar" (clique reabre a faixa) e a pauta do Acompanhamento ganha o ponto âmbar
  "Confiança pendente (mar)". Não trava a tela: dá para lançar outro indicador. Corrigir mês anterior não pergunta;
  corrigir o último, já respondido, pergunta com "Manter a atual". Quem apagava a faixa em 2 segundos era o `Vivo`, que
  recarrega a tela a cada mudança do plano, e a gravação do próprio real é uma: o que está aberto mora em
  `SecaoMetas.confAbertas` (por indicador) e `carregar()` o devolve.
  Regra geral: o que uma tela abre e a pessoa ainda não respondeu precisa sobreviver a `carregar()`.
- **Tabela de Metas com cabeçalho fixo e barra de rolagem no pé da janela (prévia aprovada, 2026-12-23)**:
  `Rolagem.montar(caixa, estado, chave)` em `public/assets/js/rolagem.js`. `position: sticky` sozinho não serve: a caixa
  com `overflow-x: auto` vira o contexto dele, e altura fixa na caixa daria duas barras verticais. Por isso há uma CÓPIA do
  cabeçalho (`.rolagem-topo`, `div` e não `th`, sem `data-*`, `aria-hidden`; o clique vai ao botão de verdade), grudada
  abaixo da topbar e visível só quando o original saiu da tela, e uma barra própria (`.rolagem-barra`) grudada no pé da
  janela, que anda junto com a caixa. A posição lateral sobrevive a `carregar()` pelo `estado` (o `Vivo` recarrega a tela).
  As larguras da cópia são MEDIDAS do cabeçalho de verdade: coluna nova não pede nada aqui. Armadilha: o Bootstrap força
  `display: none` em `[hidden]`, então a posição lateral da cópia é reposta quando ela reaparece. Prova:
  `provasRolagemMetas`.
- **BSC nos eixos e ficha do indicador (prévia aprovada, 2026-12-27; tema 14, etapa 1)**. **Perspectiva** é do EIXO
  (`eixo.perspectiva` FINANCEIRA|CLIENTES|PROCESSOS|APRENDIZADO, NULL = sem), escolhida em Cadastros › Eixos (grava na
  hora); a ligação aprovada entrou uma vez pelo migrate (`eixo_perspectiva_bsc`) e perspectiva tirada à mão não volta. No
  Acompanhamento (`porPerspectiva`), uma faixa por perspectiva com os eixos dentro; a **Síntese** não é de eixo nenhum e
  vem antes; perspectiva vazia aparece assim mesmo (a lacuna é a informação); eixo sem ligação vai para "Sem
  perspectiva"; com filtro num eixo, ou sem perspectiva em nenhum, a tela é a de antes. **Ficha** (`indicador.responsavel`,
  `tolerancia`, `tipo_medida`, `fonte`, `formula`), tudo opcional, no quadro `caixa: 'ficha'` do Editar indicador
  (`caixaTitulo` é novo no Modal). **Tolerância** é % da meta (`SecaoMetas.dentroDaTolerancia`, sobre os mesmos números de
  `metaReal`; para cima em "menor é melhor"; zero = nenhuma): troca "Abaixo da meta" por "Dentro da tolerância (5%)"
  âmbar ou "Fora da tolerância (5%)" vermelho, e **nunca conta como meta atingida**. Só o Acompanhamento a usa: Metas,
  Matriz e Relatório seguem verde/vermelho. **Responsável em branco** = o gestor do negócio (`gestores` na rota, a regra
  de `Avisos::gestoresPorNegocio`); no Corporativo, "Sem responsável". As duas rotas só gravam o que VEIO no corpo:
  salvar o eixo ou o indicador sem esses campos não os apaga. Nenhuma meta, realizado ou número da DRE muda.
- **Tratamento do desvio (prévia aprovada, 2026-12-27; tema 14b, 1º de dois PRs)**: o PDCA de um indicador fora da meta.
  Só registra a análise: **nenhuma meta nem realizado muda** com ele (há prova). Tabelas `desvio` (tipo MELHORIA|ANOMALIA,
  situação ABERTO|CONCLUIDO|CANCELADO; **um só aberto por indicador**), `desvio_giro` (o retrato antes/depois, a
  observação e a verificação), `desvio_causa` (6M, dado, peso, causa raiz, `valida` NULL = a julgar) e `desvio_acao`
  (causa ↔ `desdobramento`: a ação é a do Plano de ação, aqui só o vínculo). Anexos da observação = `comentario` com
  `ref_tipo` DESVIO e `ref_id` = o GIRO. `App\Services\Desvio` + `DesvioController`: `GET|POST
  /api/indicadores/{id}/desvio` (ler e abrir) e `POST /api/desvios/{id}` com `acao` (tipo, texto, perda, causa,
  causa_valida, causa_excluir, ligar_acao, desligar_acao, verificar, desfazer_verificacao, concluir, cancelar).
  **A etapa é calculada** (`Desvio::etapa`), nunca gravada: anda sozinha quando a ação conclui e volta quando ela é
  excluída; "Sim, bloqueio efetivo" vale com ação ainda aberta (a que se repete nunca conclui). "Não" fecha o giro e abre
  o seguinte com o depois virando o antes; giro passado e tratamento encerrado não mudam. **O retrato vem da TELA**
  (`leitura.progReal/progMeta/progAte`): a regra do mês a comparar mora em `SecaoMetas.metaReal`, e uma segunda em PHP
  divergiria do cartão. **Tela** (`public/assets/js/desvio.js`, janela `#janela-desvio`, z-index 1045, ABAIXO do formulário
  do sistema, que abre por cima): textos gravam ao SAIR do campo comparando com
  `defaultValue` (não no `change`: a máscara de dinheiro escreve por código e o `change` não dispara), uma gravação de cada vez (`Desvio.gravando`), e fechar espera
  a última. Botão "⚙ Tratar o desvio" na pauta do Acompanhamento só com `situacao` abaixo e fora da tolerância (ou sem
  tolerância na ficha), para quem edita o plano; aberto, vira o chip "Desvio em tratamento · etapa N de 8". "+ Nova ação" é
  o `modalConverterAcao` com origem DESVIO (`desvio_causa_id` no corpo de `POST /api/desdobramentos`). Ao fechar,
  `recarregarNoLugar` mantém os eixos abertos e rearma o `Vivo`, que também não repinta com a janela aberta. Provas:
  `testes/desvio.php` (34) e `provasTratamentoDesvio` (12, computador e celular). O 2º PR é o item abaixo.
- **Revisão de meta com aprovação (tema 14c, prévia aprovada, 2026-12-27)**: meta VAZIA se preenche na hora; mudar ou apagar
  uma JÁ PREENCHIDA — o ano ou um mês do ano em execução, pela célula ou pelo ⟳ Revisar — é um pedido (`meta_revisao` +
  `meta_revisao_item`) com justificativa obrigatória. Só ADMIN aprova ou recusa; a dele nasce aprovada e vale na hora, com
  justificativa do mesmo jeito. A regra mora em `IndicadorController::gravarMetas` (toda meta passa por `/valores`), não na
  tela: 422 sem justificativa, 409 em célula que já tem pedido à espera (nem o ADMIN passa por cima: ele decide o que está
  lá). `App\Services\RevisaoMeta` aplica gravando **versão nova do ANO inteiro, com as células que não mudaram copiadas**: a
  leitura usa só a versão mais recente de cada ano, e uma versão com um mês só esconderia os outros onze. Pela mesma razão
  a versão se calcula por ANO, e não por indicador (era por indicador, e lançar um mês depois de uma revisão dos anos
  seguintes escondia os demais meses). Na tela: quadro amarelo acima dos cartões (`SecaoMetas.quadroRevisoes`: pendentes,
  recusas dos últimos 15 dias para quem pediu e, para o ADMIN, em que outros negócios há pedido), "→ 18" âmbar na célula e
  o histórico no ⟳ Revisar. `nova_versao` saiu da API. Nada lançado muda na implantação. A carga inicial
  (`CargaConteudo`) só preenche vazio e não passa por aqui. Provas: `testes/revisao_meta.php` (29) e `provasRevisaoMeta`
  (9, computador e celular, com um editor em sessão própria).
- **Fase 2, item 4 — impedimento do projeto (prévia aprovada, 2026-12-23)**: tabela `projeto_impedimento` (projeto,
  `tipo` BLOQUEADO|AGUARDANDO, motivo ≤ 300 obrigatório, `desde`, `ate` NULL = vigente, quem registrou/encerrou). Marca À
  PARTE do status que as ações calculam (não toca em `projeto.status`). Serviço `App\Services\Impedimento` (`vigentes` do
  plano, com título e status do projeto; `doProjeto` = vigente + histórico + `hoje` no fuso da aplicação); rotas `GET|POST
  /api/projetos/{id}/impedimento` com `acao` **marcar** (encerra a vigente em `GREATEST(desde, desde_novo)` e abre a nova —
  no máximo uma vigente por projeto), **editar** (motivo e "desde" da vigente) e **encerrar** ("Nenhum": `ate` = hoje).
  "desde" não pode estar no futuro, no fuso da APLICAÇÃO (America/Sao_Paulo): o padrão da tela vem do `hoje` do servidor,
  porque o navegador (e a bateria, em UTC) pode já estar no dia seguinte. `/api/projetos` traz `impedimento` em cada
  projeto; `/api/acompanhamento` traz `impedimentos` (lista) e `projetos.BLOQUEADO`/`AGUARDANDO`. **Tela**: seção
  "Impedimento" no Editar projeto (`[data-imp-caixa]`, antes dos indicadores; botões `[data-imp-tipo]` Nenhum/⛔/⏳; tipo
  novo abre motivo + "desde" com **Marcar**/Cancelar; com marca vigente, motivo/data gravam no `change`; histórico
  `[data-imp-historico]`; tudo grava na hora e o cartão se refaz ao fechar o formulário, mesmo pelo Cancelar). Cartão do
  projeto no Plano de ação: selo `[data-imp-selo]` "⏳ Aguardando aprovação · há N dias" ao lado do resumo de atraso e a
  faixa `[data-imp-faixa]` "desde dd/mm/aaaa: motivo" (visível com o detalhe fechado). Acompanhamento: selo
  `[data-acp-impedimento]` na execução da frente; pauta "Projeto bloqueado há N dias" (vermelho) / "Aguardando aprovação há
  N dias" (âmbar) com o motivo em `[data-acp-ponto-detalhe]`; projeto marcado sem frente na tela vira ponto geral (plano
  inteiro, sem os cancelados); o cartão "Projetos no plano" ganha `[data-acp-cartao-impedimento]`. Provas: 13 em
  `testes/acompanhamento.php` (61) e 11 em `provasAcompanhamento`.
- **Fase 3 não implementada**: aba Financeiro, carimbo e filtro por trimestre.

### Plano de ação (três níveis)

- **Fila de "Aguardando plano de ação"**: o card de Projetos junta QUATRO
  origens (e o plano de uma ÁREA, uma quinta: o backlog — ver a seção acima) — ideia da Coleta (`coleta_item.destino_tipo='ACAO'` com `destino_id`
  NULL), **fator do diagnóstico** (`fator.acao_em` preenchido com
  `desdobramento_id` NULL — PESTEL, Porter **ou** SWOT), **item da Análise de
  Cenário** (`cenario_item`, as mesmas três colunas) e
  **cruzamento (TOWS)**, com as mesmas três colunas do fator. O cruzamento vai
  **direto ao plano, sem passar pela cascata**: ele já é a estratégia que nasce
  do par, e a cascata decide outra coisa (em que horizonte cada driver aposta).
  Uma fila só de propósito: a origem muda o selo e o campo que fecha o vínculo,
  não a pergunta "o que ainda não virou ação?". A **chave da linha é por
  origem** (`c…`/`f…`/`x…`/`n…`), não o id: as quatro tabelas numeram separado e
  sem o prefixo dois registros disputariam a mesma linha — o "Transformar em
  ação" abriria a pendência errada, sem erro nenhum. O `modalConverterAcao`
  manda `coleta_item_id`, `fator_id`, `cruzamento_id` **ou** `cenario_item_id`,
  nunca mais de um, e o `salvarDesdobramento` fecha o vínculo com a mesma guarda
  no WHERE (só o que ainda está na fila), para pedido repetido não sequestrar
  vínculo alheio. As frases que mudam por origem (título, rótulo, pergunta e a
  barra colorida) vivem no objeto `falas` do `modalConverterAcao`, uma chave por
  origem — com ternário aninhado, a quarta origem teria de ser encaixada em
  quatro lugares do formulário, na mesma ordem, sem esquecer nenhum.
  **Qualquer etapa vai direto ao plano** — PESTEL, Porter e SWOT. Até 2026-08
  só a SWOT podia, para não pular a síntese que ela existe para fazer; a regra
  foi **revogada por decisão do cliente (2026-08-31)**, porque há fator do
  PESTEL e do Porter que já nasce com dono e prazo (uma lei com data marcada,
  um fornecedor que vai sair) e obrigá-lo a inventar um quadrante produzia SWOT
  de fachada. A promoção continua existindo e continua sendo o caminho
  recomendado quando o fator PRECISA de síntese — o que mudou é que ela deixou
  de ser obrigatória. As três etapas são a **mesma tabela** e fecham pelo
  **mesmo `fator_id`**; o que muda é só o CATÁLOGO do rótulo, lido num lugar só
  (`SecaoProjetos.categoriaDoFator`, que conhece os quadrantes da SWOT e as
  tuplas de `Diag.CATEGORIAS_ETAPA`). A fila devolve `origem = f.etapa`, e é
  por isso que o selo escreve "PESTEL · Legal" sem um `if` por tela. O selo de
  três estados (**→ Plano de ação · Aguardando ação · Virou ação ↗**) e os três
  ouvintes dele vivem em `Diag.seloPlanoAcao` / `Diag.ligarPlanoAcao`, chamados
  por `carregarEtapa` (PESTEL/Porter), pela SWOT e pelo Cenário —
  `ligarPlanoAcao` recebe o **recurso** (`fatores`/`cenario`) porque as tabelas
  e as rotas diferem; o selo, não.
  **A Análise de Cenário também vai ao plano** (mesma decisão): `cenario_item`
  ganhou `acao_em`/`acao_por`/`desdobramento_id` (migrate, `garantirColuna` +
  `garantirFk`), `CenarioController::planoAcao` e `::aguardandoAcao`
  (`origem = 'CENARIO'`, `categoria` = o tipo), e o vínculo fecha por
  `cenario_item_id`. É **outra tabela**, não o mesmo código — o que se
  compartilha é o desenho. Os rótulos e cores dos dois tipos moram em
  `SecaoCenario.TIPOS`, catálogo único lido pelo selo da fila e pelo modal de
  "aceitar sugestão da sala".
  `fator.desdobramento_id`, `swot_cruzamento.desdobramento_id` e
  `cenario_item.desdobramento_id` têm FK **ON DELETE SET
  NULL**: apagada a ação, a origem volta sozinha para a fila. A ideia da Coleta
  não tem FK (o destino é polimórfico) e por isso `excluirDesdobramento` limpa
  o `destino_id` dela à mão — sem essa linha a ideia sumia da fila para sempre,
  apontando para um desdobramento que não existe mais. Excluir um fator ou item
  de cenário que já virou ação é **recusado**: deixaria a ação no plano sem
  origem nenhuma. No cenário a trava sai direto de `acao_titulo` (o vínculo é
  único); no fator ela precisa de `Fatores::acoesQuePrendem`, porque lá também
  nasce do promovido e do cruzamento.

- **projeto → iniciativa → ação**, espelhando o projeto BSC. O cadastro do
  projeto tem só ano, título, descrição e responsável; **início e fim são
  consequência das ações** (menor `data_inicio`, maior `data_fim`) e o status
  agrega o das ações — tudo recalculado na leitura por `consolidarProjetos()`.
- O **ano** define o horizonte: `horizonte.ano_inicio/ano_fim` cobrem o ciclo e
  o projeto herda o H1/H2/H3 pelo ano. Não existe mais ação plurianual × anual.
- Status `NAO_INICIADO` e `ATRASADO` são **automáticos** (derivados da
  data-limite, reconciliados em `sincronizarAtrasos()`); os demais são manuais.
- **Ação CANCELADA não tem progresso.** O percentual dela vai a **zero** na
  gravação (`salvarDesdobramento` e o pop-up de status da barra) e ela fica
  **fora das médias** da frente e do projeto — no numerador *e* no denominador
  (`panorama()` na tela, `AVG(CASE WHEN d.status <> 'CANCELADO' …)` no
  relatório). Contá-la afundava o percentual por trabalho que ninguém vai
  fazer; guardar o valor antigo produzia número fantasma (a ação exibia 70% sem
  entrar em conta nenhuma). É a mesma regra que a `Consolidacao` já aplica ao
  status e ao prazo do projeto e da frente. Na tela a barra sai **inativa**
  (`.faixa-progresso.inativa`, sem controle para arrastar) e **sem**
  `data-progresso` — por isso some sozinha de `atualizarMedias`. A rota do
  ajuste rápido **recusa** ação cancelada com o código `ACAO_CANCELADA` (a
  barra inativa é conforto de tela, não autorização) e a tela recarrega ao
  receber esse código: o cartão estava velho. Um passo do migrate zera o
  percentual das canceladas anteriores à regra.
- O status da **frente** (iniciativa) é **todo derivado** das ações dela
  (`consolidarIniciativas()`): todas concluídas fecham a frente sozinha, e o
  modal **não tem campo de status** — um valor digitado seria sobrescrito na
  primeira leitura. Frente sem ação (ou só com canceladas) volta a "Aberta".
  Não existe frente "Atrasada": o atraso aparece no panorama e no projeto.
- **Recorrência** (`recorrencia` NENHUMA/SEMANAL/MENSAL + `recorrencia_dias` +
  `recorrencia_ate`): concluir uma ocorrência não encerra a ação — ela reabre
  na próxima data prevista e a conclusão vira um comentário automático — a
  ação volta a NAO_INICIADO e, sem esse registro, não sobraria rastro nenhum de
  que ela chegou a ser concluída. A regra está em `App\Services\Recorrencia`, o
  reagendamento avança ocorrência a ocorrência até passar de hoje, e o caminho
  que conclui uma ação é **um só**: o cadastro (era dois — o diário de bordo era
  o outro, e sumiu com ele).
  **Os DOIS tipos aceitam vários dias** (CSV em `recorrencia_dias`): "toda
  segunda e quinta" e "todo dia 5 e 20" são UMA rotina, e enquanto o semanal
  guardava um dia só quem precisava de dois cadastrava a mesma tarefa duas
  vezes — duas cobranças, dois cartões, dois relatórios para a mesma coisa.
  `recorrencia_dia` (singular) segue gravado com o **primeiro** dia e é o
  fallback das ações anteriores à coluna nova; ninguém mais decide por ele.
  A ação que se repete **não tem fim digitado**: quem diz quando ela vence é
  a grade, e o servidor DERIVA `data_fim` dela — o atraso
  automático, os avisos por e-mail e o prazo consolidado do projeto leem as
  colunas, não a regra. Editar uma recorrente em dia não empurra o vencimento:
  ele só é recalculado quando a grade muda, porque avançar a grade é gesto da
  CONCLUSÃO, não do salvamento.
  **O INÍCIO da repetição é escolhido** (pedido do cliente, 2026-11-03: "deve
  ter uma data início para iniciar o monitoramento da ação"). Vai no mesmo
  `data_inicio` — é a mesma coluna, com o mesmo sentido: o começo da ocorrência
  em curso. Três regras: em branco cai em HOJE, que é o que o servidor fazia
  calado antes de o campo existir (e é o que mantém de pé quem chama a API sem
  mandá-lo); início no FUTURO empurra a primeira ocorrência para a primeira
  data da grade a partir dele (`Recorrencia::primeiraOcorrencia($dias, $tipo,
  $ate, $de)`) — antes a rotina cadastrada em novembro para começar em
  fevereiro vencia na semana seguinte; início no PASSADO **não retroage**, para
  a ação não nascer atrasada em ocorrências que ninguém tinha para cumprir.
  Mudar o início conta como mudar a grade (entra na comparação `mesmaGrade`),
  senão a data nova ficaria na tela sem efeito nenhum.
  **`recorrencia_ate` é OPCIONAL** (decisão do cliente): em branco, a rotina é
  por tempo INDETERMINADO — segue reabrindo até alguém encerrá-la. `null` é
  exatamente o que `Recorrencia` lê como "sem limite", então a ausência não
  precisa de tratamento em lugar nenhum. Data **escrita**, porém, continua tendo
  de ser data: quem recusa é o `periodo()` do controller, e sem essa recusa um
  texto que não parseia viraria um null silencioso — a rotina que alguém quis
  limitar passaria a não acabar nunca, que é justamente o significado do vazio.
- **Datas avulsas** (`recorrencia = 'DATAS'` + tabela `desdobramento_periodo`;
  pedido do cliente, 2026-11-09: "a ação de treinamento seria realizada duas
  vezes ao ano, uma em abril e outra em agosto, e se houvessem mais datas
  pudessem ser lançadas; essas ações não se repetem mensalmente, e sim só nas
  datas lançadas"). É **o jeito padrão** de responder "quando?" — o outro é a
  grade semanal/mensal —, e o formulário mostra um dos dois conforme a
  Repetição escolhida. A regra inteira mora em `App\Services\Periodos`.
  **Nada se calcula**: as únicas datas que valem são as digitadas, uma linha por
  data (início opcional, fim obrigatório), e por isso `DATAS` entra na lista de
  `ProjetoController::RECORRENCIAS` e **não** em `Recorrencia::TIPOS` — aquela
  constante é a dos tipos que a GRADE sabe calcular.
  A ação continua tendo **UM** par `data_inicio`/`data_fim`, espelhando o
  período CORRENTE, pelo mesmo motivo da recorrente: atraso automático, avisos
  por e-mail e prazo consolidado do projeto leem as COLUNAS, não a regra.
  **O corrente é o primeiro em ABERTO, não o mais próximo de hoje** (decisão do
  cliente na mesma conversa). Com abril vencido e não concluído, a ação continua
  cobrando abril — atrasada — até alguém concluí-lo; só então passa para agosto.
  A rotina semanal faz o CONTRÁRIO: `Recorrencia::reagendar` pula as ocorrências
  perdidas (`max($base, $hoje)`), porque oito reuniões semanais perdidas não
  viram oito cobranças. Aqui as datas foram escolhidas uma a uma, e deixar uma
  para trás apaga um compromisso que alguém marcou. **Não unifique as duas
  regras** sem o cliente dizer qual vale.
  **`concluido_em` é por período**, e `Periodos::gravar` o preserva por chave
  (`data_inicio|data_fim`): salvar uma correção no "Como?" não pode desfazer o
  treinamento de abril que já aconteceu. Na tela, período cumprido vem travado e
  sem o × — mudar a data de um treinamento que aconteceu é reescrever o passado.
  Lista vazia e data repetida são **recusadas**: sem data a ação sairia do
  atraso e das cobranças em silêncio, e remover a repetida calado esconderia o
  engano de quem digitou em vez de resolvê-lo.
  Os **dois** caminhos de conclusão (formulário e barra de progresso) passam por
  `Periodos::concluirCorrente`, que marca o corrente num `UPDATE` atômico e
  devolve a janela seguinte; sem período em aberto devolve `null` e a ação
  conclui de vez. Um `UPDATE` cru de status em qualquer um dos dois faria a ação
  "concluir" sem nunca reabrir. A tela diz onde a ação está — "2ª de 3
  (1 concluída)" — no card, na tabela e na ficha do quadro
  (`SecaoProjetos.resumoDatas`). No celular as duas datas da linha **empilham**:
  `input[type=date]` tem min-content de 178px e duas colunas não cabem nos 325px
  do modal, então `1fr 1fr` jogava o segundo campo para fora da tela.
  Linha acrescentada pelo "+ Adicionar data" nasce **depois** do
  `Modal.ligarDatasBr` do formulário, então `ligarPeriodos` o chama de novo nela:
  sem isso ela ficava com o texto nativo do navegador (`mm/dd/yyyy` em inglês)
  enquanto toda data do sistema mostra `dd/mm/aaaa` — e não se via, porque a
  linha nasce em foco e o foco revela o texto nativo de propósito.
- **"Não se repete" SAIU** (pedido do cliente, 2026-11-10: "a opção não se
  repete não faz mais sentido. Remova e transfira as datas para a opção de em
  datas específicas"). Ela dizia a mesma coisa que uma lista de UMA data, e com
  as duas na tela quem cadastra escolhia entre elas sem critério. A ação que
  acontece uma vez é a lista com uma linha.
  **`NENHUMA` continua existindo** no ENUM, como default da coluna e como o que
  `ProjetoController` assume quando a API é chamada sem `recorrencia` — tirá-lo
  quebraria os dois, e a API precisa seguir aceitando o modo antigo para não
  quebrar integração. O que mudou é que **nada mais o produz**: o select não o
  oferece e `transformarAcao` manda `DATAS` em tudo que não é grade.
  A transferência tem **dois lados**, e os dois são necessários. No banco, a
  migração converte toda ação `NENHUMA` **com fim previsto**: o período vira a
  primeira (e única) linha da lista, e `concluido_em` vai junto para a ação já
  concluída — sem ele ela reapareceria como "1ª de 1", pendente, logo depois de
  uma migração. É idempotente por construção (só converte quem ainda não tem
  período), e não toca na grade semanal/mensal. Na tela, `periodosDaAcao` faz a
  mesma transferência ao abrir o que a migração não alcançou (ação legada **sem**
  fim previsto, que a lista não aceitaria): sem ela o select cairia na primeira
  opção levando a ação junto, sem ninguém pedir.
- **Comentários com anexos** (`comentario` + `comentario_anexo`): sucederam o
  Diário de Bordo, que saiu do código. O registro continua datado e nunca
  sobrescrito; o que mudou é que agora carrega arquivo. O que o diário fazia
  além de listar texto — mexer em status e progresso — voltou para onde já
  existia: o formulário do cartão e a barra de progresso.
  O arquivo mora no **banco** (`LONGBLOB`), não em disco: o contêiner do Railway
  é efêmero e pasta de upload some no deploy seguinte, levando o anexo de todo
  mundo; sem Composer, SDK de armazenamento externo também está fora. O
  `conteudo` fica numa tabela à parte para o SELECT da lista não arrastar
  megabytes que a tela não usa — a miniatura busca cada arquivo por
  `GET /api/anexos/{id}`.
  Na tela (pedido do cliente): o botão **Comentários** abre só a LISTA do que
  já existe; escrever é o **+** ao lado do título, que abre o formulário em
  **modal** (`modalComentario`, via `Modal.abrir` com `enviar` próprio) — texto
  com ditado por voz e o campo `arquivos` do modal (tipo novo: `coletar()` o
  pula, e o `enviar` lê os arquivos por `Modal.arquivosDe`).
  **O botão fechado CONTA o que há atrás dele** (`botaoComentarios`, pedido do
  cliente em 2026-09-23): um selo redondo com o número de comentários e, atrás
  do clipe (`#i-clipe`), o de anexos — e botão liso é ação sem conversa
  nenhuma. Antes disso o botão era mudo, e descobrir se alguma ação tinha a
  foto da obra anexada custava abrir ação por ação, o que numa tela de dezenas
  de ações é o mesmo que não ter o anexo. As duas contagens são **separadas na
  origem**: um comentário leva até cinco arquivos e outro nenhum, então
  derivar uma da outra passaria na massa de teste e mentiria no caso real.
  Elas vêm da listagem (`ProjetoController::listar`), em consultas agregadas
  **fora do laço** — uma por ação daria centenas —, e o JOIN que ancora cada
  uma não é enfeite: `comentario.ref_id` é polimórfico, e sem ele o comentário
  da ação 7 contaria como comentário do projeto 7. Aberto, o botão troca o
  rótulo por "Ocultar comentários" e larga os selos, que o bloco logo abaixo
  já traz o "N registro(s)". Provas em `provasSeloComentarios` (`sistema.js`).
  O envio é **multipart** (`POST /api/comentarios`), não JSON com base64: base64
  infla 33% e carrega o arquivo duas vezes na memória. O CSRF continua valendo —
  ele é o header, não o tipo do corpo — mas `App.api` só fala JSON, então este é
  o único `fetch` na mão do sistema. E o Dockerfile precisa de
  `upload_max_filesize`/`post_max_size`: o `php.ini-production` corta em 2M/8M,
  abaixo do teto de 5 MB por arquivo, e o PHP descartaria o upload antes do
  controller.
  Guardas que não podem ser afrouxadas na rota que **serve** o anexo: o
  `Content-Type` sai da lista branca por EXTENSÃO (nunca do que o navegador
  declarou), `nosniff` impede o navegador de adivinhar outro, só imagem desce
  `inline` (o resto vai como `attachment`) e a CSP da resposta é
  `default-src 'none'; sandbox`. Imagem é conferida com `getimagesize` no
  recebimento: sem isso, um script renomeado para `.png` seria servido como
  imagem do MESMO domínio da sessão. O cache é `private` — em cache
  compartilhado o anexo vazaria para outra sessão.
  Apagar comentário é do **autor ou de um ADMIN**: quem edita o planejamento não
  herda o direito de apagar registro dos outros. Apagar projeto, ação,
  investimento ou escolha da cascata leva os comentários junto à mão (`ref_tipo`/
  `ref_id` é polimórfico e não tem FK); os anexos descem por ON DELETE CASCADE.
  A seção 5 do Relatório de Status e a aba do Excel passaram a ler daqui, e os
  registros antigos do diário **atravessaram na migração** (passo marcado em
  `carga_conteudo`, com `data_reg` virando `criado_em` ao meio-dia e status/
  progresso virando texto). A tabela `diario_bordo` fica no banco como arquivo
  da migração, sem código nenhum lendo dela.
- **Excluir usuário** (`UsuarioController::vinculos`/`excluir`, o ✕ na aba
  Usuários): ao contrário do negócio, aqui **excluir não exige estar sem uso** —
  o que a rota faz é dar DESTINO ao que a pessoa segurava. `UsuarioController::
  VINCULOS` é a lista das treze colunas que apontam para `usuario.id`, com as
  duas naturezas que a tela lê separadas: **carteira** (`desdobramento.
  quem_usuario_id`, `fator.acao_por`, `swot_cruzamento.acao_por`,
  `negocio.gestor_id`) — trabalho que alguém precisa assumir, de onde saem as
  cobranças por e-mail — e **autoria** (comentário, ata, ideia, rodada,
  cruzamento redigido), que é registro do passado. Uma lista só porque ela serve
  a TRÊS leituras (o que a tela mostra, o que a transferência move, a conferência
  final): escritas separadas, uma coluna nova entraria em duas e a terceira só
  apareceria como erro de chave estrangeira, no dia em que alguém tentasse
  excluir alguém.
  A tela **pergunta antes**: `GET /api/usuarios/{id}/vinculos` conta o que a
  pessoa segura, e a contagem chega ANTES da escolha — sem "1 ação do plano" na
  frente, o formulário estaria pedindo assinatura em branco. São dois destinos,
  e **um deles é obrigatório sempre que houver vínculo**: `transferir_para` (id
  de quem assume) ou `sem_responsavel: true`. Sem essa exigência (409/
  `DESTINO_OBRIGATORIO`) o caminho mais curto — só o id na URL — seria
  justamente o que apaga o dono de toda a carteira em silêncio, e "não escolhi"
  viraria escolha por omissão.
  Cinco colunas de autor eram **NOT NULL**, e é isso que a migração muda: sem
  nulo, a única alternativa a transferir seria apagar o registro junto com a
  pessoa — perder a ata porque quem a escreveu saiu da empresa. **Anular não é
  apagar**: texto, data e anexos ficam, e as quatro consultas que mostram autoria
  viraram `LEFT JOIN` com `COALESCE(u.nome, ?)` — com o `JOIN` fechado, o
  comentário sumia da lista junto com o autor. O rótulo tem **uma fonte só**
  (`UsuarioController::SEM_USUARIO`), e não se confunde com o
  `— sem responsável —` de `Avisos::carteira`: aquele agrupa ação sem dono num
  relatório de cobrança, este diz que quem escreveu não está mais no cadastro.
  `desdobramento.quem_usuario_id` e `coleta_item.unido_por` **ganharam chave
  estrangeira** (RESTRICT): sem ela o DELETE passava e deixava as duas apontando
  para um id que não existe — a ação seguia listada, sem dono e sem nada na tela
  dizendo isso. RESTRICT de propósito, não SET NULL: quem decide o destino é o
  controller, e a chave é a rede que faz o DELETE **falhar** se ele esquecer uma
  coluna; nulo silencioso a rede não pega.
  A conferência final (`referenciasRestantes`) lê as colunas do
  **information_schema**, nunca da constante — é essa a graça: uma tabela criada
  daqui a um ano com `REFERENCES usuario(id)` entra sozinha, e quem esquecer de
  somá-la a VINCULOS recebe uma recusa nomeando a tabela em vez de um erro cru de
  chave. Conferir contra a própria constante não provaria nada: ela é justamente
  o que pode estar incompleto.
  O **nome escrito na ação anda junto com o id** (`desdobramento.quem`), e o
  UPDATE dele roda **antes** do laço de transferência — depois, essas linhas já
  são de quem recebeu e não haveria como distingui-las das que ele já tinha.
  Sem destino ele fica **vazio**, nunca com o nome de quem saiu, e o cartão passa
  a mostrar o selo **«Sem usuário»** (`.selo-sem-usuario`): enquanto a linha
  "Quem:" só aparecia com o campo preenchido, a ação órfã ficava idêntica a uma
  bem atribuída, com o metadado apenas ausente no meio de outros seis.
  Dois impedimentos que transferência nenhuma resolve, e por isso o ✕ nem aparece
  (`excluivel` no `listar()`, como no cadastro de negócios): **você mesmo** (a
  sessão cai no meio do gesto) e o **último ADMIN ativo** (sem administrador não
  há quem crie usuário nem quem chegue de novo a esta tela — o conserto seria no
  banco, à mão). Quem recebe precisa estar **ativo**: inativo não recebe cobrança
  nenhuma, e transferir para lá é o mesmo sumiço de "sem responsável", só que com
  um nome na tela dizendo que alguém está cuidando disso.
  **A autoria transferida passa a ser de quem recebe** — uma ata passa a constar
  como escrita por quem não estava lá. Foi decisão do cliente, e a alternativa
  está a um clique.
  Nada roda em transação (o repositório não usa `beginTransaction` e
  `Json::erro()` encerra a execução), então a ordem é **UPDATE → conferência →
  DELETE**: interrompida no meio, a pior sobra é uma pessoa sem nada apontando
  para ela, que a tela mostra e deixa excluir de novo. Ao contrário, ficaria a
  linha apagada com registros pendurados nela.
- **Rótulo do Salvar** (`Modal.abrir({salvar: {rotulo, perigo}})`): "Salvar"
  descreve mal o gesto que exclui alguém, e o verde diz "siga em frente" bem na
  hora de parar para ler. O `#modal-salvar` é o MESMO elemento em todos os
  modais — como o `#modal-extra` —, então ele é **reposto ao padrão a cada
  abertura**: sem isso o primeiro formulário destrutivo deixaria "Excluir", em
  vermelho, no rodapé de todos os seguintes da sessão. O defeito só aparece no
  modal de DEPOIS, e a bateria o guarda abrindo um segundo formulário.
- **Avisos por e-mail** (`App\Services\Avisos` + `App\Core\Email`): relatório
  semanal na segunda e pendências do dia. `envio_email` é a trava contra
  duplicidade — só conta como enviado o registro com `erro IS NULL`, para uma
  queda do serviço não bloquear o aviso.
  **Quem recebe** (`Avisos::destinatarios`): quem **responde** por alguma ação
  em aberto (`quem_usuario_id`) **e** quem **gere** um negócio com plano
  (pedido do cliente, 2026-11-03: "precisamos garantir que o e-mail vai para o
  gestor do negócio"). Era só a primeira metade, e o
  efeito era duplo: o gestor que não respondia por ação nenhuma não recebia
  nada, e as ações **sem responsável** não geravam e-mail para ninguém, porque
  não há a quem cobrar — justamente as que só o gestor resolve. No bloco do
  negócio cada ação sai com o nome do responsável, ou com "Sem responsável" em
  vermelho.
  **"Gestor do negócio" são DOIS cadastros** (`Avisos::GERE_O_NEGOCIO`), e a
  regra lê os dois: o **vínculo da tela de Usuários** (perfil `GESTOR` mais os
  negócios marcados, em `usuario_negocio`) — que é a forma em uso, a que o
  cliente mostrou ao pedir isto — e o campo **gestor** da tela de Negócios
  (`negocio.gestor_id`), hoje vazio na base. Ler só um deixaria o aviso
  dependendo de qual tela alguém usou, e foi exatamente esse o erro da primeira
  versão deste trabalho: ela lia só o campo, e em produção não havia nenhum
  preenchido — o e-mail não chegaria a gestor nenhum, sem erro em lugar
  algum. **LEITURA não entra** pelo vínculo (o perfil existe para quem
  acompanha sem responder), e **ADMIN/CONTROLADORIA/DIREÇÃO** também não: eles
  enxergam todos os negócios e receberiam o plano inteiro da cooperativa todo
  dia — quem administra já tem o relatório do disparo. Consequência a saber:
  **todos** os gestores vinculados ao mesmo negócio recebem a mesma lista. Se
  um dia a casa quiser um responsável único por negócio, o caminho é preencher
  o campo da tela de Negócios e estreitar a regra para ele.
  **Uma pessoa, uma mensagem.** Quem é gestor e responsável recebe UM e-mail
  com as duas partes (a carteira dele primeiro, depois o bloco do negócio,
  separados por um filete), e a ação que está nos dois lugares aparece só na
  carteira. Não é arrumação: a chave única de `envio_email` é (tipo,
  referência, usuário), então a segunda mensagem do dia sobrescreveria o
  registro da primeira. `itens` conta as duas listas.
  O recorte por `n.gestor_id` **é** a autorização para ver o plano do negócio,
  e por isso a consulta do bloco não repete a cláusula de escopo da consulta da
  carteira (aquela existe porque um nome digitado à mão no "Quem?" vazaria o
  plano de um negócio para alguém de outro). Provas: bateria de e-mail, §7 e §8.
  **A trava vale para o agendamento, não para o botão.** `Avisos::despachar`
  tem `$forcar`, ligado só por `RelatorioController::despacharAvisos`: quem
  clica é um ADMIN que quer o e-mail agora — para conferir o conteúdo, ou porque
  a pessoa apagou o de mais cedo — e um botão que responde "já enviado" e não faz
  nada deixa o sistema sem caminho nenhum para reenviar. O cron **nunca** força:
  ele roda sozinho e sem ninguém olhando, e sem a trava um agendamento a cada
  cinco minutos viraria doze e-mails por hora para gente de verdade. O reenvio
  atualiza `enviado_em` (a linha passa a valer pelo ÚLTIMO disparo) e é contado
  em `reenviados`, separado de `enviados` — senão o alerta da tela diria
  "1 enviado" para o primeiro clique e para o décimo. A assimetria é provada na
  bateria de e-mail (§5) com um dublê estático de `Database`, sem banco e sem
  massa: `Avisos` só fala com o banco por método estático, então a classe
  declarada antes do `require` substitui a tabela inteira.
  **Relatório do disparo** (`tipo = 'RESUMO'` em `envio_email`): depois de cada
  rodada de avisos, quem tem perfil **ADMIN** recebe um e-mail com o que acabou
  de sair (incluindo o motivo de cada falha) e a **carteira por responsável** —
  total, abertas, atrasadas, vencem hoje, concluídas — mais a quebra **por
  situação**, sempre com o percentual **ao lado do número absoluto**: "100%
  atrasadas" de uma ação e de quarenta pedem providências diferentes. Ele só sai
  quando **alguma coisa foi disparada**; um relatório diário de "nada aconteceu"
  ensina a ignorar o remetente, e aí o dia em que algo falha passa junto. Três
  decisões da consulta (`Avisos::carteira`): entra TODA ação, não só a do dia;
  "atrasada" é medida pela **data**, o mesmo critério da cobrança, e não pelo
  status `ATRASADO`, que é reconciliado na leitura das telas e no horário do
  cron pode estar velho; e ação **sem responsável** ganha linha própria, porque
  ela não recebe cobrança nenhuma e some de todos os outros relatórios.
  O `RESUMO` precisou de tipo próprio no ENUM: sem ele, colidiria com o aviso do
  próprio admin na chave (tipo, referência, usuário).
  Disparo por cron (`php cli/notificar.php`) ou pelo botão do Relatório.
  **Dois caminhos de envio**: SMTP na mão (EHLO/STARTTLS/AUTH LOGIN) e **API
  sobre HTTPS** (`EMAIL_API_CHAVE` + `EMAIL_API_URL`, formato da API
  transacional do Brevo). A API tem **precedência**: quem definiu a chave já
  descobriu que a porta não abre, e tentar o SMTP antes custaria 20s de espera
  por destinatário para terminar no mesmo tempo esgotado.
  O segundo caminho não é luxo — **no Railway as portas de e-mail são
  bloqueadas** (medido: 587, 465 e 2525 dão tempo esgotado, a 443 abre na hora),
  e ali *nenhum* servidor de e-mail é alcançável, nem o do próprio domínio.
  Quem separa as causas é `php cli/notificar.php diagnostico`: imprime a
  configuração (**a senha e a chave nunca**, só se estão definidas e o
  tamanho), resolve o DNS, tenta as portas com a 443 como referência e conclui.
  A referência é o que distingue "SMTP bloqueado" de "contêiner sem rede".
  Erro de envio vira exceção com a resposta do serviço, e a tela **mostra o
  motivo** agrupado por mensagem (não só a contagem): "2 falha(s)" mandava
  procurar em log do provedor uma informação que já vinha na resposta, e as
  causas prováveis pedem providências opostas.
- Cartões de projeto/iniciativa/ação mostram só título e situação; o resto vai
  atrás de uma **seta** (`botaoMais`, um chevron que gira com o `aria-expanded`;
  o significado fica no `aria-label`/`title`). Era o texto "mostrar mais", que
  na linha do cartão de ação disputava largura com o selo de situação e a barra
  de progresso — doze caracteres ali saíam da barra, que é a peça que se lê de
  relance. O mesmo botão serve aos três níveis: dois jeitos de expandir na mesma
  tela seriam duas coisas para aprender.
- **O cartão de ação tem cinco linhas**, nessa ordem: (1) situação, barra de
  progresso e a seta, alinhadas pelo centro; (2) o **quê**; (3) o **como**;
  (4) os metadados — **Prazo · Quem · Prioridade**, e depois o que houver de
  repetição, onde, por quê e quanto; (5) o rodapé, com **Comentários à
  esquerda** e **✎ ×  à direita**. Da linha 3 em diante fica atrás da seta.
  O "como" saiu do amontoado de metadados e ganhou linha própria porque ele e o
  "o quê" **são** a ação — o que se faz e por onde —, e no meio de sete campos
  separados por ponto o caminho virava rodapé. Na linha 1, quem cede largura é a
  **barra** (`flex-grow`), nunca o selo nem a seta: ela é a única peça que se lê
  por proporção, e as outras duas viram texto cortado. As barras de progresso usam sempre o mesmo
  estilo (`.faixa-progresso` para leitura, `input[type=range].faixa-verde`
  para ajuste) com **passo 5 nas três pontas** — barra do cartão, campo do
  modal e servidor (`arredondarProgresso`), com o migrate normalizando o
  legado. Passo diferente entre elas faz o range do navegador "encaixar" o
  valor e a tela divergir do banco a cada salvamento.
- **Duplo clique no cartão abre a edição** daquele nível (duplo toque no
  celular), atalho para o ✎ que mora atrás do “mostrar mais”. O listener vai em
  **cada cartão de projeto**, nunca na seção: `el` sobrevive aos
  recarregamentos e um listener nele empilharia uma cópia por `carregar()`. A
  resolução é do **mais interno para o mais externo** (ação → iniciativa →
  projeto), porque os três níveis são aninhados no DOM. Botão, link, a barra de
  progresso e os comentários dentro do cartão não viram atalho; a seleção de texto do
  duplo clique é limpa antes de abrir o modal. Os cartões levam
  `touch-action: manipulation`, senão o iOS trata o segundo toque como zoom e o
  `dblclick` não chega.
- **Campos da ação numa lista só** (`camposAcao` + `valoresNovaAcao` +
  `transformarAcao`): os dois formulários que escrevem uma ação — o cadastro e o
  direcionamento de uma ideia da coleta — usam a MESMA lista. Escritos
  separados, divergiram: o direcionamento pedia só o quê/quem/prioridade e
  criava a ação sem como, prazo, repetição, custo nem status, obrigando a
  reabri-la no cadastro para completá-la.
  Ordem (pedido do cliente, com mockup): **o quê, como, quem**, a **caixa da
  repetição**, a **linha** de prioridade e status e, por último, os **ganhos
  previstos**. "Quem?" não estava na ordem pedida originalmente e ficou logo
  depois do "Como?": é de `quem_usuario_id` que saem os avisos por e-mail e o
  filtro de "minhas ações" — sem ele a ação não tem dono. Os ganhos vão por
  último por serem o único campo opcional: quem só descreve a ação chega ao
  Salvar sem passar por ele.
  **O prazo mora DENTRO da caixa da repetição**, e não é arrumação: é a
  repetição que decide QUAL prazo existe. Sem repetição aparece "Quando? (Prazo
  de Execução)", com início e fim previsto; toda semana ou todo mês, aparecem os
  dias e, numa fileira só, as **datas de início e fim da repetição**. Ter os
  dois prazos na tela fazia o usuário preencher um "fim previsto" que a
  primeira conclusão descartava.
  **Obrigatórios: o quê, como, quem e o período** — os quatro recusados em
  `ProjetoController::salvarDesdobramento`, não só marcados na tela. Ação sem
  caminho e sem prazo não é plano, e o prazo é o que alimenta o atraso
  automático, os avisos e o painel. A data fim da repetição NÃO entra nessa
  lista: em branco ela significa "sem prazo para terminar". A de INÍCIO entra,
  mas nasce preenchida com hoje — obrigatório que abre vazio faria toda ação
  recorrente começar com um erro na tela. Consequência para
  quem for mexer: ação antiga sem "como" ou sem datas passa a exigi-los na
  próxima vez que alguém abrir e salvar.
  **"Quanto custa?" virou "Ganhos previstos (R$)"** (pedido do cliente). A
  coluna continua sendo `quanto`: renomeá-la seria migração com alcance em todo
  o plano de ação para uma mudança de rótulo. Fica o aviso de que o SENTIDO
  mudou — os valores já cadastrados foram digitados como custo.
- **A PILHA de cabeçalhos**, de cima para baixo: topbar → cabeçalho de Projetos
  → cabeçalho do **projeto** (`.projeto-cabeca-fixa`) → as **frentes já
  percorridas** (`.iniciativa-cabeca`), **empilhadas**. Cada degrau soma a
  altura do anterior, e as alturas variáveis são **medidas**
  (`medirCabecalhosProjeto`): `--altura-cabecalho` por seção
  (`Diag.ligarCabecalhoFixo(el, '.cabecalho-projetos')` — o helper das análises
  ganhou o seletor como parâmetro), `--altura-projeto` **por cartão** (o selo de
  atraso, o "Prioritário" e o nome que quebra mudam a altura de um projeto para
  o outro; uma média só erraria em todos menos num) e `--desloca-frente` **por
  frente** — a soma dos cabeçalhos de frente acima dela.
  **Dentro do projeto as frentes ACUMULAM** (decisão do cliente, revertendo o
  "uma frente por vez" anterior): cada cabeçalho de frente fica grudado até o
  bloco do projeto acabar, e só o projeto seguinte varre a pilha. **Projeto não
  empilha embaixo de projeto**: todos usam o mesmo `top` e cada um é limitado ao
  próprio cartão, então o novo substitui o anterior na mesma linha. O custo é
  assumido: projeto de muitas frentes gasta uma faixa de tela por frente
  percorrida. Quem permite a pilha é a `.iniciativa` com **`display: contents`**
  — sticky só se move dentro do bloco PAI, e com a caixa da frente no meio cada
  cabeçalho grudava apenas enquanto o próprio bloco estava na tela; sem a caixa,
  o limite passa a ser `.iniciativas-projeto` inteiro. O elemento segue no DOM
  (`[data-iniciativa]`, duplo clique e `closest()` continuam valendo), mas
  filete verde/recuo foram para o container e o respiro entre frentes para o
  último bloco visível de cada uma — **nunca margem no cabeçalho sticky**, que
  viraria fresta transparente na pilha.
  O **`z-index` desce conforme se desce na pilha** — Projetos 20, projeto 15,
  frentes de 14 para baixo (em linha, pelo JS, piso 1: sempre acima dos cartões)
  —, para cada um passar POR BAIXO do de cima ao se encontrarem; invertido, a
  frente que sai no fim do bloco cobriria a de cima em vez de deslizar por
  baixo dela.
  Três cuidados separam "grudado" de "vazando": fundo **opaco** e igual ao do
  cartão, margens negativas cobrindo o recuo do bloco (senão sobra faixa
  transparente à esquerda e o texto das ações passa por ali) e a ordem de
  camadas acima. O que **não** se faz é pôr `overflow: hidden` num ancestral
  para "cortar" o conteúdo: qualquer ancestral com overflow vira o scrollport do
  sticky, e o cabeçalho passa a grudar numa caixa que não rola — ou seja, nunca.
  Quem esconde o que passa por baixo é o fundo opaco.
- **O cabeçalho de Projetos gruda** abaixo da topbar (`.cabecalho-projetos`,
  `top: var(--topo-app)`, fundo sólido e `z-index: 20`, o mesmo mecanismo do
  cabeçalho da GUT): os três botões de nível são o controle que se usa LENDO a
  lista, e trocar de visão no quinto projeto obrigava a subir a página inteira.
  O parágrafo de instruções fica **fora** do bloco fixo de propósito — ele se lê
  uma vez, e grudado custaria uma faixa de tela em toda rolagem, para sempre.
  As margens negativas cobrem a sarjeta do container, senão a lista aparece
  pelas beiradas ao passar por baixo.
- **Excluir ação, frente ou projeto pergunta o destino das ORIGENS**
  (2026-09-03, pedido do cliente): quando alguma ação nasceu de um fator, item
  de cenário, cruzamento ou ideia da Coleta, a tela abre um modal (nunca
  `confirm()`) com duas saídas — **devolver** à fila de "aguardando plano de
  ação" (o de sempre: a FK SET NULL devolve fator/cenário/cruzamento sozinha,
  a ideia fica ACEITA sem destino) ou **tirar de vez** (a marca `acao_em` e o
  vínculo somem ANTES do DELETE, e a ideia volta a SELECIONADO sem destino,
  como o "Desmarcar" da Coleta). A chave é `origens` no corpo das três rotas
  de exclusão (`ProjetoController::destinoDasOrigens`); ausente vale
  `devolver`, valor desconhecido é recusado. A listagem de projetos traz
  `origens` por ação — é o número que decide se há diálogo: ação sem origem
  exclui com o `confirm` de sempre. A própria fila ganhou o **×** que tira a
  pendência de vez (`tirarDaFila`: o `plano-acao` com `marcar:false` de cada
  origem, `reabrir` na Coleta). Provas: funcional 9k e `provasExcluirComOrigens`.
- **Pesquisa do plano de ação** (`.filtro-acoes`, no cabeçalho fixo): palavra e
  situação. A palavra casa com o texto do cartão da ação **e com os títulos da
  frente e do projeto**, e o resultado mostra os três níveis juntos; a situação
  casa pelo código (`data-status`), nunca pelo rótulo. É **filtro de DOM, não
  recarga** (`aplicarFiltro`): repintar mataria o foco de quem digita. O estado
  (`filtroTexto`/`filtroStatus`) mora na seção e o `carregar()` reaplica ao
  terminar. Com filtro ativo os acordeões **abrem à força** (resultado dentro de
  frente recolhida é resultado invisível) e, ao limpar, o recolhimento volta dos
  conjuntos, que o filtro nunca altera. Frente escondida zera o cabeçalho e o
  ResizeObserver reempilha a pilha sozinho. O campo é enxuto de propósito
  (11rem; no celular a dupla toma a linha inteira) — mora no cabeçalho fixo, e
  cada rem ali é tela roubada da lista o tempo todo.
  **A pessoa entra por DOIS caminhos, e eles não são redundantes.** A palavra
  passou a casar também com o **nome e o e-mail** de quem responde pela ação: é
  o caminho largo, e quem digita "Ana" acha as ações dela sem saber onde o nome
  aparece na tela. O preço é o falso positivo — "ana" está dentro de "semana", e
  a reunião semanal de outra pessoa vem junto. O **responsável**
  (`filtroResponsavel`, `[data-filtro-responsavel]`) é o caminho exato: casa SÓ
  contra quem responde, nunca contra o texto da ação. Quem "simplificar" fazendo
  os dois compartilharem o mesmo casamento deixa a tela funcionando e a precisão
  some — é o que a bateria guarda.
  O controle é `<input type="search" list=…>` com `<datalist>`: dá para escolher
  da lista **ou digitar parte do nome**, que é o que se faz sem lembrar a
  grafia. `<select>` fechado obrigaria a caçar a pessoa numa lista longa; texto
  puro não diria quem existe. Ele escuta **`input`, não `change`** — escolher da
  lista dispara os dois, mas digitar só dispara `input`, e com `change` quem
  digita ficava sem filtro até sair do campo.
  A lista (`pessoasParaFiltro`) soma DUAS fontes: quem **tem ação no plano**
  (única que traz o e-mail, e que inclui quem já foi desativado mas ainda
  carrega ação — justamente as que precisam ser reatribuídas) e os
  **responsáveis ativos** de `/api/responsaveis` (só nomes), para quem ainda não
  recebeu nada aparecer e a escolha devolver tela vazia, que é a resposta certa.
  A chave é o nome NORMALIZADO: as duas fontes escrevem a mesma pessoa com
  acentuação diferente, e sem normalizar ela entrava duas vezes.
  **«Sem usuário» é a primeira opção**, fixa (`ROTULO_SEM_DONO`): a ação órfã
  não é cobrada de ninguém. O rótulo é a mesma constante que o compara — a caixa
  é de texto livre, o item escreve nela o que volta para o filtro, e um rótulo
  escrito num lugar e comparado em outro deixaria de casar na primeira revisão
  de redação. Ele casa pelo rótulo INTEIRO, não por pedaço, senão digitar "sem"
  trocaria o sentido do filtro no meio da palavra.
  O que o filtro compara é o **`data-quem` do cartão** (`chaveQuem`: nome e
  e-mail normalizados, vazio quando não há dono) — o e-mail não está escrito na
  tela, então lê-lo do texto visível nunca o encontraria. O e-mail vem do
  servidor em `desdobramento.quem_email` (LEFT JOIN em `ProjetoController`), e
  não de `/api/usuarios`: aquela rota é exclusiva de ADMIN, e o gestor que
  precisa do mapeamento não a alcança.
  O placeholder da palavra é curto ("Palavra ou pessoa…") porque em 11rem o
  texto é cortado no meio: "Pesquisar palavra, pessoa ou e-mail…" morria em
  "pessoa ou e-", que promete pior do que não prometer. O resto mora no `title`.
  Armadilha da bateria já paga: **`page.fill(campo, '')` é NO-OP** num campo que
  já tem texto — o Chromium não apaga a seleção quando o texto inserido é vazio.
  A prova seguia com o filtro anterior de pé e ficava verde pelo motivo errado.
  Limpar é `ControlOrMeta+A` + `Backspace`, que é o que o usuário faz.
- **Três níveis de recolhimento** (`nivelAtual` / `aplicarNivel` /
  `pintarNiveis`): **Ações · Frentes · Projetos**, no lugar do "Recolher tudo"
  que só tinha os extremos. "Frentes" é o nível que faltava — esconde as ações e
  mantém projetos e frentes com os seus percentuais. Recolher a iniciativa já
  era o que escondia as ações dela; o grupo só dá um toque para chegar lá. Com o
  usuário abrindo/fechando itens à mão, `nivelAtual` devolve vazio e **nenhum
  botão fica aceso** — melhor que um botão mentindo. Os acordeões chamam
  `pintarNiveis`: eles mexem no DOM sem recarregar a seção, e sem isso o grupo
  seguiria marcando "Ações" com as ações já escondidas.
  **Vale na TABELA também** (pedido do cliente, 2026-11-09), e pelo **mesmo
  estado**: `projetosFechados`/`iniciativasFechadas` são lidos pelos dois modos,
  então recolher num e trocar para o outro mostra a mesma coisa recolhida — um
  segundo estado faria o mesmo plano estar aberto num modo e fechado no outro,
  e troca-se de modo justamente para ver o mesmo de outro jeito. No **quadro**
  não existe: lá o agrupamento é por situação, e "recolher até frentes" não quer
  dizer nada.
  Na tabela, recolhido é **desenhado e escondido por classe**
  (`.linha-recolhida`), nunca omitido do HTML. Omitir seria mais simples e
  quebraria a pesquisa: `filtrarTabela` varre as linhas que existem, e uma ação
  dentro de um projeto recolhido não seria achada — a pessoa procuraria o que
  está ali e leria "Nenhuma ação encontrada". E a classe é **própria**, não
  `d-none`: este já tem dono na tabela, que é o filtro, e com um só limpar a
  pesquisa reabriria o que estava recolhido. Com pesquisa ativa o recolhimento
  sai da frente (o mesmo `ativo ? … : …` da lista) e volta sozinho ao limpar,
  lido de `data-recolhida`, escrito na pintura — a restauração não recalcula
  estado nenhum. «Sem frente de trabalho» não tem id para entrar nos conjuntos
  e segue o **nível derivado**; uma chave sintética resolveria o desenho e
  desacertaria o botão num projeto sem frente nenhuma, onde `nivelAtual` não tem
  frente para olhar.
- **Resumo por situação** (`resumoStatus(acoes, apenas)`): nos cabeçalhos do
  projeto **e** da frente vai só o **atraso** (`apenas: ['ATRASADO']`) — quantas
  ações estão fora do prazo e quanto isso é do total daquele nível. A pergunta
  do cabeçalho é uma só; a distribuição inteira mora no **popover do título**, a
  um passar de mouse. O denominador é sempre o TOTAL do nível, mesmo com
  `apenas`: no projeto, todas as ações (as frentes somadas); na frente, as dela
  — as mesmas 2 atrasadas dão 33% num e 67% no outro, e trocar a base é defeito
  invisível.
  O cabeçalho da frente **não tem mais o selo de situação** ("Aberta"): a seta
  ao lado do nome já diz se ela está aberta ou recolhida, e a situação cadastrada
  passou para o rodapé do popover dela — tirada de lá, ela só existiria no
  formulário de edição.
  A base do percentual é o nível em que ele está — no projeto, todas as ações
  (as frentes somadas); na frente, as dela. Trocar a base é defeito invisível:
  os selos continuam plausíveis dizendo outra coisa, e é o que a bateria guarda.
  No cabeçalho do projeto esse é o **único** selo: o de situação agregada saiu
  de lá, porque dizia "Atrasado" ao lado de "Atrasada: 1 (20%)" — a mesma
  notícia duas vezes, uma delas sem o tamanho. A média continua na barra logo
  abaixo.
  Situação **sem nenhuma ação não vira selo com zero** — numa fila de sete, seis
  zerados, o que importa se perde no meio. Vale para o projeto: **sem atraso,
  nenhum selo**; a ausência é a boa notícia, e um "Atrasada: 0 (0%)" em toda
  linha treinaria o olho a pular justamente o selo que importa. O percentual é arredondado e pode
  somar 99% ou 101%: a contagem é que manda, e o `title` traz "N de T ações".
  **O título do projeto e o da frente abrem um popover** com a distribuição
  inteira (`conteudoPopover` + `ligarPopoversResumo`, Popover do Bootstrap):
  nome da situação à ESQUERDA e contagem com percentual à DIREITA, em coluna —
  em linha corrida o olho procurava o número no meio do texto, e os números são
  o que se compara entre linhas. Duas armadilhas pagas: o sanitizador do
  Bootstrap **descarta `style`** do conteúdo, então a cor de cada situação vem
  por CLASSE (`.st-ATRASADO` e irmãs, no CSS) — de estilo em linha ela sumiria
  só dentro do balão; e as instâncias são **descartadas a cada pintura**, porque
  o balão mora no `<body>` e sobrevive à troca do `innerHTML` — sem o `dispose`,
  uma tarde de uso empilha dezenas deles fora da tela.
  A cor sai de `CORES_STATUS`, que é a MESMA leitura de `STATUS_ACAO` em hexa —
  a regra da GUT (a cor junta, a forma separa): o selo do cartão é sólido, o do
  resumo é claro com um ponto, porque vários sólidos lado a lado viram parede.
  O `"N atrasada(s)"` saiu do panorama por isso: o resumo diz o mesmo com o
  percentual junto, e dizer duas vezes obrigava a conferir se batiam.
- **Panorama de execução** (`panorama()`): barra da média + percentual. É o **mesmo bloco** no projeto e na iniciativa — escritos
  separados, os dois níveis divergiriam na primeira mudança de regra.
  `atualizarMedias()` recalcula os **dois** níveis ao arrastar a barra de uma
  ação, lendo os valores que estão na tela (a ação recém-arrastada precisa
  entrar na conta).
- **A tela tem TRÊS MODOS** (2026-10-27, tema 12 do backlog): **Lista**,
  **Tabela** e **Quadro**, num seletor no cabeçalho. O modo é escolha de
  PESSOA — vai no mesmo armazém da seção e do negócio
  (`App.guardarLugar`/`lugarGuardado`, chave `pe_plano_modo`) e é lido com
  validação, caindo na lista quando o valor não é um dos três. A **lista é o
  padrão**, porque é a leitura da reunião de acompanhamento; os níveis de
  recolhimento ("Mostrar até") aparecem na lista **e na tabela**, que são as
  duas com a árvore projeto → frente → ação, e não no quadro, que agrupa por
  situação.
  - **Na tabela, o degrau dos três níveis é de COLUNA** (pedido do cliente,
    2026-11-09: "endentação para evidenciar que as frentes pertencem a um
    projeto e uma ação pertence a uma frente" e, na volta seguinte, "a
    endentação não deve ser aplicada ao texto e sim na coluna referente").
    São duas colunas estreitas e vazias à esquerda (`col-recuo`, `RECUOS = 2`
    em `tabela5w2h`): o projeto as atravessa com o `colspan` do título, a
    frente deixa uma e a ação deixa as duas. Com `padding` dentro da célula —
    que foi a primeira tentativa — o recuo saía da largura da frase: a mesma
    coluna "O quê" tinha texto começando em pontos diferentes e quebrando em
    alturas diferentes conforme o nível. Antes disso nem degrau havia: a regra
    da ação caía no mesmo `td:first-child` da frente e **substituía** o recuo
    em vez de somar, então os dois títulos nasciam no mesmo pixel e a tabela
    mostrava dois níveis onde há três. A bateria mede as duas coisas — a
    posição de cada nível **e** quantas células de recuo cada linha tem, que é
    o que impede uma volta ao `padding`.
  - A **pesquisa decide num lugar só** (`criteriosFiltro` + `acaoBate`), e cada
    modo aplica o resultado à sua maneira: a lista esconde nós da árvore, a
    tabela esconde linhas e recolhe o grupo que ficou vazio, o quadro esconde
    fichas e reconta as colunas. Escritas separadas, as três divergiriam na
    primeira correção — e o sintoma seria "a pesquisa acha num modo e não acha
    no outro", que ninguém sabe depurar.
  - **O dossiê fixa a lista** (`vistaDoDocumento`). Ele fotografa o
    `innerHTML` desta seção, e sem fixar o modo o mesmo documento sairia em
    tabela para quem deixou a tabela escolhida — duas folhas diferentes do
    mesmo plano, sem nada na página dizendo por quê. É a mesma razão pela qual
    ele já zerava os filtros.
  - **Na TABELA, a situação e a prioridade ficam EMBAIXO da data** (pedido do
    cliente, 2026-11-03), e a coluna "Situação" **não existe mais**. São sete
    colunas: o quê, como, quem, quando, ganhos, progresso e a das ações. Prazo,
    situação e prioridade respondem à mesma pergunta ("quando, em que pé, e o
    quanto urge") e cabem numa célula só — foi assim que a prioridade, que até
    então só aparecia no cartão da lista, entrou sem abrir uma oitava coluna.
    Duas consequências de implementação: (1) a cor da prioridade no selo **não**
    é a da faixa do cartão — o dourado da marca mede 3,10:1 no branco, e letra
    miúda pede 4,5:1, então `PRIORIDADES` tem uma terceira cor, medida, só para
    texto; (2) a tabela deixou de ser montada de dois jeitos conforme a largura,
    e com isso foi-se o `matchMedia` que a repintava ao girar o aparelho, que
    existia porque `colspan` é atributo e não acompanha a CSS. A montagem
    anterior (2026-11-02), com o selo dentro do "o quê" e só no celular, foi
    substituída por esta.
  - **No QUADRO, "No prazo" e "Atrasada" não recebem ficha.** As duas saem da
    data-limite e são reescritas a cada leitura por
    `Consolidacao::sincronizarAtrasos`; só as outras cinco situações são
    manuais (`STATUS_MANUAIS`). Aceitar o arraste nelas gravaria uma situação
    que o servidor desfaz no carregamento seguinte, **em silêncio**. Elas
    levam um selo "auto" que diz isso a quem passa o mouse. A gravação das
    outras vai pela rota do PROGRESSO, que já aceita um `status` opcional e
    encaminha o reagendamento da ação recorrente — um UPDATE cru de situação
    pularia essa regra, e a ação "concluiria" sem nunca reabrir.
  - O arraste do quadro é HTML5, que **não existe no toque**: no celular a
    ficha se edita pelo duplo toque e as colunas rolam uma a uma. Trocar por
    arraste de ponteiro é possível (é o que as fichas da nuvem fazem) e ficou
    de fora por custo.
  - **A opção A da maquete — mestre-detalhe, com trilha e gaveta — foi
    construída e descartada.** Ela está na branch
    `claude/plano-acao-trilha-gaveta` (`2da9bfe`), incompleta e sem bateria.
    A maquete clicável (`https://claude.ai/artifact/7fscdG2uz4mdnZGFcQtgDw`)
    descreve aquele desenho, não este: leia-a como história, não como contrato.
- **Projeção de Resultados** (`projecao.js`, `ProjecaoController`,
  `GET /api/projecao`) é a DRE gerencial do ano dentro do sistema: **realizado**
  dos meses fechados, **projetado** dos meses que faltam pelo orçamento lançado,
  e a **projeção** do ano, que é a soma. Pedido do cliente em 2026-11-05, com a
  planilha "PECUARIA - SIMULADOR Oficial" como maquete; é a **fatia 1** do tema
  13 de `docs/BACKLOG-EVOLUCAO.md` — a coluna de PROPOSTA do ano de planejamento
  (por valor ou por % sobre a projeção, nos modos negócio e filial) é das fatias
  seguintes, e por isso esta tela é só de leitura.
  **O corte do fechamento é dado, não cálculo de tela.** `dre_fechamento` guarda
  até que mês o ano fechou, e quem escreve é a carga: `CargaDre` **recusa** um
  mês declarado fechado cujo rateio consolidado seja zero. Rateio é a última
  etapa do fechamento contábil, e mês sem rateio é mês ABERTO — o realizado dele
  está incompleto e muda sozinho. Em 05/11/2026 isso era **outubro** (R$ 373,2 mi
  lançados e Rateios = 0; a planilha do cliente o trazia como realizado). Em
  **17/11/2026 outubro fechou** (ROL R$ 356,7 mi — o realizado se moveu ao
  fechar —, rateios −R$ 9,77 mi) e o corte passou a 10; **novembro** é o mês
  aberto da vez (R$ 171 mi lançados, rateio zero). O consolidado decide, e
  não cada negócio: a Usina Fotovoltaica não tem rateio em mês nenhum e,
  julgada sozinha, reprovaria o ano inteiro.
  **O ano de planejamento é o do último fechamento CARREGADO + 1** — não o
  relógio (a tela viraria de ano em 1º de janeiro com dezembro ainda aberto) e
  não o `ciclo.ano_base` (que fica parado em 2026 enquanto os fechamentos
  avançam). **Confirmado pelo cliente em 2026-11-05**, junto com as duas
  decisões seguintes: não são escolha de implementação a revisar, são regra
  acordada.
  **A A.V. é sobre a ROL**, e cada coluna usa a ROL dela: a margem do realizado
  sobre a receita realizada, a do projetado sobre a projetada (confirmado pelo
  cliente em 2026-11-05). **Duas casas decimais** no A.V. (projeção e proposta) e nas três
  linhas de % em todas as colunas, Desafio inclusive (pedido do cliente, 2026-11-30); e desde
  2026-12-01 **todo percentual da Projeção e do Painel** ("tudo que for um percentual, transforme
  com 2 casas decimais"): `SecaoProjecao.pct` tem duas casas por padrão (Reajuste, variações,
  premissas, diretrizes, pesos). Ficam de fora a meta da direção ("2%", como foi definida), a
  taxa da CBS (quatro casas, é alíquota) e o que a pessoa digitou num campo. E as três linhas
  de percentual (Margem Bruta, Desp./ROL, Margem Líquida) são **calculadas na
  tela** — na extração vêm zeradas, porque no próprio Qlik são fórmula de tela.
  **Os valores são arredondados ao real na extração.** Sobre uma DRE de centenas
  de milhões isso não muda decisão nenhuma, mas muda a PROVA: a coluna da
  projeção soma doze valores arredondados por linha, e a diferença acumulada
  chegou a R$ 4 num negócio. Por isso as identidades da DRE são conferidas com
  tolerância de R$ 20, e não de centavos — erro de conta não cabe aí dentro.
  **A PROPOSTA do ano de planejamento (fatia 2)** é lançada na coluna da direita:
  `projecao` (uma por negócio e ano) e `projecao_valor` (o que foi lançado,
  linha a linha). Quem recebe lançamento é a **subconta**; o bloco é a soma
  dela, feita no servidor (`App\Services\Projecao::aplicar`) — aceitar
  lançamento no bloco deixaria a linha de despesas valendo um total diferente
  da soma das despesas logo abaixo, as duas na mesma tela. A célula aceita
  `1.500.000` **ou** `12%` (crescimento sobre a projeção), e o que fica gravado
  é **o que foi digitado**, nunca os dois: com os dois, a recarga do fechamento
  seguinte os faria divergir e ninguém saberia qual deles valia.
  **O percentual tem célula própria: a coluna Reajuste**, que é a coluna B da
  planilha do cliente (`PROPOSTA = Projeção × (1 + B%)` — conferido nas 16
  linhas de despesa dela, resíduo de arredondamento de até R$ 134). É a mesma
  `entrada = 'PERCENTUAL'` de sempre, com um lançamento só por linha: a
  **última célula tocada decide** a `entrada`, e a outra passa a ser a conta
  dela. A que espelha sai em cinza-itálico (`.celula-espelhada`) e continua
  editável — sem a marca, não dá para saber se a linha está ancorada num
  percentual, e vai se mexer quando o fechamento andar, ou congelada num valor.
  Antes desta coluna o `%` e o valor disputavam um campo só: quem lançava
  `11,43%` via `11,43%` e o valor não aparecia em lugar nenhum da linha.
  Na coluna de Reajuste o `%` é dispensável, e ali **o ponto é separador
  decimal**, não de milhar: percentual não tem milhar (a faixa do servidor é
  ±1000%) e `11.43` quer dizer 11,43 — tirar o ponto daria 1.143%.
  O vermelho da coluna continua querendo dizer "pior que a projeção", e com
  despesa negativa isso lê certo: reajuste positivo deixa a despesa **mais
  negativa** (a despesa cresce) e sai em vermelho; os −0,61% de uma despesa
  que encolhe, não.
  **A coluna A da planilha não foi copiada** (decisão do cliente em
  2026-11-06): lá ela é um rótulo mesclado que agrupa as despesas à mão, e aqui
  a tabela já agrupa pelo bloco em negrito com as subcontas indentadas. Uma
  coluna de rótulo repetiria o agrupamento e gastaria largura numa tela que já
  tem oito colunas e precisa caber no celular. Pelo mesmo pedido, **o reajuste
  é linha a linha**, sem um % que se aplique ao bloco inteiro de uma vez.
  **Célula vazia é "sem proposta" e vale a PROJEÇÃO** (crescimento zero), não
  zero — zero seria uma proposta de fechar a linha. A tela marca em cinza o que
  está ali por omissão, e apagar a célula devolve a linha a esse estado.
  A derivação mora no servidor pelo mesmo motivo que a agregação das metas:
  refazer a conta no JavaScript seria uma segunda cópia da regra, no idioma
  errado, e a primeira divergência entre as duas apareceria como número na
  reunião. Por isso a gravação devolve a TABELA inteira recalculada, não a
  célula.
  **A trava é de VERSÃO, não cadeado.** `projecao.versao` sobe a cada gravação
  e quem carregou antes é recusado com 409 ("alguém gravou enquanto você
  editava"). Cadeado de item, como o dos formulários, prenderia a projeção
  inteira numa pessoa por vez — e esta tela é uma grade de 33 células, não um
  formulário. É a mesma escolha das células de Metas, que também não tomam
  cadeado.
  **O painel de indicadores (IPCA, PIB e três leituras)** reproduz o bloco da
  esquerda da planilha **no nível consolidado**, e a distinção importa: lá,
  `B11` (IPCA) e `B12` (PIB) são digitados, enquanto `B14` (Cresc. Total) é
  lido da proposta da receita, `B13` (Cresc. Real) é `B14 − B11 − B12` e `B17`
  (% Custos) é lido dos custos — os reajustes por linha de despesa (`B22..B41`)
  também são leitura. No bloco de CADA FILIAL a planilha faz o oposto: ali os
  percentuais são digitados e a proposta sai deles (`AD10 = AA10 * Z14%`) — **e
  é desse papel que o sistema se afasta, por decisão do cliente** (ver abaixo).
  Só IPCA, PIB, o crescimento desejado e o **crescimento das despesas com pessoas** (`PESSOAS`, pedido de 2026-11-17) são gravados (`negocio_premissa`):
  deixar "Cresc. Total" também ser digitado criaria duas fontes para o mesmo
  número — o painel e a célula da receita —, e a divergência entre elas
  apareceria como meta errada na reunião. Quem quer lançar crescimento **da
  proposta** lança **na linha**, que é onde ele vale. Confere com a planilha do
  cliente: IPCA 4,20 + PIB 1,78 e 13,79% na receita dão **Cresc. Real 7,81%** e
  **% Custos 18,70%** — os mesmos números do arquivo dele, e é isso que
  `provasProjecaoPremissas` fixa.
  **As premissas são do NEGÓCIO e de cada ANO, e valem para TODAS as filiais
  dele** (pedido do cliente, 2026-11-16: "quando lançar o PIB e o IPCA, deve
  ficar fixo, gravado, registrado, ou seja, vai servir para o negócio e todas
  as filiais do negócio. Além desses dois campos, precisa ter um percentual de
  crescimento também"; e 2026-11-17: "IPCA, PIB e percentual de crescimento
  desejado devem ser por negócio e por ano"). A planilha tem um IPCA e um PIB
  em cada bloco de filial; o cliente quis um só por negócio e por ano.
  Consequências que não devem ser desfeitas:
  (1) **a filial HERDA** — `premissasPorAno($negocioId, $anos)` não tem parâmetro
  de filial; na filial os três campos aparecem **travados** com o valor do
  negócio, e os três derivados são DELA, calculados das linhas dela com o IPCA e
  o PIB do negócio. Não reintroduza o parâmetro "para respeitar o valor
  antigo": a filial voltaria a ter um IPCA que o negócio não conhece;
  (2) **lançar por filial é RECUSADO pela API** (422, dizendo para lançar no
  negócio), e não redirecionado calado — quem pensa estar ajustando uma filial
  e sobrescreve o negócio inteiro não tem como perceber, porque o número muda em
  todas as telas e a causa não está em nenhuma;
  (3) **o negócio que planeja POR FILIAL também lança as premissas**:
  `editavelAqui` trava a linha do negócio porque ele é a soma das filiais, e
  reaproveitá-la para as premissas bloqueava ali o IPCA e o PIB — só se
  conseguia lançá-los dentro de cada filial, que é exatamente o que o cliente
  quis acabar. A regra é outra, `premissaEditavel`: só o negócio, em qualquer
  modo;
  (4) **cada ANO tem o seu valor**, na tabela `negocio_premissa`
  `(negocio_id, ano, chave)`, do **ano da proposta ao fim do ciclo**
  (`Projecao::anosDasPremissas`, 2027–2035 hoje). A tela tem um seletor de ano
  no painel, e a API aceita `ano` (sem ele vale o da proposta; fora da faixa ou
  não numérico é recusado — um IPCA gravado "no ano errado" não apareceria em
  lugar nenhum). A resposta traz `anos_premissa` e `premissas_por_ano` de uma
  vez, e trocar de ano só repinta o painel;
  (5) **só o ano da PROPOSTA tem leituras** (Cresc. Total, Cresc. Real, % Custos):
  elas saem das linhas da proposta, que só existem para ele. Nos outros anos o
  painel mostra as três entradas e diz por que as leituras não estão ali — três
  "—" pareceriam defeito;
  (6) **premissa de OUTRO ano não mexe na `projecao`**: não há proposta ali para
  versionar, e a projeção carrega modo, versão e trava de edição de uma
  proposta que não existe — criar uma de 2029 só para guardar um IPCA inventaria
  um ano e faria quem lista projeções ver anos fantasma. Por isso mora em
  tabela própria. Lançar no ano da proposta segue marcando a projeção (versão e
  autoria), como sempre.
  **A migração (`Projecao::migrarPremissasParaNegocio`) copia o que o cliente
  JÁ DIGITOU** da tabela antiga, `projecao_premissa` — sem isso o IPCA e o PIB
  que ele lançou sumiriam da tela no deploy. Só a linha do NEGÓCIO
  (`filial_id = 0`) e com o ano da projeção; a linha por filial fica de fora,
  porque promovê-la escolheria, entre as filiais, qual delas manda. **Roda UMA
  vez, sob marca em `carga_conteudo`, e não "sempre, com INSERT IGNORE"**: o
  IGNORE não sobrescreve, mas RESSUSCITA — uma premissa apagada na tabela nova
  voltaria da antiga no deploy seguinte, e ninguém entenderia por quê. A prova
  em PHP documenta isso (a cópia repetida ressuscita) justamente para que
  ninguém tire a marca; e foi conferido à mão: apagado o PIB, o segundo `migrate`
  não o devolveu. **A tabela antiga fica como está, inerte**: nenhuma consulta a
  lê, e uma linha por filial gravada antes de 2026-11-16 continua lá, para quem
  quiser recuperar um valor. Não reintroduza a leitura dela.
  **Percentual de crescimento é POSITIVO** (pedido do cliente, 2026-11-18): IPCA,
  PIB, crescimento desejado e crescimento das despesas com pessoas aceitam de
  **0% a 100%** (`gravarPremissa`). O zero vale — é a decisão de não crescer —,
  o negativo é recusado com "deve ser positivo", pela API e pela tela (que
  recusa antes de enviar e devolve o campo). Esses campos **não** têm a tecla
  "−/+" do celular: ela existe onde o sinal é aceito. Fica de fora a coluna
  **Reajuste** por linha, que continua aceitando negativo — reduzir uma linha é
  decisão legítima, e é outro campo. Premissa negativa que JÁ estava gravada
  continua sendo lida como está (`crescimentosPadrao` a soma), e some quando
  alguém a regrava. Provas: `provasCrescimentoPositivo`.
  **As premissas MOVEM a proposta** (pedido do cliente, 2026-11-18 — a pergunta
  "registro ou motor?" que estava em aberto foi respondida: motor). *"O
  crescimento atual deve considerar o PIB, o IPCA, mais o percentual de
  crescimento desejado"* e *"o percentual de crescimento com despesas com
  pessoas deve impactar somente na linha despesas com pessoa"*. Por omissão —
  onde a linha **não foi lançada** — a **Receita de Vendas (1.1)** cresce
  **IPCA + PIB + crescimento desejado**, SOMADOS (é a conta que o painel desfaz
  ao ler o Cresc. Real = Total − IPCA − PIB, então com a proposta nascida daqui o
  Cresc. Total é a soma dos três e o **Cresc. Real é exatamente o desejado**), e
  as **Despesas com Pessoal (8.5)** crescem **só** o percentual de pessoas — que
  não toca em nenhuma outra linha, e IPCA e PIB também não tocam nela
  (`Projecao::crescimentosPadrao`). **Nenhuma outra linha cresce por omissão**:
  custos, deduções e demais despesas seguem valendo a projeção até alguém lançar
  (não foram pedidos, e inventar uma regra de crescimento para elas mudaria a
  meta sem decisão — a pergunta está feita ao cliente). **O digitado numa linha
  sempre manda.** Premissa ausente não é 0%: sem nenhuma lançada, a linha vale a
  projeção, como sempre valeu. A origem nova é `PREMISSA` (a linha exporta
  `proposta_padrao` com o percentual), e a tela a mostra como o resto do que vale
  por omissão: célula vazia, número no placeholder, reajuste com o percentual no
  placeholder. A filial herda as premissas e o Painel faz a MESMA conta
  (`resumoDosNegocios` lê `negocio_premissa`) — se divergissem, ninguém saberia em
  qual acreditar. **A regra "só o que é digitado é gravado" continua valendo.**
  Provas: `testes/projecao_crescimento.php` (conta de mão: R$ 100 mi × 1,12) e
  `provasCrescimentoPorPremissa` (API, tela, Painel e filial). As suítes da
  MECÂNICA do lançamento (`Proposta`, `Filial`) rodam dentro de
  `comPremissasNeutras`: partem de um negócio sem premissa, ou "célula vazia vale
  a projeção" deixaria de ser verdade na massa.
  Provas em `provasProjecaoPremissasDoNegocio` (navegador: herança, travado,
  recusa da API, modo "por filial", ano, versão, faixa e formato) e em
  `testes/projecao_premissas.php` (a migração e as linhas legadas, que só se
  semeiam no banco). Ambas foram rodadas contra o comportamento antigo e contra
  mutações para ver se falhavam.
  **`ligar()` marca o que já ligou (`data-ligado`).** A tela repinta PEDAÇOS (o
  corpo da tabela, o painel) e religa os ouvintes; sem a marca, um campo que não
  foi repintado ganhava um segundo `blur`, gravava duas vezes e a segunda
  chegava com a versão já velha — o usuário via "alguém gravou enquanto você
  editava" sem ninguém ter gravado. Apareceu na sonda, não na bateria: precisa
  de duas gravações seguidas na mesma tela para nascer.
  **Modo de planejamento, por negócio (fatia 3).** Cada negócio escolhe, e os
  dois modos são os que o cliente descreveu: **Planejar o negócio** (de cima
  para baixo — lança no total e distribui às filiais depois, e **distribuir não
  é requisito para salvar**, por decisão dele) ou **Planejar por filial** (de
  baixo para cima — lança em cada filial e o negócio passa a ser a soma,
  `Projecao::somarFiliais`, que é o `O10 = SUM(AF10, AR10, …)` da planilha).
  No modo negócio a tela ganhava a coluna **A distribuir** (saiu em 2026-11-25, no lugar da coluna Desafio dos administradores; o resíduo segue na API, `distribuido`) (proposta do negócio
  menos a soma das filiais) — ela informa e não trava. No modo filial a linha
  do negócio vira somente-leitura e o servidor **recusa** lançamento nela: dois
  totais discordando na mesma tela é o que esta seção inteira evita.
  **Trocar de modo não apaga lançamento nenhum**: o que foi lançado no negócio
  (`filial_id = 0`) e o que foi lançado em cada filial continuam onde estavam, e
  o modo só diz qual dos dois forma o total. Apagar seria perder trabalho por
  uma troca de visão.
  **A DRE da filial é ACUMULADA** (`dre_valor_filial`), ao contrário da do
  negócio, que é mensal. O motivo é tamanho: são **177 filiais com movimento**
  nos onze negócios (Agropecuárias 78, Cereais 46, Supermercados 22, Pecuária
  6…), e mês a mês isso passa de meio milhão de valores. Em troca, a coluna
  `corte` diz para qual fechamento aqueles números valem, e a carga **recusa**
  um arquivo cujo corte não seja o do `dre_fechamento` — casar realizado de um
  período com orçamento de outro é o erro que isso impede. Quando o corte anda,
  a filial inteira é re-extraída; o negócio, não (lá só chega o mês novo).
  **A carga das filiais confere a soma contra o negócio**, conta a conta, e
  recusa se não fechar (tolerância de R$ 20, arredondamento): uma filial
  faltando passaria despercebida, com cada tela certa e o total errado. Na
  Pecuária isso pegou **Morrinhos**, que tem R$ 1.448 em duas linhas e não está
  na planilha do cliente — sem ela a soma não fechava.
  **Os onze negócios estão carregados por filial, no corte 10** (pedido do cliente,
  18/11/2026: "realizado de jan a out e nov a dez o planejado, para todas as filiais de
  todos os negócios"): Agropecuárias 79, Cereais 42, Supermercados 23, Pecuária 6,
  Leite 5, Rações 5, Combustíveis 4, Resf. Leite 3, Usina 3, UTM 2 e UBS 1 — 173
  filiais. Cada arquivo passou pela prova do resto (o negócio sem as filiais da lista
  dá zero em todas as contas) e pela conferência contra o negócio (maior desvio R$ 6,
  Agropecuárias, conta 8.2). Filiais com resíduo de rateio entram mesmo pequenas (nos
  Supermercados, Passos Maia R$ 71, Braço do Norte R$ 4…): sem elas a soma não fecha.
  Filial com todos os pares 0/0 no corte sai (Agropecuárias e Cereais: Capinzal UBS e
  Loja Campo Alegre, que só têm movimento em nov/dez ou centavos). Sinais estranhos
  ficaram como o Qlik dá e estão no docblock de cada arquivo (custo positivo em
  filiais de Rações e da UTM). Extração: lotes de **5 a 8 filiais** por consulta —
  com outras consultas rodando ao mesmo tempo, 10 estoura os 60 s. A extração é **uma coluna por filial** (dimensão `=If(Nível<=2,
  [Cód Indicador])`, uma medida `realizado/orçado` por filial), em lotes de
  doze — `Concat(Aggr(...))` para trazer todas de uma vez devolve `NaN` neste
  app, e o teto de 50 linhas por chamada obriga a buscar a sobra por paginação
  quando a dimensão traz a linha nula do `Nível>2`.
  **A lista de filiais a extrair sai de um peso, e depois se prova pelo
  resto.** Primeiro ordenam-se as filiais do negócio por |receita| + |resultado|
  + |orçado|; depois uma medida com `[Cód. Filial]-={…as listadas…}` tem de dar
  `0/0` nas 50 contas. É essa segunda medida que fecha o caso: o peso usa três
  agregados e poderia perder uma filial que só tenha movimento em outra conta.
  Filial **zerada no nível da DRE sai da carga** (nos Supermercados, Silo
  Concórdia, Passos Maia e Bela Vista do Toldo; nas Agropecuárias, Capinzal
  UBS): elas aparecem no peso por centavos em linhas de `Nível>2`, e entrar na
  carga só encheria o seletor de filial sem DRE nenhuma.
  **O consolidado no Painel e a Projeção no Dossiê (fatia 4).** O Painel ganha
  duas colunas (projeção do ano e proposta do seguinte, com ROL em cima e
  resultado líquido embaixo) e dois cartões. O cartão **diz de quantos negócios
  é o consolidado** — um consolidado parcial lido como total da cooperativa é o
  erro silencioso que esta seção inteira evita —, e o Corporativo ficava com
  "—", porque a DRE gerencial não tem linha corporativa (ver **O Corporativo é a
  soma dos negócios**, abaixo, que mudou isso em 17/11/2026). A conta do Painel sai de
  `Projecao::resumoDosNegocios`, que usa **as mesmas** `aplicar`/`somarFiliais`
  da tela: se a conta divergisse entre as duas, ninguém saberia em qual
  acreditar. São quatro consultas em lote, e não dezenas — o Painel resolve
  doze planejamentos de uma vez.
  **O Corporativo é a soma dos negócios** (pedido do cliente, 2026-11-17: "traga
  os dados de todos os negócios e consolide o resultado no Corporativo"). A DRE
  gerencial continua sem linha corporativa, então o Corporativo **não é carga**:
  é conta derivada, `ProjecaoController::montarCorporativo`, que soma por conta
  o `montar()` de cada negócio — a MESMA conta da tela dele, com a proposta
  lançada (ou a projeção, onde nada foi lançado). Guardar a soma criaria a
  segunda cópia do número, e a primeira recarga de um negócio a deixaria velha
  sem ninguém ver. Aparece como a primeira opção do seletor de negócio
  (`corp`, só para quem enxerga todos — `Auth::veTudo`, a mesma regra da linha
  do Corporativo no Painel), é **só leitura** (sem campo, modo, filial nem
  premissa: a proposta é decidida nos negócios) e **diz quantos negócios já
  lançaram proposta** — onde nada foi lançado a proposta vale a projeção, e um
  consolidado que não diz isso se lê como a meta da cooperativa. Linha sem
  regra de proposta (Despesas Totais, os percentuais) segue sem regra: somar os
  que têm e calar sobre os que não têm seria inventar o número. No **Painel**,
  a linha do Corporativo mostra essa mesma soma, e **sai das somas do cartão**
  (ele já é a soma dos negócios; com o Corporativo dentro dobraria). No
  **Dossiê**, o contexto Corporativo imprime a Projeção consolidada como página.
  Nota de leitura: o resultado líquido consolidado é **sem participação
  societária** (convenção da controladoria) — não é comparável com as sobras de
  R$ 75 mi que a cooperativa divulga, que as incluem.
  **Pessoas e benefícios** (pedido do cliente, 2026-11-18): cartão na Projeção,
  por NEGÓCIO e por ANO, com o quadro de colaboradores e o que o negócio paga de
  alimentação e de abono. Regras como o cliente as deu: **alimentação R$ 500** por
  colaborador por mês (12 meses); **abono mensal** em duas partes — **R$ 200 de
  assiduidade** (quem cumpre os quesitos) e **R$ 500 de resultado**, pago **só no
  mês em que o negócio atinge o resultado planejado** ("quando não atinge, não
  ganha"). O **quadro vem da DRE** (`Número Funcionarios`, campo da tabela de
  fatos do DRE Gerencial, somado por negócio e mês — `negocio_pessoas_mes`,
  `database/pessoas_*.php`, `CargaPessoas`, carga pedida no chat como a da DRE) e
  a base do planejamento é o **ÚLTIMO mês do ano atual** (dezembro de 2026
  planeja 2027; enquanto dezembro não existe, é novembro, e a base anda sozinha
  quando a carga de dezembro chega — mesmo que o número caia). **A divisão entre
  negócios já está no número** (confirmado pelo cliente: quem trabalha 30/70
  entra em cada negócio pela sua parte, arredondada): o valor é de colaboradores
  EQUIVALENTES e o custo sai direto de `colaboradores × valor`, **sem rateio por
  cima** — ratear de novo dividiria duas vezes. O que o cliente digita
  (`negocio_beneficio`, só o digitado): colaboradores planejados (contratação ou
  desligamento), os três valores e dois percentuais de PREVISÃO (`PCT_ASSIDUIDADE`,
  `PCT_RESULTADO`, padrão 100% = orçamento cheio). O **padrão** (R$ 500/200/500)
  mora em `Projecao::BENEFICIOS_PADRAO`, não no banco: duas fontes para o mesmo
  número. A tela mostra ao lado o **piso** (se o negócio nunca atingir o
  resultado, só alimentação + assiduidade) e o **teto**, porque o abono de
  resultado é o risco que o negócio carrega. **O vale e o abono NÃO entram na proposta**: a DRE não
  tem linha de pessoal separada dos benefícios, e a projeção de Despesas com Pessoal
  (8.5) já pode conter o vale atual — somar R$ 500 × colaboradores × 12 por cima
  dobraria. O cartão é onde o valor com benefícios é PREVISTO; o percentual de
  crescimento das despesas com pessoas, esse sim, move a linha 8.5. Os valores em
  reais (vale R$ 500, abono R$ 200 + R$ 500 = R$ 700 em 2027) ficam no painel das
  premissas, junto com os percentuais. Desde a diretriz de 2027 (ver abaixo), a
  despesa prevista com benefícios É peça da linha 8.5 (`pessoalDaDiretriz`), e
  gravar aqui mexe na versão da proposta e recalcula a DRE. O Corporativo só soma (cartão
  somente leitura). **Fora do escopo, por decisão do cliente:** as áreas de apoio
  (18 Apoio Operacional, 87 pessoas; 20 Administração Matriz, 127) — que a DRE
  traz mas não são negócios — e os negócios sem quadro (Fruticultura, Juros s/
  cota capital, Usina). Quadro de nov/2026: 1.350 nos 10 negócios (1.564 com as
  áreas de apoio). Provas: `testes/pessoas.php` (conta de mão e carga) e
  `provasPessoasEBeneficios` (tela, gravação, Corporativo).
  **Visão do ano e visão realista** (pedido do cliente, 2026-11-18): o quadro do
  artefato "Painel Balanço out/26" dentro da Projeção, **só leitura** — realizado
  até o corte, planejado antes e depois dele, real + plan., planejado do ano,
  diferença, e a **visão realista** dos meses que faltam (em âmbar, porque é
  estimativa da Controladoria e não número do Qlik). No negócio são duas linhas
  (receita bruta e resultado líquido); no Corporativo, um quadro por linha com
  todos os negócios e o total. A regra é a do painel, em `Projecao::visaoRealista`:
  **receita bruta** = planejado dos meses que faltam × aderência até o corte
  (realizado ÷ planejado); **resultado líquido** = planejado + desvio médio
  mensal até o corte × meses que faltam. Só essas duas linhas — estender a
  estimativa às demais exigiria uma regra para custos e despesas que ninguém
  definiu. O total é a **soma** dos negócios, não a regra aplicada ao total (a
  aderência do total não é a média das aderências). `testes/visao_realista.php`
  prova a paridade com o painel **aplicando a regra às entradas que o painel
  usou** (ao centavo, nos 11 negócios) — com os dados do banco há uma diferença
  conhecida de ±R$ 1,7 mil em 6 e 8: entre a extração do painel (15/11) e a carga
  (17/11) o Qlik moveu R$ 8,6 mil de resultado realizado da Fábrica de Rações para
  as Agropecuárias; o total não mudou. **A.V. da proposta**: coluna logo depois da
  Proposta, cada linha sobre a ROL proposta — é ela que diz se a meta preserva a
  margem (diretriz do horizonte 1). Provas: `provasVisaoDoAno`.
  **Seletor de visão no quadro do ano** (pedido do cliente, 2026-11-25): o
  quadro "realizado, planejado e visão realista" cobre seis linhas
  (`Projecao::LINHAS_VISAO_ANO`: 1, 3, 5, 7, 13 e 18). No Corporativo e nos
  grupos, um grupo de botões escolhe a linha (um quadro por vez) e outro, R$ | %,
  troca lucro bruto e resultado líquido pela margem sobre a receita líquida — a
  margem de cada coluna é a linha ÷ a receita líquida da MESMA coluna, inclusive
  o realista, e as diferenças saem em p.p. Escolha em memória
  (`visaoConta`/`visaoPct`). No negócio, as seis linhas e as duas margens numa
  tabela só. **Regra do realista nas linhas novas** (confirmada pelo cliente em
  2026-11-25: "sim, pode manter assim"): receita líquida pela aderência, como a bruta; lucro
  bruto, despesas e antes dos rateios pelo desvio médio, como o líquido — cada
  linha calculada sozinha. Prova: `visao_realista.php` e `provasVisaoDoAno`.
  **Desde 2026-11-27 a quinta linha é "Resultado do negócio (14)"** (cliente:
  "altere a linha resultado antes dos rateios 11 após os impostos pela linha da
  DRE 14, resultado do negócio; essa é a única mudança nessa tabela"): conta
  interna **`15`** (a `14` é "12 - Rateios do negócio"), em `LINHAS_VISAO_ANO`,
  na consulta de `brutosDoAno` e em `LINHAS_VISAO` da tela. Mesma regra do
  realista (desvio médio). Conferido na base: conta 15 = 13 + 14 em todos os
  negócios e meses de 2026. A escada do cartão Desafio (antes dos rateios,
  rateios do negócio, resultado do negócio) não mudou.
  **Desafio extra destacado**: as células editáveis do administrador têm o
  amarelo-claro de "onde se lança" (`#fff6d6`), e o ajustado, o amarelo forte.
  **Detalhe da DRE em três níveis** (pedido do cliente, 2026-11-25, no lugar dos
  botões "Abrir contas reduzidas (nível 3)" e "Recolher subcontas" de 2026-11-18):
  um grupo de três botões acima da tabela, no padrão do "Mostrar até" dos
  Projetos — **Resumo** (nível 1, só os blocos, para ver como a DRE fecha),
  **Lançamento** (nível 2, as subcontas onde se digita) e **Reduzidas** (nível 3,
  as contas reduzidas do realizado em todas as linhas). `SecaoProjecao.nivelDre`
  + `definirNivelDre(n)`; `estaRecolhido()`/`nivel3Aberto()` derivam dele.
  **Sempre abre no Lançamento** ("por padrão sempre abra em nível 2, que é o nível
  de lançamento"): a escolha vale enquanto a página está aberta (repintes e troca
  de negócio), **não vai para o `localStorage`** — as chaves antigas
  `projecao.recolhido`/`projecao.nivel3` não são mais lidas. É só visualização:
  `recolhida` esconde `tr.linha-subconta` por CSS e `nivel3` mostra
  `tr.linha-reduzida`; as linhas continuam no DOM e nenhuma conta muda. No dossiê
  não há botão e o documento sai no nível 2. Prova: `provasRecolherNivel`.
  **Reforma tributária: antes × depois** (pedido do cliente, 2026-11-25): o quadro
  "como é × como fica" (abaixo) saiu do topo da tela e mora junto dos botões da
  DRE, aberto pelo botão `#projecao-tributos-botao` e **fechado de saída**
  (`localStorage['projecao.tributos']`); o × do quadro fecha. Não sai no PDF da
  DRE; no dossiê vai sempre aberto.
  **A faixa "Este negócio planeja no total…" saiu** (pedido do cliente,
  2026-11-25: "parece não fazer sentido além de ocupar um espaço"). `faixaDoModo`
  só fala no negócio que planeja POR FILIAL (onde avisa que se lança na filial) e
  dentro da filial.
  **Valor negativo no celular: a tecla "−/+" (`sinal.js`).** O teclado numérico do
  iPhone (`inputmode="decimal"`) **não tem o sinal de menos**, e quem lançava
  despesa, variação ou resultado negativo pelo celular não podia (pedido do
  cliente, 2026-11-18). Trocar o campo para teclado de texto resolveria o sinal e
  custaria três toques a mais em cada número positivo — a maioria. O campo que
  aceita negativo leva `data-sinal` (Projeção: proposta, reajuste e premissas;
  Metas: as células) e, **só em tela de toque** (`pointer: coarse`) e enquanto
  tem o foco, ganha uma tecla flutuante ao lado. Ela inverte o sinal do texto
  em `pointerdown` com `preventDefault` — **não pode tirar o foco**, porque a
  gravação mora no `blur` e gravaria o valor pela metade. Fica de fora o campo de
  dinheiro dos formulários (`.campo-moeda`): o filtro dele recusa o sinal de
  propósito, porque ali negativo é erro. Campo novo que aceite negativo: ponha
  `data-sinal`; sem ele o celular volta a não ter como lançá-lo.
  **O negócio da Projeção é o do MENU, na tela e no dossiê** (pedido do cliente,
  2026-11-18: "esses campos devem ser o mesmo"). Antes a seção guardava um
  negócio próprio, e o topo dizia "12 - P. Resf. Leite" sobre uma tela de
  Cereais. Agora `carregar()` lê sempre `App.contexto`, e o seletor
  `#projecao-negocio` continua só por conveniência (o do menu fica atrás do ☰):
  ele **escreve** no `#sel-negocio` e dispara o `change` dele, que guarda o lugar,
  repinta o topo e recarrega a seção — um caminho só. Negócio do menu sem DRE
  carregada se declara ausente (`#projecao-sem-dre`, com o seletor para escolher
  um que tenha) em vez de mostrar o primeiro negócio com DRE sob o nome dele — a
  API cai nesse primeiro quando o pedido não tem, o que seria falsificação na
  tela e no documento. No dossiê a seção também vira PÁGINA: sem seletor, sem
  rádio e sem campo de digitar, que no papel sairiam como caixas vazias.
  Prova: `provasNegocioUnico`.
  **Cartões de cima em expansores** (pedido do cliente, 2026-11-18, "para
  otimizar a tela"): visão do ano, desafio, premissas e pessoas são `<details
  class="expansor">` (`SecaoProjecao.expansor()`); fechado, o título traz um
  resumo com o número que importa (resultado real + realista, IPCA/PIB/vale/
  abono, colaboradores e custo no ano). Por omissão só o **desafio** vem aberto;
  a escolha de cada um fica em `localStorage['projecao.expansores']` (o `toggle`
  não borbulha: é escutado na CAPTURA, uma vez, no `#secao-projecao`) e
  sobrevive à troca de negócio e aos repintes por `outerHTML`, que relêem o
  estado. No dossiê tudo sai aberto. **A bateria abre todos no login**
  (`entrar()` em `testes/comum.js`, só se não houver escolha guardada): as provas
  antigas digitam nas premissas e nas pessoas, e campo dentro de `<details>`
  fechado não aceita clique. Prova nova de expansor grava o estado que quer
  medir e devolve "tudo aberto" ao sair.
  **Desafio de 2027 da Controladoria** (HISTÓRICO — substituído em 2026-11-23
  pelo desafio CALCULADO, ver "Desafio calculado" mais abaixo; os valores
  carregados não são mais lidos. Pedido do cliente, 2026-11-18: "os 2% são
  margem líquida, carregue o desafio na projeção"). Referência **decidida e
  congelada**, só de leitura: `desafio_ano` (meta de margem, método, fonte, data)
  e `negocio_desafio` (receita bruta, receita líquida, resultado e a nota de onde
  saiu; a margem é derivada, resultado ÷ ROL), carregados por
  `database/desafio_2027.php` via `CargaDesafio`, que confere tudo e
  **sobrescreve o ano inteiro** numa transação (negócio que sai da carga sai do
  banco — sobrar somaria no total um desafio que ninguém decidiu). Recarregar a
  DRE não o move: meta que anda com o fechamento deixa de ser meta. Método (o da
  página publicada para aprovação, https://claude.ai/artifact/KPmsxFFV9Au84nexBjvtAD):
  receita bruta = 2026 **realista** × 1,06 (IPCA 4% + PIB 2%); ROL pela relação
  ROL/ROB de 2026; margem = a **maior** entre a de 2025 e a de 2026 realista
  (diretriz do horizonte 1, preservar margem); Pecuária no **cenário otimista**
  da planilha do negócio (R$ 774,7 mi) com a margem de 2026 realista; Usina sem
  receita, resultado de 2026 realista + IPCA. Total: ROB R$ 3,69 bi, resultado
  R$ 63,69 mi, **margem 1,79%** — os **2% de margem líquida** da direção dariam
  R$ 71,27 mi sobre a mesma ROL: faltam R$ 7,59 mi. No negócio, o cartão compara
  desafio × proposta lançada (linhas 1, 3 e 16 e a margem); no Corporativo, cada
  negócio, o total e a meta de 2% sobre a ROL do desafio **e** sobre a da
  proposta. Na filial não aparece. Três perguntas da página ficaram sem resposta e
  valem como lá (macro igual para todos; Cereais pela margem de 2025, 1,72%, não
  pela do plano de 2026, 0,82%; Pecuária com a margem de 2026 no otimista):
  mudando uma, refaz-se a conta, **troca-se a `chave`** e o deploy recarrega.
  Provas: `testes/desafio.php` (carga, total, os 2%, e a ORIGEM — receita = visão
  realista desta tela × 1,06 e margem nunca pior que a de 2026 realista) e
  `provasDesafioEExpansores`.
  **Diretrizes do Planejamento 2027** (documento de 16/11/2026, pedido do cliente
  em 2026-11-18). Moram em `Projecao::DIRETRIZES[2027]`, em dois grupos:
  - **Fixas** para todos os negócios (`premissas` e `beneficios`): reajuste de
    pessoal 5,50%, vale R$ 500, prêmio assiduidade R$ 200, prêmio metas R$ 500, PPR
    de 1,5 salário. `premissasEfetivas`/`beneficiosEfetivos` põem a diretriz por
    cima do digitado; a gravação recusa (422, "Fixado pela diretriz") e a tela mostra
    o valor com o selo **diretriz**.
  - **Sugeridas** (`sugeridas`): IPCA 4,50% e PIB agropecuário 1,50%. Decisão do
    cliente, 2026-11-18, REVENDO a de horas antes ("fixos em 2027"): "deixe os
    percentuais de IPCA e PIB e % de crescimento do faturamento para que cada
    negócio possa editar; porém as filiais devem receber isso sem poder editar".
    Ficam POR BAIXO do digitado: o campo vem preenchido com 4,5/1,5 e o selo
    **diretriz** (`[data-sugerida]`) até o negócio digitar o seu; apagar devolve a
    sugestão. O payload traz `premissas_digitadas_por_ano` (só o digitado) ao lado
    de `premissas_por_ano` (o que vale) — é o que separa sugestão de lançamento, e o
    que `comPremissasNeutras` guarda e devolve.
  A filial herda as três do negócio, com o campo travado (a API já recusava
  premissa com `filial_id`). O crescimento real (`CRESCIMENTO`) é do negócio.
  2028 em diante continua todo editável. Decisões que vieram junto:
  - **Deduções e custo das vendas acompanham a receita** (`ACOMPANHAM_RECEITA` =
    2.1, 2.2, 2.3, 4.1, em `aplicar`): sem lançamento, valem projeção × (proposta
    ÷ projeção da 1.1) — margem bruta de 2026 mantida. Antes ficavam paradas
    enquanto a receita crescia 6%, e a Pecuária aparecia com 7,5% de margem.
    Origem `PREMISSA`, `proposta_regra = 'RECEITA'`.
  - **Despesas com Pessoal pela diretriz** (`pessoalDaDiretriz`): a linha 8.5 é
    exatamente as contas 3.07.01.21*, e em 2026 já traz vale PAT, prêmio por
    desempenho e a provisão do PPR — somar o PPR de 2027 por cima o contaria duas
    vezes. A conta troca as peças: (projeção − a PARTE de vale/prêmio/PPR nas
    3.07.01.21* até o corte) × 1,055 + (vale + prêmios do cartão de pessoas) × a
    parte da folha que é despesa + PPR (folha de salários do mês, despesa 3.07 +
    custo 4.03, × 1,055 × 1,5). Vira um % sobre a projeção, que cresce a linha no
    negócio, nas filiais (que herdam o % — não têm folha própria) e no Painel
    (`crescimentosDoNegocio` é chamada pelos dois). A folha vem de
    `database/folha_2026_10.php` (`negocio_folha`, `CargaFolha`, sobrescreve o
    ano): outubro é "o mês atual" porque novembro está aberto. As contas 6.03.0x
    espelham as 3.07 (ato cooperativo) e NÃO entram. Na Agropecuária as 3.07.01.21*
    somam R$ 4,6 mi a mais que a linha 8.5 — por isso as peças entram como parte,
    não em reais. O cartão Pessoas e benefícios mostra a conta inteira.
  - **A conta reduzida 3227 sai da base** (pedido do cliente, 2026-11-23, com o
    print do Qlik das Agropecuárias: 8.5 jan–out = −35.502.339, com a 3227 em
    +1.049.311 — "estornando esses 1 milhão de PPR da conta reduzida 3227. A base
    tem que ir para 44 milhões e pouco. Faça isso para todos os negócios e
    filiais"). O PPR de 2026 está em DUAS reduzidas da 8.5: **3419** (PROVISAO
    PARTICIPACAO NOS RESULTADO, 8.5.12, a provisão) e **3227** (PARTICIPACAO NOS
    RESULTADOS, 8.5.7, o acerto contra a provisão — estorno quando positiva). O
    `ppr_ate` da folha é a soma das duas (conferido: Agropecuárias 2.710.490 −
    1.049.311 = 1.661.178; Pecuária 653.125 + 48.204 = 701.329).
    - Conta (`pessoalDaDiretriz`, parâmetro `$ppr26`, de `dadosDePessoal` →
      `pprRealizado`, lido de `dre_reduzida_valor` pela reduzida, constante
      `CONTA_ACERTO_PPR`): base = projeção − 3227 realizada (sinal da DRE);
      contas = `pessoal_ate` sem a 3227; provisão = `ppr_ate` + 3227; peças =
      (vale + prêmio + provisão) ÷ contas sem a 3227, aplicadas à base. Sem nível 3
      carregado (`$ppr26` null) vale a conta anterior.
    - **O total do negócio quase não muda, e isso é esperado**: a conta anterior
      já tirava o PPR LÍQUIDO (provisão − estorno), o que equivale a devolver o
      estorno. Agropecuárias: base reajustada 39.930.380 → 39.852.426 (−R$ 78
      mil, porque a parte agora é aplicada à base maior). Somar o estorno à base
      E continuar tirando o PPR líquido contaria o estorno duas vezes — não faça.
      O que a mudança traz: a base mostrada (44.514.016) e a **distribuição entre
      filiais**.
    - **Filiais**: cada uma cresce sobre a projeção DELA sem a 3227 DELA, ao % do
      negócio sem a 3227 (`percentual_sem_ppr`; `crescimentoPessoalDaFilial` /
      `crescimentosDaFilial`, na tela e no Painel). Filial sem 3227 usa o mesmo
      % (a dela é zero) — o % com a 3227 do negócio dentro faria a soma escapar.
      As filiais somam o negócio (R$ 6 de folga, arredondamento). O mínimo da
      filial é (projeção − 3227 dela) × (1 + `percentual_atual_sem_ppr`).
      Agropecuárias: filiais com estorno grande passam de +16,25% para ~+18–19%
      (filial 49: 3227 de +82.206).
    - Tela: "+ estorno do PPR … fora da base (conta reduzida 3227)" e "Base de
      2026 sem a 3227" (`data-pessoal="acerto-ppr"` / `"sem-acerto"`), e a linha
      de peças diz "provisão do PPR". Desafio do banco local: resultado 45.565.066
      → 45.755.843 (margem 1,28% → 1,29%, faltam R$ 25,21 mi para os 2%).
    - Provas: `testes/diretriz_2027.php` seção 3b (conta de mão, filiais somando,
      Agropecuárias 44.514.016 e provisão 2.710.489, Painel = tela no modo filial).
  - **A linha 8.5 se LANÇA, com MÍNIMO e ⚠** (pedido do cliente, 2026-11-23,
    revendo o de 21/11 que a travava): o padrão é a conta da diretriz (cartão
    Pessoas e benefícios) e é também o **mínimo**: "o valor pode ficar acima
    (contratação, reajuste); se reduzir pessoas, não pode ser menor que o número
    de pessoas × o custo com 5,5% — se for, o campo fica com um triângulo de
    atenção para validar". Decisões do cliente: padrão **proporcional** ao quadro
    planejado; abaixo do mínimo **só o ⚠, grava**; mínimo **em cada filial**
    também, com **só o quadro atual da filial** e o **custo de cada filial**.
    - Negócio: `crescimentosDoNegocio` devolve um 3º item (`minimo`) e passa o
      fator `quadro planejado ÷ atual` a `pessoalDaDiretriz` (folha reajustada e
      PPR × fator; os benefícios já vêm pelo quadro planejado). O padrão com o
      fator é o mínimo. Sem folha, é `(1 + reajuste) × fator − 1`.
    - Filial: mínimo = quadro atual dela × custo por pessoa dela (projeção ÷
      quadro) × o reajuste com o quadro ATUAL (`percentual_atual`) — ou seja, a
      projeção da filial × (1 + `percentual_atual`). Filial sem quadro não tem
      mínimo. O ⚠ da filial só vale para o que foi LANÇADO (o padrão dela herda o
      % do negócio, que já tem o fator — marcá-lo acusaria quem não digitou).
    - `marcarMinimoPessoal` / `minimoPessoalDoNegocio` / `alertasPessoal` são a
      conta única (tela, Painel via `resumoDosNegocios`, Corporativo). O total do
      negócio no modo filial é comparado sempre. As listas (`pessoal_alertas`,
      `pessoal_alertas_negocios`) só trazem filiais no modo filial.
    - Tela: `⚠` na célula (`.aviso-minimo-pessoal`, a conta no título) e a caixa
      `#projecao-pessoal-minimo`; no Painel, ⚠ ao lado do resultado proposto.
    - Saíram `Projecao::pessoalTravado`, `proposta_travada`, o cadeado
      (`.proposta-calculada`) e a recusa em `gravarValor`. Não os reponha sem o
      cliente. Gravar um benefício continua subindo a versão e repintando a DRE.
  - **PPR à vista na tabela de benefícios** (pedido do cliente, 2026-11-23: "não
    encontrei o provisionamento do PPR"). Ele já estava na 8.5 (e no resultado)
    pela conta da diretriz, mas só aparecia na composição abaixo. `contaPessoal`
    acrescenta "Provisão do PPR" (mês e ano, de `pessoal_diretriz`) e "Benefícios
    + PPR" (`data-pessoas="ppr"` / `"total_ppr"`) no ano da proposta.
  - **Oportunidades em 12 MESES** (pedido do cliente, 2026-11-23: "pegue desde
    novembro do ano anterior até outubro do ano atual, e compare o ano atual e o
    anterior"; vale para TODAS as análises de oportunidade): itens não
    recorrentes, meses fora do padrão (negócio e filial) e questionamentos olham
    a janela `Oportunidades::janela(ano, corte)` — nov/2025 a out/2026 com corte
    10 —, e itens e questionamentos se comparam com os 12 meses antes. Cargas:
    `nao_recorrentes_mensal_2024_11_2025_12.php` (`CargaApoio::naoRecorrentesPeriodo`,
    regrava só os meses dela), `dre_eventos_2025_11_12.php` (`eventosPeriodo`: DRE
    8.x/9.x/11.x de nov–dez/2025 em `dre_valor` REAL e `dre_valor_filial_mes`) e
    `dre_nivel3_12m_2026_10.php` (`CargaNivel3::aplicar12m` → `dre_reduzida_12m`,
    somado no Qlik pela união `Ano=2026,Mês<=10 + Ano=2025,Mês>=11`). Tudo conferido
    na geração (jan–out/2026 da extração igual ao já carregado; filiais = negócio).
    Séries com mês de dois anos usam a chave 'ano-mês' (`chaveMes`) e os meses vêm
    com `ano`; a tela escreve "nov/25". Os LANÇAMENTOS (expansor) ainda são só os
    de jan–out do ano corrente — a nota da tela diz. Estoque e juros continuam em
    jan–out. `dre_reduzida_valor` de 2025 (carga anterior) ficou sem uso.
  - **Considerar / Desconsiderar em todas as linhas das Oportunidades** (pedido do
    cliente, 2026-11-23 para os itens; 2026-11-24 para os meses fora do padrão: "para
    todas as oportunidades"). O botão marcado É a resposta — o selo "✓ avaliado / a
    avaliar" saiu ("se foi considerado, está considerado"); quem e quando ficam no
    título do botão. `negocio_item_avaliacao` por negócio, ano do planejamento e
    chave (`Oportunidades::chaveAvaliacao`): o item pela conta contábil, o mês fora
    do padrão por `LINHA:<linha da DRE>` (ex.: `LINHA:11.1`), que não colide com
    conta contábil. `POST /api/projecao/avaliacao` (vazio desfaz; a API confere a
    conta em `Oportunidades::CONTAS` ou a linha em `dre_conta`, nível 2). O quadro
    totaliza considerados e desconsiderados no sinal da DRE — o item pelos 12 meses,
    o mês fora do padrão pelo afastamento do padrão, −(oportunidade + risco) — e
    quantas linhas faltam marcar. Na filial não há botões: a marcação é do negócio.
    Não muda a DRE.
    (A marca de "ligado" no contêiner é `data-ligou-avaliacao`: chamá-la
    `data-avaliar` fazia o `closest` disparar em qualquer clique da seção.)
  - **Questionamentos 2025 × 2026 nas Oportunidades** (pedido do cliente,
    2026-11-23: "traga o apontamento do que está sendo realizado num ano e não no
    outro, ou vice-versa, para questionar se vai continuar ou deixou de acontecer
    e deveria continuar"; ele escolheu comparar 2025 × 2026 realizado).
    `Oportunidades::questionamentos(negócio, ano, filial)`: conta reduzida a conta
    reduzida, jan–corte dos dois anos (`dre_reduzida_valor`; anos em cortes
    diferentes não se comparam e devolvem null). **Parou**: R$ 10 mil ou mais no
    ano anterior e menos de 10% disso no atual; **Começou**: o inverso. Rateios
    corporativos (blocos 14 e 16) ficam de fora. Tela: `secaoQuestionamentos`, no
    cartão de oportunidades do negócio e da filial (no celular os valores vão sob
    o nome); no Corporativo, a contagem por negócio (`questionamentos_negocios`).
    Base: `dre_nivel3_2025_10.php` (Qlik DRE Gerencial Nova, nível 3 de 2025,
    conferido contra as somas do Qlik). 37 filiais de 2025 não existem no cadastro
    de hoje (o negócio 1 mudou de estrutura): `CargaNivel3` as ignora com
    `filiais_sem_cadastro = 'ignorar'` (só no ano histórico) e elas ficam no total
    do negócio; `corrigir_rateio = false` porque 2025 não tem DRE de filial.
  - **[HISTÓRICO — desde 2026-11-26 o PPR é diretriz FIXA, ver "Diretriz 2027"]**
    **O número de salários do PPR é um CAMPO com TETO** (`PPR_SALARIOS` em
    `Projecao::BENEFICIOS`; pedidos do cliente de 2026-11-23: "deve ser um campo,
    assim como são os campos de diretrizes" e, em seguida, "precisa ser editável,
    caso o negócio resolva pagar menos PPR; a mais não deve permitir… já deve vir
    preenchido"). A diretriz o traz em `DIRETRIZES[ano]['maximos']` — um terceiro
    tipo, além de fixos e sugeridos: o padrão é a diretriz, o negócio digita
    MENOS, e mais é recusado (`maximoDaDiretriz`, `gravarBeneficio`, e a tela já
    barra antes de ir ao servidor). `beneficiosEfetivos` aplica o teto também ao
    que está guardado (se a diretriz baixar, o digitado acima vale o teto).
    Apagar volta à diretriz. Ano sem diretriz: o negócio digita de 0 a 12, vazio
    é sem PPR. A diretriz de cada ano é o cliente quem passa (vai em
    `DIRETRIZES`). `dadosDePessoal` devolve o efetivo em `ppr_salarios`; a chave
    antiga `DIRETRIZES[2027]['ppr_salarios']` saiu — não a reponha.
  - **Quadro por FILIAL** (`filial_pessoas`, carga `pessoas_2026_11_23.php`, do
    Qlik em 23/11/2026, "traga os dados mais recentes de cada negócio e filial"):
    o quadro de novembro de cada filial, conferido na geração contra a soma do
    negócio e a contagem do Qlik (136 filiais). `CargaPessoas` recusa filiais que
    não somam o negócio no mês e REESCREVE o ano inteiro de `filial_pessoas`
    (filial que zerou some). A 11/1 (1 pessoa) não tem DRE de filial e fica fora,
    avisada pelo migrate. A mesma carga atualizou a série dos negócios: novembro
    mudou em sete (Agropecuárias 548 → 542, Supermercados 406 → 402; os dez somam
    1.334). Gerada por script a partir da resposta do Qlik, sem redigitação.
  - **Meta negativa de resultado líquido: SINALIZAR, não bloquear** (decisão do
    cliente, 2026-11-18, revendo a anterior: "o lançamento deve permitir todos os
    sinais; porém se o resultado líquido for negativo deve sinalizar"). Não há
    trava: todo lançamento grava. Com a linha 18 proposta negativa, a tela mostra
    `#projecao-meta-negativa` e a linha do resultado líquido fica em vermelho-claro
    (`tr.resultado-negativo`); o Corporativo marca a proposta negativa de cada
    negócio. (A trava de "bloquear piora" existiu por algumas horas no PR #93 e
    saiu no seguinte — não a reponha.)
  - **Desafio**: IPCA 4,5% + PIB agro 1,5% somam os mesmos 6% da página aprovada;
    só a Usina mudou (× 1,045). Total R$ 63,69 mi, faltam R$ 7,58 mi para os 2%.
  - **Fora, por ora**: o vale e os prêmios da folha de CUSTO (4.03) seguem no custo,
    que acompanha a receita; nada disso é contábil fino — é a régua do plano.
  Provas: `testes/diretriz_2027.php` (documento, conta de mão do pessoal, Painel =
  tela nos 11 negócios, carga da folha) e `provasDiretriz2027` na bateria.
  **Apoio ao desafio** (pedidos do cliente de 2026-11-18, mesma rodada):
  - O cartão chama-se **"Desafio 2027 para o negócio"** (não "da Controladoria") e
    mostra a ESCADA da DRE: faturamento, receita líquida, margem bruta (e %),
    despesas operacionais, resultado do negócio (linha 13, "11 - RESULTADO DO
    NEGÓCIO", antes dos rateios, e %), total dos rateios, resultado líquido e %
    margem líquida — desafio × proposta. O desafio só FIXA faturamento, receita
    líquida e resultado líquido; os degraus do meio saem com **≈**, estimados da
    projeção de 2026 (`escadaDoDesafio`: margem bruta com o % de 2026, despesas e
    rateios na projeção, resultado do negócio = líquido − rateios). No
    Corporativo, "Desafio 2027 para os negócios", com a receita líquida e a
    margem do negócio da proposta.
  - **PIS e COFINS destacados** para a conta macro da reforma tributária (CBS no
    lugar de PIS/COFINS em 2027): `database/tributos_2026_10.php`
    (`negocio_tributo`) traz, por negócio e jan–out, vendas a sócio e a não sócio
    (somam a receita bruta) e PIS, COFINS e ICMS sobre vendas (fecham com a linha
    2.3). PIS/COFINS só incidem na venda a não sócio. A tela estima o PIS + COFINS
    do desafio e da proposta pela taxa de 2026 — o sistema NÃO aplica regra de CBS:
    a alíquota e o tratamento do ato cooperativo são decisão do cliente.
  - **Oportunidades e riscos para 2027** (`App\Services\Oportunidades`, expansor
    aberto por omissão): itens não recorrentes de 2026 por conta contábil
    (`database/nao_recorrentes_2026_10.php`, `negocio_nao_recorrente`, catálogo em
    `Oportunidades::CONTAS`) — PDD, baixas, indenizações, multas, provisões de
    custo, receitas pontuais. Despesa que não se repetir é oportunidade (+);
    receita ou reversão que não se repetir é risco (−) — a reversão de R$ 8,5 mi
    de provisão de custo na Pecuária é o maior. E os **meses fora do padrão** nas
    subcontas 8.x (afastamento da mediana > metade dela e > R$ 50 mil): sinal para
    investigar, nunca somado aos itens. Nada entra na proposta sozinho.
  - **Células de lançar em amarelo-claro** (`#fff6d6`) na tabela, nas premissas
    e no cartão de pessoas, com legenda no rodapé; campo travado fica sem a cor.
  - **O % de crescimento é sobre o faturamento** e o resto é proporcional: o
    rótulo e a nota das premissas dizem isso.
  Provas: `testes/oportunidades.php` (tributos contra a DRE, taxa, estimativa do
  desafio, margem do negócio, itens e sinais, picos de mão, cargas) e
  `provasApoioDesafio`.
  **Estrutura NOVA da DRE gerencial** (pedido do cliente, 2026-11-18). Regra das
  fontes: **2026 → `DRE - Gerencial` de Filiais** (`0a23b6b3-…`, a de sempre);
  **2027 em diante → `DRE - Gerencial Nova`** (`3aa6bf76-3186-4f9d-96b9-46891cf41d04`,
  espaço Desenvolvimento), e a DRE atual deixa de existir em 2027. O planejamento
  de 2027 já é feito na estrutura nova — então a Projeção inteira (2026 e a
  proposta) está nela. O que mudou, conferido no app novo (jan–out): linhas 1 a 13
  e o resultado líquido IDÊNTICOS; o rateio corporativo se divide em **Negócio
  (14.3, dentro de "12 - Rateios do negócio")** e **Administrativo (16.1, em "15 -
  Rateios administrativo")**; nasce **"14 - Resultado do negócio" (15) = 13 + 14**;
  a 13 vira "11 - Resultado após impostos"; Despesas Totais, Resultado Líquido e
  Margem descem para **17, 18 e 19**. No código: `Projecao::DERIVADAS` ('15', '16',
  '18'), `SEM_PROPOSTA = ['17']`, constantes `LINHA_RESULTADO = '18'` e afins — use
  as constantes, nunca o número solto. **Armadilha:** 15, 16 e 17 existem nas duas
  estruturas com sentidos diferentes.
  - Carga: `database/dre_2026_fechamento_10_nova.php`, GERADA (não editar à mão) a
    partir da carga de 17/11 + o 14.3 novo por negócio e mês do app novo; 16.1 = 14.3
    velho − novo (bate com o app); identidade 18 = 15 + 16 conferida em tudo.
  - `CargaDre::aplicar` RECUSA carga na estrutura velha (sem 16.1) sobre banco já na
    nova. `aplicarFiliais` aceita filial na estrutura velha: confere contra o negócio
    traduzido para os sentidos velhos e converte depois de gravar.
  - Filiais: `CargaDre::migrarFiliaisParaEstruturaNova` (no migrate, idempotente:
    só converte filial sem 16.1 cujo negócio tem 16.1) divide o 14.3 de cada filial
    na proporção do negócio no mesmo período — **aproximação** até as filiais serem
    re-extraídas do app novo; o líquido da filial não muda.
  - Desafio: a escada mostra resultado antes dos rateios, rateios do negócio,
    resultado do negócio, rateios administrativos e líquido; o Corporativo, margem
    antes dos rateios e margem do negócio.
  - A skill `coperdia-strategic-finance-skill` foi atualizada com esta regra
    (`SKILL.md`, `references/qlik-ambiente.md`, `references/dre-e-contas.md`); a cópia
    da sessão é sincronizada do claude.ai, então o pacote `.skill` foi entregue ao
    cliente para subir lá.
  **CBS de 2027: entra pelo MESMO valor do PIS/COFINS** (decisão do cliente,
  2026-11-18, revendo a estimativa do PR #95: "levando o PIS/COFINS de 7 milhões
  onde estão os 2 milhões"). A Copérdia **optou pelo regime específico das
  cooperativas** (art. 271 da LC 214, confirmado pelo cliente em 2026-11-18): a
  venda a sócio segue fora da base. No planejamento a reforma muda a LINHA, não o
  número: a proposta não troca nada na 2.3 (ela acompanha a receita e carrega o
  PIS/COFINS de 2026 na proporção), e a CBS só aparece no formato novo.
  - **Por que a estimativa saiu (não a reponha sem dado novo):** o PR #95 fazia, em
    `Reforma::cbs`, débito (11,3% com reduções, sobre a venda a não sócio) MENOS
    crédito sobre o custo, e trocava o PIS/COFINS da 2.3 por esse líquido. Mas o
    PIS/COFINS da DRE é o débito BRUTO — os créditos de PIS/COFINS já estão no custo
    (4.1) —, então a troca comparava bruto com líquido, contava o crédito duas vezes
    e inflava a RL (Agropecuárias: CBS R$ 2,2 mi no lugar de PIS/COFINS R$ 7,1 mi;
    +R$ 7,2 mi no consolidado). Estimar direito exige o crédito de PIS/COFINS de
    2026 por negócio (para tirar do custo) e a CBS BRUTA na linha. Junto saíram a
    linha "CBS estimada" e o "resultado com a CBS" do desafio, as colunas de CBS e
    efeito do Corporativo e o quadro "efeito abaixo da RL".
  **Tributos na DRE: como é × como fica** (pedido do cliente, 2026-11-18, com um
  slide da controladoria de modelo: "trazer a estrutura oficial, como é e como
  fica"). Quadro `cartaoTributosDre` (desde 2026-11-25 junto dos botões da DRE, ver
  "Reforma tributária: antes × depois") no
  negócio, na filial e no Corporativo, com a estrutura OFICIAL nas duas versões:
  hoje (RB, Deduções, 2.1, 2.2, 2.3 = ICMS e ISS + PIS/COFINS, RL) e no formato da
  reforma — CBS como linha **informativa acima da Receita Bruta** (tributo por
  fora), RB sem ela, 2.3 só ICMS e ISS. Amarelo (`.linha-muda`, #fde4a8, mais forte
  que o amarelo-claro do "digite aqui") = linha que muda. Colunas: realizado,
  projeção de 2026 e proposta — **reclassificação em todas**: RB e deduções caem o
  mesmo valor e a RL não muda.
  - Conta em `Reforma::comoEComoFica` (soma em `somarComoEComoFica`). PIS/COFINS do
    realizado = carga de tributos quando no mesmo corte; o resto do ano pela taxa de
    2026 sobre a 1.1; na proposta, o da projeção na proporção da 1.1 (o que a 2.3
    carrega); na filial, sempre pela taxa do negócio (corte −1).
  - O realizado jan–out do Corporativo reproduz o slide (RB 2.992,6 · deduções
    106,9 · ICMS e ISS 44,0 · PIS/COFINS 15,6 · RL 2.885,8 → CBS 15,6 · RB 2.977,1 ·
    deduções 91,3). Provas: `testes/estrutura_dre_nova.php` (exemplo de mão do
    cliente, com a proposta crescendo 10%; o slide; CBS = PIS/COFINS da proposta;
    2.3 sem troca; soma do Corporativo) e `provasTributosComoEComoFica`.
  **A tabela da Projeção no FORMATO DE 2027** (pedido do cliente, 2026-11-18:
  "converta o resultado de 2026 para como vai ficar em 2027 ... fazer toda a
  exibição igual"). A DRE do negócio, da filial e do Corporativo sai com a linha
  informativa **CBS (PIS/COFINS em 2026)** acima da Receita Bruta, e com Receita
  Bruta, Receita de Vendas, Deduções e "Imposto s/ Vendas (ICMS e ISS)" SEM ela, em
  todas as colunas (realizado, projetado, projeção, proposta, a distribuir); a RL e
  o que vem abaixo não mudam. Amarelo no nome das linhas que mudaram.
  - É só a TELA: `Reforma::formatoNovo`, chamado por `ProjecaoController::paraTela`
    na última hora (índice e resposta das gravações). `montar`, o banco, o Painel, o
    desafio e o Corporativo (que soma `montar`) seguem no formato da carga.
  - O que se LANÇA na 1.1 e na 2.3 é no formato novo: `Projecao::aplicar(…, $taxa)`
    devolve ao formato da carga — 1.1 em valor ÷ (1 − taxa); 2.3 em valor ou reajuste
    é só ICMS e ISS, e o motor soma a CBS (taxa × Receita de Vendas proposta). A taxa
    é `Reforma::pisCofinsDoNegocio` (PIS/COFINS da projeção ÷ 1.1 da projeção), a
    mesma na tela, nas filiais (a do negócio) e no Painel (`resumoDosNegocios`).
    Lançamentos de 1.1/2.3 em VALOR gravados antes de 2026-11-18 passaram a ser lidos
    no formato novo (diferença da ordem de 0,5% da receita).
  **Eventos pontuais — também na filial** (pedido do cliente, 2026-11-18: "quando
  olhar oportunidades da filial, olhe também valores eventuais ... uma receita de
  juros muito alta concentrada num único mês"). `Oportunidades::picos` varre 8.x,
  9.x e 11.x (`PICO_GRUPOS`; receita, deduções e custo ficam fora — sazonalidade da
  safra) no negócio (`dre_valor`) e na FILIAL (`dre_valor_filial_mes`, nova). Efeito
  se não se repetir = −desvio: receita acima do padrão é risco, despesa acima é
  oportunidade (chaves `oportunidade`/`risco`, que substituíram `acima`/`abaixo`).
  - Carga `database/eventos_filiais_mensal_2026_10.php`: Qlik DRE Gerencial (Filiais),
    `[Cód. Filial]` × `[Cód Indicador]`, jan–out, só combinações com algum mês acima
    de R$ 50 mil (o piso da detecção), dos três negócios com DRE por filial (183).
    Conferida contra a acumulada (soma até o corte, ≤ R$ 12). `CargaApoio::filiaisMensal`
    recusa filial/conta desconhecida.
  - A filial aberta mostra o cartão "Oportunidades e riscos — esta filial" só com os
    eventos dela (os itens por conta contábil são do negócio). Exemplo: Matriz das
    Agropecuárias, receitas financeiras acima de R$ 1 mi em mar/mai/jun → risco
    R$ 2,6 mi; despesa financeira de R$ 3,1 mi em março → oportunidade.
  - Provas: `testes/oportunidades.php` (juros de mão, filial 1, carga fecha com a
    acumulada), `testes/estrutura_dre_nova.php` (formato novo e lançamentos) e
    `provasFormato2027EEventos`.
  **Quadro ÚNICO de oportunidades e riscos** (pedido do cliente, 2026-11-18: "traga
  todas as oportunidades nesse mesmo formato, detalhando os meses, e totalize"):
  `Oportunidades::quadro` junta os itens não recorrentes por conta contábil e os
  eventos pontuais das linhas numa tabela só (item/linha, grupo, linha da DRE,
  padrão mensal, meses em que aconteceu, oportunidade, risco) com **Total de
  oportunidades, Total de riscos e Saldo**. Para os totais não contarem nada duas
  vezes, o item SAI da série da linha antes da busca por picos (`picos(…, $ajuste)`):
  a PDD de outubro do Leite (R$ 5,6 mi) é item, e a linha 9.2 só mostra o que sobra
  naquele mês (−R$ 1,58 mi). Isso exige o mês de cada item: carga
  `database/nao_recorrentes_mensal_2026_10.php` → `negocio_nao_recorrente_mes` (as
  mesmas 62 combinações da carga de totais, soma conferida; sem ela o quadro usa os
  totais, sem mês). Na filial, só os eventos dela; no Corporativo, os totais do
  quadro por negócio (11 negócios). Provas em `testes/oportunidades.php` (seção 3c).
  **Anexos na Análise de Cenário** (pedido do cliente,
  2026-11-20): cada item (situação atual e tendência) tem um expansor que,
  fechado, só diz quantas imagens e quantos anexos há; aberto, lista os
  registros. São os mesmos comentários com arquivo do plano de ação
  (`comentario` com `ref_tipo = 'CENARIO'`), e o código da tela saiu de
  `projetos.js` para `assets/js/comentarios.js`, usado pelos dois. Excluir o
  item apaga os registros (`CenarioController::apagarAnexos`, também na
  Coleta); MOVER item com anexos para PESTEL/Porter/SWOT é recusado, porque o
  fator não tem onde pendurá-los. No cenário a FOTO aparece inteira, na largura
  do expansor (`imagensAbertas`, `figuraAnexo`), para ler o gráfico sem abrir o
  anexo; documento segue como miniatura na grade. O "+" fica na linha do
  expansor, à direita (inclui sem abrir o bloco), e o bloco aberto é
  `compacto`: sem cabeçalho nem avatar, e a foto encosta nas bordas do cartão.
  Tocar na foto abre o visor do próprio sistema (`Comentarios.ampliar`), com
  Fechar, toque fora e Esc — e não mais a aba do arquivo puro, onde um print
  com "×" desenhado parecia ter botão e não fechava nada.
  Ao lado do "+" fica o ✎ (edita o registro quando há um só; com vários, abre o
  bloco, onde cada registro tem o seu ✎). Editar = `POST /api/comentarios/{id}`
  (multipart): troca o texto e SOMA arquivos, até 5 no registro; só autor ou
  ADMIN, como apagar. Tirar arquivo continua sendo o × do anexo.
  **Pontos de milhar enquanto se digita** na Proposta (pedido do cliente,
  2026-11-19): `formatarDigitando` regroupa só os pontos que ele mesmo pôs. Se a
  pessoa digita um ponto (decimal à inglesa, `11.43%`), a célula fica como ela
  escreveu até sair dela; com `%` não mexe. O `gravar` já lia o ponto como
  milhar num valor, então o número gravado não muda.
  **Piso do faturamento** (pedido do cliente, 2026-11-19): a Receita de Vendas
  proposta não pode ficar abaixo de IPCA + PIB + crescimento do faturamento (o
  "crescimento real total do negócio"); acima pode — é o negócio se desafiando
  mais. Abaixo, o lançamento FICA (não se recusa) e a tela marca a célula e
  aponta a inconsistência em vermelho embaixo da DRE (`#projecao-piso-box`). A
  conta é do servidor (`Projecao::aplicar` → `abaixo_piso`, `piso_percentual`),
  no formato do motor, com a CBS dentro dos dois lados — comparar na tela, que
  mostra a receita sem a CBS, daria outro número. As demais aberturas seguem
  lançáveis como sempre. Campos de lançamento "sumidos" na DRE do negócio quase
  sempre são o modo **Planejar por filial** (o negócio vira a soma das filiais e
  se lança em cada filial) — não é regra nova. Desde 2026-11-25 (nos Postos de Combustíveis,
"não está aceitando digitação"), o aviso acima da DRE nesse modo (`#aviso-modo-filial`) traz
o botão **Digitar no total do negócio**, atalho para o "Planejar o negócio" do topo (que
fica longe da DRE). Trocar de modo não apaga lançamento.
  **E vale para o que já estava lançado, em todos os negócios e filiais**
  (decisão do cliente, 2026-11-21: "já faça para as filiais também; todos os
  negócios e todas as filiais"). Em `aplicar`, lançamento da 1.1 abaixo do piso
  NÃO VALE: a linha fica no piso (origem PREMISSA), com `piso_aplicado`,
  `lancado_abaixo` (o valor recusado, formato do motor) e `lancado_recusado` (o
  lançamento como foi guardado). Ele não é apagado — volta a valer se a premissa
  baixar —, a célula aparece vazia e a caixa amarela embaixo da DRE explica; o
  cartão do cenário diz quando a planilha ficou abaixo (Pecuária: R$ 731,8 mi
  contra mínimo de R$ 880 mi). A caixa vermelha de "inconsistência" saiu.
  Bateria: `lancamentoDaProposta` e `provasProjecaoProposta` leem o
  `lancado_recusado` para guardar e devolver o que a célula vazia esconde.
  **O piso TRAVA na digitação** (pedido do cliente, 2026-11-21: "se ele digitar
  um valor menor, o sistema deve voltar os dados até totalizar o percentual
  estimado"). `gravarValor` grava a 1.1, monta a tela e, se a linha do escopo
  (negócio ou filial) saiu `abaixo_piso`, APAGA o lançamento e responde com
  `aviso_piso`: a linha volta à premissa (exatamente o piso) e a tela mostra a
  caixa AMARELA "Faturamento no mínimo" até a próxima gravação. Grava-mede-apaga
  porque a conta é a do motor (CBS, valor × percentual); refazê-la no controller
  seria a segunda conta do mesmo número. **Lançamento que JÁ estava abaixo não é
  mexido** — a Receita da Pecuária veio da planilha do cenário (R$ 732 mi) com
  piso de ~R$ 880 mi, e subi-la R$ 148 mi sem ninguém digitar não é "não permitir
  lançar": esse caso continua com a caixa VERMELHA de 2026-11-19 e a célula
  marcada. Se o cliente quiser forçar também esses, é trocar o `abaixo_piso` em
  `aplicar` por voltar ao piso — e avisar a Pecuária antes. Na bateria,
  `comPisoAberto` baixa o piso (IPCA 0, PIB 0, crescimento −100%) só para
  devolver o lançamento que as provas tiram.
  **Sinal invertido pede confirmação** (revisão de 2026-11-23: Custos do Leite
  lançados como +300.000.000, % Custos −199,88%). Em `gravar(inp)` do
  `projecao.js`: VALOR com sinal oposto ao da projeção da linha abre um
  `confirm` — OK grava com o sinal da projeção; Cancelar pergunta se grava como
  digitado; dois Cancelar desistem e restauram a célula. Percentual não
  pergunta. Não inverter sozinho: há linhas que mudam de sinal de verdade.
  Prova na bateria (`provasProjecaoPremissas`).
  **Base da Projeção: jan–out realizado + nov–dez PLANEJADO do mesmo ano** (decisão
  do cliente, 2026-11-23: "jan–out deve ser de 2026 e nov–dez deve pegar o planejado
  de 2026"). Por algumas horas do mesmo dia (PR #124) a coluna do meio foi o realizado
  de nov–dez do ano ANTERIOR ("base de 12 meses"); o cliente voltou atrás e a DRE da
  Projeção (negócio, filial, Painel, Corporativo) é de novo a do PR #123: cabeçalhos
  "Realizado jan–out/26 | Planejado nov–dez/26 | Projeção 2026" (`rotuloResto`,
  `rotuloProjecao`). Não reponha a base de 12 meses na DRE sem o cliente. O que ficou
  dela: a DRE de nov–dez/25 carregada (`database/dre_2025_11_12.php`,
  `CargaApoio::drePeriodo`) — usada pelas oportunidades em 12 meses e pelo PREÇO
  médio do Leite (`DesafioDrivers::receitaDozeMeses`). Prova: `testes/projecao_base.php`.
  **Desafio calculado** (pedido do cliente, 2026-11-23: "gere um novo desafio… e a
  partir dali ele continua fazendo a projeção"). O desafio é a PROPOSTA PADRÃO de
  cada negócio: `montar` roda `Projecao::aplicar` sobre a projeção do ano SEM lançamentos
  (`$linhasDesafio`) com os mesmos crescimentos — premissas do painel (IPCA, PIB,
  % crescimento), pessoal pela diretriz (5,5%, vale, prêmios, PPR), custo e
  deduções acompanhando a receita (margem bruta preservada), demais despesas na
  base. A coluna Proposta é ele com os lançamentos; a Diferença é o efeito
  deles. A escada sai da DRE do desafio (`estimados` vazio). `desafio_ano` guarda
  só o cabeçalho (`database/desafio_2027.php`, `calculado => true`; a carga apaga
  `negocio_desafio` do ano, que não é mais lido). **Drivers** (`DesafioDrivers`,
  aplicados ao crescimento padrão da 1.1 — e por isso ao PISO — na tela e no
  Painel): Pecuária = realista da planilha (R$ 732.218.693,78); Leite = cota
  Aurora × (Receita de Vendas de nov/25–out/26 ÷ 107.904.705 litros captados) × (1 +
  IPCA + PIB + crescimento) — as premissas reajustam o PREÇO (pedido do cliente,
  2026-11-23: "atualizar… conforme alterações das premissas"); Pecuária e Postos
  NÃO respondem às premissas (planilha já em 2027; Postos "sem reajuste"), e o painel
  diz isso (`premissas` no driver);
  Postos de leite = cota × R$ 0,055; Rações = meta de bovinos das Agropecuárias
  (indicador com "bovino" no nome; < 1 milhão = toneladas) × R$ 100/t + (base −
  53.575,85 t × R$ 100) × premissas; Cereais, UTM e UBS = base × premissas com a
  nota "driver a definir". Sem a meta (cota, bovinos) o negócio cai em base ×
  premissas e a nota diz. Os volumes da base ficam em `DesafioDrivers::BASE`, por
  ano. Prova: `testes/desafio_drivers.php`. No banco local (out/26) o total dá
  faturamento R$ 3,68 bi, resultado R$ 45,8 mi, margem 1,29% — e Cereais com
  resultado negativo (−R$ 6,8 mi).
  **Rateio Matriz/Central (14.1) zerado no planejado** (pedido do cliente,
  2026-11-25: "zere o valor para os negócios no planejado, e o realizado traga
  conforme estiver no Qlik"). A conta 9999 fecha em zero na cooperativa todo mês,
  mas o crédito na origem não fecha dentro de cada negócio e sobra resíduo
  (Agropecuárias +770, Supermercados −643, Cereais −245… na carga de 18/11). O
  realizado fica o do Qlik; planejado nov–dez, proposta e desafio valem **zero,
  travados** (`Projecao::fixosDoRateioMatriz`, origem `RATEIO_MATRIZ`), em todo
  negócio e filial, e a API recusa lançar. Prova: `testes/rateio_matriz.php`.
  A correção de verdade é na rotina de rateio (o crédito de cada negócio igual à
  soma do que foi cobrado das filiais dele) — da controladoria, não daqui.
  **Recarga de outubro (25/11/2026)** (pedido do cliente: "o realizado traga
  conforme estiver no Qlik"). O Qlik reprocessou outubro depois da carga de 18/11
  e passou lançamentos de um negócio para outro DENTRO da mesma filial (custo de
  R$ 5.918 da filial 106 das Agropecuárias para Rações; resíduos da 14.1 entre
  Agropecuárias, Cereais e Supermercados). Conferido linha a linha: jan–set e
  orçamento idênticos; só outubro mudou (42 valores). Duas cargas:
  `dre_2026_fechamento_10_r2` (o negócio, gerada da de 18/11 trocando só o mês
  10; entra DEPOIS das cargas de filiais, que conferem a soma contra 18/11) e
  `dre_filiais_acerto_2026_10` (as mesmas trocas nas filiais,
  `CargaDre::aplicarAcertosFiliais`: soma a diferença com os subtotais —
  `ACERTO_PROPAGA` — e recusa tudo se a soma das filiais não bater com o negócio;
  entra DEPOIS do nível 3, que corrige a divisão 14.3 × 16.1 das filiais). Não
  regrave as cargas de filiais antigas para "atualizar": elas são da estrutura
  velha e desfazem a correção do nível 3. `testes/carga_dre.php` reaplica a carga
  de 18/11 para conferir os arquivos de filiais e, no fim, devolve o banco à
  recarga + acerto (prova 11). Com a recarga, a `visao_realista.php` aceita
  ±R$ 3 mil em Rações/Agropecuárias e R$ 100 em Cereais/Supermercados contra o
  painel congelado de 15/11; o total segue no centavo.
  **Desafio da administração, CONTA A CONTA, na coluna Desafio da DRE**
  (pedido do cliente, 2026-11-25: "retire a coluna de a distribuir e adicione uma
  coluna de desafio, onde apenas os administradores poderão editar, e só estará
  visível para eles […] esse desafio irá se resumir" no cartão). Decisões do
  cliente: **só o perfil ADMIN vê e lança** (nem CONTROLADORIA); o **cartão só
  resume** (sem campo). A coluna **A distribuir saiu** da DRE para todos (o
  `distribuido` continua na API). O desafio continua sendo a proposta padrão; o
  que o ADMIN lança entra no MESMO motor (`Projecao::aplicar($linhas,
  DesafioAjuste::lancados(...), …)`), valor ou % sobre a projeção, nas mesmas
  subcontas que a proposta lança — blocos não, travadas (rateios, depreciação
  carregada) não. Tabela `negocio_desafio_valor` (negócio, ano, conta, entrada,
  valor/percentual); rota `POST /api/projecao/desafio` {negocio_id, conta,
  entrada, valor} (vazio apaga). A resposta só traz `desafio_linhas` (formato
  2027), `desafio_lancados` e `desafio_tributos_dre` para o ADMIN
  (`colunaDesafio`); a tela (`temColunaDesafio`, `celulaDesafio`) mostra a coluna
  azul-clara só no negócio (não na filial, no Corporativo nem no dossiê). Despesa
  digitada positiva grava negativa quando a linha é negativa. O Corporativo e os
  grupos somam os desafios; quem não é ADMIN vê no cartão que houve lançamento da
  administração. Até 25/11 o ajuste era agregado no cartão (`negocio_desafio_ajuste`,
  cinco linhas em cascata): a tabela ficou no banco e não é mais lida. Prova:
  `testes/desafio_ajuste.php` (17).
  **Desafio dos Postos de resfriamento pela cota Aurora** (histórico: desde o
  desafio calculado, quem aplica é `DesafioDrivers`; pedido do cliente,
  2026-11-23: "o posto recebe ~6 centavos por litro resfriado, e o valor só
  aumenta com o volume"; "pegue o indicador Cota Aurora… e projete 0,06").
  `DesafioCota::aplicar`, chamado em `desafioDoAno`: o faturamento do desafio do
  negócio 12 passa a ser a meta **"Cota Aurora"** do planejamento do Leite
  (negócio 4) no ano — soma dos meses, por `Metas::anexarSeries` — × **R$ 0,055**
  por litro, sem reajuste (era R$ 0,06; o cliente baixou para 0,055 no mesmo dia). Lido NA HORA: mudou a cota no site, mudou o desafio,
  sem carga. A meta está em **mil litros** na tela (jan = 8.950 = 8,95 mi de
  litros): ano abaixo de 10 milhões é lido ×1.000; acima, como litros. ROL pela
  relação ROL/ROB e resultado pela margem do desafio carregado ("preservar
  margem"); sem a meta, vale o carregado. Vale no Corporativo (soma). Prova:
  `testes/desafio_drivers.php` (antes `desafio_cota.php`). Revalidação de 2026-11-23 para os outros negócios de
  volume (só no chat, não carregada): Fábrica de Rações por toneladas produzidas
  × R$ 31,5/t (suínos do sistema Aurora vendidos pelo negócio 6 + bovinos,
  suínos e aves dos fomentados, vendidos pelas Lojas) e UTM pelo volume de
  produtos UTM vendido pelas Agropecuárias — falta a cota/alojamento de suínos
  de 2027 da Pecuária.
  **Nível 3 da DRE — a conta reduzida** (pedido do cliente, 2026-11-21: "na DRE
  gerencial temos 3 níveis de abertura; o terceiro totaliza o segundo… ajuste
  para que fique exatamente igual como está lá"). Decisões do cliente: o
  lançamento continua no nível 2; o nível 3 é **só leitura e só realizado**
  (o Qlik não tem orçado por conta reduzida — projetado, projeção e proposta
  ficam em branco); vale no negócio, na filial e no Corporativo (soma).
  - Carga: `database/dre_nivel3_2026_10.php` (`CargaNivel3`, chave
    `dre_nivel3_2026_10`), do app **DRE - Gerencial Nova** com `Nível=3`:
    catálogo `dre_reduzida` (422 contas: `Cód Indicador` como `8.5.12`,
    reduzida, nome, linha do nível 2 e a ordem do `#` do Qlik) e
    `dre_reduzida_valor` (realizado jan–corte por negócio, `filial_id = 0`, e por
    filial). A carga confere soma das filiais = negócio (R$ 50) e recusa filial
    fora do cadastro.
  - **Corrige o rateio corporativo das filiais**: a conversão de 18/11
    (`migrarFiliaisParaEstruturaNova`) dividiu 14.3 × 16.1 por proporção do
    negócio; o nível 3 traz a divisão real. Onde 14.3 + 16.1 fecha com a carga
    (R$ 100), o realizado das duas e dos blocos 14, 15 e 16 passa ao do nível 3
    (151 filiais). O projetado de nov–dez continua aproximado. Idempotente.
    **Carga nova de filiais desfaz a correção** (ela reconverte o rateio por
    proporção): carregue o nível 3 do mesmo corte junto, ou rode
    `CargaNivel3::corrigirRateioDasFiliais`. A prova `carga_dre.php` reaplica as
    cargas de filial e, por isso, termina rodando a correção.
  - Extração: o Qlik devolve resultado grande em ARQUIVO (não na conversa).
    Empacotar por `Concat(Aggr(...), ';')` com uma linha por negócio/filial e
    gerar o `.php` por script (`código=valor;…`) — nada redigitado. 23,7 mil
    valores por filial cabem em três chamadas.
  - Tela: `Projecao::nivel3` (por linha, na ordem do Qlik) e
    `nivel3FormatoNovo` (PIS/COFINS das vendas sai da 2.3 e vai para a linha da
    CBS; a 1.1 ganha a linha que tira o PIS/COFINS), para o nível 3 somar o nível
    2 que a tela mostra. O ▸ da linha abre as contas dela (`reduzidasAbertas`); o
    nível **Reduzidas** do seletor "Detalhe da DRE" abre todas.
    Diferença acima de R$ 100 entre a linha e as reduzidas vai numa linha
    própria, dita ("o Qlik foi recarregado depois da carga da DRE").
  - Oportunidades: item e lançamento mostram a conta reduzida e o nome do Qlik
    (`Oportunidades::reduzidaDaConta`, "3141 PROVISAO P/ DEVEDORES DUVIDOSOS"),
    com a conta contábil de apoio; a "Linha da DRE" usa os nomes do Qlik (bloco
    de nível 1 acima, sem as de percentual › linha — nunca o código interno
    11.1, que não existe no Qlik) e é um link que leva à linha na DRE e abre a
    reduzida. Juros recebidos: "3153 JUROS ATIVOS SOCIO".
  - Provas: `testes/nivel3.php` e `provasNivel3` (Leite: 3037 = −1.398.030).
  **Premissas, pessoas e benefícios num bloco só** (pedido do cliente,
  2026-11-21: "esses dois quadrantes se referem à mesma coisa"). O cartão
  separado "Pessoas e benefícios" saiu do negócio (no Corporativo continua, só
  soma): o quadro e os três campos (colaboradores, % assiduidade, % meses com
  resultado) vêm em `.bloco-pessoas` dentro de `.painel-premissas`, e o
  resultado sai em duas contas totalizadas lado a lado (`resultadoPremissas`):
  **Faturamento** (`contaFaturamento`, `.tabela-faturamento`: projeção, + IPCA,
  + PIB, + crescimento desejado, = mínimo de 2027, proposta se acima, impacto) e
  **Despesas com Pessoal** (`contaPessoal`: benefícios previstos + a conta da
  linha 8.5 e o impacto). As contas usam as linhas da tela (receita sem a CBS):
  o percentual é o do motor e os reais batem com a tabela.
  **Selo verde "diretriz" = valor igual ao da diretriz** (pedido do cliente, 2026-11-19:
  "se eu digitar 4,5, que é conforme a diretriz, ele marca; caso contrário, o campinho
  verde sai"). Antes o selo de IPCA e PIB saía assim que o negócio digitava — mesmo
  digitando o próprio 4,5. Agora aparece quando o valor do campo é igual ao sugerido pela
  diretriz (IPCA 4,5, PIB 1,5), digitado ou não, e some quando é diferente: é o sinal de
  premissa fora da diretriz. No mesmo dia, IPCA 4,5% e PIB 1,5% foram **gravados como
  premissas das Agropecuárias em 2027** (`migrate.php`, chave
  `premissas_agro_2027_diretriz`, uma vez só). Prova: `provasProjecaoPremissas`
  (digitar 4,5 devolve o selo; PIB 2 o tira).
  **Premissas mexem na DRE na hora, e o crescimento desejado aceita negativo** (pedidos
  do cliente, 2026-11-19: "quando eu mudo o IPCA, o PIB ou o percentual de crescimento do
  faturamento, deve impactar diretamente na DRE abaixo"; "o crescimento do faturamento
  deve aceitar percentual negativo"). O motor já somava IPCA + PIB + desejado no reajuste
  da Receita de Vendas, e o servidor já devolvia a proposta recalculada — mas o
  `gravarPremissa` da tela repintava só o painel ("a tabela não precisa"), e o Cresc.
  Total dizia 8% com a DRE nos 6% de antes, até recarregar. Agora repinta também o corpo
  da tabela e o alerta de resultado negativo. O CRESCIMENTO aceita de −100% a 100% (tela e
  servidor), com a tecla "−/+" no celular; IPCA, PIB e pessoal continuam de 0% a 100%.
  Prova: `provasCrescimentoPositivo` (agora "Faixa das premissas": −2% e +2% mudam o
  reajuste da Receita de Vendas e do custo sem recarregar).
  **Indicadores aceitam três casas decimais — todos** (pedido do cliente, 2026-11-19:
  primeiro "quando o indicador for em percentual, preciso lançar até três casas após a
  vírgula"; no mesmo dia, o "Custo Operacional por Litro", em R$ / Litro, também não
  aceitava a terceira — decidir pela unidade deixava de fora toda unidade fracionada sem
  "%" no nome). `indicador_valor.valor` passou de DECIMAL(15,2) — que cortava a terceira
  casa calada — para DECIMAL(18,3) (o `migrate.php` faz o `ALTER` quando a escala é menor
  que 3). Na tela, `SecaoMetas.casas()` dá 3: o filtro de digitação (`Modal.ligarMoedas`,
  opção `casas`; o dinheiro dos outros formulários segue com dois centavos), a formatação
  (`fmt(v, casas)`) e o campo do "Revisar metas" (`passo` 0.001). Prova:
  `provasCasasPercentual` (um indicador em % e um em R$ / Litro).
  **Cenário de faturamento de planilha na proposta** (pedido do cliente, 2026-11-19:
  "carregue o cenário realista da Pecuária para o planejamento; a planilha está no
  formato da DRE antiga, precisa converter"). A planilha do negócio (`PECUÁRIA VOLUMES
  e FATURAMENTO Planejamento 2027.xlsx`, aba "Projetado 2027", linhas 24–40) foi
  recalculada pelas fórmulas dela: pessimista R$ 686,5 mi, **realista R$ 732.218.693,78**
  (D41), otimista R$ 774,7 mi. O faturamento está no **formato antigo** (PIS/COFINS
  dentro); o lançado na Receita de Vendas (1.1) é o **formato novo**: `faturamento × (1 −
  taxa)`, com a taxa de PIS/COFINS que o sistema usa para o negócio (Pecuária 0,05736%) —
  R$ 731.798.724,64 de Receita Bruta e R$ 419.969 de CBS, que somam o faturamento.
  `database/cenario_pecuaria_2027.php` → `CargaApoio::cenario`: lança VALOR na linha do
  negócio (sobrescreve; em 19/11 a 1.1 estava sem lançamento), sobe a `versao` da
  projeção (tela aberta recebe 409) e guarda o cenário em `projecao_cenario`, que a
  tela mostra no cartão "Cenário de faturamento 2027" (conversão + os três cenários item a
  item). Roda uma vez (chave): depois o número é do negócio. Provas:
  `testes/cenario.php` e `provasCenarioEImpressao`.
  **Imprimir a DRE da proposta** (pedido do cliente, 2026-11-19: "imprimir em PDF esta
  proposta da DRE aberta"): botão "🖨 Imprimir DRE (PDF)" ao lado de "Recolher
  subcontas". Abre as subcontas, liga `body.imprimir-dre` e chama a caixa de impressão
  do navegador (é ela que salva o PDF); o `@media print` deixa só `#projecao-dre-bloco`
  (cabeçalho com negócio/filial, período e data, nota do formato 2027, tabela e
  rodapé), em A4 paisagem (`@page dre-paisagem`). No `afterprint` a tela volta como
  estava. Atenção: o `page.pdf()` do Playwright também dispara `afterprint`.
  **Expansores com destaque** (pedido do cliente, 2026-11-19): faixa verde de 5px à
  esquerda, fundo verde-claro no título, título em verde e negrito, seta maior e o
  resumo numa pílula — `details.expansor` no app.css.
  **Lançamentos por trás de cada linha do quadro** (pedido do cliente, 2026-11-18:
  "um expansor onde eu identifique o lançamento e a filial que referenciam o valor").
  Abaixo de cada item ou evento, uma linha recolhida (`tr.linha-lancamentos`, um
  `<details>`) com os lançamentos de **R$ 10 mil ou mais** que formam o valor — data,
  filial, conta, histórico e complemento (documento e cliente), os 40 maiores e
  quantos/quanto somam todos (`Oportunidades::lancamentos`). Item: pela conta, no ano.
  Evento: pela LINHA da DRE nos meses fora do padrão, sem as contas que já são item.
  Na filial, só os dela.
  - A linha de cada lançamento sai da **estrutura da DRE Gerencial**: a reduzida está
    no começo de `[Descrição Indicador]` (ex.: `3153 JUROS ATIVOS SOCIO` sob 11.1); o
    mapa vai na carga (`linhas`). Não há campo que ligue os fatos à estrutura direto.
  - "Lançamento" é o **documento**: a consulta agrupa negócio × filial × data ×
    reduzida × histórico × complemento. O mesmo documento veio em duas extrações com
    pisos diferentes (R$ 5 mil e R$ 100 mil) e somas diferentes — a carga deduplica
    pela chave SEM o valor e fica com a fonte de menor piso (`dre_lancamento` não
    pode ter a chave repetida; prova na seção 6).
  - Só se extraiu o que o quadro usa: itens (todas as contas do catálogo, ano todo),
    as 45 combinações negócio × linha × meses dos eventos (de negócio e de filial) e
    os juros; a linha inteira a R$ 10 mil seriam 6.201 lançamentos, quase todos
    recorrentes (salários, juros de capital de giro). Quando o corte andar e os
    eventos mudarem, a lista de combinações muda junto.
  **Juros recebidos — sócio (3153) e não sócio (3155)** (pedido do cliente: "acima de
  R$ 30 mil é risco; quero saber onde tem e de que cliente se trata"). Seção
  `#juros-recebidos` no fim do cartão de oportunidades (`Oportunidades::juros`): o
  total do ano (de `juros_recebido`, todos os lançamentos, por filial e conta), os
  documentos acima de R$ 30 mil com data, filial, cliente e valor — a soma deles é o
  **risco** — e, recolhidos, os clientes que somam mais de R$ 30 mil (dos documentos
  de R$ 5 mil ou mais). O cliente sai do complemento `<documento> <código>-<nome>`
  (`Oportunidades::cliente`). Out/26: Agropecuárias R$ 10,9 mi de juros, risco R$ 3,5
  mi em 45 documentos (Rafael Dalmina, filial 128, R$ 877 mil); Leite R$ 7,2 mi, quase
  tudo a renegociação de Altair Lorenzett (filial 16, out) — que tem a PDD de R$ 5,6 mi
  como contrapartida; Corporativo R$ 10,8 mi de risco. O risco **não** entra no saldo
  do quadro: a linha 11.1 já aparece lá quando o mês sai do padrão. Negócios fora do
  cadastro (20 — PERDCOMP, Syngenta/BASF; 18) ficam fora da carga.
  Carga `database/lancamentos_2026_10.php` → `dre_lancamento` e `juros_recebido`.
  **Oportunidades do ESTOQUE, logo abaixo da DRE** (pedido do cliente, 2026-11-18:
  "totalize as oportunidades e traga logo abaixo do resultado líquido — o montante a
  ser trabalhado ao longo do ano, que pode ser desafiado no negócio"). Cartão
  `#projecao-estoque`, sempre aberto, depois do rodapé da tabela da DRE, com três
  indicadores (`Oportunidades::estoque`):
  - **Perdas** — conta 3.07.01.01.06 MERCADORIAS DETERIORADAS (reduzida 3081) — e
    **Acerto de estoque** — 3.11.03.03.01 ACERTOS DE ESTOQUES (3148). **As duas caem
    no Custo das Vendas, linha 4.1** (indicadores 4.1.14 e 4.1.40 da estrutura da DRE
    Gerencial) — não em 8.1 nem em 9.2; a primeira versão supôs 9.2 por analogia com
    a baixa de créditos (3.11.03.03.02) e a linha 9.2 do Leite mostrou que não: abril
    tinha R$ 53,9 mil de acerto e a 9.2 estava zerada. Como o quadro de oportunidades
    só varre 8, 9 e 11, nada aqui conta duas vezes.
    Regra (19/11/2026, pedido do cliente: "a média deve ser a média dentre as
    filiais, não a média do negócio ou a da própria filial"; régua em REAIS, escolhida
    por ele contra a alternativa em % do faturamento): por conta, soma-se o ano
    (jan–corte) de cada filial com movimento, faz-se a **média simples entre as
    filiais** e cada filial acima dela tem como oportunidade `total − média`; o
    negócio é a soma das filiais (`mediaEntreFiliais`). Média que é crédito vale
    zero na régua (a filial com falta líquida tem a falta inteira como oportunidade).
    Negócio com uma filial só (UBS, UTM) não tem oportunidade — a média é ela. Os
    meses ficam na tela como informação, sem destaque. A régua antiga (média mensal,
    `acimaDaMedia`) só vale para negócio sem série por filial (`regua = 'MES'`).
    Out/26: Agropecuárias R$ 749 mil no resultado (perdas 313.873 — média 9.725 em
    64 filiais, 17 acima; acerto 435.621), Supermercados R$ 524 mil, Corporativo
    R$ 5,73 mi com o parado. Perdas e acerto por filial vêm de TODOS os negócios
    (os sete além de 8 e 9 extraídos em 19/11; soma das filiais = negócio).
  - **Produtos parados** — `Produtos Parados` (`c51b995c-…`), medida `R$ Estoque`
    por `Filial`: **Agropecuárias > 2 anos (730 dias), Supermercados > 1 ano (365)**.
    É **caixa, não resultado**: o total mostra "No resultado", "No caixa" e o
    montante (soma dos dois), e diz a diferença.
  - Na filial, o que ela passou da média das filiais e o parado DELA; no negócio, o
    ranking das filiais (dez abertas, o resto recolhido; a soma do ranking é o
    resultado do negócio); no Corporativo, uma linha por
    negócio com o total.
  - Carga `database/estoque_oportunidade_2026_10.php` → `estoque_perda_mes` (negócio
    com `filial_id = 0` e filiais dos negócios 8 e 9; soma das filiais = negócio,
    arredondamento ≤ R$ 3 por mês) e `estoque_parado` (por filial, data-base). O app
    Produtos Parados **não tem código de filial**: o nome foi casado com o cadastro sem
    acento (`HERVAL DO OESTE` = Herval d'Oeste); dois postos de combustível (R$ 302)
    não casaram e ficam com `filial_id NULL`, só no total do negócio. A extração é
    pesada: selecione um `Negócio` e calcule uma medida só, depois limpe as seleções.
    Provas: `testes/oportunidades.php` (seção 5) e `provasEstoque` no `sistema.js`.
  **A linha 15 (Despesas Totais) não recebe proposta.** Ela vem do Qlik com
  valor próprio e não é soma de nenhuma combinação das linhas carregadas —
  foram testadas sete fórmulas candidatas contra 11 negócios × 9 meses, todas
  divergentes. Enquanto a regra não for conhecida, a tela mostra "—" ali.
  Inventar uma soma plausível seria o erro mais caro deste sistema.
  **Bloco derivado e linha carregada podem diferir em alguns reais**: a proposta
  do bloco soma as subcontas, a projeção dele vem pronta da carga, e os dois
  caminhos arredondam ao real em pontos diferentes — no resultado líquido da
  Pecuária a diferença é de R$ 7 em R$ 21,8 milhões. As provas usam tolerância
  de R$ 20 por isso.
  **Quando o corte anda, o negócio e as filiais não andam juntos — e a tela
  avisa.** A carga do negócio é pequena (só o mês novo muda: em 17/11 foram 550
  valores, e a conferência por soma e por soma dos módulos mostrou que jan–set e
  o orçamento não tinham se movido). A das filiais é **acumulada e inteira**, e
  cara: uma coluna por filial, e **consulta com mais de ~12 colunas estoura os
  60 s do Qlik** (19 filiais de uma vez deram timeout; 6 e 10 passaram), então as
  Agropecuárias (77) são ~7 lotes de ~17 mil tokens de dados cada. Em 17/11
  foram re-extraídos o negócio (11) e a **Pecuária**; Supermercados e
  Agropecuárias ficaram no corte 9 até 18/11, quando todas as filiais de todos os
  negócios foram extraídas no corte 10 e as cargas `_09` saíram do repositório. Em vez de esconder essas filiais (o
  total do modo filial sumiria calado) ou mostrá-las como se fossem de outubro,
  `montar()` devolve `filiais_corte` e a tela exibe a faixa amarela *"As filiais
  estão no fechamento de setembro"* (`#projecao-filiais-defasadas`). A faixa continua
  no código para o próximo corte: quando novembro fechar, o negócio anda e as
  filiais ficam defasadas até serem re-extraídas — todas, nos onze negócios. `testes/carga_dre.php`
  recarrega o negócio do corte de cada arquivo de filial antes de prová-lo.
  **A carga de filiais apaga antes de gravar** (transação, por negócio e ano): ela
  omite o que é zero, e o upsert só sobrescreve o que está no arquivo — sem o
  `DELETE`, uma linha que virou zero no corte novo ficava no banco com o valor e
  o corte do anterior (Embrapa, conta 8.17, R$ 1.184 de projetado, achada na
  re-extração da Pecuária em 17/11/2026; a soma contra o negócio não pega, porque
  confere o arquivo, não o banco).
  **O realizado entra por CARGA, pedida no chat** (decisão do cliente, 2026-11-05,
  reconfirmada no mesmo dia): não há extração automática do Qlik nem tela de
  importação. O gatilho é o cliente dizer "atualiza a DRE" — e é por guardar mês
  a mês que a atualização de um fechamento novo é um arquivo pequeno, com o mês
  que entrou, em vez da reescrita do ano. O ciclo é: o cliente
  pede, os números saem do Qlik pela `coperdia-strategic-finance-skill`, viram um
  `database/dre_*.php` e o migrate aplica no deploy. Ao contrário das cargas de
  conteúdo, esta **sobrescreve** (`ON DUPLICATE KEY UPDATE`): é número de fora,
  não texto que alguém edita. Provas em `testes/carga_dre.php` (as quatro recusas
  e a idempotência) e em `provasProjecao`, nas duas larguras.
- **A tela não se chama mais "5W2H".** O método como a cooperativa o pratica
  tem CINCO perguntas — o quê, como, quem, quando e ganhos. "Onde" e "por quê"
  saíram do formulário há tempos e só sobrevivem em registros antigos, em
  campos ocultos (`camposAcao`). O nome na interface é **Plano de ação**; a
  sigla ficou só no modo de tabela, que é onde as perguntas viram colunas.

## Migrações e seeds

- `database/migrate.php` é **idempotente** e roda a cada deploy
  (`entrypoint.sh` aborta o start se falhar). Estatements no `schema.sql`
  separados por `;` em fim de linha; comentários só com `--` no início.
- `ALTER TABLE` novo: usar `garantirColuna()` (checa information_schema).
- Seeds (`database/seeds.sql`) só inserem quando a tabela/contexto está vazio
  (`WHERE NOT EXISTS (SELECT 1 FROM tabela)`) — renomear algo pela UI não pode
  recriar linhas. Consequência: revisão de lista oficial (os negócios) não chega
  a quem já tem cadastro pelo seeds; vai num passo próprio do migrate, que lê a
  lista de `QlikSync::NEGOCIOS_FONTE` por reflexão para não virar terceira cópia
  dos códigos.
- **Carga de conteúdo** (texto que o usuário edita depois: o cenário
  macroeconômico, os fatores de PESTEL, Porter e SWOT, e a cascata de um
  horizonte): passo do
  migrate marcado em `carga_conteudo` pela `chave` do arquivo de conteúdo. A
  marca é o que impede o deploy seguinte de recriar o item que alguém apagou e
  de repor a redação que alguém reescreveu — guarda que o `NOT EXISTS` dos
  seeds não dá, porque aqui o contexto nunca está vazio. Revisar os textos
  exige **chave nova** — e, no cenário, a revisão pode ser **no lugar**: item
  `['de' => texto anterior, 'para' => texto novo]` atualiza a linha que ainda
  está na tela (mesmo id, mesma ordem, mesmas vozes e encaminhamento) em vez
  de inserir uma segunda versão do mesmo assunto; apagada ou reescrita à mão,
  o novo entra como item (`CargaConteudo::aplicarCenario`; prova em
  `testes/carga_cenario.sh`). Foi assim que a fotografia de setembro/2026
  (`cenario_macro_2026_09`, 17 revisões e 8 assuntos novos) substituiu a de
  agosto sem duplicar a tela. Cada carga mora num arquivo só
  (`database/conteudo_*.php`, com `destino` CENARIO ou FATOR), e a regra de
  aplicar é de `App\Services\CargaConteudo` — usada pelo migrate **e** pela CLI
  (`cli/carga_diagnostico.php <cenario|pestel> <plano> [ano] [--aplicar]`, que
  alcança um negócio ou ano fora do corporativo). Carga nova é uma entrada na
  lista do migrate e outra em `CARGAS` da CLI; escrever a lógica de novo faria
  as cópias divergirem na primeira revisão. Por padrão o migrate entrega só ao
  planejamento **CORPORATIVO**: análise macro replicada nos doze negócios
  enterraria a análise própria de cada um.
  **Carga de NEGÓCIO** (2026-11-04, diagnóstico da Pecuária): o arquivo declara
  `'negocio' => '<cod_negocio>'` e a entrega passa a ser o planejamento daquele
  negócio (`CargaConteudo::planosDaCarga` → `planosDoNegocio`). Duas decisões
  que não devem ser desfeitas: a carga **cria** o planejamento do negócio que
  ainda não existe — é a mesma linha que a tela cria ao escolher o contexto
  (`PlanejamentoController::resolver`), e sem isso a carga gravaria zero
  registro, seria marcada como aplicada e o texto nunca apareceria, sem erro em
  lugar nenhum; e código fora do cadastro levanta `RuntimeException`, que o
  migrate trata **adiando** a carga para o próximo deploy em vez de marcá-la.
  Provas no §6 de `testes/carga_cenario.sh`. A carga de SWOT entra **solta**, sem
  `promovido_de_id`: promover é o gesto de quem conduz a análise (escolher qual
  fator do PESTEL/Porter merece o quadrante), e promover pela carga decidiria
  isso pelo usuário — o botão “→ SWOT” some depois que o fator foi promovido.
  A carga de **INDICADOR** (`destino: INDICADOR`, 2026-11-13, metas de 2027 da
  Agropecuária) é a única que **SOBRESCREVE** — pedido explícito do cliente
  ("atualize caso já tenha algo preenchido"): a planilha é a fonte, e o que
  estava lançado antes dela é rascunho. A marca em `carga_conteudo` continua
  valendo e é ela que impede o deploy seguinte de desfazer uma correção feita à
  mão DEPOIS da carga. Três outras decisões: **não cria indicador que não
  existe** (unidade, sentido, agregação e horizonte são escolhidos a dedo na
  tela, e um nome divergente por uma letra — "Rações Suinos" na planilha,
  "Ração Suinos" na tela — criaria um segundo indicador quase igual, duplicata
  que só se descobre olhando a lista inteira; o que falta é reportado pelo
  migrate em `$indicadoresNaoAchados`, no STDERR); grava **só os doze meses**,
  nunca `mes = 0`, porque havendo mês lançado a tela deriva o ano da agregação
  (ver `Metas`) e os dois juntos se contradiriam; e escreve na **versão
  corrente** da meta, como `IndicadorController::salvar` sem `nova_versao` —
  carga preenche a revisão aberta, não abre revisão nova. Os valores entram
  **como estão no arquivo**: converter para a unidade cadastrada é decisão de
  quem monta a carga, e os indicadores não compartilham unidade (há `Reais`,
  `R$ mil`, `Ton` e `Unidades` no mesmo negócio). Provas em
  `testes/carga_indicadores.php` (nove, com planejamento e negócio descartáveis).
  A carga de **cascata** (`destino: CASCATA`) tem guarda diferente: o que
  protege não é o texto e sim a **célula** (plano × horizonte × driver × eixo),
  porque cada uma guarda uma decisão tomada. Ela casa driver, eixo e horizonte
  pelo **nome do cadastro**, e os três são editáveis na tela: nome que não
  resolve faz a carga lançar `RuntimeException`, o migrate **adia** (não marca)
  e o deploy segue — quando o nome voltar, ela entra sozinha. A validação roda
  inteira **antes** do primeiro INSERT, senão um nome errado no meio da lista
  deixaria metade da cascata gravada.
- **O diagnóstico de 2027 reconstruído do dossiê** (2026-09-21, pedido do
  cliente depois de o banco de produção ficar inacessível): cinco cargas
  (`conteudo_{cenario,pestel,porter,swot}_2027.php` e
  `conteudo_cascata_h1_2027.php`, chaves `*_2027_dossie_2026_09_04`) com o que
  a cooperativa escreveu, extraído do PDF do dossiê de 04/09/2026 — 16 itens de
  cenário, 48 fatores e as 42 células do H1. Nasceram **fora** da lista do
  migrate (repor texto do cliente não é coisa que um deploy deva fazer
  sozinho) e **entraram nela no mesmo dia**: o Console do Railway não abre na
  rede do cliente (WebSocket bloqueado), a CLI ficou inalcançável, e a saída
  que o agente do provedor ofereceu era expor os comandos de carga numa URL
  pública. Entre um deploy que carrega uma vez e uma rota que executa comando,
  o deploy é a escolha óbvia. Uma chave **por arquivo**: a marca em
  `carga_conteudo` é por chave, e uma só faria a primeira aplicação marcar as
  outras quatro como feitas. A da cascata normalmente grava **zero** — o H1 já
  tem as células da carga macro, e a guarda dela é a célula, não o texto.
  Carregar 2027 mexe na massa das baterias: as provas da busca na SWOT mediam
  a lista enquanto a seção ainda repintava e passavam por sorte, com um único
  ano povoado; agora esperam a contagem **estabilizar** antes de virar base.
  O que o dossiê não permite reconstruir está escrito no cabeçalho de cada
  arquivo — oportunidades e ameaças da SWOT (o relatório as imprime zeradas,
  ainda que a cascata cite uma), os cruzamentos que dependem delas, e autoria,
  estrelas e datas das ideias. **Relatório não substitui backup.**
- Compatibilidade MySQL 8 **e** MariaDB (por isso `ON DUPLICATE KEY UPDATE
  VALUES()` e nada de sintaxe exclusiva do MySQL 8). Toda tabela declara
  `COLLATE=utf8mb4_unicode_ci`: sem isso cada motor escolhe a sua (MariaDB
  `general_ci`, MySQL 8 `0900_ai_ci`) e homologação discorda de produção na
  ordenação e na comparação de acentos.
- Índice novo em tabela que já existe: `garantirIndice()`; chave estrangeira
  nova: `garantirFk()`. `CREATE TABLE IF NOT EXISTS` não alcança tabela criada
  antes, então índice declarado só no `schema.sql` nunca chega em produção.
- FK cujo alvo é criado **depois** no `schema.sql` (ex.: `coleta_item` →
  `coleta_rodada`) fica no migrate, nunca no `CREATE TABLE`: ali ela quebra a
  instalação nova.
- O migrate serializa por `GET_LOCK` (duas réplicas subindo juntas passariam as
  duas no *check-then-act* de `garantirColuna`) e aborta na hora em erro
  permanente (1045/1049), em vez de insistir 30 vezes dizendo "aguardando
  banco".
- Faxina determinística das tabelas que só crescem (`sessao`,
  `coleta_tentativa`, `login_tentativa`) no migrate **e** em
  `cli/notificar.php` — nunca confiar no `gc` do PHP.

## Rodando localmente

```bash
# Banco (MariaDB local; socket precisa de caminho curto). Numa sessão de agente,
# suba com setsid nohup … & disown: processo preso ao shell da ferramenta
# morre quando ela devolve, e "o banco caiu" vira depuração perdida.
setsid nohup mariadbd --user=$(id -un) --datadir=<dir> --socket=/tmp/ccm.sock \
  --port=33061 --bind-address=127.0.0.1 >db.log 2>&1 </dev/null & disown

export DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app
php database/migrate.php

# Servidor — o argumento router (public/index.php) é OBRIGATÓRIO.
# SALA_AUSENTE_SEG=6 encurta a ausência da sala: sem ela, duas provas da
# funcional (reentrada pelo nome) ficam vermelhas.
SALA_AUSENTE_SEG=6 setsid nohup php -S 127.0.0.1:8099 -t public public/index.php \
  >php.log 2>&1 </dev/null & disown

# Numa sessão de agente na nuvem, banco e servidor CAEM quando a sessão reinicia
# (acontece sem aviso no meio do trabalho): antes de testar, confira com
# `curl -s -o /dev/null -w '%{http_code}' 127.0.0.1:8099/` (302 = de pé) e
# `pgrep -f mariadbd`; se o socket existir sem processo, `rm -f /tmp/ccm.sock` e suba.
# A bateria de tela leva ~25 min: rode em segundo plano e NUNCA junto das suítes
# PHP (as duas escrevem no mesmo banco). Mexer no código enquanto ela roda muda o
# que ela testa — o servidor serve a árvore de trabalho; use um `git worktree`.

# Derrubar ao fim (o pkill devolve 144 — é inofensivo)
mysql --socket=/tmp/ccm.sock -uroot -e SHUTDOWN; pkill -f "php -S 127.0.0.1:8099"
```

- **Bateria paralela, ~6 min em vez de ~25: `testes/paralelo/bateria.sh`** (2026-12-27; antes os scripts moravam fora do
  repositório e se perderam com o contêiner). Copia o banco `planejamento` para quatro bancos `ccm_t_*`, congela o commit
  numa `git worktree`, corta o `sistema.js` em três (`partir.py`, que confere que toda prova do main está em uma parte) e
  roda as suítes PHP na quarta. Não toca no banco local e apaga o que criou. Em segundo plano, com o MariaDB de pé.
  Um banco recém-criado pela migração serve: em 2026-12-27 as provas foram acertadas nele. O antigo tinha um resto (a prova
  dos apontamentos soltava o considerado fixo de R$ 804.292,77 da Agro), e por isso o Corporativo do desafio esperava
  +40.230.123; no banco limpo é **+40.211.637**, faltam R$ 30,76 mi para os 2%.
- **O contêiner volta sem o MariaDB instalado.** Entre uma retomada e outra, o
  `mariadbd` não só cai: o pacote pode não estar mais lá, e o comando some com
  "command not found" como se o ambiente nunca o tivesse tido. A receita inteira
  é `apt-get update && apt-get install -y mariadb-server`,
  `mariadb-install-db --datadir=/tmp/ccm-data` e subir com
  **`--pid-file=/tmp/ccm.pid`** — sem ele o padrão é `/run/mysqld/mysqld.pid`,
  que não existe para usuário comum, e o servidor morre no arranque dizendo
  outra coisa.
- **`cd dir && comando &` põe o `cd` DENTRO do subshell de fundo**, e o
  `php -S -t public public/index.php` do bloco acima quebra com "Directory public
  does not exist" quando a ferramenta reinicia o shell em outro diretório. Em
  sessão de agente, suba o servidor com **caminhos absolutos**
  (`-t /home/user/controladoria/public /home/user/controladoria/public/index.php`)
  em vez de confiar no diretório corrente.
- Login local de teste: `admin@coperdia.com.br` / `trocar123` (em produção a
  senha inicial vem de `ADMIN_SENHA`; sem ela o migrate gera uma aleatória e
  imprime uma única vez no log).
- **Zerar o plano de ação** (`php cli/limpar_plano_acao.php` conta;
  `... apagar` faz backup, pede `APAGAR-PLANO-DE-ACAO` e apaga numa transação;
  `--confirmo=` para one-off sem terminal; `--planejamento=ID` limita). Sai:
  projeto, iniciativa, desdobramento, comentários deles e cadeados. Fica, mudando
  de estado: fator/item/cruzamento voltam à fila de aguardando plano de ação,
  ideia da Coleta fica aceita aguardando, investimento perde o vínculo. Mesma
  contabilidade de `ProjetoController::excluir`. Pedido do cliente em
  2026-09-02 para recomeçar o cadastro; ver `docs/DEPLOY-RAILWAY.md` §7b.
- **Senha perdida** (`cli/senha.php listar` / `trocar <e-mail> [senha]
  [--ativar]`): é o caminho de quando NINGUÉM mais entra. A senha é bcrypt e
  não tem volta — nem o sistema, nem um ADMIN, nem o dono do banco leem a
  original. E **`ADMIN_SENHA` não resolve**: o passo do migrate que cria o admin
  só roda quando não existe nenhum (`WHERE perfil = 'ADMIN'` com contagem zero),
  então reimplantar com a variável definida não toca em quem já está lá — quem
  tentar por aí perde o deploy inteiro para descobrir isso.
  Não é buraco novo de segurança: quem executa já tem o shell do servidor e,
  com ele, o `config/config.php` e o banco — poderia escrever o hash à mão. O
  que a CLI acrescenta é fazer certo, com o mesmo `password_hash` e o mesmo
  mínimo de 8 caracteres da tela (duplicar a regra com outro número deixaria a
  CLI gravando o que o formulário recusa).
  Três decisões: a senha **sorteada é o padrão** (senha passada como argumento
  fica no `history` e é legível no `ps` enquanto o comando roda); **reativar é
  explícito** (`--ativar`) — devolver a senha de quem foi desativado de propósito
  e reativá-lo junto, calado, desfaria decisão de outra pessoa; e sem a opção a
  CLI **avisa** que o acesso segue bloqueado, porque `Auth::exigirLogin` relê
  `ativo` a cada requisição e a pessoa levaria "e-mail ou senha inválidos"
  concluindo que a redefinição falhou. Falha de conexão vira UMA linha, não um
  `stack trace`: a ferramenta é usada no pior momento possível, e uma pilha de
  exceção faz parecer que ela é que está quebrada.
- Validação visual: Playwright com Chromium pré-instalado
  (`PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`,
  `require('/opt/node22/lib/node_modules/playwright')`), testar desktop
  (1500×800) e mobile (390×844). Web Speech API não existe no headless —
  simule com `window.webkitSpeechRecognition = class {...}` para o microfone
  aparecer, **e sobrescreva também `window.SpeechRecognition`**: o headless
  define o nativo (que não fala) e o código prefere ele. Para preparar massa de
  teste, chame a própria API pelo `page.evaluate` (`App.api(...)`) e apague o que
  criou ao final.
  Três armadilhas do ambiente, todas já custaram depuração:
  o Chromium novo **removeu o headless antigo**, então `chromium.launch()` só
  sobe apontando para `/opt/pw-browsers/chromium_headless_shell-*/chrome-linux/
  headless_shell`; a **CSP bloqueia `page.waitForFunction`** (avalia string como
  JS) — use laço com `page.evaluate`; e o modal do Bootstrap deixa a classe
  `.show` pendurada sem o `transitionend`, então teste fechamento com
  `reducedMotion: 'reduce'` no contexto, senão o "modal fechou" dá falso-negativo.
  Para gestos de arraste, ande em passos (`mouse.move` várias vezes): abaixo de
  8px o código trata como toque, não arraste. E o polling repinta as listas:
  um `ElementHandle` guardado antes do repinte dá "Element is not attached to
  the DOM" — refaça a consulta pelo seletor (`.ideia-votavel >> nth=N`) na
  hora de clicar, em vez de guardar o elemento.
- Dados inseridos pelo cliente `mysql` sem `--default-character-set=utf8mb4`
  saem com acentuação quebrada; o caminho do PDO da aplicação está correto.

## Baterias de validação (`testes/`)

`./testes/rodar.sh` roda as seis em sequência e devolve 0 só se todas passarem
— dá para pendurar num hook ou num CI. Elas batem numa instância **local**
(nunca produção: a funcional cria e apaga registros) e o detalhe está em
`testes/README.md`, inclusive o que elas **não** cobrem.

| Bateria | Cobre | Falha quando |
|---|---|---|
| `funcional.sh` | Escrita de cada módulo, pela própria API | Uma regra de negócio parou de valer, ou passou a valer onde não devia |
| `sistema.js` | As 19 seções em 1500×700 e 390×844, mais DUAS sessões no preenchimento simultâneo, no cadeado de edição (com dois usuários) e na oficina de Cruzamentos (computador + celular) | Uma tela parou de pintar, estourou erro de console ou passou a rolar na horizontal — **nas duas larguras** |
| `participante.js` | A tela pública da tempestade no celular | A única superfície de escrita sem login quebrou, ou o polling voltou a fechar o teclado |
| `backup.sh` | Gerar, verificar e restaurar de `cli/backup.sh` | O backup deixou de ser restaurável, o anexo binário parou de atravessar, ou arquivo pela metade voltou a passar por bom |
| `email.sh` | O envio por API de `App\Core\Email`, o relatório do disparo, e a assimetria botão×cron | O caminho da API parou de ser escolhido, a recusa do serviço deixou de chegar a quem clicou, a chave passou a vazar na mensagem de erro, ou o relatório do admin passou a sair (ou a não sair) na hora errada |
| `backup_remoto.sh` | A cópia fora do provedor, contra um B2 de mentira | O envio parou de subir o arquivo inteiro, o erro do serviço deixou de chegar, a chave vazou, ou a falta de configuração passou a derrubar o backup local |

A do backup é a única que **não** passa pela aplicação — fala com o banco
direto, lê o de trabalho sem escrever nele e faz o vaivém em dois bancos
descartáveis que ela mesma cria e derruba. Sem um usuário com `CREATE DATABASE`
ela é **pulada**, pelo mesmo motivo da do participante.

O que é comum às duas de navegador mora em `testes/comum.js` — resolver o
Chromium, fazer login, esperar sem `waitForFunction`. Escritas separadas,
divergiriam na primeira mudança da tela de login. `chromiumExec()` acha o
binário **por glob**: o número da build muda a cada atualização da imagem, e
fixá-lo faria a bateria parar de rodar sem ninguém entender por quê.
A do participante é **pulada** (não reprovada) sem `PIN_TEMPESTADE`: ela
depende de uma rodada aberta, que nem toda instância tem, e um vermelho por
falta de massa ensina a ignorar o vermelho.

**Banco limpo antes e depois de toda rodada** (base local): `usuario` = 1 (só o admin),
`configuracao.diagnostico_somente_leitura` = '0' (e `apresentacao_mostra_analises` = '0' ou ausente), `projecao_valor` = 1 (a Receita 1.1 da Pecuária,
VALOR 731.798.725,00 — a bateria a troca e só devolve no fim; se ela parar no meio, recoloque),
`diretriz_valor` = 0, `negocio_desafio_valor` = 0, `negocio_item_avaliacao` = 0, fatores "(prova)" = 0,
`negocio_bloqueio_lancamento` com `bloqueado` = 1 = 0 (2026-12-02),
`desafio_comentario` = 0 e `desafio_apontamento` = **382: 341 SUGESTAO** (164 do mapeamento + 168 da
análise por reduzida + 9 multas, estas duas com `verificar` = 1) **e 41 ADMIN com `verificar` = 1**,
nenhum verificado (2026-11-30); se sumirem, apague as marcas `desafio_apontamentos_2027`,
`desafio_pontos_verificar_2027`, `desafio_pontos_verificar_2027_correcao`, `desafio_reduzidas_2027` e
`desafio_multas_2027` de `carga_conteudo` e rode o migrate, que as regrava na ordem.
**Nunca rode uma suíte PHP com a saída cortada (`| head`)**: o `head` fecha o cano, o PHP morre com
SIGPIPE no próximo `echo` e o `finally` NÃO roda. Em 2026-11-27, `simulador_diretriz.php | head -8`
deixou um usuário de prova, um lançamento de teste e o **modo apresentação ligado** — e a bateria
seguinte parou na prova de anexos do Diagnóstico (o botão de novo anexo some no modo apresentação).
Para ver parte da saída, grave em arquivo e leia o arquivo.

**Linha de base em 2026-10-26** (depois das metas mês a mês; era 301/678 em
2026-10-14 e 288/583 em 2026-09-04): funcional **327 ✓ / 0 ✗**
(`BASE=http://127.0.0.1:8099 SALA_AUSENTE_SEG=6 bash testes/funcional.sh`) e
sistema **746 ✓ / 0 ✗** em cerca de nove minutos
(`PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node testes/sistema.js`). A de
sistema ainda **sai com código 1** por 14 avisos de console esperados (12 ×
`400` e 2 × `409` que as próprias provas provocam) — é pendência técnica do
parecer, não regressão; o que conta é `0 ✗`. Número abaixo da base sem ✗ é
sinal de **prova pulada em silêncio**: foi assim que uma sala deixada aberta
por uma execução anterior escondeu 13 provas (247 ✓, nenhum vermelho). Hoje a
seção 8 recusa `SALA_ABERTA` como falha e os `finally` das provas de sala
chamam `/api/quiz/encerrar` — toda prova que abre sala **fecha a sala**, mesmo
quando reprova no meio. Duas miudezas que já custaram uma rodada: `GET
/api/me` devolve o usuário em `dados.usuario.id`, não em `dados.id`; e a
funcional cria 7 rodadas por execução e não as apaga (pendência §3 do
parecer).
Três cautelas ao escrever prova nova: a seção continua no DOM quando escondida,
então **esperar pelo seletor não prova que a tela está visível** (confira o
`d-none` e reemita `App.mostrarSecao` num laço — o `mostrarSecao('painel')` da
inicialização chega depois e reesconde a seção que a prova acabou de abrir); a
altura de janela é parte do teste — a bateria roda em 700px justamente porque é
a janela em que o modal da GUT não cabia inteiro; e **defeito de largura não é
só de celular**. A rolagem horizontal era conferida apenas em 390px, e a que os
Cruzamentos introduziram aparecia no **computador**: a mínima de conteúdo de um
selo com `nowrap` sobe pela coluna e pela fila até o `<main>`, que é item de
flex — quanto mais larga a tela, mais texto cabe numa linha e maior fica essa
mínima. A checagem passou a rodar nas duas larguras.

Uma quarta, cobrada em 2026-10-26: **depois de `page.reload()`, esperar por
`#nav-secoes` não espera nada**. Ele é HTML estático do `shell.php` e existe no
instante do load, enquanto o que a prova vai ler (o tópico reaberto, a seção
guardada) só aparece quando o arranque termina — `/api/me`, seletores,
`mostrarSecao`. A espera certa é por estado do `App`
(`!!App.sessao && !!App.secaoAtiva`), e as quatro recargas da bateria passaram a
usá-la. Com a espera fraca, a prova do menu ficava verde ou vermelha conforme o
dia, e a vermelha seria lida como regressão de outra mudança.

## Deploy

- **O `main` é produção.** O serviço web da Railway está ligado ao repositório
  `Trmartello/Controladoria`, branch `main`, com auto-deploy a cada push e
  *Wait for CI* desligado (não há CI para esperar — as baterias rodam na
  máquina de quem entrega). O caminho de uma entrega é: branch de trabalho →
  pull request → merge no `main` → a Railway constrói e sobe sozinha. **Nunca
  reaproveitar o serviço de produção** para homologar outra coisa (o app do
  repositório irmão, uma branch experimental): é o sistema que a cooperativa
  usa, e o banco dele é o único.
  Referência do último deploy grande: **2026-09-02, PR #4** (`69eb128`, 23
  commits de 2026-08-18 a 09-01, 52 arquivos) — levou o Dossiê, a Matriz de
  Execução, o Impacto por Negócio, o Vivo, o bloqueio de edição, os movimentos
  entre análises e a sala nos Cruzamentos. A migração criou quatro tabelas
  (`impacto_negocio`, `indicador_cascata`, `edicao_bloqueio`,
  `planejamento_versao`) e alargou dois ENUMs; **não pediu variável nova**.
  Antes dele a produção estava 23 commits atrás do trabalho — e ficou assim por
  dias sem ninguém notar, porque nada avisa. Confira `git rev-list --count
  origin/main..<branch>` antes de dizer que "está no sistema".
  **Último deploy: 2026-10-26, PR #46** (`dad256a`) — os dois botões de criar
  na linha do título do projeto e a correção do campo de data, que deixava
  invisível o número sendo digitado. Sem migração e sem variável nova: a
  mudança é só de tela. **Ainda NÃO foi ao ar** o que veio depois dele: os
  três modos do plano de ação estão na branch
  `claude/acesso-planejamento-controladoria-9pe28s`, sem PR aberto.
  (Anterior: **2026-09-04, PRs #13 a #20** (oito merges em dois dias: 🎤 da
  etapa inteira, questionário da tempestade e a revisão pelo time de agentes).
  A migração acrescenta `coleta_rodada.prazo` (PR #17) e dois índices
  (`idx_fator_plan_ano`, `idx_cenario_plan_ano`, PR #20); **não pediu
  variável nova.) O sinal de que aquela versão subiu está no cron de avisos: entre
  2026-09-02 e esse deploy, `cli/notificar.php` morria na primeira escrita
  (classe `Versao` fora do autoloader), mandava o primeiro e-mail da lista e
  caía — *Cron Runs* do serviço `avisos` deve mostrar falha diária nesse
  intervalo e execução limpa depois. Ninguém confirmou o print ainda.
- **Ler o deploy certo.** A Railway tem duas abas de log e elas confundem:
  *Build Logs* é a construção da imagem (Dockerfile) e **não** mostra a
  migração; o que interessa está em *Deploy Logs*, onde o `entrypoint.sh`
  escreve. Um deploy saudável imprime, nesta ordem:
  `entrypoint: iniciando na porta 8080` → `Aplicando migração do banco...` →
  `migrate: conectando em mysql.railway.internal:3306/railway (usuário root).`
  → `migrate: ok.` → a linha do `php -S` com os trabalhadores
  (`PHP_CLI_SERVER_WORKERS` — 8 no Dockerfile; o log de 2026-09-02 mostrou 10,
  a variável está sobrescrita no serviço). Sem o `migrate: ok.` o `set -e` do
  entrypoint aborta o start e o deploy nunca fica *Active* — a Railway mantém o
  anterior no ar. É a proteção principal: **não a contorne** com `|| true`.
  **As linhas de cada passo do migrate só saem quando o passo AGE.** Elas moram
  dentro das guardas de `information_schema` (`garantirColuna`, `garantirFk`, o
  `str_contains` que testa o ENUM), então "a linha do CRUZAMENTO não apareceu"
  significa "a produção já tinha", não "o passo foi pulado" — foi o que
  aconteceu em 2026-09-02, quando o banco de produção estava à frente do
  código. É a direção segura, e só é segura porque **toda migração deste
  repositório é aditiva**: cria tabela, coluna, índice, FK, alarga ENUM; nunca
  apaga nem estreita. Por isso o *rollback* de código (Railway → *Deployments*
  → deploy anterior → *Redeploy*) nunca precisa de rollback de schema — o
  código velho ignora a coluna nova. Quem quebrar essa regra quebra o rollback.
- O servidor é o embutido do PHP (`php -S` no `entrypoint.sh`). Hoje é o que
  roda em **produção**, para os usuários da cooperativa; php-fpm + nginx continua sendo
  a evolução recomendada quando a carga pedir (ver `docs/DEPLOY-RAILWAY.md`),
  não um bloqueio.
- Após deploy com mudança de CSS/JS, um refresh normal já pega a versão nova
  (graças ao `versao_asset`).
- E-mail: variáveis `SMTP_*` e `EMAIL_REMETENTE` (tabela em
  `docs/DEPLOY-RAILWAY.md`); sem elas os avisos ficam desligados. O envio
  diário depende de um cron do Railway chamando `php cli/notificar.php`.
- **Backup** (`cli/backup.sh`, com `restaurar`/`verificar`/`listar`): é um dump
  do MySQL e só — o banco guarda TUDO, inclusive os anexos dos comentários, e
  não existe pasta de arquivos para copiar. A conexão sai de `config/config.php`
  (uma verdade só) e a senha vai num arquivo de opções temporário, nunca em `-p`
  na linha de comando, que o `ps` de qualquer usuário lê. Decisões que não podem
  ser desfeitas: são **dois passos de dump** no mesmo fluxo — estrutura de tudo,
  dados de tudo menos `sessao`/`login_tentativa`/`coleta_tentativa` (restaurar
  sessão devolve acesso a quem estava logado no dia do dump, com o cookie de 30
  dias ainda de pé) —, e por isso a marca de fim é **própria**
  (`-- FIM DO BACKUP`, escrita só se os dois passos voltarem zero): o
  `-- Dump completed` do mysqldump fecha o PRIMEIRO passo e cai no meio do
  arquivo, então um dump cortado durante os dados passava por íntegro. O arquivo
  só ganha o nome final depois de verificado (até lá é `.parcial`), nasce `0600`
  e leva o nome do BANCO no prefixo — com prefixo fixo, a faxina de retenção de
  um ambiente contava os arquivos do outro. No Railway o disco é efêmero: o cron
  diário só serve com um **Volume** montado e `BACKUP_DIR` apontando para ele
  (ver `docs/DEPLOY-RAILWAY.md`). O script **avisa** quando o destino está no
  disco do contêiner (`avisar_efemero`, ponto de montagem `/`), e só no
  provedor: na máquina de quem desenvolve, `/` é disco de verdade e o aviso
  apareceria sempre — aviso que aparece sempre é aviso que ninguém lê.
- **Cópia fora do provedor** (`cli/backup_remoto.php`, Backblaze B2): o backup
  local protege contra erro DENTRO do Railway; não protege contra perder o
  Railway. Sai de dentro do `backup.sh`, **depois** de o arquivo ter passado por
  íntegro, e falha no envio **não** derruba o backup — o arquivo local existe, e
  devolver erro faria o cron marcar como perdido um backup que está feito. Sem
  as variáveis `B2_*` não faz nada e não reclama.
  Três decisões: é **PHP**, não shell (a imagem tem PHP por definição; `curl` de
  linha de comando pode não estar lá); é **B2 e não S3** (a API nativa é
  token em três chamadas — a da Amazon e as compatíveis exigem assinar cada
  pedido com SigV4, que é criptografia escrita à mão para resolver um upload); e
  o envio usa `CURLOPT_UPLOAD` com o método trocado para POST — `POSTFIELDS`
  carregaria o dump inteiro na memória e um POST com `READFUNCTION` não tem como
  anunciar o tamanho (o PHP não expõe `CURLOPT_POSTFIELDSIZE`), virando
  `chunked` e pendurando o envio. `B2_API_URL` existe para a bateria apontar a
  um serviço de mentira.
- **Os dois serviços de cron estão ligados em produção** — o cliente confirmou
  em 2026-09-01 (`44bd2ff`), e por isso os itens 0 e 6 do backlog saíram da
  fila. Os dois rodam a **mesma imagem** do web (o Dockerfile instala o
  `default-mysql-client` justamente para o `backup.sh` existir lá), como
  serviços separados, sem porta, cada um com *Custom Start Command* e *Cron
  Schedule* em *Settings*:

  | Serviço | Comando | Cron (UTC) | Em Brasília | Precisa de |
  |---|---|---|---|---|
  | `backup` | `./cli/backup.sh` | `0 7 * * *` | 04h | Volume em `/backups`, `BACKUP_DIR=/backups`, `BACKUP_MANTER=14` |
  | avisos | `php cli/notificar.php` | `0 11 * * *` | 08h | `SMTP_*`, `EMAIL_REMETENTE` |

  > **Corrigido em 2026-12-21, a pedido do cliente (pelo conector da Railway).** Até ali o *Custom
  > Start Command* do serviço `backup` era uma **RESTAURAÇÃO** do dump mais novo (`ls -1t
  > ./backups/railway-*.sql.gz | head -1 | xargs -I {} ./cli/backup.sh restaurar {} || echo …`) no
  > cron `0 7 * * *`; sem Volume e sem `CONFIRMAR`, não fazia nada — nem backup, e o MySQL não tinha
  > nenhum backup nativo. Agora o serviço está como a tabela acima: comando `./cli/backup.sh`,
  > Volume `backups-dump` (10 GB) em `/backups`, `BACKUP_DIR=/backups`, `BACKUP_MANTER=14`, cron
  > `0 7 * * *`; as variáveis `B2_*` já existiam, então a cópia fora do provedor sai junto. **Nunca
  > voltar o comando de restauração para o cron.** Prova: execução manual em 21/12 23h27 (BRT) gravou
  > `/backups/railway-2026-12-20-232746.sql.gz` (2,5 MB, 83 tabelas, ✓) e enviou a cópia ao B2
  > (`controladoria/…`); log lido com `railql-query` `logs{service=backup}`. No mesmo dia foi feito um **backup nativo do
  > volume do MySQL** (id `5a5a54f3-c281-4cdd-b388-09465fa06478`, 1.736 MB, sem expiração) — é o
  > banco do marco `antes-acompanhamento-do-plano` (`docs/PONTOS-DE-RESTAURACAO.md`).

  A Railway agenda em UTC, três horas à frente. *Serverless* fica desligado (a
  própria tela diz que não existe para serviço com cron) e *Teardown* também.
  **Sem o Cron Schedule o serviço vira servidor**: roda, termina em segundos, a
  Railway reinicia, e assim a noite inteira — gasta o crédito do plano e enche
  o log. O `backup.sh` confere o próprio arquivo e só o batiza (`.parcial` →
  `.sql.gz`) depois de íntegro; a linha do ✓ traz o tamanho e o número de
  tabelas, e é ela que se procura no log.
  **Configurado não é funcionando.** A aba *Settings* prova a configuração; a
  aba **Cron Runs** é o único lugar que prova a execução — falha de cron não
  acorda ninguém, por construção. E o log do plano Hobby dura **7 dias**: não
  dá para olhar três semanas atrás. Por isso a conferência é ritual mensal
  (passo 8 de `docs/DEPLOY-RAILWAY.md`: a cópia que fica no computador de
  alguém é a prova que não expira), e o tamanho do arquivo impresso no ✓ fecha
  a retenção — até 50 MB cabem 30 dias no volume de 5 GB do Hobby; 50–150 MB,
  14; 150–300 MB, 7; acima de 300 MB o caminho é tirar os anexos do banco, não
  encolher a retenção. O pico no disco é `BACKUP_MANTER + 1` arquivos, porque a
  faxina roda **depois** de gravar o novo.
  **Nunca force o backup com `*/5 * * * *`.** O truque de encurtar o cron para
  provar que roda, que o roteiro do e-mail usa, é inofensivo lá (a tabela
  `envio_email` não deixa mandar duas vezes) e **destrutivo aqui**: cada
  execução gera um arquivo, a faxina apaga tudo além dos 14 mais novos, e em 70
  minutos os 14 dias de histórico viram 14 cópias da última hora. Para uma
  execução avulsa use *Redeploy* no serviço `backup` (uma rodada, sem mexer no
  agendamento); se for mesmo preciso repetir, suba `BACKUP_MANTER` para 30
  antes e devolva depois.

## Convenções de entrega

- **Número lançado pelo negócio não se toca** (regra do cliente, 2026-11-26 — ver o
  aviso no topo de *Projeção de Resultados 2027*). Antes de mesclar, explique ao
  cliente o impacto em número de qualquer mudança que mexa em cálculo — o que muda,
  em quais linhas e quanto — e espere a resposta. `testes/lancamentos_intocados.php`
  verde é condição de mescla.
- **Ponto de restauração a cada PR** (pedido do cliente, 2026-11-27: "a cada PR que
  subir, registre uma posição atual do sistema para podermos resgatar se houver a
  necessidade"). Duas coisas, sempre:
  1. **No próprio PR**, uma linha nova no topo da tabela de
     `docs/PONTOS-DE-RESTAURACAO.md`: número, data, o que entra, o **estado antes**
     (= `origin/main` no momento da mescla) e se mexe em `database/`. O SHA da mescla
     da linha anterior se completa aqui também.
  2. **No PR seguinte**, completar o SHA da mescla da linha anterior.
  O ponto é o SHA do "estado antes" (o `main` não é reescrito, então ele não some).
  Etiquetas `restauracao/pr-NNN` NÃO são possíveis desta sessão: o proxy recusa enviar
  tag (HTTP 403 em `git push origin refs/tags/...`, testado em 2026-11-27); o documento
  traz o script para quem tiver acesso criá-las. Como voltar (reverter um PR com
  `git revert -m 1`, ou *Redeploy* na Railway em emergência) e por que o banco não volta
  junto estão no próprio documento. Todos os PRs até o #164 entraram retroativamente.
- **Reversão de 2026-11-26:** a pedido do cliente, o #153 (Ctrl + clique para marcar
  linhas da DRE) e o #154 (anotações) foram revertidos; o código voltou ao estado de
  depois do #152. Não reimplante a marcação de linhas sem um pedido novo.
- **Notas da tela: curtas e diretas** (pedido do cliente, 2026-11-25: "esses
  comentários devem ser mais objetivos, de fácil entendimento e direto ao
  ponto"). A nota embaixo de um quadro diz o que a pessoa precisa para agir —
  onde lançar, o que o número significa, de onde vem — em uma ou duas frases.
  O porquê das regras, os casos e o histórico ficam aqui no CLAUDE.md e nos
  comentários do código, não na tela. Não repita na nota o que a tabela ou o
  título já mostram.
- Branch de trabalho: **`claude/acesso-planejamento-controladoria-9pe28s`** —
  desenvolver, commitar e fazer `git push -u origin` sempre nessa branch, e
  levar ao `main` por pull request (o `main` é produção — ver *Deploy*). A
  branch anterior, `claude/git-repo-overview-d17774`, foi o PR #1 e está
  encerrada; `docs/ESTADO-IMPLEMENTACAO.md` ainda a cita porque é um
  **retrato datado** (2026-08-02), não o estado atual.
  **PR mesclado é PR terminado**: o trabalho seguinte reinicia a branch a
  partir do `main` (`git fetch origin main && git checkout -B <branch>
  origin/main`) em vez de empilhar commits sobre a história já mesclada — foi
  assim depois do PR #4, e um `push --force-with-lease` é aceitável quando a
  branch só continha o que já entrou.
  Nesta sessão o clone é raso: antes de comparar branches, busque com
  `+refs/heads/*:refs/remotes/origin/*` — um `git rev-list` sem as referências
  remotas devolve vazio e parece "nada pendente".
- Mensagens de commit em português, primeira linha descritiva.
- Ao concluir trabalho grande: rodar o time de agentes de revisão
  (segurança, corretude, infra, frontend, testes) e aplicar os achados
  confirmados; manter a responsividade mobile; rodar `./testes/rodar.sh`
  antes de commitar. Defeito corrigido vira **prova na bateria**, no mesmo
  commit: é o que impede que ele volte na refatoração seguinte sem ninguém
  notar. A última rodada é `docs/REVISAO-2026-09-04.md` — o que foi
  corrigido, o que espera decisão do cliente (seeds ilustrativos, força bruta
  no login, PIN de questionário longo, política das FKs de `acao_por`) e o
  que ficou como pendência técnica. Regras que nasceram dela e não devem
  regredir: `Database.php` carrega `Versao.php` (as CLIs escrevem sem
  autoloader); `Database::afetadas` também marca o pulso; todo caminho que
  apaga fator passa por `Fatores::apagar` (vozes dos cruzamentos que caem
  por CASCADE); a contenção de PIN roda ANTES de resolver o PIN nas rotas
  sem token (`PublicoController::exigirOrigemComFolga`); `SessaoBanco`
  implementa `validateId`; o 🎤 não assume tempestade com questionário
  (`QUESTIONARIO_ABERTO`); na funcional, guarda `if [ -n "$X" ]` só depois de
  um `afirma` que FALHE com `$X` vazio, e pular seção é falha, não ✓.
  Como a rodada foi feita, para repetir: cinco agentes em paralelo, um por
  frente, cada um com o mandato de **conferir o achado no código antes de o
  relatar** e de gravar o relatório num arquivo do scratchpad — o limite de
  uso da sessão caiu no meio, os cinco morreram por `429`, e o que estava em
  arquivo sobreviveu; o que estava só na resposta final se perdeu. Retomados
  por mensagem depois do limite voltar, terminaram de onde pararam. Achado
  vira correção **só com prova nova na bateria**, e a documentação
  (`docs/DEPLOY-RAILWAY.md`, este arquivo, o parecer) entra no mesmo PR.
- Acessibilidade que já custou defeito: as seções **não são destruídas** ao
  navegar (só ganham `d-none`), então id repetido entre telas coexiste no
  documento e o `for` do label casa sempre com o primeiro — ids de tela levam
  sufixo (`sel-ano-swot`) ou viram atributo (`data-novo-fator`). Botão de cor
  própria precisa de `--bs-btn-focus-shadow-rgb`, senão fica sem indicador de
  foco. Alvo de toque no celular cresce por **dimensão real**, nunca por
  `::after` sobreposto — áreas invisíveis de botões vizinhos se cobrem e o
  toque na fronteira vai para o errado.
- Roadmap e especificações: `docs/PLANEJAMENTO-SISTEMA.md` (fases 1–6 já
  entregues) e `docs/BACKLOG-EVOLUCAO.md` — o backlog vivo, com o veredito de
  o que vale ou não construir. **Estado em 2026-09-02: tudo entregue ou
  ligado, menos um item** — `4d`, a síntese dos Cruzamentos da SWOT (fatia 4,
  §6 de `docs/CRUZAMENTOS-SWOT.md`, esforço P, ordem 1). Os itens 0 (SMTP +
  cron) e 6 (backup) não foram construídos, foram **ligados** pelo cliente em
  2026-09-01, e viraram conferência periódica. O Mapa BSC com raias foi
  descartado nesta forma. Leia o backlog **na ponta da branch**: a cópia do
  `main` fica para trás entre um PR e outro, e foi dela que saiu uma
  recomendação de "ligar backup e SMTP" que já estavam ligados.
- `docs/DEPLOY-RAILWAY.md`: o roteiro de operação — serviços, variáveis,
  volume, crons, o que cada tela deve mostrar e a tabela de "se der errado".
  É escrito para o cliente executar sozinho; mudança de infraestrutura entra
  lá antes de entrar em conversa.
- `docs/REFATORACAO-GTD-COLETA.md`: o fluxo GTD da Coleta como ficou (matriz
  única, arraste, menu da pílula, saídas da ideia encaminhada), as decisões do
  cliente e os defeitos que a validação pegou. Leia antes de mexer na condução da
  tempestade.
- `docs/CRUZAMENTOS-SWOT.md`: o plano dos **cruzamentos (TOWS)** — a quinta tela
  do diagnóstico, o modelo de dados (tipo derivado do par, par único por ano),
  a ponte para a cascata e as cinco fatias de entrega. **Fatias 1, 2, 3 e 5
  entregues** (tabela, API e tela; o relatório do §7; o cruzamento que vira
  ação, §10; a sala que propõe o par pelo celular, §11 — decisão do cliente
  contra a recomendação, e o §11 registra o que a escolha obrigou). O §9
  guarda o que foi decidido na execução — entre outras coisas, que o
  `destino_tipo`/`destino_id` polimórfico do plano **não entrou** na tabela: a
  fatia 3 foi pelo mesmo caminho do fator da SWOT (`acao_em`, `acao_por`,
  `desdobramento_id`), e coluna que nada escreve é regra que ninguém testa.
  **Falta só a síntese** (§6): um campo de prosa por bloco ("o que este bloco
  diz ao planejamento") mais um geral, guardados por planejamento e ano,
  acima das colunas na tela e antes dos blocos no relatório — sem virar campo
  estruturado. É o item `4d` do backlog e o último pedaço da etapa. O §12
  lista o que ficou fora de propósito.

## Limites do ambiente de sessão

- O proxy da sessão **bloqueia `*.up.railway.app`** (`CONNECT tunnel failed,
  403`). Não é possível abrir o sistema em produção daqui nem conferir um
  deploy pela URL (não há rota de saúde própria; o Railway olha a porta). A
  verificação de deploy é feita
  pelo cliente — print das abas *Deployments*, *Deploy Logs* e *Cron Runs* — e
  a leitura desses prints é o trabalho. **Não afirme que "está no ar" sem uma
  dessas evidências**; o que dá para provar daqui é o estado do Git
  (`origin/main` contém o commit) e o conteúdo da migração.
- CDNs também são bloqueados — por isso o Bootstrap e o `qrcode.js` são
  vendorados, e o projeto não tem dependência PHP nenhuma de propósito.
- O Chromium do Playwright está em `/opt/pw-browsers` e o MariaDB local sobe
  com socket em `/tmp` (detalhes em *Rodando localmente*).
- O **limite de uso** da sessão pode acabar no meio de um trabalho longo e
  voltar depois. O que sobrevive é o que está em arquivo ou em commit; por
  isso relatórios de agentes vão para o scratchpad, e serviços locais sobem
  desprendidos do shell (`setsid nohup … & disown`) — os dois já custaram uma
  retomada.
