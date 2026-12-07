/* ============ RELATÓRIOS DETALHADOS: PEÇAS COMUNS ============ */
// 10/11 (pedido da Vanessa): cartão de venda com itens, moldura da tela e exportação em .xlsx, usados
// por Conta do Cliente, Relatório de Vendas, Vendas dos Garçons e Cupons Fiscais. Dado antigo ou
// incompleto aparece como "—": nunca "undefined" nem "Invalid Date".
function reportValidDate(v){ return !!v && !isNaN(new Date(v).getTime()); }
function reportWhen(v){ return reportValidDate(v)?dataHoraBR(v):'—'; }
function reportDateOnly(v){ return reportValidDate(v)?new Date(v).toLocaleDateString('pt-BR'):'—'; }
function reportItemValue(i){ return (Number(i.qty)||0)*(Number(i.price)||0); }
function reportItemQty(i){ return i.weight?fmtKg(i.weight.kg):String(Number(i.qty)||0); }
function reportSaleWho(s){ const m=s.memberId?state.members.find(x=>x.id===s.memberId):null; return m?m.name:(s.customerName||'Avulso'); }
function reportSalePayments(s){ return (s.payments||[]).map(p=>paymentMethodLabel(p.method)+' '+fmt(p.amount)).join(' + ')||'—'; }
function salePayIsFiado(p){ return methodBucket(normalizarMetodo(p.method))==='fiado'; }
// 20/11: o que entrou no período, usado pelo Resumo Financeiro e por Recebimentos. Vendas fechadas contam
// pela data do pagamento, sem a parte deixada no fiado; o fiado pago entra pela data em que foi pago,
// inclusive conta antiga. Estorno e "crédito de troco" (troco que virou saldo) ficam de fora. O fiado
// descontado do salário vem marcado com salario:true, porque não entra dinheiro.
function receiptEntries(from, to){
  const dentro=d=>(!from||d>=from)&&(!to||d<=to), out=[];
  state.sales.filter(s=>saleCountsAsRevenue(s)&&dentro(saleRevenueDay(s))).forEach(s=>(s.payments||[]).forEach((p,payIdx)=>{
    const valor=Number(p.amount)||0; if(valor<=0||salePayIsFiado(p)) return;
    const avulso=!['comanda','delivery','totem'].includes(s.type);
    out.push({ kind:avulso?'avulso':'pedido', origem:typeLabel(s.type)||'Pedido', cliente:reportSaleWho(s), colaborador:s.operatorName||'—', codigo:String(s.orderNumber||s.id||'—'), forma:paymentMethodLabel(p.method), at:s.closedAt||s.openedAt, valor, saleId:s.id, payIdx, /* 04/12: Trocar forma */ caixa:s.cashSessionId||'—', salario:false });
  }));
  (state.members||[]).forEach(m=>(m.debtHistory||[]).forEach(e=>{
    if(e.type!=='payment'||e.reversed||!reportValidDate(e.at)||/crédito de troco/i.test(e.reason||'')||!dentro(localDay(e.at))) return;
    const valor=Number(e.value)||0; if(valor<=0) return;
    const salario=e.method==='salario';
    out.push({ kind:'fiado', origem:'Fiado', cliente:m.name||'—', colaborador:e.user||'—', codigo:'—', forma:salario?'Descontado do salário':paymentMethodLabel(e.method), at:e.at, valor, caixa:'—', salario, memberId:m.id, entryId:e.id });
  }));
  return out.sort((a,b)=>new Date(b.at)-new Date(a.at));
}
function reportItemDetails(i, sale){
  const c=i.customization||{}, linhas=customizationLines(i).slice(), obs=c.v===2?c.notes:(i.notes||c.notes);
  if(obs) linhas.push('Obs.: '+obs);
  const quem=i.addedBy||sale.operatorName;
  if(quem) linhas.push('Lançado por '+quem+(reportValidDate(i.addedAt)?' às '+timeFmt(i.addedAt):''));
  if(i.canceled) linhas.push('Cancelado'+(i.canceledBy?' por '+i.canceledBy:'')+(reportValidDate(i.canceledAt)?' às '+timeFmt(i.canceledAt):'')+(i.canceledReason?' · '+i.canceledReason:''));
  return linhas;
}
function saleCardHtml(sale, opts){
  const o=opts||{}, items=sale.items||[], when=sale.closedAt||sale.openedAt;
  const extras=[['Desconto',-(Number(sale.discount)||0)],['Desconto colaborador',-(Number(sale.staffDiscount)||0)],['Crédito usado',-(Number(sale.creditApplied)||0)],['Serviço',Number(sale.serviceCharge)||0]].filter(x=>Math.abs(x[1])>=0.005);
  const titulo=[reportWhen(when), (typeLabel(sale.type)||'Pedido')+' #'+(sale.orderNumber||sale.id||'—')].concat(o.showCustomer?[reportSaleWho(sale)]:[]).join(' · ');
  const linhas=items.map(i=>`<li class="${i.canceled?'canceled':''}"><span>${h(reportItemQty(i))} × ${h(i.name||'—')}${reportItemDetails(i,sale).map(l=>`<small>${h(l)}</small>`).join('')}</span><span class="mono">${fmt(reportItemValue(i))}</span></li>`).join('')||'<li class="sub">Sem itens registrados.</li>';
  return `<article class="det-sale"><header><b>${h(titulo)}${sale.canceled?' <span class="tag tag-red">Cancelada</span>':''}<span class="det-tag">${h(reportSalePayments(sale))}</span></b><b class="mono">${fmt(Number(sale.total)||0)}</b></header><ul>${linhas}${extras.map(x=>`<li class="det-sale-extra"><span>${h(x[0])}</span><span class="mono">${fmt(x[1])}</span></li>`).join('')}</ul></article>`;
}
function detStatsHtml(lista){ return `<div class="det-stats">${lista.map(([l,v])=>`<div class="stat"><div class="lbl">${h(l)}</div><div class="val">${h(String(v))}</div></div>`).join('')}</div>`; }
// exportCall é código fixo escrito aqui nos relatórios, nunca dado do usuário.
function detReportHtml(title, exportCall, filtros, corpo){
  // 06/12 (lote 1): vira o molde único. Filtros saem da linha do alto para a coluna; com De/Até ganham os atalhos.
  const comData=/type="date"/.test(filtros||'');
  return relMolde({ id:exportCall||title, acoes:rmImprimir()+(exportCall?rmExcel(exportCall):''), coluna:filtros?`${comData?`<div class="rm-bloco"><b>Período</b>${rmAtalhosHtml()}</div>`:''}<div class="det-filtros rm-det">${filtros}</div>`:'', resultado:`<div class="det-report">${corpo}</div>` });
}
// sheets: [[nome, linhas, larguras], ...]. Traz sempre todas as linhas filtradas.
async function exportAoaXlsx(fileName, sheets){
  try{
    const XLSX=await loadXlsx(), wb=XLSX.utils.book_new();
    sheets.forEach(([nome,linhas,larguras])=>{ const ws=XLSX.utils.aoa_to_sheet(linhas); ws['!cols']=(larguras||[]).map(w=>({wch:w})); XLSX.utils.book_append_sheet(wb,ws,nome); });
    XLSX.writeFile(wb,fileName); toast('Planilha gerada.');
  }catch(e){ console.error(e); toast('Não foi possível gerar: '+(e.message||e),'error'); }
}

