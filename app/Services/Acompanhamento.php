<?php

namespace App\Services;

use App\Core\Database;

/**
 * Acompanhamento do plano (Fase 1, pedido do cliente em 2026-12-21; proposta e
 * prévias em docs/propostas/2026-12-acompanhamento-do-plano/).
 *
 * A tela junta numa leitura só o que já existe em três lugares — a escolha da
 * Cascata, os indicadores que a medem (`indicador_cascata`) e as frentes que a
 * executam (`iniciativa.cascata_id`) — e a pauta do que precisa de atenção.
 *
 * **Só leitura, de propósito.** A Fase 1 não cria tabela nem coluna e não grava
 * nada: tudo aqui é SELECT. A única escrita que acontece na rota é a
 * reconciliação dos status DERIVADOS (`Consolidacao::reconciliar`), a mesma que
 * a tela de Projetos, o Painel e o Relatório já fazem a cada leitura — sem ela,
 * a ação vencida apareceria "no prazo" aqui e "atrasada" no Plano de ação.
 *
 * **As regras não são reescritas aqui.** As séries meta × real saem de
 * `Metas::anexarSeries` (a regra única da tela de Metas) e o progresso da
 * frente é a mesma expressão da Matriz de Execução e do Relatório (média das
 * ações vivas). Qual mês comparar e se a meta foi atingida é decidido na TELA,
 * por `SecaoMetas.metaReal` — a mesma função que a Matriz chama —, para as três
 * telas dizerem o mesmo número do mesmo indicador.
 */
class Acompanhamento
{
    /**
     * Tudo o que a tela precisa para um planejamento num horizonte.
     *
     * @param array $plan linha de `planejamento` (já com o acesso conferido)
     * @param int|null $horizonteId null = o horizonte do ano em execução
     */
    public static function dados(array $plan, ?int $horizonteId = null): array
    {
        $planId = (int)$plan['id'];
        $ciclo = Database::um('SELECT * FROM ciclo WHERE id = ?', [(int)$plan['ciclo_id']]) ?: [];
        $anoExecucao = Metas::anoEmExecucao($ciclo);

        $horizontes = Database::todos(
            'SELECT id, nome, ano_inicio, ano_fim FROM horizonte WHERE ciclo_id = ? ORDER BY ordem, ano_inicio',
            [(int)$plan['ciclo_id']]
        );
        $horizonte = self::escolherHorizonte($horizontes, $horizonteId, $anoExecucao);

        $drivers = Database::todos('SELECT id, nome FROM driver WHERE ativo = 1 ORDER BY ordem, nome');
        $eixos = Database::todos('SELECT id, nome, perspectiva FROM eixo WHERE ativo = 1 ORDER BY ordem, nome');

        $escolhas = $horizonte ? Database::todos(
            'SELECT id, driver_id, eixo_id, escolha, renuncia FROM cascata_escolha
              WHERE planejamento_id = ? AND horizonte_id = ?',
            [$planId, (int)$horizonte['id']]
        ) : [];
        foreach ($escolhas as &$e) {
            $e['id'] = (int)$e['id'];
            $e['driver_id'] = (int)$e['driver_id'];
            $e['eixo_id'] = $e['eixo_id'] === null ? null : (int)$e['eixo_id'];
        }
        unset($e);

        return [
            'plano'          => ['id' => $planId, 'escopo' => $plan['escopo']],
            'ciclo'          => [
                'id' => (int)($ciclo['id'] ?? 0), 'nome' => $ciclo['nome'] ?? '',
                'ano_base' => (int)($ciclo['ano_base'] ?? 0), 'ano_fim' => (int)($ciclo['ano_fim'] ?? 0),
            ],
            'ano_execucao'   => $anoExecucao,
            'horizontes'     => $horizontes,
            'horizonte_id'   => $horizonte ? (int)$horizonte['id'] : null,
            'drivers'        => $drivers,
            'eixos'          => $eixos,
            'escolhas'       => $escolhas,
            'indicadores'    => self::indicadores($planId),
            // Quem responde pelo indicador sem responsável na ficha: o gestor do negócio, a regra das ações
            // (`Avisos::gestoresPorNegocio`). Vazio no Corporativo e nas áreas, que não têm gestor.
            'gestores'       => $plan['negocio_id'] === null ? []
                : array_values(Avisos::gestoresPorNegocio()[(int)$plan['negocio_id']] ?? []),
            // Fase 2, item 2: o que cada projeto pretende mover (ligados) e as sugestões ainda em aberto.
            'vinculos'       => ProjetoIndicador::ligados($planId),
            'sugestoes'      => ProjetoIndicador::sugestoes($planId),
            'frentes'        => self::frentes($planId),
            // Fase 2, item 4: a marca Bloqueado / Aguardando aprovação vigente de cada projeto (lista).
            'impedimentos'   => array_values(Impedimento::vigentes($planId)),
            // Tema 14b: o tratamento aberto de cada indicador (etapa) e quantos já foram encerrados.
            'desvios'        => Desvio::resumos($planId),
            'projetos'       => self::projetosPorStatus($planId),
            'acoes'          => self::acoes($planId),
            'investimentos_sem_realizado' => self::investimentosSemRealizado($planId),
            'frentes_sem_escolha'         => self::frentesSemEscolha($planId),
        ];
    }

