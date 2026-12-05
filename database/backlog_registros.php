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
];
