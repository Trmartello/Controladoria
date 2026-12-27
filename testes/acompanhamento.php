<?php

/**
 * Provas do ACOMPANHAMENTO DO PLANO — Fase 1 (cliente, 2026-12-21; prévia aprovada; proposta em
 * docs/propostas/2026-12-acompanhamento-do-plano/).
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/acompanhamento.php
 *
 * Bate na aplicação em APP_URL (padrão http://127.0.0.1:8099); sem ela de pé, é pulada. Monta no plano
 * Corporativo um cenário de prova (indicadores ligados a escolhas, um projeto estratégico com uma frente
 * que executa uma escolha e outra que não executa nenhuma, ações atrasada, sem dono e cancelada, um projeto
 * operacional e três investimentos) e o apaga no fim — o banco volta ao que era.
 *
 * O que mais pesa: a rota SÓ LÊ. Depois da primeira leitura (que reconcilia os status derivados, como a tela
 * de Projetos), leituras seguidas não mudam um byte do banco.
 *
 * MANTER=1 deixa o cenário no banco (para olhar a tela); LIMPAR=1 só apaga um cenário deixado antes.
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

const MARCA = '[prova acompanhamento]';

/** Apaga tudo o que a prova cria (pela marca no título/nome), na ordem das chaves. */
function limparCenario(): void
{
    foreach (Database::todos('SELECT id FROM projeto WHERE titulo LIKE ?', [MARCA . '%']) as $p) {
        Database::executar('DELETE FROM investimento WHERE projeto_id = ?', [$p['id']]);
        Database::executar('DELETE FROM desdobramento WHERE projeto_id = ?', [$p['id']]);
        Database::executar('DELETE FROM iniciativa WHERE projeto_id = ?', [$p['id']]);
        Database::executar('DELETE FROM projeto WHERE id = ?', [$p['id']]);
    }
    Database::executar('DELETE FROM investimento WHERE descricao LIKE ?', [MARCA . '%']);
    foreach (Database::todos('SELECT id FROM indicador WHERE nome LIKE ?', [MARCA . '%']) as $i) {
        Database::executar('DELETE FROM indicador_cascata WHERE indicador_id = ?', [$i['id']]);
        Database::executar('DELETE FROM indicador_valor WHERE indicador_id = ?', [$i['id']]);
        Database::executar('DELETE FROM indicador WHERE id = ?', [$i['id']]);
    }
    foreach (Database::todos('SELECT id FROM usuario WHERE email LIKE ?', ['prova.acomp.%@teste.local']) as $u) {
        Database::executar('DELETE FROM usuario_negocio WHERE usuario_id = ?', [$u['id']]);
        Database::executar('DELETE FROM usuario WHERE id = ?', [$u['id']]);
    }
}

if (getenv('LIMPAR')) {
    limparCenario();
    echo "  cenário de prova apagado.\n";
    exit(0);
}

