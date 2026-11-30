/* ============ ESTOQUE POR PRODUTO (modelo) ============
   30/11 (t-estoque, pedido da dona do clube): "colocar a quantidade que tenho de cada produto no estoque".
   O estoque continua no insumo: cada produto controlado ganha um insumo 1 para 1 (produtoId, vendeSemEstoque:true)
   ligado pela ficha [{insumoId, qty:1}]. Decisão da dona: sem estoque, vende mesmo assim (fica negativo); o
   servidor (consume_insumos, migration 20261210000000) e o aparelho não travam a venda desses insumos.
   Só produto simples: sem tamanhos, combo, venda por peso ou ficha de receita. */
function insumoDoProduto(p){
  if(!p || !p.id) return null;
  return (state.insumos||[]).find(i=>i && i.produtoId===p.id) || null;
}
function produtoControlado(p){
  const ins = insumoDoProduto(p);
  const r = (p && Array.isArray(p.recipe)) ? p.recipe : [];
  return !!ins && r.length===1 && r[0].insumoId===ins.id && Number(r[0].qty)===1;
}
function produtoPodeControlar(p){
  if(!p || productKind(p)!=='produto') return false;
  if(typeof isWeighedProduct==='function' && isWeighedProduct(p)) return false;
  if(p.gradeId || (p.sizes && Object.keys(p.sizes).length)) return false;
  if(Array.isArray(p.comboProductIds) && p.comboProductIds.length) return false;
  const r = Array.isArray(p.recipe) ? p.recipe : [];
  return !r.length || produtoControlado(p);
}
function estoqueDoProduto(p){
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
  const ins = insumoDoProduto(p); if(!ins) return;
  ins.name = p.name; ins.minStock = Number(p.minStock)||0; ins.costPerUnit = Number(p.manualCost)||0;
}
function pausarInsumoDoProduto(produtoId){ const ins = (state.insumos||[]).find(i=>i && i.produtoId===produtoId); if(ins) ins.active = false; return !!ins; }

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
  const r = Array.isArray(prod.recipe) ? prod.recipe : [];
  if(r.length && !produtoControlado(prod)) return '';
  const pode = produtoPodeControlar(prod), on = pode && produtoControlado(prod), est = on ? estoqueDoProduto(prod) : '';
  return `<div class="est-prod">
    <label class="forma-check"><input type="checkbox" id="pCtlEstoque" ${on?'checked':''} ${pode?'':'disabled'} onchange="document.getElementById('pCtlCampos').hidden=!this.checked"> Controlar estoque deste produto</label>
    ${pode ? '' : '<small class="forma-dica">Para produto com tamanhos, use a ficha técnica de cada tamanho. Combo e venda por peso também ficam fora.</small>'}
    <div id="pCtlCampos" ${on?'':'hidden'}><div class="field"><label for="pQtdEstoque">Quantidade em estoque</label><input id="pQtdEstoque" inputmode="decimal" value="${h(String(est))}" data-orig="${h(String(est))}"></div>
      <small class="forma-dica">O número digitado vira o estoque agora. Cada venda baixa 1; entradas pelas Notas de compra somam. Sem estoque, vende mesmo assim (fica negativo).</small></div>
  </div>`;
}
