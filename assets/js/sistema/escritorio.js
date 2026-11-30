/* ============ ESCRITÓRIO CONTÁBIL (página) ============ */
// Escritório contábil, etapa 2 (30/11/2026, t-escritorio). Spec: docs/superpowers/specs/2026-11-29-escritorio-contabil-design.md
// (seção "1. Acesso do escritório"). commandah.com.br/?escritorio abre esta página no lugar do app: o escritório entra
// (ou cria a conta com o código que o dono gerou, função "escritorio"), é obrigado a cadastrar o TOTP e só então vê os
// clientes. A sessão do escritório nunca chega à tela do PIN: boot() desvia para cá antes de resolveTenantSession, e a
// conta não é dona nem colaboradora (o banco recusa), então em "/" ela para em "sem estabelecimento vinculado".
// O banco exige aal2 em tudo que lê cliente (escritorio_sessao_ok); escritorio_eu responde também em aal1.
const ESC_TEXTO_CODIGO = 'Digite o código de 6 números do aplicativo autenticador do escritório.';
const ESC_SEM_REDE = 'Não foi possível falar com o servidor. Confira a internet e tente de novo.';
let escTenants = [];

function escritorioQuerAbrir(){ try{ return new URLSearchParams(location.search).has('escritorio'); }catch(e){ return false; } }

// Erros da RPC (prefixo em maiúsculas) viram texto de gente; o resto aparece como veio (a função "escritorio" já
// devolve a mensagem pronta). 'sem permissao' = sessão sem aal2 ou membro desligado: volta para a entrada.
function escritorioErro(msg){
  const m = String(msg||'');
  if(m.includes('CONVITE_INVALIDO')) return 'Código inválido, vencido ou já usado.';
  if(m.includes('CONTA_DE_ESTABELECIMENTO')) return 'Esta conta é de um estabelecimento e não pode ser usada como escritório.';
  if(m.includes('JA_E_ESCRITORIO')) return 'Esta conta já é de um escritório.';
  return m || ESC_SEM_REDE;
}
const escSemPermissao = e => /sem permiss/i.test(String((e && e.message) || e || ''));

function escCamada(){
  let el = document.getElementById('escritorioApp');
  if(!el){ el = document.createElement('div'); el.id = 'escritorioApp'; el.className = 'esc-app'; document.body.appendChild(el); }
  el.hidden = false;
  document.body.classList.add('esc-aberto');
  return el;
}
function escMarca(){
  return `<div class="login-brand login-brand--commandah"><img class="login-mark" src="assets/marca/horizontal-cor.svg" alt="Commandah"><img class="login-mark-dk" src="assets/marca/horizontal-cor-escuro.svg" alt=""></div>`;
}
function escCaixa(html){
  const el = escCamada();
  el.innerHTML = `<div class="esc-centro"><div class="login-box esc-caixa">${escMarca()}${html}</div></div>`;
  el.scrollTop = 0;
  return el;
}
function escMostrarErro(id, msg){ const el = document.getElementById(id); if(el) el.textContent = msg || ''; }

async function abrirEscritorio(){
  // A entrada normal fica escondida: o "Carregando…" do index e a tela do estabelecimento nunca aparecem aqui.
  const lo = document.getElementById('loginOverlay'); if(lo) lo.style.display = 'none';
  const ts = document.getElementById('tenantSetupOverlay'); if(ts){ ts.style.display = 'none'; ts.innerHTML = ''; }
  escCaixa(`<p class="sub">Carregando…</p>`);
  await escritorioDecidir();
}

// Decide a tela pelo estado da sessão (ver a lista em task-5-brief.md).
async function escritorioDecidir(msgEntrada){
  let session = null;
  try{ ({ data: { session } } = await supabaseClient.auth.getSession()); }catch(e){}
  if(!session){ escritorioTelaEntrar(msgEntrada); return; }
  const { data: eu, error } = await supabaseClient.rpc('escritorio_eu');
  if(error || !eu){ escritorioTelaFalha(); return; }
  if(!eu.membro){ escritorioTelaNaoE(); return; }
  if(eu.aal2){ await escritorioMostrarPainel(eu); return; }
  let fator = null;
  try{ const { data } = await supabaseClient.auth.mfa.listFactors(); fator = data && data.totp && data.totp[0]; }catch(e){}
  if(!fator){ await escritorioCadastrarTotp(); return; }
  escCaixa(`<p class="sub">Aguardando o código do aplicativo autenticador…</p>`);
  // Cancelar no pedido do código já encerra a sessão (pedirCodigoDoDono sem semSair).
  if(await pedirCodigoDoDono({ texto: ESC_TEXTO_CODIGO })) await escritorioDecidir();
  else escritorioTelaEntrar();
}

