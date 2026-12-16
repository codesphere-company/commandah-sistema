/* ============ COMANDAS ============ */
let comandaOptionsOpen=false;
function toggleComandaOptions(){ comandaOptionsOpen=!comandaOptionsOpen; renderComandas(); }
function refreshComandas(){ comandaOptionsOpen=false; renderAll(); toast('Mesas e comandas atualizadas.'); }
function comandaDisplayName(s){
  const member=s.memberId?state.members.find(m=>m.id===s.memberId):null;
  const who=member?member.name:(s.customerName||'Cliente avulso');
  return `${s.tableNumber?'Mesa '+String(s.tableNumber).padStart(2,'0'):'Pedido balcão'} — ${who}`;
}
function openMergeOrdersModal(){
  comandaOptionsOpen=false;
  const open=state.sales.filter(s=>s.status==='open');
  if(open.length<2){ toast('É necessário ter pelo menos dois pedidos abertos para juntar.'); renderComandas(); return; }
  const options=open.map(s=>`<option value="${s.id}">${h(comandaDisplayName(s))} · ${fmt(s.total)}</option>`).join('');
  openModal('Juntar pedidos', `<p class="sub">Todos os itens e registros de cozinha do pedido de origem serão transferidos para o pedido de destino. Nenhum estoque será baixado novamente.</p><div class="field"><label>Pedido de origem</label><select id="mergeSource">${options}</select></div><div class="field"><label>Pedido de destino</label><select id="mergeTarget">${options}</select></div><button class="btn btn-primary btn-block" id="mergeConfirm">Juntar pedidos</button>`);
  document.getElementById('mergeTarget').selectedIndex=1;
  document.getElementById('mergeConfirm').onclick=mergeOpenOrders;
}
async function mergeOpenOrders(){
  const sourceId=document.getElementById('mergeSource').value;
  const targetId=document.getElementById('mergeTarget').value;
  if(sourceId===targetId){ toast('Escolha pedidos diferentes.'); return; }
  const source=state.sales.find(s=>s.id===sourceId&&s.status==='open');
  const target=state.sales.find(s=>s.id===targetId&&s.status==='open');
  if(!source||!target){ toast('Um dos pedidos não está mais aberto. Atualize a tela.'); return; }
  target.items=[...(target.items||[]),...(source.items||[])];
  target.total=target.items.reduce((sum,item)=>sum+(Number(item.price)||0)*(Number(item.qty)||0),0);
  target.mergedFrom=[...(target.mergedFrom||[]),source.orderNumber||source.id,...(source.mergedFrom||[])];
  await OrdersStore.reassignSale(source.id, target.id);
  state.sales=state.sales.filter(s=>s.id!==source.id);
  save('sales'); closeModal(); logAction(`Pedidos juntados: ${comandaDisplayName(source)} em ${comandaDisplayName(target)}`); renderAll(); toast('Pedidos juntados com sucesso.');
}
/* Comanda aberta na própria tela de comandas, no lugar da lista (pedido do dono, 18/10, como no
   Saipos); antes abria num popup. Os popups que saem dela (novo pedido, parcial, trocar cliente,
   pagamento...) continuam por cima e voltam por openComanda(id, true). Fechada, paga, cancelada ou
   apagada, renderComandas volta para a lista. */
let comandaAbertaId = null;
function openComanda(id, keepRequester){
  const s = state.sales.find(x=>x.id===id); if(!s) return;
  if(document.getElementById('modalRoot').innerHTML.trim()) closeModal();
  comandaAbertaId = id;
  if(activeView==='mesas') comandaVeioDeMesas = true; // 16/12: fechar a comanda volta para o mapa de mesas
  else if(activeView!=='comandas') comandaVeioDeMesas = false;
  if(activeView!=='comandas'){ switchView('comandas'); return; } // renderComandas desenha a comanda
  renderComandaDetail(id, keepRequester);
}
let comandaVeioDeMesas = false;
function closeComandaView(){
  comandaAbertaId = null; removeFloatingComandaOptions();
  if(comandaVeioDeMesas){ comandaVeioDeMesas = false; switchView('mesas'); return; }
  renderComandas();
}
/* Visual A, etapa 2 (pedido do dono, 22/10): um clique escolhe a comanda e mostra o resumo num
   painel à direita da lista (itens, total, novo pedido, fechar conta); dois cliques, ou "Abrir
   comanda completa", abrem a tela cheia acima. Tela estreita (até 900 px) não tem painel: o
   clique abre direto. */
let comandaSelecionadaId = null;
function selectComanda(id){
  if(matchMedia('(max-width: 900px)').matches){ openComanda(id); return; }
  // O painel abre no 1º clique e a lista se reorganiza: o 2º clique de um clique duplo pode cair em
  // outro cartão. Ele é ignorado aqui, e o clique duplo abre a comanda do 1º clique.
  const agora = Date.now();
  if(ultimoCliqueComanda && agora-ultimoCliqueComanda.t < 450) return;
  ultimoCliqueComanda = { id, t: agora };
  comandaSelecionadaId = comandaSelecionadaId===id ? null : id; renderComandas(); // clicar de novo recolhe
}
let ultimoCliqueComanda = null;
function abrirComandaDoClique(id){
  const alvo = ultimoCliqueComanda && Date.now()-ultimoCliqueComanda.t < 800 ? ultimoCliqueComanda.id : id;
  ultimoCliqueComanda = null; openComanda(alvo);
}
function fecharResumoComanda(){ comandaSelecionadaId = null; renderComandas(); }
// Fechar conta pelo painel: abre a comanda e segue o mesmo caminho do botão Pagamento dela
// (manda o que faltar para a cozinha, junta os itens do garçom e abre o pagamento).
function comandaPanelPay(id){
  openComanda(id);
  const btn = document.getElementById('btnCloseComanda'); if(btn) btn.click();
}
// Rodapé da comanda em tela cheia (22/10): mostrava subtotal + serviço sem abater o crédito do
// sócio, e o total ficava maior que o do pagamento. Agora é a mesma conta do pagamento, do painel
// e do app do garçom (gcComandaTotals), com os itens ainda não enviados do rascunho.
function comandaDraftTotalsHtml(){
  const sale = state.sales.find(x=>x.id===currentSaleDraft.id); if(!sale) return renderTotalWithService(draftTotal());
  const t = gcComandaTotals({ ...sale, items: currentSaleDraft.items });
  return `<div class="cash-order-total-breakdown">
    <div class="cash-order-subtotal-line"><span>Subtotal</span><span class="mono">${fmt(t.subtotal)}</span></div>
    ${t.staffDiscount>TOLERANCIA_CENTAVO?`<div class="cash-order-subtotal-line"><span>${h(staffDiscountLabel(t.staffDiscountPct))}</span><span class="mono">− ${fmt(t.staffDiscount)}</span></div>`:''}
    ${t.creditApplied>TOLERANCIA_CENTAVO?`<div class="cash-order-subtotal-line"><span>(−) Crédito do sócio (abatido)</span><span class="mono">− ${fmt(t.creditApplied)}</span></div>`:''}
    ${t.service>TOLERANCIA_CENTAVO?`<div class="cash-order-service-line"><span>(+) Serviço (${serviceRatePct()}%)</span><span class="mono">${fmt(t.service)}</span></div>`:''}
    ${t.partialPaid>TOLERANCIA_CENTAVO?`<div class="cash-order-subtotal-line"><span>(−) Já pago (parcial)</span><span class="mono">− ${fmt(t.partialPaid)}</span></div>`:''}
    ${t.debt>TOLERANCIA_CENTAVO?`<div class="cash-order-subtotal-line"><span>(+) Pendência anterior (fiado)</span><span class="mono">${fmt(t.debt)}</span></div>`:''}
    <div class="cash-order-total"><span>Total</span><span class="mono" id="draftTotal">${fmt(t.total)}</span></div>
  </div>`;
}
function comandaPanelHtml(s){
  if(!s) return ''; // sem comanda escolhida, sem painel (31/10)
  const info = comandaPersonData(s);
  const items = (s.items||[]).filter(i=>!i.canceled && Number(i.qty)>0);
  const grouped = [];
  // peça pesada não agrupa: cada peça tem seu peso e seu valor (venda por peso, 05/11)
  items.forEach(i=>{ const key=i.weight?'peso|'+grouped.length:(i.productId||'')+'|'+i.name+'|'+Number(i.price); const g=grouped.find(x=>x.key===key); if(g){ g.qty+=Number(i.qty); } else grouped.push({ key, name:i.name, price:Number(i.price)||0, qty:Number(i.qty), weight:i.weight||null }); });
  // Mesma conta do pagamento e do app do garçom: crédito do sócio abatido antes do serviço,
  // parcial no fim e pendência anterior (fiado liberado) junto. Antes o painel somava só
  // consumo + serviço e mostrava um total maior que o do pagamento.
  const t = gcComandaTotals(s);
  const meta = [s.orderNumber?'Pedido #'+s.orderNumber:'', 'aberta há '+fmtOpenDuration(kOrderAgeMin(s.openedAt)), s.operatorName||'', s.local||''].filter(Boolean);
  return `<aside class="comanda-panel" aria-label="Comanda selecionada" data-sale="${h(s.id)}">
    <div class="cp-head"><span class="cp-num">${h(info.quota||(s.orderNumber?'#'+s.orderNumber:''))}</span><span class="cp-name">${h(info.person)}</span><button class="cp-close" type="button" onclick="fecharResumoComanda()" title="Fechar resumo" aria-label="Fechar resumo">${ICN.x}</button></div>
    <div class="cp-meta">${meta.map(h).join(' · ')}</div>
    ${s.locked?`<span class="tag tag-red">Pedido bloqueado</span>`:''}
    <div class="cp-items">${grouped.length?grouped.map(g=>`<div class="cp-item"><span class="cp-qty">${g.weight?h(itemQtyLabel(g)):g.qty+'×'}</span><span class="cp-iname">${h(g.name)}</span><span class="mono">${fmt(g.price*g.qty)}</span></div>`).join(''):'<p class="cp-empty">Nenhum item lançado ainda.</p>'}</div>
    <div class="cp-totals">
      <div><span>Consumo</span><span class="mono">${fmt(t.subtotal)}</span></div>
      ${t.staffDiscount>TOLERANCIA_CENTAVO?`<div><span>${h(staffDiscountLabel(t.staffDiscountPct))}</span><span class="mono">− ${fmt(t.staffDiscount)}</span></div>`:''}
      ${t.creditApplied>TOLERANCIA_CENTAVO?`<div><span>Crédito do sócio (abatido)</span><span class="mono">− ${fmt(t.creditApplied)}</span></div>`:''}
      ${t.service>TOLERANCIA_CENTAVO?`<div><span>Serviço ${serviceRatePct()}%</span><span class="mono">${fmt(t.service)}</span></div>`:''}
      ${t.partialPaid>TOLERANCIA_CENTAVO?`<div><span>Já pago (parcial)</span><span class="mono">− ${fmt(t.partialPaid)}</span></div>`:''}
      ${t.debt>TOLERANCIA_CENTAVO?`<div class="cp-debt"><span>Pendência anterior (fiado)</span><span class="mono">+ ${fmt(t.debt)}</span></div>`:''}
      <div class="cp-total"><span>Total</span><span class="mono">${fmt(t.total)}</span></div>
    </div>
    <div class="cp-actions">
      <button class="op-btn" onclick="openNovoPedidoModal(${jsArg(s.id)})" ${s.locked?'disabled':''}><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo pedido</button>
      <button class="op-btn" onclick="openComanda(${jsArg(s.id)})">Abrir comanda completa</button>
      <button class="op-btn primary cp-pay" onclick="comandaPanelPay(${jsArg(s.id)})" ${s.locked?'disabled':''}>Fechar conta · ${fmt(t.total)}</button>
    </div>
  </aside>`;
}
function renderComandaDetail(id, keepRequester){
  const s = state.sales.find(x=>x.id===id); if(!s) return;
  removeFloatingComandaOptions();
  currentSaleDraft = { id:s.id, items:JSON.parse(JSON.stringify(s.items)), memberId:s.memberId, customerName:s.customerName, type:'comanda' };
  if(!keepRequester){ comandaQuickCart = []; levarJunto.quick=false; comandaAuditCollapsed = new Set(); }
  const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
  const person=member&&member.name||s.customerName||'Avulso',who=member?(person+(member.code?' — Cota '+member.code:'')):person;
  const quotaNum = member&&member.code ? h(member.code) : '—';
  const locked = !!s.locked;
  document.getElementById('view-comandas').innerHTML = `<div class="table-workspace comanda-inline" data-sale="${h(s.id)}">
    <div class="record-body">
    <div class="cash-order-head">
      <div class="cash-order-ident"><button class="op-btn comanda-inline-back" onclick="closeComandaView()" title="Voltar para as comandas (Esc)"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Comandas</button><span class="cash-order-quota">${quotaNum}</span><span class="delivery-open-badge">Em Aberto</span>${typeof contaEnviadaSelo==='function'?contaEnviadaSelo(s):''}<strong>${h(person)} &nbsp;·&nbsp; Pedido ${s.orderNumber?'#'+s.orderNumber:''}</strong></div>
      ${member&&Number(member.debt)<-TOLERANCIA_CENTAVO?`<div class="cash-order-balance"><span class="tag tag-green cash-order-balance-tag" title="Abatido automaticamente no pagamento desta comanda">✓ Crédito: ${fmt(-Number(member.debt))}</span></div>`:member&&Number(member.debt)>TOLERANCIA_CENTAVO?`<div class="cash-order-balance"><span class="tag tag-red cash-order-balance-tag" title="Saldo devedor deste sócio">Deve: ${fmt(Number(member.debt))}</span></div>`:''}
    </div>
    <div class="cash-order-layout">
      <aside class="cash-order-side">
        <div class="delivery-meta"><span class="icn">${ICN.clock}</span> Iniciado em ${reportDateTime(s.openedAt)} — <b>${fmtOpenDuration(kOrderAgeMin(s.openedAt))} aberta</b><br><span class="icn">${ICN.user}</span> Criado por: <b>${h(s.operatorName||currentUser.name)}</b></div>
        <div class="field"><input id="comandaNote" value="${h(s.notes||'')}" placeholder="Anotar observação..." onchange="saveComandaNote(${jsArg(s.id)},this.value)" ${locked?'disabled':''}></div>
        <div class="field"><label class="np-label" for="comandaLocalBusca">Mesa / Local</label>${localBuscaHtml('comandaLocal', s.local||'', `saveComandaLocal(${jsArg(s.id)},this.value)`, 'Digite ou escolha a mesa / local', locked)}</div>
        <label class="comp-switch cmd-m8-topo"><input type="checkbox" id="comandaLockToggle" ${locked?'checked':''} onchange="toggleComandaLock(${jsArg(s.id)},this.checked)"><span></span> Bloquear Pedido</label>
        <div class="cash-order-links">
          <button onclick="openComandaLinkClient(${jsArg(s.id)})"><span class="icn">${ICN.user}</span> ${member?'Trocar Cliente':'Vincular Cliente'}</button>
          ${member&&hasPerm('associados')?`<button onclick="editMember(${jsArg(member.id)})"><span class="icn">${ICN.idcard}</span> Editar Cadastro</button>`:''}
          <button onclick="openNovoPedidoModal(${jsArg(s.id)})" ${locked?'disabled':''}><span class="icn">${ICN.plus}</span> Novo Pedido</button>
          <button onclick="openPartialPayment(${jsArg(s.id)})" ${locked?'disabled':''}><span class="icn">${ICN.cash}</span> Receber parcial</button>
          ${typeof contaWhatsappPode==='function' && contaWhatsappPode(s)?`<button class="conta-wa-botao" onclick="abrirMandarConta(${jsArg(s.id)})"><span class="icn">${ICN.bot}</span> Mandar conta pelo WhatsApp</button>`:''}
          <div class="pdv-menu-wrap cmd-rel">
            <button id="comandaMoreBtn" onclick="toggleComandaOrderOptions()" aria-haspopup="true"><span class="icn">${ICN.menu}</span> Mais Opções</button>
            <div id="comandaOrderOptions" class="pdv-options-panel cmd-menu-cima">
              <div class="pdv-options-inner">
                <button onclick="openComandaTransferOptions(${jsArg(s.id)})"><span class="icn">${ICN.swap}</span> Trocar para...</button>
                <button onclick="viewComandaSummary(${jsArg(s.id)})"><span class="icn">${ICN.receipt}</span> Visualizar Conta Resumida</button>
                <button onclick="openComandaItemTransfer(${jsArg(s.id)})"><span class="icn">${ICN.editlist}</span> Transferir/Copiar Itens para Outro Pedido</button>
                <button onclick="printComandaConsumption(${jsArg(s.id)})" ${currentSaleDraft.items.filter(i=>!i.sent).length?'':'disabled'}><span class="icn">${ICN.printer}</span> Imprimir Fichas de Consumação (${currentSaleDraft.items.filter(i=>!i.sent).length} ${currentSaleDraft.items.filter(i=>!i.sent).length===1?'Item novo':'Itens novos'})</button>
                <button onclick="recalculateComandaOrder(${jsArg(s.id)})"><span class="icn">${ICN.gear}</span> Recalcular Pedido</button>
                <div class="pdv-options-danger">
                  ${hasPerm('cancelar-comanda')||(s.items||[]).some(i=>i.sent&&!i.canceled)?`<button class="danger" ${locked?'disabled':''} onclick="openCancelComanda(${jsArg(s.id)})"><span class="icn">${ICN.trash}</span> Cancelar comanda<small>Pede o motivo, devolve o estoque e fica registrado.</small></button>`:''}
                  <button class="danger" onclick="deleteComandaOrder(${jsArg(s.id)})"><span class="icn">${ICN.trash}</span> Excluir pedido<small>Só para pedido sem nada enviado à cozinha. Apaga a comanda.</small></button>
                </div>
                <button class="cancel" onclick="toggleComandaOrderOptions(false)">Fechar menu</button>
              </div>
            </div>
          </div>
        </div>
      </aside>
      <main class="cash-order-main">
        <div class="np-section cmd-mb12">
          <label class="np-label">Adicionar produto direto</label>
          <input id="comandaQuickSearch" placeholder="Buscar produto para adicionar..." oninput="renderComandaQuickSearch(this.value)" ${locked?'disabled':''}>
          <div id="comandaQuickSearchResults" class="np-product-grid cmd-mt8" style="display:none"></div>
          <div class="cmd-mt10" id="comandaQuickCartWrap" style="display:none"></div>
        </div>
        <div class="comanda-history-panel cmd-painel"><div class="comanda-history-head"><b>Histórico da Comanda</b><span>Toque no lançamento para esconder ou mostrar os itens</span></div><div class="finance-grid cmd-flex"><table class="cmd-hist"><thead><tr><th class="cmd-qtd">Qtd</th><th>Item</th><th class="cmd-total">Valor</th><th>Entrega</th><th class="cmd-acoes"><span class="sr-only">Ações</span></th></tr></thead><tbody id="comandaAuditRows"></tbody></table></div></div>
        <div id="draftTotalWrap">${renderTotalWithService(0)}</div>
        <div id="comandaPartialWrap"></div>
      </main>
    </div>
    <div class="record-actions">
      <button class="op-btn" id="btnPrintComanda" onclick="imprimirComandaCompleta(${jsArg(s.id)})"><span class="icn">${ICN.printer}</span> Imprimir</button>
      <button class="op-btn primary" id="btnCloseComanda" ${locked?'disabled':''}>Pagamento</button>
    </div>
  </div></div>`;
  renderDraftItems(); renderComandaAuditHistory(); renderComandaQuickCart(); renderComandaPartials(s.id);
  let closingComanda = false;
  document.getElementById('btnCloseComanda').onclick = async ()=>{
    if(s.locked){ toast('Este pedido está bloqueado. Desbloqueie antes de fechar.'); return; }
    if(closingComanda) return; // duplo clique: não reenviar os mesmos itens pra cozinha
    const unsent = currentSaleDraft.items.filter(i=>!i.sent);
    // Local obrigatório (15/11): cada item pendente vai com o seu local, uma remessa por local.
    // Ligado, item sem local próprio faz perguntar (mesmo com mesa na comanda: o dono quer onde
    // entregar, não a mesa). Desligado, como antes: o local da comanda.
    const obrig = localEntregaObrigatorio();
    const semLocal = obrig ? unsent.filter(i=>!i.local) : [];
    if(semLocal.length){ pedirLocalDosPendentes(semLocal); return; }
    const porLocal = {};
    unsent.forEach(i=>{ const k = (obrig ? i.local : (i.local||s.local)) || ''; (porLocal[k]=porLocal[k]||[]).push(i); });
    const gravar = ()=>commitSaleChange(s.id, cur=>{ if(cur.status!=='open'||cur.canceled) return false; cur.items=mergeDraftItems(cur.items, currentSaleDraft.items).items; cur.total=saleTotal(cur.items); });
    if(unsent.length){
      closingComanda = true;
      try{
        // "Cozinha fechada" é perguntado uma vez só, não uma vez por remessa.
        if(!await confirmarCozinhaFechada(unsent, 'comanda')) return;
        for(const local of Object.keys(porLocal)){
          const grupo = porLocal[local];
          if(!await sendItemsToKitchen(s.id, grupo, who, 'comanda', local, { cozinhaConfirmada:true })) return;
          // Cada remessa enviada é gravada e sai na ficha antes da próxima: se uma falhar no meio,
          // as anteriores já ficaram na comanda e na estação (OP-04: estação "só imprime" fica sabendo).
          grupo.forEach(i=>i.sent=true);
          await gravar();
          const origem = currentUser.origem||'caixa', groups = {};
          grupo.forEach(i=>{ const key=i.estacao||itemStation(i); (groups[key]=groups[key]||[]).push(i); });
          const printJobs = Object.keys(groups).map(estacao=>{ const printer = resolvePrinterFor(estacao, origem); return { estacao, items:groups[estacao], printer: printer?printer.nome:null }; });
          printNovoPedidoTickets(person, member?member.code:'', local, printJobs, s.orderNumber, { perguntarFichas:true });
        }
      }finally{ closingComanda = false; }
    }
    const fresh = await gravar();
    if(!fresh) return;
    if(fresh.status!=='open'||fresh.canceled){ toast('Esta comanda já foi fechada ou cancelada em outro aparelho.'); closeComandaView(); renderAll(); return; }
    currentSaleDraft.items = JSON.parse(JSON.stringify(fresh.items)); // itens do garçom entram no total do pagamento
    openPaymentModal('comanda', s.id); // paga, finalizeSale -> renderAll volta para a lista
  };
}
// Local obrigatório (15/11): itens pendentes sem local próprio ao ir para o
// Pagamento. Pergunta um local, grava nesses itens e clica de novo em Pagamento.
function pedirLocalDosPendentes(itens){
  openModal('Local de entrega', `
    <p class="sub">${itens.map(i=>`${h(itemQtyLabel(i))} ${h(i.name)}`).join(', ')} ainda não foi(ram) para a cozinha. Escolha para onde vai.</p>
    <div class="field"><label class="np-label" for="pendLocalBusca">Local de entrega *</label>${localBuscaHtml('pendLocal', '')}</div>
    <div class="row"><button class="btn" onclick="closeModal()">Voltar</button><button class="btn btn-primary" id="pendLocalBtn">Enviar e ir para o pagamento</button></div>`);
  document.getElementById('pendLocalBtn').onclick = ()=>{
    const local = localEntregaLido('pendLocal'); if(local===null) return;
    itens.forEach(i=>{ i.local = local; });
    closeModal();
    const btn = document.getElementById('btnCloseComanda'); if(btn) btn.click();
  };
}
function saveComandaNote(saleId,value){const s=state.sales.find(x=>x.id===saleId);if(!s)return;s.notes=value.trim();save('sales');}
function saveComandaLocal(saleId,value){const s=state.sales.find(x=>x.id===saleId);if(!s)return;s.local=value;save('sales');renderAll();logAction('Local de entrega definido: '+(value||'balcão')+' — pedido #'+(s.orderNumber||saleId));}

