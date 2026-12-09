// Fornecedor Mercado Pago: Pix do fiado por link (04/12/2026, pedido do dono: "mandar o fiado pelo WhatsApp com o
// link de pagamento e o sistema identificar o pagamento").
// API pública: POST /v1/payments (payment_method_id "pix"), GET /v1/payments/{id}, PUT /v1/payments/{id} (cancelar),
// POST /v1/payments/{id}/refunds (devolver), GET /users/me (testar). Doc: https://www.mercadopago.com.br/developers.
// - O dinheiro cai na conta dona do Access Token (o estabelecimento cria a aplicação na conta dele).
// - A referência é o id do pagamento no Mercado Pago. O aviso (notification_url) só diz "olhe este id": a situação
//   vem sempre da consulta feita com o token do estabelecimento (um aviso falso não paga nada; id de outra conta
//   não é achado e é ignorado).
// - Só Pix (decisão do dono em 03/12: o link do fiado oferece só Pix). O QR e o "copia e cola" aparecem na pagar.html.
// Sem imports externos nem Deno.*: roda também no Node da bancada (fn/t-mercadopago.test.mts).
import { type Conector, type PedidoCobranca, type Resultado, ErroFornecedor } from "./contrato.ts";

export const MERCADOPAGO_URL = "https://api.mercadopago.com";

export type OpcoesMercadoPago = {
  token: string; email: string;
  /** Endereço do aviso deste conector (/functions/v1/cobranca/aviso/<conectorId>). Sem ele, a situação vem só da consulta. */
  avisoUrl?: string;
  fetch?: (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<Response>;
  tempoMs?: number;
  base?: string;
};

/** 09/12/2026: e-mail de quem paga no Pix. O Mercado Pago exige um e manda para ele o aviso "pagamento pendente";
 *  com o e-mail da conta (o do estabelecimento) a lanchonete recebia um aviso por Pix gerado (queixa do dono). */
export const MP_EMAIL_PAGADOR = "pix@commandah.com.br";

const ID_OK = /^\d{1,30}$/;
const centavos = (v: unknown) => Math.round(Number(v) * 100);

/** Data no formato que o Mercado Pago aceita (com milissegundos e fuso -03:00). */
export function dataMp(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 3 * 3600000);
  return d.toISOString().replace("Z", "-03:00");
}