function escritorioTelaEntrar(msg){
  escCaixa(`<h1>Escritório de contabilidade</h1>
    <p class="sub">Entrada do escritório que cuida da contabilidade de um estabelecimento que usa o Commandah. Só leitura.</p>
    <h2 class="esc-titulo">Entrar</h2>
    <div class="field"><label for="escEmail">E-mail</label><input id="escEmail" type="email" placeholder="seu@escritorio.com" autocomplete="username"></div>
    <div class="field"><label for="escSenha">Senha</label><input id="escSenha" type="password" autocomplete="current-password"></div>
    <p id="escErro" class="dono-erro" role="alert">${h(msg||'')}</p>
    <div id="tsTurnstile" class="esc-turnstile"></div>
    <button type="button" class="btn btn-primary btn-block" id="escEntrarBtn" onclick="escritorioEntrar()">Entrar</button>
    <hr class="esc-linha">
    <h2 class="esc-titulo">Primeiro acesso? Crie a conta com o código que o estabelecimento mandou</h2>
    <p class="sub">O dono gera o código no botão "Escritório de contabilidade", na tela do PIN (ao lado de "Proteção da conta do dono"). Ele vale uma vez só e vence em 7 dias.</p>
    <div class="field"><label for="escCodigo">Código</label><input id="escCodigo" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20"></div>
    <div class="field"><label for="escNomeEscritorio">Nome do escritório</label><input id="escNomeEscritorio" maxlength="80" autocomplete="organization"></div>
    <div class="field"><label for="escNome">Seu nome</label><input id="escNome" maxlength="60" autocomplete="name"></div>
    <div class="field"><label for="escEmailNovo">E-mail</label><input id="escEmailNovo" type="email" autocomplete="email"></div>
    <div class="field"><label for="escSenhaNova">Senha (pelo menos 8 caracteres)</label><input id="escSenhaNova" type="password" autocomplete="new-password"></div>
    <p id="escErroNovo" class="dono-erro" role="alert"></p>
    <button type="button" class="btn btn-block" id="escCriarBtn" onclick="escritorioCriarConta()">Criar conta do escritório</button>`);
  renderTurnstileWidget();
}

function escCaptchaPronto(idErro){
  if(!tsCaptchaToken && !tsCaptchaFailed){ escMostrarErro(idErro, 'Aguarde a verificação "não sou robô" (alguns segundos) e tente de novo.'); return false; }
  return true;
}
async function escEntrarComSenha(email, password){
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password, options: tsCaptchaToken ? { captchaToken: tsCaptchaToken } : {} });
  return error;
}

const escritorioEntrar = singleFlight('escEntrar', async function(){
  const email = (document.getElementById('escEmail').value||'').trim();
  const password = document.getElementById('escSenha').value||'';
  if(!email || !password){ escMostrarErro('escErro', 'Preencha e-mail e senha.'); return; }
  if(!escCaptchaPronto('escErro')) return;
  const btn = document.getElementById('escEntrarBtn'); btn.disabled = true; btn.textContent = 'Entrando...';
  let error;
  try{ error = await escEntrarComSenha(email, password); }
  catch(e){ error = { message: '' }; }
  if(error){
    escMostrarErro('escErro', /captcha/i.test(error.message||'') ? 'A verificação "não sou robô" falhou. Recarregue a página e tente de novo.' : 'E-mail ou senha incorretos.');
    btn.disabled = false; btn.textContent = 'Entrar'; resetTurnstile();
    return;
  }
  await escritorioDecidir();
});

