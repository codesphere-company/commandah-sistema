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
  // t-esc-equipe (10/12/2026): a equipe Commandah (equipe_commandah) também entra, só leitura, com o mesmo código.
  if(!eu.membro && !eu.equipe){ escritorioTelaNaoE(); return; }
  if(eu.aal2){ await escritorioMostrarPainel(eu); return; }
  let fator = null;
  try{ const { data } = await supabaseClient.auth.mfa.listFactors(); fator = data && data.totp && data.totp[0]; }catch(e){}
  // t-esc-equipe (revisão do #607): a equipe usa o código já ligado no painel da equipe; não cadastra outro aqui.
  if(!fator && !eu.membro){ escritorioTelaNaoE(); return; }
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
    <button type="button" class="ts-link esq-link" id="escEsqueci" onclick="esqAbrir('esc')">Esqueci a senha</button>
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
    <p class="sub">Para usar o Commandah do estabelecimento, abra <a href="./">app.commandah.com.br</a>. O escritório entra aqui com a conta criada pelo código do dono.</p>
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

// ---------------------------------------------------------------------------------------------------------------
// Painel do mês (Task 6, t-escritorio): por cliente e por mês, seis abas só de leitura. Cada aba chama a sua função
// do banco ao abrir (escritorio_*, migrations 20261206000000 e 20261207000000) e o resultado fica guardado por
// tenant|mês|aba enquanto a página está aberta. Nada é lido em intervalo (egress do Supabase).
const ESC_ABAS = [
  ['dia', 'Dia a dia', 'escritorio_dia_a_dia'],
  ['compras', 'Compras', 'escritorio_compras'],
  ['pagamentos', 'Pagamentos', 'escritorio_pagamentos'],
  ['funcionarios', 'Funcionários', 'escritorio_funcionarios'],
  ['vendas', 'Vendas', 'escritorio_vendas'],
  ['conferencia', 'Conferência', 'escritorio_conferencia'],
  ['notas', 'Notas fiscais', 'escritorio_notas_fiscais'], // 01/12 (dono): NFC-e do mês e XML por período
];
const ESC_NADA = 'Nada neste mês.';
const ESC_TZ = 'America/Sao_Paulo';
const ESC_SITUACAO = { a_conferir:'A conferir', confirmado:'Confirmado', nao_recebido:'Não recebido' };
const ESC_ORIGEM_COMPRA = { brasilnfe:'Nota (busca automática)', xml_manual:'Nota (XML)', sem_nota:'Sem nota (recibo)' };
const ESC_CATEGORIA = { funcionario:'Funcionário', diaria:'Diária' };
let escEstado = { tenant:'', mes:'', aba:'dia' };
let escCache = new Map();
let escLeitura = 0;

// Mês que abre: até o dia 10 o escritório ainda fecha o mês anterior; depois, o mês atual. 'aaaa-mm'.
function escMesPadrao(d){
  d = d || new Date();
  const x = new Date(d.getFullYear(), d.getMonth() - (d.getDate() <= 10 ? 1 : 0), 1);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0');
}
// Datas em dd/mm no horário de Brasília (o banco já agrupa por dia de Brasília). 'aaaa-mm-dd' puro já é o dia.
function escData(s){
  const t = String(s || ''), m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(m) return m[3] + '/' + m[2];
  const d = new Date(t);
  return !t || isNaN(d) ? '—' : d.toLocaleDateString('pt-BR', { timeZone:ESC_TZ, day:'2-digit', month:'2-digit' });
}
function escHora(s){
  const t = String(s || ''), d = new Date(t);
  return !t || /^\d{4}-\d{2}-\d{2}$/.test(t) || isNaN(d) ? '' : d.toLocaleTimeString('pt-BR', { timeZone:ESC_TZ, hour:'2-digit', minute:'2-digit' });
}
function escDataHora(s){ const hh = escHora(s); return escData(s) + (hh ? ' ' + hh : ''); }
function escSemana(dia){
  const d = new Date(String(dia) + 'T12:00:00');
  return isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { weekday:'short' }).replace('.', '');
}
const escDin = v => (v == null || v === '') ? '—' : fmt(v);
const escTexto = v => (v == null || v === '') ? '—' : h(v);
const escSoma = (l, f) => (l || []).reduce((s, x) => s + (Number(f(x)) || 0), 0);
const escPlural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
// Célula com o rótulo da coluna: em tela estreita a tabela vira lista e o rótulo aparece ao lado do valor (CSS).
const escTd = (rotulo, html, cls) => `<td data-label="${h(rotulo)}"${cls ? ` class="${cls}"` : ''}><div class="esc-v">${html}</div></td>`;
function escTabela(cabecalho, linhas, rodape){
  return `<div class="esc-tabela-caixa"><table class="esc-tabela"><thead><tr>${cabecalho.map(c => { const [t, num] = Array.isArray(c) ? c : [c, /^(Valor|Total|Saídas|Descontado|Taxa|Líquido)/.test(c)]; return `<th${num ? ' class="num"' : ''}>${h(t)}</th>`; }).join('')}</tr></thead><tbody>${linhas.join('')}</tbody>${rodape || ''}</table></div>`;
}
function escTrilha(titulo, resumo){
  return `<div class="hub-trilha esc-trilha"><h2>${h(titulo)}</h2>${resumo ? `<span class="hub-saldo">${resumo}</span>` : ''}</div>`;
}
const escNada = titulo => escTrilha(titulo) + `<p class="hub-vazio esc-nada">${ESC_NADA}</p>`;

