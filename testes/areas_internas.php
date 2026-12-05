<?php

/**
 * Provas das ÁREAS INTERNAS do Corporativo e do BACKLOG no Plano de ação (cliente, 2026-12-05: "um plano
 * específico para cada área administrativa […] e isso não deve interferir a maneira como os negócios estão
 * atuando"; "permita eu cadastrar também mais outras áreas, nas configurações"; prévia aprovada).
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/areas_internas.php
 *
 * Bate na aplicação em APP_URL (padrão http://127.0.0.1:8099); sem ela de pé, é pulada. Cria usuários e uma
 * área de prova e os apaga; no fim o banco volta ao que era (inclusive o backlog da Controladoria).
 * O que mais pesa aqui: os planos dos NEGÓCIOS e o da DIREÇÃO ficam byte a byte iguais.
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
    $jar = tempnam(sys_get_temp_dir(), 'are');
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

/** A "foto" dos planos que NÃO são de área: se algo da feature os tocar, o resumo muda. */
$fotoPlanos = static fn (): string => md5(json_encode(
    Database::todos("SELECT id, ciclo_id, escopo, negocio_id FROM planejamento WHERE escopo <> 'AREA' ORDER BY id")
));
/** A foto de tudo que a prova NÃO deve deixar para trás (planos, projetos, ações, usuários). */
$fotoTudo = static fn (): string => md5(json_encode([
    Database::todos("SELECT id, ciclo_id, escopo, negocio_id FROM planejamento WHERE escopo <> 'AREA' ORDER BY id"),
    Database::todos('SELECT id, planejamento_id, titulo FROM projeto ORDER BY id'),
    (int)Database::um('SELECT COUNT(*) AS n FROM desdobramento')['n'],
    (int)Database::um('SELECT COUNT(*) AS n FROM usuario')['n'],
]));

