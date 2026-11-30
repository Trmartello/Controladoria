<?php

/**
 * Provas dos APONTAMENTOS DO DESAFIO (cliente, 2026-11-29: "nem toda oportunidade ou risco é
 * aplicado 100% conforme sugerido […] o Adm deveria poder lançar o quanto do valor apontado
 * deveria ser considerado e também inserir mais apontamentos"; prévias aprovadas).
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/desafio_apontamento.php
 *
 * A célula do Desafio = proposta padrão + Σ(valor apontado × % a considerar); na Receita de
 * Vendas, custos e despesas acompanham; os meses marcados dão o valor (o quanto passam da
 * mediana dos não marcados); só ADMIN, fora do modo apresentação; o Corporativo resume a
 * Copérdia × 2%; o quadro de oportunidades traz a série do gráfico (nov–dez do ano anterior
 * fora do cálculo). E nenhum lançamento de negócio muda. A prova apaga o que gravou.
 */

$GLOBALS['config'] = require __DIR__ . '/../config/config.php';
require_once __DIR__ . '/../app/Core/Database.php';
require_once __DIR__ . '/../app/Services/Projecao.php';
require_once __DIR__ . '/../app/Services/DesafioApontamento.php';

use App\Core\Database;

// O desafio PADRÃO, sem os apontamentos (sugeridos ou não): suspensos e devolvidos no fim.
require __DIR__ . '/apoio/suspender_apontamentos.php';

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
    $jar = tempnam(sys_get_temp_dir(), 'dap');
    return static function (string $metodo, string $caminho, ?array $corpo = null, array $cab = []) use ($jar, $base): string {
        $c = curl_init($base . $caminho);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $jar, CURLOPT_COOKIEFILE => $jar,
            CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_TIMEOUT => 120,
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
$col = static fn (array $tela, string $chave = 'desafio_linhas'): array => array_map('floatval', array_column($tela[$chave] ?? [], 'proposta', 'codigo'));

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
$email = 'prova.apontamento.' . getmypid() . '@teste.local';
$anoPlan = (int)(Database::um('SELECT ano FROM dre_fechamento ORDER BY ano DESC LIMIT 1')['ano'] ?? 0) + 1;
$apontar = static fn (array $corpo) => $j($http('POST', '/api/projecao/desafio-apontamento', $corpo, $cab));
try {
    $http('POST', '/api/configuracoes', ['chave' => 'diagnostico_somente_leitura', 'valor' => 0], $cab);
    Database::executar('DELETE FROM desafio_apontamento WHERE negocio_id = ? AND ano = ?', [$agro, $anoPlan]);
    $t0 = $j($http('GET', "/api/projecao?negocio_id={$agro}"))['dados'] ?? [];
    $d0 = $col($t0);
    $p0 = $col($t0, 'linhas');
    $h85 = $t0['desafio_historico']['8.5'] ?? [];
    prova('a tela do negócio traz os apontamentos (vazio) e o histórico mensal de cada linha',
        array_key_exists('desafio_apontamentos', $t0) && empty($t0['desafio_apontamentos']) && count($h85) >= 24,
        count($h85) . ' pontos');
    prova('o histórico vai de jan de dois anos antes até o corte (2024 e 2025 do Qlik, o ano corrente do sistema)',
        $h85 && $h85[0][0] === $anoPlan - 3 && $h85[0][1] === 1 && end($h85)[0] === $anoPlan - 1,
        json_encode([$h85[0] ?? null, end($h85) ?: null]));

    // ── valor × % considerado ──
    $r1 = $apontar(['negocio_id' => $agro, 'conta' => '8.5', 'titulo' => 'Prova: pessoal', 'valor' => 1000000, 'confianca' => 'MEDIA']);
    $t1 = $r1['dados'] ?? [];
    $d1 = $col($t1);
    $ap = $t1['desafio_apontamentos']['8.5'][0] ?? [];
    prova('confiança Média sem % informado considera 50%: +1.000.000 apontado entra +500.000',
        ($ap['pct'] ?? null) == 50 && abs(($ap['considerado'] ?? 0) - 500000) < 0.01, json_encode($ap));
    prova('o desafio da conta e o resultado líquido do desafio sobem os 500.000; a proposta do negócio não muda',
        abs($d1['8.5'] - $d0['8.5'] - 500000) < 0.01 && abs($d1['18'] - $d0['18'] - 500000) < 0.01 && $col($t1, 'linhas') == $p0,
        json_encode([$d0['8.5'], $d1['8.5'], $d0['18'], $d1['18']]));
    prova('o quadro sabe de onde partiu: visão do desafio com e sem os apontamentos',
        abs(($t1['desafio_visao']['18'] ?? 0) - ($t1['desafio_visao_padrao']['18'] ?? 0) - 500000) < 0.01);
    prova('o cartão do desafio marca "ajustado" com apontamento', !empty($t1['desafio']['desafio']['ajustado']));
    $r2 = $apontar(['acao' => 'editar', 'id' => $ap['id'], 'titulo' => 'Prova: pessoal', 'valor' => 1000000, 'confianca' => 'MEDIA', 'pct' => 100]);
    $d2 = $col($r2['dados'] ?? []);
    prova('o administrador muda o % a considerar: a 100% entra o valor inteiro', abs($d2['8.5'] - $d0['8.5'] - 1000000) < 0.01,
        (string)($d2['8.5'] - $d0['8.5']));

    // ── Receita de Vendas: custos e despesas acompanham ──
    $r3 = $apontar(['negocio_id' => $agro, 'conta' => '1.1', 'titulo' => 'Prova: receita', 'valor' => 10000000, 'confianca' => 'ALTA']);
    $d3 = $col($r3['dados'] ?? []);
    prova('na Receita de Vendas (Alta = 100%) a linha sobe os 10 mi na régua da tela e o custo acompanha',
        abs($d3['1.1'] - $d2['1.1'] - 10000000) < 1 && $d3['4.1'] < $d2['4.1'] && abs($d3['8.5'] - $d2['8.5']) < 0.01,
        json_encode([$d3['1.1'] - $d2['1.1'], $d3['4.1'] - $d2['4.1']]));
    prova('… e o resultado sobe menos que a receita (a margem é a do desafio)', $d3['18'] > $d2['18'] && $d3['18'] - $d2['18'] < 10000000,
        (string)($d3['18'] - $d2['18']));

    // ── meses marcados ──
    $h112 = $t0['desafio_historico']['11.2'] ?? [];
    $marcar = array_map(static fn ($p) => sprintf('%04d-%02d', $p[0], $p[1]), array_slice($h112, -3, 2));
    $fora = [];
    $dentro = 0.0;
    foreach ($h112 as [$a, $m, $v]) {
        if (in_array(sprintf('%04d-%02d', $a, $m), $marcar, true)) {
            $dentro += $v;
        } else {
            $fora[] = $v;
        }
    }
    sort($fora);
    $n = count($fora);
    $med = $n % 2 ? $fora[intdiv($n, 2)] : ($fora[$n / 2 - 1] + $fora[$n / 2]) / 2;
    $esperado = round(-($dentro - count($marcar) * $med), 2);
    $r4 = $apontar(['negocio_id' => $agro, 'conta' => '11.2', 'titulo' => 'Prova: meses', 'meses' => $marcar, 'valor' => 1, 'confianca' => 'ALTA']);
    $ap4 = $r4['dados']['desafio_apontamentos']['11.2'][0] ?? [];
    prova('com meses marcados o valor sai deles, no servidor: o quanto passam da mediana dos não marcados (o valor mandado é ignorado)',
        abs(($ap4['valor'] ?? 0) - $esperado) < 0.02 && ($ap4['meses'] ?? []) === $marcar, json_encode([$ap4['valor'] ?? null, $esperado, $marcar]));

    // ── o considerado em reais (2026-11-30: "o usuário pode redefinir o percentual ou o valor absoluto") ──
    $r5 = $apontar(['negocio_id' => $agro, 'conta' => '8.7', 'titulo' => 'Prova: fixo', 'valor' => 1000000, 'confianca' => 'MEDIA', 'considerado' => 300000]);
    $ap5 = $r5['dados']['desafio_apontamentos']['8.7'][0] ?? [];
    $d5a = $col($r5['dados'] ?? []);
    prova('o considerado digitado em reais manda: 300.000 de 1.000.000 (o % vira referência, 30%)',
        abs(($ap5['considerado'] ?? 0) - 300000) < 0.01 && !empty($ap5['considerado_fixo']) && abs(($ap5['pct_efetivo'] ?? 0) - 30) < 0.01
        && abs($d5a['8.7'] - $col($r4['dados'] ?? [])['8.7'] - 300000) < 0.01, json_encode($ap5));
    $r6 = $apontar(['acao' => 'editar', 'id' => $ap5['id'], 'titulo' => 'Prova: fixo', 'valor' => 1000000, 'confianca' => 'MEDIA', 'pct' => 80, 'considerado' => null]);
    $ap6 = $r6['dados']['desafio_apontamentos']['8.7'][0] ?? [];
    prova('digitar o % de novo (considerado vazio) volta ao valor × %: 80% = 800.000',
        abs(($ap6['considerado'] ?? 0) - 800000) < 0.01 && empty($ap6['considerado_fixo']), json_encode($ap6));
    $apontar(['acao' => 'excluir', 'id' => $ap5['id']]);

    // ── a carga das sugestões ──
    $pdo = Database::conn();
    Database::executar("INSERT INTO negocio_item_avaliacao (negocio_id, ano, conta, decisao, avaliado_em) VALUES (?, ?, 'PROVA:REPETE', 'CONSIDERAR', NOW()),
        (?, ?, 'PROVA:NAO', 'DESCONSIDERAR', NOW())", [$agro, $anoPlan, $agro, $anoPlan]);
    $c81 = (int)Database::um("SELECT id FROM dre_conta WHERE codigo = '8.1'")['id'];
    Database::executar("INSERT INTO negocio_desafio_valor (negocio_id, ano, conta_id, entrada, valor, ajustado_em) VALUES (?, ?, ?, 'VALOR', -1, NOW())",
        [$agro, $anoPlan, $c81]);
    $cod = (string)Database::um('SELECT cod_negocio FROM negocio WHERE id = ?', [$agro])['cod_negocio'];
    $rc = App\Services\DesafioApontamento::carregarSugestoes($pdo, ['ano' => $anoPlan, 'apontamentos' => [
        ['negocio' => $cod, 'conta' => '8.1', 'titulo' => 'Prova: repete', 'justificativa' => 'x', 'valor' => 100, 'confianca' => 'MEDIA', 'avaliacao' => 'PROVA:REPETE'],
        ['negocio' => $cod, 'conta' => '8.1', 'titulo' => 'Prova: não repete', 'justificativa' => 'x', 'valor' => 200, 'confianca' => 'MEDIA', 'avaliacao' => 'PROVA:NAO'],
        ['negocio' => $cod, 'conta' => '8.2', 'titulo' => 'Prova: baixa', 'justificativa' => 'x', 'valor' => 300, 'confianca' => 'BAIXA',
            'serie' => ['pontos' => [[2026, 1, -1.0]], 'destaque' => ['2026-01']]],
        ['negocio' => '999', 'conta' => '8.1', 'titulo' => 'Prova: fora', 'justificativa' => 'x', 'valor' => 1, 'confianca' => 'ALTA'],
    ]]);
    $gravadas = Database::todos("SELECT titulo, confianca, pct_considerar, origem, autor_id, serie FROM desafio_apontamento
        WHERE negocio_id = ? AND ano = ? AND origem = 'SUGESTAO' ORDER BY titulo", [$agro, $anoPlan]);
    prova('a carga das sugestões: "Considerar" do negócio tira a sugestão, "Desconsiderar" a leva a Alta (100%), Baixa = 25%, negócio fora do cadastro é ignorado',
        $rc['gravados'] === 2 && $rc['fora'] === 1 && $rc['altas'] === 1 && $rc['ignorados'] === ['999/8.1']
        && count($gravadas) === 2 && $gravadas[0]['titulo'] === 'Prova: baixa' && (float)$gravadas[0]['pct_considerar'] === 25.0
        && $gravadas[1]['confianca'] === 'ALTA' && (float)$gravadas[1]['pct_considerar'] === 100.0 && $gravadas[0]['autor_id'] === null
        && str_contains((string)$gravadas[0]['serie'], 'destaque'), json_encode([$rc, $gravadas]));
    prova('… e apaga o desafio digitado antes pelos administradores naquele ano (autorizado)',
        $rc['apagados_desafio'] === 1 && !Database::um('SELECT 1 FROM negocio_desafio_valor WHERE ano = ?', [$anoPlan]));
    Database::executar("DELETE FROM negocio_item_avaliacao WHERE conta LIKE 'PROVA:%'");
    Database::executar("DELETE FROM desafio_apontamento WHERE negocio_id = ? AND ano = ? AND origem = 'SUGESTAO'", [$agro, $anoPlan]);
    $desf0 = $digital('negocio_desafio_valor');

    // ── pontos A VERIFICAR COM O NEGÓCIO (2026-11-30) ──
    Database::executar("INSERT INTO desafio_apontamento (negocio_id, ano, conta_id, titulo, justificativa, valor_apontado, confianca, pct_considerar, origem, criado_em)
        VALUES (?, ?, ?, 'PPR de 1,0 salário em vez de 1,5', 'texto da sugestão', 1000, 'ALTA', 100, 'SUGESTAO', NOW())",
        [$agro, $anoPlan, (int)Database::um("SELECT id FROM dre_conta WHERE codigo = '8.5'")['id']]);
    $cargaPontos = ['chave' => 'prova_pontos', 'ano' => $anoPlan,
        'ppr' => ['titulo' => 'Prova: 1 PPR, decisão da empresa', 'prefixo' => 'Decisão (prova). '],
        'pontos' => [
            ['negocio' => $cod, 'conta' => '4.1', 'valor' => 750000.0, 'titulo' => 'Prova: ponto com valor', 'justificativa' => 'x'],
            ['negocio' => $cod, 'conta' => '14.3', 'valor' => 0.0, 'titulo' => 'Prova: rateio a verificar', 'justificativa' => 'x'],
            ['negocio' => '999', 'conta' => '8.1', 'valor' => 0.0, 'titulo' => 'Prova: fora', 'justificativa' => 'x'],
        ]];
    $rp1 = App\Services\DesafioApontamento::carregarPontos($pdo, $cargaPontos);
    $rp2 = App\Services\DesafioApontamento::carregarPontos($pdo, $cargaPontos);
    $pts = Database::todos("SELECT titulo, valor_apontado, confianca, pct_considerar, origem, autor_id, verificar, carga FROM desafio_apontamento
        WHERE ano = ? AND carga = 'prova_pontos' ORDER BY titulo", [$anoPlan]);
    $ppr = Database::um("SELECT titulo, justificativa FROM desafio_apontamento WHERE negocio_id = ? AND ano = ? AND origem = 'SUGESTAO'", [$agro, $anoPlan]);
    prova('a carga dos pontos a verificar: do administrador, sem autor, marcados, a 100%; regravar não duplica; fora do cadastro é ignorado',
        $rp1['gravados'] === 2 && $rp2['gravados'] === 2 && $rp1['ignorados'] === ['999/8.1'] && count($pts) === 2
        && $pts[0]['titulo'] === 'Prova: ponto com valor' && (float)$pts[0]['pct_considerar'] === 100.0 && $pts[0]['confianca'] === 'ALTA'
        && $pts[0]['origem'] === 'ADMIN' && $pts[0]['autor_id'] === null && (int)$pts[0]['verificar'] === 1 && (int)$pts[1]['verificar'] === 1,
        json_encode([$rp1, $rp2, $pts]));
    prova('… e o texto do PPR vira o da decisão da empresa uma vez só (a carga de novo não repete o prefixo)',
        $rp1['ppr'] === 1 && $rp2['ppr'] === 0 && $ppr['titulo'] === 'Prova: 1 PPR, decisão da empresa'
        && $ppr['justificativa'] === 'Decisão (prova). texto da sugestão', json_encode([$rp1['ppr'], $rp2['ppr'], $ppr]));
    $tp = $j($http('GET', "/api/projecao?negocio_id={$agro}"))['dados'] ?? [];
    $p41 = array_values(array_filter($tp['desafio_apontamentos']['4.1'] ?? [], static fn ($a) => $a['titulo'] === 'Prova: ponto com valor'))[0] ?? [];
    $p143 = $tp['desafio_apontamentos']['14.3'][0] ?? [];
    prova('na tela, o ponto vem marcado e pendente; o de valor entra no desafio (+750.000) e o do rateio não mexe no número',
        !empty($p41['verificar']) && !empty($p41['pendente']) && abs(($p41['considerado'] ?? 0) - 750000) < 0.01
        && !empty($p143['pendente']) && abs((float)($p143['considerado'] ?? 1)) < 0.01
        && ($tp['desafio_considerados']['4.1'] ?? 0) >= 750000 - 0.01 && abs((float)($tp['desafio_considerados']['14.3'] ?? 0)) < 0.01,
        json_encode([$p41['pendente'] ?? null, $p143['considerado'] ?? null]));
    $corpP = $j($http('GET', '/api/projecao?corporativo=1'))['dados']['desafio_apontamentos_negocios'][(string)$agro] ?? [];
    prova('o Corporativo conta os pontos a verificar do negócio', ($corpP['verificar'] ?? null) === 2, json_encode($corpP['verificar'] ?? null));
    $rv = $apontar(['acao' => 'verificado', 'id' => $p41['id'] ?? 0, 'verificado' => true]);
    $v41 = array_values(array_filter($rv['dados']['desafio_apontamentos']['4.1'] ?? [], static fn ($a) => $a['titulo'] === 'Prova: ponto com valor'))[0] ?? [];
    prova('"✓ Verificado" tira a pendência e registra quem e quando, sem mexer no valor',
        !empty($v41['verificar']) && empty($v41['pendente']) && !empty($v41['verificado_em']) && !empty($v41['verificado_por'])
        && abs(($v41['considerado'] ?? 0) - 750000) < 0.01, json_encode($v41));
    $rv = $apontar(['acao' => 'verificado', 'id' => $p41['id'] ?? 0, 'verificado' => false]);
    $v41 = array_values(array_filter($rv['dados']['desafio_apontamentos']['4.1'] ?? [], static fn ($a) => $a['titulo'] === 'Prova: ponto com valor'))[0] ?? [];
    prova('… e desfazer volta a pendência', !empty($v41['pendente']) && empty($v41['verificado_em']));
    $rt = $apontar(['negocio_id' => $agro, 'conta' => '14.3', 'titulo' => 'Prova: pergunta no rateio', 'valor' => 0, 'verificar' => true]);
    $rt2 = $apontar(['negocio_id' => $agro, 'conta' => '14.3', 'titulo' => 'x', 'valor' => 0, 'considerado' => 5]);
    $nt = array_values(array_filter($rt['dados']['desafio_apontamentos']['14.3'] ?? [], static fn ($a) => $a['titulo'] === 'Prova: pergunta no rateio'))[0] ?? [];
    prova('no rateio travado o administrador lança a pendência de valor zero, marcada; com considerado, recusa',
        empty($rt['erro']) && !empty($nt['pendente']) && !empty($rt2['erro']), json_encode([$rt['erro'] ?? null, $rt2['erro'] ?? null]));
    Database::executar("DELETE FROM desafio_apontamento WHERE negocio_id = ? AND ano = ? AND (carga = 'prova_pontos' OR origem = 'SUGESTAO'
        OR titulo = 'Prova: pergunta no rateio')", [$agro, $anoPlan]);

    // ── análise por CONTA REDUZIDA, opção A (2026-11-30) ──
    $c81r = (int)Database::um("SELECT id FROM dre_conta WHERE codigo = '8.1'")['id'];
    Database::executar("INSERT INTO desafio_apontamento (negocio_id, ano, conta_id, titulo, justificativa, valor_apontado, confianca, pct_considerar, origem, criado_em, atualizado_em)
        VALUES (?, ?, ?, 'Meses de 2026 acima do padrão: prova', 'genérica', 1000, 'MEDIA', 50, 'SUGESTAO', NOW(), NULL),
               (?, ?, ?, 'Meses de 2026 acima do padrão: prova editada', 'genérica', 1000, 'MEDIA', 50, 'SUGESTAO', NOW(), NOW())",
        [$agro, $anoPlan, $c81r, $agro, $anoPlan, $c81r]);
    $cargaRed = ['chave' => 'prova_reduzidas', 'ano' => $anoPlan, 'apontamentos' => [
        ['negocio' => $cod, 'conta' => '8.1', 'titulo' => 'Reduzir: prova', 'justificativa' => 'x', 'valor' => 400.0, 'confianca' => 'BAIXA'],
        ['negocio' => $cod, 'conta' => '9.1', 'titulo' => 'Receita que se repete?: prova', 'justificativa' => 'x', 'valor' => -200.0, 'confianca' => 'MEDIA'],
        ['negocio' => '999', 'conta' => '8.1', 'titulo' => 'fora', 'justificativa' => 'x', 'valor' => 1.0, 'confianca' => 'ALTA'],
    ]];
    $rr1 = App\Services\DesafioApontamento::carregarReduzidas($pdo, $cargaRed);
    $rr2 = App\Services\DesafioApontamento::carregarReduzidas($pdo, $cargaRed);
    $novas = Database::todos("SELECT titulo, origem, verificar, pct_considerar, carga FROM desafio_apontamento WHERE ano = ? AND carga = 'prova_reduzidas' ORDER BY titulo", [$anoPlan]);
    $gen = Database::todos("SELECT titulo, valor_considerado, justificativa FROM desafio_apontamento WHERE negocio_id = ? AND ano = ? AND titulo LIKE 'Meses de 2026 acima do padrão: prova%' ORDER BY titulo", [$agro, $anoPlan]);
    prova('reduzidas: SUGESTÃO marcada "⚠ Verificar" com o % da confiança; regravar não duplica; fora do cadastro é ignorado',
        $rr1['gravados'] === 2 && $rr2['gravados'] === 2 && $rr1['ignorados'] === ['999/8.1'] && count($novas) === 2
        && $novas[0]['origem'] === 'SUGESTAO' && (int)$novas[0]['verificar'] === 1 && (float)$novas[0]['pct_considerar'] === 50.0
        && (float)$novas[1]['pct_considerar'] === 25.0, json_encode([$rr1, $novas]));
    prova('… opção A: a genérica da linha que ninguém editou cede o considerado novo (500 → 400, com a razão); a editada fica; regravar não cede de novo',
        $rr1['genericas'] === 1 && abs($rr1['cedido'] - 100) < 0.01 && $rr2['genericas'] === 0
        && (float)$gen[0]['valor_considerado'] === 400.0 && str_contains($gen[0]['justificativa'], 'opção A') && $gen[1]['valor_considerado'] === null,
        json_encode([$rr1, $rr2, $gen]));
    // ── MULTAS não se repetem (2026-11-30) ──
    $c815 = (int)Database::um("SELECT id FROM dre_conta WHERE codigo = '8.15'")['id'];
    Database::executar("INSERT INTO desafio_apontamento (negocio_id, ano, conta_id, titulo, justificativa, valor_apontado, confianca, pct_considerar, origem, criado_em, atualizado_em)
        VALUES (?, ?, ?, 'Não recorrente: 3103 MULTAS FISCAIS ESTADUAIS', 'j', 1000, 'MEDIA', 50, 'SUGESTAO', NOW(), NULL),
               (?, ?, ?, 'Não recorrente: 3095 MULTAS FISCAIS FEDERAIS', 'j', 1000, 'MEDIA', 50, 'SUGESTAO', NOW(), NOW()),
               (?, ?, ?, 'Meses de 2026 acima do padrão: prova multas', 'genérica', 2000, 'MEDIA', 50, 'SUGESTAO', NOW(), NULL)",
        [$agro, $anoPlan, $c815, $agro, $anoPlan, $c815, $agro, $anoPlan, $c815]);
    $rm = App\Services\DesafioApontamento::carregarMultas($pdo, ['chave' => 'prova_multas', 'ano' => $anoPlan, 'reduzidas' => ['3103', '3095'],
        'apontamentos' => [['negocio' => $cod, 'conta' => '8.15', 'titulo' => 'Cortar em 2027: 3109 prova', 'justificativa' => 'x', 'valor' => 100.0]]]);
    $mu = Database::todos("SELECT titulo, pct_considerar, confianca, verificar, valor_considerado FROM desafio_apontamento
        WHERE negocio_id = ? AND ano = ? AND conta_id = ? ORDER BY id", [$agro, $anoPlan, $c815]);
    prova('multas: a não recorrente que ninguém editou vira "Cortar em 2027" a 100% (a editada fica); a nova entra a 100%; a genérica cede o aumento (500 + 100)',
        $rm['promovidas'] === 1 && $rm['gravados'] === 1 && str_starts_with($mu[0]['titulo'], 'Cortar em 2027: 3103') && (float)$mu[0]['pct_considerar'] === 100.0
        && $mu[0]['confianca'] === 'ALTA' && (int)$mu[0]['verificar'] === 1 && (float)$mu[1]['pct_considerar'] === 50.0
        && (float)$mu[2]['valor_considerado'] === 400.0 && (float)$mu[3]['pct_considerar'] === 100.0, json_encode([$rm, $mu]));
    Database::executar("DELETE FROM desafio_apontamento WHERE negocio_id = ? AND ano = ? AND conta_id = ?", [$agro, $anoPlan, $c815]);

    Database::executar("INSERT INTO desafio_apontamento (negocio_id, ano, conta_id, titulo, justificativa, valor_apontado, confianca, pct_considerar, origem, carga, criado_em)
        VALUES (?, ?, ?, 'Prova: A', 'J', 0, 'ALTA', 100, 'ADMIN', 'prova_txt', NOW()), (?, ?, ?, 'Prova: A', 'J editada', 0, 'ALTA', 100, 'ADMIN', 'prova_txt', NOW())",
        [$agro, $anoPlan, $c81r, $agro, $anoPlan, $c81r]);
    $nt = App\Services\DesafioApontamento::corrigirTextos($pdo, $anoPlan, 'prova_txt', [['negocio' => $cod, 'conta' => '8.1',
        'de_titulo' => 'Prova: A', 'de_justificativa' => 'J', 'titulo' => 'Prova: B', 'justificativa' => 'K']]);
    $tx = Database::todos("SELECT titulo, justificativa FROM desafio_apontamento WHERE carga = 'prova_txt' ORDER BY justificativa");
    prova('a correção de textos só mexe onde título e justificativa ainda são os originais', $nt === 1
        && $tx[0]['titulo'] === 'Prova: A' && $tx[0]['justificativa'] === 'J editada' && $tx[1]['titulo'] === 'Prova: B' && $tx[1]['justificativa'] === 'K',
        json_encode([$nt, $tx]));
    Database::executar("DELETE FROM desafio_apontamento WHERE ano = ? AND (carga IN ('prova_reduzidas', 'prova_txt') OR titulo LIKE 'Meses de 2026 acima do padrão: prova%')", [$anoPlan]);

    // ── recusas ──
    $erros = [
        'título vazio' => $apontar(['negocio_id' => $agro, 'conta' => '8.1', 'titulo' => ' ', 'valor' => 1]),
        'linha de soma' => $apontar(['negocio_id' => $agro, 'conta' => '8', 'titulo' => 'x', 'valor' => 1]),
        'rateio travado' => $apontar(['negocio_id' => $agro, 'conta' => '14.3', 'titulo' => 'x', 'valor' => 1]),
        '% fora de 0–100' => $apontar(['negocio_id' => $agro, 'conta' => '8.1', 'titulo' => 'x', 'valor' => 1, 'pct' => 150]),
        'confiança estranha' => $apontar(['negocio_id' => $agro, 'conta' => '8.1', 'titulo' => 'x', 'valor' => 1, 'confianca' => 'TOTAL']),
        'mês mal escrito' => $apontar(['negocio_id' => $agro, 'conta' => '8.1', 'titulo' => 'x', 'meses' => ['03/2026']]),
        'todos os meses marcados' => $apontar(['negocio_id' => $agro, 'conta' => '8.1', 'titulo' => 'x',
            'meses' => array_map(static fn ($p) => sprintf('%04d-%02d', $p[0], $p[1]), $t0['desafio_historico']['8.1'] ?? [])]),
        'sem valor e sem mês' => $apontar(['negocio_id' => $agro, 'conta' => '8.1', 'titulo' => 'x']),
    ];
    $passaram = array_keys(array_filter($erros, static fn ($r) => empty($r['erro'])));
    prova('recusa título vazio, linha de soma, rateio travado, % fora de 0–100, confiança e mês estranhos, todos os meses marcados e falta de valor',
        !$passaram, implode(', ', $passaram));

    // ── só ADMIN, com o modo apresentação desligado ──
    Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES ('Prova apontamento', ?, ?, 'CONTROLADORIA', 1)",
        [$email, password_hash('prova123', PASSWORD_DEFAULT)]);
    $h2 = $sessao();
    $cab2 = $entrar($h2, $email, 'prova123');
    $g = $j($h2('POST', '/api/projecao/desafio-apontamento', ['negocio_id' => $agro, 'conta' => '8.1', 'titulo' => 'x', 'valor' => 1], $cab2));
    $tela2 = $j($h2('GET', "/api/projecao?negocio_id={$agro}"))['dados'] ?? [];
    prova('quem não é ADMIN não aponta nem recebe os apontamentos e o histórico',
        str_contains((string)($g['erro'] ?? ''), 'administradores') && !array_key_exists('desafio_apontamentos', $tela2)
        && !array_key_exists('desafio_historico', $tela2), (string)($g['erro'] ?? ''));
    $http('POST', '/api/configuracoes', ['chave' => 'diagnostico_somente_leitura', 'valor' => 1], $cab);
    $f = $apontar(['negocio_id' => $agro, 'conta' => '8.1', 'titulo' => 'x', 'valor' => 1]);
    prova('com o modo apresentação ligado, nem o ADMIN aponta', str_contains((string)($f['erro'] ?? ''), 'apresentação'), (string)($f['erro'] ?? ''));
    $http('POST', '/api/configuracoes', ['chave' => 'diagnostico_somente_leitura', 'valor' => 0], $cab);

    // ── Corporativo: Copérdia × 2% ──
    $corp = $j($http('GET', '/api/projecao?corporativo=1'))['dados'] ?? [];
    $na = $corp['desafio_apontamentos_negocios'][(string)$agro] ?? $corp['desafio_apontamentos_negocios'][$agro] ?? null;
    $consAgro = array_sum(array_map(static fn ($l) => array_sum(array_column($l, 'considerado')),
        $r4['dados']['desafio_apontamentos'] ?? []));
    prova('o Corporativo traz, por negócio, o desafio com e sem os apontamentos, o considerado e quantos são',
        $na && $na['apontamentos'] === 3 && abs($na['considerado'] - $consAgro) < 0.02
        && abs($na['visao']['18'] - ($r4['dados']['desafio_visao']['18'] ?? 0)) < 0.02 && count($corp['desafio_apontamentos_negocios']) >= 10,
        json_encode([$na['apontamentos'] ?? null, $na['considerado'] ?? null, $consAgro]));

    // ── nenhum lançamento de negócio muda ──
    prova('nenhum lançamento dos negócios nem do desafio antigo mudou',
        $digital('projecao_valor') === $lanc0 && $digital('negocio_desafio_valor') === $desf0);

    // ── excluir ──
    foreach ($r4['dados']['desafio_apontamentos'] ?? [] as $lista) {
        foreach ($lista as $a) {
            $ult = $apontar(['acao' => 'excluir', 'id' => $a['id']]);
        }
    }
    $d5 = $col($ult['dados'] ?? []);
    prova('excluir os apontamentos devolve o desafio padrão, conta a conta',
        empty($ult['dados']['desafio_apontamentos']) && max(array_map(static fn ($c) => abs($d5[$c] - $d0[$c]), array_keys($d0))) < 0.01);

    // ── o gráfico das oportunidades ──
    $q = $t0['oportunidades']['quadro'] ?? [];
    $item = null;
    $evento = null;
    foreach ($q['linhas'] ?? [] as $l) {
        if ($l['tipo'] === 'ITEM' && !$item && !empty($l['meses'])) {
            $item = $l;
        }
        if ($l['tipo'] === 'EVENTO' && !$evento) {
            $evento = $l;
        }
    }
    $anoQ = (int)$q['ano'];
    $somaAno = $item ? array_sum(array_map(static fn ($p) => $p[0] === $anoQ ? $p[2] : 0, $item['serie'])) : null;
    prova('o item das oportunidades traz a série: nov–dez do ano anterior e os meses do ano, que somam o total',
        $item && $item['serie'][0][0] === $anoQ - 1 && $item['serie'][0][1] >= 11 && abs($somaAno - $item['total']) < 1,
        json_encode([$item['serie'][0] ?? null, $somaAno, $item['total'] ?? null]));
    $efeito = 0.0;
    foreach ($evento['meses'] ?? [] as $m) {
        $efeito -= $m['valor'] - $evento['mediana'];
    }
    prova('o mês fora do padrão traz a série, e os meses destacados menos a mediana dão a oportunidade/risco',
        $evento && count($evento['serie']) >= 10 && abs($efeito - ($evento['oportunidade'] + $evento['risco'])) < 1,
        json_encode([$efeito, $evento['oportunidade'] ?? null, $evento['risco'] ?? null]));
} finally {
    Database::executar('DELETE FROM desafio_apontamento WHERE negocio_id = ? AND ano = ?', [$agro, $anoPlan]);
    Database::executar('DELETE FROM usuario WHERE email = ?', [$email]);
    Database::executar("DELETE FROM negocio_item_avaliacao WHERE conta LIKE 'PROVA:%'");
    $http('POST', '/api/configuracoes', ['chave' => 'diagnostico_somente_leitura', 'valor' => 0], $cab);
}

echo "\n" . count($bad) . " falha(s), {$ok} verde(s).\n";
exit($bad ? 1 : 0);
