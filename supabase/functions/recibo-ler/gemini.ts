// recibo-ler: leitura da foto do recibo pelo Google Gemini, plano grátis do AI Studio (t-recibo, tarefa 1,
// 29/11/2026; decisão do dono: sem custo, a assinatura Gemini Pro dele não cobre a API).
//
// Formato: Interactions API, o que a documentação oficial mostra hoje (lida em 29/11/2026):
//   https://aistudio.google.com/api-reference/interactions        (POST /v1beta/interactions; steps[].content[].text)
//   https://aistudio.google.com/docs/image-understanding          (imagem inline: {type:"image", data, mime_type})
//   https://aistudio.google.com/docs/structured-output            (response_format {type:"text", mime_type, schema})
// Cabeçalhos x-goog-api-key e Api-Revision: 2026-05-20. A chamada inteira fica em chamarGemini: trocar de
// formato (ex.: models/{model}:generateContent) é mexer só aqui.
//
// O que volta da IA nunca é confiado: normalizar() refaz cada campo (número, unidade, data, documento) e o que
// não der para ler vira null — dado inventado preenchido como certo é anti-meta do desenho.
import { numeroBr, unidadePadrao } from "./sefaz.ts";

const REVISAO = "2026-05-20";
const PRAZO_MS = 30000;
const TIPOS = new Set(["nfce", "nfe", "recibo", "outro"]);

const PROMPT = [
  "Você lê fotos ou PDFs de comprovantes de compra de um bar/lanchonete no Brasil (cupom fiscal NFC-e, DANFE de NF-e,",
  "recibo comum ou escrito à mão). Extraia os dados no esquema JSON pedido.",
  "Regras: leia só o que está escrito na imagem; não invente nem deduza. Campo que não der para ler com",
  "segurança fica null (ou de fora). Valores em reais com ponto decimal, sem R$ e sem separador de milhar",
  "(ex.: 1234.56). Data no formato AAAA-MM-DD. Em cada item, 'valor' é o total da linha e 'unitario' é o preço",
  "unitário, só se estiver escrito. 'qtd' é a quantidade escrita; 'unidade' como está escrita (kg, un, cx...).",
  "documento = CNPJ ou CPF do emitente/vendedor como escrito. chave = chave de acesso de 44 dígitos, se houver.",
  "emitente = QUEM VENDEU. Em pedido de venda, orçamento ou recibo, os campos 'Razão Social', 'Fantasia', 'Cliente',",
  "'Destinatário' ou 'Comprador' costumam ser de QUEM COMPROU (o próprio bar): nunca use esses dados como emitente.",
  "Se o nome de quem vendeu não estiver escrito, emitente.nome = null. Uma chave Pix com CNPJ/CPF impressa no",
  "comprovante é de quem vendeu: use em documento quando não houver outro documento do vendedor.",
  "tipo: 'nfce' para cupom fiscal eletrônico de consumidor (NFC-e, com QR code), 'nfe' para DANFE de nota fiscal",
  "eletrônica de mercadoria (modelo 55), 'recibo' para recibo/nota comum sem valor fiscal, 'outro' se não for",
  "comprovante de compra.",
].join(" ");

const NUM_OU_NULL = { type: ["number", "null"] };
const TXT_OU_NULL = { type: ["string", "null"] };
const ESQUEMA = {
  type: "object",
  properties: {
    tipo: { type: "string", enum: ["nfce", "nfe", "recibo", "outro"] },
    emitente: { type: "object", properties: { nome: TXT_OU_NULL, documento: TXT_OU_NULL } },
    numero: TXT_OU_NULL,
    data: TXT_OU_NULL,
    itens: {
      type: "array",
      items: {
        type: "object",
        properties: { nome: { type: "string" }, unidade: TXT_OU_NULL, qtd: NUM_OU_NULL, valor: NUM_OU_NULL, unitario: NUM_OU_NULL },
        required: ["nome"],
      },
    },
    total: NUM_OU_NULL,
    forma_pagamento: TXT_OU_NULL,
    chave: TXT_OU_NULL,
  },
  required: ["tipo", "itens"],
};

