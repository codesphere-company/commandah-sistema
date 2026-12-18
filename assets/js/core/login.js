/* ============ LOGIN ============ */
/* 18/12/2026 (dono, opção A): o aparelho já configurado reabre direto na tela do PIN, sem e-mail, senha nem código do
   autenticador. Antes: o Sair do colaborador encerra a sessão (por segurança) e, ao reabrir o Commandah sem sessão, o
   aparelho caía na entrada do dono; com a verificação em duas etapas ligada, pedia o código toda vez que abria.
   Agora a tela do PIN guarda no aparelho só a lista que ela mesma mostra (nome, papel, tamanho do PIN; nunca PIN nem
   hash) e o nome/logo do estabelecimento. Sem sessão, com essa lista e o estabelecimento deste aparelho (TENANT_KEY),
   o boot abre a tela do PIN; o PIN entra pela staff-auth como sempre e os dados vêm depois, com a sessão do colaborador.
   Validade de 30 dias desde a última vez que a lista foi vista com internet. "Sair deste aparelho" apaga a lista. */
const APARELHO_PIN_VALIDADE_MS = 30*24*3600*1000;
let aparelhoSemSessao = false; // aberto no PIN sem sessão: nada foi lido do servidor ainda
function aparelhoPinKey(t){ return 'commandah:aparelho-pin:' + t; }
function aparelhoLembrarLista(){
  if(aparelhoSemSessao || !isCloudMode() || !storageApi || !storageApi.tenantId || (falhasDeLeitura||[]).length) return;
  if(getTenantId()!==String(storageApi.tenantId)) return; // "Sair deste aparelho" já tirou o estabelecimento: não grava de novo
  const users = (state.users||[]).filter(u=>u && u.active!==false && u.migratedAuth)
    .map(u=>({ id:u.id, name:u.name, username:u.username, role:u.role, origem:u.origem, pinLength:u.pinLength, operaCaixa:u.operaCaixa, migratedAuth:true, active:true }));
  if(!users.length) return;
  const s = state.settings||{}, logo = v=>typeof v==='string' && v.length<400000 ? v : '';
  const dado = { users, clubName:s.clubName||'', brandLogo:logo(s.brandLogo), brandLogoDark:logo(s.brandLogoDark), em:Date.now() };
  try{ localStorage.setItem(aparelhoPinKey(storageApi.tenantId), JSON.stringify(dado)); }
  catch(e){ try{ dado.brandLogo = dado.brandLogoDark = ''; localStorage.setItem(aparelhoPinKey(storageApi.tenantId), JSON.stringify(dado)); }catch(e2){} }
}
function aparelhoLista(t){
  try{ const d = JSON.parse(localStorage.getItem(aparelhoPinKey(t))||'null');
    const idade = d ? Date.now()-(d.em||0) : -1;
    return d && Array.isArray(d.users) && d.users.length && idade>=0 && idade<APARELHO_PIN_VALIDADE_MS ? d : null; }catch(e){ return null; }
}
function aparelhoEsquecerLista(){ try{ const t = getTenantId(); if(t) localStorage.removeItem(aparelhoPinKey(t)); }catch(e){} }
// boot.js: sem sessão (e sem erro de rede). true = abriu na tela do PIN.
function abrirNoPin(){
  const t = getTenantId(), d = t && aparelhoLista(t);
  if(!d || !supabaseClient) return false;
  sessionIsOwner = false;
  storageApi = buildSupabaseStorageApi(supabaseClient, t);
  aparelhoSemSessao = true;
  startApp();
  return true;
}
// carregarDados() com aparelhoSemSessao: só a lista do PIN e o nome/logo; o resto vem no login do colaborador.
function carregarDadosDoAparelho(){
  const d = aparelhoLista(storageApi.tenantId) || { users:[] };
  const scalarDefaults = { cashSession:null, settings:{clubName:'', pixKey:'', receiptFooter:'Obrigado pela preferência!'}, orderCounter:0 };
  Object.keys(STORE).forEach(k=>{ state[k] = k in scalarDefaults ? JSON.parse(JSON.stringify(scalarDefaults[k])) : []; });
  state.users = d.users;
  state.settings.clubName = d.clubName||''; state.settings.brandLogo = d.brandLogo||''; state.settings.brandLogoDark = d.brandLogoDark||'';
  state.plano = null; state.planoInfo = null;
  dadosCarregadosComo = null; // o login por PIN relê tudo com a sessão do colaborador
  falhasDeLeitura = [];
  try{ applyBranding(); }catch(e){}
  return falhasDeLeitura;
}
// Logo do estabelecimento conforme o tema (31/10): no modo escuro usa o logotipo para fundo escuro,
// se houver; senão, o de sempre.
function temaEscuro(){ return document.documentElement.getAttribute('data-theme')==='dark'; }
function logoDoEstabelecimento(){ const s=state.settings||{}; return (temaEscuro()&&s.brandLogoDark)||s.brandLogo||''; }
// 18/12/2026 (dono): a tela do PIN ganha "Sair deste aparelho e entrar com o e-mail do dono" (changeTenantSetup, pede confirmação).
// Antes só dava para sair por Configurações, depois de entrar com PIN de administrador; com a sessão do dono aparece também
// o link da verificação em duas etapas.
function renderLogin(){
  const overlay = document.getElementById('loginOverlay');
  const isDefaultOnly = state.users.length<=2 && state.users.some(u=>u.username==='admin'&&u.pin==='1234');
  const clubLogo = !!logoDoEstabelecimento();
  const brandBadge = clubLogo
    ? `<img class="logo-estabelecimento" src="${logoDoEstabelecimento()}" alt="${h(state.settings.clubName||'Estabelecimento')}">`
    : `<img class="login-mark" src="assets/marca/horizontal-cor.svg" alt="Commandah"><img class="login-mark-dk" src="assets/marca/horizontal-cor-escuro.svg" alt="">`;
  overlay.innerHTML = `
  <div class="login-box">
    ${clubLogo?`<div class="login-powered">${ICN.brandmark(undefined,undefined,18)}<span>Commandah</span></div>`:''}
    <div class="login-brand${clubLogo?'':' login-brand--commandah'}">${brandBadge}</div>
    ${state.settings.clubName?`<h1>${h(state.settings.clubName)}</h1>`:''}
    ${semColaboradoresNaNuvem() ? primeiroAcessoHtml() : `<p class="sub">${isDefaultOnly? 'Primeiro acesso — toque em Administrador e troque o PIN padrão em Configurações' : 'Selecione seu usuário para entrar'}</p>
    ${loginEscolhaHtml()}`}
    ${donoProtecaoLinkHtml()}
    ${semColaboradoresNaNuvem() ? '' : `<p class="login-privacy"><button type="button" class="link-btn" onclick="changeTenantSetup()">Sair deste aparelho e entrar com o e-mail do dono</button></p>`}
    ${typeof escritorioDonoLinkHtml==='function' ? escritorioDonoLinkHtml() : ''}
    <p class="login-privacy"><button type="button" class="link-btn" onclick="openPrivacyNotice()">Aviso de privacidade</button></p>
  </div>`;
  overlay.classList.remove('hide');
  document.getElementById('app').classList.remove('show');
  ligarBuscaDoLogin();
  aparelhoLembrarLista(); // 18/12/2026: reabrir no PIN sem sessão
}
/* Auditoria 11/11: estabelecimento novo na nuvem não ganha mais Administrador com PIN 1234.
   Sem colaborador ativo, a sessão do dono cria o Administrador aqui, já com PIN próprio de
   6 dígitos validado no servidor (create_operator recusa PIN óbvio). */
