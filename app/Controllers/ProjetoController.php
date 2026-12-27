<?php

namespace App\Controllers;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Json;
use App\Services\Bloqueio;
use App\Services\Consolidacao;
use App\Services\Desvio;
use App\Services\Periodos;
use App\Services\Recorrencia;

class ProjetoController
{
    /** Status da ação: os dois primeiros são automáticos (regidos pela data-limite). */
    private const STATUS = [
        'NAO_INICIADO', 'ATRASADO',
        'EM_ANDAMENTO', 'CONCLUIDO', 'CANCELADO', 'PAUSADO', 'AGUARDANDO_VALIDACAO',
    ];
    private const STATUS_PROJETO = ['NAO_INICIADO', 'EM_ANDAMENTO', 'CONCLUIDO', 'ATRASADO', 'CANCELADO'];
    private const PRIORIDADES = ['ALTA', 'MEDIA', 'BAIXA'];
    /**
     * `DATAS` entra aqui e NÃO em `Recorrencia::TIPOS`: aquela constante é a
     * lista dos tipos que a GRADE de dias sabe calcular, e datas avulsas não se
     * calculam — são as digitadas. Somar lá faria `Recorrencia` ser consultada
     * por uma recorrência que ela não entende.
     */
    private const RECORRENCIAS = [...Recorrencia::TIPOS, Periodos::TIPO];

    /**
     * Em que plano a ação mora — o link "Abrir ação" do e-mail só traz o id, e a tela precisa do ciclo e do negócio
     * (ou da área do Corporativo) para abrir o Plano de ação certo. Só leitura, com o mesmo portão do plano.
     */
    public function lugarDaAcao(int $id): void
    {
        Auth::exigirLogin();
        $l = Database::um(
            'SELECT d.id, p.planejamento_id FROM desdobramento d JOIN projeto p ON p.id = d.projeto_id WHERE d.id = ?',
            [$id]
        );
        if (!$l) {
            Json::erro('Esta ação não existe mais no plano.', 404);
        }
        $plan = Auth::exigirAcessoPlanejamento((int)$l['planejamento_id']);
        Json::ok([
            'id' => (int)$l['id'],
            'ciclo_id' => (int)$plan['ciclo_id'],
            'negocio_id' => $plan['negocio_id'] !== null ? (int)$plan['negocio_id'] : null,
            'area_id' => $plan['escopo'] === 'AREA' ? (int)$plan['area_interna_id'] : null,
        ]);
    }

    public function listar(): void
    {
        $planId = (int)($_GET['planejamento_id'] ?? 0);
        Auth::exigirAcessoPlanejamento($planId);
        Consolidacao::reconciliar($planId);
        $projetos = Database::todos(
            'SELECT p.*, h.nome AS horizonte_nome, ce.escolha AS escolha_origem
             FROM projeto p
             LEFT JOIN horizonte h ON h.id = p.horizonte_id
             LEFT JOIN cascata_escolha ce ON ce.id = p.cascata_id
             WHERE p.planejamento_id = ?
             ORDER BY p.ano, p.id',
            [$planId]
        );
        // O que a exclusão do projeto mexe fora dele, para a tela poder dizer
        // isso ANTES do clique. Duas consultas agregadas, FORA do laço: uma por
        // projeto faria dezenas numa tela que já lista dezenas.
        // As duas consequências são diferentes e a frase precisa distinguir: o
        // investimento NÃO some — perde o vínculo (a FK não tem ON DELETE) e
        // continua sendo um investimento; o comentário some mesmo, porque é
        // polimórfico e quem o apaga é o `excluir` daqui.
        $solta = [];
        foreach (Database::todos(
            'SELECT projeto_id, COUNT(*) AS n FROM investimento
             WHERE planejamento_id = ? AND projeto_id IS NOT NULL
             GROUP BY projeto_id',
            [$planId]
        ) as $x) {
            $solta[(int)$x['projeto_id']] = (int)$x['n'];
        }
        // Quantos comentários e quantos ANEXOS cada peça tem, para a tela poder
        // dizer que existe conversa ali sem abrir a conversa — o selo do clipe
        // no botão. São quatro consultas agregadas, e todas FORA do laço pelo
        // mesmo motivo da de cima: uma por ação daria centenas numa tela que
        // lista dezenas de projetos.
        //
        // O anexo é contado à parte, e não derivado do número de comentários:
        // um comentário carrega até cinco arquivos e outro nenhum, então
        // "3 comentários" não diz nada sobre quantas fotos há para ver — que é
        // justamente o que se quer saber antes de abrir.
        //
        // O `ref_id` do comentário é polimórfico, e é o JOIN que o ancora: sem
        // ele, o comentário de uma ação de id 7 contaria como comentário do
        // projeto 7. O mesmo JOIN é o que prende a contagem ao planejamento.
        $contar = function (string $refTipo, string $de) use ($planId): array {
            $mapa = [];
            $ancora = $refTipo === 'PROJETO'
                ? 'JOIN projeto p ON p.id = c.ref_id'
                : 'JOIN desdobramento d ON d.id = c.ref_id
                   JOIN projeto p ON p.id = d.projeto_id';
            $fonte = $de === 'anexo'
                ? 'comentario_anexo ax JOIN comentario c ON c.id = ax.comentario_id'
                : 'comentario c';
            foreach (Database::todos(
                "SELECT c.ref_id, COUNT(*) AS n FROM {$fonte} {$ancora}
                  WHERE c.ref_tipo = ? AND p.planejamento_id = ?
                  GROUP BY c.ref_id",
                [$refTipo, $planId]
            ) as $x) {
                $mapa[(int)$x['ref_id']] = (int)$x['n'];
            }
            return $mapa;
        };
        $comentarios = $contar('PROJETO', 'comentario');
        $anexosProjeto = $contar('PROJETO', 'anexo');
        $comentariosAcao = $contar('DESDOBRAMENTO', 'comentario');
        $anexosAcao = $contar('DESDOBRAMENTO', 'anexo');
        // Os períodos das ações de datas avulsas, do plano INTEIRO numa
        // consulta só — pelo mesmo motivo dos mapas acima: uma consulta por
        // ação rodaria dezenas de vezes na mesma pintura. Ordem por `data_fim`,
        // que é a que decide qual período é o corrente.
        $periodosAcao = [];
        foreach (Database::todos(
            'SELECT dp.desdobramento_id, dp.id, dp.data_inicio, dp.data_fim, dp.concluido_em
               FROM desdobramento_periodo dp
               JOIN desdobramento d ON d.id = dp.desdobramento_id
               JOIN projeto pr ON pr.id = d.projeto_id
              WHERE pr.planejamento_id = ?
              ORDER BY dp.data_fim, dp.id',
            [$planId]
        ) as $x) {
            $periodosAcao[(int)$x['desdobramento_id']][] = $x;
        }

        // A marca de impedimento vigente (Fase 2 item 4), numa consulta só para o plano todo.
        $impedimentos = \App\Services\Impedimento::vigentes($planId);
        foreach ($projetos as &$p) {
            $p['impedimento'] = $impedimentos[(int)$p['id']] ?? null;
            $p['investimentos_vinculados'] = $solta[(int)$p['id']] ?? 0;
            $p['comentarios'] = $comentarios[(int)$p['id']] ?? 0;
            $p['anexos'] = $anexosProjeto[(int)$p['id']] ?? 0;
            // A escolha da cascata que a FRENTE executa vem com o texto junto:
            // é ele que o cartão dela mostra ("↳ Escolha da cascata"), e sem o
            // JOIN a tela teria só o id para exibir.
            $p['iniciativas'] = Database::todos(
                'SELECT i.*, ce.escolha AS escolha_origem
                   FROM iniciativa i
                   LEFT JOIN cascata_escolha ce ON ce.id = i.cascata_id
                  WHERE i.projeto_id = ? ORDER BY i.ordem, i.id',
                [$p['id']]
            );
            // O e-mail do responsável vem junto para a PESQUISA da tela poder
            // mapear as ações de uma pessoa sem depender do nome: nome se
            // escreve de várias formas e se repete, e-mail é único. Sai daqui,
            // e não de `/api/usuarios`, porque aquela rota é exclusiva de ADMIN
            // — o gestor que precisa do mapeamento não a alcança.
            // LEFT JOIN: ação sem dono (a que sobrou de um usuário excluído)
            // continua na lista, com o e-mail nulo.
            // `origens` conta o que apontou para a ação — fator, item de
            // cenário, cruzamento, ideia da Coleta. A tela usa o número para
            // saber se a exclusão tem uma pergunta a fazer (devolver à fila ou
            // tirar de vez) ou se é só apagar: ação nascida do zero não tem
            // origem, e perguntar o destino de uma origem que não existe seria
            // um diálogo sem sentido.
            $p['desdobramentos'] = Database::todos(
                "SELECT d.*, u.email AS quem_email,
                        (SELECT COUNT(*) FROM fator f WHERE f.desdobramento_id = d.id)
                      + (SELECT COUNT(*) FROM cenario_item ci WHERE ci.desdobramento_id = d.id)
                      + (SELECT COUNT(*) FROM swot_cruzamento sc WHERE sc.desdobramento_id = d.id)
                      + (SELECT COUNT(*) FROM coleta_item co
                          WHERE co.destino_tipo = 'ACAO' AND co.destino_id = d.id) AS origens
                   FROM desdobramento d
                   LEFT JOIN usuario u ON u.id = d.quem_usuario_id
                  WHERE d.projeto_id = ? ORDER BY d.ordem, d.id",
                [$p['id']]
            );
            // As contagens entram AQUI, dos mapas já prontos, e não como
            // subconsulta na linha de cima: subconsulta roda por ação, e este
            // SELECT já roda por projeto.
            foreach ($p['desdobramentos'] as &$d) {
                $d['comentarios'] = $comentariosAcao[(int)$d['id']] ?? 0;
                $d['anexos'] = $anexosAcao[(int)$d['id']] ?? 0;
                $d['periodos'] = $periodosAcao[(int)$d['id']] ?? [];
            }
            unset($d);
            foreach ($p['iniciativas'] as &$i) {
                $i['acoes'] = array_values(array_filter(
                    $p['desdobramentos'],
                    fn($d) => (int)$d['iniciativa_id'] === (int)$i['id']
                ));
            }
            unset($i);
        }
        Json::ok($projetos);
    }

