<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Email;
use App\Core\Json;
use App\Services\Avisos;
use App\Services\Consolidacao;
use App\Services\Metas;
use App\Services\PlanosDeAcao;
use App\Services\Projecao;

/**
 * Fase 6 — painéis (negócio, corporativo e consolidado) e relatório de
 * status da reunião por período/negócio (tela, impressão e Excel).
 */
class RelatorioController
{
    /**
     * Painel consolidado do ciclo: uma linha por planejamento visível ao
     * usuário (controladoria/direção: todos + corporativo; gestor: os seus).
     */
    public function painel(): void
    {
        $u = Auth::exigirLogin();
        $cicloId = (int)($_GET['ciclo_id'] ?? 0);
        $ciclo = $cicloId ? Database::um('SELECT * FROM ciclo WHERE id = ?', [$cicloId]) : null;
        if (!$ciclo) {
            Json::erro('Informe o ciclo.');
        }

        $horizontes = (int)(Database::um(
            'SELECT COUNT(*) n FROM horizonte WHERE ciclo_id = ?', [$cicloId]
        )['n'] ?? 0);
        $drivers = (int)(Database::um('SELECT COUNT(*) n FROM driver WHERE ativo = 1')['n'] ?? 0);
        $eixos   = (int)(Database::um('SELECT COUNT(*) n FROM eixo WHERE ativo = 1')['n'] ?? 0);
        $celulasTotal = $horizontes * $drivers * ($eixos + 1);

        $escopo = Auth::escopoNegocios($u);
        // Atraso e status de projeto são derivados e só se acertam quando
        // alguém lê: sem isto, o painel da direção contava zero atraso até
        // alguém abrir a seção Projetos, e os números mudavam sozinhos depois
        Consolidacao::reconciliarCiclo($cicloId, $escopo);
        $sqlNeg = "SELECT id, CONCAT(cod_negocio, ' - ', nome) AS rotulo
                   FROM negocio WHERE ativo = 1";
        if ($escopo !== null) {
            $negocios = $escopo
                ? Database::todos(
                    "$sqlNeg AND id IN (" . implode(',', array_fill(0, count($escopo), '?')) . ")
                     ORDER BY CAST(cod_negocio AS UNSIGNED), nome",
                    $escopo
                )
                : [];
        } else {
            $negocios = Database::todos("$sqlNeg ORDER BY CAST(cod_negocio AS UNSIGNED), nome");
        }

        $linhas = [];
        if (Auth::veTudo($u)) {
            $linhas[] = $this->linhaPainel($cicloId, null, 'Corporativo', $celulasTotal);
        }
        foreach ($negocios as $n) {
            $linhas[] = $this->linhaPainel($cicloId, (int)$n['id'], $n['rotulo'], $celulasTotal);
        }

        // ── A projeção de resultados no Painel (fatia 4 do tema 13) ─────────
        // A ROL e o resultado líquido de cada negócio: o que o ano vai dar e o
        // que o negócio propõe para o seguinte. É o primeiro número financeiro
        // de verdade nesta tela — o envelope de capital some em R$ 0 enquanto
        // ninguém lança investimento.
        $fech = Database::um('SELECT * FROM dre_fechamento ORDER BY ano DESC LIMIT 1');
        $resumo = [];
        if ($fech) {
            $ids = array_values(array_filter(array_map(
                static fn ($l) => $l['negocio_id'],
                $linhas
            )));
            $resumo = Projecao::resumoDosNegocios(
                $ids,
                (int)$fech['ano'],
                (int)$fech['mes_fechado_ate'],
                (int)$fech['ano'] + 1
            );
        }
        foreach ($linhas as $i => $l) {
            $r = $resumo[(int)($l['negocio_id'] ?? 0)] ?? null;
            $linhas[$i]['projecao_rol'] = $r ? ($r['projecao']['3'] ?? null) : null;
            $linhas[$i]['proposta_rol'] = $r ? ($r['proposta']['3'] ?? null) : null;
            $linhas[$i]['projecao_liquido'] = $r ? ($r['projecao'][Projecao::LINHA_RESULTADO] ?? null) : null;
            $linhas[$i]['proposta_liquido'] = $r ? ($r['proposta'][Projecao::LINHA_RESULTADO] ?? null) : null;
            $linhas[$i]['modo_projecao'] = $r['modo'] ?? null;
            // Despesas com Pessoal abaixo do mínimo (pedido do cliente,
            // 2026-11-23): o ⚠ da Projeção aparece também aqui.
            $linhas[$i]['pessoal_alertas'] = $r['pessoal_alertas'] ?? [];
        }

        // O Corporativo é a soma dos negócios com DRE — a mesma conta da tela de
        // Projeção em modo Corporativo. Entra DEPOIS de os negócios estarem
        // preenchidos e FORA das somas abaixo: o consolidado do cartão já é a
        // soma dos negócios, e contar a linha do Corporativo de novo o dobraria.
        $porNegocio = array_values(array_filter($linhas, static fn ($l) => $l['negocio_id'] !== null));
        foreach ($linhas as $i => $l) {
            if ($l['negocio_id'] !== null) {
                continue;
            }
            $comDre = array_filter($porNegocio, static fn ($x) => $x['projecao_rol'] !== null);
            $linhas[$i]['pessoal_alertas'] = array_merge(...array_map(
                static fn ($x) => $x['pessoal_alertas'] ?? [],
                array_values($porNegocio) ?: [[]]
            ));
            if ($comDre) {
                foreach (['projecao_rol', 'proposta_rol', 'projecao_liquido', 'proposta_liquido'] as $campo) {
                    $linhas[$i][$campo] = array_sum(array_map(
                        static fn ($x) => (float)($x[$campo] ?? 0),
                        $comDre
                    ));
                }
            }
        }

        $somaProj = static fn (string $campo) => array_sum(array_map(
            static fn ($l) => (float)($l[$campo] ?? 0),
            array_filter($linhas, static fn ($l) => $l['negocio_id'] !== null)
        ));

        $consolidado = [
            'cascata_feito' => array_sum(array_column($linhas, 'cascata_feito')),
            'cascata_total' => $celulasTotal * max(1, count($linhas)),
            'projetos'      => array_sum(array_column($linhas, 'projetos')),
            'atrasados'     => array_sum(array_column($linhas, 'atrasados')),
            'concluidos'    => array_sum(array_column($linhas, 'concluidos')),
            'envelope'      => array_sum(array_column($linhas, 'envelope')),
            'comprometido'  => array_sum(array_column($linhas, 'comprometido')),
            'ancoras'       => array_sum(array_column($linhas, 'ancoras')),
            'projecao_rol'     => $somaProj('projecao_rol'),
            'proposta_rol'     => $somaProj('proposta_rol'),
            'projecao_liquido' => $somaProj('projecao_liquido'),
            'proposta_liquido' => $somaProj('proposta_liquido'),
            // Quantos negócios têm DRE carregada: sem isto, um consolidado
            // parcial (dois negócios de onze) se leria como o total da
            // cooperativa. O número aparece na tela ao lado do valor.
            'com_projecao'     => count(array_filter(
                $linhas,
                static fn ($l) => $l['negocio_id'] !== null && $l['projecao_rol'] !== null
            )),
            'ano_projecao'     => $fech ? (int)$fech['ano'] : null,
            'ano_proposta'     => $fech ? (int)$fech['ano'] + 1 : null,
            'mes_fechado_ate'  => $fech ? (int)$fech['mes_fechado_ate'] : null,
        ];

        Json::ok(['ciclo' => $ciclo, 'linhas' => $linhas, 'consolidado' => $consolidado]);
    }

