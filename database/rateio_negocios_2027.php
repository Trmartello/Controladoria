<?php
/**
 * RATEIO CORPORATIVO NEGÓCIO de 2027 — linha 14.3 ("Rateios Corporativos Negócio"),
 * travada (pedido do cliente, 2026-11-24: "distribua o valor mensalmente por negócios
 * […] olhando para essa planilha […] lançar na célula rateio corporativo negócio,
 * bloquear célula").
 *
 * Origem: `Rateio Corporativo Negocios 2027.xlsm` (coluna "Saldo" por período e
 * centro de custo: 372 linhas, total da planilha R$ -37010465.306) e `Critérios de
 * rateios.xlsx` (aba "Centros de Custo": critério na coluna F, filiais na G, negócio
 * na H; aba "Critérios": as contas de cada critério). Gerado por script, sem
 * redigitação.
 *
 * Por centro de custo: os 12 meses (sinal da DRE), o critério, os negócios e as
 * filiais. A distribuição é calculada NA HORA (`Projecao::rateioNegocios`): a parte
 * de cada negócio (e de cada filial) é a proporção da proposta de 2027 no critério —
 * DESPESAS (vendas, promoções, pessoal, serviços profissionais, serviços em geral,
 * manutenção, materiais, viagens) ou FATURAMENTO (receita bruta) —, só nos negócios da
 * coluna H e, quando a coluna G lista filiais, só nelas.
 *
 * Decisões (2026-11-24): contas de CUSTO dos critérios 1 e 2 ficam fora (a proposta
 * não separa a conta dentro do Custo das Vendas); centro de custo sem regra na
 * planilha de critérios fica FORA do rateio, salvo decisão do cliente (2026-11-30: o 5163 CENTRAL
 * DE COMPRAS entra pelo critério 8, Agropecuária e Supermercados, todas as filiais; antes ficava
 * fora — era "APENAS
 * PLANEJAR", que a planilha de 25/11 já não traz, assim como o 5112 GERÊNCIA
 * SUINOCULTURA); centro sem critério (5191) vai inteiro ao negócio dele.
 */
