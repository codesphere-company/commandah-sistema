// 08/12 teste grátis (visual B escolhido pelo dono): a entrada tem dois modos. "entrar" (padrão) e "teste" — cartão
// "Teste grátis no seu negócio" (08/12: sem repetir o nome do logo) com nome, e-mail, senha e o anti-robô; o convite fica atrás de
// "Tenho um código de convite". O endereço com ?teste abre direto no cadastro (link da página de vendas).
let tsModo = null, tsComConvite = false;
function tsMarcaHtml(){ return '<div class="login-brand login-brand--commandah"><img class="login-mark" src="assets/marca/horizontal-cor.svg" alt="Commandah"><img class="login-mark-dk" src="assets/marca/horizontal-cor-escuro.svg" alt=""></div>'; }
function renderTenantSetup(modo){
  if(!modo) modo = tsModo || (/[?&]teste(=|&|$)/.test(location.search) ? 'teste' : 'entrar');
  tsModo = modo;
  const overlay = document.getElementById('tenantSetupOverlay');
  overlay.style.display = 'flex';
  overlay.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:100vh;background:var(--c-bg);position:fixed;inset:0;z-index:999;padding:20px;overflow:auto;';
  const marca = tsMarcaHtml();
  if(modo==='teste'){
    overlay.innerHTML = `<div class="login-box ts-cadastro">${marca}
    <span class="ts-selo">14 dias grátis · sem cartão</span>
    <h1>Teste grátis no seu negócio</h1>
    <div class="field"><label for="tsBusinessName">Nome do estabelecimento</label><input id="tsBusinessName" placeholder="Ex: Lanchonete da Rosa" maxlength="80" autocomplete="organization"></div>
    <div class="field"><label for="tsEmail">E-mail</label><input id="tsEmail" type="email" placeholder="seu@email.com" autocomplete="username"></div>
    <div class="field"><label for="tsPassword">Senha (8 letras ou mais)</label><div class="senha-olho"><input id="tsPassword" type="password" autocomplete="new-password">${tsOlhoBtn()}</div></div>
    <div class="field ts-convite"${tsComConvite?'':' hidden'}><label for="tsInvite">Código de convite</label><input id="tsInvite" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20"></div>
    <p id="tsError" class="sub ts-erro" role="alert" hidden></p>
    <div id="tsTurnstile" class="ts-turnstile"></div>
    <button class="btn btn-primary btn-block ts-comecar" id="tsSignUpBtn" onclick="tenantSignUp()">${tsComConvite?'Criar estabelecimento':'Começar teste grátis'}</button>
    ${tsComConvite?'':'<button type="button" class="ts-link" id="tsTemConvite" onclick="tsMostrarConvite()">Tenho um código de convite ›</button>'}
    <button type="button" class="ts-link" id="tsModoEntrar" onclick="renderTenantSetup('entrar')">Já tenho conta: entrar</button>
  </div>`;
  } else {
    // 08/12 (visual 1 "cartão limpo", escolhido pelo dono): o nome aparece uma vez só (no logo); título "Entrar",
    // uma linha de apoio e o teste grátis embaixo, no mesmo molde do cadastro (.ts-cadastro). Sem estilo inline.
    overlay.innerHTML = `<div class="login-box ts-cadastro ts-entrar">${marca}
    <h1>Entrar</h1>
    <p class="ts-apoio">Acesso do dono do estabelecimento.</p>
    <div class="field"><label for="tsEmail">E-mail</label><input id="tsEmail" type="email" placeholder="seu@email.com" autocomplete="username"></div>
    <div class="field"><label for="tsPassword">Senha</label><div class="senha-olho"><input id="tsPassword" type="password" autocomplete="current-password">${tsOlhoBtn()}</div></div>
    <button type="button" class="ts-link esq-link" id="tsEsqueci" onclick="esqAbrir('estab')">Esqueci a senha</button>
    <p id="tsError" class="sub ts-erro" role="alert" hidden></p>
    <div id="tsTurnstile" class="ts-turnstile"></div>
    <button class="btn btn-primary btn-block ts-comecar" id="tsSignInBtn" onclick="tenantSignIn()">Entrar</button>
    <div class="ts-teste-bloco">
      <span class="ts-selo">14 dias grátis · sem cartão</span>
      <button type="button" class="btn btn-block ts-ir-teste" id="tsModoTeste" onclick="renderTenantSetup('teste')">Começar teste grátis</button>
    </div>
  </div>`;
  }
  tsEnterEntra();
  tsTurnstileRemontar();
}
// 19/12/2026 (dono): olho para conferir a senha digitada e Enter no computador entra sem clicar no botão.
function tsOlhoBtn(){ return '<button type="button" class="senha-olho-btn" aria-label="Mostrar senha" aria-pressed="false" onclick="tsAlternarOlho(this)">'+ICN.eye+'</button>'; }
function tsAlternarOlho(btn){
  const campo = btn.parentNode.querySelector('input'); if(!campo) return;
  const mostrar = campo.type==='password';
  campo.type = mostrar ? 'text' : 'password';
  btn.innerHTML = mostrar ? ICN.eyeOff : ICN.eye;
  btn.setAttribute('aria-label', mostrar ? 'Esconder senha' : 'Mostrar senha');
  btn.setAttribute('aria-pressed', mostrar ? 'true' : 'false');
  campo.focus();
}
function tsEnterEntra(){
  const botao = document.getElementById('tsSignInBtn') || document.getElementById('tsSignUpBtn'); if(!botao) return;
  ['tsBusinessName','tsEmail','tsPassword','tsInvite'].forEach(id=>{
    const el = document.getElementById(id); if(!el) return;
    el.addEventListener('keydown', e=>{ if(e.key==='Enter' && !e.isComposing){ e.preventDefault(); if(!botao.disabled) botao.click(); } });
  });
}
// t234 (14/12/2026, dono — Esqueci a senha): o cartão foi trocado (entrar, teste, esqueci a senha): tira o quadrinho antigo e monta no #tsTurnstile novo.
function tsTurnstileRemontar(){
  try{ if(window.turnstile && tsTurnstileWidgetId!=null && window.turnstile.remove) window.turnstile.remove(tsTurnstileWidgetId); }catch(e){}
  tsTurnstileWidgetId = null; tsCaptchaToken = null;
  renderTurnstileWidget();
}
function tsMostrarConvite(){
  const vals = ['tsBusinessName','tsEmail','tsPassword'].map(id=>(document.getElementById(id)||{}).value||'');
  tsComConvite = true; renderTenantSetup('teste');
  ['tsBusinessName','tsEmail','tsPassword'].forEach((id,i)=>{ const el = document.getElementById(id); if(el) el.value = vals[i]; });
  const c = document.getElementById('tsInvite'); if(c) c.focus();
}
function renderTurnstileWidget(){
  // O script da Cloudflare chega assíncrono: espera por ele (antes tentava uma vez só, 300 ms
  // depois, e o quadrinho "não sou robô" às vezes nunca aparecia — com captcha ligado no
  // Supabase, o login falharia).
  let tries = 0;
  const mount = ()=>{
    const box = document.getElementById('tsTurnstile');
    if(!box) return;
    if(!window.turnstile){
      if(++tries <= 66){ setTimeout(mount, 300); return; }
      tsCaptchaFailed = true;
      box.innerHTML = '<p class="sub" style="color:var(--c-danger)">A verificação "não sou robô" não carregou. Recarregue a página; se continuar, desligue o bloqueador de anúncios para este site.</p>';
      return;
    }
    if(box.childElementCount) return;
    tsCaptchaToken = null;
    tsTurnstileWidgetId = window.turnstile.render('#tsTurnstile', {
      sitekey: TURNSTILE_SITE_KEY,
      callback: (token)=>{ tsCaptchaToken = token; tsCaptchaFailed = false; tsCaptchaAviso(null); },
      'expired-callback': ()=>{ tsCaptchaToken = null; },
      'error-callback': (codigo)=>{ tsCaptchaToken = null; tsCaptchaFailed = true; tsCaptchaAviso(codigo); }
    });
  };
  mount();
}
// PR #589, 08/12 (dono: "o turnstile não funciona em 1 celular"): antes o erro do Cloudflare ficava calado e o
// quadrinho só girava ou falhava. Agora mostra o código (para saber a causa) e "Tentar de novo".
function tsCaptchaAviso(codigo){
  const box = document.getElementById('tsTurnstile'); if(!box) return;
  let el = document.getElementById('tsCaptchaErro');
  if(codigo==null){ if(el) el.remove(); return; }
  const c = String(codigo);
  const dica = /^1105/.test(c) ? 'Este navegador não é aceito: atualize o navegador ou use o Chrome.'
    : /^1106/.test(c) ? 'A verificação demorou demais. Toque em Tentar de novo com a internet firme.'
    : /^1102/.test(c) ? 'Este endereço não está liberado na verificação. Avise o suporte.'
    : /^200/.test(c) ? 'A verificação foi bloqueada: desligue bloqueador de anúncios, VPN ou "DNS privado" e tente de novo.'
    : 'Confira se a data e a hora do celular estão automáticas, desligue VPN ou bloqueador e tente de novo. Se continuar, use outro navegador (Chrome).';
  if(!el){ el = document.createElement('p'); el.id = 'tsCaptchaErro'; el.className = 'ts-erro ts-captcha-erro'; el.setAttribute('role','alert'); box.insertAdjacentElement('afterend', el); }
  el.innerHTML = 'A verificação "não sou robô" não passou neste aparelho (código ' + h(c) + '). ' + h(dica)
    + ' <button type="button" class="ts-link" onclick="tsCaptchaTentarDeNovo()">Tentar de novo</button>';
}
// PR #589 (revisão): Tentar de novo zera a falha também; senão o Entrar seguia sem token e o servidor recusava.
function tsCaptchaTentarDeNovo(){ tsCaptchaFailed = false; tsCaptchaAviso(null); resetTurnstile(); }
function resetTurnstile(){
  tsCaptchaToken = null;
  try{ if(window.turnstile && tsTurnstileWidgetId!=null) window.turnstile.reset(tsTurnstileWidgetId); }catch(e){}
}
function showTenantError(msg){ const el=document.getElementById('tsError'); if(el){ el.hidden=false; el.style.display='block'; el.textContent=msg; } }
function copyTenantCode(){
  const code = getTenantId();
  navigator.clipboard?.writeText(code).then(()=>toast('Código copiado.')).catch(()=>toast('Não foi possível copiar automaticamente — selecione o texto e copie manualmente.'));
}
async function changeTenantSetup(){
  if(!await confirmarAcao('Isso vai desconectar este aparelho e pedir login de novo. Os dados continuam salvos no Supabase, só esse aparelho vai precisar entrar de novo. Continuar?')) return;
  try{ if(supabaseClient) await supabaseClient.auth.signOut(); }catch(e){}
  aparelhoEsquecerLista(); // 18/12/2026: este aparelho deixa de reabrir no PIN
  try{ localStorage.removeItem(TENANT_KEY); }catch(e){}
  try{ await VendasCache.apagarTudo(); }catch(e){} // 05/12: cópia local das vendas sai junto
  try{ await CopiaLocal.apagarTudo(); }catch(e){} // abertura leve (07/12): cadastros, sócios e fiado também (LGPD)
  location.reload();
}
async function tenantSignIn(){
  const email = (document.getElementById('tsEmail').value||'').trim();
  const password = document.getElementById('tsPassword').value||'';
  if(!email || !password){ showTenantError('Preencha e-mail e senha.'); return; }
  if(!tsCaptchaToken && !tsCaptchaFailed){ showTenantError('Aguarde a verificação "não sou robô" (alguns segundos) e tente de novo.'); return; }
  const btn=document.getElementById('tsSignInBtn'); btn.disabled=true; btn.textContent='Entrando...';
  try{
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password, options: tsCaptchaToken ? { captchaToken: tsCaptchaToken } : {} });
    if(error){ showTenantError(/captcha/i.test(error.message||'') ? 'A verificação "não sou robô" falhou. Recarregue a página e tente de novo.' : 'E-mail ou senha incorretos.'); resetTurnstile(); return; }
    const erro = await tsEntrarDepoisDoLogin(data.user.id);
    if(erro) showTenantError(erro);
  } finally { btn.disabled=false; btn.textContent='Entrar'; resetTurnstile(); }
}
// t234 (14/12/2026, dono — Esqueci a senha): depois do e-mail e senha (ou da senha nova do "Esqueci a senha"): código do autenticador, estabelecimento e
// abre o sistema. Devolve o texto do erro, ou nada quando entrou.
async function tsEntrarDepoisDoLogin(userId){
  // Auditoria 11/11, item 3: conta do dono com verificação em duas etapas pede o código antes de seguir.
  if(await donoPrecisaCodigo() && !await pedirCodigoDoDono()) return 'Entrada cancelada. Digite a senha de novo para tentar outra vez.';
  const resolved = await resolveTenantSession(userId);
  if(resolved && resolved.networkError) return 'Não foi possível falar com o servidor. Confira a internet e tente de novo.';
  if(!resolved) return 'Essa conta ainda não tem um estabelecimento vinculado.';
  sessionIsOwner = resolved.isOwner;
  setTenantId(resolved.tenantId);
  // Sem isto o loadAll rodava sem a nuvem: toda leitura falhava e a tela de colaboradores
  // vinha vazia até recarregar (o boot só monta a nuvem quando já existe sessão salva).
  storageApi = buildSupabaseStorageApi(supabaseClient, resolved.tenantId);
  document.getElementById('tenantSetupOverlay').style.display = 'none';
  startApp();
  return '';
}
async function tenantSignUp(){
  // Auditoria 11/11 (A1): o cadastro público do Auth fica desligado. Quem cria o dono e o
  // estabelecimento é a Edge Function "cadastro", e só com código de convite; o tenant_id
  // vem do servidor (antes o navegador escolhia e inseria direto em tenant_owners).
  const email = (document.getElementById('tsEmail').value||'').trim();
  const password = document.getElementById('tsPassword').value||'';
  const name = (document.getElementById('tsBusinessName').value||'').trim();
  const codigo = ((document.getElementById('tsInvite')||{}).value||'').trim(); // 08/12: sem código = teste grátis
  if(!email || !password || !name){ showTenantError('Preencha nome do estabelecimento, e-mail e senha.'); return; }
  if(password.length<8){ showTenantError('A senha precisa ter pelo menos 8 caracteres.'); return; }
  if(!tsCaptchaToken && !tsCaptchaFailed){ showTenantError('Aguarde a verificação "não sou robô" (alguns segundos) e tente de novo.'); return; }
  const btn=document.getElementById('tsSignUpBtn'); btn.disabled=true; btn.textContent='Criando...';
  try{
    const corpo = codigo ? { codigo, nome:name, email, senha:password } : { nome:name, email, senha:password, turnstile:tsCaptchaToken };
    const { data, error } = await supabaseClient.functions.invoke('cadastro', { body:corpo });
    if(error || !data || data.error || !data.tenant_id){
      let msg = data && data.error;
      if(!msg && error && error.context && typeof error.context.json==='function'){ try{ const b = await error.context.json(); msg = b && b.error; }catch(e){} }
      showTenantError(msg || 'Não foi possível criar o estabelecimento agora. Confira a internet e tente de novo.');
      return;
    }
    const tenantId = data.tenant_id;
    // Sem convite o servidor já usou o token do anti-robô: pede outro antes de entrar (até ~10 s).
    if(!codigo){ resetTurnstile(); for(let i=0; i<40 && !tsCaptchaToken; i++) await new Promise(r=>setTimeout(r,250)); }
    const { error: signErr } = await supabaseClient.auth.signInWithPassword({ email, password, options: tsCaptchaToken ? { captchaToken: tsCaptchaToken } : {} });
    if(signErr){ showTenantError('Estabelecimento criado. Agora entre com o e-mail e a senha (botão Entrar).'); return; }
    sessionIsOwner = true; // a função acabou de criar a linha em tenant_owners: é o dono
    setTenantId(tenantId);
    storageApi = buildSupabaseStorageApi(supabaseClient, tenantId);
    document.getElementById('tenantSetupOverlay').style.display = 'none';
    startApp();
  } finally { btn.disabled=false; btn.textContent = codigo ? 'Criar estabelecimento' : 'Começar teste grátis'; resetTurnstile(); }
}
function startApp(){
  loadAll().then(checkLocalModeLeftovers);
  let cicloPlano = 0;
  setInterval(async ()=>{
    if(!currentUser) return;
    if(++cicloPlano % 10 === 0 && typeof planoInfoAtualizar==='function') planoInfoAtualizar(); // 08/12: a cada 5 min relê o plano (pagou / teste venceu)
    let freshOrders, orderRows, rSales, salesRows;
    try{
      if(isCloudMode()){ orderRows = await OrdersStore.changes(); salesRows = await SalesStore.changes(); } // BD-06 / EST-01: só o que mudou
      else freshOrders = await OrdersStore.load();
      if(!isCloudMode()) rSales = await storageApi.get(STORE.sales);
    }catch(e){ noteSyncResult(false, e); return; }
    noteSyncResult(true);
    if(FilaEnvio.haPendencia()) FilaEnvio.enviar(); // venda sem internet (PR 1): a rede voltou, sobe a fila do disco
    else semInternetDepoisDoEnvio(); // passo 4: fichas de outros computadores e NFC-e que esperavam a internet
    try{
      const changedOrders = orderRows ? mergeOrderChanges(orderRows) : JSON.stringify(freshOrders) !== JSON.stringify(state.orders);
      let changedSales;
      if(salesRows) changedSales = mergeSalesChanges(salesRows);
      else {
        const freshSales = rSales ? JSON.parse(rSales.value) : [];
        changedSales = JSON.stringify(freshSales) !== JSON.stringify(state.sales);
        if(changedSales) state.sales = freshSales;
      }
      if(changedOrders && freshOrders) state.orders = freshOrders;
      if(changedOrders || changedSales){
        const cozView = document.getElementById('view-cozinha');
        if(cozView && cozView.classList.contains('active')) renderCozinha();
        const monView = document.getElementById('view-monitor-pedidos');
        if(monView && monView.classList.contains('active')) renderMonitorPedidos(); // 02/12: TV do cliente acompanha a cozinha
        const garcomApp = document.getElementById('garcomApp');
        if(garcomApp && garcomApp.classList.contains('show') && (!gcFlow || gcFlow.step==='home')) gcRenderHome();
        renderScoreboard();
      }
    }catch(e){}
  }, 6000);
  setInterval(()=>{
    const cozView = document.getElementById('view-cozinha');
    if(cozView && cozView.classList.contains('active')) renderCozinha();
    const comandasView = document.getElementById('view-comandas');
    if(comandasView && comandasView.classList.contains('active')) renderComandas();
    // OP-14: fiado lançado em outro aparelho bloqueia o sócio aqui também.
    // 18/12/2026 (dono): antes do fiado, a lista (excluído/criado/editado em outro aparelho aparece em até 30 s).
    (currentUser ? MembersStore.refreshList().catch(()=>false) : Promise.resolve(false))
      .then(lista=>MembersStore.refreshDebts().then(changed=>{ if((lista || changed) && !document.querySelector('#modalRoot .modal')) renderAll(); }))
      .catch(()=>{});
    // BD-03: caixa aberto/fechado/lançado em outro aparelho aparece aqui também.
    // Caixa por operador (13/11): ligado, o polling próprio (iniciarPollingCaixa) cuida do refresh.
    if(!modoCaixaPorOperador()) refreshCashState().then(changed=>{ if(changed && !document.querySelector('#modalRoot .modal')) renderAll(); else if(changed) renderScoreboard(); });
  }, 30000);
  // Revisão B2 (08/11): produto pausado/ativado ou catálogo editado em outro aparelho (caixa-multiaparelho.js).
  // 05/12 (dono): junto, o estoque (produto que volta a ter estoque aparece na Ficha e no Novo pedido sem sair deles).
  // A cada 10 s (era 30 s no catálogo): só lê o número da versão; a lista só vem quando mudou.
  setInterval(async ()=>{
    if(!currentUser) return;
    const [cat, est] = await Promise.all([atualizarCatalogoSeMudou(), atualizarEstoqueSeMudou()]);
    if(cat || est || produtosRedesenharDepois){ produtosRedesenharDepois = false; redesenharDepoisDoCatalogo(); }
  }, 10000);
  if(typeof waIniciarAvisos==='function') waIniciarAvisos(); // WhatsApp etapa 2 (25/11): aviso de mensagem nova
  iniciarPollingCaixa(); // caixa por operador (13/11): 5 s travado / 30 s normal, só com o ajuste ligado
  // Computador de caixa (impressão de tudo que for lançado aqui): descobre qual computador é.
  setTimeout(detectLocalPrintAgent, 3000);
  setInterval(detectLocalPrintAgent, 5*60*1000);
  // Vigia a fila de impressão: agente fechado = ficha que nunca sai no papel.
  setTimeout(()=>{ checkPrintAgentStatus().then(checkStuckPrintQueue); }, 20000);
  setInterval(()=>{ checkPrintAgentStatus().then(checkStuckPrintQueue); }, 60000);
  setTimeout(()=>{
    const overlay = document.getElementById('loginOverlay');
    const appShown = document.getElementById('app') && document.getElementById('app').classList.contains('show');
    const garcomShown = document.getElementById('garcomApp') && document.getElementById('garcomApp').classList.contains('show');
    if(overlay && (!overlay.innerHTML.trim() || overlay.querySelector('.boot-loading')) && !appShown && !garcomShown){
      // Ainda carregando não é erro: avisa e só mostra o erro se passar de 30 s.
      overlay.innerHTML = '<div class="login-box boot-loading"><h1>Carregando os dados…</h1><p class="sub">Primeira abertura neste aparelho pode levar alguns segundos.</p></div>';
      setTimeout(()=>{
        const stillLoading = overlay.querySelector('.boot-loading') && !(document.getElementById('app')||{classList:{contains:()=>false}}).classList.contains('show');
        if(stillLoading) overlay.innerHTML = '<div class="login-box"><h1>Não foi possível carregar</h1><p class="sub">A tela não terminou de carregar. Isso costuma acontecer quando o computador bloqueia algum recurso externo (rede corporativa/firewall) ou por falta de conexão à internet. Tente: 1) recarregar a página, 2) checar sua conexão, 3) se estiver numa rede de trabalho, tentar em outra rede.</p><button class="btn btn-primary btn-block" onclick="location.reload()">Recarregar</button></div>';
      }, 24000);
    }
  }, 6000);
}