const escritorioCriarConta = singleFlight('escCriar', async function(){
  const v = id => (document.getElementById(id).value||'').trim();
  const codigo = v('escCodigo'), escritorio = v('escNomeEscritorio'), nome = v('escNome'), email = v('escEmailNovo');
  const senha = document.getElementById('escSenhaNova').value||'';
  if(!codigo || !escritorio || !nome || !email || !senha){ escMostrarErro('escErroNovo', 'Preencha o código, o nome do escritório, seu nome, e-mail e senha.'); return; }
  if(senha.length<8){ escMostrarErro('escErroNovo', 'A senha precisa ter pelo menos 8 caracteres.'); return; }
  if(!escCaptchaPronto('escErroNovo')) return;
  const btn = document.getElementById('escCriarBtn'); btn.disabled = true; btn.textContent = 'Criando...';
  const voltar = ()=>{ btn.disabled = false; btn.textContent = 'Criar conta do escritório'; resetTurnstile(); };
  try{
    const { data, error } = await supabaseClient.functions.invoke('escritorio', { body:{ codigo, escritorio, nome, email, senha } });
    if(error || !data || data.error || !data.ok){
      let msg = data && data.error;
      if(!msg && error && error.context && typeof error.context.json==='function'){ try{ const b = await error.context.json(); msg = b && b.error; }catch(e){} }
      escMostrarErro('escErroNovo', msg ? escritorioErro(msg) : 'Não foi possível criar a conta agora. Confira a internet e tente de novo.');
      voltar(); return;
    }
    const signErr = await escEntrarComSenha(email.toLowerCase(), senha);
    if(signErr){ escMostrarErro('escErroNovo', 'Conta criada. Agora entre com o e-mail e a senha (botão Entrar).'); voltar(); return; }
  }catch(e){ escMostrarErro('escErroNovo', ESC_SEM_REDE); voltar(); return; }
  await escritorioDecidir();
});

function escritorioTelaNaoE(){
  escCaixa(`<h1>Escritório de contabilidade</h1>
    <p class="sub esc-aviso">Esta conta não é de escritório de contabilidade.</p>
    <p class="sub">Para usar o Commandah do estabelecimento, abra <a href="./">commandah.com.br</a>. O escritório entra aqui com a conta criada pelo código do dono.</p>
    <button type="button" class="btn btn-block" data-esc="sair" onclick="escritorioSair()">Sair</button>`);
}
function escritorioTelaFalha(){
  escCaixa(`<h1>Sem conexão com o servidor</h1>
    <p class="sub">${h(ESC_SEM_REDE)}</p>
    <button type="button" class="btn btn-primary btn-block" onclick="abrirEscritorio()">Tentar de novo</button>
    <button type="button" class="btn btn-block" style="margin-top:8px" data-esc="sair" onclick="escritorioSair()">Sair</button>`);
}

// 2FA obrigatório: mesmo passo a passo de abrirProtecaoDoDono (core/dono-mfa.js), dentro da página e sem "Agora não".
async function escritorioCadastrarTotp(){
  let lista = { all:[] };
  try{ const { data } = await supabaseClient.auth.mfa.listFactors(); if(data) lista = data; }catch(e){}
  // Cadastro que ficou pela metade (fator não verificado) é apagado antes de começar de novo.
  for(const f of (lista.all||[]).filter(f=>f.status!=='verified')){ try{ await supabaseClient.auth.mfa.unenroll({ factorId:f.id }); }catch(e){} }
  const { data, error } = await supabaseClient.auth.mfa.enroll({ factorType:'totp', friendlyName:'Commandah escritório '+new Date().toISOString().slice(0,10) });
  if(error || !data){ escritorioTelaFalha(); return; }
  escCaixa(`<h1>Proteger a conta do escritório</h1>
    <p class="sub">O escritório vê dados de clientes: a verificação em duas etapas é obrigatória.</p>
    <ol class="dono-passos">
      <li>Instale no celular um aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou parecido).</li>
      <li>No aplicativo, escolha adicionar conta e aponte a câmera para o código abaixo.</li>
      <li>Digite aqui o código de 6 números que aparecer no aplicativo.</li>
    </ol>
    <div id="escQr" class="dono-qr"></div>
    <p class="sub">Sem câmera? Digite esta chave no aplicativo: <code id="escChave">${h(data.totp.secret)}</code></p>
    <div class="field"><label for="escMfaCodigo">Código do aplicativo</label><input id="escMfaCodigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></div>
    <p id="escMfaErro" class="dono-erro" role="alert"></p>
    <button type="button" class="btn btn-primary btn-block" id="escMfaLigar">Ligar</button>
    <button type="button" class="btn btn-block" style="margin-top:8px" data-esc="sair" onclick="escritorioSair()">Sair</button>
    <p class="sub" style="margin-top:12px">Perdeu o celular? A equipe do Commandah desliga a verificação para você cadastrar de novo.</p>`);
  const qr = document.getElementById('escQr');
  if(window.QRCode) new QRCode(qr, { text:data.totp.uri, width:180, height:180, colorDark:'#111827', colorLight:'#ffffff' });
  const input = document.getElementById('escMfaCodigo');
  const ligar = singleFlight('escMfaLigar', async ()=>{
    const code = (input.value||'').replace(/\D/g,'');
    if(code.length!==6){ escMostrarErro('escMfaErro', 'Digite os 6 números do código.'); return; }
    const e = await donoVerificar(data.id, code);
    if(e){ escMostrarErro('escMfaErro', DONO_CODIGO_ERRADO); input.value = ''; input.focus(); return; }
    toast('Verificação em duas etapas ligada.');
    await escritorioDecidir();
  });
  document.getElementById('escMfaLigar').onclick = ()=>ligar();
  input.onkeydown = ev=>{ if(ev.key==='Enter') ligar(); };
  setTimeout(()=>input.focus(), 0);
}

