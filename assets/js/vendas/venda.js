/* ============ VENDA — lógica compartilhada Balcão/Comandas ============ */
function newDraft(type){ currentSaleDraft = { items:[], memberId:null, customerName:'', type }; }
// Canal da venda em andamento (chaves iguais às do produto): delivery = 'online', comanda = 'mobile', resto = 'pdv'.
function currentDraftChannel(){ return currentSaleDraft&&currentSaleDraft.type==='delivery'?'online':currentSaleDraft&&currentSaleDraft.type==='comanda'?'mobile':'pdv'; }
function productEnabledForCurrentChannel(product){
  if(!product||product.active===false)return false;
  const channels=product.channels||{};
  const channel=currentDraftChannel();
  if(channels[channel]===false)return false;
  if(channel==='online'&&isWeighedProduct(product))return false; // venda por peso: precisa pesar no balcão, fora do delivery
  // Produto com grade: some da lista se nenhum tamanho pode ser vendido neste canal (ou a grade foi pausada/apagada).
  if(product.gradeId&&!itemChoiceSizes(product,channel).length)return false;
  return true;
}
function renderProductPicker(containerId){
  const el = document.getElementById(containerId);
  if(!state.products.length){ el.innerHTML = `<p class="empty">Cadastre produtos na aba Produtos antes de vender.</p>`; return; }
  el.innerHTML = `<div class="grid3">` + state.products.filter(productEnabledForCurrentChannel).sort((a,b)=>(Number(a.sortOrder)||0)-(Number(b.sortOrder)||0)).map(p=>{
    const av = productAvailable(p); const out = av!==Infinity && av<=0;
    return `<button class="btn" style="text-align:left;display:flex;align-items:center;gap:8px;justify-content:space-between" data-search="${h(p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))}" ${out?'disabled':''} onclick="addDraftItem(${jsArg(p.id)})">
      <span style="display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden">${p.image?`<img src="${h(p.image)}" alt="" style="width:28px;height:28px;border-radius:4px;object-fit:cover;flex-shrink:0">`:''}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${h(p.name)}</span></span><span class="mono" style="flex-shrink:0">${productSalePriceLabel(p,currentDraftChannel())}</span></button>`;
  }).join('') + `</div>`;
}
function addDraftItem(productId){
  if(currentSaleDraft&&currentSaleDraft.type==='comanda'&&!window.currentComandaRequester){toast('Selecione quem está solicitando antes de adicionar o produto.');return;}
  if(currentSaleDraft&&currentSaleDraft.type==='comanda'&&window.currentComandaRequester&&window.currentComandaRequester.canOrder===false){toast('Esta pessoa está bloqueada para consumir nesta cota.');return;}
  const p = state.products.find(x=>x.id===productId);
  if(!p) return;
  if(productAvailable(p)<=0){ toast(p.name+' está sem estoque.'); return; } // 01/12: esgotado (também pelo bipe)
  // Venda por peso, 05/11: carne por kg abre a janela do peso; cada peça vira uma linha.
  // Delivery não pesa (o peso vem da etiqueta do cozinheiro, no caixa).
  if(isWeighedProduct(p)){
    if(currentSaleDraft&&currentSaleDraft.type==='delivery'){ toast('Venda por peso só no caixa.'); return; }
    openWeightChoice(p.id, lines=>{ if(!currentSaleDraft) return; if(commitWeighedLines(lines)) comandaLocatorPersist(); });
    return;
  }
  // Tamanhos e opções (escolha-item.js). Os campos antigos questionIds/complementIds/sizeIds não são
  // mais lidos pela venda (nenhum em uso); observações rápidas continuam na tela de escolha.
  if(!productOpensItemChoice(p)){ if(commitDraftItem(productId,null)) comandaLocatorPersist(); return; }
  openItemChoice(productId,currentDraftChannel(),choice=>{
    if(!currentSaleDraft) return;
    if(!commitDraftItem(productId,choice)) return;
    comandaLocatorPersist();
  });
}
// "Localizar produto" da comanda fica aberto (e a escolha abre por cima): ao entrar um item, grava a comanda e avisa uma vez só.
function comandaLocatorPersist(){
  if(!(currentSaleDraft&&currentSaleDraft.type==='comanda'&&window.comandaLocatorSaleId&&document.getElementById('clGrid'))) return;
  const sale=state.sales.find(x=>x.id===window.comandaLocatorSaleId);
  if(sale){ sale.items=currentSaleDraft.items; sale.total=draftTotal(); save('sales'); }
  toast('Item adicionado.');
}
// choice: null (produto sem escolha) ou o resultado do buildCustomization ({name,basePrice,price,customization}).
// Devolve true quando o item entrou no pedido.
function commitDraftItem(productId,choice){
  const p=state.products.find(x=>x.id===productId);if(!p)return false;
  // Produto com grade/grupos sem escolha: product.price (menor tamanho) nunca vira preço de venda.
  if(!choice&&productNeedsChoice(p,state.complementos)){ toast('Escolha o tamanho e as opções do produto.','erro'); return false; }
  let customization=choice?choice.customization:null;
  const comboItems=(p.comboProductIds||[]).map(id=>state.products.find(x=>x.id===id)).filter(Boolean).map(x=>({productId:x.id,name:x.name,qty:1}));
  if(comboItems.length){customization=customization?{...customization}:{answers:[],complementIds:[],observationIds:[],notes:'',extra:0};const comboText='Combo: '+comboItems.map(x=>x.name).join(', ');customization.comboItems=comboItems;customization.summary=[comboText,customization.summary].filter(Boolean).join(' · ');}
  const extra=customization?Number(customization.extra)||0:0;
  const requester=currentSaleDraft.type==='comanda'?window.currentComandaRequester:null,requesterKey=requester&&requester.key||'';
  // Itens iguais se somam só com a mesma assinatura (tamanho, opções e observações) e o mesmo solicitante.
  const signature=(choice?customizationSignature(choice.customization):customization?JSON.stringify({sizeId:customization.sizeId||null,answers:customization.answers,complementIds:customization.complementIds,observationIds:customization.observationIds,notes:customization.notes}):'')+'|'+requesterKey;
  const existing = currentSaleDraft.items.find(i=>i.productId===productId && !i.sent && (i.customizationSignature||'')===signature);
  const name=choice?choice.name:p.name,basePrice=choice?Number(choice.basePrice)||0:Number(p.price)||0,price=choice?Number(choice.price)||0:(Number(p.price)||0)+extra;
  const candidate={lineId:uid(),productId,name,basePrice,price,qty:1,sent:false,isCombo:productKind(p)==='combo',comboItems,customization:customization||null,customizationSignature:signature,notes:customization&&customization.summary||'',addedAt:new Date().toISOString(),addedById:currentUser&&currentUser.id||null,addedBy:currentUser&&currentUser.name||'—',requesterId:requester&&requester.id||null,requesterName:requester&&requester.name||'',requesterType:requester&&requester.type||''};
  const unsent=currentSaleDraft.items.filter(i=>!i.sent).map(i=>({...i}));
  const proposed=unsent.find(i=>i.productId===productId&&(i.customizationSignature||'')===signature);
  if(proposed) proposed.qty+=1; else unsent.push(candidate);
  if(!canFulfillItems(unsent)){ toast('Estoque insuficiente para aumentar este item.'); return false; }
  if(existing) existing.qty+=1; else currentSaleDraft.items.push(candidate);
  renderDraftItems();renderComandaAuditHistory();
  return true;
}
// Venda por peso, 05/11: acrescenta as peças (weighedLine de core/peso.js), uma linha cada, nunca
// somando com linha existente. O estoque confere todas as linhas não enviadas mais as peças novas
// (a janela do peso só conta as peças dela). Devolve true quando as peças entraram no pedido.
function commitWeighedLines(lines){
  if(!currentSaleDraft||!Array.isArray(lines)||!lines.length) return false;
  const requester=currentSaleDraft.type==='comanda'?window.currentComandaRequester:null;
  const now=new Date().toISOString();
  const novas=lines.map(l=>({...l,lineId:uid(),sent:false,addedAt:now,addedById:currentUser&&currentUser.id||null,addedBy:currentUser&&currentUser.name||'—',requesterId:requester&&requester.id||null,requesterName:requester&&requester.name||'',requesterType:requester&&requester.type||''}));
  const unsent=currentSaleDraft.items.filter(i=>!i.sent).concat(novas);
  if(!canFulfillItems(unsent)){ toast('Estoque insuficiente para estas peças.'); return false; }
  novas.forEach(l=>currentSaleDraft.items.push(l));
  renderDraftItems();renderComandaAuditHistory();
  return true;
}
function changeDraftQty(idx, delta){
  const it = currentSaleDraft.items[idx]; if(!it) return;
  if(it.sent){ toast('Itens enviados não podem ser alterados. Use um fluxo de cancelamento com estorno.'); return; }
  if(it.weight){ if(delta>0) return; delta=-it.qty; } // venda por peso, 05/11: peça não aumenta; − tira a linha
  if(delta>0){
    const unsent=currentSaleDraft.items.filter(i=>!i.sent).map(i=>({...i}));
    const proposed=unsent.find(i=>i.productId===it.productId&&(i.customizationSignature||'')===(it.customizationSignature||''));
    if(proposed) proposed.qty+=delta;
    if(!canFulfillItems(unsent)){ toast('Estoque insuficiente para aumentar este item.'); return; }
  }
  it.qty += delta;
  if(it.qty<=0) currentSaleDraft.items.splice(idx,1);
  if(currentSaleDraft.type==='comanda' && currentSaleDraft.id){
    const sale = state.sales.find(x=>x.id===currentSaleDraft.id);
    if(sale){ sale.items = currentSaleDraft.items; sale.total = draftTotal(); save('sales'); }
  }
  renderDraftItems();renderComandaAuditHistory();
}
function draftTotal(){ return saleTotal(currentSaleDraft.items)+(Number(currentSaleDraft.deliveryFee)||0); }
function serviceRatePct(){ return Math.max(0,Number(state.settings.serviceRate)||0); }
function serviceChargeAmount(base){ return base*serviceRatePct()/100; }
function renderTotalWithService(subtotal){
  const rate = serviceRatePct();
  if(!rate) return `<div class="cash-order-total"><span>Total</span><span class="mono" id="draftTotal">${fmt(subtotal)}</span></div>`;
  const svc = serviceChargeAmount(subtotal);
  return `<div class="cash-order-total-breakdown">
    <div class="cash-order-subtotal-line"><span>Subtotal</span><span class="mono" id="draftSubtotalLine">${fmt(subtotal)}</span></div>
    <div class="cash-order-service-line"><span>(+) Serviço (${rate}%)</span><span class="mono" id="draftServiceLine">${fmt(svc)}</span></div>
    <div class="cash-order-total"><span>Total</span><span class="mono" id="draftTotal">${fmt(subtotal+svc)}</span></div>
  </div>`;
}
function renderDraftItems(){
  const el = document.getElementById('draftItemsList');
  if(el){
  el.innerHTML = currentSaleDraft.items.length ? currentSaleDraft.items.map((i,idx)=>`
    <div class="item-line">
      <span>${h(i.name)} ${i.sent?'<span class=\"tag tag-blue\">Enviado</span>':''}${i.notes?`<small style="display:block;color:var(--c-text-3);margin-top:3px;max-width:520px">${h(i.notes)}</small>`:''}</span>
      <div class="qty-ctrl">
        ${i.weight?`<span class="mono">${fmtKg(i.weight.kg)}</span>
        <button ${i.sent?'disabled':''} onclick="changeDraftQty(${idx},-1)" aria-label="Tirar peça"><span class="b-ic" aria-hidden="true">${ICN.x}</span></button>`:`<button ${i.sent?'disabled':''} onclick="changeDraftQty(${idx},-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button>
        <span class="mono">${i.qty}</span>
        <button ${i.sent?'disabled':''} onclick="changeDraftQty(${idx},1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button>`}
        <span class="mono" style="min-width:70px;text-align:right">${fmt(i.price*i.qty)}</span>
      </div>
    </div>`).join('') : `<p class="empty">${el.closest('.cash-order-modal,.comanda-inline')?'Nenhum item lançado.':'Nenhum item adicionado.'}</p>`;
  }
  // Comanda aberta na tela cheia: o rodapé usa a mesma conta do pagamento (comandaDraftTotalsHtml).
  const comandaTotals = document.getElementById('draftTotalWrap');
  if(comandaTotals && currentSaleDraft.type==='comanda' && currentSaleDraft.id) comandaTotals.innerHTML = comandaDraftTotalsHtml();
  const totEl = comandaTotals && currentSaleDraft.type==='comanda' ? null : document.getElementById('draftTotal');
  if(totEl){
    const subtotal = draftTotal();
    const rate = currentSaleDraft.type==='comanda' ? serviceRatePct() : 0;
    if(rate>0){
      const svc = serviceChargeAmount(subtotal);
      totEl.textContent = fmt(subtotal+svc);
      const subEl=document.getElementById('draftSubtotalLine'); if(subEl) subEl.textContent=fmt(subtotal);
      const svcEl=document.getElementById('draftServiceLine'); if(svcEl) svcEl.textContent=fmt(svc);
    } else {
      totEl.textContent = fmt(subtotal);
    }
  }
  // UX lote 4 (06/11): em tela estreita (< 900 px) o carrinho da Ficha fica depois da grade inteira
  // de produtos; a barra fixa embaixo mostra itens, total e Cobrar sem precisar rolar até o fim.
  const mBar=document.getElementById('bcMobileTotal');
  if(mBar){const n=currentSaleDraft.items.reduce((a,i)=>a+(Number(i.qty)||0),0);mBar.textContent=fmt(draftTotal());document.getElementById('bcMobileCount').textContent=(Number.isInteger(n)?n:n.toLocaleString('pt-BR'))+(n===1?' item':' itens');}
  const printBtn=document.getElementById('pdvPrintConsumption');
  if(printBtn){const count=currentSaleDraft.items.reduce((sum,item)=>sum+(Number(item.qty)||0),0);printBtn.disabled=!count;printBtn.textContent=`Imprimir Fichas de Consumação (${count} ${count===1?'Item novo':'Itens novos'})`;}
}

/* ============ BALCÃO ============ */
let selectedPdvSaleId = null;
let pdvShowClosed = false;
let pdvOptionsOpen = false;
function renderBalcao(){
  const el = document.getElementById('view-balcao');
  if(caixaTravadoAqui()){ // caixa por operador (13/11): turno travado não é "caixa fechado"
    el.innerHTML = `<div class="consumer-workspace"><section class="free-cash"><h2>Caixa travado</h2><div class="free-cash-actions free-cash-single"><button class="op-btn primary" onclick="switchView('caixa')">Ver o caixa</button></div><p class="sub" style="margin-top:25px">${h(textoCaixaTravado())}</p></section></div>`; return;
  }
  if(!state.cashSession || state.cashSession.status!=='open'){
    el.innerHTML = `<div class="consumer-workspace"><section class="free-cash"><h2>Caixa fechado</h2><div class="free-cash-actions free-cash-single"><button class="op-btn primary" onclick="switchView('caixa')">Abrir caixa</button></div><p class="sub" style="margin-top:25px">Abra o caixa para começar a vender na Ficha.</p></section></div>`; return;
  }
  // Só desenha com o balcão na tela: renderAll chama todas as telas, e o balcão usa os mesmos
  // #draftItemsList/#draftTotal e o mesmo currentSaleDraft da comanda aberta.
  if(activeView!=='balcao'){ el.innerHTML=''; return; }
  renderBalcaoPdv(el);
  return;
}
function togglePdvOptions(){ pdvOptionsOpen=!pdvOptionsOpen; renderBalcao(); }
/* Visual A, etapa 3 (22/10): o balcão vende direto na tela, sem popup: produtos por categoria à
   esquerda e o pedido à direita (antes: tela "Caixa livre" + botão Novo pedido + popup com a
   lista de produtos escondida numa gaveta). O rascunho do balcão fica guardado em balcaoDraft
   enquanto o caixa mexe nas comandas (que usam o mesmo currentSaleDraft); finalizeSale cria um
   rascunho novo (newDraft) e renderAll redesenha. */
let balcaoDraft = null, balcaoCategory = '', balcaoQuery = '';
function renderBalcaoPdv(el){
  // Revisão 15/11: durante o pagamento do cliente avulso (comandas.js) o rascunho atual é dele; a Ficha
  // desenha com o balcaoDraft e o rascunho do avulso volta intacto (não vira o balcaoDraft).
  if(currentSaleDraft && currentSaleDraft.avulsoNp){
    const avulso = currentSaleDraft; currentSaleDraft = balcaoDraft;
    try{ renderBalcaoPdv(el); } finally { currentSaleDraft = avulso; }
    return;
  }
  if(!currentSaleDraft || currentSaleDraft.type!=='balcao'){ if(balcaoDraft) currentSaleDraft = balcaoDraft; else newDraft('balcao'); }
  balcaoDraft = currentSaleDraft;
  const prevSearch = document.getElementById('balcaoSearch'), searchFocused = document.activeElement===prevSearch;
  const products = state.products.filter(productEnabledForCurrentChannel).slice().sort((a,b)=>(Number(a.sortOrder)||0)-(Number(b.sortOrder)||0)||String(a.name).localeCompare(String(b.name),'pt-BR'));
  const categories = [...new Set(products.map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  if(balcaoCategory && balcaoCategory!=='__todos' && !categories.includes(balcaoCategory)) balcaoCategory = '';
  const member = currentSaleDraft.memberId ? state.members.find(m=>m.id===currentSaleDraft.memberId) : null;
  const cards = products.map(p=>{ const av = productAvailable(p), out = av!==Infinity && av<=0;
    return `<button class="balcao-prod" data-category="${h(p.category||'')}" data-search="${h(((p.category||'')+' '+(p.code||'')+' '+(p.pdvCode||'')+' '+p.name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))}" ${out?'disabled title="Sem estoque"':''} onclick="addDraftItem(${jsArg(p.id)})"><span class="bp-name">${h(p.name)}</span><span class="bp-cat">${h(p.category||'Sem categoria')}</span><span class="bp-price mono">${out?'Sem estoque':productSalePriceLabel(p,currentDraftChannel())}</span></button>`; }).join('');
  el.innerHTML = `<div class="table-workspace balcao-split">
    <div class="balcao-main">
      <div class="table-toolbar"><div class="op-search"><input type="search" id="balcaoSearch" placeholder="Buscar produto ou código" value="${h(balcaoQuery)}" oninput="filterBalcaoProducts(this.value)"></div></div>
      <div class="balcao-cats" id="balcaoCats" role="group" aria-label="Categoria escolhida">${balcaoCatsInner(categories)}</div>
      <div class="cat-blocos-area" id="balcaoBlocos">${blocosCategoriasHtml(categories, c=>products.filter(p=>p.category===c).length, 'setBalcaoCategory')}</div>
      <div class="balcao-grid" id="balcaoGrid">${cards || '<p class="empty">Cadastre produtos na aba Produtos antes de vender.</p>'}</div>
    </div>
    <aside class="balcao-cart" aria-label="Pedido da ficha">
      <div class="bc-head"><h2>Ficha</h2><span>Pedido #${(state.orderCounter||0)+1}</span></div>
      <div class="bc-client">${member?`<span>Cliente: <b>${h(member.name)}</b></span><button class="link-btn" onclick="openBalcaoClientModal()">Trocar</button><button class="link-btn" onclick="unlinkBalcaoClient()">Tirar</button>`:`<span>Cliente avulso</span><button class="link-btn" onclick="openBalcaoClientModal()">Vincular cliente</button>`}</div>
      ${member?'':`<input id="pdvNote" placeholder="Nome do cliente (sai na cozinha, na ficha e na TV)" autocomplete="off" value="${h(currentSaleDraft.customerName||'')}" oninput="currentSaleDraft.customerName=this.value">`}
      ${fichaLocalHtml()}
      <div class="bc-items" id="draftItemsList"></div>
      <div class="cash-order-total"><span>Total</span><span class="mono" id="draftTotal">R$ 0,00</span></div>
      ${typeof fichaModoHtml==='function' ? fichaModoHtml() : ''}
      <div class="bc-actions"><button class="op-btn" onclick="clearPdvDraft()">Limpar</button><button class="op-btn primary" id="balcaoPayBtn" onclick="openPaymentModal('balcao')">Cobrar</button></div>
    </aside>
    <div class="bc-mobile-bar" aria-label="Resumo da ficha"><button type="button" class="bc-mobile-sum" onclick="document.querySelector('.balcao-cart').scrollIntoView({behavior:'smooth',block:'start'})"><span id="bcMobileCount">0 itens</span><b class="mono" id="bcMobileTotal">R$ 0,00</b><small>Ver ficha</small></button><button type="button" class="op-btn primary" onclick="openPaymentModal('balcao')">Cobrar</button></div>
  </div>`;
  filterBalcaoProducts(balcaoQuery);
  renderDraftItems();
  if(searchFocused) document.getElementById('balcaoSearch').focus();
}
// 26/11 (maquete aprovada, opção A do dono): sem categoria escolhida e sem busca, aparecem os blocos de
// categoria (como no app do garçom) e a grade fica escondida. A busca procura em todos os produtos.
function filterBalcaoProducts(q){
  balcaoQuery = String(q||'');
  const value = balcaoQuery.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const blocos = !balcaoCategory && !value && balcaoCategories().length>0;
  const area = document.getElementById('balcaoBlocos'), grid = document.getElementById('balcaoGrid'), bar = document.getElementById('balcaoCats');
  if(area) area.style.display = blocos ? '' : 'none';
  if(grid){ grid.style.display = blocos ? 'none' : ''; grid.classList.toggle('na-categoria', !!balcaoCategory && balcaoCategory!=='__todos' && !value); }
  if(bar) bar.style.display = balcaoCategory ? '' : 'none';
  document.querySelectorAll('#balcaoGrid .balcao-prod').forEach(b=>{ b.style.display = value ? (b.dataset.search.includes(value) ? '' : 'none') : (balcaoCategory==='__todos'||b.dataset.category===balcaoCategory ? '' : 'none'); });
}
// Blocos de categoria (26/11), usados na Ficha e no Novo pedido da comanda: cada bloco mostra o nome e
// quantos itens tem; o último é "Todos os produtos" (chave '__todos'). extra: blocos antes das categorias.
function blocosCategoriasHtml(cats, contar, acao, extra){
  const itens = n => n===1 ? '1 item' : n+' itens';
  return `<div class="cat-blocos" role="group" aria-label="Categorias">${extra||''}${cats.map(c=>`<button type="button" class="cat-bloco" data-category="${h(c)}" onclick="${acao}(this.dataset.category)"><span class="cb-nome">${h(c)}</span><small>${itens(contar(c))}</small></button>`).join('')}<button type="button" class="cat-bloco cat-todos" onclick="${acao}('__todos')"><span class="cb-nome">Todos os produtos</span></button></div>`;
}
/* Pedido do dono (05/11): com 45 categorias os botões tomavam a tela e os produtos da categoria
   escolhida ficavam fora da vista. Com uma categoria escolhida, a barra mostra só ela e o botão de
   voltar para todas; a grade fica com o espaço todo. */
function balcaoCatsInner(categories){
  if(!balcaoCategory) return ''; // 26/11: sem categoria, quem aparece são os blocos (#balcaoBlocos)
  return `<button class="balcao-cats-back" onclick="setBalcaoCategory('')"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Categorias</button><span class="balcao-cats-current">${balcaoCategory==='__todos' ? 'Todos os produtos' : h(balcaoCategory)}</span>`;
}
function balcaoCategories(){
  return [...new Set(state.products.filter(productEnabledForCurrentChannel).map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
}
function setBalcaoCategory(c){
  balcaoCategory = c||'';
  const bar = document.getElementById('balcaoCats');
  if(bar){
    bar.innerHTML = balcaoCatsInner(balcaoCategories());
  }
  filterBalcaoProducts(balcaoQuery);
  const alvo = balcaoCategory ? bar && bar.querySelector('.balcao-cats-back') : document.querySelector('#balcaoBlocos .cat-bloco');
  if(alvo) alvo.focus();
  const grid = document.getElementById('balcaoGrid'); if(grid) grid.scrollTop = 0;
}
function openBalcaoClientModal(){
  openModal('Vincular cliente', `<div id="balcaoClientPick"><div class="field"><input id="pdvClientSearch" placeholder="Nome, telefone, CPF ou cota" oninput="filterPdvClients(this.value)"></div><p id="pdvClientTips" class="sub">Digite parte do nome, do telefone, do CPF ou o número da cota.</p><div id="pdvClientResults"></div></div>`);
  setTimeout(()=>document.getElementById('pdvClientSearch')?.focus(), 0);
}
function unlinkBalcaoClient(){ currentSaleDraft.memberId=null; currentSaleDraft.customerName=''; renderBalcao(); }
function selectPdvSale(id){ selectedPdvSaleId=id; document.querySelectorAll('#pdvRows tr').forEach(r=>r.classList.toggle('selected',r.getAttribute('onclick')&&r.getAttribute('onclick').includes(id))); }
function focusPdvAdvancedSearch(){ pdvOptionsOpen=false; renderBalcao(); const input=document.getElementById('pdvSearch'); input.placeholder='Busca avançada: cliente, número ou operador...'; input.focus(); }
function openNewPdvSale(){
  newDraft('balcao');
  pdvCategoryFilter='';pdvProductView='list';
  openModal('Pedido no Caixa',`<div class="record-body"><div class="cash-order-head"><div class="cash-order-ident"><span class="delivery-open-badge">Em Aberto</span><strong>Pedido #${(state.orderCounter||0)+1}</strong></div><div class="cash-order-toolbar"><div class="op-search"><input id="pdvProductSearch" placeholder="Buscar Produto..." onfocus="togglePdvCatalog(true)" oninput="filterPdvProducts(this.value)"></div><button class="delivery-locate" onclick="togglePdvCatalog(true)"><span style="font-size:25px">＋</span> Produtos</button></div></div><div class="cash-order-layout"><aside class="cash-order-side"><div class="delivery-meta">◷ &nbsp; Iniciado em ${reportDateTime(new Date().toISOString())}<br>♙ &nbsp; Criado por: <b>${h(currentUser.name)}</b></div><div class="field"><select disabled aria-label="Operador"><option>${h(currentUser.name)}</option></select></div><div class="field"><input id="pdvNote" placeholder="Anotar observação..."></div><div class="cash-order-links"><button onclick="showPdvClientFields()">♙ &nbsp; Vincular Cliente</button><button onclick="togglePdvOrderOptions()">☰ &nbsp; Mais Opções</button></div></aside><main class="cash-order-main"><div class="cash-order-items"><div id="draftItemsList"></div></div><div class="cash-order-total"><span>Total</span><span class="mono" id="draftTotal">R$ 0,00</span></div></main></div><div class="record-actions"><button class="op-btn" onclick="closeModal()"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Cancelar (ESC)</button><button class="op-btn primary" id="pdvPayBtn">Pagamento</button></div><section id="pdvProductSheet" class="pdv-sheet product"><header class="pdv-sheet-title"><span>Localizar Produto</span><button type="button" onclick="togglePdvCatalog(false)" aria-label="Fechar" title="Fechar">${ICN.x}</button></header><div class="pdv-sheet-toolbar"><div class="op-search"><input id="pdvLocatorSearch" placeholder="Pesquisar..." oninput="filterPdvProducts(this.value)"></div><button class="pdv-sheet-new" title="Exibição em lista"><span class="b-ic" aria-hidden="true">${ICN.doc}</span></button><button class="pdv-sheet-new" title="Exibição em cartões">▥</button></div><div class="pdv-sheet-tabs"><button>Todas</button></div><div id="pdvProductGrid" class="pdv-sheet-grid"></div></section><section id="pdvClientSheet" class="pdv-sheet client"><header class="pdv-sheet-title"><span>Buscar Cliente</span><button type="button" onclick="closePdvClientSheet()" aria-label="Fechar" title="Fechar">${ICN.x}</button></header><div class="pdv-sheet-toolbar"><div class="op-search"><input id="pdvClientSearch" placeholder="Pesquisar aqui..." oninput="filterPdvClients(this.value)"></div><button class="pdv-sheet-new" onclick="openPdvQuickClient()"><span style="font-size:24px">＋</span> Novo</button></div><div id="pdvClientTips" class="pdv-search-tips"><div class="tip-title">ⓘ &nbsp; <b style="display:inline">Dicas de Pesquisa</b></div><b>Buscar por Telefone ou CPF/CNPJ:</b>Digite apenas números — sem traços, espaços ou pontos.<b>Buscar por Nome ou endereço:</b>Digite qualquer parte do nome da pessoa ou da rua.<b>Buscar por E-mail:</b>Digite uma parte do e-mail que contenha @.</div><div id="pdvClientResults" class="pdv-client-results"></div><div id="pdvQuickClient" class="pdv-quick-client"><div class="field"><label>Nome</label><input id="pdvNewClientName"></div><div class="row"><div class="field"><label>Telefone</label><input id="pdvNewClientPhone"></div><div class="field"><label>Cota / código</label><input id="pdvNewClientCode"></div></div><button class="op-btn primary" onclick="savePdvQuickClient()">Salvar e vincular</button></div></section><div id="pdvOrderOptions" class="pdv-options-panel"><div class="pdv-options-inner"><button onclick="openPdvTransferOptions()">Trocar para...</button><button onclick="printPdvConsumption()" disabled>Imprimir Fichas de Consumação (${currentSaleDraft.items.length} Item novo)</button><button onclick="toast('Envio por WhatsApp requer provedor e credenciais configurados.')">Enviar para WhatsApp</button><button onclick="recalculatePdvOrder()">Recalcular Pedido</button><button class="danger" onclick="deletePdvDraft()">▥ &nbsp; Excluir Pedido</button><button class="cancel" onclick="togglePdvOrderOptions(false)">Cancelar</button></div></div></div>`,true);
  document.querySelector('#modalRoot .modal').classList.add('record-modal','cash-order-modal');
  document.querySelector('#pdvOrderOptions button[onclick="printPdvConsumption()"]').id='pdvPrintConsumption';
  const pdvRoot=document.getElementById('modalRoot');
  pdvRoot.dataset.confirmPdv='true';
  pdvRoot.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();closeModal();}};
  document.getElementById('pdvNote').oninput=e=>currentSaleDraft.notes=e.target.value;
  document.getElementById('pdvPayBtn').onclick=()=>openPaymentModal('balcao');
  renderPdvProductLocator(); renderDraftItems();
}
function addPdvProductAndClose(id){addDraftItem(id);togglePdvCatalog(false);}
function togglePdvCatalog(force){const el=document.getElementById('pdvProductSheet');if(!el)return;el.classList.toggle('visible',force===undefined?!el.classList.contains('visible'):!!force);if(el.classList.contains('visible')){document.getElementById('pdvLocatorSearch').focus();}}
function filterPdvProducts(q){const value=String(q).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');document.querySelectorAll('[data-pdv-product-search]').forEach(x=>x.style.display=x.dataset.pdvProductSearch.includes(value)?'':'none');}
let pdvProductView='list';
let pdvCategoryFilter='';
function setPdvCategoryFilter(category){pdvCategoryFilter=category;renderPdvProductLocator();renderPdvCategoryTabs();}
function renderPdvCategoryTabs(){const tabs=document.querySelector('#pdvProductSheet .pdv-sheet-tabs');if(!tabs)return;const categories=[...new Set(state.products.filter(productEnabledForCurrentChannel).map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));tabs.innerHTML=`<button class="${!pdvCategoryFilter?'active':''}" onclick="setPdvCategoryFilter('')">Todas</button>${categories.map(c=>`<button class="${pdvCategoryFilter===c?'active':''}" data-category="${h(c)}">${h(c)}</button>`).join('')}`;tabs.querySelectorAll('[data-category]').forEach(button=>button.onclick=()=>setPdvCategoryFilter(button.dataset.category));}
function setPdvProductView(mode){pdvProductView=mode==='cards'?'cards':'list';renderPdvProductLocator();document.querySelectorAll('#pdvProductSheet .pdv-sheet-new').forEach(button=>button.classList.toggle('active',(pdvProductView==='list'&&button.title.includes('lista'))||(pdvProductView==='cards'&&button.title.includes('cartões'))));const query=document.getElementById('pdvLocatorSearch')?.value||document.getElementById('pdvProductSearch')?.value||'';filterPdvProducts(query);}
function renderPdvProductLocator(){
  const el=document.getElementById('pdvProductGrid');if(!el)return;const list=state.products.filter(productEnabledForCurrentChannel).filter(p=>!pdvCategoryFilter||p.category===pdvCategoryFilter);renderPdvCategoryTabs();
  if(pdvProductView==='cards'){el.innerHTML=`<div class="pdv-product-cards">${list.map(p=>`<button class="pdv-product-card" data-pdv-product-search="${h(((p.category||'')+' '+(p.code||'')+' '+p.name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))}" onclick="addPdvProductAndClose(${jsArg(p.id)})"><small>${h(p.category||'Sem categoria')} · ${h(p.code||'—')}</small><strong>${h(p.name)}</strong><strong>${productSalePriceLabel(p,currentDraftChannel())}</strong></button>`).join('')||'<p class="empty">Nenhum produto encontrado.</p>'}</div>`;return;}
  el.innerHTML=`<table><thead><tr><th>Categoria</th><th>Código</th><th>Nome do Produto</th><th>Preço de Venda</th></tr></thead><tbody>${list.map(p=>`<tr data-pdv-product-search="${h(((p.category||'')+' '+(p.code||'')+' '+p.name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))}" ondblclick="addPdvProductAndClose(${jsArg(p.id)})"><td>${h(p.category||'—')}</td><td>${h(p.code||'—')}</td><td>${h(p.name)}</td><td class="mono">${productSalePriceLabel(p,currentDraftChannel())}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">Nenhum produto encontrado.</td></tr>'}</tbody></table>`;
}
if(typeof document.addEventListener==='function')document.addEventListener('click',event=>{const button=event.target.closest&&event.target.closest('#pdvProductSheet .pdv-sheet-new');if(!button)return;if(button.title.includes('lista'))setPdvProductView('list');if(button.title.includes('cartões'))setPdvProductView('cards');});
function showPdvClientFields(){const el=document.getElementById('pdvClientSheet');if(!el)return;el.classList.add('visible');document.getElementById('pdvClientSearch').focus();filterPdvClients('');}
function closePdvClientSheet(){document.getElementById('pdvClientSheet')?.classList.remove('visible');}
function filterPdvClients(q){const value=String(q).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),tips=document.getElementById('pdvClientTips'),results=document.getElementById('pdvClientResults');if(!results)return;if(!value){tips.style.display='block';results.innerHTML='';return;}tips.style.display='none';const list=state.members.filter(m=>!m.archived&&[m.name,m.phone,m.document,m.email,m.address,m.code].some(v=>String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(value)));results.innerHTML=list.map(m=>`<div class="pdv-client-row"><div><b>${h(m.name)}</b><div class="sub">${h(m.phone||m.email||m.code||'Sem contato')}</div></div><button class="op-btn" onclick="selectPdvClient(${jsArg(m.id)})">Vincular</button></div>`).join('')||'<p class="empty">Nenhum cliente encontrado.</p>';}
function selectPdvClient(id){const m=state.members.find(x=>x.id===id);if(!m)return;currentSaleDraft.memberId=m.id;currentSaleDraft.customerName=m.name;closePdvClientSheet();toast('Cliente vinculado: '+m.name);if(document.getElementById('balcaoClientPick')){closeModal();renderBalcao();}}
function openPdvQuickClient(){document.getElementById('pdvClientTips').style.display='none';document.getElementById('pdvClientResults').innerHTML='';document.getElementById('pdvQuickClient').classList.add('visible');document.getElementById('pdvNewClientName').focus();}
// 18/12/2026 (dono, cota 4023): trava contra toque duplo e aviso de cota que já é de outro cliente (cadastros/associados.js).
const savePdvQuickClient = singleFlight('savePdvQuickClient', async function(){const name=document.getElementById('pdvNewClientName').value.trim();if(!name){toast('Informe o nome do cliente.');return;}const code=document.getElementById('pdvNewClientCode').value.trim();if(!await resolverCotaRepetida(code,null,''))return;let m;try{m=await MembersStore.create({name,phone:document.getElementById('pdvNewClientPhone').value.trim(),code});}catch(e){toast('Não foi possível salvar o cliente agora. Confira a internet e tente de novo.','erro');return;}selectPdvClient(m.id);});
function togglePdvOrderOptions(force){const el=document.getElementById('pdvOrderOptions');if(el)el.classList.toggle('visible',force===undefined?!el.classList.contains('visible'):!!force);}
function recalculatePdvOrder(){renderDraftItems();togglePdvOrderOptions(false);toast('Pedido recalculado.');}
function printPdvConsumption(){window.print();}
async function deletePdvDraft(){if(!await askConfirm({title:'Excluir o pedido em andamento?',message:'Os itens deste pedido serão descartados.',confirmLabel:'Excluir pedido'}))return;document.getElementById('modalRoot').dataset.confirmPdv='false';currentSaleDraft=null;closeModal();renderBalcao();}
function openPdvTransferOptions(){togglePdvOrderOptions(false);openModal('Trocar pedido para...',`<p class="sub">Escolha o novo tipo de atendimento.</p><div class="grid2"><button class="op-btn" onclick="toast('Use Mesas / Comandas para vincular este atendimento a uma mesa.')">Mesa / Comanda</button><button class="op-btn" onclick="toast('Use Delivery para informar cliente e endereço de entrega.')">Delivery</button></div><button class="op-btn" style="margin-top:14px" onclick="closeModal()">Cancelar</button>`);document.getElementById('modalRoot').dataset.confirmPdv='true';}
async function clearPdvDraft(){if(!currentSaleDraft.items.length)return;if(!await askConfirm({title:'Remover todos os itens?',message:'Os itens ainda não pagos saem deste pedido.',confirmLabel:'Remover itens'}))return;currentSaleDraft.items=[];renderDraftItems();}
function editSelectedPdvSale(){
  if(!selectedPdvSaleId){ toast('Selecione um pedido para editar.'); return; }
  const s=state.sales.find(x=>x.id===selectedPdvSaleId); if(!s) return;
  if(s.status==='closed'){ toast('Pedido finalizado disponível apenas para consulta.'); return; }
  currentSaleDraft={items:JSON.parse(JSON.stringify(s.items)),memberId:s.memberId,customerName:s.customerName,type:'balcao'};
  openModal('Editar pedido #'+(s.orderNumber||'—'),`<div id="balcaoPicker"></div><hr style="border:none;border-top:1px solid var(--line);margin:14px 0"><div id="draftItemsList"></div><div style="display:flex;justify-content:space-between;margin:14px 0;font-size:18px;font-weight:700"><span>Total</span><span class="mono" id="draftTotal">R$ 0,00</span></div><button class="btn btn-primary btn-block" onclick="openPaymentModal('balcao')">Finalizar e receber</button>`,true);
  renderProductPicker('balcaoPicker');renderDraftItems();
}
function finalizeSelectedPdvSale(){ editSelectedPdvSale(); }


