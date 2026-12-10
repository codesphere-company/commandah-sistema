/* ============ WHATSAPP: CONVERSAS (25/11, etapa 2) ============
   Tela WhatsApp no menu lateral (dono, admin, caixa; plano Pro). Lê whatsapp_conversas e whatsapp_mensagens pela
   RLS e envia/abre foto pela Edge Function "whatsapp" (enviar_texto, midia). Sem Realtime: consulta periódica,
   como o caixa por operador. Aviso de mensagem nova (toast, som, contador na lateral) em qualquer tela.
   Plano: docs/superpowers/plans/2026-11-25-whatsapp-etapa2.md.
   Tráfego (25/11, egress do Supabase estourou): o aviso de 10 s busca só as conversas com não lidas (poucas
   colunas, sem mensagens) e nada roda com a aba escondida; a conversa aberta é consultada a cada 4 s só nesta tela. */
let waAvisosTimer = null, waTelaTimer = null;
let waProCache = { uid:null, pro:null, conectado:null };   // situação do plano por usuário (uma consulta por login)
let waBaseAviso = null, waBaseUid = null;                  // maior ultima_em já avisada (por usuário)
let waNaoLidasTotal = 0;
let waConvs = [], waMsgs = [], waAberta = null, waFiltro = 'todas', waBuscaTxt = '', waCarregou = false;
let waEnviando = false, waChatAssinatura = '';
const WA_FALHA = 'Não foi possível falar com o WhatsApp agora. Tente de novo em alguns segundos.';

async function waInvocar(body){
  try {
    const r = await supabaseClient.functions.invoke('whatsapp', { body });
    if(r.error){ let c=null; try { c = await r.error.context.json(); } catch(e){ /* sem corpo */ } return { ...(c && typeof c==='object' ? c : {}), ok:false, erro:(c&&c.erro)||WA_FALHA }; } // etapa 3: mantém o 'enviadas' do erro
    return r.data || { ok:false, erro:WA_FALHA };
  } catch(e){ return { ok:false, erro:WA_FALHA }; }
}
// Plano Pro e conexão: pergunta à função uma vez por usuário logado.
async function waPlano(){
  const uid = currentUser && currentUser.id;
  if(waProCache.uid===uid && waProCache.pro!==null) return waProCache;
  const s = await waInvocar({ action:'situacao' });
  if(!s.ok) return { uid, pro:null, conectado:null };
  waProCache = { uid, pro:s.plano_pro===true, conectado:s.situacao==='conectado' };
  return waProCache;
}

/* ---------- Aviso em qualquer tela ---------- */
function waIniciarAvisos(){
  if(waAvisosTimer) return;
  waAvisosTimer = setInterval(waTickAvisos, 10000);
  setTimeout(waTickAvisos, 1500);
}
async function waTickAvisos(){
  if(!currentUser || !hasPerm('whatsapp') || !isCloudMode() || document.hidden) return;
  const p = await waPlano(); if(!p.pro) return;
  const { data, error } = await supabaseClient.from('whatsapp_conversas')
    .select('jid,nome_contato,telefone,nao_lidas,ultima_em,ultima_texto,ultima_direcao').gt('nao_lidas', 0).limit(100);
  // Etapa 3 (t75): a pessoa pode ter saído do sistema enquanto a consulta voltava.
  if(error || !Array.isArray(data) || !currentUser) return;
  const total = data.reduce((s,c)=>s+(Number(c.nao_lidas)||0), 0);
  const maior = data.reduce((m,c)=>Math.max(m, waMs(c.ultima_em)), 0);
  const naTela = activeView==='whatsapp' && !document.hidden;
  // Primeira consulta do usuário: o que chegou até 15 s antes (o intervalo do aviso) ainda toca; o mais antigo
  // só entra no contador. Sem isso, mensagem que chegasse entre o login e a primeira consulta não avisava.
  if(waBaseUid!==currentUser.id){ waBaseUid = currentUser.id; waBaseAviso = Date.now()-15000; }
  // Revisão final: só avisa se a última mensagem é do cliente (resposta pelo celular da lanchonete não toca).
  const novas = data.filter(c=>c.ultima_direcao==='entrada' && waMs(c.ultima_em)>waBaseAviso && !(naTela && c.jid===waAberta));
  const semAviso = currentUser.semAvisoWhatsapp===true; // 02/12 (dono): desligado no cadastro do colaborador
  if(novas.length && !semAviso) waAvisar(novas.sort((a,b)=>waMs(b.ultima_em)-waMs(a.ultima_em))[0], novas.length);
  if(maior>waBaseAviso) waBaseAviso = maior;
  waDefinirContador(semAviso ? 0 : total);
  waChecarQueda();
  // Na tela, o que mudou de não lidas (outro aparelho leu, chegou mensagem) entra na lista sem consulta extra.
  if(waConvs.length) waSincronizarNaoLidas(data);
}
const waMs = s => Date.parse(s||'') || 0;
function waSincronizarNaoLidas(naoLidas){
  const mapa = new Map(naoLidas.map(c=>[c.jid, c]));
  let mudou = false;
  waConvs.forEach(c=>{ const n = mapa.has(c.jid) ? Number(mapa.get(c.jid).nao_lidas)||0 : 0; if(c.nao_lidas!==n && !(c.jid===waAberta && activeView==='whatsapp')){ c.nao_lidas = n; mudou = true; } });
  if(mudou) waDesenharLista();
}
function waDefinirContador(n){
  if(n===waNaoLidasTotal) return;
  waNaoLidasTotal = n;
  if(typeof renderRibbonTabs==='function') renderRibbonTabs();
}
function waNomeConversa(c){ return (c && (c.nome_contato || (c.telefone && waFormatarNumero(c.telefone)))) || 'Contato'; }
/* ---------- Reforço 06/12: aviso de queda e fila ---------- */
// O número saiu sem o estabelecimento pedir (logout pelo celular, bloqueio): faixa no topo para quem usa o
// WhatsApp, até reconectar. Confere no máximo 1 vez por minuto (whatsapp_queda, só leitura no banco).
let waQuedaUlt = 0;
async function waChecarQueda(){
  if(Date.now() - waQuedaUlt < 60000) return;
  waQuedaUlt = Date.now();
  let q = null;
  try { const { data, error } = await supabaseClient.rpc('whatsapp_queda'); if(!error) q = Array.isArray(data) ? data[0] : data; } catch(e){ return; }
  const root = document.getElementById('localModeRoot'); if(!root) return;
  const atual = root.querySelector('.wa-queda');
  const caiu = q && q.situacao!=='conectado' && q.caiu_em;
  if(!caiu){ if(atual){ atual.remove(); applyTopBannerOffset(); } return; }
  if(atual) return;
  const hora = new Date(q.caiu_em).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
  const el = document.createElement('div');
  // 09/12 (escolha do dono): barra fina de ponta a ponta, no molde da faixa da conexão (.si-faixa); a faixa grande
  // centralizada abria uma tira escura vazia em toda a largura e empurrava o sistema.
  el.className = 'si-faixa wa-queda'; el.setAttribute('role','alert');
  el.innerHTML = '<span class="si-dot" aria-hidden="true"></span><span class="si-texto"></span><button type="button" class="si-faixa-btn">Reconectar</button>';
  el.querySelector('.si-texto').innerHTML = '<b>WhatsApp desconectado desde ' + h(hora) + '.</b> Contas e cobranças não saem até reconectar.';
  el.querySelector('button').addEventListener('click', ()=>{ if(typeof switchView==='function') switchView('whatsapp'); });
  root.appendChild(el); applyTopBannerOffset();
}
// Conta que passou do ritmo foi para a fila: diz quando sai.
function waFilaTexto(esperaS){
  const quando = new Date(Date.now() + (Number(esperaS)||0)*1000).toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' });
  return 'Na fila do WhatsApp: sai por volta das ' + quando + ' (para não bloquear o número).';
}

