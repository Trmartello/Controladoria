// O plano de ação: projetos, frentes de trabalho e as ações de cada uma.
//
// "5W2H" saiu dos textos de tela (2026-10-27). O método como esta casa o
// pratica tem CINCO perguntas, não sete — o quê, como, quem, quando e ganhos:
// "onde" e "por quê" já tinham saído do formulário e só sobrevivem em
// registros antigos. Chamar a tela de 5W2H prometia um método que ela não
// pede. O nome do modo de tabela guarda a sigla de propósito, porque é ali
// que as perguntas viram colunas.

const STATUS_ROTULOS = {
  NAO_INICIADO: ['Não iniciado', 'text-bg-light border'],
  EM_ANDAMENTO: ['Em andamento', 'text-bg-primary'],
  CONCLUIDO: ['Concluído', 'text-bg-success'],
  ATRASADO: ['Atrasado', 'text-bg-danger'],
  CANCELADO: ['Cancelado', 'text-bg-secondary'],
};
const OPCOES_STATUS = Object.entries(STATUS_ROTULOS)
  .map(([valor, [rotulo]]) => ({ valor, rotulo }));

// Ações: "No prazo" e "Atrasada" saem da data-limite; os demais são manuais
const STATUS_ACAO = {
  NAO_INICIADO: ['No prazo', 'text-bg-info'],
  ATRASADO: ['Atrasada', 'text-bg-danger'],
  EM_ANDAMENTO: ['Em andamento', 'text-bg-primary'],
  CONCLUIDO: ['Concluída', 'text-bg-success'],
  CANCELADO: ['Cancelada', 'text-bg-secondary'],
  PAUSADO: ['Pausada', 'text-bg-warning'],
  AGUARDANDO_VALIDACAO: ['Aguardando validação', 'text-bg-light border'],
};
const STATUS_MANUAIS = ['EM_ANDAMENTO', 'CONCLUIDO', 'CANCELADO', 'PAUSADO', 'AGUARDANDO_VALIDACAO'];

/**
 * A cor de cada situação como VALOR, para o selo do resumo pintar o ponto, o
 * fundo e a borda.
 *
 * É a mesma leitura de cor dos selos das ações (`STATUS_ACAO`), só que em hexa:
 * a classe do Bootstrap serve ao selo sólido do cartão, e aqui o selo é claro,
 * porque são vários lado a lado e uma fila de badges sólidos vira parede.
 * A regra é a da matriz GUT — **a cor junta, a forma separa**: mesma cor para a
 * mesma situação, tratamento diferente conforme o lugar. Duas paletas para o
 * mesmo estado divergiriam na primeira revisão.
 */
const CORES_STATUS = {
  NAO_INICIADO: '#0a8ea0',
  EM_ANDAMENTO: '#0d6efd',
  ATRASADO: '#b3261e',
  CONCLUIDO: '#007a45',
  PAUSADO: '#b08d4f',
  AGUARDANDO_VALIDACAO: '#5d6b64',
  CANCELADO: '#6c757d',
};

// Ordem do resumo: o que pede atenção primeiro. Não é a ordem do ENUM nem a
// alfabética — quem olha o cabeçalho de um projeto quer saber do atraso antes
// de saber do que já está pronto.
const ORDEM_RESUMO = ['ATRASADO', 'EM_ANDAMENTO', 'AGUARDANDO_VALIDACAO', 'PAUSADO',
  'NAO_INICIADO', 'CONCLUIDO', 'CANCELADO'];
/* Rótulo, cor da FAIXA do cartão, cor do TEXTO do selo.
 *
 * São duas cores porque o mesmo tom não serve aos dois usos. A faixa do
 * cartão é um bloco largo de 4px — ali o dourado da marca (#b08d4f) tem de
 * sobra o 3:1 que a WCAG pede de um elemento gráfico. O selo da tabela é
 * texto miúdo em maiúsculas, que pede 4,5:1, e o mesmo dourado mede 3,10:1
 * no branco da linha: legível de perto, não a três metros do projetor. As
 * terceiras colunas são os tons medidos (Alta 6,54:1 · Média 6,36:1 ·
 * Baixa 5,49:1) — mesma família de cor, contraste conferido. */
const PRIORIDADES = {
  ALTA: ['Alta', '#b3261e', '#b3261e'],
  MEDIA: ['Média', '#b08d4f', '#7a5a14'],
  BAIXA: ['Baixa', '#2c7fb8', '#1f6f9e'],
};
// 1 = segunda … 7 = domingo (mesma numeração do PHP: date('N'))
const DIAS_SEMANA = [
  [1, 'Segunda-feira'], [2, 'Terça-feira'], [3, 'Quarta-feira'], [4, 'Quinta-feira'],
  [5, 'Sexta-feira'], [6, 'Sábado'], [7, 'Domingo'],
];
const STATUS_INICIATIVA = {
  ABERTA: ['Aberta', 'text-bg-light border'],
  EM_ANDAMENTO: ['Em andamento', 'text-bg-primary'],
  CONCLUIDA: ['Concluída', 'text-bg-success'],
};
// Origens que vivem na tabela `fator` e por isso fecham o vínculo pelo MESMO
// campo (`fator_id`). Até 2026-08 só a SWOT chegava aqui, porque só ela podia
// encaminhar ao plano; com PESTEL e Porter indo direto (decisão do cliente,
// ver `FatorController::planoAcao`), a fila passou a trazer as três etapas e o
// que muda de uma para a outra é só o CATÁLOGO de categorias.
//
// A lista e os nomes de tela saem de `Diag.ROTULO_ETAPA`, que é o catálogo
// único — o "⇄ Mover" do diagnóstico monta os destinos a partir dele, e duas
// listas de etapas divergiriam na primeira análise nova.
//
// É uma FUNÇÃO, não uma constante de módulo. Como constante ela rodava
// `Object.keys(Diag.ROTULO_ETAPA)` no instante em que este arquivo é avaliado,
// e portanto exigia que `diagnostico.js` já tivesse terminado de carregar. A
// ordem dos `<script>` garante isso em condições normais — mas quando a
// resposta daquele arquivo falha ou chega truncada (o `php -S` do ambiente de
// prova atende uma requisição por vez, e é lá que isso aparece), o que se
// recebe é um `Object.keys(undefined)`: um erro de página que derruba a
// avaliação de ESTE arquivo inteiro, levando junto coisas que nada têm a ver,
// e cuja mensagem não aponta para cá. Adiada para o uso, a dependência se
// resolve quando a tela é aberta, que é quando `Diag` já existe de fato.
const origensFator = () => Object.keys(Diag.ROTULO_ETAPA || {});

