<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/**
 * Tratamento do desvio (tema 14b — cliente, 2026-12-27; prévia em docs/propostas/2026-12-bsc-ficha-e-desvio/): o PDCA de
 * um indicador fora da meta. Só registra a análise: nenhuma meta nem realizado muda com ele.
 *
 * A ETAPA é calculada, nunca gravada: ela sai do que já está preenchido, e por isso anda sozinha quando uma ação é
 * concluída no Plano de ação, ou volta quando a ação é excluída.
 */
final class Desvio
{
    public const M6 = ['METODO', 'MAQUINA', 'MAO_DE_OBRA', 'MATERIAL', 'MEIO_AMBIENTE', 'MEDIDA'];

    /** Por indicador do plano que tem tratamento: o aberto (etapa, giro, tipo) e quantos já foram encerrados. */
    public static function resumos(int $planId): array
    {
        $saida = [];
        foreach (Database::todos(
            'SELECT d.id, d.indicador_id, d.situacao FROM desvio d JOIN indicador i ON i.id = d.indicador_id
              WHERE i.planejamento_id = ? ORDER BY d.id',
            [$planId]
        ) as $d) {
            $ind = (int)$d['indicador_id'];
            $saida[$ind] ??= ['indicador_id' => $ind, 'aberto' => null, 'encerrados' => 0];
            if ($d['situacao'] !== 'ABERTO') {
                $saida[$ind]['encerrados']++;
                continue;
            }
            $t = self::um((int)$d['id']);
            $saida[$ind]['aberto'] = ['id' => $t['id'], 'tipo' => $t['tipo'], 'giro' => count($t['giros']),
                'etapa' => $t['etapa'], 'etapas' => $t['etapas']];
        }
        return array_values($saida);
    }

    /** O aberto (ou null) e os encerrados de um indicador, do mais recente para o mais antigo. */
    public static function doIndicador(int $indicadorId): array
    {
        $aberto = null;
        $anteriores = [];
        foreach (Database::todos('SELECT id FROM desvio WHERE indicador_id = ? ORDER BY id DESC', [$indicadorId]) as $l) {
            $t = self::um((int)$l['id']);
            if ($t['situacao'] === 'ABERTO') {
                $aberto = $t;
            } else {
                $anteriores[] = $t;
            }
        }
        return ['aberto' => $aberto, 'anteriores' => $anteriores];
    }

    /** Um tratamento inteiro: giros (com causas e ações) e a etapa calculada. */
    public static function um(int $id): ?array
    {
        $d = Database::um(
            'SELECT d.*, a.nome AS aberto_por_nome, e.nome AS encerrado_por_nome
               FROM desvio d LEFT JOIN usuario a ON a.id = d.aberto_por LEFT JOIN usuario e ON e.id = d.encerrado_por
              WHERE d.id = ?',
            [$id]
        );
        if (!$d) {
            return null;
        }
        $acoes = [];
        foreach (Database::todos(
            'SELECT da.causa_id, x.id, x.o_que, x.quem, x.data_fim, x.status, x.progresso, x.recorrencia,
                    p.titulo AS projeto
               FROM desvio_acao da
               JOIN desvio_causa c ON c.id = da.causa_id
               JOIN desvio_giro g ON g.id = c.giro_id
               JOIN desdobramento x ON x.id = da.desdobramento_id
               JOIN projeto p ON p.id = x.projeto_id
              WHERE g.desvio_id = ? ORDER BY x.data_fim, x.id',
            [$id]
        ) as $a) {
            $acoes[(int)$a['causa_id']][] = ['id' => (int)$a['id'], 'o_que' => $a['o_que'], 'quem' => $a['quem'],
                'data_fim' => $a['data_fim'], 'status' => $a['status'], 'progresso' => (int)$a['progresso'],
                'repete' => in_array($a['recorrencia'], ['SEMANAL', 'MENSAL'], true), 'projeto' => $a['projeto']];
        }
        $causas = [];
        foreach (Database::todos(
            'SELECT c.* FROM desvio_causa c JOIN desvio_giro g ON g.id = c.giro_id WHERE g.desvio_id = ?
              ORDER BY c.peso IS NULL, c.peso DESC, c.id',
            [$id]
        ) as $c) {
            $causas[(int)$c['giro_id']][] = ['id' => (int)$c['id'], 'm6' => $c['m6'], 'causa' => $c['causa'],
                'dado' => $c['dado'], 'peso' => $c['peso'] === null ? null : (float)$c['peso'], 'causa_raiz' => $c['causa_raiz'],
                'valida' => $c['valida'] === null ? null : (int)$c['valida'], 'acoes' => $acoes[(int)$c['id']] ?? []];
        }
        $num = static fn ($v) => $v === null ? null : (float)$v;
        $giros = array_map(static fn (array $g): array => [
            'id' => (int)$g['id'], 'numero' => (int)$g['numero'],
            'antes' => ['real' => $num($g['real_antes']), 'meta' => $num($g['meta_antes']), 'ate' => $g['ate_antes']],
            'observacao' => $g['observacao'], 'efetivo' => $g['efetivo'] === null ? null : (int)$g['efetivo'], 'nota' => $g['nota'],
            'depois' => ['real' => $num($g['real_depois']), 'meta' => $num($g['meta_depois']), 'ate' => $g['ate_depois']],
            'verificado_por' => $g['verificado_por_nome'], 'verificado_em' => $g['verificado_em'],
            'causas' => $causas[(int)$g['id']] ?? [],
        ], Database::todos(
            'SELECT g.*, u.nome AS verificado_por_nome FROM desvio_giro g LEFT JOIN usuario u ON u.id = g.verificado_por
              WHERE g.desvio_id = ? ORDER BY g.numero',
            [$id]
        ));
        $t = ['id' => (int)$d['id'], 'indicador_id' => (int)$d['indicador_id'], 'ano' => (int)$d['ano'], 'tipo' => $d['tipo'],
            'situacao' => $d['situacao'], 'perda' => $num($d['perda']), 'padronizacao' => $d['padronizacao'],
            'padrao_quem' => $d['padrao_quem'], 'conclusao' => $d['conclusao'], 'aberto_por' => $d['aberto_por_nome'],
            'aberto_em' => $d['aberto_em'], 'encerrado_por' => $d['encerrado_por_nome'], 'encerrado_em' => $d['encerrado_em'],
            'giros' => $giros];
        return $t + self::etapa($t);
    }

