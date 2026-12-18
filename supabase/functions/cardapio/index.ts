// Edge Function "cardapio" — cardápio digital público (sem login).
// Etapa 1 (26/11/2026): olhar. Etapa 2 (26/11/2026): o sócio pede e marca na cota.
// Desenho: docs/superpowers/specs/2026-11-26-cardapio-etapa1-design.md e ...-etapa2-design.md.
// Deploy: npx supabase functions deploy cardapio --project-ref ezfoymdesmarpunmixbs --use-api --no-verify-jwt --yes
// Segredo: CARDAPIO_SEGREDO (assina a sessão do celular e o hash do código).
//
// O estabelecimento é achado pelo código público settings.cardapio.codigo (ligado = true); o identificador
// interno nunca aparece. Lê e grava com a chave de serviço e devolve só o que é público.
//   GET  ?c=<codigo>&m=<id do local>            -> cardápio { ok:true, nome, mesa, logo, cozinha, categorias, produtos }
//   GET  ?c=<codigo>&foto=<id|logo>             -> a imagem (binária, cache de 1 dia) ou 404
//   GET  ?c=<codigo>&pedido=<id>&t=<sessao>     -> { ok, status, motivo, comanda }
//   POST { c, acao:"codigo", cota }             -> manda o código de 6 números ao WhatsApp do titular (SEG-0412)
//   POST { c, acao:"confirmar", cota, codigo }  -> { ok, sessao, nome, dependentes:[{id,nome}] }
//   POST { c, acao:"pedir", sessao, m, balcao, quem, itens:[{produtoId,tamanhoId,qtd}], obs } -> { ok, pedido }
// O pedido vai para cardapio_pedidos (status 'novo'); o computador "Caixa do app" processa (operacao/cardapio-pedidos.js).
import { createClient } from "npm:@supabase/supabase-js@2.117.0";
import { comCors } from "../_shared/cors.ts";
import { imagemDeDataUrl, montarCardapio } from "./montar.ts";
import { assinarSessao, ate4h, bloqueadoPorFiado, conferirItens, DIGITOS_CODIGO, hashCodigo, jidDoTelefone, lerSessao, novoCodigo } from "./pedido.ts";
import { comandasEmAberto } from "./aberto.ts";
// t-wameta (tarefa 6): motor Meta manda o código por modelo (codigo_acesso). Reaproveita o envio da função whatsapp (janela,
// trava do mês, custo) em vez de repetir a Graph API aqui.
import { enviarModelo } from "../whatsapp/meta.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const SEGREDO = Deno.env.get("CARDAPIO_SEGREDO") || "";
const EVOLUTION_URL = (Deno.env.get("EVOLUTION_URL") || "").replace(/\/+$/, "");
const EVOLUTION_API_KEY = Deno.env.get("EVOLUTION_API_KEY") || "";
const CODIGO = /^[a-z0-9]{6,32}$/;
type Obj = Record<string, unknown>;

function json(body: unknown, status = 200, cache = "no-store") {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": cache } });
}
const indisponivel = () => json({ ok: false, motivo: "indisponivel" });
const erro = (texto: string, status = 200) => json({ ok: false, erro: texto }, status);

async function tenantDoCodigo(codigo: string): Promise<{ tenant: string; settings: Obj } | null> {
  const { data, error } = await admin.from("app_data").select("tenant_id, value")
    .eq("key", "cantina2:settings").eq("value->cardapio->>codigo", codigo).limit(2);
  if (error) throw error;
  if (!data || data.length !== 1) return null; // código repetido em dois estabelecimentos: não arrisca
  const settings = (data[0].value || {}) as Obj;
  const c = (settings.cardapio || {}) as Obj;
  if (c.ligado !== true || c.codigo !== codigo) return null;
  return { tenant: String(data[0].tenant_id), settings };
}