    /**
     * O horizonte pedido, se for do ciclo; senão o que contém o ano em execução;
     * senão o primeiro. Um id de outro ciclo não é aceito: ele mostraria as
     * escolhas vazias sem dizer por quê.
     */
    private static function escolherHorizonte(array $horizontes, ?int $pedido, int $ano): ?array
    {
        foreach ($horizontes as $h) {
            if ($pedido !== null && (int)$h['id'] === $pedido) {
                return $h;
            }
        }
        foreach ($horizontes as $h) {
            if ($ano >= (int)$h['ano_inicio'] && $ano <= (int)$h['ano_fim']) {
                return $h;
            }
        }
        return $horizontes[0] ?? null;
    }

    /** Indicadores do plano, com as escolhas que medem e as séries da regra única. */
    private static function indicadores(int $planId): array
    {
        $lista = Database::todos(
            'SELECT id, nome, unidade, sentido, agregacao, metrica_ancora, valor_inicial, valor_inicial_ref,
                    responsavel, tolerancia, tipo_medida, fonte, formula
               FROM indicador WHERE planejamento_id = ?
              ORDER BY ordem, metrica_ancora DESC, nome',
            [$planId]
        );
        if (!$lista) {
            return [];
        }
        $ids = array_map('intval', array_column($lista, 'id'));
        $marcas = implode(',', array_fill(0, count($ids), '?'));
        $vinculos = [];
        foreach (Database::todos(
            "SELECT indicador_id, cascata_id FROM indicador_cascata WHERE indicador_id IN ({$marcas})",
            $ids
        ) as $v) {
            $vinculos[(int)$v['indicador_id']][] = (int)$v['cascata_id'];
        }
        $confiancas = Confianca::ultimas($planId);
        foreach ($lista as &$i) {
            $i['id'] = (int)$i['id'];
            $i['confianca'] = $confiancas[$i['id']] ?? null;
            $i['metrica_ancora'] = (int)$i['metrica_ancora'];
            $i['valor_inicial'] = $i['valor_inicial'] === null ? null : (float)$i['valor_inicial'];
            $i['tolerancia'] = $i['tolerancia'] === null ? null : (float)$i['tolerancia'];
            $i['cascatas'] = $vinculos[$i['id']] ?? [];
        }
        unset($i);
        return Metas::anexarSeries($lista);
    }

