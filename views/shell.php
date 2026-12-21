<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="csrf" content="<?= htmlspecialchars($csrf) ?>">
  <title><?= htmlspecialchars($app['nome']) ?></title>
  <link rel="stylesheet" href="<?= versao_asset('/assets/vendor/bootstrap.min.css') ?>">
  <link rel="stylesheet" href="<?= versao_asset('/assets/css/app.css') ?>">
</head>
<body>
  <!-- Barra superior: o menu recolhe e expande automaticamente (☰ ou borda esquerda) -->
  <!--
    Ícones desenhados uma vez e reaproveitados por <use>. A engrenagem aparece
    em dois lugares (o atalho da topbar e o "trocar o ciclo" do menu) e são o
    MESMO gesto — copiar o caminho duas vezes faria os dois divergirem na
    primeira revisão do ícone, e o leitor lê "o mesmo símbolo" como "o mesmo
    destino". Fica escondido pelo atributo `hidden` (não por CSS): o `<use>`
    referencia o símbolo mesmo com o dono fora da tela.
  -->
  <svg hidden aria-hidden="true">
    <symbol id="i-engrenagem" viewBox="0 0 16 16" fill="currentColor">
      <path d="M8 4.754a3.246 3.246 0 1 0 0 6.492 3.246 3.246 0 0 0 0-6.492zM5.754 8a2.246 2.246 0 1 1 4.492 0 2.246 2.246 0 0 1-4.492 0z"/>
      <path d="M9.796 1.343c-.527-1.79-3.065-1.79-3.592 0l-.094.319a.873.873 0 0 1-1.255.52l-.292-.16c-1.64-.892-3.433.902-2.54 2.541l.159.292a.873.873 0 0 1-.52 1.255l-.319.094c-1.79.527-1.79 3.065 0 3.592l.319.094a.873.873 0 0 1 .52 1.255l-.16.292c-.892 1.64.901 3.434 2.541 2.54l.292-.159a.873.873 0 0 1 1.255.52l.094.319c.527 1.79 3.065 1.79 3.592 0l.094-.319a.873.873 0 0 1 1.255-.52l.292.16c1.64.893 3.434-.902 2.54-2.541l-.159-.292a.873.873 0 0 1 .52-1.255l.319-.094c1.79-.527 1.79-3.065 0-3.592l-.319-.094a.873.873 0 0 1-.52-1.255l.16-.292c.893-1.64-.902-3.433-2.541-2.54l-.292.159a.873.873 0 0 1-1.255-.52l-.094-.319zm-2.633.283c.246-.835 1.428-.835 1.674 0l.094.319a1.873 1.873 0 0 0 2.693 1.115l.291-.16c.764-.415 1.6.42 1.184 1.185l-.159.292a1.873 1.873 0 0 0 1.116 2.692l.318.094c.835.246.835 1.428 0 1.674l-.319.094a1.873 1.873 0 0 0-1.115 2.693l.16.291c.415.764-.42 1.6-1.185 1.184l-.291-.159a1.873 1.873 0 0 0-2.693 1.116l-.094.318c-.246.835-1.428.835-1.674 0l-.094-.319a1.873 1.873 0 0 0-2.692-1.115l-.292.16c-.764.415-1.6-.42-1.184-1.185l.159-.291A1.873 1.873 0 0 0 1.945 8.93l-.319-.094c-.835-.246-.835-1.428 0-1.674l.319-.094A1.873 1.873 0 0 0 3.06 4.377l-.16-.292c-.415-.764.42-1.6 1.185-1.184l.292.159a1.873 1.873 0 0 0 2.692-1.115l.094-.319z"/>
    </symbol>
    <symbol id="i-chevron" viewBox="0 0 16 16" fill="currentColor">
      <path d="M3.28 5.72a.75.75 0 0 1 1.06 0L8 9.38l3.66-3.66a.75.75 0 1 1 1.06 1.06l-4.19 4.19a.75.75 0 0 1-1.06 0L3.28 6.78a.75.75 0 0 1 0-1.06z"/>
    </symbol>
    <!-- Clipe (Bootstrap Icons, MIT): o selo de "tem anexo aqui dentro" no
         botão de comentários, do projeto e da ação. -->
    <symbol id="i-clipe" viewBox="0 0 16 16" fill="currentColor">
      <path d="M4.5 3a2.5 2.5 0 0 1 5 0v9a1.5 1.5 0 0 1-3 0V5a.5.5 0 0 1 1 0v7a.5.5 0 0 0 1 0V3a1.5 1.5 0 1 0-3 0v9a2.5 2.5 0 0 0 5 0V5a.5.5 0 0 1 1 0v7a3.5 3.5 0 1 1-7 0V3z"/>
    </symbol>
  </svg>

  <header class="topbar d-flex align-items-center gap-2 px-3">
    <button class="btn btn-outline-light btn-sm" id="btn-menu" aria-label="Abrir menu"
      aria-controls="menu-lateral" aria-expanded="false">☰</button>
    <!--
      Atalho para os Cadastros. Ele mora ao lado do ☰ porque é a tela que se
      abre para AJUSTAR o sistema (usuários, negócios, horizontes) e não faz
      parte do percurso do planejamento — procurá-la no meio das dezessete
      seções do menu custava duas decisões antes do primeiro clique.
      É um <a> com data-secao, o mesmo contrato dos itens do menu: sem onclick,
      que a CSP não permite.
    -->
    <a class="btn btn-outline-light btn-sm d-inline-flex align-items-center justify-content-center"
      id="btn-cadastros" href="#cadastros" data-secao="cadastros"
      title="Cadastros e configurações" aria-label="Cadastros e configurações">
      <svg width="15" height="15" aria-hidden="true" focusable="false"><use href="#i-engrenagem"/></svg>
    </a>
    <span class="marca">COPÉRDIA</span>
    <!-- Some no celular: com a engrenagem ao lado do ☰ o subtítulo passou a
         quebrar em DUAS linhas dentro de uma topbar de 52px (medido em 390px).
         Ele é decoração — a marca já identifica o sistema, e o menu lateral
         repete o nome inteiro logo abaixo dela. -->
    <span class="text-white-50 small d-none d-sm-inline">Planejamento Estratégico</span>
    <span class="text-white-50 small ms-auto d-none d-md-inline" id="topbar-contexto"></span>
  </header>
  <div class="backdrop-menu" id="backdrop-menu"></div>

  <div class="d-flex">
    <!-- Menu lateral -->
    <nav id="menu-lateral" class="menu-lateral d-flex flex-column p-3">
      <div class="marca mb-1">COPÉRDIA</div>
      <!--
        `d-sm-none`: o subtítulo aparece aqui só onde a topbar o esconde (abaixo
        de 576px). Nas outras larguras ele já está lá em cima, e repeti-lo
        custava uma faixa do cabeçalho do menu — altura que sai das seções.
      -->
      <div class="text-white-50 small mb-2 d-sm-none">Planejamento Estratégico</div>

      <div class="mb-2">
        <!--
          O ciclo é ESCOLHIDO em Cadastros › Ciclos & Horizontes; aqui ele é só
          mostrado. Ele é decisão plurianual — troca-se uma vez por ano, não a
          cada tela —, e um seletor no menu ao lado do negócio (que troca o dia
          inteiro) convidava ao mesmo gesto para as duas coisas.
          O rótulo, o valor e o atalho dividem UMA linha: em três, o cabeçalho do
          menu comia quatro itens de navegação. O atalho virou a engrenagem — a
          mesma da topbar, pelo mesmo <use> —, que diz "isto se ajusta ali" sem
          gastar a linha que "trocar em Cadastros" gastava.
        -->
        <div class="d-flex align-items-center gap-1">
          <span class="text-white-50 small">Ciclo</span>
          <span class="ciclo-atual small text-truncate" id="ciclo-atual"></span>
          <a class="icone-menu ms-auto" href="#cadastros" data-secao="cadastros"
            id="link-trocar-ciclo" title="Trocar o ciclo em Cadastros"
            aria-label="Trocar o ciclo em Cadastros">
            <svg width="14" height="14" aria-hidden="true" focusable="false"><use href="#i-engrenagem"/></svg>
          </a>
        </div>
        <label class="form-label text-white-50 small mb-1 mt-1" for="sel-negocio">Negócio</label>
        <select id="sel-negocio" class="form-select form-select-sm"></select>
      </div>

      <!--
        Tópicos RECOLHÍVEIS (pedido do cliente, 2026-09-02, no padrão do CRM
        Agro): os três primeiros itens ficam soltos, como o Dashboard de lá; o
        resto vive dentro de um tópico com cabeçalho e chevron. Fechado, o menu
        cabe numa tela de celular sem rolar; aberto fica só o tópico da tela
        atual e os que a pessoa abriu (`App.iniciarMenu` guarda no navegador).
        O cabeçalho é <button>, nunca <a>: não navega, só abre e fecha.
        `#nav-secoes .nav-link` e `[data-secao]` continuam valendo: os links
        estão aninhados, mas o contrato é o atributo, não a profundidade.
      -->
      <ul class="nav nav-pills flex-column gap-1" id="nav-secoes">
        <li><a class="nav-link" href="#painel" data-secao="painel">Painel</a></li>
        <li><a class="nav-link" href="#hub" data-secao="hub">Hub do Planejamento</a></li>
        <li><a class="nav-link" href="#cadastros" data-secao="cadastros">Cadastros</a></li>

        <li class="grupo-menu" data-grupo="diagnostico">
          <button type="button" class="cabecalho-grupo" aria-expanded="false"
            aria-controls="grupo-diagnostico">Diagnóstico
            <svg class="chevron" width="14" height="14" aria-hidden="true" focusable="false"><use href="#i-chevron"/></svg></button>
          <ul class="itens-grupo nav flex-column gap-1" id="grupo-diagnostico">
            <li><a class="nav-link" href="#coleta" data-secao="coleta">Coleta e Tempestade</a></li>
            <li><a class="nav-link" href="#cenario" data-secao="cenario">Análise de Cenário</a></li>
            <li><a class="nav-link" href="#pestel" data-secao="pestel">PESTEL</a></li>
            <li><a class="nav-link" href="#porter" data-secao="porter">Porter — 5 Forças</a></li>
            <li><a class="nav-link" href="#swot" data-secao="swot">SWOT</a></li>
            <li><a class="nav-link" href="#gut" data-secao="gut">Matriz GUT</a></li>
            <!-- "Impacto por Negócio" SAIU do menu a pedido do cliente
                 (2026-11-03). A tela, a rota `/api/impacto` e a tabela
                 `impacto_negocio` continuam de pé, com o que já foi lançado:
                 tirar do menu é decisão de método; apagar o que foi escrito
                 seria outra, e não foi pedida. Para devolvê-la ao menu basta
                 um <li> aqui, depois do GUT — a linha da matriz é a SWOT
                 corporativa priorizada por ele, então o dado de entrada dela
                 só existe depois do GUT. -->
            <li><a class="nav-link" href="#cruzamentos" data-secao="cruzamentos">Cruzamentos</a></li>
          </ul>
        </li>
        <!--
          Reagrupamento pedido pelo cliente em 2026-11-02. Eram cinco tópicos
          depois do Diagnóstico — Estratégia, Execução, Capital, Gestão e
          Encontro —, e três deles tinham UM item só. Um tópico que esconde um
          link é um clique a mais para chegar a qualquer lugar, e a divisão
          entre "estratégia", "execução" e "capital" é vocabulário de método,
          não a pergunta de quem abre o menu.
          Ficaram dois: ESTRATÉGIA, que é o plano inteiro na ordem em que ele
          se constrói (a decisão, o que ela virou, como se mede, quanto custa),
          e RELATÓRIOS, que são as saídas em papel. Execução, Capital e Gestão
          deixaram de existir; nenhuma SEÇÃO saiu do sistema, só mudaram de
          tópico — o contrato continua sendo o `data-secao`, não o lugar.
        -->
        <li class="grupo-menu" data-grupo="estrategia">
          <button type="button" class="cabecalho-grupo" aria-expanded="false"
            aria-controls="grupo-estrategia">Estratégia
            <svg class="chevron" width="14" height="14" aria-hidden="true" focusable="false"><use href="#i-chevron"/></svg></button>
          <ul class="itens-grupo nav flex-column gap-1" id="grupo-estrategia">
            <!-- A leitura do plano inteiro (Fase 1, 2026-12-21): escolha → indicadores → frentes e a pauta. -->
            <li><a class="nav-link" href="#acompanhamento" data-secao="acompanhamento">Acompanhamento do plano</a></li>
            <li><a class="nav-link" href="#cascata" data-secao="cascata">Cascata de Escolhas</a></li>
            <li><a class="nav-link" href="#projetos" data-secao="projetos">Plano de ação</a></li>
            <li><a class="nav-link" href="#metas" data-secao="metas">Metas · Indicadores</a></li>
            <li><a class="nav-link" href="#investimentos" data-secao="investimentos">Investimentos</a></li>
            <li><a class="nav-link" href="#projecao" data-secao="projecao">Projeção de Resultados</a></li>
            <!-- Provisório (cliente, 2026-12-03): controle paralelo da Agropecuária; o app.js tira o item de quem não a enxerga. -->
            <li data-menu-regional><a class="nav-link" href="#regional" data-secao="regional">Distribuição regional (Agro) <span class="badge-provisorio">provisório</span></a></li>
          </ul>
        </li>
        <li class="grupo-menu" data-grupo="relatorios">
          <button type="button" class="cabecalho-grupo" aria-expanded="false"
            aria-controls="grupo-relatorios">Relatórios
            <svg class="chevron" width="14" height="14" aria-hidden="true" focusable="false"><use href="#i-chevron"/></svg></button>
          <ul class="itens-grupo nav flex-column gap-1" id="grupo-relatorios">
            <!-- As duas saídas em papel do sistema, e é aqui que se procura por
                 elas. O que muda é o assunto: o Relatório é o documento da
                 REUNIÃO (um período, o que andou); o Dossiê é o documento do
                 PLANO (as etapas inteiras, na ordem em que se lê). -->
            <li><a class="nav-link" href="#relatorio" data-secao="relatorio">Relatório de Status</a></li>
            <li><a class="nav-link" href="#dossie" data-secao="dossie">Dossiê do plano</a></li>
          </ul>
        </li>
        <li class="grupo-menu" data-grupo="encontro">
          <button type="button" class="cabecalho-grupo" aria-expanded="false"
            aria-controls="grupo-encontro">Encontro
            <svg class="chevron" width="14" height="14" aria-hidden="true" focusable="false"><use href="#i-chevron"/></svg></button>
          <ul class="itens-grupo nav flex-column gap-1" id="grupo-encontro">
            <li><a class="nav-link" href="#sala" data-secao="sala">Sala · PIN e QR code</a></li>
          </ul>
        </li>
      </ul>

      <div class="mt-auto pt-3 border-top border-secondary">
        <div class="text-white small" id="usuario-nome"></div>
        <div class="text-white-50 small" id="usuario-perfil"></div>
        <div class="d-flex gap-2 mt-2">
          <button class="btn btn-sm btn-outline-light" id="btn-senha">Trocar senha</button>
          <button class="btn btn-sm btn-outline-light" id="btn-sair">Sair</button>
        </div>
        <!-- QUAL versão está no ar. Nasceu de uma entrega que ficou presa sem
             deploy: a tela continuava velha, e descobrir isso exigia abrir a
             Railway. Aqui a resposta está no rodapé, para quem usa o sistema
             — e a DATA é o que denuncia o deploy que não aconteceu, mesmo
             para quem não sabe de cor o hash do que foi mesclado.
             O commit completo fica no `title`, e o `data-versao` é o que a
             bateria lê: texto de tela muda de redação, atributo não. -->
        <?php $ver = versao_app(); ?>
        <div class="versao-app" data-versao="<?= htmlspecialchars(
          ($ver['commit'] !== '' ? $ver['commit'] . ' · ' : '') . $ver['data'],
          ENT_QUOTES
        ) ?>" title="<?= htmlspecialchars(
          ($ver['commit_completo'] !== ''
            ? 'Commit ' . $ver['commit_completo'] . ' — '
            : 'Fora da Railway (sem commit na variável de ambiente) — ')
          . 'imagem montada em ' . $ver['data'],
          ENT_QUOTES
        ) ?>">
          <?= $ver['commit'] !== '' ? 'versão ' . htmlspecialchars($ver['commit'], ENT_QUOTES) . ' · ' : 'versão ' ?><?= htmlspecialchars($ver['data'], ENT_QUOTES) ?>
        </div>
      </div>
    </nav>

    <!-- Conteúdo -->
    <main class="conteudo flex-grow-1 p-4">
      <section id="secao-painel" class="secao d-none"></section>
      <section id="secao-hub" class="secao d-none"></section>
      <section id="secao-cadastros" class="secao d-none"></section>
      <section id="secao-coleta" class="secao d-none"></section>
      <section id="secao-cenario" class="secao d-none"></section>
      <section id="secao-pestel" class="secao d-none"></section>
      <section id="secao-porter" class="secao d-none"></section>
      <section id="secao-swot" class="secao d-none"></section>
      <section id="secao-gut" class="secao d-none"></section>
      <section id="secao-impacto" class="secao d-none"></section>
      <section id="secao-regional" class="secao d-none"></section>
      <section id="secao-cruzamentos" class="secao d-none"></section>
      <section id="secao-acompanhamento" class="secao d-none"></section>
      <section id="secao-cascata" class="secao d-none"></section>
      <section id="secao-projetos" class="secao d-none"></section>
      <section id="secao-investimentos" class="secao d-none"></section>
      <section id="secao-metas" class="secao d-none"></section>
      <section id="secao-projecao" class="secao d-none"></section>
      <section id="secao-relatorio" class="secao d-none"></section>
      <section id="secao-dossie" class="secao d-none"></section>
      <section id="secao-sala" class="secao d-none"></section>
    </main>
  </div>

  <!-- Modal genérico de cadastro -->
  <div class="modal fade" id="modal-form" tabindex="-1" aria-labelledby="modal-titulo">
    <div class="modal-dialog modal-dialog-scrollable">
      <div class="modal-content">
        <!-- `data-arrastar` é o CONTRATO da alça: no computador o cabeçalho
             move a janela (`Modal.ligarArraste`), para ler o que ficou atrás
             dela. O atributo, e não a classe do Bootstrap, porque `.modal-header`
             descreve onde o pedaço fica, não o que ele faz. A DICA fica com o
             JS (`Modal.dicaArraste`): abaixo de 992px não se arrasta nada, e
             um `title` fixo aqui prometeria na tela pequena um gesto que não
             existe. O `title` próprio do × evita que o do cabeçalho apareça em
             cima dele. -->
        <div class="modal-header" data-arrastar>
          <h2 class="modal-title h6" id="modal-titulo"></h2>
          <button type="button" class="btn-close" data-bs-dismiss="modal"
            title="Fechar" aria-label="Fechar"></button>
        </div>
        <div class="modal-body">
          <!-- Cadeado de edição: fica ACIMA dos campos, porque o tempo restante é
               a primeira coisa a saber ao abrir o formulário. -->
          <div id="modal-cadeado" class="d-none" role="status"></div>
          <form id="modal-campos"></form>
          <div id="modal-erro" class="alert alert-danger d-none py-2 mt-2" role="alert"></div>
        </div>
        <!-- A pergunta de saída (pedido do cliente, 2026-11-03): clicar fora
             do formulário, ou apertar Esc, fechava a janela e levava junto o
             que estava escrito, sem perguntar nada. Ela mora AQUI, dentro da
             própria janela, e não numa segunda caixa de diálogo: modal sobre
             modal no Bootstrap disputa foco e rolagem, e a resposta é sobre o
             que está nesta tela — ela pertence a esta tela. -->
        <div id="modal-sair" class="aviso-sair d-none" role="alertdialog"
          aria-labelledby="modal-sair-texto">
          <span id="modal-sair-texto">Há alterações não salvas neste formulário.</span>
          <span class="acoes-sair">
            <!-- "Salvar e sair", e não "Salvar": o rodapé logo abaixo já tem
                 um "Salvar", e dois botões com o mesmo rótulo na mesma janela
                 fazem parar para descobrir qual é qual. -->
            <button type="button" class="btn btn-verde btn-sm" id="modal-sair-salvar">Salvar e sair</button>
            <button type="button" class="btn btn-outline-danger btn-sm" id="modal-sair-descartar">Descartar</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" id="modal-sair-voltar">Continuar editando</button>
          </span>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline-danger btn-sm me-auto d-none" id="modal-extra"></button>
          <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancelar</button>
          <button class="btn btn-verde btn-sm" id="modal-salvar">Salvar</button>
        </div>
        <!-- Alças de redimensionar (`Modal.ligarRedimensionar`), só no
             computador. São as BORDAS, e não um canto só, porque o canto
             inferior direito da janela é onde mora o Salvar: uma alça larga
             ali disputaria o clique com o botão mais usado do formulário.
             Ficam por último para pegarem o ponteiro antes do que está
             embaixo, e dentro do `.modal-content` porque é ele que tem
             `overflow: hidden` — do lado de fora seriam recortadas. -->
        <div class="alca-janela alca-janela-direita" data-redimensionar="x" aria-hidden="true"></div>
        <div class="alca-janela alca-janela-baixo" data-redimensionar="y" aria-hidden="true"></div>
        <div class="alca-janela alca-janela-canto" data-redimensionar="xy" aria-hidden="true"
          title="Arraste para mudar o tamanho da janela"></div>
      </div>
    </div>
  </div>

  <script src="<?= versao_asset('/assets/vendor/bootstrap.bundle.min.js') ?>"></script>
  <script src="<?= versao_asset('/assets/vendor/qrcode.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/modal.js') ?>"></script>
  <!-- As peças da sala do quiz (selo, 🎤, roteiro) são as mesmas em toda tela
       que conduz um encontro: carregam antes das seções, que as consomem -->
  <script src="<?= versao_asset('/assets/js/quiz.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/relatorio-analise.js') ?>"></script>
  <!-- O aviso de exclusão é o mesmo em toda tela que apaga algo com vínculo:
       carrega antes das seções, que o consomem -->
  <script src="<?= versao_asset('/assets/js/vinculos.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/comentarios.js') ?>"></script>
  <!-- Arrastar para reordenar: o mesmo gesto no cadastro (linhas) e no cenário
       (cartões). Carrega antes das seções, que o consomem. -->
  <script src="<?= versao_asset('/assets/js/ordenar.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/vivo.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/cadeado.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/painel.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/hub.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/cadastros.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/diagnostico.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/impacto.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/cruzamentos.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/coleta.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/cascata.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/projetos.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/investimentos.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/sinal.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/metas.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/acompanhamento.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/projecao.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/regional.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/relatorio.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/secoes/sala.js') ?>"></script>
  <!-- Depois de TODAS as seções: o dossiê as chama pelo nome para pintá-las de
       lado, e a tabela de etapas dele referencia cada objeto `Secao*`. -->
  <script src="<?= versao_asset('/assets/js/secoes/dossie.js') ?>"></script>
  <script src="<?= versao_asset('/assets/js/app.js') ?>"></script>
</body>
</html>
