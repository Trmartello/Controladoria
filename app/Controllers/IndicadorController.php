<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Services\Confianca;
use App\Services\Metas;
use App\Services\RevisaoMeta;

/**
 * Metas — Fase 6: indicadores por planejamento, métricas-âncora por horizonte
 * e tabela plurianual meta × real (metas revisadas preservam versões).
 */
class IndicadorController
{
    public function listar(): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        $plan = Auth::exigirAcessoPlanejamento($planId);
        $u = Auth::exigirLogin();

        $ciclo = Database::um('SELECT * FROM ciclo WHERE id = ?', [(int)$plan['ciclo_id']]);
        $horizontes = Database::todos(
            'SELECT * FROM horizonte WHERE ciclo_id = ? ORDER BY ordem, ano_inicio',
            [(int)$plan['ciclo_id']]
        );
        $indicadores = Database::todos(
            'SELECT i.*, h.nome AS horizonte_nome
             FROM indicador i LEFT JOIN horizonte h ON h.id = i.horizonte_id
             WHERE i.planejamento_id = ?
             ORDER BY i.ordem, i.metrica_ancora DESC, i.nome',
            [$planId]
        );

        // Escolhas da cascata que cada indicador mede. Numa consulta só, e não
        // no laço abaixo: ele já faz duas por indicador, e o modal precisa
        // apenas dos ids para marcar a lista.
        $vinculos = [];
        foreach (Database::todos(
            'SELECT ic.indicador_id, ic.cascata_id
             FROM indicador_cascata ic
             JOIN indicador i ON i.id = ic.indicador_id
             WHERE i.planejamento_id = ?',
            [$planId]
        ) as $v) {
            $vinculos[(int)$v['indicador_id']][] = (int)$v['cascata_id'];
        }

        $confiancas = Confianca::ultimas($planId);
        foreach ($indicadores as &$ind) {
            $ind['cascatas'] = $vinculos[(int)$ind['id']] ?? [];
            // A última confiança declarada (Fase 2 item 3): o selo da linha em Metas.
            $ind['confianca'] = $confiancas[(int)$ind['id']] ?? null;
        }
        unset($ind);
        // Metas e reais pela regra única (`App\Services\Metas`), que conhece o
        // mês, a versão e como 12 meses viram um ano. A Matriz de Execução e o
        // Relatório leem pela mesma função — três consultas próprias, com o mês
        // no meio, divergiriam na primeira revisão.
        $indicadores = Metas::anexarSeries($indicadores);

