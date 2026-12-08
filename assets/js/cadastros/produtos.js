/* ============ PRODUTOS (com ficha técnica) ============ */
let tempRecipe = [];
function effectiveProductRecipe(product,seen){
  if(!product)return [];
  const visited=seen||new Set();if(visited.has(product.id))return [];visited.add(product.id);
  const quantities={};
  (product.recipe||[]).forEach(r=>quantities[r.insumoId]=(quantities[r.insumoId]||0)+(Number(r.qty)||0));
  (product.comboProductIds||[]).forEach(id=>effectiveProductRecipe(state.products.find(x=>x.id===id),new Set(visited)).forEach(r=>quantities[r.insumoId]=(quantities[r.insumoId]||0)+(Number(r.qty)||0)));
  return Object.entries(quantities).map(([insumoId,qty])=>({insumoId,qty}));
}
function productCost(p){ return effectiveProductRecipe(p).reduce((sum,r)=>{ const ins=state.insumos.find(i=>i.id===r.insumoId); return sum + (ins?ins.costPerUnit*r.qty:0); },0); }
// venda por peso, 05/11: kg disponíveis. Sem ficha técnica = Infinity (a venda nunca bloqueia); com ficha, sem Math.floor.
// t-estoque (revisão final): insumo de produto controlado (vendeSemEstoque) nunca limita a disponibilidade.
function receitaQueLimita(r){ return (r||[]).filter(x=>!(typeof insumoVendeSemEstoque==='function' && insumoVendeSemEstoque(x.insumoId))); }
function weighedAvailableKg(p){
  const recipe=receitaQueLimita(effectiveProductRecipe(p));if(!recipe.length) return Infinity;
  return Math.min(...recipe.map(r=>{ const ins=state.insumos.find(i=>i.id===r.insumoId); return ins&&Number(r.qty)>0 ? ins.stock / r.qty : 0; }));
}
function productAvailable(p){
  // 01/12 (pedido do dono): produto com estoque controlado que chega a zero fica esgotado (some da venda) e volta
  // sozinho quando entra estoque (contagem ou nota). Antes vendia mesmo sem estoque (t-estoque).
  if(typeof produtoControlado==='function' && produtoControlado(p)) return produtoEsgotado(p) ? 0 : Infinity;
  if(isWeighedProduct(p)) return weighedAvailableKg(p);
  if(p&&p.gradeId&&p.sizes){
    // Grade: disponível se algum tamanho ativo tem estoque (item sintético sem opções).
    const ids=Object.keys(p.sizes).filter(id=>p.sizes[id]&&p.sizes[id].active!==false);
    let best=0;
    ids.forEach(id=>{
      if(typeof tamanhoControlado==='function' && tamanhoControlado(p,id)){ if(!tamanhoEsgotado(p,id)) best=Infinity; return; } // 01/12: tamanho esgotado não conta
      const r=receitaQueLimita(itemRecipe(p,{customization:{v:2,sizeId:id,groups:[]}}));
      const n=r.length?Math.floor(Math.min(...r.map(x=>{ const ins=state.insumos.find(i=>i.id===x.insumoId); return ins&&Number(x.qty)>0 ? ins.stock / x.qty : (Number(x.qty)>0?0:Infinity); }))):Infinity;
      if(n>best) best=n;
    });
    return ids.length?best:0;
  }
  const recipe=receitaQueLimita(effectiveProductRecipe(p));if(!recipe.length) return Infinity;
  return Math.floor(Math.min(...recipe.map(r=>{ const ins=state.insumos.find(i=>i.id===r.insumoId); return ins ? ins.stock / r.qty : 0; })));
}
function productAvailability(p){return productAvailable(p);}
// t-estoque: na lista de Produtos, o controlado mostra o estoque do insumo (pode ser negativo).
function estoqueOuDisponivel(p){ const e = typeof estoqueDoProduto==='function' ? estoqueDoProduto(p) : null; return e!==null ? e : productAvailable(p); }
let produtosTab = 'produto';
let selectedProductId = null;
let productOptionsOpen = false;
// A tela é redesenhada a cada clique numa linha (botões Editar/Duplicar/Estoque); a busca
// digitada fica guardada aqui para não sumir.
let productSearchQuery = '';
function applyProductSearch(){
  const q = productSearchQuery.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  document.querySelectorAll('#productRows tr[data-search]').forEach(r=>r.style.display=r.dataset.search.includes(q)?'':'none');
}
function productKind(p){ return p.kind==='tamanho'||p.kind==='combo' ? p.kind : 'produto'; }
function setProdutosTab(kind){ produtosTab=kind; selectedProductId=null; productOptionsOpen=false; renderProdutos(); }
// Clique só marca a linha, sem redesenhar a lista: redesenhar jogava a rolagem para o topo e o
// segundo clique do duplo clique abria o produto que ficava sob o mouse (relato do dono, 06/11/2026).
function selectProductRow(id){
  selectedProductId=id;
  const rows=document.querySelectorAll('#productRows tr[data-id]');
  if(!rows.length){ renderProdutos(); return; }
  rows.forEach(r=>r.classList.toggle('selected', r.dataset.id===id));
  document.querySelectorAll('#view-produtos [data-needs-selection]').forEach(b=>{ b.disabled=false; });
  document.querySelector('#view-produtos .op-sel')?.classList.add('tem'); // 25/11 (padrão, lote 7): mostra a barra de seleção
}
// Excluir produto (pedido do dono, 06/11/2026). Venda guarda nome e preço do item, então o histórico
// continua nos relatórios. Barrado quando o produto está num combo (o combo perderia a composição) ou
// numa comanda aberta (cancelar item, NFC-e e estoque ainda leem o cadastro dele).
async function deleteSelectedProduct(){
  productOptionsOpen=false;
  if(!requirePerm('produtos')) return;
  const p=state.products.find(x=>x.id===selectedProductId);
  if(!p){ toast('Selecione um produto para excluir.'); return; }
  const combos=state.products.filter(c=>c.id!==p.id&&(c.comboProductIds||[]).includes(p.id));
  if(combos.length){ toast('Este produto faz parte do combo '+combos.map(c=>c.name).join(', ')+'. Tire ele do combo antes de excluir.'); return; }
  const aberta=state.sales.find(s=>s.status==='open'&&!s.canceled&&(s.items||[]).some(i=>i.productId===p.id&&!i.canceled));
  if(aberta){ toast('Este produto está numa comanda aberta'+(aberta.orderNumber?' (pedido #'+aberta.orderNumber+')':'')+'. Feche ou cancele o item antes de excluir.'); return; }
  if(!await confirmarAcao('Excluir o produto "'+p.name+'"?',{message:'Não dá para desfazer. As vendas antigas continuam nos relatórios. Para tirar da venda só por um tempo, marque o produto como pausado no cadastro.'})) return;
  state.products=state.products.filter(x=>x.id!==p.id);
  selectedProductId=null;
  save('products');
  if(typeof pausarInsumoDoProduto==='function' && pausarInsumoDoProduto(p.id)) save('insumos'); // t-estoque: o insumo do produto fica, pausado (histórico)
  logAction('Produto excluído: '+p.name+(p.code?' (cód. '+p.code+')':''));
  renderAll();
  toast('Produto excluído.');
}
function editSelectedProduct(){ if(!selectedProductId){ toast('Selecione um produto para editar.'); return; } openProductModal(selectedProductId); }
function openSelectedProductStock(){
  if(!selectedProductId){toast('Selecione um produto para consultar o estoque.');return;}
  const p=state.products.find(x=>x.id===selectedProductId);if(!p)return;
  const recipe=effectiveProductRecipe(p),availability=productAvailable(p);
  const rows=recipe.map(r=>{const i=state.insumos.find(x=>x.id===r.insumoId),qty=Number(r.qty)||0,stock=Number(i&&i.stock)||0;return `<tr><td>${h(i&&i.name||'Insumo removido')}</td><td>${qty} ${h(i&&i.unit||'')}</td><td>${stock} ${h(i&&i.unit||'')}</td><td>${qty>0?Math.floor(stock/qty):0}</td><td>${fmt((Number(i&&i.costPerUnit)||0)*qty)}</td><td>${stock<=Number(i&&i.minStock)?'Estoque baixo':'Disponível'}</td></tr>`}).join('');
  openModal('Estoque — '+p.name,`<div class="grid3" style="padding:12px"><div class="stat"><div class="lbl">Disponibilidade estimada</div><div class="val">${availability===Infinity?'—':Math.max(0,availability)}</div></div><div class="stat"><div class="lbl">Estoque mínimo</div><div class="val">${Number(p.minStock)||0}</div></div><div class="stat"><div class="lbl">Custo completo</div><div class="val" style="font-size:18px">${fmt(productCost(p))}</div></div></div>${productKind(p)==='combo'?`<p class="sub" style="padding:0 12px">Composição: ${(p.comboProductIds||[]).map(id=>h((state.products.find(x=>x.id===id)||{}).name||'Produto removido')).join(', ')||'não configurada'}</p>`:''}<div class="finance-grid" style="height:360px"><table><thead><tr><th>Insumo</th><th>Consumo por venda</th><th>Estoque atual</th><th>Rendimento</th><th>Custo</th><th>Situação</th></tr></thead><tbody>${rows||'<tr><td colspan="6" class="empty">Produto sem ficha técnica calculável.</td></tr>'}</tbody></table></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="op-btn" onclick="closeModal();switchView('insumos')">Abrir Insumos</button><button class="consumer-save" onclick="openProductStockAdjustment(${jsArg(p.id)})">Ajustar estoque</button></div>`,true);
  document.querySelector('#modalRoot .modal').classList.add('app-config-modal');
}
function openProductStockAdjustment(productId){
  closeModal();const p=state.products.find(x=>x.id===productId),recipe=effectiveProductRecipe(p);if(!p||!recipe.length){toast('Cadastre uma ficha técnica para ajustar os insumos deste produto.');return;}
  openModal('Ajustar Estoque — '+p.name,`<div class="consumer-form-frame"><p class="sub">Informe quantas unidades completas deseja adicionar. A composição total do produto ou combo será aplicada aos insumos.</p><div class="field"><label>Unidades do produto</label><input id="productStockUnits" type="number" min="0.001" step="0.001" value="1"></div><div class="field"><label>Motivo</label><input id="productStockReason" placeholder="Inventário, compra ou correção"></div></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="consumer-save" onclick="saveProductStockAdjustment(${jsArg(productId)})"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Registrar entrada</button></div>`);document.querySelector('#modalRoot .modal').classList.add('finance-record-modal');
}
function saveProductStockAdjustment(productId){
  const p=state.products.find(x=>x.id===productId),units=parseFloat(document.getElementById('productStockUnits').value),reason=document.getElementById('productStockReason').value.trim();if(!p||!Number.isFinite(units)||units<=0||!reason){toast('Informe unidades e motivo.');return;}
  effectiveProductRecipe(p).forEach(r=>{const i=state.insumos.find(x=>x.id===r.insumoId);if(!i)return;const qty=units*Number(r.qty||0),before=Number(i.stock)||0;i.stock=before+qty;state.stockMovements.unshift({id:uid(),type:'entrada',name:i.name,insumoName:i.name,productId:p.id,operation:productKind(p)==='combo'?'Ajuste pela composição do combo':'Ajuste por produto',before,qty,after:i.stock,note:reason,user:currentUser.name,at:new Date().toISOString()});});save('insumos');save('stockMovements');closeModal();renderAll();toast('Entrada proporcional registrada.');
}
function toggleProductOptions(){ productOptionsOpen=!productOptionsOpen; renderProdutos(); }
// 04/12 (pedido do dono): o menu Opções fecha ao clicar fora dele (ou com Esc), sem precisar tocar de novo no botão.
if(typeof document.addEventListener==='function'){
  document.addEventListener('mousedown', e=>{
    if(!productOptionsOpen || !e.target.closest) return;
    if(e.target.closest('.product-options-menu') || e.target.closest('[onclick="toggleProductOptions()"]')) return;
    productOptionsOpen = false; if(document.querySelector('.product-options-menu')) renderProdutos();
  });
  document.addEventListener('keydown', e=>{ if(e.key==='Escape' && productOptionsOpen){ productOptionsOpen = false; renderProdutos(); } });
}
// 08/11 (pedido do dono): clicar no título da coluna ordena a lista por ela. 1º clique: crescente;
// 2º: decrescente; 3º: volta à ordem padrão (Ajustar Ordem, depois nome).
const COLUNAS_PRODUTOS = [
  ['Cód. Sistema', p=>p.code||''], ['Categoria', p=>p.category||''], ['Nome', p=>p.name||''],
  ['Preço Custo', p=>productCost(p)], ['Preço Venda', p=>Number(p.price)||0], ['Medida', p=>p.measure||'un'],
  ['Estoque', p=>{const av=estoqueOuDisponivel(p);return av===Infinity?Number.MAX_SAFE_INTEGER:av;}], ['Estoque Mín', p=>Number(p.minStock)||0],
  ['Sit. Estoque', p=>{const av=estoqueOuDisponivel(p);return av!==Infinity&&av<=(Number(p.minStock)||0)?0:1;}],
  ['Ficha Técnica', p=>(p.recipe||[]).length?0:1], ['Status Venda', p=>p.active===false?1:0], ['Cód. PDV', p=>p.pdvCode||''],
  ['NFC-e', p=>({vazio:0,semCest:1,conferir:2,ok:3})[productFiscalStatus(p)]]
];
let produtosOrdem = { col:null, dir:1 };
function ordenarProdutosPor(i){
  if(produtosOrdem.col!==i) produtosOrdem = { col:i, dir:1 };
  else if(produtosOrdem.dir===1) produtosOrdem.dir = -1;
  else produtosOrdem = { col:null, dir:1 };
  renderProdutos();
}
function compararProdutos(a,b){
  const padrao = (Number(a.sortOrder)||0)-(Number(b.sortOrder)||0)||a.name.localeCompare(b.name,'pt-BR');
  if(produtosOrdem.col===null) return padrao;
  const valor = COLUNAS_PRODUTOS[produtosOrdem.col][1], va = valor(a), vb = valor(b);
  const dif = typeof va==='number' && typeof vb==='number' ? va-vb : String(va).localeCompare(String(vb),'pt-BR',{numeric:true,sensitivity:'base'});
  return dif*produtosOrdem.dir || padrao;
}
function renderProdutos(){
  const el = document.getElementById('view-produtos');
  const gridAntes = el.querySelector('.op-grid'), rolagem = gridAntes ? gridAntes.scrollTop : 0; // redesenho mantém a rolagem
  const list = state.products.filter(p=>productKind(p)===produtosTab).sort(compararProdutos);
  const rows = list.length ? list.map(p=>{
    const av = estoqueOuDisponivel(p); const cost = productCost(p); const min=Number(p.minStock)||0; // S5 (auditoria de design): selo só nas exceções (Baixo, Pausado, Conferir, Sem código); o normal é texto.
    return `<tr data-id="${h(p.id)}" data-search="${h(((p.code||'')+' '+(p.category||'')+' '+p.name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))}" class="${selectedProductId===p.id?'selected':''}" onclick="selectProductRow(${jsArg(p.id)})" ondblclick="editProduct(${jsArg(p.id)})">
      <td class="mono">${h(p.code||'—')}</td><td>${h(p.category||'—')}</td><td>${h(p.name)}</td><td class="mono">${fmt(cost)}</td><td class="mono">${fmt(p.price)}</td><td>${h(p.measure||'un')}</td>
      <td class="mono${av!==Infinity&&av<0?' low-stock':''}">${av===Infinity?'—':av}</td><td class="mono">${min}</td><td>${av!==Infinity&&av<=min?'<span class="tag tag-red">Baixo</span>':'<span class="tag-quiet">Normal</span>'}</td>
      <td>${(p.recipe||[]).length?'<span class="tag-quiet">Configurada</span>':'—'}</td><td>${p.active===false?'<span class="tag tag-gray">Pausado</span>':'<span class="tag-quiet">À venda</span>'}</td><td class="mono">${h(p.pdvCode||'—')}</td>
      <td>${{ok:'<span class="tag-quiet">OK</span>', conferir:'<span class="tag tag-gray">Conferir</span>', vazio:'<span class="tag tag-red">Sem código</span>', semCest:'<span class="tag tag-red">ST sem CEST</span>'}[productFiscalStatus(p)]}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="13" class="empty">Nenhum produto encontrado</td></tr>`;
  const avgCost=list.length?list.reduce((s,p)=>s+productCost(p),0)/list.length:0;
  const avgPrice=list.length?list.reduce((s,p)=>s+(Number(p.price)||0),0)/list.length:0;
  el.innerHTML = `<div class="workspace-gray"><section class="op-window product-window">
    <header class="op-titlebar"><span>Produtos</span><span class="op-controls"><button type="button" onclick="closeOperationalWindow()" aria-label="Fechar" title="Fechar">${ICN.x}</button></span></header>
    <div class="op-toolbar">
      <div class="op-search"><input id="productSearch" placeholder="Pesquisar aqui..." value="${h(productSearchQuery)}"></div><div class="op-toolbar-spacer"></div>
      <div style="position:relative"><button class="op-btn" onclick="toggleProductOptions()"><span class="b-ic" aria-hidden="true">${ICN.dots}</span>  Opções <span class="b-ic b-ic-fim" aria-hidden="true">${ICN.chevronDown}</span></button>${productOptionsOpen?`<div class="pdv-menu product-options-menu" style="top:48px;right:0;left:auto;min-width:270px"><button onclick="refreshProductList()"><span class="b-ic" aria-hidden="true">${ICN.refresh}</span> Atualizar Lista</button><button onclick="productOptionsOpen=false;window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button><button onclick="openProductOrderModal()"><span class="b-ic" aria-hidden="true">${ICN.swap}</span> Ajustar Ordem</button><button onclick="openFiscalBulkModal()"><span class="b-ic" aria-hidden="true">${ICN.doc}</span> Dados fiscais (NFC-e)</button><div class="menu-title">Exportar Produtos</div><button onclick="exportProductsXlsx()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Para arquivo Excel (.xlsx)</button><button onclick="exportProductsPackage()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Para arquivo Commandah (.ccprod)</button><div class="menu-title">Importar Produtos</div><button onclick="openProductImportWizard()"><span class="b-ic" aria-hidden="true">${ICN.fileIn}</span> De arquivo Excel (.xlsx)</button><button onclick="pickProductsImport('json')"><span class="b-ic" aria-hidden="true">${ICN.fileIn}</span> De arquivo Commandah (.ccprod)</button></div>`:''}</div>
      <div class="op-sel${selectedProductId?' tem':''}" role="group" aria-label="Produto selecionado"><!-- 25/11 (padrão, lote 7): ações do produto marcado; sem marcação ficam escondidas, não cinza -->
      <button class="op-btn" onclick="duplicateSelectedProduct()" data-needs-selection ${selectedProductId?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.copy}</span> Duplicar</button>
      <button class="op-btn" onclick="abrirSepararSabores()" data-needs-selection ${selectedProductId?'':'disabled'} title="Produto com pergunta de sabor, com ou sem tamanho: um produto por sabor"><span class="b-ic" aria-hidden="true">${ICN.layers}</span> Separar sabores</button>
      <button class="op-btn" onclick="abrirTrocarTipo()" data-needs-selection ${selectedProductId?'':'disabled'} title="Produto vira Produto por Tamanho, e o contrário"><span class="b-ic" aria-hidden="true">${ICN.swap}</span> Trocar tipo</button>
      <button class="op-btn" onclick="openSelectedProductStock()" data-needs-selection ${selectedProductId?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.box}</span> Estoque</button>
      <button class="op-btn" onclick="deleteSelectedProduct()" data-needs-selection ${selectedProductId?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.trash}</span> Excluir</button><button class="op-btn" onclick="editSelectedProduct()" data-needs-selection ${selectedProductId?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button>
      <button class="op-btn" onclick="deleteSelectedProduct()" data-needs-selection ${selectedProductId?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.trash}</span> Excluir</button>
      </div>
      <button class="op-btn primary" onclick="openProductModal()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo</button>
    </div>
    <div class="op-tabs">
      <button onclick="setProdutosTab('produto')" class="${produtosTab==='produto'?'active':''}">Produtos (${state.products.filter(p=>productKind(p)==='produto').length})</button>
      <button onclick="setProdutosTab('tamanho')" class="${produtosTab==='tamanho'?'active':''}">Produto por Tamanho (${state.products.filter(p=>productKind(p)==='tamanho').length})</button>
      <button onclick="setProdutosTab('combo')" class="${produtosTab==='combo'?'active':''}">Combos (${state.products.filter(p=>productKind(p)==='combo').length})</button>
    </div>
    <div class="op-grid"><table><thead><tr>${COLUNAS_PRODUTOS.map(([nome],i)=>{const ativa=produtosOrdem.col===i;return `<th class="th-ordena${ativa?' ativa':''}" aria-sort="${ativa?(produtosOrdem.dir===1?'ascending':'descending'):'none'}" title="Ordenar por ${h(nome)}" onclick="ordenarProdutosPor(${i})">${h(nome)}<span class="seta">${ativa?(produtosOrdem.dir===1?'▲':'▼'):''}</span></th>`;}).join('')}</tr></thead><tbody id="productRows">${rows}</tbody></table></div>
    <footer class="op-footer"><span>Registros: ${list.length}</span><span>Média=${fmt(avgCost)}</span><span>Média=${fmt(avgPrice)}</span></footer>
  </section></div>`;
  document.getElementById('productSearch').oninput=e=>{productSearchQuery=e.target.value;applyProductSearch();};
  applyProductSearch();
  const grid = el.querySelector('.op-grid'); if(grid) grid.scrollTop = rolagem;
}
function exportProductsXlsx(){
  productOptionsOpen=false;
  if(!window.XLSX){toast('Não foi possível carregar o gerador de planilhas — verifique sua conexão e tente de novo.');return;}
  const cols=['Cód. Sistema','Categoria','Nome','Preço Custo','Preço Venda','Medida','Estoque Mín','Status Venda','Cód. PDV','NCM','CEST','CFOP','CSOSN','Origem','Fiscal conferido'];
  const rows=state.products.map(p=>{ const f=p.fiscal||{};
    return [p.code||'',p.category||'',p.name,Number(productCost(p))||0,Number(p.price)||0,p.measure||'un',Number(p.minStock)||0,p.active===false?'Pausado':'Ativo',p.pdvCode||'',
      fiscalFmtNcm(f.ncm),fiscalFmtCest(f.cest),f.cfop||'',f.csosn||'',f.ncm?(f.origem||'0'):'',{ok:'Sim',conferir:'Não',vazio:'',semCest:'Não'}[productFiscalStatus(p)]]; });
  const ws=XLSX.utils.aoa_to_sheet([cols,...rows]);
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Produtos');
  XLSX.writeFile(wb,'produtos-'+todayStr()+'.xlsx');
  logAction('Produtos exportados em Excel (.xlsx)');
}
function exportProductsPackage(){
  productOptionsOpen=false;
  const payload={format:'commandah-produtos',version:1,exportedAt:new Date().toISOString(),products:state.products};
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));a.download='pacote-produtos-'+todayStr()+'.ccprod';a.click();URL.revokeObjectURL(a.href);logAction('Pacote de produtos exportado (.ccprod)');
}
function refreshProductList(){productOptionsOpen=false;renderProdutos();toast('Lista de produtos atualizada.');}
// 21/11: próximo Código PDV livre (maior número usado + 1). O Código PDV vai na NFC-e como código do produto. 30/11 noite: só códigos de até 6 dígitos contam (um EAN digitado no Código PDV fazia a sequência pular para 7899975803081...).
function nextPdvCode(){ const max=(state.products||[]).reduce((m,p)=>{ const n=/^\d{1,6}$/.test(String(p.pdvCode||'').trim())?Number(p.pdvCode):0; return n>m?n:m; },0); return String(max+1); }
function duplicateSelectedProduct(){productOptionsOpen=false;const source=state.products.find(p=>p.id===selectedProductId);if(!source){toast('Selecione um produto para duplicar.');return;}const copy=JSON.parse(JSON.stringify(source));copy.id=uid();if(typeof produtoControlado==='function'&&produtoControlado(source))copy.recipe=[]; /* revisão final t-estoque: a cópia não divide o estoque do original */copy.code='';copy.pdvCode=nextPdvCode();copy.name=source.name+' — Cópia';copy.sortOrder=state.products.length+1;state.products.push(copy);selectedProductId=copy.id;save('products');renderProdutos();toast('Produto duplicado. Revise o cadastro antes de utilizar.');logAction('Produto duplicado: '+source.name);}
function openProductOrderModal(){
  productOptionsOpen=false;
  const list=state.products.filter(p=>productKind(p)===produtosTab).sort((a,b)=>(Number(a.sortOrder)||0)-(Number(b.sortOrder)||0)||a.name.localeCompare(b.name,'pt-BR'));
  openModal('Ajustar Ordem dos Produtos',`<p class="sub">Defina a posição de exibição dos itens desta seção. Números menores aparecem primeiro.</p><div class="product-order-list">${list.map((p,index)=>`<div class="product-order-row"><span class="mono">${index+1}</span><span>${h(p.name)}</span><input type="number" min="1" step="1" value="${Number(p.sortOrder)||index+1}" data-product-order="${p.id}"></div>`).join('')||'<p class="empty">Nenhum produto nesta seção.</p>'}</div><div class="record-actions"><button class="op-btn" onclick="closeModal()">Voltar</button><button class="op-btn primary" onclick="saveProductOrder()">Salvar Ordem</button></div>`,true);
  document.querySelector('#modalRoot .modal').classList.add('record-modal');
}
function saveProductOrder(){
  const fields=[...document.querySelectorAll('[data-product-order]')];
  fields.sort((a,b)=>(Number(a.value)||999999)-(Number(b.value)||999999)).forEach((field,index)=>{const product=state.products.find(p=>p.id===field.dataset.productOrder);if(product)product.sortOrder=index+1;});
  save('products');closeModal();renderAll();toast('Ordem dos produtos atualizada.');logAction('Ordem manual dos produtos atualizada');
}
function renderRecipeRows(){
  const el = document.getElementById('recipeRowsList'); if(!el) return;
  el.innerHTML = tempRecipe.map((r,idx)=>`
    <div class="recipe-row">
      <select onchange="tempRecipe[${idx}].insumoId=this.value">
        ${state.insumos.map(i=>`<option value="${i.id}" ${r.insumoId===i.id?'selected':''}>${h(i.name)} (${h(i.unit)})${i.produtoId?' · estoque do produto':''}</option>`).join('')}
      </select>
      <input type="number" step="0.01" value="${r.qty}" onchange="tempRecipe[${idx}].qty=parseFloat(this.value)||0">
      <button class="btn btn-sm btn-danger" onclick="removeRecipeRow(${idx})">Remover</button>
    </div>`).join('') || `<p class="empty" style="padding:10px">Nenhum insumo vinculado ainda.</p>`;
}
function addRecipeRow(){
  if(!state.insumos.length){ toast('Cadastre insumos primeiro na aba Insumos.'); return; }
  tempRecipe.push({insumoId: state.insumos[0].id, qty:1}); renderRecipeRows();
}
function removeRecipeRow(idx){ tempRecipe.splice(idx,1); renderRecipeRows(); }
function setProductModalTab(tab){
  document.querySelectorAll('.record-tabs button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  document.querySelectorAll('.record-pane').forEach(p=>p.classList.toggle('active',p.dataset.pane===tab));
}
