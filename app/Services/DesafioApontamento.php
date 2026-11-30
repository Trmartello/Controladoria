<?php

namespace App\Services;

use App\Core\Database;

/**
 * APONTAMENTOS DO DESAFIO (cliente, 2026-11-29; prévias aprovadas no mesmo dia).
 *
 * "Nem toda oportunidade ou risco é aplicado 100% conforme sugerido": cada apontamento é uma
 * oportunidade (ou risco) numa conta do desafio de um negócio, com o VALOR APONTADO (positivo
 * melhora o resultado, negativo piora), a CONFIANÇA e o % A CONSIDERAR, que o administrador
 * ajusta. A célula do Desafio passa a ser
 *
 *     proposta padrão + Σ (valor apontado × % a considerar)
 *
 * pelo mesmo motor da proposta (`Projecao::aplicar`): o valor da conta entra como lançamento
 * do desafio e subtotais, resultado e margem saem de lá. Na Receita de Vendas o apontamento
 * entra primeiro, para custos e despesas acompanharem a receita como no desafio padrão.
 *
 * MESES MARCADOS ("seria ótimo, porém deveria considerar somente a diferença […] deixar um
 * valor factível em relação aos demais meses"): marcados os meses no gráfico, o valor apontado
 * é o quanto eles passam do PADRÃO — a mediana dos meses não marcados —, com o sinal de quem
 * deixa de acontecer: despesa acima do padrão que não se repete melhora o resultado; receita
 * acima do padrão que não se repete o piora. O mês marcado continua valendo o padrão.
 *
 * Nada daqui toca o que o negócio lançou ("Não altere nada, absolutamente nada, nas propostas
 * de negócio […] Apenas altere as informações na coluna desafio").
 */
final class DesafioApontamento
{
    /** % a considerar de cada grau de confiança, quando o administrador não informa outro. */
    public const CONFIANCA = ['ALTA' => 100.0, 'MEDIA' => 50.0, 'BAIXA' => 25.0];
    public const MAX_TITULO = 200;
    public const MAX_JUSTIFICATIVA = 4000;

    /**
     * Os apontamentos de um negócio no ano do desafio, por código de conta, do mais antigo
     * para o mais novo.
     *
     * @return array<string, list<array<string,mixed>>>
     */
    public static function doNegocio(int $negocioId, int $ano): array
    {
        $out = [];
        foreach (Database::todos(
            'SELECT a.*, c.codigo, u.nome AS autor, v.nome AS verificado_nome
               FROM desafio_apontamento a
               JOIN dre_conta c ON c.id = a.conta_id
               LEFT JOIN usuario u ON u.id = a.autor_id
               LEFT JOIN usuario v ON v.id = a.verificado_por
              WHERE a.negocio_id = ? AND a.ano = ?
              ORDER BY a.criado_em, a.id',
            [$negocioId, $ano]
        ) as $l) {
            $out[$l['codigo']][] = self::formatar($l);
        }
        return $out;
    }

    /** Um apontamento no formato da tela. */
    private static function formatar(array $l): array
    {
        $valor = (float)$l['valor_apontado'];
        $pct = (float)$l['pct_considerar'];
        $fixo = isset($l['valor_considerado']) && $l['valor_considerado'] !== null ? (float)$l['valor_considerado'] : null;
        return [
            'id' => (int)$l['id'], 'codigo' => (string)$l['codigo'],
            'titulo' => (string)$l['titulo'], 'justificativa' => (string)($l['justificativa'] ?? ''),
            'valor' => $valor, 'confianca' => (string)$l['confianca'], 'pct' => $pct,
            'considerado' => self::considerado($valor, $pct, $fixo),
            // O considerado digitado em reais (nulo = valor × %), e o % que ele dá.
            'considerado_fixo' => $fixo !== null,
            'pct_efetivo' => $fixo !== null ? (abs($valor) >= 0.005 ? round($fixo / $valor * 100, 2) : null) : $pct,
            'meses' => json_decode((string)($l['meses'] ?? ''), true) ?: [],
            'serie' => json_decode((string)($l['serie'] ?? ''), true) ?: null,
            'origem' => (string)$l['origem'], 'autor' => $l['autor'] ?? null,
            // A VERIFICAR COM O NEGÓCIO (2026-11-30): marcado e ainda não confirmado = pendente.
            'verificar' => !empty($l['verificar']),
            'pendente' => !empty($l['verificar']) && empty($l['verificado_em']),
            'verificado_em' => $l['verificado_em'] ?? null, 'verificado_por' => $l['verificado_nome'] ?? null,
            'carga' => $l['carga'] ?? null,
            'em' => (string)$l['criado_em'], 'atualizado_em' => $l['atualizado_em'] ?? null,
        ];
    }

