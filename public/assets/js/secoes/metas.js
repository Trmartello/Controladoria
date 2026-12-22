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

  /* ── O acumulado ATÉ O MÊS DE CORTE ───────────────────────────────────────
   * Pedido do cliente (2026-11-03), olhando um indicador com realizado só em
   * janeiro: o cartão dizia «12 (2027) / meta 16» — comparava o real de
   * JANEIRO com a meta do ANO INTEIRO (16 é dezembro, pela regra "último
   * mês"). Janelas diferentes, e o indicador nasce vermelho em janeiro por
   * construção, não por desempenho.
   *
   * Agora, no ano em execução, meta e real são agregados na MESMA janela: do
   * mês 1 até o mês de corte. A regra de agregação continua sendo a do
   * indicador — soma acumula, média é a média do período, último é o último
   * mês da janela —, e por isso "acumular" não é sempre somar: para um saldo
   * (estoque, dívida), o acumulado até março é o saldo DE março.
   *
   * O corte é o MÊS DO CALENDÁRIO (escolha do cliente), com duas bordas que o
   * calendário sozinho não resolve:
   *  - ano em execução já encerrado (passado): o ano inteiro, mês 12 — não faz
   *    sentido cortar 2026 em novembro quando o plano já executa 2027;
   *  - ano em execução ainda no FUTURO (hoje é 2026 e o ciclo executa 2027):
   *    não há mês de calendário dentro dele, e cortar no mês 11 mostraria uma
   *    meta acumulada de onze meses contra um real de um. Aí o corte é o
   *    último mês COM REALIZADO lançado, que é o que faz a comparação existir.
   *    É o caso do cliente hoje, e a tela DIZ qual mês está no corte.
   */
  mesDeCorte() {
    if (!this.anoExecucao) return null;
    const hoje = new Date();
    if (this.anoExecucao < hoje.getFullYear()) return 12;
    if (this.anoExecucao === hoje.getFullYear()) return hoje.getMonth() + 1;
    // Ano em execução no FUTURO: não há corte, e a coluna do ano vale o ano
    // inteiro dos dois lados.
    //
    // Até 2026-11-09 o corte vinha do "último mês com realizado", e o cliente
    // apontou o efeito: "quando lança o realizado não deve interferir na meta
    // total do ano". Interferia — e muito. Num indicador de média com os doze
    // meses de meta lançados, a meta do ano valia 21.000; bastava alguém
    // lançar um realizado em maio para ela virar 18.320, que é a média de
    // janeiro a maio. A meta não mudou: mudou a janela, e ela mudou porque
    // alguém digitou do outro lado da tabela.
    //
    // O cabeçalho já denunciava a incoerência: `cabecalhoAno` chama
    // `mesDeCorte`, que neste ramo devolvia null por não encontrar realizado
    // nenhum — a coluna se anunciava como o ano inteiro enquanto as células
    // mostravam janeiro a maio.
    //
    // Nos outros dois ramos o corte é do CALENDÁRIO, não dos dados: ele anda
    // com o mês, nunca com o que alguém lança. Por isso a janela comum de meta
    // e real (pedido do cliente em 2026-11-03) continua de pé onde ela quer
    // dizer alguma coisa — no ano que está correndo.
    return null;
  },

  /**
   * Agrega `{mes: valor}` até o mês de corte, pela regra do indicador.
   *
   * Espelha `Metas::agregar` do servidor — mês sem valor não entra em conta
   * nenhuma, nem no numerador nem no denominador, senão a média de um
   * trimestre lançado sairia dividida por doze. Mantê-las iguais importa: a
   * do servidor fecha o ano, esta mostra o caminho até aqui, e duas respostas
   * diferentes para a mesma pergunta é o pior resultado possível.
   */
  agregarAte(meses, agregacao, corte) {
    const pares = Object.entries(meses || {})
      .map(([m, v]) => [Number(m), v])
      .filter(([m, v]) => m >= 1 && m <= corte && v !== null && v !== undefined && v !== '');
    if (!pares.length) return null;
    const valores = pares.map(([, v]) => Number(v));
    if (agregacao === 'MEDIA') return valores.reduce((a, b) => a + b, 0) / valores.length;
    if (agregacao === 'ULTIMO') return pares.sort((a, b) => a[0] - b[0]).pop()[1];
    return valores.reduce((a, b) => a + b, 0);
  },

  /**
   * O valor de uma entrada (meta ou real) de um ano, acumulado até o corte.
   *
   * Fora do ano em execução — e quando não há corte — vale o valor do ano, que
   * é o que o servidor já calculou: aqueles anos não têm meses.
   */
  valorAte(entrada, agregacao, corte) {
    if (!entrada) return null;
    if (!corte || !entrada.meses || !Object.keys(entrada.meses).length) {
      return entrada.valor ?? null;
    }
    return this.agregarAte(entrada.meses, agregacao, corte);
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
    // No ano em execução a comparação é na MESMA janela: do mês 1 ao mês de
    // corte, para os dois lados (pedido do cliente, 2026-11-03). Nos demais
    // anos não há meses, e `valorAte` devolve o valor do ano.
    const corte = ano === this.anoExecucao ? this.mesDeCorte() : null;
    const comJanela = (entrada) => (entrada === null ? null : {
      ...entrada,
      valor: this.valorAte(entrada, i.agregacao, corte),
      // O valor do ano INTEIRO não se perde: ele é o que o balão explica, para
      // ninguém ler o acumulado de janeiro como se fosse a meta do ano.
      valorAno: entrada.valor ?? null,
    });
    const real = comJanela(realAno);
    const meta = comJanela(metaAno);
    const comparavel = real && meta
      && real.valor !== null && meta.valor !== null;
    const atingiu = comparavel
      ? (i.sentido === 'MENOR_MELHOR'
          ? Number(real.valor) <= Number(meta.valor)
          : Number(real.valor) >= Number(meta.valor))
      : null;
    return { real, meta, ano, atingiu, corte };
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
    // No ano em execução a célula do ano mostra o ACUMULADO até o mês de
    // corte (pedido do cliente, 2026-11-03) — a mesma janela da meta logo
    // acima, para as duas linhas se compararem. Os meses continuam todos ali,
    // e o balão diz o ano inteiro.
    const corte = ano === this.anoExecucao ? this.mesDeCorte() : null;
    return corte
      ? this.valorAte(entrada, ind.agregacao, corte)
      : (entrada ? entrada.valor : null);
  },

  celula(ind, tipo, ano, entrada, mes = 0) {
    const anual = mes === 0;
    const casas = this.casas(ind);
    const corte = anual && ano === this.anoExecucao ? this.mesDeCorte() : null;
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
      const cheio = entrada ? entrada.valor : null;
      const dica = derivada
        ? ` title="${Modal.esc(corte
          ? `Acumulado de janeiro a ${MESES_CURTOS[corte - 1]}, pela regra `
            + `"${this.ROTULO_AGREGACAO[ind.agregacao] || this.ROTULO_AGREGACAO.SOMA}"`
            + (cheio !== null && cheio !== undefined
              ? `. No ano inteiro: ${this.fmt(cheio, casas)}` : '')
            + '. Para mudar, lance no mês.'
          : 'Total dos meses deste ano — para mudar, lance no mês')}"`
        : '';
      return `<td class="${classe}" ${marcas}${dica}>${this.fmt(bruto, casas)}</td>`;
    }
    const quando = anual ? ano : `${MESES_CURTOS[mes - 1]}/${ano}`;
    return `<td class="${classe}" ${marcas}>
      <input type="text" class="celula-valor" inputmode="decimal" data-sinal autocomplete="off"
        value="${Modal.esc(this.fmt(bruto, casas))}" data-bruto="${bruto ?? ''}" data-casas="${casas}"
        data-ind="${ind.id}" data-tipo="${tipo}" data-ano="${ano}" data-mes="${mes}"
        aria-label="${tipo === 'META' ? 'Meta' : 'Realizado'} de ${quando} — ${Modal.esc(ind.nome)}">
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
    const m = this.valorDaCelula(ind, ano, meta, mes);
    const r = this.valorDaCelula(ind, ano, real, mes);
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

  celulaAtingimento(ind, ano, meta, real, mes = 0) {
    const { pct, atingiu, motivo } = this.atingimento(ind, ano, meta, real, mes);
    const cor = atingiu === null
      ? 'text-muted'
      : (atingiu ? 'text-success fw-bold' : 'text-danger fw-bold');
    const texto = pct === null
      ? '—'
      : `${(100 * pct).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;
    const quando = mes ? `${MESES_CURTOS[mes - 1]}/${ano}` : String(ano);
    const dica = motivo || `Atingimento de ${quando} (realizado ÷ meta${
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
    // A coluna do total do ano em execução leva o MÊS DE CORTE no rótulo: ela
    // mostra o acumulado até ali, e sem dizê-lo o número se lê como o do ano
    // inteiro. O corte não depende do indicador aqui — só a borda do ano
    // futuro depende, e nela o rótulo fica sem o sufixo, porque cada linha
    // pode estar num mês diferente.
    const corte = this.mesDeCorte();
    const ate = corte ? ` · até ${MESES_CURTOS[corte - 1]}` : '';
    return MESES_CURTOS.map((m) => `<th class="col-mes">${m}</th>`).join('')
      + `<th class="col-ano col-total"><button type="button" class="btn-ano" data-fechar-ano="${ano}"
        title="Recolher os meses de ${ano} (o lançamento continua sendo no mês).${ate
          ? ` A coluna mostra o acumulado até ${MESES_CURTOS[corte - 1]}.` : ''}"
        aria-expanded="true">${ano}${ate} <span aria-hidden="true">▾</span></button></th>`;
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
        const { real, meta, atingiu, corte } = this.metaReal(i, this.anoExecucao);
        // O mês do corte vai À VISTA, junto do ano: sem ele, "12 / meta 14"
        // se lê como o ano inteiro, e 14 não é a meta do ano — é a dele até
        // aqui. O balão guarda a meta cheia.
        const janela = corte ? `${this.anoExecucao} · até ${MESES_CURTOS[corte - 1]}` : real?.ano;
        const dica = corte
          ? `Acumulado de janeiro a ${MESES_CURTOS[corte - 1]} de ${this.anoExecucao}, `
            + `pela regra "${this.ROTULO_AGREGACAO[i.agregacao] || this.ROTULO_AGREGACAO.SOMA}".`
            + (meta?.valorAno !== null && meta?.valorAno !== undefined
              ? ` Meta do ano inteiro: ${this.fmt(meta.valorAno, this.casas(i))}.` : '')
          : '';
        return `<div class="d-flex justify-content-between align-items-baseline gap-2 mt-1">
          <span class="small">${Modal.esc(i.nome)} <span class="text-muted">(${Modal.esc(i.unidade)})</span></span>
          <span class="text-nowrap small ${atingiu === null ? 'text-muted' : atingiu ? 'text-success fw-bold' : 'text-danger fw-bold'}"
            ${dica ? `title="${Modal.esc(dica)}"` : ''}>
            ${real ? `${this.fmt(real.valor, this.casas(i))} <span class="text-muted">(${Modal.esc(String(janela))})</span>` : 'sem real'}
            ${meta ? ` / meta ${this.fmt(meta.valor, this.casas(i))}` : ''}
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

  /** O selo da última confiança declarada, que abre o histórico. Sem declaração, nada. */
  seloConfianca(i) {
    const c = i.confianca;
    if (!c) return '';
    const [cl, rot] = this.CONF[c.nivel] || ['c-atencao', c.nivel];
    return `<button type="button" class="conf-selo ${cl}" data-conf-historico="${i.id}" title="${Modal.esc(c.comentario || '')}">
      <i></i>${rot} · ${this.MESES_CURTOS[c.mes - 1]}/${String(c.ano).slice(-2)} · histórico</button>`;
  },

  ligarSelosConfianca(raiz) {
    raiz.querySelectorAll('[data-conf-historico]').forEach((b) => {
      if (b.dataset.ligado) return;
      b.dataset.ligado = '1';
      b.addEventListener('click', () => this.historicoConfianca(this.dados.indicadores.find((x) => x.id == b.dataset.confHistorico)));
    });
  },

  /**
   * A faixa logo abaixo do indicador, depois de lançar o real de um mês: "qual a confiança de que a meta do ano será
   * atingida?". Não toma o foco — quem está lançando com Tab segue na linha. "Agora não" fecha sem gravar; a
   * pergunta volta no próximo lançamento. Declarar de novo o mesmo mês substitui.
   */
  perguntarConfianca(ind, ano, mes) {
    const tb = document.querySelector(`#secao-metas tbody[data-id="${ind.id}"]`);
    if (!tb) return;
    tb.querySelector('.conf-faixa')?.remove();
    const cols = [...tb.querySelector('tr').children].reduce((s, td) => s + (td.colSpan || 1), 0);
    const quando = `${this.MESES_CURTOS[mes - 1]}/${ano}`;
    const tr = document.createElement('tr');
    tr.className = 'conf-faixa';
    tr.dataset.confFaixa = String(ind.id);
    tr.innerHTML = `<td colspan="${cols}"><div class="conf-caixa">
      <div class="conf-pergunta"><strong>Atualização de ${quando}</strong> — qual a confiança de que a meta do ano será atingida?
        <span class="conf-ops">${Object.entries(this.CONF).map(([v, [cl, rot]]) =>
          `<button type="button" class="conf-op ${cl}" data-conf-nivel="${v}" aria-pressed="false">● ${rot}</button>`).join('')}</span></div>
      <div class="conf-acoes"><input type="text" class="form-control form-control-sm" data-conf-comentario maxlength="500"
          placeholder="Comentário (opcional): o que explica a confiança deste mês">
        <button type="button" class="btn btn-sm btn-success" data-conf-salvar disabled>Salvar</button>
        <button type="button" class="btn btn-sm btn-outline-secondary" data-conf-fechar>Agora não</button></div>
      <div class="conf-aviso small text-danger d-none" data-conf-erro></div></div></td>`;
    tb.appendChild(tr);
    let nivel = null;
    tr.querySelectorAll('[data-conf-nivel]').forEach((b) => b.addEventListener('click', () => {
      nivel = b.dataset.confNivel;
      tr.querySelectorAll('[data-conf-nivel]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      tr.querySelector('[data-conf-salvar]').disabled = false;
    }));
    tr.querySelector('[data-conf-fechar]').addEventListener('click', () => tr.remove());
    tr.querySelector('[data-conf-salvar]').addEventListener('click', async () => {
      try {
        const r = await App.api(`/api/indicadores/${ind.id}/confianca`, { planejamento_id: this.plan.id, ano, mes, nivel,
          comentario: tr.querySelector('[data-conf-comentario]').value });
        ind.confianca = r.ultima;
        const selo = document.querySelector(`#secao-metas [data-conf-selo="${ind.id}"]`);
        if (selo) { selo.innerHTML = this.seloConfianca(ind); this.ligarSelosConfianca(selo); }
        tr.remove();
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
    inp.classList.remove('celula-erro');
    inp.classList.add('celula-gravando');
    try {
      const r = await App.api(`/api/indicadores/${ind.id}/valores`, corpo);
      ind.metas = r.metas;
      ind.reais = r.reais;
      inp.dataset.bruto = vazio ? '' : String(Number(texto));
      inp.value = this.fmt(vazio ? null : Number(texto), Number(inp.dataset.casas) || 2);
      this.avisar('');
      inp.classList.add('celula-salva');
      setTimeout(() => inp.classList.remove('celula-salva'), 1200);
      // O lançamento mexe no cartão do horizonte (meta × real da âncora) e,
      // quando é de mês, no total do ano. Os dois são repintados a partir da
      // série nova; a célula em foco não é tocada.
      const cartoes = document.querySelector('[data-cartoes-metas]');
      if (cartoes) cartoes.innerHTML = this.cartoes(this.dados.horizontes, this.dados.indicadores);
      this.repintarDerivadas(ind, inp);
      // Fase 2, item 3: lançou o real de um MÊS → pergunta a confiança de bater a meta do ano.
      if (inp.dataset.tipo === 'REAL' && Number(inp.dataset.mes) > 0 && !vazio && App.podeEditar()) {
        this.perguntarConfianca(ind, Number(inp.dataset.ano), Number(inp.dataset.mes));
      }
    } catch (e) {
      this.avisar(e.message);
      inp.classList.add('celula-erro');
      inp.value = this.fmt(inp.dataset.bruto || null, Number(inp.dataset.casas) || 2);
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
      const acoes = App.podeEditar() ? `
        ${anosAnuais.length ? `<button class="btn btn-sm btn-outline-success" data-revisar="${i.id}"
          title="Revisar as metas dos anos de lançamento anual — grava versão nova e preserva a anterior">⟳ Revisar</button>` : ''}
        <button class="btn btn-sm btn-outline-secondary" data-editar="${i.id}" title="Editar indicador">✎</button>
        <button class="btn btn-sm btn-outline-danger" data-excluir="${i.id}" title="Excluir">×</button>` : '';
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
        a coluna do ano traz o <strong>acumulado até o mês atual</strong> — meta e real na mesma janela,
        pela regra de cada indicador (soma, média ou último mês). O balão da célula mostra o ano inteiro.
        Nos demais anos, o lançamento é o valor anual.` : ''}${App.podeEditar()
        ? ' Clique no número para lançar ou corrigir; <strong>⟳ Revisar</strong> grava uma versão nova da meta, preservando a anterior.'
        : ' Revisões de meta preservam as versões anteriores.'}
      A linha <strong>%</strong> é o atingimento do período — verde quando a meta foi
      cumprida, vermelho quando não.
      ${podeOrdenar ? 'Arraste pelo ⠿ para reordenar os indicadores — a nova ordem é salva na hora e vale também no relatório.' : ''}</p>
      <div class="alert alert-danger d-none" data-aviso-metas role="alert"></div>
      <div class="row g-3 mb-3" data-cartoes-metas>${cartoes}</div>
      <div class="table-responsive">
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
      inp.addEventListener('input', () => { inp.dataset.sujo = '1'; });
      inp.addEventListener('blur', () => {
        if (inp.dataset.sujo === '1') {
          delete inp.dataset.sujo;
          this.gravarCelula(inp);
          return;
        }
        inp.value = this.fmt(inp.dataset.bruto || null, Number(inp.dataset.casas) || 2);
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

  /**
   * Revisar metas — a série inteira de uma vez, criando VERSÃO NOVA.
   *
   * É o que a célula editável de propósito não faz. Na célula, digitar corrige
   * a versão corrente: é o caminho de quem errou um número. Aqui é o outro
   * gesto, o de quem mudou de meta — e ele preserva a anterior, que é o que o
   * selo "rev." passa a anunciar na linha.
   *
   * Por isso `nova_versao` já vem MARCADA: quem abriu este formulário veio
   * revisar. Desmarcá-la corrige a versão corrente, como a célula faria.
   *
   * O realizado não tem equivalente: ele não é versionado (o que aconteceu não
   * se revisa), e lançá-lo é digitar na célula.
   *
   * **O ano em execução não entra aqui** (correção do cliente, 2026-10-26). Ele
   * é lançado mês a mês, e um campo anual para ele é campo que parece ter
   * funcionado: o número digitado some atrás dos meses na leitura seguinte, ou
   * — pior — aparece enquanto não há mês nenhum e desaparece quando o primeiro
   * for lançado. É a mesma regra que já tirou o campo da tabela; faltava tirá-lo
   * do formulário.
   */
  modalRevisarMetas(ind, anos) {
    const serie = Object.fromEntries(ind.metas.map((m) => [m.ano, m.anual ?? m.valor]));
    const valores = { planejamento_id: this.plan.id, tipo: 'META', nova_versao: true };
    const campos = [
      { nome: 'planejamento_id', rotulo: '', tipo: 'hidden' },
      { nome: 'tipo', rotulo: '', tipo: 'hidden' },
    ];
    // Dizer POR QUE o ano em execução não está na lista. Sem esta linha, quem
    // viesse revisar 2027 e não o encontrasse concluiria que a tela perdeu um
    // ano — e iria procurar o defeito que não existe.
    if (this.anoExecucao) {
      campos.push({ nome: 'aviso_execucao', rotulo: '', tipo: 'info',
        texto: `${this.anoExecucao} não aparece abaixo: é o ano em execução e se lança mês a mês, `
          + 'na própria tabela. A meta dele é o total dos meses.' });
    }
    for (const ano of anos) {
      valores[`ano_${ano}`] = serie[ano] ?? '';
      // `passo`: três casas (pedido do cliente, 2026-11-19); sem ele o campo
      // numérico do navegador marca 0,125 como inválido.
      campos.push({ nome: `ano_${ano}`, rotulo: String(ano), tipo: 'number', passo: '0.001' });
    }
    campos.push({ nome: 'nova_versao', rotulo: 'Gravar como revisão (preserva a versão anterior)', tipo: 'checkbox',
      ajuda: 'Desmarcado, corrige a versão atual — o mesmo que digitar na célula da tabela.' });
    Modal.abrir({
      titulo: `Revisar metas — ${ind.nome} (${ind.unidade})`,
      url: `/api/indicadores/${ind.id}/valores`,
      valores,
      campos,
      aoSalvar: () => this.carregar(),
      // Reagrupa os campos de ano no corpo JSON esperado pela API. Sem `mes`:
      // a revisão é do ANO — os meses dele são a distribuição, e quem os lança
      // é a célula.
      transformar: (d) => ({
        planejamento_id: d.planejamento_id,
        tipo: d.tipo,
        nova_versao: !!d.nova_versao,
        valores: Object.fromEntries(anos.map((ano) => [ano, d[`ano_${ano}`]])),
      }),
    });
  },
};
