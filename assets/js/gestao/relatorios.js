/* ============ RELATÓRIOS ============ */
// PROD-06 (decisão do dono, 10/10: "eu escolho quando"): planilha para o contador do período
// escolhido. Vendas e faturamento pelo dia do pagamento (saleRevenueDay, pedido do dono em 10/11); fiado e caixa
// pela data do lançamento. Gera .xlsx com a SheetJS (a mesma do index.html; carregada aqui só se faltar).
// Item 7 (16/11): cópia do próprio site, 0.20.3 (a 0.18.5 do CDN tinha CVEs). Mesmo arquivo da tag do index.html.
const XLSX_SRC='assets/vendor/xlsx-0.20.3.full.min.js';
function loadXlsx(){
  if(window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((resolve,reject)=>{ const sc=document.createElement('script'); sc.src=XLSX_SRC; sc.onload=()=>resolve(window.XLSX); sc.onerror=()=>reject(new Error('não foi possível carregar o gerador de planilhas (sem internet?)')); document.head.appendChild(sc); });
}
function monthRange(offset){ const d=new Date(); d.setDate(1); d.setMonth(d.getMonth()+offset); const from=localDay(d.toISOString()); const e=new Date(d.getFullYear(), d.getMonth()+1, 0, 12); return { from, to: localDay(e.toISOString()) }; }
function openAccountantExport(){if(!requirePerm('relatorios-gerencia'))return; // 06/11: a exportação traz os valores de venda e de caixa

  const r=monthRange(-1);
  openModal('Exportar para o contador', `
    <p class="sub">Escolha o período e gere a planilha (Excel). Abas: Resumo, Vendas por dia, Vendas, Produtos, Fiado, Fechamentos de caixa e Entradas e saídas.</p>
    <div class="report-period-links"><button onclick="setAccountantRange(-1)">Mês anterior</button><button onclick="setAccountantRange(0)">Mês atual</button></div>
    <div class="row"><div class="field"><label>De</label><input id="accFrom" type="date" value="${r.from}"></div><div class="field"><label>Até</label><input id="accTo" type="date" value="${r.to}"></div></div>
    <p class="sub">Vendas e faturamento contam pelo dia do pagamento (comanda aberta à noite e paga no dia seguinte conta no dia seguinte). Fiado, sangrias e suprimentos contam pela data do lançamento.</p>
    <div class="row"><button class="btn" onclick="closeModal()">Voltar</button><button class="btn btn-primary" id="accGo" onclick="generateAccountantExport()">Gerar planilha</button></div>`);
}
function setAccountantRange(offset){ const r=monthRange(offset); document.getElementById('accFrom').value=r.from; document.getElementById('accTo').value=r.to; }
/* 09/11 (pedido do dono): relatórios com uma coluna/linha por forma de pagamento. Devolve só as formas
   que têm valor em alguma das listas ({method:valor}), na ordem da lista de formas e com as formas
   legadas (cartao, outro:Nome, formas apagadas) no fim. Só muda a apresentação: nenhum total muda. */
function colunasDeFormas(listas){
  const ls=(listas||[]).filter(Boolean), chaves=listaDeFormas().map(f=>f.method);
  ls.forEach(l=>Object.keys(l).forEach(k=>{ if(!chaves.includes(k)) chaves.push(k); }));
  return chaves.filter(k=>ls.some(l=>Math.abs(Number(l[k])||0)>=0.005)).map(k=>({ method:k, label:k==='outros'?'Outros':methodLabel(k) }));
}
// Totais por forma de um fechamento; sessão antiga (sem porForma) vem de totals.
function porMetodoDoFechamento(c){
  if(c.porForma) return c.porForma;
  const t=c.totals||{};
  return { dinheiro:t.dinheiro, cartao:t.cartao, pix:t.pix, fiado:t.fiado, outro:t.outro!=null?t.outro:t.outros };
}
function accountantSheets(from, to){
  const inP=d=>d>=from&&d<=to, round=v=>arredondaCentavos(Number(v)||0), fmtD=v=>v?dataHoraBR(v):'';
  const memberOf=id=>state.members.find(m=>m.id===id);
  const sales=state.sales.filter(sl=>saleCountsAsRevenue(sl) && inP(saleRevenueDay(sl)));
  const canceled=state.sales.filter(sl=>sl && sl.canceled && inP(localDay(sl.canceledAt||sl.closedAt||sl.openedAt)));
  const somaMapa=(alvo,o)=>Object.keys(o).forEach(k=>{ alvo[k]=(alvo[k]||0)+o[k]; });
  // Revisão final, item 5: o desconto do colaborador (sl.staffDiscount) tem linha/coluna própria,
  // separado de "Descontos" (cupom, sl.discount).
  const tot={ fat:0, n:sales.length, desc:0, colab:0, serv:0, m:{} };
  const days={};
  sales.forEach(sl=>{ const d=saleRevenueDay(sl), b=somaPorMetodo([sl]); tot.fat+=Number(sl.total)||0; tot.desc+=Number(sl.discount)||0; tot.colab+=Number(sl.staffDiscount)||0; tot.serv+=Number(sl.serviceCharge)||0;
    somaMapa(tot.m,b);
    const x=days[d]=days[d]||{n:0,fat:0,desc:0,colab:0,serv:0,m:{}}; x.n++; x.fat+=Number(sl.total)||0; x.desc+=Number(sl.discount)||0; x.colab+=Number(sl.staffDiscount)||0; x.serv+=Number(sl.serviceCharge)||0; somaMapa(x.m,b); });
  // D4, 08/11 (pedido do dono): baixa "Descontado do salário" (method 'salario') não é dinheiro recebido;
  // fica fora do "Fiado recebido" e aparece numa linha própria.
  const debtRows=[]; let fiadoLanc=0, fiadoRec=0, fiadoSalario=0, taxasFiado=0;
  state.members.forEach(m=>(m.debtHistory||[]).forEach(e=>{ if(!inP(localDay(e.at))) return; const v=Number(e.value)||0;
    if(!e.reversed){ if(e.type==='debt') fiadoLanc+=v; else if(e.type==='payment' && e.method==='salario') fiadoSalario+=v; else if(e.type==='payment' && !/crédito de troco/i.test(e.reason||'')) fiadoRec+=v; }
    // t-taxa: taxa/líquido do recebimento pelo taxaPct gravado na hora; outro tipo ou sem snapshot = 0 e líquido = valor.
    const lq=e.type==='payment'?liquidoDoPagamento({amount:v,taxaPct:e.taxaPct}):{taxa:0,liquido:round(v)}; if(e.type==='payment' && !e.reversed) taxasFiado+=lq.taxa;
    debtRows.push([fmtD(e.at), m.name, m.code||'', e.type==='debt'?'Débito':e.type==='payment'?'Pagamento':'Crédito', round(v), lq.taxa, lq.liquido, fiadoMethodLabel(e.method), e.reason||'', e.reversed?'Sim':'Não']); }));
  const closings=(state.cashHistory||[]).filter(c=>c.closedAt && inP(localDay(c.closedAt)));
  const moves=(state.cashMovements||[]).filter(mv=>mv.at && inP(localDay(mv.at)));
  const supr=moves.filter(mv=>mv.type==='suprimento').reduce((a,mv)=>a+(Number(mv.amount)||0),0), sang=moves.filter(mv=>mv.type==='sangria').reduce((a,mv)=>a+(Number(mv.amount)||0),0), diaria=moves.filter(ehPagamentoDeFuncionario).reduce((a,mv)=>a+(Number(mv.amount)||0),0); // 08/11: diária de freelancer separada das retiradas
  const diffs=closings.reduce((a,c)=>a+(Number(c.diff)||0),0), dateBR=d=>new Date(d+'T12:00:00').toLocaleDateString('pt-BR');
  // t-taxa: taxa de cartão da venda = soma das taxas do snapshot de cada pagamento (venda antiga = 0).
  const taxasDaVenda=sl=>(sl.payments||[]).filter(p=>!p.reversed).reduce((a,p)=>a+liquidoDoPagamento(p).taxa,0);
  const cols=colunasDeFormas([tot.m]), rotulo=c=>c.method==='fiado'?'Fiado (a prazo)':c.label;
  const fCols=colunasDeFormas(closings.map(c=>c.fiadoPorForma)).filter(c=>c.method!=='dinheiro');
  const fechPorForma=closings.map(porMetodoDoFechamento), fCol=colunasDeFormas(fechPorForma);
  const temCartaoAntigo=closings.some(c=>!c.porForma&&(c.expectedCard!=null||c.countedCard!=null));
  const prod={};
  sales.forEach(sl=>(sl.items||[]).filter(i=>!i.canceled).forEach(i=>{ const pr=state.products.find(x=>x.id===i.productId); const k=i.name; prod[k]=prod[k]||{cat:pr&&pr.category||'',q:0,v:0}; prod[k].q=Math.round((prod[k].q+itemStockQty(i))*1000)/1000; /* venda por peso, 05/11: kg das peças */ prod[k].v+=(Number(i.qty)||0)*(Number(i.price)||0); }));
  return [
    ['Resumo', [
      ['Estabelecimento', (state.settings&&state.settings.clubName)||''], ['Período', dateBR(from)+' a '+dateBR(to)], ['Gerado em', new Date().toLocaleString('pt-BR')], [],
      ['Faturamento (vendas fechadas, pelo dia do pagamento)', round(tot.fat)], ['Número de vendas', tot.n], ['Ticket médio', tot.n?round(tot.fat/tot.n):0], ['Descontos concedidos', round(tot.desc)], ['Desconto colaborador', round(tot.colab)], ['Taxa de serviço', round(tot.serv)], [],
      ['Formas de pagamento das vendas do período'], ...cols.map(c=>[rotulo(c), round(tot.m[c.method])]), [],
      ['Fiado lançado no período', round(fiadoLanc)], ['Fiado recebido no período', round(fiadoRec)], ['Descontado do salário', round(fiadoSalario)],
      ['Taxas de cartão', round(sales.reduce((a,sl)=>a+taxasDaVenda(sl),0)+taxasFiado)], [],
      ['Vendas canceladas (quantidade)', canceled.length], ['Vendas canceladas (valor)', round(canceled.reduce((a,sl)=>a+(Number(sl.total)||0),0))], [],
      ['Fechamentos de caixa', closings.length], ['Entradas (suprimentos)', round(supr)], ['Saídas (sangrias, sem diárias)', round(sang-diaria)], [rotuloPagFuncionario(), round(diaria)], ['Soma das diferenças de caixa (contado − esperado)', round(diffs)]
    ], [52,18]],
    ['Vendas por dia', [['Data','Vendas','Faturamento',...cols.map(c=>c.label),'Descontos','Desconto colaborador','Serviço'],
      ...Object.keys(days).sort().map(d=>{ const x=days[d]; return [dateBR(d), x.n, round(x.fat), ...cols.map(c=>round(x.m[c.method])), round(x.desc), round(x.colab), round(x.serv)]; }),
      ['TOTAL', tot.n, round(tot.fat), ...cols.map(c=>round(tot.m[c.method])), round(tot.desc), round(tot.colab), round(tot.serv)]], [12,8,14,...cols.map(()=>12),12,12,12]],
    ['Vendas', [['Pedido','Tipo','Aberta em','Fechada em','Sócio / Cliente','Cota','Subtotal','Desconto','Desconto colaborador','Serviço','Total','Taxas de cartão','Líquido','Pagamento','Operador'],
      ...sales.slice().sort((a,b)=>new Date(a.openedAt||a.closedAt)-new Date(b.openedAt||b.closedAt)).map(sl=>{ const m=sl.memberId?memberOf(sl.memberId):null; return [sl.orderNumber||sl.id, typeLabel(sl.type), fmtD(sl.openedAt), fmtD(sl.closedAt), m?m.name:(sl.customerName||'Avulso'), m&&m.code||'', round(sl.subtotal!=null?sl.subtotal:sl.total), round(sl.discount), round(sl.staffDiscount), round(sl.serviceCharge), round(sl.total), round(taxasDaVenda(sl)), round((Number(sl.total)||0)-taxasDaVenda(sl)), (sl.payments||[]).map(p=>paymentMethodLabel(p.method)+' '+round(p.amount).toFixed(2).replace('.',',')).join(' + '), sl.operatorName||'']; })],
      [9,10,19,19,32,8,11,10,12,10,11,12,12,30,16]],
    ['Produtos', [['Produto','Categoria','Quantidade','Valor total'], ...Object.keys(prod).sort((a,b)=>prod[b].v-prod[a].v).map(k=>[k, prod[k].cat, prod[k].q, round(prod[k].v)])], [36,16,12,14]],
    ['Fiado', [['Data','Sócio','Cota','Tipo','Valor','Taxa','Líquido','Forma','Motivo','Estornado'], ...debtRows.sort((a,b)=>String(a[0]).localeCompare(String(b[0])))], [19,32,8,11,11,10,11,12,34,10]],
    ['Fechamentos de caixa', [['Aberto em','Fechado em','Operador','Troco inicial','Esperado (dinheiro)','Contado (dinheiro)','Diferença',...(temCartaoAntigo?['Cartão esperado','Cartão informado']:[]),'Ficou a receber',...fCol.map(c=>c.label),...fCols.map(c=>c.label+' fiado')],
      ...closings.map((c,i)=>[fmtD(c.openedAt), fmtD(c.closedAt), c.operatorName||c.closedBy||'', round(c.openingAmount), round(c.expectedAmount), c.countedAmount==null?'':round(c.countedAmount), c.diff==null?'':round(c.diff), ...(temCartaoAntigo?[c.porForma?'':round(c.expectedCard), c.countedCard==null?'':round(c.countedCard)]:[]), c.openComandasTotal==null?'':round(c.openComandasTotal), ...fCol.map(x=>round(fechPorForma[i][x.method])), ...fCols.map(x=>round((c.fiadoPorForma||{})[x.method]))])], [19,19,16,12,16,16,11,...(temCartaoAntigo?[14,14]:[]),14,...fCol.map(()=>14),...fCols.map(()=>14)]],
    ['Entradas e saídas', [['Data','Tipo','Valor','Forma','Descrição','Origem','Operador'],
      ...moves.slice().sort((a,b)=>new Date(a.at)-new Date(b.at)).map(mv=>[fmtD(mv.at), mv.type==='suprimento'?'Entrada':'Saída', round(mv.amount), paymentMethodLabel(mv.method||'dinheiro'), mv.description||mv.reason||'', mv.origin||'manual', mv.operatorName||''])], [19,9,11,12,44,14,16]]
  ];
}
async function generateAccountantExport(){
  const from=document.getElementById('accFrom').value, to=document.getElementById('accTo').value;
  if(!from||!to||from>to){ toast('Escolha um período válido.'); return; }
  const btn=document.getElementById('accGo'); btn.disabled=true; btn.textContent='Gerando…';
  try{
    if(typeof fetchFreshSales==='function') await fetchFreshSales();
    const XLSX=await loadXlsx(), wb=XLSX.utils.book_new();
    accountantSheets(from,to).forEach(([name,rows,widths])=>{ const ws=XLSX.utils.aoa_to_sheet(rows); ws['!cols']=(widths||[]).map(w=>({wch:w})); XLSX.utils.book_append_sheet(wb, ws, name); });
    XLSX.writeFile(wb, 'commandah-contador-'+from+'-a-'+to+'.xlsx');
    logAction('Planilha do contador gerada: '+from+' a '+to);
    closeModal(); toast('Planilha gerada.');
  }catch(e){ console.error(e); toast('Não foi possível gerar: '+(e.message||e),'error'); btn.disabled=false; btn.textContent='Gerar planilha'; }
}
// PROD-18 (decisão do dono, 10/10): em vez de e-mail, o resumo diário fica no próprio sistema.
// Faturamento pelo dia do pagamento: vendas fechadas naquele dia + comandas ainda abertas
// que abriram naquele dia (a receber). Fiado e caixa pelo que aconteceu no dia.
// Relatório de movimentações por usuário (pedido do dono, 10/10): tudo o que cada colaborador
// fez no período, direto do audit_log (carimbado pelo servidor; só admin/dono lê).
const userActivity={from:null,to:null,user:'',q:'',rows:null,loading:false,error:''};
const SENSITIVE_ACTION=/reabert|cancel|estorn|liberad|exclu|apag|bloquead|PIN|permiss|diferen|sangria|saída/i;
async function loadUserActivity(){
  const f=userActivity, from=f.from||todayStr(), to=f.to||todayStr();
  f.loading=true; f.error=''; renderUserActivityReport(true);
  try{
    if(isCloudMode()){
      const start=new Date(from+'T00:00:00').toISOString(), end=new Date(new Date(to+'T00:00:00').getTime()+86400000).toISOString();
      const rows=await fetchAllRows(()=>{ let q=supabaseClient.from('audit_log').select('id,at,actor_name,actor_role,action').gte('at',start).lt('at',end).order('at',{ascending:false}); if(f.user) q=q.eq('actor_name',f.user); return q; });
      f.rows=rows.map(r=>({at:r.at,user:r.actor_name||'—',role:r.actor_role||'',text:r.action||''}));
    } else {
      f.rows=(state.logs||[]).filter(l=>{const d=localDay(l.at);return d>=from&&d<=to&&(!f.user||l.user===f.user);}).map(l=>({at:l.at,user:l.user||'—',role:'',text:l.text||l.action||''})).sort((a,b)=>new Date(b.at)-new Date(a.at));
    }
  }catch(e){ f.rows=[]; f.error='Não foi possível carregar: '+(e.message||'erro'); }
  f.loading=false; renderUserActivityReport(true);
}
function renderUserActivityReport(fromLoad){
  const el=document.getElementById('view-relatorios'); if(!el) return;
  if(!hasPerm('logs')){ el.innerHTML='<p class="empty">Só o administrador vê as movimentações dos usuários.</p>'; return; }
  const f=userActivity;
  if(!fromLoad && f.rows===null){ loadUserActivity(); return; }
  const q=f.q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''), rows=(f.rows||[]).filter(r=>!q||(r.text+' '+r.user).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q));
  const byUser={}; rows.forEach(r=>{ const k=r.user; byUser[k]=byUser[k]||{n:0,s:0}; byUser[k].n++; if(SENSITIVE_ACTION.test(r.text)) byUser[k].s++; });
  const names=[...new Set([...(state.users||[]).map(u=>u.name),...(f.rows||[]).map(r=>r.user)])].filter(Boolean).sort();
  const roleLabel=r=>({owner:'Dono',admin:'Administrador',caixa:'Caixa',garcom:'Garçom',cozinha:'Cozinha',sistema:'Sistema'})[r]||r||'';
  el.innerHTML=relMolde({id:'movimentacoes',acoes:rmImprimir()+rmBotao('Exportar','exportUserActivityCsv()','download'),coluna:`<div class="rm-bloco"><b>Período</b>${rmAtalhosHtml()}</div><div class="field"><label>De</label><input type="date" value="${f.from||todayStr()}" max="${todayStr()}" onchange="userActivity.from=this.value;userActivity.rows=null"></div>
    <div class="field"><label>Até</label><input type="date" value="${f.to||todayStr()}" max="${todayStr()}" onchange="userActivity.to=this.value;userActivity.rows=null"></div>
    <div class="field"><label>Usuário</label><select onchange="userActivity.user=this.value;userActivity.rows=null"><option value="">Todos</option>${names.map(n=>`<option ${n===f.user?'selected':''}>${h(n)}</option>`).join('')}</select></div>
    <div class="field"><label>Buscar</label><input value="${h(f.q)}" placeholder="Ex.: cancel, estorno, pedido #12" oninput="userActivity.q=this.value;clearTimeout(window.__uaT);window.__uaT=setTimeout(()=>renderUserActivityReport(true),250)"></div>
    <button class="op-btn primary rm-aplicar" onclick="loadUserActivity()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button>
    <p class="sub">Tudo o que cada colaborador fez no sistema. Em destaque: cancelamentos, estornos, reaberturas, liberações e exclusões.</p>`,resultado:`${detStatsHtml([['Ações',rows.length],['Sensíveis',rows.filter(r=>SENSITIVE_ACTION.test(r.text)).length],['Pessoas',Object.keys(byUser).length]])}
  ${f.loading?'<p class="empty">Carregando…</p>':f.error?`<p class="empty">${h(f.error)}</p>`:`
  <div class="user-activity-chips">${Object.keys(byUser).sort((a,b)=>byUser[b].n-byUser[a].n).map(u=>`<button type="button" class="user-activity-chip" onclick="userActivity.user=${jsArg(u)};loadUserActivity()"><b>${h(u)}</b> ${byUser[u].n} ação${byUser[u].n===1?'':'ões'}${byUser[u].s?` · <span class="ua-sens">${byUser[u].s} sensíve${byUser[u].s===1?'l':'is'}</span>`:''}</button>`).join('')||''}</div>
  <div class="finance-grid"><table><thead><tr><th>Data e hora</th><th>Usuário</th><th>Perfil</th><th>Ação</th></tr></thead><tbody>${rows.length?rows.slice(0,2000).map(r=>`<tr class="${SENSITIVE_ACTION.test(r.text)?'ua-row-sens':''}"><td class="mono">${reportDateTime(r.at)}</td><td>${h(r.user)}</td><td class="sub">${h(roleLabel(r.role))}</td><td>${h(r.text)}</td></tr>`).join(''):'<tr><td colspan="4" class="empty">Nenhuma movimentação no período.</td></tr>'}</tbody></table>${rows.length>2000?`<p class="sub">Mostrando 2000 de ${rows.length}. Exporte para ver tudo.</p>`:''}</div>`}
  `});
}
function exportUserActivityCsv(){ const q=userActivity.q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''); downloadCsv('movimentacoes-usuarios.csv',[['Data e hora','Usuário','Perfil','Ação'],...(userActivity.rows||[]).filter(r=>!q||(r.text+' '+r.user).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q)).map(r=>[reportDateTime(r.at),r.user,r.role,r.text])]); }
let dailySummaryDay=null;
function shiftDailySummary(delta){ const d=new Date((dailySummaryDay||todayStr())+'T12:00:00'); d.setDate(d.getDate()+delta); dailySummaryDay=localDay(d.toISOString()); renderDailySummaryReport(); }
function renderDailySummaryReport(){
  const day=dailySummaryDay||todayStr(), el=document.getElementById('view-relatorios'); if(!el) return;
  const closed=state.sales.filter(sl=>saleCountsAsRevenue(sl)&&saleRevenueDay(sl)===day);
  const open=state.sales.filter(sl=>sl.status==='open'&&!sl.canceled&&sl.type==='comanda'&&saleRevenueDay(sl)===day);
  const closedTotal=closed.reduce((a,sl)=>a+(Number(sl.total)||0),0), openTotal=open.reduce((a,sl)=>a+comandaDue(sl),0);
  const byMethod=somaPorForma(closed), porMetodo=somaPorMetodo(closed); // por grupo (fiado) e por forma (linhas)
  const qty={}, rev={}, kgNome={}; // venda por peso, 05/11: kgNome marca o produto vendido por peso (mostra kg)
  [...closed,...open].forEach(sl=>(sl.items||[]).filter(i=>!i.canceled).forEach(i=>{ qty[i.name]=(qty[i.name]||0)+itemStockQty(i); if(i.weight) kgNome[i.name]=true; rev[i.name]=(rev[i.name]||0)+(Number(i.qty)||0)*(Number(i.price)||0); }));
  const top=Object.keys(qty).sort((a,b)=>rev[b]-rev[a]).slice(0,8);
  const canceled=state.sales.filter(sl=>sl.canceled&&localDay(sl.canceledAt||sl.closedAt)===day);
  // D4, 08/11 (pedido do dono): "Descontado do salário" separado do "Recebido de fiado" (não entra dinheiro).
  const fiadoIn=[], salarioIn=[]; state.members.forEach(m=>(m.debtHistory||[]).forEach(e=>{ if(e.type==='payment'&&!e.reversed&&localDay(e.at)===day) (e.method==='salario'?salarioIn:fiadoIn).push({m,e}); }));
  const fiadoInTotal=fiadoIn.reduce((a,x)=>a+(Number(x.e.value)||0),0), salarioInTotal=salarioIn.reduce((a,x)=>a+(Number(x.e.value)||0),0);
  const debtors=state.members.filter(m=>!m.archived&&(Number(m.debt)||0)>TOLERANCIA_CENTAVO), blocked=debtors.filter(memberBlockedByDebt);
  const closings=(state.cashHistory||[]).filter(c=>localDay(c.closedAt)===day).sort((a,b)=>new Date(a.closedAt)-new Date(b.closedAt));
  const count=closed.length+open.length, ticket=count?(closedTotal+openTotal)/count:0;
  const label=new Date(day+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});
  const methodRows=colunasDeFormas([porMetodo]).map(c=>`<tr><td>${h(c.method==='fiado'?'Fiado (a receber)':c.label)}</td><td class="mono">${fmt(porMetodo[c.method])}</td></tr>`).join('')||'<tr><td colspan="2" class="empty">Nenhuma venda fechada.</td></tr>';
  const verLib=podeVerTotaisDoCaixa(); // caixa por operador (13/11): quem liberou a diferença só para admin/dono
  const cashNone=state.cashSession&&day===todayStr()?'Caixa ainda aberto.':'Nenhum caixa fechado neste dia.';
  el.innerHTML=`<div class="daily-summary">
  <div class="daily-summary-head"><div><h2>Resumo do dia</h2><p class="sub">${h(label)}</p></div><div class="daily-summary-nav"><button class="op-btn" onclick="shiftDailySummary(-1)"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Dia anterior</button><input type="date" aria-label="Dia do resumo" value="${day}" max="${todayStr()}" onchange="dailySummaryDay=this.value||null;renderDailySummaryReport()"><button class="op-btn" onclick="shiftDailySummary(1)" ${day>=todayStr()?'disabled':''}>Próximo dia <span class="b-ic b-ic-fim" aria-hidden="true">${ICN.chevRight}</span></button><button class="op-btn" onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button></div></div>
  <div class="grid4">
    <div class="stat"><div class="lbl">Faturamento do dia</div><div class="val">${fmt(closedTotal+openTotal)}</div></div>
    <div class="stat"><div class="lbl">Comandas em aberto (a receber)</div><div class="val">${fmt(openTotal)}</div><div class="sub">${open.length} comanda${open.length===1?'':'s'}</div></div>
    <div class="stat"><div class="lbl">Atendimentos · ticket médio</div><div class="val">${count} · ${fmt(ticket)}</div></div>
    <div class="stat"><div class="lbl">Fiado em aberto (todos os sócios)</div><div class="val">${fmt(debtors.reduce((a,m)=>a+(Number(m.debt)||0),0))}</div><div class="sub">${blocked.length} sócio${blocked.length===1?'':'s'} bloqueado${blocked.length===1?'':'s'}</div></div>
  </div>
  <div class="grid2 rel-mt16">
    <div class="panel"><h2>Vendas fechadas por forma de pagamento</h2><table><tr><th>Forma</th><th>Total</th></tr>${methodRows}</table></div>
    <div class="panel"><h2>Fiado no dia</h2><table><tr><td>Vendido no fiado</td><td class="mono">${fmt(byMethod.fiado)}</td></tr><tr><td>Recebido de fiado (${fiadoIn.length})</td><td class="mono">${fmt(fiadoInTotal)}</td></tr><tr><td>Descontado do salário (${salarioIn.length})</td><td class="mono">${fmt(salarioInTotal)}</td></tr></table>${fiadoIn.length?`<p class="sub rel-mt8">${fiadoIn.map(x=>h(x.m.name)+' '+fmt(x.e.value)).join(' · ')}</p>`:''}</div>
  </div>
  <div class="panel rel-mt16"><h2>Fechamento do caixa</h2>${closings.length?`<table><tr><th>Caixa</th><th>Esperado (dinheiro)</th><th>Contado</th><th>Diferença</th><th>Ficou a receber</th>${verLib?'<th>Liberação</th>':''}</tr>${closings.map(c=>{const d=Number(c.diff)||0;return `<tr><td>${c.caixaId?h(nomeDoCaixa(c.caixaId))+' · ':''}${h(c.operatorName||c.closedBy||'—')} · ${timeFmt(c.openedAt)}–${timeFmt(c.closedAt)}</td><td class="mono">${fmt(c.expectedAmount)}</td><td class="mono">${c.countedAmount!=null?fmt(c.countedAmount):'—'}</td>${c.diff==null?'<td class="mono">—</td>':`<td class="mono ${Math.abs(d)<0.01?'cash-ok':d<0?'cash-short':'cash-over'}">${Math.abs(d)<0.01?'Confere':(d<0?'Falta ':'Sobra ')+fmt(Math.abs(d))}</td>`}<td class="mono">${c.openComandasTotal!=null?fmt(c.openComandasTotal):'—'}</td>${verLib?`<td>${h(textoLiberacoes(c))}</td>`:''}</tr>`;}).join('')}</table>`:`<p class="empty">${cashNone}</p>`}</div>
  <div class="grid2 rel-mt16">
    <div class="panel"><h2>Comandas em aberto deste dia</h2>${open.length?`<table><tr><th>Comanda</th><th>Valor</th></tr>${open.map(sl=>`<tr><td>#${h(sl.orderNumber||'—')} · ${h(sl.customerName||'—')}</td><td class="mono">${fmt(comandaDue(sl))}</td></tr>`).join('')}</table>`:'<p class="empty">Nenhuma.</p>'}</div>
    <div class="panel"><h2>Mais vendidos do dia</h2>${top.length?`<table><tr><th>Produto</th><th>Qtd</th><th>Total</th></tr>${top.map(n=>`<tr><td>${h(n)}</td><td>${kgNome[n]?fmtKg(qty[n]):qty[n]}</td><td class="mono">${fmt(rev[n])}</td></tr>`).join('')}</table>`:'<p class="empty">Nenhum item.</p>'}</div>
  </div>
  ${canceled.length?`<p class="sub rel-mt12">Cancelamentos no dia: ${canceled.length} (${fmt(canceled.reduce((a,sl)=>a+(Number(sl.total)||0),0))}). Detalhes em Histórico de Pedidos.</p>`:''}
  </div>`;
}
function renderRelatoriosDashboard(){
  const el = document.getElementById('view-relatorios');
  const closedSales = state.sales.filter(saleCountsAsRevenue);
  const totalGeral = closedSales.reduce((a,s)=>a+s.total,0);
  const porMetodo = somaPorMetodo(closedSales);

  const productRevenue = {}, productQty = {}, productKg = {}; // venda por peso, 05/11: productQty em kg para peça
  closedSales.forEach(s=>s.items.forEach(i=>{ productRevenue[i.name]=(productRevenue[i.name]||0)+i.price*i.qty; productQty[i.name]=(productQty[i.name]||0)+itemStockQty(i); if(i.weight) productKg[i.name]=true; }));
  const topByRevenue = Object.entries(productRevenue).sort((a,b)=>b[1]-a[1]).slice(0,5);

  const byOperator = {};
  closedSales.forEach(s=>{ const op = s.operatorName||'—'; byOperator[op]=(byOperator[op]||0)+s.total; });

  let custoTotal = 0;
  closedSales.forEach(s=>s.items.forEach(i=>{ const p = state.products.find(x=>x.id===i.productId); if(p) custoTotal += productCost(p)*itemStockQty(i); }));
  const margemTotal = totalGeral - custoTotal;

  const debtors = state.members.filter(m=>m.debt>0).sort((a,b)=>b.debt-a.debt);
  const recentSales = closedSales.slice().sort((a,b)=>new Date(b.closedAt)-new Date(a.closedAt)).slice(0,15);

  el.innerHTML = `
  <div class="report-dashboard-actions"><button class="op-btn" onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button><button class="op-btn" onclick="exportCurrentReport()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar Excel</button></div>
  <div class="grid4">
    <div class="stat"><div class="lbl">Total vendido</div><div class="val">${fmt(totalGeral)}</div></div>
    <div class="stat"><div class="lbl">Custo estimado (insumos)</div><div class="val">${fmt(custoTotal)}</div></div>
    <div class="stat"><div class="lbl">Margem estimada</div><div class="val">${fmt(margemTotal)}</div></div>
    <div class="stat"><div class="lbl">Pendências de fiado</div><div class="val">${fmt(debtors.reduce((a,m)=>a+m.debt,0))}</div></div>
  </div>
  <div class="grid2 rel-mt18">
    <div class="panel"><h2>Por forma de pagamento</h2>
      <table><tr><th>Forma</th><th>Total</th></tr>
        ${colunasDeFormas([porMetodo]).map(c=>`<tr><td>${h(c.label)}</td><td class="mono">${fmt(porMetodo[c.method])}</td></tr>`).join('')||'<tr><td colspan="2" class="empty">Sem dados ainda.</td></tr>'}</table></div>
    <div class="panel"><h2>Curva ABC — mais vendidos (por faturamento)</h2>
      ${topByRevenue.length ? `<table><tr><th>Produto</th><th>Qtd.</th><th>Faturamento</th></tr>${topByRevenue.map(([n,rev])=>`<tr><td>${h(n)}</td><td class="mono">${productKg[n]?fmtKg(productQty[n]):productQty[n]}</td><td class="mono">${fmt(rev)}</td></tr>`).join('')}</table>` : `<p class="empty">Sem dados ainda.</p>`}</div>
  </div>
  <div class="grid2 rel-mt18">
    <div class="panel"><h2>Vendas por operador</h2>
      ${Object.keys(byOperator).length ? `<table><tr><th>Operador</th><th>Total vendido</th></tr>${Object.entries(byOperator).sort((a,b)=>b[1]-a[1]).map(([n,v])=>`<tr><td>${h(n)}</td><td class="mono">${fmt(v)}</td></tr>`).join('')}</table>` : `<p class="empty">Sem dados ainda.</p>`}</div>
    <div class="panel"><h2>Associados com pendência</h2>
      ${debtors.length ? `<table><tr><th>Nome</th><th>Saldo devedor</th></tr>${debtors.map(m=>`<tr><td>${h(m.name)}</td><td class="mono rel-devedor">${fmt(m.debt)}</td></tr>`).join('')}</table>` : `<p class="empty">Nenhuma pendência no momento.</p>`}</div>
  </div>
  <div class="panel rel-mt18"><h2>Últimas vendas</h2>
    ${recentSales.length ? `<table><tr><th>Data/Hora</th><th>Tipo</th><th>Cliente</th><th>Operador</th><th>Forma</th><th>Total</th></tr>${recentSales.map(s=>{
      const member = s.memberId ? state.members.find(m=>m.id===s.memberId) : null;
      const who = member ? member.name : (s.customerName||'Avulso');
      const method = (s.payments&&s.payments[0])?methodLabel(s.payments[0].method):'—';
      return `<tr ondblclick="openOrderHistoryDetail(${jsArg(s.id)})"><td>${dataHoraBR(s.closedAt)}</td><td>${h(typeLabel(s.type))}</td><td>${h(who)}</td><td>${h(s.operatorName||'—')}</td><td>${h(method)}</td><td class="mono">${fmt(s.total)}</td></tr>`;
    }).join('')}</table>` : `<p class="empty">Nenhuma venda registrada ainda.</p>`}</div>
    <div class="grid4 rel-mt18"><div class="stat"><div class="lbl">Pedidos finalizados</div><div class="val">${closedSales.length}</div></div><div class="stat"><div class="lbl">Ticket médio</div><div class="val">${fmt(closedSales.length?totalGeral/closedSales.length:0)}</div></div><div class="stat"><div class="lbl">Itens vendidos</div><div class="val">${closedSales.reduce((s,v)=>s+(v.items||[]).reduce((q,i)=>q+Number(i.qty||0),0),0)}</div></div><div class="stat"><div class="lbl">Margem sobre venda</div><div class="val">${totalGeral?(margemTotal/totalGeral*100).toFixed(1):'0,0'}%</div></div></div>`;
}

