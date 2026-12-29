<?php

/**
 * Provas da planilha com TODOS os planos de ação (cliente, 2026-12-29: "Liste para mim todos os planos de ação de cada
 * negócio em uma planilha de Excel").
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/planos_de_acao_excel.php
 *
 * Bate na aplicação em APP_URL (padrão http://127.0.0.1:8099); sem ela de pé, é pulada. Cria projetos de prova e apaga tudo.
 */

$GLOBALS['config'] = require __DIR__ . '/../config/config.php';
require_once __DIR__ . '/../app/Core/Database.php';

use App\Core\Database;

$ok = 0;
$bad = [];
function prova(string $nome, bool $cond, string $extra = ''): void
{
    global $ok, $bad;
    $linha = $nome . ($extra ? " — {$extra}" : '');
    $cond ? $ok++ : $bad[] = $linha;
    echo ($cond ? '  ✓ ' : '  ✗ ') . $linha . "\n";
}

$base = getenv('APP_URL') ?: 'http://127.0.0.1:8099';
$sessao = static function () use ($base): callable {
    $jar = tempnam(sys_get_temp_dir(), 'pa');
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
/** Lê o .xlsx: nome da aba → linhas (coluna A = 0) com o valor cru. */
$ler = static function (string $bin): array {
    $arq = tempnam(sys_get_temp_dir(), 'xl');
    file_put_contents($arq, $bin);
    $z = new ZipArchive();
    if ($z->open($arq, ZipArchive::CHECKCONS) !== true) {
        return [];
    }
    $abas = [];
    foreach (simplexml_load_string($z->getFromName('xl/workbook.xml'))->sheets->sheet as $s) {
        $xml = simplexml_load_string($z->getFromName('xl/worksheets/sheet' . $s['sheetId'] . '.xml'));
        $linhas = [];
        foreach ($xml->sheetData->row as $r) {
            $cel = [];
            foreach ($r->c as $c) {
                $cel[] = isset($c->is) ? (string)$c->is->t : (string)$c->v;
            }
            $linhas[] = $cel;
        }
        $abas[(string)$s['name']] = $linhas;
    }
    unlink($arq);
    return $abas;
};

$admin = $sessao();
if ($admin('GET', '/login')[1] === '') {
    echo "  ⏭  pulada: a aplicação não responde em {$base}.\n";
    exit(0);
}
$rota = '/api/relatorio/planos-de-acao';
$marca = 'PROVA-XLSX-' . getmypid();
$email = 'prova.xlsx.' . getmypid() . '@teste.local';
$plan = Database::um("SELECT pl.id, n.id AS negocio, CONCAT(n.cod_negocio, ' - ', n.nome) AS nome FROM planejamento pl
                        JOIN negocio n ON n.id = pl.negocio_id WHERE pl.escopo = 'NEGOCIO' ORDER BY pl.id LIMIT 1");
$adminId = (int)Database::um("SELECT id FROM usuario WHERE email = 'admin@coperdia.com.br'")['id'];
$retrato = static fn() => md5(json_encode(Database::todos('SELECT id, o_que, quem, quem_usuario_id, data_fim, progresso, quanto FROM desdobramento ORDER BY id')));
try {
    prova('sem entrar, a rota recusa', $admin('GET', $rota)[0] === 401);
    Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil) VALUES ('Prova planilha', ?, ?, 'GESTOR')",
        [$email, password_hash('senha-de-prova-1', PASSWORD_DEFAULT)]);
    $gestor = $sessao();
    $gestor('POST', '/api/login', ['email' => $email, 'senha' => 'senha-de-prova-1']);
    prova('quem não é administrador recebe 403', $gestor('GET', $rota)[0] === 403);

    $novo = static function (string $titulo) use ($plan, $marca): int {
        Database::executar("INSERT INTO projeto (planejamento_id, tipo, ano, titulo) VALUES (?, 'OPERACIONAL', 2027, ?)", [$plan['id'], "{$titulo} {$marca}"]);
        return (int)Database::um('SELECT id FROM projeto WHERE titulo = ?', ["{$titulo} {$marca}"])['id'];
    };
    $p1 = $novo('Projeto cheio');
    $novo('Projeto vazio');
    foreach (['Frente com ações', 'Frente vazia'] as $f) {
        Database::executar('INSERT INTO iniciativa (projeto_id, titulo) VALUES (?, ?)', [$p1, "{$f} {$marca}"]);
    }
    $fr = (int)Database::um('SELECT id FROM iniciativa WHERE projeto_id = ? ORDER BY id LIMIT 1', [$p1])['id'];
    $acao = static fn(array $c) => Database::executar('INSERT INTO desdobramento (projeto_id, ' . implode(', ', array_keys($c)) . ') VALUES (?'
        . str_repeat(', ?', count($c)) . ')', [$p1, ...array_values($c)]);
    $acao(['iniciativa_id' => $fr, 'o_que' => "=1+1 & <b>\"x\"</b> \x0B {$marca} A", 'por_que' => "linha 1\nlinha 2", 'quem' => 'Administrador',
        'quem_usuario_id' => $adminId, 'quanto' => 1234.5, 'data_inicio' => '2027-01-15', 'data_fim' => '2027-03-31', 'progresso' => 40, 'status' => 'EM_ANDAMENTO',
        'recorrencia' => 'SEMANAL', 'recorrencia_dias' => '1,4']);
    $acao(['iniciativa_id' => $fr, 'o_que' => "{$marca} B vencida", 'quem' => 'Fulano Sem Cadastro', 'data_fim' => '2025-01-10', 'recorrencia' => 'DATAS']);
    $acao(['o_que' => "{$marca} C sem frente, cancelada", 'status' => 'CANCELADO', 'progresso' => 70]);
    $b = (int)Database::um('SELECT id FROM desdobramento WHERE o_que = ?', ["{$marca} B vencida"])['id'];
    foreach ([['2025-01-02', '2025-01-05'], [null, '2025-01-10']] as $per) {
        Database::executar('INSERT INTO desdobramento_periodo (desdobramento_id, data_inicio, data_fim) VALUES (?, ?, ?)', [$b, ...$per]);
    }
    $antes = $retrato();

    $admin('POST', '/api/login', ['email' => 'admin@coperdia.com.br', 'senha' => getenv('ADMIN_SENHA') ?: 'trocar123']);
    [$cod, $bin] = $admin('GET', $rota);
    $abas = $ler($bin);
    prova('o administrador baixa um .xlsx íntegro', $cod === 200 && str_starts_with($bin, "PK\x03\x04") && $abas !== [], "{$cod}, " . strlen($bin) . ' bytes');
    $nomes = array_keys($abas);
    prova('as duas primeiras abas são o Resumo e Todas as ações, e o negócio tem a dele',
        array_slice($nomes, 0, 2) === ['Resumo', 'Todas as ações'] && isset($abas[$plan['nome']]), implode(' | ', $nomes));

    $todas = array_slice($abas['Todas as ações'], 2);
    $col = array_flip($abas['Todas as ações'][1]);
    $minhas = array_values(array_filter($todas, static fn($l) => str_contains(implode('|', $l), $marca)));
    $de = static fn(string $t) => array_values(array_filter($minhas, static fn($l) => str_contains(implode('|', $l), $t)))[0] ?? [];
    prova('três ações, a frente vazia e o projeto vazio: cinco linhas', count($minhas) === 5, (string)count($minhas));
    $a = $de("{$marca} A");
    prova('texto digitado sai como foi digitado, sem virar fórmula nem quebrar o arquivo',
        $a[$col['Ação (o quê)']] === "=1+1 & <b>\"x\"</b>  {$marca} A" && $a[$col['Por quê']] === "linha 1\nlinha 2", $a[$col['Ação (o quê)']]);
    prova('datas e valores saem como data e número do Excel', $a[$col['Início']] === '46402' && $a[$col['Prazo']] === '46477'
        && (float)$a[$col['Quanto (R$)']] === 1234.5 && $a[$col['Progresso']] === '40', "{$a[$col['Início']]} {$a[$col['Prazo']]} {$a[$col['Quanto (R$)']]}");
    prova('a repetição sai por extenso', $a[$col['Repetição']] === 'Toda segunda, quinta', $a[$col['Repetição']]);
    $v = $de('B vencida');
    prova('ação vencida aparece Atrasada, como na tela, e as datas avulsas saem listadas', $v[$col['Situação da ação']] === 'Atrasada'
        && $v[$col['Repetição']] === "02/01/2025 a 05/01/2025\n10/01/2025", $v[$col['Situação da ação']] . ' / ' . $v[$col['Repetição']]);
    $c = $de('C sem frente');
    prova('ação sem frente e cancelada entra, sem progresso', $c[$col['Frente']] === '' && $c[$col['Situação da ação']] === 'Cancelada' && $c[$col['Progresso']] === '');
    prova('quem responde: o usuário ligado; em branco, "Sem responsável"',
        $a[$col['Quem responde']] === Database::um('SELECT nome FROM usuario WHERE id = ?', [$adminId])['nome'] && $c[$col['Quem responde']] === 'Sem responsável');

    $n = (int)Database::um('SELECT COUNT(*) AS n FROM desdobramento')['n'];
    $np = (int)Database::um('SELECT COUNT(*) AS n FROM projeto')['n'];
    $resumo = array_slice($abas['Resumo'], 2);
    $total = array_pop($resumo);
    prova('nenhuma ação e nenhum projeto fica de fora', count(array_filter($todas, static fn($l) => $l[$col['Ação (o quê)']] !== '')) === $n
        && (int)$total[3] === $n && (int)$total[1] === $np, "{$n} ações, {$np} projetos");
    $soma = static fn(int $i): int => array_sum(array_map(static fn($l) => (int)$l[$i], $resumo));
    prova('o Resumo fecha: soma dos negócios = total, e as situações somam as ações', $soma(1) === (int)$total[1] && $soma(2) === (int)$total[2] && $soma(3) === $n
        && array_sum(array_map('intval', array_slice($total, 4, 7))) === $n);
    $faltam = array_diff(array_column(Database::todos("SELECT CONCAT(cod_negocio, ' - ', nome) AS n FROM negocio WHERE ativo = 1"), 'n'), array_column($resumo, 0));
    prova('todo negócio ativo está no Resumo, mesmo sem plano', $faltam === [], implode(', ', $faltam));
    $porAba = 0;
    foreach (array_slice($abas, 2) as $linhas) {
        $porAba += count($linhas) - 2;
    }
    prova('as abas dos negócios somam a lista completa', $porAba === count($todas), "{$porAba} = " . count($todas));
    prova('baixar não muda nada do que foi lançado', $retrato() === $antes);
} finally {
    foreach (Database::todos('SELECT id FROM projeto WHERE titulo LIKE ?', ["%{$marca}"]) as $p) {
        Database::executar('DELETE FROM desdobramento WHERE projeto_id = ?', [$p['id']]);
        Database::executar('DELETE FROM iniciativa WHERE projeto_id = ?', [$p['id']]);
        Database::executar('DELETE FROM projeto WHERE id = ?', [$p['id']]);
    }
    Database::executar('DELETE FROM usuario WHERE email = ?', [$email]);
}
echo "\n{$ok} passaram" . ($bad ? ', ' . count($bad) . " FALHARAM:\n  " . implode("\n  ", $bad) : '') . "\n";
exit($bad ? 1 : 0);