async function ler(tenant: string, chaves: string[]): Promise<Obj> {
  const { data, error } = await admin.from("app_data").select("key, value").eq("tenant_id", tenant).in("key", chaves.map((k) => "cantina2:" + k));
  if (error) throw error;
  const out: Obj = {};
  for (const r of data || []) out[String(r.key).replace(/^cantina2:/, "")] = r.value;
  return out;
}
async function cardapioDe(t: { tenant: string; settings: Obj }, mesa: string) {
  const d = await ler(t.tenant, ["products", "categorias", "complementos", "locais"]);
  return { cardapio: montarCardapio(t.settings, d.products, d.categorias, d.complementos, d.locais, mesa, new Date()), locais: d.locais };
}

async function socioDaCota(tenant: string, cota: unknown): Promise<Obj | null> {
  const c = String(cota || "").trim();
  if (!/^[A-Za-z0-9._-]{1,20}$/.test(c)) return null;
  const { data, error } = await admin.from("members").select("id, name, phone, kind, debt, debt_release, active, archived")
    .eq("tenant_id", tenant).eq("code", c).limit(2);
  if (error) throw error;
  if (!data || data.length !== 1) return null;
  const m = data[0] as Obj;
  return m.active === false || m.archived ? null : m;
}
async function motivoDoSocio(tenant: string, m: Obj): Promise<string> {
  if (m.kind === "colaborador") return "Colaborador faz o pedido com o garçom.";
  const { data } = await admin.from("member_debt_entries").select("type, at, reversed").eq("member_id", m.id).eq("type", "debt");
  if (bloqueadoPorFiado(m, (data || []) as Obj[])) return "Esta cota tem conta em aberto. Fale com o caixa para liberar.";
  return "";
}
async function motorMeta(tenant: string): Promise<boolean> {
  const { data, error } = await admin.from("whatsapp_instancias").select("motor").eq("tenant_id", tenant).maybeSingle();
  if (error) {
    // t-wameta (revisão final I8): banco ainda sem a coluna motor (função publicada antes da migration) = Evolution.
    if (String((error as { code?: string }).code || "") === "42703") return false;
    throw error;
  }
  return !!data && data.motor === "meta";
}
async function destinoWhatsapp(tenant: string, m: Obj): Promise<string | null> {
  const { data } = await admin.from("whatsapp_conversas").select("jid, ultima_em").eq("tenant_id", tenant).eq("member_id", m.id).order("ultima_em", { ascending: false, nullsFirst: false }).limit(1);
  if (data && data[0] && typeof data[0].jid === "string") return data[0].jid as string;
  const jid = jidDoTelefone(m.phone);
  // Meta: o número vai como está (a Evolution é que confere o jid registrado).
  return jid ? (await motorMeta(tenant) ? jid : await jidRegistrado(tenant, jid)) : null;
}
// 03/12/2026: o WhatsApp registra muitos celulares do Brasil SEM o 9; o jid montado do cadastro (com o 9) não
// recebia o código. Pergunta à Evolution o jid registrado (mesma regra da função whatsapp). null = sem WhatsApp;
// resposta estranha = tenta o jid como veio; Evolution fora do ar LANÇA (quem chama não espera o envio também).
async function jidRegistrado(tenant: string, jid: string): Promise<string | null> {
  const m = /^(55\d{11})@s\.whatsapp\.net$/.exec(jid);
  if (!m || !EVOLUTION_URL || !EVOLUTION_API_KEY) return jid;
  const r = await fetch(EVOLUTION_URL + "/chat/whatsappNumbers/" + encodeURIComponent(tenant), {
    method: "POST", headers: { "Content-Type": "application/json", apikey: EVOLUTION_API_KEY },
    body: JSON.stringify({ numbers: [m[1]] }), signal: AbortSignal.timeout(8000),
  });
  const b = r.ok ? await r.json().catch(() => null) : null;
  const x = Array.isArray(b) ? b[0] as Obj : null;
  if (x && x.exists === true && typeof x.jid === "string" && /^\d{10,15}@s\.whatsapp\.net$/.test(x.jid)) return x.jid;
  if (x && x.exists === false) return null;
  return jid;
}
async function mandarWhatsapp(tenant: string, jid: string, texto: string): Promise<boolean> {
  if (!EVOLUTION_URL || !EVOLUTION_API_KEY) return false;
  try {
    const r = await fetch(EVOLUTION_URL + "/message/sendText/" + encodeURIComponent(tenant), {
      method: "POST", headers: { "Content-Type": "application/json", apikey: EVOLUTION_API_KEY },
      body: JSON.stringify({ number: jid, text: texto }), signal: AbortSignal.timeout(8000),
    });
    return r.ok;
  } catch { return false; }
}
// SEG-0412-2 (04/12/2026): limites por IP e por estabelecimento (antes só 3 códigos a cada 15 min por cota: um
// script percorria as cotas, mandava WhatsApp em massa pelo número do clube e descobria quais cotas existem).
// O Wi-Fi do clube põe muitos sócios num IP só: o limite por IP é folgado (30 por hora). O IP entra resumido (HMAC com o segredo), nunca em claro. Erro no limite fecha (recusa).
async function ipResumido(req: Request): Promise<string> {
  // Mesma regra da cobranca: o IP que a borda põe vem antes; do x-forwarded-for vale o último.
  const xff = (req.headers.get("x-forwarded-for") || "").split(",").map((x) => x.trim()).filter(Boolean);
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || xff[xff.length - 1] || "?";
  return (await hashCodigo(SEGREDO, "ip", ip)).slice(0, 32);
}
async function cabe(chave: string, janelaSeg: number, max: number): Promise<boolean> {
  const { data, error } = await admin.rpc("cardapio_limite_contar", { p_chave: chave, p_janela: janelaSeg, p_max: max });
  if (error) { console.error("[cardapio] limite:", error.message); return false; }
  return data === true;
}
const MUITOS_PEDIDOS = "Muitos pedidos de código. Espere alguns minutos ou chame o garçom.";
// SEG-0412-2: a mesma resposta para cota que não existe, colaborador e cota sem WhatsApp (não revela quem é sócio).
const SEM_CODIGO = "Não conseguimos mandar o código para esta cota. Confira o número ou chame o garçom.";