function waAvisar(c, qtd){
  waBip();
  const root = document.getElementById('toastRoot'); if(!root) return;
  root.querySelectorAll('.toast.wa-toast').forEach(t=>t.remove());
  const el = document.createElement('div');
  el.className = 'toast wa-toast'; el.setAttribute('role','status');
  el.innerHTML = `<span><b>Nova mensagem no WhatsApp</b><br>${h(waNomeConversa(c))}${qtd>1?` e mais ${qtd-1}`:''}: ${h(String(c.ultima_texto||'').slice(0,80))}</span>
    <span class="wa-toast-acoes"><button type="button" class="op-btn primary" data-wa="responder">Responder</button><button type="button" class="op-btn" data-wa="depois">Depois</button></span>`;
  el.querySelector('[data-wa="responder"]').onclick = ()=>{ el.remove(); waAbrirConversa(c.jid, true); };
  el.querySelector('[data-wa="depois"]').onclick = ()=>el.remove();
  root.appendChild(el);
  setTimeout(()=>el.remove(), 15000);
}
// Som curto pelo WebAudio (sem arquivo). O navegador pode bloquear antes do primeiro clique: aí fica só o aviso.
function waBip(){
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; if(!Ctx) return;
    const ctx = waBip.ctx || (waBip.ctx = new Ctx());
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.18);
  } catch(e){ /* sem som */ }
}

