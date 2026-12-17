/* ============ MODO GARÇOM (mobile) ============ */
let gcFlow = { saleId:null, step:'home', category:null };
let gcCart = [];
let gcRequester = null;
// Rascunho da venda avulsa em cobrança: reaproveitado entre tentativas para o finalizeSale não
// duplicar a venda nem mandar a ficha de novo para a cozinha.
let gcChargeDraft = null;

// Visual A, etapa 4 (22/10): topo claro com saudação, comandas em lista (cota, nome, local,
// tempo, total) e "Cliente avulso" / "+ Abrir comanda" fixos embaixo. Antes: barra grafite,
// comandas em blocos e os botões no meio da tela.
/* 16/12 (dono): primeiro só os cards (Ficha, Mesa, Comanda). A busca e a lista aparecem depois da escolha:
   Mesa traz só as mesas, Comanda traz as comandas, Ficha vai direto para os produtos. gcModoHome guarda a escolha
   (a atualização periódica redesenha a tela no mesmo modo); cobrar ou sair volta para os cards. */
let gcModoHome = null;
// 16/12 (dono): além de "12" e "Mesa 12", conta como mesa a comanda com o nome de uma mesa cadastrada ("Mesa VIP").
function gcEhMesa(s){ const n = String(s.customerName||'').trim(); return /^(mesa\s*)?\d+$/i.test(n) || (!s.memberId && typeof mesaNomeCadastrado==='function' && mesaNomeCadastrado(n)); }
function gcVoltarCards(){ gcModoHome = null; mesaPendenteLimpar(); gcRenderHome(); }
function gcRenderHome(){
  gcFlow = { saleId:null, step:'home', category:null }; gcCart=[]; levarJunto.gc=false; gcRequester=null; gcChargeDraft=null;
  const screen = document.getElementById('gcScreen'); if(!screen) return;
  // 06/12 (trava por plano): o app do garçom é do plano Salão. Fora dele, explica e deixa sair.
  if(typeof recursoLiberado==='function' && !recursoLiberado('garcom')){
    screen.innerHTML = gcBarHtml('App do garçom', '') + `<div class="gc-body"><div class="empty-state"><p><b>O app do garçom faz parte do plano Salão.</b></p><p>Peça ao administrador para liberar. Enquanto isso, os pedidos são lançados no caixa.</p><button class="btn btn-block" onclick="gcLogout()">Sair</button></div></div>`;
    return;
  }
  // a atualização periódica redesenha a tela: mantém o que estava digitado na busca
  const prev = document.getElementById('gcSearch'), prevQ = prev ? prev.value : '', searchFocused = document.activeElement===prev;
  const open = state.sales.filter(s=>s.status==='open');
  const isBar = (state.settings.operationMode||'clube')==='bar';
  const nome = String(currentUser&&currentUser.name||'').trim(), inicial = (nome[0]||'?').toUpperCase();
  const cards = gcCardsLigados();
  if(gcModoHome==='mesa' && !cards.mesa) gcModoHome = null;
  if(gcModoHome==='comanda' && !cards.cota) gcModoHome = null;
  const barra = `<div class="gc-bar gc-bar-home"><span class="gc-avatar" aria-hidden="true">${h(inicial)}</span><div class="gc-title">Olá, ${h(nome.split(' ')[0]||'garçom')}<small>${open.length} ${open.length===1?'comanda':'comandas'} em andamento</small></div><button class="gc-menu-btn" aria-label="Menu" onclick="gcToggleMenu()">${ICN.menu}</button><div class="gc-menu-panel" id="gcMenuPanel"><button onclick="gcToggleTheme()">${document.documentElement.getAttribute('data-theme')==='dark'?'Modo claro':'Modo escuro'}</button><button onclick="gcLogout()">Sair</button></div></div>`;
  if(!gcModoHome){
    screen.innerHTML = barra + `<div class="gc-body">${gcCardsHtml() || '<p class="gc-empty">Nenhum card ligado. Peça ao administrador para ligar em Configurações › App do garçom.</p>'}</div>`;
    return;
  }
  if(gcModoHome==='mesa'){
    screen.innerHTML = barra + `<div class="gc-body">
      <button class="gc-voltar-cards" onclick="gcVoltarCards()">${ICN.chevLeft} Mesa</button>
      ${gcMesasGradeHtml() ? `<div class="gc-section-label">Toque na mesa</div>${gcMesasGradeHtml()}` : ''}
      <input id="gcSearch" type="search" inputmode="numeric" placeholder="Número da mesa" oninput="gcRenderOpenTiles()" enterkeyhint="search" autocomplete="off">
      <div class="gc-section-label">Mesas abertas</div>
      <div class="gc-row-list" id="gcOpenTiles"></div>
    </div>
    <div class="gc-footer"><button class="gc-btn-review" onclick="gcCard('mesa')">+ Abrir mesa</button></div>`;
    gcRenderOpenTiles();
    if(prevQ){ const q=document.getElementById('gcSearch'); q.value=prevQ; gcRenderOpenTiles(); }
    if(searchFocused) document.getElementById('gcSearch').focus();
    return;
  }
  screen.innerHTML = barra + `
    <div class="gc-body">
      <button class="gc-voltar-cards" onclick="gcVoltarCards()">${ICN.chevLeft} Comanda</button>
      ${mesaAvisoHtml()}
      <input id="gcSearch" type="search" placeholder="${isBar?'Número da mesa ou nome do cliente':'Nome ou cota do sócio'}" oninput="gcRenderHomeSearch(this.value)" enterkeyhint="search" autocomplete="off">
      <div id="gcHomeResults"></div>
      <div class="gc-section-label">Em andamento</div>
      <div class="gc-row-list" id="gcOpenTiles"></div>
    </div>
    <div class="gc-footer">${isBar
      ? `<button class="gc-btn-review" onclick="gcOpenBarComanda()">+ Abrir comanda</button>`
      : `<button class="gc-btn-review" onclick="gcStartComanda()">+ Abrir comanda</button>`}</div>`; // 16/12 (dono): sem "Cliente avulso" (venda à vista é a Ficha)
  gcRenderOpenTiles();
  if(prevQ){ const q=document.getElementById('gcSearch'); q.value=prevQ; gcRenderHomeSearch(prevQ); }
  if(searchFocused) document.getElementById('gcSearch').focus();
}
/* 15/12 (dono, visual A): cards Ficha, Mesa e Cota no início do app. O administrador liga e desliga cada um em
   Configurações › App do garçom (ex.: evento só à vista = só Ficha). Cota só existe no modo clube. */
