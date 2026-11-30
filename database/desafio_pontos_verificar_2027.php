<?php

/**
 * PONTOS A VERIFICAR COM O NEGÓCIO — desafio 2027 (revisão da administração, 2026-11-30: "esses
 * apontamentos acima foram levantados, porém precisamos confirmar com o negócio. Garanta que essas
 * informações estejam destacadas nos apontamentos, pois são pontos que precisarão ser verificados").
 *
 * Aplicada UMA VEZ (`carga_conteudo`) por `DesafioApontamento::carregarPontos`: cada ponto vira um
 * apontamento do administrador (sem autor) com a marca `verificar` — destacado em amarelo na
 * janela, na célula do Desafio, no quadro abaixo da DRE e no Corporativo, até alguém marcar
 * "Verificado". Os que têm valor entram a 100% desde já (escolha do cliente: "100% já, marcado a
 * verificar"); os demais são perguntas, de valor zero. Nas linhas travadas (rateios) só cabe a
 * pendência de valor zero.
 *
 * E o PPR (cliente: "será considerado 1 PPR para 2027 […] um valor fixo para toda a empresa. O
 * negócio não pode ajustar"): as sugestões do PPR da carga `desafio_apontamentos_2027` passam a
 * dizer que é decisão da empresa — sem a marca, porque não dependem do negócio.
 *
 * Os pontos com `$var` vieram da varredura pedida na mesma revisão ("procure por outros apontamentos
 * que possam ter passado em branco"): contas reduzidas de jan–out/2026 contra jan–out/2025 sem
 * apontamento próprio; todos aprovados como perguntas, de valor zero.
 *
 * Nada aqui toca o que os negócios lançaram. Não editar à mão sem atualizar a marca da carga.
 */
$rev = 'Levantado na revisão da administração (30/11/2026); confirmar com o negócio. ';
$var = 'Levantado na varredura da Controladoria (realizado jan–out 2026 × jan–out 2025, conta a conta), incluído pela administração em 30/11/2026; confirmar com o negócio. ';

