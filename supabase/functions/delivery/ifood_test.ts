import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { CAMINHO_ACK, CAMINHO_POLLING, criarIfood, ErroPlataforma } from "./ifood.ts";

type Chamada = { url: string; method: string; headers: Record<string, string>; body: string };
type Resp = { status: number; body?: unknown };

// fetch falso: responde o token sempre; as outras chamadas seguem a fila `respostas` (padrão 202 vazio).
function montar(opts: { respostas?: Resp[]; token?: { token: string; expira_em: string } | null; agora?: number } = {}) {
  const chamadas: Chamada[] = [];
  const fila = [...(opts.respostas || [])];
  let guardado = opts.token ?? null;
  let n = 0;
  const agora = opts.agora ?? Date.parse("2026-12-15T12:00:00Z");
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    chamadas.push({ url, method: init?.method || "GET", headers, body: String(init?.body ?? "") });
    if (url.endsWith("/authentication/v1.0/oauth/token")) {
      n++;
      return new Response(JSON.stringify({ accessToken: "tok" + n, type: "bearer", expiresIn: 10800 }), { status: 200 });
    }
    const r = fila.shift() || { status: 202 };
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status });
  }) as typeof fetch;
  const c = criarIfood({
    fetch: fakeFetch, clientId: "cid", clientSecret: "sec", agora: () => agora,
    lerToken: () => Promise.resolve(guardado ? { token: guardado.token, expira_em: guardado.expira_em } : null),
    gravarToken: (t, e) => { guardado = { token: t, expira_em: e.toISOString() }; return Promise.resolve(); },
  });
  const pedidosDeToken = () => chamadas.filter((x) => x.url.endsWith("/oauth/token")).length;
  return { c, chamadas, pedidosDeToken, guardado: () => guardado };
}

Deno.test("reusa token válido", async () => {
  const m = montar();
  await m.c.aceitar("p1");
  await m.c.pronto("p1");
  assertEquals(m.pedidosDeToken(), 1);
  assertEquals(m.chamadas[1].headers["authorization"], "Bearer tok1");
  assertEquals(m.chamadas[2].headers["authorization"], "Bearer tok1");
});

Deno.test("usa token guardado no banco", async () => {
  const m = montar({ token: { token: "velho", expira_em: "2026-12-15T13:00:00Z" } });
  await m.c.aceitar("p1");
  assertEquals(m.pedidosDeToken(), 0);
  assertEquals(m.chamadas[0].headers["authorization"], "Bearer velho");
});

Deno.test("renova token perto de expirar e grava", async () => {
  const m = montar({ token: { token: "velho", expira_em: "2026-12-15T12:00:30Z" } });
  await m.c.aceitar("p1");
  assertEquals(m.pedidosDeToken(), 1);
  assertEquals(m.guardado()?.token, "tok1");
  assertEquals(m.guardado()?.expira_em, "2026-12-15T15:00:00.000Z");
});

Deno.test("corpo do token é form-urlencoded", async () => {
  const m = montar();
  await m.c.aceitar("p1");
  const t = m.chamadas[0];
  assertEquals(t.method, "POST");
  assertEquals(t.headers["content-type"], "application/x-www-form-urlencoded");
  const p = new URLSearchParams(t.body);
  assertEquals(p.get("grantType"), "client_credentials");
  assertEquals(p.get("clientId"), "cid");
  assertEquals(p.get("clientSecret"), "sec");
});

Deno.test("401 renova e repete uma vez", async () => {
  const m = montar({ token: { token: "velho", expira_em: "2026-12-15T13:00:00Z" }, respostas: [{ status: 401 }, { status: 202 }] });
  await m.c.aceitar("p1");
  assertEquals(m.pedidosDeToken(), 1);
  assertEquals(m.chamadas.at(-1)?.headers["authorization"], "Bearer tok1");
});

Deno.test("401 duas vezes lança ErroPlataforma(401)", async () => {
  const m = montar({ respostas: [{ status: 401 }, { status: 401 }] });
  const e = await assertRejects(() => m.c.aceitar("p1"), ErroPlataforma);
  assertEquals(e.status, 401);
  assertEquals(m.pedidosDeToken(), 2);
});

