// Edge Function: mensalidade (06/12/2026). Mensalidade do Commandah pelo Mercado Pago DA PLATAFORMA (conta do dono do
// Commandah; nunca a conta de um estabelecimento). Regras do banco: migration 20261229000000_mensalidades.sql.
//
// POST { acao: "minha" }      -> dono/admin: plano, valor, vencimento, situação e a mensalidade aberta (se houver)
// POST { acao: "pix" }        -> dono/admin: QR e "copia e cola" da mensalidade aberta (cria no Mercado Pago se preciso)
// POST { acao: "cartao" }     -> dono/admin: link do Mercado Pago para autorizar a cobrança mensal no cartão
// POST { acao: "tirar_cartao" } -> dono/admin: cancela a cobrança no cartão (volta para Pix). Também usado ao cancelar.
// POST { acao: "cartao_valor" } -> dono/admin: ajusta o valor da cobrança no cartão ao valor do próximo vencimento
//   (11/12: depois de subir/descer de plano; a rotina diária também confere todos os cartões).
// Mudar plano, cancelar e dados da nota são RPCs chamadas direto pelo navegador (20270104000000).
// POST { acao: "rotina" } + x-segredo = MENSALIDADE_SEGREDO -> cron diário: abre/atrasa/suspende e confere os cartões
// POST /mensalidade/aviso?k=<MENSALIDADE_SEGREDO>  -> aviso do Mercado Pago (payment / subscription_*)
//
// Aviso opcional (Pix já manda notification_url; o cartão é conferido também na rotina diária).
// O aviso só diz "olhe este id": a situação vem sempre da consulta à API com o token da plataforma (um aviso falso
// não paga nada). Secrets: MP_PLATAFORMA_TOKEN (Access Token de produção), MENSALIDADE_SEGREDO.
// Publicar com --no-verify-jwt (cron e aviso não têm JWT; o resto confere o JWT aqui dentro).
import { createClient } from "npm:@supabase/supabase-js@2.117.0";
import { comCors } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOKEN = Deno.env.get("MP_PLATAFORMA_TOKEN") || "";
const SEGREDO = Deno.env.get("MENSALIDADE_SEGREDO") || "";
const MP = (Deno.env.get("MP_PLATAFORMA_API") || "https://api.mercadopago.com").replace(/\/+$/, "");
const SITE = "https://app.commandah.com.br/"; // t-app (09/12): volta do pagamento no endereço do sistema
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function iguais(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const NOME_PLANO: Record<string, string> = { balcao: "Balcão", padrao: "Balcão", salao: "Salão", clube: "Clube" };

async function mp(metodo: string, caminho: string, corpo?: unknown, idem?: string): Promise<{ status: number; json: any }> {
  if (!TOKEN) return { status: 503, json: { message: "sem token" } };
  const headers: Record<string, string> = { Authorization: `Bearer ${TOKEN}` };
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  if (idem) headers["X-Idempotency-Key"] = idem;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(MP + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: ctl.signal });
    const txt = await r.text().catch(() => "");
    let j: any = null; try { j = txt ? JSON.parse(txt) : null; } catch { j = null; }
    return { status: r.status, json: j };
  } catch (e) {
    console.error("[mensalidade] Mercado Pago sem resposta:", (e as Error)?.name);
    return { status: 0, json: null };
  } finally { clearTimeout(t); }
}