async function escritorioMostrarPainel(eu){
  const { data, error } = await supabaseClient.rpc('escritorio_tenants');
  if(error){
    if(escSemPermissao(error)){ await escritorioVoltarEntrada(); return; }
    escritorioTelaFalha(); return;
  }
  escTenants = Array.isArray(data) ? data : [];
  // t-esc-equipe: membro tem prioridade; modo equipe só para quem não é de escritório.
  const equipe = !!(eu && eu.equipe && !eu.membro);
  // ?escritorio&cliente=<tenant> escolhe o cliente na primeira abertura, só se estiver na lista.
  if(!escEstado.tenant){
    let pedido = '';
    try{ pedido = new URLSearchParams(location.search).get('cliente') || ''; }catch(e){}
    if(escTenants.some(t => t.tenant === pedido)) escEstado.tenant = pedido;
  }
  if(!escTenants.some(t => t.tenant === escEstado.tenant)) escEstado.tenant = escTenants.length ? escTenants[0].tenant : '';
  if(!escEstado.mes) escEstado.mes = escMesPadrao();
  const el = escCamada();
  const opcoes = escTenants.map(t => `<option value="${h(t.tenant)}"${t.tenant === escEstado.tenant ? ' selected' : ''}>${h(t.nome || t.tenant)}</option>`).join('');
  // Seletor só com 2+ clientes; com 1, o nome aparece e o select fica escondido (mesmo id para quem procura o cliente).
  const cliente = escTenants.length > 1 || (equipe && escTenants.length)
    ? `<div class="field"><label for="escCliente">Cliente</label><select id="escCliente" onchange="escTrocarCliente(this.value)">${opcoes}</select></div>`
    : escTenants.length === 1
      ? `<div class="field"><span class="hub-rotulo">Cliente</span><strong class="esc-cliente-nome">${h(escTenants[0].nome || escTenants[0].tenant)}</strong><select id="escCliente" hidden>${opcoes}</select></div>`
      : '';
  const abas = escTenants.length
    ? `<nav id="escAbas" class="esc-abas" role="tablist" aria-label="Seções do mês">${ESC_ABAS.map(([id, nome]) =>
        `<button type="button" role="tab" class="esc-aba" data-aba="${id}" aria-selected="${id === escEstado.aba}" onclick="escAbrirAba(${jsArg(id)})">${h(nome)}</button>`).join('')}</nav>`
    : '';
  const novo = equipe ? '' : `<div class="field esc-novo"><label for="escCodigoNovo">Código de um cliente novo</label>
        <div class="esc-linha-campo"><input id="escCodigoNovo" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20">
        <button type="button" class="btn" id="escColarBtn" onclick="escritorioColarCodigo()">Ligar cliente</button></div>
        <p id="escColarErro" class="dono-erro" role="alert"></p></div>`;
  el.innerHTML = `<div class="esc-painel">
    ${equipe ? '<div class="esc-faixa-equipe" role="status">Vendo como o escritório (equipe Commandah) · só leitura</div>' : ''}
    <header class="esc-topo">
      <div><h1>${h(equipe ? 'Equipe Commandah' : ((eu && eu.escritorio) || 'Escritório de contabilidade'))}</h1><p class="esc-sub">${h((eu && eu.nome) || '')}${eu && eu.nome ? ' · ' : ''}só leitura</p></div>
      <button type="button" class="btn" data-esc="sair" onclick="escritorioSair()">Sair</button>
    </header>
    <section class="hub-status esc-filtros">
      ${cliente}
      ${escTenants.length ? `<div class="field"><label for="escMes">Mês</label><input id="escMes" type="month" value="${h(escEstado.mes)}" onchange="escTrocarMes(this)"></div>` : ''}
      ${novo}
    </section>
    ${abas}
    <section id="escConteudo" class="hub-corpo esc-conteudo" aria-live="polite">${escTenants.length ? '' : `<p class="esc-vazio">${equipe ? 'Nenhum estabelecimento cadastrado.' : 'Nenhum cliente ligado. Digite acima o código que o estabelecimento mandou.'}</p>`}</section>
  </div>`;
  el.scrollTop = 0;
  const cod = document.getElementById('escCodigoNovo');
  if(cod) cod.onkeydown = ev=>{ if(ev.key==='Enter') escritorioColarCodigo(); };
  if(escTenants.length) await escAbrirAba(escEstado.aba);
}

