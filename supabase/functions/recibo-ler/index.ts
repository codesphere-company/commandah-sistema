// Edge Function: recibo-ler (t-recibo, tarefa 1, 29/11/2026; desenho em
// docs/superpowers/specs/2026-11-29-leitura-recibo-design.md, plano em docs/superpowers/plans).
// "Ler recibo" na Compra sem nota: devolve os campos para a tela preencher; não grava compra nenhuma (a dona
// confere e salva pela RPC notas_entrada_sem_nota_salvar) e nunca guarda a imagem (só passa para o Gemini).
//
// POST { acao: "sefaz", url }     -> QR de NFC-e do PR: { origem:"sefaz", emitente, numero, serie, data, itens, total, chave }
//                                    | { erro: "url_invalida" | "sem_itens" }. Não conta no limite.
// POST { acao: "foto", imagem }   -> data URL JPEG/PNG/PDF até 8 MB: { origem:"foto", tipo, emitente, numero, data, itens,
//                                    total, forma_pagamento, chave } | { erro: "limite" | "falha" | "imagem_invalida" }
//
// Quem pode: dono (com 2 etapas, só em sessão aal2) ou colaborador ativo com "contas" ou "insumos" (as mesmas
// permissões da Compra sem nota). Sem usuário válido: 401; sem permissão: 403. Publicar com --no-verify-jwt (como
// a notas-entrada): o JWT é conferido aqui dentro.
// Limite: RECIBO_LIMITE_DIA leituras por IA por estabelecimento por dia (padrão 60, abaixo da cota grátis do
// Gemini), contadas em recibo_leituras pela RPC recibo_leitura_contar (migration 20261204000000). Conta toda
// chamada ao Gemini, inclusive as que falham, porque a cota do Google também conta.
import { createClient } from "npm:@supabase/supabase-js@2.117.0";
import { comCors } from "../_shared/cors.ts";
import { consultarSefaz, urlSefazValida } from "./sefaz.ts";
import { chamarGemini, type Comprador, normalizar, semComprador } from "./gemini.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const IMAGEM_MAX = 8 * 1024 * 1024;

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Mesma regra da nfce/notas-entrada (item 3, 12/11): dono com 2 etapas ligada só vale numa sessão aal2.
async function donoSessaoOk(jwt: string, uid: string): Promise<boolean> {
  try {
    const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    if (payload && payload.aal === "aal2") return true;
  } catch { /* JWT sem payload legível: segue para a lista de fatores */ }
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: uid });
  if (error) { console.error("[dono-aal] listFactors:", error); return false; }
  return !(data?.factors || []).some((f: { status?: string }) => f.status === "verified");
}

type Quem = { tenantId: string; papel: string; jwt: string };
// Quem chama: dono ou colaborador ativo (copiado da notas-entrada; a permissão vem de tem_permissao).
async function caller(req: Request): Promise<Quem | null> {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data?.user) return null;
  const uid = data.user.id;
  const { data: owner } = await admin.from("tenant_owners").select("tenant_id").eq("user_id", uid).maybeSingle();
  if (owner) return (await donoSessaoOk(jwt, uid)) ? { tenantId: owner.tenant_id as string, papel: "owner", jwt } : null;
  const { data: staff } = await admin.from("tenant_staff").select("tenant_id, role, active").eq("auth_user_id", uid).maybeSingle();
  if (staff && staff.active) return { tenantId: staff.tenant_id as string, papel: String(staff.role), jwt };
  return null;
}

