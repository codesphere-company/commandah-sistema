// WhatsApp oficial, "Conectar com o Facebook" (15/12/2026, t-waconectar, tarefa 2): ação meta_conectar.
// O navegador entrega o code do Cadastro Incorporado (Embedded Signup) + waba_id + phone_number_id; aqui o Commandah troca o code
// pelo token e faz o resto, em etapas que podem ser repetidas ("Tentar de novo"):
//   1 token (code -> access_token, uma vez só: o code só vale uma vez)   2 número (nome, qualidade, celular junto?)
//   3 webhooks (subscribed_apps)   4 contatos (smb_app_data smb_app_state_sync)   5 histórico (smb_app_data history)
//   6 modelos (os 10, só os que faltam)   7 gravar (token no Vault + motor Meta; vem logo depois da 1, para as etapas seguintes
//   usarem credenciais(); meta_conectado_em só é marcado no fim, quando tudo deu certo)   8 evolution (desliga a instância antiga;
//   roda logo depois dos webhooks, sem depender dos modelos; falha só vai para o log).
// Coexistência: NUNCA chamar POST /<phone>/register. smb_app_data é uma vez por tipo (a Meta recusa a segunda).
// Token só no Vault e no cabeçalho Authorization; nunca em log nem em resposta.
import { createClient } from "npm:@supabase/supabase-js@2.117.0";
import { credenciais, limparCache, graph, graphUrl, lista, obj, txt, MODELOS, VARIAVEIS, type Cred, type Graph, type Item, type NomeModelo } from "./meta.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