function escTrocarCliente(tenant){ escEstado.tenant = tenant; escAbrirAba(escEstado.aba); }
function escTrocarMes(input){
  if(!/^\d{4}-\d{2}$/.test(input.value || '')){ input.value = escEstado.mes; return; }
  escEstado.mes = input.value;
  escAbrirAba(escEstado.aba);
}

async function escAbrirAba(aba){
  if(!ESC_ABAS.some(a => a[0] === aba)) aba = 'dia';
  escEstado.aba = aba;
  document.querySelectorAll('#escAbas [data-aba]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.aba === aba)));
  const el = document.getElementById('escConteudo');
  const { tenant, mes } = escEstado;
  if(!el || !tenant || !mes) return;
  el.dataset.aba = aba; el.dataset.tenant = tenant;
  const chave = tenant + '|' + mes + '|' + aba;
  if(escCache.has(chave)){ escLeitura++; escPintar(el, aba, escCache.get(chave)); return; }
  const n = ++escLeitura;
  el.dataset.carregando = '1';
  el.innerHTML = `<p class="hub-vazio">Carregando…</p>`;
  let r;
  try{ r = await supabaseClient.rpc(ESC_ABAS.find(a => a[0] === aba)[2], { p_tenant:tenant, p_mes:mes + '-01' }); }
  catch(e){ r = { error:{ message:'' } }; }
  if(!r.error) escCache.set(chave, r.data);
  if(n !== escLeitura) return; // trocou de aba, mês ou cliente enquanto lia: a leitura nova pinta
  if(r.error){
    if(escSemPermissao(r.error)){ await escritorioVoltarEntrada(); return; }
    el.dataset.carregando = '';
    el.innerHTML = `<p class="hub-vazio">${h(ESC_SEM_REDE)}</p><button type="button" class="btn" onclick="escAbrirAba(${jsArg(aba)})">Tentar de novo</button>`;
    return;
  }
  escPintar(el, aba, r.data);
}

function escPintar(el, aba, dados){
  const f = { dia:escPintarDia, compras:escPintarCompras, pagamentos:escPintarPagamentos, funcionarios:escPintarFuncionarios, vendas:escPintarVendas, conferencia:escPintarConferencia, notas:escPintarNotas }[aba];
  el.innerHTML = f(dados);
  el.dataset.carregando = '';
}

// Notas fiscais (01/12, pedido do dono): NFC-e de produção do mês e o pacote .zip com os XML de um período escolhido
// (De/Até; abre no mês do filtro). Mesmo pacote do dono em Relatórios › Cupons Fiscais: planilha + autorizadas/ +
// canceladas/ (com o evento de cancelamento). Homologação nunca entra.
const ESC_NOTA_STATUS = { autorizada:'Autorizada', cancelada:'Cancelada', rejeitada:'Rejeitada', erro:'Erro' };
function escPeriodoDoMes(){
  const [a, m] = String(escEstado.mes || '').split('-').map(Number);
  if(!a || !m) return { de:'', ate:'' };
  const ult = new Date(a, m, 0).getDate();
  return { de: escEstado.mes + '-01', ate: escEstado.mes + '-' + String(ult).padStart(2, '0') };
}
function escPintarNotas(lista){
  lista = Array.isArray(lista) ? lista : [];
  const per = escPeriodoDoMes();
  const exportar = `<section class="hub-status esc-filtros esc-xml" aria-label="Baixar XML">
      <div class="field"><label for="escXmlDe">De</label><input id="escXmlDe" type="date" value="${h(per.de)}"></div>
      <div class="field"><label for="escXmlAte">Até</label><input id="escXmlAte" type="date" value="${h(per.ate)}"></div>
      <div class="field"><span class="hub-rotulo">&nbsp;</span><button type="button" class="btn btn-primary" id="escXmlBtn" onclick="escBaixarXml()">Baixar XML (.zip)</button></div>
      <p class="sub esc-xml-ajuda">Planilha com todas as notas do período e os XML das autorizadas e canceladas.</p>
    </section>`;
  const aut = lista.filter(n => n.status === 'autorizada'), canc = lista.filter(n => n.status === 'cancelada');
  if(!lista.length) return escTrilha('Notas fiscais') + exportar + `<p class="hub-vazio esc-nada">Nenhuma NFC-e neste mês.</p>`;
  escNotasLista = lista; escEstado.notas = 'autorizada'; // cada mês abre nas autorizadas
  return escTrilha('Notas fiscais', `${escPlural(aut.length, 'autorizada', 'autorizadas')} · ${fmt(escSoma(aut, n => n.valor))}${canc.length ? ' · ' + escPlural(canc.length, 'cancelada', 'canceladas') : ''}`)
    + exportar + escNotasMiolo();
}
// 03/12 (pedido do dono): separar por situação. Abre nas autorizadas (válidas, transmitidas e aceitas pela SEFAZ),
// com chave e protocolo; canceladas à parte; rejeitadas (e erros de envio) com o motivo. Não vão ao contador.
let escNotasLista = [];
const ESC_NOTAS_FILTROS = [['autorizada', 'Autorizadas'], ['cancelada', 'Canceladas'], ['rejeitada', 'Rejeitadas']];
const escNotaGrupo = n => n.status === 'autorizada' || n.status === 'cancelada' ? n.status : 'rejeitada';
function escNotasMiolo(){
  const filtro = ESC_NOTAS_FILTROS.some(([id]) => id === escEstado.notas) ? escEstado.notas : 'autorizada';
  const doGrupo = escNotasLista.filter(n => escNotaGrupo(n) === filtro);
  const botoes = ESC_NOTAS_FILTROS.map(([id, nome]) => {
    const qtd = escNotasLista.filter(n => escNotaGrupo(n) === id).length;
    return `<button type="button" data-notas="${id}" aria-pressed="${id === filtro}" class="${id === filtro ? 'active' : ''}" onclick="escNotasFiltro(${jsArg(id)})">${h(nome)} <b>${qtd}</b></button>`;
  }).join('');
  const ajuda = { autorizada:'Autorizadas são as notas válidas: transmitidas e aceitas pela SEFAZ.', cancelada:'Notas autorizadas e depois canceladas dentro do prazo.', rejeitada:'Notas que a SEFAZ recusou ou que não chegaram a ser enviadas. Não têm valor fiscal.' }[filtro];
  const numero = n => h(String(n.numero == null ? '—' : n.numero)) + (n.serie != null ? ` <small class="sub">série ${h(String(n.serie))}</small>` : '');
  let corpo;
  if(!doGrupo.length) corpo = `<p class="hub-vazio esc-nada">Nenhuma nota ${{ autorizada:'autorizada', cancelada:'cancelada', rejeitada:'rejeitada' }[filtro]} neste mês.</p>`;
  else if(filtro === 'rejeitada') corpo = escTabela(['Emissão', 'Situação', 'Valor', 'Motivo'], doGrupo.map(n => `<tr>${escTd('Emissão', h(escDataHora(n.em)))}${escTd('Situação', h(ESC_NOTA_STATUS[n.status] || n.status || '—'))}${escTd('Valor', fmt(n.valor), 'num')}${escTd('Motivo', escTexto(n.motivo))}</tr>`));
  else corpo = escTabela(['Emissão', 'Número', 'Valor', 'Chave de acesso', 'Protocolo'], doGrupo.map(n => `<tr>${escTd('Emissão', h(escDataHora(n.em)))}${escTd('Número', numero(n))}${escTd('Valor', fmt(n.valor), 'num')}${escTd('Chave de acesso', n.chave ? `<small class="mono">${h(n.chave)}</small>` : '—')}${escTd('Protocolo', n.protocolo ? `<small class="mono">${h(n.protocolo)}</small>` : '—')}</tr>`));
  return `<div id="escNotasCaixa"><div class="seg-toggle esc-notas-filtro" role="group" aria-label="Situação das notas">${botoes}</div><p class="sub esc-notas-ajuda">${h(ajuda)}</p><div id="escNotasCorpo">${corpo}</div></div>`;
}
function escNotasFiltro(id){
  escEstado.notas = id;
  const caixa = document.getElementById('escNotasCaixa');
  if(caixa) caixa.outerHTML = escNotasMiolo();
}
const escBaixarXml = singleFlight('escBaixarXml', async function(){
  const de = (document.getElementById('escXmlDe') || {}).value, ate = (document.getElementById('escXmlAte') || {}).value, btn = document.getElementById('escXmlBtn');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(de || '') || !/^\d{4}-\d{2}-\d{2}$/.test(ate || '') || de > ate){ toast('Escolha um período válido.'); return; }
  if((new Date(ate) - new Date(de)) / 864e5 > 366){ toast('Escolha um período de até um ano.'); return; }
  const tenant = escEstado.tenant; if(!tenant) return;
  if(btn){ btn.disabled = true; btn.textContent = 'Preparando…'; }
  try{
    const notas = [];
    for(let off = 0; off < 100000; off += 100){
      const { data, error } = await supabaseClient.rpc('escritorio_nfce_xml', { p_tenant:tenant, p_de:de, p_ate:ate, p_offset:off });
      if(error){ if(escSemPermissao(error)){ await escritorioVoltarEntrada(); return; } throw error; }
      const pag = Array.isArray(data) ? data : [];
      notas.push(...pag);
      if(pag.length < 100) break;
    }
    if(!notas.length){ toast('Nenhuma NFC-e nesse período.'); return; }
    const [XLSX, JSZip] = await Promise.all([loadXlsx(), loadJsZip()]);
    const quando = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { timeZone:ESC_TZ }); };
    const linhas = [['Número', 'Série', 'Emissão', 'Valor', 'Situação', 'Motivo', 'Chave', 'Protocolo', 'Cancelada em', 'Protocolo do cancelamento']]
      .concat(notas.map(n => [n.numero == null ? '' : n.numero, n.serie == null ? '' : n.serie, quando(n.em), Number(n.valor) || 0, ESC_NOTA_STATUS[n.status] || n.status || '', n.status === 'autorizada' ? '' : (n.motivo || ''), n.chave || '', n.protocolo || '', n.cancelada_em ? quando(n.cancelada_em) : '', n.cancel_protocolo || '']));
    const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(linhas);
    ws['!cols'] = [8, 6, 19, 11, 12, 34, 48, 18, 19, 22].map(w => ({ wch:w }));
    XLSX.utils.book_append_sheet(wb, ws, 'Notas');
    const zip = new JSZip(); let semXml = 0;
    zip.file('notas.xlsx', XLSX.write(wb, { type:'array', bookType:'xlsx' }));
    notas.forEach(n => {
      if(n.status !== 'autorizada' && n.status !== 'cancelada') return;
      const pasta = n.status === 'autorizada' ? 'autorizadas/' : 'canceladas/', nome = String(n.chave || (n.serie + '-' + n.numero));
      if(n.xml) zip.file(pasta + nome + '.xml', n.xml); else semXml++;
      if(n.status === 'cancelada' && n.xml_cancelamento) zip.file('canceladas/' + nome + '-evento-cancelamento.xml', n.xml_cancelamento);
    });
    const url = URL.createObjectURL(await zip.generateAsync({ type:'blob' })), a = document.createElement('a');
    const cli = (escTenants.find(t => t.tenant === tenant) || {}).nome || tenant;
    a.href = url; a.download = 'nfce-' + String(cli).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + de + '-a-' + ate + '.zip';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast(escPlural(notas.length, 'nota', 'notas') + ' no pacote' + (semXml ? ' (' + escPlural(semXml, 'sem XML guardado', 'sem XML guardado') + ': baixe no portal da Brasil NFe)' : '') + '.');
  }catch(e){ console.error('[escritorio] xml', e); toast('Não foi possível gerar o pacote agora. Tente de novo.', 'error'); }
  finally{ const b = document.getElementById('escXmlBtn'); if(b){ b.disabled = false; b.textContent = 'Baixar XML (.zip)'; } }
});

