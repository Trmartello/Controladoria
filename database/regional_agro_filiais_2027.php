<?php

/**
 * Carga inicial das FILIAIS DE CADA REGIONAL da Agropecuária (cliente, 2026-12-03), para a
 * Distribuição da meta por regional. Fonte: o cadastro de regionais do Qlik (app DRE -
 * Gerencial (Filiais), campos Cód./Nome Regional), o mesmo do painel de oportunidades, com
 * as filiais de Braço do Norte (101 e 133) na Regional 1 ("pertencem à Regional do Moisés").
 * Ficam fora 106 Fábrica Rações Joaçaba (da Fábrica de Rações) e 127 Morrinhos (da Pecuária).
 * Filial da Agro que não está aqui (1 Matriz, 138 Central Distribuidora Drones) fica em
 * "Sem regional". Depois da carga, quem manda é a tela (cada regional marca e desmarca).
 */
return [
    'chave' => 'regional_agro_filiais_2027',
    'regionais' => [
        1 => [69, 70, 71, 73, 80, 92, 98, 99, 100, 101, 102, 104, 107, 108, 115, 122, 123, 133, 136],
        2 => [50, 54, 72, 74, 75, 77, 81, 83, 84, 85, 86, 87, 91, 94, 95, 103, 105, 109, 110, 113, 117, 118, 126, 129, 130, 134],
        3 => [2, 3, 4, 5, 6, 7, 9, 11, 13, 14, 15, 19, 23, 31, 34, 43, 44, 49, 51, 59, 60, 61, 62, 68, 88, 116, 124, 125, 128, 132],
    ],
];
