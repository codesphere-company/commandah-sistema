// Contrato que todo fornecedor de recebimento cumpre (t-rec, etapa 1, 03/12/2026).
// Desenho: docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md, item 3.
// Sem imports externos nem Deno.*: o módulo roda também no Node da bancada (TS sem tipos).
// Por isso, nada de enum nem "parameter properties" (o Node só apaga tipos, não traduz).

export type Situacao = "criada" | "aguardando" | "paga" | "recusada" | "cancelada" | "expirada" | "devolvida" | "desconhecida";
export type Capacidade = "pix" | "link_cartao" | "maquininha";
export type Autorizacao = { bandeira?: string; parcelas?: number; nsu?: string; autorizacao?: string; final_cartao?: string; mensagem?: string };
export type PedidoCobranca = { chave: string; valorCentavos: number; capacidade: Capacidade; terminal?: string; expiraEm?: string; descricao: string };
export type Exibir = { tipo: "qr"; copiaECola: string } | { tipo: "link"; url: string } | { tipo: "terminal" };
export type Resultado = { situacao: Situacao; valorPagoCentavos?: number; autorizacao?: Autorizacao; motivo?: string };

export interface Conector {
  criar(p: PedidoCobranca): Promise<{ referencia: string; exibir: Exibir }>;
  consultar(referencia: string): Promise<Resultado>;
  /** false = "não dá mais" (já pago ou já no terminal). */
  cancelar(referencia: string): Promise<{ cancelado: boolean }>;
  /** Ausente: o fornecedor não devolve, e o botão some da tela. */
  devolver?(referencia: string, valorCentavos: number): Promise<Resultado>;
  /** Confere a autenticidade do aviso. null = não autêntico. A situação vem sempre de consultar. */
  lerAviso(req: { cabecalhos: Record<string, string>; corpo: string }): Promise<{ referencia: string } | null>;
  testar(): Promise<{ ok: true } | { ok: false; motivo: string }>;
}

export const SITUACOES: Situacao[] = ["criada", "aguardando", "paga", "recusada", "cancelada", "expirada", "devolvida", "desconhecida"];
export const CAPACIDADES: Capacidade[] = ["pix", "link_cartao", "maquininha"];
export const FINAIS: Situacao[] = ["paga", "recusada", "cancelada", "expirada", "devolvida"];

export type TipoErroFornecedor = "fora_do_ar" | "credencial" | "recusado";
/** Erro do lado do fornecedor. A mensagem é só para o registro (cobranca_eventos), nunca para a tela. */
export class ErroFornecedor extends Error {
  tipo: TipoErroFornecedor;
  constructor(tipo: TipoErroFornecedor, msg: string) {
    super(msg);
    this.tipo = tipo;
  }
}