/* ---------- Tela ---------- */
function waAbrirConversa(jid, trocarTela){
  waAberta = jid; waMsgs = []; waMsgsCarregadas = false; waChatAssinatura = '';
  const cli = document.querySelector('#view-whatsapp .wa-cliente'); if(cli) cli.dataset.membro = '';
  waNotaCache = {}; // visual C: relê a última nota ao abrir outra conversa
  if(trocarTela && activeView!=='whatsapp') openRibbonView('whatsapp','WhatsApp');
  else renderWhatsApp();
  waCarregarMensagens(true);
}
function renderWhatsApp(){
  const v = document.getElementById('view-whatsapp'); if(!v) return;
  if(!v.querySelector('.wa-tela, .wa-pro')){
    v.innerHTML = `<div class="wa-carregando sub" style="padding:24px">Abrindo o WhatsApp…</div>`;
    waEntrar();
    return;
  }
  if(v.querySelector('.wa-tela')){ waDesenharLista(); waDesenharChat(); waDesenharCliente(); }
  waLigarTela();
}
async function waEntrar(){
  const v = document.getElementById('view-whatsapp');
  const p = await waPlano();
  if(activeView!=='whatsapp' || !v) return;
  if(p.pro===false){
    v.innerHTML = `<div class="wa-pro"><h3>WhatsApp no Commandah faz parte do plano Pro</h3>
      <ul class="sub"><li>Conversas do WhatsApp da lanchonete dentro do sistema, com aviso quando chega mensagem.</li><li>Mandar a conta da comanda com Pix copia e cola e QR.</li><li>No fiado, a conta vai sozinha na hora que a comanda fecha.</li></ul>
      <p class="sub">Para ligar, fale com a equipe do Commandah.</p></div>`;
    return;
  }
  v.innerHTML = `<div class="wa-tela">
    <aside class="wa-lista" aria-label="Conversas">
      ${hasPerm('whatsapp')?`<button type="button" class="op-btn wa-config" onclick="openWhatsAppSettings()"><span class="b-ic" aria-hidden="true">${ICN.gear}</span> Configurar WhatsApp</button>`:''}<!-- 05/12: a configuração saiu de Configurações e fica aqui -->
      ${p.conectado===null ? '' : `<span class="wa-status ${p.conectado?'is-ok':'is-off'}">${p.conectado ? '● Conectado' : '● Desconectado'}</span>`}<!-- 08/12 (visual C): conexão sempre à vista -->
      <input id="waPesquisa" type="search" placeholder="Pesquisar conversa" aria-label="Pesquisar conversa" oninput="waBuscaTxt=this.value;waDesenharLista()">
      <div class="wa-filtros" role="group" aria-label="Filtro"><button type="button" class="wa-filtro ativo" data-f="todas" onclick="waTrocarFiltro('todas')">Todas</button><button type="button" class="wa-filtro" data-f="nao" onclick="waTrocarFiltro('nao')">Não lidas</button><button type="button" class="wa-filtro" data-f="conta" onclick="waTrocarFiltro('conta')">Conta enviada</button><button type="button" class="wa-filtro" data-f="falhas" onclick="waTrocarFiltro('falhas')">Não enviadas <span class="wa-filtro-num" hidden></span></button></div>
      <div class="wa-conversas"></div>
    </aside>
    <section class="wa-chat-area" aria-label="Conversa">
      <header class="wa-chat-topo"><button type="button" class="wa-voltar op-btn" onclick="waVoltarLista()" aria-label="Voltar para as conversas">〈 Voltar</button><b class="wa-chat-nome"></b></header>
      ${p.conectado===false ? `<p class="wa-desconectado">WhatsApp desconectado. O administrador conecta em <b>Configurar WhatsApp</b>, no topo da lista de conversas.</p>` : ''}
      <div class="wa-faixa" hidden></div>
      <div class="wa-chat" aria-live="polite"></div>
      <div class="wa-respostas"></div>
      <div class="wa-compor"><textarea id="waTexto" rows="2" maxlength="4096" placeholder="Escreva a mensagem (Enter envia, Shift+Enter quebra linha)" aria-label="Mensagem"></textarea><button type="button" id="waEnviar" class="op-btn primary" onclick="waEnviar()">Enviar</button></div>
      <p class="wa-erro-envio" role="alert"></p>
    </section>
    <aside class="wa-cliente" aria-label="Cliente"></aside>
  </div>`;
  document.getElementById('waTexto').addEventListener('keydown', e=>{ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); waEnviar(); } });
  await waCarregarConversas(true);
  if(typeof fiadoWaCarregarEnvios==='function') fiadoWaCarregarEnvios(); // etapa 4: contador de Não enviadas
  if(waAberta) waCarregarMensagens(true);
  waDesenharChat(); waDesenharCliente();
  waLigarTela();
}
function waLigarTela(){
  if(waTelaTimer) return;
  waTelaTimer = setInterval(()=>{
    if(activeView!=='whatsapp'){ clearInterval(waTelaTimer); waTelaTimer=null; return; }
    if(document.hidden) return;
    waTelaVolta++;
    if(waTelaVolta % 6 === 0 && typeof fiadoWaCarregarEnvios==='function') fiadoWaCarregarEnvios().then(()=>{ if(waFiltro==='falhas') waDesenharLista(); }); // etapa 4: a cada 30 s
    waCarregarConversas(false); if(waAberta) waCarregarMensagens(false, false);
  }, 5000);
}
// Revisão final (25/11, egress): com a tela aberta, depois da primeira carga só vem o que mudou — conversas com
// última mensagem mais nova, mensagens novas da conversa aberta e, a cada 3 voltas, a situação (✓✓) das últimas
// saídas ainda não lidas. As não lidas de outras conversas chegam pelo aviso de 10 s (waSincronizarNaoLidas).
let waTelaVolta = 0, waMsgsCarregadas = false;
const WA_COLS_CONV = 'jid,telefone,nome_contato,member_id,nao_lidas,ultima_texto,ultima_em,ultima_direcao';
const WA_COLS_MSG = 'evo_id,direcao,tipo,texto,arquivo_nome,mime,enviada_por,situacao,criada_em';
// Desde quando buscar: a linha mais nova menos 60 s de folga. A hora do WhatsApp vem em segundos inteiros e a
// da resposta enviada pelo Commandah em milissegundos; sem a folga, mensagem do mesmo segundo ficava de fora.
// O que vier repetido é descartado pelo evo_id/jid.
function waMaisNovo(linhas, campo){ const m = linhas.reduce((x,l)=>Math.max(x, waMs(l[campo])), 0); return new Date(Math.max(0, m - 60000)).toISOString(); }
async function waCarregarConversas(completo){
  const desde = !completo && waCarregou ? waMaisNovo(waConvs, 'ultima_em') : null;
  let q = supabaseClient.from('whatsapp_conversas').select(WA_COLS_CONV);
  q = desde ? q.gt('ultima_em', desde) : q.order('ultima_em', { ascending:false }).limit(200);
  const { data, error } = await q;
  if(error || !Array.isArray(data)) return;
  if(desde){
    const mapa = new Map(waConvs.map(c=>[c.jid, c]));
    const mudou = data.filter(c=>JSON.stringify(mapa.get(c.jid))!==JSON.stringify(c));
    if(!mudou.length) return;
    mudou.forEach(c=>mapa.set(c.jid, c));
    waConvs = [...mapa.values()].sort((a,b)=>waMs(b.ultima_em)-waMs(a.ultima_em));
  } else { waConvs = data; waCarregou = true; }
  waDefinirContador(waConvs.reduce((s,c)=>s+(Number(c.nao_lidas)||0), 0));
  waDesenharLista(); waDesenharCliente();
}
async function waCarregarMensagens(marcar, completo = true){
  const jid = waAberta; if(!jid) return;
  const incremental = !completo && waMsgsCarregadas && waMsgs.length;
  let data, error;
  if(incremental){
    ({ data, error } = await supabaseClient.from('whatsapp_mensagens').select(WA_COLS_MSG)
      .eq('jid', jid).gt('criada_em', waMaisNovo(waMsgs, 'criada_em')).order('criada_em', { ascending:true }).limit(80));
    if(error || !Array.isArray(data) || jid!==waAberta) return;
    const ja = new Set(waMsgs.map(m=>m.evo_id));
    const novas = data.filter(m=>!ja.has(m.evo_id));
    let mudou = novas.length > 0;
    waMsgs = waMsgs.concat(novas);
    const pendentes = waMsgs.slice(-10).filter(m=>m.direcao==='saida' && m.situacao!=='lida' && m.situacao!=='erro' && m.evo_id).map(m=>m.evo_id);
    if(pendentes.length && waTelaVolta % 3 === 0){
      const r = await supabaseClient.from('whatsapp_mensagens').select('evo_id,situacao').in('evo_id', pendentes);
      if(!r.error && Array.isArray(r.data) && jid===waAberta){
        const sit = new Map(r.data.map(x=>[x.evo_id, x.situacao]));
        waMsgs.forEach(m=>{ if(sit.has(m.evo_id) && sit.get(m.evo_id)!==m.situacao){ m.situacao = sit.get(m.evo_id); mudou = true; } });
      }
    }
    if(mudou) waDesenharChat();
  } else {
    ({ data, error } = await supabaseClient.from('whatsapp_mensagens').select(WA_COLS_MSG)
      .eq('jid', jid).order('criada_em', { ascending:false }).limit(80));
    if(error || !Array.isArray(data) || jid!==waAberta) return;
    waMsgs = data.reverse(); waMsgsCarregadas = true;
    waDesenharChat();
  }
  const c = waConvs.find(x=>x.jid===jid);
  if(marcar || (c && c.nao_lidas>0)){
    const r = await supabaseClient.rpc('whatsapp_marcar_lida', { p_jid: jid });
    if(!r.error && c){ c.nao_lidas = 0; waDesenharLista(); waDefinirContador(waConvs.reduce((s,x)=>s+(Number(x.nao_lidas)||0),0)); }
  }
}
function waTrocarFiltro(f){
  waFiltro = f;
  if(f==='falhas' && typeof fiadoWaCarregarEnvios==='function') fiadoWaCarregarEnvios().then(()=>{ if(waFiltro==='falhas') waDesenharLista(); });
  document.querySelectorAll('#view-whatsapp .wa-filtro').forEach(b=>b.classList.toggle('ativo', b.dataset.f===f));
  waDesenharLista();
}
function waVoltarLista(){ waAberta = null; waMsgs = []; waMsgsCarregadas = false; const t=document.querySelector('#view-whatsapp .wa-tela'); if(t) t.classList.remove('chat-aberto'); waDesenharChat(); waDesenharCliente(); waDesenharLista(); }
function waHora(iso){ const d=new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}); }
function waDia(iso){
  const d=new Date(iso); if(isNaN(d)) return '';
  const hoje=new Date(), ontem=new Date(Date.now()-86400000);
  if(d.toDateString()===hoje.toDateString()) return 'Hoje';
  if(d.toDateString()===ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR');
}
// Etapa 3: conversa de cliente com comanda aberta e conta enviada (aguardando o Pix).
function waContaEnviada(c){ return !!(c && c.member_id && (state.sales||[]).some(s=>s.status==='open' && s.memberId===c.member_id && s.contaEnviada)); }
function waDesenharLista(){
  const box = document.querySelector('#view-whatsapp .wa-conversas'); if(!box) return;
  if(waFiltro==='falhas' && typeof fiadoWaDesenharEnvios==='function'){ fiadoWaDesenharEnvios(box); return; } // etapa 4
  const termo = waBuscaTxt.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const lista = waConvs.filter(c=>(waFiltro!=='nao' || c.nao_lidas>0) && (waFiltro!=='conta' || waContaEnviada(c)) && (!termo || waNomeConversa(c).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(termo) || String(c.telefone||'').includes(termo.replace(/\D/g,'')||'§')));
  if(!lista.length){ box.innerHTML = `<p class="sub wa-vazio">${waCarregou ? (waConvs.length ? 'Nenhuma conversa com esse filtro.' : 'Nenhuma conversa ainda. Quando um cliente mandar mensagem, ela aparece aqui.') : 'Carregando…'}</p>`; return; }
  box.innerHTML = lista.map(c=>`<button type="button" class="wa-conversa ${c.jid===waAberta?'ativa':''} ${c.nao_lidas>0?'nao-lida':''}" onclick="waAbrirConversa(${jsArg(c.jid)})">
      <span class="wa-conv-topo"><b>${h(waNomeConversa(c))}</b><small>${h(c.ultima_em ? (waDia(c.ultima_em)==='Hoje' ? waHora(c.ultima_em) : waDia(c.ultima_em)) : '')}</small></span>
      <span class="wa-conv-baixo"><span class="wa-conv-texto">${c.ultima_direcao==='saida'?'Você: ':''}${h(String(c.ultima_texto||''))}</span>${c.nao_lidas>0?`<span class="wa-conv-num">${Number(c.nao_lidas)}</span>`:''}</span>
    </button>`).join('');
}
const WA_SITUACAO = { enviada:'✓', entregue:'✓✓', lida:'✓✓ lida', erro:'não enviada' };
function waDesenharChat(){
  const tela = document.querySelector('#view-whatsapp .wa-tela'); if(!tela) return;
  waDesenharFaixa(tela);
  tela.classList.toggle('chat-aberto', !!waAberta);
  const chat = tela.querySelector('.wa-chat'), nome = tela.querySelector('.wa-chat-nome'), resp = tela.querySelector('.wa-respostas');
  const c = waConvs.find(x=>x.jid===waAberta);
  nome.textContent = waAberta ? waNomeConversa(c) + (c && c.telefone && c.nome_contato ? ' · ' + waFormatarNumero(c.telefone) : '') : '';
  const enviar = document.getElementById('waEnviar'), texto = document.getElementById('waTexto');
  // Revisão final: durante o envio o botão fica travado mesmo com redesenho (evita mandar duas vezes).
  if(enviar) enviar.disabled = !waAberta || waEnviando; if(texto) texto.disabled = !waAberta;
  if(!waAberta){ waChatAssinatura = ''; chat.innerHTML = `<p class="sub wa-vazio">Escolha uma conversa à esquerda.</p>`; resp.innerHTML=''; return; }
  // Revisão final: renderAll() redesenha a toda hora; o chat só é refeito quando as mensagens mudam, e só desce
  // para o fim se a pessoa já estava no fim ou chegou mensagem nova (não atrapalha quem lê o histórico).
  const assinatura = waAberta + '|' + waMsgsCarregadas + '|' + waMsgs.map(m=>m.evo_id + ':' + (m.situacao||'')).join(',');
  if(assinatura===waChatAssinatura) { waDesenharRespostas(resp); return; }
  const qtdAntes = Number(chat.dataset.qtd||0), noFim = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60, topo = chat.scrollTop;
  waChatAssinatura = assinatura; chat.dataset.qtd = waMsgs.length;
  let dia = '';
  chat.innerHTML = waMsgs.map(m=>{
    const d = waDia(m.criada_em), sep = d!==dia ? `<div class="wa-dia">${h(d)}</div>` : ''; dia = d;
    let corpo;
    if(m.tipo==='imagem') corpo = `<span class="wa-midia-rotulo">Foto</span>${m.texto?`<span class="wa-texto">${h(m.texto)}</span>`:''}<button type="button" class="op-btn wa-ver-midia" onclick="waVerMidia(${jsArg(m.evo_id)},'imagem',null)">Ver foto</button>`;
    else if(m.tipo==='documento') corpo = `<span class="wa-midia-rotulo">${h(m.arquivo_nome||'Documento')}</span>${m.texto?`<span class="wa-texto">${h(m.texto)}</span>`:''}<button type="button" class="op-btn wa-ver-midia" onclick="waVerMidia(${jsArg(m.evo_id)},'documento',${jsArg(m.arquivo_nome||'documento.pdf')})">Abrir PDF</button>`;
    else if(m.tipo==='audio') corpo = `<span class="wa-midia-rotulo">Áudio recebido — ouça no celular da lanchonete</span>`;
    else if(m.tipo==='outro') corpo = `<span class="wa-texto">${h(m.texto||'Mensagem que o Commandah não mostra — veja no celular')}</span>`;
    else corpo = `<span class="wa-texto">${h(m.texto||'')}</span>`;
    const meta = `<small class="wa-meta">${m.direcao==='saida' && m.enviada_por ? h(m.enviada_por)+' · ' : ''}${h(waHora(m.criada_em))}${m.direcao==='saida' && m.situacao ? ' · '+h(WA_SITUACAO[m.situacao]||'') : ''}</small>`;
    return `${sep}<div class="wa-bolha ${m.direcao==='saida'?'saida':'entrada'}">${corpo}${meta}</div>`;
  }).join('') || `<p class="sub wa-vazio">${waMsgsCarregadas ? 'Sem mensagens nos últimos 90 dias.' : 'Carregando a conversa…'}</p>`;
  chat.scrollTop = (noFim || waMsgs.length > qtdAntes) ? chat.scrollHeight : topo;
  waDesenharRespostas(resp);
}
/* 10/12 (dono, visual A): cliente com fiado que mandou foto ou PDF nos últimos 3 dias = provável comprovante.
   Faixa no topo da conversa com "Dar baixa e desbloquear": abre o pagamento do fiado já com o valor da dívida e o Pix,
   sem maquininha (o Pix já caiu na chave do clube). Pagando tudo, o cliente fica liberado. A pessoa confere no banco. */
const WA_COMPROVANTE_DIAS = 3;
function waDesenharFaixa(tela){
  const box = tela.querySelector('.wa-faixa'); if(!box) return;
  const c = waAberta ? waConvs.find(x=>x.jid===waAberta) : null;
  const m = c && c.member_id ? (state.members||[]).find(x=>x.id===c.member_id) : null;
  const deve = m ? Math.max(0, Number(m.debt)||0) : 0;
  const desde = Date.now() - WA_COMPROVANTE_DIAS*864e5;
  const arquivo = m && deve > TOLERANCIA_CENTAVO && waMsgs.some(x=>x.direcao==='entrada' && (x.tipo==='imagem' || x.tipo==='documento') && waMs(x.criada_em) >= desde);
  const chave = arquivo ? m.id + '|' + deve + '|' + memberBlockedByDebt(m) : '';
  if(box.dataset.chave===chave) return;
  box.dataset.chave = chave;
  if(!arquivo){ box.hidden = true; box.innerHTML = ''; return; }
  const nome = typeof contaWhatsappPrimeiroNome==='function' ? contaWhatsappPrimeiroNome(m.name) : m.name;
  const pode = hasPerm('contas') || hasPerm('receber-fiado');
  box.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg>`
    + `<div class="wa-faixa-txt"><b>${h(nome)} mandou um comprovante</b><span>Fiado em aberto: ${fmt(deve)}${memberBlockedByDebt(m) ? ' · cliente bloqueado' : ''}. Confira no app do banco antes.</span></div>`
    + (pode ? `<button type="button" class="op-btn primary" onclick="waBaixaComprovante(${jsArg(m.id)})">Dar baixa e desbloquear</button>` : '');
  box.hidden = false;
}
function waBaixaComprovante(memberId){
  if(!(state.members||[]).some(x=>x.id===memberId)) return;
  window.selectedFiadoMemberId = memberId;
  openFiadoEntry('payment', 'comprovante');
}
function waDesenharRespostas(resp){
  // Respostas prontas: só as que têm o dado configurado.
  const prontas = [];
  const pix = String((state.settings||{}).pixKey||'').trim();
  if(pix) prontas.push(['Chave Pix', 'Nossa chave Pix: ' + pix]);
  const hor = waHorarioHoje(); if(hor) prontas.push(['Horário da cozinha', hor]);
  resp.innerHTML = prontas.map(([rot,txt])=>`<button type="button" class="wa-pronta" onclick="waUsarPronta(${jsArg(txt)})">${h(rot)}</button>`).join('');
}
function waHorarioHoje(){
  const kh = (state.settings||{}).kitchenHours; if(!kh || !kh.ativo) return '';
  const d = (kh.dias||{})[new Date().getDay()]; if(!d) return '';
  return d.fechado ? 'Hoje a cozinha não abre.' : `Hoje a cozinha funciona das ${d.abre||'11:00'} às ${d.fecha||'22:00'}.`;
}
function waUsarPronta(txt){ const t=document.getElementById('waTexto'); if(!t) return; t.value = t.value ? t.value + '\n' + txt : txt; t.focus(); }
/* ---------- Visual C (08/12/2026, escolha do dono): painel "Enviar para o cliente" ----------
   Dono: "acho simples, falta botão para enviar as coisas por whats". Cada coisa do cliente numa linha com o valor e o
   botão: conta da comanda, fiado, nota fiscal, extrato do mês, cardápio, Pix de outro valor e foto/arquivo. Conta e
   fiado usam as janelas que já existiam (abrirMandarConta, abrirMandarCobranca); o resto abre uma janela com a prévia. */
const WA_ARQ_MAX = 4 * 1024 * 1024; // revisão #591: o base64 cresce 1/3; 4 MB vira ~5,4 MB no pedido, com folga
let waNotaCache = {};   // member_id -> { carregando } | { id, numero, em, saleId } | { nada:true }
let waEnvioAtual = null, waEnvioEnviando = false;
function waLinhaEnvio(titulo, sub, botao, acao, opc){
  const o = opc || {};
  return `<div class="wa-env${o.alerta?' is-alerta':''}"><div class="wa-env-txt"><b>${h(titulo)}</b>${sub?`<span>${h(sub)}</span>`:''}</div>${botao?`<button type="button" class="op-btn${o.principal?' primary':''}" onclick="${acao}">${h(botao)}</button>`:''}</div>`;
}
function waLinhasGerais(){
  const c = typeof cardapioCfg==='function' ? cardapioCfg() : {};
  return (c.ligado && c.codigo ? waLinhaEnvio('Cardápio digital', 'Link com fotos e preços', 'Mandar link', 'waMandarCardapio()') : '')
    + `<div class="wa-env"><div class="wa-env-txt"><b>Pix de outro valor</b></div><input id="waPixValor" type="text" inputmode="decimal" placeholder="R$ 0,00" aria-label="Valor do Pix"><button type="button" class="op-btn" onclick="waMandarPix()">Mandar</button></div>`
    + `<button type="button" class="op-btn wa-env-arquivo" onclick="document.getElementById('waArquivo').click()">+ Foto ou arquivo do computador</button><input id="waArquivo" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" hidden onchange="waEscolheuArquivo(this)">`;
}
function waVendasDoMes(m){
  const agora = new Date(), ini = new Date(agora.getFullYear(), agora.getMonth(), 1).getTime();
  return (state.sales||[]).filter(s=>s && s.memberId===m.id && !s.canceled && s.status==='closed' && Date.parse(s.closedAt||s.openedAt||'') >= ini)
    .sort((a,b)=>String(a.closedAt||a.openedAt).localeCompare(String(b.closedAt||b.openedAt)));
}
function waDesenharCliente(){
  const box = document.querySelector('#view-whatsapp .wa-cliente'); if(!box) return;
  if(!waAberta){ box.innerHTML = ''; box.dataset.membro = ''; return; }
  const c = waConvs.find(x=>x.jid===waAberta);
  const m = c && c.member_id ? (state.members||[]).find(x=>x.id===c.member_id) : null;
  if(m){
    const aberta = (state.sales||[]).find(s=>s.status==='open' && s.memberId===m.id);
    const deve = Math.max(0, Number(m.debt)||0), mes = waVendasDoMes(m), nota = waNotaCache[m.id];
    if(!nota) waCarregarNota(m);
    const chave = m.id+'|'+(aberta?aberta.id+(aberta.contaEnviada?'e':'')+contaWhatsappTotais(aberta).total:'')+'|'+deve+'|'+mes.length+'|'+JSON.stringify(nota||{});
    if(box.dataset.membro===chave) return;
    const pix = document.getElementById('waPixValor'), pixTxt = pix ? pix.value : '';
    box.dataset.membro = chave;
    let linhas = '';
    if(aberta){
      const t = contaWhatsappTotais(aberta), itens = (aberta.items||[]).filter(i=>!i.canceled).length;
      linhas += contaWhatsappPode(aberta)
        ? waLinhaEnvio('Conta da comanda' + (aberta.orderNumber ? ' #' + aberta.orderNumber : ''), itens + (itens===1?' item':' itens') + ' · ' + fmt(t.total) + ' · com Pix', 'Mandar conta', `abrirMandarConta(${jsArg(aberta.id)})`, { principal:true })
        : waLinhaEnvio('Comanda aberta' + (aberta.orderNumber ? ' #' + aberta.orderNumber : ''), fmt(t.total), '', '');
      if(aberta.contaEnviada && typeof contaEnviadaSelo==='function') linhas += contaEnviadaSelo(aberta);
    }
    if(deve > TOLERANCIA_CENTAVO) linhas += waLinhaEnvio('Fiado: ' + fmt(deve), 'Link ou Pix para pagar', cobrancaWhatsappPode(m) ? 'Cobrar' : '', `abrirMandarCobranca(${jsArg(m.id)})`, { alerta:true });
    if(nota && nota.id) linhas += waLinhaEnvio('Nota fiscal de ' + new Date(nota.em).toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' }), 'NFC-e nº ' + (nota.numero||'') + ' · link de consulta da SEFAZ', 'Mandar nota', `waMandarNota(${jsArg(m.id)})`);
    if(mes.length) linhas += waLinhaEnvio('Extrato do mês', mes.length + (mes.length===1?' compra':' compras') + ' em ' + new Date().toLocaleDateString('pt-BR', { month:'long' }), 'Mandar extrato', `waMandarExtrato(${jsArg(m.id)})`);
    box.innerHTML = `<div class="wa-cli-topo"><span class="wa-cli-ini" aria-hidden="true">${h(String(m.name||'?').trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase())}</span><div class="wa-cli-quem"><b>${h(m.name)}</b><span>${m.code ? 'Cota ' + h(m.code) : 'Cliente'}${aberta ? '' : ' · sem comanda aberta'}</span></div><button type="button" class="op-btn" onclick="waVincular(null)">Trocar</button></div>
      <h4>Enviar para o cliente</h4>${linhas}${waLinhasGerais()}`;
    const pix2 = document.getElementById('waPixValor'); if(pix2 && pixTxt) pix2.value = pixTxt;
    return;
  }
  if(box.dataset.membro==='busca' && box.querySelector('#waBuscaCliente')) return;
  box.dataset.membro = 'busca';
  box.innerHTML = `<h4>Vincular a um cliente</h4><p class="sub">Ligue esta conversa ao cadastro para ver a conta, o fiado e as notas.</p>
    <input id="waBuscaCliente" type="search" placeholder="Nome ou cota" aria-label="Buscar cliente por nome ou cota" oninput="waBuscarCliente(this.value)"><div class="wa-opcoes-cliente"></div>
    <h4>Enviar</h4>${waLinhasGerais()}`;
}
// Última NFC-e autorizada das compras do cliente (90 dias), lida uma vez por cliente.
async function waCarregarNota(m){
  waNotaCache[m.id] = { carregando:true };
  const desde = Date.now() - 90*86400000;
  const ids = (state.sales||[]).filter(s=>s && s.memberId===m.id && s.status==='closed' && Date.parse(s.closedAt||'') >= desde).map(s=>s.id).slice(-60);
  if(!ids.length){ waNotaCache[m.id] = { nada:true }; return; }
  const { data, error } = await supabaseClient.from('nfce_notas').select('id,numero,created_at,sale_id').eq('status','autorizada').eq('ambiente', 1).in('sale_id', ids).order('created_at', { ascending:false }).limit(1);
  // revisão #591: só nota de produção (ambiente 1); erro de rede não vira "sem nota" (tenta de novo no próximo desenho)
  if(error){ delete waNotaCache[m.id]; return; }
  waNotaCache[m.id] = data && data[0] ? { id:data[0].id, numero:data[0].numero, em:data[0].created_at, saleId:data[0].sale_id } : { nada:true };
  waDesenharCliente();
}
function waOla(m){ const n = m && typeof contaWhatsappPrimeiroNome==='function' ? contaWhatsappPrimeiroNome(m.name) : ''; return `Olá${n ? ', ' + n : ''}! Aqui é ${(state.settings && state.settings.clubName) || 'a lanchonete'}.`; }
// Janela comum: prévia do que vai e botão Mandar. envio = { titulo, previa (html), botao, fazer:()=>Promise<resposta da função>, depois(r) }.
// revisão #591: jidEsperado = conversa de quando o operador tocou. Se ele trocou de conversa durante a busca da nota
// ou a leitura do arquivo, não abre a prévia (senão mandaria para o cliente errado).
function waAbrirEnvio(envio, jidEsperado){
  if(!waAberta) return;
  if(jidEsperado && jidEsperado!==waAberta){ toast('Você trocou de conversa. Toque de novo para mandar.'); return; }
  waEnvioAtual = { ...envio, jid:waAberta };
  openModal(envio.titulo, `<div class="conta-wa"><div class="conta-wa-previa">${envio.previa}</div>
    <p class="wa-erro" id="waEnvioErro" role="alert"></p>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button><button type="button" class="consumer-save" id="waEnvioBtn" onclick="waConfirmarEnvio()">${h(envio.botao)}</button></div></div>`);
  if(typeof cobModal==='function') cobModal();
}
async function waConfirmarEnvio(){
  const atual = waEnvioAtual; if(!atual || waEnvioEnviando) return;
  const btn = document.getElementById('waEnvioBtn'), err = document.getElementById('waEnvioErro');
  waEnvioEnviando = true; if(btn){ btn.disabled = true; btn.textContent = 'Mandando…'; } if(err) err.textContent = '';
  let r; try { r = await atual.fazer(atual.jid); } finally { waEnvioEnviando = false; }
  if(!r || !r.ok){ if(btn){ btn.disabled = false; btn.textContent = atual.botao; } if(err) err.textContent = (r && r.erro) || WA_FALHA; return; }
  waEnvioAtual = null; closeModal();
  if(r.na_fila) toast(waFilaTexto(r.espera_s)); else toast('Enviado pelo WhatsApp.');
  if(atual.depois) atual.depois(r, atual.jid);
  if(atual.jid===waAberta) waCarregarMensagens(false, false);
  waCarregarConversas(false);
}
const waPrevia = t => h(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
function waAbrirEnvioTexto(titulo, texto, botao, log, jidEsperado){
  waAbrirEnvio({ titulo, botao, previa:waPrevia(texto), fazer:jid=>waInvocar({ action:'enviar_texto', jid, texto }), depois:()=>{ if(log) logAction(log); } }, jidEsperado);
}
function waMandarCardapio(){
  const c = waConvs.find(x=>x.jid===waAberta), m = c && c.member_id ? (state.members||[]).find(x=>x.id===c.member_id) : null;
  waAbrirEnvioTexto('Mandar o cardápio', `${waOla(m)}\nVeja nosso cardápio com fotos e preços:\n${cardapioUrl()}`, 'Mandar cardápio');
}
function waMandarExtrato(memberId){
  const m = (state.members||[]).find(x=>x.id===memberId); if(!m) return;
  const mes = waVendasDoMes(m), total = mes.reduce((t,s)=>t + contaWhatsappTotais(s).total, 0);
  const linhas = mes.slice(-40).map(s=>`${new Date(s.closedAt||s.openedAt).toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' })}${s.orderNumber ? ' · comanda ' + s.orderNumber : ''} — ${fmt(contaWhatsappTotais(s).total)}`);
  const deve = Math.max(0, Number(m.debt)||0);
  const texto = [waOla(m), `Suas compras em ${new Date().toLocaleDateString('pt-BR', { month:'long' })}:`, ...(mes.length > 40 ? ['(as 40 mais recentes)'] : []), ...linhas, `*Total do mês: ${fmt(total)}*`, ...(deve > TOLERANCIA_CENTAVO ? [`Em aberto no fiado: ${fmt(deve)}`] : [])].join('\n');
  waAbrirEnvioTexto('Mandar extrato do mês', texto, 'Mandar extrato', 'Extrato do mês mandado pelo WhatsApp para ' + m.name);
}
async function waMandarNota(memberId){
  const m = (state.members||[]).find(x=>x.id===memberId), n = waNotaCache[memberId]; if(!m || !n || !n.id) return;
  const jid0 = waAberta;
  const { data, error } = await supabaseClient.from('nfce_notas').select('xml,numero').eq('id', n.id).maybeSingle();
  let url = '';
  try { const doc = new DOMParser().parseFromString(String((data && data.xml) || ''), 'text/xml'); url = nfceXmlText(doc, 'qrCode'); } catch(e){ url = ''; }
  if(error || !/^https:\/\/[^\s]+$/.test(url)){ toast('Não achei o link de consulta desta nota.', 'erro'); return; }
  const venda = (state.sales||[]).find(s=>s.id===n.saleId);
  const texto = `${waOla(m)}\nSua nota fiscal (NFC-e nº ${data.numero||n.numero||''} de ${new Date(n.em).toLocaleDateString('pt-BR')}${venda ? ', ' + fmt(contaWhatsappTotais(venda).total) : ''}):\n${url}`;
  waAbrirEnvioTexto('Mandar nota fiscal', texto, 'Mandar nota', 'NFC-e nº ' + (data.numero||'') + ' mandada pelo WhatsApp para ' + m.name, jid0);
}
function waMandarPix(){
  const el = document.getElementById('waPixValor');
  const valor = Math.round(parseFloat(String(el ? el.value : '').replace(/[^\d,.-]/g,'').replace(/\.(?=\d{3}(\D|$))/g,'').replace(',','.')) * 100) / 100;
  if(!(valor > 0)){ toast('Digite o valor do Pix.', 'erro'); if(el) el.focus(); return; }
  const falta = contaWhatsappPixFalta(valor); if(falta){ toast(falta, 'erro'); return; }
  let brcode, qr; try { brcode = contaWhatsappBrCode(valor); qr = contaWhatsappQrPng(brcode); } catch(e){ toast(e.message, 'erro'); return; }
  const c = waConvs.find(x=>x.jid===waAberta), m = c && c.member_id ? (state.members||[]).find(x=>x.id===c.member_id) : null;
  const texto = `${waOla(m)}\nSegue o Pix de *${fmt(valor)}*. Copie o código da próxima mensagem ou leia o QR.\nChave Pix: ${contaWhatsappChavePix()}`;
  waAbrirEnvio({ titulo:'Mandar Pix', botao:'Mandar Pix de ' + fmt(valor),
    previa:(qr ? `<img class="conta-wa-img" alt="QR do Pix de ${h(fmt(valor))}" src="data:image/png;base64,${qr}">` : '') + waPrevia(texto + '\n\n' + brcode + '\n\n' + CONTA_WA_RODAPE),
    fazer:jid=>waInvocar({ action:'enviar_conta', jid, texto, brcode, qr_png:qr, rodape:CONTA_WA_RODAPE, valor, member_id:m ? m.id : undefined }),
    depois:()=>{ if(el) el.value = ''; logAction('Pix de ' + fmt(valor) + ' mandado pelo WhatsApp' + (m ? ' para ' + m.name : '')); } });
}
function waEscolheuArquivo(input){
  const f = input.files && input.files[0], jid0 = waAberta; input.value = '';
  if(!f) return;
  if(!['image/png','image/jpeg','image/webp','application/pdf'].includes(f.type)){ toast('Mande foto (PNG, JPG ou WebP) ou PDF.', 'erro'); return; }
  if(f.size > WA_ARQ_MAX){ toast('Arquivo grande demais: até 4 MB.', 'erro'); return; }
  const leitor = new FileReader();
  leitor.onload = ()=>{
    const b64 = String(leitor.result||'').replace(/^data:[^,]*,/, ''), foto = f.type.startsWith('image/');
    waAbrirEnvio({ titulo:foto ? 'Mandar foto' : 'Mandar arquivo', botao:'Mandar',
      previa:(foto ? `<img class="conta-wa-img" alt="Foto escolhida" src="data:${h(f.type)};base64,${h(b64)}">` : `<b>${h(f.name)}</b>`) + `<label class="wa-legenda">Legenda (opcional)<input id="waLegenda" type="text" maxlength="1000"></label>`,
      fazer:jid=>waInvocar({ action:'enviar_arquivo', jid, base64:b64, mime:f.type, nome:f.name, legenda:(document.getElementById('waLegenda')||{}).value || '' }) }, jid0);
  };
  leitor.onerror = ()=>toast('Não deu para ler o arquivo.', 'erro');
  leitor.readAsDataURL(f);
}
function waBuscarCliente(txt){
  const box = document.querySelector('#view-whatsapp .wa-opcoes-cliente'); if(!box) return;
  const t = String(txt||'').trim().toLowerCase();
  if(!t){ box.innerHTML=''; return; }
  const achados = (state.members||[]).filter(m=>m.active!==false && !m.archived && (String(m.code||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')===t || String(m.name||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(t))).slice(0,8);
  box.innerHTML = achados.length ? achados.map(m=>`<button type="button" class="wa-opcao-cliente" onclick="waVincular(${jsArg(m.id)})">${m.code?`<b>${h(m.code)}</b> · `:''}${h(m.name)}</button>`).join('') : `<p class="sub">Nenhum cliente encontrado.</p>`;
}
async function waVincular(memberId){
  const jid = waAberta; if(!jid) return;
  const r = await supabaseClient.rpc('whatsapp_vincular_cliente', { p_jid: jid, p_member_id: memberId });
  if(r.error){ toast('Não deu para ligar a conversa ao cliente.', 'erro'); return; }
  const c = waConvs.find(x=>x.jid===jid); if(c) c.member_id = memberId;
  const box = document.querySelector('#view-whatsapp .wa-cliente'); if(box) box.dataset.membro = '';
  waDesenharCliente();
}
async function waEnviar(){
  const t = document.getElementById('waTexto'), b = document.getElementById('waEnviar'), err = document.querySelector('#view-whatsapp .wa-erro-envio');
  if(!t || !waAberta || waEnviando) return; // revisão final: um envio por vez, mesmo com o botão redesenhado
  const texto = t.value.trim(); if(!texto) return;
  const jid = waAberta;
  waEnviando = true;
  if(b){ b.disabled = true; b.textContent = 'Enviando…'; }
  if(err) err.textContent = '';
  let r;
  try { r = await waInvocar({ action:'enviar_texto', jid, texto }); } finally { waEnviando = false; }
  if(b){ b.disabled = !waAberta; b.textContent = 'Enviar'; }
  if(!r.ok){ if(err) err.textContent = r.erro || WA_FALHA; return; } // o texto fica no campo para tentar de novo
  if(t.value.trim()===texto) t.value = '';
  if(jid===waAberta){
    waMsgs.push({ evo_id:r.mensagem && r.mensagem.evo_id, direcao:'saida', tipo:'texto', texto, enviada_por:(currentUser&&currentUser.name)||'', situacao:'enviada', criada_em:(r.mensagem&&r.mensagem.criada_em)||new Date().toISOString() });
    waDesenharChat();
  }
  waCarregarConversas(false);
}
async function waVerMidia(evoId, tipo, nome){
  const r = await waInvocar({ action:'midia', evo_id: evoId });
  if(!r.ok){ toast(r.erro || WA_FALHA, 'erro'); return; }
  const mime = /^[\w.+-]+\/[\w.+-]+$/.test(String(r.mime||'')) ? r.mime : 'application/octet-stream';
  const b64 = String(r.base64||'').replace(/^data:[^,]*,/, '');
  if(!/^[A-Za-z0-9+/=]+$/.test(b64)){ toast(WA_FALHA, 'erro'); return; }
  if(tipo==='imagem'){
    openModal('Foto recebida', `<img class="wa-foto" alt="Foto recebida no WhatsApp" src="data:${h(mime)};base64,${h(b64)}">`);
    return;
  }
  const bytes = Uint8Array.from(atob(b64), ch=>ch.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type:mime }));
  const a = document.createElement('a'); a.href = url; a.download = String(nome||'documento.pdf').replace(/[\\/:*?"<>|]/g,'_'); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 30000);
}