// Só o dono e o administrador cuidam da assinatura.
async function quem(req: Request): Promise<{ tenantId: string; email: string } | null> {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data?.user) return null;
  const uid = data.user.id;
  const { data: owner } = await admin.from("tenant_owners").select("tenant_id").eq("user_id", uid).maybeSingle();
  if (owner) return { tenantId: owner.tenant_id as string, email: String(data.user.email || "") };
  const { data: staff } = await admin.from("tenant_staff").select("tenant_id, role, active").eq("auth_user_id", uid).maybeSingle();
  if (!staff || !staff.active || staff.role !== "admin") return null;
  return { tenantId: staff.tenant_id as string, email: "" };
}
async function emailDoDono(tenantId: string): Promise<string> {
  const { data: o } = await admin.from("tenant_owners").select("user_id").eq("tenant_id", tenantId).maybeSingle();
  if (!o) return "";
  const { data } = await admin.auth.admin.getUserById(o.user_id as string);
  return String(data?.user?.email || "");
}
async function assinatura(tenantId: string) {
  // 11/12 (dono, revisão do #627): erro de leitura não vira "não tem cartão" (cancelar diria que tirou o cartão).
  const { data, error } = await admin.from("assinaturas").select("*").eq("tenant_id", tenantId).maybeSingle();
  if (error) throw new Error("assinatura: " + error.message);
  return data;
}
// 11/12 (dono): "diferenca" (subiu de plano) também é paga por Pix; o cartão só paga a mensal.
// A diferença vem primeiro ("diferenca" < "mensal"): o Pix do Resumo é o da diferença que acabou de ser pedida.
async function aberta(tenantId: string, soMensal = false) {
  let q = admin.from("mensalidades").select("*").eq("tenant_id", tenantId).eq("situacao", "pendente");
  if (soMensal) q = q.eq("tipo", "mensal");
  const { data } = await q.order("tipo", { ascending: true }).order("vence_em", { ascending: true }).order("id", { ascending: true }).limit(1).maybeSingle();
  return data;
}
async function valorEm(tenantId: string, vence: string | null): Promise<number> {
  if (!vence) return await valor(tenantId);
  const { data } = await admin.rpc("assinatura_valor_em", { p_tenant: tenantId, p_vence: vence });
  return Number(data || 0);
}
async function valor(tenantId: string): Promise<number> {
  const { data } = await admin.rpc("assinatura_valor", { p_tenant: tenantId });
  return Number(data || 0);
}
// 08/12 teste grátis: depois de escolher o plano (assinatura_escolher_plano), teste e teste_vencido também pagam.
// 11/12 (dono): cancelada também paga (escolheu o plano de novo para voltar).
const cobravel = (a: any) => a && ["balcao", "padrao", "salao", "clube"].includes(a.plano) && ["ativa", "atrasada", "suspensa", "teste", "teste_vencido", "cancelada"].includes(a.situacao);

async function minha(tenantId: string) {
  const a = await assinatura(tenantId);
  if (!a) return { cobranca: false };
  const m = await aberta(tenantId);
  return {
    cobranca: cobravel(a), plano: a.plano, nomePlano: NOME_PLANO[a.plano] || a.plano, situacao: a.situacao,
    venceEm: a.vence_em, testeAte: a.teste_ate || null, valorCentavos: await valor(tenantId), forma: a.forma, cartaoAtivo: !!a.mp_assinatura_id && a.forma === "cartao",
    toleranciaDias: a.tolerancia_dias, adicionais: a.adicionais || [], pagamentoLigado: !!TOKEN,
    planoProximo: a.plano_proximo || null, adicionaisProximos: a.adicionais_proximos || null, trocaEm: a.troca_em || null,
    valorProximoCentavos: a.troca_em ? await valorEm(tenantId, a.troca_em) : null,
    cancelarEm: a.cancelar_em || null, valorCombinado: a.valor_centavos != null, dadosNota: a.dados_nota || {},
    aberta: m ? { id: m.id, tipo: m.tipo, descricao: m.descricao, venceEm: m.vence_em, valorCentavos: m.valor_centavos, pixCopia: m.pix_copia, pixQr: m.pix_qr, pixExpiraEm: m.pix_expira_em } : null,
  };
}

// Abre a mensalidade do vencimento atual se ainda não existe (o cliente pode pagar antes da rotina abrir).
// 11/12 (dono): a chave única vale só para a mensal (índice parcial), então a criação é no banco (mensalidade_garantir),
// que também acerta o valor da mensalidade aberta sem Pix válido (revisão do #627: Pix vencido não segura preço velho).
async function garantirAberta(tenantId: string, soMensal = false) {
  const { error } = await admin.rpc("mensalidade_garantir", { p_tenant: tenantId });
  if (error) console.error("[mensalidade] garantir:", error.message);
  return await aberta(tenantId, soMensal);
}