    /**
     * O que entra no desafio: o valor apontado × o % a considerar, em reais — ou o considerado
     * digitado em reais, quando o administrador o fixou (2026-11-30: "o usuário pode redefinir o
     * percentual ou o valor absoluto").
     */
    public static function considerado(float $valor, float $pct, ?float $fixo = null): float
    {
        return $fixo !== null ? round($fixo, 2) : round($valor * $pct / 100, 2);
    }

    /**
     * O total considerado por conta (código => reais) de um negócio no ano do desafio.
     *
     * @return array<string,float>
     */
    public static function considerados(int $negocioId, int $ano): array
    {
        $out = [];
        foreach (Database::todos(
            'SELECT c.codigo, a.valor_apontado, a.pct_considerar, a.valor_considerado
               FROM desafio_apontamento a JOIN dre_conta c ON c.id = a.conta_id
              WHERE a.negocio_id = ? AND a.ano = ?',
            [$negocioId, $ano]
        ) as $l) {
            $out[$l['codigo']] = ($out[$l['codigo']] ?? 0.0) + self::considerado((float)$l['valor_apontado'], (float)$l['pct_considerar'],
                $l['valor_considerado'] !== null ? (float)$l['valor_considerado'] : null);
        }
        return array_filter($out, static fn ($v) => abs($v) >= 0.005);
    }

    /**
     * O desafio com os apontamentos: cada conta apontada vira um lançamento em VALOR do
     * desafio (o que a linha vale no desafio sem ela + o considerado) e o motor refaz tudo.
     * A Receita de Vendas vai primeiro, para os custos e as despesas que a acompanham no
     * desafio partirem dela; as demais contas partem do desafio já com a receita.
     *
     * Na Receita de Vendas o valor lançado é SEM a CBS (formato de 2027, como na tela), e o
     * motor a põe de volta (`Projecao::aplicar`): o considerado vale na régua da tela.
     *
     * @param callable(array):array $aplicar  o motor do desafio, recebendo os lançamentos
     * @param array<string,array>   $lancados os lançamentos do desafio que já existem
     * @param array<string,float>   $cons     o considerado por conta
     */
    public static function aplicarNoDesafio(callable $aplicar, array $linhasDesafio, array $lancados, array $cons, ?float $taxaPisCofins): array
    {
        if (!$cons) {
            return $linhasDesafio;
        }
        $t = $taxaPisCofins !== null && $taxaPisCofins > 0 && $taxaPisCofins < 1 ? $taxaPisCofins : null;
        $valor = static function (array $linhas, string $codigo, float $delta) use ($t): array {
            $p = (float)(array_column($linhas, 'proposta', 'codigo')[$codigo] ?? 0.0);
            if ($codigo === Projecao::LINHA_RECEITA && $t !== null) {
                $p *= 1 - $t;
            }
            return ['codigo' => $codigo, 'entrada' => 'VALOR', 'valor' => (string)round($p + $delta, 2), 'percentual' => null];
        };
        $base = $linhasDesafio;
        if (isset($cons[Projecao::LINHA_RECEITA])) {
            $lancados[Projecao::LINHA_RECEITA] = $valor($base, Projecao::LINHA_RECEITA, $cons[Projecao::LINHA_RECEITA]);
            $base = $aplicar($lancados);
        }
        foreach ($cons as $codigo => $delta) {
            if ($codigo !== Projecao::LINHA_RECEITA) {
                $lancados[$codigo] = $valor($base, (string)$codigo, $delta);
            }
        }
        return $aplicar($lancados);
    }

