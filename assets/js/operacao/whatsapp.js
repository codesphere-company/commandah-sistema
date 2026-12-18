/* ============ WHATSAPP: CONVERSAS (25/11, etapa 2) ============
   Tela WhatsApp no menu lateral (dono, admin, caixa; plano Pro). Lê whatsapp_conversas e whatsapp_mensagens pela
   RLS e envia/abre foto pela Edge Function "whatsapp" (enviar_texto, midia). Sem Realtime: consulta periódica,
   como o caixa por operador. Aviso de mensagem nova (toast, som, contador na lateral) em qualquer tela.
   Plano: docs/superpowers/plans/2026-11-25-whatsapp-etapa2.md.
   Tráfego (25/11, egress do Supabase estourou): o aviso de 10 s busca só as conversas com não lidas (poucas
   colunas, sem mensagens) e nada roda com a aba escondida; a conversa aberta é consultada a cada 4 s só nesta tela. */
let waAvisosTimer = null, waTelaTimer = null;
let waProCache = { uid:null, pro:null, conectado:null, meta:null };   // situação do plano por usuário (uma consulta por login); meta = situação do motor Meta (t-wameta)
let waBaseAviso = null, waBaseUid = null;                  // maior ultima_em já avisada (por usuário)
let waNaoLidasTotal = 0;
let waConvs = [], waMsgs = [], waAberta = null, waFiltro = 'todas', waBuscaTxt = '', waCarregou = false;
let waEnviando = false, waChatAssinatura = '';
const WA_FALHA = 'Não foi possível falar com o WhatsApp agora. Tente de novo em alguns segundos.';