    private function linhaPainel(int $cicloId, ?int $negocioId, string $rotulo, int $celulasTotal): array
    {
        $plan = Database::um(
            $negocioId === null
                ? "SELECT id FROM planejamento WHERE ciclo_id = ? AND escopo = 'CORPORATIVO'"
                : 'SELECT id FROM planejamento WHERE ciclo_id = ? AND negocio_id = ?',
            $negocioId === null ? [$cicloId] : [$cicloId, $negocioId]
        );
        $base = [
            'negocio_id' => $negocioId, 'rotulo' => $rotulo,
            'planejamento_id' => $plan ? (int)$plan['id'] : null,
            'cascata_feito' => 0, 'cascata_total' => $celulasTotal,
            'projetos' => 0, 'atrasados' => 0, 'concluidos' => 0, 'andamento' => 0,
            'envelope' => 0.0, 'comprometido' => 0.0, 'ancoras' => 0,
        ];
        if (!$plan) {
            return $base;
        }
        $pid = (int)$plan['id'];
        $conta = fn(string $sql) => (int)(Database::um($sql, [$pid])['n'] ?? 0);

        $base['cascata_feito'] = $conta('SELECT COUNT(*) n FROM cascata_escolha WHERE planejamento_id = ?');
        $base['projetos']   = $conta("SELECT COUNT(*) n FROM projeto WHERE planejamento_id = ? AND status <> 'CANCELADO'");
        $base['concluidos'] = $conta("SELECT COUNT(*) n FROM projeto WHERE planejamento_id = ? AND status = 'CONCLUIDO'");
        $base['andamento']  = $conta("SELECT COUNT(*) n FROM projeto WHERE planejamento_id = ? AND status = 'EM_ANDAMENTO'");
        // Atraso do projeto ou de qualquer desdobramento dele
        $base['atrasados'] = (int)(Database::um(
            "SELECT COUNT(DISTINCT p.id) n FROM projeto p
             LEFT JOIN desdobramento d ON d.projeto_id = p.id
             WHERE p.planejamento_id = ?
               AND (p.status = 'ATRASADO' OR d.status = 'ATRASADO')",
            [$pid]
        )['n'] ?? 0);
        $base['envelope'] = (float)(Database::um(
            'SELECT COALESCE(SUM(valor_limite), 0) v FROM envelope_capital WHERE planejamento_id = ?',
            [$pid]
        )['v'] ?? 0);
        $base['comprometido'] = (float)(Database::um(
            "SELECT COALESCE(SUM(valor), 0) v FROM investimento
             WHERE planejamento_id = ? AND situacao IN ('APROVADO', 'EXECUTADO', 'AUDITADO')",
            [$pid]
        )['v'] ?? 0);
        $base['ancoras'] = $conta('SELECT COUNT(*) n FROM indicador WHERE planejamento_id = ? AND metrica_ancora = 1');
        return $base;
    }

