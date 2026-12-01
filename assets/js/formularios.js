/* ============================================================================
   FORMULÁRIOS — campos da expedição/recebimento definidos UMA vez e usados no
   cadastro, na edição e na importação de planilha.
   ============================================================================ */
const CAMPOS = {
  exp: [
    { sec: 'Identificação', icone: 'fa-info-circle' },
    { c: 'pedidos', l: 'Pedido', req: true, ph: 'Nº do pedido' },
    { c: 'cliente', l: 'Cliente', req: true, span: 2, sug: 'cliente', ph: 'Nome do cliente' },
    { c: 'cidade', l: 'Cidade', sug: 'cidade', ph: 'Cidade destino' },
    { c: 'uf', l: 'UF', tipo: 'select', ops: CONFIG.UFS },
    { c: 'paletes', l: 'Paletes', tipo: 'number', step: '0.5', ph: '0' },
    { c: 'nota_fiscal', l: 'Nota fiscal', ph: 'Número da NF' },
    { c: 'transportadora', l: 'Transportadora', sug: 'transportadora', ph: 'Comece a digitar…' },
    { c: 'tipo_carregamento', l: 'Tipo de carregamento', tipo: 'select', ops: CONFIG.TIPOS_CARREGAMENTO },
    { c: 'hora_programada', l: 'Hora programada', tipo: 'time' },
    { sec: 'Datas e horários — use "Agora" para marcar na hora', icone: 'fa-calendar-alt' },
    ...CONFIG.ETAPAS_EXP.map(e => ({ c: e.campo, l: e.nome, tipo: 'dt' })),
    { sec: 'Erros', icone: 'fa-exclamation-triangle' },
    { c: 'houve_erro', l: 'Houve erro?', tipo: 'select', ops: ['Não', 'Sim'], padrao: 'Não', semVazio: true, erro: true },
    { c: 'categoria_erro', l: 'Categoria do erro', tipo: 'select', ops: CONFIG.CATEGORIAS_ERRO_EXP, req: true, se: 'houve_erro', erro: true },
    { c: 'tipo_erro', l: 'Descreva o erro', req: true, se: 'houve_erro', span: 2, erro: true, ph: 'O que aconteceu?' },
  ],
  rec: [
    { sec: 'Dados da nota', icone: 'fa-file-invoice' },
    { c: 'nf', l: 'NF', req: true, ph: 'Número da NF' },
    { c: 'cliente_filial', l: 'Cliente / Filial', req: true, span: 2, sug: 'cliente_filial', ph: 'Fornecedor, cliente ou filial de origem' },
    { c: 'transportadora', l: 'Transportadora', sug: 'transportadora', ph: 'Comece a digitar…' },
    { c: 'armazem', l: 'Armazém lançado', sug: 'armazem', ph: 'Ex.: 01' },
    { sec: 'Datas', icone: 'fa-calendar-alt' },
    { c: 'data_recebimento', l: 'Data de recebimento', tipo: 'date', req: true },
    { c: 'data_lancamento', l: 'Data de lançamento', tipo: 'date' },
    { sec: 'Observações e erros', icone: 'fa-comment-alt' },
    { c: 'observacao', l: 'Observação', tipo: 'textarea', span: 'all', ph: 'Observações sobre o recebimento…' },
    { c: 'houve_erro', l: 'Houve erro?', tipo: 'select', ops: ['Não', 'Sim'], padrao: 'Não', semVazio: true, erro: true },
    { c: 'categoria_erro', l: 'Categoria do erro', tipo: 'select', ops: CONFIG.CATEGORIAS_ERRO_REC, req: true, se: 'houve_erro', erro: true },
    { c: 'qual_erro', l: 'Descreva o erro', req: true, se: 'houve_erro', span: 2, erro: true, ph: 'O que aconteceu?' },
  ],
};

