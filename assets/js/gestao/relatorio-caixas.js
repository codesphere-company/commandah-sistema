/* Relatório dos Caixas (04/12/2026, pedido do dono): "precisa mostrar cada transação feita e os detalhes dela,
   se foi sangria e pra quem foi o pagamento; 1 caixa não pode ver o resumo do outro; e um relatório geral de todos
   os caixas". Decisões do dono: o operador vê só os turnos que ele mesmo fechou (o aberto fica escondido para não
   estragar a conferência às cegas); cada transação mostra vendas com cliente e forma, saídas com para quem e
   recebimento de fiado (os itens de cada venda ficam de fora).
   - Administrador e dono: Relatórios › Caixa › "Relatório dos Caixas" (período, caixa, geral por caixa e cada turno).
   - Operador: Caixa › Fechamentos anteriores › os próprios turnos fechados, com "Ver transações".
   Só leitura: usa state.cashHistory, state.cashMovements e state.sales, como o fechamento. */
let rcFiltro = { de:'', ate:'', caixa:'' };

function rcEhFiado(m){ const f = typeof formaPorMetodo==='function' ? formaPorMetodo(m) : null; return (f && f.tipo==='fiado') || normalizarMetodo(m)==='fiado'; }
function rcNomeCaixa(t){ return t && t.caixaId ? (typeof nomeDoCaixa==='function' ? nomeDoCaixa(t.caixaId) : String(t.caixaId)) : 'Caixa'; }
function rcDia(iso){ return iso ? localDay(iso) : ''; }
// Vendas do turno: as gravadas com o turno; as antigas (sem turno) pelo horário de abertura e fechamento.
function rcVendasDoTurno(t){
  const ini = new Date(t.openedAt), fim = t.closedAt ? new Date(t.closedAt) : null;
  return (state.sales||[]).filter(sl=>saleCountsAsRevenue(sl) && (sl.cashSessionId ? sl.cashSessionId===t.id
    : (new Date(sl.closedAt)>=ini && (!fim || new Date(sl.closedAt)<=fim))));
}
function rcClienteDaVenda(sl){
  const m = sl.memberId ? (state.members||[]).find(x=>x.id===sl.memberId) : null;
  if(m) return m.name+(m.code?' · cota '+m.code:'');
  return String(sl.customerName||'').trim() || 'Cliente avulso';
}
function rcTipoDaVenda(sl){
  const n = sl.orderNumber ? ' #'+sl.orderNumber : '';
  return sl.type==='comanda' ? 'Venda · Comanda'+n : sl.type==='delivery' ? 'Venda · Delivery'+n : 'Venda · Ficha'+n;
}
// Uma linha por transação: { at, tipo, grupo, detalhe, forma, entrada, saida, prazo, quem }.
function rcLinhas(t){
  const linhas = [];
  rcVendasDoTurno(t).forEach(sl=>{
    const pags = (sl.payments||[]).filter(p=>!p.partial); // parcial já entrou no caixa como lançamento próprio
    const forma = pags.map(p=>methodLabel(p.method)+' '+fmt(Number(p.amount)||0)).join(' + ') || '—';
    const entrada = pags.filter(p=>!rcEhFiado(p.method)).reduce((a,p)=>a+(Number(p.amount)||0),0);
    const prazo = pags.filter(p=>rcEhFiado(p.method)).reduce((a,p)=>a+(Number(p.amount)||0),0);
    linhas.push({ at:sl.closedAt, tipo:rcTipoDaVenda(sl), grupo:'venda', detalhe:rcClienteDaVenda(sl), forma, entrada, saida:0, prazo, quem:sl.operatorName||'', pags });
  });
  (state.cashMovements||[]).filter(m=>m.cashSessionId===t.id).forEach(m=>{
    const valor = Number(m.amount)||0, texto = String(m.description||m.reason||'').trim(), forma = methodLabel(m.method||'dinheiro');
    let tipo, grupo, detalhe = texto;
    if(m.type==='suprimento'){
      if(m.origin==='fiado'){ tipo = 'Recebimento de fiado'; grupo = 'fiado'; }
      else if(m.origin==='parcial'){ tipo = 'Pagamento parcial'; grupo = 'venda'; }
      else { tipo = 'Entrada no caixa'; grupo = 'entrada'; }
      linhas.push({ at:m.at, tipo, grupo, detalhe:detalhe||'—', forma, entrada:valor, saida:0, prazo:0, quem:m.operatorName||'', mov:m });
      return;
    }
    if(m.origin==='parcial-estorno'){ tipo = 'Estorno de pagamento parcial'; grupo = 'venda'; }
    else if(m.origin==='fiado-estorno'){ tipo = 'Estorno de recebimento de fiado'; grupo = 'fiado'; }
    else if(m.origin==='troco'){ tipo = 'Troco'; grupo = 'troco'; }
    else if(m.categoria==='diaria' || m.categoria==='funcionario'){ tipo = m.categoria==='diaria' ? 'Diária de freelancer' : 'Pagamento de funcionário'; grupo = 'pagamento'; detalhe = 'Para: '+(m.pessoa||texto||'—'); }
    else if(m.categoria==='outro'){ tipo = 'Outro pagamento'; grupo = 'pagamento'; detalhe = texto ? 'Motivo: '+texto : '—'; }
    else if(m.categoria==='sangria' || modoCaixaPorOperador()){ tipo = 'Sangria'; grupo = 'sangria'; detalhe = texto || 'Para o cofre'; }
    else { tipo = 'Saída do caixa'; grupo = 'sangria'; }
    linhas.push({ at:m.at, tipo, grupo, detalhe:detalhe||'—', forma, entrada:0, saida:valor, prazo:0, quem:m.operatorName||'', mov:m });
  });
  return linhas.sort((a,b)=>new Date(a.at)-new Date(b.at));
}
function rcTotais(linhas){
  const t = { vendas:0, vendido:0, prazo:0, fiado:0, entradas:0, sangrias:0, pagamentos:0, troco:0, porForma:{} };
  const somaForma = (rot, v)=>{ t.porForma[rot] = (t.porForma[rot]||0) + v; };
  linhas.forEach(l=>{
    if(l.grupo==='venda' && l.pags){ t.vendas++; t.vendido += l.entrada + l.prazo; t.prazo += l.prazo; l.pags.forEach(p=>somaForma(methodLabel(p.method), Number(p.amount)||0)); }
    else if(l.grupo==='venda'){ t.vendido += l.entrada - l.saida; somaForma(l.forma, l.entrada - l.saida); }
    else if(l.grupo==='fiado') t.fiado += l.entrada - l.saida;
    else if(l.grupo==='entrada') t.entradas += l.entrada;
    else if(l.grupo==='sangria') t.sangrias += l.saida;
    else if(l.grupo==='pagamento') t.pagamentos += l.saida;
    else if(l.grupo==='troco') t.troco += l.saida;
  });
  return t;
}
function rcTabelaHtml(linhas){
  if(!linhas.length) return '<p class="sub">Nenhuma transação neste turno.</p>';
  const corpo = linhas.map(l=>`<tr class="rc-${l.grupo}"><td class="mono">${timeFmt(l.at)}</td><td>${h(l.tipo)}</td><td>${h(l.detalhe)}</td><td>${h(l.forma)}</td>
    <td class="mono rc-num">${l.entrada?fmt(l.entrada):''}${l.prazo?`<span class="sub rc-prazo">${fmt(l.prazo)} no fiado</span>`:''}</td><td class="mono rc-num">${l.saida?fmt(l.saida):''}</td><td>${h(l.quem||'—')}</td></tr>`).join('');
  return `<div class="rc-tabela"><table><thead><tr><th>Hora</th><th>Tipo</th><th>Cliente / para quem</th><th>Forma</th><th class="rc-num">Entrada</th><th class="rc-num">Saída</th><th>Lançado por</th></tr></thead><tbody>${corpo}</tbody></table></div>`;
}
function rcResumoHtml(tot){
  const formas = Object.entries(tot.porForma).filter(([,v])=>Math.abs(v)>=0.005).map(([k,v])=>`${h(k)} <b class="mono">${fmt(v)}</b>`).join(' · ') || '—';
  return `<div class="rc-resumo"><span>${tot.vendas} venda${tot.vendas===1?'':'s'} · <b class="mono">${fmt(tot.vendido)}</b></span><span>Por forma: ${formas}</span>
    ${tot.fiado?`<span>Fiado recebido <b class="mono">${fmt(tot.fiado)}</b></span>`:''}${tot.entradas?`<span>Entradas <b class="mono">${fmt(tot.entradas)}</b></span>`:''}
    ${tot.sangrias?`<span>Sangrias <b class="mono">${fmt(tot.sangrias)}</b></span>`:''}${tot.pagamentos?`<span>Pagamentos <b class="mono">${fmt(tot.pagamentos)}</b></span>`:''}${tot.troco?`<span>Troco <b class="mono">${fmt(tot.troco)}</b></span>`:''}</div>`;
}
// Um turno: cabeçalho (caixa, operador, horários, abertura e, fechado, contado e diferença) + resumo + transações.
function rcTurnoHtml(t, semCab){
  const linhas = rcLinhas(t), tot = rcTotais(linhas), aberto = !t.closedAt;
  const cab = `${h(rcNomeCaixa(t))} · ${h(t.operatorName||'—')} · ${dataHoraBR(t.openedAt)}${aberto?' · <span class="tag tag-green">Em aberto</span>':' até '+timeFmt(t.closedAt)}`;
  const contagem = aberto ? '' : `<span>Abertura <b class="mono">${fmt(t.openingAmount)}</b></span>${t.countedAmount!=null?`<span>Contado <b class="mono">${fmt(t.countedAmount)}</b></span>`:''}${t.diff!=null?`<span>Diferença <b class="mono ${Math.abs(t.diff)<0.01?'rc-ok':'rc-dif'}">${fmt(t.diff)}</b></span>`:''}${t.closedBy?`<span>Fechado por ${h(t.closedBy)}</span>`:''}`;
  return `<div class="rc-turno">${semCab?'':`<div class="rc-cab">${cab}</div>`}<div class="rc-resumo rc-contagem">${aberto?`<span>Abertura <b class="mono">${fmt(t.openingAmount)}</b></span>`:contagem}</div>${rcResumoHtml(tot)}${rcTabelaHtml(linhas)}</div>`;
}
// Turnos que o operador abriu ou fechou (pelo id quando o turno guarda, senão pelo nome).
function rcDoOperador(t){
  if(!currentUser) return false;
  if(t.operatorId) return t.operatorId===currentUser.id;
  return (t.operatorName && t.operatorName===currentUser.name) || (t.closedBy && t.closedBy===currentUser.name);
}
function rcVerTurno(id){
  const t = (state.cashHistory||[]).find(x=>x.id===id) || (podeVerTotaisDoCaixa() && state.cashSession && state.cashSession.id===id ? state.cashSession : null);
  if(!t) return;
  if(!podeVerTotaisDoCaixa() && (!t.closedAt || !rcDoOperador(t))){ toast('Você só vê os turnos que fechou.'); return; } // 04/12: um caixa não vê o do outro
  openModal('Transações do turno', rcTurnoHtml(t));
  const m = document.querySelector('#modalRoot .modal'); if(m) m.classList.add('rc-modal');
}
// Caixa › Fechamentos anteriores, para quem não é administrador: só os próprios turnos fechados.
function rcPainelOperador(){
  const meus = (state.cashHistory||[]).filter(t=>t.closedAt && rcDoOperador(t)).slice(0,15);
  if(!meus.length) return '';
  const linhas = meus.map(t=>{ const tot = rcTotais(rcLinhas(t));
    return `<tr><td>${new Date(t.openedAt).toLocaleDateString('pt-BR')}</td><td>${h(rcNomeCaixa(t))}</td><td class="mono">${timeFmt(t.openedAt)}–${timeFmt(t.closedAt)}</td><td class="mono">${fmt(tot.vendido)}</td><td class="mono">${t.countedAmount!=null?fmt(t.countedAmount):'—'}</td><td><button type="button" class="btn btn-sm" onclick="rcVerTurno(${jsArg(t.id)})">Ver transações</button></td></tr>`; }).join('');
  return `<div class="panel"><h2>Meus turnos fechados</h2><p class="sub">Só os turnos que você abriu ou fechou. O turno aberto aparece aqui depois do fechamento.</p>
    <table><tr><th>Data</th><th>Caixa</th><th>Horário</th><th>Vendido</th><th>Contado</th><th></th></tr>${linhas}</table></div>`;
}
// Relatórios › Caixa › Relatório dos Caixas (administrador e dono).
function rcTurnosDoFiltro(){
  const hoje = todayStr(), de = rcFiltro.de || hoje, ate = rcFiltro.ate || de;
  const todos = [...(state.cashHistory||[])];
  if(state.cashSession && !todos.some(t=>t.id===state.cashSession.id)) todos.unshift({ ...state.cashSession, caixaId: state.cashSession.caixaId || (typeof caixaQueVale==='function' && modoCaixaPorOperador() ? caixaQueVale() : null) });
  return todos.filter(t=>{ const d = rcDia(t.openedAt); return d>=de && d<=ate && (!rcFiltro.caixa || String(t.caixaId||'')===rcFiltro.caixa); })
    .sort((a,b)=>new Date(a.openedAt)-new Date(b.openedAt));
}
function rcFiltrar(campo, valor){ rcFiltro[campo] = valor; if(campo==='de' && rcFiltro.ate && rcFiltro.ate<valor) rcFiltro.ate = valor; renderRelatorioCaixas(); }
// 04/12 (pedido do dono, desenho docs/superpowers/specs/2026-12-04-telas-novas-padrao-design.md): no molde dos outros
// relatórios — Opções de Pesquisa à esquerda (atalhos de período, De, Até, Caixa), grade à direita e Atualizar /
// Exportar CSV / Imprimir na barra, como o Histórico do Caixa.
function rcPeriodo(tipo){
  const hoje = new Date(), de = new Date(hoje), ate = new Date(hoje);
  if(tipo==='ontem'){ de.setDate(hoje.getDate()-1); ate.setDate(hoje.getDate()-1); }
  else if(tipo==='7') de.setDate(hoje.getDate()-6);
  else if(tipo==='30') de.setDate(hoje.getDate()-29);
  else if(tipo==='mes') de.setDate(1);
  rcFiltro.de = localDay(de); rcFiltro.ate = localDay(ate); renderRelatorioCaixas();
}
function rcPesquisar(){
  const v = id=>(document.getElementById(id)||{}).value||'';
  rcFiltro.de = v('rcDe'); rcFiltro.ate = v('rcAte'); rcFiltro.caixa = v('rcCaixa');
  if(rcFiltro.de && rcFiltro.ate && rcFiltro.ate<rcFiltro.de) rcFiltro.ate = rcFiltro.de;
  renderRelatorioCaixas();
}
// Planilha: uma linha por transação de cada turno do filtro (o geral por caixa está na tela).
function rcExportar(){
  const turnos = rcTurnosDoFiltro();
  if(!turnos.length){ toast('Nenhum turno no período.'); return; }
  const linhas = [['Caixa','Operador','Turno aberto em','Hora','Tipo','Cliente / para quem','Forma','Entrada','No fiado','Saída','Lançado por']];
  const num = v=>v ? String((Number(v)||0).toFixed(2)).replace('.',',') : '';
  turnos.forEach(t=>rcLinhas(t).forEach(l=>linhas.push([rcNomeCaixa(t), t.operatorName||'', dataHoraBR(t.openedAt), timeFmt(l.at), l.tipo, l.detalhe, l.forma, num(l.entrada), num(l.prazo), num(l.saida), l.quem||''])));
  const de = rcFiltro.de || todayStr(), ate = rcFiltro.ate || de;
  downloadCsv('relatorio-dos-caixas-'+de+(ate!==de?'-a-'+ate:'')+'.csv', linhas);
}
function renderRelatorioCaixas(){
  const el = document.getElementById('view-relatorios'); if(!el) return;
  const janela = (corpo, barra)=>`<div class="workspace-gray"><section class="op-window rc-relatorio"><header class="op-titlebar">Relatório dos Caixas</header>${barra||''}${corpo}</section></div>`;
  if(!podeVerTotaisDoCaixa()){ el.innerHTML = janela('<div class="rc-aviso"><p class="sub">Só administrador e dono veem o relatório de todos os caixas. Os seus turnos fechados ficam em Caixa › Fechamentos anteriores.</p></div>'); return; }
  const hoje = todayStr(), de = rcFiltro.de || hoje, ate = rcFiltro.ate || de;
  const caixas = [...new Set([...(state.cashHistory||[]), state.cashSession||{}].map(t=>String(t.caixaId||'')).filter(Boolean))];
  const turnos = rcTurnosDoFiltro();
  const porCaixa = {}; turnos.forEach(t=>{ const k = rcNomeCaixa(t); const tot = rcTotais(rcLinhas(t)); const c = porCaixa[k] = porCaixa[k] || { turnos:0, vendas:0, vendido:0, fiado:0, entradas:0, sangrias:0, pagamentos:0, contado:0, diff:0, temDiff:false };
    c.turnos++; c.vendas += tot.vendas; c.vendido += tot.vendido; c.fiado += tot.fiado; c.entradas += tot.entradas; c.sangrias += tot.sangrias; c.pagamentos += tot.pagamentos + tot.troco;
    if(t.countedAmount!=null) c.contado += Number(t.countedAmount)||0; if(t.diff!=null){ c.diff += Number(t.diff)||0; c.temDiff = true; } });
  const soma = Object.values(porCaixa).reduce((a,c)=>{ Object.keys(c).forEach(k=>{ if(typeof c[k]==='number') a[k] = (a[k]||0) + c[k]; else if(c[k]) a[k] = true; }); return a; }, {});
  const linhaGeral = (nome, c, cls)=>`<tr class="${cls||''}"><td>${h(nome)}</td><td class="mono">${c.turnos||0}</td><td class="mono">${c.vendas||0}</td><td class="mono">${fmt(c.vendido||0)}</td><td class="mono">${fmt(c.fiado||0)}</td><td class="mono">${fmt(c.entradas||0)}</td><td class="mono">${fmt(c.sangrias||0)}</td><td class="mono">${fmt(c.pagamentos||0)}</td><td class="mono">${fmt(c.contado||0)}</td><td class="mono ${c.temDiff&&Math.abs(c.diff)>=0.01?'rc-dif':''}">${c.temDiff?fmt(c.diff):'—'}</td></tr>`;
  const geral = Object.keys(porCaixa).length
    ? `<div class="op-grid rc-tabela"><table><thead><tr><th>Caixa</th><th>Turnos</th><th>Vendas</th><th>Vendido</th><th>Fiado recebido</th><th>Entradas</th><th>Sangrias</th><th>Pagamentos</th><th>Contado</th><th>Diferença</th></tr></thead><tbody>${Object.entries(porCaixa).map(([n,c])=>linhaGeral(n,c)).join('')}${Object.keys(porCaixa).length>1?linhaGeral('Todos os caixas', soma, 'rc-total'):''}</tbody></table></div>`
    : '<p class="rc-vazio">Nenhum turno de caixa no período.</p>';
  const barra = `<div class="op-toolbar"><div class="op-toolbar-spacer"></div><button type="button" class="op-btn" onclick="renderRelatorioCaixas()"><span class="b-ic" aria-hidden="true">${ICN.refresh}</span> Atualizar</button><button type="button" class="op-btn" onclick="rcExportar()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar CSV</button><button type="button" class="op-btn" onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button></div>`;
  const filtros = `<aside class="rel-filtros"><b>Opções de Pesquisa</b><hr><p><b>Período</b></p>
    <div class="grid2 rel-gap7"><button type="button" class="op-btn" onclick="rcPeriodo('hoje')">Hoje</button><button type="button" class="op-btn" onclick="rcPeriodo('ontem')">Ontem</button><button type="button" class="op-btn" onclick="rcPeriodo('7')">Últimos 7 dias</button><button type="button" class="op-btn" onclick="rcPeriodo('30')">Últimos 30 dias</button><button type="button" class="op-btn" onclick="rcPeriodo('mes')">Mês Atual</button></div>
    <div class="field"><label for="rcDe">De</label><input type="date" id="rcDe" value="${de}" onchange="rcFiltrar('de',this.value)"></div>
    <div class="field"><label for="rcAte">Até</label><input type="date" id="rcAte" value="${ate}" onchange="rcFiltrar('ate',this.value)"></div>
    <div class="field"><label for="rcCaixa">Caixa</label><select id="rcCaixa" onchange="rcFiltrar('caixa',this.value)"><option value="">Todos os caixas</option>${caixas.map(c=>`<option value="${h(c)}" ${rcFiltro.caixa===c?'selected':''}>${h(typeof nomeDoCaixa==='function'?nomeDoCaixa(c):c)}</option>`).join('')}</select></div>
    <button type="button" class="op-btn primary rel-w100" onclick="rcPesquisar()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Pesquisar</button></aside>`;
  const corpo = `<div class="generic-report-layout">${filtros}<main class="rc-principal">
    <h3 class="rc-sub">Geral${rcFiltro.caixa?'':' de todos os caixas'}</h3>${geral}
    ${turnos.length?`<h3 class="rc-sub">Turnos e transações</h3><p class="sub rc-dica">Toque num turno para abrir as transações.</p>${turnos.map(t=>`<details class="rc-det" ${turnos.length<=3?'open':''}><summary>${h(rcNomeCaixa(t))} · ${h(t.operatorName||'—')} · ${dataHoraBR(t.openedAt)}${t.closedAt?' até '+timeFmt(t.closedAt):' · em aberto'}</summary>${rcTurnoHtml(t, true)}</details>`).join('')}`:''}
  </main></div><footer class="op-footer"><span>Turnos: ${turnos.length}</span><span>${de===ate?new Date(de+'T12:00').toLocaleDateString('pt-BR'):new Date(de+'T12:00').toLocaleDateString('pt-BR')+' a '+new Date(ate+'T12:00').toLocaleDateString('pt-BR')}</span></footer>`;
  el.innerHTML = janela(corpo, barra);
}
