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
  controleTimer = setInterval(()=>{ if(controleAberto && !document.hidden){ controleLer(); controleLerDetalhe(); } }, CONTROLE_MS);
}
function fecharControle(){
  controleAberto = false;
  if(controleTimer){ clearInterval(controleTimer); controleTimer = null; }
  controleDados = null; controleFalhou = false; // reabrir com outra sessão não mostra a leitura anterior
  controleDetalhe = ''; controleDetalheDados = null; controleDetalheFalhou = false;
  controleServidores = null; controleServidoresEm = 0;
  const el = document.getElementById('controleApp'); if(el){ el.hidden = true; el.innerHTML = ''; }
  document.body.classList.remove('controle-aberto');
  // Sem o ?controle na barra: recarregar a página volta para a entrada, não para o painel.
  try{ if(controleQuerAbrir()) history.replaceState(null, '', location.pathname + location.hash); }catch(e){}
}
document.addEventListener('visibilitychange', ()=>{ if(controleAberto && !document.hidden && Date.now()-controleLidoEm > 5000){ controleLer(); controleLerDetalhe(); } });

/* ---------- servidores (etapa 4) ---------- */
// Uso do Supabase e da VPS do WhatsApp (controle_servidores, migration 20261202000000_controle_servidores). Lido no
// máximo a cada 60 s, junto com o resumo. Egress não tem API: o cartão leva à página de uso da organização no Supabase.
// Problema na VPS só aparece aqui (o WhatsApp de alerta sai da própria VPS).
let controleServidores = null, controleServidoresEm = 0;
const CONTROLE_SRV_MS = 60000, CONTROLE_EGRESS_URL = 'https://supabase.com/dashboard/org/vnshlsvnbtiloynzgdqu/usage';
const CONTROLE_VPS_SEM_SINAL_MIN = 15, CONTROLE_VPS_DISCO_MAX = 85, CONTROLE_SB_MAX = 90;
async function controleLerServidores(){
  if(Date.now() - controleServidoresEm < CONTROLE_SRV_MS) return;
  try{
    const { data, error } = await supabaseClient.rpc('controle_servidores');
    if(!error && data && data.supabase){ controleServidores = data; controleServidoresEm = Date.now(); }
  }catch(e){ /* fica a leitura anterior */ }
}
function controlePct(usado, limite){ const u = Number(usado)||0, l = Number(limite)||0; return l > 0 ? Math.round(u / l * 1000) / 10 : 0; }
function controleBytes(n){
  const v = Number(n)||0;
  if(v >= 1073741824) return (v/1073741824).toLocaleString('pt-BR', { maximumFractionDigits:1 }) + ' GB';
  if(v >= 1048576) return Math.round(v/1048576).toLocaleString('pt-BR') + ' MB';
  return Math.round(v/1024).toLocaleString('pt-BR') + ' KB';
}
function controleNomeServico(nome){ return String(nome||'').replace(/^evolution-/, '').replace(/-\d+$/, '') || 'serviço'; }
function controleMinServidores(iso){
  const t = Date.parse(iso||''), agora = controleServidores ? Date.parse(controleServidores.agora) : Date.now();
  return isFinite(t) ? Math.max(0, Math.round((agora - t) / 60000)) : null;
}
// O que vira faixa amarela no topo.
function controleServidoresProblemas(){
  const d = controleServidores; if(!d) return [];
  const out = [], sb = d.supabase || {}, lim = sb.limites || {};
  [['banco', 'Banco do Supabase'], ['arquivos', 'Arquivos do Supabase'], ['mau', 'Usuários ativos no mês']].forEach(([k, nome])=>{
    const p = controlePct(sb[k], lim[k]); if(p > CONTROLE_SB_MAX) out.push(`${nome} em ${p.toLocaleString('pt-BR')}% do plano`);
  });
  const pc = controlePct(sb.conexoes, sb.maxConexoes); if(pc > CONTROLE_SB_MAX) out.push(`Conexões do banco em ${pc.toLocaleString('pt-BR')}%`);
  const v = d.vps;
  if(v){
    const m = controleMinServidores(v.vistoEm);
    if(m!==null && m > CONTROLE_VPS_SEM_SINAL_MIN) out.push(`VPS do WhatsApp sem sinal há ${m} min`);
    const pd = controlePct(v.discoUsadoGb, v.discoTotalGb); if(pd > CONTROLE_VPS_DISCO_MAX) out.push(`Disco da VPS em ${pd.toLocaleString('pt-BR')}%`);
    (v.servicos||[]).filter(x=>!x.ok).forEach(x=>out.push(`Serviço ${controleNomeServico(x.nome)} parado na VPS`));
  }
  return out;
}
function controleFaixaServidores(){
  const l = controleServidoresProblemas(); if(!l.length) return '';
  return `<section class="ctl-faixa ctl-faixa-aten" aria-label="Servidores">
      <div class="ctl-faixa-ic" aria-hidden="true">${ICN.monitor}</div>
      <div class="ctl-faixa-txt"><b>Servidores: ${h(l[0])}${l.length > 1 ? ` e mais ${l.length-1}` : ''}</b>${l.length > 1 ? `<span>${h(l.join(' · '))}</span>` : ''}</div></section>`;
}
function controleCresc(v, fmtV){
  if(v===null || v===undefined || !isFinite(Number(v))) return '';
  const n = Number(v); return `<small class="ctl-comp">${n >= 0 ? '+' : '−'}${h(fmtV(Math.abs(n)))} em 7 dias</small>`;
}
function controleBarra(rotulo, usado, limite, texto, cresc){
  const p = controlePct(usado, limite), tom = p > 90 ? 'mal' : p >= 70 ? 'aten' : 'ok';
  return `<div class="ctl-srv-item"><div class="ctl-srv-lin"><span>${h(rotulo)}</span><b>${texto ? h(texto) + ' · ' : ''}${p.toLocaleString('pt-BR')}%</b></div>
    <div class="ctl-srv-barra ctl-srv-${tom}" role="progressbar" aria-label="${h(rotulo)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, p)}"><span style="--a:${Math.min(100, Math.max(p, 1))}%"></span></div>${cresc||''}</div>`;
}
function controleServidoresHtml(){
  const d = controleServidores; if(!d) return '';
  const sb = d.supabase || {}, lim = sb.limites || {}, hi = d.historico || {}, v = d.vps;
  const hd = k=>(hi[k] ? hi[k].d7 : null);
  const supa = `<article class="ctl-srv-card"><div class="ctl-card-topo"><h3>Supabase · plano Pro</h3></div>
      ${controleBarra('Banco', sb.banco, lim.banco, `${controleBytes(sb.banco)} de ${controleBytes(lim.banco)}`, controleCresc(hd('banco'), controleBytes))}
      ${controleBarra('Arquivos', sb.arquivos, lim.arquivos, `${controleBytes(sb.arquivos)} de ${controleBytes(lim.arquivos)}`, controleCresc(hd('arquivos'), controleBytes))}
      ${controleBarra('Usuários ativos no mês', sb.mau, lim.mau, `${(Number(sb.mau)||0).toLocaleString('pt-BR')} de ${(Number(lim.mau)||0).toLocaleString('pt-BR')}`, controleCresc(hd('mau'), x=>x.toLocaleString('pt-BR')))}
      ${controleBarra('Conexões abertas', sb.conexoes, sb.maxConexoes, `${Number(sb.conexoes)||0} de ${Number(sb.maxConexoes)||0}`)}
      <p class="ctl-nota">Egress (tráfego de saída) não tem leitura automática. <a href="${CONTROLE_EGRESS_URL}" target="_blank" rel="noopener noreferrer">Ver egress no Supabase</a></p>
    </article>`;
  let vps;
  if(!v) vps = `<article class="ctl-srv-card"><div class="ctl-card-topo"><h3>VPS do WhatsApp</h3></div><p class="ctl-nota">Sem sinal ainda. O coletor da VPS ainda não mandou nenhum dado.</p></article>`;
  else {
    const m = controleMinServidores(v.vistoEm);
    const serv = (v.servicos||[]).map(x=>`<span class="ctl-chip ctl-chip-${x.ok ? 'ok' : 'mal'}"><span class="ctl-ponto" aria-hidden="true"></span>${h(controleNomeServico(x.nome))}<span class="sr-only"> (${x.ok ? 'no ar' : 'parado'})</span></span>`).join('');
    vps = `<article class="ctl-srv-card"><div class="ctl-card-topo"><h3>VPS do WhatsApp</h3></div>
      ${controleBarra('CPU (média de 5 min)', v.cpu, 100, '')}
      ${controleBarra('Memória', v.memUsadaMb, v.memTotalMb, `${controleBytes((Number(v.memUsadaMb)||0)*1048576)} de ${controleBytes((Number(v.memTotalMb)||0)*1048576)}`, controleCresc(hd('vps_mem'), x=>controleBytes(x*1048576)))}
      ${controleBarra('Disco', v.discoUsadoGb, v.discoTotalGb, `${(Number(v.discoUsadoGb)||0).toLocaleString('pt-BR')} GB de ${(Number(v.discoTotalGb)||0).toLocaleString('pt-BR')} GB`, controleCresc(hd('vps_disco'), x=>x.toLocaleString('pt-BR', { maximumFractionDigits:1 }) + ' GB'))}
      <div class="ctl-chips">${serv || '<span class="ctl-nota">Nenhum serviço informado</span>'}</div>
      <p class="ctl-rodape${m!==null && m > CONTROLE_VPS_SEM_SINAL_MIN ? ' ctl-t-crit' : ''}">Último sinal ${m===null ? '—' : m < 1 ? 'agora' : `há ${m} min`}</p></article>`;
  }
  return `<section class="ctl-srv" aria-label="Servidores"><h2>Servidores</h2><div class="ctl-srv-grade">${supa}${vps}</div></section>`;
}

