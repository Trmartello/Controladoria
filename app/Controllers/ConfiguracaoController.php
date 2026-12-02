<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;

/**
 * Configurações GERAIS do sistema (pedido do cliente, 2026-11-26: "nas
 * configurações crie um flag que ao acioná-lo o sistema oculta os botões de
 * edição, redirecionamento, exclusão, plano de ação e adicionar anexos […] na
 * Situação Atual e Tendência, SWOT"; "somente os usuários com o perfil ADM
 * podem acionar este flag").
 *
 * Todo usuário logado LÊ (as configurações descem também na sessão, em
 * `/api/me`); só o ADMIN grava. As chaves aceitas são as de `CHAVES`, com o
 * valor padrão — uma chave desconhecida é recusada, para um erro de digitação
 * não virar configuração fantasma.
 */
final class ConfiguracaoController
{
    /** chave => valor padrão (texto) */
    public const CHAVES = [
        'diagnostico_somente_leitura' => '0',
        // Dentro do modo apresentação (cliente, 2026-11-27): mostrar mesmo assim, ao ADMIN, a
        // coluna Desafio, o "Comparar com" e o simulador — "libera para todas as opções possíveis".
        'apresentacao_mostra_analises' => '0',
    ];

    /** As configurações em vigor, com os padrões por baixo. */
    public static function todas(): array
    {
        $saida = [];
        foreach (self::CHAVES as $k => $padrao) {
            $saida[$k] = $padrao;
        }
        try {
            foreach (Database::todos('SELECT chave, valor FROM configuracao') as $l) {
                if (array_key_exists($l['chave'], self::CHAVES)) {
                    $saida[$l['chave']] = (string)$l['valor'];
                }
            }
        } catch (\Throwable $e) {
            // Banco sem a tabela (antes do migrate): valem os padrões.
        }
        $saida['diagnostico_somente_leitura'] = $saida['diagnostico_somente_leitura'] === '1';
        $saida['apresentacao_mostra_analises'] = $saida['apresentacao_mostra_analises'] === '1';
        return $saida;
    }

    /**
     * As análises do ADMIN na Projeção (coluna Desafio, "Comparar com" e simulador) estão
     * liberadas? Fora do modo apresentação, sim; dentro dele, só com a sub-opção marcada.
     */
    public static function analisesLiberadas(): bool
    {
        $c = self::todas();
        return !$c['diagnostico_somente_leitura'] || $c['apresentacao_mostra_analises'];
    }

    public function listar(): void
    {
        Auth::exigirLogin();
        Json::ok(self::todas());
    }

    public function gravar(): void
    {
        $u = Auth::exigirLogin();
        if (($u['perfil'] ?? '') !== 'ADMIN') {
            Json::erro('Só administradores alteram as configurações.', 403);
        }
        $corpo = Json::corpo();
        $chave = (string)($corpo['chave'] ?? '');
        if (!array_key_exists($chave, self::CHAVES)) {
            Json::erro('Configuração desconhecida: ' . $chave . '.', 422);
        }
        $valor = !empty($corpo['valor']) && $corpo['valor'] !== '0' ? '1' : '0';
        Database::executar(
            'INSERT INTO configuracao (chave, valor, atualizado_por, atualizado_em) VALUES (?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE valor = VALUES(valor), atualizado_por = VALUES(atualizado_por), atualizado_em = NOW()',
            [$chave, $valor, (int)$u['id']]
        );
        Json::ok(self::todas());
    }

    /**
     * O BLOQUEIO DOS LANÇAMENTOS por negócio na Projeção (cliente, 2026-12-02: "bloquear o
     * lançamento de dados dos negócios, aonde apenas os Admins podem mudar"; por negócio, só a
     * Projeção, o ADMIN continua lançando com aviso, bloqueia todos os perfis menos o ADMIN).
     * Uma linha por negócio ativo: bloqueado, quem mudou por último e quando (também ao liberar).
     *
     * @return list<array{negocio_id:int, cod_negocio:string, nome:string, bloqueado:bool, por:?string, em:?string}>
     */
    public static function bloqueios(): array
    {
        try {
            $linhas = Database::todos(
                "SELECT n.id, n.cod_negocio, n.nome, b.bloqueado, b.atualizado_em, u.nome AS por
                   FROM negocio n
                   LEFT JOIN negocio_bloqueio_lancamento b ON b.negocio_id = n.id
                   LEFT JOIN usuario u ON u.id = b.atualizado_por
                  WHERE n.ativo = 1
                  ORDER BY CAST(n.cod_negocio AS UNSIGNED), n.nome"
            );
        } catch (\Throwable $e) {
            return []; // Banco sem a tabela (antes do migrate): nada bloqueado.
        }
        return array_map(static fn ($l) => [
            'negocio_id' => (int)$l['id'], 'cod_negocio' => (string)$l['cod_negocio'], 'nome' => (string)$l['nome'],
            'bloqueado' => (int)($l['bloqueado'] ?? 0) === 1,
            'por' => $l['atualizado_em'] ? ($l['por'] ?? null) : null, 'em' => $l['atualizado_em'] ?: null,
        ], $linhas);
    }

    /** O bloqueio de um negócio: null quando ele está liberado (ou a tabela não existe). */
    public static function bloqueioDe(int $negocioId): ?array
    {
        try {
            $l = Database::um(
                'SELECT b.atualizado_em, u.nome AS por FROM negocio_bloqueio_lancamento b
                   LEFT JOIN usuario u ON u.id = b.atualizado_por
                  WHERE b.negocio_id = ? AND b.bloqueado = 1',
                [$negocioId]
            );
        } catch (\Throwable $e) {
            return null;
        }
        return $l ? ['bloqueado' => true, 'por' => $l['por'] ?? null, 'em' => $l['atualizado_em']] : null;
    }

    public function listarBloqueios(): void
    {
        Auth::exigirLogin();
        Json::ok(['negocios' => self::bloqueios()]);
    }

    /** Bloqueia ou libera um negócio (`negocio_id`) ou todos (`todos: 1`). Só o ADMIN. */
    public function gravarBloqueio(): void
    {
        $u = Auth::exigirLogin();
        if (($u['perfil'] ?? '') !== 'ADMIN') {
            Json::erro('Só administradores bloqueiam ou liberam os lançamentos dos negócios.', 403);
        }
        $corpo = Json::corpo();
        $bloqueado = !empty($corpo['bloqueado']) && $corpo['bloqueado'] !== '0' ? 1 : 0;
        if (!empty($corpo['todos'])) {
            $ids = array_map('intval', array_column(Database::todos('SELECT id FROM negocio WHERE ativo = 1'), 'id'));
        } else {
            $id = (int)($corpo['negocio_id'] ?? 0);
            if (!$id || !Database::um('SELECT id FROM negocio WHERE id = ? AND ativo = 1', [$id])) {
                Json::erro('Negócio não encontrado.', 404);
            }
            $ids = [$id];
        }
        foreach ($ids as $id) {
            Database::executar(
                'INSERT INTO negocio_bloqueio_lancamento (negocio_id, bloqueado, atualizado_por, atualizado_em)
                 VALUES (?, ?, ?, NOW())
                 ON DUPLICATE KEY UPDATE bloqueado = VALUES(bloqueado), atualizado_por = VALUES(atualizado_por),
                                         atualizado_em = NOW()',
                [$id, $bloqueado, (int)$u['id']]
            );
        }
        Json::ok(['negocios' => self::bloqueios()]);
    }
}
