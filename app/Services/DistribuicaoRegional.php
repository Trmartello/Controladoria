<?php

namespace App\Services;

use App\Controllers\ProjecaoController;
use App\Core\Database;

/**
 * DISTRIBUIÇÃO DA META DA AGROPECUÁRIA POR REGIONAL (provisório; cliente, 2026-12-03:
 * "Traga a DRE do negócio agropecuário exclusivamente […] criar mais 3 colunas, uma para
 * cada regional […] o objetivo é distribuir a meta do negócio para as 3 regionais").
 *
 * É um controle PARALELO ("Ela não deve afetar o resultado da aba de projeção de
 * resultados […] É um controle totalmente paralelo"): LÊ a DRE da Projeção (realizado,
 * planejado e a Proposta 2027, que é a meta) e grava só nas suas tabelas —
 * `regional_filial`, `regional_cadastro` e `regional_distribuicao`. Nunca toca em
 * `projecao_valor`, desafio, rateios ou qualquer outra tabela que a Projeção leia.
 *
 * A SUGESTÃO: cada conta reduzida recebe a parte da meta da conta pelo peso dela no
 * realizado de 2026, e cada regional, pelo peso das suas filiais nessa reduzida; a conta
 * é a soma das reduzidas. Conta sem reduzida vai pelo peso das filiais no ano de 2026
 * (realizado + planejado). O peso é o histórico como ele é, inclusive com sinal trocado
 * (um crédito de custo lançado na Matriz fica com a Matriz) — cortar a parte negativa
 * tiraria de uma regional o que é dela. Só quando o total é quase zero perto das partes
 * (menos de 20% da soma das partes, em valor absoluto) o peso cai para o da conta e, na
 * conta, para o da Receita de Vendas: aí a divisão daria a uma regional várias vezes a meta.
 *
 * Os AJUSTES à mão (`regional_distribuicao`) são valores absolutos e só existem onde
 * alguém mexeu: ajustar a conta redistribui entre as reduzidas dela pela sugestão;
 * ajustar uma reduzida fixa as reduzidas daquela conta na regional e a conta vira a soma.
 * A coluna "A distribuir" = meta − soma das quatro colunas: se a proposta mudar depois de
 * um ajuste, é ela que mostra a diferença.
 */
final class DistribuicaoRegional
{
    /** Cod do negócio na DRE. */
    public const NEGOCIO = '8';

    /** 1, 2 e 3 são as regionais; 4 é "Sem regional" (filial da Agro que ninguém marcou). */
    public const REGIONAIS = [
        1 => ['nome' => 'Regional 1', 'responsavel' => 'Moisés', 'painel' => 'UM'],
        2 => ['nome' => 'Regional 2', 'responsavel' => 'Lindomar', 'painel' => 'DOIS'],
        3 => ['nome' => 'Regional 3', 'responsavel' => 'Gerson', 'painel' => 'TRES'],
        4 => ['nome' => 'Sem regional', 'responsavel' => '', 'painel' => 'OUTROS'],
    ];

    /**
     * Filiais cadastradas na Agro que NÃO são dela (cliente, 2026-12-03): 106 Fábrica Rações
     * Joaçaba é da Fábrica de Rações e 127 Morrinhos é da Pecuária. Ficam fora da lista e dos
     * pesos.
     */
    public const EXCLUIDAS = ['106', '127'];

    /** O painel de oportunidades do cliente, filtrável pelo endereço. */
    public const PAINEL = 'https://claude.ai/artifact/2adcQHPyKfxc4G8F4yx9FD';

    /** Linhas calculadas: código => parcelas (somadas). */
    private const SOMAS = [
        '3' => ['1', '2'], '5' => ['3', '4'], '10' => ['5', '7', '9'], '12' => ['10', '11'],
        '13' => ['12', '12.1'], '15' => ['13', '14'], '18' => ['15', '16'],
    ];

    /** Linhas de percentual: código => [numerador, denominador]. */
    private const PERCENTUAIS = ['6' => ['5', '3'], '8' => ['7', '3'], '19' => ['18', '3']];

    /** Blocos que são a soma das contas de nível 2 de um prefixo. */
    private const BLOCOS = ['1' => '1', '2' => '2', '4' => '4', '7' => '8', '9' => '9', '11' => '11', '14' => '14', '16' => '16'];

