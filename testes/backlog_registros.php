<?php

/**
 * Provas dos REGISTROS NO BACKLOG pedidos no chat (`database/backlog_registros.php`; cliente, 2026-12-05).
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app php testes/backlog_registros.php
 *
 * Roda antes de todo PR de registro: confere o arquivo (id único, área, prioridade, texto dentro do limite) e o
 * mecanismo do migrate (cria a área que falta, não duplica texto, sem ciclo não grava). Não deixa nada no banco.
 */

$GLOBALS['config'] = require __DIR__ . '/../config/config.php';
require_once __DIR__ . '/../app/Core/Database.php';
require_once __DIR__ . '/../app/Core/Auth.php';
require_once __DIR__ . '/../app/Services/AreasInternas.php';

use App\Core\Database;
use App\Services\AreasInternas;

$ok = 0;
$bad = [];
function prova(string $nome, bool $cond, string $extra = ''): void
{
    global $ok, $bad;
    if ($cond) {
        $ok++;
        echo "  ✓ {$nome}" . ($extra ? " — {$extra}" : '') . "\n";
    } else {
        $bad[] = $nome . ($extra ? " — {$extra}" : '');
        echo "  ✗ {$nome}" . ($extra ? " — {$extra}" : '') . "\n";
    }
}

// ── 1. O arquivo ────────────────────────────────────────────────────────────
$regs = require __DIR__ . '/../database/backlog_registros.php';
$ids = array_column($regs, 'id');
prova('o arquivo tem registros, cada um com id único', $regs && count($ids) === count(array_unique($ids)), count($regs) . ' registro(s)');
$ruins = array_filter($regs, static fn ($r) => !preg_match('/^\d{4}-\d{2}-\d{2}-\d{2}$/', (string)($r['id'] ?? ''))
    || trim((string)($r['area'] ?? '')) === '' || !in_array($r['prioridade'] ?? '', ['ALTA', 'MEDIA', 'BAIXA'], true)
    || trim((string)($r['texto'] ?? '')) === '' || mb_strlen((string)$r['texto']) > 1000 || (int)($r['ano'] ?? 0) < 2000);
prova('todo registro tem id AAAA-MM-DD-NN, área, prioridade válida, ano e texto de até 1000 caracteres', !$ruins,
    implode(', ', array_column($ruins, 'id')));
$ordenados = $ids;
sort($ordenados);
prova('os registros só são acrescentados no fim (ids em ordem)', $ordenados === $ids);

// ── 2. O mecanismo ──────────────────────────────────────────────────────────
$pdo = Database::conn();
$area = 'Área de prova ' . getmypid();
$texto = "Item de prova do registro no backlog\n1. primeiro ponto\n2. segundo ponto";
$antesAreas = (int)Database::um('SELECT COUNT(*) AS n FROM area_interna')['n'];
try {
    $r = AreasInternas::registrarBacklog($pdo, ['area' => $area, 'ano' => 2027, 'prioridade' => 'ALTA', 'texto' => $texto]);
    $item = Database::um("SELECT b.texto, b.prioridade, b.situacao FROM backlog_item b JOIN planejamento p ON p.id = b.planejamento_id
        JOIN area_interna a ON a.id = p.area_interna_id WHERE a.nome = ? AND p.escopo = 'AREA'", [$area]);
    prova('área que não existe é criada, com o plano dela', $r['ciclo'] && $r['areaNova']
        && (int)Database::um('SELECT COUNT(*) AS n FROM area_interna')['n'] === $antesAreas + 1);
    prova('o item entra na fila com o texto inteiro (quebras de linha) e a prioridade', $r['gravado'] && $item
        && $item['texto'] === $texto && $item['prioridade'] === 'ALTA' && $item['situacao'] === 'NA_FILA');
    $r2 = AreasInternas::registrarBacklog($pdo, ['area' => $area, 'ano' => 2027, 'prioridade' => 'BAIXA', 'texto' => $texto]);
    prova('o mesmo texto no mesmo plano não duplica', !$r2['gravado'] && !$r2['areaNova']
        && (int)Database::um("SELECT COUNT(*) AS n FROM backlog_item b JOIN planejamento p ON p.id = b.planejamento_id
            JOIN area_interna a ON a.id = p.area_interna_id WHERE a.nome = ?", [$area])['n'] === 1);
    $r3 = AreasInternas::registrarBacklog($pdo, ['area' => $area, 'ano' => 1990, 'prioridade' => 'ALTA', 'texto' => 'x']);
    prova('sem ciclo que cubra o ano, nada é gravado (o migrate tenta no deploy seguinte)', $r3['ciclo'] === null && !$r3['gravado']);
    $r4 = AreasInternas::registrarBacklog($pdo, ['area' => $area, 'ano' => 2027, 'prioridade' => 'URGENTE', 'texto' => 'Outro item de prova']);
    prova('prioridade fora da lista vira MEDIA', $r4['gravado'] && Database::um(
        'SELECT prioridade FROM backlog_item WHERE texto = ?', ['Outro item de prova'])['prioridade'] === 'MEDIA');
} finally {
    $a = Database::um('SELECT id FROM area_interna WHERE nome = ?', [$area]);
    if ($a) {
        Database::executar('DELETE FROM planejamento WHERE area_interna_id = ?', [$a['id']]);
        Database::executar('DELETE FROM area_interna WHERE id = ?', [$a['id']]);
    }
}
prova('a prova não deixou área nem item', (int)Database::um('SELECT COUNT(*) AS n FROM area_interna')['n'] === $antesAreas
    && !Database::um("SELECT 1 AS x FROM backlog_item WHERE texto IN (?, 'Outro item de prova')", [$texto]));

echo "\n" . count($bad) . " falha(s), {$ok} verde(s).\n";
exit($bad ? 1 : 0);
