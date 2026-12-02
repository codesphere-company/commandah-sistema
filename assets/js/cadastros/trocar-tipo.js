/* ============ TROCAR TIPO: PRODUTO <-> PRODUTO POR TAMANHO ============
   02/12 (pedido do dono): um botão para trocar sempre que precisar. O tamanho escolhido vira o preço único (ou
   recebe o preço único) e leva junto ficha, opções, código de barras e o insumo do estoque, que não muda de
   quantidade. Os outros tamanhos ficam guardados no produto (tamanhosGuardados) e voltam desligados na próxima
   troca para a mesma grade. */
let trocaTipo = null; // { pid, gradeId, sizeId }

function ttGrades(){ return (state.complementos||[]).filter(c=>c && c.recordKind==='grade' && c.active!==false && (c.sizes||[]).length).sort((a,b)=>String(a.nome||'').localeCompare(String(b.nome||''),'pt-BR')); }
function ttCopia(x){ return JSON.parse(JSON.stringify(x)); }
function ttOpcoes(lista, marcado){ return lista.map(x=>`<option value="${h(x.id)}" ${x.id===marcado?'selected':''}>${h(x.nome||x.sigla||'')}</option>`).join(''); }
// Comanda aberta: cancelar o item depois da troca devolveria o estoque errado.
function ttImpedimento(p){
  const aberta = state.sales.find(s=>s.status==='open' && !s.canceled && (s.items||[]).some(i=>i.productId===p.id && !i.canceled));
  if(aberta) return 'Este produto está numa comanda aberta'+(aberta.orderNumber?' (pedido #'+aberta.orderNumber+')':'')+'. Feche ou cancele o item antes de trocar.';
  if(productKind(p)==='tamanho' || p.gradeId) return '';
  const combos = state.products.filter(c=>c.id!==p.id && (c.comboProductIds||[]).includes(p.id));
  if(combos.length) return 'Este produto faz parte do combo '+combos.map(c=>c.name).join(', ')+'. Tire ele do combo antes.';
  if(typeof isWeighedProduct==='function' && isWeighedProduct(p)) return 'Produto vendido por peso não pode ter tamanhos.';
  if(!ttGrades().length) return 'Cadastre uma grade de tamanhos antes de trocar.';
  return '';
}
function abrirTrocarTipo(pid){
  const p = state.products.find(x=>x.id===(pid||selectedProductId));
  productOptionsOpen = false;
  if(!p){ toast('Selecione um produto para trocar o tipo.'); return; }
  if(!requirePerm('produtos')) return;
  if(productKind(p)==='combo'){ toast('Combo não troca de tipo.'); return; }
  const motivo = ttImpedimento(p); if(motivo){ toast(motivo); return; }
  if(productKind(p)==='tamanho' || p.gradeId){
    const tams = tamanhosDoProduto(p);
    trocaTipo = { pid:p.id, gradeId:null, sizeId:tams.length ? tams[0].id : null };
  } else {
    const g = p.tamanhosGuardados, grades = ttGrades(), grade = grades.find(x=>g && x.id===g.gradeId) || grades[0];
    trocaTipo = { pid:p.id, gradeId:grade.id, sizeId:((grade.sizes.find(s=>g && s.id===g.sizeId))||grade.sizes[0]).id };
  }
  openModal('Trocar tipo — '+p.name, '<div id="ttCorpo"></div>');
  ttDesenhar();
}
function ttMudarGrade(id){ const g = ttGrades().find(x=>x.id===id); if(!g || !trocaTipo) return; trocaTipo.gradeId = id; trocaTipo.sizeId = g.sizes[0].id; ttDesenhar(); }
function ttDesenhar(){
  const el = document.getElementById('ttCorpo'), p = trocaTipo && state.products.find(x=>x.id===trocaTipo.pid); if(!el || !p) return;
  let corpo;
  if(trocaTipo.gradeId){
    const grade = ttGrades().find(x=>x.id===trocaTipo.gradeId);
    corpo = `<p class="sub">Vira Produto por Tamanho. O preço de hoje (${fmt(p.price)}), a ficha, o código de barras e o estoque vão para o tamanho escolhido. Os outros tamanhos ficam desligados até você ligar e pôr o preço.</p>
      <div class="field"><label for="ttGrade">Grade de tamanhos</label><select id="ttGrade" onchange="ttMudarGrade(this.value)">${ttOpcoes(ttGrades(), trocaTipo.gradeId)}</select></div>
      <div class="field"><label for="ttTam">Tamanho que recebe o preço de hoje</label><select id="ttTam" onchange="trocaTipo.sizeId=this.value">${ttOpcoes(grade.sizes, trocaTipo.sizeId)}</select></div>`;
  } else {
    const tams = tamanhosDoProduto(p).map(t=>({ id:t.id, nome:t.nome+' — '+fmt(p.sizes[t.id].price) }));
    corpo = tams.length
      ? `<p class="sub">Vira Produto de preço único. O preço, a ficha, o código de barras e o estoque são os do tamanho escolhido.${tams.length>1?' Os outros tamanhos saem da venda e o estoque deles fica pausado. Eles voltam, desligados, se você trocar de novo para a mesma grade.':''}</p>
        <div class="field"><label for="ttTam">Tamanho que fica</label><select id="ttTam" onchange="trocaTipo.sizeId=this.value">${ttOpcoes(tams, trocaTipo.sizeId)}</select></div>`
      : '<p class="sub">Este produto não tem tamanho ligado. Só o tipo muda; preço, ficha e estoque ficam como estão.</p>';
  }
  el.innerHTML = corpo+'<div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><span style="flex:1"></span><button class="consumer-save" onclick="ttConfirmar()">Trocar tipo</button></div>';
}
// O insumo 1:1 muda de lugar (produto <-> tamanho) sem mexer na quantidade. Se já houver outro no lugar, ele sai, pausado.
function ttMoverInsumo(p, ins, sizeId){
  const ocupa = sizeId ? insumoDoTamanho(p, sizeId) : insumoDoProduto(p);
  if(ocupa && ocupa.id!==ins.id){ ocupa.active = false; delete ocupa.produtoId; delete ocupa.tamanhoId; }
  if(sizeId) ins.tamanhoId = sizeId; else delete ins.tamanhoId;
}
function ttParaProduto(p, sizeId){
  const sz = sizeId && p.sizes ? p.sizes[sizeId] : null;
  if(sz){
    const ins = tamanhoControlado(p, sizeId) ? insumoDoTamanho(p, sizeId) : null;
    Object.keys(p.sizes).forEach(id=>{ if(id!==sizeId && tamanhoControlado(p, id)) insumoDoTamanho(p, id).active = false; });
    if(ins) ttMoverInsumo(p, ins, null);
    p.tamanhosGuardados = { gradeId:p.gradeId, sizeId, sizes:ttCopia(p.sizes) };
    p.price = Number(sz.price)||0;
    p.recipe = ttCopia(sz.recipe||[]); p.groups = ttCopia(sz.groups||[]);
    if(sz.channels) p.channels = ttCopia(sz.channels);
    if(sz.barcode) p.barcode = sz.barcode;
    if(Number(sz.cost)>0) p.manualCost = Number(sz.cost);
  }
  p.kind = 'produto'; p.gradeId = null; p.sizes = {};
}
function ttParaTamanho(p, gradeId, sizeId){
  const grade = ttGrades().find(x=>x.id===gradeId), g = p.tamanhosGuardados && p.tamanhosGuardados.gradeId===gradeId ? p.tamanhosGuardados.sizes : {};
  const ins = produtoControlado(p) ? insumoDoProduto(p) : null, sizes = {};
  grade.sizes.forEach(s=>{
    const v = g[s.id] ? ttCopia(g[s.id]) : { price:0, cost:0, channels:ttCopia(p.channels||{}), recipe:[], groups:[] };
    const r = v.recipe||[], it = r.length===1 ? state.insumos.find(i=>i.id===r[0].insumoId) : null;
    if(it && it.produtoId && (it.produtoId!==p.id || it.tamanhoId!==s.id)) v.recipe = []; // ficha 1:1 que hoje é de outro (ex.: produto duplicado)
    v.active = false;
    sizes[s.id] = v;
  });
  if(ins) ttMoverInsumo(p, ins, sizeId);
  Object.assign(sizes[sizeId], { price:Number(p.price)||0, cost:Number(p.manualCost)||0, active:true, channels:ttCopia(p.channels||{}), recipe:ttCopia(p.recipe||[]), groups:ttCopia(p.groups||[]) });
  if(p.barcode) sizes[sizeId].barcode = p.barcode; else delete sizes[sizeId].barcode;
  Object.assign(p, { kind:'tamanho', gradeId, sizes, recipe:[], groups:[], barcode:'' });
  delete p.tamanhosGuardados;
}
const ttConfirmar = singleFlight('ttConfirmar', async function(){
  const t = trocaTipo, p = t && state.products.find(x=>x.id===t.pid); if(!p) return;
  const motivo = ttImpedimento(p); if(motivo){ toast(motivo); return; }
  if(t.gradeId) ttParaTamanho(p, t.gradeId, t.sizeId); else ttParaProduto(p, t.sizeId);
  sincronizarInsumoDoProduto(p);
  const okP = await save('products'), okI = await save('insumos');
  if(okP===false || okI===false){ toast('Não foi possível gravar agora. Recarregue a página e tente de novo.', 'error'); return; }
  logAction('Tipo trocado para '+(t.gradeId?'Produto por Tamanho':'Produto')+': '+p.name);
  trocaTipo = null; produtosTab = productKind(p); selectedProductId = p.id; closeModal(); renderAll();
  if(t.gradeId){ openProductModal(p.id); openProductSizeTab(t.sizeId); }
  toast(t.gradeId ? 'Agora é Produto por Tamanho. Ligue e ponha o preço nos outros tamanhos.' : 'Agora é Produto de preço único.');
});
