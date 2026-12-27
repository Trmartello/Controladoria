<?php

/**
 * Provas do TRATAMENTO DO DESVIO (tema 14b — cliente, 2026-12-27; prévia em docs/propostas/2026-12-bsc-ficha-e-desvio/).
 *
 *   DB_HOST=127.0.0.1 DB_PORT=33061 DB_NAME=planejamento DB_USER=app DB_PASS=app \
 *     php testes/desvio.php
 *
 * Bate na aplicação em APP_URL (padrão http://127.0.0.1:8099); sem ela de pé, é pulada. Monta no plano Corporativo dois
 * indicadores e um projeto com ações, percorre o PDCA inteiro (causa, ação, execução, "a causa não foi bloqueada", 2º
 * giro, padrão e conclusão) e o caminho curto da anomalia, e apaga tudo no fim.
 *
 * O que mais pesa: tratar o desvio não muda nenhuma meta nem realizado, e a etapa é calculada — anda e volta com as ações.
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

const MARCA = '[prova desvio]';

function limparCenario(): void
{
    Database::executar(
        "DELETE FROM comentario WHERE ref_tipo = 'DESVIO' AND ref_id IN (SELECT g.id FROM desvio_giro g
           JOIN desvio d ON d.id = g.desvio_id JOIN indicador i ON i.id = d.indicador_id WHERE i.nome LIKE ?)",
        [MARCA . '%']
    );
    foreach (Database::todos('SELECT id FROM projeto WHERE titulo LIKE ?', [MARCA . '%']) as $p) {
        Database::executar('DELETE FROM desdobramento WHERE projeto_id = ?', [$p['id']]);
        Database::executar('DELETE FROM iniciativa WHERE projeto_id = ?', [$p['id']]);
        Database::executar('DELETE FROM projeto WHERE id = ?', [$p['id']]);
    }
    Database::executar('DELETE FROM indicador WHERE nome LIKE ?', [MARCA . '%']);
    foreach (Database::todos("SELECT id FROM usuario WHERE email LIKE 'prova.desvio.%@teste.local'") as $u) {
        Database::executar('DELETE FROM usuario_negocio WHERE usuario_id = ?', [$u['id']]);
        Database::executar('DELETE FROM usuario WHERE id = ?', [$u['id']]);
    }
}

$base = getenv('APP_URL') ?: 'http://127.0.0.1:8099';
$sessao = static function () use ($base): callable {
    $jar = tempnam(sys_get_temp_dir(), 'dsv');
    $csrf = '';
    return static function (string $metodo, string $caminho, ?array $corpo = null) use ($jar, $base, &$csrf): array {
        $c = curl_init($base . $caminho);
        $cab = ["X-CSRF-Token: {$csrf}"];
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEJAR => $jar, CURLOPT_COOKIEFILE => $jar,
            CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_TIMEOUT => 60,
            CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $cab)]);
        if ($corpo !== null) {
            // Comentário com anexo é o único corpo de formulário (multipart).
            if ($caminho === '/api/comentarios') {
                curl_setopt($c, CURLOPT_HTTPHEADER, $cab);
            }
            curl_setopt($c, CURLOPT_POSTFIELDS, $caminho === '/api/comentarios' ? $corpo : json_encode($corpo));
        }
        $r = (string)curl_exec($c);
        $codigo = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        curl_close($c);
        $j = json_decode($r, true);
        // O token mora na página, e não na resposta do login: `GET /` depois de entrar é o que o pega.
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
    foreach (['indicador', 'indicador_valor', 'desvio', 'desvio_giro', 'desvio_causa', 'desvio_acao', 'projeto', 'iniciativa',
        'desdobramento', 'comentario', 'usuario'] as $t) {
        $f[$t] = (int)Database::um("SELECT COUNT(*) AS n FROM {$t}")['n'];
    }
    return $f;
};
$antesTudo = $fotoTudo();
$valores = static fn (): string => (string)Database::um('CHECKSUM TABLE indicador_valor')['Checksum'];

try {
    $admin('POST', '/api/login', ['email' => 'admin@coperdia.com.br', 'senha' => 'trocar123']);
    $admin('GET', '/');
    $planId = (int)Database::um("SELECT id FROM planejamento WHERE escopo = 'CORPORATIVO' ORDER BY id LIMIT 1")['id'];
    $email = 'prova.desvio.' . getmypid() . '@teste.local';
    Database::executar("INSERT INTO usuario (nome, email, senha_hash, perfil, ativo) VALUES (?, ?, ?, 'GESTOR', 1)",
        ['Prova desvio', $email, password_hash('prova123', PASSWORD_DEFAULT)]);
    $gestor = $sessao();
    $gestor('POST', '/api/login', ['email' => $email, 'senha' => 'prova123']);
    $gestor('GET', '/');
    $ano = (int)$admin('GET', "/api/acompanhamento?planejamento_id={$planId}")[1]['ano_execucao'];
    $novoInd = static function (string $nome) use ($admin, $planId): int {
        [, $i] = $admin('POST', '/api/indicadores', ['planejamento_id' => $planId, 'nome' => MARCA . " {$nome}", 'unidade' => '%',
            'sentido' => 'MAIOR_MELHOR', 'metrica_ancora' => 0, 'horizonte_id' => '', 'cascatas' => []]);
        return (int)$i['id'];
    };
    $ind = $novoInd('margem');
    $ind2 = $novoInd('entrega');
    $admin('POST', "/api/indicadores/{$ind}/valores", ['planejamento_id' => $planId, 'tipo' => 'META', 'valores' => [$ano => 18]]);
    $admin('POST', "/api/indicadores/{$ind}/valores", ['planejamento_id' => $planId, 'tipo' => 'REAL', 'mes' => 1, 'valores' => [$ano => 15]]);
    [, $prj] = $admin('POST', '/api/projetos', ['planejamento_id' => $planId, 'tipo' => 'OPERACIONAL', 'titulo' => MARCA . ' projeto',
        'ano' => $ano, 'responsavel' => 'QA', 'classificacao' => 'NORMAL']);
    [, $ini] = $admin('POST', '/api/iniciativas', ['planejamento_id' => $planId, 'projeto_id' => (int)$prj['id'], 'titulo' => MARCA . ' frente']);
    $acao = static function (string $oQue, array $mais = []) use ($admin, $planId, $prj, $ini): array {
        [$cod, $a, $cru] = $admin('POST', '/api/desdobramentos', $mais + ['planejamento_id' => $planId, 'projeto_id' => (int)$prj['id'],
            'iniciativa_id' => (int)$ini['id'], 'o_que' => $oQue, 'como' => 'x', 'quem' => 'QA', 'prioridade' => 'MEDIA', 'status' => 'NAO_INICIADO', 'progresso' => 0,
            'recorrencia' => 'DATAS', 'periodos' => [['data_inicio' => '', 'data_fim' => date('Y-m-d', time() + 30 * 86400)]],
            'data_inicio' => '', 'data_fim' => date('Y-m-d', time() + 30 * 86400)]);
        if ($cod !== 200) {
            throw new RuntimeException("a ação de prova não foi criada: {$cru}");
        }
        return $a;
    };
    $foto = $valores();

    // ── 1. Abrir ─────────────────────────────────────────────────────────────
    $url = "/api/indicadores/{$ind}/desvio";
    $abrir = ['planejamento_id' => $planId, 'ano' => $ano, 'real' => 15, 'meta' => 18, 'ate' => 'jan'];
    [$cod, $r] = $admin('POST', $url, $abrir);
    $t = $r['aberto'];
    $id = (int)$t['id'];
    prova('abrir cria o tratamento com o retrato do indicador e já na etapa 2', $cod === 200 && $t['tipo'] === 'MELHORIA'
        && $t['etapa'] === 2 && $t['etapas'] === 8 && (float)$t['giros'][0]['antes']['real'] === 15.0
        && (float)$t['giros'][0]['antes']['meta'] === 18.0 && $t['giros'][0]['antes']['ate'] === 'jan');
    [, $r2] = $admin('POST', $url, $abrir);
    prova('abrir de novo devolve o mesmo: um só tratamento aberto por indicador', (int)$r2['aberto']['id'] === $id
        && (int)Database::um('SELECT COUNT(*) AS n FROM desvio WHERE indicador_id = ?', [$ind])['n'] === 1);
    $faz = static function (array $corpo) use ($admin, $planId, &$id): array {
        [$cod, $r, $cru] = $admin('POST', "/api/desvios/{$id}", ['planejamento_id' => $planId] + $corpo);
        return [$cod, $r['aberto'] ?? null, $r, $cru];
    };

    // ── 2. Da observação às causas ───────────────────────────────────────────
    [, $t] = $faz(['acao' => 'texto', 'campo' => 'observacao', 'texto' => "Concentrado na unidade A\ndesde março"]);
    prova('com a observação, passa à etapa 3', $t['etapa'] === 3 && str_contains($t['giros'][0]['observacao'], "\n"));
    [$c1] = $faz(['acao' => 'texto', 'campo' => 'indicador_id', 'texto' => '1']);
    [$c2] = $faz(['acao' => 'causa', 'm6' => 'OUTRO', 'causa' => 'x']);
    [$c3] = $faz(['acao' => 'causa', 'm6' => 'METODO', 'causa' => ' ']);
    [$c4] = $faz(['acao' => 'causa', 'm6' => 'METODO', 'causa' => 'x', 'peso' => 140]);
    prova('recusa campo desconhecido, 6M inválido, causa vazia e peso acima de 100', [$c1, $c2, $c3, $c4] === [400, 400, 400, 400], "{$c1} {$c2} {$c3} {$c4}");
    $faz(['acao' => 'causa', 'm6' => 'METODO', 'causa' => 'Desconto sem alçada', 'dado' => '41% das vendas', 'peso' => 60, 'causa_raiz' => 'Tabela sem piso']);
    [, $t] = $faz(['acao' => 'causa', 'm6' => 'MATERIAL', 'causa' => 'Compra cara', 'peso' => '']);
    [$ca, $cb] = $t['giros'][0]['causas'];
    prova('causas gravadas, a de maior peso primeiro, e sem peso fica vazio (nunca zero)', $ca['causa'] === 'Desconto sem alçada'
        && (float)$ca['peso'] === 60.0 && $cb['peso'] === null && $t['etapa'] === 3);
    [$codLig] = $faz(['acao' => 'ligar_acao', 'causa_id' => $ca['id'], 'desdobramento_id' => (int)$acao(MARCA . ' antes')['id']]);
    prova('ação só se liga a causa marcada como válida', $codLig >= 400, (string)$codLig);
    $faz(['acao' => 'causa_valida', 'causa_id' => $cb['id'], 'valida' => false]);
    [, $t] = $faz(['acao' => 'causa_valida', 'causa_id' => $ca['id'], 'valida' => true]);
    prova('com uma causa válida, passa à etapa 4', $t['etapa'] === 4);

    // ── 3. As ações são as do Plano de ação ──────────────────────────────────
    $a1 = $acao(MARCA . ' piso na tabela', ['desvio_causa_id' => $ca['id']]);
    [, $l] = $admin('GET', "{$url}?planejamento_id={$planId}");
    prova('a ação criada pela causa nasce ligada a ela: etapa 5', $l['aberto']['etapa'] === 5
        && array_column($l['aberto']['giros'][0]['causas'][0]['acoes'], 'id') === [(int)$a1['id']], 'etapa ' . $l['aberto']['etapa']);
    $a2 = $acao(MARCA . ' treinar');
    [, $t] = $faz(['acao' => 'ligar_acao', 'causa_id' => $ca['id'], 'desdobramento_id' => (int)$a2['id']]);
    prova('ligar uma ação que já existe', count($t['giros'][0]['causas'][0]['acoes']) === 2);
    [$codInv] = $faz(['acao' => 'causa_valida', 'causa_id' => $ca['id'], 'valida' => false]);
    prova('causa com ação ligada não vira inválida em silêncio', $codInv >= 400);
    $alheia = Database::um('SELECT x.id FROM desdobramento x JOIN projeto p ON p.id = x.projeto_id WHERE p.planejamento_id <> ? LIMIT 1', [$planId]);
    if ($alheia) {
        [$codAl] = $faz(['acao' => 'ligar_acao', 'causa_id' => $ca['id'], 'desdobramento_id' => (int)$alheia['id']]);
        prova('ação de outro plano não se liga', $codAl >= 400);
    }
    $concluir = static fn (int $x) => Database::executar("UPDATE desdobramento SET status = 'CONCLUIDO', progresso = 100 WHERE id = ?", [$x]);
    $concluir((int)$a1['id']);
    [, $l] = $admin('GET', "{$url}?planejamento_id={$planId}");
    prova('com uma das duas concluída, segue na 5', $l['aberto']['etapa'] === 5);
    $concluir((int)$a2['id']);
    [, $l] = $admin('GET', "{$url}?planejamento_id={$planId}");
    prova('com todas concluídas, a etapa anda sozinha para a 6', $l['aberto']['etapa'] === 6);

    // ── 4. Não bloqueou: 2º giro, com o histórico guardado ───────────────────
    [$codCon] = $faz(['acao' => 'concluir']);
    prova('não se conclui melhoria sem verificar', $codCon >= 400);
    [, $t] = $faz(['acao' => 'verificar', 'efetivo' => false, 'nota' => 'Caiu pouco', 'real' => 15.4, 'meta' => 18, 'ate' => 'fev']);
    prova('"Não" abre o 2º giro na etapa 2, partindo do número de agora', count($t['giros']) === 2 && $t['etapa'] === 2
        && (float)$t['giros'][1]['antes']['real'] === 15.4 && $t['giros'][1]['causas'] === []);
    prova('o 1º giro fica guardado com causas, ações e o depois', $t['giros'][0]['efetivo'] === 0 && count($t['giros'][0]['causas']) === 2
        && (float)$t['giros'][0]['depois']['real'] === 15.4 && $t['giros'][0]['nota'] === 'Caiu pouco');
    [$codVelha] = $faz(['acao' => 'causa_excluir', 'causa_id' => $ca['id']]);
    prova('causa de giro passado não se altera', $codVelha >= 400);
    [, $ac] = $admin('GET', "/api/acompanhamento?planejamento_id={$planId}");
    $meu = array_values(array_filter($ac['desvios'], static fn ($x) => (int)$x['indicador_id'] === $ind))[0] ?? null;
    prova('o Acompanhamento recebe etapa e giro', ($meu['aberto']['etapa'] ?? 0) === 2 && $meu['aberto']['giro'] === 2 && $meu['encerrados'] === 0);

    // ── 5. Bloqueou: padrão e conclusão ──────────────────────────────────────
    $faz(['acao' => 'texto', 'campo' => 'observacao', 'texto' => 'Só na unidade B']);
    [, $t] = $faz(['acao' => 'causa', 'm6' => 'MEDIDA', 'causa' => 'Sem controle semanal']);
    $cc = $t['giros'][1]['causas'][0];
    [$codV0] = $faz(['acao' => 'verificar', 'efetivo' => true]);
    prova('sem causa válida com ação não há o que verificar', $codV0 >= 400);
    $faz(['acao' => 'causa_valida', 'causa_id' => $cc['id'], 'valida' => true]);
    $a3 = $acao(MARCA . ' reunião', ['desvio_causa_id' => $cc['id']]);
    [, $t] = $faz(['acao' => 'verificar', 'efetivo' => true, 'nota' => 'Bloqueou', 'real' => 18.1, 'meta' => 18, 'ate' => 'mar']);
    prova('"Sim" leva à etapa 7, mesmo com ação ainda aberta (a que se repete nunca conclui)', $t['etapa'] === 7 && $t['giros'][1]['efetivo'] === 1);
    [$codMud] = $faz(['acao' => 'texto', 'campo' => 'observacao', 'texto' => 'outra']);
    prova('verificada, a análise fica como a verificação a julgou', $codMud === 409);
    [, $t] = $faz(['acao' => 'desfazer_verificacao']);
    prova('desfazer a verificação volta à execução', $t['giros'][1]['efetivo'] === null && $t['etapa'] === 5);
    $faz(['acao' => 'verificar', 'efetivo' => true, 'real' => 18.1, 'meta' => 18, 'ate' => 'mar']);
    [$codSp] = $faz(['acao' => 'concluir']);
    [, $t] = $faz(['acao' => 'texto', 'campo' => 'padronizacao', 'texto' => 'Procedimento novo']);
    prova('sem padrão não conclui; com ele, etapa 8', $codSp >= 400 && $t['etapa'] === 8);
    [$codSc] = $faz(['acao' => 'concluir']);
    $faz(['acao' => 'texto', 'campo' => 'conclusao', 'texto' => 'Meta atingida']);
    [$cod, , $r] = $faz(['acao' => 'concluir']);
    prova('sem conclusão escrita não conclui; com ela, vai para o histórico', $codSc >= 400 && $cod === 200 && $r['aberto'] === null
        && count($r['anteriores']) === 1 && $r['anteriores'][0]['situacao'] === 'CONCLUIDO');
    [$codFe] = $faz(['acao' => 'texto', 'campo' => 'conclusao', 'texto' => 'mudou']);
    prova('tratamento encerrado não muda mais', $codFe === 409);
    prova('percorrer o PDCA inteiro não mudou nenhuma meta nem realizado', $valores() === $foto);

    // ── 6. Anomalia (caminho curto) e cancelamento ───────────────────────────
    [, $r] = $admin('POST', "/api/indicadores/{$ind2}/desvio", ['planejamento_id' => $planId, 'ano' => $ano]);
    $id = (int)$r['aberto']['id'];
    [, $t] = $faz(['acao' => 'tipo', 'tipo' => 'ANOMALIA']);
    prova('anomalia: caminho de 4 etapas, na 2 (causa)', $t['etapa'] === 2 && $t['etapas'] === 4);
    [, $t] = $faz(['acao' => 'causa', 'm6' => 'MAO_DE_OBRA', 'causa' => 'Padrão não treinado']);
    $cd = $t['giros'][0]['causas'][0];
    [, $t] = $faz(['acao' => 'causa_valida', 'causa_id' => $cd['id'], 'valida' => true]);
    $e3 = $t['etapa'];
    [, $t] = $faz(['acao' => 'ligar_acao', 'causa_id' => $cd['id'], 'desdobramento_id' => (int)$a1['id']]);
    $faz(['acao' => 'texto', 'campo' => 'padronizacao', 'texto' => 'Retreinar']);
    [$cod, , $r] = $faz(['acao' => 'concluir']);
    prova('anomalia: correção (3), padrão (4) e conclui sem verificação nem texto de conclusão', $e3 === 3 && $t['etapa'] === 4
        && $cod === 200 && $r['aberto'] === null);
    [, $r] = $admin('POST', "/api/indicadores/{$ind2}/desvio", ['planejamento_id' => $planId, 'ano' => $ano]);
    $id = (int)$r['aberto']['id'];
    [$codM] = $faz(['acao' => 'cancelar', 'motivo' => ' ']);
    [, , $r] = $faz(['acao' => 'cancelar', 'motivo' => 'Aberto por engano']);
    prova('cancelar exige o motivo e guarda no histórico', $codM >= 400 && $r['aberto'] === null
        && $r['anteriores'][0]['situacao'] === 'CANCELADO' && $r['anteriores'][0]['conclusao'] === 'Aberto por engano');

    // ── 7. Quem pode ─────────────────────────────────────────────────────────
    $admin('POST', "/api/indicadores/{$ind2}/desvio", ['planejamento_id' => $planId, 'ano' => $ano]);
    [$codG] = $gestor('GET', "{$url}?planejamento_id={$planId}");
    [$codG2] = $gestor('POST', $url, $abrir);
    [$codX] = $admin('GET', "/api/indicadores/999999/desvio?planejamento_id={$planId}");
    prova('quem não lê o plano não lê nem abre; indicador de fora não existe', $codG === 403 && $codG2 === 403 && $codX === 404, "{$codG} {$codG2} {$codX}");

    // ── 8. Excluir ───────────────────────────────────────────────────────────
    $giro = (int)Database::um("SELECT g.id FROM desvio_giro g JOIN desvio d ON d.id = g.desvio_id WHERE d.indicador_id = ? AND d.situacao = 'ABERTO'", [$ind2])['id'];
    [$codC, , $cruC] = $admin('POST', '/api/comentarios', ['planejamento_id' => $planId, 'ref_tipo' => 'DESVIO', 'ref_id' => $giro, 'texto' => 'anexo']);
    [$codC2] = $admin('POST', '/api/comentarios', ['planejamento_id' => $planId, 'ref_tipo' => 'DESVIO', 'ref_id' => 999999, 'texto' => 'x']);
    prova('a observação aceita comentário e anexo, só em giro deste plano', $codC === 200 && $codC2 >= 400, "{$codC} {$codC2} " . substr($cruC, 0, 120));
    Database::executar('DELETE FROM desdobramento WHERE id = ?', [(int)$a1['id']]);
    [, $l] = $admin('GET', "{$url}?planejamento_id={$planId}");
    prova('excluir a ação no Plano de ação só tira o vínculo', $l['anteriores'] !== []
        && count($l['anteriores'][0]['giros'][0]['causas'][0]['acoes']) === 1);
    $admin('POST', "/api/indicadores/{$ind2}/excluir", ['planejamento_id' => $planId]);
    prova('excluir o indicador leva os tratamentos e os anexos dele',
        !Database::um('SELECT id FROM desvio WHERE indicador_id = ?', [$ind2])
        && !Database::um("SELECT id FROM comentario WHERE ref_tipo = 'DESVIO' AND ref_id = ?", [$giro]));
} finally {
    limparCenario();
}
prova('o cenário de prova foi apagado e o banco voltou ao que era', $fotoTudo() === $antesTudo, json_encode(array_diff_assoc($fotoTudo(), $antesTudo)));

echo "\n" . $ok . ' ✓ / ' . count($bad) . " ✗\n";
foreach ($bad as $b) {
    echo "  ✗ {$b}\n";
}
exit($bad ? 1 : 0);