const SecaoProjetos = {
  // Plano de trabalho escolhido dentro do Corporativo (id da área; vazio = Direção). Lembrado no navegador,
  // como o negócio e a seção — e só vale se a área ainda estiver na lista de quem abre a tela.
  LUGAR_AREA: 'pe_plano_area',
  areas: [],
  areaId: null,
  plan: null,
  cascata: null,
  responsaveis: [],
  comentariosAbertos: null, // { refTipo, refId }
  // Recolhidos guardam quem está fechado; projeto e iniciativa começam
  // abertos e a escolha do usuário sobrevive aos recarregamentos da seção
  iniciativasFechadas: new Set(),
  projetosFechados: new Set(),
  detalhesAbertos: new Set(), // quem está com o detalhe (a seta) aberto
  // id da ação que a seção deve realçar ao abrir (vindo do "Virou ação ↗")
  destacarAcao: null,

  /* ── Os três modos de ver o plano ─────────────────────────────────────────
   * Pedido do cliente (2026-10-27): a mesma informação, três leituras.
   * LISTA percorre o plano por estrutura (projeto → frente → ação) e é a
   * leitura da reunião de acompanhamento — por isso é o padrão. TABELA põe uma
   * ação por linha com as cinco perguntas do método, e é a que imprime.
   * QUADRO agrupa por situação e responde "o que está travado?".
   *
   * O modo é escolha de pessoa, não de plano: vai no mesmo armazém da seção e
   * do negócio (`App.guardarLugar`), e é lido COM VALIDAÇÃO — um valor
   * estranho (versão antiga, armazém mexido à mão) cai na lista em vez de
   * deixar a tela em branco.
   */
  MODOS: ['LISTA', 'TABELA', 'QUADRO'],
  LUGAR_MODO: 'pe_plano_modo',
  modo: null,

  modoAtual() {
    if (!this.modo) {
      const guardado = String(App.lugarGuardado(this.LUGAR_MODO) || '');
      this.modo = this.MODOS.includes(guardado) ? guardado : 'LISTA';
    }
    return this.modo;
  },

  /* ── Quebrar o texto na tabela ────────────────────────────────────────────
   * Pedido do cliente (2026-11-02). Na tabela o "Como" é cortado com
   * reticências: é o preço de a tabela ser densa, e a densidade é a razão de
   * ela existir — uma linha por ação, quinze cabendo na tela. Mas o "Como" é
   * onde mora a premissa da ação, e tem hora em que a reunião quer ler a
   * frase inteira, não a metade dela.
   *
   * Então a escolha é de quem lê: desmarcado, a tabela corta; marcado, a
   * célula quebra em quantas linhas precisar e a linha cresce. É um
   * INTERRUPTOR de leitura, como o modo — por isso é guardado no mesmo
   * armazém e sobrevive ao recarregamento.
   *
   * Vale só na TABELA: na lista e no quadro o texto já aparece inteiro.
   */
  LUGAR_QUEBRA: 'pe_plano_quebra',
  quebra: null,

  /* ── Situação e prioridade EMBAIXO da data ────────────────────────────────
   * Pedido do cliente (2026-11-03): "coloque o status e a prioridade logo
   * abaixo da data da execução da ação assim otimizando o número de colunas".
   *
   * A coluna "Situação" deixou de existir: ela gastava uma coluna inteira
   * para dizer duas palavras, numa tabela em que oito colunas disputam a
   * tela. O selo desceu para dentro do "Quando", debaixo do prazo — prazo,
   * situação e prioridade respondem à mesma pergunta ("quando, em que pé, e
   * o quanto urge"), e juntos cabem onde antes só cabia a data. A prioridade
   * entra de graça: até aqui ela só existia no cartão da lista, e no lugar de
   * uma nona coluna ganhou a terceira linha de uma célula.
   *
   * Em 2026-11-02 o selo da situação tinha subido para dentro do "o quê", e
   * só no celular. Esta montagem SUBSTITUI aquela e vale nas duas larguras:
   * no computador é onde a coluna some de verdade (oito viram sete), e no
   * celular o "o quê" recupera a largura inteira para a frase da ação.
   *
   * Com uma montagem só, a tabela deixou de depender da largura — e com isso
   * foi-se o `matchMedia` que a repintava ao girar o aparelho, que existia
   * porque `colspan` é atributo e não estilo.
   */

  quebraAtual() {
    if (this.quebra === null) {
      this.quebra = String(App.lugarGuardado(this.LUGAR_QUEBRA) || '') === '1';
    }
    return this.quebra;
  },

  /**
   * Liga e desliga a quebra SEM repintar a seção: é uma troca de classe na
   * tabela, e repintar aqui custaria o lugar da rolagem e o foco de quem
   * acabou de arrastar uma barra de progresso — por nada, porque o HTML é
   * exatamente o mesmo.
   */
  trocarQuebra(ligada, el) {
    this.quebra = !!ligada;
    App.guardarLugar(this.LUGAR_QUEBRA, ligada ? '1' : '0');
    el.querySelector('.tabela-5w2h')?.classList.toggle('quebra-linhas', this.quebra);
  },

  async trocarModo(novo) {
    if (!this.MODOS.includes(novo)) return;
    this.modo = novo;
    App.guardarLugar(this.LUGAR_MODO, novo);
    await this.carregar();
    this.levarAoConteudo();
  },

  /**
   * Trocar de modo tem de MOSTRAR o modo novo (pedido do cliente, 2026-11-02,
   * olhando o celular).
   *
   * Acima do plano mora a fila «Aguardando plano de ação», e ela não é
   * pequena: com doze pendências ela tem 2150px num celular de 844px de
   * altura. Com a fila cheia, a tabela e o quadro nasciam em y≈2436 — fora da
   * tela. Quem tocava em "Tabela" via o cabeçalho mudar de botão aceso e mais
   * nada embaixo, e concluía que o modo não funcionava no celular. No
   * computador o mesmo cartão é bem mais baixo (o texto cabe em menos linhas),
   * e por isso o defeito não aparecia lá.
   *
   * Então a troca de modo rola a página até o conteúdo, parando-o logo abaixo
   * do cabeçalho grudado — `cabecalho.bottom` serve para os dois estados, solto
   * (a altura natural) e grudado (topo da barra + altura dele), e é por isso
   * que não se soma `--topo-app` à mão aqui.
   *
   * Só rola quando precisa: se o conteúdo já aparece, a tela fica parada. Puxar
   * a página de quem está com tudo à vista seria trocar um incômodo por outro.
   */
  levarAoConteudo() {
    const alvo = document.querySelector('#secao-projetos [data-conteudo-modo]');
    if (!alvo) return;
    const caixa = alvo.getBoundingClientRect();
    // Com uma nesga do conteúdo à mostra ainda vale rolar: 120px é menos que
    // uma linha de projeto, e ver só a borda de cima não é ver o modo.
    if (caixa.top < window.innerHeight - 120) return;
    const cabecalho = document.querySelector('#secao-projetos .cabecalho-projetos');
    const parado = cabecalho ? cabecalho.getBoundingClientRect().bottom : 0;
    const y = Math.max(0, window.scrollY + caixa.top - parado - 8);
    window.scrollTo({ top: y, behavior: 'smooth' });
  },

  /**
   * Realça a ação alcançada pela navegação vinda da SWOT.
   *
   * Revelar vem antes de realçar: a ação pode estar dentro de um projeto ou de
   * uma iniciativa recolhidos, e piscar um cartão escondido não leva ninguém a
   * lugar nenhum. O `d-none` sai direto no DOM em vez de mexer nos conjuntos de
   * recolhidos — a preferência de quem recolheu continua valendo no próximo
   * carregamento, e o desvio é só desta visita.
   */
  aplicarDestaqueAcao(el) {
    const id = this.destacarAcao;
    if (!id) return;
    this.destacarAcao = null;
    const card = el.querySelector(`[data-card-acao="${id}"]`);
    if (!card) return;
    for (let pai = card.parentElement; pai && pai !== el; pai = pai.parentElement) {
      pai.classList.remove('d-none');
    }
    card.classList.add('card-destacado');
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => card.classList.remove('card-destacado'), 2600);
  },

  /**
   * Alternador de detalhe de um item (projeto, iniciativa ou ação).
   *
   * É um CHEVRON, não as palavras "mostrar mais"/"mostrar menos" que estavam
   * aqui: na linha do cartão de ação ele divide espaço com o selo de situação e
   * a barra de progresso, e doze caracteres de texto ali custavam à barra
   * justamente a largura que ela usa para ser lida de relance. A seta gira com
   * o estado e o significado continua dito — em `aria-label`, para quem usa
   * leitor de tela, e em `title`, para quem passa o mouse.
   *
   * O mesmo botão serve aos três níveis: dois jeitos de expandir na mesma tela
   * seriam duas coisas para aprender.
   */
  botaoMais(chave, aberto) {
    const rotulo = aberto ? 'Recolher detalhes' : 'Mostrar detalhes';
    return `<button type="button" class="btn-mais" data-mais="${chave}"
      aria-expanded="${aberto}" aria-controls="detalhe-${chave}"
      aria-label="${rotulo}" title="${rotulo}">
      <svg width="16" height="16" aria-hidden="true" focusable="false"><use href="#i-chevron"/></svg>
    </button>`;
  },

  ligarBotoesMais(el) {
    el.querySelectorAll('[data-mais]').forEach((b) => b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const chave = b.dataset.mais;
      const abrir = this.detalhesAbertos.has(chave);
      if (abrir) this.detalhesAbertos.delete(chave);
      else this.detalhesAbertos.add(chave);
      // TODOS os blocos da chave: a descrição mora acima da barra de progresso
      // e o resto do detalhe abaixo dela — a seta abre e fecha os dois juntos
      el.querySelectorAll(`[data-detalhe="${chave}"]`).forEach((alvo) =>
        alvo.classList.toggle('d-none', abrir));
      // O que muda é o ESTADO, não o conteúdo: quem gira a seta é o CSS pelo
      // `aria-expanded`. Trocar o texto do botão apagaria o `<svg>` de dentro.
      const rotulo = abrir ? 'Mostrar detalhes' : 'Recolher detalhes';
      b.setAttribute('aria-expanded', String(!abrir));
      b.setAttribute('aria-label', rotulo);
      b.setAttribute('title', rotulo);
    }));
  },

  /**
   * Até onde a tela está aberta hoje. Serve para acender o botão do nível —
   * e devolve vazio quando o usuário abriu/fechou itens à mão e o estado não
   * corresponde a nenhum dos três: nesse caso nenhum botão fica aceso, em vez
   * de mentir que a tela está num nível que ela não está.
   *
   * A ordem importa: com tudo recolhido as duas condições valem, e o nível é
   * PROJETOS — o mais fechado dos dois.
   */
  nivelAtual(projetos) {
    if (!projetos.length) return '';
    const iniciativas = projetos.flatMap((p) => p.iniciativas || []);
    if (projetos.every((p) => this.projetosFechados.has(p.id))) return 'PROJETOS';
    // `every` de lista vazia é verdadeiro: sem nenhuma iniciativa cadastrada,
    // "frentes recolhidas" não significa nada e o nível é o aberto
    if (iniciativas.length && iniciativas.every((i) => this.iniciativasFechadas.has(i.id))) {
      return 'FRENTES';
    }
    const nadaFechado = !projetos.some((p) => this.projetosFechados.has(p.id))
      && !iniciativas.some((i) => this.iniciativasFechadas.has(i.id));
    return nadaFechado ? 'ACOES' : '';
  },

  /**
   * Reacende o botão do nível depois de alguém abrir/recolher um item à mão.
   * Os acordeões mexem no DOM sem recarregar a seção (é o que os deixa
   * instantâneos), então sem isto o grupo continuaria mostrando "Ações" com as
   * ações já escondidas — o controle mentiria sobre a própria tela.
   */
  pintarNiveis(el, projetos) {
    const nivel = this.nivelAtual(projetos);
    el.querySelectorAll('[data-nivel]').forEach((b) => {
      const ativo = b.dataset.nivel === nivel;
      b.classList.toggle('btn-verde', ativo);
      b.classList.toggle('btn-outline-secondary', !ativo);
      b.setAttribute('aria-pressed', String(ativo));
    });
  },

  /**
   * Pesquisa do plano de ação (pedido do cliente): palavra e situação, lado a
   * lado no cabeçalho fixo. A palavra casa com o TEXTO do cartão da ação e
   * também com o título da frente e do projeto — procurar o nome de uma frente
   * deve trazê-la inteira — e o resultado mostra sempre os três níveis juntos:
   * a ação, a frente e o projeto dela. A situação casa pelo código
   * (`data-status` do cartão), nunca pelo rótulo, que é refém da redação.
   *
   * É filtro de DOM, não recarga: esconder com `d-none` preserva o foco de quem
   * digita (repintar a seção mataria o campo no meio da palavra), e o estado
   * (`filtroTexto`/`filtroStatus`) mora na seção, então sobrevive às repinturas
   * do `carregar()` — que reaplica o filtro ao terminar. Com filtro ativo os
   * acordeões abrem À FORÇA (ação encontrada dentro de frente recolhida é
   * resultado invisível); ao limpar, o recolhimento volta dos conjuntos
   * (`projetosFechados`/`iniciativasFechadas`), que o filtro nunca altera.
   * A pilha de cabeçalhos se reacomoda sozinha: esconder uma frente zera a
   * altura do cabeçalho dela e o ResizeObserver de `medirCabecalhosProjeto`
   * reempilha as que ficaram.
   *
   * **A pessoa entra por dois caminhos, e eles não são redundantes.**
   *
   * A PALAVRA passou a casar também com o nome e o e-mail de quem responde pela
   * ação. É o caminho largo: quem digita "Ana" acha as ações dela sem saber onde
   * o nome aparece na tela. O preço é o falso positivo — "ana" também está
   * dentro de "semana", e uma reunião semanal de outra pessoa vem junto.
   *
   * O RESPONSÁVEL é o caminho exato: casa SÓ contra o nome e o e-mail de quem
   * responde, nunca contra o texto da ação, e por isso "ana" ali devolve as
   * ações da Ana e nada mais. Ele é uma caixa de texto com lista
   * (`<datalist>`): dá para escolher da lista ou digitar parte do nome, que é o
   * que se faz quando não se lembra da grafia. Um `<select>` fechado obrigaria
   * a achar a pessoa numa lista longa, e um campo de texto puro não diria quem
   * existe.
   *
   * A lista é montada com quem TEM ação no plano — que é exatamente o conjunto
   * capaz de devolver resultado —, e inclui quem já foi desativado mas ainda
   * carrega ação: são justamente as que precisam ser reatribuídas, e deixá-las
   * fora do mapeamento seria esconder o problema. **«Sem usuário» é a primeira
   * opção**, fixa: a ação órfã não é cobrada de ninguém, e é a fila que mais
   * precisa ser vista.
   *
   * **O PROJETO é o quarto filtro, e aceita mais de um** (pedido do cliente,
   * 2026-10-28, olhando o quadro). Ele não cabia nos outros dois caminhos: a
   * palavra casa com o título do projeto, mas também com o texto de qualquer
   * ação — procurar "Agropecuária" traz junto toda ação que cite a palavra —,
   * e no QUADRO a estrutura desaparece: a ficha é solta, agrupada por
   * situação, e ali não há cabeçalho de projeto para guiar o olho. Escolher na
   * lista é exato e não depende de como o projeto foi escrito.
   *
   * Mais de um porque a pergunta da reunião costuma ser sobre uma FRENTE da
   * cooperativa, que quase nunca é um projeto só ("como estão os dois projetos
   * da Agropecuária?"). Vazio quer dizer TODOS — e não "nenhum": é o estado em
   * que a tela nasce, e seria absurdo abrir o plano de ação vazio.
   *
   * Os quatro filtros são E, não OU: palavra e responsável e situação e
   * projeto. Somados, respondem "o que a Ana tem de atrasado com a palavra
   * contrato nestes dois projetos".
   */
  filtroTexto: '',
  filtroStatus: '',
  filtroResponsavel: '',

  /**
   * Os projetos escolhidos, por id. Conjunto VAZIO = todos, que é como a tela
   * nasce. Mora na seção, como os outros filtros, e por isso sobrevive às
   * repinturas do `carregar()` e à troca de modo — escolher dois projetos na
   * lista e passar ao quadro mantém os dois.
   */
  filtroProjetos: new Set(),

  /**
   * O rótulo do «Sem usuário» no filtro de pessoa — e, ao mesmo tempo, o valor
   * que o compara. Uma constante só de propósito: a caixa é de texto livre, o
   * que este item escreve nela é o que volta para o filtro, e um rótulo escrito
   * na lista e comparado à mão em outro lugar deixaria de casar na primeira vez
   * que alguém revisasse a redação — em silêncio, devolvendo tela vazia.
   */
  ROTULO_SEM_DONO: 'Sem usuário',

  normalizar(s) {
    return s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[̀-ͯ]/g, '');
  },

  /**
   * O que o filtro de pessoa compara: nome e e-mail de quem responde pela ação,
   * já normalizados, num texto só. Sai do `data-quem` que o cartão carrega —
   * ler do texto visível não serviria, porque o e-mail não aparece na tela e o
   * nome está no meio de seis outros metadados.
   */
  quemDoCartao(card) {
    return card.dataset.quem || '';
  },

  /**
   * A chave de busca de quem responde por uma ação: nome e e-mail juntos, já
   * normalizados. Vazia quando "Quem?" está em branco. O filtro «Sem usuário»
   * NÃO usa este vazio: ele olha se há usuário ligado (`data-sem-dono`).
   *
   * Uma fonte só para o `data-quem` do cartão e para a lista do cabeçalho:
   * escritas separadas, um acento tratado de um jeito aqui e de outro ali faria
   * a pessoa aparecer na lista e a escolha dela não devolver nada.
   */
  chaveQuem(a) {
    return a.quem ? this.normalizar(`${a.quem} ${a.quem_email || ''}`.trim()) : '';
  },

  /**
   * Quem aparece na lista do filtro de pessoa, em ordem alfabética e sem
   * repetir. São DUAS fontes, e nenhuma delas basta sozinha:
   *
   * - **quem tem ação neste plano** (das próprias ações carregadas): é o
   *   conjunto que consegue devolver resultado, e o único que traz o e-mail.
   *   Inclui quem já foi desativado mas ainda carrega ação — justamente as que
   *   precisam ser reatribuídas, e deixá-las fora esconderia o problema;
   * - **os responsáveis ativos** (`/api/responsaveis`, os mesmos nomes que o
   *   formulário da ação oferece): quem ainda não recebeu nada aparece na
   *   lista, e escolher a pessoa devolve tela vazia — que é a resposta certa
   *   para "o que fulano tem?" quando fulano não tem nada. Essa rota devolve
   *   só nomes, então essas entradas ficam sem e-mail.
   *
   * A chave é o NOME normalizado, não o nome cru: as duas fontes escrevem a
   * mesma pessoa com acentuação e caixa diferentes, e sem normalizar ela
   * entrava duas vezes na lista. Quem veio das ações tem precedência, porque
   * carrega o e-mail.
   */
  /**
   * O que o botão do filtro de projeto diz.
   *
   * Com um só escolhido ele mostra o TÍTULO (a CSS corta no fim e o `title`
   * guarda o inteiro): "1 projeto" obrigaria a abrir o menu para lembrar
   * qual. Com dois ou mais vira a contagem, porque dois títulos não cabem no
   * cabeçalho fixo nem cortados.
   */
  rotuloFiltroProjetos(projetos) {
    const n = this.filtroProjetos.size;
    if (!n) return 'Todos os projetos';
    if (n === 1) {
      const p = (projetos || []).find((x) => this.filtroProjetos.has(Number(x.id)));
      if (p) return p.titulo;
    }
    return `${n} projetos`;
  },

  pessoasParaFiltro(projetos, ativos) {
    const porChave = new Map();
    (projetos || []).forEach((p) => (p.desdobramentos || []).forEach((a) => {
      if (!a.quem) return;
      const chave = this.normalizar(a.quem);
      if (!porChave.has(chave)) porChave.set(chave, { nome: a.quem, email: a.quem_email || '' });
    }));
    (ativos || []).forEach((nome) => {
      const chave = this.normalizar(String(nome));
      if (chave && !porChave.has(chave)) porChave.set(chave, { nome: String(nome), email: '' });
    });
    return [...porChave.values()].sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'));
  },

  /**
   * Os critérios da pesquisa, lidos uma vez.
   *
   * Eles moram fora de `aplicarFiltro` desde que a tela ganhou modos: a lista
   * esconde nós de uma árvore, a tabela esconde linhas, e as duas precisam
   * decidir a MESMA coisa. Escritas separadas, as duas leituras divergiriam na
   * primeira correção — e a divergência apareceria como "a pesquisa acha na
   * tabela e não acha na lista", que ninguém sabe depurar.
   */
  criteriosFiltro() {
    const resp = this.filtroResponsavel.trim();
    // «Sem usuário» é ESCOLHA, não busca por pedaço: só o rótulo inteiro vale,
    // senão digitar "sem" mudaria o sentido do filtro no meio da palavra.
    const semDono = this.normalizar(resp) === this.normalizar(this.ROTULO_SEM_DONO);
    const texto = this.normalizar(this.filtroTexto.trim());
    return {
      texto,
      status: this.filtroStatus,
      resp,
      semDono,
      respTexto: semDono ? '' : this.normalizar(resp),
      // Conjunto vazio = todos os projetos, e por isso ele só entra em `ativo`
      // quando tem alguém dentro.
      projs: this.filtroProjetos,
      ativo: !!(texto || this.filtroStatus || resp || this.filtroProjetos.size),
    };
  },

  /**
   * Uma ação casa com a pesquisa?
   *
   * `quem` e `conteudo` já vêm normalizados por quem chama — a lista os tira
   * do DOM (é onde o texto da ação está escrito) e a tabela, dos dados.
   *
   * `proj` é o id do projeto da ação, e vem como texto quando sai de um
   * `dataset`: a comparação passa por `Number` dos dois lados, senão o
   * conjunto (que guarda números) nunca acharia a string "12".
   */
  acaoBate(c, { quem, orfa, conteudo, tituloIni, tituloProj, status, proj }) {
    // Primeiro o projeto: é o filtro mais grosso e o mais barato de decidir.
    if (c.projs.size && !c.projs.has(Number(proj))) return false;
    if (c.status && status !== c.status) return false;
    // «Sem usuário» é a ação sem USUÁRIO ligado (`data-sem-dono`), e não a de "Quem?" vazio: um nome digitado que não é
    // de ninguém do cadastro parece dono e não é cobrado de ninguém. É o critério do e-mail do relatório (cliente,
    // 2026-12-23: o relatório contava as ações e este filtro não as achava).
    if (c.resp && (c.semDono ? !orfa : !quem.includes(c.respTexto))) return false;
    if (!c.texto) return true;
    // A palavra alcança o texto da ação, os títulos acima dela e TAMBÉM quem
    // responde: o e-mail não está escrito na tela, e sem isto nunca seria
    // encontrado por aqui.
    return conteudo.includes(c.texto) || quem.includes(c.texto)
      || tituloIni.includes(c.texto) || tituloProj.includes(c.texto);
  },

  aplicarFiltro(el) {
    const modo = this.modoAtual();
    if (modo === 'TABELA') { this.filtrarTabela(el); return; }
    if (modo === 'QUADRO') { this.filtrarQuadro(el); return; }
    const c = this.criteriosFiltro();
    const { ativo } = c;
    let algum = false;
    el.querySelectorAll('[data-projeto]').forEach((cartao) => {
      const projId = parseInt(cartao.dataset.projeto, 10);
      const tituloProj = this.normalizar(
        cartao.querySelector('.projeto-cabeca strong')?.textContent || '');
      let temNoProjeto = false;
      cartao.querySelectorAll('[data-iniciativa]').forEach((bloco) => {
        const iniId = parseInt(bloco.dataset.iniciativa, 10);
        const tituloIni = this.normalizar(
          bloco.querySelector('.iniciativa-cabeca strong')?.textContent || '');
        let temNaFrente = false;
        bloco.querySelectorAll('[data-card-acao]').forEach((card) => {
          const bate = this.acaoBate(c, {
            quem: this.quemDoCartao(card), orfa: !!card.dataset.semDono,
            conteudo: this.normalizar(card.textContent),
            tituloIni, tituloProj, status: card.dataset.status, proj: projId,
          });
          card.classList.toggle('d-none', ativo && !bate);
          if (bate) temNaFrente = true;
        });
        // `d-none` vence o `display: contents` da frente (é !important): a
        // frente sem resultado some inteira, cabeçalho junto.
        bloco.classList.toggle('d-none', ativo && !temNaFrente);
        const fechadoIni = ativo ? !temNaFrente : this.iniciativasFechadas.has(iniId);
        bloco.querySelector('.acoes-iniciativa')?.classList.toggle('d-none', fechadoIni);
        const setaIni = bloco.querySelector('.seta-iniciativa');
        if (setaIni) setaIni.textContent = fechadoIni ? '▸' : '▾';
        if (temNaFrente) temNoProjeto = true;
      });
      cartao.classList.toggle('d-none', ativo && !temNoProjeto);
      const fechadoProj = ativo ? !temNoProjeto : this.projetosFechados.has(projId);
      cartao.querySelector('.iniciativas-projeto')?.classList.toggle('d-none', fechadoProj);
      const setaProj = cartao.querySelector('.seta-projeto');
      if (setaProj) setaProj.textContent = fechadoProj ? '▸' : '▾';
      if (temNoProjeto) algum = true;
    });
    el.querySelector('[data-filtro-vazio]')?.classList.toggle('d-none', !ativo || algum);
  },

  /**
   * Abre/recolhe a tela inteira até o nível pedido. Sempre parte do zero (os
   * dois conjuntos limpos), senão um item recolhido à mão antes sobreviveria ao
   * clique e o nível escolhido não seria o que a tela mostra.
   */
  aplicarNivel(nivel, projetos) {
    this.projetosFechados.clear();
    this.iniciativasFechadas.clear();
    if (nivel !== 'ACOES') {
      // Frentes e Projetos escondem as ações; Projetos esconde também as
      // frentes. Recolher a iniciativa é justamente o que oculta as ações dela.
      projetos.forEach((p) => {
        (p.iniciativas || []).forEach((i) => this.iniciativasFechadas.add(i.id));
        if (nivel === 'PROJETOS') this.projetosFechados.add(p.id);
      });
    }
    this.carregar();
  },

  /**
   * Panorama de um conjunto de ações: barra da média, o percentual e quantas
   * estão atrasadas. É o MESMO bloco no projeto e na iniciativa — escritos
   * separados, os dois níveis divergiriam na primeira mudança de regra (o
   * "atrasada(s)" do projeto já contava por status, e a iniciativa não contava
   * nada). A média é aritmética simples entre as ações, como sempre foi no
   * projeto: ponderar por esforço exigiria um peso que o cadastro não tem.
   *
   * Ação CANCELADA fica fora da conta — no numerador E no denominador. Ela não
   * é trabalho parado em 0%: é trabalho que não será feito, e contá-la afundava
   * o percentual da frente por algo que ninguém vai executar (com uma ação
   * pronta e outra cancelada, a frente mostrava 50%). É a mesma regra que a
   * Consolidacao já aplica ao status e ao prazo do projeto e da frente.
   */
  panorama(acoes, marcaMedia, marcaBarra, classe = '', titulo = 'Progresso médio das ações') {
    const contam = acoes.filter((a) => a.status !== 'CANCELADO');
    const media = contam.length
      ? Math.round(contam.reduce((s, a) => s + Number(a.progresso), 0) / contam.length)
      : 0;
    // O antigo "N atrasada(s)" saiu daqui: o resumo por situação, no cabeçalho,
    // diz a mesma coisa com o percentual junto — e dizer duas vezes obrigava a
    // conferir se os dois números batiam.
    return `<div class="d-flex align-items-center gap-2 mt-1 panorama-execucao ${classe}">
      <div class="faixa-progresso flex-grow-1" title="${Modal.esc(titulo)}">
        <span ${marcaBarra} style="width:${media}%"></span>
      </div>
      <span class="valor-progresso" ${marcaMedia}>${media}%</span>
    </div>`;
  },

  /**
   * Resumo por situação: um selo por situação PRESENTE, com a contagem e o
   * percentual sobre o total de ações daquele nível.
   *
   * Vai no cabeçalho do projeto e no da frente de trabalho, com o mesmo código:
   * a pergunta é a mesma nos dois — "como está a execução daqui?" —, e escritos
   * separados os dois níveis divergiriam na primeira mudança de regra, como já
   * aconteceu com o panorama antes de ele virar um bloco só.
   *
   * A situação que não aparece **não é mostrada com zero**: numa fila de sete
   * selos, seis deles em zero, o único que importa fica escondido no meio. Vale
   * também para o projeto com `apenas`: sem ação atrasada, nenhum selo — a
   * ausência é a boa notícia, e um "Atrasada: 0 (0%)" em toda linha treinaria o
   * olho a pular justamente o selo que importa quando ele deixar de ser zero.
   *
   * `apenas` limita quais situações entram. O PROJETO usa isso para mostrar só
   * o atraso: no nível de cima a pergunta é uma — "o que está fora do prazo, e
   * quanto isso é do todo?". A distribuição inteira é da frente de trabalho,
   * onde ela cabe num punhado de ações e ainda se lê.
   *
   * O percentual é arredondado e por isso pode somar 99% ou 101% — a contagem é
   * que manda, e o `title` traz "N de T ações" para quem precisa do número
   * exato. Fingir uma soma redonda exigiria distribuir sobra entre as fatias, o
   * que faria um selo mostrar um percentual que não é o dele. O denominador é
   * sempre o TOTAL do nível, mesmo com `apenas`: o percentual do atraso é sobre
   * todas as ações criadas, não sobre as que sobraram do filtro.
   */
  resumoStatus(acoes, apenas = null) {
    const total = (acoes || []).length;
    if (!total) return '';
    return ORDEM_RESUMO
      .filter((st) => !apenas || apenas.includes(st))
      .map((st) => [st, acoes.filter((a) => a.status === st).length])
      .filter(([, n]) => n > 0)
      .map(([st, n]) => {
        const [rot] = STATUS_ACAO[st] || [st];
        const pct = Math.round((n * 100) / total);
        // A cor vem por CLASSE (`st-…`), nunca por `style`: o mesmo selo é
        // desenhado dentro do popover, cujo conteúdo passa pelo sanitizador do
        // Bootstrap — ele descarta `style`, e as cores sumiriam só de lá.
        return `<span class="selo-resumo st-${st}"
          title="${Modal.esc(rot)}: ${n} de ${total} ação(ões)">
          <span class="ponto-resumo"></span>${Modal.esc(rot)}: ${n} (${pct}%)</span>`;
      }).join('');
  },

  /**
   * O conteúdo do popover de resumo: uma linha por situação, com o NOME à
   * esquerda e a contagem com o percentual à direita.
   *
   * Vale para o projeto e para a frente — a diferença é só o conjunto de ações
   * que entra. Aqui aparecem TODAS as situações presentes, inclusive no
   * projeto, onde o cabeçalho mostra só o atraso: o selo responde "tem atraso?"
   * de relance e o popover responde "e o resto?" para quem parar em cima.
   *
   * Alinhado em coluna de propósito: em linha corrida, o olho procurava o
   * número no meio do texto de cada situação, e os números são justamente o que
   * se compara entre as linhas.
   */
  conteudoPopover(acoes, extra = null) {
    const linhaExtra = extra
      ? `<div class="total-resumo"><span>${Modal.esc(extra[0])}</span><span>${Modal.esc(extra[1])}</span></div>`
      : '';
    const total = (acoes || []).length;
    if (!total) {
      return `<div class="text-muted small">Nenhuma ação aqui ainda.</div>${linhaExtra}`;
    }
    const linhas = ORDEM_RESUMO
      .map((st) => [st, acoes.filter((a) => a.status === st).length])
      .filter(([, n]) => n > 0)
      .map(([st, n]) => {
        const [rot] = STATUS_ACAO[st] || [st];
        const pct = Math.round((n * 100) / total);
        return `<div class="linha-resumo st-${st}">
          <span class="nome-status"><span class="ponto-resumo"></span>${Modal.esc(rot)}</span>
          <span class="qtd-status">${n} (${pct}%)</span>
        </div>`;
      }).join('');
    return `${linhas}<div class="total-resumo"><span>Total</span><span>${total} ação(ões)</span></div>${linhaExtra}`;
  },

  /**
   * Liga os popovers do resumo, um por título (projeto e frente).
   *
   * O conteúdo é montado AQUI e passado por opção, não por `data-bs-content`:
   * no atributo ele precisaria ser escapado duas vezes (é HTML dentro de HTML),
   * e a primeira aspa de um título com aspas quebraria a marcação.
   *
   * As instâncias antigas são DESCARTADAS a cada pintura: a seção se repinta e
   * os elementos antigos saem do documento, mas o balão que o Bootstrap pendura
   * no `<body>` fica — sem o `dispose`, uma tarde de uso deixa dezenas deles
   * empilhados fora da tela.
   */
  /**
   * A pilha de cabeçalhos: app → Projetos → projeto → as frentes percorridas.
   *
   * Cada degrau precisa saber a altura do de cima, e a do PROJETO varia entre
   * cartões (o selo de atraso, o "Prioritário", o nome que quebra em duas
   * linhas no celular) — por isso a medida é POR CARTÃO, guardada numa variável
   * do próprio cartão, e não uma só para a seção. Uma média erraria em todos os
   * cartões menos num.
   *
   * As frentes EMPILHAM (decisão do cliente): dentro do projeto, cada cabeçalho
   * de frente fica grudado até o bloco do projeto acabar, deslocado pela soma
   * dos cabeçalhos de frente acima dele (`--desloca-frente`, por frente). Quem
   * permite isso é o `display: contents` da `.iniciativa` no CSS — o limite do
   * sticky passa a ser o bloco inteiro de frentes, não a caixa de cada uma. O
   * projeto seguinte varre a pilha: o cabeçalho dele é limitado ao próprio
   * cartão e usa o mesmo `top` dos demais, então substitui em vez de empilhar.
   *
   * O observador é trocado a cada pintura: o cartão anterior já saiu do
   * documento, e observá-lo seria medir o que ninguém vê.
   */
  observadoresProjeto: [],

  medirCabecalhosProjeto(el) {
    this.observadoresProjeto.forEach((o) => o.disconnect());
    this.observadoresProjeto = [];
    el.querySelectorAll('[data-projeto]').forEach((cartao) => {
      const cab = cartao.querySelector('.projeto-cabeca-fixa');
      if (!cab) return;
      const frentes = [...cartao.querySelectorAll('.iniciativa-cabeca')];
      const medir = () => {
        // Cartão recolhido ou seção escondida medem zero, e zero aqui empilharia
        // o cabeçalho da frente por cima do do projeto.
        const h = Math.round(cab.getBoundingClientRect().height);
        if (h) cartao.style.setProperty('--altura-projeto', `${h}px`);
        // O z-index DESCE a cada frente (14, 13, …) para a que sai no fim do
        // bloco deslizar por BAIXO das de cima — sempre abaixo do cabeçalho do
        // projeto (15) e, com o piso 1, sempre acima dos cartões de ação.
        let soma = 0;
        frentes.forEach((f, i) => {
          f.style.setProperty('--desloca-frente', `${soma}px`);
          f.style.zIndex = String(Math.max(1, 14 - i));
          soma += Math.round(f.getBoundingClientRect().height);
        });
      };
      medir();
      const ro = new ResizeObserver(medir);
      ro.observe(cab);
      // A altura de cada frente também varia (nome que quebra, selo de atraso):
      // mudou uma, as de baixo reempilham.
      frentes.forEach((f) => ro.observe(f));
      this.observadoresProjeto.push(ro);
    });
  },

  popoversResumo: [],

  ligarPopoversResumo(el, conteudos) {
    this.popoversResumo.forEach((p) => p.dispose());
    this.popoversResumo = [];
    if (!window.bootstrap?.Popover) return;
    el.querySelectorAll('[data-popover-resumo]').forEach((alvo) => {
      const html = conteudos.get(alvo.dataset.popoverResumo);
      if (!html) return;
      this.popoversResumo.push(new bootstrap.Popover(alvo, {
        content: html,
        html: true,
        // `focus` junto do `hover` para quem navega por teclado — e `container:
        // body` porque o cartão do projeto tem `overflow` próprio, que cortaria
        // o balão pela metade.
        trigger: 'hover focus',
        placement: 'bottom',
        container: 'body',
        customClass: 'popover-resumo',
      }));
    });
  },

  // Período escolhido no calendário; textos antigos (prazo/quando_) seguem valendo
  /**
   * Hoje em ISO, pelo relógio LOCAL. `toISOString()` devolve UTC, e às 21h no
   * Brasil ele já está no dia seguinte: a repetição nasceria começando amanhã,
   * e o erro só apareceria à noite.
   */
  hojeISO() {
    const d = new Date();
    const dois = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
  },

  periodo(inicio, fim, legado) {
    const br = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : null);
    const de = br(inicio);
    const ate = br(fim);
    if (de && ate) return `${de} a ${ate}`;
    if (de) return `a partir de ${de}`;
    if (ate) return `até ${ate}`;
    return legado || null;
  },

  /* ── Modo TABELA ──────────────────────────────────────────────────────────
   * Uma linha por ação, com as CINCO perguntas do método como está em uso
   * nesta casa: o quê, como, quem, quando e ganhos. "Onde" e "Por quê" não
   * entram — saíram do formulário há tempos e só sobrevivem em registros
   * antigos (`camposAcao` os guarda em campos ocultos); dar-lhes coluna fixa
   * ensinaria um método que ninguém pratica aqui.
   *
   * Projeto e frente viram LINHAS DE GRUPO em vez de colunas repetidas: a
   * estrutura continua legível e cada ação não carrega dois textos longos que
   * se repetem a cada linha.
   *
   * A linha leva os mesmos atributos do cartão da lista — `data-card-acao`,
   * `data-cadeado`, `data-status`, `data-quem`. É o que mantém o cadeado de
   * edição concorrente (`cadeado.js` acha o alvo por `closest`) e a pesquisa
   * funcionando sem uma segunda implementação.
   */
  tabela5w2h(projetos) {
    // Colunas de conteúdo que o título do grupo atravessa: O quê, Como, Quem,
    // Quando e Ganhos. Fora delas ficam o Progresso — que o grupo usa para a
    // média, alinhada com a das ações — e as ações da linha.
    const colunasDoConteudo = 5;
    // ── O recuo é de COLUNA, não de texto (pedido do cliente, 2026-11-09) ──
    // Duas colunas estreitas e vazias à esquerda: o projeto atravessa as duas,
    // a frente deixa uma e a ação deixa as duas. O degrau passa a ser estrutura
    // da tabela, e não `padding` dentro da célula — com `padding`, o recuo
    // comia a largura da frase e o texto de uma ação longa quebrava mais cedo
    // que o da frente ao lado. Assim a coluna "O quê" das ações é uma coluna de
    // verdade: começa no mesmo ponto em toda a tabela, e o que se desloca é a
    // célula, não o conteúdo dela.
    const RECUOS = 2;
    const celulaRecuo = '<td class="col-recuo"></td>';
    // Mapa escolha → "H1 · Aonde Jogar · Eficiência — frase…", montado UMA vez
    // por pintura: `opcoesCascata` percorre horizontes, drivers e eixos a cada
    // chamada, e chamá-lo por frente faria isso dezenas de vezes na mesma
    // tabela.
    const rotuloCascata = new Map((this.cascata ? this.opcoesCascata() : [])
      .filter((o) => o.valor !== '')
      .map((o) => [String(o.valor), o.rotulo]));
    // Só para as ações ÓRFÃS, que não têm id para entrar nos conjuntos de
    // recolhimento. O resto da tabela lê os conjuntos, como a lista.
    const nivel = this.nivelAtual(projetos);
    const corpo = projetos.map((p) => {
      const acoes = p.desdobramentos || [];
      const porFrente = new Map((p.iniciativas || []).map((i) => [Number(i.id), i]));
      // O grupo mostra o quanto o projeto e a frente andaram — sem ela a tabela
      // obrigava a somar as linhas com o olho —, e mostra isso NA MESMA CÉLULA
      // das ações, a última (pedido do cliente, 2026-10-28). Antes o número
      // vinha logo depois do título, dentro de uma célula que atravessava a
      // tabela inteira: cada nível o exibia num ponto diferente da largura, e
      // comparar frente com ação, que é a leitura da reunião, obrigava a
      // procurá-lo em três lugares. As colunas do meio ficam vagas no grupo,
      // que é o que elas são — projeto e frente não têm "como" nem "quem".
      //
      // SÓ o número, sem barra (mesmo pedido): a barra ali media uma MÉDIA, e
      // duas barras empilhadas na mesma coluna — uma de média, outra do valor
      // de uma ação — se leem como a mesma grandeza. O número maior é o que dá
      // o destaque que a barra tentava dar.
      //
      // Dentro da célula ele começa onde a COLUNA começa — no mesmo ponto da
      // barra da ação e do rótulo "Progresso" (posição escolhida pelo cliente
      // a partir de uma imagem, no mesmo dia). As outras duas posições já
      // tentadas, e por que esta ficou, estão em `pct-grupo`, no CSS.
      const linhaGrupo = (classe, marca, titulo, lista, chave, extra = '', acoesLinha = '',
        recolhida = false, alterna = '', aberta = true) => {
        const media = this.mediaProgresso(lista);
        // Quantas colunas de recuo vêm ANTES do título. Sai da classe porque é
        // ela que já diz o nível — um parâmetro a mais para repetir a mesma
        // informação é um a mais para alguém passar errado.
        const recuo = classe === 'g-proj' ? 0 : 1;
        return `
        <tr class="${classe}${recolhida ? ' linha-recolhida' : ''}"
          data-recolhida="${recolhida ? '1' : '0'}" ${marca}>
          ${celulaRecuo.repeat(recuo)}
          <td colspan="${colunasDoConteudo + RECUOS - recuo}"><span class="grupo-celula">
            ${alterna ? `<button type="button" class="seta-grupo d-print-none" ${alterna}
              aria-expanded="${aberta}" title="${aberta ? 'Recolher' : 'Abrir'} ${classe === 'g-proj' ? 'as frentes deste projeto' : 'as ações desta frente'}"
              >${aberta ? '▾' : '▸'}</button>` : ''}
            <span class="nome-grupo${alterna ? ' nome-grupo-alterna' : ''}" ${alterna}>${Modal.esc(titulo)}</span>
            <span class="badge text-bg-light border">${this.contaAcoes(lista.length)}</span>
            ${this.resumoStatus(lista, ['ATRASADO'])}${extra}</span></td>
          <td class="num col-progresso"><span class="celula-progresso">
            <span class="pct-grupo" data-media-grupo="${chave}">${media}%</span></span></td>
          <td class="col-acoes-plano">${acoesLinha}</td>
        </tr>`;
      };
      const linhas = (lista, recolhida = false) =>
        lista.map((a) => this.linhaTabela(a, recolhida)).join('');
      /* O que a linha da frente leva além do título (pedido do cliente,
       * 2026-10-28): onde ela está vinculada na Cascata, e o ✎ que edita esse
       * vínculo sem sair da tabela.
       *
       * O ✎ é o MESMO botão da lista — `data-editar-ini` + `data-proj` —, e por
       * isso não precisa de ouvinte novo: o que a lista liga por
       * `el.querySelectorAll` pega este também. Escrever um segundo caminho
       * para abrir o mesmo modal é como duas telas divergem na primeira
       * correção.
       *
       * O selo existe porque, sem ele, vincular a frente aqui não mudaria nada
       * na tela: a pessoa escolhe o horizonte, o modal fecha, a tabela volta
       * igual e não há como saber se gravou.
       *
       * E ele mostra a COORDENADA (horizonte · driver · eixo), não a frase da
       * escolha como na lista: é o que a pessoa foi ligar, cabe numa linha de
       * tabela e não repete o que a frase já diz. A frase inteira fica no
       * `title`. O rótulo sai do mesmo `opcoesCascata` que alimenta o modal —
       * duas montagens do mesmo nome divergiriam na primeira renomeação de
       * eixo.
       */
      const extraFrente = (ini) => {
        const escolha = ini.escolha_origem
          ? String(ini.escolha_origem).replace(/\s+/g, ' ').trim() : '';
        const rotulo = rotuloCascata.get(String(ini.cascata_id ?? ''));
        const coordenada = rotulo ? rotulo.split(' — ')[0] : '';
        // Sem a coordenada (cascata que não carregou, escolha apagada) ainda
        // há a frase: o vínculo existe e some do olho se o selo sumir junto.
        const visivel = coordenada
          || (escolha.length > 48 ? `${escolha.slice(0, 48)}…` : escolha);
        // Sem vínculo, o lugar do selo é de quem VINCULA — o par do × que
        // desvincula (pedido do cliente, 2026-11-02). Abre o mesmo formulário
        // do ✎, pelo próprio `data-editar-ini`: o campo da Cascata está lá.
        if (!visivel) {
          return App.podeEditar()
            ? ` <button type="button" class="btn-vincular-eixo"
                data-editar-ini="${ini.id}" data-proj="${p.id}"
                title="Vincular esta frente a um eixo da Cascata">+ eixo</button>`
            : '';
        }
        return `<span class="badge text-bg-light border cascata-frente"
          title="Escolha da Cascata que esta frente executa: ${
  Modal.esc(coordenada ? `${coordenada} — ${escolha}` : escolha)}"
          >↳ ${Modal.esc(visivel)}${App.podeEditar() ? `<button type="button"
            class="desvincular-cascata" data-desvincular-ini="${ini.id}" data-proj="${p.id}"
            title="Desvincular esta frente da escolha da Cascata"
            aria-label="Desvincular da Cascata">×</button>` : ''}</span>`;
      };
      /* A coluna de AÇÕES da tabela (pedido do cliente, 2026-11-02).
       *
       * Os três níveis ganham o que a lista já oferecia, e os botões são os
       * MESMOS da lista — mesmos `data-`, mesmos ouvintes (`data-nova-ini`,
       * `data-editar-proj`, `data-excluir-proj`, `data-nova-acao`,
       * `data-editar-ini`, `data-excluir-ini`, `data-editar-desd`,
       * `data-excluir-desd`). Com isso vêm de graça, e sem segunda
       * implementação, as confirmações de exclusão com a conta dos vínculos,
       * o cadeado de edição concorrente e o reagendamento da ação recorrente.
       *
       * Ícone e não texto: a coluna repete em toda linha de uma tabela densa,
       * e "+ Frente ✎ ×" em cada uma empurraria as colunas de conteúdo para
       * fora da tela. O que cada botão faz está no `title` e no `aria-label`.
       */
      const botao = (attrs, icone, titulo, classe = 'btn-outline-secondary') => `
        <button type="button" class="btn btn-sm ${classe} botao-linha-plano" ${attrs}
          title="${Modal.esc(titulo)}" aria-label="${Modal.esc(titulo)}">${icone}</button>`;
      const acoesProjeto = App.podeEditar() ? `
        ${botao(`data-nova-ini="${p.id}"`, '＋', `Nova frente de trabalho em «${p.titulo}»`, 'btn-outline-success')}
        ${botao(`data-editar-proj="${p.id}"`, '✎', `Editar o projeto «${p.titulo}»`)}
        ${botao(`data-excluir-proj="${p.id}"`, '×', `Excluir o projeto «${p.titulo}»`, 'btn-outline-danger')}` : '';
      const acoesFrente = (ini) => (App.podeEditar() ? `
        ${botao(`data-nova-acao="${ini.id}" data-proj="${p.id}"`, '＋', `Nova ação em «${ini.titulo}»`, 'btn-outline-success')}
        ${botao(`data-editar-ini="${ini.id}" data-proj="${p.id}"`, '✎',
    `Editar a frente «${ini.titulo}» — inclusive o eixo da Cascata que ela executa`)}
        ${botao(`data-excluir-ini="${ini.id}"`, '×', `Excluir a frente «${ini.titulo}»`, 'btn-outline-danger')}` : '');
      // O "Mostrar até" vale aqui também (pedido do cliente, 2026-11-09), e
      // pelo MESMO estado da lista: `projetosFechados` e `iniciativasFechadas`.
      // Um segundo estado só para a tabela faria o mesmo plano estar recolhido
      // num modo e aberto no outro — e a pessoa troca de modo justamente para
      // ver o mesmo de outro jeito.
      //
      // Recolhido é DESENHADO e escondido por classe (`linha-recolhida`), e
      // não omitido do HTML. Omitir seria mais simples e quebraria a pesquisa:
      // `filtrarTabela` varre as linhas que existem, e uma ação dentro de um
      // projeto recolhido não seria achada — a pessoa procuraria o que está
      // ali e leria "Nenhuma ação encontrada". Com a classe, o filtro reabre o
      // que casou, que é exatamente o que a lista já faz.
      //
      // A classe é PRÓPRIA, e não `d-none`: o filtro usa `d-none` para o que
      // não casou, e as duas razões de esconder se atropelariam — limpar a
      // pesquisa reabriria o que estava recolhido.
      const projFechado = this.projetosFechados.has(p.id);
      const frentes = (p.iniciativas || []).map((ini) => {
        const suas = ini.acoes || [];
        const iniAberta = !this.iniciativasFechadas.has(ini.id);
        return linhaGrupo('g-frente', `data-grupo-frente="${ini.id}"`, ini.titulo, suas,
          `FRENTE:${ini.id}`, extraFrente(ini), acoesFrente(ini), projFechado,
          suas.length ? `data-alterna-ini="${ini.id}"` : '', iniAberta)
          + linhas(suas, projFechado || this.iniciativasFechadas.has(ini.id));
      }).join('');
      // Ação sem frente existe no banco (`iniciativa_id` é anulável) e sumiria
      // da tabela se ela lesse só as listas aninhadas.
      const orfas = acoes.filter((a) => !a.iniciativa_id);
      // «Sem frente de trabalho» não tem id, então não cabe nos conjuntos: ela
      // segue o NÍVEL derivado. Sem isto, "Mostrar até Frentes" recolheria as
      // ações de toda frente e deixaria as órfãs à vista — o botão diria uma
      // coisa e a tabela mostraria outra. Uma chave sintética no conjunto
      // resolveria o desenho, mas desacertaria o botão num projeto sem frente
      // nenhuma, onde `nivelAtual` não tem frente para olhar.
      const orfasFechadas = projFechado || nivel === 'FRENTES' || nivel === 'PROJETOS';
      return linhaGrupo('g-proj', `data-grupo-proj="${p.id}"`, p.titulo, acoes, `PROJETO:${p.id}`,
        p.classificacao === 'PRIORITARIO' ? '<span class="badge text-bg-warning">Prioritário</span>' : '',
        acoesProjeto, false, (p.iniciativas || []).length || acoes.length ? `data-alterna-proj="${p.id}"` : '', !projFechado)
        + frentes
        // «Sem frente de trabalho» não é uma frente: não há o que editar,
        // excluir, nem onde criar ação (a ação nasceria sem frente de novo).
        + (orfas.length
          ? linhaGrupo('g-frente', 'data-sem-frente', 'Sem frente de trabalho', orfas,
            `ORFAS:${p.id}`, '', '', projFechado)
            + linhas(orfas, orfasFechadas)
          : '');
    }).join('');

    return `<div class="table-responsive caixa-tabela-5w2h">
      <table class="table table-sm align-middle tabela-5w2h${this.quebraAtual() ? ' quebra-linhas' : ''}">
        <thead><tr>
          <!-- As duas colunas do recuo, sem rótulo: elas não são conteúdo, são
               a hierarquia desenhada como estrutura. -->
          <th class="col-recuo"></th><th class="col-recuo"></th>
          <!-- Sem coluna "Situação": o selo mora debaixo da data, junto com a
               prioridade (pedido do cliente, 2026-11-03). -->
          <th>O quê</th><th>Como</th><th>Quem</th>
          <th>Quando</th><th>Ganhos</th><th>Progresso</th>
          <!-- Sem rótulo, como na tabela de Metas: escrever "Ações" aqui
               colidiria com a AÇÃO do método, que é o que as linhas são. -->
          <th class="col-acoes-plano"></th>
        </tr></thead>
        <tbody>${corpo}</tbody>
      </table>
    </div>`;
  },

  linhaTabela(a, recolhida = false) {
    const [rotulo, classe] = STATUS_ACAO[a.status] || [a.status, 'text-bg-light'];
    const [rotPrio, , corPrio] = PRIORIDADES[a.prioridade] || PRIORIDADES.MEDIA;
    const cancelada = a.status === 'CANCELADO';
    const pct = cancelada ? 0 : a.progresso;
    const prazo = this.periodo(a.data_inicio, a.data_fim, a.quando_);
    const selos = (Number(a.comentarios) || 0) + (Number(a.anexos) || 0);
    // Sempre com os DOIS centavos: `toLocaleString` sozinho corta o zero à
    // direita e R$ 1.500,50 saía como "R$ 1.500,5", que não é dinheiro.
    const ganhos = (a.quanto === null || a.quanto === undefined || a.quanto === '')
      ? '—'
      : `R$ ${Number(a.quanto).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    return `<tr class="linha-5w2h${recolhida ? ' linha-recolhida' : ''}"
      data-recolhida="${recolhida ? '1' : '0'}"
      data-card-acao="${a.id}" data-cadeado="desdobramento:${a.id}"
      data-status="${a.status}" data-quem="${Modal.esc(this.chaveQuem(a))}" data-sem-dono="${a.quem_usuario_id ? '' : 1}">
      <!-- As duas colunas de recuo: a ação é o nível mais fundo e deixa as
           duas vazias. Ver RECUOS, em tabela5w2h. (Sem crases neste
           comentário: ele vive dentro de um template literal.) -->
      <td class="col-recuo"></td><td class="col-recuo"></td>
      <td class="col-oque">${Modal.esc(a.o_que)}
        ${selos ? `<span class="clipe-5w2h" title="${a.comentarios} comentário(s), ${a.anexos} anexo(s)">📎 ${selos}</span>` : ''}</td>
      <td class="corta" title="${Modal.esc(a.como || '')}">${Modal.esc(a.como || '')}</td>
      <td>${a.quem
    ? Modal.esc(a.quem)
    : '<span class="selo-sem-usuario" title="Ninguém responde por esta ação: ela não entra em cobrança nenhuma">Sem usuário</span>'}</td>
      <!-- Data, situação e prioridade na MESMA célula, uma embaixo da outra
           (pedido do cliente, 2026-11-03): é o que apagou a coluna "Situação"
           e deu lugar à prioridade sem abrir uma nona coluna.
           A prioridade sai do mesmo mapa PRIORIDADES do cartão da lista, pela
           cor de TEXTO medida (a terceira) — a da faixa do cartão não tem
           contraste para letra miúda. -->
      <td class="col-quando">
        <div class="num">${prazo ? Modal.esc(prazo) : '—'}</div>
        ${this.resumoDatas(a) ? `<div class="small text-muted selo-datas"
          title="Esta ação acontece em datas específicas; a tela mostra a que está em aberto"
          >${Modal.esc(this.resumoDatas(a))}</div>` : ''}
        <div class="selos-quando"><span class="badge ${classe}">${rotulo}</span>
          <span class="selo-prioridade" style="color:${corPrio}"
            title="Prioridade ${rotPrio}">${rotPrio}</span></div>
      </td>
      <!-- col-ganhos para a célula ser achada por NOME. A bateria a lia por
           índice (children[5]), e quando a coluna da situação saiu o índice
           passou a cair no "Progresso": a prova dos centavos ficou vermelha
           falando de dinheiro quando lia um percentual. -->
      <td class="num col-ganhos">${ganhos}</td>
      <!-- O percentual se ajusta AQUI (pedido do cliente, 2026-10-28). Era
           leitura: a barra arrastável tinha ficado só na lista, para não
           convidar ao arraste enquanto se lê uma tabela densa. Quem conduz a
           reunião pela tabela precisava trocar de modo a cada ação para mexer
           num número — e era o número que a reunião mais mexe.
           É o MESMO controle da lista, com os mesmos marcadores de dados: o
           ligador é um só, e com ele vêm de graça as duas regras que ninguém
           lembra ao reescrever — chegar a
           100% conclui sem perguntar, e sair de 100% abre o pop-up que pergunta
           em que situação a ação fica. -->
      <td class="num col-progresso"><span class="celula-progresso">${App.podeEditar() && !cancelada ? `
        <input type="range" class="faixa-verde" min="0" max="100" step="5"
          style="--pct:${pct}%" value="${pct}"
          data-progresso="${a.id}" data-proj="${a.projeto_id}"
          title="Arraste para ajustar o progresso" aria-label="Progresso da ação">
        <span class="valor-progresso" data-rotulo="${a.id}">${pct}%</span>`
    : `<span class="faixa-progresso ${cancelada ? 'inativa' : ''}"
          title="${cancelada ? 'Ação cancelada — sem progresso e fora da média' : `${pct}%`}"><span
          style="width:${pct}%"></span></span>
        <span class="valor-progresso ${cancelada ? 'inativo' : ''}">${pct}%</span>`}</span></td>
      <!-- Editar e excluir a AÇÃO, com os mesmos marcadores da lista
           (pedido do cliente, 2026-11-02): daqui saem o modal da ação e a
           exclusão com a conta dos vínculos, sem segunda implementação. -->
      <td class="col-acoes-plano">${App.podeEditar() ? `
        <button type="button" class="btn btn-sm btn-outline-secondary botao-linha-plano"
          data-editar-desd="${a.id}" data-proj="${a.projeto_id}"
          title="Editar a ação" aria-label="Editar a ação">✎</button>
        <button type="button" class="btn btn-sm btn-outline-danger botao-linha-plano"
          data-excluir-desd="${a.id}"
          title="Excluir a ação" aria-label="Excluir a ação">×</button>` : ''}</td>
    </tr>`;
  },

  /* ── Modo QUADRO ──────────────────────────────────────────────────────────
   * Uma coluna por situação, a ficha etiquetada com projeto › frente. A
   * pergunta que ele responde é "o que está travado?", sem filtro nenhum: a
   * coluna vermelha é a pauta da reunião e o tamanho de cada coluna é o
   * retrato do mês.
   *
   * A ORDEM não é a do enum: começa no atraso, porque é o que se procura, e
   * termina no concluído, que é o que já não se discute.
   *
   * "Cancelada" só ganha coluna quando existe alguma — uma coluna permanente
   * e vazia rouba um sexto da largura para dizer nada. Mas quando a pesquisa
   * pede situação "Cancelada", ela aparece de qualquer jeito: filtrar por algo
   * e receber um quadro vazio seria a tela mentindo.
   */
  ORDEM_QUADRO: ['ATRASADO', 'EM_ANDAMENTO', 'AGUARDANDO_VALIDACAO', 'PAUSADO',
    'NAO_INICIADO', 'CONCLUIDO'],

  quadroSituacao(projetos) {
    const todas = [];
    projetos.forEach((p) => {
      const porFrente = new Map((p.iniciativas || []).map((i) => [Number(i.id), i]));
      (p.desdobramentos || []).forEach((a) => {
        todas.push({ a, p, f: porFrente.get(Number(a.iniciativa_id)) || null });
      });
    });
    const colunas = [...this.ORDEM_QUADRO];
    if (todas.some((x) => x.a.status === 'CANCELADO') || this.filtroStatus === 'CANCELADO') {
      colunas.push('CANCELADO');
    }
    const corpo = colunas.map((st) => {
      const [rotulo] = STATUS_ACAO[st] || [st];
      const fichas = todas.filter((x) => x.a.status === st);
      // As duas situações AUTOMÁTICAS não recebem ficha: elas saem da
      // data-limite (`Consolidacao::sincronizarAtrasos` reescreve as duas a
      // cada leitura). Aceitar o arraste aqui gravaria uma situação que o
      // servidor desfaria no próximo carregamento, em silêncio — o pior modo
      // de falha que esta tela poderia ter.
      const automatica = !STATUS_MANUAIS.includes(st);
      return `<div class="coluna-quadro st-${st.toLowerCase()}${automatica ? ' so-leitura' : ''}"
        data-coluna="${st}" ${automatica ? '' : 'data-aceita-ficha'}>
        <header>
          <span class="nome-coluna">${rotulo}</span>
          <span class="conta-coluna" data-conta-coluna="${st}">${fichas.length}</span>
          ${automatica ? `<span class="dica-automatica"
            title="Esta situação sai da data-limite da ação e é recalculada a cada leitura: arrastar para cá não teria efeito."
            aria-label="Situação automática, calculada pela data-limite">auto</span>` : ''}
        </header>
        <div class="pilha-quadro">
          ${fichas.map(({ a, p, f }) => this.fichaQuadro(a, p, f)).join('')
    || '<p class="vazia-quadro">Nada aqui.</p>'}
        </div>
      </div>`;
    }).join('');
    return `<div class="quadro-situacao">${corpo}</div>`;
  },

  fichaQuadro(a, p, f) {
    const pct = a.status === 'CANCELADO' ? 0 : a.progresso;
    const prazo = this.periodo(a.data_inicio, a.data_fim, a.quando_);
    const selos = (Number(a.comentarios) || 0) + (Number(a.anexos) || 0);
    const podeArrastar = App.podeEditar();
    return `<article class="ficha-quadro" data-card-acao="${a.id}"
      data-cadeado="desdobramento:${a.id}" data-status="${a.status}"
      data-quem="${Modal.esc(this.chaveQuem(a))}" data-sem-dono="${a.quem_usuario_id ? '' : 1}" data-proj="${p.id}"
      ${podeArrastar ? 'data-arrastavel-quadro' : ''} tabindex="0">
      <span class="etiqueta-quadro">${Modal.esc(p.titulo)}${f ? ` › ${Modal.esc(f.titulo)}` : ''}</span>
      <span class="oque-quadro">${Modal.esc(a.o_que)}</span>
      <span class="rodape-quadro">
        ${a.quem ? Modal.esc(a.quem)
    : '<span class="selo-sem-usuario" title="Ninguém responde por esta ação: ela não entra em cobrança nenhuma">Sem usuário</span>'}
        ${prazo ? `<span class="quando-quadro">${Modal.esc(prazo)}</span>` : ''}
        ${this.resumoDatas(a) ? `<span class="quando-quadro"
          title="Esta ação acontece em datas específicas; a ficha mostra a que está em aberto"
          >${Modal.esc(this.resumoDatas(a))}</span>` : ''}
        ${selos ? `<span class="clipe-5w2h" title="${a.comentarios} comentário(s), ${a.anexos} anexo(s)">📎 ${selos}</span>` : ''}
      </span>
      <span class="rodape-quadro"><span class="faixa-progresso ${a.status === 'CANCELADO' ? 'inativa' : ''}"><span
        style="width:${pct}%"></span></span><span class="pct-quadro">${pct}%</span></span>
    </article>`;
  },

  /** A pesquisa no quadro: esconde fichas e reconta cada coluna. */
  filtrarQuadro(el) {
    const c = this.criteriosFiltro();
    let algum = false;
    el.querySelectorAll('.coluna-quadro').forEach((col) => {
      let n = 0;
      col.querySelectorAll('[data-card-acao]').forEach((ficha) => {
        const bate = this.acaoBate(c, {
          quem: this.quemDoCartao(ficha), orfa: !!ficha.dataset.semDono,
          conteudo: this.normalizar(ficha.textContent),
          // No quadro a etiqueta da ficha JÁ traz projeto › frente, e ela
          // entra no `textContent` acima — não há título separado a casar.
          tituloIni: '', tituloProj: '',
          status: ficha.dataset.status,
          // O id do projeto vem no `data-proj` da ficha: a etiqueta tem o
          // TÍTULO, e dois projetos podem começar igual.
          proj: ficha.dataset.proj,
        });
        ficha.classList.toggle('d-none', c.ativo && !bate);
        if (bate) { n += 1; algum = true; }
      });
      const conta = col.querySelector('[data-conta-coluna]');
      if (conta) conta.textContent = c.ativo ? n : col.querySelectorAll('[data-card-acao]').length;
      const vazia = col.querySelector('.vazia-quadro');
      if (vazia) vazia.classList.toggle('d-none', false);
    });
    el.querySelector('[data-filtro-vazio]')?.classList.toggle('d-none', !c.ativo || algum);
  },

  /**
   * Arrastar a ficha entre colunas troca a situação.
   *
   * Grava pela rota do PROGRESSO, que já aceita um `status` opcional e o
   * encaminha pelo mesmo caminho do formulário — inclusive o reagendamento da
   * ação recorrente ao concluir. Um UPDATE cru de situação pularia essa regra:
   * a ação "concluía" e nunca mais reabria.
   *
   * Só as colunas MANUAIS recebem (`data-aceita-ficha`). As duas automáticas
   * não são alvo de soltura nenhum, e por isso o navegador nem desenha o
   * cursor de "pode soltar" sobre elas.
   *
   * É arraste de ponteiro (HTML5), que não existe no toque: no celular a ficha
   * se edita pelo duplo toque, como o cartão da lista. Trocar isso por arraste
   * por `pointerdown` é possível (é o que as fichas da nuvem fazem), mas é
   * bastante código para um gesto que a tela estreita quase não comporta —
   * cinco colunas não cabem lado a lado em 390px.
   */
  ligarQuadro(el, projetos) {
    if (!App.podeEditar()) return;
    const quadro = el.querySelector('.quadro-situacao');
    if (!quadro) return;

    el.querySelectorAll('.ficha-quadro[data-arrastavel-quadro]').forEach((ficha) => {
      ficha.addEventListener('pointerdown', (ev) => {
        if (ev.button !== undefined && ev.button !== 0) return;
        if (ev.target.closest('button, a, input, select, textarea, label')) return;

        const origem = { x: ev.clientX, y: ev.clientY };
        let ultimo = { x: ev.clientX, y: ev.clientY };
        let arrastando = false;
        let colAtual = null;
        let quadroAnim = null;
        /* O gesto é o mesmo no mouse e no dedo: passou de 8px, é arraste.
         *
         * Quem divide o trabalho com o navegador é o `touch-action: pan-y` da
         * ficha (no CSS): o movimento VERTICAL continua sendo do navegador — a
         * página rola normalmente com o dedo sobre uma ficha —, e o
         * HORIZONTAL, que é o que move ficha entre colunas, chega aqui. Essa
         * divisão precisa estar no CSS desde o começo: `touch-action` é lido
         * quando o gesto nasce, e apertá-lo depois não vale para o gesto em
         * curso. Foi o que se tentou antes, com um toque longo que mudava a
         * propriedade na hora: no dedo de verdade o navegador já teria levado
         * o gesto embora.
         *
         * Rolar o quadro de lado com o dedo continua existindo: o deslize no
         * fundo da coluna e no cabeçalho dela não passa por aqui. E, durante
         * o arraste, a borda puxa o quadro sozinha.
         *
         * Nada de `setPointerCapture`: os ouvintes vivem no `document`, que
         * recebe o movimento de qualquer jeito, e a captura numa ficha com
         * `pointer-events: none` faz o navegador parar de entregar os eventos
         * — o arraste morria no primeiro movimento, e só no mouse.
         */
        const comecar = () => {
          if (arrastando) return;
          arrastando = true;
          ficha.classList.add('arrastando');
          document.body.classList.add('arrastando-ficha');
          quadroAnim = requestAnimationFrame(rolar);
          atualizarAlvo(ultimo.x, ultimo.y);
        };

        const limparRealce = () => colAtual?.classList.remove('alvo');

        const atualizarAlvo = (x, y) => {
          // A ficha arrastada fica `pointer-events: none` pelo CSS, então o
          // ponto devolve o que está DEBAIXO dela — sem isso o alvo seria
          // sempre ela mesma.
          const sob = document.elementFromPoint(x, y);
          const col = sob?.closest('[data-aceita-ficha]') || null;
          if (col !== colAtual) limparRealce();
          colAtual = col;
          colAtual?.classList.add('alvo');
        };

        /**
         * Rolagem automática perto das bordas, nos DOIS eixos.
         *
         * A horizontal é a que o quadro exige e a nuvem não precisava: no
         * celular as colunas são mais largas que a tela, e sem isto só daria
         * para soltar a ficha na coluna vizinha — o atraso nunca alcançaria o
         * concluído, que está do outro lado.
         */
        const rolar = () => {
          const margem = 80;
          const passo = 16;
          const caixa = quadro.getBoundingClientRect();
          let dx = 0;
          if (ultimo.x < caixa.left + margem) {
            dx = -passo * (1 - Math.max(0, ultimo.x - caixa.left) / margem);
          } else if (ultimo.x > caixa.right - margem) {
            dx = passo * (1 - Math.max(0, caixa.right - ultimo.x) / margem);
          }
          if (dx) quadro.scrollLeft += dx;

          let dy = 0;
          const alt = window.innerHeight;
          if (ultimo.y < margem) dy = -passo * (1 - ultimo.y / margem);
          else if (ultimo.y > alt - margem) dy = passo * (1 - (alt - ultimo.y) / margem);
          if (dy) window.scrollBy(0, dy);

          if (dx || dy) atualizarAlvo(ultimo.x, ultimo.y);
          quadroAnim = requestAnimationFrame(rolar);
        };

        const mover = (e) => {
          const dist = Math.hypot(e.clientX - origem.x, e.clientY - origem.y);
          if (!arrastando) {
            if (dist < 8) return;
            comecar();
          }
          e.preventDefault();
          ultimo = { x: e.clientX, y: e.clientY };
          atualizarAlvo(e.clientX, e.clientY);
        };

        const encerrar = () => {
          document.removeEventListener('pointermove', mover);
          document.removeEventListener('pointerup', soltar);
          document.removeEventListener('pointercancel', encerrar);
          if (quadroAnim) cancelAnimationFrame(quadroAnim);
          ficha.classList.remove('arrastando');
          document.body.classList.remove('arrastando-ficha');
          limparRealce();
        };

        const soltar = async () => {
          const col = colAtual;
          const valeu = arrastando;
          encerrar();
          // Arrastar e soltar engole o clique que o navegador dispara em
          // seguida: sem isto, largar a ficha no mesmo lugar abriria a ação.
          if (valeu) {
            ficha.dataset.arrastou = '1';
            setTimeout(() => { delete ficha.dataset.arrastou; }, 60);
          }
          if (!valeu || !col) return;
          const id = Number(ficha.dataset.cardAcao);
          const acao = projetos.flatMap((p) => p.desdobramentos || [])
            .find((a) => Number(a.id) === id);
          // Devolver à mesma coluna não é operação: nada mudou, e um pedido ao
          // servidor aqui só gastaria uma recarga.
          if (!acao || acao.status === col.dataset.coluna) return;
          try {
            const resp = await App.api(`/api/desdobramentos/${id}/progresso`, {
              planejamento_id: this.plan.id,
              progresso: Number(acao.progresso) || 0,
              status: col.dataset.coluna,
            });
            this.avisarReagendamento(resp);
          } catch (e) {
            alert(e.message);
          }
          this.carregar();
        };

        document.addEventListener('pointermove', mover);
        document.addEventListener('pointerup', soltar);
        document.addEventListener('pointercancel', encerrar);
      });
    });
  },

  /**
   * A altura real do cabeçalho da tabela, para a faixa do projeto grudar
   * exatamente embaixo dele.
   *
   * Medida, e não adivinhada: o `thead` cresce com a fonte do sistema, com o
   * zoom do navegador e com qualquer coluna cujo rótulo quebre em duas linhas.
   * Com um valor fixo, a diferença vira fresta — e pela fresta passa a metade
   * de cima da linha que está rolando, encostada na faixa verde. É o mesmo
   * cuidado que `Diag.ligarCabecalhoFixo` tem com o cabeçalho da seção.
   *
   * O observador é trocado a cada pintura: a tabela anterior já saiu do
   * documento, e observá-la seria medir o que ninguém vê.
   */
  observadorThead: null,

  medirCabecalhoTabela(el) {
    this.observadorThead?.disconnect();
    this.observadorThead = null;
    const tabela = el.querySelector('.tabela-5w2h');
    const thead = tabela?.querySelector('thead');
    if (!thead) return;
    const medir = () => {
      const h = Math.round(thead.getBoundingClientRect().height);
      // Zero é tabela escondida (outro modo, outra seção): guardar zero faria
      // a faixa grudar por cima do cabeçalho na volta.
      if (h) tabela.style.setProperty('--altura-thead', `${h}px`);
    };
    medir();
    this.observadorThead = new ResizeObserver(medir);
    this.observadorThead.observe(thead);
  },

  /**
   * A pesquisa na tabela: esconde linhas, e o grupo que ficou sem nenhuma.
   *
   * Com pesquisa ativa, o RECOLHIMENTO sai da frente: procurar é querer ver o
   * que casou, esteja onde estiver. É o mesmo que a lista faz
   * (`fechadoIni = ativo ? !temNaFrente : …`), e sem isso uma ação dentro de
   * um projeto recolhido ficaria invisível para a pesquisa — a pessoa leria
   * "Nenhuma ação encontrada" procurando o que está ali.
   *
   * Limpa a pesquisa, o recolhimento volta sozinho: cada linha carrega
   * `data-recolhida`, escrito na pintura, e a restauração não depende de
   * recalcular estado nenhum aqui.
   */
  filtrarTabela(el) {
    const c = this.criteriosFiltro();
    el.querySelectorAll('.tabela-5w2h tbody tr[data-recolhida]').forEach((tr) =>
      tr.classList.toggle('linha-recolhida', !c.ativo && tr.dataset.recolhida === '1'));
    let algum = false;
    let grupoProj = null;
    let grupoFrente = null;
    let temProj = false;
    let temFrente = false;
    const fecharFrente = () => {
      if (grupoFrente) grupoFrente.classList.toggle('d-none', c.ativo && !temFrente);
    };
    const fecharProj = () => {
      if (grupoProj) grupoProj.classList.toggle('d-none', c.ativo && !temProj);
    };
    let tituloProj = '';
    let tituloIni = '';
    // Na tabela o projeto é CONTEXTO: a linha da ação não o carrega, quem o
    // diz é a linha de grupo acima dela. Guardá-lo ao passar por ela é o que
    // permite ao filtro de projeto decidir aqui pelo mesmo critério dos outros
    // dois modos.
    let projAtual = null;
    el.querySelectorAll('.tabela-5w2h tbody tr').forEach((tr) => {
      if (tr.classList.contains('g-proj')) {
        fecharFrente(); fecharProj();
        grupoProj = tr; temProj = false;
        grupoFrente = null; temFrente = false;
        tituloProj = this.normalizar(tr.querySelector('.nome-grupo')?.textContent || '');
        projAtual = tr.dataset.grupoProj;
        tituloIni = '';
        return;
      }
      if (tr.classList.contains('g-frente')) {
        fecharFrente();
        grupoFrente = tr; temFrente = false;
        tituloIni = this.normalizar(tr.querySelector('.nome-grupo')?.textContent || '');
        return;
      }
      const bate = this.acaoBate(c, {
        quem: this.quemDoCartao(tr), orfa: !!tr.dataset.semDono,
        conteudo: this.normalizar(tr.textContent),
        tituloIni, tituloProj, status: tr.dataset.status, proj: projAtual,
      });
      tr.classList.toggle('d-none', c.ativo && !bate);
      if (bate) { temFrente = true; temProj = true; algum = true; }
    });
    fecharFrente(); fecharProj();
    el.querySelector('[data-filtro-vazio]')?.classList.toggle('d-none', !c.ativo || algum);
  },

  /**
   * A média de progresso de um conjunto de ações.
   *
   * MESMA regra do `panorama` da lista: `CANCELADO` fica fora do numerador e
   * também do denominador. Uma ação cancelada puxando a média para baixo diria
   * que a frente anda mal por causa de trabalho que ninguém vai fazer.
   */
  mediaProgresso(acoes) {
    const valem = (acoes || []).filter((a) => a.status !== 'CANCELADO');
    if (!valem.length) return 0;
    return Math.round(valem.reduce((t, a) => t + (Number(a.progresso) || 0), 0) / valem.length);
  },

  // "ação(ões)" é como se escreve em formulário, não em tela. Com número à
  // frente, o plural se resolve sozinho — e o zero tem palavra própria.
  contaAcoes(n) {
    if (!n) return 'Nenhuma ação';
    return n === 1 ? '1 ação' : `${n} ações`;
  },

  // Bloco da iniciativa (frente de trabalho) com as ações dentro
  blocoIniciativa(p, ini) {
    const acoes = ini.acoes || [];
    const feitas = acoes.filter((a) => a.status === 'CONCLUIDO').length;
    const aberta = !this.iniciativasFechadas.has(ini.id);
    const cartoes = acoes.map((a) => this.cartaoAcao(p, ini, a)).join('');
    // Recolhida mostra só título e situação; o resto vai atrás da seta
    const chave = `ini-${ini.id}`;
    const detalhado = this.detalhesAbertos.has(chave);
    // Panorama da frente de trabalho, o mesmo do projeto um nível acima: média
    // do progresso das ações DELA e quantas estão atrasadas. Sem isto, saber
    // como vai uma iniciativa exigia somar as barras das ações com o olho — e,
    // com a iniciativa recolhida, não havia número nenhum.
    const panorama = this.panorama(acoes, `data-media-ini="${ini.id}"`, `data-barra-ini="${ini.id}"`,
      'panorama-iniciativa', 'Progresso médio das ações desta iniciativa');
    return `<div class="iniciativa mb-2" data-iniciativa="${ini.id}">
      <div class="d-flex align-items-center gap-2 flex-wrap iniciativa-cabeca" data-abrir-ini="${ini.id}">
        <span class="seta-iniciativa">${aberta ? '▾' : '▸'}</span>
        <strong class="small" data-popover-resumo="ini-${ini.id}"
          title="Situação das ações desta frente">${Modal.esc(ini.titulo)}</strong>
        <!-- Só o ATRASO, como no projeto: a pergunta é a mesma nos dois níveis
             e a distribuição inteira mora no popover do título, a um passar de
             mouse. Cinco selos por frente numa tela com várias viravam parede.
             O ms-auto está no grupo da direita para o título não esticar e
             empurrar o selo para longe do nome que ele resume.
             O selo de situação da frente ("Aberta") saiu daqui: a seta ao lado
             do nome já diz se ela está aberta ou recolhida, e a situação
             cadastrada segue no popover e no formulário de edição. -->
        ${this.resumoStatus(acoes, ['ATRASADO'])}
        <!-- A contagem fica na LINHA DO TÍTULO, e não atrás da seta: com a
             frente recolhida, saber quantas ações ela carrega é metade do que
             se pergunta numa reunião de acompanhamento. Atrás do detalhe, a
             resposta custava um clique por frente.
             "N ações" é o TOTAL atribuído à frente; o par concluídas/total
             continua no detalhe, onde há espaço para a barra ao lado. -->
        <span class="badge text-bg-light border conta-acoes"
          title="Ações atribuídas a esta frente de trabalho">${this.contaAcoes(acoes.length)}</span>
        <!-- Cada nível cria o SEU: o projeto cria frentes, a frente cria ações
             (pedido do cliente, 2026-10-27, com maquete). O botão na linha da
             frente já sabe em qual delas a ação entra — não há o que
             perguntar. O ✎ e o × seguem no detalhe: editar e excluir a frente
             são raros, e quatro botões aqui empurrariam o selo de atraso para
             fora da linha no celular. -->
        <span class="ms-auto d-flex align-items-center gap-2">
          ${App.podeEditar() ? `
            <button class="btn btn-sm btn-verde" data-nova-acao="${ini.id}" data-proj="${p.id}">+ Ação</button>` : ''}
          ${this.botaoMais(chave, detalhado)}
        </span>
      </div>
      <!-- Com a seta aberta, a leitura é: descrição da frente e, logo abaixo
           dela, a barra de progresso — ordem pedida pelo cliente -->
      ${ini.descricao ? `<div class="detalhe-item small text-muted mt-1 ${detalhado ? '' : 'd-none'}"
        data-detalhe="${chave}">${Modal.esc(ini.descricao)}</div>` : ''}
      <!-- De que decisão esta frente nasceu. Mora aqui, e não no cartão do
           projeto, desde que a escolha passou a ser da FRENTE: um projeto
           executa pedaços de mais de uma decisão, e a linha no projeto diria
           só a primeira delas. -->
      ${ini.escolha_origem ? `<div class="detalhe-item small text-muted mt-1 ${detalhado ? '' : 'd-none'}"
        data-detalhe="${chave}">↳ Escolha da cascata: “${Modal.esc(String(ini.escolha_origem).slice(0, 90))}”</div>` : ''}
      ${panorama}
      <div class="detalhe-item ${detalhado ? '' : 'd-none'}" id="detalhe-${chave}" data-detalhe="${chave}">
        <div class="d-flex align-items-center gap-2 flex-wrap mt-1">
          <span class="badge text-bg-light border" title="Ações concluídas">${feitas}/${acoes.length} ações</span>
          ${App.podeEditar() ? `
            <button class="btn btn-sm btn-outline-secondary" data-editar-ini="${ini.id}" data-proj="${p.id}"
              title="Editar iniciativa" aria-label="Editar iniciativa">✎</button>
            <button class="btn btn-sm btn-outline-danger" data-excluir-ini="${ini.id}"
              title="Excluir iniciativa" aria-label="Excluir iniciativa">×</button>` : ''}
        </div>
      </div>
      <!-- O respiro no topo é para o primeiro cartão não nascer colado no
           cabeçalho grudado — sem ele, o cartão e o título dividem a mesma
           linha visual no instante em que a barra trava. -->
      <div class="acoes-iniciativa pt-1 ${aberta ? '' : 'd-none'}">
        ${cartoes || '<div class="text-muted small">Nenhuma ação nesta iniciativa.</div>'}
      </div>
    </div>`;
  },

  cartaoAcao(p, ini, a) {
    const [rotulo, classe] = STATUS_ACAO[a.status] || [a.status, 'text-bg-light'];
    const [rotPrio, corPrio] = PRIORIDADES[a.prioridade] || PRIORIDADES.MEDIA;
    const prazo = this.periodo(a.data_inicio, a.data_fim, a.quando_);
    // O "Como" sai daqui: ele ganhou linha própria, logo abaixo do "o quê".
    // Os dois juntos são a ação — o que se faz e por onde —, e espremidos no
    // meio de sete metadados separados por ponto o caminho virava rodapé.
    const detalhes = [
      a.onde && `Onde: ${a.onde}`,
      a.por_que && `Por quê: ${a.por_que}`,
      // Sempre com os DOIS centavos: `toLocaleString` sozinho corta o zero à
      // direita e R$ 1.500,50 aparecia como "R$ 1.500,5", que não é como se
      // escreve dinheiro — e ainda parecia valor truncado.
      a.quanto !== null && a.quanto !== undefined
        && `Ganhos previstos: R$ ${Number(a.quanto).toLocaleString('pt-BR',
          { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    ].filter(Boolean).map(Modal.esc).join(' · ');
    const timeline = this.comentariosAbertos?.refTipo === 'DESDOBRAMENTO' && this.comentariosAbertos?.refId === a.id
      ? `<div id="comentarios-DESDOBRAMENTO-${a.id}" class="mt-2"></div>` : '';
    // As DUAS grades podem vencer em vários dias ("toda segunda e quinta",
    // "todo dia 5 e 20"), e por isso a montagem da frase é a mesma nas duas
    const diasGrade = this.diasDaAcao(a);
    const enumerar = (lista) => (lista.length > 1
      ? `${lista.slice(0, -1).join(', ')} e ${lista.at(-1)}`
      : String(lista[0] ?? ''));
    const repeticao = !diasGrade.length ? ''
      : a.recorrencia === 'SEMANAL'
        ? `toda ${enumerar(diasGrade.map(
          (d) => (DIAS_SEMANA.find(([v]) => v === d) || [, ''])[1].toLowerCase()))}`
        : a.recorrencia === 'MENSAL' ? `todo dia ${enumerar(diasGrade)}` : '';
    // Ação cancelada não tem progresso: 0% numa barra inativa, sem controle
    // para arrastar. Mesmo que o banco ainda guarde um valor antigo (linha
    // anterior à regra, corrigida pelo migrate), a tela mostra 0 — a ação está
    // fora das médias, e um "70%" ali contradizia o percentual da frente logo
    // acima. Sem o `data-progresso`, ela sai sozinha de `atualizarMedias`.
    const cancelada = a.status === 'CANCELADO';
    const pct = cancelada ? 0 : a.progresso;
    // Cinco linhas: situação+progresso+seta, o quê, como, metadados e o rodapé
    // de botões. As três últimas ficam atrás da seta.
    const chave = `acao-${a.id}`;
    const detalhado = this.detalhesAbertos.has(chave);
    // Prazo → Quem → Prioridade, nessa ordem: são as três perguntas que se faz
    // de um cartão de ação, e nessa sequência. O que sobra (repetição, onde,
    // por quê, quanto) segue na mesma linha, depois — tirá-los da tela para
    // cumprir a ordem seria perder informação que alguém digitou.
    const extras = [
      prazo && `<strong>Prazo:</strong> ${Modal.esc(prazo)}`,
      // Ação sem dono é DITA, nunca omitida. Enquanto a linha só aparecia com
      // `quem` preenchido, a ação órfã — a de quem saiu do cadastro sem que
      // ninguém assumisse a carteira — ficava visualmente idêntica a uma ação
      // bem atribuída, com o "Quem:" simplesmente ausente no meio de outros
      // seis metadados. Ela não é cobrada por e-mail de ninguém, e é
      // exatamente por isso que precisa gritar na tela.
      a.quem
        ? `<strong>Quem:</strong> ${Modal.esc(a.quem)}`
        : '<span class="selo-sem-usuario" title="Ninguém responde por esta ação:'
          + ' ela não entra em cobrança nenhuma">Sem usuário</span>',
      `<strong>Prioridade:</strong> ${rotPrio}`,
      repeticao && `<strong>Repete:</strong> ${repeticao}`,
      this.resumoDatas(a) && `<strong>Datas:</strong> ${Modal.esc(this.resumoDatas(a))}`,
      detalhes,
    ].filter(Boolean).join(' · ');
    return `<div class="card acao-card mb-2" style="--cor-prio:${corPrio}" data-card-acao="${a.id}"
      data-cadeado="desdobramento:${a.id}"
      data-status="${a.status}" data-quem="${Modal.esc(this.chaveQuem(a))}" data-sem-dono="${a.quem_usuario_id ? '' : 1}">
      <div class="card-body py-2 px-2">
        <!-- Linha 1: situação, progresso e o expandir. O selo e o chevron não
             encolhem (flex-shrink-0); quem cede largura é a barra, que é a
             única peça aqui que se lê por proporção e não por texto. -->
        <div class="d-flex align-items-center gap-2 linha-acao-topo">
          <span class="badge ${classe} flex-shrink-0">${rotulo}</span>
          ${App.podeEditar() && !cancelada ? `
          <input type="range" class="faixa-verde flex-grow-1" min="0" max="100" step="5"
            style="--pct:${pct}%" value="${pct}"
            data-progresso="${a.id}" data-proj="${p.id}"
            title="Arraste para ajustar o progresso" aria-label="Progresso da ação">
          <span class="valor-progresso" data-rotulo="${a.id}">${pct}%</span>` : `
          <div class="faixa-progresso flex-grow-1 ${cancelada ? 'inativa' : ''}"
            title="${cancelada ? 'Ação cancelada — sem progresso e fora da média' : `${pct}%`}">
            <span style="width:${pct}%"></span>
          </div>
          <span class="valor-progresso ${cancelada ? 'inativo' : ''}">${pct}%</span>`}
          ${this.botaoMais(chave, detalhado)}
        </div>
        <!-- Linha 2: o quê -->
        <div class="small fw-bold mt-2">${Modal.esc(a.o_que)}</div>
        <div class="detalhe-item ${detalhado ? '' : 'd-none'}" id="detalhe-${chave}" data-detalhe="${chave}">
          <!-- Linha 3: como -->
          ${a.como ? `<div class="small"><strong>Como:</strong> ${Modal.esc(a.como)}</div>` : ''}
          <!-- Linha 4: metadados -->
          ${extras ? `<div class="small text-muted mt-1">${extras}</div>` : ''}
          <!-- Linha 5: rodapé — conversa à esquerda, edição à direita. O
               ms-auto é o que segura a direita quando o grupo da esquerda é só
               um botão, e sobrevive à quebra de linha no celular. -->
          <div class="d-flex justify-content-between align-items-center gap-1 flex-wrap mt-2">
            ${this.botaoComentarios('DESDOBRAMENTO', a.id, a.comentarios, a.anexos)}
            ${App.podeEditar() ? `
              <span class="ms-auto d-flex gap-1">
                <button class="btn btn-sm btn-outline-secondary" data-editar-desd="${a.id}" data-proj="${p.id}"
                  title="Editar ação" aria-label="Editar ação">✎</button>
                <button class="btn btn-sm btn-outline-danger" data-excluir-desd="${a.id}"
                  title="Excluir ação" aria-label="Excluir ação">×</button>
              </span>` : ''}
          </div>
        </div>
        ${timeline}
      </div>
    </div>`;
  },

  async carregar() {
    const el = document.getElementById('secao-projetos');
    const params = App.contextoParams();
    if (!params) {
      el.innerHTML = '<div class="alert alert-info">Selecione o ciclo e o negócio no menu ☰.</div>';
      return;
    }
    // PLANO DE TRABALHO (áreas internas, 2026-12-05): só no Corporativo há mais de um plano — o da Direção
    // (o de sempre) e o de cada área. Nos negócios nada disso existe: a tela é a mesma de antes.
    this.areas = [];
    this.areaId = null;
    if (App.contexto.corporativo) {
      this.areas = (await App.api(`/api/areas?ciclo_id=${App.contexto.cicloId}`).catch(() => ({ areas: [] }))).areas || [];
      const salva = Number(App.lugarGuardado(this.LUGAR_AREA)) || null;
      const vale = (id) => this.areas.some((a) => a.id === id);
      if (salva && vale(salva)) this.areaId = salva;
      // Quem não vê a Direção só tem as áreas: abre na primeira delas.
      if (!this.areaId && !App.sessao.veTudo && this.areas.length) this.areaId = this.areas[0].id;
    }
    if (this.areaId) {
      this.plan = (await App.api(`/api/contexto?ciclo_id=${App.contexto.cicloId}&escopo=AREA&area_id=${this.areaId}`)).planejamento;
      App.planAtual = this.plan;
    } else {
      this.plan = await App.planejamento();
    }
    const [projetos, cascata, responsaveis, ideiasAcao, fatoresAcao, cruzamentosAcao,
      cenarioAcao, backlogAcao] = await Promise.all([
      App.api(`/api/projetos?planejamento_id=${this.plan.id}`),
      App.api(`/api/cascata?planejamento_id=${this.plan.id}`),
      App.api(`/api/responsaveis?planejamento_id=${this.plan.id}`),
      App.api(`/api/coleta/aguardando-acao?planejamento_id=${this.plan.id}`).catch(() => []),
      App.api(`/api/fatores/aguardando-acao?planejamento_id=${this.plan.id}`).catch(() => []),
      App.api(`/api/cruzamentos/aguardando-acao?planejamento_id=${this.plan.id}`).catch(() => []),
      App.api(`/api/cenario/aguardando-acao?planejamento_id=${this.plan.id}`).catch(() => []),
      // Quinta origem: o backlog da área (vazio fora dos planos de área)
      this.areaId ? App.api(`/api/backlog/aguardando-acao?planejamento_id=${this.plan.id}`).catch(() => []) : [],
    ]);
    // Uma fila só: a origem muda o selo e o campo que fecha o vínculo, não o
    // lugar onde a pendência aparece. Duas listas separadas fariam quem
    // acompanha o plano ter de olhar em dois lugares para a mesma pergunta —
    // "o que ainda não virou ação?".
    const pendentes = [
      ...ideiasAcao.map((i) => ({ ...i, origem: 'COLETA', chave: `c${i.id}` })),
      ...fatoresAcao.map((f) => ({ ...f, chave: `f${f.id}` })),
      ...cruzamentosAcao.map((c) => ({ ...c, chave: `x${c.id}` })),
      // A chave é por ORIGEM, não pelo id: `cenario_item` e `fator` numeram
      // separado, e sem o prefixo dois registros diferentes disputariam a
      // mesma linha da fila — o "Virar ação" abriria a pendência errada.
      ...cenarioAcao.map((c) => ({ ...c, chave: `n${c.id}` })),
      ...backlogAcao.map((b) => ({ ...b, chave: `b${b.id}` })),
    ];
    this.cascata = cascata;
    this.responsaveis = responsaveis;
    this.projetos = projetos;   // guardado para o seletor de iniciativa ao converter ideias

    // O conteúdo de cada popover, montado ANTES da pintura e guardado por
    // chave: o balão do projeto resume as ações de TODAS as frentes, e o de
    // cada frente, as dela — a mesma regra do selo do cabeçalho.
    const conteudos = new Map();
    projetos.forEach((p) => {
      conteudos.set(`proj-${p.id}`, this.conteudoPopover(p.desdobramentos || []));
      (p.iniciativas || []).forEach((ini) => {
        // A situação da frente vem no rodapé do balão dela: saiu do cabeçalho
        // a pedido, e sem lugar nenhum ela deixaria de existir na tela. Ela é
        // DERIVADA das ações (Consolidacao) — todas concluídas fecham a frente.
        const [rot] = STATUS_INICIATIVA[ini.status] || [ini.status];
        conteudos.set(`ini-${ini.id}`, this.conteudoPopover(ini.acoes || [], ['Frente', rot]));
      });
    });

    const cartoes = projetos.map((p) => {
      // O prazo é consequência das ações: menor início e maior fim entre elas
      const detalhes = [
        p.ano && `<strong>Ano:</strong> ${p.ano}`,
        p.responsavel && `<strong>Responsável:</strong> ${Modal.esc(p.responsavel)}`,
        this.periodo(p.data_inicio, p.data_fim, p.prazo)
          && `<strong>Prazo (das ações):</strong> ${Modal.esc(this.periodo(p.data_inicio, p.data_fim, p.prazo))}`,
      ].filter(Boolean).join(' · ');
      const descricao = p.descricao
        ? `<div class="small text-muted texto-fator mt-1">${Modal.esc(p.descricao)}</div>` : '';

      const iniciativas = (p.iniciativas || []).map((ini) => this.blocoIniciativa(p, ini)).join('');

      const timelineProjeto = this.comentariosAbertos?.refTipo === 'PROJETO' && this.comentariosAbertos?.refId === p.id
        ? `<div id="comentarios-PROJETO-${p.id}" class="mt-2"></div>` : '';

      // Panorama do projeto: soma no cabeçalho o que está dentro dele
      const acoes = p.desdobramentos || [];
      const concluidas = acoes.filter((a) => a.status === 'CONCLUIDO').length;
      const aberto = !this.projetosFechados.has(p.id);

      // Recolhido mostra só título, situação e a barra; o resto atrás da seta
      const chave = `proj-${p.id}`;
      const detalhado = this.detalhesAbertos.has(chave);
      return `<div class="card mb-3" data-projeto="${p.id}" data-cadeado="projeto:${p.id}">
        <div class="card-body">
          <!-- A linha do título GRUDA, um degrau abaixo do cabeçalho de
               Projetos: é ela que diz de qual projeto são as frentes e as ações
               que estão passando. Sem isso, três telas de rolagem adiante o
               nome do projeto já tinha ido embora. -->
          <div class="d-flex align-items-center gap-2 flex-wrap projeto-cabeca-fixa">
            <div class="projeto-cabeca flex-grow-1" data-abrir-proj="${p.id}" role="button" tabindex="0">
              <span class="seta-projeto">${aberto ? '▾' : '▸'}</span>
              <strong data-popover-resumo="proj-${p.id}"
                title="Situação das ações deste projeto">${Modal.esc(p.titulo)}</strong>
              ${p.classificacao === 'PRIORITARIO' ? '<span class="badge text-bg-warning ms-1">Prioritário</span>' : ''}
              <!-- UM selo, e é o do atraso: quantas ações estão fora do prazo e
                   quanto isso é do total criado (todas as frentes somadas). O
                   selo de situação do projeto saiu daqui — ele dizia "Atrasado"
                   ao lado de "Atrasada: 1 (20%)", a mesma notícia duas vezes,
                   uma delas sem o tamanho. A situação agregada continua no
                   cadastro do projeto e a média, na barra logo abaixo.
                   A distribuição inteira fica na frente de trabalho, onde ela
                   cabe num punhado de ações e ainda se lê.
                   Sem ação atrasada, nenhum selo: a ausência é a boa notícia. -->
              ${this.resumoStatus(acoes, ['ATRASADO'])}
              ${this.seloImpedimento(p.impedimento)}
            </div>
            <!-- Os DOIS botões de criar ficam aqui, na linha do título do
                 projeto, à direita (pedido do cliente, 2026-10-26, com
                 maquete). Criar não é detalhe: é o que mais se faz nesta tela,
                 e atrás da seta exigia abrir o detalhe do projeto — ou o de
                 cada frente — só para chegar ao botão. Como o cabeçalho é
                 grudado, eles acompanham a rolagem das ações.
                 "+ Ação" não diz a frente: ela é a primeira pergunta do
                 formulário (ver \`modalDesdobramento\`). Foi o que permitiu
                 tirar o botão do cabeçalho de cada frente e ainda criar ação
                 em projeto que não tem frente nenhuma — antes era preciso
                 cadastrar a frente primeiro.
                 Os dois ficam FORA do bloco com \`data-abrir-proj\` de
                 propósito: aquele bloco inteiro é o alvo de clique do
                 acordeão, e um botão dentro dele dependeria do
                 \`closest('button')\` do handler para não recolher o projeto
                 junto. "Comentários", "Editar" e "×" continuam no detalhe —
                 são raros, e cinco botões no cabeçalho empurrariam o selo de
                 atraso para fora da linha no celular. -->
            <!-- Os dois botões e a seta andam num grupo só, com \`ms-auto\`:
                 no celular o título sozinho já toma a linha, e soltos eles
                 quebravam um de cada vez e encostavam à ESQUERDA da segunda
                 linha. Em grupo, a segunda linha nasce alinhada à direita,
                 debaixo do nome, que é onde a mão procura. -->
            <span class="ms-auto d-flex align-items-center gap-2">
              ${App.podeEditar() ? `
                <button class="btn btn-sm btn-verde" data-nova-ini="${p.id}">+ Iniciativa</button>` : ''}
              ${this.botaoMais(chave, detalhado)}
            </span>
          </div>
          <!-- Com a seta aberta: descrição do projeto e, logo abaixo dela, a
               barra de progresso — ordem pedida pelo cliente -->
          ${this.faixaImpedimento(p.impedimento)}
          ${p.descricao ? `<div class="detalhe-item ${detalhado ? '' : 'd-none'}"
            data-detalhe="${chave}">${descricao}</div>` : ''}
          ${this.panorama(acoes, 'data-media-projeto', 'data-barra-projeto', 'panorama-projeto',
            'Progresso médio das ações do projeto')}
          <div class="detalhe-item ${detalhado ? '' : 'd-none'}" id="detalhe-${chave}" data-detalhe="${chave}">
            ${detalhes ? `<div class="small text-muted mt-1">${detalhes}</div>` : ''}
            <div class="small text-muted mt-1">${(p.iniciativas || []).length} iniciativa(s) ·
              ${concluidas}/${acoes.length} ações concluídas</div>
            <div class="d-flex gap-1 flex-wrap mt-2">
              ${this.botaoComentarios('PROJETO', p.id, p.comentarios, p.anexos)}
              ${App.podeEditar() ? `
                <button class="btn btn-sm btn-outline-secondary" data-editar-proj="${p.id}">Editar</button>
                <button class="btn btn-sm btn-outline-danger" data-excluir-proj="${p.id}">×</button>` : ''}
            </div>
          </div>
          <div class="mt-3 iniciativas-projeto ${aberto ? '' : 'd-none'}">
            ${iniciativas || '<div class="text-muted small">Nenhuma iniciativa cadastrada. Crie uma frente de trabalho para organizar as ações.</div>'}
          </div>
          ${timelineProjeto}
        </div>
      </div>`;
    }).join('');

    // Até onde a tela mostra. Eram só dois extremos — tudo aberto ou o
    // "Recolher tudo", que sumia com projetos E frentes de uma vez. Faltava
    // justamente o meio: recolher as AÇÕES e ficar com o retrato dos projetos e
    // das suas frentes, que é como se lê o plano numa reunião.
    const nivel = this.nivelAtual(projetos);
    // A lista do filtro de pessoa: quem tem ação (com e-mail) mais os
    // responsáveis ativos que ainda não receberam nenhuma.
    const pessoasFiltro = this.pessoasParaFiltro(projetos, responsaveis);
    // Projeto apagado (aqui ou em outra aba) sai do filtro. Sem isto o id
    // morto continuaria no conjunto, o filtro seguiria ATIVO e a tela ficaria
    // vazia — sem nenhuma caixa marcada no menu que explicasse por quê.
    const idsVivos = new Set(projetos.map((p) => Number(p.id)));
    this.filtroProjetos.forEach((id) => {
      if (!idsVivos.has(id)) this.filtroProjetos.delete(id);
    });
    const modo = this.modoAtual();
    const botaoModo = (valor, rotulo, dica) =>
      `<button type="button" class="btn ${modo === valor ? 'btn-verde' : 'btn-outline-secondary'}"
        data-modo="${valor}" title="${Modal.esc(dica)}"
        aria-pressed="${modo === valor}">${rotulo}</button>`;
    const botaoNivel = (valor, rotulo, dica) =>
      `<button type="button" class="btn ${nivel === valor ? 'btn-verde' : 'btn-outline-secondary'}"
        data-nivel="${valor}" title="${Modal.esc(dica)}"
        aria-pressed="${nivel === valor}">${rotulo}</button>`;
    el.innerHTML = `
      <!-- O seletor «Plano de trabalho» fica FORA do cabeçalho fixo, de propósito: no celular o bloco grudado
           já toma um terço da tela, e mais uma linha ali empurrava a pilha de projeto e frentes. Aqui ele
           rola junto com a página e o cabeçalho abaixo continua exatamente como era. -->
      ${this.seletorPlanoTrabalho()}
      <!-- O cabeçalho GRUDA abaixo da topbar: os três botões de nível são o
           controle que se usa lendo a lista, e rolar até o quinto projeto para
           trocar de visão obrigava a subir a página inteira de volta.
           O parágrafo de instruções fica FORA do bloco fixo, de propósito: ele
           se lê uma vez, e grudado custaria uma faixa de tela em toda rolagem,
           para sempre. Quem precisa dele está no começo, onde ele está. -->
      <div class="cabecalho-projetos d-flex justify-content-between align-items-center flex-wrap gap-2">
        <h1>Plano de ação — ${Modal.esc(App.rotuloContexto())}${this.areaId
    ? ` · ${Modal.esc(this.areas.find((a) => a.id === this.areaId)?.nome || '')}` : ''}</h1>
        <div class="d-flex gap-2 align-items-center flex-wrap">
          ${projetos.length ? `
          <!-- Pesquisa: enxuta de propósito — mora no cabeçalho fixo, e cada
               rem aqui é tela roubada da lista o tempo todo. Palavra à
               esquerda, situação ao lado; \`type=search\` traz o ✕ de limpar
               de graça. -->
          <div class="filtro-acoes d-flex gap-2 align-items-center">
            <!-- O placeholder é CURTO porque o campo tem 11rem e o texto é
                 cortado no meio: "Pesquisar palavra, pessoa ou e-mail…" morria
                 em "pessoa ou e-", que é pior que não prometer nada. O que ele
                 não cabe dizer vai no title e no aria-label, e o campo ao lado
                 já anuncia o caminho exato da pessoa. -->
            <input type="search" class="form-control form-control-sm" data-filtro-texto
              value="${Modal.esc(this.filtroTexto)}" placeholder="Palavra ou pessoa…"
              title="Procura no texto da ação, no título da frente e do projeto e também no nome e no e-mail de quem responde pela ação"
              aria-label="Pesquisar ações por palavra, nome ou e-mail do responsável">
            <!-- Caixa de texto COM lista: dá para escolher da lista ou digitar
                 parte do nome. Um <select> fechado obrigaria a achar a pessoa
                 numa lista longa; um texto puro não diria quem existe.
                 O type=search traz o ✕ de limpar de graça, como o campo ao
                 lado. -->
            <input type="search" list="lista-responsaveis-acoes" data-filtro-responsavel
              class="form-control form-control-sm campo-responsavel"
              value="${Modal.esc(this.filtroResponsavel)}" placeholder="Responsável…"
              aria-label="Filtrar pelo responsável da ação — escolha na lista ou digite parte do nome">
            <datalist id="lista-responsaveis-acoes">
              <!-- Primeira da lista, por pedido: a ação órfã não é cobrada de
                   ninguém, e é a fila que mais precisa ser vista. -->
              <option value="${Modal.esc(this.ROTULO_SEM_DONO)}">ações sem usuário ligado — inclui nome digitado que não é do cadastro</option>
              ${pessoasFiltro.map((r) =>
                `<option value="${Modal.esc(r.nome)}">${Modal.esc(r.email || 'sem e-mail')}</option>`).join('')}
            </datalist>
            <select class="form-select form-select-sm w-auto" data-filtro-status
              aria-label="Filtrar por situação">
              <option value="">Todas as situações</option>
              ${Object.entries(STATUS_ACAO).map(([v, [rotulo]]) =>
                `<option value="${v}" ${this.filtroStatus === v ? 'selected' : ''}>${rotulo}</option>`).join('')}
            </select>
            <!-- PROJETO, um ou mais (pedido do cliente, 2026-10-28). Lista
                 suspensa com caixas de marcar, e não um <select multiple>:
                 aquele mostra as opções todas o tempo todo e comeria a altura
                 do cabeçalho fixo, que é o que mais custa nesta tela.
                 O auto-close "outside" é o que deixa marcar vários sem o menu
                 fechar a cada clique — sem ele, escolher dois projetos seriam
                 dois cliques no botão e dois no menu.
                 Os itens são label com a caixa DENTRO, sem id/for: as seções
                 não são destruídas ao navegar, e id repetido entre telas faz
                 o for casar com o primeiro do documento, que pode estar em
                 outra tela. -->
            <div class="dropdown filtro-projetos">
              <button type="button" class="btn btn-outline-secondary btn-sm dropdown-toggle"
                data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false"
                data-filtro-projetos
                title="Mostra apenas os projetos marcados — nenhum marcado mostra todos"
                aria-label="Filtrar por projeto — escolha um ou mais">${
  Modal.esc(this.rotuloFiltroProjetos(projetos))}</button>
              <div class="dropdown-menu dropdown-menu-end menu-projetos p-2">
                ${projetos.map((p) => `
                <label class="dropdown-item d-flex gap-2 align-items-start">
                  <input type="checkbox" class="form-check-input flex-shrink-0 mt-1"
                    data-filtro-projeto="${p.id}"
                    ${this.filtroProjetos.has(Number(p.id)) ? 'checked' : ''}>
                  <span>${Modal.esc(p.titulo)}</span>
                </label>`).join('')}
                <button type="button" class="btn btn-sm btn-link px-2 pt-2"
                  data-limpar-projetos>Mostrar todos</button>
              </div>
            </div>
          </div>
          <!-- Os três modos: a mesma informação, três leituras. O grupo vem
               ANTES do "Mostrar até" porque ele decide se aquele existe — os
               níveis de recolhimento valem na lista e na TABELA (pedido do
               cliente, 2026-11-09), que são as duas que têm a hierarquia
               projeto → frente → ação. No quadro não: lá o agrupamento é por
               SITUAÇÃO, e recolher "até frentes" não quer dizer nada. -->
          <div class="btn-group btn-group-sm modos-plano" role="group" aria-label="Modo de visualização">
            ${botaoModo('LISTA', 'Lista', 'Projeto, frente e ação, como na reunião de acompanhamento')}
            ${botaoModo('TABELA', 'Tabela', 'Uma linha por ação, com o quê, como, quem, quando e ganhos')}
            ${botaoModo('QUADRO', 'Quadro', 'Fichas agrupadas por situação')}
          </div>
          ${modo === 'TABELA' ? `
          <!-- Só na tabela: é lá que o texto é cortado. Na lista e no quadro
               ele já aparece inteiro, e um interruptor que não muda nada
               ensinaria que ele não funciona. -->
          <!-- O id leva o sufixo da tela (-plano): as seções não são
               destruídas ao navegar, e id repetido entre telas faz o atributo
               "for" do rótulo casar com o primeiro do documento, que pode
               estar em outra seção escondida. -->
          <div class="form-check form-switch quebra-texto m-0">
            <input class="form-check-input" type="checkbox" role="switch"
              id="quebra-texto-plano" data-quebra-texto
              ${this.quebraAtual() ? 'checked' : ''}>
            <label class="form-check-label small" for="quebra-texto-plano"
              title="Mostra o texto inteiro da coluna «Como»: a linha cresce até caber tudo">
              Quebrar o texto</label>
          </div>` : ''}
          ${modo !== 'QUADRO' ? `
          <span class="small text-muted d-none d-sm-inline">Mostrar até</span>
          <div class="btn-group btn-group-sm niveis-visao" role="group" aria-label="Mostrar até">
            ${botaoNivel('ACOES', 'Ações', 'Abre tudo: projetos, frentes e as ações de cada uma')}
            ${botaoNivel('FRENTES', 'Frentes', 'Recolhe as ações — projetos e frentes continuam à vista, com o percentual de cada um')}
            ${botaoNivel('PROJETOS', 'Projetos', 'Recolhe tudo: só os projetos, com o percentual e os atrasos')}
          </div>` : ''}` : ''}
          ${App.podeEditar() ? '<button class="btn btn-verde btn-sm" id="btn-novo-proj">+ Novo projeto</button>' : ''}
        </div>
      </div>
      ${modo === 'LISTA' ? `<p class="text-muted">Toque no título para recolher e expandir um item; use a seta (⌄) para
        ver o detalhe.${App.podeEditar() ? ' <strong>Toque duas vezes</strong> num cartão para editá-lo.' : ''}</p>` : ''}
      ${this.cartaoIdeiasAcao(pendentes)}
      <!-- data-conteudo-modo: é o alvo para onde a troca de modo rola a
           página (ver levarAoConteudo). Sem um marcador, o alvo seria "o que
           vem depois da fila", que muda a cada pintura. -->
      <div class="pt-2" data-conteudo-modo>${projetos.length
    ? (modo === 'TABELA' ? this.tabela5w2h(projetos)
      : (modo === 'QUADRO' ? this.quadroSituacao(projetos) : cartoes))
    : '<div class="text-muted">Nenhum projeto cadastrado.</div>'}</div>
      <div class="text-muted d-none" data-filtro-vazio>Nenhuma ação encontrada com a pesquisa atual.</div>`;

    el.querySelectorAll('[data-virar-acao]').forEach((b) => b.addEventListener('click', () =>
      this.modalConverterAcao(pendentes.find((p) => p.chave === b.dataset.virarAcao))));
    el.querySelectorAll('[data-tirar-fila]').forEach((b) => b.addEventListener('click', () => {
      const p = pendentes.find((x) => x.chave === b.dataset.tirarFila);
      this.tirarDaFila(b.dataset.tirarFila, p ? (p.texto_tratado || p.texto) : '');
    }));

    el.querySelector('[data-plano-trabalho]')?.addEventListener('change', (ev) => {
      App.guardarLugar(this.LUGAR_AREA, ev.target.value);
      this.carregar();
    });
    el.querySelectorAll('[data-editar-backlog]').forEach((b) => b.addEventListener('click', () =>
      this.modalBacklog(pendentes.find((p) => p.chave === b.dataset.editarBacklog))));
    el.querySelector('[data-novo-backlog]')?.addEventListener('click', () => this.modalBacklog(null));

    el.querySelectorAll('[data-modo]').forEach((b) =>
      b.addEventListener('click', () => this.trocarModo(b.dataset.modo)));
    const chaveQuebra = el.querySelector('[data-quebra-texto]');
    chaveQuebra?.addEventListener('change', () => this.trocarQuebra(chaveQuebra.checked, el));
    // Na tabela o duplo clique abre a ação — o mesmo gesto da lista. O
    // ouvinte vai na TABELA, não na seção: `el` sobrevive aos
    // recarregamentos e um ouvinte nele empilharia uma cópia por pintura.
    this.ligarQuadro(el, projetos);
    // Duplo clique na ficha do quadro abre a ação, como na lista e na tabela.
    el.querySelector('.quadro-situacao')?.addEventListener('dblclick', (ev) => {
      const ficha = ev.target.closest('[data-card-acao]');
      if (!ficha || ficha.dataset.arrastou) return;
      window.getSelection?.()?.removeAllRanges();
      const acao = projetos.flatMap((x) => x.desdobramentos || [])
        .find((a) => Number(a.id) === Number(ficha.dataset.cardAcao));
      if (acao) this.modalDesdobramento(acao.projeto_id, acao, acao.iniciativa_id);
    });
    el.querySelector('.tabela-5w2h')?.addEventListener('dblclick', (ev) => {
      if (ev.target.closest('button, a, input, select, textarea, label')) return;
      window.getSelection?.()?.removeAllRanges();
      const linha = ev.target.closest('[data-card-acao]');
      if (linha) {
        const acao = projetos.flatMap((x) => x.desdobramentos || [])
          .find((a) => Number(a.id) === Number(linha.dataset.cardAcao));
        if (acao) this.modalDesdobramento(acao.projeto_id, acao, acao.iniciativa_id);
        return;
      }
      // O mesmo gesto da lista, e agora nos TRÊS níveis da tabela: o duplo
      // clique que já abria a ação abre também a frente e o projeto. Meio
      // gesto — duas linhas que abrem e uma que não — ensina que a tabela só
      // às vezes edita, e manda a pessoa de volta para a lista.
      // «Sem frente de trabalho» não abre nada: ela não é uma frente, é o
      // lugar das ações que não têm nenhuma.
      if (!App.podeEditar()) return;
      const frente = ev.target.closest('[data-grupo-frente]');
      if (frente) {
        const iniId = Number(frente.dataset.grupoFrente);
        const proj = projetos.find((x) => (x.iniciativas || []).some((i) => Number(i.id) === iniId));
        const ini = (proj?.iniciativas || []).find((i) => Number(i.id) === iniId);
        if (ini) this.modalIniciativa(proj.id, ini);
        return;
      }
      const grupoProj = ev.target.closest('[data-grupo-proj]');
      if (grupoProj) {
        const proj = projetos.find((x) => Number(x.id) === Number(grupoProj.dataset.grupoProj));
        if (proj) this.modalProjeto(proj, projetos);
      }
    });
    el.querySelectorAll('[data-nivel]').forEach((b) =>
      b.addEventListener('click', () => this.aplicarNivel(b.dataset.nivel, projetos)));
    // Na Tabela, clicar no projeto abre/recolhe as frentes dele, e clicar na frente
    // abre/recolhe as ações dela (pedido do cliente, 2026-11-26). Mesmo estado do
    // "Mostrar até" e da lista (`projetosFechados`, `iniciativasFechadas`).
    el.querySelectorAll('[data-alterna-proj], [data-alterna-ini]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.dataset.alternaProj) {
          const id = Number(b.dataset.alternaProj);
          if (this.projetosFechados.has(id)) this.projetosFechados.delete(id); else this.projetosFechados.add(id);
        } else {
          const id = Number(b.dataset.alternaIni);
          if (this.iniciativasFechadas.has(id)) this.iniciativasFechadas.delete(id); else this.iniciativasFechadas.add(id);
        }
        this.carregar();
      }));

    // A pesquisa filtra o DOM a cada tecla (sem recarga, que mataria o foco) e
    // é reaplicada aqui porque a repintura acabou de redesenhar tudo visível.
    const campoFiltro = el.querySelector('[data-filtro-texto]');
    campoFiltro?.addEventListener('input', () => {
      this.filtroTexto = campoFiltro.value;
      this.aplicarFiltro(el);
    });
    // O responsável escuta `input`, não `change`: a caixa é de texto com lista,
    // e escolher um item da lista dispara os DOIS — mas digitar parte do nome
    // só dispara `input`. Com `change`, quem digitasse ficaria sem filtro
    // nenhum até sair do campo, que é justamente o uso que este campo existe
    // para atender.
    const campoResp = el.querySelector('[data-filtro-responsavel]');
    campoResp?.addEventListener('input', () => {
      this.filtroResponsavel = campoResp.value;
      this.aplicarFiltro(el);
    });
    const selFiltro = el.querySelector('[data-filtro-status]');
    selFiltro?.addEventListener('change', () => {
      this.filtroStatus = selFiltro.value;
      this.aplicarFiltro(el);
    });
    // As caixas de projeto filtram o DOM na hora, como os outros três: uma
    // repintura aqui fecharia o menu no meio da escolha, que é exatamente o
    // gesto de marcar o segundo projeto.
    const botaoProjetos = el.querySelector('[data-filtro-projetos]');
    const pintarRotuloProjetos = () => {
      if (!botaoProjetos) return;
      const rotulo = this.rotuloFiltroProjetos(projetos);
      // `textContent`, e não `innerHTML`: o título do projeto é texto do
      // usuário. A setinha do menu é `::after` da CSS e sobrevive à troca.
      botaoProjetos.textContent = rotulo;
      botaoProjetos.title = this.filtroProjetos.size
        ? `Mostrando ${rotulo} — desmarque para ver todos`
        : 'Mostra apenas os projetos marcados — nenhum marcado mostra todos';
    };
    el.querySelectorAll('[data-filtro-projeto]').forEach((caixa) => {
      caixa.addEventListener('change', () => {
        const id = Number(caixa.dataset.filtroProjeto);
        if (caixa.checked) this.filtroProjetos.add(id);
        else this.filtroProjetos.delete(id);
        pintarRotuloProjetos();
        this.aplicarFiltro(el);
      });
    });
    el.querySelector('[data-limpar-projetos]')?.addEventListener('click', () => {
      this.filtroProjetos.clear();
      el.querySelectorAll('[data-filtro-projeto]').forEach((c) => { c.checked = false; });
      pintarRotuloProjetos();
      this.aplicarFiltro(el);
    });
    this.aplicarFiltro(el);

    // Acordeão do projeto (clicar no cabeçalho abre/fecha as iniciativas)
    el.querySelectorAll('[data-abrir-proj]').forEach((c) => {
      const alternar = () => {
        const id = parseInt(c.dataset.abrirProj, 10);
        if (this.projetosFechados.has(id)) this.projetosFechados.delete(id);
        else this.projetosFechados.add(id);
        const cartao = el.querySelector(`[data-projeto="${id}"]`);
        const fechado = this.projetosFechados.has(id);
        cartao.querySelector('.iniciativas-projeto').classList.toggle('d-none', fechado);
        cartao.querySelector('.seta-projeto').textContent = fechado ? '▸' : '▾';
        this.pintarNiveis(el, projetos);
      };
      c.addEventListener('click', (ev) => {
        if (ev.target.closest('button, a, input')) return;
        alternar();
      });
      c.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); alternar(); }
      });
    });

    this.ligarBotoesMais(el);
    // O cabeçalho da FRENTE gruda logo abaixo do de Projetos, e para isso
    // precisa saber a altura dele — medida a cada pintura, com ResizeObserver,
    // porque o bloco quebra em duas ou três linhas conforme a largura. Um
    // palpite em `rem` curto demais deixaria um cabeçalho por cima do outro.
    Diag.ligarCabecalhoFixo(el, '.cabecalho-projetos');
    this.medirCabecalhoTabela(el);
    this.medirCabecalhosProjeto(el);
    this.ligarPopoversResumo(el, conteudos);
    this.aplicarDestaqueAcao(el);

    el.querySelectorAll('[data-comentarios]').forEach((b) => b.addEventListener('click', () => {
      const [refTipo, refId] = b.dataset.comentarios.split(':');
      const mesmo = this.comentariosAbertos?.refTipo === refTipo
        && this.comentariosAbertos?.refId === Number(refId);
      this.comentariosAbertos = mesmo ? null : { refTipo, refId: Number(refId) };
      this.carregar();
    }));
    if (this.comentariosAbertos) this.renderComentarios();

    if (!App.podeEditar()) return;

    document.getElementById('btn-novo-proj').addEventListener('click', () => this.modalProjeto(null, projetos));
    el.querySelectorAll('[data-editar-proj]').forEach((b) => b.addEventListener('click', () =>
      this.modalProjeto(projetos.find((p) => p.id == b.dataset.editarProj), projetos)));
    el.querySelectorAll('[data-excluir-proj]').forEach((b) => b.addEventListener('click', async () => {
      // O projeto é ponta de quatro vínculos, e só um deles aparecia na frase
      // antiga ("e todos os seus desdobramentos"). O investimento é o que mais
      // surpreende: ele NÃO some — a FK não tem ON DELETE e ele volta a ser um
      // investimento sem projeto —, mas quem apaga precisa saber que o vínculo
      // que ele montou vai embora.
      const p = projetos.find((x) => x.id == b.dataset.excluirProj);
      const q = (n, s, pl) => Vinculos.quantos(n, s, pl);
      const acoes = (p?.desdobramentos || []).length;
      const aviso = Vinculos.aviso(`Excluir o projeto «${p?.titulo || ''}»?`, {
        some: [
          q(acoes, 'ação', 'ações'),
          q((p?.iniciativas || []).length, 'iniciativa', 'iniciativas'),
          q(p?.comentarios, 'comentário', 'comentários'),
        ],
        solta: [q(p?.investimentos_vinculados, 'investimento', 'investimentos')],
        nota: 'Não dá para desfazer.',
      });
      const origens = (p?.desdobramentos || []).reduce((n, a) => n + (Number(a.origens) || 0), 0);
      if (origens) {
        this.excluirComOrigens({
          titulo: 'Excluir o projeto', aviso, origens,
          url: `/api/projetos/${b.dataset.excluirProj}/excluir`,
        });
        return;
      }
      if (!confirm(aviso)) return;
      try {
        await App.api(`/api/projetos/${b.dataset.excluirProj}/excluir`, { planejamento_id: this.plan.id });
      } catch (e) {
        alert(e.message);
      }
      this.carregar();
    }));
    el.querySelectorAll('[data-nova-ini]').forEach((b) => b.addEventListener('click', () =>
      this.modalIniciativa(parseInt(b.dataset.novaIni, 10), null)));
    el.querySelectorAll('[data-editar-ini]').forEach((b) => b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const proj = projetos.find((p) => p.id == b.dataset.proj);
      this.modalIniciativa(proj.id, proj.iniciativas.find((i) => i.id == b.dataset.editarIni));
    }));
    // Desvincular da Cascata num toque, no próprio selo (pedido do cliente,
    // 2026-11-02). Pelo modal já dava — a primeira opção da lista é o
    // desvínculo —, mas numa lista de dezenas de escolhas ninguém achava o
    // caminho de volta.
    //
    // Sem confirmação: desfazer é escolher a decisão de novo, e nada se perde
    // no meio. O que NÃO pode faltar é o resto do corpo — `titulo` é
    // obrigatório e `ordem` ausente vira 0 no UPDATE, o que reordenaria as
    // frentes do projeto sem ninguém pedir.
    el.querySelectorAll('[data-desvincular-ini]').forEach((b) => b.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const proj = projetos.find((p) => p.id == b.dataset.proj);
      const ini = (proj?.iniciativas || []).find((i) => i.id == b.dataset.desvincularIni);
      if (!ini) return;
      b.disabled = true;
      try {
        await App.api(`/api/iniciativas/${ini.id}`, {
          planejamento_id: this.plan.id,
          projeto_id: proj.id,
          titulo: ini.titulo,
          descricao: ini.descricao || '',
          ordem: ini.ordem ?? 0,
          cascata_id: '',
        });
      } catch (e) {
        b.disabled = false;
        alert(e.message);
        return;
      }
      this.carregar();
    }));
    el.querySelectorAll('[data-excluir-ini]').forEach((b) => b.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const iniId = Number(b.dataset.excluirIni);
      const ini = projetos.flatMap((x) => x.iniciativas || []).find((i) => Number(i.id) === iniId);
      const origens = (ini?.acoes || []).reduce((n, a) => n + (Number(a.origens) || 0), 0);
      if (origens) {
        this.excluirComOrigens({
          titulo: 'Excluir a iniciativa',
          aviso: `Excluir a iniciativa «${ini?.titulo || ''}» e todas as ações dentro dela?`,
          origens, url: `/api/iniciativas/${iniId}/excluir`,
        });
        return;
      }
      if (!confirm('Excluir a iniciativa e todas as ações dentro dela?')) return;
      try {
        await App.api(`/api/iniciativas/${b.dataset.excluirIni}/excluir`, { planejamento_id: this.plan.id });
      } catch (e) {
        alert(e.message);
      }
      this.carregar();
    }));
    // Ação nova pelo cabeçalho da FRENTE: ela já diz em qual frente a ação
    // entra, e por isso o formulário não pergunta. O seletor de frente do
    // `modalDesdobramento` continua existindo — ele é o caminho dos modos
    // Quadro e Tabela, onde não há frente no contexto do clique.
    el.querySelectorAll('[data-nova-acao]').forEach((b) => b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.modalDesdobramento(parseInt(b.dataset.proj, 10), null, parseInt(b.dataset.novaAcao, 10));
    }));
    el.querySelectorAll('[data-editar-desd]').forEach((b) => b.addEventListener('click', () => {
      const proj = projetos.find((p) => p.id == b.dataset.proj);
      const acao = proj.desdobramentos.find((dd) => dd.id == b.dataset.editarDesd);
      // A barra do cartão pode ter mudado o progresso depois da carga da lista;
      // vale o que está na tela, senão o modal regravaria o valor antigo
      const barra = el.querySelector(`[data-progresso="${acao.id}"]`);
      const atual = barra ? { ...acao, progresso: Number(barra.value) } : acao;
      this.modalDesdobramento(proj.id, atual, acao.iniciativa_id);
    }));

    // Duplo clique (duplo toque no celular) abre a edição do cartão sob o
    // cursor — o mesmo que o ✎, sem precisar abrir o detalhe para
    // alcançá-lo. Os botões continuam onde estavam: são o caminho de quem usa
    // teclado, que não tem duplo clique.
    //
    // O listener vai em CADA cartão de projeto, não na seção: `el` sobrevive
    // aos recarregamentos (as seções não são destruídas, só ganham `d-none`) e
    // um listener nele empilharia uma cópia por `carregar()` — na terceira
    // visita à tela, um duplo clique abriria três modais.
    el.querySelectorAll('[data-projeto]').forEach((cartaoProj) => {
      cartaoProj.addEventListener('dblclick', (ev) => {
        // Controle é controle: dois cliques na barra de progresso, num botão ou
        // num link são interação com ele. O diário mora DENTRO do cartão e tem
        // os próprios registros — abrir a edição do projeto ao clicar duas
        // vezes num registro seria surpresa.
        if (ev.target.closest('button, a, input, select, textarea, label, [id^="comentarios-"]')) return;
        // O duplo clique seleciona a palavra sob o cursor, e ela ficaria acesa
        // atrás do modal
        window.getSelection?.()?.removeAllRanges();

        const proj = projetos.find((p) => p.id == cartaoProj.dataset.projeto);
        if (!proj) return;

        // Do mais interno para o mais externo: os três níveis são aninhados no
        // DOM, e sem esta ordem um duplo clique na ação abriria o projeto.
        const naAcao = ev.target.closest('[data-card-acao]');
        if (naAcao) {
          const acao = (proj.desdobramentos || []).find((dd) => dd.id == naAcao.dataset.cardAcao);
          if (!acao) return;
          // Mesma regra do ✎: vale o progresso que está na TELA, que a barra
          // pode ter mudado depois da carga da lista
          const barra = el.querySelector(`[data-progresso="${acao.id}"]`);
          const atual = barra ? { ...acao, progresso: Number(barra.value) } : acao;
          this.modalDesdobramento(proj.id, atual, acao.iniciativa_id);
          return;
        }
        const naIniciativa = ev.target.closest('[data-iniciativa]');
        if (naIniciativa) {
          const ini = (proj.iniciativas || []).find((i) => i.id == naIniciativa.dataset.iniciativa);
          if (ini) this.modalIniciativa(proj.id, ini);
          return;
        }
        this.modalProjeto(proj, projetos);
      });
    });
    // Acordeão das iniciativas (clicar no cabeçalho abre/fecha)
    el.querySelectorAll('[data-abrir-ini]').forEach((c) => c.addEventListener('click', (ev) => {
      if (ev.target.closest('button')) return;
      const id = parseInt(c.dataset.abrirIni, 10);
      if (this.iniciativasFechadas.has(id)) this.iniciativasFechadas.delete(id);
      else this.iniciativasFechadas.add(id);
      const bloco = el.querySelector(`[data-iniciativa="${id}"]`);
      bloco.querySelector('.acoes-iniciativa').classList.toggle('d-none', this.iniciativasFechadas.has(id));
      bloco.querySelector('.seta-iniciativa').textContent = this.iniciativasFechadas.has(id) ? '▸' : '▾';
      this.pintarNiveis(el, projetos);
    }));
    el.querySelectorAll('[data-excluir-desd]').forEach((b) => b.addEventListener('click', async () => {
      const acaoId = Number(b.dataset.excluirDesd);
      const acao = projetos.flatMap((x) => x.desdobramentos || []).find((a) => Number(a.id) === acaoId);
      if (Number(acao?.origens)) {
        this.excluirComOrigens({
          titulo: 'Excluir a ação',
          aviso: `Excluir a ação «${acao?.o_que || ''}»?`,
          origens: Number(acao.origens), url: `/api/desdobramentos/${acaoId}/excluir`,
        });
        return;
      }
      if (!confirm('Excluir este desdobramento?')) return;
      await App.api(`/api/desdobramentos/${acaoId}/excluir`, { planejamento_id: this.plan.id });
      this.carregar();
    }));

    // Progresso ajustado arrastando a própria barra do cartão: a barra e o
    // rótulo acompanham o dedo e a gravação sai só ao soltar
    el.querySelectorAll('[data-progresso]').forEach((r) => {
      const id = r.dataset.progresso;
      const rotulo = el.querySelector(`[data-rotulo="${id}"]`);
      const pintar = (v) => {
        r.style.setProperty('--pct', `${v}%`);
        rotulo.textContent = `${v}%`;
      };
      r.addEventListener('input', () => pintar(r.value));
      r.addEventListener('change', async () => {
        const anterior = r.dataset.salvo ?? r.defaultValue;
        const status = r.closest('[data-status]')?.dataset.status;
        const voltar = () => { r.value = anterior; pintar(anterior); };

        // Chegar aos 100% CONCLUI, sem perguntar — a pergunta virava mais um
        // clique no gesto mais comum da tela. Exceção: a cancelada não é
        // concluída por arraste; a barra volta ao que estava, em silêncio.
        if (Number(r.value) === 100 && status !== 'CONCLUIDO') {
          if (status === 'CANCELADO') { voltar(); return; }
          try {
            const resp = await App.api(`/api/desdobramentos/${id}/progresso`, {
              planejamento_id: this.plan.id, progresso: 100, concluir: true,
            });
            // O salvo muda antes da recarga: se ela falhar, o próximo arraste
            // ainda parte do valor que o servidor tem de fato
            r.dataset.salvo = String(resp.progresso);
            this.avisarReagendamento(resp);
            App.recarregarSecaoAtiva();
          } catch (e) {
            voltar();
            if (e.codigo !== 'ACAO_CANCELADA') alert(e.message);
          }
          return;
        }

        // Sair dos 100% abre o pop-up: a ação estava concluída, e alguém
        // precisa dizer em que situação ela fica. Fechado sem salvar, o gesto
        // é desfeito — a barra volta ao valor do servidor.
        if (Number(r.value) < 100 && status === 'CONCLUIDO') {
          let gravou = false;
          this.modalStatusAcao(id, Number(r.value), status, () => { gravou = true; });
          document.getElementById('modal-form').addEventListener('hidden.bs.modal', () => {
            if (!gravou) voltar();
          }, { once: true });
          return;
        }

        try {
          await App.api(`/api/desdobramentos/${id}/progresso`, {
            planejamento_id: this.plan.id, progresso: Number(r.value),
          });
          r.dataset.salvo = r.value;
          this.atualizarMedias(el, r);
        } catch (e) {
          // Falhou: devolve a barra ao valor que está no servidor
          voltar();
          // A ação foi cancelada por outra pessoa depois que este cartão foi
          // desenhado: a barra aqui não deveria mais existir. Recarregar é o
          // que a troca em `alert` não faria — a tela volta com a faixa inativa.
          if (e.codigo === 'ACAO_CANCELADA') {
            App.recarregarSecaoAtiva();
            return;
          }
          alert(e.message);
        }
      });
    });
  },

  /**
   * Recalcula na tela os percentuais que a ação ajustada afeta: o da iniciativa
   * dela e o do projeto. Os dois níveis, não só o projeto — a barra da
   * iniciativa ficaria mostrando o número velho até a próxima carga, bem na
   * frente da ação que acabou de mudar.
   *
   * A média sai dos valores que estão na TELA (as barras), não dos dados da
   * carga: é a ação recém-arrastada que precisa entrar na conta. Ação cancelada
   * não tem barra com `data-progresso` (o cartão dela desenha uma faixa
   * inativa), então fica de fora daqui pelo mesmo caminho de `panorama`.
   */
  /**
   * Refaz as médias das linhas de grupo da TABELA depois de um ajuste.
   *
   * Na lista as barras do projeto e da frente são ANCESTRAIS da ação, e um
   * `closest` resolve. Na tabela não há aninhamento: grupo e ação são linhas
   * irmãs, e quem diz a quem cada ação pertence é a ORDEM. Por isso a conta é
   * uma varredura só, de cima para baixo, acumulando no grupo aberto.
   *
   * Lê o que está na TELA (os controles), não os dados da carga: é a ação
   * recém-arrastada que precisa entrar na conta. Ação cancelada não tem
   * controle — e é assim que ela fica fora da média, pelo mesmo caminho do
   * `mediaProgresso`.
   */
  atualizarMediasTabela(el) {
    const tabela = el.querySelector('.tabela-5w2h');
    if (!tabela) return;
    const acumulado = new Map();
    let proj = null;
    let frente = null;
    const somar = (chave, valor) => {
      if (!chave) return;
      const atual = acumulado.get(chave) || { soma: 0, n: 0 };
      atual.soma += valor;
      atual.n += 1;
      acumulado.set(chave, atual);
    };
    tabela.querySelectorAll('tbody tr').forEach((tr) => {
      if (tr.classList.contains('g-proj')) {
        proj = `PROJETO:${tr.dataset.grupoProj}`;
        frente = null;
        acumulado.set(proj, { soma: 0, n: 0 });
        return;
      }
      if (tr.classList.contains('g-frente')) {
        frente = tr.dataset.grupoFrente ? `FRENTE:${tr.dataset.grupoFrente}` : `ORFAS:${proj}`;
        acumulado.set(frente, { soma: 0, n: 0 });
        return;
      }
      const campo = tr.querySelector('[data-progresso]');
      if (!campo) return;
      const v = Number(campo.value);
      somar(frente, v);
      somar(proj, v);
    });
    acumulado.forEach(({ soma, n }, chave) => {
      const media = n ? Math.round(soma / n) : 0;
      const num = tabela.querySelector(`[data-media-grupo="${chave}"]`);
      if (num) num.textContent = `${media}%`;
    });
  },

  atualizarMedias(el, barra) {
    // Na tabela os grupos não são ancestrais da ação: a conta é outra.
    if (this.modoAtual() === 'TABELA') { this.atualizarMediasTabela(el); return; }
    const niveis = [
      [barra.closest('[data-iniciativa]'), '[data-media-ini]', '[data-barra-ini]'],
      [barra.closest('[data-projeto]'), '[data-media-projeto]', '[data-barra-projeto]'],
    ];
    for (const [raiz, marcaMedia, marcaBarra] of niveis) {
      const valores = [...(raiz?.querySelectorAll('[data-progresso]') || [])].map((x) => Number(x.value));
      const alvo = raiz?.querySelector(marcaMedia);
      if (!alvo || !valores.length) continue;
      const media = Math.round(valores.reduce((s, v) => s + v, 0) / valores.length);
      alvo.textContent = `${media}%`;
      const faixa = raiz.querySelector(marcaBarra);
      if (faixa) faixa.style.width = `${media}%`;
    }
  },

  // Anos de execução do ciclo vigente para o seletor "Ano do planejamento"
  anosDoCiclo() {
    const c = App.sessao.ciclos.find((x) => x.id === App.contexto.cicloId);
    if (!c) return [];
    const anos = [];
    const inicio = Number(c.ano_inicio || c.ano_base);
    for (let a = inicio; a <= Number(c.ano_fim); a++) anos.push(a);
    return anos;
  },

  async modalProjeto(p, projetos) {
    const anos = this.anosDoCiclo();
    const anoPadrao = Math.min(Math.max(new Date().getFullYear(), anos[0] || 0), anos[anos.length - 1] || 9999);
    const mapaHorizontes = this.cascata.horizontes
      .map((h) => `${h.nome} ${h.ano_inicio}–${h.ano_fim}`).join(' · ');
    const opcoesAno = anos.map((a) => ({ valor: a, rotulo: String(a) }));
    // Projeto legado com ano fora da lista: mantém o valor à mostra em vez de
    // pular calado para o primeiro ano — o servidor pedirá um ano válido
    if (p?.ano && !anos.includes(Number(p.ano))) {
      opcoesAno.unshift({ valor: p.ano, rotulo: `${p.ano} (fora dos horizontes — escolha outro)` });
    }

    await Modal.abrir({
      titulo: p ? 'Editar projeto' : 'Novo projeto',
      url: p ? `/api/projetos/${p.id}` : '/api/projetos',
      bloqueio: p ? { recurso: 'projeto', registro_id: p.id, planejamento_id: this.plan.id } : null,
      valores: p
        ? { ...p, impacto: p.impacto ?? '', planejamento_id: this.plan.id }
        : { planejamento_id: this.plan.id, ano: anoPadrao },
      campos: [
        { nome: 'planejamento_id', rotulo: '', tipo: 'hidden' },
        // Tipo é legado — mantém o valor dos projetos antigos sem exibi-lo
        { nome: 'tipo', rotulo: '', tipo: 'hidden' },
        { nome: 'ano', rotulo: 'Ano do planejamento', obrigatorio: true, tipo: 'select',
          opcoes: opcoesAno,
          nota: mapaHorizontes
            ? `O horizonte é definido pelo ano: ${mapaHorizontes}.`
            : 'Cadastre os horizontes do ciclo em Cadastros para o ano ser aceito.' },
        { nome: 'titulo', rotulo: 'Nome do projeto', obrigatorio: true,
          exemplo: 'Ex.: 1ª onda de silos — unidade Capinzal' },
        { nome: 'descricao', rotulo: 'Descrição — para que serve o projeto', tipo: 'textarea', linhas: 3,
          exemplo: 'O que o projeto entrega e por quê.' },
        { nome: 'responsavel', rotulo: 'Responsável', tipo: 'selecao_livre', opcoes: this.responsaveis,
          obrigatorio: true, vazio: '(selecione o responsável)',
          ajuda: 'Pesquise um usuário cadastrado ou digite um nome de fora do sistema.' },
      ],
    });
    // Depois do `await`: o formulário só existe quando o cadeado (bloqueio) foi tomado e os campos pintados.
    // O impedimento vem antes dos indicadores: as duas seções se penduram no fim do formulário, nesta ordem.
    if (p && document.getElementById('modal-campos')) {
      this.montarImpedimentoDoProjeto(p.id);
      this.montarIndicadoresDoProjeto(p.id);
    }
  },

  /** Rótulos da marca de impedimento (Fase 2 item 4): ícone, nome e a classe da cor. */
  IMPEDIMENTO: { BLOQUEADO: ['⛔', 'Bloqueado', 'imp-bloq'], AGUARDANDO: ['⏳', 'Aguardando aprovação', 'imp-aguard'] },

  dataBR(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''; },

  diasTexto(n) { return n === 0 ? 'desde hoje' : `há ${n} ${n === 1 ? 'dia' : 'dias'}`; },

  /** Selo do cartão do projeto: "⏳ Aguardando aprovação · há 13 dias" (nada sem marca). */
  seloImpedimento(m) {
    if (!m) return '';
    const [ic, nome, cl] = this.IMPEDIMENTO[m.tipo] || ['', m.tipo, ''];
    return `<span class="imp-selo ${cl}" data-imp-selo="${m.tipo}" title="${Modal.esc(m.motivo)}">${ic} ${nome} · ${this.diasTexto(m.dias)}</span>`;
  },

  /** Faixa abaixo do título do projeto: desde quando e por quê. Fica visível mesmo com o detalhe fechado. */
  faixaImpedimento(m) {
    if (!m) return '';
    const [ic, nome, cl] = this.IMPEDIMENTO[m.tipo] || ['', m.tipo, ''];
    return `<div class="imp-faixa ${cl}" data-imp-faixa>${ic} <b>${nome} desde ${this.dataBR(m.desde)}:</b> ${Modal.esc(m.motivo)}</div>`;
  },

  /**
   * "Impedimento" no formulário do projeto (Acompanhamento, Fase 2 item 4 — cliente, 2026-12-23): Bloqueado ou
   * Aguardando aprovação, com motivo e data. Marca À PARTE: não muda o status que as ações calculam. Como os
   * indicadores, fica fora dos `campos` e grava na hora pela rota própria (`/api/projetos/{id}/impedimento`):
   * escolher o tipo abre motivo e "desde" (hoje, corrigível) com o botão "Marcar"; com a marca vigente, mudar o
   * motivo ou a data grava ao sair do campo; "Nenhum" encerra a marca, que vai para o histórico.
   */
  async montarImpedimentoDoProjeto(projetoId) {
    const raiz = document.getElementById('modal-campos');
    if (!raiz) return;
    const caixa = document.createElement('div');
    caixa.className = 'imp-caixa mb-3';
    caixa.dataset.impCaixa = String(projetoId);
    raiz.appendChild(caixa);
    const pode = App.podeEditar();
    const esc = (t) => Modal.esc(t ?? '');
    const url = `/api/projetos/${projetoId}/impedimento`;
    let estado = { vigente: null, historico: [] };
    let escolhido = null; // tipo escolhido e ainda não gravado
    // O cartão do projeto (selo e faixa) se refaz quando o formulário fecha, mesmo pelo "Cancelar": a marca já
    // foi gravada, e sem isso a tela atrás seguiria mostrando a situação de antes.
    let mudou = false;
    document.getElementById('modal-form')?.addEventListener('hidden.bs.modal', () => { if (mudou) this.carregar(); }, { once: true });
    const pintar = () => {
      const v = estado.vigente;
      const atual = escolhido || v?.tipo || '';
      const botoes = [['', 'Nenhum', '', ''], ...Object.entries(this.IMPEDIMENTO).map(([k, [ic, nome, cl]]) => [k, `${ic} ${nome}`, cl])]
        .map(([k, rot, cl]) => `<button type="button" class="imp-op ${cl} ${atual === k ? 'ativo' : ''}" data-imp-tipo="${k}"
          aria-pressed="${atual === k}" ${pode ? '' : 'disabled'}>${rot}</button>`).join('');
      const novo = escolhido && escolhido !== v?.tipo;
      const hoje = estado.hoje || new Date().toISOString().slice(0, 10);
      const campos = atual ? `<div class="imp-campos">
          <div><label class="form-label">Motivo</label>
            <input class="form-control" data-imp-motivo maxlength="300" value="${novo ? '' : esc(v?.motivo)}"
              placeholder="o que impede ou de quem depende" ${pode ? '' : 'disabled'}></div>
          <div><label class="form-label">Desde</label>
            <input type="date" class="form-control" data-imp-desde max="${hoje}" value="${novo ? hoje : esc(v?.desde)}" ${pode ? '' : 'disabled'}></div>
          ${novo && pode ? `<div class="imp-acoes"><button type="button" class="btn btn-sm btn-verde" data-imp-marcar>Marcar</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-imp-cancelar>Cancelar</button></div>` : ''}
        </div>` : '';
      const hist = estado.historico.length ? `<div class="imp-hist" data-imp-historico><b>Histórico:</b> ${estado.historico.map((h) => {
        const [ic, nome] = this.IMPEDIMENTO[h.tipo] || ['', h.tipo];
        return `<div>${ic} ${nome} de ${this.dataBR(h.desde)} a ${this.dataBR(h.ate)} — “${esc(h.motivo)}”${h.registrado_por ? ` · ${esc(h.registrado_por)}` : ''}</div>`;
      }).join('')}</div>` : '';
      caixa.innerHTML = `<label class="form-label">Impedimento</label>
        <div class="form-text mb-2">Marca à parte: não muda o status que as ações calculam (Em andamento, Atrasado…). Aparece no
          cartão do projeto, no Acompanhamento do plano e na pauta de atenção. Cada mudança aqui grava na hora;
          "Nenhum" encerra a marca e ela vai para o histórico.</div>
        <div class="imp-ops" role="group" aria-label="Impedimento">${botoes}</div>${campos}${hist}`;
    };
    const agir = async (corpo) => {
      try {
        estado = await App.api(url, { planejamento_id: this.plan.id, ...corpo });
        escolhido = null;
        pintar();
        mudou = true;
      } catch (e) { alert(e.message); }
    };
    const valores = () => ({ motivo: caixa.querySelector('[data-imp-motivo]')?.value || '',
      desde: caixa.querySelector('[data-imp-desde]')?.value || '' });
    caixa.addEventListener('click', (ev) => {
      const op = ev.target.closest('[data-imp-tipo]');
      if (op) {
        const tipo = op.dataset.impTipo;
        if (!tipo) {
          escolhido = null;
          if (estado.vigente) agir({ acao: 'encerrar' }); else pintar();
          return;
        }
        escolhido = tipo === estado.vigente?.tipo ? null : tipo;
        pintar();
        caixa.querySelector('[data-imp-motivo]')?.focus();
        return;
      }
      if (ev.target.closest('[data-imp-marcar]')) agir({ acao: 'marcar', tipo: escolhido, ...valores() });
      if (ev.target.closest('[data-imp-cancelar]')) { escolhido = null; pintar(); }
    });
    // Correção da marca vigente: grava ao sair do campo (sem tipo novo pendente).
    caixa.addEventListener('change', (ev) => {
      if (escolhido || !estado.vigente || !ev.target.closest('[data-imp-motivo], [data-imp-desde]')) return;
      agir({ acao: 'editar', ...valores() });
    });
    try {
      estado = await App.api(`${url}?planejamento_id=${this.plan.id}`);
      pintar();
    } catch (e) {
      caixa.innerHTML = `<div class="text-muted small">Impedimento indisponível: ${esc(e.message)}</div>`;
    }
  },

  /**
   * "Indicadores que este projeto pretende mover" (Acompanhamento, Fase 2 item 2 — cliente, 2026-12-22).
   * Fica no formulário do projeto, mas fora dos `campos`: cada ação grava NA HORA pela rota própria
   * (`/api/projetos/{id}/indicadores`), e o "Salvar" do formulário não precisa saber dela. As sugestões vêm
   * da escolha que as frentes do projeto executam e só valem depois do "Confirmar"; "Dispensar" esconde a
   * sugestão só para este projeto. Projeto novo não tem a seção: ela aparece ao editar, depois de salvo.
   */
  async montarIndicadoresDoProjeto(projetoId) {
    const raiz = document.getElementById('modal-campos');
    if (!raiz) return;
    const caixa = document.createElement('div');
    caixa.className = 'proj-ind mb-3';
    caixa.dataset.projIndicadores = String(projetoId);
    raiz.appendChild(caixa);
    const pode = App.podeEditar();
    const esc = (t) => Modal.esc(t ?? '');
    const pintar = (d) => {
      const ancora = (x) => (Number(x.metrica_ancora) ? ' <span class="acp-ancora">âncora</span>' : '');
      const sentido = (x) => `${esc(x.unidade || '')}${x.sentido === 'MENOR_MELHOR' ? ' · menor é melhor' : ''}`;
      const ligados = d.ligados.length ? d.ligados.map((x) => `<div class="proj-ind-lig" data-proj-ligado="${x.indicador_id}">
          <div>${esc(x.indicador)}${ancora(x)}<div class="mt">${sentido(x)}</div></div>
          <input class="form-control form-control-sm" data-proj-contrib="${x.indicador_id}" value="${esc(x.contribuicao || '')}"
            placeholder="contribuição esperada (opcional)" maxlength="60" ${pode ? '' : 'disabled'}>
          ${pode ? `<button type="button" class="btn btn-sm btn-outline-danger" data-proj-acao="desligar" data-ind="${x.indicador_id}">Desligar</button>` : ''}
        </div>`).join('') : '<div class="text-muted small mb-1">Nenhum indicador ligado ainda.</div>';
      const sugestoes = d.sugestoes.length ? `<div class="proj-ind-sug-tit">Sugestões pela escolha que as frentes executam (confirme uma a uma)</div>
        ${d.sugestoes.map((x) => `<div class="proj-ind-sug" data-proj-sugestao="${x.indicador_id}">
          <div>${esc(x.indicador)}${ancora(x)}<div class="mt">a frente "${esc(x.frente)}" executa a escolha <b>${esc(x.escolha)}</b>, que este indicador mede</div></div>
          ${pode ? `<div class="text-nowrap"><button type="button" class="btn btn-sm btn-success" data-proj-acao="ligar" data-ind="${x.indicador_id}">✓ Confirmar</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-proj-acao="dispensar" data-ind="${x.indicador_id}">Dispensar</button></div>` : ''}
        </div>`).join('')}` : '';
      const outros = pode && d.outros.length ? `<select class="form-select form-select-sm mt-2" data-proj-outro>
          <option value="">+ Ligar outro indicador do plano…</option>
          ${d.outros.map((o) => `<option value="${o.id}">${esc(o.nome)}</option>`).join('')}</select>` : '';
      caixa.innerHTML = `<label class="form-label">Indicadores que este projeto pretende mover</label>
        <div class="form-text mb-2">O que o projeto quer mudar nos números. Aparece no Acompanhamento do plano, na linha
          do indicador. A contribuição esperada é opcional e só informativa. Cada mudança aqui grava na hora.</div>
        ${ligados}${sugestoes}${outros}`;
    };
    const url = `/api/projetos/${projetoId}/indicadores`;
    const agir = async (acao, ind, extra = {}) => {
      try {
        pintar(await App.api(url, { planejamento_id: this.plan.id, indicador_id: Number(ind), acao, ...extra }));
      } catch (e) { alert(e.message); }
    };
    caixa.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-proj-acao]');
      if (b) agir(b.dataset.projAcao, b.dataset.ind);
    });
    caixa.addEventListener('change', (ev) => {
      const sel = ev.target.closest('[data-proj-outro]');
      if (sel && sel.value) agir('ligar', sel.value);
      const c = ev.target.closest('[data-proj-contrib]');
      if (c) agir('contribuicao', c.dataset.projContrib, { contribuicao: c.value });
    });
    try {
      pintar(await App.api(`${url}?planejamento_id=${this.plan.id}`));
    } catch (e) {
      caixa.innerHTML = `<div class="text-muted small">Indicadores do projeto indisponíveis: ${esc(e.message)}</div>`;
    }
  },

  /**
   * De qual escolha da Cascata nasce o que está sendo executado.
   *
   * O rótulo traz a célula inteira — horizonte, driver, eixo e o começo do
   * texto —, porque é assim que a escolha é reconhecida: "H1 · Aonde Jogar ·
   * Síntese" sozinho não diz QUAL decisão é, e o texto sozinho não diz de que
   * ponto da matriz ele saiu.
   */
  /**
   * `vinculada` muda o rótulo da primeira opção, e isso não é enfeite: ela é a
   * única maneira de DESFAZER o vínculo, e "(não vinculado a uma escolha)" se
   * lê como a descrição de um estado, não como uma ação. Numa lista de
   * dezenas de escolhas — no celular, um seletor que abre rolado na opção
   * atual — a pessoa não achava o caminho de volta e pedia um botão de
   * desvincular que já existia (pedido do cliente, 2026-11-02).
   */
  opcoesCascata(vinculada = false) {
    const nomeH = (id) => this.cascata.horizontes.find((h) => h.id == id)?.nome || '?';
    const nomeD = (id) => this.cascata.drivers.find((d) => d.id == id)?.nome || '?';
    const nomeE = (id) => (id ? this.cascata.eixos.find((e) => e.id == id)?.nome : 'Síntese') || 'Síntese';
    return [{
      valor: '',
      rotulo: vinculada
        ? '— Desvincular: esta frente não executa nenhuma escolha —'
        : '(não vinculado a uma escolha)',
    }].concat(
      (this.cascata.escolhas || [])
        .map((e) => ({
          valor: e.id,
          rotulo: `${nomeH(e.horizonte_id)} · ${nomeD(e.driver_id)} · ${nomeE(e.eixo_id)} — `
            + `${String(e.escolha).replace(/\s+/g, ' ').slice(0, 70)}`,
        }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')));
  },

  modalIniciativa(projetoId, ini) {
    // A escolha da cascata é da FRENTE (decisão do cliente, 2026-10-26): era do
    // projeto, e um projeto executa pedaços de mais de uma decisão — quem
    // executa um pedaço é a frente. A Matriz de Execução lê por aqui.
    const opcoesCascata = this.opcoesCascata(!!(ini && ini.cascata_id));
    Modal.abrir({
      titulo: ini ? 'Editar iniciativa' : 'Nova iniciativa',
      url: ini ? `/api/iniciativas/${ini.id}` : '/api/iniciativas',
      valores: ini
        ? { ...ini, cascata_id: ini.cascata_id ?? '', planejamento_id: this.plan.id, projeto_id: projetoId }
        : { planejamento_id: this.plan.id, projeto_id: projetoId, cascata_id: '' },
      // Sem campo de status: o da frente é consequência das ações (todas
      // concluídas fecham a frente sozinhas — Consolidacao), e um seletor aqui
      // gravaria um valor que a primeira leitura apaga.
      campos: [
        { nome: 'planejamento_id', rotulo: '', tipo: 'hidden' },
        { nome: 'projeto_id', rotulo: '', tipo: 'hidden' },
        { nome: 'titulo', rotulo: 'Iniciativa (frente de trabalho)', obrigatorio: true,
          exemplo: 'Ex.: Licenciamento e obra civil',
          ajuda: 'Agrupa as ações de uma mesma frente dentro do projeto.' },
        { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', linhas: 2 },
        { nome: 'cascata_id', rotulo: 'Escolha da Cascata que esta frente executa',
          tipo: 'select', opcoes: opcoesCascata,
          ajuda: opcoesCascata.length > 1
            ? ('Liga a frente à decisão que a originou — é o que permite ler, na Cascata, o que cada '
              + 'escolha virou. Para desfazer o vínculo, escolha a PRIMEIRA opção da lista.')
            : 'Nenhuma escolha cadastrada ainda: preencha a Cascata para poder vincular.' },
      ],
    });
  },

  // Status da ação: os automáticos aparecem, mas não podem ser escolhidos
  opcoesStatusAcao(atual) {
    const automatico = atual === 'ATRASADO' ? 'ATRASADO' : 'NAO_INICIADO';
    const opcoes = [{
      valor: automatico,
      rotulo: `${STATUS_ACAO[automatico][0]} (automático)`,
    }];
    for (const v of STATUS_MANUAIS) opcoes.push({ valor: v, rotulo: STATUS_ACAO[v][0] });
    return opcoes;
  },

  /**
   * Rótulo, nome da categoria e cor de um fator, seja ele de que etapa for.
   *
   * A fila do plano de ação recebe PESTEL, Porter e SWOT pela mesma porta, mas
   * o vocabulário de cada um mora num lugar diferente: a SWOT tem quadrantes
   * (`Diag.QUADRANTES`) e as outras duas têm categorias em tuplas
   * (`Diag.CATEGORIAS_ETAPA`, no formato `[valor, rótulo, cor, dica]`). Ler os
   * dois formatos aqui, e só aqui, evita que a fila e o modal de conversão
   * repitam o `if (origem === 'SWOT')` cada um do seu jeito — foi assim que a
   * Coleta acabou mostrando rótulos com outra caixa dos da seção.
   *
   * O fallback é o próprio valor cru: categoria desconhecida (etapa nova, dado
   * antigo) aparece feia, mas aparece — sumir do selo seria pior.
   */
  rotuloEtapa(origem) {
    return Diag.ROTULO_ETAPA[origem] || origem || '';
  },

  categoriaDoFator(origem, categoria) {
    if (origem === 'SWOT') {
      return { rotulo: Diag.QUADRANTES[categoria] || categoria || 'SWOT',
        cor: Diag.CORES_QUADRANTE[categoria] || '#007a45' };
    }
    const achado = (Diag.CATEGORIAS_ETAPA[origem] || []).find(([v]) => v === categoria);
    return { rotulo: achado ? achado[1] : (categoria || ''), cor: achado ? achado[2] : '#5a3e2b' };
  },

  rotuloCategoria(origem, categoria) {
    return this.categoriaDoFator(origem, categoria).rotulo;
  },

  corCategoria(origem, categoria) {
    return this.categoriaDoFator(origem, categoria).cor;
  },

  /**
   * O seletor «Plano de trabalho» (áreas internas, cliente 2026-12-05). Só existe no Corporativo — nos
   * negócios devolve vazio e a tela fica como sempre foi. Primeiro vem a Direção (o plano corporativo de
   * sempre, só para quem a vê), depois cada área com o tanto de itens esperando no backlog.
   */
  seletorPlanoTrabalho() {
    if (!App.contexto.corporativo || !this.areas.length) return '';
    const direcao = App.sessao.veTudo
      ? `<option value="" ${this.areaId ? '' : 'selected'}>Direção e Diretoria — plano corporativo</option>` : '';
    const opcoes = this.areas.map((a) => `<option value="${a.id}" ${a.id === this.areaId ? 'selected' : ''}>${
      Modal.esc(a.nome)}${a.backlog ? ` · ${a.backlog} no backlog` : ''}</option>`).join('');
    return `<label class="d-flex gap-2 align-items-center small mb-0 seletor-plano-trabalho">
      <span class="text-muted text-nowrap">Plano de trabalho</span>
      <select class="form-select form-select-sm" data-plano-trabalho
        aria-label="Plano de trabalho do Corporativo: Direção ou uma área interna">${direcao}${opcoes}</select>
    </label>`;
  },

  /** Novo item do backlog da área, ou a edição de um que está na fila (texto e prioridade). */
  modalBacklog(item) {
    if (!this.areaId) return;
    Modal.abrir({
      titulo: item ? 'Editar item do backlog' : 'Novo item no backlog',
      url: item ? `/api/backlog/${item.id}` : '/api/backlog',
      valores: { planejamento_id: this.plan.id, texto: item?.texto || '', prioridade: item?.prioridade || 'MEDIA' },
      campos: [
        { nome: 'planejamento_id', rotulo: '', tipo: 'hidden' },
        { nome: 'texto', rotulo: 'O que precisa ser feito', tipo: 'textarea', linhas: 4, obrigatorio: true,
          ajuda: 'Escreva como uma pendência da área; depois ela vira ação do plano.' },
        { nome: 'prioridade', rotulo: 'Prioridade', tipo: 'select', opcoes: [
          { valor: 'ALTA', rotulo: 'Alta' }, { valor: 'MEDIA', rotulo: 'Média' }, { valor: 'BAIXA', rotulo: 'Baixa' }] },
      ],
    });
  },

  // Pendências encaminhadas ao plano de ação e ainda sem ação criada: ideias da
  // coleta, fatores do PESTEL/Porter/SWOT, cruzamentos (TOWS) e itens da Análise
  // de Cenário, na mesma fila. O selo diz de onde cada uma veio.
  cartaoIdeiasAcao(pendentes) {
    // No plano de uma área o cartão fica mesmo com a fila vazia: é dele o "+ Novo item no backlog".
    if ((!pendentes || !pendentes.length) && !this.areaId) return '';
    const podeConverter = App.podeEditar();
    // Quatro origens, um selo cada. O do cruzamento mostra o BLOCO (atacar,
    // defender…), que é o que diz de que leitura da SWOT a estratégia nasceu —
    // o rótulo do par já vai no texto.
    const selo = (p) => {
      // O backlog mostra a PRIORIDADE no selo — é ela que ordena a fila dele.
      if (p.origem === 'BACKLOG') {
        const cor = { ALTA: 'text-bg-danger', MEDIA: 'text-bg-warning', BAIXA: 'text-bg-secondary' }[p.prioridade] || 'text-bg-light';
        const nome = this.areas.find((a) => a.id === this.areaId)?.nome || '';
        return `<span class="badge ${cor}" title="Prioridade ${Modal.esc(p.prioridade)}">${
          { ALTA: 'Alta', MEDIA: 'Média', BAIXA: 'Baixa' }[p.prioridade] || ''}</span>
          <span class="badge text-bg-light border" title="Backlog da área">Backlog · ${Modal.esc(nome)}</span>`;
      }
      if (p.origem === 'TOWS') {
        const b = SecaoCruzamentos.bloco(p.categoria);
        return `<span class="badge text-bg-light border" title="Cruzamento da SWOT · ${
          Modal.esc(b?.rotulo || p.categoria)}">TOWS · ${Modal.esc(b?.verbo || p.categoria)}</span>`;
      }
      // O cenário mostra o TIPO — situação atual ou tendência —, que é o que
      // muda a leitura da pendência: uma descreve o hoje, a outra é aposta.
      if (p.origem === 'CENARIO') {
        const t = SecaoCenario.TIPOS[p.categoria];
        return `<span class="badge text-bg-light border" title="Análise de Cenário · ${
          Modal.esc(t?.rotulo || p.categoria)}">Cenário · ${
          Modal.esc(t?.rotulo || p.categoria)}</span>`;
      }
      // PESTEL, Porter e SWOT são a mesma tabela e o mesmo campo de vínculo; o
      // que muda é o rótulo da categoria, que vive num catálogo por etapa.
      if (origensFator().includes(p.origem)) {
        const cat = SecaoProjetos.rotuloCategoria(p.origem, p.categoria);
        const etapa = SecaoProjetos.rotuloEtapa(p.origem);
        return `<span class="badge text-bg-light border" title="Fator do ${Modal.esc(etapa)} · ${
          Modal.esc(cat)}">${Modal.esc(etapa)} · ${Modal.esc(cat)}</span>`;
      }
      return `<span class="badge text-bg-light border">Coleta · ${Modal.esc(p.autor)}</span>`;
    };
    // O selo e o botão são UM bloco, encostado à direita. Soltos como irmãos do
    // texto, os três disputavam a mesma linha: com a pendência longa o selo
    // descia sozinho para baixo do texto e o botão ficava em cima, e cada linha
    // da fila quebrava num lugar diferente.
    //
    // `flex-sm-nowrap` é o que faz o grupo FICAR na linha do texto no
    // computador, e não é detalhe: num flex que quebra, o navegador quebra a
    // linha ANTES de encolher o item — então, com `flex-wrap`, um texto longo
    // empurrava o grupo para baixo mesmo havendo espaço de sobra depois de o
    // texto se acomodar em duas linhas. Sem a quebra, ele encolhe e o parágrafo
    // se ajeita sozinho ao lado dos botões.
    // No celular a quebra continua ligada (os dois não cabem em 390px), e ali o
    // `ms-auto` é que mantém o grupo à direita: margem automática vale por LINHA
    // no flex que quebra.
    const linhas = pendentes.map((p) => `
      <div class="d-flex align-items-center gap-2 flex-wrap flex-sm-nowrap ideia-acao" data-ideia-acao="${p.chave}">
        <span class="small flex-grow-1 texto-pendencia${p.origem === 'BACKLOG' ? ' texto-backlog' : ''}">${Modal.esc(p.texto_tratado || p.texto)}
          <span class="text-muted">${p.votos ? ` · ★ ${p.votos}` : ''}</span></span>
        <span class="ms-auto d-flex align-items-center gap-2 flex-shrink-0 acoes-pendencia">
          ${selo(p)}
          ${podeConverter && p.origem === 'BACKLOG' ? `<button class="btn btn-sm btn-outline-secondary"
            data-editar-backlog="${p.chave}" title="Editar o texto e a prioridade" aria-label="Editar item do backlog">✎</button>` : ''}
          ${podeConverter ? `<button class="btn btn-sm btn-verde"
            data-virar-acao="${p.chave}">Transformar em ação</button>
          <button class="btn btn-sm btn-outline-danger" data-tirar-fila="${p.chave}"
            title="Tirar da fila de vez — o registro continua na análise dele"
            aria-label="Tirar da fila de vez">×</button>` : ''}
        </span>
      </div>`).join('');
    return `<div class="card mb-3 card-ideias-acao"><div class="card-body py-2 px-3">
      <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap">
        <div class="rotulo-secao">Aguardando plano de ação (${pendentes.length})</div>
        ${this.areaId && podeConverter ? '<button class="btn btn-sm btn-outline-success" data-novo-backlog>+ Novo item no backlog</button>' : ''}
      </div>
      <div class="small text-muted mb-2">${this.areaId
    ? 'O backlog desta área — atribua cada item a uma iniciativa para virar ação, ou tire da fila (×) o que não vai virar.'
    : 'Vindas da coleta, da SWOT e dos cruzamentos — atribua cada uma a uma iniciativa para virar ação, ou tire da fila (×) o que não vai virar.'}</div>
      ${linhas || '<div class="small text-muted py-2">Nenhum item aguardando. Use «+ Novo item no backlog» para registrar a próxima pendência da área.</div>'}
    </div></div>`;
  },

  /**
   * O × da fila: tira a pendência de "aguardando plano de ação" DE VEZ. Pedido
   * do cliente (2026-09-03). O registro não é apagado — o fator segue na
   * análise, o cruzamento na SWOT, a ideia volta à matriz da Coleta —, só
   * deixa de esperar uma ação. É o mesmo "desmarcar" de cada origem
   * (`plano-acao` com `marcar: false`; `reabrir` na Coleta), chamado daqui
   * porque a fila é onde a pessoa vê a pendência que não quer mais.
   * A chave da pendência diz a origem pela primeira letra (ver `carregar`).
   */
  async tirarDaFila(chave, texto) {
    const id = Number(chave.slice(1));
    const rota = {
      c: [`/api/coleta/${id}/reabrir`, {}],
      f: [`/api/fatores/${id}/plano-acao`, { marcar: false }],
      x: [`/api/cruzamentos/${id}/plano-acao`, { marcar: false }],
      n: [`/api/cenario/${id}/plano-acao`, { marcar: false }],
      b: [`/api/backlog/${id}/retirar`, {}],
    }[chave[0]];
    if (!rota) return;
    const resumo = (texto || '').length > 90 ? `${texto.slice(0, 90)}…` : texto;
    if (!confirm(`Tirar «${resumo}» da fila de plano de ação?\n\n`
      + (chave[0] === 'b'
        ? 'O item continua registrado no backlog da área (como retirado); só deixa de aguardar uma ação.'
        : 'O registro continua na análise de origem (a ideia volta à matriz da Coleta); '
          + 'só deixa de aguardar uma ação.'))) return;
    try {
      await App.api(rota[0], { planejamento_id: this.plan.id, ...rota[1] });
    } catch (e) {
      alert(e.message);
    }
    this.carregar();
  },

  // Transforma uma pendência numa ação (desdobramento) de uma iniciativa,
  // guardando o vínculo com a origem — a ideia da coleta, o fator do
  // diagnóstico, o cruzamento da SWOT ou o item da Análise de Cenário.
  modalConverterAcao(ideia, aoSalvar = null) {
    if (!ideia) return;
    // O vínculo é por TABELA, não por análise: PESTEL, Porter e SWOT são todos
    // `fator`, e fecham pelo mesmo `fator_id`. O cenário é outra tabela e por
    // isso é outro campo, embora o gesto do usuário seja o mesmo.
    const deFator = origensFator().includes(ideia.origem);
    const doCruzamento = ideia.origem === 'TOWS';
    const doCenario = ideia.origem === 'CENARIO';
    const doBacklog = ideia.origem === 'BACKLOG';
    // Causa de um tratamento de desvio (2026-12-27): aberto pela janela do tratamento, não pela fila.
    const doDesvio = ideia.origem === 'DESVIO';
    // O campo que fecha o vínculo, um por origem. Mandar mais de um faria o
    // servidor fechar um vínculo que ninguém pediu.
    const campoOrigem = doCruzamento ? 'cruzamento_id'
      : (deFator ? 'fator_id' : (doCenario ? 'cenario_item_id' : (doBacklog ? 'backlog_item_id' : (doDesvio ? 'desvio_causa_id' : 'coleta_item_id'))));
    const blocoCruz = doCruzamento ? SecaoCruzamentos.bloco(ideia.categoria) : null;
    const tipoCen = doCenario ? SecaoCenario.TIPOS[ideia.categoria] : null;

    /**
     * As quatro frases que o modal muda conforme a origem: o título, o rótulo
     * do campo que mostra a pendência, a pergunta do destino e a barra colorida
     * ao lado do texto.
     *
     * Um objeto por origem, e não ternários aninhados: com três origens os
     * ternários já ocupavam quatro linhas cada, repetidos em quatro lugares do
     * formulário — e a quarta origem teria de ser encaixada em todos eles, na
     * mesma ordem, sem esquecer nenhum. Aqui a origem nova é uma chave a mais.
     */
    const falas = {
      TOWS: {
        titulo: 'Transformar cruzamento em ação',
        rotulo: 'Cruzamento da SWOT',
        pergunta: 'Onde este cruzamento vira ação?',
        // No cruzamento o texto é a ESTRATÉGIA e o rótulo do par vai na barra:
        // é a estratégia que descreve o que fazer, e é dela que sai o "o quê".
        barra: { cor: blocoCruz?.cor || '#007a45',
          titulo: `${blocoCruz?.verbo || 'cruzamento'} — ${ideia.rotulo || ''}` },
      },
      FATOR: {
        titulo: `Transformar fator do ${SecaoProjetos.rotuloEtapa(ideia.origem)} em ação`,
        rotulo: `Fator do ${SecaoProjetos.rotuloEtapa(ideia.origem)}`,
        pergunta: 'Onde este fator vira ação?',
        barra: { cor: SecaoProjetos.corCategoria(ideia.origem, ideia.categoria),
          titulo: SecaoProjetos.rotuloCategoria(ideia.origem, ideia.categoria) },
      },
      CENARIO: {
        titulo: 'Transformar item do cenário em ação',
        rotulo: 'Item da Análise de Cenário',
        pergunta: 'Onde este item vira ação?',
        barra: { cor: tipoCen?.cor || '#007a45', titulo: tipoCen?.rotulo || ideia.categoria || '' },
      },
      BACKLOG: {
        titulo: 'Transformar item do backlog em ação',
        rotulo: 'Item do backlog',
        pergunta: 'Onde este item vira ação?',
        barra: { cor: { ALTA: '#b3261e', MEDIA: '#b08d4f', BAIXA: '#6c757d' }[ideia.prioridade] || '#007a45',
          titulo: `Prioridade ${{ ALTA: 'alta', MEDIA: 'média', BAIXA: 'baixa' }[ideia.prioridade] || ''}` },
      },
      DESVIO: {
        titulo: 'Nova ação para bloquear a causa',
        rotulo: 'Causa que a ação bloqueia',
        pergunta: 'Onde esta ação entra?',
        barra: { cor: '#06432a', titulo: ideia.rotulo || '' },
      },
      COLETA: {
        titulo: 'Transformar ideia em ação',
        rotulo: 'Ideia da coleta',
        pergunta: 'Onde esta ideia vira ação?',
        barra: { cor: '#5a3e2b', titulo: ideia.autor },
      },
    };
    const fala = falas[doCruzamento ? 'TOWS' : (deFator ? 'FATOR' : (doCenario ? 'CENARIO' : (doBacklog ? 'BACKLOG' : (doDesvio ? 'DESVIO' : 'COLETA'))))];
    const projetos = this.projetos || [];
    const comIniciativas = projetos.filter((p) => (p.iniciativas || []).length);

    // A decisão vem PRIMEIRO e em voz alta: uma lista só, misturando
    // "Projeto › Iniciativa", "Projeto › ➕ nova iniciativa" e "➕ Novo projeto",
    // escondia as duas perguntas que importam — a frente de trabalho é nova ou
    // já existe? o projeto é novo ou já existe? — atrás de um seletor onde as
    // três coisas pareciam a mesma coisa. Pior: o nome digitado servia ora para
    // o projeto, ora para a iniciativa, ora para nada.
    // Só entram os caminhos possíveis: sem nenhum projeto cadastrado não há
    // iniciativa nem projeto existente para escolher.
    const destinos = [];
    if (comIniciativas.length) {
      destinos.push({ valor: 'INI', rotulo: 'Iniciativa que já existe' });
    }
    if (projetos.length) {
      destinos.push({ valor: 'NOVA_INI', rotulo: 'Nova iniciativa' });
    }
    destinos.push({ valor: 'NOVO_PROJ', rotulo: 'Projeto novo' });

    const opcoesIniciativa = comIniciativas.flatMap((p) => (p.iniciativas || []).map((ini) => ({
      // O par projeto+iniciativa anda junto: o servidor recusa iniciativa que
      // não pertença ao projeto informado, e mandar os dois de uma escolha só
      // torna impossível montar um par inválido pela tela.
      valor: `${p.id}:${ini.id}`, rotulo: `${p.titulo} › ${ini.titulo}`,
    })));
    const opcoesProjeto = projetos.map((p) => ({ valor: String(p.id), rotulo: p.titulo }));

    // Ano do projeto novo: era herdado da ideia, calado. Quando o ano dela caía
    // fora dos horizontes do ciclo, o salvamento morria com "nenhum horizonte
    // contempla o ano X" e não havia campo nenhum para corrigir.
    const anos = this.anosDoCiclo();
    const opcoesAno = anos.map((a) => ({ valor: a, rotulo: String(a) }));
    const anoIdeia = Number(ideia.ano) || 0;
    const anoPadrao = anos.includes(anoIdeia)
      ? anoIdeia
      : Math.min(Math.max(new Date().getFullYear(), anos[0] || 0), anos[anos.length - 1] || 9999);
    const mapaHorizontes = this.cascata.horizontes
      .map((h) => `${h.nome} ${h.ano_inicio}–${h.ano_fim}`).join(' · ');

    const nomeIdeia = ideia.texto_tratado || ideia.texto;
    Modal.abrir({
      titulo: fala.titulo,
      url: '/api/desdobramentos',
      valores: {
        planejamento_id: this.plan.id,
        [campoOrigem]: ideia.id,
        destino: destinos[0].valor,
        iniciativa_alvo: opcoesIniciativa[0]?.valor ?? '',
        projeto_alvo: opcoesProjeto[0]?.valor ?? '',
        iniciativa_nome: 'Ações',
        // No cruzamento o nome do projeto é o RÓTULO do par, não a estratégia:
        // o rótulo tem duas ou três palavras e a estratégia é um parágrafo.
        projeto_nome: doCruzamento ? (ideia.rotulo || nomeIdeia) : (doDesvio ? ideia.projeto : nomeIdeia),
        projeto_ano: anoPadrao,
        // A ação nasce aqui inteira: os mesmos padrões de uma ação nova no
        // cadastro, com o texto da ideia já no "O quê?"
        ...this.valoresNovaAcao(),
        // A causa não é a ação: ela vai para o "por quê", e o "o quê" fica para quem trata escrever.
        ...(doDesvio ? { por_que: `Bloquear a causa: ${ideia.texto}` } : { o_que: nomeIdeia }),
      },
      campos: [
        { nome: 'planejamento_id', rotulo: '', tipo: 'hidden' },
        { nome: campoOrigem, rotulo: '', tipo: 'hidden' },
        { nome: 'ideia', rotulo: fala.rotulo, tipo: 'info',
          texto: ideia.texto, barra: fala.barra },
        { nome: 'destino', rotulo: fala.pergunta,
          tipo: 'botoes', opcoes: destinos,
          ajuda: 'A ação sempre entra numa iniciativa, e toda iniciativa vive dentro de um projeto.' },
        { nome: 'iniciativa_alvo', rotulo: 'Em qual iniciativa?', tipo: 'select',
          opcoes: opcoesIniciativa, visivelSe: { campo: 'destino', valores: ['INI'] },
          ajuda: 'A frente de trabalho que já existe — o projeto dela vem junto.' },
        { nome: 'projeto_alvo', rotulo: 'Em qual projeto entra a nova iniciativa?', tipo: 'select',
          opcoes: opcoesProjeto, visivelSe: { campo: 'destino', valores: ['NOVA_INI'] } },
        { nome: 'projeto_nome', rotulo: 'Nome do novo projeto', obrigatorio: true,
          visivelSe: { campo: 'destino', valores: ['NOVO_PROJ'] },
          exemplo: 'Ex.: Aproveitamento de coprodutos' },
        { nome: 'projeto_ano', rotulo: 'Ano do novo projeto', tipo: 'select', opcoes: opcoesAno,
          visivelSe: { campo: 'destino', valores: ['NOVO_PROJ'] },
          nota: mapaHorizontes
            ? `O horizonte é definido pelo ano: ${mapaHorizontes}.`
            : 'Cadastre os horizontes do ciclo em Cadastros para o ano ser aceito.' },
        { nome: 'iniciativa_nome', rotulo: 'Nome da nova iniciativa', obrigatorio: true,
          visivelSe: { campo: 'destino', valores: ['NOVA_INI', 'NOVO_PROJ'] },
          exemplo: 'Ex.: Licenciamento e obra civil',
          ajuda: 'A frente de trabalho que vai receber a ação. No projeto novo, é a primeira dele.' },
        // Daqui para baixo é a ação inteira, a MESMA lista do cadastro: quem
        // direciona a ideia sai daqui com prazo, repetição, custo e status
        // definidos, em vez de ter de reabrir a ação depois para completá-la.
        ...this.camposAcao(),
      ],
      transformar: (d) => {
        // Os campos que só decidem o DESTINO ficam fora do payload: o servidor
        // lê projeto_id/iniciativa_id/projeto_novo/iniciativa_nova, e mandar os
        // nomes da tela junto confundiria quem for ler a requisição. O resto é
        // a ação inteira, pela mesma regra de repetição do cadastro.
        const {
          destino, iniciativa_alvo: iniAlvo, projeto_alvo: projAlvo,
          projeto_nome: projNome, projeto_ano: projAno, iniciativa_nome: iniNome,
          ...acao
        } = d;
        const base = this.transformarAcao(acao);
        if (destino === 'INI') {
          const [pid, iid] = String(iniAlvo || '').split(':');
          return { ...base, projeto_id: Number(pid), iniciativa_id: Number(iid) };
        }
        if (destino === 'NOVA_INI') {
          return { ...base, projeto_id: Number(projAlvo), iniciativa_nova: iniNome };
        }
        return {
          ...base, projeto_novo: projNome, projeto_ano: Number(projAno),
          projeto_responsavel: base.quem, iniciativa_nova: iniNome,
        };
      },
      aoSalvar: aoSalvar || (() => this.carregar()),
    });
  },

  /**
   * Os campos da AÇÃO, em lista única para os dois formulários que a escrevem:
   * o cadastro (`modalDesdobramento`) e o direcionamento de uma ideia da coleta
   * (`modalConverterAcao`). O direcionamento pedia só o quê/quem/prioridade e
   * criava a ação sem como, sem prazo, sem repetição, sem custo e sem status —
   * quem direcionava tinha de abrir a ação de novo, no cadastro, para terminar
   * o serviço. Escritos separados, os dois formulários voltariam a divergir no
   * primeiro campo novo.
   *
   * Ordem: o quê, como, quem, a CAIXA da repetição e, por último, a linha
   * "prioridade + status" e os ganhos previstos. Duas regras dessa ordem não
   * são estéticas: o prazo mora DENTRO da caixa da repetição porque é a
   * repetição que decide qual prazo existe — a grade de dias ou o período de
   * execução —, e os ganhos, único campo opcional, ficam por último, no caminho
   * do Salvar. "Quem?" é o que amarra a ação a uma pessoa: é de
   * `quem_usuario_id` que saem os avisos por e-mail e o filtro de "minhas
   * ações".
   */
  camposAcao(dd = null) {
    return [
      // "Por quê?", "Onde?" e o "Quando?" em texto livre saíram do formulário;
      // os valores dos registros antigos seguem preservados nos campos ocultos.
      // Eles vêm todos JUNTOS no topo de propósito: um hidden no meio da lista
      // cortaria a vizinhança de que a caixa e a linha dependem para agrupar.
      { nome: 'por_que', rotulo: '', tipo: 'hidden' },
      { nome: 'onde', rotulo: '', tipo: 'hidden' },
      { nome: 'quando_', rotulo: '', tipo: 'hidden' },
      // O progresso NÃO é campo deste formulário: ele evolui pela barra do
      // próprio cartão, e pop-up só existe nas fronteiras dos 100% (concluir /
      // sair da conclusão). O hidden preserva o valor atual na edição — sem
      // ele, o UPDATE zeraria o percentual a cada ajuste de texto.
      { nome: 'progresso', rotulo: '', tipo: 'hidden' },
      // Os dois campos de texto da ação nascem com UMA linha e crescem com o
      // que está sendo escrito até cinco; passando disso rolam por dentro, e a
      // alça do canto estica quando a pessoa quiser mais espaço. `maxLinhas` é
      // também o que lhes dá o par de botões do alto (ditar e ver mais).
      { nome: 'o_que', rotulo: 'O quê?', obrigatorio: true, tipo: 'textarea', linhas: 1,
        maxLinhas: 5, exemplo: 'Ex.: Contratar projeto executivo dos silos' },
      { nome: 'como', rotulo: 'Como?', obrigatorio: true, tipo: 'textarea', linhas: 1,
        maxLinhas: 5, exemplo: 'Descreva como executar...' },
      { nome: 'quem', rotulo: 'Quem?', tipo: 'selecao_livre', opcoes: this.responsaveis,
        obrigatorio: true, vazio: '(selecione o responsável)',
        ajuda: 'Pesquise um usuário cadastrado ou digite um nome de fora do sistema — nesse caso, quem responde pela ação e recebe os avisos é o gestor do negócio.' },
      // ─── A CAIXA DA REPETIÇÃO ───────────────────────────────────────────
      // A escolha e tudo que ela revela ficam dentro de um painel só: os
      // campos que aparecem aqui NÃO são do formulário, são desta decisão.
      // Soltos, trocar "todo mês" por "não se repete" trocava blocos que
      // pareciam não ter relação um com o outro.
      // "Não se repete" SAIU (pedido do cliente, 2026-11-10: "a opção não se
      // repete não faz mais sentido; remova e transfira as datas para a opção
      // de em datas específicas"). Ela dizia a mesma coisa que "em datas
      // específicas" com uma data só, e duas maneiras de dizer o mesmo fazem
      // quem cadastra escolher entre elas sem critério. As ações que estavam
      // nela foram convertidas pela migração, com o período virando a primeira
      // linha da lista.
      { nome: 'recorrencia', rotulo: 'Repetição', tipo: 'select', caixa: 'repeticao', opcoes: [
        // Datas avulsas (pedido do cliente, 2026-11-09): a ação que acontece
        // em períodos escolhidos a dedo — um treinamento em abril e outro em
        // agosto. Não é grade: nada se calcula, e as únicas datas que valem
        // são as digitadas. É o PADRÃO, por ser o caso de longe mais comum.
        { valor: 'DATAS', rotulo: 'Em datas específicas' },
        { valor: 'SEMANAL', rotulo: 'Repetir toda semana' },
        { valor: 'MENSAL', rotulo: 'Repetir todo mês' },
      ] },
      // Semanal e mensal aceitam MAIS DE UM dia ("toda segunda e quinta",
      // "todo dia 5 e 20"): com um dia só, a mesma rotina virava duas ações.
      { nome: 'recorrencia_dias_semana', rotulo: 'Selecione o dia da semana para repetir:',
        tipo: 'dias', grade: 'semana', caixa: 'repeticao',
        visivelSe: { campo: 'recorrencia', valores: ['SEMANAL'] },
        opcoes: DIAS_SEMANA.map(([valor, rotulo]) => ({ valor, rotulo: rotulo.replace('-feira', '') })),
        ajuda: 'A ação se renovará automaticamente nos dias selecionados de cada semana.' },
      // O dia do mês sai por LISTA, somando fichas (pedido do cliente,
      // 2026-11-03). Os 31 botões ocupavam cinco fileiras do celular para
      // mostrar, na maior parte, dias que ninguém ia marcar; a lista ocupa
      // uma linha e o que cresce é o que já foi escolhido. A escolha continua
      // múltipla — "todo dia 5 e 20" é uma rotina, não duas ações.
      { nome: 'recorrencia_dias_mes', rotulo: 'Dia do mês em que haverá repetição:',
        tipo: 'dias', grade: 'mes', estilo: 'select', caixa: 'repeticao',
        vazio: 'Escolha um dia do mês…',
        visivelSe: { campo: 'recorrencia', valores: ['MENSAL'] },
        opcoes: Array.from({ length: 31 }, (_, i) => ({ valor: i + 1, rotulo: String(i + 1) })),
        ajuda: 'Escolha na lista. Pode somar mais de um dia — cada um sai pelo × da ficha.' },
      // ── De quando até quando a rotina vale ──────────────────────────────
      // Duas datas na mesma linha (pedido do cliente, 2026-11-03), e o filete
      // acima separa "que dias" de "de quando até quando": são duas perguntas,
      // e emendadas viravam uma lista só.
      //
      // O INÍCIO é de quando a ação passa a ser monitorada: antes dele a
      // primeira ocorrência caía sempre em "a partir de hoje", e quem cadastra
      // em novembro a rotina que começa em fevereiro via a ação vencer já na
      // semana seguinte. Em branco no formulário não existe — ele nasce com
      // HOJE, que é o que o sistema fazia calado.
      //
      // O FIM é OPCIONAL: em branco, a rotina não tem prazo para terminar —
      // segue reabrindo até alguém encerrá-la ou lhe dar uma data.
      { nome: 'recorrencia_de', rotulo: 'Data início da repetição', tipo: 'date',
        caixa: 'repeticao', obrigatorio: true, linha: 'repeticao-datas',
        visivelSe: { campo: 'recorrencia', valores: ['SEMANAL', 'MENSAL'] },
        ajuda: 'A partir desta data a ação passa a ser monitorada.' },
      { nome: 'recorrencia_ate', rotulo: 'Data fim da repetição', tipo: 'date',
        caixa: 'repeticao', linha: 'repeticao-datas',
        visivelSe: { campo: 'recorrencia', valores: ['SEMANAL', 'MENSAL'] },
        ajuda: 'Opcional — em branco, a repetição fica por tempo indeterminado.' },
      // A lista de datas, dentro da caixa da repetição e pela mesma razão que a
      // grade: ela responde "quando?", e qual das duas aparece depende da
      // escolha logo acima. Desde 2026-11-10 ela é o ÚNICO jeito de digitar uma
      // data: o "Quando? (Prazo de Execução)" do antigo "não se repete" saiu, e
      // a ação de uma data só é esta lista com uma linha.
      { nome: 'periodos', rotulo: 'Quando? (datas em que a ação acontece)',
        tipo: 'periodos', caixa: 'repeticao',
        visivelSe: { campo: 'recorrencia', valores: ['DATAS'] },
        ajuda: 'Uma linha por data — uma só, se a ação acontece uma vez. A ação cobra a '
          + 'primeira em aberto; ao concluí-la, ela reabre sozinha na próxima.' },
      // ─── fim da caixa ───────────────────────────────────────────────────
      // Prioridade e Status dividem UMA linha (também no celular): as opções
      // da prioridade empilhadas na vertical para os rótulos não espremerem
      { nome: 'prioridade', rotulo: 'Prioridade', tipo: 'botoes', vertical: true,
        linha: 'prioridade-status', opcoes:
        Object.entries(PRIORIDADES).map(([valor, [rotulo]]) => ({ valor, rotulo })) },
      { nome: 'status', rotulo: 'Status', tipo: 'select', linha: 'prioridade-status',
        opcoes: this.opcoesStatusAcao(dd?.status),
        ajuda: '“No prazo” e “Atrasada” saem da data de fim.' },
      // Os ganhos são o ÚLTIMO campo antes do Salvar: é o único opcional da
      // lista e o que menos gente preenche — quem só descreve a ação chega ao
      // botão sem passar por ele.
      { nome: 'quanto', rotulo: 'Ganhos previstos (R$)', tipo: 'moeda',
        exemplo: 'R$ 0,00', ajuda: 'Apenas números (ex.: 1500,00).' },
    ];
  },

  /**
   * Os dias da grade de repetição de uma ação. `recorrencia_dias` é o CSV do
   * mensal com vários dias; `recorrencia_dia` é o fallback das ações criadas
   * antes de a coluna existir — sem ele, editar uma ação mensal antiga abriria
   * o formulário com nenhum dia marcado e o salvamento seria recusado.
   */
  diasDaAcao(dd) {
    const csv = String(dd?.recorrencia_dias ?? '').trim();
    if (csv) return csv.split(',').map(Number).filter(Boolean);
    return dd?.recorrencia_dia ? [Number(dd.recorrencia_dia)] : [];
  },

  /**
   * Valores iniciais de uma ação que ainda não existe. As duas grades nascem
   * VAZIAS: pré-marcar um dia gravaria uma rotina que ninguém escolheu, e a
   * grade é justamente o que decide quando a ação vence.
   *
   * O início da repetição nasce em HOJE — é exatamente o que o servidor fazia
   * calado antes de o campo existir, e um obrigatório em branco na abertura
   * faria toda ação recorrente começar com um erro na tela.
   */
  /**
   * As datas que o formulário mostra para uma ação que já existe.
   *
   * Em `DATAS` são as da tabela. Em `NENHUMA` — ação legada que a migração não
   * alcançou, por não ter fim previsto — é o período dela virando a primeira
   * linha: é a mesma transferência, só que na tela. Na grade semanal/mensal não
   * há lista nenhuma, e o `data_fim` de lá é calculado, não digitado.
   */
  periodosDaAcao(dd) {
    if (!dd) return [];
    if (dd.recorrencia === 'DATAS') return dd.periodos || [];
    if (dd.recorrencia === 'NENHUMA' && (dd.data_inicio || dd.data_fim)) {
      return [{ data_inicio: dd.data_inicio || '', data_fim: dd.data_fim || '' }];
    }
    return [];
  },

  valoresNovaAcao() {
    return {
      progresso: 0, prioridade: 'MEDIA', status: 'NAO_INICIADO', recorrencia: 'DATAS',
      recorrencia_de: this.hojeISO(),
      recorrencia_dias_semana: [], recorrencia_dias_mes: [],
      // Uma linha em branco para a lista nascer com onde digitar.
      periodos: [],
    };
  },

  /**
   * "2 de 3 datas" — o retrato das datas avulsas numa linha.
   *
   * Existe porque a ação mostra UMA data (a do período corrente), e sem este
   * resumo não há nada na tela dizendo que há outras combinadas. Quem abrisse
   * a ação em maio veria só "Prazo: 30/08" e concluiria que o treinamento de
   * abril nunca foi planejado.
   */
  resumoDatas(a) {
    if (a.recorrencia !== 'DATAS') return '';
    const lista = a.periodos || [];
    if (!lista.length) return '';
    const feitas = lista.filter((p) => p.concluido_em).length;
    const total = lista.length;
    if (feitas >= total) return `${total} de ${total} concluída${total > 1 ? 's' : ''}`;
    return `${feitas + 1}ª de ${total}${feitas ? ` (${feitas} concluída${feitas > 1 ? 's' : ''})` : ''}`;
  },

  /**
   * A grade de dias enviada depende do tipo de repetição: os dias da semana, os
   * do mês, ou nenhum. As DUAS grades saem do payload nos dois casos: o
   * formulário guarda a que está escondida (para a troca de opção não apagar o
   * que já foi marcado), e o servidor só conhece `recorrencia_dias`.
   *
   * Da ação que se repete vai o INÍCIO e não vai o fim: o fim é a próxima
   * ocorrência, que quem calcula é o servidor a partir da grade — mandá-lo
   * daqui gravaria o "fim previsto" escondido do formulário, que é justamente
   * o que não vale mais para ela. O início é a data a partir da qual a rotina
   * passa a ser monitorada (pedido do cliente, 2026-11-03) e viaja no mesmo
   * `data_inicio` de sempre: é a mesma coluna, com o mesmo sentido — o começo
   * da ocorrência em curso.
   */
  transformarAcao(dados) {
    const {
      recorrencia_dias_semana: sem, recorrencia_dias_mes: mes, recorrencia_de: de, ...resto
    } = dados;
    if (resto.recorrencia === 'SEMANAL' || resto.recorrencia === 'MENSAL') {
      const dias = resto.recorrencia === 'SEMANAL' ? sem : mes;
      return {
        ...resto, data_inicio: de || '', data_fim: '', recorrencia_dias: (dias || []).map(Number),
      };
    }
    // Datas avulsas, e é o que a tela manda em todo o resto desde que "não se
    // repete" saiu: quem diz o vencimento é a LISTA, e o servidor resolve dali
    // o período corrente. Mandar `data_fim` daqui gravaria o "fim previsto" do
    // campo escondido — o mesmo erro que a rotina semanal evita logo acima.
    return {
      ...resto, recorrencia: 'DATAS',
      data_inicio: '', data_fim: '', recorrencia_dias: [], recorrencia_ate: '',
    };
  },

  /**
   * O formulário da ação.
   *
   * Quando a ação NASCE sem frente decidida — é o caso do "+ Ação" no
   * cabeçalho do projeto, o único caminho de cadastro desde que o botão saiu
   * de dentro de cada frente —, a frente de destino vira a PRIMEIRA pergunta,
   * com a opção de criar uma na hora. É o mesmo par de campos que
   * `modalConverterAcao` já usava para direcionar uma ideia da coleta, e o
   * servidor aceita os dois caminhos (`iniciativa_id` OU `iniciativa_nova`,
   * ver `ProjetoController::salvarDesdobramento`).
   *
   * Na EDIÇÃO a frente não é perguntada: ela já está escolhida e muda-se de
   * frente arrastando o cartão, não por um seletor escondido no meio do
   * formulário. Por isso o campo segue oculto sempre que já há `iniciativaId`.
   */
  modalDesdobramento(projetoId, dd, iniciativaId = null) {
    const escolherFrente = !dd && !iniciativaId;
    const frentes = ((this.projetos || [])
      .find((p) => Number(p.id) === Number(projetoId))?.iniciativas) || [];
    // O valor vazio é a "nova frente": o servidor lê `iniciativa_id` como
    // inteiro, e 0 é exatamente o que manda ele olhar o `iniciativa_nova`.
    const opcoesFrente = [
      ...frentes.map((i) => ({ valor: String(i.id), rotulo: i.titulo })),
      { valor: '', rotulo: '➕ Nova frente de trabalho' },
    ];
    const campoFrente = escolherFrente
      ? [
        { nome: 'iniciativa_id', rotulo: 'Em qual frente de trabalho?', tipo: 'select',
          opcoes: opcoesFrente,
          ajuda: 'Toda ação vive dentro de uma frente do projeto.' },
        { nome: 'iniciativa_nova', rotulo: 'Nome da nova frente', obrigatorio: true,
          visivelSe: { campo: 'iniciativa_id', valores: [''] },
          exemplo: 'Ex.: Licenciamento e obra civil' },
      ]
      : [{ nome: 'iniciativa_id', rotulo: '', tipo: 'hidden' }];
    Modal.abrir({
      titulo: dd ? 'Editar ação' : 'Nova ação',
      url: dd ? `/api/desdobramentos/${dd.id}` : '/api/desdobramentos',
      bloqueio: dd ? { recurso: 'desdobramento', registro_id: dd.id, planejamento_id: this.plan.id } : null,
      valores: dd
        ? { ...dd, quanto: dd.quanto ?? '', planejamento_id: this.plan.id, projeto_id: projetoId,
            iniciativa_id: dd.iniciativa_id ?? iniciativaId,
            // Ação LEGADA em "não se repete" (a migração só converte quem tem
            // fim previsto) abre como datas específicas: a opção não existe
            // mais na tela, e sem esta troca o select cairia na primeira opção
            // da lista levando a ação junto, sem ninguém pedir.
            recorrencia: dd.recorrencia === 'NENHUMA' ? 'DATAS' : (dd.recorrencia || 'DATAS'),
            recorrencia_ate: dd.recorrencia_ate ?? '',
            // O início da repetição que a tela mostra é o da OCORRÊNCIA em
            // curso (`data_inicio`): é o que a ação está monitorando agora, e
            // é o valor que o servidor compara para saber se a grade mudou.
            // Numa ação antiga sem data, cai em hoje — o formulário não abre
            // com um obrigatório vazio que ninguém esvaziou.
            recorrencia_de: dd.data_inicio || this.hojeISO(),
            recorrencia_dias_semana: dd.recorrencia === 'SEMANAL' ? this.diasDaAcao(dd) : [],
            recorrencia_dias_mes: dd.recorrencia === 'MENSAL' ? this.diasDaAcao(dd) : [],
            // Os períodos chegam da API junto com a ação. Vazio vira uma linha
            // em branco pelo próprio campo, que é o que dá onde digitar.
            // A ação legada em "não se repete" entra com o período dela como
            // primeira linha: é a mesma transferência que a migração faz no
            // banco, aplicada ao que ela não alcançou.
            periodos: this.periodosDaAcao(dd) }
        : { planejamento_id: this.plan.id, projeto_id: projetoId,
            // Sem frente decidida, a primeira do projeto já vem escolhida — na
            // esmagadora maioria dos cadastros é nela que a ação entra, e o
            // projeto sem frente nenhuma cai direto na "nova frente".
            iniciativa_id: iniciativaId ?? (escolherFrente ? (opcoesFrente[0]?.valor ?? '') : null),
            iniciativa_nova: '',
            ...this.valoresNovaAcao() },
      transformar: (dados) => this.transformarAcao(dados),
      campos: [
        { nome: 'planejamento_id', rotulo: '', tipo: 'hidden' },
        { nome: 'projeto_id', rotulo: '', tipo: 'hidden' },
        ...campoFrente,
        ...this.camposAcao(dd),
      ],
      aoSalvar: (r) => {
        this.avisarReagendamento(r);
        App.recarregarSecaoAtiva();
      },
    });
  },

  /**
   * A exclusão de ação, frente ou projeto quando alguma ação NASCEU de uma
   * origem — fator, item de cenário, cruzamento, ideia da Coleta. Pedido do
   * cliente (2026-09-03): apagar a ação devolvia a origem para a fila de
   * "aguardando plano de ação" sem perguntar, e a fila enchia de pendências
   * que ninguém queria mais. Aqui a pessoa escolhe: devolver à fila (o
   * comportamento de sempre) ou tirar de vez — o registro continua na análise
   * dele, só deixa de esperar uma ação.
   *
   * É um MODAL do sistema, nunca `confirm()`: o navegador oferece "bloquear
   * caixas de diálogo" e, bloqueadas, o gesto simplesmente não acontecia.
   * Ação sem origem nenhuma não passa por aqui — perguntar o destino de uma
   * origem que não existe seria um diálogo sem sentido (quem chama confere
   * `origens` antes).
   */
  excluirComOrigens({ titulo, aviso, origens, url }) {
    const quantas = origens === 1 ? 'A origem desta ação' : `As ${origens} origens destas ações`;
    Modal.abrir({
      titulo,
      valores: { planejamento_id: this.plan.id, origens: 'devolver' },
      campos: [
        { nome: 'planejamento_id', rotulo: '', tipo: 'hidden' },
        { nome: 'aviso_exclusao', rotulo: '', tipo: 'info', texto: aviso },
        { nome: 'origens', rotulo: `${quantas} — o fator, o item de cenário, o cruzamento ou a ideia que virou ação:`,
          tipo: 'botoes', vertical: true, opcoes: [
            { valor: 'devolver', rotulo: 'Devolver para "Aguardando plano de ação"' },
            { valor: 'tirar', rotulo: 'Excluir de vez — sai da fila; o registro continua na análise dele' },
          ] },
      ],
      salvar: { rotulo: 'Excluir', perigo: true },
      enviar: (dados) => App.api(url, { planejamento_id: this.plan.id, origens: dados.origens }),
      aoSalvar: () => this.carregar(),
    });
  },

  /**
   * A saída dos 100% na barra do cartão: a ação estava concluída e alguém
   * precisa dizer em que status ela fica. (Chegar aos 100% não passa mais por
   * aqui: conclui direto, sem perguntar.) É um MODAL do sistema, nunca
   * `confirm()`: o navegador oferece "bloquear caixas de diálogo" e,
   * bloqueadas, o gesto simplesmente não acontecia — sem erro nenhum.
   * O percentual já vai junto, escondido; escolher "Concluída" devolve a
   * barra aos 100% (o servidor ignora o percentual rebaixado); fechar sem
   * salvar desfaz o ajuste (quem chama devolve a barra ao valor do servidor).
   */
  modalStatusAcao(acaoId, progresso, statusAtual, aoGravar) {
    Modal.abrir({
      titulo: 'A ação saiu dos 100%',
      url: `/api/desdobramentos/${acaoId}/progresso`,
      valores: { planejamento_id: this.plan.id, progresso, status: 'EM_ANDAMENTO' },
      campos: [
        { nome: 'planejamento_id', rotulo: '', tipo: 'hidden' },
        { nome: 'progresso', rotulo: '', tipo: 'hidden' },
        { nome: 'status', rotulo: `Com ${progresso}%, em que status a ação fica?`,
          tipo: 'select', opcoes: this.opcoesStatusAcao(statusAtual),
          ajuda: 'Ela estava concluída. Escolher "Concluída" mantém os 100%; fechar sem salvar mantém tudo como estava.' },
      ],
      aoSalvar: (r) => {
        if (aoGravar) aoGravar();
        this.avisarReagendamento(r);
        App.recarregarSecaoAtiva();
      },
    });
  },

  /**
   * Concluir uma ação que se repete não a encerra: ela volta na próxima data.
   * Sem este aviso o usuário marca "Concluída" e a vê reaparecer em aberto,
   * com outra data e 0%, sem entender o porquê.
   */
  avisarReagendamento(resposta) {
    const data = resposta?.reagendada_para;
    if (!data) return;
    alert(`Ocorrência concluída. Como esta ação se repete, ela volta em `
      + `${String(data).split('-').reverse().join('/')}.`);
  },

  // Datas, tamanhos e miniaturas dos anexos moram em `Comentarios`
  // (assets/js/comentarios.js), que o cenário também usa.
  quando(iso) { return Comentarios.quando(iso); },
  tamanho(bytes) { return Comentarios.tamanho(bytes); },
  miniaturaAnexo(a, podeApagar = false, ultimoSemTexto = false) {
    return Comentarios.miniaturaAnexo(a, this.plan.id, podeApagar, ultimoSemTexto);
  },

  /**
   * O botão que abre e fecha os comentários — e que, FECHADO, diz o que existe
   * atrás dele.
   *
   * Os comentários sempre foram um bloco que se abre a pedido, mas o botão era
   * mudo: para descobrir se uma ação tinha uma foto da obra anexada era preciso
   * abrir ação por ação. Com uma tela de dezenas de ações isso é o mesmo que
   * não ter o anexo. Agora o botão traz duas contagens — os comentários, num
   * selo redondo, e os anexos, atrás do clipe — e a ausência delas também
   * informa: botão liso é ação sem conversa nenhuma.
   *
   * Anexo é contado à parte de propósito: um comentário leva até cinco
   * arquivos e outro nenhum, então o número de comentários não responde
   * "quantas fotos há para ver".
   *
   * Aberto, o botão troca o rótulo por "Ocultar comentários" e larga os selos:
   * o bloco logo abaixo já traz o "N registro(s)", e repetir a conta ali seria
   * dizer duas vezes a mesma coisa a dois centímetros de distância.
   */
  botaoComentarios(refTipo, id, comentarios = 0, anexos = 0) {
    const aberto = this.comentariosAbertos?.refTipo === refTipo
      && this.comentariosAbertos?.refId === Number(id);
    const n = Number(comentarios) || 0;
    const ax = Number(anexos) || 0;
    const resumo = n
      ? [Vinculos.quantos(n, 'comentário', 'comentários'),
        Vinculos.quantos(ax, 'anexo', 'anexos')].filter(Boolean).join(' · ')
      : 'Nenhum comentário ainda';
    // Os selos são `aria-hidden`: quem usa leitor de tela ouve a mesma
    // contagem, em português, pelo `title` do botão — e ouvi-la duas vezes,
    // uma delas como "2 3" solto, é pior que não tê-la.
    const selos = aberto || !n ? '' : `<span class="selos-comentarios" aria-hidden="true"
      ><span class="badge rounded-pill selo-comentarios">${n}</span>${ax
        ? `<span class="selo-anexos"><svg width="12" height="12" focusable="false"
            ><use href="#i-clipe"/></svg>${ax}</span>` : ''}</span>`;
    return `<button class="btn btn-sm btn-outline-success btn-comentarios"
      data-comentarios="${refTipo}:${id}" aria-expanded="${aberto}"
      title="${Modal.esc(resumo)}">${aberto ? 'Ocultar comentários' : 'Comentários'}${selos}</button>`;
  },

  /**
   * Comentários com anexos — sucederam o diário de bordo. O bloco é o mesmo nos
   * dois níveis que o usam (projeto e ação) e também no cenário: o código mora
   * em `Comentarios.render`.
   */
  async renderComentarios() {
    const { refTipo, refId } = this.comentariosAbertos;
    await Comentarios.render(document.getElementById(`comentarios-${refTipo}-${refId}`), {
      planId: this.plan.id, refTipo, refId, aoMudar: () => this.renderComentarios(),
    });
  },

  modalComentario(refTipo, refId) {
    Comentarios.modal({ planId: this.plan.id, refTipo, refId, aoSalvar: () => this.renderComentarios() });
  },
};
