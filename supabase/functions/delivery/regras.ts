// Regras puras do delivery (sem banco, sem rede): converter o pedido do iFood na linha de delivery_pedidos,
// traduzir eventos em status, garantir que status só avança e decidir o aceite sozinho.
// Plano: docs/superpowers/plans/2026-12-15-delivery-fase1-etapa2.md (Task 2).

// deno-lint-ignore-file no-explicit-any
export type Status = "novo" | "aceito" | "preparo" | "pronto" | "saiu" | "concluido" | "recusado" | "cancelado";

const ORDEM: Status[] = ["novo", "aceito", "preparo", "pronto", "saiu", "concluido"];
const FINAIS: Status[] = ["concluido", "recusado", "cancelado"];

// O iFood cancela sozinho o pedido não aceito em 8 min (página Eventos da documentação).
export const PRAZO_ACEITE_IFOOD_MS = 8 * 60 * 1000;
// Sem sinal de um aparelho há mais que isso, ninguém veria o pedido aceito: o servidor não aceita sozinho.
export const SINAL_VALIDO_MS = 2 * 60 * 1000;

const r2 = (x: unknown) => Math.round((Number(x) || 0) * 100) / 100;
const txt = (x: unknown, max = 500) => (x == null || x === "" ? null : String(x).slice(0, max));
// Etapa 4: código para ligar o item a um produto. Código externo (PDV) ou EAN do app; sem nenhum, o nome
// ("nome:" + minúsculas, espaços juntos), para o item ainda poder ser ligado na tela Configurar.
// deno-lint-ignore no-explicit-any
const codigoItem = (i: any) => txt(i?.externalCode, 120) || txt(i?.ean, 120) ||
  txt(String(i?.name || "").trim().toLowerCase().replace(/\s+/g, " ") ? "nome:" + String(i.name).trim().toLowerCase().replace(/\s+/g, " ") : "", 120);

const NOME_FORMA: Record<string, string> = {
  CASH: "Dinheiro", CREDIT: "Cartão", DEBIT: "Cartão", MEAL_VOUCHER: "Vale-refeição", FOOD_VOUCHER: "Vale-alimentação",
  PIX: "Pix", DIGITAL_WALLET: "Carteira digital", GIFT_CARD: "Vale-presente", OTHER: "Outro",
};

export type LinhaPedido = {
  tenant_id: string; plataforma: "ifood"; ext_id: string; codigo_curto: string | null; status: Status;
  cliente: { nome: string | null; telefone: string | null; localizador: string | null };
  endereco: { endereco: string | null; bairro: string | null; complemento: string | null; referencia: string | null; cidade: string | null; uf: string | null; cep: string | null } | null;
  entrega_por: "plataforma" | "loja"; tipo: string | null;
  pagamento: { tipo: "app" | "entrega"; forma: string | null; app: number; entrega: number; formas: { tipo: string | null; metodo: string | null; valor: number; bandeira: string | null; troco: number | null }[] };
  itens: { ext_codigo: string | null; nome: string; qtd: number; preco: number; total: number; obs: string | null; opcoes: { nome: string; grupo: string | null; qtd: number; preco: number }[]; product_id: null }[];
  total: number; taxa_entrega: number; desconto: number; obs: string | null; prazo_aceite: string | null; bruto: any;
};

export function mapearPedidoIfood(o: any, tenantId: string): LinhaPedido {
  const end = o?.delivery?.deliveryAddress;
  const formas = (o?.payments?.methods || []).map((m: any) => ({
    tipo: txt(m.type, 20), metodo: txt(m.method, 30), valor: r2(m.value),
    bandeira: txt(m?.card?.brand, 40), troco: m?.cash?.changeFor != null ? r2(m.cash.changeFor) : null,
  }));
  const pendente = r2(o?.payments?.pending);
  const naEntrega = formas.find((f: any) => f.tipo === "OFFLINE");
  const criado = Date.parse(o?.createdAt);
  const agendado = o?.schedule?.deliveryDateTimeStart;
  return {
    tenant_id: tenantId,
    plataforma: "ifood",
    ext_id: String(o.id),
    codigo_curto: txt(o.displayId, 40),
    status: "novo",
    cliente: { nome: txt(o?.customer?.name, 120), telefone: txt(o?.customer?.phone?.number, 40), localizador: txt(o?.customer?.phone?.localizer, 40) },
    endereco: end ? {
      endereco: txt(end.formattedAddress, 200), bairro: txt(end.neighborhood, 120), complemento: txt(end.complement, 120),
      referencia: txt(end.reference, 200), cidade: txt(end.city, 120), uf: txt(end.state, 2), cep: txt(end.postalCode, 12),
    } : null,
    entrega_por: o?.delivery?.deliveredBy === "MERCHANT" ? "loja" : "plataforma",
    tipo: txt(o.orderType, 20),
    pagamento: {
      tipo: pendente > 0 ? "entrega" : "app",
      forma: pendente > 0 && naEntrega ? (NOME_FORMA[naEntrega.metodo || ""] || "Pagar") : null,
      app: r2(o?.payments?.prepaid), entrega: pendente, formas,
    },
    itens: (o?.items || []).map((i: any) => ({
      ext_codigo: codigoItem(i), nome: String(i.name || "").slice(0, 200), qtd: Number(i.quantity) || 1,
      preco: r2(i.unitPrice), total: r2(i.totalPrice), obs: txt(i.observations, 300),
      opcoes: (i.options || []).map((op: any) => ({ nome: String(op.name || ""), grupo: txt(op.groupName, 120), qtd: Number(op.quantity) || 1, preco: r2(op.price) })),
      product_id: null,
    })),
    total: r2(o?.total?.orderAmount),
    taxa_entrega: r2(o?.total?.deliveryFee),
    desconto: r2(o?.total?.benefits),
    obs: agendado ? `Agendado para ${agendado}` : null,
    prazo_aceite: Number.isFinite(criado) ? new Date(criado + PRAZO_ACEITE_IFOOD_MS).toISOString() : null,
    bruto: o,
  };
}

const POR_EVENTO: Record<string, Status> = { CFM: "aceito", PRS: "preparo", RTP: "pronto", DSP: "saiu", CON: "concluido", CAN: "cancelado" };
export function statusDeEvento(code: string): Status | null {
  return POR_EVENTO[code] || null;
}

export function avanca(atual: Status, novo: Status): boolean {
  if (FINAIS.includes(atual)) return false;
  if (novo === "cancelado" || novo === "recusado") return true;
  return ORDEM.indexOf(novo) > ORDEM.indexOf(atual);
}

export type CfgAceite = { aceite: string; rede_seg: number; sem_vinculo: string; sinal_em: string | null };
export const CFG_PADRAO: CfgAceite = { aceite: "manual", rede_seg: 180, sem_vinculo: "aceitar", sinal_em: null };

export function decidirAceite(
  p: { status: string; criado_em: string; itens: { product_id?: string | null }[] },
  cfg: CfgAceite,
  agoraMs: number,
): null | "auto" | "rede" {
  if (p.status !== "novo") return null;
  const sinal = cfg.sinal_em ? Date.parse(cfg.sinal_em) : NaN;
  if (!Number.isFinite(sinal) || agoraMs - sinal > SINAL_VALIDO_MS) return null;
  if (cfg.sem_vinculo === "segurar" && (p.itens || []).some((i) => !i.product_id)) return null;
  if (cfg.aceite === "auto") return "auto";
  const rede = Number(cfg.rede_seg) || 0;
  if (rede > 0 && agoraMs - Date.parse(p.criado_em) >= rede * 1000) return "rede";
  return null;
}
