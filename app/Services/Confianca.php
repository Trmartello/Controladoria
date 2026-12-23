<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/**
 * Confiança declarada de que a meta do ano será atingida (Acompanhamento, Fase 2 item 3 — cliente, 2026-12-22).
 * Uma por indicador e mês, declarada em Metas logo depois de lançar o real do mês. Ninguém faz conta com ela.
 */
final class Confianca
{
    public const NIVEIS = ['NO_RITMO', 'ATENCAO', 'EM_RISCO'];

    /** A última declaração de cada indicador do plano (a do mês mais recente), por id. */
    public static function ultimas(int $planId): array
    {
        $saida = [];
        foreach (Database::todos(
            'SELECT c.indicador_id, c.ano, c.mes, c.nivel, c.comentario, c.registrado_em, u.nome AS registrado_por_nome
               FROM indicador_confianca c
               JOIN indicador i ON i.id = c.indicador_id
               LEFT JOIN usuario u ON u.id = c.registrado_por
              WHERE i.planejamento_id = ?
              ORDER BY c.indicador_id, c.ano DESC, c.mes DESC',
            [$planId]
        ) as $c) {
            $id = (int)$c['indicador_id'];
            if (!isset($saida[$id])) {
                $saida[$id] = self::normal($c);
            }
        }
        return $saida;
    }

    /** O histórico de um indicador, do mês mais recente para o mais antigo. */
    public static function historico(int $indicadorId): array
    {
        return array_map([self::class, 'normal'], Database::todos(
            'SELECT c.indicador_id, c.ano, c.mes, c.nivel, c.comentario, c.registrado_em, u.nome AS registrado_por_nome
               FROM indicador_confianca c LEFT JOIN usuario u ON u.id = c.registrado_por
              WHERE c.indicador_id = ?
              ORDER BY c.ano DESC, c.mes DESC',
            [$indicadorId]
        ));
    }

    private static function normal(array $c): array
    {
        return ['indicador_id' => (int)$c['indicador_id'], 'ano' => (int)$c['ano'], 'mes' => (int)$c['mes'],
            'nivel' => $c['nivel'], 'comentario' => $c['comentario'], 'registrado_em' => $c['registrado_em'],
            'registrado_por' => $c['registrado_por_nome']];
    }
}
