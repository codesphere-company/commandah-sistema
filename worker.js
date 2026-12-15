// 10/12/2026 (dono): commandah.com.br (e www) mostra o site de vendas (pasta vendas/); o sistema segue em
// app.commandah.com.br. Mesmo pacote de arquivos para os três endereços: este worker só roda nos caminhos de
// assets.run_worker_first (wrangler.jsonc) e troca o arquivo conforme o endereço. Todo o resto é arquivo estático.
// /sistema no endereço antigo = index.html do sistema: aparelho que ainda não mudou (Caixa 2, garçons) faz por ali a
// mudança dos dados para app.commandah.com.br (vendas/index.html manda para /sistema quem tem dados do sistema).
const VENDAS = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt']);
// 10/12: páginas legais do site (exigidas pela Meta), com e sem .html.
const LEGAIS = { '/privacidade': '/vendas/privacidade', '/privacidade.html': '/vendas/privacidade', '/termos': '/vendas/termos', '/termos.html': '/vendas/termos' };
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (/^app\./i.test(url.hostname)) return env.ASSETS.fetch(request);
    const p = url.pathname;
    let alvo = null;
    if (p === '/' || p === '/index.html') alvo = '/vendas/';
    else if (p === '/sistema' || p === '/sistema/') alvo = '/';
    else if (p.startsWith('/img/') || VENDAS.has(p)) alvo = '/vendas' + p;
    else if (LEGAIS[p]) alvo = LEGAIS[p];
    if (!alvo) return env.ASSETS.fetch(request);
    const r = await env.ASSETS.fetch(new Request(new URL(alvo + url.search, url), request));
    // Uma resposta 30x do ASSETS apontaria para o caminho interno: entrega o conteúdo sem redirecionar.
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      return env.ASSETS.fetch(new Request(new URL(r.headers.get('location'), url), request));
    }
    return r;
  },
};
