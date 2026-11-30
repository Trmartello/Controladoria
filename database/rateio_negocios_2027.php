<?php
/**
 * RATEIO CORPORATIVO NEGÓCIO de 2027 — linha 14.3 ("Rateios Corporativos Negócio"),
 * travada (pedido do cliente, 2026-11-24: "distribua o valor mensalmente por negócios
 * […] olhando para essa planilha […] lançar na célula rateio corporativo negócio,
 * bloquear célula").
 *
 * Origem: `Rateio Corporativo Negocios 2027.xlsm` (coluna "Saldo" por período e
 * centro de custo: 372 linhas, total da planilha R$ -37183765.306) e `Critérios de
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
    'fonte' => 'Rateio Corporativo Negocios 2027.xlsm (de 27/11, coluna Saldo) + Critérios de rateios.xlsx',
    // Conferência: a soma dos centros abaixo (sem os de fora).
    'total' => -37183765.306,
    'total_planilha' => -37183765.306,
    'fora' => [
    ],
    'centros' => [
        5100 => ['nome' => 'CEREAIS GERAIS', 'criterio' => 2, 'negocios' => ['1'], 'filiais' => 'TODAS',
            'meses' => [1 => -35830.36, 2 => -36924.36, 3 => -38436.36, 4 => -41586.36, 5 => -38824.24, 6 => -73938.36, 7 => -79735.36, 8 => -39696.36, 9 => -89129.36, 10 => -41635.36, 11 => -40703.72, 12 => -40616.15]],
        5101 => ['nome' => 'CEREAIS COMPRA E VENDA', 'criterio' => 2, 'negocios' => ['1'], 'filiais' => 'TODAS',
            'meses' => [1 => -9200, 2 => -9200, 3 => -9200, 4 => -9200, 5 => -9200, 6 => -9200, 7 => -9200, 8 => -9200, 9 => -9200, 10 => -9200, 11 => -9722, 12 => -9722]],
        5109 => ['nome' => 'GERENCIA CEREAIS', 'criterio' => 2, 'negocios' => ['1'], 'filiais' => 'TODAS',
            'meses' => [1 => -25739.86, 2 => -44839.86, 3 => -44939.86, 4 => -44859.86, 5 => -44889.86, 6 => -44939.86, 7 => -44859.86, 8 => -44889.86, 9 => -25839.86, 10 => -44939.86, 11 => -46839.86, 12 => -46539.86]],
        5112 => ['nome' => 'GERENCIA SUINOCULTURA', 'criterio' => 3, 'negocios' => ['2'], 'filiais' => [1, 60, 117, 124],
            'meses' => [1 => -55581.62, 2 => -61486.62, 3 => -66491.62, 4 => -58634.62, 5 => -59078.62, 6 => -64421.62, 7 => -62114.62, 8 => -47745.62, 9 => -56328.62, 10 => -59219.62, 11 => -58911.62, 12 => -59706.62]],
        5139 => ['nome' => 'GERENCIA INDUSTRIAS', 'criterio' => 1, 'negocios' => ['6'], 'filiais' => [47, 96, 106],
            'meses' => [1 => -20775.33, 2 => -20695.33, 3 => -21295.33, 4 => -20795.33, 5 => -21295.33, 6 => -20695.33, 7 => -21295.33, 8 => -20795.33, 9 => -21195.33, 10 => -20795.33, 11 => -21295.33, 12 => -20795.33]],
        5151 => ['nome' => 'AGROPECUARIA COMPRA/VENDA', 'criterio' => 9, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -73673.81, 2 => -45008.81, 3 => -85283.44, 4 => -21556.13, 5 => -80573.13, 6 => -123003.13, 7 => -80641.13, 8 => -178028.13, 9 => -88593.13, 10 => -97823.13, 11 => -85213.13, 12 => -65913.13]],
        5152 => ['nome' => 'AGROPECUARIA GERAL', 'criterio' => 9, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -854733.939, 2 => -869958.989, 3 => 711524.811, 4 => -827812.586, 5 => -819884.326, 6 => -874324.206, 7 => -884202.776, 8 => -922230.826, 9 => -989969.876, 10 => -886034.116, 11 => -873640.426, 12 => -876330.866]],
        5163 => ['nome' => 'CENTRAL DE COMPRAS', 'criterio' => 8, 'negocios' => ['8', '9'], 'filiais' => 'TODAS',
            'meses' => [1 => -9702, 2 => -9702, 3 => -9702, 4 => -9702, 5 => -9702, 6 => -9702, 7 => -9702, 8 => -9702, 9 => -9702, 10 => -9702, 11 => -9702, 12 => -9702]],
        5170 => ['nome' => 'MERCADO-GERAL', 'criterio' => 14, 'negocios' => ['9'], 'filiais' => 'TODAS',
            'meses' => [1 => -450005.874, 2 => -457337.134, 3 => -462101.624, 4 => -461759.217, 5 => -461017.447, 6 => -498300.447, 7 => -492217.447, 8 => -493935.067, 9 => -503630.867, 10 => -499942.867, 11 => -510815.867, 12 => -511237.867]],
        5171 => ['nome' => 'MERCADO-COMPRA E VENDA', 'criterio' => 14, 'negocios' => ['9'], 'filiais' => 'TODAS',
            'meses' => [1 => -78600.43, 2 => -95600.43, 3 => -99382.43, 4 => -98918.59, 5 => -98938.12, 6 => -109584.12, 7 => -96844.12, 8 => -109816.85, 9 => -113826.73, 10 => -108993.73, 11 => -113742.73, 12 => -115960.15]],
        5184 => ['nome' => 'GERENCIA COMERCIAL CONSUMO', 'criterio' => 37, 'negocios' => ['9', '11'], 'filiais' => 'TODAS',
            'meses' => [1 => -33560.08, 2 => -44102.08, 3 => -46001.08, 4 => -46129.08, 5 => -46345.08, 6 => -47132.08, 7 => -34385.08, 8 => -43282.08, 9 => -46355.08, 10 => -46233.08, 11 => -48767.08, 12 => -45024.08]],
        5185 => ['nome' => 'GERENCIA REGIONAL 3', 'criterio' => 8, 'negocios' => ['8', '9'], 'filiais' => [2, 3, 4, 5, 6, 7, 9, 10, 13, 14, 15, 19, 23, 31, 33, 34, 43, 44, 49, 51, 59, 60, 61, 62, 68, 88, 116, 125, 128, 132],
            'meses' => [1 => -35190.06, 2 => -35790.06, 3 => -35290.06, 4 => -35290.06, 5 => -14840.06, 6 => -36090.06, 7 => -35190.06, 8 => -35290.06, 9 => -35190.06, 10 => -35190.06, 11 => -35690.06, 12 => -35190.06]],
        5186 => ['nome' => 'GERENCIA REGIONAL 2', 'criterio' => 9, 'negocios' => ['8'], 'filiais' => [50, 54, 72, 74, 75, 77, 78, 81, 83, 84, 85, 86, 87, 91, 94, 95, 103, 109, 110, 113, 117, 118, 126, 129, 130, 134],
            'meses' => [1 => -44492.05, 2 => -39993.05, 3 => -43583.05, 4 => -29218.05, 5 => -44061.05, 6 => -45493.05, 7 => -44433.05, 8 => -45122.05, 9 => -47437.05, 10 => -45740.05, 11 => -47556.05, 12 => -47356.05]],
        5187 => ['nome' => 'GERENCIA REGIONAL 1', 'criterio' => 9, 'negocios' => ['8'], 'filiais' => [69, 70, 71, 73, 80, 92, 98, 99, 100, 101, 102, 104, 107, 108, 115, 122, 123, 133, 135, 136],
            'meses' => [1 => -34258.67, 2 => -34258.67, 3 => -34258.67, 4 => -34258.67, 5 => -34258.67, 6 => -34258.67, 7 => -34258.67, 8 => -34258.67, 9 => -34258.67, 10 => -35558.67, 11 => -35523.67, 12 => -35523.67]],
        5189 => ['nome' => 'GEREN. COMERCIAL AGROPECUARIA', 'criterio' => 33, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -46793.02, 2 => -46125.02, 3 => -48161.02, 4 => -47498.02, 5 => -46168.02, 6 => -46168.02, 7 => -46168.02, 8 => -41168.02, 9 => -46168.02, 10 => -46168.02, 11 => -46168.02, 12 => -46168.02]],
        5191 => ['nome' => 'INSTALADORES DE MAQ. EQUIPAMEN', 'criterio' => null, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -86642.75, 2 => -87969.75, 3 => -86557.75, 4 => -82314.75, 5 => -87797.75, 6 => -133085.75, 7 => -77222.75, 8 => -96244.75, 9 => -101348.75, 10 => -79830.75, 11 => -88400.75, 12 => -88400.75]],
        5192 => ['nome' => 'ENGENHEIROS AGRONOMOS/EXTENCIO', 'criterio' => 16, 'negocios' => ['1', '8'], 'filiais' => 'TODAS',
            'meses' => [1 => -867386.63, 2 => -872031.63, 3 => -784676.63, 4 => -1013835.63, 5 => -1242707.63, 6 => -1079179.58, 7 => -888467.71, 8 => -719268.67, 9 => -977159.67, 10 => -881718.67, 11 => -962113.67, 12 => -962113.67]],
        5196 => ['nome' => 'NUTRICIONISTAS', 'criterio' => 33, 'negocios' => ['8'], 'filiais' => 'TODAS',
            'meses' => [1 => -100210.99, 2 => -113013.99, 3 => -133312.99, 4 => -113112.99, 5 => -114312.99, 6 => -132912.99, 7 => -113712.99, 8 => -114212.99, 9 => -113912.99, 10 => -132512.99, 11 => -124210.99, 12 => -115412.99]],
        5224 => ['nome' => 'TECNOESTE', 'criterio' => 1, 'negocios' => ['TODOS', 'exceto' => ['5', '17']], 'filiais' => 'TODAS',
            'meses' => [1 => -15052.14, 2 => -12502.14, 3 => -11503.14, 4 => -9902.14, 5 => -10052.14, 6 => -10052.14, 7 => -10552.14, 8 => -15444.72, 9 => -17360.48, 10 => -18890.48, 11 => -187305.48, 12 => -149655.48]],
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
