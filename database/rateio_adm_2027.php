<?php
/**
 * RATEIO CORPORATIVO ADMINISTRATIVO de 2027 — o total a ratear, mês a mês (linha
 * 16.1, "Rateios Corporativos Administrativo"). Pedido do cliente, 2026-11-24: "gere
 * um critério de rateio por negócio, olhando para a coluna K 'saldo' e por período /
 * mês […] numa proporção de valor orçado. Bloqueia o campo, a célula vai em rateio
 * corporativo administrativo".
 *
 * Origem: planilha `Rateio Corporativo 2027.xlsm` (aba "Rateio Corp ADM"), coluna
 * "Saldo" somada por `periodo`: 514 linhas, 43
 * centros de custo da MATRIZ, tipo CORPORATIVO, total R$ -36026455.97 (o mesmo da linha
 * "Total" da planilha). Sinal da DRE: negativo é despesa. Gerado por script a partir
 * da planilha, sem redigitação.
 *
 * O CRITÉRIO não está aqui: é calculado na hora (`Projecao::rateioAdm`) — a parte de
 * cada negócio é a proporção da proposta de 2027 dele nas linhas de
 * `Projecao::CRITERIO_RATEIO_ADM` (vendas, promoções, pessoal, serviços
 * profissionais, serviços em geral, manutenção, materiais e viagens), como pediu o
 * cliente na planilha "critério de rateios Corp Administrativo.xlsx" — as contas sem
 * valor de lá já estão fora dessas linhas na DRE gerencial (são custo).
 *
 * Decisão do cliente (2026-11-24): o total vai INTEIRO para a 16.1; a 14.3
 * ("Rateios Corporativos Negócio") continua como está, lançável.
 */
return [
    'ano' => 2027,
    'fonte' => 'Rateio Corporativo 2027.xlsm (Rateio Corporativo ADM 2027, 2ª versão de 30/11), aba Rateio Corp ADM, coluna Saldo por período',
    // Conferência: a soma dos meses (o carregamento recusa se não bater).
    'total' => -36026455.97,
    // mês => saldo a ratear (sinal da DRE)
    'meses' => [
        1 => -1350425.05,
        2 => -3358991.81,
        3 => -1661865.65,
        4 => -1655001.69,
        5 => -1279466.82,
        6 => -5327917.39,
        7 => -1204138.87,
        8 => -3039668.5,
        9 => -5270024.22,
        10 => -2035931,
        11 => -4404313.29,
        12 => -5438711.68,
    ],
];
