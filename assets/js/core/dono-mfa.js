/* ============ CONTA DO DONO: VERIFICAÇÃO EM DUAS ETAPAS ============ */
// Auditoria 11/11, item 3 (design em docs/superpowers/specs/2026-11-12-conta-do-dono-design.md).
// Opcional: o dono liga um código de app autenticador (TOTP do Supabase Auth). Com ele ligado, a sessão só de
// senha (aal1) não vale como dono no banco (public.dono_sessao_ok) nem nas funções nfce/staff-auth; aqui a tela
// pede o código depois da senha e ao reabrir com sessão salva. Colaborador (PIN) não passa por nada disso.

const DONO_CODIGO_ERRADO = 'Código incorreto. Confira o app e tente de novo.';

async function donoPrecisaCodigo(){
  try{
    // Com o token, o supabase-js consulta os fatores no servidor; sem ele, usa a lista guardada na sessão do
    // aparelho, que fica velha quando o dono liga o código em outro aparelho (revisão final).
    const { data: { session } } = await supabaseClient.auth.getSession();
    if(!session) return false;
    const { data, error } = await supabaseClient.auth.mfa.getAuthenticatorAssuranceLevel(session.access_token);
    return !error && !!data && data.currentLevel==='aal1' && data.nextLevel==='aal2';
  }catch(e){ return false; }
}

// Camada própria por cima de tudo: a janela comum (z-index 50) fica atrás das telas de entrada.
function donoCamada(html){
  donoFecharCamada();
  const el = document.createElement('div');
  el.id = 'donoMfaCamada'; el.className = 'dono-camada';
  el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true');
  el.innerHTML = `<div class="login-box dono-caixa">${html}</div>`;
  document.body.appendChild(el);
  return el;
}
function donoFecharCamada(){ const el=document.getElementById('donoMfaCamada'); if(el) el.remove(); }

async function donoVerificar(factorId, code){
  const ch = await supabaseClient.auth.mfa.challenge({ factorId });
  if(ch.error) return ch.error;
  const v = await supabaseClient.auth.mfa.verify({ factorId, challengeId: ch.data.id, code });
  return v.error || null;
}
// 18/12/2026 (dono, modelo A "lista de celulares"): a conta pode ter mais de um celular ligado (um fator TOTP por celular).
// O código vale se bater com qualquer um deles; devolve null quando um aceitou (a sessão vira aal2).
async function donoFatoresLigados(){
  try{ const { data } = await supabaseClient.auth.mfa.listFactors(); return ((data && data.totp) || []).filter(f=>f.status==='verified'); }catch(e){ return []; }
}
async function donoVerificarQualquer(fatores, code){
  let ultimo = null;
  for(const f of fatores){ const e = await donoVerificar(f.id, code); if(!e) return null; ultimo = e; }
  return ultimo || new Error('sem fator');
}

// Depois da senha (ou ao reabrir com sessão só de senha): pede o código. true = sessão virou aal2.
// opts.semSair (liberação do caixa pelo dono, 13/11): Cancelar só fecha a janela e NÃO encerra a sessão do aparelho;
// quem chamou restaura a sessão anterior. Sem a opção (entrada normal) Cancelar continua saindo da conta.
// opts.texto (escritório contábil, t-escritorio): troca o texto da conta do dono; sem ele, nada muda.
function pedirCodigoDoDono(opts){
  const semSair = !!(opts && opts.semSair);
  return new Promise(async (resolve)=>{
    const fatores = await donoFatoresLigados();
    if(!fatores.length){ resolve(false); return; }
    donoCamada(`<h1>Código de verificação</h1>
      <p class="sub">${opts && opts.texto ? h(opts.texto) : 'A conta do dono tem verificação em duas etapas. Abra o aplicativo autenticador no celular e digite o código de 6 números.'}</p>
      <div class="field" style="text-align:left"><label for="donoCodigoInput">Código</label><input id="donoCodigoInput" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*"></div>
      <p id="donoCodigoErro" class="dono-erro" role="alert"></p>
      <button type="button" class="btn btn-primary btn-block" id="donoCodigoOk">Entrar</button>
      <button type="button" class="btn btn-block" id="donoCodigoCancelar" style="margin-top:8px">Cancelar</button>`);
    const input = document.getElementById('donoCodigoInput'), ok = document.getElementById('donoCodigoOk'), erro = document.getElementById('donoCodigoErro');
    setTimeout(()=>input.focus(),0);
    const tentar = async ()=>{
      const code = (input.value||'').replace(/\D/g,'');
      if(code.length!==6){ erro.textContent = 'Digite os 6 números do código.'; return; }
      ok.disabled = true; erro.textContent = '';
      const e = await donoVerificarQualquer(fatores, code);
      ok.disabled = false;
      if(e){ erro.textContent = DONO_CODIGO_ERRADO; input.value=''; input.focus(); return; }
      donoFecharCamada(); resolve(true);
    };
    ok.onclick = tentar;
    input.onkeydown = (ev)=>{ if(ev.key==='Enter') tentar(); };
    document.getElementById('donoCodigoCancelar').onclick = async ()=>{
      if(!semSair){ try{ await supabaseClient.auth.signOut(); }catch(e){} }
      donoFecharCamada(); resolve(false);
    };
  });
}

