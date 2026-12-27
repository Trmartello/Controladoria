<?php

/**
 * Provas da REVISÃO DE META COM APROVAÇÃO (tema 14c — cliente, 2026-12-27; prévia em docs/propostas/2026-12-bsc-ficha-e-desvio/).
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/revisao_meta.php
 *
 * Bate na aplicação em APP_URL (padrão http://127.0.0.1:8099); sem ela de pé, é pulada. Monta um indicador no Corporativo e
 * dois usuários, e apaga tudo no fim.
 *
 * O que mais pesa: meta vazia continua livre; meta preenchida não muda sem justificativa nem, para quem não é administrador,
 * sem aprovação — e aprovar UM mês não esconde os outros onze.
 */

$GLOBALS['config'] = require __DIR__ . '/../config/config.php';
require_once __DIR__ . '/../app/Core/Database.php';

use App\Core\Database;

$ok = 0;
$bad = [];
function prova(string $nome, bool $cond, string $extra = ''): void
{
    global $ok, $bad;
    $linha = $nome . ($extra !== '' ? " — {$extra}" : '');
    if ($cond) {
        $ok++;
    } else {
        $bad[] = $linha;
    }
    echo ($cond ? '  ✓ ' : '  ✗ ') . $linha . "\n";
}

const MARCA = '[prova revisão]';

function limparCenario(): void
{
    Database::executar('DELETE FROM indicador WHERE nome LIKE ?', [MARCA . '%']);
    Database::executar("DELETE FROM usuario WHERE email LIKE 'prova.revisao.%@teste.local'");
}

$base = getenv('APP_URL') ?: 'http://127.0.0.1:8099';
$sessao = static function () use ($base): callable {
    $jar = tempnam(sys_get_temp_dir(), 'rvm');
    $csrf = '';
    return static function (string $metodo, string $caminho, ?array $corpo = null) use ($jar, $base, &$csrf): array {
        $c = curl_init($base . $caminho);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $jar, CURLOPT_COOKIEFILE => $jar,
            CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_TIMEOUT => 60,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', "X-CSRF-Token: {$csrf}"]]);
        if ($corpo !== null) {
            curl_setopt($c, CURLOPT_POSTFIELDS, json_encode($corpo));
        }
        $r = (string)curl_exec($c);
        $codigo = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        curl_close($c);
        $j = json_decode($r, true);
        if (preg_match('/name="csrf" content="([^"]*)"/', $r, $m)) {
            $csrf = $m[1];
        }
        return [$codigo, is_array($j) ? ($j['dados'] ?? $j) : null, $r];
    };
};
$admin = $sessao();
if ($admin('GET', '/login')[2] === '') {
    echo "  ⏭  pulada: a aplicação não responde em {$base}.\n";
    exit(0);
}

limparCenario();
$fotoTudo = static function (): array {
    $f = [];
    foreach (['indicador', 'indicador_valor', 'meta_revisao', 'meta_revisao_item', 'usuario'] as $t) {
        $f[$t] = (int)Database::um("SELECT COUNT(*) AS n FROM {$t}")['n'];
    }
    return $f;
};
$antesTudo = $fotoTudo();

