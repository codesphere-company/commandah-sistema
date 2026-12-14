/* ============ ABRIR E ENTRAR SEM INTERNET (venda sem internet, PR 2, 08/12/2026) ============
   Spec: docs/superpowers/specs/2026-12-08-venda-sem-internet-design.md (decisão D2 do dono).
   - Abrir: o computador que abriu o Commandah com internet nos últimos 3 dias abre sem ela, com a cópia local
     (CopiaLocal: cadastros e sócios; VendasCache: vendas; FilaEnvio: o que não subiu), em vez da tela de erro.
   - PIN: quem entrou com internet NESTE computador nos últimos 3 dias entra sem ela. O aparelho guarda só
     PBKDF2(PIN, sal, 100 mil voltas) com validade de 3 dias, nunca o PIN; 5 erros = bloqueio de 15 min no aparelho.
     Quem nunca entrou aqui recebe "precisa de internet".
   - Entrar sem internet NÃO cria sessão no servidor. O PIN fica só na memória (provisório) e, quando a internet
     volta, o login é refeito na staff-auth ANTES de a fila subir: nada sobe com a sessão de outro operador que
     ficou neste navegador. PIN recusado na volta (trocado ou colaborador inativo) = volta para a tela do PIN e a
     fila espera. */
const SEM_INTERNET_VALIDADE_MS = 3*24*3600*1000;
const SEM_INTERNET_APARELHO = 'commandah:sem-internet:aparelho';
const semInternet = { aberto:false, provisorio:null, reautenticando:false, caiu:false }; // caiu (passo 5): última gravação ou poll falhou por rede
function semInternetPinKey(tenant){ return 'commandah:sem-internet:pins:' + tenant; }
function semInternetTravaKey(tenant){ return 'commandah:sem-internet:trava:' + tenant; }
function semInternetLerJson(k){ try{ const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v==='object' ? v : null; }catch(e){ return null; } }
function semInternetGravarJson(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
function semInternetTenant(){ return storageApi && storageApi.tenantId ? String(storageApi.tenantId) : null; }

// ---- Aparelho: qual estabelecimento abriu aqui com internet, e com qual visão de dados ----
function semInternetLembrarAparelho(tenantId, visaoCopia){
  if(!tenantId) return;
  const atual = semInternetLerJson(SEM_INTERNET_APARELHO) || {};
  semInternetGravarJson(SEM_INTERNET_APARELHO, { tenantId:String(tenantId), visaoCopia: visaoCopia || (atual.tenantId===String(tenantId) ? atual.visaoCopia : null) || null, em:Date.now() });
}
function semInternetAparelho(){
  const a = semInternetLerJson(SEM_INTERNET_APARELHO);
  if(!a || !a.tenantId || !a.visaoCopia) return null;
  const idade = Date.now() - (a.em||0);
  return idade >= 0 && idade < SEM_INTERNET_VALIDADE_MS ? a : null;
}

// ---- PIN local ----
function semInternetB64(bytes){ let s = ''; bytes.forEach(b=>{ s += String.fromCharCode(b); }); return btoa(s); }
function semInternetDeB64(t){ return Uint8Array.from(atob(t), c=>c.charCodeAt(0)); }
function semInternetCriptoOk(){ return typeof crypto!=='undefined' && crypto.subtle && typeof crypto.getRandomValues==='function'; }
async function semInternetDerivar(pin, salB64){
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name:'PBKDF2', hash:'SHA-256', salt:semInternetDeB64(salB64), iterations:100000 }, chave, 256);
  return semInternetB64(new Uint8Array(bits));
}
function semInternetPins(tenant){ return semInternetLerJson(semInternetPinKey(tenant || semInternetTenant())) || {}; }
// Login com internet deu certo: guarda o PIN (derivado) deste colaborador neste computador por 3 dias.
async function semInternetLembrarPin(user, pin){
  const tenant = semInternetTenant();
  if(!tenant || !user || !user.id || !pin || !semInternetCriptoOk() || !isCloudMode()) return;
  // Revisão final (08/12, decisão do dono): administrador NÃO fica com PIN no computador. O PIN é curto e o embaralhado
  // guardado aqui pode ser quebrado por quem mexe no PC; com o PIN do administrador a pessoa entraria em qualquer lugar.
  if(user.role==='admin'){ semInternetEsquecerPin(tenant, user.id); return; }
  try{
    const sal = semInternetB64(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await semInternetDerivar(pin, sal);
    const pins = semInternetPins(tenant);
    pins[user.id] = { id:user.id, name:user.name, username:user.username, role:user.role, origem:user.origem, pinLength:String(pin).length,
      operaCaixa:user.operaCaixa===true, migratedAuth:true, active:true, visaoCopia: visaoDaCopiaAtual, sal, hash, validoAte: Date.now() + SEM_INTERNET_VALIDADE_MS };
    semInternetGravarJson(semInternetPinKey(tenant), pins);
    const trava = semInternetLerJson(semInternetTravaKey(tenant)) || {}; delete trava[user.id]; semInternetGravarJson(semInternetTravaKey(tenant), trava);
  }catch(e){ /* sem WebCrypto: sem PIN local, como antes */ }
}
function semInternetEsquecerPin(tenant, userId){
  const pins = semInternetPins(tenant);
  if(pins[userId]){ delete pins[userId]; semInternetGravarJson(semInternetPinKey(tenant), pins); }
}
// Lista de colaboradores com internet (sempre a do servidor): tira do aparelho quem saiu ou ficou inativo.
function semInternetPodar(users){
  const tenant = semInternetTenant(); if(!tenant || !Array.isArray(users)) return;
  const pins = semInternetPins(tenant), ativos = new Map(users.filter(u=>u && u.active!==false).map(u=>[u.id, u]));
  let mudou = false;
  Object.keys(pins).forEach(id=>{
    const u = ativos.get(id), r = pins[id];
    if(!u || u.role==='admin' || !(r.validoAte > Date.now())){ delete pins[id]; mudou = true; return; } // virou administrador: sai do aparelho
    if(r.name!==u.name || r.role!==u.role || r.origem!==u.origem){ r.name = u.name; r.role = u.role; r.origem = u.origem; mudou = true; }
  });
  if(mudou) semInternetGravarJson(semInternetPinKey(tenant), pins);
}
// Colaboradores que podem entrar sem internet (para a tela de login aberta sem internet). Sem sal/hash.
function semInternetUsuarios(tenant){
  const agora = Date.now();
  return Object.values(semInternetPins(tenant)).filter(r=>r && r.validoAte > agora)
    .map(r=>({ id:r.id, name:r.name, username:r.username, role:r.role, origem:r.origem, pinLength:r.pinLength, operaCaixa:r.operaCaixa, migratedAuth:true, active:true }));
}
// 'ok' | 'errado' | 'bloqueado' | 'sem-registro'
async function semInternetConferirPin(userId, pin){
  const tenant = semInternetTenant(); if(!tenant || !semInternetCriptoOk()) return { r:'sem-registro' };
  const r = semInternetPins(tenant)[userId];
  if(!r || !(r.validoAte > Date.now()) || !r.sal || !r.hash) return { r:'sem-registro' };
  const travas = semInternetLerJson(semInternetTravaKey(tenant)) || {}, t = travas[userId] || { erros:0, ate:0 };
  if(t.ate > Date.now()) return { r:'bloqueado', ate:t.ate };
  let hash = null; try{ hash = await semInternetDerivar(pin, r.sal); }catch(e){ return { r:'sem-registro' }; }
  if(hash===r.hash){ delete travas[userId]; semInternetGravarJson(semInternetTravaKey(tenant), travas); return { r:'ok', registro:r }; }
  t.erros = (t.erros||0) + 1;
  if(t.erros >= 5){ t.ate = Date.now() + 15*60000; t.erros = 0; }
  travas[userId] = t; semInternetGravarJson(semInternetTravaKey(tenant), travas);
  return t.ate > Date.now() ? { r:'bloqueado', ate:t.ate } : { r:'errado' };
}

// ---- Abrir sem internet ----
// boot.js: sessão sem resposta do servidor (ou vencida sem rede). Devolve true se abriu com a cópia local.
function abrirSemInternet(){
  const a = semInternetAparelho();
  if(!a || !supabaseClient || !semInternetUsuarios(a.tenantId).length) return false;
  sessionIsOwner = false;
  setTenantId(a.tenantId);
  storageApi = buildSupabaseStorageApi(supabaseClient, a.tenantId);
  semInternet.aberto = true;
  startApp();
  return true;
}
// carregarDados() quando o sistema abriu sem internet: tudo da cópia local do aparelho. Devolve as falhas.
async function carregarDadosSemInternet(visaoCopia){
  const tenant = semInternetTenant();
  const scalarDefaults = { cashSession:null, settings:{clubName:'', pixKey:'', receiptFooter:'Obrigado pela preferência!'}, orderCounter:0 };
  CopiaLocal.definirDono(tenant, visaoCopia);
  const app = await CopiaLocal.ler('app_data');
  if(!app || !app.chaves){ falhasDeLeitura = ['app_data']; return falhasDeLeitura; }
  Object.keys(STORE).filter(k=>!['members','orders','sales','stockMovements','users'].includes(k)).forEach(k=>{
    const r = app.chaves[STORE[k]];
    try{ state[k] = r ? JSON.parse(r.value) : (k in scalarDefaults ? scalarDefaults[k] : []); }
    catch(e){ state[k] = k in scalarDefaults ? scalarDefaults[k] : []; }
  });
  state.users = semInternetUsuarios(tenant); // cantina2:users nunca fica na cópia: só quem pode entrar sem internet
  if(modoCaixaPorOperador()){
    const t = await CopiaLocal.ler('cash_turnos');
    if(t && t.lidos) aplicarTurnosNoEstado(t.lidos); else { state.cashTurnosFalhou = true; state.cashTurnos = null; state.cashSession = null; }
  }
  stripIntegrationTokens(state.settings);
  setCashMovementsBase(state.cashMovements);
  state.stockMovements = []; definirBaseDosMovimentos([]);
  setInsumosBase(state.insumos);
  setContasBase(state.contas); // t-esc-editar (14/12/2026): base das contas = a cópia local (pushContas)
  setProdutosAtivoBase(state.products);
  const socios = await CopiaLocal.ler('socios');
  state.members = socios && Array.isArray(socios.membros) ? montarSocios(socios.membros, [], socios.lancamentos||[]) : [];
  const vendas = await VendasCache.ler(tenant);
  state.sales = vendas ? VendasCache.vendas() : [];
  if(vendas) salesCursor = vendas.cursor;
  setSalesBase(state.sales);
  state.orders = [];
  state.plano = null; state.planoInfo = null;
  await FilaEnvio.aplicarNoEstado();
  applyBranding();
  visaoDaCopiaAtual = visaoCopia;
  dadosCarregadosComo = String(visaoCopia||'').startsWith('garcom') ? 'garcom' : visaoCopia;
  falhasDeLeitura = [];
  return falhasDeLeitura;
}

// ---- Entrar sem internet (PIN) ----
// attemptPinLogin: a staff-auth não respondeu (rede). Devolve true se tratou (entrou ou avisou).
async function entrarSemInternet(pin){
  const user = pinTargetUser;
  const c = await semInternetConferirPin(user.id, pin);
  pinBuffer = '';
  if(c.r==='sem-registro'){ updatePinDots(); toast('Sem internet: só entra quem já entrou neste computador nos últimos 3 dias. Confira a internet.', 'erro'); return true; }
  if(c.r==='bloqueado'){ updatePinDots(); toast('PIN errado muitas vezes. Tente de novo às ' + new Date(c.ate).toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' }) + ' ou quando a internet voltar.', 'erro'); return true; }
  if(c.r==='errado'){ logPinFail(); updatePinDots(); toast('PIN incorreto.'); return true; }
  // Dados lidos com outra visão (outro papel) vêm da cópia do papel de quem entrou; sem ela, precisa de internet.
  const visao = c.registro.visaoCopia;
  if(visao && visao!==visaoDaCopiaAtual){
    const falhou = await carregarDadosSemInternet(visao);
    if(falhou.length){ updatePinDots(); toast('Sem internet e sem cópia dos dados de ' + user.name + ' neste computador. Confira a internet.', 'erro'); return true; }
  }
  sessionIsOwner = false;
  semInternet.provisorio = { userId:user.id, pin };
  currentUser = state.users.find(u=>u.id===user.id) || user;
  afterLogin();
  toast('Entrou sem internet. As vendas ficam guardadas neste computador e sobem sozinhas quando a internet voltar.');
  return true;
}
// Internet de volta com entrada provisória: refaz o login na staff-auth antes de a fila subir.
// true = pode enviar (sessão do operador certo); false = ainda não.
async function semInternetReautenticar(){
  const p = semInternet.provisorio;
  if(!p) return true;
  if(semInternet.reautenticando || !supabaseClient) return false;
  semInternet.reautenticando = true;
  try{
    const { data, error } = await supabaseClient.functions.invoke('staff-auth', { body:{ action:'login', staff_id:p.userId, pin:p.pin } });
    if(error || !data || data.error){
      let msg = data && data.error;
      if(!msg && error && error.context && typeof error.context.json==='function'){ try{ const b = await error.context.json(); msg = b && b.error; }catch(e){} }
      if(!msg) return false; // sem resposta do servidor: tenta de novo depois
      // PIN trocado, colaborador inativo ou bloqueado: volta para a tela do PIN; a fila espera o próximo login.
      const quem = currentUser && currentUser.name;
      semInternet.provisorio = null; currentUser = null; pararSessaoUnica();
      try{ closeModal(); }catch(e){}
      renderLogin();
      toast((quem ? quem + ': a' : 'A') + ' internet voltou e o servidor não aceitou o PIN (' + msg + '). Entre de novo; as vendas guardadas continuam neste computador.', 'erro');
      return false;
    }
    await supabaseClient.auth.setSession(data.session);
    sessionIsOwner = false;
    semInternet.provisorio = null;
    if(currentUser && typeof data.opera_caixa==='boolean') currentUser.operaCaixa = data.opera_caixa;
    // Abriu sem internet (ou com a visão de outro papel): relê tudo do servidor com a fila por cima.
    if(semInternet.aberto || await visaoDaSessao()!==dadosCarregadosComo){
      semInternet.aberto = false;
      const falhou = await carregarDados();
      if(!falhou.length && currentUser){ const u = state.users.find(x=>x.id===currentUser.id); if(u){ u.operaCaixa = currentUser.operaCaixa; currentUser = u; } }
      if(!document.querySelector('#modalRoot .modal') && document.getElementById('app').classList.contains('show')) renderAll();
    }
    semInternetLembrarPin(currentUser, p.pin);
    iniciarSessaoUnica();
    return true;
  }catch(e){ return false; }
  finally{ semInternet.reautenticando = false; }
}
function semInternetSair(){ semInternet.provisorio = null; }

// Sem internet agora: navegador offline, sistema aberto sem internet ou operador com entrada provisória.
function semInternetAgora(){ return (typeof navigator!=='undefined' && navigator.onLine===false) || semInternet.aberto || !!semInternet.provisorio; }

// ---- Passo 4: o que espera a internet voltar (fichas de outros computadores e NFC-e) ----
// Chamada quando a fila do disco zerou com internet (FilaEnvio.enviar) e a cada poll certo sem fila: as vendas já
// estão no servidor, então a nota pode ser emitida (a função nfce lê a venda do banco).
function semInternetDepoisDoEnvio(){ reenviarFichasSemInternet(); emitirNotasPendentes(); }
// Ficha que não saiu porque a fila de impressão da nuvem estava fora (sem internet) e o agente deste computador não
// imprimiu (impressora de outro computador): volta para a fila da nuvem sozinha.
async function reenviarFichasSemInternet(){
  if(semInternetAgora() || !currentUser || typeof failedPrintTickets==='undefined') return;
  const lista = failedPrintTickets.filter(t=>t.esperaInternet);
  if(!lista.length) return;
  failedPrintTickets = failedPrintTickets.filter(t=>!t.esperaInternet);
  renderPrintFailBanner();
  for(const t of lista) await printSingleTicket(t.who, t.cota, t.local, t.estacao, t.printer, t.items, t.orderNumber);
}
// NFC-e (decisão D3): sem internet a venda fecha e a nota fica pendente NESTE computador; quando a internet volta e as
// vendas sobem, é emitida em ordem e o cupom sai (se a impressão automática estiver ligada). Erro (dados, SEFAZ)
// não some: fica marcado para conferência (tela "Vendas guardadas", passo 5) e não é tentado de novo sozinho.
function nfcePendKey(){ return 'commandah:sem-internet:nfce:' + semInternetTenant(); }
function nfcePendentes(){ const l = semInternetLerJson(nfcePendKey()); return Array.isArray(l) ? l : []; }
function guardarNfcePendente(saleId){
  const l = nfcePendentes();
  if(!l.some(x=>x.saleId===saleId)){ l.push({ saleId, em:new Date().toISOString() }); semInternetGravarJson(nfcePendKey(), l); }
}
function mudarNfcePendente(saleId, erro){
  const l = nfcePendentes().filter(x=>x.saleId!==saleId || erro);
  l.forEach(x=>{ if(x.saleId===saleId && erro){ x.erro = String(erro).slice(0, 300); x.erroEm = new Date().toISOString(); } });
  semInternetGravarJson(nfcePendKey(), l);
}
let emitindoNotasPendentes = false;
async function emitirNotasPendentes(){
  if(emitindoNotasPendentes || semInternetAgora() || !currentUser || FilaEnvio.haPendencia()) return;
  const lista = nfcePendentes().filter(x=>!x.erro);
  if(!lista.length) return;
  emitindoNotasPendentes = true;
  let erros = 0;
  try{
    await refreshNfceSettings();
    const c = nfceSettings();
    for(const p of lista){
      const sale = state.sales.find(x=>x && x.id===p.saleId);
      if(!sale || sale.canceled || sale.status!=='closed'){ mudarNfcePendente(p.saleId, null); continue; } // cancelada ou reaberta: sem nota
      if(!nfceCanUse(sale)) break; // operador sem permissão de emitir: espera outro
      const r = await nfceCall('emitir', p.saleId);
      if(r.error && /Sem conexão/.test(r.error)) break; // a internet caiu de novo
      if(r.error){ mudarNfcePendente(p.saleId, r.error); erros++; logAction('NFC-e de venda sem internet não emitida (pedido '+(sale.orderNumber||p.saleId)+'): '+r.error); continue; }
      const n = r.nota || {};
      if(n.status==='autorizada'){
        mudarNfcePendente(p.saleId, null);
        logAction('NFC-e de venda sem internet autorizada: pedido '+(sale.orderNumber||p.saleId));
        if(c.autoImprimir && n.id) printNfceDanfe(n.id); // sem a pergunta: o cliente já foi, uma pergunta por nota travaria o caixa
      } else { mudarNfcePendente(p.saleId, 'SEFAZ recusou: '+(n.motivo||'sem motivo')); erros++; }
    }
  }catch(e){}
  finally{ emitindoNotasPendentes = false; }
  if(erros) toast(erros+(erros===1?' nota fiscal de venda feita sem internet precisa':' notas fiscais de vendas feitas sem internet precisam')+' de conferência. Veja no detalhe da comanda.', 'erro');
}

// ---- Número da ficha sem internet (passo 3, decisão D1) ----
// Com internet, o computador do caixa mantém uma faixa de 20 números reservada no servidor (reservar_numeros_pedido);
// sem internet, nextOrderNumber() usa a faixa e a ficha sai com o número normal. Só o computador do caixa reserva
// (caixa marcado neste aparelho ou agente de impressão local): celular de garçom reservando abriria buracos na
// numeração. Numeração zerada pelo administrador (contador menor que o da reserva) = faixa descartada.
// Faixa acabou (ou nunca houve) = reserva de emergência "S-1", "S-2"... por estabelecimento neste aparelho.
const FAIXA_QTD = 20, FAIXA_MINIMO = 5;
let reservandoFaixa = false;
function faixaKey(){ return 'commandah:sem-internet:faixa:' + semInternetTenant(); }
function lerFaixa(){ const f = semInternetLerJson(faixaKey()); return f && Number.isInteger(f.proximo) && Number.isInteger(f.ultimo) && Number.isInteger(f.contador) ? f : null; }
function computadorDoCaixa(){
  if(currentUser && (currentUser.origem==='app' || currentUser.role==='garcom' || currentUser.role==='cozinha')) return false;
  return !!((typeof caixaDoAparelho==='function' && caixaDoAparelho()) || (typeof localPrintAgent!=='undefined' && localPrintAgent));
}
// Chamada depois de cada número que veio do servidor (contador = o número que acabou de sair).
async function manterFaixaDeNumeros(contador, start){
  if(reservandoFaixa || !semInternetTenant() || !isCloudMode() || !computadorDoCaixa()) return;
  const f = lerFaixa();
  if(f && contador >= f.contador && f.ultimo - f.proximo + 1 >= FAIXA_MINIMO) return;
  reservandoFaixa = true;
  try{
    const { data, error } = await supabaseClient.rpc('reservar_numeros_pedido', { p_qtd:FAIXA_QTD, p_start:start });
    if(error || !Number.isInteger(data)) return; // banco sem a função ou sem rede: tenta no próximo número
    semInternetGravarJson(faixaKey(), { proximo:data, ultimo:data + FAIXA_QTD - 1, contador:data + FAIXA_QTD - 1, em:Date.now() });
  }catch(e){}
  finally{ reservandoFaixa = false; }
}
// Sem internet: próximo número da faixa, ou a reserva de emergência.
function numeroSemInternet(){
  const f = lerFaixa();
  if(f && f.proximo <= f.ultimo){ const n = f.proximo; f.proximo++; semInternetGravarJson(faixaKey(), f); return n; }
  const k = 'commandah:sem-internet:emergencia:' + semInternetTenant();
  let n = 0; try{ n = (parseInt(localStorage.getItem(k), 10) || 0) + 1; localStorage.setItem(k, String(n)); }catch(e){ n = Date.now() % 1000; }
  return 'S-' + n;
}
if(typeof window!=='undefined'){
  window.addEventListener('online', ()=>{ if(semInternet.provisorio) semInternetReautenticar().then(ok=>{ if(ok) FilaEnvio.enviar(); }); });
  setInterval(()=>{ if(semInternet.provisorio && navigator.onLine!==false) semInternetReautenticar().then(ok=>{ if(ok) FilaEnvio.enviar(); }); }, 15000);
}
