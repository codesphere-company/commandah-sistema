/* ============ ESTOQUE POR PRODUTO (modelo) ============
   30/11 (t-estoque, pedido da dona do clube): "colocar a quantidade que tenho de cada produto no estoque".
   O estoque continua no insumo: cada produto controlado ganha um insumo 1 para 1 (produtoId, vendeSemEstoque:true)
   ligado pela ficha [{insumoId, qty:1}]. Decisão da dona: sem estoque, vende mesmo assim (fica negativo); o
   servidor (consume_insumos, migration 20261210000000) e o aparelho não travam a venda desses insumos.
   Só produto simples: sem tamanhos, combo, venda por peso ou ficha de receita.
   01/12 (dono): chegou a zero, o produto (ou o tamanho) fica esgotado e some da venda; a venda em andamento ainda
   pode deixar negativo (o servidor não trava), mas ninguém escolhe o item de novo até entrar estoque. */
function insumoDoProduto(p){
  if(!p || !p.id) return null;
  return (state.insumos||[]).find(i=>i && i.produtoId===p.id && !i.tamanhoId) || null;
}
function produtoControlado(p){
  const ins = insumoDoProduto(p);
  const r = (p && Array.isArray(p.recipe)) ? p.recipe : [];
  return !!ins && r.length===1 && r[0].insumoId===ins.id && Number(r[0].qty)===1;
}
function produtoPodeControlar(p){
  if(!p || !['produto','tamanho'].includes(productKind(p))) return false; // 30/11 noite: 'tamanho' = produto com grade
  if(typeof isWeighedProduct==='function' && isWeighedProduct(p)) return false;
  if(Array.isArray(p.comboProductIds) && p.comboProductIds.length) return false;
  if(produtoTemTamanhos(p)) return tamanhosPodemControlar(p).length>0;
  const r = Array.isArray(p.recipe) ? p.recipe : [];
  return !r.length || produtoControlado(p);
}
function estoqueDoProduto(p){
  if(produtoTemTamanhos(p)){ const t = tamanhosControlados(p); return t.length ? t.reduce((a,x)=>a+estoqueDoTamanho(p,x.id),0) : null; }
  if(!produtoControlado(p)) return null;
  const n = Number(insumoDoProduto(p).stock);
  return isFinite(n) ? n : 0;
}
// Revisão final: insumo criado pela nota de compra para um produto novo de revenda vira o insumo daquele produto.
function marcarInsumoDoProdutoNovo(insumoId, produtoId){
  const ins = (state.insumos||[]).find(i=>i && i.id===insumoId);
  if(!ins || (ins.produtoId && ins.produtoId!==produtoId)) return false;
  ins.produtoId = produtoId; ins.vendeSemEstoque = true; if(ins.active===undefined) ins.active = true;
  return true;
}
function insumoVendeSemEstoque(id){ const i = (state.insumos||[]).find(x=>x && x.id===id); return !!(i && i.vendeSemEstoque); }

// ---- ligar, desligar e sincronizar (só mexem em state; quem chama grava) ----
function ligarControleEstoque(p){
  let ins = insumoDoProduto(p);
  if(!ins){
    ins = { id: uid(), name: p.name, unit: 'un', stock: 0, minStock: Number(p.minStock)||0, costPerUnit: Number(p.manualCost)||0,
      produtoId: p.id, vendeSemEstoque: true, active: true };
    (state.insumos = Array.isArray(state.insumos) ? state.insumos : []).push(ins);
  }
  ins.vendeSemEstoque = true; ins.active = true;
  p.recipe = [{ insumoId: ins.id, qty: 1 }];
  return ins;
}
function desligarControleEstoque(p){ if(produtoControlado(p)) p.recipe = []; }
function sincronizarInsumoDoProduto(p){
  tamanhosDoProduto(p).forEach(t=>{ const it = insumoDoTamanho(p, t.id); if(it) it.name = p.name+' — '+t.nome; });
  const ins = insumoDoProduto(p); if(!ins) return;
  ins.name = p.name; ins.minStock = Number(p.minStock)||0; ins.costPerUnit = Number(p.manualCost)||0;
}
function pausarInsumoDoProduto(produtoId){ let achou = false; (state.insumos||[]).forEach(i=>{ if(i && i.produtoId===produtoId){ i.active = false; achou = true; } }); return achou; }

