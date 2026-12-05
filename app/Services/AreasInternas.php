<?php

namespace App\Services;

use App\Core\Auth;
use App\Core\Database;
use PDO;

/**
 * ÁREAS INTERNAS do Corporativo (cliente, 2026-12-05: "quando eu selecionar o corporativo, além do plano
 * de trabalho corporativo, que é um trabalho da direção, nós deveríamos ter um plano específico para cada
 * área administrativa. Controladoria, auditoria, contabilidade, financeiro, cobranças e assim por diante";
 * "isso não deve interferir a maneira como os negócios estão atuando").
 *
 * Cada área tem um planejamento próprio por ciclo (`planejamento.escopo = 'AREA'`), ao lado do plano da
 * Direção — o `CORPORATIVO` de sempre, que continua exatamente como era. O escopo `AREA` é novo de
 * propósito: nenhuma consulta que filtra `escopo = 'CORPORATIVO'` ou `'NEGOCIO'` passa a enxergar as áreas.
 *
 * Quem vê: ADMIN, CONTROLADORIA e DIRECAO veem todas; os demais, só as áreas a que foram ligados
 * (`usuario_area`). Quem edita: o mesmo conjunto, menos o perfil LEITURA.
 */
final class AreasInternas
{
    /** As áreas, em ordem. As inativas só a quem administra o cadastro. */
    public static function todas(bool $incluirInativas = false): array
    {
        return array_map(static fn ($l) => [
            'id' => (int)$l['id'], 'nome' => (string)$l['nome'], 'ordem' => (int)$l['ordem'], 'ativo' => (int)$l['ativo'] === 1,
        ], Database::todos(
            'SELECT id, nome, ordem, ativo FROM area_interna'
            . ($incluirInativas ? '' : ' WHERE ativo = 1') . ' ORDER BY ordem, nome'
        ));
    }

    /** As áreas ativas que este usuário enxerga. */
    public static function visiveisPara(array $u): array
    {
        if (Auth::veTudo($u)) {
            return self::todas();
        }
        return array_map(static fn ($l) => [
            'id' => (int)$l['id'], 'nome' => (string)$l['nome'], 'ordem' => (int)$l['ordem'], 'ativo' => true,
        ], Database::todos(
            'SELECT a.id, a.nome, a.ordem FROM area_interna a
               JOIN usuario_area ua ON ua.area_interna_id = a.id AND ua.usuario_id = ?
              WHERE a.ativo = 1 ORDER BY a.ordem, a.nome',
            [$u['id']]
        ));
    }

    /**
     * O usuário enxerga esta área? Quem vê tudo alcança qualquer área que exista, inclusive a desativada
     * (o histórico dela continua à mão); os demais, só a ativa a que foram ligados.
     */
    public static function podeVer(array $u, int $areaId): bool
    {
        $area = Database::um('SELECT id, ativo FROM area_interna WHERE id = ?', [$areaId]);
        if (!$area) {
            return false;
        }
        if (Auth::veTudo($u)) {
            return true;
        }
        return (int)$area['ativo'] === 1 && (bool)Database::um(
            'SELECT 1 AS x FROM usuario_area WHERE usuario_id = ? AND area_interna_id = ?',
            [$u['id'], $areaId]
        );
    }

    /** O plano de uma área num ciclo, criado se ainda não existir (como os planos dos negócios). */
    public static function planejamento(int $cicloId, int $areaId): array
    {
        $busca = static fn () => Database::um(
            "SELECT * FROM planejamento WHERE ciclo_id = ? AND escopo = 'AREA' AND area_interna_id = ?",
            [$cicloId, $areaId]
        );
        $plan = $busca();
        if (!$plan) {
            try {
                Database::executar(
                    "INSERT INTO planejamento (ciclo_id, escopo, negocio_id, area_interna_id) VALUES (?, 'AREA', NULL, ?)",
                    [$cicloId, $areaId]
                );
            } catch (\PDOException $e) {
                // Corrida na chave única: outra requisição criou primeiro — segue
            }
            $plan = $busca();
        }
        return $plan;
    }

    /** Itens de backlog na fila, por área, no ciclo: [area_id => quantidade]. */
    public static function contagemBacklog(int $cicloId): array
    {
        $saida = [];
        foreach (Database::todos(
            "SELECT p.area_interna_id AS a, COUNT(*) AS n
               FROM backlog_item b JOIN planejamento p ON p.id = b.planejamento_id
              WHERE p.ciclo_id = ? AND p.escopo = 'AREA' AND b.situacao = 'NA_FILA' AND b.desdobramento_id IS NULL
              GROUP BY p.area_interna_id",
            [$cicloId]
        ) as $l) {
            $saida[(int)$l['a']] = (int)$l['n'];
        }
        return $saida;
    }

    /** As áreas a que um usuário está ligado (ids). */
    public static function doUsuario(int $usuarioId): array
    {
        return array_map(static fn ($l) => (int)$l['area_interna_id'], Database::todos(
            'SELECT area_interna_id FROM usuario_area WHERE usuario_id = ?',
            [$usuarioId]
        ));
    }