async function pix(q: { tenantId: string; email: string }) {
  if (!TOKEN) return json({ error: "O pagamento online ainda não foi ligado. Fale com o Commandah." }, 503);
  const m = await garantirAberta(q.tenantId);
  if (!m) return json({ error: "Não há mensalidade para pagar agora." }, 400);
  if (m.pix_copia && m.pix_expira_em && new Date(m.pix_expira_em).getTime() > Date.now() + 10 * 60000) {
    return json({ id: m.id, pixCopia: m.pix_copia, pixQr: m.pix_qr, pixExpiraEm: m.pix_expira_em, valorCentavos: m.valor_centavos });
  }
  const email = q.email || (await emailDoDono(q.tenantId));
  if (!email) return json({ error: "Não achei o e-mail do dono do estabelecimento." }, 400);
  const expira = new Date(Date.now() + 24 * 3600000);
  const r = await mp("POST", "/v1/payments", {
    transaction_amount: m.valor_centavos / 100, payment_method_id: "pix",
    description: m.tipo === "diferenca" ? `Commandah — ${m.descricao || "diferença de plano"}` : `Commandah — mensalidade com vencimento em ${String(m.vence_em).slice(0, 10).split("-").reverse().join("/")}`,
    external_reference: `mensalidade:${m.id}`, payer: { email },
    notification_url: SEGREDO ? `${SUPABASE_URL}/functions/v1/mensalidade/aviso?k=${encodeURIComponent(SEGREDO)}` : undefined,
    date_of_expiration: new Date(expira.getTime() - 3 * 3600000).toISOString().replace("Z", "-03:00"),
  }, `mensalidade-${m.id}-${Math.floor(Date.now() / 3600000)}`);
  const td = r.json?.point_of_interaction?.transaction_data;
  if (r.status < 200 || r.status >= 300 || !td?.qr_code) {
    console.error("[mensalidade] pix:", r.status, String(r.json?.message || "").slice(0, 140));
    return json({ error: "O Mercado Pago não gerou o Pix agora. Tente de novo em alguns minutos." }, 502);
  }
  await admin.from("mensalidades").update({ pix_copia: td.qr_code, pix_qr: td.qr_code_base64 || null, pix_expira_em: expira.toISOString(), mp_pagamento_id: String(r.json.id) }).eq("id", m.id);
  return json({ id: m.id, pixCopia: td.qr_code, pixQr: td.qr_code_base64 || null, pixExpiraEm: expira.toISOString(), valorCentavos: m.valor_centavos });
}

async function cartao(q: { tenantId: string; email: string }) {
  if (!TOKEN) return json({ error: "O pagamento online ainda não foi ligado. Fale com o Commandah." }, 503);
  const a = await assinatura(q.tenantId);
  if (!cobravel(a)) return json({ error: "Este estabelecimento não tem mensalidade." }, 400);
  if (a.cancelar_em) return json({ error: "A assinatura está com cancelamento marcado." }, 400);
  if (a.mp_assinatura_id && a.forma === "cartao") return json({ error: "O cartão já está ligado. Para trocar, tire o cartão antes." }, 400);
  const v = await valorEm(q.tenantId, a.vence_em);
  const email = q.email || (await emailDoDono(q.tenantId));
  if (!email || !(v > 0)) return json({ error: "Não achei o e-mail do dono ou o valor do plano." }, 400);
  const r = await mp("POST", "/preapproval", {
    reason: `Commandah — plano ${NOME_PLANO[a.plano] || a.plano}`, external_reference: `tenant:${q.tenantId}`, payer_email: email,
    back_url: SITE, status: "pending",
    auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: v / 100, currency_id: "BRL" },
  });
  if (r.status < 200 || r.status >= 300 || !r.json?.init_point) {
    console.error("[mensalidade] cartao:", r.status, String(r.json?.message || "").slice(0, 140));
    return json({ error: "O Mercado Pago não abriu a assinatura agora. Tente de novo em alguns minutos." }, 502);
  }
  // Revisão do #627: o cancelamento pode ter sido marcado enquanto o Mercado Pago respondia. Só grava se ainda vale;
  // senão desfaz a assinatura recém-criada no Mercado Pago.
  const { data: gravou, error: eg } = await admin.from("assinaturas").update({ mp_assinatura_id: String(r.json.id), atualizado_em: new Date().toISOString() })
    .eq("tenant_id", q.tenantId).is("cancelar_em", null).neq("situacao", "cancelada").select("tenant_id");
  if (eg || !gravou?.length) {
    await mp("PUT", `/preapproval/${encodeURIComponent(String(r.json.id))}`, { status: "cancelled" });
    return json({ error: "A assinatura mudou enquanto o cartão era aberto. Abra a Minha Assinatura de novo." }, 409);
  }
  return json({ link: r.json.init_point });
}

