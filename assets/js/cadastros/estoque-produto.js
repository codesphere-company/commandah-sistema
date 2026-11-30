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
function insumoVendeSemEstoque(id){ const i = (state.insumos||[]).find(x=>x && x.id===id); return !!(i && i.vendeSemEstoque); }
