// Cardápio em passo a passo (03/12/2026): o que o sócio deve, comanda por comanda, para a tela "acertar a conta".
// Puro (não lê banco). Mesma conta de fiadoOpenDebts (assets/js/gestao/financeiro.js): lançamentos não estornados em
// ordem de data; pagamento abate o fiado mais antigo; o que sobra do pagamento vira crédito para o próximo fiado.
// Só sai o que a comanda impressa mostra: número, local, data, itens, subtotal, serviço, desconto e o valor em aberto.

type Obj = Record<string, unknown>;
const r2 = (v: number) => Math.round(v * 100) / 100;
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const txt = (v: unknown, max = 120) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");

export type ComandaAberta = {
  numero: string; local: string; data: string; nome: string;
  itens: { qtd: number; nome: string; total: number }[];
  subtotal: number; servico: number; desconto: number; aberto: number;
};

export function comandasEmAberto(lancamentos: Obj[], vendas: Obj[]): { total: number; comandas: ComandaAberta[] } {
  const ordem = (lancamentos || []).filter((e) => e && !e.reversed)
    .slice().sort((a, b) => (Date.parse(String(a.at || "")) || 0) - (Date.parse(String(b.at || "")) || 0));
  const fila: { e: Obj; resta: number }[] = [];
  let credito = 0;
  for (const e of ordem) {
    let v = n(e.value);
    if (e.type === "debt") {
      const usa = Math.min(credito, v); credito -= usa; v -= usa;
      if (v > 0.004) fila.push({ e, resta: v });
    } else {
      while (v > 0.004 && fila.length) {
        const q = fila[0], usa = Math.min(q.resta, v);
        q.resta -= usa; v -= usa;
        if (q.resta <= 0.004) fila.shift();
      }
      credito += v;
    }
  }
  const comandas = fila.map(({ e, resta }) => {
    const s = (vendas || []).find((x) => x && e.sale_id && x.id === e.sale_id) || null;
    const itens = s && Array.isArray(s.items)
      ? (s.items as Obj[]).filter((i) => i && !i.canceled).map((i) => ({ qtd: n(i.qty), nome: txt(i.name), total: r2(n(i.qty) * n(i.price)) }))
      : [];
    return {
      numero: s ? txt(s.orderNumber, 20) : "",
      local: s ? txt(s.local, 80) : "",
      data: txt((s && (s.closedAt || s.openedAt)) || e.at, 40),
      nome: txt(e.reason, 80),
      itens,
      subtotal: r2(itens.reduce((a, i) => a + i.total, 0)),
      servico: s ? r2(n(s.serviceCharge)) : 0,
      desconto: s ? r2(n(s.discount) + n(s.staffDiscount)) : 0,
      aberto: r2(resta),
    };
  });
  return { total: r2(comandas.reduce((a, c) => a + c.aberto, 0)), comandas };
}