async function waInvocar(body){
  try {
    const r = await supabaseClient.functions.invoke('whatsapp', { body });
    if(r.error){
      let c=null; try { c = await r.error.context.json(); } catch(e){ /* sem corpo */ }
      // t-wameta: os 409 do motor Meta (janela, limites, modelo em análise) viram frase curta; o código fica em "codigo".
      const cod = c && typeof c.erro==='string' ? c.erro : '';
      if(cod==='limite_mes') setTimeout(waCustoAtualizar, 0); // a trava do envio (gasto + preço) pode vir antes da faixa ficar "travado"
      return { ...(c && typeof c==='object' ? c : {}), ok:false, codigo:cod || undefined, erro:WA_ERROS_META[cod] || cod || WA_FALHA }; // etapa 3: mantém o 'enviadas' do erro
    }
    if(r.data && r.data.ok && /^enviar_/.test(String(body && body.action)) && waMotorMeta()) setTimeout(waCustoAtualizar, 1500); // t-wameta: o gasto mudou
    return r.data || { ok:false, erro:WA_FALHA };
  } catch(e){ return { ok:false, erro:WA_FALHA }; }
}
// Plano Pro e conexão: pergunta à função uma vez por usuário logado.
async function waPlano(){
  const uid = currentUser && currentUser.id;
  if(waProCache.uid===uid && waProCache.pro!==null) return waProCache;
  const s = await waInvocar({ action:'situacao' });
  if(!s.ok) return { uid, pro:null, conectado:null, meta:null };
  waProCache = { uid, pro:s.plano_pro===true, conectado:s.situacao==='conectado', meta:s.motor==='meta' ? s : null };
  if(waProCache.meta) waCusto = s.custo || null;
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
  // t-wameta: a tela é refeita quando outra pessoa entra no aparelho (a faixa de custo é só do dono/admin).
  if(!v.querySelector('.wa-tela, .wa-pro') || v.dataset.waQuem !== String((currentUser && currentUser.id) || '')){
    v.innerHTML = `<div class="wa-carregando sub" style="padding:24px">Abrindo o WhatsApp…</div>`;
    waEntrar();
    return;
  }
  if(v.querySelector('.wa-tela')){ waDesenharLista(); waDesenharChat(); waDesenharCliente(); }
  if(!waTelaTimer && waMotorMeta()){ waCustoAtualizar(); if(waEhAdminMeta()) waAvisosCarregar(); } // t-wameta: voltou para a tela, relê o gasto
  waLigarTela();
}
async function waEntrar(){
  const v = document.getElementById('view-whatsapp');
  const p = await waPlano();
  if(activeView!=='whatsapp' || !v) return;
  v.dataset.waQuem = String((currentUser && currentUser.id) || '');
  if(p.pro===false){
    v.innerHTML = `<div class="wa-pro"><h3>WhatsApp no Commandah faz parte do plano Pro</h3>
      <ul class="sub"><li>Conversas do WhatsApp da lanchonete dentro do sistema, com aviso quando chega mensagem.</li><li>Mandar a conta da comanda com Pix copia e cola e QR.</li><li>No fiado, a conta vai sozinha na hora que a comanda fecha.</li></ul>
      <p class="sub">Para ligar, fale com a equipe do Commandah.</p></div>`;
    return;
  }
  // t-wameta (09/12, prancha "Escolhido"): no motor Meta a tela ganha o topo com o número da API oficial, a faixa de custo
  // (dono/admin), a janela de 24 h em cada conversa e a caixa fechada com "Escolher modelo". Evolution: tela de sempre.
  const mt = p.meta || null, adm = waEhAdminMeta();
  const tela = `<div class="wa-tela${mt ? ' is-meta' : ''}">
    <aside class="wa-lista" aria-label="Conversas">
      ${hasPerm('whatsapp') && (!mt || adm)?`<button type="button" class="op-btn wa-config" onclick="openWhatsAppSettings()"><span class="b-ic" aria-hidden="true">${ICN.gear}</span> Configurar WhatsApp</button>`:''}<!-- 05/12: a configuração saiu de Configurações e fica aqui; 10/12 (dono): na API oficial só dono/admin vê o botão -->
      ${p.conectado===null || mt ? '' : `<span class="wa-status ${p.conectado?'is-ok':'is-off'}">${p.conectado ? '● Conectado' : '● Desconectado'}</span>`}<!-- 08/12 (visual C): conexão sempre à vista -->
      <input id="waPesquisa" type="search" placeholder="Pesquisar conversa" aria-label="Pesquisar conversa" oninput="waBuscaTxt=this.value;waDesenharLista()">
      <div class="wa-filtros" role="group" aria-label="Filtro"><button type="button" class="wa-filtro ativo" data-f="todas" onclick="waTrocarFiltro('todas')">Todas</button><button type="button" class="wa-filtro" data-f="nao" onclick="waTrocarFiltro('nao')">Não lidas</button><button type="button" class="wa-filtro" data-f="conta" onclick="waTrocarFiltro('conta')">Conta enviada</button><button type="button" class="wa-filtro" data-f="falhas" onclick="waTrocarFiltro('falhas')">Não enviadas <span class="wa-filtro-num" hidden></span></button></div>
      <div class="wa-conversas"></div>
      ${mt ? `<div class="wa-legenda-janela" aria-label="Legenda da janela de 24 horas"><span><i class="is-verde" aria-hidden="true"></i> livre</span><span><i class="is-laranja" aria-hidden="true"></i> acaba logo</span><span><i class="is-cinza" aria-hidden="true"></i> só modelo</span></div>` : ''}
    </aside>
    <section class="wa-chat-area" aria-label="Conversa">
      <header class="wa-chat-topo"><button type="button" class="wa-voltar op-btn" onclick="waVoltarLista()" aria-label="Voltar para as conversas">〈 Voltar</button><b class="wa-chat-nome"></b>${mt ? '<span class="wa-selo-janela" hidden></span>' : ''}</header>
      ${p.conectado===false ? `<p class="wa-desconectado">WhatsApp desconectado. O administrador conecta em <b>Configurar WhatsApp</b>, no topo da lista de conversas.</p>` : ''}
      <div class="wa-faixa" hidden></div>
      <div class="wa-chat" aria-live="polite"></div>
      <div class="wa-respostas"></div>
      ${mt ? `<div class="wa-fechada"><p class="wa-fechada-aviso">O cliente não escreve há mais de 24 h. A Meta só deixa mandar <b>mensagem pronta aprovada</b> (modelo). Quando ele responder, o texto livre volta.</p>
        <div class="wa-fechada-acoes"><button type="button" class="wa-livre-fechado" disabled>Texto livre fechado</button><button type="button" class="op-btn primary" onclick="waEscolherModelo()">Escolher modelo</button></div></div>` : ''}
      <div class="wa-compor"><textarea id="waTexto" rows="2" maxlength="4096" placeholder="Escreva a mensagem (Enter envia, Shift+Enter quebra linha)" aria-label="Mensagem"></textarea><button type="button" id="waEnviar" class="op-btn primary" onclick="waEnviar()">Enviar</button></div>
      <p class="wa-erro-envio" role="alert"></p>
    </section>
    <aside class="wa-cliente" aria-label="Cliente"></aside>
  </div>`;
  v.innerHTML = !mt ? tela : `<div class="wa-meta-pagina">
    <div class="wa-meta-topo"><span class="wa-status is-ok">● Conectado · API oficial${mt.numero ? ' · ' + h(waFormatarNumero(mt.numero)) : ''}</span>
      ${adm ? `<button type="button" class="op-btn wa-avisos-btn" onclick="waAvisosAbrir()">Avisos de recebimento (0)</button>` : ''}</div>
    ${adm ? `<section class="wa-custo" aria-label="Gasto do mês com a Meta"></section>` : `<p class="wa-custo-caixa" role="status" hidden></p>`}
    ${tela}</div>`;
  if(mt){ waDesenharCusto(); if(adm){ waCustoAtualizar(); waAvisosCarregar(); } }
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
    if(waMotorMeta() && waTelaVolta % 6 === 0){ waDesenharLista(); waDesenharJanela(); waDesenharCliente(); } // t-wameta: o tempo da janela anda sozinho
  }, 5000);
}
// Revisão final (25/11, egress): com a tela aberta, depois da primeira carga só vem o que mudou — conversas com
// última mensagem mais nova, mensagens novas da conversa aberta e, a cada 3 voltas, a situação (✓✓) das últimas
// saídas ainda não lidas. As não lidas de outras conversas chegam pelo aviso de 10 s (waSincronizarNaoLidas).
let waTelaVolta = 0, waMsgsCarregadas = false;
const WA_COLS_CONV = 'jid,telefone,nome_contato,member_id,nao_lidas,ultima_texto,ultima_em,ultima_direcao';
const WA_COLS_MSG = 'evo_id,direcao,tipo,texto,arquivo_nome,mime,enviada_por,situacao,criada_em';
// t-wameta (revisão final I6): no motor Meta a mensagem que falhou traz o motivo (código e título da Meta). Evolution: colunas de sempre.
function waColsMsg(){ return waMotorMeta() ? WA_COLS_MSG + ',erro_motivo' : WA_COLS_MSG; }
// Desde quando buscar: a linha mais nova menos 60 s de folga. A hora do WhatsApp vem em segundos inteiros e a
// da resposta enviada pelo Commandah em milissegundos; sem a folga, mensagem do mesmo segundo ficava de fora.
// O que vier repetido é descartado pelo evo_id/jid.
function waMaisNovo(linhas, campo){ const m = linhas.reduce((x,l)=>Math.max(x, waMs(l[campo])), 0); return new Date(Math.max(0, m - 60000)).toISOString(); }
async function waCarregarConversas(completo){
  const desde = !completo && waCarregou ? waMaisNovo(waConvs, 'ultima_em') : null;
  // t-wameta: a janela de 24 h conta da última entrada; a coluna só é pedida no motor Meta (Evolution: a mesma consulta de sempre).
  let q = supabaseClient.from('whatsapp_conversas').select(waMotorMeta() ? WA_COLS_CONV + ',ultima_entrada_em' : WA_COLS_CONV);
  q = desde ? q.gt('ultima_em', desde) : q.order('ultima_em', { ascending:false, nullsFirst:false }).limit(200);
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
    ({ data, error } = await supabaseClient.from('whatsapp_mensagens').select(waColsMsg())
      .eq('jid', jid).gt('criada_em', waMaisNovo(waMsgs, 'criada_em')).order('criada_em', { ascending:true }).limit(80));
    if(error || !Array.isArray(data) || jid!==waAberta) return;
    const ja = new Set(waMsgs.map(m=>m.evo_id));
    const novas = data.filter(m=>!ja.has(m.evo_id));
    let mudou = novas.length > 0;
    waMsgs = waMsgs.concat(novas);
    const pendentes = waMsgs.slice(-10).filter(m=>m.direcao==='saida' && m.situacao!=='lida' && m.situacao!=='erro' && m.evo_id).map(m=>m.evo_id);
    if(pendentes.length && waTelaVolta % 3 === 0){
      const r = await supabaseClient.from('whatsapp_mensagens').select(waMotorMeta() ? 'evo_id,situacao,erro_motivo' : 'evo_id,situacao').in('evo_id', pendentes);
      if(!r.error && Array.isArray(r.data) && jid===waAberta){
        const sit = new Map(r.data.map(x=>[x.evo_id, x]));
        waMsgs.forEach(m=>{ const x = sit.get(m.evo_id); if(x && x.situacao!==m.situacao){ m.situacao = x.situacao; if(x.erro_motivo !== undefined) m.erro_motivo = x.erro_motivo; mudou = true; } });
      }
    }
    if(mudou) waDesenharChat();
  } else {
    ({ data, error } = await supabaseClient.from('whatsapp_mensagens').select(waColsMsg())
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
  box.innerHTML = lista.map(c=>{
    const j = waJanela(c); // t-wameta: faixa e tempo da janela no lugar da hora (prancha "Escolhido"); Evolution = null
    const quando = j ? `<small class="wa-rotulo-janela is-${j.cor}">${h(j.rotulo)}</small>` : `<small>${h(c.ultima_em ? (waDia(c.ultima_em)==='Hoje' ? waHora(c.ultima_em) : waDia(c.ultima_em)) : '')}</small>`;
    const corpo = `<span class="wa-conv-topo"><b>${h(waNomeConversa(c))}</b>${quando}</span>
      <span class="wa-conv-baixo"><span class="wa-conv-texto">${c.ultima_direcao==='saida'?'Você: ':''}${h(String(c.ultima_texto||''))}</span>${c.nao_lidas>0?`<span class="wa-conv-num">${Number(c.nao_lidas)}</span>`:''}</span>`;
    return `<button type="button" class="wa-conversa ${c.jid===waAberta?'ativa':''} ${c.nao_lidas>0?'nao-lida':''}${j?' com-janela':''}" onclick="waAbrirConversa(${jsArg(c.jid)})">
      ${j ? `<span class="wa-faixa-janela is-${j.cor}" aria-hidden="true"></span><span class="wa-conv-corpo">${corpo}</span>` : corpo}
    </button>`;
  }).join('');
}
const WA_SITUACAO = { enviada:'✓', entregue:'✓✓', lida:'✓✓ lida', erro:'não enviada' };
// t-wameta (revisão final I6): motivo curto do "não enviada" no motor Meta, pelo código de erro da Meta (erro_motivo = "código · título").
const WA_MOTIVO_META = { 131026:'o número não recebe mensagens', 131047:'janela de 24 h fechada', 131049:'a Meta segurou para não cansar o cliente',
  131050:'o cliente parou as mensagens da empresa', 131051:'tipo de mensagem não aceito', 131053:'arquivo não aceito', 130472:'número em teste da Meta',
  131056:'muitas mensagens para o mesmo cliente', 130429:'Meta pediu para esperar', 132001:'mensagem pronta não encontrada', 132000:'mensagem pronta com dados errados' };
function waMotivoErro(m){
  if(!m || m.situacao!=='erro' || !m.erro_motivo) return '';
  const cod = Number(String(m.erro_motivo).split('·')[0]);
  return WA_MOTIVO_META[cod] || ('código ' + (Number.isFinite(cod) && cod ? cod : String(m.erro_motivo).slice(0, 40)));
}
function waDesenharChat(){
  const tela = document.querySelector('#view-whatsapp .wa-tela'); if(!tela) return;
  waDesenharFaixa(tela);
  tela.classList.toggle('chat-aberto', !!waAberta);
  waDesenharJanela();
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
    // t-wameta: a Meta não devolve a mídia que nós mandamos; a bolha mostra só o rótulo (e a legenda), sem botão que dá erro.
    if(waMotorMeta() && m.direcao==='saida' && (m.tipo==='imagem' || m.tipo==='documento')) corpo = `<span class="wa-midia-rotulo">${m.tipo==='imagem' ? 'Foto enviada' : h(m.arquivo_nome||'Documento enviado')}</span>${m.texto?`<span class="wa-texto">${h(m.texto)}</span>`:''}`;
    else if(m.tipo==='imagem') corpo = `<span class="wa-midia-rotulo">Foto</span>${m.texto?`<span class="wa-texto">${h(m.texto)}</span>`:''}<button type="button" class="op-btn wa-ver-midia" onclick="waVerMidia(${jsArg(m.evo_id)},'imagem',null)">Ver foto</button>`;
    else if(m.tipo==='documento') corpo = `<span class="wa-midia-rotulo">${h(m.arquivo_nome||'Documento')}</span>${m.texto?`<span class="wa-texto">${h(m.texto)}</span>`:''}<button type="button" class="op-btn wa-ver-midia" onclick="waVerMidia(${jsArg(m.evo_id)},'documento',${jsArg(m.arquivo_nome||'documento.pdf')})">Abrir PDF</button>`;
    else if(m.tipo==='audio') corpo = `<span class="wa-midia-rotulo">Áudio recebido — ouça no celular da lanchonete</span>`;
    else if(m.tipo==='outro') corpo = `<span class="wa-texto">${h(m.texto||'Mensagem que o Commandah não mostra — veja no celular')}</span>`;
    else corpo = `<span class="wa-texto">${h(m.texto||'')}</span>`;
    const meta = `<small class="wa-meta">${m.direcao==='saida' && m.enviada_por ? h(m.enviada_por)+' · ' : ''}${h(waHora(m.criada_em))}${m.direcao==='saida' && m.situacao ? ' · '+h(WA_SITUACAO[m.situacao]||'') : ''}${m.direcao==='saida' && waMotivoErro(m) ? ': '+h(waMotivoErro(m)) : ''}</small>`;
    return `${sep}<div class="wa-bolha ${m.direcao==='saida'?'saida':'entrada'}">${corpo}${meta}</div>`;
  }).join('') || `<p class="sub wa-vazio">${waMsgsCarregadas ? 'Sem mensagens nos últimos 90 dias.' : 'Carregando a conversa…'}</p>`;
  chat.scrollTop = (noFim || waMsgs.length > qtdAntes) ? chat.scrollHeight : topo;
  waDesenharRespostas(resp);
}
/* 10/12 (dono, visual A): cliente com fiado que mandou foto ou PDF nos últimos 3 dias = provável comprovante.
   Faixa no topo da conversa com "Dar baixa e desbloquear": abre o pagamento do fiado já com o valor da dívida e o Pix,
   sem maquininha (o Pix já caiu na chave do clube). Pagando tudo, o cliente fica liberado. A pessoa confere no banco. */