function semColaboradoresNaNuvem(){ return isCloudMode() && !state.users.some(u=>u.active!==false); }
function primeiroAcessoHtml(){
  if(!sessionIsOwner) return `<p class="sub">Nenhum colaborador cadastrado ainda. Entre neste aparelho com o e-mail e a senha do dono do estabelecimento para criar o Administrador.</p>
    <button class="btn btn-block" onclick="changeTenantSetup()">Entrar com o e-mail do dono</button>`;
  return `<p class="sub"><b>Primeiro acesso:</b> crie o Administrador. Ele entra com o PIN e cadastra os outros colaboradores.</p>
    <div class="field" style="text-align:left"><label for="paNome">Nome</label><input id="paNome" value="Administrador" maxlength="60" autocomplete="off"></div>
    <div class="field" style="text-align:left"><label for="paPin">PIN (6 dígitos)</label><input id="paPin" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></div>
    <div class="field" style="text-align:left"><label for="paPin2">Repita o PIN</label><input id="paPin2" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></div>
    <p class="sub" style="text-align:left">Não use 1234, 000000 nem sequências. Não conte o PIN a ninguém.</p>
    <button class="btn btn-primary btn-block" id="paSalvar" onclick="criarPrimeiroAdmin()">Criar Administrador</button>`;
}
async function criarPrimeiroAdmin(){
  const name=(document.getElementById('paNome').value||'').trim();
  const pin=(document.getElementById('paPin').value||'').trim();
  const pin2=(document.getElementById('paPin2').value||'').trim();
  if(!name){ toast('Informe o nome do Administrador.'); return; }
  if(!validPin(pin,6)){ toast('O PIN do Administrador precisa ter 6 dígitos numéricos.'); return; }
  if(pin!==pin2){ toast('Os dois PINs não conferem.'); return; }
  if(pinFraco(pin)){ toast('Esse PIN é fácil de adivinhar. Evite 1234, 000000 e sequências.'); return; }
  const btn=document.getElementById('paSalvar'); btn.disabled=true; btn.textContent='Criando...';
  try{
    const id=uid();
    const r=await staffAuthCall({ action:'create_operator', staff_id:id, name, role:'admin', pin });
    if(r.error){ toast(r.error==='Não foi possível conferir a senha agora.'?'Não foi possível criar o Administrador agora. Confira a internet e tente de novo.':r.error); return; }
    state.users.push({ id, name, username:'admin', role:'admin', origem:'caixa', migratedAuth:true, pinLength:6, active:true });
    if(!await save('users')){ toast('O Administrador foi criado, mas o cadastro não foi salvo. Tente de novo.'); return; }
    renderLogin();
    toast('Administrador criado. Toque no nome e digite o PIN.');
  } finally { const b=document.getElementById('paSalvar'); if(b){ b.disabled=false; b.textContent='Criar Administrador'; } }
}
// 08/11 (pedido do dono): com muitos colaboradores a grade de botões ficava enorme e quebrava a tela.
// Agora: o aparelho lembra quem entrou por último ("Continuar como …", só falta o PIN) e os demais
// escolhem o nome num campo com busca (digitou, filtrou; Enter escolhe o primeiro), lista com rolagem.
function chaveUltimoLogin(){ const t=(typeof storageApi!=='undefined'&&storageApi&&storageApi.tenantId)||'local'; return 'commandah:ultimo-login:'+t; }
function lembrarUltimoLogin(id){ try{ localStorage.setItem(chaveUltimoLogin(), id); }catch(e){} }
function ultimoLoginDoAparelho(){ let id=''; try{ id=localStorage.getItem(chaveUltimoLogin())||''; }catch(e){} return state.users.find(u=>u.id===id && u.active!==false) || null; }
function semAcento(t){ return String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase(); }
function loginEscolhaHtml(){
  const ativos = state.users.filter(u=>u.active!==false).sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));
  const ultimo = ultimoLoginDoAparelho();
  const continuar = ultimo ? `<button class="login-continuar" onclick="startPin(${jsArg(ultimo.id)})"><span>Continuar como</span><b>${h(ultimo.name)}</b><small>${h(roleLabel(ultimo.role))}</small></button>
    <div class="login-ou">Não é você? Escolha seu nome</div>` : '';
  return `${continuar}<div class="login-busca"><input id="loginBusca" type="search" autocomplete="off" placeholder="Digite seu nome" aria-label="Seu nome"${ultimo?'':' autofocus'}>
    <div class="login-lista" id="loginLista" role="listbox">${ativos.map(u=>`<button role="option" data-nome="${h(semAcento(u.name))}" onclick="startPin(${jsArg(u.id)})"><span class="un">${h(u.name)}</span><span class="ur">${h(roleLabel(u.role))}</span></button>`).join('')}
    <p class="login-nada" id="loginNada" hidden>Nenhum nome encontrado.</p></div></div>`;
}
function ligarBuscaDoLogin(){
  const campo=document.getElementById('loginBusca'); if(!campo) return;
  const filtrar=()=>{ const q=semAcento(campo.value).trim(); let n=0;
    document.querySelectorAll('#loginLista button').forEach(b=>{ const ok=!q||b.dataset.nome.includes(q); b.hidden=!ok; if(ok) n++; });
    document.getElementById('loginNada').hidden = n>0; };
  campo.oninput=filtrar;
  campo.onkeydown=e=>{ if(e.key==='Enter'){ const b=document.querySelector('#loginLista button:not([hidden])'); if(b){ e.preventDefault(); b.click(); } } };
  if(!ultimoLoginDoAparelho()) setTimeout(()=>campo.focus(),0);
}
function shadeColor(hex,amount){const clean=/^#[0-9a-f]{6}$/i.test(hex)?hex:'#3568b0',n=parseInt(clean.slice(1),16),r=Math.max(0,Math.min(255,(n>>16)+amount)),g=Math.max(0,Math.min(255,((n>>8)&255)+amount)),b=Math.max(0,Math.min(255,(n&255)+amount));return '#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join('');}
function applyBranding(){const s=state.settings||{},primary='#24123A',accent='#5B2A86'/* 05/12: cores fixas do Commandah; brandPrimary/brandAccent salvos são ignorados */,root=document.documentElement;root.style.setProperty('--navy',primary);root.style.setProperty('--navy2',shadeColor(primary,14));root.style.setProperty('--navy3',shadeColor(primary,28));root.style.setProperty('--amber',accent);root.style.setProperty('--amber-dark',shadeColor(accent,-22));root.style.setProperty('--gc-blue',primary);document.title=(s.clubName||'Commandah')+' — Sistema de Gestão';const logo=document.querySelector('.wb-logo');if(logo){logo.innerHTML=logoDoEstabelecimento()?`<img src="${logoDoEstabelecimento()}" alt="">`:ICN.brandmark(undefined,undefined,26);logo.style.background='transparent';}const sub=document.getElementById('wbTitle');if(sub)sub.textContent=s.clubName||'Sistema de gestão';
  // Pedido do dono (31/10): logado num estabelecimento, o topo do menu mostra o logo e o nome dele
  // no lugar da marca Commandah (que volta se o nome estiver vazio).
  const club=document.getElementById('wbClub'),wrap=document.getElementById('wbTitleWrap'),nome=String(s.clubName||'').trim();
  // Com logo, o nome não se repete (pedido do dono, 31/10): o logo já traz o nome; o bloco de texto some.
  const comLogo=!!logoDoEstabelecimento();
  if(club){club.textContent=nome;club.title=nome;}if(wrap){wrap.classList.toggle('has-club',!!nome);wrap.classList.toggle('so-logo',comLogo);}
  document.querySelector('.winbar')?.classList.toggle('has-club-logo',!!logoDoEstabelecimento());}
// Tela de descanso das TVs (monitor da cozinha em Modo TV e Painel de Senhas) quando não há pedido:
// logo e nome do estabelecimento; sem logo, a marca Commandah.
function telaDescansoHtml(msg,titulo){const s=state.settings||{},nome=String(s.clubName||'').trim();
  const logo=logoDoEstabelecimento()?`<img class="tela-descanso-logo" src="${h(logoDoEstabelecimento())}" alt="">`:`<span class="tela-descanso-logo">${ICN.brandmark(undefined,undefined,140)}</span>`;
  const texto=titulo||(nome&&!logoDoEstabelecimento()?nome:''); // título (ex.: "Cozinha fechada") vale mais que o nome
  return `<div class="tela-descanso">${logo}${texto?`<div class="tela-descanso-nome">${h(texto)}</div>`:''}${msg?`<p class="tela-descanso-msg">${h(msg)}</p>`:''}</div>`;}
// 08/11 (pedido do dono): nomes dos perfis na tela — Administrador, Caixa, Garçom e Cozinha.
function roleLabel(r){ return r==='admin'?'Administrador':r==='caixa'?'Caixa':r==='garcom'?'Garçom':'Cozinha'; }
function startPin(userId){
  pinTargetUser = state.users.find(u=>u.id===userId);
  if(!pinTargetUser||pinTargetUser.active===false){toast('Este colaborador está inativo.');renderLogin();return;}
  pinBuffer = '';
  const overlay = document.getElementById('loginOverlay');
  overlay.innerHTML = `
  <div class="login-box">
    <h1>${h(pinTargetUser.name)}</h1>
    <p class="sub">Digite seu PIN de ${pinLengthFor(pinTargetUser)} dígitos</p>
    <div class="pin-dots" id="pinDots">${'<span></span>'.repeat(pinLengthFor(pinTargetUser))}</div>
    <div class="pin-pad">
      ${[1,2,3,4,5,6,7,8,9].map(n=>`<button onclick="pinPress(${jsArg(n)})">${n}</button>`).join('')}
      <button onclick="renderLogin()">Voltar</button>
      <button onclick="pinPress('0')">0</button>
      <button onclick="pinBackspace()">⌫</button>
    </div>
  </div>`;
}
function pinPress(d){
  const len = pinLengthFor(pinTargetUser);
  if(pinBuffer.length>=len) return;
  pinBuffer += d;
  updatePinDots();
  if(pinBuffer.length===len){
    setTimeout(attemptPinLogin,150);
  }
}
/* Tentativa de PIN errado. Duas correções de uma vez:
   1. vai pro audit_log (append-only) em vez do blob;
   2. o campo passa a ser `text`, não `action` — renderLogs() e exportLogsCsv()
      filtram por l.text, então estas entradas simplesmente NÃO apareciam na tela
      de Logs. Justamente as de acesso negado. accessLogEntries() olha
      x.action||x.message, por isso o registro aqui carrega os dois nomes.
   Roda ANTES do login, com currentUser ainda null: quem tentou é pinTargetUser.
   OBS: na nuvem, nesse momento NÃO existe sessão (a tela de login vem depois do
   signOut), então o insert no audit_log é recusado e fica só o registro local da
   sessão. Isso é aceitável porque o registro que vale de PIN errado é o do
   servidor: a Edge Function staff-auth incrementa failed_attempts e grava
   locked_until em tenant_staff com service_role — inforjável pelo navegador. */
function logPinFail(){
  const nome = pinTargetUser ? pinTargetUser.name : '—';
  const texto = 'Tentativa de acesso com PIN incorreto';
  state.logs.unshift({ id:uid(), at:new Date().toISOString(), user:nome, text:texto, action:texto });
  if(state.logs.length>300) state.logs = state.logs.slice(0,300);
  if(isCloudMode() && supabaseClient){
    supabaseClient.from('audit_log')
      .insert({ action:texto, actor_name:nome, entity:'auth' })
      .then(()=>{}, ()=>{});
    return;
  }
  save('logs');
}
// Motivo da falha de contato em Erros do Sistema (client_errors). Nunca leva o PIN nem o colaborador.
function registrarFalhaDoLogin(error){
  try{
    if(!isCloudMode() || !supabaseClient) return;
    const c = error&&error.context, st = c&&c.status;
    const motivo = [error&&error.name, st?'HTTP '+st:(c&&(c.name||'')+': '+(c.message||'')), error&&error.message, 'endereço '+location.origin, navigator.onLine===false?'aparelho sem internet':''].filter(Boolean).join(' | ');
    supabaseClient.from('client_errors').insert({ message:('Login por PIN sem contato com o servidor: '+motivo).slice(0,2000), source:'login por PIN', ...clientErrorContext() }).then(()=>{}, ()=>{});
  }catch(e){}
}
// Cadastro mais novo de quem acabou de entrar (lista do servidor). Sem rede ou sem o colaborador na lista: fica o de antes.
// A lista inteira entra no estado, para as outras telas também verem a mudança.
async function cadastroAtualDoLogin(u){
  try{
    const r = await storageApi.get(STORE.users);
    const lista = r ? JSON.parse(r.value) : null;
    const novo = Array.isArray(lista) ? lista.find(x=>x && x.id===u.id) : null;
    if(!novo) return u;
    if(typeof u.operaCaixa==='boolean') novo.operaCaixa = u.operaCaixa; // a marcação do servidor (acima) manda
    if(u.migratedAuth) delete novo.pin;
    state.users = lista;
    return novo;
  }catch(e){ return u; }
}
// 17/12 (dono: "a vinculação da máquina ao usuário seja na hora"): ao abrir a tela de cobrar (app do garçom e
// caixa), relê o cadastro de quem está logado. Maquininha ligada (ou trocada) em outro aparelho vale na mesma hora,
// sem sair e entrar. Devolve true quando a maquininha mudou. Lê no máximo a cada 5 s; sem rede, segue como está.
let _usuarioAtualLidoEm = 0;
async function atualizarUsuarioAtual(){
  if(!currentUser || !isCloudMode() || Date.now()-_usuarioAtualLidoEm < 5000) return false;
  _usuarioAtualLidoEm = Date.now();
  const antes = currentUser, maqAntes = antes.maquininhaId || null;
  const novo = await cadastroAtualDoLogin(antes);
  if(!novo || novo===antes || currentUser!==antes) return false; // trocou de pessoa no meio: não mexe
  currentUser = novo;
  return (novo.maquininhaId || null) !== maqAntes;
}
async function cadastroTrocadoNoLogin(){
  let lista = null;
  try{ const r = await storageApi.get(STORE.users); lista = r ? JSON.parse(r.value) : null; }catch(e){ lista = null; }
  pinBuffer = '';
  if(Array.isArray(lista) && lista.length){ state.users = lista; pinTargetUser = null; renderLogin(); toast('Este cadastro mudou. Escolha seu nome de novo.'); }
  else { updatePinDots(); toast('Este cadastro não vale mais. Feche o Commandah, abra de novo e escolha seu nome.','erro'); }
}
async function attemptPinLogin(){
  const pin = pinBuffer;
  pinTrocaObrigatoria = null;
  // Colaborador já migrado pro acesso seguro: o PIN é validado pela Edge Function
  // (staff-auth), que também controla tentativas erradas com bloqueio de verdade.
  if(supabaseClient && pinTargetUser.migratedAuth){
    try{
      const { data, error } = await supabaseClient.functions.invoke('staff-auth', { body:{ action:'login', staff_id:pinTargetUser.id, pin } });
      if(error || !data || data.error){
        // supabase-js não traz o corpo do erro em "data" quando o status HTTP não é 2xx
        // (401 PIN errado, 423 bloqueado) — o texto real vem em error.context (a Response).
        let msg = data&&data.error;
        if(!msg && error&&error.context&&typeof error.context.json==='function'){
          try{ const body = await error.context.json(); msg = body&&body.error; }catch(e){}
        }
        // 02/12: colaborador apagado e criado de novo: o aparelho com a lista antiga tentava o cadastro que não vale mais,
        // por mais que o PIN fosse trocado. Relê a lista e volta para a escolha do nome. Só com o texto do servidor:
        // endereço bloqueado também responde 403, sem texto.
        if(/^Colaborador (inativo|não encontrado)$/.test(msg||'')){ await cadastroTrocadoNoLogin(); return; }
        // Sem texto do servidor o PIN nem foi conferido: antes aparecia "PIN incorreto" e ninguém achava a causa.
        // Venda sem internet (PR 2, D2): sem rede, confere pelo PIN guardado neste computador.
        if(!msg && isCloudMode() && falhaDeRede(error) && await entrarSemInternet(pin)) return;
        if(!msg){ registrarFalhaDoLogin(error); pinBuffer=''; updatePinDots(); toast('Sem contato com o login do servidor. O PIN não foi conferido. Confira a internet e tente de novo.','erro'); return; }
        logPinFail(); toast(msg||'PIN incorreto.'); pinBuffer=''; updatePinDots();
        return;
      }
      await supabaseClient.auth.setSession(data.session);
      aparelhoSemSessao = false; // 18/12/2026: aberto no PIN sem sessão: agora relê tudo com a sessão do colaborador
      // Venda sem internet (PR 2): o sistema tinha aberto sem internet: relê tudo do servidor (fila por cima).
      const veioSemInternet = semInternet.aberto; semInternet.aberto = false; semInternet.provisorio = null;
      // Auditoria 11/11: PIN óbvio (1234, 0000, sequência) → troca obrigatória logo ao entrar.
      // O PIN digitado fica só nesta variável até a troca (change_own_pin confere o atual).
      pinTrocaObrigatoria = data.trocar_pin ? pin : null;
      // Auditoria 03/11 (M1): a sessão agora é do colaborador, nunca do dono. Antes o "é o dono" da
      // entrada por e-mail continuava ligado e um caixa passava nas travas "só administrador" da tela.
      sessionIsOwner = false;
      // A1: dados lidos com outra visão (ex.: aparelho aberto como caixa, entra o admin) são relidos.
      if(veioSemInternet || await visaoDaSessao()!==dadosCarregadosComo || !dadosCarregadosComo){
        const avisoCarregando = toast('Carregando os dados de '+pinTargetUser.name+'…');
        const falhou = await carregarDados();
        if(avisoCarregando) avisoCarregando.remove(); // UX lote 1: não sobra por cima da tela já aberta
        if(falhou.length){ toast('Não foi possível carregar os dados agora. Confira a internet e tente de novo.'); pinBuffer=''; updatePinDots(); return; }
      }
      // Caixa por operador (13/11): quem manda na marcação é o servidor (o cadastro do blob pode estar atrasado).
      if(typeof data.opera_caixa==='boolean'){
        pinTargetUser.operaCaixa = data.opera_caixa;
        const naLista = state.users.find(u=>u.id===pinTargetUser.id); if(naLista) naLista.operaCaixa = data.opera_caixa;
      }
      // 17/12 (dono, Roberta): o aparelho guardava a lista de colaboradores de quando abriu. Mudança feita depois no
      // cadastro (ex.: maquininha ligada ao garçom) só valia fechando e abrindo o Commandah; sair e entrar com o PIN
      // seguia com a cópia velha e a cobrança não ia para a maquininha. Agora o login relê o cadastro de quem entra.
      pinTargetUser = await cadastroAtualDoLogin(pinTargetUser);
      semInternetLembrarPin(pinTargetUser, pin); // PR 2 (D2): pode entrar sem internet neste computador por 3 dias
      currentUser = pinTargetUser; afterLogin();
    }catch(e){
      if(isCloudMode() && falhaDeRede(e) && !currentUser && await entrarSemInternet(pin)) return; // PR 2
      toast('Não foi possível verificar o PIN agora. Tente de novo.'); pinBuffer=''; updatePinDots();
    }
    return;
  }
  // Ainda não migrado (ou modo local sem Supabase): confere o PIN como sempre foi.
  // Na NUVEM isso agora é um beco sem saída: como o logout derruba a sessão do
  // Supabase, um usuário não migrado entraria sem sessão nenhuma (papel `anon`),
  // com toda leitura e escrita recusada pela RLS — o app abriria quebrado, com
  // banner de falha ao salvar a cada ação. Melhor barrar na porta e dizer o que
  // fazer do que deixar entrar e falhar no meio da venda.
  if(isCloudMode() && !pinTargetUser.migratedAuth){
    toast('Este colaborador ainda não tem acesso seguro. Peça a um administrador para reabrir o cadastro dele em Colaboradores e salvar, que a conta é criada.');
    pinBuffer=''; updatePinDots();
    return;
  }
  if(pinBuffer===pinTargetUser.pin){ currentUser = pinTargetUser; afterLogin(); }
  else { logPinFail(); toast('PIN incorreto.'); pinBuffer=''; updatePinDots(); }
}
function pinBackspace(){ pinBuffer = pinBuffer.slice(0,-1); updatePinDots(); }
// PIN pelo teclado (pedido do dono, 06/11/2026): números da linha de cima e do teclado numérico
// (com ou sem Num Lock: e.code 'Numpad0'..'Numpad9'), Backspace apaga, Esc volta à lista.
// Só vale com a tela do PIN à vista e o foco fora de campo de texto.
document.addEventListener('keydown', e=>{
  const dots = document.getElementById('pinDots');
  if(!dots || !dots.offsetParent || !pinTargetUser) return;
  if(e.ctrlKey || e.altKey || e.metaKey) return;
  const t = e.target;
  if(t && (t.tagName==='INPUT' || t.tagName==='TEXTAREA' || t.tagName==='SELECT' || t.isContentEditable)) return;
  const num = /^Numpad([0-9])$/.exec(e.code||'');
  const d = num ? num[1] : /^[0-9]$/.test(e.key) ? e.key : null;
  if(d!==null){ e.preventDefault(); pinPress(d); return; }
  if(e.key==='Backspace' || e.key==='Delete'){ e.preventDefault(); pinBackspace(); return; }
  if(e.key==='Escape'){ e.preventDefault(); renderLogin(); }
});
function updatePinDots(){
  const dots = document.querySelectorAll('#pinDots span');
  dots.forEach((d,i)=> d.classList.toggle('filled', i<pinBuffer.length));
}
/* Sessão única (30/11 noite, pedido do dono): quando a mesma conta entra em outro aparelho, a staff-auth encerra as
   outras sessões. Este aparelho confere a cada 30 s (e ao voltar para a aba) se a sessão ainda existe no servidor; se
   não existe (session_not_found), volta para a tela do PIN com o aviso. Só sessão de colaborador (PIN), não a do dono;
   Cozinha fica de fora (mesma conta em várias telas). Falha de rede nunca derruba. */
const SESSAO_UNICA_MS = 30000;
let sessaoUnicaTimer = null, sessaoUnicaEmVoo = false;
function pararSessaoUnica(){ if(sessaoUnicaTimer){ clearInterval(sessaoUnicaTimer); sessaoUnicaTimer = null; } }
async function conferirSessaoUnica(){
  if(sessaoUnicaEmVoo || !currentUser || semInternet.provisorio || sessionIsOwner || !supabaseClient || currentUser.role==='cozinha') return;
  sessaoUnicaEmVoo = true;
  try{
    const { error } = await supabaseClient.auth.getUser();
    const caiu = error && (error.code==='session_not_found' || error.code==='refresh_token_not_found' || /session.*(not found|does not exist)/i.test(String(error.message||'')));
    if(caiu) await derrubadoPorOutroAparelho();
  }catch(e){ /* sem internet: confere de novo depois */ }
  finally{ sessaoUnicaEmVoo = false; }
}
async function derrubadoPorOutroAparelho(){
  pararSessaoUnica();
  const quem = currentUser && currentUser.name;
  if(typeof sinalGeracao!=='undefined'){ sinalGeracao++; if(sinalTimer){ clearTimeout(sinalTimer); sinalTimer = null; } }
  currentUser = null;
  try{ await supabaseClient.auth.signOut({ scope:'local' }); }catch(e){}
  sessionIsOwner = false;
  try{ closeModal(); }catch(e){}
  renderLogin();
  toast((quem ? quem+': a' : 'A')+' sua conta entrou em outro aparelho. Entre de novo com o seu PIN.', 'error');
}
function iniciarSessaoUnica(){
  pararSessaoUnica();
  if(!isCloudMode() || sessionIsOwner) return;
  sessaoUnicaTimer = setInterval(conferirSessaoUnica, SESSAO_UNICA_MS);
}
if(typeof document.addEventListener==='function') document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) conferirSessaoUnica(); });
/* t-monitor-fixo (08/12, pedido do dono): "um usuário da cozinha só para abrir o monitor, fora das atualizações que pedem
   o PIN". Colaborador do perfil Cozinha com "Só Monitor de Pedidos" ligado: depois do primeiro PIN no aparelho, a cada
   recarga (versão nova derruba todos, regra de 04/12) entra sozinho no Monitor. Não cria acesso novo: usa a sessão que já
   está salva no aparelho e só entra se ela for DESTE colaborador (e-mail da conta = staff-<id>@<estabelecimento>), ele
   continuar ativo e com a opção. Sair, trocar de colaborador ou tirar a opção fazem voltar a pedir o PIN. */
