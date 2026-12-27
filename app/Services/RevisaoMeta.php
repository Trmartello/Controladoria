<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/**
 * Revisão de meta com aprovação (tema 14c — cliente, 2026-12-27).
 *
 * Meta VAZIA continua livre: quem edita o plano preenche e vale na hora. Meta JÁ PREENCHIDA só muda por aqui — com
 * justificativa sempre e, quando quem pede não é administrador, com a aprovação de um. Até lá a vigente continua valendo.
 * Apagar uma meta preenchida também é mudá-la: `valor_novo` nulo.
 *
 * Aplicar grava uma VERSÃO NOVA do ano inteiro (o que não mudou é copiado): a leitura (`Metas`) usa só a versão mais
 * recente de cada ano, e uma versão com um mês só esconderia os outros onze.
 */
final class RevisaoMeta
{
    /** `versao_meta` é TINYINT; perto do teto a revisão passa a corrigir a versão corrente (o pedido guarda o anterior). */
    private const VERSAO_TETO = 120;

    /** A versão em vigor da meta de um ano, com os meses. Por ANO, e não por indicador: os anos se revisam separados. */
    public static function versaoDoAno(int $indicadorId, int $ano): int
    {
        return (int)(Database::um(
            "SELECT MAX(versao_meta) AS v FROM indicador_valor WHERE indicador_id = ? AND ano = ? AND tipo = 'META'",
            [$indicadorId, $ano]
        )['v'] ?? 0);
    }

    /** O valor em vigor de uma célula (mês 0 = ano inteiro), ou null quando ela está vazia. */
    public static function vigente(int $indicadorId, int $ano, int $mes): ?float
    {
        $l = Database::um(
            "SELECT valor FROM indicador_valor WHERE indicador_id = ? AND ano = ? AND mes = ? AND tipo = 'META' AND versao_meta = ?",
            [$indicadorId, $ano, $mes, self::versaoDoAno($indicadorId, $ano)]
        );
        return $l ? (float)$l['valor'] : null;
    }

    /** Preenche uma célula vazia, na versão em vigor do ano. */
    public static function preencher(int $indicadorId, int $ano, int $mes, float $valor): void
    {
        Database::executar(
            "INSERT INTO indicador_valor (indicador_id, ano, mes, tipo, versao_meta, valor) VALUES (?, ?, ?, 'META', ?, ?)
             ON DUPLICATE KEY UPDATE valor = VALUES(valor)",
            [$indicadorId, $ano, $mes, max(1, self::versaoDoAno($indicadorId, $ano)), $valor]
        );
    }

    /** As células que já têm pedido esperando: `["2028|0" => true]`. */
    public static function celulasPendentes(int $indicadorId): array
    {
        $r = [];
        foreach (Database::todos(
            "SELECT i.ano, i.mes FROM meta_revisao_item i JOIN meta_revisao r ON r.id = i.revisao_id
              WHERE r.indicador_id = ? AND r.situacao = 'PENDENTE'",
            [$indicadorId]
        ) as $l) {
            $r["{$l['ano']}|{$l['mes']}"] = true;
        }
        return $r;
    }

    /**
     * Registra o pedido. `$direto` (administrador) já nasce aprovado e aplicado. Chamar dentro de uma transação.
     *
     * @param array<int, array{ano:int, mes:int, anterior:float, novo:?float}> $itens
     */
    public static function registrar(int $indicadorId, array $itens, string $justificativa, ?int $quem, bool $direto): int
    {
        $id = (int)Database::executar(
            'INSERT INTO meta_revisao (indicador_id, justificativa, pedido_por) VALUES (?, ?, ?)',
            [$indicadorId, $justificativa, $quem]
        );
        foreach ($itens as $i) {
            Database::executar(
                'INSERT INTO meta_revisao_item (revisao_id, ano, mes, valor_anterior, valor_novo) VALUES (?, ?, ?, ?, ?)',
                [$id, $i['ano'], $i['mes'], $i['anterior'], $i['novo']]
            );
        }
        if ($direto) {
            self::aprovar($id, $indicadorId, $quem);
        }
        return $id;
    }

    /** Aprova e aplica. Chamar dentro de uma transação, com a revisão já conferida como PENDENTE. */
    public static function aprovar(int $id, int $indicadorId, ?int $quem): void
    {
        $porAno = [];
        foreach (Database::todos('SELECT ano, mes, valor_novo FROM meta_revisao_item WHERE revisao_id = ?', [$id]) as $i) {
            $porAno[(int)$i['ano']][(int)$i['mes']] = $i['valor_novo'] === null ? null : (float)$i['valor_novo'];
        }
        foreach ($porAno as $ano => $meses) {
            self::aplicarNoAno($indicadorId, $ano, $meses);
        }
        self::encerrar($id, 'APROVADA', $quem);
    }

    public static function encerrar(int $id, string $situacao, ?int $quem, ?string $motivo = null): void
    {
        Database::executar(
            'UPDATE meta_revisao SET situacao = ?, decidido_por = ?, decidido_em = NOW(), motivo = ? WHERE id = ?',
            [$situacao, $quem, $motivo, $id]
        );
    }

