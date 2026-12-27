// Metas — Fase 6: métricas-âncora por horizonte + tabela plurianual meta × real.

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const SecaoMetas = {
  plan: null,
  dados: null,

  /**
   * Qual ano está aberto mês a mês.
   *
   * `undefined` = ninguém escolheu ainda, e vale o **ano em execução do ciclo**
   * (que vem do servidor); `null` = alguém fechou de propósito. A diferença
   * existe para o fechamento sobreviver às repinturas da seção — sem ela, o ano
   * reabriria sozinho a cada troca de ano ou gravação, e o controle pareceria
   * quebrado.
   *
   * **Não vai para o `localStorage`**, e isso é decisão, não esquecimento: o ano
   * em execução é do ciclo justamente para ser o mesmo para todo mundo (ver
   * `App\Services\Metas`). Guardar aqui qual ano cada navegador deixou aberto
   * faria cada pessoa voltar a um ano diferente do mesmo plano — que é o que a
   * decisão do cliente recusou.
   */
  anoAberto: undefined,

  /**
   * O ano em execução do plano, como o servidor o resolveu (`ciclo.ano_execucao`
   * ou o corrente). É ele, e só ele, que se lança mês a mês — nos demais anos a
   * tabela tem um campo por ano, e nenhum mês.
   */
  anoExecucao: null,

  /**
   * Como o ano é formado a partir dos meses, escrito para ler na linha.
   * Catálogo único: o rótulo da tabela, o do cadastro e o do aviso saem daqui.
   */
  ROTULO_AGREGACAO: {
    SOMA: 'soma dos meses',
    MEDIA: 'média dos meses',
    ULTIMO: 'último mês',
  },

  /**
   * A agregação que a UNIDADE sugere — e só ela.
   *
   * Percentual, índice, "x" e prazo em dias não somam: doze margens de 14%
   * somadas dão 168%, um número que não existe e que não parece errado na tela.
   * Esses a unidade denuncia, e o cadastro já abre com a média marcada.
   *
   * O que a unidade **não** sabe dizer é saldo de fluxo: estoque, dívida e
   * capital de giro são R$ como o faturamento é R$, e valem pelo ÚLTIMO mês, não
   * pela soma. Por isso a função devolve `null` nesses casos em vez de arriscar:
   * sugerir soma para um saldo seria errar com cara de acerto, que é pior do que
   * não sugerir.
   */
  agregacaoSugerida(unidade) {
    const u = String(unidade || '').toLocaleLowerCase('pt-BR').trim();
    if (!u) return null;
    if (u.includes('%') || u === 'x' || u.includes('índice') || u.includes('indice')
      || u.includes('dias')) return 'MEDIA';
    return null;
  },

  /**
   * O aviso de agregação suspeita, na própria linha.
   *
   * Existe por um motivo datado: os indicadores cadastrados antes de a coluna
   * existir nasceram todos com SOMA, inclusive os percentuais — e a conferência
   * disso, sem este selo, significa abrir o cadastro de um por um. Aqui ela é
   * uma varredura de olho, e o conserto são dois cliques.
   *
   * Ele **não corrige nada sozinho**: a agregação é decisão de quem cadastra, e
   * há caso legítimo de percentual que soma (pontos de participação ganhos no
   * ano, por exemplo). Avisar e deixar decidir é diferente de consertar por
   * conta própria e avisar depois — e, nas metas, o conserto errado só
   * apareceria meses adiante, no fechamento do ano.
   */
  avisoAgregacao(ind) {
    const sugerida = this.agregacaoSugerida(ind.unidade);
    if (!sugerida || sugerida === ind.agregacao) return '';
    return `<span class="badge text-bg-warning ms-1" title="Indicador em «${Modal.esc(ind.unidade)}»
      somando os meses: doze margens somadas dão um número que não existe. O recomendado aqui é
      ${this.ROTULO_AGREGACAO[sugerida]} — confira no cadastro (✎).">revisar o ano</span>`;
  },

  /* ── O atingimento ATÉ O MÊS LANÇADO e o DO ANO ───────────────────────────
   * Cliente, 2026-12-23, prévia aprovada: lançou em janeiro o realizado igual à meta e a coluna do ano dizia "8%" —
   * um mês de realizado contra doze de meta. Agora o ano tem DOIS percentuais: "100% até jan" (os meses com realizado
   * lançado contra a meta DESSES meses — dá a cor e o "na meta") e "8% do ano" (contra a meta cheia).
   *
   * Substitui o corte pelo mês do calendário (2026-11-03): mês ainda não lançado não derruba mais o percentual. E
   * mantém o pedido de 2026-11-09, "quando lança o realizado não deve interferir na meta total do ano": a META da
   * coluna do ano é sempre a do ano inteiro; quem anda com o lançamento é só o percentual.
   */
  /**
   * O último mês que o CALENDÁRIO do ano em execução já alcançou. Não entra em conta nenhuma: serve ao aviso
   * "Sem realizado de <mês>" do Acompanhamento. Ano futuro não tem corte.
   */
  mesDeCorte() {
    if (!this.anoExecucao) return null;
    const hoje = new Date();
    if (this.anoExecucao < hoje.getFullYear()) return 12;
    return this.anoExecucao === hoje.getFullYear() ? hoje.getMonth() + 1 : null;
  },

  /**
   * Agrega os meses de `{mes: valor}` pela regra do indicador — só os de `quais`, quando informado.
   *
   * Espelha `Metas::agregar` do servidor: mês sem valor não entra em conta nenhuma, nem no numerador nem no
   * denominador, senão a média de um trimestre lançado sairia dividida por doze. Mantê-las iguais importa: a do
   * servidor fecha o ano, esta mostra o caminho até aqui.
   */
  agregarMeses(meses, agregacao, quais = null) {
    const pares = Object.entries(meses || {})
      .map(([m, v]) => [Number(m), v])
      .filter(([m, v]) => m >= 1 && (!quais || quais.includes(m)) && v !== null && v !== undefined && v !== '');
    if (!pares.length) return null;
    const valores = pares.map(([, v]) => Number(v));
    if (agregacao === 'MEDIA') return valores.reduce((a, b) => a + b, 0) / valores.length;
    if (agregacao === 'ULTIMO') return Number(pares.sort((a, b) => a[0] - b[0]).pop()[1]);
    return valores.reduce((a, b) => a + b, 0);
  },

  /**
   * Os meses com realizado E meta de um ano, e os dois lados agregados só neles. `null` quando não há mês em comum
   * (meta só anual, ou sem realizado): aí a comparação é a do ano. `parcial` diz que ainda falta mês da meta — com o
   * ano todo lançado, os dois percentuais seriam o mesmo.
   */
  janelaLancada(ind, meta, real) {
    const com = (e) => Object.entries((e && e.meses) || {})
      .filter(([, v]) => v !== null && v !== undefined && v !== '').map(([m]) => Number(m));
    const daMeta = com(meta);
    const meses = com(real).filter((m) => daMeta.includes(m)).sort((a, b) => a - b);
    if (!meses.length) return null;
    const ultimo = meses[meses.length - 1];
    return {
      meses,
      ate: MESES_CURTOS[ultimo - 1],
      parcial: meses.length < daMeta.length,
      meta: this.agregarMeses(meta.meses, ind.agregacao, meses),
      real: this.agregarMeses(real.meses, ind.agregacao, meses),
    };
  },

  fmt(v, casas = 2) {
    return v === null || v === undefined || v === ''
      ? '—'
      : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: casas });
  },

  /**
   * Casas decimais dos indicadores: TRÊS, em todos (pedido do cliente,
   * 2026-11-19). Primeiro pedido foi para os em %; no mesmo dia veio o "Custo
   * Operacional por Litro" (R$ / Litro, meta 0,04), que também precisa da
   * terceira casa — e decidir pela unidade deixava de fora toda unidade
   * fracionada que não tivesse "%" no nome. O filtro de digitação, a formatação e
   * o "Revisar metas" seguem este número.
   */
  casas() {
    return 3;
  },

  /**
   * Qual par meta × real de um indicador se mostra — e se ele foi atingido.
   *
   * Mora aqui, numa função só, porque a **Matriz de Execução** (na Cascata) lê
   * pela mesma regra: escrita duas vezes, ela divergiria, e as duas telas
   * passariam a dizer números diferentes do mesmo indicador.
   *
   * **O ano de referência é o ano em EXECUÇÃO** (`anoRef`, do ciclo), e isso é
   * correção do cliente (2026-10-26) sobre o que havia: o ano do ÚLTIMO real
   * lançado. A regra antiga fazia a matriz dizer "35 (2030) / meta 30" — um
   * indicador com real lançado em 2030 passava a ser lido por 2030 enquanto o
   * plano estava executando 2027, e cada linha da matriz falava de um ano
   * diferente. A objeção que justificava a regra antiga (em 2026, um ciclo que
   * começa em 2027 deixaria tudo em "—") morreu quando o ano em execução virou
   * cadastro: `Metas::anoEmExecucao` devolve sempre um ano DENTRO do ciclo.
   *
   * Sem `anoRef` — chamador que não tem o ciclo em mãos — vale a regra antiga,
   * para a tela não ficar vazia; as duas que chamam hoje passam o ano, e a
   * bateria prova isso nas duas.
   */
  metaReal(i, anoRef = null) {
    const reais = i.reais || [];
    const metas = i.metas || [];
    const ano = anoRef
      ? Number(anoRef)
      : ((reais[reais.length - 1] || {}).ano ?? (metas[0] || {}).ano ?? null);
    const realAno = reais.find((r) => r.ano == ano) || null;
    const metaAno = metas.find((m) => m.ano == ano) || null;
    // `valor` é sempre o do ano inteiro; quem diz se atingiu é a janela dos meses lançados (ver `janelaLancada`).
    const janela = realAno && metaAno ? this.janelaLancada(i, metaAno, realAno) : null;
    const vr = janela ? janela.real : realAno?.valor ?? null;
    const vm = janela ? janela.meta : metaAno?.valor ?? null;
    const atingiu = vr === null || vm === null ? null
      : (i.sentido === 'MENOR_MELHOR' ? Number(vr) <= Number(vm) : Number(vr) >= Number(vm));
    return { real: realAno, meta: metaAno, ano, atingiu, janela };
  },

  /**
   * O indicador que não atingiu a meta está DENTRO da tolerância da ficha? (cliente, 2026-12-27)
   *
   * `null` = sem tolerância, já na meta ou sem número para comparar: vale a regra de sempre. A folga é % da meta, para
   * baixo quando maior é melhor e para cima quando menor é melhor, e compara os MESMOS números de `metaReal` (os meses
   * lançados). Dentro da tolerância não é meta atingida: só diz que está perto.
   */
  dentroDaTolerancia(ind, { real, meta, janela, atingiu }) {
    const t = Number(ind.tolerancia) || 0;
    if (atingiu !== false || !t) return null;
    const vr = Number(janela ? janela.real : real.valor);
    const vm = Number(janela ? janela.meta : meta.valor);
    // Folga mínima de arredondamento: 95% de 18 é 17,099999… na conta do navegador, e 17,1 tem de passar.
    const folga = Math.abs(vm) * t / 100 + Math.abs(vm) * 1e-9;
    return ind.sentido === 'MENOR_MELHOR' ? vr <= vm + folga : vr >= vm - folga;
  },

  /**
   * A célula da tabela — leitura e lançamento no MESMO lugar.
   *
   * Era um par de botões (M e R) abrindo um modal com a série inteira: para
   * corrigir um ano era preciso abrir o formulário, achar o campo no meio de
   * dez e salvar tudo. Agora clica-se no número e digita-se por cima, que é o
   * gesto da planilha de onde estes dados vêm.
   *
   * `type=text` com `inputmode=decimal`, e não `type=number`: o campo numérico
   * do navegador devolve `.value` VAZIO quando o conteúdo não casa com o locale
   * dele — quem digitasse "13,5" em português gravaria nada, sem nada na tela
   * dizendo isso. O filtro de digitação é o mesmo do campo de dinheiro
   * (`Modal.ligarMoedas`), **com negativos permitidos**: meta de resultado
   * financeiro e de dívida é negativa, e recusar o sinal aqui seria recusar o
   * número certo.
   *
   * **Célula derivada não se digita.** No REAL, o ano cujo valor vem dos meses
   * é só leitura: deixá-lo editável aceitaria um número que a leitura ignora na
   * linha seguinte — o pior tipo de campo, o que parece ter funcionado.
   */
  /**
   * O número que uma célula MOSTRA — mês a mês ou no ano.
   *
   * Existe para a linha de atingimento dividir exatamente o que as duas linhas
   * de cima exibem. Com duas contas separadas, o percentual sairia de um valor
   * e a leitura de outro, e a divisão não fecharia com a coluna — o tipo de
   * erro que ninguém reporta porque cada número, sozinho, parece certo.
   */
  valorDaCelula(ind, ano, entrada, mes = 0) {
    if (mes !== 0) {
      return entrada && entrada.meses ? entrada.meses[mes] ?? null : null;
    }
    return entrada ? entrada.valor : null;
  },

  /**
   * A largura do campo é a do número que ele mostra (cliente, 2026-12-23: "6.438.67…" cortado nos meses). Campo de
   * texto não cresce com o conteúdo como uma célula comum: sem isto a coluna fica do tamanho do campo, e o fim do
   * valor some. `ch` é a largura do algarismo; ponto e vírgula ocupam menos da metade disso.
   */
  larguraCelula(texto) {
    const t = String(texto);
    const separadores = (t.match(/[.,]/g) || []).length;
    return `min-width:calc(${Math.max(5, t.length - separadores / 2)}ch + 14px)`;
  },

  celula(ind, tipo, ano, entrada, mes = 0) {
    const anual = mes === 0;
    const casas = this.casas(ind);
    const bruto = this.valorDaCelula(ind, ano, entrada, mes);
    // **Um caminho de lançamento por ano** (decisão do cliente): o ano em
    // execução é lançado MÊS A MÊS e a célula do ano mostra o total, sem campo;
    // os demais anos recebem o valor anual e não têm meses. Dois campos para o
    // mesmo ano — o anual e os doze — é que produziam os dois números do mesmo
    // ano se contradizendo na mesma linha.
    const derivada = anual && ano === this.anoExecucao;
    const classe = `valor${derivada ? ' celula-derivada' : ''}${anual ? '' : ' celula-mes'}`;
    // Os marcadores ficam no `<td>` e não no campo: a célula derivada não tem
    // campo nenhum, e é justamente ela que precisa ser reencontrada e repintada
    // quando um mês muda.
    const marcas = `data-celula-ind="${ind.id}" data-tipo="${tipo}" data-ano="${ano}" data-mes="${mes}"`;
    if (!App.podeEditar() || derivada) {
      const dica = derivada ? ' title="Total dos meses deste ano — para mudar, lance no mês"' : '';
      return `<td class="${classe}" ${marcas}${dica}>${this.fmt(bruto, casas)}</td>`;
    }
    const quando = anual ? ano : `${MESES_CURTOS[mes - 1]}/${ano}`;
    const pendente = tipo === 'META' ? this.pendenteDaCelula(ind, ano, mes) : null;
    return `<td class="${classe}" ${marcas}>
      <input type="text" class="celula-valor" inputmode="decimal" data-sinal autocomplete="off"
        style="${this.larguraCelula(this.fmt(bruto, casas))}"
        value="${Modal.esc(this.fmt(bruto, casas))}" data-bruto="${bruto ?? ''}" data-casas="${casas}"
        data-ind="${ind.id}" data-tipo="${tipo}" data-ano="${ano}" data-mes="${mes}"
        aria-label="${tipo === 'META' ? 'Meta' : 'Realizado'} de ${quando} — ${Modal.esc(ind.nome)}">
      ${pendente ? `<small class="meta-pendente" title="Revisão aguardando aprovação">→ ${
    Modal.esc(this.valorOuVazio(ind, pendente.novo))}</small>` : ''}
    </td>`;
  },

  /**
   * As células de um ano numa linha.
   *
   * O ano em EXECUÇÃO sai em doze meses e, **no fim**, o total ("abrir mês a
   * mês e totalizar o ano no final"); qualquer outro ano é uma célula só, com o
   * valor anual. Recolher o ano em execução mostra só o total dele — é leitura,
   * e o lançamento continua sendo no mês.
   */
  celulasDoAno(ind, tipo, ano, entrada) {
    if (ano !== this.anoAberto) return this.celula(ind, tipo, ano, entrada);
    return MESES_CURTOS.map((_, i) => this.celula(ind, tipo, ano, entrada, i + 1)).join('')
      + this.celula(ind, tipo, ano, entrada);
  },

  /**
   * O atingimento de uma célula: quanto o realizado cumpriu da meta
   * (pedido do cliente, 2026-11-09 — "deve conter o percentual do atingimento
   * no mês").
   *
   * Duas coisas que não devem ser desfeitas:
   *
   * **O percentual é sempre `realizado ÷ meta`** (decisão do cliente,
   * 2026-11-19 — até ali «menor melhor» dividia ao contrário, `meta ÷ real`).
   * O número diz quanto do que foi pedido se realizou, nos dois sentidos; quem
   * diz se isso é bom é a COR: o `atingiu` sai da MESMA comparação que
   * `metaReal` já usa, e em «menor melhor» ficar em 80% da meta é verde.
   *
   * **Sinal negativo não vira percentual.** Meta de resultado financeiro e de
   * dívida é negativa, e `−50 ÷ −100 = 50%` diria "metade do caminho" para
   * quem, em «maior melhor», já superou a meta. Não há divisão honesta aí:
   * a célula mostra "—" e explica no balão, e a COR continua dizendo a
   * verdade, porque a comparação de `atingiu` funciona com negativo.
   */
  atingimento(ind, ano, meta, real, mes = 0) {
    return this.razao(ind, this.valorDaCelula(ind, ano, meta, mes), this.valorDaCelula(ind, ano, real, mes));
  },

  /** realizado ÷ meta, com a cor (`atingiu`) e o motivo de não haver percentual. */
  razao(ind, m, r) {
    if (m === null || m === undefined || m === '' || r === null || r === undefined || r === '') {
      return { pct: null, atingiu: null, motivo: 'Sem meta ou sem realizado neste período.' };
    }
    const vm = Number(m);
    const vr = Number(r);
    if (!isFinite(vm) || !isFinite(vr)) {
      return { pct: null, atingiu: null, motivo: 'Valor não numérico.' };
    }
    const menor = ind.sentido === 'MENOR_MELHOR';
    const atingiu = menor ? vr <= vm : vr >= vm;
    if (vm === 0) {
      return { pct: null, atingiu, motivo: 'Meta zero: não há percentual a calcular.' };
    }
    if (vm < 0 || vr < 0) {
      return {
        pct: null,
        atingiu,
        motivo: 'Valor negativo: a divisão inverteria o sentido do percentual. '
          + 'A cor continua indicando se a meta foi atingida.',
      };
    }
    return { pct: vr / vm, atingiu, motivo: '' };
  },

  /**
   * O atingimento de um ANO, pronto para mostrar: `principal` ("100% até jan", que dá a cor), `doAno` ("8% do ano",
   * vazio quando não acrescenta nada) e o balão. Uma função só para Metas, cartões, Matriz de Execução e Acompanhamento.
   */
  atingimentoDoAno(ind, meta, real) {
    const texto = (p) => (p === null ? '—'
      : `${(100 * p).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`);
    const ano = this.razao(ind, meta ? meta.valor : null, real ? real.valor : null);
    const janela = meta && real ? this.janelaLancada(ind, meta, real) : null;
    const menor = ind.sentido === 'MENOR_MELHOR' ? '; menor melhor: até 100% é verde' : '';
    if (!janela || !janela.parcial) {
      return { ...ano, principal: texto(ano.pct), doAno: '',
        dica: ano.motivo || `Atingimento do ano (realizado ÷ meta${menor}).` };
    }
    const j = this.razao(ind, janela.meta, janela.real);
    const c = this.casas(ind);
    return {
      ...j,
      principal: `${texto(j.pct)} até ${janela.ate}`,
      doAno: ano.pct === null ? '' : `${texto(ano.pct)} do ano`,
      dica: `${j.motivo ? `${j.motivo} ` : ''}Meses com realizado (${janela.meses.map((m) => MESES_CURTOS[m - 1]).join(', ')}): `
        + `${this.fmt(janela.real, c)} de ${this.fmt(janela.meta, c)}${menor}. `
        + `No ano: ${this.fmt(real.valor, c)} de ${this.fmt(meta.valor, c)}.`,
    };
  },

  celulaAtingimento(ind, ano, meta, real, mes = 0) {
    const a = mes ? this.atingimento(ind, ano, meta, real, mes) : this.atingimentoDoAno(ind, meta, real);
    const cor = a.atingiu === null
      ? 'text-muted'
      : (a.atingiu ? 'text-success fw-bold' : 'text-danger fw-bold');
    const texto = !mes ? `${a.principal}${a.doAno ? `<small class="pct-do-ano">${a.doAno}</small>` : ''}`
      : a.pct === null ? '—' : `${(100 * a.pct).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;
    const dica = !mes ? a.dica : a.motivo || `Atingimento de ${MESES_CURTOS[mes - 1]}/${ano} (realizado ÷ meta${
      ind.sentido === 'MENOR_MELHOR' ? '; menor melhor: até 100% é verde' : ''}).`;
    return `<td class="valor${mes ? ' celula-mes' : ''} celula-atingimento ${cor}"
      data-atingimento-ind="${ind.id}" data-ano="${ano}" data-mes="${mes}"
      title="${Modal.esc(dica)}">${texto}</td>`;
  },

  /** A linha de atingimento de um ano, espelhando `celulasDoAno`. */
  celulasAtingimentoDoAno(ind, ano, meta, real) {
    if (ano !== this.anoAberto) return this.celulaAtingimento(ind, ano, meta, real);
    return MESES_CURTOS.map((_, i) => this.celulaAtingimento(ind, ano, meta, real, i + 1)).join('')
      + this.celulaAtingimento(ind, ano, meta, real);
  },

  /**
   * O cabeçalho de um ano.
   *
   * **Só o ano em execução abre mês a mês** — os demais são um número e nada
   * mais. Oferecer os doze meses em todo ano convidaria a lançar mensal num ano
   * que o plano trata como anual, e aí o mesmo ano teria duas verdades.
   */
  cabecalhoAno(ano) {
    if (ano !== this.anoExecucao) return `<th class="col-ano">${ano}</th>`;
    if (ano !== this.anoAberto) {
      return `<th class="col-ano"><button type="button" class="btn-ano" data-abrir-ano="${ano}"
        title="Abrir ${ano} mês a mês" aria-expanded="false">${ano} <span aria-hidden="true">▸</span></button></th>`;
    }
    return MESES_CURTOS.map((m) => `<th class="col-mes">${m}</th>`).join('')
      + `<th class="col-ano col-total"><button type="button" class="btn-ano" data-fechar-ano="${ano}"
        title="Recolher os meses de ${ano} (o lançamento continua sendo no mês)."
        aria-expanded="true">${ano} <span aria-hidden="true">▾</span></button></th>`;
  },

  /**
   * O horizonte do indicador, na linha dele (pedido do cliente, 2026-11-02).
   *
   * Era texto solto («… · H1 · ano: soma dos meses»), e o único jeito de mexer
   * nele era o ✎ — que fica na ÚLTIMA coluna de uma tabela de quatorze a vinte
   * e três colunas, atrás de toda a rolagem lateral. Quem abria a tela não
   * tinha como saber que aquele H1 era editável, nem onde.
   *
   * Agora o vínculo é um controle, no lugar onde ele já era lido e sem sair da
   * coluna parada à esquerda: com horizonte, um selo com × que desvincula;
   * sem horizonte, um «+ horizonte» que abre o mesmo formulário do ✎ (é o
   * próprio `data-editar`, para não existir um segundo caminho até o modal).
   */
  seloHorizonte(i) {
    const pode = App.podeEditar();
    if (!i.horizonte_id) {
      return pode
        ? ` · <button type="button" class="btn-vincular-horizonte" data-editar="${i.id}"
            title="Vincular este indicador a um horizonte do ciclo">+ horizonte</button>`
        : ' · sem horizonte';
    }
    const nome = Modal.esc(i.horizonte_nome || '');
    return ` · <span class="selo-horizonte" title="Horizonte de referência: ${nome}">${nome}${pode
      ? `<button type="button" class="desvincular-horizonte"
          data-desvincular-horizonte="${i.id}"
          title="Desvincular este indicador do horizonte"
          aria-label="Desvincular do horizonte">×</button>`
      : ''}</span>`;
  },

  /** Os cartões de métrica-âncora, repintados sozinhos a cada gravação. */
  cartoes(horizontes, indicadores) {
    return horizontes.map((h) => {
      const ancoras = indicadores.filter((i) => Number(i.metrica_ancora) && i.horizonte_id == h.id);
      const itens = ancoras.map((i) => {
        const { real, meta, atingiu } = this.metaReal(i, this.anoExecucao);
        const a = real && meta ? this.atingimentoDoAno(i, meta, real) : null;
        const dica = a ? a.dica : '';
        return `<div class="linha-ancora d-flex justify-content-between align-items-baseline gap-2 mt-1">
          <span class="small">${Modal.esc(i.nome)} <span class="text-muted">(${Modal.esc(i.unidade)})</span></span>
          <span class="text-nowrap small ${atingiu === null ? 'text-muted' : atingiu ? 'text-success fw-bold' : 'text-danger fw-bold'}"
            ${dica ? `title="${Modal.esc(dica)}"` : ''}>
            ${real ? `${this.fmt(real.valor, this.casas(i))} <span class="text-muted">(${Modal.esc(String(real.ano))})</span>` : 'sem real'}
            ${meta ? ` / meta ${this.fmt(meta.valor, this.casas(i))}` : ''}
            ${a && a.doAno ? `<span class="d-block text-end" data-ancora-pct>${a.principal} <small class="text-muted fw-normal">· ${a.doAno}</small></span>` : ''}
          </span>
        </div>`;
      }).join('');
      return `<div class="col-md-4">
        <div class="card h-100">
          <div class="card-body py-2 px-3">
            <strong>${Modal.esc(h.nome)} · ${Modal.esc(h.tema)}</strong>
            <span class="badge badge-ancora ms-1">${ancoras.length} âncora${ancoras.length === 1 ? '' : 's'}</span>
            ${itens || '<div class="text-muted small mt-1">Nenhuma métrica-âncora definida para este horizonte.</div>'}
          </div>
        </div>
      </div>`;
    }).join('');
  },

  /** O recado de erro da gravação em célula, que não tem modal para mostrá-lo. */
  avisar(texto) {
    const caixa = document.querySelector('[data-aviso-metas]');
    if (!caixa) return;
    caixa.textContent = texto || '';
    caixa.classList.toggle('d-none', !texto);
  },

  /**
   * Grava UMA célula e repinta o que ela muda.
   *
   * O servidor devolve a série inteira do indicador já recalculada, e é dela
   * que a tela se serve: refazer a agregação aqui seria uma segunda cópia da
   * regra, no idioma errado. Recarregar a seção também não serve — mataria o
   * foco de quem está percorrendo a linha com Tab.
   */
  // ── Confiança do indicador (Acompanhamento, Fase 2 item 3 — cliente, 2026-12-22) ──────────────────────
  CONF: { NO_RITMO: ['c-ritmo', 'No ritmo'], ATENCAO: ['c-atencao', 'Atenção'], EM_RISCO: ['c-risco', 'Em risco'] },
  MESES_CURTOS: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],

  /** O último mês com realizado do ano em execução (0 = nenhum). */
  ultimoMesReal(ind, ano) {
    const real = (ind.reais || []).find((r) => r.ano == ano);
    return Math.max(0, ...Object.entries(real?.meses || {}).filter(([, v]) => v !== null && v !== '').map(([m]) => Number(m)));
  },

  /**
   * A confiança é OBRIGATÓRIA (cliente, 2026-12-23): o mês cuja resposta falta, ou `null`. É sempre o ÚLTIMO mês com
   * realizado — quem lança janeiro, fevereiro e março responde uma vez, por março. O número nunca espera a resposta:
   * grava na hora, e a pendência fica à vista aqui e na pauta do Acompanhamento.
   */
  confiancaPendente(ind, ano) {
    const mes = this.ultimoMesReal(ind, ano);
    const c = ind.confianca;
    return mes && !(c && Number(c.ano) === Number(ano) && Number(c.mes) >= mes) ? mes : null;
  },

  /** O selo da última confiança declarada, que abre o histórico, e o da que falta declarar, que abre a pergunta. */
  seloConfianca(i) {
    const c = i.confianca;
    const [cl, rot] = c ? this.CONF[c.nivel] || ['c-atencao', c.nivel] : [];
    const dado = c ? `<button type="button" class="conf-selo ${cl}" data-conf-historico="${i.id}" title="${Modal.esc(c.comentario || '')}">
      <i></i>${rot} · ${this.MESES_CURTOS[c.mes - 1]}/${String(c.ano).slice(-2)} · histórico</button>` : '';
    const falta = this.confiancaPendente(i, this.anoExecucao);
    if (!falta) return dado;
    const texto = `⚠ Confiança pendente · ${this.MESES_CURTOS[falta - 1]}`;
    return dado + (App.podeEditar()
      ? `<button type="button" class="conf-selo c-pendente" data-conf-responder="${i.id}" title="Responder a confiança de ${this.MESES_CURTOS[falta - 1]}">${texto}</button>`
      : `<span class="conf-selo c-pendente">${texto}</span>`);
  },

  ligarSelosConfianca(raiz) {
    const ligar = (attr, fn) => raiz.querySelectorAll(`[${attr}]`).forEach((b) => {
      if (b.dataset.ligado) return;
      b.dataset.ligado = '1';
      b.addEventListener('click', () => fn(this.dados.indicadores.find((x) => x.id == b.getAttribute(attr))));
    });
    ligar('data-conf-historico', (ind) => this.historicoConfianca(ind));
    ligar('data-conf-responder', (ind) => this.perguntarConfianca(ind, this.anoExecucao, this.confiancaPendente(ind, this.anoExecucao)));
  },

  repintarSeloConfianca(ind) {
    const selo = document.querySelector(`#secao-metas [data-conf-selo="${ind.id}"]`);
    if (selo) { selo.innerHTML = this.seloConfianca(ind); this.ligarSelosConfianca(selo); }
  },

  /**
   * A faixa logo abaixo do indicador, depois de lançar o real do último mês: "qual a confiança de que a meta do ano
   * será atingida?". Não toma o foco — quem está lançando com Tab segue na linha. Enquanto a resposta FALTA não há
   * como fechá-la; se o mês já tem resposta (o realizado foi só corrigido), "Manter a atual" fecha.
   *
   * Fica até a pessoa responder (cliente, 2026-12-23: "aparece e desaparece em menos de 2 segundos"). A tela se
   * recarrega sozinha quando o plano muda (`Vivo`, a cada 4 s) — e a própria gravação do real é uma mudança. Por isso o
   * que está aberto mora em `confAbertas` (por indicador, com o nível e o comentário já postos), e `carregar()` devolve
   * as faixas.
   */
  perguntarConfianca(ind, ano, mes) {
    if (!mes) return;
    this.confAbertas = this.confAbertas || new Map();
    const antes = this.confAbertas.get(Number(ind.id));
    this.confAbertas.set(Number(ind.id), antes && antes.mes === mes && antes.ano === ano ? antes : { ano, mes, nivel: null, comentario: '' });
    this.pintarFaixaConfianca(ind);
  },

  /** Devolve as faixas abertas dos indicadores que estão na tela (outro negócio não mostra as deste). */
  pintarFaixasConfianca() {
    for (const ind of this.dados.indicadores) this.pintarFaixaConfianca(ind);
  },

  pintarFaixaConfianca(ind) {
    const tb = document.querySelector(`#secao-metas tbody[data-id="${ind.id}"]`);
    if (!tb) return;
    tb.querySelector('.conf-faixa')?.remove();
    const p = this.confAbertas?.get(Number(ind.id));
    if (!p) return;
    const { ano, mes } = p;
    // O mês perguntado deixou de ser o último, ou perdeu o realizado: a pergunta não vale mais.
    if (this.ultimoMesReal(ind, ano) !== mes) { this.confAbertas.delete(Number(ind.id)); return; }
    const falta = this.confiancaPendente(ind, ano) === mes;
    const cols = [...tb.querySelector('tr').children].reduce((n, td) => n + (td.colSpan || 1), 0);
    const quando = `${this.MESES_CURTOS[mes - 1]}/${ano}`;
    const tr = document.createElement('tr');
    tr.className = 'conf-faixa';
    tr.dataset.confFaixa = String(ind.id);
    tr.innerHTML = `<td colspan="${cols}"><div class="conf-caixa">
      <div class="conf-pergunta"><strong>Atualização de ${quando}</strong>${falta ? ' <span class="conf-obrigatoria">obrigatória</span>' : ''}
        — qual a confiança de que a meta do ano será atingida?
        <span class="conf-ops">${Object.entries(this.CONF).map(([v, [cl, rot]]) =>
          `<button type="button" class="conf-op ${cl}" data-conf-nivel="${v}" aria-pressed="false">● ${rot}</button>`).join('')}</span></div>
      <div class="conf-acoes"><input type="text" class="form-control form-control-sm" data-conf-comentario maxlength="500"
          placeholder="Comentário (opcional): o que explica a confiança deste mês">
        <button type="button" class="btn btn-sm btn-success" data-conf-salvar disabled>Salvar</button>
        ${falta ? '<span class="small text-muted align-self-center">Escolha uma das três para concluir. O realizado já está gravado.</span>'
          : '<button type="button" class="btn btn-sm btn-outline-secondary" data-conf-fechar>Manter a atual</button>'}</div>
      <div class="conf-aviso small text-danger d-none" data-conf-erro></div></div></td>`;
    tb.appendChild(tr);
    const campo = tr.querySelector('[data-conf-comentario]');
    const marcar = () => {
      tr.querySelectorAll('[data-conf-nivel]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.confNivel === p.nivel)));
      tr.querySelector('[data-conf-salvar]').disabled = !p.nivel;
    };
    const fechar = () => { this.confAbertas.delete(Number(ind.id)); tr.remove(); };
    campo.value = p.comentario;
    marcar();
    campo.addEventListener('input', () => { p.comentario = campo.value; });
    tr.querySelectorAll('[data-conf-nivel]').forEach((b) => b.addEventListener('click', () => { p.nivel = b.dataset.confNivel; marcar(); }));
    tr.querySelector('[data-conf-fechar]')?.addEventListener('click', fechar);
    tr.querySelector('[data-conf-salvar]').addEventListener('click', async () => {
      try {
        const r = await App.api(`/api/indicadores/${ind.id}/confianca`, { planejamento_id: this.plan.id, ano, mes,
          nivel: p.nivel, comentario: p.comentario });
        ind.confianca = r.ultima;
        this.repintarSeloConfianca(ind);
        fechar();
      } catch (e) {
        const av = tr.querySelector('[data-conf-erro]');
        av.textContent = e.message; av.classList.remove('d-none');
      }
    });
  },

  async historicoConfianca(ind) {
    if (!ind) return;
    const r = await App.api(`/api/indicadores/${ind.id}/confianca?planejamento_id=${this.plan.id}`);
    const cor = { NO_RITMO: '#1e8a4c', ATENCAO: '#b7791f', EM_RISCO: '#b3261e' };
    Modal.abrir({
      titulo: `${ind.nome} · histórico da confiança`,
      campos: [{ nome: 'historico_confianca', rotulo: '', tipo: 'info',
        itens: r.historico.length ? r.historico.map((h) => ({ cor: cor[h.nivel],
          rotulo: `${this.MESES_CURTOS[h.mes - 1]}/${String(h.ano).slice(-2)} · ${(this.CONF[h.nivel] || [, h.nivel])[1]}`,
          texto: `${h.comentario || '—'}${h.registrado_por ? ` · ${h.registrado_por}` : ''}${h.registrado_em
            ? `, ${new Date(h.registrado_em.replace(' ', 'T')).toLocaleDateString('pt-BR')}` : ''}` }))
          : [{ cor: '#5d6b64', texto: 'Nenhuma confiança declarada ainda.' }] }],
      salvar: { rotulo: 'Fechar' },
      enviar: async () => null,
      aoSalvar: () => {},
    });
  },

  async gravarCelula(inp) {
    const texto = inp.value.trim().replace(',', '.');
    const vazio = texto === '';
    if (!vazio && !Number.isFinite(Number(texto))) {
      this.avisar('Valor inválido: informe um número.');
      inp.value = this.fmt(inp.dataset.bruto || null, Number(inp.dataset.casas) || 2);
      inp.style.cssText = this.larguraCelula(inp.value);
      inp.classList.add('celula-erro');
      return;
    }
    // A gravação vem do `blur`, com o campo já sem foco: quem escreve o valor
    // formatado de volta é ela, nos dois desfechos. Sem isso a célula ficaria
    // mostrando o que foi digitado ("45,5") enquanto a tabela ao lado mostra
    // número formatado — ou, pior, o valor antigo depois de um erro.
    const ind = this.dados.indicadores.find((i) => i.id == inp.dataset.ind);
    const corpo = {
      planejamento_id: this.plan.id,
      tipo: inp.dataset.tipo,
      mes: Number(inp.dataset.mes),
      valores: { [inp.dataset.ano]: vazio ? null : Number(texto) },
    };
    // Meta já preenchida não se corrige por cima: vira pedido de revisão (tema 14c). O campo volta ao valor vigente.
    if (corpo.tipo === 'META' && inp.dataset.bruto !== '') {
      const [ano, anterior, novo] = [Number(inp.dataset.ano), Number(inp.dataset.bruto), vazio ? null : Number(texto)];
      inp.classList.remove('celula-erro');
      inp.value = this.fmt(anterior, Number(inp.dataset.casas) || 2);
      inp.style.cssText = this.larguraCelula(inp.value);
      this.avisar('');
      if (novo === anterior) return;
      if (this.pendenteDaCelula(ind, ano, corpo.mes)) {
        this.avisar(`${this.celulaRotulo({ ano, mes: corpo.mes })} já tem uma revisão de meta aguardando aprovação.`);
        return;
      }
      this.pedirRevisaoDaCelula(ind, ano, corpo.mes, anterior, novo);
      return;
    }
    inp.classList.remove('celula-erro');
    inp.classList.add('celula-gravando');
    try {
      const r = await App.api(`/api/indicadores/${ind.id}/valores`, corpo);
      ind.metas = r.metas;
      ind.reais = r.reais;
      inp.dataset.bruto = vazio ? '' : String(Number(texto));
      inp.value = this.fmt(vazio ? null : Number(texto), Number(inp.dataset.casas) || 2);
      inp.style.cssText = this.larguraCelula(inp.value);
      this.avisar('');
      inp.classList.add('celula-salva');
      setTimeout(() => inp.classList.remove('celula-salva'), 1200);
      // O lançamento mexe no cartão do horizonte (meta × real da âncora) e,
      // quando é de mês, no total do ano. Os dois são repintados a partir da
      // série nova; a célula em foco não é tocada.
      const cartoes = document.querySelector('[data-cartoes-metas]');
      if (cartoes) cartoes.innerHTML = this.cartoes(this.dados.horizontes, this.dados.indicadores);
      this.repintarDerivadas(ind, inp);
      // Fase 2, item 3: lançou o real do ÚLTIMO mês → pergunta a confiança de bater a meta do ano. Corrigir um mês
      // anterior não pergunta de novo; apagar pode devolver a vez ao mês de trás, que já aparece no selo.
      if (inp.dataset.tipo === 'REAL' && Number(inp.dataset.mes) > 0 && App.podeEditar()) {
        const [ano, mes] = [Number(inp.dataset.ano), Number(inp.dataset.mes)];
        this.repintarSeloConfianca(ind);
        if (!vazio && mes === this.ultimoMesReal(ind, ano)) this.perguntarConfianca(ind, ano, mes);
        else this.pintarFaixaConfianca(ind);
      }
    } catch (e) {
      this.avisar(e.message);
      inp.classList.add('celula-erro');
      inp.value = this.fmt(inp.dataset.bruto || null, Number(inp.dataset.casas) || 2);
      inp.style.cssText = this.larguraCelula(inp.value);
    } finally {
      inp.classList.remove('celula-gravando');
    }
  },

  /**
   * As células do indicador que o lançamento mudou SEM serem digitadas: o total
   * do ano quando o que mudou foi um mês. A que está em foco fica de fora — ela
   * tem o que a pessoa acabou de escrever.
   */
  repintarDerivadas(ind, foco) {
    [...document.querySelectorAll(`[data-celula-ind="${ind.id}"]`)].forEach((td) => {
      if (td.contains(foco)) return;
      const { tipo, ano, mes } = td.dataset;
      const serie = tipo === 'META' ? ind.metas : ind.reais;
      const entrada = serie.find((x) => x.ano == ano) || null;
      // A célula é REDESENHADA, não só reescrita: lançar o primeiro mês do
      // realizado transforma a célula do ano em derivada (campo vira texto) e
      // apagar o último a traz de volta. Só trocar o texto deixaria um campo
      // editável mostrando um número que a leitura ignora.
      td.outerHTML = this.celula(ind, tipo, Number(ano), entrada, Number(mes));
      // O campo novo chega sem ouvinte nenhum: `outerHTML` descarta o elemento
      // antigo, e com ele os ouvintes. Sem religar, a célula redesenhada parava
      // de gravar — e nada na tela diria isso.
      const novo = document.querySelector(
        `[data-celula-ind="${ind.id}"][data-tipo="${tipo}"][data-ano="${ano}"][data-mes="${mes}"] .celula-valor`);
      if (novo) this.ligarCelula(novo);
    });
    // A linha % também: ela divide o que as duas linhas de cima mostram, e sem
    // repintar ficava com o percentual de ANTES do lançamento — lançar 1 no real
    // e apagar deixava "100%" debaixo de um real vazio até recarregar a página.
    [...document.querySelectorAll(`[data-atingimento-ind="${ind.id}"]`)].forEach((td) => {
      const ano = Number(td.dataset.ano);
      const doAno = (serie) => (serie || []).find((x) => x.ano == ano) || null;
      td.outerHTML = this.celulaAtingimento(ind, ano, doAno(ind.metas), doAno(ind.reais), Number(td.dataset.mes));
    });
  },

  async carregar() {
    const el = document.getElementById('secao-metas');
    if (!App.contextoParams()) {
      el.innerHTML = '<div class="alert alert-info">Selecione o ciclo e o negócio no menu ☰.</div>';
      return;
    }
    this.plan = await App.planejamento();
    this.dados = await App.api(`/api/indicadores?planejamento_id=${this.plan.id}`);
    const { ciclo, horizontes, indicadores } = this.dados;
    const anos = [];
    for (let a = Number(ciclo.ano_base); a <= Number(ciclo.ano_fim); a++) anos.push(a);

    // Qual ano nasce aberto: o EM EXECUÇÃO, que vem do ciclo (o servidor já
    // resolve o vazio). A validação contra `anos` não é zelo: trocar de ciclo
    // ou de negócio recarrega esta seção, e um ano aberto que não existe na
    // tabela nova deixaria a tela sem nenhum ano expandido e com um `colspan`
    // contando doze colunas que ninguém desenhou.
    const execucao = Number(this.dados.ano_execucao);
    this.anoExecucao = anos.includes(execucao) ? execucao : null;
    if (this.anoAberto === undefined
      || (this.anoAberto !== null && this.anoAberto !== this.anoExecucao)) {
      this.anoAberto = this.anoExecucao;
    }
    const abertas = this.anoAberto === null ? 0 : MESES_CURTOS.length;
    // Os anos que a revisão alcança: os de lançamento ANUAL. O ano em execução
    // fica de fora porque se lança mês a mês — um campo anual para ele seria
    // campo que parece ter funcionado. Num ciclo de um ano só, que é o em
    // execução, não sobra nada para revisar e o botão não é desenhado.
    const anosAnuais = anos.filter((a) => a !== this.anoExecucao);

    // ---- Cartões de métrica-âncora por horizonte
    const cartoes = this.cartoes(horizontes, indicadores);

    // ---- Tabela plurianual (linha Meta + linha Real por indicador)
    // A coluna da alça só existe para quem edita: para o perfil de leitura ela
    // seria uma coluna a mais numa tabela que já é larga, com um gesto que não
    // leva a lugar nenhum.
    const podeOrdenar = App.podeEditar() && indicadores.length > 1;
    const linhas = indicadores.map((i) => {
      const metas = Object.fromEntries(i.metas.map((m) => [m.ano, m]));
      const reais = Object.fromEntries(i.reais.map((r) => [r.ano, r]));
      const revisada = i.metas.some((m) => Number(m.versao_meta) > 1);
      // Os botões M e R saíram: lançar e corrigir acontecem na célula. O que
      // sobra aqui é o que a célula NÃO faz — revisar a meta criando versão
      // nova (gesto deliberado, nunca consequência de uma correção de
      // digitação), editar o cadastro e excluir.
      // O Revisar vai na linha de BAIXO (cliente, 2026-12-23): a coluna parada à direita fica com a largura de dois
      // botões pequenos, e sobra espaço para os meses.
      const acoes = App.podeEditar() ? `<div class="acoes-metas">
        <button class="btn btn-sm btn-outline-secondary" data-editar="${i.id}" title="Editar indicador">✎</button>
        <button class="btn btn-sm btn-outline-danger" data-excluir="${i.id}" title="Excluir">×</button>
        ${anosAnuais.length ? `<button class="btn btn-sm btn-outline-success" data-revisar="${i.id}"
          title="Revisar as metas dos anos de lançamento anual, com justificativa — e ver o histórico das revisões">⟳ Revisar</button>` : ''}</div>` : '';
      // Um `<tbody>` POR INDICADOR, e não `<tr>` soltos num tbody só: o
      // indicador ocupa TRÊS linhas (Meta, Real e %) com `rowspan`, e arrastar
      // precisa mover as três juntas. Com o tbody o arraste move um elemento
      // só, e o `rowspan` continua válido — separar as linhas quebraria a
      // tabela no meio do gesto.
      return `
        <tbody data-id="${i.id}">
        <tr>
          ${podeOrdenar ? `<td rowspan="3" class="align-middle celula-alca">${Ordenar.alca()}</td>` : ''}
          <td rowspan="3" class="align-middle celula-nome">
            <strong>${Modal.esc(i.nome)}</strong>
            ${Number(i.metrica_ancora) ? '<span class="badge badge-ancora ms-1">âncora</span>' : ''}
            ${revisada ? '<span class="badge text-bg-warning ms-1" title="Meta revisada — versões anteriores preservadas">rev.</span>' : ''}
            <div class="small text-muted">${Modal.esc(i.unidade)} · ${i.sentido === 'MENOR_MELHOR' ? '↓ menor melhor' : '↑ maior melhor'}
              ${this.seloHorizonte(i)}
              · ano: ${this.ROTULO_AGREGACAO[i.agregacao] || this.ROTULO_AGREGACAO.SOMA}
              ${this.avisoAgregacao(i)}</div>
            <div class="conf-linha" data-conf-selo="${i.id}">${this.seloConfianca(i)}</div>
          </td>
          <td class="small text-muted celula-rotulo">Meta</td>
          ${anos.map((a) => this.celulasDoAno(i, 'META', a, metas[a] || null)).join('')}
          <td rowspan="3" class="align-middle text-nowrap celula-acoes">${acoes}</td>
        </tr>
        <tr class="linha-real">
          <td class="small text-muted celula-rotulo">Real</td>
          ${anos.map((a) => this.celulasDoAno(i, 'REAL', a, reais[a] || null)).join('')}
        </tr>
        <!-- O atingimento (pedido do cliente, 2026-11-09). Linha PRÓPRIA, e
             não um segundo número dentro da célula do Real: ali mora o campo
             de lançamento, e o percentual encostado nele viraria coisa que
             parece digitável. Aqui ele lê na vertical, debaixo do par que o
             produziu, mês a mês. -->
        <tr class="linha-atingimento">
          <td class="small text-muted celula-rotulo"
            title="Atingimento: quanto o realizado cumpriu da meta no período">%</td>
          ${anos.map((a) =>
    this.celulasAtingimentoDoAno(i, a, metas[a] || null, reais[a] || null)).join('')}
        </tr>
        </tbody>`;
    }).join('');

    el.innerHTML = `
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
        <h1>Metas · Indicadores — ${Modal.esc(App.rotuloContexto())}</h1>
        ${App.podeEditar() ? '<button class="btn btn-verde btn-sm" id="btn-novo-ind">+ Novo indicador</button>' : ''}
      </div>
      <p class="text-muted">Métricas-âncora dão o foco de cada horizonte; a tabela plurianual acompanha
      meta × real de ${ciclo.ano_base} a ${ciclo.ano_fim}.
      ${this.anoExecucao ? `<strong>${this.anoExecucao}</strong> é o ano em execução: lança-se mês a mês e
        a coluna do ano traz a meta do <strong>ano inteiro</strong> e o realizado até aqui, pela regra de cada
        indicador (soma, média ou último mês). O % do ano compara os <strong>meses já lançados</strong> com a meta
        desses meses e, embaixo, com a meta do ano.
        Nos demais anos, o lançamento é o valor anual.` : ''}${App.podeEditar()
        ? ' Clique no número para lançar. Mudar uma <strong>meta já preenchida</strong> — na célula ou em <strong>⟳ Revisar</strong> — pede justificativa e a aprovação de um administrador; a anterior fica guardada.'
        : ' Revisões de meta preservam as versões anteriores.'}
      A linha <strong>%</strong> é o atingimento do período — verde quando a meta foi
      cumprida, vermelho quando não.
      ${podeOrdenar ? 'Arraste pelo ⠿ para reordenar os indicadores — a nova ordem é salva na hora e vale também no relatório.' : ''}</p>
      <div class="alert alert-danger d-none" data-aviso-metas role="alert"></div>
      ${this.quadroRevisoes()}
      <div class="row g-3 mb-3" data-cartoes-metas>${cartoes}</div>
      <div class="table-responsive" data-caixa-metas>
        <table class="table table-sm table-bordered align-middle tabela-metas">
          <thead><tr>
            ${podeOrdenar ? '<th class="celula-alca"></th>' : ''}
            <th class="col-indicador">Indicador</th><th class="col-rotulo"></th>
            ${anos.map((a) => this.cabecalhoAno(a)).join('')}
            <th class="col-acoes"></th>
          </tr></thead>
          ${linhas || `<tbody><tr><td colspan="${anos.length + abertas + 3 + (podeOrdenar ? 1 : 0)}"
            class="text-muted">Nenhum indicador cadastrado.</td></tr></tbody>`}
        </table>
      </div>`;

    // Cabeçalho e barra de rolagem sempre à vista. A posição lateral sobrevive à repintura (a própria gravação provoca
    // uma, pelo `Vivo`): sem isso, quem lança em novembro voltava para janeiro a cada valor.
    this.rolagem = this.rolagem || {};
    Rolagem.montar(el.querySelector('[data-caixa-metas]'), this.rolagem, `${this.plan.id}|${this.anoAberto}`);

    // Abrir e fechar o ano vale para TODO MUNDO, inclusive o perfil de leitura:
    // é jeito de ler, não de escrever. Por isso a fiação vem antes da guarda de
    // edição logo abaixo.
    el.querySelectorAll('[data-abrir-ano]').forEach((b) => b.addEventListener('click', () => {
      this.anoAberto = Number(b.dataset.abrirAno);
      this.carregar();
    }));
    el.querySelectorAll('[data-fechar-ano]').forEach((b) => b.addEventListener('click', () => {
      // `null`, e não `undefined`: fechar é escolha, e tem de sobreviver às
      // repinturas da seção. Com `undefined` o ano em execução reabriria
      // sozinho na gravação seguinte.
      this.anoAberto = null;
      this.carregar();
    }));

    if (!App.podeEditar()) return;
    // O arraste mora em `Ordenar` (ordenar.js), o mesmo do cenário, do
    // PESTEL/Porter/SWOT e dos cadastros. Aqui a caixa é a TABELA e o item é o
    // `<tbody>` de cada indicador — não há renumeração a fazer depois, porque
    // esta tela não mostra o número da ordem: a ordem é a própria posição.
    if (podeOrdenar) {
      Ordenar.ligar(el.querySelector('.tabela-metas'), {
        item: 'tbody[data-id]',
        aoSoltar: (ids) => App.api('/api/indicadores/reordenar',
          { planejamento_id: this.plan.id, ids }),
      });
    }
    document.getElementById('btn-novo-ind')?.addEventListener('click', () => this.modalIndicador(null));
    this.ligarSelosConfianca(el);
    this.ligarRevisoes(el);
    el.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () =>
      this.modalIndicador(indicadores.find((i) => i.id == b.dataset.editar))));
    el.querySelectorAll('[data-excluir]').forEach((b) => b.addEventListener('click', async () => {
      // O vínculo com a cascata é recente (Matriz de Execução) e é justamente o
      // que ninguém espera perder: some a linha da matriz que dizia que aquela
      // escolha era medida. A escolha em si fica — quem sai é a medida.
      const i = indicadores.find((x) => x.id == b.dataset.excluir);
      const anos = (i?.metas || []).length + (i?.reais || []).length;
      if (!confirm(Vinculos.aviso(`Excluir o indicador «${i?.nome || ''}»?`, {
        some: [
          Vinculos.quantos(anos, 'valor lançado (meta ou real)', 'valores lançados (metas e reais)'),
          Vinculos.quantos((i?.cascatas || []).length,
            'vínculo com escolha da cascata', 'vínculos com escolhas da cascata'),
        ],
        nota: 'Não dá para desfazer.',
      }))) return;
      await App.api(`/api/indicadores/${b.dataset.excluir}/excluir`, { planejamento_id: this.plan.id });
      this.carregar();
    }));
    el.querySelectorAll('[data-revisar]').forEach((b) => b.addEventListener('click', () =>
      this.modalRevisarMetas(indicadores.find((i) => i.id == b.dataset.revisar), anosAnuais)));
    // Desvincular do horizonte no próprio selo (pedido do cliente,
    // 2026-11-02). Pelo ✎ já dava — a primeira opção do campo é o desvínculo
    // —, mas o ✎ mora na última coluna, atrás da rolagem lateral inteira.
    //
    // O corpo vai COMPLETO de propósito: `salvar` reescreve nome, unidade,
    // sentido, agregação e âncora a cada gravação, e um corpo pela metade
    // devolveria o indicador aos padrões (R$ mil, maior melhor, soma) sem
    // ninguém pedir. `cascatas` fica de fora, e só por isso os vínculos com a
    // Matriz de Execução sobrevivem: a chave ausente é o que faz
    // `gravarCascatas` não mexer neles.
    el.querySelectorAll('[data-desvincular-horizonte]').forEach((b) => b.addEventListener('click', async () => {
      const ind = indicadores.find((x) => x.id == b.dataset.desvincularHorizonte);
      if (!ind) return;
      // Âncora sem horizonte não aparece em painel nenhum — ela não some do
      // cadastro, mas some da tela que a pessoa está olhando. Por isso aqui
      // se pergunta, e no indicador comum não.
      if (Number(ind.metrica_ancora) && !confirm(
        `«${ind.nome}» é métrica-âncora de ${ind.horizonte_nome}.\n\n`
        + 'Sem horizonte ela sai do painel desse horizonte (continua cadastrada, '
        + 'com as metas e os reais). Desvincular mesmo assim?')) return;
      b.disabled = true;
      try {
        await App.api(`/api/indicadores/${ind.id}`, {
          planejamento_id: this.plan.id,
          nome: ind.nome,
          unidade: ind.unidade,
          sentido: ind.sentido,
          agregacao: ind.agregacao,
          metrica_ancora: Number(ind.metrica_ancora),
          horizonte_id: '',
        });
      } catch (e) {
        b.disabled = false;
        alert(e.message);
        return;
      }
      this.carregar();
    }));

    el.querySelectorAll('.celula-valor').forEach((inp) => this.ligarCelula(inp));
    this.pintarFaixasConfianca();
  },

  /**
   * Liga UMA célula. Precisa ser por célula, e não uma varredura só no fim do
   * `carregar()`, porque a tabela troca células de forma sem repintar a seção:
   * lançar o primeiro mês de um ano transforma a célula anual do realizado em
   * derivada (de campo para texto), e o caminho inverso a traz de volta. Quem
   * faz essa troca é `repintarDerivadas`, e o campo novo chega sem ouvinte
   * nenhum — uma célula muda e para de gravar, em silêncio.
   */
  ligarCelula(inp) {
    if (inp.dataset.ligado) return;
    inp.dataset.ligado = '1';
    // O mesmo filtro de digitação do campo de dinheiro, com NEGATIVOS
    // permitidos: meta de resultado financeiro e de dívida é negativa. A raiz é
    // a própria célula, que tem este campo e mais nenhum.
    Modal.ligarMoedas(inp.parentElement, { seletor: '.celula-valor', negativos: true, casas: Number(inp.dataset.casas) || 2 });
    {
      // Com foco, o número CRU (sem separador de milhar): editar "1.500,50" é
      // pisar em cima da formatação, e a primeira tecla apagaria um número
      // certo. Sem foco, ele volta formatado, que é como se lê uma tabela.
      inp.addEventListener('focus', () => {
        inp.value = Modal.moedaBr(inp.dataset.bruto || '');
        inp.select();
      });
      // Grava ao SAIR do campo, e só se alguma tecla mexeu nele. Não dá para
      // usar `change` aqui, e a razão é a armadilha desta tela: o filtro de
      // digitação cancela a entrada original (`preventDefault`) e escreve por
      // `setRangeText` — para o navegador o campo foi alterado por PROGRAMA, e
      // valor alterado por programa não dispara `change` ao perder o foco.
      // A gravação simplesmente não acontecia, sem erro em lugar nenhum.
      // Marcar a sujeira no `input` (que o próprio filtro emite) e gravar no
      // `blur` dá o mesmo comportamento que se queria do `change`: uma
      // gravação por campo deixado, e nenhuma a cada tecla.
      const ajustar = () => { inp.style.cssText = this.larguraCelula(inp.value); };
      inp.addEventListener('input', () => { inp.dataset.sujo = '1'; ajustar(); });
      inp.addEventListener('blur', () => {
        if (inp.dataset.sujo === '1') {
          delete inp.dataset.sujo;
          this.gravarCelula(inp);
          return;
        }
        inp.value = this.fmt(inp.dataset.bruto || null, Number(inp.dataset.casas) || 2);
        ajustar();
      });
      inp.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); inp.blur(); }
        // Esc desfaz o que está sendo digitado — sem gravar. Limpar a marca de
        // sujeira ANTES do blur é o que impede a gravação do valor desfeito.
        if (ev.key === 'Escape') {
          delete inp.dataset.sujo;
          inp.value = Modal.moedaBr(inp.dataset.bruto || '');
          inp.blur();
        }
      });
    }
  },

  /**
   * As escolhas da cascata como itens marcáveis: selo com a célula
   * (driver × horizonte, e o eixo quando é abertura) e o texto da escolha
   * inteiro.
   *
   * `lista_marcavel` e não `multiselect`: a escolha da cascata é uma frase, não
   * um rótulo — precisa ser LIDA antes de marcada —, e o `multiselect` do
   * navegador exige Ctrl, que não existe no celular (ver CLAUDE.md).
   */
  opcoesCascata(cascata) {
    const { horizontes, drivers, eixos, escolhas } = cascata;
    const nome = (lista, id) => lista.find((x) => x.id == id)?.nome || '';
    return escolhas
      // A ordem é a da matriz — horizonte, depois driver —, não a do banco:
      // quem vem marcar já leu a cascata nessa ordem na tela ao lado.
      .slice()
      .sort((a, b) => (horizontes.findIndex((h) => h.id == a.horizonte_id)
          - horizontes.findIndex((h) => h.id == b.horizonte_id))
        || (drivers.findIndex((d) => d.id == a.driver_id)
          - drivers.findIndex((d) => d.id == b.driver_id))
        || Number(a.eixo_id || 0) - Number(b.eixo_id || 0))
      .map((e) => ({
        valor: String(e.id),
        texto: e.escolha,
        selo: `${nome(drivers, e.driver_id)} × ${nome(horizontes, e.horizonte_id)}`,
        selo2: e.eixo_id ? `Eixo · ${nome(eixos, e.eixo_id)}` : 'Síntese',
      }));
  },

  /**
   * O modal é `async` porque a cascata é buscada AQUI, no clique, e não junto da
   * seção: quem abre Metas para conferir uma série não precisa da cascata
   * inteira no caminho. É o mesmo desenho de `SecaoCascata.abrirModalCelula`,
   * que busca os fatores da SWOT ao abrir.
   */
  async modalIndicador(ind) {
    // Com o indicador JÁ vinculado, a primeira opção é o caminho de volta, e
    // "(sem horizonte)" se lê como a descrição de um estado, não como a ação
    // de desfazer — a mesma troca feita no campo da Cascata das frentes.
    const opcoesHorizonte = [{
      valor: '',
      rotulo: ind && ind.horizonte_id
        ? '— Desvincular: sem horizonte de referência —'
        : '(sem horizonte)',
    }].concat(
      this.dados.horizontes.map((h) => ({ valor: h.id, rotulo: `${h.nome} · ${h.tema}` })));
    // Cascata vazia não é erro: o indicador continua cadastrável sem vínculo —
    // o campo é que some, em vez de aparecer como uma lista sem nada dentro.
    const cascata = await App.api(`/api/cascata?planejamento_id=${this.plan.id}`).catch(() => null);
    const opcoesCascata = cascata ? this.opcoesCascata(cascata) : [];
    const responsaveis = await App.api(`/api/responsaveis?planejamento_id=${this.plan.id}`).catch(() => []);
    const corporativo = App.contexto.corporativo;
    Modal.abrir({
      titulo: ind ? 'Editar indicador' : 'Novo indicador',
      url: ind ? `/api/indicadores/${ind.id}` : '/api/indicadores',
      valores: ind
        ? { ...ind, horizonte_id: ind.horizonte_id ?? '', metrica_ancora: Number(ind.metrica_ancora),
            cascatas: (ind.cascatas || []).map(String), planejamento_id: this.plan.id }
        : { planejamento_id: this.plan.id, unidade: 'R$ mil', agregacao: 'SOMA', cascatas: [] },
      campos: [
        { nome: 'planejamento_id', rotulo: '', tipo: 'hidden' },
        { nome: 'nome', rotulo: 'Indicador', ajuda: 'Ex.: Margem bruta, Cobertura de juros, Armazenagem própria' },
        { nome: 'unidade', rotulo: 'Unidade', ajuda: 'R$ mil, %, x, ton...' },
        { nome: 'sentido', rotulo: 'Sentido', tipo: 'select', opcoes: [
          { valor: 'MAIOR_MELHOR', rotulo: 'Maior é melhor' },
          { valor: 'MENOR_MELHOR', rotulo: 'Menor é melhor' },
        ]},
        // Como 12 meses viram um ano. A pergunta só aparece quando alguém lança
        // mês a mês, mas a resposta é do INDICADOR: somar margem percentual dá
        // um número que não existe, e ele não parece errado na tela.
        { nome: 'agregacao', rotulo: 'No ano, os meses…', tipo: 'select', opcoes: [
          { valor: 'SOMA', rotulo: 'Somam (R$, toneladas, quantidades)' },
          { valor: 'MEDIA', rotulo: 'Viram média (%, índices, x)' },
          { valor: 'ULTIMO', rotulo: 'Valem o último mês (saldos: estoque, dívida)' },
        ], ajuda: 'Totaliza o ano quando o indicador é lançado mês a mês. A unidade sugere, '
          + 'mas não decide: estoque e dívida são R$ como o faturamento e valem pelo último mês, '
          + 'não pela soma.' },
        // Ponto de partida (Acompanhamento, Fase 2 — cliente, 2026-12-22): vazio até alguém preencher.
        { nome: 'valor_inicial', rotulo: 'Valor inicial (ponto de partida)', tipo: 'numero', exemplo: 'ex.: 2,65',
          ajuda: 'De onde o indicador parte. Com ele, o Acompanhamento do plano mostra quanto do caminho até a meta '
            + 'já foi percorrido. Em branco, o progresso fica "—". Não muda nenhuma meta nem realizado.' },
        { nome: 'valor_inicial_ref', rotulo: 'Valor inicial referente a', exemplo: 'ex.: média de 2026, dez/2026' },
        // A FICHA (cliente, 2026-12-27, prévia aprovada): quem responde, a folga aceita e de onde vem o número.
        { nome: 'responsavel', rotulo: 'Responsável', tipo: 'selecao_livre', opcoes: responsaveis, vazio: '(em branco)',
          caixa: 'ficha', caixaTitulo: 'Ficha do indicador', caixaNota: '— tudo opcional', linha: 'ficha-1',
          ajuda: corporativo ? 'Em branco, o Acompanhamento mostra "sem responsável".' : 'Em branco, responde o gestor do negócio.' },
        { nome: 'tolerancia', rotulo: 'Tolerância (% da meta)', tipo: 'numero', exemplo: 'ex.: 5', caixa: 'ficha', linha: 'ficha-1',
          ajuda: 'Meta 18 com 5%: até 17,1 fica "dentro da tolerância". Não conta como meta atingida.' },
        { nome: 'tipo_medida', rotulo: 'Tipo', tipo: 'select', caixa: 'ficha', linha: 'ficha-2', opcoes: [
          { valor: '', rotulo: '(não informado)' }, { valor: 'RESULTADO', rotulo: 'Resultado' }, { valor: 'ESFORCO', rotulo: 'Esforço' },
        ], ajuda: 'Resultado: o que se quer alcançar. Esforço: o que se faz para chegar lá.' },
        { nome: 'fonte', rotulo: 'Fonte do dado', caixa: 'ficha', linha: 'ficha-2', exemplo: 'ex.: Qlik · DRE Gerencial' },
        { nome: 'formula', rotulo: 'Fórmula de cálculo', caixa: 'ficha', exemplo: 'ex.: margem bruta ÷ receita líquida × 100' },
        { nome: 'horizonte_id', rotulo: 'Horizonte de referência', tipo: 'select', opcoes: opcoesHorizonte },
        { nome: 'metrica_ancora', rotulo: 'Métrica-âncora (destaque no painel do horizonte)', tipo: 'checkbox' },
        ...(opcoesCascata.length ? [{
          nome: 'cascatas', rotulo: 'Escolhas da cascata que este indicador mede',
          tipo: 'lista_marcavel', opcoes: opcoesCascata,
          ajuda: 'É o que liga a MEDIDA à DECISÃO: marcadas aqui, a escolha e o indicador '
            + 'aparecem na mesma linha da Matriz de Execução, na Cascata. Pode ficar em branco.',
        }] : []),
      ],
      // A unidade sugere a agregação enquanto ninguém a escolheu à mão, e só no
      // indicador NOVO: no já cadastrado, a agregação é decisão tomada — mexer
      // nela porque alguém corrigiu a grafia da unidade seria trocar o critério
      // do ano pelas costas de quem abriu o formulário para outra coisa.
      aoMudar: (d, raiz) => {
        const sel = raiz.querySelector('#campo-agregacao');
        if (!sel) return;
        if (!sel.dataset.ligado) {
          sel.dataset.ligado = '1';
          sel.addEventListener('change', () => { sel.dataset.tocado = '1'; });
        }
        if (ind || sel.dataset.tocado) return;
        const sugerida = this.agregacaoSugerida(d.unidade);
        // Atribuição direta não emite evento: não há laço com o `aoMudar`.
        if (sugerida && sel.value !== sugerida) sel.value = sugerida;
      },
      aoSalvar: () => this.carregar(),
    });
  },

  // ---- Revisão de meta com aprovação (tema 14c — cliente, 2026-12-27) ----------------------------------------------
  // Meta VAZIA se preenche na hora. Meta JÁ PREENCHIDA — o ano ou um mês, pela célula ou pelo ⟳ Revisar — só muda com
  // justificativa e com a aprovação de um administrador; a dele vale na hora. Quem garante é o servidor (`salvarValores`);
  // aqui se pede a justificativa antes, para ninguém descobrir a regra por uma recusa.

  ehAdmin() { return App.sessao.usuario.perfil === 'ADMIN'; },

  /** "2028" ou "mar/2027". */
  celulaRotulo(i) { return i.mes ? `${MESES_CURTOS[i.mes - 1]}/${i.ano}` : String(i.ano); },

  dataHora(d) { return d ? new Date(d.replace(' ', 'T')).toLocaleDateString('pt-BR') : ''; },

  /** O pedido que espera decisão nesta célula, com o valor proposto. */
  pendenteDaCelula(ind, ano, mes) {
    for (const r of this.dados.revisoes || []) {
      const item = r.indicador_id == ind.id && r.itens.find((i) => i.ano == ano && i.mes == mes);
      if (item) return { ...item, revisao: r };
    }
    return null;
  },

  valorOuVazio(ind, v) { return v === null ? '(em branco)' : this.fmt(v, this.casas(ind)); },

  mudancas(ind, itens) {
    return itens.map((i) => `${this.celulaRotulo(i)}: ${this.valorOuVazio(ind, i.anterior)} → <b>${
      Modal.esc(this.valorOuVazio(ind, i.novo))}</b>`).join('<br>');
  },

  /** O quadro amarelo acima dos cartões: o que espera decisão, o que foi recusado a quem está olhando e onde mais há. */
  quadroRevisoes() {
    const { revisoes = [], revisoes_recusadas: recusadas = [], revisoes_outros: outros = [], indicadores } = this.dados;
    if (!App.podeEditar() || (!revisoes.length && !recusadas.length && !outros.length)) return '';
    const admin = this.ehAdmin();
    const eu = App.sessao.usuario.id;
    const indDe = (r) => indicadores.find((i) => i.id == r.indicador_id) || {};
    const n = revisoes.length;
    const plural = `${n} ${n === 1 ? 'revisão de meta aguardando' : 'revisões de meta aguardando'}`;
    const linhas = revisoes.map((r) => `<tr data-revisao="${r.id}">
        <td><b>${Modal.esc(r.indicador)}</b></td>
        <td data-rot="Vigente → proposta" class="text-nowrap">${this.mudancas(indDe(r), r.itens)}</td>
        <td data-rot="Justificativa" class="rev-texto">${Modal.esc(r.justificativa)}</td>
        <td data-rot="Pedido por">${Modal.esc(r.pedido_por_nome || '—')} <small class="text-muted">${this.dataHora(r.pedido_em)}</small></td>
        <td class="rev-botoes">${admin ? `<button class="btn btn-sm btn-verde" data-rev-aprovar="${r.id}">✓ Aprovar</button>
          <button class="btn btn-sm btn-outline-danger" data-rev-recusar="${r.id}">Recusar</button>`
    : (r.pedido_por == eu ? `<button class="btn btn-sm btn-outline-secondary" data-rev-cancelar="${r.id}">Cancelar pedido</button>` : '')}</td>
      </tr>`).join('');
    return `<div class="quadro-revisoes d-print-none" data-quadro-revisoes>
      ${n ? `<b>${plural} ${admin ? 'a sua aprovação' : 'a aprovação de um administrador'}</b>
        ${admin ? '' : '<div class="small">Até a decisão, a meta vigente continua valendo.</div>'}
        <table class="table table-sm align-middle mb-0 mt-2 tabela-revisoes">
          <thead><tr><th>Indicador</th><th>Vigente → proposta</th><th>Justificativa</th><th>Pedido por</th><th></th></tr></thead>
          <tbody>${linhas}</tbody></table>` : ''}
      ${recusadas.map((r) => `<div class="rev-recusada" data-rev-recusada="${r.id}"><b>Revisão recusada</b> em ${this.dataHora(r.decidido_em)}${
    r.decidido_por_nome ? ` por ${Modal.esc(r.decidido_por_nome)}` : ''} · ${Modal.esc(r.indicador)} (${
    this.mudancas(indDe(r), r.itens).replaceAll('<br>', '; ')})${r.motivo ? `: ${Modal.esc(r.motivo)}` : ''}</div>`).join('')}
      ${outros.length ? `<div class="rev-outros" data-rev-outros>${n ? 'Também aguardam' : 'Revisões de meta aguardando'} a sua aprovação: ${
    outros.map((o) => `<b>${Modal.esc(o.nome)}</b> (${o.total})`).join(' · ')}. Para decidir, escolha o negócio no menu ☰.</div>` : ''}
    </div>`;
  },

  ligarRevisoes(el) {
    const decidir = async (id, acao, motivo = '') => {
      await App.api(`/api/revisoes-meta/${id}`, { planejamento_id: this.plan.id, acao, motivo });
    };
    const direto = (attr, acao, pergunta) => el.querySelectorAll(`[${attr}]`).forEach((b) => b.addEventListener('click', async () => {
      if (pergunta && !confirm(pergunta)) return;
      b.disabled = true;
      try {
        await decidir(b.getAttribute(attr), acao);
        await this.carregar();
      } catch (e) { this.avisar(e.message); b.disabled = false; }
    }));
    direto('data-rev-aprovar', 'APROVAR');
    direto('data-rev-cancelar', 'CANCELAR', 'Cancelar este pedido? A meta vigente continua como está.');
    el.querySelectorAll('[data-rev-recusar]').forEach((b) => b.addEventListener('click', () => {
      const r = this.dados.revisoes.find((x) => x.id == b.dataset.revRecusar);
      Modal.abrir({
        titulo: `Recusar a revisão — ${r.indicador}`,
        valores: {},
        campos: [{ nome: 'motivo', rotulo: 'Motivo da recusa (quem pediu vai ler)', tipo: 'textarea', linhas: 3 }],
        salvar: { rotulo: 'Recusar', perigo: true },
        enviar: (d) => decidir(r.id, 'RECUSAR', d.motivo),
        aoSalvar: () => this.carregar(),
      });
    }));
  },

  /** Os campos comuns aos dois caminhos: por que mudar, e o que acontece depois. */
  camposJustificativa() {
    return [{ nome: 'justificativa', rotulo: '', tipo: 'textarea', linhas: 3, caixa: 'ficha',
      caixaTitulo: 'Por que mudar a meta', caixaNota: '— obrigatório',
      ajuda: this.ehAdmin() ? 'A meta nova vale na hora. A anterior e o motivo ficam no histórico.'
        : 'A meta vigente continua valendo até um administrador aprovar.' }];
  },

  rotuloEnviar() { return this.ehAdmin() ? 'Salvar a nova meta' : 'Enviar para aprovação'; },

  async enviarRevisao(ind, mes, valores, justificativa) {
    if (!Object.keys(valores).length) throw new Error('Informe a meta proposta de ao menos um ano.');
    const serie = (ano) => this.valorDaCelula(ind, Number(ano), ind.metas.find((m) => m.ano == ano) || null, mes);
    const mudaPreenchida = Object.keys(valores).some((ano) => { const v = serie(ano); return v !== null && v !== undefined && v !== ''; });
    if (mudaPreenchida && !justificativa.trim()) throw new Error('Diga por que a meta muda.');
    return App.api(`/api/indicadores/${ind.id}/valores`,
      { planejamento_id: this.plan.id, tipo: 'META', mes, valores, justificativa });
  },

  /** Digitou por cima de uma meta preenchida: a célula volta ao valor vigente e a mudança vira pedido. */
  pedirRevisaoDaCelula(ind, ano, mes, anterior, novo) {
    Modal.abrir({
      titulo: `Mudar a meta de ${this.celulaRotulo({ ano, mes })} — ${ind.nome} (${ind.unidade})`,
      valores: {},
      campos: [
        { nome: 'mudanca', rotulo: '', tipo: 'info', itens: [{ cor: '#007a45', rotulo: this.celulaRotulo({ ano, mes }),
          texto: `${this.valorOuVazio(ind, anterior)} → ${this.valorOuVazio(ind, novo)}` }] },
        ...this.camposJustificativa(),
      ],
      salvar: { rotulo: this.rotuloEnviar() },
      enviar: (d) => this.enviarRevisao(ind, mes, { [ano]: novo }, d.justificativa),
      aoSalvar: () => this.carregar(),
    });
  },

  /**
   * Os anos de lançamento ANUAL lado a lado, vigente × proposta. O ano em execução não entra (cliente, 2026-10-26): ele se
   * lança mês a mês, e o número anual sumiria atrás dos meses. Embaixo, o histórico das revisões do indicador.
   */
  async modalRevisarMetas(ind, anos) {
    const h = await App.api(`/api/indicadores/${ind.id}/revisoes?planejamento_id=${this.plan.id}`).catch(() => ({ historico: [] }));
    const campos = [];
    // Dizer POR QUE o ano em execução não está na lista: sem esta linha pareceria que a tela perdeu um ano.
    if (this.anoExecucao) {
      campos.push({ nome: 'aviso_execucao', rotulo: '', tipo: 'info',
        texto: `${this.anoExecucao} não aparece abaixo: é o ano em execução e se lança mês a mês, `
          + 'na própria tabela. A meta dele é o total dos meses.' });
    }
    campos.push({ nome: 'anos', tipo: 'tabela_numeros', colunas: ['Ano', 'Meta vigente', 'Meta proposta'],
      linhas: anos.map((ano) => {
        const v = this.valorDaCelula(ind, ano, ind.metas.find((m) => m.ano === ano) || null, 0);
        const p = this.pendenteDaCelula(ind, ano, 0);
        return { nome: `ano_${ano}`, rotulo: String(ano), valor: this.fmt(v, this.casas(ind)), exemplo: 'sem mudança',
          travado: p ? `${this.valorOuVazio(ind, p.novo)} · aguardando aprovação` : '' };
      }) }, ...this.camposJustificativa());
    const cor = { APROVADA: '#1e8a4c', PENDENTE: '#8a5a00', RECUSADA: '#b3261e', CANCELADA: '#5d6b64' };
    const nome = { APROVADA: 'Aprovada', PENDENTE: 'Aguardando aprovação', RECUSADA: 'Recusada', CANCELADA: 'Cancelada' };
    if (h.historico.length) {
      campos.push({ nome: 'historico', rotulo: 'Histórico das revisões', tipo: 'info', itens: h.historico.map((r) => ({
        cor: cor[r.situacao],
        rotulo: `${this.dataHora(r.pedido_em)} · ${nome[r.situacao]}`,
        texto: `${r.itens.map((i) => `${this.celulaRotulo(i)}: ${this.valorOuVazio(ind, i.anterior)} → ${this.valorOuVazio(ind, i.novo)}`).join('; ')}`
          + ` · ${r.justificativa} · pedido por ${r.pedido_por_nome || '—'}`
          + (['APROVADA', 'RECUSADA'].includes(r.situacao) && r.decidido_por_nome
            ? ` · ${r.situacao === 'APROVADA' ? 'aprovado' : 'recusado'} por ${r.decidido_por_nome}` : '')
          + (r.motivo ? ` · motivo: ${r.motivo}` : ''),
      })) });
    }
    Modal.abrir({
      titulo: `Revisar metas — ${ind.nome} (${ind.unidade})`,
      valores: {},
      campos,
      salvar: { rotulo: this.rotuloEnviar() },
      enviar: (d) => this.enviarRevisao(ind, 0, Object.fromEntries(anos.filter((a) => d[`ano_${a}`] !== null && d[`ano_${a}`] !== undefined)
        .map((a) => [a, d[`ano_${a}`]])), d.justificativa),
      aoSalvar: () => this.carregar(),
    });
  },
};