    /**
     * A série mensal de cada linha de nível 2 do negócio, para os gráficos: os dois anos
     * anteriores inteiros (`dre_historico_mes`, do Qlik, e `dre_valor` onde houver) e o ano
     * corrente até o corte (`dre_valor`). Código => lista de [ano, mês, valor].
     *
     * @return array<string, list<array{0:int,1:int,2:float}>>
     */
    public static function historico(int $negocioId, int $ano, int $corte): array
    {
        $v = [];
        foreach (Database::todos(
            'SELECT c.codigo, h.ano, h.mes, h.valor FROM dre_historico_mes h JOIN dre_conta c ON c.id = h.conta_id
              WHERE h.negocio_id = ? AND h.ano BETWEEN ? AND ? AND c.nivel = 2',
            [$negocioId, $ano - 2, $ano - 1]
        ) as $l) {
            $v[$l['codigo']][(int)$l['ano'] * 100 + (int)$l['mes']] = (float)$l['valor'];
        }
        // A DRE do sistema manda onde existe (nov–dez do ano anterior e o ano corrente).
        foreach (Database::todos(
            "SELECT c.codigo, v.ano, v.mes, SUM(v.valor) valor FROM dre_valor v JOIN dre_conta c ON c.id = v.conta_id
              WHERE v.negocio_id = ? AND v.tipo = 'REAL' AND c.nivel = 2
                AND ((v.ano BETWEEN ? AND ?) OR (v.ano = ? AND v.mes <= ?))
              GROUP BY c.codigo, v.ano, v.mes",
            [$negocioId, $ano - 2, $ano - 1, $ano, $corte]
        ) as $l) {
            $v[$l['codigo']][(int)$l['ano'] * 100 + (int)$l['mes']] = (float)$l['valor'];
        }
        $out = [];
        foreach ($v as $codigo => $meses) {
            ksort($meses);
            $out[$codigo] = array_map(static fn ($k, $x) => [intdiv($k, 100), $k % 100, round($x, 2)], array_keys($meses), $meses);
        }
        return $out;
    }

    /**
     * O valor apontado pelos MESES MARCADOS: o quanto eles passam do padrão (a mediana dos
     * meses não marcados), com o sinal de quem deixa de acontecer. Null quando não há mês
     * marcado que exista na série, ou nenhum mês fora dos marcados para dar o padrão.
     *
     * @param list<array{0:int,1:int,2:float}> $pontos
     * @param list<string>                     $meses  "2026-03"
     * @return array{valor:float, padrao:float}|null
     */
    public static function valorDosMeses(array $pontos, array $meses): ?array
    {
        $marcados = array_flip($meses);
        $dentro = [];
        $fora = [];
        foreach ($pontos as [$a, $m, $x]) {
            $chave = sprintf('%04d-%02d', $a, $m);
            if (isset($marcados[$chave])) {
                $dentro[] = (float)$x;
            } else {
                $fora[] = (float)$x;
            }
        }
        if (!$dentro || !$fora) {
            return null;
        }
        sort($fora);
        $n = count($fora);
        $padrao = $n % 2 ? $fora[intdiv($n, 2)] : ($fora[$n / 2 - 1] + $fora[$n / 2]) / 2;
        $valor = 0.0;
        foreach ($dentro as $x) {
            $valor -= $x - $padrao;
        }
        return ['valor' => round($valor, 2), 'padrao' => round($padrao, 2)];
    }

    /** Lê os meses informados ("2026-03"), sem repetir, em ordem; recusa formato estranho. */
    public static function lerMeses(mixed $bruto): ?array
    {
        if ($bruto === null || $bruto === '' || $bruto === []) {
            return [];
        }
        if (!is_array($bruto)) {
            return null;
        }
        $out = [];
        foreach ($bruto as $m) {
            if (!is_string($m) || !preg_match('/^(20\d\d)-(0[1-9]|1[0-2])$/', $m)) {
                return null;
            }
            $out[$m] = true;
        }
        $out = array_keys($out);
        sort($out);
        return $out;
    }