// Link na tela do PIN (só com a sessão do dono): mostra se está ligada e abre o painel.
function donoProtecaoLinkHtml(){
  if(!sessionIsOwner || !isCloudMode()) return '';
  setTimeout(atualizarDonoProtecaoLink,0);
  return `<p class="login-privacy"><button type="button" class="link-btn" id="donoProteger" onclick="abrirProtecaoDoDono()">Proteger a conta do dono</button></p>`;
}
async function atualizarDonoProtecaoLink(){
  const b = document.getElementById('donoProteger'); if(!b) return;
  try{
    const { data } = await supabaseClient.auth.mfa.listFactors();
    if(data && data.totp && data.totp.length && document.body.contains(b)) b.textContent = 'Verificação em duas etapas ligada · Gerenciar';
  }catch(e){}
}

// Modelo A (18/12/2026, dono): Gerenciar mostra a lista dos celulares ligados, com "Tirar" em cada um (quando há mais de um),
// "+ Adicionar outro celular" e "Desligar a verificação". Toda mudança pede antes o código de um celular que já está ligado.
function donoData(iso){ try{ return new Date(iso).toLocaleDateString('pt-BR'); }catch(e){ return ''; } }
const DONO_ICN_CELULAR = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>';

// Pede o código de um celular já ligado. true = confirmou (sessão aal2); false = voltou.
function donoConfirmarCodigo(titulo, texto, fatores){
  return new Promise((resolve)=>{
    donoCamada(`<h1>${h(titulo)}</h1>
      <p class="sub">${h(texto)}</p>
      <div class="field" style="text-align:left"><label for="donoMfaCodigo">Código de um celular que já está ligado</label><input id="donoMfaCodigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*"></div>
      <p id="donoMfaErro" class="dono-erro" role="alert"></p>
      <button type="button" class="btn btn-primary btn-block" id="donoMfaOk">Continuar</button>
      <button type="button" class="btn btn-block" style="margin-top:8px" id="donoMfaVoltar">Voltar</button>`);
    const input = document.getElementById('donoMfaCodigo'), ok = document.getElementById('donoMfaOk'), erro = document.getElementById('donoMfaErro');
    setTimeout(()=>input.focus(),0);
    const tentar = async ()=>{
      const code = (input.value||'').replace(/\D/g,'');
      if(code.length!==6){ erro.textContent = 'Digite os 6 números do código.'; return; }
      ok.disabled = true; erro.textContent = '';
      const e = await donoVerificarQualquer(fatores, code);
      ok.disabled = false;
      if(e){ erro.textContent = DONO_CODIGO_ERRADO; input.value=''; input.focus(); return; }
      resolve(true);
    };
    ok.onclick = tentar;
    input.onkeydown = (ev)=>{ if(ev.key==='Enter') tentar(); };
    document.getElementById('donoMfaVoltar').onclick = ()=>resolve(false);
  });
}