const MONITOR_FIXO_KEY = 'commandah:monitorFixo';
function monitorFixoEsquecer(){ try{ localStorage.removeItem(MONITOR_FIXO_KEY); }catch(e){} }
function monitorFixoAoEntrar(){
  try{
    if(currentUser && currentUser.role==='cozinha' && currentUser.soMonitor===true && !sessionIsOwner) localStorage.setItem(MONITOR_FIXO_KEY, currentUser.id);
    else monitorFixoEsquecer();
  }catch(e){}
}
async function entrarMonitorFixo(){
  let id = ''; try{ id = localStorage.getItem(MONITOR_FIXO_KEY)||''; }catch(e){}
  if(!id || currentUser || sessionIsOwner || !isCloudMode() || !supabaseClient) return false;
  const u = (state.users||[]).find(x=>x && x.id===id);
  if(!u || u.active===false || u.role!=='cozinha' || u.soMonitor!==true){ monitorFixoEsquecer(); return false; }
  try{
    const { data:{ session } } = await supabaseClient.auth.getSession();
    const email = String(session && session.user && session.user.email || '').toLowerCase();
    if(email !== ('staff-'+id+'@'+getTenantId()+'.commandah.internal').toLowerCase()) return false;
  }catch(e){ return false; }
  currentUser = u; afterLogin();
  return true;
}
function afterLogin(){
  if(typeof recebimentosSondaPara!=='undefined') recebimentosSondaPara = null; // t-rec (03/12): cada login relê se há recebimento (menu Cobranças)
  if(typeof cobFiado!=='undefined') cobFiado.sondaPara = null; // t-rec2 (03/12): e se há Pix ativo para o link do fiado
  iniciarSessaoUnica();
  if(currentUser) lembrarUltimoLogin(currentUser.id); // 08/11: o aparelho lembra quem entrou por último
  document.getElementById('loginOverlay').classList.add('hide');
  detectLocalPrintAgent();
  monitorFixoAoEntrar(); // t-monitor-fixo: marca ou desmarca este aparelho como TV do Monitor
  const telaFixa = telaFixaDe(currentUser);
  if(telaFixa){
    // t-monitor-fixo (08/12): direto na tela da TV, sem Novidades nem outros avisos.
    // 09/12 (dono): a tela pode ser o Monitor de Cozinha (preparos, padrão) ou o Monitor de Pedidos.
    if(telaFixa==='cozinha'){ try{ localStorage.setItem('cantina2:tvmode','1'); }catch(e){} }
    document.getElementById('app').classList.add('show');
    document.getElementById('sbUserName').textContent = currentUser.name;
    document.getElementById('sbUserRole').textContent = roleLabel(currentUser.role);
    buildNav(); renderAll();
    logAction('Login realizado (' + (telaFixa==='cozinha' ? 'Monitor de Cozinha' : 'Monitor de Pedidos') + ')');
    switchView(telaFixa);
    if(pinTrocaObrigatoria) setTimeout(openForcedPinModal,0); // revisão #591: PIN óbvio troca antes, como no garçom
    return;
  }
  if(currentUser.role==='cozinha'){
    // Cozinha sempre entra em Modo TV (letra grande) — ambiente real não permite ficar
    // lendo texto pequeno de longe; quem quiser sair, o botão manual continua ali.
    // Só guarda a preferência: quem liga a tela é aplicarModoTv (cozinha.js), e só no monitor.
    try{ localStorage.setItem('cantina2:tvmode','1'); }catch(e){}
  }
  // 08/11 (pedido do dono): perfil Garçom entra no app do garçom; origem 'app' segue valendo para quem
  // ainda está como Caixa (compatibilidade até a troca dos perfis).
  // Caixa por operador (13/11): garçom marcado "Pode operar caixa" num aparelho que é um caixa entra no desktop, na tela de caixa.
  const garcomNoCaixa = currentUser.role==='garcom' && currentUser.operaCaixa===true && modoCaixaPorOperador() && !!caixaDoAparelho();
  if(!garcomNoCaixa && (currentUser.role==='garcom' || (currentUser.origem==='app' && currentUser.role!=='admin'))){
    document.getElementById('garcomApp').classList.add('show');
    gcApplyDeviceTheme();
    gcRenderHome();
    // UX lote 1 (06/11): sem o aviso "Bem-vindo(a)" — o nome já aparece no topo ("Olá, …").
    logAction('Login realizado (modo garçom)');
    if(pinTrocaObrigatoria) setTimeout(openForcedPinModal,0); // 11/11: PIN óbvio troca antes de operar
    // 01/12 (dono): as Novidades não aparecem no app do garçom (continuam em Ajuda › Novidades no sistema).
    return;
  }
  document.getElementById('app').classList.add('show');
  document.getElementById('sbUserName').textContent = currentUser.name;
  document.getElementById('sbUserRole').textContent = roleLabel(currentUser.role);
  buildNav();
  renderAll();
  // UX lote 1 (06/11): sem o aviso "Bem-vindo(a)" — o nome já aparece na barra de baixo (Usuário).
  logAction('Login realizado');
  // Auditoria 11/11, item 1: conta nova responde "Como você atende?" antes de qualquer outra tela.
  if(abrirPrimeiroAcessoSeNecessario()) return;
  if(garcomNoCaixa) switchView('caixa');
  else if(currentUser.role==='admin' && telaInicialDoAdmin(state.settings)==='balcao') switchView('balcao');
  avisosAoEntrar();
}
// PIN óbvio troca antes de operar; senão, aviso de novidades (08/11, sistema/novidades.js).
// Auditoria 11/11, item 1: também chamado ao terminar a tela "Como você atende?", que antes pulava a troca.
function avisosAoEntrar(){
  setTimeout(()=>{ if(typeof notasCompraAvisoAtualizar==='function') notasCompraAvisoAtualizar(true); }, 2500); // t-notas (27/11): selo e faixa das notas de compra
  setTimeout(()=>{ if(typeof cardapioAvisoAtualizar==='function') cardapioAvisoAtualizar(); }, 1500); // t-cardapio-aviso (27/11): assina o aviso de pedido já no login (sem esperar a volta de 30 s)
  if(typeof assinaturaFaixa==='function') assinaturaFaixa(); // 06/12: mensalidade vencida/suspensa (sistema/assinatura.js)
  avisoLgpdAoEntrar(); // item 6 (auditoria 11/11): anonimização automática dos próximos 7 dias
  novidadesSinoAtualizar(); // 10/12: sino das novidades e nome de quem está usando
  if(pinTrocaObrigatoria || (currentUser.username==='admin' && currentUser.pin==='1234')) setTimeout(openForcedPinModal,0);
}
/* Logout de verdade: derruba TAMBÉM a sessão do Supabase.
   Antes só zerava currentUser — a sessão do operador que saiu continuava viva no
   navegador, e o próximo operador herdava os privilégios dela até (e SE) um login
   de usuário migrado trocasse a sessão. Com RLS por papel isso seria uma escalada
   de privilégio silenciosa: sair como admin e entrar como cozinha mantinha o
   acesso de admin no banco. */