/* ---- Estoque por tamanho (30/11 noite, pedido do dono: "Fanta com tamanho e sabor"; jeito 1 = um produto por
   sabor, com os tamanhos dentro). Cada tamanho controlado ganha o próprio insumo 1:1 (produtoId + tamanhoId,
   vendeSemEstoque) ligado pela ficha do tamanho (sizes[id].recipe = [{insumoId, qty:1}]). A venda já baixa a ficha do
   tamanho escolhido (itemRecipe), no aparelho e no servidor (consume_insumos aceita negativo nesses insumos). ---- */
function produtoTemTamanhos(p){ return !!(p && (p.gradeId || (p.sizes && Object.keys(p.sizes).length))); }
// Tamanhos da grade que existem no produto: [{id, nome, sigla, ativo}].
function tamanhosDoProduto(p){
  if(!p || !p.sizes) return [];
  const g = p.gradeId ? (state.complementos||[]).find(c=>c && c.id===p.gradeId && c.recordKind==='grade') : null;
  return ((g && g.sizes) || []).filter(s=>s && p.sizes[s.id] && p.sizes[s.id].active!==false).map(s=>({ id:s.id, nome:s.nome||s.sigla||'', sigla:s.sigla||'', ativo:p.sizes[s.id].active!==false })); // 30/11: só tamanhos ligados (o cadastro guarda os desligados da grade)
}
function insumoDoTamanho(p, sizeId){
  if(!p || !p.id || !sizeId) return null;
  return (state.insumos||[]).find(i=>i && i.produtoId===p.id && i.tamanhoId===sizeId) || null;
}
function tamanhoControlado(p, sizeId){
  const ins = insumoDoTamanho(p, sizeId), sz = p && p.sizes && p.sizes[sizeId];
  const r = sz && Array.isArray(sz.recipe) ? sz.recipe : [];
  return !!ins && r.length===1 && r[0].insumoId===ins.id && Number(r[0].qty)===1;
}
function tamanhoPodeControlar(p, sizeId){
  const sz = p && p.sizes && p.sizes[sizeId]; if(!sz) return false;
  const r = Array.isArray(sz.recipe) ? sz.recipe : [];
  return !r.length || tamanhoControlado(p, sizeId);
}
function tamanhosPodemControlar(p){ return tamanhosDoProduto(p).filter(t=>tamanhoPodeControlar(p, t.id)); }
function tamanhosControlados(p){ return tamanhosDoProduto(p).filter(t=>tamanhoControlado(p, t.id)); }
function estoqueDoTamanho(p, sizeId){
  if(!tamanhoControlado(p, sizeId)) return null;
  const n = Number(insumoDoTamanho(p, sizeId).stock);
  return isFinite(n) ? n : 0;
}
function ligarControleTamanho(p, sizeId){
  const sz = p && p.sizes && p.sizes[sizeId]; if(!sz) return null;
  const t = tamanhosDoProduto(p).find(x=>x.id===sizeId), nome = p.name+' — '+(t ? t.nome : sizeId);
  let ins = insumoDoTamanho(p, sizeId);
  if(!ins){
    ins = { id: uid(), name: nome, unit: 'un', stock: 0, minStock: 0, costPerUnit: Number(sz.cost)||0,
      produtoId: p.id, tamanhoId: sizeId, vendeSemEstoque: true, active: true };
    (state.insumos = Array.isArray(state.insumos) ? state.insumos : []).push(ins);
  }
  ins.name = nome; ins.vendeSemEstoque = true; ins.active = true;
  sz.recipe = [{ insumoId: ins.id, qty: 1 }];
  return ins;
}
// 01/12: esgotado = controlado e com estoque em zero ou negativo (some da venda até entrar estoque).
// Vale só com a chave "Tirar da venda quando o estoque chegar a zero" (settings.esgotarSemEstoque, desligada por
// padrão): quem ligou o controle e ainda não contou está com 0 e sumiria tudo da venda.
function esgotarSemEstoqueLigado(){ return !!(state.settings && state.settings.esgotarSemEstoque); }
function tamanhoEsgotado(p, sizeId){ return esgotarSemEstoqueLigado() && tamanhoControlado(p, sizeId) && !(estoqueDoTamanho(p, sizeId) > 0); }
function produtoEsgotado(p){ return esgotarSemEstoqueLigado() && produtoControlado(p) && !(estoqueDoProduto(p) > 0); }
function desligarControleTamanho(p, sizeId){ if(tamanhoControlado(p, sizeId)) p.sizes[sizeId].recipe = []; }
// Liga o controle em todos os tamanhos que podem (sem ficha própria). Devolve quantos ligou.
function ligarControleTodosTamanhos(p){ let n = 0; tamanhosPodemControlar(p).forEach(t=>{ if(!tamanhoControlado(p, t.id)){ ligarControleTamanho(p, t.id); n++; } }); return n; }
// Algum tamanho ainda pode ser ligado (para o "Controlar estoque por categoria").
function produtoTemAlgoParaLigar(p){
  if(!produtoPodeControlar(p)) return false;
  return produtoTemTamanhos(p) ? tamanhosPodemControlar(p).some(t=>!tamanhoControlado(p, t.id)) : !produtoControlado(p);
}

