// Catálogo de fornecedores de recebimento (t-rec, etapa 1).
// Cada fornecedor real (TEF house, Pix de banco, link de cartão) entra aqui como UM item a mais, com o
// módulo que traduz a API dele para o contrato (contrato.ts). As telas leem este catálogo: nada muda nelas.
import type { Capacidade, Conector } from "./contrato.ts";
import { criarSimulado, type EstadoSimulado } from "./simulado.ts";
import { criarConnectTef } from "./connecttef.ts";
import { criarMercadoPago } from "./mercadopago.ts";

export type Campo = { nome: string; rotulo: string; segredo: boolean; obrigatorio: boolean };
export type Fornecedor = {
  id: string;
  nome: string;
  capacidades: Capacidade[];
  campos: Campo[];
  terminal?: { rotulo: string; /** t-ctef-ativar: a tela mostra "Ativar pela maquininha" (QR) */ ativarPorQr?: boolean };
  /** t-ctef: fornecedor revendido pelo Commandah (chave única para todos). O documento e o código de cada maquininha
   *  não podem estar ligados a outro estabelecimento (senão um cobraria na maquininha do outro). */
  revenda?: { campoDocumento: string };
  fabrica(publicos: Record<string, string>, segredos: Record<string, string>, ambiente: "teste" | "producao", ctx?: { avisoUrl?: string }): Conector;
};

// Estado do simulado por conector, enquanto a função está quente (só bancada).
const estadosSimulado = new Map<string, EstadoSimulado>();

const SIMULADO: Fornecedor = {
  id: "simulado",
  nome: "Simulado (bancada de teste)",
  capacidades: ["pix", "link_cartao", "maquininha"],
  campos: [
    { nome: "token", rotulo: "Token", segredo: true, obrigatorio: true },
    { nome: "loja", rotulo: "Código da loja", segredo: false, obrigatorio: false },
  ],
  terminal: { rotulo: "Código do terminal" },
  fabrica(publicos, segredos) {
    const chave = String(publicos.loja || "") + "|" + String(segredos.token || "");
    const estado: EstadoSimulado = estadosSimulado.get(chave) || new Map();
    estadosSimulado.set(chave, estado);
    return criarSimulado(segredos, estado);
  },
};

/** Ambiente da função: o simulado (só bancada) e as credenciais de fornecedor que são do Commandah (revenda). */
export type EnvCobranca = {
  simulado: boolean;
  connecttef?: { chaveTeste?: string; chaveProducao?: string; tokenAviso?: string; url?: string };
  /** Mercado Pago: endereço da API (só bancada; em produção vale o oficial). */
  mercadopagoUrl?: string;
};

// Mercado Pago (04/12/2026): Pix do fiado por link. O estabelecimento cria a aplicação na conta dele e cola o
// Access Token de produção (o dinheiro cai nessa conta). Sempre disponível.
function mercadoPago(env: EnvCobranca): Fornecedor {
  return {
    id: "mercadopago",
    nome: "Mercado Pago (Pix por link)",
    capacidades: ["pix"],
    campos: [
      { nome: "token", rotulo: "Access Token de produção (APP_USR-...)", segredo: true, obrigatorio: true },
      { nome: "email", rotulo: "E-mail da conta Mercado Pago", segredo: false, obrigatorio: true },
    ],
    fabrica(publicos, segredos, _ambiente, ctx) {
      return criarMercadoPago({ token: String(segredos.token || ""), email: String(publicos.email || ""), avisoUrl: ctx?.avisoUrl, base: env.mercadopagoUrl || undefined });
    },
  };
}

// ConnectTEF (t-ctef, 03/12): o Commandah revende (decisão do dono). Chave e senha do aviso vêm do servidor; o
// estabelecimento só informa o CNPJ e o código de cada maquininha. Só aparece com alguma chave configurada.
function connectTef(env: EnvCobranca): Fornecedor | null {
  const c = env.connecttef;
  if (!c || !(c.chaveTeste || c.chaveProducao)) return null;
  return {
    id: "connecttef",
    nome: "ConnectTEF (maquininhas Smart POS: L400 Rede, P2 Stone)",
    capacidades: ["maquininha"],
    campos: [
      { nome: "documento", rotulo: "CNPJ do estabelecimento", segredo: false, obrigatorio: true },
      { nome: "razaoSocial", rotulo: "Razão social (para o cadastro na ConnectTEF)", segredo: false, obrigatorio: false },
      { nome: "email", rotulo: "E-mail de contato", segredo: false, obrigatorio: false },
      { nome: "whatsapp", rotulo: "WhatsApp de contato", segredo: false, obrigatorio: false },
    ],
    terminal: { rotulo: "Código da maquininha na ConnectTEF", ativarPorQr: true }, // t-ctef-ativar: "Vincular PDV" na maquininha
    revenda: { campoDocumento: "documento" },
    fabrica(publicos, _segredos, ambiente) {
      return criarConnectTef({
        chave: (ambiente === "producao" ? c.chaveProducao : c.chaveTeste) || "", tokenAviso: c.tokenAviso || "",
        documento: String(publicos.documento || ""), razaoSocial: publicos.razaoSocial || undefined,
        email: publicos.email || undefined, whatsapp: publicos.whatsapp || undefined, base: c.url || undefined,
      });
    },
  };
}

// Fornecedores reais (etapa 5): cada um entra como um item a mais.
function reais(env: EnvCobranca): Fornecedor[] {
  return [connectTef(env), mercadoPago(env)].filter((f): f is Fornecedor => !!f);
}

export function catalogo(env: EnvCobranca): Fornecedor[] {
  return env.simulado ? [...reais(env), SIMULADO] : reais(env);
}
export function fornecedor(id: string, env: EnvCobranca): Fornecedor | null {
  return catalogo(env).find((f) => f.id === id) || null;
}
