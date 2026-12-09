// WhatsApp na API oficial da Meta (09/12/2026, t-wameta, tarefa 3): webhook de entrada.
// Rota: <função>?meta=<tenant>  (a Meta chama sem JWT e sem Origin; o index.ts roteia antes do caminho da Evolution).
//   GET  -> verificação do webhook: hub.mode=subscribe + hub.verify_token (Vault) -> devolve hub.challenge em texto.
//   POST -> mensagens e situações. O corpo vem assinado: X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(corpo cru, app secret).
//           Assinatura errada = 401 e nada é gravado. O corpo cru é lido uma vez (req.text()) e só depois vira JSON.
// Token, app secret e verify token ficam só no Vault (whatsapp_meta_ler, só service role); nunca vão ao navegador nem ao log.
// Estabelecimento desconhecido ou sem motor Meta = 404.
import { createClient } from "npm:@supabase/supabase-js@2.117.0";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

export type Cred = { waba: string; phone: string; token: string; appSecret: string; verify: string };

// Cache de 60 s por estabelecimento (cada webhook e cada envio consultaria o Vault). Só guarda o que existe: quem acabou
// de ligar a Meta não espera 60 s para a verificação funcionar.
const CACHE_MS = 60_000;
const cache = new Map<string, { cred: Cred; ate: number }>();

export async function credenciais(tenant: string): Promise<Cred | null> {
  const hit = cache.get(tenant);
  if (hit && hit.ate > Date.now()) return hit.cred;
  cache.delete(tenant);
  const { data: inst, error: e1 } = await admin.from("whatsapp_instancias").select("motor").eq("tenant_id", tenant).maybeSingle();
  if (e1) throw e1;
  if (!inst || inst.motor !== "meta") return null;
  const { data, error } = await admin.rpc("whatsapp_meta_ler", { p_tenant: tenant });
  if (error) throw error;
  const l = (Array.isArray(data) ? data[0] : data) as { waba: string; phone: string; token: string; app_secret: string; verify: string } | null;
  if (!l || !l.token || !l.app_secret || !l.verify || !l.phone) return null;
  const cred = { waba: l.waba, phone: l.phone, token: l.token, appSecret: l.app_secret, verify: l.verify };
  cache.set(tenant, { cred, ate: Date.now() + CACHE_MS });
  return cred;
}

// Comparação em tempo constante (o tamanho vaza, o conteúdo não).
function iguais(a: Uint8Array, b: Uint8Array): boolean {
  let dif = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) dif |= (a[i] || 0) ^ (b[i] || 0);
  return dif === 0;
}
const bytes = (s: string) => new TextEncoder().encode(s);

