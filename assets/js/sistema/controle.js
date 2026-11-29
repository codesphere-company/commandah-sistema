/* ============ CENTRO DE CONTROLE (tela, etapa 2) ============ */
// Centro de controle da plataforma, etapa 2 (28/11/2026). Desenho: docs/superpowers/specs/2026-11-27-centro-de-controle-design.md
// (seção 5); plano: docs/superpowers/plans/2026-11-28-centro-controle-etapa2.md; maquete aprovada em 27/11.
// Só para operador da plataforma (plataforma_operadores). O operador entra com a conta dona (e-mail, senha e código):
// o painel abre na tela de entrada, ANTES do PIN, porque o PIN troca a sessão do Supabase pela do colaborador e
// eh_operador_plataforma() olha a conta da sessão. Entradas: commandah.com.br/?controle (link do WhatsApp) abre direto;
// sem o ?controle aparece o botão "Centro de controle" embaixo da lista de colaboradores.
// Lê controle_resumo() (migration 20261130000000_controle_tela) a cada 15 s, só com a aba visível (egress, 25/11).
// Crítico aberto e não "ciente" toca um som a cada leitura e fica na faixa vermelha do topo; "Ciente" silencia o som
// daquele incidente neste aparelho (o WhatsApp continua, decidido no banco).
const CONTROLE_MS = 15000, CONTROLE_CIENTES_KEY = 'commandah:controleCientes', CONTROLE_SOM_KEY = 'commandah:controleSom';
let controleAberto = false, controleTimer = null, controleLendo = false;
let controleDados = null, controleLidoEm = 0, controleFalhou = false;
let controleOperador = null;          // null = não sabe; true/false para a sessão atual
let controleVistos = new Set();     // críticos já vistos nesta página (o que é novo pisca)

function controleCientes(){ try{ const l = JSON.parse(localStorage.getItem(CONTROLE_CIENTES_KEY)||'[]'); return new Set(Array.isArray(l) ? l : []); }catch(e){ return new Set(); } }
function controleGuardarCientes(s){ try{ localStorage.setItem(CONTROLE_CIENTES_KEY, JSON.stringify([...s].slice(-200))); }catch(e){} }
function controleSomLigado(){ try{ return localStorage.getItem(CONTROLE_SOM_KEY)!=='0'; }catch(e){ return true; } }
function controleQuerAbrir(){ try{ return new URLSearchParams(location.search).has('controle'); }catch(e){ return false; } }

// Chamado no fim de renderLogin (core/login.js): com a sessão da conta dona, pergunta se é operador.
async function controleNaEntrada(){
  if(typeof isCloudMode!=='function' || !isCloudMode() || !supabaseClient || currentUser) return;
  let sim = false;
  if(sessionIsOwner){ try{ const { data, error } = await supabaseClient.rpc('eh_operador_plataforma'); sim = !error && data===true; }catch(e){ sim = false; } }
  controleOperador = sim;
  if(currentUser) return;
  // 28/11 (dono abriu o link num navegador com sessão de colaborador e caiu na entrada normal): com o ?controle e
  // sem a conta da plataforma, a entrada explica e oferece trocar para o e-mail. changeTenantSetup confirma, sai
  // e recarrega mantendo o ?controle: depois do e-mail (e do código) o painel abre sozinho.
  if(!sim){ if(controleQuerAbrir()) controleAvisoEntrada(); return; }
  const box = document.querySelector('#loginOverlay .login-box');
  if(box && !document.getElementById('controleEntrar')){
    const p = document.createElement('p'); p.className = 'controle-entrada';
    p.innerHTML = `<button type="button" id="controleEntrar" class="btn btn-block" onclick="abrirControle()">${ICN.pulse}Centro de controle</button>`;
    box.appendChild(p);
  }
  if(controleQuerAbrir() && !controleAberto) abrirControle();
}

function controleAvisoEntrada(){
  const box = document.querySelector('#loginOverlay .login-box');
  if(!box || document.getElementById('controleTrocar')) return;
  const p = document.createElement('div'); p.className = 'controle-entrada controle-entrada-aviso';
  p.innerHTML = `<p><b>Centro de controle</b><br>Este aparelho está com a sessão de um colaborador. O painel abre só com a conta da plataforma.</p>
    <button type="button" id="controleTrocar" class="btn btn-block btn-primary" onclick="changeTenantSetup()">${ICN.pulse}Entrar com o e-mail da conta dona</button>`;
  box.appendChild(p);
}

