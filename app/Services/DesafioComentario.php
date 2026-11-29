<?php

namespace App\Services;

use App\Core\Database;

/**
 * COMENTÁRIOS NA COLUNA DESAFIO (cliente, 2026-11-29: "assim como numa planilha de Excel,
 * você pode colocar os comentários. Implemente os comentários na célula da coluna desafio e
 * faça o apontamento, o porquê que aquele número está sendo sugerido"; prévia aprovada:
 * triângulo no canto da célula, balão ao passar o mouse, janela com o histórico ao clicar).
 *
 * Cada célula (negócio, ano do desafio, conta) guarda quantos comentários forem precisos,
 * com autor e data. Não se edita o texto já salvo — o histórico fica; quem escreveu ou outro
 * administrador exclui. Só administradores leem e escrevem, como a própria coluna, e nada
 * aqui toca número: nem o desafio, nem a proposta do negócio.
 */
final class DesafioComentario
{
    /** Limite de um comentário, em caracteres (um TEXT cabe muito mais; isto é para leitura). */
    public const MAX_TEXTO = 4000;

    /**
     * Os comentários de um negócio no ano do desafio, por código de conta, do mais antigo
     * para o mais novo.
     *
     * @return array<string, list<array{id:int, texto:string, origem:string, autor:?string, em:string}>>
     */
    public static function doNegocio(int $negocioId, int $ano): array
    {
        $out = [];
        foreach (Database::todos(
            'SELECT d.id, c.codigo, d.texto, d.origem, u.nome AS autor, d.criado_em
               FROM desafio_comentario d
               JOIN dre_conta c ON c.id = d.conta_id
               LEFT JOIN usuario u ON u.id = d.autor_id
              WHERE d.negocio_id = ? AND d.ano = ?
              ORDER BY d.criado_em, d.id',
            [$negocioId, $ano]
        ) as $l) {
            $out[$l['codigo']][] = ['id' => (int)$l['id'], 'texto' => (string)$l['texto'],
                'origem' => (string)$l['origem'], 'autor' => $l['autor'], 'em' => (string)$l['criado_em']];
        }
        return $out;
    }

    /** Grava um comentário novo e devolve o id. */
    public static function criar(int $negocioId, int $ano, int $contaId, string $texto, string $origem, int $autorId): int
    {
        return (int)Database::executar(
            'INSERT INTO desafio_comentario (negocio_id, ano, conta_id, texto, origem, autor_id, criado_em)
             VALUES (?, ?, ?, ?, ?, ?, NOW())',
            [$negocioId, $ano, $contaId, $texto, $origem === 'SUGESTAO' ? 'SUGESTAO' : 'ADMIN', $autorId]
        );
    }

    /** Exclui um comentário; devolve se existia. */
    public static function excluir(int $id): bool
    {
        return Database::afetadas('DELETE FROM desafio_comentario WHERE id = ?', [$id]) > 0;
    }
}