async function acaoCodigo(t: { tenant: string; settings: Obj }, body: Obj, ip: string) {
  if (!await cabe(`codigo:ip:${ip}`, 3600, 30)) return erro(MUITOS_PEDIDOS);
  if (!await cabe(`codigo:t:${t.tenant}`, 3600, 120)) return erro(MUITOS_PEDIDOS);
  // t-wameta (revisão final I5): no motor Meta cada código é um modelo authentication, pago mesmo com a janela aberta. A rota é
  // pública: teto de 20 códigos por hora por estabelecimento (120/h gastaria o limite do mês em poucos dias).
  let meta: boolean;
  try { meta = await motorMeta(t.tenant); } catch { return erro("Não conseguimos mandar o código agora. Chame o garçom."); }
  if (meta && !await cabe(`codigo:meta:t:${t.tenant}`, 3600, 20)) return erro(MUITOS_PEDIDOS);
  const m = await socioDaCota(t.tenant, body.cota);
  if (!m) return erro(SEM_CODIGO);
  // 03/12 (passo a passo): sócio devendo também recebe o código, para ver o que deve (tela "acertar a conta");
  // continua sem poder pedir (acaoPedir confere de novo). Colaborador pede com o garçom.
  if (m.kind === "colaborador") return erro(SEM_CODIGO);
  const desde = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data: recentes } = await admin.from("cardapio_codigos").select("id").eq("member_id", m.id).gte("criado_em", desde).limit(3);
  if ((recentes || []).length >= 3) return erro(MUITOS_PEDIDOS);
  let jid: string | null;
  try { jid = await destinoWhatsapp(t.tenant, m); } catch { return erro("Não conseguimos mandar o código agora. Chame o garçom."); }
  if (!jid) return erro(SEM_CODIGO);
  const codigo = novoCodigo();
  const clube = String(t.settings.clubName || "o clube");
  let enviado: boolean;
  try {
    enviado = meta
      ? (await enviarModelo(t.tenant, "Cardápio", jid, "codigo_acesso", { codigo })).ok
      : await mandarWhatsapp(t.tenant, jid, `${codigo} é o seu código para pedir pelo cardápio de ${clube}. Se não foi você, ignore esta mensagem.`);
  } catch (e) { console.error("[cardapio] código:", (e as Error).name); enviado = false; }
  if (!enviado) return erro("Não conseguimos mandar o código agora. Chame o garçom.");
  await admin.from("cardapio_codigos").insert({ tenant_id: t.tenant, member_id: m.id, codigo_hash: await hashCodigo(SEGREDO, String(m.id), codigo), expira_em: new Date(Date.now() + 10 * 60_000).toISOString() });
  // SEG-0412-2: não devolve mais os 4 finais do celular (o celular mostra só "o WhatsApp da cota").
  return json({ ok: true });
}