// Pagamento aprovado (consultado na API): paga a mensalidade dele. Pix traz "mensalidade:<id>"; cartão traz o
// preapproval_id (ou "tenant:<id>") e paga a mensalidade aberta mais antiga daquele estabelecimento.
async function conferirPagamento(id: string): Promise<boolean> {
  if (!/^\d{1,30}$/.test(id)) return false;
  const r = await mp("GET", `/v1/payments/${id}`);
  const p = r.json;
  if (r.status !== 200 || !p || p.status !== "approved") return false;
  // Revisão do #627: a rotina reconfere os últimos pagamentos do cartão todo dia; o que já pagou uma mensalidade para aqui.
  const { data: usado } = await admin.from("mensalidades").select("id").eq("mp_pagamento_id", String(p.id)).eq("situacao", "paga").limit(1).maybeSingle();
  if (usado) return false;
  const ref = String(p.external_reference || "");
  let mensalidadeId: number | null = null, forma = p.payment_method_id === "pix" ? "pix" : "cartao";
  const mm = /^mensalidade:(\d+)$/.exec(ref);
  if (mm) {
    const { data: m } = await admin.from("mensalidades").select("id, valor_centavos").eq("id", Number(mm[1])).maybeSingle();
    if (!m || Math.round(Number(p.transaction_amount) * 100) < m.valor_centavos) return false;
    mensalidadeId = m.id;
  } else {
    const assinaturaId = String(p.metadata?.preapproval_id || p.point_of_interaction?.transaction_data?.subscription_id || "");
    const mt = /^tenant:(.+)$/.exec(ref);
    let tenantId = mt ? mt[1] : "";
    if (!tenantId && assinaturaId) {
      const { data: a } = await admin.from("assinaturas").select("tenant_id").eq("mp_assinatura_id", assinaturaId).maybeSingle();
      tenantId = a?.tenant_id || "";
    }
    if (!tenantId) return false;
    const m = await garantirAberta(tenantId, true);
    if (!m || Math.round(Number(p.transaction_amount) * 100) < m.valor_centavos) return false;
    mensalidadeId = m.id; forma = "cartao";
  }
  const { data, error } = await admin.rpc("mensalidade_paga", { p_id: mensalidadeId, p_mp_id: String(p.id), p_forma: forma });
  if (error) { console.error("[mensalidade] mensalidade_paga:", error.message); return false; }
  return data === true;
}

// Assinatura do cartão autorizada: a forma passa a ser cartão.
async function conferirAssinatura(id: string) {
  if (!/^[0-9a-zA-Z]{6,64}$/.test(id)) return;
  const r = await mp("GET", `/preapproval/${id}`);
  const s = r.json;
  if (r.status !== 200 || !s) return;
  const mt = /^tenant:(.+)$/.exec(String(s.external_reference || ""));
  if (!mt) return;
  const forma = s.status === "authorized" ? "cartao" : "pix";
  // Revisão do #627: aviso atrasado do cartão antigo (já trocado ou tirado) não volta a ser o cartão do estabelecimento.
  await admin.from("assinaturas").update({ forma, atualizado_em: new Date().toISOString() }).eq("tenant_id", mt[1]).eq("mp_assinatura_id", String(s.id));
}

// Cancela a cobrança recorrente no Mercado Pago e volta para Pix. Só limpa no banco se o MP confirmou (ou já não existe).
async function tirarCartao(tenantId: string): Promise<boolean> {
  const a = await assinatura(tenantId);
  if (!a?.mp_assinatura_id) { if (a && a.forma !== "pix") await admin.from("assinaturas").update({ forma: "pix" }).eq("tenant_id", tenantId); return true; }
  const id = String(a.mp_assinatura_id);
  const r = await mp("PUT", `/preapproval/${encodeURIComponent(id)}`, { status: "cancelled" });
  if (!(r.status >= 200 && r.status < 300) && r.status !== 404) {
    console.error("[mensalidade] tirar cartão:", r.status, String(r.json?.message || "").slice(0, 140));
    return false;
  }
  await admin.from("assinaturas").update({ forma: "pix", mp_assinatura_id: null, atualizado_em: new Date().toISOString() }).eq("tenant_id", tenantId).eq("mp_assinatura_id", id);
  return true;
}
// Valor da cobrança do cartão = valor do próximo vencimento (já com a troca de plano agendada, se houver).
async function cartaoValor(tenantId: string): Promise<boolean> {
  const a = await assinatura(tenantId);
  if (!a?.mp_assinatura_id || a.forma !== "cartao") return true;
  const v = await valorEm(tenantId, a.vence_em);
  if (!(v > 0)) return false;
  const id = encodeURIComponent(String(a.mp_assinatura_id));
  const g = await mp("GET", `/preapproval/${id}`);
  if (g.status === 200 && Math.round(Number(g.json?.auto_recurring?.transaction_amount || 0) * 100) === v) return true;
  const r = await mp("PUT", `/preapproval/${id}`, { auto_recurring: { transaction_amount: v / 100, currency_id: "BRL" } });
  if (!(r.status >= 200 && r.status < 300)) { console.error("[mensalidade] valor do cartão:", r.status, String(r.json?.message || "").slice(0, 140)); return false; }
  return true;
}