try {
    $admin('POST', '/api/login', ['email' => 'admin@coperdia.com.br', 'senha' => 'trocar123']);
    $admin('GET', '/');
    $planId = (int)Database::um("SELECT id FROM planejamento WHERE escopo = 'CORPORATIVO' ORDER BY id LIMIT 1")['id'];
    $entrar = static function (string $quem, string $perfil) use ($sessao): callable {
        $email = "prova.revisao.{$quem}." . getmypid() . '@teste.local';
        Database::executar('INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES (?, ?, ?, ?, 1)',
            ["Prova {$quem}", $email, password_hash('prova123', PASSWORD_DEFAULT), $perfil]);
        $s = $sessao();
        $s('POST', '/api/login', ['email' => $email, 'senha' => 'prova123']);
        $s('GET', '/');
        return $s;
    };
    $editor = $entrar('editor', 'CONTROLADORIA');
    $outro = $entrar('outro', 'CONTROLADORIA');
    $exec = (int)$admin('GET', "/api/indicadores?planejamento_id={$planId}")[1]['ano_execucao'];
    $a1 = $exec + 1;
    $a2 = $exec + 2;
    $ind = (int)$admin('POST', '/api/indicadores', ['planejamento_id' => $planId, 'nome' => MARCA . ' margem', 'unidade' => 'R$ mil',
        'agregacao' => 'SOMA', 'sentido' => 'MAIOR_MELHOR', 'metrica_ancora' => 0, 'horizonte_id' => '', 'cascatas' => []])[1]['id'];

    $gravar = static fn (callable $q, array $valores, int $mes = 0, string $porque = '', string $tipo = 'META'): array =>
        $q('POST', "/api/indicadores/{$ind}/valores", ['planejamento_id' => $planId, 'tipo' => $tipo, 'mes' => $mes,
            'valores' => $valores, 'justificativa' => $porque]);
    $tela = static fn (callable $q): array => $q('GET', "/api/indicadores?planejamento_id={$planId}")[1];
    $meta = static function (int $ano, ?int $mes = null) use ($tela, $admin, $ind): ?float {
        foreach ($tela($admin)['indicadores'] as $i) {
            if ((int)$i['id'] === $ind) {
                foreach ($i['metas'] as $m) {
                    if ((int)$m['ano'] === $ano) {
                        $v = $mes === null ? $m['valor'] : (((array)$m['meses'])[$mes] ?? null);
                        return $v === null ? null : (float)$v;
                    }
                }
            }
        }
        return null;
    };
    $pend = static fn (callable $q): array => array_values(array_filter($tela($q)['revisoes'], static fn ($r) => $r['indicador_id'] === $ind));
    $decidir = static fn (callable $q, int $id, string $acao, string $motivo = ''): array =>
        $q('POST', "/api/revisoes-meta/{$id}", ['planejamento_id' => $planId, 'acao' => $acao, 'motivo' => $motivo]);

    // ---- Vazia: livre
    [$c, $r] = $gravar($editor, [$a1 => 19, $a2 => 20]);
    prova('meta vazia é preenchida na hora por quem edita, sem justificativa', $c === 200 && $r['revisao'] === null && $meta($a1) === 19.0 && $meta($a2) === 20.0);
    foreach ([1 => 100, 2 => 110, 3 => 120] as $mes => $v) {
        $gravar($editor, [$exec => $v], $mes);
    }
    prova('mês vazio do ano em execução também', $meta($exec, 1) === 100.0 && $meta($exec) === 330.0, (string)$meta($exec));
    prova('nada disso vira pedido', $pend($admin) === []);

    // ---- Preenchida: pedido
    [$c, , $cru] = $gravar($editor, [$a1 => 18]);
    prova('mudar meta preenchida sem justificativa é recusado, e a meta não muda', $c === 422 && str_contains($cru, 'motivo') && $meta($a1) === 19.0, (string)$c);
    [$c, $r] = $gravar($editor, [$a1 => 19]);
    prova('regravar o mesmo valor não vira pedido', $c === 200 && $r['revisao'] === null && $pend($admin) === []);
    [$c, $r] = $gravar($editor, [$a1 => 18, $a2 => 19], 0, 'Mudança no mix');
    $p = $pend($admin);
    prova('com justificativa vira um pedido só, com os dois anos', $c === 200 && $r['revisao'] === 'PENDENTE' && count($p) === 1
        && array_column($p[0]['itens'], 'anterior') == [19, 20] && array_column($p[0]['itens'], 'novo') == [18, 19]
        && $p[0]['justificativa'] === 'Mudança no mix' && $p[0]['pedido_por_nome'] === 'Prova editor', json_encode($p, JSON_UNESCAPED_UNICODE));
    prova('até a decisão, a meta vigente continua valendo', $meta($a1) === 19.0 && $meta($a2) === 20.0);
    $id = $p[0]['id'];
    [$c] = $gravar($outro, [$a1 => 17], 0, 'Outro motivo');
    [$c2] = $gravar($admin, [$a1 => 17], 0, 'Outro motivo');
    prova('célula com pedido à espera não recebe outro, nem do administrador', $c === 409 && $c2 === 409 && $meta($a1) === 19.0, "{$c}/{$c2}");

    // ---- Quem decide
    prova('quem não é administrador não aprova nem recusa', $decidir($editor, $id, 'APROVAR')[0] === 403 && $decidir($outro, $id, 'RECUSAR')[0] === 403 && $meta($a1) === 19.0);
    prova('só quem pediu cancela', $decidir($outro, $id, 'CANCELAR')[0] === 403 && count($pend($admin)) === 1);
    prova('administrador aprova, e a meta nova passa a valer', $decidir($admin, $id, 'APROVAR')[0] === 200 && $meta($a1) === 18.0 && $meta($a2) === 19.0 && $pend($admin) === []);
    prova('a versão anterior fica guardada', (float)Database::um(
        "SELECT valor FROM indicador_valor WHERE indicador_id = ? AND ano = ? AND mes = 0 AND tipo = 'META' AND versao_meta = 1", [$ind, $a1])['valor'] === 19.0);
    prova('decidir duas vezes não aplica de novo', $decidir($admin, $id, 'APROVAR')[0] === 409 && $decidir($admin, $id, 'RECUSAR')[0] === 409 && $meta($a1) === 18.0);

    // ---- Um mês
    $gravar($editor, [$exec => 90], 2, 'Safra menor');
    $decidir($admin, $pend($admin)[0]['id'], 'APROVAR');
    prova('aprovar um mês muda só ele: os outros continuam e o ano soma', $meta($exec, 1) === 100.0 && $meta($exec, 2) === 90.0 && $meta($exec, 3) === 120.0 && $meta($exec) === 310.0, (string)$meta($exec));
    $gravar($editor, [$exec => 130], 4);
    prova('preencher outro mês depois da revisão não esconde os demais', $meta($exec) === 440.0, (string)$meta($exec));

    // ---- Recusar e cancelar
    $gravar($editor, [$a1 => 10], 0, 'Tentativa');
    $id = $pend($admin)[0]['id'];
    prova('recusar mantém a meta e guarda o motivo', $decidir($admin, $id, 'RECUSAR', 'Sem base')[0] === 200 && $meta($a1) === 18.0 && $pend($admin) === []);
    $minhas = $tela($editor)['revisoes_recusadas'];
    prova('quem pediu vê a recusa com o motivo; os outros, não', count($minhas) === 1 && $minhas[0]['motivo'] === 'Sem base' && $tela($outro)['revisoes_recusadas'] === []);
    $gravar($editor, [$a1 => 11], 0, 'Engano');
    prova('quem pediu cancela o próprio pedido', $decidir($editor, $pend($admin)[0]['id'], 'CANCELAR')[0] === 200 && $pend($admin) === [] && $meta($a1) === 18.0);

    // ---- Administrador
    [$c] = $gravar($admin, [$a1 => 21]);
    prova('do administrador a justificativa também é exigida', $c === 422 && $meta($a1) === 18.0, (string)$c);
    [$c, $r] = $gravar($admin, [$a1 => 21], 0, 'Decisão da diretoria');
    prova('e, com ela, a meta vale na hora', $c === 200 && $r['revisao'] === 'APROVADA' && $meta($a1) === 21.0 && $pend($admin) === []);

    // ---- Apagar
    [$c] = $gravar($editor, [$a2 => null]);
    prova('apagar meta preenchida também exige justificativa', $c === 422 && $meta($a2) === 19.0, (string)$c);
    $gravar($editor, [$a2 => null], 0, 'Indicador sai em ' . $a2);
    prova('e espera a aprovação', $meta($a2) === 19.0 && $pend($admin)[0]['itens'][0]['novo'] === null);
    $decidir($admin, $pend($admin)[0]['id'], 'APROVAR');
    prova('aprovada, a meta fica vazia e a versão antiga não reaparece', $meta($a2) === null, var_export($meta($a2), true));
    $gravar($admin, [$exec => null], 3, 'Mês sem meta');
    prova('apagar um mês não leva os outros', $meta($exec, 3) === null && $meta($exec, 1) === 100.0 && $meta($exec) === 320.0, (string)$meta($exec));

    // ---- O que não muda
    $gravar($editor, [$exec => 50], 1, '', 'REAL');
    [$c, $r] = $gravar($editor, [$exec => 60], 1, '', 'REAL');
    prova('corrigir o realizado continua livre', $c === 200 && $r['revisao'] === null
        && (float)Database::um("SELECT valor FROM indicador_valor WHERE indicador_id = ? AND ano = ? AND mes = 1 AND tipo = 'REAL'", [$ind, $exec])['valor'] === 60.0);
    [$c] = $gravar($editor, [$a2 => 5, $a1 => 'abc']);
    prova('valor inválido não grava nada do pedido', $c === 400 && $meta($a2) === null, (string)$c);
    $h = $editor('GET', "/api/indicadores/{$ind}/revisoes?planejamento_id={$planId}")[1]['historico'];
    prova('o histórico guarda tudo, com quem pediu e quem decidiu', count($h) === 7
        && array_count_values(array_column($h, 'situacao')) == ['APROVADA' => 5, 'CANCELADA' => 1, 'RECUSADA' => 1], json_encode(array_column($h, 'situacao')));
    $admin('POST', "/api/indicadores/{$ind}/excluir", ['planejamento_id' => $planId]);
    prova('excluir o indicador leva os pedidos dele', (int)Database::um('SELECT COUNT(*) AS n FROM meta_revisao WHERE indicador_id = ?', [$ind])['n'] === 0);
} finally {
    limparCenario();
}
prova('nada sobra no banco', $fotoTudo() === $antesTudo, json_encode($fotoTudo()));

echo "\n{$ok} ✓ / " . count($bad) . " ✗\n";
exit($bad ? 1 : 0);
