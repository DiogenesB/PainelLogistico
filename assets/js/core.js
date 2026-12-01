/* ============================================================================
   CORE — cliente Supabase + utilitários usados por todas as telas
   ============================================================================ */
window.sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON);

const U = {
  /* ── DOM ── */
  $(id) { return document.getElementById(id); },
  setText(id, v) { const el = U.$(id); if (el) el.textContent = v; },
  /** Escapa texto para uso seguro dentro de HTML (evita XSS e quebra com aspas) */
  esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  /** Mostra '—' quando vazio, já escapado */
  cel(v) { return (v === null || v === undefined || v === '') ? '<span class="muted">—</span>' : U.esc(v); },
  debounce(fn, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; },
  semAcento(s) { return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); },
  pad(n) { return String(n).padStart(2, '0'); },

  /* ── DATAS ──
     Datas/horas são gravadas com fuso (ISO) e sempre exibidas no horário local.
     Datas simples (recebimento) continuam como 'AAAA-MM-DD'. */
  parseDT(v) {
    if (!v) return null;
    if (v instanceof Date) return isNaN(v) ? null : v;
    const d = new Date(v);
    return isNaN(d) ? null : d;
  },
  fmtDT(v) {
    const d = U.parseDT(v); if (!d) return '';
    return `${U.pad(d.getDate())}/${U.pad(d.getMonth() + 1)}/${d.getFullYear()} ${U.pad(d.getHours())}:${U.pad(d.getMinutes())}`;
  },
  fmtD(v) {
    if (!v) return '';
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    const d = U.parseDT(v);
    return d ? `${U.pad(d.getDate())}/${U.pad(d.getMonth() + 1)}/${d.getFullYear()}` : String(v);
  },
  /** valor do banco → valor aceito por <input type="datetime-local"> */
  toInputDT(v) {
    const d = U.parseDT(v); if (!d) return '';
    return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}T${U.pad(d.getHours())}:${U.pad(d.getMinutes())}`;
  },
  /** valor do <input type="datetime-local"> (hora local) → ISO com fuso p/ gravar */
  fromInputDT(s) { if (!s) return null; const d = new Date(s); return isNaN(d) ? null : d.toISOString(); },
  /** data de hoje no fuso local (toISOString usaria UTC e viraria o dia após 21h) */
  hoje(offsetDias = 0) {
    const d = new Date(); d.setDate(d.getDate() + offsetDias);
    return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}`;
  },
  /** início do dia local 'AAAA-MM-DD' → ISO (para filtrar colunas timestamptz) */
  inicioDia(s) { return s ? new Date(s + 'T00:00:00').toISOString() : null; },
  fimDia(s)    { return s ? new Date(s + 'T23:59:59.999').toISOString() : null; },
  /** diferença em horas (pode ser negativa); null se faltar alguma data */
  diffH(a, b) {
    const da = U.parseDT(a), db = U.parseDT(b);
    if (!da || !db) return null;
    return (db - da) / 3600000;
  },
  /** horas → "2h 05min" / "1d 3h 10min" (arredonda nos minutos, nunca "60min") */
  fmtDur(h) {
    if (h === null || h === undefined || isNaN(h)) return '';
    if (h <= 0) return '0h 00min';
    const total = Math.round(h * 60);
    const d = Math.floor(total / 1440), hr = Math.floor((total % 1440) / 60), mn = total % 60;
    return d ? `${d}d ${hr}h ${U.pad(mn)}min` : `${hr}h ${U.pad(mn)}min`;
  },
  fmtNum(n, dec = 0) {
    return (parseFloat(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  },
  fmtPct(n, total) { return total ? (n / total * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '0%'; },
  media(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null; },

  normTipo(v) {
    if (!v) return '';
    const u = U.semAcento(v);
    if (/fracion/.test(u)) return 'Fracionado';
    if (/dedic/.test(u)) return 'Dedicado';
    if (/retira|cliente/.test(u)) return 'Retira';
    if (/transf/.test(u)) return 'Transferência';
    return String(v);
  },

  /* ── TOAST (com ação opcional, ex.: "Desfazer") ── */
  toast(msg, tipo = 'ok', opts = {}) {
    let box = U.$('toast-container');
    if (!box) { box = document.createElement('div'); box.id = 'toast-container'; document.body.appendChild(box); }
    const ic = { ok: 'fa-check-circle', err: 'fa-times-circle', inf: 'fa-info-circle' }[tipo] || 'fa-info-circle';
    const el = document.createElement('div');
    el.className = `toast toast-${tipo}`;
    el.innerHTML = `<i class="fas ${ic}"></i><span></span>`;
    el.querySelector('span').textContent = msg;
    const fechar = () => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); };
    if (opts.acao) {
      const b = document.createElement('button');
      b.textContent = opts.acao.label;
      b.onclick = () => { fechar(); opts.acao.fn(); };
      el.appendChild(b);
    }
    box.appendChild(el);
    setTimeout(fechar, opts.dur || (opts.acao ? 7000 : 3500));
  },

  overlay(on, txt = 'Aguarde...') {
    let o = U.$('overlay');
    if (!o) {
      o = document.createElement('div'); o.id = 'overlay'; o.className = 'overlay';
      o.innerHTML = '<div class="spinner"></div><span></span>';
      document.body.appendChild(o);
    }
    o.querySelector('span').textContent = txt;
    o.classList.toggle('vis', on);
  },

  /* ── MODAIS ── */
  abrirModal(id) { U.$(id)?.classList.add('open'); },
  fecharModal(id) { U.$(id)?.classList.remove('open'); },
  /** Modal de confirmação genérico → Promise<boolean> */
  confirmar({ titulo, texto = '', html = '', icone = 'fa-question', cor = 'blue', botao = 'Confirmar', botaoCor = 'btn-blue' }) {
    return new Promise(resolve => {
      const bg = document.createElement('div');
      bg.className = 'modal-bg open';
      const cores = { blue: ['var(--blue-l)', 'var(--blue)'], green: ['var(--green-l)', 'var(--green)'],
                      red: ['var(--red-l)', 'var(--red)'], amber: ['var(--amber-l)', 'var(--amber)'],
                      teal: ['var(--teal-l)', 'var(--teal)'] }[cor];
      bg.innerHTML = `<div class="modal sm">
        <div class="modal-bd">
          <div class="confirm-ic" style="background:${cores[0]};color:${cores[1]}"><i class="fas ${icone}"></i></div>
          <p class="confirm-title">${U.esc(titulo)}</p>
          ${texto ? `<p class="confirm-text">${U.esc(texto)}</p>` : ''}${html}
        </div>
        <div class="modal-ft">
          <button class="btn btn-ghost" data-r="0">Cancelar</button>
          <button class="btn ${botaoCor}" data-r="1">${U.esc(botao)}</button>
        </div></div>`;
      const fim = r => { bg.remove(); document.removeEventListener('keydown', esc); resolve(r); };
      const esc = e => { if (e.key === 'Escape') fim(false); };
      bg.addEventListener('click', e => {
        if (e.target === bg) return fim(false);
        const b = e.target.closest('[data-r]');
        if (b) { b.disabled = true; fim(b.dataset.r === '1'); }
      });
      document.addEventListener('keydown', esc);
      document.body.appendChild(bg);
      bg.querySelector('[data-r="1"]').focus();
    });
  },

  /* ── SUPABASE ── */
  /** Busca TODAS as linhas, de 1000 em 1000 (o Supabase corta em 1000 por consulta) */
  async buscarTudo(montarQuery, lote = 1000) {
    let tudo = [], de = 0;
    for (;;) {
      const { data, error } = await montarQuery().range(de, de + lote - 1);
      if (error) throw error;
      tudo = tudo.concat(data || []);
      if (!data || data.length < lote) break;
      de += lote;
    }
    return tudo;
  },
  msgErro(e) {
    const m = e?.message || String(e);
    if (/row-level security|permission denied/i.test(m)) return 'Sem permissão para essa ação.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com o servidor.';
    return m;
  },

  /* ── CSV (Excel pt-BR: separador ";" e BOM UTF-8) ── */
  baixarCSV(nome, cabecalho, linhas) {
    const cel = c => {
      let s = String(c ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;           // evita fórmula maliciosa no Excel
      return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [cabecalho, ...linhas].map(l => l.map(cel).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: nome });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 200);
  },

  /** Lê CSV (";" ou ",") com aspas → array de arrays */
  lerCSV(texto) {
    texto = texto.replace(/^﻿/, '');
    const primeira = texto.split(/\r?\n/)[0] || '';
    const sep = primeira.includes('\t') ? '\t'                       // colado do Excel
      : (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ';' : ',';
    const linhas = []; let linha = [], campo = '', aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (c === '"') aspas = false;
        else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === sep) { linha.push(campo); campo = ''; }
      else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
      else if (c !== '\r') campo += c;
    }
    if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
    return linhas.filter(l => l.some(x => String(x).trim()));
  },

  /** Ordena cópia do array por uma função de valor */
  ordenar(arr, getter, dir = 1) {
    const col = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
    return [...arr].sort((a, b) => {
      const va = getter(a), vb = getter(b);
      const na = va === null || va === undefined || va === '', nb = vb === null || vb === undefined || vb === '';
      if (na && nb) return 0; if (na) return 1; if (nb) return -1;   // vazios sempre no fim
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      if (va instanceof Date && vb instanceof Date) return (va - vb) * dir;
      return col.compare(String(va), String(vb)) * dir;
    });
  },
};

