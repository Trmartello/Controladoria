<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Services\DistribuicaoRegional;

/**
 * DISTRIBUIÇÃO DA META DA AGROPECUÁRIA POR REGIONAL (provisório; cliente, 2026-12-03). Controle
 * paralelo: lê a DRE da Projeção e grava só nas tabelas `regional_*` — ver
 * `DistribuicaoRegional`.
 *
 * Quem vê: quem enxerga todos os negócios e quem tem a Agropecuária no seu escopo. Quem edita
 * (distribuição e filiais): o ADMIN e os usuários ligados à Agropecuária que não são só
 * leitura ("ADMIN e Agro editam").
 */
final class RegionalController
{
    /** @return array{0:array,1:bool} o usuário e se ele edita */
    private static function acesso(): array
    {
        $u = Auth::exigirLogin();
        $agro = DistribuicaoRegional::negocioId();
        $ligado = (bool)Database::um(
            'SELECT 1 AS x FROM usuario_negocio WHERE usuario_id = ? AND negocio_id = ?',
            [$u['id'], $agro]
        );
        if (!Auth::veTudo($u) && !$ligado) {
            Json::erro('A distribuição regional é da Agropecuária: este usuário não tem acesso a ela.', 403);
        }
        $edita = $u['perfil'] === 'ADMIN' || ($ligado && $u['perfil'] !== 'LEITURA');
        return [$u, $edita];
    }

    private static function exigirEdicao(): array
    {
        [$u, $edita] = self::acesso();
        if (!$edita) {
            Json::erro('Só administradores e a equipe da Agropecuária alteram a distribuição regional.', 403);
        }
        return $u;
    }

    private static function responder(bool $edita): never
    {
        Json::ok(DistribuicaoRegional::montar() + ['pode_editar' => $edita]);
    }

    public function indice(): void
    {
        [, $edita] = self::acesso();
        self::responder($edita);
    }

    public function gravarValor(): void
    {
        $u = self::exigirEdicao();
        $c = Json::corpo();
        $regional = (int)($c['regional'] ?? 0);
        if (!isset(DistribuicaoRegional::REGIONAIS[$regional])) {
            Json::erro('Regional inválida.', 422);
        }
        $bruto = $c['valor'] ?? null;
        $valor = ($bruto === null || $bruto === '') ? null : (is_numeric($bruto) ? (float)$bruto : false);
        if ($valor === false || ($valor !== null && !is_finite($valor))) {
            Json::erro('Valor inválido.', 422);
        }
        try {
            DistribuicaoRegional::gravar((string)($c['conta'] ?? ''), $regional, $valor, (int)$u['id']);
        } catch (\InvalidArgumentException $e) {
            Json::erro($e->getMessage(), 422);
        }
        self::responder(true);
    }

    public function restaurar(): void
    {
        self::exigirEdicao();
        $fech = Database::um('SELECT ano FROM dre_fechamento ORDER BY ano DESC LIMIT 1');
        DistribuicaoRegional::restaurar((int)($fech['ano'] ?? 0) + 1);
        self::responder(true);
    }

    public function gravarFiliais(): void
    {
        $u = self::exigirEdicao();
        $c = Json::corpo();
        $regional = (int)($c['regional'] ?? 0);
        if (!in_array($regional, [1, 2, 3], true)) {
            Json::erro('As filiais se marcam nas regionais 1, 2 e 3; a que ninguém marca fica em "Sem regional".', 422);
        }
        if (!is_array($c['filiais'] ?? null)) {
            Json::erro('Lista de filiais inválida.', 422);
        }
        try {
            DistribuicaoRegional::gravarFiliais($regional, $c['filiais'], (int)$u['id']);
        } catch (\InvalidArgumentException $e) {
            Json::erro($e->getMessage(), 422);
        }
        self::responder(true);
    }
}
