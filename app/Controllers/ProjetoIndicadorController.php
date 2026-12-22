<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Services\ProjetoIndicador;

/**
 * Vínculo projeto → indicador ("o que este projeto pretende mover"; Acompanhamento, Fase 2 item 2).
 * A leitura vale para quem lê o plano; ligar, desligar, dispensar e a contribuição, para quem o edita.
 * Cada ação grava na hora — o formulário do projeto não espera o "Salvar" para isto.
 */
final class ProjetoIndicadorController
{
    public function listar(int $projetoId): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        Auth::exigirAcessoPlanejamento($planId);
        $this->exigirProjeto($projetoId, $planId);
        Json::ok($this->estado($projetoId, $planId));
    }

    public function salvar(int $projetoId): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirProjeto($projetoId, $planId);
        $indId = (int)($d['indicador_id'] ?? 0);
        if (!Database::um('SELECT id FROM indicador WHERE id = ? AND planejamento_id = ?', [$indId, $planId])) {
            Json::erro('Indicador não pertence a este planejamento.');
        }
        $acao = (string)($d['acao'] ?? '');
        $quem = (int)(Auth::usuario()['id'] ?? 0) ?: null;
        $contrib = mb_substr(trim((string)($d['contribuicao'] ?? '')), 0, 60) ?: null;
        switch ($acao) {
            case 'ligar':
                Database::executar(
                    "INSERT INTO projeto_indicador (projeto_id, indicador_id, estado, contribuicao, atualizado_por, atualizado_em)
                     VALUES (?, ?, 'LIGADO', ?, ?, NOW())
                     ON DUPLICATE KEY UPDATE estado = 'LIGADO', contribuicao = COALESCE(VALUES(contribuicao), contribuicao),
                                             atualizado_por = VALUES(atualizado_por), atualizado_em = NOW()",
                    [$projetoId, $indId, $contrib, $quem]
                );
                break;
            case 'dispensar':
                Database::executar(
                    "INSERT INTO projeto_indicador (projeto_id, indicador_id, estado, atualizado_por, atualizado_em)
                     VALUES (?, ?, 'DISPENSADO', ?, NOW())
                     ON DUPLICATE KEY UPDATE estado = 'DISPENSADO', contribuicao = NULL,
                                             atualizado_por = VALUES(atualizado_por), atualizado_em = NOW()",
                    [$projetoId, $indId, $quem]
                );
                break;
            case 'desligar':
                // Desligar devolve o indicador à condição de antes: se ele vier pela escolha, volta a ser sugestão.
                Database::executar('DELETE FROM projeto_indicador WHERE projeto_id = ? AND indicador_id = ?', [$projetoId, $indId]);
                break;
            case 'contribuicao':
                Database::executar(
                    "UPDATE projeto_indicador SET contribuicao = ?, atualizado_por = ?, atualizado_em = NOW()
                      WHERE projeto_id = ? AND indicador_id = ? AND estado = 'LIGADO'",
                    [$contrib, $quem, $projetoId, $indId]
                );
                break;
            default:
                Json::erro('Ação desconhecida.');
        }
        Json::ok($this->estado($projetoId, $planId));
    }

    private function estado(int $projetoId, int $planId): array
    {
        $ligados = ProjetoIndicador::ligados($planId, $projetoId);
        $sugestoes = ProjetoIndicador::sugestoes($planId, $projetoId);
        $usados = array_merge(array_column($ligados, 'indicador_id'), array_column($sugestoes, 'indicador_id'));
        $outros = array_values(array_filter(
            Database::todos('SELECT id, nome FROM indicador WHERE planejamento_id = ? ORDER BY ordem, metrica_ancora DESC, nome', [$planId]),
            static fn ($i) => !in_array((int)$i['id'], $usados, true)
        ));
        foreach ($outros as &$o) {
            $o['id'] = (int)$o['id'];
        }
        unset($o);
        return ['ligados' => $ligados, 'sugestoes' => $sugestoes, 'outros' => $outros];
    }

    private function exigirProjeto(int $projetoId, int $planId): void
    {
        if (!Database::um('SELECT id FROM projeto WHERE id = ? AND planejamento_id = ?', [$projetoId, $planId])) {
            Json::erro('Projeto não encontrado neste planejamento.', 404);
        }
    }
}
