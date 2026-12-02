<?php

/**
 * Provas do BLOQUEIO DOS LANÇAMENTOS por negócio na Projeção (cliente, 2026-12-02: "coloque uma
 * opção junto às configurações do planejamento para bloquear o lançamento de dados dos negócios,
 * aonde apenas os Admins podem mudar"; por negócio, só a Projeção, o ADMIN continua lançando com
 * aviso, bloqueia todos os perfis menos o ADMIN; prévia aprovada).
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/bloqueio_lancamento.php
 *
 * Bate na aplicação em APP_URL (padrão http://127.0.0.1:8099); sem ela de pé, é pulada. Cria um
 * gestor de prova (Leite e P. Combustíveis) e o apaga; no fim, nenhum negócio fica bloqueado e
 * nenhum lançamento fica para trás.
 */

$GLOBALS['config'] = require __DIR__ . '/../config/config.php';
require_once __DIR__ . '/../app/Core/Database.php';

use App\Core\Database;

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

$base = getenv('APP_URL') ?: 'http://127.0.0.1:8099';
$sessao = static function () use ($base): callable {
    $jar = tempnam(sys_get_temp_dir(), 'blq');
    return static function (string $metodo, string $caminho, ?array $corpo = null, array $cab = []) use ($jar, $base): array {
        $c = curl_init($base . $caminho);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $jar, CURLOPT_COOKIEFILE => $jar,
            CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_TIMEOUT => 60,
            CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $cab)]);
        if ($corpo !== null) {
            curl_setopt($c, CURLOPT_POSTFIELDS, json_encode($corpo));
        }
        $r = (string)curl_exec($c);
        $codigo = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        curl_close($c);
        $j = json_decode($r, true);
        return [$codigo, is_array($j) ? ($j['dados'] ?? $j) : null, $r];
    };
};
$entrar = static function (callable $http, string $email, string $senha): array {
    $http('POST', '/api/login', ['email' => $email, 'senha' => $senha]);
    preg_match('/name="csrf" content="([^"]*)"/', $http('GET', '/')[2], $mm);
    return ['X-CSRF-Token: ' . ($mm[1] ?? '')];
};