async function acaoConfirmar(t: { tenant: string; settings: Obj }, body: Obj, ip: string) {
  if (!await cabe(`confirmar:ip:${ip}`, 900, 60)) return erro("Muitas tentativas. Espere alguns minutos ou chame o garçom.");
  const m = await socioDaCota(t.tenant, body.cota);
  const codigo = String(body.codigo || "").trim();
  if (!m || codigo.length !== DIGITOS_CODIGO || !/^\d+$/.test(codigo)) return erro("Código incorreto ou vencido. Confira ou peça outro.");
  // SEG-0412-1: conta a tentativa e confere numa operação só no banco (antes, pedidos em paralelo furavam o limite de 5).
  const { data: ok, error: eConf } = await admin.rpc("cardapio_codigo_conferir", { p_member: String(m.id), p_hash: await hashCodigo(SEGREDO, String(m.id), codigo) });
  if (eConf) throw eConf;
  if (ok !== true) return erro("Código incorreto ou vencido. Confira ou peça outro.");
  const { data: deps } = await admin.from("member_dependents").select("id, name, can_order").eq("member_id", m.id);
  const sessao = await assinarSessao(SEGREDO, { t: t.tenant, m: String(m.id), exp: ate4h(new Date()) });
  const bloqueado = !!(await motivoDoSocio(t.tenant, m));
  return json({ ok: true, sessao, bloqueado, nome: String(m.name || "").trim().split(/\s+/)[0] || "",
    dependentes: (deps || []).filter((d) => d.can_order !== false).map((d) => ({ id: d.id, nome: d.name })) });
}

// 03/12 (passo a passo): comandas em aberto do sócio, só com a sessão do código do WhatsApp (mostra consumo).
async function acaoEmAberto(t: { tenant: string }, body: Obj) {
  const s = await lerSessao(SEGREDO, body.sessao, new Date());
  if (!s || s.t !== t.tenant) return json({ ok: false, erro: "Confirme a cota de novo.", sessao: "vencida" });
  const { data: mm } = await admin.from("members").select("id, name, code, kind, debt, debt_release").eq("id", s.m).eq("tenant_id", t.tenant).limit(1);
  const m = mm && mm[0] as Obj | undefined;
  if (!m) return json({ ok: false, erro: "Confirme a cota de novo.", sessao: "vencida" });
  // Revisão final 03/12: o celular segura na tela 5 pela mesma regra do pedir (liberação do caixa conta), não pelo total.
  const bloqueado = !!(await motivoDoSocio(t.tenant, m));
  const { data: lanc, error } = await admin.from("member_debt_entries").select("type, value, reason, sale_id, at, reversed")
    .eq("tenant_id", t.tenant).eq("member_id", m.id);
  if (error) throw error;
  const ids = [...new Set((lanc || []).map((e) => e.sale_id).filter(Boolean).map(String))];
  let vendas: Obj[] = [];
  if (ids.length) {
    const { data: vv, error: ev } = await admin.from("sales").select("data").eq("tenant_id", t.tenant).in("id", ids);
    if (ev) throw ev;
    vendas = (vv || []).map((v) => v.data as Obj).filter(Boolean);
  }
  const r = comandasEmAberto((lanc || []) as Obj[], vendas);
  return json({ ok: true, nome: String(m.name || "").trim().split(/\s+/)[0] || "", cota: String(m.code || ""), bloqueado, total: r.total, comandas: r.comandas });
}

