<?php

/**
 * DISTRIBUIÇÃO DO RATEIO ADMINISTRATIVO (16.1) PELO HISTÓRICO — o percentual do total do ano que cada
 * negócio recebeu do ADM (tabela do cliente, 2026-11-30: "distribuir o adm para cada negócio com base
 * neste percentual"). Usada só na VISÃO "Distribuição ADM pelo histórico" (chave acima da DRE, de cada
 * usuário): a distribuição oficial continua a da planilha de critérios, ao vivo. Percentuais como na
 * tabela do cliente, por código do negócio; o motor normaliza para somarem 100%. A Usina (17) não
 * recebe rateio administrativo.
 */
return [
    'fonte' => 'Tabela "% do total do ano" do cliente (30/11/2026)',
    'ano_padrao' => 2026,
    'rotulos' => [2024 => '2024', 2025 => '2025', 2026 => '2026 (jan–out)'],
    'anos' => [
        2024 => ['8' => 33.40, '1' => 20.75, '6' => 14.53, '9' => 11.00, '2' => 10.40, '4' => 3.93, '11' => 2.37, '13' => 2.37, '7' => 1.17, '12' => 0.08],
        2025 => ['8' => 33.50, '1' => 21.70, '6' => 13.76, '9' => 11.32, '2' => 8.96, '4' => 4.59, '11' => 2.54, '13' => 2.62, '7' => 0.92, '12' => 0.10],
        2026 => ['8' => 34.48, '1' => 21.64, '6' => 13.42, '9' => 11.52, '2' => 9.59, '4' => 4.19, '11' => 2.55, '13' => 1.70, '7' => 0.82, '12' => 0.09],
    ],
];
