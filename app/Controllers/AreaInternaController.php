<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Services\AreasInternas;

/**
 * O CADASTRO e a LISTA das áreas internas do Corporativo (cliente, 2026-12-05: "permita eu cadastrar também
 * mais outras áreas. Pode colocar lá nas áreas de configurações"). Ver `App\Services\AreasInternas`.
 *
 * - `GET /api/areas?ciclo_id=` — o seletor "Plano de trabalho" do Plano de ação: as áreas que a pessoa
 *   enxerga, com quantos itens há no backlog de cada uma. Qualquer usuário logado.
 * - `GET /api/areas/cadastro` — o cartão de Cadastros › Configurações: todas, inclusive as desativadas.
 * - `POST /api/areas` e `POST /api/areas/{id}` — criar, renomear, reordenar, desativar. Quem administra o
 *   cadastro (ADMIN e CONTROLADORIA, como o de usuários). Uma área NÃO se exclui: o plano dela e o histórico
 *   ficam; desativar a tira do seletor.
 */
final class AreaInternaController
{
    private const NOME_MAX = 120;

    public function listar(): void
    {
        $u = Auth::exigirLogin();
        $cicloId = (int)($_GET['ciclo_id'] ?? 0);
        $conta = $cicloId ? AreasInternas::contagemBacklog($cicloId) : [];
        Json::ok([
            'areas' => array_map(static fn ($a) => ['id' => $a['id'], 'nome' => $a['nome'], 'backlog' => $conta[$a['id']] ?? 0],
                AreasInternas::visiveisPara($u)),
        ]);
    }

    public function cadastro(): void
    {
        Auth::exigirAdministrador();
        Json::ok(['areas' => self::linhasDoCadastro()]);
    }

    private static function linhasDoCadastro(): array
    {
        return array_map(static fn ($l) => [
            'id' => (int)$l['id'], 'nome' => (string)$l['nome'], 'ordem' => (int)$l['ordem'], 'ativo' => (int)$l['ativo'] === 1,
            'usuarios' => (int)$l['usuarios'], 'planos' => (int)$l['planos'],
        ], Database::todos(
            "SELECT a.id, a.nome, a.ordem, a.ativo,
                    (SELECT COUNT(*) FROM usuario_area ua WHERE ua.area_interna_id = a.id) AS usuarios,
                    (SELECT COUNT(*) FROM planejamento p WHERE p.area_interna_id = a.id) AS planos
               FROM area_interna a ORDER BY a.ordem, a.nome"
        ));
    }

    /** O nome limpo e conferido; falha com 422 (e 409 se já houver outra área com o mesmo nome). */
    private static function nome(array $d, int $exceto = 0): string
    {
        $nome = trim(preg_replace('/\s+/u', ' ', (string)($d['nome'] ?? '')));
        if ($nome === '' || mb_strlen($nome) > self::NOME_MAX) {
            Json::erro('Informe o nome da área (até ' . self::NOME_MAX . ' caracteres).', 422);
        }
        if (Database::um('SELECT id FROM area_interna WHERE nome = ? AND id <> ?', [$nome, $exceto])) {
            Json::erro("Já existe uma área chamada «{$nome}».", 409);
        }
        return $nome;
    }

    public function criar(): void
    {
        Auth::exigirAdministrador();
        $d = Json::corpo();
        $nome = self::nome($d);
        $ordem = (int)(Database::um('SELECT COALESCE(MAX(ordem), 0) AS m FROM area_interna')['m']) + 10;
        Database::executar('INSERT INTO area_interna (nome, ordem) VALUES (?, ?)', [$nome, $ordem]);
        Json::ok(['areas' => self::linhasDoCadastro()]);
    }

    public function atualizar(int $id): void
    {
        Auth::exigirAdministrador();
        $d = Json::corpo();
        $area = Database::um('SELECT * FROM area_interna WHERE id = ?', [$id]);
        if (!$area) {
            Json::erro('Área não encontrada.', 404);
        }
        $nome = array_key_exists('nome', $d) ? self::nome($d, $id) : (string)$area['nome'];
        $ativo = array_key_exists('ativo', $d) ? (int)!!$d['ativo'] : (int)$area['ativo'];
        $ordem = array_key_exists('ordem', $d) ? (int)$d['ordem'] : (int)$area['ordem'];
        Database::executar('UPDATE area_interna SET nome = ?, ativo = ?, ordem = ? WHERE id = ?', [$nome, $ativo, $ordem, $id]);
        Json::ok(['areas' => self::linhasDoCadastro()]);
    }
}
