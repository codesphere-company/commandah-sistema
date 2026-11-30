// recibo-ler: consulta do cupom (NFC-e) na SEFAZ-PR pelo endereço do QR (t-recibo, tarefa 1, 29/11/2026).
// Melhor esforço: a página abriu sem captcha num teste de 29/11, mas o formato com itens só é confirmado com o
// primeiro cupom real de mercado. Por isso o parser é tolerante e, sem itens, a função responde sem_itens e a
// tela cai para a leitura da foto.
//
// Segurança (SSRF): a função só busca endereços que passam por urlSefazValida (host exato, sem usuário, sem
// porta, caminho /nfce/qrcode com o parâmetro p) e segue redirecionamento só para os mesmos hosts.

const HOSTS = new Set(["fazenda.pr.gov.br", "www.fazenda.pr.gov.br"]);
const PRAZO_MS = 10000;
const HTML_MAX = 2_000_000;
const REDIRECTS = 3;

// Unidades da tela (CSN_UNIDADES em assets/js/gestao/notas-compra-sem-nota.js). Lida e desconhecida → UN;
// "bandeja" vira UN (BD fica só para quem escreveu BD).
const UNIDADES: Record<string, string> = {
  UN: "UN", UND: "UN", UNID: "UN", UNIDADE: "UN", UNIDADES: "UN", U: "UN", PC: "UN", PECA: "UN",
  KG: "KG", KGS: "KG", QUILO: "KG", QUILOS: "KG", KILO: "KG",
  G: "G", GR: "G", GRS: "G", GRAMA: "G", GRAMAS: "G",
  L: "L", LT: "L", LTS: "L", LITRO: "L", LITROS: "L",
  ML: "ML", CX: "CX", CAIXA: "CX", CAIXAS: "CX",
  PCT: "PCT", PT: "PCT", PACOTE: "PCT", PACOTES: "PCT",
  DZ: "DZ", DUZIA: "DZ", DUZIAS: "DZ",
  MACO: "MAÇO", MACOS: "MAÇO",
  FD: "FD", FARDO: "FD", FARDOS: "FD",
  SC: "SC", SACO: "SC", SACOS: "SC", BD: "BD",
};
// Unidade lida → uma das da tela; vazia/não lida → null.
export function unidadePadrao(x: unknown): string | null {
  if (typeof x !== "string") return null;
  const s = x.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
  if (!s) return null;
  return UNIDADES[s] || "UN";
}

// Número em reais/quantidade escrito em português ("1.234,56", "12,50", "R$ 3,49", "1.000") ou já número.
// Ponto seguido de exatamente 3 dígitos (sem vírgula) é milhar; senão é decimal ("2.5" do JSON da IA).
export function numeroBr(x: unknown): number | null {
  if (typeof x === "number") return isFinite(x) ? x : null;
  if (typeof x !== "string") return null;
  let s = x.replace(/R\$|\s| /g, "");
  if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if ((s.match(/\./g) || []).length > 1) return null;
  const n = Number(s);
  return isFinite(n) ? Math.round(n * 1000) / 1000 : null;
}

// t-recibo: allowlist pela URL já interpretada (new URL), nunca por texto: "fazenda.pr.gov.br.evil.com",
// "user@fazenda.pr.gov.br" e porta trocada não passam.
function hostPermitido(u: URL): boolean {
  return (u.protocol === "https:" || u.protocol === "http:") && HOSTS.has(u.hostname.toLowerCase())
    && !u.username && !u.password && !u.port;
}
export function urlSefazValida(x: unknown): URL | null {
  if (typeof x !== "string" || x.length > 2000) return null;
  let u: URL;
  try { u = new URL(x.trim()); } catch { return null; }
  if (!hostPermitido(u) || u.pathname !== "/nfce/qrcode" || !u.searchParams.get("p")) return null;
  return u;
}

// Na bancada, SEFAZ_PR_BASE desvia o mesmo caminho e parâmetros para a SEFAZ falsa (produção: vazio).
function destino(u: URL): string {
  const base = (Deno.env.get("SEFAZ_PR_BASE") || "").replace(/\/+$/, "");
  return base ? base + u.pathname + u.search : u.toString();
}

