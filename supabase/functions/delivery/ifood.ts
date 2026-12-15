// Conector da Merchant API do iFood (app centralizado). Token guardado no banco (delivery_tokens) e
// renovado pelo expiresIn; em 401 pede token novo uma vez e repete. fetch injetável para os testes.
// Resumo da API: docs/superpowers/notes/ifood-api.md. Plano: Task 3 de 2026-12-15-delivery-fase1-etapa2.md.

export const BASE = "https://merchant-api.ifood.com.br";
// A documentação mostra duas formas de polling (events/... e order/...:polling). Ficam aqui para trocar
// depois do primeiro teste na loja de teste (Ruling 2 do plano).
export const CAMINHO_POLLING = "/events/v1.0/events:polling";
export const CAMINHO_ACK = "/events/v1.0/events/acknowledgment";
const CAMINHO_TOKEN = "/authentication/v1.0/oauth/token";
const MARGEM_TOKEN_MS = 60 * 1000;
const TEMPO_LIMITE_MS = 15 * 1000;

export class ErroPlataforma extends Error {
  constructor(public status: number, public texto: string) {
    super(`iFood respondeu ${status}: ${texto}`);
  }
}

export type Evento = { id: string; code: string; fullCode?: string; orderId: string; merchantId: string; createdAt?: string; metadata?: Record<string, unknown> };
export type Motivo = { code: string; description: string };

export type DepIfood = {
  fetch: typeof fetch;
  clientId: string;
  clientSecret: string;
  lerToken(): Promise<{ token: string; expira_em: string } | null>;
  gravarToken(t: string, expiraEm: Date): Promise<void>;
  agora(): number;
};

export function criarIfood(dep: DepIfood) {
  let atual: { token: string; expiraMs: number } | null = null;

  async function chamar(url: string, init: RequestInit): Promise<Response> {
    try {
      return await dep.fetch(url, { ...init, signal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
    } catch (e) {
      throw new ErroPlataforma(0, String((e as Error)?.message || e).slice(0, 200));
    }
  }

  async function novoToken(): Promise<string> {
    const corpo = new URLSearchParams({ grantType: "client_credentials", clientId: dep.clientId, clientSecret: dep.clientSecret });
    const r = await chamar(BASE + CAMINHO_TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: corpo.toString(),
    });
    if (!r.ok) throw new ErroPlataforma(r.status, (await r.text()).slice(0, 200));
    const j = await r.json();
    const expira = new Date(dep.agora() + Number(j.expiresIn || 0) * 1000);
    atual = { token: String(j.accessToken), expiraMs: expira.getTime() };
    await dep.gravarToken(atual.token, expira);
    return atual.token;
  }

  async function token(): Promise<string> {
    if (!atual) {
      const g = await dep.lerToken();
      if (g) atual = { token: g.token, expiraMs: Date.parse(g.expira_em) };
    }
    if (atual && atual.expiraMs - dep.agora() > MARGEM_TOKEN_MS) return atual.token;
    return await novoToken();
  }

  async function api(caminho: string, init: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<Response> {
    const montar = (t: string): RequestInit => ({
      method: init.method || "GET",
      headers: {
        Authorization: `Bearer ${t}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.headers || {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    let r = await chamar(BASE + caminho, montar(await token()));
    if (r.status === 401) {
      await r.body?.cancel();
      r = await chamar(BASE + caminho, montar(await novoToken()));
    }
    if (!r.ok) throw new ErroPlataforma(r.status, (await r.text()).slice(0, 200));
    return r;
  }

  const jsonOuNada = async (r: Response) => {
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
  const doPedido = (id: string, acao = "") => `/order/v1.0/orders/${encodeURIComponent(id)}${acao ? "/" + acao : ""}`;
  const post = async (caminho: string, body?: unknown) => {
    const r = await api(caminho, { method: "POST", body });
    await r.body?.cancel();
  };

  return {
    async buscarEventos(merchantIds: string[]): Promise<Evento[]> {
      if (!merchantIds.length) return [];
      const r = await api(CAMINHO_POLLING, { headers: { "x-polling-merchants": merchantIds.slice(0, 100).join(",") } });
      if (r.status === 204) return [];
      return (await jsonOuNada(r)) || [];
    },
    async confirmarEventos(ids: string[]): Promise<void> {
      if (!ids.length) return;
      await post(CAMINHO_ACK, ids.map((id) => ({ id })));
    },
    async pedido(id: string) {
      return await jsonOuNada(await api(doPedido(id)));
    },
    aceitar: (id: string) => post(doPedido(id, "confirm")),
    preparo: (id: string) => post(doPedido(id, "startPreparation")),
    pronto: (id: string) => post(doPedido(id, "readyToPickup")),
    despachar: (id: string) => post(doPedido(id, "dispatch"), { deliveredBy: "MERCHANT" }),
    async motivosRecusa(id: string): Promise<Motivo[]> {
      const j = await jsonOuNada(await api(doPedido(id, "cancellationReasons")));
      return (j && (j.reasons || j)) || [];
    },
    recusar: (id: string, codigo: string) => post(doPedido(id, "requestCancellation"), { reason: codigo }),
    // Etapa 4 (Configurar): confere se a loja existe e autorizou o app (403/404 = não autorizou ou código errado).
    async loja(merchantId: string): Promise<{ id: string; nome: string }> {
      const j = await jsonOuNada(await api(`/merchant/v1.0/merchants/${encodeURIComponent(merchantId)}`));
      return { id: String(j?.id || merchantId), nome: String(j?.name || j?.corporateName || "").slice(0, 120) };
    },
  };
}

export type Conector = ReturnType<typeof criarIfood>;
