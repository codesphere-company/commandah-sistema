/* ============ MAPA DE MESAS ============ */
/* 16/12/2026 (dono, visual A, maquete https://claude.ai/artifact/UnaUb5s3UuTdCDunjjrhru): "temos as comandas, as fichas,
   faltam as mesas... quando cadastramos as mesas já aparecer o desenho da mesa na tela".
   - As mesas são os Locais do tipo Mesa (Cadastros › Locais/Áreas, "Adicionar vários" cria Mesa 1 a Mesa N), em uso.
   - Mesa aberta = comanda aberta com o nome da mesa ("Mesa 12" ou só "12", como o card Mesa do garçom abre) ou com o
     local de entrega igual à mesa (sócio do clube sentado nela). Várias comandas na mesma mesa somam.
   - Cor: livre (branca), ocupada (roxa, com o valor) e pediu a conta (amarela: conta impressa ou enviada pelo WhatsApp).
   - Caixa: tela Mesas no menu (separada de Comandas, como a Ficha; pedido do dono 16/12). Tocar na livre abre a comanda da mesa; na ocupada, o painel da direita
     (o mesmo da comanda) com Novo pedido, Fechar conta e Imprimir conta. App do garçom: card Mesa mostra a grade.
   - Fase 2 (arrumar o salão arrastando): fim deste arquivo. */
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
  if(mesaArrastando) return; // arrastando uma mesa: a atualização periódica não redesenha por baixo do dedo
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
  if(mesasArrumando){ if(!podeEditarCatalogo()){ mesasArrumando = false; mesaRascunho = null; } else painel = mesaPainelEdicaoHtml(); }
  const planta = mesasArrumando || mesasArrumadas();
  const grade = mesas.length
    ? (planta ? mesaPlantaHtml(false) : `<div class="mesas-grade">${dados.filter(d=>mesaAreaDe(d.l)===mesaAreaAtual()).map(d=>mesaDesenhoHtml(d.l, d.lista, { sel:d.l.nome===mesaSelecionada })).join('')}</div>`)
    : `<div class="empty-state mesas-vazio"><p><b>Nenhuma mesa cadastrada.</b></p><p>Cadastre em Cadastros › Locais/Áreas › Adicionar vários (ex.: Mesa 1 a Mesa 20). Elas aparecem aqui desenhadas.</p>${typeof switchView==='function'?`<button class="op-btn primary" onclick="switchView('locais')">Cadastrar mesas</button>`:''}</div>`;
  const barra = mesasArrumando
    ? `<div class="table-toolbar"><b class="mp-titulo">Arrumando o salão</b><div style="flex:1"></div>${mesaAbasHtml(false)}<button class="op-btn" onclick="mesaArrumarCancelar()">Cancelar</button><button class="op-btn primary" onclick="mesaArrumarSalvar()">Salvar salão</button></div><p class="mesa-aviso">Arraste as mesas para o lugar de verdade. Toque numa mesa para mudar formato e cadeiras.</p>`
    : `<div class="table-toolbar">${legenda}<div style="flex:1"></div>${mesaAbasHtml(false)}${mesas.length && podeEditarCatalogo() ? `<button class="op-btn" onclick="mesaArrumar()">Arrumar salão</button>` : ''}</div>${mesas.length?stats:''}`;
  el.innerHTML = `<div class="table-workspace comanda-workspace comanda-split mesas-ws${mesasArrumando?' mesas-ws-edit':''}"><div class="comanda-list-col mesas-col">
    ${barra}${grade}</div>${painel}</div>`;
  mesaPlantaAjustar(el); if(mesasArrumando) mesaLigarArrastar(el);
}
/* App do garçom, card Mesa: a grade das mesas cadastradas. Livre: abre a comanda da mesa (no clube, a busca do sócio); ocupada: continua a comanda
   (mais de uma na mesa: a mais antiga; as outras seguem na lista abaixo). Sem mesas cadastradas, fica a lista antiga. */