// t-recibo: a permissão é a mesma do banco (tem_permissao), chamada com o JWT de quem pediu, como na
// notas-entrada; assim a tela, o RLS e esta função nunca discordam. Erro na consulta fecha (false).
async function pode(q: Quem, token: string): Promise<boolean> {
  if (q.papel === "owner" || q.papel === "admin") return true;
  const cli = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${q.jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await cli.rpc("tem_permissao", { p_token: token });
  if (error) { console.error("[recibo-ler] tem_permissao:", error); return false; }
  return data === true;
}

function limiteDia(): number {
  const n = parseInt(Deno.env.get("RECIBO_LIMITE_DIA") || "", 10);
  return Number.isFinite(n) && n >= 0 ? n : 60;
}

// Data URL → { base64, mime } só se for JPEG/PNG de verdade (bytes iniciais conferidos) e até 8 MB.
// A tela manda JPEG; PNG fica para foto escolhida da galeria.
function imagemValida(x: unknown): { base64: string; mime: string } | null {
  if (typeof x !== "string") return null;
  const m = /^data:(image\/(?:jpeg|png)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/.exec(x);
  if (!m) return null;
  const b64 = m[2];
  if (Math.floor(b64.length * 3 / 4) > IMAGEM_MAX) return null;
  let ini: Uint8Array;
  try { ini = Uint8Array.from(atob(b64.slice(0, 16)), (c) => c.charCodeAt(0)); } catch { return null; }
  const jpeg = ini[0] === 0xff && ini[1] === 0xd8 && ini[2] === 0xff;
  const png = ini[0] === 0x89 && ini[1] === 0x50 && ini[2] === 0x4e && ini[3] === 0x47;
  const pdf = ini[0] === 0x25 && ini[1] === 0x50 && ini[2] === 0x44 && ini[3] === 0x46; // %PDF (30/11: PDF também)
  if ((m[1] === "image/jpeg" && !jpeg) || (m[1] === "image/png" && !png) || (m[1] === "application/pdf" && !pdf)) return null;
  return { base64: b64, mime: m[1] };
}

// t-recibo-comprador (30/11/2026): nome e CNPJ do próprio estabelecimento, para a IA nunca pôr o comprador como
// fornecedor. Nome do cadastro (tenant_owners) e o nome da casa em Configurações; CNPJ das notas de compra.
async function compradorDo(tenant: string): Promise<Comprador> {
  const nomes: string[] = [];
  let cnpj: string | null = null;
  try {
    const [o, s, n] = await Promise.all([
      admin.from("tenant_owners").select("business_name").eq("tenant_id", tenant).maybeSingle(),
      admin.from("app_data").select("value").eq("tenant_id", tenant).eq("key", "cantina2:settings").maybeSingle(),
      admin.from("notas_entrada_config").select("cnpj").eq("tenant_id", tenant).maybeSingle(),
    ]);
    for (const x of [o.data?.business_name, (s.data?.value as Record<string, unknown> | null)?.clubName]) {
      const t = typeof x === "string" ? x.trim() : "";
      if (t && !nomes.includes(t)) nomes.push(t.slice(0, 120));
    }
    const c = typeof n.data?.cnpj === "string" ? n.data.cnpj.replace(/\D/g, "") : "";
    cnpj = c.length === 14 ? c : null;
  } catch (e) { console.error("[recibo-ler] comprador:", String(e).slice(0, 200)); }
  return { nomes, cnpj };
}

async function lerFoto(q: Quem, imagem: unknown) {
  const img = imagemValida(imagem);
  if (!img) return json({ erro: "imagem_invalida" });
  if (!Deno.env.get("GEMINI_API_KEY")) { console.error("[recibo-ler] secret GEMINI_API_KEY ausente"); return json({ erro: "falha" }); }
  // Conta antes de chamar: a chamada que falhar também gastou a cota do Google.
  const { data: cabe, error } = await admin.rpc("recibo_leitura_contar", { p_tenant: q.tenantId, p_limite: limiteDia() });
  if (error) throw error;
  if (cabe !== true) return json({ erro: "limite" });
  const comprador = await compradorDo(q.tenantId);
  let texto: string | null = null;
  try { texto = await chamarGemini(img.base64, img.mime, comprador); } catch (e) { console.error("[recibo-ler] gemini:", String(e).slice(0, 200)); }
  const lida = texto ? normalizar(texto) : null;
  return json(lida ? semComprador(lida, comprador) : { erro: "falha" });
}

Deno.serve(comCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let body: { acao?: string; url?: unknown; imagem?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
  if (!body || typeof body !== "object") return json({ error: "Pedido inválido." }, 400);

  try {
    const q = await caller(req);
    if (!q) return json({ error: "Entre de novo e tente outra vez." }, 401);
    if (!(await pode(q, "contas")) && !(await pode(q, "insumos"))) return json({ error: "Sem permissão para lançar compra." }, 403);

    if (body.acao === "sefaz") {
      const u = urlSefazValida(body.url);
      if (!u) return json({ erro: "url_invalida" });
      const cupom = await consultarSefaz(u);
      return json(cupom || { erro: "sem_itens" });
    }
    if (body.acao === "foto") return await lerFoto(q, body.imagem);
    return json({ error: "Ação inválida." }, 400);
  } catch (e) {
    console.error("[recibo-ler]", body.acao, e);
    return json({ error: "Não foi possível concluir agora. Tente de novo em alguns segundos." }, 503);
  }
}, "POST, OPTIONS"));
