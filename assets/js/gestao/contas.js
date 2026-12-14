/* ============ CONTAS A PAGAR / RECEBER ============ */
let contasTab = 'pagar';
let contasVelha = false; // t-esc-editar (14/12/2026): abrir a tela relê as contas do servidor (contasReler)
function openFinancialView(tab){
  contasTab=tab; contasVelha=true;
  activeRibbonAction=tab==='pagar'?'Contas a Pagar':tab==='receber'?'Contas a Receber':'Conta Corrente (Fiado)';
  switchView('contas');
}
// t-esc-editar (14/12/2026): pushContas/contasReler trocam a lista pela do servidor (objetos novos) com o modal aberto.
// Salvar procura a conta pelo id na hora; a referência guardada ao abrir podia já estar fora da lista e a edição sumia.
function contaParaSalvar(id){ const c = (state.contas||[]).find(x=>x && x.id===id); if(!c) toast('Esta conta foi excluída em outro aparelho. Confira a lista.'); return c || null; }
function renderContas(){
  const el = document.getElementById('view-contas');
  if(contasTab!=='fiado' && !hasPerm('contas')) contasTab='fiado'; // caixa com 'receber-fiado' só vê o fiado
  // t-esc-editar (14/12/2026): mostra o que outro aparelho ou o escritório mudou sem F5 (uma leitura ao abrir).
  if(contasVelha && contasTab!=='fiado'){ contasVelha=false; contasReler().then(mudou=>{ if(mudou && activeView==='contas') renderContas(); }); }
  if(contasTab==='fiado'){ renderFiado(el); return; }
  if(contasTab==='pagar'){ renderAccountsPayable(el); return; }
  if(contasTab==='receber'){ renderAccountsReceivable(el); return; }
  const list = state.contas.filter(c=>c.tipo===contasTab);
  const rows = list.length ? list.map(c=>{
    const cat = state.contaCategorias.find(x=>x.id===c.categoriaId);
    const forn = state.fornecedores.find(x=>x.id===c.fornecedorId);
    const paid=Number(c.valorPago)|| (c.pago?Number(c.valor)||0:0);
    return `<tr data-search="${h([c.descricao,cat&&cat.nome,forn&&forn.nome].join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))}"><td>…</td><td>${h(c.lancamento||c.createdAt&&localDay(c.createdAt)||'—')}</td><td>${h(c.vencimento||'—')}</td><td>${h(cat?cat.nome:'—')}</td><td>${h(c.descricao||forn&&forn.nome||'—')}</td><td>${fmt(c.valor)}</td><td>${fmt(paid)}</td><td>${h(c.dataPagamento||'—')}</td><td>${c.pago?'<span class="tag tag-green">Pago</span>':'<span class="tag tag-red">Em aberto</span>'}</td><td><button class="op-mini" onclick="openContaModal(${jsArg(c.id)})">Editar</button>${!c.pago?`<button class="op-mini" onclick="quitarConta(${jsArg(c.id)})">Quitar</button>`:''}<button class="op-mini" onclick="deleteConta(${jsArg(c.id)})">Excluir</button></td></tr>`;
  }).join('') : `<tr><td colspan="10" class="empty">Nenhuma conta ${contasTab==='pagar'?'a pagar':'a receber'} no período.</td></tr>`;
  const title=contasTab==='pagar'?'Contas a Pagar':'Contas a Receber';
  el.innerHTML = `<div class="workspace-gray"><section class="op-window"><header class="op-titlebar"><span>${title}</span><span class="op-controls"><button type="button" onclick="closeOperationalWindow()" aria-label="Fechar" title="Fechar">${ICN.x}</button></span></header><div class="op-toolbar"><div class="op-toolbar-spacer"></div><button class="op-btn" onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.dots}</span> Outros</button><button class="op-btn" disabled title="Use Editar na linha da conta"><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button><button class="op-btn primary" onclick="openContaModal()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo</button></div><div style="display:grid;grid-template-columns:270px 1fr;min-height:510px"><aside style="padding:16px;border-right:1px solid var(--c-border-strong);background:var(--c-surface-2)"><b>Pesquisar ${title}</b><hr><label><input type="radio" checked> ${contasTab==='pagar'?'Período de Vencimento':'Data do Recebimento'}</label>${contasTab==='receber'?'<label style="display:block;margin-top:9px"><input type="radio"> Data do Crédito</label><label style="display:block;margin-top:9px"><input type="radio"> Data de Abertura do Pedido</label>':''}<div class="grid2" style="gap:7px;margin-top:16px"><button class="op-btn">Hoje</button><button class="op-btn">Ontem</button><button class="op-btn">Mês Anterior</button><button class="op-btn">Mês Atual</button></div><div class="field"><label>De</label><input id="accountFrom" type="date"></div><div class="field"><label>Até</label><input id="accountTo" type="date" value="${todayStr()}"></div><button class="op-btn primary" style="width:100%" onclick="filterAccountRows()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button></aside><main><div class="op-tabs"><button class="active">${title} (${list.length})</button></div><div class="op-search" style="margin:10px"><input id="accountSearch" placeholder="Pesquisar aqui..."></div><div class="op-grid"><table style="min-width:1250px"><thead><tr><th></th><th>Data Lançamento</th><th>Vencimento</th><th>Categoria</th><th>Descrição / Fornecedor</th><th>Valor Previsto</th><th>Valor Pago</th><th>Data Pagamento</th><th>Status</th><th>Ações</th></tr></thead><tbody id="accountRows">${rows}</tbody></table></div></main></div><footer class="op-footer"><span>Registros: ${list.length}</span><span>Previsto=${fmt(list.reduce((s,c)=>s+Number(c.valor||0),0))} &nbsp; Pago=${fmt(list.reduce((s,c)=>s+(Number(c.valorPago)||(c.pago?Number(c.valor)||0:0)),0))}</span></footer></section></div>`;
  document.getElementById('accountSearch').oninput=e=>{const q=e.target.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');document.querySelectorAll('#accountRows tr[data-search]').forEach(r=>r.style.display=r.dataset.search.includes(q)?'':'none');};
}
function financePeriodButtons(){return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:18px 38px;padding:18px 16px;border-top:1px solid var(--c-border-strong);border-bottom:1px solid var(--c-border-strong);margin-top:16px"><button class="finance-link" onclick="setFinancePeriod('today')">Hoje</button><button class="finance-link" onclick="setFinancePeriod('yesterday')">Ontem</button><button class="finance-link" onclick="setFinancePeriod('previous')">Mês Anterior</button><button class="finance-link" onclick="setFinancePeriod('current')">Mês Atual</button></div>`;}
function financeDateRange(withTime){return `<div class="field" style="margin-top:17px"><label>De</label><div style="display:grid;grid-template-columns:${withTime?'1fr 132px':'1fr'};gap:7px"><input id="financeFrom" type="date"><input id="financeFromTime" type="time" value="00:00" ${withTime?'':'hidden'}></div></div><div class="field"><label>Até</label><div style="display:grid;grid-template-columns:${withTime?'1fr 132px':'1fr'};gap:7px"><input id="financeTo" type="date" value="${todayStr()}"><input id="financeToTime" type="time" value="23:59" ${withTime?'':'hidden'}></div></div>`;}
function setFinancePeriod(kind){const now=new Date(),to=new Date(now),from=new Date(now);if(kind==='yesterday'){from.setDate(from.getDate()-1);to.setDate(to.getDate()-1);}if(kind==='current')from.setDate(1);if(kind==='previous'){from.setMonth(from.getMonth()-1,1);to.setDate(0);}const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);const a=document.getElementById('financeFrom'),b=document.getElementById('financeTo');if(a)a.value=local(from);if(b)b.value=local(to);}
// UX lote 4 (06/11): clicar numa conta não marcava a linha e o Editar do topo parecia sempre ativo.
function selectAccountRow(id){window.selectedAccountId=id;document.querySelectorAll('[data-acc-row]').forEach(tr=>{tr.classList.toggle('selected',tr.dataset.accRow===id);tr.classList.toggle('ag-sel',tr.dataset.accRow===id);});['accEditBtn','accDelBtn'].forEach(x=>{const b=document.getElementById(x);if(b)b.disabled=false;});} // 04/12: Excluir na barra (pedido do dono)
// 04/12 (pedido do dono): "contas a pagar não está filtrando" — a coluna de Opções de Pesquisa era só desenho (os
// rádios, o período e o De/Até não tinham código). Tela refeita no estilo C escolhido pelo dono entre 4 modelos:
// abas Em aberto / Pagas / Tudo, busca e categoria; em aberto em grupos pelo vencimento (Vencidas, Vence hoje,
// Próximos 7 dias, Mais adiante) e pagas pelo mês do pagamento, cada grupo com o total.
let cpFiltro = { aba:'aberto', q:'', cat:'' };
const CP_MESES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
function cpFiltrar(campo, valor){ cpFiltro[campo] = valor; renderContas(); if(campo==='q'){ const i = document.getElementById('cpBusca'); if(i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } }
function cpDias(d){ return Math.round((new Date(d+'T12:00')-new Date(todayStr()+'T12:00'))/864e5); }
function cpPagar(id){ openContaModal(id); const ck = document.getElementById('payablePaid'); if(ck && !ck.checked){ ck.checked = true; togglePayablePaid(); } }
function cpLinha(c){
  const cat = state.contaCategorias.find(x=>x.id===c.categoriaId), forn = state.fornecedores.find(x=>x.id===c.fornecedorId);
  const dia = c.pago ? (c.dataPagamento||c.vencimento||'') : (c.vencimento||''), d = c.vencimento ? cpDias(c.vencimento) : null;
  const sub = c.pago ? 'Paga '+(c.dataPagamento?c.dataPagamento.slice(8,10)+'/'+c.dataPagamento.slice(5,7):'')+(contaPagaTexto(c)?' · '+contaPagaTexto(c):'')
    : d==null ? 'Sem vencimento' : d<0 ? 'Atrasada '+(-d)+(d===-1?' dia':' dias') : d===0 ? 'Vence hoje' : 'Em '+d+(d===1?' dia':' dias');
  const cor = c.pago ? 'ag-ok' : d!=null && d<0 ? 'ag-ruim' : d===0 ? 'ag-aviso' : 'ag-info-c';
  const valor = c.pago ? (Number(c.valorPago)||Number(c.valor)||0) : Number(c.valor)||0;
  const titulo = forn ? forn.nome : (c.descricao||'—'), detalhe = [forn && c.descricao, cat && cat.nome, c.documento].filter(Boolean).join(' · ');
  return `<div class="ag-row ag-clicavel ${window.selectedAccountId===c.id?'ag-sel':''}" data-acc-row="${h(c.id)}" onclick="selectAccountRow(${jsArg(c.id)})">
    <div class="ag-blk"><b>${dia?dia.slice(8,10):'—'}</b><small>${dia?CP_MESES[+dia.slice(5,7)-1]:''}</small></div>
    <div class="ag-info"><div class="ag-t1">${h(titulo)}</div><div class="ag-t2">${h(detalhe||'—')}</div></div>
    <div class="ag-valor"><b>${fmt(valor)}</b><small class="${cor}">${h(sub)}</small></div>
    ${c.pago ? `<button type="button" class="ag-bt" onclick="event.stopPropagation();openContaModal(${jsArg(c.id)})">Ver</button>` : `<button type="button" class="ag-bt ag-prim" onclick="event.stopPropagation();cpPagar(${jsArg(c.id)})">Pagar</button>`}</div>`;
}
function renderAccountsPayable(el){
  const hoje = todayStr(), q = semAcento(cpFiltro.q).trim().split(/\s+/).filter(Boolean);
  const base = state.contas.filter(c=>c.tipo==='pagar' && (!cpFiltro.cat || c.categoriaId===cpFiltro.cat) && (!q.length || (()=>{
    const cat = state.contaCategorias.find(x=>x.id===c.categoriaId), forn = state.fornecedores.find(x=>x.id===c.fornecedorId);
    const t = semAcento([c.descricao, c.documento, cat&&cat.nome, forn&&forn.nome, String(c.valor||'').replace('.',',')].join(' '));
    return q.every(p=>t.includes(p)); })()));
  const abertas = base.filter(c=>!c.pago), pagas = base.filter(c=>c.pago);
  const ordV = (a,b)=>String(a.vencimento||'9999').localeCompare(String(b.vencimento||'9999'));
  const grupo = (nome, cls, lista, pago)=>lista.length ? `<section class="ag-grupo"><div class="ag-gh"><h2 class="${cls}">${nome}</h2><span class="ag-t2">${lista.length} ${lista.length===1?'conta':'contas'}</span><span class="ag-gtot ${cls}">${fmt(lista.reduce((s,c)=>s+(pago?(Number(c.valorPago)||Number(c.valor)||0):(Number(c.valor)||0)),0))}</span></div><div class="ag-card">${lista.map(cpLinha).join('')}</div></section>` : '';
  let grupos = '';
  if(cpFiltro.aba!=='pagas'){
    const em = f=>abertas.filter(f).sort(ordV);
    grupos += grupo('Vencidas','ag-ruim', em(c=>c.vencimento && c.vencimento<hoje))
      + grupo('Vence hoje','ag-aviso', em(c=>c.vencimento===hoje))
      + grupo('Próximos 7 dias','ag-info-c', em(c=>c.vencimento>hoje && cpDias(c.vencimento)<=7))
      + grupo('Mais adiante','', em(c=>!c.vencimento || cpDias(c.vencimento)>7));
  }
  if(cpFiltro.aba!=='aberto'){
    const meses = [...new Set(pagas.map(c=>String(c.dataPagamento||c.vencimento||'').slice(0,7)))].sort().reverse();
    grupos += meses.map(m=>grupo('Pagas em '+(m?NC_MESES_CP[+m.slice(5,7)-1]+' de '+m.slice(0,4):'data não informada'),'ag-ok', pagas.filter(c=>String(c.dataPagamento||c.vencimento||'').slice(0,7)===m).sort((a,b)=>String(b.dataPagamento||'').localeCompare(String(a.dataPagamento||''))), true)).join('');
  }
  const sel = window.selectedAccountId && base.some(c=>c.id===window.selectedAccountId);
  const abas = [['aberto','Em aberto',abertas.length],['pagas','Pagas',pagas.length],['tudo','Tudo',base.length]].map(([k,t,n])=>`<button type="button" role="tab" aria-selected="${cpFiltro.aba===k}" class="${cpFiltro.aba===k?'on':''}" onclick="cpFiltrar('aba',${jsArg(k)})">${t}<span class="ag-n">${n}</span></button>`).join('');
  const cats = state.contaCategorias.slice().sort((a,b)=>String(a.nome).localeCompare(String(b.nome),'pt-BR')).map(c=>`<option value="${h(c.id)}" ${cpFiltro.cat===c.id?'selected':''}>${h(c.nome)}</option>`).join('');
  const dataTxt = new Date(hoje+'T12:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
  el.innerHTML = `<div class="ag-tela"><div class="ag-topo"><div class="ag-topo-tit"><p class="ag-kicker">${h(dataTxt.charAt(0).toUpperCase()+dataTxt.slice(1))}</p></div>
    <div class="ag-acoes ag-menu-pai"><button type="button" class="op-btn" onclick="toggleFinanceOptions(this)"><span class="b-ic" aria-hidden="true">${ICN.dots}</span> Opções</button><button type="button" class="op-btn" id="accDelBtn" onclick="window.selectedAccountId?deleteConta(window.selectedAccountId):toast('Toque numa conta para excluir.')" ${sel?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.trash}</span> Excluir</button><button type="button" class="op-btn" id="accEditBtn" onclick="window.selectedAccountId?openContaModal(window.selectedAccountId):toast('Toque numa conta para editar.')" ${sel?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button><button type="button" class="op-btn primary" onclick="openContaModal()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Nova conta</button></div></div>
    <div class="ag-barra"><div class="ag-seg" role="tablist" aria-label="Situação">${abas}</div></div>
    <div class="ag-barra"><input id="cpBusca" class="ag-busca" type="search" value="${h(cpFiltro.q)}" placeholder="Fornecedor, descrição, categoria ou valor…" aria-label="Pesquisar contas" oninput="cpFiltrar('q',this.value)"><select aria-label="Categoria" onchange="cpFiltrar('cat',this.value)"><option value="">Todas as categorias</option>${cats}</select></div>
    ${grupos || `<div class="ag-card"><p class="ag-vazio">${base.length||cpFiltro.q||cpFiltro.cat?'Nenhuma conta com esses filtros.':'Nenhuma conta a pagar. Use "Nova conta" para lançar a primeira.'}</p></div>`}</div>`;
}
const NC_MESES_CP = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
// 08/12 (estilo C aos poucos): Contas a Receber era uma tabela de 14 colunas com filtros sem efeito. Refeita no
// visual A escolhido pelo dono: agenda do crédito. Cada venda fechada vira crédito agrupado pelo dia em que o
// dinheiro cai (dia do pagamento + prazo gravado no pagamento), pela forma e pela maquininha; receita lançada à mão
// entra sozinha, pela Data do Crédito. Abas Para cair / Já caiu / Tudo, resumo no topo e grupos com total.
let crFiltro = { aba:'cair', q:'', forma:'', maq:'' };
function crFiltrar(campo, valor){ crFiltro[campo] = valor; renderContas(); if(campo==='q'){ const i = document.getElementById('crBusca'); if(i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } }
function crDataBR(d){ return d ? d.slice(8,10)+'/'+d.slice(5,7) : ''; }
function crCreditos(){
  const mapa = {}, lista = [];
  (state.sales||[]).forEach(s=>{
    if(!saleCountsAsRevenue(s)) return;
    (s.payments||[]).forEach(p=>{
      const m = normalizarMetodo(p.method), valor = Math.round((Number(p.amount)||0)*100)/100;
      if(p.reversed || valor<=0 || !m || m==='fiado' || m==='salario') return;
      const at = p.at || s.closedAt || s.openedAt, dia = localDay(at);
      if(!dia) return;
      const cai = dataPrevista(at, p.prazoDias) || dia, maq = p.maquininhaNome ? String(p.maquininhaNome) : '';
      const k = cai+'|'+m+'|'+maq+'|'+dia;
      const c = mapa[k] || (mapa[k] = { id:'v:'+k, manual:false, cai, dia, method:m, forma:methodLabel(m), maq, n:0, bruto:0, taxa:0, liquido:0, taxaPct:Number(p.taxaPct)||0, pagamentos:[] });
      const x = liquidoDoPagamento(p);
      c.n++; c.bruto += valor; c.taxa += x.taxa; c.liquido += x.liquido;
      c.pagamentos.push({ pedido:s.orderNumber||'', hora:new Date(at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}), at, valor });
    });
  });
  Object.values(mapa).forEach(c=>{ c.bruto = arredondaCentavos(c.bruto); c.taxa = arredondaCentavos(c.taxa); c.liquido = arredondaCentavos(c.liquido); lista.push(c); });
  state.contas.filter(c=>c.tipo==='receber').forEach(c=>{
    const bruto = Number(c.valor)||0, liquido = Number(c.valorLiquido ?? c.valor)||0;
    lista.push({ id:c.id, manual:true, conta:c, cai:c.dataCredito||c.dataPagamento||c.vencimento||'', dia:c.dataPagamento||'', method:c.formaPagamento||'', forma:c.formaPagamento||'', maq:c.operadora||'', n:1, bruto, taxa:arredondaCentavos(bruto-liquido), liquido, taxaPct:Number(c.taxa)||0, recebido:!!c.recebidoEm, pagamentos:[] });
  });
  return lista;
}
function crJaCaiu(c, hoje){ return c.cai < hoje || (c.manual && c.recebido); }
function crTitulo(c){ return c.manual ? (c.conta.descricao || c.conta.receivableType || 'Outras receitas') : c.forma+(c.maq?' · '+c.maq:'')+' · vendas de '+crDataBR(c.dia); }
function crSub(c){
  if(c.manual) return [c.conta.receivableType||'Outras receitas', 'lançamento manual', c.forma].filter(Boolean).join(' · ');
  const partes = [c.n+(c.n===1?' pagamento':' pagamentos')];
  if(c.taxa>0) partes.push('bruto '+fmt(c.bruto), 'taxa '+String(c.taxaPct).replace('.',',')+'% ('+fmt(c.taxa)+')'); else partes.push('sem taxa');
  return partes.join(' · ');
}
function crLinha(c, hoje){
  const d = cpDias(c.cai), caiu = crJaCaiu(c, hoje);
  const sit = caiu ? 'Recebido' : d===0 ? 'Cai hoje' : 'Em '+d+(d===1?' dia':' dias'), cor = caiu ? 'ag-ok' : d===0 ? 'ag-aviso' : 'ag-info-c';
  const bt = c.manual && !caiu ? `<button type="button" class="ag-bt ag-prim" onclick="event.stopPropagation();crRecebi(${jsArg(c.id)})">Recebi</button>`
    : `<button type="button" class="ag-bt" onclick="event.stopPropagation();crDetalhe(${jsArg(c.id)})">${caiu?'Ver':'Conferir'}</button>`;
  const sel = c.manual ? ` ag-clicavel${window.selectedAccountId===c.id?' ag-sel':''}" data-acc-row="${h(c.id)}" onclick="selectAccountRow(${jsArg(c.id)})` : '';
  return `<div class="ag-row${sel}"><div class="ag-blk"><b>${h(c.cai.slice(8,10))}</b><small>${h(CP_MESES[+c.cai.slice(5,7)-1]||'')}</small></div><div class="ag-info"><div class="ag-t1">${h(crTitulo(c))}</div><div class="ag-t2">${h(crSub(c))}</div></div><div class="ag-valor"><b>${fmt(c.liquido)}</b><small class="${cor}">${sit}</small></div>${bt}</div>`;
}
function crFiltradas(){
  const q = semAcento(crFiltro.q).trim().split(/\s+/).filter(Boolean);
  return crCreditos().filter(c=>c.cai && (!crFiltro.forma || c.method===crFiltro.forma) && (!crFiltro.maq || c.maq===crFiltro.maq) && (!q.length || (()=>{
    const t = semAcento([crTitulo(c), crSub(c), c.maq, String(c.liquido.toFixed(2)).replace('.',','), String(c.bruto.toFixed(2)).replace('.',','), ...c.pagamentos.map(p=>p.pedido)].join(' '));
    return q.every(p=>t.includes(p)); })()));
}
function renderAccountsReceivable(el){
  const hoje = todayStr(), mes = hoje.slice(0,7), todas = crCreditos().filter(c=>c.cai), base = crFiltradas();
  const soma = (l,k)=>arredondaCentavos(l.reduce((s,c)=>s+c[k],0));
  const cair = base.filter(c=>!crJaCaiu(c,hoje)), caiu = base.filter(c=>crJaCaiu(c,hoje));
  const ordC = (a,b)=>a.cai.localeCompare(b.cai) || a.forma.localeCompare(b.forma,'pt-BR');
  const grupo = (nome, cls, lista)=>lista.length ? `<section class="ag-grupo"><div class="ag-gh"><h2 class="${cls}">${h(nome)}</h2><span class="ag-t2">${lista.length} ${lista.length===1?'crédito':'créditos'}</span><span class="ag-gtot ${cls}">${fmt(soma(lista,'liquido'))}</span></div><div class="ag-card">${lista.map(c=>crLinha(c,hoje)).join('')}</div></section>` : '';
  let grupos = '';
  if(crFiltro.aba!=='caiu'){
    const em = f=>cair.filter(f).sort(ordC);
    grupos += grupo('Cai hoje','ag-aviso', em(c=>cpDias(c.cai)<=0)) + grupo('Próximos 7 dias','ag-info-c', em(c=>cpDias(c.cai)>0 && cpDias(c.cai)<=7)) + grupo('Mais adiante','', em(c=>cpDias(c.cai)>7));
  }
  if(crFiltro.aba!=='cair'){
    const meses = [...new Set(caiu.map(c=>c.cai.slice(0,7)))].sort().reverse();
    grupos += meses.map(m=>grupo('Já caiu em '+NC_MESES_CP[+m.slice(5,7)-1]+(m.slice(0,4)===hoje.slice(0,4)?'':' de '+m.slice(0,4)),'ag-ok', caiu.filter(c=>c.cai.slice(0,7)===m).sort((a,b)=>-ordC(a,b)))).join('');
  }
  const tCai = todas.filter(c=>!crJaCaiu(c,hoje)), tCaiu = todas.filter(c=>crJaCaiu(c,hoje) && c.cai.slice(0,7)===mes);
  const resumo = `<div class="ag-card ag-resumo"><div><span class="ag-t2">Cai hoje</span><b class="ag-aviso">${fmt(soma(tCai.filter(c=>cpDias(c.cai)<=0),'liquido'))}</b></div><div><span class="ag-t2">Próximos 7 dias</span><b class="ag-info-c">${fmt(soma(tCai.filter(c=>cpDias(c.cai)>0 && cpDias(c.cai)<=7),'liquido'))}</b></div><div><span class="ag-t2">Já caiu em ${NC_MESES_CP[+mes.slice(5,7)-1]}</span><b class="ag-ok">${fmt(soma(tCaiu,'liquido'))}</b></div><div><span class="ag-t2">Taxas no mês</span><b>${fmt(soma(todas.filter(c=>c.cai.slice(0,7)===mes),'taxa'))}</b></div></div>`;
  const sel = window.selectedAccountId && todas.some(c=>c.manual && c.id===window.selectedAccountId);
  const abas = [['cair','Para cair',cair.length],['caiu','Já caiu',caiu.length],['tudo','Tudo',base.length]].map(([k,t,n])=>`<button type="button" role="tab" aria-selected="${crFiltro.aba===k}" class="${crFiltro.aba===k?'on':''}" onclick="crFiltrar('aba',${jsArg(k)})">${t}<span class="ag-n">${n}</span></button>`).join('');
  const formas = [...new Map(todas.map(c=>[c.method,c.forma])).entries()].filter(([m])=>m).sort((a,b)=>String(a[1]).localeCompare(String(b[1]),'pt-BR')).map(([m,t])=>`<option value="${h(m)}" ${crFiltro.forma===m?'selected':''}>${h(t)}</option>`).join('');
  const maqs = [...new Set(todas.filter(c=>!c.manual && c.maq).map(c=>c.maq))].sort((a,b)=>a.localeCompare(b,'pt-BR')).map(m=>`<option value="${h(m)}" ${crFiltro.maq===m?'selected':''}>${h(m)}</option>`).join('');
  const dataTxt = new Date(hoje+'T12:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
  el.innerHTML = `<div class="ag-tela"><div class="ag-topo"><div class="ag-topo-tit"><p class="ag-kicker">${h(dataTxt.charAt(0).toUpperCase()+dataTxt.slice(1))}</p></div>
    <div class="ag-acoes ag-menu-pai"><button type="button" class="op-btn" onclick="toggleFinanceOptions(this)"><span class="b-ic" aria-hidden="true">${ICN.dots}</span> Opções</button><button type="button" class="op-btn" id="accEditBtn" onclick="window.selectedAccountId?openContaModal(window.selectedAccountId):toast('Toque numa receita lançada para editar.')" ${sel?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button><button type="button" class="op-btn primary" onclick="openContaModal()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Lançar receita</button></div></div>
    ${resumo}
    <div class="ag-barra"><div class="ag-seg" role="tablist" aria-label="Situação">${abas}</div></div>
    <div class="ag-barra"><input id="crBusca" class="ag-busca" type="search" value="${h(crFiltro.q)}" placeholder="Forma, maquininha, pedido ou valor…" aria-label="Pesquisar recebimentos" oninput="crFiltrar('q',this.value)"><select aria-label="Forma" onchange="crFiltrar('forma',this.value)"><option value="">Todas as formas</option>${formas}</select>${maqs?`<select aria-label="Maquininha" onchange="crFiltrar('maq',this.value)"><option value="">Todas as maquininhas</option>${maqs}</select>`:''}</div>
    ${grupos || `<div class="ag-card"><p class="ag-vazio">${todas.length?'Nenhum recebimento com esses filtros.':'Nenhum recebimento ainda. As vendas fechadas aparecem aqui sozinhas; use "Lançar receita" para outras entradas.'}</p></div>`}</div>`;
}
// Receita lançada à mão: "Recebi" marca a data em que o dinheiro caiu (hoje) e ela passa para "Já caiu".
function crRecebi(id){
  const c = state.contas.find(x=>x.id===id && x.tipo==='receber'); if(!c) return;
  c.recebidoEm = todayStr(); c.dataCredito = todayStr();
  save('contas'); renderAll(); toast('Receita marcada como recebida.');
}
// Conferir/Ver: os pagamentos do crédito; o administrador pode abrir a Conferência de pagamentos já filtrada.
function crDetalhe(id){
  const c = crCreditos().find(x=>x.id===id); if(!c) return;
  if(c.manual){ openContaModal(id); return; }
  const pags = c.pagamentos.slice().sort((a,b)=>new Date(b.at)-new Date(a.at));
  const podeConf = hasPerm('conferir-pagamentos') && typeof isAdminUser==='function' && isAdminUser() && conferenciaConfere(c.method);
  openModal(c.forma+(c.maq?' · '+c.maq:''), `<div class="ag-tela cr-detalhe"><p class="ag-t2">Vendas de ${h(crDataBR(c.dia))} · cai em ${h(crDataBR(c.cai))}</p>
    <div class="ag-card ag-resumo"><div><span class="ag-t2">Bruto</span><b>${fmt(c.bruto)}</b></div><div><span class="ag-t2">Taxa${c.taxaPct?' '+h(String(c.taxaPct).replace('.',','))+'%':''}</span><b class="ag-ruim">${c.taxa>0?'− ':''}${fmt(c.taxa)}</b></div><div><span class="ag-t2">Líquido</span><b class="ag-ok">${fmt(c.liquido)}</b></div></div>
    <div class="ag-card">${pags.map(p=>`<div class="ag-row"><div class="ag-info"><div class="ag-t1">${p.pedido?'Pedido '+h(p.pedido):'Pedido'}</div><div class="ag-t2">${h(p.hora)}</div></div><div class="ag-valor"><b>${fmt(p.valor)}</b></div></div>`).join('')}</div></div>
    <div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button>${podeConf?`<button class="consumer-save" onclick="crAbrirConferencia(${jsArg(c.method)},${jsArg(c.dia)})"><span class="b-ic" aria-hidden="true">${ICN.listCheck}</span> Abrir na Conferência</button>`:''}</div>`);
}
function crAbrirConferencia(method, dia){ closeModal(); confEstado.de = dia; confEstado.ate = dia; confEstado.forma = method; confEstado.selecao = new Set(); confEstado.erro = ''; switchView('conferencia'); }
function toggleFinanceOptions(button){let menu=button.parentElement.querySelector('.finance-options-menu');if(menu){menu.remove();return;}menu=document.createElement('div');menu.className='finance-options-menu';menu.innerHTML='<button onclick="window.print()"><span class="b-ic" aria-hidden="true">'+ICN.printer+'</span> Imprimir</button><button onclick="renderAll()"><span class="b-ic" aria-hidden="true">'+ICN.refresh+'</span> Atualizar</button><button onclick="exportCurrentFinanceCsv()"><span class="b-ic" aria-hidden="true">'+ICN.download+'</span> Exportar CSV</button>';button.parentElement.appendChild(menu);}
function exportCurrentFinanceCsv(){const active=activeView==='fornecedores'?'fornecedores':activeView==='contascategorias'?'categorias':contasTab==='receber'?'contas-receber':contasTab==='fiado'?'fiado':'contas-pagar';let rows,name;if(active==='fornecedores'){name='fornecedores.csv';rows=[['Nome Fantasia','Razão Social','Documento','Telefone','E-mail'],...state.fornecedores.map(f=>[f.nome,f.razaoSocial||'',f.documento||'',f.telefone||'',f.email||''])];}else if(active==='categorias'){name='categorias-contas.csv';rows=[['Categoria','Categoria Principal','Grupo DRE'],...state.contaCategorias.map(c=>[c.nome,state.contaCategorias.find(p=>p.id===c.parentId)?.nome||'',c.grupoDre||''])];}else if(active==='fiado'){name='conta-corrente-clientes.csv';rows=[['Cliente','Cota','Saldo','Limite','Situação'],...state.members.map(m=>[m.name,m.code||'',Number(m.debt)||0,Number(m.creditLimit)||0,Number(m.debt)>0?'Devedor':Number(m.debt)<0?'Crédito':'Regular'])];}else if(active==='contas-receber'){name='contas-receber.csv';rows=[['Cai em','Vendas de','Descrição','Forma','Maquininha','Pagamentos','Bruto','Taxa','Líquido','Situação'],...crFiltradas().map(c=>[c.cai,c.dia,crTitulo(c),c.forma,c.maq,c.n,c.bruto,c.taxa,c.liquido,crJaCaiu(c,todayStr())?'Recebido':'A cair'])];}else{const tipo=active==='contas-receber'?'receber':'pagar',list=state.contas.filter(c=>c.tipo===tipo);name=tipo==='receber'?'contas-receber.csv':'contas-pagar.csv';rows=[['Lançamento','Vencimento','Descrição','Valor','Valor Pago','Pagamento','Status'],...list.map(c=>[c.lancamento||'',c.vencimento||'',c.descricao||'',Number(c.valor)||0,Number(c.valorPago)||0,c.dataPagamento||'',c.pago?'Pago':'Pendente'])];}downloadCsvFile(name,rows);logAction('Exportação financeira: '+name);document.querySelectorAll('.finance-options-menu').forEach(x=>x.remove());}
function filterAccountRows(){const from=document.getElementById('accountFrom').value,to=document.getElementById('accountTo').value;document.querySelectorAll('#accountRows tr').forEach(r=>{const date=r.cells&&r.cells[2]?r.cells[2].textContent:'';r.style.display=(!from||date>=from)&&(!to||date<=to)?'':'none';});}
function openContaModal(id){
  if(contasTab==='pagar'){openPayableAccountModal(id);return;}
  if(contasTab==='receber'){openReceivableAccountModal(id);return;}
  const item=id?state.contas.find(c=>c.id===id):null;
  const catOptions = state.contaCategorias.map(c=>`<option value="${c.id}">${h(c.nome)}</option>`).join('');
  const fornOptions = state.fornecedores.map(f=>`<option value="${f.id}">${h(f.nome)}</option>`).join('');
  openModal((item?'Editar':'Nova')+' conta a '+(contasTab==='pagar'?'pagar':'receber'), `
    <div class="record-tabs"><button class="active">Principal</button><button>Observações</button></div><div class="field"><label>Descrição</label><input id="ctDesc" value="${h(item&&item.descricao||'')}"></div>
    <div class="row">
      <div class="field"><label>Categoria</label><select id="ctCat"><option value="">—</option>${catOptions}</select></div><div class="field"><label>${contasTab==='pagar'?'Fornecedor':'Cliente / Origem'}</label><select id="ctForn"><option value="">—</option>${fornOptions}</select></div>
    </div>
    <div class="row"><div class="field"><label>Data do Lançamento</label><input id="ctLanc" type="date" value="${h(item&&item.lancamento||todayStr())}"></div><div class="field"><label>Vencimento</label><input id="ctVenc" type="date" value="${h(item&&item.vencimento||todayStr())}"></div></div>
    <div class="row"><div class="field"><label>Valor Previsto</label><input id="ctValor" type="number" step="0.01" value="${Number(item&&item.valor||0)}"></div><div class="field"><label>Documento</label><input id="ctDoc" value="${h(item&&item.documento||'')}"></div></div>
    <div class="field"><label>Observações</label><textarea id="ctObs">${h(item&&item.observacoes||'')}</textarea></div>
    <button class="btn btn-primary btn-block" id="ctSaveBtn">Salvar</button>`);
  if(item){document.getElementById('ctCat').value=item.categoriaId||'';document.getElementById('ctForn').value=item.fornecedorId||'';}
  document.getElementById('ctSaveBtn').onclick = ()=>{
    const descricao = document.getElementById('ctDesc').value.trim();
    const valor = parseFloat(document.getElementById('ctValor').value);
    const vencimento = document.getElementById('ctVenc').value;
    if(!descricao || isNaN(valor) || !vencimento){ toast('Preencha descrição, valor e vencimento.'); return; }
    const data={tipo:contasTab,descricao,categoriaId:document.getElementById('ctCat').value||null,fornecedorId:document.getElementById('ctForn').value||null,valor,vencimento,lancamento:document.getElementById('ctLanc').value,documento:document.getElementById('ctDoc').value.trim(),observacoes:document.getElementById('ctObs').value.trim()};
    if(item){const atual=contaParaSalvar(item.id);if(!atual){closeModal();renderAll();return;}Object.assign(atual,data);}else state.contas.push({id:uid(),...data,pago:false,createdAt:new Date().toISOString()});
    save('contas'); closeModal(); renderAll(); toast('Conta cadastrada.');
  };
}
function openReceivableAccountModal(id){const item=id?state.contas.find(c=>c.id===id):null;const fixosContas=['Dinheiro','Cartão de Crédito','Cartão de Débito','Cheque','Pix'],methods=[...fixosContas,...nomesDeFormasCriadas(fixosContas)],operators=[...(state.cardBrands||[]).map(b=>b.nome),'Visa','Mastercard','American Express','Elo','Hipercard'];const now=new Date(),local=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);openModal('Conta a Receber',`<div class="receivable-form"><div class="field"><label>Tipo:</label><select id="receiveType"><option ${!item||item.receivableType==='Outras Receitas'?'selected':''}>Outras Receitas</option><option ${item&&item.receivableType==='Venda'?'selected':''}>Venda</option><option ${item&&item.receivableType==='Crédito de Cartão'?'selected':''}>Crédito de Cartão</option><option ${item&&item.receivableType==='Crédito de Pix'?'selected':''}>Crédito de Pix</option></select></div><div class="field"><label>Valor:</label><input id="receiveValue" type="number" min="0.01" step="0.01" value="${Number(item&&item.valor||0)}"></div><div class="field"><label>Forma Pagamento:</label><select id="receiveMethod"><option value=""></option>${methods.map(m=>`<option ${item&&item.formaPagamento===m?'selected':''}>${h(m)}</option>`).join('')}</select></div><div class="field"><label>Data do Crédito:</label><input id="receiveCreditDate" type="date" value="${h(item&&item.dataCredito||todayStr())}"></div><div class="field"><label>Data do Pagamento:</label><input id="receivePaymentDate" type="datetime-local" value="${h(item&&item.dataPagamentoLocal||local)}"></div><div class="field"><label>Operadora:</label><select id="receiveOperator"><option value=""></option>${operators.map(o=>`<option ${item&&item.operadora===o?'selected':''}>${h(o)}</option>`).join('')}</select></div><div class="field"><label>% Taxa:</label><input id="receiveFee" type="number" min="0" max="100" step="0.01" value="${Number(item&&item.taxa||0)}"></div><div class="field span2"><label>Observação:</label><textarea id="receiveNote">${h(item&&item.observacoes||'')}</textarea></div></div><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button><button class="consumer-save" id="receiveSave"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div>`);document.querySelector('#modalRoot .modal').classList.add('finance-record-modal','receivable-record-modal');document.getElementById('receiveSave').onclick=()=>{const valor=parseFloat(document.getElementById('receiveValue').value),formaPagamento=document.getElementById('receiveMethod').value,dataCredito=document.getElementById('receiveCreditDate').value,dataPagamentoLocal=document.getElementById('receivePaymentDate').value,taxa=parseFloat(document.getElementById('receiveFee').value)||0;if(!Number.isFinite(valor)||valor<=0||!formaPagamento||!dataCredito||!dataPagamentoLocal){toast('Informe valor, forma de pagamento e datas.');return;}const data={tipo:'receber',receivableType:document.getElementById('receiveType').value,descricao:document.getElementById('receiveNote').value.trim()||'Outras Receitas',valor,formaPagamento,dataCredito,dataPagamentoLocal,dataPagamento:dataPagamentoLocal.slice(0,10),operadora:document.getElementById('receiveOperator').value,taxa,valorLiquido:valor*(1-taxa/100),observacoes:document.getElementById('receiveNote').value.trim(),vencimento:dataCredito,lancamento:todayStr(),pago:true,valorPago:valor*(1-taxa/100)};if(item){const atual=contaParaSalvar(item.id);if(!atual){closeModal();renderAll();return;}Object.assign(atual,data);}else state.contas.push({id:uid(),...data,createdAt:new Date().toISOString()});save('contas');closeModal();renderAll();toast('Conta a receber salva.');};}
function openPayableAccountModal(id){const item=id?state.contas.find(c=>c.id===id):null,catOptions=state.contaCategorias.map(c=>`<option value="${c.id}" ${item&&item.categoriaId===c.id?'selected':''}>${h(c.nome)}</option>`).join(''),fornOptions=state.fornecedores.map(f=>`<option value="${f.id}" ${item&&item.fornecedorId===f.id?'selected':''}>${h(f.nome)}</option>`).join(''),frequencies=['Semanal','Quinzenal','Mensal','Bimestral','Trimestral','Semestral','Anual'];openModal(item?'Editar Conta a Pagar':'Nova Conta a Pagar',`<div class="payable-record"><section class="payable-section"><h4>Dados Principais</h4><div class="payable-main-grid"><div class="field"><label>Categoria:</label><div class="inline-create"><select id="payableCategory"><option value=""></option>${catOptions}</select><button type="button" onclick="openAccountCategoryModal()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo</button></div></div><div class="field payable-date"><label>Vencimento:</label><input id="payableDue" type="date" value="${h(item&&item.vencimento||todayStr())}"></div><div class="field"><label>Fornecedor:</label><div class="inline-create"><select id="payableSupplier"><option value=""></option>${fornOptions}</select><button type="button" onclick="openSupplierModal()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo</button></div></div><div class="field payable-value"><label>Valor:</label><input id="payableValue" type="number" min="0.01" step="0.01" value="${Number(item&&item.valor||0)}"></div><div class="field payable-description"><label>Descrição:</label><input id="payableDescription" value="${h(item&&item.descricao||'')}" placeholder="Exemplo: Conta de água Jan/2018; NF Compra 10001; etc."></div><label class="payable-keep"><input id="payableKeep" type="checkbox"> Manter os campos Categoria e Fornecedor ao clicar em 'Salvar e Novo'</label></div></section><section class="payable-section repeat-section"><b>Repetir esta conta</b><div class="field"><label>Num. de Repetições:</label><input id="payableRepeats" type="number" min="1" max="120" value="1"></div><div class="field"><label>Frequência:</label><select id="payableFrequency">${frequencies.map(f=>`<option ${f==='Mensal'?'selected':''}>${f}</option>`).join('')}</select></div><button type="button" onclick="previewAccountRepetitions()">Criar Repetições</button><button type="button" onclick="document.getElementById('payableRepeats').value=1">Cancelar</button></section><section class="payable-section paid-section"><label class="paid-toggle"><input id="payablePaid" type="checkbox" ${item&&item.pago?'checked':''} onchange="togglePayablePaid()"> Conta Paga</label><div class="paid-grid"><div class="field"><label>Pago em:</label><input id="payablePaidAt" type="date" value="${h(item&&item.dataPagamento||todayStr())}"></div><div class="field"><label>(-) Descontos:</label><input id="payableDiscount" type="number" min="0" step="0.01" value="${Number(item&&item.desconto||0)}"></div><div class="field"><label>(+) Juros/Multa:</label><input id="payableInterest" type="number" min="0" step="0.01" value="${Number(item&&item.juros||0)}"></div><div class="field"><label>(=) Valor Pago:</label><input id="payablePaidValue" type="number" min="0" step="0.01" value="${Number(item&&item.valorPago||0)}"></div><div class="field"><label for="payableMethod">Forma de pagamento:</label><select id="payableMethod">${contaPagaFormasHtml(item&&item.formaPagamento||'')}</select></div><div class="field"><label for="payableOrigin">Conta:</label><select id="payableOrigin">${contaPagaContasHtml(item&&item.contaOrigem||'')}</select></div>${contaPagaSemContasHtml()}</div></section><div class="consumer-modal-actions payable-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button><span></span><button class="consumer-save" onclick="savePayableAccount(${jsArg(id||'')},true)">Salvar e Novo</button><button class="consumer-save" onclick="savePayableAccount(${jsArg(id||'')},false)"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div></div>`);document.querySelector('#modalRoot .modal').classList.add('finance-record-modal','payable-record-modal');togglePayablePaid();}
// 02/12 (pedido do dono): como e de onde a conta foi paga. A conta de origem é texto livre, com as já usadas como sugestão.
function contaPagaFormas(){ const fixos=['Dinheiro','Pix','Cartão de Débito','Cartão de Crédito','Boleto','Transferência','Cheque']; return [...fixos, ...nomesDeFormasCriadas(fixos)]; }
function contaPagaFormasHtml(sel){ const lista=contaPagaFormas(); if(sel && !lista.includes(sel)) lista.push(sel); return '<option value=""></option>'+lista.map(f=>`<option ${f===sel?'selected':''}>${h(f)}</option>`).join(''); }
// 03/12 (pedido do dono): a conta de onde sai o pagamento vem do cadastro Financeiro › Contas Bancárias (era texto livre).
// Conta antiga digitada à mão que não está no cadastro continua na lista dela, para não sumir ao editar.
function contaPagaContas(){ return [...new Set((state.contasBancarias||[]).map(c=>String(c.nome||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')); }
function contaPagaContasHtml(sel){ const lista=contaPagaContas(); sel=String(sel||'').trim(); if(sel && !lista.includes(sel)) lista.push(sel); return `<option value="">${lista.length?'Escolha':'Nenhuma cadastrada'}</option>`+lista.map(c=>`<option ${c===sel?'selected':''}>${h(c)}</option>`).join(''); }
function contaPagaSemContasHtml(){ return contaPagaContas().length ? '' : `<p class="sub conta-paga-aviso">Cadastre as contas (Itaú, Sicoob, Cofre…) em Financeiro › Contas Bancárias.</p>`; }
function contaPagaTexto(c){ return c && c.pago ? [c.formaPagamento, c.contaOrigem].filter(Boolean).join(' · ') : ''; }
function togglePayablePaid(){const enabled=document.getElementById('payablePaid')&&document.getElementById('payablePaid').checked;document.querySelectorAll('.paid-grid input,.paid-grid select').forEach(x=>{ if(x.id!=='payableMethod'&&x.id!=='payableOrigin') x.disabled=!enabled; }); /* 03/12: forma e conta valem também para a conta ainda não paga (previstas) */if(enabled){const value=Number(document.getElementById('payableValue').value)||0,discount=Number(document.getElementById('payableDiscount').value)||0,interest=Number(document.getElementById('payableInterest').value)||0,paid=document.getElementById('payablePaidValue');if(!Number(paid.value))paid.value=Math.max(0,value-discount+interest).toFixed(2);}}
function previewAccountRepetitions(){const n=Math.max(1,parseInt(document.getElementById('payableRepeats').value,10)||1);toast(n+' parcela(s) serão criadas ao salvar.');}
function addMonthsToDate(date,months){const d=new Date(date+'T12:00:00');d.setMonth(d.getMonth()+months);return d.toISOString().slice(0,10);}
function savePayableAccount(id,saveAndNew){const item=id?state.contas.find(c=>c.id===id):null,descricao=document.getElementById('payableDescription').value.trim(),valor=parseFloat(document.getElementById('payableValue').value),vencimento=document.getElementById('payableDue').value,categoriaId=document.getElementById('payableCategory').value||null,fornecedorId=document.getElementById('payableSupplier').value||null;if(!categoriaId||!descricao||!Number.isFinite(valor)||valor<=0||!vencimento){toast('Informe categoria, descrição, vencimento e valor.');return;}const pago=document.getElementById('payablePaid').checked,base={tipo:'pagar',descricao,valor,vencimento,categoriaId,fornecedorId,lancamento:todayStr(),pago,dataPagamento:pago?document.getElementById('payablePaidAt').value:'',desconto:pago?(parseFloat(document.getElementById('payableDiscount').value)||0):0,juros:pago?(parseFloat(document.getElementById('payableInterest').value)||0):0,valorPago:pago?(parseFloat(document.getElementById('payablePaidValue').value)||0):0,formaPagamento:document.getElementById('payableMethod').value,contaOrigem:document.getElementById('payableOrigin').value.trim(),frequencia:document.getElementById('payableFrequency').value};if(item)Object.assign(item,base);else{const count=Math.max(1,parseInt(document.getElementById('payableRepeats').value,10)||1);for(let i=0;i<count;i++)state.contas.push({id:uid(),...base,vencimento:i?addMonthsToDate(vencimento,i):vencimento,repetitionIndex:i+1,repetitionCount:count,createdAt:new Date().toISOString()});}save('contas');renderAll();if(saveAndNew&&!item){const keep=document.getElementById('payableKeep').checked,cat=keep?categoriaId:'',forn=keep?fornecedorId:'';openPayableAccountModal();document.getElementById('payableCategory').value=cat;document.getElementById('payableSupplier').value=forn;toast('Conta salva. Cadastre a próxima.');}else{closeModal();toast('Conta a pagar salva.');}}
function quitarConta(id){ const c = state.contas.find(x=>x.id===id); if(!c) return; c.pago=true;c.valorPago=Number(c.valor)||0;c.dataPagamento=todayStr(); save('contas'); renderAll(); logAction('Conta quitada: '+c.descricao); }
async function deleteConta(id){ if(!await confirmarAcao('Excluir esta conta?')) return; state.contas = state.contas.filter(x=>x.id!==id); if(window.selectedAccountId===id) window.selectedAccountId=null; save('contas'); renderAll(); }