$base = getenv('APP_URL') ?: 'http://127.0.0.1:8099';
$sessao = static function () use ($base): callable {
    $jar = tempnam(sys_get_temp_dir(), 'acp');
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
$admin = $sessao();
if ($admin('GET', '/login')[2] === '') {
    echo "  ⏭  pulada: a aplicação não responde em {$base}.\n";
    exit(0);
}

/** Tudo o que a prova não pode deixar para trás. */
$fotoTudo = static fn (): string => md5(json_encode([
    Database::todos('SELECT id, planejamento_id, titulo, status FROM projeto ORDER BY id'),
    (int)Database::um('SELECT COUNT(*) AS n FROM desdobramento')['n'],
    (int)Database::um('SELECT COUNT(*) AS n FROM iniciativa')['n'],
    (int)Database::um('SELECT COUNT(*) AS n FROM indicador')['n'],
    (int)Database::um('SELECT COUNT(*) AS n FROM indicador_valor')['n'],
    (int)Database::um('SELECT COUNT(*) AS n FROM indicador_cascata')['n'],
    (int)Database::um('SELECT COUNT(*) AS n FROM investimento')['n'],
    (int)Database::um('SELECT COUNT(*) AS n FROM usuario')['n'],
    (int)Database::um('SELECT COUNT(*) AS n FROM projeto_impedimento')['n'],
]));

/**
 * O banco inteiro em CHECKSUM, menos o que muda a cada pedido por si só (sessão, tentativas de login).
 * Comparar antes e depois de ler é a prova de que a rota não grava nada.
 */
$checksum = static function (): string {
    $tabelas = array_column(Database::todos(
        "SELECT table_name AS t FROM information_schema.tables
          WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
            AND table_name NOT IN ('sessao', 'login_tentativa', 'coleta_tentativa')
          ORDER BY table_name"
    ), 't');
    $linhas = Database::todos('CHECKSUM TABLE ' . implode(', ', array_map(static fn ($t) => "`{$t}`", $tabelas)));
    return md5(json_encode(array_column($linhas, 'Checksum', 'Table')));
};

limparCenario(); // sobra de uma execução interrompida
$antesTudo = $fotoTudo();
try {
    $admin('POST', '/api/login', ['email' => 'admin@coperdia.com.br', 'senha' => 'trocar123']);
    $ciclo = Database::um("SELECT c.* FROM ciclo c JOIN planejamento p ON p.ciclo_id = c.id AND p.escopo = 'CORPORATIVO' ORDER BY c.id LIMIT 1");
    $plano = Database::um("SELECT * FROM planejamento WHERE ciclo_id = ? AND escopo = 'CORPORATIVO'", [$ciclo['id']]);
    $planId = (int)$plano['id'];

    // ── 1. Acesso ────────────────────────────────────────────────────────────
    [$cod] = $admin('GET', '/api/acompanhamento?planejamento_id=999999');
    prova('plano que não existe responde 404', $cod === 404, (string)$cod);
    $email = 'prova.acomp.gestor.' . getmypid() . '@teste.local';
    Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES (?, ?, ?, 'GESTOR', 1)",
        ['Prova acompanhamento', $email, password_hash('prova123', PASSWORD_DEFAULT)]);
    $gid = (int)Database::um('SELECT id FROM usuario WHERE email = ?', [$email])['id'];
    $leite = (int)Database::um("SELECT id FROM negocio WHERE cod_negocio = '4'")['id'];
    Database::executar('INSERT INTO usuario_negocio (usuario_id, negocio_id) VALUES (?, ?)', [$gid, $leite]);
    $gestor = $sessao();
    $gestor('POST', '/api/login', ['email' => $email, 'senha' => 'prova123']);
    [$cod] = $gestor('GET', "/api/acompanhamento?planejamento_id={$planId}");
    prova('o gestor de um negócio não lê o Acompanhamento do Corporativo', $cod === 403, (string)$cod);
    $planoLeite = Database::um("SELECT id FROM planejamento WHERE ciclo_id = ? AND negocio_id = ? AND escopo = 'NEGOCIO'", [$ciclo['id'], $leite]);
    if ($planoLeite) {
        [$cod, $dL] = $gestor('GET', "/api/acompanhamento?planejamento_id={$planoLeite['id']}");
        prova('e lê o do negócio dele', $cod === 200, (string)$cod);
        prova('a rota diz o gestor do negócio: responde pelo indicador sem responsável na ficha (2026-12-27)',
            in_array('Prova acompanhamento', $dL['gestores'] ?? [], true), json_encode($dL['gestores'] ?? null, JSON_UNESCAPED_UNICODE));
    }

    // ── 2. O cenário de prova ────────────────────────────────────────────────
    [$cod, $d0] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    $ano = (int)$d0['ano_execucao'];
    $h1 = (int)$d0['horizonte_id'];
    $hAno = array_values(array_filter($d0['horizontes'], static fn ($h) => $ano >= $h['ano_inicio'] && $ano <= $h['ano_fim']));
    prova('sem horizonte pedido, abre o do ano em execução', $cod === 200 && $hAno && (int)$hAno[0]['id'] === $h1, "ano {$ano}");
    $eixo = static fn (string $n) => (int)Database::um('SELECT id FROM eixo WHERE nome = ?', [$n])['id'];
    $driver = (int)Database::um("SELECT id FROM driver WHERE nome LIKE 'Iniciativas%'")['id'];
    $escolha = static function (int $eixoId) use ($planId, $h1, $driver): int {
        $l = Database::um('SELECT id FROM cascata_escolha WHERE planejamento_id = ? AND horizonte_id = ? AND driver_id = ? AND eixo_id = ?',
            [$planId, $h1, $driver, $eixoId]);
        return (int)($l['id'] ?? 0);
    };
    $escA = $escolha($eixo('Eficiência'));
    $escB = $escolha($eixo('Portfólio'));
    prova('o Corporativo tem as escolhas de Eficiência e Portfólio no H1 (base do cenário)', $escA > 0 && $escB > 0);

    $novoIndicador = static function (string $nome, string $sentido, ?int $cascata, ?float $meta, ?float $real) use ($planId, $ano): int {
        $id = (int)Database::executar('INSERT INTO indicador (planejamento_id, nome, unidade, sentido, agregacao) VALUES (?, ?, ?, ?, ?)',
            [$planId, MARCA . ' ' . $nome, 'un', $sentido, 'SOMA']);
        if ($cascata) {
            Database::executar('INSERT INTO indicador_cascata (indicador_id, cascata_id) VALUES (?, ?)', [$id, $cascata]);
        }
        if ($meta !== null) {
            Database::executar("INSERT INTO indicador_valor (indicador_id, ano, mes, tipo, valor) VALUES (?, ?, 0, 'META', ?)", [$id, $ano, $meta]);
        }
        if ($real !== null) {
            // No MÊS: no ano em execução o realizado só vale pelos meses (cliente, 2026-12-23).
            Database::executar("INSERT INTO indicador_valor (indicador_id, ano, mes, tipo, valor) VALUES (?, ?, 1, 'REAL', ?)", [$id, $ano, $real]);
        }
        return $id;
    };
    $iAbaixo = $novoIndicador('abaixo', 'MAIOR_MELHOR', $escA, 100, 90);
    $iNaMeta = $novoIndicador('na meta', 'MENOR_MELHOR', $escA, 50, 40);
    $iSemReal = $novoIndicador('sem real', 'MAIOR_MELHOR', $escB, 70, null);
    $iSolto = $novoIndicador('solto', 'MAIOR_MELHOR', null, 10, 10);

    $p1 = (int)Database::executar("INSERT INTO projeto (planejamento_id, tipo, ano, titulo, responsavel) VALUES (?, 'ESTRATEGICO', ?, ?, 'Gerência de prova')",
        [$planId, $ano, MARCA . ' Armazém']);
    $f1 = (int)Database::executar('INSERT INTO iniciativa (projeto_id, titulo, cascata_id) VALUES (?, ?, ?)', [$p1, 'Obra', $escA]);
    $f2 = (int)Database::executar('INSERT INTO iniciativa (projeto_id, titulo) VALUES (?, ?)', [$p1, 'Frente sem escolha']);
    $acao = static fn (int $proj, ?int $frente, string $oque, string $status, int $prog, ?string $fim) => (int)Database::executar(
        'INSERT INTO desdobramento (projeto_id, iniciativa_id, o_que, status, progresso, data_fim) VALUES (?, ?, ?, ?, ?, ?)',
        [$proj, $frente, $oque, $status, $prog, $fim]);
    $acao($p1, $f1, 'vencida há 5 dias', 'EM_ANDAMENTO', 40, date('Y-m-d', strtotime('-5 days')));
    $acao($p1, $f1, 'em dia', 'EM_ANDAMENTO', 60, date('Y-m-d', strtotime('+30 days')));
    $acao($p1, $f1, 'cancelada', 'CANCELADO', 0, null);
    $p2 = (int)Database::executar("INSERT INTO projeto (planejamento_id, tipo, ano, titulo) VALUES (?, 'OPERACIONAL', ?, ?)",
        [$planId, $ano, MARCA . ' Rotina']);
    Database::executar('INSERT INTO iniciativa (projeto_id, titulo) VALUES (?, ?)', [$p2, 'Frente operacional']);
    $inv = static fn (?int $proj, string $desc, string $sit, ?float $real) => Database::executar(
        'INSERT INTO investimento (planejamento_id, projeto_id, descricao, ano, valor, situacao, valor_realizado) VALUES (?, ?, ?, ?, 1000000, ?, ?)',
        [$planId, $proj, MARCA . ' ' . $desc, $ano, $sit, $real]);
    $inv($p1, 'aprovado sem realizado', 'APROVADO', null);
    $inv($p1, 'aprovado com realizado', 'APROVADO', 250000);
    $inv(null, 'proposto', 'PROPOSTO', null);

    // ── 3. O que a rota devolve ──────────────────────────────────────────────
    [$cod, $d] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    $porId = static fn (array $lista, int $id) => array_values(array_filter($lista, static fn ($x) => (int)$x['id'] === $id))[0] ?? null;
    $ia = $porId($d['indicadores'], $iAbaixo);
    prova('o indicador traz as escolhas que mede e as séries da regra única (meta e real do ano)',
        $ia && $ia['cascatas'] === [$escA] && ($ia['metas'][0]['valor'] ?? null) == 100 && ($ia['reais'][0]['valor'] ?? null) == 90);
    // A renúncia vem junto da escolha (cliente, 2026-12-22: "dentro de cada escolha ficou faltando a renúncia").
    $ea = $porId($d['escolhas'], $escA);
    $renA = Database::um('SELECT renuncia FROM cascata_escolha WHERE id = ?', [$escA])['renuncia'] ?? null;
    prova('a escolha vem com a renúncia gravada na Cascata, igual ao banco', $ea && array_key_exists('renuncia', $ea)
        && (string)$ea['renuncia'] === (string)$renA, mb_substr((string)$renA, 0, 40));
    prova('o indicador que não mede escolha vem com a lista vazia (a tela o aponta na pauta)',
        ($porId($d['indicadores'], $iSolto)['cascatas'] ?? null) === []);
    prova('o indicador só com meta vem sem série de real', ($porId($d['indicadores'], $iSemReal)['reais'] ?? null) === []);
    $fr = $porId($d['frentes'], $f1);
    prova('a frente vem com a escolha, o projeto e o responsável', $fr && $fr['cascata_id'] === $escA && $fr['projeto_id'] === $p1
        && $fr['responsavel'] === 'Gerência de prova');
    prova('o progresso da frente é a média das ações vivas (cancelada fora): (40 + 60) ÷ 2 = 50',
        $fr && $fr['progresso'] === 50 && $fr['acoes'] === 2, $fr ? "{$fr['progresso']}% de {$fr['acoes']} ações" : '');
    prova('a ação vencida foi reconciliada: o projeto aparece ATRASADO', $fr && $fr['projeto_status'] === 'ATRASADO');
    prova('a frente sem escolha não entra entre as que executam', $porId($d['frentes'], $f2) === null);
    $atr = array_values(array_filter($d['acoes']['atrasadas_por'], static fn ($l) => $l['projeto_id'] === $p1));
    prova('as ações atrasadas vêm por projeto e frente, com o maior atraso em dias',
        $atr && $atr[0]['n'] === 1 && $atr[0]['max_dias'] === 5 && $atr[0]['iniciativa_id'] === $f1,
        $atr ? "{$atr[0]['n']} ação, {$atr[0]['max_dias']} dias" : 'nenhuma');
    $sd = array_values(array_filter($d['acoes']['sem_dono'], static fn ($l) => $l['projeto_id'] === $p1));
    prova('sem responsável = sem usuário ligado, só nas ações com o que fazer (a cancelada não conta)', $sd && $sd[0]['n'] === 2);
    prova('os cartões contam as ações vivas e as atrasadas do plano',
        $d['acoes']['vivas'] - $d0['acoes']['vivas'] === 2 && $d['acoes']['atrasadas'] - $d0['acoes']['atrasadas'] === 1);
    prova('os projetos do plano contam por status (o operacional entra; o cancelado não)',
        $d['projetos']['total'] - $d0['projetos']['total'] === 2 && $d['projetos']['ATRASADO'] - $d0['projetos']['ATRASADO'] === 1);
    $invs = array_column($d['investimentos_sem_realizado'], 'descricao');
    prova('só o investimento APROVADO sem realizado vai à pauta', in_array(MARCA . ' aprovado sem realizado', $invs, true)
        && !in_array(MARCA . ' aprovado com realizado', $invs, true) && !in_array(MARCA . ' proposto', $invs, true));
    $fse = array_column($d['frentes_sem_escolha'], 'titulo');
    prova('frente de projeto ESTRATÉGICO sem escolha vai à pauta; a do operacional não',
        in_array('Frente sem escolha', $fse, true) && !in_array('Frente operacional', $fse, true));

    // ── 3b. Valor inicial (Fase 2, item 1 — cliente, 2026-12-22) ────────────
    $colunas = array_column(Database::todos('SHOW COLUMNS FROM indicador'), 'Field');
    prova('o indicador tem as colunas valor_inicial e valor_inicial_ref', in_array('valor_inicial', $colunas, true)
        && in_array('valor_inicial_ref', $colunas, true));
    $porId2 = static fn (array $d, int $id) => array_values(array_filter($d['indicadores'], static fn ($x) => (int)$x['id'] === $id))[0] ?? null;
    $ia0 = $porId2($d, $iAbaixo);
    prova('indicador sem valor inicial vem null na rota (decisão do cliente: vazio até preencher)',
        $ia0 && array_key_exists('valor_inicial', $ia0) && $ia0['valor_inicial'] === null);
    $valoresAntes = Database::um('SELECT COUNT(*) n, COALESCE(SUM(valor), 0) s FROM indicador_valor WHERE indicador_id = ?', [$iAbaixo]);
    preg_match('/name="csrf" content="([^"]*)"/', $admin('GET', '/')[2], $mm);
    $csrf = ['X-CSRF-Token: ' . ($mm[1] ?? '')];
    $corpoInd = ['planejamento_id' => $planId, 'nome' => MARCA . ' abaixo', 'unidade' => 'un', 'sentido' => 'MAIOR_MELHOR',
        'agregacao' => 'SOMA', 'cascatas' => [(string)$escA]];
    [$codI] = $admin('POST', "/api/indicadores/{$iAbaixo}", $corpoInd + ['valor_inicial' => 80, 'valor_inicial_ref' => 'real de 2026'], $csrf);
    $linhaI = Database::um('SELECT valor_inicial, valor_inicial_ref FROM indicador WHERE id = ?', [$iAbaixo]);
    [, $dI] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    $ia1 = $porId2($dI, $iAbaixo);
    prova('gravar o valor inicial pelo formulário de Metas: banco e rota devolvem 80 e a referência',
        $codI === 200 && (float)$linhaI['valor_inicial'] === 80.0 && $linhaI['valor_inicial_ref'] === 'real de 2026'
        && $ia1 && (float)$ia1['valor_inicial'] === 80.0 && $ia1['valor_inicial_ref'] === 'real de 2026' && $ia1['cascatas'] === [$escA],
        json_encode($linhaI));
    [$codX] = $admin('POST', "/api/indicadores/{$iAbaixo}", $corpoInd + ['valor_inicial' => 'abc'], $csrf);
    $linhaX = Database::um('SELECT valor_inicial FROM indicador WHERE id = ?', [$iAbaixo]);
    prova('valor inicial que não é número é recusado e não grava nada', $codX >= 400 && (float)$linhaX['valor_inicial'] === 80.0, "HTTP {$codX}");
    $valoresDepois = Database::um('SELECT COUNT(*) n, COALESCE(SUM(valor), 0) s FROM indicador_valor WHERE indicador_id = ?', [$iAbaixo]);
    prova('o valor inicial não mexe em meta nem realizado', $valoresAntes == $valoresDepois);
    [$codV] = $admin('POST', "/api/indicadores/{$iAbaixo}", $corpoInd + ['valor_inicial' => '', 'valor_inicial_ref' => ''], $csrf);
    $linhaV = Database::um('SELECT valor_inicial, valor_inicial_ref FROM indicador WHERE id = ?', [$iAbaixo]);
    prova('apagar o campo volta o valor inicial a vazio (NULL), não a zero',
        $codV === 200 && $linhaV['valor_inicial'] === null && $linhaV['valor_inicial_ref'] === null);
    $admin('POST', "/api/indicadores/{$iAbaixo}", $corpoInd + ['valor_inicial' => 80, 'valor_inicial_ref' => 'real de 2026'], $csrf);

    // ── 3b2. BSC nos eixos e ficha do indicador (cliente, 2026-12-27) ──
    $persp = array_column(Database::todos('SELECT nome, perspectiva FROM eixo'), 'perspectiva', 'nome');
    prova('a ligação aprovada: cada eixo com a sua perspectiva', ($persp['Financeiro'] ?? '') === 'FINANCEIRA'
        && ($persp['Mercado'] ?? '') === 'CLIENTES' && ($persp['Portfólio'] ?? '') === 'CLIENTES' && ($persp['Marca'] ?? '') === 'CLIENTES'
        && ($persp['Eficiência'] ?? '') === 'PROCESSOS' && ($persp['Pessoas'] ?? '') === 'APRENDIZADO', json_encode($persp, JSON_UNESCAPED_UNICODE));
    prova('a rota traz a perspectiva dos eixos, e nenhum gestor no Corporativo',
        in_array('PROCESSOS', array_column($dI['eixos'], 'perspectiva'), true) && $dI['gestores'] === []);
    $idEf = $eixo('Eficiência');
    $lerEixo = static fn () => Database::um('SELECT nome, ativo, perspectiva FROM eixo WHERE id = ?', [$idEf]);
    $eixoAntes = $lerEixo();
    $admin('POST', "/api/eixos/{$idEf}", ['nome' => 'Eficiência', 'ativo' => true], $csrf);
    prova('salvar o eixo sem mandar a perspectiva não a apaga', $lerEixo() == $eixoAntes);
    [$codP] = $admin('POST', "/api/eixos/{$idEf}", ['nome' => 'Eficiência', 'ativo' => true, 'perspectiva' => 'OUTRA'], $csrf);
    prova('perspectiva que não existe é recusada', $codP >= 400 && $lerEixo() == $eixoAntes, "HTTP {$codP}");
    $admin('POST', "/api/eixos/{$idEf}", ['nome' => 'Eficiência', 'ativo' => true, 'perspectiva' => ''], $csrf);
    $semP = $lerEixo()['perspectiva'];
    $admin('POST', "/api/eixos/{$idEf}", ['nome' => 'Eficiência', 'ativo' => true, 'perspectiva' => 'PROCESSOS'], $csrf);
    prova('tirar e devolver a perspectiva grava', $semP === null && $lerEixo() == $eixoAntes);
    [$codD] = $admin('POST', '/api/drivers/' . $driver, ['nome' => Database::um('SELECT nome FROM driver WHERE id = ?', [$driver])['nome'],
        'ativo' => true, 'perspectiva' => 'PROCESSOS'], $csrf);
    prova('o driver não tem perspectiva, e mandar uma não o quebra', $codD === 200, "HTTP {$codD}");

    $lerFicha = static fn () => Database::um('SELECT responsavel, tolerancia, tipo_medida, fonte, formula FROM indicador WHERE id = ?', [$iAbaixo]);
    $vazia = ['responsavel' => null, 'tolerancia' => null, 'tipo_medida' => null, 'fonte' => null, 'formula' => null];
    prova('indicador nasce com a ficha em branco', $lerFicha() === $vazia);
    $ficha = ['responsavel' => 'Fulana', 'tolerancia' => 7.5, 'tipo_medida' => 'ESFORCO', 'fonte' => 'Qlik', 'formula' => 'a ÷ b'];
    $comInicial = $corpoInd + ['valor_inicial' => 80, 'valor_inicial_ref' => 'real de 2026'];
    $admin('POST', "/api/indicadores/{$iAbaixo}", $comInicial + $ficha, $csrf);
    [, $dF] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    $iF = $porId2($dF, $iAbaixo);
    prova('a ficha grava e volta na rota, com a tolerância em número', (float)$lerFicha()['tolerancia'] === 7.5
        && $iF['responsavel'] === 'Fulana' && $iF['tolerancia'] === 7.5 && $iF['tipo_medida'] === 'ESFORCO' && $iF['fonte'] === 'Qlik' && $iF['formula'] === 'a ÷ b');
    $gravada = $lerFicha();
    $admin('POST', "/api/indicadores/{$iAbaixo}", $comInicial, $csrf);
    prova('salvar o indicador sem mandar a ficha não a apaga', $lerFicha() === $gravada);
    $recusas = array_map(static fn ($t) => $admin('POST', "/api/indicadores/{$iAbaixo}", $comInicial + ['tolerancia' => $t], $csrf)[0], [-1, 101, 'x']);
    prova('tolerância fora de 0 a 100, ou texto, é recusada e não grava nada', min($recusas) >= 400 && $lerFicha() === $gravada, implode(',', $recusas));
    $admin('POST', "/api/indicadores/{$iAbaixo}", $comInicial + ['responsavel' => ' ', 'tolerancia' => 0, 'tipo_medida' => '', 'fonte' => '', 'formula' => ''], $csrf);
    prova('campo esvaziado volta a NULL (e tolerância zero é nenhuma)', $lerFicha() === $vazia);
    prova('a ficha não mexe em meta nem realizado',
        Database::um('SELECT COUNT(*) n, COALESCE(SUM(valor), 0) s FROM indicador_valor WHERE indicador_id = ?', [$iAbaixo]) == $valoresAntes);

    // ── 3c. Vínculo projeto → indicador (Fase 2, item 2 — cliente, 2026-12-22) ──
    prova('existe a tabela projeto_indicador', (bool)Database::um("SHOW TABLES LIKE 'projeto_indicador'"));
    $deP1 = static fn (array $lista) => array_values(array_filter($lista, static fn ($x) => (int)$x['projeto_id'] === $p1));
    [, $dV] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    $sugIds = array_map('intval', array_column($deP1($dV['sugestoes']), 'indicador_id'));
    sort($sugIds);
    $esperado = [$iAbaixo, $iNaMeta];
    sort($esperado);
    prova('a rota sugere ao projeto os indicadores da escolha que a frente dele executa, e nenhum vínculo vale sozinho',
        $sugIds === $esperado && !$deP1($dV['vinculos']), json_encode($sugIds));
    $urlV = "/api/projetos/{$p1}/indicadores";
    [$codV0, $v0] = $admin('GET', "{$urlV}?planejamento_id={$planId}");
    $outrosIds = array_map('intval', array_column($v0['outros'] ?? [], 'id'));
    prova('o formulário do projeto traz 2 sugestões, nenhum ligado e os demais indicadores para ligar à mão',
        $codV0 === 200 && count($v0['sugestoes']) === 2 && !$v0['ligados'] && in_array($iSolto, $outrosIds, true)
        && !in_array($iAbaixo, $outrosIds, true), json_encode(array_column($v0['sugestoes'], 'escolha')));
    $acaoV = static fn (array $c) => $admin('POST', $urlV, ['planejamento_id' => $planId] + $c, $csrf);
    [$codL, $vL] = $acaoV(['indicador_id' => $iAbaixo, 'acao' => 'ligar', 'contribuicao' => '+5 un']);
    prova('confirmar a sugestão liga o indicador, com a contribuição esperada, e ela sai das sugestões',
        $codL === 200 && count($vL['ligados']) === 1 && $vL['ligados'][0]['indicador_id'] === $iAbaixo
        && $vL['ligados'][0]['contribuicao'] === '+5 un' && count($vL['sugestoes']) === 1);
    [, $vD] = $acaoV(['indicador_id' => $iNaMeta, 'acao' => 'dispensar']);
    $estD = Database::um('SELECT estado FROM projeto_indicador WHERE projeto_id = ? AND indicador_id = ?', [$p1, $iNaMeta]);
    prova('dispensar esconde a sugestão só deste projeto (fica gravado DISPENSADO, não ligado)',
        !$vD['sugestoes'] && count($vD['ligados']) === 1 && ($estD['estado'] ?? '') === 'DISPENSADO');
    [, $vC] = $acaoV(['indicador_id' => $iAbaixo, 'acao' => 'contribuicao', 'contribuicao' => '+8 un']);
    prova('a contribuição esperada se corrige depois', ($vC['ligados'][0]['contribuicao'] ?? '') === '+8 un');
    [, $dV2] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    $vinc = $deP1($dV2['vinculos']);
    prova('o Acompanhamento lê o vínculo confirmado (projeto, indicador e contribuição)',
        count($vinc) === 1 && $vinc[0]['indicador_id'] === $iAbaixo && $vinc[0]['contribuicao'] === '+8 un'
        && $vinc[0]['projeto'] === MARCA . ' Armazém');
    [$codX2] = $acaoV(['indicador_id' => 999999999, 'acao' => 'ligar']);
    prova('indicador de fora do plano é recusado', $codX2 >= 400, "HTTP {$codX2}");
    [, $vDes] = $acaoV(['indicador_id' => $iAbaixo, 'acao' => 'desligar']);
    prova('desligar devolve o indicador às sugestões (ele vem pela escolha da frente)',
        !$vDes['ligados'] && in_array($iAbaixo, array_map('intval', array_column($vDes['sugestoes'], 'indicador_id')), true));
    $acaoV(['indicador_id' => $iAbaixo, 'acao' => 'ligar', 'contribuicao' => '+5 un']);
    $valoresV = Database::um('SELECT COUNT(*) n, COALESCE(SUM(valor), 0) s FROM indicador_valor WHERE indicador_id IN (?, ?)', [$iAbaixo, $iNaMeta]);
    prova('o vínculo não mexe em meta nem realizado', (int)$valoresV['n'] === 4, json_encode($valoresV));

    // ── 3d. Confiança (Fase 2, item 3 — cliente, 2026-12-22) ─────────────────
    prova('existe a tabela indicador_confianca', (bool)Database::um("SHOW TABLES LIKE 'indicador_confianca'"));
    $urlC = "/api/indicadores/{$iAbaixo}/confianca";
    $conf = static fn (array $c) => $admin('POST', $urlC, ['planejamento_id' => $planId, 'ano' => $ano] + $c, $csrf);
    $valoresC0 = Database::um('SELECT COUNT(*) n, COALESCE(SUM(valor), 0) s FROM indicador_valor WHERE indicador_id = ?', [$iAbaixo]);
    [$codC1, $c1] = $conf(['mes' => 11, 'nivel' => 'ATENCAO', 'comentario' => 'fornecedor atrasou']);
    prova('declarar a confiança do mês grava nível e comentário', $codC1 === 200 && ($c1['ultima']['nivel'] ?? '') === 'ATENCAO'
        && ($c1['ultima']['comentario'] ?? '') === 'fornecedor atrasou' && ($c1['ultima']['mes'] ?? 0) === 11);
    [, $c2] = $conf(['mes' => 11, 'nivel' => 'EM_RISCO', 'comentario' => 'tarifa subiu']);
    $doMes = (int)Database::um('SELECT COUNT(*) n FROM indicador_confianca WHERE indicador_id = ? AND ano = ? AND mes = 11', [$iAbaixo, $ano])['n'];
    prova('declarar de novo o mesmo mês substitui (fica uma declaração por mês)', $doMes === 1 && ($c2['ultima']['nivel'] ?? '') === 'EM_RISCO');
    [, $c3] = $conf(['mes' => 10, 'nivel' => 'NO_RITMO']);
    prova('o histórico vem do mês mais recente para o mais antigo', count($c3['historico']) === 2
        && $c3['historico'][0]['mes'] === 11 && $c3['historico'][1]['mes'] === 10 && ($c3['ultima']['mes'] ?? 0) === 11);
    [$codC4] = $conf(['mes' => 11, 'nivel' => 'OTIMO']);
    [$codC5] = $conf(['mes' => 13, 'nivel' => 'NO_RITMO']);
    prova('nível desconhecido e mês fora de 1–12 são recusados', $codC4 >= 400 && $codC5 >= 400, "HTTP {$codC4}/{$codC5}");
    [$codC6, $c6] = $admin('GET', "{$urlC}?planejamento_id={$planId}");
    prova('o histórico se lê pela rota', $codC6 === 200 && count($c6['historico']) === 2);
    [, $dC] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    $iaC = $porId2($dC, $iAbaixo);
    prova('o Acompanhamento traz a última confiança do indicador (em risco, novembro)',
        $iaC && ($iaC['confianca']['nivel'] ?? '') === 'EM_RISCO' && ($iaC['confianca']['mes'] ?? 0) === 11);
    [, $dM] = $admin('GET', "/api/indicadores?planejamento_id={$planId}");
    $imC = array_values(array_filter($dM['indicadores'] ?? [], static fn ($x) => (int)$x['id'] === $iAbaixo))[0] ?? null;
    prova('a lista de Metas traz a última confiança para o selo', $imC && ($imC['confianca']['nivel'] ?? '') === 'EM_RISCO');
    $valoresC1 = Database::um('SELECT COUNT(*) n, COALESCE(SUM(valor), 0) s FROM indicador_valor WHERE indicador_id = ?', [$iAbaixo]);
    prova('a confiança não mexe em meta nem realizado', $valoresC0 == $valoresC1);

    // ── 3d-2. Realizado anual antigo no ano em execução (cliente, 2026-12-23): "43" no total de 2027 com os
    // doze meses em branco. O valor continua guardado, mas não aparece; o de outro ano segue valendo; a meta também.
    $lerInd = static function (int $id) use ($admin, $planId): array {
        [, $r] = $admin('GET', "/api/indicadores?planejamento_id={$planId}");
        $i = array_values(array_filter($r['indicadores'], static fn ($x) => (int)$x['id'] === $id))[0];
        return ['reais' => array_column($i['reais'], 'valor', 'ano'), 'metas' => array_column($i['metas'], 'valor', 'ano')];
    };
    Database::executar("INSERT INTO indicador_valor (indicador_id, ano, mes, tipo, valor) VALUES (?, ?, 0, 'REAL', 43), (?, ?, 0, 'REAL', 14)",
        [$iSemReal, $ano, $iSemReal, $ano + 1]);
    $lido = $lerInd($iSemReal);
    prova('realizado anual antigo não aparece no ano em execução sem nenhum mês lançado', !isset($lido['reais'][$ano]), json_encode($lido));
    prova('o realizado anual dos outros anos e a meta anual do ano em execução continuam valendo',
        (float)($lido['reais'][$ano + 1] ?? 0) === 14.0 && (float)($lido['metas'][$ano] ?? 0) === 70.0, json_encode($lido));
    [, $dR] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    prova('o Acompanhamento também não o lê como realizado do ano', !in_array($ano, array_column($porId2($dR, $iSemReal)['reais'], 'ano'), true));
    Database::executar("INSERT INTO indicador_valor (indicador_id, ano, mes, tipo, valor) VALUES (?, ?, 2, 'REAL', 10)", [$iSemReal, $ano]);
    prova('com um mês lançado, o ano é a soma dos meses (10), sem o anual antigo', (float)($lerInd($iSemReal)['reais'][$ano] ?? 0) === 10.0);
    prova('o valor antigo continua guardado no banco (nenhum lançamento é apagado)',
        (float)Database::um("SELECT valor FROM indicador_valor WHERE indicador_id = ? AND ano = ? AND mes = 0 AND tipo = 'REAL'", [$iSemReal, $ano])['valor'] === 43.0);
    Database::executar("DELETE FROM indicador_valor WHERE indicador_id = ? AND tipo = 'REAL'", [$iSemReal]);

    // ── 3e. Impedimento do projeto (Fase 2, item 4 — cliente, 2026-12-23) ────
    prova('existe a tabela projeto_impedimento', (bool)Database::um("SHOW TABLES LIKE 'projeto_impedimento'"));
    $urlI = "/api/projetos/{$p1}/impedimento";
    $imp = static fn (array $c) => $admin('POST', $urlI, ['planejamento_id' => $planId] + $c, $csrf);
    $hojeApp = date('Y-m-d');
    $diasAtras = static fn (int $n) => date('Y-m-d', strtotime("-{$n} days"));
    $statusAntes = Database::um('SELECT status FROM projeto WHERE id = ?', [$p1])['status'];
    [$codI0, $i0] = $admin('GET', "{$urlI}?planejamento_id={$planId}");
    prova('projeto sem marca: nenhuma vigente, histórico vazio e o "hoje" do servidor',
        $codI0 === 200 && $i0['vigente'] === null && $i0['historico'] === [] && $i0['hoje'] === $hojeApp, json_encode($i0));
    [$codI1] = $imp(['acao' => 'marcar', 'tipo' => 'BLOQUEADO', 'motivo' => '', 'desde' => $hojeApp]);
    [$codI2] = $imp(['acao' => 'marcar', 'tipo' => 'BLOQUEADO', 'motivo' => 'x', 'desde' => date('Y-m-d', strtotime('+1 day'))]);
    [$codI3] = $imp(['acao' => 'marcar', 'tipo' => 'PARADO', 'motivo' => 'x', 'desde' => $hojeApp]);
    [$codI4] = $imp(['acao' => 'marcar', 'tipo' => 'BLOQUEADO', 'motivo' => 'x', 'desde' => '2026-02-31']);
    [$codI5] = $imp(['acao' => 'editar', 'motivo' => 'x', 'desde' => $hojeApp]);
    prova('sem motivo, "desde" no futuro, tipo desconhecido, data inválida e corrigir sem marca são recusados',
        $codI1 >= 400 && $codI2 >= 400 && $codI3 >= 400 && $codI4 >= 400 && $codI5 >= 400, "HTTP {$codI1}/{$codI2}/{$codI3}/{$codI4}/{$codI5}");
    [$codI6, $i6] = $imp(['acao' => 'marcar', 'tipo' => 'BLOQUEADO', 'motivo' => 'Fornecedor sem prazo', 'desde' => $diasAtras(20)]);
    prova('marcar Bloqueado grava tipo, motivo, "desde" e os dias desde então',
        $codI6 === 200 && ($i6['vigente']['tipo'] ?? '') === 'BLOQUEADO' && ($i6['vigente']['motivo'] ?? '') === 'Fornecedor sem prazo'
        && ($i6['vigente']['desde'] ?? '') === $diasAtras(20) && ($i6['vigente']['dias'] ?? -1) === 20, json_encode($i6['vigente'] ?? null));
    [, $dI] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    $impP1 = array_values(array_filter($dI['impedimentos'] ?? [], static fn ($m) => (int)$m['projeto_id'] === $p1));
    prova('o Acompanhamento traz a marca vigente do projeto e a conta no cartão dos projetos',
        count($impP1) === 1 && $impP1[0]['tipo'] === 'BLOQUEADO' && $impP1[0]['projeto'] === MARCA . ' Armazém'
        && ($dI['projetos']['BLOQUEADO'] ?? 0) >= 1, json_encode($impP1));
    [, $lp] = $admin('GET', "/api/projetos?planejamento_id={$planId}");
    $pl = array_values(array_filter($lp, static fn ($x) => (int)$x['id'] === $p1))[0] ?? null;
    prova('a lista do Plano de ação traz a marca no projeto (selo e faixa do cartão)', $pl && ($pl['impedimento']['tipo'] ?? '') === 'BLOQUEADO');
    [, $i7] = $imp(['acao' => 'marcar', 'tipo' => 'AGUARDANDO', 'motivo' => 'Orçamento no Conselho', 'desde' => $diasAtras(5)]);
    prova('trocar para Aguardando encerra o Bloqueado no "desde" do novo e o leva ao histórico',
        ($i7['vigente']['tipo'] ?? '') === 'AGUARDANDO' && count($i7['historico']) === 1
        && $i7['historico'][0]['tipo'] === 'BLOQUEADO' && $i7['historico'][0]['ate'] === $diasAtras(5), json_encode($i7['historico']));
    [, $i8] = $imp(['acao' => 'editar', 'motivo' => 'Orçamento no Conselho de 15/01', 'desde' => $diasAtras(6)]);
    prova('corrigir motivo e "desde" muda a vigente sem abrir outra', ($i8['vigente']['motivo'] ?? '') === 'Orçamento no Conselho de 15/01'
        && ($i8['vigente']['desde'] ?? '') === $diasAtras(6) && count($i8['historico']) === 1);
    $vigentes = (int)Database::um('SELECT COUNT(*) n FROM projeto_impedimento WHERE projeto_id = ? AND ate IS NULL', [$p1])['n'];
    prova('nunca há mais de uma marca vigente por projeto', $vigentes === 1, (string)$vigentes);
    [$codG] = $gestor('GET', "{$urlI}?planejamento_id={$planId}");
    prova('quem não lê o plano não lê a marca', $codG === 403, (string)$codG);
    prova('a marca não muda o status que as ações calculam',
        Database::um('SELECT status FROM projeto WHERE id = ?', [$p1])['status'] === $statusAntes, $statusAntes);
    if (!getenv('MANTER')) {
        [, $i9] = $imp(['acao' => 'encerrar']);
        prova('"Nenhum" encerra a marca hoje e as duas ficam no histórico',
            $i9['vigente'] === null && count($i9['historico']) === 2 && $i9['historico'][0]['ate'] === $hojeApp, json_encode($i9['historico'][0] ?? null));
        [, $dI2] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
        prova('sem marca vigente, o projeto sai da lista do Acompanhamento',
            !array_filter($dI2['impedimentos'], static fn ($m) => (int)$m['projeto_id'] === $p1));
    }

    // ── 4. Horizontes ────────────────────────────────────────────────────────
    $outro = array_values(array_filter($d['horizontes'], static fn ($h) => (int)$h['id'] !== $h1))[0] ?? null;
    if ($outro) {
        [$cod, $dh] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}&horizonte_id={$outro['id']}");
        $deles = (int)Database::um('SELECT COUNT(*) AS n FROM cascata_escolha WHERE planejamento_id = ? AND horizonte_id = ?',
            [$planId, $outro['id']])['n'];
        prova('pedir outro horizonte traz só as escolhas dele', $cod === 200 && (int)$dh['horizonte_id'] === (int)$outro['id']
            && count($dh['escolhas']) === $deles, "{$outro['nome']}: {$deles} escolhas");
    }
    [$cod, $dx] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}&horizonte_id=999999");
    prova('horizonte que não é do ciclo cai no do ano em execução', $cod === 200 && (int)$dx['horizonte_id'] === $h1);

    // ── 5. Só leitura ────────────────────────────────────────────────────────
    $antes = $checksum();
    $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    if ($outro) {
        $admin('GET', "/api/acompanhamento?planejamento_id={$planId}&horizonte_id={$outro['id']}");
    }
    $gestor('GET', "/api/acompanhamento?planejamento_id={$planId}");
    prova('leituras seguidas (dois horizontes e um acesso negado) não mudam um byte do banco', $checksum() === $antes);
} finally {
    if (!getenv('MANTER')) {
        limparCenario();
    }
}
if (!getenv('MANTER')) {
    prova('o cenário de prova foi apagado e o banco voltou ao que era', $fotoTudo() === $antesTudo);
} else {
    echo "  (MANTER=1: o cenário ficou no banco; apague com LIMPAR=1)\n";
}

echo "\n" . $ok . ' ✓ / ' . count($bad) . " ✗\n";
foreach ($bad as $b) {
    echo "  ✗ {$b}\n";
}
exit($bad ? 1 : 0);
