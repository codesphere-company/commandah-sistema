// Edge Function: whatsapp (25/11/2026, pedido do dono; desenho em docs/superpowers/specs/2026-11-25-whatsapp-design.md)
// Única ponte entre o Commandah e a Evolution API (servidor próprio, v2.3.8). A chave global da Evolution
// (EVOLUTION_API_KEY) fica só aqui e no servidor; o navegador nunca a vê. Uma instância por
// estabelecimento, com o nome = tenant_id. Recurso do plano Pro (whatsapp_plano_pro: 'pro' ou 'isento').
//
// Etapa 1 — conexão:
// POST { action: "situacao" }    -> { plano_pro, situacao, numero, qr, pode_conectar } (dono, admin, caixa)
// POST { action: "conectar" }    -> cria a instância (ou reaproveita) e devolve o QR (dono, admin)
// POST { action: "desconectar" } -> sai do WhatsApp e apaga a instância (dono, admin)
//
// Webhook da Evolution: POST <função>?k=<segredo> com { event, instance, data }. A Evolution não assina o
// webhook, então o segredo (64 hex, um por estabelecimento, whatsapp_instancias.webhook_segredo) vai na URL
// e é comparado em tempo constante com o da instância citada. Sem JWT: publicar com --no-verify-jwt; as
// ações do app conferem o JWT aqui dentro, como a nfce.
// Eventos tratados na etapa 1: qrcode.updated e connection.update.
//
// Etapa 2 — conversas (25/11/2026; plano docs/superpowers/plans/2026-11-25-whatsapp-etapa2.md):
// webhook messages.upsert   -> grava em whatsapp_mensagens/whatsapp_conversas (whatsapp_registrar_mensagem,
//                              idempotente pelo id da Evolution). Só conversa individual: grupo, status e canal
//                              são ignorados. Jid @lid: o telefone vem de key.remoteJidAlt / key.senderPn.
// webhook messages.update   -> situação da mensagem enviada (entregue, lida, erro).
// POST { action: "enviar_texto", jid, texto } -> manda pela Evolution e grava a saída com o nome de quem enviou
// POST { action: "midia", evo_id }            -> { base64, mime } da foto/PDF (buscado na Evolution na hora)
// 08/12: POST { action: "enviar_arquivo", jid, base64, mime, nome, legenda } -> foto (PNG/JPEG/WebP) ou PDF até ~5 MB
// Etapa 3: POST { action: "enviar_conta", jid, texto, brcode, qr_png, rodape, valor } -> manda a conta em ordem
//          (texto, Pix copia e cola, QR, rodapé); { ok, enviadas }.
//          02/12: com imagem_png (comanda em imagem, com o QR dentro) e legenda, a ordem é imagem, Pix copia e
//          cola, rodapé; texto e qr_png ficam de reserva para quando não há imagem.
// As duas ações: dono, admin e caixa, com plano Pro.
// Centro de controle (27/11/2026, etapa 1): POST { action: "alertas_enviar" } com x-segredo = secret CONTROLE_SEGREDO
//          (pg_cron controle-avaliar, migration 20261129000000_centro_controle) -> manda até 50 avisos de
//          controle_avisos pela instância PLATAFORMA_WHATSAPP_INSTANCIA; { enviados, falhas }. Sem JWT.
// Recebimentos etapa 2 (03/12/2026, t-rec2): POST { action: "mensagens_cobranca" } com x-segredo = secret
//          COBRANCA_SEGREDO (pg_cron cobranca-mensagens, migration 20261218000000) -> entrega até 50 mensagens
//          de cobranca_mensagens (cliente: "Recebemos..."; administrador: Conferir e devoluções) pela instância do
//          próprio estabelecimento; { enviadas, falhas }. Falha espera 1, 5, 30 min (até 10 tentativas ou 24 h);
//          sem plano Pro não gasta tentativa.
// Reforço (06/12/2026, migration 20261227000000_whatsapp_ritmo): bloqueio de 04/12 (~20 contas com imagem em 30 min).
//          Contato frio (não escreveu nas últimas 24 h) tem ritmo: 1 envio a cada 2 min e 15 por hora por
//          estabelecimento (whatsapp_ritmo_reservar). enviar_conta além do ritmo vai para a fila e devolve
//          { ok, na_fila: true, espera_s }; enviar_texto além do ritmo devolve 429 com a espera. A fila sai pelo
//          agendamento cobranca-mensagens (mensagens_cobranca entrega também a fila). Todo envio leva "delay"
//          (a Evolution mostra "digitando..." antes). Saída não pedida (logout pelo celular, banimento) grava
//          whatsapp_instancias.caiu_em, e o sistema mostra o aviso (whatsapp_queda).
// t-waconectar (15/12/2026): POST { action: "meta_conectar", code, waba_id, phone_number_id } só dono/administrador (conectar.ts); situacao devolve meta_app.
// t-wameta (09/12/2026): motor Meta. POST/GET <função>?meta=<tenant> = webhook assinado da Meta (meta.ts); sem ?meta= nada muda.
//          Tarefa 5: limite do mês (padrão R$ 100; aviso a 80% = custo.perto; trava a 100% antes de chamar a Meta, erro 409 limite_mes).
//          POST { action: "custo" } e { action: "limite_salvar", limite?, destravar_mes? } só dono/administrador (destrava vai ao audit_log);
//          situacao no motor Meta traz número, qualidade, modelos e custo (caixa: só { travado, perto });
//          { action: "custo_conferir" } com x-segredo = COBRANCA_SEGREDO (pg_cron whatsapp-custo-conferir) grava o custo real de ontem.
import { createClient } from "npm:@supabase/supabase-js@2.117.0";
import { comCors } from "../_shared/cors.ts";
import { metaConectar } from "./conectar.ts";
import { webhookMeta, webhookMetaApp, janelaAberta, enviarTextoMeta, enviarArquivoMeta, enviarModelo, midiaMeta, ehModelo, custoMes, custoDetalhe, situacaoModelos, conferirCustoOntem, type NomeModelo, type Saida } from "./meta.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const EVOLUTION_URL = (Deno.env.get("EVOLUTION_URL") || "").replace(/\/+$/, "");
const EVOLUTION_API_KEY = Deno.env.get("EVOLUTION_API_KEY") || "";
const WEBHOOK_URL = Deno.env.get("WHATSAPP_WEBHOOK_URL") || "";
const CONTROLE_SEGREDO = Deno.env.get("CONTROLE_SEGREDO") || "";
const COBRANCA_SEGREDO = Deno.env.get("COBRANCA_SEGREDO") || "";
const PLATAFORMA_INSTANCIA = Deno.env.get("PLATAFORMA_WHATSAPP_INSTANCIA") || "";
const EVENTOS = ["QRCODE_UPDATED", "CONNECTION_UPDATE", "MESSAGES_UPSERT", "MESSAGES_UPDATE"];
const PRAZO_MS = 8000;
// QR sem renovação há mais que isto (webhook não chegou): a consulta pede um QR novo à Evolution.
const QR_VELHO_MS = 45000;
// Revisão final (25/11): "close" com estes motivos é saída de verdade (logout, banido, sessão trocada).
// Os outros (515 = reinício logo depois de ler o QR, 408/428/500 = rede) a Evolution reconecta sozinha.
const SAIU_DE_VERDADE = new Set([401, 402, 403, 406, 440]);

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const FORA_DO_AR = "Não foi possível falar com o WhatsApp agora. Tente de novo em alguns segundos.";

// Mesma regra da nfce (item 3, 12/11): dono com 2 etapas ligada só vale numa sessão aal2.
async function donoSessaoOk(jwt: string, uid: string): Promise<boolean> {
  try {
    const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    if (payload && payload.aal === "aal2") return true;
  } catch { /* JWT sem payload legível: segue para a lista de fatores */ }
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: uid });
  if (error) { console.error("[dono-aal] listFactors:", error); return false; }
  return !(data?.factors || []).some((f: { status?: string }) => f.status === "verified");
}

// Quem chama: dono ou colaborador ativo administrador/caixa. isAdmin = pode conectar/desconectar.
async function caller(req: Request) {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data?.user) return null;
  const uid = data.user.id;
  const { data: owner } = await admin.from("tenant_owners").select("tenant_id").eq("user_id", uid).maybeSingle();
  if (owner) return (await donoSessaoOk(jwt, uid)) ? { tenantId: owner.tenant_id as string, isAdmin: true, nome: "Dono" } : null;
  const { data: staff } = await admin.from("tenant_staff").select("tenant_id, role, active").eq("auth_user_id", uid).maybeSingle();
  if (staff && staff.active && (staff.role === "admin" || staff.role === "caixa")) {
    // Nome de quem respondeu (etapa 2): o mesmo staff_name que o login por PIN guarda no usuário.
    const meta = (data.user.user_metadata || {}) as { staff_name?: unknown };
    const nome = typeof meta.staff_name === "string" && meta.staff_name.trim() ? meta.staff_name.trim().slice(0, 80)
      : (staff.role === "admin" ? "Administrador" : "Caixa");
    return { tenantId: staff.tenant_id as string, isAdmin: staff.role === "admin", nome };
  }
  return null;
}

type Linha = { situacao: string; numero: string | null; qr: string | null; webhook_segredo: string; atualizado_em: string };
async function lerLinha(tenantId: string): Promise<Linha | null> {
  const { data, error } = await admin.from("whatsapp_instancias").select("situacao, numero, qr, webhook_segredo, atualizado_em").eq("tenant_id", tenantId).maybeSingle();
  if (error) throw error;
  return (data as Linha | null) || null;
}
async function gravar(tenantId: string, situacao: string, numero: string | null, qr: string | null) {
  const { error } = await admin.rpc("whatsapp_instancia_atualizar", { p_tenant: tenantId, p_situacao: situacao, p_numero: numero, p_qr: qr });
  if (error) throw error;
}
async function planoPro(tenantId: string): Promise<boolean> {
  const { data, error } = await admin.rpc("whatsapp_plano_pro", { p_tenant: tenantId });
  if (error) throw error;
  return data === true;
}

