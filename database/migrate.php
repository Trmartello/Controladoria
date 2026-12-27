<?php
// Migração idempotente: aplica schema + seeds e garante o usuário admin.
// Roda no start do container (entrypoint) e pode ser executada manualmente.

$config = require __DIR__ . '/../config/config.php';
$db = $config['db'];
$dsn = "mysql:host={$db['host']};port={$db['port']};dbname={$db['name']};charset={$db['charset']}";
echo "migrate: conectando em {$db['host']}:{$db['port']}/{$db['name']} (usuário {$db['user']}).\n";

$pdo = null;
for ($tentativa = 1; $tentativa <= 30; $tentativa++) {
    try {
        $pdo = new PDO($dsn, $db['user'], $db['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_TIMEOUT => 5,
            // O mesmo fuso da aplicação (Database.php): um passo que grave
            // NOW() numa coluna DATETIME não pode cair três horas à frente
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '" . date('P') . "'",
        ]);
        break;
    } catch (PDOException $e) {
        // Erro PERMANENTE não melhora esperando: insistir 30 vezes escondia a
        // causa atrás de "aguardando banco" e mandava o operador procurar um
        // MySQL fora do ar quando o problema era a senha ou o nome da base.
        // 1045 = acesso negado; 1049 = base inexistente.
        $codigo = (int)($e->errorInfo[1] ?? 0);
        if (in_array($codigo, [1045, 1049], true)) {
            fwrite(STDERR, "migrate: credenciais ou base inválidas ({$codigo}): {$e->getMessage()}\n");
            exit(1);
        }
        fwrite(STDERR, "migrate: aguardando banco ({$tentativa}/30): {$e->getMessage()}\n");
        sleep(2);
    }
}
if (!$pdo) {
    fwrite(STDERR, "migrate: banco indisponível, abortando.\n");
    exit(1);
}

// Uma migração por vez: garantirColuna/garantirIndice conferem e depois agem,
// e duas réplicas subindo juntas poderiam passar as duas na conferência — a
// segunda morreria com "Duplicate column name" e o container não subiria.
$travou = $pdo->query("SELECT GET_LOCK('migrate_controladoria', 60)")->fetchColumn();
if ((int)$travou !== 1) {
    // Sem o lock, seguir em frente é exatamente o cenário que ele existe para
    // evitar (duas réplicas no check-then-act de garantirColuna) — só que 60s
    // mais tarde. Melhor abortar e deixar o Railway tentar de novo.
    fwrite(STDERR, "migrate: outra migração está em andamento (lock não obtido). Abortando.\n");
    exit(1);
}

function executarArquivoSql(PDO $pdo, string $caminho): void
{
    $sql = file_get_contents($caminho);
    // Remove linhas de comentário e divide por ';' no fim de linha
    $sql = preg_replace('/^\s*--.*$/m', '', $sql);
    foreach (preg_split('/;\s*\n/', $sql) as $comando) {
        $comando = trim($comando);
        if ($comando !== '') {
            $pdo->exec($comando);
        }
    }
}

/** Alterações em tabelas já existentes (CREATE IF NOT EXISTS não as cobre). */
/** O índice inclui esta coluna? (usado para saber se uma chave já foi revista) */
function indiceTemColuna(PDO $pdo, string $tabela, string $indice, string $coluna): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? AND COLUMN_NAME = ?'
    );
    $stmt->execute([$tabela, $indice, $coluna]);
    return (int)$stmt->fetchColumn() > 0;
}

/** A coluna existe nesta tabela? (o `garantirColuna` abaixo se serve dela) */
function colunaExiste(PDO $pdo, string $tabela, string $coluna): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?'
    );
    $stmt->execute([$tabela, $coluna]);
    return (int)$stmt->fetchColumn() > 0;
}

function garantirColuna(PDO $pdo, string $tabela, string $coluna, string $ddl): void
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?'
    );
    $stmt->execute([$tabela, $coluna]);
    if ((int)$stmt->fetchColumn() === 0) {
        $pdo->exec($ddl);
        echo "migrate: coluna {$tabela}.{$coluna} criada.\n";
    }
}

/** O índice existe nesta tabela? */
function indiceExiste(PDO $pdo, string $tabela, string $indice): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?'
    );
    $stmt->execute([$tabela, $indice]);
    return (int)$stmt->fetchColumn() > 0;
}

/**
 * Cria um índice só se ele ainda não existe. Serve para índice que nasceu no
 * CREATE TABLE depois que a tabela já estava em produção — ali o
 * `CREATE TABLE IF NOT EXISTS` não faz nada e o índice nunca chegaria.
 */
function garantirIndice(PDO $pdo, string $tabela, string $indice, string $ddl): void
{
    if (!indiceExiste($pdo, $tabela, $indice)) {
        $pdo->exec($ddl);
        echo "migrate: índice {$tabela}.{$indice} criado.\n";
    }
}

/** A tabela existe neste banco? */
function tabelaExiste(PDO $pdo, string $tabela): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?'
    );
    $stmt->execute([$tabela]);
    return (int)$stmt->fetchColumn() > 0;
}

// A sala deixou de ser só da cascata: a pergunta passou a apontar para qualquer
// análise, e cascata_pergunta virou quiz_pergunta. O RENAME vem ANTES do
// schema.sql porque ele já declara quiz_pergunta — rodando primeiro, criaria
// uma tabela nova e VAZIA ao lado da que guarda as perguntas do encontro, e o
// roteiro sumiria sem erro nenhum. O RENAME leva junto as chaves estrangeiras
// que apontam para ela (fk_ci_pergunta), nos dois motores.
if (!tabelaExiste($pdo, 'quiz_pergunta') && tabelaExiste($pdo, 'cascata_pergunta')) {
    $pdo->exec('RENAME TABLE cascata_pergunta TO quiz_pergunta');
    echo "migrate: cascata_pergunta renomeada para quiz_pergunta.\n";
}

executarArquivoSql($pdo, __DIR__ . '/schema.sql');

// Análises do diagnóstico são anuais (horizontes seguem plurianuais)
garantirColuna($pdo, 'cenario_item', 'ano',
    'ALTER TABLE cenario_item ADD COLUMN ano SMALLINT NULL AFTER planejamento_id');
garantirColuna($pdo, 'fator', 'ano',
    'ALTER TABLE fator ADD COLUMN ano SMALLINT NULL AFTER planejamento_id');

// Ordem dos fatores dentro da categoria (pedido do cliente, 2026-11-05: o
// mesmo arraste que o cenário já tinha). `DEFAULT 0` é o que dispensa carga de
// dados: a leitura é `ORDER BY categoria, ordem, id`, e com todo mundo em zero
// a ordem continua sendo a de hoje — a de criação. A primeira arrastada numa
// coluna numera a coluna inteira (1..N), e fator novo nasce com MAX+1 da
// categoria, não com zero: com zero ele saltaria para o TOPO de uma coluna já
// ordenada.
garantirColuna($pdo, 'fator', 'ordem',
    'ALTER TABLE fator ADD COLUMN ordem SMALLINT NOT NULL DEFAULT 0 AFTER categoria');

// Ordem dos indicadores na tela de Metas (pedido do cliente, 2026-11-09: o
// mesmo arraste do cenário, do PESTEL/Porter/SWOT e dos cadastros). Vale a
// regra do `fator` por inteiro, e pelas mesmas razões: `DEFAULT 0` dispensa
// carga de dados porque a leitura é `ORDER BY ordem, metrica_ancora DESC,
// nome` — com todo mundo em zero, a tela não muda de ordem para ninguém. A
// primeira arrastada numera o planejamento inteiro, e indicador novo nasce com
// MAX+1 do planejamento, não com zero: com zero ele saltaria para o TOPO de
// uma lista já ordenada à mão.
garantirColuna($pdo, 'indicador', 'ordem',
    'ALTER TABLE indicador ADD COLUMN ordem SMALLINT NOT NULL DEFAULT 0 AFTER horizonte_id');

// Valor inicial do indicador (Acompanhamento, Fase 2, item 1 — cliente,
// 2026-12-22). NULL para todos os existentes: o cliente decidiu "vazio até
// preencher", sem sugerir o real do ano anterior. Nada mais lê a coluna além do
// progresso do Acompanhamento; metas e realizados ficam como estão.
garantirColuna($pdo, 'indicador', 'valor_inicial',
    'ALTER TABLE indicador ADD COLUMN valor_inicial DECIMAL(18,3) NULL AFTER ordem');
garantirColuna($pdo, 'indicador', 'valor_inicial_ref',
    'ALTER TABLE indicador ADD COLUMN valor_inicial_ref VARCHAR(60) NULL AFTER valor_inicial');

// BSC nos eixos e ficha do indicador (cliente, 2026-12-27; prévia aprovada). Tudo opcional e só leitura para as contas:
// sem ficha e sem perspectiva o sistema fica como era.
garantirColuna($pdo, 'eixo', 'perspectiva',
    "ALTER TABLE eixo ADD COLUMN perspectiva ENUM('FINANCEIRA','CLIENTES','PROCESSOS','APRENDIZADO') NULL AFTER ativo");
garantirColuna($pdo, 'indicador', 'responsavel',
    'ALTER TABLE indicador ADD COLUMN responsavel VARCHAR(120) NULL AFTER valor_inicial_ref');
garantirColuna($pdo, 'indicador', 'tolerancia',
    'ALTER TABLE indicador ADD COLUMN tolerancia DECIMAL(5,2) NULL AFTER responsavel');
garantirColuna($pdo, 'indicador', 'tipo_medida',
    "ALTER TABLE indicador ADD COLUMN tipo_medida ENUM('RESULTADO','ESFORCO') NULL AFTER tolerancia");
garantirColuna($pdo, 'indicador', 'fonte',
    'ALTER TABLE indicador ADD COLUMN fonte VARCHAR(120) NULL AFTER tipo_medida');
garantirColuna($pdo, 'indicador', 'formula',
    'ALTER TABLE indicador ADD COLUMN formula VARCHAR(500) NULL AFTER fonte');

// Fator da SWOT encaminhado ao plano de ação (mesma regra da ideia da Coleta:
// marcado e sem ação = aguardando alocação em Projetos). A FK do
// desdobramento é ON DELETE SET NULL: apagada a ação, o fator volta sozinho
// para a fila de espera, em vez de ficar apontando para um id morto — que é
// exatamente o que acontecia com a ideia da Coleta antes deste passo.
garantirColuna($pdo, 'fator', 'acao_em',
    'ALTER TABLE fator ADD COLUMN acao_em DATETIME NULL AFTER promovido_de_id');
garantirColuna($pdo, 'fator', 'acao_por',
    'ALTER TABLE fator ADD COLUMN acao_por INT NULL AFTER acao_em');
garantirColuna($pdo, 'fator', 'desdobramento_id',
    'ALTER TABLE fator ADD COLUMN desdobramento_id INT NULL AFTER acao_por');
