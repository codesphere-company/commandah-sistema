// Regras da Edge Function "cobranca" (t-rec, etapa 1, 03/12/2026), sem HTTP nem Supabase: o banco entra
// por injeção (index.ts passa o supabase-js; a bancada passa o Postgres local). Desenho: item 4.
// - Pago só com confirmação do fornecedor: toda situação vem de consultar (o aviso só diz "olhe esta").
// - A baixa é do banco (cobranca_situacao, uma vez só). Aqui só se traduz e se chama na ordem certa.
// - Segredo nunca vai para a tela nem para o registro: toda mensagem do fornecedor passa por limpar().
import { type Capacidade, type Conector, type Exibir, type Resultado, CAPACIDADES, ErroFornecedor } from "./contrato.ts";
import { type Campo, catalogo, fornecedor } from "./fornecedores.ts";

export type Quem = { tenantId: string; papel: string; nome: string; admin: boolean; podeReceber: boolean };
type Linha = Record<string, any>;
export type Banco = {
  /** Como o supabase-js: linha composta = objeto, setof = lista, escalar = valor, void = null. Lança Error(message). */
  rpc(nome: string, args: Record<string, unknown>): Promise<any>;
  conector(id: string): Promise<Linha | null>;
  cobranca(id: string): Promise<Linha | null>;
  terminal(id: string): Promise<Linha | null>;
  uso(tenantId: string, uso: string): Promise<string | null>;
  cobrancaPorReferencia(conectorId: string, referencia: string): Promise<Linha | null>;
};
type Deps = {
  banco: Banco;
  env: { simulado: boolean };
  agora: () => Date;
  /** Só para teste: troca a montagem do conector. */
  montar?: (k: Linha, segredos: Record<string, string>) => Conector;
};

export class ErroPublico extends Error {
  status: number;
  constructor(status: number, msg: string) {
    super(msg);
    this.status = status;
  }
}

const ORIGENS = ["fiado", "venda", "cardapio"];
const ABERTAS = ["criada", "aguardando", "desconhecida"];

// Erros do banco com código → frase para a tela.
function traduzir(e: unknown): never {
  const m = String((e as { message?: string })?.message || "");
  if (m.includes("COBRANCA_ABERTA")) throw new ErroPublico(409, "Já existe uma cobrança em andamento para isto.");
  if (m.includes("COBRANCA_EM_ANDAMENTO")) throw new ErroPublico(409, "Esta cobrança já está sendo enviada. Aguarde um instante.");
  if (m.includes("TERMINAL_OCUPADO")) throw new ErroPublico(409, "A maquininha está ocupada com outra cobrança.");
  if (m.includes("CONECTOR_INDISPONIVEL")) throw new ErroPublico(409, "Este recebimento está pausado ou não atende esta forma.");
  if (m.includes("CONECTOR_EM_USO")) throw new ErroPublico(409, "Há cobrança em andamento neste recebimento.");
  if (m.includes("CHAVE_INVALIDA")) throw new ErroPublico(400, "Pedido inválido.");
  console.error("[cobranca] banco:", m);
  throw new ErroPublico(500, "Não foi possível registrar agora. Tente de novo.");
}