function gcCardsLigados(){
  const c = state.settings.garcomCards || {}, isBar = (state.settings.operationMode||'clube')==='bar';
  return { ficha:c.ficha!==false, mesa:c.mesa!==false, cota:c.cota!==false }; // 16/12: Comanda também no modo bar (pelo nome)
}
function gcCardsHtml(){
  const c = gcCardsLigados();
  const card = (id, letra, nome, desc, prim) => `<button class="gc-card${prim?' gc-card-prim':''}" onclick="gcCard(${jsArg(id)})"><span class="gc-card-ic" aria-hidden="true">${letra}</span><span class="gc-card-tx"><b>${nome}</b><small>${desc}</small></span></button>`;
  const lista = [c.ficha && card('ficha','#','Ficha','Venda à vista com número. Cobra na hora.',1), c.mesa && card('mesa','M','Mesa','Abre ou continua a comanda da mesa.'), c.cota && card('cota','C','Comanda', (state.settings.operationMode||'clube')==='bar' ? 'Comanda pelo nome do cliente.' : 'Comanda do sócio (nome ou cota).')].filter(Boolean);
  return lista.length ? `<div class="gc-section-label">O que vai lançar?</div><div class="gc-cards">${lista.join('')}</div>` : '';
}
function gcCard(id){
  mesaPendenteLimpar(); // 16/12: card escolhido à mão não leva mesa de um toque antigo no mapa
  if(id==='ficha'){
    gcFlow = { saleId:null, step:'categories', category:null, avulso:'Ficha', ficha:true }; gcCart=[]; levarJunto.gc=false; gcRequester=null; gcChargeDraft=null;
    return gcRenderCategories();
  }
  if(id==='mesa' && gcModoHome!=='mesa'){ gcModoHome = 'mesa'; return gcRenderHome(); }
  if(id==='cota'){ gcModoHome = 'comanda'; gcRenderHome(); const q = document.getElementById('gcSearch'); if(q) q.focus(); return; }
  if(id==='mesa'){
    openModal('Mesa', `<div class="field"><label for="gcMesaNum">Número da mesa</label><input id="gcMesaNum" inputmode="numeric" autocomplete="off"></div>
      <div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="primary" onclick="gcMesaAbrir()">Abrir</button></div>`);
    setTimeout(()=>{ const i=document.getElementById('gcMesaNum'); if(i) i.focus(); }, 50);
    return;
  }
}
// Mesa: abre a comanda pelo número (já aberta = continua a mesma, pela busca).
function gcMesaAbrir(){
  const n = (document.getElementById('gcMesaNum')||{}).value||'';
  if(!n.trim()){ toast('Digite o número da mesa.'); return; }
  if(!state.cashSession || state.cashSession.status!=='open'){ closeModal(); toast(gcMsgCaixaFechado()); return; } // 16/12 (dono): sem caixa aberto, garçom não abre mesa
  const nome = 'Mesa '+n.trim();
  // Comanda aberta antes do card pode ter só o número ("12") ou "Mesa 12": as duas contam como a mesma mesa.
  const iguais = [nome.toLowerCase(), n.trim().toLowerCase()];
  const aberta = state.sales.find(x=>x.status==='open' && iguais.includes(String(x.customerName||'').trim().toLowerCase().replace(/\s+/g,' ')));
  closeModal();
  if(aberta) return gcOpenComanda(aberta.id);
  const q = document.getElementById('gcSearch'); if(q) q.value = nome;
  return gcOpenBarComanda();
}
// "+ Abrir comanda" no clube: a comanda é aberta pelo sócio achado na busca (gcSelectMember).
function gcStartComanda(){
  const q = document.getElementById('gcSearch');
  if(q && q.value.trim()){ gcRenderHomeSearch(q.value); return; }
  toast('Digite o nome ou a cota do sócio na busca.'); if(q) q.focus();
}
async function gcOpenBarComanda(){
  const name = (document.getElementById('gcSearch')?.value||'').trim();
  if(!name){ toast('Digite o número da mesa ou o nome do cliente na busca acima.'); document.getElementById('gcSearch')?.focus(); return; }
  const s = { id:uid(), type:'comanda', tableNumber:null, orderNumber:await nextOrderNumber(), memberId:null, dependentId:null, dependentName:'', customerName:name, items:[], total:0, status:'open', payments:[], openedAt:new Date().toISOString(), operatorName:currentUser.name };
  state.sales.push(s); save('sales');
  gcOpenFlow(s.id);
}
function gcRenderOpenTiles(){
  const el = document.getElementById('gcOpenTiles'); if(!el) return;
  const busca = String((document.getElementById('gcSearch')||{}).value||'').trim().toLowerCase();
  const open = state.sales.filter(s=>s.status==='open')
    .filter(s=> gcModoHome==='mesa' ? gcEhMesa(s) && (!busca || String(s.customerName||'').toLowerCase().replace(/^mesa\s*/,'').startsWith(busca.replace(/^mesa\s*/,''))) : gcModoHome==='comanda' ? !gcEhMesa(s) : true)
    .sort((a,b)=>new Date(a.openedAt||0)-new Date(b.openedAt||0));
  el.innerHTML = open.length ? open.map(s=>{
    const info = comandaPersonData(s);
    const label = info.quota || (s.orderNumber?'#'+s.orderNumber:(info.person||'?').slice(0,4).toUpperCase());
    const meta = [s.local||'', fmtOpenDuration(kOrderAgeMin(s.openedAt))].filter(Boolean).join(' · ');
    return `<button class="gc-row ${s.locked?'gc-row-locked':''}" onclick="gcOpenComanda(${jsArg(s.id)})"><span class="gc-row-num">${h(label)}</span><span class="gc-row-main"><b>${h(info.person||'')}</b><small>${h(meta)}${s.locked?' · <em>bloqueada</em>':''}</small></span><span class="gc-row-total mono">${fmt(gcComandaTotals(s).total)}</span></button>`;
  }).join('') : `<p class="gc-empty">${gcModoHome==='mesa'?'Nenhuma mesa aberta.':'Nenhuma comanda em andamento.'}</p>`;
}
function gcRenderHomeSearch(q){
  const el = document.getElementById('gcHomeResults'); if(!el) return;
  const query = String(q||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(!query){ el.innerHTML=''; return; }
  const matches = state.members.filter(m=>!m.archived && m.active!==false && (((m.name||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(query))||((m.code||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(query)))).slice(0,8);
  el.innerHTML = matches.length ? matches.map(m=>{
    const existing = state.sales.find(s=>s.status==='open'&&s.memberId===m.id);
    return `<div class="gc-card ${m.debt>0?'gc-debt':''}"><div><div class="gc-name">${h(m.name)}</div><div class="gc-sub">${m.code?'Cota '+h(m.code):''}${m.debt>0?' · Deve '+fmt(m.debt):m.debt<0?' · Crédito '+fmt(-m.debt):''}</div></div><button onclick="gcSelectMember(${jsArg(m.id)})">${existing?'Abrir':'+ Comanda'}</button></div>`;
  }).join('') : `<p class="gc-empty">Nenhum associado encontrado.</p><button class="btn btn-primary btn-block" onclick="gcOpenAvulso()">Atender "${h(String(q).trim())}" como avulso (paga na hora)</button>`;
}
// Cliente avulso no modo clube (pedido do dono, 17/10): não abre comanda. O garçom lança e
// cobra na hora (gcRenderCharge); a venda fecha como balcão e a ficha sai na cozinha.
function gcOpenAvulso(){
  const name = (document.getElementById('gcSearch')?.value||'').trim();
  if(!name){ toast('Digite o nome do cliente ou a mesa na busca acima.'); document.getElementById('gcSearch')?.focus(); return; }
  gcFlow = { saleId:null, step:'categories', category:null, avulso:name }; gcCart=[]; levarJunto.gc=false; gcRequester=null; gcChargeDraft=null;
  gcRenderCategories();
}
// 05/12 (dono): no app do garçom, pagar o fiado e "Sim, adicionar produtos" lança os produtos aqui mesmo,
// como o avulso (venda de balcão, paga na hora), mas ligada ao sócio; no Cobrar o fiado vai junto, numa
// passada só na maquininha (splitDebtFromPayments + recordDebtPaidWithSale, como no fechamento da comanda).
function gcComFiado(member){
  afterFiadoPaid = null; blockedContinue = null;
  closeModal();
  gcFlow = { saleId:null, step:'categories', category:null, avulso:member.name, fiadoMemberId:member.id }; gcCart=[]; levarJunto.gc=false; gcRequester=null; gcChargeDraft=null;
  gcRenderCategories();
  toast('Escolha os produtos e toque em Cobrar: o fiado de '+fmt(memberDebtDue(member))+' vai junto.');
}
function gcFiadoMembro(){ return gcFlow && gcFlow.fiadoMemberId ? (state.members||[]).find(m=>m.id===gcFlow.fiadoMemberId) : null; }
function gcFiadoJunto(){ return memberDebtDue(gcFiadoMembro()); }
// Comanda do fluxo atual; no avulso é uma venda ainda não gravada.
function gcSale(){
  if(gcFlow.avulso) return { id:null, memberId:null, customerName:gcFlow.avulso, notes:gcFlow.obs||'', items:[] };
  return state.sales.find(x=>x.id===gcFlow.saleId);
}
function gcCartTotal(){ return arredondaCentavos(gcCart.reduce((a,i)=>a+i.price*i.qty,0)); }
// UX-11: no celular do garçom, sem escolha salva, o tema segue o do aparelho (e muda junto
// se o celular mudar); o botão do menu ☰ grava a escolha, como a caixinha do computador.
function setAppTheme(tema, persist){
  document.documentElement.setAttribute('data-theme', tema);
  const t = document.getElementById('darkToggle'); if(t) t.checked = tema==='dark';
  if(persist){ try{ localStorage.setItem('cantina2:theme', tema); }catch(e){} }
}
function gcApplyDeviceTheme(){
  let saved = null; try{ saved = localStorage.getItem('cantina2:theme'); }catch(e){}
  if(saved || !window.matchMedia) return;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  setAppTheme(mq.matches?'dark':'light', false);
  if(!gcApplyDeviceTheme.bound && mq.addEventListener){
    gcApplyDeviceTheme.bound = true;
    mq.addEventListener('change', e=>{ let s2=null; try{ s2=localStorage.getItem('cantina2:theme'); }catch(_){} if(!s2) setAppTheme(e.matches?'dark':'light', false); });
  }
}
function gcToggleTheme(){
  setAppTheme(document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark', true);
  gcToggleMenu();
  if(!gcFlow||gcFlow.step==='home') gcRenderHome();
}
function gcToggleMenu(){ const p=document.getElementById('gcMenuPanel'); if(!p) return; const aberto=p.classList.toggle('open'); const b=document.querySelector('.gc-menu-btn'); if(b) b.setAttribute('aria-expanded',aberto?'true':'false'); }
async function gcLogout(){ logAction('Logout realizado'); currentUser=null; try{ if(supabaseClient) await supabaseClient.auth.signOut(); }catch(e){} sessionIsOwner=false; document.getElementById('garcomApp').classList.remove('show'); renderLogin(); }

function gcOpenFlow(saleId){
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(s.locked){ toast('Comanda bloqueada no caixa: não aceita pedido.'); return; }
  gcFlow = { saleId, step:'categories', category:null }; gcCart=[]; levarJunto.gc=false; gcRequester=null;
  gcRenderCategories();
}
/* ===== Comanda aberta no app do garçom (pedido do dono, 18/10) =====
   Tocar na comanda mostra o que já foi lançado; dali o garçom faz novo pedido ou fecha a
   conta e cobra (gcGoCloseComanda), como o caixa faz no computador. Antes o toque ia direto
   para o novo pedido e não havia como ver nem fechar a comanda pelo celular. */
function gcOpenComanda(saleId){
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  gcFlow = { saleId, step:'comanda', category:null }; gcCart=[]; levarJunto.gc=false; gcRequester=null; gcChargeDraft=null;
  gcRenderComanda();
  // A cópia local pode estar alguns segundos velha: busca a mais nova e redesenha.
  fetchFreshSales().then(fresh=>{ if(fresh) state.sales = fresh; if(gcFlow.step==='comanda' && gcFlow.saleId===saleId) gcRenderComanda(); });
}
// Mesma conta do pagamento do computador (openPaymentModal): crédito do sócio abatido sozinho
// (decisão do dono, 18/10), serviço sobre o que sobra depois do crédito, parcial sai do total.
function gcComandaTotals(s){
  const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
  const subtotal = arredondaCentavos(saleTotal(s.items));
  const partialPaid = comandaPartialPaid(s);
  // Pendência anterior (fiado de sócio liberado pelo administrador) vem sempre junto no garçom.
  const t = comandaTotals({ subtotal, partialPaid, member, applyService: serviceRatePct()>0, includeDebt: true, applyStaffDiscount: true });
  // Desconto do colaborador (D2, 08/11): o mesmo do caixa, vindo de comandaTotals.
  return { member, subtotal, partialPaid, staffDiscount: t.staffDiscount, staffDiscountPct: t.staffDiscountPct, available: t.available, creditApplied: t.creditApplied, service: t.service, debt: t.debt, total: t.total };
}
function gcSummaryHtml(t){
  return `<div class="gc-summary">
    <div><span>Consumo</span><span class="mono">${fmt(t.subtotal)}</span></div>
    ${t.staffDiscount>TOLERANCIA_CENTAVO?`<div><span>${h(staffDiscountLabel(t.staffDiscountPct))}</span><span class="mono">− ${fmt(t.staffDiscount)}</span></div>`:''}
    ${t.creditApplied>TOLERANCIA_CENTAVO?`<div><span>Crédito do sócio${t.available-t.creditApplied>TOLERANCIA_CENTAVO?' (sobra '+fmt(t.available-t.creditApplied)+')':''}</span><span class="mono">− ${fmt(t.creditApplied)}</span></div>`:''}
    ${serviceRatePct()>0?`<div><span>(+) Serviço (${serviceRatePct()}%)</span><span class="mono">${fmt(t.service)}</span></div>`:''}
    ${t.partialPaid>TOLERANCIA_CENTAVO?`<div><span>Já pago (parcial)</span><span class="mono">− ${fmt(t.partialPaid)}</span></div>`:''}
    ${t.debt>TOLERANCIA_CENTAVO?`<div><span>(+) Pendência anterior (fiado)</span><span class="mono">${fmt(t.debt)}</span></div>`:''}
    <div class="gc-summary-total"><span>Total</span><span class="mono">${fmt(t.total)}</span></div>
  </div>`;
}
/* 11/12 (dono, maquete C escolhida): "Já lançado" agrupado por garçom (quem lançou o item; sem autor, o operador da venda).
   Cada garçom é uma linha com total, quantidade e a hora do último item; tocar abre/fecha os itens dele. Abre sozinho o grupo
   de quem está logado (ou o único grupo). Repetir continua em cada item de qualquer grupo e o pedido novo entra no grupo de
   quem repetiu (addedBy = usuário logado). O que está aberto fica guardado enquanto a mesma comanda estiver na tela. */
let gcGrupos = { saleId:null, abertos:new Set(), mexeu:false };
function gcGarcomDoItem(i, s){ return String(i.addedBy||s.operatorName||'').trim() || 'Sem garçom'; }
function gcGruposHtml(s, items, itemHtml){
  if(gcGrupos.saleId!==s.id) gcGrupos = { saleId:s.id, abertos:new Set(), mexeu:false };
  const mapa = new Map();
  items.forEach(i=>{ const n = gcGarcomDoItem(i, s); if(!mapa.has(n)) mapa.set(n, []); mapa.get(n).push(i); });
  const nomes = [...mapa.keys()];
  if(!gcGrupos.mexeu){ const eu = currentUser && currentUser.name; if(nomes.length===1) gcGrupos.abertos.add(nomes[0]); else if(eu && mapa.has(eu)) gcGrupos.abertos.add(eu); }
  const hora = iso=>iso ? new Date(iso).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : '';
  return nomes.map((nome, k)=>{
    const its = mapa.get(nome), vivos = its.filter(i=>!i.canceled);
    const qtd = vivos.reduce((a,i)=>a+(Number(i.qty)||0),0), tot = vivos.reduce((a,i)=>a+(Number(i.price)||0)*(Number(i.qty)||0),0);
    const ult = hora(its[its.length-1].addedAt), aberto = gcGrupos.abertos.has(nome), cor = 'gc-av-'+(k%5);
    return `<div class="gc-grupo${aberto?' aberto':''}"><button type="button" class="gc-grupo-cab" aria-expanded="${aberto}" onclick="gcToggleGrupo(this, ${jsArg(nome)})">
      <span class="gc-grupo-av ${cor}" aria-hidden="true">${h(nome.charAt(0).toUpperCase())}</span>
      <span class="gc-grupo-tx"><b>${h(nome)}</b><small>${qtd} ${qtd===1?'item':'itens'}${ult?' · último às '+ult:''}</small></span>
      <span class="mono gc-grupo-tot">${fmt(tot)}</span><span class="gc-grupo-seta" aria-hidden="true">${ICN.chevronDown}</span></button>
      <div class="gc-grupo-itens">${its.map(itemHtml).join('')}</div></div>`;
  }).join('');
}
function gcToggleGrupo(btn, nome){
  const g = btn.closest('.gc-grupo'); if(!g) return;
  const abrir = !g.classList.contains('aberto');
  g.classList.toggle('aberto', abrir); btn.setAttribute('aria-expanded', String(abrir));
  gcGrupos.mexeu = true; if(abrir) gcGrupos.abertos.add(nome); else gcGrupos.abertos.delete(nome);
}
function gcRenderComanda(){
  const s = state.sales.find(x=>x.id===gcFlow.saleId);
  if(!s || s.status!=='open' || s.canceled){ toast('Esta comanda já foi fechada ou cancelada.'); gcRenderHome(); return; }
  const info = comandaPersonData(s);
  const items = (s.items||[]).slice().sort((a,b)=>String(a.addedAt||'').localeCompare(String(b.addedAt||'')));
  const count = items.filter(i=>!i.canceled).reduce((a,i)=>a+(Number(i.qty)||0),0);
  const hora = iso=>iso ? new Date(iso).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : '';
  const screen = document.getElementById('gcScreen');
  screen.innerHTML = gcBarHtml('Comanda'+(s.orderNumber?' #'+s.orderNumber:''), info.label) + `
    <div class="gc-body">
      ${s.locked?'<div class="sale-pending-warning" role="alert">Comanda bloqueada no caixa: não aceita pedido nem fechamento pelo app.</div>':''}
      <button class="btn btn-primary btn-block" onclick="gcOpenFlow(${jsArg(s.id)})" ${s.locked?'disabled':''}><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo pedido</button>
      ${items.some(i=>!i.canceled) && !usuarioSemImpressao() ? `<button class="btn btn-block gc-imprimir-conta" onclick="imprimirComandaCompleta(${jsArg(s.id)})"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir conta</button>` : '' /* 06/12 (pedido do dono): cliente pede a conta impressa na mesa */}
      <div class="gc-section-label">Já lançado (${count} ${count===1?'item':'itens'}) · toque no garçom para ver os itens</div>
      ${items.length ? gcGruposHtml(s, items, i=>`<div class="gc-review-item gc-launched${i.canceled?' canceled':''}"><span><b>${Number(i.qty)||0}x</b> ${h(itemNomeTela(i))}<small>${h(i.requesterName||'')}${i.requesterName&&i.addedAt?' · ':''}${hora(i.addedAt)}${i.canceled?' · cancelado':''}</small></span><span class="gc-launched-dir"><span class="mono">${fmt((Number(i.price)||0)*(Number(i.qty)||0))}</span>${!i.canceled && !i.weight && !s.locked && i.lineId ? `<button type="button" class="gc-repetir" onclick="gcRepetirItem(${jsArg(i.lineId)})" aria-label="Repetir ${h(itemNomeTela(i))}"><span class="b-ic" aria-hidden="true">${ICN.history}</span> Repetir</button>` : ''}</span></div>`) : '<p class="gc-empty">Nada lançado ainda.</p>'}
      ${gcSummaryHtml(gcComandaTotals(s))}
    </div>
    <div class="gc-footer"><button class="gc-btn-back" onclick="gcRenderHome()"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Voltar</button><button class="gc-btn-review" onclick="gcGoCloseComanda()" ${s.locked?'disabled':''}>Fechar conta <span class="b-ic b-ic-fim" aria-hidden="true">${ICN.chevRight}</span></button></div>`;
}
/* Repetir (05/12, pedido do dono): igual ao "Repetir" da comanda no caixa. Monta o pedido com o mesmo item
   (mesmo tamanho e opções, para a mesma pessoa) e vai para a tela de confirmação do garçom, onde dá para mudar
   a quantidade, o local e a observação antes de enviar. Peça por peso não repete (cada peça tem o seu peso). */
function gcRepetirItem(lineId){
  const s = gcSale(); if(!s || s.status!=='open' || s.canceled){ toast('Esta comanda já foi fechada ou cancelada.'); gcRenderHome(); return; }
  if(s.locked){ toast('Comanda bloqueada no caixa: não aceita pedido.'); return; }
  const item = (s.items||[]).find(i=>i.lineId===lineId); if(!item || item.canceled) return;
  if(item.weight){ toast('Carne por peso: lance a peça nova pelo peso.'); return; }
  const product = state.products.find(p=>p.id===item.productId);
  if(!product || product.active===false){ toast('Este produto não está mais disponível no catálogo.'); return; }
  const rb = rebuildRepeatChoice(item, product);
  if(!rb){ toast('Este item mudou no cadastro (tamanho ou opção) e não pode ser repetido.'); return; }
  gcFlow = { saleId:s.id, step:'review', category:null }; gcCart=[]; levarJunto.gc=false; gcRequester=null;
  cartAddLine(gcCart, product, rb.choice, 1, productAsksCopos(product) ? (item.copos!=null?item.copos:0) : undefined);
  if(!canFulfillItems(gcCart)){ gcCart=[]; toast('Sem estoque para repetir este item.'); gcRenderComanda(); return; }
  const chave = item.requesterType==='dependente' && item.requesterId ? 'dependent:'+item.requesterId
    : item.requesterType==='avulso' || !s.memberId ? 'guest' : 'holder:'+s.memberId;
  gcSetRequester(chave);
  if(!gcRequester){ gcRenderCategories(); return; } // quem pediu está bloqueado: escolhe outra pessoa
  gcRenderReview();
}
async function gcGoCloseComanda(){
  const saleId = gcFlow.saleId;
  const fresh = await fetchFreshSales(); if(fresh) state.sales = fresh;
  const s = state.sales.find(x=>x.id===saleId);
  if(!s || s.status!=='open' || s.canceled){ toast('Esta comanda já foi fechada ou cancelada em outro aparelho.'); gcRenderHome(); return; }
  if(s.locked){ toast('Comanda bloqueada no caixa. Peça para desbloquearem antes de fechar.'); gcRenderComanda(); return; }
  if(s.memberId){ try{ await MembersStore.refreshOne(s.memberId); }catch(e){} } // saldo (crédito ou pendência) mais novo
  // 08/11 (pedido do dono): o banco recusa o garçom lançar pagamento de pendência (fiado) no caixa; sócio
  // com pendência anterior fecha no caixa. Crédito do sócio segue valendo (não é pendência).
  // D3 (08/11): comanda de colaborador ia sempre para a conta dele, só no caixa. 05/12 (dono): o funcionário paga
  // como qualquer cliente, então o garçom cobra na hora; "Conta do colaborador" (salário) continua só no caixa.
  if(gcComandaTotals(s).debt>TOLERANCIA_CENTAVO){ toast('Sócio com pendência: feche no caixa.'); gcRenderComanda(); return; }
  gcFlow = { saleId, step:'charge', category:null, closeComanda:true, payMethod:null };
  gcRenderCharge();
}
function gcComandaDeColaborador(s){ return !!(s && s.memberId && memberIsColaborador(state.members.find(m=>m.id===s.memberId))); }
function gcChargeTotal(){
  if(gcFlow.fiadoSo) return gcFiadoJunto(); // 16/12: só o fiado, para desbloquear
  if(!gcFlow.closeComanda) return arredondaCentavos(gcCartTotal()+gcFiadoJunto());
  const s = state.sales.find(x=>x.id===gcFlow.saleId);
  return s ? gcComandaTotals(s).total : 0;
}
function gcBarHtml(title, sub){
  return `<div class="gc-bar"><div class="gc-title">${h(title)}${sub?`<small>${h(sub)}</small>`:''}</div><button class="gc-menu-btn" onclick="gcToggleMenu()" aria-label="Menu" aria-haspopup="true" aria-expanded="false" aria-controls="gcMenuPanel">${ICN.menu}</button><div class="gc-menu-panel" id="gcMenuPanel"><button onclick="gcToggleTheme()">${document.documentElement.getAttribute('data-theme')==='dark'?'Modo claro':'Modo escuro'}</button><button onclick="gcLogout()">Sair</button></div></div>`;
}
function gcFooterHtml(backFn){
  const count = gcCart.reduce((a,i)=>a+i.qty,0);
  return `<div class="gc-footer"><button class="gc-btn-back" onclick="${backFn}"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Voltar</button><button class="gc-btn-review" ${count?'':'disabled'} onclick="gcRenderReview()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Revisar${count?' ('+count+')':''}</button></div>`;
}
function gcRenderCategories(){
  const s = gcSale(); if(!s){ gcRenderHome(); return; }
  const info = comandaPersonData(s);
  const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
  const requesterOptions = member
    ? `<option value="">— Selecione —</option><option value="holder:${member.id}" ${memberBlockedByDebt(member)?'disabled':''}>Titular — ${h(member.name)}${memberBlockedByDebt(member)?' (bloqueado — deve '+fmt(member.debt)+')':''}</option>${(member.dependents||[]).map(d=>`<option value="dependent:${d.id}" ${d.canOrder===false||memberBlockedByDebt(member)?'disabled':''}>Dependente — ${h(d.name)}${d.canOrder===false?' (bloqueado)':memberBlockedByDebt(member)?' (bloqueado — cota com pendência)':''}</option>`).join('')}`
    : `<option value="guest">${h(s.customerName||'Cliente avulso')}</option>`;
  const cats = [...new Set(state.products.filter(gcProdutoNoGarcom).map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const screen = document.getElementById('gcScreen');
  screen.innerHTML = gcBarHtml('Novo Pedido', info.person+(info.quota?' — Cota '+info.quota:'')) + `
    <div class="gc-body">
      ${member?`<div class="field" style="margin-bottom:14px"><label class="np-label">Quem está pedindo *</label><select id="gcRequesterSel" onchange="gcSetRequester(this.value)">${requesterOptions}</select>${memberBlockedByDebt(member)&&gcPodeReceberFiado()?`<button type="button" class="btn btn-primary btn-block cmd-mt6" onclick="gcPagarParaDesbloquear()">Pagar ${fmt(memberDebtDue(member))} para desbloquear</button>`:''}</div>`:`<select id="gcRequesterSel" style="display:none">${requesterOptions}</select>`}
      <input id="gcProdSearch" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Buscar em todas categorias por nome" oninput="gcSearchAllProducts(this.value)">
      <div id="gcSearchProductResults"></div>
      <div id="gcSugestoes">${gcSugestoesHtml()}</div>
      <div class="gc-cat-grid" id="gcCatGrid" style="margin-top:14px">
        ${cats.map(c=>`<button class="gc-cat-tile" onclick="gcSelectCategory(${h(JSON.stringify(c))})">${h(c)}</button>`).join('')}
        <button class="gc-cat-all" onclick="gcSelectCategory('')">Todos os produtos</button>
      </div>
    </div>` + gcFooterHtml('gcBackFromCategories()');
  if(!member){ gcSetRequester('guest'); document.getElementById('gcRequesterSel').value='guest'; }
  else if(gcRequester) document.getElementById('gcRequesterSel').value = gcRequester.key||'';
}
async function gcBackFromCategories(){
  if(gcCart.length && !await askConfirm({title:'Sair sem enviar o pedido?',message:'Você tem itens ainda não confirmados neste pedido.',confirmLabel:'Sair sem enviar',cancelLabel:'Continuar pedido'})) return;
  if(gcFlow.saleId) gcOpenComanda(gcFlow.saleId); else gcRenderHome();
}
/* 16/12 (pedido do dono): garçom marcado em Colaboradores com "Pode receber fiado para desbloquear" cobra a
   pendência do titular bloqueado na maquininha (o mesmo Cobrar do app, TEF normal). A dívida é baixada pela RPC
   garcom_paga_fiado (confere a marcação no servidor e lança o recebimento no caixa) e a cota volta a pedir. */
function gcPodeReceberFiado(){ return !!currentUser && currentUser.role==='garcom' && currentUser.recebeFiado===true && isCloudMode(); }
async function gcPagarParaDesbloquear(){
  const s = gcSale(), member = s && s.memberId ? state.members.find(m=>m.id===s.memberId) : null; if(!member) return;
  try{ await MembersStore.refreshOne(member.id); }catch(e){}
  if(!memberBlockedByDebt(member)){ toast('O sócio já está desbloqueado.'); gcRenderCategories(); return; }
  gcFlow = Object.assign({}, gcFlow, { step:'charge', fiadoSo:true, fiadoMemberId:member.id, voltarCategorias:true, payMethod:null, shownTotal:0, maqPago:null, maqChave:null, cobOrigem:null });
  gcRenderCharge();
}
// Volta da cobrança do fiado: a comanda segue como estava, sem o modo de cobrança.
function gcSairFiadoSo(){ delete gcFlow.fiadoSo; delete gcFlow.fiadoMemberId; delete gcFlow.voltarCategorias; gcFlow.step = 'categories'; gcFlow.payMethod = null; }
async function gcConfirmFiadoSo(){
  const method = gcFlow.payMethod;
  if(!gcPayMethods().includes(method)){ toast('Escolha a forma de pagamento.'); return; }
  const fm = gcFiadoMembro(); if(!fm){ toast('Cliente não encontrado. Receba no caixa.'); return; }
  try{ await MembersStore.refreshOne(fm.id); }catch(e){}
  const total = gcFiadoJunto();
  if(!(total>TOLERANCIA_CENTAVO)){ toast('O sócio não tem mais fiado em aberto.'); gcSairFiadoSo(); gcRenderCategories(); return; }
  if(Math.abs(total-(gcFlow.shownTotal||0))>TOLERANCIA_CENTAVO){ gcRenderCharge(); toast('O fiado do cliente mudou. Confira o total antes de cobrar.'); return; }
  let pay = gcBuildPayment(method, total); if(!pay) return;
  await refreshCashState();
  if(!state.cashSession || state.cashSession.status!=='open'){ toast(gcMsgCaixaFechado()); return; }
  gcFlow.cobOrigem = gcFlow.cobOrigem || ('garcom-fiado-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8));
  pay = await gcCobrarNaMaquininha(pay, gcFlow.cobOrigem); if(!pay) return;
  // Ids fixos nesta cobrança: se a resposta se perder, tocar de novo não grava duas vezes.
  gcFlow.fiadoIds = gcFlow.fiadoIds || { entry:uid(), mov:uid() };
  const r = pay.maquininhaId && typeof retratoMaquininha==='function' ? retratoMaquininha(pay.method, pay.maquininhaId, pay.parcelas||1, pay.bandeira) : null;
  const taxa = r ? { taxaPct:r.taxaPct, prazoDias:r.prazoDias } : taxaDaForma(pay.method);
  const debtAntes = Number(fm.debt)||0;
  const { error } = await supabaseClient.rpc('garcom_paga_fiado', { p_member_id:fm.id, p_entry_id:gcFlow.fiadoIds.entry, p_mov_id:gcFlow.fiadoIds.mov,
    p_valor:arredondaCentavos(pay.amount), p_metodo:pay.method, p_taxa_pct:taxa && taxa.taxaPct!=null ? Number(taxa.taxaPct) : null,
    p_prazo_dias:taxa && taxa.taxaPct!=null ? Number(taxa.prazoDias)||0 : null, p_cash_session_id:state.cashSession.id, p_por:currentUser.name });
  if(error){
    console.error('[garçom] receber fiado', error);
    const msg = String(error.message||'');
    toast(/permissao/.test(msg) ? 'Você não está autorizado a receber fiado. Peça ao administrador.'
      : /pendencia/.test(msg) ? 'O fiado mudou. Confira o valor e cobre de novo.'
      : 'O pagamento '+(pay.maquininhaId?'foi aprovado na maquininha, mas ':'')+'não foi registrado. Confira a internet e toque em Confirmar pagamento de novo.');
    return;
  }
  gcLigarCobranca([pay], 'fiado-'+gcFlow.fiadoIds.entry);
  logAction('Garçom recebeu o fiado de '+fm.name+' para desbloquear — '+methodLabel(pay.method)+' '+fmt(total)+(pay.change?' (troco '+fmt(pay.change)+')':''));
  try{ await MembersStore.refreshOne(fm.id); }catch(e){}
  if(typeof fiadoWaAposPagamento==='function') fiadoWaAposPagamento(fm.id, debtAntes);
  delete gcFlow.fiadoIds;
  gcSairFiadoSo();
  toast(fm.name+' desbloqueado.'+(pay.change?' Troco: '+fmt(pay.change):''));
  gcRenderCategories(); gcSetRequester('holder:'+fm.id);
  const sel = document.getElementById('gcRequesterSel'); if(sel && gcRequester) sel.value = gcRequester.key;
}
function gcSetRequester(value){
  const s = gcSale(); if(!s) return;
  const member = s.memberId?state.members.find(m=>m.id===s.memberId):null;
  if(!value){ gcRequester=null; return; }
  if(value==='guest'){ gcRequester={key:'guest',id:null,name:s.customerName||'Cliente avulso',type:'avulso',canOrder:true}; return; }
  if(value.startsWith('holder:')){ if(memberBlockedByDebt(member)){ toast('Titular com pendência de '+fmt(member.debt)+' — bloqueado até quitar.'); gcRequester=null; return; } gcRequester={key:value,id:member.id,name:member.name,type:'titular',canOrder:true}; return; }
  const depId=value.split(':')[1], dep=member&&(member.dependents||[]).find(d=>d.id===depId);
  if(dep && dep.canOrder===false){ toast('Este dependente está bloqueado para consumir nesta cota.'); gcRequester=null; return; }
  gcRequester={key:value,id:dep&&dep.id,name:dep&&dep.name||'Dependente',type:'dependente',canOrder:true};
}
function gcSearchAllProducts(q){
  const catGrid = document.getElementById('gcCatGrid');
  const results = document.getElementById('gcSearchProductResults');
  const sug = document.getElementById('gcSugestoes');
  if(!q){ if(catGrid)catGrid.style.display='grid'; if(results)results.innerHTML=''; if(sug){ sug.style.display=''; sug.innerHTML=gcSugestoesHtml(); } return; }
  if(catGrid) catGrid.style.display='none';
  if(sug) sug.style.display='none';
  const list = gcOrdenarPorCliente(state.products.filter(p=>gcProdutoNoGarcom(p) && gcNorm(p.name).includes(gcNorm(q))));
  results.innerHTML = `<div class="gc-prod-grid" style="margin-top:10px">${list.length?list.map(p=>gcProdTileHtml(p,'gcAddFromSearch',false)).join(''):'<p class="gc-empty">Nada encontrado.</p>'}</div>`;
}
/* 03/12 (dono): "auto completar na busca de acordo com os pedidos do cliente". Conta o que a cota (ou esta comanda,
   no avulso) já pediu nas comandas carregadas no aparelho: a busca mostra esses produtos primeiro e a tela de
   categorias abre com "Costuma pedir" (até 6, toque soma no pedido). */
// 08/12 (dono: "os pacotes não podem aparecer para o garçom, e estão aparecendo"): o app do garçom não conferia
// o canal "Comanda Mobile" do produto. Agora some o produto desmarcado nesse canal (e o com grade sem tamanho nele).
function gcProdutoNoGarcom(p){
  if(!p || p.active===false || isWeighedProduct(p)) return false; // venda por peso, 05/11: peso só no balcão
  if(p.channels && p.channels.mobile===false) return false;
  if(p.gradeId && typeof itemChoiceSizes==='function' && !itemChoiceSizes(p,'mobile').length) return false;
  return true;
}
function gcNorm(t){ return String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''); }
function gcPedidosDoCliente(){
  const s = gcSale(), cnt = new Map(); if(!s) return cnt;
  (state.sales||[]).forEach(x=>{
    if(!(x.id===s.id || (s.memberId && x.memberId===s.memberId)) || x.status==='cancelled') return;
    (x.items||[]).forEach(i=>{ if(i.productId && !i.cancelled && !i.canceled) cnt.set(i.productId, (cnt.get(i.productId)||0) + (Number(i.qty)||1)); });
  });
  return cnt;
}
function gcOrdenarPorCliente(list){ const c = gcPedidosDoCliente(); return list.slice().sort((a,b)=>(c.get(b.id)||0)-(c.get(a.id)||0)); }
function gcProdTileHtml(p, acao, checaEstoque){
  const av = checaEstoque ? productAvailable(p) : Infinity, out = av!==Infinity && av<=0;
  const inCart = cartProductQty(gcCart,p.id);
  return `<button class="gc-prod-tile${inCart?' in-cart':''}" ${out?'disabled style="opacity:.5"':''} onclick="${acao}(${jsArg(p.id)})"><span>${h(p.name)}</span>${inCart?`<span class="gc-qty-badge">x${inCart}</span>`:''}<span class="gc-price-badge">${productSalePriceLabel(p,'mobile')}</span></button>`;
}
function gcSugestoesHtml(){
  const c = gcPedidosDoCliente(); if(!c.size) return '';
  const list = state.products.filter(p=>gcProdutoNoGarcom(p) && c.get(p.id) && !(productAvailable(p)!==Infinity && productAvailable(p)<=0))
    .sort((a,b)=>c.get(b.id)-c.get(a.id)).slice(0,6);
  if(!list.length) return '';
  return `<div class="gc-section-label">Costuma pedir</div><div class="gc-prod-grid">${list.map(p=>gcProdTileHtml(p,'gcAddFromSearch',false)).join('')}</div>`;
}
// Auditoria 03/11 (M3): produto achado pela busca da tela de categorias soma no carrinho e a tela
// continua na busca. Antes o clique chamava gcAddToCart, que trocava para a lista de produtos, e a
// releitura da busca achava o campo nulo (erro visto em produção em 01/11, no Garçom App).
function gcAddFromSearch(productId){
  if(!gcProdutoNoGarcom(state.products.find(x=>x.id===productId))){ toast('Este produto não está disponível na Comanda Mobile.'); return; }
  if(!gcRequester){ toast('Selecione quem está pedindo antes.'); return; }
  cartAddProduct(gcCart, productId, ()=>{ const el = document.getElementById('gcProdSearch'); gcSearchAllProducts(el ? el.value : ''); gcAtualizarRevisar(); });
}
// 01/12 (dono): na busca o item entrava no carrinho, mas o "Revisar" do rodapé continuava travado (o rodapé só era
// desenhado ao abrir a tela). Atualiza o botão sem redesenhar a tela (a busca e o teclado continuam onde estão).
function gcAtualizarRevisar(){
  const b = document.querySelector('#gcScreen .gc-btn-review'); if(!b) return;
  const count = gcCart.reduce((a,i)=>a+i.qty,0);
  b.disabled = !count;
  b.innerHTML = `<span class="b-ic" aria-hidden="true">${ICN.check}</span> Revisar${count?' ('+count+')':''}`;
}
function gcSelectCategory(cat){
  if(!gcRequester){ toast('Selecione quem está pedindo antes.'); return; }
  gcFlow.category = cat; gcFlow.step='products';
  gcRenderProducts();
}
function gcRenderProducts(q){
  const s = gcSale(); if(!s){ gcRenderHome(); return; }
  const info = comandaPersonData(s);
  const cat = gcFlow.category;
  const screen = document.getElementById('gcScreen');
  screen.innerHTML = gcBarHtml('Novo Pedido', info.person+(info.quota?' — Cota '+info.quota:'')) + `
    <div class="gc-body">
      <input id="gcProdSearch2" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Buscar em todas categorias por nome" value="${h(q||'')}" oninput="gcFiltrarProdutos(this.value)">
      ${cat?`<div class="gc-section-label">${h(cat)}</div>`:'<div class="gc-section-label">Todos os produtos</div>'}
      <div class="gc-prod-grid" id="gcProdGrid"></div>
    </div>` + gcFooterHtml("gcFlow.step='categories';gcRenderCategories()");
  gcFiltrarProdutos(q);
}
// 03/12 (dono, iPhone): digitar na busca da lista redesenhava a tela inteira (o campo era recriado e o teclado
// fechava a cada letra). Agora só a grade muda; o campo e o teclado ficam.
function gcFiltrarProdutos(q){
  const grid = document.getElementById('gcProdGrid'); if(!grid) return;
  let list = state.products.filter(gcProdutoNoGarcom); // venda por peso, 05/11: peso só no balcão
  if(gcFlow.category) list = list.filter(p=>p.category===gcFlow.category);
  const query = gcNorm(q);
  if(query) list = list.filter(p=>gcNorm(p.name).includes(query));
  list = gcOrdenarPorCliente(list);
  grid.innerHTML = list.length ? list.map(p=>gcProdTileHtml(p,'gcAddToCart',true)).join('') : '<p class="gc-empty">Nenhum produto encontrado.</p>';
}
function gcAddToCart(productId){
  if(!gcProdutoNoGarcom(state.products.find(x=>x.id===productId))){ toast('Este produto não está disponível na Comanda Mobile.'); return; }
  if(!gcRequester){ toast('Selecione quem está pedindo antes.'); gcRenderCategories(); return; }
  cartAddProduct(gcCart, productId, ()=>{
    const searchEl = document.getElementById('gcProdSearch2');
    gcFiltrarProdutos(searchEl?searchEl.value:''); gcAtualizarRevisar();
  });
}
function gcRenderReview(){
  if(!gcRequester){ toast('Selecione quem está pedindo.'); gcRenderCategories(); return; }
  if(!gcCart.length){ toast('Adicione ao menos um produto.'); return; }
  const s = gcSale(); if(!s) return;
  const info = comandaPersonData(s);
  const screen = document.getElementById('gcScreen');
  screen.innerHTML = gcBarHtml('Confirmar Pedido', info.person) + `
    <div class="gc-body">
      <div class="np-section">
        <label class="np-label">Cliente</label>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div><b>${h(gcRequester.name)}</b></div>
        </div>
      </div>
      <div class="np-section">
        <label class="np-label" for="gcObs">Observação do pedido</label>
        <input id="gcObs" maxlength="200" placeholder="Ex: Sem cebola, ponto da carne..." value="${h(gcFlow.obs||'')}" oninput="gcFlow.obs=this.value">
      </div>
      ${gcFichasHtml()}
      <div class="np-section">
        <div><label class="np-label" for="gcLocalBusca">Local de entrega${localEntregaObrigatorio()?' *':''}</label>${localBuscaHtml('gcLocal', gcFlow.avulso ? gcFlow.local : mesaDaComanda(gcFlow.saleId))}</div>
      </div>
      <label class="np-label" style="margin:16px 0 8px;display:block">Itens para revisão</label>
      <div id="gcReviewList"></div>
      <button type="button" class="gc-discard-link" onclick="gcDiscardOrder()">Descartar pedido</button>
      <div style="display:flex;justify-content:space-between;font-size:18px;font-weight:700;margin-top:10px"><span>Total</span><span class="mono" id="gcReviewTotal">R$ 0,00</span></div>
    </div>
    <div class="gc-footer"><button class="gc-btn-back" onclick="gcRenderProducts()"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Voltar</button>${gcFlow.avulso
      ? `<button class="gc-btn-review" onclick="gcGoCharge()">Cobrar <span class="mono" id="gcChargeBtnTotal"></span> <span class="b-ic b-ic-fim" aria-hidden="true">${ICN.chevRight}</span></button>`
      : `<button class="gc-btn-review" onclick="gcConfirmOrder()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Enviar pedido</button>`}</div>`;
  gcRenderReviewList();
}
/* ===== Cobrança do avulso no app do garçom (pedido do dono, 17/10) =====
   O garçom recebe na hora (dinheiro, Pix, crédito ou débito; cartão na maquininha, sem
   integração ainda) e a venda fecha pelo mesmo finalizeSale do balcão: ficha na cozinha,
   close_sale idempotente e pagamento no caixa aberto. */
// 09/11 (pedido do dono): o garçom cobra pelas formas da lista, exceto Fiado (fica com o caixa).
// Caixa por operador (13/11): celular do garçom (aparelho sem marcação) não cobra em dinheiro.
function gcPayMethods(){ return formasSemDinheiroSePreciso(formasNaVenda()).filter(f=>f.tipo!=='fiado').map(f=>f.method); }
function gcEhDinheiro(method){ const f = formaPorMetodo(method); return !!f && f.tipo==='dinheiro'; }
function gcEhCartao(method){ const f = formaPorMetodo(method); return !!f && (f.tipo==='credito'||f.tipo==='debito'); }
function gcGoCharge(){
  if(!gcCart.length){ toast('Adicione ao menos um produto.'); return; }
  // Local obrigatório (15/11): o avulso também não segue para a cobrança sem local.
  const local = localEntregaLido('gcLocal'); if(local===null) return;
  gcFlow.obs = (document.getElementById('gcObs')?.value||'').trim();
  gcFlow.local = local;
  gcFlow.step = 'charge';
  gcRenderCharge();
}
function gcRenderCharge(){
  // 17/12 (dono): maquininha ligada ao garçom em outro aparelho vale na hora (core/login.js atualizarUsuarioAtual).
  atualizarUsuarioAtual().then(mudou=>{ if(mudou && gcFlow.payMethod && document.getElementById('gcMaqBox')){ gcLimparMaquininha(); gcRenderMaqBox(); } }).catch(()=>{});
  const total = gcChargeTotal();
  const methods = methodConfig().filter(m=>gcPayMethods().includes(m.method));
  const s = gcFlow.closeComanda ? state.sales.find(x=>x.id===gcFlow.saleId) : null;
  const t = s ? gcComandaTotals(s) : null;
  gcFlow.shownTotal = total;
  const screen = document.getElementById('gcScreen');
  const fmSo = gcFlow.fiadoSo ? gcFiadoMembro() : null;
  screen.innerHTML = gcBarHtml(fmSo?'Pagar para desbloquear':s?'Fechar conta':'Cobrar', fmSo?fmSo.name:s?comandaPersonData(s).label:gcFlow.avulso) + `
    <div class="gc-body">
      ${t ? gcSummaryHtml(t) : ''}
      ${fmSo ? `<p class="sub">Fiado em aberto de ${h(fmSo.name)}. Pago, a cota volta a aceitar pedidos.</p>` : ''}
      ${!t && !fmSo && gcFlow.fiadoMemberId ? `<p class="sub">Produtos: <b class="mono">${fmt(gcCartTotal())}</b><br>Fiado em aberto: <b class="mono">${fmt(gcFiadoJunto())}</b></p>` : ''}
      <div class="gc-charge-total" ${t?'style="margin-top:14px"':''}><span>Total a cobrar</span><b class="mono">${fmt(total)}</b></div>
      ${total<=TOLERANCIA_CENTAVO ? '<p class="sub" style="margin-top:12px">Nada a cobrar: confirme para fechar a comanda.</p>' : `
      <label class="np-label" style="display:block;margin:16px 0 8px">Forma de pagamento</label>
      <div class="gc-pay-grid">${methods.map(m=>`<button type="button" class="gc-pay-btn${gcFlow.payMethod===m.method?' active':''}" data-method="${h(m.method)}" onclick="gcSelectPay(${jsArg(m.method)})"><span class="gc-pay-icon">${m.icon}</span><span>${h(m.label)}</span></button>`).join('')}</div>
      <div id="gcMaqBox" class="gc-maq" hidden></div>
      <div id="gcCashBox" class="np-section" ${gcEhDinheiro(gcFlow.payMethod)?'':'hidden'}>
        <label class="np-label">Valor recebido (vazio = valor exato)</label>
        <input id="gcCashReceived" type="number" inputmode="decimal" min="0" step="0.01" placeholder="${total.toFixed(2)}" oninput="gcUpdateChange()">
        <div class="gc-change" id="gcChange"></div>
      </div>
      <p class="sub" id="gcCardHint" ${gcEhCartao(gcFlow.payMethod)?'':'hidden'}>Passe o cartão na maquininha e confirme aqui depois de aprovado.</p>
`}
      <div id="gcChargePending" class="sale-pending-warning" role="alert" hidden>O pedido já foi para a cozinha, mas o pagamento ainda não foi registrado. Toque em "Confirmar pagamento" de novo.</div>
    </div>
    <div class="gc-footer"><button class="gc-btn-back" onclick="gcBackFromCharge()"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Voltar</button><button class="gc-btn-review" id="gcConfirmPayBtn" onclick="gcConfirmCharge()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Confirmar pagamento</button></div>`;
  if(gcChargeDraft && gcChargeDraft.items.some(i=>i.sent)) document.getElementById('gcChargePending').hidden = false;
  gcRenderMaqBox();
}
// t-maq (30/11): maquininha (e parcelas no crédito) escolhida no mesmo passo da forma. Com uma só, já vem marcada.
// gcFlow.maquininhaId/parcelas valem só para a forma escolhida: trocar de forma limpa.
function gcLimparMaquininha(){
  const padrao = gcFlow.payMethod ? maquininhaPadraoAqui(gcFlow.payMethod) : null; // 04/12: uma só ou a do caixa
  gcFlow.maquininhaId = padrao ? padrao.id : null;
  gcFlow.parcelas = padrao ? (opcoesDeParcelas(padrao)[0]||1) : 1;
}
function gcRenderMaqBox(){
  const box = document.getElementById('gcMaqBox'); if(!box) return;
  const method = gcFlow.payMethod;
  const lista = method ? maquininhasAqui(method) : [];
  if(!lista.length){ box.hidden = true; box.innerHTML = ''; return; }
  const sel = lista.find(m=>m.id===gcFlow.maquininhaId);
  const ops = sel && blocoDoMetodo(method)==='credito' ? opcoesDeParcelas(sel) : [];
  box.hidden = false;
  box.innerHTML = `<label class="np-label">Maquininha</label><div class="gc-maq-linha">${lista.map(m=>`<button type="button" class="gc-maq-btn${sel&&sel.id===m.id?' active':''}" data-maq="${h(m.id)}" aria-pressed="${!!(sel&&sel.id===m.id)}" onclick="gcSelectMaq(${jsArg(m.id)})">${h(m.nome)}</button>`).join('')}</div>`
    + (ops.length ? `<label class="np-label">Parcelas</label><div class="gc-maq-linha">${ops.map(n=>`<button type="button" class="gc-parc-btn${gcFlow.parcelas===n?' active':''}" data-parc="${n}" aria-pressed="${gcFlow.parcelas===n}" onclick="gcSelectParc(${n})">${n===1?'À vista':n+'x'}</button>`).join('')}</div>` : '');
}
function gcSelectMaq(id){
  const m = maquininhasDoMetodo(gcFlow.payMethod).find(x=>x.id===id); if(!m) return;
  gcFlow.maquininhaId = id; gcFlow.parcelas = opcoesDeParcelas(m)[0]||1;
  gcRenderMaqBox();
}
function gcSelectParc(n){ if(gcFlow.maquininhaId){ gcFlow.parcelas = n; gcRenderMaqBox(); } }
function gcSelectPay(method){
  if(gcFlow.payMethod!==method || !gcFlow.maquininhaId){ gcFlow.payMethod = method; gcLimparMaquininha(); }
  gcFlow.payMethod = method;
  gcRenderMaqBox();
  document.querySelectorAll('.gc-pay-btn').forEach(b=>b.classList.toggle('active', b.dataset.method===method));
  document.getElementById('gcCashBox').hidden = !gcEhDinheiro(method);
  document.getElementById('gcCardHint').hidden = !gcEhCartao(method);  if(gcEhDinheiro(method)) setTimeout(()=>document.getElementById('gcCashReceived')?.focus(), 0);
  gcUpdateChange();
}
function gcUpdateChange(){
  const el = document.getElementById('gcChange'); if(!el) return;
  const raw = document.getElementById('gcCashReceived')?.value||'';
  if(raw===''){ el.textContent=''; return; }
  const diff = arredondaCentavos((parseFloat(raw)||0)-gcChargeTotal());
  el.textContent = diff>=0 ? 'Troco: '+fmt(diff) : 'Faltam '+fmt(-diff);
  el.classList.toggle('falta', diff<0);
}
function gcBackFromCharge(){
  if(gcFlow.fiadoSo){ gcSairFiadoSo(); gcRenderCategories(); return; }
  if(gcFlow.closeComanda){ gcOpenComanda(gcFlow.saleId); return; }
  // Ficha já na cozinha e venda não registrada: só sai daqui confirmando o pagamento.
  if(gcChargeDraft && gcChargeDraft.items.some(i=>i.sent)){ toast('O pedido já foi para a cozinha. Confirme o pagamento.'); return; }
  gcChargeDraft = null; gcFlow.step = 'review';
  gcRenderReview();
}
// Caixa por operador (13/11): diz qual caixa do app está fechado ou travado. Desligado: texto de hoje.
function gcMsgCaixaFechado(){ return modoCaixaPorOperador() ? 'O '+nomeDoCaixa(caixaQueVale())+' está fechado ou travado. Peça para abrirem o caixa.' : 'O caixa está fechado. Peça para abrirem o caixa antes de cobrar.'; }
// 04/12 (pedido do dono): "no app do garçom quando escolho crédito e marco a maquininha ele não envia o valor".
// A maquininha com código ativado no TEF (e "Cobrar na maquininha pelo caixa" ligado) recebe o valor, a forma e as
// parcelas, como no caixa (vendas/cobranca-maquininha.js); a venda só fecha depois de aprovado. A parte paga fica
// guardada no gcFlow: se o fechamento falhar (rede), tocar de novo não cobra outra vez.
function gcMaqEspera(html){
  let el = document.getElementById('gcMaqEspera');
  if(!html){ if(el) el.remove(); return; }
  if(!el){ el = document.createElement('div'); el.id = 'gcMaqEspera'; el.className = 'gc-maq-espera'; el.setAttribute('role','alertdialog'); el.setAttribute('aria-live','polite'); document.getElementById('garcomApp').appendChild(el); }
  el.innerHTML = `<div class="gc-maq-caixa">${html}</div>`;
}
async function gcCobrarNaMaquininha(pay, origemId){
  if(!pay || !pay.maquininhaId || typeof terminalDaMaquininha!=='function') return pay;
  const assinatura = [origemId, pay.method, pay.amount, pay.maquininhaId, pay.parcelas||1].join('|');
  if(gcFlow.maqPago && gcFlow.maqPago.assinatura===assinatura) return gcFlow.maqPago.pay;
  if(gcFlow.maqPago){ toast('Já há um pagamento aprovado na maquininha para esta venda ('+fmt(gcFlow.maqPago.pay.amount)+'). Feche no caixa para conferir.'); return null; }
  if(typeof cobMaqLimparCache==='function') cobMaqLimparCache();
  const term = await terminalDaMaquininha(pay.maquininhaId);
  if(!term) return pay; // maquininha sem integração: segue como hoje (passa o cartão e confirma)
  const forma = formaConnect(pay.method), maq = (state.maquininhas||[]).find(m=>m.id===pay.maquininhaId);
  const parcelamento = forma==='credito' && pay.parcelas>1 ? jurosDoParcelado(maq) : undefined;
  if(!gcFlow.maqChave || gcFlow.maqChave.assinatura!==assinatura){
    const uuid = (crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36)+Math.random().toString(36).slice(2));
    gcFlow.maqChave = { assinatura, chave:'venda:'+origemId+':'+uuid };
  }
  const nome = h(pay.maquininhaNome||'maquininha'), forTxt = h(methodLabel(pay.method)+((pay.parcelas||1)>1?' '+pay.parcelas+'x':''));
  gcMaqEspera(`<p class="gc-maq-t">Aguardando na ${nome}</p><p class="gc-maq-v mono">${fmt(pay.amount)}</p><p class="sub">${forTxt}</p><p class="sub" id="gcMaqMsg">Passe o cartão na maquininha.</p><button type="button" class="gc-btn-back" id="gcMaqCancelar">Cancelar</button>`);
  const cob = cobrarNaMaquininha({ terminalId:term.id, origemId, valorCentavos:Math.round(pay.amount*100), forma, parcelas:pay.parcelas||1, parcelamento, chave:gcFlow.maqChave.chave,
    aoNaoCancelou:()=>{ const m = document.getElementById('gcMaqMsg'); if(m) m.textContent = 'A maquininha não deixa cancelar daqui. Cancele nela; esta tela segue quando ela responder.'; } });
  const bc = document.getElementById('gcMaqCancelar');
  if(bc) bc.onclick = ()=>{ bc.disabled = true; const m = document.getElementById('gcMaqMsg'); if(m) m.textContent = 'Pedindo para cancelar…'; cob.cancelar(); };
  const res = await cob.promessa;
  gcMaqEspera('');
  if(!(res.situacao==='falha' && !res.naoEnviada)) gcFlow.maqChave = null;
  if(res.situacao==='paga'){
    const c = res.cobranca, d = c.dados_autorizacao || {};
    const novo = { ...pay, cobrancaId:c.id, bandeira:String(d.bandeira||''), nsu:String(d.nsu||''), autorizacao:String(d.autorizacao||'') };
    if(d.forma && d.forma!==forma){ const m2 = metodoDaFormaConnect(d.forma, gcPayMethods()); if(m2) novo.method = m2; }
    if(Number.isInteger(d.parcelas) && d.parcelas>=1) novo.parcelas = d.parcelas;
    if(Number.isInteger(c.valor_pago_centavos)) novo.amount = arredondaCentavos(c.valor_pago_centavos/100);
    gcFlow.maqPago = { assinatura, pay:novo };
    logAction('Garçom: aprovado na '+(pay.maquininhaNome||'maquininha')+' — '+methodLabel(novo.method)+' '+fmt(novo.amount));
    return novo;
  }
  if(res.situacao==='falha' && res.naoEnviada){
    const ok = await askConfirm({ title:'Maquininha fora da integração', message:(res.motivo||'Não deu para mandar à maquininha.')+' Nada foi enviado a ela. Quer passar o cartão digitando o valor na maquininha e confirmar aqui?', confirmLabel:'Passar digitando', cancelLabel:'Voltar' });
    return ok ? pay : null;
  }
  const motivos = { falha:(res.motivo||'Não deu para falar com a maquininha.')+' Confira nela antes de tentar de novo.', recusada:'Recusado na maquininha'+(res.motivo?': '+res.motivo:'.'), cancelada:'Cancelado na maquininha.',
    expirada:'A maquininha não respondeu. Confira nela antes de cobrar de novo.', sem_resposta:'A maquininha não respondeu. Confira nela antes de cobrar de novo.', devolvida:'Devolvido na maquininha.',
    desconhecida:'Sem resposta da maquininha. Confira nela; o administrador resolve em Financeiro › Cobranças.' };
  toast(motivos[res.situacao] || res.motivo || 'Não aprovado.');
  return null;
}
function gcLigarCobranca(pays, saleId){
  const ids = (pays||[]).map(p=>p && p.cobrancaId).filter(Boolean);
  gcFlow.maqPago = null; gcFlow.maqChave = null;
  if(!ids.length || typeof recebimentosChamar!=='function') return;
  recebimentosChamar({ acao:'vincular', ids, vinculo:saleId }).then(r=>{ if(r && r.falha) console.warn('[garçom] vincular:', r.falha); else if(typeof cobMaqPendenteTirar==='function') cobMaqPendenteTirar(ids); });
}
async function gcConfirmCharge(){ // trava de duplo toque em core/travas.js
  if(gcFlow.fiadoSo) return gcConfirmFiadoSo();
  if(gcFlow.closeComanda) return gcConfirmCloseComanda();
  const method = gcFlow.payMethod;
  if(!gcPayMethods().includes(method)){ toast('Escolha a forma de pagamento.'); return; }
  const fm = gcFiadoMembro();
  if(gcFlow.fiadoMemberId){
    if(!fm){ toast('Cliente não encontrado. Feche no caixa.'); return; }
    try{ await MembersStore.refreshOne(fm.id); }catch(e){}
  }
  const produtos = gcCartTotal(), debt = gcFlow.fiadoMemberId ? gcFiadoJunto() : 0, total = arredondaCentavos(produtos+debt);
  if(!(produtos>0)){ toast('Adicione ao menos um produto.'); return; }
  // O fiado mudou desde que a tela mostrou o total (pago em outro aparelho, fiado novo): confere antes.
  if(gcFlow.fiadoMemberId && Math.abs(total-(gcFlow.shownTotal||0))>TOLERANCIA_CENTAVO){ gcRenderCharge(); toast('O fiado do cliente mudou. Confira o total antes de cobrar.'); return; }
  let pay = gcBuildPayment(method, total); if(!pay) return;
  await refreshCashState();
  if(!state.cashSession || state.cashSession.status!=='open'){ toast(gcMsgCaixaFechado()); return; }
  gcFlow.cobOrigem = gcFlow.cobOrigem || ('garcom-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8));
  pay = await gcCobrarNaMaquininha(pay, gcFlow.cobOrigem); if(!pay) return;
  if(!gcChargeDraft){
    const local = gcFlow.local||'';
    const items = gcCart.map(i=>({...i, lineId:uid(), sent:false, addedAt:new Date().toISOString(), addedBy:currentUser.name, local, requesterId:fm?fm.id:null, requesterName:gcFlow.avulso, requesterType:fm?'titular':'avulso'}));
    applyLevarJunto(items, levarJunto.gc);
    applyObsPedido(items, gcFlow.obs);
    gcChargeDraft = { items, memberId:fm?fm.id:null, customerName:gcFlow.avulso, notes:gcFlow.obs||'', type:'balcao', ficha:!!gcFlow.ficha };
  }
  currentSaleDraft = gcChargeDraft;
  const { salePayments, debtParts } = debt>TOLERANCIA_CENTAVO ? splitDebtFromPayments([pay], debt) : { salePayments:[pay], debtParts:[] };
  const meta = { subtotal: produtos, discount: 0, couponCode: null, creditApplied: 0, serviceCharge: 0, partialPaid: 0, local: gcFlow.local||'' };
  if(debt>TOLERANCIA_CENTAVO) meta.debtPaid = debt;
  const saleId = await finalizeSale('balcao', null, fm?fm.id:null, salePayments, produtos, 0, 0, meta);
  if(!saleId){
    const warn = document.getElementById('gcChargePending');
    if(warn && gcChargeDraft.items.some(i=>i.sent)) warn.hidden = false;
    return;
  }
  const debtAntes = fm ? Number(fm.debt)||0 : 0;
  if(fm && debtParts.length) await recordDebtPaidWithSale(fm, debtParts, saleId);
  gcLigarCobranca([pay], saleId);
  logAction('Garçom cobrou '+(fm?'o fiado e os produtos de ':'cliente avulso ')+gcFlow.avulso+' — '+methodLabel(pay.method)+' '+fmt(pay.amount)+(pay.change?' (troco '+fmt(pay.change)+')':''));
  if(fm && debtParts.length && typeof fiadoWaAposPagamento==='function') fiadoWaAposPagamento(fm.id, debtAntes);
  gcChargeDraft = null;
  autoEmitNfce(saleId); // não espera: a venda já está registrada
  const ficha = gcFlow.ficha ? (state.sales.find(x=>x.id===saleId)||{}) : null;
  toast(ficha ? 'Ficha '+(ficha.orderNumber||'')+' paga e enviada.'+(pay.change?' Troco: '+fmt(pay.change):'') : (pay.change ? 'Pago e enviado. Troco: '+fmt(pay.change) : 'Pago e enviado!'));
  if(ficha && !usuarioSemImpressao() && receiptPrinterFor(currentUser)) printSaleReceipt(saleId); // 15/12 (dono): o cliente leva o papel com o número da ficha
  gcRenderHome();
}
// Pagamento único do valor cheio; no dinheiro guarda recebido e troco (vazio = valor exato).
function gcBuildPayment(method, total){
  const pay = { method, amount: total };
  // t-maq: com maquininha ativa para o tipo, a escolha é obrigatória; o retrato completo sai em comDadosDaForma
  // 04/12 (pedido do dono): sem maquininha marcada (colaborador sem vínculo) segue sem ela, com a taxa geral da forma.
  const r = gcFlow.maquininhaId ? retratoMaquininha(method, gcFlow.maquininhaId, gcFlow.parcelas||1) : null;
  if(precisaMaquininha(method) && !r){ toast('Escolha a maquininha.'); return null; } // ligada: obrigatória
  if(r){
    pay.maquininhaId = r.maquininhaId; pay.maquininhaNome = r.maquininhaNome; pay.parcelas = r.parcelas;
  }
  if(gcEhDinheiro(method)){
    const raw = document.getElementById('gcCashReceived')?.value||'';
    const received = raw==='' ? total : arredondaCentavos(parseFloat(raw)||0);
    if(received+TOLERANCIA_CENTAVO < total){ toast('O valor recebido é menor que o total.'); return null; }
    const change = arredondaCentavos(received-total);
    if(change>TOLERANCIA_CENTAVO){ pay.received = received; pay.change = change; }
  }
  return pay;
}
// Fechamento da comanda pelo garçom: o mesmo finalizeSale do caixa (close_sale idempotente,
// recusa se chegou item novo por outro aparelho, lança o crédito usado no sócio). Sem fiado:
// o garçom só cobra (decisão do dono, 18/10); fiado fica com o caixa.
async function gcConfirmCloseComanda(){
  const saleId = gcFlow.saleId;
  await refreshCashState();
  if(!state.cashSession || state.cashSession.status!=='open'){ toast(gcMsgCaixaFechado()); return; }
  const fresh = await fetchFreshSales(); if(fresh) state.sales = fresh;
  const s = state.sales.find(x=>x.id===saleId);
  if(!s || s.status!=='open' || s.canceled){ toast('Esta comanda já foi fechada ou cancelada em outro aparelho.'); gcRenderHome(); return; }
  if(s.locked){ toast('Comanda bloqueada no caixa. Peça para desbloquearem antes de fechar.'); return; }
  if(s.memberId){ try{ await MembersStore.refreshOne(s.memberId); }catch(e){} }
  const t = gcComandaTotals(s);
  if(t.debt>TOLERANCIA_CENTAVO){ toast('Sócio com pendência: feche no caixa.'); gcRenderComanda(); return; }
  // Total diferente do que o garçom mostrou ao cliente (item lançado em outro aparelho, saldo do sócio
  // mudou): confere antes.
  if(Math.abs(t.total-(gcFlow.shownTotal||0))>TOLERANCIA_CENTAVO){ gcRenderCharge(); toast('O total mudou (chegou item novo nesta comanda). Confira antes de cobrar.'); return; }
  const method = gcFlow.payMethod;
  let payments = [];
  if(t.total>TOLERANCIA_CENTAVO){
    if(!gcPayMethods().includes(method)){ toast('Escolha a forma de pagamento.'); return; }
    const pay = await gcCobrarNaMaquininha(gcBuildPayment(method, t.total), s.id); if(!pay) return;
    payments = [pay];
  }
  currentSaleDraft = { id:s.id, items:JSON.parse(JSON.stringify(s.items||[])), memberId:s.memberId, customerName:s.customerName, notes:s.notes||'', type:'comanda' };
  const { salePayments, debtParts } = splitDebtFromPayments(payments, t.debt);
  const meta = { subtotal: t.subtotal, discount: 0, couponCode: null, staffDiscount: t.staffDiscount, creditApplied: t.creditApplied, serviceCharge: t.service, partialPaid: t.partialPaid };
  if(t.debt>TOLERANCIA_CENTAVO) meta.debtPaid = t.debt;
  const closedId = await finalizeSale('comanda', s.id, s.memberId||null, salePayments, arredondaCentavos(t.total-t.debt), t.creditApplied, 0, meta);
  if(closedId && debtParts.length) await recordDebtPaidWithSale(t.member, debtParts, closedId);
  if(!closedId){
    const cur = state.sales.find(x=>x.id===saleId);
    if(!cur || cur.status!=='open' || cur.canceled) gcRenderHome(); else gcRenderCharge();
    return;
  }
  gcLigarCobranca(payments, closedId);
  const change = payments[0] && payments[0].change;
  logAction('Garçom fechou a comanda de '+comandaPersonData(s).label+' — '+(payments.length?methodLabel(method)+' '+fmt(t.total):'nada a cobrar')+(change?' (troco '+fmt(change)+')':''));
  autoEmitNfce(closedId); // não espera: a venda já está registrada
  toast(change ? 'Comanda fechada. Troco: '+fmt(change) : 'Comanda fechada!');
  gcRenderHome();
}
async function gcDiscardOrder(){
  if(!await askConfirm({title:'Descartar este pedido?',message:'Os itens ainda não foram enviados para a cozinha.',confirmLabel:'Descartar pedido'})) return;
  gcCart=[]; levarJunto.gc=false; gcRenderProducts();
}
function gcRenderReviewList(){
  const el = document.getElementById('gcReviewList'); if(!el) return;
  el.innerHTML = gcCart.length ? gcCart.map((i,idx)=>`
    <div class="gc-review-item"><span>${h(itemNomeTela(i))}${cartLineOptionsHtml(i,'display:block;color:var(--c-text-3)')}</span>
    <div class="gc-qty"><button onclick="gcCartQty(${idx},-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button><span class="mono">${i.qty}</span><button onclick="gcCartQty(${idx},1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button>
    <span class="mono" style="min-width:60px;text-align:right">${fmt(i.price*i.qty)}</span></div>
    ${i.copos!=null?`<div class="gc-qty gc-copos-row"><span class="gc-copos-label">Quantidade de copos:</span><button onclick="gcCartChangeCopos(${idx},-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button><span class="mono">${i.copos||0}</span><button onclick="gcCartChangeCopos(${idx},1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button></div>`:''}</div>`).join('') + levarJuntoBox(gcCart,'gc') : '<p class="gc-empty">Nenhum item.</p>';
  const totEl = document.getElementById('gcReviewTotal'); if(totEl) totEl.textContent = fmt(gcCart.reduce((a,i)=>a+i.price*i.qty,0));
  const chEl = document.getElementById('gcChargeBtnTotal'); if(chEl) chEl.textContent = fmt(gcCartTotal());
}
function gcCartQty(idx,delta){
  const it = gcCart[idx]; if(!it) return;
  it.qty+=delta; if(it.qty<=0) gcCart.splice(idx,1);
  if(!gcCart.length){ gcRenderProducts(); return; }
  gcRenderReviewList();
}
function gcCartChangeCopos(idx,delta){
  const it = gcCart[idx]; if(!it) return;
  it.copos = Math.max(0, (it.copos||0)+delta);
  gcRenderReviewList();
}
/* 10/12 (pedido do dono): no app do garçom, escolher se o pedido imprime tudo junto numa ficha ou uma ficha por item
   (cada unidade sai numa ficha, como o "Uma por item" do Novo pedido). Lembrada neste aparelho. A Cozinha continua
   saindo item por item sempre (regra de 05/12 em printNovoPedidoTickets). */
const GC_FICHA_MODO_KEY = 'commandah:fichaModoGarcom';
function gcFichaModo(){ try{ return localStorage.getItem(GC_FICHA_MODO_KEY)==='unidade' ? 'unidade' : 'junto'; }catch(e){ return 'junto'; } }
function gcSetFichaModo(v){
  try{ localStorage.setItem(GC_FICHA_MODO_KEY, v==='unidade' ? 'unidade' : 'junto'); }catch(e){}
  document.querySelectorAll('.gc-fichas [data-modo]').forEach(x=>{ const on = x.dataset.modo===gcFichaModo(); x.classList.toggle('active', on); x.setAttribute('aria-checked', on?'true':'false'); });
}
function gcFichasHtml(){
  const u = gcFichaModo()==='unidade', b = (modo, txt, on)=>`<button type="button" role="radio" data-modo="${modo}" aria-checked="${on}" class="${on?'active':''}" onclick="gcSetFichaModo('${modo}')">${txt}</button>`;
  return `<div class="np-section gc-fichas"><span class="np-label" id="gcFichasRot">Como imprimir as fichas</span><div class="seg-toggle" role="radiogroup" aria-labelledby="gcFichasRot">${b('junto','Tudo junto',!u)}${b('unidade','Uma por item',u)}</div></div>`;
}
async function gcConfirmOrder(){
  gcFlow.saleId = await mesaUnificar(gcFlow.saleId); // 16/12: mesma mesa aberta em dois aparelhos (vendas/mesas.js)
  const s = state.sales.find(x=>x.id===gcFlow.saleId); if(!s) return;
  if(!comandaAcceptsOrders(s)) return;
  if(!gcCart.length){ toast('Adicione ao menos um produto.'); return; }
  const local = localEntregaLido('gcLocal'); if(local===null) return; // local obrigatório (15/11)
  // 01/12: a observação é do pedido (sai na ficha e no Monitor), não mais a anotação da comanda.
  const obsPedido = (document.getElementById('gcObs')?.value||'').trim();
  const origem = currentUser.origem||'app';
  const who = gcRequester.name;
  const items = gcCart.map(i=>({...i, lineId:uid(), sent:false, addedAt:new Date().toISOString(), addedBy:currentUser.name, local:local||s.local||'', requesterId:gcRequester.id, requesterName:who, requesterType:gcRequester.type}));
  const gcMember = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
  // 03/12: mesma função do pedido do cardápio digital (lança e imprime igual).
  if(!await enviarPedidoComanda(s, items, { who, cota:gcMember?gcMember.code:'', local, obsPedido, levarJunto:levarJunto.gc, origem, fichaModo:gcFichaModo() })) return;
  logAction('Pedido registrado para '+who+(local?' — local: '+local:'')+' — origem: '+origemLabel(origem));
  toast('Pedido confirmado e enviado!');
  gcRenderHome();
}
async function gcSelectMember(memberId){
  const m = state.members.find(x=>x.id===memberId); if(!m) return;
  const existing = await comandaAbertaDoSocio(memberId); // 05/12: confere no servidor (outro aparelho pode ter aberto)
  if(existing){ mesaPendenteAplicar(existing); gcOpenComanda(existing.id); return; }
  if(!await ensureMemberCanOpen(m, ()=>gcSelectMember(memberId))) return;
  const jaAberta = await comandaAbertaDoSocio(memberId); // a liberação pode ter demorado
  if(jaAberta){ mesaPendenteAplicar(jaAberta); gcOpenComanda(jaAberta.id); return; }
  const s = { id:uid(), type:'comanda', tableNumber:null, orderNumber:await nextOrderNumber(), memberId:m.id, dependentId:null, dependentName:'', customerName:m.name, items:[], total:0, status:'open', payments:[], openedAt:new Date().toISOString(), operatorName:currentUser.name };
  mesaPendenteAplicar(s); // 16/12: veio do toque numa mesa livre (clube)
  state.sales.push(s); save('sales');
  gcOpenFlow(s.id);
}