/* ---------- Leitor de código de barras no caixa (30/11, pedido do dono: bipar o sorvete) ----------
   O leitor USB "digita" o código muito rápido e termina com Enter (alguns com Tab). Quando a sequência
   chega nesse ritmo, procura o produto pelo código de barras (do tamanho ou do produto), "Código do sistema" ou Código PDV e lança:
   no Novo pedido aberto, na busca rápida da comanda aberta ou na Ficha. Funciona com o cursor na busca
   ou fora de qualquer campo; num outro campo (preço, nome...) o leitor digita como teclado, sem lançar. */
const BIPE_INTERVALO_MS = 60, BIPE_MIN = 3;
let bipeBuf = '', bipeUltimo = 0;
// 30/11 noite: procura primeiro o código de barras (do tamanho ou do produto, qualquer texto), depois o Código do
// sistema e o Código PDV. Devolve { p, sizeId } (sizeId só quando o código é de um tamanho) ou null.
function produtoPeloCodigo(cod){
  const c = String(cod||'').trim(); if(!c) return null;
  const igual = (a, b) => String(a||'').trim().toLowerCase()===b.toLowerCase();
  const semZeros = s => String(s||'').trim().replace(/^0+/, '');
  const ativos = (state.products||[]).filter(p=>p.active!==false);
  for(const p of ativos){ for(const id of Object.keys(p.sizes||{})){ const sz = p.sizes[id]; if(sz && sz.active!==false && sz.barcode && igual(sz.barcode, c)) return { p, sizeId:id }; } }
  const p = ativos.find(x=>x.barcode && igual(x.barcode, c))
    || ativos.find(x=>igual(x.code, c))
    || ativos.find(x=>igual(x.pdvCode, c))
    || (c.length>=8 ? ativos.find(x=>(x.barcode && semZeros(x.barcode)===semZeros(c)) || (x.code && semZeros(x.code)===semZeros(c)) || (x.pdvCode && semZeros(x.pdvCode)===semZeros(c))) : null);
  return p ? { p, sizeId:null } : null;
}
// Cadastro: de quem é este código de barras (nome do produto/tamanho), fora o produto exceto. null = livre.
function produtoPeloCodigoDeBarras(cod, excetoId){
  const c = String(cod||'').trim().toLowerCase(); if(!c) return null;
  for(const p of (state.products||[])){
    if(p.id===excetoId) continue;
    if(String(p.barcode||'').trim().toLowerCase()===c) return p.name;
    for(const id of Object.keys(p.sizes||{})){ const sz = p.sizes[id]; if(sz && String(sz.barcode||'').trim().toLowerCase()===c) return p.name+' (tamanho)'; }
  }
  return null;
}
function destinoDoBipe(){
  const modal = document.getElementById('modalRoot'), modalAberto = !!(modal && modal.innerHTML.trim());
  const np = document.getElementById('npProductSearch');
  if(np) return { campo:np, add:id=>npCartAdd(id) };
  if(modalAberto) return null;
  const rapida = document.querySelector('#view-comandas.active #comandaQuickSearch');
  if(rapida && !rapida.disabled) return { campo:rapida, add:id=>quickCartAdd(id) };
  if(activeView==='balcao' && document.getElementById('view-balcao')?.classList.contains('active')) return { campo:document.getElementById('balcaoSearch'), add:id=>addDraftItem(id) };
  return null;
}
if(typeof document.addEventListener==='function') document.addEventListener('keydown', e=>{
  if(e.ctrlKey || e.altKey || e.metaKey) return;
  const agora = Date.now();
  if(e.key && e.key.length===1){
    bipeBuf = (agora-bipeUltimo<=BIPE_INTERVALO_MS ? bipeBuf : '') + e.key;
    bipeUltimo = agora; return;
  }
  if(e.key!=='Enter' && e.key!=='Tab') return;
  const cod = bipeBuf, rapido = agora-bipeUltimo<=BIPE_INTERVALO_MS*2;
  bipeBuf = '';
  if(!rapido || cod.length<BIPE_MIN || (e.key==='Tab' && cod.length<6)) return;
  const dest = destinoDoBipe(); if(!dest) return;
  const alvo = e.target, emCampo = alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName||'');
  if(emCampo && alvo!==dest.campo) return;
  const achado = produtoPeloCodigo(cod), p = achado && achado.p;
  if(!p && cod.length<6) return; // digitação rápida comum: deixa como está
  e.preventDefault(); e.stopPropagation();
  // O leitor digitou o código na busca: tira e volta a lista ao normal.
  if(dest.campo && alvo===dest.campo && dest.campo.value.endsWith(cod)){
    dest.campo.value = dest.campo.value.slice(0, -cod.length);
    dest.campo.dispatchEvent(new Event('input', { bubbles:true }));
  }
  if(!p){ toast('Código '+cod+' não encontrado. Cadastre no "Código de barras" do produto ou do tamanho.', 'error'); return; }
  if(achado.sizeId && typeof tamanhoEsgotado==='function' && tamanhoEsgotado(p, achado.sizeId)){ toast(p.name+': este tamanho está sem estoque.', 'error'); return; } // 01/12
  itemChoiceTamanhoFixo = achado.sizeId || null; // o tamanho do código já vem escolhido
  try{ dest.add(p.id); } finally { itemChoiceTamanhoFixo = null; }
}, true);
