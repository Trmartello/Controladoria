/**
 * Tabela larga e comprida, com o cabeçalho e a barra de rolagem sempre à vista (cliente, 2026-12-23, prévia aprovada).
 *
 * A tabela de Metas tem até vinte e três colunas e dezenas de linhas. A barra de rolagem do navegador ficava no fim da
 * tabela — era preciso descer até o último indicador para andar de lado —, e o cabeçalho sumia ao descer, deixando os
 * números sem o nome do mês.
 *
 * O `position: sticky` sozinho não resolve: a caixa que rola de lado (`overflow-x: auto`) vira o contexto do sticky, e
 * o cabeçalho grudaria no topo DELA, que sai da tela junto. Limitar a altura da caixa daria duas barras verticais. Por
 * isso, em volta da caixa:
 *  - em cima, uma CÓPIA do cabeçalho, grudada logo abaixo da topbar, que aparece quando o de verdade sai da tela;
 *  - embaixo, uma barra de rolagem grudada no pé da janela, que anda junto com a caixa.
 *
 * A cópia é feita de `div`, não de `th`, e não leva os `data-*`: quem procura o cabeçalho (código e prova) acha um só.
 * Ela é `aria-hidden` — o leitor de tela lê a tabela —, e o clique nela vai para o botão de verdade.
 */
const Rolagem = {
  /** `estado` guarda a posição lateral entre uma repintura e outra; `chave` diz de que conteúdo ela é. */
  montar(caixa, estado = {}, chave = '') {
    const tabela = caixa.querySelector('table');
    const ths = [...tabela.querySelectorAll('thead th')];
    const fora = document.createElement('div');
    fora.className = 'rolagem';
    caixa.before(fora);
    const topo = document.createElement('div');
    topo.className = 'rolagem-topo d-print-none';
    topo.setAttribute('aria-hidden', 'true');
    topo.hidden = true;
    topo.innerHTML = '<div class="rolagem-janela"><div class="rolagem-linha"></div></div>';
    const janela = topo.firstElementChild;
    const linha = janela.firstElementChild;
    const barra = document.createElement('div');
    barra.className = 'rolagem-barra d-print-none';
    barra.tabIndex = -1;
    barra.setAttribute('aria-hidden', 'true');
    barra.innerHTML = '<div></div>';
    fora.append(topo, caixa, barra);
    caixa.classList.add('rolagem-caixa');

    const copias = ths.map((th) => {
      const c = document.createElement('div');
      c.className = 'rolagem-cel';
      const botao = th.querySelector('button');
      if (botao) {
        const b = document.createElement('button');
        b.type = 'button';
        b.tabIndex = -1;
        b.className = botao.className;
        b.title = botao.title;
        b.innerHTML = botao.innerHTML;
        b.addEventListener('click', () => botao.click());
        c.append(b);
      } else c.textContent = th.textContent;
      linha.append(c);
      return c;
    });

    const medir = () => {
      if (!caixa.offsetWidth) return; // seção escondida: não há o que medir
      ths.forEach((th, k) => {
        const e = getComputedStyle(th);
        const c = copias[k].style;
        c.width = `${th.getBoundingClientRect().width}px`;
        c.justifyContent = e.textAlign === 'center' ? 'center' : 'flex-start';
        c.fontWeight = e.fontWeight;
        const preso = e.position === 'sticky';
        c.position = preso ? 'sticky' : '';
        c.zIndex = preso ? '1' : '';
        c.left = preso && e.left !== 'auto' ? e.left : '';
        c.right = preso && e.left === 'auto' ? e.right : '';
      });
      linha.style.width = `${tabela.getBoundingClientRect().width}px`;
      linha.style.height = `${ths[0].getBoundingClientRect().height}px`;
      barra.firstElementChild.style.width = `${caixa.scrollWidth}px`;
      barra.hidden = caixa.scrollWidth <= caixa.clientWidth + 1;
      acompanhar();
      aparecer();
    };
    const acompanhar = () => {
      janela.scrollLeft = caixa.scrollLeft;
      if (Math.abs(barra.scrollLeft - caixa.scrollLeft) > 1) barra.scrollLeft = caixa.scrollLeft;
    };
    // O cabeçalho de verdade passou da topbar, e a tabela ainda não acabou: a cópia entra no lugar dele.
    const aparecer = () => {
      const limite = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
      const t = tabela.getBoundingClientRect();
      const h = ths[0].getBoundingClientRect().height;
      const escondida = !(t.height && t.top < limite && t.bottom > limite + h);
      if (escondida === topo.hidden) return;
      topo.hidden = escondida;
      if (!escondida) acompanhar(); // escondida, a cópia não rola: alcança a posição lateral ao aparecer
    };

    if (estado.chave === chave && estado.x) caixa.scrollLeft = estado.x;
    estado.chave = chave;
    caixa.addEventListener('scroll', () => { estado.x = caixa.scrollLeft; acompanhar(); }, { passive: true });
    barra.addEventListener('scroll', () => {
      if (Math.abs(barra.scrollLeft - caixa.scrollLeft) > 1) caixa.scrollLeft = barra.scrollLeft;
    }, { passive: true });
    // Os ouvintes da janela saem sozinhos quando a seção é repintada e esta caixa deixa o documento.
    const solto = () => !caixa.isConnected;
    const aoRolar = () => { if (solto()) desligar(); else aparecer(); };
    const observador = new ResizeObserver(() => { if (solto()) desligar(); else medir(); });
    const desligar = () => { observador.disconnect(); window.removeEventListener('scroll', aoRolar); };
    window.addEventListener('scroll', aoRolar, { passive: true });
    observador.observe(tabela);
    observador.observe(caixa);
    medir();
  },
};
