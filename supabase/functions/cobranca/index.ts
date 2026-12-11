// Edge Function: cobranca (t-rec, etapa 1, 03/12/2026). Recebimentos integrados sem depender do fornecedor.
// Desenho: docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md; plano:
// docs/superpowers/plans/2026-12-03-recebimentos-etapa1.md. As regras ficam em servico.ts; aqui só HTTP,
// quem chama (JWT) e o Supabase.
//
// POST { acao: "fornecedores" }                          -> admin: catálogo (campos de cadastro de cada fornecedor)
// POST { acao: "salvar", conector: {...} }               -> admin: cria/edita (segredos vão para o Vault), pausa, terminais
// POST { acao: "uso", uso, conectorId|null }             -> admin: qual recebimento atende Pix, link e maquininha
// POST { acao: "testar", id }                            -> admin: { ok, motivo? }
// POST { acao: "ativar", conectorId, maquininhaId }     -> admin: QR para a maquininha ler ("Vincular PDV"); { referencia, qrCode, expiraEm }
// POST { acao: "ativacao", referencia }                 -> admin: { situacao: aguardando|ativada|expirada|falhou, codigo?, motivo? }
// POST { acao: "cobrar", origem, origemId, valorCentavos, capacidade, terminalId?, chave, expiraEm?, forma?, parcelas?, parcelamento? }
// POST { acao: "consultar", id } / { acao: "cancelar", id } -> quem recebe
// POST { acao: "vincular", ids, vinculo } / { acao: "tirar_da_venda", id } -> t-rec3: caixa liga a cobrança paga à venda ou a tira (Conferir)
// POST { acao: "verificar" } + cabeçalho x-segredo = COBRANCA_SEGREDO  -> pg_cron, a cada minuto
// POST /cobranca/aviso/<conectorId>                      -> aviso do fornecedor (sem JWT; a autenticidade é do conector)
// POST /cobranca/aviso/connecttef                        -> aviso único da ConnectTEF (t-ctef; Bearer = CONNECTTEF_TOKEN_AVISO)
//
// Sem JWT no cron e no aviso: publicar com --no-verify-jwt (como a whatsapp); o resto confere o JWT aqui dentro.
// COBRANCA_SIMULADO=1 só na bancada: liga o fornecedor simulado. NUNCA criar em produção.
// ConnectTEF (revenda do Commandah, t-ctef): CONNECTTEF_CHAVE_TESTE e/ou CONNECTTEF_CHAVE (produção) e CONNECTTEF_TOKEN_AVISO
// (a mesma senha cadastrada no portal da ConnectTEF › Integração, com o endereço .../functions/v1/cobranca/aviso/connecttef).
// Deploy: npx supabase functions deploy cobranca --project-ref ezfoymdesmarpunmixbs --use-api --no-verify-jwt --yes
import { createClient } from "npm:@supabase/supabase-js@2.117.0";
import { comCors } from "../_shared/cors.ts";
import { type Banco, ErroPublico, type Quem, servico } from "./servico.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SEGREDO = Deno.env.get("COBRANCA_SEGREDO") || "";
const SIMULADO = Deno.env.get("COBRANCA_SIMULADO") === "1";
const CONNECTTEF = {
  chaveTeste: Deno.env.get("CONNECTTEF_CHAVE_TESTE") || "",
  chaveProducao: Deno.env.get("CONNECTTEF_CHAVE") || "",
  tokenAviso: Deno.env.get("CONNECTTEF_TOKEN_AVISO") || "",
  url: Deno.env.get("CONNECTTEF_URL") || "", // só bancada (ConnectTEF falsa); em produção não existe
};
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function uma(tabela: string, coluna: string, valor: string) {
  const { data, error } = await admin.from(tabela).select("*").eq(coluna, valor).maybeSingle();
  if (error) { console.error("[cobranca] ler", tabela, error.message); return null; }
  return data;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const banco: Banco = {
  async rpc(nome, args) {
    const { data, error } = await admin.rpc(nome, args);
    if (error) throw new Error(error.message);
    return data;
  },
  conector: (id) => UUID.test(id) ? uma("pagamento_conectores", "id", id) : Promise.resolve(null),
  cobranca: (id) => UUID.test(id) ? uma("cobrancas", "id", id) : Promise.resolve(null),
  terminal: (id) => UUID.test(id) ? uma("pagamento_terminais", "id", id) : Promise.resolve(null),
  async uso(tenantId, uso) {
    const { data } = await admin.from("pagamento_usos").select("conector_id").eq("tenant_id", tenantId).eq("uso", uso).maybeSingle();
    if (data?.conector_id) return data.conector_id;
    // 06/12 (dono não achou o Cobrar todos): sem escolha em "Qual atende cada uso", vale o primeiro fornecedor ativo
    // que atende o uso (igual à maquininha na tela). Escolher continua valendo quando há mais de um.
    const { data: k } = await admin.from("pagamento_conectores").select("id").eq("tenant_id", tenantId).eq("situacao", "ativo")
      .contains("capacidades", [uso]).order("criado_em", { ascending: true }).limit(1).maybeSingle();
    return k?.id || null;
  },
  async cobrancaPorReferencia(conectorId, referencia) {
    const { data } = await admin.from("cobrancas").select("*").eq("conector_id", conectorId).eq("referencia", referencia).maybeSingle();
    return data || null;
  },
  async cobrancaPorReferenciaGlobal(referencia) {
    if (!UUID.test(referencia)) return null; // referência da ConnectTEF é UUID gerado por nós
    const { data, error } = await admin.from("cobrancas").select("*").eq("referencia", referencia).limit(2);
    if (error) throw new Error(error.message); // vira 500: a ConnectTEF reenvia
    if (!data || data.length !== 1) return null;
    return data[0];
  },
  async documentoEmOutro(fornecedor, campo, documento, tenantId) {
    const { data, error } = await admin.from("pagamento_conectores").select("dados_publicos").eq("fornecedor", fornecedor).neq("tenant_id", tenantId);
    if (error) throw new Error(error.message);
    return (data || []).some((k: { dados_publicos?: Record<string, unknown> }) => String(k.dados_publicos?.[campo] ?? "").replace(/\D/g, "") === documento);
  },
  async terminalEmOutro(fornecedor, codigo, tenantId) {
    const { data: ks, error } = await admin.from("pagamento_conectores").select("id").eq("fornecedor", fornecedor).neq("tenant_id", tenantId);
    if (error) throw new Error(error.message);
    const ids = (ks || []).map((k: { id: string }) => k.id);
    if (!ids.length) return false;
    const { data: ts, error: e2 } = await admin.from("pagamento_terminais").select("codigo").in("conector_id", ids);
    if (e2) throw new Error(e2.message);
    return (ts || []).some((t: { codigo?: string }) => String(t.codigo || "").trim().toLowerCase() === codigo.trim().toLowerCase());
  },
  async ativacaoCriar(a) {
    const { error } = await admin.from("pagamento_ativacoes").insert(a);
    if (error) throw new Error(error.message);
  },
  async ativacaoExpira(referencia, expiraEm) {
    const { error } = await admin.from("pagamento_ativacoes").update({ expira_em: expiraEm }).eq("referencia", referencia);
    if (error) throw new Error(error.message);
  },
  async ativacao(referencia) {
    const { data, error } = await admin.from("pagamento_ativacoes").select("*").eq("referencia", referencia).maybeSingle();
    if (error) throw new Error(error.message);
    return data || null;
  },
  async ativacaoConcluir(referencia, r) {
    const { data, error } = await admin.from("pagamento_ativacoes")
      .update({ codigo: r.codigo ?? null, motivo: r.motivo ?? null, concluida_em: new Date().toISOString() })
      .eq("referencia", referencia).is("concluida_em", null).select("referencia");
    if (error) throw new Error(error.message);
    return !!(data && data.length);
  },
  async terminalAberta(terminalId) {
    const { data } = await admin.from("cobrancas").select("*").eq("terminal_id", terminalId)
      .in("situacao", ["criada", "aguardando", "desconhecida"]).limit(1).maybeSingle();
    return data || null;
  },
  async permiteParcelar(tenantId) {
    const { data, error } = await admin.from("app_data").select("value").eq("tenant_id", tenantId).eq("key", "cantina2:settings").maybeSingle();
    if (error) throw new Error(error.message);
    return !(data && data.value && data.value.permiteParcelar === false);
  },
  async fiadoAberta(tenantId, memberId) {
    const { data } = await admin.from("cobrancas").select("*").eq("tenant_id", tenantId).eq("origem", "fiado").eq("origem_id", memberId)
      .in("situacao", ["criada", "aguardando", "desconhecida"]).order("criada_em", { ascending: false }).limit(1).maybeSingle();
    return data || null;
  },
};
const regras = servico({ banco, env: { simulado: SIMULADO, connecttef: CONNECTTEF }, agora: () => new Date(), site: Deno.env.get("SITE_URL") || undefined, funcoes: SUPABASE_URL + "/functions/v1" });

// Mesma regra da nfce/notas-entrada: dono com 2 etapas ligada só vale numa sessão aal2.
async function donoSessaoOk(jwt: string, uid: string): Promise<boolean> {
  try {
    const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    if (payload && payload.aal === "aal2") return true;
  } catch { /* segue para a lista de fatores */ }
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: uid });
  if (error) { console.error("[dono-aal] listFactors:", error); return false; }
  return !(data?.factors || []).some((f: { status?: string }) => f.status === "verified");
}
// Permissão igual à do banco (tem_permissao, com o JWT de quem pediu). Erro fecha (false).
async function temPermissao(jwt: string, token: string): Promise<boolean> {
  const cli = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await cli.rpc("tem_permissao", { p_token: token });
  if (error) { console.error("[cobranca] tem_permissao:", error.message); return false; }
  return data === true;
}
async function quem(req: Request): Promise<Quem | null> {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data?.user) return null;
  const uid = data.user.id;
  const { data: owner } = await admin.from("tenant_owners").select("tenant_id").eq("user_id", uid).maybeSingle();
  if (owner) {
    if (!(await donoSessaoOk(jwt, uid))) return null;
    return { tenantId: owner.tenant_id as string, papel: "owner", nome: "dono", admin: true, podeReceber: true, podeCobrarVenda: true };
  }
  const { data: staff } = await admin.from("tenant_staff").select("id, tenant_id, role, active").eq("auth_user_id", uid).maybeSingle();
  if (!staff || !staff.active) return null;
  const ehAdmin = staff.role === "admin";
  const recebe = ehAdmin || (await temPermissao(jwt, "receber")) || (await temPermissao(jwt, "receber-fiado"));
  // 04/12 (pedido do dono): o garçom cobra na maquininha integrada pelo app dele. Quem tem "comandas" pode mandar a
  // venda para a maquininha (e acompanhar, cancelar e ligar à venda); fiado por link e os acertos seguem com quem recebe.
  const cobraVenda = recebe || (await temPermissao(jwt, "comandas"));
  return { tenantId: staff.tenant_id as string, papel: String(staff.role), nome: String(staff.id), admin: ehAdmin, podeReceber: recebe, podeCobrarVenda: cobraVenda };
}

