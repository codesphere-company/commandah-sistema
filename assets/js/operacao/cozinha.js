/* ============ COZINHA (KDS) ============ */
// Ficha por 1 unidade do item: formato 2 = ficha do tamanho (ou do produto/combo sem tamanho) + opções;
// formato antigo = ficha do produto + complementos. Fonte única de estoque, custo e relatório de insumos.
function itemUnitRecipe(p,it){
  const v2=it&&it.customization&&it.customization.v===2;
  // 02/12: produto que deixou de ter tamanhos: o item antigo (vendido com tamanho) usa a ficha do produto.
  const temTamanho=v2&&it.customization.sizeId&&(!p||p.gradeId||(p.sizes&&p.sizes[it.customization.sizeId]));
  const base=temTamanho?[]:effectiveProductRecipe(p);
  if(v2) return base.concat(itemRecipe(p,it));
  let out=base.slice();
  ((it&&it.customization&&it.customization.complementIds)||[]).forEach(id=>{
    const complement=state.complementos.find(x=>x.id===id);
    out=out.concat((complement&&complement.recipe)||[]);
  });
  return out;
}
function requiredInsumosForItems(items){
  const required = {};
  items.forEach(it=>{
    const p=state.products.find(x=>x.id===it.productId);
    itemUnitRecipe(p,it).forEach(r=>required[r.insumoId]=(required[r.insumoId]||0)+(Number(r.qty)||0)*itemStockQty(it)); // venda por peso, 05/11: peça pesada baixa o estoque em kg
  });
  return required;
}
function canFulfillItems(items){
  return Object.entries(requiredInsumosForItems(items)).every(([id,qty])=>{
    const ins=state.insumos.find(x=>x.id===id);
    if(ins && ins.vendeSemEstoque) return true; // t-estoque: produto controlado vende mesmo sem estoque (fica negativo)
    return ins && Number(ins.stock)>=qty-1e-9;
  });
}
async function consumeInsumosForItems(items){
  const required = requiredInsumosForItems(items);
  if(!Object.keys(required).length) return true;
  if(isCloudMode()){
    // Baixa atomica no servidor (RPC consume_insumos): trava a linha de cantina2:insumos,
    // confere se da pra atender TUDO antes de descontar (tudo ou nada), e devolve os
    // numeros de antes/depois reais pra montar o log de auditoria sem recalcular no cliente.
    const { data, error } = await supabaseClient.rpc('consume_insumos', { p_consumptions: required });
    if(error) return false;
    (data||[]).forEach(m=>{
      const ins = state.insumos.find(x=>x.id===m.insumoId);
      if(ins){ ins.stock = m.after; markInsumoServerStock(ins.id, m.after); }
      state.stockMovements.unshift({id:uid(),insumoId:m.insumoId,name:ins?ins.name:'',unit:ins?ins.unit:'',type:'saida',operation:'Baixa por venda',before:m.before,qty:m.qty,after:m.after,user:currentUser?currentUser.name:'—',at:new Date().toISOString()});
    });
    save('stockMovements');
    return true;
  }
  if(!canFulfillItems(items)) return false;
  Object.entries(required).forEach(([id,qty])=>{
    const ins = state.insumos.find(x=>x.id===id);
    if(ins){const before=Number(ins.stock)||0;ins.stock=before-qty;state.stockMovements.unshift({id:uid(),insumoId:ins.id,name:ins.name,unit:ins.unit,type:'saida',operation:'Baixa por venda',before,qty,after:ins.stock,user:currentUser?currentUser.name:'—',at:new Date().toISOString()});}
  });
  save('insumos');save('stockMovements');
  return true;
}
/* Estorno de estoque pro cancelamento de item já enviado (changeDraftQty barra edição
   de item enviado; este é o caminho de correção quando o lançamento foi errado). Espelha
   consumeInsumosForItems, mas soma em vez de descontar — não há checagem de "estoque
   insuficiente" porque devolver insumo nunca fica negativo. */
async function restoreInsumosForItems(items){
  const required = requiredInsumosForItems(items);
  if(!Object.keys(required).length) return true;
  if(isCloudMode()){
    const { data, error } = await supabaseClient.rpc('restore_insumos', { p_consumptions: required });
    if(error) return false;
    (data||[]).forEach(m=>{
      const ins = state.insumos.find(x=>x.id===m.insumoId);
      if(ins){ ins.stock = m.after; markInsumoServerStock(ins.id, m.after); }
      state.stockMovements.unshift({id:uid(),insumoId:m.insumoId,name:ins?ins.name:'',unit:ins?ins.unit:'',type:'entrada',operation:'Estorno por cancelamento de item',before:m.before,qty:m.qty,after:m.after,user:currentUser?currentUser.name:'—',at:new Date().toISOString()});
    });
    save('stockMovements');
    return true;
  }
  Object.entries(required).forEach(([insumoId,qty])=>{
    const ins = state.insumos.find(x=>x.id===insumoId);
    if(ins){const before=Number(ins.stock)||0;ins.stock=before+qty;state.stockMovements.unshift({id:uid(),insumoId:ins.id,name:ins.name,unit:ins.unit,type:'entrada',operation:'Estorno por cancelamento de item',before,qty,after:ins.stock,user:currentUser?currentUser.name:'—',at:new Date().toISOString()});}
  });
  save('insumos');save('stockMovements');
  return true;
}
// OP-10: pedido novo só entra em comanda aberta. Se o caixa fechou ou cancelou a
// comanda enquanto o garçom montava o pedido, nada vai para a cozinha nem baixa
// estoque numa conta que ninguém mais vai cobrar.
/* OP-01 (auditoria 07/10): cada aparelho gravava a lista inteira de vendas a partir
   da cópia que tinha na memória (até 6 s velha). O caixa fechando ou cancelando um
   item gravava por cima do que o garçom tinha acabado de lançar: o item saía na
   cozinha e sumia da conta. Agora as gravações de comanda buscam a lista mais nova
   no servidor e JUNTAM os itens pela identidade (lineId; itens antigos, por produto +
   horário + nome + quem lançou). A solução definitiva é vendas em tabela (EST-01). */
function comandaItemKey(i){ return i.lineId || [i.productId||'', i.addedAt||'', i.name||'', i.addedBy||''].join('|'); }
async function fetchFreshSales(){
  try{ await (saveQueues.sales||Promise.resolve()); }catch(e){}
  if(isCloudMode()){
    try{ mergeSalesChanges(await SalesStore.changes()); return state.sales; }
    catch(e){ return null; }
  }
  try{ const r = await storageApi.get(STORE.sales); return r ? JSON.parse(r.value) : []; }
  catch(e){ return null; }
}
// Aplica a mudança na versão mais nova da venda e grava. Se mutate devolver false, não grava.
// Sem rede, cai no estado local (comportamento antigo) e o aviso de falha de gravação aparece.
async function commitSaleChange(saleId, mutate){
  const fresh = await fetchFreshSales();
  if(fresh) state.sales = fresh;
  const cur = state.sales.find(x=>x.id===saleId);
  if(!cur) return null;
  if(mutate(cur)===false) return cur;
  await save('sales');
  return cur;
}
// O rascunho deste aparelho vale para os itens que ele conhece; os que chegaram de outro
// aparelho (extras) entram no fim.
function mergeDraftItems(serverItems, draftItems){
  const keys = new Set((draftItems||[]).map(comandaItemKey));
  const extras = (serverItems||[]).filter(i=>!keys.has(comandaItemKey(i)));
  return { items:[...(draftItems||[]), ...extras], extras };
}
/* OP-13 (decisão do dono: fazer): pagamento parcial de comanda. Quem paga a sua parte e vai
   embora fica registrado na comanda aberta; o fechamento cobra só o que falta. */