export function criarMercadoPago(o: OpcoesMercadoPago): Conector {
  const token = String(o.token || "").trim();
  const email = String(o.email || "").trim();
  const f = o.fetch || ((url, init) => fetch(url, init));
  const base = (o.base || MERCADOPAGO_URL).replace(/\/+$/, "");

  async function chamar(metodo: string, caminho: string, corpo?: unknown, idem?: string): Promise<{ status: number; json: any }> {
    if (!token) throw new ErroFornecedor("credencial", "Mercado Pago: Access Token não informado");
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), o.tempoMs ?? 15000);
    let r: Response;
    try {
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
      if (corpo !== undefined) headers["Content-Type"] = "application/json";
      if (idem) headers["X-Idempotency-Key"] = idem;
      r = await f(base + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: ctl.signal });
    } catch (e) {
      throw new ErroFornecedor("fora_do_ar", `Mercado Pago: sem resposta (${(e as Error)?.name || "erro"})`);
    } finally {
      clearTimeout(t);
    }
    const bruto = await r.text().catch(() => "");
    let json: any = null;
    try { json = bruto ? JSON.parse(bruto) : null; } catch { json = null; }
    return { status: r.status, json };
  }
  function erroDe(status: number, json: any): ErroFornecedor {
    const msg = String(json?.message || json?.error || "").slice(0, 140);
    const t = `Mercado Pago ${status}${msg ? ": " + msg : ""}`;
    if (status === 401 || status === 403) return new ErroFornecedor("credencial", t);
    if (status >= 500 || status === 429) return new ErroFornecedor("fora_do_ar", t);
    return new ErroFornecedor("recusado", t);
  }
  function resultado(p: any): Resultado {
    const st = String(p?.status || "");
    if (st === "approved") {
      return { situacao: "paga", valorPagoCentavos: centavos(p.transaction_amount), autorizacao: { forma: "pix", nsu: String(p.id || ""), mensagem: "Pix pelo Mercado Pago" } };
    }
    if (st === "refunded" || st === "charged_back") return { situacao: "devolvida" };
    if (st === "rejected") return { situacao: "recusada", motivo: String(p?.status_detail || "").slice(0, 80) || undefined };
    if (st === "cancelled") {
      const venceu = p?.date_of_expiration && new Date(p.date_of_expiration).getTime() <= Date.now();
      return { situacao: venceu || p?.status_detail === "expired" ? "expirada" : "cancelada" };
    }
    if (st === "pending" || st === "in_process" || st === "authorized" || st === "in_mediation") return { situacao: "aguardando" };
    return { situacao: "desconhecida" };
  }
  async function buscar(id: string): Promise<any> {
    if (!ID_OK.test(id)) return null;
    const r = await chamar("GET", `/v1/payments/${id}`);
    if (r.status === 404) return null;
    if (r.status !== 200) throw erroDe(r.status, r.json);
    return r.json;
  }

  return {
    async criar(p: PedidoCobranca) {
      if (p.capacidade !== "pix") throw new ErroFornecedor("recusado", "Mercado Pago: só Pix nesta integração");
      if (!email) throw new ErroFornecedor("credencial", "Mercado Pago: e-mail do recebedor não informado");
      const corpo: Record<string, unknown> = {
        transaction_amount: p.valorCentavos / 100,
        description: String(p.descricao || "Pagamento").slice(0, 120),
        payment_method_id: "pix",
        payer: { email: MP_EMAIL_PAGADOR },
        external_reference: String(p.chave).slice(0, 120),
      };
      if (o.avisoUrl) corpo.notification_url = o.avisoUrl;
      if (p.expiraEm) corpo.date_of_expiration = dataMp(p.expiraEm);
      const r = await chamar("POST", "/v1/payments", corpo, String(p.chave).slice(0, 64));
      if (r.status !== 200 && r.status !== 201) throw erroDe(r.status, r.json);
      const id = String(r.json?.id || "");
      const qr = String(r.json?.point_of_interaction?.transaction_data?.qr_code || "");
      if (!ID_OK.test(id) || !qr) throw new ErroFornecedor("fora_do_ar", "Mercado Pago: resposta sem id ou sem QR do Pix");
      return { referencia: id, exibir: { tipo: "qr" as const, copiaECola: qr } };
    },
    async consultar(referencia) {
      const p = await buscar(String(referencia));
      return p ? resultado(p) : { situacao: "desconhecida" };
    },
    async cancelar(referencia) {
      const id = String(referencia);
      if (!ID_OK.test(id)) return { cancelado: false };
      const r = await chamar("PUT", `/v1/payments/${id}`, { status: "cancelled" });
      if (r.status === 200 && r.json?.status === "cancelled") return { cancelado: true };
      // Já pago (ou outra situação final): não dá mais.
      const p = await buscar(id).catch(() => null);
      return { cancelado: !!p && p.status === "cancelled" };
    },
    async devolver(referencia, _valorCentavos) {
      const id = String(referencia);
      const r = await chamar("POST", `/v1/payments/${id}/refunds`, {}, `devolver:${id}`);
      if (r.status !== 200 && r.status !== 201) throw erroDe(r.status, r.json);
      const p = await buscar(id);
      return p ? resultado(p) : { situacao: "desconhecida" };
    },
    async lerAviso({ corpo }) {
      // Corpo do aviso: {"type":"payment","data":{"id":"123"},...}. O id só vale se existir na conta deste token.
      let id = "";
      try {
        const j = JSON.parse(corpo || "null");
        if (j && (j.type === "payment" || String(j.action || "").startsWith("payment."))) id = String(j?.data?.id ?? "");
      } catch { return null; }
      if (!ID_OK.test(id)) return null;
      const p = await buscar(id).catch(() => null);
      return p ? { referencia: id } : null;
    },
    async testar() {
      try {
        const r = await chamar("GET", "/users/me");
        if (r.status === 200 && r.json?.id) return email ? { ok: true } : { ok: false, motivo: "Informe o e-mail do recebedor." };
        if (r.status === 401 || r.status === 403) return { ok: false, motivo: "Access Token recusado pelo Mercado Pago. Confira se é o de produção (APP_USR-...)." };
        return { ok: false, motivo: `Mercado Pago respondeu ${r.status}.` };
      } catch (e) {
        return { ok: false, motivo: e instanceof ErroFornecedor && e.tipo === "credencial" ? "Access Token não informado." : "Mercado Pago fora do ar. Tente de novo." };
      }
    },
  };
}
