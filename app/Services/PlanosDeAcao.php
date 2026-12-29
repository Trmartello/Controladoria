<?php

namespace App\Services;

use App\Core\Database;

/**
 * TODOS os planos de ação, de todos os negócios, para a planilha de Excel (cliente, 2026-12-29: "Liste para mim todos os
 * planos de ação de cada negócio em uma planilha de Excel").
 *
 * Uma linha por AÇÃO; o projeto sem ação e a frente sem ação também saem, com a coluna da ação em branco, porque são
 * parte do plano e sumir com eles esconderia o que falta detalhar. Quem lê o status já o encontra reconciliado
 * (`Consolidacao`), como na tela Plano de ação.
 */
class PlanosDeAcao
{
    public const STATUS_ACAO = [
        'NAO_INICIADO' => 'No prazo', 'EM_ANDAMENTO' => 'Em andamento', 'ATRASADO' => 'Atrasada',
        'AGUARDANDO_VALIDACAO' => 'Aguardando validação', 'PAUSADO' => 'Pausada', 'CONCLUIDO' => 'Concluída', 'CANCELADO' => 'Cancelada',
    ];
    private const STATUS_PROJETO = [
        'NAO_INICIADO' => 'Não iniciado', 'EM_ANDAMENTO' => 'Em andamento', 'CONCLUIDO' => 'Concluído',
        'ATRASADO' => 'Atrasado', 'CANCELADO' => 'Cancelado',
    ];
    private const PRIORIDADE = ['ALTA' => 'Alta', 'MEDIA' => 'Média', 'BAIXA' => 'Baixa'];
    private const DIA = [1 => 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

    private const COLUNAS = [
        ['Negócio', 'texto', 24], ['Ciclo', 'texto', 13], ['Projeto', 'texto', 38], ['Tipo', 'texto', 13], ['Ano', 'ano', 8],
        ['Responsável do projeto', 'texto', 22], ['Situação do projeto', 'texto', 15], ['Frente', 'texto', 32],
        ['Ação (o quê)', 'texto', 48], ['Por quê', 'texto', 32], ['Quem', 'texto', 22], ['Quem responde', 'texto', 24],
        ['Início', 'data', 12], ['Prazo', 'data', 12], ['Repetição', 'texto', 24], ['Onde', 'texto', 18], ['Como', 'texto', 42],
        ['Quanto (R$)', 'valor', 15], ['Situação da ação', 'texto', 16], ['Prioridade', 'texto', 11], ['Progresso', 'pct', 11],
        ['Concluída em', 'data', 13],
    ];

    /** O arquivo .xlsx pronto: Resumo, Todas as ações e uma aba por negócio que tem plano. */
    public static function xlsx(): string
    {
        $negocios = self::negocios();
        foreach ($negocios as $n) {
            foreach ($n['planos'] as $planId) {
                Consolidacao::reconciliar($planId);
            }
        }
        $linhas = self::linhas();
        $quando = date('d/m/Y H:i');
        $abas = [self::resumo($negocios, $linhas, $quando)];
        $abas[] = self::abaAcoes('Todas as ações', "Planos de ação — todos os negócios · {$quando}", array_merge([], ...array_values($linhas)));
        foreach ($negocios as $chave => $n) {
            if (!empty($linhas[$chave])) {
                $abas[] = self::abaAcoes($n['nome'], "Plano de ação — {$n['nome']} · {$quando}", $linhas[$chave]);
            }
        }
        return Planilha::xlsx($abas);
    }

    private static function abaAcoes(string $nome, string $titulo, array $linhas): array
    {
        return ['nome' => $nome, 'titulo' => $titulo, 'colunas' => self::COLUNAS, 'linhas' => array_column($linhas, 'celulas')];
    }

    /** Todo negócio ativo aparece, mesmo sem plano; mais o Corporativo e as áreas que têm planejamento. */
    private static function negocios(): array
    {
        $lista = [];
        foreach (Database::todos(
            "SELECT pl.id AS plano, pl.escopo, COALESCE(pl.negocio_id, n.id) AS negocio_id, pl.area_interna_id, n.ativo, n.cod_negocio,
                    COALESCE(CONCAT(n.cod_negocio, ' - ', n.nome),
                             CASE WHEN pl.escopo = 'AREA' THEN CONCAT('Corporativo · ', ai.nome) END, 'Corporativo') AS nome,
                    (SELECT COUNT(*) FROM projeto p WHERE p.planejamento_id = pl.id) AS projetos
               FROM (SELECT id, escopo, negocio_id, area_interna_id FROM planejamento
                     UNION ALL SELECT NULL, 'NEGOCIO', id, NULL FROM negocio) pl
               LEFT JOIN negocio n ON n.id = pl.negocio_id
               LEFT JOIN area_interna ai ON ai.id = pl.area_interna_id
              ORDER BY n.id IS NULL, CAST(n.cod_negocio AS UNSIGNED), n.nome, ai.nome"
        ) as $l) {
            $chave = self::chave($l);
            $lista[$chave] ??= ['nome' => $l['nome'], 'negocio_id' => (int)$l['negocio_id'], 'ativo' => (bool)($l['ativo'] ?? true), 'projetos' => 0, 'planos' => []];
            $lista[$chave]['projetos'] += (int)$l['projetos'];
            if ($l['plano'] !== null) {
                $lista[$chave]['planos'][] = (int)$l['plano'];
            }
        }
        return array_filter($lista, static fn($n) => $n['ativo'] || $n['projetos'] > 0);
    }

    private static function chave(array $l): string
    {
        return $l['escopo'] . ':' . (int)($l['escopo'] === 'AREA' ? $l['area_interna_id'] : $l['negocio_id']);
    }

    /** @return array<string, array<int, array>> chave do negócio → linhas */
    private static function linhas(): array
    {
        $gestores = Avisos::gestoresPorNegocio();
        $periodos = [];
        foreach (Database::todos('SELECT desdobramento_id, data_inicio, data_fim FROM desdobramento_periodo ORDER BY data_fim, id') as $p) {
            $periodos[(int)$p['desdobramento_id']][] = self::periodo($p['data_inicio'], $p['data_fim']);
        }
        $saida = [];
        // A primeira parte traz as ações (e o projeto vazio, pelo LEFT JOIN); a segunda, as frentes sem ação nenhuma.
        foreach (Database::todos(
            "SELECT x.*, pl.escopo, pl.negocio_id, pl.area_interna_id, c.nome AS ciclo, p.titulo AS projeto, p.tipo, p.ano,
                    p.responsavel, p.status AS projeto_status, p.ordem AS p_ordem, i.titulo AS frente, i.ordem AS i_ordem,
                    d.o_que, d.por_que, d.quem, d.onde, d.como, d.quanto, d.data_inicio, d.data_fim, d.quando_, d.recorrencia,
                    d.recorrencia_dia, d.recorrencia_dias, d.recorrencia_ate, d.status, d.prioridade, d.progresso, d.concluido_em, d.ordem AS d_ordem,
                    u.nome AS usuario,
                    COALESCE(CONCAT(n.cod_negocio, ' - ', n.nome),
                             CASE WHEN pl.escopo = 'AREA' THEN CONCAT('Corporativo · ', ai.nome) END, 'Corporativo') AS negocio
               FROM (SELECT p.id AS projeto_id, d.iniciativa_id, d.id AS acao_id
                       FROM projeto p LEFT JOIN desdobramento d ON d.projeto_id = p.id
                      WHERE d.id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM iniciativa i WHERE i.projeto_id = p.id)
                     UNION ALL
                     SELECT i.projeto_id, i.id, NULL FROM iniciativa i
                      WHERE NOT EXISTS (SELECT 1 FROM desdobramento d WHERE d.iniciativa_id = i.id)) x
               JOIN projeto p ON p.id = x.projeto_id
               JOIN planejamento pl ON pl.id = p.planejamento_id
               JOIN ciclo c ON c.id = pl.ciclo_id
               LEFT JOIN negocio n ON n.id = pl.negocio_id
               LEFT JOIN area_interna ai ON ai.id = pl.area_interna_id
               LEFT JOIN iniciativa i ON i.id = x.iniciativa_id
               LEFT JOIN desdobramento d ON d.id = x.acao_id
               LEFT JOIN usuario u ON u.id = d.quem_usuario_id
              ORDER BY n.id IS NULL, CAST(n.cod_negocio AS UNSIGNED), ai.nome, c.ano_base, p.ano, p.id, i.id IS NULL, i.ordem, i.id, d.ordem, d.id"
        ) as $l) {
            $acao = $l['acao_id'] !== null;
            $quem = trim((string)$l['quem']) ?: (string)$l['usuario'];
            // A regra de `Avisos::gestoresPorNegocio`: usuário ligado; senão, o gestor do negócio; senão, ninguém.
            $responde = !$acao ? '' : ($l['usuario'] ?? ($quem !== '' && !empty($gestores[(int)$l['negocio_id']])
                ? implode(', ', $gestores[(int)$l['negocio_id']]) . ' (gestor)' : 'Sem responsável'));
            $saida[self::chave($l)][] = [
                'projeto_id' => (int)$l['projeto_id'], 'frente_id' => (int)$l['iniciativa_id'], 'status' => $acao ? $l['status'] : null,
                'progresso' => (int)$l['progresso'],
                'celulas' => [
                    $l['negocio'], $l['ciclo'], $l['projeto'], $l['tipo'] === 'OPERACIONAL' ? 'Operacional' : 'Estratégico', $l['ano'],
                    $l['responsavel'], self::STATUS_PROJETO[$l['projeto_status']] ?? $l['projeto_status'], $l['frente'],
                    $l['o_que'], $l['por_que'], $quem, $responde, $l['data_inicio'],
                    $l['data_fim'] ?? $l['quando_'], $acao ? self::repeticao($l, $periodos[(int)$l['acao_id']] ?? []) : '',
                    $l['onde'], $l['como'], $l['quanto'],
                    $acao ? (self::STATUS_ACAO[$l['status']] ?? $l['status']) : '',
                    $acao ? (self::PRIORIDADE[$l['prioridade']] ?? $l['prioridade']) : '',
                    // Cancelada não tem progresso (a mesma regra da tela)
                    $acao && $l['status'] !== 'CANCELADO' ? $l['progresso'] : null, $l['concluido_em'],
                ],
            ];
        }
        return $saida;
    }

