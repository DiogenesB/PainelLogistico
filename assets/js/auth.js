/* ============================================================================
   AUTH — login obrigatório, perfil (papel + filial), barra superior e senha
   ============================================================================ */
const Auth = {
  user: null,
  perfil: null,
  _filiais: null,

  /** '' na raiz (index.html) ou '../' dentro de /pages */
  get base() { return /\/pages\//.test(location.pathname) ? '../' : ''; },
  url(caminho) { return this.base + caminho; },

  get ehMaster()      { return this.perfil?.papel === 'master'; },
  get ehSupervisor()  { return this.perfil?.papel === 'supervisor'; },
  /** filial do usuário (null para master / sem filial) */
  get filialPadrao()  { return this.ehMaster ? null : (this.perfil?.filial || null); },
  get podeLancar()    { return this.ehMaster || this.ehSupervisor; },

  /**
   * Garante sessão + perfil ativo + papel permitido. Monta a barra superior.
   * @param {{papeis:string[], pagina:string}} opts
   */
  async iniciar({ papeis, pagina }) {
    const { data } = await sb.auth.getSession();
    if (!data.session) return this._irLogin();
    this.user = data.session.user;

    const { data: perfil, error } = await sb.from('perfis').select('*').eq('id', this.user.id).maybeSingle();
    if (error) return this._telaBloqueio('Não foi possível carregar seu perfil',
      'Verifique se a migração do banco (supabase/migrations/001) já foi executada. Detalhe: ' + error.message);
    if (!perfil || !perfil.ativo) return this._telaBloqueio('Acesso aguardando liberação',
      'Seu login existe, mas ainda não foi liberado. Peça a um usuário master para ativar seu acesso.');
    this.perfil = perfil;

    if (!papeis.includes(perfil.papel)) {
      U.toast('Você não tem acesso a essa tela.', 'err');
      location.replace(this.url('index.html'));
      return new Promise(() => {});
    }

    sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') this._irLogin(); });
    this._montarTopbar(pagina);
    this._montarModalSenha();
    return perfil;
  },

  async filiais() {
    if (this._filiais) return this._filiais;
    const { data, error } = await sb.from('filiais').select('nome, ativa').order('nome');
    if (error) { U.toast('Erro ao carregar filiais: ' + U.msgErro(error), 'err'); return []; }
    this._filiais = data.filter(f => f.ativa).map(f => f.nome);
    return this._filiais;
  },

  async sair() { await sb.auth.signOut(); this._irLogin(); },

  _irLogin() {
    const arquivo = location.pathname.split('/').pop() || 'index.html';
    const volta = encodeURIComponent((this.base ? 'pages/' : '') + arquivo + location.search);
    location.replace(this.url('pages/login.html') + '?volta=' + volta);
    return new Promise(() => {}); // segura a execução até redirecionar
  },

  _telaBloqueio(titulo, texto) {
    document.body.innerHTML = `
      <div class="login-screen"><div class="login-box" style="text-align:center">
        <div class="confirm-ic" style="background:var(--amber-l);color:var(--amber)"><i class="fas fa-user-lock"></i></div>
        <h2 style="font-size:1.1rem">${U.esc(titulo)}</h2>
        <p class="sub" style="margin-top:8px">${U.esc(texto)}</p>
        <p class="sub" style="font-size:.75rem">${U.esc(this.user?.email || '')}</p>
        <button class="btn btn-ghost" onclick="Auth.sair()"><i class="fas fa-sign-out-alt"></i> Sair</button>
      </div></div>`;
    return new Promise(() => {});
  },

  _montarTopbar(pagina) {
    const p = this.perfil;
    const links = [
      { id: 'painel',     href: 'index.html',            icone: 'fa-chart-bar',     txt: 'Painel',      ok: true },
      { id: 'supervisor', href: 'pages/supervisor.html', icone: 'fa-clipboard-list', txt: 'Lançamentos', ok: this.podeLancar },
      { id: 'usuarios',   href: 'pages/usuarios.html',   icone: 'fa-users-cog',     txt: 'Usuários',    ok: this.ehMaster },
    ].filter(l => l.ok);
    const nome = p.nome || p.email;
    const iniciais = nome.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(s => s[0]).join('');
    const el = U.$('topbar');
    el.className = 'topbar';
    el.innerHTML = `
      <div class="topbar-inner">
        <div class="topbar-left">
          <a class="brand" href="${this.url('index.html')}">
            <div class="brand-icon"><i class="fas fa-shipping-fast"></i></div>
            <div><h1>Simbiose Agro</h1><p>Logística · Expedição &amp; Recebimento</p></div>
          </a>
          <nav class="topnav">${links.map(l =>
            `<a href="${this.url(l.href)}" class="${l.id === pagina ? 'active' : ''}"><i class="fas ${l.icone}"></i><span>${l.txt}</span></a>`).join('')}
          </nav>
        </div>
        <div class="topbar-right">
          <div id="topbar-extra" style="display:flex;align-items:center;gap:10px"></div>
          ${p.filial && !this.ehMaster ? `<span class="filial-pill" title="${U.esc(p.filial)}">${U.esc(p.filial)}</span>` : ''}
          <div class="user-menu">
            <button class="user-btn" id="user-btn" aria-haspopup="true">
              <span class="avatar">${U.esc(iniciais)}</span>
              <span class="u-txt"><span class="u-nome">${U.esc(nome)}</span><span class="u-papel">${U.esc(CONFIG.PAPEIS[p.papel]?.nome || p.papel)}</span></span>
              <i class="fas fa-chevron-down" style="font-size:.6rem;color:var(--gray-400)"></i>
            </button>
            <div class="dropdown" id="user-dd">
              <div class="dd-info">${U.esc(p.email)}</div>
              <button onclick="Auth.abrirSenha()"><i class="fas fa-key"></i> Alterar senha</button>
              <button onclick="Auth.sair()"><i class="fas fa-sign-out-alt"></i> Sair</button>
            </div>
          </div>
        </div>
      </div>`;
    U.$('user-btn').onclick = e => { e.stopPropagation(); U.$('user-dd').classList.toggle('open'); };
    document.addEventListener('click', () => U.$('user-dd')?.classList.remove('open'));
  },

  _montarModalSenha() {
    const m = document.createElement('div');
    m.className = 'modal-bg'; m.id = 'm-senha';
    m.innerHTML = `
      <div class="modal sm">
        <div class="modal-hd"><h3><i class="fas fa-key" style="color:var(--blue)"></i> Alterar senha</h3>
          <button class="modal-x" onclick="U.fecharModal('m-senha')" aria-label="Fechar">×</button></div>
        <div class="modal-bd" style="display:flex;flex-direction:column;gap:12px">
          <div class="field"><label>Senha atual</label><input type="password" id="pw-atual" autocomplete="current-password"></div>
          <div class="field"><label>Nova senha</label><input type="password" id="pw-nova" placeholder="Mínimo 8 caracteres" autocomplete="new-password"></div>
          <div class="field"><label>Confirmar nova senha</label><input type="password" id="pw-conf" autocomplete="new-password"></div>
          <div id="pw-msg" class="form-alert err" hidden></div>
        </div>
        <div class="modal-ft">
          <button class="btn btn-ghost" onclick="U.fecharModal('m-senha')">Cancelar</button>
          <button class="btn btn-blue" id="pw-btn"><i class="fas fa-lock"></i> Alterar senha</button>
        </div>
      </div>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m) U.fecharModal('m-senha'); });
    U.$('pw-btn').onclick = () => this._trocarSenha();
    U.$('pw-conf').onkeydown = e => { if (e.key === 'Enter') this._trocarSenha(); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.modal-bg.open').forEach(x => x.classList.remove('open')); });
  },

  abrirSenha() {
    ['pw-atual', 'pw-nova', 'pw-conf'].forEach(id => U.$(id).value = '');
    U.$('pw-msg').hidden = true;
    U.abrirModal('m-senha'); U.$('pw-atual').focus();
  },

  async _trocarSenha() {
    const atual = U.$('pw-atual').value, nova = U.$('pw-nova').value, conf = U.$('pw-conf').value;
    const msg = t => { U.$('pw-msg').textContent = t; U.$('pw-msg').hidden = false; };
    if (!atual) return msg('Informe a senha atual.');
    if (nova.length < 8) return msg('A nova senha deve ter pelo menos 8 caracteres.');
    if (nova !== conf) return msg('As senhas não coincidem.');
    const btn = U.$('pw-btn'); btn.disabled = true;
    const { error: e1 } = await sb.auth.signInWithPassword({ email: this.user.email, password: atual });
    if (e1) { btn.disabled = false; return msg('Senha atual incorreta.'); }
    const { error: e2 } = await sb.auth.updateUser({ password: nova });
    btn.disabled = false;
    if (e2) return msg(e2.message);
    U.fecharModal('m-senha'); U.toast('Senha alterada com sucesso!');
  },
};