    /** Relatório de status em JSON (a tela renderiza; imprimir gera o PDF). */
    public function relatorio(): void
    {
        Json::ok($this->dadosRelatorio());
    }

    /** Exportação Excel (tabela HTML com content-type .xls — sem dependências). */
    public function exportar(): void
    {
        $r = $this->dadosRelatorio();
        $esc = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
        $num = fn($v) => $v === null ? '' : number_format((float)$v, 2, ',', '.');

        $html = '<html><head><meta charset="UTF-8"></head><body>';
        $html .= '<h2>Relatório de Status — ' . $esc($r['rotulo']) . '</h2>';
        $html .= '<p>Ciclo ' . $esc($r['ciclo']['nome']) . ' · Período ' . $esc($r['periodo']['de'])
            . ' a ' . $esc($r['periodo']['ate']) . '</p>';

        $html .= '<h3>Metas e indicadores</h3><table border="1"><tr><th>Indicador</th><th>Unidade</th><th>Horizonte</th><th>Âncora</th>';
        foreach ($r['anos'] as $ano) {
            $html .= "<th>Meta $ano</th><th>Real $ano</th>";
        }
        $html .= '</tr>';
        foreach ($r['indicadores'] as $i) {
            $html .= '<tr><td>' . $esc($i['nome']) . '</td><td>' . $esc($i['unidade']) . '</td><td>'
                . $esc($i['horizonte_nome'] ?? '—') . '</td><td>' . ($i['metrica_ancora'] ? 'Sim' : '') . '</td>';
            $metas = array_column($i['metas'], 'valor', 'ano');
            $reais = array_column($i['reais'], 'valor', 'ano');
            foreach ($r['anos'] as $ano) {
                $html .= '<td>' . $num($metas[$ano] ?? null) . '</td><td>' . $num($reais[$ano] ?? null) . '</td>';
            }
            $html .= '</tr>';
        }
        $html .= '</table>';

        $html .= '<h3>Projetos</h3><table border="1"><tr><th>Projeto</th><th>Ano</th><th>Responsável</th>
            <th>Prazo</th><th>Status</th><th>Progresso médio (%)</th></tr>';
        foreach ($r['projetos'] as $p) {
            $html .= '<tr><td>' . $esc($p['titulo']) . '</td><td>' . $esc($p['ano']) . '</td><td>'
                . $esc($p['responsavel']) . '</td><td>' . $esc($p['prazo']) . '</td><td>'
                . $esc($p['status']) . '</td><td>' . $esc($p['progresso']) . '</td></tr>';
        }
        $html .= '</table>';

        $html .= '<h3>Capital</h3><table border="1"><tr><th>Horizonte</th><th>Envelope (R$)</th><th>Comprometido (R$)</th></tr>';
        foreach ($r['capital'] as $c) {
            $html .= '<tr><td>' . $esc($c['horizonte']) . '</td><td>' . $num($c['envelope'])
                . '</td><td>' . $num($c['comprometido']) . '</td></tr>';
        }
        $html .= '</table>';

        $html .= '<h3>Decisões de investimento no período</h3><table border="1"><tr><th>Data</th><th>Investimento</th><th>Situação</th><th>Valor (R$)</th><th>Critério</th></tr>';
        foreach ($r['decisoes'] as $d) {
            $html .= '<tr><td>' . $esc($d['decisao_data']) . '</td><td>' . $esc($d['descricao'])
                . '</td><td>' . $esc($d['situacao']) . '</td><td>' . $num($d['valor'])
                . '</td><td>' . $esc($d['decisao_criterio']) . '</td></tr>';
        }
        $html .= '</table>';

        $html .= '<h3>Comentários do período</h3><table border="1"><tr><th>Data</th>'
            . '<th>Referência</th><th>Comentário</th><th>Anexos</th><th>Autor</th></tr>';
        foreach ($r['comentarios'] as $d) {
            $html .= '<tr><td>' . $esc($d['data_reg']) . '</td><td>' . $esc($d['referencia'])
                . '</td><td>' . $esc($d['texto']) . '</td><td>' . (int)($d['anexos'] ?? 0)
                . '</td><td>' . $esc($d['autor']) . '</td></tr>';
        }
        $html .= '</table></body></html>';

        $arquivo = 'relatorio-status-' . preg_replace('/[^a-z0-9]+/i', '-', $r['rotulo'])
            . '-' . $r['periodo']['ate'] . '.xls';
        header('Content-Type: application/vnd.ms-excel; charset=UTF-8');
        header('Content-Disposition: attachment; filename="' . $arquivo . '"');
        echo "\u{FEFF}" . $html; // BOM: acentuação correta no Excel
        exit;
    }

