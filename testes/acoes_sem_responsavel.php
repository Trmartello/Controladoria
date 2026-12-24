<?php

/**
 * Provas da lista de AÇÕES SEM RESPONSÁVEL (cliente, 2026-12-04: "quais são as ações que totalizam 29
 * sem a definição de responsável? quais negócios e projetos?"; "traga aqui no chat").
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/acoes_sem_responsavel.php
 *
 * Bate na aplicação em APP_URL (padrão http://127.0.0.1:8099); sem ela de pé, é pulada. Cria um projeto
 * de prova com quatro ações (com usuário, com nome digitado, vazia e concluída) e um gestor de prova, e apaga tudo.
 */

$GLOBALS['config'] = require __DIR__ . '/../config/config.php';
require_once __DIR__ . '/../app/Core/Database.php';
require_once __DIR__ . '/../app/Core/Email.php';
require_once __DIR__ . '/../app/Services/Avisos.php';
require_once __DIR__ . '/../app/Services/Acompanhamento.php';

use App\Core\Database;
use App\Services\Avisos;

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
    $acao("Ação <b>concluída</b> {$marca}", null, null);
    Database::executar("UPDATE desdobramento SET status = 'CONCLUIDO' WHERE projeto_id = ? AND o_que LIKE '%conclu%'", [$projId]);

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
    prova('só leitura: nenhuma ação mudou', (int)Database::um('SELECT COUNT(*) AS n FROM desdobramento')['n'] === $antesAcoes + 4
        && (int)Database::um("SELECT COUNT(*) AS n FROM desdobramento WHERE projeto_id = ? AND quem_usuario_id IS NULL", [$projId])['n'] === 3);

    // ---- O e-mail do relatório traz a LISTA (cliente, 2026-12-23) ----
    $carteira = new ReflectionMethod(Avisos::class, 'carteira');
    $carteira->setAccessible(true);
    $linha = array_values(array_filter($carteira->invoke(null, date('Y-m-d')), static fn($c) => $c['nome'] === '— sem responsável —'))[0];
    $sem = static fn(bool $so) => array_values(array_filter(Avisos::acoesSemUsuario($so), static fn($a) => !$a['gestores']));
    $abertas = $sem(true);
    prova('a lista do e-mail tem tantas ações quantas o relatório conta como abertas sem responsável',
        count($abertas) === (int)$linha['abertas'], count($abertas) . ' × ' . $linha['abertas']);
    prova('e a página, tantas quantas o total', count($sem(false)) === (int)$linha['total']);
    $corpo = new ReflectionMethod(Avisos::class, 'corpoRelatorio');
    $corpo->setAccessible(true);
    $email1 = static fn(array $a): string => $corpo->invoke(null, 'Fulana', [], [], date('Y-m-d'), $a);
    $GLOBALS['config']['app_url'] = 'https://exemplo.local';
    $minhas = array_values(array_filter($abertas, static fn($a) => str_contains($a['acao'], $marca)));
    $m = $email1($minhas);
    prova('o e-mail lista as duas abertas, com negócio, projeto, frente e prazo; a concluída fica fora',
        str_contains($m, 'Ações sem responsável (2 abertas)') && str_contains($m, "Projeto {$marca} · Frente {$marca}")
        && str_contains($m, htmlspecialchars($plan['nome'], ENT_QUOTES, 'UTF-8') . ' (2)')
        && str_contains($m, '31/03/2027') && !str_contains($m, 'concluída&lt;'));
    prova('diz o motivo de cada uma', str_contains($m, 'Fulano Sem Cadastro</strong>') && str_contains($m, 'não é usuário, e o negócio não tem gestor cadastrado')
        && str_contains($m, '“Quem?” em branco'));
    prova('e leva à ação', str_contains($m, 'href="https://exemplo.local/?acao=' . $minhas[0]['id'] . '"'));
    $hostil = $minhas[0];
    $hostil['acao'] = '<script>x</script>';
    prova('o texto da ação sai escapado', !str_contains($email1([$hostil]), '<script>'));
    prova('sem ação órfã, o bloco não aparece', !str_contains($email1([]), 'Ações sem responsável'));
    $muitas = $email1(array_fill(0, 200, $minhas[0]));
    prova('lista enorme para no teto, diz quantas faltam e cabe no e-mail (< 100 KB)',
        substr_count($muitas, 'Abrir ação') === 80 && str_contains($muitas, 'E mais 120.') && strlen($muitas) < 100000, strlen($muitas) . ' bytes');

    // ---- A REGRA DO GESTOR (cliente, 2026-12-24): nome digitado que não é usuário → quem responde é o gestor do negócio ----
    $negId = (int)Database::um('SELECT negocio_id FROM planejamento WHERE id = ?', [$plan['id']])['negocio_id'];
    $gestorAntes = Database::um('SELECT gestor_id FROM negocio WHERE id = ?', [$negId])['gestor_id'];
    $retrato = static fn() => Database::todos('SELECT id, quem, quem_usuario_id FROM desdobramento ORDER BY id');
    $acoesAntes = $retrato();
    $totalDe = static fn(array $c): int => array_sum(array_column($c, 'total'));
    $linhaDe = static fn(array $c, string $nome) => array_values(array_filter($c, static fn($x) => $x['nome'] === $nome))[0] ?? null;
    $cartAntes = $carteira->invoke(null, date('Y-m-d'));
    $acomp = new ReflectionMethod(\App\Services\Acompanhamento::class, 'acoes');
    $acomp->setAccessible(true);
    $semDonoTela = static fn(): int => array_sum(array_column(array_filter($acomp->invoke(null, (int)$plan['id'])['sem_dono'],
        static fn($l) => $l['projeto_id'] === $projId), 'n'));
    $telaAntes = $semDonoTela();
    Database::executar('INSERT INTO usuario_negocio (usuario_id, negocio_id) VALUES (?, ?)', [$uid, $negId]);
    $uid2 = 0;
    try {
        $minhasCom = static fn() => array_values(array_filter(Avisos::acoesSemUsuario(true), static fn($a) => str_contains($a['acao'], $marca)));
        $por = array_column($minhasCom(), 'gestores', 'quem_digitado');
        prova('com gestor ligado ao negócio, a de nome digitado passa a ser dele; a de "Quem?" em branco segue sem responsável',
            $por['Fulano Sem Cadastro'] === ['Prova sem responsável'] && $por[''] === [], json_encode($por, JSON_UNESCAPED_UNICODE));
        prova('no Acompanhamento, a pauta «ação sem responsável» segue a mesma regra', $telaAntes === 2 && $semDonoTela() === 1, "{$telaAntes} → {$semDonoTela()}");
        $cart = $carteira->invoke(null, date('Y-m-d'));
        $g1 = $linhaDe($cart, 'Prova sem responsável');
        $noNegocio = count(array_filter(Avisos::acoesSemUsuario(true), static fn($a) => (int)$a['negocio_id'] === $negId && $a['quem_digitado'] !== null));
        prova('no relatório elas somam na linha do gestor, saem do «sem responsável», e o total de ações não muda',
            $g1 && $g1['cobra'] === $noNegocio && $g1['abertas'] === $noNegocio && $noNegocio >= 1 && $totalDe($cart) === $totalDe($cartAntes)
            && (int)$linhaDe($cart, '— sem responsável —')['abertas'] === (int)$linha['abertas'] - $noNegocio, json_encode($g1, JSON_UNESCAPED_UNICODE));
        $m = $corpo->invoke(null, 'Fulana', [], $cart, date('Y-m-d'), $minhasCom());
        prova('o e-mail do relatório resume as cobradas pelo gestor (negócio, gestor, quem executa) e só lista a em branco',
            str_contains($m, 'Cobradas pelo gestor do negócio (1 aberta)') && str_contains($m, 'Ações sem responsável (1 aberta)')
            && str_contains($m, "inclui {$noNegocio} que cobra como gestor") && !str_contains($m, "Ação com nome digitado {$marca}"));
        $doNeg = new ReflectionMethod(Avisos::class, 'acoesDoNegocio');
        $doNeg->setAccessible(true);
        $dele = array_values(array_filter($doNeg->invoke(null, $uid, '2027-12-31'), static fn($a) => str_contains($a['o_que'], $marca)));
        $aviso = new ReflectionMethod(Avisos::class, 'corpo');
        $aviso->setAccessible(true);
        $av = $aviso->invoke(null, 'DIARIO', 'Gestor', [], '2027-12-31', $dele);
        prova('o aviso do gestor diz quem executa e que a cobrança é com ele; a em branco pede para definir',
            count($dele) === 3 && str_contains($av, 'Executa: Fulano Sem Cadastro') && str_contains($av, 'a cobrança é do gestor do negócio')
            && substr_count($av, 'Sem responsável: defina quem executa') === 1, (string)count($dele));
        [, $html] = $admin('GET', '/api/relatorio/acoes-sem-responsavel');
        [$cima, $baixo] = explode('Cobradas pelo gestor do negócio — ', $html . 'Cobradas pelo gestor do negócio — ');
        prova('a página separa as duas listas, com o nome do gestor', str_contains($baixo, 'Fulano Sem Cadastro') && str_contains($baixo, 'Prova sem responsável')
            && !str_contains($cima, 'Fulano Sem Cadastro') && str_contains($cima, "Ação vazia {$marca}"));

        // Dois gestores: nenhuma ação contada em dobro. Um escolhido na tela de Negócios vale sozinho.
        Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES ('Prova segundo gestor', ?, 'x', 'GESTOR', 1)", ['2' . $email]);
        $uid2 = (int)Database::um('SELECT id FROM usuario WHERE email = ?', ['2' . $email])['id'];
        Database::executar('INSERT INTO usuario_negocio (usuario_id, negocio_id) VALUES (?, ?)', [$uid2, $negId]);
        $cart = $carteira->invoke(null, date('Y-m-d'));
        $dois = $linhaDe($cart, "Gestores de {$plan['cod_negocio']} - {$plan['nome']}: Prova segundo gestor, Prova sem responsável");
        prova('com dois gestores, uma linha do negócio com os dois nomes, sem contar em dobro',
            $dois && $dois['cobra'] === $noNegocio && $totalDe($cart) === $totalDe($cartAntes));
        Database::executar('UPDATE negocio SET gestor_id = ? WHERE id = ?', [$uid2, $negId]);
        prova('o gestor escolhido na tela de Negócios vale sozinho', (Avisos::gestoresPorNegocio()[$negId] ?? []) === [$uid2 => 'Prova segundo gestor']);
        Database::executar('UPDATE usuario SET ativo = 0 WHERE id = ?', [$uid2]);
        prova('gestor desativado não responde: volta para quem está ligado ao negócio', (Avisos::gestoresPorNegocio()[$negId] ?? []) === [$uid => 'Prova sem responsável']);
        prova('a regra não regrava ação nenhuma', $retrato() === $acoesAntes);
    } finally {
        Database::executar('UPDATE negocio SET gestor_id = ? WHERE id = ?', [$gestorAntes, $negId]);
        Database::executar('DELETE FROM usuario_negocio WHERE negocio_id = ? AND usuario_id IN (?, ?)', [$negId, $uid, $uid2]);
        if ($uid2) {
            Database::executar('DELETE FROM usuario WHERE id = ?', [$uid2]);
        }
    }

    // ---- "Abrir ação": onde a ação mora, com o portão do plano, e o id atravessando o login ----
    $idAcao = (int)$minhas[0]['id'];
    [$cod, $txt] = $admin('GET', "/api/desdobramentos/{$idAcao}/lugar");
    $l = json_decode($txt, true)['dados'] ?? [];
    $pl = Database::um('SELECT ciclo_id, negocio_id FROM planejamento WHERE id = ?', [$plan['id']]);
    prova('a rota diz o ciclo e o negócio da ação', $cod === 200 && $l === ['id' => $idAcao, 'ciclo_id' => (int)$pl['ciclo_id'],
        'negocio_id' => (int)$pl['negocio_id'], 'area_id' => null], $txt);
    prova('gestor sem vínculo com o negócio recebe 403', $g('GET', "/api/desdobramentos/{$idAcao}/lugar")[0] === 403);
    prova('sem login, 401', $an('GET', "/api/desdobramentos/{$idAcao}/lugar")[0] === 401);
    prova('ação que não existe, 404', $admin('GET', '/api/desdobramentos/999999999/lugar')[0] === 404);
    $destino = static function (string $caminho) use ($base): string {
        $c = curl_init($base . $caminho);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HEADER => true]);
        $r = (string)curl_exec($c);
        curl_close($c);
        return preg_match('/^Location: (.*)$/mi', $r, $m) ? trim($m[1]) : '';
    };
    prova('sem sessão, o link passa pelo login sem perder a ação', $destino("/?acao={$idAcao}") === "/login?acao={$idAcao}");
    prova('só dígitos passam para o cabeçalho', $destino('/?acao=1%0d%0aX:1') === '/login' && $destino('/?acao[]=1') === '/login'
        && $destino('/?acao=//mal.com') === '/login' && $destino('/') === '/login');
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