export async function assinaturaOk(corpoCru: string, cabecalho: string | null, appSecret: string): Promise<boolean> {
  if (!cabecalho || !appSecret || !cabecalho.startsWith("sha256=")) return false;
  const chave = await crypto.subtle.importKey("raw", bytes(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", chave, bytes(corpoCru)));
  const esperado = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  return iguais(bytes(esperado), bytes(cabecalho.slice(7).toLowerCase()));
}

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

type Item = Record<string, unknown>;
const obj = (v: unknown): Item => (v && typeof v === "object" ? v as Item : {});
const txt = (v: unknown) => (typeof v === "string" && v ? v : null);
const lista = (v: unknown): Item[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as Item[] : []);

// Tipo, texto, arquivo e mime da mensagem de entrada. Mídia (imagem, documento, áudio) grava o media_id em evo_id: é com ele
// que a tela baixa o arquivo na Graph API. Texto e demais tipos usam o wamid.
function conteudo(m: Item): { tipo: string; texto: string | null; arquivo: string | null; mime: string | null; evoId: string } | null {
  const wamid = String(m.id || "");
  const tipo = String(m.type || "");
  if (tipo === "text") return { tipo: "texto", texto: txt(obj(m.text).body), arquivo: null, mime: null, evoId: wamid };
  if (tipo === "image") { const x = obj(m.image); return { tipo: "imagem", texto: txt(x.caption), arquivo: null, mime: txt(x.mime_type), evoId: txt(x.id) || wamid }; }
  if (tipo === "document") { const x = obj(m.document); return { tipo: "documento", texto: txt(x.caption), arquivo: txt(x.filename), mime: txt(x.mime_type), evoId: txt(x.id) || wamid }; }
  if (tipo === "audio") { const x = obj(m.audio); return { tipo: "audio", texto: null, arquivo: null, mime: txt(x.mime_type), evoId: txt(x.id) || wamid }; }
  if (tipo === "button") return { tipo: "texto", texto: txt(obj(m.button).text), arquivo: null, mime: null, evoId: wamid };
  if (tipo === "interactive") {
    const x = obj(m.interactive), r = obj(x.button_reply).title ? obj(x.button_reply) : obj(x.list_reply);
    return { tipo: "texto", texto: txt(r.title), arquivo: null, mime: null, evoId: wamid };
  }
  if (tipo === "video") { const x = obj(m.video); return { tipo: "outro", texto: txt(x.caption) || "Vídeo", arquivo: null, mime: txt(x.mime_type), evoId: wamid }; }
  if (tipo === "sticker") return { tipo: "outro", texto: "Figurinha", arquivo: null, mime: null, evoId: wamid };
  if (tipo === "location") return { tipo: "outro", texto: "Localização", arquivo: null, mime: null, evoId: wamid };
  if (tipo === "contacts") return { tipo: "outro", texto: "Contato", arquivo: null, mime: null, evoId: wamid };
  if (tipo === "unsupported") return { tipo: "outro", texto: null, arquivo: null, mime: null, evoId: wamid };
  return null; // reaction, system, order...: não é conversa
}

async function registrar(tenant: string, jid: string, telefone: string, nome: string | null, c: NonNullable<ReturnType<typeof conteudo>>, quando: string) {
  const { error } = await admin.rpc("whatsapp_registrar_mensagem", {
    p_tenant: tenant, p_jid: jid, p_telefone: telefone, p_nome: nome, p_evo_id: c.evoId, p_direcao: "entrada",
    p_tipo: c.tipo, p_texto: c.texto, p_arquivo: c.arquivo, p_mime: c.mime, p_enviada_por: null, p_criada_em: quando,
  });
  if (error) throw error;
}

const SITUACAO_META: Record<string, string> = { sent: "enviada", delivered: "entregue", read: "lida", failed: "erro" };

async function processar(tenant: string, cred: Cred, corpo: Item) {
  for (const entry of lista(corpo.entry)) {
    for (const change of lista(entry.changes)) {
      if (change.field !== "messages") continue;
      const v = obj(change.value);
      // Outro número da mesma conta (WABA) não é deste estabelecimento.
      const phoneId = txt(obj(v.metadata).phone_number_id);
      if (phoneId && phoneId !== cred.phone) continue;
      const nomes = new Map<string, string>();
      for (const c of lista(v.contacts)) { const n = txt(obj(c.profile).name), id = txt(c.wa_id); if (n && id) nomes.set(id, n); }
      for (const m of lista(v.messages)) {
        const de = String(m.from || "").replace(/\D/g, "");
        const c = conteudo(m);
        if (!de || !c || !c.evoId) continue;
        const ts = Number(m.timestamp);
        const quando = new Date(Number.isFinite(ts) && ts > 0 ? ts * 1000 : Date.now()).toISOString();
        await registrar(tenant, `${de}@s.whatsapp.net`, de, nomes.get(String(m.from)) || null, c, quando);
      }
      for (const s of lista(v.statuses)) {
        const wamid = txt(s.id), sit = SITUACAO_META[String(s.status || "")];
        if (!wamid || !sit) continue;
        const { error } = await admin.rpc("whatsapp_atualizar_situacao", { p_tenant: tenant, p_evo_id: wamid, p_situacao: sit });
        if (error) throw error;
      }
    }
  }
}

export async function webhookMeta(tenant: string, req: Request): Promise<Response> {
  const cred = tenant ? await credenciais(tenant) : null;
  if (!cred) return resposta({ ok: false }, 404);
  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    const token = q.get("hub.verify_token") || "";
    if (q.get("hub.mode") !== "subscribe" || !token || !iguais(bytes(token), bytes(cred.verify))) return resposta({ ok: false }, 403);
    return new Response(q.get("hub.challenge") || "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  if (req.method !== "POST") return resposta({ ok: false, erro: "método" }, 405);
  const cru = await req.text();
  if (!(await assinaturaOk(cru, req.headers.get("x-hub-signature-256"), cred.appSecret))) return resposta({ ok: false }, 401);
  let corpo: Item;
  try { corpo = obj(JSON.parse(cru)); } catch { return resposta({ ok: false, erro: "corpo inválido" }, 400); }
  await processar(tenant, cred, corpo);
  return resposta({ ok: true });
}