const WA_COMPROVANTE_DIAS = 3;
/* t-waconectar (15/12/2026): duas faixas de aviso da conexão pelo Facebook, no mesmo lugar do comprovante.
   Desconectado: a Meta tirou o número (motivo PRIMARY_INACTIVITY = celular sem abrir o WhatsApp Business por dias).
   Inatividade: o último eco do celular tem mais de WA_INATIVO_DIAS dias; abrir o app no celular evita a queda. */
const WA_INATIVO_DIAS = 10;
function waAvisoConexao(){
  const m = waProCache && waProCache.meta; if(!m) return null;
  if(m.meta_desconectado_em){
    return String(m.meta_desconectado_motivo||'')==='PRIMARY_INACTIVITY'
      ? { tipo:'desconectado', txt:'O WhatsApp desligou porque o celular ficou sem abrir o WhatsApp Business. Abra o app e conecte de novo.' }
      : { tipo:'desconectado', txt:'WhatsApp desconectado. Conecte de novo em Configurar WhatsApp.' };
  }
  const eco = m.meta_jeito==='conectar' && m.meta_ultimo_eco_em ? waMs(m.meta_ultimo_eco_em) : 0;
  if(eco && Date.now() - eco > WA_INATIVO_DIAS*864e5) return { tipo:'inativo', txt:'Abra o WhatsApp Business no celular para a ligação não cair.' };
  return null;
}
function waDesenharFaixa(tela){
  const box = tela.querySelector('.wa-faixa'); if(!box) return;
  const aviso = waAvisoConexao();
  const c = waAberta ? waConvs.find(x=>x.jid===waAberta) : null;
  const m = c && c.member_id ? (state.members||[]).find(x=>x.id===c.member_id) : null;
  const deve = m ? Math.max(0, Number(m.debt)||0) : 0;
  const desde = Date.now() - WA_COMPROVANTE_DIAS*864e5;
  const arquivo = m && deve > TOLERANCIA_CENTAVO && waMsgs.some(x=>x.direcao==='entrada' && (x.tipo==='imagem' || x.tipo==='documento') && waMs(x.criada_em) >= desde);
  const chave = (aviso ? aviso.tipo : '') + '#' + (arquivo ? m.id + '|' + deve + '|' + memberBlockedByDebt(m) : '');
  if(box.dataset.chave===chave) return;
  box.dataset.chave = chave;
  // Desconectado tem prioridade sobre o comprovante (nada sai com o número fora); a de inatividade só aparece sem comprovante.
  if(aviso && (aviso.tipo==='desconectado' || !arquivo)){
    box.innerHTML = `<span class="wa-faixa-ic" aria-hidden="true">${ICN.alert}</span><div class="wa-faixa-txt"><b>${aviso.tipo==='desconectado' ? 'WhatsApp desconectado' : 'Abra o WhatsApp Business'}</b><span>${h(aviso.txt)}</span></div>`
      + (aviso.tipo==='desconectado' && waEhAdminMeta() ? `<button type="button" class="op-btn primary" onclick="openWhatsAppSettings()">Configurar WhatsApp</button>` : '');
    box.classList.add('is-aviso'); box.setAttribute('role','alert'); box.hidden = false; return;
  }
  box.classList.remove('is-aviso'); box.removeAttribute('role');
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
// t-wameta: pago = janela fechada no motor Meta (cada linha mostra o custo; arquivo solto não sai, só modelo).
function waLinhasGerais(pago){
  const c = typeof cardapioCfg==='function' ? cardapioCfg() : {};
  return (c.ligado && c.codigo ? waLinhaEnvio('Cardápio digital', 'Link com fotos e preços' + waCustoSub(pago), 'Mandar link', 'waMandarCardapio()') : '')
    + `<div class="wa-env"><div class="wa-env-txt"><b>Pix de outro valor</b>${pago ? `<span>${h(waCustoTxt())}</span>` : ''}</div><input id="waPixValor" type="text" inputmode="decimal" placeholder="R$ 0,00" aria-label="Valor do Pix"><button type="button" class="op-btn" onclick="waMandarPix()">Mandar</button></div>`
    + (pago ? '' : `<button type="button" class="op-btn wa-env-arquivo" onclick="document.getElementById('waArquivo').click()">+ Foto ou arquivo do computador</button><input id="waArquivo" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" hidden onchange="waEscolheuArquivo(this)">`)
    + (waMotorMeta() ? `<p class="wa-env-nota">Janela fechada: cada botão manda o modelo certo e mostra o custo antes. Janela aberta: grátis.</p>` : '');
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
  const j = waJanela(c), pago = !!(j && !j.aberta), cs = waCustoSub(pago);
  if(m){
    const aberta = (state.sales||[]).find(s=>s.status==='open' && s.memberId===m.id);
    const deve = Math.max(0, Number(m.debt)||0), mes = waVendasDoMes(m), nota = waNotaCache[m.id];
    if(!nota) waCarregarNota(m);
    const chave = m.id+'|'+(aberta?aberta.id+(aberta.contaEnviada?'e':'')+contaWhatsappTotais(aberta).total:'')+'|'+deve+'|'+mes.length+'|'+JSON.stringify(nota||{})+'|'+(j ? j.aberta : '');
    if(box.dataset.membro===chave) return;
    const pix = document.getElementById('waPixValor'), pixTxt = pix ? pix.value : '';
    box.dataset.membro = chave;
    let linhas = '';
    if(aberta){
      const t = contaWhatsappTotais(aberta), itens = (aberta.items||[]).filter(i=>!i.canceled).length;
      linhas += contaWhatsappPode(aberta)
        ? waLinhaEnvio('Conta da comanda' + (aberta.orderNumber ? ' #' + aberta.orderNumber : ''), itens + (itens===1?' item':' itens') + ' · ' + fmt(t.total) + ' · com Pix' + cs, 'Mandar conta', `abrirMandarConta(${jsArg(aberta.id)})`, { principal:true })
        : waLinhaEnvio('Comanda aberta' + (aberta.orderNumber ? ' #' + aberta.orderNumber : ''), fmt(t.total), '', '');
      if(aberta.contaEnviada && typeof contaEnviadaSelo==='function') linhas += contaEnviadaSelo(aberta);
    }
    if(deve > TOLERANCIA_CENTAVO) linhas += waLinhaEnvio('Fiado: ' + fmt(deve), 'Link ou Pix para pagar' + cs, cobrancaWhatsappPode(m) ? 'Cobrar' : '', `abrirMandarCobranca(${jsArg(m.id)})`, { alerta:true });
    if(nota && nota.id) linhas += waLinhaEnvio('Nota fiscal de ' + new Date(nota.em).toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' }), 'NFC-e nº ' + (nota.numero||'') + ' · link de consulta da SEFAZ' + cs, 'Mandar nota', `waMandarNota(${jsArg(m.id)})`);
    if(mes.length) linhas += waLinhaEnvio('Extrato do mês', mes.length + (mes.length===1?' compra':' compras') + ' em ' + new Date().toLocaleDateString('pt-BR', { month:'long' }) + cs, 'Mandar extrato', `waMandarExtrato(${jsArg(m.id)})`);
    box.innerHTML = `<div class="wa-cli-topo"><span class="wa-cli-ini" aria-hidden="true">${h(String(m.name||'?').trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase())}</span><div class="wa-cli-quem"><b>${h(m.name)}</b><span>${m.code ? 'Cota ' + h(m.code) : 'Cliente'}${aberta ? '' : ' · sem comanda aberta'}</span></div><button type="button" class="op-btn" onclick="waVincular(null)">Trocar</button></div>
      <h4>Enviar para o cliente</h4>${linhas}${waLinhasGerais(pago)}`;
    const pix2 = document.getElementById('waPixValor'); if(pix2 && pixTxt) pix2.value = pixTxt;
    return;
  }
  const chaveBusca = 'busca' + (j ? '|' + j.aberta : '');
  if(box.dataset.membro===chaveBusca && box.querySelector('#waBuscaCliente')) return;
  box.dataset.membro = chaveBusca;
  box.innerHTML = `<h4>Vincular a um cliente</h4><p class="sub">Ligue esta conversa ao cadastro para ver a conta, o fiado e as notas.</p>
    <input id="waBuscaCliente" type="search" placeholder="Nome ou cota" aria-label="Buscar cliente por nome ou cota" oninput="waBuscarCliente(this.value)"><div class="wa-opcoes-cliente"></div>
    <h4>Enviar</h4>${waLinhasGerais(pago)}`;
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
  openModal(envio.titulo, `<div class="conta-wa"><div class="conta-wa-previa">${envio.previa}</div>${waPagoNota(waAberta)}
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
// t-wameta: modelo = { modelo, vars } da mensagem pronta que sai se a janela estiver fechada (só no motor Meta).
function waAbrirEnvioTexto(titulo, texto, botao, log, jidEsperado, modelo){
  const extra = modelo ? waModeloCorpo(modelo.modelo, modelo.vars) : {};
  waAbrirEnvio({ titulo, botao, previa:waPrevia(texto), fazer:jid=>waInvocar({ action:'enviar_texto', jid, texto, ...extra }), depois:()=>{ if(log) logAction(log); } }, jidEsperado);
}
function waMandarCardapio(){
  const c = waConvs.find(x=>x.jid===waAberta), m = c && c.member_id ? (state.members||[]).find(x=>x.id===c.member_id) : null;
  waAbrirEnvioTexto('Mandar o cardápio', `${waOla(m)}\nVeja nosso cardápio com fotos e preços:\n${cardapioUrl()}`, 'Mandar cardápio', '', null, { modelo:'cardapio_link', vars:{ link:cardapioUrl() } });
}
function waMandarExtrato(memberId){
  const m = (state.members||[]).find(x=>x.id===memberId); if(!m) return;
  const mes = waVendasDoMes(m), total = mes.reduce((t,s)=>t + contaWhatsappTotais(s).total, 0);
  const linhas = mes.slice(-40).map(s=>`${new Date(s.closedAt||s.openedAt).toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' })}${s.orderNumber ? ' · comanda ' + s.orderNumber : ''} — ${fmt(contaWhatsappTotais(s).total)}`);
  const deve = Math.max(0, Number(m.debt)||0);
  const texto = [waOla(m), `Suas compras em ${new Date().toLocaleDateString('pt-BR', { month:'long' })}:`, ...(mes.length > 40 ? ['(as 40 mais recentes)'] : []), ...linhas, `*Total do mês: ${fmt(total)}*`, ...(deve > TOLERANCIA_CENTAVO ? [`Em aberto no fiado: ${fmt(deve)}`] : [])].join('\n');
  waAbrirEnvioTexto('Mandar extrato do mês', texto, 'Mandar extrato', 'Extrato do mês mandado pelo WhatsApp para ' + m.name, null,
    { modelo:'extrato_mes', vars:{ nome:waNomeModelo(m), mes:new Date().toLocaleDateString('pt-BR', { month:'long' }), compras:String(mes.length), total:fmt(total) } });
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
  waAbrirEnvioTexto('Mandar nota fiscal', texto, 'Mandar nota', 'NFC-e nº ' + (data.numero||'') + ' mandada pelo WhatsApp para ' + m.name, jid0,
    { modelo:'nota_fiscal', vars:{ data:new Date(n.em).toLocaleDateString('pt-BR'), link:url } });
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
    fazer:jid=>waInvocar({ action:'enviar_conta', jid, texto, brcode, qr_png:qr, rodape:CONTA_WA_RODAPE, valor, member_id:m ? m.id : undefined, ...waModeloCorpo('pix_pagamento', { nome:waNomeModelo(m) }) }),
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

/* ---------- t-wameta (09/12/2026, tarefa 7): API oficial da Meta na tela (prancha "Escolhido") ----------
   Só no motor Meta (situacao.motor === 'meta'); no Evolution nada disto aparece e a tela fica como sempre.
   Janela de 24 h: o cliente escreveu há menos de 24 h = texto livre grátis; fechada = só mensagem pronta (modelo), paga.
   Cores: verde com mais de 3 h, laranja com 3 h ou menos, cinza fechada. Faixa de custo e avisos só para dono/admin
   (o servidor manda o custo completo só para eles; o caixa recebe { travado, perto }). Tokens nunca no navegador. */
const WA_ERROS_META = {
  janela_fechada:'O cliente não escreve há mais de 24 h: use uma mensagem pronta.',
  limite_mes:'Limite do mês do WhatsApp atingido.',
  limite_meta:'Meta pediu para esperar. O resto sai em alguns minutos.', // revisão final I4: 130429/131056 = espera curta
  modelo_pendente:'Mensagem pronta aguardando aprovação da Meta.',
};
const WA_JANELA_MS = 24 * 3600000, WA_JANELA_LARANJA_MS = 3 * 3600000;
// Preço da Meta por mensagem pronta (categoria utility, tabela whatsapp_precos de 09/12): só para mostrar "~R$ 0,04" antes de mandar;
// quem trava e cobra é o servidor, com o preço do banco.
const WA_PRECO_MODELO = 0.035;
const WA_MODELO_NOME = { conta_comanda:'Conta da comanda', cobranca_fiado:'Cobrança do fiado', cobranca_link:'Cobrança por link', nota_fiscal:'Nota fiscal',
  extrato_mes:'Extrato do mês', cardapio_link:'Cardápio digital', pix_pagamento:'Pix', consumo_liberado:'Consumo liberado', pagamento_recebido:'Pagamento recebido', codigo_acesso:'Código de acesso' };
let waCusto = null, waAvisosAdmin = [];

function waMotorMeta(){ return !!(waProCache && waProCache.meta); }
// Dono/admin: o servidor só manda o gasto para eles (caixa recebe só travado/perto).
// Revisão final D2: pelo pode_conectar (dono/admin), não pelo custo: custo pode vir null quando o banco falha.
function waEhAdminMeta(){ return waMotorMeta() && waProCache.meta.pode_conectar === true; }
// Janela da conversa: { aberta, restanteMs, cor, rotulo }. Evolution: null (nada muda na tela).
function waJanela(c){
  if(!waMotorMeta() || !c) return null;
  const e = waMs(c.ultima_entrada_em), restanteMs = e ? Math.max(0, e + WA_JANELA_MS - Date.now()) : 0;
  if(restanteMs <= 0) return { aberta:false, restanteMs:0, cor:'cinza', rotulo:'só modelo' };
  const hh = Math.floor(restanteMs / 3600000), mm = Math.floor(restanteMs % 3600000 / 60000);
  if(restanteMs > WA_JANELA_LARANJA_MS) return { aberta:true, restanteMs, cor:'verde', rotulo:Math.round(restanteMs / 3600000) + ' h' };
  return { aberta:true, restanteMs, cor:'laranja', rotulo:hh ? hh + ' h ' + String(mm).padStart(2, '0') : Math.max(1, mm) + ' min' };
}
function waFechadaHa(c){
  const e = waMs(c && c.ultima_entrada_em); if(!e) return 'Janela fechada';
  const ms = Date.now() - e - WA_JANELA_MS, d = Math.floor(ms / 86400000), hh = Math.floor(ms / 3600000);
  return d >= 1 ? `Janela fechada há ${d} ${d===1 ? 'dia' : 'dias'}` : hh >= 1 ? `Janela fechada há ${hh} h` : 'Janela fechada há pouco';
}
// Selo no topo da conversa e caixa "Texto livre fechado" + "Escolher modelo" quando a janela fechou.
function waDesenharJanela(){
  const tela = document.querySelector('#view-whatsapp .wa-tela'); if(!tela) return;
  const c = waAberta ? waConvs.find(x=>x.jid===waAberta) : null, j = c ? waJanela(c) : null;
  tela.classList.toggle('janela-fechada', !!(j && !j.aberta));
  const selo = tela.querySelector('.wa-selo-janela'); if(!selo) return;
  if(!j || j.cor==='verde'){ selo.hidden = true; selo.textContent = ''; return; }
  selo.hidden = false; selo.className = 'wa-selo-janela is-' + j.cor;
  selo.textContent = j.aberta ? 'Texto livre por mais ' + j.rotulo : waFechadaHa(c);
}
function waCustoTxt(){ return '~' + fmt(Math.ceil(WA_PRECO_MODELO * 100) / 100); }
function waCustoSub(pago){ return pago ? ' · ' + waCustoTxt() : ''; }
// Aviso de custo nas janelas de envio. entrada: ultima_entrada_em já lida (conta/cobrança de fora da tela); sem ela, a conversa aberta.
function waPagoNota(jid, entrada){
  if(!waMotorMeta()) return '';
  const c = entrada !== undefined ? { ultima_entrada_em:entrada } : waConvs.find(x=>x.jid===jid);
  const j = waJanela(c || { ultima_entrada_em:null });
  return j && !j.aberta ? `<p class="wa-pago-nota">Janela fechada: vai como mensagem pronta da Meta (${h(waCustoTxt())}).</p>` : '';
}
// { modelo, vars } para o corpo do envio, só no motor Meta (a função ignora com a janela aberta). Evolution: {} (corpo de sempre).
function waModeloCorpo(modelo, vars){ return modelo && waMotorMeta() ? { modelo, vars:vars || {} } : {}; }
function waNomeModelo(m){ return (m && (contaWhatsappPrimeiroNome(m.name) || m.name)) || 'cliente'; }

/* Faixa de custo (dono/admin): gasto x limite, mensagens pagas, respostas grátis, o mais caro; 80% amarela; travado com Destravar. */
async function waCustoAtualizar(){
  if(!waMotorMeta() || !waEhAdminMeta() || activeView!=='whatsapp') return;
  const r = await waInvocar({ action:'custo' });
  if(r && r.ok){ waCusto = r; waDesenharCusto(); }
}
function waDesenharCusto(){
  const cx = document.querySelector('#view-whatsapp .wa-custo-caixa');
  if(cx){ cx.hidden = !(waCusto && waCusto.travado); cx.textContent = 'Limite do mês do WhatsApp atingido: só respostas grátis até o administrador liberar.'; }
  const box = document.querySelector('#view-whatsapp .wa-custo'); if(!box || !waCusto || waCusto.gasto === undefined) return;
  const c = waCusto, gasto = Number(c.gasto) || 0, lim = c.limite == null ? null : Number(c.limite);
  const pct = lim ? Math.min(100, gasto / lim * 100) : 0;
  const mes = new Date().toLocaleDateString('pt-BR', { month:'long' });
  box.className = 'wa-custo' + (c.travado ? ' is-travado' : c.perto && !c.destravado ? ' is-perto' : '');
  const rodape = c.travado
    ? `<div class="wa-custo-trava"><span><b>Limite do mês atingido</b> · só respostas grátis</span><button type="button" class="op-btn primary" onclick="waDestravar()">Destravar</button></div>`
    : `<div class="wa-custo-nota">${c.destravado ? 'Liberado até o fim do mês pelo administrador.' : 'Perto do limite, o dono recebe aviso. No limite, só respostas grátis.'}</div>`;
  box.innerHTML = `<div class="wa-custo-gasto">
      <div class="wa-custo-linha"><span>Gasto com a Meta em ${h(mes)}</span><b>${h(fmt(gasto))}${lim != null ? ' de ' + h(fmt(lim)) : ' · sem limite'}</b></div>
      <div class="wa-custo-barra" aria-hidden="true"><span></span></div>${rodape}</div>
    <div class="wa-custo-num"><span>Mensagens prontas no mês</span><b>${Number(c.pagos) || 0}</b></div>
    <div class="wa-custo-num"><span>Respostas grátis (janela aberta)</span><b>${Number(c.gratis) || 0}</b></div>
    <div class="wa-custo-num"><span>Mais caro do mês</span><b class="wa-custo-top">${h(WA_MODELO_NOME[c.top_modelo] || '—')}</b><button type="button" class="wa-custo-link" onclick="waCustoDetalhe()">Ver por modelo e por dia</button></div>`;
  box.querySelector('.wa-custo-barra span').style.width = pct.toFixed(1) + '%';
}
// t-wameta (tarefa 8): quando o destravar sai da tela Configurar WhatsApp, ao concluir volta para ela (waDestravarVolta).
let waDestravarVolta = false;
function waVoltarConfig(){ if(!waDestravarVolta) return; waDestravarVolta = false; if(typeof openWhatsAppSettings==='function') openWhatsAppSettings(); }
function waDestravar(voltar){
  waDestravarVolta = voltar === true;
  const c = waCusto || {}, gasto = Number(c.gasto) || 0, lim = c.limite == null ? null : Number(c.limite);
  const sugestao = Math.max(100, Math.ceil((Math.max(gasto, lim || 0) * 1.5) / 10) * 10);
  openModal('Destravar o WhatsApp', `<div class="wa-destravar">
    <p>O gasto do mês com a Meta chegou ao limite (${h(fmt(gasto))}${lim != null ? ' de ' + h(fmt(lim)) : ''}). Até destravar, só saem respostas grátis: para quem escreveu nas últimas 24 h.</p>
    <button type="button" class="wa-destravar-op" onclick="waDestravarMes()"><b>Liberar até o fim do mês</b><span>As mensagens prontas voltam a sair até o último dia do mês. No mês que vem o limite vale de novo.</span></button>
    <div class="wa-destravar-op"><b>Aumentar o limite</b><span>Novo limite por mês, em reais.</span>
      <div class="wa-destravar-limite"><input id="waNovoLimite" type="text" inputmode="decimal" value="${h(String(sugestao).replace('.', ','))}" aria-label="Novo limite do mês"><button type="button" class="op-btn" onclick="waAumentarLimite()">Aumentar o limite</button></div></div>
    <p class="wa-erro" id="waDestravarErro" role="alert"></p>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button></div></div>`);
}
const waDestravarMes = singleFlight('wa-destravar', async function(){
  const c = waCusto || {}, err = document.getElementById('waDestravarErro');
  const r = await waInvocar({ action:'limite_salvar', destravar_mes:true });
  if(!r.ok){ if(err) err.textContent = r.erro || WA_FALHA; return; }
  logAction('WhatsApp: limite destravado até o fim do mês (gasto ' + fmt(Number(c.gasto) || 0) + (c.limite != null ? ' de ' + fmt(Number(c.limite)) : '') + ')');
  waCusto = r.custo || waCusto; closeModal(); waDesenharCusto(); toast('Mensagens prontas liberadas até o fim do mês.'); waVoltarConfig();
});
// Revisão final D4: na tela Configurar WhatsApp ("Salvar limite") o campo vazio = sem limite (limite:null). No Destravar o novo
// limite precisa passar do gasto. O log só diz "destravado" quando o mês estava travado; senão "limite do mês alterado".
const waAumentarLimite = singleFlight('wa-limite', async function(){
  const c = waCusto || {}, err = document.getElementById('waDestravarErro'), el = document.getElementById('waNovoLimite');
  const bruto = String(el ? el.value : '').trim(), daConfig = waDestravarVolta === true && !document.querySelector('#modalRoot .wa-destravar');
  const v = bruto === '' && daConfig ? null : Math.round(parseFloat(bruto.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) * 100) / 100;
  if(v !== null && !(v > (Number(c.gasto) || 0))){ if(err) err.textContent = 'O novo limite precisa ser maior que o gasto do mês (' + fmt(Number(c.gasto) || 0) + ')' + (daConfig ? '. Deixe vazio para ficar sem limite.' : '.'); return; }
  const r = await waInvocar({ action:'limite_salvar', limite:v });
  if(!r.ok){ if(err) err.textContent = r.erro || WA_FALHA; return; }
  const de = c.limite != null ? fmt(Number(c.limite)) : 'sem limite', para = v === null ? 'sem limite' : fmt(v);
  logAction((c.travado ? 'WhatsApp: limite destravado — limite do mês de ' : 'WhatsApp: limite do mês alterado de ') + de + ' para ' + para);
  waCusto = r.custo || waCusto; closeModal(); waDesenharCusto(); toast(v === null ? 'WhatsApp sem limite do mês.' : 'Limite do mês do WhatsApp: ' + fmt(v) + '.'); waVoltarConfig();
});
// Gasto por modelo e por dia (tabelas do molde das listas: no celular viram cartões).
async function waCustoDetalhe(){
  const r = await waInvocar({ action:'custo' });
  if(!r.ok){ toast(r.erro || WA_FALHA, 'erro'); return; }
  waCusto = r; waDesenharCusto();
  const tab = (cab, linhas, vazio) => `<div class="op-grid cel-cartoes"><table><thead><tr>${cab.map(x=>`<th>${h(x)}</th>`).join('')}</tr></thead><tbody>${linhas || `<tr><td colspan="${cab.length}" class="empty">${h(vazio)}</td></tr>`}</tbody></table></div>`;
  const porModelo = (r.por_modelo || []).map(x=>`<tr>${listaCel('Mensagem pronta', h(WA_MODELO_NOME[x.modelo] || x.modelo))}${listaCel('Quantidade', String(Number(x.qtd) || 0))}${listaCel('Gasto', h(fmt(Number(x.gasto) || 0)))}</tr>`).join('');
  const porDia = (r.por_dia || []).map(x=>`<tr>${listaCel('Dia', h(new Date(String(x.dia) + 'T12:00:00').toLocaleDateString('pt-BR')))}${listaCel('Gasto', h(fmt(Number(x.gasto) || 0)))}${listaCel('Situação', x.real != null ? 'Conferido na Meta' : 'Estimado')}</tr>`).join('');
  openModal('Gasto do WhatsApp no mês', `<div class="wa-detalhe"><h4>Por mensagem pronta</h4>${tab(['Mensagem pronta', 'Quantidade', 'Gasto'], porModelo, 'Nenhuma mensagem paga neste mês.')}
    <h4>Por dia</h4>${tab(['Dia', 'Gasto', 'Situação'], porDia, 'Nenhum gasto neste mês.')}
    <p class="sub">O valor do dia é estimado na hora do envio e conferido com a Meta no dia seguinte.</p>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Fechar</button></div></div>`);
}
/* Avisos de recebimento (admin): no motor Meta o aviso de cobrança paga com valor diferente fica no sistema (tarefa 6). */
async function waAvisosCarregar(){
  let data = null;
  try { const r = await supabaseClient.rpc('cobranca_avisos_admin', { p_dias:7 }); if(!r.error) data = r.data; } catch(e){ return; }
  if(!Array.isArray(data)) return;
  waAvisosAdmin = data;
  const b = document.querySelector('#view-whatsapp .wa-avisos-btn'); if(b) b.textContent = `Avisos de recebimento (${data.length})`;
}
async function waAvisosAbrir(){
  await waAvisosCarregar();
  const linhas = waAvisosAdmin.map(a=>`<tr>${listaCel('Quando', h(new Date(a.criada_em).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' })))}${listaCel('Aviso', h(a.texto || ''))}</tr>`).join('');
  openModal('Avisos de recebimento', `<div class="wa-detalhe"><p class="sub">Últimos 7 dias. Confira em [Financeiro › Cobranças].</p>
    <div class="op-grid cel-cartoes"><table><thead><tr><th>Quando</th><th>Aviso</th></tr></thead><tbody>${linhas || '<tr><td colspan="2" class="empty">Nenhum aviso nos últimos 7 dias.</td></tr>'}</tbody></table></div>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Fechar</button></div></div>`);
}
/* Escolher modelo: as mensagens prontas que dá para mandar a este cliente, com a prévia e o custo; cada uma abre a janela
   de sempre do painel "Enviar para o cliente" (que passa o modelo certo). Sem cliente ligado, só o cardápio. */
function waEscolherModelo(){
  const c = waConvs.find(x=>x.jid===waAberta); if(!c) return;
  const m = c.member_id ? (state.members||[]).find(x=>x.id===c.member_id) : null, nome = waNomeModelo(m), linhas = [];
  const linha = (modelo, titulo, previa, botao, acao) => linhas.push({ modelo, titulo, previa, botao, acao });
  if(m){
    const aberta = (state.sales||[]).find(s=>s.status==='open' && s.memberId===m.id);
    if(aberta && contaWhatsappPode(aberta)) linha('conta_comanda', 'Conta da comanda' + (aberta.orderNumber ? ' #' + aberta.orderNumber : ''), `Conta de ${nome}: ${fmt(contaWhatsappTotais(aberta).total)}. Pix copia e cola: …`, 'Mandar conta', `abrirMandarConta(${jsArg(aberta.id)})`);
    const deve = Math.max(0, Number(m.debt) || 0);
    if(deve > TOLERANCIA_CENTAVO && cobrancaWhatsappPode(m)) linha('cobranca_fiado', 'Fiado: ' + fmt(deve), `Cobrança de ${nome}: ${fmt(deve)}. Pix copia e cola: …`, 'Cobrar', `abrirMandarCobranca(${jsArg(m.id)})`);
    const nota = waNotaCache[m.id];
    if(nota && nota.id) linha('nota_fiscal', 'Nota fiscal de ' + new Date(nota.em).toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' }), `Nota fiscal de ${new Date(nota.em).toLocaleDateString('pt-BR')}: link de consulta da SEFAZ`, 'Mandar nota', `waMandarNota(${jsArg(m.id)})`);
    const mes = waVendasDoMes(m);
    if(mes.length) linha('extrato_mes', 'Extrato do mês', `Extrato de ${new Date().toLocaleDateString('pt-BR', { month:'long' })} de ${nome}: ${mes.length} compras, total ${fmt(mes.reduce((t,s)=>t + contaWhatsappTotais(s).total, 0))}`, 'Mandar extrato', `waMandarExtrato(${jsArg(m.id)})`);
  }
  const cc = typeof cardapioCfg==='function' ? cardapioCfg() : {};
  if(cc.ligado && cc.codigo) linha('cardapio_link', 'Cardápio digital', 'Cardápio: ' + cardapioUrl(), 'Mandar link', 'waMandarCardapio()');
  const sit = new Map(((waProCache.meta || {}).modelos || []).map(x=>[x.nome, x.situacao]));
  const corpo = linhas.map(l=>`<div class="wa-env"><div class="wa-env-txt"><b>${h(l.titulo)}</b><span class="wa-modelo-previa">${h(l.previa)}</span><span>${h(waCustoTxt())}${sit.size && sit.get(l.modelo)!=='aprovado' ? ' · aguardando aprovação da Meta' : ''}</span></div><button type="button" class="op-btn" onclick="closeModal();${l.acao}">${h(l.botao)}</button></div>`).join('')
    || `<p class="sub">Nada pronto para mandar a esta conversa agora. Ligue a conversa a um cliente para mandar conta, fiado, nota ou extrato.</p>`;
  openModal('Escolher mensagem pronta', `<div class="wa-modelos">${corpo}
    <p class="sub">A Meta cobra cada mensagem pronta (${h(waCustoTxt())}). Quando o cliente responder, o texto livre volta, grátis por 24 h.</p>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button></div></div>`);
}