export type Passo = "dados" | "token" | "numero" | "webhooks" | "contatos" | "historico" | "modelos" | "gravar" | "evolution";
export type SituacaoConectar = {
  numero: string; nome: string; celular_junto: boolean;
  contatos: "pedido" | "ok" | "falhou"; historico: number | "recusado" | "pedido" | "falhou";
  modelos: { aprovados: number; em_analise: number; recusados: number }; cartao_ok: boolean | null;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const JA_PEDIDO = 2593108; // a Meta já recebeu esse pedido de sincronia (conta como feito)
const HISTORICO_RECUSADO = 2593109; // o dono do número não aceitou compartilhar o histórico (na hora de conectar, no celular)
const URL_COBRANCA = "https://app.commandah.com.br/pagar?c={{1}}";

// ---------- modelos: texto de cada um dos 10 (a Meta não aceita variável no começo nem no fim do corpo) ----------
type Texto = { corpo: string; exemplos: string[]; imagem?: boolean };
const TEXTOS: Record<NomeModelo, Texto> = {
  conta_comanda: { imagem: true, corpo: "Olá, {{1}}! O valor da sua conta é {{2}}. Para pagar pelo Pix, copie o código abaixo e cole no app do seu banco: {{3}} Obrigado pela visita!", exemplos: ["Maria", "R$ 45,00", "00020126580014br.gov.bcb.pix"] },
  cobranca_fiado: { imagem: true, corpo: "Olá, {{1}}! Passando para lembrar do valor em aberto: {{2}}. Para pagar pelo Pix, copie o código abaixo e cole no app do seu banco: {{3}} Qualquer dúvida, é só responder esta mensagem.", exemplos: ["Maria", "R$ 45,00", "00020126580014br.gov.bcb.pix"] },
  pix_pagamento: { corpo: "Olá, {{1}}! O valor do seu Pix é {{2}}. Copie o código abaixo e cole no app do seu banco: {{3}} Obrigado!", exemplos: ["Maria", "R$ 45,00", "00020126580014br.gov.bcb.pix"] },
  nota_fiscal: { corpo: "Sua nota fiscal de {{1}} está pronta. Para ver, acesse: {{2}} Obrigado pela preferência!", exemplos: ["15/12/2026", "https://www.sefaz.pr.gov.br/nota"] },
  extrato_mes: { corpo: "Olá, {{1}}! Seu extrato de {{2}}: {{3}} compras, total de {{4}}. Obrigado pela preferência!", exemplos: ["Maria", "dezembro", "8", "R$ 120,00"] },
  cardapio_link: { corpo: "Veja o nosso cardápio e faça o seu pedido: {{1}} Qualquer dúvida, é só responder esta mensagem.", exemplos: ["https://app.commandah.com.br/cardapio"] },
  cobranca_link: { corpo: "Você tem uma cobrança de {{1}}. Toque no botão abaixo para pagar.", exemplos: ["R$ 45,00"] },
  consumo_liberado: { corpo: "Olá, {{1}}! Seu consumo foi liberado. Bom proveito!", exemplos: ["Maria"] },
  pagamento_recebido: { corpo: "Olá, {{1}}! Recebemos o seu pagamento de {{2}} ({{3}}). Obrigado!", exemplos: ["Maria", "R$ 45,00", "Pix"] },
  codigo_acesso: { corpo: "", exemplos: [] },
};
// PNG 1x1 só para a Meta ter um exemplo do cabeçalho de imagem (o modelo real leva a comanda de cada cliente).
const PNG_EXEMPLO = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

function corpoModelo(nome: NomeModelo, handle: string | null): Item {
  const def = VARIAVEIS[nome], t = TEXTOS[nome];
  const components: Item[] = [];
  if (def.categoria === "authentication") {
    components.push({ type: "BODY", add_security_recommendation: true }, { type: "FOOTER", code_expiration_minutes: 10 },
      { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE", text: "Copiar código" }] });
  } else {
    if (t.imagem && handle) components.push({ type: "HEADER", format: "IMAGE", example: { header_handle: [handle] } });
    components.push({ type: "BODY", text: t.corpo, example: { body_text: [t.exemplos] } });
    if (def.botao) components.push({ type: "BUTTONS", buttons: [{ type: "URL", text: "Pagar agora", url: URL_COBRANCA, example: [URL_COBRANCA.replace("{{1}}", "abc123")] }] });
  }
  return { name: nome, language: "pt_BR", category: def.categoria.toUpperCase(), components };
}

// Exemplo de imagem para o cabeçalho (upload retomável da Graph: /<app>/uploads e /<sessão>). null = não deu: conta_comanda e
// cobranca_fiado NÃO são criados (sem cabeçalho de imagem o envio com a comanda seria recusado) e o passo "modelos" falha.
async function handleImagem(cred: Cred): Promise<string | null> {
  const app = Deno.env.get("META_APP_ID") || "";
  if (!app) return null;
  const a = await graph(cred, "POST", `/${encodeURIComponent(app)}/uploads?file_length=${PNG_EXEMPLO.length}&file_type=image%2Fpng`);
  const id = a.ok ? txt(a.body.id) : null;
  if (!id) return null;
  try {
    const r = await fetch(graphUrl() + "/" + id, { method: "POST", headers: { Authorization: `Bearer ${cred.token}`, file_offset: "0" }, body: PNG_EXEMPLO, signal: AbortSignal.timeout(10000) });
    const b = obj(await r.json().catch(() => ({})));
    return r.ok ? txt(b.h) : null;
  } catch (e) {
    console.error("[whatsapp] conectar: upload do exemplo:", (e as Error).name);
    return null;
  }
}

// ---------- etapas ----------
// code -> token. Sem Authorization (o client_secret do app vai na consulta; nunca vai para o log).
// usado = a Meta disse que o code já foi usado (code 100, subcode 36009): a tela repetiu o pedido depois de uma falha mais adiante.
async function trocarCodigo(code: string): Promise<{ token: string | null; usado: boolean }> {
  const id = Deno.env.get("META_APP_ID") || "", segredo = Deno.env.get("META_APP_SECRET") || "";
  if (!id || !segredo) { console.error("[whatsapp] conectar: META_APP_ID/META_APP_SECRET não configurados"); return { token: null, usado: false }; }
  try {
    const q = new URLSearchParams({ client_id: id, client_secret: segredo, code });
    const r = await fetch(`${graphUrl()}/oauth/access_token?${q}`, { signal: AbortSignal.timeout(10000) });
    const b = obj(await r.json().catch(() => ({})));
    if (!r.ok) {
      const e = obj(b.error);
      console.error("[whatsapp] conectar: troca do code: Graph", r.status, "code", Number(e.code) || "?");
      return { token: null, usado: Number(e.code) === 100 && Number(e.error_subcode) === 36009 };
    }
    return { token: txt(b.access_token), usado: false };
  } catch (e) {
    console.error("[whatsapp] conectar: troca do code:", (e as Error).name);
    return { token: null, usado: false };
  }
}

// 18/12/2026 (dono): o token do Cadastro Incorporado vence em 60 dias (modelo da Meta). Com META_SYSTEM_TOKEN (token "Nunca expira"
// do usuário do sistema do Commandah) e META_SYSTEM_USER_ID, a conta do cliente é atribuída a esse usuário e o token guardado passa a
// ser o permanente. Sem os dois secrets, ou se a Meta recusar a atribuição, fica o token do cliente (vence em 60 dias; aparece no log).
async function tokenPermanente(tokenCliente: string, waba: string): Promise<string> {
  const sys = Deno.env.get("META_SYSTEM_TOKEN") || "", user = Deno.env.get("META_SYSTEM_USER_ID") || "";
  if (!sys || !/^[0-9]{5,32}$/.test(user)) { console.error("[whatsapp] conectar: sem META_SYSTEM_TOKEN/META_SYSTEM_USER_ID: token de 60 dias"); return tokenCliente; }
  try {
    const q = new URLSearchParams({ user, tasks: '["MANAGE"]' });
    const r = await fetch(`${graphUrl()}/${encodeURIComponent(waba)}/assigned_users?${q}`, { method: "POST", headers: { Authorization: `Bearer ${sys}` }, signal: AbortSignal.timeout(10000) });
    const b = obj(await r.json().catch(() => ({})));
    if (r.ok && b.success !== false) return sys;
    console.error("[whatsapp] conectar: assigned_users: Graph", r.status, "code", Number(obj(b.error).code) || "?", "(fica o token de 60 dias)");
  } catch (e) {
    console.error("[whatsapp] conectar: assigned_users:", (e as Error).name, "(fica o token de 60 dias)");
  }
  return tokenCliente;
}
async function numeroDaConta(token: string, waba: string): Promise<string | null> {
  try {
    const r = await fetch(`${graphUrl()}/${encodeURIComponent(waba)}/phone_numbers?fields=id`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
    const b = obj(await r.json().catch(() => ({})));
    if (!r.ok) { console.error("[whatsapp] conectar: phone_numbers: Graph", r.status); return null; }
    const ids = lista(b.data).map((x) => txt(x.id)).filter((x): x is string => !!x && /^[0-9A-Za-z_-]{3,64}$/.test(x));
    return ids.length === 1 ? ids[0] : null;
  } catch (e) {
    console.error("[whatsapp] conectar: phone_numbers:", (e as Error).name);
    return null;
  }
}

type Linha = {
  meta_jeito: string | null; meta_waba_id: string | null; meta_phone_id: string | null; meta_numero_exibido: string | null; meta_nome_exibido: string | null;
  meta_coexistencia: boolean; meta_sync_contatos_em: string | null; meta_sync_historico_em: string | null; meta_historico_progresso: number | null;
  meta_historico_recusado: boolean; meta_cartao_ok: boolean | null; meta_desconectado_em: string | null;
};
async function lerLinha(tenant: string): Promise<Linha | null> {
  const { data, error } = await admin.from("whatsapp_instancias").select(
    "meta_jeito, meta_waba_id, meta_phone_id, meta_numero_exibido, meta_nome_exibido, meta_coexistencia, meta_sync_contatos_em, meta_sync_historico_em, meta_historico_progresso, meta_historico_recusado, meta_cartao_ok, meta_desconectado_em")
    .eq("tenant_id", tenant).maybeSingle();
  if (error) throw error;
  return data as Linha | null;
}
async function atualizar(tenant: string, campos: Record<string, unknown>): Promise<boolean> {
  const { error } = await admin.from("whatsapp_instancias").update(campos).eq("tenant_id", tenant);
  if (error) console.error("[whatsapp] conectar: gravar etapa:", error.message);
  return !error;
}

const SIT_CONTA: Record<string, "aprovados" | "em_analise" | "recusados"> = { APPROVED: "aprovados", PENDING: "em_analise", IN_APPEAL: "em_analise", REJECTED: "recusados" };

export async function metaConectar(tenant: string, quem: string, b: Record<string, unknown>, desligarEvolution: (tenant: string) => Promise<void>): Promise<Response> {
  const code = txt(b.code), waba = txt(b.waba_id);
  let phone = txt(b.phone_number_id);   // R8: o evento da coexistência só traz o waba_id; sem phone_number_id o número vem da conta (passo 1)
  const idOk = (v: string | null) => !!v && /^[0-9A-Za-z_-]{3,64}$/.test(v);
  if (!code || code.length > 2000 || !idOk(waba) || (phone !== null && !idOk(phone))) return json({ ok: false, erro: "Dados do Facebook incompletos. Comece de novo." }, 400);
  let contatosFalhou = false, historicoFalhou = false, modelos = { aprovados: 0, em_analise: 0, recusados: 0 };
  const situacao = async (): Promise<SituacaoConectar> => {
    const l = await lerLinha(tenant);
    return {
      numero: l?.meta_numero_exibido ?? "", nome: l?.meta_nome_exibido ?? "", celular_junto: !!l?.meta_coexistencia,
      contatos: contatosFalhou ? "falhou" : l?.meta_sync_contatos_em ? "ok" : "pedido",
      historico: l?.meta_historico_recusado ? "recusado" : historicoFalhou ? "falhou" : l?.meta_historico_progresso != null ? l.meta_historico_progresso : "pedido",
      modelos, cartao_ok: l?.meta_cartao_ok ?? null,
    };
  };
  const falha = async (passo: Passo, erro: string) => json({ ok: false, passo_falhou: passo, erro, situacao: await situacao() });

  try {
    // 1 + 7. Token e gravação logo em seguida. R12: sempre tenta trocar o code primeiro (reconexão depois de desconectar traz code novo).
    // Só cai no token guardado se a Meta disser que o code já foi usado (tela repetiu depois de uma falha) E a conexão não está desconectada.
    let linha = await lerLinha(tenant);
    let cred: Cred | null = null;
    const reconexao = !!linha?.meta_desconectado_em;
    const mesmaConta = !!linha && linha.meta_jeito === "conectar" && linha.meta_waba_id === waba && (!phone || linha.meta_phone_id === phone);
    const troca = await trocarCodigo(code!);
    const token = troca.token && waba ? await tokenPermanente(troca.token, waba) : troca.token;
    if (!token && troca.usado && mesmaConta && !reconexao) {
      cred = await credenciais(tenant);
      if (cred && !phone) phone = linha!.meta_phone_id;
    }
    if (!cred) {
      if (!token) return await falha("token", "Não deu para entrar com o Facebook. Comece de novo.");
      if (!phone) {
        // O número da conta: tem de haver exatamente um (a Meta lista os números do cliente no WABA dele). Token novo: sempre consulta.
        phone = await numeroDaConta(token, waba!);
        if (!phone) return await falha("dados", "Não achamos o número dessa conta. Tente de novo.");
      }
      const { error } = await admin.rpc("whatsapp_meta_conectar_gravar", { p_tenant: tenant, p_token: token, p_waba: waba, p_phone: phone, p_numero: null, p_nome: null, p_qualidade: null });
      if (error) {
        console.error("[whatsapp] conectar: gravar:", (error as { code?: string }).code || "?");
        return await falha("gravar", (error as { code?: string }).code === "23505" ? "Esse número já está ligado a outro estabelecimento." : "Não deu para guardar a conexão. Tente de novo.");
      }
      limparCache(tenant);
      cred = await credenciais(tenant);
      if (!cred) return await falha("gravar", "Não deu para guardar a conexão. Tente de novo.");
      // Reconexão (estava desconectado): contatos e histórico valem de novo, então a sincronia é pedida outra vez.
      if (reconexao && !(await atualizar(tenant, { meta_sync_contatos_em: null, meta_sync_historico_em: null, meta_historico_progresso: null, meta_historico_recusado: false, meta_desconectado_em: null, meta_desconectado_motivo: null })))
        return await falha("gravar", "Não deu para guardar a conexão. Tente de novo.");
      linha = await lerLinha(tenant);
    }
    const c = cred;

    // 2. Número: nome, qualidade e se o celular continua junto (is_on_biz_app = coexistência).
    const n = await graph(c, "GET", `/${encodeURIComponent(phone!)}?fields=display_phone_number,verified_name,quality_rating,is_on_biz_app,platform_type`);
    if (!n.ok) return await falha("numero", "Não deu para ler o número na Meta. Tente de novo.");
    const celularJunto = n.body.is_on_biz_app === true;
    if (!(await atualizar(tenant, { meta_numero_exibido: txt(n.body.display_phone_number), meta_nome_exibido: txt(n.body.verified_name),
      meta_qualidade: txt(n.body.quality_rating), meta_coexistencia: celularJunto }))) return await falha("numero", "Não deu para guardar o número. Tente de novo.");

    // 3. Webhooks: o app da Commandah passa a receber as mensagens deste número.
    const w = await graph(c, "POST", `/${encodeURIComponent(waba!)}/subscribed_apps`);
    if (!w.ok) return await falha("webhooks", "Não deu para ligar o recebimento de mensagens. Tente de novo.");

    // 8. Evolution: o número agora é da Meta; a instância antiga sai já aqui (não espera contatos, histórico nem modelos, que podem
    // precisar de nova tentativa). Falha aqui não desfaz nada.
    try { await desligarEvolution(tenant); } catch (e) { console.error("[whatsapp] conectar: desligar Evolution:", (e as Error).message); }

    // 4 e 5. Contatos e histórico: só com o celular junto, e uma vez por tipo (a Meta recusa a segunda). R13: não bloqueiam; falha vai para
    // a situação (a tela avisa) e a conexão segue para os modelos. Erro 2593108 (já pedido) conta como feito.
    if (celularJunto) {
      const pedir = (tipo: string) => graph(c, "POST", `/${encodeURIComponent(phone!)}/smb_app_data`, { messaging_product: "whatsapp", sync_type: tipo });
      if (!linha?.meta_sync_contatos_em) {
        const r = await pedir("smb_app_state_sync");
        if (r.ok || Number(obj(r.body.error).code) === JA_PEDIDO) {
          if (!(await atualizar(tenant, { meta_sync_contatos_em: new Date().toISOString() }))) contatosFalhou = true;
        } else contatosFalhou = true;
      }
      if (!linha?.meta_sync_historico_em && !linha?.meta_historico_recusado) {
        const r = await pedir("history");
        const cod = Number(obj(r.body.error).code);
        if (r.ok || cod === JA_PEDIDO) { if (!(await atualizar(tenant, { meta_sync_historico_em: new Date().toISOString() }))) historicoFalhou = true; }
        else if (cod === HISTORICO_RECUSADO) { if (!(await atualizar(tenant, { meta_historico_recusado: true }))) historicoFalhou = true; }
        else historicoFalhou = true;
      }
    }

    // 6. Modelos: cria só os que a Meta ainda não tem (qualquer situação conta como "tem").
    const lm = await graph(c, "GET", `/${encodeURIComponent(waba!)}/message_templates?fields=name,status&limit=200`);
    if (!lm.ok) return await falha("modelos", "Não deu para ver os modelos de mensagem. Tente de novo.");
    const status = new Map<string, string>();
    for (const m of lista(lm.body.data)) { const nm = txt(m.name), st = txt(m.status); if (nm && st) status.set(nm, st.toUpperCase()); }
    const faltam = MODELOS.filter((m) => !status.has(m));
    let handle: string | null = null;
    if (faltam.some((m) => TEXTOS[m].imagem)) handle = await handleImagem(c);
    let erros = 0;
    for (const m of faltam) {
      if (TEXTOS[m].imagem && !handle) { erros++; console.error("[whatsapp] conectar: modelo", m, "não criado: sem exemplo de imagem para o cabeçalho"); continue; }
      const r: Graph = await graph(c, "POST", `/${encodeURIComponent(waba!)}/message_templates`, corpoModelo(m, handle));
      if (r.ok) status.set(m, "PENDING");
      else {
        // Código, subcódigo e mensagem da Meta para dar para corrigir o texto do modelo (nunca token nem corpo inteiro).
        const e = obj(r.body.error);
        erros++;
        console.error("[whatsapp] conectar: modelo", m, "recusado: Graph", r.status, "code", Number(e.code) || "?", "subcode", Number(e.error_subcode) || "?", "-", String(e.message || "").slice(0, 200));
      }
    }
    limparCache(tenant);
    for (const m of MODELOS) { const k = SIT_CONTA[status.get(m) || ""]; if (k) modelos[k]++; }
    if (erros) return await falha("modelos", `Não deu para criar ${erros} modelo${erros > 1 ? "s" : ""} de mensagem. Tente de novo.`);

    // Tudo certo: só agora a conexão conta como feita (o RPC não marca; uma parada no meio deixa meta_conectado_em vazio).
    if (!(await atualizar(tenant, { meta_conectado_em: new Date().toISOString(), meta_desconectado_em: null, meta_desconectado_motivo: null }))) return await falha("gravar", "Não deu para guardar a conexão. Tente de novo.");
    console.log(`[whatsapp] conectar: ${tenant} ligado ao Facebook por ${quem}`);
    return json({ ok: true, situacao: await situacao() });
  } catch (e) {
    console.error("[whatsapp] conectar:", (e as Error).message);
    return json({ ok: false, erro: "Erro no servidor do WhatsApp." }, 500);
  }
}
