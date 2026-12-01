/* ============================================================================
   PAINEL — análise de expedição e recebimento (index.html)
   ============================================================================ */
const T = CONFIG.TABELAS;

const Painel = {
  filial: null,          // null = todas as filiais
  periodo: 90,           // dias (0 = tudo)
  raw:  { exp: [], and: [], recand: [], rec: [] },
  filt: { exp: [], and: [], recand: [], rec: [] },
  tab: {},
  _req: { hist: 0, and: 0 },
  _primeira: true,

  async init() {
    await Auth.iniciar({ papeis: ['master', 'supervisor', 'visualizador'], pagina: 'painel' });
    await this.montarTopo();
    this.montarTabelas();
    this.bind();
    this.trocarAba(localStorage.getItem('painel.aba') || 'exp');
    await Promise.all([this.carregarHist(), this.carregarAnd()]);
    this.tempoReal();
    setInterval(() => this.carregarHist(true), CONFIG.AUTO_REFRESH_MIN * 60000);
  },

  /* ─────────────── TOPO: filial + período ─────────────── */
  async montarTopo() {
    const extra = U.$('topbar-extra');
    let html = '';
    // Todos veem todas as filiais. Na 1ª visita abre na filial do próprio usuário.
    const filiais = await Auth.filiais();
    const salva = localStorage.getItem('painel.filial');
    this.filial = salva === null ? (filiais.includes(Auth.filialPadrao) ? Auth.filialPadrao : null)
                : (filiais.includes(salva) ? salva : null);
    html += `<select class="top-select" id="sel-filial" aria-label="Filial">
      <option value="">Todas as filiais</option>
      ${filiais.map(f => `<option value="${U.esc(f)}" ${f === this.filial ? 'selected' : ''}>${U.esc(f)}</option>`).join('')}
    </select>`;
    const pSalvo = localStorage.getItem('painel.periodo');
    if (pSalvo !== null && [30, 90, 180, 365, 0].includes(+pSalvo)) this.periodo = +pSalvo;
    html += `<select class="top-select" id="sel-periodo" aria-label="Período">
      ${[[30, 'Últimos 30 dias'], [90, 'Últimos 90 dias'], [180, 'Últimos 6 meses'], [365, 'Último ano'], [0, 'Todo o período']]
        .map(([v, t]) => `<option value="${v}" ${v === this.periodo ? 'selected' : ''}>${t}</option>`).join('')}
    </select>
    <span class="atualizado" id="atualizado"></span>
    <button class="icon-btn" id="btn-atualizar" title="Atualizar agora" aria-label="Atualizar agora"><i class="fas fa-sync-alt"></i></button>`;
    extra.innerHTML = html;

    U.$('sel-filial')?.addEventListener('change', e => {
      this.filial = e.target.value || null;
      localStorage.setItem('painel.filial', e.target.value);
      this.montarTabelas();
      this.carregarHist(); this.carregarAnd();
    });
    U.$('sel-periodo').addEventListener('change', e => {
      this.periodo = +e.target.value;
      localStorage.setItem('painel.periodo', e.target.value);
      this.carregarHist();
    });
    U.$('btn-atualizar').onclick = () => { this.carregarHist(true); this.carregarAnd(true); };
  },

  /* ─────────────── CARREGAMENTO ─────────────── */
  _base(tabela) {
    let q = sb.from(tabela).select('*');
    if (this.filial) q = q.eq('filial', this.filial);
    return q;
  },

  async carregarHist(silencioso = false) {
    const req = ++this._req.hist;
    if (!silencioso) ['exp', 'rec'].forEach(k => U.$(`load-${k}`).hidden = false);
    const desde = this.periodo ? new Date(Date.now() - this.periodo * 864e5).toISOString() : null;
    const montar = tabela => () => {
      let q = this._base(tabela);
      if (desde) q = q.gte('finalizado_em', desde);
      return q.order('finalizado_em', { ascending: false }).order('id', { ascending: true });
    };
    try {
      const [exp, rec] = await Promise.all([U.buscarTudo(montar(T.expHist)), U.buscarTudo(montar(T.recHist))]);
      if (req !== this._req.hist) return;          // chegou resposta de uma filial antiga → descarta
      this.raw.exp = exp.map(Dados.prepExp);
      this.raw.rec = rec.map(Dados.prepRec);
      this.popularSelects();
      this.aplicar(['exp', 'rec'], silencioso);
      this.renderAnalises();
      this.marcarAtualizado();
    } catch (e) {
      if (req === this._req.hist) U.toast('Erro ao carregar histórico: ' + U.msgErro(e), 'err', { dur: 6000 });
    } finally {
      if (req === this._req.hist) ['exp', 'rec'].forEach(k => U.$(`load-${k}`).hidden = true);
    }
  },

  async carregarAnd(silencioso = false) {
    const req = ++this._req.and;
    if (!silencioso) U.$('load-and').hidden = false;
    try {
      const [and, recand] = await Promise.all([
        U.buscarTudo(() => this._base(T.expAnd).order('criado_em', { ascending: false }).order('id')),
        U.buscarTudo(() => this._base(T.recAnd).order('criado_em', { ascending: false }).order('id')),
      ]);
      if (req !== this._req.and) return;
      this.raw.and = and.map(Dados.prepExp);
      this.raw.recand = recand.map(Dados.prepRec);
      this.popularSelects();
      this.aplicar(['and', 'recand'], silencioso);
      this.marcarAtualizado();
    } catch (e) {
      if (req === this._req.and) U.toast('Erro ao carregar andamento: ' + U.msgErro(e), 'err', { dur: 6000 });
    } finally {
      if (req === this._req.and) U.$('load-and').hidden = true;
    }
  },

  marcarAtualizado() {
    const d = new Date();
    U.setText('atualizado', `Atualizado ${U.pad(d.getHours())}:${U.pad(d.getMinutes())}`);
  },

  /** Atualiza sozinho quando alguém salva/finaliza (Supabase Realtime) */
  tempoReal() {
    const agendar = {
      and:  U.debounce(() => this.carregarAnd(true), 1200),
      hist: U.debounce(() => this.carregarHist(true), 2500),
    };
    const live = U.$('live-and');
    sb.channel('painel-logistico')
      .on('postgres_changes', { event: '*', schema: 'public', table: T.expAnd },  () => agendar.and())
      .on('postgres_changes', { event: '*', schema: 'public', table: T.recAnd },  () => agendar.and())
      .on('postgres_changes', { event: '*', schema: 'public', table: T.expHist }, () => agendar.hist())
      .on('postgres_changes', { event: '*', schema: 'public', table: T.recHist }, () => agendar.hist())
      .subscribe(status => {
        const ok = status === 'SUBSCRIBED';
        live.classList.toggle('off', !ok);
        live.lastChild.textContent = ok ? ' Tempo real' : ' Atualização a cada ' + CONFIG.AUTO_REFRESH_MIN + ' min';
        if (!ok) live.title = 'Tempo real indisponível (ative a migração 001). Usando atualização periódica.';
      });
    // garante atualização do andamento mesmo sem realtime
    setInterval(() => this.carregarAnd(true), 2 * 60000);
  },

  /* ─────────────── FILTROS ─────────────── */
  bind() {
    document.querySelectorAll('.tab-btn').forEach(b => b.onclick = () => this.trocarAba(b.dataset.tab));
    document.querySelectorAll('[data-tipos]').forEach(sel =>
      CONFIG.TIPOS_CARREGAMENTO.forEach(t => sel.add(new Option(t, t))));
    const ap = { exp: U.debounce(() => this.aplicar(['exp']), 200),
                 and: U.debounce(() => this.aplicar(['and', 'recand']), 200),
                 rec: U.debounce(() => this.aplicar(['rec']), 200) };
    document.querySelectorAll('[id^="f-"]').forEach(el => {
      const grupo = el.id.split('-')[1];
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', ap[grupo]);
    });
    document.querySelectorAll('[data-limpar]').forEach(b => b.onclick = () => {
      const g = b.dataset.limpar;
      document.querySelectorAll(`[id^="f-${g}-"]`).forEach(el => el.value = '');
      this.aplicar(g === 'and' ? ['and', 'recand'] : [g]);
    });
    document.querySelectorAll('[data-csv]').forEach(b => b.onclick = () => this.exportar(b.dataset.csv));
  },

  trocarAba(aba) {
    if (!U.$(`panel-${aba}`)) aba = 'exp';
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === aba));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === `panel-${aba}`));
    localStorage.setItem('painel.aba', aba);
  },

  _f(g) {
    const v = id => (U.$(`f-${g}-${id}`)?.value || '').trim();
    const busca = v('busca');
    return {
      termos: busca ? busca.split(',').map(t => U.semAcento(t.trim())).filter(Boolean) : [],
      transp: v('transp'), uf: v('uf'), tipo: v('tipo'), atraso: v('atraso'), erro: v('erro'),
      sep: v('sep'), armazem: v('armazem'), lanc: v('lanc'), de: v('de'), ate: v('ate'),
    };
  },

  _diaLocal(d) { return d ? `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}` : null; },

  _filtrarExp(rows, f, comDatas) {
    return rows.filter(r => {
      if (f.termos.length && !f.termos.some(t => r._busca.includes(t))) return false;
      if (f.transp && r.transportadora !== f.transp) return false;
      if (f.uf && r.uf !== f.uf) return false;
      if (f.tipo && r._tipo !== f.tipo) return false;
      if (f.atraso && r._atraso !== f.atraso) return false;
      if (f.sep && r._sep !== f.sep) return false;
      if (f.erro === 's' && !r._erro) return false;
      if (f.erro === 'n' && r._erro) return false;
      if (f.erro === 'inc' && !r._inc.length) return false;
      if (comDatas && (f.de || f.ate)) {
        const dia = this._diaLocal(r._dCarr);
        if (!dia || (f.de && dia < f.de) || (f.ate && dia > f.ate)) return false;
      }
      return true;
    });
  },

  _filtrarRec(rows, f) {
    return rows.filter(r => {
      if (f.termos.length && !f.termos.some(t => r._busca.includes(t))) return false;
      if (f.transp && r.transportadora !== f.transp) return false;
      if (f.armazem && r.armazem !== f.armazem) return false;
      if (f.lanc === 'l' && !r._lancado) return false;
      if (f.lanc === 'p' && r._lancado) return false;
      if (f.erro === 's' && !r._erro) return false;
      if (f.erro === 'n' && r._erro) return false;
      const dia = (r.data_recebimento || '').slice(0, 10);
      if (f.de && (!dia || dia < f.de)) return false;
      if (f.ate && (!dia || dia > f.ate)) return false;
      return true;
    });
  },

  aplicar(grupos, manterPagina = false) {
    if (grupos.includes('exp')) {
      this.filt.exp = this._filtrarExp(this.raw.exp, this._f('exp'), true);
      this.tab.exp.setDados(this.filt.exp, manterPagina);
      this.kpiExp(this.filt.exp); this._contador('exp', this.filt.exp.length);
      U.setText('bdg-exp', this.raw.exp.length.toLocaleString('pt-BR'));
    }
    if (grupos.includes('and') || grupos.includes('recand')) {
      const f = this._f('and');
      this.filt.and = this._filtrarExp(this.raw.and, f, false);
      this.filt.recand = this._filtrarRec(this.raw.recand, { ...f, lanc: '', erro: '', de: '', ate: '' });
      this.tab.and.setDados(this.filt.and, manterPagina);
      this.tab.recand.setDados(this.filt.recand, manterPagina);
      this.kpiAnd(this.filt.and, this.filt.recand);
      this._contador('and', this.filt.and.length + this.filt.recand.length);
      U.setText('bdg-and', (this.raw.and.length + this.raw.recand.length).toLocaleString('pt-BR'));
    }
    if (grupos.includes('rec')) {
      this.filt.rec = this._filtrarRec(this.raw.rec, this._f('rec'));
      this.tab.rec.setDados(this.filt.rec, manterPagina);
      this.kpiRec(this.filt.rec); this._contador('rec', this.filt.rec.length);
      U.setText('bdg-rec', this.raw.rec.length.toLocaleString('pt-BR'));
    }
  },

  _contador(g, n) {
    U.$(`cnt-${g}`).innerHTML = `<strong>${n.toLocaleString('pt-BR')}</strong> resultado${n !== 1 ? 's' : ''}`;
  },

  popularSelects() {
    const pop = (id, rows, campo) => {
      const sel = U.$(id); if (!sel) return;
      const atual = sel.value, primeiro = sel.options[0].outerHTML;
      const vals = Dados.distintos(rows, campo);
      sel.innerHTML = primeiro + vals.map(v => `<option value="${U.esc(v)}">${U.esc(v)}</option>`).join('');
      if (vals.includes(atual)) sel.value = atual;
    };
    pop('f-exp-transp', this.raw.exp, 'transportadora');
    pop('f-exp-uf', this.raw.exp, 'uf');
    pop('f-and-transp', [...this.raw.and, ...this.raw.recand], 'transportadora');
    pop('f-rec-transp', this.raw.rec, 'transportadora');
    pop('f-rec-armazem', this.raw.rec, 'armazem');
  },

  /* ─────────────── TABELAS ─────────────── */
  montarTabelas() {
    const comFilial = !this.filial;
    const filialCol = comFilial ? [{ titulo: 'Filial', valor: r => r.filial }] : [];
    const dt = (titulo, campo) => ({ titulo, valor: r => U.parseDT(r[campo]), formato: r => U.fmtDT(r[campo]) });
    const dur = (titulo, campo) => ({ titulo, valor: r => r[campo], formato: r => U.fmtDur(r[campo]), classe: 'num' });
    const pedido = { titulo: 'Pedido', valor: r => r.pedidos,
      html: r => `<strong>${U.cel(r.pedidos)}</strong>${r._inc.length
        ? ` <i class="fas fa-exclamation-triangle" style="color:var(--amber)" title="${U.esc(r._inc.join(' · '))}"></i>` : ''}` };
    const erroDesc = { titulo: 'Erro (detalhe)', valor: r => [r.categoria_erro, r.tipo_erro].filter(Boolean).join(' — ') };

    this.tab.exp = new Tabela({ id: 'exp', vazio: 'Nenhum carregamento encontrado para os filtros.',
      linhaClasse: r => ATRASO[r._atraso]?.linha || '',
      colunas: [...filialCol, pedido,
        { titulo: 'Cliente', valor: r => r.cliente }, { titulo: 'Cidade', valor: r => r.cidade }, { titulo: 'UF', valor: r => r.uf },
        { titulo: 'Paletes', valor: r => r.paletes === null ? null : +r.paletes, formato: r => r.paletes === null ? '' : U.fmtNum(r.paletes, 1), classe: 'num' },
        { titulo: 'NF', valor: r => r.nota_fiscal }, { titulo: 'Transportadora', valor: r => r.transportadora },
        { titulo: 'Tipo', valor: r => r._tipo }, { titulo: 'H.Prog', valor: r => r.hora_programada, formato: r => (r.hora_programada || '').slice(0, 5) },
        dt('Empenho', 'data_empenho'), dt('Sep. início', 'sep_inicio'), dt('Sep. fim', 'sep_fim'),
        dt('OC enviada', 'oc_enviada'), dt('Chegada T.', 'chegada_transportadora'), dt('Carregamento', 'data_carregamento'),
        dur('T. sep.', '_tSep'), dur('T. carreg.', '_tCarr'), dur('Lead time', '_lead'),
        { titulo: 'Prazo', ordem: r => r._atraso, html: r => Dados.badgeAtraso(r._atraso) },
        { titulo: 'Erro', ordem: r => (r._erro ? 1 : 0), html: r => Dados.badgeErro(r, 'tipo_erro') },
        erroDesc,
      ] });

    const etapas = { titulo: 'Etapas', ordem: r => CONFIG.ETAPAS_EXP.filter(e => r[e.campo]).length,
      html: r => `<div class="etapas">${CONFIG.ETAPAS_EXP.map(e => {
        const feito = !!r[e.campo];
        return `<span class="etapa ${feito ? 'feita' : ''}" style="cursor:default" title="${U.esc(e.nome)}: ${feito ? U.esc(U.fmtDT(r[e.campo])) : 'pendente'}">${e.curto}</span>`;
      }).join('')}</div>` };
    const parado = { titulo: 'Última etapa', valor: r => this._ultimaEtapa(r),
      formato: r => { const d = this._ultimaEtapa(r); return d ? 'há ' + U.fmtDur((Date.now() - d) / 36e5) : ''; } };

    this.tab.and = new Tabela({ id: 'and', vazio: 'Nenhum carregamento em andamento.',
      colunas: [...filialCol, pedido,
        { titulo: 'Cliente', valor: r => r.cliente }, { titulo: 'Cidade/UF', valor: r => [r.cidade, r.uf].filter(Boolean).join(' / ') },
        { titulo: 'Paletes', valor: r => r.paletes === null ? null : +r.paletes, formato: r => r.paletes === null ? '' : U.fmtNum(r.paletes, 1), classe: 'num' },
        { titulo: 'Transportadora', valor: r => r.transportadora }, { titulo: 'Tipo', valor: r => r._tipo },
        { titulo: 'H.Prog', valor: r => r.hora_programada, formato: r => (r.hora_programada || '').slice(0, 5) },
        etapas, { titulo: 'Separação', ordem: r => r._sep, html: r => Dados.badgeSep(r._sep) }, parado,
        { titulo: 'Erro', ordem: r => (r._erro ? 1 : 0), html: r => Dados.badgeErro(r, 'tipo_erro') },
      ] });

    const lancBadge = r => r._lancado ? `<span class="badge b-ok">${U.esc(U.fmtD(r.data_lancamento))}</span>` : '<span class="badge b-warn">Pendente</span>';
    this.tab.recand = new Tabela({ id: 'recand', vazio: 'Nenhuma nota em andamento.',
      colunas: [...filialCol,
        { titulo: 'NF', valor: r => r.nf, html: r => `<strong>${U.cel(r.nf)}</strong>` },
        { titulo: 'Cliente / Filial', valor: r => r.cliente_filial }, { titulo: 'Transportadora', valor: r => r.transportadora },
        { titulo: 'Recebida em', valor: r => r.data_recebimento, formato: r => U.fmtD(r.data_recebimento) },
        { titulo: 'Lançamento', ordem: r => r.data_lancamento, html: lancBadge },
        { titulo: 'Dias sem lançar', classe: 'num', valor: r => this._diasParada(r), formato: r => { const d = this._diasParada(r); return d === null ? '' : d; } },
        { titulo: 'Armazém', valor: r => r.armazem }, { titulo: 'Observação', valor: r => r.observacao },
        { titulo: 'Erro', ordem: r => (r._erro ? 1 : 0), html: r => Dados.badgeErro(r, 'qual_erro') },
      ] });

    this.tab.rec = new Tabela({ id: 'rec', vazio: 'Nenhuma nota encontrada para os filtros.',
      colunas: [...filialCol,
        { titulo: 'NF', valor: r => r.nf, html: r => `<strong>${U.cel(r.nf)}</strong>` },
        { titulo: 'Cliente / Filial', valor: r => r.cliente_filial }, { titulo: 'Transportadora', valor: r => r.transportadora },
        { titulo: 'Recebida em', valor: r => r.data_recebimento, formato: r => U.fmtD(r.data_recebimento) },
        { titulo: 'Lançada em', valor: r => r.data_lancamento, formato: r => U.fmtD(r.data_lancamento) },
        { titulo: 'Dias p/ lançar', valor: r => r._diasLanc, classe: 'num' },
        { titulo: 'Armazém', valor: r => r.armazem }, { titulo: 'Observação', valor: r => r.observacao },
        { titulo: 'Status', ordem: r => r._lancado, html: r => r._lancado ? '<span class="badge b-ok">Lançada</span>' : '<span class="badge b-warn">Pendente</span>' },
        { titulo: 'Erro', ordem: r => (r._erro ? 1 : 0), html: r => Dados.badgeErro(r, 'qual_erro') },
        { titulo: 'Erro (detalhe)', valor: r => [r.categoria_erro, r.qual_erro].filter(Boolean).join(' — ') },
      ] });

    U.$('card-ana-filial').hidden = !comFilial;
    // reaplica dados já carregados (ao trocar filial a tabela é recriada)
    if (this.raw.exp.length || this.raw.and.length) this.aplicar(['exp', 'and', 'rec']);
  },

  _ultimaEtapa(r) {
    const ds = CONFIG.ETAPAS_EXP.map(e => U.parseDT(r[e.campo])).filter(Boolean);
    if (!ds.length) return U.parseDT(r.criado_em);
    return new Date(Math.max(...ds));
  },
  _diasParada(r) {
    if (r._lancado || !r.data_recebimento) return null;
    return Math.max(0, Math.round((new Date(U.hoje() + 'T12:00') - new Date(r.data_recebimento.slice(0, 10) + 'T12:00')) / 864e5));
  },

  /* ─────────────── KPIs ─────────────── */
  _kpis(id, lista) {
    U.$(id).innerHTML = lista.map(k => `
      <div class="kpi-card c-${k.cor || 'blue'}"${k.ajuda ? ` title="${U.esc(k.ajuda)}"` : ''}>
        <div class="kpi-icon"><i class="fas ${k.icone}"></i></div>
        <div class="kpi-value">${U.esc(k.valor)}</div>
        <div class="kpi-label">${U.esc(k.label)}</div>
        ${k.sub ? `<div class="kpi-sub">${U.esc(k.sub)}</div>` : ''}
      </div>`).join('');
  },

  kpiExp(d) {
    const n = d.length, cont = k => d.filter(r => r._atraso === k).length;
    const comDados = n - cont('SEM'), err = d.filter(r => r._erro).length;
    const med = campo => U.media(d.map(r => r[campo]).filter(x => x !== null));
    const pal = d.reduce((a, r) => a + (parseFloat(r.paletes) || 0), 0);
    const tipos = CONFIG.TIPOS_CARREGAMENTO.map(t => `${t}: ${d.filter(r => r._tipo === t).length}`).join(' · ');
    this._kpis('kpi-exp', [
      { valor: n.toLocaleString('pt-BR'), label: 'Pedidos', icone: 'fa-boxes', sub: tipos },
      { valor: U.fmtNum(pal, 1), label: 'Paletes', icone: 'fa-pallet', cor: 'amber' },
      { valor: U.fmtPct(cont('PRAZO'), comDados), label: 'No prazo', icone: 'fa-check-circle', cor: 'green',
        sub: `${cont('PRAZO')} de ${comDados} com dados`, ajuda: `Carregados em até ${CONFIG.LIMITE_ATRASO_H}h após a OC` },
      { valor: cont('TRANSP').toLocaleString('pt-BR'), label: 'Atraso transp.', icone: 'fa-truck', cor: 'orange' },
      { valor: cont('EXP').toLocaleString('pt-BR'), label: 'Atraso expedição', icone: 'fa-warehouse', cor: 'red',
        sub: cont('INDEF') ? `+${cont('INDEF')} sem hora de chegada` : '' },
      { valor: U.fmtPct(err, n), label: 'Taxa de erro', icone: 'fa-exclamation-triangle', cor: 'red', sub: `${err} pedido${err !== 1 ? 's' : ''} com erro` },
      { valor: U.fmtDur(med('_tSep')) || '—', label: 'Média separação', icone: 'fa-dolly-flatbed', cor: 'teal' },
      { valor: U.fmtDur(med('_tCarr')) || '—', label: 'Média carregamento', icone: 'fa-truck-loading', cor: 'teal', ajuda: 'Da chegada da transportadora até o fim do carregamento' },
      { valor: U.fmtDur(med('_lead')) || '—', label: 'Lead time médio', icone: 'fa-hourglass-half', cor: 'purple', ajuda: 'Do empenho até o carregamento' },
      { valor: cont('SEM').toLocaleString('pt-BR'), label: 'Sem dados de prazo', icone: 'fa-question', cor: 'gray', ajuda: 'Sem OC enviada ou sem data de carregamento' },
    ]);
  },

  kpiAnd(and, rec) {
    const s = k => and.filter(r => r._sep === k).length;
    const pal = and.reduce((a, r) => a + (parseFloat(r.paletes) || 0), 0);
    const aguardCarr = and.filter(r => r._sep === 'ok' && !r.data_carregamento).length;
    this._kpis('kpi-and', [
      { valor: and.length, label: 'Pedidos em andamento', icone: 'fa-clock', cor: 'orange' },
      { valor: U.fmtNum(pal, 1), label: 'Paletes', icone: 'fa-pallet', cor: 'amber' },
      { valor: s('no'), label: 'Separação não iniciada', icone: 'fa-pause-circle', cor: 'gray' },
      { valor: s('ini'), label: 'Em separação', icone: 'fa-hourglass-half', cor: 'amber' },
      { valor: aguardCarr, label: 'Separados aguardando carga', icone: 'fa-truck-loading', cor: 'blue' },
      { valor: rec.length, label: 'Notas em andamento', icone: 'fa-file-invoice', cor: 'teal' },
      { valor: rec.filter(r => !r._lancado).length, label: 'Notas sem lançamento', icone: 'fa-exclamation-circle', cor: 'red' },
    ]);
  },

  kpiRec(d) {
    const n = d.length, lanc = d.filter(r => r._lancado).length, err = d.filter(r => r._erro).length;
    const dias = U.media(d.map(r => r._diasLanc).filter(x => x !== null));
    this._kpis('kpi-rec', [
      { valor: n.toLocaleString('pt-BR'), label: 'Notas', icone: 'fa-file-invoice', cor: 'teal' },
      { valor: lanc.toLocaleString('pt-BR'), label: 'Lançadas', icone: 'fa-check-circle', cor: 'green' },
      { valor: (n - lanc).toLocaleString('pt-BR'), label: 'Pendentes', icone: 'fa-clock', cor: 'amber' },
      { valor: U.fmtPct(err, n), label: 'Taxa de erro', icone: 'fa-exclamation-circle', cor: 'red', sub: `${err} nota${err !== 1 ? 's' : ''} com erro` },
      { valor: dias === null ? '—' : U.fmtNum(dias, 1) + ' dia' + (dias >= 1.05 || dias < 0.95 ? 's' : ''), label: 'Média p/ lançar', icone: 'fa-hourglass-half', cor: 'purple', ajuda: 'Dias entre o recebimento e o lançamento' },
    ]);
  },

  /* ─────────────── ANÁLISES ─────────────── */
  _barra(pct, cor = 'var(--blue)', titulo = '') {
    if (pct === null || isNaN(pct)) return '<span class="muted">—</span>';
    const p = Math.max(0, Math.min(100, pct));
    return `<div class="barra" title="${U.esc(titulo)}"><div class="barra-trilho"><div class="barra-fill" style="width:${p}%;--bc:${cor}"></div></div><span class="barra-txt">${p.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span></div>`;
  },

  _agrupar(rows, chave) {
    const m = new Map();
    rows.forEach(r => { const k = chave(r) || '(não informado)'; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.entries()];
  },

  _resumoExp(rows) {
    const comDados = rows.filter(r => r._atraso !== 'SEM');
    return {
      n: rows.length,
      prazo: comDados.length ? rows.filter(r => r._atraso === 'PRAZO').length / comDados.length * 100 : null,
      comDados: comDados.length,
      atrTransp: rows.filter(r => r._atraso === 'TRANSP').length,
      erro: rows.length ? rows.filter(r => r._erro).length / rows.length * 100 : null,
      tCarr: U.media(rows.map(r => r._tCarr).filter(x => x !== null)),
      lead: U.media(rows.map(r => r._lead).filter(x => x !== null)),
      pal: rows.reduce((a, r) => a + (parseFloat(r.paletes) || 0), 0),
    };
  },

  renderAnalises() {
    const exp = this.raw.exp, rec = this.raw.rec;
    const verde = 'var(--green)', vermelho = 'var(--red)';

    // Por filial
    if (!this.filial) {
      const filiais = [...new Set([...exp.map(r => r.filial), ...rec.map(r => r.filial)])].filter(Boolean);
      const linhas = filiais.map(f => {
        const e = this._resumoExp(exp.filter(r => r.filial === f)), rr = rec.filter(r => r.filial === f);
        return { filial: f, ...e, notas: rr.length, erroRec: rr.length ? rr.filter(r => r._erro).length / rr.length * 100 : null };
      });
      this._tabAna('ana-filial', linhas, [
        { titulo: 'Filial', valor: r => r.filial },
        { titulo: 'Pedidos', valor: r => r.n, classe: 'num' },
        { titulo: 'Paletes', valor: r => r.pal, formato: r => U.fmtNum(r.pal, 1), classe: 'num' },
        { titulo: 'No prazo', ordem: r => r.prazo, html: r => this._barra(r.prazo, verde, `${r.comDados} pedidos com dados de prazo`) },
        { titulo: 'Erro expedição', ordem: r => r.erro, html: r => this._barra(r.erro, vermelho) },
        { titulo: 'Lead time', valor: r => r.lead, formato: r => U.fmtDur(r.lead), classe: 'num' },
        { titulo: 'Notas receb.', valor: r => r.notas, classe: 'num' },
        { titulo: 'Erro receb.', ordem: r => r.erroRec, html: r => this._barra(r.erroRec, vermelho) },
      ], 1, 'Sem dados no período.');
    }

    // Transportadoras
    const tr = this._agrupar(exp, r => (r.transportadora || '').trim()).map(([t, rows]) => ({ t, ...this._resumoExp(rows) }));
    this._tabAna('ana-transp', tr, [
      { titulo: 'Transportadora', valor: r => r.t },
      { titulo: 'Pedidos', valor: r => r.n, classe: 'num' },
      { titulo: 'No prazo', ordem: r => r.prazo, html: r => this._barra(r.prazo, verde, `${r.comDados} pedidos com dados de prazo`) },
      { titulo: 'Atrasos dela', valor: r => r.atrTransp, classe: 'num' },
      { titulo: 'T. carreg. médio', valor: r => r.tCarr, formato: r => U.fmtDur(r.tCarr), classe: 'num' },
    ], 1, 'Sem carregamentos no período.');

    // Erros por categoria
    const errCat = (rows, campoDesc) => {
      const erros = rows.filter(r => r._erro);
      return this._agrupar(erros, r => r.categoria_erro || 'Sem categoria (registro antigo)')
        .map(([c, rs]) => ({ c, n: rs.length, pct: rs.length / erros.length * 100,
                             ex: rs.map(r => r[campoDesc]).filter(Boolean).slice(0, 3).join(' · ') }));
    };
    const colsErr = [
      { titulo: 'Categoria', valor: r => r.c },
      { titulo: 'Ocorrências', valor: r => r.n, classe: 'num' },
      { titulo: '% dos erros', ordem: r => r.pct, html: r => this._barra(r.pct, vermelho) },
      { titulo: 'Exemplos', valor: r => r.ex },
    ];
    this._tabAna('ana-errexp', errCat(exp, 'tipo_erro'), colsErr, 1, 'Nenhum erro registrado no período. 🎉');
    this._tabAna('ana-errrec', errCat(rec, 'qual_erro'), colsErr, 1, 'Nenhum erro registrado no período. 🎉');

    // Qualidade dos dados
    const falta = (rows, teste) => rows.length ? rows.filter(teste).length : 0;
    const q = [
      ['Expedição', 'Sem OC enviada', falta(exp, r => !r.oc_enviada), exp.length],
      ['Expedição', 'Sem chegada da transportadora', falta(exp, r => !r.chegada_transportadora), exp.length],
      ['Expedição', 'Sem data de carregamento', falta(exp, r => !r.data_carregamento), exp.length],
      ['Expedição', 'Sem início/fim de separação', falta(exp, r => !r.sep_inicio || !r.sep_fim), exp.length],
      ['Expedição', 'Datas fora de ordem', falta(exp, r => r._inc.length), exp.length],
      ['Expedição', 'Sem transportadora', falta(exp, r => !r.transportadora && r._tipo !== 'Retira'), exp.length],
      ['Expedição', 'Erro sem categoria', falta(exp, r => r._erro && !r.categoria_erro), exp.length],
      ['Recebimento', 'Sem data de lançamento', falta(rec, r => !r.data_lancamento), rec.length],
      ['Recebimento', 'Sem armazém', falta(rec, r => !r.armazem), rec.length],
      ['Recebimento', 'Erro sem categoria', falta(rec, r => r._erro && !r.categoria_erro), rec.length],
    ].map(([area, campo, n, tot]) => ({ area, campo, n, pct: tot ? n / tot * 100 : null }));
    this._tabAna('ana-qual', q, [
      { titulo: 'Área', valor: r => r.area }, { titulo: 'Problema', valor: r => r.campo },
      { titulo: 'Registros', valor: r => r.n, classe: 'num' },
      { titulo: '% do total', ordem: r => r.pct, html: r => this._barra(r.pct, 'var(--purple)') },
    ], 2, 'Sem dados.', -1);
  },

  _tabAna(id, dados, colunas, colOrdem, vazio, dir = -1) {
    if (!this.tab[id]) this.tab[id] = new Tabela({ id, colunas, vazio, paginar: false });
    const t = this.tab[id];
    if (t.ordemCol === null) { t.ordemCol = colOrdem; t.ordemDir = dir; }
    t.setDados(dados);
  },

  /* ─────────────── CSV ─────────────── */
  exportar(tipo) {
    const d = this.filt[tipo];
    if (!d?.length) return U.toast('Nenhum dado para exportar.', 'err');
    const nomeFilial = (this.filial || 'todas').replace(/[^\w]+/g, '_');
    const sufixo = `${nomeFilial}_${U.hoje()}.csv`;
    const datas = r => [U.fmtDT(r.data_empenho), U.fmtDT(r.sep_inicio), U.fmtDT(r.sep_fim), U.fmtDT(r.oc_enviada), U.fmtDT(r.chegada_transportadora), U.fmtDT(r.data_carregamento)];
    const cabDatas = ['Empenho', 'Sep. início', 'Sep. fim', 'OC enviada', 'Chegada transp.', 'Carregamento'];
    const base = r => [r.filial, r.pedidos, r.cliente, r.cidade, r.uf, r.paletes ?? '', r.nota_fiscal, r.transportadora, r._tipo, r.hora_programada];
    const cabBase = ['Filial', 'Pedido', 'Cliente', 'Cidade', 'UF', 'Paletes', 'NF', 'Transportadora', 'Tipo', 'Hora prog.'];
    if (tipo === 'exp') {
      U.baixarCSV(`expedicao_${sufixo}`, [...cabBase, ...cabDatas, 'T. separação', 'T. carregamento', 'Lead time', 'Prazo', 'Houve erro', 'Categoria erro', 'Tipo erro', 'Finalizado em'],
        d.map(r => [...base(r), ...datas(r), U.fmtDur(r._tSep), U.fmtDur(r._tCarr), U.fmtDur(r._lead), ATRASO[r._atraso].txt, r.houve_erro, r.categoria_erro, r.tipo_erro, U.fmtDT(r.finalizado_em)]));
    } else if (tipo === 'and') {
      U.baixarCSV(`expedicao_andamento_${sufixo}`, [...cabBase, ...cabDatas, 'Separação', 'Houve erro', 'Categoria erro', 'Tipo erro'],
        d.map(r => [...base(r), ...datas(r), SEP_STATUS[r._sep].txt, r.houve_erro, r.categoria_erro, r.tipo_erro]));
    } else {
      U.baixarCSV(`recebimento${tipo === 'recand' ? '_andamento' : ''}_${sufixo}`,
        ['Filial', 'NF', 'Cliente/Filial', 'Transportadora', 'Recebida em', 'Lançada em', 'Dias p/ lançar', 'Armazém', 'Observação', 'Houve erro', 'Categoria erro', 'Qual erro', 'Finalizado em'],
        d.map(r => [r.filial, r.nf, r.cliente_filial, r.transportadora, U.fmtD(r.data_recebimento), U.fmtD(r.data_lancamento), r._diasLanc ?? '', r.armazem, r.observacao, r.houve_erro, r.categoria_erro, r.qual_erro, U.fmtDT(r.finalizado_em)]));
    }
    U.toast('CSV exportado!');
  },
};

document.addEventListener('DOMContentLoaded', () => Painel.init());
