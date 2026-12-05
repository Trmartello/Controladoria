<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;

/**
 * O BACKLOG do plano de uma área interna (cliente, 2026-12-05: "criar um backlog de um plano de trabalho da
 * controladoria […] que esses apontamentos estejam disponíveis sobre o plano de ação"). É a QUINTA origem da
 * fila «Aguardando plano de ação» — as outras quatro são a coleta, os fatores, os cruzamentos e o cenário — e
 * segue o desenho delas: a fila lê `aguardandoAcao`, a ação criada fecha o vínculo (`desdobramento_id`, em
 * `ProjetoController`), e apagar a ação devolve o item à fila sozinho (FK ON DELETE SET NULL).
 *
 * Só existe em planos de ÁREA: os planos dos negócios e o da Direção não têm backlog, e as rotas daqui os
 * recusam — nada nos negócios passa a depender desta tabela.
 */
final class BacklogController
{
    private const PRIORIDADES = ['ALTA', 'MEDIA', 'BAIXA'];
    private const TEXTO_MAX = 1000;

    /** A fila: os itens do plano ainda sem ação, a prioridade mais alta primeiro. Plano que não é de área: vazia. */
    public function aguardandoAcao(): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        $plan = Auth::exigirAcessoPlanejamento($planId);
        if ($plan['escopo'] !== 'AREA') {
            Json::ok([]);
        }
        Json::ok(Database::todos(
            "SELECT b.id, b.texto, b.prioridade AS categoria, b.prioridade, b.criado_em AS acao_em,
                    COALESCE(u.nome, 'Backlog') AS autor, 'BACKLOG' AS origem
               FROM backlog_item b LEFT JOIN usuario u ON u.id = b.criado_por
              WHERE b.planejamento_id = ? AND b.situacao = 'NA_FILA' AND b.desdobramento_id IS NULL
              ORDER BY FIELD(b.prioridade, 'ALTA', 'MEDIA', 'BAIXA'), b.id",
            [$planId]
        ));
    }

    /** O plano onde se escreve: tem de ser de área, e quem escreve edita o plano (LEITURA nunca). */
    private static function planoDeEscrita(array $d): array
    {
        $planId = (int)($d['planejamento_id'] ?? 0);
        $plan = Auth::exigirEdicaoPlanejamento($planId);
        if ($plan['escopo'] !== 'AREA') {
            Json::erro('O backlog existe só nos planos das áreas internas.', 422);
        }
        return $plan;
    }

    private static function texto(array $d): string
    {
        $t = trim((string)($d['texto'] ?? ''));
        if ($t === '' || mb_strlen($t) > self::TEXTO_MAX) {
            Json::erro('Escreva o item (até ' . self::TEXTO_MAX . ' caracteres).', 422);
        }
        return $t;
    }

    private static function prioridade(array $d, string $padrao = 'MEDIA'): string
    {
        $p = (string)($d['prioridade'] ?? $padrao);
        if (!in_array($p, self::PRIORIDADES, true)) {
            Json::erro('Prioridade inválida: use ALTA, MEDIA ou BAIXA.', 422);
        }
        return $p;
    }

    public function criar(): void
    {
        $d = Json::corpo();
        $plan = self::planoDeEscrita($d);
        $u = Auth::exigirLogin();
        $id = (int)Database::executar(
            'INSERT INTO backlog_item (planejamento_id, texto, prioridade, criado_por) VALUES (?, ?, ?, ?)',
            [(int)$plan['id'], self::texto($d), self::prioridade($d), (int)$u['id']]
        );
        Json::ok(['id' => $id]);
    }

    private static function item(int $id, int $planId): array
    {
        $item = Database::um('SELECT * FROM backlog_item WHERE id = ? AND planejamento_id = ?', [$id, $planId]);
        if (!$item) {
            Json::erro('Item de backlog não encontrado.', 404);
        }
        return $item;
    }

    public function atualizar(int $id): void
    {
        $d = Json::corpo();
        $plan = self::planoDeEscrita($d);
        $item = self::item($id, (int)$plan['id']);
        if ($item['desdobramento_id']) {
            Json::erro('Este item já virou uma ação no plano. Edite a ação.', 409);
        }
        Database::executar(
            'UPDATE backlog_item SET texto = ?, prioridade = ? WHERE id = ?',
            [array_key_exists('texto', $d) ? self::texto($d) : $item['texto'], self::prioridade($d, (string)$item['prioridade']), $id]
        );
        Json::ok();
    }

    /** O × da fila: o item deixa de esperar uma ação. O registro fica (situação RETIRADO), como nas outras origens. */
    public function retirar(int $id): void
    {
        $d = Json::corpo();
        $plan = self::planoDeEscrita($d);
        $item = self::item($id, (int)$plan['id']);
        if ($item['desdobramento_id']) {
            Json::erro('Este item já virou uma ação no plano. Exclua a ação para desfazer o encaminhamento.', 409);
        }
        Database::executar(
            "UPDATE backlog_item SET situacao = 'RETIRADO', retirado_por = ?, retirado_em = NOW()
              WHERE id = ? AND desdobramento_id IS NULL",
            [(int)Auth::exigirLogin()['id'], $id]
        );
        Json::ok();
    }
}