// Dia a dia: um bloco por dia com caixas fechados, compras, contas pagas e saídas manuais do caixa.
function escPintarDia(dias){
  dias = Array.isArray(dias) ? dias : [];
  if(!dias.length) return escNada('Dia a dia');
  const item = (titulo, sub, valor, cls) => `<div class="esc-item${cls ? ' ' + cls : ''}"><div class="esc-item-txt"><b>${titulo}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="esc-item-valor">${valor}</div></div>`;
  return escTrilha('Dia a dia', escPlural(dias.length, 'dia com movimento', 'dias com movimento')) + `<div class="esc-dias">` + dias.map(d => {
    const linhas = [];
    (d.caixas || []).forEach(c => {
      const formas = Object.entries(c.porForma && typeof c.porForma === 'object' ? c.porForma : {})
        .filter(([, v]) => Math.abs(Number(v) || 0) >= 0.005).map(([nome, v]) => h(nome) + ' ' + fmt(v)).join(' · ');
      const dif = Number(c.diferenca) || 0;
      const valor = c.semContagem
        ? `<span class="esc-dif">Sem contagem</span>`
        : `<span class="esc-dif${Math.abs(dif) >= 0.005 ? (dif < 0 ? ' esc-menos' : ' esc-mais') : ''}">Diferença ${escDin(c.diferenca)}</span>`;
      const sub = [`Esperado ${escDin(c.esperado)}`, c.semContagem ? '' : `Contado ${escDin(c.contado)}`, formas].filter(Boolean).join(' · ');
      linhas.push(item(`Caixa fechado${c.fechadoEm ? ' às ' + h(escHora(c.fechadoEm)) : ''}${c.fechadoPor ? ' por ' + h(c.fechadoPor) : ''}`, sub, valor));
    });
    const co = d.compras || {}, cp = d.contasPagas || {};
    if(Number(co.qtd)) linhas.push(item('Compras', escPlural(Number(co.qtd), 'nota', 'notas'), fmt(co.total)));
    if(Number(cp.qtd)) linhas.push(item('Contas pagas', escPlural(Number(cp.qtd), 'conta', 'contas'), fmt(cp.total)));
    (d.saidas || []).forEach(s => {
      const sub = [s.pessoa ? h(s.pessoa) : '', s.categoria ? h(ESC_CATEGORIA[s.categoria] || s.categoria) : '', s.forma ? h(s.forma) : ''].filter(Boolean).join(' · ');
      linhas.push(item(`Saída do caixa${escHora(s.at) ? ' às ' + h(escHora(s.at)) : ''}: ${escTexto(s.descricao)}`, sub, fmt(s.valor)));
    });
    return `<article class="esc-dia"><h3><span>${h(escData(d.dia))}</span> <small>${h(escSemana(d.dia))}</small></h3>${linhas.join('')}</article>`;
  }).join('') + `</div>`;
}