function comandaPartialPaid(s){ return Math.round(((s&&s.partialPayments)||[]).filter(p=>!p.reversed).reduce((t,p)=>t+(Number(p.amount)||0),0)*100)/100; }
function openPartialPayment(saleId){
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(!state.cashSession){ toast('Abra o caixa para receber pagamento.'); return; }
  if(caixaTravadoAqui()){ toast(textoCaixaTravado()); return; } // caixa por operador (13/11): travado não recebe pagamento
  const items = (currentSaleDraft && currentSaleDraft.id===saleId) ? currentSaleDraft.items : s.items;
  const due = comandaOpenDue(s, items);
  if(due<=TOLERANCIA_CENTAVO){ toast('Não há saldo a receber nesta comanda.'); return; }
  const methods = methodConfig().filter(m=>m.method!=='fiado');
  openModal('Receber pagamento parcial', `<p class="sub">Para quando alguém paga a sua parte e a comanda continua aberta. Em aberto agora: <b class="mono">${fmt(due)}</b>.</p>
    <div class="field"><label>Valor recebido</label><input id="ppAmount" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0,00"></div>
    <div class="field"><label>Forma de pagamento</label><select id="ppMethod" onchange="ppMaquininhas()">${methods.map(m=>`<option value="${h(m.method)}">${h(m.label)}</option>`).join('')}</select></div>
    <div class="field" id="ppMaqBox" hidden><label for="ppMaq">Maquininha</label><select id="ppMaq"></select></div>
    <div class="field"><label>Quem pagou (opcional)</label><input id="ppWho" placeholder="Ex.: João, amigo do titular"></div>
    <div class="row"><button class="btn" onclick="openComanda(${jsArg(saleId)},true)">Voltar</button><button class="btn btn-primary" id="ppSave">Registrar pagamento parcial</button></div>`);
  document.getElementById('ppSave').onclick = ()=>savePartialPayment(saleId);
  ppMaquininhas();
  setTimeout(()=>document.getElementById('ppAmount')?.focus(),50);
}
// 08/12 (dono: "o recebimento de pagamento parcial não está indo para a TEF"): o Receber parcial não tinha
// maquininha. Agora tem a mesma escolha do Dividir por produto (padrão do colaborador ou do caixa deste aparelho)
// e, com a maquininha integrada, o valor vai para ela e o parcial só é lançado aprovado.
function ppMaquininhas(){
  const sel = document.getElementById('ppMethod'), box = document.getElementById('ppMaqBox'), maqSel = document.getElementById('ppMaq');
  if(!sel || !box || !maqSel || typeof maquininhasAqui!=='function') return;
  const method = sel.value, credito = blocoDoMetodo(method)==='credito', ops = [];
  maquininhasAqui(method).forEach(m=>(credito ? opcoesDeParcelas(m) : [1]).forEach(n=>ops.push({ v:m.id+'|'+n, t:m.nome+(n>1?' · '+n+'x':credito?' · à vista':'') })));
  box.hidden = !ops.length;
  maqSel.innerHTML = (ops.length>1?'<option value="">— Escolha —</option>':'')+ops.map(o=>`<option value="${h(o.v)}">${h(o.t)}</option>`).join('');
  const pad = typeof maquininhaPadraoAqui==='function' ? maquininhaPadraoAqui(method) : null;
  if(pad && ops.some(o=>o.v===pad.id+'|1')) maqSel.value = pad.id+'|1';
}
async function savePartialPayment(saleId){
  const amount = arredondaCentavos(parseFloat(document.getElementById('ppAmount').value));
  const method = document.getElementById('ppMethod').value, who = document.getElementById('ppWho').value.trim();
  if(!Number.isFinite(amount)||amount<=0){ toast('Informe o valor recebido.'); return; }
  const [maqId, nParc] = String(document.getElementById('ppMaq')?.value||'').split('|');
  let maq = maqId && typeof retratoMaquininha==='function' ? retratoMaquininha(method, maqId, Number(nParc)||1) : null;
  let tef = null;
  if(maq && maquininhaNoCaixa() && typeof cobrarValorNaMaquininha==='function'){
    cobMaqLimparCache();
    const term = await terminalDaMaquininha(maq.maquininhaId);
    if(term){
      if(!state.cashSession){ toast('Abra o caixa para receber pagamento.'); return; }
      if(caixaTravadoAqui()){ toast(textoCaixaTravado()); return; }
      // Antes de cobrar, confere no servidor: comanda fechada em outro aparelho ou valor acima do aberto não vai à maquininha.
      const fresh = await fetchFreshSales(); if(fresh) state.sales = fresh;
      const c0 = state.sales.find(x=>x.id===saleId);
      if(!c0 || c0.status!=='open' || c0.canceled){ toast('Esta comanda já foi fechada ou cancelada em outro aparelho.'); return; }
      const due0 = comandaOpenDue(c0);
      if(amount > due0+TOLERANCIA_CENTAVO){ toast('O valor passa do que está em aberto ('+fmt(due0)+').'); return; }
      const m = (state.maquininhas||[]).find(x=>x.id===maq.maquininhaId);
      tef = await cobrarValorNaMaquininha({ method, valor:amount, maq:m, term, parcelas:maq.parcelas||1, origemId:saleId, chave:'venda:'+saleId+':parcial', sub:'Parcial da comanda #'+(c0.orderNumber||'') });
      if(tef===null) return;
      if(tef) maq = { ...maq, maquininhaNome:tef.maquininhaNome, parcelas:tef.parcelas, ...(tef.taxaPct!=null?{ taxaPct:tef.taxaPct, prazoDias:tef.prazoDias }:{}) };
    }
  }
  const extraTef = tef ? { cobrancaId:tef.cobrancaId, bandeira:tef.bandeira, nsu:tef.nsu, autorizacao:tef.autorizacao } : {};
  const cur = await registrarParcial(saleId, { amount, method, who, extra:{ ...(maq||{}), ...extraTef } });
  if(tef && tef.cobrancaId){
    if(!cur){ toast('Pago na maquininha, mas o parcial não foi lançado na comanda. O administrador confere em Financeiro › Cobranças.', 'erro'); return; }
    recebimentosChamar({ acao:'vincular', ids:[tef.cobrancaId], vinculo:saleId }).then(r=>{ if(r && r.falha) console.warn('[parcial TEF] vincular:', r.falha); });
  }
  if(cur) openComanda(saleId, true);
}
// Grava o parcial (valor digitado ou divisão por produto): comanda, caixa e log. Devolve a comanda ou null.
// extra: campos a mais no pagamento; conferir(c): texto de recusa com a comanda fresca.
async function registrarParcial(saleId, { amount, method, who, extra, conferir }){
  if(!state.cashSession){ toast('Abra o caixa para receber pagamento.'); return null; }
  if(caixaTravadoAqui()){ toast(textoCaixaTravado()); return null; }
  const pay = { id:uid(), method, amount, who, ...taxaDaForma(method), /* t-taxa: taxa e prazo da hora do recebimento */ at:new Date().toISOString(), operatorId:currentUser.id, operatorName:currentUser.name, cashSessionId:state.cashSession.id, ...(extra||{}) };
  let refused = '';
  const cur = await commitSaleChange(saleId, c=>{
    if(c.status!=='open'||c.canceled){ refused='Esta comanda já foi fechada ou cancelada em outro aparelho.'; return false; }
    const due = comandaOpenDue(c);
    if(amount > due+TOLERANCIA_CENTAVO){ refused='O valor passa do que está em aberto ('+fmt(due)+').'; return false; }
    refused = conferir ? conferir(c) : ''; if(refused) return false;
    c.partialPayments = [...(c.partialPayments||[]), pay];
  });
  if(!cur) return null;
  if(refused){ toast(refused); return null; }
  const desc = 'Pagamento parcial — pedido #'+(cur.orderNumber||saleId)+(who?' ('+who+')':'');
  state.cashMovements.unshift({id:uid(), cashSessionId:state.cashSession.id, type:'suprimento', amount, method, origin:'parcial', saleId, partialId:pay.id, reason:desc, description:desc, note:'', operatorId:currentUser.id, operatorName:currentUser.name, at:pay.at});
  save('cashMovements');
  logAction('Pagamento parcial: '+fmt(amount)+' ('+paymentMethodLabel(method)+') — pedido #'+(cur.orderNumber||saleId));
  toast('Pagamento parcial de '+fmt(amount)+' registrado.');
  return cur;
}
async function reversePartialPayment(saleId, pid){
  if(!(currentUser && (currentUser.role==='admin' || sessionIsOwner))){ toast('Só o administrador estorna pagamento parcial.'); return; }
  if(!state.cashSession){ toast('Abra o caixa para estornar (o valor sai do caixa).'); return; }
  if(caixaTravadoAqui()){ toast(textoCaixaTravado()); return; }
  const s = state.sales.find(x=>x.id===saleId); const pay = s && (s.partialPayments||[]).find(p=>p.id===pid); if(!pay||pay.reversed) return;
  if(!await askConfirm({title:'Estornar pagamento parcial de '+fmt(pay.amount)+'?', message:'O valor volta a ficar em aberto na comanda e sai do caixa.', confirmLabel:'Estornar pagamento'})) return;
  const cur = await commitSaleChange(saleId, c=>{ const p=(c.partialPayments||[]).find(x=>x.id===pid); if(!p||p.reversed) return false; p.reversed=true; p.reversedAt=new Date().toISOString(); p.reversedBy=currentUser.name; });
  if(!cur) return;
  const mv = state.cashMovements.find(m=>m.origin==='parcial' && m.partialId===pid && m.cashSessionId===state.cashSession.id);
  if(mv) state.cashMovements = state.cashMovements.filter(m=>m.id!==mv.id);
  else { const desc='Estorno de pagamento parcial — pedido #'+(cur.orderNumber||saleId); state.cashMovements.unshift({id:uid(), cashSessionId:state.cashSession.id, type:'sangria', amount:pay.amount, method:pay.method, origin:'parcial-estorno', saleId, partialId:pid, reason:desc, description:desc, note:'', operatorId:currentUser.id, operatorName:currentUser.name, at:new Date().toISOString()}); }
  save('cashMovements');
  logAction('Estorno de pagamento parcial: '+fmt(pay.amount)+' — pedido #'+(cur.orderNumber||saleId));
  toast('Pagamento parcial estornado.');
  openComanda(saleId, true);
}
function renderComandaPartials(saleId){
  const el = document.getElementById('comandaPartialWrap'); if(!el) return;
  const s = state.sales.find(x=>x.id===saleId); const list = (s&&s.partialPayments||[]).filter(p=>!p.reversed);
  if(!list.length){ el.innerHTML=''; return; }
  // 21/11: "Falta" era itens − parcial, sem o crédito do sócio e o serviço; com crédito, a faixa
  // dizia "Falta R$ 45" com o total da comanda em R$ 0. Agora é o total da tela sem a pendência anterior.
  const paid = comandaPartialPaid(s), tt = gcComandaTotals({ ...s, items: currentSaleDraft.items }), due = Math.max(0, arredondaCentavos(tt.total - tt.debt));
  const admin = currentUser && (currentUser.role==='admin' || sessionIsOwner);
  el.innerHTML = `<div class="partial-box"><div class="partial-head"><span>Já pago (parcial): <b class="mono">${fmt(paid)}</b></span><span>Falta: <b class="mono">${fmt(due)}</b></span></div>${list.map(p=>`<div class="partial-line"><span>${comandaShortTime(p.at)} · ${h(paymentMethodLabel(p.method))}${p.who?' · '+h(p.who):''}</span><span class="mono">${fmt(p.amount)}${admin?` <button class="op-mini" title="Estornar este pagamento" onclick="reversePartialPayment(${jsArg(saleId)},${jsArg(p.id)})">↩</button>`:''}</span></div>`).join('')}</div>`;
}
function comandaAcceptsOrders(s){
  if(s && s.status==='open' && !s.canceled) return true;
  toast((s&&s.canceled?'Esta comanda foi cancelada':'Esta comanda já foi fechada')+'. Nada foi enviado: abra uma nova comanda para este cliente.');
  return false;
}
function saidaModoEstacao(estacao){
  const e = state.estacoes.find(x=>x.chave===estacao);
  return e ? e.saida : (estacao==='cozinha' ? 'ambos' : 'imprime');
}
/* Horário da cozinha (pedido do dono, 31/10): um horário só, por dia da semana, em
   settings.kitchenHours = { ativo, dias: { 0..6: { fechado, abre:'HH:MM', fecha:'HH:MM' } } }.
   Fechamento menor que a abertura = passa da meia-noite (ex.: 18:00 às 02:00). Sem horário
   ligado, a cozinha conta como sempre aberta. */