    /**
     * As AÇÕES SEM RESPONSÁVEL do relatório do disparo, uma a uma (cliente, 2026-12-04: "quais são as
     * ações que totalizam 29 sem a definição de responsável? quais negócios e projetos?").
     *
     * O critério é o MESMO de `Avisos::carteira`: ação sem usuário do sistema ligado
     * (`quem_usuario_id` vazio), em todos os planejamentos — a mesma consulta que lista as ações
     * abertas no e-mail do relatório (`Avisos::acoesSemUsuario`). As que o GESTOR do negócio cobra
     * (`Avisos::gestoresPorNegocio`, 2026-12-24) têm responsável: vão para a segunda tabela.
     *
     * Só ADMIN; só leitura. Uma página simples, para abrir no navegador e copiar.
     */
    public function acoesSemResponsavel(): void
    {
        $u = Auth::exigirLogin();
        if (($u['perfil'] ?? '') !== 'ADMIN') {
            Json::erro('Só administradores veem esta lista.', 403);
        }
        $todas = Avisos::acoesSemUsuario();
        $linhas = array_filter($todas, static fn($a) => !$a['gestores']);
        $doGestor = array_filter($todas, static fn($a) => (bool)$a['gestores']);
        $esc = static fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
        $rotulo = [
            'NAO_INICIADO' => 'Não iniciada', 'EM_ANDAMENTO' => 'Em andamento', 'CONCLUIDO' => 'Concluída',
            'ATRASADO' => 'Atrasada', 'CANCELADO' => 'Cancelada', 'PAUSADO' => 'Pausada',
            'AGUARDANDO_VALIDACAO' => 'Aguardando validação',
        ];
        $porNegocio = [];
        foreach ($linhas as $l) {
            $porNegocio[$l['negocio']] = ($porNegocio[$l['negocio']] ?? 0) + 1;
        }
        $html = '<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Ações sem responsável</title>'
            . '<style>body{font-family:Arial,sans-serif;font-size:14px;margin:20px;color:#1b1f24}'
            . 'table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccd6d1;padding:4px 8px;text-align:left;vertical-align:top}'
            . 'th{background:#0b4d2b;color:#fff}tr:nth-child(even) td{background:#f4f8f6}h1{font-size:20px;color:#0b4d2b}</style></head><body>'
            . '<h1>Ações sem responsável — ' . count($linhas) . '</h1>'
            . '<p>O mesmo critério do relatório do disparo, em todos os planejamentos: "Quem?" em branco, ou com um nome que '
            . 'não é usuário num plano sem gestor cadastrado. Gerado em ' . $esc(date('d/m/Y H:i')) . '.</p><p>';
        foreach ($porNegocio as $neg => $n) {
            $html .= $esc($neg) . ': <strong>' . $n . '</strong> &nbsp; ';
        }
        $tabela = static function (array $linhas, bool $comGestor) use ($esc, $rotulo): string {
            $h = '<table><tr><th>Negócio</th>' . ($comGestor ? '<th>Gestor que cobra</th>' : '') . '<th>Ciclo</th><th>Projeto</th>'
                . '<th>Frente</th><th>Ação</th><th>Nome digitado em "Quem?"</th><th>Situação</th><th>Prazo</th></tr>';
            foreach ($linhas as $l) {
                $h .= '<tr><td>' . $esc($l['negocio']) . '</td>'
                    . ($comGestor ? '<td>' . $esc(implode(', ', $l['gestores'])) . '</td>' : '')
                    . '<td>' . $esc($l['ciclo']) . '</td><td>' . $esc($l['projeto'])
                    . '</td><td>' . $esc($l['frente'] ?? '') . '</td><td>' . $esc($l['acao']) . '</td><td>'
                    . $esc($l['quem_digitado'] ?? '— vazio —') . '</td><td>' . $esc($rotulo[$l['status']] ?? $l['status'])
                    . '</td><td>' . ($l['data_fim'] ? $esc(date('d/m/Y', strtotime($l['data_fim']))) : '') . '</td></tr>';
            }
            return $h . '</table>';
        };
        $html .= '</p>' . $tabela($linhas, false);
        if ($doGestor) {
            $html .= '<h1>Cobradas pelo gestor do negócio — ' . count($doGestor) . '</h1><p>Quem executa não é usuário do sistema: '
                . 'o gestor responde pela ação e recebe os avisos.</p>' . $tabela($doGestor, true);
        }
        $html .= '</body></html>';
        header('Content-Type: text/html; charset=UTF-8');
        header('Cache-Control: no-store');
        echo $html;
        exit;
    }

