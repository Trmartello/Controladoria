// Distribuição da meta da Agropecuária por regional (provisório; cliente, 2026-12-03).
//
// Controle PARALELO à Projeção de Resultados: lê a DRE e a Proposta 2027 da Agropecuária e
// grava só nas tabelas dele (`/api/regional`). Nenhuma célula desta tela fala com
// `/api/projecao` — "Ela não deve afetar o resultado da aba de projeção de resultados".

const SecaoRegional = {
  dados: null,
  abertas: new Set(),       // contas com as reduzidas abertas (no nível Lançamento)
  abaFiliais: 1,            // regional aberta no quadro das filiais
  rascunho: null,           // { regional, ids:Set } enquanto se marca/desmarca filiais

  planosVigiados() { return []; },

  detalhe() {
    try { const v = Number(localStorage.getItem('regional.detalhe')); if ([1, 2, 3].includes(v)) return v; } catch (e) { /* padrão */ }
    return 2;
  },

  moeda(v) {
    return Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  },

  pct(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return `${(100 * v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
  },

  /** "1.234.567,89" | "-1234567" | "12,5%" → { valor } ou { pct }; vazio → { vazio }; senão null. */
  lerEntrada(texto) {
    const t = String(texto || '').trim().replace(/\s/g, '').replace(/^R\$/i, '');
    if (t === '') return { vazio: true };
    const ehPct = t.endsWith('%');
    let n = ehPct ? t.slice(0, -1) : t;
    if (n.includes(',')) n = n.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, '');
    const x = Number(n);
    if (n === '' || !isFinite(x)) return null;
    return ehPct ? { pct: x } : { valor: x };
  },

  async carregar() {
    const el = document.getElementById('secao-regional');
    if (!this.dados) el.innerHTML = '<div class="text-muted p-3">Carregando a distribuição regional…</div>';
    this.dados = await App.api('/api/regional');
    this.pintar();
  },

  nomeRegional(r) {
    return r.responsavel ? `${r.nome} — ${r.responsavel}` : r.nome;
  },

  pintar() {
    const el = document.getElementById('secao-regional');
    const d = this.dados;
    if (!d || d.sem_carga) {
      el.innerHTML = '<div class="alert alert-warning">A DRE ainda não foi carregada.</div>';
      return;
    }
    const rolagem = window.scrollY;
    const det = this.detalhe();
    const botao = (n, rotulo) => `<button type="button" class="btn btn-sm ${det === n ? 'btn-success' : 'btn-outline-success'}"
      data-regional-detalhe="${n}">${rotulo}</button>`;
    el.innerHTML = `
      <div class="d-flex flex-wrap align-items-baseline gap-2 mb-1">
        <h2 class="h4 mb-0">Distribuição da meta por regional — ${Modal.esc(this.nomeNegocio())} ${d.ano_meta}</h2>
        <span class="badge text-bg-warning">provisório</span>
      </div>
      <div class="aviso-regional mb-2">🔒 <strong>Controle paralelo:</strong> lê a DRE e a Proposta ${d.ano_meta} da
        ${Modal.esc(this.nomeNegocio())} e grava a distribuição à parte. Nada aqui altera a Projeção de Resultados.</div>
      <div class="small text-muted mb-2">Sugestão: cada conta pelo peso das filiais de cada regional em ${d.ano}
        (realizado jan–${this.mes(d.corte)} + planejado ${this.mes(d.corte + 1)}–dez); cada reduzida pelo peso dela na conta e das
        filiais nela. ${d.pode_editar ? 'Clique numa célula amarela para ajustar — valor ou % da meta da linha (ex.: <code>-1.500.000</code> ou <code>30%</code>); apagar volta à sugestão.' : 'Só leitura para este usuário.'}
        A coluna <strong>A distribuir</strong> mostra o que falta fechar.</div>
      <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
        <span class="small text-muted">Detalhe:</span>
        <div class="btn-group" role="group">${botao(1, 'Resumo')}${botao(2, 'Lançamento')}${botao(3, 'Reduzidas')}</div>
        ${d.pode_editar ? `<button type="button" class="btn btn-sm btn-outline-secondary ms-2" data-regional-restaurar
          ${d.ajustes ? '' : 'disabled'}>↺ Restaurar sugestão${d.ajustes ? ` (${d.ajustes} ajuste${d.ajustes > 1 ? 's' : ''})` : ''}</button>` : ''}
      </div>
      <div class="table-responsive tabela-regional-caixa">${this.tabela()}</div>
      ${this.cartoes()}
      ${this.quadroFiliais()}`;
    this.ligar(el);
    window.scrollTo({ top: rolagem, behavior: 'instant' });
  },

  nomeNegocio() {
    const n = this.dados.negocio || {};
    const nome = String(n.nome || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
    return nome.replace('Agropecuarias', 'Agropecuárias');
  },

  mes(m) {
    return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Math.min(12, Math.max(1, m)) - 1];
  },

  tabela() {
    const d = this.dados;
    const det = this.detalhe();
    const regs = d.regionais;
    const cab = `<thead><tr>
        <th class="text-start">Conta</th>
        <th class="text-end">Realizado<span class="sub">jan–${this.mes(d.corte)}/${String(d.ano).slice(2)}</span></th>
        <th class="text-end">Planejado<span class="sub">${this.mes(d.corte + 1)}–dez/${String(d.ano).slice(2)}</span></th>
        <th class="text-end">Projeção ${d.ano}</th>
        <th class="text-end col-meta">Proposta ${d.ano_meta}<span class="sub">meta</span></th>
        ${regs.map((r) => `<th class="text-end col-reg">${Modal.esc(r.nome)}<span class="sub">${Modal.esc(r.responsavel || 'Matriz e demais')}
          · ${r.filiais.length} filia${r.filiais.length === 1 ? 'l' : 'is'}</span></th>`).join('')}
        <th class="text-end col-falta">A distribuir</th>
      </tr></thead>`;
    const linhas = [];
    for (const l of d.linhas) {
      if (l.nivel === 2 && det < 2) continue;
      linhas.push(this.linha(l));
      const reds = d.reduzidas[l.codigo];
      if (l.nivel === 2 && reds && (det === 3 || this.abertas.has(l.codigo))) {
        for (const x of reds) linhas.push(this.linhaReduzida(l, x));
      }
    }
    return `<table class="table table-sm align-middle tabela-padrao tabela-regional mb-2">${cab}<tbody>${linhas.join('')}</tbody></table>`;
  },

  falta(v) {
    return Math.abs(v) < 0.5
      ? '<span class="regional-ok">✓ 0</span>'
      : `<span class="regional-falta" title="Meta da linha menos a soma das quatro colunas">${this.moeda(v)}</span>`;
  },

  celula(conta, idx, valor, proposta, ajustado, editavel) {
    const parte = Math.abs(proposta) >= 0.5 ? `<span class="sub">${this.pct(valor / proposta)}</span>` : '';
    if (!editavel || !this.dados.pode_editar) {
      return `<td class="text-end col-reg${ajustado ? ' regional-ajustada' : ''}">${this.moeda(valor)}${parte}</td>`;
    }
    return `<td class="text-end col-reg${ajustado ? ' regional-ajustada' : ''}">
      <input type="text" class="celula-regional" inputmode="decimal" value="${this.moeda(valor)}"
        data-conta="${Modal.esc(conta)}" data-regional="${idx + 1}" data-original="${this.moeda(valor)}"
        title="${ajustado ? 'Ajustado à mão — apague para voltar à sugestão' : 'Sugestão pelo histórico — digite um valor ou %'}"
        aria-label="${Modal.esc(this.dados.regionais[idx].nome)} — ${Modal.esc(conta)}">${parte}</td>`;
  },

  linha(l) {
    const d = this.dados;
    const reds = d.reduzidas[l.codigo];
    if (l.percentual) {
      return `<tr class="linha-pct"><td>${Modal.esc(l.nome)}</td>
        <td class="text-end">${this.pct(l.realizado)}</td><td class="text-end">${this.pct(l.projetado)}</td>
        <td class="text-end">${this.pct(l.projecao)}</td><td class="text-end col-meta">${this.pct(l.proposta)}</td>
        ${l.regionais.map((v) => `<td class="text-end col-reg">${this.pct(v)}</td>`).join('')}<td class="col-falta"></td></tr>`;
    }
    const n2 = l.nivel === 2;
    const abre = n2 && reds && this.detalhe() !== 3
      ? `<button type="button" class="btn btn-link btn-sm p-0 me-1 regional-abre" data-regional-abre="${Modal.esc(l.codigo)}"
          title="Abrir as ${reds.length} contas reduzidas">${this.abertas.has(l.codigo) ? '▾' : '▸'}</button>`
      : (n2 ? '<span class="regional-abre-vazio"></span>' : '');
    return `<tr class="${n2 ? 'linha-n2' : 'fw-bold linha-n1'}" data-linha="${Modal.esc(l.codigo)}">
      <td class="${n2 ? 'ps-3' : ''}">${abre}${Modal.esc(l.nome)}</td>
      <td class="text-end">${this.moeda(l.realizado)}</td><td class="text-end">${this.moeda(l.projetado)}</td>
      <td class="text-end">${this.moeda(l.projecao)}</td><td class="text-end col-meta">${this.moeda(l.proposta)}</td>
      ${l.regionais.map((v, i) => this.celula(l.codigo, i, v, l.proposta, !!(l.ajustado && l.ajustado[i]), l.editavel)).join('')}
      <td class="text-end col-falta">${this.falta(l.a_distribuir)}</td></tr>`;
  },

  linhaReduzida(l, x) {
    return `<tr class="linha-n3" data-reduzida="${Modal.esc(x.codigo)}">
      <td class="ps-5 small">${x.reduzida ? `${Modal.esc(x.reduzida)} ` : ''}${Modal.esc(x.nome)}</td>
      <td class="text-end small">${this.moeda(x.realizado)}</td><td class="text-end small text-muted">—</td>
      <td class="text-end small text-muted">—</td><td class="text-end small col-meta">${this.moeda(x.proposta)}</td>
      ${x.regionais.map((v, i) => this.celula(x.codigo, i, v, x.proposta, x.ajustado[i], x.editavel)).join('')}
      <td class="text-end small col-falta">${this.falta(x.a_distribuir)}</td></tr>`;
  },

  cartoes() {
    const d = this.dados;
    const rl = d.linhas.find((l) => l.codigo === '18');
    const ml = d.linhas.find((l) => l.codigo === '19');
    return `<div class="row g-2 mb-3 cartoes-regionais">${d.regionais.map((r, i) => `
      <div class="col-12 col-md-6 col-xl-3"><div class="card h-100"><div class="card-body py-2">
        <div class="fw-bold">${Modal.esc(this.nomeRegional(r))}</div>
        <div class="small text-muted mb-1">${r.filiais.length} filia${r.filiais.length === 1 ? 'l' : 'is'}:
          ${r.filiais.slice(0, 6).map((f) => Modal.esc(`${f.cod} ${f.nome}`)).join(', ')}${r.filiais.length > 6 ? '…' : ''}</div>
        <div class="small">Resultado líquido ${d.ano_meta}: <strong>${rl ? this.moeda(rl.regionais[i]) : '—'}</strong>
          · margem ${ml ? this.pct(ml.regionais[i]) : '—'}</div>
        <a class="small fw-semibold" href="${Modal.esc(r.link)}" target="_blank" rel="noopener">Ver oportunidades ${r.id === 4 ? 'das filiais sem regional' : `da ${Modal.esc(r.nome)}`} no painel ↗</a>
      </div></div></div>`).join('')}</div>`;
  },

  /** Regional de cada filial: a gravada, com o rascunho por cima. */
  regionalDe(f) {
    const r = this.rascunho;
    if (!r) return f.regional;
    if (r.ids.has(f.id)) return r.regional;
    return f.regional === r.regional ? 4 : f.regional;
  },

  quadroFiliais() {
    const d = this.dados;
    const todas = d.regionais.flatMap((r) => r.filiais);
    const aba = this.abaFiliais;
    const reg = d.regionais.find((r) => r.id === aba);
    const rasc = this.rascunho && this.rascunho.regional === aba ? this.rascunho : null;
    const abas = d.regionais.map((r) => {
      const n = todas.filter((f) => this.regionalDe(f) === r.id).length;
      const sub = r.id === 4 ? todas.filter((f) => this.regionalDe(f) === 4).map((f) => f.cod).join(', ') : '';
      return `<button type="button" class="btn ${r.id === aba ? 'btn-success' : 'btn-outline-secondary'} text-start aba-regional"
        data-regional-aba="${r.id}"><span>${Modal.esc(this.nomeRegional(r))}</span>
        <span class="sub">${n} filia${n === 1 ? 'l' : 'is'}${sub ? `: ${Modal.esc(sub)}` : ''}</span></button>`;
    }).join('');
    const nomeReg = (id) => (d.regionais.find((r) => r.id === id) || {}).nome || '';
    // Na aba: as filiais dela (gravadas e as acrescentadas no rascunho), e as desmarcadas riscadas.
    const daAba = todas.filter((f) => f.regional === aba || (rasc && rasc.ids.has(f.id)));
    const editavel = d.pode_editar && aba !== 4;
    const itens = daAba.map((f) => {
      const marcada = rasc ? rasc.ids.has(f.id) : f.regional === aba;
      const veio = rasc && marcada && f.regional !== aba ? ` <span class="text-muted">(veio ${f.regional === 4 ? 'de Sem regional' : `da ${Modal.esc(nomeReg(f.regional))}`})</span>` : '';
      const link = `<a href="${Modal.esc(d.painel)}#f-${encodeURIComponent(f.cod)}-n-${Modal.esc(d.negocio.cod)}" target="_blank" rel="noopener"
        class="ms-auto small" title="Oportunidades desta filial no painel">↗</a>`;
      return `<label class="filial-regional ${marcada ? '' : 'desmarcada'} ${veio ? 'acrescentada' : ''}">
        ${editavel ? `<input type="checkbox" class="form-check-input me-1" data-filial-regional="${f.id}" ${marcada ? 'checked' : ''}>` : ''}
        <span>${Modal.esc(f.cod)} — ${Modal.esc(f.nome)}${veio}</span>${link}</label>`;
    }).join('');
    const fora = todas.filter((f) => !(rasc ? rasc.ids.has(f.id) : f.regional === aba));
    const alterado = reg.alterado ? `Última alteração: ${Modal.esc(reg.alterado.por || '—')} · ${Modal.esc(this.dataHora(reg.alterado.em))}` : 'Sem alteração: cadastro do Qlik';
    return `<div class="card mb-3 quadro-filiais-regional"><div class="card-body">
      <h3 class="h5 mb-1">Filiais de cada regional</h3>
      <div class="small text-muted mb-2">Começa pelo cadastro do Qlik e do painel de oportunidades. Cada regional desmarca o que não é seu e
        acrescenta o que falta. Uma filial fica em uma regional só; a que ninguém marcar vai para "Sem regional".</div>
      <div class="d-flex flex-wrap gap-2 mb-2">${abas}</div>
      <div class="grade-filiais-regional mb-2">${itens || '<div class="text-muted small">Nenhuma filial.</div>'}</div>
      <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
        ${editavel ? `<select class="form-select form-select-sm w-auto" data-filial-acrescentar>
            <option value="">+ Acrescentar filial da ${Modal.esc(this.nomeNegocio())} a esta regional…</option>
            ${fora.map((f) => `<option value="${f.id}">${Modal.esc(f.cod)} — ${Modal.esc(f.nome)} (${Modal.esc(nomeReg(this.regionalDe(f)))})</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm btn-outline-success" data-filiais-desfazer ${rasc ? '' : 'disabled'}>Desfazer as mudanças</button>
          <button type="button" class="btn btn-sm btn-success" data-filiais-salvar ${rasc ? '' : 'disabled'}>Salvar as filiais da ${Modal.esc(reg.nome)}</button>`
        : (aba === 4 ? '<span class="small text-muted">Esta lista se forma sozinha: é a filial que nenhuma regional marcou. Para mudar, marque-a numa das regionais.</span>' : '')}
        <span class="small text-muted">${aba !== 4 ? alterado : ''}</span>
        <a class="small fw-semibold ms-auto" href="${Modal.esc(reg.link)}" target="_blank" rel="noopener">Ver oportunidades ${aba === 4 ? 'das filiais sem regional' : `da ${Modal.esc(reg.nome)}`} no painel ↗</a>
      </div>
      <div class="aviso-regional small mb-0">Ao salvar, a sugestão da divisão da meta é recalculada com as filiais novas. Os valores que alguém já
        ajustou à mão ficam como estão, e a coluna <strong>A distribuir</strong> mostra se algo deixou de fechar. Nada muda na Projeção de Resultados.
        ${(d.excluidas || []).length ? `${d.excluidas.map((f) => `${Modal.esc(f.nome)} (${Modal.esc(f.cod)})`).join(' e ')} não aparecem: são de outros negócios.` : ''}</div>
    </div></div>`;
  },

  dataHora(s) {
    if (!s) return '—';
    const [data, hora] = String(s).split(' ');
    const [a, m, dd] = data.split('-');
    return `${dd}/${m}/${a}${hora ? ` ${hora.slice(0, 5)}` : ''}`;
  },

  async enviar(url, corpo) {
    this.dados = await App.api(url, corpo);
    this.pintar();
  },

  async gravarCelula(input) {
    if (input.value === input.dataset.original) return;
    const lido = this.lerEntrada(input.value);
    if (!lido) { input.classList.add('celula-erro'); input.title = 'Valor não reconhecido — use 1.234.567 ou 30%'; return; }
    const conta = input.dataset.conta;
    const regional = Number(input.dataset.regional);
    let valor = '';
    if (lido.valor !== undefined) valor = lido.valor;
    if (lido.pct !== undefined) {
      const l = this.dados.linhas.find((x) => x.codigo === conta)
        || Object.values(this.dados.reduzidas).flat().find((x) => x.codigo === conta);
      valor = Math.round(Number(l ? l.proposta : 0) * lido.pct) / 100;
    }
    input.classList.add('celula-gravando');
    try {
      await this.enviar('/api/regional/valor', { conta, regional, valor });
      const prox = document.querySelector(`#secao-regional .celula-regional[data-conta="${CSS.escape(conta)}"][data-regional="${regional}"]`);
      if (prox) { prox.classList.add('celula-salva'); setTimeout(() => prox.classList.remove('celula-salva'), 1200); }
    } catch (e) {
      input.classList.remove('celula-gravando');
      input.classList.add('celula-erro');
      input.title = e.message;
    }
  },

  ligar(el) {
    el.querySelectorAll('[data-regional-detalhe]').forEach((b) => b.addEventListener('click', () => {
      try { localStorage.setItem('regional.detalhe', b.dataset.regionalDetalhe); } catch (e) { /* vale nesta tela */ }
      this.pintar();
    }));
    el.querySelectorAll('[data-regional-abre]').forEach((b) => b.addEventListener('click', () => {
      const c = b.dataset.regionalAbre;
      if (this.abertas.has(c)) this.abertas.delete(c); else this.abertas.add(c);
      this.pintar();
    }));
    const restaurar = el.querySelector('[data-regional-restaurar]');
    if (restaurar) restaurar.addEventListener('click', async () => {
      if (!window.confirm('Apagar todos os ajustes à mão e voltar à sugestão pelo histórico? A Projeção de Resultados não muda.')) return;
      restaurar.disabled = true;
      await this.enviar('/api/regional/restaurar', {});
    });
    el.querySelectorAll('.celula-regional').forEach((i) => {
      i.addEventListener('focus', () => { i.select(); });
      i.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); i.blur(); }
        if (ev.key === 'Escape') { i.value = i.dataset.original; i.blur(); }
      });
      i.addEventListener('change', () => this.gravarCelula(i));
    });
    // Filiais
    el.querySelectorAll('[data-regional-aba]').forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.dataset.regionalAba);
      if (this.rascunho && this.rascunho.regional !== id
        && !window.confirm('Há mudanças nas filiais que não foram salvas. Descartar?')) return;
      if (this.rascunho && this.rascunho.regional !== id) this.rascunho = null;
      this.abaFiliais = id;
      this.pintar();
    }));
    const comecar = () => {
      if (!this.rascunho || this.rascunho.regional !== this.abaFiliais) {
        const ids = new Set(this.dados.regionais.flatMap((r) => r.filiais).filter((f) => f.regional === this.abaFiliais).map((f) => f.id));
        this.rascunho = { regional: this.abaFiliais, ids };
      }
      return this.rascunho;
    };
    el.querySelectorAll('[data-filial-regional]').forEach((c) => c.addEventListener('change', () => {
      const r = comecar();
      const id = Number(c.dataset.filialRegional);
      if (c.checked) r.ids.add(id); else r.ids.delete(id);
      this.pintar();
    }));
    const acr = el.querySelector('[data-filial-acrescentar]');
    if (acr) acr.addEventListener('change', () => {
      if (!acr.value) return;
      comecar().ids.add(Number(acr.value));
      this.pintar();
    });
    const desfazer = el.querySelector('[data-filiais-desfazer]');
    if (desfazer) desfazer.addEventListener('click', () => { this.rascunho = null; this.pintar(); });
    const salvar = el.querySelector('[data-filiais-salvar]');
    if (salvar) salvar.addEventListener('click', async () => {
      const r = this.rascunho;
      if (!r) return;
      salvar.disabled = true;
      try {
        this.dados = await App.api('/api/regional/filiais', { regional: r.regional, filiais: [...r.ids] });
        this.rascunho = null;
        this.pintar();
      } catch (e) {
        salvar.disabled = false;
        window.alert(e.message);
      }
    });
  },
};
