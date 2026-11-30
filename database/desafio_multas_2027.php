<?php

/**
 * MULTAS NÃO SE REPETEM (cliente, 2026-11-30: "verifique também se as multas estão sendo mapeadas,
 * porque multas não deveriam se repetir"). Aplicada UMA VEZ por `DesafioApontamento::carregarMultas`:
 *  - as sugestões de multa que ninguém editou e estavam como não recorrentes ("Não recorrente: 3103 …"
 *    do mapeamento; "Repete em 2027?: …" da análise por reduzida) passam a "Cortar em 2027", Alta 100%,
 *    marcadas a verificar;
 *  - as multas sem apontamento (abaixo do mínimo de R$ 10 mil da análise por reduzida) entram como
 *    sugestão "Cortar em 2027", 100%, sem valor mínimo — valor = o que a conta leva ao desafio 2027
 *    (12 meses até out/2026 × desafio padrão da linha ÷ 12 meses da linha);
 *  - opção A: as sugestões genéricas da linha que ninguém editou cedem o aumento.
 * Fica de fora a 3413 (indenização/multa comercial/reposição): mistura reposição de mercadoria, que
 * pode ser custo normal do comercial — segue como pergunta ao negócio.
 * Gerado por script a partir da base reduzida e das telas do sistema (só leitura); não editar à mão.
 */
