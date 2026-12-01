/* ============================================================================
   LOGIN
   ============================================================================ */
(function () {
  // Só aceita voltar para páginas do próprio sistema (evita redirecionamento externo)
  const pedido = new URLSearchParams(location.search).get('volta') || '';
  const volta = /^(index\.html|pages\/[\w-]+\.html)(\?[\w=&%.-]*)?$/.test(pedido) && !pedido.startsWith('pages/login')
    ? '../' + pedido : '../index.html';

  sb.auth.getSession().then(({ data }) => { if (data.session) location.replace(volta); });

  const msg = t => { U.$('msg').innerHTML = `<i class="fas fa-exclamation-circle"></i> ${U.esc(t)}`; U.$('msg').hidden = false; };

  U.$('form-login').addEventListener('submit', async e => {
    e.preventDefault();
    U.$('msg').hidden = true;
    const email = U.$('email').value.trim().toLowerCase(), senha = U.$('senha').value;
    if (!email || !senha) return msg('Preencha e-mail e senha.');
    const btn = U.$('btn-entrar');
    btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Entrando...';
    const { error } = await sb.auth.signInWithPassword({ email, password: senha });
    if (error) {
      btn.disabled = false; btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Entrar';
      return msg(/invalid login/i.test(error.message) ? 'E-mail ou senha incorretos.' : U.msgErro(error));
    }
    location.replace(volta);
  });
})();