function reportDate(value){return localDay(value);}
function reportDateTime(value){return value?dataHoraBR(value):'—';}
function exportCurrentReport(){const table=document.querySelector('#view-relatorios table');if(!table){toast('Não há grade para exportar.');return;}const rows=[...table.rows].filter(r=>r.style.display!=='none').map(r=>[...r.cells].map(c=>c.innerText.trim()));const csv=rows.map(r=>r.map(v=>'"'+v.replace(/"/g,'""')+'"').join(';')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download='relatorio-'+todayStr()+'.csv';a.click();URL.revokeObjectURL(a.href);}
function filterReportRows(){const from=document.getElementById('repFrom')?.value||'';const to=document.getElementById('repTo')?.value||'';const q=(document.getElementById('repSearch')?.value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');document.querySelectorAll('#reportRows tr').forEach(r=>{const d=r.dataset.date||'';r.style.display=(!from||!d||d>=from)&&(!to||!d||d<=to)&&(!q||r.textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q))?'':'none';});}
function setReportPeriod(kind){const now=new Date(),from=new Date(now);if(kind==='today'){}else if(kind==='yesterday'){from.setDate(now.getDate()-1);now.setDate(now.getDate()-1);}else if(kind==='7'){from.setDate(now.getDate()-6);}else if(kind==='30'){from.setDate(now.getDate()-29);}else if(kind==='month'){from.setDate(1);}document.getElementById('repFrom').value=localDay(from);document.getElementById('repTo').value=localDay(now);filterReportRows();}
function reportShell(title,headers,rows,options={}){/* 06/12 (lote 1): molde único */const el=document.getElementById('view-relatorios');const from=new Date();from.setDate(1);el.innerHTML=relMolde({id:'shell-'+title,recolhida:true,acoes:rmBotao('Atualizar','filterReportRows()','refresh')+rmBotao('Exportar CSV','exportCurrentReport()','download')+rmImprimir(),coluna:`<label class="field"><span>Pesquisar</span><input id="repSearch" placeholder="Pesquisar na grade..."></label>${rmPeriodoHtml(options.periodLabel||'Período','repFrom','repTo',localDay(from),todayStr())}${options.extra||''}${rmPesquisar('filterReportRows()')}`,resultado:`${options.kpis||''}${options.tabs||''}<div class="op-grid"><table style="min-width:${options.minWidth||900}px"><thead><tr>${headers.map(x=>`<th>${h(x)}</th>`).join('')}</tr></thead><tbody id="reportRows">${rows||`<tr><td colspan="${headers.length}" class="empty">Não há registros para mostrar</td></tr>`}</tbody></table></div>`});document.getElementById('repSearch').oninput=filterReportRows;filterReportRows();}
let bestSellerTab='products';
function setBestSellerTab(tab){bestSellerTab=tab;renderRelatorios();}
// 10/11: o filtro só escondia produtos sem venda no período, e quantidades e valores continuavam sendo de todo
// o histórico. Agora recalcula pelo período, pela data de pagamento, sem itens cancelados. A coluna "Quem mais
// compra" mostra o cliente cadastrado com maior quantidade; venda avulsa não entra.
let bestSellerFilter=null;
function bestSellerDefault(){return {from:reportMonthStart(),to:todayStr(),category:''};}
function bestSellerPeriod(kind){const now=new Date(),from=new Date(now),to=new Date(now);if(kind==='yesterday'){from.setDate(from.getDate()-1);to.setDate(to.getDate()-1);}else if(kind==='previous'){from.setMonth(from.getMonth()-1,1);to.setDate(0);}else if(kind==='current'){from.setDate(1);}const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);document.getElementById('bestFrom').value=local(from);document.getElementById('bestTo').value=local(to);applyBestSellerFilter();}
function applyBestSellerFilter(){bestSellerFilter={from:document.getElementById('bestFrom').value||'',to:document.getElementById('bestTo').value||'',category:document.getElementById('bestCategory').value||''};renderRelatorios();}
function bestSellerData(sales,f){const maps={products:{},combos:{},complements:{},inputs:{}};sales.filter(s=>{const d=saleRevenueDay(s);return (!f.from||d>=f.from)&&(!f.to||d<=f.to);}).forEach(s=>(s.items||[]).filter(i=>!i.canceled).forEach(i=>{const p=state.products.find(x=>x.id===i.productId);if(f.category&&!(p&&p.category===f.category))return;const kind=(p&&productKind(p)==='combo')||i.isCombo?'combos':'products',v2=i.customization&&i.customization.v===2,key=(i.productId||i.name)+(v2&&i.customization.sizeId?'|'+i.customization.sizeId:''),unitCost=v2?itemUnitRecipe(p,i).reduce((sum,r)=>{const ins=state.insumos.find(x=>x.id===r.insumoId);return sum+(ins?(Number(ins.costPerUnit)||0)*(Number(r.qty)||0):0);},0):(p?productCost(p):0),target=maps[kind];if(!target[key])target[key]={name:i.name,category:p&&p.category||'',qty:0,cost:0,revenue:0,stock:p?productAvailability(p):0,buyers:{}};target[key].qty+=itemStockQty(i);if(i.weight)target[key].kg=true;target[key].revenue+=(Number(i.qty)||0)*(Number(i.price)||0);target[key].cost+=itemStockQty(i)*unitCost;if(s.memberId)target[key].buyers[s.memberId]=(target[key].buyers[s.memberId]||0)+itemStockQty(i);const itemComplements=v2?[]:(i.complements||(i.customization&&i.customization.complements)||[]);if(v2)(i.customization.groups||[]).forEach(g=>(g.choices||[]).forEach(c=>{const ck=c.optionId||c.name;if(!maps.complements[ck])maps.complements[ck]={name:c.name,category:g.name||'Opção',qty:0,cost:0,revenue:0,stock:0,buyers:{}};maps.complements[ck].qty+=(Number(c.qty)||1)*(Number(i.qty)||1);}));itemComplements.forEach(c=>{const ck=c.id||c.name;if(!maps.complements[ck])maps.complements[ck]={name:c.name,category:'Complemento',qty:0,cost:0,revenue:0,stock:0,buyers:{}};maps.complements[ck].qty+=(Number(c.qty)||1)*(Number(i.qty)||1);maps.complements[ck].revenue+=(Number(c.price)||0)*(Number(c.qty)||1)*(Number(i.qty)||1);});if(p)(v2?itemUnitRecipe(p,i):(p.recipe||[])).forEach(rec=>{const input=state.insumos.find(x=>x.id===rec.insumoId);if(!input)return;const ik=input.id;if(!maps.inputs[ik])maps.inputs[ik]={name:input.name,category:'Insumo',qty:0,cost:0,revenue:0,stock:input.stock,buyers:{}};const used=(Number(rec.qty)||0)*(i.weight?itemStockQty(i):(Number(i.qty)||1));maps.inputs[ik].qty+=used;maps.inputs[ik].cost+=used*(Number(input.costPerUnit)||0);});}));const out={};Object.keys(maps).forEach(k=>{out[k]=Object.values(maps[k]).map(x=>{const top=Object.entries(x.buyers).sort((a,b)=>b[1]-a[1])[0],m=top&&state.members.find(y=>y.id===top[0]);return {...x,topBuyer:m?{name:m.name,qty:top[1]}:null};}).sort((a,b)=>b.qty-a.qty);});return out;}
function bestSellerSheets(sales,f){const d=bestSellerData(sales,f),r=arredondaCentavos,abas=[['products','Produtos'],['combos','Combos'],['complements','Complementos'],['inputs','Insumos']];return abas.map(([k,n])=>[n,[['Ordem','Nome','Categoria','Quantidade','Unidade','Custo','Venda','Lucro','Quem mais compra'],...d[k].map((x,i)=>[i+1,x.name,x.category||'',x.qty,x.kg?'kg':'',r(x.cost),r(x.revenue),r(x.revenue-x.cost),x.topBuyer?x.topBuyer.name:''])],[7,34,18,11,8,11,11,11,28]]);}
async function exportBestSellerReport(){if(typeof fetchFreshSales==='function')await fetchFreshSales();const f=bestSellerFilter||bestSellerDefault();await exportAoaXlsx('commandah-mais-vendidos-'+f.from+'-a-'+f.to+'.xlsx',bestSellerSheets(state.sales.filter(saleCountsAsRevenue),f));}
function renderBestSellersReport(sales){const f=bestSellerFilter||bestSellerDefault(),list=bestSellerData(sales,f)[bestSellerTab],cats=[...new Set(state.products.map(p=>p.category).filter(Boolean))].sort(),showBuyer=bestSellerTab==='products'||bestSellerTab==='combos',cols=showBuyer?12:11,rows=list.map((x,i)=>`<tr><td>${i+1}</td><td>${h(x.name)}</td><td>${h(x.category||'—')}</td><td>${x.qty?fmt(x.cost/x.qty):fmt(0)}</td><td>${x.kg?fmtKg(x.qty):Number(x.qty).toLocaleString('pt-BR')}</td><td>${fmt(x.cost)}</td><td>${fmt(x.revenue)}</td><td>${fmt(x.revenue-x.cost)}</td><td>${Number(x.stock)||0}</td><td>${fmt(x.cost)}</td><td>${x.revenue?((x.revenue-x.cost)/x.revenue*100).toFixed(2):'0,00'}%</td>${showBuyer?`<td>${x.topBuyer?h(x.topBuyer.name)+' ('+(x.kg?fmtKg(x.topBuyer.qty):Number(x.topBuyer.qty).toLocaleString('pt-BR'))+')':'—'}</td>`:''}</tr>`).join('')||`<tr><td colspan="${cols}" class="empty rel-alt-360">Não há registros para mostrar</td></tr>`;document.getElementById('view-relatorios').innerHTML=relMolde({id:'mais-vendidos',recolhida:true,acoes:rmImprimir()+rmExcel('exportBestSellerReport()'),coluna:`${rmPeriodoHtml('Período de pagamento','bestFrom','bestTo',f.from,f.to)}<div class="field"><label for="bestCategory">Categoria</label><select id="bestCategory"><option value="">Todas</option>${cats.map(c=>`<option value="${h(c)}" ${c===f.category?'selected':''}>${h(c)}</option>`).join('')}</select></div><button class="op-btn primary rm-aplicar" onclick="applyBestSellerFilter()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button>`,resultado:`${(()=>{const q=list.reduce((a,x)=>a+(x.kg?0:Number(x.qty)||0),0),fat=list.reduce((a,x)=>a+(Number(x.revenue)||0),0);return detStatsHtml([['Itens vendidos',q.toLocaleString('pt-BR')],['Faturamento',fmt(fat)],['Produtos diferentes',list.length],['Campeão',list.length?list[0].name:'—']]);})()}<div class="finance-tabs best-tabs"><button class="${bestSellerTab==='products'?'active':''}" onclick="setBestSellerTab('products')">Produtos mais vendidos</button><button class="${bestSellerTab==='combos'?'active':''}" onclick="setBestSellerTab('combos')">Combos mais vendidos</button><button class="${bestSellerTab==='complements'?'active':''}" onclick="setBestSellerTab('complements')">Complementos mais vendidos</button><button class="${bestSellerTab==='inputs'?'active':''}" onclick="setBestSellerTab('inputs')">Insumos mais utilizados</button></div><div class="finance-grid"><table class="rel-tabela-larga"><thead><tr><th>Ordem</th><th>Produto</th><th>Categoria</th><th>Custo Médio</th><th>Quantidade</th><th>Custo</th><th>Venda</th><th>Lucro</th><th>Estoque</th><th>Custo do Estoque</th><th>Margem</th>${showBuyer?'<th>Quem mais compra</th>':''}</tr></thead><tbody id="bestSellerRows">${rows}</tbody></table></div>`});}
// 20/11: o padrão passou a ser a data de fechamento, como os outros relatórios (decisão do dono em 10/11):
// pedido aberto ontem e fechado hoje aparece em hoje. Pedido ainda aberto usa a data de abertura.
let orderHistoryFilters={status:'all',dateType:'closed',from:'',to:'',client:'',operator:'',code:'',showDeleted:false};
function orderHistoryQuickPeriod(kind){const now=new Date(),from=new Date(now),to=new Date(now);if(kind==='yesterday'){from.setDate(from.getDate()-1);to.setDate(to.getDate()-1);}else if(kind==='month')from.setDate(1);else if(kind==='previous'){from.setMonth(from.getMonth()-1,1);to.setDate(0);}else if(kind==='7')from.setDate(from.getDate()-6);else if(kind==='30')from.setDate(from.getDate()-29);const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);document.getElementById('ohFrom').value=local(from);document.getElementById('ohTo').value=local(to);}
function openOrderHistoryFilters(){const f=orderHistoryFilters;openModal('Histórico de Pedidos - Pesquisar',`<div class="history-filter-modal"><h4>Status do Pedido</h4><div class="history-status-grid">${[['all','Todos os pedidos'],['paid','Finalizados e pagos'],['open','Abertos'],['credit','Finalizados como fiado'],['closed','Finalizados']].map(([v,n])=>`<label><input type="radio" name="ohStatus" value="${v}" ${f.status===v?'checked':''}> ${n}</label>`).join('')}</div><h4>Outros Filtros</h4><div class="field"><label>Data para o filtro</label><select id="ohDateType"><option value="opened" ${f.dateType==='opened'?'selected':''}>Data de Abertura</option><option value="closed" ${f.dateType==='closed'?'selected':''}>Data de Fechamento</option></select></div><div class="history-quick-links">${[['today','Hoje'],['month','Mês atual'],['7','Últimos 7 dias'],['yesterday','Ontem'],['previous','Mês anterior'],['30','Últimos 30 dias']].map(([v,n])=>`<button onclick="orderHistoryQuickPeriod(${jsArg(v)})">${n}</button>`).join('')}</div><div class="row"><div class="field"><label>De</label><input id="ohFrom" type="date" value="${f.from||todayStr()}"></div><div class="field"><label>Até</label><input id="ohTo" type="date" value="${f.to||todayStr()}"></div></div><h4>Outros Filtros</h4><div class="row"><div class="field"><label>Nome do cliente ou cota</label><input id="ohClient" value="${h(f.client)}"></div><div class="field"><label>Nome do colaborador</label><input id="ohOperator" value="${h(f.operator)}"></div></div><div class="row"><div class="field"><label>Código do Pedido (Ex.: 111, 222)</label><input id="ohCode" value="${h(f.code)}"></div><label class="history-deleted"><input id="ohDeleted" type="checkbox" ${f.showDeleted?'checked':''}> Exibir pedidos excluídos</label></div></div><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button><button class="consumer-save" id="ohSearch"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button></div>`);document.querySelector('#modalRoot .modal').classList.add('finance-record-modal','history-filter-record-modal');document.getElementById('ohSearch').onclick=()=>{orderHistoryFilters={status:document.querySelector('input[name="ohStatus"]:checked').value,dateType:document.getElementById('ohDateType').value,from:document.getElementById('ohFrom').value,to:document.getElementById('ohTo').value,client:document.getElementById('ohClient').value.trim(),operator:document.getElementById('ohOperator').value.trim(),code:document.getElementById('ohCode').value.trim(),showDeleted:document.getElementById('ohDeleted').checked};closeModal();renderRelatorios();};}
let orderHistoryExtraColumns=[];
let orderHistoryGroupBy='';
const orderHistoryColumnGroups=[
  ['1 - Dados do Cliente',[['client','Cliente'],['phone','Telefone'],['address','Endereço'],['district','Bairro'],['city','Cidade'],['uf','UF']]],
  ['2 - Totais do Pedido',[['subtotal','Subtotal'],['discount','Desconto'],['deliveryFee','Taxa de Entrega'],['total','Total']]],
  ['3 - Pagamento',[['payment','Forma de Pagamento'],['change','Troco'],['paidValue','Valor Pago']]],
  ['4 - Outras Informações',[['operator','Criado por'],['origin','Origem'],['deliveryType','Tipo Entrega'],['notes','Observação']]],
  ['5 - QR na Mesa / Cardápio Digital',[['qrTable','Mesa / QR'],['digitalMenu','Cardápio Digital']]],
  ['6 - UTM',[['utmMedium','UTM Medium'],['utmCampaign','UTM Campaign'],['utmSource','UTM Source']]],
  ['Mais Colunas',[['itemCount','Quantidade de Itens'],['closedAt','Data Fechamento'],['cashId','Identificador do Caixa']]]
];
function historyExtraValue(s,key){const m=state.members.find(x=>x.id===s.memberId),payments=s.payments||[],items=s.items||[];return {client:m?m.name:(s.customerName||'Avulso'),phone:m?.phone||s.customerPhone||'—',address:m?.address||s.address||'—',district:m?.district||'—',city:m?.city||'—',uf:m?.uf||'—',subtotal:fmt(items.reduce((a,i)=>a+Number(i.price||0)*Number(i.qty||0),0)),discount:fmt(s.discount||0),deliveryFee:fmt(s.deliveryFee||0),total:fmt(s.total||0),payment:payments.map(p=>methodLabel(p.method)).join(', ')||'—',change:fmt(s.change||0),paidValue:fmt(payments.reduce((a,p)=>a+Number(p.amount||0),0)),operator:s.operatorName||'—',origin:s.origin||typeLabel(s.type),deliveryType:s.deliveryType||typeLabel(s.type),notes:s.notes||'—',qrTable:s.tableNumber||'—',digitalMenu:s.type==='cardapio'?'Sim':'Não',utmMedium:s.utmMedium||'—',utmCampaign:s.utmCampaign||'—',utmSource:s.utmSource||'—',itemCount:items.reduce((a,i)=>a+Number(i.qty||0),0),closedAt:reportDateTime(s.closedAt),cashId:s.cashSessionId||'—'}[key]??'—';}
// 02/12 (dono): busca por nome ou cota na barra. O nome casa por trecho, a cota inteira (como em Itens Vendidos); vale dentro do período.
function orderHistoryBusca(v){orderHistoryFilters.client=v;renderOrderHistoryReport(state.sales.filter(saleCountsAsRevenue));}
function renderOrderHistoryReport(sales){const foco=document.activeElement&&document.activeElement.id==='ohBusca'?document.activeElement.selectionStart:null,busca=semAcento(orderHistoryFilters.client).trim();const f=orderHistoryFilters,from=f.from||todayStr(),to=f.to||todayStr(),visible=sales.filter(s=>{const statusOk=f.status==='all'||(f.status==='open'&&s.status==='open')||(f.status==='closed'&&s.status==='closed')||(f.status==='paid'&&s.status==='closed'&&!(s.payments||[]).some(p=>p.method==='fiado'))||(f.status==='credit'&&(s.payments||[]).some(p=>p.method==='fiado'));const member=state.members.find(x=>x.id===s.memberId),client=(member&&member.name||s.customerName||'Avulso').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),operator=(s.operatorName||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),date=reportDate(f.dateType==='closed'?(s.closedAt||s.openedAt):s.openedAt);return statusOk&&(!from||date>=from)&&(!to||date<=to)&&(!busca||client.includes(busca)||semAcento(member&&member.code)===busca)&&(!f.operator||operator.includes(f.operator.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')))&&(!f.code||String(s.orderNumber||s.id).includes(f.code));}),labelMap=Object.fromEntries(orderHistoryColumnGroups.flatMap(g=>g[1])),extraHeaders=orderHistoryExtraColumns.map(k=>`<th>${h(labelMap[k])}</th>`).join(''),rows=visible.sort((a,b)=>new Date(b.openedAt)-new Date(a.openedAt)).map(s=>{const m=state.members.find(x=>x.id===s.memberId),extra=orderHistoryExtraColumns.map(k=>`<td>${h(String(historyExtraValue(s,k)))}</td>`).join('');return `<tr data-history-sale="${s.id}" ondblclick="openOrderHistoryDetail(${jsArg(s.id)})"><td>${h(String(s.orderNumber||s.id))}</td><td>${reportDateTime(s.openedAt)}</td><td>${s.status==='closed'?'Finalizado':'Aberto'}</td><td>${h(s.operatorName||'—')}</td><td>${h(m?m.name:(s.customerName||'Avulso'))}${m&&m.code?` <span class="sub">· Cota ${h(m.code)}</span>`:''}</td><td>${h(typeLabel(s.type))}</td><td>${reportDateTime(s.closedAt)}</td><td>${h(s.origin||typeLabel(s.type))}</td>${extra}</tr>`}).join('')||`<tr><td colspan="${8+orderHistoryExtraColumns.length}" class="empty rel-alt-390">${busca?'Nenhum pedido encontrado neste período. Para outras datas, toque no período acima.':'Não há registros para mostrar'}</td></tr>`,statusText={all:'Todos os pedidos',open:'Abertos',closed:'Finalizados',paid:'Finalizados e pagos',credit:'Finalizados como fiado'}[f.status];document.getElementById('view-relatorios').innerHTML=`<div class="report-workspace"><section class="report-window order-history-window"><header class="op-titlebar">Histórico de Pedidos</header><div class="history-report-toolbar"><input id="ohBusca" class="history-busca" type="search" placeholder="Buscar por nome ou cota" aria-label="Buscar por nome ou cota" autocomplete="off" value="${h(f.client)}" oninput="orderHistoryBusca(this.value)"><button class="history-filter-summary" onclick="openOrderHistoryFilters()"><span class="b-ic" aria-hidden="true">${ICN.search}</span><u>${statusText} &gt; ${f.dateType==='opened'?'Data de Abertura':'Data de Fechamento'} [${from} 00:00 - ${to} 23:59]</u></button><button class="history-refresh" onclick="renderRelatorios()"><span class="b-ic" aria-hidden="true">${ICN.refresh}</span> Atualizar</button><button class="op-btn" onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button><button class="op-btn" onclick="openOrderHistoryColumns()"><span class="b-ic" aria-hidden="true">${ICN.grid}</span> Mais Colunas</button><button class="op-btn" onclick="exportCurrentReport()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar Excel</button></div><div class="finance-grid history-report-grid"><table style="min-width:${Math.max(1200,960+orderHistoryExtraColumns.length*145)}px"><thead><tr><th>Código</th><th>Data Abertura</th><th>Status</th><th>Criado por</th><th>Cliente</th><th>Tipo</th><th>Data Fechamento</th><th>Origem</th>${extraHeaders}</tr></thead><tbody>${rows}</tbody></table></div></section></div>`;if(foco!=null){const b=document.getElementById('ohBusca');b.focus();b.setSelectionRange(foco,foco);}}
function openOrderHistoryColumns(){const groups=orderHistoryColumnGroups.map((g,i)=>`<details class="columns-group" ${i===0?'open':''}><summary>${h(g[0])}</summary><div class="columns-fields">${g[1].map(([key,label])=>`<label><input class="history-column-choice" type="checkbox" value="${key}" ${orderHistoryExtraColumns.includes(key)?'checked':''}> ${h(label)}</label>`).join('')}</div></details>`).join(''),groupChoices=[['operator','Criado por'],['origin','Origem'],['utmMedium','UTM Medium'],['district','Bairro'],['deliveryType','Tipo Entrega'],['utmCampaign','UTM Campaign'],['type','Tipo'],['utmSource','UTM Source']];openModal('Exibir / Ocultar Colunas',`<div class="columns-panel"><div class="columns-tree">${groups}</div><div class="columns-grouping"><b>Agrupar Por</b><div class="columns-grouping-grid">${groupChoices.map(([key,label])=>`<label><input type="radio" name="historyGroup" value="${key}" ${orderHistoryGroupBy===key?'checked':''}>${h(label)}</label>`).join('')}</div></div></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="consumer-save" id="historyColumnsApply"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Aplicar</button></div>`);const modal=document.querySelector('#modalRoot .modal');modal.classList.add('columns-record-modal');document.getElementById('historyColumnsApply').onclick=()=>{orderHistoryExtraColumns=[...document.querySelectorAll('.history-column-choice:checked')].map(x=>x.value);orderHistoryGroupBy=document.querySelector('input[name="historyGroup"]:checked')?.value||'';closeModal();renderRelatorios();toast('Colunas atualizadas.');};}

/* ============ DETALHE DO PEDIDO E RELATÓRIOS (vieram de fiscal/nfce-comanda.js, codigo-limpo passo E) ============ */
function openOrderHistoryDetail(id){const sale=state.sales.find(x=>x.id===id);if(!sale)return;const member=state.members.find(x=>x.id===sale.memberId),items=sale.items||[],payments=sale.payments||[],canReopen=canReopenSale(sale)&&currentUser&&(currentUser.role==='admin'||sessionIsOwner),nfceSlot=nfceCanUse(sale)?'<div class="nfce-box" id="nfceBox"><b>NFC-e</b><p class="sub rel-nfce-msg">Carregando…</p></div>':'';
  openModal('Pedido #'+(sale.orderNumber||sale.id),`<div class="consumer-form-frame"><div class="app-status"><b>${h(member&&member.name||sale.customerName||'Cliente avulso')}${member&&member.code?` <span class="sub">· Cota ${h(member.code)}</span>`:''}</b><span class="tag ${sale.canceled?'tag-red':sale.status==='closed'?'tag-green':'tag-blue'}">${sale.canceled?'Cancelado':sale.status==='closed'?'Finalizado':'Aberto'}</span></div><div class="grid3"><p><b>Abertura</b><br>${reportDateTime(sale.openedAt)}</p><p><b>Fechamento</b><br>${sale.closedAt?reportDateTime(sale.closedAt):'—'}</p><p><b>Operador</b><br>${h(sale.operatorName||'—')}</p></div><div class="finance-grid order-detail-items"><table><thead><tr><th>Qtd.</th><th>Produto</th><th>Detalhes</th><th>Unitário</th><th>Total</th></tr></thead><tbody>${items.map(i=>`<tr class="${i.canceled?'canceled':''}"><td>${Number(i.qty)||0}</td><td>${h(i.name)}${i.canceled?' <span class="tag tag-red">cancelado</span>':''}</td><td>${h(i.notes||'—')}</td><td class="nowrap">${fmt(i.price)}</td><td class="nowrap">${fmt(Number(i.price||0)*Number(i.qty||0))}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">Pedido sem itens.</td></tr>'}</tbody></table></div><div class="app-status"><b>Total · ${items.filter(i=>!i.canceled).length} ite${items.filter(i=>!i.canceled).length===1?'m':'ns'}</b><strong>${fmt(sale.total)}</strong></div><p><b>Pagamento:</b> ${h(payments.map(p=>paymentMethodLabel(p.method)+' '+fmt(p.amount)).join(' · ')||'—')}</p>${sale.notes?`<p><b>Observação:</b> ${h(sale.notes)}</p>`:''}${(sale.reopenHistory||[]).length?`<p class="sub"><b>Reaberta:</b> ${sale.reopenHistory.map(r=>reportDateTime(r.at)+' por '+h(r.by||'—')+' — '+h(r.reason||'')).join(' · ')}</p>`:''}${nfceSlot}</div><div class="order-detail-actions"><button class="op-btn" onclick="closeModal()"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Voltar</button>${canReopen?`<button class="op-btn" onclick="openReopenComanda(${jsArg(sale.id)})">↺ &nbsp; Reabrir comanda</button>`:''}${sale.status==='closed'&&!sale.canceled?`<button class="op-btn" onclick="printSaleReceipt(${jsArg(sale.id)})"><span class="b-ic" aria-hidden="true">${ICN.doc}</span> Imprimir comprovante</button>`:''}<button class="op-btn" onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button></div>`,true);document.querySelector('#modalRoot .modal').classList.add('app-config-modal');if(nfceSlot)loadNfceBox(sale.id);}
function reportPeriodFilterHtml(prefix,title='Período de abertura do pedido'){/* 06/12 (lote 1): bloco padrão do molde, atalhos iguais em todos */const from=new Date();from.setDate(1);return rmPeriodoHtml(title,prefix+'From',prefix+'To',localDay(from),todayStr());}
function setSpecialReportPeriod(prefix,kind){const now=new Date(),from=new Date(now),to=new Date(now);if(kind==='yesterday'){from.setDate(from.getDate()-1);to.setDate(to.getDate()-1)}else if(kind==='previous'){from.setMonth(from.getMonth()-1,1);to.setDate(0)}else if(kind==='current')from.setDate(1);const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);document.getElementById(prefix+'From').value=local(from);document.getElementById(prefix+'To').value=local(to);filterSpecialReport(prefix);}
function filterSpecialReport(prefix){if(prefix==='rank'){applyRankingFilter();return;}if(prefix==='receipt'){applyReceiptFilter();return;}if(prefix==='stockMove'){applyStockMoveFilter();return;}/* UX lote 2: o Ranking recalcula pelo período */const from=document.getElementById(prefix+'From')?.value||'',to=document.getElementById(prefix+'To')?.value||'';document.querySelectorAll('[data-special-date]').forEach(r=>{const d=r.dataset.specialDate||'';r.style.display=(!from||d>=from)&&(!to||d<=to)?'':'none'});}
// Histórico de Itens Vendidos (pedido do dono, 10/10): além do período, filtra por produto, por
// sócio (nome ou cota; "Avulsos" para quem não é sócio), por categoria e por operador. Itens
// cancelados ficam de fora (opção para ver). Totais de quantidade e valor do que está filtrado.
const soldItemsFilters={from:null,to:null,dateType:'opened',product:'',member:'',category:'',operator:'',showCanceled:false};
function soldItemsRows(sales){
  const f=soldItemsFilters, from=f.from||localDay(new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString()), to=f.to||todayStr();
  const prod=f.product.trim().toLowerCase(), mem=f.member.trim().toLowerCase();
  const rows=[];
  sales.forEach(s=>{
    const m=s.memberId?state.members.find(x=>x.id===s.memberId):null;
    const who=m?m.name:(s.customerName||'Avulso'), cota=m&&m.code||'';
    if(mem){ if(mem==='avulsos'){ if(m) return; } else if(!(who.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(mem)||String(cota).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')===mem)) return; }
    (s.items||[]).forEach((i,index)=>{
      if(i.canceled && !f.showCanceled) return;
      const day=localDay(f.dateType==='added'?(i.addedAt||s.openedAt):s.openedAt);
      if(day<from||day>to) return;
      const p=state.products.find(x=>x.id===i.productId), cat=p&&p.category||'';
      if(prod && !String(i.name||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(prod)) return;
      if(f.category && cat!==f.category) return;
      const op=i.addedBy||s.operatorName||'';
      if(f.operator && op!==f.operator) return;
      rows.push({s,i,index,who,cota,cat,op});
    });
  });
  return rows.sort((a,b)=>new Date(b.i.addedAt||b.s.openedAt)-new Date(a.i.addedAt||a.s.openedAt));
}
function applySoldItemsFilters(){
  const v=id=>(document.getElementById(id)||{}).value||'';
  Object.assign(soldItemsFilters,{from:v('soldFrom')||null,to:v('soldTo')||null,dateType:document.querySelector('input[name="soldDate"]:checked')?.value||'opened',product:v('soldProduct'),member:v('soldMember'),category:v('soldCategory'),operator:v('soldOperator'),showCanceled:!!document.getElementById('soldShowCanceled')?.checked});
  renderRelatorios();
}
function clearSoldItemsFilters(){ Object.assign(soldItemsFilters,{product:'',member:'',category:'',operator:'',showCanceled:false}); renderRelatorios(); }
function renderSoldItemsReport(sales){
  const f=soldItemsFilters, rows=soldItemsRows(sales);
  const totalQty=rows.filter(r=>!r.i.canceled&&!r.i.weight).reduce((a,r)=>a+(Number(r.i.qty)||0),0), totalKg=rows.filter(r=>!r.i.canceled&&r.i.weight).reduce((a,r)=>a+itemStockQty(r.i),0), /* venda por peso, 05/11: unidades e kg não se somam */ totalValue=rows.filter(r=>!r.i.canceled).reduce((a,r)=>a+(Number(r.i.qty)||0)*(Number(r.i.price)||0),0);
  const cats=[...new Set(state.products.map(p=>p.category).filter(Boolean))].sort(), ops=[...new Set(sales.flatMap(s=>(s.items||[]).map(i=>i.addedBy||s.operatorName)).filter(Boolean))].sort();
  const body=rows.length?rows.slice(0,3000).map(({s,i,index,who,cota,cat,op})=>`<tr class="${i.canceled?'canceled':''}" ondblclick="openSoldItemDetail(${jsArg(s.id)},${index})"><td>${reportDateTime(i.addedAt||s.openedAt)}</td><td>${h(String(s.orderNumber||s.id))}</td><td>${h(who)}${cota?` <span class="sub">· ${h(cota)}</span>`:''}</td><td>${h(i.name)}${i.canceled?' <span class="tag tag-red">cancelado</span>':''}</td><td>${h(cat||'—')}</td><td>${i.weight?fmtKg(i.weight.kg):(Number(i.qty)||0)}</td><td>${fmt(i.price)}</td><td>${fmt(Number(i.price||0)*Number(i.qty||0))}</td><td>${h(op||'—')}</td></tr>`).join(''):'<tr><td colspan="9" class="empty rel-alt-300">Nenhum item encontrado com esses filtros.</td></tr>';
  const from=f.from||localDay(new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString()), to=f.to||todayStr();
  document.getElementById('view-relatorios').innerHTML=relMolde({id:'itens-vendidos',recolhida:true,acoes:rmImprimir()+rmExcel(),coluna:`
    <b>Pesquisar itens por</b><label><input type="radio" name="soldDate" value="opened" ${f.dateType!=='added'?'checked':''}> Data de Abertura do Pedido</label><label><input type="radio" name="soldDate" value="added" ${f.dateType==='added'?'checked':''}> Data de Inclusão do Item</label>
    ${reportPeriodFilterHtml('sold','Período')}
    <div class="field"><label>Produto</label><input id="soldProduct" list="soldProductList" value="${h(f.product)}" placeholder="Nome ou parte do nome"><datalist id="soldProductList">${[...new Set(state.products.map(p=>p.name))].sort().map(n=>`<option value="${h(n)}">`).join('')}</datalist></div>
    <div class="field"><label>Sócio (nome ou cota)</label><input id="soldMember" list="soldMemberList" value="${h(f.member)}" placeholder="Ex.: Vanessa, 1801 ou Avulsos"><datalist id="soldMemberList"><option value="Avulsos">${state.members.filter(m=>!m.archived).map(m=>`<option value="${h(m.name)}">${h(m.code?'Cota '+m.code:'')}</option>`).join('')}</datalist></div>
    <div class="field"><label>Categoria</label><select id="soldCategory"><option value="">Todas</option>${cats.map(c=>`<option ${c===f.category?'selected':''}>${h(c)}</option>`).join('')}</select></div>
    <div class="field"><label>Lançado por</label><select id="soldOperator"><option value="">Todos</option>${ops.map(o=>`<option ${o===f.operator?'selected':''}>${h(o)}</option>`).join('')}</select></div>
    <label class="rel-mt8"><input type="checkbox" id="soldShowCanceled" ${f.showCanceled?'checked':''}> Mostrar itens cancelados</label>
    <button class="op-btn primary rm-aplicar" onclick="applySoldItemsFilters()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button>${f.product||f.member||f.category||f.operator||f.showCanceled?'<button class="op-btn rel-btn-limpar" onclick="clearSoldItemsFilters()">Limpar filtros</button>':''}
  `,resultado:`${detStatsHtml([["Lançamentos",rows.filter(r=>!r.i.canceled).length],["Quantidade",totalQty+(totalKg?" + "+fmtKg(totalKg):"")],["Valor",fmt(totalValue)]])}<p class="sub">Duplo clique num item para ver os detalhes</p><div class="finance-grid report-grid-fill"><table><thead><tr><th>Data/Hora Item</th><th>Pedido</th><th>Sócio / Cliente</th><th>Produto</th><th>Categoria</th><th>Qtd.</th><th>Valor Un.</th><th>Total</th><th>Lançado por</th></tr></thead><tbody>${body}</tbody></table></div>${rows.length>3000?`<p class="sub rel-aviso">Mostrando 3000 de ${rows.length}. Use os filtros ou exporte.</p>`:''}`});
  document.getElementById('soldFrom').value=from; document.getElementById('soldTo').value=to;
  ['soldProduct','soldMember'].forEach(id=>document.getElementById(id).addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); applySoldItemsFilters(); } }));
}
function openSoldItemDetail(saleId,itemIndex){const sale=state.sales.find(x=>x.id===saleId),item=sale&&sale.items&&sale.items[itemIndex];if(!sale||!item)return;const custom=item.customization||{},answers=custom.answers||[],complements=custom.complements||[];openModal('Item vendido — '+item.name,`<div class="consumer-form-frame"><div class="app-status"><b>Pedido #${h(sale.orderNumber||sale.id)}</b><span>${reportDateTime(item.addedAt||sale.openedAt)}</span></div><div class="grid3"><p><b>Quantidade</b><br>${Number(item.qty)||0}</p><p><b>Valor unitário</b><br>${fmt(item.price)}</p><p><b>Total</b><br>${fmt(Number(item.price||0)*Number(item.qty||0))}</p></div>${custom.v===2?customizationLines(item).map(l=>`<p>${h(l)}</p>`).join(''):''}${custom.v!==2&&custom.size?`<p><b>Tamanho:</b> ${h(custom.size.name)}${Number(custom.size.price)?' · '+fmt(custom.size.price):''}</p>`:''}${custom.v===2?'':answers.map(a=>`<p><b>${h(a.question)}:</b> ${h((a.values||[]).map(v=>v.text).join(', '))}</p>`).join('')}${custom.v!==2&&complements.length?`<p><b>Complementos:</b> ${h(complements.map(c=>c.name).join(', '))}</p>`:''}${item.comboItems&&item.comboItems.length?`<p><b>Composição do combo:</b> ${h(item.comboItems.map(c=>c.name).join(', '))}</p>`:''}<div class="field"><label>Observações do item</label><textarea readonly>${h(custom.v===2?(custom.notes||''):(item.notes||custom.notes||''))}</textarea></div></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button onclick="closeModal();openOrderHistoryDetail(${jsArg(saleId)})">Abrir pedido</button><button class="op-btn" onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button></div>`,true);document.querySelector('#modalRoot .modal').classList.add('app-config-modal');}
// UX lote 2 (06/11): o Ranking tinha filtros que não filtravam (tipo, status, "isentos de serviço"),
// a coluna Comissão sempre R$ 0,00, a aba "Histórico de Atendimentos" sem nada e três quadros de
// gráfico vazios. Agora: período e tipo filtram de verdade (pela data de fechamento), a tabela
// ocupa a largura toda e as barras mostram o faturamento de cada colaborador. Só pedidos fechados
// contam (é a mesma regra dos outros relatórios de venda).
let rankingFilter=null;
function rankingSaleKind(s){return s.type==='comanda'?'comanda':s.type==='delivery'?'delivery':s.type==='totem'?'totem':'balcao';}
function applyRankingFilter(){rankingFilter={kind:(document.querySelector('input[name="rankType"]:checked')||{}).value||'todos',from:document.getElementById('rankFrom').value||'',to:document.getElementById('rankTo').value||''};renderRelatorios();}
// 20/11: cada pedido conta para quem lançou os itens (como em Vendas dos Garçons), não para quem fechou.
// O total do pedido (com serviço e desconto) é dividido pela parte de cada um nos itens; pedido sem autor
// nos itens conta para quem fechou.
function attendanceRankingData(f){const map={};state.sales.filter(s=>{if(!saleCountsAsRevenue(s))return false;const d=saleRevenueDay(s);return (f.kind==='todos'||rankingSaleKind(s)===f.kind)&&(!f.from||d>=f.from)&&(!f.to||d<=f.to);}).forEach(s=>{const total=Number(s.total)||0,parts={};(s.items||[]).filter(i=>!i.canceled).forEach(i=>{const n=i.addedBy||s.operatorName||'—';parts[n]=(parts[n]||0)+reportItemValue(i);});const soma=Object.values(parts).reduce((a,v)=>a+v,0);const credit=soma>0?Object.entries(parts).map(([n,v])=>[n,total*v/soma]):[[s.operatorName||'—',total]];credit.forEach(([n,v])=>{const x=map[n]||(map[n]={name:n,ids:new Set(),total:0});x.ids.add(s.id);x.total+=v;});});return Object.values(map).map(x=>({name:x.name,qty:x.ids.size,total:arredondaCentavos(x.total)})).sort((a,b)=>b.total-a.total);}
function renderAttendanceRankingReport(){
  const first=new Date();first.setDate(1);
  const f=rankingFilter||{kind:'todos',from:localDay(first),to:todayStr()};
  const ranked=attendanceRankingData(f).map(x=>[x.name,{qty:x.qty,total:x.total}]);
  const rows=ranked.map(([n,x])=>`<tr><td>${h(n)}</td><td>${x.qty}</td><td class="nowrap">${fmt(x.total)}</td><td class="nowrap">${fmt(x.qty?x.total/x.qty:0)}</td></tr>`).join('')||'<tr><td colspan="4" class="empty rel-alt-160">Nenhum pedido fechado nesse período.</td></tr>';
  const max=ranked.length?ranked[0][1].total:0;
  const bars=ranked.length?`<section class="ranking-bars"><h3>Faturamento por colaborador</h3>${ranked.map(([n,x])=>`<div class="ranking-bar-row"><span class="ranking-bar-name" title="${h(n)}">${h(n)}</span><span class="ranking-bar-track"><span class="ranking-bar-fill" style="display:block;width:${max>0?Math.max(2,Math.round(x.total/max*100)):0}%"></span></span><span class="ranking-bar-val">${fmt(x.total)}</span></div>`).join('')}</section>`:'';
  const tipo=(v,l)=>`<label><input type="radio" name="rankType" value="${v}" ${f.kind===v?'checked':''}> ${l}</label>`;
  document.getElementById('view-relatorios').innerHTML=relMolde({id:'ranking',acoes:rmImprimir(),coluna:`<div class="rm-bloco"><b>Tipo do pedido</b><div class="ranking-radio-grid">${tipo('todos','Todos')}${tipo('comanda','Comandas')}${tipo('balcao','Ficha/Balcão')}${tipo('delivery','Delivery')}${tipo('totem','Totem')}</div></div>${reportPeriodFilterHtml('rank','Período (data de fechamento)')}<button class="op-btn primary rm-aplicar" onclick="applyRankingFilter()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button><p class="ranking-note">Conta só pedidos fechados. Cada pedido conta para quem lançou os itens, dividido pela parte de cada um; sem autor, conta para quem fechou.</p>`,resultado:`${(()=>{const at=ranked.reduce((a,[,x])=>a+x.qty,0),fat=ranked.reduce((a,[,x])=>a+x.total,0);return detStatsHtml([["Atendimentos",at],["Faturamento",fmt(fat)],["Ticket médio",fmt(at?fat/at:0)],["Quem mais vendeu",ranked.length?ranked[0][0]:"—"]]);})()}<div class="ranking-content"><div class="finance-grid ranking-table"><table><thead><tr><th>Colaborador</th><th>Atendimentos</th><th>Faturamento</th><th>Ticket Médio</th></tr></thead><tbody>${rows}</tbody></table></div>${bars}</div>`});
  const fromEl=document.getElementById('rankFrom'),toEl=document.getElementById('rankTo');if(fromEl)fromEl.value=f.from;if(toEl)toEl.value=f.to;
}
function showAttendanceHistory(){const sales=state.sales.filter(saleCountsAsRevenue).sort((a,b)=>new Date(b.closedAt)-new Date(a.closedAt)),content=document.querySelector('#view-relatorios .ranking-content');if(!content)return;content.innerHTML=`<div class="finance-grid rel-atendimentos"><table><thead><tr><th>Fechamento</th><th>Pedido</th><th>Colaborador</th><th>Origem</th><th>Cliente</th><th>Itens</th><th>Total</th><th>Formas de Pagamento</th></tr></thead><tbody>${sales.map(s=>{const member=state.members.find(m=>m.id===s.memberId);return `<tr><td>${reportDateTime(s.closedAt)}</td><td>#${h(s.orderNumber||'—')}</td><td>${h(s.operatorName||'—')}</td><td>${h(typeLabel(s.type))}</td><td>${h(member&&member.name||s.customerName||'Avulso')}</td><td>${(s.items||[]).reduce((q,i)=>q+Number(i.qty||0),0)}</td><td>${fmt(s.total)}</td><td>${h((s.payments||[]).map(p=>methodLabel(p.method)).join(', ')||'—')}</td></tr>`}).join('')||'<tr><td colspan="8" class="empty">Não há atendimentos.</td></tr>'}</tbody></table></div>`;const buttons=document.querySelectorAll('#view-relatorios .finance-tabs button');buttons.forEach((b,i)=>b.classList.toggle('active',i===1));buttons[0].onclick=()=>renderAttendanceRankingReport(sales);}
if(typeof document.addEventListener==='function')document.addEventListener('click',event=>{const button=event.target.closest&&event.target.closest('#view-relatorios .ranking-main .finance-tabs button');if(!button||button.textContent.trim()!=='Histórico de Atendimentos')return;showAttendanceHistory();});
let deliveryReportTab='overview';
function setDeliveryReportTab(tab){deliveryReportTab=tab;renderRelatorios();}
function renderDeliveryReport(sales){const list=sales.filter(s=>['delivery','cardapio','totem'].includes(s.type)),total=list.reduce((a,s)=>a+Number(s.total||0),0),items=list.reduce((a,s)=>a+(s.items||[]).reduce((q,i)=>q+Number(i.qty||0),0),0),clients=new Set(list.map(s=>s.memberId||s.customerName).filter(Boolean)).size,tabs=[['overview','▣','Visão geral'],['orders','🛵','Entregas e produtos'],['clients','👤','Clientes'],['help','?','Ajuda']],byChannel=['delivery','cardapio','totem'].map(type=>({type,count:list.filter(s=>s.type===type).length,total:list.filter(s=>s.type===type).reduce((a,s)=>a+Number(s.total||0),0)})),clientMap={};list.forEach(s=>{const m=state.members.find(x=>x.id===s.memberId),name=m&&m.name||s.customerName||'Cliente avulso',x=clientMap[name]||(clientMap[name]={orders:0,total:0,last:''});x.orders++;x.total+=Number(s.total)||0;if(!x.last||s.openedAt>x.last)x.last=s.openedAt;});let content;if(deliveryReportTab==='overview')content=`<div class="delivery-kpis"><div class="delivery-kpi active"><span class="ico">▤</span><span><b>${fmt(total)}</b><br>Faturamento</span></div><div class="delivery-kpi"><span class="ico">🛒</span><span><b>${list.length}</b><br>Pedidos</span></div><div class="delivery-kpi"><span class="ico">🏷</span><span><b>${items}</b><br>Itens vendidos</span></div><div class="delivery-kpi"><span class="ico">👤</span><span><b>${clients}</b><br>Clientes</span></div></div><div class="delivery-chart-panel"><h3>Pedidos por Canal</h3><div class="finance-grid"><table><thead><tr><th>Canal</th><th>Pedidos</th><th>Faturamento</th><th>Ticket Médio</th></tr></thead><tbody>${byChannel.map(x=>`<tr><td>${h(typeLabel(x.type))}</td><td>${x.count}</td><td>${fmt(x.total)}</td><td>${fmt(x.count?x.total/x.count:0)}</td></tr>`).join('')}</tbody></table></div></div>`;else if(deliveryReportTab==='clients')content=`<div class="delivery-chart-panel"><h3>Clientes</h3><div class="finance-grid rel-min-360"><table><thead><tr><th>Cliente</th><th>Pedidos</th><th>Total</th><th>Ticket Médio</th><th>Último Pedido</th></tr></thead><tbody>${Object.entries(clientMap).sort((a,b)=>b[1].total-a[1].total).map(([name,x])=>`<tr><td>${h(name)}</td><td>${x.orders}</td><td>${fmt(x.total)}</td><td>${fmt(x.total/x.orders)}</td><td>${reportDateTime(x.last)}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">Não há clientes.</td></tr>'}</tbody></table></div></div>`;else if(deliveryReportTab==='help')content=`<div class="delivery-chart-panel"><h3>Ajuda do Relatório</h3><p>Use os filtros para limitar período e canal. Clique duas vezes em uma entrega para abrir o pedido completo.</p><p>Faturamento considera pedidos finalizados e não cancelados. O ticket médio é o faturamento dividido pela quantidade de pedidos.</p></div>`;else content=`<div class="delivery-chart-panel"><h3>Entregas e Produtos</h3><div class="finance-grid rel-min-360"><table><thead><tr><th>Pedido</th><th>Data</th><th>Canal</th><th>Cliente</th><th>Itens</th><th>Status</th><th>Entregador</th><th>Total</th></tr></thead><tbody>${list.map(s=>`<tr ondblclick="openOrderHistoryDetail(${jsArg(s.id)})"><td>${h(String(s.orderNumber||s.id))}</td><td>${reportDateTime(s.openedAt)}</td><td>${h(typeLabel(s.type))}</td><td>${h(s.customerName||'Cliente')}</td><td>${(s.items||[]).reduce((a,i)=>a+Number(i.qty||0),0)}</td><td>${h(deliveryStatusLabel(s.deliveryStatus))}</td><td>${h(s.driver||'—')}</td><td>${fmt(s.total)}</td></tr>`).join('')||'<tr><td colspan="8" class="empty">Não há registros para mostrar</td></tr>'}</tbody></table></div></div>`;document.getElementById('view-relatorios').innerHTML=`<section class="full-report-page"><div class="delivery-report-layout"><aside class="delivery-report-filter"><h4>Opções de Pesquisa</h4>${reportPeriodFilterHtml('delivery','Selecione o período')}<b>Canal de venda</b><select><option>Todos os canais</option><option>Delivery</option><option>Cardápio Digital</option><option>Totem</option></select><br><br><b>Modalidade</b><select><option>Todas as modalidades</option><option>Entrega</option><option>Retirada</option></select><button class="report-search-button" onclick="filterSpecialReport('delivery')"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button></aside><main class="delivery-report-main"><div class="delivery-report-tabs">${tabs.map(([id,ico,n])=>`<button class="${deliveryReportTab===id?'active':''}" onclick="setDeliveryReportTab(${jsArg(id)})"><span class="rel-ico">${ico}</span> ${n}</button>`).join('')}</div>${content}</main></div></section>`;}
// 20/11: Recebimentos lista o que entrou de verdade (receiptEntries): sem a parte deixada no fiado e com o
// fiado pago, inclusive conta antiga. Os filtros de tipo, período e busca passaram a funcionar.
const receiptFilter={kind:'todos',from:'',to:'',q:'',tab:'lista'};
function receiptFilteredEntries(){const f=receiptFilter,q=(f.q||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');return receiptEntries(f.from||reportMonthStart(),f.to||todayStr()).filter(x=>(f.kind==='todos'||x.kind===f.kind)&&(!q||(x.cliente+' '+x.colaborador).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q)));}
function applyReceiptFilter(){receiptFilter.kind=(document.querySelector('input[name="receiptKind"]:checked')||{}).value||'todos';receiptFilter.from=document.getElementById('receiptFrom').value||'';receiptFilter.to=document.getElementById('receiptTo').value||'';receiptFilter.q=document.getElementById('receiptQ').value||'';renderRelatorios();}
function setReceiptTab(tab){receiptFilter.tab=tab;renderRelatorios();}
function renderReceiptsReport(){const f=receiptFilter,list=receiptFilteredEntries(),total=arredondaCentavos(list.filter(x=>!x.salario).reduce((a,x)=>a+x.valor,0)),salario=arredondaCentavos(list.filter(x=>x.salario).reduce((a,x)=>a+x.valor,0));let table;if(f.tab==='formas'){const map={};list.forEach(x=>{const e=map[x.forma]||(map[x.forma]={count:0,total:0,salario:x.salario});e.count++;e.total+=x.valor;});const soma=Object.values(map).filter(v=>!v.salario).reduce((a,v)=>a+v.total,0);table=`<table><thead><tr><th>Forma de Pagamento</th><th>Quantidade</th><th>Total Recebido</th><th>Participação</th></tr></thead><tbody>${Object.entries(map).sort((a,b)=>b[1].total-a[1].total).map(([n,x])=>`<tr><td>${h(n)}</td><td>${x.count}</td><td>${fmt(x.total)}</td><td>${x.salario?'não entra no caixa':(soma?(x.total/soma*100).toFixed(2).replace('.',','):'0,00')+'%'}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">Não há recebimentos.</td></tr>'}</tbody></table>`;}else{const rows=list.map(x=>`<tr><td>${h(x.origem)}</td><td>${h(x.cliente)}</td><td>${h(x.colaborador)}</td><td>${h(x.codigo)}</td><td>${h(x.forma)}</td><td>${reportDateTime(x.at)}</td><td>${fmt(x.valor)}</td><td>${h(x.caixa)}</td><td>${podeTrocarForma()&&!x.salario?`<button type="button" class="op-btn btn-sm" onclick="abrirTrocaForma(${jsArg(x.saleId||'')},${x.payIdx==null?-1:x.payIdx},${jsArg(x.memberId||'')},${jsArg(x.entryId||'')})">Trocar forma</button>`:''}</td></tr>`).join('')||'<tr><td colspan="9" class="empty rel-alt-390">Não há registros para mostrar</td></tr>';table=`<table><thead><tr><th>Origem</th><th>Cliente</th><th>Colaborador(es)</th><th>Cód. Pedido</th><th>Forma</th><th>Recebido Em</th><th>Valor</th><th>Id Caixa</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;}const kind=(v,l)=>`<label><input type="radio" name="receiptKind" value="${v}" ${f.kind===v?'checked':''}> ${l}</label>`;document.getElementById('view-relatorios').innerHTML=relMolde({id:'recebimentos',recolhida:true,acoes:rmImprimir(),coluna:`<div class="receipt-kind-grid">${kind('todos','Todos')}${kind('fiado','Fiado')}${kind('pedido','Pedidos')}${kind('avulso','Avulsos')}</div>${reportPeriodFilterHtml('receipt','Período (data do recebimento)')}<input class="rel-busca" id="receiptQ" placeholder="Pesquisar por cliente e colaborador..." value="${h(f.q||'')}"><button class="op-btn primary rm-aplicar" onclick="applyReceiptFilter()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button><p class="sub">Entra o que foi pago na hora e o fiado pago, inclusive conta antiga. O que ficou no fiado só entra quando for pago.</p>`,resultado:`${detStatsHtml([["Total recebido",fmt(total)],["Recebimentos",list.filter(x=>!x.salario).length],["Fiado recebido",fmt(arredondaCentavos(list.filter(x=>x.kind==="fiado"&&!x.salario).reduce((a,x)=>a+x.valor,0)))],["Descontado do salário",fmt(salario)]])}<div class="finance-tabs"><button class="${f.tab!=='formas'?'active':''}" onclick="setReceiptTab('lista')">Pedidos e Fiado</button><button class="${f.tab==='formas'?'active':''}" onclick="setReceiptTab('formas')">Formas de Pagamento</button></div><div class="finance-grid report-grid-fill">${table}</div><p class="receipt-total"><b>Total recebido: ${fmt(total)}</b>${salario?` &nbsp;·&nbsp; Descontado do salário (não entra no caixa): ${fmt(salario)}`:''}</p>`});const fromEl=document.getElementById('receiptFrom'),toEl=document.getElementById('receiptTo');if(fromEl)fromEl.value=f.from||reportMonthStart();if(toEl)toEl.value=f.to||todayStr();}
function showReceiptPaymentSummary(){setReceiptTab('formas');}
// 20/11: o Resumo Financeiro usa o mesmo recebido de Recebimentos (sem o fiado em aberto, com o fiado
// pago). Mês, ano e "Exibir por Mês" passaram a funcionar; saiu a opção "data do crédito", que não existia.
const financialSummaryFilter={year:null,month:null,byMonth:false};
function applyFinancialSummaryFilter(){financialSummaryFilter.year=Number(document.getElementById('fsYear').value)||null;financialSummaryFilter.month=Number(document.getElementById('fsMonth').value);financialSummaryFilter.byMonth=!!(document.getElementById('fsByMonth')||{}).checked;renderRelatorios();}
function renderFinancialSummaryReport(){const now=new Date(),f=financialSummaryFilter,year=f.year||now.getFullYear(),month=f.month==null||isNaN(f.month)?now.getMonth():f.month,pad=n=>String(n).padStart(2,'0'),contas=(state.contas||[]).filter(c=>c.tipo==='pagar');let periods;if(f.byMonth)periods=Array.from({length:12},(_,m)=>({label:new Date(year,m,1).toLocaleDateString('pt-BR',{month:'long'}),from:`${year}-${pad(m+1)}-01`,to:`${year}-${pad(m+1)}-${pad(new Date(year,m+1,0).getDate())}`}));else periods=Array.from({length:new Date(year,month+1,0).getDate()},(_,i)=>{const d=`${year}-${pad(month+1)}-${pad(i+1)}`;return{label:new Date(d+'T12:00:00').toLocaleDateString('pt-BR'),from:d,to:d};});const all=receiptEntries(periods[0].from,periods[periods.length-1].to).filter(x=>!x.salario);const tot={r:0,a:0,p:0};const rows=periods.map(p=>{const dentro=d=>!!d&&d>=p.from&&d<=p.to,received=all.filter(x=>dentro(localDay(x.at))).reduce((a,x)=>a+x.valor,0),accounts=contas.filter(c=>dentro(reportDate(c.vencimento))),payable=accounts.reduce((a,c)=>a+Number(c.valor||0),0),paid=accounts.filter(c=>c.pago).reduce((a,c)=>a+Number(c.valorPago||c.valor||0),0);tot.r+=received;tot.a+=payable;tot.p+=paid;return `<tr><td>${h(p.label)}</td><td>${fmt(received)}</td><td>${fmt(payable)}</td><td>${fmt(paid)}</td><td>${fmt(received-payable)}</td><td>${fmt(received-paid)}</td></tr>`}).join('');const years=[...new Set([now.getFullYear(),year,...state.sales.map(s=>new Date(s.closedAt||s.openedAt).getFullYear()).filter(Number.isFinite)])].sort((a,b)=>b-a);document.getElementById('view-relatorios').innerHTML=relMolde({id:'resumo-financeiro',acoes:rmImprimir(),coluna:`<p class="sub">Recebido: o que foi pago na hora, pela data do pagamento, mais o fiado pago. O que ficou no fiado só entra quando for pago; o descontado do salário não entra.</p><label><input type="radio" name="summaryPeriod" ${f.byMonth?'':'checked'}> Exibir por Dia</label><label><input type="radio" id="fsByMonth" name="summaryPeriod" ${f.byMonth?'checked':''}> Exibir por Mês</label><b>Mês e Ano:</b><div class="month-year"><select id="fsMonth" aria-label="Mês">${Array.from({length:12},(_,m)=>`<option value="${m}" ${m===month?'selected':''}>${new Date(2026,m,1).toLocaleDateString('pt-BR',{month:'long'})}</option>`).join('')}</select><select id="fsYear" aria-label="Ano">${years.map(y=>`<option ${y===year?'selected':''}>${y}</option>`).join('')}</select></div><button class="op-btn primary rm-aplicar" onclick="applyFinancialSummaryFilter()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button>`,resultado:`${detStatsHtml([['Recebido',fmt(tot.r)],['A pagar',fmt(tot.a)],['Pago',fmt(tot.p)],['Saldo realizado',fmt(tot.r-tot.p)]])}<div class="finance-tabs"><button class="active">Resumo Financeiro</button></div><div class="finance-grid report-grid-fill"><table><thead><tr><th>${f.byMonth?'Mês':'Data'}</th><th>Recebido (Data do Pagamento)</th><th>A Pagar</th><th>Pago</th><th>Saldo Previsto (Recebido - A Pagar)</th><th>Saldo Realizado (Recebido - Pago)</th></tr></thead><tbody>${rows}</tbody></table></div>`});}
let dreYear=new Date().getFullYear();
function setDreYear(value){dreYear=Number(value)||new Date().getFullYear();renderRelatorios();}
// t-semnota (27/11): conta paga de categoria do grupo "Compra de mercadorias (estoque)" sai das despesas (o custo
// já entra pelo Custo dos Produtos, pela ficha técnica, quando o produto é vendido) e aparece numa linha à parte.
// Data da conta (AAAA-MM-DD) lida como dia local: new Date('2026-12-01') é 30/11 21h em Brasília e caía no mês anterior.
function dreDiaConta(c){const s=String(c.dataPagamento||c.vencimento||'');const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s);return m?new Date(Number(m[1]),Number(m[2])-1,Number(m[3])):new Date(s);}
function dreContaMercadoria(c){const cat=(state.contaCategorias||[]).find(x=>x.id===c.categoriaId);return typeof contaGrupoDre==='function'&&contaGrupoDre(cat)===DRE_GRUPO_MERCADORIA;}
function dreMonthData(sales,year,month){const monthSales=sales.filter(s=>{const d=new Date(s.closedAt||s.openedAt);return d.getFullYear()===year&&d.getMonth()===month}),revenue=monthSales.reduce((a,s)=>a+Number(s.total||0),0);let costs=0;monthSales.forEach(s=>(s.items||[]).forEach(i=>{const p=state.products.find(x=>x.id===i.productId);costs+=(p?productCost(p):0)*itemStockQty(i)}));const pagas=(state.contas||[]).filter(c=>{if(c.tipo!=='pagar'||!c.pago)return false;const d=dreDiaConta(c);return d.getFullYear()===year&&d.getMonth()===month}),payable=pagas.filter(c=>!dreContaMercadoria(c)),compras=pagas.filter(dreContaMercadoria),expenses=payable.reduce((a,c)=>a+Number(c.valorPago||c.valor||0),0),purchases=compras.reduce((a,c)=>a+Number(c.valorPago||c.valor||0),0);/* t-taxa: taxa da maquininha do mês = pagamentos não estornados das vendas do mês + recebimentos de fiado com data no mês (taxaPct gravado na hora; o antigo não tem e vale 0) */const taxas=[];monthSales.forEach(s=>(s.payments||[]).forEach(p=>{if(p.reversed)return;const v=valorDaTaxa(p.amount!=null?p.amount:p.valor,p.taxaPct);if(v)taxas.push({data:s.closedAt||s.openedAt,descricao:'Pedido #'+(s.orderNumber||s.id),valor:v});}));(state.members||[]).forEach(m=>(m.debtHistory||[]).forEach(e=>{if(e.type!=='payment'||e.reversed)return;const d=new Date(e.at);if(d.getFullYear()!==year||d.getMonth()!==month)return;const v=valorDaTaxa(e.value,e.taxaPct);if(v)taxas.push({data:e.at,descricao:'Fiado recebido — '+(m.name||'cliente'),valor:v});}));const cardFees=Math.round(taxas.reduce((a,t)=>a+t.valor,0)*100)/100;return{monthSales,payable,compras,taxas,revenue,costs,expenses,purchases,cardFees,result:revenue-costs-expenses-cardFees};}
function renderDreReport(sales){const year=dreYear,months=Array.from({length:12},(_,m)=>dreMonthData(sales,year,m)),lines=[['Receita Bruta','revenue'],['(-) Custo dos Produtos','costs'],['(-) Despesas Pagas','expenses'],['(-) Taxas de cartão','cardFees'],['Resultado Líquido','result']],temCompras=months.some(x=>x.purchases),headers=['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'],years=[...new Set([new Date().getFullYear(),...sales.map(s=>new Date(s.closedAt||s.openedAt).getFullYear()),...(state.contas||[]).map(c=>new Date(c.dataPagamento||c.vencimento).getFullYear()).filter(Number.isFinite)])].sort((a,b)=>b-a);document.getElementById('view-relatorios').innerHTML=relMolde({id:'dre',acoes:rmImprimir()+rmExcel(),coluna:`<div class="rm-bloco"><div class="field rel-w180"><label>Ano:</label><select onchange="setDreYear(this.value)">${years.map(y=>`<option ${y===year?'selected':''}>${y}</option>`).join('')}</select></div></div>`,resultado:`${detStatsHtml([['Receita bruta',fmt(months.reduce((a,x)=>a+x.revenue,0))],['Custos',fmt(months.reduce((a,x)=>a+x.costs,0))],['Despesas pagas',fmt(months.reduce((a,x)=>a+x.expenses,0))],['Resultado líquido',fmt(months.reduce((a,x)=>a+x.result,0))]])}<div class="finance-grid rel-dre-tabela"><table><thead><tr><th>Conta</th>${headers.map(x=>`<th>${x}</th>`).join('')}<th>Total</th></tr></thead><tbody>${lines.map(([label,key])=>`<tr><td><b>${label}</b></td>${months.map((x,m)=>`<td ondblclick="openDreMonthDetail(${year},${m})">${fmt(x[key])}</td>`).join('')}<td><b>${fmt(months.reduce((s,x)=>s+x[key],0))}</b></td></tr>`).join('')}${temCompras?`<tr class="rel-dre-info"><td>Compras de mercadoria pagas <span class="sub">(fora do resultado)</span></td>${months.map((x,m)=>`<td ondblclick="openDreMonthDetail(${year},${m})">${fmt(x.purchases)}</td>`).join('')}<td>${fmt(months.reduce((s,x)=>s+x.purchases,0))}</td></tr>`:''}</tbody></table></div><p class="sub">Receita pela data do fechamento, inclusive as vendas no fiado (regime de competência; o dinheiro que entrou está no Resumo Financeiro). O custo só conta produtos com custo cadastrado. Contas pagas de categoria do grupo "Compra de mercadorias (estoque)" não entram nas despesas: o custo delas vai pelo Custo dos Produtos quando o produto é vendido (só com ficha técnica). Clique duas vezes em um valor mensal para consultar vendas e despesas do período. Taxas de cartão: pagamentos das vendas do mês pela data do fechamento e fiado recebido pela data do recebimento, com a taxa gravada na hora.</p>`});}
function openDreMonthDetail(year,month){const sales=state.sales.filter(saleCountsAsRevenue),data=dreMonthData(sales,year,month),title=new Date(year,month,1).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});openModal('DRE — '+title,`<div class="grid3 rel-p12"><div class="stat"><div class="lbl">Receita</div><div class="val rel-fs18">${fmt(data.revenue)}</div></div><div class="stat"><div class="lbl">Custos + despesas + taxas</div><div class="val rel-fs18">${fmt(data.costs+data.expenses+data.cardFees)}</div></div><div class="stat"><div class="lbl">Resultado</div><div class="val rel-fs18">${fmt(data.result)}</div></div></div><div class="finance-grid rel-alt-370"><table><thead><tr><th>Tipo</th><th>Data</th><th>Descrição</th><th>Valor</th></tr></thead><tbody>${data.monthSales.map(s=>`<tr><td>Receita</td><td>${reportDateTime(s.closedAt)}</td><td>Pedido #${h(s.orderNumber||s.id)}</td><td>${fmt(s.total)}</td></tr>`).join('')}${data.compras.map(c=>`<tr><td>Compra de mercadoria (fora do resultado)</td><td>${h(c.dataPagamento||c.vencimento)}</td><td>${h(c.descricao||'Conta paga')}</td><td>${fmt(c.valorPago||c.valor)}</td></tr>`).join('')}${data.taxas.map(t=>`<tr><td>Taxa de cartão</td><td>${reportDateTime(t.data)}</td><td>${h(t.descricao)}</td><td>− ${fmt(t.valor)}</td></tr>`).join('')}${data.payable.map(c=>`<tr><td>Despesa</td><td>${h(c.dataPagamento||c.vencimento)}</td><td>${h(c.descricao||'Conta paga')}</td><td>− ${fmt(c.valorPago||c.valor)}</td></tr>`).join('')||(!data.monthSales.length&&!data.compras.length&&!data.taxas.length?'<tr><td colspan="4" class="empty">Sem movimentos no período.</td></tr>':'')}</tbody></table></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button></div>`,true);document.querySelector('#modalRoot .modal').classList.add('app-config-modal');}
// UX lote 2 (06/11): movimento antigo ou incompleto (sem name/before/after/user) aparecia como
// "undefined" e com o produto em branco. Agora o nome e a unidade vêm do insumo pelo insumoId e o
// que não existe aparece como "—".
function stockMoveCell(v){return v===undefined||v===null||v===''?'—':h(String(v));}
// Filtros de Entradas e Saídas (06/11): Operação, Tipo e Categoria não filtravam nada, e o período
// só escondia linhas. Todo movimento de estoque é de insumo (insumo não tem categoria), então os
// filtros agora são os que existem nos dados: período, operação (entrada/saída), movimento (Baixa por
// venda, Entrada manual, NFe…) e insumo. "Pesquisar" e os botões de período recalculam a lista.
let stockMoveFilter=null;
function stockMoveInsumoKey(m){if(m.insumoId)return m.insumoId;const n=m.name||m.insumoName||'';const ins=(state.insumos||[]).find(i=>i.name===n);return ins?ins.id:'n:'+n;} // movimento de NFe/produto não guarda o id: acha o insumo pelo nome
function stockMoveKind(m){return String(m.operation||'').startsWith('NFe')?'NFe':(m.operation||'');}
function applyStockMoveFilter(){const v=id=>(document.getElementById(id)||{}).value||'';stockMoveFilter={from:v('stockMoveFrom'),to:v('stockMoveTo'),op:v('stockMoveOp'),kind:v('stockMoveKind'),ins:v('stockMoveIns')};renderRelatorios();}
let movimentosRelatorioLidos = 0;
function renderStockMovementsReport(){
  // 01/12: busca o histórico do servidor (movimentos de todos os aparelhos) ao abrir; no máximo 1x por minuto.
  if(Date.now() - movimentosRelatorioLidos > 60000 && typeof atualizarMovimentosDoServidor==='function'){
    movimentosRelatorioLidos = Date.now();
    atualizarMovimentosDoServidor().then(ok=>{ if(ok && activeView==='relatorios' && activeRibbonAction==='Entradas e Saídas') renderStockMovementsReport(); });
  }
  const first=new Date();first.setDate(1);
  const f=stockMoveFilter||{from:localDay(first),to:todayStr(),op:'',kind:'',ins:''};
  const all=(state.stockMovements||[]).filter(m=>m.type!=='contagem');
  const list=all.filter(m=>{const d=reportDate(m.at);return (!f.from||d>=f.from)&&(!f.to||d<=f.to)&&(!f.op||m.type===f.op)&&(!f.kind||stockMoveKind(m)===f.kind)&&(!f.ins||stockMoveInsumoKey(m)===f.ins);});
  const rows=list.map(m=>{const ins=m.insumoId?(state.insumos||[]).find(i=>i.id===m.insumoId):null;const tipo=m.type==='entrada'?'Entrada':m.type==='saida'?'Saída':m.type;return `<tr><td>${stockMoveCell(tipo)}</td><td>${stockMoveCell(m.name||m.insumoName||(ins&&ins.name))}</td><td>${stockMoveCell(m.unit||(ins&&ins.unit))}</td><td>${stockMoveCell(m.operation)}</td><td>${stockMoveCell(m.before)}</td><td>${stockMoveCell(m.qty)}</td><td>${m.type==='entrada'?'E':'S'}</td><td>${stockMoveCell(m.after)}</td><td>${stockMoveCell(m.user)}</td><td>${reportDateTime(m.at)}</td></tr>`;}).join('')||`<tr><td colspan="10" class="empty rel-alt-390">${all.length?'Nenhuma movimentação com esses filtros.':'Não há registros para mostrar'}</td></tr>`;
  const kinds=[...new Set(all.map(stockMoveKind).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const insMap=new Map();all.forEach(m=>{const k=stockMoveInsumoKey(m);if(insMap.has(k))return;const ins=m.insumoId?(state.insumos||[]).find(i=>i.id===m.insumoId):null;const n=(ins&&ins.name)||m.name||m.insumoName;if(n)insMap.set(k,n);});
  const insOpts=[...insMap.entries()].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'));
  const opt=(v,l,cur)=>`<option value="${h(v)}" ${cur===v?'selected':''}>${h(l)}</option>`;
  document.getElementById('view-relatorios').innerHTML=relMolde({id:'entradas-saidas',recolhida:true,acoes:rmImprimir(),coluna:`${reportPeriodFilterHtml('stockMove','Filtrar Período')}<div class="field"><label for="stockMoveOp">Operação:</label><select id="stockMoveOp">${opt('','Todas',f.op)}${opt('entrada','Entrada',f.op)}${opt('saida','Saída',f.op)}</select></div><div class="field"><label for="stockMoveKind">Movimento:</label><select id="stockMoveKind">${opt('','Todos',f.kind)}${kinds.map(k=>opt(k,k,f.kind)).join('')}</select></div><div class="field"><label for="stockMoveIns">Insumo:</label><select id="stockMoveIns">${opt('','Todos',f.ins)}${insOpts.map(([k,n])=>opt(k,n,f.ins)).join('')}</select></div><button class="op-btn primary rm-aplicar" onclick="applyStockMoveFilter()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button><p class="ranking-note">${list.length} movimentação(ões) no período.</p>`,resultado:`${detStatsHtml([["Movimentações",list.length],["Entradas",list.filter(m=>m.type==="entrada").length],["Saídas",list.filter(m=>m.type==="saida").length]])}<div class="finance-grid"><table><thead><tr><th>Tipo</th><th>Insumo</th><th>Un. Méd.</th><th>Operação</th><th>Est. Anterior</th><th>Qtd.</th><th>E/S</th><th>Est. Final</th><th>Usuário</th><th>Data</th></tr></thead><tbody>${rows}</tbody></table></div>`});
  const fromEl=document.getElementById('stockMoveFrom'),toEl=document.getElementById('stockMoveTo');if(fromEl)fromEl.value=f.from;if(toEl)toEl.value=f.to;
}
/* 16/12/2026 (dono escolheu o visual A, maquete https://claude.ai/artifact/KZqfpo6dmLhmxuzDa1cMzB, "porém com filtro por
   data, período, produto etc"): Estoque do Período substitui a Posição por Data (os filtros dela não faziam nada).
   Para cada item com estoque (insumo; produto controlado = insumo com produtoId): saldo no começo, entradas, saídas e
   saldo no fim do período. Até hoje = saldo atual; De e Até no mesmo dia = saldo daquele dia.
   Conta: saldo no fim = estoque de agora − (entradas − saídas) dos movimentos DEPOIS do Até; saldo no começo = fim −
   (entradas − saídas) do período. Contagem de estoque entra pelos ajustes (entrada/saída) que ela grava; a linha
   resumo 'contagem' não conta. Valor = quantidade × custo atual do item. Exportar Excel = .xlsx com números. */
let estoquePeriodoFiltro=null, estoquePeriodoLinhas=[];
function estoquePeriodoItens(){
  return (state.insumos||[]).filter(i=>i && i.id).map(i=>{
    const p=i.produtoId ? (state.products||[]).find(x=>x.id===i.produtoId) : null;
    return { i, nome:String(i.name||(p&&p.name)||'—'), tipo:i.produtoId?'Produto':'Insumo', cat:i.produtoId?((p&&p.category)||'Sem categoria'):'Insumos', un:i.unit||'un', custo:Number(i.costPerUnit)||0, min:Number(i.minStock)||0 };
  }).sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
}
function estoquePeriodoCalcular(f){
  const r3=v=>Math.round(v*1000)/1000, mov={};
  (state.stockMovements||[]).forEach(m=>{ if(!m || (m.type!=='entrada' && m.type!=='saida')) return; const q=Number(m.qty)||0; if(!q) return;
    const k=stockMoveInsumoKey(m), d=reportDate(m.at), sinal=m.type==='entrada'?1:-1, x=mov[k]||(mov[k]={ent:0,sai:0,depois:0,n:0});
    if(f.to && d>f.to){ x.depois+=sinal*q; return; }
    if(f.from && d<f.from) return;
    if(sinal>0) x.ent+=q; else x.sai+=q; x.n++; });
  const busca=String(f.item||'').trim().toLowerCase();
  return estoquePeriodoItens().map(it=>{
    const x=mov[it.i.id]||{ent:0,sai:0,depois:0,n:0}, fim=r3((Number(it.i.stock)||0)-x.depois), ini=r3(fim-(x.ent-x.sai));
    return { ...it, ini, ent:r3(x.ent), sai:r3(x.sai), fim, n:x.n };
  }).filter(l=>(!f.tipo||l.tipo===f.tipo)&&(!f.cat||l.cat===f.cat)&&(!busca||l.nome.toLowerCase().includes(busca))
    &&(f.sit!=='mov'||l.n>0)&&(f.sit!=='zerado'||l.fim<=0)&&(f.sit!=='minimo'||(l.min>0&&l.fim<l.min)));
}
function aplicarEstoquePeriodo(){
  const v=id=>(document.getElementById(id)||{}).value||'';
  let from=v('estPerDe'), to=v('estPerAte'); if(from&&to&&from>to){ const t=from; from=to; to=t; }
  estoquePeriodoFiltro={ from, to, tipo:v('estPerTipo'), cat:v('estPerCat'), item:v('estPerItem'), sit:v('estPerSit') };
  renderStockPositionReport();
}
function exportarEstoquePeriodo(){
  if(!window.XLSX){ toast('Não foi possível carregar o gerador de planilhas — verifique sua conexão e tente de novo.'); return; }
  const f=estoquePeriodoFiltro||{}, br=d=>d?d.split('-').reverse().join('/'):'';
  const cols=['Item','Tipo','Categoria','Unidade','Saldo inicial','Entradas','Saídas','Saldo final','Custo unitário','Valor inicial','Valor final'];
  const rows=estoquePeriodoLinhas.map(l=>[l.nome,l.tipo,l.cat,l.un,l.ini,l.ent,l.sai,l.fim,l.custo,arredondaCentavos(l.ini*l.custo),arredondaCentavos(l.fim*l.custo)]);
  const ws=XLSX.utils.aoa_to_sheet([['Estoque do período: '+br(f.from)+' a '+br(f.to)],[],cols,...rows]);
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Estoque');
  XLSX.writeFile(wb,'estoque-'+(f.from||'')+'-a-'+(f.to||todayStr())+'.xlsx');
  logAction('Estoque do período exportado em Excel ('+br(f.from)+' a '+br(f.to)+')');
}
function renderStockPositionReport(){
  if(Date.now() - movimentosRelatorioLidos > 60000 && typeof atualizarMovimentosDoServidor==='function'){ // movimentos de todos os aparelhos
    movimentosRelatorioLidos = Date.now();
    atualizarMovimentosDoServidor().then(ok=>{ if(ok && activeView==='relatorios' && ['Estoque do Período','Posição por Data'].includes(activeRibbonAction)) renderStockPositionReport(); });
  }
  const first=new Date(); first.setDate(1);
  const f=estoquePeriodoFiltro||{ from:localDay(first), to:todayStr(), tipo:'', cat:'', item:'', sit:'' };
  const linhas=estoquePeriodoLinhas=estoquePeriodoCalcular(f), todos=estoquePeriodoItens();
  const cats=[...new Set(todos.map(x=>x.cat))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const qf=(v,u)=>{ const n=Number(v)||0; return n.toLocaleString('pt-BR',{ minimumFractionDigits:u==='kg'||u==='l'||u==='L'?3:0, maximumFractionDigits:3 }); };
  const sel=(id,label,opcoes,atual)=>`<label class="field"><span>${h(label)}</span><select id="${id}">${opcoes.map(([v,t])=>`<option value="${h(v)}" ${v===atual?'selected':''}>${h(t)}</option>`).join('')}</select></label>`;
  const soma=k=>arredondaCentavos(linhas.reduce((a,l)=>a+l[k]*l.custo,0));
  const vIni=soma('ini'), vEnt=soma('ent'), vSai=soma('sai'), vFim=soma('fim'), zer=linhas.filter(l=>l.fim<=0).length;
  const br=d=>d?d.split('-').reverse().join('/'):'…';
  const corpo=linhas.map(l=>`<tr><td><b>${h(l.nome)}</b></td><td>${h(l.tipo)}</td><td>${h(l.cat)}</td><td>${h(l.un)}</td><td class="num">${qf(l.ini,l.un)}</td><td class="num est-ent">${qf(l.ent,l.un)}</td><td class="num est-sai">${qf(l.sai,l.un)}</td><td class="num"><b class="${l.fim<=0?'est-zero':''}">${qf(l.fim,l.un)}</b></td><td class="num">${fmt(l.custo)}</td><td class="num">${fmt(l.fim*l.custo)}</td></tr>`).join('')
    || '<tr><td colspan="10" class="empty rel-alt-390">Nenhum item com estes filtros</td></tr>';
  const rodape=linhas.length?`<tfoot><tr><td colspan="4"><b>Total (em R$)</b></td><td class="num"><b>${fmt(vIni)}</b></td><td class="num est-ent"><b>${fmt(vEnt)}</b></td><td class="num est-sai"><b>${fmt(vSai)}</b></td><td class="num"><b>${fmt(vFim)}</b></td><td></td><td class="num"><b>${fmt(vFim)}</b></td></tr></tfoot>`:'';
  document.getElementById('view-relatorios').innerHTML=relMolde({ id:'estoque-periodo', acoes:rmImprimir()+rmExcel('exportarEstoquePeriodo()'),
    coluna:`${rmPeriodoHtml('Período','estPerDe','estPerAte',f.from,f.to)}<p class="sub">Até hoje = saldo atual. De e Até no mesmo dia = saldo daquele dia.</p>
      <label class="field"><span>Produto ou insumo</span><input id="estPerItem" type="search" list="estPerItens" value="${h(f.item||'')}" placeholder="Digite parte do nome" autocomplete="off"><datalist id="estPerItens">${todos.map(x=>`<option value="${h(x.nome)}"></option>`).join('')}</datalist></label>
      ${sel('estPerTipo','Tipo',[['','Todos'],['Produto','Produto'],['Insumo','Insumo']],f.tipo||'')}
      ${sel('estPerCat','Categoria',[['','Todas'],...cats.map(c=>[c,c])],f.cat||'')}
      ${sel('estPerSit','Mostrar',[['','Todos os itens'],['mov','Só os que tiveram movimento'],['zerado','Só zerados ou negativos'],['minimo','Só abaixo do mínimo']],f.sit||'')}
      ${rmPesquisar('aplicarEstoquePeriodo()')}`,
    resultado:`<p class="sub">${br(f.from)} a ${br(f.to)} · ${linhas.length} ${linhas.length===1?'item':'itens'}</p>${detStatsHtml([['Valor no início',fmt(vIni)],['Entradas',fmt(vEnt)],['Saídas',fmt(vSai)],['Valor no fim',fmt(vFim)],['Zerados',zer]])}
      <div class="finance-grid"><table><thead><tr><th>Item</th><th>Tipo</th><th>Categoria</th><th>Un.</th><th class="num">Saldo inicial</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Saldo final</th><th class="num">Custo un.</th><th class="num">Valor final</th></tr></thead><tbody>${corpo}</tbody>${rodape}</table></div>
      <p class="sub">Valores pelo custo atual de cada item. O saldo de dias passados vem das entradas e saídas registradas.</p>` });
}
const REPORT_NOWRAP=/^\s*(-?\s*R\$\s?-?[\d.,]+|\d{2}\/\d{2}\/\d{4}(,?\s+\d{2}:\d{2}(:\d{2})?)?|-?[\d.,]+\s?%|\d{2}:\d{2})\s*$/;
function markReportNowrap(){ const v=document.getElementById('view-relatorios'); if(!v) return; v.querySelectorAll('td').forEach(td=>{ if(!td.children.length && REPORT_NOWRAP.test(td.textContent)) td.classList.add('nowrap'); }); }
function renderRelatorios(){ renderRelatoriosInner(); markReportNowrap(); }
// 06/11: relatório que exige 'relatorios-gerencia' não abre para quem não tem (ex.: o caixa chegava em
// Meu Negócio, o padrão, só por tocar em Relatórios). Cai no primeiro relatório que a pessoa pode ver.
// 05/12: relatórios também ficam em Financeiro › Fiscal e Apps › Delivery; procura em todas as áreas.
function relatorioPermitido(nome){const it=RIBBON_TABS.flatMap(t=>t.groups.flatMap(g=>g.items)).filter(i=>i.action==='openReportView').find(i=>i.actionArg===nome||i.label===nome);return !it||!it.perm||hasPerm(it.perm);}
function primeiroRelatorioPermitido(){const it=(RIBBON_TABS.find(t=>t.id==='relatorios')||{groups:[]}).groups.flatMap(g=>g.items).find(i=>i.action==='openReportView'&&(!i.perm||hasPerm(i.perm))&&!MODULOS_EM_CONSTRUCAO.has(i.label));return it?it.actionArg:'Histórico de Pedidos';}
function renderRelatoriosInner(){
  let report=activeRibbonAction||(hasPerm('relatorios-gerencia')?'Meu Negócio':primeiroRelatorioPermitido());
  if(!relatorioPermitido(report)){report=primeiroRelatorioPermitido();activeRibbonAction=report;}const sales=state.sales.filter(saleCountsAsRevenue);
  if(report==='Meu Negócio'){renderRelatoriosDashboard();return;}
  if(report==='Resumo do Dia'){renderDailySummaryReport();return;}
  if(report==='Movimentações por Usuário'){renderUserActivityReport();return;}
  if(report==='Conta do Cliente'){renderCustomerAccountReport();return;}
  if(report==='Relatório de Vendas'){renderSalesDetailReport();return;}
  if(report==='Vendas dos Garçons'){renderWaiterReport();return;}
  if(report==='Cupons Fiscais'){renderFiscalNotesReport();return;}
  if(report==='Mais Vendidos'){renderBestSellersReport(sales);return;}
  if(report==='Histórico de Pedidos'){renderOrderHistoryReport(sales);return;}
  if(report==='Vendas com divergência'){renderVendasDivergentes(document.getElementById('view-relatorios'));return;}
  if(report==='Histórico de Itens Vendidos'){renderSoldItemsReport(sales);return;}
  if(report==='Ranking de Atendimentos'){renderAttendanceRankingReport();return;}
  if(report==='Relatório dos Caixas'){renderRelatorioCaixas();return;} // 04/12 (dono): gestao/relatorio-caixas.js
  if(report==='Histórico do Caixa'){const rows=state.cashHistory.map(c=>`<tr data-date="${reportDate(c.openedAt)}"><td>${h(c.id)}</td><td>${reportDateTime(c.openedAt)}</td><td>${reportDateTime(c.closedAt)}</td><td>${fmt(c.openingAmount)}</td><td>${c.expectedAmount!=null?fmt(c.expectedAmount):'—'}</td><td>${c.countedAmount!=null?fmt(c.countedAmount):'—'}</td><td>${c.diff!=null?fmt(c.diff):'—'}</td><td>${fmt(Object.values(c.totals||{}).reduce((a,b)=>a+b,0))}</td><td>${c.diarias!=null?fmt(c.diarias):'—'/* revisão final, item 7: fechamento de antes da diária não tem o campo */}</td><td>${h(c.closedBy||'—')}</td><td>Fechado</td><td>${h(resumoPorForma(c))}</td></tr>`).join('');reportShell(report,['Id','Aberto em','Fechado em','Troco inicial','Dinheiro esperado','Dinheiro contado','Diferença','Total vendido (todas as formas)',rotuloPagFuncionario(),'Usuário','Status','Por forma'],rows,{extra:'<div class="field"><label>Últimos registros</label><input type="number" value="30" min="1"></div>'});return;}
  if(report==='Meu Delivery'){renderDeliveryReport(sales);return;}
  if(report==='Recebimentos (Pedidos e Fiado)'){renderReceiptsReport();return;}
  if(report==='Resumo Financeiro'){renderFinancialSummaryReport();return;}
  if(report==='DRE Simplificado'){renderDreReport(sales);return;}
  if(report==='Entradas e Saídas'){renderStockMovementsReport();return;}
  if(report==='Estoque do Período'||report==='Posição por Data'){renderStockPositionReport();return;} // 16/12: Posição por Data virou Estoque do Período
  renderRelatoriosDashboard();
}

/* 04/12 (pedido do dono): "Recebimentos (Pedidos e Fiado): preciso conseguir mudar a forma de pagamento caso tenha
   colocado uma errada". Só administrador (permissão contas).
   - Pedido: troca a forma da parte na venda (taxa e prazo da forma nova). Não troca: parte paga na maquininha
     integrada (a forma veio dela), parte de pagamento parcial (estorne o parcial e lance de novo) e venda com nota
     fiscal autorizada (a nota saiu com a forma antiga).
   - Fiado: estorna o lançamento e lança de novo, mesmo valor e mesma data, na forma certa (o caixa acompanha). */
function podeTrocarForma(){ return hasPerm('contas'); }
let trocaForma = null;
function abrirTrocaForma(saleId, payIdx, memberId, entryId){
  if(!podeTrocarForma()){ toast('Só o administrador troca a forma de pagamento.'); return; }
  let atual = '', valor = 0, titulo = '', formas = [];
  if(saleId){
    const s = state.sales.find(x=>x.id===saleId), p = s && (s.payments||[])[payIdx]; if(!p){ toast('Pagamento não encontrado. Atualize a tela.'); return; }
    if(p.cobrancaId){ toast('Pago na maquininha integrada: a forma veio da maquininha e não pode ser trocada aqui.'); return; }
    if(p.partial){ toast('Pagamento parcial: estorne o parcial na comanda e lance de novo na forma certa.'); return; }
    atual = p.method; valor = Number(p.amount)||0; titulo = (typeLabel(s.type)||'Pedido')+' #'+(s.orderNumber||s.id);
    formas = formasNaVenda().filter(f=>f.tipo!=='fiado');
  } else {
    const m = state.members.find(x=>x.id===memberId), e = m && (m.debtHistory||[]).find(x=>x.id===entryId); if(!e || e.reversed){ toast('Lançamento não encontrado. Atualize a tela.'); return; }
    atual = e.method; valor = Number(e.value)||0; titulo = 'Fiado de '+m.name;
    formas = formasNoFiado().filter(f=>f.tipo!=='fiado' && f.method!=='salario');
  }
  trocaForma = { saleId, payIdx, memberId, entryId };
  openModal('Trocar forma de pagamento', `<div class="crud-modal-body">
    <p class="sub">${h(titulo)} · <b class="mono">${fmt(valor)}</b> · hoje em <b>${h(paymentMethodLabel(atual))}</b></p>
    <div class="field"><label for="trocaFormaSel">Forma certa</label><select id="trocaFormaSel">${formas.filter(f=>f.method!==atual).map(f=>`<option value="${h(f.method)}">${h(f.nome||paymentMethodLabel(f.method))}</option>`).join('')}</select></div>
    ${saleId?'':'<p class="sub">O lançamento é estornado e lançado de novo na forma certa, com o mesmo valor e a mesma data.</p>'}
  </div><div class="crud-modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button type="button" class="btn btn-primary" id="trocaFormaBtn">Trocar</button></div>`);
  document.getElementById('trocaFormaBtn').onclick = salvarTrocaForma;
}
const salvarTrocaForma = singleFlight('salvarTrocaForma', async function(){
  const t = trocaForma, nova = (document.getElementById('trocaFormaSel')||{}).value; if(!t || !nova) return;
  const bt = document.getElementById('trocaFormaBtn'); if(bt) bt.disabled = true;
  try{
    if(t.saleId){
      if(typeof nfceAutorizadaDaComanda==='function'){ let nf = null; try{ nf = await nfceAutorizadaDaComanda(t.saleId); }catch(e){} if(nf){ toast('Este pedido tem nota fiscal autorizada com a forma antiga: cancele a nota antes de trocar.'); return; } }
      const s0 = state.sales.find(x=>x.id===t.saleId);
      if(s0 && s0.cashSessionId && !(state.cashSession && state.cashSession.id===s0.cashSessionId && state.cashSession.status==='open')){
        if(!await askConfirm({ title:'Caixa já fechado', message:'O caixa deste pedido já foi fechado: o fechamento dele passa a mostrar a forma nova. Trocar mesmo assim?', confirmLabel:'Trocar', cancelLabel:'Voltar', danger:false })) return;
      }
      let antes = '';
      const cur = await commitSaleChange(t.saleId, s=>{
        const p = (s.payments||[])[t.payIdx]; if(!p || p.cobrancaId || p.partial) return false;
        antes = p.method;
        const { maquininhaId, maquininhaNome, parcelas, taxaPct, prazoDias, juros, label, tPag, received, change, bandeira, nsu, autorizacao, ...resto } = p;
        const ehDinheiro = (formaPorMetodo(nova)||{}).tipo==='dinheiro';
        s.payments[t.payIdx] = comDadosDaForma({ ...resto, method:nova, ...(ehDinheiro && received!=null ? { received, change } : {}), formaTrocada:{ de:p.method, por:currentUser.name, em:new Date().toISOString() } });
      });
      if(!cur || !antes){ toast('Não deu para trocar: o pagamento mudou em outro aparelho. Atualize a tela.'); return; }
      logAction('Forma de pagamento trocada: '+(typeLabel(cur.type)||'Pedido')+' #'+(cur.orderNumber||cur.id)+' — '+paymentMethodLabel(antes)+' → '+paymentMethodLabel(nova));
    } else {
      const m = state.members.find(x=>x.id===t.memberId), e = m && (m.debtHistory||[]).find(x=>x.id===t.entryId); if(!e || e.reversed){ toast('Lançamento não encontrado.'); return; }
      if(caixaTravadoAqui()){ toast(textoCaixaTravado()); return; }
      if((formaPorMetodo(nova)||{}).tipo==='dinheiro' && !state.cashSession){ toast('Abra o caixa para lançar em dinheiro.'); return; }
      await MembersStore.reverseDebtEntry(m.id, e.id, currentUser.name);
      reverseFiadoPaymentInCash(m, e);
      const novoId = await MembersStore.recordDebtEntry(m.id, 'payment', Number(e.value), { reason:(e.reason||'Pagamento')+' (forma trocada de '+paymentMethodLabel(e.method)+')', info:e.info||'', method:nova, at:e.at, ...taxaDaForma(nova) });
      if(novoId) recordFiadoPaymentInCash(m, Number(e.value), nova, novoId);
      logAction('Forma do fiado trocada: '+m.name+' '+fmt(e.value)+' — '+paymentMethodLabel(e.method)+' → '+paymentMethodLabel(nova));
    }
    closeModal(); toast('Forma de pagamento trocada.'); renderRelatorios();
  }catch(e){ console.error('[trocar forma]', e); toast('Não deu para trocar agora. Confira a internet e tente de novo.', 'erro'); }
  finally{ if(bt) bt.disabled = false; }
});