return [
    'chave' => 'desafio_multas_2027',
    'ano' => 2027,
    // multas fiscais (estaduais, federais, municipais) e por pagamento em atraso
    'reduzidas' => ['3103', '3095', '9095', '3109', '3314'],
    'apontamentos' => [
        ['negocio' => '1', 'conta' => '11.2', 'titulo' => 'Cortar em 2027: 3314 MULTAS P/ PAGTO EM ATRASO SOC/NSOCI', 'justificativa' => 'Multas não se repetem (cliente, 30/11/2026). Multas por pagamento em atraso: pagar em dia elimina a conta. Realizado: jan–out/2025 −R$ 75 · jan–out/2026 −R$ 322 · 12 meses até out/2026 −R$ 1,1 mil. Levado ao desafio 2027 pela participação da conta na linha 11.2: −R$ 1,3 mil. Valor = o levado ao desafio, inteiro (cortar), sem valor mínimo. Confiança Alta (100%).', 'valor' => 1288.36],
        ['negocio' => '1', 'conta' => '8.15', 'titulo' => 'Cortar em 2027: 3095 MULTAS FISCAIS FEDERAIS', 'justificativa' => 'Multas não se repetem (cliente, 30/11/2026). Multas fiscais federais: não devem existir — revisar o processo fiscal que as gerou. Realizado: jan–out/2025 −R$ 3,7 mil · jan–out/2026 −R$ 675 · 12 meses até out/2026 −R$ 675. Levado ao desafio 2027 pela participação da conta na linha 8.15: −R$ 635. Valor = o levado ao desafio, inteiro (cortar), sem valor mínimo. Confiança Alta (100%).', 'valor' => 634.84],
        ['negocio' => '1', 'conta' => '8.15', 'titulo' => 'Cortar em 2027: 3109 MULTAS FISCAIS MUNICIPAIS', 'justificativa' => 'Multas não se repetem (cliente, 30/11/2026). Multas fiscais municipais: não devem existir — revisar o processo fiscal que as gerou. Realizado: jan–out/2025 R$ 0 · jan–out/2026 −R$ 1,6 mil · 12 meses até out/2026 −R$ 1,6 mil. Levado ao desafio 2027 pela participação da conta na linha 8.15: −R$ 1,5 mil. Valor = o levado ao desafio, inteiro (cortar), sem valor mínimo. Confiança Alta (100%).', 'valor' => 1485.06],
        ['negocio' => '2', 'conta' => '11.2', 'titulo' => 'Cortar em 2027: 3314 MULTAS P/ PAGTO EM ATRASO SOC/NSOCI', 'justificativa' => 'Multas não se repetem (cliente, 30/11/2026). Multas por pagamento em atraso: pagar em dia elimina a conta. Realizado: jan–out/2025 −R$ 29 · jan–out/2026 R$ 0 · 12 meses até out/2026 −R$ 97. Levado ao desafio 2027 pela participação da conta na linha 11.2: −R$ 81. Valor = o levado ao desafio, inteiro (cortar), sem valor mínimo. Confiança Alta (100%).', 'valor' => 81.2],
        ['negocio' => '6', 'conta' => '11.2', 'titulo' => 'Cortar em 2027: 3314 MULTAS P/ PAGTO EM ATRASO SOC/NSOCI', 'justificativa' => 'Multas não se repetem (cliente, 30/11/2026). Multas por pagamento em atraso: pagar em dia elimina a conta. Realizado: jan–out/2025 −R$ 397 · jan–out/2026 −R$ 3,1 mil · 12 meses até out/2026 −R$ 3,6 mil. Levado ao desafio 2027 pela participação da conta na linha 11.2: −R$ 3,5 mil. Valor = o levado ao desafio, inteiro (cortar), sem valor mínimo. Confiança Alta (100%).', 'valor' => 3524.38],
        ['negocio' => '7', 'conta' => '11.2', 'titulo' => 'Cortar em 2027: 3314 MULTAS P/ PAGTO EM ATRASO SOC/NSOCI', 'justificativa' => 'Multas não se repetem (cliente, 30/11/2026). Multas por pagamento em atraso: pagar em dia elimina a conta. Realizado: jan–out/2025 R$ 0 · jan–out/2026 −R$ 5 · 12 meses até out/2026 −R$ 5. Levado ao desafio 2027 pela participação da conta na linha 11.2: −R$ 4. Valor = o levado ao desafio, inteiro (cortar), sem valor mínimo. Confiança Alta (100%).', 'valor' => 3.76],
        ['negocio' => '8', 'conta' => '11.2', 'titulo' => 'Cortar em 2027: 3314 MULTAS P/ PAGTO EM ATRASO SOC/NSOCI', 'justificativa' => 'Multas não se repetem (cliente, 30/11/2026). Multas por pagamento em atraso: pagar em dia elimina a conta. Realizado: jan–out/2025 −R$ 457 · jan–out/2026 −R$ 408 · 12 meses até out/2026 −R$ 412. Levado ao desafio 2027 pela participação da conta na linha 11.2: −R$ 392. Valor = o levado ao desafio, inteiro (cortar), sem valor mínimo. Confiança Alta (100%).', 'valor' => 392.34],
        ['negocio' => '12', 'conta' => '11.2', 'titulo' => 'Cortar em 2027: 3314 MULTAS P/ PAGTO EM ATRASO SOC/NSOCI', 'justificativa' => 'Multas não se repetem (cliente, 30/11/2026). Multas por pagamento em atraso: pagar em dia elimina a conta. Realizado: jan–out/2025 R$ 0 · jan–out/2026 −R$ 2 · 12 meses até out/2026 −R$ 2. Levado ao desafio 2027 pela participação da conta na linha 11.2: −R$ 2. Valor = o levado ao desafio, inteiro (cortar), sem valor mínimo. Confiança Alta (100%).', 'valor' => 2.0],
        ['negocio' => '13', 'conta' => '8.15', 'titulo' => 'Cortar em 2027: 3095 MULTAS FISCAIS FEDERAIS', 'justificativa' => 'Multas não se repetem (cliente, 30/11/2026). Multas fiscais federais: não devem existir — revisar o processo fiscal que as gerou. Realizado: jan–out/2025 R$ 0 · jan–out/2026 −R$ 8,0 mil · 12 meses até out/2026 −R$ 8,0 mil. Levado ao desafio 2027 pela participação da conta na linha 8.15: −R$ 9,9 mil. Valor = o levado ao desafio, inteiro (cortar), sem valor mínimo. Confiança Alta (100%).', 'valor' => 9891.41],
    ],
];
