/* ============ MAPA DE MESAS ============ */
/* 16/12/2026 (dono, visual A, maquete https://claude.ai/artifact/UnaUb5s3UuTdCDunjjrhru): "temos as comandas, as fichas,
   faltam as mesas... quando cadastramos as mesas já aparecer o desenho da mesa na tela".
   - As mesas são os Locais do tipo Mesa (Cadastros › Locais/Áreas, "Adicionar vários" cria Mesa 1 a Mesa N), em uso.
   - Mesa aberta = comanda aberta com o nome da mesa ("Mesa 12" ou só "12", como o card Mesa do garçom abre) ou com o
     local de entrega igual à mesa (sócio do clube sentado nela). Várias comandas na mesma mesa somam.
   - Cor: livre (branca), ocupada (roxa, com o valor) e pediu a conta (amarela: conta impressa ou enviada pelo WhatsApp).
   - Caixa: tela Mesas no menu (separada de Comandas, como a Ficha; pedido do dono 16/12). Tocar na livre abre a comanda da mesa; na ocupada, o painel da direita
     (o mesmo da comanda) com Novo pedido, Fechar conta e Imprimir conta. App do garçom: card Mesa mostra a grade. */
let mesaSelecionada = null, mesaComandaSel = null;
/* 16/12 (dono): no clube a conta é sempre do sócio e a mesa só diz onde ele está. Mesa livre tocada no clube abre a
   busca do sócio; a comanda dele nasce (ou, se já aberta, passa) com o local de entrega nessa mesa. Sem cota (bar,
   lanchonete) a mesa é a própria conta: abre a comanda "Mesa N". mesaParaAbrir vale 5 min e é consumida ao abrir. */