    public static function negocioId(): int
    {
        return (int)(Database::um('SELECT id FROM negocio WHERE cod_negocio = ?', [self::NEGOCIO])['id'] ?? 0);
    }

    /** As filiais da Agro (sem as excluídas), com a regional de cada uma. */
    public static function filiais(int $negocioId): array
    {
        $marcas = implode(',', array_fill(0, count(self::EXCLUIDAS), '?'));
        return array_map(static fn ($l) => [
            'id' => (int)$l['id'], 'cod' => (string)$l['cod_filial'], 'nome' => (string)$l['nome'],
            'regional' => (int)($l['regional'] ?: 4),
        ], Database::todos(
            "SELECT f.id, f.cod_filial, f.nome, rf.regional
               FROM filial f LEFT JOIN regional_filial rf ON rf.filial_id = f.id
              WHERE f.negocio_id = ? AND f.cod_filial NOT IN ({$marcas})
              ORDER BY CAST(f.cod_filial AS UNSIGNED)",
            array_merge([$negocioId], self::EXCLUIDAS)
        ));
    }

    /**
     * Pesos de cada regional a partir de [regional => valor]. Devolve null quando o total é
     * quase zero perto das partes (|total| < 20% de Σ|partes|, ou < R$ 1): dividir por ele
     * daria a uma regional várias vezes a meta.
     *
     * @return array<int,float>|null
     */
    private static function peso(?array $porRegional): ?array
    {
        if (!$porRegional) {
            return null;
        }
        $t = array_sum($porRegional);
        $abs = array_sum(array_map('abs', $porRegional));
        if (abs($t) < 1.0 || abs($t) < 0.2 * $abs) {
            return null;
        }
        $p = [];
        foreach (array_keys(self::REGIONAIS) as $r) {
            $p[$r] = ($porRegional[$r] ?? 0.0) / $t;
        }
        return $p;
    }

