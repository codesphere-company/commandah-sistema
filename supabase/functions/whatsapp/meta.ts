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

// t-waconectar: quem acabou de conectar pelo Facebook ou trocou o token precisa que a próxima chamada leia o Vault de novo.
export function limparCache(tenant: string) { cache.delete(tenant); cacheModelos.delete(tenant); }

export async function credenciais(tenant: string): Promise<Cred | null> {
  const hit = cache.get(tenant);
  if (hit && hit.ate > Date.now()) return hit.cred;
  cache.delete(tenant);
  const { data: inst, error: e1 } = await admin.from("whatsapp_instancias").select("motor, meta_app").eq("tenant_id", tenant).maybeSingle();
  if (e1) throw e1;
  if (!inst || inst.motor !== "meta") return null;
  const { data, error } = await admin.rpc("whatsapp_meta_ler", { p_tenant: tenant });
  if (error) throw error;
  const l = (Array.isArray(data) ? data[0] : data) as { waba: string; phone: string; token: string; app_secret: string; verify: string } | null;
  if (!l || !l.token || !l.phone) return null;
  // t-waconectar: no app da Commandah (meta_app = 'commandah', conectado pelo Facebook) só o token é por estabelecimento; o app secret e o
  // token de verificação são os secrets do projeto. No app próprio (manual) continuam os três no Vault.
  const doApp = inst.meta_app === "commandah";
  const appSecret = doApp ? (Deno.env.get("META_APP_SECRET") || "") : l.app_secret;
  const verify = doApp ? (Deno.env.get("META_VERIFY_TOKEN") || "") : l.verify;
  if (!appSecret || !verify) return null;
  const cred = { waba: l.waba, phone: l.phone, token: l.token, appSecret, verify };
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

export type Item = Record<string, unknown>;
export const obj = (v: unknown): Item => (v && typeof v === "object" ? v as Item : {});
export const txt = (v: unknown) => (typeof v === "string" && v ? v : null);
export const lista = (v: unknown): Item[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as Item[] : []);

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

type Origem = "sistema" | "celular" | "historico";
// t-waconectar: origem 'celular' (eco do que o dono respondeu pelo app) e 'historico' (sincronia) usam o mesmo registro; no banco o eco
// vira sempre saída "pelo celular" e o histórico não soma não lidas. A mesma mensagem que o sistema já gravou (mesmo id) não duplica.
async function registrar(tenant: string, jid: string, telefone: string, nome: string | null, c: NonNullable<ReturnType<typeof conteudo>>, quando: string,
  origem: Origem = "sistema", direcao: "entrada" | "saida" = "entrada") {
  const { error } = await admin.rpc("whatsapp_registrar_mensagem", {
    p_tenant: tenant, p_jid: jid, p_telefone: telefone, p_nome: nome, p_evo_id: c.evoId, p_direcao: direcao,
    p_tipo: c.tipo, p_texto: c.texto, p_arquivo: c.arquivo, p_mime: c.mime, p_enviada_por: null, p_criada_em: quando, p_origem: origem,
  });
  if (error) throw error;
}

const MOTIVO_SEM_CARTAO = "131042 · Cadastre o cartão na Meta (Gerenciador do WhatsApp > Faturamento) para enviar modelos.";
async function marcarCartao(tenant: string, ok: boolean) {
  const { error } = await admin.from("whatsapp_instancias").update({ meta_cartao_ok: ok }).eq("tenant_id", tenant);
  if (error) console.error("[whatsapp] cartão da Meta:", error.message);
}
async function motivoSemCartao(tenant: string): Promise<string> { await marcarCartao(tenant, false); return MOTIVO_SEM_CARTAO; }

const SITUACAO_META: Record<string, string> = { sent: "enviada", delivered: "entregue", read: "lida", failed: "erro" };

const soDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const quandoDe = (v: unknown) => { const t = Number(v); return new Date(Number.isFinite(t) && t > 0 ? t * 1000 : Date.now()).toISOString(); };

// t-waconectar: eco do que o dono respondeu pelo app do WhatsApp (coexistência). Destino em "to"; vira bolha de saída "pelo celular".
async function processarEcos(tenant: string, cred: Cred, v: Item) {
  let algum = false;
  for (const m of lista(v.message_echoes)) {
    const para = soDigitos(m.to), c = conteudo(m);
    if (!para || !c || !c.evoId) continue;
    await registrar(tenant, `${para}@s.whatsapp.net`, para, null, c, quandoDe(m.timestamp), "celular", "saida");
    algum = true;
  }
  if (algum) {
    const { error } = await admin.from("whatsapp_instancias").update({ meta_ultimo_eco_em: new Date().toISOString() }).eq("tenant_id", tenant);
    if (error) throw error;
  }
}

// Histórico sincronizado: pedaços chegam fora de ordem; a hora de cada mensagem põe tudo no lugar. Direção: o thread.id é o cliente (from diferente dele = saída); display_phone_number é só texto de exibição (9º dígito, máscara) e vale apenas sem thread.id.
async function processarHistorico(tenant: string, cred: Cred, v: Item) {
  const casa = soDigitos(obj(v.metadata).display_phone_number);
  let progresso = -1;
  for (const pedaco of lista(v.history)) {
    const p = Number(obj(pedaco.metadata).progress);
    if (Number.isFinite(p)) progresso = Math.max(progresso, Math.min(100, Math.max(0, Math.round(p))));
    for (const th of lista(pedaco.threads)) {
      const cliente = soDigitos(th.id);
      for (const m of lista(th.messages)) {
        const de = soDigitos(m.from), c = conteudo(m);
        if (!c || !c.evoId) continue;
        const saida = cliente ? de !== cliente : (casa ? de === casa : false);
        const outro = saida ? (cliente || soDigitos(m.to)) : (de || cliente);
        if (!outro) continue;
        await registrar(tenant, `${outro}@s.whatsapp.net`, outro, null, c, quandoDe(m.timestamp), "historico", saida ? "saida" : "entrada");
      }
    }
  }
  if (progresso >= 0) {
    // Só sobe: um pedaço atrasado (progress menor) não faz o contador voltar.
    const { data } = await admin.from("whatsapp_instancias").select("meta_historico_progresso").eq("tenant_id", tenant).maybeSingle();
    const atual = Number((data as { meta_historico_progresso: number | null } | null)?.meta_historico_progresso ?? -1);
    if (progresso > atual) {
      const { error } = await admin.from("whatsapp_instancias").update({ meta_historico_progresso: progresso }).eq("tenant_id", tenant);
      if (error) throw error;
    }
  }
}

// Contatos da agenda do celular: entram na lista de conversas (nome e telefone) sem mensagem.
async function processarContatos(tenant: string, v: Item) {
  for (const s of lista(v.state_sync)) {
    const ct = obj(s.contact), tel = soDigitos(ct.phone_number);
    if (!tel || String(s.type || "contact") !== "contact" || String(s.action || "") === "remove") continue;
    const nome = txt(ct.full_name) || txt(ct.first_name);
    const { error } = await admin.from("whatsapp_conversas")
      .upsert({ tenant_id: tenant, jid: `${tel}@s.whatsapp.net`, telefone: tel, ...(nome ? { nome_contato: nome } : {}) }, { onConflict: "tenant_id,jid" });
    if (error) throw error;
  }
}

// Conta saiu da Commandah (parceiro removido, número desconectado ou inativo no celular): a tela mostra o aviso para reconectar.
async function processarConta(tenant: string, v: Item) {
  const info = obj(v.disconnection_info), evento = String(v.event || "");
  if (!["PARTNER_REMOVED", "ACCOUNT_DISCONNECTED"].includes(evento) && !Object.keys(info).length) return;
  const motivo = (txt(info.reason) || evento || null)?.slice(0, 200) ?? null;
  const { error } = await admin.from("whatsapp_instancias").update({ meta_desconectado_em: new Date().toISOString(), meta_desconectado_motivo: motivo }).eq("tenant_id", tenant);
  if (error) throw error;
}

async function processarEntry(tenant: string, cred: Cred, entry: Item) {
  for (const change of lista(entry.changes)) {
    const v = obj(change.value);
    // Outro número da mesma conta (WABA) não é deste estabelecimento.
    const phoneId = txt(obj(v.metadata).phone_number_id);
    if (phoneId && phoneId !== cred.phone) continue;
    const campo = String(change.field || "");
    if (campo === "smb_message_echoes") { await processarEcos(tenant, cred, v); continue; }
    if (campo === "history") { await processarHistorico(tenant, cred, v); continue; }
    if (campo === "smb_app_state_sync") { await processarContatos(tenant, v); continue; }
    if (campo === "account_update") { await processarConta(tenant, v); continue; }
    if (campo !== "messages") continue;
    {
      const nomes = new Map<string, string>();
      for (const c of lista(v.contacts)) { const n = txt(obj(c.profile).name), id = txt(c.wa_id); if (n && id) nomes.set(id, n); }
      for (const m of lista(v.messages)) {
        const de = String(m.from || "").replace(/\D/g, "");
        const c = conteudo(m);
        if (!de || !c || !c.evoId) continue;
        await registrar(tenant, `${de}@s.whatsapp.net`, de, nomes.get(String(m.from)) || null, c, quandoDe(m.timestamp));
      }
      for (const s of lista(v.statuses)) {
        const wamid = txt(s.id), sit = SITUACAO_META[String(s.status || "")];
        if (!wamid || !sit) continue;
        const { error } = await admin.rpc("whatsapp_atualizar_situacao", { p_tenant: tenant, p_evo_id: wamid, p_situacao: sit });
        if (error) throw error;
        // Revisão final I6 (spec 6.2): "failed" guarda o código e o título do erro da Meta; a bolha "não enviada" mostra o motivo.
        if (sit === "erro") {
          const e0 = obj(lista(s.errors)[0]);
          const code = Number(e0.code), titulo = txt(e0.title) || txt(e0.message);
          // t-waconectar: 131042 = a conta da Meta está sem forma de pagamento; sem cartão o modelo não sai (e o dono não sabe disso).
          const motivo = code === 131042 ? await motivoSemCartao(tenant)
            : [Number.isFinite(code) && code > 0 ? String(code) : null, titulo].filter(Boolean).join(" · ").slice(0, 200);
          if (motivo) {
            const { error: e2 } = await admin.from("whatsapp_mensagens").update({ erro_motivo: motivo }).eq("tenant_id", tenant).eq("evo_id", wamid);
            if (e2) console.error("[whatsapp] motivo do erro:", e2.message);
          }
        }
      }
    }
  }
}

async function processar(tenant: string, cred: Cred, corpo: Item) {
  for (const entry of lista(corpo.entry)) await processarEntry(tenant, cred, entry);
}

// t-waconectar: webhook único do app da Commandah (?meta=app). A Meta manda tudo de todos os números num endereço só, assinado com o
// app secret do projeto. Cada entry acha o estabelecimento pela WABA e pelo número; quem não achar é pulado (200, nada gravado).
export async function webhookMetaApp(req: Request): Promise<Response> {
  const appSecret = Deno.env.get("META_APP_SECRET") || "", verify = Deno.env.get("META_VERIFY_TOKEN") || "";
  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    const token = q.get("hub.verify_token") || "";
    if (!verify || q.get("hub.mode") !== "subscribe" || !token || !iguais(bytes(token), bytes(verify))) return resposta({ ok: false }, 403);
    return new Response(q.get("hub.challenge") || "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  if (req.method !== "POST") return resposta({ ok: false, erro: "método" }, 405);
  const cru = await req.text();
  if (!(await assinaturaOk(cru, req.headers.get("x-hub-signature-256"), appSecret))) return resposta({ ok: false }, 401);
  let corpo: Item;
  try { corpo = obj(JSON.parse(cru)); } catch { return resposta({ ok: false, erro: "corpo inválido" }, 400); }
  for (const entry of lista(corpo.entry)) {
    const waba = txt(entry.id);
    for (const change of lista(entry.changes)) {
      const phone = txt(obj(obj(change.value).metadata).phone_number_id);
      const { data, error } = await admin.rpc("whatsapp_meta_achar_tenant", { p_waba: waba, p_phone: phone });
      if (error) throw error;
      const tenant = typeof data === "string" && data ? data : null;
      if (!tenant) continue;
      const cred = await credenciais(tenant);
      if (!cred) continue;
      await processarEntry(tenant, cred, { ...entry, changes: [change] });
    }
  }
  return resposta({ ok: true });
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

// ---------------------------------------------------------------------------------------------------------------------
// Envio pelo motor Meta (t-wameta, tarefa 4). O index.ts decide pela janela de 24 h; aqui ficam a Graph API, os modelos
// (templates), o custo e a mídia. Token só no cabeçalho Authorization: nunca em log nem em resposta.
// ---------------------------------------------------------------------------------------------------------------------
export type NomeModelo = "conta_comanda" | "cobranca_fiado" | "cobranca_link" | "nota_fiscal" | "extrato_mes" | "cardapio_link"
  | "pix_pagamento" | "consumo_liberado" | "pagamento_recebido" | "codigo_acesso";
export type ErroEnvio = "imagem" | "janela_fechada" | "modelo_pendente" | "limite_meta" | "limite_mes" | "dados" | "falha";
// jid = o do WhatsApp (contacts[0].wa_id da resposta da Graph: pode vir sem o 9), onde a saída ficou gravada.
export type Saida = { ok: true; wamid: string; quando: string; jid: string } | { ok: false; erro: ErroEnvio };

const PRAZO_MS = 10000;
const JANELA_MS = 24 * 3600 * 1000;
export const graphUrl = () => (Deno.env.get("META_GRAPH_URL") || "https://graph.facebook.com/v23.0").replace(/\/+$/, "");

// Variáveis do corpo de cada modelo, na ordem em que a Meta numera ({{1}}, {{2}}...). "botao" = variável do botão de link.
export const VARIAVEIS: Record<NomeModelo, { corpo: string[]; botao?: string; categoria: "utility" | "authentication" }> = {
  conta_comanda: { corpo: ["nome", "valor", "pix"], categoria: "utility" },
  cobranca_fiado: { corpo: ["nome", "valor", "pix"], categoria: "utility" },
  pix_pagamento: { corpo: ["nome", "valor", "pix"], categoria: "utility" },
  nota_fiscal: { corpo: ["data", "link"], categoria: "utility" },
  extrato_mes: { corpo: ["nome", "mes", "compras", "total"], categoria: "utility" },
  cardapio_link: { corpo: ["link"], categoria: "utility" },
  cobranca_link: { corpo: ["valor"], botao: "link", categoria: "utility" },
  consumo_liberado: { corpo: ["nome"], categoria: "utility" },
  pagamento_recebido: { corpo: ["nome", "valor", "forma"], categoria: "utility" },
  codigo_acesso: { corpo: ["codigo"], botao: "codigo", categoria: "authentication" },
};
// R3 (t-waconectar): só estes dois modelos têm cabeçalho de imagem (a comanda com o QR). O envio segue o modelo, não quem chama:
// os outros nunca levam cabeçalho, mesmo que venha imagem; estes dois sem imagem nem chegam à Meta.
export const COM_CABECALHO_IMAGEM: ReadonlySet<NomeModelo> = new Set<NomeModelo>(["conta_comanda", "cobranca_fiado"]);
export const MODELOS = Object.keys(VARIAVEIS) as NomeModelo[];
export const ehModelo = (v: unknown): v is NomeModelo => typeof v === "string" && Object.prototype.hasOwnProperty.call(VARIAVEIS, v);

// Texto que fica na conversa no lugar do modelo (a Meta não devolve o texto montado).
const PREVIA: Record<NomeModelo, (v: Record<string, string>) => string> = {
  conta_comanda: (v) => `Conta de ${v.nome}: ${v.valor}. Pix copia e cola: ${v.pix}`,
  cobranca_fiado: (v) => `Cobrança de ${v.nome}: ${v.valor}. Pix copia e cola: ${v.pix}`,
  pix_pagamento: (v) => `Pix de ${v.nome}: ${v.valor}. Copia e cola: ${v.pix}`,
  nota_fiscal: (v) => `Nota fiscal de ${v.data}: ${v.link}`,
  extrato_mes: (v) => `Extrato de ${v.mes} de ${v.nome}: ${v.compras} compras, total ${v.total}`,
  cardapio_link: (v) => `Cardápio: ${v.link}`,
  cobranca_link: (v) => `Cobrança de ${v.valor}. Pague pelo link.`,
  consumo_liberado: (v) => `${v.nome}, seu consumo foi liberado.`,
  pagamento_recebido: (v) => `Recebemos o pagamento de ${v.nome}: ${v.valor} (${v.forma}).`,
  codigo_acesso: () => "Código de acesso enviado.",
};

export type Graph = { ok: boolean; status: number; body: Item };
export async function graph(cred: Cred, method: string, caminho: string, corpo?: unknown): Promise<Graph> {
  const headers: Record<string, string> = { Authorization: `Bearer ${cred.token}` };
  let body: BodyInit | undefined;
  if (corpo instanceof FormData) body = corpo;
  else if (corpo !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(corpo); }
  try {
    const r = await fetch(graphUrl() + caminho, { method, headers, body, signal: AbortSignal.timeout(PRAZO_MS) });
    let b: unknown = {}; try { b = await r.json(); } catch { /* corpo vazio */ }
    return { ok: r.ok, status: r.status, body: obj(b) };
  } catch (e) {
    console.error("[whatsapp] graph:", method, caminho.replace(/\/\d+\//, "/<id>/"), (e as Error).name);
    return { ok: false, status: 0, body: {} };
  }
}
// Erro da Graph -> erro nosso. 131047 = mais de 24 h sem o cliente escrever; 131056 (par empresa/cliente) e 130429 (vazão)
// = a Meta pediu para esperar (revisão final I4: nova tentativa curta, não "amanhã").
function erroGraph(r: Graph, o: string): ErroEnvio {
  const code = Number(obj(r.body.error).code);
  console.error(`[whatsapp] ${o}: Graph ${r.status} code ${Number.isFinite(code) ? code : "?"}`); // nunca o corpo: pode ecoar dados do cliente
  if (code === 131047) return "janela_fechada";
  if (code === 131056 || code === 130429) return "limite_meta";
  return "falha";
}

// Revisão final I2: a janela é procurada pela chave do telefone (DDD + 8 dígitos): a entrada da Meta vem pelo wa_id (muitos
// celulares sem o 9) e a fila/cardápio montam o jid do cadastro (com o 9). whatsapp_meta_janela = maior ultima_entrada_em.
export async function janelaAberta(tenant: string, jid: string): Promise<boolean> {
  const { data, error } = await admin.rpc("whatsapp_meta_janela", { p_tenant: tenant, p_jid: jid });
  if (error) throw error;
  const t = typeof data === "string" && data ? Date.parse(data) : NaN;
  return Number.isFinite(t) && Date.now() - t < JANELA_MS;
}
// Revisão final I3: a Meta respondeu 131047 para uma conversa que o banco achava aberta: fecha a janela no banco (o modelo que
// sai em seguida é cobrado e a tela mostra fechada).
async function fecharJanela(tenant: string, jid: string) {
  const { error } = await admin.rpc("whatsapp_meta_fechar_janela", { p_tenant: tenant, p_jid: jid });
  if (error) console.error("[whatsapp] fechar janela:", error.message);
}

const telefoneJid = (jid: string) => jid.split("@")[0].replace(/\D/g, "");
// jid do WhatsApp pela resposta da Graph (contacts[0].wa_id); sem ele, o jid pedido.
const jidDaResposta = (r: Graph, jid: string) => {
  const w = String(obj(lista(r.body.contacts)[0]).wa_id || "").replace(/\D/g, "");
  return /^\d{8,15}$/.test(w) ? `${w}@s.whatsapp.net` : jid;
};

async function gravarSaida(tenant: string, nome: string, jid: string, wamid: string, tipo: string, texto: string | null,
  arquivo: string | null, mime: string | null): Promise<string> {
  const quando = new Date().toISOString();
  const { error } = await admin.rpc("whatsapp_registrar_mensagem", {
    p_tenant: tenant, p_jid: jid, p_telefone: telefoneJid(jid), p_nome: null, p_evo_id: wamid, p_direcao: "saida",
    p_tipo: tipo, p_texto: texto, p_arquivo: arquivo, p_mime: mime, p_enviada_por: nome, p_criada_em: quando,
  });
  // A mensagem já saiu na Meta: falha ao gravar na conversa só vai para o log. Lançar daria 500 ("não enviou") e o pedido
  // repetido mandaria em dobro (e, no modelo, perderia a linha de custo).
  if (error) console.error("[whatsapp] gravar saída:", error.message);
  return quando;
}

const wamidDe = (r: Graph) => String(obj(lista(r.body.messages)[0]).id || "");
const mensagem = (jid: string, resto: Item) => ({ messaging_product: "whatsapp", recipient_type: "individual", to: telefoneJid(jid), ...resto });

export async function enviarTextoMeta(tenant: string, nome: string, jid: string, texto: string): Promise<Saida> {
  const cred = await credenciais(tenant);
  if (!cred) return { ok: false, erro: "falha" };
  const r = await graph(cred, "POST", `/${encodeURIComponent(cred.phone)}/messages`, mensagem(jid, { type: "text", text: { body: texto, preview_url: false } }));
  const wamid = r.ok ? wamidDe(r) : "";
  if (!wamid) {
    const erro = erroGraph(r, "enviar_texto");
    if (erro === "janela_fechada") await fecharJanela(tenant, jid);
    return { ok: false, erro };
  }
  const para = jidDaResposta(r, jid);
  return { ok: true, wamid, jid: para, quando: await gravarSaida(tenant, nome, para, wamid, "texto", texto, null, null) };
}

// Sobe o arquivo em /media (multipart) e devolve o media id.
async function subirMidia(cred: Cred, dados: Uint8Array, mime: string, nomeArq: string): Promise<string | null> {
  const f = new FormData();
  f.append("messaging_product", "whatsapp");
  f.append("type", mime);
  f.append("file", new Blob([dados as BlobPart], { type: mime }), nomeArq);
  const r = await graph(cred, "POST", `/${encodeURIComponent(cred.phone)}/media`, f);
  const id = r.ok ? txt(r.body.id) : null;
  if (!id) console.error("[whatsapp] subir mídia: Graph", r.status);
  return id;
}

export async function enviarArquivoMeta(tenant: string, nome: string, jid: string, dados: Uint8Array, mime: string,
  nomeArq: string, legenda = ""): Promise<Saida> {
  const cred = await credenciais(tenant);
  if (!cred) return { ok: false, erro: "falha" };
  const id = await subirMidia(cred, dados, mime, nomeArq);
  if (!id) return { ok: false, erro: "falha" };
  const foto = mime.startsWith("image/");
  const alvo = foto ? { id, ...(legenda ? { caption: legenda } : {}) } : { id, filename: nomeArq, ...(legenda ? { caption: legenda } : {}) };
  const r = await graph(cred, "POST", `/${encodeURIComponent(cred.phone)}/messages`, mensagem(jid, { type: foto ? "image" : "document", [foto ? "image" : "document"]: alvo }));
  const wamid = r.ok ? wamidDe(r) : "";
  if (!wamid) {
    const erro = erroGraph(r, "enviar_arquivo");
    if (erro === "janela_fechada") await fecharJanela(tenant, jid);
    return { ok: false, erro };
  }
  const para = jidDaResposta(r, jid);
  return { ok: true, wamid, jid: para, quando: await gravarSaida(tenant, nome, para, wamid, foto ? "imagem" : "documento", legenda || null, foto ? null : nomeArq, mime) };
}

// Mídia de ENTRADA: evo_id guarda o media_id. GET /:media_id -> url (exige o token e expira) -> bytes -> base64.
export async function midiaMeta(tenant: string, mediaId: string): Promise<{ base64: string; mime: string } | null> {
  const cred = await credenciais(tenant);
  if (!cred) return null;
  const r = await graph(cred, "GET", `/${encodeURIComponent(mediaId)}`);
  const url = r.ok ? txt(r.body.url) : null;
  if (!url) return null;
  try {
    const d = await fetch(url, { headers: { Authorization: `Bearer ${cred.token}` }, signal: AbortSignal.timeout(PRAZO_MS) });
    if (!d.ok) return null;
    const dados = new Uint8Array(await d.arrayBuffer());
    let bin = "";
    for (let i = 0; i < dados.length; i += 0x8000) bin += String.fromCharCode(...dados.subarray(i, i + 0x8000));
    return { base64: btoa(bin), mime: txt(r.body.mime_type) || d.headers.get("content-type") || "application/octet-stream" };
  } catch (e) {
    console.error("[whatsapp] baixar mídia:", (e as Error).name);
    return null;
  }
}

// Modelos da WABA: lista de message_templates, cache de 10 min. Modelo que ainda não está aprovado revalida
// após 60 s (a aprovação sai em minutos e o dono não deve esperar 10 min).
const MODELO_CACHE_MS = 600_000, MODELO_REVALIDA_MS = 60_000;
const cacheModelos = new Map<string, { status: Map<string, string>; em: number }>();
async function statusModelos(tenant: string, modelo: string): Promise<Map<string, string> | null> {
  let c = cacheModelos.get(tenant);
  const idade = c ? Date.now() - c.em : Infinity;
  if (!c || idade > MODELO_CACHE_MS || (modelo && c.status.get(modelo) !== "APPROVED" && idade > MODELO_REVALIDA_MS)) {
    const cred = await credenciais(tenant);
    if (!cred) return null;
    const r = await graph(cred, "GET", `/${encodeURIComponent(cred.waba)}/message_templates?fields=name,status,language&limit=200`);
    if (!r.ok) { console.error("[whatsapp] message_templates: Graph", r.status); return c ? c.status : null; }
    const status = new Map<string, string>();
    for (const m of lista(r.body.data)) { const n = txt(m.name), s = txt(m.status); if (n && s) status.set(n, s.toUpperCase()); }
    c = { status, em: Date.now() };
    cacheModelos.set(tenant, c);
  }
  return c.status;
}
export async function modeloAprovado(tenant: string, modelo: string): Promise<boolean> {
  const st = await statusModelos(tenant, modelo);
  return !!st && st.get(modelo) === "APPROVED";
}

// null = não deu para saber o preço (erro do banco ou categoria sem linha): quem usa para travar não pode tratar como 0.
async function precoDe(categoria: string): Promise<number | null> {
  const { data, error } = await admin.from("whatsapp_precos").select("preco").eq("categoria", categoria).maybeSingle();
  if (error || !data) { console.error("[whatsapp] preço:", error?.message || "categoria sem preço"); return null; }
  const p = Number(data.preco);
  return Number.isFinite(p) ? p : null;
}

// Custo do mês corrente (fuso de Brasília; ver whatsapp_custo_mes). Erro do banco lança: sem saber o gasto, nada de pago sai.
export type Custo = { gasto: number; pagos: number; gratis: number; top_modelo: string | null; limite: number | null; destravado: boolean; travado: boolean; perto: boolean };
export async function custoMes(tenant: string): Promise<Custo> {
  const { data, error } = await admin.rpc("whatsapp_custo_mes", { p_tenant: tenant });
  if (error) throw error;
  return data as Custo;
}
// Custo + gasto por modelo e por dia do mês (whatsapp_custo_detalhe).
export async function custoDetalhe(tenant: string): Promise<Custo & { por_modelo: unknown[]; por_dia: unknown[] }> {
  const c = await custoMes(tenant);
  const { data, error } = await admin.rpc("whatsapp_custo_detalhe", { p_tenant: tenant });
  if (error) throw error;
  const d = (data || {}) as { por_modelo?: unknown[]; por_dia?: unknown[] };
  return { ...c, por_modelo: d.por_modelo || [], por_dia: d.por_dia || [] };
}

// Situação dos modelos na Meta para a tela: aprovado, em_analise, recusado, outro, ou nao_criado (a Meta não tem).
const SIT_MODELO: Record<string, string> = { APPROVED: "aprovado", PENDING: "em_analise", IN_APPEAL: "em_analise", REJECTED: "recusado" };
export async function situacaoModelos(tenant: string): Promise<{ nome: string; situacao: string }[]> {
  let st: Map<string, string> | null = null;
  try { st = await statusModelos(tenant, ""); } catch (e) { console.error("[whatsapp] situação dos modelos:", (e as Error).name); }
  return MODELOS.map((nome) => ({ nome, situacao: st && st.has(nome) ? (SIT_MODELO[st.get(nome)!] || "outro") : "nao_criado" }));
}

// Mensagem de modelo (única que sai com a janela fechada). Grava a saída (prévia) e a cobrança: preço da categoria se a
// janela estava fechada, 0 se aberta (modelo dentro da janela é grátis). authentication: sempre o preço (revisão final I5).
export async function enviarModelo(tenant: string, nome: string, jid: string, modelo: NomeModelo, vars: Record<string, string>,
  imagemPng?: Uint8Array): Promise<Saida> {
  const def = VARIAVEIS[modelo];
  if (!def) return { ok: false, erro: "dados" };
  // Meta recusa variável vazia ou com quebra de linha/tabulação; tira o que é só formatação.
  const v: Record<string, string> = {};
  for (const k of [...def.corpo, ...(def.botao ? [def.botao] : [])]) {
    const x = String(vars && vars[k] != null ? vars[k] : "").replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim();
    if (!x) return { ok: false, erro: "dados" };
    v[k] = x.slice(0, 1024);
  }
  const usaImagem = COM_CABECALHO_IMAGEM.has(modelo);
  if (usaImagem && !imagemPng) return { ok: false, erro: "imagem" };
  const cred = await credenciais(tenant);
  if (!cred) return { ok: false, erro: "falha" };
  // Revisão final I5: authentication (código do cardápio) a Meta cobra mesmo com a janela aberta: preço cheio e trava sempre.
  const aberta = def.categoria !== "authentication" && await janelaAberta(tenant, jid);
  // Trava do mês (t-wameta, tarefa 5): vem ANTES de qualquer chamada à Meta (lista de modelos, upload, envio). Só a janela
  // fechada custa; gasto + preço acima do limite (e sem destrava válida neste mês) = nada sai.
  // Dois envios simultâneos podem passar juntos pela trava e estourar o limite por alguns centavos (aceito, t-wameta).
  // Sem saber o preço, a trava não vale nada: janela fechada sem preço = falha antes de qualquer chamada à Meta.
  const precoLido = aberta ? 0 : await precoDe(def.categoria);
  if (precoLido === null) return { ok: false, erro: "falha" };
  const preco = precoLido;
  if (!aberta) {
    const c = await custoMes(tenant);
    if (c.limite != null && !c.destravado && c.gasto + preco > c.limite) return { ok: false, erro: "limite_mes" };
  }
  if (!(await modeloAprovado(tenant, modelo))) return { ok: false, erro: "modelo_pendente" };
  const components: Item[] = [];
  if (usaImagem && imagemPng) {
    const id = await subirMidia(cred, imagemPng, "image/png", "comanda.png");
    if (!id) return { ok: false, erro: "falha" };
    components.push({ type: "header", parameters: [{ type: "image", image: { id } }] });
  }
  components.push({ type: "body", parameters: def.corpo.map((k) => ({ type: "text", text: v[k] })) });
  if (def.botao) components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: v[def.botao] }] });
  const r = await graph(cred, "POST", `/${encodeURIComponent(cred.phone)}/messages`,
    mensagem(jid, { type: "template", template: { name: modelo, language: { code: "pt_BR" }, components } }));
  const wamid = r.ok ? wamidDe(r) : "";
  if (!wamid) {
    if (Number(obj(r.body.error).code) === 131042) await marcarCartao(tenant, false); // t-waconectar: sem cartão na Meta
    return { ok: false, erro: erroGraph(r, "enviar_modelo") };
  }
  const para = jidDaResposta(r, jid);
  const quando = await gravarSaida(tenant, nome, para, wamid, usaImagem ? "imagem" : "texto", PREVIA[modelo](v), null, usaImagem ? "image/png" : null);
  // O envio já saiu: falha ao gravar o custo só vai para o log (repetir o pedido mandaria a mensagem em dobro).
  const { error } = await admin.from("whatsapp_cobrancas_meta").insert({ tenant_id: tenant, wamid, jid: para, modelo, categoria: def.categoria, preco });
  if (error) console.error("[whatsapp] gravar cobrança:", error.message);
  // t-waconectar: modelo saiu = o cartão está ok (só mexe se estava faltando ou sem saber (null)).
  const { error: e3 } = await admin.from("whatsapp_instancias").update({ meta_cartao_ok: true }).eq("tenant_id", tenant).or("meta_cartao_ok.is.null,meta_cartao_ok.eq.false");
  if (e3) console.error("[whatsapp] cartão da Meta:", e3.message);
  return { ok: true, wamid, quando, jid: para };
}

// ---------------------------------------------------------------------------------------------------------------------
// Conferência diária do custo (t-wameta, tarefa 5). Chamada pelo agendamento (whatsapp-custo-conferir): para cada
// estabelecimento no motor Meta busca o custo de ONTEM (dia de Brasília) na Meta e grava whatsapp_custo_dia.valor_real, que
// vale no lugar da soma estimada daquele dia. Falha de um estabelecimento (Meta fora, token inválido) não para os outros e
// não grava nada por cima; o log leva só o código HTTP, nunca token nem corpo.
// ---------------------------------------------------------------------------------------------------------------------
// Revisão final I1: (a) dia sem data_point na Meta (dado ainda não fechado) não grava nada: o estimado continua valendo;
// (b) só grava com a moeda da conta (campo currency da WABA) em BRL: o limite é em reais; (c) reconfere os últimos 3 dias
// (upsert), porque a Meta fecha o dia com atraso. O corte do dia da Meta pode ser UTC (3 h de diferença): conferir na virada
// (scripts/whatsapp-meta-virar.md); aqui cada data_point vale para o dia de Brasília do seu "start".
const diaBRT = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const DIAS_CONFERIR = 3;
export async function conferirCustoOntem(): Promise<{ conferidos: number; falhas: number; dia: string }> {
  const dia = diaBRT(new Date(Date.now() - 24 * 3600 * 1000));
  const primeiro = diaBRT(new Date(Date.now() - DIAS_CONFERIR * 24 * 3600 * 1000));
  const ini = Math.floor(Date.parse(`${primeiro}T00:00:00-03:00`) / 1000), fim = Math.floor(Date.parse(`${dia}T00:00:00-03:00`) / 1000) + 86399;
  const { data, error } = await admin.from("whatsapp_instancias").select("tenant_id").eq("motor", "meta").order("tenant_id");
  if (error) throw error;
  let conferidos = 0, falhas = 0;
  for (const t of (data || []) as { tenant_id: string }[]) {
    try {
      const cred = await credenciais(t.tenant_id);
      if (!cred || !cred.waba) continue; // sem credenciais no Vault: nada a conferir
      const r = await graph(cred, "GET", `/${encodeURIComponent(cred.waba)}?fields=${encodeURIComponent(`currency,pricing_analytics.start(${ini}).end(${fim}).granularity(DAILY)`)}`);
      const pa = obj(r.body.pricing_analytics);
      if (!r.ok || !Array.isArray(pa.data)) { console.error("[whatsapp] conferir custo: Graph", r.status); falhas++; continue; }
      if (String(r.body.currency || "").toUpperCase() !== "BRL") { console.error("[whatsapp] conferir custo: moeda da conta não é BRL"); falhas++; continue; }
      const porDia = new Map<string, number>();
      for (const bloco of lista(pa.data)) for (const p of lista(bloco.data_points)) {
        const s = Number(p.start);
        if (!Number.isFinite(s) || s < ini || s > fim) continue;
        const d = diaBRT(new Date(s * 1000));
        porDia.set(d, (porDia.get(d) || 0) + (Number(p.cost) || 0));
      }
      for (const [d, valor] of porDia) {
        const { error: e2 } = await admin.from("whatsapp_custo_dia").upsert({ tenant_id: t.tenant_id, dia: d, valor_real: Math.round(valor * 100) / 100 }, { onConflict: "tenant_id,dia" });
        if (e2) throw e2;
      }
      conferidos++;
    } catch (e) {
      console.error("[whatsapp] conferir custo:", (e as Error).name, (e as Error).message);
      falhas++;
    }
  }
  return { conferidos, falhas, dia };
}