export type LeituraFoto = {
  origem: "foto"; tipo: string; emitente: { nome: string | null; documento: string | null }; numero: string | null; data: string | null;
  itens: { nome: string; unidade: string | null; qtd: number | null; valor: number | null; unitario: number | null }[];
  total: number | null; forma_pagamento: string | null; chave: string | null;
};

// Chama a API. Devolve o texto gerado ou null (HTTP de erro, 429 de cota, status diferente de completed,
// sem saída). Não guarda nada: store:false pede ao Google para não guardar a interação para consulta depois.
// t-recibo-comprador (30/11/2026): a primeira foto real (pedido de venda) veio com o clube como fornecedor, porque o
// papel só trazia a "Razão Social" do comprador. O prompt ganha o nome do comprador e semComprador() limpa o resto.
export type Comprador = { nomes: string[]; cnpj: string | null };
function promptCom(c?: Comprador): string {
  if (!c || (!c.nomes.length && !c.cnpj)) return PROMPT;
  const quem = [c.nomes.map((n) => `"${n}"`).join(" / "), c.cnpj ? `CNPJ ${c.cnpj}` : ""].filter(Boolean).join(", ");
  return `${PROMPT} O comprador desta compra é ${quem}: ele NUNCA é o emitente.`;
}
export async function chamarGemini(base64: string, mime: string, comprador?: Comprador): Promise<string | null> {
  const prompt = promptCom(comprador);
  const chave = Deno.env.get("GEMINI_API_KEY") || "";
  const modelo = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  const base = (Deno.env.get("GEMINI_API_URL") || "https://generativelanguage.googleapis.com").replace(/\/+$/, "");
  // t-recibo: GEMINI_FORMATO=generate troca para models/{modelo}:generateContent (formato estável, caso a Interactions
  // API mude); GEMINI_API_REVISION muda o Api-Revision sem novo deploy. O padrão continua a Interactions.
  // 30/11: PDF vai sempre pelo generateContent (inline_data application/pdf, formato documentado e estável).
  const generate = (Deno.env.get("GEMINI_FORMATO") || "") === "generate" || mime === "application/pdf";
  const revisao = Deno.env.get("GEMINI_API_REVISION") || REVISAO;
  const res = generate
    ? await fetch(`${base}/v1beta/models/${modelo}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: mime, data: base64 } }, { text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: ESQUEMA },
      }),
      signal: AbortSignal.timeout(PRAZO_MS),
    })
    : await fetch(`${base}/v1beta/interactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave, "Api-Revision": revisao },
      body: JSON.stringify({
        model: modelo,
        input: [{ type: "text", text: prompt }, { type: "image", data: base64, mime_type: mime }],
        response_format: { type: "text", mime_type: "application/json", schema: ESQUEMA },
        store: false,
      }),
      signal: AbortSignal.timeout(PRAZO_MS),
    });
  const txt = await res.text();
  if (!res.ok) { console.error(`[recibo-ler] gemini HTTP ${res.status}: ${txt.slice(0, 200)}`); return null; }
  // deno-lint-ignore no-explicit-any
  let corpo: any = null;
  try { corpo = JSON.parse(txt); } catch { console.error("[recibo-ler] gemini: resposta não-JSON"); return null; }
  if (!corpo || typeof corpo !== "object") { console.error("[recibo-ler] gemini: corpo vazio"); return null; }
  const partes: string[] = [];
  if (generate) {
    for (const p of corpo.candidates?.[0]?.content?.parts || []) if (p && typeof p.text === "string") partes.push(p.text);
  } else {
    if (corpo.status !== "completed") { console.error(`[recibo-ler] gemini status ${corpo.status}`); return null; }
    for (const s of corpo.steps || []) {
      if (s && s.type === "model_output") for (const c of s.content || []) if (c && c.type === "text" && typeof c.text === "string") partes.push(c.text);
    }
    // t-recibo: a documentação também mostra a saída em outputs[] (texto direto ou em content[]).
    if (!partes.length) {
      for (const o of corpo.outputs || []) {
        if (o && typeof o.text === "string") partes.push(o.text);
        else if (o) for (const c of o.content || []) if (c && typeof c.text === "string") partes.push(c.text);
      }
    }
  }
  if (!partes.length) {
    // Só os nomes dos campos (nunca a imagem nem a chave): é o que permite ajustar o leitor ao formato real.
    console.error(`[recibo-ler] gemini: 200 sem texto; formato=${generate ? "generate" : "interactions"} chaves=${Object.keys(corpo).join(",")} steps[0]=${Object.keys(corpo.steps?.[0] || {}).join(",")} outputs[0]=${Object.keys(corpo.outputs?.[0] || {}).join(",")}`);
    return null;
  }
  return partes.join("");
}