    /**
     * Um REGISTRO NO BACKLOG pedido no chat (`database/backlog_registros.php`; migrate, uma vez por registro).
     * Cria a área se ela não existir, cria o plano dela no ciclo que cobre o ano e grava o item — a menos que o
     * mesmo texto já esteja no plano. Sem ciclo para o ano, devolve `ciclo = null` e não grava nada (o migrate
     * tenta de novo no próximo deploy).
     *
     * @return array{ciclo:?int, area:string, areaNova:bool, gravado:bool}
     */
    public static function registrarBacklog(PDO $pdo, array $r): array
    {
        $nome = trim(preg_replace('/\s+/u', ' ', (string)$r['area']));
        $prioridade = in_array($r['prioridade'] ?? '', ['ALTA', 'MEDIA', 'BAIXA'], true) ? $r['prioridade'] : 'MEDIA';
        $texto = trim((string)$r['texto']);
        $st = $pdo->prepare('SELECT id FROM ciclo WHERE ? BETWEEN ano_inicio AND ano_fim ORDER BY id LIMIT 1');
        $st->execute([(int)($r['ano'] ?? 2027)]);
        $ciclo = (int)$st->fetchColumn();
        if (!$ciclo || $nome === '' || $texto === '') {
            return ['ciclo' => null, 'area' => $nome, 'areaNova' => false, 'gravado' => false];
        }
        $st = $pdo->prepare('SELECT id FROM area_interna WHERE nome = ?');
        $st->execute([$nome]);
        $areaId = (int)$st->fetchColumn();
        $areaNova = false;
        if (!$areaId) {
            $ordem = (int)$pdo->query('SELECT COALESCE(MAX(ordem), 0) FROM area_interna')->fetchColumn() + 10;
            $pdo->prepare('INSERT INTO area_interna (nome, ordem) VALUES (?, ?)')->execute([$nome, $ordem]);
            $areaId = (int)$pdo->lastInsertId();
            $areaNova = true;
        }
        $pdo->prepare("INSERT IGNORE INTO planejamento (ciclo_id, escopo, negocio_id, area_interna_id) VALUES (?, 'AREA', NULL, ?)")
            ->execute([$ciclo, $areaId]);
        $st = $pdo->prepare("SELECT id FROM planejamento WHERE ciclo_id = ? AND escopo = 'AREA' AND area_interna_id = ?");
        $st->execute([$ciclo, $areaId]);
        $planId = (int)$st->fetchColumn();
        $st = $pdo->prepare('SELECT 1 FROM backlog_item WHERE planejamento_id = ? AND texto = ?');
        $st->execute([$planId, $texto]);
        $gravado = false;
        if (!$st->fetchColumn()) {
            $pdo->prepare('INSERT INTO backlog_item (planejamento_id, texto, prioridade) VALUES (?, ?, ?)')
                ->execute([$planId, $texto, $prioridade]);
            $gravado = true;
        }
        return ['ciclo' => $ciclo, 'area' => $nome, 'areaNova' => $areaNova, 'gravado' => $gravado];
    }

    /**
     * A CARGA INICIAL (migrate, uma vez, pela marca em `carga_conteudo`): as áreas e o backlog da
     * Controladoria no ciclo que cobre 2027. Sem esse ciclo, devolve `ciclo = null` e nada é gravado em
     * planejamento — o migrate não marca a carga e tenta de novo no deploy seguinte.
     *
     * @return array{areas:int, ciclo:?int, itens:int}
     */
    public static function carregar(PDO $pdo, array $carga): array
    {
        $ins = $pdo->prepare('INSERT IGNORE INTO area_interna (nome, ordem) VALUES (?, ?)');
        $areas = 0;
        foreach ($carga['areas'] as $i => $nome) {
            $ins->execute([$nome, ($i + 1) * 10]);
            $areas += $ins->rowCount();
        }
        $st = $pdo->prepare('SELECT id FROM ciclo WHERE ? BETWEEN ano_inicio AND ano_fim ORDER BY id LIMIT 1');
        $st->execute([(int)$carga['ano']]);
        $ciclo = (int)$st->fetchColumn();
        if (!$ciclo) {
            return ['areas' => $areas, 'ciclo' => null, 'itens' => 0];
        }
        $itens = 0;
        foreach ($carga['backlog'] as $nomeArea => $lista) {
            $st = $pdo->prepare('SELECT id FROM area_interna WHERE nome = ?');
            $st->execute([$nomeArea]);
            $areaId = (int)$st->fetchColumn();
            if (!$areaId) {
                continue;
            }
            $pdo->prepare(
                "INSERT IGNORE INTO planejamento (ciclo_id, escopo, negocio_id, area_interna_id) VALUES (?, 'AREA', NULL, ?)"
            )->execute([$ciclo, $areaId]);
            $st = $pdo->prepare("SELECT id FROM planejamento WHERE ciclo_id = ? AND escopo = 'AREA' AND area_interna_id = ?");
            $st->execute([$ciclo, $areaId]);
            $planId = (int)$st->fetchColumn();
            $existe = $pdo->prepare('SELECT 1 FROM backlog_item WHERE planejamento_id = ? AND texto = ?');
            $novo = $pdo->prepare('INSERT INTO backlog_item (planejamento_id, texto, prioridade) VALUES (?, ?, ?)');
            foreach ($lista as [$texto, $prioridade]) {
                $existe->execute([$planId, $texto]);
                if (!$existe->fetchColumn()) {
                    $novo->execute([$planId, $texto, $prioridade]);
                    $itens++;
                }
            }
        }
        return ['areas' => $areas, 'ciclo' => $ciclo, 'itens' => $itens];
    }
}
