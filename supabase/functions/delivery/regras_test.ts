import { assertEquals } from "jsr:@std/assert@1";
import { avanca, decidirAceite, mapearPedidoIfood, statusDeEvento } from "./regras.ts";

import fixture from "./fixtures/pedido-delivery.json" with { type: "json" };
// deno-lint-ignore no-explicit-any
const copia = (): any => structuredClone(fixture);

Deno.test("mapeia pedido delivery", () => {
  const p = mapearPedidoIfood(copia(), "t-a");
  assertEquals(p.tenant_id, "t-a");
  assertEquals(p.plataforma, "ifood");
  assertEquals(p.ext_id, fixture.id);
  assertEquals(p.codigo_curto, "1234");
  assertEquals(p.status, "novo");
  assertEquals(p.total, 33);
  assertEquals(p.taxa_entrega, 8);
  assertEquals(p.desconto, 2);
  assertEquals(p.entrega_por, "plataforma");
  assertEquals(p.itens[0].ext_codigo, "ITEM001");
  assertEquals(p.itens[0].opcoes, [{ nome: "Bacon", grupo: "Adicionais", qtd: 1, preco: 2 }]);
  assertEquals(p.itens[0].product_id, null);
  assertEquals(p.itens[1].ext_codigo, "nome:refrigerante lata"); // etapa 4: sem código externo, código pelo nome
  assertEquals(p.prazo_aceite, "2026-10-05T18:42:52.266Z");
  assertEquals(Object.keys(p.cliente).sort(), ["localizador", "nome", "telefone"]);
  assertEquals(JSON.stringify(p.cliente).includes("12345678909"), false);
  assertEquals(p.endereco?.bairro, "Centro");
  assertEquals(p.bruto.id, fixture.id);
});

Deno.test("mapeia entrega própria e troco", () => {
  const o = copia();
  o.delivery.deliveredBy = "MERCHANT";
  const p = mapearPedidoIfood(o, "t-a");
  assertEquals(p.entrega_por, "loja");
  assertEquals(p.pagamento.formas[0], { tipo: "OFFLINE", metodo: "CASH", valor: 33, bandeira: null, troco: 50 });
  assertEquals(p.pagamento.entrega, 33);
});

Deno.test("pedido sem phone nem endereço não quebra", () => {
  const o = copia();
  o.orderType = "TAKEOUT";
  delete o.delivery;
  delete o.customer.phone;
  o.takeout = { takeoutDateTime: "2026-10-05T19:00:00.000Z" };
  const p = mapearPedidoIfood(o, "t-a");
  assertEquals(p.endereco, null);
  assertEquals(p.cliente.telefone, null);
  assertEquals(p.entrega_por, "plataforma");
});

Deno.test("agendado vai para obs", () => {
  const o = copia();
  o.orderTiming = "SCHEDULED";
  o.schedule = { deliveryDateTimeStart: "2026-10-05T22:00:00.000Z", deliveryDateTimeEnd: "2026-10-05T22:30:00.000Z" };
  const p = mapearPedidoIfood(o, "t-a");
  assertEquals((p.obs || "").includes("Agendado"), true);
});

Deno.test("statusDeEvento", () => {
  assertEquals(statusDeEvento("CFM"), "aceito");
  assertEquals(statusDeEvento("PRS"), "preparo");
  assertEquals(statusDeEvento("RTP"), "pronto");
  assertEquals(statusDeEvento("DSP"), "saiu");
  assertEquals(statusDeEvento("CON"), "concluido");
  assertEquals(statusDeEvento("CAN"), "cancelado");
  assertEquals(statusDeEvento("ADR"), null);
});

Deno.test("avanca", () => {
  assertEquals(avanca("pronto", "preparo"), false);
  assertEquals(avanca("novo", "aceito"), true);
  assertEquals(avanca("concluido", "cancelado"), false);
  assertEquals(avanca("saiu", "cancelado"), true);
  assertEquals(avanca("aceito", "aceito"), false);
  assertEquals(avanca("recusado", "aceito"), false);
});

Deno.test("decidirAceite", () => {
  const agora = Date.parse("2026-10-05T18:40:00.000Z");
  const s = (seg: number) => new Date(agora - seg * 1000).toISOString();
  const ped = (chegouHa: number, extra: Record<string, unknown> = {}) =>
    ({ status: "novo", criado_em: s(chegouHa), itens: [{ product_id: "p1" }], ...extra });
  const cfg = (extra: Record<string, unknown>) =>
    ({ aceite: "manual", rede_seg: 180, sem_vinculo: "aceitar", sinal_em: s(60), ...extra });
  assertEquals(decidirAceite(ped(10), cfg({ aceite: "auto" }), agora), "auto");
  assertEquals(decidirAceite(ped(10), cfg({ aceite: "auto", sinal_em: s(180) }), agora), null);
  assertEquals(decidirAceite(ped(10), cfg({ aceite: "auto", sinal_em: null }), agora), null);
  assertEquals(decidirAceite(ped(200), cfg({}), agora), "rede");
  assertEquals(decidirAceite(ped(100), cfg({}), agora), null);
  assertEquals(decidirAceite(ped(200), cfg({ rede_seg: 0 }), agora), null);
  assertEquals(decidirAceite(ped(10, { itens: [{ product_id: null }] }), cfg({ aceite: "auto", sem_vinculo: "segurar" }), agora), null);
  assertEquals(decidirAceite(ped(10, { status: "aceito" }), cfg({ aceite: "auto" }), agora), null);
});

Deno.test("etapa 4: item sem código externo ganha código pelo nome (para poder ligar a um produto)", () => {
  // deno-lint-ignore no-explicit-any
  const o: any = structuredClone(fixture);
  o.items[0].externalCode = "ITEM001"; o.items[1].externalCode = ""; o.items[1].ean = ""; o.items[1].name = "  Refrigerante  LATA ";
  const itens = mapearPedidoIfood(o, "t").itens;
  assertEquals(itens.map((i) => i.ext_codigo), ["ITEM001", "nome:refrigerante lata"]);
});
