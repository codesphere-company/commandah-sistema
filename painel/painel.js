/* ============ PAINEL DA EQUIPE: MOTOR ============ */
/* 05/12/2026 (pedido do dono): tudo sobre os clientes num lugar só, fora do sistema dos estabelecimentos.
   Tem entrada própria (conta da equipe, contato@commandah.com.br), com sessão separada da do sistema. Quem decide o acesso é o banco: as RPCs conferem equipe_commandah e a
   verificação em duas etapas (aal2). Assinatura só para ver nesta versão ("só ver por enquanto"). */
(function(){
  'use strict';
  const SUPABASE_URL = 'https://ezfoymdesmarpunmixbs.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_m56iV0j3aIHlj_jth44jyw_CIw7CmyG';
  const TURNSTILE_SITE_KEY = '0x4AAAAAAFTbsXihCdq8uC0z'; // o mesmo do sistema: o Supabase Auth exige captcha em entrar e recuperar senha
  const PLANOS = {
    balcao:{ nome:'Balcão', preco:'R$ 149/mês', desc:'Lanchonete, 1 caixa, sem NFC-e' },
    salao:{ nome:'Salão', preco:'R$ 299/mês', desc:'Garçom, cozinha, estoque, financeiro, NFC-e' },
    clube:{ nome:'Clube', preco:'R$ 499/mês', desc:'Salão + fiado com cotas, dependentes e cobrança' },
  };
  const el = document.getElementById('conteudo');
  const abas = document.getElementById('abas');
  let sb = null, clientes = [], convites = [], ordem = { campo:'entrada', sobe:false }, aba = 'clientes';

  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const data = v => v ? new Date(v).toLocaleDateString('pt-BR') : '—';
  const dataHora = v => v ? new Date(v).toLocaleString('pt-BR', { dateStyle:'short', timeStyle:'short' }) : '—';
  const nomePlano = p => (PLANOS[p] && PLANOS[p].nome) || (p==='isento' ? 'Isento' : p==='teste' ? 'Teste' : p || '—');
  const SELO_SITUACAO = { ativa:'ok', isento:'roxo', teste:'aviso', atrasada:'aviso', suspensa:'erro', cancelada:'erro' };
  const seloSituacao = s => `<span class="selo ${SELO_SITUACAO[s]||''}">${esc(s||'sem assinatura')}</span>`;

  function aviso(titulo, texto, link){
    abas.hidden = true;
    el.innerHTML = `<div class="cartao aviso-centro"><h1>${esc(titulo)}</h1><p class="sub">${esc(texto)}</p>${link?`<a class="bt bt-pri bt-link" href="${esc(link.href)}">${esc(link.rotulo)}</a>`:''}</div>`;
  }

  // Implantação: quantos passos o cliente marcou/concluiu. A conferência automática (produtos, vendas...)
  // só existe dentro do sistema do cliente; aqui conta o que ficou gravado.
  function implantacaoTexto(c){
    const pp = c.primeiros_passos || {};
    if(pp.concluidoEm) return { txt:'Concluída', cls:'ok' };
    if(!c.atendimento) return c.plano==='isento'||c.plano==='teste'||!c.plano ? { txt:'Conta anterior', cls:'' } : { txt:'Não começou', cls:'erro' };
    const feitos = Object.values(pp.feitos||{}).filter(Boolean).length;
    return { txt:'Em andamento'+(feitos?` (${feitos} ${feitos===1?'passo feito':'passos feitos'})`:''), cls:'aviso' };
  }

  async function carregarClientes(){
    const { data:d, error } = await sb.rpc('painel_clientes');
    if(error) throw error;
    clientes = d || [];
  }
  async function carregarConvites(){
    const { data:d, error } = await sb.rpc('convites_recentes');
    if(error) throw error;
    convites = d || [];
  }

  const COLUNAS = [
    ['nome','Estabelecimento'], ['plano','Plano'], ['situacao','Situação'], ['vence_em','Vence'], ['entrada','Entrada'],
    ['ultimo_uso','Último uso'], ['vendas_30d','Vendas 30 dias'], ['implantacao','Implantação'],
  ];
  function valorOrdem(c, campo){
    if(campo==='implantacao') return implantacaoTexto(c).txt;
    const v = c[campo];
    if(campo==='vendas_30d') return Number(v)||0;
    return v==null ? '' : String(v).toLowerCase();
  }
  function telaClientes(){
    const lista = clientes.slice().sort((a,b)=>{
      const x = valorOrdem(a, ordem.campo), y = valorOrdem(b, ordem.campo);
      return (x<y?-1:x>y?1:0) * (ordem.sobe?1:-1);
    });
    const ativos = clientes.filter(c=>c.situacao==='ativa').length;
    const teste = clientes.filter(c=>c.situacao==='teste').length;
    const implantando = clientes.filter(c=>{ const k = implantacaoTexto(c).cls; return k==='aviso'||k==='erro'; }).length;
    el.innerHTML = `<h1>Clientes</h1><p class="sub">Todos os estabelecimentos. Clique numa linha para ver a ficha.</p>
      <div class="resumo">
        <div class="cartao"><b>${clientes.length}</b><small>estabelecimentos</small></div>
        <div class="cartao"><b>${ativos}</b><small>assinatura ativa</small></div>
        <div class="cartao"><b>${teste}</b><small>em teste</small></div>
        <div class="cartao"><b>${implantando}</b><small>implantação pendente</small></div>
      </div>
      <div class="cartao tabela-rolagem"><table>
        <thead><tr>${COLUNAS.map(([k,r])=>`<th${k==='vendas_30d'?' class="num"':''} aria-sort="${ordem.campo===k?(ordem.sobe?'ascending':'descending'):'none'}"><button type="button" data-ordem="${k}">${esc(r)}${ordem.campo===k?(ordem.sobe?' ▲':' ▼'):''}</button></th>`).join('')}</tr></thead>
        <tbody>${lista.map(c=>{ const im = implantacaoTexto(c); return `<tr data-tenant="${esc(c.tenant_id)}" tabindex="0">
          <td><b>${esc(c.nome)}</b>${c.responsavel?`<br><small class="vazio">${esc(c.responsavel)}</small>`:''}</td>
          <td>${esc(nomePlano(c.plano))}</td><td>${seloSituacao(c.situacao)}</td><td>${data(c.vence_em)}</td><td>${data(c.entrada)}</td>
          <td>${dataHora(c.ultimo_uso)}</td><td class="num">${Number(c.vendas_30d)||0}</td><td><span class="selo ${im.cls}">${esc(im.txt)}</span></td></tr>`; }).join('')
          || `<tr><td colspan="8" class="vazio">Nenhum estabelecimento.</td></tr>`}</tbody>
      </table></div>`;
  }

  function telaFicha(tenant){
    const c = clientes.find(x=>x.tenant_id===tenant); if(!c) return telaClientes();
    const im = implantacaoTexto(c), imp = c.implantacao || {}, at = c.atendimento || {};
    const rec = imp.recebe, cli = imp.cliente;
    const sim = v => v ? 'Sim' : 'Não';
    const seus = convites.filter(v=>v.tenant_id===tenant);
    el.innerHTML = `<button type="button" class="voltar" data-voltar>‹ Voltar para Clientes</button>
      <h1>${esc(c.nome)}</h1><p class="sub">${esc(c.tenant_id)} · entrou em ${data(c.entrada)}</p>
      <div class="grade2">
        <div>
          <div class="cartao"><h2 class="tit-cartao">Assinatura</h2>
            <p>Plano <b>${esc(nomePlano(c.plano))}</b> · ${seloSituacao(c.situacao)} · vence em ${data(c.vence_em)}</p>
            <p class="vazio sem-margem">Só para ver nesta versão. Mudanças de assinatura ainda são feitas pela equipe no banco.</p></div>
          <div class="cartao"><h2 class="tit-cartao">Contato</h2>
            <form id="formContato">
              <div class="campo"><label for="ctResp">Responsável</label><input id="ctResp" maxlength="120" value="${esc(c.responsavel||'')}"></div>
              <div class="campo"><label for="ctTel">Telefone</label><input id="ctTel" maxlength="40" inputmode="tel" value="${esc(c.telefone||'')}"></div>
              <div class="campo"><label for="ctObs">Observações</label><textarea id="ctObs" maxlength="2000">${esc(c.obs||'')}</textarea></div>
              <button type="submit" class="bt bt-pri" id="ctSalvar">Salvar contato</button><p class="msg" id="ctMsg" role="status"></p>
            </form></div>
        </div>
        <div>
          <div class="cartao"><h2 class="tit-cartao">Uso</h2>
            <p>Último uso: <b>${dataHora(c.ultimo_uso)}</b><br>Vendas nos últimos 30 dias: <b>${Number(c.vendas_30d)||0}</b></p></div>
          <div class="cartao"><h2 class="tit-cartao">Implantação <span class="selo ${im.cls}">${esc(im.txt)}</span></h2>
            ${c.atendimento ? `<ul class="passos">
              <li>Atendimento: ${[at.socios&&'sócios', at.mesas&&(at.qtdMesas+' mesas'), at.balcao&&'balcão com ficha'].filter(Boolean).map(esc).join(', ')||'—'}</li>
              <li>Formas de pagamento: ${rec ? (Array.isArray(rec.formas) ? esc(rec.formas.join(', ')) : '—') : 'pulou'}</li>
              <li>Maquininha TEF: ${rec ? sim(rec.tef) : 'pulou'} · Nota fiscal: ${rec ? sim(rec.nfce) : 'pulou'}</li>
              <li>WhatsApp: ${cli ? sim(cli.whatsapp) : 'pulou'} · Cardápio digital: ${cli ? sim(cli.cardapio) : 'pulou'}${cli && cli.cobrancaFiado ? ' · Cobrança do fiado: Sim' : ''}</li>
              <li>Passos marcados como feitos: ${esc(Object.keys((c.primeiros_passos||{}).feitos||{}).join(', ')||'nenhum')}</li>
            </ul>` : '<p class="vazio">Ainda não respondeu o primeiro acesso.</p>'}</div>
          <div class="cartao"><h2 class="tit-cartao">Convites usados</h2>
            ${seus.length ? `<ul class="passos">${seus.map(v=>`<li>•••• ${esc(v.final)} · ${esc(nomePlano(v.plano))} · usado em ${dataHora(v.usado_em)}</li>`).join('')}</ul>` : '<p class="vazio">Nenhum (conta criada antes dos convites).</p>'}</div>
        </div>
      </div>`;
    document.getElementById('formContato').addEventListener('submit', async ev=>{
      ev.preventDefault();
      const bt = document.getElementById('ctSalvar'), msg = document.getElementById('ctMsg');
      bt.disabled = true; msg.textContent = 'Salvando…';
      const val = id => document.getElementById(id).value;
  // Captcha (Cloudflare Turnstile): o token vale uma vez; depois de usar, o widget é reiniciado.
  let tsId = null, tsToken = null;
  function captchaHtml(){ return '<div id="tsBox" class="ts-box"></div>'; }
  function montarCaptcha(tentativas){
    tsToken = null; tsId = null;
    if(!window.turnstile){ if((tentativas||0) < 40) setTimeout(()=>montarCaptcha((tentativas||0)+1), 250); return; }
    const box = document.getElementById('tsBox'); if(!box) return;
    tsId = window.turnstile.render(box, { sitekey:TURNSTILE_SITE_KEY, callback:t=>{ tsToken = t; }, 'expired-callback':()=>{ tsToken = null; }, 'error-callback':()=>{ tsToken = null; } });
  }
  function reiniciarCaptcha(){ tsToken = null; try{ if(window.turnstile && tsId!=null) window.turnstile.reset(tsId); }catch(e){} }
  function tokenCaptcha(msg){ if(tsToken) return tsToken; msg.textContent = 'Aguarde a verificação de segurança (o quadro acima) e tente de novo.'; return null; }
      const { error } = await sb.rpc('painel_salvar_contato', { p_tenant:tenant, p_responsavel:val('ctResp'), p_telefone:val('ctTel'), p_obs:val('ctObs') });
      bt.disabled = false;
      if(error){ msg.textContent = 'Não foi possível salvar: '+error.message; return; }
      Object.assign(c, { responsavel:val('ctResp').trim()||null, telefone:val('ctTel').trim()||null, obs:val('ctObs').trim()||null });
      msg.textContent = 'Contato salvo.';
    });
  }

  function situacaoConvite(v){
    if(v.cancelado_em) return ['cancelado','erro'];
    if(v.usado_em) return ['usado','ok'];
    if(new Date(v.vence_em) < new Date()) return ['vencido','aviso'];
    return ['aberto','roxo'];
  }
  function mensagemConvite(codigo, plano){
    return `Olá! Seu acesso ao Commandah (plano ${nomePlano(plano)}) está pronto.\n1. Abra https://commandah.com.br\n2. Preencha e-mail, senha, o código e o nome do estabelecimento e toque em "Criar novo estabelecimento"\n3. Código de convite: ${codigo}\nO código vale 30 dias.`;
  }
  function telaConvites(novo){
    el.innerHTML = `<h1>Convites</h1><p class="sub">Gere o código para o cliente criar o estabelecimento. Vale 30 dias e só pode ser usado uma vez.</p>
      <div class="cartao">
        <form id="formConvite">
          <div class="planos" role="radiogroup" aria-label="Plano">${Object.entries(PLANOS).map(([k,p],i)=>`<label class="plano"><input type="radio" name="plano" value="${k}"${i===1?' checked':''}><b>${esc(p.nome)}</b><span class="preco">${esc(p.preco)}</span><small>${esc(p.desc)}</small></label>`).join('')}</div>
          <div class="campo campo-curto"><label for="cvObs">Nome do cliente</label><input id="cvObs" maxlength="120" placeholder="Ex.: Bar do Zé (João)"></div>
          <button type="submit" class="bt bt-pri" id="cvGerar">Gerar convite</button><p class="msg" id="cvMsg" role="status"></p>
        </form>
        ${novo ? `<hr class="divisor"><p class="sem-margem">Código do convite (aparece só agora):</p>
          <div class="codigo">${esc(novo.codigo)}</div>
          <button type="button" class="bt bt-pri" id="cvCopiar">Copiar mensagem</button> <span class="msg" id="cvCopiado" role="status"></span>` : ''}
      </div>
      <div class="cartao tabela-rolagem"><h2 class="tit-cartao">Convites recentes</h2><table>
        <thead><tr><th>Código</th><th>Plano</th><th>Cliente</th><th>Criado</th><th>Vence</th><th>Situação</th><th>Estabelecimento</th></tr></thead>
        <tbody>${convites.map(v=>{ const [s,cls] = situacaoConvite(v); const t = clientes.find(c=>c.tenant_id===v.tenant_id);
          return `<tr><td>•••• ${esc(v.final)}</td><td>${esc(nomePlano(v.plano))}</td><td>${esc(v.obs||'—')}</td><td>${data(v.criado_em)}</td><td>${data(v.vence_em)}</td><td><span class="selo ${cls}">${s}</span></td><td>${esc(t ? t.nome : (v.tenant_id||'—'))}</td></tr>`; }).join('')
          || '<tr><td colspan="7" class="vazio">Nenhum convite ainda.</td></tr>'}</tbody></table></div>`;
    let gerando = false;
    document.getElementById('formConvite').addEventListener('submit', async ev=>{
      ev.preventDefault();
      if(gerando) return; gerando = true;
      const bt = document.getElementById('cvGerar'), msg = document.getElementById('cvMsg');
      const plano = (document.querySelector('input[name="plano"]:checked')||{}).value;
      bt.disabled = true; msg.textContent = 'Gerando…';
      const { data:codigo, error } = await sb.rpc('convite_gerar', { p_plano:plano, p_obs:document.getElementById('cvObs').value });
      gerando = false; bt.disabled = false;
      if(error){ msg.textContent = 'Não foi possível gerar: '+error.message; return; }
      try{ await carregarConvites(); }catch(e){}
      telaConvites({ codigo, plano });
    });
    const cp = document.getElementById('cvCopiar');
    if(cp) cp.addEventListener('click', async ()=>{
      const txt = mensagemConvite(novo.codigo, novo.plano), ok = document.getElementById('cvCopiado');
      try{ await navigator.clipboard.writeText(txt); ok.textContent = 'Mensagem copiada. Cole no WhatsApp do cliente.'; }
      catch(e){ ok.textContent = 'Não deu para copiar sozinho. Código: '+novo.codigo; }
    });
  }

  function render(){
    abas.querySelectorAll('button').forEach(b=>{ if(b.dataset.aba===aba) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });
    if(aba==='convites') telaConvites(); else telaClientes();
  }

  el.addEventListener('click', ev=>{
    const o = ev.target.closest('[data-ordem]');
    if(o){ const k = o.dataset.ordem; ordem = { campo:k, sobe: ordem.campo===k ? !ordem.sobe : true }; telaClientes(); return; }
    if(ev.target.closest('[data-voltar]')){ telaClientes(); return; }
    const tr = ev.target.closest('tr[data-tenant]');
    if(tr){ telaFicha(tr.dataset.tenant); window.scrollTo(0,0); }
  });
  el.addEventListener('keydown', ev=>{
    const tr = ev.target.closest && ev.target.closest('tr[data-tenant]');
    if(tr && (ev.key==='Enter' || ev.key===' ')){ ev.preventDefault(); telaFicha(tr.dataset.tenant); }
  });
  abas.addEventListener('click', ev=>{ const b = ev.target.closest('[data-aba]'); if(b){ aba = b.dataset.aba; render(); el.focus({preventScroll:true}); } });

  /* ---- Entrada própria do painel (05/12/2026, pedido do dono: a equipe usa contato@commandah.com.br, não a
     conta do clube). Sessão separada da do sistema (storageKey própria): entrar aqui não troca quem está logado
     no sistema neste navegador. Fluxo: convite/recuperação → definir senha; e-mail e senha; verificação em duas
     etapas (ativar na primeira vez, código nas outras). O banco só libera os dados com aal2. */
  function telaForm(titulo, texto, campos, botao, aoEnviar, extra){
    abas.hidden = true;
    el.innerHTML = `<div class="cartao aviso-centro entrada"><h1>${esc(titulo)}</h1><p class="sub">${texto}</p>${extra||''}
      <form id="formEntrada">${campos}<button type="submit" class="bt bt-pri bt-largo" id="btEntrada">${esc(botao)}</button><p class="msg erro-msg" id="msgEntrada" role="alert"></p></form></div>`;
    const f = document.getElementById('formEntrada'), bt = document.getElementById('btEntrada'), msg = document.getElementById('msgEntrada');
    let indo = false;
    f.addEventListener('submit', async ev=>{
      ev.preventDefault(); if(indo) return; indo = true; bt.disabled = true; msg.textContent = '';
      try{ await aoEnviar(msg); } catch(e){ msg.textContent = e && e.message ? e.message : 'Não deu certo. Tente de novo.'; }
      indo = false; bt.disabled = false;
    });
    const primeiro = f.querySelector('input'); if(primeiro) primeiro.focus();
  }
  const campo = (id, rotulo, tipo, extra)=>`<div class="campo"><label for="${id}">${esc(rotulo)}</label><input id="${id}" type="${tipo}" ${extra||''}></div>`;
  const val = id => document.getElementById(id).value;
  // Captcha (Cloudflare Turnstile): o token vale uma vez; depois de usar, o widget é reiniciado.
  let tsId = null, tsToken = null;
  function captchaHtml(){ return '<div id="tsBox" class="ts-box"></div>'; }
  function montarCaptcha(tentativas){
    tsToken = null; tsId = null;
    if(!window.turnstile){ if((tentativas||0) < 40) setTimeout(()=>montarCaptcha((tentativas||0)+1), 250); return; }
    const box = document.getElementById('tsBox'); if(!box) return;
    tsId = window.turnstile.render(box, { sitekey:TURNSTILE_SITE_KEY, callback:t=>{ tsToken = t; }, 'expired-callback':()=>{ tsToken = null; }, 'error-callback':()=>{ tsToken = null; } });
  }
  function reiniciarCaptcha(){ tsToken = null; try{ if(window.turnstile && tsId!=null) window.turnstile.reset(tsId); }catch(e){} }
  function tokenCaptcha(msg){ if(tsToken) return tsToken; msg.textContent = 'Aguarde a verificação de segurança (o quadro acima) e tente de novo.'; return null; }

  function telaEntrar(){
    telaForm('Entrar no painel', 'Use a conta da equipe Commandah.',
      campo('enEmail','E-mail','email','autocomplete="username" required')+campo('enSenha','Senha','password','autocomplete="current-password" required')+captchaHtml(),
      'Entrar', async msg=>{
        const captchaToken = tokenCaptcha(msg); if(!captchaToken) return;
        const { error } = await sb.auth.signInWithPassword({ email:val('enEmail').trim(), password:val('enSenha'), options:{ captchaToken } });
        reiniciarCaptcha();
        if(error){ msg.textContent = /captcha/i.test(error.message||'') ? 'A verificação de segurança falhou. Aguarde o quadro e tente de novo.' : 'E-mail ou senha incorretos.'; return; }
        seguir();
      });    montarCaptcha();
    const f = document.getElementById('formEntrada');
    f.insertAdjacentHTML('afterend', '<p class="sub link-centro"><button type="button" class="link" id="btLink">Primeiro acesso ou esqueci a senha</button></p>');
    document.getElementById('btLink').addEventListener('click', telaReceberLink);
  }
  function telaReceberLink(){
    telaForm('Receber link para definir a senha', 'Enviamos um link para o e-mail da conta. Abra no mesmo aparelho e defina a senha.',
      campo('rlEmail','E-mail','email','autocomplete="username" required')+captchaHtml(),
      'Enviar link', async msg=>{
        const captchaToken = tokenCaptcha(msg); if(!captchaToken) return;
        const { error } = await sb.auth.resetPasswordForEmail(val('rlEmail').trim(), { redirectTo: location.origin + location.pathname, captchaToken });
        reiniciarCaptcha();
        if(error){ msg.textContent = /rate|limit/i.test(error.message||'') ? 'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.' : 'Não foi possível enviar agora: '+(error.message||'erro'); return; }
        msg.classList.remove('erro-msg');
        msg.textContent = 'Se o e-mail for de uma conta, o link chega em instantes. Confira também o spam.';
      });    montarCaptcha();
  }
  function telaDefinirSenha(){
    telaForm('Defina sua senha', 'Escolha a senha da conta da equipe (pelo menos 10 caracteres).',
      campo('dsSenha','Nova senha','password','autocomplete="new-password" minlength="10" required')+campo('dsSenha2','Repita a senha','password','autocomplete="new-password" minlength="10" required'),
      'Salvar senha', async msg=>{
        if(val('dsSenha').length < 10){ msg.textContent = 'A senha precisa de pelo menos 10 caracteres.'; return; }
        if(val('dsSenha')!==val('dsSenha2')){ msg.textContent = 'As duas senhas não são iguais.'; return; }
        const { error } = await sb.auth.updateUser({ password:val('dsSenha') });
        if(error){ msg.textContent = 'Não foi possível salvar: '+error.message; return; }
        seguir();
      });
  }
  function telaCodigo(fatorId){
    telaForm('Código de verificação', 'Digite o código de 6 números do aplicativo autenticador.',
      campo('cdCodigo','Código','text','inputmode="numeric" autocomplete="one-time-code" maxlength="6" required'),
      'Confirmar', async msg=>{
        const { error } = await sb.auth.mfa.challengeAndVerify({ factorId:fatorId, code:val('cdCodigo').trim() });
        if(error){ msg.textContent = 'Código incorreto. Confira o aplicativo e tente de novo.'; return; }
        seguir();
      });
  }
  async function telaAtivarVerificacao(){
    const { data:lista } = await sb.auth.mfa.listFactors();
    for(const f of ((lista && lista.all)||[]).filter(f=>f.status!=='verified')){ try{ await sb.auth.mfa.unenroll({ factorId:f.id }); }catch(e){} }
    const { data, error } = await sb.auth.mfa.enroll({ factorType:'totp', friendlyName:'Painel '+new Date().toISOString().slice(0,10) });
    if(error) return aviso('Não foi possível ativar a verificação', error.message);
    telaForm('Ative a verificação em duas etapas', 'Obrigatória para o painel. 1. Instale um aplicativo autenticador (Google Authenticator ou parecido). 2. Adicione uma conta lendo o QR abaixo. 3. Digite o código de 6 números.',
      campo('avCodigo','Código do aplicativo','text','inputmode="numeric" autocomplete="one-time-code" maxlength="6" required'),
      'Ativar', async msg=>{
        const { error:e2 } = await sb.auth.mfa.challengeAndVerify({ factorId:data.id, code:val('avCodigo').trim() });
        if(e2){ msg.textContent = 'Código incorreto. Confira o aplicativo e tente de novo.'; return; }
        seguir();
      },
      `<div id="avQr" class="qr"></div><p class="sub">Sem câmera? Digite esta chave no aplicativo: <code>${esc(data.totp.secret)}</code></p>`);
    const qr = document.getElementById('avQr');
    if(window.QRCode) new window.QRCode(qr, { text:data.totp.uri, width:180, height:180, colorDark:'#24123A', colorLight:'#ffffff' });
    else qr.textContent = 'O QR não carregou; use a chave abaixo.';
  }
  async function sair(){ try{ await sb.auth.signOut({ scope:'local' }); }catch(e){} location.replace(location.pathname); }

  async function seguir(){
    const { data:s } = await sb.auth.getSession();
    if(!s || !s.session){ document.getElementById('btSair').hidden = true; return telaEntrar(); }
    document.getElementById('btSair').hidden = false;
    const { data:n } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if(n && n.currentLevel!=='aal2'){
      if(n.nextLevel==='aal2'){
        const { data:lista } = await sb.auth.mfa.listFactors();
        const f = ((lista && lista.totp)||[]).find(x=>x.status==='verified');
        if(f) return telaCodigo(f.id);
      }
      return telaAtivarVerificacao();
    }
    const { data:eq, error } = await sb.rpc('sou_equipe');
    if(error || eq!==true) return aviso('Sem acesso', 'Este painel é só da equipe Commandah. Esta conta não faz parte da equipe.');
    try{ await Promise.all([carregarClientes(), carregarConvites()]); }
    catch(e){ return aviso('Não foi possível carregar os clientes', 'Tente de novo em instantes. ('+(e.message||'erro')+')'); }
    abas.hidden = false;
    render();
  }

  async function iniciar(){
    if(!window.supabase || typeof window.supabase.createClient!=='function') return aviso('Não foi possível carregar', 'Confira a internet e recarregue a página.');
    const tipo = new URLSearchParams(location.hash.slice(1)).get('type'); // antes do supabase-js limpar o endereço
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth:{ storageKey:'commandah-painel-auth', detectSessionInUrl:true, persistSession:true } });
    document.getElementById('btSair').addEventListener('click', sair);
    const { data:s } = await sb.auth.getSession();
    if(s && s.session && (tipo==='invite' || tipo==='recovery')){ history.replaceState(null, '', location.pathname); return telaDefinirSenha(); }
    seguir();
  }
  iniciar();
})();
