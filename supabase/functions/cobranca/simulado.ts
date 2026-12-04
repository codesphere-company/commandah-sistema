// Fornecedor simulado (t-rec, etapa 1). Só existe na bancada (secret COBRANCA_SIMULADO=1); nunca em produção.
// Comportamento pelos centavos do valor, para os testes serem determinísticos:
//   …01 recusa ("Saldo insuficiente")      …02 aguardando nas 2 primeiras consultas, depois paga
//   …03 cai no meio do criar (fora do ar)  …04 paga com 1 centavo a menos
//   demais: paga na primeira consulta (com autorização na maquininha)
// Aviso: corpo {"referencia":"..."} com cabeçalho x-simulado-assinatura = HMAC-SHA256(corpo, token) em hex.
import { type Conector, type PedidoCobranca, type Resultado, ErroFornecedor } from "./contrato.ts";

export type Registro = { pedido: PedidoCobranca; consultas: number; situacao: Resultado["situacao"]; resultado?: Resultado };

let sequencia = 0;

async function hmacHex(chave: string, corpo: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(corpo)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export type EstadoSimulado = Map<string, Registro>;

export function criarSimulado(segredos: Record<string, string>, estado: EstadoSimulado = new Map()): Conector {
  const token = String(segredos.token || "");
  return {
    async criar(p) {
      const n = ++sequencia;
      const referencia = `SIM-${n}`;
      estado.set(referencia, { pedido: p, consultas: 0, situacao: "aguardando" });
      if (p.valorCentavos % 100 === 3) throw new ErroFornecedor("fora_do_ar", "simulado: queda no meio do criar");
      const exibir = p.capacidade === "pix"
        ? { tipo: "qr" as const, copiaECola: `00020126SIMULADO${referencia}5204000053039865802BR` }
        : p.capacidade === "link_cartao"
        ? { tipo: "link" as const, url: `https://simulado.invalid/pagar/${referencia}` }
        : { tipo: "terminal" as const };
      return { referencia, exibir };
    },
    async consultar(referencia) {
      const r = estado.get(referencia);
      if (!r) return { situacao: "desconhecida" };
      if (r.resultado) return r.resultado;
      r.consultas++;
      const cent = r.pedido.valorCentavos % 100;
      if (cent === 2 && r.consultas <= 2) return { situacao: "aguardando" };
      if (cent === 1) r.resultado = { situacao: "recusada", motivo: "Saldo insuficiente" };
      else {
        const n = referencia.slice(4);
        r.resultado = {
          situacao: "paga",
          valorPagoCentavos: cent === 4 ? r.pedido.valorCentavos - 1 : r.pedido.valorCentavos,
          // t-rec3: devolve a forma e as parcelas enviadas; centavos 5 = o cliente passou outra forma na maquininha.
          autorizacao: r.pedido.capacidade === "maquininha" ? {
            bandeira: "VISA", nsu: "SIM" + n, autorizacao: "A" + n, final_cartao: "0001",
            forma: cent === 5 ? (r.pedido.forma === "credito" ? "debito" : "credito") : (r.pedido.forma || undefined),
            parcelas: cent === 5 ? 1 : (r.pedido.parcelas || 1),
          } : {},
        };
      }
      r.situacao = r.resultado.situacao;
      return r.resultado;
    },
    async cancelar(referencia) {
      const r = estado.get(referencia);
      if (!r || r.resultado) return { cancelado: false };
      r.resultado = { situacao: "cancelada" };
      r.situacao = "cancelada";
      return { cancelado: true };
    },
    async devolver(referencia, _valor) {
      const r = estado.get(referencia);
      if (!r || r.resultado?.situacao !== "paga") return { situacao: r?.situacao || "desconhecida", motivo: "Só devolve cobrança paga" };
      r.resultado = { ...r.resultado, situacao: "devolvida" };
      r.situacao = "devolvida";
      return r.resultado;
    },
    async lerAviso({ cabecalhos, corpo }) {
      const assinatura = String(cabecalhos["x-simulado-assinatura"] || "");
      if (!token || !assinatura || !iguais(assinatura, await hmacHex(token, corpo))) return null;
      try {
        const ref = JSON.parse(corpo)?.referencia;
        return typeof ref === "string" && ref ? { referencia: ref } : null;
      } catch {
        return null;
      }
    },
    async testar() {
      return token ? { ok: true } : { ok: false, motivo: "Token não informado" };
    },
  };
}
