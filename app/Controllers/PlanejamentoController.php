<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Core\Versao;
use App\Services\AreasInternas;
use App\Services\Bloqueio;

class PlanejamentoController
{
    /**
     * O pulso do ciclo: `{planejamento_id: versao}`.
     *
     * É o que permite a duas telas abertas ao mesmo tempo se acompanharem. Roda
     * a cada poucos segundos POR ADMIN conectado, e é por isso que ela não faz
     * mais nada: lê uma tabela de duas colunas por chave primária e devolve
     * inteiros. Nenhuma consulta de conteúdo, nenhuma escrita — nem para criar
     * a linha do plano que ainda não foi escrito, que a tela lê como zero.
     *
     * A versão sozinha não diz O QUE mudou, e isso é de propósito: quem sabe
     * ler o próprio conteúdo é a seção, e ela já sabe fazer isso. O pulso
     * responde só "vale a pena reler?".
     */
    public function pulso(): void
    {
        $u = Auth::exigirLogin();
        $cicloId = (int)($_GET['ciclo_id'] ?? 0);
        if (!$cicloId) {
            Json::erro('Informe o ciclo.');
        }
        Json::ok([
            // `(object)` porque array associativo VAZIO vira `[]` em JSON, não
            // `{}`: um ciclo em que ninguém escreveu devolveria uma lista, e a
            // tela faria `mapa[id]` num array. Funciona por acidente (dá
            // `undefined`, lido como zero) e quebra ao iterar as chaves.
            'versoes' => (object)Versao::doCiclo($cicloId, Auth::escopoNegocios($u), (int)$u['id']),
            // Os cadeados viajam JUNTO com as versões porque respondem à mesma
            // pergunta — "o que está acontecendo agora?" — no mesmo relógio de
            // 4s. Uma rota própria dobraria o tráfego da consulta mais chamada
            // do sistema para responder metade do que a tela precisa saber.
            'bloqueios' => Bloqueio::doCiclo($cicloId, (int)$u['id']),
        ]);
    }

    /**
     * Resolve o contexto (ciclo + negócio ou corporativo): retorna o
     * planejamento — criando-o se ainda não existir. (Até 2026-12-22 devolvia
     * também o checklist do método, que só o Hub do Planejamento lia; o Hub saiu
     * a pedido do cliente e o checklist — doze consultas a cada troca de tela —
     * saiu junto.)
     */
    public function contexto(): void
    {
        $u = Auth::exigirLogin();
        $cicloId   = (int)($_GET['ciclo_id'] ?? 0);
        // O plano de uma ÁREA INTERNA do Corporativo (escopo=AREA&area_id=): resolvido à parte, e o código
        // abaixo — que serve ao Corporativo e aos negócios — segue exatamente como era.
        if (($_GET['escopo'] ?? '') === 'AREA') {
            $areaId = (int)($_GET['area_id'] ?? 0);
            if (!$cicloId || !$areaId) {
                Json::erro('Informe o ciclo e a área.');
            }
            if (!AreasInternas::podeVer($u, $areaId)) {
                Json::erro('Sem acesso a esta área.', 403);
            }
            $plan = AreasInternas::planejamento($cicloId, $areaId);
            Json::ok(['planejamento' => $plan]);
        }
        $corporativo = ($_GET['escopo'] ?? '') === 'CORPORATIVO';
        $negocioId = $corporativo ? null : (int)($_GET['negocio_id'] ?? 0);

        if (!$cicloId || (!$corporativo && !$negocioId)) {
            Json::erro('Informe o ciclo e o negócio (ou escopo corporativo).');
        }
        if ($corporativo && !Auth::veTudo($u)) {
            Json::erro('Sem acesso ao planejamento corporativo.', 403);
        }
        if (!$corporativo) {
            $escopo = Auth::escopoNegocios($u);
            if ($escopo !== null && !in_array($negocioId, $escopo, true)) {
                Json::erro('Sem acesso a este negócio.', 403);
            }
        }

        $plan = Database::um(
            $corporativo
                ? "SELECT * FROM planejamento WHERE ciclo_id = ? AND escopo = 'CORPORATIVO'"
                : "SELECT * FROM planejamento WHERE ciclo_id = ? AND negocio_id = ?",
            $corporativo ? [$cicloId] : [$cicloId, $negocioId]
        );
        if (!$plan) {
            try {
                Database::executar(
                    $corporativo
                        ? "INSERT INTO planejamento (ciclo_id, escopo, negocio_id) VALUES (?, 'CORPORATIVO', NULL)"
                        : "INSERT INTO planejamento (ciclo_id, escopo, negocio_id) VALUES (?, 'NEGOCIO', ?)",
                    $corporativo ? [$cicloId] : [$cicloId, $negocioId]
                );
            } catch (\PDOException $e) {
                // Corrida na chave única: outra requisição criou primeiro — segue
            }
            $plan = Database::um(
                $corporativo
                    ? "SELECT * FROM planejamento WHERE ciclo_id = ? AND escopo = 'CORPORATIVO'"
                    : "SELECT * FROM planejamento WHERE ciclo_id = ? AND negocio_id = ?",
                $corporativo ? [$cicloId] : [$cicloId, $negocioId]
            );
        }

        Json::ok(['planejamento' => $plan]);
    }
}
