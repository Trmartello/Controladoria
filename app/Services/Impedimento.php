<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/**
 * Impedimento do projeto (Acompanhamento, Fase 2 item 4 — cliente, 2026-12-23): Bloqueado ou Aguardando aprovação,
 * com motivo e data. É uma marca À PARTE: não muda o status que as ações calculam (Em andamento, Atrasado…), só
 * aparece ao lado dele — no cartão do projeto, nas frentes do Acompanhamento e na pauta de atenção.
 */
final class Impedimento
{
    public const TIPOS = ['BLOQUEADO', 'AGUARDANDO'];

    /** A marca vigente de cada projeto do plano que tem uma, por id do projeto. */
    public static function vigentes(int $planId): array
    {
        $saida = [];
        foreach (Database::todos(
            'SELECT m.*, u.nome AS registrado_por_nome, DATEDIFF(CURDATE(), m.desde) AS dias,
                    p.titulo AS projeto, p.status AS projeto_status
               FROM projeto_impedimento m
               JOIN projeto p ON p.id = m.projeto_id
               LEFT JOIN usuario u ON u.id = m.registrado_por
              WHERE p.planejamento_id = ? AND m.ate IS NULL
              ORDER BY m.id',
            [$planId]
        ) as $m) {
            $saida[(int)$m['projeto_id']] = self::normal($m);
        }
        return $saida;
    }

    /** A vigente (ou null) e as encerradas de um projeto, da mais recente para a mais antiga. */
    public static function doProjeto(int $projetoId): array
    {
        $linhas = array_map([self::class, 'normal'], Database::todos(
            'SELECT m.*, u.nome AS registrado_por_nome, DATEDIFF(COALESCE(m.ate, CURDATE()), m.desde) AS dias
               FROM projeto_impedimento m LEFT JOIN usuario u ON u.id = m.registrado_por
              WHERE m.projeto_id = ?
              ORDER BY m.ate IS NULL DESC, m.desde DESC, m.id DESC',
            [$projetoId]
        ));
        $vigente = $linhas && $linhas[0]['ate'] === null ? array_shift($linhas) : null;
        // `hoje` no fuso da aplicação: é o padrão do "desde" na tela e o limite que o servidor aceita — o relógio do
        // navegador pode já estar no dia seguinte (UTC) e a marca seria recusada como "no futuro".
        return ['vigente' => $vigente, 'historico' => $linhas, 'hoje' => date('Y-m-d')];
    }

    private static function normal(array $m): array
    {
        return ['id' => (int)$m['id'], 'projeto_id' => (int)$m['projeto_id'], 'tipo' => $m['tipo'],
            'motivo' => $m['motivo'], 'desde' => $m['desde'], 'ate' => $m['ate'], 'dias' => max(0, (int)$m['dias']),
            'registrado_por' => $m['registrado_por_nome'], 'registrado_em' => $m['registrado_em']]
            + (isset($m['projeto']) ? ['projeto' => $m['projeto'], 'projeto_status' => $m['projeto_status']] : []);
    }
}