async function rotina() {
  const { data, error } = await admin.rpc("mensalidades_rotina");
  if (error) { console.error("[mensalidade] rotina:", error.message); return json({ error: "rotina" }, 500); }
  // Pix pendente de ontem que o aviso não trouxe: confere de novo (aviso perdido não deixa ninguém suspenso à toa).
  let conferidas = 0;
  const { data: pend } = await admin.from("mensalidades").select("mp_pagamento_id").eq("situacao", "pendente").not("mp_pagamento_id", "is", null).limit(50);
  for (const p of pend || []) if (await conferirPagamento(String(p.mp_pagamento_id))) conferidas++;
  // Cartão sem depender do aviso (o dono não precisa configurar webhook no painel): confere a assinatura e as
  // cobranças mensais dela.
  const { data: cartoes } = await admin.from("assinaturas").select("tenant_id, mp_assinatura_id, situacao, cancelar_em").not("mp_assinatura_id", "is", null).limit(200);
  let cartoesTirados = 0;
  for (const c of cartoes || []) {
    const id = String(c.mp_assinatura_id);
    try {
      // 11/12 (dono): cancelada ou com cancelamento marcado não pode ser cobrada de novo no cartão.
      if (c.situacao === "cancelada" || c.cancelar_em) { if (await tirarCartao(c.tenant_id)) cartoesTirados++; continue; }
      await cartaoValor(c.tenant_id);
      await conferirAssinatura(id);
      const r = await mp("GET", `/authorized_payments/search?preapproval_id=${encodeURIComponent(id)}`);
      for (const ap of (r.json?.results || []).slice(-3)) if (ap?.payment?.id && (await conferirPagamento(String(ap.payment.id)))) conferidas++;
    } catch (e) { console.error("[mensalidade] rotina cartão:", (e as Error)?.message); }
  }
  return json({ ok: true, ...data, conferidas, cartoesTirados });
}

Deno.serve(comCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const url = new URL(req.url);
  try {
    if (url.pathname.endsWith("/aviso")) {
      if (!SEGREDO || !iguais(url.searchParams.get("k") || "", SEGREDO)) return json({ error: "Não autorizado" }, 401);
      let b: any = {}; try { b = await req.json(); } catch { b = {}; }
      const tipo = String(b.type || b.topic || url.searchParams.get("type") || url.searchParams.get("topic") || "");
      const id = String(b.data?.id || url.searchParams.get("data.id") || url.searchParams.get("id") || "");
      if (tipo === "payment" || tipo === "subscription_authorized_payment") {
        if (tipo === "subscription_authorized_payment") {
          const r = await mp("GET", `/authorized_payments/${encodeURIComponent(id)}`);
          const pid = r.json?.payment?.id;
          if (pid) await conferirPagamento(String(pid));
        } else await conferirPagamento(id);
      } else if (tipo === "subscription_preapproval" || tipo === "preapproval") await conferirAssinatura(id);
      return json({ ok: true });
    }
    let body: any; try { body = await req.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
    const acao = String(body?.acao || "");
    if (acao === "rotina") {
      if (!SEGREDO || !iguais(req.headers.get("x-segredo") || "", SEGREDO)) return json({ error: "Não autorizado" }, 401);
      return await rotina();
    }
    const q = await quem(req);
    if (!q) return json({ error: "Só o dono ou o administrador vê a assinatura." }, 403);
    if (acao === "minha") return json(await minha(q.tenantId));
    if (acao === "pix") return await pix(q);
    if (acao === "cartao") return await cartao(q);
    if (acao === "tirar_cartao") return (await tirarCartao(q.tenantId)) ? json({ ok: true }) : json({ error: "O Mercado Pago não confirmou agora. Tente de novo em alguns minutos." }, 502);
    if (acao === "cartao_valor") return (await cartaoValor(q.tenantId)) ? json({ ok: true }) : json({ error: "Não foi possível ajustar o valor no cartão agora." }, 502);
    return json({ error: "Ação desconhecida" }, 400);
  } catch (e) {
    console.error("[mensalidade] inesperado:", (e as Error)?.message);
    return json({ error: "Erro inesperado. Tente de novo." }, 500);
  }
}));