/* ============ MOLDE ÚNICO DOS RELATÓRIOS ============ */
// 06/12/2026 (dono escolheu o visual 4 entre 4 maquetes, lote 1 da padronização "A agora, C aos poucos"):
// todo relatório usa a mesma casca. Coluna de filtros à esquerda (recolhe pelo botão "Filtros" e fica
// lembrada por relatório), números do período no topo do resultado, Imprimir/Excel à direita. Os atalhos
// de período são os mesmos em todos e já pesquisam: preenchem o primeiro par De/Até da coluna e clicam no
// botão de pesquisar (.rm-aplicar). No celular a coluna começa fechada e a tabela vira lista (rmRotular).
// o = { id, acoes, coluna, resultado }. acoes/coluna/resultado são HTML montado pelos relatórios (já escapado).
const RM_ATALHOS=[['hoje','Hoje'],['ontem','Ontem'],['7','7 dias'],['30','30 dias'],['mes','Mês'],['mesant','Mês ant.']];
function rmPeriodoDe(k){
  const d=new Date(), dia=x=>localDay(x);
  if(k==='hoje') return [dia(d),dia(d)];
  if(k==='ontem'){ d.setDate(d.getDate()-1); return [dia(d),dia(d)]; }
  if(k==='7'||k==='30'){ const a=new Date(); a.setDate(a.getDate()-(Number(k)-1)); return [dia(a),dia(d)]; }
  if(k==='mes'){ const a=new Date(d.getFullYear(),d.getMonth(),1); return [dia(a),dia(d)]; }
  const a=new Date(d.getFullYear(),d.getMonth()-1,1), b=new Date(d.getFullYear(),d.getMonth(),0); return [dia(a),dia(b)];
}
function rmAtalhosHtml(){ return `<div class="rm-atalhos" role="group" aria-label="Atalhos de período">${RM_ATALHOS.map(([k,l])=>`<button type="button" class="rm-atalho" data-k="${k}" onclick="rmAtalho(this)">${l}</button>`).join('')}</div>`; }
function rmAtalho(btn){
  const col=btn.closest('.rm-col'); if(!col) return;
  const datas=[...col.querySelectorAll('input[type="date"]')], [de,ate]=rmPeriodoDe(btn.dataset.k);
  if(datas[0]) datas[0].value=de; if(datas[1]) datas[1].value=ate;
  [de,ate].forEach((v,i)=>{ if(datas[i]) datas[i].dispatchEvent(new Event('change',{bubbles:true})); });
  const ir=col.querySelector('.rm-aplicar')||col.querySelector('.op-btn.primary'); if(ir) ir.click();
}
// Marca o atalho que corresponde ao De/Até atual (depois de cada desenho).
function rmMarcarAtalho(root){
  (root||document).querySelectorAll('.rm-col').forEach(col=>{
    const datas=[...col.querySelectorAll('input[type="date"]')], de=datas[0]&&datas[0].value, ate=datas[1]&&datas[1].value;
    col.querySelectorAll('.rm-atalho').forEach(b=>{ const [a,z]=rmPeriodoDe(b.dataset.k); b.classList.toggle('on',!!de&&a===de&&z===(ate||de)); });
  });
}
// padrao: relatório de tabela muito larga começa recolhido (o dono pediu que a coluna recolha nesses).
function rmFechada(id, padrao){ try{ const v=localStorage.getItem('rm-col:'+id); if(v!=null) return v==='1'; }catch(e){} return !!padrao||!!(window.matchMedia&&window.matchMedia('(max-width: 760px)').matches); }
function rmAlternar(id){
  const el=document.querySelector(`.rm[data-rm="${CSS.escape(id)}"]`); if(!el) return;
  const fechada=!el.classList.contains('rm-fechada'); el.classList.toggle('rm-fechada',fechada);
  const b=el.querySelector('.rm-filtros-btn'); if(b) b.setAttribute('aria-expanded',String(!fechada));
  try{ localStorage.setItem('rm-col:'+id,fechada?'1':'0'); }catch(e){}
}
function rmBotao(rot, call, icone){ return `<button type="button" class="op-btn" onclick="${call}"><span class="b-ic" aria-hidden="true">${ICN[icone]}</span> ${rot}</button>`; }
function rmImprimir(){ return rmBotao('Imprimir','window.print()','printer'); }
function rmExcel(call){ return rmBotao('Exportar Excel',call||'exportCurrentReport()','download'); }
function relMolde(o){
  const id=o.id||'rel', fechada=o.coluna?rmFechada(id,o.recolhida):false;
  return `<section class="rm${fechada?' rm-fechada':''}${o.coluna?'':' rm-sem-coluna'}" data-rm="${h(id)}"><div class="rm-head">${o.coluna?`<button type="button" class="op-btn rm-filtros-btn" aria-expanded="${!fechada}" onclick="rmAlternar(${jsArg(id)})"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Filtros</button>`:''}<span class="rm-resumo">${o.resumo||''}</span><div class="rm-acoes">${o.acoes||''}</div></div><div class="rm-corpo">${o.coluna?`<aside class="rm-col">${o.coluna}</aside>`:''}<div class="rm-res">${o.resultado||''}</div></div></section>`;
}
// Bloco de período padrão: atalhos + De/Até (ids opcionais para o relatório ler na pesquisa).
function rmPeriodoHtml(titulo, deId, ateId, de, ate){
  return `<div class="rm-bloco"><b>${h(titulo||'Período')}</b>${rmAtalhosHtml()}<div class="rm-datas"><label class="field"><span>De</span><input type="date" ${deId?`id="${deId}"`:''} value="${h(de||'')}"></label><label class="field"><span>Até</span><input type="date" ${ateId?`id="${ateId}"`:''} value="${h(ate||'')}"></label></div></div>`;
}
function rmPesquisar(call){ return `<button type="button" class="op-btn primary rm-aplicar" onclick="${call}"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button>`; }
// Celular: cada célula leva o nome da coluna, para a tabela virar lista (CSS em ajustes.css, .rm).
function rmRotular(root){
  (root||document).querySelectorAll('.rm-res table').forEach(t=>{
    const nomes=[...t.querySelectorAll('thead th')].map(th=>th.textContent.trim());
    t.querySelectorAll('tbody tr').forEach(tr=>[...tr.children].forEach((td,i)=>{ if(nomes[i]&&!td.hasAttribute('data-rot')) td.setAttribute('data-rot',nomes[i]); }));
  });
}
// Depois de cada desenho de uma tela no molde (relatórios e Logs): marca o atalho certo e rotula as tabelas.
(function(){
  if(typeof MutationObserver==='undefined'||typeof document==='undefined') return;
  let fila=false;
  const ligar=()=>{ if(!document.body) return false;
    new MutationObserver(()=>{ if(fila) return; fila=true; requestAnimationFrame(()=>{ fila=false; if(document.querySelector('.rm')){ rmMarcarAtalho(document); rmRotular(document); } }); }).observe(document.body,{childList:true,subtree:true}); return true; };
  if(!ligar()) document.addEventListener('DOMContentLoaded',ligar,{once:true});
})();