    /** Todos os planos de ação, de todos os negócios, em .xlsx (`PlanosDeAcao`). Só ADMIN; só leitura. */
    public function planosDeAcao(): void
    {
        $u = Auth::exigirLogin();
        if (($u['perfil'] ?? '') !== 'ADMIN') {
            Json::erro('Só administradores baixam os planos de ação de todos os negócios.', 403);
        }
        $xlsx = PlanosDeAcao::xlsx();
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="planos-de-acao-' . date('Y-m-d') . '.xlsx"');
        header('Content-Length: ' . strlen($xlsx));
        header('Cache-Control: no-store');
        echo $xlsx;
        exit;
    }

    private function dadosRelatorio(): array
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        $plan = Auth::exigirAcessoPlanejamento($planId);
        // Mesmo motivo do painel: o relatório imprimia "0 ações atrasadas"
        // enquanto a seção Projetos, aberta em seguida, mostrava as atrasadas
        Consolidacao::reconciliar($planId);

        $hoje = date('Y-m-d');
        $de  = preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['de'] ?? '') ? $_GET['de'] : date('Y-m-d', strtotime('-30 days'));
        $ate = preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['ate'] ?? '') ? $_GET['ate'] : $hoje;

        $ciclo = Database::um('SELECT * FROM ciclo WHERE id = ?', [(int)$plan['ciclo_id']]);
        $rotulo = $plan['escopo'] === 'CORPORATIVO'
            ? 'Corporativo'
            : (Database::um(
                "SELECT CONCAT(cod_negocio, ' - ', nome) r FROM negocio WHERE id = ?",
                [(int)$plan['negocio_id']]
            )['r'] ?? '');

        $anos = range((int)$ciclo['ano_base'], (int)$ciclo['ano_fim']);

        $indicadores = Database::todos(
            'SELECT i.*, h.nome AS horizonte_nome
             FROM indicador i LEFT JOIN horizonte h ON h.id = i.horizonte_id
             WHERE i.planejamento_id = ? ORDER BY i.ordem, i.metrica_ancora DESC, i.nome',
            [$planId]
        );
        // Pela regra única (`App\Services\Metas`), a mesma de Metas e da Matriz
        // de Execução: o relatório imprime o ano JÁ AGREGADO a partir dos meses,
        // e não a linha de um mês qualquer. Eram duas consultas por indicador,
        // dentro do laço.
        $indicadores = Metas::anexarSeries($indicadores);

        $projetos = Database::todos(
            "SELECT p.id, p.titulo, p.ano, p.responsavel, p.status, p.classificacao,
                    COALESCE(
                      CONCAT(DATE_FORMAT(p.data_inicio, '%d/%m/%Y'), ' a ', DATE_FORMAT(p.data_fim, '%d/%m/%Y')),
                      CONCAT('a partir de ', DATE_FORMAT(p.data_inicio, '%d/%m/%Y')),
                      CONCAT('até ', DATE_FORMAT(p.data_fim, '%d/%m/%Y')),
                      p.prazo, ''
                    ) AS prazo,
                    h.nome AS horizonte_nome,
                    -- Ação cancelada fica fora da média (a mesma regra da tela
                    -- Projetos): contá-la como 0% puxava o percentual do projeto
                    -- para baixo por trabalho que ninguém vai fazer. Sem ação
                    -- viva o AVG é NULL e o COALESCE devolve 0.
                    COALESCE(ROUND(AVG(CASE WHEN d.status <> 'CANCELADO' THEN d.progresso END)), 0) AS progresso,
                    SUM(d.status = 'ATRASADO') AS desdobramentos_atrasados
             FROM projeto p
             LEFT JOIN horizonte h ON h.id = p.horizonte_id
             LEFT JOIN desdobramento d ON d.projeto_id = p.id
             WHERE p.planejamento_id = ? AND p.status <> 'CANCELADO'
             GROUP BY p.id
             ORDER BY p.ano, p.id",
            [$planId]
        );

        $capital = Database::todos(
            "SELECT h.nome AS horizonte,
                    COALESCE(e.valor_limite, 0) AS envelope,
                    COALESCE((SELECT SUM(i.valor) FROM investimento i
                              WHERE i.planejamento_id = ? AND i.horizonte_id = h.id
                                AND i.situacao IN ('APROVADO', 'EXECUTADO', 'AUDITADO')), 0) AS comprometido
             FROM horizonte h
             LEFT JOIN envelope_capital e ON e.horizonte_id = h.id AND e.planejamento_id = ?
             WHERE h.ciclo_id = ? ORDER BY h.ordem, h.ano_inicio",
            [$planId, $planId, (int)$plan['ciclo_id']]
        );

        $decisoes = Database::todos(
            "SELECT descricao, situacao, valor, decisao_data, decisao_criterio
             FROM investimento
             WHERE planejamento_id = ? AND decisao_data BETWEEN ? AND ?
             ORDER BY decisao_data, id",
            [$planId, $de, $ate]
        );

        // Comentários do período com o rótulo da referência (projeto/5W2H/
        // investimento/cascata). Sucederam o diário de bordo — os registros
        // antigos atravessaram na migração, então a série histórica continua.
        // `criado_em` é DATETIME: o `BETWEEN` precisa do dia inteiro do fim,
        // senão tudo que foi comentado depois da meia-noite da data final
        // ficava de fora do relatório.
        $comentarios = Database::todos(
            "SELECT DATE(c.criado_em) AS data_reg, c.texto,
                    COALESCE(u.nome, ?) AS autor,
                    (SELECT COUNT(*) FROM comentario_anexo a WHERE a.comentario_id = c.id) AS anexos,
                    CASE c.ref_tipo
                      WHEN 'PROJETO' THEN CONCAT('Projeto: ', COALESCE(p.titulo, '?'))
                      WHEN 'DESDOBRAMENTO' THEN CONCAT('5W2H: ', COALESCE(dd.o_que, '?'))
                      WHEN 'INVESTIMENTO' THEN CONCAT('Investimento: ', COALESCE(i.descricao, '?'))
                      WHEN 'CASCATA' THEN CONCAT('Cascata: ', COALESCE(LEFT(ce.escolha, 80), '?'))
                      ELSE c.ref_tipo
                    END AS referencia
             FROM comentario c
             LEFT JOIN usuario u ON u.id = c.autor_id
             LEFT JOIN projeto p ON c.ref_tipo = 'PROJETO' AND p.id = c.ref_id
             LEFT JOIN desdobramento dd ON c.ref_tipo = 'DESDOBRAMENTO' AND dd.id = c.ref_id
             LEFT JOIN projeto pd ON pd.id = dd.projeto_id
             LEFT JOIN investimento i ON c.ref_tipo = 'INVESTIMENTO' AND i.id = c.ref_id
             LEFT JOIN cascata_escolha ce ON c.ref_tipo = 'CASCATA' AND ce.id = c.ref_id
             WHERE DATE(c.criado_em) BETWEEN ? AND ?
               AND (
                 (c.ref_tipo = 'PROJETO' AND p.planejamento_id = ?)
                 OR (c.ref_tipo = 'DESDOBRAMENTO' AND pd.planejamento_id = ?)
                 OR (c.ref_tipo = 'INVESTIMENTO' AND i.planejamento_id = ?)
                 OR (c.ref_tipo = 'CASCATA' AND ce.planejamento_id = ?)
               )
             ORDER BY c.criado_em DESC, c.id DESC",
            // O rótulo do autor removido vem primeiro: o `?` dele está no
            // SELECT, antes de todos os do WHERE.
            [UsuarioController::SEM_USUARIO, $de, $ate, $planId, $planId, $planId, $planId]
        );

        return [
            'planejamento' => $plan,
            'rotulo'       => $rotulo,
            'ciclo'        => $ciclo,
            'periodo'      => ['de' => $de, 'ate' => $ate],
            'anos'         => $anos,
            'indicadores'  => $indicadores,
            'projetos'     => $projetos,
            'capital'      => $capital,
            'decisoes'     => $decisoes,
            'comentarios'  => $comentarios,
        ];
    }

    /**
     * Dispara na hora os avisos por e-mail (o mesmo que o agendamento diário
     * faria). Útil para conferir a configuração de e-mail e para o caso de o
     * agendamento ainda não estar ligado.
     *
     * Aqui o disparo é FORÇADO: quem clica é um ADMIN, na tela, querendo o
     * e-mail agora — se o botão respondesse "já enviado" e não fizesse nada, não
     * haveria caminho nenhum para reenviar um aviso que a pessoa apagou, nem
     * para conferir o conteúdo depois de corrigir uma ação. A trava de
     * duplicidade de `envio_email` continua valendo onde ela protege de verdade:
     * no agendamento, que roda sozinho e sem ninguém olhando.
     */
    public function despacharAvisos(): void
    {
        Auth::exigirAdministrador();
        if (!Email::configurado()) {
            Json::erro('Envio de e-mail não configurado — defina EMAIL_API_CHAVE (ou SMTP_HOST) e SMTP_REMETENTE no ambiente.');
        }
        try {
            Json::ok(Avisos::despachar('auto', null, true));
        } catch (\Throwable $e) {
            // A exceção do SMTP carrega host, banner e motivo da recusa de AUTH:
            // fica no log do servidor, como no resto do sistema
            error_log('ERRO SMTP: ' . $e->getMessage());
            Json::erro('Falha ao enviar os avisos. Confira o log do servidor.');
        }
    }

    /** Últimas reuniões registradas, da mais recente para a mais antiga. */
    public function listarReunioes(): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        Auth::exigirAcessoPlanejamento($planId);
        Json::ok(Database::todos(
            'SELECT r.*, COALESCE(u.nome, ?) AS autor
             FROM reuniao r LEFT JOIN usuario u ON u.id = r.autor_id
             WHERE r.planejamento_id = ?
             ORDER BY r.data_reuniao DESC, r.id DESC
             LIMIT 20',
            [UsuarioController::SEM_USUARIO, $planId]
        ));
    }

    /**
     * Ata leve da reunião de acompanhamento: quando foi, quem estava, o que se
     * decidiu e o que ficou combinado. O período é o mesmo do relatório que
     * serviu de pauta, para a ata poder ser relida junto com os números.
     */
    public function salvarReuniao(?int $id = null): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        $u = Auth::exigirLogin();
        Auth::exigirEdicaoPlanejamento($planId);

        $data = $this->dataValida($d['data_reuniao'] ?? '', 'Informe a data da reunião.');
        $de = $this->dataValida($d['periodo_de'] ?? '', 'Informe o início do período discutido.');
        $ate = $this->dataValida($d['periodo_ate'] ?? '', 'Informe o fim do período discutido.');
        if ($ate < $de) {
            Json::erro('O fim do período não pode ser anterior ao início.');
        }
        $decisoes = trim($d['decisoes'] ?? '');
        if ($decisoes === '') {
            Json::erro('Registre o que foi decidido na reunião.');
        }
        $params = [
            $data, $de, $ate,
            trim($d['participantes'] ?? ''),
            $decisoes,
            trim($d['proximos_passos'] ?? ''),
        ];
        if ($id) {
            if (!Database::um('SELECT id FROM reuniao WHERE id = ? AND planejamento_id = ?', [$id, $planId])) {
                Json::erro('Reunião não encontrada neste planejamento.', 404);
            }
            Database::executar(
                'UPDATE reuniao SET data_reuniao = ?, periodo_de = ?, periodo_ate = ?,
                   participantes = ?, decisoes = ?, proximos_passos = ? WHERE id = ?',
                [...$params, $id]
            );
        } else {
            $id = (int)Database::executar(
                'INSERT INTO reuniao (data_reuniao, periodo_de, periodo_ate, participantes,
                   decisoes, proximos_passos, planejamento_id, autor_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [...$params, $planId, (int)$u['id']]
            );
        }
        Json::ok(['id' => $id]);
    }

    public function excluirReuniao(int $id): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        if (!Database::um('SELECT id FROM reuniao WHERE id = ? AND planejamento_id = ?', [$id, $planId])) {
            Json::erro('Reunião não encontrada neste planejamento.', 404);
        }
        Database::executar('DELETE FROM reuniao WHERE id = ?', [$id]);
        Json::ok();
    }

    private function dataValida(string $valor, string $mensagem): string
    {
        $valor = trim($valor);
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $valor)) {
            Json::erro($mensagem);
        }
        return $valor;
    }
}
