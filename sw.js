/* PROD-17 (auditoria 2026-10-07): service worker do Commandah.
   Guarda SÓ o próprio aplicativo (a página, os ícones e as bibliotecas dos CDNs) para
   que, ao recarregar sem internet, o sistema abra e mostre o aviso de conexão (que
   tenta de novo sozinho) em vez da página de erro do navegador.
   NUNCA guarda dados: nada do Supabase (vendas, comandas, login) passa pelo cache.

   - Página: rede primeiro (sempre a versão mais nova); sem rede, ou se a rede
     demorar mais de 6 s, usa a última cópia guardada.
   - Ícones e bibliotecas com versão fixa: cópia guardada primeiro, atualizada por trás.

   Desligar em emergência: trocar o conteúdo deste arquivo por
     self.addEventListener('install',()=>self.skipWaiting());
     self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.map(c=>caches.delete(c)))).then(()=>self.registration.unregister())));
   e publicar.

   v2 (14/10): o app saiu do index.html para assets/js e assets/css, sempre com ?v=<versão>
   nas tags. Cada versão é uma URL nova, então "cópia guardada primeiro" é seguro para eles.
   Na instalação, a lista desses arquivos é lida do próprio index.html (fonte única) e
   guardada junto, para abrir sem internet já depois da primeira visita. Ao guardar uma
   versão nova de um arquivo, as cópias das versões antigas dele são apagadas. */
const CACHE = 'commandah-app-v4'; // v3 (01/12): ícones da marca nova; v4 (10/12): raiz de commandah.com.br = site de vendas
// 10/12/2026: em commandah.com.br a raiz virou o site de vendas e o sistema antigo fica em /sistema (worker.js).
// Lá a cópia para abrir sem internet é a de /sistema; a raiz (site) nunca é guardada como se fosse o sistema.
const RAIZ_VENDAS = /^(www\.)?commandah\.com\.br$/i.test(self.location.hostname);
const SHELL = new URL(RAIZ_VENDAS ? './sistema' : './', self.registration.scope).href;
const PRECACHE = [RAIZ_VENDAS ? './sistema' : './', 'manifest.webmanifest', 'assets/marca/favicon.svg', 'assets/marca/icon-192.png', 'assets/vendor/qrcode-1.0.0.min.js', 'assets/midia/tela-acesa.mp4']; // 09/12: QR da comanda sem depender do cdnjs
const CDN_HOSTS = ['cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const APP_FILE = /\/assets\/(js|css)\//;

function appFilesFromPage(html){
  return [...html.matchAll(/(?:src|href)="(assets\/(?:js|css)\/[^"]+)"/g)].map(m => m[1]);
}

// Apaga as cópias de outras versões (outro ?v=) do mesmo arquivo de assets/js|css.
function pruneOldVersions(c, url){
  return c.keys().then(keys => Promise.all(keys
    .filter(k => { const u = new URL(k.url); return u.pathname === url.pathname && u.search !== url.search; })
    .map(k => c.delete(k))));
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(PRECACHE);
    const page = await c.match(SHELL);
    if(page) await c.addAll(appFilesFromPage(await page.text()));
  }).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('commandah-app-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function pageFromNetwork(request){
  return fetch(request, { cache: 'no-store' }).then(res => {
    if(res && res.ok && (!RAIZ_VENDAS || new URL(request.url).pathname === '/sistema')){
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(SHELL, copy)).catch(() => {});
    }
    return res;
  });
}

/* 16/12/2026 (Smart TV travava com a propaganda em vídeo): o Monitor de Pedidos guarda o vídeo no Cache Storage
   'commandah-propaganda-tv' (operacao/monitor-pedidos.js) e toca pelo endereço propaganda-tv/<caminho> do próprio
   site. Aqui ele sai do disco aos pedaços (Range, resposta 206): o navegador da TV nunca põe o arquivo inteiro na
   memória. É só o vídeo de propaganda (marketing do próprio estabelecimento), não dado de venda. Sem cópia: 404, e
   o monitor toca direto da nuvem. */
const VIDEO_TV = 'commandah-propaganda-tv';
async function videoPropaganda(req){
  const c = await caches.open(VIDEO_TV), guardado = await c.match(req.url);
  if(!guardado) return new Response('', { status: 404 });
  const tipo = guardado.headers.get('Content-Type') || 'video/mp4';
  const blob = await guardado.blob(); // vem do disco; slice() não lê o arquivo todo
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '');
  if(!m) return new Response(blob, { status: 200, headers: { 'Content-Type': tipo, 'Content-Length': String(blob.size), 'Accept-Ranges': 'bytes' } });
  let ini = m[1] === '' ? Math.max(0, blob.size - Number(m[2])) : Number(m[1]);
  let fim = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), blob.size - 1) : blob.size - 1;
  if(ini >= blob.size || ini > fim) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } });
  return new Response(blob.slice(ini, fim + 1), { status: 206, headers: {
    'Content-Type': tipo, 'Content-Length': String(fim - ini + 1), 'Content-Range': 'bytes ' + ini + '-' + fim + '/' + blob.size, 'Accept-Ranges': 'bytes' } });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(url.origin === self.location.origin && /\/propaganda-tv\//.test(url.pathname)){ event.respondWith(videoPropaganda(req)); return; }

  // Cardápio digital (26/11): página pública do cliente, fora do app; nunca troca pela tela do sistema.
  if(url.origin === self.location.origin && /\/(cardapio(\.html)?$|publico\/|ajuda\/|dono\/|painel\/)/.test(url.pathname)) return; // /cardapio: endereço final no Cloudflare; ajuda/: Central de Ajuda (05/12), página pública fora do app; dono/ e painel/ (t-dono, 10/12): páginas próprias, a casca do PDV não pode responder por elas
  if(req.mode === 'navigate' && url.origin === self.location.origin){
    event.respondWith((async () => {
      const network = pageFromNetwork(req);
      const cached = await caches.match(SHELL);
      if(!cached) return network; // primeira visita: só a rede
      const slow = new Promise(resolve => setTimeout(() => resolve(cached), 6000));
      try{ return await Promise.race([network, slow]); }
      catch(e){ return cached; }
    })());
    return;
  }

  const sameOriginAsset = url.origin === self.location.origin && /\/(assets\/|manifest\.webmanifest$)/.test(url.pathname);
  if(sameOriginAsset || CDN_HOSTS.includes(url.hostname)){
    event.respondWith(caches.open(CACHE).then(async c => {
      const cached = await c.match(req);
      const fresh = fetch(req).then(res => {
        if(res && (res.ok || res.type === 'opaque')){
          c.put(req, res.clone()).catch(() => {});
          if(sameOriginAsset && APP_FILE.test(url.pathname)) pruneOldVersions(c, url).catch(() => {});
        }
        return res;
      });
      if(cached){ fresh.catch(() => {}); return cached; }
      return fresh;
    }));
  }
});
