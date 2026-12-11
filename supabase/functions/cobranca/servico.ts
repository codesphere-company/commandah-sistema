// Regras da Edge Function "cobranca" (t-rec, etapa 1, 03/12/2026), sem HTTP nem Supabase: o banco entra
// por injeção (index.ts passa o supabase-js; a bancada passa o Postgres local). Desenho: item 4.
// - Pago só com confirmação do fornecedor: toda situação vem de consultar (o aviso só diz "olhe esta"). Exceção t-ctef:
//   fornecedor sem rota de consulta (semConsulta, ex. ConnectTEF) confirma no próprio aviso autenticado.
// - A baixa é do banco (cobranca_situacao, uma vez só). Aqui só se traduz e se chama na ordem certa.
// - Segredo nunca vai para a tela nem para o registro: toda mensagem do fornecedor passa por limpar().
import { type Aviso, type Capacidade, type Conector, type Exibir, type FormaMaquininha, type Parcelamento, type Resultado, CAPACIDADES, ErroFornecedor, FORMAS_MAQUININHA, PARCELAMENTOS } from "./contrato.ts";
import { type Campo, type EnvCobranca, catalogo, fornecedor } from "./fornecedores.ts";

export type Quem = { tenantId: string; papel: string; nome: string; admin: boolean; podeReceber: boolean; podeCobrarVenda?: boolean };
type Linha = Record<string, any>;
export type Banco = {
  /** Como o supabase-js: linha composta = objeto, setof = lista, escalar = valor, void = null. Lança Error(message). */
  rpc(nome: string, args: Record<string, unknown>): Promise<any>;
  conector(id: string): Promise<Linha | null>;
  cobranca(id: string): Promise<Linha | null>;
  terminal(id: string): Promise<Linha | null>;
  uso(tenantId: string, uso: string): Promise<string | null>;
  cobrancaPorReferencia(conectorId: string, referencia: string): Promise<Linha | null>;
  /** t-ctef: aviso único do fornecedor revendido (um endereço para todos os estabelecimentos); a referência é UUID. */
  cobrancaPorReferenciaGlobal(referencia: string): Promise<Linha | null>;
  /** t-ctef (revenda): documento (só dígitos) já ligado a conector do mesmo fornecedor em OUTRO estabelecimento? */
  documentoEmOutro(fornecedor: string, campo: string, documento: string, tenantId: string): Promise<boolean>;
  /** t-ctef (revenda): código de maquininha já ligado a conector do mesmo fornecedor em OUTRO estabelecimento? */
  terminalEmOutro(fornecedor: string, codigo: string, tenantId: string): Promise<boolean>;
  /** t-ctef-ativar: ativação por QR (pagamento_ativacoes). */
  ativacaoCriar(a: { referencia: string; tenant_id: string; conector_id: string; maquininha_id: string; expira_em: string }): Promise<void>;
  ativacaoExpira(referencia: string, expiraEm: string): Promise<void>;
  ativacao(referencia: string): Promise<Linha | null>;
  /** Grava o resultado só se ainda não concluída; true = esta chamada concluiu. */
  ativacaoConcluir(referencia: string, r: { codigo?: string; motivo?: string }): Promise<boolean>;
  /** Etapa 2: a cobrança de fiado aberta (criada, aguardando ou desconhecida) do cliente, ou null. */
  fiadoAberta(tenantId: string, memberId: string): Promise<Linha | null>;
  /** t-rec3: a cobrança aberta (criada, aguardando, desconhecida) da maquininha, ou null. */
  terminalAberta(terminalId: string): Promise<Linha | null>;
  /** t-rec3: configuração "Permite parcelar" do estabelecimento (app_data cantina2:settings; ausente = sim). */
  permiteParcelar(tenantId: string): Promise<boolean>;
};
type Deps = {
  banco: Banco;
  env: EnvCobranca;
  agora: () => Date;
  /** Só para teste: troca a montagem do conector. */
  montar?: (k: Linha, segredos: Record<string, string>) => Conector;
  /** Etapa 2: endereço do site para o link de pagamento (padrão https://commandah.com.br). */
  site?: string;
  /** Mercado Pago (04/12): endereço das Edge Functions (SUPABASE_URL/functions/v1), para o aviso. */
  funcoes?: string;
  /** Só para teste: gera o token público. */
  token?: () => string;
};

export class ErroPublico extends Error {
  status: number;
  // t-rec3 (revisão final I1): true = garantido que nada foi criado nem enviado ao fornecedor. Só então a tela
  // oferece "Lançar sem integração"; sem a marca pode haver cobrança viva na maquininha (risco de cobrar duas vezes).
  naoEnviada?: boolean;
  constructor(status: number, msg: string, naoEnviada = false) {
    super(msg);
    this.status = status;
    if (naoEnviada) this.naoEnviada = true;
  }
}
const naoFoi = (status: number, msg: string) => new ErroPublico(status, msg, true);

