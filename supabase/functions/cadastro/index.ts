// Edge Function: cadastro
// Cria um estabelecimento novo com código de convite (auditoria de lançamento 11/11, A1).
// Antes o navegador fazia auth.signUp e inseria em tenant_owners com o tenant_id que quisesse;
// agora o cadastro público do Auth fica desligado e só esta função cria o dono, depois de
// conferir o convite. Roda sem login (verify_jwt = false): o próprio convite é a barreira.
//
// Corpo: { codigo, nome, email, senha }  →  { ok: true, tenant_id }
// 07/12/2026 teste grátis: sem `codigo`, vale o Turnstile (conferido aqui; a API de admin pula o captcha do Auth)
// e o limite de 3 cadastros por endereço de internet por dia. Corpo { nome, email, senha, turnstile }
// → { ok: true, tenant_id, teste_ate } com 14 dias de teste (cadastro_teste_gratis). Secret TURNSTILE_SECRET.
// Deploy: npx supabase functions deploy cadastro --project-ref ezfoymdesmarpunmixbs --use-api --no-verify-jwt
// Item 7 (16/11): versão exata, a mesma do site (index.html); "@2" pegava a última 2.x a cada deploy.
import { createClient } from "npm:@supabase/supabase-js@2.117.0";
import { comCors } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const SENHA_MIN = 8;
const SENHA_MAX = 72;
const CONVITE_RUIM = "Código de convite inválido, vencido ou já usado.";
const TURNSTILE_SECRET = Deno.env.get("TURNSTILE_SECRET") || "";
const TURNSTILE_VERIFY_URL = Deno.env.get("TURNSTILE_VERIFY_URL") || "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const ROBO = "Confirme que você não é um robô e tente de novo.";
const LIMITE_DIA = 3;

// Item 7 (16/11): os cabeçalhos CORS (só do site oficial) vêm de comCors (../_shared/cors.ts).
function corsHeaders() {
  return { "Content-Type": "application/json" };
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders() });
}
function internalError(publicMsg: string, detail?: unknown) {
  console.error("[cadastro]", publicMsg, detail);
  return json({ error: publicMsg }, 500);
}
function normalizar(c: string) { return c.toUpperCase().replace(/[^A-Z0-9]/g, ""); }
function ipDo(req: Request) {
  return (req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0] || "").trim();
}
// LGPD: guarda só um resumo do endereço, nunca o endereço.
async function resumoIp(ip: string) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("cadastro|" + (ip || "sem-ip"))));
  return Array.from(b.slice(0, 12)).map((x) => x.toString(16).padStart(2, "0")).join("");
}
function hojeBrasilia() { return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); }
async function turnstileOk(token: string, ip: string) {
  if (!token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret: TURNSTILE_SECRET, response: token });
  if (ip) form.set("remoteip", ip);
  try {
    const r = await fetch(TURNSTILE_VERIFY_URL, { method: "POST", body: form });
    const j = await r.json();
    return j && j.success === true;
  } catch (e) { console.error("[cadastro] turnstile:", e); return false; }
}

