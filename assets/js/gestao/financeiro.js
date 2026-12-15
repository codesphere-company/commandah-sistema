/* ============ FINANCEIRO — TELAS REVALIDADAS ============ */
function renderSuppliers(el){
  const list=state.fornecedores||[],rows=list.length?list.map((f,index)=>`<tr data-search="${h(Object.values(f).join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))}" onclick="crudSelected.fornecedores=${jsArg(f.id)};renderSuppliers(document.getElementById('view-fornecedores'))" ondblclick="openSupplierModal(${jsArg(f.id)})" class="${crudSelected.fornecedores===f.id?'selected':''}"><td>${h(f.code||String(index+1).padStart(3,'0'))}</td><td>${h(f.nome||'—')}</td><td>${h(f.razaoSocial||'—')}</td><td>${h(f.telefone||'—')}</td><td>${h(f.telefoneSecundario||'—')}</td><td>${h(f.documento||'—')}</td><td>${h(f.email||'—')}</td><td>${h(f.cidade||'—')}</td><td>${h(f.uf||'—')}</td></tr>`).join(''):'<tr><td colspan="9" class="empty">Não há fornecedores cadastrados</td></tr>';
  el.innerHTML=`<div class="workspace-gray"><section class="op-window supplier-window"><header class="op-titlebar"><span>Fornecedores</span><span class="op-controls"><button type="button" onclick="closeOperationalWindow()" aria-label="Fechar" title="Fechar">${ICN.x}</button></span></header><div class="op-toolbar"><div class="op-search"><input id="supplierSearch" placeholder="Pesquisar aqui..."></div><div class="op-toolbar-spacer"></div><div class="pdv-menu-wrap"><button class="op-btn" onclick="toggleFinanceOptions(this)"><span class="b-ic" aria-hidden="true">${ICN.dots}</span> Opções &nbsp; <span class="b-ic b-ic-fim" aria-hidden="true">${ICN.chevronDown}</span></button></div><button class="op-btn" onclick="deleteCrudItem('fornecedores',crudSelected.fornecedores)" ${crudSelected.fornecedores?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.trash}</span> Excluir</button><button class="op-btn" onclick="editSelectedCrud('fornecedores')" ${crudSelected.fornecedores?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button><button class="op-btn primary" onclick="openSupplierModal()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo</button></div><div class="op-tabs"><button class="active">Fornecedores (${list.length})</button></div><div class="op-grid"><table><thead><tr><th>Cód. Sistema</th><th>Nome</th><th>Razão Social</th><th>Tel. Principal</th><th>Tel. Secundário</th><th>CNPJ ou CPF</th><th>E-mail</th><th>Cidade</th><th>UF</th></tr></thead><tbody id="supplierRows">${rows}</tbody></table></div><footer class="op-footer"><span>Registros: ${list.length}</span><span></span></footer></section></div>`;
  document.getElementById('supplierSearch').oninput=e=>{const q=e.target.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');document.querySelectorAll('#supplierRows tr[data-search]').forEach(r=>r.style.display=r.dataset.search.includes(q)?'':'none');};
}
// UX lote 4 (06/11): Categoria de Contas usava uma janela estreita centralizada (645 px) e a linha
// clicada não ficava marcada nem liberava o Editar; agora segue o padrão das outras listas.
// 02/12: sem nenhuma cadastrada, a tela mostrava 7 nomes que não existiam no banco, e Notas de compra e Contas a
// Pagar ficavam sem categoria para escolher. Agora a lista vazia fica vazia e o botão grava as sugestões de verdade.
// Só "Compra de mercadorias" já vem com Grupo DRE (tira a compra de estoque das despesas do DRE); as outras, o dono define.
const CONTA_CATEGORIAS_SUGERIDAS=['Administrativo - Geral','Aquisição de Bens e Equipamentos','Despesas e Utilidades Prediais','Empréstimos','Compra de mercadorias','Impostos, Taxas e Tarifas','Salários, Encargos e Benefícios'];
async function criarContaCategoriasSugeridas(){
  if(!podeEditarCatalogo()){ toast(AVISO_SO_CONSULTA); return; }
  if((state.contaCategorias||[]).length) return; // toque duplo, ou já cadastraram em outro aparelho
  state.contaCategorias = CONTA_CATEGORIAS_SUGERIDAS.map(nome=>({ id:uid(), nome, isPrincipal:true, parentId:null, grupoDre:nome==='Compra de mercadorias'?DRE_GRUPO_MERCADORIA:'' }));
  const ok = await save('contaCategorias');
  renderAll();
  if(ok) toast('Categorias criadas.');
}
function renderAccountCategories(el){const list=state.contaCategorias||[],rows=list.map(c=>`<tr class="${crudSelected.contaCategorias===c.id?'selected':''}" onclick="selectCrudRow('contaCategorias',${jsArg(c.id)})"><td style="width:30px">›</td><td>${h(c.nome)}</td></tr>`).join('')||`<tr><td colspan="2" class="empty">Nenhuma categoria cadastrada.${podeEditarCatalogo()?'<div style="margin-top:12px"><button type="button" class="op-btn" id="contaCatSugeridas" onclick="criarContaCategoriasSugeridas()">Criar categorias sugeridas</button></div>':''}</td></tr>`;el.innerHTML=`<div class="workspace-gray"><section class="op-window"><header class="op-titlebar"><span>Categoria de Contas</span><span class="op-controls"><button type="button" onclick="closeOperationalWindow()" aria-label="Fechar" title="Fechar">${ICN.x}</button></span></header><div class="op-toolbar" style="height:72px"><div class="op-toolbar-spacer"></div><button class="op-btn" onclick="excluirCategoriaContaSelecionada()" ${crudSelected.contaCategorias?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.trash}</span> Excluir</button><button class="op-btn" onclick="editSelectedCrud('contaCategorias')" ${crudSelected.contaCategorias?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button><button class="op-btn primary" onclick="openCrudModal('contaCategorias')"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo</button></div><div style="padding:0 14px 8px">Definir um Grupo DRE na categoria principal atualiza automaticamente as subcategorias</div><div class="finance-grid" style="max-height:390px;margin:0 14px 14px;width:calc(100% - 28px)"><table><thead><tr><th></th><th>Categoria de Contas</th></tr></thead><tbody>${rows}</tbody></table></div></section></div>`;}
/* ============ CONTA CORRENTE (FIADO) — FLUXO COMPLETO ============ */
/* D4, 08/11 (pedido do dono): filtro "Colaboradores" para o administrador achar quem desconta no salário. */
let fiadoFilters={hideClients:false,showZero:false,showArchived:true,onlyColab:false};
// 02/12 (pedido do dono): o consumo da venda aparece embaixo de cada lançamento do fiado. Lançamento à mão ou
// estornado não tem itens; item cancelado fica fora.
function fiadoConsumoLinhas(e){
  if(!e || e.type!=='debt' || e.reversed || !e.saleId) return [];
  const s = state.sales.find(x=>x && x.id===e.saleId); if(!s) return [];
  return (s.items||[]).filter(i=>!i.canceled).map(i=>({ texto:reportItemQty(i)+' × '+(i.name||'—'), valor:reportItemValue(i) }));
}
function fiadoConsumoHtml(e){
  const l = fiadoConsumoLinhas(e);
  return l.length ? `<ul class="fiado-consumo">${l.map(x=>`<li><span>${h(x.texto)}</span><span class="mono">${fmt(x.valor)}</span></li>`).join('')}</ul>` : '';
}
function fiadoConsumoTexto(e){ return fiadoConsumoLinhas(e).map(x=>x.texto).join('; '); }
// 08/12 (estilo C aos poucos): Conta Corrente refeita no visual A escolhido pelo dono. Os clientes ficam em grupos
// pelo atraso da dívida mais antiga ainda aberta (Mais de 60 dias / 31 a 60 / Até 30), com total no cabeçalho;
// Com crédito e Em dia vêm depois. Tocar no cliente abre a janela com saldo, ações e o histórico (estorno, Ver comanda).
let fiadoFiltro = { aba:'devem', q:'', ordem:'antigo' };
function fiadoFiltrar(campo, valor){ fiadoFiltro[campo] = valor; renderContas(); if(campo==='q'){ const i = document.getElementById('fiadoSearch'); if(i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } }
function fiadoInfoCliente(m){
  const debt = Number(m.debt)||0, abertas = debt>TOLERANCIA_CENTAVO ? fiadoOpenDebts(m) : [], desde = abertas.length ? abertas[0].at : null;
  const dias = desde ? Math.max(0, Math.floor((Date.now()-new Date(desde).getTime())/864e5)) : 0;
  const ult = (m.debtHistory||[]).filter(e=>e.type==='debt' && !e.reversed && e.at).sort((a,b)=>new Date(b.at)-new Date(a.at))[0];
  return { m, debt, desde, dias, ultima: ult ? ult.at : null };
}
function fiadoDiaBR(at){ const d = localDay(at); if(!d) return ''; const t = todayStr(); if(d===t) return 'hoje'; if(cpDias(d)===-1) return 'ontem'; return d.slice(8,10)+'/'+d.slice(5,7); }
function fiadoLinha(x){
  const m = x.m, devendo = x.debt>TOLERANCIA_CENTAVO, credito = x.debt<-TOLERANCIA_CENTAVO;
  const cor = !devendo ? (credito ? 'ag-ok' : '') : x.dias>60 ? 'ag-ruim' : x.dias>30 ? 'ag-aviso' : 'ag-info-c';
  const sub = devendo ? ['Deve desde '+fiadoDiaBR(x.desde), x.ultima ? 'última compra '+fiadoDiaBR(x.ultima) : ''] : credito ? ['Crédito para usar nas próximas compras'] : [x.ultima ? 'Última compra '+fiadoDiaBR(x.ultima) : 'Sem compras no fiado'];
  if(m.archived) sub.push('arquivado'); if(memberIsColaborador(m)) sub.push('colaborador');
  const sit = devendo ? x.dias+(x.dias===1?' dia':' dias') : credito ? 'Crédito' : 'Em dia';
  const bts = devendo ? `<button type="button" class="ag-bt" onclick="event.stopPropagation();openWhatsAppCollection(${jsArg(m.id)})">Cobrar</button><button type="button" class="ag-bt ag-prim" onclick="event.stopPropagation();window.selectedFiadoMemberId=${jsArg(m.id)};openFiadoEntry('payment')">Receber</button>` : '';
  return `<div class="ag-row ag-clicavel${window.selectedFiadoMemberId===m.id?' ag-sel':''}" data-fiado-cliente="${h(m.id)}" onclick="fiadoAbrirCliente(${jsArg(m.id)})"><div class="ag-blk"><b class="fiado-cota">${h(m.code||'—')}</b><small>Cota</small></div><div class="ag-info"><div class="ag-t1">${h(m.name)}${cobFiadoSelo(m) /* t-rec2: selo do link de Pix aberto */}</div><div class="ag-t2">${h(sub.filter(Boolean).join(' · '))}</div></div><div class="ag-valor"><b class="${cor}">${fmt(Math.abs(x.debt))}</b><small class="${cor}">${sit}</small></div>${bts}</div>`;
}
function renderFiado(el){
  const all = state.members||[], mes = todayStr().slice(0,7);
  const q = semAcento(fiadoFiltro.q).trim().toLowerCase(), soNum = /^\d+$/.test(q); // 01/12: só números = cota exata (12 não traz 112)
  const naBusca = m => !q || (soNum ? String(m.code||'').trim().toLowerCase()===q : semAcento([m.name, m.code].join(' ')).toLowerCase().includes(q));
  const ativos = all.filter(m=>!m.archived);
  const conta = { devem: ativos.filter(m=>Number(m.debt)>TOLERANCIA_CENTAVO), credito: ativos.filter(m=>Number(m.debt)<-TOLERANCIA_CENTAVO), colab: ativos.filter(m=>memberIsColaborador(m)), todos: ativos, arquivados: all.filter(m=>m.archived) };
  const lista = (conta[fiadoFiltro.aba]||conta.devem).filter(naBusca).map(fiadoInfoCliente);
  const ord = fiadoFiltro.ordem==='saldo' ? (a,b)=>b.debt-a.debt : fiadoFiltro.ordem==='nome' ? (a,b)=>String(a.m.name).localeCompare(String(b.m.name),'pt-BR') : (a,b)=>b.dias-a.dias || b.debt-a.debt;
  const grupo = (nome, cls, l)=>l.length ? `<section class="ag-grupo"><div class="ag-gh"><h2 class="${cls}">${nome}</h2><span class="ag-t2">${l.length} ${l.length===1?'cliente':'clientes'}</span><span class="ag-gtot ${cls}">${fmt(Math.abs(l.reduce((s,x)=>s+x.debt,0)))}</span></div><div class="ag-card">${l.slice().sort(ord).map(fiadoLinha).join('')}</div></section>` : '';
  const dev = lista.filter(x=>x.debt>TOLERANCIA_CENTAVO);
  const grupos = grupo('Mais de 60 dias','ag-ruim', dev.filter(x=>x.dias>60)) + grupo('31 a 60 dias','ag-aviso', dev.filter(x=>x.dias>30 && x.dias<=60)) + grupo('Até 30 dias','ag-info-c', dev.filter(x=>x.dias<=30))
    + grupo('Com crédito','ag-ok', lista.filter(x=>x.debt<-TOLERANCIA_CENTAVO)) + grupo('Em dia','', lista.filter(x=>Math.abs(x.debt)<=TOLERANCIA_CENTAVO));
  const devAll = conta.devem.map(fiadoInfoCliente), soma = l=>l.reduce((s,x)=>s+x.debt,0);
  const recebidoMes = all.reduce((s,m)=>s+(m.debtHistory||[]).filter(e=>e.type==='payment' && !e.reversed && e.method!=='credito' && localDay(e.at).slice(0,7)===mes).reduce((t,e)=>t+(Number(e.value)||0),0),0);
  const sel = all.find(m=>m.id===window.selectedFiadoMemberId);
  const abas = [['devem','Devem'],['credito','Com crédito'],['colab','Colaboradores'],['todos','Todos'],['arquivados','Arquivados']].map(([k,t])=>`<button type="button" role="tab" aria-selected="${fiadoFiltro.aba===k}" class="${fiadoFiltro.aba===k?'on':''}" onclick="fiadoFiltrar('aba',${jsArg(k)})">${t}<span class="ag-n">${conta[k].length}</span></button>`).join('');
  el.innerHTML = `<div class="ag-tela"><div class="ag-topo"><div class="ag-topo-tit"><p class="ag-kicker">${h((d=>d.charAt(0).toUpperCase()+d.slice(1))(new Date(todayStr()+'T12:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})))}</p></div>
    <div class="ag-acoes ag-menu-pai"><button type="button" class="op-btn" onclick="toggleFiadoOptions(this)"><span class="b-ic" aria-hidden="true">${ICN.dots}</span> Opções</button><button type="button" class="op-btn" onclick="openFiadoAgingModal()">Saldos em atraso</button>${cobFiadoAtivo()?`<button type="button" class="op-btn" data-cob-todos onclick="cobFiadoTodos()"><span class="b-ic" aria-hidden="true">${ICN.send}</span> Cobrar todos</button>`:''}${hasPerm('contas')?`<button type="button" class="op-btn" onclick="fiadoAcaoTopo('debt')"><span class="b-ic" aria-hidden="true">${ICN.minus}</span> Lançar fiado</button>`:''}<button type="button" class="op-btn primary" onclick="fiadoAcaoTopo('payment')"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Receber</button></div></div>
    <div class="ag-card ag-resumo"><div><span class="ag-t2">A receber</span><b>${fmt(soma(devAll))}</b></div><div><span class="ag-t2">Clientes devendo</span><b>${devAll.length}</b></div><div><span class="ag-t2">Mais de 60 dias</span><b class="ag-ruim">${fmt(soma(devAll.filter(x=>x.dias>60)))}</b></div><div><span class="ag-t2">Recebido em ${NC_MESES_CP[+mes.slice(5,7)-1]}</span><b class="ag-ok">${fmt(recebidoMes)}</b></div></div>
    <div class="ag-barra"><div class="ag-seg" role="tablist" aria-label="Clientes">${abas}</div></div>
    <div class="ag-barra"><input id="fiadoSearch" class="ag-busca" type="search" value="${h(fiadoFiltro.q)}" placeholder="Nome ou cota…" aria-label="Pesquisar cliente" oninput="fiadoFiltrar('q',this.value)"><select aria-label="Ordem" onchange="fiadoFiltrar('ordem',this.value)"><option value="antigo" ${fiadoFiltro.ordem==='antigo'?'selected':''}>Mais antigo primeiro</option><option value="saldo" ${fiadoFiltro.ordem==='saldo'?'selected':''}>Maior saldo</option><option value="nome" ${fiadoFiltro.ordem==='nome'?'selected':''}>Nome</option></select></div>
    <div id="fiadoCustomers" class="ag-grupos">${grupos || `<div class="ag-card"><p class="ag-vazio">${q?'Nenhum cliente com essa busca.':fiadoFiltro.aba==='devem'?'Ninguém devendo no fiado.':'Nenhum cliente para mostrar.'}</p></div>`}</div>
    ${grupos?'<p class="ag-t2 fiado-dica">Toque no cliente para ver o histórico, lançar fiado ou estornar.</p>':''}</div>`;
  if(sel && document.getElementById('fiadoClienteJanela')) fiadoAbrirCliente(sel.id); // janela aberta: redesenha com o saldo novo
}
function fiadoAcaoTopo(tipo){
  const m = (state.members||[]).find(x=>x.id===window.selectedFiadoMemberId);
  if(!m){ toast('Toque num cliente primeiro.'); return; }
  if(tipo==='payment' && !(Number(m.debt)>TOLERANCIA_CENTAVO)){ toast(m.name+' não está devendo.'); return; }
  openFiadoEntry(tipo);
}
function fiadoHistoricoHtml(selected){
  const history = Array.isArray(selected.debtHistory) ? selected.debtHistory : [];
  const rows = history.length ? history.map(x=>`<tr class="${x.reversed?'reversed':''}"><td>${h(x.at?dataHoraBR(x.at):'—')}</td><td>${h(x.reason||'Lançamento')}${x.reversed?' (Estornado)':''}${fiadoConsumoHtml(x)}${x.type==='debt'&&x.saleId&&state.sales.some(s=>s&&s.id===x.saleId)?`<button type="button" class="op-mini fiado-ver" onclick="verComandaConsulta(${jsArg(x.saleId)})">Ver comanda</button> <button type="button" class="op-mini fiado-ver" onclick="imprimirComandaCompleta(${jsArg(x.saleId)})">Imprimir comanda</button>`:''}</td><td>${x.type==='debt'?fmt(x.value):''}</td><td>${x.type==='payment'?fmt(x.value):''}</td><td title="${h(x.info||x.user||'')}">ⓘ</td><td>${x.reversed||!hasPerm('contas')?'':`<button class="op-mini" aria-label="Estornar" onclick="reverseFiadoEntry(${jsArg(selected.id)},${jsArg(x.id)})">↩</button>`}</td></tr>`).join('') : '<tr><td colspan="6" class="empty">Nenhum lançamento para este cliente.</td></tr>';
  return `<div class="finance-grid fiado-history"><table><thead><tr><th>Data</th><th>Histórico</th><th>Fiado</th><th>Pago</th><th>Info</th><th>Estornar</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function fiadoAbrirCliente(id){
  const m = (state.members||[]).find(x=>x.id===id); if(!m) return;
  window.selectedFiadoMemberId = id;
  document.querySelectorAll('[data-fiado-cliente]').forEach(r=>r.classList.toggle('ag-sel', r.dataset.fiadoCliente===id));
  const x = fiadoInfoCliente(m), devendo = x.debt>TOLERANCIA_CENTAVO, credito = x.debt<-TOLERANCIA_CENTAVO;
  const chip = devendo ? `<span class="ag-chip ${x.dias>60?'pagamento':x.dias>30?'sangria':'venda'}">Deve há ${x.dias} ${x.dias===1?'dia':'dias'}</span>` : credito ? '<span class="ag-chip entrada">Com crédito</span>' : '<span class="ag-chip">Em dia</span>';
  const b = (cond, attrs, ic, txt, prim)=>cond ? `<button type="button" class="op-btn${prim?' primary':''}" ${attrs}>${ic?`<span class="b-ic" aria-hidden="true">${ic}</span> `:''}${txt}</button>` : '';
  const acoes = b(devendo, `onclick="openFiadoEntry('payment')"`, ICN.plus, 'Receber', true)
    + b(hasPerm('contas'), `onclick="openFiadoEntry('debt')"`, ICN.minus, 'Lançar fiado')
    + b(devendo, `onclick="openWhatsAppCollection(${jsArg(m.id)})"`, ICN.send, 'Cobrar via WhatsApp')
    + (devendo ? cobFiadoBotoes(m).replace(/<button class="op-btn" data-cob-todos[\s\S]*$/, '') : '')
    + b(true, 'data-fiado-credito-mais onclick="openFiadoEntry(\'payment\',\'credito\')"', ICN.plus, 'Adicionar crédito')
    + b(credito && hasPerm('contas'), 'data-fiado-credito-menos onclick="openFiadoEntry(\'debt\',\'credito\')"', ICN.minus, 'Remover crédito')
    + b(true, 'onclick="openFiadoStatementModal()"', '', 'Extrato do período');
  openModal(m.name, `<div id="fiadoClienteJanela" class="fiado-cliente"><div class="fiado-cli-topo"><div>${chip}<p class="ag-t2">Cota ${h(m.code||'—')}${memberIsColaborador(m)?' · colaborador':''}${m.archived?' · arquivado':''}${devendo?' · deve desde '+h(fiadoDiaBR(x.desde)):''}${cobFiadoSelo(m)}</p></div><div class="fiado-cli-saldo"><span class="ag-t2">${credito?'Crédito':'Saldo'}</span><b class="${devendo?'ag-ruim':credito?'ag-ok':''}">${fmt(Math.abs(x.debt))}</b></div></div>
    <div class="fiado-cli-acoes">${acoes}</div>${fiadoHistoricoHtml(m)}</div>
    <div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button></div>`);
  const md = document.querySelector('#modalRoot .modal'); if(md) md.classList.add('fiado-cliente-modal');
  if(typeof applyFiadoStatementSettings==='function') applyFiadoStatementSettings();
}
/* PROD-07 (decisão do dono: extrato e lista de atraso; cobrança quando quiser).
   Sem limite de fiado, a dívida cresce sem ciclo de cobrança. Agora há:
   - extrato por período de um sócio, com saldo anterior e saldo linha a linha;
   - lista de saldos em atraso: para cada devedor, a dívida mais antiga ainda em aberto
     (os pagamentos quitam primeiro as dívidas mais antigas) e há quantos dias está aberta. */
function fiadoOpenDebts(member){
  const entries = (member.debtHistory||[]).filter(e=>!e.reversed).slice().sort((a,b)=>new Date(a.at)-new Date(b.at));
  const queue = []; let credit = 0;
  for(const e of entries){
    let v = Number(e.value)||0;
    if(e.type==='debt'){ const use=Math.min(credit,v); credit-=use; v-=use; if(v>0.004) queue.push({at:e.at, remaining:v, saleId:e.saleId||null}); }
    else { while(v>0.004 && queue.length){ const q=queue[0], use=Math.min(q.remaining,v); q.remaining-=use; v-=use; if(q.remaining<=0.004) queue.shift(); } credit+=v; }
  }
  return queue;
}
function fiadoAgingRows(){
  const now = Date.now();
  return (state.members||[]).filter(m=>!m.archived && Number(m.debt)>TOLERANCIA_CENTAVO).map(m=>{
    const open = fiadoOpenDebts(m), oldest = open.length ? open[0].at : null;
    const days = oldest ? Math.max(0, Math.floor((now-new Date(oldest).getTime())/86400000)) : 0;
    return { m, debt:Number(m.debt)||0, oldest, days, bucket: days>60?'60+':days>30?'31-60':'0-30' };
  }).sort((a,b)=>b.days-a.days || b.debt-a.debt);
}
function openFiadoAgingModal(){
  const rows = fiadoAgingRows();
  const sum = k => rows.filter(r=>r.bucket===k).reduce((t,r)=>t+r.debt,0), cnt = k => rows.filter(r=>r.bucket===k).length;
  const chip = (k,label,cls) => `<div class="aging-chip ${cls}"><span>${label}</span><b class="mono">${fmt(sum(k))}</b><small>${cnt(k)} ${cnt(k)===1?'sócio':'sócios'}</small></div>`;
  openModal('Saldos em atraso', `<div class="aging-body">
    <div class="aging-chips">${chip('0-30','Até 30 dias','ok')}${chip('31-60','31 a 60 dias','warn')}${chip('60+','Mais de 60 dias','late')}</div>
    <div class="finance-grid aging-grid"><table><thead><tr><th>Sócio</th><th>Saldo</th><th>Em aberto desde</th><th>Dias</th></tr></thead><tbody>${rows.length?rows.map(r=>`<tr class="aging-${r.bucket==='60+'?'late':r.bucket==='31-60'?'warn':'ok'}" onclick="window.selectedFiadoMemberId=${jsArg(r.m.id)};closeModal();renderContas()" title="Abrir o fiado deste sócio"><td>${h(r.m.name)}${r.m.code?` <span class="sub">· Cota ${h(r.m.code)}</span>`:''}</td><td class="mono">${fmt(r.debt)}</td><td>${r.oldest?new Date(r.oldest).toLocaleDateString('pt-BR'):'—'}</td><td class="mono">${r.days}</td></tr>`).join(''):'<tr><td colspan="4" class="empty">Nenhum sócio com saldo devedor.</td></tr>'}</tbody></table></div>
    <div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button><button class="consumer-save" onclick="exportFiadoAgingCsv()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar (CSV)</button></div>
  </div>`, true);
  document.querySelector('#modalRoot .modal').classList.add('aging-modal');
}
function exportFiadoAgingCsv(){
  const rows = fiadoAgingRows();
  downloadCsvFile('fiado-em-atraso-'+todayStr()+'.csv', [['Sócio','Cota','Telefone','Saldo','Em aberto desde','Dias','Faixa'], ...rows.map(r=>[r.m.name, r.m.code||'', r.m.phone||'', csvMoney(r.debt), r.oldest?new Date(r.oldest).toLocaleDateString('pt-BR'):'', r.days, r.bucket==='60+'?'Mais de 60 dias':r.bucket==='31-60'?'31 a 60 dias':'Até 30 dias'])]);
}
function fiadoStatementData(member, from, to){
  const entries = (member.debtHistory||[]).filter(e=>!e.reversed).slice().sort((a,b)=>new Date(a.at)-new Date(b.at));
  const sign = e => (e.type==='debt'?1:-1)*(Number(e.value)||0);
  let before = 0; const inside = [];
  for(const e of entries){ const d = localDay(e.at); if(from && d<from) before += sign(e); else if(!to || d<=to) inside.push(e); }
  let bal = before; const lines = inside.map(e=>{ bal += sign(e); return {e, bal}; });
  const fiado = inside.filter(e=>e.type==='debt').reduce((t,e)=>t+(Number(e.value)||0),0);
  const pago = inside.filter(e=>e.type!=='debt').reduce((t,e)=>t+(Number(e.value)||0),0);
  return { before, lines, fiado, pago, after: bal };
}
/* D4, 08/11 (pedido do dono): baixa "Descontado do salário" (method 'salario', grafia exata que o banco aceita).
   Só o administrador, e só para cliente colaborador. Não entra dinheiro: não lança no caixa. */
function podeBaixaSalario(m){ return isAdminUser() && memberIsColaborador(m); }
// 09/11 (pedido do dono): lançamento novo guarda o método estável ('pix', 'forma:x'); os antigos guardam o
// rótulo ('Pix', 'Dinheiro', 'Cartão'). Nome que não é de forma conhecida (texto antigo livre) aparece como está.
function fiadoMethodLabel(method){
  if(method==='salario') return 'Descontado do salário';
  if(!method) return '';
  const n = normalizarMetodo(method);
  return (formaPorMetodo(n) || formaPagamento(n)) ? methodLabel(n) : method;
}
function openFiadoStatementModal(){
  const m = state.members.find(x=>x.id===window.selectedFiadoMemberId); if(!m){ toast('Selecione um sócio.'); return; }
  const first = new Date(); first.setDate(1);
  openModal('Extrato do fiado — '+m.name, `<div class="statement-body">
    <div class="statement-filter"><div class="field"><label>De</label><input id="stFrom" type="date" value="${localDay(first)}"></div><div class="field"><label>Até</label><input id="stTo" type="date" value="${todayStr()}"></div><button class="op-btn primary" onclick="renderFiadoStatement()">Ver extrato</button></div>
    <div id="stResult"></div>
    <div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button><button class="consumer-save" onclick="exportFiadoPeriodCsv()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar (CSV)</button>${podeBaixaSalario(m)?`<button class="consumer-save" id="stSalarioBtn" onclick="openFiadoEntry('payment','salario')" ${Number(m.debt)>0?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.check}</span> Descontado do salário</button>`:''}</div>
  </div>`, true);
  document.querySelector('#modalRoot .modal').classList.add('statement-modal');
  renderFiadoStatement();
}
function renderFiadoStatement(){
  const m = state.members.find(x=>x.id===window.selectedFiadoMemberId), box = document.getElementById('stResult'); if(!m||!box) return;
  const from = document.getElementById('stFrom').value, to = document.getElementById('stTo').value;
  const d = fiadoStatementData(m, from, to);
  box.innerHTML = `<div class="statement-sum"><div><span>Saldo anterior</span><b class="mono">${fmt(d.before)}</b></div><div><span>Fiado no período</span><b class="mono">${fmt(d.fiado)}</b></div><div><span>Pago no período</span><b class="mono">${fmt(d.pago)}</b></div><div class="statement-final"><span>Saldo no fim</span><b class="mono">${fmt(d.after)}</b></div></div>
    <div class="finance-grid statement-grid"><table><thead><tr><th>Data</th><th>Histórico</th><th>Fiado</th><th>Pago</th><th>Saldo</th></tr></thead><tbody>${d.lines.length?d.lines.map(({e,bal})=>`<tr><td>${new Date(e.at).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'})}</td><td>${h(e.reason||'Lançamento')}${e.method&&fiadoMethodLabel(e.method)!==e.reason?` <span class="sub">· ${h(fiadoMethodLabel(e.method))}</span>`:''}${fiadoConsumoHtml(e)}</td><td class="mono">${e.type==='debt'?fmt(e.value):''}</td><td class="mono">${e.type!=='debt'?fmt(e.value):''}</td><td class="mono">${fmt(bal)}</td></tr>`).join(''):'<tr><td colspan="5" class="empty">Nenhum lançamento no período.</td></tr>'}</tbody></table></div>`;
}
function exportFiadoPeriodCsv(){
  const m = state.members.find(x=>x.id===window.selectedFiadoMemberId); if(!m) return;
  const from = document.getElementById('stFrom').value, to = document.getElementById('stTo').value, d = fiadoStatementData(m, from, to);
  downloadCsvFile('extrato-fiado-'+(m.code||m.name).toString().replace(/[^\w-]+/g,'_')+'-'+from+'-a-'+to+'.csv', [['Data','Histórico','Forma','Fiado','Pago','Saldo','Consumo'], ['','Saldo anterior','','','',csvMoney(d.before),''], ...d.lines.map(({e,bal})=>[dataHoraBR(e.at), e.reason||'Lançamento', fiadoMethodLabel(e.method), e.type==='debt'?csvMoney(e.value):'', e.type!=='debt'?csvMoney(e.value):'', csvMoney(bal), fiadoConsumoTexto(e)])]);
}
function toggleFiadoOptions(button){let menu=button.parentElement.querySelector('.finance-options-menu');if(menu){menu.remove();return;}menu=document.createElement('div');menu.className='finance-options-menu fiado-options consumer-group-menu';menu.innerHTML=`<b>Lista de Clientes</b><button onclick="renderAll()"><span class="b-ic" aria-hidden="true">${ICN.refresh}</span> Atualizar</button><button onclick="exportFiadoClientListCsv()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar para Excel</button><button onclick="printFiadoSection('clientes')"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button><b>Extrato</b><button onclick="renderAll()"><span class="b-ic" aria-hidden="true">${ICN.refresh}</span> Atualizar</button><button onclick="exportFiadoStatementCsv()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar para Excel</button><button onclick="printFiadoSection('extrato')"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button><button onclick="openFiadoStatementOptions()"><span class="b-ic" aria-hidden="true">${ICN.dots}</span> Mais Opções...</button>`;button.parentElement.appendChild(menu);}
function openFiadoStatementOptions(){const settings=state.settings.fiadoStatement||{showUser:false,maxEntries:60};openModal('Opções do Extrato',`<div class="consumer-form-frame fiado-statement-options"><b>Exibir no Extrato</b><label><input id="fiadoShowUser" type="checkbox" ${settings.showUser?'checked':''}> Usuário que fez a movimentação</label><div class="field"><label>Quantidade máxima de lançamentos</label><input id="fiadoMaxEntries" type="number" min="1" max="1000" value="${Number(settings.maxEntries)||60}"></div></div><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button><button class="consumer-save" id="fiadoOptionsSave"><span class="b-ic" aria-hidden="true">${ICN.refresh}</span> Atualizar</button></div>`);document.querySelector('#modalRoot .modal').classList.add('finance-record-modal','fiado-options-modal');document.getElementById('fiadoOptionsSave').onclick=()=>{state.settings.fiadoStatement={showUser:document.getElementById('fiadoShowUser').checked,maxEntries:Math.max(1,parseInt(document.getElementById('fiadoMaxEntries').value,10)||60)};save('settings');closeModal();renderAll();toast('Opções do extrato atualizadas.');};}
function exportFiadoClientListCsv(){const rows=[['Cliente','Saldo Atual','Situação'],...state.members.map(m=>[m.name,csvMoney(m.debt),m.archived?'Arquivado':Number(m.debt)>0?'Devedor':Number(m.debt)<0?'Crédito':'Regular'])];downloadCsv('lista-clientes-fiado.csv',rows);}
function exportFiadoStatementCsv(){const m=state.members.find(x=>x.id===window.selectedFiadoMemberId);if(!m){toast('Selecione um cliente.');return;}const limit=Number(state.settings.fiadoStatement&&state.settings.fiadoStatement.maxEntries)||60,showUser=!!(state.settings.fiadoStatement&&state.settings.fiadoStatement.showUser),header=['Data','Histórico','Forma','Fiado','Pago','Info',...(showUser?['Usuário']:[]),'Consumo'],rows=[header,...(m.debtHistory||[]).slice(0,limit).map(x=>[dataHoraBR(x.at),x.reason||'',fiadoMethodLabel(x.method),x.type==='debt'?csvMoney(x.value):'',x.type==='payment'?csvMoney(x.value):'',x.info||'',...(showUser?[x.user||'']:[]),fiadoConsumoTexto(x)])];downloadCsv('extrato-fiado-'+String(m.name).replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.csv',rows);}
function printFiadoSection(section){document.body.dataset.printFiado=section;window.print();setTimeout(()=>delete document.body.dataset.printFiado,200);}
function applyFiadoStatementSettings(){if(contasTab!=='fiado')return;const table=document.querySelector('.fiado-history table');if(!table)return;const settings=state.settings.fiadoStatement||{showUser:false,maxEntries:60},rows=[...table.querySelectorAll('tbody tr')];rows.forEach((row,index)=>{if(index>=Number(settings.maxEntries||60))row.remove();if(settings.showUser&&row.cells.length>=5){const m=state.members.find(x=>x.id===window.selectedFiadoMemberId),entry=m&&m.debtHistory&&m.debtHistory[index];if(entry&&entry.user)row.cells[4].textContent=entry.user;}});}
function openFiadoEntry(type,preset){if(type==='debt'?!hasPerm('contas'):!(hasPerm('contas')||hasPerm('receber-fiado'))){toast('Sem permissão para o seu perfil. Fale com um administrador.');return;}const m=state.members.find(x=>x.id===window.selectedFiadoMemberId);if(!m){toast('Selecione um cliente.');return;}/* D4: "Descontado do salário" só aparece para admin + colaborador; preset 'salario' (botão do extrato) já escolhe a forma com o saldo inteiro, e o valor pode ser trocado (baixa parcial). *//* 05/12 (dono): preset 'credito' = botões Adicionar/Remover crédito da Conta Corrente. Adicionar é um pagamento (forma, entra no caixa) que vira crédito sem a pergunta de valor errado; Remover é um lançamento de dívida limitado ao crédito que o cliente tem (ajuste, sem mexer no caixa; só administrador). *//* 10/12 (dono): preset 'comprovante' = botão da faixa do WhatsApp. O cliente já pagou no Pix do clube: valor = dívida, forma Pix, sem maquininha e sem "vai levar mais". */const ehCredito=preset==='credito',porComprovante=preset==='comprovante',creditoAtual=Math.max(0,-arredondaCentavos(Number(m.debt)||0));if(ehCredito&&type==='debt'&&creditoAtual<=TOLERANCIA_CENTAVO){toast(m.name+' não tem crédito para remover.');return;}const salario=type==='payment'&&!ehCredito&&podeBaixaSalario(m),usaSalario=salario&&preset==='salario';const formasFiado=formasSemDinheiroSePreciso(formasNoFiado());if(type==='payment'&&!formasFiado.length&&!salario){toast('Ligue uma forma de pagamento em Formas de pagamento para receber fiado.');return;}openModal(ehCredito?(type==='debt'?'Remover crédito':'Adicionar crédito'):type==='debt'?'Registrar Dívida':usaSalario?'Descontado do salário':'Registrar Pagamento',`<div class="fiado-entry"><div class="fiado-client-summary"><b>${h(m.name)}</b><span>Saldo atual: <strong>${fmt(m.debt)}</strong></span></div><div class="row"><div class="field"><label>Data / Hora</label><input id="fiadoAt" type="datetime-local" value="${new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)}"></div><div class="field"><label>Valor</label><input id="fiadoValue" type="number" min="0.01" step="0.01" value="${(usaSalario||porComprovante)&&Number(m.debt)>0?Number(m.debt).toFixed(2):ehCredito&&type==='debt'?creditoAtual.toFixed(2):''}"></div></div>${type==='payment'?`<div class="field"><label>Forma de Pagamento</label><select id="fiadoMethod">${formasFiado.map(f=>`<option value="${h(f.method)}" ${porComprovante&&(formaPorMetodo(f.method)||{}).tipo==='pix'?'selected':''}>${h(f.nome)}</option>`).join('')}${salario?`<option value="salario" ${usaSalario?'selected':''}>Descontado do salário</option>`:''}</select></div>`:''}<div class="field"><label>Histórico / Motivo${type==='payment'?' (opcional)':''}</label><input id="fiadoReason" value="${ehCredito?(type==='debt'?'Crédito removido':'Crédito adicionado'):porComprovante?'Pix por comprovante no WhatsApp':''}" placeholder="${type==='payment'?'Opcional — informe a descrição do pagamento':'Informe a descrição do lançamento'}"></div><div class="field"><label>Observação</label><textarea id="fiadoInfo"></textarea></div></div><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button><button class="consumer-save" id="fiadoSave"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div>`);document.querySelector('#modalRoot .modal').classList.add('finance-record-modal','fiado-entry-modal');const entryId=uid(),saveBtn=document.getElementById('fiadoSave'),methodSel=document.getElementById('fiadoMethod');if(methodSel&&salario)methodSel.onchange=()=>{const v=document.getElementById('fiadoValue');if(methodSel.value==='salario'&&!v.value&&Number(m.debt)>0)v.value=Number(m.debt).toFixed(2);};saveBtn.onclick=async ()=>{if(saveBtn.disabled)return;const value=parseFloat(document.getElementById('fiadoValue').value),reason=document.getElementById('fiadoReason').value.trim(),at=document.getElementById('fiadoAt').value;if(!Number.isFinite(value)||value<=0||!at||(type==='debt'&&!reason)){toast(type==='debt'?'Informe data, valor e histórico.':'Informe data e valor.');return;}if(ehCredito&&type==='debt'&&value>creditoAtual+TOLERANCIA_CENTAVO){toast('O cliente tem '+fmt(creditoAtual)+' de crédito. Não dá para remover mais que isso.');return;}const passa=()=>arredondaCentavos(value-Math.max(0,Number(m.debt)||0));if(type==='payment'&&passa()>TOLERANCIA_CENTAVO&&methodSel&&methodSel.value==='salario'){toast('O desconto no salário não pode superar o saldo devedor.');return;}
  /* OP-05: trava o botão enquanto grava (duplo clique lançava duas vezes) e mostra a falha.
     O id do lançamento é o mesmo em todas as tentativas deste modal: um retry depois de
     resposta perdida não duplica no extrato. Só lança no caixa e fecha depois de gravar. */
  const method=type==='payment'?document.getElementById('fiadoMethod').value:'';
  /* OP-07 (decisão do dono: bloquear): dinheiro recebido com o caixa fechado não entrava em nenhum fechamento. */
  if(method==='salario'&&!podeBaixaSalario(m)){toast('Só o administrador dá baixa no salário, e só de colaborador.');return;}
  if(type==='payment'&&method!=='salario'&&(formaPorMetodo(method)||{}).tipo==='dinheiro'&&!state.cashSession){toast('Abra o caixa para receber em dinheiro. Pix ou cartão podem ser lançados com o caixa fechado.');return;}
  /* caixa por operador (13/11): recebimento entra no turno do caixa; turno travado não recebe (em nenhuma forma) */
  if(type==='payment'&&method!=='salario'&&caixaTravadoAqui()){toast(textoCaixaTravado());return;}
  saveBtn.disabled=true;
  /* 02/12 (pedido do dono): pagamento maior que a dívida é aceito; o que passa vira crédito (saldo negativo), que abate
     sozinho na próxima venda. Confere o saldo no servidor e pede confirmação, para valor digitado errado não virar crédito. */
  let credito=0;
  if(type==='payment'&&method!=='salario'){
    if(passa()>TOLERANCIA_CENTAVO||Number(m.debt)>0){try{await MembersStore.refreshOne(m.id);}catch(e){}}
    credito=passa();
    if(credito>TOLERANCIA_CENTAVO&&!ehCredito){const jaTem=Math.max(0,-(Number(m.debt)||0));const ok=await askConfirm({title:'Deixar '+fmt(credito)+' de crédito?',message:'A dívida é '+fmt(Math.max(0,Number(m.debt)||0))+' e o pagamento é '+fmt(value)+'. O que passa fica de crédito para '+m.name+(m.code?' (cota '+m.code+')':'')+' e é abatido na próxima compra.'+(jaTem>TOLERANCIA_CENTAVO?' Já há '+fmt(jaTem)+' de crédito.':''),confirmLabel:'Receber e deixar crédito',cancelLabel:'Voltar',danger:false});if(!ok){saveBtn.disabled=false;return;}}
    else credito=0;
    if(caixaTravadoAqui()){saveBtn.disabled=false;toast(textoCaixaTravado());return;}
  }
  /* 04/12 (pedido do dono): fiado pago em cartão/Pix vai direto para a maquininha ligada (TEF) e só lança aprovado. */
  /* 04/12 (dono): antes de lançar (e da maquininha), pergunta se vai levar mais alguma coisa (lança junto na Ficha). */
  const noAppGarcom=!!(document.getElementById('garcomApp')&&document.getElementById('garcomApp').classList.contains('show'));
  if(type==='payment'&&method!=='salario'&&!ehCredito&&!porComprovante&&typeof perguntarLevarMais==='function'&&(noAppGarcom||hasPerm('balcao'))&&state.cashSession&&state.cashSession.status==='open'){ /* 04/12 (dono): toda forma e todo valor; só não no caixa fechado e no garçom. 05/12 (dono): o app do garçom é uma camada (#garcomApp) sobre a tela, activeView nunca é 'garcom'; o "Sim" trocava para a Ficha por baixo e o app voltava ao início sem pedir. No app, o "Sim" abre os produtos do próprio app (gcComFiado) e o fiado vai junto no Cobrar; fora do app, só quem tem a Ficha */
    const lev=await perguntarLevarMais(m,value);
    if(lev==='voltar'){saveBtn.disabled=false;return;}
    if(lev==='sim'){saveBtn.disabled=false;if(noAppGarcom&&typeof gcComFiado==='function')gcComFiado(m);else irParaFichaComFiado(m);return;}
  }
  let maqFiado;
  if(type==='payment'&&method!=='salario'&&!porComprovante&&typeof cobrarFiadoNaMaquininha==='function'){maqFiado=await cobrarFiadoNaMaquininha(method,value,m,entryId);if(maqFiado===null){saveBtn.disabled=false;return;}}
  const debtAntes=Number(m.debt)||0; // etapa 4 do WhatsApp: pagamento que zera a conta manda "consumo liberado"
  try{const savedId=await MembersStore.recordDebtEntry(m.id,type,value,{id:entryId,reason:reason||(method==='salario'?'Descontado do salário':type==='payment'?'Pagamento'+(credito?' (crédito de '+fmt(credito)+')':''):''),info:document.getElementById('fiadoInfo').value.trim(),method,at:new Date(at).toISOString(),...(type==='payment'&&method!=='salario'?taxaDaForma(method):{})/* t-taxa: taxa e prazo da forma na hora do recebimento */,...(maqFiado&&maqFiado.taxaPct!=null?{taxaPct:maqFiado.taxaPct,prazoDias:maqFiado.prazoDias}:{}),...(maqFiado?{info:[document.getElementById('fiadoInfo').value.trim(),maqFiado.maquininhaNome+(maqFiado.bandeira?' · '+maqFiado.bandeira:'')+(maqFiado.nsu?' · NSU '+maqFiado.nsu:'')].filter(Boolean).join(' — ')}:{})});if(!savedId){toast('Cliente não encontrado. Recarregue a tela.');return;}
    // D4: descontado do salário não é dinheiro recebido: fica só no extrato, fora do caixa.
    if(type==='payment'&&method!=='salario')recordFiadoPaymentInCash(m,value,method,savedId);
    if(maqFiado&&maqFiado.cobrancaId)recebimentosChamar({acao:'vincular',ids:[maqFiado.cobrancaId],vinculo:'fiado:'+savedId}).then(r=>{if(r&&r.falha)console.warn('[fiado maquininha] vincular:',r.falha);});
  }catch(e){console.error('Falha ao gravar lançamento de fiado',e);toast(e&&e.code==='42501'?'O servidor não deixou este usuário gravar. Fale com um administrador.':e&&e.code?'O servidor recusou a gravação (código '+e.code+'). Fale com um administrador.':'Não foi possível gravar agora. Confira a internet e tente de novo.','erro');return;}
  finally{saveBtn.disabled=false;}
  logAction(`${ehCredito?(type==='debt'?'Crédito removido':'Crédito adicionado'):type==='debt'?'Dívida':method==='salario'?'Descontado do salário':'Pagamento de fiado'}: ${m.name} — ${fmt(value)}`);closeModal();renderAll();toast(credito?fmt(credito)+' de crédito para '+m.name+'.':'Conta corrente atualizada.');runAfterFiadoPaid(m,type);if(type==='payment'&&typeof fiadoWaAposPagamento==='function')fiadoWaAposPagamento(m.id,debtAntes);};}
async function reverseFiadoEntry(memberId,entryId){if(!hasPerm('contas')){toast('Só o administrador estorna lançamento de fiado.');return;}const m=state.members.find(x=>x.id===memberId),entry=m&&Array.isArray(m.debtHistory)?m.debtHistory.find(x=>x.id===entryId):null;if(!entry||entry.reversed)return;/* caixa por operador (13/11): o estorno mexe no caixa; travado não */if(entry.type==='payment'&&entry.method!=='salario'&&caixaTravadoAqui()){toast(textoCaixaTravado());return;}if(!await confirmarAcao('Estornar este lançamento?'))return;
  try{await MembersStore.reverseDebtEntry(memberId,entryId,currentUser.name);}
  catch(e){console.error('Falha ao estornar fiado',e);toast(e&&e.code?'O servidor recusou o estorno (código '+e.code+'). Fale com um administrador.':'Não foi possível estornar agora. Confira a internet e tente de novo.','erro');return;}
  // D4: a baixa no salário nunca entrou no caixa; o estorno também não mexe nele.
  if(entry.type==='payment'&&entry.method!=='salario')reverseFiadoPaymentInCash(m,entry);
  logAction('Estorno de fiado: '+m.name+' — '+fmt(entry.value));renderAll();toast('Lançamento estornado.');}
reverseFiadoEntry = singleFlight('reverseFiadoEntry', reverseFiadoEntry);
// Valor em reais para CSV: vírgula decimal, como o Excel em português lê (o separador é ';').
function csvMoney(v){ return (Number(v)||0).toFixed(2).replace('.',','); }
function downloadCsv(filename,rows){const csv='\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

