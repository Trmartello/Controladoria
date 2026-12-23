<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Services\Impedimento;

/**
 * Impedimento do projeto (Acompanhamento, Fase 2 item 4): ler vale para quem lê o plano; marcar, corrigir e
 * encerrar, para quem o edita. Cada ação grava na hora, como o vínculo projeto → indicador.
 *  - marcar: encerra a vigente (se houver) e abre a nova — trocar Bloqueado por Aguardando deixa o rastro;
 *  - editar: corrige o motivo e o "desde" da vigente, sem abrir outra;
 *  - encerrar: "Nenhum" — a vigente ganha a data de fim e vai para o histórico.
 */
final class ImpedimentoController
{
    public function listar(int $projetoId): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        Auth::exigirAcessoPlanejamento($planId);
        $this->exigirProjeto($projetoId, $planId);
        Json::ok(Impedimento::doProjeto($projetoId));
    }

    public function salvar(int $projetoId): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirProjeto($projetoId, $planId);
        $quem = (int)(Auth::usuario()['id'] ?? 0) ?: null;
        $acao = (string)($d['acao'] ?? '');
        $vigente = Impedimento::doProjeto($projetoId)['vigente'];
        switch ($acao) {
            case 'marcar':
                $tipo = (string)($d['tipo'] ?? '');
                if (!in_array($tipo, Impedimento::TIPOS, true)) {
                    Json::erro('Escolha Bloqueado ou Aguardando aprovação.');
                }
                [$motivo, $desde] = $this->motivoEData($d);
                $pdo = Database::conn();
                $pdo->beginTransaction();
                try {
                    // A data de fim da anterior não pode ficar antes do começo dela.
                    Database::executar(
                        'UPDATE projeto_impedimento SET ate = GREATEST(desde, ?), encerrado_por = ?
                          WHERE projeto_id = ? AND ate IS NULL',
                        [$desde, $quem, $projetoId]
                    );
                    Database::executar(
                        'INSERT INTO projeto_impedimento (projeto_id, tipo, motivo, desde, registrado_por) VALUES (?, ?, ?, ?, ?)',
                        [$projetoId, $tipo, $motivo, $desde, $quem]
                    );
                    $pdo->commit();
                } catch (\Throwable $e) {
                    $pdo->rollBack();
                    throw $e;
                }
                break;
            case 'editar':
                if (!$vigente) {
                    Json::erro('Este projeto não tem marca vigente para corrigir.');
                }
                [$motivo, $desde] = $this->motivoEData($d);
                Database::executar('UPDATE projeto_impedimento SET motivo = ?, desde = ? WHERE id = ?', [$motivo, $desde, $vigente['id']]);
                break;
            case 'encerrar':
                Database::executar(
                    'UPDATE projeto_impedimento SET ate = GREATEST(desde, CURDATE()), encerrado_por = ?
                      WHERE projeto_id = ? AND ate IS NULL',
                    [$quem, $projetoId]
                );
                break;
            default:
                Json::erro('Ação desconhecida.');
        }
        Json::ok(Impedimento::doProjeto($projetoId));
    }

    /** Motivo obrigatório (até 300 caracteres) e "desde" numa data válida que não esteja no futuro. */
    private function motivoEData(array $d): array
    {
        $motivo = mb_substr(trim((string)($d['motivo'] ?? '')), 0, 300);
        if ($motivo === '') {
            Json::erro('Informe o motivo.');
        }
        $desde = (string)($d['desde'] ?? '');
        $data = \DateTime::createFromFormat('!Y-m-d', $desde);
        if (!$data || $data->format('Y-m-d') !== $desde) {
            Json::erro('Informe a data "desde" (dia, mês e ano).');
        }
        if ($data > new \DateTime('today')) {
            Json::erro('A data "desde" não pode estar no futuro.');
        }
        return [$motivo, $desde];
    }

    private function exigirProjeto(int $projetoId, int $planId): void
    {
        if (!Database::um('SELECT id FROM projeto WHERE id = ? AND planejamento_id = ?', [$projetoId, $planId])) {
            Json::erro('Projeto não encontrado neste planejamento.', 404);
        }
    }
}
