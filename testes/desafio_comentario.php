<?php

/**
 * Provas dos COMENTÁRIOS NA COLUNA DESAFIO (cliente, 2026-11-29: "assim como numa planilha de
 * Excel, você pode colocar os comentários […] o porquê que aquele número está sendo sugerido";
 * prévia aprovada).
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/desafio_comentario.php
 *
 * Gravar, listar na tela do negócio (com autor, data e origem), excluir; só ADMIN, com o modo
 * apresentação desligado; texto vazio recusado; e nenhum número muda — nem lançamento do
 * negócio, nem o desafio. A prova apaga o que gravou e devolve a configuração.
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
        echo "  ✓ {$nome}\n";
    } else {
        $bad[] = $nome . ($extra ? " — {$extra}" : '');
        echo "  ✗ {$nome}" . ($extra ? " — {$extra}" : '') . "\n";
    }
}

$base = getenv('APP_URL') ?: 'http://127.0.0.1:8099';
$sessao = static function () use ($base): callable {
    $jar = tempnam(sys_get_temp_dir(), 'dco');
    return static function (string $metodo, string $caminho, ?array $corpo = null, array $cab = []) use ($jar, $base): string {
        $c = curl_init($base . $caminho);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $jar, CURLOPT_COOKIEFILE => $jar,
            CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_TIMEOUT => 60,
            CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $cab)]);
        if ($corpo !== null) {
            curl_setopt($c, CURLOPT_POSTFIELDS, json_encode($corpo));
        }
        $r = curl_exec($c);
        curl_close($c);
        return (string)$r;
    };
};
$entrar = static function (callable $http, string $email, string $senha): array {
    $http('POST', '/api/login', ['email' => $email, 'senha' => $senha]);
    preg_match('/name="csrf" content="([^"]*)"/', $http('GET', '/'), $mm);
    return ['X-CSRF-Token: ' . ($mm[1] ?? '')];
};
$j = static fn (string $r): array => json_decode($r, true) ?: [];

$http = $sessao();
if ($http('GET', '/login') === '') {
    echo "  ⏭  pulada: a aplicação não responde em {$base}.\n";
    exit(0);
}
$digital = static fn (string $t) => md5(json_encode(Database::todos("SELECT * FROM {$t} ORDER BY 1, 2, 3")));
$lanc0 = $digital('projecao_valor');
$desf0 = $digital('negocio_desafio_valor');
$cab = $entrar($http, getenv('APP_EMAIL') ?: 'admin@coperdia.com.br', getenv('APP_SENHA') ?: 'trocar123');
$agro = (int)(Database::um("SELECT id FROM negocio WHERE cod_negocio = '8'")['id'] ?? 0);
$email = 'prova.comentario.' . getmypid() . '@teste.local';
$ids = [];
try {
    $http('POST', '/api/configuracoes', ['chave' => 'diagnostico_somente_leitura', 'valor' => 0], $cab);
    $tela0 = $j($http('GET', "/api/projecao?negocio_id={$agro}"))['dados'] ?? [];
    $res0 = array_column($tela0['desafio_linhas'] ?? [], 'proposta', 'codigo')['18'] ?? null;
    prova('a tela do negócio traz os comentários do desafio (vazio no começo)',
        array_key_exists('desafio_comentarios', $tela0) && empty($tela0['desafio_comentarios']), json_encode($tela0['desafio_comentarios'] ?? 'ausente'));

    // ── gravar ──
    $texto = "Desafio sugerido −47.180.000.\nContas: 3037, 3039, 3046 e 3227.";
    $r1 = $j($http('POST', '/api/projecao/desafio-comentario', ['negocio_id' => $agro, 'conta' => '8.5', 'texto' => $texto,
        'origem' => 'SUGESTAO'], $cab));
    $r2 = $j($http('POST', '/api/projecao/desafio-comentario', ['negocio_id' => $agro, 'conta' => '8.5',
        'texto' => 'Validado com o gerente.'], $cab));
    $lista = $r2['dados']['desafio_comentarios']['8.5'] ?? [];
    $ids = array_column($lista, 'id');
    prova('grava dois comentários na mesma célula, do mais antigo ao mais novo, com quebra de linha',
        count($lista) === 2 && $lista[0]['texto'] === $texto && $lista[1]['texto'] === 'Validado com o gerente.', json_encode($lista));
    prova('cada comentário traz o autor, a data e a origem (sugestão aplicada × administrador)',
        ($lista[0]['autor'] ?? '') !== '' && preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/', (string)($lista[0]['em'] ?? ''))
        && ($lista[0]['origem'] ?? '') === 'SUGESTAO' && ($lista[1]['origem'] ?? '') === 'ADMIN', json_encode($lista));
    $tela1 = $j($http('GET', "/api/projecao?negocio_id={$agro}"))['dados'] ?? [];
    prova('a tela do negócio passa a mostrar os dois na conta 8.5', count($tela1['desafio_comentarios']['8.5'] ?? []) === 2);
    $vazio = $j($http('POST', '/api/projecao/desafio-comentario', ['negocio_id' => $agro, 'conta' => '8.5', 'texto' => '   '], $cab));
    $semConta = $j($http('POST', '/api/projecao/desafio-comentario', ['negocio_id' => $agro, 'conta' => '99.99', 'texto' => 'x'], $cab));
    prova('texto vazio e conta inexistente são recusados',
        str_contains((string)($vazio['erro'] ?? ''), 'Escreva') && str_contains((string)($semConta['erro'] ?? ''), 'Conta'),
        json_encode([$vazio['erro'] ?? null, $semConta['erro'] ?? null]));

    // ── nenhum número muda ──
    $res1 = array_column($tela1['desafio_linhas'] ?? [], 'proposta', 'codigo')['18'] ?? null;
    prova('comentar não muda número nenhum: lançamentos dos negócios, desafio lançado e resultado do desafio iguais',
        $digital('projecao_valor') === $lanc0 && $digital('negocio_desafio_valor') === $desf0 && $res0 !== null && abs($res1 - $res0) < 0.01,
        json_encode([$res0, $res1]));

    // ── só ADMIN, com o modo apresentação desligado ──
    Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES ('Prova comentário', ?, ?, 'CONTROLADORIA', 1)",
        [$email, password_hash('prova123', PASSWORD_DEFAULT)]);
    $h2 = $sessao();
    $cab2 = $entrar($h2, $email, 'prova123');
    $g = $j($h2('POST', '/api/projecao/desafio-comentario', ['negocio_id' => $agro, 'conta' => '8.5', 'texto' => 'x'], $cab2));
    $tela2 = $j($h2('GET', "/api/projecao?negocio_id={$agro}"))['dados'] ?? [];
    prova('quem não é ADMIN não comenta nem recebe os comentários',
        str_contains((string)($g['erro'] ?? ''), 'administradores') && !array_key_exists('desafio_comentarios', $tela2),
        (string)($g['erro'] ?? ''));
    $http('POST', '/api/configuracoes', ['chave' => 'diagnostico_somente_leitura', 'valor' => 1], $cab);
    $f = $j($http('POST', '/api/projecao/desafio-comentario', ['negocio_id' => $agro, 'conta' => '8.5', 'texto' => 'x'], $cab));
    prova('com o modo apresentação ligado, nem o ADMIN comenta', str_contains((string)($f['erro'] ?? ''), 'apresentação'), (string)($f['erro'] ?? ''));
    $http('POST', '/api/configuracoes', ['chave' => 'diagnostico_somente_leitura', 'valor' => 0], $cab);

    // ── excluir ──
    $e = $j($http('POST', '/api/projecao/desafio-comentario', ['acao' => 'excluir', 'id' => $ids[0] ?? 0], $cab));
    $resta = $e['dados']['desafio_comentarios']['8.5'] ?? [];
    prova('excluir tira só aquele comentário', count($resta) === 1 && (int)$resta[0]['id'] === (int)($ids[1] ?? 0), json_encode($resta));
    $j($http('POST', '/api/projecao/desafio-comentario', ['acao' => 'excluir', 'id' => $ids[1] ?? 0], $cab));
    prova('sem comentários a célula volta a ficar limpa',
        (int)Database::um('SELECT COUNT(*) n FROM desafio_comentario WHERE negocio_id = ?', [$agro])['n'] === 0);
} finally {
    if ($ids) {
        Database::executar('DELETE FROM desafio_comentario WHERE id IN (' . implode(',', array_map('intval', $ids)) . ')');
    }
    Database::executar('DELETE FROM usuario WHERE email = ?', [$email]);
    $http('POST', '/api/configuracoes', ['chave' => 'diagnostico_somente_leitura', 'valor' => 0], $cab);
}

echo "\n" . count($bad) . " falha(s), {$ok} verde(s).\n";
exit($bad ? 1 : 0);