let mesaParaAbrir = null;
function mesaEhClube(){ return (state.settings && state.settings.operationMode || 'clube')!=='bar'; }
function mesaPendente(){ return mesaParaAbrir && Date.now()-mesaParaAbrir.em < 5*60000 ? mesaParaAbrir.nome : null; }
function mesaPendenteLimpar(){ mesaParaAbrir = null; }
// Chamado ao abrir (ou reabrir) a comanda do sócio: grava a mesa escolhida como local de entrega.
function mesaPendenteAplicar(s){
  const nome = mesaPendente(); mesaParaAbrir = null;
  if(!nome || !s) return;
  if(s.local!==nome){ s.local = nome; save('sales'); logAction('Mesa '+mesaRotulo(nome)+': comanda de '+(s.customerName||'')); }
}
function mesaAvisoHtml(){ const n = mesaPendente(); return n ? `<p class="mesa-aviso"><b>${h(n)}</b>: busque o sócio pelo nome ou pela cota. A comanda fica nessa mesa.</p>` : ''; }
// "Mesa 07", "mesa 7" e "7" são a mesma mesa: a chave é o texto sem acento, sem a palavra mesa e sem zeros à esquerda.
function mesaChave(nome){ return semAcento(String(nome||'')).toLowerCase().replace(/^\s*mesa\s*/,'').trim().replace(/^0+(?=\d)/,'').replace(/\s+/g,' '); }
function mesaNumero(nome){ const m = /\d+/.exec(String(nome||'')); return m ? Number(m[0]) : Infinity; }
// Chaves das mesas cadastradas, refeitas só quando a lista de locais muda (gcEhMesa chama para cada comanda).
let mesaChavesCache = { ref:null, sig:'', set:new Set() };
function mesaNomeCadastrado(nome){
  const locais = state.locais || [], sig = locais.length+'|'+locais.map(l=>l && !l.inativo ? l.nome : '').join('|');
  if(mesaChavesCache.ref!==locais || mesaChavesCache.sig!==sig) mesaChavesCache = { ref:locais, sig, set:new Set(mesasCadastradas().map(l=>mesaChave(l.nome))) };
  // o nome precisa começar com "Mesa": cliente chamado "VIP" não vira a Mesa VIP (revisão do #668)
  if(!/^\s*mesa\b/.test(semAcento(String(nome||'')).toLowerCase())) return false;
  const k = mesaChave(nome); return !!k && mesaChavesCache.set.has(k);
}
function mesasCadastradas(){
  return (state.locais||[]).filter(l=>l && l.nome && !l.inativo && typeof localTipo==='function' && localTipo(l.nome)==='Mesas')
    .sort((a,b)=>mesaNumero(a.nome)-mesaNumero(b.nome) || String(a.nome).localeCompare(String(b.nome),'pt-BR'));
}
function mesaComandas(nome){
  const k = mesaChave(nome);
  return (state.sales||[]).filter(s=>s && s.status==='open' && !s.canceled && (s.type==='comanda' || !s.type)
    && ((gcEhMesa(s) && mesaChave(s.customerName)===k) || (s.local && mesaChave(s.local)===k)))
    .sort((a,b)=>new Date(a.openedAt||0)-new Date(b.openedAt||0));
}
// 16/12 (dono, revisão do #666): a conta impressa de verdade (impressora ou janela aberta) marca a mesa como "pediu a
// conta"; impressão cancelada não marca. Redesenha o mapa se ele estiver na tela.
function mesaContaPedida(saleId){
  const v = (state.sales||[]).find(x=>x.id===saleId); if(!v || v.status!=='open' || v.contaPedida) return;
  v.contaPedida = { em:new Date().toISOString(), por:(currentUser && currentUser.name) || '' }; save('sales');
  if(activeView==='mesas') renderMesas();
}
// Local da comanda quando ele é uma mesa cadastrada (o pedido do garçom já vem com a mesa escolhida).
function mesaDaComanda(saleId){
  const s = (state.sales||[]).find(x=>x.id===saleId); const k = s && s.local ? mesaChave(s.local) : '';
  return k && mesasCadastradas().some(l=>mesaChave(l.nome)===k) ? s.local : '';
}
function mesaSituacao(lista){ return !lista.length ? 'livre' : lista.some(s=>s.contaPedida || s.contaEnviada) ? 'conta' : 'ocupada'; }
function mesaTotal(lista){ return lista.reduce((t,s)=>t+(Number(gcComandaTotals(s).total)||0),0); }
function mesaRotulo(nome){ const k = mesaChave(nome); return /^\d+$/.test(k) ? k : String(nome); }
// Desenho da mesa: tampo com o número (e o valor) e 4 cadeiras em volta.
function mesaDesenhoHtml(l, lista, o){
  const sit = mesaSituacao(lista), sel = o && o.sel, rot = mesaRotulo(l.nome);
  const sub = sit==='livre' ? 'livre' : fmt(mesaTotal(lista));
  const acao = o && o.acao ? o.acao : `mesaTocar(${jsArg(l.nome)})`;
  const dica = sit==='livre' ? 'Livre: toque para abrir' : sit==='conta' ? 'Pediu a conta' : 'Ocupada';
  return `<button type="button" class="mesa mesa-${sit}${sel?' mesa-sel':''}${rot.length>4?' mesa-nome':''}" aria-pressed="${!!sel}" aria-label="${h(l.nome+': '+dica+(sit==='livre'?'':', '+sub))}" onclick="${acao}"${sit!=='livre'&&lista.length===1&&!(o&&o.garcom)?` ondblclick="openComanda(${jsArg(lista[0].id)})"`:''}>
    <i class="mesa-cad mesa-cad-t"></i><i class="mesa-cad mesa-cad-b"></i><i class="mesa-cad mesa-cad-l"></i><i class="mesa-cad mesa-cad-r"></i>
    <span class="mesa-tampo"><b>${h(rot)}</b><small>${h(sub)}</small></span></button>`;
}
function mesaTocar(nome){
  const lista = mesaComandas(nome);
  if(!lista.length){ mesaAbrir(nome); return; }
  // tela estreita (celular/tablet em pé) não mostra o painel do lado: abre a comanda inteira
  if(window.matchMedia && window.matchMedia('(max-width:900px)').matches){ openComanda(lista[0].id); return; }
  mesaSelecionada = nome; mesaComandaSel = lista[0].id; renderMesas();
}
// Mesa livre: abre a comanda com o nome da mesa (o mesmo que o card Mesa do garçom faz) e já vai para o pedido.
const mesaAbrir = singleFlight('mesaAbrir', async function(nome){
  if(!state.cashSession || state.cashSession.status!=='open'){ toast('Abra o caixa para abrir mesas.'); return; }
  await mesaConferirServidor();
  const ja = mesaComandas(nome); if(ja.length){ mesaTocar(nome); return; }
  if(mesaEhClube()){
    openNewComandaModal(); mesaParaAbrir = { nome, em:Date.now() };
    const f = document.querySelector('#modalRoot .consumer-form-frame'); if(f) f.insertAdjacentHTML('afterbegin', mesaAvisoHtml());
    return;
  }
  const s = { id:uid(), type:'comanda', tableNumber:null, orderNumber:await nextOrderNumber(), memberId:null, dependentId:null, dependentName:'', customerName:nome, local:nome, abertaPeloMapa:true, items:[], total:0, status:'open', payments:[], openedAt:new Date().toISOString(), operatorName:currentUser.name };
  state.sales.push(s); save('sales'); logAction('Mesa aberta: '+nome);
  mesaSelecionada = nome; mesaComandaSel = s.id; renderAll(); openNovoPedidoModal(s.id);
});
/* 16/12 (dono, revisão do #666): mesma mesa aberta em dois aparelhos ao mesmo tempo. Antes de abrir, confere no
   servidor (como comandaAbertaDoSocio faz com a cota). Se ainda assim nascerem duas, no primeiro pedido a comanda
   vazia mais nova sai e o pedido vai para a mais antiga (data de abertura, depois id): as duas pontas acabam na mesma. */
