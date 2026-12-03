<?php

/**
 * Provas da DISTRIBUIÇÃO DA META DA AGROPECUÁRIA POR REGIONAL (provisório; cliente,
 * 2026-12-03: "uma tela totalmente independente […] É um controle totalmente paralelo").
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/regional_agro.php
 *
 * Bate na aplicação em APP_URL (padrão http://127.0.0.1:8099); sem ela de pé, é pulada. Cria
 * três usuários de prova (gestor da Agro, leitura da Agro e gestor do Leite) e os apaga; no
 * fim, as tabelas `regional_*` voltam como estavam e as da Projeção nunca mudam.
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
    $jar = tempnam(sys_get_temp_dir(), 'reg');
    return static function (string $metodo, string $caminho, ?array $corpo = null, array $cab = []) use ($jar, $base): array {
        $c = curl_init($base . $caminho);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $jar, CURLOPT_COOKIEFILE => $jar,
            CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_TIMEOUT => 120,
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
[$agro, $leite] = [$id('8'), $id('4')];

// O que a Projeção lê: nada disto pode mudar.
$tabelasProjecao = ['projecao', 'projecao_valor', 'projecao_premissa', 'negocio_desafio_valor', 'desafio_apontamento',
    'desafio_comentario', 'diretriz_valor', 'negocio_item_avaliacao', 'negocio_beneficio', 'dre_valor', 'dre_valor_filial', 'filial'];
$retrato = static function () use ($tabelasProjecao): array {
    $r = [];
    foreach ($tabelasProjecao as $tb) {
        try {
            $r[$tb] = (string)(Database::um("CHECKSUM TABLE {$tb}")['Checksum'] ?? '');
        } catch (\Throwable $e) {
            $r[$tb] = 'sem tabela';
        }
    }
    return $r;
};
$antesProj = $retrato();
$antesFil = Database::todos('SELECT * FROM regional_filial');
$antesCad = Database::todos('SELECT * FROM regional_cadastro');
$antesDist = Database::todos('SELECT * FROM regional_distribuicao');

$usuarios = [];
$criar = static function (string $nome, string $perfil, array $negocios) use (&$usuarios): array {
    $email = 'prova.regional.' . $perfil . '.' . count($usuarios) . '.' . getmypid() . '@teste.local';
    Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES (?, ?, ?, ?, 1)",
        [$nome, $email, password_hash('prova123', PASSWORD_DEFAULT), $perfil]);
    $uid = (int)Database::um('SELECT id FROM usuario WHERE email = ?', [$email])['id'];
    foreach ($negocios as $n) {
        Database::executar('INSERT INTO usuario_negocio (usuario_id, negocio_id) VALUES (?, ?)', [$uid, $n]);
    }
    $usuarios[] = $uid;
    return [$email, $uid];
};

try {
    $ca = $entrar($admin, 'admin@coperdia.com.br', 'trocar123');

    // ── 1. A carga das filiais ───────────────────────────────────────────────
    $porReg = [];
    foreach (Database::todos('SELECT rf.regional, f.cod_filial, f.negocio_id FROM regional_filial rf JOIN filial f ON f.id = rf.filial_id') as $l) {
        $porReg[(int)$l['regional']][] = $l['cod_filial'];
        if ((int)$l['negocio_id'] !== $agro) {
            $porReg['fora'][] = $l['cod_filial'];
        }
    }
    prova('a carga põe 19, 26 e 30 filiais nas regionais 1, 2 e 3, todas da Agropecuária',
        count($porReg[1] ?? []) === 19 && count($porReg[2] ?? []) === 26 && count($porReg[3] ?? []) === 30 && empty($porReg['fora']),
        implode('/', [count($porReg[1] ?? []), count($porReg[2] ?? []), count($porReg[3] ?? [])]));
    prova('Braço do Norte (101 e 133) está na Regional 1; 106 e 127 em nenhuma',
        in_array('101', $porReg[1] ?? [], true) && in_array('133', $porReg[1] ?? [], true)
        && !in_array('106', array_merge(...array_values($porReg)), true) && !in_array('127', array_merge(...array_values($porReg)), true));

    // ── 2. A tela: a meta 100% distribuída, igual à Projeção ─────────────────
    [$cod, $d] = $admin('GET', '/api/regional');
    $linhas = array_column($d['linhas'] ?? [], null, 'codigo');
    $abertos = array_filter($d['linhas'] ?? [], static fn ($l) => empty($l['percentual']) && abs($l['a_distribuir']) >= 0.5);
    $diferentes = array_filter($d['linhas'] ?? [], static fn ($l) => empty($l['percentual']) && abs($l['proposta'] - $l['proposta_projecao']) >= 0.5);
    prova('a sugestão distribui 100% da meta em todas as linhas, e a meta de cada linha é a da Projeção',
        $cod === 200 && count($linhas) > 40 && !$abertos && !$diferentes && ($d['pode_editar'] ?? null) === true,
        $cod . ' / ' . count($abertos) . ' aberta(s) / ' . count($diferentes) . ' diferente(s)');
    $rl = $linhas['18'] ?? [];
    prova('o resultado líquido das quatro colunas soma a proposta do negócio',
        abs(array_sum($rl['regionais'] ?? []) - ($rl['proposta'] ?? -1)) < 1, json_encode($rl['regionais'] ?? null));
    $incons = 0;
    foreach ($d['reduzidas'] ?? [] as $conta => $lista) {
        for ($i = 0; $i < 4; $i++) {
            if (abs(array_sum(array_map(static fn ($x) => $x['regionais'][$i], $lista)) - $linhas[$conta]['regionais'][$i]) > 1) {
                $incons++;
            }
        }
        foreach ($lista as $x) {
            if (abs($x['a_distribuir']) > 0.05) {
                $incons++;
            }
        }
    }
    prova('as reduzidas fecham nas duas direções (cada uma 100% distribuída; as de cada regional somam a conta)',
        $incons === 0 && count($d['reduzidas'] ?? []) > 20, "{$incons} inconsistência(s)");
    $nomes = array_column($d['regionais'] ?? [], 'responsavel');
    prova('as quatro colunas: Moisés, Lindomar, Gerson e Sem regional, com o link do painel filtrado',
        $nomes === ['Moisés', 'Lindomar', 'Gerson', ''] && str_ends_with($d['regionais'][0]['link'] ?? '', '#f-todas-n-8-r-UM')
        && str_ends_with($d['regionais'][3]['link'] ?? '', '#f-todas-n-8-r-OUTROS'));

    // ── 3. Ajustes ──────────────────────────────────────────────────────────
    [$cod, $d] = $admin('POST', '/api/regional/valor', ['conta' => '8.5', 'regional' => 1, 'valor' => -15000000], $ca);
    $l85 = array_column($d['linhas'] ?? [], null, 'codigo')['8.5'] ?? [];
    prova('ajuste de conta grava o valor na regional e o "A distribuir" mostra a diferença',
        $cod === 200 && abs($l85['regionais'][0] + 15000000) < 0.01 && $l85['ajustado'][0] === true
        && abs($l85['a_distribuir'] - ($l85['proposta'] - array_sum($l85['regionais']))) < 0.01 && abs($l85['a_distribuir']) > 1,
        json_encode([$cod, $l85['regionais'] ?? null, $l85['a_distribuir'] ?? null]));
    $reds = $d['reduzidas']['8.5'];
    prova('com a conta ajustada, as reduzidas da regional seguem a conta (somam o ajuste)',
        abs(array_sum(array_map(static fn ($x) => $x['regionais'][0], $reds)) + 15000000) < 1);
    $alvo = $reds[0]['codigo'];
    [$cod, $d] = $admin('POST', '/api/regional/valor', ['conta' => $alvo, 'regional' => 1, 'valor' => -5000000], $ca);
    $reds = $d['reduzidas']['8.5'];
    $l85 = array_column($d['linhas'], null, 'codigo')['8.5'];
    $n85 = (int)Database::um("SELECT COUNT(*) AS n FROM regional_distribuicao WHERE conta = '8.5'")['n'];
    prova('ajustar uma reduzida fixa as reduzidas da conta na regional, tira o ajuste da conta e a conta vira a soma',
        $cod === 200 && $n85 === 0 && abs(array_sum(array_map(static fn ($x) => $x['regionais'][0], $reds)) - $l85['regionais'][0]) < 0.01
        && abs($reds[0]['regionais'][0] + 5000000) < 0.01 && count(array_filter($reds, static fn ($x) => $x['ajustado'][0])) === count($reds),
        json_encode([$cod, $n85, $l85['regionais'][0]]));
    [$cod, $d] = $admin('POST', '/api/regional/valor', ['conta' => '8.5', 'regional' => 1, 'valor' => ''], $ca);
    $l85 = array_column($d['linhas'], null, 'codigo')['8.5'];
    prova('apagar o valor da conta volta a conta e as reduzidas dela à sugestão',
        $cod === 200 && abs($l85['a_distribuir']) < 0.5 && $l85['ajustado'][0] === false
        && (int)Database::um("SELECT COUNT(*) AS n FROM regional_distribuicao WHERE regional = 1")['n'] === 0);
    $recusas = [
        'conta que não existe' => ['conta' => '99.9', 'regional' => 1, 'valor' => 1],
        'linha calculada (resultado líquido)' => ['conta' => '18', 'regional' => 1, 'valor' => 1],
        'regional 5' => ['conta' => '8.5', 'regional' => 5, 'valor' => 1],
        'valor que não é número' => ['conta' => '8.5', 'regional' => 1, 'valor' => 'abc'],
    ];
    foreach ($recusas as $nome => $corpo) {
        [$cod] = $admin('POST', '/api/regional/valor', $corpo, $ca);
        prova("recusa (422): {$nome}", $cod === 422, (string)$cod);
    }

    // ── 4. Filiais de cada regional ─────────────────────────────────────────
    $f = static fn (string $cod): int => (int)Database::um('SELECT id FROM filial WHERE negocio_id = ? AND cod_filial = ?', [$agro, $cod])['id'];
    $r1 = array_map(static fn ($x) => $x['id'], $d['regionais'][0]['filiais']);
    [$cod, $d] = $admin('POST', '/api/regional/filiais', ['regional' => 1, 'filiais' => array_merge($r1, [$f('105')])], $ca);
    $regDe = [];
    foreach ($d['regionais'] as $r) {
        foreach ($r['filiais'] as $x) {
            $regDe[$x['cod']][] = $r['id'];
        }
    }
    prova('marcar na Regional 1 uma filial da Regional 2 (105) a move: fica em uma regional só, com quem e quando',
        $cod === 200 && ($regDe['105'] ?? []) === [1] && count($d['regionais'][1]['filiais']) === 25
        && ($d['regionais'][0]['alterado']['por'] ?? '') !== '', json_encode($regDe['105'] ?? null));
    $semAbertos = !array_filter($d['linhas'], static fn ($l) => empty($l['percentual']) && abs($l['a_distribuir']) >= 0.5);
    prova('com as filiais novas a sugestão é recalculada e continua fechando a meta', $semAbertos);
    [$cod, $d] = $admin('POST', '/api/regional/filiais', ['regional' => 1, 'filiais' => $r1], $ca);
    prova('desmarcar a 105 da Regional 1 a leva para "Sem regional"',
        $cod === 200 && in_array('105', array_column($d['regionais'][3]['filiais'], 'cod'), true));
    $outra = (int)Database::um('SELECT id FROM filial WHERE negocio_id = ? LIMIT 1', [$leite])['id'];
    foreach (['filial de outro negócio' => [1, [$outra]], 'a 106 (da Fábrica de Rações)' => [1, [$f('106')]],
        'a 127 (da Pecuária)' => [1, [$f('127')]], '"Sem regional" não se marca' => [4, [$f('1')]]] as $nome => [$reg, $ids]) {
        [$cod] = $admin('POST', '/api/regional/filiais', ['regional' => $reg, 'filiais' => $ids], $ca);
        prova("recusa (422): {$nome}", $cod === 422, (string)$cod);
    }

    // ── 5. Quem vê e quem edita ─────────────────────────────────────────────
    [$eGest] = $criar('Prova gestor Agro', 'GESTOR', [$agro]);
    [$eLeit] = $criar('Prova leitura Agro', 'LEITURA', [$agro]);
    [$eLeite] = $criar('Prova gestor Leite', 'GESTOR', [$leite]);
    $g = $sessao();
    $cg = $entrar($g, $eGest, 'prova123');
    [$cod, $d] = $g('GET', '/api/regional');
    prova('o gestor da Agropecuária vê e edita', $cod === 200 && ($d['pode_editar'] ?? null) === true);
    [$cod] = $g('POST', '/api/regional/valor', ['conta' => '9.2', 'regional' => 3, 'valor' => -100000], $cg);
    prova('e grava um ajuste', $cod === 200, (string)$cod);
    $lt = $sessao();
    $cl = $entrar($lt, $eLeit, 'prova123');
    [$cod, $d] = $lt('GET', '/api/regional');
    prova('o perfil leitura da Agropecuária vê, sem editar', $cod === 200 && ($d['pode_editar'] ?? null) === false);
    [$cod] = $lt('POST', '/api/regional/valor', ['conta' => '9.2', 'regional' => 3, 'valor' => 1], $cl);
    [$cod2] = $lt('POST', '/api/regional/filiais', ['regional' => 1, 'filiais' => []], $cl);
    prova('e o servidor recusa a gravação dele (403)', $cod === 403 && $cod2 === 403, "{$cod} {$cod2}");
    $ol = $sessao();
    $co = $entrar($ol, $eLeite, 'prova123');
    [$cod] = $ol('GET', '/api/regional');
    [$cod2] = $ol('POST', '/api/regional/restaurar', [], $co);
    prova('quem não tem a Agropecuária (gestor do Leite) não vê nem grava (403)', $cod === 403 && $cod2 === 403, "{$cod} {$cod2}");

    [$cod, $d] = $admin('POST', '/api/regional/restaurar', [], $ca);
    prova('"Restaurar sugestão" apaga todos os ajustes', $cod === 200 && ($d['ajustes'] ?? -1) === 0
        && (int)Database::um('SELECT COUNT(*) AS n FROM regional_distribuicao')['n'] === 0);

    // ── 6. Controle paralelo ────────────────────────────────────────────────
    $depoisProj = $retrato();
    $mudou = array_keys(array_diff_assoc($depoisProj, $antesProj));
    prova('nenhuma tabela da Projeção mudou (proposta, premissas, desafio, apontamentos, DRE, filiais)',
        !$mudou, $mudou ? implode(', ', $mudou) : count($antesProj) . ' tabelas conferidas');
} finally {
    foreach ($usuarios as $uid) {
        Database::executar('DELETE FROM usuario_negocio WHERE usuario_id = ?', [$uid]);
        Database::executar('DELETE FROM usuario WHERE id = ?', [$uid]);
    }
    // Volta as tabelas da distribuição como estavam antes da prova.
    Database::executar('DELETE FROM regional_distribuicao');
    Database::executar('DELETE FROM regional_filial');
    Database::executar('DELETE FROM regional_cadastro');
    foreach ($antesFil as $l) {
        Database::executar('INSERT INTO regional_filial (filial_id, regional, atualizado_por, atualizado_em) VALUES (?, ?, ?, ?)',
            [$l['filial_id'], $l['regional'], $l['atualizado_por'], $l['atualizado_em']]);
    }
    foreach ($antesCad as $l) {
        Database::executar('INSERT INTO regional_cadastro (regional, atualizado_por, atualizado_em) VALUES (?, ?, ?)',
            [$l['regional'], $l['atualizado_por'], $l['atualizado_em']]);
    }
    foreach ($antesDist as $l) {
        Database::executar('INSERT INTO regional_distribuicao (ano, conta, regional, valor, atualizado_por, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)',
            [$l['ano'], $l['conta'], $l['regional'], $l['valor'], $l['atualizado_por'], $l['atualizado_em']]);
    }
}

echo "\n" . count($bad) . " falha(s), {$ok} verde(s).\n";
exit($bad ? 1 : 0);
