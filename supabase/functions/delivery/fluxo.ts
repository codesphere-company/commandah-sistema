// Fluxo da função delivery, com banco e conector injetados (testável sem rede):
//  - buscar: roda pelo cron a cada 30 s; lê eventos do iFood, grava pedidos e status, dá ack só no que deu certo
//    e aceita sozinho quando a configuração da loja manda (decidirAceite).
//  - acao: botões da fila (aceitar, recusar, preparo, pronto, despachar, concluir) e a lista de motivos.
// Plano: Task 4 de docs/superpowers/plans/2026-12-15-delivery-fase1-etapa2.md.

import { avanca, CFG_PADRAO, type CfgAceite, decidirAceite, type LinhaPedido, mapearPedidoIfood, type Status, statusDeEvento } from "./regras.ts";
import { type Conector, ErroPlataforma, type Evento } from "./ifood.ts";

export type PedidoDb = {
  id: string; tenant_id: string; plataforma: string; ext_id: string; status: Status; entrega_por: string;
  itens: { product_id?: string | null; ext_codigo?: string | null }[]; obs: string | null; criado_em: string;
  aceito_em: string | null; aceito_por: string | null; pronto_em: string | null; saiu_em: string | null;
};

export interface Banco {
  lojasLigadas(): Promise<{ tenant_id: string; merchant_id: string }[]>;
  // insere se não existe (on conflict do nothing) e devolve se já foi processado
  registrarEvento(e: { evento_id: string; tenant_id: string | null; tipo: string }): Promise<{ processado: boolean }>;
  marcarProcessado(eventoId: string): Promise<void>;
  inserirPedido(l: LinhaPedido): Promise<void>; // on conflict (plataforma, ext_id) do nothing
  pedidoPorExt(plataforma: string, extId: string): Promise<PedidoDb | null>;
  pedidoDoTenant(id: string, tenantId: string): Promise<PedidoDb | null>;
  // update ... where id = $id and status = $de; false se o status já tinha mudado
  atualizar(id: string, de: Status, campos: Partial<PedidoDb>): Promise<boolean>;
  pedidosNovos(tenantIds: string[]): Promise<PedidoDb[]>;
  configs(tenantIds: string[]): Promise<Record<string, CfgAceite>>;
  // etapa 4
  vinculos(tenantIds: string[]): Promise<{ tenant_id: string; plataforma: string; ext_codigo: string }[]>;
  lojaPorMerchant(plataforma: string, merchantId: string): Promise<{ id: string; tenant_id: string; ligado: boolean } | null>;
  inserirLoja(l: { tenant_id: string; plataforma: string; merchant_id: string; nome: string }): Promise<void>;
  religarLoja(id: string): Promise<void>;
}

export type Dep = { banco: Banco; ifood: Conector; agora(): number };

// Carimbo de tempo que acompanha cada status (fila e números do dia).
function carimbo(status: Status, agoraIso: string, p: PedidoDb): Partial<PedidoDb> {
  if (status === "aceito" && !p.aceito_em) return { aceito_em: agoraIso };
  if (status === "pronto" && !p.pronto_em) return { pronto_em: agoraIso };
  if (status === "saiu" && !p.saiu_em) return { saiu_em: agoraIso };
  return {};
}

const juntarObs = (atual: string | null, mais: string) => [atual, mais].filter(Boolean).join(" · ").slice(0, 500);

export async function buscar(dep: Dep) {
  const r = { eventos: 0, novos: 0, aceitos: 0, erros: 0 };
  const lojas = await dep.banco.lojasLigadas();
  if (!lojas.length) return r;
  const tenantDe = new Map(lojas.map((l) => [l.merchant_id, l.tenant_id]));

  let eventos: Evento[] = [];
  try {
    eventos = await dep.ifood.buscarEventos([...tenantDe.keys()]);
  } catch (e) {
    console.error("[delivery] polling falhou:", (e as Error).message);
    r.erros++;
  }
  r.eventos = eventos.length;

  const ack: string[] = [];
  for (const ev of eventos) {
    try {
      const tenant = tenantDe.get(ev.merchantId) || null;
      const { processado } = await dep.banco.registrarEvento({ evento_id: ev.id, tenant_id: tenant, tipo: ev.code });
      if (!processado && tenant) {
        if (await processarEvento(dep, ev, tenant)) r.novos++;
      }
      if (!processado) await dep.banco.marcarProcessado(ev.id);
      ack.push(ev.id);
    } catch (e) {
      r.erros++;
      console.error(`[delivery] evento ${ev.id} (${ev.code}) falhou:`, (e as Error).message);
    }
  }
  if (ack.length) {
    try {
      await dep.ifood.confirmarEventos(ack);
    } catch (e) {
      // sem ack o iFood reentrega; processar de novo é seguro (evento já marcado, pedido único, status só avança)
      console.error("[delivery] ack falhou:", (e as Error).message);
    }
  }

  r.aceitos = await aceitarSozinho(dep, [...new Set(lojas.map((l) => l.tenant_id))]);
  return r;
}