class Formulario {
  /**
   * @param {HTMLElement} el  container (recebe a classe .fgrid)
   * @param {object[]} campos CAMPOS.exp ou CAMPOS.rec
   * @param {string} px       prefixo único dos ids
   */
  constructor(el, campos, px) {
    Object.assign(this, { el, campos: campos.filter(c => c.c), todos: campos, px });
    this.render();
  }
  id(c) { return `${this.px}-${c}`; }

  render() {
    this.el.classList.add('fgrid');
    this.el.innerHTML = this.todos.map(f => {
      if (f.sec) return `<div class="sdiv"><i class="fas ${f.icone}"></i> ${U.esc(f.sec)}</div>`;
      const id = this.id(f.c);
      const span = f.span === 'all' ? ' span-all' : f.span === 2 ? ' span-2' : '';
      const ph = f.ph ? ` placeholder="${U.esc(f.ph)}"` : '';
      let input;
      switch (f.tipo) {
        case 'select':
          input = `<select id="${id}">${f.semVazio ? '' : '<option value="">—</option>'}${f.ops.map(o => `<option>${U.esc(o)}</option>`).join('')}</select>`; break;
        case 'textarea': input = `<textarea id="${id}"${ph}></textarea>`; break;
        case 'number': input = `<input type="number" id="${id}" min="0" step="${f.step || 'any'}" inputmode="decimal"${ph}>`; break;
        case 'time': input = `<input type="time" id="${id}">`; break;
        case 'dt':
          input = `<div class="inline"><input type="datetime-local" id="${id}"><button type="button" class="btn-now" data-agora="${id}" title="Marcar data e hora atuais">Agora</button></div>`; break;
        case 'date':
          input = `<div class="inline"><input type="date" id="${id}"><button type="button" class="btn-now" data-hoje="${id}" title="Marcar a data de hoje">Hoje</button></div>`; break;
        default:
          input = `<input type="text" id="${id}"${ph}${f.sug ? ` list="dl-${f.sug}" autocomplete="off"` : ''}>`;
      }
      return `<div class="field${span}" data-campo="${f.c}"${f.se ? ` data-se="${f.se}"` : ''}>
        <label for="${id}">${U.esc(f.l)}${f.req ? '<span class="req">*</span>' : ''}</label>${input}
        <span class="field-msg" hidden></span></div>`;
    }).join('') + `<div class="form-alert err" data-alerta hidden></div><div class="form-alert warn" data-aviso hidden></div>`;

    this.el.querySelectorAll('[data-agora]').forEach(b => b.onclick = () => {
      const inp = U.$(b.dataset.agora); inp.value = U.toInputDT(new Date()); inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
    this.el.querySelectorAll('[data-hoje]').forEach(b => b.onclick = () => {
      const inp = U.$(b.dataset.hoje); inp.value = U.hoje(); inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
    this.el.addEventListener('input', e => {
      const f = e.target.closest('.field'); if (!f) return;
      f.classList.remove('has-err'); f.querySelector('.field-msg').hidden = true;
    });
    this.el.addEventListener('change', e => { if (e.target.id === this.id('houve_erro')) this._condicionais(); });
    this.limpar();
  }

  _condicionais() {
    const sim = U.$(this.id('houve_erro'))?.value === 'Sim';
    this.el.querySelectorAll('[data-se]').forEach(d => { d.hidden = !sim; });
  }

  limpar() {
    this.campos.forEach(f => { const el = U.$(this.id(f.c)); if (el) el.value = f.padrao || ''; });
    this.el.querySelectorAll('.has-err').forEach(e => e.classList.remove('has-err'));
    this.el.querySelectorAll('[data-alerta],[data-aviso],.field-msg').forEach(e => e.hidden = true);
    this._condicionais();
  }

  set(r) {
    this.campos.forEach(f => {
      const el = U.$(this.id(f.c)); if (!el) return;
      const v = r[f.c];
      if (f.tipo === 'dt') el.value = U.toInputDT(v);
      else if (f.tipo === 'date') el.value = v ? String(v).slice(0, 10) : '';
      else if (f.tipo === 'time') el.value = v ? String(v).slice(0, 5) : '';
      else el.value = v ?? (f.padrao || '');
      // valor antigo fora da lista (ex.: tipo digitado à mão) → mantém visível
      if (f.tipo === 'select' && v && el.value !== String(v)) { el.add(new Option(v, v)); el.value = v; }
    });
    this._condicionais();
  }

  /** Lê os valores já convertidos para gravar no banco */
  get() {
    const o = {};
    this.campos.forEach(f => {
      const el = U.$(this.id(f.c)); if (!el || el.disabled) return;
      const v = el.value.trim();
      if (f.tipo === 'dt') o[f.c] = U.fromInputDT(v);
      else if (f.tipo === 'number') o[f.c] = v === '' ? null : parseFloat(v.replace(',', '.'));
      else o[f.c] = v === '' ? null : v;
    });
    if (o.houve_erro === 'Não') this.campos.filter(f => f.se === 'houve_erro').forEach(f => { if (f.c in o) o[f.c] = null; });
    return o;
  }

  /** Valida; marca os campos. Retorna { ok, avisos[] } */
  validar(o) {
    this.el.querySelectorAll('.has-err').forEach(e => e.classList.remove('has-err'));
    this.el.querySelectorAll('.field-msg').forEach(e => e.hidden = true);
    const erros = [], avisos = [];
    const marcar = (c, msg) => {
      const d = this.el.querySelector(`[data-campo="${c}"]`); if (!d) return;
      d.classList.add('has-err');
      const m = d.querySelector('.field-msg'); m.textContent = msg || ''; m.hidden = !msg;
    };
    this.campos.forEach(f => {
      const el = U.$(this.id(f.c));
      if (!f.req || !el || el.disabled) return;
      if (f.se && o.houve_erro !== 'Sim') return;
      if (o[f.c] === null || o[f.c] === undefined || o[f.c] === '') { erros.push(`${f.l} é obrigatório`); marcar(f.c); }
    });
    if (o.paletes !== undefined && o.paletes !== null && (isNaN(o.paletes) || o.paletes < 0)) { erros.push('Paletes inválido'); marcar('paletes'); }
    Dados.problemasOrdem(o).forEach(p => { erros.push(p.msg); marcar(p.b, p.msg); marcar(p.a); });
    if (o.data_recebimento && o.data_lancamento && o.data_lancamento < o.data_recebimento) {
      erros.push('Lançamento antes do recebimento'); marcar('data_lancamento', 'Antes do recebimento');
    }
    // ano digitado errado (ex.: 20269) — o campo de data aceita até 6 dígitos
    this.campos.filter(f => (f.tipo === 'dt' || f.tipo === 'date') && o[f.c]).forEach(f => {
      const ano = f.tipo === 'dt' ? U.parseDT(o[f.c])?.getFullYear() : +String(o[f.c]).slice(0, 4);
      if (!(ano >= 2020 && ano <= 2100)) { erros.push(`${f.l}: ano inválido`); marcar(f.c, 'Ano inválido'); }
    });
    const futuro = Date.now() + 15 * 60000;
    this.campos.filter(f => f.tipo === 'dt' && o[f.c]).forEach(f => {
      if (U.parseDT(o[f.c]) > futuro) avisos.push(`${f.l} está no futuro (${U.fmtDT(o[f.c])})`);
    });
    this.campos.filter(f => f.tipo === 'date' && o[f.c]).forEach(f => {
      if (o[f.c] > U.hoje()) avisos.push(`${f.l} está no futuro (${U.fmtD(o[f.c])})`);
    });
    const al = this.el.querySelector('[data-alerta]'), av = this.el.querySelector('[data-aviso]');
    al.hidden = !erros.length; al.innerHTML = `<i class="fas fa-times-circle"></i><span>${erros.map(U.esc).join('<br>')}</span>`;
    av.hidden = !avisos.length; av.innerHTML = `<i class="fas fa-exclamation-triangle"></i><span>${avisos.map(U.esc).join('<br>')}</span>`;
    if (erros.length) this.el.querySelector('.has-err input, .has-err select, .has-err textarea')?.focus();
    return { ok: !erros.length, avisos };
  }

  /** Deixa editáveis só os campos indicados (ex.: histórico → só erro) */
  somente(filtro) {
    this.campos.forEach(f => { const el = U.$(this.id(f.c)); if (el) el.disabled = !filtro(f); });
    this.el.querySelectorAll('.btn-now').forEach(b => { b.disabled = b.previousElementSibling.disabled; });
  }
}

/* ============================================================================
   IMPORTAÇÃO DE PLANILHA (CSV, Excel ou colar do Excel)
   ============================================================================ */
const IMPORT = {
  exp: {
    titulo: 'carregamentos', chave: 'pedidos',
    colunas: [
      { c: 'pedidos', nome: 'Pedido', alias: ['pedido', 'pedidos', 'numpedido', 'npedido', 'nopedido', 'pedidovenda', 'numero'] },
      { c: 'cliente', nome: 'Cliente', alias: ['cliente', 'nomecliente', 'razaosocial', 'nome'] },
      { c: 'cidade', nome: 'Cidade', alias: ['cidade', 'municipio', 'cidadedestino'] },
      { c: 'uf', nome: 'UF', alias: ['uf', 'estado'] },
      { c: 'paletes', nome: 'Paletes', alias: ['paletes', 'pallets', 'palete', 'qtdpaletes', 'qtdpallets'], tipo: 'num' },
      { c: 'nota_fiscal', nome: 'Nota fiscal', alias: ['nf', 'notafiscal', 'nota', 'nfe'] },
      { c: 'transportadora', nome: 'Transportadora', alias: ['transportadora', 'transp', 'transportador'] },
      { c: 'tipo_carregamento', nome: 'Tipo', alias: ['tipo', 'tipocarregamento', 'modalidade', 'tipodecarga', 'tipocarga'], tipo: 'tipoCarga' },
      { c: 'hora_programada', nome: 'Hora programada', alias: ['horaprogramada', 'hora', 'horario', 'horaprog'], tipo: 'hora' },
      { c: 'data_empenho', nome: 'Empenho', alias: ['empenho', 'dataempenho', 'datahoraempenho'], tipo: 'dt' },
    ],
    exemplo: ['123456', 'FAZENDA BOA VISTA LTDA', 'Rio Verde', 'GO', '4,5', '98765', 'TRANSPORTES EXEMPLO', 'Fracionado', '08:00', '01/12/2026 07:30'],
  },
  rec: {
    titulo: 'notas', chave: 'nf',
    colunas: [
      { c: 'nf', nome: 'NF', alias: ['nf', 'notafiscal', 'nota', 'nfe', 'numeronf'] },
      { c: 'cliente_filial', nome: 'Cliente/Filial', alias: ['clientefilial', 'cliente', 'fornecedor', 'filial', 'remetente', 'emitente'] },
      { c: 'transportadora', nome: 'Transportadora', alias: ['transportadora', 'transp', 'transportador'] },
      { c: 'armazem', nome: 'Armazém', alias: ['armazem', 'armazemlancado', 'local'] },
      { c: 'data_recebimento', nome: 'Data recebimento', alias: ['datarecebimento', 'recebimento', 'datareceb', 'data', 'dtrecebimento'], tipo: 'data' },
      { c: 'observacao', nome: 'Observação', alias: ['observacao', 'obs', 'observacoes'] },
    ],
    exemplo: ['55443', 'FORNECEDOR EXEMPLO S/A', 'TRANSPORTES EXEMPLO', '01', '01/12/2026', ''],
  },

  _chave(s) { return U.semAcento(s).replace(/[^a-z0-9]/g, ''); },

  /** Converte um valor da planilha para o formato do banco */
  converter(v, tipo) {
    if (v === null || v === undefined) return null;
    if (v instanceof Date) {
      if (tipo === 'data') return `${v.getFullYear()}-${U.pad(v.getMonth() + 1)}-${U.pad(v.getDate())}`;
      if (tipo === 'hora') return `${U.pad(v.getHours())}:${U.pad(v.getMinutes())}`;
      return v.toISOString();
    }
    if (typeof v === 'number' && tipo === 'num') return v;
    const s = String(v).trim();
    if (!s) return null;
    switch (tipo) {
      case 'num': {   // aceita "4,5", "1.234,5" e "4.5"
        const n = parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
        return isNaN(n) || n < 0 ? undefined : n;
      }
      case 'tipoCarga': return U.normTipo(s);
      case 'hora': { const m = s.match(/^(\d{1,2})[:h](\d{2})/); return m ? `${U.pad(m[1])}:${m[2]}` : undefined; }
      case 'data': case 'dt': {
        let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[ T](\d{1,2}):(\d{2}))?/);
        let y, mo, d, h = 0, mi = 0;
        if (m) { [, d, mo, y] = m; h = m[4] || 0; mi = m[5] || 0; if (y.length === 2) y = '20' + y; }
        else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/))) { [, y, mo, d] = m; h = m[4] || 0; mi = m[5] || 0; }
        else return undefined;
        if (tipo === 'data') return `${y}-${U.pad(mo)}-${U.pad(d)}`;
        const dt = new Date(+y, +mo - 1, +d, +h, +mi);
        return isNaN(dt) ? undefined : dt.toISOString();
      }
      default: return s;
    }
  },

  /** linhas (array de arrays, 1ª = cabeçalho) → { mapa, registros } */
  interpretar(tipo, linhas) {
    const cfg = IMPORT[tipo];
    const cab = (linhas[0] || []).map(h => this._chave(h));
    const mapa = cfg.colunas.map(col => ({ ...col, idx: cab.findIndex(h => col.alias.includes(h)) }));
    const registros = linhas.slice(1).map((l, i) => {
      const o = {}, problemas = [];
      mapa.forEach(col => {
        if (col.idx < 0) return;
        const val = this.converter(l[col.idx], col.tipo);
        if (val === undefined) { problemas.push(`${col.nome} inválido: "${l[col.idx]}"`); o[col.c] = null; }
        else o[col.c] = val;
      });
      if (o.uf) o.uf = String(o.uf).toUpperCase().slice(0, 2);
      if (o.uf && !CONFIG.UFS.includes(o.uf)) { problemas.push(`UF inválida: ${o.uf}`); o.uf = null; }
      if (o.pedidos != null) o.pedidos = String(o.pedidos);
      if (o.nf != null) o.nf = String(o.nf);
      return { linha: i + 2, o, problemas };
    }).filter(r => Object.values(r.o).some(v => v !== null && v !== ''));
    return { mapa, registros };
  },

  modelo(tipo) {
    const cfg = IMPORT[tipo];
    U.baixarCSV(`modelo_importacao_${tipo === 'exp' ? 'expedicao' : 'recebimento'}.csv`, cfg.colunas.map(c => c.nome), [cfg.exemplo]);
  },

  /** Carrega a biblioteca de Excel só quando precisa */
  async _xlsx() {
    if (window.XLSX) return window.XLSX;
    await new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = ok; s.onerror = () => falha(new Error('Não foi possível carregar o leitor de Excel. Salve a planilha como CSV e tente de novo.'));
      document.head.appendChild(s);
    });
    return window.XLSX;
  },

  async lerArquivo(file) {
    if (/\.xlsx?$/i.test(file.name)) {
      const XLSX = await this._xlsx();
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    }
    return U.lerCSV(await file.text());
  },
};