// Referência morta impediria o ALTER e derrubaria o start do container
$pdo->exec('UPDATE fator SET acao_por = NULL WHERE acao_por IS NOT NULL
            AND acao_por NOT IN (SELECT id FROM usuario)');
$pdo->exec('UPDATE fator SET desdobramento_id = NULL WHERE desdobramento_id IS NOT NULL
            AND desdobramento_id NOT IN (SELECT id FROM desdobramento)');
garantirFk($pdo, 'fator', 'fk_fator_acao_por',
    'ALTER TABLE fator ADD CONSTRAINT fk_fator_acao_por
       FOREIGN KEY (acao_por) REFERENCES usuario(id) ON DELETE SET NULL');
garantirFk($pdo, 'fator', 'fk_fator_desdobramento',
    'ALTER TABLE fator ADD CONSTRAINT fk_fator_desdobramento
       FOREIGN KEY (desdobramento_id) REFERENCES desdobramento(id) ON DELETE SET NULL');

// Prazos por calendário: início e fim em projetos e ações planejadas
// (os campos de texto prazo/quando_ permanecem para os registros antigos)
garantirColuna($pdo, 'projeto', 'data_inicio',
    'ALTER TABLE projeto ADD COLUMN data_inicio DATE NULL AFTER prazo');
garantirColuna($pdo, 'projeto', 'data_fim',
    'ALTER TABLE projeto ADD COLUMN data_fim DATE NULL AFTER data_inicio');
garantirColuna($pdo, 'desdobramento', 'data_inicio',
    'ALTER TABLE desdobramento ADD COLUMN data_inicio DATE NULL AFTER quando_');
garantirColuna($pdo, 'desdobramento', 'data_fim',
    'ALTER TABLE desdobramento ADD COLUMN data_fim DATE NULL AFTER data_inicio');

// Plano de ação em três níveis: projeto → iniciativa → ação
garantirColuna($pdo, 'desdobramento', 'iniciativa_id',
    'ALTER TABLE desdobramento ADD COLUMN iniciativa_id INT NULL AFTER projeto_id,
     ADD CONSTRAINT fk_desd_iniciativa FOREIGN KEY (iniciativa_id)
         REFERENCES iniciativa(id) ON DELETE CASCADE');
garantirColuna($pdo, 'desdobramento', 'prioridade',
    "ALTER TABLE desdobramento ADD COLUMN prioridade
     ENUM('ALTA','MEDIA','BAIXA') NOT NULL DEFAULT 'MEDIA' AFTER status");
garantirColuna($pdo, 'desdobramento', 'concluido_em',
    'ALTER TABLE desdobramento ADD COLUMN concluido_em DATETIME NULL AFTER progresso');
// A barra em 100% conclui a ação e guarda aqui a posição de onde saiu;
// cancelar depois devolve a barra a essa posição, sem perguntar nada
garantirColuna($pdo, 'desdobramento', 'progresso_anterior',
    'ALTER TABLE desdobramento ADD COLUMN progresso_anterior TINYINT NULL AFTER progresso');

// Status manuais novos (pausada e aguardando validação) nas ações já existentes
$tipoStatus = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'desdobramento' AND COLUMN_NAME = 'status'"
)->fetchColumn();
if ($tipoStatus && !str_contains((string)$tipoStatus, 'PAUSADO')) {
    $pdo->exec(
        "ALTER TABLE desdobramento MODIFY COLUMN status
         ENUM('NAO_INICIADO','EM_ANDAMENTO','CONCLUIDO','ATRASADO','CANCELADO','PAUSADO','AGUARDANDO_VALIDACAO')
         NOT NULL DEFAULT 'NAO_INICIADO'"
    );
    echo "migrate: status da ação ampliado (PAUSADO, AGUARDANDO_VALIDACAO).\n";
}

// Datas avulsas (pedido do cliente, 2026-11-09): a ação que acontece em
// períodos escolhidos a dedo — um treinamento em abril e outro em agosto —, e
// não numa grade semanal ou mensal. A tabela guarda os períodos; a ação segue
// com UM `data_inicio`/`data_fim`, espelhando o corrente, que é o que mantém o
// atraso, os avisos e o prazo do projeto funcionando sem saber desta tabela.
$tipoRec = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'desdobramento' AND COLUMN_NAME = 'recorrencia'"
)->fetchColumn();
if ($tipoRec && !str_contains((string)$tipoRec, 'DATAS')) {
    $pdo->exec(
        "ALTER TABLE desdobramento MODIFY COLUMN recorrencia
         ENUM('NENHUMA','SEMANAL','MENSAL','DATAS') NOT NULL DEFAULT 'NENHUMA'"
    );
    echo "migrate: recorrência da ação ampliada (DATAS).\n";
}
if (!tabelaExiste($pdo, 'desdobramento_periodo')) {
    $pdo->exec(
        "CREATE TABLE desdobramento_periodo (
           id               INT AUTO_INCREMENT PRIMARY KEY,
           desdobramento_id INT NOT NULL,
           data_inicio      DATE NULL,
           data_fim         DATE NOT NULL,
           concluido_em     DATETIME NULL,
           CONSTRAINT fk_dperiodo_desd FOREIGN KEY (desdobramento_id)
             REFERENCES desdobramento(id) ON DELETE CASCADE,
           KEY idx_dperiodo_acao (desdobramento_id, data_fim)
         ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
    echo "migrate: tabela desdobramento_periodo criada.\n";
}

// ── "Não se repete" vira "em datas específicas" ──────────────────────────────
// Pedido do cliente, 2026-11-10: "a opção não se repete não faz mais sentido.
// Remova e transfira as datas para a opção de em datas específicas." Ela dizia
// a mesma coisa que uma lista de UMA data, e com as duas na tela quem cadastra
// escolhia entre elas sem critério.
//
// A transferência é 1 para 1: o período da ação vira a primeira (e única) linha
// da lista. Três cuidados:
//
// - Só converte quem TEM `data_fim`: o fim é obrigatório na lista, e uma ação
//   legada sem ele não tem o que transferir. Essas ficam em NENHUMA no banco e
//   o formulário as abre como datas específicas com a linha em branco, que é
//   onde a pessoa completa o que falta.
// - Converte só quem ainda NÃO tem período, e por isso roda sem guarda de
//   "já rodei": é idempotente por construção, e uma ação criada em DATAS
//   depois da migração não é tocada.
// - `concluido_em` vem junto para a ação já concluída. Sem ele a ação
//   apareceria como "1ª de 1" — pendente — logo depois de uma migração, e
//   concluí-la de novo seria o único jeito de acertar o registro.
$convertidas = $pdo->exec(
    "INSERT INTO desdobramento_periodo (desdobramento_id, data_inicio, data_fim, concluido_em)
     SELECT d.id, d.data_inicio, d.data_fim,
            CASE WHEN d.status = 'CONCLUIDO' THEN COALESCE(d.concluido_em, NOW()) END
       FROM desdobramento d
      WHERE d.recorrencia = 'NENHUMA'
        AND d.data_fim IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM desdobramento_periodo p WHERE p.desdobramento_id = d.id)"
);
if ($convertidas) {
    // O UPDATE vem DEPOIS do INSERT e lê a tabela de períodos, não o status:
    // assim ele move exatamente as ações que ganharam período, e repetir a
    // migração não encontra mais nenhuma.
    $pdo->exec(
        "UPDATE desdobramento d
            JOIN desdobramento_periodo p ON p.desdobramento_id = d.id
            SET d.recorrencia = 'DATAS'
          WHERE d.recorrencia = 'NENHUMA'"
    );
    echo "migrate: {$convertidas} ação(ões) de \"não se repete\" viraram datas específicas.\n";
}

// O cruzamento da SWOT vai direto ao plano de ação, como o fator da SWOT: as
// três colunas são as mesmas de lá, e por isso a fila de "aguardando plano de
// ação" continua sendo UMA — a origem muda o selo, não a pergunta.
garantirColuna($pdo, 'swot_cruzamento', 'acao_em',
    'ALTER TABLE swot_cruzamento ADD COLUMN acao_em DATETIME NULL AFTER criado_em');
garantirColuna($pdo, 'swot_cruzamento', 'acao_por',
    'ALTER TABLE swot_cruzamento ADD COLUMN acao_por INT NULL AFTER acao_em');
garantirColuna($pdo, 'swot_cruzamento', 'desdobramento_id',
    'ALTER TABLE swot_cruzamento ADD COLUMN desdobramento_id INT NULL AFTER acao_por');
garantirFk($pdo, 'swot_cruzamento', 'fk_cruz_acao_por',
    'ALTER TABLE swot_cruzamento ADD CONSTRAINT fk_cruz_acao_por
     FOREIGN KEY (acao_por) REFERENCES usuario(id)');
// SET NULL: apagada a ação, o cruzamento volta sozinho para a fila em vez de
// apontar para um desdobramento que não existe mais.
garantirFk($pdo, 'swot_cruzamento', 'fk_cruz_desdobramento',
    'ALTER TABLE swot_cruzamento ADD CONSTRAINT fk_cruz_desdobramento
     FOREIGN KEY (desdobramento_id) REFERENCES desdobramento(id) ON DELETE SET NULL');

// O item da Análise de Cenário também vai ao plano de ação (decisão do cliente
// 2026-08-31, junto com PESTEL e Porter). Mesmas três colunas do fator e do
// cruzamento, de novo: é a QUARTA origem da mesma fila, e o que a torna uma
// fila só é justamente os quatro terem o mesmo par "marcado / já virou ação".
garantirColuna($pdo, 'cenario_item', 'acao_em',
    'ALTER TABLE cenario_item ADD COLUMN acao_em DATETIME NULL AFTER descricao');
garantirColuna($pdo, 'cenario_item', 'acao_por',
    'ALTER TABLE cenario_item ADD COLUMN acao_por INT NULL AFTER acao_em');
garantirColuna($pdo, 'cenario_item', 'desdobramento_id',
    'ALTER TABLE cenario_item ADD COLUMN desdobramento_id INT NULL AFTER acao_por');
// Referência morta impediria o ALTER e derrubaria o start do container — a
// mesma faxina que o fator faz antes das dele.
$pdo->exec('UPDATE cenario_item SET acao_por = NULL WHERE acao_por IS NOT NULL
            AND acao_por NOT IN (SELECT id FROM usuario)');
$pdo->exec('UPDATE cenario_item SET desdobramento_id = NULL WHERE desdobramento_id IS NOT NULL
            AND desdobramento_id NOT IN (SELECT id FROM desdobramento)');
garantirFk($pdo, 'cenario_item', 'fk_cenario_acao_por',
    'ALTER TABLE cenario_item ADD CONSTRAINT fk_cenario_acao_por
     FOREIGN KEY (acao_por) REFERENCES usuario(id) ON DELETE SET NULL');
// SET NULL: apagada a ação, o item volta sozinho para a fila.
garantirFk($pdo, 'cenario_item', 'fk_cenario_desdobramento',
    'ALTER TABLE cenario_item ADD CONSTRAINT fk_cenario_desdobramento
     FOREIGN KEY (desdobramento_id) REFERENCES desdobramento(id) ON DELETE SET NULL');

// O relatório do disparo, que vai para quem administra depois de cada rodada de
// avisos. Ele entra em `envio_email` como os outros para herdar a trava de
// duplicidade — sem um tipo próprio, ele colidiria com o aviso do próprio
// admin na chave (tipo, referência, usuário).
$tipoEnvio = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'envio_email' AND COLUMN_NAME = 'tipo'"
)->fetchColumn();
if ($tipoEnvio && !str_contains((string)$tipoEnvio, 'RESUMO')) {
    $pdo->exec("ALTER TABLE envio_email MODIFY COLUMN tipo ENUM('SEMANAL','DIARIO','RESUMO') NOT NULL");
    echo "migrate: envio_email.tipo agora aceita RESUMO (relatório do disparo).\n";
}

// Ação cancelada não tem avanço: o percentual dela é zero. A gravação já
// garante isso (formulário e barra do cartão), mas as ações canceladas ANTES
// da regra ficaram com o percentual antigo — e o relatório, que tira a média
// no servidor, leria esse número. Idempotente por natureza: na segunda
// execução não há mais linha a corrigir.
$zeradas = $pdo->exec("UPDATE desdobramento SET progresso = 0, progresso_anterior = NULL
                        WHERE status = 'CANCELADO' AND (progresso <> 0 OR progresso_anterior IS NOT NULL)");
if ($zeradas) {
    echo "migrate: progresso zerado em {$zeradas} ação(ões) cancelada(s).\n";
}

// A ideia da coleta pode ir para um plano de ação (vira desdobramento depois),
// além de Cenário/fator do diagnóstico
$tipoDestinoCi = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coleta_item' AND COLUMN_NAME = 'destino_tipo'"
)->fetchColumn();
if ($tipoDestinoCi && !str_contains((string)$tipoDestinoCi, 'ACAO')) {
    $pdo->exec("ALTER TABLE coleta_item MODIFY COLUMN destino_tipo ENUM('CENARIO','FATOR','ACAO') NULL");
    echo "migrate: coleta_item.destino_tipo agora aceita ACAO (plano de ação).\n";
}

// ---- Quiz da cascata: a sala responde células da Cascata de Escolhas ----
// A rodada ganha um modo (a MESMA sala serve os dois ritos) e a sugestão passa
// a pertencer a uma pergunta, declarando de que lado fala (escolha/renúncia).
garantirColuna($pdo, 'coleta_rodada', 'modo',
    "ALTER TABLE coleta_rodada ADD COLUMN modo ENUM('TEMPESTADE','QUIZ')
     NOT NULL DEFAULT 'TEMPESTADE' AFTER max_votos");
garantirColuna($pdo, 'coleta_item', 'pergunta_id',
    // Sem AFTER: `rodada_id` só é garantida mais abaixo (bloco da tempestade),
    // e numa base anterior a ela o ALTER morria com "Unknown column"
    'ALTER TABLE coleta_item ADD COLUMN pergunta_id INT NULL');
garantirColuna($pdo, 'coleta_item', 'tipo_resposta',
    "ALTER TABLE coleta_item ADD COLUMN tipo_resposta ENUM('ESCOLHA','RENUNCIA') NULL
     AFTER pergunta_id");

// Unificação de respostas do quiz: o condutor arrasta uma ficha sobre a outra e
// as duas passam a ser um cartão só. O vínculo em si é o `agrupado_em_id` que a
// tempestade já usava; estas três colunas são a RASTREABILIDADE que a operação
// exige — quem uniu, quando, e de que grupo a ficha veio (é o que permite
// DESFAZER exatamente, devolvendo cada uma ao líder de antes).
garantirColuna($pdo, 'coleta_item', 'unido_de_id',
    'ALTER TABLE coleta_item ADD COLUMN unido_de_id INT NULL');
garantirColuna($pdo, 'coleta_item', 'unido_por',
    'ALTER TABLE coleta_item ADD COLUMN unido_por INT NULL AFTER unido_de_id');
garantirColuna($pdo, 'coleta_item', 'unido_em',
    'ALTER TABLE coleta_item ADD COLUMN unido_em DATETIME NULL AFTER unido_por');
$tipoDestinoCi2 = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coleta_item' AND COLUMN_NAME = 'destino_tipo'"
)->fetchColumn();
if ($tipoDestinoCi2 && !str_contains((string)$tipoDestinoCi2, 'CASCATA')) {
    $pdo->exec("ALTER TABLE coleta_item MODIFY COLUMN destino_tipo
                ENUM('CENARIO','FATOR','ACAO','CASCATA') NULL");
    echo "migrate: coleta_item.destino_tipo agora aceita CASCATA (célula da cascata).\n";
}

// Anexos e apontamentos nos itens da Análise de Cenário (pedido do cliente,
// 2026-11-20): o mesmo comentário com arquivo do plano de ação, apontando para
// o item do cenário.
$tipoRefComentario = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'comentario' AND COLUMN_NAME = 'ref_tipo'"
)->fetchColumn();
if ($tipoRefComentario && !str_contains((string)$tipoRefComentario, 'CENARIO')) {
    $pdo->exec("ALTER TABLE comentario MODIFY COLUMN ref_tipo
                ENUM('PROJETO','DESDOBRAMENTO','INVESTIMENTO','CASCATA','CENARIO') NOT NULL");
    echo "migrate: comentario.ref_tipo agora aceita CENARIO (anexos da Análise de Cenário).\n";
}
// Tratamento do desvio (2026-12-27): os anexos da observação, pendurados no giro.
$tipoRefComentario = (string)$pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'comentario' AND COLUMN_NAME = 'ref_tipo'"
)->fetchColumn();
if ($tipoRefComentario !== '' && !str_contains($tipoRefComentario, 'DESVIO')) {
    $pdo->exec("ALTER TABLE comentario MODIFY COLUMN ref_tipo
                ENUM('PROJETO','DESDOBRAMENTO','INVESTIMENTO','CASCATA','CENARIO','DESVIO') NOT NULL");
    echo "migrate: comentario.ref_tipo agora aceita DESVIO (anexos do tratamento do desvio).\n";
}

// ---- A sala propõe CRUZAMENTOS (TOWS) ----
// A resposta deste alvo não é só texto: a pessoa escolhe dois fatores da SWOT e
// escreve a estratégia do encontro deles. Daí o par na própria linha da voz.
garantirColuna($pdo, 'coleta_item', 'fator_interno_id',
    'ALTER TABLE coleta_item ADD COLUMN fator_interno_id INT NULL AFTER tipo_resposta');
garantirColuna($pdo, 'coleta_item', 'fator_externo_id',
    'ALTER TABLE coleta_item ADD COLUMN fator_externo_id INT NULL AFTER fator_interno_id');
// Limpa antes de amarrar, pelo mesmo motivo das FKs do encaminhamento: base
// antiga pode ter id de fator já apagado, e a FK morreria no ALTER.
$pdo->exec('UPDATE coleta_item ci SET fator_interno_id = NULL
            WHERE fator_interno_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM fator) f WHERE f.id = ci.fator_interno_id)');
$pdo->exec('UPDATE coleta_item ci SET fator_externo_id = NULL
            WHERE fator_externo_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM fator) f WHERE f.id = ci.fator_externo_id)');
garantirFk($pdo, 'coleta_item', 'fk_ci_fator_interno',
    'ALTER TABLE coleta_item ADD CONSTRAINT fk_ci_fator_interno
     FOREIGN KEY (fator_interno_id) REFERENCES fator(id) ON DELETE SET NULL');
garantirFk($pdo, 'coleta_item', 'fk_ci_fator_externo',
    'ALTER TABLE coleta_item ADD CONSTRAINT fk_ci_fator_externo
     FOREIGN KEY (fator_externo_id) REFERENCES fator(id) ON DELETE SET NULL');
$tipoDestinoCi3 = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coleta_item' AND COLUMN_NAME = 'destino_tipo'"
)->fetchColumn();
if ($tipoDestinoCi3 && !str_contains((string)$tipoDestinoCi3, 'CRUZAMENTO')) {
    $pdo->exec("ALTER TABLE coleta_item MODIFY COLUMN destino_tipo
                ENUM('CENARIO','FATOR','ACAO','CASCATA','CRUZAMENTO') NULL");
    echo "migrate: coleta_item.destino_tipo agora aceita CRUZAMENTO (TOWS).\n";
}

// ---- A sala é do PROJETO: a pergunta ganha um alvo polimórfico ----
// O roteiro deixa de saber só de células da cascata e passa a apontar para
// qualquer análise. As colunas do alvo entram todas nulas: linha antiga é
// CASCATA (o DEFAULT), e horizonte/driver deixam de ser obrigatórios porque
// pergunta de cenário e de PESTEL não tem célula nenhuma.
garantirColuna($pdo, 'quiz_pergunta', 'alvo_tipo',
    "ALTER TABLE quiz_pergunta ADD COLUMN alvo_tipo ENUM('CASCATA','CENARIO','FATOR','LIVRE')
     NOT NULL DEFAULT 'CASCATA' AFTER rodada_id");
garantirColuna($pdo, 'quiz_pergunta', 'enunciado',
    'ALTER TABLE quiz_pergunta ADD COLUMN enunciado VARCHAR(255) NULL AFTER alvo_tipo');
garantirColuna($pdo, 'quiz_pergunta', 'ano',
    'ALTER TABLE quiz_pergunta ADD COLUMN ano SMALLINT NULL AFTER eixo_id');
garantirColuna($pdo, 'quiz_pergunta', 'etapa',
    "ALTER TABLE quiz_pergunta ADD COLUMN etapa ENUM('PESTEL','PORTER','SWOT') NULL AFTER ano");
garantirColuna($pdo, 'quiz_pergunta', 'categoria',
    'ALTER TABLE quiz_pergunta ADD COLUMN categoria VARCHAR(40) NULL AFTER etapa');
// O alvo CRUZAMENTO (TOWS) entrou depois. A coluna `categoria` guarda o BLOCO
// (ATACAR, DEFENDER, REFORCAR, PROTEGER) — não precisa de coluna nova, e a
// `alvo_chave` já separa os usos porque carrega o `alvo_tipo`.
$tipoAlvoQp = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quiz_pergunta' AND COLUMN_NAME = 'alvo_tipo'"
)->fetchColumn();
if ($tipoAlvoQp && !str_contains((string)$tipoAlvoQp, 'CRUZAMENTO')) {
    $pdo->exec("ALTER TABLE quiz_pergunta MODIFY COLUMN alvo_tipo
                ENUM('CASCATA','CENARIO','FATOR','CRUZAMENTO','LIVRE') NOT NULL DEFAULT 'CASCATA'");
    echo "migrate: quiz_pergunta.alvo_tipo agora aceita CRUZAMENTO (TOWS).\n";
}

// Reentrada do participante (padrão trazido do Quiz Copérdia): o aparelho volta
// como a MESMA pessoa, e o nome só devolve a identidade de quem está calado.
garantirColuna($pdo, 'coleta_participante', 'dispositivo',
    'ALTER TABLE coleta_participante ADD COLUMN dispositivo VARCHAR(80) NULL AFTER nome');
garantirColuna($pdo, 'coleta_participante', 'visto_em',
    'ALTER TABLE coleta_participante ADD COLUMN visto_em DATETIME NULL AFTER dispositivo');
garantirIndice($pdo, 'coleta_participante', 'idx_part_disp',
    'ALTER TABLE coleta_participante ADD INDEX idx_part_disp (rodada_id, dispositivo)');
foreach (['horizonte_id', 'driver_id'] as $colunaCelula) {
    $obrigatoria = $pdo->query(
        "SELECT IS_NULLABLE FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quiz_pergunta'
           AND COLUMN_NAME = '{$colunaCelula}'"
    )->fetchColumn();
    if ($obrigatoria === 'NO') {
        $pdo->exec("ALTER TABLE quiz_pergunta MODIFY COLUMN {$colunaCelula} INT NULL");
        echo "migrate: quiz_pergunta.{$colunaCelula} agora é opcional (alvo fora da cascata).\n";
    }
}
// A unicidade passa a ser do ALVO INTEIRO: colunas nulas por tipo não formam
// UNIQUE (NULL nunca colide com NULL), então a chave é uma coluna gerada que
// junta todas elas. A antiga (uk_pergunta_celula, sobre eixo_chave) sai junto
// com a coluna que só ela usava.
garantirColuna($pdo, 'quiz_pergunta', 'alvo_chave',
    "ALTER TABLE quiz_pergunta ADD COLUMN alvo_chave VARCHAR(160)
     AS (CONCAT_WS('|', alvo_tipo, COALESCE(horizonte_id, 0), COALESCE(driver_id, 0),
         COALESCE(eixo_id, 0), COALESCE(ano, 0), COALESCE(etapa, ''), COALESCE(categoria, ''),
         IF(alvo_tipo = 'LIVRE', MD5(COALESCE(enunciado, '')), ''))) STORED");
garantirIndice($pdo, 'quiz_pergunta', 'uk_pergunta_alvo',
    'ALTER TABLE quiz_pergunta ADD UNIQUE KEY uk_pergunta_alvo (rodada_id, alvo_chave)');
garantirIndice($pdo, 'quiz_pergunta', 'idx_qp_ativa',
    'ALTER TABLE quiz_pergunta ADD KEY idx_qp_ativa (rodada_id, situacao)');
$temChaveVelha = $pdo->query(
    "SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quiz_pergunta'
       AND INDEX_NAME = 'uk_pergunta_celula'"
)->fetchColumn();
if ((int)$temChaveVelha > 0) {
    // O índice sai ANTES da coluna gerada: eixo_chave só existe para ele.
    $pdo->exec('ALTER TABLE quiz_pergunta DROP INDEX uk_pergunta_celula');
    echo "migrate: uk_pergunta_celula substituída por uk_pergunta_alvo.\n";
}
// idx_cp_ativa e idx_qp_ativa são o MESMO índice com nomes de épocas
// diferentes: sem soltar o velho, a instalação existente carrega os dois e
// paga escrita dobrada — e diverge da nova, que só tem um.
$temIndiceVelho = $pdo->query(
    "SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quiz_pergunta'
       AND INDEX_NAME = 'idx_cp_ativa'"
)->fetchColumn();
if ((int)$temIndiceVelho > 0) {
    $pdo->exec('ALTER TABLE quiz_pergunta DROP INDEX idx_cp_ativa');
    echo "migrate: idx_cp_ativa removido (idx_qp_ativa é o mesmo índice).\n";
}
$temEixoChave = $pdo->query(
    "SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quiz_pergunta'
       AND COLUMN_NAME = 'eixo_chave'"
)->fetchColumn();
if ((int)$temEixoChave > 0) {
    $pdo->exec('ALTER TABLE quiz_pergunta DROP COLUMN eixo_chave');
    echo "migrate: quiz_pergunta.eixo_chave removida (a chave agora é do alvo inteiro).\n";
}

// A MARCA de isolamento entre os ritos passa a ser explícita. Ela era
// `tipo_resposta IS NULL`, o que só funcionava enquanto TODA resposta de quiz
// tinha lado: alvo sem lado (PESTEL, Porter, SWOT) responde com tipo_resposta
// nulo e a sugestão vazaria para a fila de triagem da Coleta.
garantirColuna($pdo, 'coleta_item', 'origem',
    "ALTER TABLE coleta_item ADD COLUMN origem ENUM('TEMPESTADE','QUIZ')
     NOT NULL DEFAULT 'TEMPESTADE'");
// Backfill idempotente: item com lado declarado é, por definição, do quiz.
$pdo->exec("UPDATE coleta_item SET origem = 'QUIZ'
            WHERE tipo_resposta IS NOT NULL AND origem = 'TEMPESTADE'");
// O lado ganha os valores do cenário (o alvo CENARIO tem dois, como a cascata)
$tipoResposta = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coleta_item' AND COLUMN_NAME = 'tipo_resposta'"
)->fetchColumn();
// O passo do ENUM ficou pelo histórico, mas só roda sobre um ENUM: no esquema
// novo a coluna já nasce VARCHAR (abaixo), e `str_contains` sozinho a mandaria
// DE VOLTA para o ENUM a cada deploy.
if ($tipoResposta && stripos((string)$tipoResposta, 'enum') === 0
    && !str_contains((string)$tipoResposta, 'SITUACAO_ATUAL')) {
    $pdo->exec("ALTER TABLE coleta_item MODIFY COLUMN tipo_resposta
                ENUM('ESCOLHA','RENUNCIA','SITUACAO_ATUAL','TENDENCIA') NULL");
    echo "migrate: coleta_item.tipo_resposta agora aceita os lados do cenário.\n";
    $tipoResposta = 'enum(atualizado)';
}
// O lado deixa de ser um ENUM: com o 🎤 da ETAPA INTEIRA (2026-09-03) o
// celular escolhe a CATEGORIA do PESTEL/Porter/SWOT, e ela viaja na mesma
// coluna — a lista branca é derivada da pergunta (`Quiz::ladosDe`), como o
// CLAUDE.md sempre prometeu, e um ENUM que precisasse crescer a cada análise
// nova era justamente o "ENUM fixo" que a regra proíbe. VARCHAR(40) é a
// largura de `quiz_pergunta.categoria`, de onde os valores vêm.
if ($tipoResposta && stripos((string)$tipoResposta, 'enum') === 0) {
    $pdo->exec('ALTER TABLE coleta_item MODIFY COLUMN tipo_resposta VARCHAR(40) NULL');
    echo "migrate: coleta_item.tipo_resposta vira VARCHAR(40) (lado ou categoria, derivados da pergunta).\n";
}

// Questionário prévio da tempestade (2026-09-03): a rodada ganha um prazo, e
// fecha sozinha ao passar dele (`Quiz::fecharVencidas`). As perguntas do
// questionário não pedem coluna: são linhas de `quiz_pergunta` com alvo LIVRE
// e `ordem`, na mesma rodada — a ideia já apontava para a pergunta.
garantirColuna($pdo, 'coleta_rodada', 'prazo',
    'ALTER TABLE coleta_rodada ADD COLUMN prazo DATETIME NULL AFTER max_votos');

// O modo CASCATA vira QUIZ: a sessão não é mais de uma análise só. Três passos
// porque um ENUM não troca de valor em uso — o novo entra, as linhas migram, o
// velho sai.
$modoRodada = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coleta_rodada' AND COLUMN_NAME = 'modo'"
)->fetchColumn();
if ($modoRodada && str_contains((string)$modoRodada, "'CASCATA'")) {
    if (!str_contains((string)$modoRodada, "'QUIZ'")) {
        $pdo->exec("ALTER TABLE coleta_rodada MODIFY COLUMN modo
                    ENUM('TEMPESTADE','CASCATA','QUIZ') NOT NULL DEFAULT 'TEMPESTADE'");
    }
    $pdo->exec("UPDATE coleta_rodada SET modo = 'QUIZ' WHERE modo = 'CASCATA'");
    $pdo->exec("ALTER TABLE coleta_rodada MODIFY COLUMN modo
                ENUM('TEMPESTADE','QUIZ') NOT NULL DEFAULT 'TEMPESTADE'");
    echo "migrate: coleta_rodada.modo CASCATA virou QUIZ (a sala é do projeto).\n";
}

// O projeto pertence a um ano do planejamento; o horizonte deriva do ano.
// Backfill: o horizonte escolhido explicitamente vence a data de início, e o
// último recurso é o primeiro ano de execução (ano_base é o ano de elaboração,
// que nenhum horizonte contempla)
garantirColuna($pdo, 'projeto', 'ano',
    'ALTER TABLE projeto ADD COLUMN ano SMALLINT NULL AFTER tipo');
$pdo->exec(
    'UPDATE projeto p
     JOIN planejamento pl ON pl.id = p.planejamento_id
     JOIN ciclo c ON c.id = pl.ciclo_id
     LEFT JOIN horizonte h ON h.id = p.horizonte_id
     SET p.ano = COALESCE(h.ano_inicio, YEAR(p.data_inicio), c.ano_inicio)
     WHERE p.ano IS NULL'
);
garantirColuna($pdo, 'projeto', 'descricao',
    'ALTER TABLE projeto ADD COLUMN descricao TEXT NULL AFTER titulo');

// Esforço para tratar a ameaça, ao lado das notas G/U/T. Nulo nas avaliações
// anteriores à coluna: a matriz não inventa um esforço que ninguém estimou —
// o cartão mostra "—" e continua ordenado pelo score.
garantirColuna($pdo, 'gut', 'esforco',
    "ALTER TABLE gut ADD COLUMN esforco ENUM('PEQUENO','MEDIO','GRANDE') NULL AFTER score");
// Reparo dos backfills antigos (idempotente): ano desalinhado do horizonte
// escolhido volta para o primeiro ano dele; projeto sem horizonte com ano
// anterior à execução vai para o primeiro ano de execução do ciclo
$pdo->exec(
    'UPDATE projeto p
     JOIN horizonte h ON h.id = p.horizonte_id
     SET p.ano = h.ano_inicio
     WHERE p.ano NOT BETWEEN h.ano_inicio AND h.ano_fim'
);
$pdo->exec(
    'UPDATE projeto p
     JOIN planejamento pl ON pl.id = p.planejamento_id
     JOIN ciclo c ON c.id = pl.ciclo_id
     SET p.ano = c.ano_inicio
     WHERE p.horizonte_id IS NULL AND (p.ano IS NULL OR p.ano < c.ano_inicio)'
);

// Ações recorrentes (semanal/mensal) e vínculo do responsável com o usuário,
// para o disparo dos avisos por e-mail
garantirColuna($pdo, 'desdobramento', 'quem_usuario_id',
    'ALTER TABLE desdobramento ADD COLUMN quem_usuario_id INT NULL AFTER quem');
garantirColuna($pdo, 'desdobramento', 'recorrencia',
    "ALTER TABLE desdobramento ADD COLUMN recorrencia
     ENUM('NENHUMA','SEMANAL','MENSAL') NOT NULL DEFAULT 'NENHUMA' AFTER quem_usuario_id");
garantirColuna($pdo, 'desdobramento', 'recorrencia_dia',
    'ALTER TABLE desdobramento ADD COLUMN recorrencia_dia TINYINT NULL AFTER recorrencia');
garantirColuna($pdo, 'desdobramento', 'recorrencia_ate',
    'ALTER TABLE desdobramento ADD COLUMN recorrencia_ate DATE NULL AFTER recorrencia_dia');
// Repetição mensal em vários dias do mês (CSV, ex.: "5,20"). `recorrencia_dia`
// segue gravado com o primeiro dia: é o fallback das ações criadas antes daqui.
// Fica AQUI, e não lá em cima, porque o `AFTER recorrencia_dia` exige a coluna
// que as duas linhas acima acabam de garantir — numa base anterior à
// recorrência, o ALTER morria com "Unknown column" e derrubava o deploy.
garantirColuna($pdo, 'desdobramento', 'recorrencia_dias',
    'ALTER TABLE desdobramento ADD COLUMN recorrencia_dias VARCHAR(100) NULL AFTER recorrencia_dia');
// Casa o nome digitado em "Quem?" com o usuário cadastrado de mesmo nome
$pdo->exec(
    'UPDATE desdobramento d
     JOIN usuario u ON u.ativo = 1 AND u.nome = d.quem
     SET d.quem_usuario_id = u.id
     WHERE d.quem_usuario_id IS NULL AND d.quem IS NOT NULL AND d.quem <> \'\''
);

// Ações criadas antes das iniciativas são agrupadas numa frente padrão.
// O NOT EXISTS evita criar uma SEGUNDA "Ações do projeto" num deploy posterior,
// caso apareça outra ação sem iniciativa (o UPDATE seguinte apontaria para a
// primeira e a segunda ficaria vazia na tela).
$pdo->exec(
    "INSERT INTO iniciativa (projeto_id, titulo, ordem)
     SELECT DISTINCT d.projeto_id, 'Ações do projeto', 0
     FROM desdobramento d
     WHERE d.iniciativa_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM (SELECT projeto_id, titulo FROM iniciativa) i2
                       WHERE i2.projeto_id = d.projeto_id AND i2.titulo = 'Ações do projeto')"
);
$pdo->exec(
    "UPDATE desdobramento d
     JOIN iniciativa i ON i.projeto_id = d.projeto_id AND i.titulo = 'Ações do projeto'
     SET d.iniciativa_id = i.id
     WHERE d.iniciativa_id IS NULL"
);
// Análises antigas sem ano pertencem ao ano-base do ciclo
$pdo->exec(
    'UPDATE cenario_item ci
     JOIN planejamento p ON p.id = ci.planejamento_id
     JOIN ciclo c ON c.id = p.ciclo_id
     SET ci.ano = c.ano_base WHERE ci.ano IS NULL'
);
$pdo->exec(
    'UPDATE fator f
     JOIN planejamento p ON p.id = f.planejamento_id
     JOIN ciclo c ON c.id = p.ciclo_id
     SET f.ano = c.ano_base WHERE f.ano IS NULL'
);
// Ideias travadas: ACEITO sem destino nenhum. Sobra de quando excluir o fator
// (ou o item de cenário) soltava o vínculo mas mantinha a ideia como tratada —
// ela ficava sem análise e recusava novo encaminhamento com "já foi tratada
// por outra pessoa". Volta para a fila, como faz o "Desmarcar".
$pdo->exec(
    "UPDATE coleta_item
        SET situacao = 'SELECIONADO', triado_por = NULL, triado_em = NULL
      WHERE situacao = 'ACEITO' AND destino_tipo IS NULL AND destino_id IS NULL"
);

executarArquivoSql($pdo, __DIR__ . '/seeds.sql');

// ---- Negócios oficiais: aplica a lista da fonte a quem já tem cadastro ----
// O seeds.sql só age com a tabela vazia, então uma revisão da fonte (a de
// 03/08/2026 acrescentou 3, 5 e 17 e trocou os rótulos longos pelos curtos)
// nunca chegaria a uma instalação em uso — dependeria de alguém lembrar de
// clicar em "Sincronizar" no Cadastro de Negócios.
//
// A lista vem por reflexão de QlikSync::NEGOCIOS_FONTE (a fonte da verdade),
// para o migrate não virar uma terceira cópia dos códigos que envelhece à
// parte. O arquivo só declara a classe: incluí-lo não executa nada nem exige
// o autoload da aplicação.
require_once __DIR__ . '/../app/Services/QlikSync.php';
$oficiais = (new ReflectionClass(App\Services\QlikSync::class))->getConstant('NEGOCIOS_FONTE');
$renomeados = 0;
$novos = 0;
foreach ($oficiais as $cod => $nome) {
    $cod = (string)$cod;
    // Renomeia pelo CÓDIGO, que é a identidade do negócio no ERP. Só linha da
    // sincronização: cadastro manual nunca é sobrescrito.
    $atual = $pdo->prepare("SELECT id, nome FROM negocio WHERE cod_negocio = ? AND origem = 'QLIK'");
    $atual->execute([$cod]);
    $linha = $atual->fetch(PDO::FETCH_ASSOC);

    // O nome oficial já pertencer a OUTRA linha impediria distinguir as duas no
    // seletor — nesse caso o rename fica para a sincronização resolver, que
    // sabe contar o conflito.
    $dono = $pdo->prepare('SELECT id FROM negocio WHERE nome = ? AND id <> ?');
    $dono->execute([$nome, (int)($linha['id'] ?? 0)]);
    $nomeOcupado = (bool)$dono->fetchColumn();

    if ($linha) {
        if ($linha['nome'] !== $nome && !$nomeOcupado) {
            $pdo->prepare('UPDATE negocio SET nome = ? WHERE id = ?')
                ->execute([$nome, (int)$linha['id']]);
            $renomeados++;
        }
        continue;
    }
    // Código que ainda não existe entra como QLIK. Sem código nem nome livres
    // não há inserção: duplicar qualquer um dos dois é pior que faltar a linha,
    // e a tela de sincronização mostra o conflito.
    $ocupa = $pdo->prepare('SELECT id FROM negocio WHERE cod_negocio = ?');
    $ocupa->execute([$cod]);
    if ($ocupa->fetchColumn() || $nomeOcupado) {
        continue;
    }
    $pdo->prepare("INSERT INTO negocio (cod_negocio, nome, origem) VALUES (?, ?, 'QLIK')")
        ->execute([$cod, $nome]);
    $novos++;
}
if ($renomeados || $novos) {
    echo "migrate: negócios oficiais — {$renomeados} renomeado(s), {$novos} novo(s).\n";
}

// ---- Negócio que SAIU da lista oficial sai das seleções ----
// O passo acima só acrescenta e renomeia; sem este, retirar um código da fonte
// não teria efeito nenhum numa instalação em uso — e desativar pela tela também
// não resolveria, porque o cadastro voltaria no deploy seguinte. O caso real é
// o 3 (FRUTICULTURA), tirado a pedido do cliente em 05/11/2026 depois de ter
// entrado na revisão de 03/08/2026.
//
// É a MESMA regra da sincronização (`QlikSync::sincronizarNegocios`): linha de
// carga QLIK que nenhum código da fonte reconhece é desativada, nunca apagada
// aqui. Desativar tira do seletor, do Painel e dos relatórios e **preserva
// tudo** o que estiver pendurado nela; quem apaga de verdade é a faxina logo
// abaixo, e só quando não há nada a perder. Cadastro MANUAL (`origem` diferente
// de QLIK) nunca é tocado: ele não vem da fonte e não é dela que depende.
$saiuDaFonte = $pdo->prepare(
    "UPDATE negocio SET ativo = 0
      WHERE origem = 'QLIK' AND ativo = 1
        AND cod_negocio NOT IN (" . implode(',', array_fill(0, count($oficiais), '?')) . ')'
);
$saiuDaFonte->execute(array_map('strval', array_keys($oficiais)));
if ($saiuDaFonte->rowCount()) {
    echo 'migrate: ' . $saiuDaFonte->rowCount() . " negócio(s) fora da lista oficial desativado(s).\n";
}

// ---- Faxina dos negócios inativos que não representam nada ----
// Sobra de carga antiga: linha com o nome longo de antes da revisão (ex.: "99 —
// NEGOCIO UTM" ao lado do "7 — UTM" oficial) que ficou desativada ocupando
// espaço no Cadastro. Some no deploy, sem ninguém precisar clicar.
//
// Três guardas, e nenhuma delas é decorativa:
// - fora da lista oficial: apagar quem está nela seria trabalho perdido, porque
//   o passo acima recria a linha na mesma execução;
// - sem planejamento: a FK é RESTRICT e o DELETE morreria — e junto iria todo o
//   diagnóstico daquele negócio, que é exatamente o que ninguém quer perder;
// - sem vínculo de usuário: `usuario_negocio` cai por CASCADE, então uma linha
//   que ainda é escopo de alguém sai só pela tela, com confirmação.
$sobras = $pdo->query(
    "SELECT n.id, n.cod_negocio, n.nome FROM negocio n
      WHERE n.ativo = 0
        AND NOT EXISTS (SELECT 1 FROM planejamento p WHERE p.negocio_id = n.id)
        AND NOT EXISTS (SELECT 1 FROM usuario_negocio un WHERE un.negocio_id = n.id)"
)->fetchAll(PDO::FETCH_ASSOC);
$apagados = 0;
foreach ($sobras as $s) {
    if (array_key_exists((string)$s['cod_negocio'], $oficiais)) {
        continue;
    }
    $pdo->prepare('DELETE FROM negocio WHERE id = ?')->execute([(int)$s['id']]);
    echo "migrate: negócio inativo removido — {$s['cod_negocio']} — {$s['nome']}.\n";
    $apagados++;
}
if ($apagados) {
    echo "migrate: {$apagados} negócio(s) inativo(s) removido(s) do cadastro.\n";
}

// ---- Projeção por filial (fatia 3): `filial_id` nas tabelas da proposta ----
// As duas tabelas nasceram ontem sem filial, e a chave única delas precisa
// passar a incluí-la — senão a proposta da filial A sobrescreveria a da B na
// mesma conta. Trocar chave única é DROP + ADD, e por isso a coluna é o
// gatilho: só quando ela acabou de ser criada a chave velha ainda existe.
// A ORDEM importa, e custou um erro 1553: a chave única velha é a que serve à
// chave estrangeira de `projecao_id`, e o MySQL não deixa derrubá-la enquanto
// não houver outra que comece pela mesma coluna. Cria-se a nova primeiro.
garantirColuna($pdo, 'projecao_valor', 'filial_id',
    'ALTER TABLE projecao_valor ADD COLUMN filial_id INT NOT NULL DEFAULT 0 AFTER projecao_id');
if (!indiceExiste($pdo, 'projecao_valor', 'uk_projecao_valor_filial')) {
    $pdo->exec('ALTER TABLE projecao_valor
                ADD UNIQUE KEY uk_projecao_valor_filial (projecao_id, filial_id, conta_id)');
    if (indiceExiste($pdo, 'projecao_valor', 'uk_projecao_valor')) {
        $pdo->exec('ALTER TABLE projecao_valor DROP INDEX uk_projecao_valor');
    }
    echo "migrate: projecao_valor passou a ter filial_id na chave única.\n";
}
garantirColuna($pdo, 'projecao_premissa', 'filial_id',
    'ALTER TABLE projecao_premissa ADD COLUMN filial_id INT NOT NULL DEFAULT 0 AFTER projecao_id');
garantirIndice($pdo, 'projecao_premissa', 'idx_pp_projecao',
    'ALTER TABLE projecao_premissa ADD KEY idx_pp_projecao (projecao_id)');
if (!indiceTemColuna($pdo, 'projecao_premissa', 'PRIMARY', 'filial_id')) {
    $pdo->exec('ALTER TABLE projecao_premissa DROP PRIMARY KEY');
    $pdo->exec('ALTER TABLE projecao_premissa ADD PRIMARY KEY (projecao_id, filial_id, chave)');
    echo "migrate: projecao_premissa passou a ter filial_id na chave primária.\n";
}

// ── Premissas por NEGÓCIO e por ANO ─────────────────────────────────────────
// Pedido do cliente, 2026-11-17: "IPCA, PIB e percentual de crescimento
// desejado devem ser por negócio e por ano". Elas moravam penduradas na
// projeção (a proposta de UM ano) e passaram a ter tabela própria,
// `negocio_premissa`, criada pelo schema.sql. Aqui se COPIA o que o cliente já
// tinha digitado — sem isso o IPCA e o PIB que ele lançou sumiriam da tela no
// deploy, como se nunca tivessem sido gravados.
//
// UMA VEZ SÓ, por marca em `carga_conteudo`, e não "sempre, com INSERT IGNORE":
// o IGNORE não sobrescreve, mas RESSUSCITA — uma premissa que alguém apagou na
// tabela nova voltaria da antiga no deploy seguinte, e ninguém entenderia por
// quê. A tabela antiga fica como está, inerte (ver o comentário dela no schema).
require_once __DIR__ . '/../app/Services/CargaConteudo.php';
require_once __DIR__ . '/../app/Services/Projecao.php';
$chavePremissas = 'premissas_por_negocio_e_ano_2026_11_17';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $chavePremissas)) {
    $copiadas = App\Services\Projecao::migrarPremissasParaNegocio($pdo);
    App\Services\CargaConteudo::marcar($pdo, $chavePremissas, "{$copiadas} premissa(s) copiada(s)");
    echo "migrate: {$copiadas} premissa(s) de IPCA/PIB/crescimento passaram a ser por negócio e ano.\n";
}

// ---- Três casas decimais nos valores dos indicadores (pedido do cliente, 2026-11-19) ----
// "Quando o indicador for em percentual, preciso lançar até três casas após a
// vírgula." A coluna nasceu DECIMAL(15,2) e cortava a terceira casa calada; o
// `CREATE TABLE IF NOT EXISTS` não altera tabela existente, então muda aqui.
$escala = $pdo->query("SELECT NUMERIC_SCALE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'indicador_valor' AND COLUMN_NAME = 'valor'")->fetchColumn();
if ($escala !== false && (int)$escala < 3) {
    $pdo->exec('ALTER TABLE indicador_valor MODIFY valor DECIMAL(18,3) NOT NULL');
    echo "migrate: indicador_valor.valor passou a ter três casas decimais.\n";
}

// ---- Carga da DRE gerencial (Projeção de Resultados) ----
// Número, não texto: aqui a carga SOBRESCREVE (`ON DUPLICATE KEY UPDATE`), ao
// contrário das cargas de conteúdo abaixo, que nunca repõem o que alguém
// editou. A marca em `carga_conteudo` serve só para não repetir o trabalho a
// cada deploy; cada fechamento novo chega com chave nova.
//
// É por aqui que o realizado entra em produção: o cliente pede a atualização,
// os números saem do Qlik e viram um arquivo `dre_*.php` no repositório. Não há
// extração automática nem tela de importação — decisão do cliente em 05/11/2026.
require_once __DIR__ . '/../app/Services/CargaConteudo.php';
require_once __DIR__ . '/../app/Services/CargaDre.php';
foreach ([
    'dre_2026_fechamento_09.php',
    // A DRE por FILIAL entra depois da do negócio, e não por acaso: a carga
    // confere que a soma das filiais bate com o negócio, e para isso o negócio
    // já precisa estar no banco — E NO MESMO CORTE (a filial é acumulada e a
    // carga recusa corte diferente do gravado). As cargas de setembro das
    // filiais saíram em 18/11/2026: todas as filiais estão no corte 10.
    'dre_2026_fechamento_10.php',
    'dre_filiais_pecuaria_2026_10.php',
    // A ESTRUTURA NOVA da DRE gerencial (2026-11-18): rateio corporativo dividido
    // em negócio e administrativo, "14 - Resultado do negócio", e Resultado
    // Líquido em 18. Regrava todas as linhas dos negócios; as filiais passam por
    // `migrarFiliaisParaEstruturaNova`, logo abaixo do laço.
    'dre_2026_fechamento_10_nova.php',
    // As filiais de TODOS os negócios no corte 10 (pedido do cliente, 2026-11-18:
    // "realizado de jan a out e nov a dez o planejado, para todas as filiais de
    // todos os negócios"). Extraídas na estrutura do app DRE - Gerencial; a carga
    // confere contra o negócio traduzido e converte para a estrutura nova.
    'dre_filiais_leite_2026_10.php',
    'dre_filiais_combustiveis_2026_10.php',
    'dre_filiais_resf_leite_2026_10.php',
    'dre_filiais_utm_2026_10.php',
    'dre_filiais_usina_2026_10.php',
    'dre_filiais_supermercados_2026_10.php',
    'dre_filiais_ubs_2026_10.php',
    'dre_filiais_racoes_2026_10.php',
    'dre_filiais_cereais_2026_10.php',
    'dre_filiais_agropecuarias_2026_10.php',
    // RECARGA de outubro (2026-11-25): o Qlik reprocessou o mês e passou
    // lançamentos de um negócio para outro dentro da mesma filial. Depois das
    // filiais, de propósito: elas conferem a soma contra o negócio de 18/11, e as
    // trocas delas vêm no acerto, abaixo do nível 3.
    'dre_2026_fechamento_10_r2.php',
] as $arquivo) {
    $dre = require __DIR__ . '/' . $arquivo;
    if (App\Services\CargaConteudo::jaAplicada($pdo, $dre['chave'])) {
        continue;
    }
    if (isset($dre['filiais'])) {
        $r = App\Services\CargaDre::aplicarFiliais($pdo, $dre);
        App\Services\CargaConteudo::marcar(
            $pdo,
            $dre['chave'],
            "DRE por filial {$dre['ano']}: {$r['filiais']} filial(is), {$r['valores']} valor(es)"
        );
        echo "migrate: carga de filiais {$dre['chave']} — {$r['filiais']} filial(is), "
            . "{$r['valores']} valor(es).\n";
        continue;
    }
    $r = App\Services\CargaDre::aplicar($pdo, $dre);
    App\Services\CargaConteudo::marcar(
        $pdo,
        $dre['chave'],
        "DRE {$dre['ano']}: {$r['negocios']} negócio(s), {$r['valores']} valor(es)"
    );
    echo "migrate: carga de DRE {$dre['chave']} — {$r['negocios']} negócio(s), "
        . "{$r['contas']} conta(s), {$r['valores']} valor(es).\n";
    if ($r['ignorados']) {
        echo 'migrate: negócio(s) fora do cadastro ignorado(s) na carga de DRE: '
            . implode(', ', $r['ignorados']) . ".\n";
    }
}

// ---- DRE das filiais na estrutura nova (2026-11-18) ----
// Idempotente: só converte filial sem a linha 16.1 cujo negócio já tem 16.1.
foreach ([2026] as $anoDre) {
    $n = App\Services\CargaDre::migrarFiliaisParaEstruturaNova($pdo, $anoDre);
    if ($n) {
        echo "migrate: DRE de {$n} filial(is) de {$anoDre} levada à estrutura nova (rateio dividido na proporção do negócio).\n";
    }
}

// ---- Nível 3 da DRE: a conta reduzida (pedido do cliente, 2026-11-21) ----
// Depois das filiais e da estrutura nova: a carga confere filial a filial e
// corrige a divisão do rateio corporativo (14.3 × 16.1) que a conversão acima fez
// por aproximação. Sobrescreve, como a DRE; a marca só evita repetir a cada deploy.
require_once __DIR__ . '/../app/Services/CargaNivel3.php';
foreach ([
    'dre_nivel3_2026_10.php',
    // 2025 no mesmo período, para os questionamentos 2025 × 2026 (2026-11-23).
    'dre_nivel3_2025_10.php',
] as $arquivo) {
    $n3 = require __DIR__ . '/' . $arquivo;
    if (App\Services\CargaConteudo::jaAplicada($pdo, $n3['chave'])) {
        continue;
    }
    $r = App\Services\CargaNivel3::aplicar($pdo, $n3);
    App\Services\CargaConteudo::marcar(
        $pdo,
        $n3['chave'],
        "DRE nível 3 {$n3['ano']}: {$r['contas']} conta(s) reduzida(s), {$r['negocios']} negócio(s), "
        . "{$r['filiais']} filial(is), {$r['valores']} valor(es)"
    );
    echo "migrate: carga do nível 3 {$n3['chave']} — {$r['contas']} conta(s) reduzida(s), {$r['negocios']} negócio(s), "
        . "{$r['filiais']} filial(is), {$r['valores']} valor(es); rateio corporativo corrigido em "
        . "{$r['rateios_corrigidos']} filial(is).\n";
    if ($r['ignorados']) {
        echo 'migrate: negócio(s) fora do cadastro ignorado(s) na carga do nível 3: ' . implode(', ', $r['ignorados']) . ".\n";
    }
    if ($r['filiais_ignoradas']) {
        echo 'migrate: filial(is) de ' . $n3['ano'] . ' fora do cadastro de hoje (ficam só no total do negócio): '
            . implode(', ', $r['filiais_ignoradas']) . ".\n";
    }
}

// ---- Quadro de colaboradores por negócio (pedido do cliente, 2026-11-18) ----
// Mesma natureza da DRE — número de fora, carga pedida no chat, sobrescreve —,
// com a marca por chave só para não repetir o trabalho a cada deploy.
require_once __DIR__ . '/../app/Services/CargaPessoas.php';
foreach ([
    'pessoas_2026_11.php',
    // Atualizada (o Qlik foi recarregado) e com o quadro por FILIAL (2026-11-23).
    'pessoas_2026_11_23.php',
] as $arquivo) {
    $p = require __DIR__ . '/' . $arquivo;
    if (App\Services\CargaConteudo::jaAplicada($pdo, $p['chave'])) {
        continue;
    }
    $r = App\Services\CargaPessoas::aplicar($pdo, $p);
    App\Services\CargaConteudo::marcar(
        $pdo,
        $p['chave'],
        "Quadro de colaboradores {$p['ano']}: {$r['negocios']} negócio(s), {$r['valores']} valor(es), "
        . "{$r['filiais']} filial(is)"
    );
    echo "migrate: carga de pessoas {$p['chave']} — {$r['negocios']} negócio(s), {$r['valores']} valor(es), "
        . "{$r['filiais']} filial(is).\n";
    if ($r['ignorados']) {
        echo 'migrate: negócio(s) fora do cadastro ignorado(s) na carga de pessoas: '
            . implode(', ', $r['ignorados']) . ".\n";
    }
    if ($r['filiais_ignoradas']) {
        echo 'migrate: filial(is) sem cadastro ignorada(s) na carga de pessoas (sem DRE de filial, sem o que planejar): '
            . implode(', ', $r['filiais_ignoradas']) . ".\n";
    }
}

// ---- Acerto da DRE por filial (recarga de outubro, 2026-11-25) ----
// Depois do nível 3, que corrige a divisão 14.3 × 16.1 das filiais: o acerto
// soma as trocas de negócio dentro da filial e confere a soma com o negócio.
$acerto = require __DIR__ . '/dre_filiais_acerto_2026_10.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $acerto['chave'])) {
    $r = App\Services\CargaDre::aplicarAcertosFiliais($pdo, $acerto);
    App\Services\CargaConteudo::marcar($pdo, $acerto['chave'], "Acerto de filiais: {$r['acertos']} troca(s) em {$r['negocios']} negócio(s)");
    echo "migrate: acerto de filiais {$acerto['chave']} — {$r['acertos']} troca(s) em {$r['negocios']} negócio(s).\n";
}

// ---- Folha por negócio, para a despesa de pessoal da diretriz (2026-11-18) ----
require_once __DIR__ . '/../app/Services/CargaFolha.php';
foreach ([
    'folha_2026_10.php',
] as $arquivo) {
    $f = require __DIR__ . '/' . $arquivo;
    if (App\Services\CargaConteudo::jaAplicada($pdo, $f['chave'])) {
        continue;
    }
    $r = App\Services\CargaFolha::aplicar($pdo, $f);
    App\Services\CargaConteudo::marcar($pdo, $f['chave'], "Folha {$f['ano']} até o mês {$f['mes_ate']}: {$r['negocios']} negócio(s)");
    echo "migrate: carga de folha {$f['chave']} — {$r['negocios']} negócio(s).\n";
    if ($r['ignorados']) {
        echo 'migrate: negócio(s) fora do cadastro ignorado(s) na carga de folha: ' . implode(', ', $r['ignorados']) . ".\n";
    }
}

// ---- Depreciação do ano da proposta, por negócio, filial e mês (2026-11-23) ----
require_once __DIR__ . '/../app/Services/CargaDepreciacao.php';
foreach ([
    'depreciacao_2027.php',
] as $arquivo) {
    $d = require __DIR__ . '/' . $arquivo;
    if (App\Services\CargaConteudo::jaAplicada($pdo, $d['chave'])) {
        continue;
    }
    $r = App\Services\CargaDepreciacao::aplicar($pdo, $d);
    App\Services\CargaConteudo::marcar($pdo, $d['chave'],
        "Depreciação {$d['ano']}: {$r['negocios']} negócio(s), {$r['filiais']} filial(is)");
    echo "migrate: carga de depreciação {$d['chave']} — {$r['negocios']} negócio(s), {$r['filiais']} filial(is).\n";
    foreach ($r['negocios_ignorados'] as $cod => $v) {
        echo "migrate: depreciação do negócio {$cod} fora do cadastro ignorada (R$ " . number_format($v, 2, ',', '.') . ").\n";
    }
    foreach ($r['filiais_so_no_negocio'] as $k => $v) {
        echo "migrate: depreciação da filial {$k} fora do cadastro do negócio — só no total do negócio (R$ " . number_format($v, 2, ',', '.') . ").\n";
    }
}

// ---- Apoio ao desafio: tributos sobre vendas e itens não recorrentes (2026-11-18) ----
require_once __DIR__ . '/../app/Core/Database.php';
require_once __DIR__ . '/../app/Services/Oportunidades.php';
require_once __DIR__ . '/../app/Services/CargaApoio.php';
foreach ([
    ['tributos_2026_10.php', 'tributos', 'tributos'],
    ['nao_recorrentes_2026_10.php', 'naoRecorrentes', 'itens não recorrentes'],
    ['nao_recorrentes_mensal_2026_10.php', 'naoRecorrentesMensal', 'itens não recorrentes mês a mês'],
] as [$arquivo, $metodo, $nome]) {
    $a = require __DIR__ . '/' . $arquivo;
    if (App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
        continue;
    }
    $r = App\Services\CargaApoio::$metodo($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Carga de {$nome} {$a['ano']} até o mês {$a['mes_ate']}: {$r['negocios']} negócio(s)");
    echo "migrate: carga de {$nome} {$a['chave']} — {$r['negocios']} negócio(s).\n";
    if ($r['ignorados']) {
        echo "migrate: negócio(s) fora do cadastro ignorado(s) na carga de {$nome}: " . implode(', ', $r['ignorados']) . ".\n";
    }
}

// ---- Oportunidades em 12 meses: nov do ano anterior a out do atual (2026-11-23) ----
// Os meses que faltam (itens não recorrentes de nov/24 a dez/25; DRE de nov–dez/25
// nas linhas dos eventos, negócio e filial) e o nível 3 nas duas janelas de 12 meses.
// Depois das cargas das filiais (referenciam o cadastro) e do nível 3 (catálogo).
$a = require __DIR__ . '/nao_recorrentes_mensal_2024_11_2025_12.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\CargaApoio::naoRecorrentesPeriodo($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Itens não recorrentes de {$a['meses'][0]} a " . end($a['meses']) . ": {$r['negocios']} negócio(s)");
    echo "migrate: itens não recorrentes {$a['chave']} — {$r['negocios']} negócio(s).\n";
}
$a = require __DIR__ . '/dre_eventos_2025_11_12.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\CargaApoio::eventosPeriodo($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "DRE dos eventos {$a['ano']} meses " . implode(',', $a['meses']) . ": {$r['linhas']} valor(es)");
    echo "migrate: DRE dos eventos {$a['chave']} — {$r['negocios']} negócio(s), {$r['filiais']} filial(is), {$r['linhas']} valor(es).\n";
    if ($r['filiais_ignoradas']) {
        echo 'migrate: filial(is) fora do cadastro de hoje ignorada(s) na DRE dos eventos: ' . implode(', ', $r['filiais_ignoradas']) . ".\n";
    }
}
// A DRE INTEIRA de nov–dez/25 (base de 12 meses da Projeção, 2026-11-23): depois da
// dos eventos, que regrava só as 8.x/9.x/11.x desses meses — esta regrava todas.
$a = require __DIR__ . '/dre_2025_11_12.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\CargaApoio::drePeriodo($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "DRE {$a['ano']} meses " . implode(',', $a['meses']) . ": {$r['linhas']} valor(es)");
    echo "migrate: DRE do período {$a['chave']} — {$r['negocios']} negócio(s), {$r['filiais']} filial(is), {$r['linhas']} valor(es).\n";
    if ($r['filiais_ignoradas']) {
        echo 'migrate: filial(is) fora do cadastro de hoje (ficam só no total do negócio): ' . implode(', ', $r['filiais_ignoradas']) . ".\n";
    }
}
// O considerado em REAIS de um apontamento (2026-11-30: "o usuário pode redefinir o percentual
// ou o valor absoluto"): nulo = valor apontado × %.
garantirColuna($pdo, 'desafio_apontamento', 'valor_considerado',
    'ALTER TABLE desafio_apontamento ADD COLUMN valor_considerado DECIMAL(18,2) NULL AFTER pct_considerar');
// Os PONTOS A VERIFICAR COM O NEGÓCIO (2026-11-30): a marca, quem confirmou e quando, e a carga
// que gravou a linha.
garantirColuna($pdo, 'desafio_apontamento', 'verificar',
    'ALTER TABLE desafio_apontamento ADD COLUMN verificar TINYINT(1) NOT NULL DEFAULT 0 AFTER valor_considerado');
garantirColuna($pdo, 'desafio_apontamento', 'verificado_em',
    'ALTER TABLE desafio_apontamento ADD COLUMN verificado_em DATETIME NULL AFTER verificar');
garantirColuna($pdo, 'desafio_apontamento', 'verificado_por',
    'ALTER TABLE desafio_apontamento ADD COLUMN verificado_por INT NULL AFTER verificado_em');
garantirColuna($pdo, 'desafio_apontamento', 'carga',
    'ALTER TABLE desafio_apontamento ADD COLUMN carga VARCHAR(40) NULL AFTER verificado_por');
// O HISTÓRICO MENSAL de 2024–2025 por negócio e linha (2026-11-29), só para os gráficos dos
// apontamentos do desafio e das oportunidades: tabela própria, que nenhum cálculo lê.
require_once __DIR__ . '/../app/Services/DesafioApontamento.php';
$a = require __DIR__ . '/dre_historico_2024_2025.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\DesafioApontamento::carregarHistorico($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Histórico mensal da DRE " . implode('–', $a['anos']) . ": {$r['valores']} valor(es)");
    echo "migrate: histórico mensal {$a['chave']} — {$r['negocios']} negócio(s), {$r['valores']} valor(es).\n";
    if ($r['ignorados']) {
        echo 'migrate: fora do cadastro no histórico: ' . implode(', ', $r['ignorados']) . ".\n";
    }
}
// Os APONTAMENTOS SUGERIDOS do desafio 2027 (o mapeamento das oportunidades, 2026-11-30): uma
// vez, depois das tabelas; apaga o desafio digitado antes pelos administradores (autorizado).
$a = require __DIR__ . '/desafio_apontamentos_2027.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\DesafioApontamento::carregarSugestoes($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Apontamentos sugeridos {$a['ano']}: {$r['gravados']} gravado(s), {$r['fora']} fora (Considerar)");
    echo "migrate: apontamentos sugeridos {$a['chave']} — {$r['gravados']} gravado(s), {$r['fora']} fora por \"Considerar\", {$r['altas']} subiram a Alta por \"Desconsiderar\", {$r['apagados_desafio']} desafio(s) digitado(s) apagado(s).\n";
    if ($r['ignorados']) {
        echo 'migrate: fora do cadastro nos apontamentos sugeridos: ' . implode(', ', $r['ignorados']) . ".\n";
    }
}
// Os PONTOS A VERIFICAR COM O NEGÓCIO (revisão da administração, 2026-11-30): uma vez, depois
// das sugestões (o texto do PPR delas muda aqui).
$a = require __DIR__ . '/desafio_pontos_verificar_2027.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\DesafioApontamento::carregarPontos($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Pontos a verificar {$a['ano']}: {$r['gravados']} gravado(s), {$r['ppr']} PPR");
    echo "migrate: pontos a verificar {$a['chave']} — {$r['gravados']} gravado(s), {$r['ppr']} sugestão(ões) do PPR com o texto da decisão.\n";
    if ($r['ignorados']) {
        echo 'migrate: fora do cadastro nos pontos a verificar: ' . implode(', ', $r['ignorados']) . ".\n";
    }
}
// Correção dos textos dos pontos da varredura (valores em dobro), só onde ninguém editou.
$a = require __DIR__ . '/desafio_pontos_verificar_2027_correcao.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $n = App\Services\DesafioApontamento::corrigirTextos($pdo, (int)$a['ano'], $a['carga'], $a['itens']);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Textos corrigidos: {$n}");
    echo "migrate: {$a['chave']} — {$n} texto(s) corrigido(s).\n";
}
// A ANÁLISE POR CONTA REDUZIDA (2026-11-30), depois das sugestões e dos pontos: opção A — as
// sugestões genéricas da linha cedem o considerado dos itens de reduzida.
$a = require __DIR__ . '/desafio_reduzidas_2027.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\DesafioApontamento::carregarReduzidas($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Reduzidas {$a['ano']}: {$r['gravados']} gravado(s), {$r['genericas']} genérica(s) cederam {$r['cedido']}");
    echo "migrate: {$a['chave']} — {$r['gravados']} gravado(s); {$r['genericas']} sugestão(ões) genérica(s) cederam " . number_format($r['cedido'], 2, ',', '.') . ".\n";
    if ($r['ignorados']) {
        echo 'migrate: fora do cadastro nas reduzidas: ' . implode(', ', $r['ignorados']) . ".\n";
    }
}
// MULTAS NÃO SE REPETEM (2026-11-30): depois das reduzidas — promove as de multa a 100% e inclui as
// que faltavam; as genéricas da linha cedem o aumento.
$a = require __DIR__ . '/desafio_multas_2027.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\DesafioApontamento::carregarMultas($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Multas {$a['ano']}: {$r['promovidas']} promovida(s), {$r['gravados']} nova(s), {$r['genericas']} genérica(s) cederam {$r['cedido']}");
    echo "migrate: {$a['chave']} — {$r['promovidas']} promovida(s) a 100%, {$r['gravados']} nova(s); {$r['genericas']} genérica(s) cederam " . number_format($r['cedido'], 2, ',', '.') . ".\n";
}
$a = require __DIR__ . '/dre_nivel3_12m_2026_10.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\CargaNivel3::aplicar12m($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Nível 3 em 12 meses: {$r['janelas']} janela(s), {$r['valores']} valor(es)");
    echo "migrate: nível 3 em 12 meses {$a['chave']} — {$r['janelas']} janela(s), {$r['valores']} valor(es).\n";
    if ($r['filiais_ignoradas']) {
        echo 'migrate: filial(is) fora do cadastro de hoje (ficam só no total do negócio): ' . implode(', ', $r['filiais_ignoradas']) . ".\n";
    }
}

// ---- DRE mensal das filiais nas linhas dos eventos pontuais (2026-11-18) ----
// Depois das cargas das filiais: a carga referencia filiais do cadastro.
$a = require __DIR__ . '/eventos_filiais_mensal_2026_10.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\CargaApoio::filiaisMensal($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "DRE mensal das filiais {$a['ano']} até o mês {$a['mes_ate']}: {$r['linhas']} linha(s)");
    echo "migrate: DRE mensal das filiais {$a['chave']} — {$r['negocios']} negócio(s), {$r['linhas']} linha(s).\n";
}

// ---- Estoque como oportunidade: perdas, acerto e parados (2026-11-18) ----
// Depois do cadastro das filiais: a carga resolve filial por código.
$a = require __DIR__ . '/estoque_oportunidade_2026_10.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\CargaApoio::estoque($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Estoque (perdas, acerto e parados) {$a['ano']} até o mês {$a['mes_ate']}: {$r['linhas']} série(s), {$r['parados']} filial(is) com parado");
    echo "migrate: estoque {$a['chave']} — {$r['negocios']} negócio(s), {$r['linhas']} série(s), {$r['parados']} parado(s).\n";
}

// ---- Lançamentos do quadro de oportunidades e juros recebidos (2026-11-18) ----
$a = require __DIR__ . '/lancamentos_2026_10.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\CargaApoio::lancamentos($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Lançamentos {$a['ano']} até o mês {$a['mes_ate']}: {$r['lancamentos']} lançamento(s), {$r['juros']} total(is) de juros");
    echo "migrate: lançamentos {$a['chave']} — {$r['lancamentos']} lançamento(s), {$r['juros']} total(is) de juros, {$r['ignorados']} de negócio fora do cadastro.\n";
}

// ---- Cenário de faturamento da Pecuária para 2027 (pedido do cliente, 2026-11-19) ----
// A planilha do negócio, cenário realista, convertida para o formato novo (sem a
// CBS) e lançada na Receita de Vendas da proposta. Uma vez só (chave): depois disso
// o número é do negócio, que pode relançar na tela.
$a = require __DIR__ . '/cenario_pecuaria_2027.php';
if (!App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\CargaApoio::cenario($pdo, $a);
    App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Cenário {$a['cenario']} do negócio {$r['negocio']} em {$a['ano']}: Receita de Vendas {$r['valor']}");
    echo "migrate: cenário {$a['chave']} — Receita de Vendas {$r['valor']} lançada.\n";
}

// ---- IPCA e PIB da diretriz gravados nas Agropecuárias (pedido do cliente, 2026-11-19) ----
// "Grave esses indicadores de IPCA e do PIB para o negócio agropecuário": os
// valores das Diretrizes para o Planejamento 2027 — IPCA 4,50% (Focus de
// 06/11/2026) e PIB agropecuário 1,50% (Focus) — passam a ser DIGITADOS do
// negócio em 2027, e não só sugeridos; com o valor igual ao da diretriz, a tela
// mantém o selo verde. Uma vez só (chave): depois disso o valor é do negócio.
if (!App\Services\CargaConteudo::jaAplicada($pdo, 'premissas_agro_2027_diretriz')) {
    $agro = $pdo->query("SELECT id FROM negocio WHERE cod_negocio = '8'")->fetchColumn();
    if ($agro) {
        $ins = $pdo->prepare('INSERT INTO negocio_premissa (negocio_id, ano, chave, percentual) VALUES (?, 2027, ?, ?)
            ON DUPLICATE KEY UPDATE percentual = VALUES(percentual)');
        foreach (['IPCA' => 4.5, 'PIB' => 1.5] as $chave => $v) {
            $ins->execute([(int)$agro, $chave, $v]);
        }
        App\Services\CargaConteudo::marcar($pdo, 'premissas_agro_2027_diretriz', 'Agropecuárias 2027: IPCA 4,5% e PIB 1,5% da diretriz');
        echo "migrate: Agropecuárias 2027 — IPCA 4,5% e PIB 1,5% gravados (diretriz).\n";
    }
}

// ---- Cascata de Escolhas da Fábrica de Rações = a do Leite (pedido do cliente, 2026-11-19) ----
// "Copie a forma como foi preenchida do leite e leve para o negócio fábrica de
// rações. Exatamente igual." Copia célula a célula (horizonte × driver × eixo,
// escolha e renúncia) do Leite para a Rações no mesmo ciclo; célula que a
// Rações já tinha é SOBRESCRITA (é o pedido: igual ao Leite), mantendo o id e
// o que estiver pendurado nela. Não copia vínculos com fatores e indicadores:
// são do Leite. Uma vez só (chave): depois disso a cascata é da Rações.
if (!App\Services\CargaConteudo::jaAplicada($pdo, 'cascata_racoes_igual_leite_2026_11_19')) {
    try {
        $planosLeite = App\Services\CargaConteudo::planosDoNegocio($pdo, '4', null);
        $planosRacoes = App\Services\CargaConteudo::planosDoNegocio($pdo, '6', null);
        $cicloDe = $pdo->prepare('SELECT ciclo_id FROM planejamento WHERE id = ?');
        $porCiclo = [];
        foreach ($planosRacoes as $pr) {
            $cicloDe->execute([$pr]);
            $porCiclo[(int)$cicloDe->fetchColumn()] = $pr;
        }
        $copia = $pdo->prepare(
            'INSERT INTO cascata_escolha (planejamento_id, horizonte_id, driver_id, eixo_id, escolha, renuncia)
             SELECT ?, horizonte_id, driver_id, eixo_id, escolha, renuncia
               FROM cascata_escolha WHERE planejamento_id = ?
             ON DUPLICATE KEY UPDATE escolha = VALUES(escolha), renuncia = VALUES(renuncia)'
        );
        $celulas = 0;
        foreach ($planosLeite as $pl) {
            $cicloDe->execute([$pl]);
            $destino = $porCiclo[(int)$cicloDe->fetchColumn()] ?? null;
            if ($destino) {
                $copia->execute([$destino, $pl]);
                $celulas += (int)$pdo->query("SELECT COUNT(*) FROM cascata_escolha WHERE planejamento_id = {$pl}")->fetchColumn();
            }
        }
        App\Services\CargaConteudo::marcar($pdo, 'cascata_racoes_igual_leite_2026_11_19',
            "Cascata da Fábrica de Rações copiada do Leite: {$celulas} célula(s)");
        echo "migrate: cascata da Fábrica de Rações copiada do Leite — {$celulas} célula(s).\n";
    } catch (RuntimeException $e) {
        echo 'migrate: cópia da cascata Leite → Rações adiada: ' . $e->getMessage() . "\n";
    }
}

// ---- Planos de ação de planilhas dos negócios (pedidos do cliente, 2026-11-19) ----
// Projetos, frentes e ações vindos das planilhas do negócio; ver
// `CargaPlanoAcao` e cada arquivo de carga. Uma vez por chave.
require_once __DIR__ . '/../app/Services/CargaPlanoAcao.php';
foreach ([
    'plano_operacional_racoes_2026.php',
    'plano_acao_utm_2026.php',
] as $arquivo) {
    $pa = require __DIR__ . '/' . $arquivo;
    if (App\Services\CargaConteudo::jaAplicada($pdo, $pa['chave'])) {
        continue;
    }
    try {
        $n = App\Services\CargaPlanoAcao::aplicar($pdo, $pa);
        App\Services\CargaConteudo::marcar($pdo, $pa['chave'], "{$pa['rotulo']}: {$n} projeto(s) no plano de ação");
        echo "migrate: {$pa['rotulo']} — {$n} projeto(s) no plano de ação.\n";
    } catch (RuntimeException $e) {
        echo "migrate: {$pa['rotulo']} adiado: " . $e->getMessage() . "\n";
    }
}

// ---- Desafio do ano por negócio (pedido do cliente, 2026-11-18) ----
// Referência decidida, só de leitura na Projeção. Sobrescreve o ano inteiro; a
// marca por chave evita refazer a cada deploy, e um desafio novo vem com chave nova.
require_once __DIR__ . '/../app/Services/CargaDesafio.php';
foreach ([
    'desafio_2027.php',
] as $arquivo) {
    $d = require __DIR__ . '/' . $arquivo;
    if (App\Services\CargaConteudo::jaAplicada($pdo, $d['chave'])) {
        continue;
    }
    $r = App\Services\CargaDesafio::aplicar($pdo, $d);
    App\Services\CargaConteudo::marcar(
        $pdo,
        $d['chave'],
        "Desafio {$d['ano']}: {$r['negocios']} negócio(s), meta de {$d['meta_margem']}% de margem líquida"
    );
    echo "migrate: carga de desafio {$d['chave']} — {$r['negocios']} negócio(s).\n";
    if ($r['ignorados']) {
        echo 'migrate: negócio(s) fora do cadastro ignorado(s) na carga de desafio: '
            . implode(', ', $r['ignorados']) . ".\n";
    }
}

// ---- Cargas de conteúdo: cenário macroeconômico e PESTEL ----
// O seeds.sql só age com o contexto vazio e essas telas já têm itens escritos
// à mão, então a carga nunca chegaria por lá. Aqui ela chega no deploy — UMA
// vez por chave, e a marca em `carga_conteudo` é o que torna isso seguro:
// cenário e fatores são conteúdo EDITÁVEL, e sem a marca todo deploy recriaria
// o que alguém apagou e reporia a redação que alguém ajustou.
//
// A lógica mora em App\Services\CargaConteudo, a mesma que a CLI usa. O
// arquivo só declara a classe: incluí-lo não executa nada nem exige o autoload
// da aplicação — igual ao que já é feito com QlikSync.
require_once __DIR__ . '/../app/Services/CargaConteudo.php';
foreach ([
    'conteudo_cenario_macro.php',
    'conteudo_pestel_macro.php',
    'conteudo_porter_macro.php',
    'conteudo_swot_macro.php',
    'conteudo_cascata_h1.php',
    // O diagnóstico de 2027 reconstruído do dossiê de 04/09/2026. Entrou aqui
    // a pedido do cliente (2026-09-21): o Console do provedor não abre na rede
    // dele (WebSocket bloqueado), então a CLI não era alcançável — e a saída
    // que o agente do provedor propôs era expor os comandos de carga numa URL
    // pública. Vale a mesma marca das demais: uma vez por chave, e o que
    // alguém apagar depois não volta no deploy seguinte.
    'conteudo_cenario_2027.php',
    'conteudo_pestel_2027.php',
    'conteudo_porter_2027.php',
    'conteudo_swot_2027.php',
    'conteudo_cascata_h1_2027.php',
    // Diagnóstico do NEGÓCIO Pecuária (2026-11-04), montado sobre a DRE
    // Gerencial do Qlik e não sobre oficina. Primeira carga que mira o
    // planejamento de um negócio em vez do corporativo — é o `negocio` no
    // arquivo que decide isso (ver `CargaConteudo::planosDaCarga`).
    'conteudo_cenario_pecuaria_2027.php',
    'conteudo_pestel_pecuaria_2027.php',
    'conteudo_porter_pecuaria_2027.php',
    'conteudo_swot_pecuaria_2027.php',
    // SWOT da Pecuária escrita pelos GERENTES DE NEGÓCIO, da planilha da
    // reunião prévia (2026-11-12). Entra DEPOIS da carga acima e convive com
    // ela: aquela é a leitura financeira do negócio, esta é a da oficina.
    // Como toda carga de fator, só insere e pula o texto que já existe.
    'conteudo_swot_pecuaria_oficina.php',
    // Metas mensais de 2027 da AGROPECUÁRIA, da planilha do cliente
    // (2026-11-13). Primeira carga de destino INDICADOR: preenche os doze
    // meses de indicadores que JÁ existem e, ao contrário de todas as outras,
    // SOBRESCREVE o que estiver lançado — pedido explícito do cliente. A marca
    // em `carga_conteudo` é o que impede o deploy seguinte de desfazer uma
    // correção feita à mão depois dela.
    'conteudo_metas_agropecuaria_2027.php',
] as $arquivo) {
    $conteudo = require __DIR__ . '/' . $arquivo;
    $chaveCarga = $conteudo['chave'];
    if (App\Services\CargaConteudo::jaAplicada($pdo, $chaveCarga)) {
        continue;
    }
    // Corporativo, ou o planejamento de UM negócio quando a carga declara
    // `negocio` (ver `CargaConteudo::planosDaCarga`). A resolução vem DENTRO
    // do try: a de negócio levanta exceção quando o código não está no
    // cadastro, e adiar a carga é melhor do que marcá-la como aplicada sem
    // ter gravado nada.
    $gravados = 0;
    $planos = [];
    try {
        $planos = App\Services\CargaConteudo::planosDaCarga($pdo, $conteudo);
        foreach ($planos as $planoId) {
            $gravados += App\Services\CargaConteudo::aplicar($pdo, $conteudo, $planoId);
        }
    } catch (\RuntimeException $e) {
        // A cascata casa driver, eixo e horizonte pelo NOME do cadastro, e os
        // três são editáveis na tela. Uma renomeação em produção não pode
        // derrubar o start do container nem enterrar a carga em silêncio: o
        // deploy segue, a carga NÃO é marcada, e a tentativa se repete no
        // próximo deploy — quando o nome voltar, ela entra sozinha.
        fwrite(STDERR, "migrate: carga {$chaveCarga} adiada — {$e->getMessage()}\n");
        continue;
    }
    // A marca é gravada mesmo sem plano corporativo elegível: a carga é uma
    // fotografia datada, e reavaliá-la a cada deploy futuro faria o texto de
    // agosto/2026 aparecer meses depois, num ciclo criado muito mais tarde.
    App\Services\CargaConteudo::marcar(
        $pdo, $chaveCarga, "{$gravados} registro(s) em " . count($planos) . ' planejamento(s)'
    );
    echo "migrate: carga {$chaveCarga} — {$gravados} registro(s) em "
        . count($planos) . ' planejamento(s) '
        . (isset($conteudo['negocio']) ? "do negócio {$conteudo['negocio']}" : 'corporativo(s)') . ".\n";
    // Carga de INDICADOR não cria o que não acha, e o silêncio aqui seria o
    // pior desfecho: a carga conta os valores que gravou, nunca os que deixou
    // de gravar, e um indicador renomeado na tela sumiria da carga sem nada
    // dizer. Vai para o STDERR porque é o que alguém precisa VER no log do
    // deploy, não um número a mais na contagem.
    if (App\Services\CargaConteudo::$indicadoresNaoAchados) {
        fwrite(STDERR, "migrate: carga {$chaveCarga} — indicador(es) NÃO encontrado(s), nada gravado para: "
            . implode(' · ', array_unique(App\Services\CargaConteudo::$indicadoresNaoAchados)) . "\n");
        App\Services\CargaConteudo::$indicadoresNaoAchados = [];
    }
}

// Usuário admin inicial (senha via env ADMIN_SENHA; sem a variável, gera uma
// senha aleatória e a mostra no log uma única vez — trocar após o 1º login)
$existe = $pdo->query("SELECT COUNT(*) FROM usuario WHERE perfil = 'ADMIN'")->fetchColumn();
if ((int)$existe === 0) {
    $senha = $config['app']['admin_senha'];
    $gerada = false;
    if (!$senha) {
        $senha = bin2hex(random_bytes(9));
        $gerada = true;
    }
    $stmt = $pdo->prepare(
        "INSERT INTO usuario (nome, email, senha_hash, perfil) VALUES (?, ?, ?, 'ADMIN')"
    );
    $stmt->execute([
        'Administrador',
        $config['app']['admin_email'],
        password_hash($senha, PASSWORD_DEFAULT),
    ]);
    echo "migrate: usuário admin criado ({$config['app']['admin_email']}).\n";
    if ($gerada) {
        echo "migrate: ADMIN_SENHA não definida — senha inicial gerada: {$senha} (troque no primeiro acesso).\n";
    }
}

// ---- Tempestade de ideias: rodada ao vivo com entrada por PIN ----
garantirColuna($pdo, 'coleta_item', 'rodada_id',
    'ALTER TABLE coleta_item ADD COLUMN rodada_id INT NULL AFTER planejamento_id');
garantirColuna($pdo, 'coleta_item', 'autor_nome',
    'ALTER TABLE coleta_item ADD COLUMN autor_nome VARCHAR(120) NULL AFTER autor_id');
garantirColuna($pdo, 'coleta_item', 'participante_token',
    'ALTER TABLE coleta_item ADD COLUMN participante_token CHAR(32) NULL AFTER autor_nome');
garantirColuna($pdo, 'coleta_item', 'dividido_de_id',
    'ALTER TABLE coleta_item ADD COLUMN dividido_de_id INT NULL AFTER participante_token');
// Agrupamento manual: o condutor arrasta uma ideia sobre a outra quando têm
// o mesmo sentido, e a ideia arrastada aponta para a que ficou como líder
garantirColuna($pdo, 'coleta_item', 'agrupado_em_id',
    'ALTER TABLE coleta_item ADD COLUMN agrupado_em_id INT NULL AFTER dividido_de_id');
garantirColuna($pdo, 'coleta_item', 'adiado',
    'ALTER TABLE coleta_item ADD COLUMN adiado TINYINT(1) NOT NULL DEFAULT 0 AFTER agrupado_em_id');
garantirColuna($pdo, 'coleta_item', 'impacto',
    "ALTER TABLE coleta_item ADD COLUMN impacto ENUM('ALTO','BAIXO') NULL AFTER situacao");
garantirColuna($pdo, 'coleta_item', 'esforco',
    "ALTER TABLE coleta_item ADD COLUMN esforco ENUM('BAIXO','ALTO') NULL AFTER impacto");
garantirColuna($pdo, 'coleta_item', 'votos',
    'ALTER TABLE coleta_item ADD COLUMN votos SMALLINT NOT NULL DEFAULT 0 AFTER esforco');

// As colunas acima nasceram por ALTER e vieram sem índice nenhum. A tela ao
// vivo da tempestade consulta por (rodada_id, participante_token) de 4 em 4
// segundos POR PARTICIPANTE — numa oficina de 30 pessoas são centenas de
// varreduras por minuto justamente na tabela que mais cresce.
garantirIndice($pdo, 'coleta_item', 'idx_ci_rodada',
    'ALTER TABLE coleta_item ADD KEY idx_ci_rodada (rodada_id, situacao)');
garantirIndice($pdo, 'coleta_item', 'idx_ci_part',
    'ALTER TABLE coleta_item ADD KEY idx_ci_part (rodada_id, participante_token)');
garantirIndice($pdo, 'coleta_item', 'idx_ci_grupo',
    'ALTER TABLE coleta_item ADD KEY idx_ci_grupo (agrupado_em_id)');

// ---- Metas mês a mês: o ano deixa de ser o único grão ----
// `mes = 0` é o ano inteiro e 1–12 são os meses. O DEFAULT 0 é o que converte
// as linhas que já existem sem passo de dados: tudo o que foi lançado até aqui
// é valor anual, e é exatamente isso que o zero diz.
garantirColuna($pdo, 'indicador_valor', 'mes',
    'ALTER TABLE indicador_valor ADD COLUMN mes TINYINT NOT NULL DEFAULT 0 AFTER ano');
// A chave única nasceu sem o mês: sem trocá-la, janeiro e fevereiro do mesmo
// ano colidiriam e o segundo UPDATE sobrescreveria o primeiro em silêncio (a
// gravação é ON DUPLICATE KEY UPDATE). A troca é um ALTER só — com DROP e ADD
// separados, a tabela ficaria um instante sem unicidade nenhuma.
if (!indiceExiste($pdo, 'indicador_valor', 'uk_ind_ano_mes')) {
    $pdo->exec(indiceExiste($pdo, 'indicador_valor', 'uk_ind_ano')
        ? 'ALTER TABLE indicador_valor DROP INDEX uk_ind_ano,
           ADD UNIQUE KEY uk_ind_ano_mes (indicador_id, ano, mes, tipo, versao_meta)'
        : 'ALTER TABLE indicador_valor
           ADD UNIQUE KEY uk_ind_ano_mes (indicador_id, ano, mes, tipo, versao_meta)');
    echo "migrate: chave única de indicador_valor passou a incluir o mês.\n";
}
// Como 12 meses viram um ano. O DEFAULT 'SOMA' é o comportamento de hoje para
// quem só lança no ano (um valor anual agregado sozinho é ele mesmo), então a
// coluna nasce inócua até alguém lançar mês.
garantirColuna($pdo, 'indicador', 'agregacao',
    "ALTER TABLE indicador ADD COLUMN agregacao ENUM('SOMA','MEDIA','ULTIMO')
     NOT NULL DEFAULT 'SOMA' AFTER sentido");
// O ano em execução do plano, no ciclo — não no navegador de quem olha.
garantirColuna($pdo, 'ciclo', 'ano_execucao',
    'ALTER TABLE ciclo ADD COLUMN ano_execucao SMALLINT NULL AFTER ano_fim');

// ---- A escolha da cascata passou do PROJETO para a FRENTE ----
//
// Decisão do cliente (2026-10-26): quem executa um pedaço de uma escolha é a
// frente de trabalho, não o projeto inteiro. A coluna nova é
// `iniciativa.cascata_id`; a do projeto fica onde está, sem uso, porque é o
// rastro de onde o vínculo morava — apagá-la tornaria a migração irreversível.
garantirColuna($pdo, 'iniciativa', 'cascata_id',
    'ALTER TABLE iniciativa ADD COLUMN cascata_id INT NULL AFTER descricao');
garantirIndice($pdo, 'iniciativa', 'idx_ini_cascata',
    'ALTER TABLE iniciativa ADD KEY idx_ini_cascata (cascata_id)');
garantirFk($pdo, 'iniciativa', 'fk_ini_cascata',
    'ALTER TABLE iniciativa ADD CONSTRAINT fk_ini_cascata
     FOREIGN KEY (cascata_id) REFERENCES cascata_escolha(id)');

// A cópia: cada frente herda a escolha do projeto dela (opção do cliente —
// "copiar para todas as frentes"). Nada se perde e sobra o que não se aplica,
// que é o erro barato; começar limpo esvaziaria a Matriz de Execução até
// alguém refazer o cadastro inteiro.
//
// Uma vez por banco, pela razão de sempre: depois da primeira execução a
// escolha da frente é de quem cadastra, e um passo que rodasse de novo
// devolveria o valor do projeto por cima — inclusive onde alguém tivesse
// DESMARCADO a frente de propósito.
$chaveCascataFrente = 'cascata_do_projeto_para_frentes';
if (tabelaExiste($pdo, 'carga_conteudo')
    && !App\Services\CargaConteudo::jaAplicada($pdo, $chaveCascataFrente)) {
    $copiadas = $pdo->exec(
        'UPDATE iniciativa i
           JOIN projeto p ON p.id = i.projeto_id
            SET i.cascata_id = p.cascata_id
          WHERE i.cascata_id IS NULL AND p.cascata_id IS NOT NULL'
    );
    // Projeto vinculado SEM frente nenhuma não tem para onde copiar, e o
    // vínculo dele morre aqui. São poucos e precisam de nome: é o único aviso
    // que alguém terá de que aquele projeto saiu da Matriz de Execução.
    $orfaos = $pdo->query(
        'SELECT p.titulo FROM projeto p
          WHERE p.cascata_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM iniciativa i WHERE i.projeto_id = p.id)'
    )->fetchAll(PDO::FETCH_COLUMN);
    foreach ($orfaos as $titulo) {
        echo "migrate: projeto «{$titulo}» tinha escolha da cascata e NÃO tem frente — "
            . "o vínculo não pôde ser copiado; refaça na frente.\n";
    }
    if ($copiadas) {
        echo "migrate: {$copiadas} frente(s) herdaram a escolha da cascata do projeto.\n";
    }
    App\Services\CargaConteudo::marcar(
        $pdo, $chaveCascataFrente, "{$copiadas} frente(s), " . count($orfaos) . ' projeto(s) sem frente'
    );
}

// ---- O ano em execução, escolhido pelo cliente: 2027 ----
//
// Em branco, `Metas::anoEmExecucao` devolve o ano corrente, e o cliente quer
// 2027 (2026-10-26). Preenche só o ciclo que ainda está SEM escolha e cujo
// período cobre 2027 — um ciclo antigo, já encerrado, continua sem ano em
// execução, que é o certo para ele.
//
// A marca vale pelo mesmo motivo do passo abaixo: na virada do ano alguém vai
// mudar este campo para 2028, e um passo que rodasse de novo devolveria 2027
// em silêncio, no deploy seguinte. Uma vez por banco; depois dela o campo é de
// quem cadastra.
$chaveExec = 'ano_execucao_2027';
if (tabelaExiste($pdo, 'carga_conteudo') && !App\Services\CargaConteudo::jaAplicada($pdo, $chaveExec)) {
    $ciclos = $pdo->query('SELECT id, nome FROM ciclo
         WHERE ano_execucao IS NULL AND 2027 BETWEEN ano_base AND ano_fim')->fetchAll(PDO::FETCH_ASSOC);
    foreach ($ciclos as $c) {
        $pdo->prepare('UPDATE ciclo SET ano_execucao = 2027 WHERE id = ?')->execute([(int)$c['id']]);
        echo "migrate: ciclo «{$c['nome']}» passou a ter 2027 como ano em execução.\n";
    }
    App\Services\CargaConteudo::marcar($pdo, $chaveExec, count($ciclos) . ' ciclo(s)');
}

// ---- Reclassificação única: percentual não soma ----
//
// Todo indicador anterior à coluna `agregacao` nasceu com SOMA, porque esse é o
// DEFAULT — inclusive os que medem margem, índice, cobertura e prazo. Enquanto
// só houver valor anual lançado nada acontece (agregar um valor é ele mesmo),
// mas no primeiro lançamento mensal doze margens de 14% somariam 168%: um
// número que não existe e que não parece errado na tela.
//
// **Por que a marca em `carga_conteudo`, e não um WHERE que se baste.** Este
// passo NÃO é idempotente no sentido que importa aqui: quem reclassificar um
// percentual de volta para SOMA — e há caso legítimo, como pontos de
// participação ganhos no ano — veria a escolha desfeita no deploy seguinte, em
// silêncio. A marca faz o passo rodar UMA vez por banco; depois dela, a
// agregação é só de quem cadastra. É a mesma semântica das cargas de conteúdo
// ("uma vez por chave, e o que alguém mudar depois não volta no próximo
// deploy"), e por isso o registro é o mesmo, apesar de isto não ser carga.
//
// O critério é o de `SecaoMetas.agregacaoSugerida`, na tela: % no texto, "x"
// sozinho, índice e dias. **Saldo não entra**: estoque, dívida e capital de giro
// são R$ como o faturamento é R$, e a unidade não os distingue — reclassificá-los
// por chute seria errar com cara de acerto. Eles continuam dependendo do olho de
// quem cadastra, com o selo "revisar o ano" apontando na tela.
$chaveAgreg = 'reclassificar_agregacao_percentual';
if (tabelaExiste($pdo, 'carga_conteudo') && !App\Services\CargaConteudo::jaAplicada($pdo, $chaveAgreg)) {
    // Duas armadilhas de SQL pagas aqui, as duas silenciosas:
    //
    // 1. O `%` é ESCAPADO. Sem isso, o próprio sinal de porcentagem seria o
    //    coringa do LIKE e a condição casaria com TODAS as unidades —
    //    reclassificando o plano inteiro, R$ e toneladas junto.
    // 2. `'%ndice%'` sem o "í". A collation das colunas é `utf8mb4_unicode_ci`,
    //    e a documentação promete insensibilidade a acento — mas quem decide a
    //    collation da COMPARAÇÃO é o par coluna×literal, e o teste aqui mostrou
    //    "Índice" NÃO casando com `'%indice%'`. Procurar pelo pedaço sem a letra
    //    acentuada casa os dois e não depende de collation nenhuma; escrever as
    //    duas grafias casaria hoje e perderia "ÍNDICE" amanhã, por outro motivo
    //    igualmente invisível.
    $alvos = $pdo->query("SELECT id, nome, unidade FROM indicador
         WHERE agregacao = 'SOMA'
           AND (unidade LIKE '%!%%' ESCAPE '!'
                OR LOWER(TRIM(unidade)) = 'x'
                OR unidade LIKE '%ndice%'
                OR unidade LIKE '%dias%')")->fetchAll(PDO::FETCH_ASSOC);
    if ($alvos) {
        $ids = implode(',', array_map(static fn ($i) => (int)$i['id'], $alvos));
        $pdo->exec("UPDATE indicador SET agregacao = 'MEDIA' WHERE id IN ({$ids})");
        // Os nomes vão para o log do deploy, e não só a contagem: é a única
        // chance de alguém reconhecer um que não devia ter entrado.
        foreach ($alvos as $a) {
            echo "migrate: indicador «{$a['nome']}» ({$a['unidade']}) passou a tirar MÉDIA dos meses.\n";
        }
    }
    App\Services\CargaConteudo::marcar($pdo, $chaveAgreg, count($alvos) . ' indicador(es)');
}

/** Cria uma chave estrangeira só se ela ainda não existe. */
function garantirFk(PDO $pdo, string $tabela, string $nome, string $ddl): void
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?
           AND CONSTRAINT_TYPE = \'FOREIGN KEY\''
    );
    $stmt->execute([$tabela, $nome]);
    if ((int)$stmt->fetchColumn() === 0) {
        $pdo->exec($ddl);
        echo "migrate: chave estrangeira {$tabela}.{$nome} criada.\n";
    }
}

// rodada_id e triado_por nasceram por ALTER e ficaram sem FK — ao contrário de
// dividido_de_id/agrupado_em_id, que são deliberadamente sem chave (o código as
// solta à mão, porque apontam para linhas que podem sumir a qualquer momento).
// Limpa referências mortas antes, senão o ALTER falha e o container não sobe.
$pdo->exec('UPDATE coleta_item SET rodada_id = NULL WHERE rodada_id IS NOT NULL
            AND rodada_id NOT IN (SELECT id FROM (SELECT id FROM coleta_rodada) r)');
$pdo->exec('UPDATE coleta_item SET triado_por = NULL WHERE triado_por IS NOT NULL
            AND triado_por NOT IN (SELECT id FROM (SELECT id FROM usuario) u)');
garantirFk($pdo, 'coleta_item', 'fk_ci_rodada',
    'ALTER TABLE coleta_item ADD CONSTRAINT fk_ci_rodada
     FOREIGN KEY (rodada_id) REFERENCES coleta_rodada(id) ON DELETE SET NULL');
garantirFk($pdo, 'coleta_item', 'fk_ci_triador',
    'ALTER TABLE coleta_item ADD CONSTRAINT fk_ci_triador
     FOREIGN KEY (triado_por) REFERENCES usuario(id) ON DELETE SET NULL');
// SET NULL, não CASCADE: sumindo a pergunta, a sugestão sobrevive como voz
// registrada — e é por isso que o isolamento das telas da tempestade usa
// `origem`, que nunca é solta, e não pergunta_id
$pdo->exec('UPDATE coleta_item SET pergunta_id = NULL WHERE pergunta_id IS NOT NULL
            AND pergunta_id NOT IN (SELECT id FROM (SELECT id FROM quiz_pergunta) q)');
garantirFk($pdo, 'coleta_item', 'fk_ci_pergunta',
    'ALTER TABLE coleta_item ADD CONSTRAINT fk_ci_pergunta
     FOREIGN KEY (pergunta_id) REFERENCES quiz_pergunta(id) ON DELETE SET NULL');

// Quem entra pela tempestade não tem conta: o autor passa a ser opcional
$autorNulo = $pdo->query(
    "SELECT IS_NULLABLE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coleta_item' AND COLUMN_NAME = 'autor_id'"
)->fetchColumn();
if ($autorNulo === 'NO') {
    $pdo->exec('ALTER TABLE coleta_item MODIFY COLUMN autor_id INT NULL');
    echo "migrate: coleta_item.autor_id passou a aceitar nulo (entrada sem cadastro).\n";
}

// Estado intermediário: escolhida para tratar, ainda sem destino
$tipoSituacaoColeta = $pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coleta_item' AND COLUMN_NAME = 'situacao'"
)->fetchColumn();
if ($tipoSituacaoColeta && !str_contains((string)$tipoSituacaoColeta, 'DIVIDIDO')) {
    $pdo->exec(
        "ALTER TABLE coleta_item MODIFY COLUMN situacao
         ENUM('NOVO','SELECIONADO','ACEITO','DESCARTADO','DIVIDIDO') NOT NULL DEFAULT 'NOVO'"
    );
    // Quem já foi dividido estava marcado como descartado: o rótulo dizia
    // "não entrou" para uma ideia que entrou em pedaços
    $pdo->exec(
        "UPDATE coleta_item SET situacao = 'DIVIDIDO'
         WHERE situacao = 'DESCARTADO' AND motivo LIKE 'Dividida em %'"
    );
    echo "migrate: situacao da ideia ampliada (SELECIONADO, DIVIDIDO).\n";
}

// Collation uniforme em todas as tabelas. Sem COLLATE explícito, cada motor
// escolhe o seu — MariaDB cai em utf8mb4_general_ci e o MySQL 8 em
// utf8mb4_0900_ai_ci —, então homologação e produção discordam em ordenação e
// na comparação de acentos (e um "nome já existe" pode valer num e não no
// outro). A conversão roda uma vez só: depois dela a consulta não acha nada.
$foraDoPadrao = $pdo->query(
    "SELECT TABLE_NAME FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
       AND TABLE_COLLATION <> 'utf8mb4_unicode_ci'"
)->fetchAll(PDO::FETCH_COLUMN);
if ($foraDoPadrao) {
    // As chaves estrangeiras exigem charset/collation iguais entre pai e filho;
    // durante a conversão as tabelas ficam momentaneamente diferentes
    $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
    foreach ($foraDoPadrao as $tabela) {
        $pdo->exec("ALTER TABLE `{$tabela}` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    }
    $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
    echo 'migrate: collation uniformizada em ' . count($foraDoPadrao) . " tabela(s).\n";
}

// ---- Diário de bordo → comentários ----
// O diário virou "Comentários", que é a mesma coisa com anexo junto. Os
// registros antigos precisam atravessar: eles são o histórico de acompanhamento
// dos projetos, e o Relatório de Status lê deles a seção do período.
//
// A marca em `carga_conteudo` é o que impede o deploy seguinte de duplicar tudo
// (um `NOT EXISTS` por linha não serve: o mesmo autor pode comentar duas vezes
// o mesmo texto no mesmo dia, e a segunda vez é um comentário de verdade).
// A tabela `diario_bordo` NÃO é apagada: ela fica como arquivo da migração,
// sem código nenhum lendo dela. Descartá-la aqui tornaria o passo irreversível
// no primeiro deploy, e o custo de mantê-la é uma tabela parada.
$temDiario = (bool)$pdo->query(
    "SELECT 1 FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'diario_bordo'"
)->fetchColumn();
if ($temDiario && !App\Services\CargaConteudo::jaAplicada($pdo, 'migracao_diario_comentario')) {
    // `data_reg` é a data que o autor escolheu no diário; `criado_em` do
    // comentário herda ela (ao meio-dia, para não escorregar de dia em
    // conversão de fuso), senão a linha do tempo nova nasceria toda com a data
    // do deploy e a ordem do histórico se perderia.
    // Status e progresso viravam texto: eram a informação do registro, e sem
    // eles o comentário migrado diria menos do que dizia o diário.
    // Cópia e marca na MESMA transação: o processo morrendo entre as duas
    // (o Railway matando o contêiner por tempo) duplicava o histórico inteiro
    // no deploy seguinte. Os dois são DML, cabem numa transação.
    $pdo->beginTransaction();
    $migrados = $pdo->exec(
        "INSERT INTO comentario (ref_tipo, ref_id, autor_id, texto, criado_em)
         SELECT db.ref_tipo, db.ref_id, db.autor_id,
                CONCAT(db.texto,
                  CASE WHEN db.status_atual IS NULL THEN ''
                       ELSE CONCAT('\n\nStatus registrado: ', db.status_atual) END,
                  CASE WHEN db.progresso IS NULL THEN ''
                       ELSE CONCAT('\nProgresso registrado: ', db.progresso, '%') END),
                TIMESTAMP(db.data_reg, '12:00:00')
           FROM diario_bordo db"
    );
    App\Services\CargaConteudo::marcar(
        $pdo,
        'migracao_diario_comentario',
        "{$migrados} registro(s) do diário de bordo migrados para comentários"
    );
    $pdo->commit();
    echo "migrate: {$migrados} registro(s) do diário migrados para comentários.\n";
}

// ---------------------------------------------------------------------------
// Índices das consultas quentes do diagnóstico: toda tela de análise filtra
// por (planejamento, ano, etapa/tipo) e só havia o índice da FK — varredura
// completa a cada pintura, invisível com 78 linhas e cara com dez negócios.
garantirIndice($pdo, 'fator', 'idx_fator_plan_ano',
    'CREATE INDEX idx_fator_plan_ano ON fator (planejamento_id, ano, etapa)');
garantirIndice($pdo, 'cenario_item', 'idx_cenario_plan_ano',
    'CREATE INDEX idx_cenario_plan_ano ON cenario_item (planejamento_id, ano, tipo)');

// ---------------------------------------------------------------------------
// Excluir usuário: as colunas que apontam para uma PESSOA passam a aceitar nulo
// ---------------------------------------------------------------------------
// Excluir alguém do cadastro esbarrava em treze colunas apontando para
// `usuario.id`. O que a pessoa segura tem duas naturezas, e as duas precisam de
// saída:
//
// - **carteira** (`desdobramento.quem_usuario_id`, `fator.acao_por`,
//   `swot_cruzamento.acao_por`, `negocio.gestor_id`) — trabalho que alguém tem
//   de assumir; é daqui que saem as cobranças por e-mail;
// - **autoria** (`comentario`, `reuniao`, `coleta_item`, `coleta_rodada`,
//   `swot_cruzamento.criado_por`) — quem escreveu o quê.
//
// Na exclusão, as duas vão para a pessoa INDICADA — ou ficam pendentes, sem
// responsável, que é a outra saída oferecida na tela. A pendência é o motivo
// desta migração: cinco dessas colunas eram NOT NULL, e sem nulo a única
// alternativa a transferir seria apagar o registro junto com a pessoa —
// perder a ata da reunião porque quem a escreveu saiu da empresa.
//
// Anular NÃO é apagar: o texto, a data e os anexos continuam lá. O que some é o
// vínculo com a pessoa, e a tela passa a mostrar «Sem usuário».
function tornarAnulavel(PDO $pdo, string $tabela, string $coluna, string $tipo, string $porque): void
{
    $nulo = $pdo->prepare(
        'SELECT IS_NULLABLE FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?'
    );
    $nulo->execute([$tabela, $coluna]);
    if ($nulo->fetchColumn() === 'NO') {
        $pdo->exec("ALTER TABLE {$tabela} MODIFY COLUMN {$coluna} {$tipo} NULL");
        echo "migrate: {$tabela}.{$coluna} passou a aceitar nulo ({$porque}).\n";
    }
}
tornarAnulavel($pdo, 'comentario', 'autor_id', 'INT', 'o comentário sobrevive a quem o escreveu');
tornarAnulavel($pdo, 'reuniao', 'autor_id', 'INT', 'a ata sobrevive a quem a registrou');
tornarAnulavel($pdo, 'coleta_rodada', 'criado_por', 'INT', 'a rodada sobrevive a quem a abriu');
tornarAnulavel($pdo, 'swot_cruzamento', 'criado_por', 'INT', 'o cruzamento sobrevive a quem o redigiu');
tornarAnulavel($pdo, 'diario_bordo', 'autor_id', 'INT', 'arquivo da migração, mas a FK ainda prende');

// As duas colunas de pessoa que nunca tiveram chave estrangeira. Sem ela, o
// DELETE do usuário passava e deixava as duas apontando para um id que não
// existe mais — em silêncio, que é o pior jeito de perder um dado: a ação
// continuava listada, com responsável nenhum e sem nada na tela dizendo isso.
// RESTRICT de propósito, não SET NULL: quem decide o destino da carteira é o
// UsuarioController, e a chave aqui é a rede de segurança que faz o DELETE
// FALHAR se algum dia ele esquecer uma delas. Nulo silencioso a rede não pega.
$pdo->exec('UPDATE desdobramento SET quem_usuario_id = NULL WHERE quem_usuario_id IS NOT NULL
            AND quem_usuario_id NOT IN (SELECT id FROM (SELECT id FROM usuario) u)');
garantirFk($pdo, 'desdobramento', 'fk_desd_quem',
    'ALTER TABLE desdobramento ADD CONSTRAINT fk_desd_quem
     FOREIGN KEY (quem_usuario_id) REFERENCES usuario(id)');
$pdo->exec('UPDATE coleta_item SET unido_por = NULL WHERE unido_por IS NOT NULL
            AND unido_por NOT IN (SELECT id FROM (SELECT id FROM usuario) u)');
garantirFk($pdo, 'coleta_item', 'fk_ci_unido_por',
    'ALTER TABLE coleta_item ADD CONSTRAINT fk_ci_unido_por
     FOREIGN KEY (unido_por) REFERENCES usuario(id)');

// A PERSPECTIVA de cada eixo (cliente, 2026-12-27: ligação aprovada). Uma vez só, e só onde está vazia: depois, quem manda
// é Cadastros › Eixos — perspectiva tirada à mão não volta no deploy seguinte.
if (tabelaExiste($pdo, 'carga_conteudo') && !App\Services\CargaConteudo::jaAplicada($pdo, 'eixo_perspectiva_bsc')) {
    $st = $pdo->prepare('UPDATE eixo SET perspectiva = ? WHERE nome = ? AND perspectiva IS NULL');
    $n = 0;
    foreach (['Financeiro' => 'FINANCEIRA', 'Mercado' => 'CLIENTES', 'Portfólio' => 'CLIENTES', 'Marca' => 'CLIENTES',
        'Eficiência' => 'PROCESSOS', 'Pessoas' => 'APRENDIZADO'] as $nome => $persp) {
        $st->execute([$persp, $nome]);
        $n += $st->rowCount();
    }
    App\Services\CargaConteudo::marcar($pdo, 'eixo_perspectiva_bsc', "Perspectiva do BSC em {$n} eixo(s)");
    echo "migrate: eixo_perspectiva_bsc — {$n} eixo(s).\n";
}

// ÁREAS INTERNAS do Corporativo (2026-12-05): cada área administrativa tem o seu plano de trabalho, ao lado
// do plano da Direção (o corporativo de sempre). Aditivo: o escopo `AREA` é novo, e nada que filtra
// `CORPORATIVO` ou `NEGOCIO` passa a enxergar as áreas. O `schema.sql` já criou `area_interna`,
// `usuario_area` e `backlog_item`; aqui entram as peças de `planejamento`, que o CREATE IF NOT EXISTS
// não alcança numa base existente.
$tipoEscopo = (string)$pdo->query(
    "SELECT COLUMN_TYPE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'planejamento' AND COLUMN_NAME = 'escopo'"
)->fetchColumn();
if (!str_contains($tipoEscopo, "'AREA'")) {
    $pdo->exec("ALTER TABLE planejamento MODIFY escopo ENUM('NEGOCIO','CORPORATIVO','AREA') NOT NULL DEFAULT 'NEGOCIO'");
    echo "migrate: planejamento.escopo passou a aceitar 'AREA'.\n";
}
garantirColuna($pdo, 'planejamento', 'area_interna_id',
    'ALTER TABLE planejamento ADD COLUMN area_interna_id INT NULL AFTER negocio_id');
garantirColuna($pdo, 'planejamento', 'area_chave',
    'ALTER TABLE planejamento ADD COLUMN area_chave INT AS (COALESCE(area_interna_id, 0)) STORED');
garantirFk($pdo, 'planejamento', 'fk_plan_area',
    'ALTER TABLE planejamento ADD CONSTRAINT fk_plan_area FOREIGN KEY (area_interna_id) REFERENCES area_interna(id)');
// A chave única passa a incluir a área: sem isso, duas áreas do mesmo ciclo colidiriam em (ciclo, 'AREA', 0).
// DROP e ADD no MESMO comando: o índice sustenta a chave estrangeira do ciclo e não pode ficar sem substituto.
if (!indiceTemColuna($pdo, 'planejamento', 'uk_ciclo_neg', 'area_chave')) {
    $pdo->exec('ALTER TABLE planejamento DROP INDEX uk_ciclo_neg,
                ADD UNIQUE KEY uk_ciclo_neg (ciclo_id, escopo, negocio_chave, area_chave)');
    echo "migrate: planejamento.uk_ciclo_neg passou a incluir a área.\n";
}
require_once __DIR__ . '/../app/Core/Auth.php';
require_once __DIR__ . '/../app/Services/AreasInternas.php';
$a = require __DIR__ . '/areas_internas_2027.php';
if (tabelaExiste($pdo, 'carga_conteudo') && !App\Services\CargaConteudo::jaAplicada($pdo, $a['chave'])) {
    $r = App\Services\AreasInternas::carregar($pdo, $a);
    if ($r['ciclo']) {
        App\Services\CargaConteudo::marcar($pdo, $a['chave'], "Áreas internas: {$r['areas']} área(s), {$r['itens']} item(ns) de backlog");
        echo "migrate: {$a['chave']} — {$r['areas']} área(s) e {$r['itens']} item(ns) de backlog.\n";
    } else {
        echo "migrate: {$a['chave']} — {$r['areas']} área(s); sem ciclo que cubra {$a['ano']}, o backlog fica para o próximo deploy.\n";
    }
}
// Registros no backlog pedidos no chat (cliente, 2026-12-05): cada linha de backlog_registros.php entra UMA vez —
// a marca impede que o item volte depois de editado ou retirado na tela.
if (tabelaExiste($pdo, 'carga_conteudo')) {
    foreach (require __DIR__ . '/backlog_registros.php' as $reg) {
        $chave = 'backlog_registro:' . $reg['id'];
        if (App\Services\CargaConteudo::jaAplicada($pdo, $chave)) {
            continue;
        }
        $r = App\Services\AreasInternas::registrarBacklog($pdo, $reg);
        if (!$r['ciclo']) {
            echo "migrate: {$chave} — sem ciclo para o ano, fica para o próximo deploy.\n";
            continue;
        }
        App\Services\CargaConteudo::marcar($pdo, $chave, "Backlog {$r['area']}" . ($r['areaNova'] ? ' (área criada)' : '')
            . ($r['gravado'] ? '' : ' — texto já estava no plano'));
        echo "migrate: {$chave} — backlog {$r['area']}" . ($r['areaNova'] ? ' (área criada)' : '')
            . ($r['gravado'] ? ', item gravado' : ', texto já estava no plano') . ".\n";
    }
}

// O progresso das ações anda de 5 em 5 (barra, modal e servidor). Valores
// legados fora da grade seriam "encaixados" pelo range do navegador e cada
// salvamento gravaria outro número — normaliza uma vez; o WHERE torna o passo
// inócuo nos deploys seguintes.
$fora = $pdo->exec('UPDATE desdobramento SET progresso = 5 * ROUND(progresso / 5) WHERE progresso % 5 <> 0');
if ($fora) {
    echo "migrate: {$fora} progresso(s) de ação arredondado(s) para múltiplo de 5.\n";
}

// Faxina das tabelas que só crescem. O coletor de sessão do PHP roda por
// probabilidade e há ambiente com session.gc_probability = 0, onde ele nunca é
// chamado — e cada visita anônima a /login já cria uma linha em `sessao`, porque
// o formulário precisa do token CSRF. Aqui a limpeza é determinística: acontece
// em todo deploy (e de novo no cron diário, em cli/notificar.php).
$sessoes = $pdo->exec("DELETE FROM sessao WHERE atualizado_em < (NOW() - INTERVAL 30 DAY)");
// Cadeados de edição vencidos: a tabela só cresce se ninguém varrer, e um
// cadeado vencido nunca mais é lido — todas as consultas filtram por validade.
$pdo->exec("DELETE FROM edicao_bloqueio WHERE expira_em < (NOW() - INTERVAL 1 DAY)");
$tentativas = $pdo->exec("DELETE FROM coleta_tentativa WHERE criado_em < (NOW() - INTERVAL 1 DAY)")
    + $pdo->exec("DELETE FROM login_tentativa WHERE criado_em < (NOW() - INTERVAL 1 DAY)");
if ($sessoes || $tentativas) {
    echo "migrate: faxina — {$sessoes} sessão(ões) e {$tentativas} tentativa(s) expiradas removidas.\n";
}

$pdo->query("SELECT RELEASE_LOCK('migrate_controladoria')")->fetchColumn();

echo "migrate: ok.\n";