return [
    'chave' => 'desafio_pontos_verificar_2027',
    'ano' => 2027,
    'ppr' => [
        'titulo' => '1 PPR em 2027 — decisão da empresa (diretriz 1,5)',
        'prefixo' => 'Decisão da empresa (30/11/2026): será considerado 1 PPR para 2027, valor fixo para toda a empresa; '
            . 'o negócio não ajusta (só mexendo à mão na despesa com pessoal, o que não é a orientação). ',
    ],
    'pontos' => [
        // 1 - CEREAIS
        ['negocio' => '1', 'conta' => '4.1', 'valor' => 350000.0, 'titulo' => 'Brindes de R$ 350.000 que não se repetem em 2027',
            'justificativa' => $rev . 'Identificado R$ 350.000,00 de custo referente à conta de brindes (3150 BRINDES E DOAÇÕES, no Custo das vendas). Não será realizado em 2027.'],
        ['negocio' => '1', 'conta' => '8.1', 'valor' => 0.0, 'titulo' => 'Despesas com vendas: crescimento da conta',
            'justificativa' => $rev . 'Questiona-se o crescimento da conta. Foram levadas em conta as vendas de exportação já realizadas?'],
        ['negocio' => '1', 'conta' => '8.5', 'valor' => 0.0, 'titulo' => 'Folha: crescimento de 13%, acerto e Employer',
            'justificativa' => $rev . 'Rever o crescimento da folha, que está em 13%. Verificar a estimativa de valores para o acerto de Marli Sensolo. Há perspectiva de mudar funcionário para Employer? (O PPR de 1 salário já está no apontamento da diretriz.)'],
        ['negocio' => '1', 'conta' => '8.7', 'valor' => 0.0, 'titulo' => 'Honorários advocatícios: verificar valores',
            'justificativa' => $rev . 'Honorários advocatícios (3245 SERVIÇOS HONORÁRIO ADVOCATÍCIO, em Serviços profissionais): verificar valores.'],
        ['negocio' => '1', 'conta' => '8.8', 'valor' => 0.0, 'titulo' => 'Comunicação de dados: verificar valores',
            'justificativa' => $rev . 'Comunicação de dados (3211 COMUNICAÇÃO DE DADOS, em Serviços em geral): verificar valores.'],
        // 4 - LEITE
        ['negocio' => '4', 'conta' => '2.1', 'valor' => 0.0, 'titulo' => 'Devolução de venda a sócios: revisar valores',
            'justificativa' => $rev . 'Devolução de venda a sócios (3007): revisar valores. É possível entregar valor melhor?'],
        // 6 - FÁBRICA DE RAÇÕES
        ['negocio' => '6', 'conta' => '8.5', 'valor' => 0.0, 'titulo' => 'Funcionários: Mafra e alocação em custo × despesa',
            'justificativa' => $rev . 'Verificar a redução de funcionários da fábrica de Mafra. Verificar a alocação de funcionários (geral), conferindo se estão alocados em custo ou em despesa.'],
        // 7 - UTM
        ['negocio' => '7', 'conta' => '9.4', 'valor' => 0.0, 'titulo' => 'Alienação de ativos: certificar valores e efetivação',
            'justificativa' => $rev . 'Receita de alienação de ativos: certificar os valores lançados e a sua efetivação.'],
        ['negocio' => '7', 'conta' => '1.1', 'valor' => 0.0, 'titulo' => 'Operação das vendas e corte do reflorestamento da ACERCC',
            'justificativa' => $rev . 'Como é a operação das vendas? Verificar se o planejamento contempla o corte no reflorestamento da ACERCC.'],
        // 8 - AGROPECUÁRIAS
        ['negocio' => '8', 'conta' => '9.2', 'valor' => 0.0, 'titulo' => 'Provisões e perdas: revisar valores e critério',
            'justificativa' => $rev . 'Revisar os valores e o critério utilizado para projetar 2027. Melhorar valores.'],
        ['negocio' => '8', 'conta' => '9.1', 'valor' => 0.0, 'titulo' => 'Outras receitas: revisar valores projetados',
            'justificativa' => $rev . 'Outras receitas: revisar os valores projetados.'],
        ['negocio' => '8', 'conta' => '11.2', 'valor' => 900000.0, 'titulo' => 'Hedge: melhorar o resultado financeiro em ~R$ 900 mil',
            'justificativa' => $rev . 'Hedge: rever os valores para 2027. O saldo da conta de hedge tem que melhorar o resultado financeiro em torno de R$ 900.000,00 (variação positiva 3363 na 11.1; negativa 3364 na 11.2).'],
        ['negocio' => '8', 'conta' => '4.1', 'valor' => 750000.0, 'titulo' => 'Acerto de estoque: oportunidade de R$ 750 mil',
            'justificativa' => $rev . 'Acerto de estoque: revisar valores e considerar a oportunidade de melhoria de R$ 750.000,00 na otimização e redução de perda de estoques, que está acima da média (3148 ACERTOS DE ESTOQUES, no Custo das vendas).'],
        // 9 - SUPERMERCADOS
        ['negocio' => '9', 'conta' => '4.1', 'valor' => 0.0, 'titulo' => 'Mercadorias deterioradas e custo das vendas',
            'justificativa' => $rev . 'Mercadorias deterioradas e indedutíveis (3081): revisar valores. Custo das vendas: revisar a possibilidade de redução.'],
        ['negocio' => '9', 'conta' => '4.1', 'valor' => 0.0, 'titulo' => 'Perdas, acertos de estoque e produtos parados',
            'justificativa' => $rev . 'Perda de mercadorias / acertos de estoques / produtos parados há mais de 1 ano: verificar a proposta de valores para 2027 e planejar ações para redução.'],
        ['negocio' => '9', 'conta' => '8.15', 'valor' => 0.0, 'titulo' => 'Despesas tributárias: aumento de 15%',
            'justificativa' => $rev . 'Certificar-se do aumento de 15% da conta. É proporcional ao faturamento? Ou o que foi considerado?'],
        // 11 - POSTOS DE COMBUSTÍVEIS
        ['negocio' => '11', 'conta' => '9.2', 'valor' => 0.0, 'titulo' => 'Provisões e baixa de créditos incobráveis em 2027?',
            'justificativa' => $rev . 'Provisão de perdas / baixa de créditos incobráveis: haverá este valor para 2027?'],
        // 12 - POSTOS DE RESFRIAMENTO DE LEITE
        ['negocio' => '12', 'conta' => '1.1', 'valor' => 0.0, 'titulo' => 'Prestação de serviços: R$ 0,05 ou 0,06 por litro e volume da Alfa',
            'justificativa' => $rev . 'Verificar se está sendo considerado R$ 0,05 ou R$ 0,06 o valor por litro na prestação de serviços; considerar o valor real. Está sendo considerado o volume da Alfa (Mafra), além do volume da Copérdia?'],
        ['negocio' => '12', 'conta' => '16.1', 'valor' => 0.0, 'titulo' => 'Rateio administrativo: validar valores',
            'justificativa' => $rev . 'Validar os valores do rateio administrativo.'],
        // 13 - UBS
        ['negocio' => '13', 'conta' => '4.1', 'valor' => 0.0, 'titulo' => 'Custo das vendas: aumento de 57,5%?',
            'justificativa' => $rev . 'Verificar o custo das vendas: aumento de 57,5%?'],
        ['negocio' => '13', 'conta' => '14.3', 'valor' => 0.0, 'titulo' => 'Rateio corporativo: verificar',
            'justificativa' => $rev . 'Verificar o rateio corporativo.'],
        ['negocio' => '13', 'conta' => '8.15', 'valor' => 0.0, 'titulo' => 'Multas fiscais estaduais: verificar',
            'justificativa' => $rev . 'Verificar as multas fiscais estaduais (3103) em despesas tributárias.'],
        // VARREDURA DA CONTROLADORIA (aprovada pela administração em 30/11/2026), jan–out 2025 → 2026
        ['negocio' => '2', 'conta' => '4.1', 'valor' => 0.0, 'titulo' => 'Brindes e doações: R$ 37 mil → R$ 1,13 mi; repete?',
            'justificativa' => $var . 'BRINDES E DOAÇÕES (no Custo das vendas) foi de R$ 37 mil para R$ 1,13 mi. Vai se repetir em 2027? (O mesmo caso dos R$ 350 mil do Cereais.)'],
        ['negocio' => '2', 'conta' => '4.1', 'valor' => 0.0, 'titulo' => 'Doações de vacinas a parcerias: critério para 2027',
            'justificativa' => $var . 'DESP DOAÇÕES VACINAS PARCERIAS foi de R$ 15,8 mi para R$ 18,1 mi (+15%). Qual o critério para 2027?'],
        ['negocio' => '2', 'conta' => '2.1', 'valor' => 0.0, 'titulo' => 'Devolução de venda a sócios: +69%',
            'justificativa' => $var . 'DEVOLUÇÃO VENDA SÓCIO foi de R$ 3,8 mi para R$ 6,5 mi (+69%). Revisar valores; é possível entregar valor melhor? (A mesma pergunta feita ao Leite.)'],
        ['negocio' => '2', 'conta' => '2.3', 'valor' => 0.0, 'titulo' => 'ICMS sobre venda a sócio: +158% com receita −2%',
            'justificativa' => $var . 'ICMS S/ VENDA SÓCIO foi de R$ 5,0 mi para R$ 13,0 mi (+158%), com a receita de vendas 2% menor. Mudou a tributação? Como está na proposta de 2027?'],
        ['negocio' => '2', 'conta' => '8.5', 'valor' => 0.0, 'titulo' => 'Cursos e especializações: R$ 0,10 → 0,99 mi; repete?',
            'justificativa' => $var . 'CURSOS E ESPECIALIZAÇÕES foi de R$ 0,10 mi para R$ 0,99 mi. Vai se repetir em 2027?'],
        ['negocio' => '2', 'conta' => '8.3', 'valor' => 0.0, 'titulo' => 'Eventos com associados: R$ 16 mil → R$ 424 mil',
            'justificativa' => $var . 'EVENTOS COM ASSOCIADOS foi de R$ 16 mil para R$ 424 mil. Vai se repetir em 2027?'],
        ['negocio' => '1', 'conta' => '4.1', 'valor' => 0.0, 'titulo' => 'Royalties: R$ 60 mil → R$ 727 mil; repete?',
            'justificativa' => $var . 'ROYALTIES (no Custo das vendas) foi de R$ 60 mil para R$ 727 mil. Vai se repetir em 2027?'],
        ['negocio' => '4', 'conta' => '9.2', 'valor' => 0.0, 'titulo' => 'PDD de R$ 14,4 mi e juros ativos de R$ 14,5 mi: mesma origem?',
            'justificativa' => $var . 'PROVISÃO P/ DEVEDORES DUVIDOSOS (R$ 14,4 mi, 9.2) e JUROS ATIVOS SÓCIO (R$ 14,5 mi, 11.1) são novos em 2026. Têm a mesma origem? Se a provisão não se repetir em 2027, os juros provavelmente também não — as sugestões das duas linhas devem andar juntas.'],
        ['negocio' => '6', 'conta' => '8.1', 'valor' => 0.0, 'titulo' => 'Fretes sobre vendas surgiram em 2026 (R$ 16,6 mi)',
            'justificativa' => $var . 'FRETES S/ VENDAS foi de R$ 7 mil para R$ 16,6 mi. Mudou o modelo de venda? O frete está no preço?'],
        ['negocio' => '8', 'conta' => '8.15', 'valor' => 0.0, 'titulo' => 'Taxas e alvarás federais: R$ 214 mil → R$ 2,06 mi',
            'justificativa' => $var . 'TAXAS ALVARÁS FEDERAIS foi de R$ 214 mil para R$ 2,06 mi. Vai se repetir em 2027?'],
        ['negocio' => '8', 'conta' => '4.1', 'valor' => 0.0, 'titulo' => 'Brindes e doações (R$ 1,6 mi): dá para reduzir?',
            'justificativa' => $var . 'BRINDES E DOAÇÕES (no Custo das vendas): R$ 1,95 mi em 2025 e R$ 1,60 mi em 2026. Dá para reduzir em 2027, como no Cereais?'],
        ['negocio' => '8', 'conta' => '8.1', 'valor' => 0.0, 'titulo' => 'Comissões sobre vendas: conta nova (R$ 452 mil)',
            'justificativa' => $var . 'COMISSÕES S/ VENDAS foi de R$ 5 mil para R$ 452 mil. O que mudou? Vai se repetir em 2027?'],
        ['negocio' => '9', 'conta' => '11.2', 'valor' => 0.0, 'titulo' => 'Juros de financiamento de capital de giro: +349%',
            'justificativa' => $var . 'JUROS S/ FINANC CAPITAL GIRO foi de R$ 0,29 mi para R$ 1,29 mi. Qual a dívida prevista para 2027?'],
        ['negocio' => '9', 'conta' => '8.7', 'valor' => 0.0, 'titulo' => 'Mão de obra de terceiros: R$ 23 mil → R$ 275 mil',
            'justificativa' => $var . 'SERVIÇOS MÃO DE OBRA TERCEIROS foi de R$ 23 mil para R$ 275 mil. Vai se repetir em 2027?'],
        ['negocio' => '8', 'conta' => '8.5', 'valor' => 0.0, 'titulo' => 'Prêmio por desempenho (R$ 2,27 mi): parte do PPR ou adicional?',
            'justificativa' => $var . 'DESP PRÊMIO POR DESEMPENHO FUNCION é conta nova em 2026 (R$ 2,27 mi). Faz parte do PPR ou é um prêmio a mais? Se for a mais, entra em 2027?'],
        ['negocio' => '9', 'conta' => '8.5', 'valor' => 0.0, 'titulo' => 'Prêmio por desempenho (R$ 1,42 mi): parte do PPR ou adicional?',
            'justificativa' => $var . 'DESP PRÊMIO POR DESEMPENHO FUNCION é conta nova em 2026 (R$ 1,42 mi). Faz parte do PPR ou é um prêmio a mais? Se for a mais, entra em 2027?'],
        ['negocio' => '11', 'conta' => '8.5', 'valor' => 0.0, 'titulo' => 'Prêmio por desempenho (R$ 363 mil): parte do PPR ou adicional?',
            'justificativa' => $var . 'DESP PRÊMIO POR DESEMPENHO FUNCION é conta nova em 2026 (R$ 363 mil). Faz parte do PPR ou é um prêmio a mais? Se for a mais, entra em 2027?'],
        ['negocio' => '2', 'conta' => '8.5', 'valor' => 0.0, 'titulo' => 'Prêmio por desempenho (R$ 297 mil): parte do PPR ou adicional?',
            'justificativa' => $var . 'DESP PRÊMIO POR DESEMPENHO FUNCION é conta nova em 2026 (R$ 297 mil). Faz parte do PPR ou é um prêmio a mais? Se for a mais, entra em 2027?'],
        ['negocio' => '8', 'conta' => '4.1', 'valor' => 0.0, 'titulo' => 'Acerto de estoque: de onde vêm os R$ 750 mil?',
            'justificativa' => $var . 'ACERTOS DE ESTOQUES (3148) mostra só −R$ 135 mil em jan–out/2026 (+R$ 805 mil em 2025); MERCADORIAS DETERIORADAS, −R$ 1,25 mi. Os R$ 750 mil do apontamento da revisão vêm da proposta de 2027 ou de perdas em outra conta?'],
    ],
];