// Compras: notas e compras sem nota do mês; recibo e XML abrem um por vez (escritorio_compra_arquivo).
function escPintarCompras(lista){
  lista = Array.isArray(lista) ? lista : [];
  if(!lista.length) return escNada('Compras');
  const linhas = lista.map(n => {
    const pags = (n.pagamentos || []).map(p => `<div>${h(escData(p.data))} · ${escTexto(p.forma)} · ${fmt(p.valor)}</div>`).join('') || '—';
    const arq = [
      n.temRecibo ? `<button type="button" class="btn btn-sm" data-recibo="${h(n.id)}" onclick="escVerArquivo(${jsArg(n.id)},'recibo')">Ver recibo</button>` : '',
      n.temXml ? `<button type="button" class="btn btn-sm" data-xml="${h(n.id)}" onclick="escVerArquivo(${jsArg(n.id)},'xml')">Ver XML</button>` : '',
    ].join('') || '—';
    return `<tr>${escTd('Emissão', h(escData(n.emissao)))}${escTd('Fornecedor', escTexto(n.fornecedor))}${escTd('Origem', h(ESC_ORIGEM_COMPRA[n.origem] || n.origem || '—') + (n.conferida ? ' <span class="conf-situacao conf-s-confirmado">Conferida</span>' : ''))}${escTd('Valor', fmt(n.valor), 'num')}${escTd('Pagamento', pags)}${escTd('Arquivo', `<div class="esc-botoes">${arq}</div>`)}</tr>`;
  });
  return escTrilha('Compras', `${escPlural(lista.length, 'compra', 'compras')} · ${fmt(escSoma(lista, n => n.valor))}`)
    + escTabela(['Emissão', 'Fornecedor', 'Origem', 'Valor', 'Pagamento', 'Arquivo'], linhas);
}

