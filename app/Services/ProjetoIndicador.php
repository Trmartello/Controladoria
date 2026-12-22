<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/**
 * O que cada projeto pretende mover (Acompanhamento do plano, Fase 2 item 2 — cliente, 2026-12-22).
 *
 * Duas fontes, e a diferença entre elas é a regra inteira:
 * - **ligados**: o vínculo direto projeto → indicador (`projeto_indicador`, estado LIGADO), criado por quem
 *   confirmou uma sugestão ou ligou à mão, com a contribuição esperada em texto (só informativa);
 * - **sugestões**: os indicadores que medem as escolhas que as FRENTES do projeto executam
 *   (`iniciativa.cascata_id` × `indicador_cascata`), tirando os já ligados e os DISPENSADOS. Sugestão nunca
 *   conta como vínculo: o cliente decidiu que cada uma só vale confirmada.
 */
final class ProjetoIndicador
{
    /** Vínculos LIGADO do plano, com o nome do projeto e do indicador. */
    public static function ligados(int $planId, ?int $projetoId = null): array
    {
        $filtro = $projetoId ? ' AND p.id = ?' : '';
        $par = $projetoId ? [$planId, $projetoId] : [$planId];
        $lista = Database::todos(
            "SELECT pi.projeto_id, pi.indicador_id, pi.contribuicao, pi.atualizado_em,
                    p.titulo AS projeto, i.nome AS indicador, i.unidade, i.sentido, i.metrica_ancora
               FROM projeto_indicador pi
               JOIN projeto p ON p.id = pi.projeto_id
               JOIN indicador i ON i.id = pi.indicador_id AND i.planejamento_id = p.planejamento_id
              WHERE p.planejamento_id = ? AND pi.estado = 'LIGADO'{$filtro}
              ORDER BY i.ordem, i.metrica_ancora DESC, i.nome, p.titulo",
            $par
        );
        foreach ($lista as &$l) {
            $l['projeto_id'] = (int)$l['projeto_id'];
            $l['indicador_id'] = (int)$l['indicador_id'];
            $l['metrica_ancora'] = (int)$l['metrica_ancora'];
        }
        unset($l);
        return $lista;
    }

    /**
     * Sugestões ainda em aberto: por projeto, os indicadores das escolhas que as frentes dele executam,
     * menos os ligados e os dispensados. Cada uma diz por qual frente e escolha chegou.
     */
    public static function sugestoes(int $planId, ?int $projetoId = null): array
    {
        $filtro = $projetoId ? ' AND p.id = ?' : '';
        $par = $projetoId ? [$planId, $projetoId] : [$planId];
        $linhas = Database::todos(
            "SELECT p.id AS projeto_id, i.id AS indicador_id, i.nome AS indicador, i.unidade, i.sentido,
                    i.metrica_ancora, MIN(f.titulo) AS frente, MIN(f.cascata_id) AS cascata_id
               FROM projeto p
               JOIN iniciativa f ON f.projeto_id = p.id AND f.cascata_id IS NOT NULL
               JOIN indicador_cascata ic ON ic.cascata_id = f.cascata_id
               JOIN indicador i ON i.id = ic.indicador_id AND i.planejamento_id = p.planejamento_id
               LEFT JOIN projeto_indicador pi ON pi.projeto_id = p.id AND pi.indicador_id = i.id
              WHERE p.planejamento_id = ? AND pi.projeto_id IS NULL{$filtro}
              GROUP BY p.id, i.id, i.nome, i.unidade, i.sentido, i.metrica_ancora, i.ordem
              ORDER BY p.id, i.ordem, i.metrica_ancora DESC, i.nome",
            $par
        );
        if (!$linhas) {
            return [];
        }
        $cascatas = array_values(array_unique(array_map(static fn ($l) => (int)$l['cascata_id'], $linhas)));
        $marcas = implode(',', array_fill(0, count($cascatas), '?'));
        $rotulo = [];
        foreach (Database::todos(
            "SELECT c.id, d.nome AS driver, COALESCE(e.nome, 'Síntese') AS eixo
               FROM cascata_escolha c
               LEFT JOIN driver d ON d.id = c.driver_id
               LEFT JOIN eixo e ON e.id = c.eixo_id
              WHERE c.id IN ({$marcas})",
            $cascatas
        ) as $c) {
            $rotulo[(int)$c['id']] = trim(($c['eixo'] ?? '') . ' · ' . ($c['driver'] ?? ''), ' ·');
        }
        foreach ($linhas as &$l) {
            $l['projeto_id'] = (int)$l['projeto_id'];
            $l['indicador_id'] = (int)$l['indicador_id'];
            $l['metrica_ancora'] = (int)$l['metrica_ancora'];
            $l['escolha'] = $rotulo[(int)$l['cascata_id']] ?? '';
            unset($l['cascata_id']);
        }
        unset($l);
        return $linhas;
    }
}