    /**
     * Frentes que executam alguma escolha, com o projeto e o progresso.
     *
     * Progresso = média das ações vivas DA FRENTE (cancelada fora, nos dois
     * lados da conta) — a expressão da Matriz de Execução e do Relatório.
     */
    private static function frentes(int $planId): array
    {
        $linhas = Database::todos(
            "SELECT i.id, i.titulo, i.cascata_id, i.status, p.id AS projeto_id, p.titulo AS projeto,
                    p.status AS projeto_status, p.tipo AS projeto_tipo, NULLIF(TRIM(p.responsavel), '') AS responsavel,
                    SUM(d.id IS NOT NULL AND d.status <> 'CANCELADO') AS acoes,
                    COALESCE(ROUND(AVG(CASE WHEN d.status <> 'CANCELADO' THEN d.progresso END)), 0) AS progresso
               FROM iniciativa i
               JOIN projeto p ON p.id = i.projeto_id
               LEFT JOIN desdobramento d ON d.iniciativa_id = i.id
              WHERE p.planejamento_id = ? AND i.cascata_id IS NOT NULL AND p.status <> 'CANCELADO'
              GROUP BY i.id
              ORDER BY p.classificacao, p.ano, p.ordem, p.id, i.ordem, i.id",
            [$planId]
        );
        foreach ($linhas as &$l) {
            foreach (['id', 'cascata_id', 'projeto_id', 'acoes', 'progresso'] as $k) {
                $l[$k] = (int)$l[$k];
            }
        }
        unset($l);
        return $linhas;
    }

    /** Projetos do plano por status (o status já reconciliado), sem os cancelados. */
    private static function projetosPorStatus(int $planId): array
    {
        $contagem = ['total' => 0, 'NAO_INICIADO' => 0, 'EM_ANDAMENTO' => 0, 'ATRASADO' => 0, 'CONCLUIDO' => 0];
        foreach (Database::todos(
            "SELECT status, COUNT(*) AS n FROM projeto
              WHERE planejamento_id = ? AND status <> 'CANCELADO' GROUP BY status",
            [$planId]
        ) as $l) {
            $contagem[$l['status']] = (int)$l['n'];
            $contagem['total'] += (int)$l['n'];
        }
        // Fase 2, item 4: quantos estão com a marca Bloqueado / Aguardando aprovação (à parte do status, que segue
        // contado acima — um projeto atrasado e bloqueado entra nas duas contas).
        $contagem['BLOQUEADO'] = $contagem['AGUARDANDO'] = 0;
        foreach (Database::todos(
            "SELECT m.tipo, COUNT(*) AS n FROM projeto_impedimento m JOIN projeto p ON p.id = m.projeto_id
              WHERE p.planejamento_id = ? AND p.status <> 'CANCELADO' AND m.ate IS NULL GROUP BY m.tipo",
            [$planId]
        ) as $l) {
            $contagem[$l['tipo']] = (int)$l['n'];
        }
        return $contagem;
    }

