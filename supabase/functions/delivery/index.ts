// Edge Function "delivery" (etapa 2 da fase 1, 15/12/2026).
//  - {rota:'buscar'}: chamada pelo cron (pg_cron + pg_net, a cada 30 s) com o cabeçalho x-segredo
//    (env DELIVERY_SEGREDO = vault delivery_segredo). Sem JWT.
//  - {rota:'acao', acao, id, motivo?}: botões da fila. Confere o JWT aqui (deploy com --no-verify-jwt,
//    como a nfce): só dono, administrador e caixa. Cozinha e garçom só leem a fila.
//  - {rota:'conectar', merchantId}: etapa 4, liga a loja do iFood ao estabelecimento (só dono e administrador).
// Nesta etapa só existe o ambiente de teste do iFood (secrets IFOOD_TESTE_CLIENT_ID/SECRET).
// Lógica em fluxo.ts (testada com deno test); aqui só banco, conector e permissões.

import { createClient } from "npm:@supabase/supabase-js@2.117.0";
import { comCors } from "../_shared/cors.ts";
import { acao, type Banco, buscar, conectar, type PedidoDb } from "./fluxo.ts";
import { criarIfood } from "./ifood.ts";
import type { CfgAceite } from "./regras.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SEGREDO = Deno.env.get("DELIVERY_SEGREDO") || "";
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
const AMBIENTE = "teste";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Comparação em tempo constante do segredo do cron.
function mesmoSegredo(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Mesma regra de nfce/index.ts: dono com verificação em duas etapas só vale numa sessão aal2.
async function donoSessaoOk(jwt: string, uid: string): Promise<boolean> {
  try {
    const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    if (payload && payload.aal === "aal2") return true;
  } catch { /* JWT sem payload legível: segue para a lista de fatores */ }
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: uid });
  if (error) { console.error("[dono-aal] listFactors:", error); return false; }
  return !(data?.factors || []).some((f: { status?: string }) => f.status === "verified");
}

// Quem pode mexer na fila: dono ou colaborador ativo administrador/caixa.
async function caller(req: Request): Promise<{ tenantId: string; nome: string; papel: string } | null> {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data?.user) return null;
  const uid = data.user.id;
  const { data: owner } = await admin.from("tenant_owners").select("tenant_id").eq("user_id", uid).maybeSingle();
  if (owner) return (await donoSessaoOk(jwt, uid)) ? { tenantId: owner.tenant_id as string, nome: "Dono", papel: "owner" } : null;
  const { data: staff } = await admin.from("tenant_staff").select("tenant_id, role, active").eq("auth_user_id", uid).maybeSingle();
  if (staff && staff.active && (staff.role === "admin" || staff.role === "caixa")) {
    const meta = data.user.user_metadata as { staff_name?: string } | undefined;
    return { tenantId: staff.tenant_id as string, nome: meta?.staff_name || String(staff.role), papel: String(staff.role) };
  }
  return null;
}

function falhou(error: unknown, onde: string): never {
  throw new Error(`${onde}: ${(error as { message?: string })?.message || error}`);
}

const COLUNAS = "id,tenant_id,plataforma,ext_id,status,entrega_por,itens,obs,criado_em,aceito_em,aceito_por,pronto_em,saiu_em";