Deno.test("polling 204 devolve []", async () => {
  const m = montar({ respostas: [{ status: 204 }] });
  assertEquals(await m.c.buscarEventos(["m1"]), []);
});

Deno.test("polling manda x-polling-merchants e devolve eventos", async () => {
  const ev = [{ id: "e1", code: "PLC", orderId: "o1", merchantId: "m1" }];
  const m = montar({ respostas: [{ status: 200, body: ev }] });
  assertEquals(await m.c.buscarEventos(["m1", "m2"]), ev);
  const ch = m.chamadas[1];
  assertEquals(ch.method, "GET");
  assertEquals(ch.url.includes(CAMINHO_POLLING), true);
  assertEquals(ch.headers["x-polling-merchants"], "m1,m2");
});

Deno.test("polling sem loja não chama", async () => {
  const m = montar();
  assertEquals(await m.c.buscarEventos([]), []);
  assertEquals(m.chamadas.length, 0);
});

Deno.test("ack vazio não chama", async () => {
  const m = montar();
  await m.c.confirmarEventos([]);
  assertEquals(m.chamadas.length, 0);
});

Deno.test("ack manda [{id}]", async () => {
  const m = montar();
  await m.c.confirmarEventos(["e1", "e2"]);
  const ch = m.chamadas[1];
  assertEquals(ch.method, "POST");
  assertEquals(ch.url.endsWith(CAMINHO_ACK), true);
  assertEquals(JSON.parse(ch.body), [{ id: "e1" }, { id: "e2" }]);
});

Deno.test("ações chamam os caminhos do pedido", async () => {
  const m = montar();
  await m.c.aceitar("o1");
  await m.c.preparo("o1");
  await m.c.pronto("o1");
  const urls = m.chamadas.slice(1).map((x) => x.url.replace(/^https:\/\/[^/]+/, ""));
  assertEquals(urls, ["/order/v1.0/orders/o1/confirm", "/order/v1.0/orders/o1/startPreparation", "/order/v1.0/orders/o1/readyToPickup"]);
});

Deno.test("despachar manda deliveredBy MERCHANT", async () => {
  const m = montar();
  await m.c.despachar("o1");
  const ch = m.chamadas[1];
  assertEquals(ch.url.endsWith("/order/v1.0/orders/o1/dispatch"), true);
  assertEquals(JSON.parse(ch.body), { deliveredBy: "MERCHANT" });
});

Deno.test("motivos e recusar", async () => {
  const m = montar({ respostas: [{ status: 200, body: { reasons: [{ code: "501", description: "Sistema" }] } }, { status: 202 }] });
  assertEquals(await m.c.motivosRecusa("o1"), [{ code: "501", description: "Sistema" }]);
  await m.c.recusar("o1", "503");
  assertEquals(m.chamadas[1].url.endsWith("/order/v1.0/orders/o1/cancellationReasons"), true);
  assertEquals(m.chamadas[2].url.endsWith("/order/v1.0/orders/o1/requestCancellation"), true);
  assertEquals(JSON.parse(m.chamadas[2].body), { reason: "503" });
});

Deno.test("pedido devolve o detalhe", async () => {
  const m = montar({ respostas: [{ status: 200, body: { id: "o1", displayId: "1" } }] });
  assertEquals(await m.c.pedido("o1"), { id: "o1", displayId: "1" });
  assertEquals(m.chamadas[1].url.endsWith("/order/v1.0/orders/o1"), true);
});

Deno.test("500 lança ErroPlataforma(500)", async () => {
  const m = montar({ respostas: [{ status: 500, body: { message: "erro" } }] });
  const e = await assertRejects(() => m.c.aceitar("o1"), ErroPlataforma);
  assertEquals(e.status, 500);
});

Deno.test("id com barra é escapado", async () => {
  const m = montar();
  await m.c.aceitar("a/b");
  assertEquals(m.chamadas[1].url.endsWith("/order/v1.0/orders/a%2Fb/confirm"), true);
});
