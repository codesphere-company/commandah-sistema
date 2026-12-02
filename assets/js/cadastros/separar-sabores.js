/* ============ SEPARAR SABORES EM PRODUTOS ============
   30/11 noite (pedido do dono, "jeito 1"): a FANTA tinha tamanhos e a pergunta de sabor dentro de alguns tamanhos,
   então o estoque não saía por sabor. Este botão cria um produto por sabor (FANTA LARANJA, FANTA UVA...), cada um só
   com os tamanhos marcados, copiando preço e cadastro, sem a pergunta de sabor. Depois apaga o produto original
   (decisão do dono: o histórico só vale a partir de 01/12). Estoque e código de barras ficam para cada produto novo.
   02/12 (dono): também em produto sem tamanho. Aí uma pergunta só é o sabor (as outras ficam no produto novo), e o
   valor e a ficha da opção entram no preço e na ficha do produto novo. */
let sepSabores = null; // { pid, grupos:{gid:bool}, marca:{sabor:{sizeId:bool}} }

function sepGruposDoProduto(p){
  const ids = new Set();
  Object.values(p.sizes||{}).forEach(sz=>(sz.groups||[]).forEach(r=>r && r.groupId && ids.add(r.groupId)));
  (p.groups||[]).forEach(r=>r && r.groupId && ids.add(r.groupId));
  return [...ids].map(id=>(state.complementos||[]).find(c=>c && c.id===id && c.recordKind==='optionGroup')).filter(Boolean);
}
function sepChave(s){ return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').trim().toUpperCase(); }
// Sabores (nome das opções dos grupos marcados), sem repetir.
function sepSaboresLista(p){
  const vistos = new Map();
  sepGruposDoProduto(p).filter(g=>sepSabores.grupos[g.id]).forEach(g=>(g.options||[]).forEach(o=>{
    if(!o || o.active===false) return; const k = sepChave(o.nome); if(k && !vistos.has(k)) vistos.set(k, String(o.nome).trim());
  }));
  return [...vistos.values()];
}
// Sem tamanhos: uma coluna só ("Criar") e uma pergunta só como sabor.
function sepColunas(p){ return produtoTemTamanhos(p) ? tamanhosDoProduto(p) : [{ id:'', nome:'Criar' }]; }
function sepRegra(p, gid){ return (p.groups||[]).find(r=>r && r.groupId===gid) || {}; }
function sepGrupoInicial(p, grupos){
  const unica = g=>Number(sepRegra(p, g.id).max)===1;
  return grupos.find(g=>sepChave(g.nome).includes('SABOR')) || grupos.find(unica) || grupos[0];
}
// Marcação de partida: o tamanho tem o sabor na pergunta; tamanho sem pergunta de sabor fica com o primeiro sabor.
function sepMarcacaoInicial(p){
  const sabores = sepSaboresLista(p), tams = sepColunas(p), marca = {};
  sabores.forEach((s, i)=>{
    marca[s] = {};
    if(!produtoTemTamanhos(p)){ marca[s][''] = true; return; }
    tams.forEach(t=>{
      const regras = ((p.sizes[t.id]||{}).groups||[]).map(r=>(state.complementos||[]).find(c=>c && c.id===r.groupId)).filter(g=>g && sepSabores.grupos[g.id]);
      marca[s][t.id] = regras.length ? regras.some(g=>(g.options||[]).some(o=>o && o.active!==false && sepChave(o.nome)===sepChave(s))) : i===0;
    });
  });
  return marca;
}
function abrirSepararSabores(pid){
  const p = state.products.find(x=>x.id===(pid||selectedProductId));
  productOptionsOpen = false;
  if(!p){ toast('Selecione um produto para separar.'); return; }
  if(!requirePerm('produtos')) return;
  const grupos = sepGruposDoProduto(p);
  if(!grupos.length){ toast('Este produto não tem pergunta de sabor. Ligue o grupo de sabores no cadastro do produto.'); return; }
  const inicial = produtoTemTamanhos(p) ? null : sepGrupoInicial(p, grupos).id;
  sepSabores = { pid:p.id, grupos:Object.fromEntries(grupos.map(g=>[g.id, inicial ? g.id===inicial : true])), marca:{} };
  sepSabores.marca = sepMarcacaoInicial(p);
  openModal('Separar sabores — '+p.name, '<div id="sepCorpo"></div>');
  sepDesenhar();
}
function sepDesenhar(){
  const el = document.getElementById('sepCorpo'), p = sepSabores && state.products.find(x=>x.id===sepSabores.pid); if(!el || !p) return;
  const grupos = sepGruposDoProduto(p), sabores = sepSaboresLista(p), tams = sepColunas(p), comTam = produtoTemTamanhos(p);
  const gruposHtml = grupos.map(g=>`<label class="forma-check"><input type="${comTam?'checkbox':'radio'}" name="sepGrupo" ${sepSabores.grupos[g.id]?'checked':''} onchange="${comTam?'':'sepSabores.grupos={};'}sepSabores.grupos[${jsArg(g.id)}]=this.checked;sepSabores.marca=sepMarcacaoInicial(state.products.find(x=>x.id===sepSabores.pid));sepDesenhar()"> ${h(g.nome)} <span class="sub">(${h((g.options||[]).map(o=>o.nome).join(', '))})</span></label>`).join('');
  const tabela = sabores.length ? `<div class="hub-tabela"><table class="cont-tabela"><thead><tr><th>Novo produto</th>${tams.map(t=>`<th>${h(t.nome)}</th>`).join('')}</tr></thead><tbody>${sabores.map(s=>`<tr><td><b>${h(p.name+' '+s)}</b></td>${tams.map(t=>`<td><input type="checkbox" aria-label="${h(s+' — '+t.nome)}" ${sepSabores.marca[s]&&sepSabores.marca[s][t.id]?'checked':''} onchange="sepSabores.marca[${jsArg(s)}][${jsArg(t.id)}]=this.checked"></td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="empty">Marque ao menos um grupo de sabor.</p>';
  el.innerHTML = `<p class="sub">Cada sabor marcado vira um produto${comTam?', só com os tamanhos marcados':'; o valor a mais do sabor entra no preço'}. Preço, categoria, dados fiscais e estação são copiados; a pergunta de sabor sai. Depois o produto "${h(p.name)}" é apagado. Estoque e código de barras você liga em cada produto novo.</p>
    <p class="tam-subtitulo">${comTam?'Perguntas que são o sabor':'Pergunta que é o sabor'}</p><div class="cont-cats">${gruposHtml}</div>
    <p class="tam-subtitulo">${comTam?'Tamanhos de cada sabor':'Produtos que serão criados'}</p>${tabela}
    <div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><span style="flex:1"></span><button class="consumer-save" onclick="sepConfirmar()">Separar e apagar o original</button></div>`;
}
const sepConfirmar = singleFlight('sepConfirmar', async function(){
  const p = sepSabores && state.products.find(x=>x.id===sepSabores.pid); if(!p) return;
  const sabores = sepSaboresLista(p).filter(s=>Object.values(sepSabores.marca[s]||{}).some(Boolean));
  if(!sabores.length){ toast(produtoTemTamanhos(p) ? 'Marque ao menos um tamanho para algum sabor.' : 'Marque ao menos um sabor.'); return; }
  const combos = state.products.filter(c=>c.id!==p.id && (c.comboProductIds||[]).includes(p.id));
  if(combos.length){ toast('Este produto faz parte do combo '+combos.map(c=>c.name).join(', ')+'. Tire ele do combo antes.'); return; }
  const aberta = state.sales.find(s=>s.status==='open' && !s.canceled && (s.items||[]).some(i=>i.productId===p.id && !i.canceled));
  if(aberta){ toast('Este produto está numa comanda aberta. Feche ou cancele o item antes.'); return; }
  const existentes = sabores.map(s=>p.name+' '+s).filter(n=>state.products.some(x=>x.id!==p.id && sepChave(x.name)===sepChave(n)));
  if(existentes.length){ toast('Já existe: '+existentes.join(', ')+'. Renomeie ou apague antes.'); return; }
  if(!await confirmarAcao('Separar em '+sabores.length+' produto'+(sabores.length===1?'':'s')+'?', { message:'Cria '+sabores.map(s=>p.name+' '+s).join(', ')+' e apaga "'+p.name+'". Não dá para desfazer.', confirmLabel:'Separar', danger:true })) return;
  const gruposSabor = new Set(Object.keys(sepSabores.grupos).filter(g=>sepSabores.grupos[g]));
  const novos = sabores.map(s=>{
    const c = JSON.parse(JSON.stringify(p));
    c.id = uid(); c.name = p.name+' '+s; c.code = ''; c.pdvCode = nextPdvCode(); delete c.barcode;
    if(!produtoTemTamanhos(p)){
      const g = sepGruposDoProduto(p).find(x=>gruposSabor.has(x.id)), op = (g.options||[]).find(o=>o && o.active!==false && sepChave(o.nome)===sepChave(s));
      if(!(Number(sepRegra(p, g.id).included)>0)) c.price = Math.round(((Number(p.price)||0)+(Number(op.preco)||0))*100)/100; // "grátis" na regra: o sabor não soma
      c.recipe = (produtoControlado(p) ? [] : (c.recipe||[])).concat(JSON.parse(JSON.stringify(op.recipe||[]))); // não divide o estoque do original
    }
    c.sizes = {};
    Object.keys(p.sizes||{}).forEach(id=>{
      if(!(sepSabores.marca[s]||{})[id] || (p.sizes[id]&&p.sizes[id].active===false)) return; // só tamanho ligado
      const sz = JSON.parse(JSON.stringify(p.sizes[id]));
      sz.groups = (sz.groups||[]).filter(r=>!gruposSabor.has(r.groupId));
      if(typeof tamanhoControlado==='function' && tamanhoControlado(p, id)) sz.recipe = []; // não divide o estoque do original
      delete sz.barcode;
      c.sizes[id] = sz;
    });
    c.groups = (c.groups||[]).filter(r=>!gruposSabor.has(r.groupId));
    state.products.push(c); // nextPdvCode do próximo já vê este
    return c;
  });
  state.products = state.products.filter(x=>x.id!==p.id);
  if(selectedProductId===p.id) selectedProductId = novos[0].id;
  const okP = await save('products');
  if(typeof pausarInsumoDoProduto==='function' && pausarInsumoDoProduto(p.id)) save('insumos');
  if(okP===false){ toast('Não foi possível gravar agora. Recarregue a página e tente de novo.', 'error'); return; }
  logAction('Sabores separados: '+p.name+' → '+novos.map(x=>x.name).join(', '));
  sepSabores = null; closeModal(); renderAll();
  toast(novos.length+' produto'+(novos.length===1?' criado':'s criados')+'. Ligue o estoque e o código de barras em cada um.');
});