// Pagamentos: contas a pagar pagas no mês (com categoria e grupo do DRE) e saídas manuais do caixa.
function escPintarPagamentos(r){
  const contas = (r && Array.isArray(r.contas)) ? r.contas : [], saidas = (r && Array.isArray(r.saidas)) ? r.saidas : [];
  if(!contas.length && !saidas.length) return escNada('Pagamentos');
  const tc = escSoma(contas, c => c.valorPago), ts = escSoma(saidas, s => s.valor);
  const lc = contas.map(c => `<tr>${escTd('Pago em', h(escData(c.dataPagamento)))}${escTd('Descrição', escTexto(c.descricao))}${escTd('Categoria', escTexto(c.categoria))}${escTd('Grupo DRE', escTexto(c.grupoDre))}${escTd('Fornecedor', escTexto(c.fornecedor))}${escTd('Valor', fmt(c.valorPago), 'num')}</tr>`);
  const ls = saidas.map(s => `<tr>${escTd('Quando', h(escDataHora(s.at)))}${escTd('Descrição', escTexto(s.descricao))}${escTd('Categoria', s.categoria ? h(ESC_CATEGORIA[s.categoria] || s.categoria) : '—')}${escTd('Pessoa', escTexto(s.pessoa))}${escTd('Forma', escTexto(s.forma))}${escTd('Valor', fmt(s.valor), 'num')}</tr>`);
  return escTrilha('Pagamentos', `Total ${fmt(tc + ts)}`)
    + `<h3 class="esc-sub-titulo">Contas pagas <small>${fmt(tc)}</small></h3>`
    + (lc.length ? escTabela(['Pago em', 'Descrição', 'Categoria', 'Grupo DRE', 'Fornecedor', 'Valor'], lc) : `<p class="hub-vazio">Nenhuma conta paga neste mês.</p>`)
    + `<h3 class="esc-sub-titulo">Saídas do caixa <small>${fmt(ts)}</small></h3>`
    + (ls.length ? escTabela(['Quando', 'Descrição', 'Categoria', 'Pessoa', 'Forma', 'Valor'], ls) : `<p class="hub-vazio">Nenhuma saída manual do caixa neste mês.</p>`);
}