document.getElementById('btnLogout').onclick = async ()=>{
  if(currentUser){ logAction('Logout realizado'); }
  monitorFixoEsquecer(); // t-monitor-fixo: quem toca em Sair volta a pedir o PIN neste aparelho
  pararSessaoUnica();
  currentUser=null;
  semInternetSair(); // PR 2: entrada sem internet acaba aqui (a fila espera o próximo login com internet)
  try{ if(supabaseClient) await supabaseClient.auth.signOut(); }catch(e){}
  sessionIsOwner = false;
  renderLogin();
};
document.getElementById('darkToggle').onchange = (e)=>{ const tema=e.target.checked?'dark':'light'; document.documentElement.setAttribute('data-theme', tema); try{ localStorage.setItem('cantina2:theme', tema); }catch(err){} };
try{ if(localStorage.getItem('cantina2:theme')==='dark'){ document.documentElement.setAttribute('data-theme','dark'); document.getElementById('darkToggle').checked=true; } }catch(e){}
// Tema trocado: atualiza o logo do menu, da tela de login e das TVs sem redesenhar as telas.
new MutationObserver(()=>{ if(typeof state==='undefined'||!state.settings) return; applyBranding(); const src=logoDoEstabelecimento();
  document.querySelectorAll('img.logo-estabelecimento,img.tela-descanso-logo').forEach(img=>{ if(src) img.src=src; }); }).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