const txt = (x: unknown, max = 200): string | null => {
  if (typeof x !== "string" && typeof x !== "number") return null;
  const s = String(x).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
function documento(x: unknown): string | null {
  const d = typeof x === "string" || typeof x === "number" ? String(x).replace(/\D/g, "") : "";
  return d.length === 11 || d.length === 14 ? d : null;
}
function dataIso(x: unknown): string | null {
  if (typeof x !== "string") return null;
  const s = x.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  let a: number, me: number, d: number;
  if (m) { a = +m[1]; me = +m[2]; d = +m[3]; } else if ((m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s))) { d = +m[1]; me = +m[2]; a = +m[3]; } else return null;
  const dt = new Date(Date.UTC(a, me - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== me - 1 || dt.getUTCDate() !== d || a < 2000 || a > 2100) return null;
  return dt.toISOString().slice(0, 10);
}

// Texto da IA → resposta da função. null = leitura falhou (texto não-JSON, JSON vazio, formato inesperado).
export function normalizar(texto: string): LeituraFoto | null {
  let j: Record<string, unknown>;
  try { j = JSON.parse(texto.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { return null; }
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const em = (j.emitente && typeof j.emitente === "object" ? j.emitente : {}) as Record<string, unknown>;
  const itens: LeituraFoto["itens"] = [];
  for (const i of Array.isArray(j.itens) ? j.itens.slice(0, 200) : []) {
    if (!i || typeof i !== "object") continue;
    const o = i as Record<string, unknown>;
    const nome = txt(o.nome);
    if (!nome) continue;
    itens.push({ nome, unidade: unidadePadrao(o.unidade), qtd: numeroBr(o.qtd), valor: numeroBr(o.valor), unitario: numeroBr(o.unitario) });
  }
  const tipoLido = typeof j.tipo === "string" && TIPOS.has(j.tipo) ? j.tipo : null;
  const r: LeituraFoto = {
    origem: "foto", tipo: tipoLido || "outro",
    emitente: { nome: txt(em.nome), documento: documento(em.documento) },
    numero: txt(j.numero, 30), data: dataIso(j.data), itens, total: numeroBr(j.total),
    forma_pagamento: txt(j.forma_pagamento, 60),
    chave: (() => { const c = typeof j.chave === "string" ? j.chave.replace(/\D/g, "") : ""; return c.length === 44 ? c : null; })(),
  };
  // JSON vazio ("{}" ou só nulos): nada lido = falha ("Não consegui ler. Preencha à mão.").
  if (!tipoLido && !itens.length && !r.emitente.nome && r.total == null) return null;
  return r;
}

// t-recibo-comprador: se a IA ainda devolver o próprio estabelecimento como emitente (mesmo CNPJ, ou o nome igual /
// contido no nome do estabelecimento), o fornecedor volta vazio para a dona escolher. Comparação sem acento e sem
// pontuação; nomes com menos de 5 letras não contam (evita casar "BAR" com qualquer coisa).
const chaveNome = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function semComprador(r: LeituraFoto, c?: Comprador): LeituraFoto {
  if (!c) return r;
  const doc = r.emitente.documento, nome = r.emitente.nome ? chaveNome(r.emitente.nome) : "";
  const mesmoDoc = !!doc && !!c.cnpj && doc === c.cnpj;
  const mesmoNome = nome.length >= 5 && c.nomes.map(chaveNome).some((n) => n.length >= 5 && (n === nome || n.includes(nome) || nome.includes(n)));
  if (!mesmoDoc && !mesmoNome) return r;
  return { ...r, emitente: { nome: null, documento: mesmoDoc ? null : doc } };
}
