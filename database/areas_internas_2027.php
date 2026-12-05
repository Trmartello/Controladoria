<?php

/**
 * CARGA INICIAL das ÁREAS INTERNAS e do backlog da Controladoria (cliente, 2026-12-05: "já adicione as áreas
 * internas de controladoria, auditoria, contabilidade, ambiental, financeiro, logística"). É só o ponto de
 * partida: o administrador cadastra, renomeia e desativa as áreas em Cadastros › Áreas internas, e nenhuma
 * área precisa ser descartada por não estar aqui. Os itens do backlog da Controladoria são as pendências em
 * aberto levantadas nas conversas de 02 a 04/12 — o cliente revisa e retira o que não valer (× na fila).
 */
return [
    'chave' => 'areas_internas_2027',
    'ano' => 2027,
    'areas' => ['Ambiental', 'Auditoria', 'Contabilidade', 'Controladoria', 'Financeiro', 'Logística'],
    'backlog' => [
        'Controladoria' => [
            ['Fechar o desafio de 2% da Copérdia: faltam R$ 30,7 mi (subir o % considerado, receita/preço/mix, pessoal além do PPR).', 'ALTA'],
            ['Confirmar o backup diário da produção: volume em /backups e a linha ✓ no log das 7h.', 'ALTA'],
            ['Levantamento de oportunidades 2027: depreciação (8.10) × custo das vendas — pergunta à contabilidade.', 'MEDIA'],
            ['Confirmar o crédito de +R$ 714 mil do centro 5152 em março (rateio 14.3).', 'MEDIA'],
            ['Visão do rateio 14.3 por centro e mês dentro do site, com prévia.', 'BAIXA'],
            ['Calendário de fechamento mensal: rateios preenchidos antes de o mês entrar no realizado.', 'BAIXA'],
        ],
    ],
];