$ciclo = (int)Database::um('SELECT id FROM ciclo WHERE 2027 BETWEEN ano_inicio AND ano_fim ORDER BY id LIMIT 1')['id'];
$negocioId = (int)Database::um("SELECT id FROM negocio WHERE cod_negocio = '4'")['id'];
$antes = $fotoPlanos();
$antesTudo = $fotoTudo();
$antesAreas = (int)Database::um('SELECT COUNT(*) AS n FROM area_interna')['n'];
$antesItens = Database::todos('SELECT texto, prioridade, situacao FROM backlog_item ORDER BY id');
$uids = [];
$areaProva = 0;
$planosProva = [];
try {
    $ca = $entrar($admin, 'admin@coperdia.com.br', 'trocar123');

    // ── 1. A carga inicial ───────────────────────────────────────────────────
    $areas = array_column(Database::todos('SELECT id, nome FROM area_interna'), 'id', 'nome');
    prova('a carga trouxe as seis áreas pedidas',
        !array_diff(['Ambiental', 'Auditoria', 'Contabilidade', 'Controladoria', 'Financeiro', 'Logística'], array_keys($areas)),
        implode(', ', array_keys($areas)));
    $ctl = (int)($areas['Controladoria'] ?? 0);
    $planoCtl = Database::um("SELECT * FROM planejamento WHERE ciclo_id = ? AND escopo = 'AREA' AND area_interna_id = ?", [$ciclo, $ctl]);
    prova('a Controladoria tem plano 2027 próprio, sem negócio', $planoCtl && $planoCtl['negocio_id'] === null);
    prova('e o backlog dela começou com itens na fila',
        (int)Database::um('SELECT COUNT(*) AS n FROM backlog_item WHERE planejamento_id = ? AND situacao = \'NA_FILA\'', [$planoCtl['id']])['n'] >= 6);

    // ── 2. O ADMIN enxerga tudo, o plano da Direção segue o de sempre ────────
    [$cod, $d] = $admin('GET', "/api/areas?ciclo_id={$ciclo}");
    $lista = array_column($d['areas'] ?? [], null, 'nome');
    prova('o seletor lista as seis áreas, com a contagem do backlog', $cod === 200 && count($lista) >= 6 && ($lista['Controladoria']['backlog'] ?? 0) >= 6);
    [$cod, $d] = $admin('GET', "/api/contexto?ciclo_id={$ciclo}&escopo=CORPORATIVO");
    prova('o contexto do Corporativo (Direção) continua o mesmo plano, com escopo CORPORATIVO',
        $cod === 200 && ($d['planejamento']['escopo'] ?? '') === 'CORPORATIVO');
    [$cod, $d] = $admin('GET', "/api/contexto?ciclo_id={$ciclo}&escopo=AREA&area_id={$ctl}");
    prova('o contexto da área devolve o plano de ÁREA', $cod === 200 && (int)($d['planejamento']['id'] ?? 0) === (int)$planoCtl['id']
        && ($d['planejamento']['escopo'] ?? '') === 'AREA');
    [$cod] = $admin('GET', "/api/contexto?ciclo_id={$ciclo}&escopo=AREA&area_id=999999");
    prova('área inexistente é recusada', $cod >= 400, (string)$cod);

    // ── 3. A fila: o backlog é a 5ª origem, só no plano de área ──────────────
    [$cod, $fila] = $admin('GET', "/api/backlog/aguardando-acao?planejamento_id={$planoCtl['id']}");
    prova('a fila da área traz o backlog, a prioridade mais alta primeiro',
        $cod === 200 && count($fila) >= 6 && $fila[0]['origem'] === 'BACKLOG' && $fila[0]['prioridade'] === 'ALTA'
        && end($fila)['prioridade'] === 'BAIXA');
    $planoNegocio = $admin('GET', "/api/contexto?ciclo_id={$ciclo}&negocio_id={$negocioId}")[1]['planejamento'];
    $planoDirecao = $admin('GET', "/api/contexto?ciclo_id={$ciclo}&escopo=CORPORATIVO")[1]['planejamento'];
    [$cod, $f] = $admin('GET', "/api/backlog/aguardando-acao?planejamento_id={$planoNegocio['id']}");
    prova('num plano de NEGÓCIO a fila do backlog é vazia', $cod === 200 && $f === []);
    [$cod, $f] = $admin('GET', "/api/backlog/aguardando-acao?planejamento_id={$planoDirecao['id']}");
    prova('no plano da Direção também', $cod === 200 && $f === []);
    foreach ([$planoNegocio, $planoDirecao] as $p) {
        [$cod, , $bruto] = $admin('POST', '/api/backlog', ['planejamento_id' => $p['id'], 'texto' => 'não deve entrar'], $ca);
        prova("criar backlog no plano {$p['escopo']} é recusado (422)", $cod === 422 && str_contains($bruto, 'áreas internas'), $cod . '');
    }

    // ── 4. CRUD do backlog ───────────────────────────────────────────────────
    [$cod, $d] = $admin('POST', '/api/backlog', ['planejamento_id' => $planoCtl['id'], 'texto' => '  Item de prova  ', 'prioridade' => 'BAIXA'], $ca);
    $novo = (int)($d['id'] ?? 0);
    prova('cria um item no backlog (texto aparado)', $cod === 200 && $novo > 0
        && Database::um('SELECT texto FROM backlog_item WHERE id = ?', [$novo])['texto'] === 'Item de prova');
    [$cod] = $admin('POST', '/api/backlog', ['planejamento_id' => $planoCtl['id'], 'texto' => '   '], $ca);
    prova('texto vazio é recusado (422)', $cod === 422);
    [$cod] = $admin('POST', '/api/backlog', ['planejamento_id' => $planoCtl['id'], 'texto' => 'x', 'prioridade' => 'URGENTE'], $ca);
    prova('prioridade inválida é recusada (422)', $cod === 422);
    [$cod] = $admin('POST', "/api/backlog/{$novo}", ['planejamento_id' => $planoCtl['id'], 'texto' => 'Item de prova editado', 'prioridade' => 'ALTA'], $ca);
    $l = Database::um('SELECT texto, prioridade FROM backlog_item WHERE id = ?', [$novo]);
    prova('edita texto e prioridade', $cod === 200 && $l['texto'] === 'Item de prova editado' && $l['prioridade'] === 'ALTA');

    // ── 5. O item vira ação e volta quando a ação é apagada ──────────────────
    $corpoAcao = ['planejamento_id' => $planoCtl['id'], 'backlog_item_id' => $novo, 'o_que' => 'Item de prova editado',
        'como' => 'Como de prova', 'quem' => 'Admin', 'data_inicio' => '2027-02-01', 'data_fim' => '2027-02-28',
        'projeto_novo' => 'Projeto de prova das áreas', 'projeto_ano' => 2027, 'iniciativa_nova' => 'Ações'];
    [$cod, $d, $bruto] = $admin('POST', '/api/desdobramentos', $corpoAcao, $ca);
    $desd = (int)($d['id'] ?? Database::um('SELECT MAX(id) AS m FROM desdobramento')['m']);
    $it = Database::um('SELECT desdobramento_id, situacao FROM backlog_item WHERE id = ?', [$novo]);
    prova('"Transformar em ação" cria a ação e fecha o vínculo no item', $cod === 200 && (int)$it['desdobramento_id'] > 0, $cod . ' ' . mb_substr($bruto, 0, 120));
    [, $fila] = $admin('GET', "/api/backlog/aguardando-acao?planejamento_id={$planoCtl['id']}");
    prova('o item sai da fila', !in_array($novo, array_column($fila, 'id'), true));
    [$cod] = $admin('POST', "/api/backlog/{$novo}", ['planejamento_id' => $planoCtl['id'], 'texto' => 'tentativa'], $ca);
    prova('item que já virou ação não se edita (409)', $cod === 409);
    [$cod] = $admin('POST', "/api/backlog/{$novo}/retirar", ['planejamento_id' => $planoCtl['id']], $ca);
    prova('nem se retira (409)', $cod === 409);
    [$cod] = $admin('POST', "/api/desdobramentos/{$it['desdobramento_id']}/excluir", ['planejamento_id' => $planoCtl['id']], $ca);
    [, $fila] = $admin('GET', "/api/backlog/aguardando-acao?planejamento_id={$planoCtl['id']}");
    prova('apagar a ação devolve o item à fila', $cod === 200 && in_array($novo, array_column($fila, 'id'), true), (string)$cod);
    // Retirar (×): sai da fila, o registro fica
    [$cod] = $admin('POST', "/api/backlog/{$novo}/retirar", ['planejamento_id' => $planoCtl['id']], $ca);
    $l = Database::um('SELECT situacao, retirado_em FROM backlog_item WHERE id = ?', [$novo]);
    prova('o × retira o item da fila e guarda o registro', $cod === 200 && $l['situacao'] === 'RETIRADO' && $l['retirado_em'] !== null);

    // ── 6. Acesso: gestor de negócio, sem área ───────────────────────────────
    $mk = static function (string $perfil, string $sufixo) use (&$uids): array {
        $email = "prova.areas.{$sufixo}." . getmypid() . '@teste.local';
        Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES (?, ?, ?, ?, 1)",
            ["Prova áreas {$sufixo}", $email, password_hash('prova123', PASSWORD_DEFAULT), $perfil]);
        $id = (int)Database::um('SELECT id FROM usuario WHERE email = ?', [$email])['id'];
        $uids[] = $id;
        return [$id, $email];
    };
    [$gid, $gmail] = $mk('GESTOR', 'gestor');
    Database::executar('INSERT INTO usuario_negocio (usuario_id, negocio_id) VALUES (?, ?)', [$gid, $negocioId]);
    $corpoUsuario = ['nome' => 'Prova áreas gestor', 'email' => $gmail, 'perfil' => 'GESTOR', 'negocios' => [$negocioId]];
    $gestor = $sessao();
    $cg = $entrar($gestor, $gmail, 'prova123');
    [$cod, $d] = $gestor('GET', "/api/areas?ciclo_id={$ciclo}");
    prova('o gestor sem área não vê nenhuma no seletor', $cod === 200 && ($d['areas'] ?? null) === []);
    [$cod] = $gestor('GET', "/api/contexto?ciclo_id={$ciclo}&escopo=AREA&area_id={$ctl}");
    prova('nem abre o plano de uma área (403)', $cod === 403, (string)$cod);
    [$cod] = $gestor('GET', "/api/backlog/aguardando-acao?planejamento_id={$planoCtl['id']}");
    prova('nem lê o backlog (403)', $cod === 403, (string)$cod);
    [$cod] = $gestor('POST', '/api/backlog', ['planejamento_id' => $planoCtl['id'], 'texto' => 'x'], $cg);
    prova('nem escreve no backlog (403)', $cod === 403, (string)$cod);
    [$cod] = $gestor('GET', '/api/areas/cadastro');
    prova('nem lê o cadastro das áreas (403)', $cod === 403);
    [$cod] = $gestor('POST', '/api/areas', ['nome' => 'Área do gestor'], $cg);
    prova('nem cria área (403)', $cod === 403);
    [, $d] = $gestor('GET', "/api/contexto?ciclo_id={$ciclo}&negocio_id={$negocioId}");
    prova('o gestor segue abrindo o plano do negócio dele, como sempre', ($d['planejamento']['escopo'] ?? '') === 'NEGOCIO');

    // ── 7. Ligado à Controladoria: vê só ela ─────────────────────────────────
    [$cod] = $admin('POST', "/api/usuarios/{$gid}", $corpoUsuario + ['areas' => [$ctl]], $ca);
    prova('o ADMIN liga o gestor à Controladoria (campo areas do usuário)', $cod === 200 && Database::um(
        'SELECT 1 AS x FROM usuario_area WHERE usuario_id = ? AND area_interna_id = ?', [$gid, $ctl]) !== null, (string)$cod);
    [$cod, $d] = $gestor('GET', "/api/areas?ciclo_id={$ciclo}");
    prova('agora o seletor mostra só a Controladoria', $cod === 200 && array_column($d['areas'], 'nome') === ['Controladoria']);
    [$cod] = $gestor('GET', "/api/contexto?ciclo_id={$ciclo}&escopo=AREA&area_id={$ctl}");
    prova('e abre o plano dela', $cod === 200);
    $outra = (int)$areas['Auditoria'];
    [$cod] = $gestor('GET', "/api/contexto?ciclo_id={$ciclo}&escopo=AREA&area_id={$outra}");
    prova('mas não o da Auditoria (403)', $cod === 403);
    [$cod, $d] = $gestor('POST', '/api/backlog', ['planejamento_id' => $planoCtl['id'], 'texto' => 'Item do gestor da área'], $cg);
    $itemGestor = (int)($d['id'] ?? 0);
    prova('escreve no backlog da área dele', $cod === 200 && $itemGestor > 0, (string)$cod);
    [$cod] = $gestor('GET', "/api/contexto?ciclo_id={$ciclo}&escopo=CORPORATIVO");
    prova('o plano da Direção continua fechado para ele (403)', $cod === 403, (string)$cod);
    [$cod, $d] = $gestor('GET', "/api/responsaveis?planejamento_id={$planoCtl['id']}");
    $nomes = json_encode($d, JSON_UNESCAPED_UNICODE);
    prova('os responsáveis da área incluem quem está ligado a ela', $cod === 200 && str_contains($nomes, 'Prova áreas gestor'), (string)$cod);
    // A edição de outro campo do usuário NÃO apaga os vínculos de área
    [$cod] = $admin('POST', "/api/usuarios/{$gid}", $corpoUsuario, $ca);
    prova('salvar o usuário sem o campo areas não mexe nos vínculos', Database::um(
        'SELECT 1 AS x FROM usuario_area WHERE usuario_id = ? AND area_interna_id = ?', [$gid, $ctl]) !== null);

    // ── 8. Leitura nunca escreve ─────────────────────────────────────────────
    [$lid, $lmail] = $mk('LEITURA', 'leitura');
    Database::executar('INSERT INTO usuario_area (usuario_id, area_interna_id) VALUES (?, ?)', [$lid, $ctl]);
    $leitura = $sessao();
    $cl = $entrar($leitura, $lmail, 'prova123');
    [$cod] = $leitura('GET', "/api/backlog/aguardando-acao?planejamento_id={$planoCtl['id']}");
    prova('o perfil LEITURA ligado à área lê o backlog', $cod === 200);
    [$cod] = $leitura('POST', '/api/backlog', ['planejamento_id' => $planoCtl['id'], 'texto' => 'x'], $cl);
    prova('mas não escreve (403)', $cod === 403, (string)$cod);

    // ── 9. O cadastro das áreas ──────────────────────────────────────────────
    [$cod, $d] = $admin('GET', '/api/areas/cadastro');
    prova('o ADMIN lê o cadastro, com uso (pessoas e planos)', $cod === 200 && isset($d['areas'][0]['usuarios'], $d['areas'][0]['planos']));
    [$cod, $d] = $admin('POST', '/api/areas', ['nome' => '  Cobranças   de prova '], $ca);
    $areaProva = (int)(array_column($d['areas'] ?? [], 'id', 'nome')['Cobranças de prova'] ?? 0);
    prova('cria uma área nova (espaços normalizados)', $cod === 200 && $areaProva > 0);
    [$cod] = $admin('POST', '/api/areas', ['nome' => 'Cobranças de prova'], $ca);
    prova('nome repetido é recusado (409)', $cod === 409);
    [$cod] = $admin('POST', '/api/areas', ['nome' => ''], $ca);
    prova('nome vazio é recusado (422)', $cod === 422);
    [$cod] = $admin('POST', "/api/areas/{$areaProva}", ['nome' => 'Cobranças de prova 2'], $ca);
    prova('renomeia', $cod === 200 && Database::um('SELECT nome FROM area_interna WHERE id = ?', [$areaProva])['nome'] === 'Cobranças de prova 2');
    [, $d] = $admin('GET', "/api/areas?ciclo_id={$ciclo}");
    prova('a área nova aparece no seletor do ADMIN', in_array($areaProva, array_column($d['areas'], 'id'), true));
    [$cod, $d] = $admin('GET', "/api/contexto?ciclo_id={$ciclo}&escopo=AREA&area_id={$areaProva}");
    $planosProva[] = (int)($d['planejamento']['id'] ?? 0);
    prova('o plano da área nova nasce sozinho', $cod === 200 && $planosProva[0] > 0);
    [$cod] = $admin('POST', "/api/areas/{$areaProva}", ['ativo' => 0], $ca);
    [, $d] = $admin('GET', "/api/areas?ciclo_id={$ciclo}");
    prova('desativada, a área sai do seletor', $cod === 200 && !in_array($areaProva, array_column($d['areas'], 'id'), true));
    prova('mas o plano e o histórico ficam', (int)Database::um('SELECT COUNT(*) AS n FROM planejamento WHERE area_interna_id = ?', [$areaProva])['n'] === 1);

    // ── 10. Os negócios e a Direção, intactos ────────────────────────────────
    // (os itens e a área de prova ainda existem aqui: a foto só olha o que NÃO é de área)
    prova('os planos dos negócios e da Direção, os projetos e as ações ficaram como estavam', $fotoPlanos() === $antes);
    $semArea = (int)Database::um("SELECT COUNT(*) AS n FROM planejamento WHERE escopo = 'NEGOCIO' AND area_interna_id IS NOT NULL")['n'];
    prova('nenhum plano de negócio ou da Direção aponta para área', $semArea === 0
        && (int)Database::um("SELECT COUNT(*) AS n FROM planejamento WHERE escopo = 'CORPORATIVO' AND area_interna_id IS NOT NULL")['n'] === 0);
} finally {
    foreach ($uids as $u) {
        Database::executar('DELETE FROM usuario_area WHERE usuario_id = ?', [$u]);
        Database::executar('DELETE FROM usuario_negocio WHERE usuario_id = ?', [$u]);
    }
    // Projeto de prova (criado pelo "Transformar em ação") e o que pendurou nele
    foreach (Database::todos("SELECT id FROM projeto WHERE titulo = 'Projeto de prova das áreas'") as $p) {
        Database::executar('DELETE FROM desdobramento WHERE projeto_id = ?', [$p['id']]);
        Database::executar('DELETE FROM iniciativa WHERE projeto_id = ?', [$p['id']]);
        Database::executar('DELETE FROM projeto WHERE id = ?', [$p['id']]);
    }
    foreach ($uids as $u) {
        Database::executar('DELETE FROM usuario WHERE id = ?', [$u]);
    }
    // Volta o backlog da Controladoria como estava e apaga a área de prova (com o plano dela)
    Database::executar('DELETE FROM backlog_item WHERE planejamento_id IN (SELECT id FROM planejamento WHERE escopo = \'AREA\')'
        . ' AND texto NOT IN (' . implode(',', array_fill(0, max(1, count($antesItens)), '?')) . ')',
        $antesItens ? array_column($antesItens, 'texto') : ['']);
    if ($areaProva) {
        Database::executar('DELETE FROM planejamento WHERE area_interna_id = ?', [$areaProva]);
        Database::executar('DELETE FROM area_interna WHERE id = ?', [$areaProva]);
    }
}

prova('a prova não deixou áreas nem itens para trás',
    (int)Database::um('SELECT COUNT(*) AS n FROM area_interna')['n'] === $antesAreas
    && (int)Database::um('SELECT COUNT(*) AS n FROM backlog_item')['n'] === count($antesItens));
prova('nem mexeu nos planos, projetos, ações e usuários que já existiam', $fotoTudo() === $antesTudo);

echo "\n" . count($bad) . " falha(s), {$ok} verde(s).\n";
exit($bad ? 1 : 0);
