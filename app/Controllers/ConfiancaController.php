<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Services\Confianca;

/**
 * Confiança do indicador (Acompanhamento, Fase 2 item 3 — cliente, 2026-12-22): ler o histórico vale para quem lê
 * o plano; declarar, para quem o edita. Declarar de novo o mesmo mês substitui a declaração daquele mês.
 */
final class ConfiancaController
{
    public function listar(int $indicadorId): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        Auth::exigirAcessoPlanejamento($planId);
        $this->exigirIndicador($indicadorId, $planId);
        Json::ok(['historico' => Confianca::historico($indicadorId)]);
    }

    public function salvar(int $indicadorId): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirIndicador($indicadorId, $planId);
        $ano = (int)($d['ano'] ?? 0);
        $mes = (int)($d['mes'] ?? 0);
        $nivel = (string)($d['nivel'] ?? '');
        if ($ano < 2000 || $ano > 2100 || $mes < 1 || $mes > 12) {
            Json::erro('Informe o mês da atualização (1 a 12) e o ano.');
        }
        if (!in_array($nivel, Confianca::NIVEIS, true)) {
            Json::erro('Escolha a confiança: no ritmo, atenção ou em risco.');
        }
        $comentario = mb_substr(trim((string)($d['comentario'] ?? '')), 0, 500) ?: null;
        Database::executar(
            'INSERT INTO indicador_confianca (indicador_id, ano, mes, nivel, comentario, registrado_por, registrado_em)
             VALUES (?, ?, ?, ?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE nivel = VALUES(nivel), comentario = VALUES(comentario),
                                     registrado_por = VALUES(registrado_por), registrado_em = NOW()',
            [$indicadorId, $ano, $mes, $nivel, $comentario, (int)(Auth::usuario()['id'] ?? 0) ?: null]
        );
        $hist = Confianca::historico($indicadorId);
        Json::ok(['ultima' => $hist[0] ?? null, 'historico' => $hist]);
    }

    private function exigirIndicador(int $indicadorId, int $planId): void
    {
        if (!Database::um('SELECT id FROM indicador WHERE id = ? AND planejamento_id = ?', [$indicadorId, $planId])) {
            Json::erro('Indicador não encontrado neste planejamento.', 404);
        }
    }
}