// Grava o estoque contado (valor absoluto) de vários insumos de uma vez: RPC ajustar_insumos na nuvem (linha travada,
// tudo ou nada), direto no state no modo local. Cada mudança vira um movimento "Ajuste de inventário".
async function ajustarEstoques(mapa, motivo){
  const ids = Object.keys(mapa||{}); if(!ids.length) return true;
  let mov = [];
  if(typeof isCloudMode==='function' && isCloudMode()){
    try{ await (saveQueues.insumos||Promise.resolve()); }catch(e){}
    const { data, error } = await supabaseClient.rpc('ajustar_insumos', { p_ajustes: mapa });
    if(error){ console.error('ajustar_insumos', error); return false; }
    mov = Array.isArray(data) ? data : [];
    mov.forEach(m=>{ const ins = state.insumos.find(i=>i.id===m.insumoId); if(ins){ ins.stock = Number(m.after); if(typeof markInsumoServerStock==='function') markInsumoServerStock(ins.id, Number(m.after)); } });
  } else {
    ids.forEach(id=>{ const ins = state.insumos.find(i=>i.id===id); if(!ins) return; const before = Number(ins.stock)||0; ins.stock = Number(mapa[id]); mov.push({ insumoId:id, before, after:ins.stock }); });
    save('insumos');
  }
  const at = new Date().toISOString(), user = currentUser ? currentUser.name : '—';
  const linhas = mov.filter(m=>Number(m.before)!==Number(m.after)).map(m=>{ const ins = state.insumos.find(i=>i.id===m.insumoId) || {};
    const before = Number(m.before), after = Number(m.after);
    return { id:uid(), insumoId:m.insumoId, name:ins.name||'', unit:ins.unit||'', type: after>before ? 'entrada' : 'saida', operation:'Ajuste de inventário',
      note: motivo||'', motivo: motivo||'', before, qty: Math.abs(Math.round((after-before)*1000)/1000), after, user, at }; });
  if(linhas.length){ state.stockMovements.unshift(...linhas); save('stockMovements'); logAction('Ajuste de inventário ('+(motivo||'estoque')+'): '+linhas.length+' item(ns)'); }
  return true;
}

// Bloco da aba Estoque do cadastro do produto. Produto com ficha de receita: não aparece; tamanhos/combo/peso: desabilitado.
function blocoControleEstoque(p){
  const prod = p || { kind:'produto', recipe:[] };
  // 30/11 noite: produto com tamanhos controla em cada tamanho (aba Tamanhos).
  if(produtoTemTamanhos(prod) || (typeof productSizesDraft!=='undefined' && productSizesDraft && productSizesDraft.gradeId))
    return '<div class="est-prod"><small class="forma-dica">Produto com tamanhos: o estoque é de cada tamanho. Na aba Tamanhos, escolha o tamanho e ligue "Controlar estoque deste tamanho".</small></div>';
  const r = Array.isArray(prod.recipe) ? prod.recipe : [];
  if(r.length && !produtoControlado(prod)) return '';
  const pode = produtoPodeControlar(prod), on = pode && produtoControlado(prod), est = on ? estoqueDoProduto(prod) : '';
  return `<div class="est-prod">
    <label class="forma-check"><input type="checkbox" id="pCtlEstoque" ${on?'checked':''} ${pode?'':'disabled'} onchange="document.getElementById('pCtlCampos').hidden=!this.checked"> Controlar estoque deste produto</label>
    ${pode ? '' : '<small class="forma-dica">Combo e venda por peso ficam fora.</small>'}
    <div id="pCtlCampos" ${on?'':'hidden'}><div class="field"><label for="pQtdEstoque">Quantidade em estoque</label><input id="pQtdEstoque" inputmode="decimal" value="${h(String(est))}" data-orig="${h(String(est))}"></div>
      <small class="forma-dica">O número digitado vira o estoque agora. Cada venda baixa 1; entradas pelas Notas de compra somam. Com a chave "Tirar da venda quando o estoque chegar a zero" (Estoque dos produtos) ligada, em zero o produto sai da venda até entrar estoque; desligada, vende mesmo assim (fica negativo).</small></div>
  </div>`;
}
