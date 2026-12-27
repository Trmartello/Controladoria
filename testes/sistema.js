// Bateria de sistema: percorre as seções do menu em desktop e celular e afirma que
// cada uma PINTA de verdade — não só que a casca do shell existe. Registra todo
// erro de página e de console: um `pageerror` numa seção é falha, mesmo que a
// tela pareça certa.
//
//   node testes/sistema.js
const { BASE, chromiumExec, playwright, esperar, entrar, vigiar, relatar, hojeNoServidor } = require('./comum');

/**
 * Clica com o elemento no MEIO da tela. A rolagem automática do Playwright o deixa no
 * topo, onde o cabeçalho fixo da DRE (e a barra do topo) podem cobri-lo — o que passou a
 * acontecer quando o quadro do ano saiu da tela do negócio (2026-11-27) e a página encurtou.
 */
async function clicarNoCentro(page, seletor, opcoes = {}) {
  // Sem animação: com rolagem suave a página ainda anda durante o clique e ele cai na linha vizinha.
  await page.$eval(seletor, (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(150);
  await page.click(seletor, opcoes);
}

const ok = [], bad = [], erros = [];
const t = (nome, cond, extra = '') => (cond ? ok : bad).push(nome + (extra ? ` — ${extra}` : ''));

/**
 * O ano da análise abre no primeiro ano PLANEJADO do ciclo (2027; ver
 * `Diag.ano`), mas a carga do deploy — PESTEL, Porter, SWOT, cenário — está
 * gravada no ano-base (2026). As provas que precisam de CONTEÚDO na tela (a
 * pesquisa, a GUT com fila, o dossiê) apontam para o ano da carga e devolvem o
 * padrão ao terminar; as que criam a própria massa usam `Diag.ano()`.
 */
const noAnoDaCarga = (page) => page.evaluate(() => {
  Diag.anoSelecionado = Number(Diag.cicloAtual().ano_base);
});
const noAnoPadrao = (page) => page.evaluate(() => { Diag.anoSelecionado = null; });

/**
 * Fecha o modal e só volta quando ele saiu MESMO da tela.
 *
 * Duas armadilhas, as duas já pagas nesta bateria:
 *
 * `Escape` depende de quem está com o foco, e formulário tem campo que engole a
 * tecla (o combobox do "Quem?" fecha o próprio painel e para a propagação ali).
 *
 * E o `hide()` do Bootstrap é um NO-OP enquanto a abertura ainda transiciona —
 * ele desiste calado se `_isTransitioning`. Pedir uma vez só deixava o modal de
 * pé; por isso o laço insiste até a classe `show` sair. Modal esquecido aberto
 * é invisível para a prova que o abriu e FATAL para a seguinte: o backdrop
 * intercepta o ponteiro, e o vermelho que aparece é um `hover` que não completa
 * numa tela que nem é a do defeito.
 */
async function fecharModal(page) {
  const ate = Date.now() + 8000;
  let quieto = 0;
  while (Date.now() < ate) {
    const aberto = await page.evaluate(() => {
      if (!document.getElementById('modal-form').classList.contains('show')) return false;
      Modal.bsModal?.hide();
      return true;
    });
    // Fechado precisa PERMANECER fechado por alguns ciclos. Aceitar o primeiro
    // "não está aberto" era a terceira armadilha: quando a espera pelo campo
    // estourava, o modal ainda não tinha SUBIDO, o fechamento respondia "já
    // está fechado" — e ele aparecia logo depois, para a prova seguinte.
    quieto = aberto ? 0 : quieto + 1;
    if (quieto >= 3) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

// Cada seção com a PROVA de que ela terminou de carregar: um seletor que só
// existe depois da carga. Esperar pelo `<section>` não serve — ele já está no
// shell, vazio, desde o começo.
const SECOES = [
  { id: 'painel', nome: 'Painel', prova: '#secao-painel table, #secao-painel .card, #secao-painel .alert' },
  { id: 'cadastros', nome: 'Cadastros', prova: '#secao-cadastros .nav-tabs' },
  { id: 'coleta', nome: 'Coleta e Tempestade', prova: '#secao-coleta h1, #secao-coleta .card' },
  { id: 'cenario', nome: 'Análise de Cenário', prova: '#secao-cenario h1' },
  { id: 'pestel', nome: 'PESTEL', prova: '#secao-pestel h1' },
  { id: 'porter', nome: 'Porter', prova: '#secao-porter h1' },
  { id: 'swot', nome: 'SWOT', prova: '#secao-swot h1' },
  { id: 'gut', nome: 'Matriz GUT', prova: '#secao-gut .gut-legenda-barra' },
  { id: 'cruzamentos', nome: 'Cruzamentos (TOWS)', prova: '#secao-cruzamentos [data-coluna-categoria]' },
  { id: 'acompanhamento', nome: 'Acompanhamento do plano', prova: '#secao-acompanhamento h1' },
  { id: 'cascata', nome: 'Cascata de Escolhas', prova: '#secao-cascata h1' },
  { id: 'projetos', nome: 'Plano de ação', prova: '#secao-projetos h1' },
  { id: 'investimentos', nome: 'Investimentos', prova: '#secao-investimentos h1' },
  { id: 'metas', nome: 'Metas · Indicadores', prova: '#secao-metas h1' },
  { id: 'projecao', nome: 'Projeção de Resultados', prova: '#secao-projecao h1' },
  { id: 'relatorio', nome: 'Relatório de Status', prova: '#secao-relatorio h1' },
  { id: 'dossie', nome: 'Dossiê do plano', prova: '#secao-dossie [data-dossie-montar], #secao-dossie .alert' },
  { id: 'sala', nome: 'Sala · PIN e QR', prova: '#secao-sala h1' },
];

async function percorrer(page, largura) {
  for (const s of SECOES) {
    await page.evaluate((id) => App.mostrarSecao(id), s.id);
    const pintou = await esperar(page, `!!document.querySelector('${s.prova}')`, 15000);
    t(`[${largura}] ${s.nome} pinta`, pintou);
    if (!pintou) continue;

    // Nenhuma seção pode terminar mostrando o alerta de falha de carga
    const falhou = await page.evaluate((id) => {
      const el = document.getElementById('secao-' + id);
      // O aviso de resultado líquido negativo é do dado, não falha de carga — e o
      // Corporativo abre com ele quando a soma das propostas está no vermelho.
      const al = el && el.querySelector('.alert-danger:not(.aviso-meta-negativa)');
      return al ? al.textContent.trim().slice(0, 120) : null;
    }, s.id);
    t(`[${largura}] ${s.nome} sem alerta de erro`, !falhou, falhou || '');

    // Rolagem horizontal é defeito nas DUAS larguras, não só no celular. No
    // computador ela nasce de outro jeito: um texto que não quebra (um selo com
    // `white-space: nowrap`) vira a largura MÍNIMA da coluna, e essa mínima
    // sobe pela fila até o `<main>`, que é item de flex — a página inteira sai
    // da janela. Foi assim nos Cruzamentos, e o teste só olhava o celular.
    const rola = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    t(`[${largura}] ${s.nome} não rola na horizontal`, !rola,
      rola ? await page.evaluate(() => `${document.documentElement.scrollWidth}px > ${window.innerWidth}px`) : '');
  }
}

/**
 * O atalho ⚙ da topbar. Ele não é item do `#nav-secoes`, então o percurso das
 * seções não o exercita: o listener de navegação precisa alcançá-lo pelo
 * atributo, e não pelo lugar.
 *
 * A segunda prova é de LAYOUT e nasceu de uma regressão medida: com a
 * engrenagem ao lado do ☰, "Planejamento Estratégico" passou a quebrar em duas
 * linhas dentro de uma topbar de 52px no celular. Botão novo na topbar é
 * espaço tirado de alguém — quem confere é a altura da linha, não o olho.
 */
async function provasAtalhoCadastros(page, largura) {
  await page.evaluate(() => App.mostrarSecao('painel'));
  await page.click('#btn-cadastros');
  const abriu = await esperar(page,
    "App.secaoAtiva === 'cadastros' && !document.getElementById('secao-cadastros').classList.contains('d-none')");
  t(`[${largura}] ⚙ da topbar abre os Cadastros`, abriu);
  t(`[${largura}] ⚙ marca a tela ativa`,
    await page.evaluate(() => document.getElementById('btn-cadastros').getAttribute('aria-current') === 'page'));
  await page.evaluate(() => App.mostrarSecao('painel'));
  t(`[${largura}] ⚙ desmarca ao sair`,
    await page.evaluate(() => !document.getElementById('btn-cadastros').getAttribute('aria-current')));

  // Contar LINHAS DE TEXTO, com um Range sobre o conteúdo: ele devolve um
  // retângulo por linha. As duas medidas óbvias não servem, as duas testadas:
  // a altura da topbar é fixa em 52px com transbordo visível (continua 52 com o
  // texto quebrado) e `elemento.getClientRects()` devolve UM retângulo mesmo
  // com duas linhas, porque item de flex é blocificado.
  const quebrados = await page.evaluate(() =>
    [...document.querySelectorAll('.topbar > *')]
      .filter((el) => el.getClientRects().length && !el.querySelector('*'))
      .filter((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return r.getClientRects().length > 1;
      })
      .map((el) => el.textContent.trim().slice(0, 40)));
  t(`[${largura}] nada na topbar quebra em duas linhas`,
    quebrados.length === 0, JSON.stringify(quebrados));
}

/**
 * O ciclo saiu do menu lateral e passou a ser escolhido em Cadastros › Ciclos &
 * Horizontes; o menu só MOSTRA qual é. São duas telas que precisam concordar,
 * e o contexto do ciclo alimenta toda consulta do sistema — um rótulo vazio no
 * menu, ou um seletor apontando para outro ciclo, é o tipo de divergência que
 * só aparece quando alguém estranha o número na tela.
 */
/**
 * Ao logar, o ano da análise é o PRIMEIRO ANO PLANEJADO do ciclo (ano_inicio,
 * 2027), e não o ano do relógio — pedido do cliente em 2026-09-03. O
 * `anoSelecionado` é zerado à mão porque o percurso anterior pode tê-lo
 * fixado (o dossiê e o quiz escrevem nele); zerado, ele reproduz o estado de
 * quem acabou de entrar.
 */
async function provasAnoPadrao(page, largura) {
  const r = await page.evaluate(() => {
    Diag.anoSelecionado = null;
    const c = Diag.cicloAtual();
    return { ano: Diag.ano(), inicio: Number(c?.ano_inicio), base: Number(c?.ano_base) };
  });
  t(`[${largura}] sem escolha, o ano da análise é o ano_inicio do ciclo`,
    r.ano === r.inicio, JSON.stringify(r));
  t(`[${largura}] o ano padrão é 2027, não o ano-base ${r.base}`, r.ano === 2027 && r.ano !== r.base);

  // E o seletor da tela mostra o mesmo ano: repintar o Cenário a partir de
  // outra seção, porque a seção não é destruída ao navegar.
  await page.evaluate(() => App.mostrarSecao('painel'));
  await page.evaluate(() => App.mostrarSecao('cenario'));
  const mostra = await esperar(page,
    () => Number(document.getElementById('sel-ano-cenario')?.value) === 2027, 15000);
  t(`[${largura}] o seletor da Análise de Cenário abre em 2027`, mostra);
  await page.evaluate(() => App.mostrarSecao('painel'));
}

/**
 * O painel da sala (as vozes que chegam pelo QR) fica À VISTA enquanto a
 * análise rola: ele mora dentro do cabeçalho fixo, e o cabeçalho das colunas
 * gruda ABAIXO dele. Relato do cliente (2026-09-03): na Análise de Cenário o
 * cabeçalho grudava e o painel sumia com a rolagem — quem conduzia a reunião
 * não via mais o que a sala respondia.
 *
 * A prova abre a pergunta do cenário para a sala pelo 🎤, rola a página até o
 * fim e mede: o painel inteiro dentro da janela, abaixo da topbar; a coluna
 * grudada abaixo do painel, e não por cima. No computador as colunas rolam
 * por dentro e a página pode nem rolar — a medida vale nos dois casos.
 */
async function provasPainelSalaFixo(page, largura) {
  const l = `[${largura}] Painel da sala:`;
  await page.evaluate(() => App.mostrarSecao('cenario'));
  await esperar(page, "!!document.querySelector('#secao-cenario [data-mic]')", 15000);
  // O 🎤 e o "Fechar" podem pedir confirmação (a sala em outro rito): aceitar
  // é o gesto do condutor. Ligado e desligado aqui, para não aceitar o
  // diálogo de uma prova seguinte.
  const aceitar = async (d) => { await d.accept(); };
  page.on('dialog', aceitar);
  try {
    await page.click('#secao-cenario [data-mic]');
    const aberta = await esperar(page,
      "!!document.querySelector('#secao-cenario .painel-quiz-vivo [data-mic-fechar]')", 15000);
    t(`${l} o 🎤 abre a pergunta do cenário para a sala`, aberta);
    if (!aberta) return;

    const m = await page.evaluate(async () => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise((r) => setTimeout(r, 350));
      const topo = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--topo-app'), 10);
      const caixa = (s) => {
        const r = document.querySelector(s)?.getBoundingClientRect();
        return r ? { topo: Math.round(r.top), fundo: Math.round(r.bottom) } : null;
      };
      const cabecalho = caixa('#secao-cenario .canvas-analise > thead');
      // As DUAS colunas: no celular a página mostra uma categoria por vez e a
      // que já passou levou o cabeçalho junto (fica acima da janela). O que
      // interessa é o cabeçalho que está À VISTA — ele é que não pode estar
      // pintado por cima do painel.
      const colunas = [...document.querySelectorAll('#secao-cenario .cabecalho-coluna')]
        .map((c) => c.getBoundingClientRect())
        .filter((r) => r.height > 0 && r.bottom > 0 && r.top < window.innerHeight)
        .map((r) => ({ topo: Math.round(r.top), fundo: Math.round(r.bottom) }));
      return {
        rolou: Math.round(window.scrollY),
        alto: window.innerHeight,
        topo,
        painel: caixa('#secao-cenario .painel-quiz-vivo'),
        cabecalho,
        colunas,
        coluna: colunas.length ? colunas.reduce((a, b) => (a.topo <= b.topo ? a : b)) : null,
        noCabecalho: !!document.querySelector('#secao-cenario .canvas-analise > thead .painel-quiz-vivo'),
      };
    });
    t(`${l} o painel mora dentro do cabeçalho fixo`, m.noCabecalho);
    // No celular as colunas não rolam por dentro: a página tem de ter rolado
    // de verdade, senão a medida abaixo é de uma tela parada. Corre no ano da
    // carga (ver `noAnoDaCarga`) justamente para haver cartões que empurrem.
    if (largura === 'celular') t(`${l} a página rolou de verdade`, m.rolou > 0, JSON.stringify(m));
    t(`${l} com a página rolada, o painel continua inteiro à vista, abaixo da topbar`,
      !!m.painel && m.painel.topo >= m.topo && m.painel.fundo <= m.alto, JSON.stringify(m));
    t(`${l} o cabeçalho da coluna gruda ABAIXO do painel, não por cima`,
      !!m.coluna && !!m.cabecalho && m.coluna.topo >= m.cabecalho.fundo - 2, JSON.stringify(m));

    await page.click('#secao-cenario .painel-quiz-vivo [data-mic-fechar]');
    t(`${l} "Fechar para a sala" encerra a pergunta`, await esperar(page,
      "!document.querySelector('#secao-cenario .painel-quiz-vivo [data-mic-fechar]')", 15000));
  } finally {
    page.off('dialog', aceitar);
    // A sala nunca fica aberta para a próxima bateria: uma falha no meio
    // deixava a sessão de quiz no ar, e a funcional seguinte perdia 13 provas
    // em silêncio (o 409/SALA_ABERTA era aceito como "abre rodada").
    await page.evaluate(async () => {
      const plan = await App.planejamento();
      await App.api('/api/quiz/encerrar', { planejamento_id: plan.id }).catch(() => {});
    }).catch(() => {});
    await page.evaluate(() => window.scrollTo(0, 0));
  }
}

/**
 * Excluir uma ação que NASCEU de uma origem pergunta o que fazer com ela:
 * devolver à fila de "aguardando plano de ação" ou tirar de vez. E a própria
 * fila ganha o × que tira a pendência sem passar por ação nenhuma. Pedido do
 * cliente (2026-09-03).
 *
 * O que a prova guarda: a listagem conta as origens (é o número que decide
 * se há diálogo); o diálogo é um modal do sistema com as duas saídas e
 * "devolver" marcado por padrão; "tirar de vez" apaga a ação, deixa o fator
 * na SWOT e o mantém FORA da fila; o × da fila faz o mesmo com uma pendência
 * que nunca virou ação.
 */
async function provasExcluirComOrigens(page) {
  const l = '[desktop] Excluir com origens:';
  const m = await page.evaluate(async () => {
    const plan = await App.planejamento();
    const ano = Diag.ano();
    const novo = (categoria, descricao) => App.api('/api/fatores',
      { planejamento_id: plan.id, etapa: 'SWOT', categoria, descricao, ano });
    const f1 = await novo('FRAQUEZA', 'Fraqueza que vira acao (prova origens)');
    await App.api(`/api/fatores/${f1.id}/plano-acao`, { planejamento_id: plan.id });
    const prj = await App.api('/api/projetos',
      { planejamento_id: plan.id, titulo: 'Projeto de prova (origens)', ano: 2027, responsavel: 'QA' });
    const acao = await App.api('/api/desdobramentos', {
      planejamento_id: plan.id, projeto_id: prj.id, iniciativa_nova: 'Frente de prova (origens)',
      o_que: 'Acao nascida da fraqueza', como: 'x', quem: 'QA', prioridade: 'MEDIA',
      status: 'NAO_INICIADO', progresso: 0, recorrencia: 'NENHUMA',
      data_inicio: '2027-01-01', data_fim: '2027-12-31', fator_id: f1.id,
    });
    const f2 = await novo('AMEACA', 'Ameaca que sai da fila (prova origens)');
    await App.api(`/api/fatores/${f2.id}/plano-acao`, { planejamento_id: plan.id });
    return { plan: plan.id, ano, f1: f1.id, f2: f2.id, prj: prj.id, acao: acao.id };
  });
  try {
    await page.evaluate(() => App.mostrarSecao('painel'));
    await page.evaluate(() => App.mostrarSecao('projetos'));
    await esperar(page, `!!document.querySelector('[data-excluir-desd="${m.acao}"]')`, 15000);
    const origens = await page.evaluate((id) => (SecaoProjetos.projetos || [])
      .flatMap((p) => p.desdobramentos || []).find((a) => Number(a.id) === id)?.origens, m.acao);
    t(`${l} a listagem diz que a ação tem uma origem`, Number(origens) === 1, String(origens));

    // Pelo DOM, com `.click()`: o botão mora atrás da seta de detalhes e o
    // Playwright esperaria para sempre por um botão visível.
    await page.evaluate((id) => document.querySelector(`[data-excluir-desd="${id}"]`).click(), m.acao);
    const modal = await esperar(page, "!!document.querySelector('#modal-form.show #campo-origens')", 10000);
    t(`${l} excluir a ação abre o diálogo com as duas saídas (modal, não confirm)`, modal);
    if (modal) {
      await new Promise((r) => setTimeout(r, 300));
      const estado = await page.evaluate(() => ({
        opcoes: [...document.querySelectorAll('#campo-origens input')].map((i) => i.value),
        marcada: Modal.coletar().origens,
        botao: document.getElementById('modal-salvar')?.textContent.trim(),
      }));
      t(`${l} devolver e tirar, com devolver marcado por padrão e o botão dizendo Excluir`,
        JSON.stringify(estado.opcoes) === '["devolver","tirar"]' && estado.marcada === 'devolver'
        && estado.botao === 'Excluir', JSON.stringify(estado));
      await page.click('label[for="campo-origens-tirar"]');
      await page.click('#modal-salvar');
      await esperar(page, "!document.querySelector('#modal-form.show')", 10000);
    }
    const depois = await page.evaluate(async (x) => {
      const fatores = await App.api(`/api/fatores?planejamento_id=${x.plan}&etapa=SWOT&ano=${x.ano}`);
      const f = fatores.find((y) => Number(y.id) === x.f1);
      const projetos = await App.api(`/api/projetos?planejamento_id=${x.plan}`);
      return {
        fatorExiste: !!f, acaoEm: f?.acao_em ?? null, desd: f?.desdobramento_id ?? null,
        acaoExiste: projetos.flatMap((p) => p.desdobramentos || []).some((a) => Number(a.id) === x.acao),
        naFila: !!document.querySelector(`[data-ideia-acao="f${x.f1}"]`),
      };
    }, m);
    t(`${l} "tirar de vez": a ação saiu, o fator continua na SWOT e fora da fila`,
      depois.fatorExiste && !depois.acaoExiste && !depois.acaoEm && !depois.desd && !depois.naFila,
      JSON.stringify(depois));

    const temX = await esperar(page, `!!document.querySelector('[data-tirar-fila="f${m.f2}"]')`, 15000);
    t(`${l} a pendência da fila tem o × de tirar de vez`, temX);
    if (temX) {
      page.once('dialog', async (d) => { await d.accept(); });
      await page.click(`[data-tirar-fila="f${m.f2}"]`);
      const saiu = await esperar(page, `!document.querySelector('[data-ideia-acao="f${m.f2}"]')`, 15000);
      const f2 = await page.evaluate(async (x) => (await App.api(
        `/api/fatores?planejamento_id=${x.plan}&etapa=SWOT&ano=${x.ano}`)).find((y) => Number(y.id) === x.f2), m);
      t(`${l} o × tira a pendência da fila e o fator fica na análise`,
        saiu && !!f2 && !f2.acao_em, JSON.stringify({ saiu, acao_em: f2?.acao_em ?? null }));
    }
  } finally {
    await page.evaluate(async (x) => {
      await App.api(`/api/projetos/${x.prj}/excluir`, { planejamento_id: x.plan }).catch(() => {});
      for (const id of [x.f1, x.f2]) {
        await App.api(`/api/fatores/${id}/excluir`, { planejamento_id: x.plan }).catch(() => {});
      }
    }, m);
  }
}

async function provasCiclo(page, largura) {
  t(`[${largura}] o menu não tem mais seletor de ciclo`,
    await page.evaluate(() => !document.getElementById('sel-ciclo')));
  const rotulo = await page.evaluate(() => document.getElementById('ciclo-atual').textContent.trim());
  t(`[${largura}] o menu mostra o ciclo em uso`,
    rotulo.length > 0 && rotulo !== '(nenhum ciclo)', rotulo);

  // A compactação do cabeçalho do menu: rótulo, valor e ⚙ em UMA linha. Se o
  // nome do ciclo crescer e empurrar a engrenagem para baixo, o cabeçalho volta
  // a comer itens de navegação — e é por isso que o valor tem `text-truncate`.
  const linhaCiclo = await page.evaluate(() => {
    document.body.classList.add('menu-aberto');
    const alvos = [document.getElementById('ciclo-atual'), document.getElementById('link-trocar-ciclo')];
    const topos = alvos.map((el) => Math.round(el.getBoundingClientRect().top));
    return { topos, iguais: topos[0] === topos[1] || Math.abs(topos[0] - topos[1]) <= 8 };
  });
  t(`[${largura}] ciclo e ⚙ na mesma linha do menu`, linhaCiclo.iguais, JSON.stringify(linhaCiclo.topos));

  // O ⚙ do menu leva ao mesmo lugar que o da topbar — mesmo ícone, mesmo destino.
  await page.evaluate(() => { App.mostrarSecao('painel'); document.getElementById('link-trocar-ciclo').click(); });
  t(`[${largura}] o ⚙ do menu abre os Cadastros`,
    await esperar(page, "App.secaoAtiva === 'cadastros'"));

  // A aba é clicada em LAÇO, pelo DOM. Duas armadilhas já pagas aqui: chamar
  // `SecaoCadastros.carregar()` à mão corre com a repintura que `mostrarSecao`
  // dispara (vencia a que terminasse por último, às vezes a aba Negócios), e o
  // `page.click` do Playwright espera o elemento ficar estável — mas ele é
  // substituído a cada repintura, então a espera nunca termina.
  await page.evaluate(() => App.mostrarSecao('cadastros'));
  const temSeletor = await esperar(page, () => {
    if (document.getElementById('sel-ciclo-uso')) return true;
    document.querySelector('#abas-cadastro [data-aba="ciclos"]')?.click();
    return false;
  }, 20000);
  t(`[${largura}] Cadastros › Ciclos traz o seletor do ciclo em uso`, temSeletor);
  if (temSeletor) {
    // O seletor e o menu falam do MESMO ciclo — é a divergência que interessa.
    const bate = await page.evaluate(() =>
      Number(document.getElementById('sel-ciclo-uso').value) === App.contexto.cicloId
      && document.getElementById('ciclo-atual').textContent.includes(
        document.querySelector('#sel-ciclo-uso option:checked').textContent.trim().split(' (base')[0]));
    t(`[${largura}] o seletor e o menu apontam para o mesmo ciclo`, bate);
    t(`[${largura}] o ciclo em uso é marcado na lista`,
      await page.evaluate(() => !!document.querySelector('#conteudo-aba .badge.text-bg-success')));
  }
  await page.evaluate(() => App.mostrarSecao('painel'));
}

/**
 * O cartão do cruzamento: UM "ver mais" para o cartão inteiro.
 *
 * O cartão tem três caixas cortadas (os dois fatores do par e a estratégia) e
 * um rodapé só. Com o "ver mais" genérico do diagnóstico, cada uma ganharia o
 * próprio botão — três empilhados no mesmo lugar, nenhum dizendo a qual texto
 * pertence. Estas provas guardam o botão único, o estado compartilhado e o
 * rodapé em UMA linha (expandir à esquerda, agir à direita).
 *
 * A massa é criada e apagada aqui: a instância de teste não tem cruzamento
 * nenhum garantido, e um teste que só roda "se houver dado" não prova nada.
 */
async function provasCartaoCruzamento(page) {
  const ids = await page.evaluate(async () => {
    const cria = async (cat, desc) => (await App.api('/api/fatores',
      { planejamento_id: 1, etapa: 'SWOT', categoria: cat, descricao: desc, ano: Diag.ano() })).id;
    // Textos longos de propósito: o botão só aparece no que foi MESMO cortado.
    const fi = await cria('FORCA', 'Força de teste com um texto deliberadamente longo para '
      + 'não caber em uma linha só dentro do selo do par, forçando o corte por line-clamp');
    const fe = await cria('OPORTUNIDADE', 'Oportunidade de teste, também longa o bastante '
      + 'para ser cortada em uma linha e precisar do ver mais para ser lida inteira');
    const c = await App.api('/api/cruzamentos', {
      planejamento_id: 1, fator_interno_id: fi, fator_externo_id: fe,
      rotulo: 'Par de teste do cartão',
      estrategia: 'Estratégia de teste, escrita com folga suficiente para passar das três '
        + 'linhas que o cartão mostra e exercitar o corte do texto da estratégia junto com '
        + 'os dois selos do par, que é justamente o que o botão único precisa expandir.',
    });
    return { fi, fe, c: c.id };
  });

  await page.evaluate(() => App.mostrarSecao('cruzamentos'));
  const pintou = await esperar(page, `!!document.querySelector('[data-card-cruzamento="${ids.c}"] .ver-mais')`);
  t('[desktop] cartão do cruzamento ganha o "ver mais"', pintou);

  if (pintou) {
    const sel = `[data-card-cruzamento="${ids.c}"]`;
    const medir = () => page.evaluate((s) => {
      const card = document.querySelector(s);
      const btn = card.querySelector('.ver-mais');
      const acoes = card.querySelector('.botoes-fator .ms-auto');
      return {
        botoes: card.querySelectorAll('.ver-mais').length,
        rotulo: card.querySelector('.ver-mais-texto').textContent.trim(),
        aria: btn.getAttribute('aria-expanded'),
        expandidas: card.querySelectorAll('.expandido').length,
        caixas: card.querySelectorAll('.selo-cruz-texto, .texto-fator').length,
        altura: Math.round(card.getBoundingClientRect().height),
        // Mesma linha: os dois blocos do rodapé começam na mesma altura.
        mesmaLinha: Math.abs(Math.round(btn.getBoundingClientRect().top)
          - Math.round(acoes.getBoundingClientRect().top)) <= 4,
        // E o de expandir vem ANTES das ações, na ordem da tela.
        esquerda: btn.getBoundingClientRect().left < acoes.getBoundingClientRect().left,
        rolagemH: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    }, sel);

    const fechado = await medir();
    t('[desktop] um único "ver mais" no cartão', fechado.botoes === 1, `${fechado.botoes}`);
    t('[desktop] as três caixas começam cortadas', fechado.expandidas === 0 && fechado.caixas === 3,
      JSON.stringify(fechado));
    t('[desktop] rodapé: expandir à esquerda e ações à direita, na mesma linha',
      fechado.mesmaLinha && fechado.esquerda, JSON.stringify(fechado));

    await page.click(`${sel} .ver-mais`);
    const aberto = await medir();
    // O estado é UM só: um clique abre as três caixas, não uma.
    t('[desktop] um clique expande as três caixas juntas', aberto.expandidas === 3,
      JSON.stringify(aberto));
    t('[desktop] o botão vira "ver menos"', aberto.rotulo === 'ver menos' && aberto.aria === 'true',
      JSON.stringify(aberto));
    t('[desktop] e o cartão cresce', aberto.altura > fechado.altura,
      `${fechado.altura} → ${aberto.altura}`);
    // O selo do par corta por line-clamp, nunca por nowrap: expandido, a largura
    // mínima dele não pode subir pela coluna até o <main> e rolar a página.
    t('[desktop] expandido não rola na horizontal', !aberto.rolagemH);

    await page.click(`${sel} .ver-mais`);
    const refechado = await medir();
    t('[desktop] "ver menos" recolhe as três de volta',
      refechado.expandidas === 0 && refechado.rotulo === 'ver mais', JSON.stringify(refechado));
  }

  await page.evaluate(async (ids) => {
    await App.api(`/api/cruzamentos/${ids.c}/excluir`, { planejamento_id: 1 });
    await App.api(`/api/fatores/${ids.fi}/excluir`, { planejamento_id: 1 });
    await App.api(`/api/fatores/${ids.fe}/excluir`, { planejamento_id: 1 });
  }, ids);
}

/**
 * O cartão de ação, em cinco linhas: situação + progresso + seta, o quê, como,
 * metadados e o rodapé de botões.
 *
 * O que estas provas guardam é a HIERARQUIA — a ordem das linhas e o que divide
 * linha com o quê. É o tipo de coisa que uma edição distraída desfaz sem
 * quebrar nada: o cartão continua pintando, só que ilegível.
 */
async function provasCartaoAcao(page, largura) {
  const ids = await page.evaluate(async () => {
    const pr = await App.api('/api/projetos',
      { planejamento_id: 1, titulo: 'Projeto do cartão de ação', ano: 2027, responsavel: 'QA', descricao: 'x' });
    const ini = await App.api('/api/iniciativas',
      { planejamento_id: 1, projeto_id: pr.id, titulo: 'Frente do cartão' });
    const ac = await App.api('/api/desdobramentos', {
      planejamento_id: 1, projeto_id: pr.id, iniciativa_id: ini.id,
      o_que: 'Ação de teste do cartão', como: 'Do jeito descrito aqui', quem: 'Fulana de Tal',
      quem_usuario_id: 1, prioridade: 'MEDIA', status: 'EM_ANDAMENTO', progresso: 86,
      recorrencia: 'NENHUMA', data_inicio: '2027-01-01', data_fim: '2027-12-31',
    });
    // Uma rotina de DOIS dias, com ganhos previstos: é no cartão que a grade
    // volta a virar frase, e é a frase que o condutor lê na reunião.
    const rot = await App.api('/api/desdobramentos', {
      planejamento_id: 1, projeto_id: pr.id, iniciativa_id: ini.id,
      o_que: 'Rotina do cartão', como: 'x', quem: 'Fulana de Tal', quem_usuario_id: 1,
      prioridade: 'MEDIA', status: 'NAO_INICIADO', progresso: 0,
      recorrencia: 'SEMANAL', recorrencia_dias: [3, 6], recorrencia_ate: '2027-12-31',
      quanto: 1500.5,
    });
    return { pr: pr.id, ac: ac.id, rot: rot.id };
  });

  await page.evaluate(() => App.mostrarSecao('projetos'));
  const sel = `[data-card-acao="${ids.ac}"]`;
  const pintou = await esperar(page, `!!document.querySelector('${sel} .btn-mais')`);
  t(`[${largura}] cartão de ação pinta`, pintou);

  if (pintou) {
    // A seta começa recolhida e o detalhe está escondido.
    t(`[${largura}] a seta começa recolhida`,
      await page.evaluate((s) => document.querySelector(`${s} .btn-mais`).getAttribute('aria-expanded') === 'false', sel));
    await page.click(`${sel} .btn-mais`);

    const m = await page.evaluate((s) => {
      const c = document.querySelector(s);
      const meio = (el) => { const r = el.getBoundingClientRect(); return Math.round(r.top + r.height / 2); };
      const topo = c.querySelector('.linha-acao-topo');
      const pecas = [...topo.children];
      const titulo = c.querySelector('.fw-bold');
      const detalhe = c.querySelector('.detalhe-item');
      const linhas = [...detalhe.children];
      const rodape = detalhe.querySelector('.justify-content-between');
      const com = rodape.querySelector('[data-comentarios]');
      const acoes = rodape.querySelector('.ms-auto');
      return {
        // `align-items: center` alinha os CENTROS, não os topos: peças de
        // alturas diferentes na mesma linha têm `top` diferente e centro igual.
        centrosLinha1: [...new Set(pecas.map(meio))].length,
        pecasLinha1: pecas.length,
        temBarra: !!topo.querySelector('.faixa-verde, .faixa-progresso'),
        temSeta: !!topo.querySelector('.btn-mais'),
        setaAberta: c.querySelector('.btn-mais').getAttribute('aria-expanded'),
        // A ordem das linhas, de cima para baixo.
        tituloAbaixoDoTopo: titulo.getBoundingClientRect().top > topo.getBoundingClientRect().bottom - 1,
        detalheAbaixoDoTitulo: detalhe.getBoundingClientRect().top > titulo.getBoundingClientRect().bottom - 1,
        primeiraDoDetalhe: (linhas[0]?.textContent || '').trim().slice(0, 5),
        // Prazo → Quem → Prioridade, nessa ordem.
        ordemMeta: (detalhe.querySelector('.text-muted')?.textContent || '')
          .replace(/\s+/g, ' ').match(/Prazo:.*Quem:.*Prioridade:/) !== null,
        rodapeMesmaLinha: Math.abs(meio(com) - meio(acoes)) <= 4,
        comentariosEsquerda: com.getBoundingClientRect().left < acoes.getBoundingClientRect().left,
        rolagemH: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    }, sel);

    t(`[${largura}] linha 1: situação, barra e seta alinhadas`,
      m.centrosLinha1 === 1 && m.temBarra && m.temSeta, JSON.stringify(m));
    t(`[${largura}] a seta abre o detalhe`, m.setaAberta === 'true');
    t(`[${largura}] linha 2 é o "o quê", abaixo da linha 1`, m.tituloAbaixoDoTopo);
    t(`[${largura}] linha 3 é o "Como"`, m.primeiraDoDetalhe === 'Como:' && m.detalheAbaixoDoTitulo,
      m.primeiraDoDetalhe);
    t(`[${largura}] linha 4 traz Prazo, Quem e Prioridade nessa ordem`, m.ordemMeta);
    t(`[${largura}] linha 5: Comentários à esquerda, ✎ e × à direita, na mesma linha`,
      m.rodapeMesmaLinha && m.comentariosEsquerda, JSON.stringify(m));
    t(`[${largura}] o cartão aberto não rola na horizontal`, !m.rolagemH);

    // A grade volta a virar FRASE, e o dinheiro volta a ter dois centavos.
    // `toLocaleString` sozinho corta o zero à direita: R$ 1.500,50 saía como
    // "R$ 1.500,5", que parece valor truncado.
    const rot = await page.evaluate((id) => {
      const c = document.querySelector(`[data-card-acao="${id}"]`);
      c.querySelector('.btn-mais').click();
      return c.innerText.replace(/\s+/g, ' ');
    }, ids.rot);
    t(`[${largura}] a rotina de dois dias vira frase no cartão`,
      rot.includes('Repete: toda quarta-feira e sábado'), rot.slice(0, 180));
    t(`[${largura}] os ganhos previstos aparecem com os dois centavos`,
      rot.includes('Ganhos previstos: R$ 1.500,50'), rot.slice(0, 220));
  }

  await page.evaluate(async (ids) => {
    await App.api(`/api/projetos/${ids.pr}/excluir`, { planejamento_id: 1 });
  }, ids);
}

/**
 * O selo do botão de comentários: saber que existe conversa sem abri-la.
 *
 * Os comentários sempre abriram a pedido, mas o botão era mudo: descobrir se
 * uma ação tinha a foto da obra anexada custava abrir ação por ação, e numa
 * tela de dezenas de ações isso é o mesmo que não ter o anexo.
 *
 * A prova mais importante é a das DUAS contagens separadas — dois comentários
 * e dois anexos, com os anexos todos num comentário só. Derivar um número do
 * outro passaria numa massa em que cada comentário tem um anexo, e mentiria
 * justamente no caso real: o comentário que sobe cinco fotos de uma vez.
 */
/**
 * Anexos e apontamentos nos itens da Análise de Cenário (pedido do cliente,
 * 2026-11-20): debaixo de cada item, um expansor que, fechado, só diz quantas
 * imagens e quantos anexos há; aberto, lista os registros com as miniaturas.
 * Mover um item com anexos para outra análise é recusado (o fator não tem onde
 * pendurá-los); excluir o item leva os anexos junto.
 */
async function provasAnexosCenario(page, largura) {
  const l = `[${largura}] Anexos do cenário:`;
  await page.evaluate(() => App.mostrarSecao('cenario'));
  await esperar(page, "!!document.querySelector('#secao-cenario h1')", 20000);
  const m = await page.evaluate(async () => {
    const plan = await App.planejamento();
    const ano = Diag.ano();
    const item = await App.api('/api/cenario', { planejamento_id: plan.id, ano,
      tipo: 'SITUACAO_ATUAL', ordem: 0, descricao: 'Item de cenário com anexos (prova)' });
    // Um PNG de 1×1 de verdade (a lista branca do servidor confere a extensão)
    // e um TXT: uma imagem e um anexo.
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    const dados = new FormData();
    dados.append('planejamento_id', plan.id);
    dados.append('ref_tipo', 'CENARIO');
    dados.append('ref_id', item.id);
    dados.append('texto', 'Gráfico do endividamento das famílias');
    dados.append('arquivos[]', new File([png], 'grafico.png', { type: 'image/png' }));
    dados.append('arquivos[]', new File(['dado de prova'], 'base.txt', { type: 'text/plain' }));
    const r = await fetch('/api/comentarios', { method: 'POST', headers: { 'X-CSRF-Token': App.csrf }, body: dados });
    const j = await r.json().catch(() => ({}));
    await SecaoCenario.carregar();
    return { plan: plan.id, item: item.id, envio: r.ok && j.ok !== false ? true : (j.erro || r.status) };
  });
  t(`${l} o registro com imagem e anexo é aceito`, m.envio === true, String(m.envio));

  const sel = `#secao-cenario [data-anexos-cenario="${m.item}"]`;
  await esperar(page, `!!document.querySelector('${sel}')`, 15000);
  const fechado = await page.evaluate((s) => {
    const d = document.querySelector(s);
    return { aberto: d.open, resumo: d.querySelector('[data-anexos-resumo]')?.textContent.trim() };
  }, sel);
  t(`${l} fechado, o expansor só diz quanto há: 1 imagem · 1 anexo`,
    fechado.aberto === false && /1 imagem · 1 anexo/.test(fechado.resumo || ''), JSON.stringify(fechado));

  // O "+" mora na linha do expansor (pedido do cliente, 2026-11-20): clicar
  // nele abre o formulário SEM abrir nem fechar o expansor.
  await page.click(`${sel} [data-novo-anexo]`);
  const comMais = await esperar(page, "!!document.querySelector('.modal.show #campo-texto')", 10000);
  const aindaFechado = await page.evaluate((s) => document.querySelector(s).open === false, sel);
  t(`${l} o + da linha do expansor abre o formulário sem abrir o bloco`, comMais && aindaFechado,
    JSON.stringify({ comMais, aindaFechado }));
  // O Bootstrap ignora o hide() pedido durante a animação de abertura: espera
  // a animação, fecha pela API e confere que fechou antes do próximo clique.
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    await new Promise((r) => setTimeout(r, 500));
    await page.evaluate(() => document.querySelectorAll('.modal.show')
      .forEach((x) => window.bootstrap?.Modal.getInstance(x)?.hide()));
    if (await esperar(page, "!document.querySelector('.modal.show')", 1500)) break;
  }

  await page.click(`${sel} > summary`);
  await esperar(page, `!!document.querySelector('#comentarios-CENARIO-${m.item} .anexo-figura img')`, 15000);
  await new Promise((r) => setTimeout(r, 400));
  const aberto = await page.evaluate((id) => {
    const b = document.getElementById(`comentarios-CENARIO-${id}`);
    const img = b.querySelector('.anexo-figura img');
    const cartao = b.closest('.card');
    return { semMoldura: !b.querySelector('.card') && !/registro\(s\)/.test(b.textContent),
      miniaturas: b.querySelectorAll('.anexo-mini').length, foto: !!img,
      larguraFoto: img ? Math.round(img.getBoundingClientRect().width) : 0,
      larguraCartao: cartao ? Math.round(cartao.getBoundingClientRect().width) : 0,
      texto: /endividamento/.test(b.textContent) };
  }, m.item);
  t(`${l} aberto, só os registros: o texto, o anexo na grade e a foto fora dela, sem moldura nem cabeçalho`,
    aberto.semMoldura && aberto.miniaturas === 1 && aberto.foto && aberto.texto, JSON.stringify(aberto));
  // A foto vai de borda a borda do cartão do item: lê-se o gráfico sem abrir.
  t(`${l} a foto ocupa a largura do cartão, sem margem lateral`,
    aberto.larguraFoto >= aberto.larguraCartao - 4, JSON.stringify(aberto));

  // Tocar na foto amplia DENTRO do sistema, com um Fechar de verdade (relato
  // do cliente: a aba nova mostrava o "×" desenhado no print, que não fecha).
  await page.click(`#comentarios-CENARIO-${m.item} .anexo-figura a`);
  const abriuVisor = await esperar(page, "!!document.querySelector('.visor-anexo img')", 5000);
  await page.click('.visor-anexo [data-fechar-visor]');
  const fechouVisor = await esperar(page, "!document.querySelector('.visor-anexo')", 3000);
  t(`${l} a foto amplia na própria tela e o Fechar fecha`, abriuVisor && fechouVisor,
    JSON.stringify({ abriuVisor, fechouVisor }));

  // Editar o existente (pedido do cliente, 2026-11-20): o ✎ da linha do
  // expansor abre o registro único com o texto preenchido; salvar troca o
  // texto e mantém os anexos.
  await page.click(`${sel} [data-editar-anexo]`);
  const abriuEdicao = await esperar(page,
    "/endividamento/.test(document.querySelector('.modal.show #campo-texto')?.value || '')", 10000);
  await new Promise((r) => setTimeout(r, 500));
  await page.evaluate(() => {
    const c = document.querySelector('.modal.show #campo-texto');
    c.value = 'Gráfico revisado do endividamento';
    c.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('#modal-salvar');
  const editou = await esperar(page,
    `/revisado/.test(document.getElementById('comentarios-CENARIO-${m.item}')?.textContent || '')`, 10000);
  const depoisEdicao = await page.evaluate((s) => document.querySelector(`${s} [data-anexos-resumo]`)?.textContent.trim(), sel);
  t(`${l} o ✎ edita o registro: texto trocado, anexos mantidos`,
    abriuEdicao && editou && /1 imagem · 1 anexo/.test(depoisEdicao || ''),
    JSON.stringify({ abriuEdicao, editou, depoisEdicao }));

  const fim = await page.evaluate(async (x) => {
    const mover = await App.api(`/api/cenario/${x.item}/mover`, { planejamento_id: x.plan, etapa: 'SWOT', categoria: 'FORCA' })
      .then(() => 'moveu').catch((e) => e.message);
    await App.api(`/api/cenario/${x.item}/excluir`, { planejamento_id: x.plan });
    const depois = await App.api(`/api/comentarios?planejamento_id=${x.plan}&ref_tipo=CENARIO&ref_id=${x.item}`)
      .then(() => 'ainda listou').catch((e) => e.message);
    await SecaoCenario.carregar();
    return { mover, depois };
  }, m);
  t(`${l} mover para outra análise é recusado enquanto houver anexos`,
    /tem anexos/.test(fim.mover), fim.mover);
  t(`${l} excluir o item leva os anexos junto (o item some e com ele a lista)`,
    /não encontrado/i.test(fim.depois), fim.depois);
}

async function provasSeloComentarios(page) {
  const l = '[desktop] Selo de comentários:';

  const ids = await page.evaluate(async () => {
    const pr = await App.api('/api/projetos', { planejamento_id: 1,
      titulo: 'Projeto do selo de comentários', ano: 2027, responsavel: 'QA' });
    const ini = await App.api('/api/iniciativas',
      { planejamento_id: 1, projeto_id: pr.id, titulo: 'Frente do selo' });
    const nova = (oQue) => App.api('/api/desdobramentos', {
      planejamento_id: 1, projeto_id: pr.id, iniciativa_id: ini.id, o_que: oQue,
      como: 'x', quem: 'QA', prioridade: 'MEDIA', status: 'NAO_INICIADO', progresso: 0,
      recorrencia: 'NENHUMA', data_inicio: '2027-01-01', data_fim: '2027-12-31',
    });
    const comConversa = await nova('Ação com conversa (selo)');
    const limpa = await nova('Ação sem conversa (selo)');

    // Multipart na mão, como o `modalComentario`: `App.api` só fala JSON, e
    // arquivo não viaja em JSON.
    const enviar = async (texto, arquivos) => {
      const dados = new FormData();
      dados.append('planejamento_id', 1);
      dados.append('ref_tipo', 'DESDOBRAMENTO');
      dados.append('ref_id', comConversa.id);
      dados.append('texto', texto);
      for (const nome of arquivos) {
        dados.append('arquivos[]', new File(['conteúdo de prova'], nome, { type: 'text/plain' }));
      }
      const r = await fetch('/api/comentarios', {
        method: 'POST', headers: { 'X-CSRF-Token': App.csrf }, body: dados,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw new Error(j.erro || 'envio recusado');
    };
    await enviar('Comentário com dois anexos', ['prova-a.txt', 'prova-b.txt']);
    await enviar('Comentário sem anexo nenhum', []);
    return { pr: pr.id, comConversa: comConversa.id, limpa: limpa.id };
  });

  await page.evaluate(() => App.mostrarSecao('projetos'));
  const sel = `[data-card-acao="${ids.comConversa}"]`;
  const pintou = await esperar(page, `!!document.querySelector('${sel} .btn-mais')`, 15000);
  t(`${l} o cartão da ação pinta`, pintou);
  if (!pintou) return;

  // O rodapé com o botão mora atrás da seta do cartão.
  await page.click(`${sel} .btn-mais`);
  await page.click(`[data-card-acao="${ids.limpa}"] .btn-mais`);

  const ler = () => page.evaluate((i) => {
    const bot = (id) => document.querySelector(`[data-card-acao="${id}"] [data-comentarios]`);
    const b = bot(i.comConversa);
    const limpo = bot(i.limpa);
    return {
      rotulo: (b.firstChild.textContent || '').trim(),
      expandido: b.getAttribute('aria-expanded'),
      selo: b.querySelector('.selo-comentarios')?.textContent.trim() ?? null,
      clipe: b.querySelector('.selo-anexos')?.textContent.trim() ?? null,
      temClipe: !!b.querySelector('.selo-anexos use'),
      // Os selos são decoração: quem usa leitor de tela ouve a contagem em
      // português, uma vez só, pelo `title`.
      selosOcultos: b.querySelector('.selos-comentarios')?.getAttribute('aria-hidden') ?? null,
      dica: b.getAttribute('title'),
      painel: !!document.getElementById(`comentarios-DESDOBRAMENTO-${i.comConversa}`),
      limpoSelo: !!limpo.querySelector('.selo-comentarios'),
      limpoDica: limpo.getAttribute('title'),
    };
  }, ids);

  const fechado = await ler();
  t(`${l} fechado, o botão conta os comentários`, fechado.selo === '2', JSON.stringify(fechado));
  t(`${l} e o clipe conta os anexos, que são outra conta`,
    fechado.clipe === '2' && fechado.temClipe === true, JSON.stringify(fechado));
  t(`${l} a dica diz os dois números em português`,
    /2 comentários · 2 anexos/.test(fechado.dica || ''), String(fechado.dica));
  t(`${l} os selos não são lidos duas vezes pelo leitor de tela`,
    fechado.selosOcultos === 'true', String(fechado.selosOcultos));
  t(`${l} os comentários nascem ocultos`,
    fechado.painel === false && fechado.expandido === 'false', JSON.stringify(fechado));
  t(`${l} ação sem conversa fica sem selo, e a dica diz isso`,
    fechado.limpoSelo === false && /Nenhum comentário/.test(fechado.limpoDica || ''),
    JSON.stringify(fechado));

  await page.click(`${sel} [data-comentarios]`);
  await esperar(page,
    `!!document.querySelector('#comentarios-DESDOBRAMENTO-${ids.comConversa} .card')`, 15000);
  const aberto = await ler();
  t(`${l} o botão abre o bloco e passa a oferecer ocultar`,
    aberto.rotulo === 'Ocultar comentários' && aberto.expandido === 'true'
    && aberto.painel === true, JSON.stringify(aberto));
  t(`${l} aberto, os selos saem — a conta já está no bloco`,
    aberto.selo === null && aberto.clipe === null, JSON.stringify(aberto));

  await page.click(`${sel} [data-comentarios]`);
  await esperar(page,
    `!document.getElementById('comentarios-DESDOBRAMENTO-${ids.comConversa}')`, 15000);
  const denovo = await ler();
  t(`${l} e o mesmo botão volta a ocultar, com os selos de volta`,
    denovo.painel === false && denovo.selo === '2' && denovo.rotulo === 'Comentários',
    JSON.stringify(denovo));

  await page.evaluate(async (i) => {
    await App.api(`/api/projetos/${i.pr}/excluir`, { planejamento_id: 1 });
    App.mostrarSecao('painel');
  }, ids);
}

/**
 * O resumo por situação no cabeçalho do projeto e no de cada frente.
 *
 * O que se guarda aqui é a BASE do percentual: no projeto ele é sobre todas as
 * ações (as frentes somadas) e na frente é sobre as dela. Trocar a base é o
 * tipo de defeito que ninguém vê — os dois selos continuam existindo, com
 * números plausíveis, dizendo coisas diferentes do que dizem.
 */
async function provasResumoStatus(page, largura) {
  const ids = await page.evaluate(async () => {
    const pr = await App.api('/api/projetos',
      { planejamento_id: 1, titulo: 'Projeto do resumo', ano: 2027, responsavel: 'QA', descricao: '' });
    const i1 = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: pr.id, titulo: 'Frente A' });
    const i2 = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: pr.id, titulo: 'Frente B' });
    // ATRASADO e NAO_INICIADO são AUTOMÁTICOS: quem decide é a data-limite,
    // reconciliada na leitura. Um "ATRASADO" com prazo futuro volta como "No
    // prazo" — a massa atrasada precisa de prazo VENCIDO, senão a prova mede
    // outra coisa e passa por acaso.
    const mk = (ini, o_que, status, fim) => App.api('/api/desdobramentos', {
      planejamento_id: 1, projeto_id: pr.id, iniciativa_id: ini, o_que, como: 'x', quem: 'QA',
      quem_usuario_id: 1, prioridade: 'MEDIA', status, progresso: 0, recorrencia: 'NENHUMA',
      data_inicio: '2026-01-01', data_fim: fim,
    });
    await mk(i1.id, 'atrasada 1', 'NAO_INICIADO', '2026-06-01');
    await mk(i1.id, 'atrasada 2', 'NAO_INICIADO', '2026-06-01');
    await mk(i1.id, 'no prazo 1', 'NAO_INICIADO', '2027-12-31');
    await mk(i2.id, 'no prazo 2', 'NAO_INICIADO', '2027-12-31');
    await mk(i2.id, 'andamento', 'EM_ANDAMENTO', '2027-12-31');
    await mk(i2.id, 'concluida', 'CONCLUIDO', '2027-12-31');
    return { pr: pr.id };
  });

  await page.evaluate(() => App.mostrarSecao('projetos'));
  const sel = `[data-projeto="${ids.pr}"]`;
  const pintou = await esperar(page, `!!document.querySelector('${sel} .selo-resumo')`);
  t(`[${largura}] o cabeçalho do projeto traz o resumo por situação`, pintou);

  if (pintou) {
    const m = await page.evaluate((s) => {
      const c = document.querySelector(s);
      const textos = (raiz) => [...raiz.querySelectorAll('.selo-resumo')].map((x) => x.textContent.trim());
      const cabeca = c.querySelector('.projeto-cabeca');
      const frentes = [...c.querySelectorAll('.iniciativa-cabeca')].map((h) => ({
        nome: h.querySelector('strong').textContent.trim(),
        selos: textos(h),
        // A CONTAGEM de ações fica de fora: ela é um `.badge` que entrou no
        // cabeçalho da frente a pedido do cliente (2026-10-27) e não é selo de
        // situação, que é o que esta prova guarda.
        badges: [...h.querySelectorAll('.badge:not(.conta-acoes)')].map((x) => x.textContent.trim()),
        conta: h.querySelector('.conta-acoes')?.textContent.trim() || '',
      }));
      const titulo = cabeca.querySelector('strong').getBoundingClientRect();
      const primeiro = cabeca.querySelector('.selo-resumo').getBoundingClientRect();
      return {
        projeto: textos(cabeca),
        frentes,
        selosNoCabecalho: cabeca.querySelectorAll('.badge, .selo-resumo').length,
        // "ao lado do título" = mesma linha, e depois dele. A medida é a
        // SOBREPOSIÇÃO vertical dos dois retângulos, não a distância entre os
        // centros: o cabeçalho do projeto alinha por linha de base, e peças de
        // tamanhos diferentes na mesma linha têm centros diferentes — a
        // primeira versão desta prova reprovava o celular por isso.
        naLinhaDoTitulo: Math.min(titulo.bottom, primeiro.bottom) - Math.max(titulo.top, primeiro.top) > 0
          && primeiro.left > titulo.left,
        // No celular o cabeçalho é estreito e a fila QUEBRA para a linha
        // seguinte — comportamento correto, não defeito. O que importa ali é
        // outra coisa: o resumo continua dentro do cabeçalho, acima da barra de
        // progresso, e não desceu para o meio do conteúdo do projeto.
        dentroDoCabecalho: !!c.querySelector('.projeto-cabeca .selo-resumo'),
        acimaDaBarra: primeiro.bottom
          <= c.querySelector('.panorama-projeto').getBoundingClientRect().top + 1,
        rolagemH: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    }, sel);

    // No projeto vai SÓ o atraso, e o percentual é sobre o TOTAL criado: 2 de
    // 6 ações = 33%. O denominador não é "as atrasadas" nem "as abertas".
    t(`[${largura}] o projeto aponta só o atraso, sobre o total de ações`,
      m.projeto.join(' | ') === 'Atrasada: 2 (33%)', JSON.stringify(m.projeto));
    // UM selo, não dois: o de situação do projeto saiu do cabeçalho porque
    // dizia "Atrasado" ao lado de "Atrasada: 2 (33%)" — a mesma notícia duas
    // vezes, uma delas sem o tamanho.
    t(`[${largura}] o cabeçalho do projeto tem UM selo só`, m.selosNoCabecalho === 1,
      `${m.selosNoCabecalho}`);
    // A frente mostra só o atraso, e o percentual é sobre as ações DELA:
    // Frente A tem 3, 2 atrasadas = 67% (no projeto as mesmas 2 dão 33%).
    const a = m.frentes.find((f) => f.nome === 'Frente A');
    t(`[${largura}] o percentual da frente é sobre as ações DELA`,
      a && a.selos.join(' | ') === 'Atrasada: 2 (67%)', JSON.stringify(a));
    // Frente B não tem atraso nenhum: nenhum selo, e nem por isso ela some.
    const bb = m.frentes.find((f) => f.nome === 'Frente B');
    t(`[${largura}] frente sem atraso não mostra selo`, bb && bb.selos.length === 0, JSON.stringify(bb));
    // A palavra "Aberta" saiu do cabeçalho: a seta ao lado do nome já diz se a
    // frente está aberta ou recolhida.
    t(`[${largura}] o cabeçalho da frente não tem mais o selo de situação`,
      m.frentes.every((f) => f.badges.length === 0), JSON.stringify(m.frentes.map((f) => f.badges)));
    // Situação sem nenhuma ação não vira selo com zero: numa fila de sete, seis
    // zerados, o que importa se perde no meio.
    // A contagem de ações da frente, pedida para se ver com ela recolhida.
    // "Frente A" tem 3 ações na massa desta prova.
    t(`[${largura}] a frente diz quantas ações carrega`,
      a && a.conta === '3 ações', JSON.stringify(m.frentes.map((f) => f.conta)));
    t(`[${largura}] situação sem ação nenhuma não aparece`,
      !m.frentes.some((f) => f.selos.some((x) => / 0 \(/.test(x))), JSON.stringify(m.frentes));
    // O balão da frente é onde a distribuição inteira e a situação dela vivem
    // agora — o cabeçalho ficou com uma informação só.
    t(`[${largura}] a frente ainda tem popover com o resto`,
      await page.evaluate((s2) => !!document.querySelector(`${s2} .iniciativa-cabeca [data-popover-resumo]`), sel));
    if (largura === 'desktop') {
      t(`[${largura}] o resumo fica ao lado do título`, m.naLinhaDoTitulo);
    } else {
      t(`[${largura}] o resumo fica no cabeçalho, acima da barra`,
        m.dentroDoCabecalho && m.acimaDaBarra, JSON.stringify(m.naLinhaDoTitulo));
    }
    t(`[${largura}] o resumo não rola a página na horizontal`, !m.rolagemH);
  }

  // Projeto SEM atraso não ganha selo nenhum no cabeçalho: a ausência é a boa
  // notícia. Sem esta prova, um "Atrasada: 0 (0%)" em toda linha passaria — e é
  // justamente o que treina o olho a pular o selo quando ele deixa de ser zero.
  const limpo = await page.evaluate(async () => {
    const pr = await App.api('/api/projetos',
      { planejamento_id: 1, titulo: 'Projeto em dia', ano: 2027, responsavel: 'QA', descricao: '' });
    const ini = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: pr.id, titulo: 'Frente C' });
    await App.api('/api/desdobramentos', {
      planejamento_id: 1, projeto_id: pr.id, iniciativa_id: ini.id, o_que: 'no prazo', como: 'x',
      quem: 'QA', quem_usuario_id: 1, prioridade: 'MEDIA', status: 'NAO_INICIADO', progresso: 0,
      recorrencia: 'NENHUMA', data_inicio: '2027-01-01', data_fim: '2027-12-31',
    });
    return pr.id;
  });
  await page.evaluate(() => App.recarregarSecaoAtiva());
  await esperar(page, `!!document.querySelector('[data-projeto="${limpo}"] .projeto-cabeca')`);
  t(`[${largura}] projeto sem atraso não mostra selo nenhum`,
    await page.evaluate((id) =>
      !document.querySelector(`[data-projeto="${id}"] .projeto-cabeca .selo-resumo`), limpo));
  // A frente dele também não tem selo (nada atrasado ali), mas continua com o
  // POPOVER: é ele que carrega a distribuição desde que o cabeçalho passou a
  // mostrar só o atraso.
  t(`[${largura}] a frente sem atraso também fica sem selo`,
    await page.evaluate((id) =>
      !document.querySelector(`[data-projeto="${id}"] .iniciativa-cabeca .selo-resumo`), limpo));
  t(`[${largura}] mas ela mantém o popover com o resto`,
    await page.evaluate((id) =>
      !!document.querySelector(`[data-projeto="${id}"] .iniciativa-cabeca [data-popover-resumo]`), limpo));

  // Um argumento só: `page.evaluate` não aceita dois (a mensagem de erro é
  // clara, mas só aparece quando a prova já rodou inteira).
  await page.evaluate(async (alvos) => {
    for (const id of alvos) await App.api(`/api/projetos/${id}/excluir`, { planejamento_id: 1 });
  }, [ids.pr, limpo]);
}

/**
 * O popover de resumo nos títulos — do projeto e da frente.
 *
 * Duas coisas guardadas aqui. A primeira é o ALINHAMENTO em coluna: nome à
 * esquerda, contagem à direita, o mesmo x em todas as linhas — é o que faz os
 * números serem comparáveis de relance, e é o que se perde numa edição
 * distraída sem quebrar nada.
 *
 * A segunda é o `dispose`. O balão do Bootstrap mora no `<body>`, fora da
 * seção: sem descartar as instâncias a cada pintura, uma tarde de uso deixa
 * dezenas deles empilhados — e o defeito não aparece na tela, só na memória.
 */
async function provasPopoverResumo(page, largura) {
  const ids = await page.evaluate(async () => {
    const pr = await App.api('/api/projetos',
      { planejamento_id: 1, titulo: 'Projeto do popover', ano: 2027, responsavel: 'QA', descricao: '' });
    const ini = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: pr.id, titulo: 'Frente pop' });
    const mk = (o, st, fim) => App.api('/api/desdobramentos', {
      planejamento_id: 1, projeto_id: pr.id, iniciativa_id: ini.id, o_que: o, como: 'x', quem: 'QA',
      quem_usuario_id: 1, prioridade: 'MEDIA', status: st, progresso: 0, recorrencia: 'NENHUMA',
      data_inicio: '2026-01-01', data_fim: fim,
    });
    await mk('atrasada', 'NAO_INICIADO', '2026-06-01');
    await mk('aguardando', 'AGUARDANDO_VALIDACAO', '2027-12-31');
    await mk('no prazo', 'NAO_INICIADO', '2027-12-31');
    return { pr: pr.id, ini: ini.id };
  });

  await page.evaluate(() => App.mostrarSecao('projetos'));
  const alvoProj = `[data-popover-resumo="proj-${ids.pr}"]`;
  await esperar(page, `!!document.querySelector('${alvoProj}')`);
  // `scrollIntoViewIfNeeded` para o elemento no TOPO da janela — que agora é
  // onde mora o cabeçalho fixo. O alvo fica debaixo dele, o hover bate no
  // cabeçalho e a espera nunca termina. Subir a rolagem tira o alvo de baixo:
  // é a mesma coisa que acontece com quem clica num link âncora.
  const mostrar = async (sel) => {
    await page.locator(sel).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -140));
  };
  await mostrar(alvoProj);
  await page.hover(alvoProj);
  const abriu = await esperar(page, "!!document.querySelector('.popover-resumo')");
  t(`[${largura}] o título do projeto abre o popover`, abriu);

  if (abriu) {
    const m = await page.evaluate(() => {
      const linhas = [...document.querySelectorAll('.popover-resumo .linha-resumo')];
      const r = (el) => el.getBoundingClientRect();
      return {
        conteudo: linhas.map((l) => `${l.querySelector('.nome-status').textContent.trim()}=${
          l.querySelector('.qtd-status').textContent.trim()}`),
        // Coluna: um x só para os nomes, um x só para os números.
        esquerdas: [...new Set(linhas.map((l) => Math.round(r(l.querySelector('.nome-status')).left)))].length,
        direitas: [...new Set(linhas.map((l) => Math.round(r(l.querySelector('.qtd-status')).right)))].length,
        // O ponto colorido prova que a CLASSE sobreviveu ao sanitizador do
        // Bootstrap — com `style` ela teria sido descartada e o ponto sairia
        // preto, sem ninguém notar.
        pontoPintado: getComputedStyle(linhas[0].querySelector('.ponto-resumo')).backgroundColor,
        total: !!document.querySelector('.popover-resumo .total-resumo'),
      };
    });
    t(`[${largura}] o popover do projeto lista todas as situações`,
      m.conteudo.join(' | ') === 'Atrasada=1 (33%) | Aguardando validação=1 (33%) | No prazo=1 (33%)',
      JSON.stringify(m.conteudo));
    t(`[${largura}] nome à esquerda e número à direita, em coluna`,
      m.esquerdas === 1 && m.direitas === 1, `esquerdas=${m.esquerdas} direitas=${m.direitas}`);
    t(`[${largura}] a cor da situação sobrevive ao sanitizador`,
      m.pontoPintado === 'rgb(179, 38, 30)', m.pontoPintado);
    t(`[${largura}] e o popover fecha com o total`, m.total);
  }

  // O mesmo balão na frente de trabalho. O do projeto precisa SAIR antes: ele
  // abre para baixo e cobre o título da frente — o clique/hover seguinte bate
  // no balão, não no título, e a espera nunca termina. Tirar o mouse não basta
  // (o ponteiro fica onde estava); quem fecha é o `hide()`.
  await page.evaluate(() => document.querySelectorAll('[data-popover-resumo]')
    .forEach((el) => bootstrap.Popover.getInstance(el)?.hide()));
  await esperar(page, "!document.querySelector('.popover')");
  // O ponteiro sai para o MEIO da tela, nunca para (0,0): encostar na borda
  // esquerda é o gesto que abre o menu lateral no computador, e ele cobriria
  // justamente o título da frente que vem a seguir.
  await page.mouse.move(700, 400);
  const alvoIni = `[data-popover-resumo="ini-${ids.ini}"]`;
  await esperar(page, `!!document.querySelector('${alvoIni}')`);
  await mostrar(alvoIni);
  await page.hover(alvoIni);
  t(`[${largura}] o título da frente abre o mesmo popover`,
    await esperar(page, "!!document.querySelector('.popover-resumo .linha-resumo')"));

  // Repinta três vezes e conta os balões pendurados no body.
  for (let i = 0; i < 3; i++) await page.evaluate(() => App.recarregarSecaoAtiva());
  await esperar(page, `!!document.querySelector('${alvoProj}')`);
  t(`[${largura}] repintar não empilha popovers no body`,
    await page.evaluate(() => document.querySelectorAll('body > .popover').length <= 1),
    await page.evaluate(() => `${document.querySelectorAll('body > .popover').length} pendurado(s)`));

  await page.evaluate(async (id) => {
    await App.api(`/api/projetos/${id}/excluir`, { planejamento_id: 1 });
  }, ids.pr);
}

/**
 * O cabeçalho de Projetos grudado abaixo da topbar.
 *
 * Os três botões de nível (Ações · Frentes · Projetos) são o controle que se usa
 * LENDO a lista: sem o cabeçalho fixo, trocar de visão no quinto projeto obriga
 * a subir a página inteira. A prova rola de verdade e confere onde o bloco
 * parou — `position: sticky` é fácil de quebrar sem querer, porque basta um
 * `overflow` num ancestral para ele virar estático e ninguém percebe.
 */
async function provasCabecalhoProjetos(page, largura) {
  const ids = await page.evaluate(async () => {
    const feitos = [];
    for (const nome of ['Projeto rolagem A', 'Projeto rolagem B']) {
      const pr = await App.api('/api/projetos',
        { planejamento_id: 1, titulo: nome, ano: 2027, responsavel: 'QA', descricao: '' });
      const ini = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: pr.id, titulo: 'Frente' });
      const ini2 = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: pr.id, titulo: 'Frente 2' });
      for (const q of ['a', 'b', 'c', 'd', 'e', 'f']) {
        await App.api('/api/desdobramentos', {
          planejamento_id: 1, projeto_id: pr.id, iniciativa_id: q < 'd' ? ini.id : ini2.id, o_que: `${nome} ${q}`,
          como: 'x', quem: 'QA', quem_usuario_id: 1, prioridade: 'MEDIA',
          // Uma concluída por projeto: é o que a prova da pesquisa por situação
          // usa para separar o joio do trigo.
          status: q === 'f' ? 'CONCLUIDO' : 'NAO_INICIADO',
          progresso: 50, recorrencia: 'NENHUMA', data_inicio: '2026-01-01', data_fim: '2027-12-31',
        });
      }
      feitos.push(pr.id);
    }
    return feitos;
  });

  await page.evaluate(() => App.mostrarSecao('projetos'));
  // Esperar por um seletor GENÉRICO não serve aqui: a prova anterior já deixou
  // Projetos pintada, e `mostrarSecao` recarrega de forma assíncrona — o
  // `.cabecalho-projetos` da pintura VELHA satisfazia a espera na hora, e a
  // prova media a lista sem os projetos que ela acabou de criar (o cartão do
  // primeiro nem existia: `null.querySelectorAll` derrubava a bateria inteira,
  // antes de imprimir uma linha sequer). A espera é pelo PRÓPRIO projeto.
  await esperar(page, `!!document.querySelector('[data-projeto="${ids[0]}"] .projeto-cabeca-fixa')`);
  await page.evaluate(() => window.scrollTo(0, 700));
  const m = await page.evaluate(() => {
    const cab = document.querySelector('.cabecalho-projetos');
    const r = cab.getBoundingClientRect();
    const barra = document.querySelector('.topbar').getBoundingClientRect();
    const cs = getComputedStyle(cab);
    return {
      rolou: Math.round(window.scrollY) > 0,
      // Grudado EXATAMENTE embaixo da topbar: a folga é zero.
      folga: Math.round(r.top - barra.bottom),
      // Os controles seguem clicáveis, não escondidos atrás da barra verde.
      controlesVisiveis: [...document.querySelectorAll('.cabecalho-projetos [data-nivel]')]
        .every((b) => b.getBoundingClientRect().top >= barra.bottom - 1),
      // Fundo sólido: transparente deixaria os cartões aparecerem através dele.
      opaco: !/rgba\(.*,\s*0\)/.test(cs.backgroundColor) && cs.backgroundColor !== 'transparent',
      z: Number(cs.zIndex),
    };
  });

  t(`[${largura}] a página rola o bastante para provar o cabeçalho fixo`, m.rolou);

  // A PILHA: topbar → Projetos → projeto → frente, cada um encostado no de
  // cima. É o degrau que quebra em silêncio quando alguém mexe numa altura: as
  // barras continuam grudando, só que sobrepostas, e o nome do projeto some
  // atrás do da frente.
  // A prova ROLA procurando, em vez de medir num deslocamento escolhido a dedo.
  // O `scrollTo(0, 700)` de antes media um ponto que depende da altura dos
  // cartões, e ela muda a cada mexida na tela — um botão novo no cabeçalho da
  // frente já basta. Quando o 700 caiu no vão ENTRE dois projetos, a prova
  // reprovou sem que a pilha tivesse quebrado, e foi a tela que teve de provar
  // inocência. Medir em CADA degrau da rolagem é a pergunta certa: em algum
  // ponto da lista o cabeçalho de um projeto tem de estar grudado.
  //
  // Achar um ponto não basta, e é aqui que a prova morde: um bloco em fluxo
  // normal também passa pela linha do cabeçalho — uma vez, de passagem. Por
  // isso, achado o ponto, a prova rola mais 40px e confere que o MESMO
  // cabeçalho continua ali. Em fluxo ele teria subido 40px junto com a página.
  const medirPilha = () => page.evaluate(() => {
    const r = (el) => el.getBoundingClientRect();
    const sec = document.querySelector('.cabecalho-projetos');
    const proj = [...document.querySelectorAll('.projeto-cabeca-fixa')]
      .find((e) => Math.abs(r(e).top - r(sec).bottom) <= 1);
    if (!proj) return { achou: false };
    const cartao = proj.closest('[data-projeto]');
    const frente = [...cartao.querySelectorAll('.iniciativa-cabeca')]
      .find((e) => Math.abs(r(e).top - r(proj).bottom) <= 1);
    const z = (el) => Number(getComputedStyle(el).zIndex);
    return {
      achou: true,
      projeto: cartao.dataset.projeto,
      frenteEncaixada: !!frente,
      // Quem está mais acima na pilha tem de ficar por CIMA: invertido, a
      // frente cobriria o nome do projeto no momento da troca.
      ordemZ: z(sec) > z(proj) && z(proj) > z(frente || proj),
      opacos: [sec, proj, frente].filter(Boolean)
        .every((e) => !/rgba\(.*,\s*0\)/.test(getComputedStyle(e).backgroundColor)),
    };
  });
  const irPara = async (y) => {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    // O sticky se reacomoda no quadro seguinte à rolagem: medir na mesma volta
    // lia as posições de antes.
    await new Promise((r) => setTimeout(r, 60));
  };
  const fim = await page.evaluate(() => document.documentElement.scrollHeight);
  let pilha = { achou: false };
  for (let y = 200; y < fim && !pilha.achou; y += 60) {
    await irPara(y);
    pilha = await medirPilha();
    // A frente encaixa no projeto um pouco depois de o projeto grudar: no
    // primeiro ponto da rolagem o cabeçalho dela ainda vem descendo. Vale o
    // ponto em que os DOIS degraus estão no lugar, que é o que se quer provar.
    if (pilha.achou && !pilha.frenteEncaixada) pilha = { achou: false };
    if (!pilha.achou) continue;
    await irPara(y + 40);
    const depois = await medirPilha();
    pilha.continuaGrudado = depois.achou && depois.projeto === pilha.projeto;
  }
  t(`[${largura}] o cabeçalho do projeto encosta no de Projetos`, pilha.achou,
    JSON.stringify(pilha));
  if (pilha.achou) {
    t(`[${largura}] ele CONTINUA grudado ao rolar (sticky, não de passagem)`,
      pilha.continuaGrudado, JSON.stringify(pilha));
    t(`[${largura}] o da frente encosta no do projeto`, pilha.frenteEncaixada);
    t(`[${largura}] a pilha respeita a ordem de camadas`, pilha.ordemZ, JSON.stringify(pilha));
    t(`[${largura}] os três degraus são opacos`, pilha.opacos);
  }
  t(`[${largura}] o cabeçalho de Projetos gruda abaixo da topbar`, m.folga === 0, `folga ${m.folga}px`);
  t(`[${largura}] os botões de nível seguem à vista ao rolar`, m.controlesVisiveis);
  t(`[${largura}] o cabeçalho fixo é opaco e fica acima dos cartões`, m.opaco && m.z >= 2,
    JSON.stringify(m));

  // As frentes EMPILHAM (decisão do cliente): lendo a última ação do projeto,
  // TODAS as frentes percorridas continuam à vista, uma sob a outra, até o
  // bloco do projeto acabar. É o degrau novo que quebra em silêncio: com o
  // sticky limitado à caixa da própria frente (o que era), a segunda toma o
  // lugar da primeira e a prova de "encosta no do projeto" continua passando.
  const empilha = await page.evaluate((pid) => {
    const cartao = document.querySelector(`[data-projeto="${pid}"]`);
    const acoes = cartao.querySelectorAll('[data-card-acao]');
    acoes[acoes.length - 1].scrollIntoView({ block: 'center' });
    const r = (el) => el.getBoundingClientRect();
    const [f1, f2] = cartao.querySelectorAll('.iniciativa-cabeca');
    const proj = cartao.querySelector('.projeto-cabeca-fixa');
    const z = (el) => Number(getComputedStyle(el).zIndex);
    return {
      primeiraEncosta: Math.abs(r(f1).top - r(proj).bottom) <= 1,
      segundaEmpilha: Math.abs(r(f2).top - r(f1).bottom) <= 1,
      // A frente de baixo desliza por BAIXO da de cima no fim do bloco.
      zDesce: z(f1) > z(f2) && z(proj) > z(f1),
    };
  }, ids[0]);
  t(`[${largura}] as frentes percorridas empilham sob o projeto`,
    empilha.primeiraEncosta && empilha.segundaEmpilha, JSON.stringify(empilha));
  t(`[${largura}] na pilha das frentes o z-index desce`, empilha.zDesce);

  // Projeto NÃO empilha embaixo de projeto: chegando ao segundo, o cabeçalho
  // dele toma a MESMA linha e o primeiro sai junto com as frentes dele.
  const troca = await page.evaluate((alvos) => {
    const [a, b] = alvos.map((id) => document.querySelector(`[data-projeto="${id}"]`));
    // A ÚLTIMA ação do segundo projeto: na primeira, o cartão mal entrou e o
    // cabeçalho dele ainda nem grudou — a prova mediria rolagem de menos.
    const acoesB = b.querySelectorAll('[data-card-acao]');
    acoesB[acoesB.length - 1].scrollIntoView({ block: 'center' });
    const r = (el) => el.getBoundingClientRect();
    const sec = document.querySelector('.cabecalho-projetos');
    const some = (el) => r(el).bottom <= r(sec).bottom + 1;
    return {
      novoEncosta: Math.abs(r(b.querySelector('.projeto-cabeca-fixa')).top - r(sec).bottom) <= 1,
      anteriorSumiu: some(a.querySelector('.projeto-cabeca-fixa'))
        && [...a.querySelectorAll('.iniciativa-cabeca')].every(some),
    };
  }, ids);
  t(`[${largura}] o projeto novo substitui o anterior — nada empilha entre projetos`,
    troca.novoEncosta && troca.anteriorSumiu, JSON.stringify(troca));

  // ---- Pesquisa do plano de ação (palavra + situação) ----
  // A palavra seleciona a ação junto com a frente e o projeto dela; o resto
  // some — projetos e frentes sem resultado inclusive. As asserções ficam nos
  // DOIS cartões da prova: a instância pode ter outros projetos com massa real.
  await page.evaluate(() => {
    const campo = document.querySelector('[data-filtro-texto]');
    campo.value = 'rolagem A e';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const filtro = await page.evaluate((alvos) => {
    const [a, b] = alvos.map((id) => document.querySelector(`[data-projeto="${id}"]`));
    const visiveis = [...a.querySelectorAll('[data-card-acao]')].filter((c) => !c.classList.contains('d-none'));
    const frentes = [...a.querySelectorAll('[data-iniciativa]')];
    return {
      projetoA: !a.classList.contains('d-none'),
      projetoBSumiu: b.classList.contains('d-none'),
      soAcaoCerta: visiveis.length === 1 && visiveis[0].textContent.includes('rolagem A e'),
      frenteDaAcao: !frentes[1].classList.contains('d-none'),
      outraFrenteSumiu: frentes[0].classList.contains('d-none'),
    };
  }, ids);
  t(`[${largura}] a palavra seleciona ação, frente e projeto juntos`,
    filtro.projetoA && filtro.soAcaoCerta && filtro.frenteDaAcao
    && filtro.outraFrenteSumiu && filtro.projetoBSumiu, JSON.stringify(filtro));

  // Situação sozinha: só as concluídas dos dois cartões ficam — e o casamento
  // é pelo data-status, nunca pelo rótulo.
  await page.evaluate(() => {
    const campo = document.querySelector('[data-filtro-texto]');
    campo.value = '';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    const sel = document.querySelector('[data-filtro-status]');
    sel.value = 'CONCLUIDO';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const porStatus = await page.evaluate((alvos) => {
    const visiveis = alvos.flatMap((id) =>
      [...document.querySelectorAll(`[data-projeto="${id}"] [data-card-acao]`)]
        .filter((c) => !c.classList.contains('d-none')));
    return { total: visiveis.length, batem: visiveis.every((c) => c.dataset.status === 'CONCLUIDO') };
  }, ids);
  t(`[${largura}] a situação filtra sozinha (só as concluídas ficam)`,
    porStatus.total === 2 && porStatus.batem, JSON.stringify(porStatus));

  // Limpar devolve tudo — inclusive o recolhimento que o usuário tinha.
  await page.evaluate(() => {
    const sel = document.querySelector('[data-filtro-status]');
    sel.value = '';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  t(`[${largura}] limpar a pesquisa devolve tudo`,
    await page.evaluate((pid) => {
      const a = document.querySelector(`[data-projeto="${pid}"]`);
      return !a.classList.contains('d-none')
        && ![...a.querySelectorAll('[data-card-acao]')].some((c) => c.classList.contains('d-none'));
    }, ids[0]));

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(async (alvos) => {
    for (const id of alvos) await App.api(`/api/projetos/${id}/excluir`, { planejamento_id: 1 });
  }, ids);
}

/**
 * A fila de "Aguardando plano de ação": texto à esquerda, selo de origem e
 * botão agrupados à direita.
 *
 * O que se guarda é o AGRUPAMENTO. Soltos, o selo e o botão quebravam em
 * lugares diferentes conforme o tamanho do texto de cada pendência, e a fila
 * saía com cada linha montada de um jeito. É defeito que só aparece com massa
 * real — texto curto e texto longo na mesma lista.
 */
async function provasFilaAcao(page, largura) {
  const ids = await page.evaluate(async () => {
    const cria = async (desc) => {
      const f = await App.api('/api/fatores',
        { planejamento_id: 1, etapa: 'SWOT', categoria: 'FRAQUEZA', descricao: desc, ano: Diag.ano() });
      await App.api(`/api/fatores/${f.id}/plano-acao`, { planejamento_id: 1 });
      return f.id;
    };
    // Um curto e um longo de propósito: é a diferença entre eles que fazia cada
    // linha da fila quebrar num lugar.
    return [await cria('Curto'), await cria('Pendência longa o bastante para ocupar a '
      + 'largura toda da linha e disputar espaço com o selo de origem e com o botão de '
      + 'transformar em ação, que é quando o defeito aparecia.')];
  });

  await page.evaluate(() => App.mostrarSecao('projetos'));
  const pintou = await esperar(page, "!!document.querySelector('.card-ideias-acao .acoes-pendencia')");
  t(`[${largura}] a fila de aguardando plano de ação pinta`, pintou);

  if (pintou) {
    const m = await page.evaluate(() => {
      const linhas = [...document.querySelectorAll('.card-ideias-acao .ideia-acao')];
      const r = (el) => el.getBoundingClientRect();
      const sobrepoe = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0;
      return {
        // Encostado à direita: a folga entre o fim do grupo e o fim da linha é
        // zero em TODAS as linhas — um valor só no conjunto.
        folgas: [...new Set(linhas.map((l) => Math.round(r(l).right - r(l.querySelector('.acoes-pendencia')).right)))],
        // O selo e o botão nunca se separam.
        grupoInteiro: linhas.every((l) => {
          const bt = l.querySelector('[data-virar-acao]');
          return !bt || sobrepoe(r(l.querySelector('.badge')), r(bt));
        }),
        // No computador o grupo divide a linha com o texto; no celular ele desce.
        naLinhaDoTexto: linhas.every((l) =>
          sobrepoe(r(l.querySelector('.texto-pendencia')), r(l.querySelector('.acoes-pendencia')))),
        rolagemH: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });

    t(`[${largura}] o grupo fica encostado à direita em todas as linhas`,
      m.folgas.length === 1 && m.folgas[0] === 0, JSON.stringify(m.folgas));
    t(`[${largura}] selo e botão nunca se separam`, m.grupoInteiro);
    if (largura === 'desktop') {
      // Num flex que quebra, o navegador quebra a linha ANTES de encolher o
      // item: com `flex-wrap`, o texto longo empurrava o grupo para baixo mesmo
      // sobrando espaço depois de ele se acomodar em duas linhas.
      t(`[${largura}] o grupo fica na MESMA linha do texto, mesmo no item longo`, m.naLinhaDoTexto);
    }
    t(`[${largura}] a fila não rola a página na horizontal`, !m.rolagemH);

    // O "Transformar em ação" é o SEGUNDO formulário que escreve uma ação, e a
    // razão de `camposAcao` existir é que os dois não divirjam: já divergiram
    // uma vez, e quem direcionava criava a ação sem como, sem prazo e sem
    // repetição, tendo de reabri-la no cadastro para completá-la. A prova é
    // pelo que ele TEM em comum com o cadastro — a caixa da repetição e os
    // campos que só existem lá dentro.
    await page.evaluate(() => document.querySelector('[data-virar-acao]').click());
    const abriu = await esperar(page, "!!document.getElementById('campo-o_que')", 15000);
    t(`[${largura}] o "transformar em ação" abre o formulário da ação`, abriu);
    if (abriu) {
      // (o fechamento fica FORA deste bloco — ver o porquê logo abaixo)
      const igual = await page.evaluate(() => {
        const caixa = document.querySelector('#modal-campos .caixa-repeticao');
        return {
          caixa: !!caixa,
          campos: ['recorrencia', 'recorrencia_dias_semana', 'recorrencia_dias_mes',
            'recorrencia_de', 'recorrencia_ate', 'periodos']
            .every((n) => !!caixa?.querySelector(`#campo-${n}`)),
          ganhos: document.querySelector('#campo-quanto')?.classList.contains('campo-moeda'),
          // E o que é só DELE continua lá: o destino da ideia
          destino: !!document.getElementById('campo-destino'),
        };
      });
      t(`[${largura}] direcionar uma ideia usa a MESMA lista de campos do cadastro`,
        igual.caixa && igual.campos && igual.ganhos && igual.destino, JSON.stringify(igual));
    }
    // O fechamento fica FORA do `if (abriu)`, e isso não é estilo: quando a
    // espera estourava, a prova pulava o fechamento junto com a medição — e o
    // modal, que abria logo depois, ficava de pé para a prova SEGUINTE. Foi
    // uma falha intermitente, que só aparecia com o banco cheio: o vermelho
    // saía no popover, três provas adiante, e não dizia nada sobre isto aqui.
    // Provado, e não presumido, pelo mesmo motivo.
    t(`[${largura}] o formulário fecha e libera a tela`, await fecharModal(page));
  }

  await page.evaluate(async (alvos) => {
    for (const id of alvos) await App.api(`/api/fatores/${id}/excluir`, { planejamento_id: 1 });
  }, ids);
}

/**
 * Invariantes da Matriz GUT que não aparecem no "a seção pinta":
 *
 * - o cabeçalho precisa **grudar** ao rolar; sem ele as quatro colunas de
 *   número viram números anônimos;
 * - a avaliação é **G, U e T e nada mais** — a pergunta do esforço saiu, e um
 *   campo a mais voltando de uma refatoração passaria por "detalhe";
 * - a coluna **Prioridade** traz a LETRA da faixa do score, sempre preenchida
 *   quando há avaliação. É a prova que segura o corte: trocar `>=` por `>` num
 *   piso da faixa deixa a tabela plausível e a legenda mentindo;
 * - o aviso de campo abaixo da dobra continua casando com o transbordo REAL do
 *   modal (`sobra === aviso`), nas duas direções — anunciar o que não existe
 *   ensina a ignorar o aviso.
 */
/**
 * A **pesquisa dentro da análise** — achar o fator pelo que ele diz.
 *
 * O que estas provas seguram:
 * - o campo existe no cabeçalho FIXO das três análises (SWOT, PESTEL, Porter).
 *   A SWOT tem renderizador próprio e as outras duas compartilham
 *   `etapaFatores`: são dois lugares, e é exatamente por isso que a prova
 *   confere os três — corrigir um e esquecer o outro é o defeito natural aqui;
 * - filtrar de verdade: todo cartão que sobra CONTÉM o termo. Um filtro que
 *   esconde demais é visível; um que esconde de menos passa por bom;
 * - acento e caixa não contam — em português, exigir "logística" para achar
 *   "logistica" é o mesmo que não ter busca;
 * - o contador do quadrante vira `visíveis/total`, e volta ao número puro ao
 *   limpar: só o número dos visíveis faria parecer que fatores foram apagados;
 * - o termo NÃO vaza entre análises. O estado é por etapa, e a análise vizinha
 *   abrindo com metade dos cartões escondidos não teria explicação na tela.
 */
/**
 * O interruptor "Texto completo" (pedido do cliente, 2026-10-07).
 *
 * Foi o irmão do "O que considerar" (que saiu em 2026-11-14) e nasceu do mesmo
 * defeito, uma camada adiante: o "ver mais" de cada cartão abre um por vez e a escolha morre na
 * repintura. Numa oficina de Porter, quem conduz abre os onze cartões para ler
 * as evidências em voz alta e os perde ao trocar o ano ou ao pesquisar.
 *
 * As duas provas que importam, e que quebram em silêncio:
 *
 * - **o cartão NASCE expandido** quando a preferência está ligada — é o que
 *   faz a escolha atravessar o desenho novo;
 * - **o botão continua existindo** nesse estado. A medida do transbordo é
 *   feita antes de aplicar a classe justamente por isso: com o texto já
 *   expandido, `scrollHeight` iguala `clientHeight`, o cartão pareceria caber
 *   e ficaria aberto sem como fechar.
 */
async function provasTextoCompleto(page, largura) {
  const estado = (secao) => page.evaluate((s) => {
    const el = document.getElementById(s);
    const b = el.querySelector('[data-alternar-texto]');
    // Só o cartão que TRANSBORDA ganha "ver mais" (a marca `data-ver-mais`) e,
    // com a preferência ligada, nasce aberto. O que já cabe em três linhas não
    // tem o que expandir — contá-lo junto faz a prova exigir o impossível, e
    // foi assim que ela falhou na primeira rodada: 23 de 25 na SWOT do
    // celular, sendo os dois faltantes textos curtos.
    const cortaveis = [...el.querySelectorAll('.texto-fator[data-ver-mais]')];
    const botoes = [...el.querySelectorAll('.ver-mais')];
    return {
      botao: !!b,
      pressed: b ? b.getAttribute('aria-pressed') : null,
      cortaveis: cortaveis.length,
      abertos: cortaveis.filter((x) => x.classList.contains('expandido')).length,
      rotulos: [...new Set(botoes.map((v) => v.textContent.trim()))],
      // Ligado tem de PARECER ligado com o ponteiro longe: sem a regra do
      // `aria-pressed` no CSS, os dois estados eram o mesmo botão cinza.
      cor: b ? getComputedStyle(b).backgroundColor : null,
    };
  }, secao);

  const limpar = () => page.evaluate(() => {
    try { localStorage.removeItem('pe_texto_completo'); } catch { /* sem armazenamento */ }
  });

  await limpar();
  await page.evaluate(() => App.mostrarSecao('porter'));
  await esperar(page, "!!document.querySelector('#secao-porter [data-alternar-texto]')", 15000);
  await page.evaluate(() => App.recarregarSecaoAtiva());
  await esperar(page, "!!document.querySelector('#secao-porter [data-alternar-texto]')", 15000);
  await new Promise((r) => setTimeout(r, 300));

  const inicial = await estado('secao-porter');
  t(`[${largura}] o Porter traz o interruptor "Texto completo", começando desligado`,
    inicial.botao && inicial.abertos === 0 && inicial.pressed === 'false',
    JSON.stringify(inicial));
  // Sem cartão cortado não há o que provar: a análise semeada precisa ter ao
  // menos um texto que transborde as três linhas.
  if (!inicial.cortaveis) {
    ok.push(`[${largura}] Texto completo — pulada: nenhum cartão do Porter transborda`);
    await limpar();
    return;
  }
  t(`[${largura}] e os cartões longos começam cortados, dizendo "ver mais"`,
    inicial.rotulos.join() === 'ver mais', JSON.stringify(inicial.rotulos));

  await page.click('#secao-porter [data-alternar-texto]');
  await new Promise((r) => setTimeout(r, 250));
  const ligado = await estado('secao-porter');
  t(`[${largura}] um clique abre o texto de TODOS os cartões cortados`,
    ligado.abertos === ligado.cortaveis && ligado.cortaveis > 1 && ligado.pressed === 'true',
    `${ligado.abertos}/${ligado.cortaveis}`);
  t(`[${largura}] e cada botão passa a oferecer "ver menos"`,
    ligado.rotulos.join() === 'ver menos', JSON.stringify(ligado.rotulos));
  t(`[${largura}] o interruptor ligado se distingue do desligado`,
    ligado.cor !== inicial.cor, `${inicial.cor} -> ${ligado.cor}`);

  // O defeito que originou o pedido.
  await page.evaluate(() => App.recarregarSecaoAtiva());
  await esperar(page, "!!document.querySelector('#secao-porter [data-alternar-texto]')", 15000);
  await new Promise((r) => setTimeout(r, 300));
  const depois = await estado('secao-porter');
  t(`[${largura}] a escolha sobrevive à repintura da seção`,
    depois.abertos === depois.cortaveis && depois.cortaveis > 1 && depois.pressed === 'true',
    `${depois.abertos}/${depois.cortaveis}`);
  t(`[${largura}] e o cartão aberto MANTÉM o botão, com o rótulo certo`,
    depois.cortaveis === inicial.cortaveis && depois.rotulos.join() === 'ver menos',
    JSON.stringify(depois));

  // Na SWOT o cartão é mais largo e pode não haver texto transbordando: o que
  // se prova ali é que a preferência atravessa a troca de tela, e que o que
  // houver de cortável chega aberto.
  await page.evaluate(() => App.mostrarSecao('swot'));
  await esperar(page, "!!document.querySelector('#secao-swot [data-alternar-texto]')", 15000);
  await new Promise((r) => setTimeout(r, 300));
  const swot = await estado('secao-swot');
  t(`[${largura}] a SWOT herda a preferência, sem clicar de novo`,
    swot.pressed === 'true' && swot.abertos === swot.cortaveis,
    `${swot.abertos}/${swot.cortaveis}`);

  await page.click('#secao-swot [data-alternar-texto]');
  await new Promise((r) => setTimeout(r, 250));
  const fechado = await estado('secao-swot');
  t(`[${largura}] e desligar corta tudo de volta`,
    fechado.abertos === 0 && fechado.pressed === 'false', JSON.stringify(fechado));

  // Devolve ao padrão: a preferência é do navegador e atravessaria as provas
  // seguintes, que contam cartões e medem rolagem com a tela mais alta.
  await limpar();
}

/**
 * A orientação "O que considerar" depois que o INTERRUPTOR saiu (pedido do
 * cliente, 2026-11-14: "remova essa parte da orientação de como preencher os
 * campos abaixo").
 *
 * Até então havia um botão na barra que abria a orientação de TODOS os tópicos
 * de uma vez e guardava a escolha no `localStorage`. Ele saiu das quatro telas;
 * o ⓘ de cada título ficou. O que esta prova defende:
 *
 * - o botão NÃO existe em nenhuma das quatro telas. É medido com o
 *   "Texto completo", que mora na mesma barra, como testemunha: sem ele, a prova
 *   passaria também se a barra nem tivesse sido desenhada ainda;
 * - o ⓘ de cada título continua abrindo e fechando só o PRÓPRIO tópico;
 * - e a preferência antiga, que ficou gravada no navegador de quem a tinha
 *   ligada, NÃO abre mais nada. É o caso que ninguém veria numa tela limpa: sem
 *   o botão, quem tivesse a chave em '1' ficaria com todos os painéis abertos a
 *   cada desenho da seção, e sem como fechá-los de uma vez.
 */
async function provasOrientacoes(page, largura) {
  const CHAVE = 'pe_orientacoes_abertas';
  const guardar = (valor) => page.evaluate(([k, v]) => {
    try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sem armazenamento */ }
  }, [CHAVE, valor]);

  // ── O botão saiu das quatro telas ───────────────────────────────────────────
  await guardar(null);
  for (const secao of ['pestel', 'porter', 'swot', 'cenario']) {
    await page.evaluate((s) => App.mostrarSecao(s), secao);
    await esperar(page, `!!document.querySelector('#secao-${secao} [data-alternar-texto]')`, 15000);
    const barra = await page.evaluate((s) => {
      const el = document.getElementById(`secao-${s}`);
      return {
        testemunha: !!el.querySelector('[data-alternar-texto]'),
        interruptor: !!el.querySelector('[data-alternar-orientacoes]'),
        rotulo: [...el.querySelectorAll('button')].some((b) => /O que considerar$/.test(b.textContent.trim())),
      };
    }, secao);
    t(`[${largura}] ${secao}: a barra não tem mais o interruptor "O que considerar"`,
      barra.testemunha && !barra.interruptor && !barra.rotulo, JSON.stringify(barra));
  }

  // Espera a seção PARAR de se repintar antes de interagir. Não é zelo: as
  // seções não são destruídas ao navegar, então REVISITAR uma deixa o DOM velho
  // na tela — o `esperar` passa na hora — e a recarga assíncrona o substitui uns
  // 40 ms depois. Um clique nessa janela abre o painel no elemento que vai
  // morrer, e a prova acusava "não abre" quando o que falhou foi a sincronia.
  // Aqui a prova visita o PESTEL duas vezes (no laço acima e logo abaixo), então
  // o caso é o normal, não o raro. O teto de 4 s evita esperar para sempre por
  // uma seção que nunca sossega.
  const assentar = (secao) => page.evaluate((s) => new Promise((resolve) => {
    const el = document.getElementById(s);
    let fim = setTimeout(resolve, 500);
    const teto = setTimeout(resolve, 4000);
    const obs = new MutationObserver(() => { clearTimeout(fim); fim = setTimeout(resolve, 500); });
    obs.observe(el, { childList: true, subtree: true });
    // Limpa o observador quando o prazo vence, qualquer que tenha sido o motivo.
    setTimeout(() => { obs.disconnect(); clearTimeout(teto); }, 4100);
  }), secao);

  // ── O ⓘ de cada título continua, e abre só o próprio tópico ─────────────────
  await page.evaluate(() => App.mostrarSecao('pestel'));
  await esperar(page, "!!document.querySelector('#secao-pestel [data-orientacao]')", 15000);
  await assentar('secao-pestel');
  const estado = (secao) => page.evaluate((s) => {
    const el = document.getElementById(s);
    return {
      icones: el.querySelectorAll('[data-orientacao]').length,
      paineis: el.querySelectorAll('[data-orientacao-alvo]').length,
      visiveis: el.querySelectorAll('[data-orientacao-alvo]:not(.d-none)').length,
      expandidos: el.querySelectorAll('[data-orientacao][aria-expanded="true"]').length,
    };
  }, secao);

  const inicial = await estado('secao-pestel');
  t(`[${largura}] o PESTEL mantém um ⓘ por tópico, com as orientações fechadas`,
    inicial.paineis > 1 && inicial.icones === inicial.paineis && inicial.visiveis === 0
      && inicial.expandidos === 0, JSON.stringify(inicial));

  // `click()` por código, e não `page.click`: o que se prova é a LIGAÇÃO do
  // clique ao painel, e a geometria do ponteiro sob o cabeçalho que gruda no
  // topo é outra prova — e a que mais oscila nesta bateria.
  await page.evaluate(() => document.querySelector('#secao-pestel [data-orientacao]').click());
  await new Promise((r) => setTimeout(r, 200));
  const um = await estado('secao-pestel');
  t(`[${largura}] clicar no ⓘ abre a orientação daquele tópico, e só dele`,
    um.visiveis === 1 && um.expandidos === 1, JSON.stringify(um));

  await page.evaluate(() => document.querySelector('#secao-pestel [data-orientacao]').click());
  await new Promise((r) => setTimeout(r, 200));
  const zero = await estado('secao-pestel');
  t(`[${largura}] e clicar de novo fecha`,
    zero.visiveis === 0 && zero.expandidos === 0, JSON.stringify(zero));

  // ── A preferência antiga NÃO volta a mandar ─────────────────────────────────
  // Quem a deixou ligada tem '1' gravado. Se alguma leitura sobrevivesse, todo
  // desenho da seção abriria os painéis e não haveria botão para fechá-los.
  //
  // RECARREGA a página, e não basta gravar a chave: o código antigo lia o
  // `localStorage` UMA vez e guardava o valor em memória, então gravar com a
  // página já aberta não mudava nada — e esta prova passava contra o código
  // antigo, que é exatamente o que ela existe para acusar. Foi o que se viu ao
  // rodá-la com o `diagnostico.js` original. O cenário real é abrir o sistema
  // com a chave já gravada, e só um recarregamento o reproduz.
  //
  // E DEVOLVE o ano da análise que herdou. Recarregar zera `Diag.anoSelecionado`,
  // que é memória da página e não do navegador — e é onde `noAnoDaCarga` põe as
  // provas que precisam de conteúdo na tela. Sem restaurá-lo, a prova seguinte
  // (a GUT, que corre no ano da carga) abria vazia, a página não rolava e o
  // cabeçalho "nunca grudava": a bateria ficava vermelha a duas provas daqui,
  // acusando o que não tinha defeito. Guarda o que havia, e não presume qual era.
  const anoHerdado = await page.evaluate(() => Diag.anoSelecionado ?? null);
  await guardar('1');
  await page.reload();
  await esperar(page, "typeof App !== 'undefined' && !!App.sessao && !!App.secaoAtiva", 20000);
  await page.evaluate((ano) => { Diag.anoSelecionado = ano; }, anoHerdado);
  await page.evaluate(() => App.mostrarSecao('pestel'));
  await esperar(page, "!!document.querySelector('#secao-pestel [data-orientacao]')", 15000);
  await assentar('secao-pestel');
  const antigoPestel = await estado('secao-pestel');
  t(`[${largura}] preferência antiga ligada no navegador: o PESTEL segue com tudo fechado`,
    antigoPestel.paineis > 1 && antigoPestel.visiveis === 0 && antigoPestel.expandidos === 0,
    JSON.stringify(antigoPestel));

  await page.evaluate(() => App.mostrarSecao('swot'));
  await esperar(page, "!!document.querySelector('#secao-swot [data-orientacao]')", 15000);
  await assentar('secao-swot');
  const antigoSwot = await estado('secao-swot');
  t(`[${largura}] e a SWOT também, sem herdar a preferência antiga`,
    antigoSwot.paineis > 1 && antigoSwot.visiveis === 0 && antigoSwot.expandidos === 0,
    JSON.stringify(antigoSwot));

  // Devolve ao padrão: a chave é do navegador e atravessaria as provas seguintes,
  // que contam cartões e medem rolagem com a tela mais alta.
  await guardar(null);
}

async function provasBuscaAnalise(page, largura) {
  const semAcento = (s) => s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[̀-ͯ]/g, '');

  // As SEIS telas do diagnóstico. São QUATRO renderizadores diferentes —
  // `etapaFatores` (PESTEL, Porter), `SecaoSwot`, `SecaoCenario`, `SecaoGut` e
  // `SecaoCruzamentos` —, e é por isso que a prova percorre todas: acertar um e
  // esquecer o outro é o defeito natural aqui, e já aconteceu uma vez.
  // A GUT usa `.cabecalho-gut` no lugar de `.cabecalho-analise`; as duas
  // carregam `data-cabecalho-analise`, que é o que de fato gruda no topo.
  for (const [secao, nome] of [['swot', 'SWOT'], ['pestel', 'PESTEL'], ['porter', 'Porter'],
    ['cenario', 'Análise de Cenário'], ['gut', 'Matriz GUT'], ['cruzamentos', 'Cruzamentos']]) {
    await page.evaluate((s) => App.mostrarSecao(s), secao);
    const tem = await esperar(page, `!!document.querySelector('#secao-${secao} [data-busca-analise]')`, 15000);
    t(`[${largura}] ${nome} tem a pesquisa no cabeçalho fixo`,
      tem && await page.evaluate((s) =>
        !!document.querySelector(`#secao-${s} [data-cabecalho-analise] [data-busca-analise]`), secao));
  }

  // A Matriz GUT desenha o MESMO registro duas vezes — cartões no celular e
  // linhas no computador, com o mesmo `data-card-fator`. Duas provas que só ela
  // pode dar: o contador conta REGISTROS (senão diria "12 de 48" onde há 24
  // fatores) e a busca não varre as NOTAS (senão "5" casaria com G, U, T e
  // score, e o usuário veria um filtro que não sabe explicar).
  await page.evaluate(() => App.mostrarSecao('gut'));
  if (await esperar(page, "!!document.querySelector('#secao-gut [data-busca-analise]')", 15000)) {
    const gut = await page.evaluate(() => {
      const raiz = document.querySelector('#secao-gut');
      const nos = [...raiz.querySelectorAll('[data-card-fator]')];
      const c = raiz.querySelector('[data-busca-analise]');
      c.value = '5';
      c.dispatchEvent(new Event('input', { bubbles: true }));
      const vis = [...raiz.querySelectorAll('[data-card-fator]:not(.d-none)')];
      const comCinco = vis.filter((x) => {
        const p = x.querySelector('[data-busca-texto], .texto-fator');
        return (p ? p.textContent : '').includes('5');
      });
      const aviso = raiz.querySelector('[data-busca-resultado]')?.textContent.trim() || '';
      c.value = '';
      c.dispatchEvent(new Event('input', { bubbles: true }));
      return {
        nos: nos.length,
        registros: new Set(nos.map((x) => x.dataset.cardFator)).size,
        visiveis: vis.length,
        comCinco: comCinco.length,
        aviso,
      };
    });
    if (gut.registros) {
      t(`[${largura}] GUT: o contador conta registros, não nós repetidos`,
        !/\d+ de \d+/.test(gut.aviso) || Number(gut.aviso.split(' de ')[1]) === gut.registros,
        `${gut.nos} nós · ${gut.registros} registros · aviso "${gut.aviso}"`);
      t(`[${largura}] GUT: buscar "5" não casa por nota nem score`,
        gut.visiveis === gut.comCinco,
        `${gut.visiveis} visíveis, ${gut.comCinco} com "5" na descrição`);
    }
  }

  // O resto é medido na SWOT, que é a de renderizador próprio
  await page.evaluate(() => App.mostrarSecao('swot'));
  await esperar(page, "!!document.querySelector('#secao-swot [data-busca-analise]')", 15000);
  // O campo de busca já existe na pintura ANTERIOR da SWOT (a seção não é
  // destruída ao navegar): esperar só por ele media a tela velha, às vezes
  // antes de a repintura no ano da carga trazer os cartões — "nenhum cartão"
  // de vez em quando, sem defeito nenhum.
  await esperar(page, "document.querySelectorAll('#secao-swot [data-card-fator]').length > 0", 15000);
  const digitar = async (q) => {
    await page.evaluate((termo) => {
      const c = document.querySelector('#secao-swot [data-busca-analise]');
      c.value = termo;
      c.dispatchEvent(new Event('input', { bubbles: true }));
    }, q);
    await new Promise((r) => setTimeout(r, 120));
    return page.evaluate(() => ({
      total: document.querySelectorAll('#secao-swot [data-card-fator]').length,
      visiveis: document.querySelectorAll('#secao-swot [data-card-fator]:not(.d-none)').length,
      aviso: document.querySelector('#secao-swot [data-busca-resultado]')?.textContent.trim() || '',
      contadores: [...document.querySelectorAll('#secao-swot .contador-cards')].map((c) => c.textContent.trim()),
      textos: [...document.querySelectorAll('#secao-swot [data-card-fator]:not(.d-none) .texto-fator')]
        .map((x) => x.textContent.trim()),
    }));
  };

  // A lista precisa PARAR de mudar antes de virar base de comparação. A seção
  // repinta sozinha (troca de ano, carga que chega) e, medindo cedo, a base
  // saía com os cartões de um ano e a busca rodava sobre os de outro — "0 de
  // 10" ao procurar um termo que estava ali, e "24/10" ao limpar. Duas
  // leituras iguais seguidas bastam para dizer que a repintura acabou.
  let base = await digitar('');
  for (let i = 0; i < 20; i++) {
    const outra = await digitar('');
    if (outra.total === base.total && outra.total > 0) { base = outra; break; }
    base = outra;
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!base.total) { t(`[${largura}] SWOT tem fatores para pesquisar`, false, 'nenhum cartão'); return; }

  // Os termos saem dos PRÓPRIOS cartões, não de palavras fixas: com termo
  // escolhido à mão, ou a prova quebra quando alguém revisa o conteúdo da
  // carga, ou — pior — cai numa palavra que casa com tudo (buscar "a" achava
  // 24 de 24) e seguiria verde com o filtro quebrado.
  const palavras = base.textos.join(' ').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 7);
  const raro = palavras.find((w) =>
    base.textos.filter((x) => semAcento(x).includes(semAcento(w))).length < base.total);

  if (!raro) {
    t(`[${largura}] havia termo capaz de separar os cartões da SWOT`, false, 'nenhum encontrado');
  } else {
    const achou = await digitar(raro);
    t(`[${largura}] a pesquisa filtra os cartões da SWOT`,
      achou.visiveis > 0 && achou.visiveis < base.total,
      `"${raro}" → ${achou.visiveis} de ${base.total}`);
    const intrusos = achou.textos.filter((x) => !semAcento(x).includes(semAcento(raro)));
    t(`[${largura}] todo cartão que sobra contém mesmo o termo`, intrusos.length === 0,
      intrusos.length ? intrusos[0].slice(0, 60) : `${achou.textos.length} conferidos`);
    t(`[${largura}] o contador do quadrante vira visíveis/total`,
      achou.contadores.some((c) => c.includes('/')), JSON.stringify(achou.contadores));
  }

  // Acento: uma palavra ACENTUADA dos próprios cartões tem de ser achada
  // digitada sem acento. Em português, exigir o acento é não ter busca.
  const acentuada = palavras.find((w) => semAcento(w) !== w.toLocaleLowerCase('pt-BR'));
  if (acentuada) {
    const comAc = await digitar(acentuada);
    const semAc = await digitar(semAcento(acentuada));
    const alta = await digitar(acentuada.toLocaleUpperCase('pt-BR'));
    t(`[${largura}] a pesquisa ignora acento`,
      comAc.visiveis === semAc.visiveis && comAc.visiveis > 0,
      `"${acentuada}"=${comAc.visiveis} · sem acento=${semAc.visiveis}`);
    t(`[${largura}] a pesquisa ignora maiúsculas`,
      alta.visiveis === comAc.visiveis && alta.visiveis > 0, `${alta.visiveis}`);
  }

  const nada = await digitar('zzzznaoexisteisso');
  t(`[${largura}] termo sem resultado avisa, em vez de esvaziar calado`,
    // "nada encontrado", e não "nenhum fator": o mesmo aviso serve aos
    // Cruzamentos, onde o item é um par, não um fator
    nada.visiveis === 0 && /nada encontrado/i.test(nada.aviso), nada.aviso);
  t(`[${largura}] e cada quadrante vazio diz por quê`,
    await page.evaluate(() => [...document.querySelectorAll('#secao-swot [data-busca-vazio]')]
      .filter((v) => !v.classList.contains('d-none')).length > 0));

  const limpo = await digitar('');
  t(`[${largura}] limpar devolve todos os cartões`, limpo.visiveis === base.total,
    `${limpo.visiveis}/${base.total}`);
  t(`[${largura}] e os contadores voltam ao número puro`,
    limpo.contadores.every((c) => !c.includes('/')), JSON.stringify(limpo.contadores));
  t(`[${largura}] a SWOT com a pesquisa não rola a página na horizontal`,
    await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1));

  // Isolamento entre análises
  await page.evaluate(() => App.mostrarSecao('porter'));
  await esperar(page, "!!document.querySelector('#secao-porter [data-busca-analise]')", 15000);
  await page.evaluate(() => {
    const c = document.querySelector('#secao-porter [data-busca-analise]');
    c.value = 'zzzznaoexisteisso';
    c.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.evaluate(() => App.mostrarSecao('swot'));
  await esperar(page, "!!document.querySelector('#secao-swot [data-busca-analise]')", 15000);
  t(`[${largura}] a pesquisa do Porter não vaza para a SWOT`,
    await page.evaluate(() =>
      document.querySelector('#secao-swot [data-busca-analise]').value === ''
      && document.querySelectorAll('#secao-swot [data-card-fator]:not(.d-none)').length > 0));
}

async function provasGut(page) {
  // Corre no ano da carga (ver `noAnoDaCarga`): a GUT lista a SWOT do ano da
  // análise, e a fila que gruda e rola só existe onde há conteúdo.
  await page.evaluate(() => App.mostrarSecao('gut'));
  await esperar(page, `!!document.querySelector('#secao-gut tbody tr [data-avaliar]')`, 15000);
  await esperar(page, "!document.getElementById('secao-gut').classList.contains('d-none')", 15000);

  await page.evaluate(() => window.scrollTo(0, 900));
  await new Promise((r) => setTimeout(r, 400));
  const fixo = await page.evaluate(() => {
    const topo = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--topo-app'), 10);
    const cab = document.querySelector('#secao-gut .cabecalho-gut');
    const th = document.querySelector('#secao-gut .tabela-gut thead th');
    if (!cab || !th) return null;
    return { cab: Math.round(cab.getBoundingClientRect().top),
      th: Math.round(th.getBoundingClientRect().top), topo };
  });
  t('[desktop] Cabeçalho da GUT gruda abaixo da topbar ao rolar',
    !!fixo && fixo.cab === fixo.topo, JSON.stringify(fixo));
  t('[desktop] Cabeçalho da tabela gruda abaixo do título, sem cobri-lo',
    !!fixo && fixo.th > fixo.cab, JSON.stringify(fixo));

  await page.evaluate(() => window.scrollTo(0, 0));
  // A letra da coluna Prioridade sai da faixa do score: confere linha a linha
  // contra os mesmos cortes da legenda (<27, 27–63, ≥64). Linha sem avaliação
  // não tem letra nenhuma — cor ali afirmaria uma prioridade que ninguém deu.
  const faixas = await page.evaluate(() => [...document.querySelectorAll('#secao-gut tbody tr')]
    .map((tr) => {
      const td = [...tr.querySelectorAll('td')];
      const score = parseInt(td[6]?.textContent.trim(), 10);
      return { score: Number.isNaN(score) ? null : score,
        letra: tr.querySelector('.selo-faixa')?.textContent.trim() || null };
    }));
  const esperada = (s) => (s === null ? '—' : s >= 64 ? 'G' : s >= 27 ? 'M' : 'P');
  const erradas = faixas.filter((f) => f.letra !== esperada(f.score));
  t('[desktop] Coluna Prioridade traz a letra da faixa do score',
    faixas.length > 0 && erradas.length === 0, JSON.stringify(erradas.slice(0, 3)));

  await page.click('#secao-gut tbody tr:first-child [data-avaliar]');
  const abriu = await esperar(page, "!!document.getElementById('campo-gravidade')", 8000);
  t('[desktop] Modal da GUT abre com as notas', abriu);
  if (!abriu) return;
  t('[desktop] Avaliação da GUT não pergunta esforço',
    !(await page.evaluate(() => !!document.getElementById('campo-esforco'))));
  await new Promise((r) => setTimeout(r, 400));
  // O aviso "mais campos abaixo ↓" saiu do sistema (pedido do cliente,
  // 2026-10-01). A prova vira do avesso: ela media o aparecimento e agora
  // prende a AUSÊNCIA — o elemento foi removido do `shell.php` junto com a
  // regra de CSS e o `ligarAvisoRolagem`, e um deles voltando sozinho traria
  // a pílula de volta por cima do formulário.
  const dobra = await page.evaluate(() => {
    const c = document.querySelector('.modal-body');
    return {
      sobra: c.scrollHeight - c.clientHeight > 8,
      aviso: !!document.getElementById('modal-mais'),
      pilula: !!document.querySelector('.aviso-rolagem'),
      // O corpo continua rolando: tirar o aviso não podia tirar a rolagem.
      rola: getComputedStyle(c).overflowY === 'auto',
    };
  });
  t('[desktop] o aviso "mais campos abaixo" não existe mais',
    dobra.aviso === false && dobra.pilula === false, JSON.stringify(dobra));
  t('[desktop] e o corpo do modal continua rolando', dobra.rola, JSON.stringify(dobra));
  // Fecha pelo helper da casa, e não por Esc: desde 2026-11-03 o Esc num
  // formulário com algo escrito PERGUNTA em vez de fechar (pedido do cliente),
  // e a prova seguinte encontraria a janela ainda de pé tapando a tela.
  await fecharModal(page);
}

/**
 * O formulário da AÇÃO: a ordem dos campos, a caixa da repetição e os dois
 * campos de texto compactos.
 *
 * O que esta prova guarda, e que quebra em silêncio:
 *
 * - **A repetição é que decide qual prazo existe.** Sem repetição vale o
 *   período digitado; com repetição, a grade de dias. Os dois na tela ao mesmo
 *   tempo faziam o usuário preencher um "fim previsto" que a primeira
 *   conclusão descartava — e nenhum dos dois é conferência de olho: um
 *   `visivelSe` que pare de casar deixa os dois visíveis, ou nenhum.
 * - **"Na mesma caixa" e "na mesma linha" são medidas.** A caixa é um retângulo
 *   com bordas, e o campo que escapa dela continua plausível na tela.
 * - **As duas grades aceitam VÁRIOS dias.** É a regra nova; um `select` de
 *   volta no lugar das fichas passaria despercebido numa leitura.
 * - **O campo de texto nasce compacto.** A altura é calculada em JS a partir de
 *   uma disputa de especificidade no CSS (o `:has()` da regra genérica vence o
 *   `[data-max-linhas]` sozinho) — já quebrou uma vez, e o defeito era o campo
 *   nascer com o dobro do tamanho, o que ninguém chama de erro.
 * - **O campo de dinheiro recusa o que não é número.** `type=number` deixava
 *   passar `e`, `+` e `-` e depois devolvia vazio.
 */
/**
 * A pesquisa do plano de ação achando as ações de uma PESSOA.
 *
 * São dois caminhos, e a prova guarda o que distingue um do outro — porque os
 * dois continuam plausíveis quando um deles quebra:
 *
 * - a **palavra** é o caminho largo: casa com o texto da ação, com os títulos
 *   acima dela e também com o nome e o **e-mail** de quem responde. O e-mail é
 *   o que não está escrito na tela: sem o `data-quem` no cartão ele deixa de
 *   ser encontrado, e a busca por e-mail passa a devolver nada — silenciosa,
 *   porque "não achou" é uma resposta que parece legítima;
 * - o **responsável** é o caminho exato: casa SÓ contra quem responde. É esta
 *   prova que segura a diferença: "ana" ali não pode trazer "toda semana"
 *   junto. Se alguém "simplificar" fazendo os dois campos compartilharem o
 *   mesmo casamento, a tela continua funcionando e a precisão some.
 *
 * E o «Sem usuário», que é escolha e não busca por pedaço: ele acha a ação
 * órfã — a de quem saiu do cadastro sem que ninguém assumisse — e NÃO pode
 * trazer junto ação que tem dono.
 */
async function provasFiltroResponsavel(page) {
  // Nenhuma prova pode depender da limpeza da anterior: um modal que tenha
  // ficado aberto captura TODO clique da página seguinte (o `.modal-body`
  // intercepta o ponteiro), e o vermelho aparece aqui, longe de onde nasceu.
  // Fecha pela API do Bootstrap, não por Escape — Escape depende de foco, e o
  // foco é justamente o que um modal órfão já perdeu.
  await page.evaluate(() => {
    document.querySelectorAll('.modal.show').forEach((m) => {
      window.bootstrap?.Modal.getInstance(m)?.hide();
    });
  });
  await esperar(page, "!document.querySelector('.modal.show')", 4000);

  const ids = await page.evaluate(async () => {
    const ana = await App.api('/api/usuarios', { nome: 'Ana Prova Filtro',
      email: 'ana.filtro@teste.local', senha: 'trocar123', perfil: 'CONTROLADORIA', negocios: [] });
    const sai = await App.api('/api/usuarios', { nome: 'Carlos Prova Filtro',
      email: 'carlos.filtro@teste.local', senha: 'trocar123', perfil: 'CONTROLADORIA', negocios: [] });
    const p = await App.api('/api/projetos', { planejamento_id: 1, titulo: 'Projeto filtro pessoa',
      ano: 2027, responsavel: 'QA', descricao: 'x' });
    const i = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: p.id,
      titulo: 'Frente filtro pessoa' });
    const base = { planejamento_id: 1, projeto_id: p.id, iniciativa_id: i.id, como: 'x',
      prioridade: 'MEDIA', status: 'NAO_INICIADO', progresso: 0, recorrencia: 'NENHUMA',
      data_inicio: '2027-01-01', data_fim: '2027-12-31' };
    await App.api('/api/desdobramentos', { ...base, o_que: 'Revisar contratos', quem: 'Ana Prova Filtro' });
    // A armadilha do caminho largo: "ana" está dentro de "semana", e esta ação
    // é de OUTRA pessoa. O filtro de responsável não pode trazê-la.
    await App.api('/api/desdobramentos', { ...base, o_que: 'Reuniao toda semana', quem: 'Administrador' });
    await App.api('/api/desdobramentos', { ...base, o_que: 'Acao que ficou orfa', quem: 'Carlos Prova Filtro' });
    // Nome digitado que não é usuário: parece ter dono na tela, e não é cobrada de ninguém.
    const dig = await App.api('/api/desdobramentos', { ...base, o_que: 'Acao de nome digitado', quem: 'Equipe Sem Cadastro' });
    // Ação órfã só nasce de um jeito: o dono sai e ninguém assume.
    await App.api(`/api/usuarios/${sai.id}/excluir`, { sem_responsavel: true });
    return { ana: ana.id, projeto: p.id, digitada: dig.id };
  });

  await page.evaluate(() => App.mostrarSecao('projetos'));
  await esperar(page, "!document.getElementById('secao-projetos').classList.contains('d-none')", 15000);
  await esperar(page, "document.querySelectorAll('#secao-projetos [data-card-acao]').length >= 3", 10000);

  const visiveis = () => page.evaluate(() =>
    [...document.querySelectorAll('#secao-projetos [data-card-acao]')]
      .filter((c) => !c.classList.contains('d-none'))
      .map((c) => c.querySelector('.fw-bold')?.textContent.trim()).sort());

  /**
   * Escreve num dos campos e SÓ VOLTA quando o estado da seção acompanhou.
   *
   * O estado (`filtroTexto`/`filtroResponsavel`) é a fonte da verdade e
   * sobrevive às repinturas — um `carregar()` que termine no meio do teste
   * redesenha o cabeçalho e reescreve os inputs a partir dele. Sem esta espera,
   * a tecla digitada era desfeita por uma repintura tardia e a prova lia o
   * resultado do filtro ANTERIOR: verde pelo motivo errado num caso, vermelho
   * sem defeito nenhum no outro.
   */
  const definir = async (campo, valor) => {
    const sel = `#secao-projetos [data-filtro-${campo === 'filtroTexto' ? 'texto' : 'responsavel'}]`;
    for (let tentativa = 0; tentativa < 4; tentativa += 1) {
      if (valor === '') {
        // `fill(sel, '')` é NO-OP num campo que já tem texto: o Chromium não
        // apaga a seleção quando o texto inserido é vazio, e a prova seguia com
        // o filtro anterior de pé — verde pelo motivo errado num caso, vermelho
        // sem defeito nenhum no outro. Limpar pelo teclado é o que o usuário
        // faz, e é o único caminho que dispara o `input` de verdade.
        await page.click(sel);
        await page.keyboard.press('ControlOrMeta+A');
        await page.keyboard.press('Backspace');
      } else {
        await page.fill(sel, valor);
      }
      const ok = await esperar(page,
        `SecaoProjetos.${campo} === ${JSON.stringify(valor)}`, 1500);
      if (ok) return true;
    }
    return false;
  };
  const porPalavra = async (q) => {
    await definir('filtroResponsavel', '');
    await definir('filtroTexto', q);
    await new Promise((r) => setTimeout(r, 250));
    return visiveis();
  };
  const porResp = async (q) => {
    await definir('filtroTexto', '');
    await definir('filtroResponsavel', q);
    await new Promise((r) => setTimeout(r, 250));
    return visiveis();
  };

  const lista = await page.evaluate(() =>
    [...document.querySelectorAll('#lista-responsaveis-acoes option')].map((o) => o.value));
  t('[desktop] «Sem usuário» é a PRIMEIRA opção da lista de responsáveis',
    lista[0] === 'Sem usuário', JSON.stringify(lista));
  t('[desktop] A lista traz quem tem ação no plano',
    lista.includes('Ana Prova Filtro'), JSON.stringify(lista));

  const porEmail = await porPalavra('ana.filtro@teste.local');
  t('[desktop] A palavra acha pelo E-MAIL do responsável',
    porEmail.length === 1 && porEmail[0] === 'Revisar contratos', JSON.stringify(porEmail));

  const respParcial = await porResp('ana');
  t('[desktop] O responsável casa por PARTE do nome, sem o nome inteiro',
    respParcial.length === 1 && respParcial[0] === 'Revisar contratos', JSON.stringify(respParcial));
  t('[desktop] E não traz a ação de outro só porque o texto contém "ana"',
    !respParcial.includes('Reuniao toda semana'), JSON.stringify(respParcial));

  const respEmail = await porResp('carlos.filtro@teste.local');
  t('[desktop] O responsável casa pelo e-mail — e o de quem SAIU não acha mais nada',
    respEmail.length === 0, JSON.stringify(respEmail));

  const orfas = await porResp('Sem usuário');
  t('[desktop] «Sem usuário» acha a ação órfã',
    orfas.includes('Acao que ficou orfa'), JSON.stringify(orfas));
  t('[desktop] «Sem usuário» acha também a de nome digitado que não é usuário (o critério do e-mail)',
    orfas.includes('Acao de nome digitado'), JSON.stringify(orfas));
  t('[desktop] «Sem usuário» não traz ação que tem dono',
    !orfas.includes('Revisar contratos') && !orfas.includes('Reuniao toda semana'),
    JSON.stringify(orfas));

  await definir('filtroResponsavel', '');
  await definir('filtroTexto', '');
  await new Promise((r) => setTimeout(r, 250));
  const todas = await visiveis();
  t('[desktop] Limpar os filtros devolve as quatro ações', todas.length === 4, JSON.stringify(todas));

  // O "Abrir ação" do e-mail (2026-12-23): de outro negócio, outra tela e projeto recolhido, chega na ação realçada.
  const antes = await page.evaluate(() => ({ neg: document.getElementById('sel-negocio').value,
    outro: [...document.getElementById('sel-negocio').options].map((o) => o.value)
      .find((v) => v && v !== document.getElementById('sel-negocio').value) }));
  await page.evaluate((o) => { App.guardarLugar(App.LUGAR_NEGOCIO, o); App.guardarLugar(App.LUGAR_SECAO, 'painel'); }, antes.outro);
  await page.goto(`${BASE}/?acao=${ids.digitada}`);
  const chegou = await esperar(page, `document.querySelector('#secao-projetos [data-card-acao="${ids.digitada}"]')
    ?.classList.contains('card-destacado')`, 15000);
  await new Promise((r) => setTimeout(r, 900));
  const lugar = await page.evaluate((id) => {
    const c = document.querySelector(`#secao-projetos [data-card-acao="${id}"]`)?.getBoundingClientRect();
    return { url: location.pathname + location.search, neg: document.getElementById('sel-negocio').value,
      secao: App.secaoAtiva, naTela: !!c && c.height > 0 && c.top >= 0 && c.bottom <= innerHeight };
  }, ids.digitada);
  t('[desktop] «Abrir ação» do e-mail chega na ação, no negócio dela, e a realça',
    chegou && lugar.neg === antes.neg && lugar.secao === 'projetos' && lugar.naTela, JSON.stringify({ antes, lugar }));
  t('[desktop] e o endereço fica limpo: recarregar não volta à ação', lugar.url === '/', lugar.url);

  await page.evaluate(async (ids) => {
    await App.api(`/api/projetos/${ids.projeto}/excluir`, { planejamento_id: 1 });
    await App.api(`/api/usuarios/${ids.ana}/excluir`, { sem_responsavel: true }).catch(() => {});
  }, ids);
}

/**
 * Excluir um usuário: o formulário que PERGUNTA antes de apagar.
 *
 * O que esta prova segura não aparece em "a seção pinta", e cada item já é um
 * jeito conhecido de perder trabalho em silêncio:
 *
 * - **a contagem chega antes da escolha.** É ela que dá sentido à pergunta:
 *   sem "1 ação do plano" na tela, o formulário está pedindo uma assinatura em
 *   branco. Um `vinculos` que pare de contar deixa o modal plausível e vazio.
 * - **quem sai não aparece como destino de si mesmo**, e inativo também não —
 *   transferir para um inativo é o mesmo sumiço de "sem responsável", só que
 *   com um nome na tela dizendo que alguém está cuidando disso.
 * - **a decisão revela o que lhe pertence**: "deixar sem responsável" esconde a
 *   lista de quem assume. Um `visivelSe` que pare de casar deixa as duas
 *   perguntas na tela ao mesmo tempo, e aí não há resposta certa.
 * - **o botão do rodapé volta ao padrão no formulário SEGUINTE.** O
 *   `#modal-salvar` é o mesmo elemento em todos os modais: sem a reposição,
 *   um "Excluir usuário" vermelho fica no rodapé do cadastro de projeto pelo
 *   resto da sessão. É o defeito mais barato de introduzir e o mais difícil de
 *   enxergar, porque só aparece no modal de DEPOIS.
 */
async function provasExcluirUsuario(page) {
  const ids = await page.evaluate(async () => {
    const sai = await App.api('/api/usuarios', { nome: 'Zeca da Prova Visual',
      email: 'zeca.visual@teste.local', senha: 'trocar123', perfil: 'CONTROLADORIA', negocios: [] });
    const off = await App.api('/api/usuarios', { nome: 'Inativo da Prova Visual',
      email: 'off.visual@teste.local', senha: 'trocar123', perfil: 'CONTROLADORIA',
      ativo: false, negocios: [] });
    const p = await App.api('/api/projetos', { planejamento_id: 1, titulo: 'Projeto prova exclusão',
      ano: 2027, responsavel: 'QA', descricao: 'x' });
    const i = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: p.id,
      titulo: 'Frente prova exclusão' });
    await App.api('/api/desdobramentos', { planejamento_id: 1, projeto_id: p.id, iniciativa_id: i.id,
      o_que: 'Ação do Zeca visual', como: 'x', quem: 'Zeca da Prova Visual', prioridade: 'MEDIA',
      status: 'NAO_INICIADO', progresso: 0, recorrencia: 'NENHUMA',
      data_inicio: '2027-01-01', data_fim: '2027-12-31' });
    return { sai: sai.id, off: off.id, projeto: p.id };
  });

  await page.evaluate(() => App.mostrarSecao('cadastros'));
  await esperar(page, "!document.getElementById('secao-cadastros').classList.contains('d-none')", 15000);
  await page.click('[data-aba="usuarios"]');
  // O seletor é ESCOPADO à lista de usuários: as seções não são destruídas ao
  // navegar (só ganham `d-none`), e `[data-excluir]` também é o ✕ do cadastro de
  // negócios — sem o escopo, a prova casava com um botão escondido de outra aba
  // e ficava esperando por um clique que nunca acontece.
  const alvoBotao = `#lista-usuarios [data-excluir="${ids.sai}"]`;
  const temBotao = await esperar(page, `!!document.querySelector('${alvoBotao}')`, 8000);
  t('[desktop] Usuário excluível traz o ✕ no cartão', temBotao);
  if (temBotao) {
    await page.click(alvoBotao);
    const abriu = await esperar(page, "!!document.getElementById('campo-destino')", 8000);
    t('[desktop] O ✕ abre o formulário de exclusão', abriu);
    if (abriu) {
      await new Promise((r) => setTimeout(r, 400));
      const visto = await page.evaluate((ids) => ({
        conta: document.querySelector('.modal-body').textContent.includes('1 ação do plano'),
        temLista: !!document.getElementById('campo-transferir_para'),
        eleMesmo: !!document.querySelector(`#campo-transferir_para input[value="${ids.sai}"]`),
        inativo: !!document.querySelector(`#campo-transferir_para input[value="${ids.off}"]`),
        botao: document.getElementById('modal-salvar').textContent.trim(),
        perigo: document.getElementById('modal-salvar').classList.contains('btn-danger'),
      }), ids);
      t('[desktop] O formulário conta a carteira antes de perguntar', visto.conta, JSON.stringify(visto));
      t('[desktop] Transferir mostra a lista de quem assume', visto.temLista);
      t('[desktop] Quem está saindo não é destino de si mesmo', !visto.eleMesmo);
      t('[desktop] Usuário inativo não entra como destino', !visto.inativo);
      t('[desktop] O botão do rodapé diz que vai EXCLUIR, em vermelho',
        visto.botao === 'Excluir usuário' && visto.perigo, JSON.stringify(visto));

      await page.click('label[for="campo-destino-SEM_RESPONSAVEL"]');
      await new Promise((r) => setTimeout(r, 300));
      // ESCONDE, não remove: o `visivelSe` desliga a exibição e o elemento
      // continua no DOM. Afirmar a ausência dele reprovaria o comportamento
      // certo — o que importa é que ninguém consegue mais responder a pergunta
      // que deixou de valer.
      t('[desktop] "Sem responsável" esconde a lista de quem assume',
        await page.evaluate(() => {
          const el = document.getElementById('campo-transferir_para');
          return !el || el.offsetParent === null;
        }));
      // Pelo helper, não por Esc: o formulário está SUJO (a prova acabou de
      // escolher "Sem responsável") e o Esc agora pergunta em vez de fechar.
      await fecharModal(page);
    }
  }

  // O rodapé do formulário SEGUINTE: é aqui que a falta de reposição aparece.
  await page.evaluate(() => App.mostrarSecao('cadastros'));
  await page.click('[data-aba="usuarios"]');
  await esperar(page, "!!document.getElementById('btn-novo-usuario')", 8000);
  await page.click('#btn-novo-usuario');
  const abriuNovo = await esperar(page, "!!document.getElementById('campo-nome')", 8000);
  if (abriuNovo) {
    const rodape = await page.evaluate(() => {
      const b = document.getElementById('modal-salvar');
      return { texto: b.textContent.trim(), verde: b.classList.contains('btn-verde'),
        perigo: b.classList.contains('btn-danger') };
    });
    t('[desktop] O formulário seguinte volta a "Salvar", em verde',
      rodape.texto === 'Salvar' && rodape.verde && !rodape.perigo, JSON.stringify(rodape));
    await fecharModal(page);
  }

  await page.evaluate(async (ids) => {
    await App.api(`/api/projetos/${ids.projeto}/excluir`, { planejamento_id: 1 });
    for (const id of [ids.sai, ids.off]) {
      await App.api(`/api/usuarios/${id}/excluir`, { sem_responsavel: true }).catch(() => {});
    }
  }, ids);
}

/**
 * Os três modos de ver o plano (pedido do cliente, 2026-10-27).
 *
 * A prova guarda três coisas que quebram em silêncio: que o seletor existe e
 * troca de verdade; que a TABELA mostra as cinco perguntas do método em uso
 * (o quê, como, quem, quando, ganhos) e nenhuma a mais; e que a pesquisa vale
 * nela — a tabela e a lista decidem pelo MESMO critério (`acaoBate`), e sem
 * prova a segunda implementação divergiria na primeira correção.
 */
async function provasModosPlano(page, largura) {
  const l = `[${largura}]`;
  // A escolha de Cascata criada pela prova do vínculo, para a limpeza do fim
  // alcançá-la: ela nasce lá dentro, e o `let` aqui é o que a deixa viva até o
  // fim da função.
  let vincEscolha = null;
  // Rodada que morre no meio deixa os projetos dela para trás, e a PRÓXIMA
  // encontra dois de cada: a pesquisa acha duas "Ação gama", o grupo aparece
  // duplicado e meia dúzia de provas fica vermelha falando de um defeito que
  // não existe. Já aconteceu — por isso a limpeza vem ANTES de criar, e não
  // só no fim.
  await page.evaluate(async () => {
    const r = await App.api('/api/projetos?planejamento_id=1', null, 'GET');
    const lista = (r && (r.projetos || r.dados || r)) || [];
    for (const p of lista) {
      if (/^Projeto modos( vizinho)?$/.test(p.titulo || '')) {
        await App.api(`/api/projetos/${p.id}/excluir`, { planejamento_id: 1 });
      }
    }
  });
  const prj = await page.evaluate(async () => {
    const p = await App.api('/api/projetos', {
      planejamento_id: 1, titulo: 'Projeto modos', ano: 2027, responsavel: 'QA', descricao: '',
    });
    const a = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: p.id, titulo: 'Frente modos A' });
    const b = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: p.id, titulo: 'Frente modos B' });
    const nova = (ini, o_que, quem, quanto, como = 'Como de prova') => App.api('/api/desdobramentos', {
      planejamento_id: 1, projeto_id: p.id, iniciativa_id: ini, o_que, como,
      quem, quem_usuario_id: 1, prioridade: 'MEDIA', status: 'EM_ANDAMENTO', progresso: 40, quanto,
      recorrencia: 'NENHUMA', data_inicio: '2027-01-01', data_fim: '2027-12-31',
    });
    await nova(a.id, 'Ação alfa dos modos', 'QA dos modos', 1500.5);
    await nova(a.id, 'Ação beta dos modos', 'QA dos modos', null);
    // O "como" comprido é o que a prova da QUEBRA DE TEXTO mede: com texto
    // curto, ligar e desligar a quebra não muda altura nenhuma e a prova
    // passaria com o interruptor desligado.
    await nova(b.id, 'Ação gama dos modos', 'QA dos modos', null,
      'Premissa comprida de propósito, para a célula do «Como» não caber numa linha só: '
      + 'gerir por margem de contribuição, rastrear perdas por lote e revisar a '
      + 'precificação semanalmente com a equipe inteira.');
    return p.id;
  });
  // Um SEGUNDO projeto, só para o filtro por projeto ter o que esconder: com
  // um projeto só, "mostrar apenas este" e "mostrar todos" dão a mesma tela, e
  // a prova passaria com o filtro desligado.
  const prj2 = await page.evaluate(async () => {
    const p = await App.api('/api/projetos', {
      planejamento_id: 1, titulo: 'Projeto modos vizinho', ano: 2027, responsavel: 'QA', descricao: '',
    });
    const f = await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: p.id, titulo: 'Frente do vizinho' });
    await App.api('/api/desdobramentos', {
      planejamento_id: 1, projeto_id: p.id, iniciativa_id: f.id, o_que: 'Ação do projeto vizinho',
      como: 'Como de prova', quem: 'QA dos modos', quem_usuario_id: 1, prioridade: 'MEDIA',
      status: 'EM_ANDAMENTO', progresso: 10, quanto: null, recorrencia: 'NENHUMA',
      data_inicio: '2027-01-01', data_fim: '2027-12-31',
    });
    return p.id;
  });
  await page.evaluate(() => App.mostrarSecao('projetos'));
  await esperar(page, `!!document.querySelector('[data-projeto="${prj}"]')`, 15000);

  const temSeletor = await esperar(page, "!!document.querySelector('[data-modo=\"TABELA\"]')", 8000);
  t(`${l} o seletor oferece os três modos`, temSeletor
    && (await page.evaluate(() => [...document.querySelectorAll('[data-modo]')].map((b) => b.dataset.modo)
      .join(','))) === 'LISTA,TABELA,QUADRO');
  // A lista é o padrão de quem nunca escolheu: é a leitura da reunião.
  t(`${l} a lista é o modo padrão`,
    await page.evaluate(() => document.querySelector('[data-modo="LISTA"]').getAttribute('aria-pressed') === 'true'));

  await page.click('[data-modo="TABELA"]');
  const pintou = await esperar(page, "!!document.querySelector('.tabela-5w2h')", 10000);
  t(`${l} a tabela pinta ao trocar de modo`, pintou);
  if (pintou) {
    const tab = await page.evaluate((id) => {
      const el = document.querySelector('.tabela-5w2h');
      const vis = (sel) => [...el.querySelectorAll(sel)].filter((x) => !x.classList.contains('d-none'));
      return {
        colunas: [...el.querySelectorAll('thead th')].map((x) => x.textContent.trim()),
        linhas: vis(`tbody tr[data-card-acao]`).length,
        grupos: vis('tr.g-frente .nome-grupo').map((x) => x.textContent.trim()),
        cadeados: el.querySelectorAll('[data-cadeado^="desdobramento:"]').length,
        ganhos: [...el.querySelectorAll('tbody tr[data-card-acao]')]
          // Pelo NOME da célula, não pelo índice: no celular a tabela tem
          // uma coluna a menos (a situação sobe para dentro do "o quê") e
          // `children[5]` passava a ler o "Progresso".
          .map((tr) => tr.querySelector('.col-ganhos').textContent.trim()),
        // Fora da TABELA: o grupo mora na barra de cima, não dentro dela.
        comNiveis: !!document.querySelector('#secao-projetos .niveis-visao'),
        ajustaveis: el.querySelectorAll('[data-progresso]').length,
        rolagemH: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        // Duas medidas, porque são duas regras diferentes: o total do grupo
        // COMEÇA onde a coluna começa (a mesma esquerda da barra da ação), e
        // os três níveis continuam na MESMA coluna — a última, sob
        // "Progresso". `esq` é onde o elemento começa; `coluna`, onde começa a
        // célula que o contém.
        geometria: (() => {
          const cel = (sel) => {
            const e = el.querySelector(sel);
            const td = e && e.closest('td');
            if (!td) return null;
            const a = e.getBoundingClientRect();
            const b = td.getBoundingClientRect();
            return {
              esq: Math.round(a.left),
              coluna: Math.round(b.left),
              largura: Math.round(b.width),
            };
          };
          return {
            proj: cel('tr.g-proj .pct-grupo'),
            frente: cel('tr.g-frente .pct-grupo'),
            barra: cel('tr.linha-5w2h .faixa-verde, tr.linha-5w2h .faixa-progresso'),
            acao: cel('tr.linha-5w2h .valor-progresso'),
          };
        })(),
      };
    }, prj);
    // CINCO perguntas, não sete: "Onde" e "Por quê" saíram do método em uso
    // nesta casa e não voltam por uma coluna.
    // A última coluna é a das AÇÕES (2026-11-02) e não leva rótulo de
    // propósito: escrever "Ações" ali colidiria com a AÇÃO do método, que é o
    // que as linhas são. A prova confere os rótulos e exige que a última
    // esteja vazia — rótulo aparecendo ali seria defeito.
    //
    // A coluna "Situação" não existe mais em NENHUMA largura (pedido do
    // cliente, 2026-11-03): o selo dela desceu para dentro do "Quando",
    // debaixo do prazo, junto com a prioridade. Daí sete colunas no
    // computador e no celular — a tabela deixou de ser montada de dois modos.
    const esperadas = 'O quê | Como | Quem | Quando | Ganhos | Progresso';
    // Duas colunas de RECUO abrem a tabela (pedido do cliente, 2026-11-09): o
    // degrau dos três níveis é estrutura, não `padding`. Elas não têm rótulo —
    // não são conteúdo —, e por isso a conta das colunas com nome começa
    // depois delas.
    const nRecuos = 2;
    const nColunas = 7 + nRecuos;
    const comNome = tab.colunas.slice(nRecuos);
    t(`${l} a tabela mostra as cinco perguntas do método`,
      comNome.slice(0, 6).join(' | ') === esperadas
      && tab.colunas.length === nColunas && comNome[6] === ''
      && tab.colunas.slice(0, nRecuos).every((c) => c === ''),
      JSON.stringify(tab.colunas));
    t(`${l} projeto e frente viram linhas de grupo`,
      tab.grupos.includes('Frente modos A') && tab.grupos.includes('Frente modos B'),
      JSON.stringify(tab.grupos));
    // O cadeado de edição concorrente acha o alvo por `closest`: sem o
    // marcador na linha, duas pessoas editariam a mesma ação sem aviso.
    t(`${l} a linha da tabela leva o marcador do cadeado`, tab.cadeados >= 3, `${tab.cadeados}`);
    // Dinheiro com os DOIS centavos, como no cartão: 1500,50 não é 1500,5.
    t(`${l} os ganhos saem com os dois centavos`,
      tab.ganhos.includes('R$ 1.500,50'), JSON.stringify(tab.ganhos));
    // Até 2026-11-09 os níveis existiam SÓ na lista, e esta prova media a
    // ausência deles aqui. O cliente pediu o mesmo recolhimento na tabela —
    // ela tem a mesma hierarquia projeto → frente → ação —, então agora a
    // prova mede a presença. Quem não os tem é o quadro, que agrupa por
    // situação; isso é medido na seção dele.
    t(`${l} a tabela também oferece os níveis de recolhimento`, tab.comNiveis);
    // O percentual se ajusta na própria tabela (pedido do cliente,
    // 2026-10-28): quem conduz a reunião por ela não deve trocar de modo para
    // mexer no número que a reunião mais mexe.
    t(`${l} o progresso é ajustável na tabela`, tab.ajustaveis >= 3, `${tab.ajustaveis}`);
    // Pedido do cliente, 2026-10-28: o percentual do projeto e o da frente
    // ficavam dentro da célula do título, que atravessa a tabela inteira —
    // cada nível com o número num ponto diferente da largura. Agora os três
    // dividem a coluna do "Progresso", e o TOTAL do grupo começa onde ela
    // começa, na mesma esquerda da barra da ação (posição escolhida pelo
    // cliente a partir de uma imagem, no mesmo dia; ver `pct-grupo` no CSS).
    // As duas provas MEDEM: uma margem, um `justify-content` ou um
    // `text-align` acrescentados ali deslocam o número sem quebrar nada no
    // código, e conferir que a classe está lá não pegaria isso.
    const geo = tab.geometria;
    t(`${l} o total de projeto e de frente começa no início da coluna do progresso`,
      geo.proj !== null && geo.frente !== null && geo.barra !== null
      && Math.abs(geo.proj.esq - geo.barra.esq) <= 1
      && Math.abs(geo.frente.esq - geo.barra.esq) <= 1,
      JSON.stringify(geo));
    t(`${l} os percentuais de projeto, frente e ação caem na mesma coluna`,
      geo.proj !== null && geo.frente !== null && geo.acao !== null
      && Math.abs(geo.proj.coluna - geo.acao.coluna) <= 1
      && Math.abs(geo.frente.coluna - geo.acao.coluna) <= 1
      && Math.abs(geo.proj.largura - geo.acao.largura) <= 1,
      JSON.stringify(geo));
    t(`${l} a tabela não rola na horizontal`, !tab.rolagemH);

    // ── A coluna de ações da tabela (pedido do cliente, 2026-11-02) ──────
    // Criar, editar e excluir nos TRÊS níveis sem trocar para a lista. O que
    // a prova fixa é que os botões carregam os marcadores DA LISTA: é isso
    // que faz a exclusão vir com a conta dos vínculos, o cadeado de edição
    // funcionar e a ação recorrente reagendar — tudo sem segunda
    // implementação. Um botão novo com `onclick` próprio passaria num teste
    // de "existe botão" e perderia as três coisas.
    const colAcoes = await page.evaluate((x) => {
      const marcas = (sel) => [...document.querySelectorAll(`${sel} .col-acoes-plano button`)]
        .map((b) => Object.keys(b.dataset).filter((k) => k !== 'proj').join(','));
      const proj = document.querySelector(`tr[data-grupo-proj="${x.prj}"]`);
      return {
        colunas: document.querySelectorAll('.tabela-5w2h thead th').length,
        celulasGrupo: proj ? proj.children.length : 0,
        celulasAcao: document.querySelector('.tabela-5w2h tr[data-card-acao]')?.children.length,
        projeto: marcas(`tr[data-grupo-proj="${x.prj}"]`),
        frente: marcas('tr.g-frente[data-grupo-frente]'),
        acao: marcas('tr[data-card-acao]'),
      };
    }, { prj });
    t(`${l} a tabela ganhou a coluna de ações`,
      colAcoes.colunas === nColunas && colAcoes.celulasAcao === nColunas
      // O grupo do projeto atravessa as duas colunas de recuo com o título,
      // então continua em três células: título, progresso e ações.
      && colAcoes.celulasGrupo === 3,
      JSON.stringify(colAcoes));
    t(`${l} o projeto tem criar frente, editar e excluir`,
      colAcoes.projeto.join('|') === 'novaIni|editarProj|excluirProj',
      JSON.stringify(colAcoes.projeto));
    t(`${l} a frente tem criar ação, editar e excluir`,
      colAcoes.frente.slice(0, 3).join('|') === 'novaAcao|editarIni|excluirIni',
      JSON.stringify(colAcoes.frente));
    t(`${l} a ação tem editar e excluir`,
      colAcoes.acao.slice(0, 2).join('|') === 'editarDesd|excluirDesd',
      JSON.stringify(colAcoes.acao));
    // E eles abrem mesmo o que prometem: uma amostra basta, porque o caminho
    // é o ouvinte da lista — se este abre, os outros abrem.
    await page.click(`tr[data-grupo-proj="${prj}"] .col-acoes-plano [data-nova-ini]`);
    const abriuNovaIni = await esperar(page, "!!document.querySelector('.modal.show')", 8000);
    t(`${l} o ＋ do projeto abre "Nova iniciativa"`,
      abriuNovaIni && (await page.evaluate(() =>
        document.querySelector('.modal.show .modal-title')?.textContent.trim())) === 'Nova iniciativa');
    t(`${l} e o formulário fecha, liberando a tabela`, await fecharModal(page));
    // ── Contraste dos botões (achado do cliente, 2026-11-02) ────────────
    // Na faixa verde-escura do projeto eles ficaram "quase sem visibilidade":
    // os `btn-outline-*` do Bootstrap são desenhados para fundo claro. A
    // prova MEDE a razão de contraste (WCAG) em vez de conferir uma cor —
    // cor escrita no CSS não diz como ela se comporta sobre cada faixa, e foi
    // medindo que se descobriu que a primeira correção, com um véu branco
    // atrás do glifo, PIOROU o contraste de 5,4:1 para 4,2:1.
    const contraste = await page.evaluate((x) => {
      const canal = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      const lum = ([r, g, b]) => 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
      const rgb = (s2) => (s2.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
      // O alfa só existe em `rgba(...)`, e é o QUARTO número.
      const alfa = (cor) => {
        const n = (cor.match(/[\d.]+/g) || []).map(Number);
        return cor.startsWith('rgba') && n.length >= 4 ? n[3] : 1;
      };
      const sobre = (frente, a, fundo) => frente.map((c, i) => c * a + fundo[i] * (1 - a));
      const razao = (a, b) => {
        const [l1, l2] = [lum(a), lum(b)].sort((p, q) => q - p);
        return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
      };
      // Em repouso, que é como a tabela é lida. Sem isto a medida pega o botão
      // que acabou de abrir um modal: o Bootstrap devolve o foco a ele, e
      // `:focus-visible` aplica as cores de HOVER — o botão fica preenchido e
      // a comparação deixa de ser a da tela parada.
      document.activeElement?.blur();
      const medir = (sel) => {
        const tr = document.querySelector(sel);
        if (!tr) return [];
        const fundo = rgb(getComputedStyle(tr.querySelector('td')).backgroundColor);
        return [...tr.querySelectorAll('.col-acoes-plano button')].map((b) => {
          const e = getComputedStyle(b);
          const fundoBotao = sobre(rgb(e.backgroundColor), alfa(e.backgroundColor), fundo);
          return {
            onde: `${tr.className.split(' ')[0]} ${b.textContent.trim()}`,
            // O glifo se lê contra o que está ATRÁS DELE (o preenchimento do
            // botão, quando há um); o traço delimita o botão contra a FAIXA.
            // Comparar o traço com o próprio preenchimento daria razão 1 num
            // botão cheio — borda e fundo da mesma cor, por desenho.
            texto: razao(sobre(rgb(e.color), alfa(e.color), fundoBotao), fundoBotao),
            borda: razao(sobre(rgb(e.borderTopColor), alfa(e.borderTopColor), fundo), fundo),
          };
        });
      };
      return [
        ...medir(`tr[data-grupo-proj="${x.prj}"]`),
        ...medir('tr.g-frente[data-grupo-frente]'),
        ...medir('tr[data-card-acao]'),
      ];
    }, { prj });
    // 4,5:1 é o mínimo do texto; 3:1, o do contorno de um controle (WCAG AA).
    const fracos = contraste.filter((c) => c.texto < 4.5 || c.borda < 3);
    t(`${l} os botões da coluna de ações têm contraste nos três níveis`,
      contraste.length >= 8 && fracos.length === 0,
      JSON.stringify(fracos.length ? fracos : contraste.slice(0, 3)));

    // ── Situação e prioridade embaixo da data (2026-11-03) ──────────────
    // A coluna "Situação" saiu e os dois selos desceram para dentro do
    // "Quando", debaixo do prazo. A prova MEDE o empilhamento (mesma coluna,
    // um abaixo do outro) porque é exatamente isso que um `display` perdido
    // desfaz sem quebrar nada no código: inline, os três voltam para a mesma
    // linha e a célula fica mais larga que a coluna que ela substituiu.
    //
    // E mede o `colspan` da linha de grupo junto: ele é ATRIBUTO, não
    // acompanha a CSS, e uma coluna a mais ali tira o "Progresso" do grupo do
    // alinhamento com o das ações — a régua desta tabela, que já custou dois
    // pedidos.
    //
    // A prioridade é lida com CONTRASTE: ela é letra miúda em maiúsculas, e a
    // cor da faixa do cartão (o dourado da marca, que serve a um bloco de
    // 4px) mede 3,10:1 no branco da linha. Por isso o mapa tem uma segunda
    // cor, só para texto — e por isso a prova a mede em vez de conferir que a
    // classe está lá.
    const empilhada = await page.evaluate((id) => {
      const linha = document.querySelector('.tabela-5w2h tr[data-card-acao]');
      const quando = linha.querySelector('.col-quando');
      const data = quando.querySelector('.num');
      const selo = quando.querySelector('.selos-quando .badge');
      const prio = quando.querySelector('.selos-quando .selo-prioridade');
      const grupo = document.querySelector(`tr[data-grupo-proj="${id}"]`);
      const caixa = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) }; };
      // Contraste do texto da prioridade contra o fundo REAL da linha (a
      // célula é transparente: o fundo vem da linha, e dela o do branco da
      // página).
      const nums = (c) => (c.match(/[\d.]+/g) || []).map(Number);
      const canal = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const lum = (c) => { const [r, g, b] = nums(c).slice(0, 3).map((v) => canal(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const opaco = (e) => {
        for (let n = e; n; n = n.parentElement) {
          const c = getComputedStyle(n).backgroundColor;
          const v = nums(c);
          if (v.length && (v.length < 4 || v[3] > 0.9)) return c;
        }
        return 'rgb(255, 255, 255)';
      };
      const razao = (a, b) => {
        const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
        return Number(((x + 0.05) / (y + 0.05)).toFixed(2));
      };
      const corPrio = prio ? getComputedStyle(prio).color : null;
      return {
        temColunaSituacao: [...document.querySelectorAll('.tabela-5w2h thead th')]
          .some((th) => th.textContent.trim() === 'Situação'),
        // Nenhum resto da montagem anterior: o selo não ficou também no "o quê".
        seloNoOque: !!linha.querySelector('.col-oque .badge'),
        seloTexto: selo ? selo.textContent.trim() : null,
        prioTexto: prio ? prio.textContent.trim() : null,
        // Empilhados: o selo começa na mesma esquerda da data (mesma coluna) e
        // a prioridade vem depois dele. "Depois" é ao lado OU embaixo: numa
        // coluna estreita o par quebra, e exigir que fique ao lado seria pedir
        // à prova uma largura que a tela não tem.
        mesmaColuna: selo && prio
          ? Math.abs(caixa(selo).x - caixa(data).x) <= 2
            && (caixa(prio).x > caixa(selo).x || caixa(prio).y > caixa(selo).y)
          : null,
        abaixoDaData: selo ? caixa(selo).y > caixa(data).y : null,
        contrastePrio: corPrio ? razao(corPrio, opaco(prio)) : null,
        progressoGrupo: Math.round(grupo.querySelector('.col-progresso').getBoundingClientRect().left),
        progressoAcao: Math.round(linha.querySelector('.col-progresso').getBoundingClientRect().left),
        colspan: grupo.children[0].getAttribute('colspan'),
      };
    }, prj);
    t(`${l} a situação e a prioridade ficam embaixo da data, e a coluna "Situação" sumiu`,
      !empilhada.temColunaSituacao && !empilhada.seloNoOque
      && /\S/.test(empilhada.seloTexto || '')
      && ['Alta', 'Média', 'Baixa'].includes(empilhada.prioTexto)
      && empilhada.mesmaColuna && empilhada.abaixoDaData,
      JSON.stringify(empilhada));
    t(`${l} a prioridade tem contraste de texto (4,5:1)`,
      empilhada.contrastePrio !== null && empilhada.contrastePrio >= 4.5,
      JSON.stringify(empilhada.contrastePrio));
    // Sete: as cinco colunas de conteúdo mais as DUAS de recuo, que o projeto
    // atravessa por ser o nível de cima (pedido do cliente, 2026-11-09). O que
    // a prova guarda de verdade é o alinhamento do "Progresso" — é a coluna
    // que se lê de cima a baixo na reunião.
    t(`${l} e o grupo cobre as colunas de conteúdo e as de recuo, com o "Progresso" alinhado`,
      empilhada.colspan === '7'
      && Math.abs(empilhada.progressoGrupo - empilhada.progressoAcao) <= 1,
      JSON.stringify(empilhada));

    // ── Quebrar o texto (pedido do cliente, 2026-11-02) ──────────────────
    // O "Como" é cortado com reticências porque a tabela existe para ser
    // densa; o interruptor devolve a frase inteira para quem precisa lê-la.
    // A prova MEDE a altura da linha: conferir a classe não diria se a célula
    // realmente deixou de cortar, que é a única coisa que importa aqui.
    // SEMPRE a mesma célula — a da ação com o «Como» comprido —, achada pelo
    // texto da linha e não pela maior largura: com a quebra ligada todas as
    // células do «Como» ficam do mesmo tamanho, e a escolha "a maior" caía
    // numa linha qualquer, de outro texto. Foi assim que a primeira versão
    // desta prova mediu a altura de uma linha curta e disse que a quebra não
    // crescia.
    const medirQuebra = () => page.evaluate(() => {
      const linha = [...document.querySelectorAll('.tabela-5w2h tr[data-card-acao]')]
        .find((tr) => /gama/.test(tr.querySelector('.col-oque')?.textContent || ''));
      const c = linha?.querySelector('td.corta');
      return {
        existe: !!document.querySelector('[data-quebra-texto]'),
        marcado: !!document.querySelector('[data-quebra-texto]')?.checked,
        quebrando: getComputedStyle(c).whiteSpace === 'normal',
        cortado: c.scrollWidth > c.clientWidth + 1,
        altura: Math.round(c.closest('tr').getBoundingClientRect().height),
        largura: Math.round(c.getBoundingClientRect().width),
        rolagemH: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    const semQuebra = await medirQuebra();
    t(`${l} a tabela oferece o interruptor de quebra, desligado`,
      semQuebra.existe && !semQuebra.marcado && !semQuebra.quebrando && semQuebra.cortado,
      JSON.stringify(semQuebra));
    await page.click('[data-quebra-texto]');
    await new Promise((r) => setTimeout(r, 250));
    const comQuebra = await medirQuebra();
    t(`${l} ligar a quebra mostra o texto inteiro e a linha cresce`,
      comQuebra.quebrando && !comQuebra.cortado && comQuebra.altura > semQuebra.altura,
      JSON.stringify({ semQuebra, comQuebra }));
    // Crescer para BAIXO, não para o lado — e também não MINGUAR: com a
    // quebra ligada a largura natural da coluna passa a ser a maior palavra,
    // e no celular a tabela espremia o «Como» até 47px (medido). O teto
    // impede o estouro; a mínima, a coluna-corredor.
    t(`${l} e a coluna não estoura nem mingua com a quebra`,
      !comQuebra.rolagemH
      && comQuebra.largura <= semQuebra.largura + 1
      && comQuebra.largura >= 150,
      JSON.stringify({ semQuebra, comQuebra }));
    // Desliga de novo: o interruptor é guardado no armazém da pessoa, e
    // deixá-lo ligado mudaria a tela das provas seguintes.
    await page.click('[data-quebra-texto]');
    await new Promise((r) => setTimeout(r, 250));
    const voltou = await medirQuebra();
    t(`${l} e desligar devolve o corte`, !voltou.quebrando && voltou.cortado,
      JSON.stringify(voltou));

    // A pesquisa vale na tabela, e o grupo sem acerto some junto
    await page.evaluate(() => {
      const c = document.querySelector('[data-filtro-texto]');
      c.value = 'gama';
      c.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await new Promise((r) => setTimeout(r, 300));
    const f = await page.evaluate(() => {
      const vis = (sel) => [...document.querySelectorAll(sel)].filter((x) => !x.classList.contains('d-none'));
      return {
        linhas: vis('.tabela-5w2h tbody tr[data-card-acao]')
          .map((x) => x.querySelector('.col-oque').textContent.trim().split('\n')[0]),
        frentes: vis('.tabela-5w2h tr.g-frente').map((x) => x.querySelector('.nome-grupo').textContent.trim()),
      };
    });
    t(`${l} a pesquisa filtra a tabela`, f.linhas.length === 1 && /gama/.test(f.linhas[0]),
      JSON.stringify(f.linhas));
    t(`${l} o grupo sem acerto some da tabela`,
      f.frentes.length === 1 && f.frentes[0] === 'Frente modos B', JSON.stringify(f.frentes));
    await page.evaluate(() => {
      const c = document.querySelector('[data-filtro-texto]');
      c.value = '';
      c.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // ── Editar a frente pela TABELA (pedido do cliente, 2026-10-28) ──────
    // Vincular a frente a um horizonte/eixo da Cascata só dava para fazer na
    // lista: quem conduzia a reunião pela tabela trocava de modo, achava a
    // frente de novo e voltava. O ✎ é o MESMO botão da lista
    // (`data-editar-ini` + `data-proj`), e é isso que a prova confere — um
    // botão próprio aqui abriria um segundo caminho para o mesmo modal, que é
    // como duas telas divergem na primeira correção.
    // A frente do projeto DESTA prova, nunca a primeira da tabela: o banco
    // local tem outros projetos, e a primeira linha de frente costuma ser de
    // um deles — a prova passaria ou falharia conforme o que mais existe.
    const frenteTab = await page.evaluate((id) => {
      const trs = [...document.querySelectorAll('.tabela-5w2h tr.g-frente[data-grupo-frente]')];
      const minha = trs.find((tr) => tr.querySelector(`[data-editar-ini][data-proj="${id}"]`));
      const b = minha?.querySelector('[data-editar-ini]');
      return {
        frentes: trs.length,
        comBotao: trs.filter((tr) => tr.querySelector('[data-editar-ini]')).length,
        ini: b ? b.dataset.editarIni : null,
        // O modal precisa do projeto para achar a frente: sem `data-proj` o
        // ouvinte da lista acha `undefined` e estoura ao abrir.
        proj: b ? b.dataset.proj : null,
        daLinha: minha?.dataset.grupoFrente || null,
        // Sem vínculo não há selo: ele é o retorno de ter vinculado.
        selos: document.querySelectorAll('.tabela-5w2h .cascata-frente').length,
      };
    }, prj);
    t(`${l} toda linha de frente traz o ✎ que a edita`,
      frenteTab.frentes >= 2 && frenteTab.comBotao === frenteTab.frentes,
      JSON.stringify(frenteTab));
    t(`${l} o ✎ da tabela é o mesmo botão da lista, com frente e projeto`,
      frenteTab.ini === frenteTab.daLinha && frenteTab.proj === String(prj),
      JSON.stringify(frenteTab));
    t(`${l} frente sem vínculo na Cascata não mostra selo`, frenteTab.selos === 0,
      `${frenteTab.selos}`);
    await page.click(`.tabela-5w2h tr.g-frente [data-editar-ini][data-proj="${prj}"]`);
    const abriuFrente = await esperar(page, "!!document.querySelector('.modal.show')", 8000);
    const campoCascata = await page.evaluate(() => {
      const m = document.querySelector('.modal.show');
      const sel = m?.querySelector('#campo-cascata_id');
      return {
        titulo: m?.querySelector('.modal-title')?.textContent.trim() || '',
        temCascata: !!sel,
        // A primeira opção é sempre "não vinculado": é como se DESFAZ o
        // vínculo, e sem ela a escolha seria uma porta de mão única.
        primeira: sel ? sel.options[0]?.textContent.trim() : null,
      };
    });
    t(`${l} o ✎ abre a frente com a escolha da Cascata`,
      abriuFrente && campoCascata.titulo === 'Editar iniciativa' && campoCascata.temCascata
      && /não vinculado/.test(campoCascata.primeira || ''),
      JSON.stringify(campoCascata));
    t(`${l} e o formulário da frente fecha`, await fecharModal(page));

    // ── Vincular e DESVINCULAR a frente (pedido do cliente, 2026-11-02) ──
    // A escolha da Cascata é criada numa combinação LIVRE de horizonte,
    // driver e eixo — nunca em cima de uma existente, porque gravar ali
    // EDITARIA uma decisão real do planejamento — e é apagada ao fim.
    const vinc = await page.evaluate(async (id) => {
      const c = await App.api('/api/cascata?planejamento_id=1', null, 'GET');
      const d = c.dados || c;
      const usadas = new Set((d.escolhas || [])
        .map((e) => `${e.horizonte_id}|${e.driver_id}|${e.eixo_id || 0}`));
      const combos = [];
      for (const h of d.horizontes || []) {
        for (const dr of d.drivers || []) {
          for (const e of [...(d.eixos || []), { id: null }]) {
            combos.push({ h: h.id, d: dr.id, e: e.id ?? null });
          }
        }
      }
      const livre = combos.find((k) => !usadas.has(`${k.h}|${k.d}|${k.e || 0}`));
      if (!livre) return { erro: 'sem combinação livre na Cascata' };
      const nova = await App.api('/api/cascata', {
        planejamento_id: 1, horizonte_id: livre.h, driver_id: livre.d, eixo_id: livre.e,
        escolha: 'Escolha de prova dos modos', renuncia: '', fatores: [],
      });
      const r = await App.api('/api/projetos?planejamento_id=1', null, 'GET');
      const lista = (r && (r.projetos || r.dados || r)) || [];
      const proj = lista.find((p) => Number(p.id) === id);
      // A SEGUNDA frente, de propósito: a `ordem` dela não é zero, e é isso
      // que faz a prova da ordem valer alguma coisa.
      const ini = (proj.iniciativas || [])[1];
      await App.api(`/api/iniciativas/${ini.id}`, {
        planejamento_id: 1, projeto_id: proj.id, titulo: ini.titulo,
        // A descrição entra AQUI para a prova do desvínculo ter o que
        // conferir: o × manda o corpo inteiro da frente, e um campo que
        // faltasse nele seria apagado em silêncio.
        descricao: 'Descrição da frente que não pode sumir ao desvincular.',
        ordem: ini.ordem,
        cascata_id: nova.id,
      });
      return {
        escolha: nova.id, ini: Number(ini.id), ordem: Number(ini.ordem),
        acoes: (ini.acoes || []).length,
      };
    }, prj);
    t(`${l} a prova conseguiu criar uma escolha de Cascata`, !vinc.erro && !!vinc.escolha,
      JSON.stringify(vinc));
    vincEscolha = vinc.escolha || null;
    if (!vinc.erro) {
      await page.evaluate(() => SecaoProjetos.carregar());
      await esperar(page, `!!document.querySelector('tr[data-grupo-frente="${vinc.ini}"] .cascata-frente')`, 10000);
      const comSelo = await page.evaluate((f) => {
        const s = document.querySelector(`tr[data-grupo-frente="${f}"] .cascata-frente`);
        return { texto: s?.textContent.trim() || null, titulo: s?.title || '',
          temX: !!s?.querySelector('[data-desvincular-ini]') };
      }, vinc.ini);
      // O selo mostra a COORDENADA (horizonte · driver · eixo), não a frase:
      // é o que a pessoa foi ligar, e é o que cabe numa linha de tabela.
      t(`${l} a frente vinculada mostra a coordenada da Cascata`,
        /·/.test(comSelo.texto || '') && !/Escolha de prova/.test(comSelo.texto || '')
        && /Escolha de prova/.test(comSelo.titulo), JSON.stringify(comSelo));
      t(`${l} e o selo traz o × que desvincula`, comSelo.temX, JSON.stringify(comSelo));
      await page.click(`tr[data-grupo-frente="${vinc.ini}"] [data-desvincular-ini]`);
      await new Promise((r) => setTimeout(r, 1500));
      await esperar(page, "!!document.querySelector('.tabela-5w2h')", 10000);
      const semSelo = await page.evaluate(async (v) => {
        const tr = document.querySelector(`tr[data-grupo-frente="${v.ini}"]`);
        const r = await App.api('/api/projetos?planejamento_id=1', null, 'GET');
        const lista = (r && (r.projetos || r.dados || r)) || [];
        const ini = lista.flatMap((p) => p.iniciativas || []).find((i) => Number(i.id) === v.ini);
        return {
          selo: !!tr?.querySelector('.cascata-frente'),
          cascata: ini ? ini.cascata_id : 'frente sumiu',
          ordem: ini ? Number(ini.ordem) : null,
          titulo: ini ? ini.titulo : null,
          descricao: ini ? (ini.descricao || '') : null,
          acoes: ini ? (ini.acoes || []).length : null,
        };
      }, vinc);
      t(`${l} o × desvincula a frente da Cascata`,
        semSelo.selo === false && semSelo.cascata === null, JSON.stringify(semSelo));
      // `ordem` ausente no corpo vira 0 no UPDATE e reordenaria as frentes do
      // projeto sem ninguém pedir — por isso o × manda o resto da frente.
      t(`${l} e desvincular não mexe no título nem na ordem da frente`,
        semSelo.ordem === vinc.ordem && semSelo.titulo === 'Frente modos B',
        JSON.stringify({ ...semSelo, esperado: vinc.ordem }));
      // NADA do que foi lançado pode sumir junto com o vínculo: a descrição
      // viaja no corpo do × (um campo esquecido ali apagaria o texto em
      // silêncio) e as ações da frente não são tocadas por ele.
      t(`${l} e não apaga a descrição nem as ações da frente`,
        semSelo.descricao === 'Descrição da frente que não pode sumir ao desvincular.'
        && semSelo.acoes === vinc.acoes && semSelo.acoes > 0,
        JSON.stringify({ ...semSelo, acoesAntes: vinc.acoes }));
    }

    // O duplo clique passa a abrir os TRÊS níveis da tabela, não só a ação.
    await page.dblclick(`.tabela-5w2h tr.g-frente[data-grupo-frente="${frenteTab.daLinha}"] .nome-grupo`);
    const abriuPorGesto = await esperar(page, "!!document.querySelector('.modal.show')", 8000);
    t(`${l} o duplo clique na linha da frente abre a frente`,
      abriuPorGesto
      && (await page.evaluate(() => document.querySelector('.modal.show .modal-title')?.textContent.trim()))
        === 'Editar iniciativa');
    await fecharModal(page);
  }

  // ── O degrau dos três níveis (pedido do cliente, 2026-11-09) ─────────
  // Projeto, frente e ação têm de começar em colunas DIFERENTES, cada uma mais
  // à direita que a de cima. O degrau já tinha sumido calado uma vez: a regra
  // da ação caía no mesmo `td:first-child` da frente e SUBSTITUÍA o recuo em
  // vez de somar, então os dois títulos nasciam no mesmo pixel e a tabela
  // mostrava dois níveis onde há três. Nada quebra quando isso acontece — só a
  // leitura, que é a razão de a tabela existir.
  if (pintou) {
    const degrau = await page.evaluate(() => {
      // Onde o TEXTO começa: borda esquerda da célula + filete + recuo.
      const inicio = (sel) => {
        const td = document.querySelector(sel);
        if (!td) return null;
        const e = getComputedStyle(td);
        return Math.round(td.getBoundingClientRect().left
          + parseFloat(e.borderLeftWidth) + parseFloat(e.paddingLeft));
      };
      const filete = (sel) => {
        const td = document.querySelector(sel);
        return td ? parseFloat(getComputedStyle(td).borderLeftWidth) : null;
      };
      return {
        projeto: inicio('.tabela-5w2h tr.g-proj > td:first-child'),
        frente: inicio('.tabela-5w2h tr.g-frente > td.col-recuo + td'),
        acao: inicio('.tabela-5w2h tr.linha-5w2h > td.col-oque'),
        fileteFrente: filete('.tabela-5w2h tr.g-frente > td.col-recuo + td'),
        fileteAcao: filete('.tabela-5w2h tr.linha-5w2h > td.col-oque'),
        // O recuo é de COLUNA: a frente deixa uma célula vazia antes do
        // título, a ação deixa duas. Contado DENTRO de uma linha — contar na
        // tabela inteira somaria uma célula por frente e diria qualquer coisa.
        // Com `padding` no texto, estas contas dariam zero e o degrau seria só
        // um número de CSS.
        recuoFrente: document.querySelector('.tabela-5w2h tr.g-frente')
          ?.querySelectorAll('td.col-recuo').length,
        recuoAcao: document.querySelector('.tabela-5w2h tr.linha-5w2h')
          ?.querySelectorAll('td.col-recuo').length,
      };
    });
    t(`${l} a frente começa à direita do projeto, e a ação à direita da frente`,
      degrau.projeto !== null && degrau.frente > degrau.projeto
      && degrau.acao > degrau.frente, JSON.stringify(degrau));
    // O filete colorido continua: a posição diz a profundidade, a cor diz de
    // quem a linha é. Com recuo e sem filete, três degraus pequenos numa tela
    // densa voltam a parecer uma lista plana.
    t(`${l} e cada nível mantém o seu filete à esquerda`,
      degrau.fileteFrente >= 3 && degrau.fileteAcao >= 3, JSON.stringify(degrau));
    // O pedido foi explícito: "a endentação não deve ser aplicada ao texto e
    // sim na coluna referente". Medir só a posição deixaria passar uma volta
    // ao `padding`, que desloca o texto e come a largura da frase.
    t(`${l} e o degrau é de COLUNA: uma célula de recuo na frente, duas na ação`,
      degrau.recuoFrente === 1 && degrau.recuoAcao === 2, JSON.stringify(degrau));
  }

  // ── "Mostrar até" na TABELA (pedido do cliente, 2026-11-09) ──────────
  // Os mesmos três níveis da lista, e pelo MESMO estado. O que quebra calado
  // aqui é a pesquisa: na tabela, recolher é esconder linha, e se a linha
  // escondida saísse do HTML a pesquisa não a acharia — a pessoa procuraria
  // uma ação que está ali e leria "Nenhuma ação encontrada".
  if (pintou) {
    const contar = () => page.evaluate(() => {
      const vis = (s) => [...document.querySelectorAll(`.tabela-5w2h tbody ${s}`)]
        .filter((tr) => tr.getClientRects().length > 0).length;
      return {
        proj: vis('tr.g-proj'), frente: vis('tr.g-frente'), acao: vis('tr.linha-5w2h'),
        nivel: document.querySelector('#secao-projetos [data-nivel][aria-pressed="true"]')?.dataset.nivel || '',
        botoes: document.querySelectorAll('#secao-projetos [data-nivel]').length,
      };
    });
    const nivelar = async (n) => {
      await page.evaluate((x) => document.querySelector(`#secao-projetos [data-nivel="${x}"]`).click(), n);
      await esperar(page, "!!document.querySelector('.tabela-5w2h')", 10000);
      await new Promise((r) => setTimeout(r, 500));
      return contar();
    };

    const aberta = await contar();
    t(`${l} a tabela oferece os três níveis de "Mostrar até"`,
      aberta.botoes === 3, String(aberta.botoes));

    const emFrentes = await nivelar('FRENTES');
    t(`${l} "Frentes" recolhe as ações da tabela e mantém projetos e frentes`,
      emFrentes.acao === 0 && emFrentes.frente > 0 && emFrentes.proj > 0
      && emFrentes.nivel === 'FRENTES', JSON.stringify(emFrentes));

    const emProjetos = await nivelar('PROJETOS');
    t(`${l} "Projetos" recolhe também as frentes`,
      emProjetos.acao === 0 && emProjetos.frente === 0 && emProjetos.proj > 0
      && emProjetos.nivel === 'PROJETOS', JSON.stringify(emProjetos));

    // A armadilha: procurar tem de achar o que está recolhido.
    await page.evaluate(() => {
      const c = document.querySelector('[data-filtro-texto]');
      c.value = 'alfa dos modos';
      c.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await new Promise((r) => setTimeout(r, 700));
    const procurando = await contar();
    const avisoVazio = await page.evaluate(() =>
      !document.querySelector('[data-filtro-vazio]').classList.contains('d-none'));
    t(`${l} a pesquisa acha a ação dentro do projeto recolhido`,
      procurando.acao > 0 && avisoVazio === false,
      `${JSON.stringify(procurando)} vazio=${avisoVazio}`);

    await page.evaluate(() => {
      const c = document.querySelector('[data-filtro-texto]');
      c.value = '';
      c.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await new Promise((r) => setTimeout(r, 700));
    const limpa = await contar();
    t(`${l} e limpar a pesquisa devolve o recolhimento`,
      limpa.acao === 0 && limpa.frente === 0 && limpa.proj > 0, JSON.stringify(limpa));

    // Clicar no projeto abre as frentes DELE; clicar na frente abre as ações DELA
    // (pedido do cliente, 2026-11-26). Recolhido em "Projetos", o primeiro projeto.
    const clicar = async (sel) => {
      await page.evaluate((x) => document.querySelector(x).click(), sel);
      await esperar(page, "!!document.querySelector('.tabela-5w2h')", 10000);
      await new Promise((r) => setTimeout(r, 500));
      return contar();
    };
    const abriuProj = await clicar('.tabela-5w2h tr.g-proj [data-alterna-proj]');
    t(`${l} clicar num projeto recolhido abre as frentes dele, com as ações ainda fechadas`,
      abriuProj.frente > 0 && abriuProj.acao === 0, JSON.stringify(abriuProj));
    const iniSel = '.tabela-5w2h tr.g-frente:not(.linha-recolhida) [data-alterna-ini]';
    const temFrente = await page.evaluate((x) => !!document.querySelector(x), iniSel);
    if (temFrente) {
      const abriuIni = await clicar(iniSel);
      t(`${l} clicar na frente abre só as ações dela`, abriuIni.acao > 0, JSON.stringify(abriuIni));
      const fechouIni = await clicar(iniSel);
      t(`${l} e clicar de novo recolhe`, fechouIni.acao === 0, JSON.stringify(fechouIni));
    }
    const fechouProj = await clicar('.tabela-5w2h tr.g-proj [data-alterna-proj]');
    t(`${l} clicar no projeto aberto recolhe as frentes dele`,
      fechouProj.frente === 0 && fechouProj.nivel === 'PROJETOS', JSON.stringify(fechouProj));
    const fonte = await page.evaluate(() => ({
      proj: parseFloat(getComputedStyle(document.querySelector('.tabela-5w2h tr.g-proj > td:not(.col-recuo)')).fontSize),
      base: parseFloat(getComputedStyle(document.querySelector('.tabela-5w2h')).fontSize),
    }));
    t(`${l} fonte grande para o projetor: projeto ≥ 18 px, tabela ≥ 16 px`, fonte.proj >= 18 && fonte.base >= 16, JSON.stringify(fonte));

    // O estado é UM só: recolher na tabela e ir para a lista mostra a lista
    // recolhida igual. Dois estados fariam o mesmo plano estar aberto num modo
    // e fechado no outro — e troca-se de modo para ver o mesmo de outro jeito.
    await page.evaluate(() => SecaoProjetos.trocarModo('LISTA'));
    await esperar(page, "!!document.querySelector('#secao-projetos [data-projeto]')", 10000);
    await new Promise((r) => setTimeout(r, 500));
    const naLista = await page.evaluate(() => ({
      nivel: document.querySelector('#secao-projetos [data-nivel][aria-pressed="true"]')?.dataset.nivel || '',
      frentesAbertas: [...document.querySelectorAll('#secao-projetos .iniciativas-projeto')]
        .filter((d) => d.getClientRects().length > 0).length,
    }));
    t(`${l} o recolhimento é o MESMO nos dois modos`,
      naLista.nivel === 'PROJETOS' && naLista.frentesAbertas === 0, JSON.stringify(naLista));

    // Devolve tudo ao aberto: o estado mora na seção e sobreviveria às provas
    // seguintes, que leem a lista contando cartões à vista.
    await page.evaluate(() => SecaoProjetos.trocarModo('TABELA'));
    await esperar(page, "!!document.querySelector('.tabela-5w2h')", 10000);
    const voltou = await nivelar('ACOES');
    t(`${l} "Ações" devolve a tabela inteira`,
      voltou.acao > 0 && voltou.frente > 0 && voltou.proj > 0 && voltou.nivel === 'ACOES',
      JSON.stringify(voltou));
  }

  // ── O quadro por situação ────────────────────────────────────────────
  await page.evaluate(() => SecaoProjetos.trocarModo('QUADRO'));
  const quadroPintou = await esperar(page, "!!document.querySelector('.quadro-situacao')", 10000);
  t(`${l} o quadro pinta ao trocar de modo`, quadroPintou);
  // No quadro não há "Mostrar até": lá o agrupamento é por SITUAÇÃO, e
  // "recolher até frentes" não quer dizer nada. Deixar os botões ali seria um
  // controle que não muda a tela — o jeito mais rápido de ensinar que ele não
  // funciona.
  t(`${l} o quadro não oferece "Mostrar até"`,
    (await page.evaluate(() => document.querySelectorAll('#secao-projetos [data-nivel]').length)) === 0);
  if (quadroPintou) {
    const q = await page.evaluate(() => {
      const cols = [...document.querySelectorAll('.coluna-quadro')];
      return {
        ordem: cols.map((c) => c.dataset.coluna),
        aceitam: cols.filter((c) => c.hasAttribute('data-aceita-ficha')).map((c) => c.dataset.coluna),
        recusam: cols.filter((c) => !c.hasAttribute('data-aceita-ficha')).map((c) => c.dataset.coluna),
        temDica: cols.filter((c) => c.querySelector('.dica-automatica')).map((c) => c.dataset.coluna),
        cadeados: document.querySelectorAll('.ficha-quadro[data-cadeado^="desdobramento:"]').length,
        porPonteiro: document.querySelectorAll('.ficha-quadro[data-arrastavel-quadro]').length,
        comDraggable: document.querySelectorAll('.ficha-quadro[draggable]').length,
        etiquetas: [...document.querySelectorAll('.etiqueta-quadro')].map((x) => x.textContent.trim()),
      };
    });
    // A ordem começa no atraso, que é o que se procura, e termina no
    // concluído, que já não se discute.
    t(`${l} o quadro começa no atraso e termina no concluído`,
      q.ordem[0] === 'ATRASADO' && q.ordem[q.ordem.length - 1] === 'CONCLUIDO', JSON.stringify(q.ordem));
    // ESTA é a prova que importa: "No prazo" e "Atrasada" saem da data-limite
    // (`Consolidacao::sincronizarAtrasos` reescreve as duas a cada leitura).
    // Se elas aceitarem a ficha, a mudança é desfeita no carregamento
    // seguinte, sem aviso nenhum — o pior defeito que esta tela pode ter.
    t(`${l} as colunas automáticas não recebem ficha`,
      q.recusam.includes('ATRASADO') && q.recusam.includes('NAO_INICIADO')
      && !q.aceitam.includes('ATRASADO') && !q.aceitam.includes('NAO_INICIADO'),
      JSON.stringify(q));
    t(`${l} e dizem por quê`, q.temDica.includes('ATRASADO') && q.temDica.includes('NAO_INICIADO'),
      JSON.stringify(q.temDica));
    t(`${l} a ficha leva o marcador do cadeado`, q.cadeados >= 3, `${q.cadeados}`);
    // O arraste é de PONTEIRO, não a API de arrastar do HTML — que não existe
    // no toque. Um `draggable` de volta aqui mataria o arraste no celular sem
    // quebrar nada no computador, e ninguém notaria até alguém reclamar.
    t(`${l} a ficha arrasta por ponteiro, não pela API do HTML`,
      q.porPonteiro >= 3 && q.comDraggable === 0,
      JSON.stringify({ porPonteiro: q.porPonteiro, comDraggable: q.comDraggable }));
    // A ficha perde a estrutura da lista, e por isso carrega a etiqueta: sem
    // ela, "Revisar contrato" não diz de qual projeto é.
    t(`${l} a ficha diz de que projeto e frente ela é`,
      q.etiquetas.every((x) => x.includes('›')) && q.etiquetas.some((x) => /Projeto modos/.test(x)),
      JSON.stringify(q.etiquetas.slice(0, 2)));

    // ── O filtro por projeto (pedido do cliente, 2026-10-28) ─────────────
    // Ele nasceu olhando o QUADRO, e é aqui que ele mais vale: a ficha é
    // solta, agrupada por situação, e não há cabeçalho de projeto para guiar
    // o olho. A palavra não resolvia — ela casa com o título do projeto, mas
    // também com o texto de qualquer ação que cite a mesma palavra.
    const temFiltroProj = await page.evaluate(() => !!document.querySelector('[data-filtro-projetos]'));
    t(`${l} o plano de ação oferece o filtro por projeto`, temFiltroProj);
    if (temFiltroProj) {
      const visiveis = () => page.evaluate(() => [...document.querySelectorAll('.ficha-quadro')]
        .filter((f) => !f.classList.contains('d-none')).map((f) => Number(f.dataset.proj)));
      const rotulo = () => page.evaluate(() =>
        document.querySelector('[data-filtro-projetos]').textContent.trim());
      // Marcar pelo evento, e não pelo clique: o menu do Bootstrap pode estar
      // fechado, e o que se prova aqui é o filtro, não a animação dele.
      const marcar = async (id) => {
        await page.evaluate((x) => {
          const c = document.querySelector(`[data-filtro-projeto="${x}"]`);
          c.checked = !c.checked;
          c.dispatchEvent(new Event('change', { bubbles: true }));
        }, id);
        await new Promise((r) => setTimeout(r, 250));
      };
      const antes = (await visiveis()).length;
      await marcar(prj);
      const soUm = await visiveis();
      t(`${l} escolher um projeto deixa só as fichas dele`,
        soUm.length > 0 && soUm.every((x) => x === prj) && soUm.length < antes,
        JSON.stringify({ antes, depois: soUm.length }));
      // O botão diz QUAL, não "1 projeto": com um só escolhido, a contagem
      // obrigaria a abrir o menu de novo para lembrar qual é.
      t(`${l} com um projeto, o botão mostra o nome dele`,
        (await rotulo()) === 'Projeto modos', await rotulo());
      await marcar(prj2);
      const dois = await visiveis();
      t(`${l} escolher dois projetos mostra os dois`,
        new Set(dois).size === 2 && dois.includes(prj) && dois.includes(prj2),
        JSON.stringify(dois));
      t(`${l} com dois, o botão conta em vez de nomear`, (await rotulo()) === '2 projetos',
        await rotulo());
      // A escolha é da PESSOA, não do modo: ela atravessa a troca, como o
      // modo atravessa o recarregamento.
      await page.evaluate(() => SecaoProjetos.trocarModo('TABELA'));
      await esperar(page, "!!document.querySelector('.tabela-5w2h')", 10000);
      await new Promise((r) => setTimeout(r, 300));
      const gruposVis = await page.evaluate(() =>
        [...document.querySelectorAll('.tabela-5w2h tr.g-proj')]
          .filter((x) => !x.classList.contains('d-none')).length);
      t(`${l} o filtro por projeto atravessa a troca de modo`, gruposVis === 2, `${gruposVis}`);
      await page.evaluate(() => SecaoProjetos.trocarModo('QUADRO'));
      await esperar(page, "!!document.querySelector('.quadro-situacao')", 10000);
      await page.evaluate(() => document.querySelector('[data-limpar-projetos]').click());
      await new Promise((r) => setTimeout(r, 250));
      const limpo = await visiveis();
      t(`${l} "mostrar todos" devolve o quadro inteiro`, limpo.length === antes,
        `${antes} → ${limpo.length}`);
      t(`${l} e o botão volta a dizer "Todos os projetos"`,
        (await rotulo()) === 'Todos os projetos', await rotulo());
    }

    // O arraste é de PONTEIRO (não a API de arrastar do HTML, que não existe
    // no toque), e por isso a prova usa o mouse de verdade do Playwright: ele
    // gera `pointerdown/move/up` como um dedo ou um mouse real geram. Mover em
    // DOIS passos não é zelo — o primeiro passa do limiar de 8px que separa o
    // toque do arraste, e sem ele o gesto nunca começa.
    const arrastar = async (de, para) => {
      const origem = await page.$(`.coluna-quadro[data-coluna="${de}"] .ficha-quadro`);
      const alvo = await page.$(`.coluna-quadro[data-coluna="${para}"]`);
      if (!origem || !alvo) return false;
      const a = await origem.boundingBox();
      const b = await alvo.boundingBox();
      if (!a || !b) return false;
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 + 20);
      await page.mouse.move(b.x + b.width / 2, b.y + 60);
      await page.mouse.up();
      return true;
    };
    const contar = (col) => page.evaluate((c) =>
      document.querySelectorAll(`.coluna-quadro[data-coluna="${c}"] .ficha-quadro`).length, col);

    if (largura === 'desktop') {
      // Só no computador as duas colunas cabem na tela ao mesmo tempo. No
      // celular a de destino está FORA dela, e um arraste direto miraria uma
      // coordenada que não existe — o que a largura estreita exige é a
      // rolagem automática, provada logo abaixo.
      await arrastar('EM_ANDAMENTO', 'PAUSADO');
      await new Promise((r) => setTimeout(r, 1500));
      t(`${l} arrastar entre colunas manuais troca a situação`,
        (await contar('PAUSADO')) > 0, `pausada: ${await contar('PAUSADO')}`);

      const antesAuto = await contar('ATRASADO');
      await arrastar('PAUSADO', 'ATRASADO');
      await new Promise((r) => setTimeout(r, 1200));
      t(`${l} soltar numa coluna automática não grava nada`,
        (await contar('ATRASADO')) === antesAuto,
        `${antesAuto} → ${await contar('ATRASADO')}`);
    } else {
      // No celular o quadro rola na horizontal, e sem a rolagem automática da
      // borda só daria para soltar a ficha na coluna vizinha: o atraso nunca
      // alcançaria o concluído, que está do outro lado. Esta é a prova de que
      // segurar a ficha junto da borda traz o resto do quadro.
      // A coluna de origem é a SEGUNDA, e no celular só a primeira cabe na
      // tela: sem trazê-la à vista, o ponteiro miraria uma coordenada fora da
      // janela e o arraste nem começaria.
      // O `scrollIntoView` às vezes não pega de primeira — a tabela acabou de
      // ser trocada pelo quadro e o layout ainda está assentando. Insistir é
      // de propósito: sem a coluna à vista o arraste mira fora da janela e a
      // prova vermelha falaria da PREPARAÇÃO, não do que ela mede.
      let partida = 0;
      for (let tentativa = 0; tentativa < 10; tentativa += 1) {
        /* eslint-disable no-await-in-loop */
        partida = await page.evaluate(() => {
          const q = document.querySelector('.quadro-situacao');
          const c = document.querySelector('.coluna-quadro[data-coluna="EM_ANDAMENTO"]');
          if (Math.round(q.scrollLeft) === 0) q.scrollLeft = c.offsetLeft - q.offsetLeft;
          return Math.round(q.scrollLeft);
        });
        if (partida > 0) break;
        await new Promise((r) => setTimeout(r, 200));
        /* eslint-enable no-await-in-loop */
      }
      const prontidao = await page.evaluate(() => {
        const q = document.querySelector('.quadro-situacao');
        return { rolavel: q.scrollWidth > q.clientWidth, largura: Math.round(q.clientWidth) };
      });
      t(`${l} o quadro chega rolado até a segunda coluna (preparo do arraste)`,
        partida > 0 && prontidao.rolavel,
        JSON.stringify({ partida, ...prontidao }));
      const ficha = await page.$('.coluna-quadro[data-coluna="EM_ANDAMENTO"] .ficha-quadro');
      const cx = await ficha.boundingBox();
      const caixa = await page.evaluate(() => {
        const q = document.querySelector('.quadro-situacao').getBoundingClientRect();
        return { right: q.right, y: Math.round(q.top + 60) };
      });
      await page.mouse.move(cx.x + cx.width / 2, cx.y + cx.height / 2);
      await page.mouse.down();
      await page.mouse.move(cx.x + cx.width / 2 + 20, cx.y + cx.height / 2);
      await page.mouse.move(caixa.right - 12, caixa.y);
      await new Promise((r) => setTimeout(r, 900));
      const rolou = await page.evaluate(() =>
        Math.round(document.querySelector('.quadro-situacao').scrollLeft));
      await page.mouse.up();
      await new Promise((r) => setTimeout(r, 600));
      t(`${l} segurar a ficha na borda rola o quadro até as outras colunas`,
        rolou > partida + 60, `scrollLeft ${partida} → ${rolou}`);
    }
  }

  await page.evaluate(() => SecaoProjetos.trocarModo('TABELA'));
  await esperar(page, "!!document.querySelector('.tabela-5w2h')", 10000);

  // O modo é escolha de PESSOA: tem de sobreviver ao recarregamento.
  await page.reload();
  await esperar(page, "typeof App !== 'undefined' && !!document.querySelector('#nav-secoes')", 20000);
  await page.evaluate(() => {
    App.contexto.cicloId = 1;
    App.contexto.negocioId = null;
    App.contexto.corporativo = true;
    App.mostrarSecao('projetos');
  });
  t(`${l} o modo escolhido sobrevive ao recarregamento`,
    await esperar(page, "!!document.querySelector('.tabela-5w2h')", 20000));

  await page.evaluate(() => SecaoProjetos.trocarModo('LISTA'));
  await esperar(page, "!!document.querySelector('.niveis-visao')", 10000);

  // ── Trocar de modo tem de MOSTRAR o modo (pedido do cliente, 2026-11-02) ──
  // Só no celular: é lá que o defeito existe. Acima do plano mora a fila
  // «Aguardando plano de ação», e com doze pendências ela mede 2150px numa
  // tela de 844px — a tabela e o quadro nasciam fora da tela, e quem tocava
  // em "Tabela" via o botão acender e mais nada mudar. No computador o mesmo
  // cartão é bem mais baixo e o conteúdo continuava à vista.
  //
  // A fila é montada com fatores CRIADOS aqui e apagados ao fim: marcar
  // fatores que já existem devolveria à fila itens que alguém tirou dela.
  if (largura === 'celular') {
    const fila = await page.evaluate(async () => {
      const ids = [];
      for (let i = 1; i <= 12; i += 1) {
        const f = await App.api('/api/fatores', {
          planejamento_id: 1, etapa: 'SWOT', categoria: 'FORCA', ano: 2027,
          descricao: `Fator ${i} da fila de prova — texto comprido de propósito, para ocupar `
            + 'duas ou três linhas no celular e empurrar o plano para fora da tela.',
        });
        await App.api(`/api/fatores/${f.id}/plano-acao`, { planejamento_id: 1, marcar: true });
        ids.push(f.id);
      }
      return ids;
    });
    await page.evaluate(() => SecaoProjetos.carregar());
    await esperar(page, "!!document.querySelector('.card-ideias-acao')", 15000);
    await page.evaluate(() => window.scrollTo(0, 0));
    const antes = await page.evaluate(() => {
      const fileira = document.querySelector('.card-ideias-acao').getBoundingClientRect();
      const conteudo = document.querySelector('[data-conteudo-modo]').getBoundingClientRect();
      return { fila: Math.round(fileira.height), janela: innerHeight, topo: Math.round(conteudo.top) };
    });
    // Sem a fila alta a prova não prova nada: ela existe para o caso em que o
    // conteúdo NASCE fora da tela.
    t(`${l} a fila de pendências enche a tela (cenário da prova)`,
      antes.fila > antes.janela && antes.topo > antes.janela,
      JSON.stringify(antes));
    await page.tap('[data-modo="TABELA"]');
    await esperar(page, "!!document.querySelector('.tabela-5w2h')", 10000);
    // A rolagem é suave: medir cedo demais pega o meio do caminho.
    await new Promise((r) => setTimeout(r, 1500));
    const depois = await page.evaluate(() => {
      const c = document.querySelector('[data-conteudo-modo]').getBoundingClientRect();
      return { topo: Math.round(c.top), janela: innerHeight, rolagem: Math.round(scrollY) };
    });
    t(`${l} trocar de modo traz o conteúdo para a tela`,
      depois.topo < depois.janela - 120 && depois.rolagem > 0, JSON.stringify(depois));
    await page.evaluate(async (ids) => {
      for (const id of ids) await App.api(`/api/fatores/${id}/excluir`, { planejamento_id: 1 });
    }, fila);
    await page.evaluate(() => SecaoProjetos.trocarModo('LISTA'));
    await esperar(page, "!!document.querySelector('.niveis-visao')", 10000);
  }

  await page.evaluate(async (ids) => {
    for (const id of ids) await App.api(`/api/projetos/${id}/excluir`, { planejamento_id: 1 });
  }, [prj, prj2]);
  // A escolha de Cascata criada pela prova do vínculo sai DEPOIS dos projetos:
  // apagá-la antes derrubaria o vínculo por tabela, e a prova do desvínculo
  // teria medido o efeito errado.
  if (vincEscolha) {
    await page.evaluate(async (id) => {
      await App.api(`/api/cascata/${id}/excluir`, { planejamento_id: 1 });
    }, vincEscolha);
  }
}

async function provasAcao(page, largura) {
  const l = `[${largura}]`;
  const prj = await page.evaluate(async () => {
    const p = await App.api('/api/projetos', {
      planejamento_id: 1, titulo: 'Projeto prova ação', ano: 2027, responsavel: 'QA', descricao: 'x',
    });
    await App.api('/api/iniciativas', { planejamento_id: 1, projeto_id: p.id, titulo: 'Frente prova' });
    return p.id;
  });
  await page.evaluate(() => App.mostrarSecao('projetos'));
  await esperar(page, "!document.getElementById('secao-projetos').classList.contains('d-none')", 15000);
  // Pelo PROJETO desta prova, nunca por um `[data-nova-acao]` qualquer: a
  // pintura anterior continua na tela enquanto a recarga não volta, e o botão
  // dela aponta para uma frente de outro projeto (já apagado).
  const temBotao = await esperar(
    page, `!!document.querySelector('[data-projeto="${prj}"] .iniciativa-cabeca [data-nova-acao]')`, 15000);
  t(`${l} A frente oferece "+ Ação" na linha do título`, temBotao);
  const abrirModal = async () => {
    await page.evaluate((id) => {
      const b = document.querySelector(`[data-projeto="${id}"] .iniciativa-cabeca [data-nova-acao]`);
      SecaoProjetos.modalDesdobramento(parseInt(b.dataset.proj, 10), null, parseInt(b.dataset.novaAcao, 10));
    }, prj);
    return esperar(page, "!!document.getElementById('campo-o_que')", 8000);
  };

  if (temBotao) {
    const abriu = await abrirModal();
    t(`${l} Modal da ação abre`, abriu);
    if (abriu) {
      await new Promise((r) => setTimeout(r, 300));
      const ordem = await page.evaluate(() => [...document.querySelectorAll('#modal-campos .form-label')]
        .map((x) => x.textContent.trim()));
      // Aberta pela FRENTE, a ação já sabe onde entra e o formulário não
      // pergunta: a lista é a ordem de sempre, que é contrato com o cliente.
      const esperada = ['O quê? *', 'Como? *', 'Quem? *', 'Repetição',
        'Selecione o dia da semana para repetir:',
        'Dia do mês em que haverá repetição:',
        'Data início da repetição *', 'Data fim da repetição',
        // A lista de datas é o ÚNICO "quando?" digitado desde que "não se
        // repete" saiu (2026-11-10): o "Quando? (Prazo de Execução)" era dele,
        // e a ação de uma data só é esta lista com uma linha.
        'Quando? (datas em que a ação acontece)',
        'Prioridade', 'Status', 'Ganhos previstos (R$)'];
      t(`${l} Campos da ação na ordem pedida`,
        JSON.stringify(ordem) === JSON.stringify(esperada), JSON.stringify(ordem));

      // ── A caixa da repetição ────────────────────────────────────────────
      // Todo campo da decisão mora DENTRO do painel; nenhum outro entra nele.
      const naCaixa = await page.evaluate(() => {
        const caixa = document.querySelector('#modal-campos .caixa-repeticao');
        if (!caixa) return null;
        const dentro = (id) => !!caixa.querySelector(`#campo-${id}`);
        return {
          existe: true,
          todos: ['recorrencia', 'recorrencia_dias_semana', 'recorrencia_dias_mes',
            'recorrencia_de', 'recorrencia_ate', 'periodos'].every(dentro),
          // O que NÃO é da decisão fica de fora: senão a caixa deixa de
          // significar "isto depende da escolha acima"
          semIntrusos: !dentro('quem') && !dentro('status') && !dentro('quanto'),
        };
      });
      t(`${l} a repetição e o prazo moram numa caixa só`,
        !!naCaixa?.existe && naCaixa.todos, JSON.stringify(naCaixa));
      t(`${l} nenhum campo alheio entra na caixa da repetição`, !!naCaixa?.semIntrusos);

      // ── Um prazo OU o outro, nunca os dois ──────────────────────────────
      const visivel = (id) => page.evaluate((n) => {
        const bloco = document.getElementById(`campo-${n}`)?.closest('.mb-3');
        return !!bloco && !bloco.classList.contains('d-none');
      }, id);
      const trocar = async (modo) => {
        await page.selectOption('#campo-recorrencia', modo);
        await new Promise((r) => setTimeout(r, 250));
        return {
          semana: await visivel('recorrencia_dias_semana'),
          mes: await visivel('recorrencia_dias_mes'),
          de: await visivel('recorrencia_de'),
          ate: await visivel('recorrencia_ate'),
          datas: await visivel('periodos'),
        };
      };
      // ── "Não se repete" SAIU (pedido do cliente, 2026-11-10) ────────────
      // Ela dizia a mesma coisa que uma lista de UMA data. A prova é pela
      // ausência DA OPÇÃO, não pelo que a tela mostra: enquanto ela estivesse
      // na lista, quem cadastra continuaria escolhendo entre dois jeitos de
      // dizer o mesmo. E a ação nova nasce em "datas específicas" — se ela
      // nascesse na grade semanal, todo cadastro começaria errado.
      const select = await page.evaluate(() => ({
        opcoes: [...document.querySelectorAll('#campo-recorrencia option')].map((o) => o.value),
        padrao: document.getElementById('campo-recorrencia').value,
      }));
      t(`${l} "não se repete" não é mais oferecida`,
        !select.opcoes.includes('NENHUMA'), JSON.stringify(select));
      t(`${l} e a ação nova nasce em datas específicas`,
        select.padrao === 'DATAS'
          && JSON.stringify(select.opcoes) === JSON.stringify(['DATAS', 'SEMANAL', 'MENSAL']),
        JSON.stringify(select));

      // Datas avulsas: some TUDO o que é da grade — inclusive o "de/até" da
      // rotina, que aqui não quer dizer nada: não há o que repetir entre duas
      // datas quando as datas são as digitadas.
      const avulsas = await trocar('DATAS');
      t(`${l} em datas específicas, só a lista de datas aparece`,
        avulsas.datas && !avulsas.semana && !avulsas.mes && !avulsas.de && !avulsas.ate,
        JSON.stringify(avulsas));

      // ── O que se digita na data APARECE ─────────────────────────────────
      // O campo de data mostra dd/mm/aaaa por um rótulo sobreposto, com o texto
      // nativo transparente. Enquanto se digitava, o `value` só existe com os
      // três pedaços completos: o rótulo seguia em "dd/mm/aaaa" e os dígitos,
      // transparentes, não apareciam — via-se só o retângulo azul da seleção
      // andando sobre um número invisível. Em foco, o texto nativo tem de estar
      // visível e o rótulo, fora da frente.
      // CLICAR, não `page.focus`: o foco programático não acende o `:focus` no
      // headless, e a prova passaria a medir o estado parado achando que mediu
      // o de quem está digitando. O clique rola o corpo do modal para trazer o
      // campo à vista — a posição é guardada e devolvida no fim, senão as
      // provas seguintes (que movem o mouse por coordenada de tela) miram num
      // formulário que andou debaixo delas.
      // A medição é na LINHA DA LISTA, e não é escolha de conveniência: com
      // "não se repete" fora, ela é o único campo de data que se digita no
      // formulário da ação. O `#campo-data_inicio` que esta prova usava saiu
      // junto com o modo.
      const PRIMEIRA = '.periodo-linha:first-child [data-periodo-inicio]';
      const rolagem = await page.evaluate(() =>
        document.querySelector('#modal-form .modal-body')?.scrollTop ?? 0);
      await page.click(PRIMEIRA);
      await new Promise((r) => setTimeout(r, 120));
      const digitando = await page.evaluate((sel) => {
        const inp = document.querySelector(sel);
        const rot = inp.closest('.campo-data')?.querySelector('.data-rotulo');
        const transparente = (c) => /rgba\(.*,\s*0\)|transparent/.test(c);
        return {
          textoVisivel: !transparente(getComputedStyle(inp).color),
          rotuloForaDaFrente: !rot || getComputedStyle(rot).display === 'none',
        };
      }, PRIMEIRA);
      t(`${l} o que se digita na data fica à vista`,
        digitando.textoVisivel && digitando.rotuloForaDaFrente, JSON.stringify(digitando));
      await page.evaluate((sel) => document.querySelector(sel).blur(), PRIMEIRA);
      await new Promise((r) => setTimeout(r, 120));
      const parado = await page.evaluate((sel) => {
        const inp = document.querySelector(sel);
        const rot = inp.closest('.campo-data')?.querySelector('.data-rotulo');
        return {
          nativoEscondido: /rgba\(.*,\s*0\)|transparent/.test(getComputedStyle(inp).color),
          rotuloNaFrente: !!rot && getComputedStyle(rot).display !== 'none',
          rotulo: rot?.textContent.trim(),
        };
      }, PRIMEIRA);
      t(`${l} parado, a data volta a ser lida em dd/mm/aaaa`,
        parado.nativoEscondido && parado.rotuloNaFrente && parado.rotulo === 'dd/mm/aaaa',
        JSON.stringify(parado));
      // A linha ACRESCENTADA depois nasce com o mesmo rótulo. Ela é montada por
      // `ligarPeriodos`, bem depois de o `ligarDatasBr` do formulário ter
      // passado: sem a chamada que a alcança, ela ficava com o texto nativo do
      // navegador ("mm/dd/yyyy" em inglês) enquanto toda data do sistema mostra
      // dd/mm/aaaa — e ninguém veria, porque a linha nasce em foco.
      const nova = await page.evaluate(() => {
        document.querySelector('[data-add-periodo]').click();
        const linhas = document.querySelectorAll('.periodo-linha');
        const ultima = linhas[linhas.length - 1];
        const inp = ultima.querySelector('[data-periodo-fim]');
        inp.blur();
        const rot = inp.closest('.campo-data')?.querySelector('.data-rotulo');
        return { embrulhada: !!inp.closest('.campo-data'), rotulo: rot?.textContent.trim() };
      });
      t(`${l} a data da linha acrescentada também sai em dd/mm/aaaa`,
        nova.embrulhada && nova.rotulo === 'dd/mm/aaaa', JSON.stringify(nova));
      await page.evaluate(() => {
        // Desfaz a linha nova: as provas adiante contam o que está na tela.
        const linhas = document.querySelectorAll('.periodo-linha');
        linhas[linhas.length - 1].querySelector('[data-remove-periodo]')?.click();
      });
      await page.evaluate((y) => {
        const corpo = document.querySelector('#modal-form .modal-body');
        if (corpo) corpo.scrollTop = y;
      }, rolagem);
      await new Promise((r) => setTimeout(r, 120));
      const semanal = await trocar('SEMANAL');
      t(`${l} toda semana troca o período pelos dias da semana`,
        !semanal.datas && semanal.semana && !semanal.mes && semanal.ate, JSON.stringify(semanal));
      // As DUAS datas da repetição aparecem juntas (pedido do cliente,
      // 2026-11-03): a de início, que diz de quando a ação é monitorada, e a
      // de fim, que é opcional. Antes só existia a de fim, e a rotina começava
      // sempre hoje, sem nada na tela dizendo isso.
      t(`${l} a repetição mostra data de início e data de fim`,
        semanal.de && semanal.ate, JSON.stringify(semanal));
      const datas = await page.evaluate(() => {
        const bloco = (n) => document.getElementById(`campo-${n}`)?.closest('.mb-3');
        const de = bloco('recorrencia_de');
        const ate = bloco('recorrencia_ate');
        const r = (e) => e.getBoundingClientRect();
        return {
          // O início é OBRIGATÓRIO e já vem preenchido: formulário que abre
          // com um obrigatório vazio obriga a pessoa a preencher o que o
          // sistema sempre decidiu sozinho (hoje).
          marcaObrigatorio: de?.querySelector('.form-label')?.textContent.includes('*'),
          valorInicial: document.getElementById('campo-recorrencia_de')?.value,
          hoje: new Date().toLocaleDateString('sv-SE'),
          fimOpcional: !ate?.querySelector('.form-label')?.textContent.includes('*'),
          // Na mesma fileira no computador; no celular a fileira empilha, como
          // toda `grade-campos` — dois campos de data lado a lado em 390px
          // espremem o dd/mm/aaaa.
          mesmaLinha: Math.round(r(de).top) === Math.round(r(ate).top),
          naOrdem: Math.round(r(de).top) <= Math.round(r(ate).top),
          // O filete que separa "que dias" de "de quando até quando" é posto na
          // FILEIRA, não no campo: dentro dela o campo deixa de ser filho
          // direto da caixa, e a regra do `campo-separado` não o alcança.
          temFilete: getComputedStyle(de.parentElement).borderTopWidth !== '0px',
        };
      });
      t(`${l} o início da repetição é obrigatório e nasce em hoje`,
        datas.marcaObrigatorio && datas.valorInicial === datas.hoje && datas.fimOpcional,
        JSON.stringify(datas));
      t(`${l} as duas datas ficam juntas, separadas dos dias por um filete`,
        (largura === 'celular' ? datas.naOrdem : datas.mesmaLinha) && datas.temFilete,
        JSON.stringify(datas));

      // ── As fichas dos dias, e a marcação MÚLTIPLA ───────────────────────
      const semana = await page.evaluate(() => {
        const g = document.getElementById('campo-recorrencia_dias_semana');
        const fichas = [...g.querySelectorAll('input[type=checkbox]')];
        fichas[0].click();
        fichas[3].click();
        return {
          quantas: fichas.length,
          rotulos: [...g.querySelectorAll('label')].map((x) => x.textContent.trim()),
          marcadas: fichas.filter((c) => c.checked).map((c) => Number(c.value)),
          // A grade nasce vazia: pré-marcar gravaria uma rotina que ninguém escolheu
          coletado: Modal.coletar().recorrencia_dias_semana,
        };
      });
      t(`${l} são sete fichas, de Segunda a Domingo`, semana.quantas === 7
        && semana.rotulos[0] === 'Segunda' && semana.rotulos[6] === 'Domingo',
      JSON.stringify(semana.rotulos));
      t(`${l} dá para marcar MAIS DE UM dia da semana`,
        JSON.stringify(semana.marcadas) === '[1,4]'
        && JSON.stringify(semana.coletado) === '[1,4]', JSON.stringify(semana));

      const mensal = await trocar('MENSAL');
      t(`${l} todo mês troca a semana pela grade do mês`,
        !mensal.datas && !mensal.semana && mensal.mes && mensal.ate, JSON.stringify(mensal));
      // ── O dia do mês sai por LISTA (pedido do cliente, 2026-11-03) ──────
      // "Coloca um select box para selecionar o dia. Não deixe todos os dias
      // sendo exibido como está hoje. Assim vai otimizar a tela."
      // A prova mede as três coisas que a troca não pode perder: os 31 dias
      // continuam oferecidos, a escolha continua MÚLTIPLA (é "todo dia 5 e
      // 20", não duas ações) e cada dia escolhido tem como sair. E mede a
      // ALTURA, que é o motivo do pedido: a grade gastava cinco fileiras.
      const mes = await page.evaluate(() => {
        const g = document.getElementById('campo-recorrencia_dias_mes');
        const lista = g.querySelector('[data-dia-escolher]');
        const escolher = (dia) => {
          lista.value = String(dia);
          lista.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const altura = Math.round(g.getBoundingClientRect().height);
        escolher(5);
        escolher(20);
        const comDois = Modal.coletar().recorrencia_dias_mes;
        const fichas = [...g.querySelectorAll('.ficha-dia')].map((f) => f.textContent.replace('×', '').trim());
        // Tirar um dia pelo × da ficha
        g.querySelector('[data-tirar-dia="5"]').click();
        return {
          // A lista tem os 31 dias mais a opção vazia de "escolha um dia"
          opcoes: lista.options.length,
          vazia: lista.options[0].value === '',
          semGrade: !g.querySelector('input[type=checkbox]'),
          alturaVazio: altura,
          comDois,
          fichas,
          // Depois de escolher, a lista volta ao vazio — senão o próximo
          // toque adicionaria de novo o mesmo dia
          listaVoltou: lista.value === '',
          depoisDeTirar: Modal.coletar().recorrencia_dias_mes,
        };
      });
      t(`${l} o dia do mês sai por lista, com os 31 dias e sem grade de botões`,
        mes.opcoes === 32 && mes.vazia && mes.semGrade, JSON.stringify(mes));
      t(`${l} dá para somar mais de um dia do mês, e ver quais são`,
        JSON.stringify(mes.comDois) === '[5,20]'
        && JSON.stringify(mes.fichas) === '["5","20"]' && mes.listaVoltou,
        JSON.stringify(mes));
      t(`${l} o × da ficha tira o dia da repetição`,
        JSON.stringify(mes.depoisDeTirar) === '[20]', JSON.stringify(mes.depoisDeTirar));
      // Sem nada escolhido, o campo cabe em duas linhas (lista + aviso de
      // vazio). A grade de 31 botões media cinco fileiras de 2,5rem.
      t(`${l} o campo do dia do mês não gasta a tela quando está vazio`,
        mes.alturaVazio <= 110, `${mes.alturaVazio}px`);

      // ── Prioridade e Status na mesma fileira ────────────────────────────
      const linhas = await page.evaluate(() =>
        [...document.querySelectorAll('#modal-campos .grade-campos')].map((g) =>
          [...g.querySelectorAll('.mb-3')].filter((b) => !b.classList.contains('d-none'))
            .map((b) => ({ rotulo: b.querySelector('.form-label')?.textContent.trim(),
              topo: Math.round(b.getBoundingClientRect().top) }))));
      // A fileira pelo RÓTULO, não "a primeira com dois campos": as datas da
      // repetição também dividem uma, e a busca por tamanho caía nela.
      const par = linhas.find((x) => x.some((c) => c.rotulo === 'Prioridade'));
      t(`${l} Prioridade e Status na MESMA linha`,
        !!par && par.every((c) => c.topo === par[0].topo), JSON.stringify(linhas));

      // ── Os campos de texto: compactos, com as ferramentas no alto ───────
      const texto = await page.evaluate(() => {
        const t1 = document.getElementById('campo-o_que');
        const cabeca = t1.closest('.mb-3').querySelector('.linha-rotulo');
        const fer = cabeca?.querySelector('.campo-ferramentas');
        const r = (el) => el.getBoundingClientRect();
        const alturaLinha = Modal.alturaLinha(t1);
        return {
          compacto: Math.round(r(t1).height),
          umaLinha: Math.round(Modal.alturaMinima(t1)),
          alturaLinha: Math.round(alturaLinha),
          teto5: Math.round(5 * alturaLinha + Modal.bordasVerticais(t1)),
          rolando: t1.scrollHeight > t1.clientHeight + 1,
          // A SETA fica na linha do rótulo, encostada à direita e acima do campo
          seta: fer?.querySelector('.btn-expandir')?.textContent.trim(),
          setaADireita: !!fer && r(fer).right > r(cabeca.querySelector('.form-label')).right,
          setaAcima: !!fer && r(fer).bottom <= r(t1).top + 1,
          // O MICROFONE fica DENTRO da caixa de texto, no canto inferior
          // direito — o padrão de todo campo de texto do sistema. Nada de
          // microfone na barra do rótulo.
          micNaCaixa: !!t1.closest('.campo-voz')?.querySelector('.btn-ditar'),
          micNaBarra: !!fer?.querySelector('.btn-ditar'),
          micEmBaixo: (() => {
            const b = t1.closest('.campo-voz')?.querySelector('.btn-ditar');
            return !!b && r(b).bottom > r(t1).top + r(t1).height / 2
              && r(b).right <= r(t1).right + 1;
          })(),
          // E NÃO cobre a ALÇA de arrastar a altura, que mora no canto inferior
          // direito da caixa: coberta, o toque ligava o ditado em vez de
          // esticar o campo — foi assim que ela nasceu quebrada. A prova é a
          // NÃO-sobreposição com o retângulo REAL da alça (ela cresce no
          // celular, e um quadrado fixo de 16px reprovaria o tamanho certo).
          alcaLivre: (() => {
            const b = t1.closest('.campo-voz')?.querySelector('.btn-ditar');
            const a = t1.closest('.campo-voz')?.querySelector('.alca-campo');
            if (!b || !a) return false;
            const rb = r(b), ra = r(a);
            return rb.right < ra.left || rb.left > ra.right
              || rb.bottom < ra.top || rb.top > ra.bottom;
          })(),
          // A alça existe e está no canto de baixo à direita da caixa.
          alcaNoCanto: (() => {
            const a = t1.closest('.campo-voz')?.querySelector('.alca-campo');
            if (!a) return false;
            const c = r(t1), ra = r(a);
            return ra.right <= c.right + 2 && ra.right > c.right - 40
              && ra.bottom <= c.bottom + 2 && ra.bottom > c.bottom - 40;
          })(),
          // E cabe INTEIRO dentro da caixa: elevá-lo num campo de uma linha o
          // fazia transbordar por cima da borda de cima.
          micDentro: (() => {
            const b = t1.closest('.campo-voz')?.querySelector('.btn-ditar');
            return !!b && r(b).top >= r(t1).top - 1 && r(b).bottom <= r(t1).bottom + 1;
          })(),
          resize: getComputedStyle(t1).resize,
        };
      });
      // "Compacto" é medido, e a medida tem duas pontas. Piso: nunca menos que
      // as `rows` declaradas. Teto: nunca já nascer no limite de cinco linhas,
      // que é o que tornaria a palavra "compacto" mentira.
      // Entre as duas pontas há UMA linha de folga, e ela existe por um motivo
      // real: o Chrome conta o texto de exemplo no `scrollHeight`, então o
      // campo nasce com duas linhas quando o exemplo quebra — no celular, onde
      // a largura é um terço da do computador, é o que acontece. É o
      // comportamento certo: com o piso rígido, a segunda linha do exemplo
      // ficaria escondida atrás de uma barra de rolagem no campo VAZIO.
      t(`${l} "O quê?" nasce compacto, sem rolagem e longe do teto`,
        texto.compacto >= texto.umaLinha
        && texto.compacto <= texto.umaLinha + texto.alturaLinha
        && texto.compacto < texto.teto5 && !texto.rolando, JSON.stringify(texto));
      // A seta de aumentar o campo é a MESMA das frentes e dos projetos (▾/▴),
      // e fica no canto superior direito, na linha do rótulo.
      t(`${l} a seta de aumentar o campo fica no canto superior direito`,
        texto.seta === '▾' && texto.setaADireita && texto.setaAcima, JSON.stringify(texto));
      // O microfone é o padrão do sistema: DENTRO da caixa, no canto inferior
      // direito. Foi de lá que ele saiu por engano, e é para lá que voltou.
      t(`${l} o microfone fica dentro da caixa de texto, embaixo à direita`,
        texto.micNaCaixa && !texto.micNaBarra && texto.micEmBaixo && texto.micDentro,
        JSON.stringify(texto));
      // A alça é NOSSA (`.alca-campo`), movida por eventos de ponteiro: a
      // nativa (`resize: vertical`) não existe no celular — o iOS não a desenha
      // nem responde ao arraste —, e por isso ela fica desligada. Duas alças no
      // mesmo canto deixariam a de baixo inalcançável.
      t(`${l} a alça de altura fica no canto, sem o microfone por cima`,
        texto.alcaNoCanto && texto.alcaLivre && texto.resize === 'none', JSON.stringify(texto));

      // Existir no canto não prova que ela ESTICA o campo: o arraste é o
      // comportamento, e ele quebra em silêncio (basta o flex do modal voltar a
      // mandar na altura, ou o `pointerdown` cair noutro elemento).
      const alcaCampo = await page.evaluate(() => {
        const t1 = document.getElementById('campo-o_que');
        const a = t1.closest('.campo-voz').querySelector('.alca-campo');
        const r = a.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2,
          antes: Math.round(t1.getBoundingClientRect().height) };
      });
      await page.mouse.move(alcaCampo.x, alcaCampo.y);
      await page.mouse.down();
      for (let i = 1; i <= 6; i++) await page.mouse.move(alcaCampo.x, alcaCampo.y + (60 * i) / 6);
      await page.mouse.up();
      await new Promise((r) => setTimeout(r, 250));
      const depoisDaAlca = await page.evaluate(() =>
        Math.round(document.getElementById('campo-o_que').getBoundingClientRect().height));
      t(`${l} arrastar a alça estica o campo de texto`,
        depoisDaAlca >= alcaCampo.antes + 50, `${alcaCampo.antes} → ${depoisDaAlca}`);

      // E o "ver menos" DESFAZ a altura arrastada: é a única saída de quem
      // esticou demais, e sem ela o botão não tinha efeito nenhum justamente em
      // quem mais mexe no campo. (Também devolve o campo ao automático para as
      // provas seguintes, que medem o crescimento com o texto.)
      await page.click(`[data-alvo="campo-o_que"]`);
      await new Promise((r) => setTimeout(r, 200));
      await page.click(`[data-alvo="campo-o_que"]`);
      await new Promise((r) => setTimeout(r, 200));
      const depoisDoRecolher = await page.evaluate(() =>
        Math.round(document.getElementById('campo-o_que').getBoundingClientRect().height));
      t(`${l} "ver menos" devolve o campo à altura padrão`,
        depoisDoRecolher === alcaCampo.antes, `${depoisDaAlca} → ${depoisDoRecolher} (padrão ${alcaCampo.antes})`);

      // Existir na tela não prova que o botão continua ligado no ditado: a
      // prova é o toque acender e apagar.
      const ditado = await page.evaluate(() => {
        const b = document.querySelector('.campo-voz .btn-ditar[data-alvo="campo-o_que"]');
        b.click();
        const ligado = b.classList.contains('gravando') && Modal.botaoGravando === b;
        b.click();
        return { ligado, desligado: !b.classList.contains('gravando') && !Modal.botaoGravando };
      });
      t(`${l} o microfone dentro do campo liga e desliga o ditado`,
        ditado.ligado && ditado.desligado, JSON.stringify(ditado));

      // Cresce com o texto até o teto de cinco linhas, e ali passa a rolar
      const crescer = await page.evaluate(async () => {
        const t1 = document.getElementById('campo-o_que');
        const antes = Math.round(t1.getBoundingClientRect().height);
        t1.value = Array.from({ length: 12 }, (_, i) => `linha ${i} do texto`).join('\n');
        t1.dispatchEvent(new Event('input', { bubbles: true }));
        const cheio = Math.round(t1.getBoundingClientRect().height);
        const rola = t1.style.overflowY;
        const btn = document.querySelector('.btn-expandir[data-alvo="campo-o_que"]');
        btn.click();
        const aberto = Math.round(t1.getBoundingClientRect().height);
        const marca = btn.getAttribute('aria-expanded');
        const setaAberta = btn.textContent.trim();
        btn.click();
        return { antes, cheio, aberto, rola, marca, setaAberta,
          setaFechada: btn.textContent.trim(),
          voltou: Math.round(t1.getBoundingClientRect().height) };
      });
      t(`${l} o campo cresce com o texto e para no teto de linhas`,
        crescer.cheio > crescer.antes && crescer.rola === 'auto', JSON.stringify(crescer));
      t(`${l} a seta aumenta o campo além do teto e devolve ao compacto`,
        crescer.aberto > crescer.cheio && crescer.marca === 'true'
        && crescer.voltou === crescer.cheio, JSON.stringify(crescer));
      // A seta VIRA ao aumentar: apontando para baixo ela cresce, para cima
      // encolhe. Sem virar, o mesmo desenho diria as duas coisas.
      t(`${l} a seta vira para cima com o campo aberto`,
        crescer.setaAberta === '▴' && crescer.setaFechada === '▾', JSON.stringify(crescer));

      // ── Ganhos previstos: número e só número ────────────────────────────
      // Digitação de verdade (`type`), não `.value =`: é o `beforeinput` que
      // filtra, e atribuir o valor por script passaria por cima dele — a prova
      // ficaria verde com o filtro desligado.
      await page.click('#campo-quanto');
      await page.type('#campo-quanto', '1e5-00abc');
      const dinheiro1 = await page.inputValue('#campo-quanto');
      await page.fill('#campo-quanto', '');
      await page.type('#campo-quanto', '1500.50');
      const dinheiro2 = await page.inputValue('#campo-quanto');
      const coletado = await page.evaluate(() => Modal.coletar().quanto);
      t(`${l} o campo de ganhos recusa letra, sinal e notação científica`,
        dinheiro1 === '1500', dinheiro1);
      t(`${l} o ponto vira vírgula e o valor sai como número`,
        dinheiro2 === '1500,50' && coletado === 1500.5, `${dinheiro2} → ${coletado}`);

      // COLAR é outro caminho, e o mais provável na vida real: o valor vem de
      // uma planilha, formatado. O filtro precisa ler "R$ 1.234,56" como
      // 1234,56 — recusar por causa do ponto de milhar esvaziava o campo sem
      // dizer por quê. E precisa recusar o negativo INTEIRO: colar "-99" e ver
      // 99 seria o campo mentindo sobre o que recebeu.
      const colar = [];
      for (const bruto of ['R$ 1.234,56 reais', '-99', '12.3456']) {
        await page.evaluate((txt) => {
          const i = document.getElementById('campo-quanto');
          i.value = '';
          i.focus();
          return navigator.clipboard.writeText(txt);
        }, bruto);
        await page.keyboard.press('Control+V');
        await new Promise((r) => setTimeout(r, 120));
        colar.push(await page.inputValue('#campo-quanto'));
      }
      t(`${l} colar um valor de planilha entra como número em português`,
        colar[0] === '1234,56', JSON.stringify(colar));
      t(`${l} colar negativo ou com mais de dois centavos é recusado`,
        colar[1] === '' && colar[2] === '', JSON.stringify(colar));

      // Com o modal aberto, a página não pode passar a rolar na horizontal
      const rolaH = await page.evaluate(() =>
        document.documentElement.scrollWidth > window.innerWidth + 1);
      t(`${l} o formulário da ação não rola a página na horizontal`, !rolaH);

      // ── O caminho de verdade: preencher e clicar em Salvar ──────────────
      // Tudo acima mede o formulário PARADO. Esta é a única prova que passa
      // por `transformarAcao`, que é quem traduz as duas grades da tela na
      // única `recorrencia_dias` que o servidor conhece. Escrevendo direto na
      // API (o que o resto da bateria faz), essa tradução nunca é exercitada —
      // e ela é justamente a peça que este trabalho reescreveu.
      const salvou = await page.evaluate(async () => {
        const pv = (id, v) => {
          const el = document.getElementById(`campo-${id}`);
          el.value = v;
          // O "Quem?" guarda o nome num hidden, que não emite evento sozinho
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        pv('o_que', 'Ação salva pela tela');
        pv('como', 'Pelo formulário, como um usuário faria');
        pv('quem', 'QA da bateria');
        document.getElementById('campo-recorrencia').value = 'SEMANAL';
        document.getElementById('campo-recorrencia')
          .dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
        const g = document.getElementById('campo-recorrencia_dias_semana');
        [...g.querySelectorAll('input')].filter((c) => c.checked).forEach((c) => c.click());
        g.querySelector('input[value="3"]').click();
        g.querySelector('input[value="6"]').click();
        pv('recorrencia_ate', '2027-12-31');
        document.getElementById('modal-salvar').click();
        return true;
      });
      t(`${l} o Salvar do formulário responde`, salvou);
      const fechouSozinho = await esperar(
        page, "!document.getElementById('modal-form').classList.contains('show')", 8000);
      const erro = await page.evaluate(() => {
        const e = document.getElementById('modal-erro');
        return e.classList.contains('d-none') ? '' : e.textContent.trim();
      });
      t(`${l} salvar pela tela é aceito pelo servidor`, fechouSozinho && erro === '', erro);
      const gravada = await page.evaluate(async (id) => {
        const projetos = await App.api('/api/projetos?planejamento_id=1');
        const p = projetos.find((x) => x.id === id);
        const a = (p?.iniciativas[0].acoes || []).find((x) => x.o_que === 'Ação salva pela tela');
        return a ? { dias: a.recorrencia_dias, tipo: a.recorrencia, fim: a.data_fim } : null;
      }, prj);
      t(`${l} as duas fichas marcadas na tela chegam inteiras ao banco`,
        gravada?.dias === '3,6' && gravada.tipo === 'SEMANAL', JSON.stringify(gravada));
    }
    await fecharModal(page);
  }

  // ── O vaivém completo: gravar uma rotina de dois dias e reabri-la ───────
  // O ida-e-volta é o que prova que a grade sobrevive ao banco: o servidor
  // guarda um CSV e devolve `recorrencia_dias`, e a tela precisa remarcar as
  // fichas a partir dele. Sem esta prova, salvar dois dias e reabrir com um
  // só passaria despercebido até alguém reclamar do prazo errado.
  const acao = await page.evaluate(async (id) => {
    const projetos = await App.api(`/api/projetos?planejamento_id=1`);
    const p = projetos.find((x) => x.id === id);
    return App.api('/api/desdobramentos', {
      planejamento_id: 1, projeto_id: id, iniciativa_id: p.iniciativas[0].id,
      o_que: 'Rotina de duas pontas', como: 'x', quem: 'QA', prioridade: 'MEDIA',
      status: 'NAO_INICIADO', progresso: 0, recorrencia: 'SEMANAL',
      recorrencia_dias: [2, 5], recorrencia_ate: '2027-12-31',
    });
  }, prj);
  const voltou = await page.evaluate(async (ids) => {
    const projetos = await App.api(`/api/projetos?planejamento_id=1`);
    const p = projetos.find((x) => x.id === ids.prj);
    const dd = p.iniciativas[0].acoes.find((a) => a.id === ids.acao);
    SecaoProjetos.modalDesdobramento(ids.prj, dd, p.iniciativas[0].id);
    return dd;
  }, { prj, acao: acao.id });
  await esperar(page, "!!document.getElementById('campo-recorrencia_dias_semana')");
  await new Promise((r) => setTimeout(r, 300));
  const remarcou = await page.evaluate(() => Modal.coletar().recorrencia_dias_semana);
  t(`${l} a rotina de dois dias volta com as duas fichas marcadas`,
    JSON.stringify(remarcou) === '[2,5]', `${JSON.stringify(remarcou)} — ${voltou.recorrencia_dias}`);
  // A data de vencimento é DERIVADA da grade e gravada: é dela que vivem o
  // atraso automático, os avisos por e-mail e o prazo consolidado do projeto.
  t(`${l} o servidor deriva a data de vencimento da grade`,
    /^\d{4}-\d{2}-\d{2}$/.test(String(voltou.data_fim || '')), String(voltou.data_fim));
  await fecharModal(page);

  // ── A data de INÍCIO da repetição (pedido do cliente, 2026-11-03) ───────
  // "Deve ter uma data início para iniciar o monitoramento da ação e uma data
  // fim; porém a data fim pode ficar em branco."
  //
  // Antes a primeira ocorrência saía sempre de HOJE: quem cadastrasse em
  // novembro a rotina que começa em fevereiro via a ação vencer na semana
  // seguinte, e nada na tela dizia por quê. As provas medem as quatro regras
  // que isso criou — e a última é a que não é óbvia: início no passado NÃO
  // retroage, senão a ação nasceria atrasada em ocorrências que ninguém tinha
  // para cumprir.
  // No FUSO DO SERVIDOR, não no do Node: as datas comparadas aqui vêm da API,
  // e o app roda em America/Sao_Paulo enquanto a bateria roda em UTC. Ver
  // `hojeNoServidor` em `testes/comum.js`.
  const dataEm = (dias) => hojeNoServidor(dias);
  const inicios = await page.evaluate(async (x) => {
    const projetos = await App.api('/api/projetos?planejamento_id=1');
    const p = projetos.find((y) => y.id === x.prj);
    const base = {
      planejamento_id: 1, projeto_id: x.prj, iniciativa_id: p.iniciativas[0].id,
      como: 'x', quem: 'QA', prioridade: 'MEDIA', status: 'NAO_INICIADO',
      progresso: 0, recorrencia: 'SEMANAL', recorrencia_dias: [1, 4],
    };
    const criar = async (campos) => App.api('/api/desdobramentos', { ...base, ...campos });
    const futura = await criar({ o_que: 'Rotina que começa adiante', data_inicio: x.adiante });
    const passada = await criar({ o_que: 'Rotina que começou atrás', data_inicio: x.atras });
    const semData = await criar({ o_que: 'Rotina sem data de início' });
    let recusa = null;
    try {
      await criar({ o_que: 'Rotina de fim invertido', data_inicio: x.adiante, recorrencia_ate: x.atras });
    } catch (e) { recusa = e.message; }
    const ler = async (id) => {
      const ps = await App.api('/api/projetos?planejamento_id=1');
      const pp = ps.find((y) => y.id === x.prj);
      const a = pp.iniciativas[0].acoes.find((y) => y.id === id);
      return { inicio: a.data_inicio, fim: a.data_fim };
    };
    const saida = {
      futura: await ler(futura.id),
      passada: await ler(passada.id),
      semData: await ler(semData.id),
      recusa,
    };
    for (const id of [futura.id, passada.id, semData.id]) {
      await App.api(`/api/desdobramentos/${id}/excluir`, { planejamento_id: 1 });
    }
    return saida;
  }, { prj, adiante: dataEm(90), atras: dataEm(-120) });
  const hoje = hojeNoServidor();
  t(`${l} a rotina que começa adiante guarda o início e vence depois dele`,
    inicios.futura.inicio === dataEm(90) && inicios.futura.fim >= dataEm(90)
    && inicios.futura.fim <= dataEm(97), JSON.stringify(inicios.futura));
  t(`${l} início no passado não faz a ação nascer atrasada`,
    inicios.passada.inicio === dataEm(-120) && inicios.passada.fim >= hoje,
    JSON.stringify(inicios.passada));
  // Quem chama a API sem a data continua funcionando como sempre: hoje.
  t(`${l} sem data de início, a repetição começa hoje`,
    inicios.semData.inicio === hoje && inicios.semData.fim >= hoje,
    JSON.stringify(inicios.semData));
  t(`${l} fim da repetição anterior ao início é recusado`,
    /anterior à data de início/.test(String(inicios.recusa || '')), String(inicios.recusa));

  // A frente já vem escolhida (a primeira do projeto) e o campo de nome da
  // frente nova fica escondido até alguém pedir uma. Sem isto, o formulário
  // abriria com um campo obrigatório vazio que ninguém precisa preencher.
  // O seletor de frente não some: ele é o caminho de quem cria ação sem
  // frente no contexto do clique. Aqui ele é exercitado abrindo o
  // formulário como esses modos abrem — sem frente decidida.
  await page.evaluate((id) => SecaoProjetos.modalDesdobramento(id, null, null), prj);
  await esperar(page, "!!document.getElementById('campo-iniciativa_id')", 8000);
  await new Promise((r) => setTimeout(r, 200));
  const frente = await page.evaluate(() => {
    const sel = document.getElementById('campo-iniciativa_id');
    const nova = document.getElementById('campo-iniciativa_nova')?.closest('.mb-3');
    return {
      eSelect: sel?.tagName === 'SELECT',
      escolhida: sel?.value !== '' && sel?.selectedOptions[0]?.textContent.trim(),
      novaEscondida: !!nova?.classList.contains('d-none'),
      temOpcaoNova: [...(sel?.options || [])].some((o) => o.value === ''),
    };
  });
  t(`${l} A frente de destino é a primeira pergunta, já preenchida`,
    frente.eSelect && frente.escolhida === 'Frente prova', JSON.stringify(frente));
  t(`${l} Dá para criar a frente na hora, e o nome só aparece ao pedir`,
    frente.temOpcaoNova && frente.novaEscondida, JSON.stringify(frente));
  await fecharModal(page);

  await page.evaluate((id) => App.api(`/api/projetos/${id}/excluir`, { planejamento_id: 1 }), prj);
}

/**
 * Dossiê do plano — as etapas em sequência, por negócio.
 *
 * Ele pinta as outras seções DE LADO para fotografá-las, e é isso que precisa
 * de prova: pintar de lado mexe no contexto do aplicativo e nos filtros de cada
 * seção, que moram no objeto dela e sobrevivem à repintura. Se algum ficar para
 * trás, o defeito não aparece aqui — aparece na tela seguinte que a pessoa
 * abrir, com o negócio errado ou com um filtro que ela não pôs.
 *
 * As três coisas que a prova mede, nesta ordem de importância:
 *
 *  1. o que a pessoa tinha na tela VOLTA (contexto, ano, filtros, recolhidos);
 *  2. o filtro de quem clicou NÃO vai para o papel — o documento é o plano
 *     inteiro, e um dossiê filtrado em silêncio é o pior resultado possível
 *     numa prestação de contas;
 *  3. a pintura de lado não arma relógio de polling nenhum (`App.modoDossie`).
 */
async function provasDossie(page) {
  const l = '[desktop] Dossiê:';
  await page.evaluate(() => {
    window.__timers = 0;
    const orig = window.setInterval;
    window.setInterval = function (...a) { window.__timers += 1; return orig.apply(this, a); };
  });
  await page.evaluate(() => App.mostrarSecao('dossie'));
  await esperar(page, "!!document.querySelector('#secao-dossie [data-dossie-montar]')", 15000);

  // Sujeira de propósito, nos três lugares que guardam vista: a busca da SWOT,
  // o filtro de Projetos e os projetos recolhidos.
  const antes = await page.evaluate(() => {
    Diag.busca.SWOT = 'zzz-nao-existe';
    SecaoProjetos.filtroStatus = 'CONCLUIDO';
    SecaoProjetos.projetosFechados = new Set([1, 2]);
    return { ctx: JSON.stringify(App.contexto), ano: Diag.anoSelecionado, timers: window.__timers };
  });

  const doc = await page.evaluate(async () => {
    const el = document.getElementById('secao-dossie');
    const marcar = (nome, valores) => el.querySelectorAll(`[data-dossie-${nome}]`).forEach((c) => {
      c.checked = valores.includes(c.value);
      c.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // Dois negócios, para provar a troca de contexto; duas etapas, para provar
    // a quebra entre elas. Mais que isso é tempo de bateria sem prova nova.
    const alvos = [...el.querySelectorAll('[data-dossie-alvo]')].map((c) => c.value).slice(0, 2);
    marcar('alvo', alvos);
    marcar('etapa', ['swot', 'cascata']);
    el.querySelector('[data-dossie-montar]').click();
    for (let i = 0; i < 400; i++) {
      if (el.querySelector('[data-dossie-imprimir]')) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    const d = el.querySelector('[data-dossie-documento]');
    const cards = d.querySelectorAll('[data-card-fator]');
    return {
      pronto: !!el.querySelector('[data-dossie-imprimir]'),
      negocios: d.querySelectorAll('.dossie-negocio').length,
      capas: d.querySelectorAll('.dossie-capa').length,
      etapas: d.querySelectorAll('.dossie-etapa').length,
      falhas: d.querySelectorAll('.dossie-falha').length,
      ids: d.querySelectorAll('[id]').length,
      cards: cards.length,
      escondidos: [...cards].filter((c) => c.classList.contains('d-none')).length,
    };
  });
  t(`${l} monta o documento`, doc.pronto);
  t(`${l} um bloco e uma capa por negócio`, doc.negocios === 2 && doc.capas === 2,
    `${doc.negocios} blocos, ${doc.capas} capas`);
  t(`${l} negócios × etapas`, doc.etapas === 4, `${doc.etapas}`);
  t(`${l} nenhuma etapa falhou`, doc.falhas === 0, `${doc.falhas}`);
  // A foto duplicaria todo `id` da seção. A partir daí `getElementById` pode
  // cair na cópia morta em vez do elemento vivo — defeito que só apareceria
  // depois, longe daqui, e sem sintoma que aponte para o dossiê.
  t(`${l} a foto não duplica id nenhum`, doc.ids === 0, `${doc.ids} ids`);
  t(`${l} o filtro de quem clicou não filtrou o documento`,
    doc.cards > 0 && doc.escondidos === 0, `${doc.cards} cartões, ${doc.escondidos} escondidos`);

  const depois = await page.evaluate(() => ({
    ctx: JSON.stringify(App.contexto),
    modo: App.modoDossie,
    busca: Diag.busca.SWOT,
    ano: Diag.anoSelecionado,
    projStatus: SecaoProjetos.filtroStatus,
    projFechados: [...SecaoProjetos.projetosFechados].join(','),
    timers: window.__timers,
  }));
  t(`${l} o contexto do menu volta`, depois.ctx === antes.ctx, `${antes.ctx} → ${depois.ctx}`);
  t(`${l} o modo "só desenho" fica desligado`, depois.modo === false);
  t(`${l} a busca da SWOT volta`, depois.busca === 'zzz-nao-existe', String(depois.busca));
  t(`${l} o ano do diagnóstico volta`, depois.ano === antes.ano, `${antes.ano} → ${depois.ano}`);
  t(`${l} o filtro de Projetos volta`, depois.projStatus === 'CONCLUIDO', String(depois.projStatus));
  t(`${l} os projetos recolhidos voltam`, depois.projFechados === '1,2', depois.projFechados);
  t(`${l} a pintura de lado não arma relógio`, depois.timers === antes.timers,
    `${antes.timers} → ${depois.timers}`);

  // No papel: a montagem é comando e sai; o documento entra; e comando nenhum
  // sobra — com as DUAS exceções declaradas, que são conteúdo desenhado como
  // botão (o par do cruzamento e o "Virou ação ↗").
  await page.emulateMedia({ media: 'print' });
  const papel = await page.evaluate(() => {
    const el = document.getElementById('secao-dossie');
    const d = el.querySelector('[data-dossie-documento]');
    // Um filho de `display:none` devolve o display DELE em `getComputedStyle`,
    // não "none": sem subir a árvore, tudo dentro de um bloco oculto contaria
    // como visível.
    const vis = (n) => {
      if (!n) return false;
      for (let p = n; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).display === 'none') return false;
      }
      return true;
    };
    const conteudo = (b) => b.classList.contains('selo-cruz-fator') || b.hasAttribute('data-ir-acao');
    return {
      montagem: vis(el.querySelector('.dossie-montagem')),
      documento: vis(d),
      capa: vis(d.querySelector('.dossie-capa')),
      comandos: [...d.querySelectorAll('button')].filter((b) => vis(b) && !conteudo(b))
        .map((b) => b.className).slice(0, 5),
      quebra: getComputedStyle(d.querySelector('.dossie-etapa')).breakBefore,
    };
  });
  await page.emulateMedia({ media: 'screen' });
  t(`${l} a tela de montagem não vai ao papel`, !papel.montagem);
  t(`${l} o documento e a capa vão`, papel.documento && papel.capa);
  t(`${l} comando nenhum sobra no documento`, papel.comandos.length === 0,
    JSON.stringify(papel.comandos));
  t(`${l} cada etapa abre uma folha`, papel.quebra === 'page', papel.quebra);

  // Devolve a vista limpa: a sujeira acima é desta prova, e as seguintes medem
  // busca e filtro de verdade.
  await page.evaluate(() => {
    Diag.busca = {};
    SecaoProjetos.filtroStatus = '';
    SecaoProjetos.projetosFechados = new Set();
    App.mostrarSecao('painel');
  });
}

/**
 * Matriz de Execução — a aba da Cascata que liga a DECISÃO ao que a mede e ao
 * que a executa (`indicador_cascata` + `iniciativa.cascata_id`).
 *
 * Quem executa é a FRENTE desde 2026-10-26 (era o projeto): um projeto toca
 * pedaços de mais de uma decisão, e pelo projeto a matriz dizia que o projeto
 * inteiro executava uma escolha só. A prova passou a criar projeto + frente e a
 * esperar o título COMPOSTO ("projeto › frente") — o nome da frente sozinho não
 * diz de que projeto ela é, e esta matriz é lida longe da tela de Projetos.
 *
 * O que a prova mede, além de "a tabela pinta":
 *
 *  1. **A guarda de IDOR.** `Auth::exigirEdicaoPlanejamento` valida o
 *     planejamento, não os filhos: sem conferir cada escolha, quem edita o
 *     indicador de um negócio amarra escolhas de OUTRO passando o id. A prova
 *     cria uma escolha num segundo planejamento e tenta amarrá-la.
 *  2. **Salvar sem o campo não apaga o conjunto.** `salvar` é chamado por um
 *     modal que pode não ter a lista; tratar a ausência como "vazio" apagaria
 *     vínculos que ninguém mandou apagar.
 *  3. **O par meta × real sai da MESMA função da tela de Metas**
 *     (`SecaoMetas.metaReal`). Duas cópias diriam números diferentes do mesmo
 *     indicador em telas vizinhas.
 */
async function provasMatrizExecucao(page) {
  const l = '[desktop] Matriz de Execução:';

  const massa = await page.evaluate(async () => {
    const plan = await App.planejamento();
    const c = await App.api(`/api/cascata?planejamento_id=${plan.id}`);
    const abertura = c.escolhas.find((e) => e.eixo_id);
    const sintese = c.escolhas.find((e) => !e.eixo_id);
    if (!abertura || !sintese) return { semCascata: true };
    const ind = await App.api('/api/indicadores', {
      planejamento_id: plan.id, nome: 'KPI de prova (matriz)', unidade: '%',
      sentido: 'MAIOR_MELHOR', metrica_ancora: 1, horizonte_id: '',
      cascatas: [String(abertura.id), String(sintese.id)],
    });
    await App.api(`/api/indicadores/${ind.id}/valores`, {
      planejamento_id: plan.id, tipo: 'META', valores: { 2027: 80 },
    });
    await App.api(`/api/indicadores/${ind.id}/valores`, {
      planejamento_id: plan.id, tipo: 'REAL', mes: 1, valores: { 2027: 85 },
    });
    // Um real num ano POSTERIOR, de propósito: era ele que a regra antiga
    // elegia como referência (o último lançado), e a matriz passava a falar de
    // 2030 enquanto o plano executava 2027. Com a massa assim, a prova do par
    // meta × real abaixo só fica verde se a tela estiver lendo o ano em
    // EXECUÇÃO — que é a correção do cliente.
    await App.api(`/api/indicadores/${ind.id}/valores`, {
      planejamento_id: plan.id, tipo: 'REAL', valores: { 2028: 999 },
    });
    const prj = await App.api('/api/projetos', {
      planejamento_id: plan.id, tipo: 'ESTRATEGICO', titulo: 'Projeto de prova (matriz)',
      ano: Number(c.horizontes[0].ano_inicio), responsavel: 'QA', classificacao: 'NORMAL',
    });
    // A escolha é da FRENTE: o projeto nem recebe mais o campo.
    const frente = await App.api('/api/iniciativas', {
      planejamento_id: plan.id, projeto_id: prj.id, titulo: 'Frente de prova (matriz)',
      cascata_id: abertura.id,
    });
    // Uma segunda frente SEM escolha, no mesmo projeto: é ela que prova que a
    // matriz lista frentes e não projetos — pelo projeto, as duas apareceriam.
    await App.api('/api/iniciativas', {
      planejamento_id: plan.id, projeto_id: prj.id, titulo: 'Frente sem escolha (matriz)',
    });
    return { plan: plan.id, ind: ind.id, prj: prj.id, frente: frente.id,
      abertura: abertura.id, sintese: sintese.id, horizonte: abertura.horizonte_id };
  });
  if (massa.semCascata) {
    ok.push(`${l} pulada — a base não tem escolhas da cascata`);
    return;
  }

  const fonte = await page.evaluate(async (m) => {
    const c = await App.api(`/api/cascata?planejamento_id=${m.plan}`);
    const i = (c.indicadores || []).find((x) => x.id == m.ind);
    const p = (c.projetos || []).find((x) => x.id == m.frente);
    return {
      cascatas: ((i || {}).cascatas || []).length,
      metas: ((i || {}).metas || []).length,
      reais: ((i || {}).reais || []).length,
      frenteNaEscolha: p ? Number(p.cascata_id) === Number(m.abertura) : false,
      tituloComposto: p ? p.titulo : '',
      soComEscolha: (c.projetos || []).every((x) => x.cascata_id),
      semEscolhaFora: !(c.projetos || []).some((x) => /Frente sem escolha/.test(x.titulo || '')),
    };
  }, massa);
  t(`${l} o indicador volta com as duas escolhas e as séries`,
    fonte.cascatas === 2 && fonte.metas === 1 && fonte.reais === 2,
    `${fonte.cascatas} escolhas, ${fonte.metas} metas, ${fonte.reais} reais`);
  t(`${l} a FRENTE vem na escolha que executa`, fonte.frenteNaEscolha);
  t(`${l} e com o nome do projeto junto ("projeto › frente")`,
    /Projeto de prova \(matriz\) › Frente de prova \(matriz\)/.test(fonte.tituloComposto),
    fonte.tituloComposto);
  t(`${l} frente sem escolha fica fora da fonte`,
    fonte.soComEscolha && fonte.semEscolhaFora, JSON.stringify(fonte));

  // 1. IDOR: uma escolha de outro planejamento não pode ser amarrada aqui.
  const idor = await page.evaluate(async (m) => {
    const outro = await App.api('/api/contexto?ciclo_id=' + App.contexto.cicloId
      + '&negocio_id=' + (App.sessao.negocios[0] || {}).id).catch(() => null);
    if (!outro || !outro.planejamento || outro.planejamento.id == m.plan) return { pulada: true };
    const alheia = await App.api('/api/cascata', {
      planejamento_id: outro.planejamento.id,
      horizonte_id: (await App.api(`/api/cascata?planejamento_id=${outro.planejamento.id}`)).horizontes[0].id,
      driver_id: (await App.api(`/api/cascata?planejamento_id=${outro.planejamento.id}`)).drivers[0].id,
      eixo_id: '', escolha: 'Escolha de prova de outro negócio', renuncia: '',
    }).catch(() => null);
    if (!alheia) return { pulada: true };
    await App.api(`/api/indicadores/${m.ind}`, {
      planejamento_id: m.plan, nome: 'KPI de prova (matriz)', unidade: '%',
      sentido: 'MAIOR_MELHOR', metrica_ancora: 1, horizonte_id: '',
      cascatas: [String(m.abertura), String(m.sintese), String(alheia.id)],
    });
    const d = await App.api(`/api/indicadores?planejamento_id=${m.plan}`);
    const gravados = (d.indicadores.find((x) => x.id == m.ind).cascatas || []).map(Number);
    await App.api(`/api/cascata/${alheia.id}/excluir`, { planejamento_id: outro.planejamento.id })
      .catch(() => {});
    return { intruso: Number(alheia.id), gravados };
  }, massa);
  if (idor.pulada) {
    ok.push(`${l} IDOR pulada — não há um segundo planejamento com cascata`);
  } else {
    t(`${l} escolha de outro planejamento NÃO é amarrada`,
      !idor.gravados.includes(idor.intruso), `intruso ${idor.intruso} em [${idor.gravados}]`);
    t(`${l} as escolhas legítimas continuam amarradas`, idor.gravados.length === 2,
      `${idor.gravados.length}`);
  }

  // 2. Salvar sem a chave `cascatas` não pode limpar o conjunto.
  const semChave = await page.evaluate(async (m) => {
    await App.api(`/api/indicadores/${m.ind}`, {
      planejamento_id: m.plan, nome: 'KPI de prova (matriz)', unidade: '%',
      sentido: 'MAIOR_MELHOR', metrica_ancora: 1, horizonte_id: '',
    });
    const d = await App.api(`/api/indicadores?planejamento_id=${m.plan}`);
    return (d.indicadores.find((x) => x.id == m.ind).cascatas || []).length;
  }, massa);
  t(`${l} salvar sem o campo não apaga os vínculos`, semChave === 2, `${semChave}`);

  // 3. A tabela, e a regra do par meta × real.
  //
  // O horizonte é FIXADO no da escolha semeada, e não deixado no padrão: a
  // matriz mostra um horizonte por vez, e depender de qual abre por padrão
  // faria esta prova depender do estado que as anteriores deixaram — ela
  // ficaria vermelha por causa de outra tela.
  await page.evaluate((m) => {
    SecaoCascata.horizonteMatriz = Number(m.horizonte);
    App.mostrarSecao('cascata');
  }, massa);
  // A espera é pelo DADO, não pelo nó: `percorrer` já pintou esta seção no
  // início da bateria, e a aba de execução existe naquela pintura velha —
  // esperar por ela devolveria na hora, e a prova leria a tela de antes da massa.
  await esperar(page,
    "!!(SecaoCascata.dados && (SecaoCascata.dados.indicadores || [])"
    + ".some((x) => x.nome === 'KPI de prova (matriz)'))", 15000);
  await page.evaluate(() => document.querySelector('[data-aba-cascata="execucao"]').click());
  await esperar(page,
    "document.querySelector('#secao-cascata [data-painel-cascata=\"escolhas\"]').classList.contains('d-none')",
    10000);

  const matriz = await page.evaluate(() => {
    const el = document.getElementById('secao-cascata');
    const tab = el.querySelector('.tabela-execucao');
    const texto = tab.textContent.replace(/\s+/g, ' ');
    return {
      texto,
      colunas: tab.querySelectorAll('thead th').length,
      raia1: (tab.querySelector('.celula-raia') || {}).textContent?.trim(),
      temKpi: texto.includes('KPI de prova (matriz)'),
      temFrente: texto.includes('Projeto de prova (matriz) › Frente de prova (matriz)'),
      // Último real (85, de 2027) contra a meta do MESMO ano (80) — a regra de
      // `SecaoMetas.metaReal`, e não "a meta do ano corrente"
      temPar: /85(,00)? \(2027\) \/ meta 80/.test(texto),
      atingiu: !!tab.querySelector('.text-success.fw-bold'),
      seletor: !!el.querySelector('#sel-horizonte-matriz'),
      regra: (() => {
        const r = SecaoMetas.metaReal({
          sentido: 'MAIOR_MELHOR',
          metas: [{ ano: 2027, valor: 80 }],
          reais: [{ ano: 2027, valor: 85 }, { ano: 2028, valor: 999 }],
        }, 2027);
        return `${r.ano}|${Number(r.meta.valor)}|${Number(r.real.valor)}|${r.atingiu}`;
      })(),
    };
  });
  t(`${l} a tabela tem as cinco colunas`, matriz.colunas === 5, `${matriz.colunas}`);
  // A escolha em primeiro plano (2026-11-26, prévia aprovada): eixo estreito e na
  // vertical, escolha com a maior fonte e a maior coluna, indicadores e meta menores.
  const larg = await page.evaluate(() => {
    const tab = document.querySelector('.tabela-execucao');
    const w = (c) => Math.round(tab.querySelector(`thead th.${c}`).getBoundingClientRect().width);
    const esc = tab.querySelector('td.celula-escolha .texto-celula');
    return { eixo: w('col-eixo'), escolha: w('col-escolha'), indicadores: w('col-indicadores'), meta: w('col-meta'),
      fonte: esc ? parseFloat(getComputedStyle(esc).fontSize) : 0,
      vertical: getComputedStyle(tab.querySelector('.celula-raia')).writingMode };
  });
  t(`${l} o eixo é estreito e na vertical, e a escolha é a coluna mais larga, com a maior fonte (≥ 17 px)`,
    larg.eixo <= 50 && larg.vertical === 'vertical-rl' && larg.escolha > 2.5 * larg.indicadores
    && larg.escolha > larg.meta && larg.fonte >= 17, JSON.stringify(larg));
  t(`${l} a síntese é a primeira raia`, matriz.raia1 === 'Síntese', String(matriz.raia1));
  t(`${l} mostra o indicador amarrado`, matriz.temKpi);
  t(`${l} mostra a frente que executa, com o projeto junto`, matriz.temFrente);
  t(`${l} o par meta × real segue a regra da tela de Metas`, matriz.temPar);
  t(`${l} e é o do ano em EXECUÇÃO, não o do último real lançado`,
    !/999/.test(matriz.texto), matriz.texto.slice(0, 160));
  t(`${l} meta batida sai em verde`, matriz.atingiu);
  t(`${l} tem seletor de horizonte`, matriz.seletor);
  t(`${l} a regra vem de SecaoMetas.metaReal, pelo ano pedido`,
    matriz.regra === '2027|80|85|true', matriz.regra);

  // O cabeçalho grudado. A prova é feita ROLADA até o fim: parada no topo, uma
  // tabela qualquer parece ter cabeçalho fixo, e o defeito só aparece depois de
  // umas centenas de pixels — que foi exatamente como ele chegou.
  const fixo = await page.evaluate(async () => {
    window.scrollTo(0, document.body.scrollHeight);
    await new Promise((r) => setTimeout(r, 200));
    const th = document.querySelector('.tabela-execucao thead th');
    const caixa = document.querySelector('.caixa-execucao');
    const tab = document.querySelector('.tabela-execucao');
    return {
      rolou: Math.round(window.scrollY),
      topoTh: Math.round(th.getBoundingClientRect().top),
      baseTopbar: Math.round(document.querySelector('.topbar').getBoundingClientRect().bottom),
      // Se a caixa voltar a rolar sozinha, o `sticky` gruda no topo DELA — que
      // sai da tela junto com a página — e o cabeçalho some sem erro nenhum.
      caixaRola: getComputedStyle(caixa).overflowY !== 'visible',
      // `separate` é o que torna o cabeçalho opaco: com `collapse` o texto das
      // células passa POR CIMA do fundo dele.
      colapso: getComputedStyle(tab).borderCollapse,
      rolaHorizontal: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  t(`${l} a página rolou de verdade antes de medir`, fixo.rolou > 300, `${fixo.rolou}`);
  t(`${l} o cabeçalho fica grudado logo abaixo da topbar`,
    fixo.topoTh === fixo.baseTopbar, JSON.stringify(fixo));
  t(`${l} a caixa não rola sozinha — senão o grudado sai com ela`,
    fixo.caixaRola === false, JSON.stringify(fixo));
  t(`${l} bordas separadas, para o cabeçalho ser opaco`,
    fixo.colapso === 'separate', fixo.colapso);
  t(`${l} e a página continua sem rolagem horizontal`, fixo.rolaHorizontal === false);

  // Os dois atalhos: a tabela é leitura, e o vínculo se faz na tela de origem.
  const atalhos = await page.evaluate(() => {
    const bs = [...document.querySelectorAll('#secao-cascata .como-amarrar [data-ir]')];
    return { alvos: bs.map((b) => b.dataset.ir),
      texto: document.querySelector('#secao-cascata .como-amarrar').textContent.replace(/\s+/g, ' ') };
  });
  t(`${l} o aviso leva às duas telas onde o vínculo se faz`,
    atalhos.alvos.join() === 'metas,projetos', JSON.stringify(atalhos.alvos));
  // O texto cita os rótulos EXATOS dos dois formulários — é instrução de "vá
  // ali e preencha isto". Quando o vínculo mudou de dono (projeto → frente), o
  // rótulo mudou junto, e esta prova é o que impede o aviso de seguir mandando
  // preencher um campo que não existe mais.
  t(`${l} e nomeia os campos exatos dos dois formulários`,
    /Escolhas da cascata que este indicador mede/.test(atalhos.texto)
    && /Escolha da Cascata que esta frente executa/.test(atalhos.texto), atalhos.texto.slice(0, 200));
  await page.evaluate(() =>
    document.querySelector('#secao-cascata .como-amarrar [data-ir="metas"]').click());
  await esperar(page, "!document.getElementById('secao-metas').classList.contains('d-none')", 10000);
  t(`${l} o atalho de Metas abre mesmo a tela de Metas`, true);

  await page.evaluate(async (m) => {
    await App.api(`/api/projetos/${m.prj}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    await App.api(`/api/indicadores/${m.ind}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    SecaoCascata.aba = 'escolhas';
    App.mostrarSecao('painel');
  }, massa);
}

/**
 * O rótulo da célula aberta da Cascata.
 *
 * Era "Síntese da célula (texto da matriz)" — vocabulário de quem CONSTRUIU a
 * cascata, não de quem a lê na reunião: "célula" é coordenada de tabela e
 * "texto da matriz" explica a engrenagem. O cliente pediu (2026-10-01) o nome
 * da linha no lugar dos dois, e é o que a prova prende: o cartão diz de que
 * decisão se trata sem obrigar a subir até o cabeçalho.
 */
async function provasRotuloCelula(page) {
  const l = '[desktop] Rótulo da célula da cascata:';

  await page.evaluate(() => { SecaoCascata.aba = 'escolhas'; App.mostrarSecao('cascata'); });
  const pintou = await esperar(page, "!!document.querySelector('.celula-cascata')", 15000);
  t(`${l} a matriz pinta`, pintou);
  if (!pintou) return;

  await page.evaluate(() => document.querySelector('.celula-cascata').click());
  const abriu = await esperar(page,
    "!!document.querySelector('#detalhe-celula .card-body .fw-bold')", 10000);
  t(`${l} clicar numa célula abre o detalhe`, abriu);
  if (!abriu) return;

  const m = await page.evaluate(() => {
    const det = document.getElementById('detalhe-celula');
    const driver = SecaoCascata.dados.drivers
      .find((d) => d.id == SecaoCascata.celulaAberta.driverId);
    return {
      primeiro: det.querySelector('.card-body .fw-bold').textContent.trim(),
      driver: driver ? driver.nome : null,
      // Os rótulos dos eixos não mudam: eles já nomeiam a abertura.
      segundo: [...det.querySelectorAll('.card-body .fw-bold')][1]?.textContent.trim() || null,
      vocabulario: /texto da matriz|da célula/i.test(det.textContent),
    };
  });
  t(`${l} o primeiro cartão é "Síntese — <linha>"`,
    m.primeiro === `Síntese — ${m.driver}`, JSON.stringify(m));
  t(`${l} sem "texto da matriz" nem "da célula" em lugar nenhum`,
    m.vocabulario === false, JSON.stringify(m));
  t(`${l} e as aberturas por eixo seguem como estavam`,
    /^Eixo · /.test(m.segundo || ''), String(m.segundo));

  // O formulário da célula: escolha e renúncia, e nada entre elas. A lista dos
  // fatores da SWOT saiu daqui (pedido do cliente, 2026-10-01) — ela empurrava
  // os dois campos que se vem escrever para fora da vista.
  await page.click('#detalhe-celula [data-editar-celula]');
  const abriuForm = await esperar(page,
    "document.getElementById('modal-form').classList.contains('show')"
    + " && !!document.querySelector('#modal-campos textarea')", 10000);
  t(`${l} o formulário da célula abre`, abriuForm);
  if (abriuForm) {
    const f = await page.evaluate(() => {
      const form = document.getElementById('modal-campos');
      return {
        campos: [...form.querySelectorAll('[name]')].map((e) => e.name),
        rotulos: [...form.querySelectorAll('.form-label, .linha-rotulo')]
          .map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      };
    });
    t(`${l} o formulário não tem mais o campo dos fatores`,
      !f.campos.includes('fatores')
      && !f.rotulos.some((r) => /Fatores que fundamentam/.test(r)), JSON.stringify(f));
    t(`${l} e continua com a escolha e a renúncia`,
      f.rotulos.some((r) => /^Escolha/.test(r)) && f.rotulos.some((r) => /^Renúncia/.test(r)),
      JSON.stringify(f.rotulos));
  }
  await fecharModal(page);

  await page.evaluate(() => { SecaoCascata.celulaAberta = null; App.mostrarSecao('painel'); });
}

/**
 * Excluir o que já está amarrado noutra tela — o aviso ANTES do clique.
 *
 * O que esta prova mede é a TELA. A recusa em si é regra de servidor e já tem
 * bateria própria em `funcional.sh` ("recusa excluir o fator do par que virou
 * ação"); repeti-la aqui só encheria o console de 400 deliberados, que o
 * `vigiar` conta como erro de página.
 *
 * A massa monta o caminho da trava que a tela sozinha NÃO enxergaria: um fator
 * do PESTEL promovido à SWOT, encaminhado e virado ação. Quem olhasse só o
 * `desdobramento_id` do fator pedido acharia os dois livres — e a promoção
 * continua sendo o caminho mais andado, mesmo depois de o PESTEL passar a
 * poder ir direto ao plano.
 */
async function provasExclusaoComVinculo(page) {
  const l = '[desktop] Exclusão com vínculo:';

  const massa = await page.evaluate(async () => {
    const plan = await App.planejamento();
    const ano = Diag.ano();
    const pestel = await App.api('/api/fatores', { planejamento_id: plan.id, etapa: 'PESTEL',
      categoria: 'ECONOMICO', descricao: 'Fator PESTEL de prova (vínculo)', ano });
    const prom = await App.api(`/api/fatores/${pestel.id}/promover`,
      { planejamento_id: plan.id, quadrante: 'AMEACA' });
    const solto = await App.api('/api/fatores', { planejamento_id: plan.id, etapa: 'SWOT',
      categoria: 'FORCA', descricao: 'Fator SWOT solto de prova (vínculo)', ano });
    const prj = await App.api('/api/projetos', { planejamento_id: plan.id, tipo: 'ESTRATEGICO',
      titulo: 'Projeto de prova (vínculo)', ano: 2027, responsavel: 'QA' });
    await App.api(`/api/fatores/${prom.id}/plano-acao`, { planejamento_id: plan.id, marcar: true });
    await App.api('/api/desdobramentos', {
      planejamento_id: plan.id, projeto_id: prj.id, iniciativa_nova: 'Frente de prova (vínculo)',
      o_que: 'Ação de prova (vínculo)', como: 'x', quem: 'QA', prioridade: 'MEDIA',
      status: 'NAO_INICIADO', progresso: 0, recorrencia: 'NENHUMA',
      data_inicio: '2027-01-01', data_fim: '2027-12-31', fator_id: prom.id,
    });
    return { plan: plan.id, ano, pestel: pestel.id, prom: prom.id, solto: solto.id, prj: prj.id };
  });

  // A trava sai da mesma consulta da recusa, e cobre o promovido E a origem.
  const trava = await page.evaluate(async (m) => {
    const pestel = await App.api(`/api/fatores?planejamento_id=${m.plan}&etapa=PESTEL&ano=${m.ano}`);
    const swot = await App.api(`/api/fatores?planejamento_id=${m.plan}&etapa=SWOT&ano=${m.ano}`);
    const acha = (lista, id) => lista.find((f) => f.id == id) || {};
    return {
      promovido: acha(swot, m.prom).acao_trava,
      origem: acha(pestel, m.pestel).acao_trava,
      solto: acha(swot, m.solto).acao_trava,
    };
  }, massa);
  t(`${l} o fator promovido que virou ação vem travado`,
    /Ação de prova \(vínculo\)/.test(trava.promovido || ''), String(trava.promovido));
  t(`${l} a ORIGEM no PESTEL também — o DELETE dela leva o promovido`,
    /Ação de prova \(vínculo\)/.test(trava.origem || ''), String(trava.origem));
  t(`${l} fator sem ação NÃO vem travado`, !trava.solto, String(trava.solto));

  // A tela obedece à trava: desabilita, tira a ação do botão e diz o porquê.
  for (const [secao, alvo, rotulo] of [['swot', 'prom', 'SWOT'], ['pestel', 'pestel', 'PESTEL']]) {
    await page.evaluate((s) => App.mostrarSecao(s), secao);
    // Espera o CARTÃO da massa, não um cartão qualquer: `percorrer` já pintou
    // estas seções no início da bateria, e um seletor genérico casaria com a
    // pintura velha — de antes de o fator existir.
    await esperar(page,
      `!!document.querySelector('#secao-${secao} [data-card-fator="${massa[alvo]}"]')`, 15000);
    const b = await page.evaluate((x) => {
      const btn = document.querySelector(
        `#secao-${x.secao} [data-card-fator="${x.id}"] .btn-outline-danger`);
      if (!btn) return null;
      return {
        off: btn.disabled,
        semAcao: !btn.hasAttribute('data-excluir'),
        motivo: /Exclua a ação em Projetos/.test(btn.title),
        // Sem ponteiro o navegador não mostra `title` nenhum, e o Bootstrap o
        // desliga em todo `.btn:disabled` — o botão ficaria cinzento e mudo.
        ponteiro: getComputedStyle(btn).pointerEvents,
      };
    }, { secao, id: massa[alvo] });
    t(`${l} ${rotulo} desabilita o × travado, sem ação pendurada`,
      !!b && b.off === true && b.semAcao === true, JSON.stringify(b));
    t(`${l} ${rotulo} diz o motivo e o que fazer, com o ponteiro alcançando`,
      !!b && b.motivo === true && b.ponteiro === 'auto', JSON.stringify(b));
  }
  const controle = await page.evaluate((m) => {
    const btn = document.querySelector(`#secao-swot [data-card-fator="${m.solto}"] .btn-outline-danger`);
    return btn ? !btn.disabled && btn.hasAttribute('data-excluir') : null;
  }, massa);
  t(`${l} o × do fator sem vínculo continua ativo`, controle === true, String(controle));

  // As contagens que alimentam o `confirm()` vêm das listagens que já existem.
  const contagens = await page.evaluate(async (m) => {
    const c = await App.api(`/api/cascata?planejamento_id=${m.plan}`);
    const p = await App.api(`/api/projetos?planejamento_id=${m.plan}`);
    const i = await App.api(`/api/investimentos?planejamento_id=${m.plan}`);
    const proj = p.find((x) => x.id == m.prj) || {};
    return {
      escolha: c.escolhas.length ? 'comentarios' in c.escolhas[0] : null,
      projeto: 'investimentos_vinculados' in proj && 'comentarios' in proj,
      acoes: (proj.desdobramentos || []).length,
      invest: i.investimentos.length ? 'comentarios' in i.investimentos[0] : null,
    };
  }, massa);
  t(`${l} a escolha da cascata traz os comentários`, contagens.escolha !== false);
  t(`${l} o projeto traz investimentos soltos e comentários`, contagens.projeto === true);
  t(`${l} o projeto traz as ações que saem junto`, contagens.acoes === 1, `${contagens.acoes}`);
  t(`${l} o investimento traz os comentários`, contagens.invest !== false);

  // A frase: separa o que SAI do que fica sem o vínculo, e some quando não há
  // vínculo nenhum — "Sai junto: ." é pior que não dizer nada.
  const frases = await page.evaluate(() => ({
    vazia: Vinculos.aviso('Excluir?', { some: [Vinculos.quantos(0, 'comentário', 'comentários')] }),
    cheia: Vinculos.aviso('Excluir?', {
      some: [Vinculos.quantos(3, 'comentário', 'comentários'), Vinculos.quantos(2, 'ação', 'ações')],
      solta: [Vinculos.quantos(1, 'investimento', 'investimentos')],
    }),
    singular: Vinculos.quantos(1, 'voz da sala', 'vozes da sala'),
  }));
  t(`${l} sem vínculo a frase é só a pergunta`, frases.vazia === 'Excluir?', frases.vazia);
  t(`${l} separa o que sai do que fica sem o vínculo`,
    /Sai junto: 3 comentários e 2 ações\./.test(frases.cheia)
    && /Continua existindo, sem o vínculo: 1 investimento\./.test(frases.cheia), frases.cheia);
  t(`${l} o singular é respeitado`, frases.singular === '1 voz da sala', frases.singular);

  // Limpeza, nesta ordem: a ação é quem trava o resto.
  await page.evaluate(async (m) => {
    await App.api(`/api/projetos/${m.prj}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    for (const id of [m.pestel, m.solto]) {
      await App.api(`/api/fatores/${id}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    }
    App.mostrarSecao('painel');
  }, massa);
}

/**
 * PESTEL e Porter indo DIRETO ao plano de ação.
 *
 * Até 2026-08 o servidor recusava com "só fatores da SWOT vão ao plano de
 * ação", e a fila só sabia dizer `origem: 'SWOT'`. A regra caiu por decisão do
 * cliente, e o que precisa ficar provado é a corrente inteira: o encaminhamento
 * é aceito, a fila declara a ETAPA (para o selo saber o rótulo), a ação criada
 * FECHA o vínculo pelo mesmo `fator_id` — e as duas recusas que não mudaram
 * (desmarcar e excluir depois da ação) continuam de pé.
 *
 * O fechamento do vínculo é o ponto que mais importa: era ele que o filtro
 * `etapa = 'SWOT'` do ProjetoController deixava passar em silêncio. Sem ele o
 * fator ficaria "aguardando ação" para sempre numa fila da qual já saiu.
 */
async function provasPlanoDiretoAnalise(page) {
  const l = '[desktop] Plano de ação direto:';

  const massa = await page.evaluate(async () => {
    const plan = await App.planejamento();
    const ano = Diag.ano();
    const pestel = await App.api('/api/fatores', { planejamento_id: plan.id, etapa: 'PESTEL',
      categoria: 'LEGAL', descricao: 'Fator PESTEL de prova (direto)', ano });
    const porter = await App.api('/api/fatores', { planejamento_id: plan.id, etapa: 'PORTER',
      categoria: 'SUBSTITUTOS', descricao: 'Fator Porter de prova (direto)', ano });
    // Sem promoção à SWOT no meio: é exatamente isso que se quer provar.
    const ida = await App.api(`/api/fatores/${pestel.id}/plano-acao`,
      { planejamento_id: plan.id, marcar: true }).then(() => true).catch((e) => e.message);
    await App.api(`/api/fatores/${porter.id}/plano-acao`, { planejamento_id: plan.id, marcar: true });
    return { plan: plan.id, ano, pestel: pestel.id, porter: porter.id, ida };
  });
  t(`${l} o PESTEL é aceito no plano sem passar pela SWOT`, massa.ida === true, String(massa.ida));

  const fila = await page.evaluate(async (m) => {
    const linhas = await App.api(`/api/fatores/aguardando-acao?planejamento_id=${m.plan}`);
    const acha = (id) => linhas.find((x) => x.id == id) || {};
    return { pestel: acha(m.pestel).origem, porter: acha(m.porter).origem };
  }, massa);
  t(`${l} a fila declara a etapa, não o literal SWOT`,
    fila.pestel === 'PESTEL' && fila.porter === 'PORTER', JSON.stringify(fila));

  // O selo do card lê o catálogo da etapa: PESTEL/Porter têm categorias em
  // tuplas e a SWOT tem quadrantes. Um `if` a mais em cada tela era o caminho
  // para os rótulos divergirem, como já aconteceu com a Coleta.
  const selos = await page.evaluate(() => ({
    pestel: SecaoProjetos.rotuloCategoria('PESTEL', 'LEGAL'),
    porter: SecaoProjetos.rotuloCategoria('PORTER', 'PODER_CLIENTES'),
    swot: SecaoProjetos.rotuloCategoria('SWOT', 'AMEACA'),
    etapa: SecaoProjetos.rotuloEtapa('PORTER'),
    cor: SecaoProjetos.corCategoria('SWOT', 'FORCA'),
  }));
  t(`${l} o rótulo da categoria sai do catálogo de cada etapa`,
    selos.pestel === 'Legal' && selos.porter === 'Poder dos Clientes' && selos.swot === 'Ameaça',
    JSON.stringify(selos));
  t(`${l} Porter é sobrenome, não sigla, e a cor acompanha`,
    selos.etapa === 'Porter' && selos.cor === '#007a45', JSON.stringify(selos));

  // O botão do card do PESTEL — é a porta pela qual o usuário passa.
  await page.evaluate(() => App.mostrarSecao('pestel'));
  await esperar(page,
    `!!document.querySelector('#secao-pestel [data-card-fator="${massa.pestel}"]')`, 15000);
  const botao = await page.evaluate((id) => {
    const card = document.querySelector(`#secao-pestel [data-card-fator="${id}"]`);
    return card ? !!card.querySelector('[data-tirar-acao]') : null;
  }, massa.pestel);
  t(`${l} o card do PESTEL mostra o selo "Aguardando ação"`, botao === true, String(botao));

  // A ação criada fecha o vínculo — o filtro por etapa saiu do ProjetoController.
  const vinculo = await page.evaluate(async (m) => {
    const prj = await App.api('/api/projetos', { planejamento_id: m.plan, tipo: 'ESTRATEGICO',
      titulo: 'Projeto de prova (direto)', ano: 2027, responsavel: 'QA' });
    await App.api('/api/desdobramentos', {
      planejamento_id: m.plan, projeto_id: prj.id, iniciativa_nova: 'Frente de prova (direto)',
      o_que: 'Ação de prova (direto)', como: 'x', quem: 'QA', prioridade: 'MEDIA',
      status: 'NAO_INICIADO', progresso: 0, recorrencia: 'NENHUMA',
      data_inicio: '2027-01-01', data_fim: '2027-12-31', fator_id: m.pestel,
    });
    const lista = await App.api(`/api/fatores?planejamento_id=${m.plan}&etapa=PESTEL&ano=${m.ano}`);
    const f = lista.find((x) => x.id == m.pestel) || {};
    const fila = await App.api(`/api/fatores/aguardando-acao?planejamento_id=${m.plan}`);
    const desmarcar = await App.api(`/api/fatores/${m.pestel}/plano-acao`,
      { planejamento_id: m.plan, marcar: false }).then(() => 'passou').catch((e) => e.message);
    const excluir = await App.api(`/api/fatores/${m.pestel}/excluir`,
      { planejamento_id: m.plan }).then(() => 'passou').catch((e) => e.message);
    return { prj: prj.id, ligou: f.desdobramento_id, titulo: f.acao_titulo, trava: f.acao_trava,
      naFila: fila.some((x) => x.id == m.pestel), desmarcar, excluir };
  }, massa);
  t(`${l} a ação fecha o vínculo do fator do PESTEL`,
    !!vinculo.ligou && vinculo.titulo === 'Ação de prova (direto)', JSON.stringify(vinculo));
  t(`${l} e ele sai da fila de aguardando`, vinculo.naFila === false, String(vinculo.naFila));
  t(`${l} desmarcar depois da ação continua recusado`,
    /já virou uma ação/.test(vinculo.desmarcar), vinculo.desmarcar);
  t(`${l} excluir o fator preso continua recusado, dizendo a ação`,
    /Ação de prova \(direto\)/.test(vinculo.excluir), vinculo.excluir);

  await page.evaluate(async (m) => {
    await App.api(`/api/projetos/${m.prj}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    for (const id of [m.pestel, m.porter]) {
      await App.api(`/api/fatores/${id}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    }
    App.mostrarSecao('painel');
  }, { ...massa, prj: vinculo.prj });
}

/**
 * A Análise de Cenário indo ao plano de ação — a quarta origem da mesma fila.
 *
 * O cenário NÃO é fator: `cenario_item` é outra tabela, com colunas de
 * encaminhamento próprias e rota própria. O que se prova aqui é que, apesar
 * disso, o comportamento visível é o mesmo das outras três — mesmo selo, mesma
 * fila, mesmas recusas — porque é isso que faz o gesto ser aprendido uma vez só.
 *
 * O ponto mais frágil é a CHAVE da fila: `cenario_item` e `fator` numeram
 * separado, e sem prefixo por origem dois registros diferentes ocupariam a
 * mesma linha — o "Virar ação" abriria a pendência errada, sem erro nenhum.
 */
async function provasCenarioPlanoAcao(page) {
  const l = '[desktop] Cenário no plano de ação:';

  const massa = await page.evaluate(async () => {
    const plan = await App.planejamento();
    const ano = Diag.ano();
    const item = await App.api('/api/cenario', { planejamento_id: plan.id, ano,
      tipo: 'TENDENCIA', ordem: 0, descricao: 'Item de cenário de prova (plano)' });
    const ida = await App.api(`/api/cenario/${item.id}/plano-acao`,
      { planejamento_id: plan.id, marcar: true }).then(() => true).catch((e) => e.message);
    return { plan: plan.id, ano, item: item.id, ida };
  });
  t(`${l} o item é aceito no plano de ação`, massa.ida === true, String(massa.ida));

  const fila = await page.evaluate(async (m) => {
    const linhas = await App.api(`/api/cenario/aguardando-acao?planejamento_id=${m.plan}`);
    const meu = linhas.find((x) => x.id == m.item) || {};
    return { origem: meu.origem, categoria: meu.categoria, texto: meu.texto };
  }, massa);
  t(`${l} a fila declara a origem e o tipo`,
    fila.origem === 'CENARIO' && fila.categoria === 'TENDENCIA', JSON.stringify(fila));

  // A chave por origem: sem o prefixo, item de cenário e fator de mesmo id
  // disputariam a mesma linha da fila.
  await page.evaluate(() => App.mostrarSecao('projetos'));
  await esperar(page,
    `!!document.querySelector('#secao-projetos [data-virar-acao="n${massa.item}"]')`, 15000);
  const naFila = await page.evaluate((m) => {
    const b = document.querySelector(`#secao-projetos [data-virar-acao="n${m.item}"]`);
    const linha = b?.closest('.d-flex')?.parentElement || b?.parentElement;
    return { achou: !!b, selo: /Cenário · Tendência/.test(linha?.textContent || '') };
  }, massa);
  t(`${l} a pendência entra na fila com chave própria da origem`, naFila.achou === true);
  t(`${l} e o selo diz "Cenário · Tendência"`, naFila.selo === true, JSON.stringify(naFila));

  // O selo do card, na própria seção do cenário.
  await page.evaluate(() => App.mostrarSecao('cenario'));
  await esperar(page,
    `!!document.querySelector('#secao-cenario [data-card-fator="${massa.item}"]')`, 15000);
  const card = await page.evaluate((m) => {
    const c = document.querySelector(`#secao-cenario [data-card-fator="${m.item}"]`);
    return c ? !!c.querySelector('[data-tirar-acao]') : null;
  }, massa);
  t(`${l} o card do cenário mostra o selo "Aguardando ação"`, card === true, String(card));

  // A ação fecha o vínculo pelo `cenario_item_id`, e as duas recusas valem.
  const vinculo = await page.evaluate(async (m) => {
    const prj = await App.api('/api/projetos', { planejamento_id: m.plan, tipo: 'ESTRATEGICO',
      titulo: 'Projeto de prova (cenário)', ano: 2027, responsavel: 'QA' });
    await App.api('/api/desdobramentos', {
      planejamento_id: m.plan, projeto_id: prj.id, iniciativa_nova: 'Frente de prova (cenário)',
      o_que: 'Ação de prova (cenário)', como: 'x', quem: 'QA', prioridade: 'MEDIA',
      status: 'NAO_INICIADO', progresso: 0, recorrencia: 'NENHUMA',
      data_inicio: '2027-01-01', data_fim: '2027-12-31', cenario_item_id: m.item,
    });
    const lista = await App.api(`/api/cenario?planejamento_id=${m.plan}&ano=${m.ano}`);
    const i = lista.find((x) => x.id == m.item) || {};
    const fila = await App.api(`/api/cenario/aguardando-acao?planejamento_id=${m.plan}`);
    const desmarcar = await App.api(`/api/cenario/${m.item}/plano-acao`,
      { planejamento_id: m.plan, marcar: false }).then(() => 'passou').catch((e) => e.message);
    const excluir = await App.api(`/api/cenario/${m.item}/excluir`,
      { planejamento_id: m.plan }).then(() => 'passou').catch((e) => e.message);
    return { prj: prj.id, ligou: i.desdobramento_id, titulo: i.acao_titulo,
      naFila: fila.some((x) => x.id == m.item), desmarcar, excluir };
  }, massa);
  t(`${l} a ação fecha o vínculo pelo cenario_item_id`,
    !!vinculo.ligou && vinculo.titulo === 'Ação de prova (cenário)', JSON.stringify(vinculo));
  t(`${l} e o item sai da fila de aguardando`, vinculo.naFila === false, String(vinculo.naFila));
  t(`${l} desmarcar depois da ação é recusado`,
    /já virou uma ação/.test(vinculo.desmarcar), vinculo.desmarcar);
  t(`${l} excluir o item preso é recusado, dizendo a ação`,
    /Ação de prova \(cenário\)/.test(vinculo.excluir), vinculo.excluir);

  // A tela obedece à trava, como no fator: × desabilitado e sem ação pendurada.
  await page.evaluate(() => App.mostrarSecao('cenario'));
  await esperar(page,
    `!!document.querySelector('#secao-cenario [data-card-fator="${massa.item}"] [data-ir-acao]')`,
    15000);
  const x = await page.evaluate((m) => {
    const btn = document.querySelector(
      `#secao-cenario [data-card-fator="${m.item}"] .btn-outline-danger`);
    return btn ? { off: btn.disabled, semAcao: !btn.hasAttribute('data-excluir'),
      motivo: /Exclua a ação em Projetos/.test(btn.title),
      ponteiro: getComputedStyle(btn).pointerEvents } : null;
  }, massa);
  t(`${l} o × travado fica desabilitado e sem ação pendurada`,
    !!x && x.off === true && x.semAcao === true, JSON.stringify(x));
  t(`${l} e diz o motivo com o ponteiro alcançando`,
    !!x && x.motivo === true && x.ponteiro === 'auto', JSON.stringify(x));

  // Apagada a ação, a FK SET NULL devolve o item para a fila sozinho — é o que
  // torna o "exclua a ação em Projetos" um conselho que funciona de verdade.
  const voltou = await page.evaluate(async (m) => {
    await App.api(`/api/projetos/${m.prj}/excluir`, { planejamento_id: m.plan });
    const lista = await App.api(`/api/cenario?planejamento_id=${m.plan}&ano=${m.ano}`);
    const i = lista.find((x) => x.id == m.item) || {};
    const fila = await App.api(`/api/cenario/aguardando-acao?planejamento_id=${m.plan}`);
    return { ligou: i.desdobramento_id, naFila: fila.some((x) => x.id == m.item) };
  }, { ...massa, prj: vinculo.prj });
  t(`${l} apagada a ação, o item volta sozinho para a fila`,
    !voltou.ligou && voltou.naFila === true, JSON.stringify(voltou));

  await page.evaluate(async (m) => {
    await App.api(`/api/cenario/${m.item}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    App.mostrarSecao('painel');
  }, massa);
}

/**
 * Ação em DATAS ESPECÍFICAS (pedido do cliente, 2026-11-09): o treinamento que
 * acontece em abril e de novo em agosto, e em mais nenhuma data.
 *
 * O que estas provas guardam, e que quebra calado:
 *
 * - **Qual data manda.** É a primeira EM ABERTO, não a mais próxima de hoje. A
 *   rotina semanal faz o contrário — `Recorrencia::reagendar` pula as
 *   ocorrências perdidas —, e copiar aquele comportamento para cá apagaria em
 *   silêncio um compromisso que alguém marcou a dedo. Com abril vencido e não
 *   concluído, a ação segue cobrando abril.
 * - **Concluir uma data não encerra a ação**: ela reabre na seguinte, zerada.
 *   Só quando não sobra nenhuma é que conclui de vez.
 * - **`concluido_em` é por período**, e salvar outro campo não o desfaz.
 *   Sem isto, corrigir o "Como?" ressuscitaria o treinamento de abril.
 *
 * As datas vão de PROPÓSITO em 2026, já vencidas: é o caso que o cliente
 * descreveu e o único em que o "não pula" se pode medir.
 */
async function provasDatasAvulsas(page) {
  const l = '[desktop] Datas avulsas:';
  const ABR = { data_inicio: '2026-04-01', data_fim: '2026-04-30' };
  const AGO = { data_inicio: '2026-08-01', data_fim: '2026-08-30' };

  const massa = await page.evaluate(async (datas) => {
    const plan = await App.planejamento();
    const prj = await App.api('/api/projetos', { planejamento_id: plan.id,
      titulo: 'Projeto de prova (datas avulsas)', ano: 2027, responsavel: 'QA' });
    const ini = await App.api('/api/iniciativas',
      { planejamento_id: plan.id, projeto_id: prj.id, titulo: 'Frente de prova (datas)' });
    const base = {
      planejamento_id: plan.id, projeto_id: prj.id, iniciativa_id: ini.id,
      o_que: 'Treinamento de prova', como: 'Turma por filial', quem: 'QA',
      prioridade: 'MEDIA', progresso: 0, recorrencia: 'DATAS',
      // FORA de ordem de propósito: quem digita não ordena, e é o servidor que
      // tem de saber que abril vem antes de agosto.
      periodos: [datas.AGO, datas.ABR],
    };
    const acao = await App.api('/api/desdobramentos', { ...base, status: 'NAO_INICIADO' });
    return { plan: plan.id, prj: prj.id, ini: ini.id, acao: acao.id, base };
  }, { ABR, AGO });

  // Lê a ação pela mesma rota da tela: é o `periodos` que a pintura consome.
  const ler = () => page.evaluate(async (m) => {
    const r = await App.api(`/api/projetos?planejamento_id=${m.plan}`, null, 'GET');
    const prj = (r.projetos || r).find((x) => x.id == m.prj);
    const a = (prj?.desdobramentos || []).find((x) => x.id == m.acao) || {};
    return {
      inicio: a.data_inicio, fim: a.data_fim, status: a.status, progresso: a.progresso,
      periodos: (a.periodos || []).map((p) => `${p.data_fim}${p.concluido_em ? '✓' : ''}`),
      resumo: SecaoProjetos.resumoDatas(a),
    };
  }, massa);

  const criada = await ler();
  t(`${l} a lista chega ordenada por vencimento, não como foi digitada`,
    JSON.stringify(criada.periodos) === JSON.stringify(['2026-04-30', '2026-08-30']),
    JSON.stringify(criada.periodos));
  t(`${l} a ação aponta para a primeira data em aberto`,
    criada.inicio === ABR.data_inicio && criada.fim === ABR.data_fim, JSON.stringify(criada));
  // Vencida e não concluída: ATRASADA, e não "pulada" para agosto — é a
  // decisão do cliente, e o contrário seria perder a cobrança de abril.
  t(`${l} abril vencido continua sendo cobrado, atrasado`,
    criada.status === 'ATRASADO', JSON.stringify(criada));
  t(`${l} a tela diz qual data é e quantas são`,
    criada.resumo === '1ª de 2', String(criada.resumo));

  // Salvar OUTRO campo não pode mexer no prazo nem na lista.
  const texto = await page.evaluate(async (m) => {
    await App.api(`/api/desdobramentos/${m.acao}`,
      { ...m.base, status: 'EM_ANDAMENTO', como: 'Turma por filial, com prova ao fim' });
    return true;
  }, massa).then(ler);
  t(`${l} corrigir o texto não mexe na data nem na lista`,
    texto.fim === ABR.data_fim
      && JSON.stringify(texto.periodos) === JSON.stringify(criada.periodos),
    JSON.stringify(texto));

  // ── A conclusão, pelos DOIS caminhos ──────────────────────────────────────
  // O formulário conclui abril; a barra de progresso conclui agosto. Os dois
  // passam pela mesma regra, e um `UPDATE` cru em qualquer um deles faria a
  // ação "concluir" sem nunca reabrir.
  const r1 = await page.evaluate((m) => App.api(`/api/desdobramentos/${m.acao}`,
    { ...m.base, status: 'CONCLUIDO' }), massa);
  const depois1 = await ler();
  t(`${l} concluída pelo formulário, a ação reabre em agosto`,
    r1.reagendada_para === AGO.data_fim && depois1.fim === AGO.data_fim
      && depois1.inicio === AGO.data_inicio, JSON.stringify({ r1, depois1 }));
  t(`${l} abril fica marcado como feito e agosto segue em aberto`,
    JSON.stringify(depois1.periodos) === JSON.stringify(['2026-04-30✓', '2026-08-30']),
    JSON.stringify(depois1.periodos));
  t(`${l} e ela reabre zerada, não concluída`,
    depois1.progresso === 0 && depois1.status !== 'CONCLUIDO', JSON.stringify(depois1));
  t(`${l} a tela passa a dizer a segunda data`,
    depois1.resumo === '2ª de 2 (1 concluída)', String(depois1.resumo));

  const r2 = await page.evaluate((m) => App.api(`/api/desdobramentos/${m.acao}/progresso`,
    { planejamento_id: m.plan, progresso: 100, concluir: true }), massa);
  const depois2 = await ler();
  t(`${l} concluída a última data, a ação conclui de vez`,
    !r2.reagendada_para && depois2.status === 'CONCLUIDO' && depois2.progresso === 100,
    JSON.stringify({ r2, depois2 }));
  t(`${l} e as duas datas ficam registradas como feitas`,
    JSON.stringify(depois2.periodos) === JSON.stringify(['2026-04-30✓', '2026-08-30✓'])
      && depois2.resumo === '2 de 2 concluídas', JSON.stringify(depois2));

  // ── O que a lista NÃO aceita ──────────────────────────────────────────────
  // Lista vazia tiraria a ação do atraso, dos avisos e do prazo do projeto sem
  // nada na tela dizer isso; data repetida é engano de quem digitou, e removê-la
  // calado esconderia o engano em vez de resolvê-lo.
  const recusas = await page.evaluate(async (m) => {
    const tentar = (periodos) => App.api(`/api/desdobramentos/${m.acao}`,
      { ...m.base, status: 'EM_ANDAMENTO', periodos }).then(() => 'passou').catch((e) => e.message);
    return { vazia: await tentar([]), repetida: await tentar([m.base.periodos[0], m.base.periodos[0]]) };
  }, massa);
  t(`${l} ação em datas específicas sem data nenhuma é recusada`,
    /ao menos uma data/.test(recusas.vazia), recusas.vazia);
  t(`${l} data repetida é recusada, não removida calada`,
    /duas datas iguais/.test(recusas.repetida), recusas.repetida);

  // ── O formulário ──────────────────────────────────────────────────────────
  // Data já cumprida não se edita nem some pelo ×: mudar a data de um
  // treinamento que aconteceu é reescrever o passado.
  await page.evaluate(() => App.mostrarSecao('projetos'));
  await esperar(page, "!document.getElementById('secao-projetos').classList.contains('d-none')", 15000);
  // O modal recebe a AÇÃO, não o id dela — e tem de ser a lida da API agora,
  // com os `periodos` e o `concluido_em` que a trava da linha consome.
  await page.evaluate(async (m) => {
    const r = await App.api(`/api/projetos?planejamento_id=${m.plan}`, null, 'GET');
    const prj = (r.projetos || r).find((x) => x.id == m.prj);
    const acao = (prj?.desdobramentos || []).find((x) => x.id == m.acao);
    SecaoProjetos.modalDesdobramento(m.prj, acao, acao.iniciativa_id);
  }, massa);
  const abriu = await esperar(page, "!!document.querySelector('.lista-periodos')", 8000);
  t(`${l} o formulário abre com a lista de datas`, abriu);
  if (abriu) {
    const linhas = await page.evaluate(() => [...document.querySelectorAll('.periodo-linha')].map((ln) => ({
      ini: ln.querySelector('[data-periodo-inicio]')?.value,
      fim: ln.querySelector('[data-periodo-fim]')?.value,
      travada: !!ln.querySelector('[data-periodo-fim]')?.disabled,
      semX: !ln.querySelector('[data-remove-periodo]'),
    })));
    t(`${l} as duas datas vêm preenchidas`,
      linhas.length === 2 && linhas[0].fim === ABR.data_fim && linhas[1].fim === AGO.data_fim,
      JSON.stringify(linhas));
    t(`${l} data já cumprida vem travada e sem o × que a apaga`,
      linhas.every((x) => x.travada && x.semX), JSON.stringify(linhas));
    // O + acrescenta linha, e a nova nasce editável.
    const aoAdicionar = await page.evaluate(() => {
      document.querySelector('[data-add-periodo]').click();
      const todas = document.querySelectorAll('.periodo-linha');
      const nova = todas[todas.length - 1];
      return { total: todas.length, editavel: !nova.querySelector('[data-periodo-fim]').disabled,
        temX: !!nova.querySelector('[data-remove-periodo]') };
    });
    t(`${l} "+ Adicionar data" abre uma linha nova e editável`,
      aoAdicionar.total === 3 && aoAdicionar.editavel && aoAdicionar.temX,
      JSON.stringify(aoAdicionar));
    await page.evaluate(() => Modal.bsModal.hide());
    await esperar(page, "!document.getElementById('modal-form').classList.contains('show')", 5000);
  }

  // ── A ação LEGADA em "não se repete" ──────────────────────────────────────
  // A migração converte quem tem fim previsto; quem não tem fica em NENHUMA no
  // banco, e é a TELA que faz a transferência ao abrir. Sem isso o select — que
  // não oferece mais a opção — cairia na primeira da lista levando a ação junto,
  // sem ninguém pedir, e o período dela sumiria da vista.
  const legada = await page.evaluate(async (m) => {
    const acao = await App.api('/api/desdobramentos', {
      planejamento_id: m.plan, projeto_id: m.prj, iniciativa_id: m.ini,
      o_que: 'Ação legada de prova', como: 'x', quem: 'QA', prioridade: 'MEDIA',
      status: 'NAO_INICIADO', progresso: 0,
      // O modo antigo, que a API ainda aceita para não quebrar integração.
      recorrencia: 'NENHUMA', data_inicio: '2027-06-01', data_fim: '2027-06-30',
    });
    const r = await App.api(`/api/projetos?planejamento_id=${m.plan}`, null, 'GET');
    const prj = (r.projetos || r).find((x) => x.id == m.prj);
    const dd = (prj?.desdobramentos || []).find((x) => x.id == acao.id);
    SecaoProjetos.modalDesdobramento(m.prj, dd, dd.iniciativa_id);
    return { gravada: dd.recorrencia, id: acao.id };
  }, massa);
  t(`${l} a API ainda aceita o modo antigo, para não quebrar integração`,
    legada.gravada === 'NENHUMA', JSON.stringify(legada));
  // Esperar pelo TEXTO desta ação, e não por `.lista-periodos`: o modal
  // anterior continua no DOM depois de escondido, e a espera genérica voltava
  // na hora medindo as linhas DELE — a prova lia três datas onde há uma.
  if (await esperar(page,
    "document.getElementById('campo-o_que')?.value === 'Ação legada de prova'", 8000)) {
    const naTela = await page.evaluate(() => ({
      modo: document.getElementById('campo-recorrencia').value,
      linhas: [...document.querySelectorAll('.periodo-linha')].map((ln) => ({
        ini: ln.querySelector('[data-periodo-inicio]')?.value,
        fim: ln.querySelector('[data-periodo-fim]')?.value,
      })),
    }));
    t(`${l} ação legada abre como datas específicas, com o período dela na lista`,
      naTela.modo === 'DATAS' && naTela.linhas.length === 1
        && naTela.linhas[0].ini === '2027-06-01' && naTela.linhas[0].fim === '2027-06-30',
      JSON.stringify(naTela));
    // E salvar a converte de vez: a tela não manda mais NENHUMA em caso nenhum.
    await page.click('#modal-salvar');
    await esperar(page, "!document.getElementById('modal-form').classList.contains('show')", 8000);
    const depoisDeSalvar = await page.evaluate(async (m) => {
      const r = await App.api(`/api/projetos?planejamento_id=${m.plan}`, null, 'GET');
      const prj = (r.projetos || r).find((x) => x.id == m.prj);
      const dd = (prj?.desdobramentos || []).find((x) => x.id == m.legada);
      return { modo: dd?.recorrencia, fim: dd?.data_fim,
        periodos: (dd?.periodos || []).map((p) => p.data_fim) };
    }, { ...massa, legada: legada.id });
    t(`${l} e salvá-la a converte de vez, sem perder a data`,
      depoisDeSalvar.modo === 'DATAS' && depoisDeSalvar.fim === '2027-06-30'
        && JSON.stringify(depoisDeSalvar.periodos) === JSON.stringify(['2027-06-30']),
      JSON.stringify(depoisDeSalvar));
  }

  await page.evaluate(async (m) => {
    await App.api(`/api/projetos/${m.prj}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    App.mostrarSecao('painel');
  }, massa);
}

/**
 * Arrastar os cartões do cenário para ordenar (pedido do cliente, 2026-11-04).
 *
 * O que estas provas guardam, e que quebra calado: o arraste mexer SÓ na tela.
 * A ordem é `cenario_item.ordem`, e a leitura é `ORDER BY tipo, ordem, id` — se
 * a gravação não acontecer, a tela fica certa até o F5 e ninguém percebe na
 * hora. Por isso toda prova aqui compara a tela com o que a API devolve.
 */
/**
 * Arrastar para ordenar os cartões de FATOR — PESTEL, Porter e SWOT
 * (pedido do cliente, 2026-11-05).
 *
 * As três telas compartilham o componente, então o que pode faltar em uma e
 * não na outra é a LIGAÇÃO: por isso a prova passa pelas três, e não por uma
 * só. E guarda a armadilha da coluna `ordem` recém-criada: fator novo com
 * `ordem = 0` saltaria para o topo de uma categoria já arrastada.
 */
async function provasOrdenarFatores(page) {
  const l = '[desktop] Ordenar fatores:';
  const telas = [
    ['pestel', 'PESTEL', 'ECONOMICO'],
    ['porter', 'PORTER', 'RIVALIDADE'],
    ['swot', 'SWOT', 'FORCA'],
  ];

  for (const [secao, etapa, cat] of telas) {
    // Massa própria da prova: três cartões na categoria, para o arraste ter
    // para onde ir sem depender do que a base já tinha.
    const massa = await page.evaluate(async (x) => {
      const plan = await App.planejamento();
      const ano = Diag.ano();
      const ids = [];
      for (const n of ['A', 'B', 'C']) {
        const f = await App.api('/api/fatores', { planejamento_id: plan.id, ano,
          etapa: x.etapa, categoria: x.cat, descricao: `Ordem de prova ${x.etapa} ${n}` });
        ids.push(f.id);
      }
      return { plan: plan.id, ano, ids };
    }, { etapa, cat });

    // A tela precisa estar SEM FILTRO: a busca da análise vive em `Diag.busca`
    // e sobrevive à troca de seção, então um termo deixado por outra prova
    // esconde cartões com `d-none` — e aí o terceiro cartão da coluna é um
    // invisível, cuja caixa o Playwright devolve como `null`. Foi assim que
    // esta prova derrubou a bateria inteira na primeira execução.
    await page.evaluate((e) => { Diag.busca[e] = ''; }, etapa);
    await page.evaluate((s) => App.mostrarSecao(s), secao);
    const sel = `#secao-${secao} [data-coluna-categoria="${cat}"] .corpo-coluna .cartao-ordenavel`;
    await esperar(page, `document.querySelectorAll('${sel}').length >= 3`, 15000);
    await new Promise((r) => setTimeout(r, 400));
    const visiveis = await page.locator(`${sel}:visible`).count();
    t(`${l} ${etapa} — a coluna abre com os cartões à vista`, visiveis >= 3, String(visiveis));

    const naTela = () => page.evaluate((s) =>
      [...document.querySelectorAll(s)].map((c) => Number(c.dataset.id)), sel);
    const noBanco = () => page.evaluate(async (x) => {
      const f = await App.api(
        `/api/fatores?planejamento_id=${x.plan}&etapa=${x.etapa}&ano=${x.ano}`);
      return f.filter((i) => i.categoria === x.cat).map((i) => i.id);
    }, { ...massa, etapa, cat });

    const temAlca = await page.evaluate((s) => {
      const c = document.querySelector(s);
      const a = c?.querySelector('.alca-arrastar');
      return !!a && getComputedStyle(a).touchAction === 'none';
    }, sel);
    t(`${l} ${etapa} — o cartão tem alça que segura o dedo`, temAlca, String(temAlca));

    const antes = await naTela();
    const alca = await page.locator(`${sel}:visible >> nth=0`)
      .locator('.alca-arrastar').boundingBox();
    const terceiro = await page.locator(`${sel}:visible >> nth=2`).boundingBox();
    await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
    await page.mouse.down();
    await page.mouse.move(terceiro.x + 30, terceiro.y + terceiro.height * 0.8, { steps: 12 });
    await page.mouse.up();
    await new Promise((r) => setTimeout(r, 900));
    const depois = await naTela();
    const gravado = await noBanco();
    t(`${l} ${etapa} — arrastar muda a ordem, e o servidor devolve a mesma`,
      JSON.stringify(depois) !== JSON.stringify(antes)
      && JSON.stringify(depois) === JSON.stringify(gravado),
      `${JSON.stringify(antes)} → tela ${JSON.stringify(depois)} / banco ${JSON.stringify(gravado)}`);

    // A armadilha da coluna nova: fator criado DEPOIS de alguém arrastar tem
    // de nascer no FIM da categoria. Com `ordem = 0` ele iria para o topo.
    const novo = await page.evaluate(async (x) => {
      const f = await App.api('/api/fatores', { planejamento_id: x.plan, ano: x.ano,
        etapa: x.etapa, categoria: x.cat, descricao: `Ordem de prova ${x.etapa} D (novo)` });
      const lista = await App.api(
        `/api/fatores?planejamento_id=${x.plan}&etapa=${x.etapa}&ano=${x.ano}`);
      const col = lista.filter((i) => i.categoria === x.cat).map((i) => i.id);
      return { id: f.id, ultimo: col[col.length - 1] === f.id, col };
    }, { ...massa, etapa, cat });
    t(`${l} ${etapa} — fator novo nasce no fim da categoria ordenada`,
      novo.ultimo === true, JSON.stringify(novo.col));

    await page.evaluate(async (x) => {
      for (const id of [...x.ids, x.novo]) {
        await App.api(`/api/fatores/${id}/excluir`, { planejamento_id: x.plan }).catch(() => {});
      }
    }, { ...massa, novo: novo.id });
  }

  // A guarda de dono, como no cenário: id que não é deste planejamento é
  // recusado antes de qualquer escrita.
  const intruso = await page.evaluate(async () => {
    const plan = await App.planejamento();
    return App.api('/api/fatores/reordenar', { planejamento_id: plan.id, ids: [999999999] })
      .then(() => 'passou').catch((e) => e.message);
  });
  t(`${l} id que não é desta análise é recusado`,
    /não é desta análise/.test(String(intruso)), String(intruso));

  await page.evaluate(() => App.mostrarSecao('painel'));
}

/**
 * Arrastar para ordenar os INDICADORES de Metas (pedido do cliente,
 * 2026-11-09 — o mesmo gesto do cenário, do PESTEL/Porter/SWOT e dos
 * cadastros).
 *
 * Esta tela tem uma armadilha que as outras não têm: o indicador ocupa DUAS
 * linhas (Meta e Real) amarradas por `rowspan`, e por isso o item do arraste é
 * um `<tbody>` inteiro, não uma `<tr>`. Se alguém voltar a `tr[data-id]`, o
 * arraste leva metade do indicador e a tabela quebra no meio do gesto — por
 * isso a primeira prova conta as linhas DENTRO do item arrastável.
 *
 * As demais guardam o que quebra calado, como nas outras telas: o arraste
 * mexer só no DOM. A ordem é `indicador.ordem`, lida com
 * `ORDER BY ordem, metrica_ancora DESC, nome` — sem a gravação, a tela fica
 * certa até o F5 e ninguém percebe na hora. Por isso cada prova compara a tela
 * com o que a API devolve, e uma delas recarrega a seção do zero.
 */
async function provasOrdenarIndicadores(page) {
  const l = '[desktop] Ordenar indicadores:';

  // Massa própria: três indicadores, para o arraste ter para onde ir sem
  // depender do que a base já tinha. Um deles é âncora de propósito — é ele
  // que prova que a ordem da pessoa passa a valer SOBRE a regra de âncora.
  const massa = await page.evaluate(async () => {
    const plan = await App.planejamento();
    const ids = [];
    for (const [n, ancora] of [['A', 1], ['B', 0], ['C', 0]]) {
      const r = await App.api('/api/indicadores', {
        planejamento_id: plan.id, nome: `Ordem de prova ${n}`, unidade: 'R$ mil',
        agregacao: 'SOMA', metrica_ancora: ancora,
      });
      ids.push(r.id);
    }
    App.mostrarSecao('metas');
    return { plan: plan.id, ids };
  });
  const sel = '.tabela-metas tbody[data-id]';
  const pintou = await esperar(page, `document.querySelectorAll('${sel}').length >= 3`, 20000);
  t(`${l} a tabela abre com os indicadores`, pintou);
  if (!pintou) return;

  // A armadilha desta tela: o item arrastável carrega as TRÊS linhas do
  // indicador — Meta, Real e % (o atingimento entrou em 2026-11-09). Arrastar
  // uma `<tr>` solta levaria um terço do indicador e quebraria o `rowspan`.
  const tresLinhas = await page.evaluate((s) => {
    const corpos = [...document.querySelectorAll(s)];
    return corpos.length && corpos.every((c) => c.querySelectorAll('tr').length === 3);
  }, sel);
  t(`${l} o item do arraste é o tbody, com as linhas Meta, Real e % juntas`,
    tresLinhas === true, String(tresLinhas));

  const temAlca = await page.evaluate((s) => {
    const a = document.querySelector(s)?.querySelector('.alca-arrastar');
    return !!a && getComputedStyle(a).touchAction === 'none';
  }, sel);
  t(`${l} cada indicador tem alça que segura o dedo`, temAlca, String(temAlca));

  const naTela = () => page.evaluate((s) =>
    [...document.querySelectorAll(s)].map((c) => Number(c.dataset.id)), sel);
  const noBanco = () => page.evaluate(async (p) => {
    const d = await App.api(`/api/indicadores?planejamento_id=${p}`);
    return d.indicadores.map((i) => Number(i.id));
  }, massa.plan);

  // ── Arrastar com o ponteiro ──────────────────────────────────────────────
  // A tabela é larga e alta: sem trazer os dois à vista, a medida sai fora da
  // janela e o arraste mira o lugar errado — ou `boundingBox` devolve `null` e
  // a prova derruba a bateria inteira em vez de ficar vermelha sozinha.
  const antes = await naTela();
  const primeiroItem = page.locator(sel).first();
  const terceiroItem = page.locator(sel).nth(2);
  await primeiroItem.scrollIntoViewIfNeeded().catch(() => {});
  const alca = await primeiroItem.locator('.alca-arrastar').boundingBox();
  const terceiro = await terceiroItem.boundingBox();
  if (!alca || !terceiro) {
    t(`${l} arrastar muda a ordem, e o servidor devolve a mesma`, false,
      `sem caixa para medir: alça=${JSON.stringify(alca)} terceiro=${JSON.stringify(terceiro)}`);
    return;
  }
  await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
  await page.mouse.down();
  await page.mouse.move(terceiro.x + 30, terceiro.y + terceiro.height * 0.8, { steps: 12 });
  await page.mouse.up();
  await new Promise((r) => setTimeout(r, 1000));
  const depois = await naTela();
  const gravado = await noBanco();
  t(`${l} arrastar muda a ordem, e o servidor devolve a mesma`,
    JSON.stringify(depois) !== JSON.stringify(antes)
    && JSON.stringify(depois) === JSON.stringify(gravado),
    `${JSON.stringify(antes)} → tela ${JSON.stringify(depois)} / banco ${JSON.stringify(gravado)}`);

  // A primeira arrastada numera o planejamento INTEIRO: até aqui a coluna
  // estava em zero e quem mandava era `metrica_ancora DESC, nome`. Deixar o
  // resto em zero faria a tela embaralhar no recarregamento seguinte.
  const semZero = await page.evaluate(async (p) => {
    const d = await App.api(`/api/indicadores?planejamento_id=${p}`);
    return d.indicadores.map((i) => Number(i.ordem));
  }, massa.plan);
  t(`${l} a primeira arrastada numera todos, sem ninguém sobrar em zero`,
    semZero.length > 0 && semZero.every((o) => o > 0), JSON.stringify(semZero));

  // ── A ordem veio do BANCO, não do DOM ────────────────────────────────────
  await page.evaluate(() => SecaoMetas.carregar());
  await esperar(page, `document.querySelectorAll('${sel}').length >= 3`, 15000);
  await new Promise((r) => setTimeout(r, 400));
  const recarregada = await naTela();
  t(`${l} a ordem sobrevive ao recarregamento da seção`,
    JSON.stringify(recarregada) === JSON.stringify(depois),
    `${JSON.stringify(depois)} → ${JSON.stringify(recarregada)}`);

  // ── Ctrl + seta: o caminho sem mouse e sem dedo ──────────────────────────
  const comTeclado = await page.evaluate(async (s) => {
    const a = document.querySelector(s).querySelector('.alca-arrastar');
    a.focus();
    a.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 900));
    return [...document.querySelectorAll(s)].map((c) => Number(c.dataset.id));
  }, sel);
  t(`${l} Ctrl + seta move um degrau, e grava`,
    JSON.stringify(comTeclado) !== JSON.stringify(recarregada)
    && JSON.stringify(comTeclado) === JSON.stringify(await noBanco()),
    `${JSON.stringify(recarregada)} → ${JSON.stringify(comTeclado)}`);

  // ── A ordem vale no RELATÓRIO, não só nesta tela ─────────────────────────
  // Se divergisse, a reunião teria duas listas da mesma coisa em ordens
  // diferentes — e nenhuma delas errada o bastante para alguém desconfiar.
  const noRelatorio = await page.evaluate(async (p) => {
    const r = await App.api(`/api/relatorio?planejamento_id=${p}`);
    return (r.indicadores || []).map((i) => Number(i.id));
  }, massa.plan);
  t(`${l} o relatório usa a mesma ordem da tela`,
    JSON.stringify(noRelatorio) === JSON.stringify(comTeclado),
    `tela ${JSON.stringify(comTeclado)} / relatório ${JSON.stringify(noRelatorio)}`);

  // ── A armadilha da coluna nova ───────────────────────────────────────────
  const novo = await page.evaluate(async (x) => {
    const r = await App.api('/api/indicadores', {
      planejamento_id: x.plan, nome: 'Ordem de prova D (novo)', unidade: 'R$ mil',
      agregacao: 'SOMA', metrica_ancora: 1,
    });
    const d = await App.api(`/api/indicadores?planejamento_id=${x.plan}`);
    const lista = d.indicadores.map((i) => Number(i.id));
    return { id: r.id, ultimo: lista[lista.length - 1] === r.id, lista };
  }, massa);
  // Âncora de propósito: com `ordem = 0` ela saltaria DUAS vezes para o topo —
  // pela ordem zerada e pelo `metrica_ancora DESC`.
  t(`${l} indicador novo nasce no fim, mesmo sendo âncora`,
    novo.ultimo === true, JSON.stringify(novo.lista));

  // ── A guarda de dono ─────────────────────────────────────────────────────
  const intruso = await page.evaluate(async (p) =>
    App.api('/api/indicadores/reordenar', { planejamento_id: p, ids: [999999999] })
      .then(() => 'passou').catch((e) => e.message), massa.plan);
  t(`${l} id que não é deste planejamento é recusado`,
    /não é deste planejamento/.test(String(intruso)), String(intruso));

  await page.evaluate(async (x) => {
    for (const id of [...x.ids, x.novo]) {
      await App.api(`/api/indicadores/${id}/excluir`, { planejamento_id: x.plan }).catch(() => {});
    }
    App.mostrarSecao('painel');
  }, { ...massa, novo: novo.id });
}

/**
 * Projeção de Resultados — a DRE do ano na tela (tema 13, fatia 1).
 *
 * O que estas provas protegem é o que falha CALADO em controladoria: a conta
 * que fecha errado e continua plausível. Por isso elas não olham se a tabela
 * pintou — olham se Projeção = Realizado + Projetado em toda linha, se as
 * identidades da DRE fecham na tela (ROL = ROB + deduções, lucro bruto = ROL +
 * custos, resultado líquido = resultado do negócio + rateios) e se a A.V. da
 * própria ROL dá 100%.
 */
/**
 * A coluna de PROPOSTA (tema 13, fatia 2).
 *
 * O que estas provas protegem é a contradição que uma tela assim cria com
 * facilidade: o bloco valendo um número diferente da soma das subcontas que
 * estão logo abaixo dele, as duas à vista. Por isso elas lançam de verdade —
 * por percentual e por valor — e conferem a DRE inteira depois de cada
 * lançamento, até o resultado líquido.
 */
/**
 * O painel de indicadores (IPCA, PIB e os três derivados).
 *
 * A prova de fogo é reproduzir a planilha do cliente: com IPCA 4,20, PIB 1,78
 * e 13,79% de crescimento na receita, o "Cresc. Real" tem de dar 7,81% — o
 * mesmo número que está na célula B13 do arquivo dele.
 */
/**
 * Modo filial (fatia 3): as duas formas de planejar que o cliente pediu.
 *
 *   Opção 1 — planejar o NEGÓCIO e distribuir às filiais depois. Distribuir
 *   NÃO é requisito para salvar, e por isso a tela mostra o resíduo em vez de
 *   travar.
 *   Opção 2 — planejar CADA FILIAL; o negócio passa a ser a soma delas.
 *
 * O que estas provas protegem é a contradição entre os dois níveis: o negócio
 * mostrando um total que não é a soma do que as filiais dizem.
 */
/**
 * O consolidado no Painel e a Projeção no Dossiê (fatia 4 do tema 13).
 *
 * Duas coisas que só falham em silêncio: um consolidado PARCIAL lido como
 * total da cooperativa, e um documento que imprime o número de um negócio sob
 * o nome de outro. As provas abaixo existem para essas duas.
 */
async function provasProjecaoNoPainel(page, largura) {
  const l = `[${largura}] Painel · projeção:`;
  await page.evaluate(() => App.mostrarSecao('painel'));
  const abriu = await esperar(page, "!!document.querySelector('.tabela-painel')", 20000);
  t(`${l} o painel abre`, abriu);
  if (!abriu) return;

  const v = await page.evaluate(() => {
    const n = (s) => {
      const x = String(s).replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '').trim();
      return x === '' || x === '-' ? null : Number(x);
    };
    const linhas = [...document.querySelectorAll('.tabela-painel tbody tr')].map((tr) => {
      const td = [...tr.querySelectorAll('td')];
      const proj = td[8], prop = td[9];
      return {
        rotulo: td[0].textContent.trim(),
        temProjecao: !!proj && proj.textContent.trim() !== '—',
        rol: proj ? n(proj.querySelector('div')?.textContent) : null,
        propostaRol: prop ? n(prop.querySelector('div')?.textContent) : null,
      };
    });
    const cartoes = [...document.querySelectorAll('#secao-painel .card')]
      .map((c) => c.textContent.replace(/\s+/g, ' ').trim());
    return {
      colunas: [...document.querySelectorAll('.tabela-painel thead th')]
        .map((th) => th.textContent.replace(/\s+/g, ' ').trim()),
      linhas,
      cartaoRol: cartoes.find((c) => c.includes('Receita líquida projetada')) || '',
      cartaoLiquido: cartoes.find((c) => c.includes('Resultado líquido projetado')) || '',
      rodape: document.querySelector('#secao-painel p.small')?.textContent.replace(/\s+/g, ' ') || '',
    };
  });

  t(`${l} as colunas de projeção e proposta entraram`,
    v.colunas.some((c) => c.startsWith('Projeção')) && v.colunas.some((c) => c.startsWith('Proposta')),
    v.colunas.join(' | ').slice(0, 120));
  t(`${l} os dois cartões aparecem`,
    v.cartaoRol.includes('proposta') && v.cartaoLiquido.includes('depois dos rateios'),
    v.cartaoRol.slice(0, 80));

  // Consolidado PARCIAL tem de se declarar: "de N negócios".
  t(`${l} o cartão diz de quantos negócios é o consolidado`,
    /de \d+ neg/.test(v.cartaoRol), v.cartaoRol.slice(0, 100));

  const comProjecao = v.linhas.filter((x) => x.temProjecao && !x.rotulo.includes('Corporativo'));
  t(`${l} os negócios com DRE trazem número`, comProjecao.length >= 10, String(comProjecao.length));

  // O Corporativo é a SOMA dos negócios (pedido do cliente, 2026-11-17) — era
  // "—" porque a DRE gerencial não tem linha corporativa, e agora é a conta
  // derivada que a tela de Projeção também mostra.
  const somaRol = comProjecao.reduce((s, x) => s + (x.rol || 0), 0);
  const corp = v.linhas.find((x) => x.rotulo.includes('Corporativo'));
  t(`${l} o Corporativo traz a soma dos negócios`,
    !!corp && corp.temProjecao && Math.abs((corp.rol || 0) - somaRol) <= 50,
    JSON.stringify(corp) + ` vs ${somaRol}`);

  // O cartão é a SOMA dos NEGÓCIOS — sem o Corporativo, que já é essa soma: se
  // divergir, um dos dois está mentindo (e com ele dentro o cartão dobraria).
  const noCartao = Number(String(v.cartaoRol.match(/R\$ ([\d.]+)/)?.[1] || '').replace(/\./g, ''));
  t(`${l} o cartão é a soma das linhas dos negócios, sem contar o Corporativo`,
    Math.abs(somaRol - noCartao) <= 50, `${somaRol} vs ${noCartao}`);

  t(`${l} o rodapé aponta a seção da DRE linha a linha`,
    v.rodape.includes('Projeção de Resultados'), v.rodape.slice(-120));
}

/**
 * A Projeção dentro do dossiê: ela segue o NEGÓCIO do documento, e não o
 * seletor da tela — e se declara ausente onde não há DRE em vez de imprimir
 * o número de outro negócio.
 */
async function provasProjecaoNoDossie(page, largura) {
  const l = `[${largura}] Dossiê · projeção:`;
  const r = await page.evaluate(async () => {
    const saida = { naLista: SecaoDossie.ETAPAS.some((e) => e.chave === 'projecao') };
    const antes = { ...App.contexto };
    App.modoDossie = true;
    try {
      const negocios = (await App.api('/api/projecao')).negocios;
      const alvo = negocios[0];
      App.contexto.corporativo = false;
      App.contexto.negocioId = alvo.id;
      await SecaoProjecao.carregar();
      const el = document.getElementById('secao-projecao');
      saida.negocio = alvo.rotulo;
      saida.mostraONome = el.textContent.includes(alvo.rotulo);
      saida.linhas = el.querySelectorAll('.tabela-projecao tbody tr[data-conta]').length;
      saida.campos = el.querySelectorAll('input, select').length;

      App.contexto.corporativo = true;
      App.contexto.negocioId = null;
      await SecaoProjecao.carregar();
      saida.corporativo = el.textContent.replace(/\s+/g, ' ').trim();
      saida.corporativoLinhas = el.querySelectorAll('.tabela-projecao tbody tr[data-conta]').length;
      saida.corporativoCampos = el.querySelectorAll('input, select').length;

      App.contexto.corporativo = false;
      App.contexto.negocioId = 999999;
      await SecaoProjecao.carregar();
      saida.semDre = el.textContent.replace(/\s+/g, ' ').trim();
      saida.semDreTemTabela = !!el.querySelector('.tabela-projecao');
    } finally {
      App.modoDossie = false;
      Object.assign(App.contexto, antes);
    }
    return saida;
  });

  t(`${l} a Projeção está entre as etapas do dossiê`, r.naLista === true);
  t(`${l} ela segue o negócio do documento, com o nome na página`,
    r.mostraONome && r.linhas >= 45, `${r.negocio}: ${r.linhas} linha(s)`);
  t(`${l} e sai como PÁGINA: sem campo de digitar nem seletor`,
    r.campos === 0, `${r.campos} campo(s)`);
  t(`${l} no corporativo ela sai CONSOLIDADA (a soma dos negócios), como página`,
    r.corporativo.includes('Corporativo') && r.corporativoLinhas >= 45 && r.corporativoCampos === 0,
    `${r.corporativoLinhas} linha(s), ${r.corporativoCampos} campo(s): ${r.corporativo.slice(0, 70)}`);
  t(`${l} em negócio sem DRE ela diz isso, em vez de imprimir outro negócio`,
    !r.semDreTemTabela && r.semDre.includes('não tem a DRE carregada'), r.semDre.slice(0, 90));
}

async function provasProjecaoFilial(page, largura) {
  const l = `[${largura}] Filial:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  await page.evaluate(() => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => x.textContent.includes('PECUARIA')) || s.options[0];
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await new Promise((r) => setTimeout(r, 1500));

  const ler = () => page.evaluate(() => {
    const n = (s) => {
      const x = String(s).replace(/\./g, '').replace(',', '.').replace('%', '').trim();
      return x === '—' || x === '' ? null : Number(x);
    };
    const linha = (c) => {
      const tr = document.querySelector(`.tabela-projecao tbody tr[data-conta="${c}"]`);
      if (!tr) return null;
      const td = [...tr.querySelectorAll('td')];
      const inp = td[5].querySelector('input');
      const rea = td[7].querySelector('input');
      return {
        projecao: n(td[3].textContent),
        proposta: inp ? n(inp.value) : n(td[5].textContent),
        digitado: inp ? inp.value : null,
        // A coluna Reajuste: campo nas subcontas, leitura nos blocos.
        reajuste: rea ? rea.value : td[7].textContent.trim(),
        editavel: !!inp,
        // A coluna "A distribuir" saiu da DRE (2026-11-25, pedido do cliente); o
        // resíduo continua na API (`distribuido`), e é dele que estas provas leem.
        distribuir: (() => {
          const d = SecaoProjecao.dados;
          const a = (SecaoProjecao.visao(d).linhas || []).find((x) => x.codigo === c);
          return !d.filial && d.modo === 'NEGOCIO' && a && a.distribuido !== null && a.distribuido !== undefined
            ? Math.round(a.proposta - a.distribuido) : undefined;
        })(),
      };
    };
    return {
      colunaDistribuir: [...document.querySelectorAll('.tabela-projecao thead th')].some((th) => /A distribuir/.test(th.textContent)),
      modo: document.querySelector('input[name="projecao-modo"]:checked')?.value,
      filiais: document.querySelectorAll('#projecao-filial option').length - 1,
      naTela: document.querySelector('#projecao-filial')?.value,
      receita: linha('1.1'), rol: linha('3'), liquido: linha('18'),
      aviso: document.querySelector('#projecao-aviso').classList.contains('d-none')
        ? '' : document.querySelector('#projecao-aviso').textContent.trim(),
    };
  });
  const verFilial = async (pedaco) => {
    await page.evaluate((p) => {
      const s = document.querySelector('#projecao-filial');
      const o = p === '0' ? s.options[0] : [...s.options].find((x) => x.textContent.includes(p));
      s.value = o.value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }, pedaco);
    await new Promise((r) => setTimeout(r, 1500));
    return ler();
  };
  const trocarModo = async (modo) => {
    await page.evaluate((m) => {
      const r = document.querySelector(m === 'FILIAL' ? '#modo-filial' : '#modo-negocio');
      r.checked = true;
      r.dispatchEvent(new Event('change', { bubbles: true }));
    }, modo);
    await new Promise((r) => setTimeout(r, 1500));
    return ler();
  };
  const lancar = async (conta, texto) => {
    await page.evaluate(([c, v]) => {
      const i = document.querySelector(`[data-conta="${c}"] .celula-proposta`);
      i.focus(); i.value = v; i.blur();
    }, [conta, texto]);
    await new Promise((r) => setTimeout(r, 1500));
    return ler();
  };

  let v = await ler();
  t(`${l} as filiais com movimento aparecem (a Pecuária tem seis)`,
    v.filiais >= 5, String(v.filiais));
  t(`${l} o negócio começa planejando no total`, v.modo === 'NEGOCIO', String(v.modo));
  t(`${l} a coluna "A distribuir" saiu da DRE (2026-11-25), e o resíduo segue na API`,
    !v.colunaDistribuir && v.rol.distribuir !== undefined, JSON.stringify(v.rol));

  // A carga das filiais fecha com a do negócio: a projeção do negócio é a soma
  // da projeção das filiais. Sem isso, cada tela estaria certa e o total errado.
  const projNegocio = v.rol.projecao;
  // O total do negócio ANTES de lançar na filial — desde a diretriz de 2027 ele
  // já cresce IPCA + PIB, então não é mais a projeção.
  const propNegocio = v.rol.proposta;
  const semDistribuir = v.rol.distribuir;
  t(`${l} sem nada lançado, não há resíduo a distribuir`,
    Math.abs(semDistribuir) <= 20, String(semDistribuir));

  // ── A filial tem DRE própria ────────────────────────────────────────────
  // Uma filial com resultado proposto POSITIVO e folgado: a diretriz de 2027
  // recusa o lançamento que piora um resultado negativo, e a limpeza desta prova
  // (apagar os 10% da receita) é exatamente isso numa filial no vermelho.
  const alvo = await page.evaluate(async (id) => {
    const d = await App.api(`/api/projecao?negocio_id=${id}`);
    for (const f of d.filiais) {
      const x = await App.api(`/api/projecao?negocio_id=${id}&filial_id=${f.id}`);
      const rl = x.filial.linhas.find((q) => q.codigo === '18').proposta;
      const rec = x.filial.linhas.find((q) => q.codigo === '1.1').projecao;
      if (rl > 1000 && rec > 0) return f.nome;
    }
    return null;
  }, await page.evaluate(() => SecaoProjecao.negocioId));
  t(`${l} há filial com resultado positivo para a prova`, !!alvo, String(alvo));
  if (!alvo) return;
  const naFilial = await verFilial(alvo);
  t(`${l} abrir a filial mostra a DRE dela, não a do negócio`,
    naFilial.rol.projecao > 0 && naFilial.rol.projecao < projNegocio,
    `${naFilial.rol.projecao} vs ${projNegocio}`);
  t(`${l} e nela se lança`, naFilial.receita.editavel === true);

  // ── Opção 1: distribuir não muda o total do negócio ─────────────────────
  const depois = await lancar('1.1', '10%');
  t(`${l} lançar na filial recalcula a filial`,
    depois.rol.projecao === naFilial.rol.projecao
    && depois.rol.proposta > naFilial.rol.proposta,
    `${naFilial.rol.proposta} → ${depois.rol.proposta}`);
  const voltou = await verFilial('0');
  t(`${l} e NÃO muda o total do negócio (é distribuição)`,
    Math.abs(voltou.rol.proposta - propNegocio) <= 20,
    `${voltou.rol.proposta} vs ${propNegocio}`);
  t(`${l} o resíduo a distribuir aparece`,
    Math.abs(voltou.rol.distribuir) > 1000, String(voltou.rol.distribuir));

  // ── Opção 2: o negócio vira a soma das filiais ──────────────────────────
  const modoFilial = await trocarModo('FILIAL');
  t(`${l} no modo filial o total do negócio passa a ser a soma`,
    modoFilial.rol.proposta > projNegocio && !modoFilial.rol.editavel,
    `${modoFilial.rol.proposta} vs ${projNegocio}`);
  t(`${l} e no modo filial não há resíduo (não há o que distribuir)`,
    modoFilial.rol.distribuir === undefined, JSON.stringify(modoFilial.rol));

  const recusa = await page.evaluate(async (id) => {
    try {
      await App.api('/api/projecao/valor',
        { negocio_id: Number(id), conta: '1.1', entrada: 'PERCENTUAL', valor: 5 });
      return 'ACEITOU';
    } catch (e) { return e.message; }
  }, await page.evaluate(() => SecaoProjecao.negocioId));
  t(`${l} lançar no negócio, no modo filial, é recusado`,
    recusa.includes('soma das filiais'), recusa.slice(0, 70));

  // ── Trocar de modo não apaga trabalho ───────────────────────────────────
  // Pelo ATALHO do aviso acima da DRE (2026-11-25: nos Postos "não está aceitando
  // digitação" — o botão do modo fica no topo, longe da DRE).
  const atalho = await page.evaluate(() => {
    const b = document.querySelector('#aviso-modo-filial [data-modo-atalho="NEGOCIO"]');
    if (!b) return null;
    const txt = b.textContent.trim();
    b.click();
    return txt;
  });
  await new Promise((r) => setTimeout(r, 1500));
  const peloAtalho = await ler();
  t(`${l} no modo filial, o aviso acima da DRE tem o atalho "Digitar no total do negócio", que volta a planejar no total`,
    atalho === 'Digitar no total do negócio' && peloAtalho.modo === 'NEGOCIO' && peloAtalho.receita.editavel === true,
    JSON.stringify({ atalho, modo: peloAtalho.modo, editavel: peloAtalho.receita.editavel }));
  const aindaLa = await verFilial(alvo);
  // O `10%` lançado continua lá — agora na coluna de Reajuste, que é onde o
  // percentual mora. A Proposta ao lado mostra o VALOR que ele produziu.
  t(`${l} trocar de modo não apaga o que a filial tinha lançado`,
    aindaLa.receita.reajuste.includes('10') && aindaLa.receita.reajuste.includes('%'),
    `${aindaLa.receita.reajuste} / ${aindaLa.receita.digitado}`);
  t(`${l} e a Proposta ao lado mostra o valor, não o percentual`,
    !String(aindaLa.receita.digitado).includes('%') && aindaLa.receita.proposta > 1000,
    String(aindaLa.receita.digitado));

  // Devolve a massa ao ponto de partida.
  await lancar('1.1', '');
  const limpo = await verFilial('0');
  t(`${l} apagar na filial zera o resíduo de novo`,
    Math.abs(limpo.rol.distribuir) <= 20, String(limpo.rol.distribuir));
  t(`${l} e o negócio volta a planejar no total, sem aviso de erro`,
    limpo.modo === 'NEGOCIO' && limpo.aviso === '', limpo.aviso);

  // ── Cada negócio tem as filiais da SUA carga ──────────────────────────────
  // As provas acima medem o modo filial com um negócio. Estas medem a carga:
  // desde 18/11/2026 os ONZE negócios têm DRE por filial no corte 10 (173
  // filiais), e o seletor tem de dizer exatamente quantas. Sem elas, uma carga
  // que saísse do `migrate.php` deixaria a bateria verde e a tela planejando só
  // o total, sem aviso nenhum.
  const contarFiliais = async (pedaco) => {
    const achou = await page.evaluate((p) => {
      const s = document.querySelector('#projecao-negocio');
      const o = [...s.options].find((x) => x.textContent.includes(p));
      if (!o) return false;
      s.value = o.value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, pedaco);
    if (!achou) return null;
    await new Promise((r) => setTimeout(r, 1500));
    return page.evaluate(() => {
      const s = document.querySelector('#projecao-filial');
      return s ? s.options.length - 1 : 0;
    });
  };
  const porNegocio = {};
  const esperados = [
    ['CEREAIS', 42], ['2 - PECUARIA', 6], ['- LEITE', 5], ['RACOES', 5], ['UTM', 2], ['AGROPECUARIA', 79],
    ['SUPERMERCADO', 23], ['COMBUSTIVEIS', 4], ['RESF', 3], ['UBS', 1], ['USINA', 3],
  ];
  for (const [pedaco, esperado] of esperados) {
    porNegocio[pedaco] = await contarFiliais(pedaco);
    t(`${l} ${pedaco} tem ${esperado} filial(is) no seletor`,
      porNegocio[pedaco] === esperado, String(porNegocio[pedaco]));
  }
  t(`${l} e os onze negócios somam as 173 filiais da carga do corte 10`,
    Object.values(porNegocio).reduce((a, b) => a + (b || 0), 0) === 173, JSON.stringify(porNegocio));
}

async function provasProjecaoPremissas(page, largura) {
  const l = `[${largura}] Premissas:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#premissa-CRESCIMENTO')", 20000);
  t(`${l} o painel de indicadores está na tela`, abriu);
  if (!abriu) return;

  await page.evaluate(() => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => x.textContent.includes('PECUARIA')) || s.options[0];
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await new Promise((r) => setTimeout(r, 1500));

  const ler = () => page.evaluate(() => {
    const n = (s) => {
      const x = String(s).replace('%', '').replace(/\./g, '').replace(',', '.').trim();
      return x === '—' || x === '' ? null : Number(x);
    };
    const o = {};
    document.querySelectorAll('[data-premissa]').forEach((e) => { o[e.dataset.premissa] = n(e.textContent); });
    return {
      // 2027: IPCA e PIB são CAMPOS do negócio, preenchidos com a sugestão da
      // diretriz e com o selo enquanto ninguém digitou.
      ipca: document.querySelector('#premissa-IPCA')?.value ?? null,
      pib: document.querySelector('#premissa-PIB')?.value ?? null,
      seloIpca: !!document.querySelector('[data-sugerida="IPCA"]'),
      seloPib: !!document.querySelector('[data-sugerida="PIB"]'),
      real: o['Cresc. Real'], total: o['Cresc. Total'], custos: o['% Custos'],
      aviso: document.querySelector('#projecao-aviso').classList.contains('d-none')
        ? '' : document.querySelector('#projecao-aviso').textContent.trim(),
    };
  });
  const digitar = async (sel, v) => {
    await page.evaluate(([s, x]) => {
      const i = document.querySelector(s); i.focus(); i.value = x; i.blur();
    }, [sel, v]);
    await new Promise((r) => setTimeout(r, 1200));
    return ler();
  };

  // Em 2027 IPCA e PIB vêm SUGERIDOS pela diretriz (4,5 e 1,5), em campo.
  let v = await ler();
  t(`${l} em 2027 IPCA e PIB vêm preenchidos com a diretriz (4,5 e 1,5), com o selo, e editáveis`,
    v.ipca === '4,5' && v.pib === '1,5' && v.seloIpca && v.seloPib, JSON.stringify(v));

  // ── O Cresc. Total da planilha do cliente, com o IPCA e o PIB da diretriz ─
  v = await digitar('[data-conta="1.1"] .celula-proposta', '13,79%');
  t(`${l} Cresc. Total é LIDO da proposta da receita`,
    Math.abs(v.total - 13.79) < 0.02, String(v.total));
  t(`${l} Cresc. Real = Total − IPCA − PIB (13,79 − 4,50 − 1,50 = 7,79%)`,
    Math.abs(v.real - 7.79) < 0.02, String(v.real));

  // O negócio ajusta o IPCA (pedido do cliente, 2026-11-18): vale o dele, o selo
  // sai só do IPCA, e apagar devolve a sugestão da diretriz.
  v = await digitar('#premissa-IPCA', '5');
  t(`${l} o negócio digita o IPCA (5%): o Cresc. Real passa a descontá-lo (13,79 − 5 − 1,5 = 7,29%)`,
    v.ipca === '5' && !v.seloIpca && v.seloPib && Math.abs(v.real - 7.29) < 0.02, JSON.stringify(v));
  // Digitar o MESMO valor da diretriz devolve o selo (pedido do cliente, 2026-11-19):
  // o selo diz "igual à diretriz", não "ninguém digitou".
  v = await digitar('#premissa-IPCA', '4,5');
  t(`${l} digitar 4,5 no IPCA (igual à diretriz) mostra o selo de novo`,
    v.ipca === '4,5' && v.seloIpca && v.seloPib, JSON.stringify(v));
  v = await digitar('#premissa-PIB', '2');
  t(`${l} e o PIB diferente da diretriz (2%) perde o selo; o IPCA mantém`,
    v.pib === '2' && !v.seloPib && v.seloIpca, JSON.stringify(v));
  v = await digitar('#premissa-PIB', '');
  v = await digitar('#premissa-IPCA', '');
  t(`${l} apagar o IPCA devolve o 4,5 da diretriz, com o selo`,
    v.ipca === '4,5' && v.seloIpca && v.seloPib && Math.abs(v.real - 7.79) < 0.02, JSON.stringify(v));

  // 14%: um pouco acima da receita. Os 18,7% da planilha levariam o resultado da
  // Pecuária ao vermelho, e a diretriz recusa meta negativa.
  v = await digitar('[data-conta="4.1"] .celula-proposta', '14%');
  t(`${l} % Custos é lido da proposta dos custos (14,00%)`,
    Math.abs(v.custos - 14) < 0.02, String(v.custos));

  // ── Regressão: gravar duas vezes seguidas não levanta falso conflito ────
  // A tela repinta pedaços e religa os ouvintes; sem a marca `data-ligado`, a
  // célula ganhava um segundo `blur`, gravava duas vezes e a segunda chegava
  // com a versão velha — o usuário via "alguém gravou enquanto você editava"
  // sem ninguém ter gravado. Achado na sonda, não na bateria.
  v = await digitar('[data-conta="8.8"] .celula-proposta', '5%');
  t(`${l} gravar depois de mexer no painel não levanta conflito falso`,
    v.aviso === '', v.aviso);

  // ── O que é lido não aceita lançamento ──────────────────────────────────
  const recusa = await page.evaluate(async (id) => {
    try {
      await App.api('/api/projecao/premissa',
        { negocio_id: Number(id), chave: 'CRESC_TOTAL', valor: 10 });
      return 'ACEITOU';
    } catch (e) { return e.message; }
  }, await page.evaluate(() => document.querySelector('#projecao-negocio').value));
  t(`${l} lançar numa linha lida do painel é recusado`,
    recusa.includes('lida da proposta'), recusa.slice(0, 70));

  // ── Sinal invertido pede confirmação (revisão de 2026-11-23) ────────────
  // Os Custos do Leite apareceram lançados como +300.000.000 (% Custos de
  // −199,88%). Valor com o sinal oposto ao da projeção abre um confirm: OK
  // grava com o sinal da projeção; Cancelar e Cancelar de novo desiste.
  const custoAntes = await page.evaluate(() => document.querySelector('[data-conta="4.1"] .celula-proposta').value);
  const dialogos = [];
  const responder = (respostas) => async (d) => {
    dialogos.push(d.message());
    await (respostas.shift() ? d.accept() : d.dismiss());
  };
  let resp = responder([true]);
  page.on('dialog', resp);
  await digitar('[data-conta="4.1"] .celula-proposta', '1.000.000');
  page.off('dialog', resp);
  const custoInvertido = await page.evaluate(() => document.querySelector('[data-conta="4.1"] .celula-proposta').value);
  t(`${l} custo digitado POSITIVO pergunta antes de gravar, e o OK grava com o sinal da projeção`,
    dialogos.length === 1 && dialogos[0].includes('sinal está invertido') && dialogos[0].includes('NEGATIVOS')
      && /^[-−]\s?1\.000\.000/.test(custoInvertido),
    JSON.stringify({ dialogos, custoInvertido }));
  dialogos.length = 0;
  resp = responder([false, false]);
  page.on('dialog', resp);
  await digitar('[data-conta="4.1"] .celula-proposta', '2.000.000');
  page.off('dialog', resp);
  const custoMantido = await page.evaluate(() => document.querySelector('[data-conta="4.1"] .celula-proposta').value);
  t(`${l} cancelar as duas perguntas desiste: a célula volta ao que estava, sem gravar`,
    dialogos.length === 2 && custoMantido === custoInvertido, JSON.stringify({ dialogos, custoMantido }));
  // Sinal igual ao da projeção não pergunta nada.
  dialogos.length = 0;
  resp = responder([]);
  page.on('dialog', resp);
  await digitar('[data-conta="4.1"] .celula-proposta', custoAntes);
  page.off('dialog', resp);
  t(`${l} o sinal da projeção grava sem perguntar`, dialogos.length === 0, JSON.stringify(dialogos));

  // Devolve a massa ao ponto de partida — o custo PRIMEIRO: apagar a receita
  // antes dele poderia levar o resultado ao vermelho, e a diretriz recusa.
  await digitar('[data-conta="4.1"] .celula-proposta', '');
  await digitar('[data-conta="8.8"] .celula-proposta', '');
  v = await digitar('[data-conta="1.1"] .celula-proposta', '');
  t(`${l} e as premissas sobrevivem ao fim dos lançamentos`,
    v.ipca === '4,5' && v.pib === '1,5', JSON.stringify({ ipca: v.ipca, pib: v.pib }));
}

/**
 * A DRE das filiais é ACUMULADA e só vale para o corte em que foi extraída. Em
 * 17/11/2026 o negócio passou a outubro, a Pecuária foi re-extraída e as
 * demais filiais ficaram em setembro: a tela tem de DIZER isso onde é verdade e
 * calar onde não é. Sem a faixa, o realizado de setembro apareceria ao lado do
 * de outubro como se fossem do mesmo mês; com a faixa em toda parte, ninguém
 * mais a leria.
 *
 * A prova lê o estado do BANCO antes de afirmar na tela, e se nenhum negócio
 * estiver defasado ela se declara não aplicável em vez de passar no vazio.
 */
async function provasProjecaoCorteDasFiliais(page, largura) {
  const l = `[${largura}] Corte das filiais:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  const estado = await page.evaluate(async () => {
    const s = document.querySelector('#projecao-negocio');
    const out = [];
    for (const o of [...s.options].filter((x) => x.value !== 'corp')) {
      const d = await App.api(`/api/projecao?negocio_id=${o.value}`);
      out.push({ id: o.value, rotulo: o.textContent, corte: d.mes_fechado_ate,
        filiais: d.filiais.length, filiaisCorte: d.filiais_corte });
    }
    return out;
  });
  const comFilial = estado.filter((n) => n.filiais > 0);
  const defasados = comFilial.filter((n) => n.filiaisCorte !== null && n.filiaisCorte < n.corte);
  const emDia = comFilial.filter((n) => n.filiaisCorte === n.corte);
  t(`${l} a API informa em que corte está a DRE das filiais`,
    comFilial.length > 0 && comFilial.every((n) => Number.isInteger(n.filiaisCorte)), JSON.stringify(comFilial));
  t(`${l} negócio sem filial carregada devolve filiais_corte nulo`,
    estado.filter((n) => n.filiais === 0).every((n) => n.filiaisCorte === null),
    JSON.stringify(estado.filter((n) => n.filiais === 0 && n.filiaisCorte !== null)));

  const faixa = async (id) => {
    await page.evaluate((v) => {
      const s = document.querySelector('#projecao-negocio');
      s.value = v;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }, id);
    await new Promise((r) => setTimeout(r, 1500));
    return page.evaluate(() => {
      const el = document.querySelector('#projecao-filiais-defasadas');
      return el ? el.textContent.replace(/\s+/g, ' ').trim() : null;
    });
  };

  if (!defasados.length) {
    t(`${l} (nenhum negócio defasado neste banco: a faixa não tem onde ser provada)`, true);
  } else {
    const txt = await faixa(defasados[0].id);
    const mesAnt = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    t(`${l} negócio com filiais defasadas mostra a faixa`, !!txt, String(txt));
    t(`${l} e a faixa diz os dois meses`,
      !!txt && txt.toLowerCase().includes(mesAnt[defasados[0].filiaisCorte - 1])
        && txt.toLowerCase().includes(mesAnt[defasados[0].corte - 1]), String(txt));
  }
  if (!emDia.length) {
    t(`${l} (nenhum negócio com filiais em dia neste banco)`, true);
  } else {
    const txt = await faixa(emDia[0].id);
    t(`${l} negócio com filiais em dia NÃO mostra a faixa`, txt === null, String(txt));
  }
}

/**
 * O Corporativo na Projeção (pedido do cliente, 2026-11-17): "traga os dados
 * de todos os negócios e consolide o resultado no Corporativo".
 *
 * A prova NÃO confia na soma que o servidor devolve: ela refaz a soma, conta a
 * conta, a partir da resposta de CADA negócio — as mesmas telas que o usuário
 * abre. E ancora o total em um número que não veio do sistema (a ROL realizada
 * de jan–out, somada mês a mês no Qlik em 17/11/2026), porque somar certo
 * números errados também fecha.
 */
async function provasProjecaoCorporativo(page, largura) {
  const l = `[${largura}] Corporativo:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  const r = await page.evaluate(async () => {
    const corp = await App.api('/api/projecao?corporativo=1');
    const ids = corp.negocios.map((n) => n.id);
    const porNegocio = [];
    for (const id of ids) porNegocio.push(await App.api(`/api/projecao?negocio_id=${id}`));
    const diverge = [];
    for (const lc of corp.linhas) {
      for (const k of ['realizado', 'projetado', 'projecao', 'proposta']) {
        const partes = porNegocio.map((d) => (d.linhas.find((x) => x.codigo === lc.codigo) || {})[k]);
        const esperado = partes.some((v) => v === null || v === undefined)
          ? null : partes.reduce((a, v) => a + v, 0);
        const ok = esperado === null ? lc[k] === null : Math.abs(lc[k] - esperado) <= 0.5;
        if (!ok) diverge.push(`${lc.codigo}.${k}: ${lc[k]} ≠ ${esperado}`);
      }
    }
    const painel = await App.api(`/api/painel?ciclo_id=${App.contexto.cicloId}`);
    const linhaCorp = painel.linhas.find((x) => x.negocio_id === null);
    const somaNeg = (c) => painel.linhas.filter((x) => x.negocio_id !== null)
      .reduce((a, x) => a + (x[c] || 0), 0);
    return {
      corporativo: corp.corporativo === true, nLinhas: corp.linhas.length, nNegocios: ids.length,
      declarados: corp.negocios_consolidados, filiais: corp.filiais.length,
      podeEditar: corp.pode_editar, diverge,
      rolRealizado: (corp.linhas.find((x) => x.codigo === '3') || {}).realizado,
      painelCorp: linhaCorp ? linhaCorp.projecao_rol : undefined,
      painelCorpLiquido: linhaCorp ? linhaCorp.projecao_liquido : undefined,
      painelSoma: somaNeg('projecao_rol'), painelSomaLiquido: somaNeg('projecao_liquido'),
      cardRol: painel.consolidado.projecao_rol, cardLiquido: painel.consolidado.projecao_liquido,
      comProjecao: painel.consolidado.com_projecao,
      projecaoRolCorp: (corp.linhas.find((x) => x.codigo === '3') || {}).projecao,
      liquidoCorp: (corp.linhas.find((x) => x.codigo === '18') || {}).projecao,
    };
  });
  t(`${l} a API devolve o consolidado, só para leitura e sem filiais`,
    r.corporativo && r.nLinhas >= 45 && r.filiais === 0 && r.podeEditar === false,
    `${r.nLinhas} linha(s), filiais ${r.filiais}, editar ${r.podeEditar}`);
  t(`${l} diz de quantos negócios é a soma, e são todos os do seletor`,
    r.declarados === r.nNegocios && r.nNegocios >= 2, `${r.declarados} de ${r.nNegocios}`);
  t(`${l} cada conta é a soma da mesma conta nos negócios (realizado, projetado, projeção e proposta)`,
    r.diverge.length === 0, r.diverge.slice(0, 3).join(' | '));
  // Âncora externa: ROL realizada jan–out, 11 negócios, somada mês a mês no Qlik
  // (2.885.752.746). Tolerância de R$ 200: arredondamento ao real por negócio e mês.
  t(`${l} a ROL realizada bate com a soma mês a mês do Qlik (R$ 2.885.752.746)`,
    Math.abs(r.rolRealizado - 2885752746) <= 200, String(r.rolRealizado));
  t(`${l} o Painel mostra no Corporativo a MESMA projeção da tela (ROL e resultado líquido)`,
    Math.abs(r.painelCorp - r.projecaoRolCorp) <= 0.5 && Math.abs(r.painelCorpLiquido - r.liquidoCorp) <= 0.5,
    `${r.painelCorp} / ${r.projecaoRolCorp}; ${r.painelCorpLiquido} / ${r.liquidoCorp}`);
  t(`${l} e o cartão do Painel NÃO conta o Corporativo duas vezes`,
    Math.abs(r.cardRol - r.painelSoma) <= 0.5 && Math.abs(r.cardLiquido - r.painelSomaLiquido) <= 0.5
      && r.comProjecao === r.nNegocios,
    `cartão ${r.cardRol} vs soma dos negócios ${r.painelSoma}; ${r.comProjecao} negócio(s) com DRE`);

  // A tela: a opção está no seletor, a tabela é só leitura e diz a cobertura.
  const escolher = (v) => page.evaluate((valor) => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => (valor === 'corp' ? x.value === 'corp' : x.textContent.includes(valor)));
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  }, v);
  await escolher('corp');
  const mostrou = await esperar(page, "!!document.querySelector('#projecao-corporativo-cobertura')", 15000);
  t(`${l} escolher o Corporativo no seletor abre a visão consolidada`, mostrou);
  const tela = await page.evaluate(() => ({
    selecionado: document.querySelector('#projecao-negocio').value,
    campos: document.querySelectorAll('.tabela-projecao input').length,
    linhas: document.querySelectorAll('.tabela-projecao tbody tr[data-conta]').length,
    cobertura: document.querySelector('#projecao-corporativo-cobertura').textContent.replace(/\s+/g, ' ').trim(),
    temModo: !!document.querySelector('input[name="projecao-modo"]'),
    temFilial: !!document.querySelector('#projecao-filial'),
    temPremissas: !!document.querySelector('.painel-premissas'),
  }));
  t(`${l} a tabela não tem campo de digitar, nem modo, nem filial, nem premissa`,
    tela.campos === 0 && !tela.temModo && !tela.temFilial && !tela.temPremissas && tela.selecionado === 'corp',
    JSON.stringify(tela));
  t(`${l} e diz quantos negócios já lançaram proposta`,
    /\d+ de \d+ negócios já lançaram proposta/.test(tela.cobertura), tela.cobertura.slice(0, 90));

  // E voltar a um negócio devolve a tela editável.
  await escolher('PECUARIA');
  const voltou = await esperar(page,
    "!document.querySelector('#projecao-corporativo-cobertura') && document.querySelectorAll('.tabela-projecao input.celula-proposta').length > 0", 15000);
  t(`${l} voltar a um negócio devolve a tela de lançar`, voltou);
}

/**
 * O crescimento das despesas com pessoas (pedido do cliente, 2026-11-17): mais
 * uma premissa do negócio, por ano, que vale para as filiais e é REGISTRO.
 *
 * O que a prova mede é o que um campo novo costuma errar: gravar de verdade
 * (banco, não memória da página), ficar POR ANO (2027 não vaza para 2028), ser
 * herdado pela filial sem poder ser lançado nela, recusar o que está fora da
 * faixa e — o ponto — NÃO mover a proposta de linha nenhuma.
 */
async function provasProjecaoPessoas(page, largura) {
  const l = `[${largura}] Despesas com pessoas:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  const negocioId = await page.evaluate(() => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => x.textContent.includes('PECUARIA')) || s.options[0];
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return o.value;
  });
  await new Promise((r) => setTimeout(r, 1500));

  const banco = () => page.evaluate(async (n) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    const filial = d.filiais[0]
      ? (await App.api(`/api/projecao?negocio_id=${n}&filial_id=${d.filiais[0].id}`)).filial : null;
    return {
      anos: d.premissas_por_ano, anoProposta: d.ano_planejamento, anosPremissa: d.anos_premissa,
      propostas: JSON.stringify(d.linhas.map((x) => [x.codigo, x.proposta])),
      linhas: Object.fromEntries(d.linhas.map((x) => [x.codigo, { proposta: x.proposta, projecao: x.projecao, origem: x.proposta_origem, nivel: x.nivel }])),
      filial: filial ? filial.premissas.PESSOAS : undefined,
      pessoal: d.pessoal_diretriz,
    };
  }, negocioId);
  const lancar = (valor, ano) => page.evaluate(async ([n, v, a]) => {
    try {
      await App.api('/api/projecao/premissa', { negocio_id: Number(n), chave: 'PESSOAS', valor: v, ano: a });
      return 'OK';
    } catch (e) { return e.message; }
  }, [negocioId, valor, ano]);

  const antes = await banco();
  const anoP = antes.anoProposta;
  const outroAno = antes.anosPremissa.find((a) => a !== anoP);
  const guardado = { [outroAno]: antes.anos[outroAno]?.PESSOAS ?? null };

  // 2027 tem DIRETRIZ: o reajuste de pessoal é 5,50% para todos e não se digita.
  t(`${l} no ano da proposta o reajuste é o da diretriz (5,50%), sem campo`,
    antes.anos[anoP].PESSOAS === 5.5 && !(await page.evaluate(() => !!document.querySelector('#premissa-PESSOAS'))),
    JSON.stringify(antes.anos[anoP]));
  const fixo = await lancar(4.5, anoP);
  t(`${l} e a API recusa lançá-lo em ${anoP}`, /Fixado pela diretriz/.test(fixo), fixo);
  // A linha 8.5 cresce pela conta da diretriz (reajuste + vale, prêmios e PPR).
  const l85 = antes.linhas['8.5'];
  t(`${l} a linha Despesas com Pessoal segue a conta da diretriz`,
    l85.origem !== 'PREMISSA' || (antes.pessoal && Math.abs(l85.proposta - antes.pessoal.proposta) < 2),
    JSON.stringify([l85, antes.pessoal && antes.pessoal.proposta]));

  // Em ano SEM diretriz o campo existe e grava — pela TELA, como o usuário.
  await page.evaluate((a) => {
    const s = document.querySelector('#premissa-ano'); s.value = String(a); s.dispatchEvent(new Event('change'));
  }, outroAno);
  await new Promise((r) => setTimeout(r, 300));
  const campo = await page.evaluate(() => {
    const c = document.querySelector('#premissa-PESSOAS');
    return c ? { desabilitado: c.disabled, rotulo: document.querySelector('label[for="premissa-PESSOAS"]')?.textContent.trim() } : null;
  });
  t(`${l} em ${outroAno} o painel tem o campo, habilitado no negócio`,
    !!campo && campo.desabilitado === false && /pessoas/i.test(campo.rotulo), JSON.stringify(campo));
  await page.evaluate(() => {
    const i = document.querySelector('#premissa-PESSOAS'); i.focus(); i.value = '4,5'; i.blur();
  });
  await new Promise((r) => setTimeout(r, 1200));
  let b = await banco();
  t(`${l} digitar na tela GRAVA no banco, no ano escolhido`,
    b.anos[outroAno].PESSOAS === 4.5, JSON.stringify(b.anos[outroAno]));
  t(`${l} e a proposta de ${anoP} não se mexe (o lançamento é de outro ano)`,
    b.propostas === antes.propostas);

  // Por ano: cada um tem o seu.
  t(`${l} lança em outro ano pela API`, (await lancar(3, outroAno)) === 'OK');
  b = await banco();
  t(`${l} cada ano tem o seu valor, sem herdar do outro`,
    b.anos[outroAno].PESSOAS === 3 && b.anos[anoP].PESSOAS === 5.5,
    `${anoP}=${b.anos[anoP].PESSOAS} ${outroAno}=${b.anos[outroAno].PESSOAS}`);
  t(`${l} a filial herda o valor do negócio`, b.filial === 5.5 || b.filial === undefined, String(b.filial));

  // Recusas.
  const alto = await lancar(101, outroAno);
  const texto = await lancar('abc', outroAno);
  t(`${l} recusa fora de 0–100% e o que não é número`,
    /fora de faixa/.test(alto) && /número/.test(texto), `${alto} | ${texto}`);
  const naFilial = await page.evaluate(async ([n]) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    if (!d.filiais[0]) return 'sem filial';
    try {
      await App.api('/api/projecao/premissa', { negocio_id: Number(n), chave: 'PESSOAS', valor: 9, filial_id: d.filiais[0].id });
      return 'ACEITOU';
    } catch (e) { return e.message; }
  }, [negocioId]);
  t(`${l} lançar pela filial é recusado, dizendo para lançar no negócio`,
    naFilial === 'sem filial' || /negócio inteiro/.test(naFilial), naFilial);

  // Devolve a massa como estava, e o painel ao ano da proposta.
  await lancar(guardado[outroAno] === null ? '' : guardado[outroAno], outroAno);
  await page.evaluate((a) => {
    const s = document.querySelector('#premissa-ano'); if (s) { s.value = String(a); s.dispatchEvent(new Event('change')); }
  }, anoP);
  b = await banco();
  t(`${l} a massa volta ao que era`,
    (b.anos[outroAno]?.PESSOAS ?? null) === guardado[outroAno], JSON.stringify(b.anos[outroAno]));
}

/**
 * A tecla de sinal no celular (pedido do cliente, 2026-11-18): o teclado
 * numérico do iPhone não tem o "−", e quem lançava valor negativo pelo celular
 * simplesmente não podia.
 *
 * No celular a prova faz o caminho inteiro, com TOQUE de verdade: foca a célula,
 * digita, toca na tecla, e confere que (a) o foco não saiu do campo — um blur
 * gravaria o valor pela metade —, (b) o texto virou negativo e voltou ao tocar
 * de novo, e (c) o que o BANCO guarda é o valor negativo. No desktop a prova é
 * o oposto: a tecla não pode aparecer, onde o teclado já tem o sinal.
 */
async function provasSinalNoCelular(page, largura) {
  const l = `[${largura}] Tecla de sinal:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  const negocioId = await page.evaluate(() => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => x.textContent.includes('PECUARIA')) || s.options[0];
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return o.value;
  });
  await new Promise((r) => setTimeout(r, 1500));

  const SEL = '.tabela-projecao input.celula-proposta[data-conta="8.1"]';
  const focar = () => page.evaluate((sel) => {
    const i = document.querySelector(sel);
    if (!i) return false;
    i.scrollIntoView({ block: 'center' });
    i.focus();
    return true;
  }, SEL);
  const estado = () => page.evaluate((sel) => {
    const b = document.getElementById('sinal-tecla');
    const i = document.querySelector(sel);
    const r = b && !b.hidden ? b.getBoundingClientRect() : null;
    return {
      toque: window.matchMedia('(pointer: coarse)').matches,
      visivel: !!r && r.width > 0,
      dentro: !!r && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
      valor: i ? i.value : null,
      focado: !!i && document.activeElement === i,
    };
  }, SEL);

  if (!(await focar())) {
    t(`${l} a célula de proposta existe e é editável`, false);
    return;
  }
  await new Promise((r) => setTimeout(r, 300));
  const e0 = await estado();

  if (!e0.toque) {
    t(`${l} em tela SEM toque (teclado com sinal) a tecla não aparece`, !e0.visivel, JSON.stringify(e0));
    await page.evaluate(() => document.activeElement.blur());
    return;
  }

  t(`${l} em tela de toque a tecla aparece ao focar o campo, dentro da tela`,
    e0.visivel && e0.dentro, JSON.stringify(e0));
  if (!e0.visivel) {
    // Sem a tecla não há o que tocar: registra a falha e segue, em vez de
    // derrubar a bateria inteira numa exceção.
    await page.evaluate(() => document.activeElement.blur());
    return;
  }

  // Digita 500 sem sair do campo, e toca na tecla.
  await page.evaluate((sel) => { document.querySelector(sel).value = '500'; }, SEL);
  await page.tap('#sinal-tecla');
  let e = await estado();
  t(`${l} tocar na tecla deixa o valor negativo e o foco CONTINUA no campo`,
    e.valor === '-500' && e.focado, JSON.stringify(e));
  await page.tap('#sinal-tecla');
  e = await estado();
  t(`${l} tocar de novo volta ao positivo`, e.valor === '500' && e.focado, JSON.stringify(e));
  await page.tap('#sinal-tecla');

  // Sai do campo: é o blur que grava.
  await page.evaluate(() => document.activeElement.blur());
  await new Promise((r) => setTimeout(r, 1500));
  const guardado = await page.evaluate(async ([n]) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    const x = d.linhas.find((q) => q.codigo === '8.1');
    return { proposta: x.proposta, origem: x.proposta_origem };
  }, [negocioId]);
  t(`${l} e o banco guarda o valor NEGATIVO lançado pelo celular`,
    guardado.proposta === -500 && guardado.origem === 'VALOR', JSON.stringify(guardado));
  const esconde = await estado();
  t(`${l} sem foco a tecla some`, esconde.visivel === false, JSON.stringify(esconde));

  // Devolve a massa: célula vazia vale a projeção.
  await focar();
  await page.evaluate((sel) => { const i = document.querySelector(sel); i.value = ''; i.blur(); }, SEL);
  await new Promise((r) => setTimeout(r, 1500));
  const limpo = await page.evaluate(async ([n]) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    return d.linhas.find((q) => q.codigo === '8.1').proposta_origem;
  }, [negocioId]);
  t(`${l} a massa volta ao que era`, limpo === 'PROJECAO', limpo);
}

/**
 * Pessoas e benefícios por negócio (pedido do cliente, 2026-11-18): o quadro de
 * colaboradores da DRE e o que o negócio paga de alimentação e de abono.
 *
 * Os números são de MÃO, e dois deles vêm do Qlik (carga de 23/11/2026): Supermercados tem 402
 * colaboradores em novembro de 2026, e os dez negócios com quadro somam 1.334.
 * 402 × R$ 500 × 12 = R$ 2.412.000 de alimentação; sem o abono de resultado, a
 * despesa cai de R$ 5.788.800 para R$ 3.376.800. Uma prova que refizesse a conta
 * com a mesma fórmula do código passaria sem provar nada.
 */
async function provasPessoasEBeneficios(page, largura) {
  const l = `[${largura}] Pessoas e benefícios:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  const escolher = (v) => page.evaluate((valor) => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => (valor === 'corp' ? x.value === 'corp' : x.textContent.includes(valor)));
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return o.value;
  }, v);
  const aguardar = (fn) => esperar(page, fn, 15000);

  const negocioId = await escolher('SUPERMERCADOS');
  await aguardar("!!document.querySelector('.painel-premissas .bloco-pessoas .celula-beneficio')");
  await new Promise((r) => setTimeout(r, 600));

  const api = (n) => page.evaluate(async (id) => {
    const d = await App.api(`/api/projecao?negocio_id=${id}`);
    return { ano: d.ano_planejamento, pessoas: d.pessoas };
  }, n);
  const a0 = await api(negocioId);
  const ano = a0.ano;
  const calc = a0.pessoas.por_ano[ano];
  t(`${l} o quadro vem da DRE: Supermercados tem 402 colaboradores em novembro`,
    a0.pessoas.base && a0.pessoas.base.colaboradores === 402 && a0.pessoas.base.mes === 11,
    JSON.stringify(a0.pessoas.base));
  t(`${l} alimentação do ano: 402 × R$ 500 × 12 = R$ 2.412.000`, Math.abs(calc.anual.alimentacao - 2412000) < 0.5,
    String(calc.anual.alimentacao));
  t(`${l} sem o abono de resultado a despesa cai de R$ 5.788.800 para R$ 3.376.800`,
    Math.abs(calc.anual.total - 5788800) < 0.5 && Math.abs(calc.sem_resultado_anual - 3376800) < 0.5,
    `${calc.anual.total} / ${calc.sem_resultado_anual}`);

  const tela = () => page.evaluate(() => {
    // Desde 2026-11-21 pessoas e benefícios moram NO bloco das premissas
    // (`.bloco-pessoas`), e não num cartão à parte.
    const painel = document.querySelector('.painel-premissas');
    const c = painel.querySelector('.bloco-pessoas');
    const v = (k) => painel.querySelector(`[data-pessoas="${k}"]`)?.textContent.replace(/\s+/g, ' ').trim() ?? null;
    return {
      quadro: c.querySelector('#pessoas-quadro')?.textContent.replace(/\s+/g, ' ').trim(),
      cartaoSeparado: !!document.querySelector('#secao-projecao .painel-pessoas'),
      campos: [...document.querySelectorAll('#secao-projecao .celula-beneficio')].map((i) => i.dataset.chave),
      noCartao: [...c.querySelectorAll('.celula-beneficio')].map((i) => i.dataset.chave),
      noPainel: [...painel.querySelectorAll('.celula-beneficio')].map((i) => i.dataset.chave)
        .filter((k) => ['ALIMENTACAO', 'ASSIDUIDADE', 'RESULTADO'].includes(k)),
      fixosNoPainel: [...document.querySelectorAll('.painel-premissas [data-diretriz]')].map((i) => i.dataset.diretriz)
        .filter((k) => ['ALIMENTACAO', 'ASSIDUIDADE', 'RESULTADO'].includes(k)),
      abonoTotal: document.querySelector('#abono-total')?.textContent.replace(/\s+/g, ' ').trim(),
      travados: [...document.querySelectorAll('#secao-projecao .celula-beneficio')].filter((i) => i.disabled).length,
      alimentacao: v('alimentacao'), resultado: v('resultado'), total: v('total'), semResultado: v('sem_resultado'),
      colabPlaceholder: c.querySelector('#beneficio-COLABORADORES')?.placeholder,
      explica: c.textContent.includes('equivalentes'),
    };
  });
  let e = await tela();
  t(`${l} o cartão mostra o quadro (402) e diz que é do último mês carregado`,
    /402/.test(e.quadro) && /nov/i.test(e.quadro) && e.colabPlaceholder === '402', JSON.stringify(e.quadro));
  t(`${l} e explica que o número já é de colaboradores equivalentes (a divisão entre negócios)`, e.explica);
  t(`${l} pessoas e benefícios ficam no MESMO bloco das premissas, sem cartão separado`,
    !e.cartaoSeparado && e.noCartao.length === 3, JSON.stringify({ separado: e.cartaoSeparado, campos: e.noCartao }));
  // Em 2027 vale e abono são da DIRETRIZ: aparecem no painel das premissas, fixos.
  t(`${l} vale alimentação e abono ficam no painel das premissas, fixos pela diretriz em ${ano}`,
    e.noPainel.length === 0 && e.fixosNoPainel.join() === 'ALIMENTACAO,ASSIDUIDADE,RESULTADO',
    `${e.noPainel.join()} | ${e.fixosNoPainel.join()}`);
  // Os editáveis: os três do bloco de pessoas (o PPR é diretriz fixa desde 2026-11-26).
  t(`${l} o cartão tem colaboradores e as duas previsões, e os campos estão habilitados`,
    e.noCartao.join() === 'COLABORADORES,PCT_ASSIDUIDADE,PCT_RESULTADO'
      && e.campos.slice().sort().join() === 'COLABORADORES,PCT_ASSIDUIDADE,PCT_RESULTADO' && e.travados === 0,
    e.campos.join());
  t(`${l} o abono de 2027 é R$ 700 (R$ 200 de assiduidade + R$ 500 de resultado) e o vale R$ 500`,
    /R\$ 700/.test(e.abonoTotal) && /R\$ 200 de assiduidade/.test(e.abonoTotal) && /R\$ 500 se o negócio/.test(e.abonoTotal)
      && /Vale alimentação: R\$ 500/.test(e.abonoTotal), e.abonoTotal);
  t(`${l} a tela mostra a conta: R$ 2.412.000 de alimentação e R$ 5.788.800 no total`,
    /2\.412\.000/.test(e.alimentacao) && /5\.788\.800/.test(e.total) && /3\.376\.800/.test(e.semResultado),
    JSON.stringify([e.alimentacao, e.total, e.semResultado]));

  // Digitar pela TELA: o abono de resultado em 50% dos meses.
  await page.evaluate(() => {
    const i = document.querySelector('#beneficio-PCT_RESULTADO'); i.focus(); i.value = '50'; i.blur();
  });
  await new Promise((r) => setTimeout(r, 1500));
  let a = await api(negocioId);
  t(`${l} digitar na tela GRAVA no banco e a previsão muda (resultado: R$ 1.206.000)`,
    a.pessoas.digitados[ano].PCT_RESULTADO === 50 && Math.abs(a.pessoas.por_ano[ano].anual.resultado - 1206000) < 0.5,
    JSON.stringify(a.pessoas.digitados[ano]));
  e = await tela();
  t(`${l} e o bloco se repinta com o número novo`, /1\.206\.000/.test(e.resultado) && /4\.582\.800/.test(e.total),
    JSON.stringify([e.resultado, e.total]));

  // Por ano: outro ano não herda.
  const outroAno = a.pessoas.por_ano && Object.keys(a.pessoas.por_ano).find((k) => Number(k) !== ano);
  const post = (corpo) => page.evaluate(async (c) => {
    try { await App.api('/api/projecao/beneficio', c); return 'OK'; } catch (er) { return er.message; }
  }, { negocio_id: Number(negocioId), ...corpo });
  t(`${l} lança em outro ano pela API`, (await post({ chave: 'ALIMENTACAO', valor: 700, ano: Number(outroAno) })) === 'OK');
  a = await api(negocioId);
  t(`${l} cada ano tem o seu valor (${ano} segue em R$ 500, ${outroAno} em R$ 700)`,
    Math.abs(a.pessoas.por_ano[ano].anual.alimentacao - 2412000) < 0.5
      && Math.abs(a.pessoas.por_ano[outroAno].anual.alimentacao - 402 * 700 * 12) < 0.5,
    `${a.pessoas.por_ano[ano].anual.alimentacao} / ${a.pessoas.por_ano[outroAno].anual.alimentacao}`);

  // Recusas.
  const r1 = await post({ chave: 'PCT_RESULTADO', valor: 150 });
  const r2 = await post({ chave: 'ALIMENTACAO', valor: -5, ano: Number(outroAno) });
  const r5 = await post({ chave: 'ALIMENTACAO', valor: 600 });
  t(`${l} em ${ano} o vale é da diretriz: lançá-lo é recusado`, /Fixado pela diretriz/.test(r5), r5);
  const r3 = await post({ chave: 'SALARIO', valor: 1 });
  const r4 = await post({ chave: 'ALIMENTACAO', valor: 'abc', ano: Number(outroAno) });
  t(`${l} recusa percentual fora de 0–100, valor negativo, campo desconhecido e texto`,
    /fora de faixa/.test(r1) && /fora de faixa/.test(r2) && /desconhecido/.test(r3) && /número/.test(r4),
    [r1, r2, r3, r4].map((x) => x.slice(0, 28)).join(' | '));

  // Corporativo: só totaliza.
  await escolher('corp');
  await aguardar("!!document.querySelector('#projecao-corporativo-cobertura')");
  const corp = await page.evaluate(async () => {
    const c = await App.api('/api/projecao?corporativo=1');
    const soma = { colab: 0, total: 0, n: 0 };
    for (const n of c.negocios) {
      const d = await App.api(`/api/projecao?negocio_id=${n.id}`);
      const p = d.pessoas.por_ano[c.ano_planejamento];
      if (p) { soma.colab += p.colaboradores; soma.total += p.anual.total; soma.n++; }
      if ((d.pessoas.digitados[c.ano_planejamento] || {}).COLABORADORES !== undefined) soma.override = true;
    }
    return {
      colab: c.pessoas.por_ano[c.ano_planejamento].colaboradores,
      total: c.pessoas.por_ano[c.ano_planejamento].anual.total,
      negocios: c.pessoas.por_ano[c.ano_planejamento].negocios,
      soma,
      campos: document.querySelectorAll('.painel-pessoas .celula-beneficio').length,
      // Para o ADMIN (a bateria) o "Pessoas e benefícios" mora no cartão "Diretrizes de pessoal"
      // desde 2026-11-27 (o quadro `#pessoas-quadro`); para os demais, no cartão de sempre.
      card: !!document.querySelector('.painel-pessoas, .painel-simulador #pessoas-quadro'),
      texto: document.querySelector('#pessoas-quadro')?.textContent.replace(/\s+/g, ' ').trim(),
    };
  });
  t(`${l} o Corporativo SOMA os negócios (colaboradores e despesa), sem campo nenhum`,
    corp.card && corp.campos === 0 && corp.colab === corp.soma.colab && Math.abs(corp.total - corp.soma.total) < 1 && corp.negocios === corp.soma.n,
    JSON.stringify(corp));
  // Âncora externa: só vale enquanto ninguém planejou contratação/desligamento
  // (COLABORADORES digitado) — senão o total deixa de ser o quadro da DRE, de
  // propósito, e a prova se declara não aplicável em vez de passar no vazio.
  t(corp.soma.override
    ? `${l} (há COLABORADORES digitado neste banco: a âncora dos 1.334 não se aplica)`
    : `${l} sem nenhum número digitado, são os 1.334 colaboradores dos 10 negócios (âncora do Qlik)`,
  corp.soma.override === true || corp.colab === 1334, String(corp.colab));

  // Devolve a massa: valor vazio apaga o lançado.
  await post({ chave: 'PCT_RESULTADO', valor: null });
  await post({ chave: 'ALIMENTACAO', valor: null, ano: Number(outroAno) });
  a = await api(negocioId);
  t(`${l} a massa volta ao que era`,
    Object.keys(a.pessoas.digitados[ano]).length === 0 && Object.keys(a.pessoas.digitados[outroAno]).length === 0,
    JSON.stringify(a.pessoas.digitados));
}

/**
 * A proposta nasce das premissas (pedido do cliente, 2026-11-18): a Receita de
 * Vendas cresce IPCA + PIB + crescimento desejado, e as Despesas com Pessoal só
 * o percentual de pessoas. Com IPCA 5, PIB 6, desejado 1 e pessoas 5,5: a Receita
 * cresce 12% e Pessoal 5,5%, e custos e demais linhas ficam na projeção.
 *
 * Roda dentro de `comPremissasNeutras`: parte de um negócio sem premissa nenhuma e
 * lança as quatro, para a conta ser de mão e não depender do que a massa tinha.
 * Mede a API, a TELA (o número que nasceu da premissa aparece no placeholder, em
 * itálico cinza, e o reajuste mostra os 12%), o Painel e a filial.
 */
async function provasCrescimentoPorPremissa(page, largura) {
  const l = `[${largura}] Crescimento por premissa:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  const negocioId = await page.evaluate((alvo) => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => x.textContent.includes(alvo)) || s.options[0];
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return o.value;
  }, NEGOCIO_PREMISSAS);
  await new Promise((r) => setTimeout(r, 1500));

  const api = (extra = '') => page.evaluate(async ([n, e]) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}${e}`);
    return { ano: d.ano_planejamento, linhas: Object.fromEntries(d.linhas.map((x) => [x.codigo, x])), d };
  }, [negocioId, extra]);
  const lancar = (chave, valor) => page.evaluate(async ([n, c, v]) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    await App.api('/api/projecao/premissa', { negocio_id: Number(n), chave: c, valor: v, ano: d.ano_planejamento });
  }, [negocioId, chave, valor]);

  // Sem crescimento desejado, a receita já cresce o IPCA + PIB da diretriz (6%).
  let a = await api();
  t(`${l} sem crescimento desejado a Receita cresce IPCA + PIB da diretriz: 4,5 + 1,5 = 6%`,
    a.linhas['1.1'].proposta_origem === 'PREMISSA' && Math.abs(a.linhas['1.1'].proposta - a.linhas['1.1'].projecao * 1.06) < 1);

  await lancar('CRESCIMENTO', 6);
  a = await api();
  const rec = a.linhas['1.1'];
  const pes = a.linhas['8.5'];
  const cus = a.linhas['4.1'];
  t(`${l} com 6% de desejado a Receita cresce 4,5 + 1,5 + 6 = 12%: proposta = projeção × 1,12, de origem PREMISSA`,
    rec.proposta_origem === 'PREMISSA' && Math.abs(rec.proposta - rec.projecao * 1.12) < 1, JSON.stringify([rec.projecao, rec.proposta, rec.proposta_origem]));
  t(`${l} Despesas com Pessoal segue a conta da diretriz (reajuste 5,5% + vale, prêmios e PPR)`,
    pes.proposta_origem === 'PREMISSA' && a.d.pessoal_diretriz && Math.abs(pes.proposta - a.d.pessoal_diretriz.proposta) < 2,
    JSON.stringify([pes.projecao, pes.proposta, a.d.pessoal_diretriz && a.d.pessoal_diretriz.proposta]));
  t(`${l} o Custo das Vendas acompanha a receita (× 1,12) e as demais despesas NÃO crescem`,
    cus.proposta_origem === 'PREMISSA' && Math.abs(cus.proposta - cus.projecao * 1.12) < 1
      && a.linhas['8.1'].proposta_origem === 'PROJECAO', JSON.stringify([cus.proposta_origem, a.linhas['8.1'].proposta_origem]));

  // A TELA.
  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('.tabela-projecao')", 15000);
  await page.evaluate((n) => {
    const s = document.querySelector('#projecao-negocio'); s.value = n;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  }, negocioId);
  await new Promise((r) => setTimeout(r, 1500));
  const tela = await page.evaluate(() => {
    const tr = document.querySelector('.tabela-projecao tbody tr[data-conta="1.1"]');
    const td = [...tr.querySelectorAll('td')];
    const prop = td[5].querySelector('input');
    const rea = td[7].querySelector('input');
    const n = (s) => Number(String(s).replace(/\./g, '').replace(',', '.').replace('%', '').trim());
    return {
      valor: prop.value, placeholder: prop.placeholder, reajuste: rea.value, reajustePlaceholder: rea.placeholder,
      porOmissao: td[5].classList.contains('proposta-por-omissao'), origem: tr.dataset.origem,
      total: n(document.querySelector('[data-premissa="Cresc. Total"]').textContent),
      real: n(document.querySelector('[data-premissa="Cresc. Real"]').textContent),
    };
  });
  t(`${l} na tela a célula da Receita fica VAZIA (nada digitado) e mostra o número que nasceu da premissa`,
    tela.valor === '' && /\d/.test(tela.placeholder) && tela.porOmissao && tela.origem === 'PREMISSA', JSON.stringify(tela));
  t(`${l} e o reajuste mostra os 12% de onde ele veio`, /12,00%/.test(tela.reajustePlaceholder) && tela.reajuste === '', tela.reajustePlaceholder);
  t(`${l} Cresc. Total = 12% e Cresc. Real = 6% (exatamente o crescimento desejado)`,
    Math.abs(tela.total - 12) < 0.05 && Math.abs(tela.real - 6) < 0.05, `${tela.total} / ${tela.real}`);

  // O digitado manda.
  await page.evaluate(() => {
    const i = document.querySelector('.tabela-projecao tbody tr[data-conta="1.1"] input.celula-reajuste');
    i.focus(); i.value = '15'; i.blur();
  });
  await new Promise((r) => setTimeout(r, 1500));
  a = await api();
  // 15%, e não um número abaixo: desde 2026-11-21 o piso (os 12%) trava a digitação.
  t(`${l} um reajuste digitado na Receita (15%) vence o crescimento por omissão (12%)`,
    a.linhas['1.1'].proposta_origem === 'PERCENTUAL' && Math.abs(a.linhas['1.1'].proposta - a.linhas['1.1'].projecao * 1.15) < 1,
    JSON.stringify([a.linhas['1.1'].proposta_origem, a.linhas['1.1'].proposta]));
  await page.evaluate(() => {
    const i = document.querySelector('.tabela-projecao tbody tr[data-conta="1.1"] input.celula-reajuste');
    i.focus(); i.value = ''; i.blur();
  });
  await new Promise((r) => setTimeout(r, 1500));
  a = await api();
  t(`${l} apagar o reajuste devolve a linha à premissa (12%)`, a.linhas['1.1'].proposta_origem === 'PREMISSA'
    && Math.abs(a.linhas['1.1'].proposta - a.linhas['1.1'].projecao * 1.12) < 1);

  // O Painel faz a MESMA conta (ROL e resultado líquido da proposta).
  const painel = await page.evaluate(async ([n]) => {
    const p = await App.api(`/api/painel?ciclo_id=${App.contexto.cicloId}`);
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    const linha = p.linhas.find((x) => x.negocio_id !== null && String(x.negocio_id) === String(n));
    const g = (c) => d.linhas.find((x) => x.codigo === c).proposta;
    return { rolPainel: linha.proposta_rol, rol: g('3'), liqPainel: linha.proposta_liquido, liq: g('18') };
  }, [negocioId]);
  t(`${l} o Painel faz a mesma conta da tela (ROL e resultado líquido da proposta)`,
    Math.abs(painel.rolPainel - painel.rol) < 0.5 && Math.abs(painel.liqPainel - painel.liq) < 0.5, JSON.stringify(painel));

  // A filial herda as premissas, e a soma das filiais continua fechando com o negócio.
  const fil = await page.evaluate(async ([n]) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    if (!d.filiais.length) return null;
    const f = await App.api(`/api/projecao?negocio_id=${n}&filial_id=${d.filiais[0].id}`);
    const l = f.filial.linhas.find((x) => x.codigo === '1.1');
    const neg = d.linhas.find((x) => x.codigo === '1.1');
    return { origem: l.proposta_origem, ok: Math.abs(l.proposta - l.projecao * 1.12) < 1,
      distribuir: neg.proposta - neg.distribuido };
  }, [negocioId]);
  t(`${l} a filial herda: a Receita dela também cresce 12%`, fil === null || (fil.origem === 'PREMISSA' && fil.ok), JSON.stringify(fil));
  t(`${l} e a soma das filiais segue fechando com o negócio (a distribuir ≈ 0)`,
    fil === null || Math.abs(fil.distribuir) < 100, JSON.stringify(fil));
}

/**
 * Faixa das premissas: IPCA, PIB e crescimento das despesas com pessoas aceitam
 * de 0% a 100% — o zero vale, o negativo não, e a recusa diz o porquê. O
 * CRESCIMENTO DESEJADO do faturamento aceita NEGATIVO (pedido do cliente,
 * 2026-11-19: um negócio pode planejar encolher a receita), de −100% a 100%, e
 * por isso o campo dele oferece a tecla "−/+" do celular.
 *
 * E o efeito na DRE (pedido do mesmo dia): mudar IPCA, PIB ou o crescimento
 * desejado repinta a proposta na hora — o reajuste da Receita de Vendas é a soma
 * dos três.
 *
 * Roda dentro de `comPremissasNeutras`: lança e apaga premissas do negócio de prova.
 */
async function provasCrescimentoPositivo(page, largura) {
  const l = `[${largura}] Faixa das premissas:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  const negocioId = await page.evaluate((alvo) => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => x.textContent.includes(alvo)) || s.options[0];
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return o.value;
  }, NEGOCIO_PREMISSAS);
  await new Promise((r) => setTimeout(r, 1500));

  // O ano de cada chave: no da proposta, IPCA, PIB e pessoal são da DIRETRIZ e
  // não se lançam — a faixa se prova no ano seguinte, que não tem diretriz.
  const tenta = (chave, valor) => page.evaluate(async ([n, c, v]) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    const fixas = Object.keys((((d.diretriz || {})[d.ano_planejamento]) || {}).premissas || {});
    const ano = fixas.includes(c) ? d.anos_premissa.find((x) => x !== d.ano_planejamento) : d.ano_planejamento;
    try {
      await App.api('/api/projecao/premissa', { negocio_id: Number(n), chave: c, valor: v, ano });
      return 'OK';
    } catch (e) { return e.message; }
  }, [negocioId, chave, valor]);
  const guardado = (chave) => page.evaluate(async ([n, c]) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    const fixas = Object.keys((((d.diretriz || {})[d.ano_planejamento]) || {}).premissas || {});
    const ano = fixas.includes(c) ? d.anos_premissa.find((x) => x !== d.ano_planejamento) : d.ano_planejamento;
    return (d.premissas_por_ano[ano] || {})[c] ?? null;
  }, [negocioId, chave]);

  for (const chave of ['IPCA', 'PIB', 'PESSOAS']) {
    const neg = await tenta(chave, -1);
    const pouco = await tenta(chave, -0.01);
    t(`${l} ${chave}: negativo (−1 e −0,01) é recusado, dizendo que deve ser positivo`,
      /positivo/.test(neg) && /positivo/.test(pouco), `${neg.slice(0, 60)} | ${pouco.slice(0, 30)}`);
    const zero = await tenta(chave, 0);
    const cem = await tenta(chave, 100);
    const acima = await tenta(chave, 100.5);
    t(`${l} ${chave}: 0% e 100% valem, 100,5% não`,
      zero === 'OK' && cem === 'OK' && /fora de faixa/.test(acima), `${zero} | ${cem} | ${acima.slice(0, 30)}`);
    await tenta(chave, 7);
    await tenta(chave, -3);
    t(`${l} ${chave}: o recusado não sobrescreve o valor gravado (continua 7)`, (await guardado(chave)) === 7, String(await guardado(chave)));
    await tenta(chave, null);
  }
  {
    const neg = await tenta('CRESCIMENTO', -5);
    const gravadoNeg = await guardado('CRESCIMENTO');
    const piso = await tenta('CRESCIMENTO', -100);
    const abaixo = await tenta('CRESCIMENTO', -100.5);
    const acima = await tenta('CRESCIMENTO', 100.5);
    t(`${l} CRESCIMENTO: negativo vale (−5% gravado; −100% é o piso, −100,5% e 100,5% não)`,
      neg === 'OK' && gravadoNeg === -5 && piso === 'OK' && /fora de faixa/.test(abaixo) && /fora de faixa/.test(acima),
      `${neg} | ${gravadoNeg} | ${piso} | ${abaixo.slice(0, 30)} | ${acima.slice(0, 30)}`);
    await tenta('CRESCIMENTO', null);
  }

  // A tela: digitar −2 no crescimento desejado grava e a DRE muda NA HORA — o
  // reajuste da Receita de Vendas é IPCA + PIB + o desejado, e as linhas que
  // acompanham a receita vão junto. Sem recarregar a página.
  await page.evaluate(() => { const s = document.querySelector('#projecao-negocio'); s.dispatchEvent(new Event('change', { bubbles: true })); });
  await new Promise((r) => setTimeout(r, 2000));
  const lerTela = () => page.evaluate(() => {
    const n = (x) => Number(String(x || '').replace('%', '').replace(/\./g, '').replace(',', '.').trim());
    const cel = (c, k) => document.querySelector(`.tabela-projecao [data-conta="${c}"] .${k}`);
    const ipca = n(document.querySelector('#premissa-IPCA')?.value ?? document.querySelector('[data-premissa="IPCA"]')?.textContent);
    // Sem lançamento, o reajuste por omissão mora no PLACEHOLDER do campo.
    const reaj = (c) => { const i = cel(c, 'celula-reajuste'); return n(i?.value || i?.placeholder); };
    return {
      reajuste: reaj('1.1'),
      custo: reaj('4.1'),
      sinal: document.querySelector('#premissa-CRESCIMENTO')?.hasAttribute('data-sinal'),
      ipca,
    };
  });
  const antes = await lerTela();
  const digitar = async (v) => {
    await page.evaluate(async (x) => {
      const i = document.querySelector('#premissa-CRESCIMENTO');
      i.focus(); i.value = x; i.blur();
      await new Promise((r) => setTimeout(r, 1500));
    }, v);
    return lerTela();
  };
  const menos = await digitar('-2');
  const mais = await digitar('2');
  t(`${l} o crescimento desejado oferece a tecla de sinal no celular`, antes.sinal === true, JSON.stringify(antes));
  t(`${l} −2% no crescimento desejado muda a DRE na hora: a Receita de Vendas cai 2 pontos de reajuste, e o custo acompanha`,
    Math.abs(menos.reajuste - (antes.reajuste - 2)) < 0.011 && Math.abs(menos.custo - menos.reajuste) < 0.011,
    JSON.stringify([antes, menos]));
  t(`${l} +2% sobe 4 pontos a partir do −2% (sem recarregar a página)`,
    Math.abs(mais.reajuste - (menos.reajuste + 4)) < 0.011 && Math.abs(mais.custo - mais.reajuste) < 0.011,
    JSON.stringify([menos, mais]));
  await digitar('');
  const nada = await guardado('CRESCIMENTO');
  t(`${l} apagar o desejado volta ao vazio`, nada === null, String(nada));
}

/**
 * As DIRETRIZES DO PLANEJAMENTO 2027 na tela (pedido do cliente, 2026-11-18):
 * valores fixos com selo, a API recusando-os, a despesa de pessoal com o PPR
 * mostrada e igual à linha 8.5 (o padrão e o mínimo dela, com o ⚠ abaixo), o
 * custo acompanhando a receita, e o destaque do resultado líquido negativo.
 */
async function provasDiretriz2027(page, largura) {
  const l = `[${largura}] Diretriz 2027:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abriu`, abriu);
  if (!abriu) return;
  const escolher = async (txt) => {
    await page.evaluate((x) => {
      document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
      const s = document.querySelector('#sel-negocio');
      s.value = [...s.options].find((o) => o.textContent.trim().endsWith(x)).value;
      s.dispatchEvent(new Event('change'));
    }, txt);
    await esperar(page, `document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.trim().endsWith(${JSON.stringify(txt)}) && !!document.querySelector('.tabela-projecao:not([data-velha])')`, 30000);
  };
  await escolher('- PECUARIA');
  const tela = await page.evaluate(() => {
    const n = (s) => Number(String(s || '').replace(/[^\d,-]/g, '').replace(',', '.'));
    const tx = (q) => document.querySelector(q)?.textContent.replace(/\s+/g, ' ').trim() || '';
    const d = SecaoProjecao.dados;
    const linha = (c) => d.linhas.find((x) => x.codigo === c);
    return {
      ipca: document.querySelector('#premissa-IPCA')?.value, pib: document.querySelector('#premissa-PIB')?.value,
      seloIpca: !!document.querySelector('[data-sugerida="IPCA"]'), pessoas: tx('[data-diretriz="PESSOAS"]'),
      // Desde 2026-11-25 o selo da diretriz é o da FAIXA dos valores fixos, não de cada um.
      naFaixaDiretriz: !!document.querySelector('.faixa-diretriz [data-diretriz="PESSOAS"]')
        && /diretriz/i.test(tx('.faixa-diretriz .faixa-titulo')),
      vale: tx('[data-diretriz="ALIMENTACAO"]'), assid: tx('[data-diretriz="ASSIDUIDADE"]'), result: tx('[data-diretriz="RESULTADO"]'),
      pprInput: document.querySelector('#beneficio-PPR_SALARIOS')?.value ?? null,
      pprFixo: tx('.faixa-diretriz [data-diretriz="PPR_SALARIOS"]'),
      campoIpca: !!document.querySelector('#premissa-IPCA'), campoDesejado: !!document.querySelector('#premissa-CRESCIMENTO'),
      campoVale: !!document.querySelector('#beneficio-ALIMENTACAO'), campoColab: !!document.querySelector('#beneficio-COLABORADORES'),
      ppr: n(tx('[data-pessoal="ppr"]')), total: n(tx('[data-pessoal="total"]')),
      estornos: [...document.querySelectorAll('.tabela-pessoal-diretriz tr[data-estorno]')].map((r) => r.dataset.estorno),
      baseSem: n(tx('[data-pessoal="base-sem"]')),
      pprBenef: n(tx('[data-pessoas="ppr"]')), benef: n(tx('[data-pessoas="total"]')), benefPpr: n(tx('[data-pessoas="total_ppr"]')),
      api: d.pessoal_diretriz, l85: linha('8.5'), l11: linha('1.1'), l41: linha('4.1'), l81: linha('8.1'),
    };
  });
  t(`${l} pessoal 5,50% fixo com o selo da diretriz; IPCA 4,5 e PIB 1,5 sugeridos, em campo editável`,
    /5,50%/.test(tela.pessoas) && tela.naFaixaDiretriz && tela.campoIpca && tela.ipca === '4,5' && tela.pib === '1,5' && tela.seloIpca,
    `${tela.ipca} | ${tela.pib} | ${tela.pessoas}`);
  t(`${l} vale R$ 500, assiduidade R$ 200, metas R$ 500, também fixos`,
    /R\$ 500/.test(tela.vale) && /R\$ 200/.test(tela.assid) && /R\$ 500/.test(tela.result) && !tela.campoVale,
    `${tela.vale} | ${tela.assid} | ${tela.result}`);
  t(`${l} o crescimento desejado e o quadro de colaboradores continuam do negócio`, tela.campoDesejado && tela.campoColab);
  // O PPR é DIRETRIZ FIXA (cliente, 2026-11-26: "decisão corporativa, impacta todos os negócios").
  t(`${l} o PPR (1,5 salário) está na faixa da diretriz, sem campo para o negócio`,
    tela.pprInput === null && /1,5 salário/.test(tela.pprFixo), JSON.stringify([tela.pprInput, tela.pprFixo]));
  t(`${l} o cartão de pessoas mostra o PPR (1,5 salário sobre a folha) e a proposta da 8.5, iguais aos da API`,
    tela.api && tela.ppr === Math.round(tela.api.ppr) && tela.total === Math.round(-tela.api.proposta) && tela.ppr > 0,
    JSON.stringify({ ppr: tela.ppr, total: tela.total }));
  // Estorno direto (2026-11-25): a provisão do PPR (3419), o prêmio (3398) e o vale (3339),
  // cada um jan–out ÷ 10 × 12, saem da base de 2026 (já sem a 3227).
  const somaEst = ((tela.api && tela.api.estornos) || []).reduce((a, x) => a + x.anual, 0);
  t(`${l} a base de 2026 sai sem a 3419, a 3398 e a 3339, projetadas para o ano (÷ corte × 12)`,
    tela.estornos.join() === '3419,3398,3339' && tela.api.estornos.every((x) => Math.abs(x.anual - x.realizado / tela.api.estornos_corte * 12) < 0.01)
    && Math.abs(tela.baseSem - Math.round(-tela.api.projecao_sem_ppr + somaEst)) <= 1 && Math.abs(tela.api.base - (-tela.api.projecao_sem_ppr + somaEst)) < 0.01,
    JSON.stringify({ estornos: tela.estornos, baseSem: tela.baseSem, api: tela.api && tela.api.estornos }));
  // Pedido do cliente (2026-11-23): "não encontrei o provisionamento do PPR" —
  // ele aparece também na tabela de benefícios, com o total benefícios + PPR.
  t(`${l} a provisão do PPR aparece na tabela de benefícios, igual à da linha 8.5, com o total benefícios + PPR`,
    tela.pprBenef === tela.ppr && tela.pprBenef > 0 && Math.abs(tela.benefPpr - (tela.benef + tela.pprBenef)) <= 1,
    JSON.stringify({ ppr: tela.pprBenef, benef: tela.benef, soma: tela.benefPpr }));
  t(`${l} sem lançamento, a linha 8.5 vale a conta da diretriz`,
    tela.l85.proposta_origem !== 'PREMISSA' || Math.abs(tela.l85.proposta - tela.api.proposta) < 2,
    JSON.stringify([tela.l85.proposta, tela.l85.proposta_origem, tela.api && tela.api.proposta]));
  const fRec = tela.l11.proposta / tela.l11.projecao;
  t(`${l} o custo das vendas acompanha a receita (mesma proporção) e as demais despesas não crescem`,
    (tela.l41.proposta_origem !== 'PREMISSA' || Math.abs(tela.l41.proposta / tela.l41.projecao - fRec) < 1e-9)
    && (tela.l81.proposta_origem !== 'PROJECAO' || tela.l81.proposta === tela.l81.projecao),
    JSON.stringify([fRec, tela.l41.proposta / tela.l41.projecao, tela.l41.proposta_origem]));

  const recusas = await page.evaluate(async () => {
    const id = Number(document.querySelector('#projecao-negocio').value);
    const tenta = async (url, corpo) => { try { await App.api(url, corpo); return 'aceita'; } catch (e) { return e.message; } };
    return {
      pessoas: await tenta('/api/projecao/premissa', { negocio_id: id, ano: 2027, chave: 'PESSOAS', valor: 7 }),
      vale: await tenta('/api/projecao/beneficio', { negocio_id: id, ano: 2027, chave: 'ALIMENTACAO', valor: 650 }),
      ppr: await tenta('/api/projecao/beneficio', { negocio_id: id, ano: 2027, chave: 'PPR_SALARIOS', valor: 2 }),
      pprMenos: await (async () => {
        const antes = (await App.api(`/api/projecao?negocio_id=${id}`)).pessoal_diretriz.ppr;
        const msg = await tenta('/api/projecao/beneficio', { negocio_id: id, ano: 2027, chave: 'PPR_SALARIOS', valor: 1 });
        const depois = (await App.api(`/api/projecao?negocio_id=${id}`)).pessoal_diretriz.ppr;
        const apaga = await tenta('/api/projecao/beneficio', { negocio_id: id, ano: 2027, chave: 'PPR_SALARIOS', valor: '' });
        const volta = (await App.api(`/api/projecao?negocio_id=${id}`)).pessoal_diretriz.ppr;
        return { msg, antes, depois, apaga, volta };
      })(),
      // Ano sem diretriz: o negócio digita (e a prova apaga em seguida).
      ppr2028: await tenta('/api/projecao/beneficio', { negocio_id: id, ano: 2028, chave: 'PPR_SALARIOS', valor: 2 }),
      pprFaixa: await tenta('/api/projecao/beneficio', { negocio_id: id, ano: 2028, chave: 'PPR_SALARIOS', valor: 13 }),
      pprApaga: await tenta('/api/projecao/beneficio', { negocio_id: id, ano: 2028, chave: 'PPR_SALARIOS', valor: '' }),
    };
  });
  t(`${l} a API recusa mudar o que a diretriz fixa`,
    /Fixado pela diretriz de 2027/.test(recusas.pessoas) && /Fixado pela diretriz de 2027/.test(recusas.vale), JSON.stringify(recusas));
  t(`${l} PPR de 2027 é recusado para cima (2) e para baixo (1): é diretriz fixa, e o PPR da 8.5 não muda`,
    /Fixado pela diretriz de 2027.*1,5 salário de PPR/.test(recusas.ppr) && /Fixado pela diretriz de 2027/.test(recusas.pprMenos.msg)
      && Math.abs(recusas.pprMenos.depois - recusas.pprMenos.antes) <= 1, JSON.stringify([recusas.ppr, recusas.pprMenos]));
  t(`${l} em 2028 (sem diretriz) o negócio lança o PPR, de 0 a 12 salários`,
    recusas.ppr2028 === 'aceita'
      && /0 e 12 salários/.test(recusas.pprFaixa) && recusas.pprApaga === 'aceita', JSON.stringify(recusas));

  // Mexer num benefício recalcula a linha 8.5 na hora — antes o cartão mudava
  // e a DRE ficava com o número de antes até recarregar a página.
  // A 8.5 se LANÇA de novo (pedido do cliente, 2026-11-23): o padrão do cartão é
  // também o MÍNIMO; abaixo dele a linha grava e sai com o ⚠ para validar.
  const minimo = await page.evaluate(async () => {
    const id = Number(document.querySelector('#projecao-negocio').value);
    const d0 = await App.api(`/api/projecao?negocio_id=${id}`);
    const l0 = d0.linhas.find((x) => x.codigo === '8.5');
    const estado = () => {
      const linha = document.querySelector('.tabela-projecao tr[data-conta="8.5"]');
      const l = SecaoProjecao.dados.linhas.find((x) => x.codigo === '8.5');
      return {
        input: !!linha?.querySelector('input.celula-proposta'),
        aviso: !!linha?.querySelector('.aviso-minimo-pessoal'),
        caixa: !!document.querySelector('#projecao-pessoal-minimo'),
        abaixo: l.abaixo_minimo_pessoal === true,
        origem: l.proposta_origem,
        proposta: l.proposta,
      };
    };
    const lancar = async (valor) => {
      const d = await App.api(`/api/projecao?negocio_id=${id}`);
      let msg = 'aceita';
      try {
        await App.api('/api/projecao/valor', { negocio_id: id, filial_id: 0, conta: '8.5', entrada: 'VALOR', valor, versao: d.versao });
      } catch (e) { msg = e.message; }
      await SecaoProjecao.carregar();
      return { msg, ...estado() };
    };
    if (d0.modo === 'FILIAL' || !l0.minimo_pessoal) return { pulou: d0.modo, minimo: l0.minimo_pessoal };
    const r = {
      minimo: l0.minimo_pessoal,
      padrao: { ...estado(), igualMinimo: Math.abs(l0.proposta - l0.minimo_pessoal) <= 1 },
      abaixo: await lancar(Math.round(l0.minimo_pessoal * 0.8)),
      acima: await lancar(Math.round(l0.minimo_pessoal * 1.1)),
    };
    r.apagado = await lancar('');
    return r;
  });
  if (minimo.pulou !== undefined) {
    t(`${l} a projeção do negócio de prova está no modo negócio e tem mínimo de pessoal`, false, JSON.stringify(minimo));
  } else {
    t(`${l} a linha Despesas com Pessoal tem célula de digitar, e o padrão é o próprio mínimo (sem ⚠)`,
      minimo.padrao.input && minimo.padrao.igualMinimo && !minimo.padrao.aviso && !minimo.padrao.abaixo,
      JSON.stringify(minimo.padrao));
    t(`${l} lançar 20% abaixo do mínimo GRAVA e põe o ⚠ na célula e a caixa de validação`,
      minimo.abaixo.msg === 'aceita' && minimo.abaixo.origem === 'VALOR' && minimo.abaixo.abaixo
      && minimo.abaixo.aviso && minimo.abaixo.caixa, JSON.stringify(minimo.abaixo));
    t(`${l} lançar 10% acima do mínimo (contratação, reajuste) grava sem ⚠`,
      minimo.acima.msg === 'aceita' && minimo.acima.origem === 'VALOR' && !minimo.acima.abaixo
      && !minimo.acima.aviso && !minimo.acima.caixa, JSON.stringify(minimo.acima));
    t(`${l} apagar devolve a linha ao padrão`,
      minimo.apagado.origem === 'PREMISSA' && Math.abs(minimo.apagado.proposta - minimo.minimo) <= 1,
      JSON.stringify(minimo.apagado));
  }

  const lerPessoal = () => page.evaluate(() => {
    const num = (t) => Number(String(t || '').replace(/[^0-9,-]/g, '').replace(',', '.'));
    return {
      card: num(document.querySelector('[data-pessoal="total"]')?.textContent),
      dre: num(document.querySelector('.tabela-projecao tr[data-conta="8.5"] input.celula-proposta')?.placeholder),
      campo: document.querySelector('#beneficio-PCT_RESULTADO')?.value ?? null,
    };
  });
  const p0 = await lerPessoal();
  if (p0.campo !== null) {
    const pct = p0.campo === '0' ? '50' : '0';
    await page.evaluate((v) => {
      const i = document.querySelector('#beneficio-PCT_RESULTADO'); i.focus(); i.value = v; i.blur();
    }, pct);
    await new Promise((r) => setTimeout(r, 1500));
    const p1 = await lerPessoal();
    t(`${l} mudar o % de meses com resultado recalcula o cartão E a linha 8.5 da DRE, que ficam iguais`,
      p1.card !== p0.card && Math.abs(Math.abs(p1.dre) - p1.card) <= 1, JSON.stringify({ antes: p0, depois: p1 }));
    await page.evaluate((v) => {
      const i = document.querySelector('#beneficio-PCT_RESULTADO'); i.focus(); i.value = v; i.blur();
    }, p0.campo);
    await new Promise((r) => setTimeout(r, 1500));
    const p2 = await lerPessoal();
    t(`${l} e devolver o campo devolve a linha`, Math.abs(p2.dre - p0.dre) <= 1, JSON.stringify(p2));
  } else {
    t(`${l} o cartão tem o campo % dos meses com resultado`, false, 'campo ausente');
  }

  // Sem trava (decisão do cliente, 2026-11-18: "o lançamento deve permitir todos
  // os sinais; se o resultado líquido for negativo, deve sinalizar"): o lançamento
  // que leva o resultado ao vermelho GRAVA, e a tela o destaca. Depois se apaga.
  const sinal = await page.evaluate(async () => {
    const id = Number(document.querySelector('#projecao-negocio').value);
    const antes = await App.api(`/api/projecao?negocio_id=${id}`);
    if (antes.modo === 'FILIAL') return { modo: 'FILIAL' };
    const rl = (d) => d.linhas.find((x) => x.codigo === '18').proposta;
    let msg = 'aceita';
    try {
      await App.api('/api/projecao/valor', { negocio_id: id, filial_id: 0, conta: '8.1', entrada: 'VALOR', valor: -1e10, versao: antes.versao });
    } catch (e) { msg = e.message; }
    await SecaoProjecao.carregar();
    const depois = SecaoProjecao.dados;
    const tela = {
      alerta: !!document.querySelector('#projecao-meta-negativa'),
      // Desde 2026-11-25 o aviso fica DENTRO da DRE (acima e no fim) e a borda dela fica vermelha.
      dentro: !!document.querySelector('#projecao-dre-bloco #projecao-meta-negativa')
        && !!document.querySelector('#projecao-dre-bloco #projecao-meta-negativa-fim-aviso'),
      borda: document.querySelector('.tabela-projecao')?.classList.contains('dre-negativa'),
      linha: !!document.querySelector('.tabela-projecao tr[data-conta="18"].resultado-negativo'),
      fundo: getComputedStyle(document.querySelector('.tabela-projecao tr[data-conta="18"] td')).backgroundColor,
    };
    await App.api('/api/projecao/valor', { negocio_id: id, filial_id: 0, conta: '8.1', entrada: 'VALOR', valor: null, versao: depois.versao });
    const fim = await App.api(`/api/projecao?negocio_id=${id}`);
    await SecaoProjecao.carregar();
    return { msg, antes: rl(antes), depois: rl(depois), fim: rl(fim), ...tela };
  });
  t(`${l} lançamento que deixa o resultado líquido negativo é ACEITO (todos os sinais valem)`,
    sinal.modo === 'FILIAL' || (sinal.msg === 'aceita' && sinal.depois < -1e9), JSON.stringify(sinal).slice(0, 200));
  t(`${l} e a tela o destaca: alerta e a linha do resultado líquido em vermelho-claro`,
    sinal.modo === 'FILIAL' || (sinal.alerta && sinal.linha && sinal.fundo === 'rgb(253, 236, 234)'), JSON.stringify(sinal).slice(0, 200));
  t(`${l} o aviso fica dentro da DRE (acima do cabeçalho e no fim) e a borda dela fica vermelha`,
    sinal.modo === 'FILIAL' || (sinal.dentro && sinal.borda), JSON.stringify(sinal).slice(0, 200));
  t(`${l} apagar o lançamento devolve o resultado ao que era`,
    sinal.modo === 'FILIAL' || Math.abs(sinal.fim - sinal.antes) < 1, `${sinal.antes} → ${sinal.fim}`);

  // O alerta acompanha o sinal do resultado proposto, em dois negócios.
  for (const nome of ['- PECUARIA', '- CEREAIS']) {
    await escolher(nome);
    const a = await page.evaluate(() => ({
      rl: SecaoProjecao.dados.linhas.find((x) => x.codigo === '18').proposta,
      alerta: !!document.querySelector('#projecao-meta-negativa'),
      borda: document.querySelector('.tabela-projecao')?.classList.contains('dre-negativa'),
      cabecalho: getComputedStyle(document.querySelector('.tabela-projecao thead th')).backgroundColor,
      moldura: getComputedStyle(document.querySelector('.tabela-projecao')).borderLeftColor,
    }));
    t(`${l} ${nome.slice(2)}: o alerta e a borda vermelha aparecem só quando o resultado proposto é negativo`,
      a.alerta === (a.rl < -1) && a.borda === (a.rl < -1), JSON.stringify(a));
    // O cabeçalho da DRE (2026-11-25): verde-claro dos cartões; vermelho-claro com o líquido negativo.
    t(`${l} ${nome.slice(2)}: o cabeçalho da DRE é verde-claro, ou vermelho-claro com o resultado negativo`,
      a.cabecalho === (a.rl < -1 ? 'rgb(253, 236, 234)' : 'rgb(238, 246, 241)'), JSON.stringify(a));
    // A moldura dos cartões (2026-11-25): faixa verde-escura à esquerda; vermelha com o negativo.
    t(`${l} ${nome.slice(2)}: a DRE tem a moldura dos cartões, verde (ou vermelha com o resultado negativo)`,
      a.moldura === (a.rl < -1 ? 'rgb(220, 53, 69)' : 'rgb(0, 122, 69)'), JSON.stringify(a));
  }
}

/**
 * O apoio ao desafio (pedido do cliente, 2026-11-18): a escada da DRE no cartão
 * "Desafio para o negócio", PIS/COFINS destacados, as oportunidades e riscos de
 * 2027, e as células de lançar em amarelo-claro.
 */
/**
 * O AGRUPAMENTO de negócios (pedidos do cliente, 2026-11-24): caixas de marcar DENTRO
 * do seletor de negócio — Corporativo = todos; um marcado = a tela dele (editável);
 * dois ou mais = a soma deles, automática e só leitura. A escolha sobrevive à recarga.
 */
async function provasAgrupamento(page, largura) {
  const l = `[${largura}] Agrupamento:`;
  await page.evaluate(() => {
    try { localStorage.removeItem('projecao.grupo'); } catch (e) { /* sem armazenamento */ }
    SecaoProjecao.grupo = undefined;
    document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
    const sel = document.querySelector('#sel-negocio');
    sel.value = 'CORP';
    sel.dispatchEvent(new Event('change'));
    App.mostrarSecao('projecao');
  });
  const abriu = await esperar(page, "!!document.querySelector('.tabela-projecao:not([data-velha])') && !!document.querySelector('#projecao-negocios-botao') && !!SecaoProjecao.dados?.corporativo", 60000);
  t(`${l} o seletor de negócio tem as caixas de marcar`, abriu);
  if (!abriu) return;
  // O Corporativo também se pinta (pedido do cliente, 2026-11-25: "mesmo quando eu
  // selecionar todos os negócios"): a soma no vermelho leva o aviso dentro da DRE,
  // a borda vermelha e o cabeçalho vermelho-claro; no azul, a moldura verde.
  const corp = await page.evaluate(() => ({
    rl: SecaoProjecao.visao(SecaoProjecao.dados).linhas.find((x) => x.codigo === '18').proposta,
    alerta: !!document.querySelector('#projecao-meta-negativa'),
    fim: !!document.querySelector('#projecao-meta-negativa-fim .aviso-meta-negativa'),
    texto: document.querySelector('#projecao-meta-negativa')?.textContent || '',
    borda: document.querySelector('.tabela-projecao')?.classList.contains('dre-negativa'),
    cabecalho: getComputedStyle(document.querySelector('.tabela-projecao thead th')).backgroundColor,
    moldura: getComputedStyle(document.querySelector('.tabela-projecao')).borderLeftColor,
  }));
  const neg = corp.rl < -1;
  t(`${l} o Corporativo com o líquido negativo tem o aviso (acima e no fim) e a borda vermelha; positivo, nenhum dos dois`,
    corp.alerta === neg && corp.fim === neg && corp.borda === neg && (!neg || corp.texto.includes('Corporativo')), JSON.stringify(corp).slice(0, 240));
  t(`${l} e o cabeçalho e a moldura acompanham: vermelho-claro/vermelha ou verde-claro/verde`,
    corp.cabecalho === (neg ? 'rgb(253, 236, 234)' : 'rgb(238, 246, 241)') && corp.moldura === (neg ? 'rgb(220, 53, 69)' : 'rgb(0, 122, 69)'),
    JSON.stringify(corp).slice(0, 240));
  const c0 = await page.evaluate(() => ({
    caixas: document.querySelectorAll('.menu-negocios input[data-negocio-marca]').length,
    marcadas: document.querySelectorAll('.menu-negocios input[data-negocio-marca]:checked').length,
    corp: !!document.querySelector('.menu-negocios input[data-negocio-corporativo]:checked'),
    botao: document.querySelector('#projecao-negocios-botao')?.textContent.trim(),
    quadroAntigo: !!document.querySelector('.painel-agrupamento'),
    negocios: SecaoProjecao.dados.negocios.length, grupo: SecaoProjecao.dados.grupo,
  }));
  t(`${l} no Corporativo: uma caixa por negócio, "Corporativo — todos os negócios" marcado, e sem o quadro separado`,
    c0.caixas === c0.negocios && c0.marcadas === 0 && c0.corp && /Corporativo — todos os negócios/.test(c0.botao || '')
      && !c0.quadroAntigo && c0.grupo == null, JSON.stringify(c0));
  // Marca Leite e Postos de leite: soma sozinho, sem botão.
  const marcar = (rotulos) => page.evaluate((rs) => {
    document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
    document.querySelectorAll('.menu-negocios input[data-negocio-marca]').forEach((i) => {
      const quer = rs.some((r) => i.closest('label').textContent.trim().endsWith(r));
      if (i.checked !== quer) { i.checked = quer; i.dispatchEvent(new Event('change', { bubbles: true })); }
    });
  }, rotulos);
  await marcar(['- LEITE', '- P. RESF. LEITE']);
  await esperar(page, "!!document.querySelector('.tabela-projecao:not([data-velha])') && (SecaoProjecao.dados.grupo || []).length === 2", 60000);
  const so = await page.evaluate(() => ({
    pode: SecaoProjecao.dados.pode_editar,
    campos: document.querySelectorAll('#secao-projecao .tabela-projecao input, #secao-projecao .tabela-projecao select, #secao-projecao [data-avaliar], #secao-projecao input[data-premissa]').length,
  }));
  t(`${l} dois marcados: a soma é só leitura (sem campo de lançar, de premissa nem Considerar/Desconsiderar)`, so.pode === false && so.campos === 0, JSON.stringify(so));
  const g = await page.evaluate(async () => {
    const d = SecaoProjecao.dados;
    const val = (ls, c, k) => Number((ls.find((x) => x.codigo === c) || {})[k]) || 0;
    let rob = 0; let rl = 0; let des = 0;
    for (const id of d.grupo || []) {
      const n = await App.api(`/api/projecao?negocio_id=${id}`);
      rob += val(n.linhas, '1', 'realizado');
      rl += val(n.linhas, '18', 'proposta');
      des += Number((n.desafio && n.desafio.desafio && n.desafio.desafio.resultado) || 0);
    }
    return {
      grupo: d.grupo, consolidados: d.negocios_consolidados,
      rob: val(d.linhas, '1', 'realizado'), robSoma: rob,
      rl: val(d.linhas, '18', 'proposta'), rlSoma: rl,
      desafio: Number(d.desafio && d.desafio.total && d.desafio.total.desafio && d.desafio.total.desafio.resultado) || 0, desafioSoma: des,
      nome: document.querySelector('#projecao-consolidado-nome')?.textContent.replace(/\s+/g, ' ').trim() || '',
      botao: document.querySelector('#projecao-negocios-botao')?.textContent.trim(),
      marcadas: document.querySelectorAll('.menu-negocios input[data-negocio-marca]:checked').length,
    };
  });
  t(`${l} Leite + Postos de leite: o seletor diz quais são, e a soma é a dos dois (receita realizada, resultado proposto e desafio)`,
    g.consolidados === 2 && g.marcadas === 2 && /LEITE \+ .*P\. RESF\. LEITE/.test(g.botao || '') && /LEITE \+ .*P\. RESF\. LEITE/.test(g.nome)
      && Math.abs(g.rob - g.robSoma) < 1 && Math.abs(g.rl - g.rlSoma) < 1 && Math.abs(g.desafio - g.desafioSoma) < 2,
    JSON.stringify(g));
  await page.evaluate(async () => { SecaoProjecao.grupo = undefined; await SecaoProjecao.carregar(); });
  const g2 = await page.evaluate(() => (SecaoProjecao.dados.grupo || []).length);
  t(`${l} recarregar mantém o agrupamento`, g2 === 2, String(g2));
  // Um marcado só: a tela do negócio, editável.
  await marcar(['- P. RESF. LEITE']);
  await esperar(page, "!!document.querySelector('.tabela-projecao:not([data-velha])') && !!SecaoProjecao.dados && !SecaoProjecao.dados.corporativo", 60000);
  const um = await page.evaluate(() => ({
    rotulo: (SecaoProjecao.dados.negocios.find((n) => Number(n.id) === Number(SecaoProjecao.dados.negocio_id)) || {}).rotulo,
    campos: document.querySelectorAll('#secao-projecao .tabela-projecao input.celula-proposta').length,
    botao: document.querySelector('#projecao-negocios-botao')?.textContent.trim(),
  }));
  t(`${l} um marcado só: abre a tela do negócio, com os campos de lançar`, /P\. RESF\. LEITE$/.test(um.rotulo || '') && um.campos > 10 && /P\. RESF\. LEITE/.test(um.botao || ''),
    JSON.stringify(um));
  // Corporativo: volta a somar todos.
  await page.evaluate(() => {
    document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
    const c = document.querySelector('.menu-negocios input[data-negocio-corporativo]');
    c.checked = true;
    c.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await esperar(page, "!!document.querySelector('.tabela-projecao:not([data-velha])') && !!SecaoProjecao.dados?.corporativo && SecaoProjecao.dados.grupo == null", 60000);
  const c1 = await page.evaluate(() => ({ grupo: SecaoProjecao.dados.grupo, n: SecaoProjecao.dados.negocios_consolidados, total: SecaoProjecao.dados.negocios.length,
    guardado: (() => { try { return localStorage.getItem('projecao.grupo'); } catch (e) { return 'x'; } })() }));
  t(`${l} "Corporativo" volta a somar todos os negócios`, c1.grupo == null && c1.n === c1.total && c1.guardado === 'null', JSON.stringify(c1));
}

/**
 * O RATEIO CORPORATIVO ADMINISTRATIVO travado na 16.1 (pedido do cliente,
 * 2026-11-24): nas Agropecuárias, a célula da proposta é um número com cadeado,
 * sem campo de lançar, com o critério no título, e igual ao da API.
 */
async function provasRateioAdm(page, largura) {
  const l = `[${largura}] Rateio administrativo:`;
  await page.evaluate(() => {
    document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
    const s = document.querySelector('#sel-negocio');
    s.value = [...s.options].find((o) => o.textContent.trim().endsWith('- AGROPECUARIAS')).value;
    s.dispatchEvent(new Event('change'));
    App.mostrarSecao('projecao');
  });
  const abriu = await esperar(page, "!!document.querySelector('.tabela-projecao:not([data-velha]) tr[data-conta=\"16.1\"]')", 40000);
  t(`${l} a tabela tem a linha 16.1`, abriu);
  if (!abriu) return;
  const r = await page.evaluate(() => {
    const tr = document.querySelector('.tabela-projecao tr[data-conta="16.1"]');
    const span = tr.querySelector('[data-travada="16.1"]');
    const api = SecaoProjecao.dados.linhas.find((x) => x.codigo === '16.1');
    return {
      travada: !!span, campo: !!tr.querySelector('input'),
      titulo: span?.getAttribute('title') || '',
      tela: Number((span?.textContent || '').replace(/[^\d,-]/g, '').replace(',', '.')),
      api: Math.round(api.proposta), origem: api.proposta_origem, parte: SecaoProjecao.dados.rateio_adm?.parte,
    };
  });
  t(`${l} a 16.1 das Agropecuárias é travada (sem campo), igual à API, com o critério no título`,
    r.travada && !r.campo && r.tela === r.api && r.origem === 'RATEIO_ADM' && r.api < 0 && r.parte > 0
      && /Rateio corporativo administrativo/.test(r.titulo) && /despesas orçadas/.test(r.titulo) && /não se lança/.test(r.titulo),
    JSON.stringify({ ...r, titulo: r.titulo.slice(0, 120) }));
  // E a 14.3, o rateio corporativo negócio (pelos critérios de cada centro de custo).
  const n = await page.evaluate(() => {
    const tr = document.querySelector('.tabela-projecao tr[data-conta="14.3"]');
    const span = tr?.querySelector('[data-travada="14.3"]');
    const api = SecaoProjecao.dados.linhas.find((x) => x.codigo === '14.3');
    return {
      travada: !!span, campo: !!tr?.querySelector('input'), titulo: span?.getAttribute('title') || '',
      tela: Number((span?.textContent || '').replace(/[^\d,-]/g, '').replace(',', '.')),
      api: Math.round(api.proposta), origem: api.proposta_origem, centros: Object.keys(SecaoProjecao.dados.rateio_neg?.centros || {}).length,
    };
  });
  const f = await page.evaluate(() => {
    const tr = document.querySelector('.tabela-projecao tr[data-conta="14.2"]');
    const api = SecaoProjecao.dados.linhas.find((x) => x.codigo === '14.2');
    return { travada: !!tr?.querySelector('[data-travada="14.2"]'), campo: !!tr?.querySelector('input'), origem: api.proposta_origem,
      titulo: tr?.querySelector('[data-travada]')?.getAttribute('title') || '', api: Math.round(api.proposta) };
  });
  t(`${l} a 14.2 das Agropecuárias é o rateio financeiro da planilha (−52.598.435), travada (sem campo)`,
    f.travada && !f.campo && f.origem === 'RATEIO_FIN' && f.api === -52598435 && /Rateio financeiro/.test(f.titulo), JSON.stringify(f));
  t(`${l} a 14.3 das Agropecuárias é o rateio negócio, travada (sem campo), igual à API, com os centros de custo dela`,
    n.travada && !n.campo && n.tela === n.api && n.origem === 'RATEIO_NEG' && n.api < 0 && n.centros > 5
      && /Rateio corporativo negócio/.test(n.titulo) && /não se lança/.test(n.titulo),
    JSON.stringify({ ...n, titulo: n.titulo.slice(0, 100) }));
}

async function provasApoioDesafio(page, largura) {
  const l = `[${largura}] Apoio ao desafio:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abriu`, abriu);
  if (!abriu) return;
  const escolher = async (txt) => {
    await page.evaluate((x) => {
      document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
      const s = document.querySelector('#sel-negocio');
      s.value = x === 'CORP' ? 'CORP' : [...s.options].find((o) => o.textContent.trim().endsWith(x)).value;
      s.dispatchEvent(new Event('change'));
    }, txt);
    // Espera a tela DO NEGÓCIO PEDIDO: a troca repinta antes de buscar, e uma tabela
    // sem a marca de velha ainda pode ser a do negócio anterior.
    await esperar(page, `(${JSON.stringify(txt)} === 'CORP' ? document.querySelector('#projecao-negocio')?.value === 'corp' : !!document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.trim().endsWith(${JSON.stringify(txt)})) && !!document.querySelector('.tabela-projecao:not([data-velha])')`, 40000);
  };
  await escolher('- AGROPECUARIAS');
  const n = await page.evaluate(() => {
    const num = (s) => Number(String(s || '').replace(/[^\d,-]/g, '').replace(',', '.'));
    const td = (k) => [...document.querySelectorAll(`.tabela-desafio tr[data-desafio="${k}"] td:not([data-col-2026])`)].map((c) => (c.querySelector('input.celula-desafio')?.value ?? c.textContent).trim());
    const d = SecaoProjecao.dados;
    const linha = (c) => d.linhas.find((x) => x.codigo === c).proposta;
    const cel = document.querySelector('.tabela-projecao tr[data-conta="1.1"] .celula-proposta');
    return {
      titulo: document.querySelector('.painel-desafio summary h2')?.textContent.trim(),
      degraus: [...document.querySelectorAll('.tabela-desafio tr[data-desafio]')].map((r) => r.dataset.desafio),
      lb: td('lucro_bruto'), rn: td('resultado_negocio'), rat: td('rateios_negocio'), adm: td('rateios_adm'),
      l5: Math.round(linha('5')), l13: Math.round(linha('15')), l14: Math.round(linha('14')), l16: Math.round(linha('16')),
      lbProp: num(td('lucro_bruto')[2]), rnProp: num(td('resultado_negocio')[2]), ratProp: num(td('rateios_negocio')[2]),
      admProp: num(td('rateios_adm')[2]),
      pisCofins: td('pis_cofins'), notaTrib: document.querySelector('#desafio-tributos')?.textContent.replace(/\s+/g, ' ') || '',
      pdd: document.querySelector('.tabela-oportunidades-quadro tr[data-item="3.11.03.01.01"]')?.textContent.replace(/\s+/g, ' ') || '',
      saldo: document.querySelector('[data-oport="saldo"]')?.textContent.trim(),
      oport: num(document.querySelector('[data-oport="oportunidade"]')?.textContent),
      risco: document.querySelector('[data-oport="risco"]')?.textContent.trim(),
      picos: document.querySelectorAll('.tabela-oportunidades-quadro tr[data-pico]').length,
      qParou: document.querySelectorAll('.tabela-questionamentos tr[data-questionamento="PAROU"]').length,
      qComecou: document.querySelectorAll('.tabela-questionamentos tr[data-questionamento="COMECOU"]').length,
      qApi: d.oportunidades.questionamentos,
      qLink: !!document.querySelector('.tabela-questionamentos .link-linha-dre'),
      fundo: cel ? getComputedStyle(cel).backgroundColor : null,
      fundoBloco: getComputedStyle(document.querySelector('.tabela-projecao tr[data-conta="1"] td:nth-child(6)')).backgroundColor,
      legenda: !!document.querySelector('.legenda-editavel'),
      // Os apontamentos sugeridos do mapeamento (2026-11-30) mexem na margem bruta (4.1) e no
      // resultado do desafio: o considerado da 4.1 e o resultado do negócio (15) da DRE do desafio.
      cons41: Number((d.desafio_considerados || {})['4.1'] || 0),
      des15: Math.round((d.desafio_linhas.find((x) => x.codigo === '15') || {}).proposta || 0),
    };
  });
  // Desde 2026-11-27 o cartão do negócio é o "Resultado 2026 × 2027" (o quadro do ano mora nele).
  t(`${l} o cartão se chama "Resultado 2026 × 2027"`, /^Resultado \d{4} × \d{4}$/.test(n.titulo || ''), n.titulo);
  t(`${l} a escada da DRE: faturamento, receita líquida, margem bruta, despesas, resultado do negócio, rateios, resultado líquido e margem líquida`,
    ['receita_bruta', 'receita_liquida', 'lucro_bruto', 'margem_bruta', 'despesas', 'resultado_antes_rateios', 'rateios_negocio',
      'resultado_negocio', 'margem_negocio', 'rateios_adm', 'resultado', 'margem', 'pis_cofins']
      .every((k) => n.degraus.includes(k)), n.degraus.join(','));
  // Desafio CALCULADO (2026-11-23): a escada sai da DRE dele, sem ≈. Nas Agropecuárias sem
  // lançamento, margem bruta e rateios são os da proposta; o resultado do negócio do desafio
  // fica ABAIXO, porque nele as demais despesas acompanham a receita (na proposta, ficam na base).
  const nn = (s) => Number(String(s).replace(/[^\d,-]/g, '').replace(',', '.'));
  // Desde 2026-11-30 o desafio tem os apontamentos sugeridos: a margem bruta difere da proposta
  // exatamente pelo considerado na 4.1, e o resultado do negócio é a linha 15 da DRE do desafio.
  t(`${l} os degraus do desafio saem da DRE dele (sem ≈): rateios iguais aos da proposta sem lançamento, margem bruta = a da proposta + o considerado na 4.1, resultado do negócio = linha 15 do desafio`,
    !/≈/.test(n.lb[1] + n.rn[1] + n.rat[1]) && n.rat[1] === n.rat[2] && Math.abs(nn(n.lb[1]) - nn(n.lb[2]) - n.cons41) <= 1
    && Math.abs(nn(n.rn[1]) - n.des15) <= 1,
    `${n.lb.join('|')} · ${n.rn.join('|')} · ${n.rat.join('|')} · 4.1 ${n.cons41} · 15 ${n.des15}`);
  t(`${l} e a coluna da proposta é a DRE dela na estrutura nova (linhas 5, 14, 15 e 16)`,
    Math.abs(n.lbProp - n.l5) <= 1 && Math.abs(n.rnProp - n.l13) <= 1 && Math.abs(n.ratProp - n.l14) <= 1 && Math.abs(n.admProp - n.l16) <= 1,
    JSON.stringify([n.lbProp, n.l5, n.rnProp, n.l13, n.ratProp, n.l14, n.admProp, n.l16]));
  // A CBS entra pelo MESMO valor do PIS/COFINS (decisão do cliente, 2026-11-18):
  // o desafio não tem mais a CBS estimada nem o "resultado com a CBS".
  t(`${l} o desafio mostra o PIS/COFINS (que vira a CBS pelo mesmo valor) e não tem mais a CBS estimada`,
    /\d/.test(n.pisCofins[1] || '') && /\d/.test(n.pisCofins[2] || '')
      && !n.degraus.includes('cbs') && !n.degraus.includes('resultado_com_cbs') && /pelo mesmo valor/.test(n.notaTrib),
    `${n.degraus.join(',')} · ${n.notaTrib.slice(0, 120)}`);
  // Desde 2026-11-25, jan–out/26 (entre 23/11 e 25/11 eram os 12 meses de nov/25 a
  // out/26: 19.097.015 / −4.305.536): a PDD de out/26 é a mesma, e 2025 não entra.
  t(`${l} quadro único (jan–out/26): a PDD da Agropecuária com os meses (out/26: −4.541.651), oportunidades R$ 17.129.168, riscos −4.069.919 e saldo`,
    /out\/26: -4\.541\.651/.test(n.pdd) && !/(?<!–)(nov|dez)\/25:/.test(n.pdd) && n.oport === 17129168 && /4\.069\.919/.test(n.risco || '') && /\+13\.059\.24[89]/.test(n.saldo || ''),
    `${n.oport} / ${n.risco} / ${n.saldo} / ${n.pdd.slice(0, 160)}`);
  // Considerar / Desconsiderar (pedido do cliente, 2026-11-23) em TODAS as linhas, sem o
  // selo "avaliado / a avaliar" (2026-11-24): o botão marcado é a resposta. E o item mostra
  // os períodos: "jan–out/26" e "jan–dez/25" (desde 2026-11-25).
  const pdd = '.tabela-oportunidades-quadro tr[data-item="3.11.03.01.01"]';
  const aval = async () => page.evaluate((sel) => ({
    marcado: document.querySelector(`${sel} [data-decisao][aria-pressed="true"]`)?.textContent.trim() || '',
    selo: !!document.querySelector('.tabela-oportunidades-quadro .item-avaliado, .tabela-oportunidades-quadro .item-a-avaliar'),
    linhas: document.querySelectorAll('.tabela-oportunidades-quadro tr[data-item], .tabela-oportunidades-quadro tr[data-pico]').length,
    comBotoes: document.querySelectorAll('.tabela-oportunidades-quadro tr[data-item] .avaliacao-item, .tabela-oportunidades-quadro tr[data-pico] .avaliacao-item').length,
    picosComBotoes: document.querySelectorAll('.tabela-oportunidades-quadro tr[data-pico] [data-avaliar^="LINHA:"]').length,
    considerar: document.querySelector('[data-avaliacao-total="considerar"] td:last-child')?.textContent.trim(),
    pendentes: document.querySelector('[data-avaliacao-total="pendentes"] td:last-child')?.textContent.trim(),
    compara: document.querySelector('[data-item-compara="3.11.03.01.01"]')?.textContent.replace(/\s+/g, ' ').trim(),
  }), pdd);
  const a0 = await aval();
  await page.click(`${pdd} [data-decisao="CONSIDERAR"]`);
  await esperar(page, `!!document.querySelector('${pdd.replace(/"/g, '\\"')} [aria-pressed="true"]')`, 10000);
  const a1 = await aval();
  await page.click(`${pdd} [aria-pressed="true"]`);
  await esperar(page, `!document.querySelector('${pdd.replace(/"/g, '\\"')} [aria-pressed="true"]')`, 10000);
  const a2 = await aval();
  t(`${l} o item mostra os períodos e os valores: jan–out/26 e jan–dez/25, e começa sem marcação`,
    !a0.marcado && /jan–out\/26: -7\.336\.588/.test(a0.compara || '') && /jan–dez\/25: -6\.514\.644/.test(a0.compara || ''), JSON.stringify(a0));
  t(`${l} todas as linhas (itens e meses fora do padrão) têm Considerar / Desconsiderar, e não há mais o selo "avaliado"`,
    a0.linhas > 0 && a0.comBotoes === a0.linhas && a0.picosComBotoes > 0 && !a0.selo, JSON.stringify(a0));
  t(`${l} Considerar a PDD deixa o botão marcado e a põe nos considerados (−7.336.588)`,
    a1.marcado === 'Considerar' && /-7\.336\.588/.test(a1.considerar || '') && a1.pendentes !== a0.pendentes, JSON.stringify(a1));
  t(`${l} clicar de novo desmarca`, !a2.marcado && a2.pendentes === a0.pendentes, JSON.stringify(a2));
  t(`${l} e há meses fora do padrão nas despesas`, n.picos > 0, String(n.picos));
  // Questionamentos 2025 × 2026 (pedido do cliente, 2026-11-23): o que parou e o que começou.
  {
    // Totais dos questionamentos (pedido do cliente, 2026-11-24): por grupo e o geral,
    // nas duas janelas — iguais à soma da API.
    const qt = await page.evaluate(() => {
      const nn = (x) => Number(String(x || '').replace(/[^\d,-]/g, '').replace(',', '.'));
      const cel = (t, i) => nn(document.querySelectorAll(`.tabela-questionamentos tr[data-questionamento-total="${t}"] td`)[i]?.textContent);
      const qs = SecaoProjecao.dados.oportunidades.questionamentos;
      const s = (l, k) => Math.round(l.reduce((a, x) => a + (Number(x[k]) || 0), 0));
      return {
        parou: [cel('PAROU', 2), cel('PAROU', 3)], parouApi: [s(qs.parou, 'anterior'), s(qs.parou, 'atual')],
        comecou: [cel('COMECOU', 2), cel('COMECOU', 3)], comecouApi: [s(qs.comecou, 'anterior'), s(qs.comecou, 'atual')],
        total: [cel('TOTAL', 2), cel('TOTAL', 3)], n: qs.parou.length && qs.comecou.length,
      };
    });
    const perto = (u, v) => u.every((x, i) => Math.abs(x - v[i]) <= 1);
    t(`${l} questionamentos: total do que parou, do que começou e o geral, nas duas janelas`,
      perto(qt.parou, qt.parouApi) && perto(qt.comecou, qt.comecouApi)
        && (!qt.n || perto(qt.total, [qt.parouApi[0] + qt.comecouApi[0], qt.parouApi[1] + qt.comecouApi[1]])), JSON.stringify(qt));
  }
  t(`${l} questionamentos: a tela lista o que parou e o que começou, igual à API, com o link para a linha da DRE`,
    n.qApi && n.qApi.ano_anterior === 2025 && n.qParou === n.qApi.parou.length && n.qComecou === n.qApi.comecou.length
      && n.qParou + n.qComecou > 0 && n.qLink, JSON.stringify([n.qParou, n.qComecou, n.qApi && n.qApi.parou.length, n.qApi && n.qApi.comecou.length]));
  t(`${l} a célula de lançar é amarelo-claro, e o bloco calculado não`,
    n.fundo === 'rgb(255, 246, 214)' && n.fundoBloco !== 'rgb(255, 246, 214)' && n.legenda, `${n.fundo} / ${n.fundoBloco}`);

  await escolher('CORP');
  await esperar(page, "!!document.querySelector('.tabela-tributos')", 40000);
  const c = await page.evaluate(() => {
    const td = (q) => [...document.querySelectorAll(q + ' td')].map((x) => x.textContent.trim());
    return {
      titulo: document.querySelector('.painel-desafio summary h2')?.textContent.trim(),
      trib: td('.tabela-tributos tr[data-negocio-tributo="total"]'),
      rolDesafio: document.querySelector('.tabela-desafio tr[data-negocio-desafio="total"] [data-col="desafio-receita_liquida"]')?.textContent.trim(),
      rnProposta: document.querySelector('.tabela-desafio tr[data-negocio-desafio="total"] [data-col="proposta-resultado_negocio"]')?.textContent.trim(),
      oportTotal: td('.tabela-oportunidades tr[data-negocio-oport="total"]'),
      oportNegocios: document.querySelectorAll('.tabela-oportunidades tr[data-negocio-oport]:not([data-negocio-oport="total"])').length,
      cabTrib: [...document.querySelectorAll('.tabela-tributos thead th')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()),
      notaTrib: document.querySelector('.tabela-tributos')?.closest('.table-responsive')?.nextElementSibling?.textContent.replace(/\s+/g, ' ') || '',
    };
  });
  t(`${l} Corporativo: "Desafio 2027 para os negócios", com a receita líquida do desafio (R$ 3.548.348.607)`,
    /para os negócios/.test(c.titulo || '') && c.rolDesafio === '3.548.348.607', `${c.titulo} | ${c.rolDesafio}`);
  t(`${l} e o resultado do negócio (14) da proposta no total`, /^-?[\d.]+$/.test(c.rnProposta || ''), c.rnProposta);
  t(`${l} PIS e COFINS de 2026 destacados: R$ 2.773.788 e R$ 12.783.362, 0,52% do faturamento`,
    c.trib[4] === '2.773.788' && c.trib[5] === '12.783.362' && c.trib[6] === '0,52%', c.trib.join(' | '));
  t(`${l} a Copérdia optou pelo regime específico, e a CBS do desafio é o PIS/COFINS sobre ele (sem "efeito" nem "sem o regime")`,
    !c.cabTrib.some((h) => /sem o regime|Efeito/i.test(h)) && /= PIS \+ COFINS sobre o desafio/.test(c.cabTrib.slice(-1)[0] || '')
      && /optou pelo regime específico/.test(c.notaTrib) && /pelo mesmo valor/.test(c.notaTrib),
    `${c.cabTrib.slice(-2).join(' | ')} · ${c.notaTrib.slice(0, 100)}`);
  t(`${l} oportunidades por negócio (11, itens + eventos pontuais) com o total`, c.oportNegocios === 11 && /\+/.test(c.oportTotal[1] || ''), c.oportTotal.join(' | '));
}

/**
 * COMO É × COMO FICA dos tributos (pedido do cliente, 2026-11-18, com o slide
 * da controladoria): o PIS/COFINS sai das deduções e vira a linha da CBS acima
 * da Receita Bruta. A prova lê a TELA:
 *  - no Corporativo, o realizado jan–out reproduz o slide (RB 2.992,6, deduções
 *    106,9, ICMS e ISS 44,0, PIS/COFINS 15,6, RL 2.885,8 → CBS 15,6, RB 2.977,1,
 *    deduções 91,3, a mesma RL) e as linhas que mudam estão em amarelo;
 *  - na proposta a CBS é o PIS/COFINS dela, pelo MESMO valor (decisão do
 *    cliente, 2026-11-18: "levando o PIS/COFINS de 7 milhões onde estão os 2
 *    milhões"), e a RL é a da tabela nos dois lados;
 *  - num negócio, crescer a receita 10% (o caso do print: Agropecuárias) leva a
 *    CBS junto — projeção × 1,10 — e o cartão se repinta sem recarregar.
 */
async function provasTributosComoEComoFica(page, largura) {
  const l = `[${largura}] Como é × como fica:`;
  await voltarAoCorporativo(page);
  await page.evaluate(() => App.mostrarSecao('projecao'));
  // Desde 2026-11-25 o quadro mora junto dos botões da DRE e abre por um botão
  // ("Reforma tributária: antes × depois"), fechado de saída.
  await page.evaluate(() => { try { localStorage.removeItem('projecao.tributos'); } catch (e) { /* */ } SecaoProjecao.tribAberto = undefined; });
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const temBotao = await esperar(page, "!!document.querySelector('#projecao-dre-bloco #projecao-tributos-botao') && !!document.querySelector('#projecao-dre-bloco .painel-tributos.d-none')", 60000);
  t(`${l} o botão "antes × depois" está junto dos botões da DRE, com o quadro fechado`, temBotao);
  if (!temBotao) return;
  await page.click('#projecao-tributos-botao');
  const abriu = await esperar(page, "!!document.querySelector('.painel-tributos:not(.d-none) #tributos-como-fica') && document.querySelector('#projecao-tributos-botao').getAttribute('aria-pressed') === 'true'", 10000);
  t(`${l} o botão abre o quadro no Corporativo`, abriu);
  if (!abriu) return;
  t(`${l} e o quadro não está mais no topo da tela`,
    await page.evaluate(() => !document.querySelector('#secao-projecao details[data-expansor="tributos"]')));
  const ler = () => page.evaluate(() => {
    const n = (x) => Number(String(x || '').replace(/[^\d,-]/g, '').replace(',', '.'));
    const cel = (tab, linha, col) => document.querySelector(`#${tab} tr[data-linha="${linha}"] td[data-col="${col}"]`);
    const val = (tab, linha, col) => n(cel(tab, linha, col)?.textContent);
    const mi = (v) => Math.round(v / 1e5) / 10;
    const d = SecaoProjecao.dados;
    return {
      e: Object.fromEntries(['receita_bruta', 'deducoes', 'impostos', 'icms_iss', 'pis_cofins', 'receita_liquida']
        .map((k) => [k, mi(val('tributos-como-e', k, 'realizado'))])),
      f: Object.fromEntries(['tributo', 'receita_bruta', 'deducoes', 'impostos', 'receita_liquida']
        .map((k) => [k, mi(val('tributos-como-fica', k, 'realizado'))])),
      amarelo: {
        pis: cel('tributos-como-e', 'pis_cofins', 'realizado')?.classList.contains('linha-muda'),
        cbs: cel('tributos-como-fica', 'tributo', 'proposta')?.classList.contains('linha-muda'),
        rb: cel('tributos-como-fica', 'receita_bruta', 'projecao')?.classList.contains('linha-muda'),
        rlReal: cel('tributos-como-fica', 'receita_liquida', 'realizado')?.classList.contains('linha-muda'),
        fundo: getComputedStyle(cel('tributos-como-e', 'pis_cofins', 'realizado')).backgroundColor,
      },
      rlFicaProp: val('tributos-como-fica', 'receita_liquida', 'proposta'),
      rlEProp: val('tributos-como-e', 'receita_liquida', 'proposta'),
      rlTabela: Math.round(d.linhas.find((x) => x.codigo === '3').proposta),
      cbsProp: val('tributos-como-fica', 'tributo', 'proposta'),
      pcProp: val('tributos-como-e', 'pis_cofins', 'proposta'),
      pcProj: val('tributos-como-e', 'pis_cofins', 'projecao'),
      abaixo: !!document.querySelector('#tributos-abaixo'),
    };
  });
  const c = await ler();
  t(`${l} Corporativo jan–out, como é: RB 2.992,6 · deduções 106,9 · 2.3 59,6 = ICMS e ISS 44,0 + PIS/COFINS 15,6 · RL 2.885,8`,
    c.e.receita_bruta === 2992.6 && c.e.deducoes === 106.9 && c.e.impostos === 59.6 && c.e.icms_iss === 44
    && c.e.pis_cofins === 15.6 && c.e.receita_liquida === 2885.8, JSON.stringify(c.e));
  t(`${l} como fica: CBS 15,6 · RB 2.977,1 · deduções 91,3 · 2.3 44,0 · a mesma RL 2.885,8`,
    c.f.tributo === 15.6 && c.f.receita_bruta === 2977.1 && c.f.deducoes === 91.3 && c.f.impostos === 44
    && c.f.receita_liquida === 2885.8, JSON.stringify(c.f));
  t(`${l} amarelo nas linhas que mudam (PIS/COFINS, CBS, RB), e não na RL do realizado (não muda)`,
    c.amarelo.pis && c.amarelo.cbs && c.amarelo.rb && !c.amarelo.rlReal && c.amarelo.fundo === 'rgb(253, 228, 168)',
    JSON.stringify(c.amarelo));
  t(`${l} proposta: a CBS é o PIS/COFINS dela (mesmo valor) e a RL "como é" = "como fica" = a da tabela`,
    c.cbsProp > 0 && Math.abs(c.cbsProp - c.pcProp) <= 1 && Math.abs(c.rlFicaProp - c.rlTabela) <= 1
    && Math.abs(c.rlEProp - c.rlTabela) <= 1 && !c.abaixo,
    JSON.stringify([c.cbsProp, c.pcProp, c.rlFicaProp, c.rlEProp, c.rlTabela, c.abaixo]));

  // Num negócio: crescer a receita leva o PIS/COFINS — e a CBS — junto.
  await page.evaluate(() => {
    document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
    const s = document.querySelector('#sel-negocio');
    s.value = [...s.options].find((o) => o.textContent.trim().endsWith('- AGROPECUARIAS')).value;
    s.dispatchEvent(new Event('change'));
  });
  await esperar(page, "document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.trim().endsWith('- AGROPECUARIAS') && !!document.querySelector('.tabela-projecao:not([data-velha])') && !!document.querySelector('.painel-tributos')", 30000);
  const digitar = async (v) => {
    await page.evaluate((x) => {
      const i = document.querySelector('[data-conta="1.1"] .celula-proposta');
      i.focus(); i.value = x; i.blur();
    }, v);
    await new Promise((r) => setTimeout(r, 1500));
    return ler();
  };
  const antes = await ler();
  const dez = await digitar('10%');
  t(`${l} Agropecuárias com a receita +10%: CBS = PIS/COFINS da proposta = projeção × 1,10, e o cartão se repinta`,
    Math.abs(dez.cbsProp - dez.pcProp) <= 1 && Math.abs(dez.cbsProp - dez.pcProj * 1.1) <= 2 && Math.abs(dez.cbsProp - antes.cbsProp) > 1,
    JSON.stringify([dez.cbsProp, dez.pcProp, dez.pcProj, antes.cbsProp]));
  t(`${l} e a RL da proposta é a mesma nos dois formatos e na tabela`,
    Math.abs(dez.rlFicaProp - dez.rlTabela) <= 1 && Math.abs(dez.rlEProp - dez.rlTabela) <= 1,
    JSON.stringify([dez.rlFicaProp, dez.rlEProp, dez.rlTabela]));
  const volta = await digitar('');
  t(`${l} apagar o lançamento devolve a proposta`, Math.abs(volta.rlTabela - antes.rlTabela) <= 1 && Math.abs(volta.cbsProp - antes.cbsProp) <= 1,
    JSON.stringify([volta.rlTabela, antes.rlTabela]));
  t(`${l} o quadro segue aberto depois do repinte`,
    await page.evaluate(() => !!document.querySelector('.painel-tributos:not(.d-none)')));
  await page.click('.painel-tributos [data-fechar-tributos]');
  t(`${l} o × fecha o quadro e devolve o botão`, await esperar(page,
    "!!document.querySelector('.painel-tributos.d-none') && document.querySelector('#projecao-tributos-botao').getAttribute('aria-pressed') === 'false'", 5000));
}

/**
 * Guarda e devolve um lançamento de proposta do negócio. As provas da Projeção
 * (proposta, premissas, crescimento, filial) foram escritas a partir do "sem
 * lançamento" e apagam o que digitam; desde 2026-11-19 a Receita de Vendas da
 * Pecuária chega lançada pelo cenário da planilha. A bateria tira o lançamento
 * antes do grupo da Projeção e o devolve antes da prova do cenário — sem isso, o
 * cenário sumiria do banco a cada rodada.
 */
async function comPisoAberto(page, fn) {
  // O piso do faturamento trava a DIGITAÇÃO abaixo de IPCA + PIB + crescimento
  // desejado (2026-11-21). Devolver um lançamento que a prova tirou — a
  // Pecuária chega com o cenário da planilha, abaixo do piso — exige baixar o
  // piso só durante a devolução: IPCA e PIB 0 e crescimento −100%, e depois o
  // que o negócio tinha digitado volta.
  const guardado = await page.evaluate(async () => {
    const id = Number(SecaoProjecao.negocioId);
    const d = await App.api(`/api/projecao?negocio_id=${id}`);
    const dig = (d.premissas_digitadas_por_ano || {})[d.ano_planejamento] || {};
    for (const [chave, valor] of [['IPCA', 0], ['PIB', 0], ['CRESCIMENTO', -100]]) {
      await App.api('/api/projecao/premissa', { negocio_id: id, chave, valor, ano: d.ano_planejamento });
    }
    await SecaoProjecao.carregar();
    return { id, ano: d.ano_planejamento, dig };
  });
  await new Promise((r) => setTimeout(r, 1200));
  try {
    return await fn();
  } finally {
    await page.evaluate(async (g) => {
      for (const chave of ['IPCA', 'PIB', 'CRESCIMENTO']) {
        const v = g.dig[chave];
        await App.api('/api/projecao/premissa', { negocio_id: g.id, chave, valor: v === undefined ? null : v, ano: g.ano });
      }
      await SecaoProjecao.carregar();
    }, guardado);
    await new Promise((r) => setTimeout(r, 1200));
  }
}

async function lancamentoDaProposta(page, sufixo, conta, texto) {
  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  await page.evaluate((x) => {
    document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
    const s = document.querySelector('#sel-negocio');
    s.value = [...s.options].find((o) => o.textContent.trim().endsWith(x)).value;
    s.dispatchEvent(new Event('change'));
  }, sufixo);
  await esperar(page, `!!document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.trim().endsWith(${JSON.stringify(sufixo)}) && !!document.querySelector('.tabela-projecao:not([data-velha]) [data-conta="${conta}"] .celula-proposta')`, 40000);
  // O que está lançado: o texto da célula ou, se o lançamento ficou abaixo do
  // piso do faturamento (a célula aparece vazia, porque ele não vale), o
  // lançamento recusado que o servidor manda junto — sem isso a bateria o
  // apagaria sem saber que existia.
  const antes = await page.evaluate((c) => {
    const l = (SecaoProjecao.visao(SecaoProjecao.dados).linhas || []).find((x) => x.codigo === c) || {};
    const r = l.lancado_recusado;
    if (r) return r.entrada === 'PERCENTUAL' ? `${String(r.percentual).replace('.', ',')}%` : SecaoProjecao.moeda(Number(r.valor));
    return document.querySelector(`.tabela-projecao [data-conta="${c}"] .celula-proposta`).value;
  }, conta);
  if (texto === null || texto === antes) return antes;
  const digitar = async () => {
    await esperar(page, `!!document.querySelector('.tabela-projecao [data-conta="${conta}"] .celula-proposta')`, 20000);
    await page.evaluate(([c, v]) => {
      const i = document.querySelector(`.tabela-projecao [data-conta="${c}"] .celula-proposta`);
      i.focus(); i.value = v; i.blur();
    }, [conta, texto]);
    await new Promise((r) => setTimeout(r, 1800));
  };
  // Devolver a Receita (1.1) pode estar abaixo do piso: só com o piso aberto.
  if (conta === '1.1' && texto !== '') await comPisoAberto(page, digitar);
  else await digitar();
  return antes;
}

/**
 * O piso do faturamento: a Receita de Vendas proposta não fica abaixo de IPCA +
 * PIB + crescimento do faturamento. Desde 2026-11-21 ele TRAVA na digitação
 * (pedido do cliente: "se digitar um valor menor, o sistema deve voltar os dados
 * até totalizar o percentual estimado"): o lançamento abaixo é recusado, a linha
 * volta ao piso e uma caixa amarela embaixo da DRE diz por quê. Acima, nada a
 * dizer. As Agropecuárias têm IPCA 4,5 e PIB 1,5: o piso é 6% (ou mais, com o
 * crescimento desejado).
 */
async function provasPisoFaturamento(page, largura) {
  const l = `[${largura}] Piso do faturamento:`;
  const reajuste = async (texto) => {
    // Espera a resposta da gravação (e a repintura), não um tempo fixo.
    const resposta = page.waitForResponse((r) => r.url().includes('/api/projecao/valor'), { timeout: 20000 }).catch(() => null);
    await page.evaluate((v) => {
      const i = document.querySelector('.tabela-projecao [data-conta="1.1"] .celula-reajuste');
      i.focus(); i.value = v; i.blur();
    }, texto);
    await resposta;
    await new Promise((r) => setTimeout(r, 600));
  };
  const original = await lancamentoDaProposta(page, 'AGROPECUARIAS', '1.1', null);
  const reajOriginal = await page.evaluate(() =>
    document.querySelector('.tabela-projecao [data-conta="1.1"] .celula-reajuste')?.value ?? '');
  const editaveis = await page.evaluate(() =>
    document.querySelectorAll('.tabela-projecao .linha-subconta .celula-proposta').length);
  t(`${l} as aberturas da DRE seguem com campo de lançamento`, editaveis > 10, String(editaveis));

  await reajuste('1');
  const abaixo = await page.evaluate(() => {
    const d = SecaoProjecao.dados;
    const r = d.linhas.find((x) => x.codigo === '1.1');
    return {
      alerta: document.querySelector('#projecao-piso-box #projecao-piso-faturamento')?.textContent.replace(/\s+/g, ' ') || '',
      amarelo: !!document.querySelector('#projecao-piso-faturamento.alert-warning'),
      depoisDaTabela: !!document.querySelector('.tabela-projecao ~ #projecao-piso-box'),
      reajuste: document.querySelector('.tabela-projecao [data-conta="1.1"] .celula-reajuste')?.value ?? null,
      origem: r.proposta_origem, cresc: r.proposta / r.projecao - 1, piso: Number(r.piso_percentual) / 100,
    };
  });
  t(`${l} reajuste de 1% (abaixo de IPCA + PIB) é recusado: a linha volta ao piso, sem lançamento`,
    abaixo.origem === 'PREMISSA' && abaixo.reajuste === '' && Math.abs(abaixo.cresc - abaixo.piso) < 1e-6 && abaixo.piso >= 0.06 - 1e-9,
    JSON.stringify(abaixo));
  t(`${l} e a caixa amarela embaixo da DRE explica a volta ao mínimo`,
    abaixo.amarelo && abaixo.depoisDaTabela && /voltou ao piso/.test(abaixo.alerta), abaixo.alerta.slice(0, 160));
  const noBanco = await page.evaluate(async () => {
    const d = await App.api(`/api/projecao?negocio_id=${SecaoProjecao.negocioId}`);
    return d.linhas.find((x) => x.codigo === '1.1').proposta_origem;
  });
  t(`${l} e nada fica gravado: recarregada, a linha é a da premissa`, noBanco === 'PREMISSA', noBanco);

  await reajuste('20');
  const acima = await page.evaluate(() => ({
    caixa: !!document.querySelector('#projecao-piso-faturamento'),
    origem: SecaoProjecao.dados.linhas.find((x) => x.codigo === '1.1').proposta_origem,
  }));
  t(`${l} reajuste de 20% (acima do piso): grava, o negócio se desafia mais, sem aviso`,
    !acima.caixa && acima.origem === 'PERCENTUAL', JSON.stringify(acima));

  // O bloco das premissas mostra o faturamento: projeção, acréscimos e o mínimo.
  const fat = await page.evaluate(() => {
    const num = (t) => Number(String(t || '').replace(/[^0-9,-]/g, '').replace(',', '.'));
    const r = SecaoProjecao.dados.linhas.find((x) => x.codigo === '1.1');
    return {
      piso: num(document.querySelector('.painel-premissas [data-faturamento="piso"]')?.textContent),
      impacto: num(document.querySelector('.painel-premissas [data-faturamento="impacto"]')?.textContent),
      esperadoPiso: r.projecao * (1 + Number(r.piso_percentual) / 100),
      esperadoImpacto: r.proposta - r.projecao,
      pessoal: !!document.querySelector('.painel-premissas .tabela-pessoal-diretriz'),
    };
  });
  t(`${l} o bloco das premissas totaliza o faturamento (mínimo e impacto) ao lado das despesas com pessoal`,
    Math.abs(fat.piso - fat.esperadoPiso) <= 1 && Math.abs(fat.impacto - fat.esperadoImpacto) <= 1 && fat.pessoal,
    JSON.stringify(fat));

  // Pontos de milhar enquanto se digita (pedido do cliente, 2026-11-19), com o
  // teclado de verdade; Escape devolve o que estava, sem gravar nada.
  const sel = '.tabela-projecao [data-conta="8.1"] .celula-proposta';
  // Foco e seleção, não clique: com a página mais curta (o quadro do ano saiu do negócio em
  // 2026-11-27), a rolagem automática do clique deixava o campo sob o cabeçalho fixo da DRE.
  await page.$eval(sel, (i) => { i.scrollIntoView({ block: 'center' }); i.focus(); i.select(); });
  await page.keyboard.press('Backspace');
  await page.keyboard.type('500000');
  const milhar = await page.$eval(sel, (i) => i.value);
  await page.keyboard.type(',5');
  const decimal = await page.$eval(sel, (i) => i.value);
  await page.keyboard.press('Escape');
  t(`${l} digitar 500000 mostra 500.000 na hora, e a vírgula decimal passa intacta`,
    milhar === '500.000' && decimal === '500.000,5', JSON.stringify([milhar, decimal]));
  await new Promise((r) => setTimeout(r, 600));

  // Devolve o que estava: vazio volta ao padrão (as premissas), que é o piso.
  if (reajOriginal) await reajuste(reajOriginal);
  else if (original) await lancamentoDaProposta(page, 'AGROPECUARIAS', '1.1', original);
  else await reajuste('');
  const fim = await page.evaluate(() => !!document.querySelector('#projecao-piso-faturamento.alert-danger'));
  t(`${l} de volta ao padrão das premissas, sem inconsistência`, !fim);
}

/**
 * O NÍVEL 3 da DRE (pedido do cliente, 2026-11-21): as contas reduzidas embaixo
 * de cada linha, como a aba "#2 Planejado X Realizado" do Qlik — só o realizado,
 * somando a linha —, e as oportunidades com a conta reduzida e o nome da linha
 * como o Qlik mostra, levando à DRE. Âncoras do Qlik (Leite, jan–out/2026):
 * 3037 SALARIOS E REMUNERACOES = −1.398.030.
 */
async function provasNivel3(page, largura) {
  const l = `[${largura}] Nível 3 da DRE:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  await page.evaluate(() => {
    document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
    SecaoProjecao.nivelDre = 2;
    const s = document.querySelector('#sel-negocio');
    s.value = [...s.options].find((o) => o.textContent.trim().endsWith('- LEITE')).value;
    s.dispatchEvent(new Event('change'));
  });
  await esperar(page, "document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.trim().endsWith('- LEITE') && !!document.querySelector('.tabela-projecao:not([data-velha]) [data-abre-reduzidas]')", 40000);
  const ler = () => page.evaluate(() => {
    const n = (t) => Number(String(t || '').replace(/[^0-9,-]/g, '').replace(',', '.'));
    const vis = (tr) => tr && getComputedStyle(tr).display !== 'none';
    const linhas = {};
    document.querySelectorAll('.tabela-projecao tr[data-conta]').forEach((tr) => {
      const filhos = [...document.querySelectorAll(`.tabela-projecao tr.linha-reduzida[data-pai="${CSS.escape(tr.dataset.conta)}"]`)];
      if (!filhos.length) return;
      linhas[tr.dataset.conta] = {
        valor: n(tr.children[1].textContent), soma: filhos.reduce((a, r) => a + n(r.children[1].textContent), 0),
        visiveis: filhos.filter(vis).length, total: filhos.length,
        vazias: filhos.every((r) => [...r.children].slice(2).every((td) => td.textContent.trim() === '')),
      };
    });
    const sal = document.querySelector('.tabela-projecao tr.linha-reduzida[data-pai="8.5"][data-reduzida="3037"]');
    return { linhas, sal: sal ? { texto: sal.children[0].textContent.replace(/\s+/g, ' ').trim(), valor: n(sal.children[1].textContent) } : null };
  });
  let a = await ler();
  const contas = Object.keys(a.linhas);
  t(`${l} as linhas da DRE têm contas reduzidas, fechadas por omissão`,
    contas.length >= 15 && contas.every((c) => a.linhas[c].visiveis === 0), `${contas.length} linhas`);
  t(`${l} 3037 SALARIOS E REMUNERACOES embaixo de Despesas com Pessoal, −1.398.030 como no Qlik`,
    a.sal && /^3037 SALARIOS E REMUNERACOES/.test(a.sal.texto) && Math.abs(a.sal.valor + 1398030) <= 1, JSON.stringify(a.sal));
  // Cada conta reduzida vem arredondada ao real: a tolerância é meio real por conta.
  const fora = contas.filter((c) => Math.abs(a.linhas[c].valor - a.linhas[c].soma) > Math.max(5, a.linhas[c].total * 0.5));
  t(`${l} em toda linha, as contas reduzidas somam o realizado da linha (inclusive a CBS e a Receita no formato 2027)`,
    !fora.length, fora.map((c) => `${c}: ${a.linhas[c].valor} × ${a.linhas[c].soma}`).join('; '));
  t(`${l} só o realizado: projetado, projeção e proposta ficam em branco`, contas.every((c) => a.linhas[c].vazias));

  await clicarNoCentro(page, '.tabela-projecao [data-abre-reduzidas="8.5"]');
  await new Promise((r) => setTimeout(r, 200));
  a = await ler();
  t(`${l} o ▸ da linha abre só as contas dela`,
    a.linhas['8.5'].visiveis === a.linhas['8.5'].total && a.linhas['4.1'].visiveis === 0, JSON.stringify(a.linhas['8.5']));
  await page.click('#projecao-nivel-3');
  await new Promise((r) => setTimeout(r, 200));
  a = await ler();
  t(`${l} "Reduzidas" (nível 3) abre as contas reduzidas de todas as linhas`, contas.every((c) => a.linhas[c].visiveis === a.linhas[c].total));
  await page.click('#projecao-nivel-2');
  await clicarNoCentro(page, '.tabela-projecao [data-abre-reduzidas="8.5"]');

  // As oportunidades: conta reduzida e o nome da linha como no Qlik.
  const op = await page.evaluate(() => {
    const d = document.querySelector('details[data-expansor="oportunidades"]'); if (d) d.open = true;
    const pdd = document.querySelector('.tabela-oportunidades-quadro tr[data-item="3.11.03.01.01"]');
    return {
      // Sem os botões Considerar / Desconsiderar, que desde 2026-11-25 abrem a célula.
      pdd: (() => { const c = pdd?.children[0].cloneNode(true); c?.querySelector('.avaliacao-item')?.remove(); return c?.textContent.replace(/\s+/g, ' ').trim() || ''; })(),
      linhaPdd: pdd?.children[2].textContent.replace(/\s+/g, ' ').trim() || '',
      codigoInterno: [...document.querySelectorAll('.tabela-oportunidades-quadro .link-linha-dre')].some((a) => /\b\d+\.\d+\b/.test(a.textContent)),
      descontoDesp: [...document.querySelectorAll('.tabela-oportunidades-quadro .link-linha-dre')].some((a) => /Desp\.\/ROL/.test(a.textContent)),
      contaLanc: document.querySelector('.tabela-lancamentos tbody tr td:nth-child(3)')?.textContent.replace(/\s+/g, ' ').trim() || '',
    };
  });
  t(`${l} a PDD aparece como no Qlik: 3141 PROVISAO P/ DEVEDORES DUVIDOSOS, em 7 - OUTROS VALORES › Provisões e Perdas`,
    /^3141 PROVISAO P\/ DEVEDORES DUVIDOSOS/.test(op.pdd) && op.linhaPdd === '7 - OUTROS VALORES › Provisões e Perdas', JSON.stringify(op));
  t(`${l} nenhuma linha da DRE com o código interno (11.1) nem com o Desp./ROL no lugar do bloco`, !op.codigoInterno && !op.descontoDesp);
  t(`${l} os lançamentos mostram a conta reduzida (ex.: 3153 JUROS ATIVOS SOCIO)`, /^\d{4} [A-Z]/.test(op.contaLanc), op.contaLanc);
  await page.click('.tabela-oportunidades-quadro tr[data-item="3.11.03.01.01"] .link-linha-dre');
  await new Promise((r) => setTimeout(r, 900));
  const foi = await page.evaluate(() => {
    const t = document.querySelector('.tabela-projecao tr.linha-destacada');
    return t ? { pai: t.dataset.pai, red: t.dataset.reduzida, visivel: getComputedStyle(t).display !== 'none' } : null;
  });
  t(`${l} o link leva à conta 3141 dentro de Provisões e Perdas, aberta e destacada na DRE`,
    foi && foi.pai === '9.2' && foi.red === '3141' && foi.visivel, JSON.stringify(foi));
  // Só arruma a tela (fecha as contas da 9.2): o link acabou de rolar a página com animação.
  await page.waitForTimeout(600);
  await page.$eval('.tabela-projecao [data-abre-reduzidas="9.2"]', (b) => b.click());
}

/**
 * Pedidos do cliente de 2026-11-19: o CENÁRIO realista da planilha da Pecuária na
 * Receita de Vendas (convertido para o formato novo, sem a CBS), a IMPRESSÃO da
 * DRE da proposta aberta e o DESTAQUE das aberturas (expansores).
 */
async function provasCenarioEImpressao(page, largura) {
  const l = `[${largura}] Cenário e impressão:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  await page.evaluate(() => {
    document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
    const s = document.querySelector('#sel-negocio');
    s.value = [...s.options].find((o) => o.textContent.trim().endsWith('2 - PECUARIA')).value;
    s.dispatchEvent(new Event('change'));
  });
  await esperar(page, "!!document.querySelector('.tabela-projecao:not([data-velha])') && !!document.querySelector('.painel-cenario')", 40000);
  // O sinal de menos da tela é o tipográfico (−), não o hífen.
  const num = (x) => Number(String(x || '').replace(/\u2212/g, '-').replace(/[^\d,-]/g, '').replace(',', '.'));
  const c = await page.evaluate(() => ({
    fat: document.querySelector('[data-cenario="faturamento"]')?.textContent,
    cbs: document.querySelector('[data-cenario="cbs"]')?.textContent,
    rec: document.querySelector('[data-cenario="receita"]')?.textContent,
    rb: document.querySelector('.tabela-projecao tr[data-conta="1"] td:nth-child(6)')?.textContent,
    abaixo: document.querySelector('#cenario-abaixo-do-piso')?.textContent.replace(/\s+/g, ' ').trim() || '',
    caixa: document.querySelector('#projecao-piso-faturamento.alert-warning')?.textContent.replace(/\s+/g, ' ').trim() || '',
    cenarios: document.querySelectorAll('.painel-cenario .tabela-cenario tbody tr').length,
    borda: getComputedStyle(document.querySelector('details.expansor')).borderLeftWidth,
    fundo: getComputedStyle(document.querySelector('details.expansor > summary')).backgroundColor,
  }));
  t(`${l} Pecuária: faturamento realista 732.218.694 (formato antigo) − CBS 419.969 = Receita de Vendas 731.798.725`,
    num(c.fat) === 732218694 && num(c.cbs) === -419969 && num(c.rec) === 731798725, JSON.stringify(c));
  // Até 2026-11-22 o cenário ficava abaixo do mínimo (IPCA + PIB sobre a projeção) e
  // não valia. Com o desafio calculado, o mínimo da Pecuária é o DRIVER — o próprio
  // realista da planilha —: o cenário vale, é a Receita da DRE, e não há aviso.
  t(`${l} o cenário vale: é o mínimo do driver, a Receita Bruta da DRE é ele e nada avisa`,
    Math.abs(num(c.rb) - 731798725) <= 1 && !c.abaixo && !c.caixa, JSON.stringify([c.rb, c.abaixo.slice(0, 80), c.caixa.slice(0, 80)]));
  t(`${l} os três cenários da planilha item a item (17 itens + total)`, c.cenarios === 18, String(c.cenarios));
  t(`${l} as aberturas têm destaque: faixa verde de 5px e fundo no título`,
    c.borda === '5px' && c.fundo !== 'rgba(0, 0, 0, 0)', JSON.stringify([c.borda, c.fundo]));

  // Imprimir: abre as subcontas, deixa só o bloco da DRE e devolve a tela depois.
  const p = await page.evaluate(() => {
    const tab = document.querySelector('.tabela-projecao');
    document.querySelector('#projecao-nivel-1').click();
    let chamou = false;
    const original = window.print;
    window.print = () => { chamou = true; };
    document.querySelector('#projecao-imprimir-dre').click();
    const durante = {
      chamou, aberta: !tab.classList.contains('recolhida'), corpo: document.body.classList.contains('imprimir-dre'),
      data: document.querySelector('#projecao-dre-cabecalho [data-impresso-em]').textContent,
      titulo: document.querySelector('#projecao-dre-cabecalho').textContent.replace(/\s+/g, ' ').trim(),
      dentro: !!document.querySelector('#projecao-dre-bloco .tabela-projecao'),
    };
    window.dispatchEvent(new Event('afterprint'));
    window.print = original;
    const depois = { recolhida: tab.classList.contains('recolhida'), corpo: document.body.classList.contains('imprimir-dre') };
    document.querySelector('#projecao-nivel-2').click();
    return { durante, depois };
  });
  t(`${l} o botão chama a impressão com a DRE aberta e o cabeçalho do negócio e da data`,
    p.durante.chamou && p.durante.aberta && p.durante.corpo && /\d{2}\/\d{2}\/\d{4}/.test(p.durante.data)
    && /Proposta da DRE 2027/.test(p.durante.titulo) && /PECUARIA/.test(p.durante.titulo) && p.durante.dentro, JSON.stringify(p.durante));
  t(`${l} depois da impressão a tela volta como estava (recolhida)`, p.depois.recolhida && !p.depois.corpo, JSON.stringify(p.depois));
}

/**
 * Os LANÇAMENTOS por trás de cada linha do quadro de oportunidades e os JUROS
 * RECEBIDOS acima de R$ 30 mil, com a filial e o cliente (pedido do cliente,
 * 2026-11-18).
 */
async function provasLancamentosEJuros(page, largura) {
  const l = `[${largura}] Lançamentos e juros:`;
  const escolher = async (txt) => {
    await page.evaluate((x) => {
      document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
      const s = document.querySelector('#sel-negocio');
      s.value = x === 'CORP' ? 'CORP' : [...s.options].find((o) => o.textContent.trim().endsWith(x)).value;
      s.dispatchEvent(new Event('change'));
    }, txt);
    await esperar(page, `(${JSON.stringify(txt)} === 'CORP' ? document.querySelector('#projecao-negocio')?.value === 'corp' : !!document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.trim().endsWith(${JSON.stringify(txt)})) && !!document.querySelector('.tabela-projecao:not([data-velha])') && !!document.querySelector('.painel-oportunidades')`, 40000);
  };
  const num = (s) => Number(String(s || '').replace(/[^\d,-]/g, '').replace(',', '.'));
  await escolher('- AGROPECUARIAS');
  const a = await page.evaluate(() => {
    document.querySelector('.painel-oportunidades').open = true;
    const pdd = document.querySelector('tr.linha-lancamentos[data-lancamentos="ITEM:3.11.03.01.01"] details');
    const fechada = pdd && !pdd.open;
    if (pdd) pdd.open = true;
    const primeira = pdd?.querySelector('.tabela-lancamentos > tbody > tr');
    return {
      linhas: document.querySelectorAll('.tabela-oportunidades-quadro tr[data-item], .tabela-oportunidades-quadro tr[data-pico]').length,
      expansores: document.querySelectorAll('.tabela-oportunidades-quadro tr.linha-lancamentos').length,
      fechada,
      resumo: pdd?.querySelector('summary').textContent.replace(/\s+/g, ' ').trim() || '',
      colunas: primeira ? primeira.querySelectorAll('td').length : 0,
      abertura: ['oportunidade', 'risco', 'saldo'].map((k) => pdd?.querySelector(`[data-abertura="${k}"]`)?.textContent.trim() || ''),
      filial: primeira?.querySelectorAll('td')[1]?.textContent.trim() || '',
      risco: document.querySelector('#juros-recebidos [data-juros="risco"]')?.textContent.trim(),
      acima: document.querySelectorAll('#juros-recebidos tr[data-juros-lancamento]').length,
      maior: document.querySelector('#juros-recebidos tr[data-juros-lancamento]')?.textContent.replace(/\s+/g, ' ').trim() || '',
      clientes: document.querySelectorAll('#juros-recebidos tr[data-juros-cliente]').length,
      totalJuros: document.querySelector('#juros-recebidos tr[data-juros-total="lancamentos"] td:last-child')?.textContent.trim() || '',
      totalClientes: document.querySelector('#juros-recebidos tr[data-juros-total="clientes"] td:last-child')?.textContent.trim() || '',
      somaClientes: [...document.querySelectorAll('#juros-recebidos tr[data-juros-cliente] td:last-child')]
        .reduce((x, td) => x + Number(td.textContent.replace(/[^\d,-]/g, '').replace(',', '.')), 0),
      rolagem: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  t(`${l} cada linha do quadro tem o seu expansor de lançamentos, fechado até ser aberto`,
    a.linhas > 0 && a.expansores === a.linhas && a.fechada, JSON.stringify([a.linhas, a.expansores, a.fechada]));
  t(`${l} a PDD abre os lançamentos com data, filial, conta, histórico, complemento, valor, oportunidade e risco`,
    /^Lançamentos — \d+ de R\$ 10\.000 ou mais/.test(a.resumo) && a.colunas === 8 && /^\d+ — /.test(a.filial), JSON.stringify(a));
  {
    const [op, ri, sa] = a.abertura.map((v) => num(v));
    t(`${l} a abertura totaliza oportunidades, riscos e saldo (saldo = oportunidades − riscos)`,
      op > 0 && /^−/.test(a.abertura[1]) && Math.abs(op - ri - (/^−/.test(a.abertura[2]) ? -sa : sa)) <= 1,
      JSON.stringify(a.abertura));
  }
  t(`${l} juros: 45 documentos acima de R$ 30 mil, risco 3.526.819, o maior é Rafael Dalmina (filial 128)`,
    a.acima === 45 && num(a.risco) === 3526819 && /128 — .*RAFAEL DALMINA/.test(a.maior), JSON.stringify([a.acima, a.risco, a.maior]));
  t(`${l} e os clientes que somam mais de R$ 30 mil no ano estão listados`, a.clientes === 49, String(a.clientes));
  // Totalizadores das tabelas de juros (pedido do cliente, 2026-11-24).
  t(`${l} juros: a tabela dos lançamentos acima de R$ 30 mil tem o total, igual ao risco (3.526.819); a dos clientes também totaliza`,
    num(a.totalJuros) === 3526819 && Math.abs(num(a.totalClientes) - a.somaClientes) <= 1, JSON.stringify([a.totalJuros, a.totalClientes, a.somaClientes]));
  t(`${l} sem rolagem horizontal da página`, !a.rolagem);

  await escolher('- LEITE');
  const lt = await page.evaluate(() => ({
    risco: document.querySelector('#juros-recebidos [data-juros="risco"]')?.textContent.trim(),
    maior: document.querySelector('#juros-recebidos tr[data-juros-lancamento]')?.textContent.replace(/\s+/g, ' ').trim() || '',
  }));
  t(`${l} Leite: risco 7.229.619 — Altair Lorenzett, renegociação de outubro na filial 16`,
    num(lt.risco) === 7229619 && /16 — .*ALTAIR LORENZETT/.test(lt.maior), JSON.stringify(lt));

  await escolher('CORP');
  const c = await page.evaluate(() => ({
    risco: document.querySelector('#juros-recebidos tr[data-negocio-juros="total"] [data-juros="risco"]')?.textContent.trim(),
    negocios: document.querySelectorAll('#juros-recebidos tr[data-negocio-juros]').length,
  }));
  t(`${l} Corporativo: juros por negócio, com o risco total de 10.790.912 (Agro, Leite e Pecuária)`,
    num(c.risco.split('(')[0]) === 10790912 && c.negocios >= 4, JSON.stringify(c));
}

/**
 * O MONTANTE DE OPORTUNIDADES DO ESTOQUE logo abaixo da DRE (pedido do cliente,
 * 2026-11-18): perdas e acerto de estoque contra a média mensal, e os produtos
 * parados (Agropecuárias > 2 anos, Supermercados > 1 ano), totalizados — no
 * negócio, na filial e no Corporativo.
 */
async function provasEstoque(page, largura) {
  const l = `[${largura}] Estoque abaixo da DRE:`;
  const escolher = async (txt) => {
    await page.evaluate((x) => {
      document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
      const s = document.querySelector('#sel-negocio');
      s.value = x === 'CORP' ? 'CORP' : [...s.options].find((o) => o.textContent.trim().endsWith(x)).value;
      s.dispatchEvent(new Event('change'));
    }, txt);
    await esperar(page, `(${JSON.stringify(txt)} === 'CORP' ? document.querySelector('#projecao-negocio')?.value === 'corp' : !!document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.trim().endsWith(${JSON.stringify(txt)})) && !!document.querySelector('.tabela-projecao:not([data-velha])') && !!document.querySelector('#projecao-estoque')`, 40000);
  };
  const ler = () => page.evaluate(() => {
    const num = (s) => Number(String(s || '').replace(/[^\d,-]/g, '').replace(',', '.'));
    const box = document.querySelector('#projecao-estoque');
    // Logo abaixo da DRE: entre o bloco e a tabela, só o rodapé da própria tabela.
    // Desde 2026-11-19 a DRE (tabela + rodapé) mora em #projecao-dre-bloco, o que vai
    // para a impressão; o cartão do estoque vem logo depois dele — depois do quadro dos
    // apontamentos do desafio, que desde 2026-11-29 fica "logo abaixo da DRE" (só ADMIN).
    let ant = box?.previousElementSibling;
    if (ant && ant.classList.contains('painel-apontamentos')) ant = ant.previousElementSibling;
    return {
      depoisDaDre: ant?.id === 'projecao-dre-bloco' && ant.lastElementChild?.tagName === 'P'
        && !!ant.querySelector('.tabela-projecao'),
      titulo: box?.querySelector('h2')?.textContent.trim(),
      total: num(box?.querySelector('[data-estoque-total="total"]')?.textContent),
      resultado: num(box?.querySelector('[data-estoque-total="resultado"]')?.textContent),
      caixa: num(box?.querySelector('[data-estoque-total="caixa"]')?.textContent),
      perda: box?.querySelector('tr[data-estoque="PERDA"]')?.textContent.replace(/\s+/g, ' ').trim() || '',
      parado: box?.querySelector('tr[data-estoque="PARADO"]')?.textContent.replace(/\s+/g, ' ').trim() || '',
      acimaAcerto: box ? box.querySelectorAll('tr[data-estoque="ACERTO"] td.estoque-acima').length : -1,
      filiais: box ? box.querySelectorAll('.tabela-estoque-filiais tr[data-estoque-filial]').length : -1,
      negocios: box ? [...box.querySelectorAll('tr[data-negocio-estoque]')].map((r) => r.dataset.negocioEstoque) : [],
      peso: document.querySelector('#estoque-peso')?.textContent.replace(/\s+/g, ' ').trim() || '',
      rolagem: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  await escolher('- AGROPECUARIAS');
  const a = await ler();
  t(`${l} Agropecuárias: o bloco vem logo depois da DRE, com o título do ano do planejamento`,
    a.depoisDaDre && /^Oportunidades do estoque a trabalhar em \d{4}$/.test(a.titulo || ''), JSON.stringify([a.depoisDaDre, a.titulo]));
  t(`${l} montante 4.796.373 = no resultado 749.493 + no caixa (parado) 4.046.880`,
    a.total === 4796373 && a.resultado === 749493 && a.caixa === 4046880, JSON.stringify([a.total, a.resultado, a.caixa]));
  t(`${l} perdas com os meses, o total e a MÉDIA ENTRE AS FILIAIS (9.725, 17 de 64 acima); parado há mais de 2 anos`,
    /-48\.306/.test(a.perda) && /-622\.404/.test(a.perda) && /-9\.725/.test(a.perda) && /17 de 64 filiais acima/.test(a.perda)
    && /\+313\.873/.test(a.perda) && /mais de 2 anos/.test(a.parado) && /21\.829 itens/.test(a.parado), JSON.stringify([a.perda, a.parado]));
  t(`${l} sem destaque de mês (a régua é o ano da filial), e as dez filiais com mais oportunidade listadas`,
    a.acimaAcerto === 0 && a.filiais === 10, JSON.stringify([a.acimaAcerto, a.filiais]));
  t(`${l} o montante no resultado é posto contra o resultado líquido projetado`, /3,6\d%/.test(a.peso), a.peso);
  t(`${l} sem rolagem horizontal da página`, !a.rolagem);

  await escolher('- SUPERMERCADOS');
  const s = await ler();
  t(`${l} Supermercados: parado há mais de 1 ano (309.424) e montante 833.459`,
    /mais de 1 ano/.test(s.parado) && s.caixa === 309424 && s.total === 833459, JSON.stringify([s.parado, s.caixa, s.total]));
  // Na filial (Super Concórdia), a média e o parado DELA.
  await page.evaluate(async () => {
    const f = SecaoProjecao.dados.filiais.find((x) => String(x.cod_filial) === '33');
    SecaoProjecao.filialId = f ? Number(f.id) : 0;
    await SecaoProjecao.carregar();
  });
  await esperar(page, "/esta filial/.test(document.querySelector('#projecao-estoque h2')?.textContent || '')", 30000);
  const f = await ler();
  t(`${l} na filial Super Concórdia: o que ela passou da média das filiais (130.263) e o parado dela (16.717), sem ranking`,
    f.resultado === 130263 && f.caixa === 16717 && f.filiais === 0, JSON.stringify([f.resultado, f.caixa, f.filiais]));
  await page.evaluate(async () => { SecaoProjecao.filialId = 0; await SecaoProjecao.carregar(); });

  await escolher('CORP');
  const c = await ler();
  t(`${l} Corporativo: um por negócio com o total 5.730.463 (resultado 1.374.159 + caixa 4.356.304), só quem tem oportunidade`,
    c.total === 5730463 && c.resultado === 1374159 && c.caixa === 4356304 && c.negocios.includes('total') && c.negocios.length === 7,
    JSON.stringify([c.total, c.resultado, c.caixa, c.negocios]));
}

/**
 * A TABELA no formato de 2027 e os EVENTOS PONTUAIS da filial (pedidos do
 * cliente, 2026-11-18):
 *  - a DRE da Projeção sai com a CBS informativa acima da Receita Bruta, a
 *    Receita de Vendas e o Imposto s/ Vendas SEM ela, e a RL igual; o que se
 *    lança na Receita de Vendas é no formato novo (digitou 1,4 bi, vê 1,4 bi);
 *  - a filial mostra os meses fora do padrão DELA — a Matriz das Agropecuárias,
 *    com a receita de juros concentrada em mar/mai/jun, como risco.
 */
async function provasFormato2027EEventos(page, largura) {
  const l = `[${largura}] Formato 2027 e eventos:`;
  await page.evaluate(() => {
    document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
    const s = document.querySelector('#sel-negocio');
    s.value = [...s.options].find((o) => o.textContent.trim().endsWith('- AGROPECUARIAS')).value;
    s.dispatchEvent(new Event('change'));
    App.mostrarSecao('projecao');
  });
  const abriu = await esperar(page, "!!document.querySelector('.tabela-projecao:not([data-velha]) tr[data-conta=\"CBS\"]')", 40000);
  t(`${l} a tabela tem a linha informativa da CBS`, abriu);
  if (!abriu) return;
  const ler = () => page.evaluate(() => {
    const n = (x) => Number(String(x || '').replace(/[^\d,-]/g, '').replace(',', '.'));
    const tr = (c) => document.querySelector(`.tabela-projecao tr[data-conta="${c}"]`);
    const cel = (c, i) => tr(c)?.cells[i];
    const prop = (c) => { const i = cel(c, 5)?.querySelector('input'); return n(i ? (i.value || i.placeholder) : cel(c, 5)?.textContent); };
    const codigos = [...document.querySelectorAll('.tabela-projecao tbody tr[data-conta]')].map((r) => r.dataset.conta);
    const d = SecaoProjecao.dados;
    const t = d.tributos_dre.colunas;
    return {
      ordem: codigos.slice(0, 3),
      fundoCbs: getComputedStyle(cel('CBS', 0)).backgroundColor,
      nome23: cel('2.3', 0)?.textContent.trim(),
      amarelo11: cel('1.1', 0)?.classList.contains('linha-muda-nome'),
      cbsProj: n(cel('CBS', 3)?.textContent), pcProj: Math.round(t.projecao.como_e.pis_cofins),
      rbProj: n(cel('1', 3)?.textContent), rbFicaProj: Math.round(t.projecao.como_fica.receita_bruta),
      rlProj: n(cel('3', 3)?.textContent), rlProp: n(cel('3', 5)?.textContent),
      p11: prop('1.1'), cbsProp: n(cel('CBS', 5)?.textContent),
      nota: !!document.querySelector('.nota-formato-2027'),
    };
  });
  const a = await ler();
  t(`${l} a CBS vem logo acima da Receita Bruta, em amarelo; a 2.3 é "(ICMS e ISS)" e a Receita de Vendas, marcada`,
    a.ordem[0] === 'CBS' && a.ordem[1] === '1' && a.fundoCbs === 'rgb(253, 228, 168)' && /ICMS e ISS/.test(a.nome23 || '') && a.amarelo11 && a.nota,
    JSON.stringify(a));
  t(`${l} a projeção de 2026 convertida: CBS = PIS/COFINS, e a Receita Bruta é a "como fica" do cartão`,
    Math.abs(a.cbsProj - a.pcProj) <= 1 && Math.abs(a.rbProj - a.rbFicaProj) <= 1, JSON.stringify([a.cbsProj, a.pcProj, a.rbProj, a.rbFicaProj]));
  const digitar = async (v) => {
    await page.evaluate((x) => {
      const i = document.querySelector('.tabela-projecao [data-conta="1.1"] .celula-proposta');
      i.focus(); i.value = x; i.blur();
    }, v);
    await new Promise((r) => setTimeout(r, 1500));
    return ler();
  };
  const v = await digitar('1.400.000.000');
  t(`${l} Receita de Vendas lançada em 1,4 bi (formato novo): a tela mostra 1,4 bi e a CBS da proposta acompanha`,
    Math.abs(v.p11 - 1400000000) <= 1 && v.cbsProp > a.cbsProp, JSON.stringify([v.p11, v.cbsProp, a.cbsProp]));
  const volta = await digitar('');
  t(`${l} apagar devolve a proposta`, Math.abs(volta.rlProp - a.rlProp) <= 1, JSON.stringify([volta.rlProp, a.rlProp]));

  // A filial 1 (Matriz) das Agropecuárias: os eventos pontuais DELA.
  await page.evaluate(async () => {
    const d = SecaoProjecao.dados;
    const f = d.filiais.find((x) => String(x.cod_filial) === '1');
    SecaoProjecao.filialId = f ? Number(f.id) : 0;
    await SecaoProjecao.carregar();
  });
  await esperar(page, "!!document.querySelector('.painel-oportunidades')", 30000);
  const f = await page.evaluate(() => ({
    titulo: document.querySelector('.painel-oportunidades summary h2')?.textContent.trim(),
    juros: document.querySelector('.painel-oportunidades tr[data-pico="11.1"]')?.textContent.replace(/\s+/g, ' ').trim() || '',
    itens: !!document.querySelector('.painel-oportunidades tr[data-item]'),
    botoes: !!document.querySelector('.painel-oportunidades .avaliacao-item'),
  }));
  // Desde 2026-11-25 a mediana é a de jan–out/26: R$ 360.628. Fora do padrão
  // (±180.314): mar, abr, mai e jun acima (−2.585.105 de risco); fev, jul, set e
  // out abaixo (+1.355.590 de oportunidade).
  t(`${l} na filial, o cartão é dela, e a receita de juros concentrada aparece como risco (jan–out/26: −2.585.105)`,
    /esta filial/.test(f.titulo || '') && /mar\/26: 1\.109\.220/.test(f.juros) && /mai\/26: 1\.223\.945/.test(f.juros) && /−2\.585\.105/.test(f.juros)
      && /\+1\.355\.590/.test(f.juros) && !f.itens && !f.botoes,
    JSON.stringify(f));
  await page.evaluate(async () => { SecaoProjecao.filialId = 0; await SecaoProjecao.carregar(); });
}

/**
 * A Projeção agora ESCREVE no negócio do menu (um negócio só no sistema), então
 * as provas dela deixam o contexto num negócio. As que vêm depois contam com o
 * Corporativo do login (`entrar()`): devolve-se o menu a ele.
 */
async function voltarAoCorporativo(page) {
  await page.evaluate(() => {
    const s = document.querySelector('#sel-negocio');
    if (s && [...s.options].some((o) => o.value === 'CORP')) {
      s.value = 'CORP';
      s.dispatchEvent(new Event('change'));
    }
    App.contexto.cicloId = 1;
    App.contexto.negocioId = null;
    App.contexto.corporativo = true;
  });
  await new Promise((r) => setTimeout(r, 1500));
}

/**
 * UM negócio só (pedido do cliente, 2026-11-18: "esses campos devem ser o
 * mesmo"): o seletor da Projeção e o do menu nunca discordam. Trocar no menu
 * troca a tela; trocar na tela troca o menu e o topo; e um negócio do menu sem
 * DRE diz isso em vez de mostrar outro negócio debaixo do nome dele.
 */
async function provasNegocioUnico(page, largura) {
  const l = `[${largura}] Negócio único:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abriu`, abriu);
  if (!abriu) return;
  const pelo = (sel, txt) => page.evaluate(([q, x]) => {
    const s = document.querySelector(q);
    const o = [...s.options].find((op) => op.textContent.trim().endsWith(x));
    if (!o) return false;
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, [sel, txt]);
  const ler = () => page.evaluate(() => ({
    tela: document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.trim(),
    menu: document.querySelector('#sel-negocio').selectedOptions[0]?.textContent.trim(),
    topo: document.getElementById('topbar-contexto')?.textContent.trim(),
    ctx: { ...App.contexto },
    temTabela: !!document.querySelector('.tabela-projecao'),
  }));

  t(`${l} o menu tem o Leite`, await pelo('#sel-negocio', '- LEITE'));
  await esperar(page, "document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.includes('LEITE')", 15000);
  let x = await ler();
  t(`${l} trocar no MENU troca a tela`, x.tela === x.menu && /LEITE$/.test(x.tela || ''), `${x.tela} | ${x.menu}`);

  await pelo('#projecao-negocio', '- UBS');
  await esperar(page, "document.querySelector('#sel-negocio').selectedOptions[0]?.textContent.includes('UBS')", 15000);
  await esperar(page, "document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.includes('UBS')", 15000);
  x = await ler();
  t(`${l} trocar na TELA troca o menu, o topo e o contexto`,
    /UBS$/.test(x.menu || '') && /UBS/.test(x.topo || '') && x.tela === x.menu && !x.ctx.corporativo
    && String(x.ctx.negocioId) === (await page.evaluate(() => document.querySelector('#projecao-negocio').value)),
    JSON.stringify(x));

  await page.evaluate(() => { const s = document.querySelector('#projecao-negocio'); s.value = 'corp'; s.dispatchEvent(new Event('change')); });
  await esperar(page, "App.contexto.corporativo && !!document.querySelector('#projecao-corporativo-cobertura')", 30000);
  x = await ler();
  t(`${l} o Corporativo da tela é o Corporativo do menu`, x.ctx.corporativo && x.menu === 'Corporativo' && /Corporativo/.test(x.tela || ''), JSON.stringify(x));

  // Negócio sem DRE no contexto: a API cairia no primeiro com DRE — a tela não.
  await page.evaluate(() => { App.contexto.corporativo = false; App.contexto.negocioId = 999999; return SecaoProjecao.carregar(); });
  x = await page.evaluate(() => ({
    aviso: !!document.querySelector('#projecao-sem-dre'),
    tabela: !!document.querySelector('.tabela-projecao'),
    sel: document.querySelector('#projecao-negocio')?.value,
  }));
  t(`${l} negócio do menu sem DRE: a tela diz que não tem, sem a tabela de outro negócio`, x.aviso && !x.tabela && x.sel === '', JSON.stringify(x));
  // E do aviso se sai escolhendo um negócio com DRE.
  await pelo('#projecao-negocio', '- CEREAIS');
  await esperar(page, "!!document.querySelector('.tabela-projecao') && document.querySelector('#sel-negocio').selectedOptions[0]?.textContent.includes('CEREAIS')", 15000);
  x = await ler();
  t(`${l} do aviso se escolhe outro negócio, e o menu acompanha`, x.temTabela && /CEREAIS$/.test(x.menu || '') && x.tela === x.menu, JSON.stringify(x));
}

/**
 * Os cartões de cima da Projeção são EXPANSORES (pedido do cliente, 2026-11-18,
 * "para otimizar a tela"), e o DESAFIO de 2027 entra como um deles, só de leitura
 * ("os 2% são margem líquida, carregue o desafio na projeção").
 */
async function provasDesafioEExpansores(page, largura) {
  const l = `[${largura}] Desafio e expansores:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abriu`, abriu);
  if (!abriu) return;
  // Estado de fábrica: nenhuma escolha guardada.
  const escolher = async (txt) => {
    // Marca a tela de agora: trocar para o MESMO negócio também repinta, e sem a
    // marca a espera abaixo passaria com a tela velha.
    await page.evaluate((x) => {
      document.querySelectorAll('#secao-projecao .tabela-projecao').forEach((el) => { el.dataset.velha = '1'; });
      const s = document.querySelector('#sel-negocio');
      s.value = [...s.options].find((o) => o.textContent.trim().endsWith(x)).value;
      s.dispatchEvent(new Event('change'));
    }, txt);
    await esperar(page, `document.querySelector('#projecao-negocio')?.selectedOptions[0]?.textContent.trim().endsWith(${JSON.stringify(txt)}) && !!document.querySelector('.tabela-projecao:not([data-velha])')`, 30000);
  };
  await page.evaluate(() => { localStorage.setItem('projecao.expansores', '{}'); SecaoProjecao.expansores = undefined; });
  await escolher('- CEREAIS');
  const estado = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('details.expansor')].map((d) => [d.dataset.expansor, {
    aberto: d.open,
    resumo: d.querySelector('.expansor-resumo')?.textContent.replace(/\s+/g, ' ').trim() || '',
    // `<details>` fechado esconde por content-visibility: offsetParent não vê isso.
    campoVisivel: [...d.querySelectorAll('input')].some((i) => i.checkVisibility()),
  }])));
  let e = await estado();
  // Pessoas e benefícios moram no expansor das premissas desde 2026-11-21.
  // Desde 2026-11-27 o quadro do ano (expansor "visao") mora no "Resultado 2026 × 2027" (expansor
  // "desafio"), na tela do negócio.
  t(`${l} expansores no negócio: resultado 2026 × 2027 (com o quadro do ano dentro) e premissas (com pessoas dentro)`,
    ['desafio', 'premissas'].every((k) => e[k]) && !e.visao && !e.pessoas, Object.keys(e).join(','));
  t(`${l} por omissão só o desafio vem aberto`,
    e.desafio?.aberto && !e.visao?.aberto && !e.premissas?.aberto, JSON.stringify(e));
  t(`${l} fechado, o título resume premissas (IPCA, PIB, vale, abono) e pessoas (colaboradores, benefícios no ano)`,
    /IPCA .* PIB .* vale R\$ .* abono R\$/.test(e.premissas?.resumo || '') && /colaboradores · benefícios R\$ [\d.]+ no ano/.test(e.premissas?.resumo || ''),
    e.premissas?.resumo);
  t(`${l} fechado, os campos das premissas ficam escondidos`, e.premissas && !e.premissas.campoVisivel);

  await page.click('details[data-expansor="premissas"] > summary');
  await page.waitForTimeout(300);
  e = await estado();
  const salvo = await page.evaluate(() => JSON.parse(localStorage.getItem('projecao.expansores') || '{}'));
  t(`${l} clicar no título abre, e a escolha fica guardada`, e.premissas.aberto && e.premissas.campoVisivel && salvo.premissas === true, JSON.stringify(salvo));
  await escolher('- LEITE');
  e = await estado();
  t(`${l} a escolha sobrevive à troca de negócio`, e.premissas?.aberto && !e.visao?.aberto && e.desafio?.aberto);

  // O desafio do negócio: os números da API, lado a lado com a proposta.
  await escolher('- CEREAIS');
  const api = await page.evaluate(async () => {
    const id = document.querySelector('#projecao-negocio').value;
    const d = await App.api(`/api/projecao?negocio_id=${id}`);
    const l = (c) => (d.linhas.find((x) => x.codigo === c) || {}).proposta;
    return { des: d.desafio && d.desafio.desafio, pro: d.desafio && d.desafio.proposta, rl: l('18'),
      l1: l('1'), cbsDes: d.desafio.escada.cbs.desafio };
  });
  const tela = await page.evaluate(() => {
    const n = (s) => Number(String(s).replace(/[^\d,-]/g, '').replace(',', '.'));
    const td = (k) => [...document.querySelectorAll(`.tabela-desafio tr[data-desafio="${k}"] td:not([data-col-2026])`)].map((c) => (c.querySelector('input.celula-desafio')?.value ?? c.textContent).trim());
    return {
      rob: n(td('receita_bruta')[1]), robProposta: n(td('receita_bruta')[2]),
      rl: n(td('resultado')[1]), rlProposta: n(td('resultado')[2]),
      dif: n(td('resultado')[3]), margem: td('margem')[1],
      campos: document.querySelectorAll('.painel-desafio input, .painel-desafio select, .painel-desafio [contenteditable]').length,
      camposDesafio: [...document.querySelectorAll('.painel-desafio input.celula-desafio')].map((i) => i.dataset.desafioChave),
      nota: document.querySelector('#desafio-nota')?.textContent || '',
    };
  });
  // Desafio calculado (2026-11-23): projeção de 2026 (R$ 524.073.362) × 1,06 = R$ 555.517.764;
  // o resultado fica NEGATIVO: −R$ 6.784.849 no método, −R$ 14.953.633 com a depreciação
  // carregada (R$ 8,76 mi na 8.10), −R$ 16.143.501 (−3,01%) com as demais despesas
  // acompanhando a receita (+6%).
  // e −R$ 20.214.535 (−3,77%) com o rateio corporativo administrativo de 2027 na 16.1
  // (13,3% de R$ 59,0 mi, no lugar dos R$ 3,77 mi da projeção; 2026-11-24); −R$ 20.837.944
  // (−3,89%) com o rateio corporativo negócio na 14.3 (R$ 4,87 mi pelos critérios); −R$ 22.328.192
  // (−4,17%) com o rateio financeiro da planilha na 14.2 (R$ 19,93 mi).
  // E −R$ 22.327.947 com a 14.1 (Matriz/Central) zerada: os −R$ 245 do resíduo saem (2026-11-25).
  // E −R$ 19.501.365 (−3,64%) com a planilha nova do rateio administrativo (25/11: 16.1 de R$ 59,0 → 37,7 mi).
  // E −R$ 19.646.536 (−3,67%) (25/11: a base do pessoal sem a 3419, a 3398 e a 3339 projetadas para o ano).
  // E −R$ 19.550.065 (−3,65%) (25/11, 2ª planilha do rateio administrativo: R$ 37,01 mi).
  // E −R$ 19.561.311 (−3,65%) (25/11, planilha nova do rateio corporativo negócio: R$ 37,68 mi, sem o 5112).
  // E −R$ 19.467.419 (−3,63%) (27/11, planilha nova do rateio corporativo negócio: R$ 36,94 mi).
  // E −R$ 19.414.695 (−3,62%) (27/11, planilha nova do rateio administrativo: R$ 36,62 mi).
  // E −R$ 11.587.575 (−2,16%) (30/11, os apontamentos sugeridos do mapeamento: +R$ 7,83 mi considerados).
  // E −R$ 11.237.575 (−2,10%) (30/11, pontos a verificar da revisão: brindes de R$ 350 mil a 100%).
  // E −R$ 11.215.156 (−2,09%) (30/11, análise por conta reduzida, opção A: +R$ 22 mil líquidos).
  // E −R$ 11.211.747 (−2,09%) (30/11, multas não se repetem: federais, municipais e por atraso a 100%).
  // E −R$ 11.007.876 (−2,05%) (30/11, planilhas novas dos rateios administrativo e dos negócios: +203.871).
  // E −R$ 10.969.227 (−2,05%) (30/11, 2ª versão das duas planilhas de rateio: +38.649).
  // E −R$ 10.973.134 (−2,05%) (02/12, planilha nova do rateio administrativo: −3.907).
  // Desde 2026-11-25 o cartão mostra o faturamento SEM a CBS, como a DRE de 2027 (o
  // desafio continua R$ 555.517.764 na API, no formato da carga, com o PIS/COFINS). Desde
  // 2026-11-27 quem tira a CBS é o servidor (`escada.cbs`), a mesma da linha CBS da DRE.
  t(`${l} Cereais: desafio de R$ 555.517.764 de receita bruta (no cartão, sem a CBS) e −R$ 10.973.134 de resultado, margem −2,05%`,
    api.des && Math.round(api.des.receita_bruta) === 555517764 && Math.abs(tela.rob - Math.round(555517764 - api.cbsDes)) <= 1
    && tela.rob < 555517764 && tela.rl === -10973134 && /2,05%/.test(tela.margem), JSON.stringify({ ...tela, cbs: api.cbsDes }));
  t(`${l} o faturamento da coluna Proposta do cartão é a linha 1 da DRE (sem a CBS)`,
    Math.abs(tela.robProposta - Math.round(api.l1)) <= 1, `${tela.robProposta} × ${api.l1}`);
  // Em tempo real (2026-11-25: "precisa atualizar em tempo real, enquanto preenche a
  // DRE"): lançar na DRE repinta a coluna Proposta do cartão, sem recarregar.
  const lancarDre = async (v) => {
    const resp = page.waitForResponse((r) => r.url().includes('/api/projecao/valor'), { timeout: 30000 });
    await page.evaluate((x) => {
      const i = document.querySelector('.tabela-projecao tr[data-conta="1.1"] .celula-proposta');
      i.focus(); i.value = x; i.blur();
    }, v);
    await resp;
    await page.waitForTimeout(300);
    return page.evaluate(() => {
      const n = (s) => Number(String(s).replace(/[^\d,-]/g, '').replace(',', '.'));
      const td = (k, i) => document.querySelectorAll(`.tabela-desafio tr[data-desafio="${k}"] td:not([data-col-2026])`)[i]?.textContent;
      const l1 = SecaoProjecao.dados.linhas.find((x) => x.codigo === '1').proposta;
      return { rob: n(td('receita_bruta', 2)), rl: n(td('resultado', 2)), l1: Math.round(l1),
        l18: Math.round(SecaoProjecao.dados.linhas.find((x) => x.codigo === '18').proposta) };
    });
  };
  // 20%: acima do piso de crescimento da diretriz (abaixo dele a DRE volta ao piso e não grava).
  const comLanc = await lancarDre('20%');
  t(`${l} lançar 20% na receita da DRE muda na hora o faturamento e o resultado da coluna Proposta do cartão`,
    comLanc.rob > tela.robProposta && Math.abs(comLanc.rob - comLanc.l1) <= 1 && Math.abs(comLanc.rl - comLanc.l18) <= 1,
    JSON.stringify([tela.robProposta, comLanc]));
  const semLanc = await lancarDre('');
  t(`${l} e apagar o lançamento devolve o cartão`, Math.abs(semLanc.rob - tela.robProposta) <= 1 && semLanc.rl === tela.rlProposta,
    JSON.stringify(semLanc));
  // A diferença sai dos valores sem arredondar: compara com tolerância de R$ 1.
  t(`${l} a coluna Proposta é a linha 18 da proposta, e a diferença é proposta − desafio`,
    Math.round(api.rl) === tela.rlProposta && Math.abs(tela.dif - (Math.round(api.rl) - tela.rl)) <= 1, `${api.rl} | ${JSON.stringify(tela)}`);
  // Desde 2026-11-25 (pedido do cliente) o desafio da administração se lança na
  // coluna Desafio da DRE, conta a conta, só para o ADMIN (o usuário da bateria); o
  // cartão só resume — nenhum campo nele.
  t(`${l} o cartão do desafio é só leitura (nenhum campo)`, tela.campos === 0, String(tela.campos));
  const col = await page.evaluate(() => ({
    th: [...document.querySelectorAll('.tabela-projecao thead th')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()),
    campos: document.querySelectorAll('.tabela-projecao .celula-desafio').length,
    travadas: ['14.2', '14.3', '16.1'].filter((c) => document.querySelector(`.tabela-projecao .celula-desafio[data-conta="${c}"]`)).length,
    botoes: document.querySelectorAll('.tabela-projecao button.celula-desafio[data-apontamentos-abre]').length,
  }));
  // Desde 2026-11-29 a célula não se digita: é botão (padrão + apontamentos) que abre a janela.
  t(`${l} para o administrador, a DRE tem a coluna Desafio (no lugar da "A distribuir"), com a célula dos apontamentos nas subcontas e não nas travadas`,
    /^Desafio/.test(col.th[col.th.length - 1]) && !col.th.some((x) => /A distribuir/.test(x)) && col.campos >= 15 && col.botoes === col.campos && col.travadas === 0,
    JSON.stringify(col));
  // O desafio da administração agora é APONTAMENTO (2026-11-29): R$ 1 mi a mais de despesas
  // com vendas lançado na janela da célula, a 100%; excluir devolve a proposta padrão.
  const desafioDre = async (v) => {
    await clicarNoCentro(page, '.tabela-projecao [data-apontamentos-abre="8.1"]');
    await abrirNovoApontamento(page);
    const resp = page.waitForResponse((r) => r.url().includes('/api/projecao/desafio-apontamento'), { timeout: 60000 });
    if (v) {
      // Se a janela abriu com meses pré-marcados (2026-11-30), o valor sai deles: fecha o
      // gráfico (que limpa as marcas) para digitar o valor da prova.
      if (await page.evaluate(() => !!document.querySelector('#ap-valor')?.disabled)) {
        await page.click('[data-ap-novo-grafico]');
        await esperar(page, "!document.querySelector('#ap-valor').disabled", 5000);
      }
      await page.fill('#ap-titulo', 'Prova da bateria: despesas com vendas');
      await page.fill('#ap-valor', v);
      await page.selectOption('#ap-conf', 'ALTA');
      await page.click('[data-ap-salvar]');
    } else {
      // Só o apontamento da prova: a carga do mapeamento (2026-11-30) também tem sugestões aqui.
      const id = await page.evaluate(() => ((SecaoProjecao.dados.desafio_apontamentos || {})['8.1'] || [])
        .find((a) => a.titulo.startsWith('Prova da bateria'))?.id);
      page.once('dialog', (dg) => dg.accept());
      await page.click(`#janela-comentario-desafio [data-ap-excluir="${id}"]`);
    }
    await resp;
    await page.waitForTimeout(400);
    await page.evaluate(() => document.getElementById('janela-comentario-desafio')?.remove());
    return page.evaluate(() => {
      const n = (x) => Number(String(x).replace(/[^\d,-]/g, '').replace(',', '.'));
      const c = (k, i) => document.querySelectorAll(`.tabela-desafio tr[data-desafio="${k}"] td:not([data-col-2026])`)[i];
      return { rl: n(c('resultado', 1).textContent), l18: n(document.querySelector('.tabela-projecao [data-desafio-conta="18"]')?.textContent),
        campo: document.querySelector('.tabela-projecao .celula-desafio[data-conta="8.1"]').textContent,
        lancado: !!document.querySelector('.tabela-projecao .celula-desafio.desafio-lancado'),
        ajustado: SecaoProjecao.dados.desafio.desafio.ajustado };
    });
  };
  // O estado de antes (com as sugestões da carga do mapeamento, a célula já pode estar "lançada").
  const antesDesafio = await page.evaluate(() => ({
    lancado: !!document.querySelector('.tabela-projecao .celula-desafio[data-conta="8.1"].desafio-lancado'),
    ajustado: !!SecaoProjecao.dados.desafio.desafio.ajustado }));
  const comDesafio = await desafioDre('-1.000.000');
  t(`${l} desafio na DRE: apontamento de R$ 1 mi a mais de despesas com vendas (confiança Alta = 100%) desce R$ 1 mi no resultado do cartão e da coluna`,
    Math.abs(comDesafio.rl - (tela.rl - 1000000)) <= 1 && Math.abs(comDesafio.l18 - comDesafio.rl) <= 1 && comDesafio.lancado && comDesafio.ajustado,
    JSON.stringify([comDesafio, tela.rl]));
  const semDesafio = await desafioDre('');
  t(`${l} apagar devolve o desafio de antes (a proposta padrão + as sugestões da carga)`,
    semDesafio.rl === tela.rl && semDesafio.ajustado === antesDesafio.ajustado,
    JSON.stringify([semDesafio, antesDesafio]));
  t(`${l} a nota diz de onde saiu e lembra a meta de 2% de margem líquida`,
    /driver de volume a definir/.test(tela.nota) && /2% de margem líquida/.test(tela.nota) && /recalculado da base/.test(tela.nota), tela.nota.slice(0, 160));

  // Na filial não há desafio: ele é do negócio.
  const temFilial = await page.evaluate(() => (document.querySelector('#projecao-filial')?.options.length || 0) > 1);
  if (temFilial) {
    await page.evaluate(() => { const s = document.querySelector('#projecao-filial'); s.value = s.options[1].value; s.dispatchEvent(new Event('change')); });
    await esperar(page, "!!SecaoProjecao.dados.filial", 15000);
    t(`${l} na filial o cartão do desafio some`, !(await page.evaluate(() => !!document.querySelector('.painel-desafio'))));
    await page.evaluate(() => { const s = document.querySelector('#projecao-filial'); s.value = '0'; s.dispatchEvent(new Event('change')); });
    await esperar(page, "!SecaoProjecao.dados.filial", 15000);
  }

  // O Corporativo: cada negócio, o total e a meta de 2%.
  await page.evaluate(() => { const s = document.querySelector('#sel-negocio'); s.value = 'CORP'; s.dispatchEvent(new Event('change')); });
  await esperar(page, "!!document.querySelector('.tabela-desafio [data-negocio-desafio=\"total\"]')", 30000);
  const corp = await page.evaluate(() => {
    // Desde 2026-11-27 as colunas têm nome (`data-col`): blocos Desafio | Proposta com as
    // mesmas cinco, e a margem líquida embaixo do resultado líquido.
    const col = (k) => document.querySelector(`.tabela-desafio [data-negocio-desafio="total"] [data-col="${k}"]`);
    const res = col('desafio-resultado');
    return {
      negocios: document.querySelectorAll('.tabela-desafio tbody tr[data-negocio-desafio]:not([data-negocio-desafio="total"])').length,
      robTotal: col('desafio-receita_bruta')?.textContent.trim(), rolTotal: col('desafio-receita_liquida')?.textContent.trim(),
      rlTotal: res?.firstChild?.textContent.trim(), margem: res?.querySelector('.margem-sub')?.textContent.trim(),
      metaDesafio: document.querySelector('.meta-margem [data-meta="desafio"]')?.textContent.replace(/\s+/g, ' ') || '',
      metaProposta: document.querySelector('.meta-margem [data-meta="proposta"]')?.textContent.replace(/\s+/g, ' ') || '',
      expansores: [...document.querySelectorAll('details.expansor')].map((d) => d.dataset.expansor).join(','),
    };
  });
  // Desafio calculado sobre a projeção de 2026 (2026-11-23).
  // Com os rateios de 2027 travados (2026-11-24): 16.1 administrativo (R$ 59,0 mi) → −9.828.534;
  // e 14.3 negócio (R$ 38,3 mi pelos critérios dos centros de custo) → −16.924.199; e 14.2
  // financeiro (R$ 95,9 mi da planilha) → −22.786.223; a 14.1 zerada (2026-11-25) soma R$ 1 e a
  // recarga de outubro do Qlik (25/11, custo da filial 106 entre Rações e Agropecuárias) tira
  // outro: −22.786.222,86, que a tela arredonda para −22.786.223. A planilha nova do rateio
  // administrativo (25/11: R$ 21,48 mi de créditos na Contabilidade) → −1.509.709,86 → −1.509.710. E −1.087.145 (25/11: a base do pessoal sem a 3419, a 3398 e a 3339 projetadas para o ano).
  // A receita bruta do total sai SEM o PIS/COFINS desde 2026-11-27 (= a soma da linha 1 de
  // cada DRE): 3.680.001.039 − 19.933.225 de CBS do desafio = 3.660.067.814.
  // Desde 2026-11-30 com os apontamentos sugeridos do mapeamento: +1.431.270 (0,04%) → +34.060.391 (0,96%);
  // e com os pontos a verificar da revisão (brindes 350 mil, hedge 900 mil, estoque 750 mil): +36.060.391 (1,02%);
  // e com a análise por conta reduzida, opção A (a reduzida substitui a genérica da linha): +40.133.356 (1,13%);
  // e com as multas a 100% (não se repetem): +40.246.929 (1,13%);
  // e com as planilhas novas dos rateios de 30/11 (administrativo +440.227; negócios −239.697): +40.447.460 (1,14%);
  // e com a 2ª versão das duas planilhas de 30/11 (administrativo +153.200; negócios +173.300): +40.773.960 (1,15%);
  // e com a planilha dos negócios de 02/12 (5151 −514.628 na Agropecuária): +40.259.332 (1,13%);
  // e com a planilha administrativa de 02/12 (5203 −29.208): +40.211.637 (1,13%). Era +40.230.123 até 2026-12-27: o banco de
  // provas estava com um considerado fixo solto (ver a prova dos apontamentos); no banco limpo ele conta.
  t(`${l} Corporativo: os 11 negócios e o total (ROB 3.660.067.814 sem o PIS/COFINS, resultado +40.211.637, margem +1,13%)`,
    corp.negocios === 11 && corp.robTotal === '3.660.067.814' && /^40\.211\.637$/.test(corp.rlTotal) && /^1,13%$/.test(corp.margem), JSON.stringify(corp));
  t(`${l} Corporativo: a meta de 2% sobre o desafio — R$ 70,97 mi, faltam R$ 30,76 mi`,
    /2% seriam R\$ 70,97 mi/.test(corp.metaDesafio) && /faltam R\$ 30,76 mi/.test(corp.metaDesafio), corp.metaDesafio);
  t(`${l} Corporativo: e a mesma meta sobre a proposta lançada`, /ROL da proposta lançada .* 2% seriam R\$ [\d.,]+ mi/.test(corp.metaProposta), corp.metaProposta);
  // Desde 2026-11-25 os tributos (como é × como fica) não são expansor: abrem
  // pelo botão "Reforma tributária: antes × depois", junto dos botões da DRE.
  // Desde 2026-11-26 o ADMIN (a bateria) tem também o simulador de diretrizes, logo depois da visão;
  // desde 2026-11-27 ele é o cartão "Diretrizes de pessoal", com o "Pessoas e benefícios" dentro.
  t(`${l} Corporativo: visão, diretrizes de pessoal (ADMIN, com pessoas dentro), desafio, oportunidades e apontamentos do desafio (abaixo da DRE) como expansores (sem premissas: nada se lança ali)`,
    corp.expansores === 'visao,simulador,desafio,oportunidades,apontamentos', corp.expansores);

  // Devolve o estado das outras provas: tudo aberto.
  await page.evaluate(() => {
    localStorage.setItem('projecao.expansores', JSON.stringify({ visao: true, desafio: true, premissas: true, pessoas: true }));
    SecaoProjecao.expansores = undefined;
  });
}

/**
 * Detalhe da DRE em três níveis (pedido do cliente, 2026-11-25, no lugar de
 * "Abrir contas reduzidas" e "Recolher subcontas"): Resumo (só os blocos),
 * Lançamento (as subcontas — o padrão, sempre) e Reduzidas (o nível 3 do Qlik).
 * É só visualização — os números não mudam —, a escolha sobrevive à troca de
 * negócio, e recarregar a página volta ao Lançamento.
 */
async function provasRecolherNivel(page, largura) {
  const l = `[${largura}] Detalhe da DRE:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-nivel-2')", 20000);
  t(`${l} a tela tem o seletor de três níveis, e os botões antigos saíram`, abriu
    && await page.evaluate(() => document.querySelectorAll('.niveis-dre [data-nivel-dre]').length === 3
      && !document.querySelector('#projecao-nivel, #projecao-nivel3')));
  if (!abriu) return;
  const escolher = (txt) => page.evaluate((x) => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((q) => q.textContent.includes(x));
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  }, txt);
  await escolher('PECUARIA');
  await new Promise((r) => setTimeout(r, 1500));

  const ler = () => page.evaluate(() => {
    const vis = (tr) => tr.offsetParent !== null;
    const sub = [...document.querySelectorAll('.tabela-projecao tbody tr.linha-subconta')];
    const blo = [...document.querySelectorAll('.tabela-projecao tbody tr.linha-bloco')];
    const red = [...document.querySelectorAll('.tabela-projecao tbody tr.linha-reduzida')];
    const rob = document.querySelector('.tabela-projecao tbody tr[data-conta="1"] td:nth-child(4)')?.textContent.trim();
    const ativo = [...document.querySelectorAll('[data-nivel-dre][aria-pressed="true"]')].map((b) => b.textContent.trim());
    return {
      sub: sub.length, subVisiveis: sub.filter(vis).length,
      blocos: blo.length, blocosVisiveis: blo.filter(vis).length,
      red: red.length, redVisiveis: red.filter(vis).length,
      rob, ativo: ativo.join('|'),
    };
  });
  const clicar = async (n) => { await page.click(`#projecao-nivel-${n}`); await new Promise((r) => setTimeout(r, 300)); };

  const lanc = await ler();
  t(`${l} abre no Lançamento (nível 2): subcontas e blocos à vista, reduzidas fechadas`,
    lanc.ativo === 'Lançamento' && lanc.sub > 20 && lanc.subVisiveis === lanc.sub && lanc.blocosVisiveis === lanc.blocos
    && lanc.redVisiveis === 0, JSON.stringify(lanc));

  await clicar(1);
  const resumo = await ler();
  t(`${l} Resumo (nível 1) esconde TODAS as subcontas e mantém os blocos`,
    resumo.ativo === 'Resumo' && resumo.subVisiveis === 0 && resumo.blocosVisiveis === resumo.blocos, JSON.stringify(resumo));
  t(`${l} e os números não mudam (é só visualização)`, resumo.rob === lanc.rob && !!resumo.rob, `${lanc.rob} / ${resumo.rob}`);

  await escolher('SUPERMERCADOS');
  await new Promise((r) => setTimeout(r, 1500));
  const outro = await ler();
  t(`${l} trocar de negócio mantém o nível escolhido`, outro.subVisiveis === 0 && outro.ativo === 'Resumo', JSON.stringify(outro));

  await clicar(3);
  const red = await ler();
  t(`${l} Reduzidas (nível 3) mostra subcontas e as contas reduzidas`,
    red.ativo === 'Reduzidas' && red.subVisiveis === red.sub && red.red > 0 && red.redVisiveis === red.red, JSON.stringify(red));

  await clicar(2);
  const volta = await ler();
  t(`${l} Lançamento devolve o padrão`, volta.ativo === 'Lançamento' && volta.subVisiveis === volta.sub && volta.redVisiveis === 0,
    JSON.stringify(volta));
  t(`${l} a escolha não fica no navegador: recarregar abre sempre no Lançamento`,
    await page.evaluate(() => { const n = SecaoProjecao.nivelDre; SecaoProjecao.nivelDre = undefined; const r = SecaoProjecao.nivelDreAtual(); SecaoProjecao.nivelDre = n; return r === 2; }));
  await escolher('PECUARIA');
  await new Promise((r) => setTimeout(r, 1200));
}

/**
 * A visão do ano e o A.V. da proposta (pedido do cliente, 2026-11-18).
 *
 * O quadro "realizado, planejado e visão realista" é o do Painel Balanço out/26,
 * agora dentro da Projeção, e é SÓ LEITURA. A prova lê a tela e confere contra a
 * API (o número que o servidor calcula) e contra a âncora do painel: resultado
 * líquido realista de nov–dez dos 11 negócios ≈ R$ 13.824.615.
 */
async function provasVisaoDoAno(page, largura) {
  const l = `[${largura}] Visão do ano:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;
  const escolher = (v) => page.evaluate((valor) => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => (valor === 'corp' ? x.value === 'corp' : x.textContent.includes(valor)));
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return o.value;
  }, v);
  const n = await escolher('PECUARIA');
  // Desde 2026-11-27 (cliente: "transformar em uma análise só"), na tela do NEGÓCIO o quadro do
  // ano mora no "Resultado 2026 × 2027" — a visão detalhada traz a composição de 2026 (realizado,
  // planejado, visão realista) para TODAS as linhas da escada; a sintética é o cartão do desafio.
  await esperar(page, "!!document.querySelector('.painel-desafio [data-desafio-visao]')", 15000);
  await page.evaluate(() => { const d = document.querySelector('details.painel-desafio'); if (d) d.open = true; });
  await page.click('[data-desafio-visao="detalhada"]');
  await new Promise((r) => setTimeout(r, 500));

  const r = await page.evaluate(async (id) => {
    const d = await App.api(`/api/projecao?negocio_id=${id}`);
    const card = document.querySelector('.painel-desafio');
    const cel = (k, col) => card.querySelector(`tr[data-desafio="${k}"] [data-col-2026="${col}"]`)?.textContent.trim();
    const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
    const tr1 = document.querySelector('.tabela-projecao tbody tr[data-conta="1"]');
    const p1 = d.linhas.find((x) => x.codigo === '1').proposta;
    const p3 = d.linhas.find((x) => x.codigo === '3').proposta;
    return {
      titulo: card.querySelector('summary')?.textContent.replace(/\s+/g, ' ').trim(),
      quadroAntigo: !!document.querySelector('.painel-visao-ano'),
      faixas: [...card.querySelectorAll('thead tr.cabeca-bloco th')].map((x) => x.textContent.trim()).filter(Boolean),
      linhas: card.querySelectorAll('tbody tr[data-desafio]').length,
      campos: card.querySelectorAll('table input, table select, table textarea').length,
      rob: cel('receita_bruta', 'realista_resto'), robApi: fmt(d.visao_ano['1'].realista_resto),
      rl: cel('resultado', 'realista_resto'), rlApi: fmt(d.visao_ano['18'].realista_resto),
      rlAno: cel('resultado', 'realista'), rlAnoApi: fmt(d.visao_ano['18'].real_realista),
      rlReal: cel('resultado', 'realizado'), rlRealApi: fmt(d.visao_ano['18'].realizado),
      rn: cel('resultado_negocio', 'realista'), rnApi: d.visao_ano['15'] ? fmt(d.visao_ano['15'].real_realista) : null,
      tem13: !!d.visao_ano['13'],
      margem: cel('margem', 'realista'),
      margemApi: (d.visao_ano['18'].real_realista / d.visao_ano['3'].real_realista * 100)
        .toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%',
      thAv: [...document.querySelectorAll('.tabela-projecao thead th')].map((th) => th.textContent.replace(/\s+/g, ' ').trim()),
      avProposta: tr1.querySelector('.celula-av-proposta')?.textContent.trim(),
      // Duas casas desde 2026-11-30 (pedido do cliente).
      avEsperado: (100 * p1 / p3).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%',
    };
  }, n);
  t(`${l} no negócio, o quadro do ano mora no "Resultado 2026 × 2027" (o quadro antigo sai), com as faixas jan–out, nov–dez, ano e 2027`,
    /^▸?▾?\s*Resultado 2026 × 2027/.test(r.titulo || '') && !r.quadroAntigo && r.faixas.length === 4 && r.linhas >= 16,
    JSON.stringify([r.titulo, r.quadroAntigo, r.faixas, r.linhas]));
  t(`${l} a linha "Resultado do negócio (14)" é a conta 15 do servidor (no lugar do "11 - após impostos")`,
    !!r.rn && r.rn === r.rnApi && r.tem13 === false, JSON.stringify([r.rn, r.rnApi, r.tem13]));
  t(`${l} a margem líquida real + realista é o resultado ÷ a receita líquida do servidor`, r.margem === r.margemApi, `${r.margem} / ${r.margemApi}`);
  t(`${l} e é só leitura (nenhum campo)`, r.campos === 0, String(r.campos));
  t(`${l} a visão realista na tela é o número do servidor (receita, resultado, o realizado e o ano)`,
    r.rob === r.robApi && r.rl === r.rlApi && r.rlAno === r.rlAnoApi && r.rlReal === r.rlRealApi,
    JSON.stringify([r.rob, r.robApi, r.rl, r.rlApi, r.rlReal, r.rlRealApi]));
  await page.click('[data-desafio-visao="sintetica"]');
  const iProp = r.thAv.findIndex((x) => x.startsWith('Proposta'));
  t(`${l} a A.V. da proposta vem logo depois da Proposta`, /A\.V\.\s*% ROL proposta/.test(r.thAv[iProp + 1] || ''), r.thAv.join(' | '));
  t(`${l} e é a proposta da linha sobre a ROL proposta`, r.avProposta === r.avEsperado, `${r.avProposta} / ${r.avEsperado}`);

  // Corporativo: o SELETOR (2026-11-25) escolhe a linha; R$ ou % no lucro bruto e no líquido.
  await escolher('corp');
  await esperar(page, "!!document.querySelector('.seletor-visao-ano [data-visao-conta]')", 30000);
  const sel = await page.evaluate(() => ({
    botoes: [...document.querySelectorAll('.seletor-visao-ano [data-visao-conta]')].map((b) => b.textContent.trim()),
    tabelas: document.querySelectorAll('.tabela-visao-ano').length,
  }));
  t(`${l} no Corporativo, o seletor tem as seis linhas e mostra um quadro por vez`,
    sel.botoes.join('|') === 'Receita bruta|Receita líquida|Lucro bruto|Despesas operacionais|Resultado do negócio|Resultado líquido'
    && sel.tabelas === 1, JSON.stringify(sel));
  await page.click('.seletor-visao-ano [data-visao-conta="7"]');
  t(`${l} despesas: o quadro troca e não há botão de %`, await page.evaluate(() =>
    document.querySelector('.tabela-visao-ano').dataset.contaVisao === '7' && !document.querySelector('[data-visao-modo-botao]')));
  await page.click('.seletor-visao-ano [data-visao-conta="18"]');
  await page.click('[data-visao-modo-botao="pct"]');
  const pc = await page.evaluate(async () => {
    const d = await App.api('/api/projecao?corporativo=1');
    const t = d.visao_ano_total;
    const tab = document.querySelector('.tabela-visao-ano');
    return {
      modo: tab.dataset.visaoModo,
      total: tab.querySelector('tr.linha-total-visao [data-realista="ano"]').textContent.trim(),
      esperado: (t['18'].real_realista / t['3'].real_realista * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%',
      pp: tab.querySelector('tr.linha-total-visao [data-realista="x-plano"]').textContent.trim(),
    };
  });
  t(`${l} resultado líquido em %: a margem do total é o resultado ÷ a receita líquida, e a diferença sai em p.p.`,
    pc.modo === 'pct' && pc.total === pc.esperado && / p\.p\.$/.test(pc.pp), JSON.stringify(pc));
  await page.click('[data-visao-modo-botao="valor"]');
  const c = await page.evaluate(async () => {
    const d = await App.api('/api/projecao?corporativo=1');
    const t16 = document.querySelector('.tabela-visao-ano[data-conta-visao="18"]');
    const tot = t16.querySelector('tr.linha-total-visao');
    const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
    return {
      linhas: t16.querySelectorAll('tbody tr').length,
      negocios: Object.keys(d.visao_ano_negocios).length,
      total: tot.querySelector('[data-realista="resto"]').textContent.trim(),
      totalApi: fmt(d.visao_ano_total['18'].realista_resto),
      bruto: d.visao_ano_total['18'].realista_resto,
      campos: document.querySelectorAll('.painel-visao-ano input').length,
    };
  });
  t(`${l} no Corporativo, uma linha por negócio e o total, sem campo nenhum`,
    c.linhas === c.negocios + 1 && c.campos === 0, JSON.stringify([c.linhas, c.negocios, c.campos]));
  t(`${l} o total do resultado realista de nov–dez é o do Painel Balanço (≈ R$ 13.824.615)`,
    c.total === c.totalApi && Math.abs(c.bruto - 13824615) < 50, `${c.total} / ${c.bruto}`);

  // "Comparar com: Proposta 2027" (cliente, 2026-11-26: "traga o projetado para 2027 e compare com o
  // projetado 2026, para cada um dos indicadores"): o bloco da direita troca a visão realista pela
  // proposta do ano seguinte e a diferença contra o "Real + Plan.". Na receita bruta, a proposta é a linha 1 da DRE, sem
  // o PIS/COFINS — o quadro inteiro está na régua da DRE desde 2026-11-27.
  await page.click('[data-visao-bloco="proposta"]');
  const p27 = await page.evaluate(async () => {
    const d = await App.api('/api/projecao?corporativo=1');
    const tab = document.querySelector('.tabela-visao-ano[data-conta-visao="18"]');
    const tot = tab.querySelector('tr.linha-total-visao');
    const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
    const somaNeg = Object.values(d.visao_ano_negocios).reduce((x, v) => x + (v['18'].proposta || 0), 0);
    const t18 = d.visao_ano_total['18'];
    // receita bruta: proposta = linha 1 da DRE de cada negócio (sem o PIS/COFINS, 2026-11-27)
    let rbDre = 0;
    for (const id of Object.keys(d.visao_ano_negocios)) {
      const n = await App.api(`/api/projecao?negocio_id=${id}`);
      const L = (c) => (n.linhas.find((x) => x.codigo === c) || {}).proposta || 0;
      rbDre += L('1');
    }
    return {
      th: [...tab.querySelectorAll('thead th')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()),
      realista: tab.querySelectorAll('.visao-realista').length,
      proposta: tot.querySelector('[data-proposta="valor"]').textContent.trim(), propostaApi: fmt(t18.proposta),
      somaOk: Math.abs(somaNeg - t18.proposta) < 1,
      dif: tot.querySelector('[data-proposta="dif"]').textContent.trim(),
      difApi: `${Math.round(t18.proposta - t18.real_plan) > 0 ? '+' : ''}${fmt(t18.proposta - t18.real_plan)}`,
      rbOk: Math.abs(d.visao_ano_total['1'].proposta - rbDre) < 1, rb: d.visao_ano_total['1'].proposta, rbDre,
    };
  });
  t(`${l} "Comparar com: Proposta ${'2027'}" troca a visão realista por Proposta e a diferença contra o Real + Plan.`,
    p27.realista === 0 && p27.th.some((x) => /^Proposta\s*2027/.test(x)) && p27.th.some((x) => /^2027 × 2026\s*R\$/.test(x))
    && p27.proposta === p27.propostaApi && p27.dif === p27.difApi && p27.somaOk, JSON.stringify(p27));
  t(`${l} na receita bruta, a proposta é a linha 1 da DRE, sem a CBS (e o Real + Plan. também, na mesma régua)`, p27.rbOk, JSON.stringify([p27.rb, p27.rbDre]));
  await page.click('[data-visao-modo-botao="pct"]');
  const p27pct = await page.evaluate(() => document.querySelector('.tabela-visao-ano tr.linha-total-visao [data-proposta="dif"]')?.textContent.trim());
  t(`${l} em %, a diferença 2027 × 2026 sai em p.p.`, / p\.p\.$/.test(p27pct || ''), String(p27pct));
  await page.click('[data-visao-modo-botao="valor"]');

  // "Comparar com: Desafio 2027" (cliente, 2026-11-26, prévia aprovada): Proposta, Desafio e a
  // diferença — o desafio é o da coluna Desafio da DRE de cada negócio (só ADMIN).
  await page.click('[data-visao-bloco="desafio"]');
  const des = await page.evaluate(async () => {
    const d = await App.api('/api/projecao?corporativo=1');
    const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
    const tab = document.querySelector('.tabela-visao-ano[data-conta-visao="18"]');
    const tot = tab.querySelector('tr.linha-total-visao');
    const t18 = d.visao_ano_total['18'];
    const soma = Object.values(d.visao_ano_negocios).reduce((x, v) => x + (v['18'].desafio || 0), 0);
    const agro = Object.entries(d.visao_ano_negocios).find(([id]) => d.negocios.find((n) => String(n.id) === id && /AGROPEC/.test(n.rotulo)));
    const nAgro = await App.api(`/api/projecao?negocio_id=${agro[0]}`);
    const dre18 = (nAgro.desafio_linhas || []).find((l) => l.codigo === '18');
    return {
      th: [...tab.querySelectorAll('thead th')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).slice(-3),
      total: tot.querySelector('[data-desafio="valor"]').textContent.trim(), totalApi: fmt(t18.desafio),
      somaOk: Math.abs(soma - t18.desafio) < 1,
      agroOk: !!dre18 && Math.abs(agro[1]['18'].desafio - dre18.proposta) < 1,
      dif: tot.querySelector('[data-desafio="dif"]').textContent.trim(),
      difApi: `${Math.round(t18.proposta - t18.desafio) > 0 ? '+' : ''}${fmt(t18.proposta - t18.desafio)}`,
    };
  });
  t(`${l} "Comparar com: Desafio 2027": Proposta, Desafio (o da coluna Desafio da DRE) e a diferença`,
    /^Proposta\s*2027/.test(des.th[0]) && /^Desafio/.test(des.th[1]) && /^Proposta × desafio/.test(des.th[2])
    && des.total === des.totalApi && des.somaOk && des.agroOk && des.dif === des.difApi, JSON.stringify(des));
  // SIMULADOR DE DIRETRIZES (cliente, 2026-11-26, prévia aprovada): PPR de 1,5 para 1 pela
  // tela — o total da tela é o da API, a receita líquida não muda, a linha troca, e simular
  // não grava nada (aplicar é provado em testes/simulador_diretriz.php, que desfaz).
  if (largura === 'desktop') {
    const temSim = await esperar(page, "!!document.querySelector('.painel-simulador [data-sim=\"ppr\"]')", 20000);
    t(`${l} o Corporativo do ADMIN tem o simulador de diretrizes, com a diretriz vigente nos campos`, temSim
      && await page.evaluate(() => document.querySelector('[data-sim="ppr"]').value === '1,5'
        && document.querySelector('[data-sim-acao="aplicar"]').disabled));
    if (temSim) {
      await page.fill('.painel-simulador [data-sim="ppr"]', '1');
      await page.click('[data-sim-acao="simular"]');
      await esperar(page, "!!document.querySelector('.tabela-simulador')", 40000);
      const sim = await page.evaluate(async () => {
        const api = await App.api('/api/projecao/simulacao?ppr=1');
        const fmt = (v) => `${Math.round(v) > 0 ? '+' : ''}${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
        const tela = () => document.querySelector('.tabela-simulador tr.linha-total-visao [data-sim-impacto]').textContent.trim();
        const t18 = tela();
        document.querySelector('[data-sim-linha="8.5"]').click();
        await new Promise((r) => setTimeout(r, 200));
        return { t18, api18: fmt(api.total.simulado['18'] - api.total.atual['18']), conta: document.querySelector('.tabela-simulador').dataset.simConta,
          t85: tela(), api85: fmt(api.total.simulado['8.5'] - api.total.atual['8.5']), rl: api.total.simulado['3'] - api.total.atual['3'],
          aplicar: !document.querySelector('[data-sim-acao="aplicar"]').disabled, gravadas: (await App.api('/api/projecao?corporativo=1')).diretriz_alterada };
      });
      t(`${l} simular PPR 1: o impacto na tela é o da API, positivo, na linha escolhida, e a receita líquida não muda`,
        sim.t18 === sim.api18 && /^\+/.test(sim.t18) && sim.conta === '8.5' && sim.t85 === sim.api85 && Math.abs(sim.rl) < 0.01,
        JSON.stringify(sim));
      t(`${l} e simular não grava a diretriz ("Aplicar" fica disponível para o administrador decidir)`,
        sim.aplicar && !sim.gravadas, JSON.stringify(sim));
      // "Diretrizes de pessoal" (cliente, 2026-11-27): uma linha por diretriz; a soma vigente é a
      // 8.5 da DRE do Corporativo, e o impacto do PPR na tabela de cima é o da tabela por negócio.
      const dir = await page.evaluate(async () => {
        const n = (s) => Number(String(s || '').replace(/[^\d,-]/g, '').replace(',', '.'));
        const td = (k, i) => document.querySelector(`.tabela-diretrizes tr[data-diretriz-item="${k}"]`)?.children[i]?.textContent;
        const c = await App.api('/api/projecao?corporativo=1');
        const l85 = c.linhas.find((x) => x.codigo === '8.5').proposta;
        return {
          titulo: document.querySelector('.painel-simulador summary')?.textContent.replace(/\s+/g, ' ').trim(),
          itens: [...document.querySelectorAll('.tabela-diretrizes tr[data-diretriz-item]')].map((r) => r.dataset.diretrizItem),
          totVig: n(td('total', 3)), l85: Math.round(l85),
          pprImpacto: n(td('ppr', 5)), totImpacto: n(td('total', 5)),
          impacto85: n(document.querySelector('.tabela-simulador tr.linha-total-visao [data-sim-impacto]').textContent),
          pessoasDentro: !!document.querySelector('.painel-simulador #pessoas-quadro') && !document.querySelector('.painel-pessoas'),
        };
      });
      t(`${l} "Diretrizes de pessoal": folha, reajuste, PPR, vale e os dois abonos, somando a despesa com pessoal da DRE`,
        /^▸?▾?\s*Diretrizes de pessoal/.test(dir.titulo || '') && dir.itens.join(',') === 'folha,reajuste,ppr,alimentacao,assiduidade,resultado,total'
          && Math.abs(dir.totVig - dir.l85) <= 1, JSON.stringify(dir));
      t(`${l} o impacto do PPR na tabela de cima é o da despesa com pessoal na tabela por negócio, e o pessoas mora dentro`,
        dir.pprImpacto > 0 && Math.abs(dir.pprImpacto - dir.impacto85) <= 1 && Math.abs(dir.totImpacto - dir.impacto85) <= 1 && dir.pessoasDentro,
        JSON.stringify(dir));
      await page.click('[data-sim-linha="7"]');
      const pes = await page.evaluate(() => ({ th: [...document.querySelectorAll('.tabela-simulador thead th')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()),
        cel: document.querySelectorAll('.tabela-simulador [data-sim-pessoal]').length }));
      t(`${l} em "Despesas operacionais", a coluna "dos quais pessoal" na vigente e na simulada`,
        pes.th.filter((x) => /^dos quais\s*pessoal/.test(x)).length === 2 && pes.cel > 0, JSON.stringify(pes));
      await page.click('[data-sim-acao="voltar"]');
    }
  }
  await page.click('[data-visao-bloco="realista"]');
  t(`${l} e "Visão realista" devolve o bloco de antes`, await page.evaluate(() =>
    document.querySelectorAll('.tabela-visao-ano .visao-realista').length > 0 && !document.querySelector('.tabela-visao-ano .visao-proposta')));
  await escolher('PECUARIA');
  await new Promise((r2) => setTimeout(r2, 1000));
}

/**
 * IPCA, PIB e o CRESCIMENTO DESEJADO valem para o negócio inteiro e para todas
 * as filiais dele, com um valor para cada ANO (pedido do cliente, 2026-11-16:
 * "quando lançar o PIB e o IPCA, deve ficar fixo, gravado, registrado, ou seja,
 * vai servir para o negócio e todas as filiais do negócio. Além desses dois
 * campos, precisa ter um percentual de crescimento também"; e 2026-11-17:
 * "IPCA, PIB e percentual de crescimento desejado devem ser por negócio e por
 * ano").
 *
 * Antes, cada filial tinha o seu par, digitado dentro dela, o negócio que
 * planejava POR FILIAL nem conseguia lançar o dele, e a premissa estava presa
 * ao ano da proposta — não havia onde lançar o IPCA de 2028. O que esta prova
 * defende:
 *
 * - o que se lança no negócio fica no BANCO (lido pela API, e não pela tela);
 * - cada ANO tem o seu valor, e um não vaza para o outro;
 * - premissa de outro ano NÃO mexe na versão da proposta, que é só do ano dela;
 * - a filial mostra o mesmo valor, travado, e é a mesma coisa em qualquer filial;
 * - lançar por filial pela API é RECUSADO, e o valor do negócio não se mexe —
 *   redirecionar calado sobrescreveria o negócio inteiro;
 * - ano fora do ciclo é recusado, e sem ano vale o da proposta;
 * - no modo "por filial" o negócio continua podendo lançar as premissas;
 * - o crescimento desejado é REGISTRO: não move o Cresc. Total nem a proposta.
 */
async function provasProjecaoPremissasDoNegocio(page, largura) {
  const l = `[${largura}] Premissas do negócio:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  const negocioId = await page.evaluate((alvo) => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => x.textContent.includes(alvo)) || s.options[0];
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return o.value;
  }, 'PECUARIA');
  await new Promise((r) => setTimeout(r, 1500));

  const painel = () => page.evaluate(() => {
    const n = (s) => {
      const x = String(s).replace('%', '').replace(/\./g, '').replace(',', '.').trim();
      return x === '—' || x === '' ? null : Number(x);
    };
    const campo = (c) => document.querySelector(`#premissa-${c}`);
    // IPCA e PIB são campo (sugeridos pela diretriz); o que a diretriz FIXA é
    // texto com selo: o valor vem do texto, no mesmo formato do campo ('4,5').
    const valor = (c) => {
      if (campo(c)) return campo(c).value;
      const fx = document.querySelector(`.painel-premissas [data-diretriz="${c}"]`);
      return fx ? String(n(fx.textContent.replace('diretriz', ''))).replace('.', ',') : undefined;
    };
    return {
      ipca: valor('IPCA'), pib: valor('PIB'), meta: valor('CRESCIMENTO'),
      temMeta: !!campo('CRESCIMENTO'),
      // Só os que SÃO campo: o fixo pela diretriz não tem o que travar (null).
      travados: ['IPCA', 'PIB', 'CRESCIMENTO'].map((c) => (campo(c) ? campo(c).disabled : null)),
      total: n(document.querySelector('[data-premissa="Cresc. Total"]')?.textContent ?? ''),
      real: n(document.querySelector('[data-premissa="Cresc. Real"]')?.textContent ?? ''),
      modo: document.querySelector('input[name="projecao-modo"]:checked')?.value,
      // O seletor de ano e o que ele faz com as leituras.
      opcoes: [...document.querySelectorAll('#premissa-ano option')].map((o) => o.value),
      anoSel: document.querySelector('#premissa-ano')?.value ?? null,
      textoSel: document.querySelector('#premissa-ano option:checked')?.textContent ?? '',
      leituras: !!document.querySelector('[data-premissa="Cresc. Total"]'),
      aviso: document.querySelector('.painel-premissas .aviso-leituras')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
    };
  });
  const digitar = async (c, v) => {
    await page.evaluate(([sel, x]) => {
      const i = document.querySelector(sel); i.focus(); i.value = x; i.blur();
    }, [`#premissa-${c}`, v]);
    await new Promise((r) => setTimeout(r, 1200));
  };
  // O estado como o BANCO o tem: a API, e não o que a página guardou em memória.
  const doBanco = (filialId = 0) => page.evaluate(async ([n, f]) => {
    const d = await App.api(`/api/projecao?negocio_id=${n}${f ? `&filial_id=${f}` : ''}`);
    return {
      neg: d.premissas, fil: d.filial ? d.filial.premissas : null,
      // O que está lançado em CADA ano, a versão da proposta e os anos oferecidos.
      anos: d.premissas_por_ano, versao: d.versao,
      anoProposta: d.ano_planejamento, anosPremissa: d.anos_premissa,
    };
  }, [negocioId, filialId]);
  const verFilial = async (pedaco) => {
    const id = await page.evaluate((p) => {
      const s = document.querySelector('#projecao-filial');
      const o = p === '0' ? s.options[0] : [...s.options].find((x) => x.textContent.includes(p));
      s.value = o.value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return o.value;
    }, pedaco);
    await new Promise((r) => setTimeout(r, 1500));
    return Number(id);
  };
  const trocarModo = async (modo) => {
    await page.evaluate((m) => {
      const r = document.querySelector(m === 'FILIAL' ? '#modo-filial' : '#modo-negocio');
      r.checked = true;
      r.dispatchEvent(new Event('change', { bubbles: true }));
    }, modo);
    await new Promise((r) => setTimeout(r, 1500));
  };

  // O que a massa tinha, para devolver no fim: outras provas lançam aqui.
  const antes = await painel();
  t(`${l} o painel tem o campo "Crescimento desejado"`, antes.temMeta === true, JSON.stringify(antes));

  // Em 2027 IPCA (4,5) e PIB (1,5) são da DIRETRIZ: só o desejado se lança.
  await digitar('CRESCIMENTO', '');
  const semMeta = await painel();
  await digitar('CRESCIMENTO', '12');
  const comMeta = await painel();

  // ── Gravado no banco ──────────────────────────────────────────────────────
  const banco = await doBanco();
  t(`${l} o crescimento desejado fica GRAVADO no banco, ao lado do IPCA e do PIB da diretriz`,
    banco.neg.IPCA === 4.5 && banco.neg.PIB === 1.5 && banco.neg.CRESCIMENTO === 12,
    JSON.stringify(banco.neg));

  // ── A proposta nasce das premissas (pedido do cliente, 2026-11-18) ────────
  // A Receita cresce IPCA + PIB + crescimento desejado: sem o desejado o Cresc.
  // Total é 6 + 5 = 11 e o Cresc. Real, 0; com 12 de desejado o Total vira 23 e o
  // Cresc. Real é exatamente o desejado. A conta é de MÃO, e o Cresc. Real
  // continua sendo Total − IPCA − PIB, como sempre foi.
  const perto = (a, b) => a !== null && Math.abs(a - b) < 0.05;
  // Desde o desafio calculado (2026-11-23) a Pecuária tem a receita pelo DRIVER (o
  // realista da planilha, −11,85% sobre a projeção de 2026): o desejado é gravado, mas
  // não move a Receita dela. O mecanismo IPCA + PIB + desejado é provado nos
  // Supermercados (`provasCrescimentoPorPremissa`).
  t(`${l} na Pecuária a receita segue o driver (−11,85%), com ou sem o desejado`,
    perto(semMeta.total, -11.85) && perto(comMeta.total, -11.85) && perto(semMeta.real, -17.85),
    `total ${semMeta.total} / ${comMeta.total} · real ${semMeta.real}`);
  t(`${l} e apagá-la a devolve a vazio, sem levar IPCA e PIB junto`, await (async () => {
    await digitar('CRESCIMENTO', '');
    const b = await doBanco();
    await digitar('CRESCIMENTO', '12');
    return b.neg.CRESCIMENTO === null && b.neg.IPCA === 4.5 && b.neg.PIB === 1.5;
  })());

  // ── A filial herda: mesmo valor, travado ──────────────────────────────────
  // O negócio ajusta o IPCA (pedido do cliente, 2026-11-18: "cada negócio pode
  // editar; as filiais recebem sem poder editar") — a filial tem de mostrar o
  // valor DO NEGÓCIO, e não o da diretriz.
  await digitar('IPCA', '5');
  const eneas = await verFilial('ENEAS');
  const naEneas = await painel();
  t(`${l} a filial mostra o IPCA que o negócio ajustou (5), o PIB e o crescimento desejado do negócio`,
    naEneas.ipca === '5' && naEneas.pib === '1,5' && naEneas.meta === '12', JSON.stringify(naEneas));
  t(`${l} e IPCA, PIB e desejado ficam TRAVADOS nela`,
    naEneas.travados.every((x) => x === true), JSON.stringify(naEneas.travados));
  // Os derivados são DA FILIAL, mas com o IPCA e o PIB do negócio.
  if (naEneas.total !== null && naEneas.real !== null) {
    t(`${l} Cresc. Real da filial = o Cresc. Total dela − IPCA − PIB do negócio`,
      Math.abs(naEneas.real - (naEneas.total - 5 - 1.5)) < 0.02,
      `real ${naEneas.real} · total ${naEneas.total}`);
  }
  await verFilial('0');
  // Outra filial qualquer: a primeira depois do negócio que não seja a Enéas.
  const outra = await page.evaluate(() => {
    const o = [...document.querySelectorAll('#projecao-filial option')].slice(1)
      .find((x) => !x.textContent.includes('ENEAS'));
    return o ? o.textContent.trim() : '';
  });
  t(`${l} o negócio tem mais de uma filial para comparar`, outra !== '', outra);
  if (outra) {
    await verFilial(outra);
    const naOutra = await painel();
    t(`${l} e é o MESMO valor em outra filial (${outra.slice(0, 24)})`,
      naOutra.ipca === '5' && naOutra.pib === '1,5' && naOutra.meta === '12',
      JSON.stringify(naOutra));
    await verFilial('0');
  }

  // ── Lançar por filial é recusado, e o negócio não se mexe ─────────────────
  const recusa = await page.evaluate(async ([n, f]) => {
    try {
      await App.api('/api/projecao/premissa',
        { negocio_id: Number(n), filial_id: Number(f), chave: 'IPCA', valor: 99 });
      return 'ACEITOU';
    } catch (e) { return e.message; }
  }, [negocioId, eneas]);
  const depoisDaRecusa = await doBanco();
  t(`${l} lançar uma premissa POR FILIAL pela API é recusado, dizendo o que fazer`,
    /negócio inteiro/.test(recusa), recusa.slice(0, 80));
  t(`${l} e o valor do negócio continua o mesmo (não foi redirecionado calado)`,
    depoisDaRecusa.neg.IPCA === 5, JSON.stringify(depoisDaRecusa.neg));
  await digitar('IPCA', '');
  t(`${l} apagar o IPCA no negócio devolve o 4,5 da diretriz`, (await doBanco()).neg.IPCA === 4.5);

  // ── Faixa e formato ───────────────────────────────────────────────────────
  const invalidos = await page.evaluate(async (n) => {
    const tenta = (valor) => App.api('/api/projecao/premissa',
      { negocio_id: Number(n), chave: 'CRESCIMENTO', valor }).then(() => 'ACEITOU').catch((e) => e.message);
    return { alto: await tenta(101), texto: await tenta('abc') };
  }, negocioId);
  t(`${l} o crescimento desejado recusa percentual fora de 0–100%`, /fora de faixa/.test(invalidos.alto), invalidos.alto);
  t(`${l} e recusa o que não é número`, /número/.test(invalidos.texto), invalidos.texto);

  // ── Um valor para cada ANO ────────────────────────────────────────────────
  // Pedido do cliente (2026-11-17). A premissa vivia presa ao ano da proposta:
  // não havia onde lançar o IPCA de 2028, e quando o planejamento virasse de
  // ano os valores de 2027 ficariam gravados e inalcançáveis.
  const escolherAno = async (a) => {
    await page.evaluate((x) => {
      const s = document.querySelector('#premissa-ano');
      s.value = String(x);
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }, a);
    await new Promise((r) => setTimeout(r, 300));
  };
  const base = await doBanco();
  const anoProposta = base.anoProposta;
  const proximo = anoProposta + 1;
  const ultimo = base.anosPremissa[base.anosPremissa.length - 1];

  const naTela = await painel();
  t(`${l} o painel oferece o ano das premissas: do ano da proposta ao fim do ciclo`,
    base.anosPremissa.length > 1
      && JSON.stringify(naTela.opcoes) === JSON.stringify(base.anosPremissa.map(String))
      && naTela.anoSel === String(anoProposta) && /ano da proposta/.test(naTela.textoSel),
    JSON.stringify({ opcoes: naTela.opcoes, sel: naTela.anoSel, texto: naTela.textoSel }));
  t(`${l} e no ano da proposta as leituras (Cresc. Total, Cresc. Real, % Custos) estão lá`,
    naTela.leituras === true);

  // O que o banco tem para o outro ano, ANTES de a prova lançar: a tela tem de
  // mostrar exatamente isso — e não o que está lançado no ano da proposta.
  await escolherAno(proximo);
  const noOutroAno = await painel();
  const doOutroAno = base.anos[proximo] || {};
  const texto = (v) => (v === undefined || v === null ? '' : String(v).replace('.', ','));
  t(`${l} em outro ano a tela mostra o que o banco tem PARA AQUELE ano, sem herdar o da proposta`,
    noOutroAno.anoSel === String(proximo)
      && noOutroAno.ipca === texto(doOutroAno.IPCA) && noOutroAno.pib === texto(doOutroAno.PIB)
      && noOutroAno.meta === texto(doOutroAno.CRESCIMENTO) && noOutroAno.ipca !== '4,5',
    JSON.stringify({ tela: [noOutroAno.ipca, noOutroAno.pib, noOutroAno.meta], banco: doOutroAno }));
  t(`${l} e fora do ano da proposta não há leituras — saem das linhas dela —, e a tela diz por quê`,
    noOutroAno.leituras === false && new RegExp(`proposta existe só para ${anoProposta}`).test(noOutroAno.aviso),
    noOutroAno.aviso.slice(0, 80));

  await digitar('IPCA', '3,5');
  await digitar('PIB', '2');
  const antesDoCres = await doBanco();
  await digitar('CRESCIMENTO', '8');
  const noBancoOutroAno = await doBanco();
  const o = noBancoOutroAno.anos[proximo] || {};
  t(`${l} o que se lança em outro ano fica gravado NAQUELE ano`,
    o.IPCA === 3.5 && o.PIB === 2 && o.CRESCIMENTO === 8, JSON.stringify(o));
  t(`${l} e o ano da proposta não se mexeu`,
    noBancoOutroAno.anos[anoProposta].IPCA === 4.5 && noBancoOutroAno.anos[anoProposta].PIB === 1.5
      && noBancoOutroAno.anos[anoProposta].CRESCIMENTO === 12,
    JSON.stringify(noBancoOutroAno.anos[anoProposta]));
  t(`${l} a escolha do ano sobrevive à gravação (a tela repinta e continua nele)`,
    (await painel()).anoSel === String(proximo));
  // A decisão de projeto: só a proposta tem versão. Premissa de outro ano não
  // tem proposta para versionar, e mexer nela avisaria quem edita a proposta de
  // que algo mudou onde nada mudou.
  t(`${l} lançar premissa de outro ano NÃO mexe na versão da proposta`,
    antesDoCres.versao === noBancoOutroAno.versao,
    `${antesDoCres.versao} → ${noBancoOutroAno.versao}`);

  // A filial herda o valor do ano escolhido, travado.
  await verFilial('ENEAS');
  const filialOutroAno = await painel();
  t(`${l} a filial mostra o valor do ANO escolhido, herdado e travado`,
    filialOutroAno.anoSel === String(proximo) && filialOutroAno.ipca === '3,5'
      && filialOutroAno.pib === '2' && filialOutroAno.meta === '8'
      && filialOutroAno.travados.every((x) => x === true),
    JSON.stringify(filialOutroAno));
  await verFilial('0');

  // Voltar ao ano da proposta devolve os valores DELE, e as leituras.
  await escolherAno(anoProposta);
  const devolta = await painel();
  t(`${l} voltando ao ano da proposta, aparecem os valores dele e as leituras`,
    devolta.ipca === '4,5' && devolta.pib === '1,5' && devolta.meta === '12' && devolta.leituras === true,
    JSON.stringify({ i: devolta.ipca, p: devolta.pib, m: devolta.meta, l: devolta.leituras }));

  // Lançar no ano da proposta, esse sim, versiona.
  const v0 = (await doBanco()).versao;
  await digitar('CRESCIMENTO', '13');
  const v1 = (await doBanco()).versao;
  await digitar('CRESCIMENTO', '12');
  t(`${l} já lançar no ano da proposta versiona, como sempre`, v1 > v0, `${v0} → ${v1}`);

  // ── O ano pela API ────────────────────────────────────────────────────────
  const anosApi = await page.evaluate(async ([n, antes, depois]) => {
    const tenta = (ano) => App.api('/api/projecao/premissa',
      { negocio_id: Number(n), chave: 'IPCA', valor: 1, ano })
      .then(() => 'ACEITOU').catch((e) => e.message);
    return { antes: await tenta(antes), depois: await tenta(depois), texto: await tenta('abc') };
  }, [negocioId, anoProposta - 1, ultimo + 1]);
  t(`${l} ano ANTES do ano da proposta é recusado`, /fora do ciclo/.test(anosApi.antes), anosApi.antes);
  t(`${l} ano DEPOIS do fim do ciclo é recusado`, /fora do ciclo/.test(anosApi.depois), anosApi.depois);
  t(`${l} e ano que não é número também`, /Ano inválido/.test(anosApi.texto), anosApi.texto);

  // Sem `ano`, vale o da proposta: é o que a tela e quem chamava antes de existir
  // ano já esperavam. Com o desejado (o PIB de 2027 é da diretriz). Devolve o 12.
  const semAno = await page.evaluate(async (n) => {
    await App.api('/api/projecao/premissa', { negocio_id: Number(n), chave: 'CRESCIMENTO', valor: 4 });
    const d = await App.api(`/api/projecao?negocio_id=${n}`);
    const lido = d.premissas_por_ano[d.ano_planejamento].CRESCIMENTO;
    await App.api('/api/projecao/premissa', { negocio_id: Number(n), chave: 'CRESCIMENTO', valor: 12 });
    return lido;
  }, negocioId);
  t(`${l} sem ano, a premissa vai para o ano da proposta`, semAno === 4, String(semAno));

  // Apagar devolve o outro ano a vazio, sem tocar no da proposta. Fecha a massa.
  await escolherAno(proximo);
  await digitar('IPCA', '');
  await digitar('PIB', '');
  await digitar('CRESCIMENTO', '');
  const limpo = await doBanco();
  t(`${l} apagar devolve o outro ano a vazio, sem levar o da proposta junto`,
    Object.keys(limpo.anos[proximo] || {}).length === 0 && limpo.anos[anoProposta].CRESCIMENTO === 12,
    JSON.stringify({ outro: limpo.anos[proximo], proposta: limpo.anos[anoProposta] }));
  await escolherAno(anoProposta);

  // ── O negócio que planeja POR FILIAL também lança as premissas ────────────
  // A regra que trava a linha do negócio (ele é a soma das filiais) travava
  // junto as premissas, e ali só se conseguia lançar IPCA e PIB dentro de cada
  // filial — que é o que o cliente quis acabar.
  await trocarModo('FILIAL');
  const modoFilial = await painel();
  t(`${l} no modo "por filial" o negócio AINDA lança as premissas`,
    modoFilial.modo === 'FILIAL' && modoFilial.travados.every((x) => x !== true) && modoFilial.travados[2] === false,
    JSON.stringify({ modo: modoFilial.modo, travados: modoFilial.travados }));
  await digitar('CRESCIMENTO', '14');
  const lancadoNoModoFilial = await doBanco();
  t(`${l} e o que ele lança nesse modo fica gravado`,
    lancadoNoModoFilial.neg.CRESCIMENTO === 14, JSON.stringify(lancadoNoModoFilial.neg));

  // Devolve a massa ao ponto de partida: o modo e as premissas que havia.
  await trocarModo('NEGOCIO');
  await digitar('CRESCIMENTO', antes.meta ?? '');
  const devolvido = await painel();
  t(`${l} e a massa volta ao ponto de partida`,
    devolvido.meta === (antes.meta ?? '') && devolvido.modo === 'NEGOCIO',
    JSON.stringify(devolvido));
}

/**
 * Roda `fn` com o negócio de prova (Pecuária) SEM premissas lançadas, e devolve
 * o que havia ao fim.
 *
 * Desde 2026-11-18 as premissas movem a proposta (a Receita cresce IPCA + PIB +
 * crescimento desejado, e as Despesas com Pessoal o percentual de pessoas), então
 * uma prova da MECÂNICA do lançamento — "célula vazia vale a projeção", "a
 * distribuição não muda o total" — só mede o que diz se partir de um negócio em
 * que nenhuma premissa mexe nas linhas. A regra das premissas tem a suíte dela.
 */
// O negócio das provas do MECANISMO das premissas (IPCA + PIB + crescimento na
// Receita de Vendas): um SEM driver de volume. Desde o desafio calculado
// (2026-11-23) a Pecuária tem a receita pelo realista da planilha (`DesafioDrivers`)
// e não responde mais ao IPCA — as provas do mecanismo passaram aos Supermercados.
const NEGOCIO_PREMISSAS = 'SUPERMERCADO';

async function comPremissasNeutras(page, fn, alvo = 'PECUARIA') {
  const guardadas = await page.evaluate(async (alvoNome) => {
    const lista = await App.api('/api/projecao');
    const n = lista.negocios.find((x) => x.rotulo.includes(alvoNome)) || lista.negocios[0];
    const d = await App.api(`/api/projecao?negocio_id=${n.id}`);
    // O que a diretriz do ano fixa não se apaga nem se regrava (a API recusa):
    // fica fora do que se guarda e se devolve.
    const fixas = Object.keys((((d.diretriz || {})[d.ano_planejamento]) || {}).premissas || {});
    // Só o que o negócio DIGITOU: o IPCA e o PIB sugeridos pela diretriz não são
    // lançamento, e devolvê-los como digitados apagaria o selo da sugestão.
    const dig = Object.fromEntries(Object.entries((d.premissas_digitadas_por_ano || {})[d.ano_planejamento] || {})
      .filter(([k]) => !fixas.includes(k)));
    for (const chave of Object.keys(dig)) {
      await App.api('/api/projecao/premissa', { negocio_id: Number(n.id), chave, valor: null, ano: d.ano_planejamento });
    }
    return { id: Number(n.id), ano: d.ano_planejamento, dig, fixas };
  }, alvo);
  try {
    await fn();
  } finally {
    await page.evaluate(async (g) => {
      // Primeiro apaga TUDO o que `fn` possa ter lançado, depois devolve o que havia.
      for (const chave of ['IPCA', 'PIB', 'CRESCIMENTO', 'PESSOAS'].filter((k) => !g.fixas.includes(k))) {
        await App.api('/api/projecao/premissa', { negocio_id: g.id, chave, valor: null, ano: g.ano });
      }
      for (const [chave, valor] of Object.entries(g.dig)) {
        await App.api('/api/projecao/premissa', { negocio_id: g.id, chave, valor, ano: g.ano });
      }
    }, guardadas);
  }
}

async function provasProjecaoProposta(page, largura) {
  const l = `[${largura}] Proposta:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre`, abriu);
  if (!abriu) return;

  // Um negócio só para estas provas, e o mesmo sempre: elas GRAVAM, e lançar
  // em qualquer negócio deixaria massa espalhada por toda a base de teste.
  const escolhido = await page.evaluate(() => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => x.textContent.includes('PECUARIA')) || s.options[0];
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return o.textContent.trim();
  });
  await new Promise((r) => setTimeout(r, 1500));

  const ler = () => page.evaluate(() => {
    const n = (s) => {
      const x = String(s).replace(/\./g, '').replace(',', '.').replace('%', '').trim();
      return x === '—' || x === '' ? null : Number(x);
    };
    const o = {};
    document.querySelectorAll('.tabela-projecao tbody tr[data-conta]').forEach((tr) => {
      const td = [...tr.querySelectorAll('td')];
      const inp = td[5].querySelector('input');
      const rea = td[7].querySelector('input');
      o[tr.dataset.conta] = {
        projecao: n(td[3].textContent),
        digitado: inp ? inp.value : null,
        // A Proposta das subcontas agora é dinheiro também, então dá para ler
        // o número nos dois casos — antes o campo podia conter "10%".
        proposta: inp ? n(inp.value) : n(td[5].textContent),
        // A coluna Reajuste: campo nas subcontas, leitura nos blocos.
        cresc: rea ? n(rea.value) : n(td[7].textContent),
        reajuste: rea ? rea.value : td[7].textContent.trim(),
        espelhada: inp ? inp.classList.contains('celula-espelhada') : null,
        espelhadaReajuste: rea ? rea.classList.contains('celula-espelhada') : null,
        origem: tr.dataset.origem,
        editavel: !!inp,
      };
    });
    return o;
  });
  const digitarEm = async (conta, texto, classe) => {
    await page.evaluate(([c, v, k]) => {
      const i = document.querySelector(`[data-conta="${c}"] .${k}`);
      i.focus(); i.value = v; i.blur();
    }, [conta, texto, classe]);
    await new Promise((r) => setTimeout(r, 1200));
    return ler();
  };
  const lancar = (conta, texto) => digitarEm(conta, texto, 'celula-proposta');
  const lancarReajuste = (conta, texto) => digitarEm(conta, texto, 'celula-reajuste');

  let v = await ler();
  // A Receita de Vendas pode chegar JÁ LANÇADA — o cenário de planilha da
  // Pecuária (2026-11-19) é um lançamento de verdade. A prova mede a mecânica a
  // partir do "sem lançamento", então tira o que houver e devolve no fim:
  // apagar o trabalho de um negócio para provar a tela seria a prova estragando
  // o que ela protege.
  const jaLancado = v['1.1'].digitado || await page.evaluate(() => {
    // Lançamento abaixo do piso: a célula aparece vazia, mas ele existe.
    const r = (SecaoProjecao.dados.linhas.find((x) => x.codigo === '1.1') || {}).lancado_recusado;
    return r ? (r.entrada === 'PERCENTUAL' ? `${String(r.percentual).replace('.', ',')}%` : SecaoProjecao.moeda(Number(r.valor))) : '';
  });
  if (jaLancado) v = await lancar('1.1', '');
  const editaveis = Object.values(v).filter((x) => x.editavel).length;
  const derivadas = Object.values(v).filter((x) => x.origem === 'DERIVADA').length;
  t(`${l} quem recebe lançamento é a subconta, e o bloco é derivado`,
    editaveis >= 30 && derivadas >= 12, `${editaveis} editável(is), ${derivadas} derivada(s)`);

  // Sem nada lançado, a proposta REPETE a projeção: crescimento zero, e não
  // zero — zero seria uma proposta de fechar a linha.
  // Tolerância de R$ 20: a proposta do BLOCO é derivada das subcontas, e a
  // projeção dele vem carregada do Qlik — as duas somam valores arredondados
  // ao real por caminhos diferentes, e no resultado líquido a diferença chegou
  // a R$ 7. Exigir igualdade exata aqui seria exigir que dois arredondamentos
  // diferentes dessem no mesmo centavo.
  // Desde a diretriz de 2027 o ponto de partida não é a projeção: a receita cresce
  // IPCA + PIB, o custo a acompanha e o pessoal segue a conta da diretriz. A
  // mecânica do lançamento se mede contra ESSE ponto de partida.
  const inicio = v;
  t(`${l} sem lançamento, a proposta vale o padrão (projeção, ou o que premissa e diretriz dão)`,
    v['1.1'].digitado === '' && ['PROJECAO', 'PREMISSA'].includes(v['1.1'].origem) && v['1'].proposta > 0,
    `${v['1.1'].origem} / ${v['1'].proposta}`);

  // ── Lançar por PERCENTUAL ───────────────────────────────────────────────
  const projReceita = v['1.1'].projecao;
  v = await lancar('1.1', '10%');
  t(`${l} 10% na receita sobe o bloco em 10%`,
    Math.abs(v['1'].proposta - projReceita * 1.1) <= 2,
    `${v['1'].proposta} vs ${Math.round(projReceita * 1.1)}`);
  t(`${l} e o que ficou gravado é o PERCENTUAL, não o valor`,
    v['1.1'].origem === 'PERCENTUAL', String(v['1.1'].origem));
  t(`${l} o crescimento do bloco aparece na coluna`,
    Math.abs(v['1'].cresc - 10) < 0.2, String(v['1'].cresc));

  // ── As duas células: a coluna B da planilha ─────────────────────────────
  // Lançado por percentual, o % fica na coluna de Reajuste e a Proposta ao
  // lado mostra o VALOR. Antes as duas coisas disputavam um campo só: quem
  // lançava `10%` via `10%` e o valor não aparecia em lugar nenhum da linha.
  t(`${l} o percentual lançado fica na coluna Reajuste`,
    v['1.1'].reajuste.includes('10') && v['1.1'].reajuste.includes('%'),
    v['1.1'].reajuste);
  t(`${l} e a Proposta ao lado mostra o valor em dinheiro`,
    !String(v['1.1'].digitado).includes('%')
    && Math.abs(v['1.1'].proposta - projReceita * 1.1) <= 2,
    `${v['1.1'].digitado} vs ${Math.round(projReceita * 1.1)}`);
  t(`${l} a Proposta é a célula que ESPELHA (o lançamento é o percentual)`,
    v['1.1'].espelhada === true && v['1.1'].espelhadaReajuste === false,
    `proposta=${v['1.1'].espelhada} reajuste=${v['1.1'].espelhadaReajuste}`);

  // ── Digitar na coluna de Reajuste é o mesmo lançamento ──────────────────
  const projDespesa = v['8.8'].projecao;
  v = await lancarReajuste('8.8', '11,43');
  t(`${l} digitar na coluna Reajuste grava como percentual`,
    v['8.8'].origem === 'PERCENTUAL', String(v['8.8'].origem));
  t(`${l} e a Proposta vira projeção × (1 + reajuste), como na planilha`,
    Math.abs(v['8.8'].proposta - projDespesa * 1.1143) <= 2,
    `${v['8.8'].proposta} vs ${Math.round(projDespesa * 1.1143)}`);
  // Despesa é negativa: reajuste POSITIVO deixa a linha MAIS negativa — a
  // despesa cresce. É o que a planilha do cliente faz (Pessoal, 11,43%:
  // −8.917.976 → −9.937.167), e o inverso disso seria uma economia. A prova usa
  // Serviços em Geral (8.8): Pessoal (8.5) tem o mínimo do quadro (⚠ desde
  // 2026-11-23), que a prova de reajuste não precisa carregar.
  t(`${l} reajuste positivo numa despesa deixa a linha mais negativa`,
    projDespesa < 0 && v['8.8'].proposta < projDespesa,
    `${projDespesa} → ${v['8.8'].proposta}`);
  t(`${l} o sinal de porcento é dispensável na coluna de Reajuste`,
    Math.abs(v['8.8'].cresc - 11.43) < 0.05, String(v['8.8'].cresc));

  // Lançar por VALOR inverte quem espelha quem.
  v = await lancar('8.8', `${Math.round(projDespesa * 1.05)}`);
  t(`${l} lançar o valor inverte: agora quem espelha é o Reajuste`,
    v['8.8'].origem === 'VALOR'
    && v['8.8'].espelhada === false && v['8.8'].espelhadaReajuste === true,
    `origem=${v['8.8'].origem} proposta=${v['8.8'].espelhada} reajuste=${v['8.8'].espelhadaReajuste}`);
  t(`${l} e a coluna Reajuste mostra a conta de volta (5%)`,
    Math.abs(v['8.8'].cresc - 5) < 0.05, String(v['8.8'].cresc));

  // Apagar o reajuste devolve a linha à projeção, como apagar a proposta.
  v = await lancarReajuste('8.8', '');
  t(`${l} apagar o reajuste devolve a linha ao padrão`,
    v['8.8'].origem === inicio['8.8'].origem && v['8.8'].reajuste === '' && Math.abs(v['8.8'].proposta - inicio['8.8'].proposta) <= 2,
    `${v['8.8'].origem} / "${v['8.8'].reajuste}"`);

  // A cadeia inteira: ROL = receita + deduções, e o líquido muda junto.
  t(`${l} a ROL proposta acompanha (receita + deduções)`,
    Math.abs(v['3'].proposta - (v['1'].proposta + v['2'].proposta)) <= 2,
    `${v['3'].proposta} vs ${v['1'].proposta + v['2'].proposta}`);
  t(`${l} e o resultado líquido proposto sobe junto`,
    v['18'].proposta > inicio['18'].proposta,
    `${v['18'].proposta} vs ${inicio['18'].proposta}`);

  // ── Lançar por VALOR ────────────────────────────────────────────────────
  v = await lancar('4.1', '-800.000.000');
  t(`${l} valor digitado entra como valor`,
    Math.abs(v['4'].proposta + 800000000) <= 2, String(v['4'].proposta));
  t(`${l} lucro bruto proposto = ROL + custos`,
    Math.abs(v['5'].proposta - (v['3'].proposta + v['4'].proposta)) <= 2,
    `${v['5'].proposta} vs ${v['3'].proposta + v['4'].proposta}`);
  t(`${l} resultado líquido proposto = resultado do negócio + rateios administrativos (estrutura nova)`,
    Math.abs(v['18'].proposta - (v['15'].proposta + v['16'].proposta)) <= 2,
    `${v['18'].proposta} vs ${v['15'].proposta + v['16'].proposta}`);
  t(`${l} resultado do negócio proposto = resultado após impostos + rateios do negócio`,
    Math.abs(v['15'].proposta - (v['13'].proposta + v['14'].proposta)) <= 2,
    `${v['15'].proposta} vs ${v['13'].proposta + v['14'].proposta}`);

  // ── O bloco não aceita lançamento ───────────────────────────────────────
  // (Pela API, porque a tela nem desenha o campo — e é a API que precisa
  // recusar: a tela é só a primeira barreira.)
  const noBloco = await page.evaluate(async (id) => {
    try {
      await App.api('/api/projecao/valor', { negocio_id: Number(id), conta: '3', entrada: 'VALOR', valor: 1 });
      return 'ACEITOU';
    } catch (e) { return e.message; }
  }, await page.evaluate(() => document.querySelector('#projecao-negocio').value));
  t(`${l} lançar num bloco é recusado pelo servidor`,
    noBloco.includes('calculada a partir das subcontas'), noBloco.slice(0, 80));

  // ── Trava otimista ──────────────────────────────────────────────────────
  const conflito = await page.evaluate(async (id) => {
    try {
      await App.api('/api/projecao/valor',
        { negocio_id: Number(id), conta: '8.8', entrada: 'VALOR', valor: -1, versao: 1 });
      return 'ACEITOU';
    } catch (e) { return e.message; }
  }, await page.evaluate(() => document.querySelector('#projecao-negocio').value));
  t(`${l} gravar com versão velha é recusado em vez de sobrescrever`,
    conflito.includes('enquanto você editava'), conflito.slice(0, 80));

  // ── Apagar devolve à projeção ───────────────────────────────────────────
  v = await lancar('1.1', '');
  t(`${l} apagar a célula devolve a linha ao padrão`,
    v['1.1'].origem === inicio['1.1'].origem && Math.abs(v['1'].proposta - inicio['1'].proposta) <= 2,
    `${v['1'].proposta} vs ${inicio['1'].proposta}`);
  v = await lancar('4.1', '');
  t(`${l} e a DRE inteira volta ao ponto de partida`,
    Math.abs(v['18'].proposta - inicio['18'].proposta) <= 20,
    `${v['18'].proposta} vs ${inicio['18'].proposta}`);

  // ── A linha que o sistema não sabe recompor ─────────────────────────────
  t(`${l} "Despesas Totais" não recebe proposta inventada`,
    v['17'].proposta === null && !v['17'].editavel, JSON.stringify(v['17']));
  if (jaLancado) {
    v = await comPisoAberto(page, () => lancar('1.1', jaLancado));
    t(`${l} e o lançamento que já existia volta para a Receita de Vendas`,
      v['1.1'].origem === 'VALOR' && v['1.1'].digitado === jaLancado, `${v['1.1'].digitado} vs ${jaLancado}`);
  }
}

async function provasProjecao(page, largura) {
  const l = `[${largura}] Projeção:`;
  await page.evaluate(() => App.mostrarSecao('projecao'));
  const abriu = await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  t(`${l} a tela abre com o seletor de negócio`, abriu);
  if (!abriu) return;
  // A tela segue o negócio do MENU, e o login da bateria entra no Corporativo:
  // estas provas são as do negócio, então escolhem o primeiro da lista.
  const primeiro = await page.evaluate(() => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((q) => q.value && q.value !== 'corp');
    if (s.value !== o.value) { s.value = o.value; s.dispatchEvent(new Event('change')); }
    return o.value;
  });
  await esperar(page, `document.querySelector('#projecao-negocio')?.value === '${primeiro}' && !document.querySelector('#projecao-corporativo-cobertura') && !!document.querySelector('.tabela-projecao')`, 20000);
  // As linhas de % (Margem Bruta, Desp./ROL, Margem Líquida) mostram a proposta (pedido
  // do cliente, 2026-11-26): a linha que medem sobre a ROL proposta, como nas outras colunas.
  const pctProp = await page.evaluate(() => {
    const ls = SecaoProjecao.visao(SecaoProjecao.dados).linhas;
    const p = (c) => (ls.find((x) => x.codigo === c) || {}).proposta;
    const tela = (c) => document.querySelector(`.tabela-projecao [data-pct-proposta="${c}"]`)?.textContent.trim() || null;
    const fmt = (v) => SecaoProjecao.pct(v, 2);
    return { tela: { 6: tela('6'), 8: tela('8'), 19: tela('19') },
      api: { 6: fmt(p('5') / p('3')), 8: fmt(p('7') / p('3')), 19: fmt(p('18') / p('3')) } };
  });
  t(`${l} Margem Bruta, Desp./ROL e Margem Líquida (%) trazem o percentual na coluna Proposta`,
    ['6', '8', '19'].every((c) => pctProp.tela[c] && pctProp.tela[c] === pctProp.api[c]), JSON.stringify(pctProp));
  // DRE compacta e zebrada (2026-11-26, prévia aprovada em 1366×768): uma linha sim,
  // outra não, contando só as visíveis; no Resumo cabe inteira em 768 px de altura;
  // subtítulos abreviados; divisórias em volta da Proposta e da A.V. dela.
  const compacta = await page.evaluate(async () => {
    const seq = () => [...document.querySelectorAll('.tabela-projecao tbody > tr:not(.linha-reduzida)')]
      .filter((tr) => getComputedStyle(tr).display !== 'none').map((tr) => (tr.classList.contains('linha-zebra') ? 1 : 0)).join('');
    const alterna = (x) => x.length > 4 && [...x].every((c, i) => Number(c) === i % 2);
    const lanc = seq();
    SecaoProjecao.definirNivelDre(1);
    const res = seq();
    const tab = document.querySelector('.tabela-projecao table');
    const altura = Math.round(tab.getBoundingClientRect().height);
    const th = [...tab.querySelectorAll('thead th .small')].map((x) => x.textContent.trim());
    const prop = getComputedStyle(tab.querySelector('thead th:nth-child(6)')).borderLeftWidth;
    const avp = getComputedStyle(tab.querySelector('thead th:nth-child(7)')).borderRightWidth;
    SecaoProjecao.definirNivelDre(2);
    return { lanc: alterna(lanc), res: alterna(res), altura, th, prop, avp };
  });
  t(`${l} DRE zebrada (só as linhas visíveis), no Lançamento e no Resumo`, compacta.lanc && compacta.res, JSON.stringify(compacta));
  t(`${l} o Resumo é compacto (cabe em 768 px) e o cabeçalho abreviado, com divisórias em volta da Proposta`,
    // A altura só vale no computador: no celular (390 px) os nomes quebram em duas
    // linhas e a DRE rola dentro da caixa dela, com o cabeçalho fixo.
    (largura !== 'desktop' || compacta.altura <= 560) && compacta.th.includes('% ROL') && compacta.th.includes('% ROL proposta') && compacta.prop === '2px' && compacta.avp === '2px',
    JSON.stringify(compacta));

  const ler = () => page.evaluate(() => {
    const num = (s) => {
      const limpo = String(s).replace(/\./g, '').replace(',', '.').replace('%', '').trim();
      return limpo === '—' || limpo === '' ? null : Number(limpo);
    };
    const linhas = {};
    document.querySelectorAll('.tabela-projecao tbody tr[data-conta]').forEach((tr) => {
      const td = [...tr.querySelectorAll('td')];
      linhas[tr.dataset.conta] = {
        nivel: Number(tr.dataset.nivel),
        realizado: num(td[1].textContent),
        projetado: num(td[2].textContent),
        projecao: num(td[3].textContent),
        av: num(td[4].textContent),
        percentual: td[1].textContent.includes('%'),
      };
    });
    return {
      titulo: document.querySelector('#secao-projecao h1').textContent.trim(),
      negocios: document.querySelectorAll('#projecao-negocio option').length,
      escolhido: document.querySelector('#projecao-negocio').value,
      rotulo: document.querySelector('#projecao-negocio').selectedOptions[0].textContent,
      linhas,
      total: document.querySelectorAll('.tabela-projecao tbody tr[data-conta]').length,
      rodape: document.querySelector('#secao-projecao p.small').textContent.replace(/\s+/g, ' '),
      cabecalho: document.querySelector('#secao-projecao p.text-muted').textContent.replace(/\s+/g, ' '),
    };
  });

  const v = await ler();
  t(`${l} a DRE inteira está na tela, bloco e subconta`,
    v.total >= 45 && v.linhas['1'] && v.linhas['1.1'] && v.linhas['18'] && v.linhas['14.3'] && v.linhas['16.1'],
    `${v.total} linha(s)`);
  t(`${l} todos os negócios com DRE aparecem no seletor`, v.negocios >= 10, String(v.negocios));

  // Projeção = Realizado + Projetado. Vale em TODA linha que não é percentual;
  // uma só que não fechasse já seria uma coluna somando o que não devia.
  const soma = Object.entries(v.linhas).filter(([, x]) => !x.percentual)
    .filter(([, x]) => Math.abs(x.projecao - (x.realizado + x.projetado)) > 1);
  t(`${l} Projeção = Realizado + Projetado em toda linha`, soma.length === 0,
    JSON.stringify(soma.slice(0, 3)));

  // As identidades da DRE, na COLUNA da projeção (a que vai à reunião).
  const ident = [
    ['ROL = receita bruta + deduções', '3', ['1', '2']],
    ['lucro bruto = ROL + custos', '5', ['3', '4']],
    ['resultado após impostos = resultado antes dos impostos + IRPJ/CSLL', '13', ['12', '12.1']],
    ['resultado do negócio = após impostos + rateios do negócio', '15', ['13', '14']],
    ['resultado líquido = resultado do negócio + rateios administrativos', '18', ['15', '16']],
  ];
  // Tolerância de R$ 20 e não de centavos: a extração arredonda cada valor
  // MENSAL ao real, e a coluna da projeção soma doze deles por linha — num
  // negócio a diferença acumulada chegou a R$ 4. Vinte reais sobre uma DRE de
  // centenas de milhões é arredondamento; erro de conta não cabe aí dentro.
  for (const [nome, alvo, partes] of ident) {
    const esq = v.linhas[alvo]?.projecao;
    const dir = partes.reduce((s, p) => s + (v.linhas[p]?.projecao ?? 0), 0);
    t(`${l} ${nome}`, esq !== null && esq !== undefined && Math.abs(esq - dir) <= 20,
      `${esq} vs ${dir}`);
  }

  // A.V. é sobre a ROL: a da própria ROL tem de dar 100%.
  t(`${l} a A.V. da ROL é 100% (o denominador é ela)`,
    Math.abs((v.linhas['3']?.av ?? 0) - 100) < 0.2, String(v.linhas['3']?.av));

  // As linhas de percentual vêm ZERADAS da extração — são fórmula de tela.
  // Se alguma aparecer como 0,0% nas três colunas, voltou a ler o valor
  // guardado em vez de calcular.
  const margemBruta = v.linhas['6'];
  t(`${l} a Margem Bruta é calculada, não lida da carga (vem zerada)`,
    margemBruta && margemBruta.percentual && margemBruta.projecao !== 0,
    JSON.stringify(margemBruta));
  t(`${l} e cada coluna usa a ROL DELA`,
    margemBruta && margemBruta.realizado !== margemBruta.projetado,
    JSON.stringify(margemBruta));

  // O corte do fechamento é dito na tela, com o nome do mês: quem lê precisa
  // saber até onde é realizado e de onde em diante é orçamento.
  t(`${l} a tela declara o corte do fechamento`,
    /Realizado de .*jan a \w{3}.*meses fechados/.test(v.cabecalho)
    && /projetado de .*dez.*orçamento lançado/.test(v.cabecalho), v.cabecalho.slice(0, 120));
  t(`${l} e o rodapé declara a fonte e a regra do mês aberto`,
    v.rodape.includes('Qlik') && v.rodape.includes('rateio'), v.rodape.slice(0, 140));

  // Trocar de negócio repinta com outro número — e o seletor guarda a escolha.
  const [outro, outroValor] = await page.evaluate(() => {
    const s = document.querySelector('#projecao-negocio');
    const o = [...s.options].find((x) => x.value !== s.value);
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return [o.textContent.trim(), o.value];
  });
  // Espera os DADOS do escolhido chegarem (o seletor muda na hora, a tabela não),
  // em vez de um tempo fixo: com os rateios travados (16.1 e 14.3) a tela leva
  // ~0,2 s a mais, e no servidor de uma requisição por vez 1,5 s deixaram de bastar.
  await esperar(page, `!!SecaoProjecao.dados && (SecaoProjecao.dados.corporativo ? 'corp' : String(SecaoProjecao.dados.negocio_id)) === ${JSON.stringify(outroValor)}
    && !!document.querySelector('.tabela-projecao')`, 20000);
  await new Promise((r) => setTimeout(r, 300));
  const v2 = await ler();
  t(`${l} trocar de negócio repinta a DRE do negócio escolhido`,
    v2.rotulo.trim() === outro && v2.linhas['1']?.projecao !== v.linhas['1']?.projecao,
    `${v.rotulo.trim()} → ${v2.rotulo.trim()}`);
  const soma2 = Object.entries(v2.linhas).filter(([, x]) => !x.percentual)
    .filter(([, x]) => Math.abs(x.projecao - (x.realizado + x.projetado)) > 1);
  t(`${l} e a conta continua fechando no negócio novo`, soma2.length === 0,
    JSON.stringify(soma2.slice(0, 3)));
}

async function provasOrdenarCenario(page) {
  const l = '[desktop] Ordenar o cenário:';

  const massa = await page.evaluate(async () => {
    const plan = await App.planejamento();
    const ano = Diag.ano();
    const ids = [];
    for (const n of ['A', 'B', 'C']) {
      const i = await App.api('/api/cenario', { planejamento_id: plan.id, ano,
        tipo: 'TENDENCIA', ordem: 0, descricao: `Ordem de prova ${n}` });
      ids.push(i.id);
    }
    return { plan: plan.id, ano, ids };
  });

  await page.evaluate(() => App.mostrarSecao('cenario'));
  await esperar(page, "!!document.querySelector('#secao-cenario .cartao-ordenavel')", 15000);
  await new Promise((r) => setTimeout(r, 400));

  const naTela = () => page.evaluate(() => [...document.querySelectorAll(
    '[data-coluna-categoria="TENDENCIA"] .corpo-coluna .cartao-ordenavel',
  )].map((c) => Number(c.dataset.id)));
  const noBanco = (m) => page.evaluate(async (x) => {
    const itens = await App.api(`/api/cenario?planejamento_id=${x.plan}&ano=${x.ano}`);
    return itens.filter((i) => i.tipo === 'TENDENCIA').map((i) => i.id);
  }, m);

  const alca = await page.evaluate(() => {
    const c = document.querySelector('[data-coluna-categoria="TENDENCIA"] .cartao-ordenavel');
    const a = c?.querySelector('.alca-arrastar');
    return { tem: !!a, antesDoNumero: !!a && a.nextElementSibling?.hasAttribute('data-ordem-visivel'),
      // `touch-action: none` é o que faz o DEDO arrastar o cartão em vez de
      // rolar a página — sem isso o gesto só existe no mouse.
      toque: a ? getComputedStyle(a).touchAction : null };
  });
  t(`${l} cada cartão tem a alça, antes do número`,
    alca.tem && alca.antesDoNumero, JSON.stringify(alca));
  t(`${l} e a alça segura o dedo (touch-action: none)`, alca.toque === 'none', String(alca.toque));

  const antes = await naTela();
  // Arrasta o primeiro cartão para depois do terceiro, pela alça.
  const caixaAlca = await page.locator(
    '[data-coluna-categoria="TENDENCIA"] .cartao-ordenavel >> nth=0',
  ).locator('.alca-arrastar').boundingBox();
  const terceiro = await page.locator(
    '[data-coluna-categoria="TENDENCIA"] .cartao-ordenavel >> nth=2',
  ).boundingBox();
  await page.mouse.move(caixaAlca.x + caixaAlca.width / 2, caixaAlca.y + caixaAlca.height / 2);
  await page.mouse.down();
  await page.mouse.move(terceiro.x + 40, terceiro.y + terceiro.height * 0.75, { steps: 12 });
  await page.mouse.up();
  await new Promise((r) => setTimeout(r, 900));

  const depois = await naTela();
  const gravado = await noBanco(massa);
  t(`${l} arrastar muda a ordem na tela`,
    JSON.stringify(depois) !== JSON.stringify(antes),
    `${JSON.stringify(antes)} → ${JSON.stringify(depois)}`);
  t(`${l} e a ordem nova é a que o servidor devolve`,
    JSON.stringify(depois) === JSON.stringify(gravado),
    `tela ${JSON.stringify(depois)} / banco ${JSON.stringify(gravado)}`);
  const numeros = await page.evaluate(() => [...document.querySelectorAll(
    '[data-coluna-categoria="TENDENCIA"] .corpo-coluna .cartao-ordenavel [data-ordem-visivel]',
  )].map((n) => n.textContent.trim()));
  t(`${l} a numeração visível acompanha, sem repintar a tela`,
    numeros.slice(0, 3).join(' ') === '1. 2. 3.', JSON.stringify(numeros.slice(0, 4)));

  // Sem mouse: Ctrl + seta move um degrau, e grava igual.
  await page.locator('[data-coluna-categoria="TENDENCIA"] .cartao-ordenavel >> nth=1')
    .locator('.alca-arrastar').focus();
  await page.keyboard.press('Control+ArrowUp');
  await new Promise((r) => setTimeout(r, 800));
  const porTecla = await naTela();
  t(`${l} Ctrl + seta reordena pelo teclado`,
    JSON.stringify(porTecla) !== JSON.stringify(depois)
    && JSON.stringify(porTecla) === JSON.stringify(await noBanco(massa)),
    `${JSON.stringify(depois)} → ${JSON.stringify(porTecla)}`);

  // A guarda do servidor: a lista só pode trazer item DESTE planejamento. Sem
  // ela, quem edita um plano reordenaria item de outro — `ordem` é escrita, e
  // `exigirEdicaoPlanejamento` autoriza o plano do corpo, não o dono de cada
  // linha. O id inexistente exercita o mesmo caminho da contagem que o id
  // alheio, sem precisar de um segundo planejamento montado só para isto.
  const intruso = await page.evaluate(async (m) => App.api('/api/cenario/reordenar',
    { planejamento_id: m.plan, ids: [...m.ids, 999999999] })
    .then(() => 'passou').catch((e) => e.message), massa);
  t(`${l} id que não é desta análise é recusado`,
    /não é desta análise/.test(String(intruso)), String(intruso));
  const intacta = await noBanco(massa);
  t(`${l} e a recusa não mexe na ordem que estava gravada`,
    JSON.stringify(intacta) === JSON.stringify(porTecla),
    `${JSON.stringify(porTecla)} → ${JSON.stringify(intacta)}`);

  await page.evaluate(async (m) => {
    for (const id of m.ids) {
      await App.api(`/api/cenario/${id}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    }
    App.mostrarSecao('painel');
  }, massa);
}

/**
 * Mover um fator de uma análise para outra (PESTEL ⇄ Porter ⇄ SWOT).
 *
 * Mover um fator LIMPO é trivial; o tema é o fator amarrado, e por isso quase
 * toda esta bateria prova RECUSAS. Cada amarra levanta uma pergunta de processo
 * ainda em aberto (backlog, decisões 13 a 15), e enquanto elas não têm resposta
 * a única saída segura é recusar dizendo o que desfazer primeiro. Um movimento
 * recusado é um aborrecimento; um que apaga a nota da GUT ou invalida um
 * cruzamento em silêncio é dado perdido que ninguém nota a tempo.
 *
 * A prova mais importante é a da CATEGORIA: as listas das três análises não se
 * correspondem, e aceitar a antiga produziria um fator invisível nas duas telas
 * — o defeito que o `salvar()` já corrigiu uma vez, por outro caminho.
 */
async function provasMoverAnalise(page) {
  const l = '[desktop] Mover de análise:';

  const massa = await page.evaluate(async () => {
    const plan = await App.planejamento();
    const ano = Diag.ano();
    const novo = (etapa, categoria, descricao) => App.api('/api/fatores',
      { planejamento_id: plan.id, etapa, categoria, descricao, ano });
    const limpo = await novo('PESTEL', 'LEGAL', 'Fator limpo de prova (mover)');
    const promovido = await novo('PESTEL', 'SOCIAL', 'Fator promovido de prova (mover)');
    const comGut = await novo('SWOT', 'FORCA', 'Fator com GUT de prova (mover)');
    const interno = await novo('SWOT', 'FORCA', 'Fator interno de prova (mover)');
    const externo = await novo('SWOT', 'AMEACA', 'Fator externo de prova (mover)');
    await App.api(`/api/fatores/${promovido.id}/promover`,
      { planejamento_id: plan.id, quadrante: 'OPORTUNIDADE' });
    await App.api(`/api/fatores/${comGut.id}/gut`,
      { planejamento_id: plan.id, gravidade: 5, urgencia: 4, tendencia: 3 });
    const cruz = await App.api('/api/cruzamentos', { planejamento_id: plan.id, ano,
      tipo: 'ATACAR', fator_interno_id: interno.id, fator_externo_id: externo.id,
      rotulo: 'Par de prova (mover)', estrategia: 'Estratégia de prova (mover)' });
    return { plan: plan.id, ano, limpo: limpo.id, promovido: promovido.id,
      comGut: comGut.id, interno: interno.id, externo: externo.id, cruz: cruz.id };
  });

  const mover = (id, etapa, categoria) => page.evaluate(
    (a) => App.api(`/api/fatores/${a.id}/mover`,
      { planejamento_id: a.plan, etapa: a.etapa, categoria: a.categoria })
      .then(() => 'passou').catch((e) => e.message),
    { id, etapa, categoria, plan: massa.plan });

  // O caminho feliz, e a categoria trocada junto com a etapa.
  t(`${l} um fator limpo vai do PESTEL para o Porter`,
    (await mover(massa.limpo, 'PORTER', 'SUBSTITUTOS')) === 'passou');
  const depois = await page.evaluate(async (m) => {
    const lista = await App.api(`/api/fatores?planejamento_id=${m.plan}&etapa=PORTER&ano=${m.ano}`);
    const f = lista.find((x) => x.id == m.limpo) || {};
    return { etapa: f.etapa, categoria: f.categoria, trava: f.mover_trava };
  }, massa);
  t(`${l} ele chega com a etapa E a categoria do destino`,
    depois.etapa === 'PORTER' && depois.categoria === 'SUBSTITUTOS', JSON.stringify(depois));
  t(`${l} e sem trava nenhuma, porque nada o prende`,
    Array.isArray(depois.trava) && depois.trava.length === 0, JSON.stringify(depois.trava));

  // Categoria da etapa ERRADA: é o defeito que produziria o fator invisível.
  t(`${l} categoria de outra análise é recusada`,
    /listas das análises não se correspondem/.test(await mover(massa.limpo, 'SWOT', 'LEGAL')));
  t(`${l} mover para a análise em que já está é recusado`,
    /já está nesta análise/.test(await mover(massa.limpo, 'PORTER', 'RIVALIDADE')));
  t(`${l} e o Porter vai para a SWOT com um quadrante`,
    (await mover(massa.limpo, 'SWOT', 'AMEACA')) === 'passou');

  // As três amarras que recusam, cada uma com a sua frase.
  t(`${l} a ORIGEM de uma promoção é recusada`,
    /Desfaça a promoção/.test(await mover(massa.promovido, 'PORTER', 'RIVALIDADE')));
  const promId = await page.evaluate(async (m) => {
    const swot = await App.api(`/api/fatores?planejamento_id=${m.plan}&etapa=SWOT&ano=${m.ano}`);
    return (swot.find((f) => f.promovido_de_id == m.promovido) || {}).id;
  }, massa);
  t(`${l} e o PROMOVIDO também — a amarra tem dois lados`,
    /Desfaça a promoção/.test(await mover(promId, 'PESTEL', 'SOCIAL')));
  t(`${l} fator com nota na GUT é recusado`,
    /Matriz GUT/.test(await mover(massa.comGut, 'PESTEL', 'SOCIAL')));
  t(`${l} fator citado num cruzamento é recusado`,
    /cruzamento da SWOT/.test(await mover(massa.interno, 'PESTEL', 'SOCIAL')));
  t(`${l} pelos DOIS lados do par, não só o interno`,
    /cruzamento da SWOT/.test(await mover(massa.externo, 'PESTEL', 'SOCIAL')));

  // Fator que já virou ação: a trava é a MESMA da exclusão, não uma segunda.
  const comAcao = await page.evaluate(async (m) => {
    const f = await App.api('/api/fatores', { planejamento_id: m.plan, etapa: 'PESTEL',
      categoria: 'ECONOMICO', descricao: 'Fator com ação de prova (mover)', ano: m.ano });
    await App.api(`/api/fatores/${f.id}/plano-acao`, { planejamento_id: m.plan, marcar: true });
    const prj = await App.api('/api/projetos', { planejamento_id: m.plan, tipo: 'ESTRATEGICO',
      titulo: 'Projeto de prova (mover)', ano: 2027, responsavel: 'QA' });
    await App.api('/api/desdobramentos', {
      planejamento_id: m.plan, projeto_id: prj.id, iniciativa_nova: 'Frente de prova (mover)',
      o_que: 'Ação de prova (mover)', como: 'x', quem: 'QA', prioridade: 'MEDIA',
      status: 'NAO_INICIADO', progresso: 0, recorrencia: 'NENHUMA',
      data_inicio: '2027-01-01', data_fim: '2027-12-31', fator_id: f.id,
    });
    const recusa = await App.api(`/api/fatores/${f.id}/mover`,
      { planejamento_id: m.plan, etapa: 'PORTER', categoria: 'RIVALIDADE' })
      .then(() => 'passou').catch((e) => e.message);
    return { fator: f.id, prj: prj.id, recusa };
  }, massa);
  t(`${l} fator que já virou ação é recusado, dizendo qual ação`,
    /Ação de prova \(mover\)/.test(comAcao.recusa) && /origem da ação/.test(comAcao.recusa),
    comAcao.recusa);

  // A tela obedece: ⇄ desabilitado, sem ação pendurada, com TODOS os motivos.
  await page.evaluate(() => App.mostrarSecao('swot'));
  await esperar(page,
    `!!document.querySelector('#secao-swot [data-card-fator="${massa.comGut}"]')`, 15000);
  const botao = await page.evaluate((m) => {
    const ver = (id) => {
      const b = document.querySelector(
        `#secao-swot [data-card-fator="${id}"] [aria-label^="Mover"]`);
      return b ? { off: b.disabled, semAcao: !b.hasAttribute('data-mover'), motivo: b.title,
        ponteiro: getComputedStyle(b).pointerEvents } : null;
    };
    return { gut: ver(m.comGut), interno: ver(m.interno) };
  }, massa);
  t(`${l} o ⇄ do fator travado fica desabilitado e sem ação pendurada`,
    !!botao.gut && botao.gut.off === true && botao.gut.semAcao === true, JSON.stringify(botao.gut));
  t(`${l} e o motivo alcançável diz o que desfazer`,
    !!botao.gut && /Matriz GUT/.test(botao.gut.motivo) && botao.gut.ponteiro === 'auto',
    JSON.stringify(botao.gut));
  t(`${l} o fator do cruzamento também trava, com a frase dele`,
    !!botao.interno && botao.interno.off === true && /cruzamento/.test(botao.interno.motivo),
    JSON.stringify(botao.interno));

  // O modal pergunta a categoria do DESTINO, um campo por análise: com um campo
  // só, repintado, trocar de destino e voltar perdia a escolha já feita.
  await page.evaluate(() => App.mostrarSecao('pestel'));
  await esperar(page,
    `!!document.querySelector('#secao-pestel [data-mover="${massa.promovido}"], `
    + `#secao-pestel [data-card-fator="${massa.promovido}"]')`, 15000);
  const modal = await page.evaluate(async (m) => {
    const lista = await App.api(`/api/fatores?planejamento_id=${m.plan}&etapa=SWOT&ano=${m.ano}`);
    Diag.modalMoverFator(lista.find((f) => f.id == m.limpo), m.plan);
    await new Promise((r) => setTimeout(r, 300));
    const rotulos = [...document.querySelectorAll('#campo-etapa input')].map(
      (i) => i.closest('label')?.textContent.trim() || i.value);
    return {
      destinos: rotulos,
      camposCategoria: ['PESTEL', 'PORTER', 'SWOT']
        .filter((e) => document.getElementById(`campo-categoria_${e}`)),
      titulo: document.querySelector('.modal.show .modal-title')?.textContent.trim(),
    };
  }, massa);
  t(`${l} a análise em que o fator JÁ está não é oferecida`,
    !modal.destinos.includes('SWOT'), JSON.stringify(modal.destinos));
  // A Análise de Cenário entrou como quarto destino (fatia C-bis). Ela está
  // aqui, e não só na prova própria, porque é o mesmo campo: quem mexer nos
  // destinos tem de ver as duas coisas quebrarem juntas.
  t(`${l} e a Análise de Cenário entra como destino, ao lado das outras`,
    modal.destinos.includes('CENARIO') && modal.destinos.length === 3,
    JSON.stringify(modal.destinos));
  t(`${l} e um campo de categoria por destino, não um repintado`,
    modal.camposCategoria.length === 2 && !modal.camposCategoria.includes('SWOT'),
    JSON.stringify(modal.camposCategoria));

  await page.evaluate(async (m) => {
    window.bootstrap?.Modal.getInstance(document.querySelector('.modal.show'))?.hide();
    await App.api(`/api/projetos/${m.prj}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    await App.api(`/api/cruzamentos/${m.cruz}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    for (const id of [m.limpo, m.promovido, m.comGut, m.interno, m.externo, m.comAcao]) {
      await App.api(`/api/fatores/${id}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    }
    App.mostrarSecao('painel');
  }, { ...massa, prj: comAcao.prj, comAcao: comAcao.fator });
}

/**
 * O `⇄` que ATRAVESSA a tabela: análise → Cenário e de volta.
 *
 * As regras (o que viaja, o que é recusado, as vozes que acompanham) são do
 * servidor e estão na `funcional.sh` §9h. O que só o navegador responde é o
 * que esta prova mede: o formulário troca de pergunta conforme o destino — no
 * Cenário não existe categoria, existe TIPO —, e depois de salvar a pessoa é
 * LEVADA à tela nova.
 *
 * Esse último ponto não é enfeite. O item some da análise de origem, e um
 * cartão que desaparece sem nada dizendo para onde foi é indistinguível de um
 * cartão excluído — no meio de uma reunião, é o tipo de dúvida que para a
 * conversa.
 */
async function provasMoverEntreTabelas(page) {
  const l = '[desktop] Mover entre tabelas:';
  const TEXTO = 'Item que atravessa (prova)';
  const rotulos = () => page.evaluate(() =>
    [...document.querySelectorAll('.modal.show .grupo-botoes label')].map((b) => b.textContent.trim()));
  // Os grupos de escolha do modal são `<label>` sobre um radio escondido, não
  // `<button>`: clicar no texto é o que a pessoa faz, e é o que funciona.
  //
  // A busca é em TODO `label` do modal, não só nos `.grupo-botoes`: o quadrante
  // da SWOT é o campo `quadrantes` (a matriz 2×2), com marcação própria. Preso
  // ao grupo de botões, o clique em "Ameaça" não achava nada e a prova falhava
  // no passo seguinte, longe da causa.
  const escolher = (texto) => page.evaluate((t) => {
    const alvo = [...document.querySelectorAll('.modal.show label')]
      .find((x) => x.textContent.trim() === t || x.textContent.trim().startsWith(t));
    if (alvo) alvo.click();
    return !!alvo;
  }, texto);

  const fator = await page.evaluate(async (texto) => {
    const plan = await App.planejamento();
    const f = await App.api('/api/fatores', { planejamento_id: plan.id, etapa: 'PESTEL',
      categoria: 'SOCIAL', descricao: texto, ano: Diag.ano() });
    return f.id;
  }, TEXTO);
  let final = null;

  try {
    await page.evaluate(() => App.mostrarSecao('pestel'));
    await esperar(page, `!!document.querySelector('#secao-pestel [data-card-fator="${fator}"]')`, 15000);
    await page.click(`#secao-pestel [data-card-fator="${fator}"] [data-mover="${fator}"]`);
    await esperar(page, "!!document.querySelector('.modal.show')", 8000);
    const destinos = await rotulos();
    t(`${l} a Análise de Cenário é um destino do ⇄, como as outras`,
      destinos.includes('Análise de Cenário'), JSON.stringify(destinos));

    await escolher('Análise de Cenário');
    await new Promise((r) => setTimeout(r, 400));
    const pediuTipo = await page.evaluate(() =>
      document.querySelector('.modal.show').textContent.includes('Entra como'));
    t(`${l} escolhido o Cenário, o formulário pede o TIPO e não a categoria`, pediuTipo);
    await escolher('Tendência');
    await page.click('#modal-salvar');

    const levou = await esperar(page,
      "!document.getElementById('secao-cenario').classList.contains('d-none')", 12000);
    t(`${l} salvar LEVA quem moveu até a tela nova`, levou);
    const chegou = await esperar(page,
      `document.getElementById('secao-cenario').textContent.includes(${JSON.stringify(TEXTO)})`, 12000);
    t(`${l} e o item está lá, com o texto inteiro`, chegou);

    const noCenario = await page.evaluate((texto) => {
      const c = [...document.querySelectorAll('#secao-cenario [data-card-fator]')]
        .find((x) => x.textContent.includes(texto));
      return c ? Number(c.dataset.cardFator) : null;
    }, TEXTO);

    await page.click(`#secao-cenario [data-card-fator="${noCenario}"] [data-mover="${noCenario}"]`);
    await esperar(page, "!!document.querySelector('.modal.show')", 8000);
    const volta = await rotulos();
    t(`${l} o ⇄ do Cenário oferece as três análises, e não a si mesmo`,
      ['PESTEL', 'Porter', 'SWOT'].every((e) => volta.includes(e))
      && !volta.includes('Análise de Cenário'), JSON.stringify(volta));
    await escolher('SWOT');
    await new Promise((r) => setTimeout(r, 400));
    await escolher('Ameaça');
    await page.click('#modal-salvar');

    const naSwot = await esperar(page,
      `!document.getElementById('secao-swot').classList.contains('d-none')
       && document.getElementById('secao-swot').textContent.includes(${JSON.stringify(TEXTO)})`, 12000);
    t(`${l} e a volta cai na SWOT, no quadrante escolhido`, naSwot);
    final = await page.evaluate((texto) => {
      const c = [...document.querySelectorAll('#secao-swot [data-card-fator]')]
        .find((x) => x.textContent.includes(texto));
      return c ? Number(c.dataset.cardFator) : null;
    }, TEXTO);
  } finally {
    // Um id só, e não os dois: a travessia CONSUMIU o fator de origem, e pedir
    // a exclusão dele devolveria 404 — que o `vigiar` registra como erro de
    // página e que, sendo deliberado, ensinaria a ignorar erro de verdade.
    // O `fator` original só sobrevive se a prova morreu antes de mover.
    await page.evaluate(async (id) => {
      if (!id) return;
      const plan = await App.planejamento();
      await App.api(`/api/fatores/${id}/excluir`, { planejamento_id: plan.id }).catch(() => {});
      App.mostrarSecao('painel');
    }, final || fator).catch(() => {});
  }
}

/**
 * Matriz de Impacto por Negócio — as DUAS leituras da mesma tabela.
 *
 * A autorização, que é o coração do tema, tem bateria própria em `funcional.sh`
 * (§9e): ela precisa de três sessões diferentes, e repeti-la aqui só encheria o
 * console de 403 deliberados, que o `vigiar` conta como erro de página.
 *
 * O que se mede AQUI é o que só o navegador responde: a grade cabe na tela sem
 * empurrar a página de lado, o cabeçalho e a coluna do fator ficam presos ao
 * rolar, e trocar o contexto de Corporativo para um negócio troca a GRADE pela
 * LISTA — que é a leitura que faz a tela valer para quem não é controladoria.
 */
async function provasImpactoNegocio(page) {
  const l = '[desktop] Impacto por Negócio:';

  // A tela SAIU DO MENU a pedido do cliente (2026-11-03), e continua de pé:
  // a rota, a tabela e o que já foi lançado nela não foram tocados. As duas
  // provas abaixo guardam as duas metades disso — o item fora do menu, e a
  // tela ainda abrindo sem erro.
  //
  // A segunda não é zelo: `mostrarSecao` acendia o item do menu sem conferir
  // se ele existe, e tirar o <li> fazia a navegação estourar com um erro de
  // script — a tela anterior sumia e nada aparecia no lugar.
  const fora = await page.evaluate(() => ({
    noMenu: !!document.querySelector('#nav-secoes [data-secao="impacto"]'),
    naTela: !!document.getElementById('secao-impacto'),
  }));
  t(`${l} o item saiu do menu`, !fora.noMenu && fora.naTela, JSON.stringify(fora));

  const abriu = await page.evaluate(() => {
    try {
      App.mostrarSecao('impacto');
      return { ok: App.secaoAtiva === 'impacto', erro: null };
    } catch (e) {
      return { ok: false, erro: String(e && e.message) };
    }
  });
  t(`${l} e a tela ainda abre, sem item de menu para acender`,
    abriu.ok && !abriu.erro, JSON.stringify(abriu));

  const massa = await page.evaluate(async () => {
    const ciclo = App.contexto.cicloId;
    const ano = Diag.ano();
    const d = await App.api(`/api/impacto?ciclo_id=${ciclo}&ano=${ano}`);
    if (!d.fatores.length || d.negocios.length < 2) return { sem: true };
    const [f1, f2] = d.fatores;
    const [n1, n2] = d.negocios;
    const grava = (fator_id, negocio_id, sinal, texto) =>
      App.api('/api/impacto', { ciclo_id: ciclo, fator_id, negocio_id, sinal, texto });
    await grava(f1.id, n1.id, 'NEGATIVO', 'Aperta a margem de prova');
    await grava(f1.id, n2.id, 'POSITIVO', 'Abre espaço de prova');
    if (f2) await grava(f2.id, n1.id, 'POSITIVO', 'Segunda linha de prova');
    return { ciclo, ano, f1: f1.id, f2: f2?.id ?? null, n1: n1.id, n2: n2.id,
      fatores: d.fatores.length, negocios: d.negocios.length };
  });
  if (massa.sem) {
    ok.push(`${l} pulada — sem SWOT corporativa do ano ou com menos de dois negócios`);
    return;
  }

  await page.evaluate(() => App.mostrarSecao('impacto'));
  // Espera pelo DADO, não pelo nó: `percorrer` já pintou as seções no início da
  // bateria, e um seletor genérico casaria com a pintura de antes da massa.
  await esperar(page,
    "!!(SecaoImpacto.dados && SecaoImpacto.dados.celulas.some("
    + "(c) => (c.texto || '').includes('de prova')))", 15000);

  const grade = await page.evaluate((m) => {
    const t = document.querySelector('#secao-impacto .tabela-impacto');
    if (!t) return null;
    return {
      colunas: t.querySelectorAll('thead th').length,
      linhas: t.querySelectorAll('tbody tr').length,
      glifos: [...t.querySelectorAll('.celula-impacto span[aria-hidden]')].map((s) => s.textContent.trim()),
      // Cada coluna leva o rótulo completo em `title` e uma cópia para leitor de
      // tela: o cabeçalho mostra só o código, que sozinho não identifica nada.
      cabecalhoComRotulo: [...t.querySelectorAll('thead .col-negocio')]
        .every((th) => (th.getAttribute('title') || '').includes(' - ')),
      rolaPagina: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      esperadoColunas: m.negocios + 1,
    };
  }, massa);
  t(`${l} a grade tem uma coluna por negócio, mais a do fator`,
    !!grade && grade.colunas === grade.esperadoColunas, JSON.stringify(grade));
  t(`${l} uma linha por ameaça/oportunidade da SWOT corporativa`,
    !!grade && grade.linhas === massa.fatores, `${grade?.linhas} de ${massa.fatores}`);
  t(`${l} o sinal é FORMA, não só cor — ▲ e ▼ desenhados`,
    !!grade && grade.glifos.includes('▲') && grade.glifos.includes('▼'),
    JSON.stringify(grade?.glifos));
  t(`${l} o cabeçalho leva o nome inteiro do negócio, não só o código`,
    grade?.cabecalhoComRotulo === true);
  t(`${l} e a página não rola de lado`, grade?.rolaPagina === false);

  // O cabeçalho e a coluna do fator presos: numa grade de códigos numéricos,
  // perder o cabeçalho na rolagem torna as células ilegíveis.
  const fixo = await page.evaluate(async () => {
    const caixa = document.querySelector('#secao-impacto .caixa-impacto');
    caixa.scrollTop = caixa.scrollHeight;
    await new Promise((r) => setTimeout(r, 200));
    const cx = caixa.getBoundingClientRect();
    const th = caixa.querySelector('thead .col-negocio');
    const quina = caixa.querySelector('thead .col-fator');
    return {
      rolou: Math.round(caixa.scrollTop),
      thNoTopo: Math.round(th.getBoundingClientRect().top - cx.top),
      quinaNoTopo: Math.round(quina.getBoundingClientRect().top - cx.top),
      colunaPresa: getComputedStyle(caixa.querySelector('tbody .col-fator')).position,
      colapso: getComputedStyle(caixa.querySelector('.tabela-impacto')).borderCollapse,
    };
  });
  t(`${l} a caixa rolou de verdade antes de medir`, fixo.rolou > 100, `${fixo.rolou}`);
  t(`${l} o cabeçalho fica grudado no topo da caixa`,
    fixo.thNoTopo === 0 && fixo.quinaNoTopo === 0, JSON.stringify(fixo));
  t(`${l} a coluna do fator fica presa à esquerda`, fixo.colunaPresa === 'sticky', fixo.colunaPresa);
  t(`${l} bordas separadas, para o grudado ser opaco`, fixo.colapso === 'separate', fixo.colapso);

  // A outra leitura: no contexto de um NEGÓCIO a grade dá lugar à lista.
  const antes = await page.evaluate((m) => {
    const ctx = App.contexto;
    window.__ctxAntes = { ...ctx };
    App.contexto = { ...ctx, corporativo: false, negocioId: m.n1 };
    return true;
  }, massa);
  await page.evaluate(() => App.mostrarSecao('impacto'));
  await esperar(page,
    "!!document.querySelector('#secao-impacto [data-card-impacto], #secao-impacto .alert')", 15000);
  const lista = await page.evaluate(() => {
    const el = document.getElementById('secao-impacto');
    return {
      cards: el.querySelectorAll('[data-card-impacto]').length,
      temGrade: !!el.querySelector('.tabela-impacto'),
      texto: el.textContent.replace(/\s+/g, ' '),
    };
  });
  t(`${l} no contexto de um negócio a grade some e vira lista`,
    lista.temGrade === false && lista.cards > 0, JSON.stringify({ ...lista, texto: undefined }));
  t(`${l} a lista traz só o que impacta ESTE negócio, com a contagem`,
    /\d+ de \d+ fatores do diagnóstico corporativo/.test(lista.texto)
    && lista.texto.includes('Aperta a margem de prova')
    && !lista.texto.includes('Abre espaço de prova'),
    lista.texto.slice(0, 220));

  // A limpeza APAGA a massa e devolve o contexto — nesta ordem, e esperando a
  // repintura terminar. Esta prova é a única que troca `App.contexto`, e o
  // Dossiê, que roda logo depois, o troca dezenas de vezes: devolver o contexto
  // e sair com um `carregar()` ainda no ar deixa uma pintura órfã correndo
  // contra o contexto que a próxima prova já está mudando — exatamente o tipo
  // de corrida que produziu os falsos-negativos de pintura velha nesta bateria.
  await page.evaluate(async (m) => {
    for (const [f, n] of [[m.f1, m.n1], [m.f1, m.n2], [m.f2, m.n1]]) {
      if (f) {
        await App.api('/api/impacto',
          { ciclo_id: m.ciclo, fator_id: f, negocio_id: n, sinal: '' }).catch(() => {});
      }
    }
    App.contexto = window.__ctxAntes;
    delete window.__ctxAntes;
    App.mostrarSecao('painel');
  }, massa);
  await esperar(page, "!document.getElementById('secao-painel').classList.contains('d-none')", 10000);
  await esperar(page, "!!document.querySelector('#secao-painel *')", 10000);
  void antes;
}

/**
 * Duas telas abertas ao mesmo tempo — o "mais de um ADMIN preenchendo junto".
 *
 * É a única prova da bateria que precisa de DUAS sessões de navegador, e não dá
 * para ser de outro jeito: o que se mede é justamente o que a segunda tela faz
 * sozinha quando a primeira grava. Uma sessão só provaria o pulso do servidor,
 * que já tem prova própria em `funcional.sh`.
 *
 * A segunda tela NÃO é tocada depois de aberta: nada de clique, nada de
 * recarregar. Se o texto aparecer nela, apareceu pelo relógio.
 */
async function provasDuasTelas(browser) {
  const l = '[duas telas] Preenchimento simultâneo:';
  const ctxB = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce' });
  const ctxA = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce' });
  const A = await entrar(ctxA, 'A', []);
  const B = await entrar(ctxB, 'B', []);
  const TEXTO = 'Fator escrito pela outra tela (prova)';
  const TEXTO2 = 'Fator escrito com modal aberto (prova)';
  const criados = [];

  try {
    for (const p of [A, B]) {
      await p.evaluate(() => App.mostrarSecao('pestel'));
      await esperar(p, "!!document.querySelector('#secao-pestel .coluna-categoria')", 15000);
    }
    // O relógio é armado depois da pintura, no `recarregarSecaoAtiva`.
    await esperar(B, '!!Vivo.relogio', 8000);
    t(`${l} a segunda tela arma o relógio sozinha ao abrir a seção`, true);

    const antes = await B.evaluate((x) =>
      document.getElementById('secao-pestel').textContent.includes(x), TEXTO);
    t(`${l} e não mostra o que ainda não foi escrito`, antes === false);

    criados.push(await A.evaluate(async (x) => {
      const plan = await App.planejamento();
      const f = await App.api('/api/fatores', { planejamento_id: plan.id, etapa: 'PESTEL',
        categoria: 'ECONOMICO', descricao: x, ano: Diag.ano() });
      return f.id;
    }, TEXTO));

    let refletiu = true;
    const t0 = Date.now();
    await esperar(B,
      `document.getElementById('secao-pestel').textContent.includes(${JSON.stringify(TEXTO)})`,
      15000).catch(() => { refletiu = false; });
    t(`${l} o que uma escreve aparece na outra sem ninguém atualizar`,
      refletiu, refletiu ? `${Date.now() - t0}ms` : 'não apareceu em 15s');

    // A guarda que mais importa: repintar com um formulário aberto jogaria fora
    // o que a pessoa está escrevendo. Vale mais que a atualização em si.
    await B.evaluate(() => Modal.abrir({ titulo: 'Prova da guarda', url: '/api/nada',
      valores: { x: '' }, campos: [{ nome: 'x', rotulo: 'Campo' }] }));
    await esperar(B, "!!document.querySelector('.modal.show')", 5000);
    criados.push(await A.evaluate(async (x) => {
      const plan = await App.planejamento();
      const f = await App.api('/api/fatores', { planejamento_id: plan.id, etapa: 'PESTEL',
        categoria: 'SOCIAL', descricao: x, ano: Diag.ano() });
      return f.id;
    }, TEXTO2));
    // Duas batidas do relógio (4s cada) com folga: se fosse repintar, repintaria.
    await new Promise((r) => setTimeout(r, 9500));
    const comModal = await B.evaluate((x) => ({
      aberto: !!document.querySelector('.modal.show'),
      repintou: document.getElementById('secao-pestel').textContent.includes(x),
    }), TEXTO2);
    t(`${l} com um formulário aberto, NÃO repinta por baixo dele`,
      comModal.aberto === true && comModal.repintou === false, JSON.stringify(comModal));

    // E a atualização não se perde: fechado o formulário, a próxima batida traz.
    await B.evaluate(() => {
      window.bootstrap?.Modal.getInstance(document.querySelector('.modal.show'))?.hide();
    });
    await esperar(B, "!document.querySelector('.modal.show')", 5000);
    let veioDepois = true;
    await esperar(B,
      `document.getElementById('secao-pestel').textContent.includes(${JSON.stringify(TEXTO2)})`,
      15000).catch(() => { veioDepois = false; });
    t(`${l} e o que ficou represado chega assim que o formulário fecha`, veioDepois);

    // Ao sair da seção o relógio se desarma: as seções não são destruídas ao
    // navegar, só ganham `d-none`, e um relógio por tela visitada ficaria batendo.
    await B.evaluate(() => App.mostrarSecao('painel'));
    await esperar(B, "!document.getElementById('secao-painel').classList.contains('d-none')", 10000);
    await new Promise((r) => setTimeout(r, 5000));
    const noPainel = await B.evaluate(() => Vivo.secaoId);
    t(`${l} ao trocar de seção o relógio passa a vigiar a nova`,
      noPainel === 'secao-painel', String(noPainel));
  } finally {
    await A.evaluate(async (ids) => {
      const plan = await App.planejamento();
      for (const i of ids) {
        await App.api(`/api/fatores/${i}/excluir`, { planejamento_id: plan.id }).catch(() => {});
      }
    }, criados).catch(() => {});
    await ctxA.close();
    await ctxB.close();
  }
}

/**
 * A oficina de Cruzamentos inteira: a sala propõe o PAR pelo celular e o
 * condutor aceita.
 *
 * É a única pergunta da sala em que o celular escolhe REGISTROS em vez de só
 * escrever, e por isso a prova percorre o caminho todo em vez de medir pontas:
 * as guardas do servidor estão na `funcional.sh` §9i, e o que só o navegador
 * responde é se o gesto FECHA — 🎤 na coluna, dois seletores no celular,
 * proposta aparecendo sozinha no painel, e o "Usar" abrindo o formulário já
 * com o par e a estratégia da pessoa.
 *
 * Dois contextos, um deles de celular de verdade (390×844): a tela pública é a
 * que a direção usa na mão, e provar o par num viewport de computador mediria
 * uma tela que ninguém vai ver.
 */
/**
 * O 🎤 da ETAPA INTEIRA: o cabeçalho do PESTEL abre a análise toda para a
 * sala, e é o CELULAR que escolhe em qual categoria a resposta entra — lendo,
 * ao escolher, a orientação do ⓘ daquela categoria. Pedido do cliente
 * (2026-09-03).
 *
 * O que a prova guarda, e que quebra em silêncio:
 *  - o catálogo servido (`App.sessao.categorias`, o que o celular desenha)
 *    bate com o do `Diag` (o que a análise desenha) — são duas cópias, e a
 *    divergência é exatamente o defeito que ninguém vê;
 *  - nenhuma categoria vem marcada: com dois lados o padrão é o primeiro, e
 *    o mesmo padrão aqui mandaria a resposta para "Político" sem escolha;
 *  - a orientação aparece AO ESCOLHER, e é o mesmo texto do ⓘ do condutor;
 *  - a voz chega ao condutor na coluna da categoria, e "Usar" abre o fator
 *    já com ela marcada.
 */
async function provasEtapaNaSala(browser) {
  const l = '[oficina] Etapa inteira na sala:';
  const ctxA = await browser.newContext({ viewport: { width: 1500, height: 900 }, reducedMotion: 'reduce' });
  const admin = await entrar(ctxA, 'admin', []);
  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  const aceitar = async (d) => { await d.accept(); };
  admin.on('dialog', aceitar);
  try {
    const dif = await admin.evaluate(() => {
      const s = App.sessao.categorias || {};
      const fora = [];
      for (const etapa of ['PESTEL', 'PORTER']) {
        const doDiag = Diag.CATEGORIAS_ETAPA[etapa] || [];
        doDiag.forEach(([v, r, cor, dica]) => {
          const x = s[etapa]?.[v];
          if (!x || x.rotulo !== r || x.cor !== cor || x.dica !== dica) fora.push(`${etapa}.${v}`);
        });
        if (Object.keys(s[etapa] || {}).length !== doDiag.length) fora.push(`${etapa}.quantidade`);
      }
      Object.keys(Diag.QUADRANTES).forEach((v) => {
        const x = s.SWOT?.[v];
        if (!x || x.cor !== Diag.CORES_QUADRANTE[v] || x.dica !== Diag.DICAS_QUADRANTE[v]) fora.push(`SWOT.${v}`);
      });
      return fora;
    });
    t(`${l} o catálogo servido ao celular bate com o do Diag (rótulo, cor, dica)`,
      dif.length === 0, dif.join(', '));

    await admin.evaluate(() => {
      Diag.anoSelecionado = Number(Diag.cicloAtual().ano_base);
      App.mostrarSecao('pestel');
    });
    const temMic = await esperar(admin,
      "!!document.querySelector('#secao-pestel [data-mic-etapa=\"PESTEL\"] [data-mic]')", 15000);
    t(`${l} o cabeçalho do PESTEL tem o 🎤 da análise inteira`, temMic);
    if (!temMic) return;
    await admin.click('#secao-pestel [data-mic-etapa="PESTEL"] [data-mic]');
    const abriu = await esperar(admin,
      "!!document.querySelector('#secao-pestel [data-mic-etapa=\"PESTEL\"] [data-mic-fechar]')", 15000);
    t(`${l} o 🎤 abre a etapa inteira para a sala, e acende`, abriu);
    if (!abriu) return;
    // Uma grade só, sem coluna por categoria: com seis colunas quase sempre
    // vazias o painel gastava a faixa fixa inteira em "nenhuma sugestão"
    t(`${l} o painel do condutor abre com uma grade só, sem coluna por categoria`,
      await admin.evaluate(() =>
        !document.querySelector('#secao-pestel .painel-quiz-vivo [data-quiz-categoria]')
        && !!document.querySelector('#secao-pestel .painel-quiz-vivo .coluna-quiz')));

    const sala = await admin.evaluate(async () => {
      const plan = await App.planejamento();
      const q = await App.api(`/api/quiz?planejamento_id=${plan.id}`);
      return { pin: q.sessao?.pin };
    });
    const cel = await ctxM.newPage();
    await cel.goto(`${BASE}/entrar/${sala.pin}`);
    await esperar(cel, "!!document.querySelector('#campo-nome')", 15000);
    await cel.fill('#campo-nome', 'Cooperado no celular');
    await cel.click('#btn-entrar');
    const cartoes = await esperar(cel,
      "document.querySelectorAll('.grade-categorias .quadrante-opcao').length === 6", 15000);
    t(`${l} o celular mostra as seis categorias em cartões`, cartoes);
    if (!cartoes) return;
    const antes = await cel.evaluate(() => ({
      marcado: !!document.querySelector('input[name="tipo-resposta"]:checked'),
      aviso: document.querySelector('[data-orientacao-lado]')?.textContent.trim() || '',
      rola: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      // O bloco do topo (enunciado, "Análise", "Como responder") saiu desta
      // pergunta a pedido do cliente: os quadrantes SÃO a pergunta, e o bloco
      // os empurrava para baixo da dobra.
      topo: !!document.querySelector('.contexto-pergunta'),
      cartoesAcima: (document.querySelector('.grade-categorias')?.getBoundingClientRect().top || 9999)
        < window.innerHeight / 2,
    }));
    t(`${l} nenhuma categoria vem marcada — a escolha é da pessoa`, !antes.marcado);
    t(`${l} sem o bloco do topo: os quadrantes vêm logo abaixo do PIN`, !antes.topo && antes.cartoesAcima,
      JSON.stringify({ topo: antes.topo, cartoesAcima: antes.cartoesAcima }));
    t(`${l} sem escolha, a tela pede para tocar numa categoria`,
      /Toque numa categoria/.test(antes.aviso), antes.aviso);
    t(`${l} os cartões não fazem a tela rolar na horizontal`, antes.rola === false);

    await cel.fill('#campo-ideia', 'Automacao das granjas com sensores');
    await cel.click('#btn-enviar');
    await new Promise((r) => setTimeout(r, 500));
    t(`${l} enviar sem categoria avisa antes de ir à rede`, /Escolha a categoria/.test(
      await cel.evaluate(() => document.getElementById('aviso-envio')?.textContent || '')));

    // Tecnológico é o quarto cartão (a ordem é a do catálogo)
    await cel.click('label[for="tipo-lado-3"]');
    const esperado = await admin.evaluate(() => App.sessao.orientacoes.TECNOLOGICO);
    const mostrou = await esperar(cel,
      "!!document.querySelector('[data-orientacao-lado=\"TECNOLOGICO\"]')", 8000);
    const texto = await cel.evaluate(() =>
      document.querySelector('[data-orientacao-lado="TECNOLOGICO"]')?.textContent || '');
    t(`${l} ao escolher, a orientação do ⓘ da categoria aparece — a mesma do condutor`,
      mostrou && texto.includes(esperado), texto.slice(0, 80));
    t(`${l} o rascunho sobrevive à escolha`,
      (await cel.evaluate(() => document.getElementById('campo-ideia')?.value)) === 'Automacao das granjas com sensores');
    await cel.click('#btn-enviar');
    t(`${l} a resposta com categoria é enviada`, await esperar(cel,
      "/enviada/.test(document.getElementById('aviso-envio')?.textContent || '')", 10000));
    t(`${l} e volta na lista da pessoa com o selo da categoria`, await esperar(cel,
      "[...document.querySelectorAll('.ideia-minha .badge')].some((b) => b.textContent.trim() === 'Tecnológico')", 10000));

    const chegou = await esperar(admin,
      "[...document.querySelectorAll('#secao-pestel .painel-quiz-vivo .ficha-sugestao .selo-categoria-voz')]"
      + ".some((s) => s.textContent.trim() === 'Tecnológico')", 15000);
    t(`${l} a voz chega ao condutor na grade, com a etiqueta do quadrante escolhido`, chegou);
    if (chegou) {
      await admin.click('#secao-pestel .painel-quiz-vivo .ficha-sugestao:has(.selo-categoria-voz) [data-usar-sugestao]');
      // O grupo de cartões tem o id do campo (`campo-categoria`); os rádios
      // dentro dele levam esse id como `name`, não o nome do campo.
      const modal = await esperar(admin, "!!document.querySelector('#modal-form.show #campo-categoria')", 10000);
      await new Promise((r) => setTimeout(r, 300));
      const marcada = modal ? await admin.evaluate(() => Modal.coletar()?.categoria) : null;
      t(`${l} "Usar" abre o fator já com a categoria da voz marcada`,
        modal && marcada === 'TECNOLOGICO', String(marcada));
      await fecharModal(admin);
    }
    await admin.click('#secao-pestel [data-mic-etapa="PESTEL"] [data-mic-fechar]');
    t(`${l} o 🎤 aceso fecha a pergunta`, await esperar(admin,
      "!document.querySelector('#secao-pestel [data-mic-etapa=\"PESTEL\"] [data-mic-fechar]')", 15000));
  } finally {
    admin.off('dialog', aceitar);
    // Sala sempre encerrada ao sair (ver provasPainelSalaFixo)
    await admin.evaluate(async () => {
      const plan = await App.planejamento();
      await App.api('/api/quiz/encerrar', { planejamento_id: plan.id }).catch(() => {});
    }).catch(() => {});
    await ctxM.close();
    await ctxA.close();
  }
}

/**
 * O QUESTIONÁRIO PRÉVIO da tempestade (pedido do cliente, 2026-09-03): a
 * rodada nasce com perguntas em ordem; o celular as percorre uma a uma, no
 * próprio ritmo, antes do encontro.
 *
 * O que a prova guarda, e que quebra em silêncio:
 *  - atingido o teto numa pergunta, o celular passa SOZINHO à próxima, e diz
 *    por quê — sem o aviso a troca de tela parece erro;
 *  - "Pular" passa sem responder, e o resumo conta o que faltou;
 *  - recarregar retoma de onde parou (a posição vive por PIN);
 *  - as fichas numeradas abrem qualquer pergunta;
 *  - na Coleta, cada ideia leva a etiqueta da pergunta e o filtro deixa uma
 *    pergunta por vez na nuvem.
 */
async function provasQuestionarioTempestade(browser) {
  const l = '[oficina] Questionário prévio:';
  const ctxA = await browser.newContext({ viewport: { width: 1500, height: 900 }, reducedMotion: 'reduce' });
  const admin = await entrar(ctxA, 'admin', []);
  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  let rodada = null;
  try {
    rodada = await admin.evaluate(async () => {
      const plan = await App.planejamento();
      return App.api('/api/rodadas', {
        planejamento_id: plan.id, ano: Diag.ano(), tema: 'Preparação do encontro (prova)',
        max_ideias: 2, max_votos: 2, confirmar_encerrar: true,
        perguntas: 'O que trava o crescimento?\nQue oportunidade estamos perdendo?\nOnde perdemos dinheiro?',
      });
    });
    t(`${l} abre a tempestade com três perguntas`, Number(rodada?.perguntas) === 3, JSON.stringify(rodada));
    if (!rodada?.pin) return;

    const cel = await ctxM.newPage();
    await cel.goto(`${BASE}/entrar/${rodada.pin}`);
    await esperar(cel, "!!document.querySelector('#campo-nome')", 15000);
    await cel.fill('#campo-nome', 'Cooperado que responde antes');
    await cel.click('#btn-entrar');
    const texto = () => cel.evaluate(() => document.body.textContent);
    t(`${l} o celular abre na pergunta 1 de 3, com as fichas numeradas`, await esperar(cel,
      "document.querySelectorAll('.chip-pergunta').length === 3 && /Pergunta 1 de 3/.test(document.body.textContent)", 15000));

    await cel.fill('#campo-ideia', 'Falta de sucessores nas propriedades');
    await cel.click('#btn-enviar');
    await esperar(cel, "document.querySelectorAll('.ideia-minha').length === 1", 10000);
    await cel.fill('#campo-ideia', 'Credito caro para o cooperado');
    await cel.click('#btn-enviar');
    t(`${l} atingido o teto de 2, o celular passa sozinho à pergunta 2`,
      await esperar(cel, "/Pergunta 2 de 3/.test(document.body.textContent)", 10000));
    t(`${l} e diz por quê`, /enviou as 2 ideias/.test(await texto()));

    await cel.click('.navegacao-perguntas .btn-verde');
    t(`${l} "Pular esta" leva à pergunta 3 sem responder`,
      await esperar(cel, "/Pergunta 3 de 3/.test(document.body.textContent)", 8000));
    await cel.fill('#campo-ideia', 'Perda de estoque no supermercado');
    await cel.click('#btn-enviar');
    await esperar(cel, "document.querySelectorAll('.ideia-minha').length === 1", 10000);
    await cel.click('.navegacao-perguntas .btn-verde');
    const resumo = await esperar(cel, "/Questionário concluído/.test(document.body.textContent)", 8000);
    t(`${l} "Concluir" mostra o resumo: 2 de 3 respondidas`, resumo && /2 de 3/.test(await texto()));
    // As ★ já no resumo, sem o condutor fechar a sala (pedido de 2026-09-04)
    t(`${l} o resumo traz as respostas com ★ para eleger as de maior impacto`, await esperar(cel,
      "document.querySelectorAll('.resumo-pergunta .ideia-votavel').length === 3"
      + " && /até 2 por pergunta/.test(document.body.textContent)", 8000));
    await cel.click('.resumo-pergunta .ideia-votavel');
    t(`${l} a estrela marca a resposta e desconta da pergunta`, await esperar(cel,
      "document.querySelectorAll('.resumo-pergunta .ideia-votavel.votada').length === 1"
      + " && /Resta 1 estrela nesta pergunta/.test(document.body.textContent)", 8000));

    await cel.reload();
    t(`${l} recarregar retoma de onde parou`,
      await esperar(cel, "/Questionário concluído/.test(document.body.textContent)", 15000));
    await cel.click('.chip-pergunta[data-ir-pergunta="1"]');
    t(`${l} a ficha 2 abre a pergunta 2, ainda por responder`, await esperar(cel,
      "/Pergunta 2 de 3/.test(document.body.textContent) && !!document.getElementById('campo-ideia')", 8000));

    await admin.evaluate(() => { SecaoColeta.filtroPergunta = null; App.mostrarSecao('coleta'); });
    t(`${l} na Coleta, cada ideia leva a etiqueta da pergunta`, await esperar(admin,
      "document.querySelectorAll('#secao-coleta .selo-pergunta').length >= 3", 15000));
    t(`${l} e o painel da rodada tem o filtro por pergunta`, await admin.evaluate(() =>
      document.querySelectorAll('#secao-coleta [data-filtro-pergunta] .cp-opcao').length === 4));
    // A fila em BLOCOS por pergunta (pedido de 2026-09-04): três blocos na
    // ordem, o enunciado em cima, e o da pergunta 2 avisando que está vazio.
    // (Ideia sem pergunta de outras provas cai num bloco extra, sem selo.)
    t(`${l} a fila vem em três blocos, a pergunta em cima das respostas`, await admin.evaluate(() => {
      const b = [...document.querySelectorAll('#secao-coleta .bloco-pergunta')]
        .filter((x) => x.querySelector('.titulo-bloco-pergunta .selo-pergunta'));
      const t = b.map((x) => x.querySelector('.tbp-enunciado').textContent);
      return b.length === 3 && /trava o crescimento/.test(t[0]) && /Onde perdemos/.test(t[2])
        && b[0].querySelectorAll('.ficha-nuvem').length === 2
        && /Nenhuma resposta ainda/.test(b[1].textContent);
    }));
    // DE QUEM é cada resposta, na própria ficha (pedido do cliente,
    // 2026-09-05). O nome existia só no `title`, e `title` é dica de mouse:
    // no celular — que é onde esta fila é lida, com a sala em volta — ele não
    // existe, e quem conduzia tinha de tocar em cada resposta para descobrir
    // o autor na bancada.
    t(`${l} cada resposta da fila diz de quem é`, await admin.evaluate(() => {
      const b = [...document.querySelectorAll('#secao-coleta .bloco-pergunta')]
        .filter((x) => x.querySelector('.titulo-bloco-pergunta .selo-pergunta'));
      const fichas = [...b[0].querySelectorAll('.ficha-nuvem')];
      return fichas.length === 2 && fichas.every((f) =>
        /Cooperado que responde antes/.test(f.querySelector('.fn-autor')?.textContent || ''));
    }));
    // A caixa do filtro é própria: abre a lista com as perguntas inteiras e,
    // escolhida uma, mostra o enunciado todo (o <select> cortava numa linha)
    await admin.click('#secao-coleta [data-combo-alternar]');
    t(`${l} a caixa do filtro abre a lista com as perguntas inteiras`, await esperar(admin,
      "!document.querySelector('#secao-coleta .cp-lista').hidden"
      + " && /Que oportunidade estamos perdendo\\?/.test(document.querySelector('#secao-coleta .cp-lista').textContent)", 5000));
    await admin.click('#secao-coleta .cp-opcao >> nth=3');
    t(`${l} escolhida, a caixa mostra a pergunta inteira`, await esperar(admin,
      "/Onde perdemos dinheiro\\?/.test(document.querySelector('#secao-coleta .cp-atual')?.textContent || '')"
      + " && document.querySelector('#secao-coleta .cp-lista')?.hidden === true", 15000));
    t(`${l} o filtro deixa na nuvem só as ideias da pergunta escolhida`, await esperar(admin,
      "document.querySelectorAll('#secao-coleta .nuvem:not(#nuvem-depois) .ficha-nuvem, "
      + "#secao-coleta .nuvem:not(#nuvem-depois) .grupo-caixa').length === 1"
      + " && document.querySelectorAll('#secao-coleta .bloco-pergunta .titulo-bloco-pergunta .selo-pergunta').length === 1", 15000));

    // Tocar na ficha abre a bancada com a PERGUNTA antes da ideia — e a matriz
    // não repete o texto em foco num card "Classificando" (pedido de 2026-09-04)
    await admin.click('#secao-coleta .nuvem:not(#nuvem-depois) .ficha-nuvem');
    t(`${l} a bancada abre pela pergunta que a ideia respondeu`, await esperar(admin,
      "/Onde perdemos dinheiro/.test(document.querySelector('#secao-coleta .bancada-pergunta')?.textContent || '')"
      + " && /Perda de estoque/.test(document.querySelector('#texto-bancada')?.value || '')", 10000));
    t(`${l} e a matriz não repete a ideia em foco`, await admin.evaluate(() =>
      !document.querySelector('#secao-coleta .cartao-foco')
      && !/Classificando/.test(document.querySelector('#secao-coleta .painel-prio')?.textContent || '')));
    // O campo da bancada acompanha o texto (pedido de 2026-09-18): com
    // `rows="3"` fixo, a resposta mais longa ficava com o fim escondido atrás
    // da rolagem justamente na tela onde se LÊ a ideia inteira. Prova os dois
    // caminhos: o texto que JÁ VEM no campo (o desenho chama
    // `ligarCampoBancada`) e o que cresce enquanto se digita.
    t(`${l} o campo da bancada cresce até o texto inteiro caber`, await admin.evaluate(() => {
      const c = document.getElementById('texto-bancada');
      if (!c) return false;
      const antes = c.clientHeight;
      const longo = 'Quando oportunizamos as propriedades rurais a inclusao no mercado, com '
        + 'eficiencia e maior rentabilidade; investimento em educacao e programas de '
        + 'capacitacao com enfase na familia cooperada, com acompanhamento tecnico.';
      c.value = longo;
      // O caminho do DESENHO: é isto que roda quando a bancada é repintada
      SecaoColeta.ligarCampoBancada(document.getElementById('secao-coleta'));
      const cresceu = c.clientHeight > antes;
      // Sem rolagem por dentro: o texto inteiro à vista, que é o pedido
      const semRolagem = c.scrollHeight <= c.clientHeight + 2;
      // ...e o que se digita depois continua cabendo
      c.value = `${longo} ${longo}`;
      c.dispatchEvent(new Event('input', { bubbles: true }));
      const digitando = c.scrollHeight <= c.clientHeight + 2;
      // Devolve o campo ao texto original: com valor alterado o polling para
      // de repintar a seção (ver `ligarRelogio`), e as provas seguintes
      // ficariam olhando uma tela congelada por esta.
      c.value = c.defaultValue;
      c.dispatchEvent(new Event('input', { bubbles: true }));
      return cresceu && semRolagem && digitando;
    }));

    // Excluir pergunta pela Sala (pedido de 2026-09-04): a sem resposta sai
    // com o confirm; a respondida abre o MODAL com o destino das respostas.
    // O celular, parado na pergunta 2 (a que vai sair), precisa continuar de
    // pé — e dizer o que aconteceu.
    await admin.evaluate(() => { SecaoColeta.filtroPergunta = null; App.mostrarSecao('sala'); });
    t(`${l} a Sala lista as três perguntas, cada uma com o ×`, await esperar(admin,
      "document.querySelectorAll('#secao-sala [data-excluir-pergunta]').length === 3", 15000));

    // Corrigir o texto pelo ✎ (pedido de 2026-09-05). A pergunta 1 JÁ tem
    // respostas: o modal avisa quantas e elas FICAM — editar é corrigir a
    // redação, não trocar a pergunta por outra. O aviso é o que separa este
    // gesto do ×, e por isso a prova confere o texto dele, não só o campo.
    t(`${l} cada pergunta tem também o ✎ de corrigir`, await admin.evaluate(() =>
      document.querySelectorAll('#secao-sala [data-editar-pergunta]').length === 3));
    await admin.click('#secao-sala [data-editar-pergunta] >> nth=0');
    t(`${l} o ✎ da respondida avisa que as respostas ficam`, await esperar(admin,
      "document.getElementById('modal-form').classList.contains('show')"
      + " && /já recebeu 2 resposta\\(s\\)/.test(document.getElementById('modal-form').textContent)"
      + " && /continuam nesta pergunta/.test(document.getElementById('modal-form').textContent)"
      + " && /O que trava o crescimento\\?/.test(document.querySelector('#campo-enunciado')?.value || '')", 8000));
    await admin.fill('#campo-enunciado', 'O que trava o crescimento da cooperativa?');
    await admin.click('#modal-salvar');
    t(`${l} salvo, a lista mostra o texto novo e a pergunta segue com as respostas`, await esperar(admin,
      "!document.getElementById('modal-form').classList.contains('show')"
      + " && /crescimento da cooperativa\\?/.test(document.querySelector('#secao-sala .lista-perguntas-sala').textContent)"
      + " && /2 ideia\\(s\\)/.test(document.querySelector('#secao-sala .lista-perguntas-sala li').textContent)", 15000));

    const aceitar = async (d) => { await d.accept(); };
    admin.on('dialog', aceitar);
    try {
      await admin.click('#secao-sala [data-excluir-pergunta] >> nth=1');
      t(`${l} a pergunta sem resposta sai com a confirmação, e a lista fica com duas`, await esperar(admin,
        "document.querySelectorAll('#secao-sala [data-excluir-pergunta]').length === 2"
        + " && !/Que oportunidade/.test(document.querySelector('#secao-sala .lista-perguntas-sala')?.textContent || '')", 15000));
    } finally {
      admin.off('dialog', aceitar);
    }
    t(`${l} o celular, que estava na pergunta 2, segue para a próxima e diz por quê`, await esperar(cel,
      "/Pergunta 2 de 2/.test(document.body.textContent) && /Onde perdemos dinheiro/.test(document.body.textContent)"
      + " && /tirou do questionário/.test(document.body.textContent)", 15000));
    await admin.click('#secao-sala [data-excluir-pergunta] >> nth=0');
    t(`${l} a respondida abre o modal com as duas saídas, "manter" marcada`, await esperar(admin,
      "document.getElementById('modal-form').classList.contains('show')"
      + " && document.querySelectorAll('#modal-form input[name=\"campo-ideias\"]').length === 2"
      + " && document.querySelector('#modal-form input[name=\"campo-ideias\"]:checked')?.value === 'manter'", 8000));
    await admin.click('#modal-form label[for="campo-ideias-apagar"]');
    await admin.click('#modal-salvar');
    t(`${l} "apagar" tira a pergunta e as duas respostas dela`, await esperar(admin,
      "document.querySelectorAll('#secao-sala [data-excluir-pergunta]').length === 1"
      + " && !document.getElementById('modal-form').classList.contains('show')", 15000));
    // Só as DESTA rodada: a bateria não apaga as rodadas que cria, e uma
    // execução anterior deixou as mesmas frases numa rodada encerrada
    t(`${l} as respostas apagadas sumiram da Coleta`, await admin.evaluate(async (rid) => {
      const plan = await App.planejamento();
      const itens = await App.api(`/api/coleta?planejamento_id=${plan.id}&ano=${Diag.ano()}`);
      return !itens.some((i) => Number(i.rodada_id) === rid
        && /sucessores nas propriedades|Credito caro/.test(i.texto));
    }, rodada.id));
  } finally {
    await admin.evaluate(async (id) => {
      SecaoColeta.filtroPergunta = null;
      SecaoColeta.selecionado = null;
      if (!id) return;
      const plan = await App.planejamento();
      await App.api(`/api/rodadas/${id}/encerrar`, { planejamento_id: plan.id }).catch(() => {});
    }, rodada?.id || 0);
    await ctxM.close();
    await ctxA.close();
  }
}

async function provasCruzamentoNaSala(browser) {
  const l = '[oficina] Cruzamentos na sala:';
  const ctxA = await browser.newContext({ viewport: { width: 1500, height: 900 }, reducedMotion: 'reduce' });
  const admin = await entrar(ctxA, 'admin', []);
  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  let massa = null;

  try {
    massa = await admin.evaluate(async () => {
      const plan = await App.planejamento();
      const ano = Diag.ano();
      const novo = (categoria, descricao) => App.api('/api/fatores',
        { planejamento_id: plan.id, etapa: 'SWOT', categoria, descricao, ano });
      const f = await novo('FORCA', 'Forca da oficina (prova)');
      const o = await novo('OPORTUNIDADE', 'Oportunidade da oficina (prova)');
      return { plan: plan.id, ano, f: f.id, o: o.id };
    });

    await admin.evaluate(() => App.mostrarSecao('cruzamentos'));
    await esperar(admin,
      "!!document.querySelector('#secao-cruzamentos [data-coluna-categoria=\"ATACAR\"]')", 15000);
    t(`${l} cada bloco tem o 🎤, como as outras análises`, await admin.evaluate(() =>
      !!document.querySelector('#secao-cruzamentos [data-coluna-categoria="ATACAR"] [data-mic]')));

    // O 🎤 pode pedir confirmação (a sala já estar em outro rito): aceitar é o
    // gesto do condutor, e sem tratar o diálogo o clique fica pendurado.
    admin.once('dialog', async (d) => { await d.accept(); });
    await admin.click('#secao-cruzamentos [data-coluna-categoria="ATACAR"] [data-mic]');
    t(`${l} o 🎤 abre a pergunta do bloco para a sala`, await esperar(admin,
      "!!document.querySelector('#secao-cruzamentos [data-mic-fechar]')", 15000));

    const sala = await admin.evaluate(async (m) => {
      const q = await App.api(`/api/quiz?planejamento_id=${m.plan}`);
      return { pin: q.sessao?.pin, perg: q.pergunta?.id };
    }, massa);

    const cel = await ctxM.newPage();
    await cel.goto(`${BASE}/entrar/${sala.pin}`);
    await esperar(cel, "!!document.querySelector('#campo-nome')", 15000);
    await cel.fill('#campo-nome', 'Diretoria no celular');
    await cel.click('#btn-entrar');
    const viuPar = await esperar(cel, "!!document.getElementById('par-interno')", 15000);
    const rotulos = await cel.evaluate(() => ({
      i: document.querySelector('label[for="par-interno"]')?.textContent.trim(),
      e: document.querySelector('label[for="par-externo"]')?.textContent.trim(),
      campo: document.querySelector('label[for="campo-ideia"]')?.textContent.trim(),
      rola: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));
    t(`${l} o celular mostra os dois lados do bloco para escolher`,
      viuPar && rotulos.i === 'Forças' && rotulos.e === 'Oportunidades', JSON.stringify(rotulos));
    t(`${l} e o campo de texto pede a estratégia, não uma sugestão solta`,
      rotulos.campo === 'O que fazer com este encontro', JSON.stringify(rotulos.campo));
    t(`${l} a tela do par não rola na horizontal no celular`, rotulos.rola === false);

    // Sem o par, a tela barra ANTES da rede: o servidor recusaria igual, mas a
    // ida e volta com a frase escrita perdida é o que se evita aqui.
    await cel.fill('#campo-ideia', 'Sem par nenhum');
    await cel.click('#btn-enviar');
    await new Promise((r) => setTimeout(r, 600));
    t(`${l} sem escolher o par, a tela avisa antes de ir à rede`,
      /Escolha um item de cada lado/.test(
        await cel.evaluate(() => document.getElementById('aviso-envio')?.textContent || '')));

    await cel.selectOption('#par-interno', String(massa.f));
    await cel.selectOption('#par-externo', String(massa.o));
    // Uma batida do polling (4s) com folga: escolher dois fatores numa lista
    // custa mais que digitar, e perder isso a cada batida inutilizaria a tela.
    await new Promise((r) => setTimeout(r, 5200));
    const sobreviveu = await cel.evaluate(() => ({
      i: document.getElementById('par-interno')?.value,
      e: document.getElementById('par-externo')?.value,
    }));
    t(`${l} o par escolhido sobrevive à batida do polling`,
      String(sobreviveu.i) === String(massa.f) && String(sobreviveu.e) === String(massa.o),
      JSON.stringify(sobreviveu));

    await cel.fill('#campo-ideia', 'Usar a forca para abrir o canal novo ja em H1');
    await cel.click('#btn-enviar');
    await esperar(cel,
      "/enviada/i.test(document.getElementById('aviso-envio')?.textContent || '')", 10000);
    const limpou = await cel.evaluate(() => ({
      i: document.getElementById('par-interno')?.value,
      e: document.getElementById('par-externo')?.value,
    }));
    t(`${l} enviada a proposta, os seletores voltam ao vazio`,
      !limpou.i && !limpou.e, JSON.stringify(limpou));

    // O painel do condutor anda SOZINHO: é o relógio de 4s da sala.
    t(`${l} a proposta aparece no painel do condutor sem ninguém atualizar`,
      await esperar(admin,
        "!!document.querySelector('#secao-cruzamentos .ficha-sugestao .par-voz')", 15000));
    const ficha = await admin.evaluate(() => {
      const f = document.querySelector('#secao-cruzamentos .ficha-sugestao');
      return f ? [...f.querySelectorAll('.par-voz-lado')].map((x) => x.textContent.trim()) : null;
    });
    t(`${l} e a ficha mostra o PAR proposto, que é o que se lê para decidir`,
      ficha?.[0] === 'Forca da oficina (prova)'
      && ficha?.[1] === 'Oportunidade da oficina (prova)', JSON.stringify(ficha));

    await admin.click('#secao-cruzamentos [data-usar-sugestao]');
    await esperar(admin, "!!document.querySelector('.modal.show')", 8000);
    const form = await admin.evaluate(() => ({
      titulo: document.querySelector('.modal.show .modal-title')?.textContent.trim(),
      // Os campos do modal são `#campo-<nome>`: `[name=...]` não existe neste
      // formulário, e o seletor errado falha longe da causa.
      estrategia: document.getElementById('campo-estrategia')?.value,
      marcados: [...document.querySelectorAll('.modal.show input:checked')].map((i) => i.value),
    }));
    t(`${l} o "Usar" abre o formulário como proposta da sala`,
      /Aceitar cruzamento da sala/.test(form.titulo || ''), JSON.stringify(form.titulo));
    t(`${l} com o par JÁ escolhido pela pessoa que respondeu`,
      form.marcados.includes(String(massa.f)) && form.marcados.includes(String(massa.o)),
      JSON.stringify(form.marcados));
    t(`${l} e a estratégia dela como rascunho, para o condutor redigir`,
      form.estrategia === 'Usar a forca para abrir o canal novo ja em H1',
      JSON.stringify(form.estrategia));

    await admin.fill('#campo-rotulo', 'Par da oficina (prova)');
    await admin.click('#modal-salvar');
    t(`${l} salvar cria o cruzamento na coluna do bloco`, await esperar(admin,
      "document.getElementById('secao-cruzamentos').textContent.includes('Par da oficina (prova)')",
      12000));
    const depois = await admin.evaluate(() => {
      const card = [...document.querySelectorAll('#secao-cruzamentos [data-card-cruzamento]')]
        .find((c) => c.textContent.includes('Par da oficina (prova)'));
      return {
        selo: card ? card.textContent.includes('🎤') : null,
        fichas: document.querySelectorAll('#secao-cruzamentos .ficha-sugestao').length,
      };
    });
    t(`${l} o cartão registra a voz da sala que o sustenta`, depois.selo === true);
    t(`${l} e a voz sai do painel, porque virou registro`, depois.fichas === 0,
      `${depois.fichas} ficha(s)`);
  } finally {
    if (massa) {
      await admin.evaluate(async (m) => {
        const cs = await App.api(`/api/cruzamentos?planejamento_id=${m.plan}&ano=${m.ano}`)
          .catch(() => []);
        for (const c of cs.filter((x) => x.rotulo === 'Par da oficina (prova)')) {
          await App.api(`/api/cruzamentos/${c.id}/excluir`, { planejamento_id: m.plan }).catch(() => {});
        }
        await App.api('/api/quiz/encerrar', { planejamento_id: m.plan }).catch(() => {});
        for (const id of [m.f, m.o]) {
          await App.api(`/api/fatores/${id}/excluir`, { planejamento_id: m.plan }).catch(() => {});
        }
        App.mostrarSecao('painel');
      }, massa).catch(() => {});
    }
    await ctxA.close();
    await ctxM.close();
  }
}

/**
 * O cadeado de edição, a duas sessões e com DOIS usuários.
 *
 * Dois usuários é o ponto: com a mesma conta nos dois navegadores todo cadeado
 * é "meu", todas as guardas passam e a prova ficaria verde medindo nada. Por
 * isso ela cria um segundo admin pela própria rota e o apaga no fim.
 *
 * O que se mede aqui é o que só existe no navegador — o contador dentro do
 * formulário, o "+1 minuto" e o nome de quem edita aparecendo sozinho no
 * cartão do outro. A regra propriamente dita (quem grava e quem é recusado) é
 * do servidor, e está provada na `funcional.sh`, seção 9g.
 */
async function provasCadeado(browser) {
  const l = '[cadeado] Edição de um por vez:';
  const ctxA = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce' });
  const ctxB = await browser.newContext({ viewport: { width: 1400, height: 800 }, reducedMotion: 'reduce' });
  const A = await entrar(ctxA, 'A', []);
  const EMAIL_B = 'bruna.cadeado@teste.local';
  let fator = null, segundo = null;

  try {
    segundo = await A.evaluate((email) => App.api('/api/usuarios', {
      nome: 'Bruna do Cadeado', email, senha: 'trocar123', perfil: 'ADMIN', negocios: [],
    }).then((r) => r.id).catch(() => null), EMAIL_B);
    if (!segundo) { t(`${l} cria o segundo admin da prova`, false); return; }

    const B = await ctxB.newPage();
    await B.goto(`${BASE}/login`);
    await B.fill('#email', EMAIL_B);
    await B.fill('#senha', 'trocar123');
    await B.click('#form-login button[type=submit]');
    await esperar(B, "typeof App !== 'undefined' && !!App.sessao && !!App.secaoAtiva", 20000);
    await B.evaluate(() => {
      App.contexto.cicloId = 1; App.contexto.negocioId = null; App.contexto.corporativo = true;
    });

    fator = await A.evaluate(async () => {
      const plan = await App.planejamento();
      const f = await App.api('/api/fatores', { planejamento_id: plan.id, etapa: 'SWOT',
        categoria: 'FORCA', descricao: 'Fator do cadeado (prova)', ano: Diag.ano() });
      return f.id;
    });
    for (const p of [A, B]) {
      await p.evaluate(() => App.mostrarSecao('swot'));
      await esperar(p, `!!document.querySelector('#secao-swot [data-card-fator="${fator}"]')`, 15000);
    }

    // 1. Quem abre primeiro vê quanto tempo tem.
    await A.click(`#secao-swot [data-card-fator="${fator}"] [data-editar="${fator}"]`);
    const abriu = await esperar(A, "!!document.querySelector('.modal.show')"
      + " && !document.getElementById('modal-cadeado').classList.contains('d-none')", 8000);
    const tempo = await A.evaluate(() => document.querySelector('.tempo-cadeado')?.textContent || '');
    t(`${l} quem abre o item vê o contador do tempo que tem`,
      abriu && /^0[45]:\d\d$/.test(tempo), tempo || 'sem contador');

    // 2. O segundo NEM ABRE o formulário — e o aviso diz de quem é o item.
    //    Recusar só no salvar seria pior que não recusar: a pessoa escreveria
    //    o parágrafo inteiro para descobrir no fim que ele não ia entrar.
    let aviso = null;
    B.once('dialog', async (d) => { aviso = d.message(); await d.dismiss(); });
    await B.click(`#secao-swot [data-card-fator="${fator}"] [data-editar="${fator}"]`);
    await new Promise((r) => setTimeout(r, 1500));
    const abriuB = await B.evaluate(() => !!document.querySelector('.modal.show'));
    t(`${l} o segundo admin não consegue abrir o mesmo item`,
      abriuB === false && (aviso || '').includes('Administrador'), JSON.stringify(aviso));

    // 3. E o nome aparece no cartão dele SEM ele tocar em nada: é o pulso de 4s
    //    trazendo os cadeados junto com as versões.
    const pintou = await esperar(B,
      `!!document.querySelector('#secao-swot [data-cadeado="fator:${fator}"] .selo-editando')`, 14000);
    const selo = await B.evaluate((f) => document.querySelector(
      `#secao-swot [data-cadeado="fator:${f}"] .selo-editando`)?.textContent || '', fator);
    t(`${l} o cartão do outro mostra sozinho quem está editando`,
      pintou && selo.includes('Administrador'), JSON.stringify(selo));

    // 4. O "+1 minuto" ESTENDE. Escrito da forma óbvia (`NOW() + 60`) ele
    //    ENCURTARIA um cadeado recém-tomado — o botão de ganhar tempo tirando
    //    tempo de quem clicou nele.
    const antes = await A.evaluate(() => Cadeado.restam);
    await A.click('#modal-cadeado [data-mais-tempo]');
    await esperar(A, `Cadeado.restam > ${antes}`, 6000);
    const depois = await A.evaluate(() => Cadeado.restam);
    t(`${l} o +1 minuto estende em vez de encurtar`, depois > antes, `${antes} → ${depois}`);

    // 5. Fechado o formulário, o item volta a ser de todos — e a tela do outro
    //    avisa sozinha, que é o que evita o "já pode?" repetido na reunião.
    await fecharModal(A);
    const soltou = await esperar(B,
      `!document.querySelector('#secao-swot [data-cadeado="fator:${fator}"] .selo-editando')`, 14000);
    t(`${l} fechar solta o item e o aviso some da tela do outro`, soltou);

    await B.click(`#secao-swot [data-card-fator="${fator}"] [data-editar="${fator}"]`);
    const abriuAgora = await esperar(B, "!!document.querySelector('.modal.show')", 8000);
    t(`${l} e aí o segundo admin abre normalmente`, abriuAgora);
    await fecharModal(B);
    // O `soltar` do fechamento é assíncrono: a limpeza abaixo é feita por A, e
    // sem esperar o cadeado de B cair ela seria recusada pela própria guarda —
    // o fator ficaria para trás sujando a análise das rodadas seguintes.
    await esperar(B, 'Cadeado.atual === null', 5000);
    await new Promise((r) => setTimeout(r, 800));
  } finally {
    if (fator) {
      await A.evaluate(async (f) => {
        const plan = await App.planejamento();
        await App.api(`/api/fatores/${f}/excluir`, { planejamento_id: plan.id }).catch(() => {});
      }, fator).catch(() => {});
    }
    if (segundo) {
      await A.evaluate((u) => App.api(`/api/usuarios/${u}/excluir`,
        { transferir_para: 1 }).catch(() => {}), segundo).catch(() => {});
    }
    await ctxA.close();
    await ctxB.close();
  }
}

/**
 * "Tratar" fora da ordem na Coleta (pedido do cliente, 2026-09-02): a fila de
 * tratativa segue a ordem de chegada, mas qualquer cartão de "A tratar" pode
 * ser puxado para a fila na hora. A prova cria três ideias, puxa a ÚLTIMA,
 * confere que a fila a mostra (com o selo no cartão e sem o botão nele), e
 * que o Pular solta o foco e devolve a fila à ordem.
 */
async function provasTratarForaDaOrdem(page, largura) {
  const ids = await page.evaluate(async () => {
    const ano = Diag.ano();
    const cria = async (texto) => (await App.api('/api/coleta',
      { planejamento_id: 1, texto, ano })).id;
    const a = await cria('Ideia da fila — primeira a chegar');
    const b = await cria('Ideia da fila — segunda a chegar');
    const c = await cria('Ideia da fila — a última, que vai ser puxada');
    return { a, b, c };
  });

  await page.evaluate(() => App.mostrarSecao('coleta'));
  const pintou = await esperar(page, `!!document.querySelector('#secao-coleta [data-tratar="${ids.c}"]')`);
  t(`[${largura}] cartão "A tratar" da lista tem o botão Tratar`, pintou);

  if (pintou) {
    const estado = () => page.evaluate((i) => {
      const fila = document.querySelector('#secao-coleta .fila-coleta');
      const card = document.querySelector(`#secao-coleta .lista-ideias [data-card-ideia="${i.c}"]`);
      return {
        filaMostra: fila?.querySelector('.ideia-crua')?.textContent.trim() || '',
        filaDiz: fila?.querySelector('.flex-grow-1')?.textContent.trim() || '',
        seloNaFila: !!card?.querySelector('.badge.text-bg-success'),
        botaoNoCard: !!card?.querySelector('[data-tratar]'),
        comSelo: document.querySelectorAll('#secao-coleta .lista-ideias .card.na-fila').length,
      };
    }, ids);

    const antes = await estado();
    t(`[${largura}] antes: a fila NÃO está na última ideia`, !antes.filaMostra.includes('a última'), antes.filaMostra);
    t(`[${largura}] antes: um só cartão com o selo "na fila"`, antes.comSelo === 1, `${antes.comSelo}`);

    await page.click(`#secao-coleta [data-tratar="${ids.c}"]`);
    const puxou = await esperar(page,
      `(document.querySelector('#secao-coleta .fila-coleta .ideia-crua')?.textContent || '').includes('a última')`);
    t(`[${largura}] Tratar puxa a última ideia para a fila`, puxou);
    const depois = await estado();
    t(`[${largura}] a fila diz que foi puxada da lista`, depois.filaDiz.includes('Puxada da lista'), depois.filaDiz);
    t(`[${largura}] o cartão puxado ganha o selo e perde o botão`, depois.seloNaFila && !depois.botaoNoCard,
      JSON.stringify(depois));
    t(`[${largura}] continua um só cartão com o selo`, depois.comSelo === 1, `${depois.comSelo}`);

    await page.click(`#secao-coleta .fila-coleta [data-pular="${ids.c}"]`);
    const voltou = await esperar(page,
      `!(document.querySelector('#secao-coleta .fila-coleta .ideia-crua')?.textContent || '').includes('a última')`);
    t(`[${largura}] Pular solta o foco e a fila volta à ordem`, voltou);
    const final = await estado();
    t(`[${largura}] e o cartão volta a ter o botão Tratar`, final.botaoNoCard && !final.seloNaFila, JSON.stringify(final));
  }

  await page.evaluate(async (i) => {
    for (const id of [i.a, i.b, i.c]) {
      await App.api(`/api/coleta/${id}/excluir`, { planejamento_id: 1 }).catch(() => {});
    }
  }, ids);
}

/**
 * Menu lateral com tópicos recolhíveis (pedido do cliente, 2026-09-02, no
 * padrão do CRM Agro). O que se mede: os tópicos nascem fechados, salvo o da
 * tela ativa; o cabeçalho abre e fecha com aria-expanded; navegar para uma
 * tela de outro tópico abre esse tópico; e a escolha sobrevive à recarga.
 */
async function provasMenuRecolhido(page, largura) {
  await page.evaluate(() => { localStorage.removeItem('menu.grupos'); App.mostrarSecao('painel'); });
  await page.reload();
  await esperar(page, "typeof App !== 'undefined' && !!App.sessao && !!App.secaoAtiva", 20000);

  const estado = () => page.evaluate(() => {
    const grupos = [...document.querySelectorAll('#nav-secoes .grupo-menu')];
    return {
      total: grupos.length,
      abertos: grupos.filter((g) => g.classList.contains('aberto')).map((g) => g.dataset.grupo),
      ariaBate: grupos.every((g) =>
        g.querySelector('.cabecalho-grupo').getAttribute('aria-expanded') === String(g.classList.contains('aberto'))),
      // Link dentro de tópico fechado não pode ser alcançável nem visível
      escondidos: grupos.filter((g) => !g.classList.contains('aberto'))
        .every((g) => [...g.querySelectorAll('.nav-link')].every((a) => a.offsetParent === null)),
      ativoVisivel: (() => { const a = document.querySelector('#nav-secoes .nav-link.active'); return !!a && a.offsetParent !== null; })(),
    };
  });

  await page.click('#btn-menu');
  const inicio = await estado();
  // Quatro tópicos desde o reagrupamento de 2026-11-02 (eram seis): Execução,
  // Capital e Gestão saíram, e entrou Relatórios.
  t(`[${largura}] quatro tópicos, todos fechados no Painel`, inicio.total === 4 && inicio.abertos.length === 0,
    JSON.stringify(inicio.abertos));
  t(`[${largura}] aria-expanded acompanha o estado`, inicio.ariaBate);
  t(`[${largura}] links de tópico fechado não ficam visíveis`, inicio.escondidos);
  t(`[${largura}] o item ativo (Painel) está visível`, inicio.ativoVisivel);

  await page.click('#nav-secoes [data-grupo="relatorios"] .cabecalho-grupo');
  const abriu = await estado();
  t(`[${largura}] tocar no cabeçalho abre só aquele tópico`, abriu.abertos.join() === 'relatorios' && abriu.ariaBate,
    JSON.stringify(abriu.abertos));
  await page.click('#nav-secoes [data-grupo="relatorios"] .cabecalho-grupo');
  const fechou = await estado();
  t(`[${largura}] tocar de novo fecha`, fechou.abertos.length === 0, JSON.stringify(fechou.abertos));

  // Um tópico por vez: abrir um segundo fecha o primeiro (pedido do cliente
  // depois de ver a primeira versão, em que os dois ficavam abertos).
  await page.click('#nav-secoes [data-grupo="relatorios"] .cabecalho-grupo');
  await page.click('#nav-secoes [data-grupo="estrategia"] .cabecalho-grupo');
  const segundo = await estado();
  t(`[${largura}] abrir um segundo tópico fecha o primeiro`, segundo.abertos.join() === 'estrategia' && segundo.ariaBate,
    JSON.stringify(segundo.abertos));

  // ── O reagrupamento pedido pelo cliente (2026-11-02) ──────────────────
  // A prova é do CONTEÚDO dos tópicos, não só da contagem: o pedido foi que
  // Estratégia reunisse o plano inteiro (decisão, plano de ação, medida e
  // capital) e que as duas saídas em papel virassem Relatórios. E que nenhuma
  // seção se perdesse no caminho — tópico some, tela não.
  const arranjo = await page.evaluate(() => {
    const grupo = (nome) => [...document.querySelectorAll(`#nav-secoes [data-grupo="${nome}"] .nav-link`)]
      .map((a) => a.dataset.secao);
    return {
      topicos: [...document.querySelectorAll('#nav-secoes .grupo-menu')].map((g) => g.dataset.grupo),
      estrategia: grupo('estrategia'),
      relatorios: grupo('relatorios'),
      secoes: [...document.querySelectorAll('#nav-secoes .nav-link')].map((a) => a.dataset.secao).sort(),
    };
  });
  // O Acompanhamento do plano (2026-12-21) é o primeiro, acima da Cascata — a leitura do plano inteiro.
  t(`[${largura}] Estratégia reúne acompanhamento, cascata, plano de ação, metas, investimentos e projeção`,
    arranjo.estrategia.join('|') === 'acompanhamento|cascata|projetos|metas|investimentos|projecao',
    JSON.stringify(arranjo.estrategia));
  t(`[${largura}] Relatórios reúne o status e o dossiê`,
    arranjo.relatorios.join('|') === 'relatorio|dossie', JSON.stringify(arranjo.relatorios));
  t(`[${largura}] Execução, Capital e Gestão deixaram de existir`,
    !arranjo.topicos.some((g) => ['execucao', 'capital', 'gestao'].includes(g)),
    JSON.stringify(arranjo.topicos));
  // Nenhuma tela ficou órfã POR DESCUIDO no reagrupamento: as do mapa
  // continuam alcançáveis pelo menu (as três soltas no topo entram na conta).
  // Foram 17 entre 2026-11-03 (quando o cliente pediu o "Impacto por Negócio"
  // fora do menu) e 2026-11-05, quando entrou a Projeção de Resultados — a
  // conta é de tela perdida sem querer, e a que sai por decisão sai nomeada,
  // aqui e na prova dedicada a ela. 19 desde 2026-12-03 (Distribuição regional, provisória); 20 desde 2026-12-21
  // (Acompanhamento do plano). 18 desde 2026-12-22: o Hub do Planejamento saiu do sistema e os Cadastros saíram
  // do menu lateral (ficam só na engrenagem ⚙ da topbar e do cabeçalho do menu) — pedido do cliente.
  // 17 desde 2026-12-23: a Distribuição regional (Agro), que era provisória, saiu do sistema a pedido do cliente.
  const FORA_DO_MENU = ['impacto', 'hub', 'cadastros', 'regional'];
  t(`[${largura}] nenhuma seção se perdeu no reagrupamento`,
    arranjo.secoes.length === 17 && !arranjo.secoes.some((s) => FORA_DO_MENU.includes(s)),
    JSON.stringify(arranjo.secoes));
  // Quem estava na Distribuição regional quando ela saiu tem o nome dela guardado no navegador: abre no Painel.
  const semRegional = await page.evaluate(async () => {
    const era = App.lugarGuardado(App.LUGAR_SECAO);
    App.guardarLugar(App.LUGAR_SECAO, 'regional');
    const abre = App.secaoInicial();
    App.guardarLugar(App.LUGAR_SECAO, era || 'painel');
    return { abre, tela: !!document.getElementById('secao-regional'), script: typeof SecaoRegional !== 'undefined',
      api: (await fetch('/api/regional')).status };
  });
  t(`[${largura}] a Distribuição regional saiu do sistema inteiro, e quem estava nela abre no Painel`,
    semRegional.abre === 'painel' && !semRegional.tela && !semRegional.script && semRegional.api === 404, JSON.stringify(semRegional));
  // O pedido de 2026-12-22: abaixo do Painel não há mais nada solto — o Hub sumiu do sistema inteiro (sem tela,
  // sem script, sem o checklist no /api/contexto) e os Cadastros seguem alcançáveis pela engrenagem.
  const semHub = await page.evaluate(async () => ({
    soltos: [...document.querySelectorAll('#nav-secoes > li > a.nav-link')].map((a) => a.dataset.secao),
    tela: !!document.getElementById('secao-hub'), objeto: typeof window.SecaoHub,
    engrenagem: !!document.getElementById('btn-cadastros') && !!document.getElementById('link-trocar-ciclo'),
    contexto: App.contextoParams() ? Object.keys(await App.api(`/api/contexto?${App.contextoParams()}`)).join(',') : 'sem contexto',
  }));
  t(`[${largura}] abaixo do Painel não há Hub nem Cadastros no menu; a engrenagem fica`,
    semHub.soltos.join('|') === 'painel' && !semHub.tela && semHub.objeto === 'undefined' && semHub.engrenagem,
    JSON.stringify(semHub));
  t(`[${largura}] o /api/contexto não devolve mais o checklist do Hub`, semHub.contexto === 'planejamento', semHub.contexto);

  // Navegar para uma tela de tópico fechado abre o tópico — pelo caminho que
  // o resto do sistema usa (App.mostrarSecao), não só pelo clique no menu.
  await page.evaluate(() => App.mostrarSecao('swot'));
  const navegou = await estado();
  t(`[${largura}] ir para a SWOT abre o Diagnóstico`, navegou.abertos.join() === 'diagnostico' && navegou.ativoVisivel,
    JSON.stringify(navegou));

  await page.reload();
  await esperar(page, "typeof App !== 'undefined' && !!App.sessao && !!App.secaoAtiva", 20000);
  const guardado = await page.evaluate(() =>
    [...document.querySelectorAll('#nav-secoes .grupo-menu.aberto')].map((g) => g.dataset.grupo));
  t(`[${largura}] o tópico aberto sobrevive à recarga`, guardado.includes('diagnostico'), JSON.stringify(guardado));
  // Desde 2026-10-14 a recarga devolve também a TELA. Antes dela, a página
  // voltava ao Painel e o tópico aberto no menu era a única coisa que
  // sobrevivia — o que fazia o menu apontar para um lugar onde ninguém estava.
  const voltou = await page.evaluate(() => App.secaoAtiva);
  t(`[${largura}] e a tela recarregada continua sendo a SWOT`, voltou === 'swot', String(voltou));
  // ── O marcador de versão (2026-11-02) ────────────────────────────────
  // Ele existe porque uma entrega ficou presa sem deploy e a tela velha não
  // tinha como se denunciar: "não mudou nada" virava adivinhação até alguém
  // abrir a Railway. A prova lê o ATRIBUTO, não o texto — redação muda, e o
  // que importa é o dado estar lá — e exige a DATA sempre: é ela que acusa a
  // imagem antiga mesmo para quem não sabe de cor o hash do que foi mesclado.
  const versao = await page.evaluate(() => {
    const v = document.querySelector('#nav-secoes')?.closest('nav')?.querySelector('.versao-app')
      || document.querySelector('.versao-app');
    if (!v) return null;
    const r = v.getBoundingClientRect();
    return {
      dado: v.dataset.versao || '',
      titulo: v.title || '',
      visivel: r.width > 0 && r.height > 0,
      cabe: r.right <= window.innerWidth + 1,
    };
  });
  t(`[${largura}] o rodapé do menu diz qual versão está no ar`,
    !!versao && /\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(versao.dado) && versao.visivel,
    JSON.stringify(versao));
  // Com a variável da Railway presente, o commit vem junto e o `title` traz o
  // hash inteiro — é o que se copia para uma conversa.
  t(`[${largura}] e o título explica o que é aquilo`,
    !!versao && /imagem montada em/.test(versao.titulo)
    && (!/^[0-9a-f]{7} · /.test(versao.dado) || /^Commit [0-9a-f]{40} — /.test(versao.titulo)),
    JSON.stringify(versao));
  // Nowrap num menu estreito é convite a estouro: no celular a barra tem
  // menos de 300px, e o marcador não pode empurrá-la.
  t(`[${largura}] e o marcador cabe na barra`, !!versao && versao.cabe, JSON.stringify(versao));

  // O menu não pode ter deixado rolagem horizontal nem o corpo travado
  const rola = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  t(`[${largura}] sem rolagem horizontal depois do menu`, !rola);
  await page.evaluate(() => { document.body.classList.remove('menu-aberto'); });
}

/**
 * Onde a pessoa estava — a tela e o negócio (pedido do cliente, 2026-10-14).
 *
 * Recarregar devolvia todo mundo ao Painel e ao primeiro negócio da lista.
 * O que esta prova defende, além do óbvio:
 *
 * - **a guarda do nome inválido.** `mostrarSecao` acende o item do menu e
 *   estoura se o nome não estiver lá. Um `pe_secao` gravado por versão
 *   anterior, ou de uma tela que este perfil não tem, derrubaria o sistema no
 *   ARRANQUE — sem tela para mostrar o erro. A prova grava um nome inexistente
 *   de propósito e exige que o sistema abra no Painel;
 * - **a guarda do negócio alheio.** O vínculo usuário×negócio muda e o
 *   navegador é compartilhado: um id que não está mais na lista tem de cair no
 *   padrão, não ser aplicado por teimosia.
 */
async function provasLugarGuardado(page, largura) {
  const l = `[${largura}] Onde a pessoa estava:`;
  const recarregar = async () => {
    await page.reload();
    return esperar(page, "typeof App !== 'undefined' && !!App.sessao && !!App.secaoAtiva", 20000);
  };
  const estado = () => page.evaluate(() => ({
    secao: App.secaoAtiva,
    visivel: !document.getElementById(`secao-${App.secaoAtiva}`).classList.contains('d-none'),
    negocio: document.getElementById('sel-negocio').value,
    ctxNegocio: App.contexto.negocioId,
    corporativo: App.contexto.corporativo,
  }));

  await page.evaluate(() => App.mostrarSecao('metas'));
  await recarregar();
  const tela = await estado();
  t(`${l} a tela aberta volta depois da recarga`,
    tela.secao === 'metas' && tela.visivel === true, JSON.stringify(tela));

  // O negócio é testado a partir do Painel: é a tela mais tolerante a um
  // planejamento recém-criado (trocar de negócio cria o planejamento vazio).
  await page.evaluate(() => App.mostrarSecao('painel'));
  const alvo = await page.evaluate(() => {
    const sel = document.getElementById('sel-negocio');
    const op = [...sel.options].find((o) => o.value !== 'CORP' && o.value !== '');
    if (!op) return null;
    sel.value = op.value;
    sel.dispatchEvent(new Event('change'));
    return op.value;
  });
  if (!alvo) {
    ok.push(`${l} pulada — este usuário só tem o escopo corporativo`);
  } else {
    await new Promise((r) => setTimeout(r, 400));
    await recarregar();
    const neg = await estado();
    t(`${l} o negócio escolhido volta depois da recarga`,
      neg.negocio === alvo && String(neg.ctxNegocio) === alvo && neg.corporativo === false,
      JSON.stringify(neg));
  }

  // Nome de tela que não existe: tem de abrir no Painel, não quebrar.
  await page.evaluate(() => { try { localStorage.setItem('pe_secao', 'tela-que-nao-existe'); } catch { /* sem armazenamento */ } });
  const abriu = await recarregar();
  const caiu = await estado();
  t(`${l} tela gravada que não existe mais abre no Painel, sem derrubar o sistema`,
    abriu === true && caiu.secao === 'painel' && caiu.visivel === true, JSON.stringify(caiu));

  // Negócio que não é (mais) deste usuário: volta ao padrão da lista.
  await page.evaluate(() => { try { localStorage.setItem('pe_negocio', '99999'); } catch { /* sem armazenamento */ } });
  await recarregar();
  const padrao = await page.evaluate(() => {
    const sel = document.getElementById('sel-negocio');
    return { valor: sel.value, primeira: sel.options[0]?.value, ctx: App.contexto.negocioId };
  });
  t(`${l} negócio gravado fora da lista cai no padrão`,
    padrao.valor === padrao.primeira, JSON.stringify(padrao));

  // Devolve o contexto às provas seguintes: elas contam com o corporativo.
  await page.evaluate(() => {
    try { localStorage.removeItem('pe_secao'); localStorage.removeItem('pe_negocio'); } catch { /* sem armazenamento */ }
    const sel = document.getElementById('sel-negocio');
    if ([...sel.options].some((o) => o.value === 'CORP')) {
      sel.value = 'CORP';
      sel.dispatchEvent(new Event('change'));
    }
    App.mostrarSecao('painel');
  });
}

/**
 * A CÉLULA da tabela de metas: lançar e corrigir no mesmo lugar.
 *
 * Eram dois botões (M e R) abrindo um modal com a série inteira — para corrigir
 * um ano era preciso abrir o formulário, achar o campo no meio de dez e salvar
 * tudo. O cliente pediu meta e realizado lançáveis e editáveis NA TELA
 * (2026-10-25), e esta prova prende as quatro coisas que fazem isso funcionar
 * sem virar armadilha:
 *
 * - **o valor chega ao servidor** e volta depois da repintura (digitar e ver o
 *   número não prova nada: o campo guarda o que foi digitado mesmo quando a
 *   gravação falha);
 * - **o filtro recusa letra** sem apagar o que estava escrito. O campo é
 *   `type=text` de propósito — o numérico do navegador devolve valor VAZIO
 *   quando o conteúdo não casa com o locale, e quem digitasse "13,5" gravaria
 *   nada, em silêncio;
 * - **o negativo passa**, porque meta de resultado financeiro e de dívida é
 *   negativa, e o filtro de dinheiro que este campo reaproveita recusa o sinal
 *   no campo de ganhos, onde ele não vale;
 * - **Esc desfaz sem gravar**, que é a saída de quem clicou na célula errada.
 *
 * A prova usa teclado DE VERDADE (`keyboard.type`), e não `fill`: o filtro vive
 * no `beforeinput`, e preencher por programa pularia justamente o que ela mede.
 * Limpar é `ControlOrMeta+A` + digitar — `fill(campo, '')` é no-op num campo
 * com texto (armadilha já paga, ver CLAUDE.md).
 */
/**
 * Todo indicador lança até TRÊS casas após a vírgula (pedido do cliente,
 * 2026-11-19: primeiro os em %, depois o custo por litro em "R$ / Litro"). A
 * prova vai do teclado ao banco e volta: o filtro de digitação, a coluna
 * DECIMAL(18,3) e a formatação — num indicador em % e num em R$ / Litro.
 */
async function provasCasasPercentual(page, largura) {
  const l = `[${largura}] Três casas nos indicadores:`;
  const anos = await page.evaluate(async () => {
    const d = await App.api('/api/indicadores?planejamento_id=1');
    const todos = [];
    for (let a = Number(d.ciclo.ano_base); a <= Number(d.ciclo.ano_fim); a++) todos.push(a);
    return todos.filter((a) => a !== d.ano_execucao);
  });
  if (!anos.length) {
    ok.push(`${l} pulada — o ciclo não tem ano fora do ano em execução`);
    return;
  }
  const ano = anos[0];
  const ids = await page.evaluate(async () => {
    const pct = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: `Divergência QA ${Date.now()}`, unidade: '%', agregacao: 'MEDIA',
    });
    const rs = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: `Custo por litro QA ${Date.now()}`, unidade: 'R$ / Litro', agregacao: 'MEDIA',
    });
    App.mostrarSecao('metas');
    return { pct: pct.id, rs: rs.id };
  });
  await esperar(page, `!!document.querySelector('[data-celula-ind="${ids.pct}"]') && !!document.querySelector('[data-celula-ind="${ids.rs}"]')`, 15000);
  const sel = (id) => `[data-celula-ind="${id}"][data-tipo="META"][data-ano="${ano}"] input`;
  const digitar = async (campo, texto) => {
    await page.click(campo);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(texto);
    const visto = await page.evaluate((c) => document.querySelector(c).value, campo);
    await page.keyboard.press('Tab');
    await esperar(page, `!document.querySelector('${campo}').classList.contains('celula-gravando')`);
    return visto;
  };
  const vistoPct = await digitar(sel(ids.pct), '0,1259');
  const vistoRs = await digitar(sel(ids.rs), '0,0355');
  t(`${l} no indicador em % o campo aceita três casas (a quarta não entra)`, vistoPct === '0,125', vistoPct);
  t(`${l} e no de R$ / Litro também (custo por litro de 0,035)`, vistoRs === '0,035', vistoRs);
  const gravado = await page.evaluate(async (d) => {
    const r = await App.api('/api/indicadores?planejamento_id=1');
    const v = (id) => ((r.indicadores.find((x) => x.id == id).metas || []).find((m) => m.ano === d.ano) || {}).valor ?? null;
    return { pct: v(d.pct), rs: v(d.rs) };
  }, { ...ids, ano });
  t(`${l} o banco guarda as três casas (0,125 e 0,035), sem arredondar`,
    Number(gravado.pct) === 0.125 && Number(gravado.rs) === 0.035, JSON.stringify(gravado));
  await page.evaluate(() => SecaoMetas.carregar());
  await esperar(page, `!!document.querySelector('${sel(ids.pct)}')`, 15000);
  const tela = await page.evaluate((s) => [document.querySelector(s[0]).value, document.querySelector(s[1]).value],
    [sel(ids.pct), sel(ids.rs)]);
  t(`${l} e a tabela mostra 0,125 e 0,035 depois de repintar`, tela[0] === '0,125' && tela[1] === '0,035', JSON.stringify(tela));
  // Limpa o que criou: indicador de prova sobrando enche a tabela das provas seguintes.
  await page.evaluate(async (d) => {
    await App.api(`/api/indicadores/${d.pct}/excluir`, { planejamento_id: 1 });
    await App.api(`/api/indicadores/${d.rs}/excluir`, { planejamento_id: 1 });
  }, ids).catch(() => {});
}

async function provasCelulaMetas(page, largura) {
  const l = `[${largura}] Célula de metas:`;
  // Os anos usados aqui são ANUAIS de propósito: o ano em execução é lançado
  // mês a mês e a célula dele não tem campo nenhum (quem mede aquela metade é
  // `provasMesAMes`). Escolhê-los a partir do ciclo, e não fixos no código,
  // porque "qual é o ano em execução" muda com o calendário e com o cadastro.
  const anos = await page.evaluate(async () => {
    const d = await App.api('/api/indicadores?planejamento_id=1');
    const todos = [];
    for (let a = Number(d.ciclo.ano_base); a <= Number(d.ciclo.ano_fim); a++) todos.push(a);
    return todos.filter((a) => a !== d.ano_execucao);
  });
  if (anos.length < 2) {
    ok.push(`${l} pulada — o ciclo não tem dois anos fora do ano em execução`);
    return;
  }
  const [anoA, anoB] = anos;
  const ind = await page.evaluate(async () => {
    const r = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: 'Indicador célula QA', unidade: 'R$ mil', agregacao: 'SOMA',
    });
    App.mostrarSecao('metas');
    return r.id;
  });
  const pintou = await esperar(page, `!!document.querySelector('[data-celula-ind="${ind}"]')`, 15000);
  t(`${l} a tabela pinta com a célula do indicador novo`, pintou);
  if (!pintou) return;

  const sel = (tipo, ano) => `[data-celula-ind="${ind}"][data-tipo="${tipo}"][data-ano="${ano}"] input`;
  const digitar = async (campo, texto) => {
    await page.click(campo);
    await page.keyboard.press('ControlOrMeta+A');
    if (texto !== '') await page.keyboard.type(texto);
    else await page.keyboard.press('Backspace');
    await page.keyboard.press('Tab');
  };

  // Os botões de antes não existem mais, e o que sobrou diz o que faz.
  const botoes = await page.evaluate(() => ({
    mr: document.querySelectorAll('#secao-metas [data-valores]').length,
    revisar: !!document.querySelector('#secao-metas [data-revisar]'),
  }));
  t(`${l} os botões M e R saíram da linha`, botoes.mr === 0, JSON.stringify(botoes));
  t(`${l} e sobrou "⟳ Revisar", que é o que a célula não faz`, botoes.revisar);

  await digitar(sel('META', anoA), '45,5');
  await esperar(page, `!document.querySelector('${sel('META', anoA)}').classList.contains('celula-gravando')`);
  const gravado = await page.evaluate(async (d) => {
    const r = await App.api('/api/indicadores?planejamento_id=1');
    const i = r.indicadores.find((x) => x.id == d.id);
    return (i.metas.find((m) => m.ano === d.ano) || {}).valor ?? null;
  }, { id: ind, ano: anoA });
  t(`${l} a meta digitada chega ao servidor`, Number(gravado) === 45.5, String(gravado));

  await digitar(sel('REAL', anoA), '40');
  await esperar(page, `!document.querySelector('${sel('REAL', anoA)}').classList.contains('celula-gravando')`);
  // Repinta a seção: o que a tela mostra depois disso é o que o servidor tem.
  await page.evaluate(() => SecaoMetas.carregar());
  await esperar(page, `!!document.querySelector('${sel('REAL', anoA)}')`, 15000);
  const depois = await page.evaluate((s) => ({
    meta: document.querySelector(s.m)?.dataset.bruto,
    real: document.querySelector(s.r)?.dataset.bruto,
    visivel: document.querySelector(s.m)?.value,
  }), { m: sel('META', anoA), r: sel('REAL', anoA) });
  t(`${l} meta e realizado sobrevivem à repintura`,
    Number(depois.meta) === 45.5 && Number(depois.real) === 40, JSON.stringify(depois));
  t(`${l} e voltam escritos em português`, depois.visivel === '45,5', String(depois.visivel));

  // Letra não entra — e não apaga o que já estava lá.
  await page.click(sel('META', anoA));
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('abc');
  const recusou = await page.evaluate((s) => document.querySelector(s).value, sel('META', anoA));
  await page.keyboard.press('Escape');
  t(`${l} letra é recusada sem apagar o número que estava na célula`,
    recusou === '45,5', String(recusou));

  // Esc desfaz o que está sendo digitado, sem gravar.
  await page.click(sel('META', anoA));
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('999');
  await page.keyboard.press('Escape');
  const semGravar = await page.evaluate(async (d) => {
    const r = await App.api('/api/indicadores?planejamento_id=1');
    const i = r.indicadores.find((x) => x.id == d.id);
    return (i.metas.find((m) => m.ano === d.ano) || {}).valor ?? null;
  }, { id: ind, ano: anoA });
  t(`${l} Esc desfaz sem gravar`, Number(semGravar) === 45.5, String(semGravar));

  // Negativo passa: meta de resultado financeiro e de dívida é negativa.
  await digitar(sel('META', anoB), '-12,5');
  await esperar(page, `!document.querySelector('${sel('META', anoB)}').classList.contains('celula-gravando')`);
  const negativo = await page.evaluate(async (d) => {
    const r = await App.api('/api/indicadores?planejamento_id=1');
    const i = r.indicadores.find((x) => x.id == d.id);
    return (i.metas.find((m) => m.ano === d.ano) || {}).valor ?? null;
  }, { id: ind, ano: anoB });
  t(`${l} o negativo é aceito (o campo de ganhos recusa, este não)`,
    Number(negativo) === -12.5, String(negativo));

  // Apagar a célula limpa o ano, e não grava zero: "sem meta" e "meta zero" são
  // respostas diferentes.
  // Meta preenchida só muda com justificativa (cliente, 2026-12-27): quem digita aqui é administrador, e vale na hora.
  await digitar(sel('META', anoB), '');
  await esperar(page, "document.getElementById('modal-form').classList.contains('show')");
  await page.fill('#campo-justificativa', 'Prova da célula');
  await page.click('#modal-salvar');
  await esperar(page, `document.querySelector('${sel('META', anoB)}')?.dataset.bruto === ''`, 15000);
  const limpo = await page.evaluate(async (d) => {
    const r = await App.api('/api/indicadores?planejamento_id=1');
    const i = r.indicadores.find((x) => x.id == d.id);
    return i.metas.some((m) => m.ano === d.ano);
  }, { id: ind, ano: anoB });
  t(`${l} esvaziar a célula apaga o ano, em vez de gravar zero`, limpo === false, String(limpo));

  await page.evaluate(async (id) => {
    await App.api(`/api/indicadores/${id}/excluir`, { planejamento_id: 1 }).catch(() => {});
    App.mostrarSecao('painel');
  }, ind);
}

/**
 * Vincular e desvincular o indicador do HORIZONTE, na própria linha.
 *
 * Pedido do cliente (2026-11-02). O campo existia no formulário desde sempre,
 * mas o ✎ que o abre mora na ÚLTIMA coluna de uma tabela de quatorze a vinte e
 * três colunas: para editar um indicador era preciso atravessar a tabela
 * inteira de lado, e quem não fizesse isso concluía que a tela não editava.
 *
 * Três coisas a provar, e nenhuma delas se confere olhando o HTML: que a
 * coluna de ações fica mesmo PARADA à direita (é CSS, e um `position` perdido
 * a manda de volta para o fim da rolagem); que o × desvincula sem levar junto
 * o resto do cadastro (o `salvar` reescreve nome, unidade, sentido e
 * agregação a cada gravação — corpo pela metade devolve o indicador aos
 * padrões em silêncio); e que o «+ horizonte» abre o mesmo formulário do ✎.
 */
async function provasHorizonteIndicador(page, largura) {
  const l = `[${largura}] Horizonte do indicador:`;
  const ids = await page.evaluate(async () => {
    const c = await App.api('/api/cascata?planejamento_id=1', null, 'GET');
    const d = c.dados || c;
    const h = (d.horizontes || [])[0];
    if (!h) return { erro: 'ciclo sem horizonte' };
    const comH = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: 'Indicador com horizonte QA', unidade: 'ton',
      sentido: 'MENOR_MELHOR', agregacao: 'MEDIA', metrica_ancora: 1, horizonte_id: h.id,
    });
    // Meta e real LANÇADOS, e um vínculo com a Cascata: é o que não pode
    // sumir quando alguém desvincular o horizonte. A escolha é criada numa
    // combinação LIVRE (nunca em cima de uma existente, que seria editar
    // decisão real do planejamento) e some no fim da prova.
    //
    // O ano sai do CICLO e não é fixo no código: o lançamento anual não vale
    // no ano em execução (lá se lança mês a mês), e um ano chutado gravaria
    // onde a tela não lê. `ano_base` é sempre o primeiro do ciclo.
    const dadosMetas = await App.api('/api/indicadores?planejamento_id=1');
    const anoProva = Number(dadosMetas.ciclo.ano_base) === Number(dadosMetas.ano_execucao)
      ? Number(dadosMetas.ciclo.ano_base) + 1
      : Number(dadosMetas.ciclo.ano_base);
    await App.api(`/api/indicadores/${comH.id}/valores`, {
      planejamento_id: 1, tipo: 'META', mes: 0, valores: { [anoProva]: 123.45 },
    });
    await App.api(`/api/indicadores/${comH.id}/valores`, {
      planejamento_id: 1, tipo: 'REAL', mes: 0, valores: { [anoProva]: 99.9 },
    });
    const usadas = new Set((d.escolhas || [])
      .map((e) => `${e.horizonte_id}|${e.driver_id}|${e.eixo_id || 0}`));
    const combos = [];
    for (const hz of d.horizontes || []) {
      for (const dr of d.drivers || []) {
        for (const ex of [...(d.eixos || []), { id: null }]) {
          combos.push({ h: hz.id, d: dr.id, e: ex.id ?? null });
        }
      }
    }
    const livre = combos.find((k) => !usadas.has(`${k.h}|${k.d}|${k.e || 0}`));
    let escolhaProva = null;
    if (livre) {
      const nova = await App.api('/api/cascata', {
        planejamento_id: 1, horizonte_id: livre.h, driver_id: livre.d, eixo_id: livre.e,
        escolha: 'Escolha de prova do horizonte', renuncia: '', fatores: [],
      });
      escolhaProva = nova.id;
      await App.api(`/api/indicadores/${comH.id}`, {
        planejamento_id: 1, nome: 'Indicador com horizonte QA', unidade: 'ton',
        sentido: 'MENOR_MELHOR', agregacao: 'MEDIA', metrica_ancora: 1,
        horizonte_id: h.id, cascatas: [nova.id],
      });
    }
    const semH = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: 'Indicador sem horizonte QA', unidade: '%',
      agregacao: 'SOMA', metrica_ancora: 0, horizonte_id: '',
    });
    App.mostrarSecao('metas');
    return {
      comH: comH.id, semH: semH.id, horizonte: h.id, nome: h.nome,
      ano: anoProva, escolha: escolhaProva,
    };
  });
  t(`${l} o ciclo tem horizonte para vincular`, !ids.erro, JSON.stringify(ids));
  if (ids.erro) return;
  const pintou = await esperar(page, `!!document.querySelector('[data-desvincular-horizonte="${ids.comH}"]')`, 15000);
  t(`${l} a linha do indicador vinculado traz o selo com ×`, pintou);
  if (pintou) {
    const tela = await page.evaluate((x) => {
      const linha = [...document.querySelectorAll('.tabela-metas .celula-nome')]
        .find((c) => c.textContent.includes('Indicador com horizonte QA'));
      const sem = [...document.querySelectorAll('.tabela-metas .celula-nome')]
        .find((c) => c.textContent.includes('Indicador sem horizonte QA'));
      const acoes = document.querySelector('.tabela-metas .celula-acoes');
      const r = acoes?.getBoundingClientRect();
      return {
        selo: linha?.querySelector('.selo-horizonte')?.textContent.trim() || null,
        vincular: sem?.querySelector('.btn-vincular-horizonte')?.dataset.editar || null,
        semX: !sem?.querySelector('[data-desvincular-horizonte]'),
        posicao: acoes ? getComputedStyle(acoes).position : null,
        dentroDaTela: r ? r.right <= window.innerWidth + 1 && r.left >= 0 : null,
        esperado: String(x.semH),
      };
    }, ids);
    t(`${l} o selo mostra o horizonte`, (tela.selo || '').includes(ids.nome), JSON.stringify(tela));
    // Sem vínculo não há o que desfazer: ali o controle é o de VINCULAR, e ele
    // abre o mesmo formulário do ✎ (o próprio `data-editar`).
    t(`${l} sem vínculo, a linha oferece "+ horizonte" e nenhum ×`,
      tela.vincular === tela.esperado && tela.semX, JSON.stringify(tela));
    // No celular as colunas paradas não existem (elas tomariam a largura dos
    // números), e por isso a prova da coluna grudada é só do computador.
    if (largura === 'desktop') {
      t(`${l} a coluna de ações fica parada à direita`,
        tela.posicao === 'sticky' && tela.dentroDaTela === true, JSON.stringify(tela));
    }
    page.once('dialog', (d) => d.accept());
    await page.click(`[data-desvincular-horizonte="${ids.comH}"]`);
    await new Promise((r) => setTimeout(r, 1200));
    await esperar(page, "!!document.querySelector('.tabela-metas')", 10000);
    const depois = await page.evaluate(async (x) => {
      const r = await App.api('/api/indicadores?planejamento_id=1');
      const i = (r.indicadores || []).find((y) => Number(y.id) === x.comH);
      const meta = (i?.metas || []).find((m) => Number(m.ano) === Number(x.ano));
      const real = (i?.reais || []).find((v) => Number(v.ano) === Number(x.ano));
      return {
        horizonte: i ? i.horizonte_id : 'sumiu',
        nome: i?.nome, unidade: i?.unidade, sentido: i?.sentido,
        agregacao: i?.agregacao, ancora: Number(i?.metrica_ancora),
        selo: !!document.querySelector(`[data-desvincular-horizonte="${x.comH}"]`),
        meta: meta ? Number(meta.valor) : null,
        real: real ? Number(real.valor) : null,
        cascatas: (i?.cascatas || []).map(Number),
      };
    }, ids);
    t(`${l} o × desvincula o indicador do horizonte`,
      depois.horizonte === null && depois.selo === false, JSON.stringify(depois));
    // ESTA é a prova que importa: o corpo vai completo, senão o indicador
    // volta a "R$ mil, maior melhor, soma" sem ninguém pedir.
    t(`${l} e o resto do cadastro fica como estava`,
      depois.unidade === 'ton' && depois.sentido === 'MENOR_MELHOR'
      && depois.agregacao === 'MEDIA' && depois.ancora === 1, JSON.stringify(depois));
    // O QUE FOI LANÇADO NÃO SOME. A meta e o real vivem noutra tabela
    // (`indicador_valor`) e o `salvar` do indicador não a toca — mas é
    // exatamente o que ninguém confere, e é a pergunta que o cliente fez.
    t(`${l} e a meta e o real lançados continuam lá`,
      depois.meta === 123.45 && depois.real === 99.9, JSON.stringify(depois));
    // O vínculo com a Matriz de Execução também fica: `gravarCascatas` só
    // mexe nele quando a chave `cascatas` vem no corpo, e o × não a manda.
    // Mandar um `cascatas: []` ali apagaria a linha da matriz em silêncio.
    if (ids.escolha) {
      t(`${l} e o vínculo com a Cascata não vai junto`,
        depois.cascatas.includes(Number(ids.escolha)), JSON.stringify(depois));
    }
  }
  await page.evaluate(async (x) => {
    for (const id of [x.comH, x.semH]) {
      await App.api(`/api/indicadores/${id}/excluir`, { planejamento_id: 1 });
    }
    // A escolha sai DEPOIS dos indicadores, senão o vínculo cairia por tabela
    // e a prova teria medido o efeito errado.
    if (x.escolha) await App.api(`/api/cascata/${x.escolha}/excluir`, { planejamento_id: 1 });
  }, ids);
}

/**
 * O ano em execução com DOIS percentuais: até o mês lançado e do ano (cliente, 2026-12-23, prévia aprovada).
 *
 * O cliente lançou em janeiro o realizado igual à meta e a coluna do ano dizia "8%": um mês de realizado contra doze
 * de meta. O que estas provas fixam: a janela é a dos meses COM realizado (não a do calendário, que valeu de 2026-11-03
 * até aqui), a agregação do indicador vale dentro dela, a cor sai dela, e a META do ano continua cheia — "quando lança
 * o realizado não deve interferir na meta total do ano" (2026-11-09).
 */
async function provasAcumuladoAteOMes(page, largura) {
  const l = `[${largura}] Atingimento até o mês lançado:`;
  const regra = await page.evaluate(() => {
    const doze = (v) => Object.fromEntries([...Array(12)].map((_, k) => [k + 1, v]));
    const ler = (agregacao, sentido, meta, real) => {
      const ano = (m) => ({ ano: 2027, meses: m, valor: SecaoMetas.agregarMeses(m, agregacao) });
      const ind = { id: -1, agregacao, sentido, metas: [ano(meta)], reais: Object.keys(real).length ? [ano(real)] : [] };
      const par = SecaoMetas.metaReal(ind, 2027);
      const a = SecaoMetas.atingimentoDoAno(ind, par.meta, par.real);
      return { txt: a.principal, ano: a.doAno, ok: par.atingiu, meta: par.meta.valor };
    };
    const M = 'MAIOR_MELHOR';
    return {
      jan: ler('SOMA', M, doze(10), { 1: 10 }),
      tres: ler('SOMA', M, doze(10), { 1: 10, 2: 8, 3: 6 }),
      buraco: ler('SOMA', M, doze(10), { 1: 10, 3: 10 }),
      media: ler('MEDIA', M, { 1: 10, 2: 20, 3: 90 }, { 1: 10, 2: 20 }),
      ultimo: ler('ULTIMO', M, { ...doze(16), 1: 14 }, { 1: 14 }),
      menor: ler('SOMA', 'MENOR_MELHOR', doze(10), { 1: 12 }),
      cheio: ler('SOMA', M, doze(10), doze(11)),
      negativo: ler('SOMA', M, doze(-10), { 1: -5 }),
      semReal: ler('SOMA', M, doze(10), {}),
      metaAnual: (() => { const ind = { id: -1, agregacao: 'SOMA', sentido: M };
        const a = SecaoMetas.atingimentoDoAno(ind, { ano: 2027, valor: 100, meses: {} }, { ano: 2027, valor: 25, meses: { 1: 25 } });
        return { txt: a.principal, ano: a.doAno, ok: a.atingiu }; })(),
    };
  });
  const e = (x, txt, ano, ok) => x.txt === txt && x.ano === ano && x.ok === ok;
  t(`${l} só janeiro lançado e igual à meta: 100% até jan (verde) e 8% do ano`, e(regra.jan, '100% até jan', '8% do ano', true), JSON.stringify(regra.jan));
  t(`${l} três meses abaixo: 80% até mar (vermelho) e 20% do ano`, e(regra.tres, '80% até mar', '20% do ano', false), JSON.stringify(regra.tres));
  t(`${l} mês sem realizado no meio não derruba o percentual`, e(regra.buraco, '100% até mar', '17% do ano', true), JSON.stringify(regra.buraco));
  t(`${l} média e último mês seguem a regra do indicador dentro da janela`,
    e(regra.media, '100% até fev', '38% do ano', true) && e(regra.ultimo, '100% até jan', '88% do ano', true),
    JSON.stringify([regra.media, regra.ultimo]));
  t(`${l} em "menor melhor", 12 de 10 é 120% e fica vermelho`, e(regra.menor, '120% até jan', '10% do ano', false), JSON.stringify(regra.menor));
  t(`${l} com o ano todo lançado há um percentual só`, e(regra.cheio, '110%', '', true), JSON.stringify(regra.cheio));
  t(`${l} meta negativa não vira percentual, e a cor diz que atingiu`, e(regra.negativo, '— até jan', '', true), JSON.stringify(regra.negativo));
  t(`${l} sem realizado, "—"; meta só anual compara com o ano`,
    regra.semReal.txt === '—' && regra.semReal.ok === null && e(regra.metaAnual, '25%', '', false), JSON.stringify([regra.semReal, regra.metaAnual]));
  t(`${l} a meta do ano é a cheia, com ou sem realizado`,
    [regra.jan, regra.tres, regra.semReal, regra.cheio].every((x) => x.meta === 120), JSON.stringify([regra.jan.meta, regra.tres.meta, regra.semReal.meta]));

  // O Acompanhamento lê a mesma regra: real e meta do ano, percentual e situação pelos meses lançados, e o progresso
  // desde o valor inicial na mesma janela (inicial 60 no ano = 5 em janeiro: (10 − 5) ÷ (10 − 5) = 100%).
  const acp = await page.evaluate(() => {
    const doze = Object.fromEntries([...Array(12)].map((_, k) => [k + 1, 10]));
    const tela = Object.assign(Object.create(SecaoAcompanhamento), { dados: { ano_execucao: new Date().getFullYear() + 1 } });
    const ano = tela.dados.ano_execucao;
    return tela.lerIndicador({ id: -1, agregacao: 'SOMA', sentido: 'MAIOR_MELHOR', valor_inicial: 60,
      metas: [{ ano, valor: 120, meses: doze }], reais: [{ ano, valor: 10, meses: { 1: 10 } }] });
  });
  t(`${l} o Acompanhamento diz "na meta" com 100% até jan, real 10 e meta do ano 120`,
    acp.situacao === 'na_meta' && acp.vr === 10 && acp.vm === 120 && acp.atingimento.principal === '100% até jan'
      && acp.atingimento.doAno === '8% do ano' && acp.prog === 1 && acp.progAte === 'jan', JSON.stringify(acp));

  // Na tela: doze meses de meta, realizado só em janeiro igual à meta — o caso do cliente.
  const ids = await page.evaluate(async () => {
    const d = await App.api('/api/indicadores?planejamento_id=1');
    const ano = Number(d.ano_execucao);
    const i = await App.api('/api/indicadores', { planejamento_id: 1, nome: 'Indicador acumulado QA', unidade: 'Reais',
      sentido: 'MAIOR_MELHOR', agregacao: 'SOMA', metrica_ancora: 1, horizonte_id: d.horizontes[0].id });
    for (let m = 1; m <= 12; m += 1) {
      await App.api(`/api/indicadores/${i.id}/valores`, { planejamento_id: 1, tipo: 'META', mes: m, valores: { [ano]: 100 } });
    }
    document.getElementById('secao-metas').innerHTML = '';
    SecaoMetas.anoAberto = undefined;
    App.mostrarSecao('metas');
    return { id: i.id, ano };
  });
  const sel = (tipo, mes) => `[data-celula-ind="${ids.id}"][data-tipo="${tipo}"][data-ano="${ids.ano}"][data-mes="${mes}"]`;
  const pintou = await esperar(page, `!!document.querySelector('${sel('REAL', 1)} input')`, 15000);
  t(`${l} a tabela pinta com o indicador da prova`, pintou);
  if (pintou) {
    // Digitado na célula: o percentual do ano e o cartão da âncora se repintam sem recarregar.
    await page.click(`${sel('REAL', 1)} input`);
    await page.keyboard.type('100');
    await page.keyboard.press('Tab');
    await esperar(page, `/até jan/.test(document.querySelector('[data-atingimento-ind="${ids.id}"][data-mes="0"]')?.textContent || '')`, 10000);
    const lido = await page.evaluate((x) => {
      const td = document.querySelector(`[data-atingimento-ind="${x.id}"][data-ano="${x.ano}"][data-mes="0"]`);
      const cel = (tipo) => document.querySelector(`[data-celula-ind="${x.id}"][data-tipo="${tipo}"][data-ano="${x.ano}"][data-mes="0"]`)?.textContent.trim();
      const cartao = [...document.querySelectorAll('#secao-metas .card .d-flex')].find((n) => n.textContent.includes('Indicador acumulado QA'));
      return { pct: td.firstChild.textContent.trim(), ano: td.querySelector('.pct-do-ano')?.textContent.trim(), verde: td.classList.contains('text-success'),
        meta: cel('META'), real: cel('REAL'), cartao: cartao?.querySelector('[data-ancora-pct]')?.textContent.replace(/\s+/g, ' ').trim() || '',
        cartaoVerde: !!cartao?.querySelector('.text-success'), cabecalho: document.querySelector(`#secao-metas [data-fechar-ano="${x.ano}"]`)?.textContent.trim() || '' };
    }, ids);
    t(`${l} lançar janeiro igual à meta mostra "100% até jan" em verde e "8% do ano"`,
      lido.pct === '100% até jan' && lido.ano === '8% do ano' && lido.verde, JSON.stringify(lido));
    // ⟳ Revisar embaixo do ✎ e do × (cliente, 2026-12-23): a coluna das ações fica com a largura dos dois.
    const acoes = await page.evaluate((id) => {
      const r = (q) => document.querySelector(`#secao-metas [data-${q}="${id}"]`).getBoundingClientRect();
      const [ed, ex, rv] = [r('editar'), r('excluir'), r('revisar')];
      return { mesmaLinha: Math.abs(ed.top - ex.top) <= 1 && ed.right <= ex.left, embaixo: rv.top >= ed.bottom,
        alinhado: Math.abs(rv.left - ed.left) <= 1 && Math.abs(rv.right - ex.right) <= 1 };
    }, ids.id);
    t(`${l} o botão Revisar fica embaixo do Editar e do Excluir, na largura dos dois`,
      acoes.mesmaLinha && acoes.embaixo && acoes.alinhado, JSON.stringify(acoes));
    // Valor em milhões aparece inteiro no mês (cliente, 2026-12-23: "6.438.67…" cortado) — digitado na célula e depois
    // de recarregar. Campo de texto não cresce com o conteúdo: cortado é `scrollWidth` maior que `clientWidth`.
    const inteiro = () => page.evaluate((q) => { const i = document.querySelector(q);
      return { valor: i.value, cortado: i.scrollWidth > i.clientWidth, pagina: document.documentElement.scrollWidth <= window.innerWidth }; }, `${sel('REAL', 2)} input`);
    await page.click(`${sel('REAL', 2)} input`);
    await page.keyboard.type('-26438674,015');
    const digitando = await inteiro();
    await page.keyboard.press('Tab');
    await esperar(page, `document.querySelector('${sel('REAL', 2)} input')?.value === '-26.438.674,015'`, 10000);
    const gravado = await inteiro();
    await page.evaluate(() => SecaoMetas.carregar());
    await esperar(page, `document.querySelector('${sel('REAL', 2)} input')?.value === '-26.438.674,015'`, 15000);
    const relido = await inteiro();
    t(`${l} valor em milhões aparece inteiro no mês: digitando, depois de gravar e ao reabrir, sem rolar a página`,
      [digitando, gravado, relido].every((x) => !x.cortado && x.pagina), JSON.stringify([digitando, gravado, relido]));
    // A faixa da confiança fica até a pessoa responder (cliente, 2026-12-23: "aparece e desaparece em menos de 2
    // segundos"). Quem a apagava era a atualização automática (Vivo, a cada 4 s), que via a própria gravação como
    // mudança e recarregava a tela. A prova espera a recarga acontecer de verdade, com nível e comentário já postos.
    const faixa = `[data-conf-faixa="${ids.id}"]`;
    const estadoFaixa = () => page.evaluate(([q, id]) => { const f = document.querySelector(q);
      return { existe: !!f, mes: (f?.textContent.match(/Atualização de (\w+)/) || [])[1] || '', obrigatoria: !!f?.querySelector('.conf-obrigatoria'),
        fechar: !!f?.querySelector('[data-conf-fechar]'), pendente: document.querySelector(`#secao-metas [data-conf-responder="${id}"]`)?.textContent.trim() || '' }; }, [faixa, ids.id]);
    await page.click(`${sel('REAL', 3)} input`);
    await page.keyboard.type('90');
    await page.keyboard.press('Tab');
    await esperar(page, `/Atualização de mar/.test(document.querySelector('${faixa}')?.textContent || '')`, 10000);
    // Obrigatória (cliente, 2026-12-23): sem como fechar, e o selo cobra o último mês lançado — um só, não os três.
    const obr = await estadoFaixa();
    t(`${l} lançar o real do último mês abre a faixa obrigatória, sem botão de fechar, e o selo "Confiança pendente · mar"`,
      obr.existe && obr.mes === 'mar' && obr.obrigatoria && !obr.fechar && obr.pendente === '⚠ Confiança pendente · mar', JSON.stringify(obr));
    await page.evaluate(() => { document.activeElement?.blur(); window.__recargas = 0;
      const c = SecaoMetas.carregar; SecaoMetas.__carregar = c; SecaoMetas.carregar = function f(...a) { window.__recargas += 1; return c.apply(this, a); }; });
    await page.click(`${faixa} [data-conf-nivel="ATENCAO"]`);
    await page.fill(`${faixa} [data-conf-comentario]`, 'ainda escrevendo');
    // Outra gravação no plano (como a de um colega) garante a mudança que o relógio enxerga.
    await page.evaluate(async (x) => {
      document.activeElement?.blur();
      await App.api(`/api/indicadores/${x.id}/valores`, { planejamento_id: 1, tipo: 'META', mes: 12, valores: { [x.ano]: 101 }, justificativa: 'prova' });
    }, ids);
    const recarregou = await esperar(page, 'window.__recargas > 0', 15000);
    await new Promise((r) => setTimeout(r, 1500));
    const ficou = await page.evaluate((q) => { const f = document.querySelector(q);
      return { existe: !!f, nivel: f?.querySelector('[aria-pressed="true"]')?.dataset.confNivel, texto: f?.querySelector('[data-conf-comentario]')?.value,
        salvar: f ? !f.querySelector('[data-conf-salvar]').disabled : false }; }, faixa);
    t(`${l} a faixa da confiança resiste à atualização automática, com o nível e o comentário`,
      recarregou && ficou.existe && ficou.nivel === 'ATENCAO' && ficou.texto === 'ainda escrevendo' && ficou.salvar, JSON.stringify({ recarregou, ...ficou }));
    // Saiu sem responder: a faixa some do estado, o selo continua cobrando e o clique nele a reabre.
    await page.evaluate(async () => { SecaoMetas.confAbertas = new Map(); await SecaoMetas.carregar(); });
    const semFaixa = await estadoFaixa();
    await page.click(`#secao-metas [data-conf-responder="${ids.id}"]`);
    const reaberta = await estadoFaixa();
    t(`${l} quem saiu sem responder vê o selo pendente, e o clique nele reabre a faixa`,
      !semFaixa.existe && /pendente · mar/.test(semFaixa.pendente) && reaberta.existe && reaberta.mes === 'mar', JSON.stringify([semFaixa, reaberta]));
    await page.click(`${faixa} [data-conf-nivel="ATENCAO"]`);
    await page.click(`${faixa} [data-conf-salvar]`);
    await esperar(page, `!document.querySelector('${faixa}')`, 10000);
    const respondida = await estadoFaixa();
    t(`${l} responder fecha a faixa e tira a pendência`, !respondida.existe && !respondida.pendente, JSON.stringify(respondida));
    // Corrigir janeiro não pergunta de novo; corrigir março, já respondido, pergunta com "Manter a atual".
    const corrige = async (mes, v) => {
      await page.click(`${sel('REAL', mes)} input`, { clickCount: 3 });
      await page.keyboard.type(v);
      await page.keyboard.press('Tab');
      await esperar(page, `document.querySelector('${sel('REAL', mes)} input')?.dataset.bruto === '${v}'`, 10000);
      return estadoFaixa();
    };
    const [cJan, cMar] = [await corrige(1, '101'), await corrige(3, '91')];
    t(`${l} corrigir um mês anterior não pergunta; corrigir o último, já respondido, deixa manter a atual`,
      !cJan.existe && cMar.existe && !cMar.obrigatoria && cMar.fechar && !cMar.pendente, JSON.stringify([cJan, cMar]));
    if (cMar.fechar) await page.click(`${faixa} [data-conf-fechar]`);
    await page.evaluate(async (x) => {
      await App.api(`/api/indicadores/${x.id}/valores`, { planejamento_id: 1, tipo: 'META', mes: 12, valores: { [x.ano]: 100 }, justificativa: 'prova' });
      await SecaoMetas.carregar();
      SecaoMetas.carregar = SecaoMetas.__carregar; delete SecaoMetas.__carregar;
    }, ids);
    t(`${l} "Manter a atual" fecha a faixa, e ela não volta ao recarregar`, await page.evaluate((q) => !document.querySelector(q), faixa));
    t(`${l} a coluna do ano mantém a meta cheia (1.200) e o realizado (100)`, lido.meta === '1.200' && lido.real === '100', JSON.stringify(lido));
    // Valor em milhões não cabe ao lado do nome em cartão estreito: o fim da linha era cortado. O texto é o do print do
    // cliente, medido na janela da prova e, no computador, também nas larguras em que os três cartões apertam.
    const cabe = [];
    for (const w of largura === 'celular' ? [null] : [null, 1400, 1300, 1000, 800]) {
      if (w) await page.setViewportSize({ width: w, height: 700 });
      cabe.push(await page.evaluate(() => {
        const c = [...document.querySelectorAll('#secao-metas .linha-ancora')].find((n) => n.textContent.includes('Indicador acumulado QA'));
        c.children[0].firstChild.textContent = 'Faturamento Nutrição animal Indicador acumulado QA ';
        const textos = [...c.children[1].childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
        textos[0].textContent = '21.188.674,01 ';
        textos[1].textContent = ' / meta 83.882.836,11 ';
        const fim = Math.max(...[...c.querySelectorAll('span')].map((x) => x.getBoundingClientRect().right));
        return { janela: window.innerWidth, fim: Math.round(fim), borda: Math.round(c.closest('.card-body').getBoundingClientRect().right) };
      }));
    }
    if (largura !== 'celular') await page.setViewportSize({ width: 1500, height: 700 });
    t(`${l} número em milhões cabe dentro do cartão da âncora, do celular à tela larga`, cabe.every((x) => x.fim <= x.borda), JSON.stringify(cabe));
    t(`${l} o cartão da âncora traz os dois percentuais, em verde`, lido.cartao === '100% até jan · 8% do ano' && lido.cartaoVerde, JSON.stringify(lido));
  }
  await page.evaluate(async (x) => {
    await App.api(`/api/indicadores/${x.id}/excluir`, { planejamento_id: 1 });
  }, ids);
}

/**
 * Metas: cabeçalho e barra de rolagem sempre à vista (cliente, 2026-12-23, prévia aprovada). A barra ficava no fim da
 * tabela e o cabeçalho sumia ao descer. Mede o que se vê: a posição na JANELA, com a tabela mais alta que a tela.
 */
async function provasRolagemMetas(page, largura) {
  const l = `[${largura}] Metas, rolagem:`;
  const cel = largura === 'celular';
  const ids = await page.evaluate(async () => {
    const criados = [];
    for (let k = 1; k <= 6; k += 1) {
      const i = await App.api('/api/indicadores', { planejamento_id: 1, nome: `Indicador rolagem QA ${k}`, unidade: 'Reais', agregacao: 'SOMA' });
      criados.push(i.id);
    }
    document.getElementById('secao-metas').innerHTML = '';
    SecaoMetas.anoAberto = undefined;
    SecaoMetas.rolagem = {};
    App.mostrarSecao('metas');
    return criados;
  });
  const ultimo = ids[ids.length - 1];
  await esperar(page, `!!document.querySelector('[data-celula-ind="${ultimo}"]')`, 15000);
  const ler = () => page.evaluate(() => {
    const q = (s) => document.querySelector(`#secao-metas ${s}`);
    const r = (e) => e.getBoundingClientRect();
    const ths = [...document.querySelectorAll('#secao-metas .tabela-metas thead th')];
    const cps = [...document.querySelectorAll('#secao-metas .rolagem-cel')];
    const topo = q('.rolagem-topo');
    const barra = q('.rolagem-barra');
    return { alto: window.innerHeight, copia: !topo.hidden, copiaTop: Math.round(r(topo).top), topbar: Math.round(r(document.querySelector('.topbar')).bottom),
      cabReal: Math.round(r(ths[0]).top), desalinho: topo.hidden ? null : Math.max(...ths.map((t2, k) => Math.abs(r(t2).left - r(cps[k]).left))),
      textos: topo.hidden ? null : cps.map((c) => c.textContent.trim()).join('|') === ths.map((c) => c.textContent.trim()).join('|'),
      barraBase: Math.round(r(barra).bottom), barraAlt: Math.round(r(barra).height), x: Math.round(q('.rolagem-caixa').scrollLeft), barraX: Math.round(barra.scrollLeft),
      pagina: document.documentElement.scrollWidth <= window.innerWidth, meses: document.querySelectorAll('#secao-metas th.col-mes').length };
  });
  const rolar = async (y) => { await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y); await new Promise((r) => setTimeout(r, 250)); };
  const topoTabela = await page.evaluate(() => document.querySelector('#secao-metas .tabela-metas').getBoundingClientRect().top + window.scrollY);

  await rolar(topoTabela - 200);
  const inicio = await ler();
  t(`${l} com o cabeçalho de verdade na tela, a cópia não aparece`, !inicio.copia && inicio.meses === 12 && inicio.pagina, JSON.stringify(inicio));
  if (!cel) {
    t(`${l} a barra fica no pé da janela sem descer até o fim da tabela`,
      inicio.barraAlt >= 12 && Math.abs(inicio.barraBase - inicio.alto) <= 1, JSON.stringify(inicio));
  }
  await rolar(topoTabela + 300);
  const meio = await ler();
  t(`${l} ao descer, o cabeçalho fica fixo logo abaixo da topbar, com os mesmos títulos e em cima das colunas`,
    meio.copia && meio.cabReal < meio.topbar && Math.abs(meio.copiaTop - meio.topbar) <= 1 && meio.textos && meio.desalinho <= 1, JSON.stringify(meio));
  // Andar de lado: pela barra no computador, pela própria tabela no celular. O cabeçalho vai junto.
  await page.evaluate((c) => { document.querySelector(`#secao-metas ${c ? '.rolagem-caixa' : '.rolagem-barra'}`).scrollLeft = 300; }, cel);
  await new Promise((r) => setTimeout(r, 300));
  const lado = await ler();
  t(`${l} rolar de lado leva a tabela e o cabeçalho juntos`, lado.x === 300 && (cel || lado.barraX === 300) && lado.desalinho <= 1 && lado.pagina, JSON.stringify(lado));
  // A gravação faz a tela se recarregar: a posição lateral não pode voltar para janeiro.
  await page.evaluate(() => SecaoMetas.carregar());
  await esperar(page, `!!document.querySelector('[data-celula-ind="${ultimo}"]')`, 15000);
  await new Promise((r) => setTimeout(r, 300));
  const depois = await ler();
  t(`${l} a posição lateral sobrevive à atualização da tela`, depois.x === 300, JSON.stringify(depois));
  if (!cel) {
    // O fio à esquerda do nome, por onde passava um pedaço dos números.
    const fio = await page.evaluate((id) => {
      const nome = document.querySelector(`#secao-metas tbody[data-id="${id}"] .celula-nome`).getBoundingClientRect();
      return nome.left - document.querySelector('#secao-metas .rolagem-caixa').getBoundingClientRect().left;
    }, ultimo);
    t(`${l} nada aparece à esquerda do nome do indicador ao rolar`, fio <= 0, String(fio));
  }
  // O botão do ano, na cópia, recolhe os meses como o de verdade.
  await rolar(topoTabela + 300);
  await page.evaluate(() => document.querySelector('#secao-metas .rolagem-cel button').click());
  const recolheu = await esperar(page, "document.querySelectorAll('#secao-metas th.col-mes').length === 0 && !!document.querySelector('#secao-metas [data-abrir-ano]')", 10000);
  t(`${l} o botão do ano no cabeçalho fixo recolhe os meses`, recolheu);
  await page.evaluate(async (lista) => {
    for (const id of lista) await App.api(`/api/indicadores/${id}/excluir`, { planejamento_id: 1 }).catch(() => {});
    SecaoMetas.anoAberto = undefined;
    SecaoMetas.rolagem = {};
    window.scrollTo({ top: 0, behavior: 'instant' });
    await SecaoMetas.carregar();
  }, ids);
}

/**
 * O "⟳ Revisar" não alcança o ano em execução.
 *
 * Achado do cliente olhando a tela pronta (2026-10-26): o formulário de revisão
 * listava todos os anos do ciclo, o em execução inclusive — e aquele ano é
 * lançado mês a mês. Um número digitado ali some atrás dos meses na leitura
 * seguinte ou, pior, aparece enquanto não há mês nenhum e desaparece quando o
 * primeiro for lançado. É a mesma regra que já tinha tirado o campo anual da
 * TABELA; faltava tirá-lo do FORMULÁRIO, e é exatamente o tipo de sobra que
 * ninguém encontra lendo o código — só usando.
 *
 * A prova fixa as duas metades: o ano em execução não tem campo, e os demais
 * continuam tendo (um formulário que perdesse todos os anos "passaria" a prova
 * da ausência sem servir para nada).
 */
async function provasRevisarSemAnoAtual(page, largura) {
  const l = `[${largura}] Revisar metas:`;
  const ctx = await page.evaluate(async () => {
    const d = await App.api('/api/indicadores?planejamento_id=1');
    const anos = [];
    for (let a = Number(d.ciclo.ano_base); a <= Number(d.ciclo.ano_fim); a++) anos.push(a);
    const r = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: 'Indicador revisão QA', unidade: 'R$ mil', agregacao: 'SOMA',
    });
    App.mostrarSecao('metas');
    return { id: r.id, exec: d.ano_execucao, anos };
  });
  const pintou = await esperar(page, `!!document.querySelector('[data-revisar="${ctx.id}"]')`, 15000);
  t(`${l} o botão aparece na linha`, pintou);
  if (!pintou) return;

  await page.click(`[data-revisar="${ctx.id}"]`);
  await esperar(page, "document.getElementById('modal-form').classList.contains('show')");
  const campos = await page.evaluate(() => ({
    anos: [...document.querySelectorAll('#modal-form .form-label')]
      .map((r) => r.textContent.trim()).filter((r) => /^\d{4}$/.test(r)),
    aviso: document.getElementById('campo-aviso_execucao')
      ?.textContent.replace(/\s+/g, ' ').trim() || '',
  }));
  t(`${l} o ano em execução (${ctx.exec}) NÃO tem campo anual`,
    !campos.anos.includes(String(ctx.exec)), JSON.stringify(campos.anos));
  t(`${l} e os anos de lançamento anual continuam lá`,
    campos.anos.length === ctx.anos.length - 1, JSON.stringify(campos.anos));
  t(`${l} o formulário diz por que aquele ano falta`,
    new RegExp(`${ctx.exec}.*mês a mês`).test(campos.aviso), campos.aviso.slice(0, 120));

  await page.click('#modal-form [data-bs-dismiss="modal"]');
  await esperar(page, "!document.getElementById('modal-form').classList.contains('show')");
  await page.evaluate(async (id) => {
    await App.api(`/api/indicadores/${id}/excluir`, { planejamento_id: 1 }).catch(() => {});
    App.mostrarSecao('painel');
  }, ctx.id);
}

/**
 * Revisão de meta com aprovação (tema 14c — cliente, 2026-12-27; prévia aprovada). Duas pessoas de verdade: um editor da
 * Controladoria, numa sessão própria, pede; o administrador (a `page` da bateria) decide. O que mais pesa: digitar por cima
 * de uma meta preenchida não a muda — a célula volta ao valor vigente e o pedido aparece no quadro amarelo.
 * As regras do servidor têm prova própria em `testes/revisao_meta.php`.
 */
async function provasRevisaoMeta(page, largura) {
  const l = `[${largura}] Revisão de meta:`;
  const ctx = await page.evaluate(async (tag) => {
    const d = await App.api('/api/indicadores?planejamento_id=1');
    const i = await App.api('/api/indicadores', { planejamento_id: 1, nome: `Indicador aprovação QA ${tag}`, unidade: '%', agregacao: 'MEDIA' });
    const [exec, ano] = [Number(d.ano_execucao), Number(d.ano_execucao) + 1];
    await App.api(`/api/indicadores/${i.id}/valores`, { planejamento_id: 1, tipo: 'META', valores: { [ano]: 19, [ano + 1]: 20 } });
    await App.api(`/api/indicadores/${i.id}/valores`, { planejamento_id: 1, tipo: 'META', mes: 1, valores: { [exec]: 18 } });
    const email = `prova.aprovacao.${Date.now()}@teste.local`;
    const u = await App.api('/api/usuarios', { nome: 'Editor de prova', email, perfil: 'CONTROLADORIA', senha: 'prova12345', negocios: [] });
    App.mostrarSecao('metas');
    return { id: i.id, exec, ano, email, usuario: u.id };
  }, largura);
  const aba = await page.context().browser().newContext({ viewport: page.viewportSize(), reducedMotion: 'reduce' });
  const ed = await aba.newPage();
  vigiar(ed, `${largura} editor`, erros);
  const sel = (ano, mes = 0) => `[data-celula-ind="${ctx.id}"][data-tipo="META"][data-ano="${ano}"][data-mes="${mes}"] input`;
  const digitar = async (campo, texto) => {
    await ed.click(campo);
    await ed.keyboard.press('ControlOrMeta+A');
    await ed.keyboard.type(texto);
    await ed.keyboard.press('Tab');
    await esperar(ed, "document.getElementById('modal-form').classList.contains('show')");
  };
  const fechou = (pg) => esperar(pg, "!document.getElementById('modal-form').classList.contains('show')", 15000);
  const vigente = () => page.evaluate(async (c) => {
    const i = (await App.api('/api/indicadores?planejamento_id=1')).indicadores.find((x) => x.id == c.id);
    return [c.ano, c.ano + 1].map((a) => i.metas.find((m) => m.ano === a)?.valor ?? null).join('|');
  }, ctx);
  const quadro = (pg) => pg.evaluate(() => {
    const q = document.querySelector('[data-quadro-revisoes]');
    return { texto: q?.textContent.replace(/\s+/g, ' ').trim() || '', aprovar: !!q?.querySelector('[data-rev-aprovar]'),
      cancelar: !!q?.querySelector('[data-rev-cancelar]'), cabe: !q || q.scrollWidth <= q.clientWidth + 1 };
  });
  try {
    await ed.goto(`${BASE}/login`);
    await ed.fill('#email', ctx.email);
    await ed.fill('#senha', 'prova12345');
    await ed.click('#form-login button[type=submit]');
    await esperar(ed, "typeof App !== 'undefined' && !!document.querySelector('#nav-secoes')", 20000);
    await ed.evaluate(() => { App.contexto.cicloId = 1; App.contexto.negocioId = null; App.contexto.corporativo = true; App.mostrarSecao('metas'); });
    const pintou = await esperar(ed, `!!document.querySelector('${sel(ctx.ano)}')`, 20000);
    t(`${l} o editor vê a tabela de Metas`, pintou);
    if (!pintou) return;

    await digitar(sel(ctx.ano), '18');
    const jan = await ed.evaluate((s) => ({ celula: document.querySelector(s).value, botao: document.getElementById('modal-salvar').textContent.trim(),
      texto: document.getElementById('modal-campos').textContent.replace(/\s+/g, ' ') }), sel(ctx.ano));
    t(`${l} digitar por cima de uma meta preenchida pede o motivo, e a célula volta ao vigente`,
      jan.celula === '19' && jan.botao === 'Enviar para aprovação' && /19 → 18/.test(jan.texto) && /continua valendo até um administrador/.test(jan.texto), JSON.stringify(jan));
    await ed.click('#modal-salvar');
    await esperar(ed, "!document.getElementById('modal-erro').classList.contains('d-none')");
    t(`${l} sem o motivo, não envia`, /por que a meta muda/.test(await ed.textContent('#modal-erro')) && await vigente() === '19|20');
    await ed.fill('#campo-justificativa', 'Mudança no mix de produtos');
    await ed.click('#modal-salvar');
    await fechou(ed);
    await esperar(ed, "!!document.querySelector('[data-rev-cancelar]')", 15000);
    const doEditor = { ...(await quadro(ed)), marca: await ed.evaluate((s) => document.querySelector(s).closest('td').querySelector('.meta-pendente')?.textContent.trim(), sel(ctx.ano)) };
    t(`${l} com o motivo, o pedido aparece no quadro e na célula, e a meta não muda`,
      /1 revisão de meta aguardando a aprovação de um administrador/.test(doEditor.texto) && !doEditor.aprovar && doEditor.cancelar
        && doEditor.marca === '→ 18' && doEditor.cabe && await vigente() === '19|20', JSON.stringify(doEditor));

    await page.evaluate(() => SecaoMetas.carregar());
    await esperar(page, "!!document.querySelector('[data-rev-aprovar]')", 15000);
    const doAdmin = await quadro(page);
    t(`${l} o administrador vê o pedido com vigente, proposta, motivo e quem pediu`,
      /aguardando a sua aprovação/.test(doAdmin.texto) && new RegExp(`${ctx.ano}: 19 → 18`).test(doAdmin.texto)
        && /Mudança no mix/.test(doAdmin.texto) && /Editor de prova/.test(doAdmin.texto) && doAdmin.cabe, JSON.stringify(doAdmin));
    await page.click('[data-rev-aprovar]');
    await esperar(page, `!document.querySelector('[data-quadro-revisoes]') && document.querySelector('${sel(ctx.ano)}')?.value === '18'`, 15000);
    t(`${l} aprovar faz a meta nova valer e tira o quadro`, await vigente() === '18|20' && (await quadro(page)).texto === '');

    // Pelo ⟳ Revisar: vigente × proposta, e o que ficou em branco não muda.
    await ed.evaluate(() => SecaoMetas.carregar());
    await esperar(ed, `document.querySelector('${sel(ctx.ano)}')?.value === '18' && !document.querySelector('[data-quadro-revisoes]')`, 15000);
    await ed.click(`[data-revisar="${ctx.id}"]`);
    await esperar(ed, "document.getElementById('modal-form').classList.contains('show')");
    const form = await ed.evaluate((c) => {
      const linha = document.getElementById(`campo-ano_${c.ano + 1}`);
      return { linha: linha.closest('tr').textContent.replace(/\s+/g, ' ').trim(), dica: linha.placeholder,
        historico: document.getElementById('campo-historico')?.textContent.replace(/\s+/g, ' ').trim() || '' };
    }, ctx);
    t(`${l} o ⟳ Revisar traz a meta vigente, "sem mudança" e o histórico`,
      form.linha === `${ctx.ano + 1} 20` && form.dica === 'sem mudança' && /Aprovada.*19 → 18.*Mudança no mix/.test(form.historico), JSON.stringify(form));
    await ed.fill(`#campo-ano_${ctx.ano + 1}`, '15,5');
    await ed.fill('#campo-justificativa', 'Tentativa');
    await ed.click('#modal-salvar');
    await fechou(ed);
    await page.evaluate(() => SecaoMetas.carregar());
    await esperar(page, "!!document.querySelector('[data-rev-recusar]')", 15000);
    const segundo = await quadro(page);
    await page.click('[data-rev-recusar]');
    await esperar(page, "document.getElementById('modal-form').classList.contains('show')");
    await page.fill('#campo-motivo', 'Sem base para reduzir');
    await page.click('#modal-salvar');
    await fechou(page);
    await esperar(page, "!document.querySelector('[data-quadro-revisoes]')", 15000);
    await ed.evaluate(() => SecaoMetas.carregar());
    await esperar(ed, "!!document.querySelector('[data-rev-recusada]')", 15000);
    const recusa = await ed.evaluate(() => document.querySelector('[data-rev-recusada]').textContent.replace(/\s+/g, ' '));
    t(`${l} só o ano preenchido no formulário vai no pedido; recusado, a meta fica e quem pediu lê o motivo`,
      new RegExp(`${ctx.ano + 1}: 20 → 15,5`).test(segundo.texto) && !new RegExp(`${ctx.ano}: 18`).test(segundo.texto)
        && await vigente() === '18|20' && /Sem base para reduzir/.test(recusa), JSON.stringify([segundo.texto, recusa]));

    // O mês do ano em execução segue a mesma regra; o mês vazio, não.
    await digitar(sel(ctx.exec, 1), '17');
    const mes = await ed.evaluate(() => document.getElementById('modal-titulo').textContent);
    await ed.click('#modal-form [data-bs-dismiss="modal"]');
    await fechou(ed);
    await ed.click(sel(ctx.exec, 2));
    await ed.keyboard.type('21');
    await ed.keyboard.press('Tab');
    const livre = await esperar(ed, `document.querySelector('${sel(ctx.exec, 2)}')?.dataset.bruto === '21'`, 15000);
    t(`${l} mês preenchido também pede o motivo; mês vazio se preenche direto`,
      new RegExp(`jan/${ctx.exec}`).test(mes) && livre && !(await ed.evaluate(() => document.getElementById('modal-form').classList.contains('show'))), mes);
  } finally {
    await aba.close();
    await page.evaluate(async (c) => {
      await App.api(`/api/indicadores/${c.id}/excluir`, { planejamento_id: 1 }).catch(() => {});
      await App.api(`/api/usuarios/${c.usuario}/excluir`, {}).catch(() => {});
      App.mostrarSecao('painel');
    }, ctx);
  }
}

/**
 * A agregação à vista na linha, e o aviso de quem soma o que não se soma.
 *
 * Os indicadores cadastrados antes de a coluna existir nasceram todos com SOMA,
 * percentuais inclusive — e, enquanto a agregação só aparecia dentro do
 * cadastro, conferir dez indicadores era abrir dez formulários. O selo faz a
 * conferência virar varredura de olho.
 *
 * Ele **avisa e não conserta**: há percentual que soma de propósito (pontos de
 * participação ganhos no ano), e nas metas um conserto automático errado só
 * apareceria meses adiante, no fechamento. O que a prova prende, então, é que o
 * aviso aparece onde deve e **some quando a pessoa resolve**, em vez de ficar
 * piscando para sempre num cadastro que já está certo.
 */
async function provasAvisoAgregacao(page, largura) {
  const l = `[${largura}] Agregação à vista:`;
  const ids = await page.evaluate(async () => {
    const pct = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: 'Margem QA', unidade: '%', agregacao: 'SOMA',
    });
    const reais = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: 'Faturamento QA', unidade: 'R$ mil', agregacao: 'SOMA',
    });
    App.mostrarSecao('metas');
    return { pct: pct.id, reais: reais.id };
  });
  const pintou = await esperar(page, `!!document.querySelector('[data-celula-ind="${ids.pct}"]')`, 15000);
  t(`${l} a tabela pinta`, pintou);
  if (!pintou) return;

  const linha = (id) => page.evaluate((i) => {
    const td = document.querySelector(`[data-celula-ind="${i}"]`)?.closest('tr')?.querySelector('.celula-nome');
    return { texto: td?.textContent.replace(/\s+/g, ' ').trim() || '',
      aviso: !!td?.querySelector('.badge.text-bg-warning') };
  }, id);

  const comPct = await linha(ids.pct);
  const comReais = await linha(ids.reais);
  t(`${l} a linha diz como o ano é formado`, /ano: soma dos meses/.test(comPct.texto), comPct.texto);
  t(`${l} percentual somando os meses é apontado`, comPct.aviso === true, comPct.texto);
  t(`${l} e R$ somando não é — somar faturamento é o certo`,
    comReais.aviso === false, comReais.texto);

  // Resolvido no cadastro, o aviso some e o rótulo acompanha.
  await page.evaluate(async (id) => {
    await App.api(`/api/indicadores/${id}`, {
      planejamento_id: 1, nome: 'Margem QA', unidade: '%', agregacao: 'MEDIA',
    });
    await SecaoMetas.carregar();
  }, ids.pct);
  await esperar(page, `!!document.querySelector('[data-celula-ind="${ids.pct}"]')`, 15000);
  const resolvido = await linha(ids.pct);
  t(`${l} corrigida a agregação, o aviso some`, resolvido.aviso === false, resolvido.texto);
  t(`${l} e a linha passa a dizer "média dos meses"`,
    /ano: média dos meses/.test(resolvido.texto), resolvido.texto);

  await page.evaluate(async (d) => {
    await App.api(`/api/indicadores/${d.pct}/excluir`, { planejamento_id: 1 }).catch(() => {});
    await App.api(`/api/indicadores/${d.reais}/excluir`, { planejamento_id: 1 }).catch(() => {});
    App.mostrarSecao('painel');
  }, ids);
}

/**
 * O ano aberto MÊS A MÊS, com o total no fim.
 *
 * Pedido do cliente (2026-10-25): "o ano em execução deve abrir mês a mês e
 * totalizar o ano no final". A prova mede as quatro coisas que fazem isso ser
 * verdade, e não só desenho:
 *
 * - **abre sozinho no ano em execução**, que vem do CICLO e não do navegador —
 *   se cada tela escolhesse o seu, duas pessoas leriam anos diferentes do mesmo
 *   plano;
 * - **o total é o que a regra do indicador manda**, não a soma de tudo: o mesmo
 *   trimestre lançado vale 60 somando e 20 na média, e quem decide é o cadastro
 *   do indicador;
 * - **a célula do ano do REALIZADO vira só leitura** assim que existe mês. Se
 *   continuasse editável, aceitaria um número que a leitura ignora na linha
 *   seguinte — e a troca acontece SEM repintar a seção, que é justamente onde o
 *   campo novo ficaria sem ouvinte nenhum (ver `ligarCelula`);
 * - **o ano fechado fica fechado.** Fechar é escolha, e a gravação seguinte
 *   repinta a seção: sem o estado que distingue "ninguém escolheu" de "fechei",
 *   o ano em execução reabriria sozinho e o botão pareceria quebrado.
 */
async function provasMesAMes(page, largura) {
  const l = `[${largura}] Ano mês a mês:`;
  const exec = await page.evaluate(async () => {
    const d = await App.api('/api/indicadores?planejamento_id=1');
    return d.ano_execucao;
  });
  const ind = await page.evaluate(async () => {
    const r = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: 'Indicador mensal QA', unidade: 'R$ mil', agregacao: 'SOMA',
    });
    SecaoMetas.anoAberto = undefined;   // como quem abre a tela pela primeira vez
    App.mostrarSecao('metas');
    return r.id;
  });
  const pintou = await esperar(page, `!!document.querySelector('[data-celula-ind="${ind}"]')`, 15000);
  t(`${l} a tabela pinta`, pintou);
  if (!pintou) return;

  const colunas = await page.evaluate((a) => ({
    meses: document.querySelectorAll('#secao-metas th.col-mes').length,
    rotulos: [...document.querySelectorAll('#secao-metas th.col-mes')].map((th) => th.textContent),
    totalDepois: !!document.querySelector('#secao-metas th.col-mes ~ th.col-total'),
    aberto: SecaoMetas.anoAberto,
  }), exec);
  t(`${l} o ano em execução (${exec}) nasce aberto`, colunas.aberto === exec, JSON.stringify(colunas));
  t(`${l} são doze meses, de jan a dez`,
    colunas.meses === 12 && colunas.rotulos[0] === 'jan' && colunas.rotulos[11] === 'dez',
    JSON.stringify(colunas.rotulos));
  t(`${l} e o total do ano vem DEPOIS dos meses`, colunas.totalDepois, JSON.stringify(colunas));

  const sel = (tipo, mes) =>
    `[data-celula-ind="${ind}"][data-tipo="${tipo}"][data-ano="${exec}"][data-mes="${mes}"]`;
  const lancar = async (tipo, mes, texto) => {
    await page.click(`${sel(tipo, mes)} input`);
    await page.keyboard.press('ControlOrMeta+A');
    if (texto === '') await page.keyboard.press('Backspace');
    else await page.keyboard.type(texto);
    await page.keyboard.press('Tab');
    await esperar(page, `!document.querySelector('${sel(tipo, mes)} input')?.classList.contains('celula-gravando')`);
  };
  // Realizado ANUAL antigo (gravado quando o ano era um campo só) não pode aparecer no total com os doze meses em
  // branco — o "43" que o cliente viu em Faturamento Nutrição animal (2026-12-23).
  await page.evaluate(async (d) => {
    await App.api(`/api/indicadores/${d.id}/valores`, { planejamento_id: 1, tipo: 'REAL', mes: 0, valores: { [d.exec]: 43 } });
    await App.api(`/api/indicadores/${d.id}/valores`, { planejamento_id: 1, tipo: 'META', mes: 1, valores: { [d.exec]: 100 } });
    await SecaoMetas.carregar();
  }, { id: ind, exec });
  await esperar(page, `!!document.querySelector('${sel('REAL', 1)} input')`, 15000);
  const fantasma = await page.evaluate((s) => document.querySelector(s)?.textContent.trim(), sel('REAL', 0));
  t(`${l} realizado anual antigo não aparece no total do ano sem mês lançado`, fantasma === '—', String(fantasma));
  await page.evaluate(async (d) => {
    await App.api(`/api/indicadores/${d.id}/valores`, { planejamento_id: 1, tipo: 'META', mes: 1, valores: { [d.exec]: null }, justificativa: 'prova' });
    await SecaoMetas.carregar();
  }, { id: ind, exec });
  await esperar(page, `!!document.querySelector('${sel('REAL', 1)} input')`, 15000);
  await lancar('REAL', 1, '10');
  await lancar('REAL', 2, '20');
  await lancar('REAL', 3, '30');

  const total = await page.evaluate((s) => {
    const td = document.querySelector(s);
    return { texto: td?.textContent.trim(), campo: !!td?.querySelector('input'),
      derivada: !!td?.classList.contains('celula-derivada') };
  }, sel('REAL', 0));
  t(`${l} o ano totaliza os meses (60)`, total.texto === '60', JSON.stringify(total));
  t(`${l} e a célula do ano vira só leitura, sem campo para digitar`,
    total.campo === false && total.derivada === true, JSON.stringify(total));

  // A regra é do INDICADOR: a mesma massa vale 20 quando o ano tira média.
  await page.evaluate(async (id) => {
    await App.api(`/api/indicadores/${id}`, {
      planejamento_id: 1, nome: 'Indicador mensal QA', unidade: '%', agregacao: 'MEDIA',
    });
    await SecaoMetas.carregar();
  }, ind);
  await esperar(page, `!!document.querySelector('${sel('REAL', 0)}')`, 15000);
  const media = await page.evaluate((s) => document.querySelector(s)?.textContent.trim(), sel('REAL', 0));
  t(`${l} com média, o mesmo trimestre vale 20`, media === '20', String(media));

  // Apagar um mês tira só aquele mês — e o campo que volta precisa gravar, que
  // é onde o ouvinte se perderia na troca de forma da célula.
  await lancar('REAL', 1, '');
  const apagado = await page.evaluate(async (d) => {
    const r = await App.api('/api/indicadores?planejamento_id=1');
    const i = r.indicadores.find((x) => x.id == d.id);
    const ano = i.reais.find((e) => e.ano === d.exec);
    return { meses: ano ? Object.keys(ano.meses).length : 0, valor: ano ? ano.valor : null };
  }, { id: ind, exec });
  t(`${l} apagar um mês tira só aquele mês (sobram 20 e 30, média 25)`,
    apagado.meses === 2 && Number(apagado.valor) === 25, JSON.stringify(apagado));

  // A META do ano em execução também é mensal: o ano é o total dos meses, e
  // não existe campo anual para contradizê-lo. Era o contrário na primeira
  // versão — o ano digitado mandava e a tela marcava a diferença —, e o cliente
  // reviu no mesmo dia: um caminho de lançamento por ano.
  // E pela MESMA regra de agregação do realizado — o indicador está em média
  // desde a prova acima, então 40 e 35 fecham o ano em 37,5 e não em 75. A
  // agregação é do indicador, não da série: meta e real contados por critérios
  // diferentes dariam um "atingiu a meta" que não quer dizer nada.
  await lancar('META', 1, '40');
  await lancar('META', 2, '35');
  const metaAno = await page.evaluate((s) => {
    const td = document.querySelector(s);
    return { texto: td?.textContent.trim(), campo: !!td?.querySelector('input') };
  }, sel('META', 0));
  t(`${l} a meta do ano sai dos meses pela regra do indicador (média: 37,5)`,
    metaAno.texto === '37,5', JSON.stringify(metaAno));
  t(`${l} e não há campo anual para contradizer os meses`,
    metaAno.campo === false, JSON.stringify(metaAno));

  // Fechar é escolha: tem de sobreviver à repintura que a gravação provoca.
  await page.evaluate((a) => document.querySelector(`#secao-metas [data-fechar-ano="${a}"]`).click(), exec);
  await esperar(page, "document.querySelectorAll('#secao-metas th.col-mes').length === 0", 10000);
  const fechado = await page.evaluate(() => document.querySelectorAll('#secao-metas th.col-mes').length);
  t(`${l} o botão fecha os meses`, fechado === 0, String(fechado));
  await page.evaluate(() => SecaoMetas.carregar());
  await esperar(page, `!!document.querySelector('[data-celula-ind="${ind}"]')`, 15000);
  const seguiuFechado = await page.evaluate(() =>
    document.querySelectorAll('#secao-metas th.col-mes').length);
  t(`${l} e continua fechado depois de a seção repintar`, seguiuFechado === 0, String(seguiuFechado));

  // **Só o ano em execução** é mensal: nos demais o lançamento é o valor anual,
  // e não há o que abrir. Oferecer meses em todo ano convidaria a lançar mensal
  // num ano que o plano trata como anual — e aí o mesmo ano teria duas verdades.
  const outros = await page.evaluate((a) => ({
    comBotao: document.querySelectorAll('#secao-metas [data-abrir-ano]').length,
    doProprio: !!document.querySelector(`#secao-metas [data-abrir-ano="${a}"]`),
    colunasDeAno: document.querySelectorAll('#secao-metas thead th.col-ano').length,
  }), exec);
  t(`${l} nenhum outro ano oferece abrir mês a mês`,
    outros.comBotao === 1 && outros.doProprio === true, JSON.stringify(outros));

  // ── Lançar realizado NÃO mexe na meta do ano ─────────────────────────────
  // Pedido do cliente (2026-11-09), e o defeito que o originou: num indicador
  // de média com os doze meses de meta lançados, a meta do ano valia 21.000;
  // bastava alguém lançar um realizado em maio para ela virar 18.320 — a média
  // de janeiro a maio. A meta não tinha mudado: mudou a janela, porque o corte
  // saía do "último mês com realizado". Esta prova reproduz exatamente isso.
  const indM = await page.evaluate(async (ano) => {
    const r = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: 'Indicador janela QA', unidade: 'Litros',
      agregacao: 'MEDIA', sentido: 'MAIOR_MELHOR',
    });
    const metas = [19000, 16800, 18300, 18000, 19500, 20000,
      21600, 24000, 23500, 24000, 23500, 23800];
    for (let m = 1; m <= 12; m++) {
      await App.api(`/api/indicadores/${r.id}/valores`,
        { planejamento_id: 1, tipo: 'META', mes: m, valores: { [ano]: metas[m - 1] } });
    }
    SecaoMetas.anoAberto = undefined;
    await SecaoMetas.carregar();
    return r.id;
  }, exec);
  const metaDoAno = () => page.evaluate(([i, a]) => document.querySelector(
    `[data-celula-ind="${i}"][data-tipo="META"][data-ano="${a}"][data-mes="0"]`)?.textContent.trim(),
  [indM, exec]);
  await esperar(page, `!!document.querySelector('[data-celula-ind="${indM}"][data-mes="0"]')`, 15000);
  const antesDoReal = await metaDoAno();
  t(`${l} a meta do ano é a média dos doze meses (21.000)`,
    antesDoReal === '21.000', String(antesDoReal));

  await page.evaluate(async ([i, a]) => {
    await App.api(`/api/indicadores/${i}/valores`,
      { planejamento_id: 1, tipo: 'REAL', mes: 5, valores: { [a]: 22222 } });
    await SecaoMetas.carregar();
  }, [indM, exec]);
  await esperar(page, `!!document.querySelector('[data-celula-ind="${indM}"][data-mes="0"]')`, 15000);
  const depoisDoReal = await metaDoAno();
  t(`${l} e lançar realizado em maio NÃO a muda`,
    depoisDoReal === antesDoReal, `${antesDoReal} → ${depoisDoReal}`);

  // O cabeçalho e as células têm de contar a mesma história: a coluna que se
  // anuncia como o ano inteiro não pode mostrar janeiro a maio.
  const rotuloDaColuna = await page.evaluate((a) =>
    document.querySelector(`#secao-metas [data-fechar-ano="${a}"]`)?.textContent.trim(), exec);
  t(`${l} e o cabeçalho do ano não promete um corte que não existe`,
    rotuloDaColuna && !rotuloDaColuna.includes('até'), String(rotuloDaColuna));

  await page.evaluate((i) =>
    App.api(`/api/indicadores/${i}/excluir`, { planejamento_id: 1 }).catch(() => {}), indM);

  // ── O atingimento do mês (pedido do cliente, 2026-11-09) ──────────────────
  // Uma linha por indicador, debaixo de Meta e Real. O que quebra calado aqui é
  // a conta: o percentual sair de um número e a leitura mostrar outro, ou o
  // sentido «menor melhor» dividir ao contrário — gastar metade do orçado
  // apareceria como 50% de atingimento, quando é o dobro do resultado pedido.
  // Indicador PRÓPRIO, e lançado pela API: a massa do `ind` acima chegou aqui
  // com meses apagados, metas de outra prova e a agregação trocada para média.
  // Medir a divisão em cima dela seria medir o resto de outra prova. O caminho
  // da célula (digitar no mês) já está provado logo acima; o que falta provar é
  // a CONTA.
  const indA = await page.evaluate(async (ano) => {
    const r = await App.api('/api/indicadores', {
      planejamento_id: 1, nome: 'Indicador atingimento QA', unidade: 'R$ mil',
      agregacao: 'SOMA', sentido: 'MAIOR_MELHOR',
    });
    const lanca = (tipo, mes, valor) => App.api(`/api/indicadores/${r.id}/valores`,
      { planejamento_id: 1, tipo, mes, valores: { [ano]: valor }, justificativa: 'prova' });
    await lanca('META', 1, 100);
    await lanca('META', 2, 100);
    await lanca('REAL', 1, 80);
    await lanca('REAL', 2, 120);
    SecaoMetas.anoAberto = undefined;
    await SecaoMetas.carregar();
    return r.id;
  }, exec);
  const abriuPct = await esperar(page,
    `!!document.querySelector('[data-atingimento-ind="${indA}"][data-mes="1"]')`, 15000);
  t(`${l} a linha de atingimento pinta`, abriuPct);

  const pct = (mes) => page.evaluate(([i, a, m]) => {
    const td = document.querySelector(
      `[data-atingimento-ind="${i}"][data-ano="${a}"][data-mes="${m}"]`);
    return td && { txt: td.textContent.trim(), cor: (td.className.match(/text-\w+/) || [])[0],
      dica: td.getAttribute('title') };
  }, [indA, exec, mes]);

  const temLinha = await page.evaluate((i) =>
    !!document.querySelector(`tbody[data-id="${i}"] tr.linha-atingimento`), indA);
  t(`${l} o indicador ganha a linha própria de atingimento`, temLinha === true);

  const jan = await pct(1);
  t(`${l} 80 sobre meta 100 dá 80% em vermelho`,
    jan && jan.txt === '80%' && jan.cor === 'text-danger', JSON.stringify(jan));
  const fev = await pct(2);
  t(`${l} 120 sobre meta 100 dá 120% em verde`,
    fev && fev.txt === '120%' && fev.cor === 'text-success', JSON.stringify(fev));
  const mar = await pct(3);
  t(`${l} mês sem meta nem real fica em "—"`,
    mar && mar.txt === '—' && mar.cor === 'text-muted', JSON.stringify(mar));

  // A linha % acompanha o lançamento SEM recarregar (relato do cliente,
  // 2026-11-19: "100%" debaixo de um real vazio). Digita no real de março, onde
  // a meta não existe, e em janeiro, onde existe.
  const digitaReal = async (mes, texto) => {
    const sel = `[data-celula-ind="${indA}"][data-tipo="REAL"][data-ano="${exec}"][data-mes="${mes}"] .celula-valor`;
    await page.click(sel, { clickCount: 3 });
    await page.keyboard.press('Backspace');
    if (texto) await page.keyboard.type(texto);
    await page.evaluate((s) => document.querySelector(s).blur(), sel);
    await new Promise((r) => setTimeout(r, 1500));
  };
  await digitaReal(1, '100');
  const janCem = await pct(1);
  await digitaReal(1, '');
  const janVazio = await pct(1);
  t(`${l} a linha % repinta ao lançar (100 sobre 100 = 100%) e ao apagar o real (volta a "—")`,
    janCem && janCem.txt === '100%' && janVazio && janVazio.txt === '—', JSON.stringify([janCem, janVazio]));
  await digitaReal(1, '80');

  // O ano acompanha, na MESMA janela que as duas linhas de cima usam: a conta
  // do percentual sai do número que a célula mostra, não de outro.
  const noAno = await page.evaluate(([i, a]) => {
    const pega = (sel) => document.querySelector(sel)?.textContent.trim();
    return {
      meta: pega(`[data-celula-ind="${i}"][data-tipo="META"][data-ano="${a}"][data-mes="0"]`),
      real: pega(`[data-celula-ind="${i}"][data-tipo="REAL"][data-ano="${a}"][data-mes="0"]`),
      pct: pega(`[data-atingimento-ind="${i}"][data-ano="${a}"][data-mes="0"]`),
    };
  }, [indA, exec]);
  t(`${l} e a coluna do ano divide o que ela mesma mostra`,
    noAno.pct === `${Math.round(100 * (Number(noAno.real) / Number(noAno.meta)))}%`,
    JSON.stringify(noAno));

  // ── «Menor melhor»: a conta é a mesma (realizado ÷ meta), a COR é que inverte
  // (decisão do cliente, 2026-11-19) ─────────────────────────────────────────
  await page.evaluate((id) => App.api(`/api/indicadores/${id}`, {
    planejamento_id: 1, nome: 'Indicador atingimento QA', unidade: 'R$ mil', agregacao: 'SOMA',
    sentido: 'MENOR_MELHOR',
  }).then(() => SecaoMetas.carregar()), indA);
  await esperar(page, `!!document.querySelector('[data-atingimento-ind="${indA}"]')`, 15000);
  const janMenor = await pct(1);
  t(`${l} em "menor melhor", gastar 80 de 100 é 80% (realizado ÷ meta) e fica verde`,
    janMenor && janMenor.txt === '80%' && janMenor.cor === 'text-success',
    JSON.stringify(janMenor));
  const fevMenor = await pct(2);
  t(`${l} e estourar a meta dá 120%, em vermelho`,
    fevMenor && fevMenor.txt === '120%' && fevMenor.cor === 'text-danger',
    JSON.stringify(fevMenor));

  // ── Negativo não vira percentual, mas a COR continua dizendo a verdade ───
  // Meta de resultado financeiro e de dívida é negativa, e −50 ÷ −100 = 50%
  // diria "metade do caminho" para quem já superou a meta.
  await page.evaluate(async ([id, ano]) => {
    await App.api(`/api/indicadores/${id}`, {
      planejamento_id: 1, nome: 'Indicador atingimento QA', unidade: 'R$ mil',
      agregacao: 'SOMA', sentido: 'MAIOR_MELHOR',
    });
    const lanca = (tipo, mes, valor) => App.api(`/api/indicadores/${id}/valores`,
      { planejamento_id: 1, tipo, mes, valores: { [ano]: valor }, justificativa: 'prova' });
    await lanca('META', 1, -100);
    await lanca('REAL', 1, -50);
    await SecaoMetas.carregar();
  }, [indA, exec]);
  await esperar(page, `!!document.querySelector('[data-atingimento-ind="${indA}"][data-mes="1"]')`, 15000);
  const negativo = await pct(1);
  t(`${l} com meta negativa não há percentual, e a cor mostra que atingiu`,
    negativo && negativo.txt === '—' && negativo.cor === 'text-success'
    && /negativo/i.test(negativo.dica || ''), JSON.stringify(negativo));

  await page.evaluate(async (ids) => {
    for (const id of ids) {
      await App.api(`/api/indicadores/${id}/excluir`, { planejamento_id: 1 }).catch(() => {});
    }
    SecaoMetas.anoAberto = undefined;
    App.mostrarSecao('painel');
  }, [ind, indA]);
}

/**
 * A JANELA do formulário: larga no computador, e que sai da frente.
 *
 * O pedido que a originou é de leitura, não de conforto — com o modal de 500px
 * no meio da tela, quem escreve uma tendência não consegue ler as colunas do
 * cenário que está justamente resumindo. Por isso a prova mede as três coisas
 * juntas: a largura, o deslocamento e o VÉU (o escurecido do fundo clareando).
 * A 50% de preto, a janela sair do meio não faz ninguém ler nada atrás, e a
 * mudança teria passado por pronta.
 *
 * Os limites valem tanto quanto o movimento: janela arrastada para fora da
 * tela é formulário perdido, com o Salvar junto — daí a prova do arraste longo,
 * que pede muito mais do que cabe e confere onde ele parou.
 */
async function provasJanelaModal(page, largura) {
  const l = `[${largura}] Janela do formulário:`;
  const desktop = largura === 'desktop';

  const abrir = async () => {
    await page.evaluate(() => App.mostrarSecao('cenario'));
    await esperar(page, "!!document.querySelector('#btn-novo-cenario')", 15000);
    await page.click('#btn-novo-cenario');
    await esperar(page, "document.getElementById('modal-form').classList.contains('show')");
    return esperar(page, "!!document.querySelector('#modal-campos textarea')");
  };

  const medir = () => page.evaluate(() => {
    const caixa = document.querySelector('#modal-form .modal-content').getBoundingClientRect();
    const fundo = document.querySelector('.modal-backdrop');
    return {
      esq: Math.round(caixa.left),
      topo: Math.round(caixa.top),
      larg: Math.round(caixa.width),
      alt: Math.round(caixa.height),
      tela: { l: document.documentElement.clientWidth, a: document.documentElement.clientHeight },
      transform: document.querySelector('#modal-form .modal-dialog').style.transform,
      movido: document.body.classList.contains('modal-movido'),
      veu: fundo ? Number(getComputedStyle(fundo).opacity) : null,
      arrastavel: Modal.podeArrastar(),
      dica: document.querySelector('#modal-form [data-arrastar]').getAttribute('title'),
      dimensionada: document.querySelector('#modal-form .modal-dialog').hasAttribute('data-dimensionada'),
      alcas: [...document.querySelectorAll('#modal-form [data-redimensionar]')]
        .filter((a) => a.offsetParent !== null).length,
    };
  });

  // Em passos, e não num salto: um único `pointermove` provaria que a janela
  // chegou, não que ela ACOMPANHA o ponteiro — e é o acompanhamento que quebra
  // quando a transição do Bootstrap volta a valer no `.modal-dialog`.
  const arrastar = async (dx, dy) => {
    const alca = await page.locator('#modal-form [data-arrastar]').boundingBox();
    const x = alca.x + alca.width / 2;
    const y = alca.y + alca.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 });
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  };

  // Mesmo gesto, outra alça: as bordas mudam o TAMANHO da janela.
  const puxar = async (seletor, dx, dy) => {
    const alca = await page.locator(seletor).boundingBox();
    const x = alca.x + alca.width / 2;
    const y = alca.y + alca.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 });
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  };

  const dentro = (m) => m.esq >= 0 && m.topo >= 0
    && m.esq + m.larg <= m.tela.l + 1 && m.topo + m.alt <= m.tela.a + 1;

  t(`${l} o formulário do cenário abre`, await abrir() === true);
  const antes = await medir();
  t(`${l} a janela cabe inteira na tela`, dentro(antes), JSON.stringify(antes));

  if (!desktop) {
    // No celular não há para onde mover: o modal é a tela. A prova é que o
    // arraste não acontece — nem meio deslocamento, nem véu clareado.
    t(`${l} no celular a janela ocupa a largura toda`,
      antes.larg >= antes.tela.l - 12, JSON.stringify(antes));
    t(`${l} e o arraste está desligado`, antes.arrastavel === false);
    // Dica que promete um gesto inexistente é pior que dica nenhuma.
    t(`${l} sem dica de arrastar onde não se arrasta`, antes.dica === null, String(antes.dica));
    t(`${l} e sem alça de redimensionar`, antes.alcas === 0, String(antes.alcas));
    await arrastar(-120, -60);
    const depois = await medir();
    t(`${l} arrastar o cabeçalho não move nada`,
      depois.esq === antes.esq && depois.transform === '' && depois.movido === false,
      JSON.stringify(depois));
    await fecharModal(page);
    return;
  }

  // 500px era o padrão do Bootstrap, e é o número que a mudança deixa para
  // trás; 48rem (768px) é o teto novo.
  t(`${l} no computador ela é mais larga que os 500px padrão`,
    antes.larg > 700 && antes.larg <= 768, String(antes.larg));
  t(`${l} e sobra tela dos dois lados para movê-la`,
    antes.esq > 8 && antes.esq + antes.larg < antes.tela.l - 8, JSON.stringify(antes));
  t(`${l} parada no meio, o fundo continua escurecido`,
    antes.movido === false && antes.veu > 0.3, JSON.stringify(antes));
  t(`${l} o cabeçalho diz que é alça`, /Arraste/.test(antes.dica || ''), String(antes.dica));

  await arrastar(-300, -100);
  const movida = await medir();
  t(`${l} o cabeçalho arrasta a janela`,
    Math.abs(movida.esq - (antes.esq - 300)) <= 2, JSON.stringify(movida));
  t(`${l} sem sair da tela`, dentro(movida), JSON.stringify(movida));
  t(`${l} e o fundo clareia para deixar ler o que está atrás`,
    movida.movido === true && movida.veu < 0.2, JSON.stringify(movida));

  // Pedir muito mais do que cabe: a janela para na folga da borda, inteira.
  await arrastar(-700, 0);
  const naBorda = await medir();
  t(`${l} o arraste longo para na borda, com folga`,
    naBorda.esq === 8 && dentro(naBorda), JSON.stringify(naBorda));

  // Dois cliques devolvem ao centro — o caminho de volta sem arrastar. O
  // `transform` some em vez de virar `translate(0px, 0px)`: é por ele que o
  // Bootstrap anima a entrada de TODO modal do sistema.
  await page.dblclick('#modal-form [data-arrastar] .modal-title');
  const centro = await medir();
  t(`${l} dois cliques no cabeçalho devolvem ao centro`,
    centro.esq === antes.esq && centro.transform === '' && centro.movido === false,
    JSON.stringify(centro));

  // A janela reabre ONDE FOI DEIXADA: quem a moveu para ler uma coluna vai
  // lançar vários itens seguidos, e repetir o gesto a cada item é o defeito
  // que a memória evita.
  await arrastar(-200, 0);
  await fecharModal(page);
  await abrir();
  const reaberta = await medir();
  t(`${l} reaberta, ela volta onde foi deixada`,
    Math.abs(reaberta.esq - (antes.esq - 200)) <= 2, JSON.stringify(reaberta));

  // ---- O TAMANHO também é de quem usa ----
  t(`${l} as três alças de tamanho estão na tela`, reaberta.alcas === 3, String(reaberta.alcas));
  t(`${l} e, sem ninguém puxar, o tamanho é o do CSS`,
    reaberta.dimensionada === false && reaberta.larg === antes.larg,
    JSON.stringify(reaberta));

  // No eixo X a largura anda pelo DOBRO do ponteiro: o diálogo é centrado, e
  // crescendo pelos dois lados a borda só acompanharia metade do gesto.
  await puxar('.alca-janela-canto', 100, 20);
  const maior = await medir();
  t(`${l} o canto estica a janela nos dois eixos`,
    Math.abs(maior.larg - (antes.larg + 200)) <= 2 && Math.abs(maior.alt - (antes.alt + 20)) <= 2,
    JSON.stringify(maior));
  t(`${l} e a janela passa a mandar no próprio tamanho`,
    dentro(maior) && maior.dimensionada === true, JSON.stringify(maior));

  // Cada borda mexe no SEU eixo: a da direita não pode mudar a altura.
  await puxar('.alca-janela-direita', -200, 0);
  const estreita = await medir();
  t(`${l} a borda da direita muda só a largura`,
    Math.abs(estreita.larg - (maior.larg - 400)) <= 2 && estreita.alt === maior.alt,
    JSON.stringify(estreita));

  // Pedir menos que o mínimo e mais que a tela: os dois param onde devem. Uma
  // janela menor que isto não é formulário — é cabeçalho e rodapé espremendo
  // um campo —, e maior que a tela esconderia o Salvar. Crescendo até o teto
  // ela SOBE sozinha: o topo padrão mais a altura cheia punham o rodapé 12px
  // fora da tela, e foi esta prova que pegou isso.
  await puxar('.alca-janela-canto', -500, 400);
  const limite = await medir();
  t(`${l} a janela não encolhe abaixo do mínimo`, limite.larg === 320, String(limite.larg));
  t(`${l} nem cresce além da tela`,
    limite.alt === limite.tela.a - 16 && dentro(limite), JSON.stringify(limite));
  t(`${l} e sobe sozinha para o rodapé não sair da tela`,
    limite.topo === 8, JSON.stringify(limite));

  // Dois cliques devolvem o PADRÃO — tamanho e posição de uma vez, porque quem
  // alargou e empurrou para o canto não tem por que desfazer em duas etapas.
  await page.dblclick('#modal-form [data-arrastar] .modal-title');
  const padrao = await medir();
  t(`${l} dois cliques devolvem tamanho e posição ao padrão`,
    padrao.larg === antes.larg && padrao.alt === antes.alt && padrao.esq === antes.esq
    && padrao.dimensionada === false && padrao.transform === '', JSON.stringify(padrao));

  // E o tamanho escolhido sobrevive ao fechamento, como a posição.
  await puxar('.alca-janela-canto', 60, 10);
  const escolhido = await medir();
  await fecharModal(page);
  await abrir();
  const voltou = await medir();
  t(`${l} reaberta, ela volta do tamanho escolhido`,
    voltou.larg === escolhido.larg && voltou.alt === escolhido.alt, JSON.stringify(voltou));

  await page.dblclick('#modal-form [data-arrastar] .modal-title');
  await fecharModal(page);

}

/**
 * A pergunta de saída do formulário (pedido do cliente, 2026-11-03).
 *
 * Função PRÓPRIA, e não o fim de `provasJanelaModal`: aquela sai cedo no
 * celular (lá não se arrasta nem redimensiona janela) e levava estas provas
 * embora justo onde o gesto é mais fácil de fazer sem querer — tocar fora do
 * formulário é o "clicar fora" do telefone.
 */
async function provasSaidaDoModal(page, largura) {
  const l = `[${largura}] Janela do formulário:`;

  const abrir = async () => {
    await page.evaluate(() => App.mostrarSecao('cenario'));
    await esperar(page, "!!document.querySelector('#btn-novo-cenario')", 15000);
    await page.click('#btn-novo-cenario');
    await esperar(page, "document.getElementById('modal-form').classList.contains('show')");
    await esperar(page, "!!document.querySelector('#modal-campos textarea')");
    // Espera a FOTOGRAFIA da abertura, não só a janela na tela. A classe
    // `show` entra antes do `shown.bs.modal`, e foi nessa fresta que a prova
    // ficou vermelha uma vez em duas: escrevia no textarea, o `shown` chegava
    // depois e retratava o texto como estado inicial — formulário "limpo",
    // clique fora fechando, e a prova medindo a corrida em vez da guarda.
    return esperar(page, 'Modal.retrato !== null', 5000);
  };

  // ── A pergunta de saída (pedido do cliente, 2026-11-03) ────────────────
  // "Quando estou preenchendo e clico fora dele, ele simplesmente fecha o
  // formulário e não salva o conteúdo. Ele deveria solicitar para que seja
  // salvo ou cancelado."
  //
  // As provas medem as quatro metades disto, e a primeira é a que impede o
  // remédio de virar doença: formulário VAZIO continua fechando no clique
  // fora, como sempre fez. Uma janela que pergunta toda vez é uma janela que
  // se aprende a despachar sem ler.
  const estadoSaida = () => page.evaluate(() => ({
    aberto: document.getElementById('modal-form').classList.contains('show'),
    perguntando: !document.getElementById('modal-sair').classList.contains('d-none'),
    sujo: Modal.sujo(),
  }));
  // O ponto de "fora" é CALCULADO, não escolhido: no celular a janela ocupa a
  // tela inteira menos uma frestinha, e um x,y fixo acertava o formulário em
  // vez do fundo — a prova passaria a medir um clique dentro dele. Pega-se a
  // borda da janela e clica-se ao lado dela (computador) ou na fresta de cima
  // (celular).
  const clicarFora = async () => {
    const p = await page.evaluate(() => {
      const r = document.querySelector('#modal-form .modal-content').getBoundingClientRect();
      const meio = Math.round(r.left + r.width / 2);
      if (r.left > 20) return { x: 8, y: Math.round(r.top + r.height / 2) };
      if (r.top > 3) return { x: meio, y: Math.max(1, Math.round(r.top / 2)) };
      return { x: meio, y: Math.min(window.innerHeight - 2, Math.round(r.bottom + 2)) };
    });
    await page.mouse.click(p.x, p.y);
    await new Promise((r) => setTimeout(r, 500));
  };

  await abrir();
  await clicarFora();
  const limpo = await estadoSaida();
  t(`${l} sem nada escrito, clicar fora fecha como sempre`,
    !limpo.aberto && !limpo.perguntando, JSON.stringify(limpo));

  await abrir();
  await page.evaluate(() => {
    const t2 = document.querySelector('#modal-campos textarea');
    t2.value = 'Texto que não pode sumir';
    t2.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await clicarFora();
  const pergunta = await estadoSaida();
  t(`${l} com texto escrito, clicar fora PERGUNTA em vez de fechar`,
    pergunta.aberto && pergunta.perguntando && pergunta.sujo, JSON.stringify(pergunta));

  await page.click('#modal-sair-voltar');
  await new Promise((r) => setTimeout(r, 300));
  const voltouTexto = await page.evaluate(() =>
    document.querySelector('#modal-campos textarea').value);
  const depoisDeVoltar = await estadoSaida();
  t(`${l} "Continuar editando" devolve o formulário com o texto intacto`,
    depoisDeVoltar.aberto && !depoisDeVoltar.perguntando
    && voltouTexto === 'Texto que não pode sumir', JSON.stringify({ ...depoisDeVoltar, voltouTexto }));

  // O Esc entra pelo mesmo caminho. Ele só chega ao modal com o foco DENTRO
  // dele — por isso "Continuar editando" devolve o foco ao formulário, e por
  // isso esta prova vem logo depois dela: sem aquilo, o Esc aqui não faria
  // nada e a pessoa fecharia a janela na segunda tentativa, perdendo tudo.
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 400));
  const porEsc = await estadoSaida();
  t(`${l} o Esc também pergunta`,
    porEsc.aberto && porEsc.perguntando, JSON.stringify(porEsc));

  await page.click('#modal-sair-descartar');
  await new Promise((r) => setTimeout(r, 500));
  const descartou = await estadoSaida();
  t(`${l} "Descartar" fecha de verdade`,
    !descartou.aberto && !descartou.perguntando, JSON.stringify(descartou));

  // Fechar POR CÓDIGO não é barrado: é o caminho do próprio sistema (e desta
  // bateria), e travá-lo deixaria janela presa na tela depois de salvar.
  await abrir();
  await page.evaluate(() => {
    const t2 = document.querySelector('#modal-campos textarea');
    t2.value = 'Outro texto';
    t2.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // A janela precisa ter ASSENTADO antes do `hide()`: o Bootstrap ignora um
  // pedido de fechar enquanto a abertura ainda está em transição, e a prova
  // mediria a transição em vez da guarda. Foi assim que ela ficou vermelha uma
  // vez em três execuções — o defeito era do teste, não da tela.
  await esperar(page, "document.body.classList.contains('modal-open')", 5000);
  await new Promise((r) => setTimeout(r, 250));
  await page.evaluate(() => Modal.bsModal.hide());
  await esperar(page,
    "!document.getElementById('modal-form').classList.contains('show')", 5000);
  const porCodigo = await estadoSaida();
  t(`${l} fechar por código continua fechando na hora`,
    !porCodigo.aberto && !porCodigo.perguntando, JSON.stringify(porCodigo));

  // O outro lado da corrida acima, agora como regra da tela e não do teste:
  // quem digitou ANTES da fotografia sair não tem retrato com que comparar, e
  // aí a resposta é perguntar. Sem isto, o teclado rápido (ou o preenchimento
  // automático do navegador) cairia no único caminho em que o clique fora
  // leva o texto calado — o defeito que o cliente relatou.
  await abrir();
  await page.evaluate(() => { Modal.retrato = null; Modal.tocado = true; });
  await clicarFora();
  const semRetrato = await estadoSaida();
  t(`${l} mexido antes da fotografia, a janela pergunta em vez de fechar`,
    semRetrato.aberto && semRetrato.perguntando, JSON.stringify(semRetrato));
  await page.click('#modal-sair-descartar');
  await esperar(page,
    "!document.getElementById('modal-form').classList.contains('show')", 5000);
}

/**
 * O DIAGNÓSTICO SÓ LEITURA (pedido do cliente, 2026-11-26): a configuração geral,
 * que só o ADMIN liga, esconde nos cartões da Situação Atual, das Tendências e da
 * SWOT o editar, mover, excluir, plano de ação e novo anexo; os anexos que existem
 * continuam abrindo e o cartão sem anexo perde a opção; o texto fica grande e
 * inteiro; a SWOT ganha numeração. A prova liga, confere e DESLIGA (a chave vale
 * para todos e mudaria as outras provas).
 */
async function provasModoApresentacao(page) {
  const l = 'Diagnóstico só leitura:';
  const cfg = (v) => page.evaluate(async (x) => {
    App.sessao.configuracoes = await App.api('/api/configuracoes', { chave: 'diagnostico_somente_leitura', valor: x });
    App.aplicarConfiguracoes();
    return App.sessao.configuracoes.diagnostico_somente_leitura;
  }, v);
  const abrir = async (secao) => {
    await page.evaluate((s) => App.mostrarSecao(s), secao);
    await esperar(page, `!!document.querySelector('#secao-${secao} [data-card-fator]')`, 30000);
    await new Promise((r) => setTimeout(r, 800));
  };
  const contar = (secao) => page.evaluate((sec) => {
    const q = (x) => document.querySelectorAll(`#secao-${sec} ${x}`).length;
    const txt = document.querySelector(`#secao-${sec} .texto-fator`);
    return { editar: q('[data-editar]'), mover: q('[data-mover]'), excluir: q('[data-excluir]'),
      plano: q('[data-plano-acao]'), novoAnexo: q('[data-novo-anexo]'), editarAnexo: q('[data-editar-anexo]'),
      alca: q('.alca-ordenar, [data-alca]'), numeros: q('[data-numero-swot]'),
      expansoresVazios: [...document.querySelectorAll(`#secao-${sec} [data-anexos-resumo]`)].filter((x) => /nenhum ainda/.test(x.textContent)).length,
      fonte: txt ? parseFloat(getComputedStyle(txt).fontSize) : 0 };
  }, secao);
  // A coluna Desafio da DRE (cliente, 2026-11-26: "quando esta opção estiver acionada
  // tbm oculte a coluna de desafio da DRE"): com os dados REAIS de um negócio — o
  // ADMIN recebe `desafio_linhas` —, a regra da tela decide se a coluna aparece.
  const colunaDesafio = () => page.evaluate(async () => {
    const neg = (App.sessao.negocios || [])[0];
    const d = await App.api(`/api/projecao?negocio_id=${neg.id}`);
    return { linhas: (d.desafio_linhas || []).length, coluna: SecaoProjecao.temColunaDesafio(d),
      proposta: d.pode_comparar_proposta, seletor: SecaoProjecao.seletorBlocoVisao(d) !== '' };
  });
  try {
    t(`${l} o ADMIN liga a configuração`, (await cfg(1)) === true);
    const dLigado = await colunaDesafio();
    t(`${l} a DRE fica sem a coluna Desafio (os valores continuam no servidor)`,
      dLigado.linhas > 0 && dLigado.coluna === false, JSON.stringify(dLigado));
    t(`${l} e o quadro do ano sem o "Comparar com: Proposta" (o servidor nem manda as propostas)`,
      dLigado.proposta === false && dLigado.seletor === false, JSON.stringify(dLigado));
    // A sub-opção "mostrar as análises" (cliente, 2026-11-27): com o modo ligado, o
    // ADMIN volta a ver coluna Desafio e "Comparar com"; no Corporativo a coluna vem
    // SOMADA e sem campo (só leitura).
    const sub = (v) => page.evaluate(async (x) => {
      App.sessao.configuracoes = await App.api('/api/configuracoes', { chave: 'apresentacao_mostra_analises', valor: x });
      return App.sessao.configuracoes.apresentacao_mostra_analises;
    }, v);
    try {
      t(`${l} o ADMIN marca "mostrar as análises" dentro do modo`, (await sub(1)) === true);
      const dSub = await colunaDesafio();
      t(`${l} com ela, a coluna Desafio e o "Comparar com" voltam ao ADMIN`,
        dSub.coluna === true && dSub.proposta === true && dSub.seletor === true, JSON.stringify(dSub));
      const corp = await page.evaluate(async () => {
        const d = await App.api('/api/projecao?corporativo=1');
        const tr = document.createElement('tbody');
        const CALC = {};
        tr.innerHTML = (d.desafio_linhas || []).slice(0, 60).map((dl) => {
          const l = (d.linhas || []).find((x) => x.codigo === dl.codigo) || dl;
          return `<tr>${SecaoProjecao.celulaDesafio(d, l, dl, d.desafio_linhas, new Set(), CALC)}</tr>`;
        }).join('');
        return { coluna: SecaoProjecao.temColunaDesafio(d), th: SecaoProjecao.thDesafio(d).includes('soma'),
          linhas: (d.desafio_linhas || []).length, campos: tr.querySelectorAll('input').length };
      });
      t(`${l} no Corporativo a coluna Desafio é a SOMA, sem campo para editar`,
        corp.coluna && corp.th && corp.linhas > 0 && corp.campos === 0, JSON.stringify(corp));
    } finally {
      await sub(0);
    }
    await abrir('cenario');
    const c = await contar('cenario');
    t(`${l} Situação Atual e Tendências sem editar, mover, excluir, plano de ação nem novo anexo`,
      c.editar + c.mover + c.excluir + c.plano + c.novoAnexo + c.editarAnexo === 0, JSON.stringify(c));
    t(`${l} cartão sem anexo não mostra a opção de anexos`, c.expansoresVazios === 0, JSON.stringify(c));
    t(`${l} texto grande (≥ 18 px) para o público`, c.fonte >= 18, JSON.stringify(c));
    await abrir('swot');
    const w = await contar('swot');
    t(`${l} SWOT sem editar, mover, excluir nem plano de ação, e numerada para o apresentador`,
      w.editar + w.mover + w.excluir + w.plano === 0 && w.numeros > 0 && w.fonte >= 18, JSON.stringify(w));
  } finally {
    t(`${l} e desligar devolve tudo`, (await cfg(0)) === false);
  }
  await abrir('swot');
  const volta = await contar('swot');
  t(`${l} desligada, a SWOT volta com os botões e sem a numeração`, volta.editar > 0 && volta.numeros === 0, JSON.stringify(volta));
  const dDesligado = await colunaDesafio();
  t(`${l} desligada, a coluna Desafio volta à DRE do ADMIN`, dDesligado.coluna === true, JSON.stringify(dDesligado));
  t(`${l} desligada, o ADMIN volta a ter o "Comparar com: Proposta"`, dDesligado.proposta === true && dDesligado.seletor === true,
    JSON.stringify(dDesligado));
}

/**
 * "As duas tabelas devem ser o reflexo da DRE" e o Corporativo em blocos (cliente,
 * 2026-11-27): o cartão do negócio com Real + Plan. e Real + realista 2026, os rateios do
 * negócio abertos, a borda azul no passar o mouse e fonte grande; o do Corporativo com as
 * MESMAS cinco colunas de desafio e proposta, zebrado, sem a coluna de PIS + COFINS.
 */
async function provasReflexoDre(page) {
  const l = 'Reflexo da DRE:';
  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  const escolher = async (v) => {
    await page.evaluate((x) => {
      const s = document.querySelector('#projecao-negocio');
      const o = [...s.options].find((y) => (x === 'corp' ? y.value === 'corp' : y.textContent.includes(x)));
      s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true }));
    }, v);
    await esperar(page, v === 'corp' ? "!!document.querySelector('.tabela-desafio-corp')"
      : "!!document.querySelector('.tabela-desafio [data-col-2026]') && !document.querySelector('.tabela-desafio-corp')", 40000);
    await page.evaluate(() => { const d = document.querySelector('details.painel-desafio'); if (d) d.open = true; });
  };
  await escolher('AGROPEC');
  const n = await page.evaluate(() => {
    const num = (s) => Number(String(s || '').replace(/[^\d,-]/g, '').replace(',', '.'));
    const cel = (k, col) => document.querySelector(`.tabela-desafio tr[data-desafio="${k}"] td[data-col-2026="${col}"]`)?.textContent;
    const d = SecaoProjecao.dados;
    const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
    const partes = ['rateio_matriz', 'rateio_financeiro', 'rateio_corporativo']
      .reduce((x, k) => x + num(cel(k, 'real_plan') || '0'), 0);
    const tab = document.querySelector('.tabela-desafio');
    return {
      th: [...tab.querySelectorAll('thead th')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()),
      rbPlan: cel('receita_bruta', 'real_plan'), rbQuadro: fmt(d.visao_ano['1'].real_plan),
      rlPlan: cel('resultado', 'real_plan'), rlQuadro: fmt(d.visao_ano['18'].real_plan),
      rateios: num(cel('rateios_negocio', 'real_plan')), partes,
      temFin: !!document.querySelector('.tabela-desafio tr[data-desafio="rateio_financeiro"]'),
      temCorp: !!document.querySelector('.tabela-desafio tr[data-desafio="rateio_corporativo"]'),
      fonte: parseFloat(getComputedStyle(tab).fontSize),
    };
  });
  t(`${l} o cartão do negócio tem Real + Plan. 2026 e Real + realista 2026 antes de Desafio, Proposta e Diferença`,
    /^Real \+ Plan\.\s*2026/.test(n.th[1] || '') && /^Real \+ realista\s*2026/.test(n.th[2] || '') && /^Desafio/.test(n.th[3] || '')
      && /^Proposta/.test(n.th[4] || '') && /^Diferença/.test(n.th[5] || ''), n.th.join(' | '));
  t(`${l} e essas colunas são as do quadro do ano (receita bruta sem o PIS/COFINS e resultado líquido)`,
    n.rbPlan === n.rbQuadro && n.rlPlan === n.rlQuadro, JSON.stringify(n));
  t(`${l} os rateios do negócio abertos (financeiros e corporativos) somam a linha 12`,
    n.temFin && n.temCorp && Math.abs(n.partes - n.rateios) <= 5, `${n.partes} × ${n.rateios}`);
  // 1,2rem desde o padrão da Projeção (2026-11-27): o cartão desceu de 1,3rem para ficar igual aos outros.
  t(`${l} fonte grande no cartão (≥ 19 px)`, n.fonte >= 19, String(n.fonte));
  const linha = page.locator('.tabela-desafio tr[data-desafio="receita_liquida"] td').nth(1);
  await linha.hover();
  const borda = await linha.evaluate((c) => getComputedStyle(c).boxShadow);
  t(`${l} passar o mouse circula a linha com a borda verde do padrão`, /0, 163, 86/.test(borda), borda);
  // "Comparar a proposta com" (cliente, 2026-11-27): desafio, real + realista ou real + plan.,
  // com a diferença em R$ e a variação em %; os rateios abertos em itálico.
  const italico = await page.evaluate(() => getComputedStyle(document.querySelector('.tabela-desafio tr[data-desafio="rateio_financeiro"] td')).fontStyle);
  t(`${l} os rateios abertos ficam em itálico`, italico === 'italic', italico);
  const comparar = async (modo) => {
    await page.click(`[data-desafio-comparar="${modo}"]`);
    await page.waitForTimeout(300);
    return page.evaluate((m) => {
      const num = (s) => Number(String(s || '').replace(/[^\d,-]/g, '').replace(',', '.'));
      const tr = document.querySelector('.tabela-desafio tr[data-desafio="resultado"]');
      const base = m === 'desafio' ? tr.querySelector('.coluna-desafio-cartao') : tr.querySelector(`[data-col-2026="${m}"]`);
      const prop = num(tr.children[4].textContent);
      return {
        ativo: document.querySelector('[data-desafio-comparar][aria-pressed="true"]')?.dataset.desafioComparar,
        th: document.querySelector('[data-desafio-dif-th]')?.textContent.replace(/\s+/g, ' ').trim(),
        destacada: base.classList.contains('coluna-comparada'),
        // As DUAS colunas comparadas sempre destacadas (2026-11-27): a Proposta em verde-claro.
        proposta: getComputedStyle(tr.children[4]).backgroundColor, comparada: getComputedStyle(base).backgroundColor,
        dif: num(tr.querySelector('[data-desafio-dif]').textContent), difCalc: prop - num(base.textContent),
        var: tr.querySelector('[data-desafio-var]').textContent.trim(), base: num(base.textContent),
      };
    }, modo);
  };
  for (const [modo, nome] of [['realista', 'real \\+ realista 2026'], ['real_plan', 'real \\+ plan\\. 2026'], ['desafio', 'desafio 2027']]) {
    const r = await comparar(modo);
    // Duas casas desde 2026-12-01 ("tudo que for um percentual, transforme com 2 casas decimais").
    const pctEsperado = (r.difCalc / Math.abs(r.base) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    t(`${l} comparar com ${modo}: o botão ativo, a coluna em destaque, a diferença = proposta − ela e a variação em %`,
      r.ativo === modo && new RegExp(`proposta − ${nome}`).test(r.th || '') && r.destacada && Math.abs(r.dif - r.difCalc) <= 1
        && r.proposta === 'rgb(227, 244, 234)' && r.comparada === 'rgb(255, 241, 201)'
        && r.var.replace(/^\+/, '') === `${pctEsperado}%`, JSON.stringify({ ...r, pctEsperado }));
  }

  await escolher('corp');
  const c = await page.evaluate(() => {
    const tab = document.querySelector('.tabela-desafio-corp');
    const ths = (sel) => [...tab.querySelectorAll(sel)].map((x) => x.textContent.replace(/\s+/g, ' ').trim());
    const num = (s) => Number(String(s || '').replace(/[^\d,-]/g, '').replace(',', '.'));
    const tot = (k) => tab.querySelector(`[data-negocio-desafio="total"] [data-col="${k}"]`);
    const linhas = [...tab.querySelectorAll('tbody tr[data-negocio-desafio]:not([data-negocio-desafio="total"])')];
    return {
      blocos: ths('thead tr.cabeca-bloco th'),
      cols: ths('thead tr:not(.cabeca-bloco) th'),
      dif: num(tot('diferenca')?.textContent),
      difCalc: num(tot('proposta-resultado')?.firstChild?.textContent) - num(tot('desafio-resultado')?.firstChild?.textContent),
      zebra: getComputedStyle(linhas[1].children[1]).backgroundColor,
      liso: getComputedStyle(linhas[0].children[1]).backgroundColor,
      margem: !!tot('proposta-resultado')?.querySelector('.margem-sub'),
      cabe: tab.closest('.table-responsive').scrollWidth <= tab.closest('.table-responsive').clientWidth + 1,
    };
  });
  const cinco = ['Receita bruta', 'Receita líquida', 'Despesas operacionais', 'Resultado do negócio (14)', 'Resultado líquido'];
  t(`${l} Corporativo: blocos "Desafio" e "Proposta" com as MESMAS cinco colunas, sem a de PIS + COFINS`,
    /^Desafio 2027$/.test(c.blocos[1] || '') && /^Proposta 2027$/.test(c.blocos[2] || '')
      && JSON.stringify(c.cols.slice(1, 6)) === JSON.stringify(cinco) && JSON.stringify(c.cols.slice(6, 11)) === JSON.stringify(cinco)
      && !c.cols.some((x) => /PIS/.test(x)), JSON.stringify(c));
  t(`${l} Corporativo: a diferença é o resultado líquido da proposta − o do desafio, com a margem embaixo do resultado`,
    Math.abs(c.dif - c.difCalc) <= 1 && c.margem, `${c.dif} × ${c.difCalc}`);
  t(`${l} Corporativo: linhas zebradas`, c.zebra === 'rgb(241, 248, 243)' && c.liso !== c.zebra, `${c.zebra} / ${c.liso}`);
}

/**
 * O padrão das tabelas da Projeção de Resultados (cliente, 2026-11-27: "criar um padrão visual
 * para essa tela"; cores da marca, "ficou muito mais amigável"): toda tabela de números da
 * tela — menos a DRE, que é a referência — tem a classe `tabela-padrao`, fonte de 1,2rem
 * (1,05rem nas listas longas), cabeçalho verde-claro, zebra, borda verde ao passar o mouse, e
 * cabe sem rolar de lado na tela de referência (1850 px).
 */
async function provasPadraoProjecao(page) {
  const l = 'Padrão da Projeção:';
  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  const tamanho = page.viewportSize();
  await page.setViewportSize({ width: 1850, height: 1000 });
  const conferir = async (v) => {
    await page.evaluate((x) => {
      const s = document.querySelector('#projecao-negocio');
      const o = [...s.options].find((y) => (x === 'corp' ? y.value === 'corp' : y.textContent.includes(x)));
      s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true }));
    }, v);
    await esperar(page, v === 'corp' ? "!!document.querySelector('.tabela-desafio-corp')" : "!!document.querySelector('.tabela-desafio [data-col-2026]') && !document.querySelector('.tabela-desafio-corp')", 40000);
    await page.evaluate(() => document.querySelectorAll('#secao-projecao details.expansor').forEach((d) => { d.open = true; }));
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const tabs = [...document.querySelectorAll('#secao-projecao table')]
        .filter((t) => !t.closest('.tabela-projecao') && t.querySelector('tbody tr') && t.offsetParent !== null);
      const fora = tabs.filter((t) => !t.classList.contains('tabela-padrao')).map((t) => t.className);
      const pad = tabs.filter((t) => t.classList.contains('tabela-padrao'));
      const pequenas = pad.filter((t) => parseFloat(getComputedStyle(t).fontSize) < (t.classList.contains('tabela-detalhe') ? 16.5 : 19)).map((t) => t.className);
      const semFundo = pad.filter((t) => { const th = t.querySelector('thead th'); return th && getComputedStyle(th).backgroundColor === 'rgba(0, 0, 0, 0)'; }).map((t) => t.className);
      const rolam = pad.filter((t) => { const r = t.closest('.table-responsive') || t.parentElement; return r.scrollWidth > r.clientWidth + 1; }).map((t) => t.className);
      return { total: tabs.length, padrao: pad.length, fora, pequenas, semFundo, rolam };
    });
  };
  try {
    for (const v of ['AGROPEC', 'corp']) {
      const r = await conferir(v);
      const onde = v === 'corp' ? 'Corporativo' : 'negócio';
      t(`${l} no ${onde}, toda tabela de números (menos a DRE) segue o padrão`, r.total >= 3 && !r.fora.length, JSON.stringify(r));
      t(`${l} no ${onde}, fonte grande (1,2rem; 1,05rem nas listas longas) e cabeçalho com fundo`,
        !r.pequenas.length && !r.semFundo.length, JSON.stringify(r));
      t(`${l} no ${onde}, nada rola de lado em 1850 px`, !r.rolam.length, JSON.stringify(r.rolam));
    }
    const linha = page.locator('.tabela-desafio-corp tbody tr').nth(1).locator('td').nth(2);
    await linha.hover();
    const c = await linha.evaluate((x) => ({ borda: getComputedStyle(x).boxShadow,
      cab: getComputedStyle(document.querySelector('.tabela-desafio-corp thead tr:not(.cabeca-bloco) th')).backgroundColor }));
    t(`${l} cores da marca: cabeçalho verde-claro e borda verde ao passar o mouse`,
      c.cab === 'rgb(228, 244, 234)' && /0, 163, 86/.test(c.borda), JSON.stringify(c));
    // A DRE também nas cores da marca (cliente, 2026-11-27: "ainda está no background azul
    // clarinho"): zebra verde-clara, borda verde no passar o mouse, coluna Desafio em verde.
    await conferir('AGROPEC');
    const zebra = page.locator('.tabela-projecao tbody tr.linha-zebra:not(.linha-cbs):not(.resultado-negativo)').first().locator('td').nth(1);
    await zebra.scrollIntoViewIfNeeded();
    await zebra.hover();
    const d = await zebra.evaluate((x) => {
      const th = document.querySelector('#secao-projecao .tabela-projecao thead th.coluna-desafio-th');
      const td = document.querySelector('.tabela-projecao tr:not(.linha-cbs):not(.resultado-negativo) > td.celula-desafio-td');
      return { zebra: getComputedStyle(x).backgroundColor, borda: getComputedStyle(x).boxShadow,
        desafioCab: th ? getComputedStyle(th).backgroundColor : null, desafioTd: td ? getComputedStyle(td).backgroundColor : null };
    });
    t(`${l} DRE nas cores da marca: zebra verde-clara, borda verde, coluna Desafio verde (sem o azul)`,
      d.zebra === 'rgb(241, 248, 243)' && /0, 163, 86/.test(d.borda)
      && d.desafioCab === 'rgb(191, 230, 207)' && d.desafioTd === 'rgb(227, 244, 234)', JSON.stringify(d));
    // Volta ao Corporativo, onde a prova terminava antes: as seguintes dependem dele.
    await conferir('corp');
  } finally {
    await page.setViewportSize(tamanho);
  }
}

/**
 * O risquinho do Desafio (cliente, 2026-11-27): borda verde quando o desafio difere da
 * proposta a favor do resultado líquido, vermelha quando contra; só nos campos que se
 * editam (não na CBS informativa, nem nas linhas de %, nem nos totalizadores).
 */
async function provasRisquinhoDesafio(page) {
  const l = 'Risquinho do Desafio:';
  const r = await page.evaluate(() => {
    const S = SecaoProjecao;
    const d = { ano_planejamento: 2027, corporativo: false };
    const cel = (l, dl) => { const t = document.createElement('tr'); t.innerHTML = S.celulaDesafio(d, l, dl, [], new Set(), {}); return t.querySelector('button.celula-desafio') || t.querySelector('td'); };
    // Só onde o negócio alterou a proposta (cliente, 2026-11-29): `proposta_origem` VALOR,
    // PERCENTUAL ou FILIAIS. A proposta por omissão (PROJECAO) não marca.
    const sub = (cod, prop, desf, extra = {}) => cel({ codigo: cod, nivel: 2, proposta: prop, proposta_origem: 'VALOR', ...extra }, { codigo: cod, proposta: desf });
    const cls = (e) => (e.className.match(/desafio-(melhora|piora)/) || [''])[0];
    return {
      receitaMaior: cls(sub('1.1', 1000, 1100)), receitaMenor: cls(sub('1.1', 1000, 900)),
      custoMenor: cls(sub('8.1', -1000, -900)), custoMaior: cls(sub('8.1', -1000, -1100)),
      centavos: cls(sub('8.1', -1000, -1000.4)),
      tituloVerde: sub('8.1', -1000, -900).title,
      cbs: cls(sub('CBS', -50, -80, { informativa: true })),
      total: cls(cel({ codigo: '6', nivel: 1, proposta: -1000 }, { codigo: '6', proposta: -2000 })),
      corporativo: (() => { d.corporativo = true; const e = sub('8.1', -1000, -1100); d.corporativo = false; return e.tagName + cls(e); })(),
      percentual: cls(sub('8.1', -1000, -900, { proposta_origem: 'PERCENTUAL' })),
      filiais: cls(sub('8.1', -1000, -1100, { proposta_origem: 'FILIAIS' })),
      semAlterar: cls(sub('8.1', -1000, -900, { proposta_origem: 'PROJECAO' })),
      premissa: cls(sub('8.5', -1000, -1100, { proposta_origem: 'PREMISSA' })),
    };
  });
  t(`${l} receita acima da proposta = verde; abaixo = vermelho`,
    r.receitaMaior === 'desafio-melhora' && r.receitaMenor === 'desafio-piora', JSON.stringify(r));
  t(`${l} despesa menor (menos negativa) = verde; maior = vermelho`,
    r.custoMenor === 'desafio-melhora' && r.custoMaior === 'desafio-piora', JSON.stringify(r));
  t(`${l} diferença abaixo de R$ 1 não marca, e a dica diz o efeito`,
    r.centavos === '' && /melhora o resultado líquido/.test(r.tituloVerde), JSON.stringify(r));
  t(`${l} CBS informativa, totalizadores e o Corporativo (só leitura) não levam risquinho`,
    r.cbs === '' && r.total === '' && r.corporativo === 'TD', JSON.stringify(r));
  t(`${l} só onde o negócio alterou a proposta (valor, % ou nas filiais); a proposta por omissão não marca`,
    r.percentual === 'desafio-melhora' && r.filiais === 'desafio-piora' && r.semAlterar === '' && r.premissa === '', JSON.stringify(r));
}

/**
 * Os COMENTÁRIOS da coluna Desafio na tela (cliente, 2026-11-29; prévia aprovada): botão
 * direito na célula abre a janela; salvar põe o triângulo no canto; o mouse por cima mostra o
 * balão; o triângulo reabre a janela com o histórico; excluir tira o triângulo. Nenhum número
 * muda. Grava e apaga os próprios comentários (Agropecuárias, conta 8.11).
 */
async function provasComentarioDesafio(page) {
  const l = 'Comentário do Desafio:';
  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  const tamanho = page.viewportSize();
  await page.setViewportSize({ width: 1850, height: 1000 });
  try {
    await page.evaluate(() => {
      const s = document.querySelector('#projecao-negocio');
      s.value = [...s.options].find((o) => o.textContent.includes('AGROPEC')).value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await esperar(page, "!!document.querySelector('td[data-desafio-celula=\"8.11\"]') && !document.querySelector('.tabela-desafio-corp')", 40000);
    const resultado0 = await page.evaluate(() => (SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '18') || {}).proposta);
    await clicarNoCentro(page, 'td[data-desafio-celula="8.11"]', { button: 'right' });
    const abriu = await esperar(page, "!!document.querySelector('#janela-comentario-desafio')", 5000);
    const sub = abriu ? await page.$eval('.jc-sub', (e) => e.textContent) : '';
    t(`${l} o botão direito na célula abre a janela, com o negócio, a conta, o desafio e a proposta`,
      abriu && /AGROPEC/.test(sub) && /8\.11/.test(sub) && /desafio/.test(sub) && /proposta/.test(sub), sub);
    if (!abriu) return;
    await page.fill('#jc-texto', 'Prova: manutenção acima da média das filiais.\nParâmetro: média 2024–2025.');
    await page.click('[data-jc-salvar]');
    await esperar(page, "!document.querySelector('#janela-comentario-desafio') && !!document.querySelector('td[data-desafio-celula=\"8.11\"] .marca-comentario')", 10000);
    const marca = await page.evaluate(() => {
      const td = document.querySelector('td[data-desafio-celula="8.11"]');
      const m = td && td.querySelector('.marca-comentario');
      const st = m ? getComputedStyle(m, '::after') : null;
      return { tem: !!m, cor: st ? st.borderRightColor : null, classe: td ? td.classList.contains('tem-comentario') : false };
    });
    t(`${l} salvar põe o triângulo laranja no canto da célula`, marca.tem && marca.classe && /184, 90, 14/.test(marca.cor || ''), JSON.stringify(marca));
    await page.locator('td[data-desafio-celula="8.11"]').hover();
    const balao = await esperar(page, "!!document.querySelector('.balao-desafio') && document.querySelector('.balao-desafio').textContent.includes('média 2024–2025')", 3000);
    t(`${l} passar o mouse mostra o balão com o comentário, o autor e a data`,
      balao && await page.$eval('.balao-desafio', (e) => /Manutenção/.test(e.textContent) && /\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/.test(e.textContent)));
    await page.mouse.move(5, 5);
    await clicarNoCentro(page, 'td[data-desafio-celula="8.11"] .marca-comentario');
    await esperar(page, "!!document.querySelector('#janela-comentario-desafio [data-jc-excluir]')", 5000);
    const hist = await page.$$eval('#janela-comentario-desafio .jc-item', (x) => x.length);
    t(`${l} o triângulo reabre a janela com o histórico`, hist === 1, String(hist));
    page.once('dialog', (dg) => dg.accept());
    await page.click('#janela-comentario-desafio [data-jc-excluir]');
    await esperar(page, "!!document.querySelector('#janela-comentario-desafio [data-jc-vazio]')", 10000);
    await page.click('#janela-comentario-desafio [data-jc-fechar]');
    const depois = await page.evaluate(() => ({
      marca: !!document.querySelector('td[data-desafio-celula="8.11"] .marca-comentario'),
      resultado: (SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '18') || {}).proposta,
    }));
    t(`${l} excluir tira o triângulo, e nenhum número do desafio mudou`,
      !depois.marca && Math.abs(depois.resultado - resultado0) < 0.01, JSON.stringify({ ...depois, resultado0 }));
  } finally {
    await page.evaluate(() => document.getElementById('janela-comentario-desafio')?.remove());
    await page.setViewportSize(tamanho);
  }
}

/**
 * Os APONTAMENTOS do Desafio na tela (cliente, 2026-11-29; prévias aprovadas): a célula abre a
 * janela; marcar um mês no gráfico dá o valor (o quanto passa da mediana dos demais); incluir
 * põe o número na célula, no quadro abaixo da DRE e no resultado; o % considerado se muda na
 * linha; excluir devolve o padrão. E o "ver meses" das oportunidades, com nov–dez do ano
 * anterior na faixa de contexto. Grava e apaga o próprio apontamento (Agropecuárias, 8.5).
 */
/**
 * Abre o formulário do NOVO apontamento na janela aberta: desde 2026-11-30 ele fica atrás do botão
 * "+ Novo apontamento" quando a linha já tem apontamentos (numa linha vazia, já vem aberto).
 */
async function abrirNovoApontamento(page) {
  await esperar(page, "!!document.querySelector('#janela-comentario-desafio [data-ap-novo-abrir], #janela-comentario-desafio [data-ap-form]')", 10000);
  if (await page.$('#janela-comentario-desafio [data-ap-novo-abrir]')) await page.click('#janela-comentario-desafio [data-ap-novo-abrir]');
  await esperar(page, "!!document.querySelector('#janela-comentario-desafio [data-ap-form]')", 10000);
}

/**
 * VISÃO "Distribuição ADM pelo histórico" (cliente, 2026-11-30): a chave acima da DRE redistribui o 16.1
 * pelo % histórico (2026 jan–out da tabela do cliente), só na sessão de quem liga; desligar volta ao oficial.
 */
async function provasAdmHistorico(page) {
  const l = 'ADM pelo histórico:';
  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  await page.evaluate(() => {
    const s = document.querySelector('#projecao-negocio');
    s.value = [...s.options].find((o) => o.textContent.includes('CEREAIS')).value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await esperar(page, "!!document.querySelector('#projecao-adm-historico') && (SecaoProjecao.dados.negocio || {}).cod_negocio !== undefined", 40000);
  const v = () => page.evaluate(() => ({ p: (SecaoProjecao.dados.linhas.find((x) => x.codigo === '16.1') || {}).proposta,
    aviso: !!document.querySelector('.aviso-adm-historico'), chave: !!document.querySelector('#projecao-adm-historico:checked') }));
  const a = await v();
  await page.click('#projecao-adm-historico');
  await esperar(page, "!!document.querySelector('.aviso-adm-historico')", 30000);
  const b = await v();
  const txt = await page.evaluate(() => document.querySelector('.aviso-adm-historico').textContent);
  await page.click('#projecao-adm-historico');
  await esperar(page, "!document.querySelector('.aviso-adm-historico')", 30000);
  const c = await v();
  t(`${l} a chave acima da DRE liga a visão (aviso com os % de 2026, Cereais 21,64%), muda o 16.1 e desligar volta ao oficial`,
    !a.aviso && !a.chave && b.aviso && b.chave && Math.abs(b.p - a.p) > 1 && /Cereais 21,64%/.test(txt) && !c.aviso && Math.abs(c.p - a.p) < 0.01,
    JSON.stringify({ a, b, c }));
}

/**
 * Bloqueio dos lançamentos por negócio (cliente, 2026-12-02; prévia aprovada): o cartão em
 * Cadastros › Configurações, a faixa na Projeção do negócio bloqueado (o ADMIN continua lançando) e
 * "Liberar todos". As recusas do servidor e o gestor só leitura estão em testes/bloqueio_lancamento.php.
 */
async function provasBloqueioLancamento(page) {
  const l = 'Bloqueio de lançamentos:';
  const abrirConfig = async () => {
    await page.evaluate(() => App.mostrarSecao('cadastros'));
    await esperar(page, "[...document.querySelectorAll('a,button')].some((x) => x.textContent.trim() === 'Configurações')", 20000);
    await page.evaluate(() => [...document.querySelectorAll('a,button')].find((x) => x.textContent.trim() === 'Configurações').click());
    await esperar(page, "!!document.querySelector('#cfg-bloqueio-lancamentos [data-bloquear]')", 20000);
  };
  await abrirConfig();
  const cereais = await page.evaluate(() => {
    const tr = [...document.querySelectorAll('[data-bloqueio-negocio]')].find((x) => /^1 - CEREAIS/.test(x.textContent.trim()));
    return tr ? tr.dataset.bloqueioNegocio : null;
  });
  const antes = await page.evaluate(() => ({ chaves: document.querySelectorAll('[data-bloquear]').length,
    marcadas: document.querySelectorAll('[data-bloquear]:checked').length }));
  t(`${l} o cartão nas Configurações lista os negócios ativos com uma chave cada, todos liberados`,
    !!cereais && antes.chaves >= 10 && antes.marcadas === 0, JSON.stringify(antes));
  await page.click(`[data-bloquear="${cereais}"]`);
  await esperar(page, `!!document.querySelector('[data-bloqueio-negocio="${cereais}"] .text-bg-warning')`, 20000);
  const linha = await page.evaluate((c) => document.querySelector(`[data-bloqueio-negocio="${c}"]`).textContent.replace(/\s+/g, ' '), cereais);
  t(`${l} a chave bloqueia os Cereais, com quem e quando`, /Bloqueado/.test(linha) && /Administrador/.test(linha), linha.trim());

  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  await page.evaluate(() => {
    const s = document.querySelector('#projecao-negocio');
    s.value = [...s.options].find((o) => o.textContent.includes('CEREAIS')).value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await esperar(page, "!!document.querySelector('#projecao-bloqueio') && !!document.querySelector('.tabela-projecao tbody input')", 40000);
  const tela = await page.evaluate(() => ({ faixa: document.querySelector('#projecao-bloqueio').textContent.replace(/\s+/g, ' ').trim(),
    campos: document.querySelectorAll('.tabela-projecao tbody input').length }));
  t(`${l} na Projeção dos Cereais o ADMIN vê a faixa e continua com os campos`,
    /bloqueado para lançamentos/.test(tela.faixa) && /Como administrador, você continua lançando/.test(tela.faixa) && tela.campos > 5,
    JSON.stringify(tela));

  await abrirConfig();
  page.once('dialog', (dl) => dl.accept());
  await page.click('[data-bloquear-todos="0"]');
  await esperar(page, "!!document.querySelector('#cfg-bloqueio-lancamentos [data-bloquear]') && !document.querySelector('[data-bloquear]:checked') && /^0 de/.test(document.querySelector('[data-bloqueio-total]').textContent.trim())", 20000);
  const depois = await page.evaluate(() => document.querySelector('[data-bloqueio-total]').textContent.trim());
  t(`${l} "Liberar todos" libera (com confirmação)`, /^0 de \d+ bloqueados$/.test(depois), depois);
}

/**
 * Áreas internas do Corporativo e o backlog no Plano de ação (cliente, 2026-12-05). O que se prova: o Plano de
 * ação de um NEGÓCIO continua sem seletor e sem backlog (a regra do cliente: "isso não deve interferir a maneira
 * como os negócios estão atuando"); no Corporativo o seletor "Plano de trabalho" traz a Direção primeiro e as
 * áreas depois; o plano da Direção segue sem backlog; o da área tem a fila do backlog, com "+ Novo item"; e o
 * cartão de Configurações lista as áreas.
 */
/**
 * Acompanhamento do plano — Fase 1 (cliente, 2026-12-21; prévia aprovada). Monta pela API, no Corporativo,
 * uma escolha com dois indicadores (um abaixo, outro na meta, "menor é melhor") e uma frente com uma ação
 * vencida e sem responsável; confere o menu, o bloco da escolha, a pauta, o filtro da árvore, o link para
 * Metas e o celular. Desfaz tudo no fim e volta o negócio do seletor.
 */
async function provasAcompanhamento(page) {
  const l = 'Acompanhamento:';
  const irPara = (valor) => page.evaluate((v) => {
    const e = document.querySelector('#sel-negocio');
    e.value = v;
    e.dispatchEvent(new Event('change', { bubbles: true }));
  }, valor);
  const original = await page.evaluate(() => document.querySelector('#sel-negocio').value);
  const tamanho = page.viewportSize();
  let massa = null;
  // A seção é esvaziada antes: a varredura geral (SECOES) já a pintou antes da massa existir, e esperar só pelo
  // plano aceitaria essa pintura VELHA — a prova leria "nenhuma escolha ligada" com a massa já gravada.
  // Fecha o formulário esperando a animação de abrir terminar: clicado no meio do "fade", o Bootstrap ignora o
  // fechar e o modal fica por cima da tela (a prova seguinte não consegue clicar em nada).
  const fecharModalForm = async () => {
    await esperar(page, "(() => { const m = document.querySelector('#modal-form'); return m && m.classList.contains('show') && getComputedStyle(m).opacity === '1'; })()", 10000);
    for (let i = 0; i < 3; i++) {
      await page.click('#modal-form .modal-footer [data-bs-dismiss="modal"], #modal-form [data-bs-dismiss="modal"]');
      if (await esperar(page, "!document.querySelector('#modal-form.show') && !document.querySelector('.modal-backdrop')", 5000)) return;
    }
  };
  // A tela abre com os eixos recolhidos (cliente, 2026-12-22); as provas das linhas expandem tudo antes de ler.
  const abrir = async (expandir = true) => {
    await page.evaluate(() => { document.getElementById('secao-acompanhamento').innerHTML = ''; App.mostrarSecao('acompanhamento'); });
    await esperar(page, `(() => { const r = document.querySelector('#secao-acompanhamento .acp');
      return !!r && !!SecaoAcompanhamento.plan && r.dataset.acpPlano == SecaoAcompanhamento.plan.id
        && SecaoAcompanhamento.plan.escopo === 'CORPORATIVO'; })()`, 40000);
    if (expandir && await page.$('[data-acp-todos="abrir"]')) await page.click('[data-acp-todos="abrir"]');
  };
  try {
    await irPara('CORP');
    await esperar(page, "App.contexto.corporativo === true", 20000);
    massa = await page.evaluate(async () => {
      const plan = await App.planejamento();
      const a = await App.api(`/api/acompanhamento?planejamento_id=${plan.id}`);
      // Uma escolha ainda sem indicador e sem frente: as contas abaixo ficam exatas, seja o que for que outras
      // provas tenham ligado às demais.
      const usadas = new Set([...a.indicadores.flatMap((i) => i.cascatas || []), ...a.frentes.map((f) => f.cascata_id)]);
      const esc = a.escolhas.find((e) => e.eixo_id && !usadas.has(e.id));
      if (!esc) return { semCascata: true };
      const ano = a.ano_execucao;
      const ind = async (nome, sentido, meta, real) => {
        const i = await App.api('/api/indicadores', { planejamento_id: plan.id, nome, unidade: 'un', sentido,
          metrica_ancora: 0, horizonte_id: '', cascatas: [String(esc.id)] });
        await App.api(`/api/indicadores/${i.id}/valores`, { planejamento_id: plan.id, tipo: 'META', valores: { [ano]: meta } });
        // No MÊS: no ano em execução o realizado só vale pelos meses (cliente, 2026-12-23).
        await App.api(`/api/indicadores/${i.id}/valores`, { planejamento_id: plan.id, tipo: 'REAL', mes: 1, valores: { [ano]: real } });
        // A confiança é obrigatória: sem ela a pauta ganharia "Confiança pendente (jan)", que tem prova própria adiante.
        await App.api(`/api/indicadores/${i.id}/confianca`, { planejamento_id: plan.id, ano, mes: 1, nivel: 'NO_RITMO' });
        return i.id;
      };
      const i1 = await ind('KPI de prova (acompanhamento) abaixo', 'MAIOR_MELHOR', 100, 90);
      const i2 = await ind('KPI de prova (acompanhamento) na meta', 'MENOR_MELHOR', 50, 40);
      const prj = await App.api('/api/projetos', { planejamento_id: plan.id, tipo: 'ESTRATEGICO',
        titulo: 'Projeto de prova (acompanhamento)', ano, responsavel: 'QA', classificacao: 'NORMAL' });
      const fr = await App.api('/api/iniciativas', { planejamento_id: plan.id, projeto_id: prj.id,
        titulo: 'Frente de prova (acompanhamento)', cascata_id: esc.id });
      const ontem = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
      await App.api('/api/desdobramentos', { planejamento_id: plan.id, projeto_id: prj.id, iniciativa_id: fr.id,
        o_que: 'Ação vencida de prova (acompanhamento)', como: 'x', quem: 'Nome sem usuário (prova)', prioridade: 'MEDIA',
        status: 'EM_ANDAMENTO', progresso: 30, recorrencia: 'DATAS', periodos: [{ data_inicio: '', data_fim: ontem }],
        data_inicio: '', data_fim: ontem });
      return { plan: plan.id, esc: esc.id, eixo: String(esc.eixo_id), i1, i2, prj: prj.id, fr: fr.id };
    });
    if (massa.semCascata) {
      ok.push(`${l} pulada — o Corporativo não tem escolhas da cascata`);
      return;
    }
    await abrir();

    // 1. O menu: primeiro item de Estratégia
    const menu = await page.evaluate(() => [...document.querySelectorAll('#grupo-estrategia [data-secao]')].map((a) => a.dataset.secao));
    t(`${l} é o primeiro item de Estratégia, acima da Cascata`, menu[0] === 'acompanhamento' && menu[1] === 'cascata', menu.join(','));

    // 2. O bloco da escolha: duas leituras, indicadores e frente
    const b = await page.evaluate((m) => {
      const e = document.querySelector(`[data-acp-escolha="${m.esc}"]`);
      if (!e) return null;
      const linha = (id) => { const x = e.querySelector(`[data-acp-indicador="${id}"]`); return x ? x.textContent.replace(/\s+/g, ' ') : ''; };
      return { duas: e.querySelector('.acp-duas').textContent.replace(/\s+/g, ' '), i1: linha(m.i1), i2: linha(m.i2),
        frente: (e.querySelector(`[data-acp-frente="${m.fr}"]`) || {}).textContent?.replace(/\s+/g, ' ') || '' };
    }, massa);
    t(`${l} a escolha mostra "indicadores na meta" e "execução das frentes"`,
      b && /Indicadores na meta\s*1 de 2/.test(b.duas) && /Execução das frentes/.test(b.duas), b ? b.duas : 'sem bloco');
    t(`${l} indicador abaixo: real ÷ meta = 90% e o selo "Abaixo da meta"`, b && /90%/.test(b.i1) && /Abaixo da meta/.test(b.i1), b?.i1);
    t(`${l} "menor é melhor" abaixo da meta fica verde: 80% e "Na meta" (regra de 19/11)`,
      b && /80%/.test(b.i2) && /Na meta/.test(b.i2) && /menor é melhor/.test(b.i2), b?.i2);
    t(`${l} a frente vem como "projeto › frente", com o status do projeto (Atrasado)`,
      b && /Projeto de prova \(acompanhamento\) › Frente de prova/.test(b.frente) && /Atrasado/.test(b.frente), b?.frente);

    // 3. A pauta de atenção nas linhas (cliente, 2026-12-22: "como se fosse mais um item da tabela central") —
    // cada ponto na coluna da linha a que se refere; o que não tem linha vai para a faixa no topo.
    const pauta = await page.evaluate((m) => {
      const celula = (sel) => {
        const c = document.querySelector(`[data-acp-escolha="${m.esc}"] ${sel} > .acp-atencao`);
        return c ? { pontos: [...c.querySelectorAll('[data-acp-ponto]')].map((p) => `${p.dataset.acpPonto}|${p.textContent.trim()}`),
          texto: c.textContent.replace(/\s+/g, ' ').trim(), ultima: c === c.parentElement.lastElementChild } : null;
      };
      const g = document.querySelector('.acp-centro > [data-acp-gerais]');
      const cab = document.querySelector(`[data-acp-escolha="${m.esc}"] .acp-sub-ind`);
      return { i1: celula(`[data-acp-indicador="${m.i1}"]`), i2: celula(`[data-acp-indicador="${m.i2}"]`),
        fr: celula(`[data-acp-frente="${m.fr}"]`), cabecalho: cab ? cab.textContent.replace(/\s+/g, ' ') : '',
        aside: !!document.querySelector('.acp-pauta'),
        gerais: g ? { primeiro: g === g.parentElement.firstElementChild, resumo: g.querySelector('.acp-gerais-cab').textContent.replace(/\s+/g, ' '),
          cores: [...g.querySelectorAll('[data-acp-ponto]')].map((p) => p.dataset.acpPonto),
          linhas: document.querySelectorAll('.acp-centro .acp-atencao [data-acp-ponto]').length } : null };
    }, massa);
    t(`${l} pauta: o indicador abaixo da meta traz o ponto vermelho na última coluna da linha dele`,
      pauta.i1 && pauta.i1.ultima && pauta.i1.pontos[0] === 'vermelho|Abaixo da meta' && /Abrir em Metas/.test(pauta.i1.texto), JSON.stringify(pauta.i1));
    // Fase 2, item 2: fora da meta e sem projeto ligado → "Nenhum projeto o move" (âmbar, depois do vermelho).
    t(`${l} pauta: indicador fora da meta sem projeto ligado ganha "Nenhum projeto o move"`,
      pauta.i1 && pauta.i1.pontos.join() === 'vermelho|Abaixo da meta,ambar|Nenhum projeto o move', JSON.stringify(pauta.i1));
    t(`${l} pauta: o indicador na meta não tem ponto — a coluna mostra só o selo "Na meta"`,
      pauta.i2 && pauta.i2.pontos.length === 0 && /Na meta/.test(pauta.i2.texto), JSON.stringify(pauta.i2));
    t(`${l} pauta: a frente traz a ação atrasada (vermelho) antes da ação sem responsável (âmbar), com o link ao Plano de ação`,
      pauta.fr && pauta.fr.ultima && pauta.fr.pontos.length === 3 && /^vermelho\|1 ação atrasada · \d+ dias?$/.test(pauta.fr.pontos[0])
        && pauta.fr.pontos[1] === 'ambar|1 ação sem responsável' && /Abrir em Plano de ação/.test(pauta.fr.texto), JSON.stringify(pauta.fr));
    t(`${l} pauta: a frente de projeto sem indicador ligado diz quantas sugestões há (os 2 KPIs da escolha)`,
      pauta.fr && pauta.fr.pontos[2] === 'ambar|Projeto sem indicador ligado · 2 sugestões', JSON.stringify(pauta.fr));
    t(`${l} pauta: o cabeçalho das linhas nomeia a coluna "Pauta de atenção"`, /Pauta de atenção/.test(pauta.cabecalho), pauta.cabecalho);
    t(`${l} pauta: não existe mais a coluna da direita`, !pauta.aside);
    // Cartões em TRÊS COLUNAS no computador (cliente, 2026-12-23), com largura pelo conteúdo: 1 quem é + "Movido
    // por" | 2 REAL · META · ATINGIDO + progresso | 3 a pauta. O subtítulo nomeia as três e cada título fica em cima
    // da coluna dele, nas duas listas (indicadores e frentes) — as colunas batem entre as linhas (subgrid).
    const cartao = await page.evaluate((m) => {
      const e = document.querySelector(`[data-acp-escolha="${m.esc}"]`);
      const linha = e.querySelector(`[data-acp-indicador="${m.i1}"]`);
      const fr = e.querySelector(`[data-acp-frente="${m.fr}"]`);
      const rotulos = [...linha.querySelectorAll('.acp-nums .rt')].map((x) => x.textContent.trim());
      const esq = (x) => x.getBoundingClientRect().left;
      const cabI = [...e.querySelectorAll('.acp-sub-ind > span')];
      const cabF = [...e.querySelectorAll('.acp-sub-fr > span')];
      const colsI = [...linha.children].map(esq);
      const colsF = [...fr.children].map(esq);
      const outra = [...e.querySelectorAll('[data-acp-indicador]')].find((x) => x !== linha);
      return { rotulos, titulos: [...cabI, ...cabF].map((x) => x.textContent.replace(/\d+$/, '').trim()),
        colunas: linha.children.length, col1: !!linha.querySelector('.acp-ident [data-acp-movido]'),
        col2: !!linha.querySelector('.acp-medida [data-acp-prog]') && !!fr.querySelector('.acp-medida .acp-exec'),
        desvioI: Math.round(Math.max(Math.abs(esq(cabI[1]) - colsI[1]), Math.abs(esq(cabI[2]) - colsI[2]))),
        desvioF: Math.round(Math.max(Math.abs(esq(cabF[1]) - colsF[1]), Math.abs(esq(cabF[2]) - colsF[2]))),
        entreLinhas: outra ? Math.round(Math.abs(esq(outra.children[2]) - colsI[2])) : 0,
        entreListas: Math.round(Math.abs(colsI[2] - colsF[2])) };
    }, massa);
    t(`${l} cartão: três colunas — quem é com "Movido por", REAL · META · ATINGIDO com o progresso, e a pauta`,
      cartao.colunas === 3 && cartao.rotulos.join('|') === 'Real|Meta|Atingido' && cartao.col1 && cartao.col2, JSON.stringify(cartao));
    t(`${l} cartão: o subtítulo nomeia as três colunas e cada título fica em cima da dele, nas duas listas e entre as linhas`,
      /Números e progresso/.test(cartao.titulos[1]) && /Pauta de atenção/.test(cartao.titulos[2]) && /Execução/.test(cartao.titulos[4])
        && cartao.desvioI <= 18 && cartao.desvioF <= 18 && cartao.entreLinhas <= 1 && cartao.entreListas <= 1, JSON.stringify(cartao));
    // Larguras (cliente, 2026-12-23): a pauta termina na borda direita com a largura do texto; o que sobra é da 1ª
    // coluna. Medido em duas larguras de janela da mesma faixa: só a 1ª cresce. Sem espaço, a pauta desce.
    const larguras = async (w) => {
      await page.setViewportSize({ width: w, height: tamanho.height });
      return page.evaluate((m) => {
        const linha = document.querySelector(`[data-acp-indicador="${m.i1}"]`);
        const r = [...linha.children].map((c) => c.getBoundingClientRect());
        return { cols: r.map((x) => Math.round(x.width)), folga: Math.round(linha.getBoundingClientRect().right - r[2].right),
          embaixo: r[2].top >= Math.max(r[0].bottom, r[1].bottom) - 1, larg: document.documentElement.scrollWidth <= window.innerWidth };
      }, massa);
    };
    const [larg0, larg1, estreita] = [await larguras(1480), await larguras(1580), await larguras(1000)];
    await page.setViewportSize(tamanho);
    t(`${l} cartão: a pauta encosta na borda direita com a largura do texto, e o espaço extra vai só para a 1ª coluna`,
      larg0.folga <= 2 && larg1.folga <= 2 && larg1.cols[0] - larg0.cols[0] >= 60 && Math.abs(larg1.cols[1] - larg0.cols[1]) <= 1
        && Math.abs(larg1.cols[2] - larg0.cols[2]) <= 1, JSON.stringify([larg0, larg1]));
    t(`${l} cartão: em janela estreita ficam duas colunas e a pauta desce, sem rolagem lateral`,
      estreita.embaixo && estreita.larg, JSON.stringify(estreita));
    const ORDEM = ['vermelho', 'ambar', 'cinza'];
    t(`${l} pauta: os pontos gerais ficam numa faixa no topo do centro, em ordem (vermelho, âmbar, cinza)`,
      pauta.gerais && pauta.gerais.primeiro
        && pauta.gerais.cores.join() === [...pauta.gerais.cores].sort((x, y) => ORDEM.indexOf(x) - ORDEM.indexOf(y)).join(),
      JSON.stringify(pauta.gerais));
    t(`${l} pauta: o resumo da faixa conta os pontos que estão nas linhas`,
      pauta.gerais && pauta.gerais.linhas >= 3
        && new RegExp(`^Pauta de atenção\\s*${pauta.gerais.linhas} pontos estão nas linhas abaixo`).test(pauta.gerais.resumo.trim()),
      pauta.gerais?.resumo);

    // 3b. Valor inicial e progresso (Fase 2, item 1 — cliente, 2026-12-22, prévia aprovada). O KPI "abaixo" ganha
    // inicial 50 (meta 100, real 90): (90 − 50) ÷ (100 − 50) = 80%. O "na meta" fica sem valor inicial.
    await page.evaluate(async (m) => {
      await App.api(`/api/indicadores/${m.i1}`, { planejamento_id: m.plan, nome: 'KPI de prova (acompanhamento) abaixo', unidade: 'un',
        sentido: 'MAIOR_MELHOR', agregacao: 'SOMA', metrica_ancora: 0, horizonte_id: '', cascatas: [String(m.esc)],
        valor_inicial: 50, valor_inicial_ref: 'real de 2026' });
    }, massa);
    await abrir();
    const prog = await page.evaluate((m) => {
      const linha = (id) => document.querySelector(`[data-acp-escolha="${m.esc}"] [data-acp-indicador="${id}"] [data-acp-prog]`);
      const e = document.querySelector(`[data-acp-escolha="${m.esc}"] [data-acp-progresso-escolha]`);
      return { i1: linha(m.i1)?.dataset.acpProg, t1: linha(m.i1)?.textContent.replace(/\s+/g, ' ').trim(),
        i2: linha(m.i2)?.dataset.acpProg, t2: linha(m.i2)?.textContent.replace(/\s+/g, ' ').trim(),
        esc: e ? e.textContent.replace(/\s+/g, ' ').trim() : '' };
    }, massa);
    t(`${l} progresso: inicial 50, real 90, meta 100 → a barra "do valor inicial à meta" marca 80%`,
      prog.i1 === '80' && /80%/.test(prog.t1) && /inicial 50 \(real de 2026\) → real 90 → meta 100/.test(prog.t1), JSON.stringify(prog));
    t(`${l} progresso: o indicador sem valor inicial pede que se defina em Metas`,
      prog.i2 === 'sem' && /sem valor inicial: defina em Metas/.test(prog.t2), JSON.stringify(prog));
    t(`${l} progresso: a escolha mostra a média só dos que têm valor inicial, e diz quantos faltam`,
      /Progresso dos indicadores\s*80%\s*média de 1 de 2 \(1 sem valor inicial\)/.test(prog.esc), prog.esc);
    // O formulário de Metas tem os dois campos e mostra o valor gravado.
    await page.evaluate(() => App.mostrarSecao('metas'));
    await esperar(page, `!!document.querySelector('#secao-metas [data-editar="${massa.i1}"]')`, 20000);
    await page.click(`#secao-metas [data-editar="${massa.i1}"]`);
    await esperar(page, "!!document.querySelector('#campo-valor_inicial')", 10000);
    const form = await page.evaluate(() => ({ v: document.querySelector('#campo-valor_inicial').value,
      ref: document.querySelector('#campo-valor_inicial_ref').value }));
    t(`${l} progresso: Editar indicador traz o valor inicial e a referência gravados`, /^50(,0+)?$/.test(form.v) && form.ref === 'real de 2026',
      JSON.stringify(form));
    await fecharModalForm();
    await abrir();

    // 3c. Vínculo projeto → indicador (Fase 2, item 2 — cliente, 2026-12-22, prévia aprovada): no Editar projeto,
    // as 2 sugestões da escolha; Confirmar uma (com contribuição), Dispensar a outra; o Acompanhamento mostra os chips
    // e os pontos "sem indicador"/"nenhum projeto" somem.
    await page.evaluate(() => App.mostrarSecao('projetos'));
    await esperar(page, '!!document.querySelector("#btn-novo-proj")', 20000);
    await page.evaluate(async (m) => {
      const lista = await App.api(`/api/projetos?planejamento_id=${m.plan}`);
      const projetos = lista.projetos || lista;
      SecaoProjetos.modalProjeto(projetos.find((p) => Number(p.id) === m.prj), projetos);
    }, massa);
    await esperar(page, `document.querySelectorAll('[data-proj-indicadores] [data-proj-sugestao]').length === 2`, 15000);
    t(`${l} vínculo: Editar projeto traz as 2 sugestões da escolha, com o motivo`,
      await page.evaluate(() => /executa a escolha/.test(document.querySelector('[data-proj-indicadores]').textContent)));
    await page.click(`[data-proj-sugestao="${massa.i1}"] [data-proj-acao="ligar"]`);
    await esperar(page, `!!document.querySelector('[data-proj-ligado="${massa.i1}"]')`, 10000);
    await page.fill(`[data-proj-contrib="${massa.i1}"]`, '+10 un');
    await page.dispatchEvent(`[data-proj-contrib="${massa.i1}"]`, 'change');
    await page.click(`[data-proj-sugestao="${massa.i2}"] [data-proj-acao="dispensar"]`);
    await esperar(page, `!document.querySelector('[data-proj-sugestao]')`, 10000);
    const vinc = await page.evaluate(async (m) => (await App.api(`/api/projetos/${m.prj}/indicadores?planejamento_id=${m.plan}`)), massa);
    t(`${l} vínculo: Confirmar liga (com a contribuição) e Dispensar some com a sugestão, gravando na hora`,
      vinc.ligados.length === 1 && vinc.ligados[0].indicador_id === massa.i1 && vinc.ligados[0].contribuicao === '+10 un'
        && vinc.sugestoes.length === 0, JSON.stringify(vinc.ligados));
    await fecharModalForm();
    await abrir();
    const chips = await page.evaluate((m) => {
      const e = document.querySelector(`[data-acp-escolha="${m.esc}"]`);
      const t = (sel) => (e.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
      const pontos = (sel) => [...e.querySelectorAll(`${sel} > .acp-atencao [data-acp-ponto]`)].map((p) => p.textContent.trim());
      return { movido: t(`[data-acp-indicador="${m.i1}"] [data-acp-movido]`), move: t(`[data-acp-frente="${m.fr}"] [data-acp-move]`),
        pI1: pontos(`[data-acp-indicador="${m.i1}"]`), pFr: pontos(`[data-acp-frente="${m.fr}"]`) };
    }, massa);
    t(`${l} vínculo: o indicador mostra "Movido por" o projeto, e a frente mostra "Pretende mover" o indicador`,
      /Movido por\s*⚑ Projeto de prova \(acompanhamento\) · \+10 un/.test(chips.movido)
        && /Pretende mover\s*◎ KPI de prova \(acompanhamento\) abaixo · \+10 un/.test(chips.move), JSON.stringify(chips));
    t(`${l} vínculo: com o projeto ligado, somem "Nenhum projeto o move" e "Projeto sem indicador ligado"`,
      !chips.pI1.some((x) => /Nenhum projeto/.test(x)) && !chips.pFr.some((x) => /sem indicador ligado/.test(x)), JSON.stringify(chips));

    // 3d. Confiança (Fase 2, item 3 — cliente, 2026-12-22, prévia aprovada): lançar o real de um mês em Metas abre a
    // faixa "qual a confiança…"; Em risco + comentário grava, o selo aparece, o histórico abre, e o Acompanhamento
    // mostra o selo, o comentário e "Confiança: em risco" na pauta. O real de prova do mês é apagado depois.
    // A seção é esvaziada antes: a visita anterior a Metas deixou a tabela pintada, e o recarregar que chega depois
    // apagaria a faixa recém-aberta.
    await page.evaluate(() => { document.getElementById('secao-metas').innerHTML = ''; App.mostrarSecao('metas'); });
    await esperar(page, `!!document.querySelector('#secao-metas input[data-ind="${massa.i1}"][data-tipo="REAL"][data-mes="1"]')`, 20000);
    const mesConf = await page.evaluate(async (m) => {
      const inp = document.querySelector(`#secao-metas input[data-ind="${m.i1}"][data-tipo="REAL"][data-mes="1"]`);
      inp.value = '95';
      await SecaoMetas.gravarCelula(inp);
      return { ano: Number(inp.dataset.ano), faixa: !!document.querySelector(`[data-conf-faixa="${m.i1}"]`) };
    }, massa);
    t(`${l} confiança: lançar o real de um mês em Metas abre a faixa da confiança`, mesConf.faixa, JSON.stringify(mesConf));
    await page.click(`[data-conf-faixa="${massa.i1}"] [data-conf-nivel="EM_RISCO"]`);
    await page.fill(`[data-conf-faixa="${massa.i1}"] [data-conf-comentario]`, 'Tarifa subiu (prova)');
    await page.click(`[data-conf-faixa="${massa.i1}"] [data-conf-salvar]`);
    await esperar(page, `!document.querySelector('[data-conf-faixa="${massa.i1}"]') && !!document.querySelector('#secao-metas [data-conf-selo="${massa.i1}"] .conf-selo')`, 10000);
    const selo = await page.evaluate((m) => document.querySelector(`#secao-metas [data-conf-selo="${m.i1}"]`).textContent.replace(/\s+/g, ' ').trim(), massa);
    t(`${l} confiança: Salvar fecha a faixa e o selo mostra "Em risco · jan"`, /^Em risco · jan\/\d\d · histórico$/.test(selo), selo);
    await page.click(`#secao-metas [data-conf-selo="${massa.i1}"] .conf-selo`);
    await esperar(page, "!!document.querySelector('#modal-form.show')", 10000);
    const hist = await page.evaluate(() => document.querySelector('#modal-campos').textContent.replace(/\s+/g, ' '));
    t(`${l} confiança: o selo abre o histórico com o comentário`, /jan\/\d\d · Em risco/.test(hist) && /Tarifa subiu \(prova\)/.test(hist), hist.slice(0, 160));
    await fecharModalForm();
    await abrir();
    const confAcp = await page.evaluate((m) => {
      const linha = document.querySelector(`[data-acp-escolha="${m.esc}"] [data-acp-indicador="${m.i1}"]`);
      return { selo: linha.querySelector('[data-acp-confianca]')?.textContent.trim() || '',
        com: linha.querySelector('[data-acp-conf-comentario]')?.textContent.trim() || '',
        pauta: [...linha.querySelectorAll('.acp-atencao [data-acp-ponto]')].map((p) => `${p.dataset.acpPonto}|${p.textContent.trim()}`) };
    }, massa);
    t(`${l} confiança: o Acompanhamento mostra o selo, o comentário e "Confiança: em risco (jan)" na pauta`,
      confAcp.selo === 'Em risco · jan' && confAcp.com === '“Tarifa subiu (prova)”' && confAcp.pauta.includes('vermelho|Confiança: em risco (jan)'),
      JSON.stringify(confAcp));
    // Devolve o real do mês ao valor da massa (90), que as provas seguintes leem.
    await page.evaluate(() => { document.getElementById('secao-metas').innerHTML = ''; App.mostrarSecao('metas'); });
    await esperar(page, `!!document.querySelector('#secao-metas input[data-ind="${massa.i1}"][data-tipo="REAL"][data-mes="1"]')`, 20000);
    await page.evaluate(async (m) => {
      const inp = document.querySelector(`#secao-metas input[data-ind="${m.i1}"][data-tipo="REAL"][data-mes="1"]`);
      inp.value = '90';
      await SecaoMetas.gravarCelula(inp);
    }, massa);
    await abrir();

    // Obrigatória (cliente, 2026-12-23): realizado de um mês novo sem confiança declarada entra na pauta.
    const fevereiro = (v) => page.evaluate(async ([m, valor]) => {
      const a = await App.api(`/api/acompanhamento?planejamento_id=${m.plan}`);
      await App.api(`/api/indicadores/${m.i2}/valores`, { planejamento_id: m.plan, tipo: 'REAL', mes: 2, valores: { [a.ano_execucao]: valor } });
    }, [massa, v]);
    const pautaI2 = () => page.evaluate((m) => [...document.querySelectorAll(`[data-acp-indicador="${m.i2}"] .acp-atencao [data-acp-ponto]`)]
      .map((p) => `${p.dataset.acpPonto}|${p.textContent.trim()}`), massa);
    await fevereiro(0);
    await abrir();
    const comFalta = await pautaI2();
    await fevereiro(null);
    await abrir();
    const semFalta = await pautaI2();
    t(`${l} confiança: sem resposta para o último mês lançado, a pauta diz "Confiança pendente (fev)"`,
      comFalta.join() === 'ambar|Confiança pendente (fev)' && semFalta.length === 0, JSON.stringify([comFalta, semFalta]));

    // 4. Os eixos (cliente, 2026-12-22, prévia aprovada): sem a árvore verde; o título do eixo traz a contagem e
    // recolhe/expande; o estado fica no navegador; "Recolher todos"/"Expandir todos"; o título fica fixo ao rolar.
    const cab = (sel) => page.evaluate(([chave, q]) => {
      const b = document.querySelector(`.acp-bloco[data-acp-raia="${chave}"]`);
      return q === 'estado' ? { fechado: b.classList.contains('acp-fechado'), aria: b.querySelector('[data-acp-expandir]').getAttribute('aria-expanded'),
        corpo: getComputedStyle(b.querySelector('.acp-bloco-corpo')).display, guardado: localStorage.getItem('acp.recolhidos') || '' } : null;
    }, [massa.eixo, sel]);
    const eixo = await page.evaluate((m) => {
      const b = document.querySelector(`.acp-bloco[data-acp-raia="${m.eixo}"]`);
      const c = b.querySelector('[data-acp-meta-eixo]');
      return { arvore: !!document.querySelector('.acp-arvore'), meta: c ? c.textContent.replace(/\s+/g, ' ').trim() : '', cor: c ? c.className : '',
        esquerda: c ? c.closest('.acp-cab-esq') !== null : false };
    }, massa);
    t(`${l} eixos: a coluna verde saiu`, !eixo.arvore);
    t(`${l} eixos: o título traz à esquerda a contagem "1/2 indicadores na meta", em âmbar (parte na meta)`,
      eixo.esquerda && /^1\/2 indicadores na meta$/.test(eixo.meta) && /acp-ambar/.test(eixo.cor), JSON.stringify(eixo));
    // Cliente, 2026-12-22: "sempre que trocar de negócio ou abrir deve recolher todos os expanders".
    await abrir(false);
    const aoAbrir = await page.evaluate(() => [...document.querySelectorAll('.acp-bloco[data-acp-raia]')].map((b) => b.classList.contains('acp-fechado')));
    t(`${l} eixos: ao abrir a tela, todos os eixos vêm recolhidos`, aoAbrir.length > 0 && aoAbrir.every(Boolean), JSON.stringify(aoAbrir));
    await page.click(`.acp-bloco[data-acp-raia="${massa.eixo}"] [data-acp-expandir]`);
    const abriu = await cab('estado');
    t(`${l} eixos: clicar no título expande o eixo`, !abriu.fechado && abriu.aria === 'true' && abriu.corpo !== 'none', JSON.stringify(abriu));
    await page.click(`.acp-bloco[data-acp-raia="${massa.eixo}"] [data-acp-expandir]`);
    const fechou = await cab('estado');
    t(`${l} eixos: clicar de novo recolhe, e nada fica guardado no navegador`,
      fechou.fechado && fechou.aria === 'false' && fechou.corpo === 'none' && fechou.guardado === '', JSON.stringify(fechou));
    await page.click(`.acp-bloco[data-acp-raia="${massa.eixo}"] [data-acp-expandir]`);
    await abrir(false);
    const reaberto = await cab('estado');
    t(`${l} eixos: reabrir a tela recolhe de novo o eixo que estava aberto`, reaberto.fechado, JSON.stringify(reaberto));
    // Trocar de negócio e voltar também recolhe (a troca passa pelo mesmo carregar).
    await page.click(`.acp-bloco[data-acp-raia="${massa.eixo}"] [data-acp-expandir]`);
    const outro = await page.evaluate(() => [...document.querySelectorAll('#sel-negocio option')].map((o) => o.value).find((v) => v && v !== 'CORP'));
    if (outro) {
      // Espera a PINTURA do plano novo (`acpPlano`): o plano troca antes de os dados chegarem, e com o servidor ocupado
      // a prova lia a tela do negócio anterior, ainda com o eixo aberto.
      await irPara(outro);
      await esperar(page, `!!SecaoAcompanhamento.plan && SecaoAcompanhamento.plan.escopo !== 'CORPORATIVO' && document.querySelector('#secao-acompanhamento .acp')?.dataset.acpPlano == SecaoAcompanhamento.plan.id`, 30000);
      const noOutro = await page.evaluate(() => [...document.querySelectorAll('.acp-bloco[data-acp-raia]')].every((b) => b.classList.contains('acp-fechado')));
      await irPara('CORP');
      await esperar(page, `!!SecaoAcompanhamento.plan && SecaoAcompanhamento.plan.escopo === 'CORPORATIVO' && !!document.querySelector('#secao-acompanhamento .acp-bloco[data-acp-raia="${massa.eixo}"]') && document.querySelector('#secao-acompanhamento .acp')?.dataset.acpPlano == SecaoAcompanhamento.plan.id`, 30000);
      const deVolta = await cab('estado');
      t(`${l} eixos: trocar de negócio recolhe todos (no outro negócio e ao voltar)`, noOutro && deVolta.fechado, JSON.stringify({ noOutro, deVolta }));
    }
    await page.click('[data-acp-todos="abrir"]');
    await page.click('[data-acp-todos="fechar"]');
    const todos = await page.evaluate(() => [...document.querySelectorAll('.acp-bloco[data-acp-raia]')].map((b) => b.classList.contains('acp-fechado')));
    t(`${l} eixos: "Recolher todos" recolhe todos`, todos.length > 0 && todos.every(Boolean), JSON.stringify(todos));
    await page.click('[data-acp-todos="abrir"]');
    const nenhum = await page.evaluate(() => [...document.querySelectorAll('.acp-bloco[data-acp-raia]')].some((b) => b.classList.contains('acp-fechado')));
    t(`${l} eixos: "Expandir todos" abre todos`, !nenhum);
    const fixo = await page.evaluate((m) => {
      const b = document.querySelector(`.acp-bloco[data-acp-raia="${m.eixo}"]`);
      const topo = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topo-app')) || 52;
      // Com pouca massa a página é curta e não rola até o meio do eixo: um espaçador provisório garante a rolagem.
      const esp = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'height:3000px' }));
      window.scrollTo({ top: b.getBoundingClientRect().top + window.scrollY + Math.min(200, b.offsetHeight / 2), behavior: 'instant' });
      const c = b.querySelector('.acp-bloco-cab').getBoundingClientRect();
      const r = { topo, cab: Math.round(c.top), dentro: b.getBoundingClientRect().bottom > c.bottom };
      esp.remove();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return r;
    }, massa);
    t(`${l} eixos: ao rolar dentro do eixo, o título dele fica fixo logo abaixo da topbar`,
      fixo.dentro && Math.abs(fixo.cab - fixo.topo) <= 2, JSON.stringify(fixo));
    // E logo abaixo dele, o subtítulo do grupo que se está lendo (cliente, 2026-12-22): ao rolar dentro das frentes,
    // "Frentes que executam esta escolha" fica fixo encostado no título do eixo.
    const subFixo = await page.evaluate((m) => {
      const g = document.querySelector(`.acp-bloco[data-acp-raia="${m.eixo}"] [data-acp-escolha="${m.esc}"] [data-acp-grupo="fr"]`);
      const esp = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'height:3000px' }));
      const cab = g.closest('.acp-bloco').querySelector('.acp-bloco-cab');
      window.scrollTo({ top: g.getBoundingClientRect().top + window.scrollY - cab.offsetHeight - 52 + 25, behavior: 'instant' });
      const r = { cab: Math.round(cab.getBoundingClientRect().bottom), sub: Math.round(g.querySelector('.acp-sub').getBoundingClientRect().top),
        dentro: g.getBoundingClientRect().bottom > g.querySelector('.acp-sub').getBoundingClientRect().bottom };
      esp.remove();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return r;
    }, massa);
    t(`${l} eixos: ao rolar dentro das frentes, o subtítulo delas fica fixo logo abaixo do título do eixo`,
      subFixo.dentro && Math.abs(subFixo.sub - subFixo.cab) <= 2, JSON.stringify(subFixo));
    // O filtro por eixo continua nos links dos eixos vazios; a volta é "← Plano completo".
    const vazio = await page.$('[data-acp-sem-nada] [data-acp-filtro="raia"]');
    if (vazio) {
      await vazio.click();
      const volta = await page.evaluate(() => ({ blocos: document.querySelectorAll('.acp-centro .acp-bloco[data-acp-raia]').length,
        volta: !!document.querySelector('.acp-barra-eixos [data-acp-filtro="plano"]') }));
      t(`${l} eixos: o link de um eixo vazio mostra só ele, com "← Plano completo" para voltar`, volta.blocos === 1 && volta.volta, JSON.stringify(volta));
      await page.click('.acp-barra-eixos [data-acp-filtro="plano"]');
    }

    // BSC e ficha do indicador (cliente, 2026-12-27, prévia aprovada).
    const bsc = await page.evaluate((m) => ({
      faixas: [...document.querySelectorAll('[data-acp-perspectiva]')].map((x) => x.dataset.acpPerspectiva),
      doEixo: document.querySelector(`.acp-bloco[data-acp-raia="${m.eixo}"]`).closest('[data-acp-perspectiva]')?.dataset.acpPerspectiva,
      esperada: SecaoAcompanhamento.dados.eixos.find((x) => String(x.id) === m.eixo).perspectiva,
      cab: document.querySelector(`.acp-bloco[data-acp-raia="${m.eixo}"]`).closest('[data-acp-perspectiva]')?.querySelector('.acp-persp-cab').textContent.replace(/\s+/g, ' '),
      ficha: document.querySelector(`[data-acp-indicador="${m.i1}"] [data-acp-ficha]`).textContent,
      raias: document.querySelectorAll('.acp-bloco[data-acp-raia]').length,
      unicas: new Set([...document.querySelectorAll('.acp-bloco[data-acp-raia]')].map((x) => x.dataset.acpRaia)).size }), massa);
    t(`${l} BSC: as quatro perspectivas na ordem, com o eixo dentro da dele e cada eixo uma vez só`,
      bsc.faixas.join() === 'FINANCEIRA,CLIENTES,PROCESSOS,APRENDIZADO' && bsc.doEixo === bsc.esperada && bsc.raias === bsc.unicas
        && / de \d+ na meta/.test(bsc.cab), JSON.stringify(bsc));
    t(`${l} ficha: sem responsável no Corporativo, o cartão diz "Sem responsável"`, /Sem responsável/.test(bsc.ficha), bsc.ficha);

    // A ficha pelo formulário de Metas; 90 de 100 com 10% está DENTRO (no limite) e com 5% está FORA.
    const pontosDe = (id) => page.evaluate((i) => {
      const x = document.querySelector(`[data-acp-indicador="${i}"]`);
      return { pontos: [...x.querySelectorAll('[data-acp-ponto]')].map((p) => `${p.dataset.acpPonto}|${p.textContent.trim()}`),
        ficha: x.querySelector('[data-acp-ficha]').textContent, dica: x.querySelector('[data-acp-ficha]').title,
        ambar: x.querySelector('.acp-pct').classList.contains('acp-ambar'), cartao: document.querySelector('[data-acp-cartao="indicadores"]').textContent.replace(/\s+/g, ' ') };
    }, id);
    await page.evaluate(() => App.mostrarSecao('metas'));
    await esperar(page, `!!document.querySelector('#secao-metas [data-editar="${massa.i1}"]')`, 20000);
    await page.evaluate((id) => document.querySelector(`#secao-metas [data-editar="${id}"]`).click(), massa.i1);
    await esperar(page, "!!document.querySelector('#modal-form.show .caixa-ficha #campo-tolerancia')", 15000);
    await page.fill('#campo-tolerancia', '10');
    await page.selectOption('#campo-tipo_medida', 'RESULTADO');
    await page.fill('#campo-fonte', 'Fonte de prova');
    await page.fill('#campo-formula', 'a ÷ b');
    await page.click('#campo-responsavel-alvo');
    await page.fill('.combo-painel:not(.d-none) .combo-pesquisa', 'Responsável de prova');
    await page.keyboard.press('Enter');
    await page.click('#modal-form .modal-footer .btn-verde, #modal-form .modal-footer button[type="submit"]');
    await esperar(page, "!document.querySelector('#modal-form.show')", 15000);
    await abrir();
    const dentro = await pontosDe(massa.i1);
    t(`${l} ficha: preenchida em Metas, 90 de 100 com 10% fica "Dentro da tolerância", em âmbar, com responsável, fonte e fórmula`,
      dentro.pontos.includes('ambar|Dentro da tolerância (10%)') && dentro.ambar && /Responsável: Responsável de prova · fonte: Fonte de prova/.test(dentro.ficha)
        && /resultado.*a ÷ b/.test(dentro.dica) && /1 dentro da tolerância/.test(dentro.cartao), JSON.stringify(dentro));
    const naMeta = await page.evaluate((m) => document.querySelector(`.acp-bloco[data-acp-raia="${m.eixo}"] [data-acp-meta-eixo]`).textContent.trim(), massa);
    const tolerancia = (id, nome, sentido, tol) => page.evaluate(async (a) => {
      await App.api(`/api/indicadores/${a.id}`, { planejamento_id: a.plan, nome: a.nome, unidade: 'un', sentido: a.sentido, metrica_ancora: 0,
        horizonte_id: '', cascatas: [String(a.esc)], tolerancia: a.tol });
    }, { id, nome, sentido, tol, plan: massa.plan, esc: massa.esc });
    await tolerancia(massa.i1, 'KPI de prova (acompanhamento) abaixo', 'MAIOR_MELHOR', 5);
    await abrir();
    const foraTol = await pontosDe(massa.i1);
    const naMeta2 = await page.evaluate((m) => document.querySelector(`.acp-bloco[data-acp-raia="${m.eixo}"] [data-acp-meta-eixo]`).textContent.trim(), massa);
    t(`${l} ficha: com 5% fica "Fora da tolerância", em vermelho; e dentro da tolerância não contou como meta atingida`,
      foraTol.pontos.includes('vermelho|Fora da tolerância (5%)') && !foraTol.ambar && naMeta === naMeta2 && /^1\/2/.test(naMeta), JSON.stringify({ foraTol, naMeta, naMeta2 }));
    const contas = await page.evaluate(() => {
      const d = (sentido, tol, real, meta) => SecaoMetas.dentroDaTolerancia({ sentido, tolerancia: tol },
        { real: { valor: real }, meta: { valor: meta }, janela: null, atingiu: sentido === 'MENOR_MELHOR' ? real <= meta : real >= meta });
      return [d('MAIOR_MELHOR', 5, 17.1, 18), d('MAIOR_MELHOR', 5, 17.09, 18), d('MENOR_MELHOR', 5, 52.5, 50), d('MENOR_MELHOR', 5, 52.6, 50),
        d('MAIOR_MELHOR', 10, -110, -100), d('MAIOR_MELHOR', 10, -111, -100), d('MAIOR_MELHOR', null, 90, 100), d('MAIOR_MELHOR', 5, 100, 100)];
    });
    t(`${l} ficha: a folga é % da meta nos dois sentidos, vale em meta negativa, e sem tolerância ou na meta não se aplica`,
      JSON.stringify(contas) === '[true,false,true,false,true,false,null,null]', JSON.stringify(contas));
    await tolerancia(massa.i1, 'KPI de prova (acompanhamento) abaixo', 'MAIOR_MELHOR', '');

    // A ligação se troca em Cadastros › Eixos, na hora; sem perspectiva nenhuma, a tela volta à de antes.
    await page.evaluate(() => App.mostrarSecao('cadastros'));
    await esperar(page, "!!document.querySelector('#secao-cadastros [data-aba=\"eixos\"]') || [...document.querySelectorAll('#secao-cadastros button, #secao-cadastros a')].some((b) => b.textContent.trim() === 'Eixos')", 15000);
    await page.evaluate(() => [...document.querySelectorAll('#secao-cadastros button, #secao-cadastros a')].find((b) => b.textContent.trim() === 'Eixos').click());
    await esperar(page, `!!document.querySelector('[data-perspectiva="${massa.eixo}"]')`, 15000);
    const outra = bsc.esperada === 'APRENDIZADO' ? 'FINANCEIRA' : 'APRENDIZADO';
    await page.selectOption(`[data-perspectiva="${massa.eixo}"]`, outra);
    await esperar(page, `document.querySelector('[data-perspectiva="${massa.eixo}"]').classList.contains('is-valid')`, 10000);
    await abrir();
    const mudou = await page.evaluate((m) => document.querySelector(`.acp-bloco[data-acp-raia="${m.eixo}"]`).closest('[data-acp-perspectiva]').dataset.acpPerspectiva, massa);
    const semBsc = await page.evaluate(() => {
      const guarda = SecaoAcompanhamento.dados.eixos.map((x) => x.perspectiva);
      SecaoAcompanhamento.dados.eixos.forEach((x) => { x.perspectiva = null; });
      SecaoAcompanhamento.pintar();
      const r = { faixas: document.querySelectorAll('[data-acp-perspectiva]').length, blocos: document.querySelectorAll('.acp-bloco[data-acp-raia]').length };
      SecaoAcompanhamento.dados.eixos.forEach((x, k) => { x.perspectiva = guarda[k]; });
      SecaoAcompanhamento.pintar();
      return r;
    });
    await page.evaluate(async (a) => {
      const e = (await App.api('/api/eixos')).find((x) => String(x.id) === a.eixo);
      await App.api(`/api/eixos/${a.eixo}`, { nome: e.nome, ativo: e.ativo == 1, perspectiva: a.volta });
    }, { eixo: massa.eixo, volta: bsc.esperada });
    t(`${l} BSC: trocar a perspectiva em Cadastros › Eixos grava na hora e muda o eixo de faixa; sem nenhuma, a tela é a de antes`,
      mudou === outra && semBsc.faixas === 0 && semBsc.blocos > 0, JSON.stringify({ mudou, outra, semBsc }));
    await abrir();

    // Renúncia dentro da escolha e subtítulos com a contagem (cliente, 2026-12-22, prévia aprovada).
    const ren = await page.evaluate(async (m) => {
      const a = await App.api(`/api/acompanhamento?planejamento_id=${SecaoAcompanhamento.plan.id}`);
      const blocos = [...document.querySelectorAll('.acp-centro [data-acp-escolha]')];
      const comRen = blocos.filter((b) => (a.escolhas.find((e) => e.id === Number(b.dataset.acpEscolha))?.renuncia || '').trim());
      const e = document.querySelector(`[data-acp-escolha="${m.esc}"]`);
      return { campo: a.escolhas.every((x) => 'renuncia' in x), esperadas: comRen.length,
        pintadas: blocos.filter((b) => b.querySelector('[data-acp-renuncia]')).length,
        dentroDoCab: blocos.every((b) => !b.querySelector('[data-acp-renuncia]') || !!b.querySelector('.acp-esc-cab [data-acp-renuncia]')),
        nInd: e.querySelector('.acp-sub-ind .acp-sub-n')?.textContent, nFr: e.querySelector('.acp-sub-fr .acp-sub-n')?.textContent };
    }, massa);
    t(`${l} a leitura traz a renúncia de cada escolha, e a tela a pinta dentro do bloco de toda escolha que tem renúncia`,
      ren.campo && ren.pintadas === ren.esperadas && ren.dentroDoCab, JSON.stringify(ren));
    t(`${l} os subtítulos mostram a contagem: 2 indicadores e 1 frente`, ren.nInd === '2' && ren.nFr === '1', JSON.stringify(ren));

    // Impedimento do projeto (Fase 2, item 4 — cliente, 2026-12-23): marca à parte do status, com motivo e data.
    const hojeSrv = await page.evaluate(async (m) => (await App.api(`/api/projetos/${m.prj}/impedimento?planejamento_id=${m.plan}`)).hoje, massa);
    await page.evaluate(async (m) => {
      const desde = new Date(Date.parse(`${m.hoje}T12:00:00Z`) - 13 * 864e5).toISOString().slice(0, 10);
      await App.api(`/api/projetos/${m.prj}/impedimento`, { planejamento_id: m.plan, acao: 'marcar', tipo: 'AGUARDANDO',
        motivo: 'Orçamento no Conselho', desde });
    }, { ...massa, hoje: hojeSrv });
    await abrir();
    const imp = await page.evaluate((m) => {
      const fr = document.querySelector(`[data-acp-frente="${m.fr}"]`);
      const selo = fr.querySelector('.acp-medida [data-acp-impedimento]');
      return { selo: selo?.dataset.acpImpedimento, seloTxt: selo?.textContent.trim(), status: !!fr.querySelector('.acp-medida .acp-selo'),
        pontos: [...fr.querySelectorAll('.acp-atencao [data-acp-ponto]')].map((p) => `${p.dataset.acpPonto}|${p.textContent.trim()}`),
        detalhe: fr.querySelector('[data-acp-ponto-detalhe]')?.textContent.trim(),
        cartao: document.querySelector('[data-acp-cartao-impedimento]')?.textContent.trim() };
    }, massa);
    t(`${l} impedimento: a frente mostra "⏳ Aguardando aprovação" ao lado do status, que continua lá`,
      imp.selo === 'AGUARDANDO' && imp.status && /⏳ Aguardando aprovação/.test(imp.seloTxt || ''), JSON.stringify(imp));
    t(`${l} impedimento: a pauta da frente traz "Aguardando aprovação há 13 dias" (âmbar), com o motivo embaixo`,
      imp.pontos.includes('ambar|Aguardando aprovação há 13 dias') && imp.detalhe === 'Orçamento no Conselho', JSON.stringify(imp));
    t(`${l} impedimento: o cartão "Projetos no plano" conta os aguardando aprovação`, /\d+ ⏳ aguardando aprovação/.test(imp.cartao || ''), imp.cartao);
    // No Plano de ação: selo e faixa no cartão do projeto; no formulário, marcar Bloqueado e depois "Nenhum".
    await page.evaluate(() => { document.getElementById('secao-projetos').innerHTML = ''; App.mostrarSecao('projetos'); });
    await esperar(page, `!!document.querySelector('[data-projeto="${massa.prj}"]')`, 30000);
    const cp = await page.evaluate((m) => {
      const c = document.querySelector(`[data-projeto="${m.prj}"]`);
      return { selo: c.querySelector('[data-imp-selo]')?.textContent.trim(), faixa: c.querySelector('[data-imp-faixa]')?.textContent.trim() };
    }, massa);
    t(`${l} impedimento: o cartão do projeto traz o selo com os dias e a faixa com a data e o motivo`,
      /⏳ Aguardando aprovação · há 13 dias/.test(cp.selo || '') && /Aguardando aprovação desde \d\d\/\d\d\/\d{4}: Orçamento no Conselho/.test(cp.faixa || ''),
      JSON.stringify(cp));
    const abrirForm = async () => {
      await page.evaluate((m) => SecaoProjetos.modalProjeto(SecaoProjetos.projetos.find((x) => x.id === m.prj), SecaoProjetos.projetos), massa);
      await esperar(page, "!!document.querySelector('[data-imp-caixa] [data-imp-tipo]')", 15000);
    };
    await abrirForm();
    const f0 = await page.evaluate(() => ({ ativo: document.querySelector('[data-imp-caixa] .imp-op.ativo')?.dataset.impTipo,
      motivo: document.querySelector('[data-imp-motivo]')?.value }));
    t(`${l} impedimento: o formulário abre com "Aguardando aprovação" escolhido e o motivo`,
      f0.ativo === 'AGUARDANDO' && f0.motivo === 'Orçamento no Conselho', JSON.stringify(f0));
    await page.click('[data-imp-tipo="BLOQUEADO"]');
    await page.fill('[data-imp-motivo]', 'Fornecedor sem prazo');
    await page.click('[data-imp-marcar]');
    await esperar(page, "!!document.querySelector('[data-imp-historico]') && !document.querySelector('[data-imp-marcar]')", 10000);
    const f1 = await page.evaluate(async (m) => {
      const r = await App.api(`/api/projetos/${m.prj}/impedimento?planejamento_id=${m.plan}`);
      return { vig: r.vigente?.tipo, motivo: r.vigente?.motivo, hist: r.historico.map((h) => h.tipo).join(),
        tela: document.querySelector('[data-imp-historico]')?.textContent || '' };
    }, massa);
    t(`${l} impedimento: Bloqueado + motivo + "Marcar" grava na hora e leva o Aguardando para o histórico`,
      f1.vig === 'BLOQUEADO' && f1.motivo === 'Fornecedor sem prazo' && f1.hist === 'AGUARDANDO' && /Aguardando aprovação de /.test(f1.tela), JSON.stringify(f1));
    await fecharModalForm();
    t(`${l} impedimento: fechar o formulário refaz o cartão do projeto com "⛔ Bloqueado"`,
      await esperar(page, `!!document.querySelector('[data-projeto="${massa.prj}"] [data-imp-selo="BLOQUEADO"]')`, 20000));
    await abrirForm();
    await page.click('[data-imp-tipo=""]');
    await esperar(page, "document.querySelectorAll('[data-imp-historico] > div').length === 2", 10000);
    const f2 = await page.evaluate(async (m) => {
      const r = await App.api(`/api/projetos/${m.prj}/impedimento?planejamento_id=${m.plan}`);
      return { vig: r.vigente, hist: r.historico.length, campos: !!document.querySelector('[data-imp-motivo]') };
    }, massa);
    t(`${l} impedimento: "Nenhum" encerra a marca (as duas ficam no histórico) e esconde motivo e data`,
      f2.vig === null && f2.hist === 2 && !f2.campos, JSON.stringify(f2));
    await fecharModalForm();
    t(`${l} impedimento: sem marca, o cartão do projeto fica sem selo e sem faixa`,
      await esperar(page, `!!document.querySelector('[data-projeto="${massa.prj}"]') && !document.querySelector('[data-projeto="${massa.prj}"] [data-imp-selo], [data-projeto="${massa.prj}"] [data-imp-faixa]')`, 20000));
    await abrir();

    // 5. "Abrir em Metas" leva à tela de Metas
    await page.click(`[data-acp-indicador="${massa.i1}"] .acp-atencao [data-ir="metas"]`);
    await esperar(page, "!document.querySelector('#secao-metas').classList.contains('d-none')", 15000);
    t(`${l} "Abrir em Metas" leva à tela de Metas`, true);

    // 6. Celular: sem rolagem lateral, os pontos gerais antes dos eixos, sem a árvore; na linha, a pauta desce
    // para baixo do nome, na largura inteira (a regra antiga `.acp-fr > :last-child` a puxava para o lado do nome).
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir();
    const cel = await page.evaluate((m) => {
      const gerais = document.querySelector('[data-acp-gerais]').getBoundingClientRect().top;
      const bloco = document.querySelector('.acp-centro .acp-bloco');
      const fr = document.querySelector(`[data-acp-frente="${m.fr}"]`);
      const nome = fr.firstElementChild.getBoundingClientRect();
      const at = fr.querySelector('.acp-atencao').getBoundingClientRect();
      return { larg: document.documentElement.scrollWidth, janela: window.innerWidth,
        geraisPrimeiro: !bloco || gerais < bloco.getBoundingClientRect().top,
        arvore: document.querySelector('.acp-arvore') ? 'existe' : 'none',
        pautaEmbaixo: at.top >= nome.bottom - 1, pautaLarga: at.width >= fr.getBoundingClientRect().width * 0.8 };
    }, massa);
    t(`${l} [celular] sem rolagem lateral, os pontos gerais antes dos eixos e sem a árvore`,
      cel.larg <= cel.janela && cel.geraisPrimeiro && cel.arvore === 'none', JSON.stringify(cel));
    t(`${l} [celular] na linha da frente, a pauta fica embaixo do nome, na largura inteira`,
      cel.pautaEmbaixo && cel.pautaLarga, JSON.stringify(cel));

    // 7. Tópicos (cliente, 2026-12-22): texto de escolha escrito com "- " vira lista; texto corrido segue texto.
    const top = await page.evaluate(() => ({
      lista: Modal.topicos('- Ampliar a fotovoltaica\n- Reduzir o custo da ração'),
      corrida: Modal.topicos('Programa de eficiência de ração - com energia própria'),
      escapa: Modal.topicos('- a <b>\n- c & d'),
      umaLinha: Modal.topicos('- Primeiro tópico - Segundo tópico'),
    }));
    t(`${l} tópicos: duas linhas com "- " viram uma lista de dois itens`,
      /^<ul class="lista-topicos"><li>Ampliar a fotovoltaica<\/li><li>Reduzir o custo da ração<\/li><\/ul>$/.test(top.lista), top.lista);
    t(`${l} tópicos: um travessão no meio do texto corrido não quebra o texto`,
      top.corrida === 'Programa de eficiência de ração - com energia própria', top.corrida);
    t(`${l} tópicos: o texto do item continua escapado`, top.escapa.includes('&lt;b&gt;') && top.escapa.includes('c &amp; d'), top.escapa);
    t(`${l} tópicos: colado numa linha só, começando por "- ", também vira lista`,
      (top.umaLinha.match(/<li>/g) || []).length === 2, top.umaLinha);
  } finally {
    if (tamanho) await page.setViewportSize(tamanho);
    if (massa && !massa.semCascata) {
      // A limpeza que falha vira prova vermelha: calada, ela deixava a massa no banco e a próxima rodada
      // contava indicadores a mais.
      const falhas = await page.evaluate(async (m) => {
        const f = [];
        for (const [u, n] of [[`/api/projetos/${m.prj}/excluir`, 'projeto'], [`/api/indicadores/${m.i1}/excluir`, 'indicador 1'],
          [`/api/indicadores/${m.i2}/excluir`, 'indicador 2']]) {
          await App.api(u, { planejamento_id: m.plan }).catch((e) => f.push(`${n}: ${e.message}`));
        }
        return f;
      }, massa).catch((e) => [`limpeza: ${e.message}`]);
      t(`${l} a massa de prova foi apagada`, falhas.length === 0, falhas.join('; '));
    }
    await irPara(original).catch(() => {});
  }
}

/**
 * Tratamento do desvio (tema 14b — cliente, 2026-12-27, prévia aprovada): o botão na pauta do indicador fora da meta, a
 * janela do PDCA, a ação criada ali com o formulário do Plano de ação, o 2º giro, a conclusão e a volta para o mesmo lugar.
 * Monta no Corporativo um indicador ligado a uma escolha e um projeto, e desfaz tudo no fim.
 */
async function provasTratamentoDesvio(page, largura) {
  const l = `Tratamento do desvio (${largura}):`;
  const original = await page.evaluate(() => document.querySelector('#sel-negocio').value);
  const irPara = (valor) => page.evaluate((v) => {
    const e = document.querySelector('#sel-negocio');
    e.value = v;
    e.dispatchEvent(new Event('change', { bubbles: true }));
  }, valor);
  let massa = null;
  let perguntas = [];
  const dialogo = (d) => { perguntas.push(d.message()); d.accept().catch(() => {}); };
  const janela = () => page.evaluate(() => {
    const j = document.querySelector('#janela-desvio .dv');
    return j && { etapa: Number(j.querySelector('[data-dv-fases]')?.dataset.dvEtapa || 0),
      selos: Object.fromEntries([...j.querySelectorAll('[data-dv-selo]')].map((x) => [x.dataset.dvSelo, x.textContent])),
      causas: j.querySelectorAll('[data-dv-bloco="causa"] [data-dv-causa]').length, acoes: [...j.querySelectorAll('[data-dv-bloco="acao"] [data-dv-acao]')].map((x) => x.textContent.replace(/\s+/g, ' ')),
      topo: j.querySelector('.dv-num')?.textContent.replace(/\s+/g, ' '), aviso: j.querySelector('[data-dv-aviso]')?.textContent };
  });
  const etapa = (n) => esperar(page, `document.querySelector('#janela-desvio [data-dv-fases]')?.dataset.dvEtapa === '${n}'`, 15000);
  const semModal = () => esperar(page, "!document.querySelector('#modal-form.show') && !document.querySelector('.modal-backdrop')", 15000);
  const modal = async (campo) => {
    await esperar(page, `!!document.querySelector('#modal-form.show #campo-${campo}') && getComputedStyle(document.querySelector('#modal-form')).opacity === '1'`, 15000);
  };
  const salvar = async () => { await page.click('#modal-form .modal-footer .btn-verde'); await semModal(); };
  const texto = async (campo, v) => {
    await page.fill(`[data-dv-texto="${campo}"]`, v);
    await page.evaluate((c) => document.querySelector(`[data-dv-texto="${c}"]`).blur(), campo);
    await page.evaluate(() => Desvio.gravando);
  };
  const clicar = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
  const abrir = async () => {
    await page.evaluate(() => { document.getElementById('secao-acompanhamento').innerHTML = ''; App.mostrarSecao('acompanhamento'); });
    await esperar(page, `!!document.querySelector('[data-acp-indicador="${massa.ind}"]')`, 40000);
    await clicar('[data-acp-todos="abrir"]');
  };
  try {
    await irPara('CORP');
    await esperar(page, 'App.contexto.corporativo === true', 20000);
    massa = await page.evaluate(async () => {
      const plan = await App.planejamento();
      const a = await App.api(`/api/acompanhamento?planejamento_id=${plan.id}`);
      const esc = a.escolhas.find((e) => e.eixo_id);
      if (!esc) return { semCascata: true };
      const ano = a.ano_execucao;
      const i = await App.api('/api/indicadores', { planejamento_id: plan.id, nome: 'KPI de prova (desvio)', unidade: '%', sentido: 'MAIOR_MELHOR',
        metrica_ancora: 0, horizonte_id: '', cascatas: [String(esc.id)], tolerancia: 5 });
      await App.api(`/api/indicadores/${i.id}/valores`, { planejamento_id: plan.id, tipo: 'META', valores: { [ano]: 18 } });
      await App.api(`/api/indicadores/${i.id}/valores`, { planejamento_id: plan.id, tipo: 'REAL', mes: 1, valores: { [ano]: 17.5 } });
      await App.api(`/api/indicadores/${i.id}/confianca`, { planejamento_id: plan.id, ano, mes: 1, nivel: 'NO_RITMO' });
      const prj = await App.api('/api/projetos', { planejamento_id: plan.id, tipo: 'ESTRATEGICO', titulo: 'Projeto de prova (desvio)', ano,
        responsavel: 'QA', classificacao: 'NORMAL' });
      const fr = await App.api('/api/iniciativas', { planejamento_id: plan.id, projeto_id: prj.id, titulo: 'Frente de prova (desvio)', cascata_id: esc.id });
      return { plan: plan.id, ind: i.id, ano, prj: prj.id, fr: fr.id };
    });
    if (massa.semCascata) {
      ok.push(`${l} pulada — o Corporativo não tem escolhas da cascata`);
      return;
    }
    page.on('dialog', dialogo);

    // 1. Quando o botão aparece: dentro da tolerância não; fora dela, sim.
    await abrir();
    const botao = () => page.evaluate((m) => document.querySelector(`[data-acp-indicador="${m.ind}"] [data-acp-desvio]`)?.textContent.trim() || '', massa);
    const dentro = await botao();
    await page.evaluate((m) => App.api(`/api/indicadores/${m.ind}/valores`, { planejamento_id: m.plan, tipo: 'REAL', mes: 1, valores: { [m.ano]: 16.2 } }), massa);
    await abrir();
    const fora = await botao();
    t(`${l} o botão só aparece fora da tolerância`, dentro === '' && /Tratar o desvio/.test(fora), JSON.stringify({ dentro, fora }));

    // 2. A janela: números do cartão, etapa 2, texto que grava ao sair do campo.
    await clicar(`[data-acp-indicador="${massa.ind}"] [data-acp-desvio]`);
    await etapa(2);
    const j1 = await janela();
    t(`${l} abre com real, meta, lacuna e limite da tolerância vindos de Metas`,
      /16,2%/.test(j1.topo) && /18%/.test(j1.topo) && /-1,8 p\.p\./.test(j1.topo) && /5% \(até 17,1%\)/.test(j1.topo), j1.topo);
    await texto('observacao', 'Concentrado na unidade A');
    const j2 = await janela();
    t(`${l} a observação grava ao sair do campo e leva à etapa 3`, j2.etapa === 3 && j2.selos.observacao === 'Preenchida' && /Gravado/.test(j2.aviso), JSON.stringify(j2));

    // A máscara de dinheiro escreve por código e o navegador não dispara `change`: a perda tem de ir assim mesmo.
    await page.click('#dv-perda');
    await page.keyboard.type('250000,5');
    await page.keyboard.press('Tab');
    await page.evaluate(() => Desvio.gravando);
    // E quem já digita noutro campo quando a janela se redesenha não perde o texto.
    await page.fill('[data-dv-texto="padrao_quem"]', 'Equipe');
    const guardou = await page.evaluate(async () => {
      await Desvio.reler();
      const e = document.activeElement;
      return { perda: Desvio.dados.aberto.perda, campo: e.dataset.dvTexto, texto: e.value };
    });
    await texto('padrao_quem', '');
    t(`${l} a perda digitada grava, e redesenhar a janela não apaga o que está sendo digitado`,
      guardou.perda === 250000.5 && guardou.campo === 'padrao_quem' && guardou.texto === 'Equipe', JSON.stringify(guardou));

    // 3. Causa pelo formulário, por cima da janela; válida → etapa 4.
    await clicar('[data-dv-nova-causa]');
    await modal('causa');
    await page.fill('#campo-causa', 'Desconto sem consulta à margem');
    await page.fill('#campo-dado', '42% das vendas');
    await page.fill('#campo-peso', '60');
    await salvar();
    await esperar(page, "document.querySelectorAll('#janela-desvio [data-dv-causa]').length === 1", 15000);
    await clicar('[data-dv-valida="1"]');
    await etapa(4);
    const j3 = await janela();
    t(`${l} causa registrada e marcada como válida leva à etapa 4`, j3.causas === 1 && j3.selos.causa === '1 causa válida' && j3.etapa === 4, JSON.stringify(j3));

    // 4. "+ Nova ação" é o formulário do Plano de ação; a ação nasce ligada à causa.
    await clicar('[data-dv-nova-acao]');
    await modal('o_que');
    const form = await page.evaluate((m) => {
      const r = { porQue: document.getElementById('campo-por_que').value, oQue: document.getElementById('campo-o_que').value,
        projeto: document.getElementById('campo-projeto_nome').value };
      const alvo = document.getElementById('campo-iniciativa_alvo');
      alvo.value = [...alvo.options].find((o) => /Frente de prova \(desvio\)/.test(o.textContent)).value;
      document.getElementById('campo-quem').value = 'Responsável de prova';
      const f = document.querySelector('#modal-form [data-periodo-fim]');
      f.value = `${m.ano}-06-30`;
      f.dispatchEvent(new Event('input', { bubbles: true }));
      f.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('campo-prioridade-ALTA').click();
      return r;
    }, massa);
    await page.fill('#campo-o_que', 'Ação de prova (desvio)');
    await page.fill('#campo-como', 'x');
    await salvar();
    await etapa(5);
    const j4 = await janela();
    t(`${l} a ação criada na janela vai para o Plano de ação ligada à causa: etapa 5`,
      /Bloquear a causa: Desconto sem consulta/.test(form.porQue) && form.oQue === '' && form.projeto === 'Tratamento do desvio: KPI de prova (desvio)'
        && j4.acoes.length === 1 && /Ação de prova \(desvio\).*Método: Desconto sem consulta.*30\/06/.test(j4.acoes[0]) && j4.selos.acao === '0 de 1 ação concluída',
      JSON.stringify({ form, j4 }));
    const medidas = await page.evaluate(() => {
      const d = document.querySelector('#janela-desvio .dv');
      return { sobra: d.scrollWidth - d.clientWidth, pagina: document.documentElement.scrollWidth - window.innerWidth };
    });
    t(`${l} a janela não passa da largura da tela`, medidas.sobra <= 0 && medidas.pagina <= 0, JSON.stringify(medidas));

    // 5. Fechar volta para o mesmo lugar: eixos abertos, chip com a etapa e a contagem na faixa — e continua assim
    // depois da batida da atualização automática (4 s), que leria as mudanças da própria pessoa como novidade.
    await page.keyboard.press('Escape');
    await esperar(page, "!document.querySelector('#janela-desvio')", 10000);
    await page.waitForTimeout(4800);
    const volta = await page.evaluate((m) => {
      const c = document.querySelector(`[data-acp-indicador="${m.ind}"] .dv-chip`);
      return { chip: c?.textContent.trim(), aVista: !!c && c.getClientRects().length > 0,
        faixa: document.querySelector(`[data-acp-indicador="${m.ind}"]`).closest('[data-acp-perspectiva]')?.querySelector('.acp-persp-cab').textContent };
    }, massa);
    t(`${l} fechar atualiza o cartão sem recolher o eixo: "Desvio em tratamento · etapa 5 de 8" e "1 em tratamento" na faixa`,
      volta.chip === 'Desvio em tratamento · etapa 5 de 8' && volta.aVista && (volta.faixa === undefined || /1 em tratamento/.test(volta.faixa)), JSON.stringify(volta));

    // 6. "Não" abre o 2º giro; ligar a ação que já existe; "Sim", padrão, conclusão e histórico.
    await clicar(`[data-acp-indicador="${massa.ind}"] [data-acp-desvio]`);
    await etapa(5);
    await clicar('[data-dv-verificar="0"]');
    await modal('nota');
    await page.fill('#campo-nota', 'Não bastou');
    await salvar();
    await etapa(2);
    const giro = await page.evaluate(() => ({ passado: document.querySelector('[data-dv-giro="1"]')?.textContent.replace(/\s+/g, ' ') || '',
      cab: document.querySelector('.dv-top .dv-m').textContent }));
    t(`${l} "Não" abre o 2º giro e guarda o 1º com causa, ação e motivo`,
      /2º giro/.test(giro.cab) && /a causa não foi bloqueada/.test(giro.passado) && /Desconto sem consulta/.test(giro.passado)
        && /Ação de prova \(desvio\)/.test(giro.passado) && /Não bastou/.test(giro.passado), JSON.stringify(giro));
    await page.evaluate(async () => {
      const id = Desvio.dados.aberto.id;
      const p = Desvio.ctx.plan.id;
      await App.api(`/api/desvios/${id}`, { planejamento_id: p, acao: 'texto', campo: 'observacao', texto: 'Unidade B' });
      const r = await App.api(`/api/desvios/${id}`, { planejamento_id: p, acao: 'causa', m6: 'MATERIAL', causa: 'Compra cara' });
      const c = r.aberto.giros[1].causas[0].id;
      await App.api(`/api/desvios/${id}`, { planejamento_id: p, acao: 'causa_valida', causa_id: c, valida: true });
      await Desvio.reler();
    });
    await clicar('[data-dv-ligar-acao]');
    await modal('acao');
    await page.evaluate(() => {
      const s = document.getElementById('campo-acao');
      s.value = [...s.options].find((o) => /Ação de prova \(desvio\)/.test(o.textContent)).value;
    });
    await salvar();
    await etapa(5);
    await clicar('[data-dv-verificar="1"]');
    await modal('nota');
    await salvar();
    await etapa(7);
    const travada = await page.evaluate(() => !document.querySelector('[data-dv-texto="observacao"]') && !document.querySelector('[data-dv-nova-causa]')
      && !!document.querySelector('[data-dv-desfazer]'));
    t(`${l} ligar ação existente e "Sim, bloqueio efetivo" levam à etapa 7, com a análise travada`, travada);
    // Concluir logo depois de digitar, sem sair do campo antes: o texto tem de ter ido junto.
    await texto('padronizacao', 'Nova tabela de desconto');
    await page.fill('[data-dv-texto="conclusao"]', 'Meta atingida');
    perguntas = [];
    await page.click('[data-dv-concluir]');
    await esperar(page, "!!document.querySelector('#janela-desvio [data-dv-anterior]')", 15000);
    const fim = await page.evaluate(() => ({ aberto: !!document.querySelector('[data-dv-fases]'), hist: document.querySelector('[data-dv-anterior]').textContent.replace(/\s+/g, ' ') }));
    t(`${l} concluir pergunta antes, avisa da ação ainda aberta e guarda o tratamento no histórico, com o texto recém-digitado`,
      !fim.aberto && /Concluído/.test(fim.hist) && /Nova tabela de desconto/.test(fim.hist) && /Meta atingida/.test(fim.hist)
        && perguntas.length === 1 && /1 ação ainda aberta/.test(perguntas[0]), JSON.stringify({ fim, perguntas }));
    await clicar('[data-dv-fechar]');
    await esperar(page, `!document.querySelector('#janela-desvio') && /1 tratamento anterior/.test(document.querySelector('[data-acp-indicador="${massa.ind}"] .dv-celula')?.textContent || '')`, 15000);
    const depois = await page.evaluate((m) => document.querySelector(`[data-acp-indicador="${m.ind}"] .dv-celula`).textContent.replace(/\s+/g, ' ').trim(), massa);
    t(`${l} ainda fora da tolerância, o cartão volta a oferecer o tratamento e guarda o link do anterior`,
      /Tratar o desvio/.test(depois) && /1 tratamento anterior/.test(depois), depois);
  } finally {
    page.off('dialog', dialogo);
    await page.evaluate(async (m) => {
      document.getElementById('janela-desvio')?.remove();
      if (!m || !m.ind) return;
      await App.api(`/api/projetos/${m.prj}/excluir`, { planejamento_id: m.plan }).catch(() => {});
      await App.api(`/api/indicadores/${m.ind}/excluir`, { planejamento_id: m.plan }).catch(() => {});
    }, massa).catch(() => {});
    await irPara(original);
    await page.waitForTimeout(500);
  }
}

async function provasAreasInternas(page) {
  const l = 'Áreas internas:';
  const lugar = await page.evaluate(() => ({ neg: localStorage.getItem('pe_negocio'), area: localStorage.getItem('pe_plano_area') }));
  const irPara = (valor) => page.evaluate((v) => {
    const e = document.querySelector('#sel-negocio');
    e.value = v;
    e.dispatchEvent(new Event('change', { bubbles: true }));
  }, valor);
  // `mostrarSecao` repinta de forma assíncrona e a tela anterior continua no documento até lá: esperar por
  // um seletor genérico leria a tela VELHA. Quem diz que a nova chegou é o título — o de um negócio nunca
  // tem "Corporativo"; o do Corporativo sempre tem.
  const abrirPlano = async (corporativo) => {
    await page.evaluate(() => App.mostrarSecao('projetos'));
    await esperar(page, `(() => { const h = document.querySelector('#secao-projetos h1');
      return !!h && ${corporativo ? '' : '!'}/Corporativo/.test(h.textContent) && !document.querySelector('#secao-projetos .alert')
        && !!document.querySelector('#secao-projetos [data-modo]') && !!SecaoProjetos.plan; })()`, 40000);
  };
  const original = await page.evaluate(() => document.querySelector('#sel-negocio').value);
  try {
    // 1. Negócio: nada novo na tela
    await page.evaluate(() => localStorage.removeItem('pe_plano_area'));
    await esperar(page, "document.querySelectorAll('#sel-negocio option').length > 2", 30000);
    const negocio = await page.evaluate(() => [...document.querySelector('#sel-negocio').options].find((o) => o.value !== 'CORP').value);
    await irPara(negocio);
    await abrirPlano(false);
    const n = await page.evaluate(() => ({ seletor: document.querySelectorAll('[data-plano-trabalho]').length,
      novo: document.querySelectorAll('[data-novo-backlog]').length, backlog: document.querySelectorAll('[data-editar-backlog]').length,
      h1: document.querySelector('#secao-projetos h1').textContent.trim() }));
    t(`${l} no Plano de ação de um negócio não há seletor de plano de trabalho nem backlog`,
      n.seletor === 0 && n.novo === 0 && n.backlog === 0 && !/·/.test(n.h1), JSON.stringify(n));

    // 2. Corporativo: Direção primeiro, depois as áreas
    await irPara('CORP');
    await abrirPlano(true);
    await esperar(page, "!!document.querySelector('[data-plano-trabalho]')", 20000);
    const c = await page.evaluate(() => ({
      opcoes: [...document.querySelectorAll('[data-plano-trabalho] option')].map((o) => o.textContent.trim()),
      escolhida: document.querySelector('[data-plano-trabalho]').value,
      h1: document.querySelector('#secao-projetos h1').textContent.trim(),
      backlog: document.querySelectorAll('[data-editar-backlog]').length,
      escopo: SecaoProjetos.plan.escopo,
    }));
    t(`${l} no Corporativo o seletor traz a Direção primeiro e as seis áreas`,
      /^Direção e Diretoria/.test(c.opcoes[0]) && c.opcoes.length >= 7 && ['Ambiental', 'Auditoria', 'Contabilidade', 'Controladoria', 'Financeiro', 'Logística']
        .every((a) => c.opcoes.some((o) => o.startsWith(a))), JSON.stringify(c.opcoes));
    t(`${l} abre no plano da Direção (o de sempre), sem backlog`, c.escolhida === '' && c.escopo === 'CORPORATIVO' && c.backlog === 0
      && c.h1 === 'Plano de ação — Corporativo', JSON.stringify(c));

    // 3. A Controladoria: fila do backlog
    await page.evaluate(() => {
      const s = document.querySelector('[data-plano-trabalho]');
      s.value = [...s.options].find((o) => o.textContent.startsWith('Controladoria')).value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await esperar(page, "SecaoProjetos.plan && SecaoProjetos.plan.escopo === 'AREA' && !!document.querySelector('[data-novo-backlog]')", 40000);
    const a = await page.evaluate(() => ({
      h1: document.querySelector('#secao-projetos h1').textContent.trim(),
      itens: document.querySelectorAll('.ideia-acao [data-virar-acao^="b"]').length,
      selos: [...document.querySelectorAll('.ideia-acao .badge')].map((x) => x.textContent.trim()).filter((x) => /^Backlog/.test(x)).length,
      editar: document.querySelectorAll('[data-editar-backlog]').length,
      tirar: document.querySelectorAll('[data-tirar-fila^="b"]').length,
      primeira: document.querySelector('.ideia-acao .badge')?.textContent.trim(),
    }));
    t(`${l} a área mostra o backlog como fila de plano de ação, com selo, editar, transformar e ×`,
      a.h1 === 'Plano de ação — Corporativo · Controladoria' && a.itens >= 6 && a.selos === a.itens && a.editar === a.itens
        && a.tirar === a.itens && a.primeira === 'Alta', JSON.stringify(a));

    // 4. "+ Novo item" abre o formulário; o "transformar" abre o da ação com o item
    await page.click('[data-novo-backlog]');
    t(`${l} "+ Novo item no backlog" abre o formulário (texto e prioridade)`,
      await esperar(page, "!!document.getElementById('campo-texto') && !!document.getElementById('campo-prioridade')", 15000));
    await fecharModal(page);
    await page.evaluate(() => document.querySelector('[data-virar-acao^="b"]').click());
    const abriu = await esperar(page, "!!document.getElementById('campo-o_que') && !!document.getElementById('campo-destino')", 15000);
    const texto = await page.evaluate(() => document.getElementById('campo-o_que')?.value || '');
    t(`${l} "Transformar em ação" abre o formulário da ação já com o texto do item`, abriu && texto.length > 10, texto.slice(0, 60));
    await fecharModal(page);

    // 5. A escolha fica guardada; voltar à Direção tira o backlog
    const guardada = await page.evaluate(() => localStorage.getItem('pe_plano_area'));
    t(`${l} a área escolhida fica lembrada no navegador`, !!guardada && guardada !== '');
    await page.evaluate(() => {
      const s = document.querySelector('[data-plano-trabalho]');
      s.value = '';
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await esperar(page, "SecaoProjetos.plan && SecaoProjetos.plan.escopo === 'CORPORATIVO' && !document.querySelector('[data-novo-backlog]')", 40000);
    t(`${l} de volta à Direção, o backlog some e o plano é o de sempre`,
      await page.evaluate(() => document.querySelectorAll('[data-editar-backlog]').length === 0
        && document.querySelector('#secao-projetos h1').textContent.trim() === 'Plano de ação — Corporativo'));

    // 6. Configurações: o cartão das áreas
    await page.evaluate(() => App.mostrarSecao('cadastros'));
    await esperar(page, "[...document.querySelectorAll('a,button')].some((x) => x.textContent.trim() === 'Configurações')", 20000);
    await page.evaluate(() => [...document.querySelectorAll('a,button')].find((x) => x.textContent.trim() === 'Configurações').click());
    await esperar(page, "!!document.querySelector('#cfg-areas-internas tbody tr[data-area]')", 20000);
    const cfg = await page.evaluate(() => ({ linhas: document.querySelectorAll('#cfg-areas-internas tbody tr[data-area]').length,
      nova: !!document.querySelector('#cfg-areas-internas [data-area-nova] input[name=nome]') }));
    t(`${l} Cadastros › Configurações lista as áreas e deixa cadastrar outras`, cfg.linhas >= 6 && cfg.nova, JSON.stringify(cfg));
  } finally {
    // O contexto volta ao que era (a bateria abre no Corporativo): as provas seguintes não herdam o meu.
    await irPara(original).catch(() => {});
    await page.evaluate((lg) => {
      try {
        if (lg.neg === null) localStorage.removeItem('pe_negocio'); else localStorage.setItem('pe_negocio', lg.neg);
        if (lg.area === null) localStorage.removeItem('pe_plano_area'); else localStorage.setItem('pe_plano_area', lg.area);
      } catch { /* sem armazenamento */ }
    }, lugar);
    await fecharModal(page).catch(() => {});
  }
}


async function provasApontamentoDesafio(page) {
  const l = 'Apontamentos do Desafio:';
  await page.evaluate(() => App.mostrarSecao('projecao'));
  await esperar(page, "!!document.querySelector('#projecao-negocio')", 20000);
  const tamanho = page.viewportSize();
  await page.setViewportSize({ width: 1850, height: 1000 });
  try {
    await page.evaluate(() => {
      const s = document.querySelector('#projecao-negocio');
      s.value = [...s.options].find((o) => o.textContent.includes('AGROPEC')).value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await esperar(page, "!!document.querySelector('[data-apontamentos-abre=\"8.5\"]') && !document.querySelector('.tabela-desafio-corp')", 40000);
    const antes = await page.evaluate(() => {
      const bloco = document.getElementById('projecao-dre-bloco');
      const card = document.querySelector('.painel-apontamentos');
      return { n: ((SecaoProjecao.dados.desafio_apontamentos || {})['8.5'] || []).length,
        r18: SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '18').proposta,
        d85: SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '8.5').proposta,
        abaixo: !!(bloco && card && (bloco.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING)) };
    });
    t(`${l} o quadro "Apontamentos do desafio" fica logo abaixo da DRE`, antes.abaixo);
    await clicarNoCentro(page, '[data-apontamentos-abre="8.5"]');
    // O formulário do novo apontamento fica atrás do botão (cliente, 2026-11-30: "pensando em
    // otimizar a tela"): a 8.5 já tem apontamentos, então a janela abre só com o botão.
    await esperar(page, "!!document.querySelector('#janela-comentario-desafio [data-ap-novo-abrir]')", 10000);
    const fechado = await page.evaluate(() => ({ form: !!document.querySelector('#janela-comentario-desafio [data-ap-form]'),
      titulo: !!document.querySelector('#ap-titulo') }));
    await page.click('#janela-comentario-desafio [data-ap-novo-abrir]');
    await esperar(page, "!!document.querySelector('#janela-comentario-desafio [data-ap-form]')", 10000);
    // O cursor vai ao título no tique seguinte (`setTimeout(…, 0)`): espera por ele em vez de ler na hora —
    // lido na hora, a prova dependia da sorte do tempo (2026-12-02, falhou depois da prova do bloqueio).
    await esperar(page, "document.activeElement && document.activeElement.id === 'ap-titulo'", 3000).catch(() => {});
    const abriu = await page.evaluate(() => ({ foco: document.activeElement && document.activeElement.id,
      cancelar: !!document.querySelector('[data-ap-novo-fechar]'), botao: !!document.querySelector('[data-ap-novo-abrir]') }));
    await page.click('#janela-comentario-desafio [data-ap-novo-fechar]');
    await esperar(page, "!!document.querySelector('#janela-comentario-desafio [data-ap-novo-abrir]') && !document.querySelector('#janela-comentario-desafio [data-ap-form]')", 10000);
    t(`${l} com apontamentos na linha, a janela abre só com "+ Novo apontamento"; o botão abre o formulário (cursor no título) e "Cancelar" fecha`,
      !fechado.form && !fechado.titulo && abriu.foco === 'ap-titulo' && abriu.cancelar && !abriu.botao, JSON.stringify({ fechado, abriu }));
    await abrirNovoApontamento(page);
    await page.click('[data-ap-novo-grafico]');
    await esperar(page, "!!document.querySelector('#janela-comentario-desafio [data-gm-mes]')", 5000);
    const g = await page.evaluate(() => ({ barras: document.querySelectorAll('#janela-comentario-desafio [data-gm-mes]').length,
      rotulos: document.querySelectorAll('#janela-comentario-desafio .gm-rotulo').length,
      anos: [...document.querySelectorAll('#janela-comentario-desafio .gm-ano')].map((x) => x.textContent) }));
    t(`${l} o gráfico tem uma barra com rótulo por mês, de jan de dois anos antes até o corte`,
      g.barras >= 30 && g.rotulos === g.barras && g.anos.length === 3, JSON.stringify(g));
    const mes = await page.evaluate(() => {
      const h = SecaoProjecao.dados.desafio_historico['8.5'];
      return SecaoProjecao.chaveMes(h[h.length - 1][0], h[h.length - 1][1]);
    });
    await page.click(`#janela-comentario-desafio [data-gm-mes="${mes}"]`);
    await esperar(page, "!!document.querySelector('#ap-valor') && document.querySelector('#ap-valor').disabled", 5000);
    const marcado = await page.evaluate((k) => ({
      valor: document.querySelector('#ap-valor').value,
      hi: !!document.querySelector(`#janela-comentario-desafio [data-gm-mes="${k}"].gm-marcado`),
      padrao: !!document.querySelector('#janela-comentario-desafio .gm-padrao'),
      calc: SecaoProjecao.valorDosMeses(SecaoProjecao.dados.desafio_historico['8.5'], new Set([k])),
      esperado: SecaoProjecao.comSinal(SecaoProjecao.valorDosMeses(SecaoProjecao.dados.desafio_historico['8.5'], new Set([k])).valor),
    }), mes);
    t(`${l} clicar no mês o destaca, traça o padrão e calcula o valor (só o que passa da mediana dos demais)`,
      marcado.hi && marcado.padrao && marcado.calc && marcado.valor === marcado.esperado, JSON.stringify(marcado));
    await page.fill('#ap-titulo', 'Prova da bateria: pessoal do último mês');
    const resp = page.waitForResponse((r) => r.url().includes('/api/projecao/desafio-apontamento'), { timeout: 60000 });
    await page.click('[data-ap-salvar]');
    await resp;
    await esperar(page, `(SecaoProjecao.dados.desafio_apontamentos['8.5'] || []).length === ${antes.n + 1}`, 10000);
    const depois = await page.evaluate(() => {
      // Só o da prova: a carga do mapeamento (2026-11-30) tem sugestões na 8.5 (o PPR).
      const a = SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.titulo.startsWith('Prova da bateria'));
      return { a, d85: SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '8.5').proposta,
        r18: SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '18').proposta,
        selo: document.querySelector('[data-apontamentos-abre="8.5"] .n-apont')?.textContent,
        quadro: document.querySelector('.painel-apontamentos [data-ap-linha="8.5"]')?.textContent.replace(/\s+/g, ' ') };
    });
    t(`${l} incluir grava o mês, o valor e 50% (confiança Média): célula, resultado e quadro mostram o considerado`,
      depois.a.meses.length === 1 && Math.abs(depois.a.valor - marcado.calc.valor) < 0.02 && depois.a.pct === 50
      && Math.abs(depois.d85 - antes.d85 - depois.a.considerado) < 0.02 && Math.abs(depois.r18 - antes.r18 - depois.a.considerado) < 0.02
      && depois.selo === String(antes.n + 1) && /pessoal do último mês/.test(depois.quadro || ''), JSON.stringify(depois));
    const id = depois.a.id;
    await page.click(`[data-ap-grafico="${id}"]`);
    await esperar(page, `!!document.querySelector('[data-ap-graf-row="${id}"] .gm-marcado')`, 5000);
    await page.fill(`[data-ap-pct="${id}"]`, '100%');
    const resp2 = page.waitForResponse((r) => r.url().includes('/api/projecao/desafio-apontamento'), { timeout: 60000 });
    await page.press(`[data-ap-pct="${id}"]`, 'Tab');
    await resp2;
    await esperar(page, `SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === ${id}).pct === 100`, 10000);
    const cem = await page.evaluate(() => SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '8.5').proposta);
    t(`${l} mudar o % na linha regrava: a 100% entra o valor apontado inteiro`, Math.abs(cem - antes.d85 - depois.a.valor) < 0.02,
      JSON.stringify([cem, antes.d85, depois.a.valor]));
    // O considerado em reais (2026-11-30): digitado, fixa; o % vira referência.
    await page.fill(`[data-ap-cons="${id}"]`, '100.000');
    const respC = page.waitForResponse((r) => r.url().includes('/api/projecao/desafio-apontamento'), { timeout: 60000 });
    await page.press(`[data-ap-cons="${id}"]`, 'Tab');
    await respC;
    await esperar(page, `SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === ${id}).considerado_fixo`, 10000);
    const fixo = await page.evaluate((i) => ({ a: SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === i),
      d85: SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '8.5').proposta,
      ref: document.querySelector(`[data-ap-pct="${i}"]`)?.classList.contains('ap-pct-ref') }), id);
    t(`${l} digitar o considerado em reais fixa o valor (100.000) e o % vira referência`,
      Math.abs(fixo.a.considerado - 100000) < 0.01 && fixo.ref && Math.abs(fixo.d85 - antes.d85 - 100000) < 0.02, JSON.stringify(fixo));
    page.once('dialog', (dg) => dg.accept());
    const resp3 = page.waitForResponse((r) => r.url().includes('/api/projecao/desafio-apontamento'), { timeout: 60000 });
    await page.click(`#janela-comentario-desafio [data-ap-excluir="${id}"]`);
    await resp3;
    await esperar(page, `(SecaoProjecao.dados.desafio_apontamentos['8.5'] || []).length === ${antes.n}`, 10000);
    const fim = await page.evaluate(() => SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '18').proposta);
    t(`${l} excluir devolve o desafio de antes`, Math.abs(fim - antes.r18) < 0.02, JSON.stringify([fim, antes.r18]));
    await page.evaluate(() => document.getElementById('janela-comentario-desafio')?.remove());
    // Os meses ACIMA DO PADRÃO já vêm marcados (cliente, 2026-11-30): na sugestão da 8.5 (carga
    // do mapeamento) e no novo apontamento de uma linha sem sugestão para eles.
    await clicarNoCentro(page, '[data-apontamentos-abre="8.5"]');
    await esperar(page, "!!document.querySelector('#janela-comentario-desafio .tabela-apontamentos')", 10000);
    const lerSug = () => page.evaluate(() => (SecaoProjecao.dados.desafio_apontamentos['8.5'] || []).find((a) => a.origem === 'SUGESTAO' && (a.meses || []).length));
    let sug = await lerSug();
    // A sugestão pode vir com o considerado FIXO em reais (a genérica que cedeu às reduzidas, #181), e valor fixo não
    // segue o clique nos meses. Solta-se pelo % rápido para esta prova, e o valor fixo volta no fim: sem isso a rodada
    // deixava o banco com outro total no Corporativo (R$ 18.486 na Agro), e o total esperado foi calibrado nesse resto.
    const fixoAntes = sug && sug.considerado_fixo ? sug.considerado : null;
    if (fixoAntes !== null) {
      await page.click(`[data-ap-pct-rapido="${sug.id}"][data-pct="${sug.pct}"]`);
      await esperar(page, `!SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === ${sug.id}).considerado_fixo`, 15000);
      sug = await lerSug();
    }
    if (sug) {
      await page.click(`[data-ap-grafico="${sug.id}"]`);
      await esperar(page, `!!document.querySelector('[data-ap-graf-row="${sug.id}"] .gm-marcado')`, 5000);
      const marcadas = await page.$$eval(`[data-ap-graf-row="${sug.id}"] .gm-barra.gm-marcado`, (x) => x.map((e) => e.dataset.gmMes));
      t(`${l} a sugestão "meses acima do padrão" vem com os meses do ano já marcados no gráfico`,
        marcadas.length === sug.meses.length && marcadas.every((k) => sug.meses.includes(k)) && marcadas.every((k) => /^2026-/.test(k)), JSON.stringify([marcadas, sug.meses]));
      // Cada clique GRAVA (cliente, 2026-11-30: "conforme eu for clicando, ele já deve considerar
      // um valor […] para no final só dizer daquele valor quanto queremos aceitar").
      const d85a = await page.evaluate(() => SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '8.5').proposta);
      await page.click(`[data-ap-graf-row="${sug.id}"] [data-gm-mes="${sug.meses[0]}"]`);
      await esperar(page, `!!document.querySelector('[data-ap-desfazer-meses="${sug.id}"]')`, 15000);
      const recalc = await page.evaluate((a) => {
        const g = SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === a.id);
        return { meses: g.meses, valor: g.valor, considerado: g.considerado, pct: g.pct,
          esperado: SecaoProjecao.valorDosMeses(a.serie.pontos, new Set(a.meses.slice(1))).valor,
          d85: SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '8.5').proposta,
          origem: document.querySelector(`tr[data-ap-id="${a.id}"] .ap-origem-valor`)?.textContent || '',
          botaoGravar: !!document.querySelector('[data-ap-gravar-meses]') };
      }, sug);
      t(`${l} desmarcar um mês já grava: o valor apontado, o considerado e a coluna Desafio mudam na hora, sem botão de gravar`,
        recalc.meses.length === sug.meses.length - 1 && Math.abs(recalc.valor - recalc.esperado) < 0.02
        && Math.abs(recalc.considerado - recalc.valor * recalc.pct / 100) < 0.02
        && Math.abs((recalc.d85 - d85a) - (recalc.considerado - sug.considerado)) < 0.05 && !recalc.botaoGravar
        && recalc.origem === (sug.meses.length - 1 === 1 ? 'de 1 mês marcado' : `de ${sug.meses.length - 1} meses marcados`), JSON.stringify(recalc));
      await page.click(`[data-ap-pct-rapido="${sug.id}"][data-pct="75"]`);
      await esperar(page, `SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === ${sug.id}).pct === 75`, 15000);
      const r75 = await page.evaluate((i) => {
        const g = SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === i);
        return { pct: g.pct, valor: g.valor, considerado: g.considerado,
          ativo: document.querySelector(`[data-ap-pct-rapido="${i}"].ativo`)?.dataset.pct };
      }, sug.id);
      t(`${l} o botão 75 do % rápido considera 75% do valor apontado`,
        r75.pct === 75 && Math.abs(r75.considerado - r75.valor * 0.75) < 0.02 && r75.ativo === '75', JSON.stringify(r75));
      await page.click(`[data-ap-reiniciar="${sug.id}"]`);
      await esperar(page, `!(SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === ${sug.id}).meses || []).length`, 15000);
      const zero = await page.evaluate((i) => {
        const g = SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === i);
        return { valor: g.valor, considerado: g.considerado, pct: g.pct, pctConf: SecaoProjecao.CONFIANCA[g.confianca].pct,
          marcadas: document.querySelectorAll(`[data-ap-graf-row="${i}"] .gm-marcado`).length,
          reiniciar: !!document.querySelector(`[data-ap-reiniciar="${i}"]`), desfazer: !!document.querySelector(`[data-ap-desfazer-meses="${i}"]`) };
      }, sug.id);
      t(`${l} "Reiniciar análise" desmarca todos os meses, zera o valor e volta o % ao da confiança (o Desfazer continua disponível)`,
        Number(zero.valor) === 0 && Number(zero.considerado) === 0 && zero.marcadas === 0 && !zero.reiniciar && zero.desfazer
        && zero.pct === zero.pctConf, JSON.stringify(zero));
      await page.click(`[data-ap-desfazer-meses="${sug.id}"]`);
      await esperar(page, `!document.querySelector('[data-ap-desfazer-meses="${sug.id}"]')`, 15000);
      const volta = await page.evaluate((i) => {
        const g = SecaoProjecao.dados.desafio_apontamentos['8.5'].find((x) => x.id === i);
        return { meses: g.meses, valor: g.valor, pct: g.pct, considerado: g.considerado,
          d85: SecaoProjecao.dados.desafio_linhas.find((x) => x.codigo === '8.5').proposta };
      }, sug.id);
      t(`${l} "Desfazer" devolve os meses, o valor, o % e o desafio de antes do primeiro clique`,
        JSON.stringify([...volta.meses].sort()) === JSON.stringify([...sug.meses].sort()) && Math.abs(volta.valor - sug.valor) < 0.02
        && volta.pct === sug.pct && Math.abs(volta.considerado - sug.considerado) < 0.02 && Math.abs(volta.d85 - d85a) < 0.02, JSON.stringify([volta, sug.valor, sug.pct]));
      if (fixoAntes !== null) {
        await page.fill(`[data-ap-cons="${sug.id}"]`, fixoAntes.toLocaleString('pt-BR', { minimumFractionDigits: 2 }));
        await page.press(`[data-ap-cons="${sug.id}"]`, 'Tab');
        const voltou = await esperar(page, `(() => { const x = SecaoProjecao.dados.desafio_apontamentos['8.5'].find((y) => y.id === ${sug.id});
          return x.considerado_fixo && Math.abs(x.considerado - ${fixoAntes}) < 0.01; })()`, 15000);
        t(`${l} o considerado fixo da sugestão volta ao centavo (a prova não deixa resto no banco)`, voltou, String(fixoAntes));
      }
    }
    await page.evaluate(() => document.getElementById('janela-comentario-desafio')?.remove());
    const conta = await page.evaluate(() => {
      const S = SecaoProjecao;
      for (const c of S.LINHAS_PRE_MARCADAS) {
        const pre = S.mesesPreMarcados(c, (S.dados.desafio_historico || {})[c] || []);
        ((S.dados.desafio_apontamentos || {})[c] || []).forEach((a) => (a.meses || []).forEach((k) => pre.delete(k)));
        if (pre.size && document.querySelector(`[data-apontamentos-abre="${c}"]`)) return c;
      }
      return null;
    });
    if (conta) {
      await clicarNoCentro(page, `[data-apontamentos-abre="${conta}"]`);
      await abrirNovoApontamento(page);
      await esperar(page, "!!document.querySelector('[data-ap-pre-marcados]')", 10000);
      const pre = await page.evaluate((c) => {
        const S = SecaoProjecao;
        const marc = [...document.querySelectorAll('[data-ap-form] .gm-barra.gm-marcado')].map((e) => e.dataset.gmMes);
        return { marc, valor: document.querySelector('#ap-valor').value, travado: document.querySelector('#ap-valor').disabled,
          esperado: S.comSinal(S.valorDosMeses(S.dados.desafio_historico[c], new Set(marc)).valor),
          med: S.mediana(S.dados.desafio_historico[c].map((p) => p[2])),
          vals: S.dados.desafio_historico[c].filter((p) => marc.includes(S.chaveMes(p[0], p[1]))).map((p) => p[2]) };
      }, conta);
      t(`${l} o novo apontamento (${conta}) abre com os meses do ano mais de 10% acima da mediana já marcados e totalizados`,
        pre.marc.length >= 1 && pre.marc.every((k) => /^2026-/.test(k)) && pre.vals.every((v) => v < pre.med * 1.1)
        && pre.travado && pre.valor === pre.esperado, JSON.stringify(pre));
      await page.evaluate(() => document.getElementById('janela-comentario-desafio')?.remove());
    }
    // ⚠ VERIFICAR COM O NEGÓCIO (revisão de 30/11): o ponto do hedge na 11.2 (a linha tem outros
    // pontos a verificar, da análise por conta reduzida — a prova segue o do hedge pelo id).
    const v0 = await page.evaluate(() => {
      const lista = (SecaoProjecao.dados.desafio_apontamentos || {})['11.2'] || [];
      const cel = document.querySelector('[data-apontamentos-abre="11.2"] .n-apont');
      const corpo = document.querySelector('.painel-apontamentos');
      const hedge = lista.find((a) => /^Hedge/.test(a.titulo));
      return { pend: lista.filter((a) => a.pendente).length, hid: hedge ? hedge.id : null, hpend: !!(hedge && hedge.pendente),
        selo: !!cel && cel.classList.contains('n-apont-verificar'),
        quadro: !!corpo && /⚠ Verificar/.test(corpo.textContent) && !!corpo.querySelector('.ap-linha-verificar') };
    });
    t(`${l} o ponto a verificar da revisão aparece: selo âmbar na célula e "⚠ Verificar" no quadro abaixo da DRE`,
      v0.hid && v0.hpend && v0.pend >= 1 && v0.selo && v0.quadro, JSON.stringify(v0));
    if (v0.hid) {
      const pendDe = (i) => `(((SecaoProjecao.dados.desafio_apontamentos || {})['11.2'] || []).find((a) => a.id === ${i}) || {}).pendente`;
      await clicarNoCentro(page, '[data-apontamentos-abre="11.2"]');
      await esperar(page, `!!document.querySelector('#janela-comentario-desafio [data-ap-verificado="${v0.hid}"]')`, 10000);
      const j0 = await page.evaluate((i) => ({ marca: !!document.querySelector(`#janela-comentario-desafio tr[data-ap-id="${i}"].ap-linha-verificar .ap-verificar`),
        check: !!document.querySelector('#ap-verificar, [data-ap-novo-abrir]') }), v0.hid);
      await clicarNoCentro(page, `#janela-comentario-desafio [data-ap-verificado="${v0.hid}"]`);
      await esperar(page, `${pendDe(v0.hid)} === false && !!document.querySelector('#janela-comentario-desafio [data-ap-desverificar="${v0.hid}"]')`, 15000);
      const v1 = await page.evaluate((i) => ({ pend: ((SecaoProjecao.dados.desafio_apontamentos || {})['11.2'] || []).filter((a) => a.pendente).length,
        selo: !!document.querySelector('[data-apontamentos-abre="11.2"] .n-apont.n-apont-verificar'),
        txt: document.querySelector(`#janela-comentario-desafio tr[data-ap-id="${i}"] .ap-verificado`)?.textContent || '' }), v0.hid);
      t(`${l} na janela, o ponto vem marcado; "✓ Verificado" tira a pendência e registra quem confirmou`,
        j0.marca && j0.check && v1.pend === v0.pend - 1 && v1.selo === (v1.pend > 0) && /Verificado por/.test(v1.txt), JSON.stringify({ j0, v1 }));
      await clicarNoCentro(page, `#janela-comentario-desafio [data-ap-desverificar="${v0.hid}"]`);
      await esperar(page, `${pendDe(v0.hid)} === true && !!document.querySelector('#janela-comentario-desafio [data-ap-verificado="${v0.hid}"]')`, 15000);
      const v2 = await page.evaluate(() => ((SecaoProjecao.dados.desafio_apontamentos || {})['11.2'] || []).filter((a) => a.pendente).length);
      t(`${l} "desfazer" devolve a pendência`, v2 === v0.pend, String(v2));
    }
    await page.evaluate(() => document.getElementById('janela-comentario-desafio')?.remove());
    // Só a marca e "Salvar" (cliente, 2026-11-30: "não consegui salvar. apenas marquei para validar
    // com o negócio. e cliquei em salvar"): grava o ponto "Verificar com o negócio", de valor zero.
    // Na 2.1, como no caso do cliente: as deduções não vêm com meses pré-marcados (nas despesas, o
    // formulário novo já abre com eles e o Salvar grava o valor que o campo mostra).
    const n21 = await page.evaluate(() => ((SecaoProjecao.dados.desafio_apontamentos || {})['2.1'] || []).length);
    await clicarNoCentro(page, '[data-apontamentos-abre="2.1"]');
    await abrirNovoApontamento(page);
    await esperar(page, "!!document.querySelector('#ap-verificar')", 10000);
    await page.evaluate(() => { document.querySelector('#ap-verificar').checked = true; });
    await clicarNoCentro(page, '#janela-comentario-desafio [data-jc-salvar]');
    await esperar(page, `((SecaoProjecao.dados.desafio_apontamentos || {})['2.1'] || []).length === ${n21 + 1}`, 15000);
    const so = await page.evaluate(() => ((SecaoProjecao.dados.desafio_apontamentos || {})['2.1'] || []).slice(-1)[0]);
    t(`${l} só marcar "⚠ Verificar" e clicar em Salvar grava o ponto (título padrão, valor zero, pendente)`,
      so && so.titulo === 'Verificar com o negócio' && Number(so.valor) === 0 && so.pendente === true, JSON.stringify(so));
    if (so) await page.evaluate((id) => App.api('/api/projecao/desafio-apontamento', { acao: 'excluir', id }), so.id);
    await page.evaluate(() => document.getElementById('janela-comentario-desafio')?.remove());
    // O "ver meses" das oportunidades.
    await page.evaluate(() => { const c = document.querySelector('.painel-oportunidades'); if (c) c.open = true; });
    const temOp = await page.evaluate(() => !!document.querySelector('.painel-oportunidades [data-op-grafico]'));
    if (temOp) {
      await clicarNoCentro(page, '.painel-oportunidades [data-op-grafico]');
      await esperar(page, "!!document.querySelector('[data-op-graf-row] .grafico-meses')", 5000);
      const op = await page.evaluate(() => {
        const r = document.querySelector('[data-op-graf-row]');
        return { contexto: r.querySelectorAll('.gm-contexto').length, hi: r.querySelectorAll('.gm-marcado').length,
          barras: r.querySelectorAll('.gm-barra').length, rodape: r.querySelector('.gm-rodape')?.textContent || '' };
      });
      t(`${l} nas oportunidades, "ver meses" mostra o gráfico com nov–dez do ano anterior na faixa de contexto e os meses do valor destacados`,
        op.contexto === 2 && op.hi >= 1 && op.barras >= 10 && /Como fecha o valor/.test(op.rodape), JSON.stringify(op));
      await clicarNoCentro(page, '.painel-oportunidades [data-op-grafico]');
    }
  } finally {
    await page.evaluate(() => document.getElementById('janela-comentario-desafio')?.remove());
    await page.setViewportSize(tamanho);
  }
}

(async () => {
  const { chromium } = playwright();
  const browser = await chromium.launch({ executablePath: chromiumExec() });

  // `reducedMotion` é obrigatório: sem ele o modal do Bootstrap deixa a classe
  // `.show` pendurada por falta do `transitionend`, e "o modal fechou" vira
  // falso-negativo em qualquer teste que feche diálogo.
  // 700px de altura de propósito: é a janela de notebook em que o modal da GUT
  // não cabia inteiro, e a dobra é justamente o que se quer provar.
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 700 }, reducedMotion: 'reduce' });
  const page = await entrar(ctx, 'desktop', erros);
  await percorrer(page, 'desktop');
  await provasAtalhoCadastros(page, 'desktop');
  await provasCiclo(page, 'desktop');
  await provasAnoPadrao(page, 'desktop');
  await provasCartaoCruzamento(page);
  await provasCartaoAcao(page, 'desktop');
  await provasSeloComentarios(page);
  await provasAnexosCenario(page, 'desktop');
  await provasModoApresentacao(page);
  await provasRisquinhoDesafio(page);
  await provasComentarioDesafio(page);
  await provasApontamentoDesafio(page);
  await provasAdmHistorico(page);
  await provasBloqueioLancamento(page);
  await provasAreasInternas(page);
  await provasAcompanhamento(page);
  await provasTratamentoDesvio(page, 'desktop');
  await provasReflexoDre(page);
  await provasPadraoProjecao(page);
  await provasResumoStatus(page, 'desktop');
  await provasFilaAcao(page, 'desktop');
  await provasExcluirComOrigens(page);
  await provasCabecalhoProjetos(page, 'desktop');
  await provasModosPlano(page, 'desktop');
  await provasPopoverResumo(page, 'desktop');
  await noAnoDaCarga(page);
  await provasOrientacoes(page, 'desktop');
  await provasTextoCompleto(page, 'desktop');
  await provasBuscaAnalise(page, 'desktop');
  await provasGut(page);
  await noAnoPadrao(page);
  await provasExcluirUsuario(page);
  await provasFiltroResponsavel(page);
  await provasMatrizExecucao(page);
  await provasRotuloCelula(page);
  await provasExclusaoComVinculo(page);
  await provasPlanoDiretoAnalise(page);
  await provasCenarioPlanoAcao(page);
  await provasDatasAvulsas(page);
  const receitaPecuaria = await lancamentoDaProposta(page, '2 - PECUARIA', '1.1', '');
  await provasProjecao(page, 'desktop');
  await comPremissasNeutras(page, () => provasProjecaoProposta(page, 'desktop'));
  await provasProjecaoPremissas(page, 'desktop');
  await comPremissasNeutras(page, () => provasProjecaoFilial(page, 'desktop'));
  await provasProjecaoCorteDasFiliais(page, 'desktop');
  await provasProjecaoCorporativo(page, 'desktop');
  await provasProjecaoPessoas(page, 'desktop');
  await comPremissasNeutras(page, () => provasCrescimentoPorPremissa(page, 'desktop'), NEGOCIO_PREMISSAS);
  await comPremissasNeutras(page, () => provasCrescimentoPositivo(page, 'desktop'), NEGOCIO_PREMISSAS);
  await provasSinalNoCelular(page, 'desktop');
  await provasRecolherNivel(page, 'desktop');
  await provasNegocioUnico(page, 'desktop');
  await provasDesafioEExpansores(page, 'desktop');
  await provasDiretriz2027(page, 'desktop');
  await provasApoioDesafio(page, 'desktop');
  await provasAgrupamento(page, 'desktop');
  await provasRateioAdm(page, 'desktop');
  await provasTributosComoEComoFica(page, 'desktop');
  await provasFormato2027EEventos(page, 'desktop');
  await provasEstoque(page, 'desktop');
  await provasLancamentosEJuros(page, 'desktop');
  await lancamentoDaProposta(page, '2 - PECUARIA', '1.1', receitaPecuaria);
  await provasCenarioEImpressao(page, 'desktop');
  await provasPisoFaturamento(page, 'desktop');
  await provasNivel3(page, 'desktop');
  await lancamentoDaProposta(page, '2 - PECUARIA', '1.1', '');
  await provasVisaoDoAno(page, 'desktop');
  await provasPessoasEBeneficios(page, 'desktop');
  await provasProjecaoPremissasDoNegocio(page, 'desktop');
  await provasProjecaoNoPainel(page, 'desktop');
  await provasProjecaoNoDossie(page, 'desktop');
  // Fim do grupo da Projeção: o lançamento do cenário volta para o banco.
  await lancamentoDaProposta(page, '2 - PECUARIA', '1.1', receitaPecuaria);
  await voltarAoCorporativo(page);
  await provasOrdenarCenario(page);
  await provasOrdenarFatores(page);
  await provasOrdenarIndicadores(page);
  await provasMoverAnalise(page);
  await provasMoverEntreTabelas(page);
  await provasTratarForaDaOrdem(page, 'desktop');
  await provasJanelaModal(page, 'desktop');
  await provasSaidaDoModal(page, 'desktop');
  await provasMenuRecolhido(page, 'desktop');
  await provasLugarGuardado(page, 'desktop');
  await provasCelulaMetas(page, 'desktop');
  await provasCasasPercentual(page, 'desktop');
  await provasHorizonteIndicador(page, 'desktop');
  await provasAcumuladoAteOMes(page, 'desktop');
  await provasMesAMes(page, 'desktop');
  await provasAvisoAgregacao(page, 'desktop');
  await provasRevisarSemAnoAtual(page, 'desktop');
  await provasRevisaoMeta(page, 'desktop');
  await provasRolagemMetas(page, 'desktop');
  await noAnoDaCarga(page);
  await provasPainelSalaFixo(page, 'desktop');
  await noAnoPadrao(page);
  await provasImpactoNegocio(page);
  await provasDuasTelas(browser);
  await provasCadeado(browser);
  await provasCruzamentoNaSala(browser);
  await provasEtapaNaSala(browser);
  await provasQuestionarioTempestade(browser);
  // Por último no percurso do desktop: ele pinta meia dúzia de seções de lado e
  // mexe no contexto para isso. Provar que devolve tudo é metade do que ele
  // mede — deixá-lo antes das outras faria o rastro dele virar falha delas.
  await noAnoDaCarga(page);
  await provasDossie(page);
  await noAnoPadrao(page);

  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true,
  });
  const pageM = await entrar(ctxM, 'celular', erros);
  await percorrer(pageM, 'celular');
  await provasAtalhoCadastros(pageM, 'celular');
  await provasCiclo(pageM, 'celular');
  await provasAnoPadrao(pageM, 'celular');
  await provasCartaoAcao(pageM, 'celular');
  await provasResumoStatus(pageM, 'celular');
  await provasFilaAcao(pageM, 'celular');
  await provasCabecalhoProjetos(pageM, 'celular');
  await provasModosPlano(pageM, 'celular');
  await noAnoDaCarga(pageM);
  await provasOrientacoes(pageM, 'celular');
  await provasTextoCompleto(pageM, 'celular');
  await provasBuscaAnalise(pageM, 'celular');
  await noAnoPadrao(pageM);
  await provasTratarForaDaOrdem(pageM, 'celular');
  await provasJanelaModal(pageM, 'celular');
  await provasSaidaDoModal(pageM, 'celular');
  const receitaPecuariaM = await lancamentoDaProposta(pageM, '2 - PECUARIA', '1.1', '');
  await provasProjecao(pageM, 'celular');
  await comPremissasNeutras(pageM, () => provasProjecaoProposta(pageM, 'celular'));
  await provasProjecaoPremissas(pageM, 'celular');
  await comPremissasNeutras(pageM, () => provasProjecaoFilial(pageM, 'celular'));
  await provasProjecaoCorteDasFiliais(pageM, 'celular');
  await provasProjecaoCorporativo(pageM, 'celular');
  await provasProjecaoPessoas(pageM, 'celular');
  await comPremissasNeutras(pageM, () => provasCrescimentoPorPremissa(pageM, 'celular'), NEGOCIO_PREMISSAS);
  await comPremissasNeutras(pageM, () => provasCrescimentoPositivo(pageM, 'celular'), NEGOCIO_PREMISSAS);
  await provasSinalNoCelular(pageM, 'celular');
  await provasRecolherNivel(pageM, 'celular');
  await provasNegocioUnico(pageM, 'celular');
  await provasDesafioEExpansores(pageM, 'celular');
  await provasDiretriz2027(pageM, 'celular');
  await provasApoioDesafio(pageM, 'celular');
  await provasAgrupamento(pageM, 'celular');
  await provasRateioAdm(pageM, 'celular');
  await provasEstoque(pageM, 'celular');
  await provasLancamentosEJuros(pageM, 'celular');
  await lancamentoDaProposta(pageM, '2 - PECUARIA', '1.1', receitaPecuariaM);
  await provasCenarioEImpressao(pageM, 'celular');
  await provasPisoFaturamento(pageM, 'celular');
  await provasNivel3(pageM, 'celular');
  await lancamentoDaProposta(pageM, '2 - PECUARIA', '1.1', '');
  await provasVisaoDoAno(pageM, 'celular');
  await provasPessoasEBeneficios(pageM, 'celular');
  await provasProjecaoNoPainel(pageM, 'celular');
  await provasProjecaoNoDossie(pageM, 'celular');
  await lancamentoDaProposta(pageM, '2 - PECUARIA', '1.1', receitaPecuariaM);
  await voltarAoCorporativo(pageM);
  await provasMenuRecolhido(pageM, 'celular');
  await provasLugarGuardado(pageM, 'celular');
  await provasCelulaMetas(pageM, 'celular');
  await provasCasasPercentual(pageM, 'celular');
  await provasHorizonteIndicador(pageM, 'celular');
  await provasAcumuladoAteOMes(pageM, 'celular');
  await provasMesAMes(pageM, 'celular');
  await provasAvisoAgregacao(pageM, 'celular');
  await provasRevisarSemAnoAtual(pageM, 'celular');
  await provasRevisaoMeta(pageM, 'celular');
  await provasRolagemMetas(pageM, 'celular');
  await provasTratamentoDesvio(pageM, 'celular');
  await noAnoDaCarga(pageM);
  await provasPainelSalaFixo(pageM, 'celular');
  await noAnoPadrao(pageM);

  // O formulário da ação corre em contexto PRÓPRIO, nas duas larguras.
  //
  // Próprio porque a Web Speech API não existe no headless e o microfone só é
  // desenhado se o navegador a expuser: sem simulá-la, a prova das ferramentas
  // do campo de texto ficaria verde por ausência do que ela mede. Simular as
  // DUAS (`SpeechRecognition` e a `webkit`) porque o headless define a nativa,
  // que não fala, e o código prefere ela. E em contexto separado, não nos de
  // cima, para não trocar o layout das outras provas — todo textarea do sistema
  // ganharia um botão que hoje elas medem sem.
  //
  // Nas duas larguras porque as fichas dos dias são o caso em que o celular
  // difere de verdade: sete nomes numa fileira só cabem no computador.
  for (const [rot, vp] of [['desktop', { width: 1500, height: 700 }],
    ['celular', { width: 390, height: 844 }]]) {
    const ctxV = await browser.newContext({
      ...vp && { viewport: vp }, reducedMotion: 'reduce',
      isMobile: rot === 'celular', hasTouch: rot === 'celular',
    });
    // Sem a permissão, `clipboard.writeText` falha calado e o Ctrl+V não cola
    // nada: a prova de colar ficaria verde medindo um campo que ninguém tocou.
    await ctxV.grantPermissions(['clipboard-read', 'clipboard-write']);
    await ctxV.addInitScript(() => {
      class Reconhecedor { start() {} stop() {} }
      window.SpeechRecognition = Reconhecedor;
      window.webkitSpeechRecognition = Reconhecedor;
    });
    const pageV = await entrar(ctxV, rot, erros);
    await provasAcao(pageV, rot);
    await ctxV.close();
  }

  await browser.close();
  process.exit(relatar(ok, bad, erros));
})().catch((e) => { console.error('ERRO:', e.message); process.exit(2); });