export function servico(deps: Deps) {
  const { banco, env, agora } = deps;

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
    return { con: f.fabrica(k.dados_publicos || {}, segredos, k.ambiente), segredos };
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
    try {
      return await situacao(c.id, await con.consultar(c.referencia), evento);
    } catch (e) {
      if (e instanceof ErroPublico) throw e;
      await situacao(c.id, { situacao: c.situacao, motivo: limpar(e, segredos) }, "erro");
      throw new ErroPublico(502, `Não deu para falar com ${k.apelido} agora. Tente de novo.`);
    }
  }

  return {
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

    async cobrar(q: Quem, b: { origem: string; origemId: string; valorCentavos: number; capacidade: string; terminalId?: string; chave: string; expiraEm?: string }):
      Promise<{ cobranca: Linha; exibir?: Exibir }> {
      podeReceber(q);
      const valor = b.valorCentavos;
      if (!Number.isInteger(valor) || valor <= 0 || valor > 100_000_000) throw new ErroPublico(400, "Valor inválido.");
      if (!ORIGENS.includes(b.origem)) throw new ErroPublico(400, "Origem inválida.");
      if (!CAPACIDADES.includes(b.capacidade as Capacidade)) throw new ErroPublico(400, "Forma inválida.");
      const origemId = String(b.origemId || "").slice(0, 120), chave = String(b.chave || "").slice(0, 120);
      if (!origemId || !chave) throw new ErroPublico(400, "Pedido inválido.");

      let conectorId: string | null = null, terminal: Linha | null = null;
      if (b.capacidade === "maquininha") {
        terminal = b.terminalId ? await banco.terminal(b.terminalId) : null;
        if (!terminal || terminal.tenant_id !== q.tenantId) throw new ErroPublico(404, "Maquininha não encontrada.");
        conectorId = terminal.conector_id;
      } else {
        conectorId = await banco.uso(q.tenantId, b.capacidade);
      }
      if (!conectorId) throw new ErroPublico(409, "Nenhum recebimento configurado para isto.");
      const k = await conectorDo(q, conectorId);

      let c: Linha;
      try {
        c = await banco.rpc("cobranca_criar", {
          p_tenant: q.tenantId, p_origem: b.origem, p_origem_id: origemId, p_valor: valor, p_capacidade: b.capacidade,
          p_conector: k.id, p_terminal: terminal ? terminal.id : null, p_chave: `${q.tenantId}:${chave}`,
          p_expira: b.expiraEm || null, p_por: q.nome,
        });
      } catch (e) { return traduzir(e); }
      // Repetição da mesma chave: o fornecedor já recebeu (ou a cobrança já andou). Não manda de novo.
      if (c.referencia || c.situacao !== "criada") return { cobranca: c };

      const { con, segredos } = await montar(k);
      try {
        const r = await con.criar({
          chave: c.chave, valorCentavos: c.valor_centavos, capacidade: b.capacidade as Capacidade,
          terminal: terminal ? terminal.codigo : undefined, expiraEm: b.expiraEm, descricao: `${b.origem} ${origemId}`.slice(0, 60),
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
      podeReceber(q);
      const c = await cobrancaDo(q, id);
      if (!ABERTAS.includes(c.situacao)) return { cobranca: c };
      return { cobranca: await consultarNoFornecedor(c, "consulta") };
    },

    async cancelar(q: Quem, id: string): Promise<{ cobranca: Linha; naoDaMais?: boolean }> {
      podeReceber(q);
      const c = await cobrancaDo(q, id);
      if (!ABERTAS.includes(c.situacao)) return { cobranca: c };
      // Revisão final I1: "desconhecida" = não se sabe se o fornecedor recebeu. Cancelar aqui liberaria cobrar de
      // novo (risco de cobrança em dobro); só o administrador encerra, conferindo, em Financeiro › Cobranças.
      if (c.situacao === "desconhecida") {
        throw new ErroPublico(409, "Não se sabe se esta cobrança chegou ao fornecedor. O administrador confere e usa Encerrar à mão em Financeiro › Cobranças.");
      }
      const k = await banco.conector(c.conector_id);
      if (!c.referencia || !k) return { cobranca: await situacao(c.id, { situacao: "cancelada" }, "cancelar") };
      const { con, segredos } = await montar(k);
      let r: { cancelado: boolean };
      try { r = await con.cancelar(c.referencia); }
      catch (e) {
        await situacao(c.id, { situacao: c.situacao, motivo: limpar(e, segredos) }, "erro");
        throw new ErroPublico(502, `Não deu para falar com ${k.apelido} agora. Tente de novo.`);
      }
      if (r.cancelado) return { cobranca: await situacao(c.id, { situacao: "cancelada" }, "cancelar") };
      // Não dá mais (já paga ou já no terminal): segue até a situação final.
      return { cobranca: await consultarNoFornecedor(c, "consulta"), naoDaMais: true };
    },

    async aviso(conectorId: string, req: { cabecalhos: Record<string, string>; corpo: string }): Promise<{ status: number }> {
      const k = conectorId ? await banco.conector(conectorId) : null;
      if (!k) return { status: 404 };
      const { con } = await montar(k);
      let lido: { referencia: string } | null = null;
      try { lido = await con.lerAviso(req); } catch { lido = null; }
      if (!lido) return { status: 401 };
      const c = await banco.cobrancaPorReferencia(k.id, lido.referencia);
      if (!c) return { status: 404 };
      try { await consultarNoFornecedor(c, "aviso"); } catch { return { status: 502 }; }
      return { status: 200 };
    },

    async verificar(): Promise<{ vistas: number }> {
      const pendentes: Linha[] = await banco.rpc("cobranca_pendentes", { p_limite: 200 }) || [];
      let vistas = 0;
      for (const c of pendentes) {
        vistas++;
        try {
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
      return { vistas };
    },
  };
}
