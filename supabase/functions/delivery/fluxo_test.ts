import { assertEquals } from "jsr:@std/assert@1";
import { acao, type Banco, buscar, conectar, type PedidoDb } from "./fluxo.ts";
import { ErroPlataforma, type Evento } from "./ifood.ts";
import { mapearPedidoIfood } from "./regras.ts";
import fixture from "./fixtures/pedido-delivery.json" with { type: "json" };

const AGORA = Date.parse("2026-12-15T12:00:00Z");
const iso = (segAtras: number) => new Date(AGORA - segAtras * 1000).toISOString();

// deno-lint-ignore no-explicit-any
type Any = any;

function bancoFalso(opts: { lojas?: { tenant_id: string; merchant_id: string }[]; cfg?: Record<string, Any>; vinculos?: Any[]; todasLojas?: Any[] } = {}) {
  const todasLojas: Any[] = opts.todasLojas ?? [];
  const pedidos: PedidoDb[] = [];
  const eventos = new Map<string, { processado: boolean; tenant_id: string | null; tipo: string }>();
  let seq = 0;
  const banco: Banco = {
    lojasLigadas: () => Promise.resolve(opts.lojas ?? [{ tenant_id: "t-a", merchant_id: "m1" }]),
    registrarEvento: (e) => {
      if (!eventos.has(e.evento_id)) eventos.set(e.evento_id, { processado: false, tenant_id: e.tenant_id, tipo: e.tipo });
      return Promise.resolve({ processado: eventos.get(e.evento_id)!.processado });
    },
    marcarProcessado: (id) => { eventos.get(id)!.processado = true; return Promise.resolve(); },
    inserirPedido: (l) => {
      if (!pedidos.some((p) => p.plataforma === l.plataforma && p.ext_id === l.ext_id)) {
        pedidos.push({ ...(l as Any), id: "p" + (++seq), criado_em: iso(0), aceito_em: null, aceito_por: null, pronto_em: null, saiu_em: null });
      }
      return Promise.resolve();
    },
    pedidoPorExt: (plat, ext) => Promise.resolve(pedidos.find((p) => p.plataforma === plat && p.ext_id === ext) || null),
    pedidoDoTenant: (id, t) => Promise.resolve(pedidos.find((p) => p.id === id && p.tenant_id === t) || null),
    atualizar: (id, de, campos) => {
      const p = pedidos.find((x) => x.id === id && x.status === de);
      if (!p) return Promise.resolve(false);
      Object.assign(p, campos);
      return Promise.resolve(true);
    },
    pedidosNovos: (ts) => Promise.resolve(pedidos.filter((p) => p.status === "novo" && ts.includes(p.tenant_id))),
    configs: (ts) => Promise.resolve(Object.fromEntries(ts.filter((t) => opts.cfg?.[t]).map((t) => [t, opts.cfg![t]]))),
    vinculos: (ts) => Promise.resolve((opts.vinculos || []).filter((v) => ts.includes(v.tenant_id))),
    lojaPorMerchant: (pl, mid) => Promise.resolve(todasLojas.find((l) => l.plataforma === pl && l.merchant_id === mid) || null),
    inserirLoja: (l) => { todasLojas.push({ ...l, id: "l" + (++seq), ligado: true }); return Promise.resolve(); },
    religarLoja: (id) => { todasLojas.find((l) => l.id === id).ligado = true; return Promise.resolve(); },
  };
  return { banco, pedidos, eventos, todasLojas };
}

function ifoodFalso(opts: { eventos?: Evento[]; falhaPedido?: string[]; falhaAcao?: number; detalhe?: (id: string) => Any; falhaLoja?: number } = {}) {
  const chamadas: string[] = [];
  const acks: string[][] = [];
  const ok = (nome: string) => (id: string, ...r: unknown[]) => {
    chamadas.push([nome, id, ...r].join(":"));
    return opts.falhaAcao ? Promise.reject(new ErroPlataforma(opts.falhaAcao, "x")) : Promise.resolve();
  };
  const ifood = {
    buscarEventos: (ids: string[]) => { chamadas.push("polling:" + ids.join(",")); return Promise.resolve(opts.eventos || []); },
    confirmarEventos: (ids: string[]) => { acks.push(ids); return Promise.resolve(); },
    pedido: (id: string) => {
      chamadas.push("pedido:" + id);
      if (opts.falhaPedido?.includes(id)) return Promise.reject(new ErroPlataforma(500, "x"));
      return Promise.resolve(opts.detalhe ? opts.detalhe(id) : { ...structuredClone(fixture), id });
    },
    aceitar: ok("aceitar"), preparo: ok("preparo"), pronto: ok("pronto"), despachar: ok("despachar"), recusar: ok("recusar"),
    loja: (id: string) => {
      chamadas.push("loja:" + id);
      return opts.falhaLoja ? Promise.reject(new ErroPlataforma(opts.falhaLoja, "x")) : Promise.resolve({ id, nome: "Ki Sabor" });
    },
    motivosRecusa: (id: string) => { chamadas.push("motivos:" + id); return Promise.resolve([{ code: "501", description: "Sistema" }]); },
  };
  return { ifood: ifood as Any, chamadas, acks };
}