// ---------- Reforço 06/12: ritmo e fila para contato frio ----------
// "digitando..." antes de cada mensagem (Evolution v2: delay em ms), de 0,8 a 1,8 s.
const atraso = () => 800 + Math.floor(Math.random() * 1000);
type Reserva = { id: number | null; espera: number };
// Erro no banco (ex.: migration ainda não aplicada) não trava o envio: segue sem ritmo, com registro no log.
async function reservar(tenantId: string, jids: string[], telefone: string | null, enfileirar: boolean,
  corpo: Record<string, unknown> | null = null, memberId: string | null = null, por: string | null = null): Promise<Reserva> {
  const { data, error } = await admin.rpc("whatsapp_ritmo_reservar", {
    p_tenant: tenantId, p_jids: [...new Set(jids.filter(Boolean))], p_telefone: telefone, p_enfileirar: enfileirar,
    p_corpo: corpo, p_member_id: memberId, p_por: por,
  });
  if (error) { console.error("[whatsapp] ritmo:", error.message); return { id: null, espera: 0 }; }
  const r = (Array.isArray(data) ? data[0] : data) as { id: number | null; espera_s: number } | null;
  return { id: r?.id ?? null, espera: Math.max(0, Number(r?.espera_s) || 0) };
}
async function resultadoFila(id: number | null, ok: boolean, erro: string | null, liberar: boolean): Promise<string | null> {
  if (!id) return null;
  const { data, error } = await admin.rpc("whatsapp_fila_resultado", { p_id: id, p_ok: ok, p_erro: erro, p_liberar: liberar });
  if (error) { console.error("[whatsapp] fila resultado:", error.message); return null; }
  return typeof data === "string" ? data : null;
}
const esperaTexto = (s: number) => s < 90 ? `${s} s` : `${Math.ceil(s / 60)} min`;
async function marcarQueda(tenantId: string, motivo: number | null) {
  const { error } = await admin.from("whatsapp_instancias")
    .update(motivo === null ? { caiu_em: null, caiu_motivo: null } : { caiu_em: new Date().toISOString(), caiu_motivo: motivo })
    .eq("tenant_id", tenantId);
  if (error) console.error("[whatsapp] queda:", error.message);
}

async function evolution(method: string, path: string, body?: unknown) {
  const res = await fetch(EVOLUTION_URL + path, {
    method,
    headers: { "Content-Type": "application/json", apikey: EVOLUTION_API_KEY },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(PRAZO_MS),
  });
  const text = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* resposta não-JSON */ }
  return { ok: res.ok, status: res.status, body: parsed };
}

function qrDe(body: Record<string, unknown> | null): string | null {
  if (!body) return null;
  const q = (body.qrcode as Record<string, unknown> | undefined) || body;
  return typeof q.base64 === "string" ? q.base64 : null;
}
const numeroDe = (wuid: unknown) => (typeof wuid === "string" ? wuid.split("@")[0].replace(/\D/g, "") : "") || null;

// Comparação em tempo constante (o tamanho do segredo é fixo, 64).
function iguais(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let dif = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) dif |= (ea[i] || 0) ^ (eb[i] || 0);
  return dif === 0;
}

// ---------- Etapa 2: mensagens ----------
type Item = Record<string, unknown>;
const lista = (d: unknown): Item[] => (Array.isArray(d) ? d : d && typeof d === "object" ? [d] : []) as Item[];
const texto = (v: unknown) => (typeof v === "string" && v ? v : null);
// Só conversa individual (o número de um cliente). Grupo, status e canal ficam de fora.
const individual = (jid: string) => /@(s\.whatsapp\.net|lid)$/.test(jid);
const telefoneDe = (jid: string) => (jid.split("@")[0].split(":")[0].replace(/\D/g, "") || null);

// Revisão final (25/11): o que não é conteúdo (reação, apagar/editar, chaves de criptografia, enquete) não vira
// mensagem nem conta como não lida. Mensagem temporária / de ver uma vez vem embrulhada: desembrulha antes.
const SEM_CONTEUDO = ["reactionMessage", "protocolMessage", "editedMessage", "senderKeyDistributionMessage",
  "messageContextInfo", "pollUpdateMessage", "keepInChatMessage", "pinInChatMessage", "encReactionMessage"];
const EMBRULHOS = ["ephemeralMessage", "viewOnceMessage", "viewOnceMessageV2", "viewOnceMessageV2Extension"];
function desembrulhar(message: Item | undefined): Item {
  let m = (message || {}) as Item;
  for (let i = 0; i < 3; i++) {
    const k = EMBRULHOS.find((e) => m[e] && typeof m[e] === "object");
    if (!k) break;
    m = (((m[k] as Item).message as Item | undefined) || {}) as Item;
  }
  return m;
}
const temConteudo = (m: Item) => Object.keys(m).some((k) => !SEM_CONTEUDO.includes(k));

// Tipo, texto, arquivo e mime pela chave da mensagem da Evolution/Baileys.
function conteudo(message: Item | undefined) {
  const m = desembrulhar(message) as Record<string, Item | undefined>;
  const doc = m.documentMessage || (m.documentWithCaptionMessage?.message as Record<string, Item> | undefined)?.documentMessage;
  if (typeof m.conversation === "string") return { tipo: "texto", texto: m.conversation as unknown as string, arquivo: null, mime: null };
  if (m.extendedTextMessage) return { tipo: "texto", texto: texto(m.extendedTextMessage.text), arquivo: null, mime: null };
  if (m.imageMessage) return { tipo: "imagem", texto: texto(m.imageMessage.caption), arquivo: null, mime: texto(m.imageMessage.mimetype) };
  if (doc) return { tipo: "documento", texto: texto(doc.caption), arquivo: texto(doc.fileName) || texto(doc.title), mime: texto(doc.mimetype) };
  if (m.audioMessage) return { tipo: "audio", texto: null, arquivo: null, mime: texto(m.audioMessage.mimetype) };
  if (m.videoMessage) return { tipo: "outro", texto: texto(m.videoMessage.caption) || "Vídeo", arquivo: null, mime: texto(m.videoMessage.mimetype) };
  if (m.stickerMessage) return { tipo: "outro", texto: "Figurinha", arquivo: null, mime: null };
  return { tipo: "outro", texto: null, arquivo: null, mime: null };
}

async function registrar(tenantId: string, a: {
  jid: string; telefone: string | null; nome: string | null; evoId: string; direcao: "entrada" | "saida";
  tipo: string; texto: string | null; arquivo: string | null; mime: string | null; enviadaPor: string | null; quando: string;
}) {
  const { error } = await admin.rpc("whatsapp_registrar_mensagem", {
    p_tenant: tenantId, p_jid: a.jid, p_telefone: a.telefone, p_nome: a.nome, p_evo_id: a.evoId, p_direcao: a.direcao,
    p_tipo: a.tipo, p_texto: a.texto, p_arquivo: a.arquivo, p_mime: a.mime, p_enviada_por: a.enviadaPor, p_criada_em: a.quando,
  });
  if (error) throw error;
}

async function mensagensRecebidas(tenantId: string, data: unknown) {
  for (const item of lista(data)) {
    const key = (item.key || {}) as Item;
    const jid = String(key.remoteJid || ""), evoId = String(key.id || "");
    if (!evoId || !individual(jid)) continue;
    if (!temConteudo(desembrulhar(item.message as Item | undefined))) continue;
    const alt = String(key.remoteJidAlt || key.senderPn || "");
    const telefone = jid.endsWith("@lid") ? (alt ? telefoneDe(alt) : null) : telefoneDe(jid);
    const ts = Number(item.messageTimestamp);
    const quando = new Date(Number.isFinite(ts) && ts > 0 ? ts * 1000 : Date.now()).toISOString();
    const c = conteudo(item.message as Item | undefined);
    const fromMe = key.fromMe === true;
    await registrar(tenantId, {
      jid, telefone, nome: fromMe ? null : texto(item.pushName), evoId, direcao: fromMe ? "saida" : "entrada",
      tipo: c.tipo, texto: c.texto, arquivo: c.arquivo, mime: c.mime, enviadaPor: null, quando,
    });
  }
}

const SITUACAO_EVO: Record<string, string> = { SERVER_ACK: "enviada", DELIVERY_ACK: "entregue", READ: "lida", PLAYED: "lida", ERROR: "erro" };
async function situacoesMensagens(tenantId: string, data: unknown) {
  for (const item of lista(data)) {
    const evoId = String(item.keyId || (item.key as Item | undefined)?.id || "");
    const sit = SITUACAO_EVO[String(item.status || "").toUpperCase()];
    if (!evoId || !sit) continue;
    const { error } = await admin.rpc("whatsapp_atualizar_situacao", { p_tenant: tenantId, p_evo_id: evoId, p_situacao: sit });
    if (error) throw error;
  }
}

