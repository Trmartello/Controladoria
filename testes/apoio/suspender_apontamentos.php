<?php

/**
 * Suspende os APONTAMENTOS DO DESAFIO enquanto uma suíte roda e os devolve no fim, inclusive se
 * a suíte quebrar no meio (`register_shutdown_function`).
 *
 * As suítes que provam o DESAFIO PADRÃO (a proposta padrão do motor, sem apontamento) precisam
 * dele sem as sugestões da carga `database/desafio_apontamentos_2027.php` (2026-11-30), que
 * somam por cima — as âncoras delas são do padrão. Incluir depois de `Database`:
 *
 *   require __DIR__ . '/apoio/suspender_apontamentos.php';
 */

use App\Core\Database;

(static function (): void {
    $salvos = Database::todos('SELECT * FROM desafio_apontamento');
    if (!$salvos) {
        return;
    }
    Database::executar('DELETE FROM desafio_apontamento');
    register_shutdown_function(static function () use ($salvos): void {
        $colunas = array_keys($salvos[0]);
        $sql = 'INSERT INTO desafio_apontamento (' . implode(', ', $colunas) . ') VALUES ('
            . implode(', ', array_fill(0, count($colunas), '?')) . ')';
        foreach ($salvos as $l) {
            Database::executar($sql, array_values($l));
        }
    });
})();