    /**
     * As ações que entram nos cartões e na pauta: quantas vivas, quantas
     * atrasadas (por projeto e frente, com o maior atraso em dias) e quantas sem
     * responsável.
     *
     * "Sem responsável" é o critério do relatório do disparo (`Avisos::gestoresPorNegocio`): sem usuário ligado, e com
     * "Quem?" em branco ou um nome digitado num plano sem gestor que o cobre. Aqui contam só as ações que ainda têm o
     * que fazer.
     */
    private static function acoes(int $planId): array
    {
        $vivas = (int)(Database::um(
            "SELECT COUNT(*) AS n FROM desdobramento d JOIN projeto p ON p.id = d.projeto_id
              WHERE p.planejamento_id = ? AND d.status <> 'CANCELADO' AND p.status <> 'CANCELADO'",
            [$planId]
        )['n'] ?? 0);

        $atrasadas = Database::todos(
            "SELECT p.id AS projeto_id, p.titulo AS projeto, d.iniciativa_id, i.titulo AS frente,
                    COUNT(*) AS n, MAX(DATEDIFF(CURDATE(), d.data_fim)) AS max_dias
               FROM desdobramento d
               JOIN projeto p ON p.id = d.projeto_id
               LEFT JOIN iniciativa i ON i.id = d.iniciativa_id
              WHERE p.planejamento_id = ? AND d.status = 'ATRASADO' AND p.status <> 'CANCELADO'
              GROUP BY p.id, d.iniciativa_id
              ORDER BY max_dias DESC, p.id",
            [$planId]
        );
        $negocio = Database::um('SELECT negocio_id FROM planejamento WHERE id = ?', [$planId])['negocio_id'] ?? null;
        $temGestor = $negocio !== null && isset(Avisos::gestoresPorNegocio()[(int)$negocio]);
        $semDono = Database::todos(
            "SELECT p.id AS projeto_id, p.titulo AS projeto, d.iniciativa_id, i.titulo AS frente, COUNT(*) AS n
               FROM desdobramento d
               JOIN projeto p ON p.id = d.projeto_id
               LEFT JOIN iniciativa i ON i.id = d.iniciativa_id
               LEFT JOIN usuario u ON u.id = d.quem_usuario_id
              WHERE p.planejamento_id = ? AND u.id IS NULL AND p.status <> 'CANCELADO'
                AND d.status NOT IN ('CANCELADO', 'CONCLUIDO')" . ($temGestor ? " AND TRIM(COALESCE(d.quem, '')) = ''" : '') . "
              GROUP BY p.id, d.iniciativa_id
              ORDER BY n DESC, p.id",
            [$planId]
        );
        $inteiros = static function (array $linhas, array $campos): array {
            foreach ($linhas as &$l) {
                foreach ($campos as $k) {
                    $l[$k] = $l[$k] === null ? null : (int)$l[$k];
                }
            }
            return $linhas;
        };
        $atrasadas = $inteiros($atrasadas, ['projeto_id', 'iniciativa_id', 'n', 'max_dias']);
        return [
            'vivas'          => $vivas,
            'atrasadas'      => array_sum(array_column($atrasadas, 'n')),
            'maior_atraso'   => $atrasadas ? max(array_column($atrasadas, 'max_dias')) : 0,
            'atrasadas_por'  => $atrasadas,
            'sem_dono'       => $inteiros($semDono, ['projeto_id', 'iniciativa_id', 'n']),
        ];
    }

    /** Investimento aprovado que ainda não tem valor realizado lançado. */
    private static function investimentosSemRealizado(int $planId): array
    {
        $linhas = Database::todos(
            "SELECT iv.id, iv.descricao, iv.ano, iv.valor, iv.projeto_id, p.titulo AS projeto
               FROM investimento iv
               LEFT JOIN projeto p ON p.id = iv.projeto_id
              WHERE iv.planejamento_id = ? AND iv.situacao = 'APROVADO' AND iv.valor_realizado IS NULL
              ORDER BY iv.ano, iv.valor DESC, iv.id",
            [$planId]
        );
        foreach ($linhas as &$l) {
            $l['id'] = (int)$l['id'];
            $l['valor'] = (float)$l['valor'];
            $l['projeto_id'] = $l['projeto_id'] === null ? null : (int)$l['projeto_id'];
        }
        unset($l);
        return $linhas;
    }

    /**
     * Frente de projeto ESTRATÉGICO que não executa nenhuma escolha da cascata:
     * o trabalho existe e não diz a que decisão serve. Projeto operacional fica
     * fora — ele não nasce de escolha nenhuma, e cobrá-lo seria ruído.
     */
    private static function frentesSemEscolha(int $planId): array
    {
        $linhas = Database::todos(
            "SELECT i.id, i.titulo, p.id AS projeto_id, p.titulo AS projeto
               FROM iniciativa i JOIN projeto p ON p.id = i.projeto_id
              WHERE p.planejamento_id = ? AND p.tipo = 'ESTRATEGICO' AND p.status <> 'CANCELADO'
                AND i.cascata_id IS NULL
              ORDER BY p.ordem, p.id, i.ordem, i.id",
            [$planId]
        );
        foreach ($linhas as &$l) {
            $l['id'] = (int)$l['id'];
            $l['projeto_id'] = (int)$l['projeto_id'];
        }
        unset($l);
        return $linhas;
    }
}