// 03/12/2026: o WhatsApp registra muitos celulares do Brasil SEM o 9 (55 + DDD + 8 dígitos). O jid montado do
// telefone do cadastro (com o 9) não bate e a Evolution recusa o envio: falhavam o código do cardápio e a liberação
// do fiado de quem nunca tinha conversado com a casa. Antes de mandar para um jid de 13 dígitos, pergunta à
// Evolution o jid registrado. null = o número não tem WhatsApp; resposta estranha = tenta o jid como veio.
// Evolution fora do ar (timeout/rede) LANÇA: quem chama devolve FORA_DO_AR sem esperar o envio também (t72).
async function jidRegistrado(tenantId: string, jid: string): Promise<string | null> {
  const m = /^(55\d{11})@s\.whatsapp\.net$/.exec(jid);
  if (!m) return jid;
  const r = await evolution("POST", `/chat/whatsappNumbers/${encodeURIComponent(tenantId)}`, { numbers: [m[1]] });
  const x = (Array.isArray(r.body) ? r.body[0] : null) as Item | null;
  if (r.ok && x && x.exists === true && typeof x.jid === "string" && individual(x.jid)) return x.jid;
  if (r.ok && x && x.exists === false) return null;
  return jid;
}
async function jidParaEnviar(tenantId: string, jid: string): Promise<{ jid?: string; resposta?: Response }> {
  let registrado: string | null;
  try { registrado = await jidRegistrado(tenantId, jid); } catch (e) {
    console.error("[whatsapp] jidRegistrado:", e);
    return { resposta: json({ ok: false, erro: FORA_DO_AR }, 503) };
  }
  return registrado ? { jid: registrado } : { resposta: json({ ok: false, erro: SEM_WHATSAPP }, 400) };
}
const SEM_WHATSAPP = "Este celular não tem WhatsApp. Confira o número no cadastro do cliente.";

async function enviarTexto(tenantId: string, nome: string, body: { jid?: unknown; texto?: unknown }) {
  let jid = typeof body.jid === "string" ? body.jid : "";
  const txt = typeof body.texto === "string" ? body.texto.trim() : "";
  if (!individual(jid)) return json({ ok: false, erro: "Conversa inválida." }, 400);
  if (!txt || txt.length > 4096) return json({ ok: false, erro: "Escreva a mensagem (até 4096 caracteres)." }, 400);
  const destino = await jidParaEnviar(tenantId, jid);
  if (!destino.jid) return destino.resposta as Response;
  const pedido = jid;
  jid = destino.jid;
  // Reforço 06/12: contato frio além do ritmo não manda agora (o chat não usa fila).
  const vez = await reservar(tenantId, [pedido, jid], jid.endsWith("@lid") ? null : telefoneDe(jid), false, null, null, nome);
  if (vez.espera > 0) {
    return json({ ok: false, erro: `Para não bloquear o número, mensagem para quem não escreveu hoje sai no máximo 1 a cada 2 minutos. Tente de novo em ${esperaTexto(vez.espera)}.`, espera_s: vez.espera }, 429);
  }
  let r;
  try {
    r = await evolution("POST", `/message/sendText/${encodeURIComponent(tenantId)}`, { number: jid, text: txt, delay: atraso() });
  } catch (e) {
    console.error("[whatsapp] enviar_texto:", e);
    await resultadoFila(vez.id, false, "Evolution sem resposta", true);
    return json({ ok: false, erro: FORA_DO_AR }, 503);
  }
  const evoId = r.ok ? String(((r.body?.key as Item | undefined) || {}).id || "") : "";
  if (!evoId) {
    console.error("[whatsapp] enviar_texto:", r.status, r.body);
    await resultadoFila(vez.id, false, "Evolution " + r.status, true);
    return json({ ok: false, erro: FORA_DO_AR }, 503);
  }
  await resultadoFila(vez.id, true, null, false);
  const quando = new Date().toISOString();
  const telefone = jid.endsWith("@lid") ? null : telefoneDe(jid);
  await registrar(tenantId, { jid, telefone, nome: null, evoId, direcao: "saida", tipo: "texto", texto: txt, arquivo: null, mime: null, enviadaPor: nome, quando });
  return json({ ok: true, jid, mensagem: { evo_id: evoId, criada_em: quando } });
}