const ORIGENS = ["fiado", "venda", "cardapio"];
// t-ctef: fornecedor sem consulta e sem aviso por este tempo (ou passado o expira_em) expira; pago depois vai para Conferir.
const SEM_AVISO_MS = 15 * 60 * 1000;
// Etapa 2 (fiado por link): o link vale 3 dias (resposta 1 do dono); a página pública consulta o fornecedor no
// máximo a cada 10 s por cobrança e cada IP faz até 60 chamadas por minuto.
const VALIDADE_FIADO_MS = 3 * 86400000;
const CONSULTA_PUBLICA_MS = 10000;
// Revisão final I2: 600 (Wi-Fi do clube e CGNAT põem vários clientes no mesmo IP; cada página consulta 12 vezes por minuto).
const LIMITE_IP_MINUTO = 600;
const TOKEN_OK = /^[A-Za-z0-9_-]{16,128}$/;
function tokenNovo(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
function reais(centavos: number): string {
  return "R$ " + (centavos / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
function diaMes(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(d);
}
const ABERTAS = ["criada", "aguardando", "desconhecida"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Erros do banco com código → frase para a tela.
function traduzir(e: unknown): never {
  const m = String((e as { message?: string })?.message || "");
  if (m.includes("COBRANCA_ABERTA")) throw new ErroPublico(409, "Já existe uma cobrança em andamento para isto.");
  if (m.includes("COBRANCA_EM_ANDAMENTO")) throw new ErroPublico(409, "Esta cobrança já está sendo enviada. Aguarde um instante.");
  if (m.includes("TERMINAL_OCUPADO")) throw new ErroPublico(409, "A maquininha está ocupada com outra cobrança.");
  if (m.includes("CONECTOR_INDISPONIVEL")) throw new ErroPublico(409, "Este recebimento está pausado ou não atende esta forma.");
  if (m.includes("CONECTOR_EM_USO")) throw new ErroPublico(409, "Há cobrança em andamento neste recebimento.");
  if (m.includes("CHAVE_INVALIDA")) throw new ErroPublico(400, "Pedido inválido.");
  if (m.includes("TELEFONE_INVALIDO")) throw new ErroPublico(400, "Telefone inválido: informe DDD e número.");
  console.error("[cobranca] banco:", m);
  throw new ErroPublico(500, "Não foi possível registrar agora. Tente de novo.");
}

export function servico(deps: Deps) {
  const { banco, env, agora } = deps;
  const site = (deps.site || "https://commandah.com.br").replace(/\/+$/, "");
  const novoToken = deps.token || tokenNovo;
  const porIp = new Map<string, { n: number; desde: number }>();
  const ultimaConsulta = new Map<string, number>();

  async function segredosDe(k: Linha): Promise<Record<string, string>> {
    const s = await banco.rpc("conector_segredos", { p_id: k.id });
    return (s && typeof s === "object") ? s as Record<string, string> : {};
  }
  function limpar(msg: unknown, segredos: Record<string, string>): string {
    let t = String((msg as { message?: string })?.message ?? msg ?? "");
    for (const v of Object.values(segredos)) if (v && String(v).length >= 3) t = t.split(String(v)).join("***");
    return t.slice(0, 200);
  }
  async function montar(k: Linha): Promise<{ con: Conector; segredos: Record<string, string> }> {
    const segredos = await segredosDe(k);
    if (deps.montar) return { con: deps.montar(k, segredos), segredos };
    const f = fornecedor(String(k.fornecedor), env);
    if (!f) throw new ErroPublico(409, "Este fornecedor não está disponível.");
    // Mercado Pago (04/12): o aviso de cada conector vai para /functions/v1/cobranca/aviso/<id do conector>.
    const avisoUrl = deps.funcoes ? `${deps.funcoes.replace(/\/+$/, "")}/cobranca/aviso/${k.id}` : undefined;
    return { con: f.fabrica(k.dados_publicos || {}, segredos, k.ambiente, { avisoUrl }), segredos };
  }
  async function conectorDo(q: Quem, id: string): Promise<Linha> {
    const k = id ? await banco.conector(id) : null;
    if (!k || k.tenant_id !== q.tenantId) throw new ErroPublico(404, "Recebimento não encontrado.");
    return k;
  }
  async function cobrancaDo(q: Quem, id: string): Promise<Linha> {
    const c = id ? await banco.cobranca(id) : null;
    if (!c || c.tenant_id !== q.tenantId) throw new ErroPublico(404, "Cobrança não encontrada.");
    return c;
  }
  function soAdmin(q: Quem) { if (!q.admin) throw new ErroPublico(403, "Só o administrador cadastra recebimentos."); }
  function podeReceber(q: Quem) { if (!q.podeReceber) throw new ErroPublico(403, "Sem permissão para receber."); }
  // 04/12: garçom (permissão "comandas") só cobra venda na maquininha; o resto continua pedindo podeReceber.
  function podeCobrarVenda(q: Quem) { if (!q.podeReceber && !q.podeCobrarVenda) throw new ErroPublico(403, "Sem permissão para receber."); }
  function soVendaSeNaoRecebe(q: Quem, c: Linha) { if (!q.podeReceber && c.origem !== "venda") throw new ErroPublico(403, "Sem permissão para receber."); }

  async function situacao(id: string, r: Resultado, evento: string, referencia: string | null = null): Promise<Linha> {
    const dados: Record<string, unknown> = { ...(r.autorizacao || {}) };
    if (r.motivo) dados.mensagem = r.motivo;
    try {
      return await banco.rpc("cobranca_situacao", {
        p_id: id, p_situacao: r.situacao, p_referencia: referencia,
        p_valor_pago: r.valorPagoCentavos ?? null, p_dados: dados, p_evento: evento,
      });
    } catch (e) { return traduzir(e); }
  }
  async function consultarNoFornecedor(c: Linha, evento: string): Promise<Linha> {
    const k = await banco.conector(c.conector_id);
    if (!k || !c.referencia) return c;
    const { con, segredos } = await montar(k);
    if (con.semConsulta) return c; // t-ctef: a situação chega só pelo aviso; não grava evento a cada minuto
    try {
      return await situacao(c.id, await con.consultar(c.referencia), evento);
    } catch (e) {
      if (e instanceof ErroPublico) throw e;
      await situacao(c.id, { situacao: c.situacao, motivo: limpar(e, segredos) }, "erro");
      throw new ErroPublico(502, `Não deu para falar com ${k.apelido} agora. Tente de novo.`);
    }
  }
  // Pede ao fornecedor para cancelar. Se não dá mais (já paga ou já no terminal), consulta e segue até o final.
  async function cancelarNoFornecedor(c: Linha): Promise<Linha> {
    const k = await banco.conector(c.conector_id);
    if (!c.referencia || !k) return await situacao(c.id, { situacao: "cancelada" }, "cancelar");
    const { con, segredos } = await montar(k);
    // t-rec3 (revisão final C1): sem rota de cancelar no fornecedor, NÃO encerra aqui. A operação segue na tela da
    // maquininha; encerrar liberaria cobrar de novo e o cliente pagaria duas vezes. Fica aberta até o aviso (paga ou
    // recusada, quando o caixa cancela na maquininha) ou até vencer em 15 min (verificar). Substitui a revisão I2 do #488.
    if (con.semConsulta) return c;
    let r: { cancelado: boolean };
    try { r = await con.cancelar(c.referencia); }
    catch (e) {
      await situacao(c.id, { situacao: c.situacao, motivo: limpar(e, segredos) }, "erro");
      throw new ErroPublico(502, `Não deu para falar com ${k.apelido} agora. Tente de novo.`);
    }
    if (r.cancelado) return await situacao(c.id, { situacao: "cancelada" }, "cancelar");
    return await consultarNoFornecedor(c, "consulta");
  }

  // t-ctef-ativar: aviso smartpos.identificado. Liga a maquininha cadastrada (da ativação) ao código que a ConnectTEF
  // mandou. Com a chave de teste chegam POS-HML-APROVADO e POS-HML-FALHA: a FALHA (simula erro) é ignorada.
  // Ativação desconhecida, vencida ou já concluída: 200 sem mudar nada (não fica reenviando).
  async function ligarMaquininha(fornecedorId: string, referencia: string, codigo: string): Promise<{ status: number }> {
    let a: Linha | null;
    try { a = await banco.ativacao(referencia); } catch { return { status: 500 }; }
    if (!a || a.concluida_em) return { status: 200 };
    if (new Date(a.expira_em).getTime() + 5 * 60000 < agora().getTime()) return { status: 200 }; // folga para aviso atrasado
    if (/^POS-HML-FALHA$/i.test(codigo)) return { status: 200 };
    const k = await banco.conector(a.conector_id);
    if (!k || k.fornecedor !== fornecedorId) return { status: 200 };
    if (await banco.terminalEmOutro(fornecedorId, codigo, a.tenant_id)) {
      await banco.ativacaoConcluir(referencia, { motivo: "Esta maquininha já está ligada a outro estabelecimento no Commandah." });
      return { status: 200 };
    }
    try {
      await banco.rpc("pagamento_terminal_definir", { p_tenant: a.tenant_id, p_maquininha: a.maquininha_id, p_conector: a.conector_id, p_codigo: codigo });
    } catch (e) {
      console.error("[cobranca] ativar maquininha:", (e as Error)?.message);
      const m = String((e as Error)?.message || "");
      await banco.ativacaoConcluir(referencia, { motivo: m.includes("TERMINAL_OCUPADO") ? "A maquininha tem uma cobrança em andamento. Tente de novo depois." : m.includes("CONECTOR_INDISPONIVEL") ? "Marque Maquininha no recebimento e salve antes de ativar." : "Este código já está ligado a outra maquininha deste estabelecimento." });
      return { status: 200 };
    }
    await banco.ativacaoConcluir(referencia, { codigo });
    return { status: 200 };
  }

  const api = {
    fornecedores() {
      return catalogo(env).map(({ id, nome, capacidades, campos, terminal }) => ({ id, nome, capacidades, campos, terminal }));
    },

    async salvarConector(q: Quem, b: {
      id?: string; fornecedor: string; apelido: string; capacidades: string[]; ambiente: string;
      publicos: Record<string, string>; segredos?: Record<string, string>;
      terminais?: { maquininhaId: string; codigo: string }[]; situacao?: "ativo" | "pausado";
    }): Promise<{ id: string }> {
      soAdmin(q);
      const f = fornecedor(String(b.fornecedor || ""), env);
      if (!f) throw new ErroPublico(400, "Fornecedor indisponível.");
      const apelido = String(b.apelido || "").trim().replace(/\s+/g, " ");
      if (apelido.length < 1 || apelido.length > 60) throw new ErroPublico(400, "O apelido precisa ter de 1 a 60 caracteres.");
      if (b.ambiente !== "teste" && b.ambiente !== "producao") throw new ErroPublico(400, "Escolha teste ou produção.");
      const caps = Array.isArray(b.capacidades) ? [...new Set(b.capacidades)] : [];
      if (!caps.length || caps.some((c) => !f.capacidades.includes(c as Capacidade))) throw new ErroPublico(400, "Escolha o que este recebimento atende.");
      const pega = (origem: Record<string, string> | undefined, segredo: boolean) => {
        const o: Record<string, string> = {};
        for (const c of f.campos.filter((x: Campo) => x.segredo === segredo)) {
          const v = String(origem?.[c.nome] ?? "").trim();
          if (v.length > 2000) throw new ErroPublico(400, `${c.rotulo}: texto longo demais.`);
          if (v) o[c.nome] = v;
        }
        return o;
      };
      const publicos = pega(b.publicos, false), segredos = pega(b.segredos, true);
      let antigo: Linha | null = null;
      if (b.id) antigo = await conectorDo(q, b.id);
      if (f.revenda) {
        const campo = f.revenda.campoDocumento;
        const doc = String(publicos[campo] || antigo?.dados_publicos?.[campo] || "").replace(/\D/g, "");
        if (doc.length !== 14 && doc.length !== 11) throw new ErroPublico(400, "Informe o CNPJ do estabelecimento (14 números).");
        if (await banco.documentoEmOutro(f.id, campo, doc, q.tenantId)) throw new ErroPublico(409, "Este CNPJ já está ligado a outro estabelecimento no Commandah. Fale com o suporte.");
        for (const t of b.terminais || []) {
          const cod = String(t.codigo ?? "").trim();
          if (cod && await banco.terminalEmOutro(f.id, cod, q.tenantId)) throw new ErroPublico(409, `A maquininha ${cod} já está ligada a outro estabelecimento no Commandah.`);
        }
      }
      for (const c of f.campos.filter((x: Campo) => x.obrigatorio)) {
        const tem = c.segredo ? (segredos[c.nome] || (antigo && antigo.segredos_id)) : publicos[c.nome];
        if (!tem) throw new ErroPublico(400, `Preencha ${c.rotulo}.`);
      }
      let id: string;
      try {
        id = await banco.rpc("conector_salvar", {
          p_tenant: q.tenantId, p_id: b.id || null, p_fornecedor: f.id, p_apelido: apelido, p_capacidades: caps,
          p_ambiente: b.ambiente, p_publicos: publicos, p_segredos: Object.keys(segredos).length ? segredos : null, p_por: q.nome,
        });
        if (b.situacao) await banco.rpc("conector_situacao", { p_tenant: q.tenantId, p_id: id, p_situacao: b.situacao, p_por: q.nome });
        for (const t of b.terminais || []) {
          await banco.rpc("pagamento_terminal_definir", { p_tenant: q.tenantId, p_maquininha: String(t.maquininhaId), p_conector: id, p_codigo: String(t.codigo ?? "") });
        }
      } catch (e) { return traduzir(e); }
      return { id };
    },

    async definirUso(q: Quem, uso: string, conectorId: string | null): Promise<void> {
      soAdmin(q);
      if (!CAPACIDADES.includes(uso as Capacidade)) throw new ErroPublico(400, "Uso inválido.");
      if (conectorId) await conectorDo(q, conectorId);
      try { await banco.rpc("pagamento_uso_definir", { p_tenant: q.tenantId, p_uso: uso, p_conector: conectorId || null }); }
      catch (e) { traduzir(e); }
    },

    async testarConector(q: Quem, id: string): Promise<{ ok: boolean; motivo?: string }> {
      soAdmin(q);
      const k = await conectorDo(q, id);
      const { con, segredos } = await montar(k);
      try { return await con.testar(); }
      catch (e) { return { ok: false, motivo: limpar(e, segredos) || "O fornecedor não respondeu." }; }
    },

    // t-ctef-ativar: QR que a maquininha lê ("Vincular PDV"). A ativação é gravada ANTES de pedir o QR, para o aviso
    // (que pode chegar logo, e com a chave de teste chega sozinho) sempre achar a referência.
    async ativarMaquininha(q: Quem, b: { conectorId: string; maquininhaId: string }): Promise<{ referencia: string; qrCode: string; expiraEm: string }> {
      soAdmin(q);
      const maquininhaId = String(b?.maquininhaId || "").trim();
      if (!maquininhaId || maquininhaId.length > 80) throw new ErroPublico(400, "Escolha a maquininha.");
      const k = await conectorDo(q, String(b?.conectorId || ""));
      const { con, segredos } = await montar(k);
      if (!con.gerarQr) throw new ErroPublico(400, "Este recebimento não ativa maquininha por QR Code.");
      const referencia = crypto.randomUUID();
      let expiraEm = new Date(agora().getTime() + 10 * 60000).toISOString();
      await banco.ativacaoCriar({ referencia, tenant_id: q.tenantId, conector_id: k.id, maquininha_id: maquininhaId, expira_em: expiraEm });
      let qr: { qrCode: string; expiraEm?: string };
      try { qr = await con.gerarQr(referencia); }
      catch (e) {
        await banco.ativacaoConcluir(referencia, { motivo: (limpar(e, segredos) || "erro").slice(0, 200) });
        throw new ErroPublico(502, `Não deu para gerar o QR Code: ${limpar(e, segredos) || "o fornecedor não respondeu"}.`);
      }
      if (qr.expiraEm) { expiraEm = qr.expiraEm; await banco.ativacaoExpira(referencia, expiraEm); }
      return { referencia, qrCode: qr.qrCode, expiraEm };
    },

    // t-ctef-imprimir (10/12): ficha impressa na maquininha (Smart POS). Quem pode cobrar a venda pode imprimir.
    // A ficha vem desenhada pelo navegador: PNG em base64 (só a parte depois de "base64,").
    async imprimir(q: Quem, b: { terminalId: string; imagem: string }): Promise<{ ok: true; referencia: string }> {
      podeCobrarVenda(q);
      const imagem = String(b.imagem || "").replace(/^data:image\/png;base64,/, "");
      if (!imagem) throw new ErroPublico(400, "Nada para imprimir.");
      if (!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(imagem)) throw new ErroPublico(400, "A ficha precisa ser uma imagem PNG.");
      if (imagem.length > 700000) throw new ErroPublico(400, "Ficha grande demais para a maquininha.");
      const terminal = b.terminalId ? await banco.terminal(b.terminalId) : null;
      if (!terminal || terminal.tenant_id !== q.tenantId) throw new ErroPublico(404, "Maquininha não encontrada.");
      const k = await conectorDo(q, String(terminal.conector_id || ""));
      const { con, segredos } = await montar(k);
      if (!con.imprimir) throw new ErroPublico(409, "Esta maquininha não imprime pelo Commandah.");
      try { return { ok: true, ...(await con.imprimir(String(terminal.codigo || ""), imagem)) }; }
      catch (e) {
        console.error("[cobranca] imprimir:", limpar(e, segredos));
        if (e instanceof ErroFornecedor && e.tipo === "credencial") throw new ErroPublico(502, "A chave da maquininha não está valendo. Fale com o Commandah.");
        if (e instanceof ErroFornecedor && e.tipo === "fora_do_ar") throw new ErroPublico(502, "O serviço da maquininha não respondeu. Tente de novo.");
        throw new ErroPublico(502, "A maquininha recusou a impressão.");
      }
    },

    async ativacao(q: Quem, referencia: string): Promise<{ situacao: "aguardando" | "ativada" | "expirada" | "falhou"; codigo?: string; motivo?: string }> {
      soAdmin(q);
      const a = /^[0-9a-f-]{36}$/i.test(referencia) ? await banco.ativacao(referencia) : null;
      if (!a || a.tenant_id !== q.tenantId) throw new ErroPublico(404, "Ativação não encontrada.");
      if (a.codigo) return { situacao: "ativada", codigo: a.codigo };
      if (a.concluida_em) return { situacao: "falhou", motivo: a.motivo || undefined };
      if (new Date(a.expira_em).getTime() < agora().getTime()) return { situacao: "expirada" };
      return { situacao: "aguardando" };
    },

    async cobrar(q: Quem, b: { origem: string; origemId: string; valorCentavos: number; capacidade: string; terminalId?: string; chave: string; expiraEm?: string; forma?: string; parcelas?: number; parcelamento?: string; vias?: string }, interno = false):
      Promise<{ cobranca: Linha; exibir?: Exibir }> {
      if (b && b.origem === "venda" && b.capacidade === "maquininha") podeCobrarVenda(q); else podeReceber(q);
      const valor = b.valorCentavos;
      if (!Number.isInteger(valor) || valor <= 0 || valor > 100_000_000) throw naoFoi(400, "Valor inválido.");
      if (!ORIGENS.includes(b.origem)) throw naoFoi(400, "Origem inválida.");
      // Revisão final I4: a de fiado vira pagamento no fiado quando paga; só o cobrarFiado cria (valor = saldo do servidor).
      if (b.origem === "fiado" && !interno) throw naoFoi(400, "Pedido inválido.");
      if (!CAPACIDADES.includes(b.capacidade as Capacidade)) throw naoFoi(400, "Forma inválida.");
      const origemId = String(b.origemId || "").slice(0, 120), chave = String(b.chave || "").slice(0, 120);
      if (!origemId || !chave) throw naoFoi(400, "Pedido inválido.");
      // t-rec3 (03/12, decisão do dono): o sistema decide forma e parcelas; a maquininha recebe pronto.
      let forma: FormaMaquininha | undefined, parcelas: number | undefined, parcelamento: Parcelamento | undefined;
      if (b.forma !== undefined && b.forma !== null && b.forma !== "") {
        if (b.capacidade !== "maquininha" || !FORMAS_MAQUININHA.includes(b.forma as FormaMaquininha)) throw naoFoi(400, "Forma de pagamento inválida.");
        forma = b.forma as FormaMaquininha;
      }
      if (b.parcelas !== undefined && b.parcelas !== null) {
        const n = Number(b.parcelas);
        if (!Number.isInteger(n) || n < 1 || n > 12) throw naoFoi(400, "Número de parcelas inválido.");
        if (n > 1 && forma !== "credito") throw naoFoi(400, "Só o crédito tem parcelas.");
        parcelas = n;
      }
      if (parcelas && parcelas > 1) {
        if (!PARCELAMENTOS.includes(b.parcelamento as Parcelamento)) throw naoFoi(400, "Informe quem paga os juros do parcelamento.");
        if (!(await banco.permiteParcelar(q.tenantId))) throw naoFoi(400, "Este estabelecimento não parcela: crédito só à vista.");
        parcelamento = b.parcelamento as Parcelamento;
      }

      let conectorId: string | null = null, terminal: Linha | null = null;
      if (b.capacidade === "maquininha") {
        terminal = b.terminalId ? await banco.terminal(b.terminalId) : null;
        if (!terminal || terminal.tenant_id !== q.tenantId) throw naoFoi(404, "Maquininha não encontrada.");
        conectorId = terminal.conector_id;
      } else {
        conectorId = await banco.uso(q.tenantId, b.capacidade);
      }
      if (!conectorId) throw naoFoi(409, "Nenhum recebimento configurado para isto.");
      const k = await conectorDo(q, conectorId).catch((e) => { if (e instanceof ErroPublico) e.naoEnviada = true; throw e; });

      let c: Linha;
      try {
        c = await banco.rpc("cobranca_criar", {
          p_tenant: q.tenantId, p_origem: b.origem, p_origem_id: origemId, p_valor: valor, p_capacidade: b.capacidade,
          p_conector: k.id, p_terminal: terminal ? terminal.id : null, p_chave: `${q.tenantId}:${chave}`,
          p_expira: b.expiraEm || null, p_por: q.nome,
        });
      } catch (e) {
        // t-rec3: maquininha ocupada diz com quanto (o nome da maquininha a tela põe; ela é que sabe).
        if (terminal && String((e as Error)?.message || "").includes("TERMINAL_OCUPADO")) {
          const aberta = await Promise.resolve().then(() => banco.terminalAberta(terminal.id)).catch(() => null); // sem o detalhe, vale a mensagem de sempre
          if (aberta) throw new ErroPublico(409, `A maquininha está ocupada: cobrança de ${reais(Number(aberta.valor_centavos))} em aberto. Espere terminar ou cancele na maquininha.`);
        }
        // Recebimento pausado ou chave inválida: o banco recusou antes de criar; nada foi à maquininha.
        const m = String((e as Error)?.message || "");
        if (m.includes("CONECTOR_INDISPONIVEL") || m.includes("CHAVE_INVALIDA")) {
          try { traduzir(e); } catch (t) { if (t instanceof ErroPublico) t.naoEnviada = true; throw t; }
        }
        return traduzir(e);
      }
      // Repetição da mesma chave: o fornecedor já recebeu (ou a cobrança já andou). Não manda de novo.
      if (c.referencia || c.situacao !== "criada") return { cobranca: c };

      const { con, segredos } = await montar(k);
      // t-ctef (revisão I1): sem consulta, o aviso é a única confirmação e pode chegar antes da resposta do criar.
      // A referência é gerada e gravada ANTES do envio; assim o aviso sempre acha a cobrança.
      let referencia: string | undefined;
      if (con.semConsulta) {
        referencia = crypto.randomUUID();
        c = await situacao(c.id, { situacao: "criada" }, "criar", referencia);
      }
      try {
        const r = await con.criar({
          chave: c.chave, valorCentavos: c.valor_centavos, capacidade: b.capacidade as Capacidade, referencia,
          terminal: terminal ? terminal.codigo : undefined, expiraEm: b.expiraEm, descricao: `${b.origem} ${origemId}`.slice(0, 60),
          forma, parcelas, parcelamento, ...(b.vias === "perguntar" ? { vias: "perguntar" as const } : {}),
        });
        c = await situacao(c.id, { situacao: "aguardando" }, "criar", r.referencia);
        return { cobranca: c, exibir: r.exibir };
      } catch (e) {
        if (e instanceof ErroPublico) throw e;
        const tipo = e instanceof ErroFornecedor ? e.tipo : "fora_do_ar";
        const motivo = limpar(e, segredos);
        if (tipo === "recusado") {
          return { cobranca: await situacao(c.id, { situacao: "recusada", motivo }, "erro") };
        }
        if (tipo === "credencial") {
          await situacao(c.id, { situacao: "recusada", motivo }, "erro");
          throw new ErroPublico(502, `${k.apelido} recusou a credencial. Confira em Configurações › Recebimentos.`);
        }
        await situacao(c.id, { situacao: "desconhecida", motivo }, "erro");
        throw new ErroPublico(502, `Não deu para falar com ${k.apelido}. Confira na maquininha antes de cobrar de novo.`);
      }
    },

    async consultar(q: Quem, id: string): Promise<{ cobranca: Linha }> {
      podeCobrarVenda(q);
      const c = await cobrancaDo(q, id);
      soVendaSeNaoRecebe(q, c);
      if (!ABERTAS.includes(c.situacao)) return { cobranca: c };
      return { cobranca: await consultarNoFornecedor(c, "consulta") };
    },

    async cancelar(q: Quem, id: string): Promise<{ cobranca: Linha; naoDaMais?: boolean }> {
      podeCobrarVenda(q);
      const c = await cobrancaDo(q, id);
      soVendaSeNaoRecebe(q, c);
      if (!ABERTAS.includes(c.situacao)) return { cobranca: c };
      // Revisão final I1: "desconhecida" = não se sabe se o fornecedor recebeu. Cancelar aqui liberaria cobrar de
      // novo (risco de cobrança em dobro); só o administrador encerra, conferindo, em Financeiro › Cobranças.
      if (c.situacao === "desconhecida") {
        throw new ErroPublico(409, "Não se sabe se esta cobrança chegou ao fornecedor. O administrador confere e usa Encerrar à mão em Financeiro › Cobranças.");
      }
      const l = await cancelarNoFornecedor(c);
      // Não dá mais (já paga ou já no terminal): segue até a situação final.
      return l.situacao === "cancelada" ? { cobranca: l } : { cobranca: l, naoDaMais: true };
    },

    // ---------- Etapa 2: fiado por link ----------
    // O valor é o saldo do cliente lido no servidor (o do navegador não vale). Uma cobrança aberta por cliente:
    // cobrar de novo cancela a anterior antes (§5.1).
    // t-rec3: ao confirmar a venda, o site liga as cobranças pagas a ela (o que sobrar sem vínculo vai para Conferir).
    async vincular(q: Quem, b: { ids: string[]; vinculo: string }): Promise<{ ligadas: number }> {
      podeCobrarVenda(q);
      const vinculo = String(b?.vinculo ?? "").trim().slice(0, 120);
      if (!vinculo) throw new ErroPublico(400, "Pedido inválido.");
      const ids = (Array.isArray(b?.ids) ? b.ids : []).map(String).filter((x) => UUID_RE.test(x)).slice(0, 50);
      if (!ids.length) return { ligadas: 0 };
      try { return { ligadas: Number(await banco.rpc("cobranca_vincular", { p_tenant: q.tenantId, p_ids: ids, p_vinculo: vinculo, p_por: q.nome })) || 0 }; }
      catch (e) { return traduzir(e); }
    },

    // t-rec3: o caixa tirou da venda uma parte já paga na maquininha: vai para Conferir na hora (devolver ou aproveitar).
    async tirarDaVenda(q: Quem, id: string): Promise<void> {
      podeReceber(q);
      await cobrancaDo(q, id);
      try { await banco.rpc("cobranca_marcar_sem_venda", { p_id: id }); }
      catch (e) { traduzir(e); }
    },

    // 06/12 (Cobrar todos, mais de X dias): fila=true grava a mensagem em cobranca_mensagens (tipo 'lote') e o
    // agendamento cobranca-mensagens entrega no ritmo do WhatsApp, das 8h às 21h. na_fila=false: sem telefone válido.
    // 07/12 (dono: "a comanda igual o modelo e o pix do mercado pago, para identificação automática"): devolve também o
    // Pix copia e cola do Mercado Pago (cada cobrança tem o seu; pago, a baixa entra sozinha). texto = a comanda montada
    // pelo aparelho (itens, conta anterior, total); com fila, a mensagem vira comanda + copia e cola (até 1000 letras,
    // o limite da fila; passou disso, volta a mensagem curta com o link).
    async cobrarFiado(q: Quem, b: { memberId: string; fila?: boolean; texto?: string }): Promise<{ cobranca: Linha; link: string; mensagem: string; telefone: string | null; copiaECola: string; na_fila?: boolean }> {
      podeReceber(q);
      const memberId = String(b?.memberId || "").slice(0, 120);
      if (!memberId) throw new ErroPublico(400, "Pedido inválido.");
      const saldo = await banco.rpc("cobranca_fiado_saldo", { p_tenant: q.tenantId, p_member: memberId });
      if (!saldo) throw new ErroPublico(404, "Cliente não encontrado.");
      const valor = Math.round(Number(saldo.debt) * 100);
      if (!(valor > 0)) throw new ErroPublico(409, "Este cliente não tem saldo para cobrar.");
      const anterior = await banco.fiadoAberta(q.tenantId, memberId);
      if (anterior) {
        if (anterior.situacao === "desconhecida") {
          throw new ErroPublico(409, "A cobrança anterior está sem resposta do fornecedor. O administrador confere em Financeiro › Cobranças.");
        }
        const l = await cancelarNoFornecedor(anterior);
        if (l.situacao === "paga") throw new ErroPublico(409, "A cobrança anterior já foi paga. Confira o saldo do cliente.");
        if (ABERTAS.includes(l.situacao)) throw new ErroPublico(409, "A cobrança anterior ainda não pôde ser cancelada. Tente de novo em instantes.");
      }
      const expira = new Date(agora().getTime() + VALIDADE_FIADO_MS);
      const r = await api.cobrar(q, {
        origem: "fiado", origemId: memberId, valorCentavos: valor, capacidade: "pix",
        // Cada "Cobrar" é um pedido novo (a anterior acabou de ser cancelada); o duplo clique a tela segura.
        chave: `fiado:${memberId}:${crypto.randomUUID()}`, expiraEm: expira.toISOString(),
      }, true);
      if (r.cobranca.situacao !== "aguardando" || !r.exibir) throw new ErroPublico(502, "O recebimento não criou a cobrança. Tente de novo.");
      const token = novoToken();
      try { await banco.rpc("cobranca_publico_definir", { p_id: r.cobranca.id, p_token: token, p_exibir: r.exibir }); }
      catch (e) { return traduzir(e); }
      const pub = await banco.rpc("cobranca_publica", { p_token: token });
      const link = `${site}/pagar.html?c=${token}`;
      const nome = String(saldo.nome || "").trim().split(/\s+/)[0] || "cliente";
      const copiaECola = r.exibir.tipo === "qr" ? String(r.exibir.copiaECola || "") : "";
      const curta = `Olá, ${nome}. Seu saldo no ${String(pub?.clube || "").trim()} é ${reais(valor)}. Pague aqui: ${link}. Vale até ${diaMes(expira)}.`;
      const comanda = typeof b?.texto === "string" ? b.texto.trim() : "";
      const longa = comanda ? `${comanda}\n${copiaECola || link}` : "";
      const mensagem = longa && longa.length <= 1000 ? longa : curta;
      const telefone = saldo.telefone ? String(saldo.telefone) : null;
      if (b?.fila === true) {
        let id = null;
        try { id = await banco.rpc("cobranca_mensagem_enfileirar", { p_tenant: q.tenantId, p_cobranca: r.cobranca.id, p_destino: telefone || "", p_texto: mensagem }); }
        catch (e) { console.error("[cobranca] enfileirar:", e); }
        return { cobranca: r.cobranca, link, mensagem, telefone, copiaECola, na_fila: id != null };
      }
      return { cobranca: r.cobranca, link, mensagem, telefone, copiaECola };
    },

    // Página pública (sem login): só primeiro nome, valor, vencimento, situação e o QR enquanto aberta.
    async publica(token: string, ip: string): Promise<{ clube: string; nome: string | null; valorCentavos: number; situacao: string; expiraEm: string | null; exibir: Exibir | null }> {
      const t = agora().getTime();
      const chaveIp = String(ip || "?").slice(0, 64);
      const j = porIp.get(chaveIp);
      if (!j || t - j.desde >= 60000) porIp.set(chaveIp, { n: 1, desde: t });
      else if (++j.n > LIMITE_IP_MINUTO) throw new ErroPublico(429, "Muitas consultas. Espere um minuto.");
      if (porIp.size > 5000) for (const [k, v] of porIp) if (t - v.desde >= 60000) porIp.delete(k);
      const tok = String(token || "");
      if (!TOKEN_OK.test(tok)) throw new ErroPublico(404, "Cobrança não encontrada.");
      let p = await banco.rpc("cobranca_publica", { p_token: tok });
      if (!p) throw new ErroPublico(404, "Cobrança não encontrada.");
      if ((p.situacao === "criada" || p.situacao === "aguardando") && t - (ultimaConsulta.get(p.id) || 0) >= CONSULTA_PUBLICA_MS) {
        ultimaConsulta.set(p.id, t);
        if (ultimaConsulta.size > 5000) ultimaConsulta.clear();
        const c = await banco.cobranca(p.id);
        if (c) {
          try { await consultarNoFornecedor(c, "consulta"); } catch { /* fica como está; a verificação agendada tenta de novo */ }
          p = (await banco.rpc("cobranca_publica", { p_token: tok })) || p;
        }
      }
      return { clube: p.clube, nome: p.nome || null, valorCentavos: p.valor_centavos, situacao: p.situacao, expiraEm: p.expira_em || null, exibir: p.exibir || null };
    },

    // WhatsApp do administrador para os avisos (só Conferir e devoluções). Vazio desliga.
    async configurar(q: Quem, b: { avisoFone?: string }): Promise<void> {
      soAdmin(q);
      try { await banco.rpc("pagamento_config_definir", { p_tenant: q.tenantId, p_aviso_fone: String(b?.avisoFone ?? ""), p_por: q.nome }); }
      catch (e) { traduzir(e); }
    },

    async aviso(conectorId: string, req: { cabecalhos: Record<string, string>; corpo: string }): Promise<{ status: number }> {
      const k = conectorId ? await banco.conector(conectorId) : null;
      if (!k) return { status: 404 };
      const { con } = await montar(k);
      let lido: Aviso | null = null;
      try { lido = await con.lerAviso(req); } catch { lido = null; }
      if (!lido) return { status: 401 };
      const c = await banco.cobrancaPorReferencia(k.id, lido.referencia);
      if (!c) return { status: 404 };
      if (con.semConsulta) {
        if (!lido.resultado) return { status: 200 };
        try { await situacao(c.id, lido.resultado, "aviso"); } catch { return { status: 500 }; }
        return { status: 200 };
      }
      try { await consultarNoFornecedor(c, "aviso"); } catch { return { status: 502 }; }
      return { status: 200 };
    },

    // t-ctef: aviso único de fornecedor revendido pelo Commandah (/cobranca/aviso/<fornecedorId>). A senha do aviso é
    // do servidor (env), então o conector monta sem dados do estabelecimento. A cobrança é achada pela referência (UUID)
    // e só vale se for deste fornecedor. Evento sem efeito ou referência desconhecida: 200 (não fica reenviando).
    async avisoGlobal(fornecedorId: string, req: { cabecalhos: Record<string, string>; corpo: string }): Promise<{ status: number }> {
      const f = fornecedor(fornecedorId, env);
      if (!f) return { status: 404 };
      const con = f.fabrica({}, {}, "producao");
      if (!con.semConsulta) return { status: 404 };
      let lido: Aviso | null = null;
      try { lido = await con.lerAviso(req); } catch { lido = null; }
      if (!lido) return { status: 401 };
      if (lido.identificado && lido.referencia) return await ligarMaquininha(fornecedorId, lido.referencia, lido.identificado.codigo);
      if (!lido.resultado || !lido.referencia) return { status: 200 };
      let c: Linha | null;
      try { c = await banco.cobrancaPorReferenciaGlobal(lido.referencia); } catch { return { status: 500 }; } // erro do banco: a ConnectTEF tenta de novo
      if (!c) { console.error("[cobranca] aviso sem cobrança:", fornecedorId, lido.referencia); return { status: 200 }; }
      const k = c.conector_id ? await banco.conector(c.conector_id) : null;
      if (!k || k.fornecedor !== fornecedorId) return { status: 200 };
      // Revisão m4: aviso de outra maquininha que não a da cobrança não vale.
      if (lido.terminal && c.terminal_id) {
        const t = await banco.terminal(c.terminal_id);
        if (t && String(t.codigo || "").trim() !== lido.terminal) { console.error("[cobranca] aviso de outra maquininha:", c.id); return { status: 200 }; }
      }
      // Revisão m5: reenvio de cobrança já paga/devolvida não muda nada (nem grava evento de novo).
      if (c.situacao === "paga" || c.situacao === "devolvida") return { status: 200 };
      try { await situacao(c.id, lido.resultado, "aviso"); } catch { return { status: 500 }; }
      return { status: 200 };
    },

    async verificar(): Promise<{ vistas: number; porFora: number }> {
      const pendentes: Linha[] = await banco.rpc("cobranca_pendentes", { p_limite: 200 }) || [];
      let vistas = 0;
      for (const c of pendentes) {
        vistas++;
        try {
          // t-ctef (revisão I2): fornecedor sem consulta não pode ficar aberto para sempre (trava a maquininha).
          const kSem = c.conector_id ? await banco.conector(c.conector_id) : null;
          if (kSem && (await montar(kSem)).con.semConsulta) {
            const limite = c.expira_em ? new Date(c.expira_em).getTime() : new Date(c.criada_em).getTime() + SEM_AVISO_MS;
            if (agora().getTime() > limite) await situacao(c.id, { situacao: "expirada", motivo: "Sem resposta da maquininha" }, "consulta");
            continue;
          }
          if (!c.referencia) {
            // Caiu antes de o fornecedor devolver a referência: não dá para consultar. O administrador encerra.
            if (c.situacao !== "desconhecida") await situacao(c.id, { situacao: "desconhecida", motivo: "Sem resposta do fornecedor ao criar" }, "consulta");
            continue;
          }
          const atual = await consultarNoFornecedor(c, "consulta");
          const venceu = atual.expira_em && new Date(atual.expira_em).getTime() < agora().getTime();
          if (venceu && ABERTAS.includes(atual.situacao)) {
            const k = await banco.conector(c.conector_id);
            if (!k) continue;
            const { con } = await montar(k);
            const r = await con.cancelar(c.referencia);
            if (r.cancelado) await situacao(c.id, { situacao: "expirada" }, "consulta");
            else await consultarNoFornecedor(c, "consulta");
          }
        } catch (e) {
          console.error("[cobranca] verificar:", c.id, (e as Error)?.message);
        }
      }
      // Etapa 2: o cliente pagou o fiado por fora (caixa, Financeiro) com o link aberto: cancela o link (§5.1).
      // Se o fornecedor disser que o Pix também foi pago, a baixa única leva para Conferir.
      let porFora = 0;
      const fora: Linha[] = await banco.rpc("cobranca_fiado_pagas_por_fora", { p_limite: 50 }) || [];
      for (const c of fora) {
        try { await cancelarNoFornecedor(c); porFora++; }
        catch (e) { console.error("[cobranca] verificar por fora:", c.id, (e as Error)?.message); }
      }
      // t-rec3: venda paga na maquininha e sem venda no sistema há 30 min (tela fechada, aparelho caiu): Conferir.
      const semVenda: Linha[] = await banco.rpc("cobranca_pagas_sem_venda", { p_limite: 50 }) || [];
      for (const c of semVenda) {
        try { await banco.rpc("cobranca_marcar_sem_venda", { p_id: c.id }); }
        catch (e) { console.error("[cobranca] verificar sem venda:", c.id, (e as Error)?.message); }
      }
      return { vistas, porFora };
    },
  };
  return api;
}