$admin = $sessao();
if ($admin('GET', '/login')[2] === '') {
    echo "  ⏭  pulada: a aplicação não responde em {$base}.\n";
    exit(0);
}
$id = static fn (string $cod): int => (int)(Database::um('SELECT id FROM negocio WHERE cod_negocio = ?', [$cod])['id'] ?? 0);
[$leite, $comb] = [$id('4'), $id('11')];
$qtdValores = static fn (): int => (int)Database::um('SELECT COUNT(*) AS n FROM projecao_valor')['n'];
$antesValores = $qtdValores();
$antesBloq = Database::todos('SELECT * FROM negocio_bloqueio_lancamento');
$email = 'prova.bloqueio.' . getmypid() . '@teste.local';
$uid = 0;
try {
    Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES ('Prova bloqueio', ?, ?, 'GESTOR', 1)",
        [$email, password_hash('prova123', PASSWORD_DEFAULT)]);
    $uid = (int)Database::um('SELECT id FROM usuario WHERE email = ?', [$email])['id'];
    foreach ([$leite, $comb] as $n) {
        Database::executar('INSERT INTO usuario_negocio (usuario_id, negocio_id) VALUES (?, ?)', [$uid, $n]);
    }
    $gestor = $sessao();
    $cg = $entrar($gestor, $email, 'prova123');
    $ca = $entrar($admin, 'admin@coperdia.com.br', 'trocar123');

    // ── 1. Configurações: todos leem, só o ADMIN grava ───────────────────────
    [$cod, $d] = $gestor('GET', '/api/configuracoes/bloqueios');
    $lista = array_column($d['negocios'] ?? [], null, 'negocio_id');
    prova('todos leem a lista dos negócios, liberados por padrão',
        $cod === 200 && count($lista) >= 10 && isset($lista[$leite]) && $lista[$leite]['bloqueado'] === false,
        $cod . ' / ' . count($lista));
    [$cod] = $gestor('POST', '/api/configuracoes/bloqueios', ['negocio_id' => $leite, 'bloqueado' => 1], $cg);
    prova('o gestor não bloqueia (403), e nada muda',
        $cod === 403 && !Database::um('SELECT 1 AS x FROM negocio_bloqueio_lancamento WHERE negocio_id = ? AND bloqueado = 1', [$leite]),
        (string)$cod);
    [$cod, $d] = $admin('POST', '/api/configuracoes/bloqueios', ['negocio_id' => $leite, 'bloqueado' => 1], $ca);
    $lista = array_column($d['negocios'] ?? [], null, 'negocio_id');
    prova('o ADMIN bloqueia o Leite: só ele fica bloqueado, com quem e quando',
        $cod === 200 && $lista[$leite]['bloqueado'] === true && $lista[$comb]['bloqueado'] === false
        && ($lista[$leite]['por'] ?? '') !== '' && ($lista[$leite]['em'] ?? '') !== '',
        json_encode($lista[$leite] ?? null, JSON_UNESCAPED_UNICODE));

    // ── 2. Na Projeção: o gestor só lê o negócio bloqueado ───────────────────
    [, $d] = $gestor('GET', "/api/projecao?negocio_id={$leite}");
    prova('na Projeção do Leite o gestor não edita, e recebe o bloqueio para a faixa',
        ($d['pode_editar'] ?? null) === false && ($d['bloqueio']['bloqueado'] ?? null) === true,
        json_encode(['pode' => $d['pode_editar'] ?? null, 'bloq' => $d['bloqueio'] ?? null], JSON_UNESCAPED_UNICODE));
    [, $d] = $gestor('GET', "/api/projecao?negocio_id={$comb}");
    prova('no outro negócio dele (P. Combustíveis, liberado) continua editando, sem faixa',
        ($d['pode_editar'] ?? null) === true && array_key_exists('bloqueio', $d ?? []) && $d['bloqueio'] === null);

    $recusas = [
        'proposta' => ['/api/projecao/valor', ['negocio_id' => $leite, 'conta' => '8.11', 'valor' => -123456, 'entrada' => 'VALOR']],
        'premissa' => ['/api/projecao/premissa', ['negocio_id' => $leite, 'chave' => 'IPCA', 'valor' => 5]],
        'modo' => ['/api/projecao/modo', ['negocio_id' => $leite, 'modo' => 'NEGOCIO']],
        'benefício' => ['/api/projecao/beneficio', ['negocio_id' => $leite, 'chave' => 'ALIMENTACAO', 'valor' => 999]],
        'avaliação' => ['/api/projecao/avaliacao', ['negocio_id' => $leite, 'conta' => '8.11', 'decisao' => 'CONSIDERAR']],
    ];
    foreach ($recusas as $nome => [$rota, $corpo]) {
        [$cod, , $bruto] = $gestor('POST', $rota, $corpo, $cg);
        prova("o servidor recusa a gravação do gestor no Leite bloqueado: {$nome} (423)",
            $cod === 423 && str_contains($bruto, 'bloqueados pela administra'), $cod . ' ' . mb_substr($bruto, 0, 90));
    }
    prova('e nenhum lançamento entrou', $qtdValores() === $antesValores, $qtdValores() . ' / ' . $antesValores);

    // ── 3. O ADMIN continua lançando, com aviso ──────────────────────────────
    [, $d] = $admin('GET', "/api/projecao?negocio_id={$leite}");
    prova('o ADMIN edita o Leite bloqueado e recebe o bloqueio para o aviso',
        ($d['pode_editar'] ?? null) === true && ($d['bloqueio']['bloqueado'] ?? null) === true);
    [$cod] = $admin('POST', '/api/projecao/valor', ['negocio_id' => $leite, 'conta' => '8.11', 'valor' => -123456, 'entrada' => 'VALOR'], $ca);
    prova('e grava a proposta', $cod === 200 && $qtdValores() === $antesValores + 1, (string)$cod);
    [$cod] = $admin('POST', '/api/projecao/valor', ['negocio_id' => $leite, 'conta' => '8.11', 'valor' => '', 'entrada' => 'VALOR'], $ca);
    prova('e a apaga de volta (a prova não deixa lançamento)', $cod === 200 && $qtdValores() === $antesValores, (string)$cod);

    // ── 4. Bloquear e liberar todos ──────────────────────────────────────────
    [$cod, $d] = $admin('POST', '/api/configuracoes/bloqueios', ['todos' => 1, 'bloqueado' => 1], $ca);
    $n = count(array_filter($d['negocios'] ?? [], static fn ($x) => $x['bloqueado']));
    prova('"Bloquear todos" bloqueia os negócios ativos', $cod === 200 && $n === count($d['negocios'] ?? []) && $n >= 10, "{$n}");
    [, $d] = $gestor('GET', "/api/projecao?negocio_id={$comb}");
    prova('e o gestor perde a edição também no P. Combustíveis', ($d['pode_editar'] ?? null) === false);
    [$cod, $d] = $admin('POST', '/api/configuracoes/bloqueios', ['todos' => 1, 'bloqueado' => 0], $ca);
    $n = count(array_filter($d['negocios'] ?? [], static fn ($x) => $x['bloqueado']));
    prova('"Liberar todos" libera todos', $cod === 200 && $n === 0, "{$n}");
    [, $d] = $gestor('GET', "/api/projecao?negocio_id={$leite}");
    prova('liberado, o gestor volta a editar o Leite, sem faixa',
        ($d['pode_editar'] ?? null) === true && array_key_exists('bloqueio', $d ?? []) && $d['bloqueio'] === null);
    [, $d] = $gestor('GET', '/api/configuracoes/bloqueios');
    $lista = array_column($d['negocios'] ?? [], null, 'negocio_id');
    prova('ao liberar fica registrado quem liberou e quando',
        $lista[$leite]['bloqueado'] === false && ($lista[$leite]['por'] ?? '') !== '' && ($lista[$leite]['em'] ?? '') !== '');
} finally {
    if ($uid) {
        Database::executar('DELETE FROM usuario_negocio WHERE usuario_id = ?', [$uid]);
        Database::executar('DELETE FROM usuario WHERE id = ?', [$uid]);
    }
    // Volta a tabela como estava antes da prova.
    Database::executar('DELETE FROM negocio_bloqueio_lancamento');
    foreach ($antesBloq as $l) {
        Database::executar('INSERT INTO negocio_bloqueio_lancamento (negocio_id, bloqueado, atualizado_por, atualizado_em) VALUES (?, ?, ?, ?)',
            [$l['negocio_id'], $l['bloqueado'], $l['atualizado_por'], $l['atualizado_em']]);
    }
}

echo "\n" . count($bad) . " falha(s), {$ok} verde(s).\n";
exit($bad ? 1 : 0);
