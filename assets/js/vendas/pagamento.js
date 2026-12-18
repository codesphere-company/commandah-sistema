/* ============ PAGAMENTO ============ */
/* 09/11 (pedido do dono): os botões da janela vêm da lista de formas (core/formas.js), na ordem dela.
   As seis iniciais mantêm o atalho de sempre (mesmo desligadas, a tecla fica reservada); as outras
   usam a primeira letra livre do nome e, se não houver, a sequência de reserva. */
const TECLAS_DAS_INICIAIS = { dinheiro:'A', pix:'P', credito:'C', debito:'B', vale:'V', fiado:'F' };
function iconeDoTipo(tipo){
  return tipo==='dinheiro' ? ICN.cash : (tipo==='pix'||tipo==='pix_estatico') ? ICN.pix : (tipo==='credito'||tipo==='debito') ? ICN.card
    : (tipo==='vale_refeicao'||tipo==='vale_alimentacao') ? ICN.meal : tipo==='fiado' ? ICN.doc : ICN.dots;
}
function methodConfig(){
  const usadas = new Set(Object.values(TECLAS_DAS_INICIAIS));
  let reserva = 0;
  return formasSemDinheiroSePreciso(formasNaVenda()).map(f=>{
    let key = TECLAS_DAS_INICIAIS[f.method];
    if(!key){
      key = String(f.nome||'').trim().charAt(0).toUpperCase();
      if(!/^[A-Z0-9]$/.test(key) || usadas.has(key)){
        do{ key = 'ZYXWQJK'.charAt(reserva%7) || 'Z'; reserva++; }while(usadas.has(key) && reserva<50);
      }
      usadas.add(key);
    }
    return { key, method:f.method, label:f.nome, icon:iconeDoTipo(f.tipo) };
  });
}
// Pagamento gravado leva o nome e o código fiscal da forma na hora da venda (o relatório e a NFC-e
// não dependem de a forma continuar na lista). Forma apagada depois: label cai no método, tPag fica null.
// t-taxa: taxaPct/prazoDias também ficam gravados aqui, do jeito que a forma estava agora; parcial pago antes
// já traz os seus (a taxa da hora do recebimento) e não é reescrito se a forma mudar até o fechamento.
// t-maq (30/11): pagamento com maquininhaId leva o retrato da maquininha (nome, parcelas, taxa e prazo daquela
// combinação), tirado agora. Se a maquininha sumiu ou foi desativada entre a escolha e o fechamento, o pagamento
// volta à regra da forma e perde os campos da maquininha (não grava nome sem a taxa correspondente).
function comDadosDaForma(p){
  if(p.maquininhaId && !(p.partial && Number.isFinite(p.taxaPct))){ // parcial já traz o retrato da hora do recebimento
    const r = retratoMaquininha(p.method, p.maquininhaId, p.parcelas||1, p.bandeira);
    if(r) return { ...p, label: methodLabel(p.method), tPag: tPagDoMetodo(p.method), ...r };
    const { maquininhaId, maquininhaNome, parcelas, ...resto } = p;
    p = resto;
  }
  const t = Number.isFinite(p.taxaPct) ? { taxaPct:p.taxaPct, prazoDias:Number(p.prazoDias)||0 } : taxaDaForma(p.method);
  return { ...p, label: methodLabel(p.method), tPag: tPagDoMetodo(p.method), taxaPct:t.taxaPct, prazoDias:t.prazoDias };
}
function openPaymentModal(mode, comandaId){
  // Comanda aberta sem nenhum consumo precisa poder ser fechada mesmo assim
  // (ex. cliente abriu e desistiu) — só balcão/delivery/agendamento (venda
  // criada do zero) exigem ao menos um item.
  if(!currentSaleDraft.items.length && mode!=='comanda'){ toast('Adicione ao menos um item.'); return; }
  const subtotal = draftTotal();
  const applyService = mode==='comanda' && serviceRatePct()>0;
  const partialPaid = mode==='comanda' && comandaId ? comandaPartialPaid(state.sales.find(x=>x.id===comandaId)) : 0;
  const memberOptions = state.members.filter(m=>!m.archived).map(m=>`<option value="${m.id}" ${memberBlockedByDebt(m)?'data-blocked="1"':''}>${h((m.code?m.code+' — ':'')+m.name+memberDebtLabel(m))}</option>`).join('');
  const preselected = currentSaleDraft.memberId || '';
  // D3 (08/11, pedido do dono): comanda de colaborador fecha sempre na conta dele, como um fiado que sai
  // do salário. A única forma é "Conta do colaborador" (method 'fiado': fica fora do dinheiro do caixa e
  // da conferência às cegas, como todo fiado). Sem pagar na hora com desconto. Parcial já recebido em
  // dinheiro continua dinheiro; só o que falta vai para a conta.
  const contaColaborador = mode==='comanda' && memberIsColaborador(preselected ? state.members.find(m=>m.id===preselected) : null);
  // 05/12 (dono): o funcionário também paga na hora (dinheiro, Pix, cartão...) como qualquer cliente; "Conta do
  // colaborador" continua sendo a forma que manda para a conta dele (descontada do salário).
  const methods = contaColaborador ? [{key:'F',method:'fiado',label:'Conta do colaborador',icon:ICN.doc}, ...methodConfig().filter(m=>m.method!=='fiado')] : methodConfig();
  // 09/11 (pedido do dono): sem nenhuma forma ligada a janela abre (comanda sem nada a cobrar fecha normal); só barra quando há valor a cobrar.
  const semFormas = !methods.length, avisoSemFormas = 'Ligue uma forma de pagamento em Formas de pagamento para receber.';
  // Visual A, etapa 3 (22/10): duas colunas (resumo e opções | forma de pagamento e confirmar),
  // para caber em 1366x768 sem rolar; até 900 px de largura viram uma coluna só.
  openModal('Pagamento', `<div class="pay-cols"><div class="pay-col">
    <div class="pay-summary">
      <div><span>Subtotal</span><span class="mono" id="paySubtotalLine">${fmt(subtotal)}</span></div>
      <div id="payStaffDiscountRow" style="display:none"><span id="payStaffDiscountLabel">Desconto colaborador</span><span class="mono" id="payStaffDiscountLine">− R$ 0,00</span></div>
      <div id="payDiscountRow" style="display:none"><span id="payDiscountLabel">Desconto</span><span class="mono" id="payDiscountLine">− R$ 0,00</span></div>
      <div id="payCreditRow" style="display:none"><span>Crédito do sócio (abatido)</span><span class="mono" id="payCreditLine">− R$ 0,00</span></div>
      ${applyService?`<div><span>(+) Serviço (${serviceRatePct()}%)</span><span class="mono" id="payServiceLine">R$ 0,00</span></div>`:''}
      ${partialPaid>TOLERANCIA_CENTAVO?`<div><span>Já pago (parcial)</span><span class="mono">− ${fmt(partialPaid)}</span></div>`:''}
      <div id="payDebtRow" style="display:none"><span>(+) Pendência anterior (fiado)</span><span class="mono" id="payDebtLine">R$ 0,00</span></div>
      <div class="pay-total-row"><span>Total a pagar</span><span class="mono" id="payFinalTotal">${fmt(subtotal)}</span></div>
    </div>
    <details class="pag-mais" id="payMais"><summary>Mais opções <span class="pag-mais-dica">CPF na nota, cupom, desconto, dividir${contaColaborador||preselected?'':', associado'}</span></summary>
    ${typeof nfceSettings==='function' && nfceSettings().ativo!==false ? `<div class="row pag-fim"><div class="field pag-flex"><label for="payDocNota">CPF ou CNPJ na nota (opcional)</label><input id="payDocNota" inputmode="numeric" maxlength="18" placeholder="Só os números" autocomplete="off"></div></div>` : ''}
    <div class="row pag-fim">
      <div class="field pag-flex"><label for="payCoupon">Cupom de desconto</label><input id="payCoupon" placeholder="Ex: SOCIO10" autocomplete="off"></div>
      <button class="btn btn-sm" id="applyCouponBtn">Aplicar</button>
    </div>
    <div class="row pag-fim">
      <div class="field pag-flex"><label for="payDiscValue">Desconto</label><div class="pag-desc-linha"><input id="payDiscValue" inputmode="decimal" placeholder="0,00" autocomplete="off"><select id="payDiscType" aria-label="Tipo de desconto"><option value="valor">R$</option><option value="pct">%</option></select></div></div>
      <button class="btn btn-sm" id="applyDiscBtn">Aplicar</button><button class="btn btn-sm" id="clearDiscBtn" style="display:none">Tirar</button>
    </div>
    <div class="pag-aviso" id="payDiscAuth" hidden>
      <p class="sub pag-m8-topo">Desconto precisa de um administrador.</p>
      <div class="row pag-fim"><div class="field pag-flex"><label for="payDiscAdmin">Administrador</label><select id="payDiscAdmin"></select></div>
        <div class="field pag-flex"><label for="payDiscPin">PIN</label><input id="payDiscPin" type="password" inputmode="numeric" autocomplete="off" maxlength="64"></div></div>
      <p class="sub" id="payDiscErr" style="color:var(--c-danger);min-height:1.2em;margin:0"></p>
      <div class="row"><button class="btn btn-sm" id="payDiscAuthCancel">Voltar</button><button class="btn btn-sm btn-primary" id="payDiscAuthOk">Autorizar</button></div>
    </div>
    <label class="comp-switch pag-rachar"${contaColaborador?' style="display:none!important"':''}><input type="checkbox" id="paySplitToggle" ${contaColaborador?'disabled':''}><span></span> Rachar a conta</label>
    ${mode==='comanda' && comandaId && !contaColaborador ? `<button type="button" class="btn btn-sm" id="paySplitItems">Dividir por produto</button>` : ''}
    <div class="pag-aviso" id="paySplitBox" style="display:none">
      <div class="field pag-mb0"><label>Dividir em quantas partes?</label><input id="paySplitCount" type="number" min="2" value="2"></div>
      <p class="sub pag-m8-topo">Cada parte: <b class="mono" id="paySplitPerPart">R$ 0,00</b> — clique numa forma de pagamento pra lançar cada parte.</p>
    </div>
    ${contaColaborador||preselected?'':'<button type="button" class="btn btn-sm pag-mais-assoc" id="payShowMember">Escolher associado (crédito ou fiado)</button>'}
    </details>
    <div class="field" id="payMemberField"${contaColaborador||preselected?'':' hidden'}><label for="paySelMember">Associado (necessário para fiado)</label>
      <select id="paySelMember" ${contaColaborador?'disabled':''}><option value="">— Cliente avulso —</option>${memberOptions}</select></div>
    <label class="comp-switch pag-mb8" id="payDebtBox" hidden><input type="checkbox" id="payChargeDebt" checked><span></span> <b class="pag-normal" id="payDebtLabel">Cobrar a pendência anterior junto</b></label>
    <label class="comp-switch pag-mb8"><input type="checkbox" id="payPrintReceipt"><span></span> <b class="pag-normal">Imprimir comprovante (se o cliente pedir)</b></label>
    </div><div class="pay-col">
    <label class="np-label pag-bloco">Forma de pagamento <span class="pag-rotulo">(atalho de teclado entre parênteses)</span></label>
    ${contaColaborador?'<p class="sub pag-nota" id="payColabNote">Funcionário: pague na hora (dinheiro, Pix, cartão) ou escolha <b>Conta do colaborador</b> para descontar do salário.</p>':''}
    <div class="pay-method-grid" id="payMethodGrid">
      ${methods.map(m=>`<button class="pay-method-btn" data-key="${m.key}" data-method="${h(m.method)}" onclick="selectPayMethod(${jsArg(m.key)})"><span class="pay-method-icon">${m.icon}</span><span>${h(m.label)}</span><span class="pay-method-key">${m.key}</span></button>`).join('')}
    </div>
    <div class="pay-maq" id="payMaqBox" hidden></div>
    <div class="row pag-mt10">
      <div class="field pag-flex"><label>Valor desta forma</label><input id="payPartAmount" type="number" min="0.01" step="0.01"></div>
      <button class="btn pag-adicionar" id="addPaymentBtn">+ &nbsp; Adicionar</button>
    </div>
    <div class="pay-maq-espera" id="payMaqEspera" role="status" aria-live="polite" hidden></div>
    <p class="pag-erro" id="fiadoWarning" style="display:none">Este associado possui saldo devedor pendente e não pode usar fiado até quitar.</p>
    <div id="paymentParts"></div>
    <div class="panel pay-progress-panel">
      <div class="pay-progress-track"><div class="pay-progress-fill" id="payProgressFill" style="width:0%"></div></div>
      <div class="pag-par">
        <div><small class="sub">Total Pago</small><br><b class="mono" id="payReceived">R$ 0,00</b></div>
        <div class="pag-direita"><small class="sub" id="payBalanceLabel">Falta pagar</small><br><b class="mono" id="payBalance">R$ 0,00</b></div>
      </div>
      <div class="cash-order-total" id="payTroco" role="status" hidden><span>Troco para o cliente</span><span class="mono" id="payTrocoValor"></span></div>
      <div class="pag-linha" id="payChangeChoice" style="display:none"></div>
    </div>
    <button class="btn btn-primary btn-block" id="confirmPayBtn">Confirmar pagamento</button></div></div>`,true);
  const modal=document.querySelector('#modalRoot .modal'); modal.classList.add('record-modal','pay-modal','janela-g'); // 25/11 (padrão, lote 11): largura G (960) da escala do lote 9, no lugar do style.width
  const selMember = document.getElementById('paySelMember');
  let discountKind = '', discountBy = '', discountPct = null; // 01/12: desconto manual (R$ ou %) ou cupom
  let staffDiscount = 0, finalTotal = subtotal, discount = 0, selectedMethodKey = '', creditApplied = 0, changeDecision = 'troco', appliedCouponCode = '', serviceAmount = 0, debtIncluded = 0;
  tempPayments = [];
  // t-rec3: cobrança na maquininha. A origem identifica esta conta na função (uma cobrança aberta por vez).
  cobMaqLimparCache(); delete document.getElementById('modalRoot').dataset.maqPaga;
  const origemCob = comandaId || ('balcao-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8));
  let cobMaqAtiva = false;
  const temParteMaq = ()=>tempPayments.some(p=>p.cobrancaId);
  if(preselected) selMember.value = preselected;
  // 03/12 (pedido do dono): nenhuma forma vem marcada; sem escolher, não lança pagamento (não cai mais no Dinheiro).
  function currentMethod(){ return methods.find(m=>m.key===selectedMethodKey)||{key:'',method:'',label:'',icon:''}; }
  function desmarcarForma(){ selectedMethodKey = ''; limparMaquininha(); document.querySelectorAll('.pay-method-btn').forEach(b=>b.classList.remove('active')); }
  function recomputeTotals(){
    const member = selMember.value ? state.members.find(m=>m.id===selMember.value) : null;
    // Crédito do sócio é abatido sozinho (decisão do dono, 18/10). A conta é a mesma do garçom
    // e do painel da comanda: comandaTotals (core/calculos.js).
    // D2 (08/11, pedido do dono): a dívida do colaborador não é cobrada junto (sai do salário) e o
    // desconto do colaborador só vale em comanda (ficha e delivery: sem desconto) e só para o próprio
    // dono da comanda: trocar o associado no seletor por um colaborador não dá o desconto.
    const debtDue = memberIsColaborador(member) ? 0 : memberDebtDue(member), debtBox = document.getElementById('payDebtBox');
    const chargeDebt = debtDue>TOLERANCIA_CENTAVO && document.getElementById('payChargeDebt').checked;
    const t = comandaTotals({ subtotal, discount, partialPaid, member, applyService, includeDebt: chargeDebt, applyStaffDiscount: mode==='comanda' && !!member && member.id===currentSaleDraft.memberId });
    staffDiscount = t.staffDiscount;
    document.getElementById('payStaffDiscountRow').style.display = staffDiscount>TOLERANCIA_CENTAVO ? 'flex':'none';
    if(staffDiscount>TOLERANCIA_CENTAVO){ document.getElementById('payStaffDiscountLabel').textContent = staffDiscountLabel(t.staffDiscountPct); document.getElementById('payStaffDiscountLine').textContent = '− '+fmt(staffDiscount); }
    creditApplied = t.creditApplied; serviceAmount = t.service; debtIncluded = t.debt; finalTotal = t.total;
    const service = t.service;
    debtBox.hidden = !(debtDue>TOLERANCIA_CENTAVO);
    if(debtDue>TOLERANCIA_CENTAVO) document.getElementById('payDebtLabel').textContent = 'Cobrar a pendência anterior junto ('+fmt(debtDue)+')';
    document.getElementById('payDebtRow').style.display = debtIncluded>TOLERANCIA_CENTAVO ? 'flex':'none';
    if(debtIncluded>TOLERANCIA_CENTAVO) document.getElementById('payDebtLine').textContent = fmt(debtIncluded);
    document.getElementById('payDiscountRow').style.display = discount>0 ? 'flex':'none';
    if(discount>0) document.getElementById('payDiscountLine').textContent = '− '+fmt(discount);
    document.getElementById('payDiscountLabel').textContent = discountKind==='manual' ? 'Desconto'+(discountPct!=null?' ('+String(discountPct).replace('.',',')+'%)':'')+(discountBy?' — '+discountBy:'') : appliedCouponCode ? 'Desconto (cupom '+appliedCouponCode+')' : 'Desconto';
    const cdb = document.getElementById('clearDiscBtn'); if(cdb) cdb.style.display = discount>0 ? '' : 'none';
    document.getElementById('payCreditRow').style.display = creditApplied>TOLERANCIA_CENTAVO ? 'flex':'none';
    if(creditApplied>TOLERANCIA_CENTAVO) document.getElementById('payCreditLine').textContent = '− '+fmt(creditApplied);
    if(applyService) document.getElementById('payServiceLine').textContent = fmt(service);
    document.getElementById('payFinalTotal').textContent = fmt(finalTotal);
    updateSplitInfo(); renderPaymentParts();
  }
  function splitActive(){ return document.getElementById('paySplitToggle').checked; }
  function splitCount(){ return Math.max(2,parseInt(document.getElementById('paySplitCount').value,10)||2); }
  function updateSplitInfo(){
    const box=document.getElementById('paySplitBox');
    box.style.display = splitActive() ? 'block':'none';
    if(splitActive()) document.getElementById('paySplitPerPart').textContent = fmt(finalTotal/splitCount());
  }
  document.getElementById('paySplitToggle').onchange = updateSplitInfo;
  // 02/12 (pedido do dono): cada pessoa paga só o que consumiu (vendas/dividir-conta.js).
  const splitItens = document.getElementById('paySplitItems');
  if(splitItens) splitItens.onclick = ()=>{
    if(tempPayments.length){ toast('Remova os pagamentos já lançados antes de dividir por produto.'); return; }
    if(discount>0){ toast('Tire o desconto para dividir por produto. Ele pode ser dado no pagamento do que faltar.'); return; }
    abrirDividirConta(comandaId);
  };
  document.getElementById('paySplitCount').oninput = updateSplitInfo;
  // t-maq (30/11): escolha da maquininha (e das parcelas no crédito) logo abaixo das formas, só quando há
  // maquininha ativa para o tipo. Com uma só, já vem marcada. Não é lembrada de um pagamento para o outro.
  let maqEscolha = null; // { id, parcelas }
  // 17/12 (dono): maquininha ligada a quem está no caixa em outro aparelho vale na hora (core/login.js).
  atualizarUsuarioAtual().then(mudou=>{ if(mudou && document.getElementById('payMaqBox')) limparMaquininha(); }).catch(()=>{});
  function limparMaquininha(){
    const padrao = maquininhaPadraoAqui(currentMethod().method); // 04/12: uma só ou a ligada a este caixa
    maqEscolha = padrao ? { id:padrao.id, parcelas:(opcoesDeParcelas(padrao)[0])||1 } : null;
    renderMaquininhaBox();
  }
  function renderMaquininhaBox(){
    const box = document.getElementById('payMaqBox'); if(!box) return;
    const method = currentMethod().method;
    const lista = maquininhasAqui(method); // 04/12: só para quem tem maquininha ligada
    if(!lista.length){ box.hidden = true; box.innerHTML = ''; return; }
    const sel = maqEscolha && lista.find(m=>m.id===maqEscolha.id);
    const credito = blocoDoMetodo(method)==='credito';
    const ops = sel && credito ? opcoesDeParcelas(sel) : [];
    box.hidden = false;
    box.innerHTML = `<div class="pay-maq-linha"><span class="pay-maq-rotulo">Maquininha:</span>${lista.map(m=>`<button type="button" class="pay-maq-btn ${sel&&sel.id===m.id?'active':''}" data-maq="${h(m.id)}" aria-pressed="${!!(sel&&sel.id===m.id)}" onclick="selectPayMaq(${jsArg(m.id)})">${h(m.nome)}</button>`).join('')}</div>`
      + (ops.length ? `<div class="pay-maq-linha"><span class="pay-maq-rotulo">Parcelas:</span>${ops.map(n=>`<button type="button" class="pay-parc-btn ${maqEscolha.parcelas===n?'active':''}" data-parc="${n}" aria-pressed="${maqEscolha.parcelas===n}" onclick="selectPayParc(${n})">${n===1?'À vista':n+'x'}</button>`).join('')}</div>` : '');
  }
  window.selectPayMaq = function(id){
    const m = maquininhasDoMetodo(currentMethod().method).find(x=>x.id===id); if(!m) return;
    maqEscolha = { id, parcelas:(opcoesDeParcelas(m)[0])||1 };
    renderMaquininhaBox();
  };
  window.selectPayParc = function(n){ if(maqEscolha){ maqEscolha.parcelas = n; renderMaquininhaBox(); } };
  window.selectPayMethod = function(key){
    const mudou = key!==selectedMethodKey;
    selectedMethodKey = key;
    // UX-0412-1: o campo Associado só aparece quando faz diferença (comanda de sócio, Fiado ou pedido em Mais opções).
    if(currentMethod().method==='fiado') mostrarAssociado();
    if(mudou || !maqEscolha) limparMaquininha(); else renderMaquininhaBox();
    document.querySelectorAll('.pay-method-btn').forEach(b=>b.classList.toggle('active', b.dataset.key===key));
    const received = tempPayments.reduce((a,p)=>a+p.amount,0);
    const remaining = Math.max(0, finalTotal-received);
    const share = Math.round(finalTotal/splitCount()*100)/100;
    const suggested = splitActive() ? (remaining-share < 0.05 ? remaining : Math.min(remaining, share)) : remaining;
    document.getElementById('payPartAmount').value = suggested.toFixed(2);
    checkFiado(); mostrarTroco();
  };
  function mostrarAssociado(){ const f=document.getElementById('payMemberField'); if(f && f.hidden){ f.hidden=false; document.getElementById('payShowMember')?.remove(); } }
  document.getElementById('payShowMember')?.addEventListener('click', ()=>{ mostrarAssociado(); selMember.focus(); });
  function checkFiado(){
    const opt = selMember.options[selMember.selectedIndex];
    const blocked = opt && opt.dataset.blocked==='1';
    document.getElementById('fiadoWarning').style.display = (currentMethod().method==='fiado' && blocked) ? 'block':'none';
  }
  // t-rec3: pagamento já aprovado na maquininha não some ao trocar o associado ou a pendência (é dinheiro recebido).
  selMember.onchange = ()=>{ checkFiado(); changeDecision='troco'; tempPayments=tempPayments.filter(p=>p.cobrancaId); document.getElementById('payChargeDebt').checked=true; recomputeTotals(); };
  document.getElementById('payChargeDebt').onchange = ()=>{ tempPayments=tempPayments.filter(p=>p.cobrancaId); recomputeTotals(); };
  function renderPaymentParts(){
    const received = tempPayments.reduce((a,p)=>a+p.amount,0);
    const balance = finalTotal-received;
    document.getElementById('paymentParts').innerHTML = tempPayments.length ? tempPayments.map((p,idx)=>`
      <div class="item-line"><span>${h(methodLabel(p.method))}${p.maquininhaNome?` <small class="pay-maq-parte">${h(rotuloMaquininha(p))}</small>`:''}</span><div><b class="mono">${fmt(p.amount)}</b>
      <button class="btn btn-sm btn-danger pag-ml8" onclick="removerPartePagamento(${idx})">Remover</button></div></div>`).join('') : '<p class="empty pag-p12">Escolha a forma e confirme. Para dividir em mais de uma forma, use Adicionar.</p>';
    document.getElementById('payReceived').textContent = fmt(received);
    document.getElementById('payBalanceLabel').textContent = balance>=0 ? 'Falta pagar' : 'Troco';
    document.getElementById('payBalance').textContent = fmt(Math.abs(balance));
    document.getElementById('payBalance').style.color = balance>TOLERANCIA_CENTAVO ? 'var(--red)' : 'var(--green)';
    const pct = finalTotal>0 ? Math.min(100,(received/finalTotal)*100) : 0;
    document.getElementById('payProgressFill').style.width = pct+'%';
    document.getElementById('payProgressFill').style.background = balance>TOLERANCIA_CENTAVO ? 'var(--amber)':'var(--green)';
    if(!splitActive()) document.getElementById('payPartAmount').value = Math.max(0,balance).toFixed(2);
    else updateSplitInfo();
    const member = selMember.value ? state.members.find(m=>m.id===selMember.value) : null;
    const choiceBox = document.getElementById('payChangeChoice');
    if(balance<-TOLERANCIA_CENTAVO && member){
      choiceBox.style.display = 'flex';
      choiceBox.innerHTML = `
        <button type="button" class="btn btn-sm ${changeDecision==='troco'?'btn-primary':''}" onclick="setPayChangeDecision('troco')">💰 &nbsp; Devolver Troco</button>
        <button type="button" class="btn btn-sm ${changeDecision==='credito'?'btn-primary':''}" onclick="setPayChangeDecision('credito')">✓ &nbsp; Deixar como Crédito</button>`;
    } else {
      choiceBox.style.display = 'none'; choiceBox.innerHTML = '';
    }
    mostrarTroco();
  }
  // 02/12 (pedido do dono): conta de 25 e nota de 50, o troco aparece enquanto o caixa digita o valor recebido.
  function mostrarTroco(){
    const pago = tempPayments.reduce((a,p)=>a+p.amount,0), falta = finalTotal-pago, digitado = parseFloat(document.getElementById('payPartAmount').value)||0;
    const vaiEntrar = falta>TOLERANCIA_CENTAVO && currentMethod().method!=='fiado' ? digitado : 0, troco = arredondaCentavos(pago+vaiEntrar-finalTotal);
    document.getElementById('payTroco').hidden = !(troco>TOLERANCIA_CENTAVO) || (selMember.value && changeDecision==='credito' && pago>finalTotal);
    document.getElementById('payTrocoValor').textContent = fmt(Math.max(0,troco));
  }
  window.renderPaymentPartsGlobal = renderPaymentParts;
  window.setPayChangeDecision = function(v){ changeDecision=v; renderPaymentParts(); };
  // t-rec3: tirar uma parte já paga na maquininha pede confirmação e manda a cobrança para Conferir (devolver ou aproveitar).
  window.removerPartePagamento = async function(idx){
    const p = tempPayments[idx]; if(!p) return;
    if(p.cobrancaId){
      const ok = await askConfirm({ title:'Tirar pagamento já aprovado?', message:'A maquininha já aprovou '+fmt(p.amount)+'. A cobrança vai para Conferir em Financeiro › Cobranças, para devolver na maquininha ou aproveitar.', confirmLabel:'Tirar da venda', cancelLabel:'Voltar' });
      if(!ok) return;
      const r = await recebimentosChamar({ acao:'tirar_da_venda', id:p.cobrancaId });
      if(r && r.falha){ toast(r.falha); return; }
      cobMaqPendenteTirar(p.cobrancaId);
      logAction('Pagamento da maquininha tirado da venda ('+fmt(p.amount)+', '+methodLabel(p.method)+'): foi para Conferir');
    }
    const i = tempPayments.indexOf(p); if(i>=0) tempPayments.splice(i,1);
    if(!temParteMaq()) delete document.getElementById('modalRoot').dataset.maqPaga;
    renderPaymentParts();
  };
  // t-rec3: espera da maquininha. Trava a janela (não fecha, não troca forma, não confirma) até a resposta.
  function travarParaMaquininha(sim){
    const root = document.getElementById('modalRoot');
    if(sim) root.dataset.locked = 'true'; else delete root.dataset.locked;
    document.querySelectorAll('#modalRoot .pay-modal button, #modalRoot .pay-modal input, #modalRoot .pay-modal select').forEach(el=>{
      if(el.closest('#payMaqEspera')) return;
      if(sim){ if(!el.disabled){ el.disabled = true; el.dataset.travadoMaq = '1'; } }
      else if(el.dataset.travadoMaq){ el.disabled = false; delete el.dataset.travadoMaq; }
    });
  }
  function painelMaq(html){ const e = document.getElementById('payMaqEspera'); if(!e) return; e.innerHTML = html; e.hidden = !html; }
  function textoForma(method, parcelas){ return methodLabel(method)+(parcelas>1?' '+parcelas+'x':''); }
  function adicionarParte(o){ tempPayments.push({ method:o.method, amount:o.amount, maquininhaId:o.r.maquininhaId, maquininhaNome:o.r.maquininhaNome, parcelas:o.r.parcelas }); desmarcarForma(); renderPaymentParts(); }
  let chaveMaq = null; // t-rec3 revisão final I1: chave da parte em cobrança até a maquininha responder
  async function cobrarParteNaMaquininha(o){
    if(cobMaqAtiva) return; // toque duplo
    cobMaqAtiva = true;
    try{
      const term = await terminalDaMaquininha(o.r.maquininhaId);
      // Venda sem internet (passo 4): a cobrança integrada passa pelo servidor; sem internet, passa na maquininha
      // digitando o valor e a parte entra sem integração.
      if(term && semInternetAgora()) toast('Sem internet: passe na '+(o.r.maquininhaNome||'maquininha')+' digitando o valor. A cobrança integrada volta com a internet.');
      if(!term || semInternetAgora()){ adicionarParte(o); if(o.doConfirmar) document.getElementById('confirmPayBtn').click(); return; }
      const forma = formaConnect(o.method);
      const maq = (state.maquininhas||[]).find(m=>m.id===o.r.maquininhaId);
      const parcelamento = forma==='credito' && o.r.parcelas>1 ? jurosDoParcelado(maq) : undefined;
      const nome = h(o.r.maquininhaNome||'maquininha');
      travarParaMaquininha(true);
      painelMaq(`<p class="pay-maq-espera-t"><b>Aguardando na ${nome}</b> — <span class="mono">${fmt(o.amount)}</span> ${h(textoForma(o.method, o.r.parcelas))}</p><p class="sub" id="payMaqMsg">Passe o cartão na maquininha.</p><button type="button" class="btn btn-sm" id="payMaqCancelar">Cancelar</button>`);
      // Revisão final I1: a mesma parte (forma, valor, maquininha, parcelas) repete a chave até uma resposta da
      // maquininha; o servidor devolve a mesma cobrança em vez de criar outra (rede lenta, "Tentar de novo").
      const assinatura = [o.method, o.amount, o.r.maquininhaId, o.r.parcelas].join('|');
      if(!chaveMaq || chaveMaq.assinatura!==assinatura){
        const uuid = (crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36)+Math.random().toString(36).slice(2));
        chaveMaq = { assinatura, chave:'venda:'+origemCob+':'+uuid };
      }
      const cob = cobrarNaMaquininha({ terminalId:term.id, origemId:origemCob, valorCentavos:Math.round(o.amount*100), forma, parcelas:o.r.parcelas, parcelamento,
        chave:chaveMaq.chave,
        aoNaoCancelou:()=>{ const m = document.getElementById('payMaqMsg'); if(m) m.textContent = 'A maquininha não deixa cancelar daqui. Cancele na maquininha; esta tela segue quando ela responder.'; } });
      const bc = document.getElementById('payMaqCancelar');
      if(bc) bc.onclick = ()=>{ bc.disabled = true; const m = document.getElementById('payMaqMsg'); if(m) m.textContent = 'Pedindo para cancelar…'; cob.cancelar(); };
      const res = await cob.promessa;
      if(!(res.situacao==='falha' && !res.naoEnviada)) chaveMaq = null; // resposta da maquininha (ou nada enviado): próxima tentativa é nova
      travarParaMaquininha(false);
      if(!document.getElementById('confirmPayBtn')) return; // a janela foi trocada no meio
      if(res.situacao==='paga'){
        const c = res.cobranca, d = c.dados_autorizacao || {};
        // Revisão final I4: grava sempre a forma e as parcelas que a maquininha devolveu; compara com o que voltou.
        let method = o.method, parcelas = o.r.parcelas, semForma = false;
        if(d.forma && d.forma!==forma){ const m2 = metodoDaFormaConnect(d.forma, methods); if(m2) method = m2; else semForma = true; }
        if(Number.isInteger(d.parcelas) && d.parcelas>=1) parcelas = d.parcelas;
        const semTaxa = !semForma && (method!==o.method || parcelas!==o.r.parcelas) && !retratoMaquininha(method, o.r.maquininhaId, parcelas);
        const pago = Number.isInteger(c.valor_pago_centavos) ? arredondaCentavos(c.valor_pago_centavos/100) : o.amount;
        tempPayments.push({ method, amount:pago, maquininhaId:o.r.maquininhaId, maquininhaNome:o.r.maquininhaNome, parcelas,
          cobrancaId:c.id, bandeira:String(d.bandeira||''), nsu:String(d.nsu||''), autorizacao:String(d.autorizacao||'') });
        document.getElementById('modalRoot').dataset.maqPaga = 'true';
        painelMaq(''); desmarcarForma(); renderPaymentParts();
        if(semForma) toast('A maquininha passou '+String(d.forma)+', que não está ligada nas formas de pagamento: a parte ficou como '+textoForma(o.method, parcelas)+'. Confira em Financeiro.');
        else if(method!==o.method || parcelas!==o.r.parcelas) toast('A maquininha passou '+textoForma(method, parcelas)+' (o caixa tinha escolhido '+textoForma(o.method, o.r.parcelas)+').'+(semTaxa?' Combinação sem taxa cadastrada: confira em Maquininhas.':''));
        if(Math.abs(pago-o.amount)>TOLERANCIA_CENTAVO) toast('A maquininha recebeu '+fmt(pago)+' (pedido: '+fmt(o.amount)+').');
        else toast('Aprovado na '+(o.r.maquininhaNome||'maquininha')+'.');
        if(o.doConfirmar && tempPayments.reduce((a,p)=>a+p.amount,0)+TOLERANCIA_CENTAVO>=finalTotal) document.getElementById('confirmPayBtn').click();
        return;
      }
      const semIntegracao = ()=>{ logAction('Maquininha integrada sem resposta ('+(o.r.maquininhaNome||'')+'): '+fmt(o.amount)+' '+methodLabel(o.method)+' lançado sem integração'); chaveMaq = null; painelMaq(''); adicionarParte(o); };
      if(res.situacao==='falha' && res.naoEnviada){
        // Garantido que nada foi à maquininha (pausado, forma recusada antes de enviar): lançar à mão é seguro.
        painelMaq(`<p class="pay-maq-espera-t"><b>${nome}</b>: ${h(res.motivo)}</p><p class="sub">Se preferir, passe na maquininha digitando o valor e lance sem integração.</p><button type="button" class="btn btn-sm" id="payMaqSemIntegracao">Lançar sem integração</button> <button type="button" class="btn btn-sm" id="payMaqVoltar">Voltar</button>`);
        document.getElementById('payMaqSemIntegracao').onclick = semIntegracao;
        document.getElementById('payMaqVoltar').onclick = ()=>painelMaq('');
        return;
      }
      if(res.situacao==='falha'){
        // Revisão final I1: pode haver cobrança viva na maquininha (rede caiu na resposta, queda no criar, ocupada).
        // "Tentar de novo" repete a mesma chave; lançar à mão só depois de o caixa confirmar que conferiu.
        painelMaq(`<p class="pay-maq-espera-t"><b>${nome}</b>: ${h(res.motivo)}</p><p class="sub">Confira na maquininha antes de cobrar de outro jeito: ela pode estar mostrando esta cobrança.</p><button type="button" class="btn btn-sm" id="payMaqTentar">Tentar de novo</button> <button type="button" class="btn btn-sm" id="payMaqConferirSem">Lançar sem integração</button> <button type="button" class="btn btn-sm" id="payMaqVoltar">Voltar</button>`);
        document.getElementById('payMaqTentar').onclick = ()=>{ painelMaq(''); cobrarParteNaMaquininha(o); };
        document.getElementById('payMaqConferirSem').onclick = async ()=>{
          const ok = await askConfirm({ title:'Lançar sem integração?', message:'Confira na maquininha: ela não pode estar mostrando esta cobrança. Se o cliente passar o cartão nela também, ele paga duas vezes.', confirmLabel:'Conferi, lançar', cancelLabel:'Voltar' });
          if(ok) semIntegracao();
        };
        document.getElementById('payMaqVoltar').onclick = ()=>painelMaq('');
        return;
      }
      const motivos = { recusada:'Recusado na maquininha'+(res.motivo?': '+res.motivo:'.'), cancelada:'Cancelado na maquininha.', expirada:'A maquininha não respondeu. Confira nela antes de cobrar de novo.',
        sem_resposta:'A maquininha não respondeu. Confira nela antes de cobrar de novo.', devolvida:'Devolvido na maquininha.',
        desconhecida:'Sem resposta da maquininha. Confira nela; o administrador resolve em Financeiro › Cobranças.' };
      painelMaq(`<p class="pay-maq-espera-t"><b>${nome}</b>: ${h(motivos[res.situacao]||res.motivo||'Não aprovado.')}</p><button type="button" class="btn btn-sm" id="payMaqVoltar">Voltar</button>`);
      document.getElementById('payMaqVoltar').onclick = ()=>painelMaq('');
    } finally { cobMaqAtiva = false; }
  }
  // Revisão final I2: ao abrir, pagamento já aprovado nesta conta e sem venda (página recarregada no meio) é oferecido.
  async function oferecerAprovadas(){
    const lista = (await cobrancasAprovadasSemVenda(origemCob)).filter(c=>!tempPayments.some(p=>p.cobrancaId===c.id));
    if(!lista.length || !document.getElementById('confirmPayBtn') || cobMaqAtiva) return;
    const c = lista[0], d = c.dados_autorizacao || {};
    const maq = (state.maquininhas||[]).find(m=>m.id===c.maquininhaId);
    const method = metodoDaFormaConnect(d.forma, methods) || '';
    const valor = arredondaCentavos((Number.isInteger(c.valor_pago_centavos) ? c.valor_pago_centavos : c.valor_centavos)/100);
    const parcelas = Number.isInteger(d.parcelas) && d.parcelas>=1 ? d.parcelas : 1;
    const nome = h((maq && maq.nome) || 'maquininha');
    if(!method){ painelMaq(`<p class="pay-maq-espera-t"><b>Pagamento já aprovado na ${nome}</b> — <span class="mono">${fmt(valor)}</span></p><p class="sub">A forma dele não está ligada aqui. Confira em Financeiro › Cobranças.</p><button type="button" class="btn btn-sm" id="payMaqVoltar">Voltar</button>`); document.getElementById('payMaqVoltar').onclick = ()=>painelMaq(''); return; }
    const extra = [d.bandeira, d.nsu ? 'NSU '+d.nsu : ''].filter(Boolean).join(' · ');
    painelMaq(`<p class="pay-maq-espera-t"><b>Pagamento já aprovado na ${nome}</b> — <span class="mono">${fmt(valor)}</span> ${h(textoForma(method, parcelas))}</p><p class="sub">${h(extra ? extra+'. ' : '')}Ficou sem venda (a tela foi fechada antes de confirmar). Use nesta venda para não cobrar de novo.</p><button type="button" class="btn btn-sm btn-primary" id="payMaqUsar">Usar nesta venda</button> <button type="button" class="btn btn-sm" id="payMaqVoltar">Agora não</button>`);
    document.getElementById('payMaqUsar').onclick = ()=>{
      tempPayments.push({ method, amount:valor, maquininhaId:c.maquininhaId, maquininhaNome:(maq && maq.nome)||'', parcelas,
        cobrancaId:c.id, bandeira:String(d.bandeira||''), nsu:String(d.nsu||''), autorizacao:String(d.autorizacao||'') });
      document.getElementById('modalRoot').dataset.maqPaga = 'true';
      logAction('Pagamento já aprovado na maquininha recuperado na venda ('+fmt(valor)+', '+methodLabel(method)+')');
      painelMaq(''); desmarcarForma(); renderPaymentParts();
    };
    document.getElementById('payMaqVoltar').onclick = ()=>painelMaq('');
  }
  oferecerAprovadas();
  function addCurrentPayment(doConfirmar){
    if(semFormas){ toast(avisoSemFormas); return false; }
    const method = currentMethod().method; const amount = parseFloat(document.getElementById('payPartAmount').value);
    if(!method){ toast('Escolha a forma de pagamento.'); return false; }
    const member = selMember.value ? state.members.find(m=>m.id===selMember.value) : null;
    if(!amount || amount<=0){ toast('Informe o valor desta forma de pagamento.'); return false; }
    if(method==='fiado' && (!member || memberBlockedByDebt(member))){ toast(!member?'Selecione um associado para usar fiado.':'Associado com pendência não pode usar fiado.'); return false; }
    if(method==='fiado' && debtIncluded>TOLERANCIA_CENTAVO){ toast('Para lançar no fiado, desmarque "Cobrar a pendência anterior junto".'); return false; }
    // t-maq: com maquininha ativa para o tipo, a escolha é obrigatória (venda de cartão sem maquininha deixaria o líquido errado)
    // 04/12 (pedido do dono): a maquininha deixou de ser obrigatória; sem escolher, a parte entra com a taxa geral da forma.
    const rMaq = maqEscolha ? retratoMaquininha(method, maqEscolha.id, maqEscolha.parcelas) : null;
    if(precisaMaquininha(method) && !rMaq){ toast('Escolha a maquininha.'); return false; } // ligada: obrigatória
    if(rMaq){
      const r = rMaq;
      // t-rec3: com "Cobrar na maquininha pelo caixa" ligado, a parte só entra quando a maquininha aprovar.
      if(maquininhaNoCaixa()){ if(!cobMaqAtiva) cobrarParteNaMaquininha({ method, amount:arredondaCentavos(amount), r, doConfirmar:!!doConfirmar }); return false; }
      tempPayments.push({ method, amount, maquininhaId:r.maquininhaId, maquininhaNome:r.maquininhaNome, parcelas:r.parcelas });
      desmarcarForma(); renderPaymentParts(); return true;
    }
    tempPayments.push({method,amount}); desmarcarForma(); renderPaymentParts(); return true; // a próxima parte também precisa escolher a forma
  }
  // D4, 08/11 (pedido do dono): na comanda do colaborador o restante inteiro vai para a conta dele no Confirmar;
  // "+ Adicionar" e "Rachar a conta" ficam escondidos e travados (não mudavam nada e confundiam).
  document.getElementById('addPaymentBtn').onclick = ()=>{ addCurrentPayment(false); };
  document.getElementById('payPartAmount').addEventListener('input', mostrarTroco);
  document.getElementById('payPartAmount').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); document.getElementById('addPaymentBtn').click(); } });
  recomputeTotals();
  const avisoDescontoMaq = 'Há pagamento aprovado na maquininha: remova a parte antes de mudar o desconto.';
  document.getElementById('applyCouponBtn').onclick = ()=>{
    if(temParteMaq()){ toast(avisoDescontoMaq); return; } // t-rec3
    const code = document.getElementById('payCoupon').value.trim().toUpperCase();
    const c = state.coupons.find(x=>x.code===code && isCouponUsable(x));
    if(!c){ toast('Cupom inválido ou inativo.'); return; }
    // 01/12: cupom vinculado a produtos/categorias desconta só desses itens.
    const baseCupom = typeof cupomBase==='function' ? cupomBase(c, (currentSaleDraft&&currentSaleDraft.items)||[], subtotal) : subtotal;
    if(!(baseCupom>0)){ toast('Nenhum produto deste cupom está na conta.'); return; }
    discount = c.type==='percent' ? Math.round(baseCupom*c.value)/100 : Math.min(baseCupom,c.value);
    discountKind = 'cupom'; discountBy = ''; discountPct = null; appliedCouponCode = code; // o cupom troca o desconto manual
    recomputeTotals();
    tempPayments = []; renderPaymentParts();
    toast('Cupom '+code+' aplicado.');
  };
  // 01/12 (pedido do dono): desconto em R$ ou % na hora de cobrar. Administrador aplica direto; outro perfil precisa
  // do PIN de um administrador (conferido no servidor pela staff-auth). Um desconto por vez: troca o cupom.
  function lerDesconto(){
    const tipo = document.getElementById('payDiscType').value, n = Number(String(document.getElementById('payDiscValue').value||'').trim().replace(',','.'));
    if(!Number.isFinite(n) || n<=0){ toast('Digite o valor do desconto.'); return null; }
    if(tipo==='pct' && n>100){ toast('O desconto não pode passar de 100%.'); return null; }
    const valor = tipo==='pct' ? Math.round(subtotal*n)/100 : Math.min(subtotal, arredondaCentavos(n));
    if(!(valor>0)){ toast('Desconto inválido.'); return null; }
    return { valor, pct: tipo==='pct' ? n : null };
  }
  function aplicarDesconto(d, quem){
    if(temParteMaq()){ toast(avisoDescontoMaq); return; } // t-rec3
    discount = d.valor; discountPct = d.pct; discountKind = 'manual'; discountBy = quem; appliedCouponCode = '';
    document.getElementById('payCoupon').value = '';
    recomputeTotals(); tempPayments = []; renderPaymentParts();
    logAction('Desconto na cobrança: '+fmt(d.valor)+(d.pct!=null?' ('+d.pct+'%)':'')+' por '+quem);
    toast('Desconto de '+fmt(d.valor)+' aplicado.');
  }
  const authBox = document.getElementById('payDiscAuth');
  document.getElementById('applyDiscBtn').onclick = ()=>{
    const d = lerDesconto(); if(!d) return;
    if(isAdminUser()){ aplicarDesconto(d, currentUser.name); return; }
    const admins = (state.users||[]).filter(u=>u && u.role==='admin' && u.active!==false);
    if(!admins.length){ toast('Nenhum administrador cadastrado para autorizar.'); return; }
    document.getElementById('payDiscAdmin').innerHTML = admins.map(u=>`<option value="${h(u.id)}">${h(u.name)}</option>`).join('');
    document.getElementById('payDiscErr').textContent = ''; document.getElementById('payDiscPin').value = '';
    authBox.hidden = false; document.getElementById('payDiscPin').focus();
  };
  document.getElementById('payDiscAuthCancel').onclick = ()=>{ authBox.hidden = true; };
  document.getElementById('payDiscPin').addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); document.getElementById('payDiscAuthOk').click(); } });
  document.getElementById('payDiscAuthOk').onclick = async ()=>{
    const d = lerDesconto(); if(!d) return;
    const err = document.getElementById('payDiscErr'), btn = document.getElementById('payDiscAuthOk');
    const admin = (state.users||[]).find(u=>u.id===document.getElementById('payDiscAdmin').value), pin = document.getElementById('payDiscPin').value;
    if(!admin){ err.textContent = 'Escolha um administrador.'; return; }
    if(!pin){ err.textContent = 'Digite o PIN do administrador.'; return; }
    btn.disabled = true; err.textContent = '';
    let msg = '', quem = admin.name;
    try{
      if(isCloudMode()){
        const r = await staffAuthCall({ action:'verify', staff_id:admin.id, pin });
        if(r.error) msg = r.error; else if(!r.data || r.data.role!=='admin') msg = 'Este PIN não é de administrador.'; else quem = r.data.name || admin.name;
      } else if(String(admin.pin||'')!==String(pin)) msg = 'PIN incorreto.';
    }catch(e){ msg = 'Não foi possível conferir o PIN agora. Tente de novo.'; }
    btn.disabled = false;
    if(msg){ err.textContent = msg; document.getElementById('payDiscPin').value = ''; return; }
    authBox.hidden = true;
    aplicarDesconto(d, quem+' (autorizado no caixa de '+(currentUser?currentUser.name:'—')+')');
  };
  document.getElementById('clearDiscBtn').onclick = ()=>{
    if(temParteMaq()){ toast(avisoDescontoMaq); return; } // t-rec3
    discount = 0; discountKind = ''; discountBy = ''; discountPct = null; appliedCouponCode = '';
    document.getElementById('payCoupon').value = ''; document.getElementById('payDiscValue').value = '';
    recomputeTotals(); tempPayments = []; renderPaymentParts(); toast('Desconto retirado.');
  };
  function payKeyHandler(e){
    if(!document.getElementById('confirmPayBtn')){ document.removeEventListener('keydown',payKeyHandler); return; }
    const tag=(e.target.tagName||'').toLowerCase();
    if(tag==='input'||tag==='select'||tag==='textarea') return;
    const key = e.key.toUpperCase();
    const btn = document.querySelector('.pay-method-btn[data-key="'+key+'"]');
    if(btn){ e.preventDefault(); btn.click(); }
  }
  document.addEventListener('keydown', payKeyHandler);
  document.getElementById('confirmPayBtn').onclick = async ()=>{
    // 01/12: CPF/CNPJ na nota (vai para a NFC-e; a função nfce lê sale.cpfNaNota). Conferido antes de mexer no pagamento.
    const docEl = document.getElementById('payDocNota'), docNota = docEl && typeof docNotaLido==='function' ? docNotaLido(docEl.value) : '';
    if(docNota===null){ toast('CPF ou CNPJ inválido. Confira os números ou deixe em branco.'); docEl.focus(); return; }
    // UX lote 1 (06/11): no caso comum (uma forma só, valor já preenchido) o Confirmar respondia
    // "Ainda falta R$ X" e exigia clicar Adicionar antes. Agora, se ainda falta e há valor no
    // campo, a forma escolhida entra sozinha. Se isso gerar troco para sócio, para aqui para o
    // caixa escolher "Devolver Troco" ou "Deixar como Crédito" e confirmar de novo.
    // D3: na comanda de colaborador vai sempre o restante inteiro para a conta (o valor do campo não vale).
    const faltaAntes = finalTotal - tempPayments.reduce((a,p)=>a+p.amount,0);
    if(semFormas && faltaAntes>TOLERANCIA_CENTAVO){ toast(avisoSemFormas); return; }
    const valorNoCampo = parseFloat(document.getElementById('payPartAmount').value);
    if(faltaAntes>TOLERANCIA_CENTAVO && valorNoCampo>0){
      if(!addCurrentPayment(true)) return;
      const sobra = tempPayments.reduce((a,p)=>a+p.amount,0) - finalTotal;
      if(sobra>TOLERANCIA_CENTAVO && selMember.value) return;
    }
    const memberId = selMember.value || null;
    const member = memberId ? state.members.find(m=>m.id===memberId) : null;
    if(tempPayments.some(p=>p.method==='fiado')){
      if(!member){ toast('Selecione um associado para usar fiado.'); return; }
      if(memberBlockedByDebt(member)){ toast('Associado com pendência não pode usar fiado.'); return; }
      if(debtIncluded>TOLERANCIA_CENTAVO){ toast('Para lançar no fiado, desmarque "Cobrar a pendência anterior junto".'); return; }
    }
    const received = tempPayments.reduce((a,p)=>a+p.amount,0);
    if(received+TOLERANCIA_CENTAVO<finalTotal){ toast('Ainda falta '+fmt(finalTotal-received)+'.'); return; }
    const payments = tempPayments.map(p=>({...p}));
    const change = Math.max(0,received-finalTotal);
    let creditFromChange = 0;
    // Troco que sai da gaveta por excedente pago em Pix/cartão (OP-02).
    const cashChangeOut = [];
    if(change>TOLERANCIA_CENTAVO){
      if(member && changeDecision==='credito'){
        creditFromChange = change; // dinheiro fica todo registrado; excedente vira crédito do sócio
      } else {
        // O troco físico sai da gaveta: desconta primeiro das linhas em dinheiro
        // (a mais recente antes). Antes saía da última forma lançada, e "dinheiro
        // e depois Pix" gravava o Pix a menos e a gaveta fechava com falta.
        const order = payments.map((p,i)=>i).sort((a,b)=>((payments[b].method==='dinheiro')-(payments[a].method==='dinheiro')) || (b-a));
        let remaining = change;
        for(const i of order){
          if(remaining<=TOLERANCIA_CENTAVO) break;
          const p = payments[i];
          const take = arredondaCentavos(Math.min(p.amount, remaining));
          if(take<=0) continue;
          p.received = p.amount; p.change = arredondaCentavos((p.change||0)+take); p.amount = arredondaCentavos(p.amount-take); remaining = arredondaCentavos(remaining-take);
          // Excedente em Pix/cartão devolvido em dinheiro: a gaveta perde esse valor.
          if(p.method!=='dinheiro' && p.method!=='fiado') cashChangeOut.push({method:p.method, amount:take});
        }
      }
    }
    document.removeEventListener('keydown', payKeyHandler);
    const wantReceipt = !!(document.getElementById('payPrintReceipt')||{}).checked;
    // OP-15: a venda guarda como o total foi formado (antes só o total final, sem saber de cupom ou desconto).
    // A pendência sai das formas de pagamento: a venda fica só com o consumo e a pendência
    // entra como recebimento de fiado (extrato do sócio e caixa), depois da venda gravada.
    const { salePayments, debtParts } = splitDebtFromPayments(payments, debtIncluded);
    const meta = { ...(docNota ? { cpfNaNota: docNota } : {}), subtotal: arredondaCentavos(subtotal), discount: arredondaCentavos(discount), couponCode: appliedCouponCode||null, ...(discountKind==='manual' && discount>0 ? { discountKind:'manual', discountBy, ...(discountPct!=null?{ discountPct }:{}) } : {}), staffDiscount: arredondaCentavos(staffDiscount||0), creditApplied: arredondaCentavos(creditApplied||0), serviceCharge: serviceAmount, partialPaid };
    if(debtIncluded>TOLERANCIA_CENTAVO) meta.debtPaid = debtIncluded;
    // Cliente avulso do Novo pedido (15/11): o local escolhido vai para a ficha e para a venda.
    // 01/12: a Ficha também leva o local escolhido (opcional).
    if(mode==='balcao' && (currentSaleDraft.avulsoNp || currentSaleDraft.local)) meta.local = currentSaleDraft.local||'';
    const closedSaleId = await finalizeSale(mode, comandaId, memberId, salePayments, arredondaCentavos(finalTotal-debtIncluded), creditApplied, creditFromChange, meta);
    if(closedSaleId){
      if(debtParts.length){ const debtAntes = Number(member && member.debt)||0; // etapa 4: conta zerada manda "consumo liberado"
        if(await recordDebtPaidWithSale(member, debtParts, closedSaleId) && typeof fiadoWaAposPagamento==='function') fiadoWaAposPagamento(member.id, debtAntes); }
      recordChangeOutInCash(cashChangeOut, closedSaleId);
      // t-rec3: liga as cobranças da maquininha à venda (se falhar, o servidor manda para Conferir em 30 min).
      const cobIds = payments.map(p=>p.cobrancaId).filter(Boolean);
      if(cobIds.length) recebimentosChamar({ acao:'vincular', ids:cobIds, vinculo:closedSaleId }).then(r=>{ if(r && r.falha) console.warn('[t-rec3] vincular:', r.falha); else cobMaqPendenteTirar(cobIds); });
      delete document.getElementById('modalRoot').dataset.maqPaga;
      if(wantReceipt) printSaleReceipt(closedSaleId);
      autoEmitNfce(closedSaleId); // não espera: a venda já está registrada
      if(mode==='balcao') document.getElementById('modalRoot').dataset.confirmPdv='false';
      delete document.getElementById('modalRoot').dataset.avulsoPendente; // avulso pago: fechar não é cancelar
      closeModal();
      if(change-creditFromChange>TOLERANCIA_CENTAVO) avisoTroco(change-creditFromChange);
    }
  };
}
if(typeof document.addEventListener==='function') document.addEventListener('click', e=>{
  const b = e.target && e.target.closest && e.target.closest('.report-period-links button, .history-quick-links button');
  if(!b) return;
  b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('active', x===b));
});
function showSalePendingWarning(){
  const btn = document.getElementById('confirmPayBtn'); if(!btn || document.getElementById('salePendingWarning')) return;
  const box = document.createElement('div');
  box.id = 'salePendingWarning'; box.className = 'sale-pending-warning'; box.setAttribute('role','alert');
  box.textContent = 'O pedido já foi para a cozinha, mas a venda ainda não foi registrada. Clique em confirmar de novo antes de fechar esta tela.';
  btn.parentNode.insertBefore(box, btn);
}
/* Pendência do sócio cobrada junto no fechamento (pedido do dono, 18/10): sócio liberado com a
   senha do administrador consome com fiado em aberto; ao fechar, o total traz consumo + pendência.
   No caixa dá para desmarcar ("Cobrar a pendência anterior junto"); o garçom cobra sempre. */