async function buscarHtml(u: URL): Promise<string | null> {
  let atual = u;
  for (let i = 0; i <= REDIRECTS; i++) {
    const res = await fetch(destino(atual), { redirect: "manual", signal: AbortSignal.timeout(PRAZO_MS), headers: { Accept: "text/html" } });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel();
      if (!loc) return null;
      let prox: URL;
      try { prox = new URL(loc, atual); } catch { return null; }
      if (!hostPermitido(prox)) return null;
      atual = prox;
      continue;
    }
    if (!res.ok) { await res.body?.cancel(); return null; }
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > HTML_MAX) return null;
    const cs = /charset=([\w-]+)/i.exec(res.headers.get("content-type") || "");
    let rotulo = cs ? cs[1].toLowerCase() : "utf-8";
    if (!cs) {
      const meta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(new TextDecoder("latin1").decode(buf.subarray(0, 2048)));
      if (meta) rotulo = meta[1].toLowerCase();
    }
    try { return new TextDecoder(rotulo).decode(buf); } catch { return new TextDecoder("utf-8").decode(buf); }
  }
  return null;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function texto(html: string): string {
  return html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, n) => ENTIDADES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ").trim();
}
// Conteúdo do primeiro elemento com a classe (o leiaute do portal marca cada campo por classe).
function porClasse(html: string, classe: string): string | null {
  const re = new RegExp(`<(\\w+)[^>]*class=["'][^"']*\\b${classe}\\b[^"']*["'][^>]*>([\\s\\S]*?)</\\1>`, "i");
  const m = re.exec(html);
  return m ? texto(m[2]) : null;
}
const semRotulo = (s: string | null) => s == null ? null : s.replace(/^[^:]*:\s*/, "").trim();

export type CupomSefaz = {
  origem: "sefaz"; emitente: { nome: string | null; documento: string | null }; numero: string | null; serie: string | null;
  data: string | null; itens: { nome: string; unidade: string | null; qtd: number | null; valor: number | null }[]; total: number | null; chave: string | null;
};

// Parser tolerante da página "Consulta DANFE NFC-e" (leiaute SVRS que o PR usa): cada item numa <tr> com
// txtTit (nome), Rqtd, RUN, RvlUnit e valor (total da linha). Sem a classe valor, usa qtd × unitário.
export function lerPaginaNfce(html: string, p?: string | null): CupomSefaz | null {
  const itens: CupomSefaz["itens"] = [];
  for (const m of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const tr = m[1];
    if (!/Rqtd|Vl\.?\s*Total/i.test(tr)) continue;
    const nome = porClasse(tr, "txtTit");
    if (!nome || /^Vl\.?\s*Total/i.test(nome)) continue;
    const qtd = numeroBr(semRotulo(porClasse(tr, "Rqtd")));
    const unidade = unidadePadrao(semRotulo(porClasse(tr, "RUN")));
    const unit = numeroBr(semRotulo(porClasse(tr, "RvlUnit")));
    let valor = numeroBr(porClasse(tr, "valor"));
    if (valor == null && qtd != null && unit != null) valor = Math.round(qtd * unit * 100) / 100;
    itens.push({ nome: nome.slice(0, 200), unidade, qtd, valor });
  }
  if (!itens.length) return null;
  const tudo = texto(html);
  const nome = porClasse(html, "txtTopo");
  const doc = /CNPJ:?\s*([\d./-]{14,18})/i.exec(tudo) || /CPF:?\s*([\d.-]{11,14})/i.exec(tudo);
  const documento = doc ? doc[1].replace(/\D/g, "") : "";
  const num = /N[úu]mero:?\s*(\d+)/i.exec(tudo);
  const serie = /S[ée]rie:?\s*(\d+)/i.exec(tudo);
  const emi = /Emiss[ãa]o:?\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(tudo);
  const total = /Valor a pagar R\$:?\s*([\d.,]+)/i.exec(tudo) || /Valor total R\$:?\s*([\d.,]+)/i.exec(tudo);
  const chaveTxt = (porClasse(html, "chave") || "").replace(/\D/g, "");
  const chaveP = (p || "").split("|")[0].replace(/\D/g, "");
  const chave = chaveTxt.length === 44 ? chaveTxt : chaveP.length === 44 ? chaveP : null;
  return {
    origem: "sefaz",
    emitente: { nome: nome ? nome.slice(0, 200) : null, documento: documento.length === 14 || documento.length === 11 ? documento : null },
    numero: num ? num[1] : null, serie: serie ? serie[1] : null,
    data: emi ? `${emi[3]}-${emi[2]}-${emi[1]}` : null,
    itens, total: total ? numeroBr(total[1]) : null, chave,
  };
}

// Busca e lê. null = sem itens (fora do ar, homologação, formato inesperado, redirecionamento para fora).
export async function consultarSefaz(u: URL): Promise<CupomSefaz | null> {
  let html: string | null = null;
  try { html = await buscarHtml(u); } catch (e) { console.error("[recibo-ler] sefaz:", String(e).slice(0, 200)); return null; }
  return html ? lerPaginaNfce(html, u.searchParams.get("p")) : null;
}