// Painel (Task 6 completa a leitura): por enquanto o seletor de clientes, o campo do código novo e Sair.
async function escritorioMostrarPainel(eu){
  const { data, error } = await supabaseClient.rpc('escritorio_tenants');
  if(error){
    if(escSemPermissao(error)){ await escritorioVoltarEntrada(); return; }
    escritorioTelaFalha(); return;
  }
  escTenants = Array.isArray(data) ? data : [];
  const el = escCamada();
  const opcoes = escTenants.map(t=>`<option value="${h(t.tenant)}">${h(t.nome||t.tenant)}</option>`).join('');
  el.innerHTML = `<div class="esc-painel">
    <header class="esc-topo">
      <div><h1>${h((eu && eu.escritorio) || 'Escritório de contabilidade')}</h1><p class="esc-sub">${h((eu && eu.nome) || '')}${eu && eu.nome ? ' · ' : ''}só leitura</p></div>
      <button type="button" class="btn" data-esc="sair" onclick="escritorioSair()">Sair</button>
    </header>
    <section class="esc-bloco">
      ${escTenants.length
        ? `<div class="field"><label for="escCliente">Cliente</label><select id="escCliente">${opcoes}</select></div>`
        : `<p class="esc-vazio">Nenhum cliente ligado. Cole abaixo o código que o estabelecimento mandou.</p>`}
      <div id="escConteudo"></div>
    </section>
    <section class="esc-bloco">
      <div class="field"><label for="escCodigoNovo">Código de um cliente novo</label>
        <div class="esc-linha-campo"><input id="escCodigoNovo" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20">
        <button type="button" class="btn btn-primary" id="escColarBtn" onclick="escritorioColarCodigo()">Ligar cliente</button></div></div>
      <p id="escColarErro" class="dono-erro" role="alert"></p>
    </section>
  </div>`;
  el.scrollTop = 0;
  const cod = document.getElementById('escCodigoNovo');
  if(cod) cod.onkeydown = ev=>{ if(ev.key==='Enter') escritorioColarCodigo(); };
}

const escritorioColarCodigo = singleFlight('escColar', async function(){
  const input = document.getElementById('escCodigoNovo'); if(!input) return;
  const codigo = (input.value||'').trim();
  if(!codigo){ escMostrarErro('escColarErro', 'Digite o código que o estabelecimento mandou.'); return; }
  escMostrarErro('escColarErro', '');
  const { data, error } = await supabaseClient.rpc('escritorio_aceitar_convite', { p_codigo: codigo });
  if(error){
    if(escSemPermissao(error)){ await escritorioVoltarEntrada(); return; }
    escMostrarErro('escColarErro', escritorioErro(error.message));
    return;
  }
  toast(`Cliente ${(data && data.nome) || ''} ligado.`);
  let eu = null;
  try{ ({ data: eu } = await supabaseClient.rpc('escritorio_eu')); }catch(e){}
  await escritorioMostrarPainel(eu);
});

async function escritorioVoltarEntrada(){
  try{ await supabaseClient.auth.signOut(); }catch(e){}
  escritorioTelaEntrar('Entre de novo.');
}

// Sai da conta e volta para "Entrar"; o ?escritorio continua na barra (recarregar abre a mesma página).
const escritorioSair = singleFlight('escSair', async function(){
  donoFecharCamada();
  try{ await supabaseClient.auth.signOut(); }catch(e){}
  escTenants = [];
  escritorioTelaEntrar();
});
