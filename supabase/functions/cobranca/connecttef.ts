// Fornecedor ConnectTEF: maquininhas Smart POS (L400 da Rede, P2 da Stone) pela API em nuvem (t-ctef, etapa 5, 03/12/2026).
// Doc pública: https://connecttef.com.br/docs/smartpos-erp-web-api (lida em 03/12/2026) + coleção Postman deles.
// Decisão do dono (03/12): o Commandah REVENDE a ConnectTEF. A chave da API e a senha do aviso são do servidor
// (secrets CONNECTTEF_CHAVE_TESTE / CONNECTTEF_CHAVE / CONNECTTEF_TOKEN_AVISO); o estabelecimento informa o CNPJ
// (documentoCliente) e o código de cada maquininha (smartposId). Em teste: POS-HML-APROVADO e POS-HML-FALHA.
// - Não há rota de consulta: o resultado chega só pelo aviso (webhook) autenticado por "Authorization: Bearer <senha>".
// - Cancelar uma cobrança já mandada: a rota "remover da fila" não está documentada. O servico encerra só no Commandah
//   (o caixa cancela na maquininha); pagamento que chegue depois vai para Conferir (pago_apos_encerrar).
// - Estorno: exige os dados da aprovação (guardados em dados_autorizacao); fica para quando a tela de devolução existir.
// Sem imports externos nem Deno.*: roda também no Node da bancada (fn/t-connecttef.test.mts).
import { type Aviso, type Conector, type PedidoCobranca, type Resultado, ErroFornecedor } from "./contrato.ts";

export const CONNECTTEF_URL = "https://api.connecttef.com.br";

