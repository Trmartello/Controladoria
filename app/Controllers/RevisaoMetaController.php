<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Services\RevisaoMeta;

/**
 * A decisão sobre os pedidos de revisão de meta (tema 14c). O PEDIDO nasce em `IndicadorController::salvarValores`, por
 * onde passa toda gravação de meta; aqui se aprova, recusa ou cancela, e se lê o histórico de um indicador.
 */
final class RevisaoMetaController
{
    public function historico(int $indicadorId): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        Auth::exigirAcessoPlanejamento($planId);
        if (!Database::um('SELECT id FROM indicador WHERE id = ? AND planejamento_id = ?', [$indicadorId, $planId])) {
            Json::erro('Indicador não encontrado neste planejamento.', 404);
        }
        Json::ok(['historico' => RevisaoMeta::historico($indicadorId)]);
    }

    /** Aprovar e recusar: só administrador. Cancelar: quem pediu (ou um administrador). */
    public function decidir(int $id): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $u = Auth::exigirLogin();
        $quem = (int)$u['id'];
        $admin = $u['perfil'] === 'ADMIN';
        $acao = (string)($d['acao'] ?? '');
        if (!in_array($acao, ['APROVAR', 'RECUSAR', 'CANCELAR'], true)) {
            Json::erro('Ação inválida: aprove, recuse ou cancele.');
        }
        if ($acao !== 'CANCELAR' && !$admin) {
            Json::erro('Só um administrador aprova ou recusa uma revisão de meta.', 403);
        }
        $motivo = mb_substr(trim((string)($d['motivo'] ?? '')), 0, 2000);

        $pdo = Database::conn();
        $pdo->beginTransaction();
        $erro = null;
        try {
            $r = RevisaoMeta::doPlano($id, $planId);
            // A linha do indicador é a trava, a mesma de quem pede: duas decisões ao mesmo tempo aplicariam duas vezes.
            if ($r) {
                Database::um('SELECT id FROM indicador WHERE id = ? FOR UPDATE', [(int)$r['indicador_id']]);
                $r = Database::um('SELECT * FROM meta_revisao WHERE id = ? FOR UPDATE', [$id]);
            }
            if (!$r) {
                $erro = ['Revisão não encontrada neste planejamento.', 404];
            } elseif ($r['situacao'] !== 'PENDENTE') {
                $erro = ['Esta revisão já foi decidida. Atualize a tela.', 409];
            } elseif ($acao === 'CANCELAR' && !$admin && (int)$r['pedido_por'] !== $quem) {
                $erro = ['Só quem pediu a revisão pode cancelá-la.', 403];
            } elseif ($acao === 'APROVAR') {
                RevisaoMeta::aprovar($id, (int)$r['indicador_id'], $quem);
            } else {
                RevisaoMeta::encerrar($id, $acao === 'RECUSAR' ? 'RECUSADA' : 'CANCELADA', $quem, $motivo !== '' ? $motivo : null);
            }
            $erro ? $pdo->rollBack() : $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        if ($erro) {
            Json::erro($erro[0], $erro[1]);
        }
        Json::ok();
    }
}