async function acaoPedir(t: { tenant: string; settings: Obj }, body: Obj) {
  const s = await lerSessao(SEGREDO, body.sessao, new Date());
  if (!s || s.t !== t.tenant) return json({ ok: false, erro: "Confirme a cota de novo.", sessao: "vencida" });
  const { data: mm } = await admin.from("members").select("id, name, phone, kind, debt, debt_release, active, archived").eq("id", s.m).eq("tenant_id", t.tenant).limit(1);
  const m = mm && mm[0] as Obj | undefined;
  if (!m || m.active === false || m.archived) return json({ ok: false, erro: "Confirme a cota de novo.", sessao: "vencida" });
  const motivo = await motivoDoSocio(t.tenant, m);
  if (motivo) return erro(motivo);
  const desde = new Date(Date.now() - 30_000).toISOString();
  const { data: ultimos } = await admin.from("cardapio_pedidos").select("id").eq("member_id", m.id).gte("criado_em", desde).limit(1);
  if ((ultimos || []).length > 0) return erro("Aguarde alguns segundos antes de mandar outro pedido.");
  // 16/12 (dono): "onde" = local escolhido pelo cliente (obrigatório na página nova): "balcao" ou o id do local.
  // Página antiga em cache (sem "onde") segue como antes: mesa do QR ou balcão.
  const onde = typeof body.onde === "string" ? body.onde.slice(0, 80) : null;
  const mesaId = onde !== null && onde !== "balcao" ? onde : String(body.m || "").slice(0, 80);
  const { cardapio } = await cardapioDe(t, mesaId);
  if (onde === "" || (onde !== null && onde !== "balcao" && !cardapio.mesa)) return erro("Escolha onde você está.");
  const conf = conferirItens(cardapio, body.itens, body.levarJunto === true);
  if ("erro" in conf) return erro(conf.erro);
  let quem = String(m.name || "Sócio"), dependente: string | null = null;
  if (body.quem) {
    const { data: dd } = await admin.from("member_dependents").select("id, name, can_order").eq("member_id", m.id).eq("id", String(body.quem)).limit(1);
    const d = dd && dd[0];
    if (!d || d.can_order === false) return erro("Este dependente não pode pedir na cota.");
    quem = String(d.name); dependente = String(d.id);
  }
  const local = onde === "balcao" || (onde === null && (body.balcao === true || !cardapio.mesa)) ? "Retirar no balcão" : cardapio.mesa;
  const obs = String(body.obs || "").trim().slice(0, 140);
  const { data, error } = await admin.from("cardapio_pedidos").insert({
    tenant_id: t.tenant, member_id: m.id, dependente_id: dependente, quem_nome: quem.slice(0, 120), local,
    itens: conf.itens, total: conf.total, obs: obs || null,
    requer: 3, // 26/11: processador que lança opções; 03/12: copos e levar junto (cardapio-pedidos.js, CARDAPIO_PROCESSADOR_VERSAO)
  }).select("id").single();
  if (error) throw error;
  // Dependente pedindo: o titular fica sabendo pelo WhatsApp (sem travar o pedido se não der para mandar).
  if (dependente) {
    const jid = await destinoWhatsapp(t.tenant, m).catch(() => null); // WhatsApp fora do ar não trava o pedido
    if (jid) await mandarWhatsapp(t.tenant, jid, `${quem} pediu R$ ${conf.total.toFixed(2).replace(".", ",")} na sua cota pelo cardápio (${local}).`);
  }
  return json({ ok: true, pedido: data.id, total: conf.total, local });
}