// 08/12/2026 (dono escolheu o visual C da tela WhatsApp): "Foto ou arquivo do computador". Só foto (PNG, JPEG,
// WebP) e PDF, até ~5 MB; mesmo ritmo do enviar_texto (contato frio além do ritmo não manda agora).
const ARQUIVO_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf"]);
async function enviarArquivo(tenantId: string, nome: string, body: Record<string, unknown>) {
  let jid = typeof body.jid === "string" ? body.jid : "";
  const mime = typeof body.mime === "string" ? body.mime : "";
  const b64 = typeof body.base64 === "string" ? body.base64.replace(/^data:[^,]*,/, "") : "";
  const arquivo = (typeof body.nome === "string" ? body.nome : "").replace(/[\\/:*?"<>|\x00-\x1F]/g, "_").slice(0, 120) || "arquivo";
  const legenda = typeof body.legenda === "string" ? body.legenda.trim() : "";
  if (!individual(jid)) return json({ ok: false, erro: "Conversa inválida." }, 400);
  if (!ARQUIVO_MIMES.has(mime)) return json({ ok: false, erro: "Mande foto (PNG, JPG ou WebP) ou PDF." }, 400);
  if (!b64 || b64.length > 7000000 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return json({ ok: false, erro: "Arquivo grande demais (até 5 MB) ou inválido." }, 400);
  if (legenda.length > 1000) return json({ ok: false, erro: "Legenda grande demais (até 1000 letras)." }, 400);
  const destino = await jidParaEnviar(tenantId, jid);
  if (!destino.jid) return destino.resposta as Response;
  const pedido = jid;
  jid = destino.jid;
  const vez = await reservar(tenantId, [pedido, jid], jid.endsWith("@lid") ? null : telefoneDe(jid), false, null, null, nome);
  if (vez.espera > 0) {
    return json({ ok: false, erro: `Para não bloquear o número, mensagem para quem não escreveu hoje sai no máximo 1 a cada 2 minutos. Tente de novo em ${esperaTexto(vez.espera)}.`, espera_s: vez.espera }, 429);
  }
  const foto = mime.startsWith("image/");
  let r;
  try {
    r = await evolution("POST", `/message/sendMedia/${encodeURIComponent(tenantId)}`, {
      number: jid, mediatype: foto ? "image" : "document", mimetype: mime, media: b64, fileName: arquivo, caption: legenda, delay: atraso(),
    });
  } catch (e) {
    console.error("[whatsapp] enviar_arquivo:", e);
    await resultadoFila(vez.id, false, "Evolution sem resposta", true);
    return json({ ok: false, erro: FORA_DO_AR }, 503);
  }
  const evoId = r.ok ? String(((r.body?.key as Item | undefined) || {}).id || "") : "";
  if (!evoId) {
    console.error("[whatsapp] enviar_arquivo:", r.status);
    await resultadoFila(vez.id, false, "Evolution " + r.status, true);
    return json({ ok: false, erro: FORA_DO_AR }, 503);
  }
  await resultadoFila(vez.id, true, null, false);
  const quando = new Date().toISOString();
  await registrar(tenantId, { jid, telefone: jid.endsWith("@lid") ? null : telefoneDe(jid), nome: null, evoId, direcao: "saida",
    tipo: foto ? "imagem" : "documento", texto: legenda || null, arquivo: foto ? null : arquivo, mime, enviadaPor: nome, quando });
  return json({ ok: true, jid, mensagem: { evo_id: evoId, criada_em: quando } });
}

// ---------- Etapa 3: mandar a conta ----------
// CRC16-CCITT do BR Code (o mesmo de assets/js/core/pix-brcode.js): só aceita Pix copia e cola íntegro.
function pixCrc16(t: string): string {
  let crc = 0xFFFF;
  for (let i = 0; i < t.length; i++) {
    crc ^= t.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
const pixValido = (s: string) => /^000201[\x20-\x7E]{20,480}6304[0-9A-F]{4}$/.test(s) && pixCrc16(s.slice(0, -4)) === s.slice(-4);
const brl = (v: number) => "R$ " + v.toFixed(2).replace(".", ",");

// Manda, em ordem: o texto da conta, o Pix copia e cola sozinho (fácil de copiar), o QR e o rodapé. Para no
// primeiro envio que falhar (503 com quantas foram), para o cliente não receber metade fora de ordem.
type DadosConta = { texto: string; rodape: string; brcode: string; qr: string; imagem: string; legendaImagem: string; valor: number };
// Confere o pedido de conta. Devolve os dados ou a resposta de erro.
function lerConta(body: Record<string, unknown>): DadosConta | Response {
  const texto = typeof body.texto === "string" ? body.texto.trim() : "";
  const rodape = typeof body.rodape === "string" ? body.rodape.trim() : "";
  const brcode = typeof body.brcode === "string" ? body.brcode.trim() : "";
  const qr = typeof body.qr_png === "string" ? body.qr_png.replace(/^data:image\/png;base64,/, "") : "";
  const imagem = typeof body.imagem_png === "string" ? body.imagem_png.replace(/^data:image\/png;base64,/, "") : "";
  const legendaImagem = typeof body.legenda === "string" ? body.legenda.trim() : "";
  const valor = Number(body.valor);
  if (!texto || texto.length > 4096 || rodape.length > 1000) return json({ ok: false, erro: "Texto da conta inválido." }, 400);
  if (brcode && !pixValido(brcode)) return json({ ok: false, erro: "O Pix copia e cola não confere. Revise a chave, o nome e a cidade em Configurações." }, 400);
  if (qr && (qr.length > 200000 || !/^[A-Za-z0-9+/=]+$/.test(qr))) return json({ ok: false, erro: "QR do Pix inválido." }, 400);
  if (imagem && (imagem.length > 2000000 || !imagem.startsWith("iVBORw0KGgo") || !/^[A-Za-z0-9+/=]+$/.test(imagem))) return json({ ok: false, erro: "Imagem da comanda inválida." }, 400);
  if (legendaImagem.length > 1000) return json({ ok: false, erro: "Texto da conta inválido." }, 400);
  return { texto, rodape, brcode, qr, imagem, legendaImagem, valor };
}

// Manda, em ordem: o texto da conta (ou a imagem da comanda), o Pix copia e cola sozinho (fácil de copiar), o QR e o
// rodapé. Para no primeiro envio que falhar, para o cliente não receber metade fora de ordem.
async function mandarConta(tenantId: string, nome: string, jid: string, d: DadosConta): Promise<{ ok: boolean; enviadas: number }> {
  const passos: { tipo: "texto" | "imagem"; conteudo: string }[] = [d.imagem ? { tipo: "imagem", conteudo: d.imagem } : { tipo: "texto", conteudo: d.texto }];
  if (d.brcode) passos.push({ tipo: "texto", conteudo: d.brcode });
  if (d.qr && !d.imagem) passos.push({ tipo: "imagem", conteudo: d.qr });
  if (d.rodape) passos.push({ tipo: "texto", conteudo: d.rodape });
  const nomeInst = encodeURIComponent(tenantId);
  const legenda = d.imagem ? d.legendaImagem : "QR do Pix" + (Number.isFinite(d.valor) && d.valor > 0 ? " · " + brl(d.valor) : "");
  let enviadas = 0;
  for (const p of passos) {
    let r;
    try {
      r = p.tipo === "texto"
        ? await evolution("POST", `/message/sendText/${nomeInst}`, { number: jid, text: p.conteudo, delay: atraso() })
        : await evolution("POST", `/message/sendMedia/${nomeInst}`, { number: jid, mediatype: "image", mimetype: "image/png", media: p.conteudo, fileName: d.imagem ? "comanda.png" : "pix.png", caption: legenda, delay: atraso() });
    } catch (e) {
      console.error("[whatsapp] enviar_conta:", e);
      return { ok: false, enviadas };
    }
    const evoId = r.ok ? String(((r.body?.key as Item | undefined) || {}).id || "") : "";
    if (!evoId) { console.error("[whatsapp] enviar_conta:", r.status); return { ok: false, enviadas }; }
    await registrar(tenantId, {
      jid, telefone: jid.endsWith("@lid") ? null : telefoneDe(jid), nome: null, evoId, direcao: "saida",
      tipo: p.tipo, texto: p.tipo === "texto" ? p.conteudo : legenda, arquivo: null, mime: p.tipo === "imagem" ? "image/png" : null,
      enviadaPor: nome, quando: new Date().toISOString(),
    });
    enviadas++;
  }
  return { ok: true, enviadas };
}

async function enviarConta(tenantId: string, nome: string, body: Record<string, unknown>) {
  let jid = typeof body.jid === "string" ? body.jid : "";
  if (!individual(jid)) return json({ ok: false, erro: "Conversa inválida." }, 400);
  const d = lerConta(body);
  if (d instanceof Response) return d;
  const destino = await jidParaEnviar(tenantId, jid);
  if (!destino.jid) return destino.resposta as Response;
  const pedido = jid;
  jid = destino.jid;
  const memberId = typeof body.member_id === "string" && body.member_id.length <= 100 ? body.member_id : null;
  const tipoEnvio = body.envio_tipo === "liberacao" ? "liberacao" : "cobranca";
  // Reforço 06/12: contato frio além do ritmo vai para a fila e sai sozinho na vez dele.
  const vez = await reservar(tenantId, [pedido, jid], jid.endsWith("@lid") ? null : telefoneDe(jid), true,
    { ...d, envio_tipo: tipoEnvio }, memberId, nome);
  if (vez.espera > 0) return json({ ok: true, jid, na_fila: true, espera_s: vez.espera });
  const r = await mandarConta(tenantId, nome, jid, d);
  // Parte já foi: a vez fica gasta (o cliente recebeu mensagem); nada foi: a vez volta a ficar livre.
  await resultadoFila(vez.id, r.ok, r.ok ? null : "Evolution", !r.ok && r.enviadas === 0);
  if (!r.ok) return json({ ok: false, erro: FORA_DO_AR, enviadas: r.enviadas }, 503);
  return json({ ok: true, jid, enviadas: r.enviadas });
}

async function midia(tenantId: string, body: { evo_id?: unknown }, meta = false) {
  const evoId = typeof body.evo_id === "string" ? body.evo_id : "";
  if (!evoId) return json({ ok: false, erro: "Mensagem não encontrada." }, 404);
  const { data: msg, error } = await admin.from("whatsapp_mensagens").select("jid, direcao, mime")
    .eq("tenant_id", tenantId).eq("evo_id", evoId).maybeSingle();
  if (error) throw error;
  if (!msg) return json({ ok: false, erro: "Mensagem não encontrada." }, 404);
  if (meta) return await midiaViaMeta(tenantId, evoId, msg as { direcao: string; mime: string | null });
  try {
    const r = await evolution("POST", `/chat/getBase64FromMediaMessage/${encodeURIComponent(tenantId)}`, {
      message: { key: { id: evoId, remoteJid: msg.jid, fromMe: msg.direcao === "saida" } }, convertToMp4: false,
    });
    const b64 = r.ok && typeof r.body?.base64 === "string" ? r.body.base64 as string : "";
    if (!b64) {
      console.error("[whatsapp] midia:", r.status);
      return json({ ok: false, erro: "Não deu para abrir o arquivo. Veja no celular da lanchonete." }, r.status === 400 || r.status === 404 ? 404 : 503);
    }
    return json({ ok: true, base64: b64, mime: texto(r.body?.mimetype) || msg.mime || "application/octet-stream" });
  } catch (e) {
    console.error("[whatsapp] midia:", e);
    return json({ ok: false, erro: FORA_DO_AR }, 503);
  }
}

// ---------- t-wameta (09/12/2026, tarefa 4): envio pelo motor Meta ----------
// Janela de 24 h aberta (o cliente escreveu nas últimas 24 h): envio livre, como hoje; "modelo" é ignorado. Fechada: com
// "modelo" sai a mensagem de modelo (paga); sem, 409 janela_fechada. Sem ritmo/fila (reservar): a Meta controla o limite.
// Revisão final I8: função nova publicada com o banco ainda sem a migration (coluna motor ausente, 42703) = Evolution, como antes
// (sem isso tudo da Evolution dava 500). O roteiro manda aplicar a migration ANTES do deploy; isto é só a rede de segurança.
async function motorDe(tenantId: string): Promise<"evolution" | "meta"> {
  const { data, error } = await admin.from("whatsapp_instancias").select("motor").eq("tenant_id", tenantId).maybeSingle();
  if (error) {
    if (String((error as { code?: string }).code || "") === "42703" || /column .*motor.* does not exist/i.test(error.message || "")) return "evolution";
    throw error;
  }
  return data && data.motor === "meta" ? "meta" : "evolution";
}
const jidMeta = (jid: string) => /^\d{8,15}@s\.whatsapp\.net$/.test(jid);
const deBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
// Saída com erro -> resposta. 409 = o usuário precisa mudar algo (janela, modelo, limite); 400 = dados do modelo.
function respostaErroMeta(r: Extract<Saida, { ok: false }>, extra: Record<string, unknown> = {}): Response {
  if (r.erro === "dados") return json({ ok: false, erro: "Faltam dados para a mensagem pronta.", ...extra }, 400);
  if (r.erro === "imagem") return json({ ok: false, erro: "Falta a imagem da comanda para a mensagem pronta.", ...extra }, 400);
  if (r.erro === "falha") return json({ ok: false, erro: FORA_DO_AR, ...extra }, 503);
  return json({ ok: false, erro: r.erro, ...extra }, 409);
}
// "modelo" e "vars" do corpo. modelo inválido = Response 400; sem modelo = null.
function lerModelo(body: Record<string, unknown>): { modelo: NomeModelo; vars: Record<string, string> } | null | Response {
  if (body.modelo === undefined || body.modelo === null || body.modelo === "") return null;
  if (!ehModelo(body.modelo)) return json({ ok: false, erro: "Mensagem pronta desconhecida." }, 400);
  const vars: Record<string, string> = {};
  const v = body.vars && typeof body.vars === "object" ? body.vars as Record<string, unknown> : {};
  for (const k of Object.keys(v)) if (typeof v[k] === "string" || typeof v[k] === "number") vars[k] = String(v[k]);
  return { modelo: body.modelo, vars };
}

async function enviarTextoViaMeta(tenantId: string, nome: string, body: Record<string, unknown>) {
  const jid = typeof body.jid === "string" ? body.jid : "";
  const txt = typeof body.texto === "string" ? body.texto.trim() : "";
  if (!jidMeta(jid)) return json({ ok: false, erro: "Conversa inválida." }, 400);
  if (!txt || txt.length > 4096) return json({ ok: false, erro: "Escreva a mensagem (até 4096 caracteres)." }, 400);
  const m = lerModelo(body);
  if (m instanceof Response) return m;
  let r: Saida;
  if (await janelaAberta(tenantId, jid)) r = await enviarTextoMeta(tenantId, nome, jid, txt);
  else r = { ok: false, erro: "janela_fechada" };
  // Revisão final I3: o banco achava aberta mas a Meta disse 131047 (a janela já foi fechada no banco): com modelo, manda o modelo.
  if (!r.ok && r.erro === "janela_fechada" && m) r = await enviarModelo(tenantId, nome, jid, m.modelo, m.vars);
  if (!r.ok) return respostaErroMeta(r);
  return json({ ok: true, jid: r.jid, mensagem: { evo_id: r.wamid, criada_em: r.quando } });
}

async function enviarArquivoViaMeta(tenantId: string, nome: string, body: Record<string, unknown>) {
  const jid = typeof body.jid === "string" ? body.jid : "";
  const mime = typeof body.mime === "string" ? body.mime : "";
  const b64 = typeof body.base64 === "string" ? body.base64.replace(/^data:[^,]*,/, "") : "";
  const arquivo = (typeof body.nome === "string" ? body.nome : "").replace(/[\\/:*?"<>|\x00-\x1F]/g, "_").slice(0, 120) || "arquivo";
  const legenda = typeof body.legenda === "string" ? body.legenda.trim() : "";
  if (!jidMeta(jid)) return json({ ok: false, erro: "Conversa inválida." }, 400);
  if (!ARQUIVO_MIMES.has(mime)) return json({ ok: false, erro: "Mande foto (PNG, JPG ou WebP) ou PDF." }, 400);
  if (!b64 || b64.length > 7000000 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return json({ ok: false, erro: "Arquivo grande demais (até 5 MB) ou inválido." }, 400);
  if (legenda.length > 1000) return json({ ok: false, erro: "Legenda grande demais (até 1000 letras)." }, 400);
  // Arquivo solto não tem modelo: janela fechada = 409.
  if (!(await janelaAberta(tenantId, jid))) return json({ ok: false, erro: "janela_fechada" }, 409);
  const r = await enviarArquivoMeta(tenantId, nome, jid, deBase64(b64), mime, arquivo, legenda);
  if (!r.ok) return respostaErroMeta(r);
  return json({ ok: true, jid: r.jid, mensagem: { evo_id: r.wamid, criada_em: r.quando } });
}

// Conta com a janela aberta: imagem da comanda com legenda (ou o texto), Pix copia e cola, QR (se não há imagem) e rodapé,
// em ordem; para no primeiro erro, como a mandarConta da Evolution.
async function mandarContaMeta(tenantId: string, nome: string, jid: string, d: DadosConta): Promise<{ ok: true; enviadas: number; jid: string } | { ok: false; enviadas: number; erro: Extract<Saida, { ok: false }> }> {
  const passos: { tipo: "texto" | "imagem"; conteudo: string; legenda?: string; arquivo?: string }[] = [
    d.imagem ? { tipo: "imagem", conteudo: d.imagem, legenda: d.legendaImagem, arquivo: "comanda.png" } : { tipo: "texto", conteudo: d.texto }];
  if (d.brcode) passos.push({ tipo: "texto", conteudo: d.brcode });
  if (d.qr && !d.imagem) passos.push({ tipo: "imagem", conteudo: d.qr, legenda: "QR do Pix" + (Number.isFinite(d.valor) && d.valor > 0 ? " · " + brl(d.valor) : ""), arquivo: "pix.png" });
  if (d.rodape) passos.push({ tipo: "texto", conteudo: d.rodape });
  let enviadas = 0, para = jid;
  for (const p of passos) {
    const r = p.tipo === "texto" ? await enviarTextoMeta(tenantId, nome, jid, p.conteudo)
      : await enviarArquivoMeta(tenantId, nome, jid, deBase64(p.conteudo), "image/png", p.arquivo || "imagem.png", p.legenda || "");
    if (!r.ok) return { ok: false, enviadas, erro: r };
    para = r.jid;
    enviadas++;
  }
  return { ok: true, enviadas, jid: para };
}
// Revisão final I7: o botão do cobranca_link é o fim da URL de pagamento (pagar.html?c=<token>): sai do link que o app mandou.
function tokenDoLink(link: string): string {
  try {
    const u = new URL(link);
    const c = u.searchParams.get("c") || "";
    return /^[A-Za-z0-9_-]{6,200}$/.test(c) ? c : "";
  } catch { return ""; }
}

async function enviarContaViaMeta(tenantId: string, nome: string, body: Record<string, unknown>) {
  const jid = typeof body.jid === "string" ? body.jid : "";
  if (!jidMeta(jid)) return json({ ok: false, erro: "Conversa inválida." }, 400);
  const d = lerConta(body);
  if (d instanceof Response) return d;
  const m = lerModelo(body);
  if (m instanceof Response) return m;
  if (await janelaAberta(tenantId, jid)) {
    const r = await mandarContaMeta(tenantId, nome, jid, d);
    if (r.ok) return json({ ok: true, jid: r.jid, enviadas: r.enviadas });
    // Revisão final I3: a Meta disse 131047 logo no primeiro envio (nada saiu): com modelo, segue para o modelo abaixo.
    if (!(r.erro.erro === "janela_fechada" && r.enviadas === 0 && m)) return respostaErroMeta(r.erro, { enviadas: r.enviadas });
  }
  if (!m) return json({ ok: false, erro: "janela_fechada" }, 409);
  let modelo = m.modelo, vars: Record<string, string> = { ...(d.valor > 0 ? { valor: brl(d.valor) } : {}), ...(d.brcode ? { pix: d.brcode } : {}), ...m.vars };
  // Revisão final I7: os modelos de conta/cobrança pedem o Pix copia e cola. Sem ele, com o link de pagamento: cobranca_link;
  // sem nenhum dos dois, frase clara (a tela já deixa o botão desligado nesse caso).
  if ((modelo === "conta_comanda" || modelo === "cobranca_fiado" || modelo === "pix_pagamento") && !vars.pix) {
    const token = tokenDoLink(String(vars.link || ""));
    if (!token || !vars.valor) return json({ ok: false, erro: "Com a janela de 24 h fechada a conta só sai com o Pix copia e cola ou o link de pagamento. Configure a chave Pix em Configurações." }, 400);
    modelo = "cobranca_link";
    vars = { valor: vars.valor, link: token };
  }
  // Os 3 modelos de cobrança usam nome, valor e Pix; o que o app não mandar sai do próprio pedido.
  const r = await enviarModelo(tenantId, nome, jid, modelo, vars, d.imagem && modelo !== "cobranca_link" ? deBase64(d.imagem) : undefined);
  if (!r.ok) return respostaErroMeta(r);
  return json({ ok: true, jid: r.jid, enviadas: 1 });
}

async function midiaViaMeta(tenantId: string, evoId: string, msg: { direcao: string; mime: string | null }) {
  // Só a mídia de ENTRADA tem media_id em evo_id; a de saída guarda o wamid e a Meta não a devolve.
  const r = msg.direcao === "entrada" ? await midiaMeta(tenantId, evoId) : null;
  if (!r) return json({ ok: false, erro: "Não deu para abrir o arquivo. Veja no celular da lanchonete." }, 404);
  return json({ ok: true, base64: r.base64, mime: r.mime || msg.mime || "application/octet-stream" });
}

async function webhook(k: string, req: Request) {
  let corpo: { event?: string; instance?: string; data?: Record<string, unknown> } = {};
  try { corpo = await req.json(); } catch { return json({ ok: false, erro: "corpo inválido" }, 400); }
  const tenantId = typeof corpo.instance === "string" ? corpo.instance : "";
  const linha = tenantId ? await lerLinha(tenantId) : null;
  if (!linha || !k || !iguais(k, linha.webhook_segredo)) return json({ ok: false }, 401);
  // t-waconectar (R4): conexão pelo Facebook que parou no meio deixa a Evolution ligada; quem está no motor Meta não recebe da Evolution
  // (as mensagens viriam em dobro com o webhook da Meta; motorDe tolera banco sem a coluna). Responde 200 para a Evolution não repetir.
  if (await motorDe(tenantId) === "meta") return json({ ok: true, ignorado: "motor meta" });
  const evento = String(corpo.event || "").toLowerCase().replace(/_/g, ".");
  const data = corpo.data || {};
  if (evento === "messages.upsert") { await mensagensRecebidas(tenantId, corpo.data); return json({ ok: true }); }
  if (evento === "messages.update") { await situacoesMensagens(tenantId, corpo.data); return json({ ok: true }); }
  if (evento === "qrcode.updated") {
    const qr = qrDe(data);
    if (qr) await gravar(tenantId, "aguardando_qr", linha.numero, qr);
  } else if (evento === "connection.update") {
    const st = String(data.state || "");
    if (st === "open") {
      await gravar(tenantId, "conectado", numeroDe(data.wuid) || linha.numero, null);
      await marcarQueda(tenantId, null);
    } else if (st === "close") {
      const motivo = Number(data.statusReason ?? (data as { statusCode?: unknown }).statusCode);
      if (!Number.isFinite(motivo) || SAIU_DE_VERDADE.has(motivo)) {
        // Reforço 06/12: caiu estando conectado = saída que o estabelecimento não pediu (o "Desconectar" do
        // sistema grava desconectado antes de sair, então não cai aqui).
        const caiu = linha.situacao === "conectado";
        await gravar(tenantId, "desconectado", null, null);
        if (caiu) await marcarQueda(tenantId, Number.isFinite(motivo) ? motivo : 0);
      }
    }
  }
  return json({ ok: true });
}

// t-waconectar: ids públicos do app da Commandah (o navegador abre o Cadastro Incorporado com eles). Vêm dos secrets do projeto.
const metaApp = () => ({ app_id: Deno.env.get("META_APP_ID") || null, config_id: Deno.env.get("META_CONFIG_ID") || null });

async function situacao(tenantId: string, isAdmin: boolean) {
  if (!(await planoPro(tenantId))) return json({ ok: true, plano_pro: false });
  if (await motorDe(tenantId) === "meta") return await situacaoMeta(tenantId, isAdmin);
  let linha = await lerLinha(tenantId);
  let aviso: string | undefined;
  if (linha && linha.situacao !== "desconectado") {
    try {
      const r = await evolution("GET", `/instance/connectionState/${encodeURIComponent(tenantId)}`);
      const st = r.ok ? String(((r.body?.instance as Record<string, unknown>) || {}).state || "") : "";
      if (st === "open" && linha.situacao !== "conectado") await gravar(tenantId, "conectado", linha.numero, null);
      else if (st === "close" || r.status === 404) await gravar(tenantId, "desconectado", null, null);
      // Revisão final: sem webhook o QR gravado vence; esperando a leitura e com o QR velho, pede outro.
      else if (linha.situacao === "aguardando_qr" && Date.now() - new Date(linha.atualizado_em).getTime() > QR_VELHO_MS) {
        const c = await evolution("GET", `/instance/connect/${encodeURIComponent(tenantId)}`);
        const qr = c.ok ? qrDe(c.body) : null;
        if (qr) await gravar(tenantId, "aguardando_qr", linha.numero, qr);
      }
      linha = await lerLinha(tenantId);
    } catch (e) {
      console.error("[whatsapp] connectionState:", e);
      aviso = FORA_DO_AR;
    }
  }
  return json({
    ok: true, plano_pro: true, pode_conectar: isAdmin,
    situacao: linha ? linha.situacao : "desconectado",
    numero: linha ? linha.numero : null,
    qr: linha && linha.situacao === "aguardando_qr" ? linha.qr : null,
    meta_app: metaApp(),
    ...(aviso ? { aviso } : {}),
  });
}

// ---------- t-wameta (09/12/2026, tarefa 5): situação do número da Meta, custo do mês e limite ----------
// Situação no motor Meta: número, nome, qualidade, limite diário e modelos. Administrador/dono recebem o custo completo; o caixa
// só { travado, perto } (o valor do gasto e do limite é assunto do administrador).
async function situacaoMeta(tenantId: string, isAdmin: boolean) {
  const { data, error } = await admin.from("whatsapp_instancias")
    .select("meta_numero_exibido, meta_nome_exibido, meta_qualidade, meta_limite_diario, meta_jeito, meta_desconectado_em, meta_desconectado_motivo, meta_ultimo_eco_em").eq("tenant_id", tenantId).maybeSingle();
  if (error) throw error;
  // Revisão final D2: erro ao ler o custo não derruba a situação inteira: custo null e a tela avisa.
  let c: Awaited<ReturnType<typeof custoMes>> | null = null;
  try { c = await custoMes(tenantId); } catch (e) { console.error("[whatsapp] custo do mês:", (e as Error).message); }
  return json({
    ok: true, plano_pro: true, pode_conectar: isAdmin, motor: "meta", situacao: "conectado", meta_app: metaApp(),
    numero: data?.meta_numero_exibido ?? null, nome: data?.meta_nome_exibido ?? null,
    qualidade: data?.meta_qualidade ?? null, limite_diario: data?.meta_limite_diario ?? null,
    // t-waconectar: a tela mostra o botão Conectar só fora do jeito "conectar" e as faixas de desconexão e de inatividade (só leitura).
    meta_jeito: data?.meta_jeito ?? null, meta_desconectado_em: data?.meta_desconectado_em ?? null,
    meta_desconectado_motivo: data?.meta_desconectado_motivo ?? null, meta_ultimo_eco_em: data?.meta_ultimo_eco_em ?? null,
    modelos: await situacaoModelos(tenantId),
    custo: !c ? null : isAdmin ? c : { travado: c.travado, perto: c.perto },
  });
}

// Último dia do mês corrente em Brasília (AAAA-MM-DD): vale até o fim desse dia.
function ultimoDiaDoMes(): string {
  const [a, m] = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

// { limite?: número >= 0 | null (sem limite), destravar_mes?: true }. Cada mudança entra no audit_log (quem, o quê).
async function limiteSalvar(tenantId: string, nome: string, body: Record<string, unknown>) {
  if (await motorDe(tenantId) !== "meta") return json({ ok: false, erro: "O limite vale só para o WhatsApp oficial (Meta)." }, 409);
  const temLimite = Object.prototype.hasOwnProperty.call(body, "limite");
  const destravar = body.destravar_mes === true;
  if (!temLimite && !destravar) return json({ ok: false, erro: "Informe o limite ou destrave o mês." }, 400);
  const mudar: Record<string, unknown> = {};
  let limite: number | null | undefined;
  if (temLimite) {
    const v = body.limite;
    if (v === null) limite = null;
    else if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100000) limite = Math.round(v * 100) / 100;
    else return json({ ok: false, erro: "Limite inválido (um valor de 0 a 100000, ou vazio para sem limite)." }, 400);
    mudar.limite_mes = limite;
  }
  if (destravar) mudar.destravado_ate = ultimoDiaDoMes();
  const { error } = await admin.from("whatsapp_instancias").update(mudar).eq("tenant_id", tenantId);
  if (error) throw error;
  const acoes: string[] = [];
  if (temLimite) acoes.push(limite === null ? "limite do mês removido" : `limite do mês alterado para R$ ${limite!.toFixed(2).replace(".", ",")}`);
  if (destravar) acoes.push(`mês destravado até ${mudar.destravado_ate}`);
  const { error: e2 } = await admin.from("audit_log").insert({
    tenant_id: tenantId, actor_name: nome, entity: "whatsapp", entity_id: null,
    action: "WhatsApp oficial: " + acoes.join("; "), meta: { limite: temLimite ? limite : undefined, destravar_mes: destravar || undefined },
  });
  if (e2) console.error("[whatsapp] audit_log limite:", e2.message);
  return json({ ok: true, custo: await custoDetalhe(tenantId) });
}

async function conectar(tenantId: string) {
  const { data: segredo, error } = await admin.rpc("whatsapp_instancia_preparar", { p_tenant: tenantId });
  if (error || !segredo) throw error || new Error("sem segredo");
  const nome = encodeURIComponent(tenantId);
  try {
    let r = await evolution("POST", "/instance/create", {
      instanceName: tenantId, qrcode: true, integration: "WHATSAPP-BAILEYS",
      webhook: { enabled: true, url: `${WEBHOOK_URL}?k=${segredo}`, events: EVENTOS },
    });
    let qr = r.ok ? qrDe(r.body) : null;
    // Instância já existe na Evolution (conectou antes ou a tela foi aberta de novo): só pede QR novo.
    // A Evolution real (v2.3.8, conferido no VPS em 25/11) não devolve o QR no create: ele vem no connect.
    if (!r.ok && (r.status === 403 || r.status === 409) || (r.ok && !qr)) {
      r = await evolution("GET", `/instance/connect/${nome}`);
      qr = r.ok ? qrDe(r.body) : null;
    }
    if (!r.ok) { console.error("[whatsapp] conectar:", r.status, r.body); return json({ ok: false, erro: FORA_DO_AR }, 503); }
    const linha = await lerLinha(tenantId);
    await gravar(tenantId, "aguardando_qr", linha ? linha.numero : null, qr);
    return json({ ok: true, situacao: "aguardando_qr", qr });
  } catch (e) {
    console.error("[whatsapp] conectar:", e);
    return json({ ok: false, erro: FORA_DO_AR }, 503);
  }
}

async function desconectar(tenantId: string) {
  const nome = encodeURIComponent(tenantId);
  // Reforço 06/12: grava antes de sair, para o webhook do logout não virar "caiu" (aviso de queda).
  if (await lerLinha(tenantId)) { await gravar(tenantId, "desconectado", null, null); await marcarQueda(tenantId, null); }
  try {
    const sair = await evolution("DELETE", `/instance/logout/${nome}`);
    const apagar = await evolution("DELETE", `/instance/delete/${nome}`);
    // 404 = a Evolution já não tem a instância: para o Commandah, desconectado do mesmo jeito.
    if ((!sair.ok && sair.status !== 404 && sair.status !== 400) || (!apagar.ok && apagar.status !== 404)) {
      console.error("[whatsapp] desconectar:", sair.status, apagar.status);
      return json({ ok: false, erro: FORA_DO_AR }, 503);
    }
  } catch (e) {
    console.error("[whatsapp] desconectar:", e);
    return json({ ok: false, erro: FORA_DO_AR }, 503);
  }
  if (await lerLinha(tenantId)) await gravar(tenantId, "desconectado", null, null);
  return json({ ok: true, situacao: "desconectado" });
}

// t-waconectar, etapa 8 do meta_conectar: a instância da Evolution sai (mesma rotina da ação desconectar). Sem instância ligada, nada a fazer.
async function desligarEvolution(tenantId: string) {
  const l = await lerLinha(tenantId);
  if (!l || l.situacao === "desconectado") return;
  const r = await desconectar(tenantId);
  if (!r.ok) throw new Error("Evolution respondeu " + r.status);
}

// Centro de controle (27/11): manda os avisos da fila pela instância da plataforma. Os avisos vêm reservados pelo banco
// (controle_avisos_pegar: duas rodadas não pegam o mesmo; já conta a tentativa; vale 30 min; no máximo 3 tentativas).
async function alertasEnviar() {
  if (!PLATAFORMA_INSTANCIA) return json({ ok: true, enviados: 0, falhas: 0, erro: "instancia" });
  const { data, error } = await admin.rpc("controle_avisos_pegar", { p_n: 50 });
  if (error) throw error;
  let enviados = 0, falhas = 0;
  for (const a of (data || []) as { id: string; para: string; texto: string }[]) {
    const dig = String(a.para || "").replace(/\D/g, "");
    const numero = dig.length <= 11 ? "55" + dig : dig;
    let r: { ok: boolean; status: number } = { ok: false, status: 0 };
    try { r = await evolution("POST", `/message/sendText/${encodeURIComponent(PLATAFORMA_INSTANCIA)}`, { number: numero, text: a.texto }); }
    catch (e) { r = { ok: false, status: 0 }; console.error("[whatsapp] alerta:", e); }
    if (r.ok) {
      enviados++;
      await admin.from("controle_avisos").update({ enviado_em: new Date().toISOString(), erro: null }).eq("id", a.id);
    } else {
      falhas++;
      await admin.from("controle_avisos").update({ erro: "Evolution " + (r.status || "sem resposta") }).eq("id", a.id);
    }
  }
  return json({ ok: true, enviados, falhas });
}

// ---------- Recebimentos etapa 2: fila de mensagens das cobranças ----------
// t-wameta (tarefa 6): uma mensagem da fila no motor Meta. 'cliente' = pagamento_recebido; 'lote' = cobranca_link (botão com o
// token público); 'admin' = não sai (aviso fica no sistema, lido por cobranca_avisos_admin). Sem gastar tentativa:
// limite do mês volta amanhã 08:00 (Brasília); a Meta pedindo para esperar (130429 vazão, 131056 par empresa/cliente; revisão
// final I4) volta em 5 min. Nos dois casos o resto do mesmo estabelecimento nesta rodada também espera (nada conta como enviado).
// Revisão final D3: o adiamento nunca passa da validade da mensagem (24 h; lote 72 h). Sem tempo para mais uma tentativa, a
// mensagem é encerrada (tentativas = 10) e fica um aviso ao administrador (Avisos de recebimento): nada vence calado.
// Devolve "ok" | "falha" | "ignorada" (sem efeito nos contadores).
const amanha8h = () => {
  const dia = new Date(Date.now() + 24 * 3600 * 1000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return new Date(`${dia}T08:00:00-03:00`).getTime();
};
const ESPERA_META_MS = 5 * 60_000;
type MsgFila = { id: number; tenant_id: string; cobranca_id: string | null; tipo: string; destino: string; texto: string; criada_em: string };
async function entregarCobrancaMeta(m: MsgFila, numero: string, limiteHit: Map<string, { motivo: string; ate: number }>): Promise<"ok" | "falha" | "ignorada"> {
  const resultado = async (ok: boolean, falha: string | null, conta = true) => {
    const { error: e } = await admin.rpc("cobranca_mensagem_resultado", { p_id: m.id, p_ok: ok, p_falha: falha, p_conta: conta });
    if (e) console.error("[whatsapp] mensagens_cobranca resultado:", e.message);
  };
  const adiar = async (motivo: string, ate: number) => {
    const vence = Date.parse(m.criada_em) + (m.tipo === "lote" ? 72 : 24) * 3600_000 - 5 * 60_000;
    if (Number.isFinite(vence) && Math.min(ate, vence) <= Date.now() + 60_000) {
      // Não dá mais tempo: encerra e avisa o administrador (aviso só no sistema: enviada_em + falha 'no_sistema', a fila não o pega).
      const { error: e } = await admin.from("cobranca_mensagens").update({ falha: ("Venceu sem sair: " + motivo).slice(0, 200), tentativas: 10 }).eq("id", m.id);
      if (e) console.error("[whatsapp] mensagens_cobranca vencer:", e.message);
      const { error: e2 } = await admin.from("cobranca_mensagens").insert({ tenant_id: m.tenant_id, cobranca_id: m.cobranca_id, tipo: "admin", destino: m.destino,
        texto: `WhatsApp: a mensagem ${m.tipo === "lote" ? "de cobrança" : "de pagamento recebido"} para o número ${m.destino} não saiu (${motivo.split(":")[0]}) e venceu. Confira em Financeiro › Cobranças.`.slice(0, 1000),
        enviada_em: new Date().toISOString(), falha: "no_sistema" });
      if (e2) console.error("[whatsapp] mensagens_cobranca aviso de vencida:", e2.message);
      return;
    }
    const quando = new Date(Number.isFinite(vence) ? Math.min(ate, vence) : ate).toISOString();
    const { error: e } = await admin.from("cobranca_mensagens").update({ falha: motivo, proxima_em: quando }).eq("id", m.id);
    if (e) { console.error("[whatsapp] mensagens_cobranca adiar:", e.message); await resultado(false, motivo, false); }
  };
  if (m.tipo === "admin") {
    const { error: e } = await admin.from("cobranca_mensagens").update({ enviada_em: new Date().toISOString(), falha: "no_sistema" }).eq("id", m.id);
    if (e) console.error("[whatsapp] mensagens_cobranca admin:", e.message);
    return "ignorada";
  }
  const parado = limiteHit.get(m.tenant_id);
  if (parado) { await adiar(parado.motivo, parado.ate); return "falha"; }
  const { data: c, error: ec } = m.cobranca_id
    ? await admin.from("cobrancas").select("valor_centavos, valor_pago_centavos, token_publico, origem, origem_id").eq("id", m.cobranca_id).eq("tenant_id", m.tenant_id).maybeSingle()
    : { data: null, error: null };
  if (ec) { console.error("[whatsapp] mensagens_cobranca cobrança:", ec.message); await resultado(false, "Banco", false); return "falha"; }
  if (!c) { await resultado(false, "Cobrança não encontrada"); return "falha"; }
  const centavos = m.tipo === "cliente" ? Number(c.valor_pago_centavos ?? c.valor_centavos) : Number(c.valor_centavos);
  const { data: valor, error: ev } = await admin.rpc("cobranca_reais", { p_centavos: centavos });
  if (ev || typeof valor !== "string") { console.error("[whatsapp] mensagens_cobranca valor:", ev && ev.message); await resultado(false, "Banco", false); return "falha"; }
  const jid = numero + "@s.whatsapp.net";
  let s: Saida;
  try {
    if (m.tipo === "lote") {
      if (!c.token_publico) { await resultado(false, "Sem link de pagamento"); return "falha"; }
      s = await enviarModelo(m.tenant_id, "Cobrança", jid, "cobranca_link", { valor, link: String(c.token_publico) });
    } else {
      let nome = "cliente";
      if (c.origem === "fiado") {
        const { data: mb } = await admin.from("members").select("name").eq("id", c.origem_id).eq("tenant_id", m.tenant_id).maybeSingle();
        if (mb && mb.name) nome = String(mb.name).split(" ")[0];
      }
      s = await enviarModelo(m.tenant_id, "Cobrança", jid, "pagamento_recebido", { nome, valor, forma: "Pix" });
    }
  } catch (e) { console.error("[whatsapp] mensagens_cobranca meta:", (e as Error).name); await resultado(false, "Meta sem resposta"); return "falha"; }
  if (s.ok) { await resultado(true, null); return "ok"; }
  if (s.erro === "limite_meta" || s.erro === "limite_mes") {
    const p = s.erro === "limite_meta" ? { motivo: "Meta pediu para esperar: tenta de novo em 5 min", ate: Date.now() + ESPERA_META_MS }
      : { motivo: "Limite do mês do WhatsApp: volta amanhã às 8h", ate: amanha8h() };
    limiteHit.set(m.tenant_id, p);
    await adiar(p.motivo, p.ate);
  } else if (s.erro === "modelo_pendente") await resultado(false, "Modelo do WhatsApp ainda em análise na Meta", false); // sem gastar tentativa; volta em 30 min
  else await resultado(false, "Meta: " + s.erro);
  return "falha";
}

// Revisão final C1: as linhas vêm RESERVADAS (cobranca_mensagens_reservar: proxima_em = agora + 5 min, for update skip locked),
// então duas rodadas do agendamento (todo minuto) nunca pegam a mesma mensagem, mesmo com a Meta lenta. Toda saída abaixo grava
// proxima_em de novo; a rodada para de pegar linha nova depois de ~45 s e devolve as que sobraram para a próxima.
const TETO_RODADA_MS = 45_000;
async function mensagensCobranca() {
  const inicio = Date.now();
  const { data, error } = await admin.rpc("cobranca_mensagens_reservar", { p_limite: 50 });
  if (error) throw error;
  let enviadas = 0, falhas = 0;
  const pro = new Map<string, boolean>();
  const motores = new Map<string, "evolution" | "meta">();
  // Meta: tenant que bateu no limite (do mês ou a Meta pediu para esperar) nesta rodada: o resto dele nem é tentado.
  const limiteHit = new Map<string, { motivo: string; ate: number }>();
  const linhas = (data || []) as MsgFila[];
  for (let i = 0; i < linhas.length; i++) {
    const m = linhas[i];
    if (Date.now() - inicio > TETO_RODADA_MS) {
      const resto = linhas.slice(i).map((x) => x.id);
      const { error: e } = await admin.from("cobranca_mensagens").update({ proxima_em: new Date().toISOString() }).in("id", resto).is("enviada_em", null);
      if (e) console.error("[whatsapp] mensagens_cobranca devolver:", e.message); // sem devolver, voltam sozinhas em 5 min
      break;
    }
    const resultado = async (ok: boolean, falha: string | null, conta = true) => {
      const { error: e } = await admin.rpc("cobranca_mensagem_resultado", { p_id: m.id, p_ok: ok, p_falha: falha, p_conta: conta });
      if (e) console.error("[whatsapp] mensagens_cobranca resultado:", e.message);
    };
    if (!pro.has(m.tenant_id)) pro.set(m.tenant_id, await planoPro(m.tenant_id).catch(() => false));
    // Revisão final I3: sem Pro não é falha da mensagem: não gasta tentativa (sai quando o Pro for ligado, até 24 h).
    if (!pro.get(m.tenant_id)) { falhas++; await resultado(false, "Sem o plano Pro do WhatsApp", false); continue; }
    const digitos = String(m.destino || "").replace(/\D/g, "");
    const numero = digitos.length <= 11 ? "55" + digitos : digitos;
    // t-wameta (tarefa 6): motor Meta entrega por modelo (sem ritmo da Evolution: a Meta controla o limite).
    if (!motores.has(m.tenant_id)) motores.set(m.tenant_id, await motorDe(m.tenant_id).catch(() => "evolution" as const));
    if (motores.get(m.tenant_id) === "meta") {
      const r = await entregarCobrancaMeta(m, numero, limiteHit);
      if (r === "ok") enviadas++; else if (r === "falha") falhas++;
      continue;
    }
    // Reforço 06/12: contato frio além do ritmo espera a vez (não gasta tentativa; volta em 30 min).
    const vez = await reservar(m.tenant_id, [numero + "@s.whatsapp.net"], numero, false);
    // 06/12 (Cobrar todos pela fila): volta exatamente na vez (antes, 30 min: com várias na espera saía só 1 a cada 30 min).
    if (vez.espera > 0) {
      falhas++;
      const { error: e } = await admin.from("cobranca_mensagens")
        .update({ falha: "Aguardando a vez (limite para não bloquear o número)", proxima_em: new Date(Date.now() + vez.espera * 1000).toISOString() })
        .eq("id", m.id);
      if (e) { console.error("[whatsapp] mensagens_cobranca vez:", e.message); await resultado(false, "Aguardando a vez (limite para não bloquear o número)", false); }
      continue;
    }
    let r;
    try { r = await evolution("POST", `/message/sendText/${encodeURIComponent(m.tenant_id)}`, { number: numero, text: m.texto, delay: atraso() }); }
    catch (e) { r = { ok: false, status: 0, body: null }; console.error("[whatsapp] mensagens_cobranca:", e); }
    await resultadoFila(vez.id, r.ok, r.ok ? null : "Evolution", !r.ok);
    if (r.ok) { enviadas++; await resultado(true, null); }
    else { falhas++; await resultado(false, "Evolution " + (r.status || "sem resposta")); }
  }
  const fila = await filaEnviar(pro);
  return json({ ok: true, enviadas, falhas, fila });
}

// Reforço 06/12: entrega as contas da fila que chegaram na vez. Falha tenta de novo em 5 min (até 3 vezes); na
// última, a de um cliente vai para a lista "Não enviadas" (whatsapp_envios) para o caixa ver.
async function filaEnviar(pro: Map<string, boolean>) {
  const { data, error } = await admin.rpc("whatsapp_fila_pegar", { p_n: 3 });
  if (error) { console.error("[whatsapp] fila pegar:", error.message); return { enviadas: 0, falhas: 0 }; }
  let enviadas = 0, falhas = 0;
  for (const f of (data || []) as { id: number; tenant_id: string; jid: string; member_id: string | null; corpo: Record<string, unknown> | null; criada_por: string | null }[]) {
    if (!pro.has(f.tenant_id)) pro.set(f.tenant_id, await planoPro(f.tenant_id).catch(() => false));
    const d = f.corpo ? lerConta(f.corpo) : null;
    let ok = false, erro = "Sem o plano Pro do WhatsApp";
    if (!d || d instanceof Response) erro = "Conta inválida na fila";
    else if (pro.get(f.tenant_id)) {
      const r = await mandarConta(f.tenant_id, f.criada_por || "Fila do WhatsApp", f.jid, d);
      ok = r.ok; erro = r.enviadas ? "Parte da conta foi; confira a conversa" : "WhatsApp fora do ar ou desconectado";
      // Parte já foi: não manda de novo (o cliente receberia em dobro).
      if (!r.ok && r.enviadas) { await admin.from("whatsapp_fila").update({ tentativas: 3 }).eq("id", f.id); }
    }
    const sit = await resultadoFila(f.id, ok, ok ? null : erro, false);
    if (ok) { enviadas++; continue; }
    falhas++;
    if (sit === "falhou" && f.member_id) {
      const tipo = f.corpo && f.corpo.envio_tipo === "liberacao" ? "liberacao" : "cobranca";
      const { error: e } = await admin.from("whatsapp_envios").insert({ tenant_id: f.tenant_id, member_id: f.member_id, tipo, motivo: "Não saiu da fila do WhatsApp: " + erro, criada_por: f.criada_por });
      if (e) console.error("[whatsapp] fila não enviada:", e.message);
    }
  }
  return { enviadas, falhas };
}

Deno.serve(comCors(async (req) => {
  // t-wameta: webhook da Meta (GET de verificação e POST assinado), antes do caminho da Evolution. Erro = 500 para a Meta repetir.
  const metaTenant = new URL(req.url).searchParams.get("meta");
  if (metaTenant !== null) {
    // t-waconectar: ?meta=app é o webhook único do app da Commandah (todos os números); outro valor continua sendo o estabelecimento.
    try { return await (metaTenant === "app" ? webhookMetaApp(req) : webhookMeta(metaTenant, req)); } catch (e) {
      console.error("[whatsapp] webhook meta:", e);
      return json({ ok: false, erro: "Erro no servidor do WhatsApp." }, 500);
    }
  }
  if (req.method !== "POST") return json({ ok: false, erro: "método" }, 405);
  try {
    const k = new URL(req.url).searchParams.get("k");
    if (k !== null) return await webhook(k, req);
    // Centro de controle: só o agendamento sabe o segredo (secret vazio = fechado). Vem antes do JWT.
    if (req.headers.get("x-segredo") !== null) {
      const seg = req.headers.get("x-segredo") || "";
      let b: { action?: string } = {};
      try { b = await req.json(); } catch { /* corpo vazio */ }
      // t-rec2: cada agendamento tem o seu segredo; o do controle não abre a fila das cobranças.
      // t-wameta: conferência diária do custo na Meta (pg_cron whatsapp-custo-conferir), mesmo segredo das cobranças.
      if (b.action === "custo_conferir") {
        if (!COBRANCA_SEGREDO || !iguais(seg, COBRANCA_SEGREDO)) return json({ ok: false, erro: "Não autorizado." }, 401);
        return json({ ok: true, ...(await conferirCustoOntem()) });
      }
      if (b.action === "mensagens_cobranca") {
        if (!COBRANCA_SEGREDO || !iguais(seg, COBRANCA_SEGREDO)) return json({ ok: false, erro: "Não autorizado." }, 401);
        return await mensagensCobranca();
      }
      if (!CONTROLE_SEGREDO || !iguais(seg, CONTROLE_SEGREDO)) return json({ ok: false, erro: "Não autorizado." }, 401);
      if (b.action === "alertas_enviar") return await alertasEnviar();
      return json({ ok: false, erro: "ação desconhecida" }, 400);
    }
    const quem = await caller(req);
    if (!quem) return json({ ok: false, erro: "Entre de novo no Commandah." }, 401);
    let body: { action?: string; jid?: unknown; texto?: unknown; evo_id?: unknown } = {};
    try { body = await req.json(); } catch { /* corpo vazio */ }
    if (body.action === "situacao") return await situacao(quem.tenantId, quem.isAdmin);
    if (body.action === "enviar_texto" || body.action === "midia" || body.action === "enviar_conta" || body.action === "enviar_arquivo") {
      if (!(await planoPro(quem.tenantId))) return json({ ok: false, erro: "Plano Pro" }, 402);
      // t-wameta: estabelecimento no motor Meta vai por outro caminho (janela, modelos, sem ritmo). Evolution: como sempre.
      if (await motorDe(quem.tenantId) === "meta") {
        const b = body as Record<string, unknown>;
        if (body.action === "enviar_conta") return await enviarContaViaMeta(quem.tenantId, quem.nome, b);
        if (body.action === "enviar_arquivo") return await enviarArquivoViaMeta(quem.tenantId, quem.nome, b);
        return body.action === "enviar_texto" ? await enviarTextoViaMeta(quem.tenantId, quem.nome, b) : await midia(quem.tenantId, body, true);
      }
      if (body.action === "enviar_conta") return await enviarConta(quem.tenantId, quem.nome, body as Record<string, unknown>);
      if (body.action === "enviar_arquivo") return await enviarArquivo(quem.tenantId, quem.nome, body as Record<string, unknown>);
      return body.action === "enviar_texto" ? await enviarTexto(quem.tenantId, quem.nome, body) : await midia(quem.tenantId, body);
    }
    if (body.action === "custo" || body.action === "limite_salvar") {
      if (!quem.isAdmin) return json({ ok: false, erro: "Só o administrador vê o custo e muda o limite do WhatsApp." }, 403);
      if (!(await planoPro(quem.tenantId))) return json({ ok: false, erro: "Plano Pro" }, 402);
      return body.action === "custo" ? json({ ok: true, ...(await custoDetalhe(quem.tenantId)) }) : await limiteSalvar(quem.tenantId, quem.nome, body as Record<string, unknown>);
    }
    if (body.action === "meta_conectar") {
      if (!quem.isAdmin) return json({ ok: false, erro: "Só o administrador conecta o WhatsApp." }, 403);
      if (!(await planoPro(quem.tenantId))) return json({ ok: false, erro: "Plano Pro" }, 402);
      return await metaConectar(quem.tenantId, quem.nome, body as Record<string, unknown>, desligarEvolution);
    }
    if (body.action === "conectar" || body.action === "desconectar") {
      if (!quem.isAdmin) return json({ ok: false, erro: "Só o administrador conecta ou desconecta o WhatsApp." }, 403);
      if (!(await planoPro(quem.tenantId))) return json({ ok: false, erro: "Plano Pro" }, 402);
      // Revisão final (minor): no motor Meta não há QR nem instância da Evolution; a troca de motor é pelo roteiro da virada.
      if (await motorDe(quem.tenantId) === "meta") return json({ ok: false, erro: "Este número está na API oficial da Meta: não precisa conectar nem desconectar aqui." }, 409);
      return body.action === "conectar" ? await conectar(quem.tenantId) : await desconectar(quem.tenantId);
    }
    return json({ ok: false, erro: "ação desconhecida" }, 400);
  } catch (e) {
    console.error("[whatsapp] erro:", e);
    return json({ ok: false, erro: "Erro no servidor do WhatsApp." }, 500);
  }
}));
