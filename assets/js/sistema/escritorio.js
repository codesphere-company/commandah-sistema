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
let escEu = null; // escritorio_eu da abertura do painel (nome do membro para "Fica registrado")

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
// t-esc-editar (14/12/2026, tarefa 3): filtro = { atalho:'mes'|'hoje'|'ontem'|'7dias'|'periodo', de, ate, forma, caixa }.
let escEstado = { tenant:'', mes:'', aba:'dia', filtro:null };
let escCache = new Map();
let escLendo = new Map(); // leituras em andamento por tenant|mês|aba (duas abas pedindo o mesmo mês leem uma vez)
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
// t-esc-editar (tarefa 3): com o filtro Mês o texto continua "neste mês"; nos outros períodos, "neste período".
const escPorMes = () => !escEstado.filtro || escEstado.filtro.atalho === 'mes';
const escNeste = () => escPorMes() ? 'neste mês' : 'neste período';
const escNada = titulo => escTrilha(titulo) + `<p class="hub-vazio esc-nada">${escPorMes() ? ESC_NADA : 'Nada neste período.'}</p>`;

// ---------------------------------------------------------------------------------------------------------------
// Barra de filtro (t-esc-editar, 14/12/2026, tarefa 3; maquete A "Filtro no topo, vale para todas as abas").
// Período (Hoje, Ontem, 7 dias, Mês, De/Até de qualquer tamanho — t-danfe 17/12/2026, antes 62 dias), Forma e Caixa valem para todas as abas e ficam
// ao trocar de aba. Decisão do plano (desvio do spec 5.2): as RPCs continuam por mês; o período é montado aqui com
// o cache por tenant|mês|aba (mês já lido não é lido de novo) e recortado no navegador. Forma = nome exato; Caixa
// só filtra o que tem caixa (caixas do Dia a dia e saídas do caixa).
// t-danfe (17/12/2026, pedido do dono): sem limite de período; acima de 12 meses só avisa que pode demorar
// e lê os meses em lotes de 3 (não dispara dezenas de leituras de uma vez).
const ESC_AVISO_MESES = 12, ESC_LOTE_MESES = 3;
// Revisão final t-danfe: piso do período. Sem ele, o ano digitado aos poucos no campo de data (0002, 0020, 0202...)
// virava milhares de meses para ler. O sistema não tem dado antes de 2020.
const ESC_DIA_MIN = '2020-01-01';
const ESC_SEM_FORMA = 'Sem forma';
const ESC_ATALHOS = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7dias', '7 dias'], ['mes', 'Mês']];
const escDiaRe = /^\d{4}-\d{2}-\d{2}$/;
function escHoje(){ return new Date().toLocaleDateString('en-CA', { timeZone:ESC_TZ }); }
function escSomarDias(dia, n){ const d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// Dia (aaaa-mm-dd) de Brasília de uma data/hora gravada; 'aaaa-mm-dd' puro já é o dia.
function escDiaDe(s){
  const t = String(s || '');
  if(escDiaRe.test(t)) return t;
  const d = new Date(t);
  return !t || isNaN(d) ? '' : d.toLocaleDateString('en-CA', { timeZone:ESC_TZ });
}
function escFiltroDoAtalho(atalho){
  const hoje = escHoje();
  if(atalho === 'hoje') return { atalho, de:hoje, ate:hoje };
  if(atalho === 'ontem'){ const d = escSomarDias(hoje, -1); return { atalho, de:d, ate:d }; }
  if(atalho === '7dias') return { atalho, de:escSomarDias(hoje, -6), ate:hoje };
  const p = escPeriodoDoMes();
  return { atalho:'mes', de:p.de, ate:p.ate };
}
// Primeiro dia de cada mês do período ('aaaa-mm-01'), sem limite de meses (t-danfe).
const escFiltroInicial = () => ({ ...escFiltroDoAtalho('mes'), forma:'', caixa:'' });
function escMesesDoPeriodo(de, ate){
  const out = [];
  if(!escDiaRe.test(de || '') || !escDiaRe.test(ate || '') || de > ate) return out;
  let [a, m] = de.split('-').map(Number);
  const fim = ate.slice(0, 7);
  for(;;){
    const k = a + '-' + String(m).padStart(2, '0');
    out.push(k + '-01');
    if(k >= fim) break;
    if(++m > 12){ m = 1; a++; }
  }
  return out;
}
const escNomeCaixa = id => { const m = /^cx(\d+)$/.exec(String(id || '')); return m ? 'Caixa ' + m[1] : String(id || ''); };
const escCaixaOrdem = (a, b) => String(a).localeCompare(String(b), 'pt-BR', { numeric:true });

// Formas e caixas que aparecem nos meses do período já lidos (opções da barra).
function escOpcoesFiltro(){
  const f = escEstado.filtro || {}, formas = new Set(), caixas = new Set();
  const add = v => { if(v) formas.add(String(v)); };
  const lista = v => Array.isArray(v) ? v : [];
  escMesesDoPeriodo(f.de, f.ate).forEach(m => {
    const g = aba => escCache.get(escEstado.tenant + '|' + m.slice(0, 7) + '|' + aba);
    lista(g('dia')).forEach(d => lista(d.caixas).forEach(c => { Object.keys(c.porForma || {}).forEach(add); if(c.caixaId) caixas.add(String(c.caixaId)); }));
    const ven = g('vendas') || {}, pag = g('pagamentos') || {};
    lista(ven.dias).forEach(d => Object.keys(d.porForma || {}).forEach(add));
    lista(ven.fiadoRecebido).forEach(x => { if(!x.salario) add(x.forma || ESC_SEM_FORMA); });
    lista(pag.contas).forEach(c => add(c.forma || ESC_SEM_FORMA));
    lista(pag.saidas).forEach(s => { add(s.forma || ESC_SEM_FORMA); if(s.caixaId) caixas.add(String(s.caixaId)); });
    lista(g('compras')).forEach(n => lista(n.pagamentos).forEach(p => add(p.forma || ESC_SEM_FORMA)));
    lista(g('conferencia')).forEach(l => add(l.forma));
  });
  if(f.forma) formas.add(f.forma);
  if(f.caixa) caixas.add(f.caixa);
  return { formas:[...formas].sort((a, b) => a.localeCompare(b, 'pt-BR')), caixas:[...caixas].sort(escCaixaOrdem) };
}

function escBarraFiltroHtml(){
  const f = escEstado.filtro || escFiltroInicial(), o = escOpcoesFiltro();
  const op = (v, t, sel) => `<option value="${h(v)}"${sel ? ' selected' : ''}>${h(t)}</option>`;
  const chips = ESC_ATALHOS.map(([id, nome]) =>
    `<button type="button" class="esc-chip" data-atalho="${id}" aria-pressed="${f.atalho === id}" onclick="escFiltroMudar('atalho',${jsArg(id)})">${h(nome)}</button>`).join('');
  return `<section id="escFiltro" class="esc-filtro" aria-label="Filtro">
      <span class="esc-filtro-rot">Período</span>
      <div class="esc-chips" role="group" aria-label="Período">${chips}</div>
      <div class="esc-filtro-datas${f.atalho === 'periodo' ? ' esc-ativo' : ''}">
        <input id="escFiltroDe" type="date" aria-label="De" min="${ESC_DIA_MIN}" value="${h(f.de)}" onchange="escFiltroMudar('de',this.value)">
        <label for="escFiltroAte" class="esc-filtro-rot">até</label>
        <input id="escFiltroAte" type="date" min="${ESC_DIA_MIN}" value="${h(f.ate)}" onchange="escFiltroMudar('ate',this.value)">
      </div>
      <div class="esc-filtro-campo"><label for="escFiltroForma" class="esc-filtro-rot">Forma</label>
        <select id="escFiltroForma" onchange="escFiltroMudar('forma',this.value)">${op('', 'Todas', !f.forma)}${o.formas.map(x => op(x, x, x === f.forma)).join('')}</select></div>
      <div class="esc-filtro-campo"><label for="escFiltroCaixa" class="esc-filtro-rot">Caixa</label>
        <select id="escFiltroCaixa" onchange="escFiltroMudar('caixa',this.value)">${op('', 'Todos', !f.caixa)}${o.caixas.map(x => op(x, escNomeCaixa(x), x === f.caixa)).join('')}</select></div>
      <p id="escFiltroAviso" class="dono-erro esc-filtro-aviso" role="alert">${escMesesDoPeriodo(f.de, f.ate).length > ESC_AVISO_MESES ? 'Período longo, pode demorar.' : ''}</p>
    </section>`;
}
function escBarraAtualizar(){ const b = document.getElementById('escFiltro'); if(b) b.outerHTML = escBarraFiltroHtml(); }
function escFiltroAviso(msg){ const el = document.getElementById('escFiltroAviso'); if(el) el.textContent = msg || ''; }

// Muda um campo do filtro e redesenha a aba atual (mês já lido sai do cache, sem ler de novo).
function escFiltroMudar(campo, valor){
  const f = { ...(escEstado.filtro || escFiltroInicial()) };
  if(campo === 'atalho') Object.assign(f, escFiltroDoAtalho(valor));
  else if(campo === 'de' || campo === 'ate'){
    const campoDe = document.getElementById('escFiltroDe'), campoAte = document.getElementById('escFiltroAte');
    const de = campo === 'de' ? String(valor || '') : ((campoDe && campoDe.value) || f.de);
    const ate = campo === 'ate' ? String(valor || '') : ((campoAte && campoAte.value) || f.ate);
    if(!escDiaRe.test(de) || !escDiaRe.test(ate) || de > ate || de < ESC_DIA_MIN){ escFiltroAviso('Escolha um período válido.'); return; }
    Object.assign(f, { atalho:'periodo', de, ate });
  } else if(campo === 'forma' || campo === 'caixa') f[campo] = String(valor || '');
  else return;
  escEstado.filtro = f;
  // O campo Mês acompanha o fim do período: "Mês" depois de "Hoje" abre o mês de hoje.
  if(f.atalho !== 'mes'){ escEstado.mes = f.ate.slice(0, 7); const m = document.getElementById('escMes'); if(m) m.value = escEstado.mes; }
  escBarraAtualizar();
  escAbrirAba(escEstado.aba);
}

async function escritorioMostrarPainel(eu){
  const { data, error } = await supabaseClient.rpc('escritorio_tenants');
  if(error){
    if(escSemPermissao(error)){ await escritorioVoltarEntrada(); return; }
    escritorioTelaFalha(); return;
  }
  escTenants = Array.isArray(data) ? data : [];
  escEu = eu || null;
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
  if(!escEstado.filtro) escEstado.filtro = escFiltroInicial();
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
      <div><h1>${h(equipe ? 'Equipe Commandah' : ((eu && eu.escritorio) || 'Escritório de contabilidade'))}</h1><p class="esc-sub">${h((eu && eu.nome) || '')}${eu && eu.nome ? ' · ' : ''}${escSeloHtml()}</p></div>
      <button type="button" class="btn" data-esc="sair" onclick="escritorioSair()">Sair</button>
    </header>
    <section class="hub-status esc-filtros">
      ${cliente}
      ${escTenants.length ? `<div class="field"><label for="escMes">Mês</label><input id="escMes" type="month" value="${h(escEstado.mes)}" onchange="escTrocarMes(this)"></div>` : ''}
      ${novo}
    </section>
    ${abas}
    ${escTenants.length ? escBarraFiltroHtml() : ''}
    <section id="escConteudo" class="hub-corpo esc-conteudo" aria-live="polite">${escTenants.length ? '' : `<p class="esc-vazio">${equipe ? 'Nenhum estabelecimento cadastrado.' : 'Nenhum cliente ligado. Digite acima o código que o estabelecimento mandou.'}</p>`}</section>
  </div>`;
  el.scrollTop = 0;
  const cod = document.getElementById('escCodigoNovo');
  if(cod) cod.onkeydown = ev=>{ if(ev.key==='Enter') escritorioColarCodigo(); };
  if(escTenants.length) await escAbrirAba(escEstado.aba);
}

// Trocar de cliente mantém período e forma; o caixa é de cada estabelecimento e volta para Todos.
function escTrocarCliente(tenant){
  escEstado.tenant = tenant;
  if(escEstado.filtro) escEstado.filtro = { ...escEstado.filtro, caixa:'' };
  escSeloAtualizar();
  escBarraAtualizar();
  escAbrirAba(escEstado.aba);
}
function escTrocarMes(input){
  if(!/^\d{4}-\d{2}$/.test(input.value || '')){ input.value = escEstado.mes; return; }
  escEstado.mes = input.value;
  escEstado.filtro = { ...(escEstado.filtro || escFiltroInicial()), ...escFiltroDoAtalho('mes') }; // t-esc-editar: mês escolhido = filtro Mês
  escBarraAtualizar();
  escAbrirAba(escEstado.aba);
}

// t-esc-editar (tarefa 3): o Dia a dia lê também Vendas e Pagamentos (quadros Entrou/Saiu).
const escAbasDaLeitura = aba => aba === 'dia' ? ['dia', 'vendas', 'pagamentos'] : [aba];
const escChave = (tenant, mes, aba) => tenant + '|' + String(mes).slice(0, 7) + '|' + aba;
// Um mês de uma aba: do cache ou da RPC (por mês). Erro sobe como exceção.
async function escLerMes(tenant, mes, aba){
  const chave = escChave(tenant, mes, aba);
  if(escCache.has(chave)) return escCache.get(chave);
  if(escLendo.has(chave)) return escLendo.get(chave);
  const p = (async () => {
    let r;
    try{ r = await supabaseClient.rpc(ESC_ABAS.find(a => a[0] === aba)[2], { p_tenant:tenant, p_mes:String(mes).slice(0, 7) + '-01' }); }
    catch(e){ r = { error:{ message:'' } }; }
    if(r.error) throw r.error;
    escCache.set(chave, r.data);
    return r.data;
  })();
  escLendo.set(chave, p);
  try{ return await p; } finally{ escLendo.delete(chave); }
}
// Lê cada mês do período (cache por mês) e junta: listas concatenadas, `dias` unidos por dia.
async function escLerPeriodo(aba){
  if(aba === 'dia'){
    const [dias, vendas, pagamentos] = await Promise.all(escAbasDaLeitura('dia').map(a => escLerPeriodo(a === 'dia' ? 'dia-so' : a)));
    return { dias, vendas, pagamentos };
  }
  const so = aba === 'dia-so' ? 'dia' : aba, f = escEstado.filtro || escFiltroInicial(), tenant = escEstado.tenant;
  const meses = escMesesDoPeriodo(f.de, f.ate);
  const n = escLeitura; // a leitura em curso: se trocar no meio, para antes do próximo lote
  const partes = await escLerEmLotes(meses, m => escLerMes(tenant, m, so), ESC_LOTE_MESES, () => n !== escLeitura);
  return escJuntar(so, partes);
}
// t-danfe: lê em lotes de `lote` meses (cada lote em paralelo), devolvendo na mesma ordem de `meses`.
// Revisão final: `parar()` verdadeiro (trocou aba, período ou cliente) interrompe antes do próximo lote.
async function escLerEmLotes(meses, ler, lote = ESC_LOTE_MESES, parar = () => false){
  const out = [];
  for(let i = 0; i < meses.length; i += lote){
    if(parar()) throw Object.assign(new Error('leitura trocada'), { escTrocada:true });
    out.push(...await Promise.all(meses.slice(i, i + lote).map(ler)));
  }
  return out;
}
function escJuntar(aba, partes){
  if(partes.length === 1) return partes[0];
  const lista = v => Array.isArray(v) ? v : [];
  const num = v => Number(v) || 0;
  if(aba === 'dia'){
    const m = new Map();
    partes.forEach(p => lista(p).forEach(d => {
      const x = m.get(d.dia);
      if(!x){ m.set(d.dia, { ...d, caixas:lista(d.caixas).slice(), saidas:lista(d.saidas).slice() }); return; }
      x.caixas.push(...lista(d.caixas)); x.saidas.push(...lista(d.saidas));
      const co = d.compras || {}, cp = d.contasPagas || {};
      x.compras = { qtd:num((x.compras || {}).qtd) + num(co.qtd), total:num((x.compras || {}).total) + num(co.total) };
      x.contasPagas = { qtd:num((x.contasPagas || {}).qtd) + num(cp.qtd), total:num((x.contasPagas || {}).total) + num(cp.total) };
    }));
    return [...m.values()].sort((a, b) => a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0);
  }
  if(aba === 'vendas'){
    const m = new Map(), nfce = { autorizadas:0, canceladas:0, valorAutorizado:0 }, fiado = [];
    partes.forEach(p => {
      p = p || {};
      lista(p.dias).forEach(d => {
        const x = m.get(d.dia);
        if(!x){ m.set(d.dia, { ...d, porForma:{ ...(d.porForma || {}) } }); return; }
        Object.entries(d.porForma || {}).forEach(([k, v]) => { x.porForma[k] = num(x.porForma[k]) + num(v); });
        x.total = num(x.total) + num(d.total);
      });
      fiado.push(...lista(p.fiadoRecebido));
      const n = p.nfce || {};
      nfce.autorizadas += num(n.autorizadas); nfce.canceladas += num(n.canceladas); nfce.valorAutorizado += num(n.valorAutorizado);
    });
    return { dias:[...m.values()].sort((a, b) => a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0), fiadoRecebido:fiado, nfce };
  }
  if(aba === 'pagamentos') return { contas:[].concat(...partes.map(p => lista(p && p.contas))), saidas:[].concat(...partes.map(p => lista(p && p.saidas))) };
  if(aba === 'funcionarios'){
    const m = new Map();
    partes.forEach(p => lista(p).forEach(x => {
      const y = m.get(x.pessoa);
      if(!y){ m.set(x.pessoa, { ...x, lancamentos:lista(x.lancamentos).slice() }); return; }
      y.saidasCaixa = num(y.saidasCaixa) + num(x.saidasCaixa); y.descontadoSalario = num(y.descontadoSalario) + num(x.descontadoSalario);
      y.lancamentos.push(...lista(x.lancamentos));
    }));
    return [...m.values()].sort((a, b) => String(a.pessoa).localeCompare(String(b.pessoa), 'pt-BR'));
  }
  return [].concat(...partes.map(lista));
}

// Recorta pelo filtro: dia (de..ate), forma (nome exato; vazio = "Sem forma") e caixa (só onde o item tem caixa).
// Não mexe no que está no cache (devolve cópias).
function escFiltrar(aba, dados){
  const f = escEstado.filtro || escFiltroInicial();
  const lista = v => Array.isArray(v) ? v : [];
  const noDia = s => { const d = escDiaDe(s); return !!d && d >= f.de && d <= f.ate; };
  const formaOk = nome => !f.forma || (nome || ESC_SEM_FORMA) === f.forma;
  const caixaOk = id => !f.caixa || String(id || '') === f.caixa;
  const soForma = obj => Object.fromEntries(Object.entries(obj && typeof obj === 'object' ? obj : {}).filter(([k]) => formaOk(k)));
  if(aba === 'dia'){
    dados = Array.isArray(dados) ? { dias:dados } : (dados || {});
    return {
      dias:lista(dados.dias).filter(d => noDia(d.dia)).map(d => ({ ...d, caixas:lista(d.caixas).filter(c => caixaOk(c.caixaId)).map(c => ({ ...c, porForma:soForma(c.porForma) })) })),
      vendas:escFiltrar('vendas', dados.vendas), pagamentos:escFiltrar('pagamentos', dados.pagamentos),
    };
  }
  if(aba === 'vendas'){
    const r = dados || {};
    return { ...r,
      dias:lista(r.dias).filter(d => noDia(d.dia)).map(d => {
        if(!f.forma) return d;
        const pf = soForma(d.porForma);
        return { ...d, porForma:pf, total:escSoma(Object.values(pf), v => v) };
      }).filter(d => !f.forma || Object.keys(d.porForma).length),
      fiadoRecebido:lista(r.fiadoRecebido).filter(x => noDia(x.dia) && (!f.forma || (!x.salario && formaOk(x.forma)))),
    };
  }
  if(aba === 'pagamentos'){
    const r = dados || {};
    return { contas:lista(r.contas).filter(c => noDia(c.dataPagamento) && formaOk(c.forma)), saidas:lista(r.saidas).filter(s => noDia(s.at) && formaOk(s.forma) && caixaOk(s.caixaId)) };
  }
  if(aba === 'compras'){
    return lista(dados).filter(n => noDia(n.emissao)).map(n => f.forma ? { ...n, pagamentos:lista(n.pagamentos).filter(p => formaOk(p.forma)) } : n)
      .filter(n => !f.forma || n.pagamentos.length);
  }
  if(aba === 'funcionarios'){
    return lista(dados).map(p => {
      const lanc = lista(p.lancamentos).filter(l => noDia(l.at));
      return { ...p, lancamentos:lanc, saidasCaixa:escSoma(lanc.filter(l => l.origem !== 'salario'), l => l.valor), descontadoSalario:escSoma(lanc.filter(l => l.origem === 'salario'), l => l.valor) };
    }).filter(p => p.lancamentos.length);
  }
  if(aba === 'conferencia') return lista(dados).filter(l => noDia(l.at) && formaOk(l.forma));
  if(aba === 'notas') return lista(dados).filter(n => noDia(n.em));
  return dados;
}

// Entrou = vendas por forma + fiado recebido (sem o descontado do salário, que não entra dinheiro).
// Saiu = contas pagas por forma (vazio = "Sem forma"; a compra paga já é conta com notaChave, não soma de novo)
// + saídas manuais do caixa por forma. Recebe o que já passou por escFiltrar.
function escEntrouSaiu(vendas, pagamentos){
  const entrou = {}, saiu = {}, lista = v => Array.isArray(v) ? v : [];
  const soma = (o, k, v) => { k = k || ESC_SEM_FORMA; o[k] = Math.round(((o[k] || 0) + (Number(v) || 0)) * 100) / 100; };
  lista(vendas && vendas.dias).forEach(d => Object.entries(d.porForma || {}).forEach(([k, v]) => soma(entrou, k, v)));
  lista(vendas && vendas.fiadoRecebido).forEach(x => { if(!x.salario) soma(entrou, x.forma, x.valor); });
  lista(pagamentos && pagamentos.contas).forEach(c => soma(saiu, c.forma, c.valorPago));
  lista(pagamentos && pagamentos.saidas).forEach(s => soma(saiu, s.forma, s.valor));
  const total = o => Math.round(Object.values(o).reduce((s, v) => s + v, 0) * 100) / 100;
  return { entrou, saiu, totalEntrou:total(entrou), totalSaiu:total(saiu) };
}

async function escAbrirAba(aba){
  if(!ESC_ABAS.some(a => a[0] === aba)) aba = 'dia';
  escEstado.aba = aba;
  document.querySelectorAll('#escAbas [data-aba]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.aba === aba)));
  const el = document.getElementById('escConteudo');
  const { tenant, mes } = escEstado;
  if(!el || !tenant || !mes) return;
  if(!escEstado.filtro) escEstado.filtro = escFiltroInicial();
  el.dataset.aba = aba; el.dataset.tenant = tenant;
  const n = ++escLeitura;
  el.dataset.carregando = '1';
  const f = escEstado.filtro, meses = escMesesDoPeriodo(f.de, f.ate);
  // Só mostra "Carregando…" quando falta ler algum mês; com tudo no cache pinta direto.
  if(escAbasDaLeitura(aba).some(a => meses.some(m => !escCache.has(escChave(tenant, m, a))))) el.innerHTML = `<p class="hub-vazio">Carregando…</p>`;
  let dados, abertas = null;
  try{ [dados, abertas] = await Promise.all([escLerPeriodo(aba), aba === 'pagamentos' ? escAbertasLer(tenant) : null]); }
  catch(e){
    if(n !== escLeitura) return; // trocou de aba, mês, filtro ou cliente enquanto lia: a leitura nova pinta
    if(escSemPermissao(e)){ await escritorioVoltarEntrada(); return; }
    el.dataset.carregando = '';
    el.innerHTML = `<p class="hub-vazio">${h(ESC_SEM_REDE)}</p><button type="button" class="btn" onclick="escAbrirAba(${jsArg(aba)})">Tentar de novo</button>`;
    return;
  }
  if(n !== escLeitura) return;
  const filtrados = escFiltrar(aba, dados);
  if(aba === 'pagamentos') filtrados.abertas = abertas; // t-danfe: escAbertasHtml recorta pelo vencimento e pela forma
  escPintar(el, aba, filtrados);
  // As opções de Forma e Caixa vêm do que já foi lido: redesenha a barra e devolve o foco ao mesmo controle.
  const ativo = document.activeElement, naBarra = !!(ativo && ativo.closest && ativo.closest('#escFiltro'));
  const alvo = naBarra ? (ativo.id ? '#' + ativo.id : ativo.dataset.atalho ? `[data-atalho="${ativo.dataset.atalho}"]` : '') : '';
  escBarraAtualizar();
  if(alvo){ const novo = document.querySelector('#escFiltro ' + alvo); if(novo) novo.focus(); }
}

function escPintar(el, aba, dados){
  const f = { dia:escPintarDia, compras:escPintarCompras, pagamentos:escPintarPagamentos, funcionarios:escPintarFuncionarios, vendas:escPintarVendas, conferencia:escPintarConferencia, notas:escPintarNotas }[aba];
  el.innerHTML = f(dados);
  el.dataset.carregando = '';
  const ft = escEstado.filtro || {};
  el.dataset.filtro = [ft.de, ft.ate, ft.forma, ft.caixa].join('|');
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
  const per = escEstado.filtro || escPeriodoDoMes(); // t-esc-editar: o XML abre no período do filtro
  const exportar = `<section class="hub-status esc-filtros esc-xml" aria-label="Baixar XML">
      <div class="field"><label for="escXmlDe">De</label><input id="escXmlDe" type="date" value="${h(per.de)}"></div>
      <div class="field"><label for="escXmlAte">Até</label><input id="escXmlAte" type="date" value="${h(per.ate)}"></div>
      <div class="field"><span class="hub-rotulo">&nbsp;</span><button type="button" class="btn btn-primary" id="escXmlBtn" onclick="escBaixarXml()">Baixar XML (.zip)</button></div>
      <p class="sub esc-xml-ajuda">Planilha com todas as notas do período e os XML das autorizadas e canceladas.</p>
    </section>`;
  const aut = lista.filter(n => n.status === 'autorizada'), canc = lista.filter(n => n.status === 'cancelada');
  if(!lista.length) return escTrilha('Notas fiscais') + exportar + `<p class="hub-vazio esc-nada">Nenhuma NFC-e ${escNeste()}.</p>`;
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
  if(!doGrupo.length) corpo = `<p class="hub-vazio esc-nada">Nenhuma nota ${{ autorizada:'autorizada', cancelada:'cancelada', rejeitada:'rejeitada' }[filtro]} ${escNeste()}.</p>`;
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

// Forma da conta paga: vazia aparece "Sem forma" para o escritório completar (t-esc-editar).
const escForma = v => v ? h(v) : `<span class="esc-sem-forma">${ESC_SEM_FORMA}</span>`;

// Dia a dia (t-esc-editar, tarefa 3, maquete A): no alto os quadros Entrou e Saiu do período por forma; depois um
// bloco por dia com os caixas fechados, as compras e as saídas manuais do caixa (como antes); por fim a tabela das
// contas pagas (Pago em, Descrição, Forma, Categoria, Valor). Recebe { dias, vendas, pagamentos } já filtrados.
function escPintarDia(d){
  d = Array.isArray(d) ? { dias:d } : (d || {});
  const lista = v => Array.isArray(v) ? v : [];
  const f = escEstado.filtro || {}, es = escEntrouSaiu(d.vendas, d.pagamentos);
  const contas = lista(d.pagamentos && d.pagamentos.contas), saidas = lista(d.pagamentos && d.pagamentos.saidas);
  // Os blocos por dia: caixas e compras de escritorio_dia_a_dia; saídas de escritorio_pagamentos (que trazem o caixa).
  const mapa = new Map();
  const bloco = k => { if(!mapa.has(k)) mapa.set(k, { dia:k, caixas:[], compras:null, saidas:[] }); return mapa.get(k); };
  lista(d.dias).forEach(x => {
    if(lista(x.caixas).length) bloco(x.dia).caixas.push(...x.caixas);
    const co = x.compras || {};
    if(!f.forma && Number(co.qtd)) bloco(x.dia).compras = co; // compra não tem forma no Dia a dia: some com a forma escolhida
  });
  saidas.forEach(s => { const k = escDiaDe(s.at); if(k) bloco(k).saidas.push(s); });
  const dias = [...mapa.values()].sort((a, b) => a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0);
  if(!dias.length && !contas.length && !Object.keys(es.entrou).length && !Object.keys(es.saiu).length) return escNada('Dia a dia');
  const quadro = (id, titulo, valores, total) => {
    const formas = Object.entries(valores).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
    return `<section class="esc-es esc-es-${id}" data-es="${id}" aria-label="${titulo}">
      <h3 class="esc-es-tit">${titulo} · <span data-total>${fmt(total)}</span></h3>
      ${formas.length ? `<div class="esc-es-cards">${formas.map(([k, v]) => `<div class="esc-es-card" data-forma="${h(k)}"><span class="lab">${h(k)}</span><b>${fmt(v)}</b></div>`).join('')}</div>`
        : `<p class="hub-vazio">${id === 'entrou' ? 'Nada entrou' : 'Nada saiu'} ${escNeste()}.</p>`}
    </section>`;
  };
  const item = (titulo, sub, valor, cls) => `<div class="esc-item${cls ? ' ' + cls : ''}"><div class="esc-item-txt"><b>${titulo}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="esc-item-valor">${valor}</div></div>`;
  const blocos = dias.map(d => {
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
    const co = d.compras || {};
    if(Number(co.qtd)) linhas.push(item('Compras', escPlural(Number(co.qtd), 'nota', 'notas'), fmt(co.total)));
    (d.saidas || []).forEach(s => {
      const sub = [s.pessoa ? h(s.pessoa) : '', s.categoria ? h(ESC_CATEGORIA[s.categoria] || s.categoria) : '', s.forma ? h(s.forma) : '', s.caixaId ? h(escNomeCaixa(s.caixaId)) : ''].filter(Boolean).join(' · ');
      linhas.push(item(`Saída do caixa${escHora(s.at) ? ' às ' + h(escHora(s.at)) : ''}: ${escTexto(s.descricao)}`, sub, fmt(s.valor)));
    });
    return `<article class="esc-dia"><h3><span>${h(escData(d.dia))}</span> <small>${h(escSemana(d.dia))}</small></h3>${linhas.join('')}</article>`;
  }).join('');
  const tc = escSoma(contas, c => c.valorPago);
  // t-esc-editar 14/12/2026 (revisão final): vendas, fiado recebido e contas não têm caixa, então com um Caixa escolhido
  // Entrou/Saiu continuam somando todos os caixas; o título diz isso (o valor de cada caixa está em "Caixa fechado").
  const todos = f.caixa ? ' (todos os caixas)' : '';
  const ed = escPodeEditar(); // t-esc-editar (tarefa 4): Editar em cada linha e Nova conta só com a chave ligada
  const lc = contas.map(c => `<tr>${escTd('Pago em', h(escData(c.dataPagamento)))}${escTd('Descrição', escTexto(c.descricao))}${escTd('Forma', escForma(c.forma))}${escTd('Categoria', escTexto(c.categoria))}${escTd('Valor', fmt(c.valorPago), 'num')}${ed ? escTd('Editar', escBotaoEditar(c), 'esc-td-acao') : ''}</tr>`);
  return escTrilha('Dia a dia', escPlural(dias.length, 'dia com movimento', 'dias com movimento'))
    + `<div class="esc-es-grade">${quadro('entrou', 'Entrou' + todos, es.entrou, es.totalEntrou)}${quadro('saiu', 'Saiu' + todos, es.saiu, es.totalSaiu)}</div>`
    + `<h3 class="esc-sub-titulo">Caixas e saídas do caixa</h3>`
    + (blocos ? `<div class="esc-dias">${blocos}</div>` : `<p class="hub-vazio">Nenhum caixa fechado nem saída do caixa ${escNeste()}.</p>`)
    + escTituloContas(tc)
    + (lc.length ? `<div data-contas-pagas>${escTabela(['Pago em', 'Descrição', 'Forma', 'Categoria', 'Valor', ...(ed ? [['', false]] : [])], lc)}</div>` : `<p class="hub-vazio">Nenhuma conta paga ${escNeste()}.</p>`);
}

// Compras: notas e compras sem nota do mês; recibo e XML abrem um por vez (escritorio_compra_arquivo).
function escPintarCompras(lista){
  lista = Array.isArray(lista) ? lista : [];
  if(!lista.length) return escNada('Compras');
  const ed = escPodeEditar(); // t-esc-editar (tarefa 5): Editar em cada compra com a chave ligada
  const linhas = lista.map(n => {
    // Spec 5.2 "Editar … e nas contas dela" (t-esc-editar 14/12/2026, revisão final): cada pagamento da compra é uma conta
    // a pagar; com a chave ligada, o lápis abre a mesma janela de Editar conta (Excluir não aparece: conta de compra).
    const pags = (n.pagamentos || []).map(p => `<div class="esc-pag-compra">${h(escData(p.data))} · ${escTexto(p.forma)} · ${fmt(p.valor)}${ed && p.id ? ` <button type="button" class="btn btn-sm esc-btn-editar" data-esc-editar-conta="${h(p.id)}" aria-label="Editar pagamento da compra" onclick="escContaAbrir(${jsArg(String(p.id))})"><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button>` : ''}</div>`).join('') || '—';
    const arq = [
      n.temRecibo ? `<button type="button" class="btn btn-sm" data-recibo="${h(n.id)}" onclick="escVerArquivo(${jsArg(n.id)},'recibo')">Ver recibo</button>` : '',
      // t-danfe (17/12/2026): "Ver nota" abre a folha DANFE (o XML baixa de dentro dela), no lugar do antigo "Ver XML".
      n.temXml ? `<button type="button" class="btn btn-sm" data-ver-nota="${h(n.id)}" onclick="escVerNota(${jsArg(n.id)})">Ver nota</button>` : '',
    ].join('') || '—';
    const obs = n.obs ? `<small class="esc-nota">Escritório: ${h(n.obs)}</small>` : '';
    return `<tr>${escTd('Emissão', h(escData(n.emissao)))}${escTd('Fornecedor', escTexto(n.fornecedor) + obs)}${escTd('Origem', h(ESC_ORIGEM_COMPRA[n.origem] || n.origem || '—') + (n.conferida ? ' <span class="conf-situacao conf-s-confirmado">Conferida</span>' : ''))}${escTd('Valor', fmt(n.valor), 'num')}${escTd('Pagamento', pags)}${escTd('Arquivo', `<div class="esc-botoes">${arq}</div>`)}${ed ? escTd('Editar', escBotaoEditarCompra(n), 'esc-td-acao') : ''}</tr>`;
  });
  return escTrilha('Compras', `${escPlural(lista.length, 'compra', 'compras')} · ${fmt(escSoma(lista, n => n.valor))}`)
    + escTabela(['Emissão', 'Fornecedor', 'Origem', 'Valor', 'Pagamento', 'Arquivo', ...(ed ? [['', false]] : [])], linhas);
}

// Pagamentos: contas a pagar pagas no mês (com categoria e grupo do DRE) e saídas manuais do caixa.
function escPintarPagamentos(r){
  const contas = (r && Array.isArray(r.contas)) ? r.contas : [], saidas = (r && Array.isArray(r.saidas)) ? r.saidas : [];
  const abertas = escAbertasHtml(r && r.abertas);
  if(!contas.length && !saidas.length) return escNada('Pagamentos') + abertas;
  const tc = escSoma(contas, c => c.valorPago), ts = escSoma(saidas, s => s.valor);
  // t-esc-editar (tarefa 3): coluna Forma nas contas pagas ("Sem forma" quando vazia).
  const ed = escPodeEditar();
  const lc = contas.map(c => `<tr>${escTd('Pago em', h(escData(c.dataPagamento)))}${escTd('Descrição', escTexto(c.descricao))}${escTd('Forma', escForma(c.forma))}${escTd('Categoria', escTexto(c.categoria))}${escTd('Grupo DRE', escTexto(c.grupoDre))}${escTd('Fornecedor', escTexto(c.fornecedor))}${escTd('Valor', fmt(c.valorPago), 'num')}${ed ? escTd('Editar', escBotaoEditar(c), 'esc-td-acao') : ''}</tr>`);
  const ls = saidas.map(s => `<tr>${escTd('Quando', h(escDataHora(s.at)))}${escTd('Descrição', escTexto(s.descricao))}${escTd('Categoria', s.categoria ? h(ESC_CATEGORIA[s.categoria] || s.categoria) : '—')}${escTd('Pessoa', escTexto(s.pessoa))}${escTd('Forma', escTexto(s.forma))}${escTd('Valor', fmt(s.valor), 'num')}</tr>`);
  return escTrilha('Pagamentos', `Total ${fmt(tc + ts)}`)
    + abertas
    + escTituloContas(tc, !abertas)
    + (lc.length ? `<div data-contas-pagas>${escTabela(['Pago em', 'Descrição', 'Forma', 'Categoria', 'Grupo DRE', 'Fornecedor', 'Valor', ...(ed ? [['', false]] : [])], lc)}</div>` : `<p class="hub-vazio">Nenhuma conta paga ${escNeste()}.</p>`)
    + `<h3 class="esc-sub-titulo">Saídas do caixa <small>${fmt(ts)}</small></h3>`
    + (ls.length ? escTabela(['Quando', 'Descrição', 'Categoria', 'Pessoa', 'Forma', 'Valor'], ls) : `<p class="hub-vazio">Nenhuma saída manual do caixa ${escNeste()}.</p>`);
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
  // t-esc-editar (tarefa 3): a NFC-e vem somada por mês; só aparece com o filtro Mês (sem forma, que ela não tem).
  const nf = (r && r.nfce) || {}, comNf = escPorMes() && !(escEstado.filtro && escEstado.filtro.forma);
  const doPer = escPorMes() ? 'do mês' : 'do período';
  if(!dias.length && !fiado.length && !(comNf && (Number(nf.autorizadas) || Number(nf.canceladas)))) return escNada('Vendas');
  const somaForma = {};
  dias.forEach(d => Object.entries(d.porForma || {}).forEach(([k, v]) => { somaForma[k] = (somaForma[k] || 0) + (Number(v) || 0); }));
  const formas = Object.keys(somaForma).sort((a, b) => somaForma[b] - somaForma[a] || a.localeCompare(b));
  const total = escSoma(dias, d => d.total), tf = escSoma(fiado.filter(x => !x.salario), x => x.valor);
  const ld = dias.map(d => `<tr>${escTd('Dia', `<b>${h(escData(d.dia))}</b> <small class="esc-semana">${h(escSemana(d.dia))}</small>`)}${formas.map(k => ((d.porForma || {})[k] != null ? escTd(k, fmt(d.porForma[k]), 'num') : escTd(k, '—', 'num esc-sem'))).join('')}${escTd('Total', `<b>${fmt(d.total)}</b>`, 'num')}</tr>`);
  const rod = dias.length ? `<tfoot><tr>${escTd('Dia', 'Total ' + doPer)}${formas.map(k => escTd(k, fmt(somaForma[k]), 'num')).join('')}${escTd('Total', fmt(total), 'num')}</tr></tfoot>` : '';
  const lf = fiado.map(x => `<tr>${escTd('Dia', h(escData(x.dia)))}${escTd('Forma', h(x.forma || '—') + (x.salario ? ' <small class="esc-semana">não entra dinheiro</small>' : ''))}${escTd('Valor', fmt(x.valor), 'num')}</tr>`);
  return escTrilha('Vendas', `Receita ${fmt(total)}`)
    + `<div class="esc-resumo">
        <div><span class="lab">Receita ${doPer}</span><b>${fmt(total)}</b></div>
        <div><span class="lab">Fiado recebido</span><b>${fmt(tf)}</b></div>
        ${comNf ? `<div><span class="lab">NFC-e autorizadas</span><b>${Number(nf.autorizadas) || 0} · ${fmt(nf.valorAutorizado)}</b></div>
        <div><span class="lab">NFC-e canceladas</span><b>${Number(nf.canceladas) || 0}</b></div>` : ''}
      </div>`
    + `<h3 class="esc-sub-titulo">Receita por dia e forma</h3>`
    + (ld.length ? escTabela(['Dia', ...formas.map(k => [k, true]), 'Total'], ld, rod) : `<p class="hub-vazio">Nenhuma venda ${escNeste()}.</p>`)
    + `<h3 class="esc-sub-titulo">Fiado recebido <small>${fmt(tf)}</small></h3>`
    + (lf.length ? escTabela(['Dia', 'Forma', 'Valor'], lf) : `<p class="hub-vazio">Nenhum fiado recebido ${escNeste()}.</p>`);
}

// Conferência: os pagamentos que conferem (cartão, Pix...) com a situação marcada no Commandah.
function escPintarConferencia(lista){
  lista = Array.isArray(lista) ? lista : [];
  if(!lista.length) return escNada('Conferência');
  const cont = { a_conferir:0, confirmado:0, nao_recebido:0 };
  lista.forEach(l => { const s = ESC_SITUACAO[l.situacao] ? l.situacao : 'a_conferir'; cont[s]++; });
  // t-esc-editar (tarefa 5): com a chave ligada, cada linha ganha o seletor de situação (igual à tela do estabelecimento).
  const ed = escPodeEditar();
  const linhas = lista.map(l => {
    const s = ESC_SITUACAO[l.situacao] ? l.situacao : 'a_conferir';
    const sel = ed ? `<select class="esc-situacao-sel" data-esc-situacao data-atual="${s}" aria-label="${h('Situação do pagamento ' + (l.forma || '') + ' de ' + fmt(l.valor))}" onchange="escConferenciaEscolher(this)">${Object.keys(ESC_SITUACAO).map(k => `<option value="${k}"${k === s ? ' selected' : ''}>${h(ESC_SITUACAO[k])}</option>`).join('')}</select>` : '';
    return `<tr data-chave="${h(l.chave)}">${escTd('Quando', h(escDataHora(l.at)))}${escTd('Origem', escTexto(l.origem))}${escTd('Forma', escTexto(l.forma))}${escTd('Quem', escTexto(l.quem))}${escTd('Valor', fmt(l.valor), 'num')}${escTd('Taxa', fmt(l.taxa), 'num')}${escTd('Líquido', fmt(l.liquido), 'num')}${escTd('Previsto', l.previsto ? h(escData(l.previsto)) : '—')}${escTd('Situação', `<span class="conf-situacao conf-s-${s}">${h(ESC_SITUACAO[s])}</span>${l.nota ? `<small class="esc-nota">${h(l.nota)}</small>` : ''}${sel}`, ed ? 'esc-td-situacao' : '')}</tr>`;
  });
  return escTrilha('Conferência', `${fmt(escSoma(lista, l => l.valor))} · ${cont.confirmado} confirmado(s) · ${cont.a_conferir} a conferir · ${cont.nao_recebido} não recebido(s)`)
    + escTabela(['Quando', 'Origem', 'Forma', 'Quem', 'Valor', 'Taxa', 'Líquido', 'Previsto', 'Situação'], linhas);
}

// t-danfe (17/12/2026): lê o XML pela RPC que já existe (escritorio_compra_arquivo) e abre a folha DANFE.
// Mesma trava e mesmas regras de escVerArquivo: trocou de cliente durante a espera = descarta a resposta.
const escVerNota = singleFlight('escArquivo', async function(nota){
  const tenant = escEstado.tenant;
  let r;
  try{ r = await supabaseClient.rpc('escritorio_compra_arquivo', { p_tenant:tenant, p_nota:nota }); }
  catch(e){ r = { error:{ message:'' } }; }
  if(escEstado.tenant !== tenant) return;
  if(r.error){
    if(escSemPermissao(r.error)){ await escritorioVoltarEntrada(); return; }
    toast(ESC_SEM_REDE); return;
  }
  const xml = r.data && r.data.xml;
  if(!xml){ toast('Arquivo não encontrado.'); return; }
  danfeAbrir(String(xml));
});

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

// ---------------------------------------------------------------------------------------------------------------
// Edição de contas a pagar pelo escritório (t-esc-editar, 14/12/2026, tarefa 4; spec 5.3, maquete A). Só aparece
// com a chave "Escritório pode editar" do dono ligada (escritorio_tenants().pode_editar); o banco confere de novo
// em escritorio_contas_dados e escritorio_contas_aplicar (_escritorio_pode_editar). A janela manda só os campos que
// mudaram, por id (_contas_mesclar): um aparelho do estabelecimento com a lista velha não desfaz a edição.
const ESC_SEM_EDICAO = 'O dono desligou a edição para o seu escritório.';
let escConta = null; // { id, tenant, dados, conta, compra, inicial:{campo:valor do controle} }
function escPodeEditar(){ const t = escTenants.find(x => x.tenant === escEstado.tenant); return !!(t && t.pode_editar); }
function escSeloHtml(){
  return escPodeEditar() ? '<span class="esc-selo esc-selo-editar" data-esc-selo>Pode editar</span>'
    : '<span class="esc-selo" data-esc-selo>Só consulta</span>';
}
function escSeloAtualizar(){ const s = document.querySelector('#escritorioApp [data-esc-selo]'); if(s) s.outerHTML = escSeloHtml(); }
const escBotaoEditar = c => `<button type="button" class="btn btn-sm esc-btn-editar" data-esc-editar-conta="${h(c.id)}" aria-label="Editar ${h(c.descricao || 'conta')}" onclick="escContaAbrir(${jsArg(String(c.id || ''))})"><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button>`;
const escBotaoNova = () => `<button type="button" class="btn btn-sm esc-btn-editar" data-esc-nova-conta onclick="escContaAbrir(null)"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Nova conta a pagar</button>`;
function escTituloContas(total, comNova = true){
  return `<div class="esc-contas-topo"><h3 class="esc-sub-titulo">Contas pagas <small>${fmt(total)}</small></h3>${comNova && escPodeEditar() ? escBotaoNova() : ''}</div>`;
}
// Revisão t-esc-editar (tarefa 4, pedido do dono "contas a pagar completas"): com a chave ligada, Pagamentos mostra
// também as contas a pagar em aberto, de qualquer data (sem o período e sem a forma do filtro: ainda não foram
// pagas), por vencimento; a vencida fica em vermelho. Editar nelas dá baixa (Pago, Pago em, Valor pago, Forma).
// Vem de escritorio_contas_dados, guardado em escCache por tenant|dados até a próxima gravação.
async function escAbertasLer(tenant){
  if(!escPodeEditar()) return null;
  const k = tenant + '|dados';
  if(escCache.has(k)) return escCache.get(k);
  let r;
  try{ r = await supabaseClient.rpc('escritorio_contas_dados', { p_tenant:tenant }); }catch(e){ r = { error:{ message:'' } }; }
  if(r.error) return null; // sem a seção (chave desligada há pouco ou sem rede); o resto da aba pinta normal
  escCache.set(k, r.data || {});
  return r.data || {};
}
function escAbertasHtml(dados){
  if(!dados || !escPodeEditar()) return '';
  const hoje = escHoje(), nome = (l, id) => ((l || []).find(x => String(x.id) === String(id)) || {}).nome || '';
  // t-danfe (17/12/2026): vencimento dentro do período e mesma forma do filtro; sem vencimento ou sem forma aparece sempre.
  // 17/12 (dono): vencida e não paga aparece sempre (marcada Vencida), mesmo com vencimento antes do período.
  const f = escEstado.filtro || escFiltroInicial(), hojeF = escHoje();
  const noPeriodo = c => { const v = String(c.vencimento || '').slice(0, 10); return !escDiaRe.test(v) || (v >= f.de && v <= f.ate) || v < hojeF; };
  const formaOk = c => !f.forma || !c.formaPagamento || escSemAcento(c.formaPagamento) === escSemAcento(f.forma);
  const lista = (dados.contas || []).filter(c => !escVerdade(c.pago) && noPeriodo(c) && formaOk(c))
    .sort((a, b) => String(a.vencimento || '9999').localeCompare(String(b.vencimento || '9999')) || String(a.id).localeCompare(String(b.id)));
  const total = escSoma(lista, c => c.valor);
  const linhas = lista.map(c => {
    const venc = String(c.vencimento || '').slice(0, 10), vencida = escDiaRe.test(venc) && venc < hoje;
    return `<tr data-aberta="${h(c.id)}"${vencida ? ' class="esc-vencida"' : ''}>${escTd('Vencimento', venc ? h(escData(venc)) + (vencida ? ' <span class="esc-vencida-selo">Vencida</span>' : '') : '—')}${escTd('Descrição', escTexto(c.descricao))}${escTd('Fornecedor', escTexto(nome(dados.fornecedores, c.fornecedorId)))}${escTd('Categoria', escTexto(nome(dados.categorias, c.categoriaId)))}${escTd('Valor', escDin(c.valor), 'num')}${escTd('Editar', escBotaoEditar(c), 'esc-td-acao')}</tr>`;
  });
  return `<section class="esc-abertas" data-contas-abertas aria-label="Contas a pagar em aberto">
      <div class="esc-contas-topo"><h3 class="esc-sub-titulo">Contas a pagar em aberto <small>${fmt(total)}</small></h3>${escBotaoNova()}</div>
      <p class="sub esc-abertas-ajuda">Contas ainda não pagas com vencimento no período, mais as vencidas (as sem vencimento aparecem sempre). Para dar baixa, toque em Editar e marque Pago.</p>
      ${linhas.length ? escTabela(['Vencimento', 'Descrição', 'Fornecedor', 'Categoria', 'Valor', ['', false]], linhas) : '<p class="hub-vazio">Nenhuma conta a pagar em aberto.</p>'}
    </section>`;
}
// Mesmo nome sem acento e sem caixa: a conta gravada com 'pix' abre com "Pix" escolhido.
const escSemAcento = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
function escOpcoes(lista, atual, vazio){
  const l = lista.slice(), a = String(atual == null ? '' : atual);
  let sel = l.find(x => x.v === a) || l.find(x => a && escSemAcento(x.t) === escSemAcento(a));
  if(!sel && a){ sel = { v:a, t:a }; l.push(sel); } // valor antigo fora da lista continua escolhido (não some ao salvar)
  return `<option value="">${h(vazio)}</option>` + l.map(x => `<option value="${h(x.v)}"${sel && x === sel ? ' selected' : ''}>${h(x.t)}</option>`).join('');
}
function escGrupoDre(dados, catId){
  const cats = dados.categorias || [], c = cats.find(x => x.id === catId);
  if(!c) return '';
  const p = cats.find(x => x.id === c.parentId);
  return c.grupoDre || (p && p.grupoDre) || '';
}
// Erro das funções de edição em texto de gente. 'sem permissao' tem tratamento próprio (escContaSemPermissao).
function escContaErro(e){
  const m = String((e && e.message) || e || '');
  if(/conta de compra/.test(m)) return 'Esta conta veio de uma compra e não pode ser excluída.';
  if(/so conta a pagar/.test(m)) return 'O escritório só edita contas a pagar.';
  return ESC_SEM_REDE;
}
function escContaMsg(msg){ const el = document.getElementById('escContaErro'); if(el) el.textContent = msg || ''; }
// A chave foi desligada com o painel aberto: mensagem fixa, relê escritorio_tenants() (selo e botões) e trava a janela.
async function escContaSemPermissao(){
  escContaMsg(ESC_SEM_EDICAO);
  document.querySelectorAll('#modalRoot [data-esc-conta-acao]').forEach(b => { b.disabled = true; });
  toast(ESC_SEM_EDICAO, 'erro');
  let r;
  try{ r = await supabaseClient.rpc('escritorio_tenants'); }catch(e){ r = { error:{ message:'' } }; }
  if(r.error){ if(escSemPermissao(r.error)){ closeModal(); await escritorioVoltarEntrada(); } return; }
  escTenants = Array.isArray(r.data) ? r.data : escTenants;
  escSeloAtualizar();
  escAbrirAba(escEstado.aba);
}

async function escContaAbrir(id){
  const tenant = escEstado.tenant;
  if(!tenant || !escPodeEditar()) return;
  let r;
  try{ r = await supabaseClient.rpc('escritorio_contas_dados', { p_tenant:tenant }); }catch(e){ r = { error:{ message:'' } }; }
  if(escEstado.tenant !== tenant) return;
  if(r.error){
    if(escSemPermissao(r.error)){ openModal('Editar conta a pagar', `<p id="escContaErro" class="dono-erro" role="alert"></p><div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button></div>`); document.querySelector('#modalRoot .modal').classList.add('janela-padrao', 'janela-m', 'esc-conta-janela'); await escContaSemPermissao(); return; }
    toast(ESC_SEM_REDE, 'erro'); return;
  }
  const dados = r.data || {};
  escCache.set(tenant + '|dados', dados);
  const conta = id ? (dados.contas || []).find(c => String(c.id) === String(id)) : null;
  if(id && !conta){ toast('Esta conta não existe mais. A lista foi atualizada.'); escContaRecarregar(); return; }
  const c = conta || {};
  const compra = !!conta && (dados.compras || []).map(String).includes(String(conta.id));
  const forn = (dados.fornecedores || []).map(f => ({ v:String(f.id), t:f.nome || 'Sem nome' }));
  const cats = (dados.categorias || []).map(x => ({ v:String(x.id), t:x.nome || 'Sem nome' }));
  const formas = (dados.formas || []).map(x => ({ v:String(x), t:String(x) }));
  const bancos = (dados.contasBancarias || []).map(x => ({ v:String(x), t:String(x) }));
  const num = v => (v == null || v === '' || isNaN(Number(v))) ? '' : String(Number(v));
  const pago = escVerdade(c.pago);
  const nome = (escEu && escEu.nome) || 'Você';
  openModal(conta ? 'Editar conta a pagar' : 'Nova conta a pagar', `<div class="esc-conta-form" id="escContaForm">
      ${compra ? '<p class="sub esc-conta-compra">Conta lançada por uma compra: dá para corrigir os dados, mas não excluir.</p>' : ''}
      <div class="field esc-conta-largo"><label for="escCtDescricao">Descrição</label><input id="escCtDescricao" maxlength="200" value="${h(c.descricao || '')}"></div>
      <div class="field"><label for="escCtFornecedor">Fornecedor</label><select id="escCtFornecedor">${escOpcoes(forn, c.fornecedorId, 'Sem fornecedor')}</select></div>
      <div class="field"><label for="escCtCategoria">Categoria</label><select id="escCtCategoria" onchange="escContaGrupo()">${escOpcoes(cats, c.categoriaId, 'Sem categoria')}</select></div>
      <div class="field"><label for="escCtGrupo">Grupo do DRE</label><input id="escCtGrupo" disabled value="${h(escGrupoDre(dados, c.categoriaId) || '—')}"></div>
      <div class="field"><label for="escCtValor">Valor</label><input id="escCtValor" type="number" inputmode="decimal" min="0.01" step="0.01" value="${h(num(c.valor))}"></div>
      <div class="field"><label for="escCtVencimento">Vencimento</label><input id="escCtVencimento" type="date" value="${h(String(c.vencimento || '').slice(0, 10))}"></div>
      <label class="kh-ligar esc-conta-pago"><input id="escCtPago" type="checkbox"${pago ? ' checked' : ''} onchange="escContaPago()"> Pago</label>
      <div class="field"><label for="escCtPagoEm">Pago em</label><input id="escCtPagoEm" type="date" value="${h(String(c.dataPagamento || '').slice(0, 10))}"${pago ? '' : ' disabled'}></div>
      <div class="field"><label for="escCtValorPago">Valor pago</label><input id="escCtValorPago" type="number" inputmode="decimal" min="0" step="0.01" value="${h(num(c.valorPago))}"${pago ? '' : ' disabled'}></div>
      <div class="field"><label for="escCtForma">Forma de pagamento</label><select id="escCtForma">${escOpcoes(formas, c.formaPagamento, 'Sem forma')}</select></div>
      <div class="field"><label for="escCtConta">Pago com a conta</label><select id="escCtConta">${escOpcoes(bancos, c.contaOrigem, bancos.length ? 'Escolha' : 'Nenhuma cadastrada')}</select></div>
      <div class="field"><label for="escCtDocumento">Documento</label><input id="escCtDocumento" maxlength="80" value="${h(c.documento || '')}"></div>
      <div class="field esc-conta-largo"><label for="escCtObs">Observação</label><textarea id="escCtObs" maxlength="500">${h(c.observacoes || '')}</textarea></div>
      <p class="sub esc-conta-registro esc-conta-largo" data-esc-registro>Fica registrado: ${h(nome)} (escritório), com o valor antigo.</p>
      <p id="escContaErro" class="dono-erro esc-conta-largo" role="alert"></p>
    </div>
    <div class="consumer-modal-actions">
      <button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button>
      ${conta && !compra ? `<button type="button" class="consumer-delete" data-esc-conta-acao data-esc-excluir onclick="escContaExcluir()">Excluir</button>` : ''}
      <button type="button" class="consumer-save" data-esc-conta-acao data-esc-salvar onclick="escContaSalvar()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button>
    </div>`);
  document.querySelector('#modalRoot .modal').classList.add('janela-padrao', 'janela-m', 'esc-conta-janela');
  document.getElementById('modalRoot').dataset.fecharFora = 'nao'; // formulário: só fecha por Cancelar ou pelo X
  escConta = { id:conta ? String(conta.id) : null, tenant, dados, conta, compra, inicial:escContaLer() };
  setTimeout(() => { const d = document.getElementById('escCtDescricao'); if(d) d.focus(); }, 0);
}
const escVerdade = v => !(v == null || v === false || v === 0 || v === '' || v === 'false');
function escContaGrupo(){
  const s = document.getElementById('escCtCategoria'), g = document.getElementById('escCtGrupo');
  if(s && g && escConta) g.value = escGrupoDre(escConta.dados, s.value) || '—';
}
function escContaPago(){
  const p = document.getElementById('escCtPago').checked, em = document.getElementById('escCtPagoEm'), vp = document.getElementById('escCtValorPago');
  em.disabled = vp.disabled = !p;
  if(p){
    if(!em.value) em.value = escHoje();
    if(!Number(vp.value)) vp.value = (Number(document.getElementById('escCtValor').value) || 0).toFixed(2);
  }
}
// Valores dos controles como vão para a conta (mesmos campos de savePayableAccount em gestao/contas.js).
function escContaLer(){
  const v = id => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
  const pago = !!(document.getElementById('escCtPago') || {}).checked;
  const n = id => { const x = parseFloat(v(id)); return Number.isFinite(x) ? Math.round(x * 100) / 100 : null; };
  return { descricao:v('escCtDescricao'), fornecedorId:v('escCtFornecedor') || null, categoriaId:v('escCtCategoria') || null,
    valor:n('escCtValor'), vencimento:v('escCtVencimento'), pago, dataPagamento:pago ? v('escCtPagoEm') : '',
    valorPago:pago ? (n('escCtValorPago') || 0) : 0, formaPagamento:v('escCtForma'), contaOrigem:v('escCtConta'),
    documento:v('escCtDocumento'), observacoes:v('escCtObs') };
}
// Depois de gravar: as abas que mostram contas (Dia a dia, Pagamentos, Compras e as em aberto) leem de novo, em todos os meses do
// cliente (a data de pagamento pode ter mudado de mês), e a aba atual é redesenhada. Compras entrou na revisão final
// (t-esc-editar 14/12/2026): a aba mostra a forma e a data dos pagamentos da compra, que vêm das contas.
function escContaRecarregar(){
  const t = escEstado.tenant + '|';
  [...escCache.keys()].forEach(k => { if(k.startsWith(t) && /\|(dia|pagamentos|compras|dados)$/.test(k)) escCache.delete(k); });
  escAbrirAba(escEstado.aba);
}
async function escContaEnviar(upserts, deletes){
  const x = escConta;
  let r;
  try{ r = await supabaseClient.rpc('escritorio_contas_aplicar', { p_tenant:x.tenant, p_upserts:upserts, p_delete_ids:deletes }); }
  catch(e){ r = { error:{ message:'' } }; }
  if(escConta !== x) return false;
  if(r.error){
    if(escSemPermissao(r.error)){ await escContaSemPermissao(); return false; }
    escContaMsg(escContaErro(r.error)); return false;
  }
  return true;
}
const escContaSalvar = singleFlight('escContaSalvar', async function(){
  const x = escConta; if(!x) return;
  const d = escContaLer();
  // Revisão t-esc-editar: conta nova confere tudo; conta já gravada confere só o que mudou na janela (conta antiga com
  // valor 0 ou sem vencimento continua podendo receber a forma ou a categoria).
  const mudou = k => !x.id || JSON.stringify(d[k]) !== JSON.stringify(x.inicial[k]);
  if((mudou('descricao') && !d.descricao) || (mudou('valor') && !(d.valor > 0)) || (mudou('vencimento') && !escDiaRe.test(d.vencimento))){ escContaMsg('Preencha descrição, valor e vencimento.'); return; }
  if(d.pago && (mudou('pago') || mudou('dataPagamento')) && !escDiaRe.test(d.dataPagamento)){ escContaMsg('Preencha a data do pagamento.'); return; }
  escContaMsg('');
  let patch;
  if(x.id){
    // Só o que mudou na janela: o resto da conta fica como está no servidor.
    patch = { id:x.id };
    Object.keys(d).forEach(k => { if(JSON.stringify(d[k]) !== JSON.stringify(x.inicial[k])) patch[k] = d[k]; });
    if(Object.keys(patch).length === 1){ closeModal(); escConta = null; return; }
  } else {
    patch = { id:uid(), tipo:'pagar', ...d, lancamento:escHoje(), frequencia:'Mensal', repetitionIndex:1, repetitionCount:1, createdAt:new Date().toISOString() };
  }
  if(!await escContaEnviar([patch], [])) return;
  closeModal(); escConta = null;
  toast(x.id ? 'Conta salva.' : 'Conta a pagar criada.');
  escContaRecarregar();
});
const escContaExcluir = singleFlight('escContaExcluir', async function(){
  const x = escConta; if(!x || !x.id || x.compra) return;
  if(!await confirmarAcao('Excluir esta conta?', { message:'Ela sai das contas a pagar do estabelecimento. Fica registrado no histórico do dono.' })) return;
  if(!await escContaEnviar([], [x.id])) return;
  closeModal(); escConta = null;
  toast('Conta excluída.');
  escContaRecarregar();
});

// ---------------------------------------------------------------------------------------------------------------
// Conferência e compras editadas pelo escritório (t-esc-editar, 14/12/2026, tarefa 5; spec 5.2 e 5.5, maquete A).
// Só com a chave ligada (escPodeEditar); o banco confere de novo (escritorio_conferencia_aplicar e
// escritorio_compra_salvar, _escritorio_pode_editar). 'sem permissao' usa o mesmo tratamento da conta
// (escContaSemPermissao: mensagem fixa, relê escritorio_tenants, tira os controles).

// Conferência: a troca no seletor grava na hora; "Não recebido" pede a observação antes (obrigatória, como na tela
// do estabelecimento). O seletor volta logo para a situação gravada: só muda quando o servidor confirmar.
let escConfPendente = null; // { chave, tenant } aguardando a observação do "Não recebido"
function escConferenciaEscolher(sel){
  const tr = sel.closest('tr'), chave = tr && tr.dataset.chave, status = sel.value, atual = sel.dataset.atual || 'a_conferir';
  if(!chave || status === atual) return;
  sel.value = atual;
  if(status !== 'nao_recebido'){ escConferenciaMarcar(chave, status, null); return; }
  escConfPendente = { chave, tenant:escEstado.tenant };
  openModal('Marcar como não recebido', `<div class="esc-conta-form esc-conf-form" id="escConfForm">
      <div class="field esc-conta-largo"><label for="escConfNota">Observação (obrigatória)</label><textarea id="escConfNota" maxlength="500" placeholder="Ex.: não apareceu no extrato do dia"></textarea></div>
      <p class="sub esc-conta-compra esc-conta-largo">É só um registro: a venda, o caixa e o fiado não mudam.</p>
      <p class="sub esc-conta-registro esc-conta-largo">Fica registrado: ${h((escEu && escEu.nome) || 'Você')} (escritório), com o valor antigo.</p>
      <p id="escContaErro" class="dono-erro esc-conta-largo" role="alert"></p>
    </div>
    <div class="consumer-modal-actions">
      <button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button>
      <button type="button" class="consumer-save" data-esc-conta-acao data-esc-conf-ok onclick="escConferenciaNaoRecebido()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Marcar</button>
    </div>`);
  document.querySelector('#modalRoot .modal').classList.add('janela-padrao', 'janela-m', 'esc-conta-janela');
  document.getElementById('modalRoot').dataset.fecharFora = 'nao';
  setTimeout(() => { const n = document.getElementById('escConfNota'); if(n) n.focus(); }, 0);
}
function escConferenciaNaoRecebido(){
  const x = escConfPendente, nota = String((document.getElementById('escConfNota') || {}).value || '').trim();
  if(!x || x.tenant !== escEstado.tenant){ closeModal(); return; }
  if(!nota){ escContaMsg('Informe a observação: o que aconteceu com esse pagamento.'); return; }
  escConferenciaMarcar(x.chave, 'nao_recebido', nota);
}
// Depois de gravar, a linha muda no que já foi lido (todos os meses guardados do cliente) e a aba é redesenhada do
// guardado: sem ler o mês de novo (a conferência é a leitura mais pesada do painel).
function escConferenciaNoCache(tenant, chave, status, nota){
  [...escCache.keys()].filter(k => k.startsWith(tenant + '|') && k.endsWith('|conferencia')).forEach(k => {
    const l = escCache.get(k);
    if(Array.isArray(l)) escCache.set(k, l.map(x => x && x.chave === chave ? { ...x, situacao:status, nota:status === 'nao_recebido' ? nota : null } : x));
  });
}
const escConferenciaMarcar = singleFlight('escConferenciaMarcar', async function(chave, status, nota){
  const tenant = escEstado.tenant;
  if(!tenant || !escPodeEditar()) return;
  let r;
  try{ r = await supabaseClient.rpc('escritorio_conferencia_aplicar', { p_tenant:tenant, p_keys:[chave], p_status:status, p_note:status === 'nao_recebido' ? nota : null }); }
  catch(e){ r = { error:{ message:'' } }; }
  if(escEstado.tenant !== tenant) return;
  if(r.error){
    if(escSemPermissao(r.error)){ await escContaSemPermissao(); return; }
    const msg = /observacao/.test(String(r.error.message || '')) ? 'Informe a observação: o que aconteceu com esse pagamento.' : ESC_SEM_REDE;
    if(document.getElementById('escConfForm')) escContaMsg(msg); else toast(msg, 'erro');
    return;
  }
  if(document.getElementById('escConfForm')){ closeModal(); escConfPendente = null; }
  escConferenciaNoCache(tenant, chave, status, nota);
  toast(status === 'confirmado' ? 'Pagamento confirmado.' : status === 'nao_recebido' ? 'Pagamento marcado como não recebido.' : 'Pagamento de volta para conferir.');
  if(escEstado.aba === 'conferencia') escAbrirAba('conferencia');
});

// Compras: Editar abre a janela no molde da conta (fornecedor do cadastro, emissão e observação do escritório).
let escCompra = null; // { id, tenant, inicial:{campo:valor do controle} }
const escBotaoEditarCompra = n => `<button type="button" class="btn btn-sm esc-btn-editar" data-esc-editar-compra="${h(n.id)}" aria-label="Editar compra de ${h(n.fornecedor || 'fornecedor')}" onclick="escCompraAbrir(${jsArg(String(n.id || ''))})"><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button>`;
// A compra como veio de escritorio_compras, procurada nos meses guardados do cliente.
function escCompraDoCache(tenant, id){
  for(const [k, l] of escCache){
    if(!k.startsWith(tenant + '|') || !k.endsWith('|compras') || !Array.isArray(l)) continue;
    const n = l.find(x => x && String(x.id) === String(id));
    if(n) return n;
  }
  return null;
}
async function escCompraAbrir(id){
  const tenant = escEstado.tenant;
  if(!tenant || !escPodeEditar()) return;
  const n = escCompraDoCache(tenant, id);
  if(!n){ toast('Esta compra não está mais na lista. A lista foi atualizada.'); escCompraRecarregar(); return; }
  // Fornecedores do cadastro: os mesmos da janela da conta (escritorio_contas_dados, guardado até a próxima gravação).
  let dados = escCache.get(tenant + '|dados');
  if(!dados){
    let r;
    try{ r = await supabaseClient.rpc('escritorio_contas_dados', { p_tenant:tenant }); }catch(e){ r = { error:{ message:'' } }; }
    if(escEstado.tenant !== tenant) return;
    if(r.error){
      if(escSemPermissao(r.error)){ openModal('Editar compra', `<p id="escContaErro" class="dono-erro" role="alert"></p><div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button></div>`); document.querySelector('#modalRoot .modal').classList.add('janela-padrao', 'janela-m', 'esc-conta-janela'); await escContaSemPermissao(); return; }
      toast(ESC_SEM_REDE, 'erro'); return;
    }
    dados = r.data || {};
    escCache.set(tenant + '|dados', dados);
  }
  const forn = (dados.fornecedores || []).map(f => ({ v:String(f.id), t:f.nome || 'Sem nome' }));
  const nome = (escEu && escEu.nome) || 'Você';
  const resumo = [ESC_ORIGEM_COMPRA[n.origem] || n.origem || '', n.fornecedor || '', fmt(n.valor)].filter(Boolean).join(' · ');
  openModal('Editar compra', `<div class="esc-conta-form" id="escCompraForm">
      <p class="sub esc-conta-compra esc-conta-largo">${h(resumo)}</p>
      <div class="field"><label for="escCpFornecedor">Fornecedor</label><select id="escCpFornecedor">${escOpcoes(forn, n.fornecedorId || '', 'Sem fornecedor')}</select></div>
      <div class="field"><label for="escCpEmissao">Emissão</label><input id="escCpEmissao" type="date" value="${h(escDiaDe(n.emissao))}"></div>
      <div class="field esc-conta-largo"><label for="escCpObs">Observação do escritório</label><textarea id="escCpObs" maxlength="500">${h(n.obs || '')}</textarea></div>
      <p class="sub esc-conta-compra esc-conta-largo">O valor e os itens da compra não mudam por aqui.</p>
      <p class="sub esc-conta-registro esc-conta-largo" data-esc-registro>Fica registrado: ${h(nome)} (escritório), com o valor antigo.</p>
      <p id="escContaErro" class="dono-erro esc-conta-largo" role="alert"></p>
    </div>
    <div class="consumer-modal-actions">
      <button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button>
      <button type="button" class="consumer-save" data-esc-conta-acao data-esc-compra-salvar onclick="escCompraSalvar()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button>
    </div>`);
  document.querySelector('#modalRoot .modal').classList.add('janela-padrao', 'janela-m', 'esc-conta-janela');
  document.getElementById('modalRoot').dataset.fecharFora = 'nao';
  escCompra = { id:String(n.id), tenant, inicial:escCompraLer() };
  setTimeout(() => { const f = document.getElementById('escCpFornecedor'); if(f) f.focus(); }, 0);
}
function escCompraLer(){
  const v = id => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
  return { fornecedor_id:v('escCpFornecedor'), emissao:v('escCpEmissao'), contabilidade_obs:v('escCpObs') };
}
// Depois de gravar: Compras e Dia a dia (que soma as compras do dia) leem de novo em todos os meses do cliente
// (a emissão pode ter mudado de mês).
function escCompraRecarregar(){
  const t = escEstado.tenant + '|';
  [...escCache.keys()].forEach(k => { if(k.startsWith(t) && /\|(dia|compras)$/.test(k)) escCache.delete(k); });
  escAbrirAba(escEstado.aba);
}
function escCompraErro(e){
  const m = String((e && e.message) || e || '');
  if(/fornecedor invalido/.test(m)) return 'Escolha um fornecedor do cadastro.';
  if(/emissao invalida/.test(m)) return 'Data de emissão inválida.';
  if(/observacao invalida/.test(m)) return 'A observação pode ter até 500 letras.';
  if(/compra nao encontrada/.test(m)) return 'Esta compra não existe mais.';
  if(/compra cancelada/.test(m)) return 'Esta compra foi cancelada e não pode ser editada.';
  if(/compra ja tratada/.test(m)) return 'Esta compra sem nota já foi conferida, paga ou entrou no estoque: para trocar o fornecedor, o estabelecimento precisa desfazer a entrada antes.';
  return ESC_SEM_REDE;
}
const escCompraSalvar = singleFlight('escCompraSalvar', async function(){
  const x = escCompra; if(!x) return;
  const d = escCompraLer(), campos = {};
  Object.keys(d).forEach(k => { if(d[k] !== x.inicial[k]) campos[k] = d[k]; });
  if(!Object.keys(campos).length){ closeModal(); escCompra = null; return; }
  if('fornecedor_id' in campos && !campos.fornecedor_id){ escContaMsg('Escolha um fornecedor do cadastro.'); return; }
  if('emissao' in campos && !escDiaRe.test(campos.emissao)){ escContaMsg('Preencha a data de emissão.'); return; }
  escContaMsg('');
  let r;
  try{ r = await supabaseClient.rpc('escritorio_compra_salvar', { p_tenant:x.tenant, p_nota:x.id, p_campos:campos }); }
  catch(e){ r = { error:{ message:'' } }; }
  if(escCompra !== x) return;
  if(r.error){
    if(escSemPermissao(r.error)){ await escContaSemPermissao(); return; }
    escContaMsg(escCompraErro(r.error)); return;
  }
  closeModal(); escCompra = null;
  toast('Compra salva.');
  escCompraRecarregar();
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

function escLimparPainel(){ escEu = null; escConta = null; escCompra = null; escConfPendente = null; escTenants = []; escCache = new Map(); escLendo = new Map(); escLeitura++; escEstado = { tenant:'', mes:'', aba:'dia', filtro:null }; }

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