export type OpcoesConnectTef = {
  chave: string; documento: string; tokenAviso: string;
  razaoSocial?: string; email?: string; whatsapp?: string;
  fetch?: (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<Response>;
  uuid?: () => string; tempoMs?: number;
  /** Só bancada (ConnectTEF falsa). Em produção fica vazio e vale CONNECTTEF_URL. */
  base?: string;
};

const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
function iguais(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const texto = (v: unknown, max = 120) => (v === undefined || v === null || v === "") ? undefined : String(v).slice(0, max);

export function criarConnectTef(o: OpcoesConnectTef): Conector {
  o = { ...o, chave: String(o.chave || "").trim(), tokenAviso: String(o.tokenAviso || "").trim() }; // espaço ou quebra de linha colados junto com o secret
  const documento = digitos(o.documento);
  const f = o.fetch || ((url, init) => fetch(url, init));
  const base = (o.base || CONNECTTEF_URL).replace(/\/+$/, "");

  async function chamar(metodo: string, caminho: string, corpo?: unknown): Promise<{ status: number; json: any }> {
    if (!o.chave) throw new ErroFornecedor("credencial", "ConnectTEF: chave da API não configurada no servidor");
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), o.tempoMs ?? 15000);
    let r: Response;
    try {
      const headers: Record<string, string> = { "x-api-key": o.chave };
      if (corpo !== undefined) headers["Content-Type"] = "application/json";
      r = await f(base + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: ctl.signal });
    } catch (e) {
      throw new ErroFornecedor("fora_do_ar", `ConnectTEF: sem resposta (${(e as Error)?.name || "erro"})`);
    } finally {
      clearTimeout(t);
    }
    const bruto = await r.text().catch(() => "");
    let json: any = null;
    try { json = bruto ? JSON.parse(bruto) : null; } catch { json = null; }
    return { status: r.status, json };
  }
  function erroDe(status: number, json: any): ErroFornecedor {
    const cod = texto(json?.erro?.codigo, 60), msg = texto(json?.erro?.mensagem, 140);
    const t = `ConnectTEF ${status}${cod ? " " + cod : ""}${msg ? ": " + msg : ""}`;
    if (status === 401 || status === 403) return new ErroFornecedor("credencial", t);
    if (status >= 500 || status === 0) return new ErroFornecedor("fora_do_ar", t);
    if (cod === "FORMA_PAGAMENTO_INVALIDA") return new ErroFornecedor("recusado", `A maquininha não aceita esta forma ou estas parcelas (${t}).`);
    return new ErroFornecedor("recusado", t);
  }

  return {
    semConsulta: true,

    async criar(p: PedidoCobranca) {
      if (p.capacidade !== "maquininha") throw new ErroFornecedor("recusado", "ConnectTEF: só cobra na maquininha");
      const smartposId = String(p.terminal || "").trim();
      if (!smartposId) throw new ErroFornecedor("recusado", "ConnectTEF: maquininha sem código (smartposId)");
      // Referência: UUID no começo, nova a cada tentativa (exigência da ConnectTEF; repetida = 409).
      const referencia = p.referencia || (o.uuid || (() => crypto.randomUUID()))();
      const r = await chamar("POST", "/v1/payments", {
        referencia, documentoCliente: documento, smartposId, valorCentavos: p.valorCentavos,
        modoExecucao: "imediato", opcoes: { permitirMultiplasFormasPagamento: false },
        // 04/12 (pedido do dono): depois de aprovado, a maquininha pergunta a segunda via ("O operador escolhe a via no
        // terminal", doc ConnectTEF: comprovante.solicitarSegundaVia).
        // t-ctef-vias (10/12, dono, Festa do Branco): "perguntar" = nada sai sozinho; a maquininha mostra a via do cliente e
        // a da loja e pergunta (visualizar + solicitarSegundaVia, doc ConnectTEF "comprovante").
        comprovante: p.vias === "perguntar"
          ? { imprimir: { cliente: false, loja: false }, visualizar: { cliente: true, loja: true }, solicitarSegundaVia: true }
          : { imprimir: { cliente: true, loja: false }, solicitarSegundaVia: true },
        // t-rec3 (03/12): o sistema decide forma e parcelas; parcelamento só no crédito com mais de 1 parcela (regra da API).
        ...(p.forma ? { formaPagamento: p.forma } : {}),
        ...(p.parcelas ? { parcelas: p.parcelas } : {}),
        ...(p.forma === "credito" && (p.parcelas || 1) > 1 && p.parcelamento ? { parcelamento: p.parcelamento } : {}),
      });
      if (r.status < 200 || r.status >= 300) throw erroDe(r.status, r.json);
      return { referencia, exibir: { tipo: "terminal" as const } };
    },

    // Sem rota de consulta (semConsulta): o servico não chama; se chamar, não muda nada.
    async consultar(): Promise<Resultado> { return { situacao: "aguardando" }; },

    async cancelar() { return { cancelado: false }; },

    async lerAviso({ cabecalhos, corpo }): Promise<Aviso | null> {
      const auth = String(cabecalhos["authorization"] || "");
      if (!o.tokenAviso || !iguais(auth, `Bearer ${o.tokenAviso}`)) return null;
      let j: any;
      try { j = JSON.parse(corpo); } catch { return null; }
      if (!j || typeof j !== "object") return null;
      const d = j.dados || {};
      const ref = typeof d.referencia === "string" ? d.referencia : (typeof j.referencia === "string" ? j.referencia : "");
      const referencia = ref.slice(0, 120);
      const terminal = typeof d.smartposId === "string" && d.smartposId ? d.smartposId.slice(0, 120) : undefined;
      if (j.tipo === "pagamento.aprovado") {
        const a = d.autorizacao || {};
        const valor = Number.isInteger(d.valorCentavos) ? d.valorCentavos : undefined;
        return {
          referencia, terminal,
          resultado: {
            situacao: "paga", valorPagoCentavos: valor,
            autorizacao: {
              bandeira: texto(d.bandeiraCartao, 40), parcelas: Number.isInteger(d.parcelas) ? d.parcelas : undefined,
              forma: texto(d.formaPagamento, 20), nsu: texto(a.numeroTransacao, 60), autorizacao: texto(a.codigo, 80),
              dados_finalizacao: texto(a.dadosFinalizacao, 250), tipo_pagamento: texto(a.tipoPagamento, 20),
              data_transacao: texto(a.dataTransacao, 20), hora_transacao: texto(a.horaTransacao, 20),
              mensagem: texto(d.resultadoSmartPOS?.mensagemOperador, 200),
            },
          },
        };
      }
      if (j.tipo === "pagamento.recusado") {
        return { referencia, terminal, resultado: { situacao: "recusada", motivo: texto(d.resultadoSmartPOS?.mensagemOperador, 200) || "Recusado na maquininha" } };
      }
      // t-ctef-ativar: a maquininha leu o QR ("Vincular PDV"); a referência é a da ativação.
      if (j.tipo === "smartpos.identificado") {
        return terminal ? { referencia, identificado: { codigo: terminal } } : { referencia };
      }
      // estorno.*, impressão: autênticos, sem efeito na cobrança.
      return { referencia };
    },

    // t-ctef-imprimir (10/12, pedido do dono para a Festa do Branco): POST /v1/print-jobs (doc "Solicitar impressão" e
    // coleção oficial). O conteúdo vai em base64 e precisa ser IMAGEM: texto em base64 derruba o app da maquininha
    // ("Bitmap.getWidth() on a null object reference", teste no clube 10/12). O resultado chega no aviso
    // (impressao.concluida / impressao.falhou) e não mexe em cobrança nenhuma.
    async imprimir(terminal: string, imagemBase64: string) {
      const smartposId = String(terminal || "").trim();
      if (!smartposId) throw new ErroFornecedor("recusado", "ConnectTEF: maquininha sem código (smartposId)");
      const referencia = (o.uuid || (() => crypto.randomUUID()))();
      const r = await chamar("POST", "/v1/print-jobs", { referencia, documentoCliente: documento, smartposId, conteudo: { tipo: "base64", base64: String(imagemBase64 || "") } });
      if (r.status < 200 || r.status >= 300) throw erroDe(r.status, r.json);
      return { referencia };
    },

    // t-ctef-ativar: POST /qrcode (coleção oficial). Com a chave de teste, a ConnectTEF simula a leitura e manda
    // POS-HML-APROVADO e POS-HML-FALHA no aviso, em qualquer ordem.
    async gerarQr(referencia: string) {
      if (documento.length !== 14 && documento.length !== 11) throw new ErroFornecedor("recusado", "ConnectTEF: CNPJ do estabelecimento não informado");
      const r = await chamar("POST", "/qrcode", { documentoCliente: documento, referencia });
      if (r.status < 200 || r.status >= 300) throw erroDe(r.status, r.json);
      const qrCode = typeof r.json?.qrCode === "string" ? r.json.qrCode.slice(0, 500) : "";
      if (!qrCode) throw new ErroFornecedor("fora_do_ar", "ConnectTEF: resposta sem QR Code");
      const exp = Number(r.json?.expiresAt);
      return { qrCode, expiraEm: Number.isFinite(exp) && exp > 0 ? new Date(exp * 1000).toISOString() : undefined };
    },

    async testar() {
      if (documento.length !== 14 && documento.length !== 11) return { ok: false as const, motivo: "Informe o CNPJ do estabelecimento (14 números)." };
      if (!o.tokenAviso) return { ok: false as const, motivo: "A senha do aviso da ConnectTEF não está configurada no servidor." };
      let r: { status: number; json: any };
      try { r = await chamar("GET", `/v1/customers/${documento}`); }
      catch (e) { return { ok: false as const, motivo: e instanceof ErroFornecedor && e.tipo === "credencial" ? "A chave da ConnectTEF não está configurada no servidor." : "A ConnectTEF não respondeu. Tente de novo." }; }
      if (r.status >= 200 && r.status < 300) return { ok: true as const };
      // 03/12 (diagnóstico pedido pelo dono): mostra o status e o código/mensagem devolvidos, para saber se é a chave
      // (gateway: {"message":"Forbidden"}) ou o CNPJ (erro.codigo da ConnectTEF). Nada disso é segredo.
      // 03/12: com a chave de teste a ConnectTEF não deixa consultar cliente (403 AMBIENTE_NAO_PERMITIDO), mas a chave
      // foi aceita (o pagamento de teste passou). Conta como conexão ok.
      if (r.status === 403 && r.json?.erro?.codigo === "AMBIENTE_NAO_PERMITIDO") return { ok: true as const };
      if (r.status === 401 || r.status === 403) {
        const det = texto(r.json?.erro?.codigo, 60) || texto(r.json?.erro?.mensagem, 140) || texto(r.json?.message, 80);
        return { ok: false as const, motivo: `A ConnectTEF recusou a chave da API (ou ela não vale para este CNPJ). Resposta ${r.status}${det ? ": " + det : ""}.` };
      }
      if (r.status === 404) {
        if (!o.razaoSocial) return { ok: false as const, motivo: "CNPJ ainda não cadastrado na ConnectTEF. Preencha a razão social para o Commandah cadastrar." };
        let c: { status: number; json: any };
        try {
          c = await chamar("POST", "/v1/customers", {
            identificadorRequisicao: `commandah-${documento}`, documentoCliente: documento, razaoSocial: o.razaoSocial,
            ...(o.email ? { email: o.email } : {}), ...(o.whatsapp ? { whatsapp: digitos(o.whatsapp) } : {}),
          });
        } catch { return { ok: false as const, motivo: "A ConnectTEF não respondeu ao cadastro. Tente de novo." }; }
        if (c.status >= 200 && c.status < 300) return { ok: true as const };
        return { ok: false as const, motivo: `A ConnectTEF não aceitou o cadastro do CNPJ (${texto(c.json?.erro?.codigo, 60) || c.status}).` };
      }
      return { ok: false as const, motivo: `A ConnectTEF respondeu ${r.status}${r.json?.erro?.codigo ? " (" + texto(r.json.erro.codigo, 60) + ")" : ""}.` };
    },
  };
}