const banco: Banco = {
  async lojasLigadas() {
    const { data, error } = await admin.from("delivery_lojas").select("tenant_id,merchant_id")
      .eq("ligado", true).eq("plataforma", "ifood").eq("ambiente", AMBIENTE);
    if (error) falhou(error, "lojas");
    return data || [];
  },
  async registrarEvento(e) {
    const { error } = await admin.from("delivery_eventos")
      .upsert({ plataforma: "ifood", evento_id: e.evento_id, tenant_id: e.tenant_id, tipo: e.tipo }, { onConflict: "plataforma,evento_id", ignoreDuplicates: true });
    if (error) falhou(error, "evento");
    const { data, error: e2 } = await admin.from("delivery_eventos").select("processado")
      .eq("plataforma", "ifood").eq("evento_id", e.evento_id).single();
    if (e2) falhou(e2, "evento ler");
    return { processado: !!data.processado };
  },
  async marcarProcessado(id) {
    const { error } = await admin.from("delivery_eventos").update({ processado: true }).eq("plataforma", "ifood").eq("evento_id", id);
    if (error) falhou(error, "evento marcar");
  },
  async inserirPedido(l) {
    const { tipo: _tipo, ...linha } = l; // tipo (DELIVERY/TAKEOUT) não tem coluna; fica no bruto
    const { error } = await admin.from("delivery_pedidos").upsert(linha, { onConflict: "plataforma,ext_id", ignoreDuplicates: true });
    if (error) falhou(error, "pedido inserir");
  },
  async pedidoPorExt(plataforma, ext) {
    const { data, error } = await admin.from("delivery_pedidos").select(COLUNAS).eq("plataforma", plataforma).eq("ext_id", ext).maybeSingle();
    if (error) falhou(error, "pedido ler");
    return data as PedidoDb | null;
  },
  async pedidoDoTenant(id, tenantId) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const { data, error } = await admin.from("delivery_pedidos").select(COLUNAS).eq("id", id).eq("tenant_id", tenantId).maybeSingle();
    if (error) falhou(error, "pedido ler");
    return data as PedidoDb | null;
  },
  async atualizar(id, de, campos) {
    const { data, error } = await admin.from("delivery_pedidos").update({ ...campos, atualizado_em: new Date().toISOString() })
      .eq("id", id).eq("status", de).select("id");
    if (error) falhou(error, "pedido atualizar");
    return (data || []).length > 0;
  },
  async pedidosNovos(tenants) {
    const { data, error } = await admin.from("delivery_pedidos").select(COLUNAS)
      .in("tenant_id", tenants).eq("plataforma", "ifood").eq("status", "novo").order("criado_em").limit(200);
    if (error) falhou(error, "pedidos novos");
    return (data || []) as PedidoDb[];
  },
  async configs(tenants) {
    const { data, error } = await admin.from("delivery_config").select("tenant_id,aceite,rede_seg,sem_vinculo,sinal_em").in("tenant_id", tenants);
    if (error) falhou(error, "config");
    return Object.fromEntries((data || []).map((c) => [c.tenant_id, c as CfgAceite]));
  },
  async vinculos(tenants) {
    const { data, error } = await admin.from("delivery_vinculos").select("tenant_id,plataforma,ext_codigo").in("tenant_id", tenants);
    if (error) falhou(error, "vinculos");
    return data || [];
  },
  async lojaPorMerchant(plataforma, merchantId) {
    const { data, error } = await admin.from("delivery_lojas").select("id,tenant_id,ligado")
      .eq("plataforma", plataforma).eq("merchant_id", merchantId).maybeSingle();
    if (error) falhou(error, "loja ler");
    return data;
  },
  async inserirLoja(l) {
    const { error } = await admin.from("delivery_lojas").insert({ ...l, nome: l.nome || null, ligado: true, ambiente: AMBIENTE });
    if (error) falhou(error, "loja inserir");
  },
  async religarLoja(id) {
    const { error } = await admin.from("delivery_lojas").update({ ligado: true }).eq("id", id);
    if (error) falhou(error, "loja religar");
  },
};

const ifood = criarIfood({
  fetch,
  clientId: Deno.env.get("IFOOD_TESTE_CLIENT_ID") || "",
  clientSecret: Deno.env.get("IFOOD_TESTE_CLIENT_SECRET") || "",
  agora: () => Date.now(),
  async lerToken() {
    const { data } = await admin.from("delivery_tokens").select("token,expira_em").eq("plataforma", "ifood").eq("ambiente", AMBIENTE).maybeSingle();
    return data as { token: string; expira_em: string } | null;
  },
  async gravarToken(token, expira) {
    const { error } = await admin.from("delivery_tokens")
      .upsert({ plataforma: "ifood", ambiente: AMBIENTE, token, expira_em: expira.toISOString() }, { onConflict: "plataforma,ambiente" });
    if (error) console.error("[delivery] gravar token:", error.message);
  },
});

const dep = { banco, ifood, agora: () => Date.now() };

Deno.serve(comCors(async (req) => {
  if (req.method !== "POST") return json({ ok: false, erro: "Método não permitido." }, 405);
  let corpo: { rota?: string; acao?: unknown; id?: unknown; motivo?: unknown; merchantId?: unknown };
  try { corpo = await req.json(); } catch { return json({ ok: false, erro: "Pedido inválido." }, 400); }

  if (corpo.rota === "buscar") {
    if (!mesmoSegredo(req.headers.get("x-segredo") || "", SEGREDO)) return json({ ok: false }, 401);
    try {
      return json({ ok: true, ...(await buscar(dep)) });
    } catch (e) {
      console.error("[delivery] buscar:", (e as Error).message);
      return json({ ok: false }, 500);
    }
  }

  if (corpo.rota === "acao") {
    const quem = await caller(req);
    if (!quem) return json({ ok: false, erro: "Só o administrador e o caixa mexem nos pedidos do delivery." }, 403);
    try {
      const r = await acao(dep, quem, corpo);
      return json(r.body, r.status);
    } catch (e) {
      console.error("[delivery] acao:", (e as Error).message);
      return json({ ok: false, erro: "Não deu para concluir agora. Tente de novo." }, 500);
    }
  }

  if (corpo.rota === "conectar") { // etapa 4: tela Configurar › Plataformas (dono e administrador; conferido em conectar)
    const quem = await caller(req);
    if (!quem) return json({ ok: false, erro: "Só o dono e o administrador conectam lojas." }, 403);
    try {
      const r = await conectar(dep, quem, corpo);
      return json(r.body, r.status);
    } catch (e) {
      console.error("[delivery] conectar:", (e as Error).message);
      return json({ ok: false, erro: "Não deu para conectar agora. Tente de novo." }, 500);
    }
  }

  return json({ ok: false, erro: "Rota desconhecida." }, 400);
}, "POST, OPTIONS"));