return [
    'ano' => 2027,
    'fonte' => 'Rateio Corporativo Negocios 2027.xlsm (2ª versão de 30/11, coluna Saldo) + Critérios de rateios.xlsx',
    // Conferência: a soma dos centros abaixo (sem os de fora).
    'total' => -37010465.306,
    'total_planilha' => -37010465.306,
    'fora' => [
    ],
    'centros' => [
        5100 => ['nome' => 'CEREAIS GERAIS', 'criterio' => 2, 'negocios' => ['1'], 'filiais' => 'TODAS',
            'meses' => [1 => -35580.36, 2 => -37124.36, 3 => -38186.36, 4 => -41336.36, 5 => -38574.24, 6 => -73688.36, 7 => -79485.36, 8 => -39446.36, 9 => -88879.36, 10 => -41385.36, 11 => -40453.72, 12 => -40366.15]],
        5101 => ['nome' => 'CEREAIS COMPRA E VENDA', 'criterio' => 2, 'negocios' => ['1'], 'filiais' => 'TODAS',
            'meses' => [1 => -9150, 2 => -9150, 3 => -9150, 4 => -9150, 5 => -9150, 6 => -9150, 7 => -9150, 8 => -9150, 9 => -9150, 10 => -9150, 11 => -9672, 12 => -9672]],
        5109 => ['nome' => 'GERENCIA CEREAIS', 'criterio' => 2, 'negocios' => ['1'], 'filiais' => 'TODAS',
            'meses' => [1 => -25639.86, 2 => -44739.86, 3 => -44839.86, 4 => -44759.86, 5 => -44789.86, 6 => -44839.86, 7 => -44759.86, 8 => -44789.86, 9 => -25739.86, 10 => -44839.86, 11 => -46739.86, 12 => -46439.86]],
        5112 => ['nome' => 'GERENCIA SUINOCULTURA', 'criterio' => 3, 'negocios' => ['2'], 'filiais' => [1, 60, 117, 124],
            'meses' => [1 => -55481.62, 2 => -61386.62, 3 => -66391.62, 4 => -58534.62, 5 => -58978.62, 6 => -64321.62, 7 => -62014.62, 8 => -47645.62, 9 => -56228.62, 10 => -59119.62, 11 => -58811.62, 12 => -59606.62]],
        5139 => ['nome' => 'GERENCIA INDUSTRIAS', 'criterio' => 1, 'negocios' => ['6'], 'filiais' => [47, 96, 106],
            'meses' => [1 => -20675.33, 2 => -20595.33, 3 => -21195.33, 4 => -20695.33, 5 => -21195.33, 6 => -20595.33, 7 => -21195.33, 8 => -20695.33, 9 => -21095.33, 10 => -20695.33, 11 => -21195.33, 12 => -20695.33]],
        5151 => ['nome' => 'AGROPECUARIA COMPRA/VENDA', 'criterio' => 9, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -72973.81, 2 => -44308.81, 3 => -84583.44, 4 => -20856.13, 5 => -79873.13, 6 => -122303.13, 7 => -79941.13, 8 => -177328.13, 9 => -87893.13, 10 => -97123.13, 11 => -84513.13, 12 => -65213.13]],
        5152 => ['nome' => 'AGROPECUARIA GERAL', 'criterio' => 9, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -851883.939, 2 => -867178.989, 3 => 714304.811, 4 => -825032.586, 5 => -817104.326, 6 => -871544.206, 7 => -881422.776, 8 => -919450.826, 9 => -987189.876, 10 => -883254.116, 11 => -870860.426, 12 => -873550.866]],
        5163 => ['nome' => 'CENTRAL DE COMPRAS', 'criterio' => 8, 'negocios' => ['8', '9'], 'filiais' => 'TODAS',
            'meses' => [1 => -9702, 2 => -9702, 3 => -9702, 4 => -9702, 5 => -9702, 6 => -9702, 7 => -9702, 8 => -9702, 9 => -9702, 10 => -9702, 11 => -9702, 12 => -9702]],
        5170 => ['nome' => 'MERCADO-GERAL', 'criterio' => 14, 'negocios' => ['9'], 'filiais' => 'TODAS',
            'meses' => [1 => -445805.874, 2 => -453137.134, 3 => -457901.624, 4 => -457559.217, 5 => -456817.447, 6 => -494100.447, 7 => -488017.447, 8 => -489535.067, 9 => -499430.867, 10 => -495742.867, 11 => -506615.867, 12 => -507037.867]],
        5171 => ['nome' => 'MERCADO-COMPRA E VENDA', 'criterio' => 14, 'negocios' => ['9'], 'filiais' => 'TODAS',
            'meses' => [1 => -77900.43, 2 => -94900.43, 3 => -98682.43, 4 => -98218.59, 5 => -98238.12, 6 => -108884.12, 7 => -96144.12, 8 => -109116.85, 9 => -113126.73, 10 => -108293.73, 11 => -113042.73, 12 => -115260.15]],
        5184 => ['nome' => 'GERENCIA COMERCIAL CONSUMO', 'criterio' => 37, 'negocios' => ['9', '11'], 'filiais' => 'TODAS',
            'meses' => [1 => -33460.08, 2 => -44002.08, 3 => -45901.08, 4 => -46029.08, 5 => -46245.08, 6 => -47032.08, 7 => -34285.08, 8 => -43182.08, 9 => -46255.08, 10 => -46133.08, 11 => -48667.08, 12 => -44924.08]],
        5185 => ['nome' => 'GERENCIA REGIONAL 3', 'criterio' => 8, 'negocios' => ['8', '9'], 'filiais' => [2, 3, 4, 5, 6, 7, 9, 10, 13, 14, 15, 19, 23, 31, 33, 34, 43, 44, 49, 51, 59, 60, 61, 62, 68, 88, 116, 125, 128, 132],
            'meses' => [1 => -35090.06, 2 => -35690.06, 3 => -35190.06, 4 => -35190.06, 5 => -14840.06, 6 => -35990.06, 7 => -35090.06, 8 => -35190.06, 9 => -35090.06, 10 => -35090.06, 11 => -35590.06, 12 => -35090.06]],
        5186 => ['nome' => 'GERENCIA REGIONAL 2', 'criterio' => 9, 'negocios' => ['8'], 'filiais' => [50, 54, 72, 74, 75, 77, 78, 81, 83, 84, 85, 86, 87, 91, 94, 95, 103, 109, 110, 113, 117, 118, 126, 129, 130, 134],
            'meses' => [1 => -44392.05, 2 => -39893.05, 3 => -43483.05, 4 => -29118.05, 5 => -43961.05, 6 => -45393.05, 7 => -44333.05, 8 => -45022.05, 9 => -47337.05, 10 => -45640.05, 11 => -47456.05, 12 => -47256.05]],
        5187 => ['nome' => 'GERENCIA REGIONAL 1', 'criterio' => 9, 'negocios' => ['8'], 'filiais' => [69, 70, 71, 73, 80, 92, 98, 99, 100, 101, 102, 104, 107, 108, 115, 122, 123, 133, 135, 136],
            'meses' => [1 => -34158.67, 2 => -34158.67, 3 => -34158.67, 4 => -34158.67, 5 => -34158.67, 6 => -34158.67, 7 => -34158.67, 8 => -34158.67, 9 => -34158.67, 10 => -35458.67, 11 => -35423.67, 12 => -35523.67]],
        5189 => ['nome' => 'GEREN. COMERCIAL AGROPECUARIA', 'criterio' => 33, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -46713.02, 2 => -46045.02, 3 => -48081.02, 4 => -47418.02, 5 => -46088.02, 6 => -46088.02, 7 => -46088.02, 8 => -41088.02, 9 => -46088.02, 10 => -46088.02, 11 => -46088.02, 12 => -46088.02]],
        5191 => ['nome' => 'INSTALADORES DE MAQ. EQUIPAMEN', 'criterio' => null, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -86162.75, 2 => -87489.75, 3 => -86077.75, 4 => -81834.75, 5 => -87317.75, 6 => -132605.75, 7 => -76742.75, 8 => -95764.75, 9 => -100868.75, 10 => -79350.75, 11 => -87920.75, 12 => -87920.75]],
        5192 => ['nome' => 'ENGENHEIROS AGRONOMOS/EXTENCIO', 'criterio' => 16, 'negocios' => ['1', '8'], 'filiais' => 'TODAS',
            'meses' => [1 => -863546.63, 2 => -868191.63, 3 => -780836.63, 4 => -1009995.63, 5 => -1238867.63, 6 => -1075339.58, 7 => -884627.71, 8 => -715428.67, 9 => -973319.67, 10 => -877878.67, 11 => -958273.67, 12 => -958273.67]],
        5196 => ['nome' => 'NUTRICIONISTAS', 'criterio' => 33, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -99650.99, 2 => -112453.99, 3 => -132752.99, 4 => -112552.99, 5 => -113752.99, 6 => -132352.99, 7 => -113152.99, 8 => -113652.99, 9 => -113352.99, 10 => -131952.99, 11 => -123650.99, 12 => -114852.99]],
        5224 => ['nome' => 'TECNOESTE', 'criterio' => 1, 'negocios' => ['TODOS', 'exceto' => ['5', '17']], 'filiais' => 'TODAS',
            'meses' => [1 => -14952.14, 2 => -12402.14, 3 => -11403.14, 4 => -9802.14, 5 => -9952.14, 6 => -9952.14, 7 => -10452.14, 8 => -15344.72, 9 => -17260.48, 10 => -18790.48, 11 => -187205.48, 12 => -149155.48]],
        5232 => ['nome' => 'TECNORTE COPERDIA', 'criterio' => 1, 'negocios' => ['8'], 'filiais' => [69, 70, 71, 73, 80, 92, 98, 99, 100, 102, 104, 107, 108, 115, 122, 123],
            'meses' => [1 => -264240, 2 => -589015, 3 => 0, 4 => 0, 5 => 0, 6 => 0, 7 => 0, 8 => 0, 9 => 0, 10 => 0, 11 => 0, 12 => 0]],
        5918 => ['nome' => 'FORD TRANSIT RYZ3B73', 'criterio' => 1, 'negocios' => ['8'], 'filiais' => [138],
            'meses' => [1 => -5746.03, 2 => -13746.03, 3 => -6146.03, 4 => -5246.03, 5 => -10246.03, 6 => -5746.03, 7 => -5746.03, 8 => -13746.03, 9 => -5746.03, 10 => -5746.03, 11 => -10846.03, 12 => -5846.03]],
        5923 => ['nome' => 'SAVEIRO CS RB SXO8C61', 'criterio' => 9, 'negocios' => ['1'], 'filiais' => [69, 70, 73, 80, 92, 98, 99, 102, 104, 107, 108, 115, 122, 123, 133, 135, 136],
            'meses' => [1 => -2481.14, 2 => -3681.14, 3 => -1981.14, 4 => -1981.14, 5 => -3681.14, 6 => -1981.14, 7 => -1981.14, 8 => -3681.14, 9 => -1981.14, 10 => -1981.14, 11 => -3681.14, 12 => -1981.14]],
        5927 => ['nome' => 'JEEP COMPASS TRAILHANK QAN5F67', 'criterio' => 16, 'negocios' => ['1', '8'], 'filiais' => 'TODAS',
            'meses' => [1 => -2914, 2 => -6914, 3 => -2914, 4 => -2914, 5 => -6914, 6 => -2914, 7 => -2914, 8 => -6914, 9 => -2914, 10 => -2914, 11 => -6914, 12 => -2914]],
        5928 => ['nome' => 'SAVEIRO CS RB MF SXU9B50', 'criterio' => 14, 'negocios' => ['9'], 'filiais' => 'TODAS',
            'meses' => [1 => -1804.16, 2 => -1804.16, 3 => -1804.16, 4 => -3804.16, 5 => -1804.16, 6 => -1804.16, 7 => -1804.16, 8 => -1804.16, 9 => -1804.16, 10 => -3187.16, 11 => -1804.16, 12 => -1804.16]],
        7302 => ['nome' => 'VEICULO SAVEIRO QHB5407', 'criterio' => 14, 'negocios' => ['9'], 'filiais' => 'TODAS',
            'meses' => [1 => -2232, 2 => -1614, 3 => -1452, 4 => -1452, 5 => -1452, 6 => -3952, 7 => -1452, 8 => -1452, 9 => -1452, 10 => -3952, 11 => -1452, 12 => -1752]],
        7304 => ['nome' => 'VEICULO FIAT TORO RAF6710-LIND', 'criterio' => 8, 'negocios' => ['8', '9'], 'filiais' => 'TODAS',
            'meses' => [1 => -3690, 2 => -1890, 3 => -4890, 4 => -1890, 5 => -1890, 6 => -4690, 7 => -1680, 8 => -1880, 9 => -4880, 10 => -1880, 11 => -3880, 12 => -1880]],
        7307 => ['nome' => 'VEICULO FIAT TORO SXASI36 MOIS', 'criterio' => 9, 'negocios' => ['8'], 'filiais' => [69, 70, 71, 73, 80, 92, 98, 99, 100, 101, 102, 104, 107, 108, 115, 122, 123, 133, 135, 136],
            'meses' => [1 => -2776, 2 => -2776, 3 => -2776, 4 => -6276, 5 => -2776, 6 => -2776, 7 => -2776, 8 => -6276, 9 => -2776, 10 => -2776, 11 => -2776, 12 => -6276]],
        7308 => ['nome' => 'VEICULO FIAT TORO SXN1D38 GERS', 'criterio' => 8, 'negocios' => ['8', '9'], 'filiais' => [2, 3, 4, 5, 6, 7, 9, 10, 13, 14, 15, 19, 23, 31, 33, 34, 43, 44, 49, 51, 59, 60, 61, 62, 68, 88, 116, 125, 128, 132],
            'meses' => [1 => -2669.16, 2 => -5169.16, 3 => -2679.16, 4 => -4169.16, 5 => -2669.16, 6 => -5169.16, 7 => -2669.16, 8 => -2669.16, 9 => -2669.16, 10 => -5169.16, 11 => -2669.16, 12 => -2619.16]],
    ],
];