    /**
     * Em que etapa está. MELHORIA: 1 problema (nasce feita), 2 observação, 3 causa válida, 4 ação para cada causa
     * válida, 5 ações concluídas, 6 causa bloqueada, 7 padrão, 8 conclusão. ANOMALIA: 1 problema, 2 causa, 3 correção,
     * 4 padrão. Ação cancelada não conta. Verificação positiva fecha as etapas de antes: uma ação que se repete nunca
     * conclui, e prenderia o tratamento na 5 para sempre.
     */
    private static function etapa(array $t): array
    {
        $melhoria = $t['tipo'] === 'MELHORIA';
        $total = $melhoria ? 8 : 4;
        if ($t['situacao'] === 'CONCLUIDO') {
            return ['etapa' => $total, 'etapas' => $total];
        }
        $g = $t['giros'][count($t['giros']) - 1];
        $validas = array_filter($g['causas'], static fn ($c) => $c['valida'] === 1);
        $comAcao = $validas !== [];
        $feitas = true;
        foreach ($validas as $c) {
            $vivas = array_filter($c['acoes'], static fn ($a) => $a['status'] !== 'CANCELADO');
            $comAcao = $comAcao && $vivas !== [];
            foreach ($vivas as $a) {
                $feitas = $feitas && $a['status'] === 'CONCLUIDO';
            }
        }
        if (!$melhoria) {
            return ['etapa' => !$validas ? 2 : ($comAcao && $feitas ? 4 : 3), 'etapas' => 4];
        }
        if ($g['efetivo'] === 1) {
            return ['etapa' => trim((string)$t['padronizacao']) === '' ? 7 : 8, 'etapas' => 8];
        }
        $etapa = trim((string)$g['observacao']) === '' ? 2 : (!$validas ? 3 : (!$comAcao ? 4 : ($feitas ? 6 : 5)));
        return ['etapa' => $etapa, 'etapas' => 8];
    }

    /** Liga uma ação deste plano a uma causa VÁLIDA do giro em curso de um tratamento aberto. Diz se ligou. */
    public static function ligarAcao(int $causaId, int $acaoId, int $planId): bool
    {
        Database::executar(
            "INSERT IGNORE INTO desvio_acao (causa_id, desdobramento_id)
             SELECT c.id, x.id
               FROM desvio_causa c
               JOIN desvio_giro g ON g.id = c.giro_id
               JOIN desvio d ON d.id = g.desvio_id AND d.situacao = 'ABERTO'
               JOIN indicador i ON i.id = d.indicador_id
               JOIN projeto p ON p.planejamento_id = i.planejamento_id
               JOIN desdobramento x ON x.projeto_id = p.id
              WHERE c.id = ? AND x.id = ? AND i.planejamento_id = ? AND c.valida = 1 AND g.efetivo IS NULL",
            [$causaId, $acaoId, $planId]
        );
        return (bool)Database::um('SELECT 1 AS s FROM desvio_acao WHERE causa_id = ? AND desdobramento_id = ?', [$causaId, $acaoId]);
    }
}
