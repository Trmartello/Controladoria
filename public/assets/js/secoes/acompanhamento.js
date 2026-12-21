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
    this.pintar();
  },

  // ── Leitura dos dados ────────────────────────────────────────────────────

  /**
   * Meta × real de um indicador no ano em execução, pela regra da tela de Metas.
   * `metaReal` lê `this.anoExecucao` para decidir o mês de corte; ele é posto num
   * objeto que herda de SecaoMetas, e não no próprio SecaoMetas, para não mexer
   * no estado da tela de Metas (que tem o dela).
   */
  lerIndicador(ind) {
    const ano = Number(this.dados.ano_execucao);
    const regra = Object.assign(Object.create(SecaoMetas), { anoExecucao: ano });
    const { real, meta, atingiu, corte } = regra.metaReal(ind, ano);
    const vr = real?.valor ?? null;
    const vm = meta?.valor ?? null;
    // O mesmo critério de `SecaoMetas.atingimento`: realizado ÷ meta, e sem
    // percentual quando a meta é zero ou há sinal negativo (a divisão inverteria
    // o sentido). A cor continua dizendo a verdade, pelo `atingiu`.
    let pct = null;
    if (vr !== null && vm !== null && vm !== 0 && vm > 0 && vr >= 0) pct = vr / vm;
    let situacao = 'sem_meta';
    if (vm !== null && vr === null) situacao = 'sem_real';
    else if (atingiu === true) situacao = 'na_meta';
    else if (atingiu === false) situacao = 'abaixo';
    // Faltou o último mês FECHADO (o anterior ao corte) num indicador mês a mês.
    let faltaMes = null;
    if (corte && corte > 1 && real && real.meses) {
      const meses = Object.keys(real.meses).map(Number);
      if (meses.length && Math.max(...meses) < corte - 1) faltaMes = corte - 1;
    }
    return { vr, vm, pct, situacao, corte, faltaMes };
  },

  /** Índices num passe: escolhas por raia, indicadores e frentes por escolha. */
  preparar() {
    const d = this.dados;
    const nomeDriver = Object.fromEntries(d.drivers.map((x) => [x.id, x.nome]));
    this.raias = [{ chave: 'S', nome: 'Síntese', eixoId: null },
      ...d.eixos.map((x) => ({ chave: String(x.id), nome: x.nome, eixoId: x.id }))];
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
    return { na: inds.filter((i) => i.leitura.situacao === 'na_meta').length, total: inds.length };
  },

  mediaFrentes(frs) {
    if (!frs.length) return null;
    return Math.round(frs.reduce((s, f) => s + f.progresso, 0) / frs.length);
  },

  janela() {
    const ano = this.dados.ano_execucao;
    const corte = this.dados.indicadores.map((i) => i.leitura.corte).find((c) => c) ?? null;
    if (!corte) return { curta: `ano ${ano}`, longa: `Metas de ${ano} inteiro — o ano em execução ainda não tem mês de corte` };
    const ate = corte === 1 ? 'jan' : `jan–${this.MESES[corte - 1]}`;
    return { curta: `${ate}/${ano}`, longa: `Meta × real de ${ate}/${ano} (mês de corte da tela de Metas)` };
  },

  // ── Pauta de atenção ────────────────────────────────────────────────────

  /**
   * Os pontos que pedem conversa, nas sete regras aprovadas. Com a árvore no
   * plano inteiro entram também os do plano todo (ações, investimentos, frentes
   * sem escolha); com um eixo ou uma escolha, só o que é dela.
   */
  pauta() {
    const d = this.dados;
    const escolhas = this.escolhasDoRecorte();
    const tudo = this.filtro.tipo === 'plano';
    const frentesIds = new Set(escolhas.flatMap((e) => e.frs.map((f) => f.id)));
    const daqui = (linha) => tudo || frentesIds.has(linha.iniciativa_id);
    const pontos = [];
    const porProjeto = (linhas) => {
      const m = new Map();
      for (const l of linhas.filter(daqui)) {
        const p = m.get(l.projeto_id) || { projeto: l.projeto, n: 0, dias: 0 };
        p.n += l.n; p.dias = Math.max(p.dias, l.max_dias || 0);
        m.set(l.projeto_id, p);
      }
      return [...m.values()];
    };
    for (const p of porProjeto(d.acoes.atrasadas_por)) {
      pontos.push({ cor: 'vermelho', titulo: p.projeto, ir: 'projetos',
        texto: `${p.n} ${p.n === 1 ? 'ação atrasada' : 'ações atrasadas'} · maior atraso ${p.dias} ${p.dias === 1 ? 'dia' : 'dias'}` });
    }
    const inds = this.indicadoresDe(escolhas);
    const fmt = (v) => SecaoMetas.fmt(v, 3);
    for (const i of inds.filter((x) => x.leitura.situacao === 'abaixo')) {
      pontos.push({ cor: 'vermelho', titulo: i.nome, ir: 'metas',
        texto: `Abaixo da meta: ${fmt(i.leitura.vr)} contra ${fmt(i.leitura.vm)}${i.sentido === 'MENOR_MELHOR' ? ' (menor é melhor)' : ''}` });
    }
    for (const p of porProjeto(d.acoes.sem_dono.map((l) => ({ ...l, max_dias: 0 })))) {
      pontos.push({ cor: 'ambar', titulo: p.projeto, ir: 'projetos',
        texto: `${p.n} ${p.n === 1 ? 'ação sem responsável' : 'ações sem responsável'} (nenhum usuário ligado)` });
    }
    for (const i of inds) {
      if (i.leitura.situacao === 'sem_real') {
        pontos.push({ cor: 'ambar', titulo: i.nome, ir: 'metas', texto: `Sem realizado em ${d.ano_execucao}` });
      } else if (i.leitura.faltaMes) {
        pontos.push({ cor: 'ambar', titulo: i.nome, ir: 'metas',
          texto: `Sem realizado de ${this.MESES[i.leitura.faltaMes - 1]}/${d.ano_execucao}` });
      }
    }
    if (tudo) {
      for (const v of d.investimentos_sem_realizado) {
        pontos.push({ cor: 'ambar', titulo: v.descricao, ir: 'investimentos',
          texto: `Investimento aprovado sem valor realizado${v.projeto ? ` · ${v.projeto}` : ''} · ${v.ano}` });
      }
    }
    // Cobertura: um ponto por eixo (por escolha, quando a árvore está numa só) —
    // um por escolha encheria a pauta com dezenas de linhas iguais.
    const grupos = this.filtro.tipo === 'escolha'
      ? escolhas.map((e) => ({ nome: `${e.raia.nome} · ${e.driver}`, lista: [e] }))
      : this.raias.filter((r) => tudo || r.chave === this.filtro.chave).map((r) => ({ nome: r.nome, lista: r.escolhas }));
    const lacunas = grupos.map((g) => ({ ...g, semInd: g.lista.filter((e) => !e.inds.length).length,
      semFr: g.lista.filter((e) => !e.frs.length).length })).filter((g) => g.semInd || g.semFr);
    // Com lacuna em mais de três eixos, um ponto só: sete linhas cinzentas iguais
    // empurrariam os pontos vermelhos para fora da primeira tela.
    if (lacunas.length > 3) {
      const n = lacunas.reduce((s, g) => s + g.lista.length, 0);
      const si = lacunas.reduce((s, g) => s + g.semInd, 0);
      const sf = lacunas.reduce((s, g) => s + g.semFr, 0);
      pontos.push({ cor: 'cinza', titulo: `Cobertura em ${lacunas.length} eixos`, ir: si ? 'metas' : 'projetos',
        texto: `${si} de ${n} escolhas sem indicador · ${sf} de ${n} sem frente (${lacunas.map((g) => g.nome).join(', ')})` });
      grupos.length = 0;
    }
    for (const g of grupos) {
      const semInd = g.lista.filter((e) => !e.inds.length).length;
      const semFr = g.lista.filter((e) => !e.frs.length).length;
      if (!semInd && !semFr) continue;
      const n = g.lista.length;
      const partes = [];
      if (semInd) partes.push(n === 1 ? 'sem indicador' : `${semInd} de ${n} escolhas sem indicador`);
      if (semFr) partes.push(n === 1 ? 'sem frente' : `${semFr} de ${n} sem frente`);
      pontos.push({ cor: 'cinza', titulo: g.nome, ir: semInd ? 'metas' : 'projetos',
        texto: n === 1 ? `Escolha ${partes.join(' e ')}` : partes.join(' · ') });
    }
    if (tudo) {
      // Indicador do plano que não mede escolha nenhuma: some desta tela (e da
      // Matriz de Execução) sem dizer por quê — por isso vira ponto da pauta.
      const soltos = d.indicadores.filter((i) => !(i.cascatas || []).length);
      if (soltos.length) {
        pontos.push({ cor: 'cinza', titulo: soltos.length === 1 ? soltos[0].nome : `${soltos.length} indicadores do plano`, ir: 'metas',
          texto: `${soltos.length === 1 ? 'Não mede' : 'Não medem'} nenhuma escolha da cascata${soltos.length > 1 ? ` (${soltos.map((i) => i.nome).join(', ')})` : ''}` });
      }
      const m = new Map();
      for (const f of d.frentes_sem_escolha) m.set(f.projeto_id, { projeto: f.projeto, n: (m.get(f.projeto_id)?.n || 0) + 1 });
      for (const p of m.values()) {
        pontos.push({ cor: 'cinza', titulo: p.projeto, ir: 'projetos',
          texto: `${p.n} ${p.n === 1 ? 'frente de projeto estratégico não executa' : 'frentes de projeto estratégico não executam'} nenhuma escolha da cascata` });
      }
    }
    return pontos;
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

    el.innerHTML = `<div class="acp" data-acp-plano="${d.plano.id}" data-acp-horizonte-atual="${d.horizonte_id}">
      <div class="acp-topo">
        <div><h2 class="h4 mb-0">Acompanhamento do plano</h2>
          <div class="text-muted small">${this.esc(plano)} · Ciclo ${this.esc(d.ciclo.nome)} · ano em execução ${d.ano_execucao}</div></div>
        <div class="acp-controles">
          <span class="acp-dados" title="${this.esc(janela.longa)}"><i></i>Meta × real: ${this.esc(janela.curta)}</span>
          <span class="acp-seg" role="group" aria-label="Horizonte"><span>Horizonte</span>${horizontes}</span>
          <button type="button" class="btn btn-sm btn-outline-secondary d-print-none" data-acp-imprimir>🖨 Imprimir</button>
        </div>
      </div>
      <div class="acp-cartoes">${this.cartoes()}</div>
      ${this.raias.length ? `<div class="acp-grade">
        <nav class="acp-arvore" aria-label="Filtrar por eixo ou escolha">${this.arvore()}</nav>
        <div class="acp-centro">${this.centro()}</div>
        <aside class="acp-pauta">${this.pintarPauta()}</aside>
      </div>` : `<div class="alert alert-info mt-3">Nenhuma escolha da cascata preenchida neste horizonte. As escolhas
        se preenchem em <a href="#cascata" data-ir="cascata">Cascata de Escolhas</a>.</div>
        <aside class="acp-pauta mt-3">${this.pintarPauta()}</aside>`}
    </div>`;
    this.ligar(el);
  },

  cartoes() {
    const d = this.dados;
    const escolhas = this.escolhasDoRecorte();
    const inds = this.indicadoresDe(escolhas);
    const { na, total } = this.contagemMeta(inds);
    const semReal = inds.filter((i) => i.leitura.situacao === 'sem_real').length;
    const comInd = escolhas.filter((e) => e.inds.length).length;
    const comFr = escolhas.filter((e) => e.frs.length).length;
    const p = d.projetos;
    const partesP = [[p.EM_ANDAMENTO, 'em andamento'], [p.ATRASADO, p.ATRASADO === 1 ? 'atrasado' : 'atrasados'],
      [p.NAO_INICIADO, p.NAO_INICIADO === 1 ? 'não iniciado' : 'não iniciados'], [p.CONCLUIDO, p.CONCLUIDO === 1 ? 'concluído' : 'concluídos']]
      .filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(' · ');
    const a = d.acoes;
    return `
      <div class="acp-cartao" data-acp-cartao="indicadores"><div class="r">Indicadores na meta</div>
        <div class="n">${total ? `${na} de ${total}` : '—'}</div>
        <div class="p">${total ? `${semReal ? `${semReal} sem realizado · ` : ''}${this.esc(this.janela().curta)}` : 'nenhum indicador mede as escolhas deste recorte'}</div></div>
      <div class="acp-cartao" data-acp-cartao="cobertura"><div class="r">Cobertura das escolhas</div>
        <div class="n">${comInd} de ${escolhas.length}</div><div class="p">com indicador · ${comFr} de ${escolhas.length} com frente de trabalho</div></div>
      <div class="acp-cartao" data-acp-cartao="projetos"><div class="r">Projetos no plano</div>
        <div class="n">${p.total}</div><div class="p">${partesP || 'nenhum projeto'}</div></div>
      <div class="acp-cartao${a.atrasadas ? ' alerta' : ''}" data-acp-cartao="acoes"><div class="r">Ações atrasadas no plano</div>
        <div class="n">${a.atrasadas} <small>de ${a.vivas}</small></div>
        <div class="p">${a.atrasadas ? `maior atraso: ${a.maior_atraso} ${a.maior_atraso === 1 ? 'dia' : 'dias'}` : 'nenhuma ação atrasada'}</div></div>`;
  },

  arvore() {
    const f = this.filtro;
    const item = (rotulo, attrs, ativo, n, classe = '') => `<button type="button" class="acp-no ${classe}${ativo ? ' on' : ''}" ${attrs}
      aria-current="${ativo}"><span>${this.esc(rotulo)}</span><span class="acp-n">${n}</span></button>`;
    const fracao = (inds) => { const c = this.contagemMeta(inds); return c.total ? `${c.na}/${c.total}` : '—'; };
    const todas = this.raias.flatMap((r) => r.escolhas);
    let html = `<div class="acp-arv-t">${this.esc(this.dados.horizontes.find((h) => h.id === this.dados.horizonte_id)?.nome || '')}</div>
      <div class="acp-arv-s">Clique num eixo ou numa escolha para filtrar a tela e a pauta</div>`;
    html += item('Plano completo', 'data-acp-filtro="plano"', f.tipo === 'plano', fracao(this.indicadoresDe(todas)));
    for (const r of this.raias) {
      const aberto = f.tipo !== 'plano' && (f.chave === r.chave || r.escolhas.some((e) => e.id === f.id));
      html += item(`${aberto ? '▾' : '▸'} ${r.nome}`, `data-acp-filtro="raia" data-acp-chave="${r.chave}"`,
        f.tipo === 'raia' && f.chave === r.chave, fracao(this.indicadoresDe(r.escolhas)));
      if (aberto) {
        for (const e of r.escolhas) {
          html += item(e.driver, `data-acp-filtro="escolha" data-acp-id="${e.id}"`, f.tipo === 'escolha' && f.id === e.id,
            fracao(e.inds), 'n2');
        }
      }
    }
    return `${html}<div class="acp-arv-rod">Números = indicadores na meta / indicadores (${this.esc(this.janela().curta)})</div>`;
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
    const caixa = semNada.length ? `<section class="acp-bloco acp-sem-nada" data-acp-sem-nada>
        <div class="acp-bloco-cab"><h3>${semNada.length === 1 ? 'Eixo' : 'Eixos'} sem indicador nem frente ligados</h3>
          <span class="text-muted small">${semNada.reduce((s, l) => s + l.length, 0)} escolhas</span></div>
        <div class="acp-vazias">${semNada.map((l) => `<button type="button" class="acp-link" data-acp-filtro="raia"
          data-acp-chave="${l[0].raia.chave}">${this.esc(l[0].raia.nome)} (${l.length})</button>`).join(' · ')}</div>
      </section>` : '';
    return mostrar.map((lista) => {
      const raia = lista[0].raia;
      const cheias = lista.filter((e) => e.inds.length || e.frs.length);
      const vazias = lista.filter((e) => !e.inds.length && !e.frs.length);
      return `<section class="acp-bloco" data-acp-raia="${raia.chave}">
        <div class="acp-bloco-cab"><h3>${this.esc(raia.nome)}</h3>
          <span class="text-muted small">${cheias.length} de ${lista.length} ${lista.length === 1 ? 'escolha' : 'escolhas'} com indicador ou frente</span></div>
        ${cheias.map((e) => this.escolha(e)).join('')}
        ${vazias.length ? `<div class="acp-vazias"><strong>${vazias.length === 1 ? 'Sem indicador e sem frente' : `${vazias.length} escolhas sem indicador e sem frente`}:</strong>
          ${vazias.map((e) => `<button type="button" class="acp-link" data-acp-filtro="escolha" data-acp-id="${e.id}"
            title="${this.esc(e.escolha)}">${this.esc(e.driver)}</button>`).join(' · ')}</div>` : ''}
      </section>`;
    }).join('') + caixa;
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
      const [cl, rot] = SIT[l.situacao];
      const pct = l.pct === null ? '—' : `${(l.pct * 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;
      return `<div class="acp-linha acp-ind" data-acp-indicador="${i.id}">
        <div><div class="nm">${this.esc(i.nome)}${i.metrica_ancora ? ' <span class="acp-ancora">âncora</span>' : ''}</div>
          <div class="mt">${this.esc(i.unidade || '')}${i.sentido === 'MENOR_MELHOR' ? ' · menor é melhor' : ''}</div></div>
        <div class="acp-mr">real <b>${fmt(l.vr)}</b> · meta ${fmt(l.vm)}<div class="mt">${this.esc(janela)}</div></div>
        <div class="acp-pct ${cl}">${pct}</div><div class="text-end">${this.selo(cl, rot)}</div></div>`;
    }).join('') : '<div class="acp-nada">Nenhum indicador mede esta escolha.</div>';
    const frs = e.frs.length ? e.frs.map((f) => {
      const [cl, rot] = this.STATUS_PROJETO[f.projeto_status] || ['acp-cinza', f.projeto_status];
      return `<div class="acp-linha acp-fr" data-acp-frente="${f.id}">
        <div><div class="nm">${this.esc(f.projeto)} › ${this.esc(f.titulo)}</div>
          <div class="mt">${f.responsavel ? `${this.esc(f.responsavel)} · ` : ''}${f.acoes} ${f.acoes === 1 ? 'ação' : 'ações'}</div></div>
        ${this.barra(f.progresso, f.projeto_status === 'ATRASADO')}<div class="text-end">${this.selo(cl, rot)}</div></div>`;
    }).join('') : '<div class="acp-nada">Nenhuma frente executa esta escolha.</div>';
    return `<article class="acp-escolha" data-acp-escolha="${e.id}">
      <div class="acp-esc-cab">
        <div><span class="acp-rot">${this.esc(e.driver)} · escolha da cascata</span><div class="tx">${this.esc(e.escolha)}</div></div>
        <div class="acp-duas">
          <div><div class="lb">Indicadores na meta</div><div class="vl">${c.total ? `${c.na} de ${c.total}` : '—'}</div></div>
          <div><div class="lb">Execução das frentes</div>${this.barra(media, alerta)}</div>
        </div>
      </div>
      <div class="acp-sub">Indicadores que medem esta escolha</div>${inds}
      <div class="acp-sub">Frentes que executam esta escolha</div>${frs}
    </article>`;
  },

  pintarPauta() {
    const pontos = this.pauta();
    const ordem = { vermelho: 0, ambar: 1, cinza: 2 };
    pontos.sort((a, b) => ordem[a.cor] - ordem[b.cor]);
    const TELA = { projetos: 'Plano de ação', metas: 'Metas', investimentos: 'Investimentos', cascata: 'Cascata' };
    return `<h3>Pauta de atenção</h3>
      <div class="acp-pauta-s">${pontos.length ? `${pontos.length} ${pontos.length === 1 ? 'ponto' : 'pontos'} neste recorte · gerada a cada abertura` : 'Nada pede atenção neste recorte.'}</div>
      ${pontos.map((p) => `<div class="acp-ponto acp-${p.cor}" data-acp-ponto="${p.cor}">
        <i aria-hidden="true"></i><div><div class="a">${this.esc(p.titulo)}</div><div class="b">${this.esc(p.texto)}</div>
        <button type="button" class="acp-link" data-ir="${p.ir}">Abrir em ${TELA[p.ir]} ↗</button></div></div>`).join('')}`;
  },

  ligar(el) {
    el.querySelectorAll('[data-acp-horizonte]').forEach((b) => b.addEventListener('click', () => {
      this.horizonteId = Number(b.dataset.acpHorizonte);
      this.filtro = { tipo: 'plano' };
      this.carregar().catch((e) => alert(e.message));
    }));
    el.querySelectorAll('[data-acp-filtro]').forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.acpFiltro;
      this.filtro = t === 'plano' ? { tipo: 'plano' }
        : t === 'raia' ? { tipo: 'raia', chave: b.dataset.acpChave }
          : { tipo: 'escolha', id: Number(b.dataset.acpId) };
      this.pintar();
    }));
    el.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', (ev) => {
      ev.preventDefault();
      App.mostrarSecao(b.dataset.ir);
    }));
    el.querySelector('[data-acp-imprimir]')?.addEventListener('click', () => window.print());
  },
};