function gcMesasGradeHtml(){
  const mesas = mesasCadastradas(); if(!mesas.length) return '';
  // fase 2: salão arrumado = a mesma planta do caixa, com as abas das áreas (ajustada à largura depois do desenho)
  if(mesasArrumadas()){ setTimeout(()=>mesaPlantaAjustar(document.getElementById('gcScreen')), 0); return mesaAbasHtml(true) + mesaPlantaHtml(true); }
  const area = mesaAreaAtual(true);
  return mesaAbasHtml(true) + `<div class="mesas-grade mesas-grade-gc">${mesas.filter(l=>mesaAreaDe(l)===area).map(l=>{ const lista = mesaComandas(l.nome);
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

/* ============ ARRUMAR O SALÃO (fase 2) ============ */
/* 16/12/2026 (dono, visual A, maquete https://claude.ai/artifact/XmRdaJkadFqaTMugAwmPfX): o administrador toca em "Arrumar
   salão", arrasta as mesas para o lugar de verdade e escolhe formato, cadeiras, área e giro. Fica gravado no próprio
   local (l.mapa = { x, y, forma, cadeiras, area, giro, fora }), sem tabela nova. Enquanto nenhuma mesa foi arrumada,
   o mapa segue a grade automática da fase 1. Áreas (Salão, Varanda, Piscina...) viram abas no caixa e no garçom. */
const MESA_AREA_PADRAO = 'Salão';
let mesaSalvoEm = 0, mesaArea = null, gcMesaArea = null, mesasArrumando = false, mesaRascunho = null, mesaEditSel = null, mesaAreasNovas = [], mesaArrastando = false;
function mesaMapa(l){ return (mesasArrumando && mesaRascunho && mesaRascunho[l.id]) || l.mapa || null; }
function mesaAreaDe(l){ const m = mesaMapa(l); return (m && m.area) || MESA_AREA_PADRAO; }
function mesasArrumadas(){ return mesasCadastradas().some(l=>l.mapa && typeof l.mapa.x==='number'); }
function mesaAreas(){
  const lista = [MESA_AREA_PADRAO];
  mesasCadastradas().forEach(l=>{ const a = mesaAreaDe(l); if(!lista.includes(a)) lista.push(a); });
  if(mesasArrumando) mesaAreasNovas.forEach(a=>{ if(!lista.includes(a)) lista.push(a); });
  return lista;
}
function mesaAreaAtual(garcom){
  const areas = mesaAreas(), cur = garcom ? gcMesaArea : mesaArea;
  return areas.includes(cur) ? cur : areas[0];
}
function mesaAbasHtml(garcom){
  const areas = mesaAreas(); if(areas.length<2 && !mesasArrumando) return '';
  const atual = mesaAreaAtual(garcom), fn = garcom ? 'gcMesaEscolherArea' : 'mesaEscolherArea';
  return `<div class="mp-abas" role="group" aria-label="Áreas">${areas.map(a=>`<button type="button" class="${a===atual?'active':''}" aria-pressed="${a===atual}" onclick="${fn}(${jsArg(a)})">${h(a)}</button>`).join('')}${mesasArrumando&&!garcom?`<button type="button" onclick="mesaNovaArea()">+ Área</button>`:''}</div>`;
}
function mesaEscolherArea(a){ mesaArea = a; mesaEditSel = null; renderMesas(); }
function gcMesaEscolherArea(a){ gcMesaArea = a; gcRenderHome(); }
// Tamanho do tampo e posição das cadeiras pelo formato, número de cadeiras e giro.
function mesaMedidas(m){
  const forma = (m && m.forma) || 'quadrada', giro = m && m.giro ? 90 : 0;
  let w = 100, hh = 100; if(forma==='comprida'){ w = 170; hh = 100; if(giro){ w = 100; hh = 170; } }
  return { forma, w, h:hh, cadeiras:[2,4,6,8].includes(Number(m && m.cadeiras)) ? Number(m.cadeiras) : 4 };
}
function mesaCadeirasHtml(w, hh, n){
  const deitada = w>=hh, lado = (q, eixo)=>Array.from({length:q},(_,i)=>((i+1)/(q+1)*100).toFixed(1)+'%');
  let t=0,b=0,l=0,r=0;
  if(n===2){ if(deitada){ l=r=1; } else { t=b=1; } }
  else if(n===4){ t=b=l=r=1; }
  else if(n===6){ if(deitada){ t=b=2; l=r=1; } else { l=r=2; t=b=1; } }
  else { if(w===hh){ t=b=l=r=2; } else if(deitada){ t=b=3; l=r=1; } else { l=r=3; t=b=1; } }
  const hz = (pos, side)=>`<i class="mesa-cad" style="${side}:-14px;left:${pos};width:26px;height:9px;margin-left:-13px"></i>`;
  const vt = (pos, side)=>`<i class="mesa-cad" style="${side}:-14px;top:${pos};width:9px;height:26px;margin-top:-13px"></i>`;
  return lado(t).map(p=>hz(p,'top')).join('')+lado(b).map(p=>hz(p,'bottom')).join('')+lado(l).map(p=>vt(p,'left')).join('')+lado(r).map(p=>vt(p,'right')).join('');
}
// Posição de quem ainda não foi arrumada: grade em ordem de número, 6 por linha.
// 16/12 (dono, revisão do #669): a vaga da grade só é usada se não cobrir uma mesa já arrumada.
function mesaPosicoes(mesas){
  let i = 0; const out = {}, ocupadas = [];
  mesas.forEach(l=>{ const m = mesaMapa(l); if(m && typeof m.x==='number'){ const d = mesaMedidas(m); out[l.id] = { x:m.x, y:m.y }; ocupadas.push([m.x-20, m.y-20, m.x+d.w+20, m.y+d.h+20]); } });
  const livre = (x, y)=>!ocupadas.some(([a,b,c,d])=>x<c && x+100>a && y<d && y+100>b);
  mesas.forEach(l=>{ if(out[l.id]) return; let x, y;
    do { x = 30+(i%6)*150; y = 30+Math.floor(i/6)*150; i++; } while(!livre(x, y) && i<2000);
    out[l.id] = { x, y }; ocupadas.push([x-20, y-20, x+120, y+120]); });
  return out;
}
function mesaPlantaHtml(garcom){
  const area = mesaAreaAtual(garcom);
  const mesas = mesasCadastradas().filter(l=>mesaAreaDe(l)===area && !(mesaMapa(l)||{}).fora);
  const pos = mesaPosicoes(mesas);
  let W = mesasArrumando ? 1100 : 300, H = mesasArrumando ? 640 : 200;
  const itens = mesas.map(l=>{
    const m = mesaMedidas(mesaMapa(l)), p = pos[l.id], lista = mesaComandas(l.nome), sit = mesaSituacao(lista), rot = mesaRotulo(l.nome);
    W = Math.max(W, p.x+m.w+40); H = Math.max(H, p.y+m.h+40);
    const sub = sit==='livre' ? 'livre' : fmt(mesaTotal(lista));
    const sel = mesasArrumando ? l.id===mesaEditSel : (!garcom && l.nome===mesaSelecionada);
    const acao = mesasArrumando ? '' : garcom ? (lista.length ? `gcOpenComanda(${jsArg(lista[0].id)})` : `gcMesaAbrirNome(${jsArg(l.nome)})`) : `mesaTocar(${jsArg(l.nome)})`;
    return `<button type="button" class="mesa mp-mesa mesa-${sit}${sel?' mesa-sel':''}${rot.length>4?' mesa-nome':''}${mesasArrumando?' mp-solta':''}" data-id="${h(l.id)}" style="left:${p.x}px;top:${p.y}px;width:${m.w}px;height:${m.h}px" aria-pressed="${!!sel}" aria-label="${h(l.nome+(sit==='livre'?': livre':': '+sub))}"${acao?` onclick="${acao}"`:''}>${mesaCadeirasHtml(m.w, m.h, m.cadeiras)}<span class="mesa-tampo${m.forma==='redonda'?' mp-redonda':''}"><b>${h(rot)}</b><small>${h(sub)}</small></span></button>`;
  }).join('');
  const vazio = mesas.length ? '' : `<p class="mp-vazia">${mesasArrumando ? 'Nenhuma mesa nesta área. Escolha uma mesa e troque a área dela no painel.' : 'Nenhuma mesa nesta área.'}</p>`;
  return `<div class="mp-wrap${garcom?' mp-wrap-gc':''}" data-w="${W}" data-h="${H}"><div class="mp-caixa"><div class="mp-planta${mesasArrumando?' mp-editando':''}" style="width:${W}px;height:${H}px">${itens}${vazio}</div></div></div>`;
}
// A planta cabe na largura da tela (nunca aumenta). Abaixo do mínimo (garçom 50%, caixa 30%) rola para o lado; a caixa
// tem o tamanho já reduzido, então a rolagem acaba onde a planta acaba (revisão do #669).
function mesaPlantaAjustar(raiz){
  (raiz||document).querySelectorAll('.mp-wrap').forEach(w=>{
    const W = Number(w.dataset.w)||1, H = Number(w.dataset.h)||1, min = w.classList.contains('mp-wrap-gc') ? .5 : .3;
    const k = Math.max(min, Math.min(1, (w.clientWidth-2)/W)), caixa = w.firstElementChild, p = caixa.firstElementChild;
    p.style.transform = 'scale('+k+')'; caixa.style.width = Math.ceil(W*k)+'px'; caixa.style.height = Math.ceil(H*k)+'px'; w.dataset.k = k;
  });
}
window.addEventListener('resize', ()=>{ if(!mesaArrastando) mesaPlantaAjustar(); });
// ---- modo arrumar ----
function mesaArrumar(){
  if(!podeEditarCatalogo()){ toast(AVISO_SO_CONSULTA); return; }
  const mesas = mesasCadastradas(), pos = mesaPosicoes(mesas.filter(l=>mesaAreaDe(l)===MESA_AREA_PADRAO));
  mesaRascunho = {}; let i = 0;
  mesas.forEach(l=>{ const m = Object.assign({ forma:'quadrada', cadeiras:4, area:MESA_AREA_PADRAO }, l.mapa||{});
    if(typeof m.x!=='number'){ const p = pos[l.id] || { x:30+(i%6)*150, y:30+Math.floor(i/6)*150 }; m.x = p.x; m.y = p.y; i++; }
    mesaRascunho[l.id] = m; });
  mesasArrumando = true; mesaEditSel = null; mesaAreasNovas = []; mesaSelecionada = null; mesaComandaSel = null; renderMesas();
}
function mesaArrumarCancelar(){ mesasArrumando = false; mesaRascunho = null; mesaEditSel = null; mesaAreasNovas = []; renderMesas(); }
async function mesaArrumarSalvar(){
  if(!podeEditarCatalogo()){ toast(AVISO_SO_CONSULTA); return; }
  // 16/12 (dono, revisão do #669): relê a lista do servidor e troca só o mapa de cada mesa, para não apagar um local
  // criado ou mudado em outro aparelho enquanto este arrumava. Falhou a gravação: volta a lista e continua arrumando.
  const r = mesaRascunho || {}; let n = 0;
  mesaSalvoEm = Date.now();
  try{ const atual = await storageApi.get(STORE.locais); const v = atual ? JSON.parse(atual.value) : null; if(Array.isArray(v)) state.locais = v; }catch(e){ /* sem rede: grava por cima do que tem */ }
  const antes = JSON.stringify(state.locais||[]);
  (state.locais||[]).forEach(l=>{ if(r[l.id]){ const m = r[l.id]; l.mapa = { x:Math.round(m.x), y:Math.round(m.y), forma:m.forma, cadeiras:m.cadeiras, area:m.area||MESA_AREA_PADRAO, giro:m.giro?90:0, fora:!!m.fora }; n++; } });
  const ok = await save('locais'); mesaSalvoEm = Date.now();
  if(ok===false){ state.locais = JSON.parse(antes); toast('Não foi possível salvar o salão agora. Confira a internet e toque em Salvar de novo.'); renderMesas(); return; }
  mesasArrumando = false; mesaRascunho = null; mesaEditSel = null; mesaAreasNovas = [];
  logAction('Salão arrumado: '+n+' mesas');
  toast('Salão salvo. Os outros aparelhos mostram assim em até 30 segundos.');
  renderMesas();
}
function mesaEditar(campo, valor){
  const m = mesaRascunho && mesaRascunho[mesaEditSel]; if(!m) return;
  if(campo==='giro') m.giro = m.giro ? 0 : 90;
  else if(campo==='fora') m.fora = true;
  else m[campo] = campo==='cadeiras' ? Number(valor) : valor;
  if(campo==='area'){ mesaArea = valor; }
  if(campo==='fora') mesaEditSel = null;
  renderMesas();
}
function mesaVoltarAoSalao(id){
  const m = mesaRascunho && mesaRascunho[id]; if(!m) return;
  m.fora = false; m.area = mesaAreaAtual(); m.x = 30; m.y = 30; mesaEditSel = id; renderMesas();
}
function mesaNovaArea(){
  openModal('Nova área', `<div class="field"><label for="mpArea">Nome da área</label><input id="mpArea" maxlength="30" placeholder="Ex.: Varanda, Piscina, Mezanino"></div>
    <div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="primary" onclick="mesaNovaAreaOk()">Criar área</button></div>`);
  setTimeout(()=>{ const i = document.getElementById('mpArea'); if(i) i.focus(); }, 50);
}
function mesaNovaAreaOk(){
  const v = String((document.getElementById('mpArea')||{}).value||'').trim().replace(/\s+/g,' ');
  if(!v){ toast('Digite o nome da área.'); return; }
  if(!mesaAreas().includes(v)) mesaAreasNovas.push(v);
  mesaArea = v; mesaEditSel = null; closeModal(); renderMesas();
  toast('Área '+v+' criada. Escolha uma mesa e troque a área dela no painel.');
}
function mesaPainelEdicaoHtml(){
  const l = mesasCadastradas().find(x=>x.id===mesaEditSel), m = l && mesaRascunho[l.id];
  if(!m) return `<div class="mesa-painel mp-painel"><p class="sub">Toque numa mesa para mudar o formato, as cadeiras e a área.</p>${mesaForaHtml()}</div>`;
  const chips = (campo, opcoes, atual)=>`<div class="mp-chips" role="group">${opcoes.map(([v,t])=>`<button type="button" class="${String(v)===String(atual)?'active':''}" aria-pressed="${String(v)===String(atual)}" onclick="mesaEditar(${jsArg(campo)},${jsArg(v)})">${h(t)}</button>`).join('')}</div>`;
  return `<div class="mesa-painel mp-painel"><div class="mesa-painel-topo"><b>${h(l.nome)}</b><button class="cp-close" type="button" onclick="mesaEditSel=null;renderMesas()" aria-label="Fechar">×</button></div>
    <span class="mp-rot">FORMATO</span>${chips('forma',[['quadrada','Quadrada'],['redonda','Redonda'],['comprida','Comprida']], m.forma)}
    <span class="mp-rot">CADEIRAS</span>${chips('cadeiras',[[2,'2'],[4,'4'],[6,'6'],[8,'8']], m.cadeiras)}
    <span class="mp-rot">ÁREA</span>${chips('area', mesaAreas().map(a=>[a,a]), m.area||MESA_AREA_PADRAO)}
    <div class="mp-acoes"><button type="button" class="op-btn" onclick="mesaEditar('giro')">Girar</button><button type="button" class="op-btn" onclick="mesaEditar('fora')">Tirar do salão</button></div>${mesaForaHtml()}</div>`;
}
function mesaForaHtml(){
  const fora = mesasCadastradas().filter(l=>mesaRascunho[l.id] && mesaRascunho[l.id].fora);
  return fora.length ? `<span class="mp-rot">FORA DO SALÃO</span><div class="mp-chips">${fora.map(l=>`<button type="button" onclick="mesaVoltarAoSalao(${jsArg(l.id)})">${h(mesaRotulo(l.nome))}</button>`).join('')}</div><p class="sub">Toque para pôr de volta nesta área.</p>` : '';
}
// Arrastar: o rascunho guarda a posição; o toque sem arrastar escolhe a mesa. Encaixa de 10 em 10 px.
function mesaLigarArrastar(raiz){
  const planta = raiz.querySelector('.mp-editando'); if(!planta) return;
  planta.querySelectorAll('.mp-mesa').forEach(el=>{
    el.addEventListener('pointerdown', ev=>{
      const id = el.dataset.id, m = mesaRascunho && mesaRascunho[id]; if(!m) return;
      ev.preventDefault(); el.setPointerCapture(ev.pointerId);
      const k = Number(planta.closest('.mp-wrap').dataset.k)||1, x0 = ev.clientX, y0 = ev.clientY, mx = m.x, my = m.y; let andou = false;
      mesaArrastando = true; el.classList.add('mp-pegando');
      const mover = e=>{ const dx = (e.clientX-x0)/k, dy = (e.clientY-y0)/k; if(Math.abs(dx)+Math.abs(dy)>4) andou = true;
        m.x = Math.max(0, Math.round((mx+dx)/10)*10); m.y = Math.max(0, Math.round((my+dy)/10)*10); el.style.left = m.x+'px'; el.style.top = m.y+'px'; };
      const soltar = ()=>{ el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', soltar); el.removeEventListener('pointercancel', soltar);
        mesaArrastando = false; mesaEditSel = id; renderMesas(); };
      el.addEventListener('pointermove', mover); el.addEventListener('pointerup', soltar); el.addEventListener('pointercancel', soltar);
    });
  });
}
// Os outros aparelhos com Mesas aberta (caixa ou card Mesa do garçom) releem os locais a cada 30 s: o salão arrumado
// aparece sem recarregar. Não relê arrumando, arrastando, em Locais/Áreas nem logo depois de salvar aqui.
setInterval(async ()=>{
  try{
    if(typeof currentUser==='undefined' || !currentUser || mesasArrumando || mesaArrastando || Date.now()-mesaSalvoEm < 20000) return;
    const gc = document.getElementById('garcomApp'), noGarcom = gc && gc.classList.contains('show') && typeof gcModoHome!=='undefined' && gcModoHome==='mesa' && gcFlow && gcFlow.step==='home';
    if(activeView!=='mesas' && !noGarcom) return;
    const r = await storageApi.get(STORE.locais); if(!r) return;
    const v = JSON.parse(r.value); if(!Array.isArray(v) || JSON.stringify(v)===JSON.stringify(state.locais||[])) return;
    if(mesasArrumando || mesaArrastando || Date.now()-mesaSalvoEm < 20000) return;
    state.locais = v;
    if(noGarcom){ if(!document.querySelector('#modalRoot .modal')) gcRenderHome(); } else renderMesas();
  }catch(e){ /* sem rede: fica o que tem */ }
}, 30000);