const ev = (id: string, code: string, orderId: string, extra: Any = {}): Evento => ({ id, code, orderId, merchantId: "m1", ...extra });
const quem = { tenantId: "t-a", nome: "Caixa Ana" };

Deno.test("sem loja ligada não chama o iFood", async () => {
  const b = bancoFalso({ lojas: [] });
  const f = ifoodFalso();
  assertEquals(await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA }), { eventos: 0, novos: 0, aceitos: 0, erros: 0 });
  assertEquals(f.chamadas, []);
});

Deno.test("PLC cria pedido novo e dá ack", async () => {
  const b = bancoFalso();
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1")] });
  const r = await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(r.novos, 1);
  assertEquals(b.pedidos.length, 1);
  assertEquals(b.pedidos[0].status, "novo");
  assertEquals(b.pedidos[0].tenant_id, "t-a");
  assertEquals(f.acks, [["e1"]]);
});

Deno.test("PLC repetido não duplica e dá ack", async () => {
  const b = bancoFalso();
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1"), ev("e2", "PLC", "o1")] });
  await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(b.pedidos.length, 1);
  assertEquals(f.acks, [["e1", "e2"], ["e1", "e2"]]);
});

Deno.test("evento já processado não chama o iFood de novo", async () => {
  const b = bancoFalso();
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1")] });
  await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(f.chamadas.filter((c) => c.startsWith("pedido:")).length, 1);
});

Deno.test("erro no pedido(orderId) não dá ack desse evento, dá dos outros", async () => {
  const b = bancoFalso();
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1"), ev("e2", "PLC", "o2")], falhaPedido: ["o1"] });
  const r = await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(r.erros, 1);
  assertEquals(f.acks, [["e2"]]);
  assertEquals(b.eventos.get("e1")?.processado, false);
});

Deno.test("RTP depois de CON não volta status", async () => {
  const b = bancoFalso();
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1"), ev("e2", "CON", "o1"), ev("e3", "RTP", "o1")] });
  await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(b.pedidos[0].status, "concluido");
  assertEquals(f.acks, [["e1", "e2", "e3"]]);
});

Deno.test("CAN grava cancelado e motivo", async () => {
  const b = bancoFalso();
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1"), ev("e2", "CAN", "o1", { metadata: { CANCEL_REASON: "Cliente desistiu" } })] });
  await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(b.pedidos[0].status, "cancelado");
  assertEquals((b.pedidos[0].obs || "").includes("Cliente desistiu"), true);
});

Deno.test("status de pedido que não está no banco busca o pedido antes", async () => {
  const b = bancoFalso();
  const f = ifoodFalso({ eventos: [ev("e1", "CFM", "o9")] });
  await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(b.pedidos[0].ext_id, "o9");
  assertEquals(b.pedidos[0].status, "aceito");
});

Deno.test("evento de loja desconhecida dá ack sem gravar pedido", async () => {
  const b = bancoFalso();
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1", { merchantId: "outra" })] });
  await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(b.pedidos.length, 0);
  assertEquals(f.acks, [["e1"]]);
});

Deno.test("decisor aceita com sinal recente e grava aceito_por auto", async () => {
  const b = bancoFalso({ cfg: { "t-a": { aceite: "auto", rede_seg: 180, sem_vinculo: "aceitar", sinal_em: iso(30) } } });
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1")] });
  const r = await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(r.aceitos, 1);
  assertEquals(b.pedidos[0].status, "aceito");
  assertEquals(b.pedidos[0].aceito_por, "auto");
  assertEquals(f.chamadas.includes("aceitar:o1"), true);
});