// Devolve true se criou pedido novo.
async function processarEvento(dep: Dep, ev: Evento, tenant: string): Promise<boolean> {
  let criou = false;
  let p = await dep.banco.pedidoPorExt("ifood", ev.orderId);
  if (!p && (ev.code === "PLC" || statusDeEvento(ev.code))) {
    await dep.banco.inserirPedido(mapearPedidoIfood(await dep.ifood.pedido(ev.orderId), tenant));
    p = await dep.banco.pedidoPorExt("ifood", ev.orderId);
    criou = ev.code === "PLC";
  }
  const novo = statusDeEvento(ev.code);
  if (!p || !novo || !avanca(p.status, novo)) return criou;
  const agoraIso = new Date(dep.agora()).toISOString();
  const campos: Partial<PedidoDb> = { status: novo, ...carimbo(novo, agoraIso, p) };
  if (novo === "aceito" && !p.aceito_por) campos.aceito_por = "iFood";
  if (novo === "cancelado") {
    const motivo = String(ev.metadata?.CANCEL_REASON || ev.metadata?.CANCEL_CODE || "").trim();
    campos.obs = juntarObs(p.obs, `Cancelado pela plataforma${motivo ? ": " + motivo : ""}`);
  }
  await dep.banco.atualizar(p.id, p.status, campos);
  return criou;
}

async function aceitarSozinho(dep: Dep, tenants: string[]): Promise<number> {
  const novos = await dep.banco.pedidosNovos(tenants);
  if (!novos.length) return 0;
  const cfgs = await dep.banco.configs(tenants);
  // Etapa 4: item ligado na tela (delivery_vinculos) conta como vinculado para o "segurar" do decisor.
  const ligados = new Set((await dep.banco.vinculos(tenants)).map((v) => `${v.tenant_id}|${v.plataforma}|${v.ext_codigo}`));
  let n = 0;
  for (const p of novos) {
    if (p.plataforma !== "ifood") continue;
    const itens = (p.itens || []).map((i) => ({ ...i, product_id: i.product_id || (i.ext_codigo && ligados.has(`${p.tenant_id}|${p.plataforma}|${i.ext_codigo}`) ? "ligado" : null) }));
    const quem = decidirAceite({ ...p, itens }, cfgs[p.tenant_id] || CFG_PADRAO, dep.agora());
    if (!quem) continue;
    try {
      await dep.ifood.aceitar(p.ext_id);
      const agoraIso = new Date(dep.agora()).toISOString();
      if (await dep.banco.atualizar(p.id, "novo", { status: "aceito", aceito_em: agoraIso, aceito_por: quem })) n++;
    } catch (e) {
      console.error(`[delivery] aceite ${quem} do pedido ${p.id} falhou:`, (e as Error).message);
    }
  }
  return n;
}

const ALVO: Record<string, Status> = {
  aceitar: "aceito", recusar: "recusado", preparo: "preparo", pronto: "pronto", despachar: "saiu", concluir: "concluido",
};

type Resposta = { status: number; body: { ok: boolean; erro?: string; motivos?: unknown; nome?: string } };
const erro = (status: number, msg: string): Resposta => ({ status, body: { ok: false, erro: msg } });

