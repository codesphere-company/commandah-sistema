/* ============ DIVIDIR A CONTA POR PRODUTO ============
   02/12 (pedido do dono): no pagamento da comanda, marcar só os produtos que a pessoa consumiu e receber a parte dela.
   Cada parte é um pagamento parcial (OP-13): já entra no caixa, a comanda continua aberta e o fechamento cobra só o que
   falta. O parcial guarda em "itens" o que pagou ([{ key, qty, name }]); produto pago não pode ser marcado de novo, e o
   estorno do parcial libera. A quantidade aceita fração (0,5 = item dividido por dois). */
let dividirConta = null; // { saleId, qtd:{ key: número } }
/* 04/12 (pedido do dono): "se a comanda está aberta e o cliente quer pagar só o que consumiu e pôr mais um pedido".
   Antes de receber a parte, pergunta se a pessoa vai pedir mais alguma coisa. "Sim" guarda o que estava marcado, abre o
   Novo pedido da comanda e, confirmado o pedido, volta para a divisão com o que estava marcado e o pedido novo marcado. */
let dcPendente = null; // { saleId, qtd, forma, quem, antes:[keys], em }

function dcLinhas(s){
  const pagos = {};
  ((s&&s.partialPayments)||[]).filter(p=>!p.reversed).forEach(p=>(p.itens||[]).forEach(i=>{ pagos[i.key] = (pagos[i.key]||0)+(Number(i.qty)||0); }));
  // itens antigos sem lineId podem ter a mesma chave: somam numa linha só
  const m = new Map();
  ((s&&s.items)||[]).filter(i=>!i.canceled && Number(i.qty)>0).forEach(i=>{
    const key = comandaItemKey(i), l = m.get(key);
    if(l){ l.qty += Number(i.qty); l.valor += i.price*i.qty; }
    else m.set(key, { key, item:i, nome:i.name+(i.weight?' ('+itemQtyLabel(i)+')':''), qty:i.weight?1:Number(i.qty), valor:i.price*i.qty, peso:!!i.weight });
  });
  return [...m.values()].map(l=>({ ...l, pago:pagos[l.key]||0, resta:Math.max(0, Math.round((l.qty-(pagos[l.key]||0))*1000)/1000) }));
}
// Valor da parte: produtos marcados + serviço, no máximo o que falta. Marcou tudo o que resta = tudo o que falta.
function dcValor(s, qtd){
  const linhas = dcLinhas(s), due = comandaOpenDue(s), marcadas = linhas.filter(l=>qtd[l.key]>0);
  if(!marcadas.length) return 0;
  if(linhas.every(l=>l.resta-(qtd[l.key]||0)<0.001)) return due;
  const base = arredondaCentavos(marcadas.reduce((t,l)=>t+l.valor*qtd[l.key]/l.qty, 0));
  return Math.min(due, arredondaCentavos(base+arredondaCentavos(serviceChargeAmount(base))));
}
function abrirDividirConta(saleId, volta){
  const s = state.sales.find(x=>x.id===saleId); if(!s) return;
  if(!state.cashSession){ toast('Abra o caixa para receber pagamento.'); return; }
  if(caixaTravadoAqui()){ toast(textoCaixaTravado()); return; }
  if(memberIsColaborador(s.memberId ? state.members.find(m=>m.id===s.memberId) : null)){ toast('Comanda de colaborador vai inteira para a conta dele.'); return; }
  if(comandaOpenDue(s)<=TOLERANCIA_CENTAVO){ toast('Não há saldo a receber nesta comanda.'); return; }
  const formas = methodConfig().filter(m=>m.method!=='fiado');
  if(!formas.length){ toast('Ligue uma forma de pagamento em Formas de pagamento para receber.'); return; }
  if(!volta) dcPendente = null;
  dividirConta = { saleId, qtd:{}, perguntou:!!volta };
  const linhas = dcLinhas(s);
  openModal('Dividir por produto', `<p class="sub">Marque o que esta pessoa consumiu. Falta pagar: <b class="mono">${fmt(comandaOpenDue(s))}</b>. Para dividir um item, use fração na quantidade (0,5 = metade).</p>
    <div class="hub-tabela"><table class="cont-tabela"><thead><tr><th></th><th>Produto</th><th>Quantidade</th><th>Valor</th></tr></thead><tbody>${linhas.map((l,n)=>`<tr>
      <td><input type="checkbox" id="dcMarca-${n}" aria-label="${h('Marcar '+l.nome)}" ${l.resta>0?'':'disabled'} onchange="dcMarcar(${n},this.checked)"></td>
      <td><label for="dcMarca-${n}">${h(l.nome)}</label>${l.pago>0?` <span class="tag ${l.resta>0?'tag-gray':'tag-green'}">${l.resta>0?'Pago '+dcNum(l.pago)+' de '+dcNum(l.qty):'Pago'}</span>`:''}</td>
      <td>${l.resta>0?`<input class="cont-qtd" id="dcQtd-${n}" inputmode="decimal" aria-label="${h('Quantidade de '+l.nome)}" placeholder="0" oninput="dcDigitar(${n},this.value)"> de ${dcNum(l.resta)}`:'—'}</td>
      <td class="mono">${fmt(l.valor*(l.resta>0?l.resta/l.qty:1))}</td></tr>`).join('')}</tbody></table></div>
    <div class="cash-order-total"><span>Esta pessoa paga</span><span class="mono" id="dcTotal">${fmt(0)}</span></div>
    <div class="field"><label for="dcForma">Forma de pagamento</label><select id="dcForma" onchange="dcMaquininhas()">${formas.map(m=>`<option value="${h(m.method)}">${h(m.label)}</option>`).join('')}</select></div>
    <div class="field" id="dcMaqBox" hidden><label for="dcMaq">Maquininha</label><select id="dcMaq"></select></div>
    <div class="field"><label for="dcQuem">Quem pagou (opcional)</label><input id="dcQuem" placeholder="Ex.: João"></div>
    <div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><span style="flex:1"></span><button class="consumer-save" id="dcReceber" onclick="dcReceber()" disabled>Receber esta parte</button></div>`);
  dcMaquininhas();
  if(volta){
    if(volta.forma && formas.some(m=>m.method===volta.forma)){ document.getElementById('dcForma').value = volta.forma; dcMaquininhas(); }
    if(volta.quem) document.getElementById('dcQuem').value = volta.quem;
    linhas.forEach((l,n)=>{ const q = Math.min(Number(volta.qtd[l.key])||0, l.resta); if(q>0) dcDigitar(n, dcNum(q)); });
  }
}
// Chamado no fim do Novo pedido da comanda (comandas.js): volta para a divisão com o pedido novo marcado.
function dcVoltarDoNovoPedido(saleId){
  const p = dcPendente; if(!p || p.saleId!==saleId || Date.now()-p.em>30*60000) return false;
  dcPendente = null;
  const s = state.sales.find(x=>x.id===saleId); if(!s) return false;
  const qtd = { ...p.qtd };
  dcLinhas(s).forEach(l=>{ if(!p.antes.includes(l.key) && l.resta>0) qtd[l.key] = l.resta; });
  abrirDividirConta(saleId, { qtd, forma:p.forma, quem:p.quem });
  return true;
}
function dcNum(n){ return String(Math.round(Number(n)*1000)/1000).replace('.',','); }
function dcVenda(){ return dividirConta && state.sales.find(x=>x.id===dividirConta.saleId); }
function dcMarcar(n, on){
  const l = dcLinhas(dcVenda())[n]; if(!l) return;
  dividirConta.qtd[l.key] = on ? l.resta : 0;
  document.getElementById('dcQtd-'+n).value = on ? dcNum(l.resta) : '';
  dcTotal();
}
function dcDigitar(n, txt){
  const l = dcLinhas(dcVenda())[n], v = Number(String(txt||'').trim().replace(',','.')); if(!l) return;
  const ok = Number.isFinite(v) && v>0 && v<=l.resta+0.0005;
  dividirConta.qtd[l.key] = ok ? v : 0;
  document.getElementById('dcMarca-'+n).checked = ok;
  if(!ok && v>l.resta) toast('Só resta '+dcNum(l.resta)+' de '+l.nome+'.');
  dcTotal();
}
function dcTotal(){
  const s = dcVenda(); if(!s) return;
  const v = dcValor(s, dividirConta.qtd);
  document.getElementById('dcTotal').textContent = fmt(v);
  document.getElementById('dcReceber').disabled = !(v>TOLERANCIA_CENTAVO);
}
// Cartão com maquininha ativa exige a escolha (t-maq), como na janela de pagamento.
function dcMaquininhas(){
  const method = document.getElementById('dcForma').value, lista = maquininhasAqui(method), credito = blocoDoMetodo(method)==='credito', ops = [];
  lista.forEach(m=>(credito ? opcoesDeParcelas(m) : [1]).forEach(n=>ops.push({ v:m.id+'|'+n, t:m.nome+(n>1?' · '+n+'x':credito?' · à vista':'') })));
  document.getElementById('dcMaqBox').hidden = !ops.length;
  document.getElementById('dcMaq').innerHTML = (ops.length>1?'<option value="">— Escolha —</option>':'')+ops.map(o=>`<option value="${h(o.v)}">${h(o.t)}</option>`).join('');
  // 04/12: maquininha ligada ao colaborador ou ao caixa deste aparelho já vem marcada (à vista).
  const pad = typeof maquininhaPadraoAqui==='function' ? maquininhaPadraoAqui(method) : null;
  if(pad && ops.some(o=>o.v===pad.id+'|1')) document.getElementById('dcMaq').value = pad.id+'|1';
}
const dcReceber = singleFlight('dcReceber', async function(){
  const s = dcVenda(); if(!s) return;
  const saleId = s.id, qtd = { ...dividirConta.qtd }, amount = dcValor(s, qtd), method = document.getElementById('dcForma').value;
  if(!(amount>TOLERANCIA_CENTAVO)){ toast('Marque ao menos um produto.'); return; }
  let maq = null;
  { // 04/12: opcional para quem não está ligado
    const [id, n] = String(document.getElementById('dcMaq').value||'').split('|');
    maq = id ? retratoMaquininha(method, id, Number(n)||1) : null; // 04/12: opcional (sem escolher, taxa geral da forma)
  }
  if(!dividirConta.perguntou && typeof perguntarLevarMais==='function'){
    dividirConta.perguntou = true;
    const r = await perguntarLevarMais(null, amount, { titulo:'Vai pedir mais alguma coisa?', linha:'Esta parte: '+fmt(amount), dica:'Lance o pedido novo e ele entra junto nesta parte.', nao:'Não, só esta parte' });
    if(r==='voltar'){ dividirConta.perguntou = false; return; }
    if(r==='sim'){
      dcPendente = { saleId, qtd, forma:method, quem:document.getElementById('dcQuem').value.trim(), antes:dcLinhas(s).map(l=>l.key), em:Date.now() };
      dividirConta = null; closeModal(); openNovoPedidoModal(saleId);
      return;
    }
  }
  const itens = dcLinhas(s).filter(l=>qtd[l.key]>0).map(l=>({ key:l.key, qty:qtd[l.key], name:l.nome }));
  const conferirParte = c=>{
      const linhas = dcLinhas(c);
      if(itens.some(i=>{ const l = linhas.find(x=>x.key===i.key); return !l || i.qty>l.resta+0.0005; })) return 'Um dos produtos já foi pago ou saiu da comanda em outro aparelho. Abra a divisão de novo.';
      return Math.abs(dcValor(c, qtd)-amount)>TOLERANCIA_CENTAVO ? 'A comanda mudou em outro aparelho. Abra a divisão de novo.' : '';
    };
  /* 04/12 (pedido do dono: "com a TEF não deixa dividir a conta, a pessoa pagar só o que consumiu"): com a maquininha
     escolhida e integrada, a parte vai para ela e só é lançada aprovada. Antes de cobrar, confere a comanda no servidor
     (produto pago em outro aparelho não chega a ser cobrado). */
  let tef = null;
  if(maq && maquininhaNoCaixa() && typeof cobrarValorNaMaquininha==='function'){
    cobMaqLimparCache();
    const term = await terminalDaMaquininha(maq.maquininhaId);
    if(term){
      if(!state.cashSession){ toast('Abra o caixa para receber pagamento.'); return; }
      if(caixaTravadoAqui()){ toast(textoCaixaTravado()); return; }
      const fresh = await fetchFreshSales(); if(fresh) state.sales = fresh;
      const c0 = state.sales.find(x=>x.id===saleId);
      if(!c0 || c0.status!=='open' || c0.canceled){ toast('Esta comanda já foi fechada ou cancelada em outro aparelho.'); return; }
      const rec0 = conferirParte(c0); if(rec0){ toast(rec0); return; }
      const m = (state.maquininhas||[]).find(x=>x.id===maq.maquininhaId);
      tef = await cobrarValorNaMaquininha({ method, valor:amount, maq:m, term, parcelas:maq.parcelas||1, origemId:saleId, chave:'venda:'+saleId+':parte', sub:'Parte da comanda #'+(s.orderNumber||'') });
      if(tef===null) return;
      if(tef){ maq = { ...maq, maquininhaNome:tef.maquininhaNome, parcelas:tef.parcelas, ...(tef.taxaPct!=null?{ taxaPct:tef.taxaPct, prazoDias:tef.prazoDias }:{}) }; }
    }
  }
  const extraTef = tef ? { cobrancaId:tef.cobrancaId, bandeira:tef.bandeira, nsu:tef.nsu, autorizacao:tef.autorizacao } : {};
  const cur = await registrarParcial(saleId, { amount, method, who:document.getElementById('dcQuem').value.trim(), extra:{ ...(maq||{}), ...extraTef, itens },
    conferir: c=>{
      const linhas = dcLinhas(c);
      if(itens.some(i=>{ const l = linhas.find(x=>x.key===i.key); return !l || i.qty>l.resta+0.0005; })) return 'Um dos produtos já foi pago ou saiu da comanda em outro aparelho. Abra a divisão de novo.';
      return Math.abs(dcValor(c, qtd)-amount)>TOLERANCIA_CENTAVO ? 'A comanda mudou em outro aparelho. Abra a divisão de novo.' : '';
    } });
  if(tef && tef.cobrancaId){
    if(!cur){ toast('Pago na maquininha, mas a parte não foi lançada na comanda. O administrador confere em Financeiro › Cobranças.', 'erro'); return; }
    recebimentosChamar({ acao:'vincular', ids:[tef.cobrancaId], vinculo:saleId }).then(r=>{ if(r && r.falha) console.warn('[dividir TEF] vincular:', r.falha); });
  }
  if(!cur) return;
  dividirConta = null; closeModal();
  openComanda(saleId, true);
  if(comandaOpenDue(cur)>TOLERANCIA_CENTAVO) abrirDividirConta(saleId);
  else { toast('Tudo pago. Confirme para fechar a comanda.'); const b = document.getElementById('btnCloseComanda'); if(b) b.click(); }
});
