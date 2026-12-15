// Edge Function: dono
// Gerente cria a própria conta com o código de uso único que o dono gerou na página do dono
// (t-dono, 10/12/2026). Molde: a função "escritorio" (mesmas validações e o mesmo desfazer).
// Roda sem login (verify_jwt = false): o próprio código é a barreira, como no escritório.
// O autenticador é cadastrado na primeira entrada, pela página /dono/.
//
// Corpo: { codigo, nome, email, senha }  →  { ok: true }
// Deploy: npx supabase functions deploy dono --project-ref ezfoymdesmarpunmixbs --use-api --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2.117.0";
import { comCors } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const SENHA_MIN = 8;
const SENHA_MAX = 72;
const CODIGO_RUIM = "Código inválido, vencido ou já usado.";
const EMAIL_EXISTE = "Este e-mail já tem conta no Commandah. Entre com ele e use \"Ligar outro estabelecimento\".";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function internalError(publicMsg: string, detail?: unknown) {
  console.error("[dono]", publicMsg, detail);
  return json({ error: publicMsg }, 500);
}
function normalizar(c: string) { return c.toUpperCase().replace(/[^A-Z0-9]/g, ""); }

Deno.serve(comCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Corpo inválido" }, 400); }

  const codigo = normalizar(String(body.codigo || ""));
  const nome = String(body.nome || "").trim().replace(/\s+/g, " ");
  const email = String(body.email || "").trim().toLowerCase();
  const senha = String(body.senha || "");

  if (!codigo || !nome || !email || !senha) return json({ error: "Preencha o código, seu nome, e-mail e senha." }, 400);
  if (codigo.length !== 12) return json({ error: CODIGO_RUIM }, 400);
  if (nome.length < 2 || nome.length > 60) return json({ error: "Seu nome precisa ter de 2 a 60 caracteres." }, 400);
  if (!EMAIL_RE.test(email) || email.endsWith(".commandah.internal")) return json({ error: "E-mail inválido." }, 400);
  if (senha.length < SENHA_MIN) return json({ error: `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.` }, 400);
  if (new TextEncoder().encode(senha).length > SENHA_MAX) return json({ error: "Senha longa demais." }, 400);

  // deleteUser devolve {error} em vez de lançar; confere e registra a falha.
  const desfazerConta = async (id: string) => {
    try {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) console.error("[dono] falha ao desfazer conta:", error);
    } catch (e) {
      console.error("[dono] falha ao desfazer conta:", e);
    }
  };
  // Conta criada nesta chamada e ainda não ligada: se algo lançar depois, é apagada.
  let userId: string | null = null;

  try {
    // 1) Confere o código antes de criar qualquer conta.
    const { data: valido, error: vErr } = await admin.rpc("dono_convite_valido", { p_codigo: codigo });
    if (vErr) return internalError("Não foi possível conferir o código agora.", vErr);
    if (valido !== true) return json({ error: CODIGO_RUIM }, 400);

    // 2) Cria a conta (a API de admin funciona com o cadastro público desligado).
    const { data: created, error: cErr } = await admin.auth.admin.createUser({
      email, password: senha, email_confirm: true,
      user_metadata: { source: "commandah-dono-gerente" },
    });
    if (cErr || !created?.user) {
      const msg = String((cErr as { message?: string } | null)?.message || "");
      const code = String((cErr as { code?: string } | null)?.code || "");
      if (code === "email_exists" || /already (been )?registered|already exists/i.test(msg)) return json({ error: EMAIL_EXISTE }, 409);
      if (code === "weak_password" || /password/i.test(msg)) return json({ error: "Senha fraca. Use pelo menos 8 caracteres, misturando letras e números." }, 400);
      return internalError("Não foi possível criar a conta agora.", cErr);
    }
    userId = created.user.id;

    // 3) Consome o código e liga o gerente ao estabelecimento. Falhou: apaga a conta.
    const { error: tErr } = await admin.rpc("dono_cadastrar", { p_user: userId, p_codigo: codigo, p_nome: nome });
    if (tErr) {
      const id = userId;
      userId = null;
      await desfazerConta(id);
      const m = String(tErr.message || "");
      if (m.includes("CONVITE_INVALIDO")) return json({ error: CODIGO_RUIM }, 400);
      if (m.includes("CONTA_DE_ESTABELECIMENTO")) return json({ error: "Esta conta é de um estabelecimento e não pode ser usada como gerente." }, 409);
      if (m.includes("NOME_INVALIDO")) return json({ error: "Seu nome precisa ter de 2 a 60 caracteres." }, 400);
      return internalError("Não foi possível criar o acesso agora.", tErr);
    }

    userId = null;
    return json({ ok: true });
  } catch (e) {
    // dono_cadastrar lançou (rede): a conta criada não pode ficar órfã.
    if (userId) await desfazerConta(userId);
    return internalError("Erro inesperado no cadastro do gerente.", e);
  }
}, "POST, OPTIONS"));