const DIAS_SEMANA = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
function horarioCozinha(){ const k=(state.settings||{}).kitchenHours; return k&&k.ativo?k:null; }
function minutosDoDia(hhmm){ const m=/^(\d{1,2}):(\d{2})$/.exec(String(hhmm||'')); return m?Number(m[1])*60+Number(m[2]):null; }
function turnoCozinha(k, dia){ const c=(k.dias||{})[dia]; if(!c||c.fechado) return null; const a=minutosDoDia(c.abre), f=minutosDoDia(c.fecha); return a==null||f==null?null:{a,f}; }
function cozinhaAberta(d=new Date()){
  const k=horarioCozinha(); if(!k) return true;
  const agora=d.getHours()*60+d.getMinutes(), hoje=turnoCozinha(k,d.getDay()), ontem=turnoCozinha(k,(d.getDay()+6)%7);
  if(hoje && (hoje.f>hoje.a ? agora>=hoje.a&&agora<hoje.f : agora>=hoje.a)) return true;
  return !!(ontem && ontem.f<=ontem.a && agora<ontem.f);   // resto do turno de ontem, depois da meia-noite
}
// Minutos até a cozinha fechar, se está aberta pelo horário agora (null: fechada ou sem horário).
function minutosAteFecharCozinha(d=new Date()){
  const k=horarioCozinha(); if(!k) return null;
  const agora=d.getHours()*60+d.getMinutes(), hoje=turnoCozinha(k,d.getDay()), ontem=turnoCozinha(k,(d.getDay()+6)%7);
  if(hoje && hoje.f>hoje.a && agora>=hoje.a && agora<hoje.f) return hoje.f-agora;
  if(hoje && hoje.f<=hoje.a && agora>=hoje.a) return 1440-agora+hoje.f;     // fecha depois da meia-noite
  if(ontem && ontem.f<=ontem.a && agora<ontem.f) return ontem.f-agora;      // resto do turno de ontem
  return null;
}
const AVISO_FECHAMENTO_MIN = 15;
function proximaAberturaCozinha(d=new Date()){
  const k=horarioCozinha(); if(!k) return '';
  const agora=d.getHours()*60+d.getMinutes();
  for(let n=0;n<8;n++){ const dia=(d.getDay()+n)%7, t=turnoCozinha(k,dia); if(!t||(n===0&&t.a<=agora)) continue;
    return (n===0?'hoje':n===1?'amanhã':DIAS_SEMANA[dia].toLowerCase())+' às '+k.dias[dia].abre; }
  return '';
}
function saidaTemTela(estacao){ const m=saidaModoEstacao(estacao); return m==='ambos'||m==='tela'; }
function saidaTemImpressao(estacao){ const m=saidaModoEstacao(estacao); return m==='ambos'||m==='imprime'; }
// "Cozinha fechada" perguntado uma vez para um envio em várias remessas (Pagamento com itens de
// locais diferentes, 15/11). Devolve false se não pode ou não quer enviar.
async function confirmarCozinhaFechada(items, source){
  const temTela = (items||[]).some(i=>{ if(i.weight) return false; const product=state.products.find(p=>p.id===i.productId); return saidaTemTela(product&&product.estacao?product.estacao:'cozinha'); });
  if(!temTela || cozinhaAberta()) return true;
  const prox=proximaAberturaCozinha();
  if(source==='cardapio'||source==='totem'){ toast('A cozinha está fechada'+(prox?' (abre '+prox+')':'')+'. Os itens da cozinha não estão disponíveis agora.'); return false; }
  return !!await askConfirm({ title:'A cozinha está fechada', message:(prox?'Abre '+prox+'. ':'')+'Enviar o pedido para a cozinha mesmo assim?', confirmLabel:'Enviar mesmo assim', cancelLabel:'Voltar', danger:false });
}
// opts.cozinhaConfirmada: quem chama já perguntou "cozinha fechada" (confirmarCozinhaFechada).
async function sendItemsToKitchen(saleId, items, who, source, local, opts){
  if(!items.length) return false;
  const batchId = uid();
  items.forEach(i=>{ if(!i.batchId) i.batchId = batchId; });
  // Venda por peso, 05/11: peça pesada nunca vai ao Monitor (nem pergunta "cozinha fechada"), qualquer que seja a estação do produto.
  const monitorItems=items.filter(i=>{if(i.weight)return false;const product=state.products.find(p=>p.id===i.productId);const estacao=product&&product.estacao?product.estacao:'cozinha';return saidaTemTela(estacao);});
  // Cozinha fora do horário: caixa e garçom recebem um aviso e podem confirmar; cardápio digital
  // e totem (o próprio cliente pedindo) não enviam. Vem antes de baixar o estoque: cancelar não
  // deixa nada lançado.
  if(monitorItems.length && !cozinhaAberta() && opts && opts.cozinhaConfirmada){ /* já confirmado por quem chamou */ }
  else if(monitorItems.length && !cozinhaAberta()){
    const prox=proximaAberturaCozinha();
    if(source==='cardapio'||source==='totem'){ toast('A cozinha está fechada'+(prox?' (abre '+prox+')':'')+'. Os itens da cozinha não estão disponíveis agora.'); return false; }
    if(!await askConfirm({ title:'A cozinha está fechada', message:(prox?'Abre '+prox+'. ':'')+'Enviar o pedido para a cozinha mesmo assim?', confirmLabel:'Enviar mesmo assim', cancelLabel:'Voltar', danger:false })) return false;
  } else if(monitorItems.length){
    // Últimos 15 min do horário (pedido do dono, 31/10): aviso a quem lança, sem travar o pedido.
    const resta=minutosAteFecharCozinha();
    if(resta!=null && resta<=AVISO_FECHAMENTO_MIN) toast('Atenção: a cozinha fecha em '+resta+' min. Avise o cliente.', 'erro');
  }
  if(!await consumeInsumosForItems(items)){ toast('Estoque insuficiente para enviar todos os itens. Revise as quantidades.'); return false; }
  if(!monitorItems.length) return true;
  const order = { id:uid(), saleId, who, local: local||'', items: monitorItems.map(i=>({productId:i.productId,batchId:i.batchId||null,name:i.name,qty:i.qty,price:i.price,notes:i.notes||'',copos:i.copos,levarJunto:!!i.levarJunto,levarJuntoCom:i.levarJuntoCom||'',obsPedido:i.obsPedido||'',customization:i.customization?JSON.parse(JSON.stringify(i.customization)):null})),
    status:'pendente', statusHistory:[], createdAt:new Date().toISOString(), source };
  try{
    await OrdersStore.create(order);
  }catch(e){
    // consume_insumos ja descontou: sem estorno, o retry do operador baixaria o estoque de novo.
    console.error('Falha ao criar pedido da cozinha', e);
    try{ await restoreInsumosForItems(items); }catch(_){}
    toast('Não foi possível enviar o pedido agora. Tente de novo.');
    return false;
  }
  return true;
}
function kOrderAgeMin(createdAt){ return Math.max(0, Math.floor((Date.now()-new Date(createdAt).getTime())/60000)); }
// 10/12 (dono, visual B da TV): cartão de cor sólida pelo tempo do pedido. Azul = novo (até 5 min),
// verde a partir de 5, laranja a partir de 10, vermelho a partir de 20. A tela já se redesenha sozinha a cada poucos segundos.
const KDS_CORES_MIN = { verde:5, laranja:10, vermelho:20 };
function kOrderAgeClass(mins){ const c=KDS_CORES_MIN; return 'kc '+(mins>=c.vermelho?'kc-vermelho':mins>=c.laranja?'kc-laranja':mins>=c.verde?'kc-verde':'kc-azul'); }
function fmtOpenDuration(mins){ if(mins<60) return mins+' min'; if(mins<1440){ const hrs=Math.floor(mins/60), rest=mins%60; return hrs+'h'+(rest?String(rest).padStart(2,'0')+'min':''); } const days=Math.floor(mins/1440), hrs=Math.floor((mins%1440)/60); return days+'d'+(hrs?' '+hrs+'h':''); }
function comandaAgeClass(mins){ return mins>=120?'ctime-red':mins>=60?'ctime-yellow':'ctime-green'; }
// Quantidade de copos (pedido do dono, 10/10): vale para toda bebida, não só para produto da
// estação Bar (água e refrigerante cadastrados como "Não exige preparo" ficavam sem). Bebida é
// reconhecida pela estação, categoria ou nome; no cadastro do produto dá para forçar Sim/Não.
const DRINK_RE=/(bebida|cervej|chop+e?\b|refri|suco|[áa]gua|h2oh|drink|\bdoses?\b|vinho|espumante|whisk|vodka|\bgin\b|cacha[çc]a|caipirinha|caipiroska|caipivodka|energ[ée]tico|destilad|long ?neck|\bcoca\b|guaran[áa]|\bsoda\b|t[ôo]nica|isot[ôo]nico|gatorade|heineken|stella|amstel|brahma|skol|budweiser|corona|spaten|eisenbahn|\bbaden|sprite|fanta|pepsi|schweppes|monster|red ?bull|ginger)/i;
function productIsDrink(p){
  if(!p) return false;
  if(p.askCopos==='sim') return true;
  return p.estacao==='bar' || DRINK_RE.test(p.category||'') || DRINK_RE.test(p.name||'');
}
function productAsksCopos(p){ return !!p && p.askCopos!=='nao' && productIsDrink(p); }
// "Levar a bebida junto com a comida" (pedido do dono, 10/10). Caixinha no Novo Pedido, no
// Adicionar produto direto e no app do garçom, só quando o lote tem bebida e comida; vem
// desmarcada. Marcada: a bebida leva "SEGURAR — levar junto com a comida" e a comida leva
// "LEVAR JUNTO: 1x Coca…", na ficha impressa, no Monitor e no histórico da comanda.
const levarJunto={np:false,quick:false,gc:false};
function cartHasDrinkAndFood(cart){
  const prods=(cart||[]).filter(i=>!i.weight).map(i=>state.products.find(p=>p.id===i.productId)).filter(Boolean);
  return prods.some(productIsDrink) && prods.some(p=>!productIsDrink(p));
}
function levarJuntoBox(cart, key){
  if(!cartHasDrinkAndFood(cart)){ levarJunto[key]=false; return ''; }
  return `<label class="levar-junto"><input type="checkbox" ${levarJunto[key]?'checked':''} onchange="levarJunto.${key}=this.checked"> Levar a bebida junto com a comida</label>`;
}
function applyLevarJunto(items, on){
  if(!on) return;
  const isDrink=i=>productIsDrink(state.products.find(p=>p.id===i.productId));
  // Venda por peso, 05/11: peça de carne não é a "comida" do levar junto (não passa pela cozinha).
  const drinks=items.filter(i=>!i.weight&&isDrink(i)), foods=items.filter(i=>!i.weight&&!isDrink(i));
  if(!drinks.length || !foods.length) return;
  const txt=drinks.map(d=>d.qty+'x '+d.name).join(', ');
  drinks.forEach(d=>{ d.levarJunto=true; });
  foods.forEach(f=>{ f.levarJuntoCom=txt; });
}
// 01/12 (pedido do dono): observação do pedido inteiro ("sem cebola", "ponto da carne"), digitada no app do garçom,
// no Novo pedido e no Adicionar produtos. Vai em cada item do lote (como o levar junto), então sai na ficha de cada
// estação, no Monitor e no histórico da comanda. Antes a do garçom ia para a anotação da comanda e não imprimia.
function applyObsPedido(items, obs){
  const t=String(obs||'').trim().slice(0,200);
  if(t) items.forEach(i=>{ i.obsPedido=t; });
}
// 03/12 (cardápio passo a passo, pedido do dono): o pedido do cardápio digital lança e imprime pela MESMA regra do
// app do garçom. Uma função só para os dois: levar junto, obs do pedido, cozinha, comanda, fichas por estação na
// impressora de cada estação para a origem dada. false = a cozinha recusou (nada gravado na comanda).
async function enviarPedidoComanda(sale, items, opts){
  const o = opts || {};
  applyLevarJunto(items, !!o.levarJunto);
  applyObsPedido(items, o.obsPedido);
  if(!await sendItemsToKitchen(sale.id, items, o.who, o.doCardapio ? 'cardapio' : 'comanda', o.local)) return false;
  items.forEach(i=>{ i.sent = true; });
  await commitSaleChange(sale.id, cur=>{ cur.items = [...(cur.items||[]), ...items]; cur.total = saleTotal(cur.items); });
  const grupos = {};
  items.forEach(i=>{ const k = i.estacao || 'cozinha'; (grupos[k] = grupos[k] || []).push(i); });
  const jobs = Object.keys(grupos).map(estacao=>{ const pr = resolvePrinterFor(estacao, o.origem || 'app'); return { estacao, items:grupos[estacao], printer:pr ? pr.nome : null }; });
  printNovoPedidoTickets(o.who, o.cota || '', o.local, jobs, sale.orderNumber, o.doCardapio ? { doCardapio:true } : o.fichaModo ? { fichaModo:o.fichaModo } : undefined); // 10/12: garçom escolhe junto ou uma por item
  return true;
}
function obsPedidoDe(items){ return [...new Set((items||[]).filter(i=>!i.canceled).map(i=>String(i.obsPedido||'').trim()).filter(Boolean))].join(' · '); }
function obsPedidoHtml(items){ const t=obsPedidoDe(items); return t?`<div class="kobs kobs-pedido">Obs. do pedido: ${h(t)}</div>`:''; }
function itemStation(i){ const p=state.products.find(x=>x.id===i.productId); return p&&p.estacao?p.estacao:'cozinha'; }
// 01/12 (pedido do dono): o Monitor mostra o item igual à ficha impressa. Escolha que a ficha põe no nome
// (grupo de uma escolha só, como o ponto da carne: "1x PICANHA AO PONTO") vai no nome aqui também, e sai das linhas "+".
function kitchenItemJunto(i){ return i&&i.customization&&i.customization.v===2 ? opcoesJuntoDoNome(i, state.complementos, state.products) : null; }
function kitchenItemNome(i){ const j=kitchenItemJunto(i); return String(i&&i.name||'')+(j?' '+j.nomes.join(' '):''); }
function kitchenItemExtras(i){
  const c=i.customization; if(!c) return [];
  if(c.v===2){ const j=kitchenItemJunto(i); return j ? j.extras : customizationLines(i); }
  const extras=[];
  if(c.size) extras.push(c.size.name);
  (c.answers||[]).forEach(a=>(a.values||[]).forEach(v=>extras.push(a.question+': '+v.text)));
  (c.complements||[]).forEach(comp=>extras.push(comp.name));
  return extras;
}
// UX-07: observação livre ("sem cebola") em linha própria e destacada, não como "+ adicional".
function kitchenItemNote(i){ if(i.customization&&i.customization.v===2) return String(i.customization.notes||'').trim(); return String((i.customization&&i.customization.notes)||i.notes||'').trim(); }
let kitchenStationFilter = (function(){ try{ return localStorage.getItem('cantina2:kitchenStation')||'todas'; }catch(e){ return 'todas'; } })();
function setKitchenStationFilter(chave){
  kitchenStationFilter = chave;
  try{ localStorage.setItem('cantina2:kitchenStation', chave); }catch(e){}
  renderCozinha();
}
let kitchenViewTab = 'ativos';
function setKitchenViewTab(tab){
  kitchenViewTab = tab;
  renderCozinha();
}
function kitchenReadyAt(o){
  const hist = (o.statusHistory||[]).slice().reverse().find(x=>x.to==='pronto');
  return hist ? hist.at : o.createdAt;
}
function renderCozinha(){
  const el = document.getElementById('view-cozinha');
  const stations = state.estacoes.filter(e=>saidaTemTela(e.chave));
  if(stations.length<=1) kitchenStationFilter='todas';
  else if(kitchenStationFilter!=='todas' && !stations.some(e=>e.chave===kitchenStationFilter)) kitchenStationFilter='todas';
  const tv = document.body.classList.contains('tv-mode');
  const tvBtn = tv ? '' : '<button class="btn btn-sm" style="margin-left:10px" onclick="toggleTvMode()">📺 Modo TV (tela cheia p/ monitor)</button>';
  // Cada TV fica numa área (ex. cozinha e churrasqueira): em Modo TV a estação fica
  // travada e o filtro some, pra ninguém trocar a tela sem querer. "Todas" não vale
  // em TV — se ainda não escolheu, a tela pede a estação antes de mostrar pedidos.
  // Pra trocar de estação, sai do Modo TV.
  if(tv && stations.length>1 && kitchenStationFilter==='todas'){
    el.innerHTML = `<div class="panel"><h2>Qual estação é esta tela?</h2>
      <div class="kfilter kstation-pick">${stations.map(e=>`<button class="btn btn-primary" onclick="setKitchenStationFilter(${jsArg(e.chave)})">${h(e.nome)}</button>`).join('')}</div>
    </div>`;
    return;
  }
  const stationNome = kitchenStationFilter!=='todas' ? estacaoLabel(kitchenStationFilter) : (stations.length===1 ? stations[0].nome : '');
  const titulo = stationNome ? 'Monitor — '+h(stationNome) : 'Monitor de preparo';
  const filterHtml = stations.length>1 && !tv ? `<div class="kfilter subtabs">
    <button class="${kitchenStationFilter==='todas'?'active':''}" onclick="setKitchenStationFilter('todas')">Todas</button>
    ${stations.map(e=>`<button class="${kitchenStationFilter===e.chave?'active':''}" onclick="setKitchenStationFilter(${jsArg(e.chave)})">${h(e.nome)}</button>`).join('')}
  </div>` : '';
  const subtabsHtml = `<div class="subtabs">
    <button class="${kitchenViewTab==='ativos'?'active':''}" onclick="setKitchenViewTab('ativos')">Em preparo</button>
    <button class="${kitchenViewTab==='prontos'?'active':''}" onclick="setKitchenViewTab('prontos')">Prontos</button>
  </div>`;
  // Horário da cozinha (31/10): fechada e sem pedido pendente = tela "Cozinha fechada"; fechada
  // com pedido ainda em preparo = os pedidos continuam, com uma faixa de aviso (nada some).
  const fechada = !cozinhaAberta();
  const temAtivos = fechada && state.orders.some(o=>(o.status==='pendente'||o.status==='preparo') && (o.items||[]).some(i=>!i.ready && (kitchenStationFilter==='todas'||itemStation(i)===kitchenStationFilter)));
  const prox = fechada ? proximaAberturaCozinha() : '';
  // 10/12 (dono): no Modo TV, com promoções cadastradas (promocoes/<estabelecimento>/), a cozinha fechada passa as
  // promoções como o Monitor de Pedidos. A caixa é a mesma entre um desenho e outro (o carrossel não recomeça).
  // 10/12 noite (dono, prévia aprovada): cozinha aberta e nenhum pedido na tela = propaganda dos pratos (faixa "Cozinha aberta").
  const tvMode = document.body.classList.contains('tv-mode');
  const semPedido = !fechada && tvMode && kitchenViewTab==='ativos' && !state.orders.some(o=>(o.status==='pendente'||o.status==='preparo') && (o.items||[]).some(i=>!i.ready && (kitchenStationFilter==='todas'||itemStation(i)===kitchenStationFilter)));
  const temSlides = !!(monitorPromos && monitorPromos.slides && monitorPromos.slides.length);
  const kdsPromo = temSlides && tvMode && kitchenViewTab==='ativos' && ((fechada && !temAtivos) || semPedido);
  const feedHtml = kdsPromo ? `<div class="kfeed"><div class="kds-promo-lugar"></div></div>`
    : fechada && kitchenViewTab==='ativos' && !temAtivos
    ? `<div class="kfeed">${telaDescansoHtml(prox?'Abre '+prox:'', 'Cozinha fechada')}</div>`
    : (fechada && temAtivos ? `<div class="kfechada-faixa">Cozinha fechada${prox?' · abre '+h(prox):''}. Termine os pedidos que faltam.</div>` : '')
      + (kitchenViewTab==='prontos' ? renderKitchenReadyFeed() : renderKitchenActiveFeed());
  el.innerHTML = `<div class="panel"><h2>${titulo} ${tvBtn}</h2>
    ${subtabsHtml}
    ${filterHtml}
    ${feedHtml}
  </div>${cozinhaDesfazerHtml()}`;
  if(tvMode) monitorPromosCarregar();
  const lugar = el.querySelector('.kds-promo-lugar');
  if(lugar){
    if(!kdsPromoBox){ kdsPromoBox = document.createElement('div'); kdsPromoBox.className = 'pn-fechada kds-promo'; }
    lugar.replaceWith(kdsPromoBox);
    const modo = fechada ? 'fechada' : 'aberta', chave = monitorPromosChave(monitorPromos.slides)+'#'+prox+'#'+modo;
    if(kdsPromoBox.dataset.html!==chave || !kdsPromoBox._promoTimer){ kdsPromoBox.dataset.html = chave; monitorPromosMontar(kdsPromoBox, monitorPromos.slides, prox, modo); }
  } else if(kdsPromoBox){ monitorPromosParar(kdsPromoBox); kdsPromoBox.dataset.html = ''; }
}
let kdsPromoBox = null;
/* 03/12 (dono): "um botão para desfazer a última ação, pois quando clica errado e fecha o pedido dá para voltar".
   Guarda a última ação deste aparelho (Pronto ou Iniciar preparo) por 2 minutos; "Desfazer" desmarca os itens que
   ficaram prontos e volta a etapa. Se o pedido já mudou depois (outro aparelho, entregue), avisa e não mexe. */
