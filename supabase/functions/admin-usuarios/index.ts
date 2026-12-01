// ============================================================================
// Edge Function: admin-usuarios
// Permite que um usuário MASTER crie logins e redefina senhas pela tela
// "Usuários", sem precisar entrar no painel do Supabase.
//
// Publicar:  supabase functions deploy admin-usuarios
// (SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY já vêm
//  configuradas automaticamente nas Edge Functions do Supabase.)
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const PAPEIS = ["master", "supervisor", "visualizador"];

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // 1) Quem está chamando? Precisa ser master ativo.
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data: quem, error: errQuem } = await admin.auth.getUser(token);
  if (errQuem || !quem?.user) return resposta({ erro: "Sessão inválida. Entre de novo." }, 401);

  const { data: perfil } = await admin.from("perfis")
    .select("papel, ativo").eq("id", quem.user.id).maybeSingle();
  if (!perfil || !perfil.ativo || perfil.papel !== "master") {
    return resposta({ erro: "Apenas usuários master podem fazer isso." }, 403);
  }

  let corpo: Record<string, string | null>;
  try { corpo = await req.json(); } catch { return resposta({ erro: "Corpo inválido" }, 400); }

  // 2) Ações
  if (corpo.acao === "criar") {
    const email = String(corpo.email || "").trim().toLowerCase();
    const senha = String(corpo.senha || "");
    const papel = String(corpo.papel || "supervisor");
    const filial = corpo.filial || null;
    const nome = String(corpo.nome || "").trim() || email.split("@")[0];

    if (!email.includes("@")) return resposta({ erro: "E-mail inválido." }, 400);
    if (senha.length < 6) return resposta({ erro: "A senha precisa ter pelo menos 6 caracteres." }, 400);
    if (!PAPEIS.includes(papel)) return resposta({ erro: "Papel inválido." }, 400);
    if (papel === "supervisor" && !filial) return resposta({ erro: "Supervisor precisa de uma filial." }, 400);

    const { data: novo, error } = await admin.auth.admin.createUser({
      email, password: senha, email_confirm: true, user_metadata: { nome },
    });
    if (error) return resposta({ erro: error.message }, 400);

    // O gatilho do banco já criou o perfil inativo; aqui ele é configurado e liberado.
    const { error: errPerfil } = await admin.from("perfis").upsert({
      id: novo.user.id, email, nome, papel,
      filial: papel === "master" ? null : filial, ativo: true,
    });
    if (errPerfil) return resposta({ erro: errPerfil.message }, 400);
    return resposta({ ok: true, id: novo.user.id });
  }

  if (corpo.acao === "redefinir_senha") {
    const senha = String(corpo.senha || "");
    if (!corpo.id) return resposta({ erro: "Usuário não informado." }, 400);
    if (senha.length < 6) return resposta({ erro: "A senha precisa ter pelo menos 6 caracteres." }, 400);
    const { error } = await admin.auth.admin.updateUserById(String(corpo.id), { password: senha });
    if (error) return resposta({ erro: error.message }, 400);
    return resposta({ ok: true });
  }

  return resposta({ erro: "Ação desconhecida." }, 400);
});