export async function acao(
  dep: Dep,
  quem: { tenantId: string; nome: string },
  corpo: { acao?: unknown; id?: unknown; motivo?: unknown },
): Promise<Resposta> {
  const nome = String(corpo.acao || "");
  const id = String(corpo.id || "");
  if (nome !== "motivos" && !ALVO[nome]) return erro(400, "Ação desconhecida.");
  if (!id || id.length > 64) return erro(400, "Pedido inválido.");
  const p = await dep.banco.pedidoDoTenant(id, quem.tenantId);
  if (!p) return erro(404, "Pedido não encontrado.");
  if (p.plataforma !== "ifood") return erro(400, "Esta plataforma ainda não está ligada ao Commandah.");

  try {
    if (nome === "motivos") return { status: 200, body: { ok: true, motivos: await dep.ifood.motivosRecusa(p.ext_id) } };

    const alvo = ALVO[nome];
    if (nome === "despachar" && p.entrega_por !== "loja") return erro(400, "Este pedido é entregue pelo iFood.");
    if (nome === "concluir" && (p.entrega_por !== "loja" || p.status !== "saiu")) return erro(400, "Só a entrega própria que já saiu é concluída aqui.");
    const motivo = String(corpo.motivo || "");
    if (nome === "recusar" && !/^\d{3}$/.test(motivo)) return erro(400, "Escolha o motivo da recusa.");
    if (!avanca(p.status, alvo)) return erro(409, "Este pedido já mudou. A tela vai atualizar.");

    if (nome === "aceitar") await dep.ifood.aceitar(p.ext_id);
    else if (nome === "recusar") await dep.ifood.recusar(p.ext_id, motivo);
    else if (nome === "preparo") await dep.ifood.preparo(p.ext_id);
    else if (nome === "pronto") await dep.ifood.pronto(p.ext_id);
    else if (nome === "despachar") await dep.ifood.despachar(p.ext_id);
    // concluir: só no Commandah (o iFood não tem chamada para isso; o evento CON chega sozinho)

    const agoraIso = new Date(dep.agora()).toISOString();
    const campos: Partial<PedidoDb> = { status: alvo, ...carimbo(alvo, agoraIso, p) };
    if (nome === "aceitar") campos.aceito_por = quem.nome.slice(0, 120);
    if (!(await dep.banco.atualizar(p.id, p.status, campos))) return erro(409, "Este pedido já mudou. A tela vai atualizar.");
    return { status: 200, body: { ok: true } };
  } catch (e) {
    if (e instanceof ErroPlataforma) {
      console.error(`[delivery] ${nome} ${p.id}:`, e.message);
      return { status: 200, body: { ok: false, erro: `O iFood não aceitou agora (código ${e.status}). Tente de novo.` } };
    }
    throw e;
  }
}

// Etapa 4: liga a loja do iFood ao estabelecimento. Só dono e administrador. O código (UUID do Portal do Parceiro)
// é conferido no iFood: só responde se a loja autorizou o Commandah. Loja de outro estabelecimento nunca é tomada.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function conectar(
  dep: Dep,
  quem: { tenantId: string; papel: string },
  corpo: { merchantId?: unknown },
): Promise<Resposta> {
  if (quem.papel !== "owner" && quem.papel !== "admin") return erro(403, "Só o dono e o administrador conectam lojas.");
  const mid = String(corpo.merchantId || "").trim().toLowerCase();
  if (!UUID.test(mid)) return erro(400, "Código da loja inválido. Copie o ID da loja (com os tracinhos) no Portal do Parceiro do iFood.");
  const ja = await dep.banco.lojaPorMerchant("ifood", mid);
  if (ja && ja.tenant_id !== quem.tenantId) return erro(409, "Esta loja do iFood já está ligada a outro estabelecimento do Commandah.");
  let nome = "";
  try {
    nome = (await dep.ifood.loja(mid)).nome;
  } catch (e) {
    if (e instanceof ErroPlataforma) {
      console.error(`[delivery] conectar ${mid}:`, e.message);
      if (e.status === 403 || e.status === 404) return erro(200, "O iFood não achou esta loja ou ela ainda não autorizou o Commandah. Confira o código e a autorização no Portal do Parceiro.");
      return erro(200, `O iFood não respondeu agora (código ${e.status}). Tente de novo.`);
    }
    throw e;
  }
  if (ja) { if (!ja.ligado) await dep.banco.religarLoja(ja.id); }
  else await dep.banco.inserirLoja({ tenant_id: quem.tenantId, plataforma: "ifood", merchant_id: mid, nome });
  return { status: 200, body: { ok: true, nome } };
}
