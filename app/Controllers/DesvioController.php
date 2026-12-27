<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Services\Consolidacao;
use App\Services\Desvio;

/**
 * Tratamento do desvio (tema 14b): ler vale para quem lê o plano; tratar, para quem o edita. Cada ação grava na hora e
 * devolve o tratamento inteiro, já com a etapa recalculada.
 *
 * O retrato do indicador (real, meta e "até mar") vem da TELA: a regra que diz qual mês comparar mora lá
 * (`SecaoMetas.metaReal`), e uma segunda versão em PHP faria a janela mostrar um número diferente do cartão.
 */
final class DesvioController
{
    /** Os textos que se gravam um a um, com o limite de cada um. `observacao` e `nota` moram no giro em curso. */
    private const TEXTOS = ['observacao' => 5000, 'padronizacao' => 5000, 'padrao_quem' => 255, 'conclusao' => 5000];

    public function listar(int $indicadorId): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        Auth::exigirAcessoPlanejamento($planId);
        $this->exigirIndicador($indicadorId, $planId);
        Consolidacao::reconciliar($planId);
        Json::ok(Desvio::doIndicador($indicadorId));
    }

    public function abrir(int $indicadorId): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirIndicador($indicadorId, $planId);
        $ano = (int)($d['ano'] ?? 0);
        if ($ano < 2000 || $ano > 2100) {
            Json::erro('Informe o ano do desvio.');
        }
        $retrato = $this->retrato($d);
        $pdo = Database::conn();
        $pdo->beginTransaction();
        try {
            // A linha do indicador é a trava: dois cliques ao mesmo tempo abririam dois tratamentos.
            Database::um('SELECT id FROM indicador WHERE id = ? FOR UPDATE', [$indicadorId]);
            if (!Database::um("SELECT id FROM desvio WHERE indicador_id = ? AND situacao = 'ABERTO'", [$indicadorId])) {
                $id = (int)Database::executar(
                    'INSERT INTO desvio (indicador_id, ano, aberto_por) VALUES (?, ?, ?)',
                    [$indicadorId, $ano, $this->quem()]
                );
                $this->novoGiro($id, 1, $retrato);
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        Json::ok(Desvio::doIndicador($indicadorId));
    }

    public function salvar(int $id): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $t = Desvio::um($id);
        if (!$t || !Database::um('SELECT id FROM indicador WHERE id = ? AND planejamento_id = ?', [$t['indicador_id'], $planId])) {
            Json::erro('Tratamento não encontrado neste planejamento.', 404);
        }
        if ($t['situacao'] !== 'ABERTO') {
            Json::erro('Este tratamento já foi encerrado.', 409);
        }
        $giro = $t['giros'][count($t['giros']) - 1];
        $causas = array_column($giro['causas'], null, 'id');
        $validas = array_filter($giro['causas'], static fn ($c) => $c['valida'] === 1);
        // Verificado como efetivo, a análise do giro fica como estava: é o que a verificação julgou.
        $analise = static function () use ($giro): void {
            if ($giro['efetivo'] !== null) {
                Json::erro('A causa já foi verificada. Desfaça a verificação para mudar a análise.', 409);
            }
        };

        switch ((string)($d['acao'] ?? '')) {
            case 'tipo':
                $tipo = (string)($d['tipo'] ?? '');
                if (!in_array($tipo, ['MELHORIA', 'ANOMALIA'], true)) {
                    Json::erro('Escolha Anomalia ou Melhoria.');
                }
                $analise();
                Database::executar('UPDATE desvio SET tipo = ? WHERE id = ?', [$tipo, $id]);
                break;
            case 'texto':
                $campo = (string)($d['campo'] ?? '');
                if (!isset(self::TEXTOS[$campo])) {
                    Json::erro('Campo desconhecido.');
                }
                $texto = mb_substr(trim((string)($d['texto'] ?? '')), 0, self::TEXTOS[$campo]) ?: null;
                if ($campo === 'observacao') {
                    $analise();
                    Database::executar('UPDATE desvio_giro SET observacao = ? WHERE id = ?', [$texto, $giro['id']]);
                } else {
                    Database::executar("UPDATE desvio SET {$campo} = ? WHERE id = ?", [$texto, $id]);
                }
                break;
            case 'perda':
                Database::executar('UPDATE desvio SET perda = ? WHERE id = ?', [$this->numero($d['perda'] ?? null, 'A perda estimada', 0), $id]);
                break;
            case 'causa':
                $analise();
                $this->salvarCausa($d, $giro['id'], $causas);
                break;
            case 'causa_valida':
                $analise();
                $causa = $this->causa($d, $causas);
                $valida = array_key_exists('valida', $d) && $d['valida'] !== null ? (int)(bool)$d['valida'] : null;
                if ($valida !== 1 && $causa['acoes']) {
                    Json::erro('Esta causa tem ação ligada: desligue a ação antes de dizer que a causa não é válida.');
                }
                Database::executar('UPDATE desvio_causa SET valida = ? WHERE id = ?', [$valida, $causa['id']]);
                break;
            case 'causa_excluir':
                $analise();
                $causa = $this->causa($d, $causas);
                Database::executar('DELETE FROM desvio_causa WHERE id = ?', [$causa['id']]);
                break;
            case 'ligar_acao':
                $analise();
                if (!Desvio::ligarAcao($this->causa($d, $causas)['id'], (int)($d['desdobramento_id'] ?? 0), $planId)) {
                    Json::erro('A ação só se liga a uma causa válida, e precisa ser deste plano.');
                }
                break;
            case 'desligar_acao':
                $analise();
                Database::executar(
                    'DELETE FROM desvio_acao WHERE causa_id = ? AND desdobramento_id = ?',
                    [$this->causa($d, $causas)['id'], (int)($d['desdobramento_id'] ?? 0)]
                );
                break;
            case 'verificar':
                if ($t['tipo'] !== 'MELHORIA') {
                    Json::erro('A verificação é do caminho de melhoria.');
                }
                $analise();
                $this->exigirAcoes($validas);
                $efetivo = !empty($d['efetivo']) ? 1 : 0;
                $r = $this->retrato($d);
                $pdo = Database::conn();
                $pdo->beginTransaction();
                try {
                    Database::executar(
                        'UPDATE desvio_giro SET efetivo = ?, nota = ?, real_depois = ?, meta_depois = ?, ate_depois = ?,
                                verificado_por = ?, verificado_em = NOW() WHERE id = ? AND efetivo IS NULL',
                        [$efetivo, mb_substr(trim((string)($d['nota'] ?? '')), 0, 5000) ?: null, ...$r, $this->quem(), $giro['id']]
                    );
                    if (!$efetivo) {
                        $this->novoGiro($id, $giro['numero'] + 1, $r);
                    }
                    $pdo->commit();
                } catch (\Throwable $e) {
                    $pdo->rollBack();
                    throw $e;
                }
                break;
            case 'desfazer_verificacao':
                Database::executar(
                    'UPDATE desvio_giro SET efetivo = NULL, nota = NULL, real_depois = NULL, meta_depois = NULL, ate_depois = NULL,
                            verificado_por = NULL, verificado_em = NULL WHERE id = ?',
                    [$giro['id']]
                );
                break;
            case 'concluir':
                if ($t['tipo'] === 'MELHORIA' && $giro['efetivo'] !== 1) {
                    Json::erro('Antes de concluir, verifique se a causa foi bloqueada (etapa 6).');
                }
                $this->exigirAcoes($validas);
                if (trim((string)$t['padronizacao']) === '') {
                    Json::erro('Antes de concluir, diga o que muda na rotina (padronização).');
                }
                if ($t['tipo'] === 'MELHORIA' && trim((string)$t['conclusao']) === '') {
                    Json::erro('Escreva a conclusão: o resultado contra a meta e a lição para o próximo ciclo.');
                }
                $this->encerrar($id, 'CONCLUIDO', $t['conclusao']);
                break;
            case 'cancelar':
                $motivo = mb_substr(trim((string)($d['motivo'] ?? '')), 0, 5000);
                if ($motivo === '') {
                    Json::erro('Diga por que o tratamento não segue.');
                }
                $this->encerrar($id, 'CANCELADO', $motivo);
                break;
            default:
                Json::erro('Ação desconhecida.');
        }
        Json::ok(Desvio::doIndicador($t['indicador_id']));
    }

    private function salvarCausa(array $d, int $giroId, array $causas): void
    {
        $m6 = (string)($d['m6'] ?? '');
        if (!in_array($m6, Desvio::M6, true)) {
            Json::erro('Escolha o grupo da causa (6M).');
        }
        $texto = mb_substr(trim((string)($d['causa'] ?? '')), 0, 500);
        if ($texto === '') {
            Json::erro('Descreva a causa provável.');
        }
        $campos = [$m6, $texto, mb_substr(trim((string)($d['dado'] ?? '')), 0, 500) ?: null,
            $this->numero($d['peso'] ?? null, 'O peso', 0, 100), mb_substr(trim((string)($d['causa_raiz'] ?? '')), 0, 500) ?: null];
        if (!empty($d['causa_id'])) {
            Database::executar(
                'UPDATE desvio_causa SET m6 = ?, causa = ?, dado = ?, peso = ?, causa_raiz = ? WHERE id = ?',
                [...$campos, $this->causa($d, $causas)['id']]
            );
            return;
        }
        Database::executar(
            'INSERT INTO desvio_causa (m6, causa, dado, peso, causa_raiz, giro_id) VALUES (?, ?, ?, ?, ?, ?)',
            [...$campos, $giroId]
        );
    }

    /** A causa pedida, só se for do giro em curso: a dos giros anteriores é histórico. */
    private function causa(array $d, array $causas): array
    {
        $causa = $causas[(int)($d['causa_id'] ?? 0)] ?? null;
        if (!$causa) {
            Json::erro('Causa não encontrada neste tratamento.', 404);
        }
        return $causa;
    }

    /** Sem ação para a causa não há o que verificar nem concluir. */
    private function exigirAcoes(array $validas): void
    {
        foreach ($validas as $c) {
            foreach ($c['acoes'] as $a) {
                if ($a['status'] !== 'CANCELADO') {
                    return;
                }
            }
        }
        Json::erro('Este tratamento ainda não tem causa válida com ação no Plano de ação.');
    }

    private function encerrar(int $id, string $situacao, ?string $conclusao): void
    {
        Database::executar(
            'UPDATE desvio SET situacao = ?, conclusao = ?, encerrado_por = ?, encerrado_em = NOW() WHERE id = ?',
            [$situacao, $conclusao, $this->quem(), $id]
        );
    }

    private function novoGiro(int $desvioId, int $numero, array $retrato): void
    {
        Database::executar(
            'INSERT INTO desvio_giro (desvio_id, numero, real_antes, meta_antes, ate_antes) VALUES (?, ?, ?, ?, ?)',
            [$desvioId, $numero, ...$retrato]
        );
    }

    /** [real, meta, até] do indicador no momento, como a tela o lê. */
    private function retrato(array $d): array
    {
        return [$this->numero($d['real'] ?? null, 'O realizado'), $this->numero($d['meta'] ?? null, 'A meta'),
            mb_substr(trim((string)($d['ate'] ?? '')), 0, 20) ?: null];
    }

    private function numero(mixed $v, string $nome, ?float $min = null, ?float $max = null): ?float
    {
        if ($v === null || $v === '') {
            return null;
        }
        if (!is_numeric($v) || abs((float)$v) >= 1e14 || ($min !== null && $v < $min) || ($max !== null && $v > $max)) {
            Json::erro("{$nome} precisa ser um número" . ($max !== null ? " de {$min} a {$max}" : ($min !== null ? ' positivo' : '')) . '.');
        }
        return (float)$v;
    }

    private function quem(): ?int
    {
        return (int)(Auth::usuario()['id'] ?? 0) ?: null;
    }

    private function exigirIndicador(int $id, int $planId): void
    {
        if (!Database::um('SELECT id FROM indicador WHERE id = ? AND planejamento_id = ?', [$id, $planId])) {
            Json::erro('Indicador não encontrado neste planejamento.', 404);
        }
    }
}
