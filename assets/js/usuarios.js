/* ============================================================================
   USUÁRIOS — gestão de acessos (somente master; pode haver vários masters)
   ============================================================================ */
const Usr = {
  perfis: [], filiaisTodas: [], tab: {}, editando: null,

  async init() {
    await Auth.iniciar({ papeis: ['master'], pagina: 'usuarios' });
    U.$('papeis-legenda').innerHTML = Object.entries(CONFIG.PAPEIS)
      .map(([, p]) => `<span><b>${p.nome}:</b> ${U.esc(p.desc)}</span>`).join('');
    U.$('u-papeis').innerHTML = Object.entries(CONFIG.PAPEIS).map(([k, p]) => `
      <label class="papel-op"><input type="radio" name="u-papel" value="${k}"><div><strong>${p.nome}</strong><small>${U.esc(p.desc)}</small></div></label>`).join('');
    this.montarTabelas();
    this.bind();
    await this.carregar();
  },

  bind() {
    document.querySelectorAll('[data-fechar]').forEach(b => b.onclick = () => U.fecharModal(b.dataset.fechar));
    U.$('m-usr').addEventListener('click', e => { if (e.target.id === 'm-usr') U.fecharModal('m-usr'); });
    U.$('btn-novo').onclick = () => this.abrir(null);
    U.$('u-gerar').onclick = () => { U.$('u-senha').value = this.gerarSenha(); };
    U.$('u-salvar').onclick = () => this.salvar();
    U.$('u-ativo').onchange = e => U.setText('u-ativo-txt', e.target.checked ? 'Ativo' : 'Bloqueado');
    document.querySelectorAll('input[name="u-papel"]').forEach(r => r.onchange = () => this._ajustarFilial());
    U.$('busca-usr').addEventListener('input', U.debounce(() => this.render(), 200));
    U.$('btn-filial').onclick = () => this.addFilial();
    U.$('nova-filial').onkeydown = e => { if (e.key === 'Enter') this.addFilial(); };
    ['tbl-usr', 'tbl-pend', 'tbl-fil'].forEach(id => U.$(id).addEventListener('click', e => {
      const b = e.target.closest('[data-acao]'); if (!b) return;
      if (b.dataset.acao === 'editar') this.abrir(b.dataset.id);
      if (b.dataset.acao === 'senha') this.redefinirSenha(b.dataset.id);
      if (b.dataset.acao === 'filial') this.alternarFilial(b.dataset.nome);
    }));
  },

  async carregar() {
    const [p, f] = await Promise.all([
      sb.from('perfis').select('*').order('nome'),
      sb.from('filiais').select('*').order('nome'),
    ]);
    if (p.error || f.error) return U.toast('Erro ao carregar: ' + U.msgErro(p.error || f.error), 'err');
    this.perfis = p.data; this.filiaisTodas = f.data;
    this.render();
  },

  montarTabelas() {
    const papel = r => {
      const cor = { master: 'b-purple', supervisor: 'b-blue', visualizador: 'b-gray' }[r.papel];
      return `<span class="badge ${cor}">${CONFIG.PAPEIS[r.papel]?.nome || r.papel}</span>`;
    };
    const acoes = r => `<div class="row-actions">
      <button class="icon-btn" data-acao="editar" data-id="${r.id}" title="Editar acesso" aria-label="Editar"><i class="fas fa-pencil-alt"></i></button>
      <button class="icon-btn" data-acao="senha" data-id="${r.id}" title="Redefinir senha" aria-label="Redefinir senha"><i class="fas fa-key"></i></button></div>`;
    const nome = r => `<strong>${U.cel(r.nome)}</strong>${r.id === Auth.user.id ? '<span class="voce">VOCÊ</span>' : ''}`;
    const filial = r => r.papel === 'master' ? 'Todas' : (r.filial || (r.papel === 'visualizador' ? 'Todas' : ''));
    const colunas = [
      { titulo: 'Nome', valor: r => r.nome, html: nome }, { titulo: 'E-mail', valor: r => r.email },
      { titulo: 'Papel', ordem: r => r.papel, html: papel }, { titulo: 'Filial', valor: filial },
      { titulo: 'Situação', ordem: r => r.ativo, html: r => r.ativo ? '<span class="badge b-ok">Ativo</span>' : '<span class="badge b-err">Bloqueado</span>' },
      { titulo: 'Criado em', valor: r => U.parseDT(r.criado_em), formato: r => U.fmtD(r.criado_em) },
      { titulo: '', ordem: false, html: acoes },
    ];
    this.tab.usr = new Tabela({ id: 'usr', colunas, vazio: 'Nenhum usuário.' });
    this.tab.pend = new Tabela({ id: 'pend', vazio: '', paginar: false, colunas: [
      { titulo: 'E-mail', valor: r => r.email }, { titulo: 'Criado em', valor: r => U.parseDT(r.criado_em), formato: r => U.fmtDT(r.criado_em) },
      { titulo: '', ordem: false, html: r => `<button class="btn btn-blue btn-sm" data-acao="editar" data-id="${r.id}"><i class="fas fa-user-check"></i> Liberar acesso</button>` }] });
    this.tab.fil = new Tabela({ id: 'fil', vazio: 'Nenhuma filial.', paginar: false, colunas: [
      { titulo: 'Filial', valor: r => r.nome },
      { titulo: 'Usuários', classe: 'num', valor: r => this.perfis.filter(p => p.filial === r.nome).length },
      { titulo: 'Situação', ordem: r => r.ativa, html: r => r.ativa ? '<span class="badge b-ok">Ativa</span>' : '<span class="badge b-gray">Inativa</span>' },
      { titulo: '', ordem: false, html: r => `<button class="btn btn-ghost btn-sm" data-acao="filial" data-nome="${U.esc(r.nome)}">${r.ativa ? 'Desativar' : 'Reativar'}</button>` }] });
  },

  render() {
    const termo = U.semAcento(U.$('busca-usr').value);
    const lista = termo ? this.perfis.filter(p => U.semAcento([p.nome, p.email, p.filial, p.papel].join(' ')).includes(termo)) : this.perfis;
    // "pendente" = nunca configurado (bloqueado e sem filial, não master)
    const pend = this.perfis.filter(p => !p.ativo && !p.filial && p.papel !== 'master');
    U.$('card-pendentes').hidden = !pend.length;
    this.tab.pend.setDados(pend);
    this.tab.usr.setDados(lista, true);
    this.tab.fil.setDados(this.filiaisTodas);
    const ativos = this.perfis.filter(p => p.ativo), n = k => ativos.filter(p => p.papel === k).length;
    U.$('kpi-usr').innerHTML = [
      [ativos.length, 'Usuários ativos', 'fa-users', 'blue'], [n('master'), 'Masters', 'fa-user-shield', 'purple'],
      [n('supervisor'), 'Supervisores', 'fa-user-tie', 'teal'], [n('visualizador'), 'Visualizadores', 'fa-eye', 'gray'],
      [pend.length, 'Aguardando liberação', 'fa-user-clock', 'amber'],
    ].map(([v, l, i, c]) => `<div class="kpi-card c-${c}"><div class="kpi-icon"><i class="fas ${i}"></i></div><div class="kpi-value">${v}</div><div class="kpi-label">${l}</div></div>`).join('');
  },

  /* ─────────────── MODAL ─────────────── */
  abrir(id) {
    const p = id ? this.perfis.find(x => x.id === id) : null;
    this.editando = p;
    U.$('u-erro').hidden = true;
    U.$('m-usr-titulo').innerHTML = p ? `<i class="fas fa-user-edit" style="color:var(--blue)"></i> ${U.esc(p.email)}` : '<i class="fas fa-user-plus" style="color:var(--blue)"></i> Novo usuário';
    U.$('u-email-wrap').hidden = U.$('u-senha-wrap').hidden = !!p;
    U.$('u-ativo-wrap').hidden = !p;
    U.$('u-nome').value = p?.nome || '';
    U.$('u-email').value = ''; U.$('u-senha').value = p ? '' : this.gerarSenha();
    const ativas = this.filiaisTodas.filter(f => f.ativa || f.nome === p?.filial).map(f => f.nome);
    U.$('u-filial').innerHTML = '<option value="">—</option>' + ativas.map(f => `<option>${U.esc(f)}</option>`).join('');
    U.$('u-filial').value = p?.filial || '';
    const papel = p ? p.papel : 'supervisor';
    document.querySelectorAll('input[name="u-papel"]').forEach(r => r.checked = r.value === papel);
    U.$('u-ativo').checked = p ? (p.ativo || (!p.filial && p.papel !== 'master')) : true;   // pendente → já sugere ativar
    U.setText('u-ativo-txt', U.$('u-ativo').checked ? 'Ativo' : 'Bloqueado');
    this._ajustarFilial();
    U.abrirModal('m-usr');
    (p ? U.$('u-nome') : U.$('u-email')).focus();
  },

  _papel() { return document.querySelector('input[name="u-papel"]:checked')?.value; },

  _ajustarFilial() {
    const papel = this._papel();
    U.$('u-filial-wrap').hidden = papel === 'master';
    U.$('u-filial-req').hidden = papel !== 'supervisor';
    U.$('u-filial').options[0].text = papel === 'visualizador' ? 'Todas as filiais' : '—';
  },

  gerarSenha() {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const a = crypto.getRandomValues(new Uint32Array(10));
    return Array.from(a, n => c[n % c.length]).join('');
  },

  async _funcao(corpo) {
    const { data, error } = await sb.functions.invoke('admin-usuarios', { body: corpo });
    if (error) {
      let msg = error.message;
      try { const j = await error.context.json(); msg = j.erro || msg; } catch { /* sem corpo JSON */ }
      if (/Failed to send|not found|404/i.test(msg)) msg = 'A função "admin-usuarios" ainda não foi publicada no Supabase (veja o README). Enquanto isso, crie o login em Authentication → Users; ele aparecerá aqui em "Aguardando liberação".';
      throw new Error(msg);
    }
    return data;
  },

  async salvar() {
    const erro = t => { U.$('u-erro').innerHTML = `<i class="fas fa-times-circle"></i> ${U.esc(t)}`; U.$('u-erro').hidden = false; };
    const papel = this._papel(), filial = U.$('u-filial').value || null, nome = U.$('u-nome').value.trim();
    if (papel === 'supervisor' && !filial) return erro('Supervisor precisa de uma filial.');
    const btn = U.$('u-salvar'); btn.disabled = true;
    try {
      if (this.editando) {
        const p = this.editando, ativo = U.$('u-ativo').checked;
        if (p.id === Auth.user.id && (papel !== 'master' || !ativo)
          && !(await U.confirmar({ titulo: 'Remover seu próprio acesso de master?', texto: 'Você perderá acesso a esta tela imediatamente.', icone: 'fa-user-slash', cor: 'red', botao: 'Sim, remover', botaoCor: 'btn-red' }))) return;
        const { data, error } = await sb.from('perfis').update({ nome: nome || null, papel, filial: papel === 'master' ? null : filial, ativo })
          .eq('id', p.id).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('Sem permissão para alterar este usuário.');
        U.toast('Acesso atualizado!');
        if (p.id === Auth.user.id && (papel !== 'master' || !ativo)) return location.replace('../index.html');
      } else {
        const email = U.$('u-email').value.trim().toLowerCase(), senha = U.$('u-senha').value;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return erro('Informe um e-mail válido.');
        if (senha.length < 8) return erro('A senha inicial precisa ter pelo menos 8 caracteres.');
        await this._funcao({ acao: 'criar', email, senha, nome, papel, filial: papel === 'master' ? null : filial });
        U.fecharModal('m-usr');
        await U.confirmar({ titulo: 'Usuário criado!', icone: 'fa-check', cor: 'green', botao: 'Copiar dados de acesso', botaoCor: 'btn-green',
          html: `<p class="confirm-text">Envie para a pessoa (ela pode trocar a senha depois em "Alterar senha"):</p>
                 <p class="confirm-text mono" style="margin-top:8px;color:var(--gray-800)">${U.esc(email)}<br>${U.esc(senha)}</p>` })
          .then(ok => ok && navigator.clipboard?.writeText(`Acesso ao Painel Logístico\nLink: ${new URL('../index.html', location.href).href}\nE-mail: ${email}\nSenha: ${senha}`)
            .then(() => U.toast('Copiado!')).catch(() => {}));
      }
      U.fecharModal('m-usr');
      await this.carregar();
    } catch (e) { erro(U.msgErro(e)); }
    finally { btn.disabled = false; }
  },

  async redefinirSenha(id) {
    const p = this.perfis.find(x => x.id === id); if (!p) return;
    const senha = this.gerarSenha();
    const ok = await U.confirmar({ titulo: `Redefinir senha de ${p.nome || p.email}?`, icone: 'fa-key', cor: 'amber', botao: 'Redefinir',
      html: `<p class="confirm-text">A nova senha será:</p><p class="confirm-text mono" style="font-size:1rem;color:var(--gray-900);margin-top:6px">${senha}</p>
             <p class="confirm-text" style="margin-top:6px">Ela será copiada para você enviar à pessoa.</p>` });
    if (!ok) return;
    U.overlay(true, 'Redefinindo…');
    try {
      await this._funcao({ acao: 'redefinir_senha', id, senha });
      navigator.clipboard?.writeText(`E-mail: ${p.email}\nNova senha: ${senha}`).catch(() => {});
      U.toast('Senha redefinida e copiada!');
    } catch (e) { U.toast(U.msgErro(e), 'err', { dur: 9000 }); }
    finally { U.overlay(false); }
  },

  /* ─────────────── FILIAIS ─────────────── */
  async addFilial() {
    const nome = U.$('nova-filial').value.trim().toUpperCase();
    if (!nome) return;
    if (this.filiaisTodas.some(f => f.nome === nome)) return U.toast('Essa filial já existe.', 'err');
    const { error } = await sb.from('filiais').insert({ nome });
    if (error) return U.toast('Erro: ' + U.msgErro(error), 'err');
    U.$('nova-filial').value = ''; U.toast('Filial adicionada!'); this.carregar();
  },

  async alternarFilial(nome) {
    const f = this.filiaisTodas.find(x => x.nome === nome); if (!f) return;
    if (f.ativa && !(await U.confirmar({ titulo: `Desativar ${nome}?`, texto: 'Ela some das listas de seleção. Os dados e usuários continuam guardados.', icone: 'fa-building', cor: 'amber', botao: 'Desativar' }))) return;
    const { error } = await sb.from('filiais').update({ ativa: !f.ativa }).eq('nome', nome);
    if (error) return U.toast('Erro: ' + U.msgErro(error), 'err');
    this.carregar();
  },
};

document.addEventListener('DOMContentLoaded', () => Usr.init());