    /**
     * Monta a tela inteira: a DRE da Agro com as quatro colunas, as reduzidas e as filiais.
     */
    public static function montar(): array
    {
        $fech = Database::um('SELECT * FROM dre_fechamento ORDER BY ano DESC LIMIT 1');
        $negocioId = self::negocioId();
        if (!$fech || !$negocioId) {
            return ['sem_carga' => true];
        }
        $ano = (int)$fech['ano'];
        $corte = (int)$fech['mes_fechado_ate'];
        $anoMeta = $ano + 1;
        $dre = (new ProjecaoController())->dreDaTela($negocioId, $ano, $corte);
        $filiais = self::filiais($negocioId);
        $regDe = array_column($filiais, 'regional', 'id');

        // Peso das filiais por conta: realizado + planejado de 2026.
        $porConta = [];
        foreach (Database::todos(
            'SELECT c.codigo, v.filial_id, SUM(v.realizado + v.projetado) AS v
               FROM dre_valor_filial v JOIN dre_conta c ON c.id = v.conta_id JOIN filial f ON f.id = v.filial_id
              WHERE f.negocio_id = ? AND v.ano = ?
              GROUP BY c.codigo, v.filial_id',
            [$negocioId, $ano]
        ) as $l) {
            $r = $regDe[(int)$l['filial_id']] ?? null;
            if ($r !== null) {
                $porConta[$l['codigo']][$r] = ($porConta[$l['codigo']][$r] ?? 0.0) + (float)$l['v'];
            }
        }
        // Peso das filiais por reduzida: realizado de 2026 (o nível 3 só tem realizado).
        $porReduzida = [];
        foreach (Database::todos(
            'SELECT codigo, filial_id, SUM(realizado) AS v FROM dre_reduzida_valor
              WHERE negocio_id = ? AND ano = ? AND filial_id <> 0 GROUP BY codigo, filial_id',
            [$negocioId, $ano]
        ) as $l) {
            $r = $regDe[(int)$l['filial_id']] ?? null;
            if ($r !== null) {
                $porReduzida[$l['codigo']][$r] = ($porReduzida[$l['codigo']][$r] ?? 0.0) + (float)$l['v'];
            }
        }
        $pesoReceita = self::peso($porConta['1.1'] ?? null) ?? array_fill_keys(array_keys(self::REGIONAIS), 0.25);

        // Ajustes à mão.
        $ajuste = [];
        foreach (Database::todos('SELECT conta, regional, valor FROM regional_distribuicao WHERE ano = ?', [$anoMeta]) as $l) {
            $ajuste[$l['conta']][(int)$l['regional']] = (float)$l['valor'];
        }

        $R = array_keys(self::REGIONAIS);
        $linhasDre = [];
        foreach ($dre['linhas'] ?? [] as $l) {
            $linhasDre[$l['codigo']] = $l;
        }
        $nivel3 = $dre['nivel3'] ?? [];

        // ── Nível 2 e nível 3 ────────────────────────────────────────────────
        $valor = [];        // código => [regional => valor] (nível 2 e calculadas)
        $sugestao = [];     // código => [regional => valor]
        $ajustado = [];     // código => [regional => bool]
        $reduzidas = [];    // conta => lista
        foreach ($linhasDre as $cod => $l) {
            if ((int)$l['nivel'] !== 2) {
                continue;
            }
            $prop = (float)($l['proposta'] ?? 0);
            $pesoConta = self::peso($porConta[$cod] ?? null) ?? $pesoReceita;
            $reds = array_values(array_filter($nivel3[$cod] ?? [], static fn ($x) => abs((float)$x['realizado']) >= 0.5));
            $somaReal = array_sum(array_map(static fn ($x) => (float)$x['realizado'], $reds));
            $usaReduzidas = $reds && abs($somaReal) >= 1.0;

            // A conta: a meta pelo peso das filiais de cada regional em 2026 (realizado + planejado).
            $sugConta = [];
            foreach ($R as $r) {
                $sugConta[$r] = $prop * $pesoConta[$r];
            }
            $listaRed = [];
            if ($usaReduzidas) {
                // Cada reduzida: a parte dela na meta da conta (pelo realizado de 2026) e, entre
                // as regionais, o peso das filiais nela.
                $coluna = array_fill_keys($R, 0.0);
                $somaAbs = 0.0;
                foreach ($reds as $x) {
                    $propRed = $prop * (float)$x['realizado'] / $somaReal;
                    $pesoRed = ($x['codigo'] !== 'CBS' ? self::peso($porReduzida[$x['codigo']] ?? null) : null) ?? $pesoConta;
                    $sug = [];
                    foreach ($R as $r) {
                        $sug[$r] = $propRed * $pesoRed[$r];
                        $coluna[$r] += $sug[$r];
                    }
                    $somaAbs += abs($propRed);
                    $listaRed[] = ['codigo' => $x['codigo'], 'reduzida' => $x['reduzida'], 'nome' => $x['nome'],
                        'realizado' => (float)$x['realizado'], 'proposta' => $propRed, 'sugestao' => $sug,
                        'editavel' => $x['codigo'] !== 'CBS'];
                }
                // As reduzidas de uma regional precisam somar a conta dela. A diferença de cada
                // regional (D) vai para as reduzidas na proporção do tamanho delas (w): cada
                // reduzida recebe w × D, e como as diferenças das quatro regionais somam zero,
                // o total da reduzida (a meta dela) não muda.
                if ($somaAbs > 0.0) {
                    foreach ($listaRed as $i => $x) {
                        $w = abs($x['proposta']) / $somaAbs;
                        foreach ($R as $r) {
                            $listaRed[$i]['sugestao'][$r] += $w * ($sugConta[$r] - $coluna[$r]);
                        }
                    }
                }
            }

            $v = [];
            $aj = [];
            foreach ($R as $r) {
                $temRed = false;
                foreach ($listaRed as $x) {
                    if (isset($ajuste[$x['codigo']][$r])) {
                        $temRed = true;
                    }
                }
                if ($temRed) {
                    $v[$r] = 0.0;
                    foreach ($listaRed as $i => $x) {
                        $listaRed[$i]['valores'][$r] = $ajuste[$x['codigo']][$r] ?? $x['sugestao'][$r];
                        $listaRed[$i]['ajustado'][$r] = isset($ajuste[$x['codigo']][$r]);
                        $v[$r] += $listaRed[$i]['valores'][$r];
                    }
                    $aj[$r] = true;
                } else {
                    $v[$r] = $ajuste[$cod][$r] ?? $sugConta[$r];
                    $aj[$r] = isset($ajuste[$cod][$r]);
                    foreach ($listaRed as $i => $x) {
                        $parte = abs($sugConta[$r]) >= 0.005
                            ? $x['sugestao'][$r] / $sugConta[$r]
                            : ($prop != 0.0 ? $x['proposta'] / $prop : 0.0);
                        $listaRed[$i]['valores'][$r] = $aj[$r] ? $v[$r] * $parte : $x['sugestao'][$r];
                        $listaRed[$i]['ajustado'][$r] = false;
                    }
                }
            }
            $valor[$cod] = $v;
            $sugestao[$cod] = $sugConta;
            $ajustado[$cod] = $aj;
            if ($listaRed) {
                $reduzidas[$cod] = array_map(static function ($x) use ($R) {
                    $soma = array_sum($x['valores']);
                    return [
                        'codigo' => $x['codigo'], 'reduzida' => $x['reduzida'], 'nome' => $x['nome'],
                        'realizado' => round($x['realizado'], 2), 'proposta' => round($x['proposta'], 2),
                        'regionais' => array_map(static fn ($r) => round($x['valores'][$r], 2), $R),
                        'ajustado' => array_map(static fn ($r) => (bool)$x['ajustado'][$r], $R),
                        'a_distribuir' => round($x['proposta'] - $soma, 2),
                        'editavel' => $x['editavel'],
                    ];
                }, $listaRed);
            }
        }

        // ── Blocos e calculadas, para as colunas do negócio e das regionais ──
        $colunas = ['realizado', 'projetado', 'proposta'];
        $neg = [];
        foreach ($linhasDre as $cod => $l) {
            if ((int)$l['nivel'] === 2) {
                foreach ($colunas as $c) {
                    $neg[$cod][$c] = (float)($l[$c] ?? 0);
                }
            }
        }
        $somaNivel2 = static function (string $prefixo, array $fonte, $chave) use ($linhasDre): float {
            $t = 0.0;
            foreach ($linhasDre as $cod => $l) {
                if ((int)$l['nivel'] === 2 && str_starts_with((string)$cod, $prefixo . '.')) {
                    $t += (float)($fonte[$cod][$chave] ?? 0);
                }
            }
            return $t;
        };
        foreach (self::BLOCOS as $bloco => $prefixo) {
            foreach ($colunas as $c) {
                $neg[$bloco][$c] = $somaNivel2($prefixo, $neg, $c);
            }
            foreach ($R as $r) {
                $valor[$bloco][$r] = $somaNivel2($prefixo, $valor, $r);
            }
        }
        foreach (self::SOMAS as $cod => $partes) {
            foreach ($colunas as $c) {
                $neg[$cod][$c] = array_sum(array_map(static fn ($p) => $neg[$p][$c] ?? 0.0, $partes));
            }
            foreach ($R as $r) {
                $valor[$cod][$r] = array_sum(array_map(static fn ($p) => $valor[$p][$r] ?? 0.0, $partes));
            }
        }

        $linhas = [];
        foreach ($linhasDre as $cod => $l) {
            $cod = (string)$cod;
            if ($cod === 'CBS' || $cod === '17') {
                continue;
            }
            $nivel = (int)$l['nivel'];
            if (isset(self::PERCENTUAIS[$cod])) {
                [$a, $b] = self::PERCENTUAIS[$cod];
                $div = static fn ($x, $y) => abs($y) >= 0.5 ? $x / $y : null;
                $linhas[] = ['codigo' => $cod, 'nivel' => 1, 'nome' => $l['nome'], 'percentual' => true,
                    'realizado' => $div($neg[$a]['realizado'], $neg[$b]['realizado']),
                    'projetado' => $div($neg[$a]['projetado'], $neg[$b]['projetado']),
                    'projecao' => $div($neg[$a]['realizado'] + $neg[$a]['projetado'], $neg[$b]['realizado'] + $neg[$b]['projetado']),
                    'proposta' => $div($neg[$a]['proposta'], $neg[$b]['proposta']),
                    'regionais' => array_map(static fn ($r) => $div($valor[$a][$r], $valor[$b][$r]), $R)];
                continue;
            }
            if (!isset($valor[$cod])) {
                continue;
            }
            $n = $neg[$cod];
            $soma = array_sum($valor[$cod]);
            $linhas[] = [
                'codigo' => $cod, 'nivel' => $nivel, 'nome' => $l['nome'], 'percentual' => false,
                'realizado' => round($n['realizado'], 2), 'projetado' => round($n['projetado'], 2),
                'projecao' => round($n['realizado'] + $n['projetado'], 2), 'proposta' => round($n['proposta'], 2),
                'proposta_projecao' => round((float)($l['proposta'] ?? 0), 2),
                'regionais' => array_map(static fn ($r) => round($valor[$cod][$r], 2), $R),
                'sugestao' => isset($sugestao[$cod]) ? array_map(static fn ($r) => round($sugestao[$cod][$r], 2), $R) : null,
                'ajustado' => isset($ajustado[$cod]) ? array_map(static fn ($r) => $ajustado[$cod][$r], $R) : null,
                'a_distribuir' => round($n['proposta'] - $soma, 2),
                'editavel' => $nivel === 2,
            ];
        }

        // ── Regionais e filiais ──────────────────────────────────────────────
        $cad = [];
        foreach (Database::todos(
            'SELECT rc.regional, rc.atualizado_em, u.nome FROM regional_cadastro rc LEFT JOIN usuario u ON u.id = rc.atualizado_por'
        ) as $l) {
            $cad[(int)$l['regional']] = ['por' => $l['nome'] ?? '', 'em' => $l['atualizado_em']];
        }
        $regionais = [];
        foreach (self::REGIONAIS as $r => $info) {
            $regionais[] = $info + [
                'id' => $r,
                'filiais' => array_values(array_filter($filiais, static fn ($f) => $f['regional'] === $r)),
                'alterado' => $cad[$r] ?? null,
                'link' => self::PAINEL . '#f-todas-n-' . self::NEGOCIO . '-r-' . $info['painel'],
            ];
        }
        $excluidas = Database::todos(
            'SELECT cod_filial AS cod, nome FROM filial WHERE negocio_id = ? AND cod_filial IN (' . implode(',', array_fill(0, count(self::EXCLUIDAS), '?')) . ')',
            array_merge([$negocioId], self::EXCLUIDAS)
        );

        return [
            'ano' => $ano, 'corte' => $corte, 'ano_meta' => $anoMeta,
            'negocio' => ['id' => $negocioId, 'cod' => self::NEGOCIO,
                'nome' => (string)(Database::um('SELECT nome FROM negocio WHERE id = ?', [$negocioId])['nome'] ?? '')],
            'painel' => self::PAINEL,
            'regionais' => $regionais,
            'excluidas' => $excluidas,
            'linhas' => $linhas,
            'reduzidas' => $reduzidas,
            'ajustes' => (int)(Database::um('SELECT COUNT(*) AS n FROM regional_distribuicao WHERE ano = ?', [$anoMeta])['n'] ?? 0),
        ];
    }

