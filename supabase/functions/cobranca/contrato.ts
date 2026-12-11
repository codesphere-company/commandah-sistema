// Contrato que todo fornecedor de recebimento cumpre (t-rec, etapa 1, 03/12/2026).
// Desenho: docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md, item 3.
// Sem imports externos nem Deno.*: o módulo roda também no Node da bancada (TS sem tipos).
// Por isso, nada de enum nem "parameter properties" (o Node só apaga tipos, não traduz).

export type Situacao = "criada" | "aguardando" | "paga" | "recusada" | "cancelada" | "expirada" | "devolvida" | "desconhecida";
export type Capacidade = "pix" | "link_cartao" | "maquininha";
export type Autorizacao = {
  bandeira?: string; parcelas?: number; nsu?: string; autorizacao?: string; final_cartao?: string; mensagem?: string;
  // t-ctef (03/12): forma escolhida na maquininha e os dados que o estorno da TEF house exige de volta, exatamente como vieram.
  forma?: string; dados_finalizacao?: string; tipo_pagamento?: string; data_transacao?: string; hora_transacao?: string;
};
export type FormaMaquininha = "debito" | "credito" | "pix" | "voucher";
export type Parcelamento = "estabelecimento" | "administradora";
export const FORMAS_MAQUININHA: FormaMaquininha[] = ["debito", "credito", "pix", "voucher"];
export const PARCELAMENTOS: Parcelamento[] = ["estabelecimento", "administradora"];
export type PedidoCobranca = {
  chave: string; valorCentavos: number; capacidade: Capacidade; terminal?: string; expiraEm?: string; descricao: string;
  /** t-rec3 (03/12): o sistema decide a forma e as parcelas (decisão do dono); fornecedor que não aceita ignora. */
  forma?: FormaMaquininha; parcelas?: number; parcelamento?: Parcelamento;
  /** t-ctef: referência já gravada no banco ANTES do envio (fornecedor semConsulta): o aviso pode chegar antes da resposta. */
  referencia?: string;
  /** t-ctef-vias (10/12, dono): "perguntar" = nenhuma via sai sozinha; a maquininha mostra as duas e pergunta. */
  vias?: "perguntar";
};
export type Exibir = { tipo: "qr"; copiaECola: string } | { tipo: "link"; url: string } | { tipo: "terminal" };
export type Resultado = { situacao: Situacao; valorPagoCentavos?: number; autorizacao?: Autorizacao; motivo?: string };
/** Aviso autêntico. resultado só vem de fornecedor sem consulta (semConsulta): o aviso dele é a confirmação. */
export type Aviso = {
  referencia: string; resultado?: Resultado; /** maquininha que respondeu (conferida com a da cobrança) */ terminal?: string;
  /** t-ctef-ativar: a maquininha leu o QR de ativação (referencia = a da ativação); traz o código dela. */
  identificado?: { codigo: string };
};

export interface Conector {
  /** t-ctef: true = o fornecedor não tem rota de consulta (ConnectTEF); a situação chega só pelo aviso autenticado. */
  semConsulta?: boolean;
  criar(p: PedidoCobranca): Promise<{ referencia: string; exibir: Exibir }>;
  consultar(referencia: string): Promise<Resultado>;
  /** false = "não dá mais" (já pago ou já no terminal). */
  cancelar(referencia: string): Promise<{ cancelado: boolean }>;
  /** Ausente: o fornecedor não devolve, e o botão some da tela. */
  devolver?(referencia: string, valorCentavos: number): Promise<Resultado>;
  /** Confere a autenticidade do aviso. null = não autêntico. A situação vem de consultar, salvo semConsulta (vem no aviso). */
  lerAviso(req: { cabecalhos: Record<string, string>; corpo: string }): Promise<Aviso | null>;
  testar(): Promise<{ ok: true } | { ok: false; motivo: string }>;
  /** t-ctef-ativar: QR Code que a maquininha lê para se ligar ao estabelecimento (o código dela chega no aviso). */
  gerarQr?(referencia: string): Promise<{ qrCode: string; expiraEm?: string }>;
  /** t-ctef-imprimir (10/12): manda uma imagem (PNG em base64) para a impressora da maquininha (terminal = código dela).
   *  Ausente: não imprime. */
  imprimir?(terminal: string, imagemBase64: string): Promise<{ referencia: string }>;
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