// Funcionários: por pessoa, o que saiu do caixa (pagamento/diária) e o que foi descontado do salário.
function escPintarFuncionarios(lista){
  lista = Array.isArray(lista) ? lista : [];
  if(!lista.length) return escNada('Funcionários');
  const linhas = lista.map(p => {
    const caixa = Number(p.saidasCaixa) || 0, sal = Number(p.descontadoSalario) || 0;
    const lanc = (p.lancamentos || []).map(l => `<div>${h(escData(l.at))} · ${l.origem === 'salario' ? 'descontado do salário' : 'saída do caixa'} · ${fmt(l.valor)}</div>`).join('') || '—';
    return `<tr>${escTd('Pessoa', `<b data-pessoa>${h(p.pessoa || 'Sem nome')}</b>`)}${escTd('Saídas do caixa', fmt(caixa), 'num')}${escTd('Descontado do salário', fmt(sal), 'num')}${escTd('Total', `<b>${fmt(caixa + sal)}</b>`, 'num')}${escTd('Lançamentos', `<div class="esc-lanc">${lanc}</div>`)}</tr>`;
  });
  return escTrilha('Funcionários', escPlural(lista.length, 'pessoa', 'pessoas'))
    + escTabela(['Pessoa', 'Saídas do caixa', 'Descontado do salário', 'Total', 'Lançamentos'], linhas);
}

// Vendas: receita por dia e forma (sem fiado, que entra quando é recebido), fiado recebido e NFC-e do mês.
function escPintarVendas(r){
  const dias = (r && Array.isArray(r.dias)) ? r.dias : [], fiado = (r && Array.isArray(r.fiadoRecebido)) ? r.fiadoRecebido : [];
  const nf = (r && r.nfce) || {};
  if(!dias.length && !fiado.length && !Number(nf.autorizadas) && !Number(nf.canceladas)) return escNada('Vendas');
  const somaForma = {};
  dias.forEach(d => Object.entries(d.porForma || {}).forEach(([k, v]) => { somaForma[k] = (somaForma[k] || 0) + (Number(v) || 0); }));
  const formas = Object.keys(somaForma).sort((a, b) => somaForma[b] - somaForma[a] || a.localeCompare(b));
  const total = escSoma(dias, d => d.total), tf = escSoma(fiado.filter(x => !x.salario), x => x.valor);
  const ld = dias.map(d => `<tr>${escTd('Dia', `<b>${h(escData(d.dia))}</b> <small class="esc-semana">${h(escSemana(d.dia))}</small>`)}${formas.map(k => ((d.porForma || {})[k] != null ? escTd(k, fmt(d.porForma[k]), 'num') : escTd(k, '—', 'num esc-sem'))).join('')}${escTd('Total', `<b>${fmt(d.total)}</b>`, 'num')}</tr>`);
  const rod = dias.length ? `<tfoot><tr>${escTd('Dia', 'Total do mês')}${formas.map(k => escTd(k, fmt(somaForma[k]), 'num')).join('')}${escTd('Total', fmt(total), 'num')}</tr></tfoot>` : '';
  const lf = fiado.map(x => `<tr>${escTd('Dia', h(escData(x.dia)))}${escTd('Forma', h(x.forma || '—') + (x.salario ? ' <small class="esc-semana">não entra dinheiro</small>' : ''))}${escTd('Valor', fmt(x.valor), 'num')}</tr>`);
  return escTrilha('Vendas', `Receita ${fmt(total)}`)
    + `<div class="esc-resumo">
        <div><span class="lab">Receita do mês</span><b>${fmt(total)}</b></div>
        <div><span class="lab">Fiado recebido</span><b>${fmt(tf)}</b></div>
        <div><span class="lab">NFC-e autorizadas</span><b>${Number(nf.autorizadas) || 0} · ${fmt(nf.valorAutorizado)}</b></div>
        <div><span class="lab">NFC-e canceladas</span><b>${Number(nf.canceladas) || 0}</b></div>
      </div>`
    + `<h3 class="esc-sub-titulo">Receita por dia e forma</h3>`
    + (ld.length ? escTabela(['Dia', ...formas.map(k => [k, true]), 'Total'], ld, rod) : `<p class="hub-vazio">Nenhuma venda neste mês.</p>`)
    + `<h3 class="esc-sub-titulo">Fiado recebido <small>${fmt(tf)}</small></h3>`
    + (lf.length ? escTabela(['Dia', 'Forma', 'Valor'], lf) : `<p class="hub-vazio">Nenhum fiado recebido neste mês.</p>`);
}