function iguais(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(comCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  try {
    // Aviso do fornecedor: /cobranca/aviso/<conectorId>, ou /cobranca/aviso/connecttef (aviso único da revenda)
    const caminho = new URL(req.url).pathname;
    const m = caminho.match(/\/aviso\/([0-9a-f-]{36})\/?$/i), g = caminho.match(/\/aviso\/(connecttef)\/?$/);
    if (m || g) {
      const corpo = (await req.text()).slice(0, 100_000);
      const cabecalhos: Record<string, string> = {};
      req.headers.forEach((v, k) => { cabecalhos[k.toLowerCase()] = v; });
      const r = m ? await regras.aviso(m[1], { cabecalhos, corpo }) : await regras.avisoGlobal(g![1], { cabecalhos, corpo });
      return json({ ok: r.status === 200 }, r.status);
    }

    let body: Record<string, any>;
    try { body = await req.json(); } catch { return json({ error: "Corpo inválido" }, 400); }
    const acao = String(body.acao || "");

    // Etapa 2: página pública de pagamento (pagar.html), sem login; o token é a chave.
    if (acao === "publica") {
      // Revisão final I2: o IP que a borda põe vem antes; do x-forwarded-for vale o último (o primeiro o cliente inventa).
      const xff = (req.headers.get("x-forwarded-for") || "").split(",").map((x) => x.trim()).filter(Boolean);
      const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || xff[xff.length - 1] || "?";
      return json(await regras.publica(String(body.token || ""), ip));
    }

    if (acao === "verificar") {
      if (!SEGREDO || !iguais(req.headers.get("x-segredo") || "", SEGREDO)) return json({ error: "Não autorizado" }, 401);
      return json(await regras.verificar());
    }

    const q = await quem(req);
    if (!q) return json({ error: "Entre de novo no sistema." }, 401);
    switch (acao) {
      case "fornecedores":
        if (!q.admin) return json({ error: "Só o administrador cadastra recebimentos." }, 403);
        return json({ fornecedores: regras.fornecedores() });
      case "salvar": return json(await regras.salvarConector(q, body.conector || {}));
      case "uso": await regras.definirUso(q, String(body.uso || ""), body.conectorId ? String(body.conectorId) : null); return json({ ok: true });
      case "testar": return json(await regras.testarConector(q, String(body.id || "")));
      case "ativar": return json(await regras.ativarMaquininha(q, { conectorId: String(body.conectorId || ""), maquininhaId: String(body.maquininhaId || "") }));
      case "ativacao": return json(await regras.ativacao(q, String(body.referencia || "")));
      case "cobrar": {
        // 06/12 (trava por plano, migration 20261228000000): maquininha integrada (TEF) é adicional. Erro no banco não trava.
        if (body.capacidade === "maquininha") {
          const { data: libera, error: ePlano } = await admin.rpc("plano_libera", { p_tenant: q.tenantId, p_recurso: "tef" });
          if (ePlano) console.error("[cobranca] plano_libera:", ePlano.message);
          else if (libera === false) return json({ error: "A maquininha integrada (TEF) é um adicional. Fale com o Commandah para liberar." }, 402);
        }
        return json(await regras.cobrar(q, body as never));
      }
      case "consultar": return json(await regras.consultar(q, String(body.id || "")));
      case "cancelar": return json(await regras.cancelar(q, String(body.id || "")));
      case "vincular": return json(await regras.vincular(q, { ids: body.ids, vinculo: String(body.vinculo ?? "") }));
      case "imprimir": return json(await regras.imprimir(q, { terminalId: String(body.terminalId || ""), imagem: typeof body.imagem === "string" ? body.imagem : "" }));
      case "tirar_da_venda": await regras.tirarDaVenda(q, String(body.id || "")); return json({ ok: true });
      case "cobrar_fiado": return json(await regras.cobrarFiado(q, { memberId: String(body.memberId || ""), fila: body.fila === true, texto: typeof body.texto === "string" ? body.texto.slice(0, 1000) : undefined }));
      case "config": await regras.configurar(q, { avisoFone: String(body.avisoFone ?? "") }); return json({ ok: true });
      default: return json({ error: "Ação desconhecida" }, 400);
    }
  } catch (e) {
    if (e instanceof ErroPublico) return json(e.naoEnviada ? { error: e.message, naoEnviada: true } : { error: e.message }, e.status);
    console.error("[cobranca] inesperado:", (e as Error)?.message);
    return json({ error: "Erro inesperado. Tente de novo." }, 500);
  }
}, "POST, OPTIONS"));
