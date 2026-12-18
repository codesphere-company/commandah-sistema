/* Se o jsdelivr não entregou o SDK, tenta de novo por ele e depois pelo unpkg.
   Cada tentativa injeta uma tag nova: a <script> original já falhou e não recarrega. */
const SUPABASE_SDK_URLS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.0/dist/umd/supabase.js',
  'https://unpkg.com/@supabase/supabase-js@2.117.0/dist/umd/supabase.js'
];
// Mesmo arquivo nos dois CDNs (conferido byte a byte): mesmo hash.
const SUPABASE_SDK_SRI = 'sha384-xPW3QHswsICVC2mW6BFNwMbhpLkbZ133fKOhxNx3QGGgAOJfL3O9t8r2aWn1aez6';
function loadScriptOnce(src, timeoutMs, integrity){
  return new Promise(resolve=>{
    const s = document.createElement('script');
    const timer = setTimeout(()=>{ s.onload = s.onerror = null; resolve(false); }, timeoutMs);
    if(integrity){ s.integrity = integrity; s.crossOrigin = 'anonymous'; }
    s.src = src;
    s.onload = ()=>{ clearTimeout(timer); resolve(true); };
    s.onerror = ()=>{ clearTimeout(timer); resolve(false); };
    document.head.appendChild(s);
  });
}
async function loadSupabaseSdkFallback(){
  for(const url of SUPABASE_SDK_URLS){
    await loadScriptOnce(url, 8000, SUPABASE_SDK_SRI);
    if(window.supabase && typeof window.supabase.createClient==='function') return true;
  }
  return false;
}
/* Tela de "sem servidor" no boot. Não existe mais Modo Local: vender gravando só
   no aparelho parecia funcionar, mas nada subia pro servidor. Aqui o app espera
   e tenta de novo sozinho a cada BOOT_RETRY_MS. */
const BOOT_RETRY_MS = 10000;
let bootRetryTimer = null;
function renderBootNetworkError(sub){
  const overlay = document.getElementById('tenantSetupOverlay');
  overlay.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:100vh;background:var(--c-bg);position:fixed;inset:0;z-index:999;padding:20px;overflow:auto;';
  overlay.innerHTML = '<div class="login-box" style="max-width:440px"><div class="login-brand login-brand--commandah"><img class="login-mark" src="assets/marca/horizontal-cor.svg" alt="Commandah"><img class="login-mark-dk" src="assets/marca/horizontal-cor-escuro.svg" alt=""></div><h1>Sem conexão com o servidor</h1><p class="sub">'+(sub||'Você continua logado, mas o servidor não respondeu. Confira a internet e toque em Recarregar.')+'</p><p class="sub">Tentando de novo automaticamente...</p><button class="btn btn-primary btn-block" onclick="location.reload()">Recarregar</button></div>';
  clearTimeout(bootRetryTimer);
  bootRetryTimer = setTimeout(boot, BOOT_RETRY_MS);
}
function hideBootNetworkError(){
  clearTimeout(bootRetryTimer); bootRetryTimer = null;
  const overlay = document.getElementById('tenantSetupOverlay');
  overlay.style.display = 'none'; overlay.innerHTML = '';
}
async function boot(){
  const hasClaudeStorage = window.storage && typeof window.storage.get==='function' && typeof window.storage.set==='function';
  if(hasClaudeStorage){ storageApi = await createStorageAdapter(); startApp(); return; }
  const ready = await waitForSupabaseSdk(6000) || await loadSupabaseSdkFallback();
  if(!ready){
    renderBootNetworkError('O sistema não conseguiu carregar. Confira a internet e toque em Recarregar.');
    return;
  }
  if(bootRetryTimer!==null) hideBootNetworkError();
  const escAberto = typeof escritorioQuerAbrir==='function' && escritorioQuerAbrir();
  // t-esc-equipe (10/12): a página do escritório guarda o login à parte (como o painel/). Antes, no navegador que já
  // estava logado no sistema, ela abria com a conta do estabelecimento ("não é escritório") e o Sair dela deslogava o sistema.
  if(!supabaseClient) supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY,
    escAberto ? { auth:{ storageKey:'commandah-escritorio-auth' } } : undefined);
  // Escritório contábil (t-escritorio, 30/11): ?escritorio abre a página do escritório e nunca chega ao PIN.
  if(escAberto){ abrirEscritorio(); return; }
  // Venda sem internet (PR 2, 08/12): aparelho sem rede que já abriu com internet nos últimos 3 dias abre com a
  // cópia local (core/sem-internet.js) em vez da tela de erro.
  if(navigator.onLine===false && abrirSemInternet()) return;
  const { data: { session }, error: erroSessao } = await supabaseClient.auth.getSession();
  // Sessão vencida e sem rede para renovar: a sessão volta vazia com erro de rede. Não é "deslogado".
  if(!session && erroSessao && falhaDeRede(erroSessao) && abrirSemInternet()) return;
  // 18/12/2026 (dono, opção A): aparelho já configurado reabre na tela do PIN, sem pedir o dono (core/login.js).
  if(!session && !erroSessao && abrirNoPin()) return;
  if(session){
    // Auditoria 11/11, item 3: sessão só de senha de um dono com duas etapas ligada pede o código ao reabrir.
    if(await donoPrecisaCodigo() && !await pedirCodigoDoDono()){ renderTenantSetup(); return; }
    const resolved = await resolveTenantSession(session.user.id);
    if(resolved && resolved.networkError){
      // Sessão salva e válida, só o servidor não respondeu: mandar pra tela de
      // e-mail/senha faria o operador achar que foi deslogado.
      if(abrirSemInternet()) return; // PR 2: com cópia local, abre e vende
      renderBootNetworkError();
      return;
    }
    if(resolved){
      semInternetLembrarAparelho(resolved.tenantId); // PR 2: este computador pode abrir sem internet
      sessionIsOwner = resolved.isOwner;
      setTenantId(resolved.tenantId);
      storageApi = buildSupabaseStorageApi(supabaseClient, resolved.tenantId);
      startApp();
      return;
    }
  }
  renderTenantSetup();
}
// Item 7 (16/11): dentro de iframe o <head> já parou a página e mostrou o aviso; se algum navegador seguir
// carregando mesmo assim, o app não liga (nem sessão nem tela de login dentro da moldura).
if(!window.__commandahEmMoldura) boot();