async function mesaConferirServidor(){
  if(typeof isCloudMode==='function' && isCloudMode() && typeof supabaseClient!=='undefined' && supabaseClient && typeof storageApi!=='undefined' && storageApi){
    try{ mergeSalesChanges(await SalesStore.changes()); }catch(e){ /* sem rede: confere com o que tem */ }
  }
}
function mesaComandasSemCota(nome){ return mesaComandas(nome).filter(s=>!s.memberId && gcEhMesa(s)); }
function mesaMaisAntiga(a, b){ const d = new Date(a.openedAt||0)-new Date(b.openedAt||0); return d || String(a.id).localeCompare(String(b.id)); }
// Só junta a comanda aberta pelo toque no mapa (abertaPeloMapa), ainda vazia e aberta até 2 min depois da outra:
// conta separada aberta de propósito pelo botão de Comandas nunca é juntada (revisão do #667).
function mesaDuplicadaVazia(s){ return !!(s && s.abertaPeloMapa && s.status==='open' && !s.canceled && !s.memberId && gcEhMesa(s) && !(s.items||[]).some(i=>!i.canceled)); }
async function mesaUnificar(saleId){
  if(!mesaDuplicadaVazia(state.sales.find(x=>x.id===saleId))) return saleId;
  await mesaConferirServidor();
  const s = state.sales.find(x=>x.id===saleId); // relida: outro aparelho pode ter lançado ou fechado nela
  if(!mesaDuplicadaVazia(s)) return saleId;
  const nome = s.local || s.customerName;
  const alvo = mesaComandasSemCota(nome).filter(x=>x.id!==saleId && mesaMaisAntiga(x, s)<0
    && new Date(s.openedAt||0)-new Date(x.openedAt||0) <= 2*60000).sort(mesaMaisAntiga)[0];
  if(!alvo) return saleId;
  const i = state.sales.findIndex(x=>x.id===saleId); if(i>-1) state.sales.splice(i,1); save('sales');
  logAction('Mesa '+mesaRotulo(nome)+': aberta em dois aparelhos, pedido juntado na comanda #'+(alvo.orderNumber||''));
  toast('Mesa '+mesaRotulo(nome)+' já estava aberta em outro aparelho: o pedido foi para ela.');
  return alvo.id;
}
function mesaEscolherComanda(id){ mesaComandaSel = id; renderMesas(); }
function mesaFecharPainel(){ mesaSelecionada = null; mesaComandaSel = null; renderMesas(); }
function renderMesas(){
  const el = document.getElementById('view-mesas'); if(!el) return;
  if(caixaTravadoAqui()){ el.innerHTML=`<div class="consumer-workspace"><section class="free-cash"><h2>Caixa travado</h2><div class="free-cash-actions free-cash-single"><button class="op-btn primary" onclick="switchView('caixa')">Ver o caixa</button></div><p class="sub" style="margin-top:25px">${h(textoCaixaTravado())}</p></section></div>`; return; }
  if(!state.cashSession||state.cashSession.status!=='open'){ el.innerHTML=`<div class="consumer-workspace"><section class="free-cash"><h2>Caixa fechado</h2><div class="free-cash-actions free-cash-single"><button class="op-btn primary" onclick="switchView('caixa')">Abrir caixa</button></div><p class="sub" style="margin-top:25px">Abra o caixa para liberar as mesas.</p></section></div>`; return; }
  renderMesasView(el);
}
function renderMesasView(el){
  const mesas = mesasCadastradas();
  const dados = mesas.map(l=>({ l, lista:mesaComandas(l.nome) }));
  const ocup = dados.filter(d=>d.lista.length), conta = dados.filter(d=>mesaSituacao(d.lista)==='conta').length;
  const aberto = ocup.reduce((t,d)=>t+mesaTotal(d.lista),0);
  const atual = dados.find(d=>d.l.nome===mesaSelecionada && d.lista.length);
  if(!atual){ mesaSelecionada = null; mesaComandaSel = null; }
  const legenda = `<div class="mesas-legenda" aria-hidden="true"><span><i class="ml-livre"></i>Livre</span><span><i class="ml-ocupada"></i>Ocupada</span><span><i class="ml-conta"></i>Pediu a conta</span></div>`;
  const stats = detStatsHtml([['Ocupadas', ocup.length+' de '+mesas.length], ['Pediram a conta', conta], ['Em aberto', fmt(aberto)]]);
  let painel = '';
  if(atual){
    const s = atual.lista.find(x=>x.id===mesaComandaSel) || atual.lista[0]; mesaComandaSel = s.id;
    const varias = atual.lista.length>1 ? `<div class="mesa-varias" role="group" aria-label="Comandas desta mesa">${atual.lista.map(x=>`<button type="button" class="${x.id===s.id?'active':''}" onclick="mesaEscolherComanda(${jsArg(x.id)})">${h(comandaPersonData(x).person)} · ${fmt(gcComandaTotals(x).total)}</button>`).join('')}</div>` : '';
    const imprimir = !usuarioSemImpressao() && (s.items||[]).some(i=>!i.canceled) ? `<button class="op-btn mesa-imprimir" onclick="imprimirComandaCompleta(${jsArg(s.id)})"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir conta</button>` : '';
    painel = `<div class="mesa-painel"><div class="mesa-painel-topo"><b>${h(atual.l.nome)}</b>${mesaSituacao(atual.lista)==='conta'?'<span class="mesa-tag-conta">Pediu a conta</span>':''}<button class="cp-close" type="button" onclick="mesaFecharPainel()" aria-label="Fechar">×</button></div>${varias}${comandaPanelHtml(s)}${imprimir}</div>`;
  }
  const grade = mesas.length
    ? `<div class="mesas-grade">${dados.map(d=>mesaDesenhoHtml(d.l, d.lista, { sel:d.l.nome===mesaSelecionada })).join('')}</div>`
    : `<div class="empty-state mesas-vazio"><p><b>Nenhuma mesa cadastrada.</b></p><p>Cadastre em Cadastros › Locais/Áreas › Adicionar vários (ex.: Mesa 1 a Mesa 20). Elas aparecem aqui desenhadas.</p>${typeof switchView==='function'?`<button class="op-btn primary" onclick="switchView('locais')">Cadastrar mesas</button>`:''}</div>`;
  el.innerHTML = `<div class="table-workspace comanda-workspace comanda-split mesas-ws"><div class="comanda-list-col mesas-col">
    <div class="table-toolbar">${legenda}<div style="flex:1"></div></div>
    ${mesas.length?stats:''}${grade}</div>${painel}</div>`;
}
/* App do garçom, card Mesa: a grade das mesas cadastradas. Livre: abre a comanda da mesa (no clube, a busca do sócio); ocupada: continua a comanda
   (mais de uma na mesa: a mais antiga; as outras seguem na lista abaixo). Sem mesas cadastradas, fica a lista antiga. */