/* ---------- detalhe do cliente (etapa 3) ---------- */
// Lê controle_cliente (migration 20261201000000_controle_detalhe) junto com o resumo, a cada 15 s, só com a aba visível.
// O resumo continua sendo lido para o som e as faixas dos críticos de qualquer cliente.
let controleDetalhe = '', controleDetalheDados = null, controleDetalheLendo = false, controleDetalheFalhou = false;
function controleAbrirDetalhe(tenant){
  controleDetalhe = String(tenant||''); controleDetalheDados = null; controleDetalheFalhou = false;
  controleDesenhar();
  const el = document.getElementById('controleApp'); if(el) el.scrollTop = 0;
  controleLerDetalhe();
}
function controleVoltarLista(){ controleDetalhe = ''; controleDetalheDados = null; controleDetalheFalhou = false; controleDesenhar(); }
async function controleLerDetalhe(){
  if(controleDetalheLendo || !controleAberto || !controleDetalhe) return;
  const t = controleDetalhe; controleDetalheLendo = true;
  try{
    const { data, error } = await supabaseClient.rpc('controle_cliente', { p_tenant: t });
    if(!controleAberto || controleDetalhe!==t) return;
    if(error){
      const msg = String(error.message||'');
      if(/sem permissao/i.test(msg)){ fecharControle(); toast('O Centro de controle precisa da conta da plataforma. Entre de novo com o e-mail.', 'error'); return; }
      if(/nao monitorado/i.test(msg)){ controleVoltarLista(); toast('Esse cliente não está com assinatura ativa.'); return; }
      controleDetalheFalhou = true;
    } else if(data && data.tenant===t){ controleDetalheDados = data; controleDetalheFalhou = false; }
  }catch(e){ controleDetalheFalhou = true; }
  finally{ controleDetalheLendo = false; }
  controleDesenhar();
}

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
      await controleLerServidores();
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
function controleVerCliente(tenant){ controleAbrirDetalhe(tenant); } // etapa 3: "Ver cliente" abre o detalhe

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

