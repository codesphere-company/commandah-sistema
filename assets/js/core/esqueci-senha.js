/* ============ ESQUECI A SENHA ============ */
// t234 (14/12/2026, visual C escolhido pelo dono): "Esqueci a senha" na entrada do estabelecimento e na do escritório.
// Sem link: o Supabase manda por e-mail um código de 6 números (modelo "Reset password" com {{ .Token }}); a pessoa
// digita o código e a senha nova no mesmo cartão, no mesmo aparelho. Quem tem autenticador digita o código dele
// antes de trocar (o Supabase só troca a senha de conta com autenticador em sessão aal2).
// A página do dono (dono/dono.js) tem a mesma tela no motor dela.
const ESQ_DIGITOS = 6;
let esqDestino = 'estab', esqEmail = '';

function esqMostrar(html){
  if(esqDestino==='esc'){ escCaixa(html); }
  else {
    const overlay = document.getElementById('tenantSetupOverlay');
    overlay.innerHTML = `<div class="login-box ts-cadastro esq-cartao">${tsMarcaHtml()}${html}</div>`;
  }
}
function esqErro(msg){ const el = document.getElementById('esqErro'); if(el){ el.textContent = msg || ''; el.hidden = !msg; } }

// Passo 1: pedir o código. O e-mail já vem do campo da tela de entrada.
function esqAbrir(destino){
  esqDestino = destino === 'esc' ? 'esc' : 'estab';
  const campo = document.getElementById(esqDestino==='esc' ? 'escEmail' : 'tsEmail');
  esqEmail = ((campo && campo.value) || esqEmail || '').trim();
  esqMostrar(`<h1>Recuperar senha</h1>
    <p class="ts-apoio esq-apoio">Mandamos um código de ${ESQ_DIGITOS} números para o e-mail da conta.</p>
    <div class="field"><label for="esqEmail">E-mail</label><input id="esqEmail" type="email" placeholder="seu@email.com" autocomplete="username" value="${h(esqEmail)}"></div>
    <p id="esqErro" class="sub ts-erro" role="alert" hidden></p>
    <div id="tsTurnstile" class="ts-turnstile"></div>
    <button type="button" class="btn btn-primary btn-block ts-comecar" id="esqMandarBtn" onclick="esqMandarCodigo()">Mandar código</button>
    <button type="button" class="ts-link" id="esqVoltarBtn" onclick="esqVoltar()">‹ Voltar para Entrar</button>`);
  tsTurnstileRemontar();
  const el = document.getElementById('esqEmail'); if(el && !esqEmail) el.focus();
}

function esqVoltar(){
  if(esqDestino==='esc') escritorioTelaEntrar();
  else renderTenantSetup('entrar');
  const campo = document.getElementById(esqDestino==='esc' ? 'escEmail' : 'tsEmail');
  if(campo && esqEmail) campo.value = esqEmail;
}

const esqMandarCodigo = singleFlight('esqMandar', async function(){
  const email = ((document.getElementById('esqEmail')||{}).value||'').trim();
  if(!/^[^@\s]+@[^@\s]+$/.test(email)){ esqErro('Digite o e-mail da conta.'); return; }
  if(!tsCaptchaToken && !tsCaptchaFailed){ esqErro('Aguarde a verificação "não sou robô" (alguns segundos) e tente de novo.'); return; }
  const btn = document.getElementById('esqMandarBtn'); btn.disabled = true; btn.textContent = 'Mandando...';
  let error = null;
  try{ ({ error } = await supabaseClient.auth.resetPasswordForEmail(email, tsCaptchaToken ? { captchaToken: tsCaptchaToken } : {})); }
  catch(e){ error = { message: '' }; }
  if(error){
    const m = String(error.message||'') + ' ' + String(error.code||'');
    esqErro(/rate|limit|seconds/i.test(m) ? 'Muitos pedidos seguidos. Espere alguns minutos e peça de novo.'
      : /captcha/i.test(m) ? 'A verificação "não sou robô" falhou. Recarregue a página e tente de novo.'
      : 'Não foi possível mandar o código agora. Confira a internet e tente de novo.');
    btn.disabled = false; btn.textContent = 'Mandar código'; resetTurnstile();
    return;
  }
  // Mesmo e-mail sem conta segue igual (o Supabase não conta quem tem conta, e a tela também não).
  esqEmail = email;
  esqTelaCodigo();
});

