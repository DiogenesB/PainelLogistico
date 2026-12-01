/* ============================================================================
   LANÇAMENTOS — supervisor (e master) registram expedição e recebimento
   ============================================================================ */
const T = CONFIG.TABELAS;
const TAB = {
  exp: { and: T.expAnd, hist: T.expHist, chave: 'pedidos', nome: 'pedido', rpc: 'finalizar_expedicao', desc: 'tipo_erro', prep: Dados.prepExp },
  rec: { and: T.recAnd, hist: T.recHist, chave: 'nf',      nome: 'NF',     rpc: 'finalizar_recebimento', desc: 'qual_erro', prep: Dados.prepRec },
};

const Sup = {
  filial: null,
  and:  { exp: [], rec: [] },
  hist: { exp: [], rec: [] },
  histCarregado: { exp: false, rec: false },
  form: {}, tab: {},
  imp: null,

  async init() {
    await Auth.iniciar({ papeis: ['master', 'supervisor'], pagina: 'supervisor' });
    if (!(await this.montarFilial())) return;
    this.form.exp = new Formulario(U.$('form-exp'), CAMPOS.exp, 'n-exp');
    this.form.rec = new Formulario(U.$('form-rec'), CAMPOS.rec, 'n-rec');
    this.montarTabelas();
    this.bind();
    ['exp', 'rec'].forEach(t => { U.$(`h-${t}-de`).value = U.hoje(-30); U.$(`h-${t}-ate`).value = U.hoje(); });
    this.trocarAba(localStorage.getItem('sup.aba') || 'exp');
    await this.carregarAnd();
    this.carregarSugestoes();
    this.tempoReal();
  },

  /* ─────────────── FILIAL ─────────────── */
  async montarFilial() {
    if (!Auth.ehMaster) {
      this.filial = Auth.perfil.filial;
      if (!this.filial) {
        U.$('aviso-filial').hidden = false;
        U.$('aviso-filial').innerHTML = '<i class="fas fa-exclamation-triangle"></i> Seu usuário não tem filial definida. Peça a um usuário master para configurar.';
        document.querySelectorAll('.panel').forEach(p => p.hidden = true);
        return false;
      }
      return true;
    }
    const filiais = await Auth.filiais();
    const salva = localStorage.getItem('sup.filial');
    this.filial = filiais.includes(salva) ? salva : filiais[0];
    U.$('topbar-extra').innerHTML = `<label class="muted" for="sel-filial" style="font-size:.7rem">Lançando em</label>
      <select class="top-select" id="sel-filial">${filiais.map(f =>
        `<option value="${U.esc(f)}" ${f === this.filial ? 'selected' : ''}>${U.esc(f)}</option>`).join('')}</select>`;
    U.$('aviso-filial').hidden = !!salva;
    U.$('sel-filial').onchange = e => {
      this.filial = e.target.value;
      localStorage.setItem('sup.filial', this.filial);
      U.$('aviso-filial').hidden = true;
      this.histCarregado = { exp: false, rec: false };
      this.carregarAnd(); this.carregarSugestoes();
      const aba = localStorage.getItem('sup.aba');
      if (aba === 'expH') this.carregarHist('exp');
      if (aba === 'recH') this.carregarHist('rec');
      U.toast(`Agora lançando em ${this.filial}`, 'inf');
    };
    return true;
  },

  /* ─────────────── EVENTOS ─────────────── */
  bind() {
    document.querySelectorAll('.tab-btn').forEach(b => b.onclick = () => this.trocarAba(b.dataset.tab));
    document.querySelectorAll('[data-salvar]').forEach(b => b.onclick = () => this.salvarNovo(b.dataset.salvar, b));
    document.querySelectorAll('[data-limpar-form]').forEach(b => b.onclick = () => this.form[b.dataset.limparForm].limpar());
    document.querySelectorAll('[data-importar]').forEach(b => b.onclick = () => this.abrirImport(b.dataset.importar));
    document.querySelectorAll('[data-fechar]').forEach(b => b.onclick = () => U.fecharModal(b.dataset.fechar));
    document.querySelectorAll('.modal-bg').forEach(m => m.addEventListener('click', e => { if (e.target === m) U.fecharModal(m.id); }));
    document.querySelectorAll('[data-recolher]').forEach(b => {
      const t = b.dataset.recolher, corpo = U.$(`corpo-novo-${t}`);
      const aplicar = fechado => { corpo.hidden = fechado; b.innerHTML = `<i class="fas fa-chevron-${fechado ? 'down' : 'up'}"></i>`; };
      aplicar(localStorage.getItem(`sup.recolher.${t}`) === '1');
      b.onclick = () => { const f = !corpo.hidden; aplicar(f); localStorage.setItem(`sup.recolher.${t}`, f ? '1' : '0'); };
    });
    // Enter no formulário = salvar (exceto em textarea)
    ['exp', 'rec'].forEach(t => U.$(`form-${t}`).addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); this.salvarNovo(t, document.querySelector(`[data-salvar="${t}"]`)); }
    }));
    ['exp', 'rec'].forEach(t => {
      U.$(`busca-${t}`).addEventListener('input', U.debounce(() => this.renderAnd(t), 200));
      U.$(`h-${t}-busca`).addEventListener('input', U.debounce(() => this.renderHist(t), 200));
      U.$(`h-${t}-de`).addEventListener('change', () => this.carregarHist(t));
      U.$(`h-${t}-ate`).addEventListener('change', () => this.carregarHist(t));
    });
    document.querySelectorAll('[data-hlimpar]').forEach(b => b.onclick = () => {
      const t = b.dataset.hlimpar;
      U.$(`h-${t}-de`).value = U.hoje(-30); U.$(`h-${t}-ate`).value = U.hoje(); U.$(`h-${t}-busca`).value = '';
      this.carregarHist(t);
    });
    document.querySelectorAll('[data-hcsv]').forEach(b => b.onclick = () => this.exportar(b.dataset.hcsv));
    // ações dentro das tabelas (delegação)
    ['exp', 'rec', 'expH', 'recH'].forEach(id => U.$(`tbl-${id}`).addEventListener('click', e => this.acaoTabela(e, id)));
  },

  trocarAba(aba) {
    if (!U.$(`panel-${aba}`)) aba = 'exp';
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === aba));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === `panel-${aba}`));
    localStorage.setItem('sup.aba', aba);
    if (aba === 'expH' && !this.histCarregado.exp) this.carregarHist('exp');
    if (aba === 'recH' && !this.histCarregado.rec) this.carregarHist('rec');
  },

  acaoTabela(e, tabelaId) {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    const tipo = tabelaId.startsWith('exp') ? 'exp' : 'rec';
    const origem = tabelaId.endsWith('H') ? 'hist' : 'and';
    const id = b.dataset.id;
    switch (b.dataset.acao) {
      case 'etapa':     return this.marcarEtapa(id, b.dataset.campo);
      case 'lancar':    return this.lancarHoje(id);
      case 'editar':    return this.editar(tipo, origem, id);
      case 'finalizar': return this.finalizar(tipo, id);
      case 'excluir':   return this.excluir(tipo, id);
    }
  },

  /* ─────────────── CARREGAR ─────────────── */
  async carregarAnd(silencioso = false) {
    const filial = this.filial;
    try {
      const [exp, rec] = await Promise.all(['exp', 'rec'].map(t =>
        U.buscarTudo(() => sb.from(TAB[t].and).select('*').eq('filial', filial).order('criado_em', { ascending: false }).order('id'))));
      if (filial !== this.filial) return;
      this.and.exp = exp.map(Dados.prepExp);
      this.and.rec = rec.map(Dados.prepRec);
      this.renderAnd('exp', silencioso); this.renderAnd('rec', silencioso);
    } catch (e) { U.toast('Erro ao carregar: ' + U.msgErro(e), 'err'); }
  },

  async carregarHist(tipo) {
    const filial = this.filial, de = U.$(`h-${tipo}-de`).value, ate = U.$(`h-${tipo}-ate`).value;
    U.overlay(true, 'Carregando histórico…');
    try {
      const dados = await U.buscarTudo(() => {
        let q = sb.from(TAB[tipo].hist).select('*').eq('filial', filial);
        if (de) q = q.gte('finalizado_em', U.inicioDia(de));
        if (ate) q = q.lte('finalizado_em', U.fimDia(ate));
        return q.order('finalizado_em', { ascending: false }).order('id');
      });
      if (filial !== this.filial) return;
      this.hist[tipo] = dados.map(TAB[tipo].prep);
      this.histCarregado[tipo] = true;
      this.renderHist(tipo);
    } catch (e) { U.toast('Erro ao carregar histórico: ' + U.msgErro(e), 'err'); }
    finally { U.overlay(false); }
  },

  async carregarSugestoes() {
    const filial = this.filial;
    try {
      const [e, r] = await Promise.all([
        sb.from(T.expHist).select('cliente,cidade,transportadora').eq('filial', filial).order('finalizado_em', { ascending: false }).limit(1000),
        sb.from(T.recHist).select('cliente_filial,transportadora,armazem').eq('filial', filial).order('finalizado_em', { ascending: false }).limit(1000),
      ]);
      if (filial !== this.filial) return;
      const exp = [...(e.data || []), ...this.and.exp], rec = [...(r.data || []), ...this.and.rec];
      const preencher = (id, valores) => { U.$(id).innerHTML = valores.slice(0, 500).map(v => `<option value="${U.esc(v)}">`).join(''); };
      preencher('dl-cliente', Dados.distintos(exp, 'cliente'));
      preencher('dl-cidade', Dados.distintos(exp, 'cidade'));
      preencher('dl-transportadora', Dados.distintos([...exp, ...rec], 'transportadora'));
      preencher('dl-cliente_filial', Dados.distintos(rec, 'cliente_filial'));
      preencher('dl-armazem', Dados.distintos(rec, 'armazem'));
    } catch { /* sugestões são opcionais */ }
  },

  tempoReal() {
    const recarregar = U.debounce(() => this.carregarAnd(true), 800);
    const live = U.$('live');
    sb.channel('lancamentos')
      .on('postgres_changes', { event: '*', schema: 'public', table: T.expAnd }, recarregar)
      .on('postgres_changes', { event: '*', schema: 'public', table: T.recAnd }, recarregar)
      .subscribe(status => {
        const ok = status === 'SUBSCRIBED';
        live.classList.toggle('off', !ok);
        live.lastChild.textContent = ok ? ' Tempo real' : ' Offline';
        live.title = ok ? 'A lista atualiza sozinha quando outra pessoa salva' : 'Sem tempo real: atualiza a cada 2 min';
      });
    setInterval(() => this.carregarAnd(true), 2 * 60000);
  },

  /* ─────────────── TABELAS ─────────────── */
  montarTabelas() {
    const acoes = (r, prontoFinalizar) => `<div class="row-actions">
      <button class="icon-btn" data-acao="editar" data-id="${U.esc(r.id)}" title="Editar" aria-label="Editar"><i class="fas fa-pencil-alt"></i></button>
      <button class="icon-btn fin${prontoFinalizar ? ' pronto' : ''}" data-acao="finalizar" data-id="${U.esc(r.id)}" title="Finalizar e mover ao histórico" aria-label="Finalizar"><i class="fas fa-flag-checkered"></i></button>
      <button class="icon-btn del" data-acao="excluir" data-id="${U.esc(r.id)}" title="Excluir" aria-label="Excluir"><i class="fas fa-trash"></i></button></div>`;
    const pedido = { titulo: 'Pedido', valor: r => r.pedidos,
      html: r => `<strong>${U.cel(r.pedidos)}</strong>${r._inc.length ? ` <i class="fas fa-exclamation-triangle" style="color:var(--amber)" title="${U.esc(r._inc.join(' · '))}"></i>` : ''}` };
    const paletes = { titulo: 'Paletes', classe: 'num', valor: r => r.paletes === null ? null : +r.paletes, formato: r => r.paletes === null ? '' : U.fmtNum(r.paletes, 1) };
    const etapas = { titulo: 'Etapas (clique para marcar agora)', ordem: r => CONFIG.ETAPAS_EXP.filter(e => r[e.campo]).length,
      html: r => {
        const prox = CONFIG.ETAPAS_EXP.find(e => !r[e.campo]);
        return `<div class="etapas">${CONFIG.ETAPAS_EXP.map(e => {
          const feito = r[e.campo];
          const tit = feito ? `${e.nome}: ${U.fmtDT(feito)} (clique para editar)` : `Marcar "${e.nome}" agora`;
          return `<button class="etapa${feito ? ' feita' : ''}${prox === e ? ' proxima' : ''}" ${feito ? `data-acao="editar"` : `data-acao="etapa" data-campo="${e.campo}"`} data-id="${U.esc(r.id)}" title="${U.esc(tit)}">${feito ? '<i class="fas fa-check" style="font-size:.5rem"></i>' : ''}${e.curto}</button>`;
        }).join('')}</div>`;
      } };
    const erro = desc => ({ titulo: 'Erro', ordem: r => (r._erro ? 1 : 0), html: r => Dados.badgeErro(r, desc) });

    this.tab.exp = new Tabela({ id: 'exp', vazio: 'Nenhum pedido em andamento. Preencha o formulário acima ou importe uma planilha.',
      colunas: [pedido, { titulo: 'Cliente', valor: r => r.cliente },
        { titulo: 'Cidade/UF', valor: r => [r.cidade, r.uf].filter(Boolean).join(' / ') }, paletes,
        { titulo: 'NF', valor: r => r.nota_fiscal }, { titulo: 'Transportadora', valor: r => r.transportadora },
        { titulo: 'Tipo', valor: r => r._tipo }, { titulo: 'H.Prog', valor: r => (r.hora_programada || '').slice(0, 5) },
        etapas, erro('tipo_erro'),
        { titulo: 'Ações', ordem: false, html: r => acoes(r, !!r.data_carregamento) }] });

    const diasParado = r => r._lancado || !r.data_recebimento ? null
      : Math.max(0, Math.round((new Date(U.hoje() + 'T12:00') - new Date(String(r.data_recebimento).slice(0, 10) + 'T12:00')) / 864e5));
    this.tab.rec = new Tabela({ id: 'rec', vazio: 'Nenhuma nota em andamento.',
      colunas: [{ titulo: 'NF', valor: r => r.nf, html: r => `<strong>${U.cel(r.nf)}</strong>` },
        { titulo: 'Cliente / Filial', valor: r => r.cliente_filial }, { titulo: 'Transportadora', valor: r => r.transportadora },
        { titulo: 'Recebida em', valor: r => r.data_recebimento, formato: r => U.fmtD(r.data_recebimento) },
        { titulo: 'Lançamento', ordem: r => r.data_lancamento, html: r => r._lancado
          ? `<span class="badge b-ok">${U.esc(U.fmtD(r.data_lancamento))}</span>`
          : `<button class="btn-lancar" data-acao="lancar" data-id="${U.esc(r.id)}" title="Marcar lançamento com a data de hoje">Lançar hoje</button>` },
        { titulo: 'Dias sem lançar', classe: 'num', valor: diasParado },
        { titulo: 'Armazém', valor: r => r.armazem }, { titulo: 'Observação', valor: r => r.observacao },
        erro('qual_erro'), { titulo: 'Ações', ordem: false, html: r => acoes(r, r._lancado) }] });

    const btnEditar = r => `<button class="icon-btn" data-acao="editar" data-id="${U.esc(r.id)}" title="${Auth.ehMaster ? 'Editar' : 'Editar erro'}" aria-label="Editar"><i class="fas fa-pencil-alt"></i></button>`;
    const fin = { titulo: 'Finalizado em', valor: r => r._dFin, formato: r => U.fmtDT(r.finalizado_em) };
    this.tab.expH = new Tabela({ id: 'expH', vazio: 'Nenhum carregamento finalizado no período.',
      linhaClasse: r => ATRASO[r._atraso]?.linha || '',
      colunas: [pedido, { titulo: 'Cliente', valor: r => r.cliente },
        { titulo: 'Cidade/UF', valor: r => [r.cidade, r.uf].filter(Boolean).join(' / ') }, paletes,
        { titulo: 'NF', valor: r => r.nota_fiscal }, { titulo: 'Transportadora', valor: r => r.transportadora }, { titulo: 'Tipo', valor: r => r._tipo },
        { titulo: 'Carregamento', valor: r => r._dCarr, formato: r => U.fmtDT(r.data_carregamento) },
        { titulo: 'Lead time', classe: 'num', valor: r => r._lead, formato: r => U.fmtDur(r._lead) },
        { titulo: 'Prazo', ordem: r => r._atraso, html: r => Dados.badgeAtraso(r._atraso) },
        erro('tipo_erro'), { titulo: 'Erro (detalhe)', valor: r => [r.categoria_erro, r.tipo_erro].filter(Boolean).join(' — ') },
        fin, { titulo: 'Por', valor: r => (r.finalizado_por || '').split('@')[0] },
        { titulo: '', ordem: false, html: btnEditar }] });

    this.tab.recH = new Tabela({ id: 'recH', vazio: 'Nenhuma nota finalizada no período.',
      colunas: [{ titulo: 'NF', valor: r => r.nf, html: r => `<strong>${U.cel(r.nf)}</strong>` },
        { titulo: 'Cliente / Filial', valor: r => r.cliente_filial }, { titulo: 'Transportadora', valor: r => r.transportadora },
        { titulo: 'Recebida em', valor: r => r.data_recebimento, formato: r => U.fmtD(r.data_recebimento) },
        { titulo: 'Lançada em', valor: r => r.data_lancamento, formato: r => U.fmtD(r.data_lancamento) },
        { titulo: 'Armazém', valor: r => r.armazem }, { titulo: 'Observação', valor: r => r.observacao },
        erro('qual_erro'), { titulo: 'Erro (detalhe)', valor: r => [r.categoria_erro, r.qual_erro].filter(Boolean).join(' — ') },
        fin, { titulo: '', ordem: false, html: btnEditar }] });
  },

  _buscar(rows, inputId) {
    const termos = (U.$(inputId).value || '').split(',').map(t => U.semAcento(t.trim())).filter(Boolean);
    return termos.length ? rows.filter(r => termos.some(t => r._busca.includes(t))) : rows;
  },

  renderAnd(tipo, manterPagina = false) {
    this.tab[tipo].setDados(this._buscar(this.and[tipo], `busca-${tipo}`), manterPagina);
    U.setText(`bdg-${tipo}`, this.and[tipo].length);
  },

  renderHist(tipo) {
    const d = this._buscar(this.hist[tipo], `h-${tipo}-busca`);
    this.tab[`${tipo}H`].setDados(d);
    U.setText(`hint-${tipo}H`, `${d.length.toLocaleString('pt-BR')} registro${d.length !== 1 ? 's' : ''}` + (Auth.ehMaster ? '' : ' · registros finalizados: só o erro pode ser editado'));
    const err = d.filter(r => r._erro).length;
    const card = (v, l, cor, icone) => `<div class="kpi-card c-${cor}"><div class="kpi-icon"><i class="fas ${icone}"></i></div><div class="kpi-value">${U.esc(v)}</div><div class="kpi-label">${l}</div></div>`;
    if (tipo === 'exp') {
      const comDados = d.filter(r => r._atraso !== 'SEM'), prazo = d.filter(r => r._atraso === 'PRAZO').length;
      U.$('kpi-expH').innerHTML = card(d.length, 'Pedidos', 'blue', 'fa-boxes')
        + card(U.fmtNum(d.reduce((a, r) => a + (parseFloat(r.paletes) || 0), 0), 1), 'Paletes', 'amber', 'fa-pallet')
        + card(U.fmtPct(prazo, comDados.length), 'No prazo', 'green', 'fa-check-circle')
        + card(err, 'Com erro', 'red', 'fa-exclamation-triangle') + card(U.fmtPct(err, d.length), 'Taxa de erro', 'red', 'fa-percent');
    } else {
      const lanc = d.filter(r => r._lancado).length;
      U.$('kpi-recH').innerHTML = card(d.length, 'Notas', 'teal', 'fa-file-invoice') + card(lanc, 'Lançadas', 'green', 'fa-check-circle')
        + card(d.length - lanc, 'Pendentes', 'amber', 'fa-clock') + card(err, 'Com erro', 'red', 'fa-exclamation-circle')
        + card(U.fmtPct(err, d.length), 'Taxa de erro', 'red', 'fa-percent');
    }
  },

  _achar(tipo, origem, id) { return this[origem][tipo].find(r => String(r.id) === String(id)); },

  /* ─────────────── NOVO REGISTRO ─────────────── */
  async salvarNovo(tipo, btn) {
    if (btn?.disabled) return;
    const form = this.form[tipo], o = form.get();
    const v = form.validar(o);
    if (!v.ok) return U.toast('Confira os campos destacados.', 'err');
    if (v.avisos.length && !(await U.confirmar({ titulo: 'Confirmar datas?', texto: v.avisos.join(' · '), icone: 'fa-exclamation-triangle', cor: 'amber', botao: 'Salvar assim mesmo' }))) return;

    btn && (btn.disabled = true);
    try {
      const dup = await this._duplicado(tipo, o[TAB[tipo].chave]);
      if (dup && !(await U.confirmar({ titulo: `${TAB[tipo].nome} ${o[TAB[tipo].chave]} já existe`, texto: dup + ' Cadastrar de novo mesmo assim?', icone: 'fa-copy', cor: 'amber', botao: 'Cadastrar mesmo assim' }))) return;
      const linha = { ...o, filial: this.filial, status: 'em_andamento', criado_em: new Date().toISOString(), criado_por: Auth.user.email };
      const { error } = await sb.from(TAB[tipo].and).insert(linha);
      if (error) throw error;
      U.toast(tipo === 'exp' ? `Pedido ${o.pedidos} salvo!` : `NF ${o.nf} salva!`);
      form.limpar();
      U.$(form.id(TAB[tipo].chave)).focus();
      await this.carregarAnd(true);
    } catch (e) { U.toast('Erro ao salvar: ' + U.msgErro(e), 'err', { dur: 6000 }); }
    finally { btn && (btn.disabled = false); }
  },

  async _duplicado(tipo, valor) {
    if (!valor) return null;
    const naLista = this.and[tipo].find(r => String(r[TAB[tipo].chave]).trim() === String(valor).trim());
    if (naLista) return 'Ele já está na lista de andamento.';
    const { data } = await sb.from(TAB[tipo].hist).select('finalizado_em').eq('filial', this.filial).eq(TAB[tipo].chave, valor).limit(1);
    return data?.length ? `Ele já foi finalizado em ${U.fmtDT(data[0].finalizado_em)}.` : null;
  },

  /* ─────────────── AÇÕES RÁPIDAS ─────────────── */
  async _atualizar(tipo, origem, id, campos) {
    const { data, error } = await sb.from(TAB[tipo][origem]).update({ ...campos, atualizado_em: new Date().toISOString(), atualizado_por: Auth.user.email })
      .eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Registro não encontrado ou sem permissão (talvez já tenha sido finalizado).');
  },

  async marcarEtapa(id, campo) {
    const r = this._achar('exp', 'and', id); if (!r) return;
    const etapa = CONFIG.ETAPAS_EXP.find(e => e.campo === campo);
    const agora = new Date().toISOString();
    const problemas = Dados.problemasOrdem({ ...r, [campo]: agora }).filter(p => p.a === campo || p.b === campo);
    if (problemas.length && !(await U.confirmar({ titulo: 'Datas fora de ordem', texto: problemas.map(p => p.msg).join(' · ') + '. Marcar mesmo assim?', icone: 'fa-exclamation-triangle', cor: 'amber', botao: 'Marcar' }))) return;
    try {
      await this._atualizar('exp', 'and', id, { [campo]: agora });
      r[campo] = agora; Dados.prepExp(r); this.renderAnd('exp', true);
      U.toast(`${etapa.nome} marcado às ${U.fmtDT(agora).slice(11)} — pedido ${r.pedidos}`, 'ok', {
        acao: { label: 'Desfazer', fn: async () => {
          try { await this._atualizar('exp', 'and', id, { [campo]: null }); r[campo] = null; Dados.prepExp(r); this.renderAnd('exp', true); }
          catch (e) { U.toast('Não foi possível desfazer: ' + U.msgErro(e), 'err'); }
        } } });
    } catch (e) { U.toast('Erro: ' + U.msgErro(e), 'err'); }
  },

  async lancarHoje(id) {
    const r = this._achar('rec', 'and', id); if (!r) return;
    const hoje = U.hoje();
    if (r.data_recebimento && hoje < String(r.data_recebimento).slice(0, 10)) return U.toast('A data de recebimento está no futuro. Corrija pelo editar.', 'err');
    try {
      await this._atualizar('rec', 'and', id, { data_lancamento: hoje });
      r.data_lancamento = hoje; Dados.prepRec(r); this.renderAnd('rec', true);
      U.toast(`NF ${r.nf} lançada hoje.`, 'ok', { acao: { label: 'Desfazer', fn: async () => {
        try { await this._atualizar('rec', 'and', id, { data_lancamento: null }); r.data_lancamento = null; Dados.prepRec(r); this.renderAnd('rec', true); }
        catch (e) { U.toast('Não foi possível desfazer: ' + U.msgErro(e), 'err'); }
      } } });
    } catch (e) { U.toast('Erro: ' + U.msgErro(e), 'err'); }
  },

  /* ─────────────── FINALIZAR / EXCLUIR ─────────────── */
  async finalizar(tipo, id) {
    const r = this._achar(tipo, 'and', id); if (!r) return;
    const item = (ok, txt) => `<li><i class="fas ${ok ? 'fa-check' : 'fa-exclamation-triangle'}"></i> ${U.esc(txt)}</li>`;
    let lista, titulo;
    if (tipo === 'exp') {
      titulo = `Finalizar pedido ${r.pedidos}?`;
      lista = CONFIG.ETAPAS_EXP.map(e => item(!!r[e.campo], r[e.campo] ? `${e.nome}: ${U.fmtDT(r[e.campo])}` : `${e.nome}: não preenchido`)).join('')
        + `<li style="margin-top:6px">Resultado: ${Dados.badgeAtraso(r._atraso)}</li>`
        + (r._inc.length ? item(false, r._inc.join(' · ')) : '');
    } else {
      titulo = `Finalizar NF ${r.nf}?`;
      lista = item(!!r.data_recebimento, `Recebida: ${U.fmtD(r.data_recebimento) || 'não preenchido'}`)
        + item(!!r.data_lancamento, `Lançada: ${U.fmtD(r.data_lancamento) || 'não preenchido'}`)
        + item(!!r.armazem, `Armazém: ${r.armazem || 'não preenchido'}`);
    }
    const ok = await U.confirmar({ titulo, icone: 'fa-flag-checkered', cor: 'green', botao: 'Finalizar', botaoCor: 'btn-green',
      html: `<ul class="checklist">${lista}</ul><p class="confirm-text" style="margin-top:10px">Depois de finalizado, o registro vai para o histórico e só o erro poderá ser alterado.</p>` });
    if (!ok) return;
    U.overlay(true, 'Finalizando…');
    try {
      const { error } = await sb.rpc(TAB[tipo].rpc, { p_id: String(id) });
      if (error) {
        if (/could not find the function|does not exist/i.test(error.message)) throw new Error('Função de finalização não encontrada. Rode a migração supabase/migrations/001 no Supabase.');
        throw error;
      }
      U.toast('Finalizado e movido ao histórico!');
      await this.carregarAnd(true);
      this.histCarregado[tipo] = false;
    } catch (e) { U.toast('Erro ao finalizar: ' + U.msgErro(e), 'err', { dur: 7000 }); }
    finally { U.overlay(false); }
  },

  async excluir(tipo, id) {
    const r = this._achar(tipo, 'and', id); if (!r) return;
    const ident = tipo === 'exp' ? `pedido ${r.pedidos} (${r.cliente || '—'})` : `NF ${r.nf} (${r.cliente_filial || '—'})`;
    if (!(await U.confirmar({ titulo: 'Excluir registro?', texto: `Vai excluir o ${ident}. Essa ação não pode ser desfeita.`, icone: 'fa-trash', cor: 'red', botao: 'Excluir', botaoCor: 'btn-red' }))) return;
    try {
      const { data, error } = await sb.from(TAB[tipo].and).delete().eq('id', id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Registro não encontrado ou sem permissão.');
      U.toast('Registro excluído.', 'inf');
      await this.carregarAnd(true);
    } catch (e) { U.toast('Erro ao excluir: ' + U.msgErro(e), 'err'); }
  },

  /* ─────────────── EDITAR ─────────────── */
  editar(tipo, origem, id) {
    const r = this._achar(tipo, origem, id); if (!r) return;
    const antigo = U.$('form-editar'), novo = document.createElement('form');
    novo.id = 'form-editar'; novo.noValidate = true; antigo.replaceWith(novo);
    const form = new Formulario(novo, CAMPOS[tipo], 'ed');
    form.set(r);
    const travado = origem === 'hist' && !Auth.ehMaster;
    if (travado) form.somente(f => f.erro);
    const ident = tipo === 'exp' ? `Pedido ${r.pedidos}` : `NF ${r.nf}`;
    U.$('m-editar-titulo').innerHTML = `<i class="fas fa-edit" style="color:var(--${tipo === 'exp' ? 'blue' : 'teal'})"></i> Editar ${U.esc(ident)}`;
    const info = U.$('m-editar-info');
    info.hidden = origem !== 'hist';
    info.innerHTML = origem === 'hist'
      ? `<i class="fas fa-lock"></i> Registro finalizado em ${U.esc(U.fmtDT(r.finalizado_em))} por ${U.esc(r.finalizado_por || '—')}. `
        + (travado ? 'Só os campos de erro podem ser alterados.' : 'Como master, você pode corrigir qualquer campo.')
      : '';
    const btn = U.$('m-editar-salvar');
    btn.className = `btn ${tipo === 'exp' ? 'btn-blue' : 'btn-teal'}`;
    btn.onclick = async () => {
      const o = form.get(), v = form.validar(o);
      if (!v.ok) return;
      if (v.avisos.length && !(await U.confirmar({ titulo: 'Confirmar datas?', texto: v.avisos.join(' · '), icone: 'fa-exclamation-triangle', cor: 'amber', botao: 'Salvar assim mesmo' }))) return;
      btn.disabled = true;
      try {
        await this._atualizar(tipo, origem, id, o);
        U.fecharModal('m-editar'); U.toast('Alterações salvas!');
        if (origem === 'and') await this.carregarAnd(true); else await this.carregarHist(tipo);
      } catch (e) { U.toast('Erro ao salvar: ' + U.msgErro(e), 'err', { dur: 6000 }); }
      finally { btn.disabled = false; }
    };
    U.abrirModal('m-editar');
  },

  /* ─────────────── IMPORTAÇÃO ─────────────── */
  abrirImport(tipo) {
    this.imp = { tipo, prontos: [] };
    U.setText('imp-titulo', `Importar ${IMPORT[tipo].titulo} — ${this.filial}`);
    U.$('imp-arquivo').value = ''; U.$('imp-colar').value = '';
    U.setText('imp-arquivo-nome', 'Escolher arquivo…');
    U.$('imp-mapa').innerHTML = ''; U.$('imp-previa').innerHTML = ''; U.setText('imp-resumo', '');
    U.$('imp-confirmar').disabled = true;
    U.$('imp-modelo').onclick = e => { e.preventDefault(); IMPORT.modelo(tipo); };
    U.$('imp-arquivo').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      U.setText('imp-arquivo-nome', f.name);
      try { this._processarImport(await IMPORT.lerArquivo(f)); }
      catch (err) { U.toast(U.msgErro(err), 'err', { dur: 6000 }); }
    };
    U.$('imp-colar').oninput = U.debounce(e => { if (e.target.value.trim()) this._processarImport(U.lerCSV(e.target.value)); }, 400);
    U.$('imp-confirmar').onclick = () => this._confirmarImport();
    U.abrirModal('m-importar');
  },

  async _processarImport(linhas) {
    const { tipo } = this.imp, cfg = IMPORT[tipo], chave = TAB[tipo].chave;
    const { mapa, registros } = IMPORT.interpretar(tipo, linhas);
    U.$('imp-mapa').innerHTML = `<div class="imp-mapa">${mapa.map(c => c.idx >= 0
      ? `<span class="badge b-ok" title="Coluna encontrada na planilha"><i class="fas fa-check"></i> ${U.esc(c.nome)}</span>`
      : `<span class="badge b-gray" title="Coluna não encontrada — ficará vazia"><i class="fas fa-minus"></i> ${U.esc(c.nome)}</span>`).join('')}</div>`;
    if (mapa.find(c => c.c === chave).idx < 0) {
      U.$('imp-previa').innerHTML = `<div class="form-alert err"><i class="fas fa-times-circle"></i> Não achei a coluna "${U.esc(cfg.colunas[0].nome)}" no cabeçalho. Confira a 1ª linha ou use a planilha modelo.</div>`;
      U.$('imp-confirmar').disabled = true; return;
    }
    // já existentes (andamento + histórico)
    const valores = [...new Set(registros.map(r => r.o[chave]).filter(Boolean))];
    const existentes = new Set(this.and[tipo].map(r => String(r[chave])));
    for (let i = 0; i < valores.length; i += 200) {
      const { data } = await sb.from(TAB[tipo].hist).select(chave).eq('filial', this.filial).in(chave, valores.slice(i, i + 200));
      (data || []).forEach(r => existentes.add(String(r[chave])));
    }
    const obrig = tipo === 'exp' ? [['pedidos', 'Pedido'], ['cliente', 'Cliente']] : [['nf', 'NF'], ['cliente_filial', 'Cliente/Filial'], ['data_recebimento', 'Data recebimento']];
    const vistos = new Set();
    registros.forEach(r => {
      const faltando = obrig.filter(([c]) => !r.o[c]).map(([, n]) => n);
      if (faltando.length) r.problemas.unshift('Falta ' + faltando.join(', '));
      const k = String(r.o[chave] ?? '');
      if (existentes.has(k)) r.status = 'dup';
      else if (vistos.has(k)) r.status = 'rep';
      else if (faltando.length) r.status = 'erro';
      else r.status = 'ok';
      vistos.add(k);
    });
    this.imp.prontos = registros.filter(r => r.status === 'ok');
    const st = { ok: '<span class="badge b-ok">Pronta</span>', dup: '<span class="badge b-warn">Já cadastrada</span>',
                 rep: '<span class="badge b-warn">Repetida na planilha</span>', erro: '<span class="badge b-err">Com problema</span>' };
    const cols = cfg.colunas.filter(c => mapa.find(m => m.c === c.c).idx >= 0);
    U.$('imp-previa').innerHTML = `<div class="tbl-scroll"><table class="data-table"><thead><tr><th>Linha</th><th>Status</th>${cols.map(c => `<th>${U.esc(c.nome)}</th>`).join('')}<th>Observação</th></tr></thead><tbody>
      ${registros.slice(0, 300).map(r => `<tr><td class="num">${r.linha}</td><td>${st[r.status]}</td>${cols.map(c => {
        const v = r.o[c.c];
        return `<td>${U.cel(c.tipo === 'dt' ? U.fmtDT(v) : c.tipo === 'data' ? U.fmtD(v) : c.tipo === 'num' && v != null ? U.fmtNum(v, 1) : v)}</td>`;
      }).join('')}<td style="color:var(--red)">${U.esc(r.problemas.join(' · '))}</td></tr>`).join('')}
    </tbody></table></div>${registros.length > 300 ? `<p class="muted" style="font-size:.72rem;margin-top:6px">Mostrando 300 de ${registros.length} linhas.</p>` : ''}`;
    const ign = registros.length - this.imp.prontos.length;
    U.$('imp-resumo').innerHTML = `<strong>${this.imp.prontos.length}</strong> pronta${this.imp.prontos.length !== 1 ? 's' : ''} para importar${ign ? ` · ${ign} ignorada${ign !== 1 ? 's' : ''}` : ''}`;
    U.$('imp-confirmar').disabled = !this.imp.prontos.length;
  },

  async _confirmarImport() {
    const { tipo, prontos } = this.imp; if (!prontos.length) return;
    const btn = U.$('imp-confirmar'); btn.disabled = true;
    U.overlay(true, `Importando ${prontos.length} registro(s)…`);
    const agora = new Date().toISOString();
    const linhas = prontos.map(r => {
      const o = { ...r.o, filial: this.filial, status: 'em_andamento', houve_erro: 'Não', criado_em: agora, criado_por: Auth.user.email };
      if (tipo === 'exp' && o.data_empenho === undefined) delete o.data_empenho;
      return o;
    });
    let feitos = 0;
    try {
      for (let i = 0; i < linhas.length; i += 200) {
        const { error } = await sb.from(TAB[tipo].and).insert(linhas.slice(i, i + 200));
        if (error) throw error;
        feitos += Math.min(200, linhas.length - i);
      }
      U.fecharModal('m-importar');
      U.toast(`${feitos} registro(s) importado(s)!`);
    } catch (e) {
      U.toast(`Importados ${feitos} de ${linhas.length}. Erro: ${U.msgErro(e)}`, 'err', { dur: 8000 });
    } finally {
      U.overlay(false); btn.disabled = false;
      await this.carregarAnd(true);
    }
  },

  /* ─────────────── CSV ─────────────── */
  exportar(tipo) {
    const d = this.tab[`${tipo}H`].dados;
    if (!d.length) return U.toast('Nenhum dado para exportar.', 'err');
    const nome = `historico_${tipo === 'exp' ? 'expedicao' : 'recebimento'}_${this.filial.replace(/[^\w]+/g, '_')}_${U.hoje()}.csv`;
    if (tipo === 'exp') {
      U.baixarCSV(nome, ['Filial', 'Pedido', 'Cliente', 'Cidade', 'UF', 'Paletes', 'NF', 'Transportadora', 'Tipo', 'Hora prog.',
        ...CONFIG.ETAPAS_EXP.map(e => e.nome), 'Lead time', 'Prazo', 'Houve erro', 'Categoria erro', 'Tipo erro', 'Finalizado em', 'Finalizado por'],
        d.map(r => [r.filial, r.pedidos, r.cliente, r.cidade, r.uf, r.paletes ?? '', r.nota_fiscal, r.transportadora, r._tipo, r.hora_programada,
          ...CONFIG.ETAPAS_EXP.map(e => U.fmtDT(r[e.campo])), U.fmtDur(r._lead), ATRASO[r._atraso].txt, r.houve_erro, r.categoria_erro, r.tipo_erro, U.fmtDT(r.finalizado_em), r.finalizado_por]));
    } else {
      U.baixarCSV(nome, ['Filial', 'NF', 'Cliente/Filial', 'Transportadora', 'Recebida em', 'Lançada em', 'Armazém', 'Observação', 'Houve erro', 'Categoria erro', 'Qual erro', 'Finalizado em', 'Finalizado por'],
        d.map(r => [r.filial, r.nf, r.cliente_filial, r.transportadora, U.fmtD(r.data_recebimento), U.fmtD(r.data_lancamento), r.armazem, r.observacao, r.houve_erro, r.categoria_erro, r.qual_erro, U.fmtDT(r.finalizado_em), r.finalizado_por]));
    }
    U.toast('CSV exportado!');
  },
};

document.addEventListener('DOMContentLoaded', () => Sup.init());