/* ---------- vendas por hora e mais vendidos (etapa 3) ---------- */
function controleQtd(n){ const v = Number(n)||0; return Number.isInteger(v) ? String(v) : v.toLocaleString('pt-BR', { maximumFractionDigits:2 }); }
// Horas mostradas no gráfico: das 10h às 23h, esticando para incluir qualquer hora com venda (madrugada, café da manhã).
function controleFaixaHoras(...listas){
  let ini = 10, fim = 23;
  listas.forEach(l=>(Array.isArray(l) ? l : []).forEach((v, hr)=>{ if(Number(v) > 0){ ini = Math.min(ini, hr); fim = Math.max(fim, hr); } }));
  return [ini, fim];
}
function controleResumoHoras(horas){
  const l = Array.isArray(horas) ? horas.map(Number) : [];
  const max = Math.max(0, ...l); if(!max) return 'Sem vendas hoje';
  return `Pico às ${l.indexOf(max)}h, com ${max} venda(s)`;
}
function controleMiniHoras(horas){
  const l = Array.isArray(horas) ? horas.map(v=>Number(v)||0) : [];
  if(!l.some(v=>v > 0)) return '';
  const [ini, fim] = controleFaixaHoras(l), vals = l.slice(ini, fim + 1), max = Math.max(1, ...vals);
  return `<div class="ctl-mini"><span class="ctl-mini-tit">Vendas por hora</span>
    <div class="ctl-mini-barras" role="img" aria-label="${h(controleResumoHoras(l))}">${vals.map((v, k)=>`<span style="--a:${v ? Math.max(6, Math.round(v/max*100)) : 2}%" title="${ini+k}h: ${v} venda(s)"></span>`).join('')}</div>
    <div class="ctl-mini-eixo"><span>${ini}h</span><span>${fim}h</span></div></div>`;
}
function controleTop3(top){
  const l = Array.isArray(top) ? top : []; if(!l.length) return '';
  return `<div><span class="ctl-mini-tit">Mais vendidos hoje</span><ol class="ctl-top3">${l.map(p=>`<li>${h(p.nome)} — ${h(controleQtd(p.qtd))}</li>`).join('')}</ol></div>`;
}
// "sexta passada" / "sábado passado" (dia da semana de agora, em São Paulo).
function controleDiaPassado(iso){
  const t = Date.parse(iso||''); const dia = (isFinite(t) ? new Date(t) : new Date()).toLocaleDateString('pt-BR', { weekday:'long', timeZone:'America/Sao_Paulo' }).split('-')[0];
  return dia + (/^(sábado|domingo)$/.test(dia) ? ' passado' : ' passada');
}
function controleNoDia(dia){ return (/passado$/.test(dia) ? 'no ' : 'na ') + dia; } // "no sábado passado" / "na sexta passada"
function controleComparar(hoje, antes, dia, menosRuim){
  hoje = Number(hoje)||0; antes = Number(antes)||0;
  if(!antes) return hoje ? `<small class="ctl-comp">sem venda ${h(controleNoDia(dia))} até esta hora</small>` : '';
  const p = Math.round((hoje - antes) / antes * 100);
  const cls = p > 0 ? 'ctl-comp-mais' : p < 0 && !menosRuim ? 'ctl-comp-menos' : '';
  return `<small class="ctl-comp ${cls}">${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}% vs. ${h(dia)}</small>`;
}
function controleDur(ini, fim){
  const a = Date.parse(ini||''), b = Date.parse(fim||''); if(!isFinite(a) || !isFinite(b)) return '';
  const m = Math.max(1, Math.round((b - a) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m/60)} h${m%60 ? ' ' + (m%60) + ' min' : ''}`;
}

function controleDesenharDetalhe(direita, avisos){
  const d = controleDetalheDados;
  const c = ((controleDados && controleDados.clientes) || []).find(x=>x.tenant===controleDetalhe) || null;
  const s = controleSituacao(c || { incidentes: [], funcionando: d && d.funcionando, caixaAberto: d && d.caixaAberto });
  const nome = (d && d.nome) || (c && c.nome) || 'Cliente';
  const topo = `<header class="ctl-topo ctl-${s.tom}">
      <div class="ctl-det-tit"><button type="button" class="op-btn" onclick="controleVoltarLista()">${ICN.chevLeft}Todos os clientes</button><h1>${h(nome)}</h1><span class="ctl-pill">${s.rotulo}</span></div>
      <div class="ctl-acoes">${direita}</div></header>`;
  if(!d) return `<div class="ctl">${topo}${avisos}<div class="cash-empty">${controleDetalheFalhou ? 'Não foi possível ler este cliente agora. Tentando de novo a cada 15 s.' : 'Carregando…'}</div></div>`;

  const dia = controleDiaPassado(d.agora), hj = d.hoje || {}, an = d.antesAteAgora || {}, ab = d.abertas || {};
  const v = Number(hj.vendas)||0, f = Number(hj.faturamento)||0, va = Number(an.vendas)||0, fa = Number(an.faturamento)||0;
  const numeros = `<section class="ctl-numeros" aria-label="Números de hoje">
      <div class="ctl-num"><span>Vendas</span><b>${v}</b>${controleComparar(v, va, dia)}</div>
      <div class="ctl-num"><span>Faturamento</span><b>${h(fmt(f))}</b>${controleComparar(f, fa, dia)}</div>
      <div class="ctl-num"><span>Ticket médio</span><b>${v ? h(fmt(f/v)) : '—'}</b>${v && va ? controleComparar(f/v, fa/va, dia) : ''}</div>
      <div class="ctl-num"><span>Comandas abertas</span><b>${Number(ab.qtd)||0}</b><small class="ctl-comp">${h(fmt(ab.valor))} em aberto</small></div>
    </section>`;

  const incs = (d.incidentes||[]).map(i=>{
    const aberto = !i.fechadoEm, cls = aberto ? (i.gravidade==='critico' ? 'ctl-prob-crit' : 'ctl-prob-aten') : 'ctl-prob-ok';
    const selo = aberto ? `Aberto ${controleHa(controleDesde(i))}` : `Resolvido · ${controleDur(i.abertoEm, i.fechadoEm)}`;
    const linha = aberto ? controleLinhaWhatsApp(i) : `Das ${controleHora(i.abertoEm)} às ${controleHora(i.fechadoEm)}${i.avisos ? ` · ${i.avisos} WhatsApp(s)` : ''}`;
    return `<li class="ctl-prob ${cls}"><div><b>${h(controleTextoIncidente(i))}</b><span class="ctl-prob-selo">${h(selo)}</span></div><span>${h(linha)}</span></li>`;
  }).join('');
  const quedas = (d.quedas||[]).map(q=>`<li>${h(q.aparelho)} — sem internet ${q.fim ? `das ${h(controleHora(q.inicio))} às ${h(controleHora(q.fim))} (${h(controleDur(q.inicio, q.fim))})` : `desde ${h(controleHora(q.inicio))}`}${Number(q.pendencias) ? ` · ${Number(q.pendencias)} envio(s) esperando ao voltar` : ''}</li>`).join('');
  const problemas = `<section class="ctl-bloco" aria-label="Problemas de hoje"><h2>Problemas de hoje</h2>
      ${incs ? `<ul class="ctl-probs">${incs}</ul>` : '<p class="ctl-nota">Nenhum problema hoje.</p>'}
      ${quedas ? `<h3>Quedas de internet</h3><ul class="ctl-quedas">${quedas}</ul>` : ''}</section>`;

  const hh = (d.horasHoje||[]).map(x=>Number(x)||0), ha = (d.horasAntes||[]).map(x=>Number(x)||0);
  const [ini, fim] = controleFaixaHoras(hh, ha), max = Math.max(1, ...hh.slice(ini, fim+1), ...ha.slice(ini, fim+1));
  const alt = x=>x ? Math.max(3, Math.round(x/max*100)) : 1;
  const cols = []; for(let k = ini; k <= fim; k++) cols.push(`<div class="ctl-gr-col" title="${k}h: ${hh[k]||0} hoje, ${ha[k]||0} ${h(controleNoDia(dia))}"><span class="ctl-gr-antes" style="--a:${alt(ha[k]||0)}%"></span><span class="ctl-gr-hoje" style="--a:${alt(hh[k]||0)}%"></span></div>`);
  const rots = []; for(let k = ini; k <= fim; k++) rots.push(`<span>${k}h</span>`);
  const grafico = `<section class="ctl-bloco ctl-bloco-largo" aria-label="Vendas por hora"><div class="ctl-bloco-topo"><h2>Vendas por hora</h2>
      <div class="ctl-legenda"><span><i class="ctl-gr-hoje"></i>Hoje</span><span><i class="ctl-gr-antes"></i>${h(dia.charAt(0).toUpperCase() + dia.slice(1))}</span></div></div>
      <div class="ctl-gr" role="img" aria-label="${h('Hoje: ' + controleResumoHoras(hh) + '. ' + dia + ': ' + controleResumoHoras(ha))}">${cols.join('')}</div>
      <div class="ctl-gr-eixo">${rots.join('')}</div></section>`;

  const top = d.top || [], maxQ = Math.max(1, ...top.map(p=>Number(p.qtd)||0));
  const maisVendidos = `<section class="ctl-bloco" aria-label="Mais vendidos hoje"><h2>Mais vendidos hoje</h2>
      ${top.length ? `<ol class="ctl-ranking">${top.map((p, k)=>`<li><span class="ctl-rk-pos">${k+1}.</span><span class="ctl-rk-nome"><span>${h(p.nome)}</span><i style="--a:${Math.round((Number(p.qtd)||0)/maxQ*100)}%"></i></span><b>${h(controleQtd(p.qtd))}</b><span class="ctl-rk-valor">${h(fmt(p.valor))}</span></li>`).join('')}</ol>` : '<p class="ctl-nota">Sem vendas hoje.</p>'}</section>`;

  const versaoAtual = typeof versaoDoSite==='function' ? versaoDoSite() : '';
  const linhas = (d.aparelhos||[]).map(a=>{
    const m = controleMin(a.vistoEm), vivo = !a.saiu && m!==null && m < CONTROLE_SINAL_MIN, mal = !vivo && a.caixa && a.caixaAberto && !a.saiu;
    const espera = [Number(a.pend) ? `${a.pend} envio(s)` : '', Number(a.fichas) ? `${a.fichas} ficha(s)` : ''].filter(Boolean).join(' · ') || '0';
    return `<tr><td><span class="ctl-ponto ctl-ponto-${vivo ? 'ok' : mal ? 'mal' : 'off'}" aria-hidden="true"></span>${h(a.nome || 'Aparelho')}<span class="sr-only"> (${vivo ? 'com sinal' : 'sem sinal'})</span></td>
      <td>${h(a.usuario || '—')}${a.saiu ? ' <small>(saiu)</small>' : ''}</td><td>${h(a.tela || '—')}</td>
      <td class="${mal ? 'ctl-t-crit' : ''}">${h(controleHa(a.vistoEm))}</td><td class="${espera!=='0' ? 'ctl-t-crit' : ''}">${h(espera)}</td>
      <td>${h(a.versao || '—')}${versaoAtual && a.versao && a.versao!==versaoAtual ? ' <small class="ctl-t-aten">(antiga)</small>' : ''}</td></tr>`;
  }).concat((d.agentes||[]).map(g=>{
    const m = controleMin(g.vistoEm), vivo = m!==null && m < CONTROLE_SINAL_MIN;
    return `<tr><td><span class="ctl-ponto ctl-ponto-${vivo ? 'ok' : 'mal'}" aria-hidden="true"></span>${h(g.nome || 'Agente')}<span class="sr-only"> (${vivo ? 'com sinal' : 'sem sinal'})</span></td>
      <td>agente de impressão</td><td>—</td><td class="${vivo ? '' : 'ctl-t-crit'}">${h(controleHa(g.vistoEm))}</td><td>—</td><td>${h(g.versao || '—')}</td></tr>`;
  })).join('');
  const aparelhos = `<section class="ctl-bloco ctl-bloco-largo" aria-label="Aparelhos"><h2>Aparelhos</h2>
      ${linhas ? `<div class="hub-tabela"><table class="ctl-tabela"><thead><tr><th>Aparelho</th><th>Quem está</th><th>Tela</th><th>Último sinal</th><th>Esperando enviar</th><th>Versão</th></tr></thead><tbody>${linhas}</tbody></table></div>` : '<p class="ctl-nota">Nenhum aparelho deu sinal nas últimas 24 h.</p>'}</section>`;

  return `<div class="ctl">${topo}${avisos}${numeros}<div class="ctl-det-grade">${problemas}${grafico}${maisVendidos}${aparelhos}</div></div>`;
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
  const faixaWhats = (Number(av.presos) > 0 ? `<section class="ctl-faixa ctl-faixa-aten" aria-label="WhatsApp de alertas">
      <div class="ctl-faixa-ic" aria-hidden="true">${ICN.bot}</div>
      <div class="ctl-faixa-txt"><b>Os avisos de WhatsApp não estão saindo (${Number(av.presos)} esperando há mais de 3 min)</b>
      <span>Confira se o WhatsApp do estabelecimento que manda os alertas está conectado (Configurações › WhatsApp).${av.ultimoErro ? ' Último erro: ' + h(av.ultimoErro) : ''}</span></div></section>` : '') + controleFaixaServidores();
  if(controleDetalhe){
    const som = `<button type="button" class="op-btn ctl-som" onclick="controleAlternarSom()" aria-pressed="${controleSomLigado()}">${ICN.megaphone}${!controleSomLigado() ? 'Som desligado' : controleSomBloqueado() ? 'Tocar para liberar o som' : 'Som ligado'}</button>`;
    el.innerHTML = controleDesenharDetalhe(atualizado + som, faixaWhats + faixas);
    return;
  }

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
      ${controleMiniHoras(c.horas)}${controleTop3(c.top)}
      <div class="ctl-chips">${chips || '<span class="ctl-nota">Nenhum aparelho deu sinal nas últimas 24 h</span>'}</div>
      <div class="ctl-card-pe"><p class="ctl-rodape">${c.ultimaVenda ? 'Última venda ' + h(controleHa(c.ultimaVenda)) : 'Sem venda nos últimos 7 dias'}</p>
        <button type="button" class="op-btn ctl-ver" onclick="controleAbrirDetalhe(${jsArg(c.tenant)})">Ver detalhe${ICN.chevRight}</button></div>
    </article>`;
  }).join('') : '<div class="cash-empty">Nenhum cliente com assinatura ativa.</div>';

  el.innerHTML = `<div class="ctl">${topo(resumo, atualizado)}${faixaWhats}${faixas}${numeros}<section class="ctl-grade" aria-label="Clientes">${cartoes}</section>${controleServidoresHtml()}</div>`;
}