function abrirControle(){
  let el = document.getElementById('controleApp');
  if(!el){ el = document.createElement('div'); el.id = 'controleApp'; el.className = 'controle-app'; document.body.appendChild(el); }
  el.hidden = false; controleAberto = true;
  document.body.classList.add('controle-aberto');
  controleDesenhar();
  controleLer();
  if(controleTimer) clearInterval(controleTimer);
  controleTimer = setInterval(()=>{ if(controleAberto && !document.hidden) controleLer(); }, CONTROLE_MS);
}
function fecharControle(){
  controleAberto = false;
  if(controleTimer){ clearInterval(controleTimer); controleTimer = null; }
  controleDados = null; controleFalhou = false; // reabrir com outra sessão não mostra a leitura anterior
  const el = document.getElementById('controleApp'); if(el){ el.hidden = true; el.innerHTML = ''; }
  document.body.classList.remove('controle-aberto');
  // Sem o ?controle na barra: recarregar a página volta para a entrada, não para o painel.
  try{ if(controleQuerAbrir()) history.replaceState(null, '', location.pathname + location.hash); }catch(e){}
}
document.addEventListener('visibilitychange', ()=>{ if(controleAberto && !document.hidden && Date.now()-controleLidoEm > 5000) controleLer(); });

async function controleLer(){
  if(controleLendo || !controleAberto) return;
  controleLendo = true;
  try{
    const { data, error } = await supabaseClient.rpc('controle_resumo');
    if(!controleAberto) return;
    if(error){
      // Sessão trocou (PIN em outra aba, saiu) ou deixou de ser operador: o painel fecha.
      if(/sem permissao/i.test(String(error.message||''))){ fecharControle(); toast('O Centro de controle precisa da conta da plataforma. Entre de novo com o e-mail.', 'error'); return; }
      controleFalhou = true;
    } else if(data && Array.isArray(data.clientes)){
      controleDados = data; controleLidoEm = Date.now(); controleFalhou = false;
      controleAvisarCriticos();
    }
  }catch(e){ controleFalhou = true; }
  finally{ controleLendo = false; }
  controleDesenhar();
}

// Críticos abertos de todos os clientes, com o cliente junto.
function controleCriticos(){
  const out = [];
  ((controleDados && controleDados.clientes) || []).forEach(c=>(c.incidentes||[]).forEach(i=>{ if(i.gravidade==='critico') out.push({ c, i }); }));
  return out;
}
// Som: a cada leitura enquanto houver crítico aberto que este aparelho ainda não marcou como ciente.
function controleAvisarCriticos(){
  const crit = controleCriticos(), abertos = new Set(crit.map(x=>x.i.id)), cientes = controleCientes();
  // Ciente de incidente que já fechou não precisa ficar guardado.
  const limpos = new Set([...cientes].filter(id=>abertos.has(id)));
  if(limpos.size!==cientes.size) controleGuardarCientes(limpos);
  const pendentes = crit.filter(x=>!limpos.has(x.i.id));
  if(pendentes.length && controleSomLigado()) controleBip();
}
function controleAudio(){
  try{ const Ctx = window.AudioContext || window.webkitAudioContext; return Ctx ? (controleAudio.ctx || (controleAudio.ctx = new Ctx())) : null; }catch(e){ return null; }
}
// Aberto pelo link do WhatsApp (sem clique) o navegador segura o som até a pessoa tocar na página.
function controleSomBloqueado(){ const ctx = controleAudio(); return !!ctx && ctx.state!=='running'; }
function controleBip(){
  try{
    const ctx = controleAudio(); if(!ctx) return;
    if(ctx.state==='suspended') ctx.resume().catch(()=>{});
    [0, 0.28].forEach(t=>{ // dois toques graves, diferentes do bip de mensagem do WhatsApp
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = 660; g.gain.value = 0.06;
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.18);
    });
  }catch(e){ /* sem som */ }
}
function controleAlternarSom(){
  const ctx = controleAudio();
  if(controleSomLigado() && ctx && ctx.state!=='running'){ ctx.resume().then(()=>{ controleBip(); controleDesenhar(); }).catch(()=>{}); return; }
  const novo = !controleSomLigado();
  try{ localStorage.setItem(CONTROLE_SOM_KEY, novo ? '1' : '0'); }catch(e){}
  if(novo) controleBip(); // o clique libera o som no navegador e confirma que está ouvindo
  controleDesenhar();
}
function controleCiente(id){
  const s = controleCientes(); s.add(id); controleGuardarCientes(s);
  controleDesenhar();
}
function controleVerCliente(tenant){
  const card = document.querySelector(`#controleApp [data-tenant="${CSS.escape(tenant)}"]`);
  if(card){ card.scrollIntoView({ behavior:'smooth', block:'center' }); card.classList.add('ctl-destaque'); setTimeout(()=>card.classList.remove('ctl-destaque'), 1600); }
}