    /** @param array<int, ?float> $meses `[mes => valor]`; nulo apaga a célula. */
    private static function aplicarNoAno(int $indicadorId, int $ano, array $meses): void
    {
        $atual = self::versaoDoAno($indicadorId, $ano);
        $nova = max(1, $atual);
        if ($atual > 0 && $atual < self::VERSAO_TETO) {
            $nova = $atual + 1;
            Database::executar(
                "INSERT INTO indicador_valor (indicador_id, ano, mes, tipo, versao_meta, valor)
                 SELECT indicador_id, ano, mes, tipo, ?, valor FROM indicador_valor
                  WHERE indicador_id = ? AND ano = ? AND tipo = 'META' AND versao_meta = ?",
                [$nova, $indicadorId, $ano, $atual]
            );
        }
        foreach ($meses as $mes => $valor) {
            if ($valor === null) {
                Database::executar(
                    "DELETE FROM indicador_valor WHERE indicador_id = ? AND ano = ? AND mes = ? AND tipo = 'META' AND versao_meta = ?",
                    [$indicadorId, $ano, $mes, $nova]
                );
                continue;
            }
            Database::executar(
                "INSERT INTO indicador_valor (indicador_id, ano, mes, tipo, versao_meta, valor) VALUES (?, ?, ?, 'META', ?, ?)
                 ON DUPLICATE KEY UPDATE valor = VALUES(valor)",
                [$indicadorId, $ano, $mes, $nova, $valor]
            );
        }
        // O ano ficou sem meta nenhuma: sem linha na versão nova, a leitura voltaria à anterior e a meta apagada reapareceria.
        // O valor que saiu continua no pedido (`valor_anterior`).
        if (!Database::um(
            "SELECT id FROM indicador_valor WHERE indicador_id = ? AND ano = ? AND tipo = 'META' AND versao_meta = ? LIMIT 1",
            [$indicadorId, $ano, $nova]
        )) {
            Database::executar("DELETE FROM indicador_valor WHERE indicador_id = ? AND ano = ? AND tipo = 'META'", [$indicadorId, $ano]);
        }
    }

    public static function doPlano(int $id, int $planId): ?array
    {
        return Database::um(
            'SELECT r.* FROM meta_revisao r JOIN indicador i ON i.id = r.indicador_id WHERE r.id = ? AND i.planejamento_id = ?',
            [$id, $planId]
        );
    }

    /** Os pedidos à espera no plano. */
    public static function pendentes(int $planId): array
    {
        return self::ler("i.planejamento_id = ? AND r.situacao = 'PENDENTE'", [$planId], 'r.pedido_em, r.id');
    }

    /** Os pedidos desta pessoa recusados há pouco: sem isto, quem pediu só veria o pedido sumir da tela. */
    public static function recusadasDe(int $planId, int $usuarioId): array
    {
        return self::ler(
            "i.planejamento_id = ? AND r.pedido_por = ? AND r.situacao = 'RECUSADA' AND r.decidido_em >= NOW() - INTERVAL 15 DAY",
            [$planId, $usuarioId],
            'r.decidido_em DESC, r.id DESC'
        );
    }

    /** O histórico de um indicador, do mais recente ao mais antigo. */
    public static function historico(int $indicadorId): array
    {
        return self::ler('r.indicador_id = ?', [$indicadorId], 'r.id DESC');
    }

    /** Onde mais há pedido esperando neste ciclo: o administrador decide por negócio e não abriria um por um para procurar. */
    public static function outrosPlanos(int $cicloId, int $planId): array
    {
        return array_map(static fn (array $l): array => [
            'negocio_id' => $l['negocio_id'] === null ? null : (int)$l['negocio_id'],
            'nome' => $l['nome'] ?? 'Corporativo',
            'total' => (int)$l['total'],
        ], Database::todos(
            "SELECT p.negocio_id, n.nome, COUNT(*) AS total
               FROM meta_revisao r JOIN indicador i ON i.id = r.indicador_id JOIN planejamento p ON p.id = i.planejamento_id
               LEFT JOIN negocio n ON n.id = p.negocio_id
              WHERE r.situacao = 'PENDENTE' AND p.ciclo_id = ? AND p.id <> ?
              GROUP BY p.id, p.negocio_id, n.nome ORDER BY n.nome",
            [$cicloId, $planId]
        ));
    }

    private static function ler(string $onde, array $params, string $ordem): array
    {
        $linhas = Database::todos(
            "SELECT r.*, i.nome AS indicador, i.unidade, p.nome AS pedido_por_nome, d.nome AS decidido_por_nome
               FROM meta_revisao r JOIN indicador i ON i.id = r.indicador_id
               LEFT JOIN usuario p ON p.id = r.pedido_por LEFT JOIN usuario d ON d.id = r.decidido_por
              WHERE {$onde} ORDER BY {$ordem}",
            $params
        );
        if (!$linhas) {
            return [];
        }
        $marcas = implode(',', array_fill(0, count($linhas), '?'));
        $itens = [];
        foreach (Database::todos(
            "SELECT * FROM meta_revisao_item WHERE revisao_id IN ({$marcas}) ORDER BY ano, mes",
            array_column($linhas, 'id')
        ) as $i) {
            $itens[(int)$i['revisao_id']][] = [
                'ano' => (int)$i['ano'],
                'mes' => (int)$i['mes'],
                'anterior' => (float)$i['valor_anterior'],
                'novo' => $i['valor_novo'] === null ? null : (float)$i['valor_novo'],
            ];
        }
        return array_map(static fn (array $l): array => [
            'id' => (int)$l['id'],
            'indicador_id' => (int)$l['indicador_id'],
            'indicador' => $l['indicador'],
            'situacao' => $l['situacao'],
            'justificativa' => $l['justificativa'],
            'pedido_por' => $l['pedido_por'] === null ? null : (int)$l['pedido_por'],
            'pedido_por_nome' => $l['pedido_por_nome'],
            'pedido_em' => $l['pedido_em'],
            'decidido_por_nome' => $l['decidido_por_nome'],
            'decidido_em' => $l['decidido_em'],
            'motivo' => $l['motivo'],
            'itens' => $itens[(int)$l['id']] ?? [],
        ], $linhas);
    }
}