async function situacaoDoPedido(t: { tenant: string }, pedido: string, token: string | null) {
  const s = await lerSessao(SEGREDO, token, new Date());
  if (!s || s.t !== t.tenant || !/^[0-9a-f-]{36}$/.test(pedido)) return json({ ok: false, erro: "Pedido não encontrado." });
  const { data } = await admin.from("cardapio_pedidos").select("status, motivo, order_number, criado_em, member_id").eq("id", pedido).eq("tenant_id", t.tenant).limit(1);
  const p = data && data[0];
  if (!p || p.member_id !== s.m) return json({ ok: false, erro: "Pedido não encontrado." });
  const idade = (Date.now() - Date.parse(String(p.criado_em))) / 1000;
  // 'novo' com mais de 5 minutos não é mais pego pelo caixa (cardapio_pedido_pegar, 26/11): avisa o cliente.
  const status = p.status === "novo" && idade > 300 ? "expirado" : p.status;
  return json({ ok: true, status, motivo: p.motivo || "", comanda: p.order_number || null, segundos: Math.round(idade) });
}

Deno.serve(comCors(async (req: Request) => {
  const url = new URL(req.url);
  try {
    if (req.method === "POST") {
      if (!SEGREDO) return erro("Pedido pelo celular ainda não está ligado. Chame o garçom.");
      let body: Obj = {};
      try { body = await req.json(); } catch { return erro("Pedido inválido.", 400); }
      const codigo = String(body.c || "").trim().toLowerCase();
      if (!CODIGO.test(codigo)) return indisponivel();
      const t = await tenantDoCodigo(codigo);
      if (!t) return indisponivel();
      // 07/12 teste grátis: estabelecimento com teste vencido só consulta; não recebe pedido pelo celular.
      const { data: podeGravar, error: ePode } = await admin.rpc("tenant_pode_gravar", { p_tenant: t });
      if (ePode) console.error("[cardapio] tenant_pode_gravar:", ePode.message);
      else if (podeGravar === false) return indisponivel();
      if (body.acao === "codigo") return await acaoCodigo(t, body, await ipResumido(req));
      if (body.acao === "confirmar") return await acaoConfirmar(t, body, await ipResumido(req));
      if (body.acao === "pedir") return await acaoPedir(t, body);
      if (body.acao === "em_aberto") return await acaoEmAberto(t, body);
      return erro("Ação desconhecida.", 400);
    }
    if (req.method !== "GET") return json({ ok: false, erro: "Método não aceito." }, 405);
    const codigo = (url.searchParams.get("c") || "").trim().toLowerCase();
    if (!CODIGO.test(codigo)) return indisponivel();
    const t = await tenantDoCodigo(codigo);
    const foto = url.searchParams.get("foto");
    if (foto !== null) {
      if (!t) return new Response("", { status: 404 });
      let img = null;
      if (foto === "logo") img = imagemDeDataUrl(t.settings.brandLogo);
      else if (/^[A-Za-z0-9_-]{1,80}$/.test(foto)) {
        const { products } = await ler(t.tenant, ["products"]);
        const p = (Array.isArray(products) ? products : []).find((x) => x && x.id === foto && x.active !== false && (x.channels || {}).qr !== false);
        img = p ? imagemDeDataUrl(p.image) : null;
      }
      if (!img) return new Response("", { status: 404, headers: { "Cache-Control": "public, max-age=300" } });
      return new Response(img.bytes as BodyInit, { status: 200, headers: {
        "Content-Type": img.mime, "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'",
      } });
    }
    if (!t) return indisponivel();
    const pedido = url.searchParams.get("pedido");
    if (pedido !== null) return await situacaoDoPedido(t, pedido, url.searchParams.get("t"));
    const { cardapio } = await cardapioDe(t, (url.searchParams.get("m") || "").slice(0, 80));
    return json({ ok: true, pedir: !!SEGREDO, ...cardapio }, 200, "public, max-age=60");
  } catch (e) {
    console.error("[cardapio]", e);
    return json({ ok: false, motivo: "erro" }, 503);
  }
}, "GET, POST, OPTIONS"));