    /** Resolve o status de uma ação na gravação, respeitando os manuais. */
    private function resolverStatus(string $status, ?string $dataFim): string
    {
        $atrasada = $dataFim !== null && $dataFim < date('Y-m-d');
        if (in_array($status, ['NAO_INICIADO', 'EM_ANDAMENTO'], true) && $atrasada) {
            return 'ATRASADO';
        }
        if ($status === 'ATRASADO' && !$atrasada) {
            return 'NAO_INICIADO';
        }
        return $status;
    }

    public function salvarIniciativa(?int $id = null): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $projetoId = (int)($d['projeto_id'] ?? 0);
        $this->exigirProjeto($projetoId, $planId);

        $titulo = trim($d['titulo'] ?? '');
        if ($titulo === '') {
            Json::erro('Informe o título da iniciativa.');
        }
        $descricao = trim($d['descricao'] ?? '');

        // A escolha da cascata que esta FRENTE executa (antes era do projeto).
        // A chave ausente NÃO limpa o vínculo: quem salva sem mandar `cascata_id`
        // está salvando outra coisa (a ordem, o título), e um `?? null` aqui
        // desfaria em silêncio a amarra que a Matriz de Execução lê. É a mesma
        // guarda do `fatores` da célula da cascata e do `esforco` da GUT.
        $mandouCascata = array_key_exists('cascata_id', $d);
        $cascataId = !empty($d['cascata_id']) ? (int)$d['cascata_id'] : null;
        if ($cascataId !== null) {
            // A escolha tem de ser deste planejamento: sem esta conferência, um
            // id de outro plano entraria pela API e a frente apareceria na
            // matriz de um planejamento a que ela não pertence.
            $ok = Database::um(
                'SELECT c.id FROM cascata_escolha c WHERE c.id = ? AND c.planejamento_id = ?',
                [$cascataId, $planId]
            );
            if (!$ok) {
                Json::erro('Escolha da cascata não encontrada neste planejamento.');
            }
        }