    private static function periodo(?string $de, ?string $ate): string
    {
        $f = static fn($d) => date('d/m/Y', strtotime($d));
        return !$ate ? ($de ? $f($de) : '') : ($de && $de !== $ate ? $f($de) . ' a ' : '') . $f($ate);
    }

    private static function repeticao(array $l, array $periodos): string
    {
        if ($l['recorrencia'] === 'DATAS') {
            // Uma data só, igual ao prazo, já está na coluna Prazo
            return $periodos === [self::periodo(null, $l['data_fim'])] ? '' : implode("\n", array_filter($periodos));
        }
        if (!in_array($l['recorrencia'], ['SEMANAL', 'MENSAL'], true)) {
            return '';
        }
        $dias = array_filter(array_map('intval', explode(',', (string)($l['recorrencia_dias'] ?: $l['recorrencia_dia']))));
        $texto = $l['recorrencia'] === 'SEMANAL'
            ? 'Toda ' . implode(', ', array_map(static fn($d) => self::DIA[$d] ?? $d, $dias))
            : 'Todo dia ' . implode(', ', $dias);
        return $texto . ($l['recorrencia_ate'] ? ' até ' . date('d/m/Y', strtotime($l['recorrencia_ate'])) : '');
    }

    private static function resumo(array $negocios, array $linhas, string $quando): array
    {
        $colunas = [['Negócio', 'texto', 34], ['Projetos', 'inteiro', 11], ['Frentes', 'inteiro', 11], ['Ações', 'inteiro', 11]];
        foreach (self::STATUS_ACAO as $rotulo) {
            $colunas[] = [$rotulo, 'inteiro', 14];
        }
        $colunas[] = ['Progresso médio', 'pct', 13];
        $conta = static function (string $nome, array $ls): array {
            $acoes = array_filter($ls, static fn($l) => $l['status'] !== null);
            $vivas = array_column(array_filter($acoes, static fn($l) => $l['status'] !== 'CANCELADO'), 'progresso');
            $porStatus = array_count_values(array_column($acoes, 'status'));
            return array_merge(
                [$nome, count(array_unique(array_column($ls, 'projeto_id'))), count(array_filter(array_unique(array_column($ls, 'frente_id')))), count($acoes)],
                array_map(static fn($s) => $porStatus[$s] ?? 0, array_keys(self::STATUS_ACAO)),
                [$vivas ? round(array_sum($vivas) / count($vivas)) : null]
            );
        };
        $saida = [];
        foreach ($negocios as $chave => $n) {
            $saida[] = $conta($n['nome'], $linhas[$chave] ?? []);
        }
        return ['nome' => 'Resumo', 'titulo' => "Planos de ação por negócio · {$quando}", 'colunas' => $colunas, 'linhas' => $saida,
            'total' => $conta('Total', array_merge([], ...array_values($linhas)))];
    }
}