Deno.serve(comCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Corpo inválido" }, 400); }

  const codigo = normalizar(String(body.codigo || ""));
  const nome = String(body.nome || "").trim().replace(/\s+/g, " ");
  const email = String(body.email || "").trim().toLowerCase();
  const senha = String(body.senha || "");

  const teste = !codigo;
  if (!nome || !email || !senha) return json({ error: "Preencha nome do estabelecimento, e-mail e senha." }, 400);
  if (!teste && codigo.length !== 12) return json({ error: CONVITE_RUIM }, 400);
  if (nome.length < 2 || nome.length > 80) return json({ error: "O nome do estabelecimento precisa ter de 2 a 80 caracteres." }, 400);
  if (!EMAIL_RE.test(email) || email.endsWith(".commandah.internal")) return json({ error: "E-mail inválido." }, 400);
  if (senha.length < SENHA_MIN) return json({ error: `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.` }, 400);
  if (new TextEncoder().encode(senha).length > SENHA_MAX) return json({ error: "Senha longa demais." }, 400);

  try {
    let ipChave = "";
    if (teste) {
      // 1) Teste grátis: robô e limite por endereço antes de criar qualquer conta.
      if (!TURNSTILE_SECRET) return json({ error: "Cadastro sem convite ainda não está ligado. Fale com o Commandah." }, 503);
      const ip = ipDo(req);
      if (!(await turnstileOk(String(body.turnstile || ""), ip))) return json({ error: ROBO }, 400);
      ipChave = await resumoIp(ip);
      const { data: tent, error: lErr } = await admin.from("cadastro_tentativas").select("n").eq("ip", ipChave).eq("dia", hojeBrasilia()).maybeSingle();
      if (lErr) return internalError("Não foi possível conferir o cadastro agora.", lErr);
      if (tent && Number(tent.n) >= LIMITE_DIA) return json({ error: "Muitos cadastros hoje deste endereço. Tente amanhã ou fale com o Commandah." }, 429);
    } else {
      // 1) Confere o convite antes de criar qualquer conta.
      const { data: valido, error: vErr } = await admin.rpc("convite_valido", { p_codigo: codigo });
      if (vErr) return internalError("Não foi possível conferir o convite agora.", vErr);
      if (valido !== true) return json({ error: CONVITE_RUIM }, 400);
    }

    // 2) Cria a conta do dono (a API de admin funciona com o cadastro público desligado).
    const { data: created, error: cErr } = await admin.auth.admin.createUser({
      email, password: senha, email_confirm: true,
      user_metadata: { source: "commandah-cadastro", business_name: nome },
    });
    if (cErr || !created?.user) {
      const msg = String((cErr as { message?: string } | null)?.message || "");
      const code = String((cErr as { code?: string } | null)?.code || "");
      if (code === "email_exists" || /already (been )?registered|already exists/i.test(msg)) {
        return json({ error: "Este e-mail já tem conta no Commandah. Use outro e-mail." }, 409);
      }
      if (code === "weak_password" || /password/i.test(msg)) return json({ error: "Senha fraca. Use pelo menos 8 caracteres, misturando letras e números." }, 400);
      return internalError("Não foi possível criar a conta agora.", cErr);
    }
    const userId = created.user.id;

    // 3) Consome o convite e cria o estabelecimento (com trava no banco). Falhou: apaga a conta.
    const { data: tenantId, error: tErr } = teste
      ? await admin.rpc("cadastro_teste_gratis", { p_user: userId, p_nome: nome })
      : await admin.rpc("cadastro_por_convite", { p_user: userId, p_codigo: codigo, p_nome: nome });
    if (tErr || typeof tenantId !== "string") {
      await admin.auth.admin.deleteUser(userId).catch((e) => console.error("[cadastro] falha ao desfazer conta:", e));
      const m = String(tErr?.message || "");
      if (m.includes("CONVITE_INVALIDO")) return json({ error: CONVITE_RUIM }, 400);
      if (m.includes("NOME_INVALIDO")) return json({ error: "O nome do estabelecimento precisa ter de 2 a 80 caracteres." }, 400);
      if (m.includes("JA_TEM_ESTABELECIMENTO")) return json({ error: "Este e-mail já tem conta no Commandah. Use outro e-mail." }, 409);
      return internalError("Não foi possível criar o estabelecimento agora.", tErr);
    }

    if (teste) {
      // Conta só cadastro criado (e-mail repetido ou erro não gastam a vaga do dia).
      const dia = hojeBrasilia();
      const { data: t2 } = await admin.from("cadastro_tentativas").select("n").eq("ip", ipChave).eq("dia", dia).maybeSingle();
      const { error: cntErr } = await admin.from("cadastro_tentativas").upsert({ ip: ipChave, dia, n: Number(t2?.n || 0) + 1 }, { onConflict: "ip,dia" });
      if (cntErr) console.error("[cadastro] falha ao contar o cadastro:", cntErr);
    }

    const { error: logErr } = await admin.from("audit_log").insert({
      tenant_id: tenantId, actor_name: "Cadastro", entity: "tenant", entity_id: tenantId,
      action: teste ? `Estabelecimento criado pelo teste grátis: ${nome}` : `Estabelecimento criado com convite (••••${codigo.slice(-4)}): ${nome}`,
      meta: { email },
    });
    if (logErr) console.error("[cadastro] falha ao registrar no audit_log:", logErr);

    if (!teste) return json({ ok: true, tenant_id: tenantId });
    const { data: ass } = await admin.from("assinaturas").select("teste_ate").eq("tenant_id", tenantId).maybeSingle();
    return json({ ok: true, tenant_id: tenantId, teste_ate: ass?.teste_ate ? String(ass.teste_ate).slice(0, 10) : null });
  } catch (e) {
    return internalError("Erro inesperado no cadastro.", e);
  }
}, "POST, OPTIONS"));
