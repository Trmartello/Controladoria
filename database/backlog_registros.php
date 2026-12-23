<?php

/**
 * REGISTROS NO BACKLOG das áreas internas, pedidos pelo cliente no chat (2026-12-05: "sempre que eu falar
 * 'registro no backlog' e passar o nome do setor […] registre no backlog […] grave diretamente, sem pedir a minha
 * permissão. Já podem mesclar automaticamente").
 *
 * Uma linha por pedido, SEMPRE acrescentada no fim, nunca editada nem apagada depois de mesclada: o migrate grava
 * cada uma UMA vez (marca `backlog_registro:<id>` em `carga_conteudo`), no plano da área no ciclo que cobre o ano.
 * Depois disso o item é do sistema — editar ou retirar na tela vale, e o deploy seguinte não o devolve. Se a área
 * ainda não existe, ela é criada. Se o mesmo texto já está no plano (alguém o digitou na tela), não duplica.
 *
 * A prioridade é um palpite (o cliente reclassifica ao montar o plano de trabalho): ALTA, MEDIA ou BAIXA.
 * `id` = data do pedido + sequência do dia; nunca reutilizar.
 */
return [
    ['id' => '2026-12-05-01', 'area' => 'Controladoria', 'ano' => 2027, 'prioridade' => 'ALTA',
        'texto' => "Desafiar as áreas ligadas à gestão do ADM a montar o plano de trabalho 2027 de cada área:\n"
            . "1. Cada área monta o seu plano de trabalho no sistema (Corporativo › Plano de trabalho da área).\n"
            . '2. Cada plano desafia os processos da área, com ações de redução das despesas pertinentes a ela.'],
    ['id' => '2026-12-05-02', 'area' => 'Controladoria', 'ano' => 2027, 'prioridade' => 'MEDIA',
        'texto' => 'Fazer o levantamento de custos da área de Pecuária.'],
    ['id' => '2026-12-05-03', 'area' => 'Controladoria', 'ano' => 2027, 'prioridade' => 'ALTA',
        'texto' => 'Desenvolver o plano de trabalho (plano de negócio) da área de Controladoria para 2027.'],
    ['id' => '2026-12-22-01', 'area' => 'Controladoria', 'ano' => 2027, 'prioridade' => 'ALTA',
        'texto' => "Site do planejamento, etapa 1: BSC e ficha do indicador (prévia mostrada no chat em 22/12/2026, a aprovar):\n"
            . "1. Ligar cada eixo a uma perspectiva do BSC: Financeira; Cooperados e clientes; Processos internos; Aprendizado e crescimento.\n"
            . "2. Ficha do indicador, com campos opcionais: responsável, tolerância, tipo (esforço ou resultado), fonte e fórmula.\n"
            . "3. Acompanhamento do plano agrupado por perspectiva, com o responsável e a situação: na meta, dentro ou fora da tolerância.\n"
            . '4. Confirmar antes: tolerância em % da meta e a perspectiva dos eixos Portfólio e Marca.'],
    ['id' => '2026-12-22-02', 'area' => 'Controladoria', 'ano' => 2027, 'prioridade' => 'MEDIA',
        'texto' => "Site do planejamento, etapa 2: tratamento do desvio e revisão de meta (depende da etapa 1):\n"
            . "1. Indicador fora da tolerância abre o PDCA de 8 etapas: problema, observação, causa raiz (espinha de peixe, causa válida sim/não), plano 5W2H, ação, verificação, padronização e conclusão.\n"
            . "2. Na verificação, se o bloqueio não foi efetivo, volta à etapa 2 (observação).\n"
            . "3. Revisão de meta com justificativa obrigatória e aprovação.\n"
            . '4. Confirmar antes: quem aprova a revisão de meta (sugestão: só o Administrador).'],
];
