<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Json;
use App\Services\Acompanhamento;
use App\Services\Consolidacao;

/**
 * Acompanhamento do plano (Fase 1): uma rota só, de leitura. Ver
 * `App\Services\Acompanhamento` e docs/propostas/2026-12-acompanhamento-do-plano/.
 */
class AcompanhamentoController
{
    public function dados(): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        $plan = Auth::exigirAcessoPlanejamento($planId);
        $horizonte = isset($_GET['horizonte_id']) && $_GET['horizonte_id'] !== ''
            ? (int)$_GET['horizonte_id'] : null;
        // Os status derivados (atrasada, status do projeto e da frente) são
        // recalculados na leitura, como em Projetos, no Painel e no Relatório:
        // sem isto, a ação vencida apareceria aqui "no prazo".
        Consolidacao::reconciliar($planId);
        Json::ok(Acompanhamento::dados($plan, $horizonte));
    }
}