/* ============================================================================
   TABELA — paginação + ordenação por clique no cabeçalho
   uso: new Tabela({ id:'exp', colunas:[{titulo, valor:r=>..., html:r=>..., ordem:r=>..., classe}], ... })
   HTML esperado: <table id="tbl-ID"> e <div id="pag-ID"> (opcional)
   ============================================================================ */
class Tabela {
  constructor({ id, colunas, vazio = 'Nenhum registro encontrado', linhaClasse = null, porPagina = 25, paginar = true }) {
    Object.assign(this, { id, colunas, vazio, linhaClasse, porPagina, paginar });
    this.dados = []; this.pagina = 1; this.ordemCol = null; this.ordemDir = 1;
    this.tabela = U.$(`tbl-${id}`);
    this.pag = U.$(`pag-${id}`);
    this._montarCabecalho();
    if (this.pag && paginar) this._montarPaginacao();
  }
  _montarCabecalho() {
    const tr = document.createElement('tr');
    this.colunas.forEach((c, i) => {
      const th = document.createElement('th');
      th.textContent = c.titulo;
      if (c.classe) th.className = c.classe;
      if (c.ordem !== false && (c.ordem || c.valor)) {
        th.classList.add('sortable');
        th.insertAdjacentHTML('beforeend', '<i class="fas fa-sort sort-ic"></i>');
        th.onclick = () => this.ordenarPor(i);
      }
      tr.appendChild(th);
    });
    const thead = this.tabela.querySelector('thead') || this.tabela.createTHead();
    thead.replaceChildren(tr);
    if (!this.tabela.tBodies.length) this.tabela.appendChild(document.createElement('tbody'));
  }
  _montarPaginacao() {
    this.pag.className = 'pagination-bar';
    this.pag.innerHTML = `
      <div class="pagination-info"></div>
      <div class="pagination-controls">
        <select class="page-size-select" aria-label="Linhas por página">
          ${[25, 50, 100, 200].map(n => `<option ${n === this.porPagina ? 'selected' : ''}>${n}</option>`).join('')}
        </select>
        <button class="page-btn" data-p="first" aria-label="Primeira página"><i class="fas fa-angle-double-left"></i></button>
        <button class="page-btn" data-p="prev" aria-label="Página anterior"><i class="fas fa-angle-left"></i></button>
        <input class="page-input" type="number" min="1" aria-label="Página"> <span class="tot"></span>
        <button class="page-btn" data-p="next" aria-label="Próxima página"><i class="fas fa-angle-right"></i></button>
        <button class="page-btn" data-p="last" aria-label="Última página"><i class="fas fa-angle-double-right"></i></button>
      </div>`;
    this.pag.querySelector('select').onchange = e => { this.porPagina = +e.target.value; this.pagina = 1; this.render(); };
    this.pag.querySelector('input').onchange = e => { const p = +e.target.value; if (p >= 1 && p <= this.totalPaginas) this.pagina = p; this.render(); };
    this.pag.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
      const p = b.dataset.p;
      this.pagina = p === 'first' ? 1 : p === 'last' ? this.totalPaginas
        : p === 'prev' ? Math.max(1, this.pagina - 1) : Math.min(this.totalPaginas, this.pagina + 1);
      this.render();
    });
  }
  get totalPaginas() { return this.paginar ? Math.max(1, Math.ceil(this.dados.length / this.porPagina)) : 1; }
  /** manterPagina=true ao atualizar dados sem o usuário ter mudado filtro */
  setDados(d, manterPagina = false) {
    this.dados = d;
    if (!manterPagina) this.pagina = 1;
    this.pagina = Math.min(this.pagina, this.totalPaginas);
    this._aplicarOrdem(); this.render();
  }
  ordenarPor(i) {
    this.ordemDir = this.ordemCol === i ? -this.ordemDir : 1;
    this.ordemCol = i; this._aplicarOrdem(); this.render();
  }
  _aplicarOrdem() {
    if (this.ordemCol === null) return;
    const c = this.colunas[this.ordemCol];
    this.dados = U.ordenar(this.dados, c.ordem || c.valor, this.ordemDir);
  }
  render() {
    const tbody = this.tabela.tBodies[0];
    const ths = this.tabela.querySelectorAll('thead th');
    ths.forEach((th, i) => {
      th.classList.toggle('sorted', i === this.ordemCol);
      const ic = th.querySelector('.sort-ic');
      if (ic) ic.className = 'fas sort-ic ' + (i === this.ordemCol ? (this.ordemDir === 1 ? 'fa-sort-up' : 'fa-sort-down') : 'fa-sort');
    });
    const ini = this.paginar ? (this.pagina - 1) * this.porPagina : 0;
    const fim = this.paginar ? Math.min(ini + this.porPagina, this.dados.length) : this.dados.length;
    if (!this.dados.length) {
      tbody.innerHTML = `<tr><td colspan="${this.colunas.length}" class="empty" style="white-space:normal;max-width:none"><i class="fas fa-inbox"></i><p>${U.esc(this.vazio)}</p></td></tr>`;
    } else {
      tbody.innerHTML = this.dados.slice(ini, fim).map(r => {
        const cls = this.linhaClasse ? this.linhaClasse(r) : '';
        return `<tr${cls ? ` class="${cls}"` : ''}>` + this.colunas.map(c => {
          const conteudo = c.html ? c.html(r) : U.cel(c.formato ? c.formato(r) : c.valor(r));
          const tit = c.html ? '' : ` title="${U.esc(c.formato ? c.formato(r) : c.valor(r))}"`;
          return `<td${c.classe ? ` class="${c.classe}"` : ''}${tit}>${conteudo}</td>`;
        }).join('') + '</tr>';
      }).join('');
    }
    if (this.pag && this.paginar) {
      const n = this.dados.length.toLocaleString('pt-BR');
      this.pag.querySelector('.pagination-info').textContent =
        `Mostrando ${this.dados.length ? (ini + 1).toLocaleString('pt-BR') : 0}–${fim.toLocaleString('pt-BR')} de ${n}`;
      this.pag.querySelector('.page-input').value = this.pagina;
      this.pag.querySelector('.tot').textContent = `/ ${this.totalPaginas}`;
      this.pag.querySelector('[data-p="first"]').disabled = this.pag.querySelector('[data-p="prev"]').disabled = this.pagina <= 1;
      this.pag.querySelector('[data-p="last"]').disabled = this.pag.querySelector('[data-p="next"]').disabled = this.pagina >= this.totalPaginas;
    }
  }
}