/* ---------- textos ---------- */
function controleMin(iso){
  const agora = controleDados ? Date.parse(controleDados.agora) : Date.now(), t = Date.parse(iso||'');
  return isFinite(t) ? Math.max(0, Math.round((agora - t) / 60000)) : null;
}
function controleHa(iso){
  const m = controleMin(iso); if(m===null) return '';
  if(m < 1) return 'agora'; if(m < 60) return `há ${m} min`;
  const hh = Math.floor(m/60); return hh < 24 ? `há ${hh} h${m%60 ? ' ' + (m%60) + ' min' : ''}` : `há ${Math.floor(hh/24)} dia(s)`;
}
function controleHora(iso){ const t = Date.parse(iso||''); return isFinite(t) ? new Date(t).toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' }) : ''; }
function controleLista(l){ const a = Array.isArray(l) ? l.filter(Boolean) : []; return a.length ? a.slice(0, 2).join(', ') + (a.length > 2 ? ` e mais ${a.length-2}` : '') : 'aparelho'; }
function controleTextoIncidente(i){
  const d = i.detalhe || {};
  switch(i.codigo){
    case 'estabelecimento_sem_sinal': return 'Nenhum aparelho dá sinal (provável queda de internet ou energia)';
    case 'ficha_nao_enviada': return `${d.fichas||1} ficha(s) não foram para a impressora (${controleLista(d.aparelhos)})`;
    case 'impressao_parada': return `Impressora ${d.impressora||''} parada · ${d.qtd||'?'} ficha(s) esperando`;
    case 'agente_sem_sinal': return `Agente de impressão ${d.agente||''} sem sinal`;
    case 'venda_nao_subiu': return `Venda que não subiu ao servidor (${controleLista(d.aparelhos)})`;
    case 'aparelho_sumiu': return `${controleLista(d.aparelhos)} parou de dar sinal com o caixa aberto`;
    case 'caixa_travado': return `Caixa ${d.caixa||''} travado na abertura ou no fechamento`;
    case 'nfce_rejeitada': return `${d.qtd||1} nota(s) fiscal(is) rejeitada(s)${d.motivo ? ' · ' + String(d.motivo).slice(0, 90) : ''}`;
    case 'erros_tela': return `${d.qtd||5} erros de tela em 10 min`;
    default: return i.codigo;
  }
}
function controleDesde(i){ const d = i.detalhe || {}; return d.desde || i.abertoEm; }
function controleLinhaWhatsApp(i){
  if(i.gravidade!=='critico') return 'Só no painel (sem WhatsApp)';
  if(i.ausenteDesde) return 'Parece resolvido · fecha sozinho em até 3 min';
  if(!i.avisos) return 'WhatsApp saindo agora';
  const ult = controleHora(i.ultimoAvisoEm);
  const prox = i.avisos < 8 && i.ultimoAvisoEm ? ', repete às ' + controleHora(new Date(Date.parse(i.ultimoAvisoEm) + 15*60000).toISOString()) : ' (parou de repetir depois de 8 avisos)';
  return `WhatsApp enviado ${i.avisos}x, último às ${ult}${prox}`;
}
// Situação do cartão: pior incidente aberto; sem incidente, se está vendendo.
function controleSituacao(c){
  const inc = c.incidentes || [];
  if(inc.some(i=>i.gravidade==='critico')) return { tom:'vermelho', rotulo:'Crítico', ordem:0 };
  if(inc.length) return { tom:'amarelo', rotulo:'Atenção', ordem:1 };
  if(c.funcionando) return { tom:'verde', rotulo:'Tudo certo', ordem:2 };
  if(c.caixaAberto) return { tom:'cinza', rotulo:'Sem movimento', ordem:3, nota:'Caixa aberto, sem venda na última hora · alertas pausados' };
  return { tom:'cinza', rotulo:'Fechado', ordem:4, nota:'Sem caixa aberto · alertas pausados até abrir' };
}
const CONTROLE_SINAL_MIN = 3; // mesmo limite das regras (aparelho/agente calado há mais de 3 min)
function controleChipAparelho(a, versaoAtual){
  const m = controleMin(a.vistoEm), vivo = !a.saiu && m!==null && m < CONTROLE_SINAL_MIN;
  const tom = vivo ? 'ok' : (a.caixa && a.caixaAberto && !a.saiu ? 'mal' : 'off');
  const extras = [];
  if(a.pend > 0) extras.push(`${a.pend} pendente(s)`);
  if(a.fichas > 0) extras.push(`${a.fichas} ficha(s) sem imprimir`);
  if(versaoAtual && a.versao && a.versao!==versaoAtual) extras.push('versão antiga');
  const titulo = [a.usuario, a.versao ? 'versão ' + a.versao : '', a.saiu ? 'saiu para a tela de PIN' : '', 'último sinal ' + controleHa(a.vistoEm)].filter(Boolean).join(' · ');
  return `<span class="ctl-chip ctl-chip-${tom}" title="${h(titulo)}"><span class="ctl-ponto" aria-hidden="true"></span>${h(a.nome || 'Aparelho')}${extras.length ? ` · ${h(extras.join(' · '))}` : ''}<span class="sr-only"> (${vivo ? 'com sinal' : 'sem sinal'})</span></span>`;
}
function controleChipAgente(g){
  const m = controleMin(g.vistoEm), vivo = m!==null && m < CONTROLE_SINAL_MIN;
  return `<span class="ctl-chip ctl-chip-${vivo ? 'ok' : 'mal'}" title="${h('Agente de impressão' + (g.versao ? ' ' + g.versao : '') + ' · último sinal ' + controleHa(g.vistoEm))}">${ICN.printer}${h(g.nome || 'Agente')}<span class="sr-only"> (${vivo ? 'com sinal' : 'sem sinal'})</span></span>`;
}

/* ---------- tela ---------- */
function controleDesenhar(){
  const el = document.getElementById('controleApp'); if(!el || !controleAberto) return;
  const d = controleDados;
  const topo = (resumo, direita)=>`<header class="ctl-topo">
      <div><h1>Centro de controle</h1><p class="ctl-sub">${resumo}</p></div>
      <div class="ctl-acoes">${direita}
        <button type="button" class="op-btn ctl-som" onclick="controleAlternarSom()" aria-pressed="${controleSomLigado()}">${ICN.megaphone}${!controleSomLigado() ? 'Som desligado' : controleSomBloqueado() ? 'Tocar para liberar o som' : 'Som ligado'}</button>
        <button type="button" class="op-btn" onclick="fecharControle()">${ICN.chevLeft}Entrada</button>
      </div></header>`;
  if(!d){
    el.innerHTML = `<div class="ctl">${topo(controleFalhou ? 'Não foi possível ler agora. Tentando de novo a cada 15 s.' : 'Carregando…', '')}</div>`;
    return;
  }
  const versaoAtual = typeof versaoDoSite==='function' ? versaoDoSite() : '';
  const clientes = d.clientes.map(c=>({ c, s:controleSituacao(c) })).sort((a,b)=>a.s.ordem-b.s.ordem || String(a.c.nome).localeCompare(String(b.c.nome), 'pt-BR'));
  const nCrit = clientes.filter(x=>x.s.tom==='vermelho').length, nAten = clientes.filter(x=>x.s.tom==='amarelo').length;
  const nFunc = clientes.filter(x=>x.c.funcionando).length;
  const resumo = `${clientes.length} cliente(s) · ${nFunc} funcionando agora`
    + (nCrit ? ` · <b class="ctl-t-crit">${nCrit} crítico</b>` : '') + (nAten ? ` · <b class="ctl-t-aten">${nAten} atenção</b>` : '');
  const atualizado = `<span class="ctl-hora${controleFalhou ? ' ctl-t-crit' : ''}">${controleFalhou ? 'Sem atualizar desde ' : 'Atualizado às '}${new Date(controleLidoEm).toLocaleTimeString('pt-BR')}${controleFalhou ? '' : ' · a cada 15 s'}</span>`;

  // Faixas do topo: cada crítico ainda não ciente, e o WhatsApp de alertas parado.
  const cientes = controleCientes();
  const faixas = controleCriticos().filter(x=>!cientes.has(x.i.id)).map(({ c, i })=>{
    const novo = !controleVistos.has(i.id); controleVistos.add(i.id);
    return `<section class="ctl-faixa${novo ? ' ctl-pisca' : ''}" aria-label="Alerta crítico">
      <div class="ctl-faixa-ic" aria-hidden="true">${ICN.alert}</div>
      <div class="ctl-faixa-txt"><b>${h(c.nome)} — ${h(controleTextoIncidente(i))} ${h(controleHa(controleDesde(i)))}</b><span>${h(controleLinhaWhatsApp(i))}</span></div>
      <div class="ctl-faixa-bt">
        <button type="button" class="op-btn btn-danger" onclick="controleCiente(${jsArg(i.id)})">Ciente (silenciar som)</button>
        <button type="button" class="op-btn primary" onclick="controleVerCliente(${jsArg(c.tenant)})">Ver cliente</button>
      </div></section>`;
  }).join('');
  const av = d.avisos || {};
  const faixaWhats = Number(av.presos) > 0 ? `<section class="ctl-faixa ctl-faixa-aten" aria-label="WhatsApp de alertas">
      <div class="ctl-faixa-ic" aria-hidden="true">${ICN.bot}</div>
      <div class="ctl-faixa-txt"><b>Os avisos de WhatsApp não estão saindo (${Number(av.presos)} esperando há mais de 3 min)</b>
      <span>Confira se o WhatsApp do estabelecimento que manda os alertas está conectado (Configurações › WhatsApp).${av.ultimoErro ? ' Último erro: ' + h(av.ultimoErro) : ''}</span></div></section>` : '';

  // Números de hoje, somando todos os clientes.
  const tot = clientes.reduce((t, { c })=>{ const hj = c.hoje || {}; t.v += Number(hj.vendas)||0; t.f += Number(hj.faturamento)||0; return t; }, { v:0, f:0 });
  let apVivos = 0, apTotal = 0;
  clientes.forEach(({ c })=>(c.aparelhos||[]).forEach(a=>{ if(a.saiu) return; apTotal++; const m = controleMin(a.vistoEm); if(m!==null && m < CONTROLE_SINAL_MIN) apVivos++; }));
  const numeros = `<section class="ctl-numeros" aria-label="Hoje, todos os clientes">
      <div class="ctl-num"><span>Vendas hoje</span><b>${tot.v}</b></div>
      <div class="ctl-num"><span>Faturamento hoje</span><b>${h(fmt(tot.f))}</b></div>
      <div class="ctl-num"><span>Ticket médio</span><b>${tot.v ? h(fmt(tot.f/tot.v)) : '—'}</b></div>
      <div class="ctl-num"><span>Aparelhos com sinal</span><b>${apVivos} <small>de ${apTotal}</small></b></div>
    </section>`;

  const cartoes = clientes.length ? clientes.map(({ c, s })=>{
    const hj = c.hoje || {}, v = Number(hj.vendas)||0, f = Number(hj.faturamento)||0;
    const inc = (c.incidentes||[]).map(i=>`<li class="ctl-inc ctl-inc-${i.gravidade==='critico' ? 'crit' : 'aten'}">${h(controleTextoIncidente(i))} <span>${h(controleHa(controleDesde(i)))}</span></li>`).join('');
    const pisca = (c.incidentes||[]).some(i=>i.gravidade==='critico' && !cientes.has(i.id));
    const aps = (c.aparelhos||[]).filter(a=>!a.saiu || (controleMin(a.vistoEm)||0) < 12*60);
    const chips = aps.slice(0, 12).map(a=>controleChipAparelho(a, versaoAtual)).join('') + (aps.length > 12 ? `<span class="ctl-chip ctl-chip-off">+${aps.length-12}</span>` : '')
      + (c.agentes||[]).map(controleChipAgente).join('');
    return `<article class="ctl-card ctl-${s.tom}${pisca ? ' ctl-pisca' : ''}" data-tenant="${h(c.tenant)}">
      <div class="ctl-card-topo"><h2>${h(c.nome)}</h2><span class="ctl-pill">${s.rotulo}</span></div>
      ${inc ? `<ul class="ctl-incs">${inc}</ul>` : (s.nota ? `<p class="ctl-nota">${h(s.nota)}</p>` : '')}
      <div class="ctl-metricas">
        <div><span>Vendas</span><b>${v}</b></div><div><span>Faturamento</span><b>${h(fmt(f))}</b></div><div><span>Ticket</span><b>${v ? h(fmt(f/v)) : '—'}</b></div>
      </div>
      <div class="ctl-chips">${chips || '<span class="ctl-nota">Nenhum aparelho deu sinal nas últimas 24 h</span>'}</div>
      <p class="ctl-rodape">${c.ultimaVenda ? 'Última venda ' + h(controleHa(c.ultimaVenda)) : 'Sem venda nos últimos 7 dias'}</p>
    </article>`;
  }).join('') : '<div class="cash-empty">Nenhum cliente com assinatura ativa.</div>';

  el.innerHTML = `<div class="ctl">${topo(resumo, atualizado)}${faixaWhats}${faixas}${numeros}<section class="ctl-grade" aria-label="Clientes">${cartoes}</section></div>`;
}