let npCart = [];
let npSaleId = null;
/* Local de entrega obrigatório (pedido do dono, teste prático de 15/11): nenhum lançamento sai sem
   local escolhido, e o select começa sempre sem nada escolhido (nunca com a mesa da comanda). "Retirar no balcão" passa a ser uma opção explícita e a opção vazia vira só o
   aviso "Escolha o local de entrega" (desabilitada). Ajuste state.settings.localEntregaObrigatorio
   (ausente = ligado); desligado, volta a opção vazia de antes ("No balcão / retirar aqui"). */
const LOCAL_RETIRAR_BALCAO = 'Retirar no balcão';
function localEntregaObrigatorio(){ return !(state.settings && state.settings.localEntregaObrigatorio===false); }
function localEntregaOptionsHtml(selecionado){
  const sel = String(selecionado||''), obrig = localEntregaObrigatorio();
  const nomes = (state.locais||[]).filter(l=>l && !l.inativo).map(l=>l.nome).filter(n=>n && n!==LOCAL_RETIRAR_BALCAO);
  if(sel && (obrig ? sel!==LOCAL_RETIRAR_BALCAO : true) && !nomes.includes(sel)) nomes.unshift(sel); // local antigo que saiu da lista
  const op = (v, t)=>`<option value="${h(v)}" ${sel===v?'selected':''}>${h(t)}</option>`;
  return (obrig
    ? `<option value="" disabled ${sel?'':'selected'}>Escolha o local de entrega</option>${op(LOCAL_RETIRAR_BALCAO, LOCAL_RETIRAR_BALCAO)}`
    : `<option value="">— No balcão / retirar aqui —</option>`) + nomes.map(n=>op(n, n)).join('');
}
// 01/12 (pedido do dono): a Ficha (balcão) também pode dizer onde entregar. Opcional: sem escolha é retirar no
// balcão, como sempre foi. O local vai para a ficha impressa ("Pra onde"), para o Monitor e para a venda.
function fichaLocalHtml(){
  const nomes = (state.locais||[]).filter(l=>l && !l.inativo).map(l=>l.nome).filter(n=>n && n!==LOCAL_RETIRAR_BALCAO);
  if(!nomes.length) return '';
  // 10/12 (pedido do dono): vem em branco e se escolhe na lista, filtrando ao digitar (mesmo campo da comanda).
  const sel = String((currentSaleDraft && currentSaleDraft.local) || '');
  return `<div class="pdv-local"><label class="sr-only" for="pdvLocalBusca">Local de entrega</label>${localBuscaHtml('pdvLocal', sel, 'currentSaleDraft.local=this.value', 'Local de entrega: digite ou escolha')}</div>`;
}
/* Local com busca (02/12, pedido do dono): na comanda o local se digita e procura (sem acento, qualquer trecho).
   O select continua na página, escondido, com a escolha; quem lê o local não mudou. Texto sem escolha na lista não
   vale. Correção (02/12 noite): "mesa 1" acha a Mesa 01 (zero à esquerda, espaço e acento não contam), número inteiro
   vem antes de pedaço (12 antes de 212) e, quando o texto aponta um local só, ele já fica escolhido ao digitar. */
