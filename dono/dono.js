/* ============ PÁGINA DO DONO: MOTOR ============ */
/* t-dono (10/12/2026). Spec: docs/superpowers/specs/2026-12-10-app-do-dono-design.md.
   Entrada própria (sessão commandah-dono-auth, separada do sistema), autenticador obrigatório para o gerente; o dono
   entra sem (10/12: a conta dona é a dos aparelhos). Os números vêm prontos de dono_resumo (o banco confere); a página só mostra.
   Atualiza a cada 60 s com a página visível; sem internet mantém os últimos números com o aviso. */
(function(){
  'use strict';
  const SUPABASE_URL = 'https://ezfoymdesmarpunmixbs.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_m56iV0j3aIHlj_jth44jyw_CIw7CmyG';
  const TURNSTILE_SITE_KEY = '0x4AAAAAAFTbsXihCdq8uC0z'; // o mesmo do sistema: o Supabase Auth exige captcha ao entrar
  const CHAVE_TENANT = 'commandah-dono-tenant';
  const CHAVE_ULTIMO = 'commandah-dono-ultimo:'; // + tenant: últimos números, para abrir sem internet
  const SEM_REDE = 'Não foi possível falar com o servidor. Confira a internet e tente de novo.';
  const DIAS = ['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
  const DIAS_CURTO = ['dom','seg','ter','qua','qui','sex','sáb'];

  const el = document.getElementById('app');
  let sb = null;
  let eu = null;          // { aal2, estabelecimentos:[{tenant,nome,papel}] }
  let tenant = '';
  let dados = null;       // último dono_resumo
  let lidoEm = null;      // Date da última leitura boa
  let semRede = false;
  let timer = null;
  let lendo = false;

  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const fmt = v => num(v).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
  const fmtCurto = v => 'R$ ' + Math.round(num(v)).toLocaleString('pt-BR');
  const fmtQtd = v => { const n = num(v); return Number.isInteger(n) ? String(n) : n.toLocaleString('pt-BR', { maximumFractionDigits:3 }); };
  const hora = d => d.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit', timeZone:'America/Sao_Paulo' });
  const horaIso = s => { const d = new Date(s); return isNaN(d) ? '' : hora(d); };
  const diaHoraIso = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit', timeZone:'America/Sao_Paulo' }) + ' ' + hora(d); };
  const dataDoDia = dia => new Date(dia + 'T12:00:00-03:00');
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  const papel = () => { const e = eu && eu.estabelecimentos.find(x=>x.tenant===tenant); return e ? e.papel : ''; };
  const semPermissao = e => /sem permiss/i.test(String((e && e.message) || e || ''));

  // ---------- telas de entrada (molde: painel/painel.js) ----------
  function telaForm(titulo, texto, campos, botao, aoEnviar, extra, depois){
    pararTimer();
    el.innerHTML = `<div class="c entrada"><h1>${esc(titulo)}</h1><p class="sub">${texto}</p>${extra||''}
      <form id="formEntrada">${campos}<button type="submit" class="bt bt-pri bt-largo" id="btEntrada">${esc(botao)}</button><p class="msg erro-msg" id="msgEntrada" role="alert"></p></form>${depois||''}</div>`;
    const f = document.getElementById('formEntrada'), bt = document.getElementById('btEntrada'), msg = document.getElementById('msgEntrada');
    let indo = false;
    f.addEventListener('submit', async ev=>{
      ev.preventDefault(); if(indo) return; indo = true; bt.disabled = true; msg.textContent = '';
      try{ await aoEnviar(msg); } catch(e){ msg.textContent = e && e.message ? e.message : SEM_REDE; }
      indo = false; bt.disabled = false;
    });
    const primeiro = f.querySelector('input'); if(primeiro) primeiro.focus();
  }
  const campo = (id, rotulo, tipo, extra)=>`<div class="campo"><label for="${id}">${esc(rotulo)}</label><input id="${id}" type="${tipo}" ${extra||''}></div>`;
  const val = id => document.getElementById(id).value;

  let tsId = null, tsToken = null;
  const captchaHtml = () => '<div id="tsBox" class="ts-box"></div>';
  function montarCaptcha(tentativas){
    tsToken = null; tsId = null;
    if(!window.turnstile){ if((tentativas||0) < 40) setTimeout(()=>montarCaptcha((tentativas||0)+1), 250); return; }
    const box = document.getElementById('tsBox'); if(!box) return;
    tsId = window.turnstile.render(box, { sitekey:TURNSTILE_SITE_KEY, callback:t=>{ tsToken = t; }, 'expired-callback':()=>{ tsToken = null; }, 'error-callback':()=>{ tsToken = null; } });
  }
  function reiniciarCaptcha(){ tsToken = null; try{ if(window.turnstile && tsId!=null) window.turnstile.reset(tsId); }catch(e){} }
  function tokenCaptcha(msg){ if(tsToken) return tsToken; msg.textContent = 'Aguarde a verificação de segurança (o quadro acima) e tente de novo.'; return null; }

  async function entrarComSenha(email, senha, msg){
    const captchaToken = tokenCaptcha(msg); if(!captchaToken) return false;
    const { error } = await sb.auth.signInWithPassword({ email, password:senha, options:{ captchaToken } });
    reiniciarCaptcha();
    if(error){ msg.textContent = /captcha/i.test(error.message||'') ? 'A verificação de segurança falhou. Aguarde o quadro e tente de novo.' : 'E-mail ou senha incorretos.'; return false; }
    return true;
  }

  function telaEntrar(aviso){
    senhaPendente = null;
    telaForm('Página do dono', aviso ? `<span class="erro-msg">${esc(aviso)}</span>` : 'Entre com o e-mail e a senha do estabelecimento (dono) ou com a sua conta de gerente.',
      campo('enEmail','E-mail','email','autocomplete="username" required')+campo('enSenha','Senha','password','autocomplete="current-password" required')+
      '<p class="esq-linha"><button type="button" class="link" id="btEsqueci">Esqueci a senha</button></p>'+captchaHtml(),
      'Entrar', async msg=>{ if(await entrarComSenha(val('enEmail').trim(), val('enSenha'), msg)) seguir(); }, '',
      '<p class="sub" style="text-align:center;margin:12px 0 0"><button type="button" class="link" id="btGerente">Sou gerente: primeiro acesso com código</button></p>');
    montarCaptcha();
    document.getElementById('btGerente').addEventListener('click', telaGerentePrimeiro);
    document.getElementById('btEsqueci').addEventListener('click', ()=>telaEsqueci(val('enEmail').trim()));
  }

  // t234 (14/12/2026, visual C escolhido pelo dono): "Esqueci a senha" com código de 6 números por e-mail, igual à entrada do sistema
  // (core/esqueci-senha.js). Conta com autenticador: a senha nova só é gravada depois do código do aplicativo
  // (o Supabase exige sessão aal2), por isso ela espera em senhaPendente até o seguir() passar pelo telaCodigo.
  const ESQ_DIGITOS = 6;
  let senhaPendente = null;
  function telaEsqueci(email){
    telaForm('Recuperar senha', `Mandamos um código de ${ESQ_DIGITOS} números para o e-mail da conta.`,
      campo('esEmail','E-mail','email','autocomplete="username" required value="'+esc(email||'')+'"')+captchaHtml(),
      'Mandar código', async msg=>{
        const e = val('esEmail').trim();
        const captchaToken = tokenCaptcha(msg); if(!captchaToken) return;
        const { error } = await sb.auth.resetPasswordForEmail(e, { captchaToken });
        reiniciarCaptcha();
        if(error){
          const m = String(error.message||'') + ' ' + String(error.code||'');
          msg.textContent = /rate|limit|seconds/i.test(m) ? 'Muitos pedidos seguidos. Espere alguns minutos e peça de novo.'
            : /captcha/i.test(m) ? 'A verificação de segurança falhou. Aguarde o quadro e tente de novo.' : SEM_REDE;
          return;
        }
        telaEsqCodigo(e);
      }, '', '<p class="sub" style="text-align:center;margin:12px 0 0"><button type="button" class="link" id="btVoltarEnt">‹ Voltar para Entrar</button></p>');
    montarCaptcha();
    document.getElementById('btVoltarEnt').addEventListener('click', ()=>telaEntrar());
  }
  function telaEsqCodigo(email){
    const caixas = Array.from({ length:ESQ_DIGITOS }, (_, i)=>`<input class="esq-dig" inputmode="numeric" autocomplete="${i===0?'one-time-code':'off'}" maxlength="${i===0?ESQ_DIGITOS:1}" aria-label="Número ${i+1} do código">`).join('');
    telaForm('Senha nova', `Código enviado para <strong>${esc(email)}</strong>. Vale por 1 hora. Olhe também o Spam.`,
      `<div class="campo"><span class="esq-rotulo" id="esqCodRotulo">Código do e-mail</span><div class="esq-cod" role="group" aria-labelledby="esqCodRotulo">${caixas}</div></div>`+
      campo('esSenha','Senha nova (8 letras ou mais)','password','autocomplete="new-password" minlength="8" required'),
      'Salvar e entrar', async msg=>{
        const token = Array.from(document.querySelectorAll('.esq-dig')).map(c=>c.value).join('');
        const senha = val('esSenha');
        if(token.length !== ESQ_DIGITOS){ msg.textContent = `Digite os ${ESQ_DIGITOS} números do código que chegou no e-mail.`; return; }
        if(senha.length < 8){ msg.textContent = 'A senha nova precisa ter pelo menos 8 caracteres.'; return; }
        const { data, error } = await sb.auth.verifyOtp({ email, token, type:'recovery' });
        if(error || !data || !data.user){ msg.textContent = 'Código errado ou vencido. Confira os números ou toque em "Mandar de novo".'; return; }
        senhaPendente = senha;
        await seguir(); // t234 (14/12/2026, dono, revisão): com await o formulário fica travado até gravar a senha e abrir
      }, '', '<p class="sub" style="text-align:center;margin:12px 0 0"><button type="button" class="link" id="btDeNovo">Não chegou? Mandar de novo</button></p>');
    document.getElementById('btDeNovo').addEventListener('click', ()=>telaEsqueci(email));
    const cx = Array.from(document.querySelectorAll('.esq-dig'));
    const espalhar = (i, txt)=>{
      const nums = String(txt||'').replace(/\D/g,'').slice(0, ESQ_DIGITOS - i).split('');
      nums.forEach((n, k)=>{ cx[i+k].value = n; });
      if(i + nums.length >= ESQ_DIGITOS) document.getElementById('esSenha').focus(); else cx[i + nums.length].focus();
    };
    cx.forEach((c, i)=>{
      c.addEventListener('input', ()=>{ const v = c.value.replace(/\D/g,''); c.value = ''; if(v) espalhar(i, v); });
      c.addEventListener('keydown', ev=>{ if(ev.key==='Backspace' && !c.value && i>0){ cx[i-1].value = ''; cx[i-1].focus(); ev.preventDefault(); } });
      c.addEventListener('paste', ev=>{ const t = (ev.clipboardData && ev.clipboardData.getData('text')) || ''; if(/\d/.test(t)){ ev.preventDefault(); espalhar(i, t); } });
    });
    cx[0].focus();
  }

  // Gerente: código do dono + nome + e-mail + senha → função "dono" cria a conta; depois entra e cadastra o autenticador.
  function telaGerentePrimeiro(){
    telaForm('Primeiro acesso do gerente', 'Use o código que o dono gerou na página dele (vale por 7 dias e uma vez só).',
      campo('gcCodigo','Código','text','autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX" required')+
      campo('gcNome','Seu nome','text','autocomplete="name" maxlength="60" required')+
      campo('gcEmail','Seu e-mail','email','autocomplete="username" required')+
      campo('gcSenha','Crie uma senha (pelo menos 8 caracteres)','password','autocomplete="new-password" minlength="8" required')+captchaHtml(),
      'Criar acesso', async msg=>{
        if(val('gcSenha').length < 8){ msg.textContent = 'A senha precisa ter pelo menos 8 caracteres.'; return; }
        if(!tsToken){ msg.textContent = 'Aguarde a verificação de segurança (o quadro acima) e tente de novo.'; return; }
        let r, j = {};
        try{
          r = await fetch(SUPABASE_URL + '/functions/v1/dono', { method:'POST', headers:{ 'Content-Type':'application/json', apikey:SUPABASE_ANON_KEY },
            body: JSON.stringify({ codigo:val('gcCodigo'), nome:val('gcNome'), email:val('gcEmail').trim(), senha:val('gcSenha') }) });
          j = await r.json().catch(()=>({}));
        }catch(e){ msg.textContent = SEM_REDE; return; }
        if(!r.ok || !j.ok){ msg.textContent = j.error || SEM_REDE; return; }
        if(await entrarComSenha(val('gcEmail').trim(), val('gcSenha'), msg)) seguir();
      }, '',
      '<p class="sub" style="text-align:center;margin:12px 0 0"><button type="button" class="link" id="btVoltarEntrar">Já tenho conta: entrar</button></p>');
    montarCaptcha();
    document.getElementById('btVoltarEntrar').addEventListener('click', ()=>telaEntrar());
  }

  function telaCodigo(fatorId){
    telaForm('Código do autenticador', 'Digite o código de 6 números do aplicativo autenticador.',
      campo('cdCodigo','Código','text','inputmode="numeric" autocomplete="one-time-code" maxlength="6" required'),
      'Confirmar', async msg=>{
        // 18/12/2026: a conta pode ter mais de um celular ligado; o código vale se bater com qualquer um.
        let error = null;
        for(const id of [].concat(fatorId)){ ({ error } = await sb.auth.mfa.challengeAndVerify({ factorId:id, code:val('cdCodigo').trim() })); if(!error) break; }
        if(error){ msg.textContent = 'Código incorreto. Confira o aplicativo e tente de novo.'; return; }
        seguir();
      }, '', '<p class="sub" style="text-align:center;margin:12px 0 0"><button type="button" class="link" id="btSairCod">Sair</button></p>');
    document.getElementById('btSairCod').addEventListener('click', sair);
  }
  // Obrigatório (sem "Agora não"): mesmo passo a passo de core/dono-mfa.js e da página do escritório.
  async function telaAtivarAutenticador(){
    const { data:lista } = await sb.auth.mfa.listFactors();
    for(const f of ((lista && lista.all)||[]).filter(f=>f.status!=='verified')){ try{ await sb.auth.mfa.unenroll({ factorId:f.id }); }catch(e){} }
    const { data, error } = await sb.auth.mfa.enroll({ factorType:'totp', friendlyName:'Commandah dono '+new Date().toISOString().slice(0,10) });
    if(error) return telaAviso('Não foi possível ligar o autenticador', error.message || SEM_REDE);
    telaForm('Ligue o autenticador', 'Obrigatório para ver o estabelecimento de longe. 1. Instale um aplicativo autenticador (Google Authenticator ou parecido). 2. Adicione uma conta lendo o QR abaixo. 3. Digite o código de 6 números.',
      campo('avCodigo','Código do aplicativo','text','inputmode="numeric" autocomplete="one-time-code" maxlength="6" required'),
      'Ligar', async msg=>{
        const { error:e2 } = await sb.auth.mfa.challengeAndVerify({ factorId:data.id, code:val('avCodigo').trim() });
        if(e2){ msg.textContent = 'Código incorreto. Confira o aplicativo e tente de novo.'; return; }
        seguir();
      },
      `<div id="avQr" class="qr"></div><p class="sub">Sem câmera? Digite esta chave no aplicativo: <code>${esc(data.totp.secret)}</code></p>`);
    const qr = document.getElementById('avQr');
    if(window.QRCode) new window.QRCode(qr, { text:data.totp.uri, width:180, height:180, colorDark:'#24123A', colorLight:'#ffffff' });
    else qr.textContent = 'O QR não carregou; use a chave abaixo.';
  }

  function telaAviso(titulo, texto){
    pararTimer();
    el.innerHTML = `<div class="c entrada"><h1>${esc(titulo)}</h1><p class="sub">${esc(texto)}</p><button type="button" class="bt bt-largo" id="btAvSair">Sair</button></div>`;
    document.getElementById('btAvSair').addEventListener('click', sair);
  }

  // Conta sem estabelecimento (gerente removido, conta de escritório): pode ligar um com o código do dono.
  // Revisão final (t-dono): antes era um beco sem saída.
  function telaSemAcesso(){
    telaForm('Esta conta não tem acesso à página do dono', 'Se um dono gerou um código para você, use-o aqui para ligar o estabelecimento.',
      campo('saCodigo','Código','text','autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX" required')+
      campo('saNome','Seu nome','text','autocomplete="name" maxlength="60" required'),
      'Ligar', async msg=>{
        const { data, error } = await sb.rpc('dono_aceitar_convite', { p_codigo:val('saCodigo'), p_nome:val('saNome') });
        if(error){ msg.textContent = erroConvite(error); return; }
        tenant = data;
        seguir();
      }, '', '<p class="sub" style="text-align:center;margin:12px 0 0"><button type="button" class="link" id="btSairSa">Sair</button></p>');
    document.getElementById('btSairSa').addEventListener('click', sair);
  }
  function erroConvite(error){
    const m = String((error && error.message)||'');
    return m.includes('CONVITE_INVALIDO') ? 'Código inválido, vencido ou já usado.'
      : m.includes('CONTA_DE_ESTABELECIMENTO') ? 'Esta conta é de um estabelecimento e não pode ser usada como gerente.'
      : m.includes('NOME_INVALIDO') ? 'Seu nome precisa ter de 2 a 60 caracteres.'
      : semPermissao(error) ? 'Sessão sem o código do autenticador. Saia e entre de novo.' : SEM_REDE;
  }

  function limparLocal(){
    try{ Object.keys(localStorage).filter(k=>k.startsWith(CHAVE_ULTIMO) || k===CHAVE_TENANT).forEach(k=>localStorage.removeItem(k)); }catch(e){}
  }
  async function sair(){ pararTimer(); limparLocal(); try{ await sb.auth.signOut({ scope:'local' }); }catch(e){} location.replace(location.pathname); }
  // Acesso tirado (gerente removido, sessão sem aal2): sai e volta para a entrada com o motivo.
  async function perdeuAcesso(){
    pararTimer(); limparLocal(); dados = null;
    try{ await sb.auth.signOut({ scope:'local' }); }catch(e){}
    telaEntrar('Seu acesso a este estabelecimento terminou. Entre de novo ou fale com o dono.');
  }

  // ---------- decidir para onde ir ----------
  async function seguir(){
    let s;
    try{ ({ data:s } = await sb.auth.getSession()); }catch(e){ s = null; }
    if(!s || !s.session) return telaEntrar();
    let nivel = null;
    try{ ({ data:nivel } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()); }catch(e){}
    if(!nivel) return abrirSemRede();
    const aal2 = nivel.currentLevel === 'aal2';
    if(!aal2 && nivel.nextLevel === 'aal2'){
      const { data:lista } = await sb.auth.mfa.listFactors();
      const fs = ((lista && lista.totp)||[]).filter(x=>x.status==='verified').map(x=>x.id);
      if(fs.length) return telaCodigo(fs);
    }
    // t234 (14/12/2026, dono): senha nova do "Esqueci a senha", gravada só agora (depois do código do autenticador, se a conta tiver).
    if(senhaPendente){
      const nova = senhaPendente; senhaPendente = null;
      let erroSenha;
      try{ ({ error:erroSenha } = await sb.auth.updateUser({ password:nova })); }catch(e){ erroSenha = e || { message:'' }; }
      if(erroSenha){
        const m = String(erroSenha.message||'') + ' ' + String(erroSenha.code||'');
        try{ await sb.auth.signOut(); }catch(e){}
        return telaEntrar(/different|same_password/i.test(m) ? 'A senha nova precisa ser diferente da antiga. Toque em "Esqueci a senha" e escolha outra.'
          : 'Não foi possível trocar a senha. Toque em "Esqueci a senha" e peça outro código.');
      }
    }
    const { data, error } = await sb.rpc('dono_eu');
    if(error) return abrirSemRede();
    eu = data || { estabelecimentos:[] };
    // Dono sem autenticador entra direto (decisão do dono, 10/12: ligar o autenticador na conta dona
    // derrubaria os aparelhos). Gerente sempre com autenticador: sem aal2, só os estabelecimentos de dono.
    if(!aal2){
      eu.estabelecimentos = eu.estabelecimentos.filter(e=>e.papel==='dono');
      if(!eu.estabelecimentos.length) return telaAtivarAutenticador();
    }
    if(!eu.estabelecimentos.length) return telaSemAcesso();
    let salvo = ''; try{ salvo = localStorage.getItem(CHAVE_TENANT) || ''; }catch(e){}
    const quer = tenant || salvo;
    tenant = eu.estabelecimentos.some(e=>e.tenant===quer) ? quer : eu.estabelecimentos[0].tenant;
    abrirPainel();
  }
  // Sem internet ao abrir: mostra os últimos números guardados, se houver.
  function abrirSemRede(){
    let salvo = ''; try{ salvo = localStorage.getItem(CHAVE_TENANT) || ''; }catch(e){}
    const u = lerUltimo(salvo);
    if(!u) return telaAviso('Sem internet', SEM_REDE);
    tenant = salvo; dados = u.dados; lidoEm = new Date(u.em); semRede = true;
    eu = eu || { estabelecimentos:[{ tenant:salvo, nome:u.dados.nome, papel:u.papel||'' }] };
    pintar(); iniciarTimer();
  }
  function lerUltimo(t){
    if(!t) return null;
    try{ const u = JSON.parse(localStorage.getItem(CHAVE_ULTIMO + t) || 'null'); return u && u.dados ? u : null; }catch(e){ return null; }
  }

  // ---------- painel ----------
  function abrirPainel(){
    try{ localStorage.setItem(CHAVE_TENANT, tenant); }catch(e){}
    const u = lerUltimo(tenant);
    if(u){ dados = u.dados; lidoEm = new Date(u.em); semRede = false; pintar(); }
    else { dados = null; el.innerHTML = '<p class="vazio">Carregando os números…</p>'; }
    ler();
    iniciarTimer();
  }
  async function ler(){
    if(lendo || !tenant) return;
    lendo = true;
    try{
      const { data, error } = await sb.rpc('dono_resumo', { p_tenant:tenant });
      if(error){
        if(semPermissao(error)) return perdeuAcesso();
        throw error;
      }
      dados = data; lidoEm = new Date(); semRede = false;
      try{ localStorage.setItem(CHAVE_ULTIMO + tenant, JSON.stringify({ dados:data, em:lidoEm.toISOString(), papel:papel() })); }catch(e){}
    }catch(e){
      semRede = true;
    }finally{
      lendo = false;
    }
    if(document.getElementById('folha')) return; // folha aberta: não troca a tela por baixo
    if(dados){ pintar(); return; }
    el.innerHTML = `<div class="c"><p class="t">Sem internet</p><p class="s">${esc(SEM_REDE)}</p><button type="button" class="bt" id="btDeNovo">Tentar de novo</button></div>`;
    document.getElementById('btDeNovo').addEventListener('click', ler);
  }
  function pararTimer(){ if(timer){ clearInterval(timer); timer = null; } }
  function iniciarTimer(){
    pararTimer();
    timer = setInterval(()=>{ if(document.visibilityState === 'visible') ler(); }, 60000);
  }
  document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState === 'visible' && timer) ler(); });

  function cabecalho(){
    const d = dados ? dataDoDia(dados.dia) : new Date();
    const dia = DIAS[d.getDay()];
    const data = d.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' });
    const hh = lidoEm ? hora(lidoEm) : '--:--';
    return `<div class="cab">
      <div><div class="cab-data">${esc(dia.charAt(0).toUpperCase()+dia.slice(1))}, ${esc(data)} · atualizado ${esc(hh)}</div><div class="cab-nome">${esc(dados ? dados.nome : '')}</div></div>
      <button type="button" class="bt-menu" id="btMenu" aria-label="Menu" aria-expanded="false"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
      <div class="menu" id="menu" hidden>
        ${eu && eu.estabelecimentos.length > 1 ? '<button type="button" data-acao="trocar">Trocar de estabelecimento</button>' : ''}
        ${papel()==='gerente' ? '<button type="button" data-acao="ligar">Ligar outro estabelecimento</button>' : ''}
        <button type="button" data-acao="sair">Sair</button>
      </div>
    </div>`;
  }

  function cartaoVendido(r){
    const v = num(r.vendido), o = num(r.ontemNestaHora);
    let variacao;
    if(o > 0){ const p = Math.round((v - o) / o * 100); variacao = `${p >= 0 ? '+' : '−'}${Math.abs(p)}% sobre ontem nesta hora (${fmt(o)})`; }
    else variacao = `Ontem nesta hora: ${fmt(o)}`;
    return `<div class="c c-vendido">
      <div class="rot">Vendido hoje, até agora</div>
      <div class="grande">${fmt(v)}</div>
      <div class="var">${esc(variacao)}</div>
      <div class="trio">
        <div><div class="rot">Pedidos</div><strong>${num(r.pedidos)}</strong></div>
        <div><div class="rot">Ticket médio</div><strong>${fmtCurto(r.ticket)}</strong></div>
        <div><div class="rot">Abertas agora</div><strong>${num(r.abertas && r.abertas.qtd)} · ${fmtCurto(r.abertas && r.abertas.valor)}</strong></div>
      </div>
    </div>`;
  }

  function cartaoAtencao(a){
    const ca = a.cancelamentos || { qtd:0 }, de = a.descontos || { qtd:0 }, es = a.estornos || { qtd:0 }, di = a.caixasComDiferenca || [];
    const n = num(ca.qtd) + num(de.qtd) + num(es.qtd) + di.length;
    if(!n) return `<div class="c"><p class="t">Pontos de atenção</p><p class="s miudo" style="margin:0">Nada fora do normal hoje.</p></div>`;
    let h = `<div class="c c-atencao"><p class="t">Pontos de atenção · ${n}</p>`;
    if(num(ca.qtd)){
      h += `<div class="l"><span>${esc(plural(num(ca.qtd), 'cancelamento', 'cancelamentos'))}</span><strong>${fmt(ca.valor)}</strong></div>`;
      const quem = (ca.porPessoa||[]).map(p=>`${p.nome} ${p.qtd}`).join(' · ');
      const u = ca.ultimo;
      const ult = u ? `último ${u.hora}, ${u.produto}${u.onde ? ' ' + u.onde.charAt(0).toLowerCase() + u.onde.slice(1) : ''}` : '';
      h += `<div class="s miudo">${esc([quem, ult].filter(Boolean).join(' · '))}</div>`;
    }
    if(num(de.qtd)) h += `<div class="l"><span>${esc(plural(num(de.qtd), 'desconto', 'descontos'))}</span><strong>${fmt(de.valor)}</strong></div>`;
    if(num(es.qtd)) h += `<div class="l"><span>${esc(plural(num(es.qtd), 'estorno', 'estornos'))}</span><strong>${fmt(es.valor)}</strong></div>`;
    di.forEach(x=>{
      h += `<div class="l"><span>${esc(x.caixa)} fechou ${esc(diaHoraIso(x.fechadoEm))} com diferença${x.fechadoPor ? ' (' + esc(x.fechadoPor) + ')' : ''}</span><strong class="neg">${num(x.diferenca) < 0 ? '−' : '+'}${fmt(Math.abs(num(x.diferenca)))}</strong></div>`;
    });
    return h + '</div>';
  }

  function cartaoCaixa(r){
    let h = '<div class="c"><p class="t">Caixa</p>';
    const cx = r.caixas || [];
    if(!cx.length) h += '<div class="l"><span class="s">Nenhum caixa aberto agora</span><span></span></div>';
    cx.forEach((c, i)=>{
      if(i) h += '<hr class="sep">';
      h += `<div class="l"><span>${esc(c.nome)} · aberto ${esc(horaIso(c.abertoEm))}${c.abertoPor ? ' por ' + esc(c.abertoPor) : ''}</span><span class="aberto">Aberto</span></div>`;
      h += `<div class="l"><span class="s">Dinheiro esperado na gaveta</span><strong>${fmt(c.esperadoDinheiro)}</strong></div>`;
    });
    const sg = r.sangrias || { qtd:0, valor:0 };
    h += `<div class="l"><span class="s">Sangrias hoje (${num(sg.qtd)})</span><strong>${fmt(sg.valor)}</strong></div>`;
    if(r.cofre != null) h += `<div class="l"><span class="s">Cofre</span><strong>${fmt(r.cofre)}</strong></div>`;
    return h + '</div>';
  }

  function cartaoFormas(r){
    let h = '<div class="c"><p class="t">Formas de pagamento</p>';
    const f = r.formas || [];
    if(!f.length) h += '<p class="s miudo" style="margin:0">Nenhuma venda fechada hoje.</p>';
    f.forEach(x=>{ h += `<div class="l"><span>${esc(x.nome)}</span><strong>${fmt(x.valor)}</strong></div>`; });
    const fr = r.fiadoRecebido || {};
    if(num(fr.fiado) || num(fr.salario)) h += '<hr class="sep">';
    if(num(fr.fiado)) h += `<div class="l"><span class="s">Recebido de fiado</span><strong>${fmt(fr.fiado)}</strong></div>`;
    if(num(fr.salario)) h += `<div class="l"><span class="s">Descontado do salário</span><strong>${fmt(fr.salario)}</strong></div>`;
    return h + '</div>';
  }

  const linhaItem = (x, i) => `<div class="l"><span>${i + 1}. ${esc(x.nome)}</span><span class="s">${esc(fmtQtd(x.qtd))} · ${esc(fmtCurto(x.valor))}</span></div>`;
  function cartaoMaisVendidos(r){
    const m = r.maisVendidos || [];
    let h = '<div class="c"><p class="t">Mais vendidos hoje</p>';
    if(!m.length) return h + '<p class="s miudo" style="margin:0">Nenhum item vendido hoje.</p></div>';
    h += m.map(linhaItem).join('');
    return h + '<button type="button" class="bt bt-roxo-txt" id="btTodos">Ver todos</button></div>';
  }

  function cartaoGarcom(r){
    const g = r.porGarcom || [];
    let h = '<div class="c"><p class="t">Por garçom</p>';
    if(!g.length) return h + '<p class="s miudo" style="margin:0">Nenhuma venda fechada hoje.</p></div>';
    return h + g.map(x=>`<div class="l"><span>${esc(x.nome)}</span><strong>${fmt(x.valor)}</strong></div>`).join('') + '</div>';
  }

  function cartaoSemana(r){
    const s = r.semana || [];
    const max = Math.max(1, ...s.map(x=>num(x.valor)));
    const barras = s.map((x, i)=>{
      const hoje = i === s.length - 1;
      const rot = hoje ? 'hoje' : DIAS_CURTO[dataDoDia(x.dia).getDay()];
      const alt = Math.round(num(x.valor) / max * 100);
      return `<div class="barra${hoje ? ' hoje' : ''}"><i style="height:${alt}%" title="${esc(fmt(x.valor))}"></i><span>${rot}</span></div>`;
    }).join('');
    return `<div class="c"><p class="t">Últimos 7 dias</p>
      <div class="barras" role="img" aria-label="${esc(s.map(x=>x.dia.slice(8,10)+'/'+x.dia.slice(5,7)+': '+fmt(x.valor)).join('; '))}">${barras}</div>
      <div class="l"><span class="s">Mês até hoje</span><strong>${fmt(r.mes)}</strong></div></div>`;
  }

  function pintar(){
    if(!dados) return;
    const r = dados;
    el.innerHTML = cabecalho()
      + (semRede && lidoEm ? `<div class="faixa" role="status">Sem internet — números de ${esc(hora(lidoEm))}</div>` : '')
      + cartaoVendido(r) + cartaoAtencao(r.atencao || {}) + cartaoCaixa(r) + cartaoFormas(r)
      + cartaoMaisVendidos(r) + cartaoGarcom(r) + cartaoSemana(r)
      + (papel()==='dono' ? '<button type="button" class="bt" id="btAcessos">Pessoas com acesso</button>' : '');
    ligarCabecalho();
    const t = document.getElementById('btTodos'); if(t) t.addEventListener('click', folhaTodos);
    const a = document.getElementById('btAcessos'); if(a) a.addEventListener('click', folhaAcessos);
  }

  function ligarCabecalho(){
    const bt = document.getElementById('btMenu'), menu = document.getElementById('menu');
    bt.addEventListener('click', ()=>{ menu.hidden = !menu.hidden; bt.setAttribute('aria-expanded', String(!menu.hidden)); });
    menu.addEventListener('click', ev=>{
      const b = ev.target.closest('button'); if(!b) return;
      menu.hidden = true;
      if(b.dataset.acao === 'sair') sair();
      else if(b.dataset.acao === 'trocar') folhaTrocar();
      else if(b.dataset.acao === 'ligar') folhaLigar();
    });
  }

  // ---------- folhas (telas por cima do painel) ----------
  function folha(titulo, corpo){
    el.innerHTML = `<div class="c" id="folha"><div class="cab-folha"><button type="button" class="voltar" id="btVoltar" aria-label="Voltar">←</button><p class="t">${esc(titulo)}</p></div>${corpo}</div>`;
    document.getElementById('btVoltar').addEventListener('click', fecharFolha);
    el.focus();
  }
  function fecharFolha(){ if(dados) pintar(); ler(); }

  async function folhaTodos(){
    folha('Mais vendidos hoje', '<p class="vazio">Carregando…</p>');
    const { data, error } = await sb.rpc('dono_mais_vendidos', { p_tenant:tenant });
    if(!document.getElementById('folha')) return;
    if(error){ if(semPermissao(error)) return perdeuAcesso(); return folha('Mais vendidos hoje', `<p class="erro-msg">${esc(SEM_REDE)}</p>`); }
    folha('Mais vendidos hoje', (data||[]).length ? data.map(linhaItem).join('') : '<p class="s">Nenhum item vendido hoje.</p>');
  }

  function folhaTrocar(){
    folha('Trocar de estabelecimento', eu.estabelecimentos.map(e=>
      `<button type="button" class="bt bt-largo" data-tenant="${esc(e.tenant)}"${e.tenant===tenant ? ' aria-current="true"' : ''}>${esc(e.nome)}${e.papel==='gerente' ? ' (gerente)' : ''}</button>`).join(''));
    document.getElementById('folha').addEventListener('click', ev=>{
      const b = ev.target.closest('button[data-tenant]'); if(!b) return;
      tenant = b.dataset.tenant; abrirPainel();
    });
  }

  function folhaLigar(){
    folha('Ligar outro estabelecimento', `<p class="s miudo">Cole o código que o dono do outro estabelecimento gerou para você.</p>
      <form id="fLigar">${campo('lgCodigo','Código','text','autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX" required')}
      <button type="submit" class="bt bt-pri bt-largo">Ligar</button><p class="msg erro-msg" id="msgLigar" role="alert"></p></form>`);
    document.getElementById('fLigar').addEventListener('submit', async ev=>{
      ev.preventDefault();
      const msg = document.getElementById('msgLigar'); msg.textContent = '';
      const { data, error } = await sb.rpc('dono_aceitar_convite', { p_codigo:val('lgCodigo') });
      if(error){ msg.textContent = erroConvite(error); return; }
      tenant = data;
      const r = await sb.rpc('dono_eu'); if(!r.error && r.data) eu = r.data;
      abrirPainel();
    });
  }

  // Pessoas com acesso (só o dono): gerentes, código para um gerente novo e a virada do dia.
  async function folhaAcessos(){
    folha('Pessoas com acesso', '<p class="vazio">Carregando…</p>');
    const { data, error } = await sb.rpc('dono_acessos_listar', { p_tenant:tenant });
    if(!document.getElementById('folha')) return;
    if(error){ if(semPermissao(error)) return perdeuAcesso(); return folha('Pessoas com acesso', `<p class="erro-msg">${esc(SEM_REDE)}</p>`); }
    const lista = data || [];
    const virada = dados ? num(dados.virada) : 5;
    const opcoes = Array.from({ length:24 }, (_, h)=>`<option value="${h}"${h===virada ? ' selected' : ''}>${String(h).padStart(2,'0')}:00</option>`).join('');
    folha('Pessoas com acesso',
      `<p class="s miudo" style="margin:0">Gerentes veem o mesmo que você, só para olhar. Cada um entra com a própria conta e o autenticador.</p>
      <div>${lista.length ? lista.map(p=>`<div class="pessoa"><div><strong>${esc(p.nome)}</strong><div class="s">${esc(p.email||'')} · desde ${esc(new Date(p.criado_em).toLocaleDateString('pt-BR'))}</div></div>
        <button type="button" class="bt bt-perigo" data-remover="${esc(p.id)}" data-nome="${esc(p.nome)}">Remover</button></div>`).join('')
        : '<p class="s">Ninguém além de você.</p>'}</div>
      <p class="msg erro-msg" id="msgAcessos" role="alert"></p>
      <button type="button" class="bt bt-pri bt-largo" id="btGerar">Gerar código para um gerente</button>
      <div id="novoCodigo"></div>
      <hr class="sep">
      <div class="campo"><label for="selVirada">O dia vira às</label><select id="selVirada">${opcoes}</select></div>
      <p class="s miudo" style="margin:0">Vendas antes desta hora contam no dia anterior (a noite do bar não parte à meia-noite). Vale só para esta página.</p>`);
    const f = document.getElementById('folha'), msg = document.getElementById('msgAcessos');
    f.addEventListener('click', async ev=>{
      const b = ev.target.closest('button[data-remover]'); if(!b) return;
      if(b.dataset.confirmar !== '1'){ b.dataset.confirmar = '1'; b.textContent = 'Confirmar remoção'; return; }
      b.disabled = true;
      const { error:e } = await sb.rpc('dono_acesso_remover', { p_tenant:tenant, p_id:b.dataset.remover });
      if(e){ b.disabled = false; msg.textContent = semPermissao(e) ? 'Sem permissão.' : SEM_REDE; return; }
      folhaAcessos();
    });
    document.getElementById('btGerar').addEventListener('click', async ev=>{
      const bt = ev.currentTarget; bt.disabled = true; msg.textContent = '';
      const { data:cod, error:e } = await sb.rpc('dono_convite_gerar', { p_tenant:tenant });
      bt.disabled = false;
      if(e){ msg.textContent = semPermissao(e) ? 'Sem permissão.' : SEM_REDE; return; }
      const texto = `Entre em app.commandah.com.br/dono, toque em "Sou gerente" e use o código ${cod}. Vale por 7 dias.`;
      document.getElementById('novoCodigo').innerHTML = `<div class="codigo">${esc(cod)}</div><p class="texto-pronto">${esc(texto)}</p>
        <button type="button" class="bt bt-largo" id="btCopiar">Copiar mensagem</button><p class="s miudo">Gerar outro código cancela este, se ainda não foi usado.</p>`;
      document.getElementById('btCopiar').addEventListener('click', async e2=>{
        try{ await navigator.clipboard.writeText(texto); e2.currentTarget.textContent = 'Copiado'; }catch(x){ e2.currentTarget.textContent = 'Não deu para copiar: selecione o texto'; }
      });
    });
    document.getElementById('selVirada').addEventListener('change', async ev=>{
      const h = Number(ev.currentTarget.value);
      const { error:e } = await sb.rpc('dono_virada_definir', { p_tenant:tenant, p_hora:h });
      if(e){ msg.textContent = SEM_REDE; return; }
      msg.classList.replace('erro-msg', 'ok-msg'); msg.textContent = 'Pronto: o dia agora vira às ' + String(h).padStart(2,'0') + ':00.';
      if(dados) dados.virada = h;
    });
  }

  async function iniciar(){
    if(!window.supabase || typeof window.supabase.createClient!=='function') return abrirSemRede();
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth:{ storageKey:'commandah-dono-auth', detectSessionInUrl:false, persistSession:true } });
    seguir();
  }
  iniciar();
})();
