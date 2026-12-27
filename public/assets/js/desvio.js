// Tratamento do desvio (tema 14b — cliente, 2026-12-27; prévia aprovada em
// docs/propostas/2026-12-bsc-ficha-e-desvio/): a janela do PDCA de um indicador fora
// da meta, aberta pelo Acompanhamento do plano.
//
// Cada mudança grava na hora e o servidor devolve o tratamento inteiro, com a etapa
// recalculada. As ações são as do Plano de ação (mesmo formulário, mesmos avisos):
// aqui fica só o vínculo com a causa que elas bloqueiam.

const Desvio = {
  M6: { METODO: 'Método', MAQUINA: 'Máquina', MAO_DE_OBRA: 'Mão de obra', MATERIAL: 'Material',
    MEIO_AMBIENTE: 'Meio ambiente', MEDIDA: 'Medida' },

  /** { plan, ind, ano, gestores, aoMudar } do tratamento aberto na janela, ou null. */
  ctx: null,
  dados: null,

  esc(s) { return Modal.esc(s ?? ''); },

  /** Texto livre com as quebras de linha de quem escreveu. */
  texto(s) { return this.esc(s).replace(/\n/g, '<br>'); },

  num(v) {
    if (v === null || v === undefined) return '—';
    const u = String(this.ctx.ind.unidade || '').trim();
    return `${SecaoMetas.fmt(v, 3)}${u === '%' ? '%' : ''}`;
  },

  data(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—'; },

  /** O retrato do indicador agora: os MESMOS números do cartão (meses com realizado contra a meta deles). */
  retrato() {
    const l = this.ctx.ind.leitura;
    return { real: l.progReal, meta: l.progMeta, ate: l.progAte || null };
  },

  async abrir({ criar = false, ...ctx }) {
    this.ctx = { ...ctx, mudou: false, foco: document.activeElement };
    const url = `/api/indicadores/${ctx.ind.id}/desvio`;
    if (criar) {
      this.dados = await App.api(url, { planejamento_id: ctx.plan.id, ano: ctx.ano, ...this.retrato() });
      this.ctx.mudou = true;
    } else {
      this.dados = await App.api(`${url}?planejamento_id=${ctx.plan.id}`);
    }
    this.montar();
    this.pintar();
  },

  // ── A janela ────────────────────────────────────────────────────────────

  montar() {
    document.getElementById('janela-desvio')?.remove();
    const fundo = document.createElement('div');
    fundo.id = 'janela-desvio';
    fundo.className = 'dv-fundo d-print-none';
    fundo.innerHTML = '<div class="dv" role="dialog" aria-modal="true" aria-labelledby="dv-titulo" tabindex="-1"></div>';
    document.body.appendChild(fundo);
    this.tecla = (ev) => {
      // Esc com um formulário ou uma foto por cima é de quem está por cima.
      if (ev.key === 'Escape' && !document.querySelector('.modal.show, .visor-anexo')) this.fechar();
    };
    document.addEventListener('keydown', this.tecla);
    fundo.querySelector('.dv').focus();
  },

  /** O campo em foco grava ao perder o foco: sair dele ANTES de fechar é o que não deixa o texto para trás. */
  async fechar() {
    document.activeElement?.blur?.();
    await this.gravando;
    if (this.falhou) { this.falhou = false; return; }
    document.getElementById('janela-desvio')?.remove();
    document.removeEventListener('keydown', this.tecla);
    const { mudou, aoMudar, foco } = this.ctx;
    if (mudou) await aoMudar();
    else foco?.focus?.();
  },

  aviso(m, erro = false) {
    const e = document.querySelector('#janela-desvio [data-dv-aviso]');
    if (!e) return;
    e.textContent = m;
    e.classList.toggle('erro', erro);
    if (erro) e.scrollIntoView({ block: 'nearest' });
  },

  /**
   * Grava uma mudança, uma de cada vez: a resposta traz o tratamento inteiro, e duas respostas fora de ordem
   * pintariam a mais velha por cima. `silencio` = texto digitado: guarda sem repintar, para não tirar o cursor do
   * campo seguinte (a etapa do topo e os selos são atualizados à parte).
   */
  gravar(corpo, silencio = false) {
    const id = this.dados.aberto.id;
    this.gravando = (this.gravando || Promise.resolve()).then(async () => {
      try {
        this.dados = await App.api(`/api/desvios/${id}`, { planejamento_id: this.ctx.plan.id, ...corpo });
        this.ctx.mudou = true;
        this.falhou = false;
        if (silencio) this.pintarEtapas(); else this.pintar();
        this.aviso('✓ Gravado');
        return true;
      } catch (e) {
        this.falhou = true;
        this.aviso(e.message, true);
        return false;
      }
    });
    return this.gravando;
  },

  // ── Pintura ─────────────────────────────────────────────────────────────

  pintar() {
    const alvo = document.querySelector('#janela-desvio .dv');
    if (!alvo) return;
    const topo = alvo.scrollTop;
    // Quem já está digitando noutro campo quando a resposta chega não perde o texto nem o cursor.
    const f = alvo.contains(document.activeElement) && document.activeElement.matches('[data-dv-texto], #dv-perda')
      ? document.activeElement : null;
    const digitando = f && { sel: f.id ? `#${f.id}` : `[data-dv-texto="${f.dataset.dvTexto}"]`, v: f.value, i: f.selectionStart, n: f.selectionEnd };
    const { ind, gestores } = this.ctx;
    const t = this.dados.aberto;
    const r = this.retrato();
    const tol = Number(ind.tolerancia) || 0;
    const lim = tol && r.meta !== null ? r.meta + (ind.sentido === 'MENOR_MELHOR' ? 1 : -1) * Math.abs(r.meta) * tol / 100 : null;
    const lacuna = r.real === null || r.meta === null ? null : r.real - r.meta;
    const pp = String(ind.unidade || '').trim() === '%' ? ' p.p.' : '';
    const quem = ind.responsavel || (gestores || []).join(', ') || 'Sem responsável';
    const numero = (rot, v, cl = '') => `<div><span>${rot}</span><b class="${cl}">${v}</b></div>`;
    alvo.innerHTML = `
      <div class="dv-top"><div><h2 id="dv-titulo">Tratamento do desvio — ${this.esc(ind.nome)}</h2>
        ${t ? `<div class="dv-m">Aberto em ${this.data(t.aberto_em)}${t.aberto_por ? ` por ${this.esc(t.aberto_por)}` : ''} · ${t.giros.length}º giro</div>` : ''}</div>
        <div class="dv-top-dir"><span class="dv-aviso" data-dv-aviso role="status"></span>
        <button type="button" class="btn-close" data-dv-fechar aria-label="Fechar"></button></div></div>
      <div class="dv-num">
        ${numero(`Real${r.ate ? ` até ${r.ate}` : ''}`, this.num(r.real))}${numero(`Meta${r.ate ? ` até ${r.ate}` : ''}`, this.num(r.meta))}
        ${numero('Lacuna', lacuna === null ? '—' : `${lacuna > 0 ? '+' : ''}${SecaoMetas.fmt(lacuna, 3)}${pp}`,
    lacuna !== null && ind.leitura.situacao === 'abaixo' ? 'dv-ruim' : '')}
        ${numero('Tolerância', tol ? `${SecaoMetas.fmt(tol, 2)}%${lim === null ? '' : ` (até ${this.num(Math.round(lim * 1000) / 1000)})`}` : 'sem tolerância')}
        ${numero('Responsável', this.esc(quem))}</div>
      ${t ? this.tratamento(t, App.podeEditar()) : '<div class="dv-vazio">Nenhum tratamento aberto para este indicador.</div>'}
      ${this.dados.anteriores.length ? `<div class="dv-anteriores" data-dv-anteriores><h3>Tratamentos anteriores</h3>${
    this.dados.anteriores.map((a) => this.anterior(a)).join('')}</div>` : ''}`;
    alvo.scrollTop = topo;
    this.ligar(alvo);
    if (t) this.pintarAnexos(alvo, t);
    const campo = digitando && alvo.querySelector(digitando.sel);
    if (campo) {
      campo.value = digitando.v;
      campo.focus({ preventScroll: true });
      campo.setSelectionRange(digitando.i, digitando.n);
    }
  },

  /** As etapas do caminho: número, título, selo e se já chegou a vez dela. */
  etapasDe(t) {
    const g = t.giros[t.giros.length - 1];
    const validas = g.causas.filter((c) => c.valida === 1);
    const acoes = validas.flatMap((c) => c.acoes).filter((a) => a.status !== 'CANCELADO');
    const unicas = [...new Map(acoes.map((a) => [a.id, a])).values()];
    const feitas = unicas.filter((a) => a.status === 'CONCLUIDO').length;
    const tem = (s) => !!String(s || '').trim();
    const abertas = g.causas.filter((c) => c.valida === null).length;
    const selo = (ok, feito, falta) => (ok ? ['ok', feito] : ['no', falta]);
    const causa = validas.length ? ['ok', `${validas.length} ${validas.length === 1 ? 'causa válida' : 'causas válidas'}`]
      : ['no', abertas ? `${abertas} a julgar` : 'A preencher'];
    const semAcao = validas.filter((c) => !c.acoes.some((a) => a.status !== 'CANCELADO')).length;
    const acao = !unicas.length ? ['no', 'Nenhuma ação']
      : [feitas === unicas.length && !semAcao ? 'ok' : 'at', `${feitas} de ${unicas.length} ${unicas.length === 1 ? 'ação concluída' : 'ações concluídas'}${
        semAcao ? ` · ${semAcao} causa${semAcao > 1 ? 's' : ''} sem ação` : ''}`];
    return { problema: ['ok', 'Preenchida'], observacao: selo(tem(g.observacao), 'Preenchida', 'A preencher'), causa, acao,
      verificacao: g.efetivo === 1 ? ['ok', 'Bloqueio efetivo'] : ['no', !unicas.length ? 'Aguardando as ações' : feitas < unicas.length ? 'Ações em andamento' : 'A verificar'],
      padrao: selo(tem(t.padronizacao), 'Preenchida', 'A preencher'), conclusao: selo(tem(t.conclusao), 'Preenchida', 'A preencher'),
      emAberto: unicas.length - feitas };
  },

  /** Só o que muda quando um texto é gravado: a faixa do PDCA, os selos e o que já está ao alcance. */
  pintarEtapas() {
    const t = this.dados.aberto;
    const alvo = document.querySelector('#janela-desvio .dv');
    if (!t || !alvo) return;
    const s = this.etapasDe(t);
    alvo.querySelectorAll('[data-dv-selo]').forEach((e) => {
      const [cl, rot] = s[e.dataset.dvSelo];
      e.className = `dv-s ${cl}`;
      e.textContent = rot;
    });
    alvo.querySelector('[data-dv-fases]').outerHTML = this.fases(t);
  },

  fases(t) {
    const f = t.tipo === 'MELHORIA'
      ? [['P · Planejar', 1, 4, 4], ['D · Executar', 5, 5, 1], ['C · Verificar', 6, 6, 1], ['A · Agir', 7, 8, 2]]
      : [['1 · Problema', 1, 1, 1], ['2 · Causa', 2, 2, 1], ['3 · Correção', 3, 3, 1], ['4 · Padrão', 4, 4, 1]];
    return `<div class="dv-pdca" data-dv-fases data-dv-etapa="${t.etapa}">${f.map(([nome, de, ate, peso]) => {
      const cl = t.etapa > ate ? 'p' : t.etapa >= de ? 'd' : 'x';
      return `<div class="dv-f ${cl}" style="flex:${peso}">${nome}${cl === 'd' && t.tipo === 'MELHORIA' ? ` <small>etapa ${t.etapa} de 8</small>` : ''}</div>`;
    }).join('')}</div>`;
  },

  bloco(numeros, titulo, selo, chave, corpo) {
    return `<section class="dv-et" data-dv-bloco="${chave}"><header><h3>${numeros.map((n, i) => `<span class="dv-n">${n}</span>${titulo[i]}`).join(' ')}</h3>
      <span class="dv-s ${selo[0]}" data-dv-selo="${chave}">${selo[1]}</span></header><div class="dv-corpo">${corpo}</div></section>`;
  },

  /** Campo de texto que grava ao sair dele. Sem permissão (ou com a etapa fechada), vira leitura. */
  campo(nome, valor, { edita, dica, rotulo, linhas = 2, curto = false }) {
    if (!edita) return `<div class="dv-lido" data-dv-lido="${nome}">${valor ? this.texto(valor) : '<span class="dv-m">não preenchido</span>'}</div>`;
    const comum = `data-dv-texto="${nome}" class="form-control" aria-label="${this.esc(rotulo)}" placeholder="${this.esc(dica)}"`;
    return curto ? `<input type="text" maxlength="255" ${comum} value="${this.esc(valor)}">`
      : `<textarea rows="${linhas}" maxlength="5000" ${comum}>${this.esc(valor)}</textarea>`;
  },

  tratamento(t, edita) {
    const g = t.giros[t.giros.length - 1];
    const s = this.etapasDe(t);
    const melhoria = t.tipo === 'MELHORIA';
    const analise = edita && g.efetivo === null;   // verificada, a análise fica como a verificação a julgou
    const n = melhoria ? { causa: 3, acao: [4, 5], padrao: 7 } : { causa: 2, acao: [3], padrao: 4 };
    const tipo = (v, nome, texto) => `<label class="${t.tipo === v ? 'on' : ''}"><input type="radio" name="dv-tipo" value="${v}"${
      t.tipo === v ? ' checked' : ''}${analise ? '' : ' disabled'}><span><b>${nome}</b><small>${texto}</small></span></label>`;
    const a = g.antes;
    const problema = `<div>${this.esc(this.ctx.ind.nome)} em ${this.num(a.real)}${a.ate ? ` até ${this.esc(a.ate)}` : ''}, contra a meta de ${this.num(a.meta)}${a.ate ? ' do mesmo período' : ''}, em ${t.ano}.
        <span class="dv-m">Real e meta vêm de Metas, do dia em que este giro foi aberto.</span></div>
      <div class="dv-perda"><label for="dv-perda">Perda estimada (R$)</label> ${edita
    ? `<input type="text" inputmode="decimal" id="dv-perda" class="form-control form-control-sm campo-moeda" placeholder="opcional" value="${t.perda === null ? '' : this.esc(Modal.moedaBr(t.perda))}">`
    : `<b>${t.perda === null ? 'não informada' : `R$ ${SecaoMetas.fmt(t.perda, 2)}`}</b>`} <span class="dv-s at">estimativa</span></div>`;
    const observacao = `${this.campo('observacao', g.observacao, { edita: analise, rotulo: 'Observação', linhas: 3,
      dica: 'Desde quando, em que unidade, produto, cliente ou equipe o desvio se concentra. Separe os números antes de procurar a causa.' })}
      <div class="dv-anexos"><div data-dv-anexos="${g.id}"></div>${edita ? '<button type="button" class="acp-link" data-dv-anexar>📎 Anexar arquivo</button>' : ''}</div>`;
    const padrao = `${this.campo('padronizacao', t.padronizacao, { edita, rotulo: 'O que muda na rotina',
      dica: 'O novo padrão ou procedimento, a faixa aceitável e como a equipe será treinada.' })}
      <div class="dv-linha"><label>Quem cumpre o padrão</label>${this.campo('padrao_quem', t.padrao_quem, { edita, curto: true, rotulo: 'Quem cumpre o padrão', dica: 'Equipe ou função' })}</div>`;
    return `<div class="dv-tri" role="radiogroup" aria-label="Tipo de tratamento">
        ${tipo('ANOMALIA', 'Anomalia', 'O padrão funcionava e não foi cumprido. Tratamento curto: causa, correção e padrão.')}
        ${tipo('MELHORIA', 'Melhoria', 'O jeito atual de trabalhar não entrega a meta. PDCA completo, 8 etapas.')}</div>
      ${this.fases(t)}
      ${t.giros.length > 1 ? `<div class="dv-giros">${t.giros.slice(0, -1).map((x) => this.giroPassado(x)).join('')}</div>` : ''}
      ${this.bloco([1], ['Identificação do problema'], s.problema, 'problema', problema)}
      ${melhoria ? this.bloco([2], ['Observação: onde o problema se concentra'], s.observacao, 'observacao', observacao) : ''}
      ${this.bloco([n.causa], [melhoria ? 'Análise: causa raiz (espinha de peixe, 6M)' : 'Por que o padrão não foi cumprido'], s.causa, 'causa', this.causas(g, analise))}
      ${this.bloco(n.acao, melhoria ? ['Plano de ação', 'Execução'] : ['Correção'], s.acao, 'acao', this.acoes(g, analise))}
      ${melhoria ? this.bloco([6], ['Verificação: a causa foi bloqueada?'], s.verificacao, 'verificacao', this.verificacao(g, edita, s)) : ''}
      ${this.bloco([n.padrao], ['Padronização: o que muda na rotina'], s.padrao, 'padrao', padrao)}
      ${melhoria ? this.bloco([8], ['Conclusão'], s.conclusao, 'conclusao', this.campo('conclusao', t.conclusao, { edita, rotulo: 'Conclusão',
    dica: 'O resultado contra a meta, o que ficou pendente e a lição para o próximo ciclo.' })) : ''}
      ${edita ? `<div class="dv-pe"><button type="button" class="btn btn-sm btn-link text-danger" data-dv-cancelar>Cancelar o tratamento</button>
        <button type="button" class="btn btn-verde" data-dv-concluir>Concluir o tratamento</button></div>` : ''}`;
  },

  causas(g, edita) {
    const julgar = (c) => (edita ? `<span class="dv-sn" role="group" aria-label="A causa é válida?">
        <button type="button" class="${c.valida === 1 ? 's' : ''}" aria-pressed="${c.valida === 1}" data-dv-valida="1" data-causa="${c.id}">Sim</button>
        <button type="button" class="${c.valida === 0 ? 'n' : ''}" aria-pressed="${c.valida === 0}" data-dv-valida="0" data-causa="${c.id}">Não</button></span>`
      : c.valida === 1 ? '<b>Sim</b>' : c.valida === 0 ? 'Não' : 'a julgar');
    return `${g.causas.length ? `<table class="dv-tab"><thead><tr><th>6M</th><th>Causa provável</th><th>Dado que sustenta</th><th>Peso</th><th>Válida?</th>${edita ? '<th></th>' : ''}</tr></thead><tbody>
      ${g.causas.map((c) => `<tr data-dv-causa="${c.id}"><td data-rot="6M"><b>${this.M6[c.m6]}</b></td>
        <td data-rot="Causa provável">${this.texto(c.causa)}${c.causa_raiz ? `<div class="dv-raiz"><b>Causa raiz (5 porquês):</b> ${this.texto(c.causa_raiz)}</div>` : ''}</td>
        <td data-rot="Dado que sustenta">${c.dado ? this.texto(c.dado) : '<span class="dv-m">sem dado</span>'}</td>
        <td data-rot="Peso">${c.peso === null ? '—' : `${SecaoMetas.fmt(c.peso, 2)}%`}</td><td data-rot="Válida">${julgar(c)}</td>
        ${edita ? `<td class="dv-bts"><button type="button" class="btn btn-sm btn-link p-0 text-secondary" data-dv-editar-causa="${c.id}" title="Editar a causa" aria-label="Editar a causa">✎</button>
          <button type="button" class="btn btn-sm btn-link p-0 text-danger" data-dv-excluir-causa="${c.id}" title="Excluir a causa" aria-label="Excluir a causa">×</button></td>` : ''}</tr>`).join('')}
      </tbody></table>` : '<div class="dv-m">Nenhuma causa registrada. Liste as prováveis, junte o dado de cada uma e só então diga quais são válidas.</div>'}
      ${edita ? '<button type="button" class="acp-link" data-dv-nova-causa>+ Causa</button>' : ''}`;
  },

  acoes(g, edita) {
    const validas = g.causas.filter((c) => c.valida === 1);
    if (!validas.length) return '<div class="dv-m">As ações entram aqui depois que uma causa for marcada como válida.</div>';
    const linhas = validas.flatMap((c) => (c.acoes.length ? c.acoes.map((a) => ({ c, a })) : [{ c, a: null }]));
    const st = (a) => (a.status === 'CANCELADO' ? ' <span class="dv-s no">Cancelada</span>' : a.status === 'ATRASADO' ? ' <span class="dv-s er">Atrasada</span>' : '');
    return `<div class="dv-m">São ações do Plano de ação, com prazo, responsável e aviso por e-mail. Cada uma aponta para a causa que bloqueia.</div>
      <table class="dv-tab"><thead><tr><th>Ação</th><th>Causa que bloqueia</th><th>Quem</th><th>Prazo</th><th>Progresso</th>${edita ? '<th></th>' : ''}</tr></thead><tbody>
      ${linhas.map(({ c, a }) => (a ? `<tr data-dv-acao="${a.id}"><td data-rot="Ação"><a href="/?acao=${a.id}" target="_blank" rel="noopener">${this.texto(a.o_que)}</a>${st(a)}<div class="dv-m">${this.esc(a.projeto)}</div></td>
        <td data-rot="Causa que bloqueia">${this.M6[c.m6]}: ${this.texto(c.causa_raiz || c.causa)}</td><td data-rot="Quem">${this.esc(a.quem || '—')}</td>
        <td data-rot="Prazo">${this.data(a.data_fim)}${a.repete ? '<div class="dv-m">se repete</div>' : ''}</td>
        <td data-rot="Progresso"><span class="dv-bar"><i style="width:${a.progresso}%"></i></span>${a.progresso}%</td>
        ${edita ? `<td class="dv-bts"><button type="button" class="btn btn-sm btn-link p-0 text-secondary" data-dv-desligar="${a.id}" data-causa="${c.id}"
          title="Desligar (a ação continua no Plano de ação)" aria-label="Desligar a ação desta causa">×</button></td>` : ''}</tr>`
    : `<tr class="dv-sem-acao"><td colspan="${edita ? 6 : 5}"><span class="dv-s at">Sem ação</span> ${this.M6[c.m6]}: ${this.texto(c.causa_raiz || c.causa)}</td></tr>`)).join('')}
      </tbody></table>
      ${edita ? '<div><button type="button" class="acp-link" data-dv-nova-acao>+ Nova ação</button> · <button type="button" class="acp-link" data-dv-ligar-acao>Ligar ação que já existe</button></div>' : ''}`;
  },

  verificacao(g, edita, s) {
    const r = g.efetivo === null ? this.retrato() : g.depois;
    const mesmo = g.efetivo === null && r.ate === g.antes.ate && Number(r.real) === Number(g.antes.real);
    const ate = (x) => (x ? ` (${this.esc(x)})` : '');
    const tabela = `<table class="dv-tab dv-antes"><thead><tr><th></th><th>Antes${ate(g.antes.ate)}</th><th>Depois${mesmo ? '' : ate(r.ate)}</th><th>Meta</th></tr></thead>
      <tbody><tr><td><b>${this.esc(this.ctx.ind.nome)}</b></td><td data-rot="Antes">${this.num(g.antes.real)}</td>
      <td data-rot="Depois" data-dv-depois>${mesmo ? '<span class="dv-m">vem do próximo realizado</span>' : `<b>${this.num(r.real)}</b>`}</td><td data-rot="Meta">${this.num(r.meta)}</td></tr></tbody></table>`;
    if (g.efetivo === 1) {
      return `${tabela}<div><b>Bloqueio efetivo</b> em ${this.data(g.verificado_em)}${g.verificado_por ? ` por ${this.esc(g.verificado_por)}` : ''}.${g.nota ? `<br>${this.texto(g.nota)}` : ''}</div>
        ${edita ? '<button type="button" class="acp-link" data-dv-desfazer>Desfazer a verificação</button>' : ''}`;
    }
    const pode = edita && s.acao[1] !== 'Nenhuma ação';
    return `${tabela}${edita ? `<div class="dv-dec"><button type="button" data-dv-verificar="1"${pode ? '' : ' disabled'}><b>Sim, bloqueio efetivo</b> → etapa 7</button>
      <button type="button" data-dv-verificar="0"${pode ? '' : ' disabled'}><b>Não</b> → volta à etapa 2 e abre o ${g.numero + 1}º giro, com o histórico guardado</button></div>` : ''}`;
  },

  /** Um giro encerrado com "a causa não foi bloqueada": só leitura, recolhido. */
  giroPassado(g) {
    return `<details class="dv-giro" data-dv-giro="${g.numero}"><summary>${g.numero}º giro: ${g.efetivo === 1 ? 'causa bloqueada' : g.efetivo === 0 ? 'a causa não foi bloqueada' : 'sem verificação'}${
      g.verificado_em ? ` · ${this.data(g.verificado_em)}` : ''} · ${this.num(g.antes.real)}${g.efetivo === null ? '' : ` → ${this.num(g.depois.real)}`}</summary>
      <div class="dv-corpo">${g.observacao ? `<div><b>Observação:</b> ${this.texto(g.observacao)}</div>` : ''}
      <div data-dv-anexos="${g.id}"></div>
      ${g.causas.length ? this.causas(g, false) : ''}${g.causas.some((c) => c.valida === 1) ? this.acoes(g, false) : ''}
      ${g.nota ? `<div><b>Verificação:</b> ${this.texto(g.nota)}</div>` : ''}</div></details>`;
  },

  anterior(t) {
    return `<details class="dv-anterior" data-dv-anterior="${t.id}"><summary><b>${t.situacao === 'CONCLUIDO' ? 'Concluído' : 'Cancelado'}</b> em ${this.data(t.encerrado_em)}${
      t.encerrado_por ? ` por ${this.esc(t.encerrado_por)}` : ''} · ${t.tipo === 'MELHORIA' ? 'melhoria' : 'anomalia'} de ${t.ano}, aberta em ${this.data(t.aberto_em)}</summary>
      <div class="dv-corpo">${t.giros.map((g) => this.giroPassado(g)).join('')}
      ${t.padronizacao ? `<div><b>Padrão:</b> ${this.texto(t.padronizacao)}${t.padrao_quem ? ` (${this.esc(t.padrao_quem)})` : ''}</div>` : ''}
      ${t.conclusao ? `<div><b>${t.situacao === 'CONCLUIDO' ? 'Conclusão' : 'Motivo'}:</b> ${this.texto(t.conclusao)}</div>` : ''}</div></details>`;
  },

  /** Os anexos da observação: o do giro em curso já aberto; o dos anteriores, só quando a pessoa expande. */
  pintarAnexos(alvo, t) {
    const g = t.giros[t.giros.length - 1];
    const lista = (el, somenteLeitura) => Comentarios.render(el, { planId: this.ctx.plan.id, refTipo: 'DESVIO',
      refId: Number(el.dataset.dvAnexos), compacto: true, somenteLeitura, rotulos: { vazio: '' } }).catch(() => {});
    const atual = alvo.querySelector(`.dv-anexos [data-dv-anexos="${g.id}"]`);
    if (atual) lista(atual, !App.podeEditar());
  },

  // ── Gestos ──────────────────────────────────────────────────────────────

  ligar(alvo) {
    const todos = (sel, ev, f) => alvo.querySelectorAll(sel).forEach((e) => e.addEventListener(ev, () => f(e)));
    const t = this.dados.aberto;
    todos('[data-dv-fechar]', 'click', () => this.fechar());
    alvo.querySelectorAll('.dv-anterior details, .dv-giro').forEach((d) => d.addEventListener('toggle', () => {
      const el = d.querySelector('[data-dv-anexos]');
      if (!d.open || !el || el.dataset.lido) return;
      el.dataset.lido = '1';
      Comentarios.render(el, { planId: this.ctx.plan.id, refTipo: 'DESVIO', refId: Number(el.dataset.dvAnexos), compacto: true,
        somenteLeitura: true, rotulos: { vazio: '' } }).catch(() => {});
    }));
    if (!t || !App.podeEditar()) return;
    const g = t.giros[t.giros.length - 1];
    const causa = (id) => g.causas.find((c) => c.id === Number(id));
    todos('[name="dv-tipo"]', 'change', (e) => this.gravar({ acao: 'tipo', tipo: e.value }));
    // Ao SAIR do campo, comparando com o que foi pintado, e não no `change`: a máscara de dinheiro escreve por
    // código, e aí o navegador não dispara `change` — o valor digitado se perdia calado.
    const aoSair = (sel, corpo) => todos(sel, 'blur', async (e) => {
      const v = e.value;
      if (v !== e.defaultValue && await this.gravar(corpo(e, v), true)) e.defaultValue = v;
    });
    aoSair('[data-dv-texto]', (e, v) => ({ acao: 'texto', campo: e.dataset.dvTexto, texto: v }));
    Modal.ligarMoedas(alvo);
    aoSair('#dv-perda', (e, v) => ({ acao: 'perda', perda: v.trim() === '' ? null : Number(v.trim().replace(',', '.')) }));
    todos('[data-dv-anexar]', 'click', () => Comentarios.modal({ planId: this.ctx.plan.id, refTipo: 'DESVIO', refId: g.id,
      titulo: 'Anexar à observação', aoSalvar: () => this.pintarAnexos(alvo, t) }));
    todos('[data-dv-nova-causa]', 'click', () => this.modalCausa(null));
    todos('[data-dv-editar-causa]', 'click', (e) => this.modalCausa(causa(e.dataset.dvEditarCausa)));
    todos('[data-dv-excluir-causa]', 'click', (e) => {
      const c = causa(e.dataset.dvExcluirCausa);
      if (confirm(`Excluir a causa “${c.causa}”?${c.acoes.length ? ' As ações ligadas a ela continuam no Plano de ação.' : ''}`)) {
        this.gravar({ acao: 'causa_excluir', causa_id: c.id });
      }
    });
    todos('[data-dv-valida]', 'click', (e) => {
      const c = causa(e.dataset.causa);
      const v = Number(e.dataset.dvValida);
      // Clicar no que já está marcado desmarca: a causa volta a "a julgar".
      this.gravar({ acao: 'causa_valida', causa_id: c.id, valida: c.valida === v ? null : v });
    });
    todos('[data-dv-nova-acao]', 'click', () => this.novaAcao(g).catch((e) => this.aviso(e.message, true)));
    todos('[data-dv-ligar-acao]', 'click', () => this.modalLigar(g).catch((e) => this.aviso(e.message, true)));
    todos('[data-dv-desligar]', 'click', (e) => this.gravar({ acao: 'desligar_acao', causa_id: Number(e.dataset.causa), desdobramento_id: Number(e.dataset.dvDesligar) }));
    todos('[data-dv-verificar]', 'click', (e) => this.modalVerificar(e.dataset.dvVerificar === '1', g, this.etapasDe(this.dados.aberto).emAberto));
    todos('[data-dv-desfazer]', 'click', () => this.gravar({ acao: 'desfazer_verificacao' }));
    todos('[data-dv-concluir]', 'click', async () => {
      await this.gravando;   // o texto que acabou de perder o foco grava antes
      const n = this.etapasDe(this.dados.aberto).emAberto;
      if (confirm(`Concluir o tratamento? Ele vai para o histórico e não pode mais ser alterado.${n ? ` ${n === 1 ? 'Há 1 ação ainda aberta, que continua' : `Há ${n} ações ainda abertas, que continuam`} no Plano de ação.` : ''}`)) {
        this.gravar({ acao: 'concluir' });
      }
    });
    todos('[data-dv-cancelar]', 'click', () => this.formulario({
      titulo: 'Cancelar o tratamento', salvar: { rotulo: 'Cancelar o tratamento', perigo: true },
      campos: [{ nome: 'motivo', rotulo: 'Por que este tratamento não segue?', tipo: 'textarea', linhas: 3, obrigatorio: true,
        ajuda: 'Ele vai para o histórico com o motivo. As ações ligadas continuam no Plano de ação.' }],
    }, (d) => ({ acao: 'cancelar', motivo: d.motivo })));
  },

  /** Um formulário do sistema por cima da janela, gravando no tratamento. A recusa aparece no próprio formulário. */
  formulario(cfg, corpo) {
    const id = this.dados.aberto.id;
    Modal.abrir({ ...cfg, enviar: (d) => App.api(`/api/desvios/${id}`, { planejamento_id: this.ctx.plan.id, ...corpo(d) }),
      aoSalvar: (r) => { this.dados = r; this.ctx.mudou = true; this.pintar(); this.aviso('✓ Gravado'); } });
  },

  modalCausa(c) {
    this.formulario({
      titulo: c ? 'Editar a causa' : 'Nova causa provável',
      valores: c ? { ...c, peso: c.peso ?? '' } : { m6: 'METODO' },
      campos: [
        { nome: 'm6', rotulo: 'Grupo (6M)', tipo: 'select', opcoes: Object.entries(this.M6).map(([valor, rotulo]) => ({ valor, rotulo })) },
        { nome: 'causa', rotulo: 'Causa provável', tipo: 'textarea', linhas: 2, obrigatorio: true, exemplo: 'O que pode estar provocando o desvio' },
        { nome: 'dado', rotulo: 'Dado que sustenta', tipo: 'textarea', linhas: 2, exemplo: 'O número ou fato que mostra isso. Sem dado, diga onde buscá-lo.' },
        { nome: 'peso', rotulo: 'Peso na lacuna (%)', tipo: 'numero', ajuda: 'Opcional: quanto do desvio esta causa explica. As maiores vêm primeiro.' },
        { nome: 'causa_raiz', rotulo: 'Causa raiz (5 porquês)', tipo: 'textarea', linhas: 2, exemplo: 'Pergunte "por quê?" até chegar a algo que dá para bloquear' },
      ],
    }, (d) => ({ acao: 'causa', causa_id: c ? c.id : null, m6: d.m6, causa: d.causa, dado: d.dado, peso: d.peso, causa_raiz: d.causa_raiz }));
  },

  modalVerificar(efetivo, g, emAberto) {
    const r = this.retrato();
    this.formulario({
      titulo: efetivo ? 'A causa foi bloqueada' : `A causa não foi bloqueada: abrir o ${g.numero + 1}º giro`,
      salvar: { rotulo: efetivo ? 'Confirmar o bloqueio' : `Abrir o ${g.numero + 1}º giro` },
      campos: [
        { nome: 'aviso', rotulo: 'Antes e depois', tipo: 'info',
          texto: `${this.num(g.antes.real)} → ${this.num(r.real)} (meta ${this.num(r.meta)}).${emAberto ? ` ${emAberto === 1 ? 'Há 1 ação ainda aberta.' : `Há ${emAberto} ações ainda abertas.`}` : ''}` },
        { nome: 'nota', rotulo: 'O que mostra isso?', tipo: 'textarea', linhas: 3,
          exemplo: efetivo ? 'O que mudou no número e na rotina' : 'O que as ações não resolveram, para a nova observação partir daí' },
      ],
    }, (d) => ({ acao: 'verificar', efetivo, nota: d.nota, ...r }));
  },

  causasValidas(g) {
    return g.causas.filter((c) => c.valida === 1).map((c) => ({ valor: c.id, rotulo: `${this.M6[c.m6]}: ${c.causa_raiz || c.causa}` }));
  },

  /**
   * "+ Nova ação": o formulário do Plano de ação, o mesmo que transforma uma ideia em ação. Com mais de uma causa
   * válida, a pergunta "qual causa?" vem antes. O contexto é um objeto que herda de SecaoProjetos, para não mexer
   * no estado da tela do Plano de ação.
   */
  async novaAcao(g) {
    const plan = this.ctx.plan.id;
    const [projetos, cascata, responsaveis] = await Promise.all(['projetos', 'cascata', 'responsaveis']
      .map((r) => App.api(`/api/${r}?planejamento_id=${plan}`)));
    const sp = Object.assign(Object.create(SecaoProjetos), { plan: this.ctx.plan, projetos, cascata, responsaveis });
    const abrir = (id) => {
      const c = g.causas.find((x) => x.id === Number(id));
      sp.modalConverterAcao({ id: c.id, origem: 'DESVIO', texto: c.causa_raiz || c.causa, rotulo: this.M6[c.m6], ano: this.ctx.ano,
        projeto: `Tratamento do desvio: ${this.ctx.ind.nome}` }, () => this.reler());
    };
    const validas = this.causasValidas(g);
    if (validas.length === 1) { abrir(validas[0].valor); return; }
    Modal.abrir({ titulo: 'Nova ação', salvar: { rotulo: 'Continuar' }, valores: { causa: validas[0].valor },
      campos: [{ nome: 'causa', rotulo: 'Que causa a ação bloqueia?', tipo: 'select', opcoes: validas }],
      enviar: async (d) => d,
      // O formulário seguinte usa a MESMA janela: ele só pode abrir quando esta terminou de fechar.
      aoSalvar: (d) => document.getElementById('modal-form').addEventListener('hidden.bs.modal', () => abrir(d.causa), { once: true }) });
  },

  async modalLigar(g) {
    const projetos = await App.api(`/api/projetos?planejamento_id=${this.ctx.plan.id}`);
    const curto = (s) => (s.length > 90 ? `${s.slice(0, 88)}…` : s);
    const opcoes = projetos.flatMap((p) => (p.iniciativas || []).flatMap((i) => (i.desdobramentos || i.acoes || [])
      .filter((a) => a.status !== 'CANCELADO').map((a) => ({ valor: a.id, rotulo: `${curto(p.titulo)} › ${curto(a.o_que)}` }))));
    if (!opcoes.length) { this.aviso('O Plano de ação deste plano ainda não tem ação para ligar.', true); return; }
    const causas = this.causasValidas(g);
    this.formulario({ titulo: 'Ligar uma ação que já existe', salvar: { rotulo: 'Ligar' }, valores: { causa: causas[0].valor, acao: opcoes[0].valor },
      campos: [{ nome: 'causa', rotulo: 'Que causa a ação bloqueia?', tipo: 'select', opcoes: causas },
        { nome: 'acao', rotulo: 'Ação do Plano de ação', tipo: 'select', opcoes }] },
    (d) => ({ acao: 'ligar_acao', causa_id: Number(d.causa), desdobramento_id: Number(d.acao) }));
  },

  async reler() {
    this.dados = await App.api(`/api/indicadores/${this.ctx.ind.id}/desvio?planejamento_id=${this.ctx.plan.id}`);
    this.ctx.mudou = true;
    this.pintar();
  },
};