    /**
     * Grava o ajuste de uma conta (nível 2) ou de uma reduzida numa regional. `$valor` null
     * apaga o ajuste (volta à sugestão).
     */
    public static function gravar(string $conta, int $regional, ?float $valor, int $usuarioId): void
    {
        $tela = self::montar();
        $anoMeta = (int)$tela['ano_meta'];
        $idx = $regional - 1;
        $nivel2 = [];
        foreach ($tela['linhas'] as $l) {
            if ($l['editavel']) {
                $nivel2[$l['codigo']] = true;
            }
        }
        $contaDaReduzida = null;
        foreach ($tela['reduzidas'] as $c => $lista) {
            foreach ($lista as $x) {
                if ($x['codigo'] === $conta && $x['editavel']) {
                    $contaDaReduzida = (string)$c;
                }
            }
        }
        if (!isset($nivel2[$conta]) && $contaDaReduzida === null) {
            throw new \InvalidArgumentException('Conta desconhecida: ' . $conta . '.');
        }
        $pdo = Database::conn();
        $pdo->beginTransaction();
        try {
            $grava = static function (string $c, float $v) use ($anoMeta, $regional, $usuarioId): void {
                Database::executar(
                    'INSERT INTO regional_distribuicao (ano, conta, regional, valor, atualizado_por, atualizado_em)
                     VALUES (?, ?, ?, ?, ?, NOW())
                     ON DUPLICATE KEY UPDATE valor = VALUES(valor), atualizado_por = VALUES(atualizado_por), atualizado_em = NOW()',
                    [$anoMeta, $c, $regional, round($v, 2), $usuarioId]
                );
            };
            $apaga = static function (string $c) use ($anoMeta, $regional): void {
                Database::executar('DELETE FROM regional_distribuicao WHERE ano = ? AND conta = ? AND regional = ?', [$anoMeta, $c, $regional]);
            };
            if (isset($nivel2[$conta])) {
                // A conta manda: as reduzidas dela nesta regional voltam a seguir a conta.
                foreach ($tela['reduzidas'][$conta] ?? [] as $x) {
                    $apaga($x['codigo']);
                }
                $valor === null ? $apaga($conta) : $grava($conta, $valor);
            } else {
                // A reduzida manda: fixa todas as reduzidas da conta nesta regional como estão
                // na tela, com a editada no valor novo; a conta vira a soma.
                $apaga($contaDaReduzida);
                foreach ($tela['reduzidas'][$contaDaReduzida] as $x) {
                    if ($x['codigo'] === $conta) {
                        $valor === null ? $apaga($conta) : $grava($conta, $valor);
                    } elseif ($valor !== null) {
                        $grava($x['codigo'], (float)$x['regionais'][$idx]);
                    }
                }
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    /** Apaga todos os ajustes à mão do ano: a tela volta à sugestão. */
    public static function restaurar(int $anoMeta): int
    {
        return Database::afetadas('DELETE FROM regional_distribuicao WHERE ano = ?', [$anoMeta]);
    }

    /**
     * As filiais de uma regional (1–3): as marcadas passam para ela (saindo de onde estavam),
     * as que eram dela e foram desmarcadas vão para "Sem regional".
     *
     * @param int[] $filialIds
     */
    public static function gravarFiliais(int $regional, array $filialIds, int $usuarioId): void
    {
        $negocioId = self::negocioId();
        $validas = array_column(self::filiais($negocioId), null, 'id');
        $ids = array_values(array_unique(array_map('intval', $filialIds)));
        foreach ($ids as $id) {
            if (!isset($validas[$id])) {
                throw new \InvalidArgumentException('Filial fora da Agropecuária (ou de outro negócio): ' . $id . '.');
            }
        }
        $pdo = Database::conn();
        $pdo->beginTransaction();
        try {
            foreach ($validas as $id => $f) {
                $marcada = in_array($id, $ids, true);
                if ($marcada && $f['regional'] !== $regional) {
                    Database::executar(
                        'INSERT INTO regional_filial (filial_id, regional, atualizado_por, atualizado_em) VALUES (?, ?, ?, NOW())
                         ON DUPLICATE KEY UPDATE regional = VALUES(regional), atualizado_por = VALUES(atualizado_por), atualizado_em = NOW()',
                        [$id, $regional, $usuarioId]
                    );
                } elseif (!$marcada && $f['regional'] === $regional) {
                    Database::executar('DELETE FROM regional_filial WHERE filial_id = ?', [$id]);
                }
            }
            Database::executar(
                'INSERT INTO regional_cadastro (regional, atualizado_por, atualizado_em) VALUES (?, ?, NOW())
                 ON DUPLICATE KEY UPDATE atualizado_por = VALUES(atualizado_por), atualizado_em = NOW()',
                [$regional, $usuarioId]
            );
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    /**
     * A carga inicial das filiais de cada regional (o cadastro do Qlik e do painel de
     * oportunidades, com Braço do Norte na Regional 1). Uma vez só, pela marca em
     * `carga_conteudo`; filial fora da Agro ou excluída é ignorada.
     *
     * @return array{gravadas:int, ignoradas:string[]}
     */
    public static function carregarFiliais(\PDO $pdo, array $carga): array
    {
        $st = $pdo->prepare('SELECT id FROM negocio WHERE cod_negocio = ?');
        $st->execute([self::NEGOCIO]);
        $negocioId = (int)$st->fetchColumn();
        $busca = $pdo->prepare('SELECT id FROM filial WHERE negocio_id = ? AND cod_filial = ?');
        $grava = $pdo->prepare('INSERT IGNORE INTO regional_filial (filial_id, regional, atualizado_por, atualizado_em) VALUES (?, ?, NULL, NOW())');
        $n = 0;
        $ignoradas = [];
        foreach ($carga['regionais'] as $regional => $cods) {
            foreach ($cods as $cod) {
                $cod = (string)$cod;
                if (in_array($cod, self::EXCLUIDAS, true)) {
                    $ignoradas[] = $cod;
                    continue;
                }
                $busca->execute([$negocioId, $cod]);
                $id = (int)$busca->fetchColumn();
                if (!$id) {
                    $ignoradas[] = $cod;
                    continue;
                }
                $grava->execute([$id, (int)$regional]);
                $n += $grava->rowCount();
            }
        }
        return ['gravadas' => $n, 'ignoradas' => $ignoradas];
    }
}