// Conferência: os pagamentos que conferem (cartão, Pix...) com a situação marcada no Commandah.
function escPintarConferencia(lista){
  lista = Array.isArray(lista) ? lista : [];
  if(!lista.length) return escNada('Conferência');
  const cont = { a_conferir:0, confirmado:0, nao_recebido:0 };
  lista.forEach(l => { const s = ESC_SITUACAO[l.situacao] ? l.situacao : 'a_conferir'; cont[s]++; });
  const linhas = lista.map(l => {
    const s = ESC_SITUACAO[l.situacao] ? l.situacao : 'a_conferir';
    return `<tr data-chave="${h(l.chave)}">${escTd('Quando', h(escDataHora(l.at)))}${escTd('Origem', escTexto(l.origem))}${escTd('Forma', escTexto(l.forma))}${escTd('Quem', escTexto(l.quem))}${escTd('Valor', fmt(l.valor), 'num')}${escTd('Taxa', fmt(l.taxa), 'num')}${escTd('Líquido', fmt(l.liquido), 'num')}${escTd('Previsto', l.previsto ? h(escData(l.previsto)) : '—')}${escTd('Situação', `<span class="conf-situacao conf-s-${s}">${h(ESC_SITUACAO[s])}</span>${l.nota ? `<small class="esc-nota">${h(l.nota)}</small>` : ''}`)}</tr>`;
  });
  return escTrilha('Conferência', `${fmt(escSoma(lista, l => l.valor))} · ${cont.confirmado} confirmado(s) · ${cont.a_conferir} a conferir · ${cont.nao_recebido} não recebido(s)`)
    + escTabela(['Quando', 'Origem', 'Forma', 'Quem', 'Valor', 'Taxa', 'Líquido', 'Previsto', 'Situação'], linhas);
}

// Recibo: só imagem (data:image/...) numa camada; XML: baixa como arquivo .xml (Blob, sem endereço novo).
const escVerArquivo = singleFlight('escArquivo', async function(nota, tipo){
  // Revisão final: trocou de cliente durante a espera = descarta a resposta (não abre recibo de outro cliente).
  const tenant = escEstado.tenant;
  let r;
  try{ r = await supabaseClient.rpc('escritorio_compra_arquivo', { p_tenant:tenant, p_nota:nota }); }
  catch(e){ r = { error:{ message:'' } }; }
  if(escEstado.tenant !== tenant) return;
  if(r.error){
    if(escSemPermissao(r.error)){ await escritorioVoltarEntrada(); return; }
    toast(ESC_SEM_REDE); return;
  }
  const v = r.data && r.data[tipo];
  if(!v){ toast('Arquivo não encontrado.'); return; }
  if(tipo === 'recibo'){
    if(!String(v).startsWith('data:image/')){ toast('O recibo desta compra não é uma imagem.'); return; }
    const c = donoCamada(`<h2 class="esc-titulo">Recibo da compra</h2><img class="esc-recibo" alt="Recibo da compra" src="${h(v)}"><button type="button" class="btn btn-block" data-esc="fechar">Fechar</button>`);
    c.querySelector('[data-esc="fechar"]').onclick = donoFecharCamada;
    c.onclick = ev=>{ if(ev.target === c) donoFecharCamada(); };
    return;
  }
  const url = URL.createObjectURL(new Blob([String(v)], { type:'application/xml' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'compra-' + String(nota).slice(0, 8) + '.xml';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
});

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

function escLimparPainel(){ escTenants = []; escCache = new Map(); escLeitura++; escEstado = { tenant:'', mes:'', aba:'dia' }; }

// 'sem permissao' (ligação removida, membro desligado ou sessão sem aal2): encerra a sessão e volta para a entrada.
async function escritorioVoltarEntrada(){
  donoFecharCamada();
  escLimparPainel();
  try{ await supabaseClient.auth.signOut(); }catch(e){}
  escritorioTelaEntrar('Entre de novo.');
  toast('Entre de novo.');
}

// Sai da conta e volta para "Entrar"; o ?escritorio continua na barra (recarregar abre a mesma página).
const escritorioSair = singleFlight('escSair', async function(){
  donoFecharCamada();
  try{ await supabaseClient.auth.signOut(); }catch(e){}
  escLimparPainel();
  escritorioTelaEntrar();
});