function gcMesasGradeHtml(){
  const mesas = mesasCadastradas(); if(!mesas.length) return '';
  return `<div class="mesas-grade mesas-grade-gc">${mesas.map(l=>{ const lista = mesaComandas(l.nome);
    return mesaDesenhoHtml(l, lista, { garcom:true, acao: lista.length ? `gcOpenComanda(${jsArg(lista[0].id)})` : `gcMesaAbrirNome(${jsArg(l.nome)})` }); }).join('')}</div>`;
}
const gcMesaAbrirNome = singleFlight('gcMesaAbrirNome', async function(nome){
  // 16/12 (dono): garçom não abre mesa com o caixa fechado (a comanda ficaria aberta sem poder fechar).
  if(!state.cashSession || state.cashSession.status!=='open'){ toast(gcMsgCaixaFechado()); return; }
  await mesaConferirServidor();
  const ja = mesaComandas(nome); if(ja.length) return gcOpenComanda(ja[0].id);
  if(mesaEhClube()){ gcModoHome = 'comanda'; mesaParaAbrir = { nome, em:Date.now() }; gcRenderHome(); const q = document.getElementById('gcSearch'); if(q) q.focus(); return; }
  const s = { id:uid(), type:'comanda', tableNumber:null, orderNumber:await nextOrderNumber(), memberId:null, dependentId:null, dependentName:'', customerName:nome, local:nome, abertaPeloMapa:true, items:[], total:0, status:'open', payments:[], openedAt:new Date().toISOString(), operatorName:currentUser.name };
  state.sales.push(s); save('sales');
  gcOpenFlow(s.id);
});