        // O status da frente NÃO vem do corpo: ele é consequência das ações
        // (Consolidacao::consolidarIniciativas, recalculado em toda leitura).
        // Aceitá-lo aqui seria gravar um valor que a primeira leitura apaga.
        if ($id) {
            $this->exigirIniciativa($id, $planId);
            Database::executar(
                'UPDATE iniciativa SET titulo = ?, descricao = ?, ordem = ? WHERE id = ?',
                [$titulo, $descricao, (int)($d['ordem'] ?? 0), $id]
            );
            if ($mandouCascata) {
                Database::executar('UPDATE iniciativa SET cascata_id = ? WHERE id = ?', [$cascataId, $id]);
            }
        } else {
            // ordem = quantidade atual, como no plano de ação de referência
            $ordem = (int)(Database::um(
                'SELECT COUNT(*) AS n FROM iniciativa WHERE projeto_id = ?',
                [$projetoId]
            )['n'] ?? 0);
            $id = (int)Database::executar(
                "INSERT INTO iniciativa (projeto_id, titulo, descricao, cascata_id, status, ordem)
                 VALUES (?, ?, ?, ?, 'ABERTA', ?)",
                [$projetoId, $titulo, $descricao, $cascataId, $ordem]
            );
        }
        Json::ok(['id' => $id]);
    }

    public function excluirIniciativa(int $id): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirIniciativa($id, $planId);
        // As ações da iniciativa saem junto (FK ON DELETE CASCADE) — e por
        // isso o que aponta para elas precisa ser solto ANTES do DELETE:
        // depois, a subconsulta não as encontraria mais
        $this->soltarAcoes('iniciativa_id = ?', [$id], $this->destinoDasOrigens($d));
        Database::executar('DELETE FROM iniciativa WHERE id = ?', [$id]);
        Json::ok();
    }

    public function salvar(?int $id = null): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        $plan = Auth::exigirEdicaoPlanejamento($planId);

        // O tipo virou legado (a divisão plurianual/anual saiu da interface);
        // o que classifica o projeto agora é o ano do planejamento
        $tipo = $d['tipo'] ?? 'ESTRATEGICO';
        if (!in_array($tipo, ['ESTRATEGICO', 'OPERACIONAL'], true)) {
            $tipo = 'ESTRATEGICO';
        }
        $titulo = trim($d['titulo'] ?? '');
        if ($titulo === '') {
            Json::erro('Informe o título do projeto.');
        }
        $ano = (int)($d['ano'] ?? 0);
        if ($ano < 2000 || $ano > 2100) {
            Json::erro('Informe o ano do planejamento do projeto.');
        }
        $responsavel = mb_substr(trim($d['responsavel'] ?? ''), 0, 255);
        if ($responsavel === '') {
            Json::erro('Informe o responsável pelo projeto.');
        }
        $descricao = trim($d['descricao'] ?? '');

        // O horizonte não é escolhido: é o que contempla o ano informado
        // (ex.: H1 2027–2030 → ações de 2027 caem obrigatoriamente no H1)
        $horizonte = Database::um(
            'SELECT id FROM horizonte WHERE ciclo_id = ? AND ? BETWEEN ano_inicio AND ano_fim
             ORDER BY ordem, id',
            [(int)$plan['ciclo_id'], $ano]
        );
        if (!$horizonte) {
            Json::erro("Nenhum horizonte do ciclo contempla o ano {$ano}. Ajuste os anos dos horizontes em Cadastros.");
        }
        $horizonteId = (int)$horizonte['id'];

        // O cadastro pede só ano, título, descrição e responsável; datas e
        // status vêm das ações (Consolidacao) e o restante é legado,
        // preservado como está nos projetos antigos
        if ($id) {
            $this->exigirProjeto($id, $planId);
            Bloqueio::exigirMeu('projeto', $id, (int)Auth::exigirLogin()['id'], 'este projeto');
            // `cascata_id` ficou de fora do UPDATE: a escolha é da FRENTE
            // desde 2026-10-26, e a coluna do projeto é só o rastro de onde o
            // vínculo morava. Mantê-la no UPDATE a limparia na primeira edição
            // de qualquer projeto, apagando o rastro sem ninguém pedir.
            Database::executar(
                'UPDATE projeto SET tipo = ?, ano = ?, titulo = ?, descricao = ?,
                   responsavel = ?, horizonte_id = ? WHERE id = ?',
                [$tipo, $ano, $titulo, $descricao, $responsavel, $horizonteId, $id]
            );
        } else {
            $id = (int)Database::executar(
                'INSERT INTO projeto (planejamento_id, tipo, ano, titulo, descricao,
                   responsavel, horizonte_id, classificacao, status, ordem)
                 VALUES (?, ?, ?, ?, ?, ?, ?, \'NORMAL\', \'NAO_INICIADO\', 0)',
                [$planId, $tipo, $ano, $titulo, $descricao, $responsavel, $horizonteId]
            );
        }
        Json::ok(['id' => $id]);
    }

    public function excluir(int $id): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirProjeto($id, $planId);
        Bloqueio::exigirMeu('projeto', $id, (int)Auth::exigirLogin()['id'], 'este projeto');
        // Investimentos vinculados perdem o vínculo (a FK não tem ON DELETE)
        Database::executar('UPDATE investimento SET projeto_id = NULL WHERE projeto_id = ?', [$id]);
        // Comentários do projeto (ref_tipo/ref_id é polimórfico e não tem FK
        // que os leve junto; os anexos descem com o comentário, por CASCADE)
        Database::executar(
            "DELETE FROM comentario WHERE ref_tipo = 'PROJETO' AND ref_id = ?", [$id]
        );
        // As ações do projeto saem em cascata: solta o que aponta para elas
        $this->soltarAcoes('projeto_id = ?', [$id], $this->destinoDasOrigens($d));
        Database::executar('DELETE FROM projeto WHERE id = ?', [$id]);
        Json::ok();
    }

    public function salvarDesdobramento(?int $id = null): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        $plan = Auth::exigirEdicaoPlanejamento($planId);
        // Valida e calcula TUDO que não depende de projeto/iniciativa antes de
        // criar qualquer linha. Criar o projeto/iniciativa na hora e só então
        // esbarrar numa validação da ação deixava projeto e iniciativa órfãos —
        // sem transação no repositório, eles ficavam para trás a cada erro,
        // acumulando projetos vazios a cada tentativa mal-sucedida.
        $oQue = trim($d['o_que'] ?? '');
        if ($oQue === '') {
            Json::erro('Descreva a ação (O quê?).');
        }
        // "Como?" e o período passaram a ser exigidos junto com o quê/quem: ação
        // sem caminho e sem prazo não é plano, é intenção — e o prazo é o que
        // alimenta o atraso automático, os avisos por e-mail e o painel. A
        // guarda mora AQUI e não só no asterisco da tela: o `obrigatorio` do
        // modal desenha o asterisco, não recusa o envio, e este mesmo endpoint
        // recebe também o direcionamento de uma ideia da Coleta.
        $como = trim($d['como'] ?? '');
        if ($como === '') {
            Json::erro('Descreva como a ação será feita (Como?).');
        }
        $quem = mb_substr(trim($d['quem'] ?? ''), 0, 255);
        if ($quem === '') {
            Json::erro('Informe o responsável pela ação (Quem?).');
        }
        $status = $d['status'] ?? 'NAO_INICIADO';
        if (!in_array($status, self::STATUS, true)) {
            Json::erro('Status inválido.');
        }
        $prioridade = $d['prioridade'] ?? 'MEDIA';
        if (!in_array($prioridade, self::PRIORIDADES, true)) {
            Json::erro('Prioridade inválida.');
        }
        $progresso = $this->arredondarProgresso((int)($d['progresso'] ?? 0));
        // Ganhos previstos: opcional, mas quando vem tem de ser número. A tela
        // já filtra o que se digita; a guarda mora aqui porque este mesmo
        // endpoint recebe o direcionamento de uma ideia da Coleta, e um
        // `(float)` cego transformava qualquer texto num silencioso R$ 0,00.
        $quanto = null;
        if (($d['quanto'] ?? null) !== null && $d['quanto'] !== '') {
            if (!is_numeric($d['quanto'])) {
                Json::erro('Ganhos previstos: informe apenas números.');
            }
            $quanto = (float)$d['quanto'];
            if ($quanto < 0) {
                Json::erro('Ganhos previstos não pode ser negativo.');
            }
        }

        // Repetição da ação (ex.: toda segunda e quinta, ou todo dia 5 e 20)
        $recorrencia = $d['recorrencia'] ?? 'NENHUMA';
        if (!in_array($recorrencia, self::RECORRENCIAS, true)) {
            Json::erro('Repetição inválida.');
        }
        // A data de término é OPCIONAL (decisão do cliente): sem ela, a rotina é
        // por tempo INDETERMINADO — segue reabrindo até alguém encerrá-la. Null
        // é justamente o que `Recorrencia` lê como "sem limite", então a
        // ausência não precisa de tratamento em lugar nenhum além deste `if`.
        // Data ESCRITA continua tendo de ser data: quem recusa é o `periodo()`,
        // com a mesma mensagem dos outros campos de data do formulário.
        $recAte = null;
        if ($recorrencia !== 'NENHUMA' && trim((string)($d['recorrencia_ate'] ?? '')) !== '') {
            [$recAte] = $this->periodo(['data_inicio' => $d['recorrencia_ate']]);
        }

        // Quem manda no prazo depende da repetição, e é por isso que o
        // formulário mostra um OU outro: sem repetição, o período é digitado e
        // obrigatório; com repetição, quem diz quando a ação vence é a grade de
        // dias, e o período sai dela — pedir as duas coisas deixaria a tela
        // aceitar um "fim previsto" que a primeira conclusão jogaria fora.
        $recDias = [];
        $periodosNovos = [];
        [$inicio, $fim] = $this->periodo($d);
        if ($recorrencia === 'NENHUMA') {
            if ($inicio === null || $fim === null) {
                Json::erro('Informe o período da ação (Quando?) — início e fim previsto.');
            }
        } elseif ($recorrencia === 'DATAS') {
            // ── Datas avulsas (pedido do cliente, 2026-11-09) ──────────────
            // Nada se calcula aqui: as únicas datas que valem são as digitadas.
            // A ação segue com UM par `data_inicio`/`data_fim`, espelhando o
            // período CORRENTE — o primeiro ainda em aberto —, que é o que
            // mantém o atraso, as cobranças e o prazo do projeto funcionando
            // sem saber da tabela de períodos. A regra inteira mora em
            // `App\Services\Periodos`.
            [$periodosNovos, $erroPeriodos] = Periodos::validar($d['periodos'] ?? null);
            if ($erroPeriodos !== null) {
                Json::erro($erroPeriodos);
            }
            $recAte = null;
            // O corrente é resolvido com a lista NOVA contra o que já estava
            // concluído: salvar uma correção de texto não pode ressuscitar o
            // treinamento de abril que já aconteceu.
            $corrente = Periodos::correnteDaLista((int)$id, $periodosNovos);
            if ($corrente === null) {
                // Todos os períodos da lista já foram cumpridos. A ação fica
                // com o último deles como vencimento — e não sem data, que a
                // tiraria do atraso e das cobranças em silêncio.
                $ultimo = $periodosNovos[count($periodosNovos) - 1];
                $inicio = $ultimo['data_inicio'];
                $fim = $ultimo['data_fim'];
            } else {
                $inicio = $corrente['data_inicio'];
                $fim = $corrente['data_fim'];
            }
        } else {
            // A data de INÍCIO da repetição (pedido do cliente, 2026-11-03): é
            // dela que a ação passa a ser monitorada. Em branco cai em HOJE,
            // que é o que o sistema fazia calado antes de o campo existir — e
            // é o que mantém de pé quem chama a API sem mandá-la.
            if ($inicio === null) {
                $inicio = date('Y-m-d');
            }
            if ($recAte !== null && $recAte < $inicio) {
                Json::erro('A data fim da repetição é anterior à data de início.');
            }
            $recDias = Recorrencia::normalizarDias(
                is_array($d['recorrencia_dias'] ?? null) ? $d['recorrencia_dias'] : [$d['recorrencia_dia'] ?? 0],
                $recorrencia
            );
            if (!$recDias) {
                Json::erro($recorrencia === 'SEMANAL'
                    ? 'Escolha ao menos um dia da semana para a repetição.'
                    : 'Escolha ao menos um dia do mês para a repetição.');
            }
            // A ação recorrente MANTÉM o vencimento que tem enquanto a grade não
            // muda: salvar uma correção de texto não pode mexer no prazo dela —
            // inclusive quando a ocorrência já venceu. Avançar a grade é gesto
            // da CONCLUSÃO (`Recorrencia::reagendar`), não do salvamento: sem
            // esta guarda, editar o "Como?" de uma ação atrasada devolvia o
            // status para "No prazo" e a ocorrência perdida sumia do painel sem
            // ninguém ter feito nada.
            $venceEm = $anteriorRec = null;
            if ($id) {
                $anteriorRec = Database::um(
                    'SELECT data_inicio, data_fim, recorrencia, recorrencia_dia, recorrencia_dias
                     FROM desdobramento WHERE id = ?',
                    [$id]
                );
            }
            // Mexer na data de INÍCIO é mexer na grade: quem adia o começo da
            // rotina espera a primeira ocorrência andar junto. Sem esta
            // comparação, a guarda abaixo preservaria o vencimento antigo e a
            // data nova ficaria na tela sem efeito nenhum.
            $mesmaGrade = $anteriorRec !== null
                && $anteriorRec['data_fim'] !== null
                && $anteriorRec['recorrencia'] === $recorrencia
                && Recorrencia::dias($anteriorRec) === $recDias
                && $anteriorRec['data_inicio'] === $inicio
                && ($recAte === null || $anteriorRec['data_fim'] <= $recAte);
            if ($mesmaGrade) {
                $venceEm = $anteriorRec['data_fim'];
                $inicio = $anteriorRec['data_inicio'];
            } else {
                $venceEm = Recorrencia::primeiraOcorrencia($recDias, $recorrencia, $recAte, $inicio);
                if ($venceEm === null) {
                    // A repetição já acabou. Numa ação que existe, isso não pode
                    // travar o salvamento: quem só quer corrigir o responsável
                    // (ou cancelá-la) ficava sem saída, e a única saída que a
                    // mensagem oferecia — esticar o "Repetir até" — ressuscitava
                    // a ação. Mantém as datas como estão; recusa só na criação,
                    // onde não há o que preservar.
                    if ($anteriorRec !== null && $anteriorRec['data_fim'] !== null) {
                        $venceEm = $anteriorRec['data_fim'];
                        $inicio = $anteriorRec['data_inicio'];
                    } else {
                        Json::erro('A repetição termina antes da próxima ocorrência — ajuste o "Repetir até".');
                    }
                }
                // O início fica o que a pessoa escolheu (ou hoje, quando não
                // veio). Era sempre `date('Y-m-d')` aqui, e era isso que fazia
                // a rotina cadastrada hoje para começar em fevereiro nascer
                // valendo desde já.
            }
            $fim = $venceEm;
            if ($inicio > $fim) {
                $inicio = $fim;
            }
        }
        $recDia = $recDias ? $recDias[0] : null;
        $status = $this->resolverStatus($status, $fim);

        // Marca (ou limpa) a conclusão conforme o status final
        $anterior = $id ? Database::um('SELECT * FROM desdobramento WHERE id = ?', [$id]) : null;

        // Concluída é 100%: escolher o status Concluído leva a barra junto,
        // guardando a posição de onde ela saiu.
        //
        // Cancelada é 0%, sempre. Cancelar é dizer que aquele trabalho não será
        // feito — e a ação sai das médias da frente e do projeto (`panorama()`
        // na tela, o AVG do relatório). Guardar o percentual antigo produzia
        // número fantasma: a ação exibia 70% no cartão sem entrar em conta
        // nenhuma, contradizendo o percentual logo acima dela.
        $progressoAnterior = $anterior !== null && $anterior['progresso_anterior'] !== null
            ? (int)$anterior['progresso_anterior'] : null;
        if ($status === 'CONCLUIDO') {
            if ($anterior !== null && (int)$anterior['progresso'] < 100) {
                $progressoAnterior = (int)$anterior['progresso'];
            }
            $progresso = 100;
        } elseif ($status === 'CANCELADO') {
            $progresso = 0;
            $progressoAnterior = null;
        } else {
            $progressoAnterior = null;
        }
        $concluidoEm = $status === 'CONCLUIDO'
            ? ($anterior['concluido_em'] ?? null) ?: date('Y-m-d H:i:s')
            : null;

        // Concluir uma ação recorrente reabre na próxima data prevista
        $reagendou = null;
        if ($status === 'CONCLUIDO' && $recorrencia !== 'NENHUMA'
            && ($anterior === null || $anterior['status'] !== 'CONCLUIDO')) {
            $reagendou = Recorrencia::reagendar($inicio, $recorrencia, $recDias, $recAte, $fim);
            if ($reagendou !== null) {
                $inicio = $reagendou['data_inicio'];
                $fim = $reagendou['data_fim'];
                $status = $this->resolverStatus('NAO_INICIADO', $fim);
                $progresso = 0;
                $progressoAnterior = null;
                $concluidoEm = null;
            }
        }

        // Só agora — com a ação inteira validada — resolve projeto e iniciativa,
        // criando na hora quando a ação vem de uma ideia da coleta ("Plano de
        // ação"). Os helpers validam os próprios campos antes de inserir.
        // Em duas fases, e nesta ordem: primeiro CONFERE o par projeto+iniciativa
        // por inteiro, só depois insere. Criar o projeto antes de validar a
        // iniciativa deixava um projeto vazio no banco a cada tentativa inválida
        // — não há transação aqui, e Json::erro() encerra a execução na hora.
        $projetoId = (int)($d['projeto_id'] ?? 0);
        $projetoNovo = trim((string)($d['projeto_novo'] ?? ''));
        $iniciativaId = (int)($d['iniciativa_id'] ?? 0);
        $iniciativaNova = trim((string)($d['iniciativa_nova'] ?? ''));

        if (!$projetoId && $projetoNovo === '') {
            Json::erro('Escolha o projeto (ou informe um novo) para a ação.');
        }
        if (!$iniciativaId && $iniciativaNova === '') {
            Json::erro('Escolha a iniciativa (ou informe uma nova) para a ação.');
        }
        // Projeto que já existe é conferido agora; iniciativa que já existe
        // precisa pertencer a ele — e com projeto novo não pode haver
        // iniciativa antiga, que seria de outro projeto por definição
        if ($projetoId) {
            $this->exigirProjeto($projetoId, $planId);
        }
        if ($iniciativaId) {
            $iniciativa = $this->exigirIniciativa($iniciativaId, $planId);
            if (!$projetoId || (int)$iniciativa['projeto_id'] !== $projetoId) {
                Json::erro('A iniciativa não pertence a este projeto.');
            }
        }
        // Na EDIÇÃO, a ação e o cadeado são conferidos ANTES de criar projeto
        // ou iniciativa: um 409 do cadeado (ou um 404) depois dos INSERTs
        // deixava um projeto e uma frente vazios a cada tentativa.
        if ($id) {
            $this->exigirDesdobramento($id, $planId);
            Bloqueio::exigirMeu('desdobramento', $id, (int)Auth::exigirLogin()['id'], 'esta ação');
        }
        // Validado tudo, agora sim grava
        if (!$projetoId) {
            $projetoId = $this->criarProjetoRapido($plan, $planId, $d);
        }
        if (!$iniciativaId) {
            $iniciativaId = $this->criarIniciativaRapida($projetoId, $iniciativaNova);
        }

        $params = [
            $projetoId, $iniciativaId, $oQue, trim($d['por_que'] ?? ''),
            $quem, $this->usuarioPorNome($quem, $plan),
            $recorrencia, $recDia, $recDias ? implode(',', $recDias) : null, $recAte,
            mb_substr(trim($d['quando_'] ?? ''), 0, 60),
            $inicio, $fim,
            mb_substr(trim($d['onde'] ?? ''), 0, 120),
            $como,
            $quanto, $status, $prioridade, $progresso, $progressoAnterior, $concluidoEm, (int)($d['ordem'] ?? 0),
        ];
        if ($id) {
            Database::executar(
                'UPDATE desdobramento SET projeto_id = ?, iniciativa_id = ?, o_que = ?, por_que = ?, quem = ?,
                   quem_usuario_id = ?, recorrencia = ?, recorrencia_dia = ?, recorrencia_dias = ?,
                   recorrencia_ate = ?, quando_ = ?, data_inicio = ?, data_fim = ?, onde = ?, como = ?,
                   quanto = ?, status = ?, prioridade = ?, progresso = ?, progresso_anterior = ?,
                   concluido_em = ?, ordem = ?
                 WHERE id = ?',
                [...$params, $id]
            );
        } else {
            $id = (int)Database::executar(
                'INSERT INTO desdobramento (projeto_id, iniciativa_id, o_que, por_que, quem, quem_usuario_id,
                   recorrencia, recorrencia_dia, recorrencia_dias, recorrencia_ate, quando_,
                   data_inicio, data_fim, onde, como, quanto, status, prioridade, progresso,
                   progresso_anterior, concluido_em, ordem)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                $params
            );
            // Ação criada a partir de uma ideia da coleta ("Plano de ação"):
            // fecha o vínculo para a ideia deixar de ficar pendente e apontar
            // para o desdobramento que nasceu dela
            // Fator encaminhado ao plano: mesmo fechamento de vínculo, e a
            // mesma guarda no WHERE — só fecha o que estava mesmo na fila, para
            // um pedido repetido não sequestrar o vínculo de outra ação.
            // Sem filtro de ETAPA: PESTEL e Porter passaram a ir direto ao
            // plano (ver `FatorController::planoAcao`), e manter `etapa =
            // 'SWOT'` aqui deixaria a ação criada sem fechar o vínculo — o
            // fator ficaria eternamente "aguardando" numa fila que ele já
            // saiu, e o caminho de volta apontaria para lugar nenhum.
            $fatorId = (int)($d['fator_id'] ?? 0);
            if ($fatorId) {
                Database::executar(
                    'UPDATE fator SET desdobramento_id = ?
                     WHERE id = ? AND planejamento_id = ?
                       AND acao_em IS NOT NULL AND desdobramento_id IS NULL',
                    [$id, $fatorId, $planId]
                );
            }
            // Cruzamento da SWOT (TOWS): terceira origem da mesma fila, mesmo
            // fechamento e mesma guarda no WHERE.
            $cruzamentoId = (int)($d['cruzamento_id'] ?? 0);
            if ($cruzamentoId) {
                Database::executar(
                    'UPDATE swot_cruzamento SET desdobramento_id = ?
                     WHERE id = ? AND planejamento_id = ?
                       AND acao_em IS NOT NULL AND desdobramento_id IS NULL',
                    [$id, $cruzamentoId, $planId]
                );
            }
            // Item da Análise de Cenário: quarta origem da mesma fila, mesmo
            // fechamento e mesma guarda no WHERE.
            $cenarioId = (int)($d['cenario_item_id'] ?? 0);
            if ($cenarioId) {
                Database::executar(
                    'UPDATE cenario_item SET desdobramento_id = ?
                     WHERE id = ? AND planejamento_id = ?
                       AND acao_em IS NOT NULL AND desdobramento_id IS NULL',
                    [$id, $cenarioId, $planId]
                );
            }
            // Item do BACKLOG de uma área: quinta origem da mesma fila, mesmo fechamento e mesma guarda.
            $backlogId = (int)($d['backlog_item_id'] ?? 0);
            if ($backlogId) {
                Database::executar(
                    "UPDATE backlog_item SET desdobramento_id = ?
                     WHERE id = ? AND planejamento_id = ? AND situacao = 'NA_FILA' AND desdobramento_id IS NULL",
                    [$id, $backlogId, $planId]
                );
            }
            // Causa de um TRATAMENTO DE DESVIO: a ação nasce ligada à causa que ela bloqueia. A guarda no WHERE é a
            // mesma das outras origens: só causa válida, do giro em curso, de tratamento aberto deste plano.
            $desvioCausaId = (int)($d['desvio_causa_id'] ?? 0);
            if ($desvioCausaId) {
                Desvio::ligarAcao($desvioCausaId, (int)$id, $planId);
            }
            $coletaId = (int)($d['coleta_item_id'] ?? 0);
            if ($coletaId) {
                Database::executar(
                    "UPDATE coleta_item SET destino_id = ?
                     WHERE id = ? AND planejamento_id = ? AND destino_tipo = 'ACAO' AND destino_id IS NULL",
                    [$id, $coletaId, $planId]
                );
            }
        }

        // ── Datas avulsas: grava a lista e, se for conclusão, avança ───────
        // Depois da escrita da ação, porque na criação não havia id para pendurar
        // os períodos. `gravar` preserva o `concluido_em` do que continua na
        // lista — salvar uma correção de texto não desfaz o que já aconteceu.
        if ($recorrencia === 'DATAS') {
            Periodos::gravar((int)$id, $periodosNovos);
            // Concluir aqui é concluir O PERÍODO CORRENTE, e a ação reabre no
            // seguinte — é o mesmo desenho da rotina semanal e mensal, e passa
            // pelo mesmo ponto para que um status escolhido no formulário não
            // pule a regra. Só quando não sobra período é que a ação conclui de
            // vez, e aí o estado gravado acima já é o certo.
            if ($status === 'CONCLUIDO' && ($anterior === null || $anterior['status'] !== 'CONCLUIDO')) {
                $proximo = Periodos::concluirCorrente((int)$id);
                if ($proximo !== null) {
                    $reagendou = $proximo;
                    Database::executar(
                        'UPDATE desdobramento SET data_inicio = ?, data_fim = ?, status = ?,
                           progresso = 0, progresso_anterior = NULL, concluido_em = NULL
                         WHERE id = ?',
                        [$proximo['data_inicio'], $proximo['data_fim'],
                         $this->resolverStatus('NAO_INICIADO', $proximo['data_fim']), $id]
                    );
                }
            }
        }

        // A conclusão de uma ocorrência fica registrada nos comentários: a ação
        // volta a NAO_INICIADO na data seguinte, e sem o registro não sobraria
        // rastro nenhum de que ela chegou a ser concluída uma vez.
        if ($reagendou !== null) {
            Database::executar(
                "INSERT INTO comentario (ref_tipo, ref_id, autor_id, texto)
                 VALUES ('DESDOBRAMENTO', ?, ?, ?)",
                [
                    $id,
                    (int)Auth::usuario()['id'],
                    'Ocorrência concluída; próxima prevista para '
                        . date('d/m/Y', strtotime($reagendou['data_fim'])) . '.',
                ]
            );
        }
        Json::ok(['id' => $id, 'reagendada_para' => $reagendou['data_fim'] ?? null]);
    }

    /**
     * Casa o nome digitado em "Quem?" com um usuário ativo de mesmo nome.
     * Só vale para quem enxerga o planejamento (mesma regra da lista sugerida
     * em UsuarioController::responsaveis) — senão um nome digitado à mão
     * amarraria a ação a alguém de outro negócio, que passaria a recebê-la
     * nos avisos por e-mail sem ter acesso ao planejamento. Fora do escopo,
     * o nome fica apenas como texto livre em `quem`.
     */
    private function usuarioPorNome(string $nome, array $plan): ?int
    {
        if ($nome === '') {
            return null;
        }
        if ($plan['escopo'] === 'AREA') {
            // O plano de uma área: quem vê tudo e quem foi ligado à área (ramo à parte; o dos negócios não muda).
            $u = Database::um(
                "SELECT u.id FROM usuario u
                 LEFT JOIN usuario_area ua ON ua.usuario_id = u.id AND ua.area_interna_id = ?
                 WHERE u.ativo = 1 AND u.nome = ?
                   AND (u.perfil IN ('ADMIN', 'CONTROLADORIA', 'DIRECAO') OR ua.area_interna_id IS NOT NULL)
                 LIMIT 1",
                [(int)$plan['area_interna_id'], $nome]
            );
            return $u ? (int)$u['id'] : null;
        }
        $negocioId = $plan['negocio_id'] !== null ? (int)$plan['negocio_id'] : 0;
        $u = Database::um(
            "SELECT u.id FROM usuario u
             LEFT JOIN usuario_negocio un ON un.usuario_id = u.id
             WHERE u.ativo = 1 AND u.nome = ?
               AND (u.perfil IN ('ADMIN', 'CONTROLADORIA', 'DIRECAO') OR un.negocio_id = ?)
             LIMIT 1",
            [$nome, $negocioId]
        );
        return $u ? (int)$u['id'] : null;
    }

    /**
     * Ajuste rápido do progresso pela barra do próprio cartão, sem abrir o
     * formulário. Mexe só no percentual — status, prazo e recorrência seguem
     * como estão (concluir continua sendo uma decisão explícita no formulário).
     */
    public function atualizarProgresso(int $id): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirDesdobramento($id, $planId);
        if (!array_key_exists('progresso', $d) || !is_numeric($d['progresso'])) {
            Json::erro('Informe o progresso.');
        }
        $progresso = $this->arredondarProgresso((int)$d['progresso']);
        $acao = Database::um('SELECT * FROM desdobramento WHERE id = ?', [$id]);

        // A barra não conclui ação cancelada: chegar aos 100% nela é devolvido
        // em silêncio pela tela, e esta recusa é o espelho no servidor —
        // por código, para a tela DECIDIR sem casar texto.
        if (!empty($d['concluir']) && $acao['status'] === 'CANCELADO') {
            Json::erro('Ação cancelada não é concluída pela barra.', 409, 'ACAO_CANCELADA');
        }

        // `status` opcional: é o pop-up de quem TIRA uma ação concluída dos
        // 100% — o gesto reabre a decisão do status, e a tela pergunta qual.
        // O automático passa pelo resolverStatus (a data-limite decide entre
        // "No prazo" e "Atrasada"), como no formulário.
        $statusNovo = null;
        if (isset($d['status']) && is_string($d['status'])) {
            if (!in_array($d['status'], self::STATUS, true)) {
                Json::erro('Status inválido.');
            }
            $statusNovo = $this->resolverStatus($d['status'], $acao['data_fim']);
        }

        // Ação cancelada não tem percentual: ela vale 0 e fica fora das médias.
        // A barra dela sai inativa na tela, e esta é a mesma recusa do
        // `concluir` acima — por código, para a tela DECIDIR. Sem ela, um
        // arraste iniciado antes de outra pessoa cancelar a ação (ou um pedido
        // direto à rota) a devolveria às médias com um percentual qualquer.
        // Escolher "Cancelada" no pop-up de saída dos 100% continua valendo:
        // aí o status está mudando, e o percentual vai a zero junto.
        if ($statusNovo === 'CANCELADO') {
            $progresso = 0;
        } elseif ($statusNovo === null && $acao['status'] === 'CANCELADO') {
            Json::erro('Ação cancelada não tem progresso — reative a ação para voltar a medi-lo.',
                409, 'ACAO_CANCELADA');
        }

        // Concluir — pelo `concluir` dos 100% ou por um status escolhido —
        // segue o MESMO caminho do formulário: concluido_em e, na recorrente,
        // o reagendamento. Um UPDATE cru de status pularia a regra da
        // repetição: a ação "concluía" e nunca mais reabria.
        // Os UPDATEs repetem a condição no WHERE (reserva atômica, como na
        // Coleta): dois pedidos simultâneos de conclusão passariam ambos pelo
        // SELECT lá de cima, e o segundo concluiria de novo — na recorrente,
        // pulando uma ocorrência.
        $concluir = (!empty($d['concluir']) && $progresso === 100) || $statusNovo === 'CONCLUIDO';
        if ($concluir && $acao['status'] !== 'CONCLUIDO') {
            // Datas avulsas: concluir é concluir o período CORRENTE, e a ação
            // reabre no seguinte. Mesmo lugar e mesma razão da rotina semanal
            // logo abaixo — um UPDATE cru de status pularia a regra e a ação
            // "concluiria" sem nunca reabrir em agosto.
            if (($acao['recorrencia'] ?? 'NENHUMA') === 'DATAS') {
                $proximo = Periodos::concluirCorrente($id);
                if ($proximo !== null) {
                    if (Database::afetadas(
                        "UPDATE desdobramento SET data_inicio = ?, data_fim = ?, status = ?,
                           progresso = 0, progresso_anterior = NULL, concluido_em = NULL
                         WHERE id = ? AND status <> 'CONCLUIDO'",
                        [$proximo['data_inicio'], $proximo['data_fim'],
                         $this->resolverStatus('NAO_INICIADO', $proximo['data_fim']), $id]
                    ) === 0) {
                        Json::erro('A ação acabou de mudar por outra pessoa — recarregue a tela.', 409, 'ACAO_MUDOU');
                    }
                    Json::ok(['progresso' => 0, 'reagendada_para' => $proximo['data_fim']]);
                }
            }
            if (($acao['recorrencia'] ?? 'NENHUMA') !== 'NENHUMA') {
                $reagendou = Recorrencia::reagendar(
                    $acao['data_inicio'], $acao['recorrencia'],
                    Recorrencia::dias($acao), $acao['recorrencia_ate'], $acao['data_fim']
                );
                if ($reagendou !== null) {
                    if (Database::afetadas(
                        "UPDATE desdobramento SET data_inicio = ?, data_fim = ?, status = ?,
                           progresso = 0, progresso_anterior = NULL, concluido_em = NULL
                         WHERE id = ? AND status <> 'CONCLUIDO' AND data_fim <=> ?",
                        [$reagendou['data_inicio'], $reagendou['data_fim'],
                         $this->resolverStatus('NAO_INICIADO', $reagendou['data_fim']),
                         $id, $acao['data_fim']]
                    ) === 0) {
                        Json::erro('A ação acabou de mudar por outra pessoa — recarregue a tela.', 409, 'ACAO_MUDOU');
                    }
                    Json::ok(['progresso' => 0, 'reagendada_para' => $reagendou['data_fim']]);
                }
            }
            // Concluída é 100% — inclusive quando a escolha veio do pop-up de
            // saída (a barra volta aos 100). A posição de onde a barra saiu
            // fica guardada: é para ela que um cancelamento devolve depois.
            if (Database::afetadas(
                "UPDATE desdobramento SET status = 'CONCLUIDO', progresso = 100,
                   progresso_anterior = ?, concluido_em = COALESCE(concluido_em, NOW())
                 WHERE id = ? AND status <> 'CONCLUIDO'",
                [(int)$acao['progresso'] < 100 ? (int)$acao['progresso'] : $acao['progresso_anterior'], $id]
            ) === 0) {
                Json::erro('A ação acabou de mudar por outra pessoa — recarregue a tela.', 409, 'ACAO_MUDOU');
            }
            Json::ok(['progresso' => 100, 'concluida' => true]);
        }

        if ($statusNovo === 'CONCLUIDO') {
            // Escolheu Concluído no pop-up, mas a ação JÁ está concluída: nada
            // muda — e a resposta devolve os 100 para a barra voltar ao lugar.
            Json::ok(['progresso' => 100, 'concluida' => true]);
        }

        if ($statusNovo !== null) {
            // Saiu da conclusão (ou trocou de situação): a marca de concluída
            // cai junto — concluído com data e status "Em andamento" é registro
            // que mente para o relatório. A posição guardada também cai: quem
            // escolheu o status acabou de escolher a posição da barra.
            Database::executar(
                'UPDATE desdobramento SET progresso = ?, progresso_anterior = NULL,
                   status = ?, concluido_em = NULL WHERE id = ?',
                [$progresso, $statusNovo, $id]
            );
            Json::ok(['progresso' => $progresso, 'status' => $statusNovo]);
        }

        Database::executar('UPDATE desdobramento SET progresso = ? WHERE id = ?', [$progresso, $id]);
        Json::ok(['progresso' => $progresso]);
    }

    /**
     * O progresso anda de 5 em 5 — na barra, no modal E aqui. Arredondar no
     * servidor é o que impede a tela e o banco de divergirem: um valor fora da
     * grade (legado, ou vindo de um cliente antigo) seria "encaixado" pelo
     * range do navegador e cada salvamento gravaria outro número.
     */
    private function arredondarProgresso(int $p): int
    {
        return (int)(5 * round(max(0, min(100, $p)) / 5));
    }

    public function excluirDesdobramento(int $id): void
    {
        $d = Json::corpo();
        $planId = (int)($d['planejamento_id'] ?? 0);
        Auth::exigirEdicaoPlanejamento($planId);
        $this->exigirDesdobramento($id, $planId);
        Bloqueio::exigirMeu('desdobramento', $id, (int)Auth::exigirLogin()['id'], 'esta ação');
        $this->soltarAcoes('id = ?', [$id], $this->destinoDasOrigens($d));
        Database::executar('DELETE FROM desdobramento WHERE id = ?', [$id]);
        Json::ok();
    }

    /**
     * O que a exclusão faz com as ORIGENS da ação — o fator, o item de cenário,
     * o cruzamento ou a ideia da Coleta que viraram a ação:
     *
     *  - `devolver` (o padrão, e o comportamento de sempre): as origens voltam
     *    à fila de "aguardando plano de ação", para virar outra ação;
     *  - `tirar`: as origens saem da fila de vez. O registro continua na
     *    análise dele (o fator segue na SWOT, a ideia volta à matriz da
     *    Coleta); o que some é a marca de que ele espera uma ação.
     *
     * Pedido do cliente (2026-09-03): apagar uma ação devolvia a origem para a
     * fila sem perguntar, e a fila enchia de pendências que ninguém queria
     * mais. A tela pergunta; sem a chave no corpo, vale o padrão de sempre.
     * Valor fora da lista é recusado, nunca "corrigido" para o padrão — quem
     * escreveu `tirar` com erro de digitação não pode ver a origem voltar.
     */
    private function destinoDasOrigens(array $d): string
    {
        $origens = (string)($d['origens'] ?? 'devolver');
        if (!in_array($origens, ['devolver', 'tirar'], true)) {
            Json::erro('Diga o que fazer com as origens: devolver à fila ou tirar.');
        }
        return $origens;
    }

    /**
     * Solta o que aponta para ações que estão prestes a sair.
     *
     * O CASCADE do banco leva os desdobramentos, mas não alcança nem o
     * comentário nem a ideia da Coleta: os dois apontam por par polimórfico
     * (ref_tipo/ref_id e destino_tipo/destino_id), e par polimórfico não tem
     * FK que o carregue junto.
     *
     * Sem esta limpeza a ideia ficava apontando para uma ação que não existe
     * mais, num beco sem saída permanente: sumia da fila de "aguardando plano
     * de ação" (que filtra `destino_id IS NULL`), seguia marcada como "virou
     * ação", e tanto `reabrir` quanto `excluir` a recusavam justamente por
     * isso. Só `excluirDesdobramento` fazia a limpeza — apagar o PROJETO ou a
     * INICIATIVA derruba as ações por CASCADE sem passar por lá.
     *
     * Ao DEVOLVER, o fator, o cruzamento e o item do cenário não precisam de
     * linha nenhuma: a FK dos três é ON DELETE SET NULL e o banco os devolve
     * para a fila sozinho (a marca `acao_em` fica). A ideia da Coleta é a
     * exceção justamente por não ter FK.
     *
     * Ao TIRAR, os quatro precisam de linha, e ANTES do DELETE: a marca
     * `acao_em` é apagada junto com o vínculo (o SET NULL sozinho os
     * devolveria à fila), e a ideia volta a SELECIONADO sem destino — o mesmo
     * estado do "Desmarcar" da Coleta (`ColetaController::reabrir`).
     *
     * @param string $onde    condição sobre `desdobramento`, literal do código
     * @param array  $params  os valores dessa condição
     * @param string $origens `devolver` ou `tirar` (ver `destinoDasOrigens`)
     */
    private function soltarAcoes(string $onde, array $params, string $origens = 'devolver'): void
    {
        // A derivada `(SELECT ... FROM (...) x)` é o mesmo contorno já usado
        // aqui para o MySQL não reclamar da subconsulta no DELETE
        $alvo = "(SELECT id FROM (SELECT id FROM desdobramento WHERE {$onde}) x)";
        Database::executar(
            "DELETE FROM comentario WHERE ref_tipo = 'DESDOBRAMENTO' AND ref_id IN {$alvo}",
            $params
        );
        if ($origens === 'tirar') {
            foreach (['fator', 'cenario_item', 'swot_cruzamento'] as $tabela) {
                Database::executar(
                    "UPDATE {$tabela} SET acao_em = NULL, acao_por = NULL, desdobramento_id = NULL
                     WHERE desdobramento_id IN {$alvo}",
                    $params
                );
            }
            Database::executar(
                "UPDATE backlog_item SET situacao = 'RETIRADO', retirado_em = NOW()
                 WHERE desdobramento_id IN {$alvo}",
                $params
            );
            Database::executar(
                "UPDATE coleta_item SET situacao = 'SELECIONADO', destino_tipo = NULL, destino_id = NULL,
                        triado_por = NULL, triado_em = NULL
                 WHERE destino_tipo = 'ACAO' AND destino_id IN {$alvo}",
                $params
            );
            return;
        }
        Database::executar(
            "UPDATE coleta_item SET destino_id = NULL
             WHERE destino_tipo = 'ACAO' AND destino_id IN {$alvo}",
            $params
        );
    }

    /**
     * Valida o período informado no calendário e devolve [inicio, fim].
     * Datas em branco viram NULL; o fim nunca pode anteceder o início.
     */
    private function periodo(array $d): array
    {
        $ler = static function (?string $valor): ?string {
            $valor = trim((string)$valor);
            if ($valor === '') {
                return null;
            }
            $data = \DateTimeImmutable::createFromFormat('!Y-m-d', $valor);
            if (!$data || $data->format('Y-m-d') !== $valor) {
                Json::erro('Data inválida — use o calendário para escolher.');
            }
            return $valor;
        };
        $inicio = $ler($d['data_inicio'] ?? null);
        $fim = $ler($d['data_fim'] ?? null);
        if ($inicio !== null && $fim !== null && $fim < $inicio) {
            Json::erro('A data de fim não pode ser anterior à de início.');
        }
        return [$inicio, $fim];
    }

    /**
     * Cria um projeto na hora (ideia da coleta que não cabe em nenhum
     * existente). Mesmas regras do cadastro: ano precisa de um horizonte do
     * ciclo, e responsável obrigatório (herda o "Quem?" da ação se não vier).
     */
    private function criarProjetoRapido(array $plan, int $planId, array $d): int
    {
        $titulo = mb_substr(trim((string)$d['projeto_novo']), 0, 255);
        $ano = (int)($d['projeto_ano'] ?? 0);
        if ($ano < 2000 || $ano > 2100) {
            Json::erro('Informe o ano do novo projeto.');
        }
        $responsavel = mb_substr(trim((string)($d['projeto_responsavel'] ?? $d['quem'] ?? '')), 0, 255);
        if ($responsavel === '') {
            Json::erro('Informe o responsável do novo projeto.');
        }
        $horizonte = Database::um(
            'SELECT id FROM horizonte WHERE ciclo_id = ? AND ? BETWEEN ano_inicio AND ano_fim ORDER BY ordem, id',
            [(int)$plan['ciclo_id'], $ano]
        );
        if (!$horizonte) {
            Json::erro("Nenhum horizonte do ciclo contempla o ano {$ano}. Ajuste os horizontes em Cadastros.");
        }
        return (int)Database::executar(
            "INSERT INTO projeto (planejamento_id, tipo, ano, titulo, descricao, responsavel,
               horizonte_id, classificacao, status, ordem)
             VALUES (?, 'ESTRATEGICO', ?, ?, '', ?, ?, 'NORMAL', 'NAO_INICIADO', 0)",
            [$planId, $ano, $titulo, $responsavel, (int)$horizonte['id']]
        );
    }

    /** Cria uma iniciativa na hora sob o projeto informado (mesma ordem do cadastro). */
    private function criarIniciativaRapida(int $projetoId, string $titulo): int
    {
        $titulo = mb_substr(trim($titulo), 0, 255);
        if ($titulo === '') {
            Json::erro('Informe o nome da nova iniciativa.');
        }
        $ordem = (int)(Database::um('SELECT COUNT(*) AS n FROM iniciativa WHERE projeto_id = ?', [$projetoId])['n'] ?? 0);
        return (int)Database::executar(
            "INSERT INTO iniciativa (projeto_id, titulo, descricao, status, ordem) VALUES (?, ?, '', 'ABERTA', ?)",
            [$projetoId, $titulo, $ordem]
        );
    }

    private function exigirProjeto(int $id, int $planId): array
    {
        $projeto = Database::um(
            'SELECT * FROM projeto WHERE id = ? AND planejamento_id = ?',
            [$id, $planId]
        );
        if (!$projeto) {
            Json::erro('Projeto não encontrado neste planejamento.', 404);
        }
        return $projeto;
    }

    private function exigirIniciativa(int $id, int $planId): array
    {
        $iniciativa = Database::um(
            'SELECT i.* FROM iniciativa i JOIN projeto p ON p.id = i.projeto_id
             WHERE i.id = ? AND p.planejamento_id = ?',
            [$id, $planId]
        );
        if (!$iniciativa) {
            Json::erro('Iniciativa não encontrada neste planejamento.', 404);
        }
        return $iniciativa;
    }

    private function exigirDesdobramento(int $id, int $planId): void
    {
        if (!Database::um(
            'SELECT d.id FROM desdobramento d JOIN projeto p ON p.id = d.projeto_id
             WHERE d.id = ? AND p.planejamento_id = ?',
            [$id, $planId]
        )) {
            Json::erro('Desdobramento não encontrado neste planejamento.', 404);
        }
    }
}