Deno.test("sem config: manual, não aceita na hora", async () => {
  const b = bancoFalso();
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1")] });
  await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(b.pedidos[0].status, "novo");
});

Deno.test("iFood recusa o confirm → fica novo", async () => {
  const b = bancoFalso({ cfg: { "t-a": { aceite: "auto", rede_seg: 180, sem_vinculo: "aceitar", sinal_em: iso(30) } } });
  const f = ifoodFalso({ eventos: [ev("e1", "PLC", "o1")], falhaAcao: 500 });
  const r = await buscar({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });
  assertEquals(r.aceitos, 0);
  assertEquals(b.pedidos[0].status, "novo");
});

async function comPedido(status: string, extra: Any = {}) {
  const b = bancoFalso();
  await b.banco.inserirPedido({ tenant_id: "t-a", plataforma: "ifood", ext_id: "o1", status: "novo", entrega_por: "plataforma", itens: [], obs: null } as Any);
  Object.assign(b.pedidos[0], { status, ...extra });
  return b;
}

Deno.test("acao aceitar chama o iFood e grava quem aceitou", async () => {
  const b = await comPedido("novo");
  const f = ifoodFalso();
  const r = await acao({ banco: b.banco, ifood: f.ifood, agora: () => AGORA }, quem, { acao: "aceitar", id: "p1" });
  assertEquals(r.status, 200);
  assertEquals(r.body.ok, true);
  assertEquals(f.chamadas, ["aceitar:o1"]);
  assertEquals(b.pedidos[0].status, "aceito");
  assertEquals(b.pedidos[0].aceito_por, "Caixa Ana");
});

Deno.test("acao de outro tenant → 404 sem chamar o iFood", async () => {
  const b = await comPedido("novo");
  const f = ifoodFalso();
  const r = await acao({ banco: b.banco, ifood: f.ifood, agora: () => AGORA }, { tenantId: "t-b", nome: "X" }, { acao: "aceitar", id: "p1" });
  assertEquals(r.status, 404);
  assertEquals(f.chamadas, []);
});

Deno.test("acao desconhecida → 400", async () => {
  const b = await comPedido("novo");
  const f = ifoodFalso();
  const r = await acao({ banco: b.banco, ifood: f.ifood, agora: () => AGORA }, quem, { acao: "apagar", id: "p1" });
  assertEquals(r.status, 400);
});

Deno.test("despachar com entrega da plataforma → 400", async () => {
  const b = await comPedido("pronto");
  const f = ifoodFalso();
  const r = await acao({ banco: b.banco, ifood: f.ifood, agora: () => AGORA }, quem, { acao: "despachar", id: "p1" });
  assertEquals(r.status, 400);
  assertEquals(f.chamadas, []);
});

Deno.test("acao com 500 do iFood → ok:false e status igual", async () => {
  const b = await comPedido("aceito");
  const f = ifoodFalso({ falhaAcao: 500 });
  const r = await acao({ banco: b.banco, ifood: f.ifood, agora: () => AGORA }, quem, { acao: "pronto", id: "p1" });
  assertEquals(r.body.ok, false);
  assertEquals(String(r.body.erro).includes("código 500"), true);
  assertEquals(b.pedidos[0].status, "aceito");
});

Deno.test("acao que voltaria o status → 409 sem chamar o iFood", async () => {
  const b = await comPedido("pronto");
  const f = ifoodFalso();
  const r = await acao({ banco: b.banco, ifood: f.ifood, agora: () => AGORA }, quem, { acao: "preparo", id: "p1" });
  assertEquals(r.status, 409);
  assertEquals(f.chamadas, []);
});

Deno.test("concluir entrega própria saiu → concluido sem chamar o iFood", async () => {
  const b = await comPedido("saiu", { entrega_por: "loja" });
  const f = ifoodFalso();
  const r = await acao({ banco: b.banco, ifood: f.ifood, agora: () => AGORA }, quem, { acao: "concluir", id: "p1" });
  assertEquals(r.body.ok, true);
  assertEquals(f.chamadas, []);
  assertEquals(b.pedidos[0].status, "concluido");
});

Deno.test("concluir entrega da plataforma → 400", async () => {
  const b = await comPedido("saiu");
  const f = ifoodFalso();
  const r = await acao({ banco: b.banco, ifood: f.ifood, agora: () => AGORA }, quem, { acao: "concluir", id: "p1" });
  assertEquals(r.status, 400);
});