        Json::ok([
            'ciclo'         => $ciclo,
            'horizontes'    => $horizontes,
            'indicadores'   => $indicadores,
            // Qual ano a tela abre mês a mês. Vem do servidor porque é do ciclo:
            // o mesmo para todos os negócios e para o relatório.
            'ano_execucao'  => Metas::anoEmExecucao($ciclo),
            // Revisão de meta com aprovação (tema 14c): o que espera decisão aqui e, para o administrador, onde mais.
            'revisoes'          => RevisaoMeta::pendentes($planId),
            'revisoes_recusadas' => RevisaoMeta::recusadasDe($planId, (int)$u['id']),
            'revisoes_outros'   => $u['perfil'] === 'ADMIN' ? RevisaoMeta::outrosPlanos((int)$plan['ciclo_id'], $planId) : [],
        ]);
    }

    public function salvar(?int $id = null): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        $plan = Auth::exigirEdicaoPlanejamento($planId);

        $nome = mb_substr(trim($d['nome'] ?? ''), 0, 120);
        if ($nome === '') {
            Json::erro('Informe o nome do indicador.');
        }
        $unidade = mb_substr(trim($d['unidade'] ?? ''), 0, 20) ?: 'R$ mil';
        $sentido = ($d['sentido'] ?? '') === 'MENOR_MELHOR' ? 'MENOR_MELHOR' : 'MAIOR_MELHOR';
        // Como os meses viram o ano. Valor desconhecido cai em SOMA, que é o
        // comportamento de quem só lança no ano — e não um erro de tela.
        $agregacao = in_array($d['agregacao'] ?? '', Metas::AGREGACOES, true)
            ? $d['agregacao'] : 'SOMA';
        $ancora = !empty($d['metrica_ancora']) ? 1 : 0;
        // Ponto de partida (opcional). Vazio é NULL — "não informado" não é zero.
        $inicialBruto = $d['valor_inicial'] ?? null;
        $inicial = ($inicialBruto === null || $inicialBruto === '') ? null : $inicialBruto;
        if ($inicial !== null && !is_numeric($inicial)) {
            Json::erro('Valor inicial inválido: use só número (ex.: 2,65).');
        }
        $inicial = $inicial === null ? null : round((float)$inicial, 3);
        $inicialRef = mb_substr(trim((string)($d['valor_inicial_ref'] ?? '')), 0, 60) ?: null;

        $ficha = $this->fichaDoCorpo($d);

        $horizonteId = !empty($d['horizonte_id']) ? (int)$d['horizonte_id'] : null;
        if ($horizonteId !== null && !Database::um(
            'SELECT id FROM horizonte WHERE id = ? AND ciclo_id = ?',
            [$horizonteId, (int)$plan['ciclo_id']]
        )) {
            Json::erro('Horizonte não pertence ao ciclo deste planejamento.');
        }

        if ($id) {
            $this->exigirIndicador($id, $planId);
            Database::executar(
                'UPDATE indicador SET nome = ?, unidade = ?, sentido = ?, agregacao = ?,
                        metrica_ancora = ?, horizonte_id = ?, valor_inicial = ?, valor_inicial_ref = ?
                 WHERE id = ?',
                [$nome, $unidade, $sentido, $agregacao, $ancora, $horizonteId, $inicial, $inicialRef, $id]
            );
        } else {
            // Indicador novo nasce no FIM da lista, e não em zero: com zero ele
            // saltaria para o topo de um planejamento já ordenado à mão. Em
            // planejamento nunca arrastado (tudo em zero) o MAX+1 dá 1, e o
            // recém-criado fica sozinho acima dos demais — que continuam na
            // ordem de sempre, logo abaixo. É o mesmo desenho do `fator`.
            $ordem = 1 + (int)Database::um(
                'SELECT COALESCE(MAX(ordem), 0) m FROM indicador WHERE planejamento_id = ?',
                [$planId]
            )['m'];
            $id = (int)Database::executar(
                'INSERT INTO indicador (planejamento_id, nome, unidade, sentido, agregacao,
                                        metrica_ancora, horizonte_id, ordem, valor_inicial, valor_inicial_ref)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$planId, $nome, $unidade, $sentido, $agregacao, $ancora, $horizonteId, $ordem, $inicial, $inicialRef]
            );
        }
        foreach ($ficha as $coluna => $valor) {
            // `$coluna` sai da lista fixa de `fichaDoCorpo`, nunca do corpo.
            Database::executar("UPDATE indicador SET {$coluna} = ? WHERE id = ?", [$valor, $id]);
        }
        $this->gravarCascatas($id, $planId, $d);
        Json::ok(['id' => $id]);
    }

    /**
     * A FICHA do indicador (cliente, 2026-12-27): responsável, tolerância, tipo, fonte e fórmula — tudo opcional, vazio é
     * NULL. Só entram os campos que VIERAM: quem salva o indicador sem a ficha não a apaga.
     *
     * @return array<string, mixed> coluna → valor
     */
    private function fichaDoCorpo(array $d): array
    {
        $ficha = [];
        foreach (['responsavel' => 120, 'fonte' => 120, 'formula' => 500] as $campo => $limite) {
            if (array_key_exists($campo, $d)) {
                $ficha[$campo] = mb_substr(trim((string)$d[$campo]), 0, $limite) ?: null;
            }
        }
        if (array_key_exists('tipo_medida', $d)) {
            $ficha['tipo_medida'] = in_array($d['tipo_medida'], ['RESULTADO', 'ESFORCO'], true) ? $d['tipo_medida'] : null;
        }
        if (array_key_exists('tolerancia', $d)) {
            $t = $d['tolerancia'];
            if ($t === null || $t === '') {
                $ficha['tolerancia'] = null;
            } elseif (!is_numeric($t) || (float)$t < 0 || (float)$t > 100) {
                Json::erro('Tolerância inválida: use um percentual de 0 a 100 (ex.: 5).');
            } else {
                // Zero é o mesmo que não ter tolerância: a tela não pode dizer "dentro da tolerância (0%)".
                $ficha['tolerancia'] = round((float)$t, 2) ?: null;
            }
        }
        return $ficha;
    }

    /**
     * Nova ordem dos indicadores do planejamento (pedido do cliente,
     * 2026-11-09 — o mesmo arraste do cenário, do PESTEL/Porter/SWOT e dos
     * cadastros).
     *
     * A regra é a do `FatorController::reordenar`, e as razões também: a lista
     * chega INTEIRA e na ordem da tela, a posição vira `ordem` 1..N, e a guarda
     * de dono é `exigirEdicaoPlanejamento` mais a conferência de que todo id é
     * deste planejamento — `ordem` é escrita, e autorizar o plano não autoriza
     * cada linha.
     *
     * A lista inteira, e não só o item movido, é o que faz a primeira arrastada
     * numerar o planejamento todo: até aqui a coluna está em zero e a ordem
     * real é `metrica_ancora DESC, nome`. Mandando só o que se moveu, o resto
     * ficaria em zero e a tela embaralharia no recarregamento seguinte.
     *
     * A ordem passa a valer TAMBÉM sobre a métrica-âncora: quem arrasta uma
     * âncora para baixo quer vê-la ali. Enquanto ninguém arrastar, o
     * `ORDER BY ordem, metrica_ancora DESC, nome` deixa tudo como era.
     */
    public function reordenar(): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);

        $ids = array_values(array_filter(
            array_map('intval', is_array($d['ids'] ?? null) ? $d['ids'] : []),
            fn($i) => $i > 0
        ));
        if (!$ids) {
            Json::erro('Informe a nova ordem.');
        }
        $marcas = implode(',', array_fill(0, count($ids), '?'));
        $meus = (int)Database::um(
            "SELECT COUNT(*) AS n FROM indicador WHERE planejamento_id = ? AND id IN ({$marcas})",
            array_merge([$planId], $ids)
        )['n'];
        if ($meus !== count($ids)) {
            Json::erro('Há indicador que não é deste planejamento na ordem enviada.');
        }
        foreach ($ids as $posicao => $id) {
            Database::executar(
                'UPDATE indicador SET ordem = ? WHERE id = ? AND planejamento_id = ?',
                [$posicao + 1, $id, $planId]
            );
        }
        Json::ok(['itens' => count($ids)]);
    }

    /**
     * As escolhas da cascata que este indicador mede — o conjunto substitui o
     * anterior, como `CascataController` faz com `cascata_fator`.
     *
     * A chave só é tocada quando vem no corpo: `salvar` é chamado por um modal
     * que pode não ter o campo (e um dia por outro que não o tenha), e tratar a
     * ausência como "lista vazia" apagaria vínculos que ninguém pediu para
     * apagar. É a mesma disciplina do `array_key_exists('sugestoes', $d)` da
     * cascata.
     *
     * A guarda é de IDOR, e é o motivo de a escolha ser conferida uma a uma:
     * `Auth::exigirEdicaoPlanejamento` valida o PLANEJAMENTO, não os filhos.
     * Sem ela, quem edita o indicador de um negócio amarra escolhas de outro
     * passando o id — o mesmo defeito que a guarda de `cascata_fator` fecha.
     * Id que não passa é ignorado calado: o front só oferece escolhas deste
     * planejamento, então um id de fora não é engano de quem clicou.
     */
    private function gravarCascatas(int $id, int $planId, array $d): void
    {
        if (!array_key_exists('cascatas', $d)) {
            return;
        }
        $cascatas = array_unique(array_map('intval', (array)$d['cascatas']));
        Database::executar('DELETE FROM indicador_cascata WHERE indicador_id = ?', [$id]);
        foreach ($cascatas as $cascataId) {
            $dela = Database::um(
                'SELECT id FROM cascata_escolha WHERE id = ? AND planejamento_id = ?',
                [$cascataId, $planId]
            );
            if ($dela) {
                Database::executar(
                    'INSERT INTO indicador_cascata (indicador_id, cascata_id) VALUES (?, ?)',
                    [$id, $cascataId]
                );
            }
        }
    }

    /**
     * Lança a série plurianual de um indicador.
     * Corpo: { planejamento_id, tipo: META|REAL, valores: {ano: valor|null},
     *          mes?: 0–12, justificativa?: texto }. Mudar META já
     *          preenchida exige a justificativa — ver `gravarMetas`.
     *
     * O `mes` vale para TODOS os anos do corpo: ausente (ou 0) é o valor anual,
     * 1–12 é aquele mês de cada ano enviado. Uma chave só, e não um formato
     * novo de corpo, porque quem edita célula a célula manda um ano por vez e
     * quem lança a série inteira continua mandando o que sempre mandou — a
     * compatibilidade aqui não é cortesia, é o modal de revisão de meta.
     */
    public function salvarValores(int $id): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirIndicador($id, $planId);

        $tipo = ($d['tipo'] ?? '') === 'REAL' ? 'REAL' : 'META';
        $valores = is_array($d['valores'] ?? null) ? $d['valores'] : [];
        if (!$valores) {
            Json::erro('Informe ao menos um ano com valor.');
        }
        // Mês fora da faixa é RECUSADO, não encaixado: um 13 virando dezembro
        // (ou virando zero) gravaria no lugar errado sem ninguém ver. É a mesma
        // regra do texto que não é número, logo abaixo.
        $mes = $d['mes'] ?? Metas::ANO_INTEIRO;
        if (!is_numeric($mes) || (int)$mes != $mes || (int)$mes < 0 || (int)$mes > 12) {
            Json::erro('Mês inválido: use 0 para o ano inteiro ou de 1 a 12.');
        }
        $mes = (int)$mes;

        // Tudo é conferido ANTES da primeira gravação: um valor recusado no meio deixaria metade do pedido gravada.
        $limpos = [];
        foreach ($valores as $ano => $valor) {
            $ano = (int)$ano;
            if ($ano < 2000 || $ano > 2100) {
                continue;
            }
            // Texto que não é número era gravado como 0,00 em silêncio — uma
            // meta "zero" com aparência de decisão.
            if ($valor !== null && $valor !== '' && !is_numeric($valor)) {
                Json::erro("Valor inválido para {$ano}: informe um número.");
            }
            $limpos[$ano] = $valor === null || $valor === '' ? null : round((float)$valor, 3);
        }

        $revisao = $tipo === 'META'
            ? $this->gravarMetas($id, $mes, $limpos, trim((string)($d['justificativa'] ?? '')))
            : $this->gravarReais($id, $mes, $limpos);
        // A série recalculada volta no mesmo pedido. Quem edita célula a célula
        // grava um valor e precisa do EFEITO dele — o total do ano muda quando
        // o lançamento é de mês —, e a alternativa seria a tela refazer a
        // agregação por conta própria: uma segunda cópia da regra, no idioma
        // errado. Recarregar a seção inteira custaria o foco de quem digita.
        $atualizado = Metas::anexarSeries([
            Database::um('SELECT id, agregacao FROM indicador WHERE id = ?', [$id]),
        ])[0];
        Json::ok([
            'mes'     => $mes,
            'metas'   => $atualizado['metas'],
            'reais'   => $atualizado['reais'],
            // null = nada a aprovar; PENDENTE = a meta vigente continua valendo; APROVADA = revisão do administrador.
            'revisao' => $revisao,
        ]);
    }

    /** O realizado: digitar corrige e apagar limpa só o GRÃO enviado — o valor anual não leva junto os doze meses. */
    private function gravarReais(int $id, int $mes, array $valores): ?string
    {
        foreach ($valores as $ano => $valor) {
            if ($valor === null) {
                Database::executar(
                    "DELETE FROM indicador_valor WHERE indicador_id = ? AND ano = ? AND mes = ? AND tipo = 'REAL'",
                    [$id, $ano, $mes]
                );
                continue;
            }
            Database::executar(
                "INSERT INTO indicador_valor (indicador_id, ano, mes, tipo, versao_meta, valor) VALUES (?, ?, ?, 'REAL', 1, ?)
                 ON DUPLICATE KEY UPDATE valor = VALUES(valor)",
                [$id, $ano, $mes, $valor]
            );
        }
        return null;
    }

    /**
     * A meta (cliente, 2026-12-27): célula VAZIA se preenche na hora; mudar ou apagar uma JÁ PREENCHIDA — o ano ou um mês —
     * exige justificativa e a aprovação de um administrador. A dele vale na hora, com a justificativa do mesmo jeito.
     * A regra mora aqui, e não na tela: é por esta rota que toda meta é gravada.
     */
    private function gravarMetas(int $id, int $mes, array $valores, string $justificativa): ?string
    {
        $u = Auth::exigirLogin();
        $direto = $u['perfil'] === 'ADMIN';
        $pdo = Database::conn();
        $pdo->beginTransaction();
        $erro = null;
        $itens = [];
        try {
            // A linha do indicador é a trava: dois pedidos da mesma célula ao mesmo tempo passariam os dois.
            Database::um('SELECT id FROM indicador WHERE id = ? FOR UPDATE', [$id]);
            $pendentes = RevisaoMeta::celulasPendentes($id);
            $vazias = [];
            foreach ($valores as $ano => $valor) {
                $vigente = RevisaoMeta::vigente($id, $ano, $mes);
                if ($vigente === null) {
                    if ($valor !== null) {
                        $vazias[$ano] = $valor;
                    }
                    continue;
                }
                if ($valor !== null && abs($valor - $vigente) < 0.0005) {
                    continue;
                }
                if (isset($pendentes["{$ano}|{$mes}"])) {
                    $erro = [($mes ? sprintf('%02d/', $mes) : '') . "{$ano} já tem uma revisão de meta aguardando aprovação. "
                        . ($direto ? 'Aprove-a ou recuse-a' : 'Espere a decisão ou cancele o pedido') . ' antes de mudar de novo.', 409];
                    break;
                }
                $itens[] = ['ano' => $ano, 'mes' => $mes, 'anterior' => $vigente, 'novo' => $valor];
            }
            if (!$erro && $itens && $justificativa === '') {
                $erro = ['Esta meta já está preenchida. Para mudá-la, diga o motivo da mudança.', 422];
            }
            if (!$erro) {
                foreach ($vazias as $ano => $valor) {
                    RevisaoMeta::preencher($id, $ano, $mes, $valor);
                }
                if ($itens) {
                    RevisaoMeta::registrar($id, $itens, mb_substr($justificativa, 0, 2000), (int)$u['id'], $direto);
                }
            }
            $erro ? $pdo->rollBack() : $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        if ($erro) {
            Json::erro($erro[0], $erro[1]);
        }
        return $itens ? ($direto ? 'APROVADA' : 'PENDENTE') : null;
    }

    public function excluir(int $id): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirIndicador($id, $planId);
        // Os anexos do tratamento do desvio são comentário (par polimórfico, sem FK): o CASCADE não os alcança.
        Database::executar(
            "DELETE FROM comentario WHERE ref_tipo = 'DESVIO' AND ref_id IN
               (SELECT g.id FROM desvio_giro g JOIN desvio d ON d.id = g.desvio_id WHERE d.indicador_id = ?)",
            [$id]
        );
        Database::executar('DELETE FROM indicador WHERE id = ?', [$id]);
        Json::ok();
    }

    private function exigirIndicador(int $id, int $planId): array
    {
        $ind = Database::um(
            'SELECT * FROM indicador WHERE id = ? AND planejamento_id = ?',
            [$id, $planId]
        );
        if (!$ind) {
            Json::erro('Indicador não encontrado neste planejamento.', 404);
        }
        return $ind;
    }
}