function memberDebtDue(member){ return member ? Math.max(0, arredondaCentavos(Number(member.debt)||0)) : 0; }
// Separa a pendência das formas de pagamento, tirando das últimas linhas lançadas.
function splitDebtFromPayments(payments, debt){
  const salePayments = payments.map(p=>({...p})), debtParts = [];
  let remaining = arredondaCentavos(Number(debt)||0);
  for(let i=salePayments.length-1; i>=0 && remaining>TOLERANCIA_CENTAVO; i--){
    const p = salePayments[i];
    const take = arredondaCentavos(Math.min(p.amount, remaining));
    if(take<=0) continue;
    debtParts.unshift(p.maquininhaId ? { method:p.method, amount:take, maquininhaId:p.maquininhaId, parcelas:p.parcelas||1 } : { method:p.method, amount:take }); // t-maq: a parte da pendência leva a maquininha
    p.amount = arredondaCentavos(p.amount-take); remaining = arredondaCentavos(remaining-take);
  }
  return { salePayments: salePayments.filter(p=>p.amount>TOLERANCIA_CENTAVO || p.change), debtParts };
}
// Mesmo registro do "Registrar Pagamento" da conta corrente: extrato do sócio + entrada no caixa.
async function recordDebtPaidWithSale(member, debtParts, saleId){
  try{
    for(const part of debtParts){
      // t-maq: parte paga numa maquininha leva a taxa e o prazo dela (o nome só ganha coluna na etapa 2)
      const r = part.maquininhaId ? retratoMaquininha(part.method, part.maquininhaId, part.parcelas||1, part.bandeira) : null;
      const taxa = r ? { taxaPct:r.taxaPct, prazoDias:r.prazoDias } : taxaDaForma(part.method);
      const entryId = await MembersStore.recordDebtEntry(member.id, 'payment', part.amount, { reason:'Pendência paga no fechamento da venda #'+saleId, method:part.method, saleId, ...taxa /* t-taxa: cartão pago junto com a venda leva a taxa da hora */ });
      recordFiadoPaymentInCash(member, part.amount, part.method, entryId);
    }
    logAction('Pendência de '+member.name+' paga junto com a venda #'+saleId+' — '+fmt(debtParts.reduce((a,p)=>a+p.amount,0)));
    return true;
  }catch(e){
    // A venda já está gravada: não volta atrás, avisa para lançar o pagamento na conta corrente.
    console.error('Falha ao baixar a pendência do sócio', saleId, e);
    logAction('ATENÇÃO: venda '+saleId+' registrada, mas o pagamento da pendência de '+member.name+' NÃO foi lançado — lançar em Contas › Fiado.');
    setTimeout(()=>toast('Venda registrada, mas a pendência do sócio NÃO foi baixada. Lance o pagamento na conta corrente.'), 2700);
    return false;
  }
}
async function finalizeSale(mode, comandaId, memberId, payments, total, creditApplied, creditFromChange, saleMeta){
  saleMeta = saleMeta || {};
  let debtEntries = null; // M9: lançamentos do sócio que vão junto no close_sale (nuvem)
  // Auditoria 03/11 (M8): o caixa pode ter sido fechado em outro aparelho (este só confere a cada 30 s).
  // Venda paga com o caixa já fechado não entrava em nenhum fechamento: confere antes de gravar.
  if(isCloudMode()){
    await refreshCashState();
    if(!state.cashSession || state.cashSession.status!=='open'){ renderScoreboard(); toast(caixaTravadoAqui()?textoCaixaTravado():'O caixa foi fechado em outro aparelho. Abra o caixa para receber este pagamento.','erro'); return false; } // caixa por operador (13/11): travado tem aviso próprio
  }
  const saleMember = memberId ? state.members.find(m=>m.id===memberId) : null;
  let who = memberId ? (saleMember||{}).name : (currentSaleDraft.customerName||'Cliente avulso');
  const cota = saleMember ? saleMember.code : '';
  const isExistingComanda = (mode==='comanda' && comandaId);
  const isExistingDelivery = (mode==='delivery' && comandaId);
  // D3 (08/11, pedido do dono): o consumo da comanda do colaborador entra no extrato dele como
  // "Consumo (colaborador)" (o extrato da conta do colaborador lista esses lançamentos pelo sale_id).
  const consumoColaborador = mode==='comanda' && memberIsColaborador(saleMember) && memberId===currentSaleDraft.memberId;
  const fiadoReason = consumoColaborador ? 'Consumo (colaborador)' : null;
  let orderNumber = null;
  // Venda nova: reaproveita id e numero entre tentativas da MESMA venda. Sem isso, um retry
  // depois de close_sale gravar no servidor mas a resposta se perder (timeout) gerava uid()
  // novo -> close_sale nao reconhecia o retry e duplicava a venda (e queimava outro numero).
  let pendingClose = null;
  if(!isExistingComanda && !isExistingDelivery){
    const closeKey = JSON.stringify([mode, comandaId||null, memberId||null, total, (currentSaleDraft.items||[]).map(i=>[i.productId, i.qty, i.price, !!i.canceled])]);
    pendingClose = (currentSaleDraft._pendingClose && currentSaleDraft._pendingClose.key===closeKey) ? currentSaleDraft._pendingClose : { key: closeKey, saleId: uid(), orderNumber: null };
    currentSaleDraft._pendingClose = pendingClose;
    if(pendingClose.orderNumber==null){
      try{ pendingClose.orderNumber = await nextOrderNumber(); }catch(e){ return false; }
    }
    orderNumber = pendingClose.orderNumber;
    // 15/12 (dono): venda por Ficha no app do garçom leva o número do pedido como nome (cozinha, bar, TV e papel).
    if(currentSaleDraft.ficha && orderNumber!=null){ who = 'Ficha '+orderNumber; currentSaleDraft.customerName = who; }
  }
  const cashDisplayId = state.cashSession ? (String(state.cashSession.displayId||state.cashSession.id||'').replace(/[^a-zA-Z0-9]/g,'').slice(-6)||'1') : null;
  const sale = {
    id: (isExistingComanda||isExistingDelivery) ? comandaId : pendingClose.saleId, type: mode, orderNumber, memberId, customerName: currentSaleDraft.customerName||'',
    items: currentSaleDraft.items, total, status:'closed', notes:currentSaleDraft.notes||'',
    payments, operatorId: currentUser.id, operatorName: currentUser.name,
    cashSessionId: state.cashSession ? state.cashSession.id : null, cashDisplayId,
    openedAt: new Date().toISOString(), closedAt: new Date().toISOString(),
    ...saleMeta
  };
  if(mode==='balcao'){
    const unsent = currentSaleDraft.items.filter(i=>!i.sent);
    if(unsent.length){
      const unsentWithEstacao = unsent.map(i=>{ const prod=state.products.find(p=>p.id===i.productId); return {...i, estacao: i.estacao || (prod&&prod.estacao) || 'cozinha'}; });
      // saleMeta.local: venda avulsa cobrada no app do garçom leva o local de entrega para a ficha.
      if(!await sendItemsToKitchen(sale.id, unsentWithEstacao, who, mode, saleMeta.local||'')) return false;
      unsent.forEach(i=>i.sent=true);
      const origem = currentUser.origem||'caixa';
      const groups = {};
      unsentWithEstacao.forEach(i=>{ const key=i.estacao||'cozinha'; (groups[key]=groups[key]||[]).push(i); });
      const printJobs = Object.keys(groups).map(estacao=>{
        const printer = resolvePrinterFor(estacao, origem);
        return { estacao, items:groups[estacao], printer: printer?printer.nome:null };
      });
      printNovoPedidoTickets(who, cota, saleMeta.local||'', printJobs, sale.orderNumber, { perguntarFichas:true });
      // Comprovante não sai sozinho: só se o cliente pedir (printSaleReceipt).
    }
  } else if(mode==='agendamento'){
    const unsent = currentSaleDraft.items.filter(i=>!i.sent);
    if(unsent.length && !await sendItemsToKitchen(sale.id, unsent, who, mode)) return false;
    unsent.forEach(i=>i.sent=true);
  }
  if(isExistingComanda){
    // OP-01: se o garçom lançou algo enquanto o caixa recebia, o valor pago não cobre a
    // comanda. Não fecha: avisa para reabrir e conferir o total.
    const fresh = await fetchFreshSales();
    const cur = fresh && fresh.find(x=>x.id===comandaId);
    if(cur){
      if(cur.status!=='open'||cur.canceled){ state.sales = fresh; toast('Esta comanda já foi fechada ou cancelada em outro aparelho.'); return false; }
      const merged = mergeDraftItems(cur.items, currentSaleDraft.items);
      const novos = merged.extras.filter(i=>!i.canceled);
      if(novos.length){ state.sales = fresh; toast('Chegou '+novos.length+' item(ns) novo(s) nesta comanda por outro aparelho. Feche o pagamento e reabra a comanda para conferir o total.'); return false; }
      currentSaleDraft.items = merged.items;
      // OP-13: os parciais entram nas formas de pagamento da venda (marcados partial, já contados
      // no caixa quando foram recebidos) e o total da venda volta a ser o total cheio.
      const parts = (cur.partialPayments||[]).filter(p=>!p.reversed).map(p=>({method:p.method, amount:Number(p.amount)||0, partial:true, partialId:p.id, at:p.at, taxaPct:p.taxaPct, prazoDias:p.prazoDias, who:p.who||'', operatorName:p.operatorName||'', ...(p.maquininhaId?{maquininhaId:p.maquininhaId, maquininhaNome:p.maquininhaNome, parcelas:p.parcelas}:{})}));
      if(parts.length){ sale.payments=[...parts, ...sale.payments]; total=arredondaCentavos(total+parts.reduce((t,p)=>t+p.amount,0)); sale.total=total; }
    }
  }
  // 09/11 (pedido do dono): cada pagamento (inclusive os parciais) leva label e tPag da forma.
  sale.payments = sale.payments.map(comDadosDaForma);
  if(isCloudMode()){
    // Grava a venda no servidor via RPC close_sale — atomica (trava a linha de
    // cantina2:sales, sem last-write-wins entre dois dispositivos) e idempotente
    // (um retry de rede com o mesmo sale.id devolve o resultado ja gravado em vez
    // de duplicar a venda).
    let patch;
    if(isExistingComanda){
      // OP-11: o sócio escolhido no pagamento vai também para a venda. Antes o fiado
      // caía no sócio escolhido e a venda continuava sem sócio (ou no antigo), e o
      // histórico, o "consumo de hoje" e o consumo do associado saíam errados.
      patch = { items:currentSaleDraft.items, total, status:'closed', payments:sale.payments, operatorId:sale.operatorId, operatorName:sale.operatorName, closedAt:sale.closedAt, ...saleMeta };
      if(memberId) patch.memberId = memberId;
    } else if(isExistingDelivery){
      const current = state.sales.find(s=>s.id===comandaId);
      patch = { memberId, customerName:currentSaleDraft.customerName||(current?current.customerName:''), items:currentSaleDraft.items, total, status:'closed', deliveryStatus:'entregue', payments:sale.payments, operatorId:sale.operatorId, operatorName:sale.operatorName, closedAt:sale.closedAt, ...saleMeta };
    } else {
      patch = sale;
    }
    // Auditoria 03/11 (M9): fiado, uso de crédito e crédito de troco vão na mesma transação do
    // fechamento. Antes eram gravados depois; se a rede caísse no meio, a venda ficava sem o fiado.
    // Ids fixos por venda: nova tentativa não duplica.
    const fiadoDaVenda = payments.filter(p=>p.method==='fiado').reduce((a,p)=>a+p.amount,0);
    const quem = (currentUser&&currentUser.name)||'';
    debtEntries = !memberId ? [] : [
      fiadoDaVenda>0 ? { id:sale.id+'-fiado', member_id:memberId, type:'debt', value:arredondaCentavos(fiadoDaVenda), reason:fiadoReason||'Venda #'+sale.id, sale_id:sale.id, created_by:quem } : null,
      Number(creditApplied)>TOLERANCIA_CENTAVO ? { id:sale.id+'-credito', member_id:memberId, type:'debt', value:arredondaCentavos(Number(creditApplied)), reason:'Uso de crédito na venda #'+sale.id, sale_id:sale.id, created_by:quem } : null,
      Number(creditFromChange)>TOLERANCIA_CENTAVO ? { id:sale.id+'-troco', member_id:memberId, type:'payment', value:arredondaCentavos(Number(creditFromChange)), reason:'Crédito de troco — Venda #'+sale.id, sale_id:sale.id, created_by:quem } : null,
    ].filter(Boolean);
    const { data: savedSale, error } = await supabaseClient.rpc('close_sale', { p_sale_id: sale.id, p_existing: !!(isExistingComanda||isExistingDelivery), p_sale_patch: patch, p_debt_entries: debtEntries });
    if(error){
      // OP-12: no balcão a comida já foi para a cozinha antes deste ponto. Se o
      // operador desistir aqui, sai pedido sem venda: o aviso fica fixo na tela.
      if(mode==='balcao' && (currentSaleDraft.items||[]).some(i=>i.sent)) showSalePendingWarning();
      // Item 4 (auditoria 11/11): o banco recusou por conferência ou permissão. Mostra o motivo e mantém a janela aberta.
      const recusa = textoRecusaVenda(error, { items: currentSaleDraft.items });
      if(recusa){ toast(recusa,'erro'); return false; }
      toast('Não foi possível registrar a venda agora. Tente de novo.'); return false;
    }
    const idx = state.sales.findIndex(s=>s.id===sale.id);
    if(idx>-1) state.sales[idx] = savedSale; else state.sales.push(savedSale);
    markSaleServer(savedSale);
    // 02/12: comanda reaberta: o close_sale grava com '-r<n>' no id (o da primeira vez está estornado). O extrato em memória usa o mesmo.
    const reab = ((savedSale||{}).reopenHistory||[]).length;
    if(reab) debtEntries.forEach(e=>{ e.id += '-r'+reab; });
  } else {
    if(mode==='comanda' && comandaId){
      const idx = state.sales.findIndex(s=>s.id===comandaId);
      if(idx>-1) state.sales[idx] = {...state.sales[idx], ...(memberId?{memberId}:{}), items:currentSaleDraft.items, total, status:'closed', payments:sale.payments, operatorId:sale.operatorId, operatorName:sale.operatorName, closedAt:sale.closedAt};
    } else if(isExistingDelivery){const idx=state.sales.findIndex(s=>s.id===comandaId);if(idx>-1)state.sales[idx]={...state.sales[idx],memberId,customerName:currentSaleDraft.customerName||state.sales[idx].customerName,items:currentSaleDraft.items,total,status:'closed',deliveryStatus:'entregue',payments:sale.payments,operatorId:sale.operatorId,operatorName:sale.operatorName,closedAt:sale.closedAt};}
    else { state.sales.push(sale); }
    save('sales');
  }
  if(mode==='agendamento' && comandaId){
    const sch = state.scheduled.find(x=>x.id===comandaId);
    if(sch){ sch.status='entregue'; save('scheduled'); }
  }
  const fiadoTotal = payments.filter(p=>p.method==='fiado').reduce((a,p)=>a+p.amount,0);
  let fiadoMemberForPrompt = null;
  try{
  if(debtEntries){
    // M9: já gravados pelo close_sale; aqui só entram no extrato em memória.
    const m = state.members.find(x=>x.id===memberId);
    if(m && debtEntries.length){
      m.debtHistory = m.debtHistory||[];
      debtEntries.forEach(e=>{ if(!m.debtHistory.some(x=>x.id===e.id)) m.debtHistory.unshift(debtEntryFromRow({ ...e, at:sale.closedAt })); });
      recalcMemberDebtLocal(m);
      if(debtEntries.some(e=>e.id.startsWith(sale.id+'-fiado'))) fiadoMemberForPrompt = m;
    }
  } else {
  if(fiadoTotal>0 && memberId){
    const m = state.members.find(x=>x.id===memberId);
    if(m){ await MembersStore.recordDebtEntry(m.id, 'debt', fiadoTotal, { reason:fiadoReason||'Venda #'+sale.id, saleId: sale.id }); fiadoMemberForPrompt = m; }
  }
  if(Number(creditApplied)>TOLERANCIA_CENTAVO && memberId){
    const m = state.members.find(x=>x.id===memberId);
    if(m) await MembersStore.recordDebtEntry(m.id, 'debt', creditApplied, { reason:'Uso de crédito na venda #'+sale.id, saleId: sale.id });
  }
  if(Number(creditFromChange)>TOLERANCIA_CENTAVO && memberId){
    const m = state.members.find(x=>x.id===memberId);
    if(m) await MembersStore.recordDebtEntry(m.id, 'payment', creditFromChange, { reason:'Crédito de troco — Venda #'+sale.id, saleId: sale.id });
  }
  }
  await applyAutomaticLoyalty(memberId,total,sale.id);
  }catch(e){
    // A venda JA esta gravada (close_sale). Nao devolve false: o operador tentaria de novo e
    // duplicaria os lancamentos que ja entraram. Avisa e registra pra conferencia manual.
    console.error('Falha ao lancar fiado/credito/pontos da venda', sale.id, e);
    logAction('ATENÇÃO: venda '+sale.id+' registrada, mas fiado/crédito/pontos do sócio NÃO foram lançados por erro — conferir no extrato do sócio.');
    setTimeout(()=>toast('Venda registrada, mas o fiado/crédito do sócio NÃO foi lançado. Confira o extrato do sócio.'), 2700);
  }
  // Comprovante só quando o cliente pede (decisão de 12/10): botão "Imprimir comprovante" no
  // detalhe da comanda (printSaleReceipt). Antes saía sozinho na venda de balcão.
  // Avulso do Novo pedido (revisão 15/11): não deixa rascunho vazio de balcão no lugar da Ficha em andamento
  // (renderBalcaoPdv adotaria o rascunho novo e a Ficha sumiria); sem rascunho, volta o balcaoDraft.
  if(currentSaleDraft && currentSaleDraft.avulsoNp) currentSaleDraft = null; else newDraft(mode);
  if(mode==='balcao'){ balcaoCategory = ''; balcaoQuery = ''; } // 26/11 (opção A do dono): depois de cobrar, a Ficha volta às categorias
  toast('Venda registrada.'); logAction('Venda registrada — '+fmt(total)); renderAll();
  // D3: consumo do colaborador sai do salário; não oferece a cobrança por WhatsApp.
  // Etapa 4 do WhatsApp (26/11): com "No fiado, mandar sozinho" ligado, a cobrança vai sem perguntar (fiado-whatsapp.js).
  if(fiadoMemberForPrompt && !consumoColaborador && !(typeof fiadoWaAoFechar==='function' && fiadoWaAoFechar(fiadoMemberForPrompt))) promptWhatsAppCollection(fiadoMemberForPrompt);
  return sale.id;
}

