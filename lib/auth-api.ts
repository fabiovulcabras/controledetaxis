import { supabaseAdmin } from "./supabase-admin";

export type Perfil = "admin" | "planejamento" | "consulta" | "maxtour";
export type UsuarioApi = { id: string; nome: string; perfil: Perfil };

/** Lê o usuário do token enviado pelo painel (Authorization: Bearer <access_token>) e confere o perfil. */
export async function usuarioDaRequisicao(req: Request, perfis: Perfil[]): Promise<UsuarioApi | Response> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ erro: "Faça login para continuar." }, { status: 401 });
  try {
    const db = supabaseAdmin();
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) {
      // Chave de serviço errada (de outro projeto, ou a anon no lugar da service role) também cai aqui
      const chaveErrada = /invalid api key|jwt|signature/i.test(error?.message ?? "");
      return Response.json({ erro: chaveErrada
        ? `O servidor não conseguiu validar a sessão (${error?.message}). Confira se SUPABASE_SERVICE_ROLE_KEY é a chave service_role do mesmo projeto.`
        : "Sessão expirada. Entre novamente." }, { status: 401 });
    }
    const { data: perfil, error: erroPerfil } = await db.from("profiles").select("id,nome,perfil,ativo").eq("id", data.user.id).maybeSingle();
    if (erroPerfil) return Response.json({ erro: `Não foi possível ler seu perfil: ${erroPerfil.message}` }, { status: 500 });
    if (!perfil?.ativo || !perfis.includes(perfil.perfil)) return Response.json({ erro: "Seu perfil não permite esta ação." }, { status: 403 });
    // 2 fatores obrigatório (parâmetro mfa_obrigatorio): admin e planejamento só com a sessão confirmada (aal2)
    if (perfil.perfil !== "consulta" && nivelDaSessao(token) !== "aal2") {
      const { data: p } = await db.from("parametros").select("valor").eq("chave", "mfa_obrigatorio").maybeSingle();
      if (String(p?.valor ?? "").trim().toLowerCase() === "sim") return Response.json({ erro: "Confirme o código do aplicativo autenticador para continuar." }, { status: 403 });
    }
    return { id: perfil.id, nome: perfil.nome, perfil: perfil.perfil };
  } catch (err) {
    return Response.json({ erro: err instanceof Error ? err.message : "Erro ao validar o acesso." }, { status: 500 });
  }
}

/** Nível de garantia da sessão (aal1/aal2) no token já validado por getUser. */
function nivelDaSessao(token: string): string {
  try {
    const parte = token.split(".")[1] ?? "";
    return String(JSON.parse(Buffer.from(parte.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"))?.aal ?? "aal1");
  } catch { return "aal1"; }
}

/** Mensagem de erro legível para devolver ao painel. */
export function mensagemDeErro(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/relation .* does not exist|could not find the (table|function|'.*' column)|column .* does not exist/i.test(msg)) {
    return `${msg} — o banco está desatualizado. Rode no SQL Editor do Supabase os arquivos da pasta supabase/ que ainda não rodou (schema.sql e as migrações 002, 003...).`;
  }
  return msg;
}

export const erroJson = (mensagem: string, status = 400) => Response.json({ erro: mensagem }, { status });

/** Cliente Supabase agindo como o usuário logado (RLS e auth.uid() valem). */
export async function clienteDoUsuario(req: Request) {
  const { createClient } = await import("@supabase/supabase-js");
  const { fetchSemCache } = await import("./fetch-sem-cache");
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: fetchSemCache },
  });
}