Deno.test("motivos devolve a lista e recusar exige motivo", async () => {
  const b = await comPedido("novo");
  const f = ifoodFalso();
  const dep = { banco: b.banco, ifood: f.ifood, agora: () => AGORA };
  const m = await acao(dep, quem, { acao: "motivos", id: "p1" });
  assertEquals(m.body.motivos, [{ code: "501", description: "Sistema" }]);
  assertEquals((await acao(dep, quem, { acao: "recusar", id: "p1" })).status, 400);
  const r = await acao(dep, quem, { acao: "recusar", id: "p1", motivo: "503" });
  assertEquals(r.body.ok, true);
  assertEquals(f.chamadas.at(-1), "recusar:o1:503");
  assertEquals(b.pedidos[0].status, "recusado");
});

// ---------- Etapa 4 ----------
const MID = "cc17ccd3-22a3-484e-b69f-9540cfe26566";
const dep = (b: Any, f: Any) => ({ banco: b.banco, ifood: f.ifood, agora: () => AGORA });

Deno.test("segurar: item ligado na tela (delivery_vinculos) deixa aceitar sozinho", async () => {
  const cfg = { "t-a": { aceite: "auto", rede_seg: 0, sem_vinculo: "segurar", sinal_em: iso(10) } };
  const codigos = mapearPedidoIfood(structuredClone(fixture) as Any, "t-a").itens.map((i) => ({ tenant_id: "t-a", plataforma: "ifood", ext_codigo: String(i.ext_codigo) }));
  const sem = bancoFalso({ cfg });
  await buscar(dep(sem, ifoodFalso({ eventos: [ev("e1", "PLC", "o1")] })));
  assertEquals(sem.pedidos[0].status, "novo");
  const com = bancoFalso({ cfg, vinculos: codigos });
  await buscar(dep(com, ifoodFalso({ eventos: [ev("e1", "PLC", "o1")] })));
  assertEquals(com.pedidos[0].status, "aceito");
});

Deno.test("conectar: só dono e administrador", async () => {
  const b = bancoFalso(); const f = ifoodFalso();
  assertEquals((await conectar(dep(b, f), { tenantId: "t-a", papel: "caixa" }, { merchantId: MID })).status, 403);
  assertEquals(f.chamadas, []);
});

Deno.test("conectar: código inválido não chama o iFood", async () => {
  const b = bancoFalso(); const f = ifoodFalso();
  assertEquals((await conectar(dep(b, f), { tenantId: "t-a", papel: "owner" }, { merchantId: "4393582" })).status, 400);
  assertEquals(f.chamadas, []);
});

Deno.test("conectar: loja de outro estabelecimento nunca é tomada", async () => {
  const b = bancoFalso({ todasLojas: [{ id: "l9", tenant_id: "t-b", plataforma: "ifood", merchant_id: MID, ligado: true }] });
  const f = ifoodFalso();
  const r = await conectar(dep(b, f), { tenantId: "t-a", papel: "owner" }, { merchantId: MID });
  assertEquals(r.status, 409);
  assertEquals(b.todasLojas[0].tenant_id, "t-b");
  assertEquals(f.chamadas, []);
});

Deno.test("conectar: iFood não acha a loja = não liga", async () => {
  const b = bancoFalso(); const f = ifoodFalso({ falhaLoja: 404 });
  const r = await conectar(dep(b, f), { tenantId: "t-a", papel: "admin" }, { merchantId: MID });
  assertEquals(r.body.ok, false);
  assertEquals(b.todasLojas.length, 0);
});

Deno.test("conectar: liga a loja com o nome do iFood; de novo religa a desligada", async () => {
  const b = bancoFalso(); const f = ifoodFalso();
  const r = await conectar(dep(b, f), { tenantId: "t-a", papel: "owner" }, { merchantId: MID.toUpperCase() });
  assertEquals(r.body, { ok: true, nome: "Ki Sabor" });
  assertEquals(b.todasLojas.map((l: Any) => [l.tenant_id, l.merchant_id, l.nome, l.ligado]), [["t-a", MID, "Ki Sabor", true]]);
  b.todasLojas[0].ligado = false;
  await conectar(dep(b, f), { tenantId: "t-a", papel: "owner" }, { merchantId: MID });
  assertEquals(b.todasLojas.length, 1);
  assertEquals(b.todasLojas[0].ligado, true);
});