    /**
     * A carga do histórico mensal (`database/dre_historico_*.php`) em `dre_historico_mes`:
     * regrava os anos da carga, negócio por código e linha por código. Negócio ou linha fora do
     * cadastro ficam de fora (e são contados).
     *
     * @return array{valores:int, negocios:int, ignorados:list<string>}
     */
    public static function carregarHistorico(\PDO $pdo, array $a): array
    {
        $neg = [];
        foreach ($pdo->query('SELECT id, cod_negocio FROM negocio') as $r) {
            $neg[(string)$r['cod_negocio']] = (int)$r['id'];
        }
        $conta = [];
        foreach ($pdo->query('SELECT id, codigo FROM dre_conta') as $r) {
            $conta[(string)$r['codigo']] = (int)$r['id'];
        }
        $anos = array_map('intval', $a['anos']);
        $pdo->beginTransaction();
        try {
            $pdo->exec('DELETE FROM dre_historico_mes WHERE ano IN (' . implode(',', $anos) . ')');
            $ins = $pdo->prepare('INSERT INTO dre_historico_mes (negocio_id, conta_id, ano, mes, valor) VALUES (?, ?, ?, ?, ?)');
            $n = 0;
            $negs = 0;
            $ignorados = [];
            foreach ($a['negocios'] as $cod => $linhas) {
                if (!isset($neg[(string)$cod])) {
                    $ignorados[] = "negócio {$cod}";
                    continue;
                }
                $negs++;
                foreach ($linhas as $codigo => $valores) {
                    if (!isset($conta[(string)$codigo])) {
                        $ignorados[] = "linha {$codigo}";
                        continue;
                    }
                    foreach (array_values($valores) as $i => $v) {
                        $ins->execute([$neg[(string)$cod], $conta[(string)$codigo], $anos[intdiv($i, 12)], $i % 12 + 1, (float)$v]);
                        $n++;
                    }
                }
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return ['valores' => $n, 'negocios' => $negs, 'ignorados' => array_values(array_unique($ignorados))];
    }

    /**
     * A carga dos APONTAMENTOS SUGERIDOS (`database/desafio_apontamentos_*.php`, o mapeamento das
     * oportunidades): apaga o desafio digitado antes pelos administradores naquele ano
     * (`negocio_desafio_valor`; autorizado pelo cliente em 29/11) e as sugestões de uma carga
     * anterior, e grava cada apontamento como SUGESTAO, com o % da confiança. O que o negócio
     * avaliou no quadro de oportunidades manda: "Considerar" (vai se repetir) tira a sugestão;
     * "Desconsiderar" a leva a confiança Alta. Os apontamentos dos administradores ficam.
     *
     * @return array{gravados:int, fora:int, altas:int, apagados_desafio:int, ignorados:list<string>}
     */
    public static function carregarSugestoes(\PDO $pdo, array $a): array
    {
        $ano = (int)$a['ano'];
        $neg = [];
        foreach ($pdo->query('SELECT id, cod_negocio FROM negocio') as $r) {
            $neg[(string)$r['cod_negocio']] = (int)$r['id'];
        }
        $conta = [];
        foreach ($pdo->query('SELECT id, codigo FROM dre_conta') as $r) {
            $conta[(string)$r['codigo']] = (int)$r['id'];
        }
        $aval = [];
        $st = $pdo->prepare('SELECT negocio_id, conta, decisao FROM negocio_item_avaliacao WHERE ano = ?');
        $st->execute([$ano]);
        foreach ($st as $r) {
            $aval[(int)$r['negocio_id']][(string)$r['conta']] = (string)$r['decisao'];
        }
        $pdo->beginTransaction();
        try {
            $del = $pdo->prepare('DELETE FROM negocio_desafio_valor WHERE ano = ?');
            $del->execute([$ano]);
            $apagados = $del->rowCount();
            $pdo->prepare("DELETE FROM desafio_apontamento WHERE ano = ? AND origem = 'SUGESTAO'")->execute([$ano]);
            $ins = $pdo->prepare(
                "INSERT INTO desafio_apontamento (negocio_id, ano, conta_id, titulo, justificativa, valor_apontado, confianca,
                                                  pct_considerar, meses, serie, origem, autor_id, criado_em)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUGESTAO', NULL, NOW())"
            );
            $gravados = 0;
            $fora = 0;
            $altas = 0;
            $ignorados = [];
            foreach ($a['apontamentos'] as $p) {
                $nid = $neg[(string)$p['negocio']] ?? null;
                $cid = $conta[(string)$p['conta']] ?? null;
                if (!$nid || !$cid) {
                    $ignorados[] = "{$p['negocio']}/{$p['conta']}";
                    continue;
                }
                $conf = (string)$p['confianca'];
                $justificativa = (string)$p['justificativa'];
                $decisao = !empty($p['avaliacao']) ? ($aval[$nid][(string)$p['avaliacao']] ?? null) : null;
                if ($decisao === 'CONSIDERAR') {
                    $fora++;
                    continue;
                }
                if ($decisao === 'DESCONSIDERAR' && $conf !== 'ALTA') {
                    $conf = 'ALTA';
                    $altas++;
                    $justificativa .= ' Na carga, o negócio já tinha marcado Desconsiderar (não se repete): confiança Alta.';
                }
                $ins->execute([$nid, $ano, $cid, mb_substr((string)$p['titulo'], 0, self::MAX_TITULO), $justificativa,
                    round((float)$p['valor'], 2), $conf, self::CONFIANCA[$conf] ?? 50.0,
                    !empty($p['meses']) ? json_encode(array_values($p['meses'])) : null,
                    !empty($p['serie']) ? json_encode($p['serie']) : null]);
                $gravados++;
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return ['gravados' => $gravados, 'fora' => $fora, 'altas' => $altas, 'apagados_desafio' => $apagados,
            'ignorados' => array_values(array_unique($ignorados))];
    }

    /** As sugestões genéricas da linha que a análise por conta reduzida substitui (opção A). */
    public const GENERICAS_DA_LINHA = ["Meses de % acima do padr%", "Margem bruta abaixo%", "%acima do melhor % da receita"];

    /**
     * A carga da ANÁLISE POR CONTA REDUZIDA (`database/desafio_reduzidas_*.php`, cliente 2026-11-30):
     * cada item vira SUGESTÃO marcada "⚠ Verificar com o negócio", com o % da confiança e a marca
     * `carga`; e, pela OPÇÃO A ("a reduzida substitui a genérica"), nas linhas em que entram itens de
     * despesa, as sugestões genéricas da linha que ninguém editou cedem o mesmo considerado (fixado em
     * reais, com a razão na justificativa) — para não contar duas vezes a mesma redução.
     *
     * @return array{gravados:int, ignorados:list<string>, genericas:int, cedido:float}
     */
    public static function carregarReduzidas(\PDO $pdo, array $a): array
    {
        $ano = (int)$a['ano'];
        $neg = [];
        foreach ($pdo->query('SELECT id, cod_negocio FROM negocio') as $r) {
            $neg[(string)$r['cod_negocio']] = (int)$r['id'];
        }
        $conta = [];
        foreach ($pdo->query('SELECT id, codigo FROM dre_conta') as $r) {
            $conta[(string)$r['codigo']] = (int)$r['id'];
        }
        $pdo->beginTransaction();
        try {
            $pdo->prepare('DELETE FROM desafio_apontamento WHERE ano = ? AND carga = ?')->execute([$ano, $a['chave']]);
            $ins = $pdo->prepare(
                "INSERT INTO desafio_apontamento (negocio_id, ano, conta_id, titulo, justificativa, valor_apontado, confianca,
                                                  pct_considerar, origem, autor_id, verificar, carga, criado_em)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SUGESTAO', NULL, 1, ?, NOW())"
            );
            $gravados = 0;
            $ignorados = [];
            $porLinha = [];   // considerado novo de despesa por negócio × conta
            foreach ($a['apontamentos'] as $p) {
                $nid = $neg[(string)$p['negocio']] ?? null;
                $cid = $conta[(string)$p['conta']] ?? null;
                $conf = strtoupper((string)$p['confianca']);
                if (!$nid || !$cid || !isset(self::CONFIANCA[$conf])) {
                    $ignorados[] = "{$p['negocio']}/{$p['conta']}";
                    continue;
                }
                $pct = self::CONFIANCA[$conf];
                $valor = round((float)$p['valor'], 2);
                $ins->execute([$nid, $ano, $cid, mb_substr((string)$p['titulo'], 0, self::MAX_TITULO), (string)$p['justificativa'],
                    $valor, $conf, $pct, $a['chave']]);
                $gravados++;
                if ($valor > 0) {
                    $porLinha["{$nid}|{$cid}"] = ($porLinha["{$nid}|{$cid}"] ?? 0) + $valor * $pct / 100;
                }
            }
            // OPÇÃO A: as genéricas da linha cedem o considerado novo (as que ninguém editou).
            [$genericas, $cedido] = self::cederGenericas($pdo, $ano, $porLinha);
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return ['gravados' => $gravados, 'ignorados' => array_values(array_unique($ignorados)), 'genericas' => $genericas,
            'cedido' => round($cedido, 2)];
    }

    /**
     * OPÇÃO A (cliente, 2026-11-30): nas linhas em que entra considerado novo de despesa
     * (`$porLinha` = "negócio|conta" => considerado), as sugestões genéricas da linha que ninguém editou
     * cedem o mesmo valor (fixado em reais, com a razão na justificativa) — sem contar duas vezes.
     *
     * @return array{0:int, 1:float} [genéricas alteradas, total cedido]
     */
    private static function cederGenericas(\PDO $pdo, int $ano, array $porLinha): array
    {
        $like = implode(' OR ', array_fill(0, count(self::GENERICAS_DA_LINHA), 'titulo LIKE ?'));
        $sel = $pdo->prepare(
            "SELECT id, valor_apontado, pct_considerar FROM desafio_apontamento
              WHERE negocio_id = ? AND ano = ? AND conta_id = ? AND origem = 'SUGESTAO' AND carga IS NULL
                AND atualizado_em IS NULL AND valor_considerado IS NULL AND valor_apontado > 0 AND ({$like}) ORDER BY id"
        );
        $upd = $pdo->prepare(
            "UPDATE desafio_apontamento SET valor_considerado = ?, justificativa = CONCAT(justificativa, ?) WHERE id = ?"
        );
        $genericas = 0;
        $cedido = 0.0;
        foreach ($porLinha as $chave => $novo) {
            [$nid, $cid] = array_map('intval', explode('|', $chave));
            $sel->execute(array_merge([$nid, $ano, $cid], self::GENERICAS_DA_LINHA));
            $gs = $sel->fetchAll(\PDO::FETCH_ASSOC);
            $total = array_sum(array_map(static fn ($g) => (float)$g['valor_apontado'] * (float)$g['pct_considerar'] / 100, $gs));
            if ($total <= 0.005 || $novo <= 0) {
                continue;
            }
            $ceder = min($novo, $total);
            foreach ($gs as $g) {
                $antes = (float)$g['valor_apontado'] * (float)$g['pct_considerar'] / 100;
                $menos = round($ceder * $antes / $total, 2);
                $depois = round(max(0.0, $antes - $menos), 2);
                $upd->execute([$depois, ' Análise por conta reduzida (30/11/2026, opção A): os apontamentos das contas reduzidas desta linha '
                    . 'substituem esta estimativa da linha — o considerado cedeu ' . number_format($antes - $depois, 0, ',', '.')
                    . ' (de ' . number_format($antes, 0, ',', '.') . ' para ' . number_format($depois, 0, ',', '.') . ').', (int)$g['id']]);
                $genericas++;
                $cedido += $antes - $depois;
            }
        }
        return [$genericas, round($cedido, 2)];
    }

    /**
     * As MULTAS não se repetem (cliente, 2026-11-30: "multas não deveriam se repetir"): as sugestões
     * de multa que ninguém editou ("Não recorrente: 3103 …" / "Repete em 2027?: …") passam a "Cortar
     * em 2027", Alta 100%; as multas que não tinham apontamento (abaixo do mínimo da análise) entram
     * como sugestão marcada a verificar, a 100%; e as genéricas da linha cedem o aumento (opção A).
     *
     * @param array{chave:string, ano:int, reduzidas:list<string>, apontamentos:list<array>} $a
     * @return array{promovidas:int, gravados:int, genericas:int, cedido:float}
     */
    public static function carregarMultas(\PDO $pdo, array $a): array
    {
        $ano = (int)$a['ano'];
        $porLinha = [];
        $pdo->beginTransaction();
        try {
            $promovidas = 0;
            $sel = $pdo->prepare(
                "SELECT id, negocio_id, conta_id, titulo, valor_apontado, pct_considerar FROM desafio_apontamento
                  WHERE ano = ? AND origem = 'SUGESTAO' AND atualizado_em IS NULL AND valor_considerado IS NULL
                    AND valor_apontado > 0 AND pct_considerar < 100 AND (titulo LIKE ? OR titulo LIKE ?)"
            );
            $upd = $pdo->prepare(
                "UPDATE desafio_apontamento SET titulo = ?, confianca = 'ALTA', pct_considerar = 100, verificar = 1,
                        justificativa = CONCAT(justificativa, ?) WHERE id = ?"
            );
            foreach ($a['reduzidas'] as $red) {
                $sel->execute([$ano, "Não recorrente: {$red} %", "Repete em 2027?: {$red} %"]);
                foreach ($sel->fetchAll(\PDO::FETCH_ASSOC) as $r) {
                    $titulo = preg_replace('/^(Não recorrente|Repete em 2027\?): /u', 'Cortar em 2027: ', (string)$r['titulo']);
                    $upd->execute([mb_substr($titulo, 0, self::MAX_TITULO), ' Multas não se repetem (cliente, 30/11/2026): cortar em 2027, '
                        . 'considerado a 100% (era ' . rtrim(rtrim(number_format((float)$r['pct_considerar'], 2, ',', ''), '0'), ',') . '%).', (int)$r['id']]);
                    $k = "{$r['negocio_id']}|{$r['conta_id']}";
                    $porLinha[$k] = ($porLinha[$k] ?? 0) + (float)$r['valor_apontado'] * (100 - (float)$r['pct_considerar']) / 100;
                    $promovidas++;
                }
            }
            $neg = [];
            foreach ($pdo->query('SELECT id, cod_negocio FROM negocio') as $r) {
                $neg[(string)$r['cod_negocio']] = (int)$r['id'];
            }
            $conta = [];
            foreach ($pdo->query('SELECT id, codigo FROM dre_conta') as $r) {
                $conta[(string)$r['codigo']] = (int)$r['id'];
            }
            $pdo->prepare('DELETE FROM desafio_apontamento WHERE ano = ? AND carga = ?')->execute([$ano, $a['chave']]);
            $ins = $pdo->prepare(
                "INSERT INTO desafio_apontamento (negocio_id, ano, conta_id, titulo, justificativa, valor_apontado, confianca,
                                                  pct_considerar, origem, autor_id, verificar, carga, criado_em)
                 VALUES (?, ?, ?, ?, ?, ?, 'ALTA', 100, 'SUGESTAO', NULL, 1, ?, NOW())"
            );
            $gravados = 0;
            foreach ($a['apontamentos'] as $p) {
                $nid = $neg[(string)$p['negocio']] ?? null;
                $cid = $conta[(string)$p['conta']] ?? null;
                if (!$nid || !$cid) {
                    continue;
                }
                $valor = round((float)$p['valor'], 2);
                $ins->execute([$nid, $ano, $cid, mb_substr((string)$p['titulo'], 0, self::MAX_TITULO), (string)$p['justificativa'], $valor, $a['chave']]);
                $gravados++;
                $porLinha["{$nid}|{$cid}"] = ($porLinha["{$nid}|{$cid}"] ?? 0) + $valor;
            }
            [$genericas, $cedido] = self::cederGenericas($pdo, $ano, $porLinha);
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return ['promovidas' => $promovidas, 'gravados' => $gravados, 'genericas' => $genericas, 'cedido' => $cedido];
    }

    /**
     * Corrige textos de uma carga já aplicada, só onde ninguém editou: o título e a justificativa
     * antigos têm de bater exatamente. (2026-11-30: os pontos da varredura saíram com os valores em
     * dobro — a soma do negócio com as filiais.)
     *
     * @param list<array{negocio:string, conta:string, de_titulo:string, de_justificativa:string, titulo:string, justificativa:string}> $itens
     */
    public static function corrigirTextos(\PDO $pdo, int $ano, string $carga, array $itens): int
    {
        $up = $pdo->prepare(
            "UPDATE desafio_apontamento a JOIN negocio n ON n.id = a.negocio_id JOIN dre_conta c ON c.id = a.conta_id
                SET a.titulo = ?, a.justificativa = ?
              WHERE a.ano = ? AND a.carga = ? AND n.cod_negocio = ? AND c.codigo = ? AND a.titulo = ? AND a.justificativa = ?"
        );
        $n = 0;
        foreach ($itens as $i) {
            $up->execute([$i['titulo'], $i['justificativa'], $ano, $carga, $i['negocio'], $i['conta'], $i['de_titulo'], $i['de_justificativa']]);
            $n += $up->rowCount();
        }
        return $n;
    }

    /**
     * A carga dos PONTOS A VERIFICAR COM O NEGÓCIO (`database/desafio_pontos_verificar_*.php`,
     * revisão da administração): regrava os pontos daquela carga (`carga` = a chave) como
     * apontamentos do administrador, sem autor, marcados `verificar` e a 100% (Alta); e põe nas
     * sugestões do PPR o texto da decisão da empresa.
     *
     * @return array{gravados:int, ppr:int, ignorados:list<string>}
     */
    public static function carregarPontos(\PDO $pdo, array $a): array
    {
        $ano = (int)$a['ano'];
        $neg = [];
        foreach ($pdo->query('SELECT id, cod_negocio FROM negocio') as $r) {
            $neg[(string)$r['cod_negocio']] = (int)$r['id'];
        }
        $conta = [];
        foreach ($pdo->query('SELECT id, codigo FROM dre_conta') as $r) {
            $conta[(string)$r['codigo']] = (int)$r['id'];
        }
        $pdo->beginTransaction();
        try {
            $pdo->prepare('DELETE FROM desafio_apontamento WHERE ano = ? AND carga = ?')->execute([$ano, $a['chave']]);
            $ins = $pdo->prepare(
                "INSERT INTO desafio_apontamento (negocio_id, ano, conta_id, titulo, justificativa, valor_apontado, confianca,
                                                  pct_considerar, origem, autor_id, verificar, carga, criado_em)
                 VALUES (?, ?, ?, ?, ?, ?, 'ALTA', 100, 'ADMIN', NULL, 1, ?, NOW())"
            );
            $gravados = 0;
            $ignorados = [];
            foreach ($a['pontos'] as $p) {
                $nid = $neg[(string)$p['negocio']] ?? null;
                $cid = $conta[(string)$p['conta']] ?? null;
                if (!$nid || !$cid) {
                    $ignorados[] = "{$p['negocio']}/{$p['conta']}";
                    continue;
                }
                $ins->execute([$nid, $ano, $cid, mb_substr((string)$p['titulo'], 0, self::MAX_TITULO), (string)$p['justificativa'],
                    round((float)$p['valor'], 2), $a['chave']]);
                $gravados++;
            }
            $ppr = 0;
            if (!empty($a['ppr'])) {
                $up = $pdo->prepare(
                    "UPDATE desafio_apontamento SET titulo = ?, justificativa = CONCAT(?, justificativa)
                      WHERE ano = ? AND origem = 'SUGESTAO' AND (titulo LIKE 'PPR de 1,0 sal%' OR titulo = ?)
                        AND LEFT(justificativa, CHAR_LENGTH(?)) <> ?"
                );
                $up->execute([$a['ppr']['titulo'], $a['ppr']['prefixo'], $ano, $a['ppr']['titulo'], $a['ppr']['prefixo'], $a['ppr']['prefixo']]);
                $ppr = $up->rowCount();
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return ['gravados' => $gravados, 'ppr' => $ppr, 'ignorados' => array_values(array_unique($ignorados))];
    }

    /** Grava um apontamento novo e devolve o id. */
    public static function criar(int $negocioId, int $ano, int $contaId, array $d, int $autorId): int
    {
        return (int)Database::executar(
            'INSERT INTO desafio_apontamento (negocio_id, ano, conta_id, titulo, justificativa, valor_apontado, confianca,
                                              pct_considerar, valor_considerado, meses, serie, origem, autor_id, verificar, criado_em)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())',
            [$negocioId, $ano, $contaId, $d['titulo'], $d['justificativa'] ?: null, round((float)$d['valor'], 2),
                $d['confianca'], round((float)$d['pct'], 2), isset($d['considerado']) && $d['considerado'] !== null ? round((float)$d['considerado'], 2) : null,
                $d['meses'] ? json_encode($d['meses']) : null,
                !empty($d['serie']) ? json_encode($d['serie']) : null, ($d['origem'] ?? 'ADMIN') === 'SUGESTAO' ? 'SUGESTAO' : 'ADMIN', $autorId, !empty($d['verificar']) ? 1 : 0]
        );
    }

    /** Atualiza o que o administrador edita num apontamento (a série e a origem ficam). */
    public static function editar(int $id, array $d): void
    {
        Database::executar(
            'UPDATE desafio_apontamento SET titulo = ?, justificativa = ?, valor_apontado = ?, confianca = ?, pct_considerar = ?,
                    valor_considerado = ?, meses = ?, atualizado_em = NOW() WHERE id = ?',
            [$d['titulo'], $d['justificativa'] ?: null, round((float)$d['valor'], 2), $d['confianca'], round((float)$d['pct'], 2),
                isset($d['considerado']) && $d['considerado'] !== null ? round((float)$d['considerado'], 2) : null,
                $d['meses'] ? json_encode($d['meses']) : null, $id]
        );
    }

    /** Um apontamento pelo id (com o código da conta), ou null. */
    public static function um(int $id): ?array
    {
        $l = Database::um(
            'SELECT a.*, c.codigo, u.nome AS autor, v.nome AS verificado_nome FROM desafio_apontamento a JOIN dre_conta c ON c.id = a.conta_id
              LEFT JOIN usuario u ON u.id = a.autor_id LEFT JOIN usuario v ON v.id = a.verificado_por WHERE a.id = ?',
            [$id]
        );
        return $l ? self::formatar($l) + ['negocio_id' => (int)$l['negocio_id'], 'ano' => (int)$l['ano']] : null;
    }

    /** Confirma (ou desfaz a confirmação de) um ponto a verificar com o negócio. */
    public static function marcarVerificado(int $id, bool $verificado, int $usuarioId): void
    {
        Database::executar(
            'UPDATE desafio_apontamento SET verificado_em = ?, verificado_por = ? WHERE id = ?',
            [$verificado ? date('Y-m-d H:i:s') : null, $verificado ? $usuarioId : null, $id]
        );
    }

    /** Liga ou desliga a marca "verificar com o negócio" (sem apagar a confirmação já feita). */
    public static function marcarAVerificar(int $id, bool $verificar): void
    {
        Database::executar('UPDATE desafio_apontamento SET verificar = ? WHERE id = ?', [$verificar ? 1 : 0, $id]);
    }

    /** Exclui um apontamento; devolve se existia. */
    public static function excluir(int $id): bool
    {
        return Database::afetadas('DELETE FROM desafio_apontamento WHERE id = ?', [$id]) > 0;
    }
}