let cozinhaUltima = null, cozinhaUltimaTimer = null;
const COZINHA_DESFAZER_MS = 120000;
function cozinhaGuardarAcao(acao){
  cozinhaUltima = { ...acao, ate: Date.now()+COZINHA_DESFAZER_MS };
  clearTimeout(cozinhaUltimaTimer);
  cozinhaUltimaTimer = setTimeout(()=>{ cozinhaUltima = null; if(activeView==='cozinha') renderCozinha(); }, COZINHA_DESFAZER_MS);
}
function cozinhaDesfazerHtml(){
  const u = cozinhaUltima; if(!u || Date.now()>u.ate) return '';
  const o = state.orders.find(x=>x.id===u.orderId); if(!o) return '';
  const txt = u.tipo==='pronto' ? 'marcado como pronto' : 'em preparo';
  return `<div class="kdesfazer" role="status"><span><b>${h(o.who)}</b> ${txt}</span><button type="button" class="kdesfazer-btn" onclick="cozinhaDesfazer()">${ICN.chevLeft} Desfazer</button></div>`;
}
async function cozinhaDesfazer(){
  const u = cozinhaUltima; cozinhaUltima = null; clearTimeout(cozinhaUltimaTimer);
  const o = u && state.orders.find(x=>x.id===u.orderId);
  if(!o || Date.now()>u.ate){ renderAll(); return; }
  if(o.status!==u.statusDepois){ toast('Este pedido já mudou depois (outro aparelho ou entregue). Não foi desfeito.'); renderAll(); return; }
  try{
    if(u.idxs && u.idxs.length){
      const items = o.items.map((it,idx)=> u.idxs.includes(idx) ? (({ready, readyAt, ...resto})=>resto)(it) : it);
      await OrdersStore.setItems(o.id, items);
    }
    for(let i=0; i<6 && o.status!==u.statusAntes && o.status!=='pendente'; i++) await OrdersStore.returnStep(o.id);
    toast('Desfeito: '+(o.who||'pedido')+' voltou para '+(o.status==='pendente'?'a fila':'em preparo')+'.');
  }catch(e){ console.error('[cozinha] desfazer', e); toast('Não foi possível desfazer. Tente de novo.'); }
  renderAll();
}
function renderKitchenActiveFeed(){
  const ordersRaw = state.orders.filter(o=>o.status==='pendente'||o.status==='preparo').sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  const orders = ordersRaw.map(o=>{
    const items = o.items.map((item,idx)=>({item,idx})).filter(({item})=>!item.ready && (kitchenStationFilter==='todas' || itemStation(item)===kitchenStationFilter));
    return {o, items};
  }).filter(x=>x.items.length);
  // 10/12 (dono): vários pedidos da mesma comanda (cota) ou da mesma mesa na tela ganham "1/2", "2/2"... antes do nome,
  // na ordem em que chegaram. A chave é a comanda; pedido sem comanda usa o local.
  const fracKey = o=>o.saleId ? 's:'+o.saleId : (String(o.local||'').trim() ? 'l:'+String(o.local).trim().toLowerCase() : '');
  const fracTot = {}, fracPos = new Map();
  orders.forEach(({o})=>{ const k = fracKey(o); if(k){ fracTot[k] = (fracTot[k]||0)+1; fracPos.set(o.id, fracTot[k]); } });
  const fracHtml = o=>{ const k = fracKey(o); return k && fracTot[k]>1 ? `<span class="kfrac">${fracPos.get(o.id)}/${fracTot[k]}</span> ` : ''; };
  return `<div class="kfeed">${orders.length? orders.map(({o,items})=>{
    const ageMin = kOrderAgeMin(o.createdAt);
    // 30/11: pedido novo mostra só "Iniciar preparo"; depois de iniciado o botão vira "Pronto".
    const iniciado = o.status!=='pendente';
    const showCheck = false; // 01/12 (dono): sem marcar item por item; "Pronto" fecha o pedido inteiro
    return `
    <div class="kcard ${kOrderAgeClass(ageMin)}" data-order="${o.id}" onclick="openKitchenOrder(${jsArg(o.id)})">
      <div class="kbody">
        <div class="khead">
          <div class="khead-left">
            <div class="kwho-linha">${fracHtml(o)}${o.local?`<div class="klocal"><span class="icn">${ICN.mapPin}</span>${h(o.local)}</div>`:''}<span class="kagebadge">há ${ageMin} min</span></div>
            <div class="kwho">${h(o.who)}</div>
          </div>
        </div>
        <div class="ktime">${timeFmt(o.createdAt)} · ${o.source==='cardapio'?'Cardápio digital':o.source==='balcao'?'Balcão':o.source==='agendamento'?'Agendamento':o.source==='totem'?'Totem':o.source==='pedido-avulso'?'Novo Pedido':'Comanda'}</div>
        <ul>${items.map(({item,idx})=>{
          const extras=kitchenItemExtras(item);
          if(item.canceled) return `<li data-idx="${idx}" class="kitem-canceled"><s>${item.qty}x ${h(kitchenItemNome(item))}</s> <span class="kcanceled-tag">Cancelado</span></li>`;
          const label=`${item.qty}x ${h(kitchenItemNome(item))}`;
          return `<li data-idx="${idx}">${showCheck?`<label class="kcheck" onclick="event.stopPropagation()"><input type="checkbox" class="kitem-check" data-idx="${idx}"> ${label}</label>`:label}${extras.length?`<ul class="kextras">${extras.map(e=>`<li>+ ${h(e)}</li>`).join('')}</ul>`:''}${kitchenItemNote(item)?`<div class="kobs">Obs.: ${h(kitchenItemNote(item))}</div>`:''}${item.copos!=null&&item.copos!==''?`<div class="kobs">${item.copos} copo${Number(item.copos)===1?'':'s'}</div>`:''}${item.levarJunto?'<div class="kjunto">Segurar — levar junto com a comida</div>':''}${item.levarJuntoCom?`<div class="kjunto">Levar junto: ${h(item.levarJuntoCom)}</div>`:''}</li>`;
        }).join('')}</ul>
        ${obsPedidoHtml(items.map(x=>x&&x.item?x.item:x))}
      </div>
      <div class="kacoes" onclick="event.stopPropagation()"><!-- 01/12 (dono): Iniciar preparo ao lado do Pronto, mesmo tamanho -->
        <button class="kbtn-ready kbtn-start" ${iniciado?'disabled':''} onclick="iniciarPreparoCozinha(${jsArg(o.id)})" title="Iniciar preparo">${ICN.chef}<span>${iniciado?'Em preparo':'Iniciar preparo'}</span></button>
        <button class="kbtn-ready" onclick="finalizeKitchenItems(${jsArg(o.id)})" title="Marcar pronto">${ICN.ticket}<span>Pronto</span></button>
      </div>
    </div>`;
  }).join('') : (document.body.classList.contains('tv-mode') ? telaDescansoHtml('Nenhum pedido em preparo') : `<p class="empty">Nenhum pedido em preparo.</p>`)}</div>`;
}
function renderKitchenReadyFeed(){
  const ordersRaw = state.orders.filter(o=>o.status==='pronto').sort((a,b)=>new Date(kitchenReadyAt(b))-new Date(kitchenReadyAt(a)));
  const orders = ordersRaw.map(o=>{
    const items = kitchenStationFilter==='todas' ? o.items : o.items.filter(item=>itemStation(item)===kitchenStationFilter);
    return {o, items};
  }).filter(x=>x.items.length);
  return `<div class="kfeed">${orders.length? orders.map(({o,items})=>`
    <div class="kcard kcard-done" data-order="${o.id}" onclick="openKitchenOrder(${jsArg(o.id)})">
      <div class="kbody">
        <div class="khead">
          <div class="khead-left">
            <div class="kwho">${h(o.who)}</div>
            ${o.local?`<div class="klocal"><span class="icn">${ICN.mapPin}</span>${h(o.local)}</div>`:''}
          </div>
        </div>
        <div class="ktime">${o.source==='cardapio'?'Cardápio digital':o.source==='balcao'?'Balcão':o.source==='agendamento'?'Agendamento':o.source==='totem'?'Totem':o.source==='pedido-avulso'?'Novo Pedido':'Comanda'}</div>
        <ul>${items.map(item=>{
          const extras=kitchenItemExtras(item);
          if(item.canceled) return `<li class="kitem-canceled"><s>${item.qty}x ${h(kitchenItemNome(item))}</s> <span class="kcanceled-tag">Cancelado</span></li>`;
          return `<li>${item.qty}x ${h(kitchenItemNome(item))}${extras.length?`<ul class="kextras">${extras.map(e=>`<li>+ ${h(e)}</li>`).join('')}</ul>`:''}${kitchenItemNote(item)?`<div class="kobs">Obs.: ${h(kitchenItemNote(item))}</div>`:''}${item.copos!=null&&item.copos!==''?`<div class="kobs">${item.copos} copo${Number(item.copos)===1?'':'s'}</div>`:''}${item.levarJunto?'<div class="kjunto">Segurar — levar junto com a comida</div>':''}${item.levarJuntoCom?`<div class="kjunto">Levar junto: ${h(item.levarJuntoCom)}</div>`:''}</li>`;
        }).join('')}</ul>
        ${obsPedidoHtml(items.map(x=>x&&x.item?x.item:x))}
        <div class="kdone-badge">✓ Pronto às ${timeFmt(kitchenReadyAt(o))}</div>
      </div>
    </div>`).join('') : (document.body.classList.contains('tv-mode') ? telaDescansoHtml('Nenhum pedido pronto') : `<p class="empty">Nenhum pedido pronto.</p>`)}</div>`;
}
async function finalizeKitchenItems(orderId){
  const o = state.orders.find(x=>x.id===orderId); if(!o) return;
  const card = document.querySelector(`.kcard[data-order="${orderId}"]`);
  if(!card) return;
  const boxes = Array.from(card.querySelectorAll('.kitem-check'));
  let idxs;
  if(boxes.length){
    idxs = boxes.filter(b=>b.checked).map(b=>Number(b.dataset.idx));
    if(!idxs.length){ toast('Marque ao menos um item pronto.'); return; }
  } else {
    idxs = Array.from(card.querySelectorAll('li[data-idx]')).map(li=>Number(li.dataset.idx));
  }
  const statusAntes = o.status, novos = idxs.filter(idx=>o.items[idx] && !o.items[idx].ready);
  const items = o.items.map((item,idx)=> idxs.includes(idx) ? {...item, ready:true, readyAt:item.readyAt||new Date().toISOString()} : item);
  await OrdersStore.setItems(orderId, items);
  // Item cancelado na comanda não fica pronto nunca: não pode travar o pedido (OP-09).
  if(items.every(item=>item.ready||item.canceled)){
    await OrdersStore.advance(orderId, 'pronto');
    toast('Pedido pronto.');
  } else {
    toast('Item(ns) marcado(s) como pronto(s).');
  }
  cozinhaGuardarAcao({ tipo:'pronto', orderId, idxs:novos, statusAntes, statusDepois:o.status });
  renderAll();
}
async function iniciarPreparoCozinha(orderId){
  const o = state.orders.find(x=>x.id===orderId); if(!o) return;
  if(o.status==='pendente'){ await OrdersStore.advance(orderId, 'preparo'); cozinhaGuardarAcao({ tipo:'preparo', orderId, idxs:[], statusAntes:'pendente', statusDepois:o.status }); }
  renderAll();
}
async function advanceOrder(id, next){
  await OrdersStore.advance(id, next);
  renderAll();toast('Pedido atualizado: '+next+'.');
}
function toggleTvMode(){
  const on = !document.body.classList.contains('tv-mode');
  document.body.classList.toggle('tv-mode', on);
  try{ localStorage.setItem('cantina2:tvmode', on?'1':'0'); }catch(e){}
  renderCozinha();
  if(on) toast('Modo TV ativado.');
}
// Modo TV só vale na tela do monitor de preparo (31/10): antes a preferência guardada no navegador
// ligava o Modo TV já no carregamento, em qualquer tela, e o próximo login (até do admin, no caixa)
// caía numa tela sem menu. renderAll chama isto a cada troca de tela.
function aplicarModoTv(){
  let pref=false; try{ pref=localStorage.getItem('cantina2:tvmode')==='1'; }catch(e){}
  document.body.classList.toggle('tv-mode', pref && activeView==='cozinha');
}
function openKitchenOrder(id){const o=state.orders.find(x=>x.id===id);if(!o)return;const flow={pendente:['preparo','Iniciar preparo'],preparo:['pronto','Marcar pronto'],pronto:['entregue','Marcar entregue'],entregue:[null,'Entregue']}[o.status]||[null,'Concluído'];openModal('Pedido na Cozinha',`<div class="consumer-form-frame"><div class="app-status"><b>${h(o.who)}</b><span class="tag tag-blue">${h(o.status)}</span></div><p>${reportDateTime(o.createdAt)} · ${h(typeLabel(o.source))}</p><div class="finance-grid" style="height:260px"><table><thead><tr><th>Qtd.</th><th>Item</th><th>Observação</th></tr></thead><tbody>${(o.items||[]).map(i=>`<tr><td>${Number(i.qty)||0}</td><td>${h(kitchenItemNome(i))}</td><td>${h([i.notes,i.obsPedido].filter(Boolean).join(' · ')||'—')}</td></tr>`).join('')}</tbody></table></div><div class="field"><label>Observação da cozinha</label><textarea id="kitchenNote">${h(o.kitchenNote||'')}</textarea></div></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="op-btn" onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button><button class="op-btn" onclick="returnKitchenOrder(${jsArg(id)})" ${o.status==='pendente'?'disabled':''}>↶ Retornar etapa</button><button class="consumer-save" onclick="saveKitchenOrder(${jsArg(id)},${jsArg(flow[0]||'')})" ${flow[0]?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.check}</span> ${flow[1]}</button></div>`,true);document.querySelector('#modalRoot .modal').classList.add('app-config-modal');}
async function saveKitchenOrder(id,next){const o=state.orders.find(x=>x.id===id);if(!o)return;await OrdersStore.saveNote(id,document.getElementById('kitchenNote').value.trim());closeModal();if(next)await advanceOrder(id,next);}
async function returnKitchenOrder(id){const o=state.orders.find(x=>x.id===id);if(!o)return;if(!await confirmarAcao('Retornar o pedido para a etapa anterior?'))return;
  // 03/12: voltando de Pronto, os itens deixam de estar prontos (antes o cartão não voltava para Em preparo).
  if(o.status==='pronto') await OrdersStore.setItems(id, o.items.map(it=>it.canceled?it:(({ready, readyAt, ...resto})=>resto)(it)));
  await OrdersStore.returnStep(id);closeModal();renderAll();}