// 10/12 (dono): todo campo de mesa/local vem vazio e filtra ao digitar; aoMudar = código do onchange do select escondido.
function localBuscaHtml(id, selecionado, aoMudar, dica, desligado){
  const sel = String(selecionado||'');
  return `<div class="loc-busca"><input id="${id}Busca" ${desligado?'disabled':''} type="search" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${id}Lista" autocomplete="off" value="${h(sel)}" placeholder="${h(dica || (localEntregaObrigatorio() ? 'Digite para procurar o local' : 'No balcão / retirar aqui'))}"
    onfocus="this.select();localBuscaAbrir('${id}')" onclick="localBuscaAbrir('${id}')" oninput="localBuscaDigitar('${id}')" onkeydown="localBuscaTecla(event,'${id}')" onblur="localBuscaSair('${id}')">
    <div class="loc-lista" id="${id}Lista" role="listbox" hidden></div><select id="${id}" hidden data-avisado="${h(sel)}" ${aoMudar?`onchange="${aoMudar}"`:''}>${localEntregaOptionsHtml(sel)}</select></div>`;
}
function localBuscaPartes(id){ return { campo:document.getElementById(id+'Busca'), lista:document.getElementById(id+'Lista'), sel:document.getElementById(id) }; }
function localBuscaNorma(t){ return semAcento(t).replace(/\d+/g, n=>' '+n.replace(/^0+(?=\d)/,'')+' ').replace(/[^a-z0-9]+/g,' ').trim(); }
// 0 = nome igual; 1 = todas as palavras inteiras; 2 = trecho seguido; 3 = pedaços de palavra; null = não acha.
function localBuscaNota(nome, q){
  if(nome===q) return 0;
  const ns = nome.split(' '), qs = q.split(' ');
  if(qs.every(x=>ns.includes(x))) return 1;
  if((' '+nome).includes(' '+q)) return 2;
  return qs.every(x=>ns.some(n=>n.includes(x))) ? 3 : null;
}
function localBuscaAchados(id, tudo){
  const { campo, sel } = localBuscaPartes(id), q = tudo ? '' : localBuscaNorma(campo.value), ops = [...sel.options].filter(o=>!o.disabled);
  if(!q) return ops;
  return ops.map(o=>({ o, n:localBuscaNota(localBuscaNorma(o.text), q) })).filter(x=>x.n!==null).sort((a,b)=>a.n-b.n || a.o.index-b.o.index).map(x=>x.o);
}
// O local que o texto aponta sem dúvida: o de nome igual, o único com as palavras inteiras ou o único achado.
// Nome repetido no cadastro (duas "Mesa 33") conta como um só.
function localBuscaCerto(id){
  const { campo } = localBuscaPartes(id), q = localBuscaNorma(campo.value); if(!q) return null;
  const achados = localBuscaAchados(id, false).filter(o=>o.value).map(o=>({ o, n:localBuscaNota(localBuscaNorma(o.text), q) }));
  for(const max of [0, 1, 3]){
    const l = achados.filter(x=>x.n<=max); if(!l.length) continue;
    return new Set(l.map(x=>localBuscaNorma(x.o.text))).size===1 ? l[0].o : null;
  }
  return null;
}
// Abre inteira só com o local já escolhido ou com o campo vazio; com texto sem escolha, abre filtrada.
function localBuscaAbrir(id){ const { campo, sel } = localBuscaPartes(id); localBuscaMostrar(id, !campo.value.trim() || !!sel.value); }
function localBuscaMostrar(id, tudo){
  const { campo, lista, sel } = localBuscaPartes(id); if(!lista) return;
  const certo = tudo ? null : localBuscaCerto(id), achados = certo ? [certo] : localBuscaAchados(id, tudo);
  lista.innerHTML = achados.length ? achados.map((o,i)=>`<button type="button" role="option" tabindex="-1" id="${id}Op${i}" data-i="${o.index}" aria-selected="${o.selected && !!o.value}" onmousedown="event.preventDefault()" onclick="localBuscaEscolher('${id}',${o.index})">${h(o.text)}</button>`).join('') : '<p class="sub">Nenhum local com esse nome.</p>';
  lista.hidden = false; campo.setAttribute('aria-expanded','true');
  localBuscaMarcar(id, tudo ? achados.findIndex(o=>o.selected && o.value) : 0);
}
function localBuscaMarcar(id, i){
  const { campo, lista } = localBuscaPartes(id), bs = [...lista.querySelectorAll('button')];
  bs.forEach((b,n)=>b.classList.toggle('marcado', n===i));
  if(bs[i]){ campo.setAttribute('aria-activedescendant', bs[i].id); bs[i].scrollIntoView({ block:'nearest' }); } else campo.removeAttribute('aria-activedescendant');
}
function localBuscaFechar(id){ const { campo, lista } = localBuscaPartes(id); if(lista) lista.hidden = true; if(campo){ campo.setAttribute('aria-expanded','false'); campo.removeAttribute('aria-activedescendant'); } }
// O select escondido avisa quem ouve (Ficha grava no rascunho) quando a escolha muda.
// Avisa só quando muda em relação ao último aviso (data-avisado começa com o valor da tela).
function localBuscaPor(sel, v){ sel.value = v; v = sel.value; if((sel.dataset.avisado||'')===v) return; sel.dataset.avisado = v; sel.dispatchEvent(new Event('change')); }
function localBuscaEscolher(id, indice){
  const { campo, sel } = localBuscaPartes(id), o = sel.options[indice]; if(!o) return;
  localBuscaPor(sel, o.value); campo.value = o.value; localBuscaFechar(id);
}
// Digitando só marca o select (sem avisar): quem grava ao mudar (Mesa / Local da comanda) redesenharia a tela no meio da digitação.
// Grava ao tocar na lista ou ao sair do campo (localBuscaSair).
function localBuscaDigitar(id){ const c = localBuscaCerto(id); localBuscaPartes(id).sel.value = c ? c.value : ''; localBuscaMostrar(id, false); }
function localBuscaTecla(ev, id){
  const { campo, lista } = localBuscaPartes(id), bs = [...lista.querySelectorAll('button')];
  const i = bs.findIndex(b=>b.classList.contains('marcado'));
  if(ev.key==='ArrowDown' || ev.key==='ArrowUp'){
    ev.preventDefault();
    if(lista.hidden){ localBuscaMostrar(id, true); localBuscaMarcar(id, 0); return; }
    localBuscaMarcar(id, Math.max(0, Math.min(bs.length-1, i+(ev.key==='ArrowDown'?1:-1))));
  } else if(ev.key==='Enter' && !lista.hidden){
    ev.preventDefault(); if(bs[i]) localBuscaEscolher(id, Number(bs[i].dataset.i));
  } else if(ev.key==='Escape' && !lista.hidden){ ev.preventDefault(); ev.stopPropagation(); localBuscaFechar(id); }
}
function localBuscaSair(id){
  const { campo, sel } = localBuscaPartes(id); if(!campo) return;
  // A lista dos diálogos pequenos ocupa espaço: fecha um pouco depois, para o botão não sair de baixo do toque.
  setTimeout(()=>{ if(document.activeElement!==campo && campo.isConnected) localBuscaFechar(id); }, 250);
  const certo = localBuscaCerto(id);
  if(certo && campo.value.trim()){ localBuscaPor(sel, certo.value); campo.value = certo.value; }
  else if(!campo.value.trim()) localBuscaPor(sel, ''); // campo apagado = sem local
}
// Lê o local do select; com o ajuste ligado e nada escolhido avisa, foca e devolve null.
function localEntregaLido(selectId){
  const el = document.getElementById(selectId), v = el ? String(el.value||'') : '';
  const busca = document.getElementById(selectId+'Busca'), digitado = !v && busca && busca.value.trim(); // texto sem escolha na lista
  if(!v && (localEntregaObrigatorio() || digitado)){ toast(digitado ? (localBuscaAchados(selectId, false).length ? 'Há mais de um local com esse nome. Toque no certo na lista.' : 'Nenhum local com esse nome. Confira o que foi digitado.') : 'Escolha o local de entrega.'); if(busca||el) (busca||el).focus(); return null; }
  return v;
}
// Cliente avulso no clube (15/11): sem comanda. npAvulso guarda o nome; o Novo pedido monta o carrinho
// e o local, e "Ir para o pagamento" leva ao Pagamento do balcão (confirmNovoPedidoAvulso).
let npAvulso = null;
const AVULSO_CANCELADO = 'Pedido de cliente avulso cancelado: nada foi enviado.';
function openNovoPedidoModal(saleId, avulsoNome){
  const s = avulsoNome ? { id:null, memberId:null, customerName:avulsoNome, local:'', items:[] } : state.sales.find(x=>x.id===saleId); if(!s) return;
  npCart = []; levarJunto.np=false;
  npSaleId = avulsoNome ? null : saleId;
  npAvulso = avulsoNome || null;
  const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
  const requesterOptions = member
    ? `<option value="">— Selecione —</option><option value="holder:${member.id}" ${memberBlockedByDebt(member)?'disabled':''}>Titular — ${h(member.name)}${memberBlockedByDebt(member)?' (bloqueado — deve '+fmt(member.debt)+')':''}</option>${(member.dependents||[]).map(d=>`<option value="dependent:${d.id}" ${d.canOrder===false||memberBlockedByDebt(member)?'disabled':''}>Dependente — ${h(d.name)}${d.canOrder===false?' (bloqueado)':memberBlockedByDebt(member)?' (bloqueado — cota com pendência)':''}</option>`).join('')}`
    : `<option value="guest">${h(s.customerName||'Cliente avulso')}</option>`;
  const requesterSection = member ? `
    <div class="np-section np-e2">
      <label class="np-label">Quem está pedindo *</label>
      <select id="npRequester">${requesterOptions}</select>
      <p id="npRequesterWarn" class="sub cmd-erro" style="display:none">Esta pessoa está bloqueada para consumir nesta cota.</p>
      ${memberBlockedByDebt(member)?`<button class="btn btn-sm cmd-mt6" onclick="openWhatsAppCollection(${jsArg(member.id)})">📱 &nbsp; Cobrar via WhatsApp</button>${currentUser&&(currentUser.role==='admin'||sessionIsOwner)?` <button class="btn btn-sm cmd-mt6" onclick="releaseMemberDebtBlock(${jsArg(member.id)},${jsArg(saleId)})">🔓 &nbsp; Liberar (administrador)</button>`:''}`:''}
    </div>` : `<select id="npRequester" style="display:none">${requesterOptions}</select>`;
  // Novo Pedido em duas colunas (pedido do dono, 09/10): cardápio à esquerda com cartões legíveis.
  // 02/12 (modelo 5 do dono): à direita, duas etapas. 1 = itens, com a altura toda; 2 = quem pede, local e
  // observação, com o Confirmar (npIrEtapa; o data-etapa do .np-layout decide o que aparece).
  openModal('Novo Pedido — '+(member?member.name+(member.code?' · Cota '+member.code:''):(s.customerName||'Cliente avulso')), `
    <div class="np-layout" data-etapa="1">
      <section class="np-menu">
        <div class="np-search-row"><input id="npProductSearch" type="search" placeholder="Buscar produto pelo nome..." oninput="renderNpProductGrid(this.value)" autocomplete="off"><span class="sub" id="npResultCount"></span></div>
        <div class="np-cat-tabs" id="npCatTabs"></div>
        <div class="cat-blocos-area" id="npBlocos"></div>
        <div id="npProductGrid" class="np-product-grid np-menu-grid"></div>
      </section>
      <aside class="np-side">
        <div class="np-etapas"><button type="button" data-e="1" onclick="npIrEtapa(1)">1 · Itens <span id="npItemCount"></span></button><button type="button" data-e="2" onclick="npIrEtapa(2)">2 · Entrega</button></div>
        ${requesterSection}
        <div class="np-section np-e2">
          <label class="np-label" for="npLocalBusca">Local de entrega</label>${localBuscaHtml('npLocal', localEntregaObrigatorio() ? '' : s.local)}
          <div class="np-origin-badge" title="Origem deste pedido">${h(origemLabel(currentUser.origem)||'Caixa')} · ${h(currentUser.name)}</div>
        </div>
        <div class="np-section np-e2">
          <label class="np-label" for="npObs">Observação do pedido</label><input id="npObs" maxlength="200" placeholder="Ex.: sem cebola, ponto da carne..." autocomplete="off">
        </div>${npAvulso ? '' : npFichasHtml()}
        <div class="np-section np-cart np-e1">
          <div id="npCartList"></div>
        </div>
        <div class="np-side-foot">
          <div class="np-total"><span>Total</span><span class="mono" id="npCartTotal">R$ 0,00</span></div>
          <div class="np-actions np-e1"><button class="btn" onclick="closeModal()${npAvulso ? '' : `;openComanda(${jsArg(saleId)},true)`}">Cancelar</button><button class="btn btn-primary" id="npContinuarBtn" onclick="npIrEtapa(2)">Continuar para a entrega</button></div>
          <div class="np-actions np-e2"><button class="btn" onclick="npIrEtapa(1)"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Itens</button><button class="btn btn-primary" id="npConfirmBtn">${npAvulso ? 'Ir para o pagamento' : 'Confirmar e imprimir'}</button>${fichaModoHtml()}</div>
        </div>
      </aside>
    </div>
  `, true);
  const modal = document.querySelector('#modalRoot .modal'); modal.classList.add('record-modal','np-modal');
  npCategory = ''; // 26/11 (opção A do dono): abre sempre nos blocos de categoria; "Já pedidos" é o primeiro bloco
  renderNpCatTabs(); renderNpProductGrid(''); renderNpCart();
  // Cota bloqueada: abre na Entrega, onde estão o aviso e os botões de cobrar e liberar, antes de montar o pedido.
  npMostraEtapa(member && memberBlockedByDebt(member) ? 2 : 1);
  setTimeout(()=>{ const q=document.getElementById('npProductSearch'); if(q && window.matchMedia && matchMedia('(pointer:fine)').matches) q.focus(); }, 50);
  document.getElementById('npRequester').onchange = (e)=>{
    const opt = e.target.selectedOptions[0];
    document.getElementById('npRequesterWarn').style.display = opt&&opt.disabled ? 'block':'none';
  };
  if(npAvulso){
    document.getElementById('npConfirmBtn').onclick = ()=>confirmNovoPedidoAvulso();
    document.getElementById('modalRoot').dataset.avulsoPendente = 'true'; // fechar = cancelar (closeModal)
    return;
  }
  document.getElementById('npConfirmBtn').onclick = ()=>confirmNovoPedidoModal(saleId);
}
function npMostraEtapa(n){
  const l = document.querySelector('.np-layout'); if(!l) return;
  l.dataset.etapa = n;
  l.querySelectorAll('.np-etapas button').forEach(b=>{ if(Number(b.dataset.e)===n) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current'); });
}
function npIrEtapa(n){
  if(n===2 && !npCart.length){ toast('Adicione ao menos um produto.'); return; }
  npMostraEtapa(n);
  if(n!==2) return;
  const q = document.getElementById('npRequester'), alvo = q && q.style.display!=='none' && !q.value ? q : document.getElementById('npLocalBusca');
  if(alvo) alvo.focus();
}
// Avulso (15/11): nada vai para a cozinha nem é gravado aqui. O Pagamento (modo balcão) envia os itens
// com a ficha e fecha a venda pelo finalizeSale (close_sale, conferido no servidor). Fechar o Pagamento
// sem pagar cancela o pedido (closeModal, avulsoPendente).
function confirmNovoPedidoAvulso(){
  const nome = npAvulso; if(!nome) return;
  if(!npCart.length){ toast('Adicione ao menos um produto.'); return; }
  const local = localEntregaLido('npLocal'); if(local===null) return;
  const items = npCart.map(i=>({...i, lineId:uid(), sent:false, addedAt:new Date().toISOString(), addedBy:currentUser.name, local, requesterId:null, requesterName:nome, requesterType:'avulso'}));
  applyLevarJunto(items, levarJunto.np);
  applyObsPedido(items, document.getElementById('npObs')?.value);
  delete document.getElementById('modalRoot').dataset.avulsoPendente; // o Pagamento substitui o Novo pedido sem descartar o rascunho novo
  currentSaleDraft = { items, memberId:null, customerName:nome, notes:'', type:'balcao', local, avulsoNp:true };
  logAction('Pedido de cliente avulso '+nome+(local?' — local: '+local:'')+' indo para o pagamento');
  openPaymentModal('balcao');
  document.getElementById('modalRoot').dataset.avulsoPendente = 'true';
}
let npCategory = '';
/* Pedido do dono (05/11), igual à Ficha: com 45 categorias as abas tomavam a janela e os produtos
   ficavam espremidos. Com uma aba escolhida (categoria ou "Já pedidos"), a barra mostra só ela e o
   botão de voltar para todas. */
// 26/11 (maquete aprovada, opção A do dono): sem aba escolhida aparecem os blocos de categoria (como no app
// do garçom), com "Já pedidos" primeiro quando a comanda já tem itens; com uma escolhida, a barra mostra
// "‹ Categorias" e o nome. '__todos' = Todos os produtos.
function npCategorias(){ return [...new Set(state.products.filter(p=>p.active!==false).map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')); }
function renderNpCatTabs(){
  const el = document.getElementById('npCatTabs'); if(!el) return;
  const cats = npCategorias();
  const hist = npHistoryProducts().length;
  if(npCategory==='__hist' && !hist) npCategory = '';
  if(npCategory && npCategory!=='__hist' && npCategory!=='__todos' && !cats.includes(npCategory)) npCategory = '';
  el.classList.toggle('np-cat-chosen', !!npCategory);
  const blocos = document.getElementById('npBlocos');
  if(npCategory){
    const nome = npCategory==='__hist' ? 'Já pedidos <b>'+hist+'</b>' : npCategory==='__todos' ? 'Todos os produtos' : h(npCategory);
    el.innerHTML = `<button class="np-cat-tab np-cat-back" onclick="npSetCategory('')"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Categorias</button><span class="np-cat-current">${nome}</span>`;
    if(blocos) blocos.innerHTML = '';
    return;
  }
  el.innerHTML = '';
  if(blocos){
    const ativos = state.products.filter(p=>p.active!==false);
    const histBloco = hist ? `<button type="button" class="cat-bloco cat-hist" onclick="npSetCategory('__hist')"><span class="cb-nome">Já pedidos</span><small>${hist===1?'1 item':hist+' itens'} desta comanda</small></button>` : '';
    blocos.innerHTML = cats.length ? blocosCategoriasHtml(cats, c=>ativos.filter(p=>p.category===c).length, 'npSetCategory', histBloco) : '';
  }
}
function npSetCategory(c){
  const antes = npCategory;
  npCategory = c||'';
  renderNpCatTabs();
  const q = document.getElementById('npProductSearch');
  renderNpProductGrid(q ? q.value : '');
  const grid = document.getElementById('npProductGrid'); if(grid) grid.scrollTop = 0;
  const bar = document.getElementById('npCatTabs');
  const alvo = npCategory ? bar && bar.querySelector('.np-cat-back') : (antes && document.querySelector('#npBlocos .cat-bloco'));
  if(alvo) alvo.focus();
}
function renderNpProductGrid(q){
  const el = document.getElementById('npProductGrid'); if(!el) return;
  const query = String(q||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  // 26/11: sem aba e sem busca, só os blocos (#npBlocos). Buscar procura no cardápio todo; sem busca, vale a aba.
  const blocos = !npCategory && !query.trim() && npCategorias().length>0;
  const area = document.getElementById('npBlocos'); if(area) area.style.display = blocos ? '' : 'none';
  el.style.display = blocos ? 'none' : '';
  el.classList.toggle('na-categoria', !!npCategory && npCategory!=='__todos' && npCategory!=='__hist' && !query.trim());
  const countEl = document.getElementById('npResultCount');
  if(blocos){ el.innerHTML = ''; if(countEl) countEl.textContent = ''; return; }
  let list = npCategory==='__hist' && !query ? npHistoryProducts() : state.products.filter(p=>p.active!==false && p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(query));
  if(!query && npCategory && npCategory!=='__hist' && npCategory!=='__todos') list = list.filter(p=>p.category===npCategory);
  if(countEl) countEl.textContent = list.length+' produto'+(list.length===1?'':'s');
  el.innerHTML = list.length ? list.map(p=>{
    const av = productAvailable(p); const out = av!==Infinity && av<=0;
    const inCart = cartProductQty(npCart,p.id);
    return `<button class="btn np-prod-btn ${inCart?'has-qty':''}" ${out?'disabled':''} title="${h(p.name)}" onclick="npCartAdd(${jsArg(p.id)})">${inCart?`<span class="np-qty-badge">${inCart}</span>`:''}<span class="np-prod-name">${h(p.name)}</span>${p.category?`<span class="np-prod-cat">${h(p.category)}</span>`:''}<span class="mono np-prod-price">${productSalePriceLabel(p,'mobile')}</span></button>`;
  }).join('') : '<p class="np-empty">Nenhum produto encontrado.</p>';
}
/* Carrinhos de comanda (npCart, comandaQuickCart) e do garçom (gcCart): linha de produto com tamanho/opções
   leva name/price/basePrice/customization/customizationSignature; só soma com linha do mesmo produto E da
   mesma assinatura. Produto sem escolha segue como antes (assinatura ''). choice = resultado do buildCustomization. */
function cartLineSignature(line){ return (line&&line.customizationSignature)||''; }
function cartAddLine(cart, product, choice, qty, copos){
  const n = qty||1, sig = choice ? customizationSignature(choice.customization) : '';
  const existing = cart.find(i=>i.productId===product.id && cartLineSignature(i)===sig);
  if(existing){ existing.qty += n; return existing; }
  const line = choice
    ? {productId:product.id, name:choice.name, price:Number(choice.price)||0, basePrice:Number(choice.basePrice)||0, customization:choice.customization, customizationSignature:sig, notes:choice.customization.summary||'', qty:n, estacao:product.estacao||'cozinha', copos:productAsksCopos(product)?(copos||0):undefined}
    : {productId:product.id, name:product.name, price:product.price, qty:n, estacao:product.estacao||'cozinha', copos:productAsksCopos(product)?(copos||0):undefined};
  cart.push(line);
  return line;
}
// Selo de quantidade do botão do produto: soma todas as linhas dele (tamanhos/opções diferentes).
function cartProductQty(cart, productId){ return cart.filter(i=>i.productId===productId).reduce((a,i)=>a+i.qty,0); }
// Linhas de opção sob o nome do item no carrinho (já escapadas).
// 15/11 (pedido 3): escolha que vai junto do nome (itemNomeTela, impressao/ficha.js) sai daqui.
function cartLineOptionsHtml(line, style){
  const ls = itemExtrasTela(line);
  return ls.length ? `<small style="${style}">${ls.map(h).join('<br>')}</small>` : '';
}
// Adiciona ao carrinho: abre a escolha (canal 'mobile') se o produto pede tamanho/opções; senão soma direto.
function cartAddProduct(cart, productId, afterAdd){
  const p = state.products.find(x=>x.id===productId); if(!p) return;
  if(productAvailable(p)<=0){ toast('Sem estoque de insumos para este produto.'); return; }
  // Venda por peso, 05/11: uma linha por peça (weighedLine, já com estacao 'nenhuma'), nunca soma.
  // O estoque confere o carrinho todo mais as peças novas (a janela só conta as peças dela).
  if(isWeighedProduct(p)){
    openWeightChoice(productId, lines=>{
      if(!canFulfillItems(cart.filter(i=>!i.sent).concat(lines))){ toast('Estoque insuficiente para estas peças.'); return; }
      lines.forEach(l=>cart.push(l));
      afterAdd();
    });
    return;
  }
  if(!productOpensItemChoice(p)){ cartAddLine(cart, p, null); afterAdd(); return; }
  openItemChoice(productId, 'mobile', choice=>{ cartAddLine(cart, p, choice); afterAdd(); });
}
// Refaz as escolhas de um item antigo com o preço atual. Devolve {choice} (choice null = produto sem escolha)
// ou null quando o item não pode ser repetido (tamanho/opção sumiu ou pausou, produto agora exige escolha).
function rebuildRepeatChoice(item, product){
  const c = item && item.customization;
  if(c && c.v===2){
    const r = rebuildCustomization({product, complementos:state.complementos, oldCustomization:c, channel:'mobile'});
    return r ? {choice:r} : null;
  }
  // Produto de grade nunca cai no product.price (menor tamanho).
  if(productNeedsChoice(product, state.complementos)) return null;
  return {choice:null};
}
function npCartAdd(productId){
  cartAddProduct(npCart, productId, ()=>{
    npMostraEtapa(1); // lançou (ou bipou) com a Entrega aberta: volta aos itens, para ver o que entrou
    renderNpCart();
    renderNpProductGrid(document.getElementById('npProductSearch')?.value||'');
    renderNpHistoryGrid();
  });
}
// 01/12: editar o item do carrinho (tamanho, opções, observação) antes de enviar. Mesmas escolhas de outra linha do
// mesmo produto = as duas linhas viram uma (soma a quantidade). Peça pesada não edita (tira e pesa de novo).
function cartEditLine(cart, idx, depois){
  const it = cart[idx]; if(!it) return;
  if(it.weight){ toast('Item por peso: tire e pese de novo.'); return; }
  const p = (state.products||[]).find(x=>x.id===it.productId);
  if(!p){ toast('Este produto não está mais no cadastro.'); return; }
  openItemChoice(p.id, 'mobile', choice=>{
    const atual = cart.indexOf(it); if(atual<0) return;
    const sig = customizationSignature(choice.customization);
    const outra = cart.find((x,i)=>i!==atual && x.productId===p.id && cartLineSignature(x)===sig && !x.weight);
    if(outra){ outra.qty += it.qty; if(it.copos!=null && outra.copos!=null) outra.copos = (Number(outra.copos)||0)+(Number(it.copos)||0); cart.splice(atual,1); }
    else Object.assign(it, { name:choice.name, price:Number(choice.price)||0, basePrice:Number(choice.basePrice)||0, customization:choice.customization, customizationSignature:sig, notes:choice.customization.summary||'' });
    depois();
    toast('Item alterado.');
  }, (it.customization && it.customization.v===2) ? it.customization : { v:2, sizeId:null, groups:[], observationIds:[], observations:[], notes:'' });
}
function npCartEdit(idx){ cartEditLine(npCart, idx, ()=>{ renderNpCart(); renderNpProductGrid(document.getElementById('npProductSearch')?.value||''); }); }
function quickCartEdit(idx){ cartEditLine(comandaQuickCart, idx, ()=>{ renderComandaQuickSearch(document.getElementById('comandaQuickSearch')?.value||''); renderComandaQuickCart(); }); }
function npCartChangeQty(idx,delta){
  const it = npCart[idx]; if(!it) return;
  if(it.weight){ if(delta>0) return; delta=-it.qty; } // venda por peso, 05/11: peça não aumenta; − tira
  it.qty+=delta; if(it.qty<=0) npCart.splice(idx,1);
  renderNpCart();
  renderNpProductGrid(document.getElementById('npProductSearch')?.value||'');
  renderNpHistoryGrid();
}
function npCartChangeCopos(idx,delta){
  const it = npCart[idx]; if(!it) return;
  it.copos = Math.max(0, (it.copos||0)+delta);
  renderNpCart();
}
// Produtos já pedidos nesta comanda (o mais recente primeiro): aba "Já pedidos" do Novo Pedido.
function npHistoryProducts(){
  const s = state.sales.find(x=>x.id===npSaleId);
  const history = s ? s.items||[] : [];
  const seen = new Set(), out = [];
  for(let i=history.length-1;i>=0;i--){ const pid=history[i].productId; if(pid&&!seen.has(pid)){ seen.add(pid); const p=state.products.find(x=>x.id===pid); if(p&&p.active!==false) out.push(p); } }
  return out;
}
function renderNpHistoryGrid(){
  const el = document.getElementById('npHistoryGrid'), section = document.getElementById('npHistorySection');
  if(!el||!section) return;
  const s = state.sales.find(x=>x.id===npSaleId);
  const history = s ? s.items||[] : [];
  const seen = new Set(), uniqueIds = [];
  for(let i=history.length-1;i>=0;i--){ const pid=history[i].productId; if(pid&&!seen.has(pid)){ seen.add(pid); uniqueIds.push(pid); } }
  const list = uniqueIds.map(pid=>state.products.find(p=>p.id===pid)).filter(p=>p&&p.active!==false);
  section.style.display = list.length ? '' : 'none';
  el.innerHTML = list.map(p=>{
    const av = productAvailable(p); const out = av!==Infinity && av<=0;
    const inCart = cartProductQty(npCart,p.id);
    return `<button class="btn np-prod-btn ${inCart?'has-qty':''}" ${out?'disabled':''} onclick="npCartAdd(${jsArg(p.id)})">${inCart?`<span class="np-qty-badge">${inCart}</span>`:''}<span class="np-prod-name">${h(p.name)}</span><span class="mono np-prod-price">${productSalePriceLabel(p,'mobile')}</span></button>`;
  }).join('');
}
function renderNpCart(){
  const el = document.getElementById('npCartList'); if(!el) return;
  el.innerHTML = npCart.length ? npCart.map((i,idx)=>`
    <div class="np-line">
      ${i.weight?`<div class="qty-ctrl"><button type="button" onclick="npCartChangeQty(${idx},-1)" aria-label="Tirar peça"><span class="b-ic" aria-hidden="true">${ICN.x}</span></button><span class="mono">${fmtKg(i.weight.kg)}</span></div>`
      :`<div class="qty-ctrl"><button type="button" onclick="npCartChangeQty(${idx},-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button><span class="mono">${i.qty}</span><button type="button" onclick="npCartChangeQty(${idx},1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button></div>`}
      <span class="np-line-name">${h(itemNomeTela(i))}${cartLineOptionsHtml(i,'display:block;font-weight:400;color:var(--c-text-3)')}<small>${i.weight?h(i.notes||''):fmt(i.price)+' cada'}</small></span>
      ${i.weight?'<span></span>':`<button type="button" class="np-editar" onclick="npCartEdit(${idx})" aria-label="Editar ${h(itemNomeTela(i))}" title="Editar"><span class="b-ic" aria-hidden="true">${ICN.pencil}</span></button>`}
      <span class="mono np-line-sub">${fmt(i.price*i.qty)}</span>
      ${i.copos!=null?`<div class="np-line-copos"><span class="sub">Copos</span><div class="qty-ctrl"><button type="button" onclick="npCartChangeCopos(${idx},-1)" aria-label="Menos copos"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button><span class="mono">${i.copos||0}</span><button type="button" onclick="npCartChangeCopos(${idx},1)" aria-label="Mais copos"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button></div></div>`:''}
    </div>`).join('') + levarJuntoBox(npCart,'np') : '<p class="np-empty">Toque nos produtos à esquerda para adicionar.</p>';
  const totEl = document.getElementById('npCartTotal'); if(totEl) totEl.textContent = fmt(npCart.reduce((a,i)=>a+i.price*i.qty,0));
  const countEl = document.getElementById('npItemCount'); if(countEl){ const n=npCart.reduce((a,i)=>a+i.qty,0); countEl.textContent = n?'('+n+')':''; }
}
async function confirmNovoPedidoModal(saleId){
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(!comandaAcceptsOrders(s)) return;
  const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
  const reqValue = document.getElementById('npRequester').value;
  if(!reqValue){ toast('Selecione quem está pedindo.'); return; }
  let requester;
  if(reqValue==='guest') requester={id:null,name:s.customerName||'Cliente avulso',type:'avulso',canOrder:true};
  else if(reqValue.startsWith('holder:')) requester={id:member.id,name:member.name,type:'titular',canOrder:true};
  else { const depId=reqValue.split(':')[1], dep=(member.dependents||[]).find(d=>d.id===depId); requester={id:dep&&dep.id,name:dep&&dep.name||'Dependente',type:'dependente',canOrder:!!dep&&dep.canOrder!==false}; }
  if(!requester.canOrder){ toast('Esta pessoa está bloqueada para consumir nesta cota.'); return; }
  if(!npCart.length){ toast('Adicione ao menos um produto.'); return; }
  const local = localEntregaLido('npLocal'); if(local===null) return;
  const origem = currentUser.origem||'caixa';
  const who = requester.name;
  const items = npCart.map(i=>({...i, lineId:uid(), sent:false, addedAt:new Date().toISOString(), addedBy:currentUser.name, local:local||s.local||'', requesterId:requester.id, requesterName:who, requesterType:requester.type}));
  applyLevarJunto(items, levarJunto.np);
  applyObsPedido(items, document.getElementById('npObs')?.value);
  if(!await sendItemsToKitchen(saleId, items, who, 'comanda', local)) return;
  items.forEach(i=>i.sent=true);
  await commitSaleChange(s.id, cur=>{ cur.items=[...(cur.items||[]), ...items]; cur.total=saleTotal(cur.items); });
  const groups = {};
  items.forEach(i=>{ const key=i.estacao||'cozinha'; (groups[key]=groups[key]||[]).push(i); });
  const printJobs = Object.keys(groups).map(estacao=>{
    const printer = resolvePrinterFor(estacao, origem);
    return { estacao, items:groups[estacao], printer: printer?printer.nome:null };
  });
  logAction('Pedido registrado para '+who+(local?' — local: '+local:'')+' — origem: '+origemLabel(origem));
  printNovoPedidoTickets(who, member?member.code:'', local, printJobs, s.orderNumber, { fichaModo: fichaPorUnidade() ? 'unidade' : 'junto' }); // 03/12: escolha à vista na tela
  // UX lote 3 (06/11): "enviado para a cozinha" aparecia junto com "Estação Bar sem impressora".
  // A confirmação diz só o que é certo; para onde cada ficha foi, quem diz é o aviso da impressão.
  toast('Pedido confirmado.');
  closeModal(); if(activeView==='mesas') renderAll(); else { openComanda(saleId, true); renderComandas(); } // 16/12: pedido lançado pelo mapa de mesas fica no mapa
  if(typeof dcVoltarDoNovoPedido==='function') dcVoltarDoNovoPedido(saleId); // 04/12: veio do Dividir por produto
}
/* Ficha por unidade (01/12, pedido do dono): caixa e administrador escolhem, ao lado do botão de enviar, se o pedido
   sai numa ficha só ("Tudo junto", padrão) ou uma ficha para cada unidade (10 cervejas = 10 fichas). A escolha fica
   guardada neste aparelho. Garçom e os outros perfis seguem com tudo junto. */
const FICHA_MODO_KEY = 'commandah:fichaModo';
function fichaModoPermitido(){ return !!currentUser && (currentUser.role==='caixa' || (typeof isAdminUser==='function' && isAdminUser())); }
function fichaPorUnidade(){ if(!fichaModoPermitido()) return false; try{ return localStorage.getItem(FICHA_MODO_KEY)==='unidade'; }catch(e){ return false; } }
function setFichaModo(v){ try{ localStorage.setItem(FICHA_MODO_KEY, v==='unidade' ? 'unidade' : 'junto'); }catch(e){} document.querySelectorAll('.ficha-modo select').forEach(sel=>{ sel.value = v==='unidade' ? 'unidade' : 'junto'; }); npFichasMarcar(); }
/* 03/12 (pedido do dono, "quero escolher sempre"): no Novo pedido da comanda a escolha fica à vista na etapa Entrega,
   sem a janela. "Uma por item" = uma ficha para cada item (mesmo 1 de cada) e uma por unidade (3 cervejas = 3 fichas).
   Lembrada neste aparelho; caixa e administrador. Ficha e adição rápida continuam com a janela (perguntarModoFichas). */
function npFichasHtml(){
  if(!fichaModoPermitido()) return '';
  const u = fichaPorUnidade(), b = (modo, txt, on) => `<button type="button" role="radio" data-modo="${modo}" aria-checked="${on}" class="${on?'active':''}" onclick="setFichaModo('${modo}')">${txt}</button>`;
  return `<div class="np-section np-e2 np-fichas"><span class="np-label" id="npFichasRot">Fichas</span><div class="seg-toggle" role="radiogroup" aria-labelledby="npFichasRot">${b('junto','Tudo junto',!u)}${b('unidade','Uma por item',u)}</div></div>`;
}
function npFichasMarcar(){ const u = fichaPorUnidade(); document.querySelectorAll('.np-fichas [data-modo]').forEach(x=>{ const on = (x.dataset.modo==='unidade')===u; x.classList.toggle('active', on); x.setAttribute('aria-checked', on?'true':'false'); }); }
function fichaModoHtml(){
  return ''; // 01/12 (dono): virou janela na hora de enviar (perguntarModoFichas); o seletor saiu da tela
  if(!fichaModoPermitido()) return '';
  const u = fichaPorUnidade();
  return `<label class="ficha-modo">Fichas <select onchange="setFichaModo(this.value)" aria-label="Como imprimir as fichas"><option value="junto" ${u?'':'selected'}>Tudo junto</option><option value="unidade" ${u?'selected':''}>Uma por item</option></select></label>`;
}
// Uma ficha por unidade: cada linha com quantidade inteira vira N fichas de 1 (copos dividem só quando dá certo).
function fichasPorUnidade(jobs){
  const out = [];
  jobs.forEach(job=>(job.items||[]).forEach(it=>{
    const n = Math.floor(Number(it.qty)||0);
    if(n<=1 || n!==Number(it.qty) || n>100){ out.push({ ...job, items:[it] }); return; }
    for(let k=0; k<n; k++) out.push({ ...job, items:[{ ...it, qty:1, ...(it.copos!=null && it.copos!=='' ? { copos: (Number(it.copos)%n===0 ? Number(it.copos)/n : (k===0 ? it.copos : '')) } : {}) }] });
  }));
  return out;
}
// 01/12 (dono): "a opção de imprimir tudo ou item por item poderia ser um popup". Na hora de enviar, caixa e
// administrador escolhem numa janela — só quando há item com mais de uma unidade. A resposta vale por 20 s (o envio
// por local manda várias remessas seguidas e pergunta uma vez só). Cardápio digital e app do garçom não perguntam.
let fichaModoResposta = { valor:false, ate:0 };
async function perguntarModoFichas(jobs){
  if(!fichaModoPermitido()) return false;
  const temVarias = jobs.some(j=>(j.items||[]).some(i=>Math.floor(Number(i.qty)||0)>1 && Math.floor(Number(i.qty))===Number(i.qty)));
  if(!temVarias) return false;
  if(Date.now() < fichaModoResposta.ate) return fichaModoResposta.valor;
  const umaPorItem = await askConfirm({ title:'Como imprimir as fichas?', message:'O pedido tem itens com mais de uma unidade (ex.: 10 cervejas).', confirmLabel:'Uma ficha por item', cancelLabel:'Tudo junto numa ficha', danger:false });
  fichaModoResposta = { valor:!!umaPorItem, ate:Date.now()+20000 };
  return !!umaPorItem;
}
// 03/12 (pedido do dono): "quando for um administrador que estiver logado, sempre perguntar se ele quer imprimir ou
// não". Só para as fichas do pedido (reimprimir é escolha dele). O pedido entra na comanda e na tela da cozinha igual. A resposta
// vale por 20 s, como a das fichas: o envio por local manda várias remessas seguidas e pergunta uma vez só.
let adminImprimirResposta = { valor:true, ate:0 };
async function adminQuerImprimir(){
  if(!(typeof isAdminUser==='function' && isAdminUser())) return true;
  if(Date.now() < adminImprimirResposta.ate) return adminImprimirResposta.valor;
  const sim = await askConfirm({ title:'Imprimir as fichas?', message:'O pedido já está lançado. Escolha se as fichas saem na impressora (estação que só imprime, como o bar, fica sem ficha).', confirmLabel:'Imprimir', cancelLabel:'Não imprimir', danger:false });
  adminImprimirResposta = { valor:!!sim, ate:Date.now()+20000 };
  if(!sim) toast('Pedido lançado sem imprimir.');
  return !!sim;
}
// 02/12 (pedido do dono): colaborador marcado para não imprimir só lança; o pedido vai para a tela da cozinha igual.
function usuarioSemImpressao(){ return !!(currentUser && currentUser.semImpressao===true); }
function avisarSemImpressao(){ toast('Este usuário não imprime. Ele só lança pedidos.'); }
async function printNovoPedidoTickets(who, cota, local, printJobs, orderNumber, opts){
  if(usuarioSemImpressao() && !(opts && opts.doCardapio)) return; // pedido do cardápio digital não é dele: imprime
  // Venda por peso, 05/11: peça pesada não imprime ficha de preparo (a linha leva estacao 'nenhuma',
  // que sairia no bar). Trava única para Ficha, Novo pedido, adição rápida e fechar comanda.
  let jobsToPrint = printJobs.map(job=>({...job, items:(job.items||[]).filter(i=>!i.weight)})).filter(job=>job.items.length && saidaTemImpressao(job.estacao));
  if(jobsToPrint.length && !(opts && opts.doCardapio) && !await adminQuerImprimir()) return; // 03/12: administrador escolhe se imprime
  // t-ctef-imprimir (10/12, dono): ficha na maquininha sai sempre uma por unidade (o cliente retira um produto de cada vez).
  const naMaquininha = !(opts && opts.doCardapio) && typeof fichasNaMaquininhaLigado==='function' && fichasNaMaquininhaLigado();
  if(naMaquininha) jobsToPrint = fichasPorUnidade(jobsToPrint);
  else if(opts && opts.fichaModo){ if(opts.fichaModo==='unidade') jobsToPrint = fichasPorUnidade(jobsToPrint); } // 03/12: escolhido na tela (Novo pedido)
  else if(opts && opts.perguntarFichas && await perguntarModoFichas(jobsToPrint)) jobsToPrint = fichasPorUnidade(jobsToPrint);
  // 05/12 (dono): na estação cozinha toda ficha sai item por item (uma por unidade), qualquer que seja a escolha acima.
  jobsToPrint = jobsToPrint.flatMap(job=>job.estacao==='cozinha' ? fichasPorUnidade([job]) : [job]);
  if(!jobsToPrint.length) return;
  // t-ctef-imprimir (10/12): colaborador com "Imprimir as fichas na maquininha" = fichas na maquininha dele; o que falhar sai na impressora.
  if(naMaquininha){
    jobsToPrint = await imprimirFichasNaMaquininha(who, cota, local, jobsToPrint, orderNumber);
    if(!jobsToPrint.length) return;
  }
  jobsToPrint.forEach((job, idx)=>{
    // 10/12 noite (dono): mais de uma ficha da mesma estação no pedido = 1/2, 2/2 ao lado da mesa.
    const mesmas = jobsToPrint.filter(j=>j.estacao===job.estacao), fracao = mesmas.length>1 ? (mesmas.indexOf(job)+1)+'/'+mesmas.length : '';
    setTimeout(()=>printSingleTicket(who, cota, local, job.estacao, job.printer, job.items, orderNumber, fracao), idx*700);
  });
}
const PRINT_AGENT_URL = 'http://localhost:9123';
function printerAgentBase(imp){ return imp&&imp.agentUrl ? 'http://'+imp.agentUrl : PRINT_AGENT_URL; }
function explainMixedContentFix(){
  openModal('Como liberar a impressão automática', `
    <p class="sub">O site está em HTTPS (endereço seguro), mas o agente de impressão do computador roda em HTTP simples. Por padrão, o navegador bloqueia essa comunicação por segurança — é preciso liberar manualmente, uma única vez, em CADA computador que imprime.</p>
    <p><b>No Google Chrome:</b></p>
    <ol class="cmd-passos">
      <li>Com o sistema aberto neste computador, clique no ícone de cadeado/informações ao lado do endereço, na barra do navegador</li>
      <li>Clique em "Configurações do site" (ou "Site settings")</li>
      <li>Procure por "Conteúdo inseguro" (ou "Insecure content")</li>
      <li>Mude de "Bloquear (padrão)" para "Permitir"</li>
      <li>Recarregue a página (F5)</li>
    </ol>
    <p class="sub">Depois disso, esse computador específico vai conseguir falar com o agente normalmente, sempre que abrir o sistema por esse mesmo endereço.</p>
    <button class="btn btn-primary btn-block" onclick="closeModal()">Entendi</button>
  `);
}
async function pingPrintAgent(base, timeoutMs){
  try{
    const ctrl = new AbortController();
    const t = setTimeout(()=>ctrl.abort(), timeoutMs||1200);
    const res = await fetch((base||PRINT_AGENT_URL)+'/status', {signal:ctrl.signal});
    clearTimeout(t);
    return res.ok;
  }catch(e){ return false; }
}
async function renderPrinterQueueStatus(){
  const box = document.getElementById('agentStatusBox'); if(!box) return;
  if(!state.impressoras.length){ box.className='tag tag-gray'; box.textContent='Cadastre impressoras abaixo pra habilitar a checagem do agente.'; return; }
  if(supabaseClient && getTenantId()){
    box.className='tag tag-green';
    box.innerHTML='● Usando fila de impressão via nuvem — funciona em qualquer aparelho (celular incluso), sem precisar liberar nada no navegador. Basta o agente estar rodando no computador com a impressora física.';
    for(const imp of state.impressoras){
      const cell = document.getElementById('impStatus-'+imp.id); if(!cell) continue;
      try{
        const since = new Date(Date.now()-2*60*1000).toISOString();
        const targetName = imp.osName || imp.nome;
        const { data, error } = await supabaseClient.from('print_jobs').select('id')
          .eq('tenant_id', getTenantId()).eq('printer_name', targetName).eq('status','impresso')
          .gte('printed_at', since).limit(1);
        cell.innerHTML = (!error && data && data.length) ? '<span class="tag tag-green">● imprimiu recentemente</span>' : '<span class="tag tag-gray">○ aguardando (sem testes recentes)</span>';
      }catch(e){ cell.innerHTML = '<span class="tag tag-gray">○ não verificado</span>'; }
    }
    return;
  }
  const isHttpsPage = window.location.protocol==='https:';
  if(isHttpsPage) box.innerHTML='<span class="tag tag-amber">⚠ Site em HTTPS — o agente local roda em HTTP, então o navegador pode bloquear isso por padrão. Veja a explicação abaixo de cada impressora.</span>';
  else box.className='tag tag-gray', box.textContent='Verificando agentes de impressão...';
  for(const imp of state.impressoras){
    const base = printerAgentBase(imp);
    const ok = await pingPrintAgent(base, 1200);
    const cell = document.getElementById('impStatus-'+imp.id);
    if(!cell) continue;
    if(ok){ cell.innerHTML = '<span class="tag tag-green">● conectado</span>'; continue; }
    if(isHttpsPage && base.startsWith('http://')){
      cell.innerHTML = '<span class="tag tag-amber">⚠ bloqueado pelo navegador (HTTPS→HTTP)</span><br><button class="btn btn-sm cmd-mt4" onclick="explainMixedContentFix()">Como resolver</button>';
    } else {
      cell.innerHTML = '<span class="tag tag-amber">○ não encontrado</span>';
    }
  }
  if(!isHttpsPage){ box.className='tag tag-gray'; box.textContent='Status por impressora atualizado abaixo — cada impressora fala com o agente do computador onde ela está ligada.'; }
}
// 15/11: a térmica imprimia "?" no lugar de travessão, aspas curvas, "·" e "…"; saem os equivalentes ASCII.
const PRINT_ASCII = { '\u2014':'-', '\u2013':'-', '\u2012':'-', '\u2212':'-', '\u00B7':'-', '\u2022':'*', '\u2026':'...', '\u2018':"'", '\u2019':"'", '\u201A':"'", '\u201C':'"', '\u201D':'"', '\u201E':'"', '\u00AB':'"', '\u00BB':'"', '\u00A0':' ', '\u00BA':'o', '\u00AA':'a', '\u00B0':'o' };
function stripAccentsForPrint(s){ const lo=String.fromCharCode(0x0300), hi=String.fromCharCode(0x036f); return String(s||'').normalize('NFD').replace(new RegExp('['+lo+'-'+hi+']','g'),'').replace(/[\u2014\u2013\u2012\u2212\u00B7\u2022\u2026\u2018\u2019\u201A\u201C\u201D\u201E\u00AB\u00BB\u00A0\u00BA\u00AA\u00B0]/g, c=>PRINT_ASCII[c]); }
// Postgres nunca aceita byte nulo (0x00) em coluna de texto — mas vários comandos ESC/POS
// (reset de tamanho de letra, corte total, etc.) precisam de um parâmetro 0x00. Guardamos
// esse placeholder no banco, e só o agente (na hora de mandar pro socket da impressora,
// fora do banco) troca pelo byte nulo de verdade. Ver printRawTcp no agente.
const NUL_PLACEHOLDER = String.fromCharCode(0x01);
function paperColumns(imp){ return imp && Number(imp.larguraPapel)===58 ? 32 : 48; }
// A ficha (buildTicketText, ticketFields e o modelo configurável) fica em impressao/ficha.js (t217).
// Impressora do comprovante: a do cadastro do usuário (modo antigo, nome no Windows) ou a
// escolhida como "Comprovante do caixa" na configuração automática (estacao 'caixa').
function receiptPrinterFor(user){
  if(user && user.caixaPrinterOsName) return { nome:user.caixaPrinterOsName, osName:user.caixaPrinterOsName };
  return deviceCaixaPrinter() || (state.impressoras||[]).find(p=>p.estacao==='caixa') || null;
}
// Linhas de pagamento do comprovante: cada forma, e o troco quando o pago passa do total.
function receiptPayLines(payments, total){
  const pays = (payments||[]).filter(p=>!p.reversed && Number(p.amount)>0);
  const lines = pays.map(p=>(p.partial?'Pago antes: ':'')+paymentMethodLabel(p.method)+': '+fmt(p.amount));
  const troco = arredondaCentavos(pays.reduce((a,p)=>a+Number(p.amount||0),0)-Number(total||0));
  if(troco>TOLERANCIA_CENTAVO && pays.some(p=>p.method==='dinheiro')) lines.push('Troco: '+fmt(troco));
  return lines;
}
// Comprovante pedido pelo cliente, de uma comanda já paga (botão no detalhe da comanda).
async function printSaleReceipt(saleId){
  if(usuarioSemImpressao()){ avisarSemImpressao(); return; }
  const sale = state.sales.find(x=>x.id===saleId); if(!sale) return;
  const imp = receiptPrinterFor(currentUser);
  if(!imp){ toast('Escolha a impressora do "Comprovante do caixa" em Configurações › Impressoras.'); return; }
  const member = state.members.find(m=>m.id===sale.memberId);
  await printCaixaReceipt(member?member.name:(sale.customerName||'Cliente avulso'), member?member.code:'', sale.items||[], sale.orderNumber, imp, receiptPayLines(sale.payments, sale.total));
  toast('Comprovante enviado para '+(imp.nome||imp.osName)+'.');
}
async function printCaixaReceipt(who, cota, items, orderNumber, imp, payLines, precoDetalhe){
  const printerOsName = imp.osName || imp.nome;
  const text = buildTicketText(who, cota, '', 'caixa', (items||[]).filter(i=>!i.canceled), orderNumber, paperColumns(imp), !!imp.ip, payLines, state.settings.receiptFooter, imp, precoDetalhe);
  if(supabaseClient && getTenantId()){
    try{
      const job = { tenant_id: getTenantId(), printer_name: printerOsName, printer_ip: imp.ip||null, content: corteDaImpressora(text, imp.ip, imp.osName), status: 'pendente' };
      if(imp.agentId) job.agent_id = imp.agentId;
      let { error } = await supabaseClient.from('print_jobs').insert(job);
      if(error && job.agent_id){ delete job.agent_id; ({ error } = await supabaseClient.from('print_jobs').insert(job)); }
      if(!error) return true;
    }catch(e){ /* segue pro modo manual abaixo */ }
  }
  try{
    const ctrl = new AbortController(); const t = setTimeout(()=>ctrl.abort(), 3000);
    const res = await fetch(PRINT_AGENT_URL+'/print', { method:'POST', signal:ctrl.signal, headers:{'Content-Type':'application/json'}, body: JSON.stringify({ printer: printerOsName, text, ip: imp.ip||'' }) });
    clearTimeout(t);
    if(res.ok) return true;
  }catch(e){}
  toast('Não foi possível enviar o comprovante do caixa pra fila — verifique a impressora deste usuário.');
  return false;
}
/* Imprimir a comanda completa (pedido do dono, teste no clube de 15/11). Antes o botão Imprimir da
   comanda e o da Conta Resumida chamavam window.print(): a página inteira do sistema ia para a
   impressão do navegador (impressora padrão do Windows), e não para as térmicas do agente, que não
   são impressoras do Windows ou ficam em outro computador. Por isso "não ia a lugar nenhum".
   Agora sai no formato do comprovante do caixa (itens, quantidades, valores e total), na impressora
   escolhida. Administrador sempre escolhe (a última escolha fica marcada neste aparelho); os demais
   usam a impressora do caixa e só escolhem quando ela não existe. */
const IMPRIMIR_COMANDA_KEY = 'cantina2:imprimirComandaEm', IMPRIMIR_AQUI = '__navegador';
function impressorasParaEscolha(){
  const vistos = new Set();
  return (state.impressoras||[]).map(p=>({ key: impKey(p) || 'nome:'+p.nome, imp: p })).filter(x=>{ if(vistos.has(x.key)) return false; vistos.add(x.key); return true; });
}
function dadosComandaParaImprimir(saleId){
  const s = state.sales.find(x=>x.id===saleId); if(!s) return null;
  const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
  const fonte = currentSaleDraft && currentSaleDraft.id===saleId ? currentSaleDraft.items : s.items;
  const items = (fonte||[]).filter(i=>!i.canceled);
  const total = saleTotal(items), parcial = comandaPartialPaid(s);
  // 21/11: "Falta" usa a mesma conta da tela (crédito do sócio, serviço e desconto do colaborador).
  const tt = gcComandaTotals({ ...s, items }), falta = Math.max(0, arredondaCentavos(tt.total - tt.debt));
  const ajustes = [tt.staffDiscount>TOLERANCIA_CENTAVO ? 'Desconto colaborador: -'+fmt(tt.staffDiscount) : '', tt.creditApplied>TOLERANCIA_CENTAVO ? 'Credito do socio: -'+fmt(tt.creditApplied) : '', tt.service>TOLERANCIA_CENTAVO ? 'Servico: '+fmt(tt.service) : ''].filter(Boolean);
  // 02/12 (pedido do dono, botão Imprimir comanda do fiado): comanda fechada imprime como foi paga (Fiado, Pix...), não "Conta em aberto".
  if(s.status==='closed' && !(currentSaleDraft && currentSaleDraft.id===saleId)) return { who: member ? member.name : (s.customerName||'Cliente avulso'), cota: member ? member.code : '', items, orderNumber: s.orderNumber, payLines: ajustes.concat(receiptPayLines(s.payments, s.total)) };
  const payLines = ['Conta em aberto'].concat(ajustes, parcial>TOLERANCIA_CENTAVO ? ['Ja pago (parcial): '+fmt(parcial)] : [], parcial>TOLERANCIA_CENTAVO || ajustes.length ? ['Falta: '+fmt(falta)] : []);
  return { who: member ? member.name : (s.customerName||'Cliente avulso'), cota: member ? member.code : '', items, orderNumber: s.orderNumber, payLines };
}
function imprimirComandaCompleta(saleId){
  if(usuarioSemImpressao()){ avisarSemImpressao(); return; }
  // 16/12 (mapa de mesas): imprimir a conta = a mesa pediu a conta (fica amarela no mapa)
  { const v = state.sales.find(x=>x.id===saleId); if(v && v.status==='open' && !v.contaPedida){ v.contaPedida = { em:new Date().toISOString(), por:(currentUser && currentUser.name) || '' }; save('sales'); } }
  const admin = !!currentUser && (currentUser.role==='admin' || (typeof sessionIsOwner!=='undefined' && sessionIsOwner));
  if(!admin){ const imp = receiptPrinterFor(currentUser); if(imp) return imprimirComandaEm(saleId, imp); }
  let ultima = ''; try{ ultima = localStorage.getItem(IMPRIMIR_COMANDA_KEY)||''; }catch(e){}
  const lista = impressorasParaEscolha(), caixa = receiptPrinterFor(currentUser);
  const chaves = lista.map(x=>x.key).concat(IMPRIMIR_AQUI);
  const marcada = chaves.includes(ultima) ? ultima : (caixa && (lista.find(x=>(caixa.osName && x.imp.osName===caixa.osName) || (caixa.nome && x.imp.nome===caixa.nome))||{}).key) || chaves[0];
  const op = (key, texto)=>`<label class="comp-switch cmd-opcao"><input type="radio" name="imprimirEm" value="${h(key)}" ${key===marcada?'checked':''}> <b class="cmd-normal">${h(texto)}</b></label>`;
  openModal('Onde imprimir a comanda?', `
    ${lista.map(x=>op(x.key, x.imp.nome||x.imp.osName||'Impressora')).join('')}${op(IMPRIMIR_AQUI, 'Imprimir aqui (navegador)')}
    <div class="row cmd-mt12"><button class="btn" onclick="closeModal()">Voltar</button><button class="btn btn-primary" id="imprimirEmBtn">Imprimir</button></div>`);
  document.getElementById('imprimirEmBtn').onclick = ()=>{
    const el = document.querySelector('input[name="imprimirEm"]:checked'); if(!el){ toast('Escolha onde imprimir.'); return; }
    const key = el.value;
    if(admin){ try{ localStorage.setItem(IMPRIMIR_COMANDA_KEY, key); }catch(e){} }
    closeModal();
    if(key===IMPRIMIR_AQUI) return imprimirComandaAqui(saleId);
    const x = lista.find(y=>y.key===key); if(x) imprimirComandaEm(saleId, x.imp);
  };
}
async function imprimirComandaEm(saleId, imp){
  const d = dadosComandaParaImprimir(saleId); if(!d) return;
  if(await printCaixaReceipt(d.who, d.cota, d.items, d.orderNumber, imp, d.payLines, true)) toast('Comanda enviada para '+(imp.nome||imp.osName)+'.');
}
function imprimirComandaAqui(saleId){
  const d = dadosComandaParaImprimir(saleId); if(!d) return;
  const win = window.open('', '_blank', 'width=380,height=600');
  if(!win){ toast('O navegador bloqueou a janela de impressão. Libere as janelas deste site e toque de novo.', 'error'); return; }
  win.document.write(`<html><head><title>Comanda</title></head><body style="margin:12px">${ticketLinesToHtml(buildTicketLines(d.who, d.cota, '', 'caixa', d.items, d.orderNumber, d.payLines, '', undefined, true), 48)}</body></html>`);
  win.document.close(); win.focus();
  setTimeout(()=>{ win.print(); }, 300);
}

/* ============ COMANDA: HISTÓRICO, PEDIR DE NOVO, REABRIR, CANCELAR E ADIÇÃO RÁPIDA (vieram de fiscal/nfce-cupom.js, codigo-limpo passo E) ============ */
function toggleComandaLock(saleId,locked){const s=state.sales.find(x=>x.id===saleId);if(!s)return;s.locked=locked;save('sales');logAction((locked?'Pedido bloqueado':'Pedido desbloqueado')+': '+saleId);openComanda(saleId,true);}
function openComandaLinkClient(saleId){const s=state.sales.find(x=>x.id===saleId);if(!s)return;const current=s.memberId?state.members.find(x=>x.id===s.memberId):null;const options=state.members.map(m=>`<option value="${m.id}" ${current&&current.id===m.id?'selected':''}>${m.code?h(m.code)+' — ':''}${h(m.name)}</option>`).join('');openModal(current?'Trocar Cliente':'Vincular Cliente',`<div class="field"><label>Associado</label><select id="linkMemberSelect"><option value="">— Selecione —</option>${options}</select></div><button class="btn btn-primary btn-block" id="linkMemberSaveBtn">${current?'Trocar':'Vincular'}</button>`);document.getElementById('linkMemberSaveBtn').onclick=()=>{const mid=document.getElementById('linkMemberSelect').value;if(!mid){toast('Selecione um associado.');return;}if(state.sales.some(x=>x.id!==saleId&&x.status==='open'&&!x.canceled&&x.memberId===mid)){toast('Esse cliente já tem outra comanda aberta. Use Juntar pedidos.');return;}s.memberId=mid;save('sales');closeModal();openComanda(saleId,true);};}
function comandaItemBatchKey(item,idx){ return item.batchId || ('legacy-'+idx); }
// Hora curta: só "21:46" quando é de hoje; "21/09 21:46" quando é de outro dia.
function comandaShortTime(iso){
  if(!iso) return '—';
  const d = new Date(iso); if(isNaN(d)) return '—';
  const t = d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  return localDay(d)===todayStr() ? t : d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' '+t;
}
function comandaLevouSelect(item,idx){
  return `<select class="comanda-levou" aria-label="Quem levou" onchange="setComandaItemDeliveredBy(${idx},this.value)"><option value="">Quem levou?</option>${state.quemLevou.filter(p=>!p.inativo || item.deliveredBy===p.nome).map(p=>`<option value="${h(p.nome)}" ${item.deliveredBy===p.nome?'selected':''}>${h(p.nome)}</option>`).join('')}${item.deliveredBy&&!state.quemLevou.some(p=>p.nome===item.deliveredBy)?`<option value="${h(item.deliveredBy)}" selected>${h(item.deliveredBy)} (não cadastrado)</option>`:''}</select>`;
}
/* Histórico da comanda compacto, parecido com o do Saipos (pedido 3 do dono, teste no clube de 15/11).
   Antes: 5 colunas (Lançado/Produto/Total/Entrega/Situação), botões com texto, nome de quem lançou
   em destaque e a observação em laranja enorme; lançamento com vários itens ficava fechado.
   Agora: cada lançamento tem um cabeçalho numa linha ("SARAH NAYELLEN · 15/11 às 17:49", com
   reimprimir o lançamento inteiro) e os itens embaixo, abertos, numa linha cada:
   Qtd | Item (nome + escolha única junto do nome; adicionais e observação entre parênteses, em cinza
   pequeno) | Valor | Entrega (local + "Quem levou") | ações só com ícone. Enviado não tem etiqueta;
   Pendente e Cancelado têm etiqueta pequena, e o cancelado fica riscado. Tocar no cabeçalho esconde
   ou mostra os itens do lançamento. */
const NOME_CURTO_LIGA = ['de','da','do','das','dos','e'];
// "SARAH NAYELLEN FIUSA DE FREITAS" vira "SARAH NAYELLEN"; "Ana de Souza" vira "Ana Souza" (pula o "de").
function comandaNomeCurto(nome){
  const p = String(nome||'').trim().split(/\s+/).filter(Boolean);
  if(p.length<=2) return p.join(' ');
  const segundo = p.slice(1).find(x=>!NOME_CURTO_LIGA.includes(x.toLowerCase()));
  return p[0]+(segundo?' '+segundo:'');
}
// "15/11 às 17:49" (sempre com a data, como no Saipos).
function comandaQuandoLancado(iso){
  const d = iso ? new Date(iso) : null; if(!d || isNaN(d)) return '';
  return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' às '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
}
// consulta (02/12): mesma linha, sem nada que altere a comanda (tela Ver comanda do fiado).
function renderComandaAuditItemRow(item,idx,locked,consulta){
  const qty = Number(item.qty)||0, price = Number(item.price)||0;
  const status = item.canceled?'<span class="tag tag-red cmd-tag">Cancelado</span>':item.sent||consulta?'':'<span class="tag tag-amber cmd-tag">Pendente</span>';
  const act = (cls, label, icon, onclick, extra)=>`<button class="btn btn-sm cmd-act${cls}" title="${label}" aria-label="${label}" ${extra||''} onclick="${onclick}">${icon}</button>`;
  const actions = consulta||item.canceled||!item.sent ? '' :
    (item.weight?'':act('', 'Reimprimir', ICN.printer, `reprintComandaItem(${idx})`))+
    (item.weight?'':act('', 'Quantidade', ICN.pencil, `openQtdComandaItem(${idx})`, locked?'disabled':''))+ // 04/12 (pedido do dono)
    act('', 'Repetir', ICN.history, `openReorderComandaItem(${idx})`)+
    act(' cmd-act-danger', 'Cancelar', ICN.trash, `openCancelComandaItem(${idx})`, locked?'disabled':''); // 10/12: quem autoriza é o PIN do administrador
  // Venda por peso, 05/11: peça mostra o kg e só o botão de tirar.
  const weight = item.weight;
  const qtyCell = item.sent||consulta ? (weight ? fmtKg(weight.kg) : String(qty)) : weight ? `<div class="qty-ctrl"><span class="mono">${fmtKg(weight.kg)}</span><button onclick="changeDraftQty(${idx},-1)" aria-label="Tirar peça"><span class="b-ic" aria-hidden="true">${ICN.x}</span></button></div>` : `<div class="qty-ctrl"><button onclick="changeDraftQty(${idx},-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button><span class="mono">${qty}</span><button onclick="changeDraftQty(${idx},1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button></div>`;
  const det = weight ? [item.notes||fmtKg(weight.kg)] : itemDetalhesTela(item);
  return `<tr class="cmd-row cmd-item${item.canceled?' is-canceled':''}">
    <td class="cmd-qtd mono">${qtyCell}</td>
    <td class="cmd-prod"><span class="cmd-item-nome">${h(itemNomeTela(item))}</span>${det.length?` <small class="cmd-item-det">(${h(det.join(' · '))})</small>`:''}${status?' '+status:''}${item.obsPedido?`<small class="cmd-junto">Obs. do pedido: ${h(item.obsPedido)}</small>`:''}${item.levarJunto?'<small class="cmd-junto">Segurar: levar junto com a comida</small>':''}${item.levarJuntoCom?`<small class="cmd-junto">Levar junto: ${h(item.levarJuntoCom)}</small>`:''}${item.canceled&&item.canceledReason?`<small class="cmd-cancel">Motivo: ${h(item.canceledReason)}</small>`:''}</td>
    <td class="mono cmd-total">${fmt(qty*price)}</td>
    <td class="cmd-entrega"><div class="cmd-entrega-in"><small>${h(item.local||'Sem local')}</small>${consulta?(item.deliveredBy?`<small>Levou: ${h(item.deliveredBy)}</small>`:''):item.sent&&!item.canceled?comandaLevouSelect(item,idx):''}</div></td>
    <td class="cmd-acoes">${actions?`<div class="cmd-actions">${actions}</div>`:''}</td>
  </tr>`;
}
function renderComandaAuditGroupRow(rows,locked,consulta){
  const key = comandaItemBatchKey(rows[0].item, rows[0].idx);
  const fechado = !consulta && comandaAuditCollapsed.has(key);
  const first = rows[0].item;
  const quando = comandaQuandoLancado(first.addedAt);
  const quem = first.addedBy ? comandaNomeCurto(first.addedBy) : 'Registro anterior';
  const requesterNames = [...new Set(rows.map(r=>r.item.requesterName||(consulta||currentSaleDraft).customerName||'Não registrado'))];
  const para = requesterNames.length===1 ? requesterNames[0] : 'várias pessoas';
  const ativos = rows.filter(r=>r.item.sent && !r.item.canceled);
  const reimprime = ativos.some(r=>!r.item.weight);
  const btns = consulta ? '' : (reimprime?`<button class="btn btn-sm cmd-act" title="Reimprimir todos os itens deste lançamento" aria-label="Reimprimir o lançamento" onclick="reprintComandaBatch(${jsArg(key)})">${ICN.printer}</button>`:'')+
    (ativos.length&&rows.length>1?`<button class="btn btn-sm cmd-act" title="Pedir todos os itens deste lançamento de novo" aria-label="Repetir o lançamento" onclick="openReorderComandaBatch(${jsArg(key)})">${ICN.history}</button>`:'');
  const head = `<tr class="cmd-batch${fechado?' is-closed':''}"><td colspan="5"><div class="cmd-batch-in">${consulta?`<span class="cmd-batch-toggle"><b>${h(quem)}</b>${quando?' · '+quando:''}<span class="cmd-batch-para"> · para ${h(para)}</span></span>`:`<button type="button" class="cmd-batch-toggle" aria-expanded="${fechado?'false':'true'}" title="${fechado?'Mostrar':'Esconder'} os itens deste lançamento" onclick="toggleComandaAuditGroup(${jsArg(key)})"><b>${h(quem)}</b>${quando?' · '+quando:''}<span class="cmd-batch-para"> · para ${h(para)}</span>${fechado?`<span class="cmd-batch-para"> · ${rows.length} ${rows.length===1?'item':'itens'}</span>`:''}</button>`}${btns?`<span class="cmd-actions">${btns}</span>`:''}</div></td></tr>`;
  return head + (fechado ? '' : rows.map(r=>renderComandaAuditItemRow(r.item,r.idx,locked,consulta)).join(''));
}
/* Ver comanda (02/12, pedido do dono): a comanda do fiado com a cara da tela de Comandas, só para consulta. Nada aqui
   lança, cancela, reimprime nem cobra. Os valores são os gravados na venda. */
function verComandaConsulta(saleId){
  const s = state.sales.find(x=>x && x.id===saleId); if(!s){ toast('Esta comanda não está neste aparelho.'); return; }
  const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null, person = member&&member.name||s.customerName||'Avulso';
  const grupos = new Map();
  (s.items||[]).forEach((item,idx)=>{ const k = comandaItemBatchKey(item,idx); if(!grupos.has(k)) grupos.set(k,[]); grupos.get(k).push({item,idx}); });
  const linhas = [...grupos.values()].map(r=>renderComandaAuditGroupRow(r,true,{customerName:person})).join('') || '<tr><td colspan="5" class="empty">Nenhum item lançado nesta comanda.</td></tr>';
  const situacao = s.canceled ? 'Cancelada' : s.status==='closed' ? 'Fechada' : 'Em Aberto';
  const val = k=>Number(s[k])||0, linha = (t,v)=>`<div class="cash-order-subtotal-line"><span>${h(t)}</span><span class="mono">${v<0?'− ':''}${fmt(Math.abs(v))}</span></div>`;
  const extras = [['Desconto'+(s.couponCode?' (cupom '+s.couponCode+')':''), -val('discount')], ['Desconto colaborador', -val('staffDiscount')], ['(−) Crédito do sócio (abatido)', -val('creditApplied')], ['(+) Serviço', val('serviceCharge')]].filter(x=>Math.abs(x[1])>TOLERANCIA_CENTAVO);
  const pagos = (s.payments||[]).map(p=>linha(paymentMethodLabel(p.method)+(p.partial?' (parcial)':''), Number(p.amount)||0)).join('');
  openModal('Comanda — só consulta', `<div class="record-body">
    <div class="cash-order-head"><div class="cash-order-ident"><span class="cash-order-quota">${h(member&&member.code||'—')}</span><span class="delivery-open-badge">${situacao}</span><strong>${h(person)} &nbsp;·&nbsp; ${h(s.type==='comanda'?'Pedido':typeLabel(s.type)||'Pedido')} ${s.orderNumber?'#'+h(s.orderNumber):''}</strong></div></div>
    <div class="cash-order-layout">
      <aside class="cash-order-side">
        <div class="delivery-meta"><span class="icn">${ICN.clock}</span> Aberta em ${reportDateTime(s.openedAt)}${s.closedAt?`<br><span class="icn">${ICN.clock}</span> Fechada em ${reportDateTime(s.closedAt)}`:''}<br><span class="icn">${ICN.user}</span> Operador: <b>${h(s.operatorName||'—')}</b></div>
        <p><b>Mesa / Local:</b> ${h(s.local||'Balcão / sem local')}</p>
        ${s.notes?`<p><b>Observação:</b> ${h(s.notes)}</p>`:''}
        ${(s.reopenHistory||[]).map(r=>`<p class="sub"><b>Reaberta</b> em ${reportDateTime(r.at)} por ${h(r.by||'—')}${r.reason?': '+h(r.reason):''}</p>`).join('')}
      </aside>
      <main class="cash-order-main">
        <div class="comanda-history-panel cmd-painel"><div class="comanda-history-head"><b>Histórico da Comanda</b></div><div class="finance-grid cmd-flex"><table class="cmd-hist"><thead><tr><th class="cmd-qtd">Qtd</th><th>Item</th><th class="cmd-total">Valor</th><th>Entrega</th><th class="cmd-acoes"></th></tr></thead><tbody>${linhas}</tbody></table></div></div>
        <div class="cash-order-total-breakdown">${linha('Subtotal', saleTotal(s.items||[]))}${extras.map(x=>linha(x[0],x[1])).join('')}<div class="cash-order-total"><span>Total</span><span class="mono">${fmt(val('total'))}</span></div>${pagos}</div>
      </main>
    </div>
    <div class="record-actions"><button class="op-btn" onclick="imprimirComandaCompleta(${jsArg(s.id)})"><span class="icn">${ICN.printer}</span> Imprimir comanda</button><button class="op-btn" onclick="closeModal()">Fechar</button></div>
  </div>`, true);
  document.querySelector('#modalRoot .modal').classList.add('record-modal','cash-order-modal','comanda-consulta');
}
let comandaAuditCollapsed = new Set();
function toggleComandaAuditGroup(key){
  if(comandaAuditCollapsed.has(key)) comandaAuditCollapsed.delete(key); else comandaAuditCollapsed.add(key);
  renderComandaAuditHistory();
}
function renderComandaAuditHistory(){
  const body=document.getElementById('comandaAuditRows'); if(!body||!currentSaleDraft) return;
  const items=currentSaleDraft.items||[];
  const sale=currentSaleDraft.id?state.sales.find(x=>x.id===currentSaleDraft.id):null;
  const locked=!!(sale&&sale.locked);
  if(!items.length){ body.innerHTML = '<tr><td colspan="5" class="empty">Nenhum item lançado nesta comanda.</td></tr>'; return; }
  const groups = new Map();
  items.forEach((item,idx)=>{
    const key = comandaItemBatchKey(item,idx);
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push({item,idx});
  });
  body.innerHTML = [...groups.values()].map(rows=>renderComandaAuditGroupRow(rows,locked)).join('');
}
/* Reimprimir o lançamento inteiro (pedido 3, 15/11): uma ficha por estação (e por local e por quem
   pediu), com o local de cada item, como no envio. Fica de fora: cancelado, não enviado, peça vendida
   por peso (não tem ficha de preparo) e estação "só tela". */
function reprintComandaBatch(key){
  if(usuarioSemImpressao()){ avisarSemImpressao(); return; }
  const items = (currentSaleDraft&&currentSaleDraft.items||[]).filter((it,idx)=>comandaItemBatchKey(it,idx)===key && it.sent && !it.canceled && !it.weight);
  if(!items.length) return;
  const sale = state.sales.find(x=>x.id===currentSaleDraft.id);
  const member = currentSaleDraft.memberId ? state.members.find(m=>m.id===currentSaleDraft.memberId) : null;
  const origem = currentUser.origem || 'caixa';
  const fichas = new Map();
  items.forEach(it=>{
    const product = state.products.find(p=>p.id===it.productId);
    const estacao = it.estacao || (product&&product.estacao) || 'cozinha';
    if(!saidaTemImpressao(estacao)) return;
    const local = it.local||currentSaleDraft.local||(sale&&sale.local)||'';
    const who = it.requesterName || currentSaleDraft.customerName || 'Cliente';
    const k = JSON.stringify([estacao, local, who]);
    if(!fichas.has(k)) fichas.set(k, { estacao, local, who, items: [] });
    fichas.get(k).items.push(it);
  });
  if(!fichas.size){ toast('Os itens deste lançamento são de estação "só tela" — não imprimem.'); return; }
  fichas.forEach(f=>{
    const printer = resolvePrinterFor(f.estacao, origem);
    printSingleTicket(f.who, member?member.code:'', f.local, f.estacao, printer?printer.nome:null, f.items, null);
  });
  toast(fichas.size===1 ? 'Reimpressão enviada.' : 'Reimpressão enviada ('+fichas.size+' fichas).');
}
function setComandaItemDeliveredBy(idx,value){
  const item=(currentSaleDraft&&currentSaleDraft.items||[])[idx]; if(!item) return;
  item.deliveredBy=String(value||'').trim();
  if(currentSaleDraft.type==='comanda' && currentSaleDraft.id){
    const s=state.sales.find(x=>x.id===currentSaleDraft.id);
    if(s){ const draftItems=currentSaleDraft.items; commitSaleChange(s.id, cur=>{ cur.items=mergeDraftItems(cur.items, draftItems).items; }); }
  }
}
let reorderQty = 1, reorderItemIdx = null, reorderCopos = 0;
function openReorderComandaItem(idx){
  const item = (currentSaleDraft&&currentSaleDraft.items||[])[idx]; if(!item) return;
  // Venda por peso, 05/11: cada peça tem o seu peso; repetir copiaria o peso da peça antiga.
  if(item.weight){ toast('Carne por peso: lance a peça nova pelo peso.'); return; }
  const product = state.products.find(p=>p.id===item.productId);
  if(!product || product.active===false){ toast('Este produto não está mais disponível no catálogo.'); return; }
  const rb = rebuildRepeatChoice(item, product);
  if(!rb){ toast('Este item mudou no cadastro (tamanho ou opção) e não pode ser repetido.'); return; }
  reorderQty = 1; reorderItemIdx = idx; reorderCopos = productAsksCopos(product) ? (item.copos!=null?item.copos:0) : 0;
  const reorderName = rb.choice ? rb.choice.name : product.name, reorderPrice = rb.choice ? rb.choice.price : product.price;
  // Local obrigatório (15/11): repete no local do item original (ou da comanda); sem nenhum, pergunta.
  const sale = state.sales.find(x=>x.id===currentSaleDraft.id);
  const pedeLocal = localEntregaObrigatorio() && !(item.local || (sale&&sale.local));
  openModal('Pedir novamente', `
    <p class="sub">${h(reorderName)} · <span class="mono">${fmt(reorderPrice)}</span>${rb.choice?cartLineOptionsHtml({customization:rb.choice.customization},'display:block'):''}</p>
    <div class="field cmd-centro">
      <label class="np-label">Quantidade</label>
      <div class="qty-ctrl cmd-qtd-linha">
        <button onclick="reorderQtyChange(-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button>
        <span class="mono cmd-qtd-num" id="reorderQtyLabel">1</span>
        <button onclick="reorderQtyChange(1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button>
      </div>
    </div>
    ${productAsksCopos(product)?`<div class="field cmd-centro">
      <label class="np-label">Quantidade de copos</label>
      <div class="qty-ctrl cmd-qtd-linha">
        <button onclick="reorderCoposChange(-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button>
        <span class="mono cmd-qtd-num" id="reorderCoposLabel">${reorderCopos}</span>
        <button onclick="reorderCoposChange(1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button>
      </div>
    </div>`:''}
    ${pedeLocal?`<div class="field"><label class="np-label" for="reorderLocalBusca">Local de entrega *</label>${localBuscaHtml('reorderLocal', '')}</div>`:''}
    <div class="row">
      <button class="btn" onclick="openComanda(${jsArg(currentSaleDraft.id)},true)">Cancelar</button>
      <button class="btn btn-primary" id="reorderConfirmBtn">Adicionar e enviar pra cozinha</button>
    </div>
  `);
  document.getElementById('reorderConfirmBtn').onclick = confirmReorderComandaItem;
}
function reorderQtyChange(delta){
  reorderQty = Math.max(1, reorderQty+delta);
  const el = document.getElementById('reorderQtyLabel'); if(el) el.textContent = reorderQty;
}
function reorderCoposChange(delta){
  reorderCopos = Math.max(0, reorderCopos+delta);
  const el = document.getElementById('reorderCoposLabel'); if(el) el.textContent = reorderCopos;
}
async function confirmReorderComandaItem(){
  const saleId = currentSaleDraft&&currentSaleDraft.id; if(!saleId) return;
  const item = (currentSaleDraft.items||[])[reorderItemIdx]; if(!item || item.weight) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(!comandaAcceptsOrders(s)) return;
  const product = state.products.find(p=>p.id===item.productId);
  if(!product || product.active===false){ toast('Este produto não está mais disponível no catálogo.'); return; }
  const rb = rebuildRepeatChoice(item, product);
  if(!rb){ toast('Este item mudou no cadastro (tamanho ou opção) e não pode ser repetido.'); return; }
  const who = item.requesterName || s.customerName || 'Cliente';
  // Local obrigatório (15/11): o do item original, senão o da comanda, senão o escolhido no modal.
  // Desligado: como antes, o local da comanda.
  let local = localEntregaObrigatorio() ? (item.local || s.local || '') : (s.local || '');
  if(!local && document.getElementById('reorderLocal')){ local = localEntregaLido('reorderLocal'); if(local===null) return; }
  else if(!local && localEntregaObrigatorio()){ toast('Escolha o local de entrega.'); return; }
  const base = cartAddLine([], product, rb.choice, reorderQty, reorderCopos);
  const newItem = {lineId:uid(), ...base, sent:false, addedAt:new Date().toISOString(), addedBy:currentUser.name, local, requesterId:item.requesterId, requesterName:item.requesterName, requesterType:item.requesterType};
  if(!await sendItemsToKitchen(saleId, [newItem], who, 'comanda', local)) return;
  newItem.sent = true;
  await commitSaleChange(s.id, cur=>{ cur.items=[...(cur.items||[]), newItem]; cur.total=saleTotal(cur.items); });
  if(saidaTemImpressao(newItem.estacao)){
    const origem = currentUser.origem||'caixa';
    const printer = resolvePrinterFor(newItem.estacao, origem);
    const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
    if(!usuarioSemImpressao()) printSingleTicket(who, member?member.code:'', local, newItem.estacao, printer?printer.nome:null, [newItem], s.orderNumber);
  }
  logAction('Pedido repetido do histórico: '+newItem.name+' x'+reorderQty+' para '+who+' — pedido #'+(s.orderNumber||saleId));
  toast('Item adicionado à comanda.'); // UX lote 3: ver o toast de 'Pedido confirmado.'
  reorderItemIdx = null;
  closeModal(); openComanda(saleId, true); renderComandas();
}
// Reabrir comanda fechada (decisão do dono, 10/10): só administrador, com a própria senha e
// motivo. O banco (sale_reopen) volta a venda para aberta e libera o recibo do close_sale; aqui
// os pagamentos são desfeitos: o fiado e o crédito daquela venda são estornados e, se ela foi
// paga num caixa anterior, o valor sai do caixa de agora (fechada no caixa de agora, os
// pagamentos já deixam de contar quando ela reabre). Depois edita, transfere ou cancela como
// qualquer comanda aberta.
function canReopenSale(s){ return !!s && s.type==='comanda' && s.status==='closed' && !s.canceled; }
async function openReopenComanda(saleId){
  const s=state.sales.find(x=>x.id===saleId); if(!s) return;
  if(!(currentUser && (currentUser.role==='admin' || sessionIsOwner))){ toast('Só o administrador reabre comanda fechada.'); return; }
  if(!canReopenSale(s)){ toast('Só comanda fechada (e não cancelada) pode ser reaberta.'); return; }
  const paid=(s.payments||[]).filter(p=>!p.partial&&methodBucket(p.method)!=='fiado'&&(Number(p.amount)||0)>TOLERANCIA_CENTAVO);
  const fiado=(s.payments||[]).filter(p=>methodBucket(p.method)==='fiado');
  const sameSession=!!(state.cashSession&&s.closedAt&&new Date(s.closedAt)>=new Date(state.cashSession.openedAt));
  if(paid.length && !state.cashSession){ toast('Abra o caixa para reabrir: o valor pago volta a sair do caixa.'); return; }
  if(paid.length && caixaTravadoAqui()){ toast(textoCaixaTravado()); return; } // caixa por operador (13/11): o valor sairia do turno travado
  const other=s.memberId&&state.sales.find(x=>x.status==='open'&&!x.canceled&&x.memberId===s.memberId&&x.id!==s.id);
  if(other){ toast('Este sócio já tem outra comanda aberta (#'+(other.orderNumber||'—')+'). Feche ou transfira antes de reabrir esta.'); return; }
  const lines=[];
  if(paid.length) lines.push(sameSession?'Os pagamentos ('+paid.map(p=>paymentMethodLabel(p.method)+' '+fmt(p.amount)).join(', ')+') deixam de contar neste caixa.':'Sai do caixa de agora: '+paid.map(p=>paymentMethodLabel(p.method)+' '+fmt(p.amount)).join(', ')+'.');
  if(fiado.length || Number(s.creditApplied)>TOLERANCIA_CENTAVO) lines.push('O fiado/crédito desta venda no extrato do sócio é estornado.');
  // t303: NFC-e autorizada. Dentro do prazo é cancelada junto; fora do prazo não dá para reabrir.
  const nota = await nfceAutorizadaDaComanda(saleId);
  if(nota){
    const mins = nfceMinutesSince(nota.created_at);
    if(mins >= NFCE_CANCEL_MIN){ toast('Esta comanda tem a NFC-e nº '+nota.numero+' autorizada há '+mins+' min. Passou o prazo de 30 minutos para cancelar: fale com o contador (nota de devolução) antes de reabrir.', 'erro'); return; }
    lines.unshift('A NFC-e nº '+nota.numero+(nota.ambiente===2?' (teste)':'')+' será cancelada junto (faltam '+(NFCE_CANCEL_MIN-mins)+' min do prazo).');
  }
  lines.push('Depois é só editar, transferir ou cancelar e fechar de novo.');
  askStaffPin({
    title:'Reabrir pedido #'+(s.orderNumber||'—')+' · '+(s.customerName||'Avulso'),
    message:'Fechado em '+reportDateTime(s.closedAt)+', total '+fmt(s.total)+'. '+lines.join(' '),
    extraHtml:`<div class="field"><label>Motivo *</label><input id="reopenReason" maxlength="200" placeholder="Ex.: item lançado errado, cobrança errada..."></div>`,
    focusId:'reopenReason', whoLabel:'Quem está alterando', staff:[currentUser], lockWho:true, confirmLabel:'Reabrir comanda',
    onCancel:()=>{ closeModal(); openOrderHistoryDetail(saleId); },
    onSubmit: async (staffId, pin)=>{
      const reason=(document.getElementById('reopenReason').value||'').trim();
      if(reason.length<3) return 'Informe o motivo.';
      if(isCloudMode()){
        const r=await staffAuthCall({action:'verify', staff_id:currentUser.id, pin});
        if(r.error) return r.error;
        if(r.data.staff_id!==currentUser.id) return 'Senha de outro colaborador.';
      } else if(String(currentUser.pin||'')!==String(pin)) return 'PIN incorreto.';
      if(nota){
        const just = ('Comanda reaberta para correcao: '+reason).slice(0, 255);
        const c = await nfceCall('cancelar', saleId, { justificativa: just });
        if(c.error) return 'A comanda não foi reaberta porque a NFC-e não pôde ser cancelada: '+c.error;
        logAction('NFC-e nº '+nota.numero+' cancelada ao reabrir o pedido '+(s.orderNumber||saleId));
      }
      return await reopenClosedComanda(saleId, reason, sameSession);
    }
  });
}
async function reopenClosedComanda(saleId, reason, sameSession){
  const s=state.sales.find(x=>x.id===saleId); if(!canReopenSale(s)) return 'Esta comanda não está mais fechada.';
  const before=JSON.parse(JSON.stringify(s)), total=saleTotal(s.items);
  if(isCloudMode()){
    const {data, error}=await supabaseClient.rpc('sale_reopen',{ p_sale_id:saleId, p_total:total, p_meta:{ by:currentUser.name, reason } });
    if(error||!data) return 'Não foi possível reabrir: '+((error&&error.message)||'erro no servidor');
    const idx=state.sales.findIndex(x=>x.id===saleId); if(idx>-1) state.sales[idx]=data; else state.sales.push(data);
    markSaleServer(data);
    logEntryLocal('Comanda reaberta — pedido #'+(before.orderNumber||saleId)+' — motivo: '+reason);
  } else {
    const entry={at:new Date().toISOString(), by:currentUser.name, reason, closedAt:before.closedAt, payments:before.payments||[], total:before.total};
    ['closedAt','creditApplied','couponCode','discount','serviceCharge','partialPaid'].forEach(k=>delete s[k]);
    Object.assign(s,{status:'open', payments:[], total, reopenHistory:[...(s.reopenHistory||[]), entry]});
    await save('sales');
    logAction('Comanda reaberta — pedido #'+(before.orderNumber||saleId)+' — motivo: '+reason);
  }
  // Desfaz o dinheiro. A venda já está reaberta no servidor: falha daqui em diante só avisa.
  const done=[];
  try{
    if(before.memberId){
      let m=state.members.find(x=>x.id===before.memberId);
      try{ m=await MembersStore.refreshOne(before.memberId)||m; }catch(e){}
      const tag='#'+saleId;
      const entries=m?(m.debtHistory||[]).filter(e=>!e.reversed&&(e.saleId===saleId||String(e.reason||'').endsWith(tag))):[];
      for(const e of entries){ await MembersStore.reverseDebtEntry(m.id, e.id, currentUser.name); done.push((e.type==='debt'?'fiado ':'crédito ')+fmt(e.value)+' estornado'); }
    }
    const num='#'+(before.orderNumber||saleId);
    if(!sameSession && state.cashSession){
      // Troco de excedente em Pix/cartão devolvido em dinheiro (OP-02): a venda guarda o líquido em
      // amount e o troco em change. Desfazer = devolver o que entrou naquela forma (received) e o
      // dinheiro do troco volta para a gaveta.
      const mv=(type,amount,method,description,origin)=>state.cashMovements.unshift({id:uid(), cashSessionId:state.cashSession.id, type, amount:arredondaCentavos(Number(amount)), reason:description, description, method, note:reason, origin, saleId, operatorId:currentUser.id, operatorName:currentUser.name, at:new Date().toISOString()});
      (before.payments||[]).filter(p=>!p.partial&&methodBucket(p.method)!=='fiado'&&(Number(p.amount)||0)>TOLERANCIA_CENTAVO).forEach(p=>{
        const change=p.method!=='dinheiro'?Number(p.change)||0:0, out=(Number(p.amount)||0)+change;
        mv('sangria', out, p.method, 'Estorno — reabertura do pedido '+num+' ('+paymentMethodLabel(p.method)+')', 'reabertura');
        done.push(paymentMethodLabel(p.method)+' '+fmt(out)+' saiu do caixa');
        if(change>TOLERANCIA_CENTAVO){ mv('suprimento', change, 'dinheiro', 'Troco devolvido — reabertura do pedido '+num, 'reabertura'); done.push('troco de '+fmt(change)+' volta para a gaveta'); }
      });
      await save('cashMovements');
    } else if(sameSession){
      // Fechada no caixa de agora: os pagamentos já deixam de contar; o troco lançado para ela sai também.
      const trocos=state.cashMovements.filter(m=>m.origin==='troco'&&m.saleId===saleId&&m.cashSessionId===(state.cashSession&&state.cashSession.id));
      if(trocos.length){ state.cashMovements=state.cashMovements.filter(m=>!trocos.includes(m)); await save('cashMovements'); done.push('troco de '+fmt(trocos.reduce((a,m)=>a+(Number(m.amount)||0),0))+' desfeito'); }
    }
    // Pontos de fidelidade dados por esta venda: estorna, para não somar de novo ao fechar outra vez.
    if(before.memberId){
      const m=state.members.find(x=>x.id===before.memberId), hist=m&&Array.isArray(m.pointsHistory)?m.pointsHistory:[];
      const given=hist.filter(e=>e.type==='credit'&&e.saleId===saleId&&!e.reversed);
      const pts=given.reduce((a,e)=>a+(Number(e.points)||0),0);
      if(m && pts>0){
        given.forEach(e=>{ e.reversed=true; });
        hist.unshift({id:uid(), type:'redeem', points:pts, reason:'Estorno — reabertura do pedido '+num, saleId, at:new Date().toISOString(), user:currentUser.name});
        await MembersStore.setPoints(m.id, Math.max(0,(Number(m.points)||0)-pts), hist);
        done.push(pts+' ponto'+(pts===1?'':'s')+' estornado'+(pts===1?'':'s'));
      }
    }
  }catch(e){
    console.error('Reabertura: falha ao desfazer pagamentos', saleId, e);
    logAction('ATENÇÃO: pedido #'+(before.orderNumber||saleId)+' reaberto, mas o estorno do fiado/caixa falhou — conferir extrato do sócio e caixa.');
    setTimeout(()=>toast('Comanda reaberta, mas o estorno do fiado/caixa falhou. Confira o extrato do sócio e o caixa.','error'),300);
  }
  if(done.length) logAction('Reabertura do pedido #'+(before.orderNumber||saleId)+': '+done.join('; '));
  closeModal(); renderAll();
  toast('Comanda reaberta.'+(done.length?' '+done.join('; ')+'.':''));
  openComanda(saleId, true);
}
let cancelItemIdx = null;
/* 04/12 (pedido do dono): "item já mandado para a comanda: preciso poder editar a quantidade".
   Aumentar = a diferença vai para a cozinha como pedido novo (mesmo caminho do Repetir).
   Diminuir = cancela só a parte que sai (com a permissão de cancelar): o item fica com a quantidade nova, uma linha
   cancelada guarda o que saiu, o estoque dessa parte volta e o Monitor da cozinha passa a mostrar a quantidade nova. */
let qtdItemIdx = null, qtdItemNova = 1;
function openQtdComandaItem(idx){
  const saleId = currentSaleDraft&&currentSaleDraft.id; if(!saleId) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(s.locked){ toast('Este pedido está bloqueado. Desbloqueie antes de mudar a quantidade.'); return; }
  const item = (currentSaleDraft.items||[])[idx]; if(!item || item.canceled || !item.sent || item.weight) return;
  qtdItemIdx = idx; qtdItemNova = Number(item.qty)||1;
  openModal('Quantidade do item', `
    <p class="sub">${h(itemNomeTela(item))} · <span class="mono">${fmt(item.price)}</span> — já enviado: <b>${h(String(item.qty))}</b></p>
    <div class="field cmd-centro">
      <label class="np-label">Quantidade nova</label>
      <div class="qty-ctrl cmd-qtd-linha">
        <button onclick="qtdItemMudar(-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button>
        <span class="mono cmd-qtd-num" id="qtdItemLabel">${qtdItemNova}</span>
        <button onclick="qtdItemMudar(1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button>
      </div>
    </div>
    <p class="sub" id="qtdItemAviso" role="status"></p>
    <div id="qtdItemMotivoBox" hidden><div class="field"><label for="qtdItemMotivo">Motivo (opcional)</label><input id="qtdItemMotivo" placeholder="Ex: lançado a mais, cliente desistiu de 1"></div>${adminPinCampos('qtdItem')}</div>
    <div class="row">
      <button class="btn" onclick="openComanda(${jsArg(saleId)},true)">Voltar</button>
      <button class="btn btn-primary" id="qtdItemConfirmBtn" disabled>Salvar</button>
    </div>`);
  document.getElementById('qtdItemConfirmBtn').onclick = confirmQtdComandaItem;
  qtdItemMudar(0);
}
function qtdItemMudar(delta){
  const item = (currentSaleDraft&&currentSaleDraft.items||[])[qtdItemIdx]; if(!item) return;
  const antes = Number(item.qty)||1;
  qtdItemNova = Math.max(1, qtdItemNova+delta);
  const el = document.getElementById('qtdItemLabel'); if(el) el.textContent = qtdItemNova;
  const dif = qtdItemNova-antes, av = document.getElementById('qtdItemAviso'), bt = document.getElementById('qtdItemConfirmBtn'), mb = document.getElementById('qtdItemMotivoBox');
  if(av) av.textContent = dif>0 ? `+${dif} vai para a cozinha como pedido novo.` : dif<0 ? `${-dif} sai da comanda: cancelado, com o estoque devolvido. Para tirar tudo, use Cancelar.` : 'Para tirar o item inteiro, use Cancelar.';
  if(mb) mb.hidden = !(dif<0);
  if(bt){ bt.disabled = dif===0; bt.textContent = dif>0 ? 'Adicionar e enviar pra cozinha' : dif<0 ? 'Tirar '+(-dif) : 'Salvar'; }
}
async function confirmQtdComandaItem(){
  const saleId = currentSaleDraft&&currentSaleDraft.id; if(!saleId) return;
  const item = (currentSaleDraft.items||[])[qtdItemIdx]; if(!item || item.canceled || !item.sent) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  const antes = Number(item.qty)||1, dif = qtdItemNova-antes;
  if(!dif) return;
  if(dif>0){ // mesmo caminho do Repetir, com a diferença
    reorderItemIdx = qtdItemIdx; reorderQty = dif; reorderCopos = 0;
    return confirmReorderComandaItem();
  }
  const autorizou = await adminPinConfere('qtdItem'); if(!autorizou) return;
  const sai = -dif, motivo = (document.getElementById('qtdItemMotivo')?.value||'').trim();
  const parte = { ...JSON.parse(JSON.stringify(item)), lineId:uid(), qty:sai };
  if(!await restoreInsumosForItems([parte])){ toast('Falha ao devolver o estoque. Tente novamente.'); return; }
  parte.canceled = true; parte.canceledAt = new Date().toISOString(); parte.canceledBy = currentUser.name; parte.canceledReason = motivo || 'Quantidade diminuída';
  item.qty = qtdItemNova;
  currentSaleDraft.items.push(parte);
  await commitSaleChange(saleId, cur=>{ cur.items=mergeDraftItems(cur.items, currentSaleDraft.items).items; cur.total=saleTotal(cur.items); });
  await ajustarQtdNaCozinha(saleId, item, antes, qtdItemNova);
  logAction('Quantidade diminuída: '+item.name+' '+antes+' → '+qtdItemNova+' — pedido #'+(s.orderNumber||saleId)+(motivo?' — motivo: '+motivo:'')+' — autorizado por '+autorizou);
  toast('Quantidade alterada para '+qtdItemNova+'. Estoque devolvido.');
  qtdItemIdx = null;
  closeModal(); openComanda(saleId, true); renderComandas();
}
confirmQtdComandaItem = singleFlight('confirmQtdComandaItem', confirmQtdComandaItem);
// Monitor da cozinha: o item ainda não entregue passa a mostrar a quantidade nova (acha como o cancelamento acha).
async function ajustarQtdNaCozinha(saleId, item, antes, nova){
  const orders = state.orders.filter(o=>o.saleId===saleId && o.status!=='entregue');
  const same = x=>!x.canceled && x.productId===item.productId;
  let target = null, pos = -1;
  for(const o of orders){ const k=(o.items||[]).findIndex(x=>same(x) && item.batchId && x.batchId===item.batchId); if(k>-1){ target=o; pos=k; break; } }
  if(!target) for(const o of orders){ const k=(o.items||[]).findIndex(x=>same(x) && !x.batchId && x.name===item.name && Number(x.qty)===Number(antes)); if(k>-1){ target=o; pos=k; break; } }
  if(!target) return;
  const items = target.items.map((x,k)=>k===pos?{...x, qty:nova}:x);
  try{ await OrdersStore.setItems(target.id, items); renderAll(); }
  catch(e){ console.error('Falha ao mudar a quantidade no Monitor', e); toast('Quantidade alterada, mas o Monitor não foi avisado. Avise a cozinha.'); }
}
// 10/12 (pedido do dono): tirar item que JÁ FOI PARA A COZINHA (cancelar ou diminuir a quantidade) só com o PIN de
// um administrador, digitado na própria janela, mesmo com o administrador logado. Item pendente não muda.
function adminPinCampos(px){
  const admins = (state.users||[]).filter(u=>u.role==='admin' && u.active!==false);
  const def = currentUser && currentUser.role==='admin' ? currentUser.id : '';
  return `<div class="row"><div class="field"><label for="${px}Admin">Administrador que autoriza</label><select id="${px}Admin">${admins.map(u=>`<option value="${h(u.id)}" ${u.id===def?'selected':''}>${h(u.name)}</option>`).join('')}</select></div>`
    + `<div class="field"><label for="${px}Pin">PIN do administrador</label><input id="${px}Pin" type="password" inputmode="numeric" autocomplete="off" maxlength="64"></div></div>`
    + `<p class="sub cmd-perigo" id="${px}Err" role="alert"></p>`;
}
// Confere o PIN. Devolve o nome de quem autorizou, ou null (com o erro na janela).
async function adminPinConfere(px){
  const err = document.getElementById(px+'Err'), pinEl = document.getElementById(px+'Pin');
  const admin = (state.users||[]).find(u=>u.id===(document.getElementById(px+'Admin')||{}).value), pin = pinEl ? pinEl.value : '';
  const falha = m=>{ if(err) err.textContent = m; if(pinEl){ pinEl.value = ''; pinEl.focus(); } return null; };
  if(!admin) return falha('Nenhum administrador cadastrado para autorizar.');
  if(!pin) return falha('Digite o PIN do administrador.');
  if(err) err.textContent = '';
  try{
    if(isCloudMode()){
      const r = await staffAuthCall({ action:'verify', staff_id:admin.id, pin });
      if(r.error) return falha(r.error);
      if(!r.data || r.data.role!=='admin') return falha('Este PIN não é de administrador.');
      return admin.name || r.data.name;
    }
    return String(admin.pin||'')===String(pin) ? admin.name : falha('PIN incorreto.');
  }catch(e){ return falha('Não foi possível conferir o PIN agora. Tente de novo.'); }
}
function openCancelComandaItem(idx){
  const saleId = currentSaleDraft&&currentSaleDraft.id; if(!saleId) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(s.locked){ toast('Este pedido está bloqueado. Desbloqueie antes de cancelar um item.'); return; }
  const item = (currentSaleDraft.items||[])[idx]; if(!item || item.canceled) return;
  cancelItemIdx = idx;
  openModal('Cancelar item', `
    <p class="sub">${h(item.name)} · ${h(itemQtyLabel(item))} ${fmt(item.price)} — lançado por ${h(item.addedBy||'—')} em ${item.addedAt?reportDateTime(item.addedAt):'—'}</p>
    <p class="sub cmd-perigo"><b>Esta ação não pode ser desfeita.</b> O valor sai do total da comanda e o insumo consumido é devolvido ao estoque.</p>
    <div class="field"><label>Motivo (opcional)</label><input id="cancelItemReason" placeholder="Ex: lançado errado, cliente desistiu..."></div>
    ${item.sent ? adminPinCampos('cancelItem') : ''}
    <div class="row">
      <button class="btn" onclick="openComanda(${jsArg(saleId)},true)">Voltar</button>
      <button class="btn btn-danger-solid" id="cancelItemConfirmBtn">Confirmar cancelamento</button>
    </div>
  `);
  document.getElementById('cancelItemConfirmBtn').onclick = confirmCancelComandaItem;
}
async function confirmCancelComandaItem(){
  const saleId = currentSaleDraft&&currentSaleDraft.id; if(!saleId) return;
  const item = (currentSaleDraft.items||[])[cancelItemIdx]; if(!item || item.canceled) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  const reason = (document.getElementById('cancelItemReason').value||'').trim();
  let autorizou = '';
  if(item.sent){ autorizou = await adminPinConfere('cancelItem'); if(!autorizou) return; }
  if(!await restoreInsumosForItems([item])){ toast('Falha ao devolver o estoque. Tente novamente.'); return; }
  item.canceled = true; item.canceledAt = new Date().toISOString(); item.canceledBy = currentUser.name; item.canceledReason = reason;
  await commitSaleChange(saleId, cur=>{ cur.items=mergeDraftItems(cur.items, currentSaleDraft.items).items; cur.total=saleTotal(cur.items); });
  if(item.sent) await markKitchenItemCanceled(saleId, item);
  logAction('Item cancelado: '+item.name+' x'+item.qty+' — pedido #'+(s.orderNumber||saleId)+(reason?' — motivo: '+reason:'')+(autorizou?' — autorizado por '+autorizou:''));
  toast('Item cancelado e estoque devolvido.');
  cancelItemIdx = null;
  closeModal(); openComanda(saleId, true); renderComandas();
}
confirmCancelComandaItem = singleFlight('confirmCancelComandaItem', confirmCancelComandaItem);
// OP-09: marca no Monitor o item cancelado na comanda, para a cozinha não preparar.
// Acha pelo lote (batchId); pedidos de antes desse vínculo, pelo produto, nome e quantidade.
async function markKitchenItemCanceled(saleId, item){
  const orders = state.orders.filter(o=>o.saleId===saleId && o.status!=='entregue');
  const same = x=>!x.canceled && x.productId===item.productId;
  let target = null, pos = -1;
  for(const o of orders){ const k=(o.items||[]).findIndex(x=>same(x) && item.batchId && x.batchId===item.batchId); if(k>-1){ target=o; pos=k; break; } }
  if(!target) for(const o of orders){ const k=(o.items||[]).findIndex(x=>same(x) && !x.batchId && x.name===item.name && Number(x.qty)===Number(item.qty)); if(k>-1){ target=o; pos=k; break; } }
  if(!target) return;
  const items = target.items.map((x,k)=>k===pos?{...x, canceled:true, canceledAt:new Date().toISOString()}:x);
  try{ await OrdersStore.setItems(target.id, items); renderAll(); }
  catch(e){ console.error('Falha ao marcar cancelamento no Monitor', e); toast('Item cancelado, mas o Monitor não foi avisado. Avise a cozinha.'); }
}
let cancelComandaSaleId = null;
// 10/12 (dono): comanda com item que já foi para a cozinha só cancela com o PIN de um administrador (como o item);
// sem nada enviado, cancela como antes (permissão de cancelamento).
function comandaTemEnviado(s){ return (s.items||[]).some(i=>i.sent && !i.canceled); }
function openCancelComanda(saleId){
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  const pedePin = comandaTemEnviado(s);
  if(!pedePin && !requirePerm('cancelar-comanda')) return;
  if(s.locked){ toast('Este pedido está bloqueado. Desbloqueie antes de cancelar.'); return; }
  if(s.status!=='open'){ toast('Este pedido já está fechado.'); return; }
  if(comandaPartialPaid(s)>TOLERANCIA_CENTAVO){ toast('Esta comanda tem pagamento parcial de '+fmt(comandaPartialPaid(s))+'. Estorne os pagamentos parciais antes de cancelar.'); return; }
  cancelComandaSaleId = saleId;
  const activeItems = (currentSaleDraft.items||[]).filter(i=>!i.canceled);
  openModal('Cancelar comanda inteira', `
    <p class="sub">${activeItems.length} item(ns) ativo(s) — total atual <b>${fmt(saleTotal(currentSaleDraft.items))}</b>.</p>
    <p class="sub cmd-perigo"><b>Esta ação não pode ser desfeita.</b> Todos os itens ainda não cancelados desta comanda são cancelados de uma vez, o insumo consumido é devolvido ao estoque e a comanda inteira sai da lista de mesas/comandas em aberto.</p>
    <div class="field"><label>Motivo (opcional)</label><input id="cancelComandaReason" placeholder="Ex: pedido duplicado, cliente desistiu..."></div>
    ${pedePin ? adminPinCampos('cancelComanda') : ''}
    <div class="row">
      <button class="btn" onclick="openComanda(${jsArg(saleId)},true)">Voltar</button>
      <button class="btn btn-danger-solid" id="cancelComandaConfirmBtn">Confirmar cancelamento</button>
    </div>
  `);
  document.getElementById('cancelComandaConfirmBtn').onclick = confirmCancelComanda;
}
async function confirmCancelComanda(){
  const saleId = cancelComandaSaleId; if(!saleId) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  const reason = (document.getElementById('cancelComandaReason').value||'').trim();
  const activeItems = (s.items||[]).filter(i=>!i.canceled);
  const sentItems = activeItems.filter(i=>i.sent);
  let autorizou = '';
  if(sentItems.length){ autorizou = await adminPinConfere('cancelComanda'); if(!autorizou) return; }
  else if(!requirePerm('cancelar-comanda')) return;
  if(sentItems.length && !await restoreInsumosForItems(sentItems)){ toast('Falha ao devolver o estoque. Tente novamente.'); return; }
  await OrdersStore.cancelBySale(saleId);
  const now = new Date().toISOString();
  activeItems.forEach(i=>{ i.canceled=true; i.canceledAt=now; i.canceledBy=currentUser.name; i.canceledReason=reason||'Comanda cancelada'; });
  s.status = 'closed'; s.canceled = true; s.canceledAt = now; s.canceledBy = currentUser.name; s.canceledReason = reason; s.closedAt = now;
  s.total = saleTotal(s.items);
  save('sales');
  logAction('Comanda cancelada — pedido #'+(s.orderNumber||saleId)+(reason?' — motivo: '+reason:'')+(autorizou?' — autorizado por '+autorizou:''));
  toast('Comanda cancelada e estoque devolvido.');
  cancelComandaSaleId = null;
  closeModal(); renderAll();
}
confirmCancelComanda = singleFlight('confirmCancelComanda', confirmCancelComanda);
function renderComandaQuickSearch(q){
  const el = document.getElementById('comandaQuickSearchResults'); if(!el) return;
  const query = String(q||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(!query){ el.style.display='none'; el.innerHTML=''; return; }
  const list = state.products.filter(p=>p.active!==false && p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(query)).slice(0,24);
  el.style.display = '';
  el.innerHTML = list.length ? list.map(p=>{
    const av = productAvailable(p); const out = av!==Infinity && av<=0;
    const inCart = cartProductQty(comandaQuickCart,p.id);
    return `<button class="btn np-prod-btn ${inCart?'has-qty':''}" ${out?'disabled':''} onclick="quickCartAdd(${jsArg(p.id)})">${inCart?`<span class="np-qty-badge">${inCart}</span>`:''}<span class="np-prod-name">${h(p.name)}</span><span class="mono np-prod-price">${productSalePriceLabel(p,'mobile')}</span></button>`;
  }).join('') : '<p class="np-empty">Nenhum produto encontrado.</p>';
}
let comandaQuickCart = [];
function quickCartAdd(productId){
  const saleId = currentSaleDraft&&currentSaleDraft.id; if(!saleId) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(s.locked){ toast('Este pedido está bloqueado.'); return; }
  const p = state.products.find(x=>x.id===productId);
  if(!p || p.active===false){ toast('Este produto não está mais disponível no catálogo.'); return; }
  cartAddProduct(comandaQuickCart, productId, ()=>{
    renderComandaQuickSearch(document.getElementById('comandaQuickSearch')?.value||'');
    renderComandaQuickCart();
  });
}
function quickCartChangeQty(idx,delta){
  const it = comandaQuickCart[idx]; if(!it) return;
  if(it.weight){ if(delta>0) return; delta=-it.qty; } // venda por peso, 05/11: peça não aumenta; − tira
  it.qty+=delta; if(it.qty<=0) comandaQuickCart.splice(idx,1);
  renderComandaQuickSearch(document.getElementById('comandaQuickSearch')?.value||'');
  renderComandaQuickCart();
}
function quickCartChangeCopos(idx,delta){
  const it = comandaQuickCart[idx]; if(!it) return;
  it.copos = Math.max(0, (it.copos||0)+delta);
  renderComandaQuickCart();
}
function renderComandaQuickCart(){
  const wrap = document.getElementById('comandaQuickCartWrap'); if(!wrap) return;
  if(!comandaQuickCart.length){ wrap.style.display='none'; wrap.innerHTML=''; return; }
  wrap.style.display='';
  const total = comandaQuickCart.reduce((a,i)=>a+i.price*i.qty,0);
  const qty = comandaQuickCart.reduce((a,i)=>a+i.qty,0);
  wrap.innerHTML = `<div class="np-cart cmd-separa">
    ${comandaQuickCart.map((i,idx)=>`
      <div class="item-line cmd-quebra">
        <span>${h(itemNomeTela(i))}${i.weight?`<small class="cmd-detalhe">${h(i.notes||'')}</small>`:cartLineOptionsHtml(i,'display:block;color:var(--c-text-3)')+`<button type="button" class="link-btn np-editar" onclick="quickCartEdit(${idx})">Editar</button>`}</span>
        <div class="qty-ctrl">${i.weight?`<span class="mono">${fmtKg(i.weight.kg)}</span><button onclick="quickCartChangeQty(${idx},-1)" aria-label="Tirar peça"><span class="b-ic" aria-hidden="true">${ICN.x}</span></button>`:`<button onclick="quickCartChangeQty(${idx},-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button><span class="mono">${i.qty}</span>
        <button onclick="quickCartChangeQty(${idx},1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button>`}
        <span class="mono cmd-valor">${fmt(i.price*i.qty)}</span></div>
        ${i.copos!=null?`<div class="qty-ctrl cmd-copos"><span class="sub cmd-mr6">Quantidade de copos:</span><button onclick="quickCartChangeCopos(${idx},-1)" aria-label="Diminuir"><span class="b-ic" aria-hidden="true">${ICN.minus}</span></button><span class="mono">${i.copos||0}</span><button onclick="quickCartChangeCopos(${idx},1)" aria-label="Aumentar"><span class="b-ic" aria-hidden="true">${ICN.plus}</span></button></div>`:''}
      </div>`).join('')}
    ${levarJuntoBox(comandaQuickCart,'quick')}
    <div class="np-total"><span>Total</span><span class="mono">${fmt(total)}</span></div>
    ${fichaModoHtml()}
    <button class="btn btn-primary cmd-btn-largo" onclick="openComandaQuickAddConfirm()">Adicionar e enviar pra cozinha (${qty} ${qty===1?'item':'itens'})</button>
  </div>`;
}
function openComandaQuickAddConfirm(){
  const saleId = currentSaleDraft&&currentSaleDraft.id; if(!saleId) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(s.locked){ toast('Este pedido está bloqueado.'); return; }
  if(!comandaQuickCart.length) return;
  const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
  const requesterOptions = member
    ? `<option value="">— Selecione —</option><option value="holder:${member.id}" ${memberBlockedByDebt(member)?'disabled':''}>Titular — ${h(member.name)}${memberBlockedByDebt(member)?' (bloqueado — deve '+fmt(member.debt)+')':''}</option>${(member.dependents||[]).map(d=>`<option value="dependent:${d.id}" ${d.canOrder===false||memberBlockedByDebt(member)?'disabled':''}>Dependente — ${h(d.name)}${d.canOrder===false?' (bloqueado)':memberBlockedByDebt(member)?' (bloqueado — cota com pendência)':''}</option>`).join('')}`
    : `<option value="guest">${h(s.customerName||'Cliente avulso')}</option>`;
  const requesterSection = member ? `
    <div class="field">
      <label class="np-label">Quem está pedindo *</label>
      <select id="comandaQuickAddRequester">${requesterOptions}</select>
      <p id="comandaQuickAddRequesterWarn" class="sub cmd-erro" style="display:none">Esta pessoa está bloqueada para consumir nesta cota.</p>
    </div>` : `<select id="comandaQuickAddRequester" style="display:none">${requesterOptions}</select>`;
  const itemsSummary = comandaQuickCart.map(i=>`${i.qty}x ${h(i.name)}`).join(', ');
  // Local obrigatório (15/11): o lançamento rápido pergunta o local. Começa sem nada escolhido
  // (decisão do dono: a mesa da comanda não é onde entregar).
  const localSection = localEntregaObrigatorio() ? `
    <div class="field">
      <label class="np-label" for="comandaQuickAddLocalBusca">Local de entrega *</label>
      ${localBuscaHtml('comandaQuickAddLocal', '')}
    </div>` : '';
  openModal('Adicionar Produtos', `
    <p class="sub">${itemsSummary}</p>
    ${requesterSection}${localSection}
    <div class="field">
      <label class="np-label" for="comandaQuickAddObs">Observação do pedido</label>
      <input id="comandaQuickAddObs" maxlength="200" placeholder="Ex.: sem cebola, ponto da carne..." autocomplete="off">
    </div>
    <div class="row">
      <button class="btn" onclick="openComanda(${jsArg(saleId)},true)">Voltar</button>
      <button class="btn btn-primary" id="comandaQuickAddConfirmBtn">Confirmar e enviar pra cozinha</button>
    </div>
  `);
  const reqEl = document.getElementById('comandaQuickAddRequester');
  if(member) reqEl.onchange = (e)=>{
    const opt = e.target.selectedOptions[0];
    document.getElementById('comandaQuickAddRequesterWarn').style.display = opt&&opt.disabled ? 'block':'none';
  };
  document.getElementById('comandaQuickAddConfirmBtn').onclick = confirmComandaQuickAdd;
}
async function confirmComandaQuickAdd(){
  const saleId = currentSaleDraft&&currentSaleDraft.id; if(!saleId) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(!comandaAcceptsOrders(s)) return;
  if(!comandaQuickCart.length) return;
  const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
  const reqValue = document.getElementById('comandaQuickAddRequester').value;
  if(!reqValue){ toast('Selecione quem está pedindo.'); return; }
  let requester;
  if(reqValue==='guest') requester={id:null,name:s.customerName||'Cliente avulso',type:'avulso',canOrder:true};
  else if(reqValue.startsWith('holder:')) requester={id:member.id,name:member.name,type:'titular',canOrder:true};
  else { const depId=reqValue.split(':')[1], dep=(member.dependents||[]).find(d=>d.id===depId); requester={id:dep&&dep.id,name:dep&&dep.name||'Dependente',type:'dependente',canOrder:!!dep&&dep.canOrder!==false}; }
  if(!requester.canOrder){ toast('Esta pessoa está bloqueada para consumir nesta cota.'); return; }
  // Desligado (ou modal antigo sem o select): segue com a mesa da comanda, como antes.
  const local = document.getElementById('comandaQuickAddLocal') ? localEntregaLido('comandaQuickAddLocal') : (s.local||'');
  if(local===null) return;
  const who = requester.name;
  const origem = currentUser.origem||'caixa';
  const items = comandaQuickCart.map(i=>({...i, lineId:uid(), sent:false, addedAt:new Date().toISOString(), addedBy:currentUser.name, local, requesterId:requester.id, requesterName:who, requesterType:requester.type}));
  applyLevarJunto(items, levarJunto.quick);
  applyObsPedido(items, document.getElementById('comandaQuickAddObs')?.value);
  if(!await sendItemsToKitchen(saleId, items, who, 'comanda', local)) return;
  items.forEach(i=>i.sent=true);
  await commitSaleChange(s.id, cur=>{ cur.items=[...(cur.items||[]), ...items]; cur.total=saleTotal(cur.items); });
  const groups = {};
  items.forEach(i=>{ const key=i.estacao||'cozinha'; (groups[key]=groups[key]||[]).push(i); });
  const printJobs = Object.keys(groups).map(estacao=>{
    const printer = resolvePrinterFor(estacao, origem);
    return { estacao, items:groups[estacao], printer: printer?printer.nome:null };
  });
  logAction('Produto(s) adicionado(s) via busca na comanda: '+items.map(i=>i.qty+'x '+i.name).join(', ')+' para '+who+' — pedido #'+(s.orderNumber||saleId));
  printNovoPedidoTickets(who, member?member.code:'', local, printJobs, s.orderNumber, { perguntarFichas:true });
  toast('Item adicionado à comanda.'); // UX lote 3: ver o toast de 'Pedido confirmado.'
  comandaQuickCart = []; levarJunto.quick=false;
  closeModal(); openComanda(saleId, true); renderComandas();
}
function openReorderComandaBatch(batchKey){
  const saleId = currentSaleDraft&&currentSaleDraft.id; if(!saleId) return;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(s.locked){ toast('Este pedido está bloqueado.'); return; }
  const batchItems = (currentSaleDraft.items||[]).filter((it,idx)=>!it.canceled && comandaItemBatchKey(it,idx)===batchKey);
  if(!batchItems.length){ toast('Nenhum item ativo neste pedido para repetir.'); return; }
  comandaQuickCart = []; levarJunto.quick=false;
  let skipped = 0, changed = 0, pesadas = 0;
  batchItems.forEach(item=>{
    // Venda por peso, 05/11: peça não se repete (cartAddLine a lançaria pelo preço do quilo, sem peso).
    if(item.weight){ pesadas++; return; }
    const product = state.products.find(p=>p.id===item.productId);
    if(!product || product.active===false){ skipped++; return; }
    // Tamanho/opções: refaz com o preço atual; se algo sumiu ou foi pausado, o item é pulado.
    const rb = rebuildRepeatChoice(item, product);
    if(!rb){ changed++; return; }
    cartAddLine(comandaQuickCart, product, rb.choice, item.qty, item.copos);
  });
  if(pesadas) toast('Carne por peso: lance a peça nova pelo peso.');
  if(!comandaQuickCart.length){ if(pesadas&&!changed&&!skipped) return; toast(changed&&!skipped ? changed+' item(ns) mudaram no cadastro e foram ignorados.' : 'Nenhum destes produtos está mais disponível no catálogo.'); return; }
  if(skipped) toast(skipped+' item(ns) deste pedido não está(ão) mais disponível(is) e foi(ram) ignorado(s).');
  if(changed) toast(changed+' item(ns) mudaram no cadastro e foram ignorados.');
  renderComandaQuickCart();
  openComandaQuickAddConfirm();
}
function reprintComandaItem(idx){
  if(usuarioSemImpressao()){ avisarSemImpressao(); return; }
  const item = (currentSaleDraft.items||[])[idx]; if(!item || item.weight) return; // venda por peso, 05/11: peça não tem ficha de preparo
  const product = state.products.find(p=>p.id===item.productId);
  const estacao = item.estacao || (product&&product.estacao) || 'cozinha';
  if(!saidaTemImpressao(estacao)){ toast('Esta estação está configurada como "só tela" — não imprime.'); return; }
  const origem = currentUser.origem || 'caixa';
  const printer = resolvePrinterFor(estacao, origem);
  const who = item.requesterName || currentSaleDraft.customerName || 'Cliente';
  const reprintMember = currentSaleDraft.memberId ? state.members.find(m=>m.id===currentSaleDraft.memberId) : null;
  const reprintSale = state.sales.find(x=>x.id===currentSaleDraft.id);
  printSingleTicket(who, reprintMember?reprintMember.code:'', item.local||currentSaleDraft.local||(reprintSale&&reprintSale.local)||'', estacao, printer?printer.nome:null, [item], null); // 15/11: com o local do item
  toast('Reimpressão enviada.');
}