// Passo 2: código + senha nova.
function esqTelaCodigo(){
  const caixas = Array.from({ length: ESQ_DIGITOS }, (_, i) =>
    `<input class="esq-dig" inputmode="numeric" autocomplete="${i===0?'one-time-code':'off'}" maxlength="${i===0?ESQ_DIGITOS:1}" aria-label="Número ${i+1} do código">`).join('');
  esqMostrar(`<h1>Senha nova</h1>
    <p class="ts-apoio esq-apoio">Código enviado para <strong>${h(esqEmail)}</strong>. Vale por 1 hora. Olhe também o Spam.</p>
    <div class="field"><span class="esq-rotulo" id="esqCodRotulo">Código do e-mail</span><div class="esq-cod" role="group" aria-labelledby="esqCodRotulo">${caixas}</div></div>
    <div class="field"><label for="esqSenha">Senha nova (8 letras ou mais)</label><input id="esqSenha" type="password" autocomplete="new-password"></div>
    <p id="esqErro" class="sub ts-erro" role="alert" hidden></p>
    <button type="button" class="btn btn-primary btn-block ts-comecar" id="esqSalvarBtn" onclick="esqSalvar()">Salvar e entrar</button>
    <button type="button" class="ts-link" id="esqDeNovoBtn" onclick="esqAbrir(esqDestino)">Não chegou? Mandar de novo</button>`);
  esqLigarCaixas();
}

// Uma caixa por número: anda sozinho, volta no apagar e colar o código inteiro preenche todas.
function esqLigarCaixas(){
  const cx = Array.from(document.querySelectorAll('.esq-dig'));
  const espalhar = (i, txt)=>{
    const nums = String(txt||'').replace(/\D/g,'').slice(0, ESQ_DIGITOS - i).split('');
    nums.forEach((n, k)=>{ cx[i+k].value = n; });
    const prox = cx[Math.min(i + nums.length, ESQ_DIGITOS - 1)];
    if(i + nums.length >= ESQ_DIGITOS) (document.getElementById('esqSenha')||prox).focus(); else prox.focus();
  };
  cx.forEach((c, i)=>{
    c.addEventListener('input', ()=>{ const v = c.value.replace(/\D/g,''); c.value = ''; if(v) espalhar(i, v); });
    c.addEventListener('keydown', ev=>{ if(ev.key==='Backspace' && !c.value && i>0){ cx[i-1].value = ''; cx[i-1].focus(); ev.preventDefault(); } });
    c.addEventListener('paste', ev=>{ const t = (ev.clipboardData && ev.clipboardData.getData('text')) || ''; if(/\d/.test(t)){ ev.preventDefault(); espalhar(i, t); } });
  });
  if(cx[0]) cx[0].focus();
}
function esqCodigoDigitado(){ return Array.from(document.querySelectorAll('.esq-dig')).map(c=>c.value).join(''); }

const esqSalvar = singleFlight('esqSalvar', async function(){
  const token = esqCodigoDigitado();
  const senha = (document.getElementById('esqSenha')||{}).value || '';
  if(token.length !== ESQ_DIGITOS){ esqErro(`Digite os ${ESQ_DIGITOS} números do código que chegou no e-mail.`); return; }
  if(senha.length < 8){ esqErro('A senha nova precisa ter pelo menos 8 caracteres.'); return; }
  const btn = document.getElementById('esqSalvarBtn'); btn.disabled = true; btn.textContent = 'Salvando...';
  const parar = msg=>{ esqErro(msg); btn.disabled = false; btn.textContent = 'Salvar e entrar'; };
  let r;
  try{ r = await supabaseClient.auth.verifyOtp({ email: esqEmail, token, type: 'recovery' }); }
  catch(e){ return parar('Não foi possível falar com o servidor. Confira a internet e tente de novo.'); }
  if(r.error || !r.data || !r.data.user) return parar('Código errado ou vencido. Confira os números ou toque em "Mandar de novo".');
  // Conta com autenticador: o Supabase só troca a senha depois do código do aplicativo. Cancelar encerra a sessão.
  const textoCodigo = esqDestino==='esc' && typeof ESC_TEXTO_CODIGO!=='undefined' ? { texto: ESC_TEXTO_CODIGO } : undefined;
  if(await donoPrecisaCodigo() && !await pedirCodigoDoDono(textoCodigo)){
    return parar('Troca cancelada: a senha continua a antiga. Para tentar de novo, peça outro código.');
  }
  let up;
  try{ up = await supabaseClient.auth.updateUser({ password: senha }); }
  catch(e){ up = { error: { message: '' } }; }
  if(up.error){
    const m = String(up.error.message||'') + ' ' + String(up.error.code||'');
    try{ await supabaseClient.auth.signOut(); }catch(e){}
    return parar(/different|same_password/i.test(m) ? 'A senha nova precisa ser diferente da antiga. Peça outro código e escolha outra.'
      : /weak|short|characters/i.test(m) ? 'Senha fraca: use 8 letras ou mais, misturando letras e números. Peça outro código.'
      : 'Não foi possível trocar a senha agora. Peça outro código e tente de novo.');
  }
  toast('Senha trocada.');
  if(esqDestino==='esc'){ await escritorioDecidir(); return; }
  const erro = await tsEntrarDepoisDoLogin(r.data.user.id);
  if(erro){ renderTenantSetup('entrar'); showTenantError(erro); }
});
