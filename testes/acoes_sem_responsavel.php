<?php

/**
 * Provas da lista de AÇÕES SEM RESPONSÁVEL (cliente, 2026-12-04: "quais são as ações que totalizam 29
 * sem a definição de responsável? quais negócios e projetos?"; "traga aqui no chat").
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/acoes_sem_responsavel.php
 *
 * Bate na aplicação em APP_URL (padrão http://127.0.0.1:8099); sem ela de pé, é pulada. Cria um projeto
 * de prova com três ações (com usuário, com nome digitado e vazia) e um gestor de prova, e apaga tudo.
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
    $jar = tempnam(sys_get_temp_dir(), 'sr');
    return static function (string $metodo, string $caminho, ?array $corpo = null) use ($jar, $base): array {
        $c = curl_init($base . $caminho);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $jar, CURLOPT_COOKIEFILE => $jar,
            CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_TIMEOUT => 60, CURLOPT_HTTPHEADER => ['Content-Type: application/json']]);
        if ($corpo !== null) {
            curl_setopt($c, CURLOPT_POSTFIELDS, json_encode($corpo));
        }
        $r = (string)curl_exec($c);
        $codigo = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        curl_close($c);
        return [$codigo, $r];
    };
};

$admin = $sessao();
if ($admin('GET', '/login')[1] === '') {
    echo "  ⏭  pulada: a aplicação não responde em {$base}.\n";
    exit(0);
}
$adminId = (int)Database::um("SELECT id FROM usuario WHERE email = 'admin@coperdia.com.br'")['id'];
$plan = Database::um("SELECT pl.id, n.cod_negocio, n.nome FROM planejamento pl JOIN negocio n ON n.id = pl.negocio_id
                       WHERE pl.escopo = 'NEGOCIO' ORDER BY pl.id LIMIT 1");
$marca = 'PROVA-SEMRESP-' . getmypid();
$email = 'prova.semresp.' . getmypid() . '@teste.local';
$projId = 0;
$uid = 0;
$antesAcoes = (int)Database::um('SELECT COUNT(*) AS n FROM desdobramento')['n'];
try {
    Database::executar("INSERT INTO projeto (planejamento_id, tipo, titulo) VALUES (?, 'OPERACIONAL', ?)", [$plan['id'], "Projeto {$marca}"]);
    $projId = (int)Database::um('SELECT id FROM projeto WHERE titulo = ?', ["Projeto {$marca}"])['id'];
    Database::executar('INSERT INTO iniciativa (projeto_id, titulo) VALUES (?, ?)', [$projId, "Frente {$marca}"]);
    $iniId = (int)Database::um('SELECT id FROM iniciativa WHERE projeto_id = ?', [$projId])['id'];
    $acao = static function (string $o, ?string $quem, ?int $u) use ($projId, $iniId): void {
        Database::executar("INSERT INTO desdobramento (projeto_id, iniciativa_id, o_que, quem, quem_usuario_id, status, data_fim)
                            VALUES (?, ?, ?, ?, ?, 'NAO_INICIADO', '2027-03-31')", [$projId, $iniId, $o, $quem, $u]);
    };
    $acao("Ação com usuário {$marca}", 'Administrador', $adminId);
    $acao("Ação com nome digitado {$marca}", 'Fulano Sem Cadastro', null);
    $acao("Ação vazia {$marca}", null, null);

    $admin('POST', '/api/login', ['email' => 'admin@coperdia.com.br', 'senha' => 'trocar123']);
    [$cod, $html] = $admin('GET', '/api/relatorio/acoes-sem-responsavel');
    $esperado = (int)Database::um('SELECT COUNT(*) AS n FROM desdobramento d LEFT JOIN usuario u ON u.id = d.quem_usuario_id WHERE u.id IS NULL')['n'];
    prova('o ADMIN abre a lista (200, HTML) com o total do critério do relatório',
        $cod === 200 && str_contains($html, "Ações sem responsável — {$esperado}<"), "{$cod} / esperado {$esperado}");
    prova('a ação com nome DIGITADO e sem usuário entra, com o nome digitado',
        str_contains($html, "Ação com nome digitado {$marca}") && str_contains($html, 'Fulano Sem Cadastro'));
    prova('a ação vazia entra, marcada "— vazio —"', str_contains($html, "Ação vazia {$marca}") && str_contains($html, '— vazio —'));
    prova('a ação com usuário ligado NÃO entra', !str_contains($html, "Ação com usuário {$marca}"));
    prova('traz o negócio, o projeto e a frente',
        str_contains($html, htmlspecialchars("{$plan['cod_negocio']} - {$plan['nome']}", ENT_QUOTES, 'UTF-8'))
        && str_contains($html, "Projeto {$marca}") && str_contains($html, "Frente {$marca}"));

    Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES ('Prova sem responsável', ?, ?, 'GESTOR', 1)",
        [$email, password_hash('prova123', PASSWORD_DEFAULT)]);
    $uid = (int)Database::um('SELECT id FROM usuario WHERE email = ?', [$email])['id'];
    $g = $sessao();
    $g('POST', '/api/login', ['email' => $email, 'senha' => 'prova123']);
    [$cod, $txt] = $g('GET', '/api/relatorio/acoes-sem-responsavel');
    prova('quem não é ADMIN recebe 403 e não vê a lista', $cod === 403 && !str_contains($txt, $marca), (string)$cod);
    $an = $sessao();
    [$cod] = $an('GET', '/api/relatorio/acoes-sem-responsavel');
    prova('sem login, 401', $cod === 401, (string)$cod);
    prova('só leitura: nenhuma ação mudou', (int)Database::um('SELECT COUNT(*) AS n FROM desdobramento')['n'] === $antesAcoes + 3
        && (int)Database::um("SELECT COUNT(*) AS n FROM desdobramento WHERE projeto_id = ? AND quem_usuario_id IS NULL", [$projId])['n'] === 2);
} finally {
    if ($projId) {
        Database::executar('DELETE FROM projeto WHERE id = ?', [$projId]);
    }
    if ($uid) {
        Database::executar('DELETE FROM usuario WHERE id = ?', [$uid]);
    }
}

echo "\n" . count($bad) . " falha(s), {$ok} verde(s).\n";
exit($bad ? 1 : 0);
