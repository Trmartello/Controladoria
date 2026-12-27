// Acompanhamento do plano — Fase 1 (cliente, 2026-12-21; proposta e prévias em
// docs/propostas/2026-12-acompanhamento-do-plano/).
//
// Uma leitura só do que já existe em três telas: a ESCOLHA da Cascata, os
// INDICADORES que a medem (Metas) e as FRENTES que a executam (Plano de ação),
// mais a PAUTA DE ATENÇÃO gerada a cada abertura. Não grava nada.
//
// Duas regras que esta tela NÃO reescreve:
//  - meta × real e "atingiu" saem de `SecaoMetas.metaReal`, a mesma função que a
//    Matriz de Execução chama — o mesmo indicador diz o mesmo número nas três;
//  - o percentual é sempre realizado ÷ meta (decisão do cliente, 2026-11-19), e
//    por isso NÃO se tira média dele entre indicadores: a escolha mostra
//    "indicadores na meta: X de Y" ao lado da "execução das frentes" (%), as
//    duas leituras aprovadas na Fase 1. O progresso de um indicador desde um
//    valor inicial é da Fase 2.

const SecaoAcompanhamento = {
  secaoId: 'secao-acompanhamento',
  dados: null,
  plan: null,
  /** Horizonte escolhido nos botões; null = o do ano em execução (o servidor resolve). */
  horizonteId: null,
  /** O que a árvore filtra: { tipo: 'plano' } | { tipo: 'raia', chave } | { tipo: 'escolha', id }. */
  filtro: { tipo: 'plano' },

  MESES: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  STATUS_PROJETO: {
    NAO_INICIADO: ['acp-cinza', 'Não iniciado'], EM_ANDAMENTO: ['acp-azul', 'Em andamento'],
    ATRASADO: ['acp-vermelho', 'Atrasado'], CONCLUIDO: ['acp-verde', 'Concluído'],
  },

  /** As perspectivas do BSC, na ordem da tela (cliente, 2026-12-27; prévia aprovada). A ligação mora no eixo. */
  PERSPECTIVAS: [['FINANCEIRA', 'Financeira'], ['CLIENTES', 'Cooperados e clientes'],
    ['PROCESSOS', 'Processos internos'], ['APRENDIZADO', 'Aprendizado e crescimento']],

  esc(s) { return Modal.esc(s ?? ''); },

  async carregar() {
    const el = document.getElementById(this.secaoId);
    const params = App.contextoParams();
    if (!params) {
      el.innerHTML = '<div class="alert alert-info">Selecione o ciclo e o negócio no menu ☰.</div>';
      return;
    }
    const plan = await App.planejamento();
    // Trocou de negócio: o filtro e o horizonte eram do plano anterior.
    if (!this.plan || this.plan.id !== plan.id) {
      this.filtro = { tipo: 'plano' };
      this.horizonteId = null;
    }
    this.plan = plan;
    const h = this.horizonteId ? `&horizonte_id=${this.horizonteId}` : '';
    this.dados = await App.api(`/api/acompanhamento?planejamento_id=${plan.id}${h}`);
    this.horizonteId = this.dados.horizonte_id;
    this.preparar();
    this.recolhidos = new Set(this.raias.map((r) => r.chave));
    this.pintar();
  },

  // ── Leitura dos dados ────────────────────────────────────────────────────

  /**
   * Meta × real de um indicador no ano em execução, pela regra da tela de Metas: real e meta são os do ano, e o
   * percentual, a cor e o "na meta" são os dos meses com realizado lançado (`SecaoMetas.janelaLancada`).
   * `mesDeCorte` lê `this.anoExecucao`; ele é posto num objeto que herda de SecaoMetas, e não no próprio
   * SecaoMetas, para não mexer no estado da tela de Metas (que tem o dela).
   */
  lerIndicador(ind) {
    const ano = Number(this.dados.ano_execucao);
    const regra = Object.assign(Object.create(SecaoMetas), { anoExecucao: ano });
    const lido = regra.metaReal(ind, ano);
    const { real, meta, atingiu, janela } = lido;
    const vr = real?.valor ?? null;
    const vm = meta?.valor ?? null;
    const atingimento = regra.atingimentoDoAno(ind, meta, real);
    let situacao = 'sem_meta';
    if (vm !== null && vr === null) situacao = 'sem_real';
    else if (atingiu === true) situacao = 'na_meta';
    else if (atingiu === false) situacao = 'abaixo';
    // Faltou o último mês FECHADO (o anterior ao do calendário) num indicador mês a mês.
    const corte = regra.mesDeCorte();
    let faltaMes = null;
    if (corte && corte > 1 && real && real.meses) {
      const meses = Object.keys(real.meses).map(Number);
      if (meses.length && Math.max(...meses) < corte - 1) faltaMes = corte - 1;
    }
    // Ficha do indicador: true/false só para quem está fora da meta e tem tolerância; null = a regra de sempre.
    return { vr, vm, atingimento, situacao, faltaMes, tolera: regra.dentroDaTolerancia(ind, lido), ...this.progresso(ind, vr, vm, janela) };
  },

  /**
   * Quanto do caminho do VALOR INICIAL até a meta já foi percorrido (Fase 2, item 1 — cliente, 2026-12-22):
   * (real − inicial) ÷ (meta − inicial), entre 0 e 1. Real e meta são os dos meses com realizado lançado ("até
   * mar"). Num indicador que SOMA os meses, essa janela é uma fração do ano e o inicial (um valor de ano) entra na
   * mesma proporção — senão o progresso de fevereiro sairia sempre zero. Vale para "menor é melhor" sem caso à
   * parte: o sinal do numerador e o do denominador se invertem juntos. Sem valor inicial, "—".
   */
  progresso(ind, vrAno, vmAno, janela) {
    const vr = janela ? janela.real : vrAno;
    const vm = janela ? janela.meta : vmAno;
    const lido = { progReal: vr, progMeta: vm, progAte: janela && janela.parcial ? janela.ate : '' };
    const inicial = ind.valor_inicial === null || ind.valor_inicial === undefined ? null : Number(ind.valor_inicial);
    if (inicial === null) return { ...lido, prog: null, semInicial: true, inicialJanela: null };
    const base = inicial * (ind.agregacao === 'SOMA' && janela ? janela.meses.length / 12 : 1);
    if (vr === null || vm === null || vm === base) return { ...lido, prog: null, semInicial: false, inicialJanela: base };
    return { ...lido, prog: Math.max(0, Math.min(1, (vr - base) / (vm - base))), semInicial: false, inicialJanela: base };
  },

  /** A terceira leitura da escolha: a média das barras "do valor inicial à meta" dos indicadores dela. */
  leituraProgresso(inds) {
    if (!inds.length) return '';
    const m = this.progressoMedio(inds);
    const nota = m.sem ? `média de ${m.com} de ${m.total} (${m.sem} sem valor inicial)` : `média de ${m.total}`;
    return `<div data-acp-progresso-escolha><div class="lb">Progresso dos indicadores</div>
      <div class="vl">${m.media === null ? '—' : `${Math.round(m.media * 100)}%`}</div>
      <div class="acp-prog-nota">${m.media === null ? 'sem valor inicial nos indicadores' : nota}</div></div>`;
  },

  /** A linha "Do valor inicial à meta" embaixo do nome do indicador. */
  linhaProgresso(i, fmt) {
    const l = i.leitura;
    if (l.semInicial) {
      return `<div class="acp-prog" data-acp-prog="sem"><span class="acp-prog-rot">Do valor inicial à meta</span>
        <span class="acp-prog-sem">— sem valor inicial: defina em Metas para medir o progresso</span></div>`;
    }
    const ref = i.valor_inicial_ref ? ` (${this.esc(i.valor_inicial_ref)})` : '';
    const caminho = `inicial ${fmt(l.inicialJanela)}${ref} → real ${fmt(l.progReal)} → meta ${fmt(l.progMeta)}${l.progAte ? ` (até ${l.progAte})` : ''}`;
    if (l.prog === null) {
      return `<div class="acp-prog" data-acp-prog="—"><span class="acp-prog-rot">Do valor inicial à meta</span><b>—</b>
        <span class="acp-prog-cam">${caminho}</span></div>`;
    }
    const p = Math.round(l.prog * 100);
    return `<div class="acp-prog" data-acp-prog="${p}"><span class="acp-prog-rot">Do valor inicial à meta</span>
      <span class="acp-prog-faixa" aria-hidden="true"><span style="width:${p}%"></span></span><b>${p}%</b>
      <span class="acp-prog-cam">${caminho}</span></div>`;
  },

  /** Fase 2, item 3: o selo da última confiança declarada em Metas (nível e mês). */
  CONF: { NO_RITMO: ['c-ritmo', 'No ritmo'], ATENCAO: ['c-atencao', 'Atenção'], EM_RISCO: ['c-risco', 'Em risco'] },
  seloConfianca(i) {
    const c = i.confianca;
    if (!c) return '';
    const [cl, rot] = this.CONF[c.nivel] || ['c-atencao', c.nivel];
    const quando = `${this.MESES[c.mes - 1]}${c.ano !== Number(this.dados.ano_execucao) ? `/${String(c.ano).slice(-2)}` : ''}`;
    return ` <span class="conf-selo ${cl}" data-acp-confianca="${c.nivel}" title="${this.esc(c.comentario || '')}"><i></i>${rot} · ${quando}</span>`;
  },

  /** Fase 2, item 2: vínculos projeto → indicador confirmados e sugestões em aberto (da rota). */
  movidoPor(indId) { return (this.dados.vinculos || []).filter((v) => v.indicador_id === indId); },
  moveDoProjeto(projId) { return (this.dados.vinculos || []).filter((v) => v.projeto_id === projId); },
  sugestoesDoProjeto(projId) { return (this.dados.sugestoes || []).filter((s) => s.projeto_id === projId); },
  sugestoesDoIndicador(indId) { return (this.dados.sugestoes || []).filter((s) => s.indicador_id === indId); },

  /** Os chips embaixo do nome: "Movido por" (indicador) ou "Pretende mover" (frente). */
  chipsVinculo(tipo, id) {
    const contrib = (v) => (v.contribuicao ? ` · ${this.esc(v.contribuicao)}` : '');
    if (tipo === 'ind') {
      const v = this.movidoPor(id);
      const n = this.sugestoesDoIndicador(id).length;
      const corpo = v.length
        ? v.map((x) => `<span class="acp-chip" data-acp-chip-projeto="${x.projeto_id}">⚑ ${this.esc(x.projeto)}${contrib(x)}</span>`).join('')
        : `<span class="acp-chip sem">nenhum projeto confirmado${n ? ` · ${n} ${n === 1 ? 'sugestão' : 'sugestões'}` : ''}</span>`;
      return `<div class="acp-chips" data-acp-movido><span class="acp-chips-rot">Movido por</span>${corpo}</div>`;
    }
    const v = this.moveDoProjeto(id);
    const n = this.sugestoesDoProjeto(id).length;
    const corpo = v.length
      ? v.map((x) => `<span class="acp-chip" data-acp-chip-indicador="${x.indicador_id}">◎ ${this.esc(x.indicador)}${contrib(x)}</span>`).join('')
      : `<span class="acp-chip sem">não diz o que move${n ? ` · ${n} ${n === 1 ? 'sugestão' : 'sugestões'}` : ''}</span>`;
    return `<div class="acp-chips" data-acp-move><span class="acp-chips-rot">Pretende mover</span>${corpo}</div>`;
  },

  /** Média do progresso dos indicadores que têm valor inicial (as duas leituras aprovadas ganham uma terceira). */
  progressoMedio(inds) {
    const com = inds.filter((i) => i.leitura.prog !== null);
    return { media: com.length ? com.reduce((s, i) => s + i.leitura.prog, 0) / com.length : null,
      com: com.length, total: inds.length, sem: inds.filter((i) => i.leitura.semInicial).length };
  },

  /** Índices num passe: escolhas por raia, indicadores e frentes por escolha. */
  preparar() {
    const d = this.dados;
    const nomeDriver = Object.fromEntries(d.drivers.map((x) => [x.id, x.nome]));
    this.raias = [{ chave: 'S', nome: 'Síntese', eixoId: null },
      ...d.eixos.map((x) => ({ chave: String(x.id), nome: x.nome, eixoId: x.id, perspectiva: x.perspectiva || null }))];
    const indPorEscolha = {};
    for (const i of d.indicadores) {
      i.leitura = this.lerIndicador(i);
      for (const cid of i.cascatas || []) (indPorEscolha[cid] ||= []).push(i);
    }
    const frPorEscolha = {};
    for (const f of d.frentes) (frPorEscolha[f.cascata_id] ||= []).push(f);
    for (const r of this.raias) {
      r.escolhas = d.drivers
        .map((dr) => d.escolhas.find((e) => e.driver_id === dr.id
          && (r.eixoId ? e.eixo_id === r.eixoId : e.eixo_id === null)))
        .filter(Boolean)
        .map((e) => ({ ...e, driver: nomeDriver[e.driver_id] || '',
          inds: indPorEscolha[e.id] || [], frs: frPorEscolha[e.id] || [] }));
    }
    this.raias = this.raias.filter((r) => r.escolhas.length);
  },

  /** As escolhas dentro do filtro da árvore. */
  escolhasDoRecorte() {
    const f = this.filtro;
    const todas = this.raias.flatMap((r) => r.escolhas.map((e) => ({ ...e, raia: r })));
    if (f.tipo === 'raia') return todas.filter((e) => e.raia.chave === f.chave);
    if (f.tipo === 'escolha') return todas.filter((e) => e.id === f.id);
    return todas;
  },

  /** Indicadores distintos de um conjunto de escolhas (um indicador mede várias). */
  indicadoresDe(escolhas) {
    const vistos = new Map();
    for (const e of escolhas) for (const i of e.inds) vistos.set(i.id, i);
    return [...vistos.values()];
  },

  contagemMeta(inds) {
    return { na: inds.filter((i) => i.leitura.situacao === 'na_meta').length, total: inds.length,
      tolera: inds.filter((i) => i.leitura.tolera === true).length };
  },

  mediaFrentes(frs) {
    if (!frs.length) return null;
    return Math.round(frs.reduce((s, f) => s + f.progresso, 0) / frs.length);
  },

  janela() {
    const ano = this.dados.ano_execucao;
    return { curta: `ano ${ano}`, longa: `Metas de ${ano}. O percentual, a cor e o "na meta" comparam os meses com realizado lançado com a meta desses meses.` };
  },

  // ── Pauta de atenção ────────────────────────────────────────────────────

  /**
   * Os pontos que pedem conversa, nas sete regras aprovadas — e ONDE cada um aparece (cliente,
   * 2026-12-22: "a pauta de atenção poderia estar alinhada com os indicadores, como se fosse mais um
   * item da tabela central"). Ponto que tem linha na tela vai para ela:
   *  - indicador abaixo da meta ou sem realizado → na linha do indicador (`porIndicador`);
   *  - ação atrasada ou sem responsável de uma frente que aparece → na linha da frente (`porFrente`).
   * O que não tem linha fica nos PONTOS GERAIS, no topo do centro: ação de frente que não executa
   * escolha deste horizonte, investimento aprovado sem realizado, cobertura das escolhas, indicador
   * que não mede escolha nenhuma e frente de projeto estratégico sem escolha. Com a árvore num eixo
   * ou numa escolha, os gerais do plano inteiro (investimentos, soltos, frentes sem escolha) saem.
   */
  pauta() {
    const d = this.dados;
    const escolhas = this.escolhasDoRecorte();
    const tudo = this.filtro.tipo === 'plano';
    const frentesIds = new Set(escolhas.flatMap((e) => e.frs.map((f) => f.id)));
    const porIndicador = new Map();
    const porFrente = new Map();
    const gerais = [];
    const naFrente = (id, ponto) => (porFrente.get(id) || porFrente.set(id, []).get(id)).push(ponto);
    const naLinhaInd = (id, ponto) => (porIndicador.get(id) || porIndicador.set(id, []).get(id)).push(ponto);
    const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

    // Ações: na linha da frente quando ela aparece; senão, um ponto geral por projeto.
    const foraPorProjeto = new Map();
    const fora = (l, tipo) => {
      const p = foraPorProjeto.get(`${tipo}${l.projeto_id}`) || { tipo, projeto: l.projeto, n: 0, dias: 0 };
      p.n += l.n; p.dias = Math.max(p.dias, l.max_dias || 0);
      foraPorProjeto.set(`${tipo}${l.projeto_id}`, p);
    };
    for (const l of d.acoes.atrasadas_por) {
      if (frentesIds.has(l.iniciativa_id)) {
        naFrente(l.iniciativa_id, { cor: 'vermelho', ir: 'projetos',
          texto: `${plural(l.n, 'ação atrasada', 'ações atrasadas')} · ${plural(l.max_dias, 'dia', 'dias')}` });
      } else if (tudo) fora(l, 'atraso');
    }
    for (const l of d.acoes.sem_dono) {
      if (frentesIds.has(l.iniciativa_id)) {
        naFrente(l.iniciativa_id, { cor: 'ambar', ir: 'projetos', texto: plural(l.n, 'ação sem responsável', 'ações sem responsável') });
      } else if (tudo) fora(l, 'dono');
    }
    for (const p of foraPorProjeto.values()) {
      gerais.push(p.tipo === 'atraso'
        ? { cor: 'vermelho', titulo: p.projeto, ir: 'projetos',
          texto: `${plural(p.n, 'ação atrasada', 'ações atrasadas')} · maior atraso ${plural(p.dias, 'dia', 'dias')} (frente fora das escolhas deste horizonte)` }
        : { cor: 'ambar', titulo: p.projeto, ir: 'projetos',
          texto: `${plural(p.n, 'ação sem responsável', 'ações sem responsável')} (frente fora das escolhas deste horizonte)` });
    }

    // Indicadores: o ponto vai para a linha deles.
    for (const i of this.indicadoresDe(escolhas)) {
      const l = i.leitura;
      if (l.situacao === 'abaixo') {
        const t = l.tolera === null ? '' : ` (${SecaoMetas.fmt(i.tolerancia, 2)}%)`;
        naLinhaInd(i.id, { cor: l.tolera ? 'ambar' : 'vermelho', ir: 'metas',
          texto: l.tolera === null ? 'Abaixo da meta' : `${l.tolera ? 'Dentro' : 'Fora'} da tolerância${t}` });
      }
      else if (l.situacao === 'sem_real') naLinhaInd(i.id, { cor: 'ambar', ir: 'metas', texto: `Sem realizado em ${d.ano_execucao}` });
      else if (l.faltaMes) naLinhaInd(i.id, { cor: 'ambar', ir: 'metas', texto: `Sem realizado de ${this.MESES[l.faltaMes - 1]}/${d.ano_execucao}` });
      // Fase 2, item 3: a confiança declarada no ano em execução — em risco (vermelho) ou atenção (âmbar).
      const c = i.confianca;
      if (c && c.ano === Number(d.ano_execucao) && c.nivel !== 'NO_RITMO') {
        naLinhaInd(i.id, { cor: c.nivel === 'EM_RISCO' ? 'vermelho' : 'ambar', ir: 'metas',
          texto: `Confiança: ${c.nivel === 'EM_RISCO' ? 'em risco' : 'atenção'} (${this.MESES[c.mes - 1]})` });
      }
      // A confiança é obrigatória (cliente, 2026-12-23): falta a do último mês com realizado.
      const falta = SecaoMetas.confiancaPendente(i, d.ano_execucao);
      if (falta) naLinhaInd(i.id, { cor: 'ambar', ir: 'metas', texto: `Confiança pendente (${this.MESES[falta - 1]})` });
      // Fase 2, item 2: indicador fora da meta que nenhum projeto diz mover. O que já está na meta não pede projeto.
      if (l.situacao !== 'na_meta' && !this.movidoPor(i.id).length) {
        naLinhaInd(i.id, { cor: 'ambar', ir: 'projetos', texto: 'Nenhum projeto o move' });
      }
    }

    if (tudo) {
      for (const v of d.investimentos_sem_realizado) {
        gerais.push({ cor: 'ambar', titulo: v.descricao, ir: 'investimentos',
          texto: `Investimento aprovado sem valor realizado${v.projeto ? ` · ${v.projeto}` : ''} · ${v.ano}` });
      }
    }
    // Cobertura: um ponto por eixo (por escolha, quando a árvore está numa só); um só acima de três eixos.
    let grupos = this.filtro.tipo === 'escolha'
      ? escolhas.map((e) => ({ nome: `${e.raia.nome} · ${e.driver}`, lista: [e] }))
      : this.raias.filter((r) => tudo || r.chave === this.filtro.chave).map((r) => ({ nome: r.nome, lista: r.escolhas }));
    grupos = grupos.map((g) => ({ ...g, semInd: g.lista.filter((e) => !e.inds.length).length,
      semFr: g.lista.filter((e) => !e.frs.length).length })).filter((g) => g.semInd || g.semFr);
    if (grupos.length > 3) {
      const n = grupos.reduce((s, g) => s + g.lista.length, 0);
      const si = grupos.reduce((s, g) => s + g.semInd, 0);
      const sf = grupos.reduce((s, g) => s + g.semFr, 0);
      gerais.push({ cor: 'cinza', titulo: `Cobertura em ${grupos.length} eixos`, ir: si ? 'metas' : 'projetos',
        texto: `${si} de ${n} escolhas sem indicador · ${sf} de ${n} sem frente (${grupos.map((g) => g.nome).join(', ')})` });
    } else {
      for (const g of grupos) {
        const n = g.lista.length;
        const partes = [];
        if (g.semInd) partes.push(n === 1 ? 'sem indicador' : `${g.semInd} de ${n} escolhas sem indicador`);
        if (g.semFr) partes.push(n === 1 ? 'sem frente' : `${g.semFr} de ${n} sem frente`);
        gerais.push({ cor: 'cinza', titulo: g.nome, ir: g.semInd ? 'metas' : 'projetos',
          texto: n === 1 ? `Escolha ${partes.join(' e ')}` : partes.join(' · ') });
      }
    }
    if (tudo) {
      // Indicador do plano que não mede escolha nenhuma some desta tela (e da Matriz de Execução).
      const soltos = d.indicadores.filter((i) => !(i.cascatas || []).length);
      if (soltos.length) {
        gerais.push({ cor: 'cinza', titulo: soltos.length === 1 ? soltos[0].nome : `${soltos.length} indicadores do plano`, ir: 'metas',
          texto: `${soltos.length === 1 ? 'Não mede' : 'Não medem'} nenhuma escolha da cascata${soltos.length > 1 ? ` (${soltos.map((i) => i.nome).join(', ')})` : ''}` });
      }
      const m = new Map();
      for (const f of d.frentes_sem_escolha) m.set(f.projeto_id, { projeto: f.projeto, n: (m.get(f.projeto_id)?.n || 0) + 1 });
      for (const p of m.values()) {
        gerais.push({ cor: 'cinza', titulo: p.projeto, ir: 'projetos',
          texto: `${p.n} ${p.n === 1 ? 'frente de projeto estratégico não executa' : 'frentes de projeto estratégico não executam'} nenhuma escolha da cascata` });
      }
    }
    // Fase 2, item 4: projeto Bloqueado (vermelho) ou Aguardando aprovação (âmbar) — na linha de cada frente dele
    // que aparece, com o motivo embaixo; projeto marcado sem frente na tela vira ponto geral (plano inteiro).
    const comFrente = new Set();
    for (const e of escolhas) {
      for (const f of e.frs) {
        const m = this.impedimentoDe(f.projeto_id);
        if (!m) continue;
        comFrente.add(f.projeto_id);
        naFrente(f.id, { ...this.pontoImpedimento(m), ir: 'projetos' });
      }
    }
    if (tudo) {
      for (const m of d.impedimentos || []) {
        if (comFrente.has(m.projeto_id) || m.projeto_status === 'CANCELADO') continue;
        const p = this.pontoImpedimento(m);
        gerais.push({ cor: p.cor, titulo: m.projeto, ir: 'projetos', texto: `${p.texto}: ${m.motivo}` });
      }
    }
    // Fase 2, item 2: frente cujo PROJETO não diz que indicador pretende mover (com as sugestões em aberto).
    for (const e of escolhas) {
      for (const f of e.frs) {
        if (this.moveDoProjeto(f.projeto_id).length) continue;
        const n = this.sugestoesDoProjeto(f.projeto_id).length;
        naFrente(f.id, { cor: 'ambar', ir: 'projetos',
          texto: `Projeto sem indicador ligado${n ? ` · ${plural(n, 'sugestão', 'sugestões')}` : ''}` });
      }
    }
    const ordem = { vermelho: 0, ambar: 1, cinza: 2 };
    gerais.sort((a, b) => ordem[a.cor] - ordem[b.cor]);
    for (const l of [...porIndicador.values(), ...porFrente.values()]) l.sort((a, b) => ordem[a.cor] - ordem[b.cor]);
    const nasLinhas = [...porIndicador.values(), ...porFrente.values()].reduce((s, l) => s + l.length, 0);
    return { porIndicador, porFrente, gerais, nasLinhas };
  },

  TELA: { projetos: 'Plano de ação', metas: 'Metas', investimentos: 'Investimentos', cascata: 'Cascata' },

  // ── Impedimento do projeto (Fase 2 item 4): marca à parte do status, com motivo e data ──────────────
  IMPEDIMENTO: { BLOQUEADO: ['⛔', 'Bloqueado', 'imp-bloq'], AGUARDANDO: ['⏳', 'Aguardando aprovação', 'imp-aguard'] },

  impedimentoDe(projetoId) { return (this.dados.impedimentos || []).find((m) => m.projeto_id === projetoId) || null; },

  pontoImpedimento(m) {
    const dias = m.dias === 0 ? 'desde hoje' : `há ${m.dias} ${m.dias === 1 ? 'dia' : 'dias'}`;
    return m.tipo === 'BLOQUEADO'
      ? { cor: 'vermelho', texto: `Projeto bloqueado ${dias}`, detalhe: m.motivo }
      : { cor: 'ambar', texto: `Aguardando aprovação ${dias}`, detalhe: m.motivo };
  },

  seloImpedimento(projetoId) {
    const m = this.impedimentoDe(projetoId);
    if (!m) return '';
    const [ic, nome, cl] = this.IMPEDIMENTO[m.tipo] || ['', m.tipo, ''];
    return `<span class="imp-selo ${cl}" data-acp-impedimento="${m.tipo}" title="${this.esc(m.motivo)}">${ic} ${nome}</span>`;
  },

  /** A célula "Pauta de atenção" de uma linha: o ponto (ou os pontos) e o link para onde se resolve. */
  celulaPauta(pontos, semPonto = '', extra = '') {
    if (!pontos.length) return `<div class="acp-atencao acp-atencao-ok">${semPonto}${extra}</div>`;
    return `<div class="acp-atencao">${pontos.map((p) => `<div class="acp-ponto-linha acp-${p.cor}" data-acp-ponto="${p.cor}">
      <i aria-hidden="true"></i><span>${this.esc(p.texto)}</span></div>${p.detalhe
        ? `<div class="acp-ponto-det" data-acp-ponto-detalhe>${this.esc(p.detalhe)}</div>` : ''}`).join('')}${extra}
      <button type="button" class="acp-link" data-ir="${pontos[0].ir}">Abrir em ${this.TELA[pontos[0].ir]} ↗</button></div>`;
  },

  // ── Tratamento do desvio (tema 14b, 2026-12-27): a janela mora em desvio.js ─────────────────────────

  desvioDe(indId) { return (this.dados.desvios || []).find((x) => x.indicador_id === indId) || null; },

  /** Pede tratamento quem está abaixo da meta — com tolerância na ficha, só quem está fora dela. É convite. */
  pedeTratamento(l) { return l.situacao === 'abaixo' && l.tolera !== true; },

  blocoDesvio(i) {
    const d = this.desvioDe(i.id);
    const a = d && d.aberto;
    const n = d ? d.encerrados : 0;
    const abrir = a
      ? `<button type="button" class="dv-chip" data-acp-desvio="${i.id}">Desvio em tratamento · etapa ${a.etapa} de ${a.etapas}${a.giro > 1 ? ` · ${a.giro}º giro` : ''}</button>`
      : this.pedeTratamento(i.leitura) && App.podeEditar()
        ? `<button type="button" class="dv-tratar d-print-none" data-acp-desvio="${i.id}">⚙ Tratar o desvio</button>` : '';
    const antes = n && !a ? `<button type="button" class="acp-link d-print-none" data-acp-desvio="${i.id}" data-acp-desvio-historico>${
      n === 1 ? '1 tratamento anterior' : `${n} tratamentos anteriores`}</button>` : '';
    return abrir || antes ? `<div class="dv-celula">${abrir}${antes}</div>` : '';
  },

  /** Relê os dados sem recolher os eixos nem perder o lugar: quem fechou a janela volta para onde estava. */
  async recarregarNoLugar() {
    const { recolhidos } = this;
    const topo = window.scrollY;
    await this.carregar();
    this.recolhidos = recolhidos;
    this.pintar();
    // As mudanças da própria janela não são novidade: sem rearmar, a batida seguinte do Vivo releria a tela e
    // recolheria os eixos.
    Vivo.armar(this.secaoId, App.planosDaSecao(this));
    window.scrollTo(0, topo);
  },

  // ── Pintura ─────────────────────────────────────────────────────────────

  barra(pct, alerta = false) {
    if (pct === null) return '<span class="acp-sem">sem frente</span>';
    return `<span class="acp-barra"><span class="faixa-progresso${alerta ? ' alerta' : ''}"><span style="width:${pct}%"></span></span>
      <span class="valor-progresso">${pct}%</span></span>`;
  },

  selo(classe, texto) { return `<span class="acp-selo ${classe}"><i></i>${this.esc(texto)}</span>`; },

  pintar() {
    const el = document.getElementById(this.secaoId);
    const d = this.dados;
    const janela = this.janela();
    const plano = App.rotuloContexto() || 'Plano';
    const horizontes = d.horizontes.map((h) => `<button type="button" class="${h.id === d.horizonte_id ? 'on' : ''}"
      data-acp-horizonte="${h.id}" aria-pressed="${h.id === d.horizonte_id}">${this.esc(h.nome)}${h.id === d.horizonte_id ? ` · ${h.ano_inicio}–${h.ano_fim}` : ''}</button>`).join('');

    this.pontos = this.pauta();
    el.innerHTML = `<div class="acp" data-acp-plano="${d.plano.id}" data-acp-horizonte-atual="${d.horizonte_id}">
      <div class="acp-topo">
        <div><h1>Acompanhamento do plano — ${this.esc(plano)}</h1>
          <div class="text-muted small">Ciclo ${this.esc(d.ciclo.nome)} · ano em execução ${d.ano_execucao}</div></div>
        <div class="acp-controles">
          <span class="acp-dados" title="${this.esc(janela.longa)}"><i></i>Meta × real: ${this.esc(janela.curta)}</span>
          <span class="acp-seg" role="group" aria-label="Horizonte"><span>Horizonte</span>${horizontes}</span>
          <button type="button" class="btn btn-sm btn-outline-secondary d-print-none" data-acp-imprimir>🖨 Imprimir</button>
        </div>
      </div>
      <div class="acp-cartoes">${this.cartoes()}</div>
      ${this.raias.length ? `<div class="acp-grade">
        <div class="acp-centro">${this.pintarGerais()}${this.barraEixos()}${this.centro()}</div>
      </div>` : `<div class="alert alert-info mt-3">Nenhuma escolha da cascata preenchida neste horizonte. As escolhas
        se preenchem em <a href="#cascata" data-ir="cascata">Cascata de Escolhas</a>.</div>
        ${this.pintarGerais()}`}
    </div>`;
    this.ligar(el);
  },

  cartoes() {
    const d = this.dados;
    const escolhas = this.escolhasDoRecorte();
    const inds = this.indicadoresDe(escolhas);
    const { na, total, tolera } = this.contagemMeta(inds);
    const semReal = inds.filter((i) => i.leitura.situacao === 'sem_real').length;
    const comInd = escolhas.filter((e) => e.inds.length).length;
    const comFr = escolhas.filter((e) => e.frs.length).length;
    const p = d.projetos;
    const partesP = [[p.EM_ANDAMENTO, 'em andamento'], [p.ATRASADO, p.ATRASADO === 1 ? 'atrasado' : 'atrasados'],
      [p.NAO_INICIADO, p.NAO_INICIADO === 1 ? 'não iniciado' : 'não iniciados'], [p.CONCLUIDO, p.CONCLUIDO === 1 ? 'concluído' : 'concluídos']]
      .filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(' · ');
    // Fase 2, item 4: a marca à parte, contada à parte (um projeto atrasado e bloqueado entra nas duas contas).
    const partesImp = [[p.BLOQUEADO, `⛔ ${p.BLOQUEADO === 1 ? 'bloqueado' : 'bloqueados'}`],
      [p.AGUARDANDO, '⏳ aguardando aprovação']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(' · ');
    const a = d.acoes;
    return `
      <div class="acp-cartao" data-acp-cartao="indicadores"><div class="r">Indicadores na meta</div>
        <div class="n">${total ? `${na} de ${total}` : '—'}</div>
        <div class="p">${total ? `${tolera ? `${tolera} dentro da tolerância · ` : ''}${semReal ? `${semReal} sem realizado · ` : ''}${this.esc(this.janela().curta)}` : 'nenhum indicador mede as escolhas deste recorte'}</div></div>
      <div class="acp-cartao" data-acp-cartao="cobertura"><div class="r">Cobertura das escolhas</div>
        <div class="n">${comInd} de ${escolhas.length}</div><div class="p">com indicador · ${comFr} de ${escolhas.length} com frente de trabalho</div></div>
      <div class="acp-cartao" data-acp-cartao="projetos"><div class="r">Projetos no plano</div>
        <div class="n">${p.total}</div><div class="p">${partesP || 'nenhum projeto'}</div>
        ${partesImp ? `<div class="p acp-cartao-imp" data-acp-cartao-impedimento>${partesImp}</div>` : ''}</div>
      <div class="acp-cartao${a.atrasadas ? ' alerta' : ''}" data-acp-cartao="acoes"><div class="r">Ações atrasadas no plano</div>
        <div class="n">${a.atrasadas} <small>de ${a.vivas}</small></div>
        <div class="p">${a.atrasadas ? `maior atraso: ${a.maior_atraso} ${a.maior_atraso === 1 ? 'dia' : 'dias'}` : 'nenhuma ação atrasada'}</div></div>`;
  },

  /** Eixos recolhidos. Toda abertura da tela (e troca de negócio ou de horizonte) recolhe todos — cliente,
   *  2026-12-22: "sempre que trocar de negócio ou abrir deve recolher todos os expanders". Dentro da tela o estado
   *  vale até a próxima abertura; não fica guardado no navegador. */
  recolhidos: new Set(),

  /** Acima dos eixos: expandir/recolher todos e, com filtro numa escolha, a volta ao plano completo. */
  barraEixos() {
    const volta = this.filtro.tipo !== 'plano'
      ? `<button type="button" class="acp-link" data-acp-filtro="plano">← Plano completo</button>` : '<span></span>';
    return `<div class="acp-barra-eixos d-print-none">${volta}<span>
      <button type="button" class="acp-link" data-acp-todos="abrir">Expandir todos</button> ·
      <button type="button" class="acp-link" data-acp-todos="fechar">Recolher todos</button></span></div>`;
  },

  centro() {
    const escolhas = this.escolhasDoRecorte();
    const porRaia = new Map();
    for (const e of escolhas) (porRaia.get(e.raia.chave) || porRaia.set(e.raia.chave, []).get(e.raia.chave)).push(e);
    // No plano inteiro, eixo sem NENHUMA escolha ligada vai para uma caixa só no
    // fim: um bloco vazio por eixo empurrava os que têm conteúdo para baixo.
    // Com o filtro num eixo ou numa escolha, ele aparece como bloco, porque foi
    // pedido.
    const listas = [...porRaia.values()];
    const vazio = (lista) => !lista.some((e) => e.inds.length || e.frs.length);
    const mostrar = this.filtro.tipo === 'plano' ? listas.filter((l) => !vazio(l)) : listas;
    const semNada = this.filtro.tipo === 'plano' ? listas.filter(vazio) : [];
    // Com perspectiva em algum eixo, o plano inteiro sai agrupado pelo BSC; sem nenhuma, a tela é a de antes.
    const bsc = this.filtro.tipo === 'plano' && this.dados.eixos.some((x) => x.perspectiva);
    const caixa = semNada.length ? `<section class="acp-bloco acp-sem-nada" data-acp-sem-nada>
        <div class="acp-bloco-cab"><h3>${semNada.length === 1 ? 'Eixo' : 'Eixos'} sem indicador nem frente ligados</h3>
          <span class="text-muted small">${semNada.reduce((s, l) => s + l.length, 0)} escolhas</span></div>
        <div class="acp-vazias">${semNada.map((l) => `<button type="button" class="acp-link" data-acp-filtro="raia"
          data-acp-chave="${l[0].raia.chave}">${this.esc(l[0].raia.nome)} (${l.length})</button>`).join(' · ')}</div>
      </section>` : '';
    if (bsc) return this.porPerspectiva(listas, vazio, (lista) => this.blocoEixo(lista));
    return mostrar.map((lista) => this.blocoEixo(lista)).join('') + caixa;
  },

  /**
   * O BSC (cliente, 2026-12-27): uma faixa por perspectiva, com os eixos dela dentro. A SÍNTESE não é de eixo nenhum e
   * vem antes, fora das faixas. Perspectiva vazia aparece assim mesmo: a lacuna é a informação. Eixo que ninguém ligou
   * vai para "Sem perspectiva", no fim.
   */
  porPerspectiva(listas, vazio, bloco) {
    const link = (l) => `<button type="button" class="acp-link" data-acp-filtro="raia" data-acp-chave="${l[0].raia.chave}">${
      l[0].raia.eixoId ? `${this.esc(l[0].raia.nome)} (${l.length} ${l.length === 1 ? 'escolha' : 'escolhas'})` : `${l.length} ${l.length === 1 ? 'escolha' : 'escolhas'}`}</button>`;
    const sintese = listas.filter((l) => !l[0].raia.eixoId).map((l) => (vazio(l)
      ? `<div class="acp-persp-vazia" data-acp-sem-nada><b>Síntese do plano</b> (vale para todas as perspectivas) · sem indicador nem frente ligados: ${link(l)}</div>`
      : bloco(l))).join('');
    const faixa = (chave, nome) => {
      const dela = listas.filter((l) => l[0].raia.eixoId && (l[0].raia.perspectiva || '') === chave);
      if (!chave && !dela.length) return '';
      const inds = this.indicadoresDe(dela.flat());
      const c = this.contagemMeta(inds);
      const tratando = inds.filter((i) => this.desvioDe(i.id)?.aberto).length;
      const vazios = dela.filter(vazio);
      const temEixo = this.dados.eixos.some((x) => (x.perspectiva || '') === chave);
      return `<section class="acp-persp" data-acp-perspectiva="${chave || 'SEM'}">
        <div class="acp-persp-cab"><h2>${nome}</h2><span>${c.total
          ? `<b>${c.na} de ${c.total}</b> na meta${c.tolera ? ` · ${c.tolera} dentro da tolerância` : ''}${tratando ? ` · ${tratando} em tratamento` : ''}` : 'sem indicador'}</span></div>
        ${dela.filter((l) => !vazio(l)).map(bloco).join('')}
        ${vazios.length ? `<div class="acp-persp-vazia" data-acp-sem-nada>Sem indicador nem frente ligados: ${vazios.map(link).join(' · ')}</div>` : ''}
        ${dela.length ? '' : `<div class="acp-persp-vazia">${temEixo ? 'Nenhuma escolha da cascata preenchida neste horizonte.'
          : 'Nenhum eixo nesta perspectiva: a ligação se faz em Cadastros › Eixos.'}</div>`}
      </section>`;
    };
    return sintese + this.PERSPECTIVAS.map(([k, n]) => faixa(k, n)).join('') + faixa('', 'Sem perspectiva');
  },

  /** O bloco de um eixo: título que recolhe, as escolhas com conteúdo e a lista das vazias. */
  blocoEixo(lista) {
    const raia = lista[0].raia;
    const cheias = lista.filter((e) => e.inds.length || e.frs.length);
    const vazias = lista.filter((e) => !e.inds.length && !e.frs.length);
    const c = this.contagemMeta(this.indicadoresDe(lista));
    const fechado = this.recolhidos.has(raia.chave);
    const cor = !c.total ? 'acp-cinza' : c.na === c.total ? 'acp-verde' : c.na ? 'acp-ambar' : 'acp-vermelho';
    return `<section class="acp-bloco${fechado ? ' acp-fechado' : ''}" data-acp-raia="${raia.chave}">
      <button type="button" class="acp-bloco-cab" data-acp-expandir="${raia.chave}" aria-expanded="${!fechado}">
        <span class="acp-cab-esq"><span class="acp-chev" aria-hidden="true">${fechado ? '▸' : '▾'}</span><h3>${this.esc(raia.nome)}</h3>
          <span class="acp-meta-eixo ${cor}" data-acp-meta-eixo title="Indicadores na meta / indicadores (${this.esc(this.janela().curta)})">
            ${c.total ? `${c.na}/${c.total}` : '—'} <small>indicadores na meta</small></span></span>
        <span class="text-muted small">${cheias.length} de ${lista.length} ${lista.length === 1 ? 'escolha' : 'escolhas'} com indicador ou frente</span></button>
      <div class="acp-bloco-corpo">
      ${cheias.map((e) => this.escolha(e)).join('')}
      ${vazias.length ? `<div class="acp-vazias"><strong>${vazias.length === 1 ? 'Sem indicador e sem frente' : `${vazias.length} escolhas sem indicador e sem frente`}:</strong>
        ${vazias.map((e) => `<button type="button" class="acp-link" data-acp-filtro="escolha" data-acp-id="${e.id}"
          title="${this.esc(e.escolha)}">${this.esc(e.driver)}</button>`).join(' · ')}</div>` : ''}
      </div>
    </section>`;
  },

  /** A linha da ficha no cartão do indicador: quem responde e de onde vem o número (tipo e fórmula na dica). */
  linhaFicha(i) {
    const gestores = this.dados.gestores || [];
    const quem = i.responsavel ? `Responsável: <b>${this.esc(i.responsavel)}</b>`
      : gestores.length ? `Responsável: <b>${this.esc(gestores.join(', '))}</b> (${gestores.length === 1 ? 'gestor' : 'gestores'} do negócio)`
        : '<i>Sem responsável</i>';
    const dica = [i.tipo_medida && `Indicador de ${i.tipo_medida === 'ESFORCO' ? 'esforço' : 'resultado'}.`,
      i.formula && `Fórmula: ${i.formula}`].filter(Boolean).join(' ');
    return `<div class="mt acp-ficha" data-acp-ficha${dica ? ` title="${this.esc(dica)}"` : ''}>${quem}${
      i.fonte ? ` · fonte: ${this.esc(i.fonte)}` : ''}</div>`;
  },

  escolha(e) {
    const c = this.contagemMeta(e.inds);
    const media = this.mediaFrentes(e.frs);
    const alerta = e.frs.some((f) => f.projeto_status === 'ATRASADO');
    const fmt = (v) => SecaoMetas.fmt(v, 3);
    const janela = this.janela().curta;
    const SIT = { na_meta: ['acp-verde', 'Na meta'], abaixo: ['acp-vermelho', 'Abaixo da meta'],
      sem_real: ['acp-cinza', 'Sem realizado'], sem_meta: ['acp-cinza', 'Sem meta'] };
    const inds = e.inds.length ? e.inds.map((i) => {
      const l = i.leitura;
      const [cl, rot] = l.tolera ? ['acp-ambar', 'Dentro da tolerância'] : SIT[l.situacao];
      // Cartão em três colunas (cliente, 2026-12-23: "no computador divida em três colunas para melhor separar os
      // tópicos"): 1 quem é o indicador e os projetos que o movem | 2 os números e o progresso | 3 a pauta.
      return `<div class="acp-linha acp-ind" data-acp-indicador="${i.id}">
        <div class="acp-col acp-ident"><div class="nm">${this.esc(i.nome)}${i.metrica_ancora ? ' <span class="acp-ancora">âncora</span>' : ''}${this.seloConfianca(i)}</div>
          <div class="mt">${this.esc(i.unidade || '')}${i.sentido === 'MENOR_MELHOR' ? ' · menor é melhor' : ''} · ${this.esc(janela)}</div>
          ${this.linhaFicha(i)}
          ${i.confianca && i.confianca.comentario ? `<div class="acp-conf-com" data-acp-conf-comentario>“${this.esc(i.confianca.comentario)}”</div>` : ''}
          <div class="acp-col-pe">${this.chipsVinculo('ind', i.id)}</div></div>
        <div class="acp-col acp-medida">
          <div class="acp-nums">
            <div class="acp-num"><span class="rt">Real</span><b>${fmt(l.vr)}</b></div>
            <div class="acp-num"><span class="rt">Meta</span><b>${fmt(l.vm)}</b></div>
            <div class="acp-num acp-pct ${cl}" title="${this.esc(l.atingimento.dica)}"><span class="rt">Atingido</span><b>${l.atingimento.principal}</b>${l.atingimento.doAno ? `<small class="pct-do-ano">${l.atingimento.doAno}</small>` : ''}</div>
          </div>
          <div class="acp-col-pe">${this.linhaProgresso(i, fmt)}</div></div>
        ${this.celulaPauta(this.pontos.porIndicador.get(i.id) || [],
          l.situacao === 'na_meta' ? this.selo(cl, rot) : '—', this.blocoDesvio(i))}</div>`;
    }).join('') : '<div class="acp-nada">Nenhum indicador mede esta escolha.</div>';
    const frs = e.frs.length ? e.frs.map((f) => {
      const [cl, rot] = this.STATUS_PROJETO[f.projeto_status] || ['acp-cinza', f.projeto_status];
      return `<div class="acp-linha acp-fr" data-acp-frente="${f.id}">
        <div class="acp-col acp-ident"><div class="nm">${this.esc(f.projeto)} › ${this.esc(f.titulo)}</div>
          <div class="mt">${f.responsavel ? `${this.esc(f.responsavel)} · ` : ''}${f.acoes} ${f.acoes === 1 ? 'ação' : 'ações'}</div>
          <div class="acp-col-pe">${this.chipsVinculo('fr', f.projeto_id)}</div></div>
        <div class="acp-col acp-medida"><div class="acp-exec">${this.barra(f.progresso, f.projeto_status === 'ATRASADO')}${this.selo(cl, rot)}${this.seloImpedimento(f.projeto_id)}</div></div>
        ${this.celulaPauta(this.pontos.porFrente.get(f.id) || [], '—')}</div>`;
    }).join('') : '<div class="acp-nada">Nenhuma frente executa esta escolha.</div>';
    return `<article class="acp-escolha" data-acp-escolha="${e.id}">
      <div class="acp-esc-cab">
        <div class="acp-esc-txt"><span class="acp-rot">${this.esc(e.driver)} · escolha da cascata</span><div class="tx">${Modal.topicos(e.escolha)}</div>
          ${String(e.renuncia || '').trim() ? `<div class="acp-renuncia" data-acp-renuncia><span class="acp-rot-ren">Renúncia</span><div class="tx-ren">${Modal.topicos(e.renuncia)}</div></div>` : ''}</div>
        <div class="acp-duas">
          <div><div class="lb">Indicadores na meta</div><div class="vl">${c.total ? `${c.na} de ${c.total}` : '—'}</div></div>
          ${this.leituraProgresso(e.inds)}
          <div><div class="lb">Execução das frentes</div>${this.barra(media, alerta)}</div>
        </div>
      </div>
      <div class="acp-grupo" data-acp-grupo="ind"><div class="acp-sub acp-sub-ind"><span><i class="acp-sub-ic" aria-hidden="true">◎</i>Indicadores que medem esta escolha <b class="acp-sub-n">${e.inds.length}</b></span>${e.inds.length ? '<span>Números e progresso</span><span>Pauta de atenção</span>' : ''}</div>${inds}</div>
      <div class="acp-grupo" data-acp-grupo="fr"><div class="acp-sub acp-sub-fr"><span><i class="acp-sub-ic" aria-hidden="true">⚑</i>Frentes que executam esta escolha <b class="acp-sub-n">${e.frs.length}</b></span>${e.frs.length ? '<span>Execução</span><span>Pauta de atenção</span>' : ''}</div>${frs}</div>
    </article>`;
  },

  /** Os pontos gerais (os que não têm linha na tela), numa faixa no topo do centro. */
  pintarGerais() {
    const { gerais, nasLinhas } = this.pontos;
    const resumo = `${nasLinhas ? `${nasLinhas} ${nasLinhas === 1 ? 'ponto está' : 'pontos estão'} nas linhas abaixo, na coluna "Pauta de atenção"` : 'Nenhum ponto nas linhas abaixo'}`
      + ` · ${gerais.length ? `${gerais.length} ${gerais.length === 1 ? 'ponto geral' : 'pontos gerais'}` : 'nenhum ponto geral'}`;
    return `<section class="acp-gerais" data-acp-gerais>
      <div class="acp-gerais-cab"><h3>Pauta de atenção</h3><span class="text-muted small">${resumo} · gerada a cada abertura</span></div>
      ${gerais.length ? `<div class="acp-gerais-lista">${gerais.map((p) => `<div class="acp-ponto acp-${p.cor}" data-acp-ponto="${p.cor}">
        <i aria-hidden="true"></i><div><div class="a">${this.esc(p.titulo)}</div><div class="b">${this.esc(p.texto)}</div>
        <button type="button" class="acp-link" data-ir="${p.ir}">Abrir em ${this.TELA[p.ir]} ↗</button></div></div>`).join('')}</div>` : ''}
    </section>`;
  },

  ligar(el) {
    el.querySelectorAll('[data-acp-horizonte]').forEach((b) => b.addEventListener('click', () => {
      this.horizonteId = Number(b.dataset.acpHorizonte);
      this.filtro = { tipo: 'plano' };
      this.carregar().catch((e) => alert(e.message));
    }));
    el.querySelectorAll('[data-acp-expandir]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.acpExpandir;
      if (this.recolhidos.has(k)) this.recolhidos.delete(k); else this.recolhidos.add(k);
      const sec = b.closest('.acp-bloco');
      const fechado = this.recolhidos.has(k);
      sec.classList.toggle('acp-fechado', fechado);
      b.setAttribute('aria-expanded', String(!fechado));
      b.querySelector('.acp-chev').textContent = fechado ? '▸' : '▾';
    }));
    el.querySelectorAll('[data-acp-todos]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.acpTodos === 'fechar') this.raias.forEach((r) => this.recolhidos.add(r.chave));
      else this.recolhidos.clear();
      this.pintar();
    }));
    el.querySelectorAll('[data-acp-filtro]').forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.acpFiltro;
      this.filtro = t === 'plano' ? { tipo: 'plano' }
        : t === 'raia' ? { tipo: 'raia', chave: b.dataset.acpChave }
          : { tipo: 'escolha', id: Number(b.dataset.acpId) };
      // Quem clicou num eixo ou numa escolha quer ver o conteúdo: o eixo dela abre.
      const raia = this.filtro.tipo === 'raia' ? this.filtro.chave
        : this.filtro.tipo === 'escolha' ? this.raias.find((r) => r.escolhas.some((e) => e.id === this.filtro.id))?.chave : null;
      if (raia) this.recolhidos.delete(raia);
      this.pintar();
    }));
    el.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', (ev) => {
      ev.preventDefault();
      App.mostrarSecao(b.dataset.ir);
    }));
    el.querySelectorAll('[data-acp-desvio]').forEach((b) => b.addEventListener('click', () => {
      const ind = this.dados.indicadores.find((i) => i.id === Number(b.dataset.acpDesvio));
      Desvio.abrir({ plan: this.plan, ind, ano: Number(this.dados.ano_execucao), gestores: this.dados.gestores || [],
        criar: !this.desvioDe(ind.id)?.aberto && b.dataset.acpDesvioHistorico === undefined,
        aoMudar: () => this.recarregarNoLugar() }).catch((e) => alert(e.message));
    }));
    el.querySelector('[data-acp-imprimir]')?.addEventListener('click', () => window.print());
  },
};