async function abrirProtecaoDoDono(){
  let lista = { all:[], totp:[] };
  try{ const { data } = await supabaseClient.auth.mfa.listFactors(); if(data) lista = data; }catch(e){}
  const ligados = (lista.totp||[]).filter(f=>f.status==='verified').sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
  // Cadastro que ficou pela metade (fator não verificado) é apagado antes de começar de novo.
  const meio = async ()=>{ for(const f of (lista.all||[]).filter(f=>f.status!=='verified')){ try{ await supabaseClient.auth.mfa.unenroll({ factorId:f.id }); }catch(e){} } };
  if(!ligados.length){ await meio(); return donoCadastrarCelular(false); }
  donoCamada(`<h1>Verificação em duas etapas</h1>
    <p class="sub"><b>Ligada.</b> Estes celulares geram o código para entrar como dono:</p>
    <ul class="dono-celulares">${ligados.map((f,i)=>`<li><span class="dono-celular-ic">${DONO_ICN_CELULAR}</span><span class="dono-celular-txt"><b>Celular ${i+1}</b><small>Ligado em ${h(donoData(f.created_at))}</small></span>${ligados.length>1?`<button type="button" class="link-btn dono-tirar" data-id="${h(f.id)}">Tirar</button>`:''}</li>`).join('')}</ul>
    <button type="button" class="btn btn-primary btn-block" id="donoMfaAdicionar">+ Adicionar outro celular</button>
    <button type="button" class="btn btn-block" style="margin-top:8px" onclick="donoFecharCamada()">Fechar</button>
    <button type="button" class="link-btn dono-desligar" id="donoMfaDesligar">Desligar a verificação</button>`);
  document.getElementById('donoMfaAdicionar').onclick = async ()=>{
    if(!await donoConfirmarCodigo('Adicionar outro celular', 'Primeiro, abra o aplicativo autenticador num celular que já está ligado e digite o código.', ligados)) return abrirProtecaoDoDono();
    await meio(); donoCadastrarCelular(true);
  };
  document.querySelectorAll('#donoMfaCamada .dono-tirar').forEach(b=>{ b.onclick = async ()=>{
    const id = b.getAttribute('data-id'), n = ligados.findIndex(f=>f.id===id)+1;
    if(!await donoConfirmarCodigo('Tirar o Celular '+n, 'Esse celular para de gerar o código. Digite o código de um celular que já está ligado (pode ser o de outro).', ligados)) return abrirProtecaoDoDono();
    const u = await supabaseClient.auth.mfa.unenroll({ factorId:id });
    if(u.error){ toast('Não foi possível tirar agora. Tente de novo.', 'erro'); return abrirProtecaoDoDono(); }
    toast('Celular '+n+' tirado.'); abrirProtecaoDoDono();
  }; });
  document.getElementById('donoMfaDesligar').onclick = async ()=>{
    if(!await donoConfirmarCodigo('Desligar a verificação', 'Sem a verificação, a conta do dono entra só com a senha. Digite o código de um celular ligado para desligar.', ligados)) return abrirProtecaoDoDono();
    for(const f of ligados){ const u = await supabaseClient.auth.mfa.unenroll({ factorId:f.id }); if(u.error){ toast('Não foi possível desligar agora. Tente de novo.', 'erro'); return abrirProtecaoDoDono(); } }
    donoFecharCamada(); toast('Verificação em duas etapas desligada.'); renderLogin();
  };
}

// Mostra o QR de um celular novo. outro=true: já havia celular ligado (adicionar), e no fim volta para a lista.
async function donoCadastrarCelular(outro){
  const { data, error } = await supabaseClient.auth.mfa.enroll({ factorType:'totp', friendlyName:'Commandah '+new Date().toISOString().replace(/[:.]/g,'-') });
  if(error || !data){ toast('Não foi possível começar agora. Confira a internet e tente de novo.', 'erro'); if(outro) abrirProtecaoDoDono(); return; }
  donoCamada(`<h1>${outro ? 'Leia com o celular novo' : 'Proteger a conta do dono'}</h1>
    <ol class="dono-passos">
      <li>Instale no celular ${outro?'novo ':''}um aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou parecido).</li>
      <li>No aplicativo, escolha adicionar conta e aponte a câmera para o código abaixo.</li>
      <li>Digite aqui o código de 6 números que aparecer no aplicativo.</li>
    </ol>
    <div id="donoMfaQr" class="dono-qr"></div>
    <p class="sub">Sem câmera? Digite esta chave no aplicativo: <code id="donoMfaChave">${h(data.totp.secret)}</code></p>
    <div class="field" style="text-align:left"><label for="donoMfaCodigo">Código do aplicativo</label><input id="donoMfaCodigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></div>
    <p id="donoMfaErro" class="dono-erro" role="alert"></p>
    <button type="button" class="btn btn-primary btn-block" id="donoMfaLigar">${outro ? 'Adicionar' : 'Ligar'}</button>
    <button type="button" class="btn btn-block" style="margin-top:8px" id="donoMfaAgoraNao">${outro ? 'Voltar' : 'Agora não'}</button>
    ${outro ? '<p class="sub" style="margin-top:12px">O celular que você já usa continua valendo.</p>' : '<p class="sub" style="margin-top:12px">Perdeu o celular? A equipe do Commandah desliga a verificação para você entrar só com a senha.</p>'}`);
  const qr = document.getElementById('donoMfaQr');
  if(window.QRCode) new QRCode(qr, { text:data.totp.uri, width:180, height:180, colorDark:'#111827', colorLight:'#ffffff' });
  document.getElementById('donoMfaAgoraNao').onclick = async ()=>{
    try{ await supabaseClient.auth.mfa.unenroll({ factorId:data.id }); }catch(e){}
    if(outro) abrirProtecaoDoDono(); else donoFecharCamada();
  };
  document.getElementById('donoMfaLigar').onclick = async ()=>{
    const code = (document.getElementById('donoMfaCodigo').value||'').replace(/\D/g,''), erro = document.getElementById('donoMfaErro');
    if(code.length!==6){ erro.textContent = 'Digite os 6 números do código.'; return; }
    const e = await donoVerificar(data.id, code);
    if(e){ erro.textContent = DONO_CODIGO_ERRADO; return; }
    if(outro){ toast('Celular adicionado.'); abrirProtecaoDoDono(); }
    else { donoFecharCamada(); toast('Verificação em duas etapas ligada.'); renderLogin(); }
  };
}
