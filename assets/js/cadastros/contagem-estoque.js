/* ============ ESTOQUE DOS PRODUTOS (contagem por categoria) ============
   30/11 (t-estoque, pedido da dona): ligar o controle de estoque de uma vez pelas categorias de revenda e digitar
   as quantidades numa lista só, tipo planilha. O número digitado vira o estoque (ajuste de inventário, valor
   absoluto, tudo ou nada pela RPC ajustar_insumos); campo vazio não mexe. Modelo em cadastros/estoque-produto.js.
   (A "Contagem de estoque" de Insumos › Opções é a contagem dos insumos; esta é a dos produtos controlados.) */
const contagemFiltro = { cat:'', busca:'', so:false };
let contagemDraft = {}; // insumoId -> texto digitado

/* 30/11 noite (dono): "a tela está diferente das demais; segue o modelo dos produtos na comanda" e a busca escrevia
   de trás para frente (a tela inteira era redesenhada a cada letra e o cursor voltava ao início). Agora: blocos de
   categoria como no Novo pedido; ao entrar numa categoria (ou buscar), a lista. Buscar só redesenha a lista.
   Cada linha é um produto simples ou um tamanho (estoque por tamanho, cadastros/estoque-produto.js). */
function contagemLinhasDoProduto(p){
  if(!produtoPodeControlar(p)) return [];
  const cat = p.category || 'Sem categoria';
  if(produtoTemTamanhos(p)) return tamanhosPodemControlar(p).map(t=>{
    const ins = tamanhoControlado(p, t.id) ? insumoDoTamanho(p, t.id) : null;
    return { p, sizeId:t.id, nome:p.name+' — '+t.nome, cat, ins, est: ins ? estoqueDoTamanho(p, t.id) : null, min: ins ? Number(ins.minStock)||0 : 0 };
  });
  const ins = produtoControlado(p) ? insumoDoProduto(p) : null;
  return [{ p, sizeId:null, nome:p.name, cat, ins, est: ins ? estoqueDoProduto(p) : null, min:Number(p.minStock)||0 }];
}
function contagemTodasLinhas(){
  const out = [];
  (state.products||[]).forEach(p=>contagemLinhasDoProduto(p).forEach(l=>out.push(l)));
  return out.sort((a,b)=>a.cat.localeCompare(b.cat, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'));
}
function contagemLinhas(){
  const q = contagemFiltro.busca.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''), cat = contagemFiltro.cat;
  return contagemTodasLinhas()
    .filter(l=>q ? (l.nome+' '+(l.p.code||'')+' '+(l.p.barcode||'')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q) : (cat==='__todos' || l.cat===cat))
    .filter(l=>!contagemFiltro.so || (l.ins && (l.est < 0 || l.est <= l.min)));
}
function contagemCategorias(){ return [...new Set(contagemTodasLinhas().map(l=>l.cat))].sort((a,b)=>a.localeCompare(b, 'pt-BR')); }
function contagemAlterados(){ return Object.keys(contagemDraft).filter(id=>String(contagemDraft[id]).trim()!==''); }
function contagemTextoBotao(){ const n = contagemAlterados().length; return 'Salvar contagem' + (n ? ` (${n} ${n===1?'alterado':'alterados'})` : ''); }
function contagemDigitou(input){
  contagemDraft[input.dataset.ins] = input.value;
  const b = document.getElementById('contSalvar'); if(b){ b.textContent = contagemTextoBotao(); b.disabled = !contagemAlterados().length; }
}
function contagemListaHtml(){
  const linhas = contagemLinhas();
  if(!linhas.length) return `<p class="empty">${contagemFiltro.busca ? 'Nada encontrado nesta busca.' : contagemFiltro.so ? 'Nenhum item negativo ou baixo aqui.' : 'Nenhum produto nesta categoria.'}</p>`;
  const tr = linhas.map(l=>{
    if(!l.ins) return `<tr><td>${h(l.nome)}</td><td class="sub">${h(l.cat)}</td><td class="sub">Sem controle</td><td><button type="button" class="op-btn" onclick="contagemLigarLinha(${jsArg(l.p.id)}, ${jsArg(l.sizeId||'')})">Controlar estoque</button></td></tr>`;
    const v = contagemDraft[l.ins.id];
    return `<tr><td>${h(l.nome)}</td><td class="sub">${h(l.cat)}</td>
      <td class="mono${l.est<0?' low-stock':''}">${l.est}${l.est<=l.min?' <span class="tag tag-red">Baixo</span>':''}</td>
      <td><input class="cont-qtd" inputmode="decimal" data-ins="${h(l.ins.id)}" aria-label="${h('Contado — '+l.nome)}" value="${v===undefined?'':h(String(v))}" oninput="contagemDigitou(this)"></td></tr>`;
  }).join('');
  return `<div class="hub-tabela"><table class="cont-tabela"><thead><tr><th>Produto</th><th>Categoria</th><th>No sistema</th><th>Contado</th></tr></thead><tbody>${tr}</tbody></table></div>`;
}
// Mostra blocos ou lista e redesenha só o que muda (a busca não perde o cursor).
function contagemAtualizar(){
  const blocos = !contagemFiltro.cat && !contagemFiltro.busca.trim();
  const area = document.getElementById('contBlocos'), lista = document.getElementById('contLista'), bar = document.getElementById('contCats');
  if(area) area.style.display = blocos ? '' : 'none';
  if(lista){ lista.style.display = blocos ? 'none' : ''; if(!blocos) lista.innerHTML = contagemListaHtml(); }
  if(bar){
    const cat = contagemFiltro.cat, faltam = cat && !contagemFiltro.busca.trim() ? contagemLinhas().filter(l=>!l.ins).length : 0;
    bar.style.display = cat ? '' : 'none';
    bar.innerHTML = cat ? `<button class="balcao-cats-back" onclick="contagemSetCategoria('')"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Categorias</button><span class="balcao-cats-current">${cat==='__todos'?'Todos os produtos':h(cat)}</span>${faltam?`<button type="button" class="op-btn" onclick="contagemLigarCategoriaAtual()">Controlar estoque de todos (${faltam})</button>`:''}` : '';
  }
}
function contagemSetCategoria(c){ contagemFiltro.cat = c||''; contagemAtualizar(); const g = document.getElementById('contLista'); if(g) g.scrollTop = 0; }
function contagemBuscar(v){ contagemFiltro.busca = String(v||''); contagemAtualizar(); }

function renderContagemEstoque(){
  const el = document.getElementById('view-contagem'); if(!el) return;
  // Redesenho vindo de fora (sincronização): guarda o campo focado e o cursor.
  const ativo = document.activeElement && el.contains(document.activeElement) ? document.activeElement : null;
  const foco = ativo ? { id:ativo.id, ins:ativo.dataset && ativo.dataset.ins, pos:ativo.selectionStart } : null;
  const cats = contagemCategorias(), todas = contagemTodasLinhas();
  if(contagemFiltro.cat && contagemFiltro.cat!=='__todos' && !cats.includes(contagemFiltro.cat)) contagemFiltro.cat = '';
  const n = todas.filter(l=>l.ins).length;
  el.innerHTML = `<div class="table-workspace cont-split"><div class="balcao-main">
      <div class="table-toolbar"><div class="op-search"><input type="search" id="contBusca" placeholder="Buscar produto, código ou código de barras" value="${h(contagemFiltro.busca)}" oninput="contagemBuscar(this.value)"></div>
        <label class="forma-check cont-so"><input type="checkbox" ${contagemFiltro.so?'checked':''} onchange="contagemFiltro.so=this.checked;contagemAtualizar()"> Só negativos e baixos</label>
        <span class="sub">${n} ${n===1?'item controlado':'itens controlados'}</span>
        ${isAdminUser()?`<label class="forma-check cont-so" title="Produto ou tamanho com estoque em zero sai da venda e volta quando entrar estoque"><input type="checkbox" ${esgotarSemEstoqueLigado()?'checked':''} onchange="contagemEsgotar(this)"> Tirar da venda quando o estoque chegar a zero</label>`:(esgotarSemEstoqueLigado()?'<span class="sub">Estoque zero sai da venda</span>':'')}</div>
      <div class="balcao-cats" id="contCats" role="group" aria-label="Categoria escolhida"></div>
      <div class="cat-blocos-area" id="contBlocos">${cats.length ? blocosCategoriasHtml(cats, c=>todas.filter(l=>l.cat===c).length, 'contagemSetCategoria') : '<p class="empty">Nenhum produto que dê para controlar. Combo, venda por peso e produto com ficha técnica ficam fora.</p>'}</div>
      <div class="cont-lista" id="contLista"></div>
      <p class="formas-ajuda">Digite o que contou na prateleira. Campo vazio não mexe. Vale o número contado, mesmo que tenha vendido durante a contagem. Produto com tamanhos tem uma linha por tamanho.</p>
      <div class="cont-acoes"><button type="button" class="op-btn primary" id="contSalvar" onclick="contagemSalvar()" ${contagemAlterados().length?'':'disabled'}>${contagemTextoBotao()}</button></div>
    </div></div>`;
  contagemAtualizar();
  if(foco){
    const alvo = foco.id ? document.getElementById(foco.id) : foco.ins ? el.querySelector(`.cont-qtd[data-ins="${CSS.escape(foco.ins)}"]`) : null;
    if(alvo){ alvo.focus(); try{ if(foco.pos!=null) alvo.setSelectionRange(foco.pos, foco.pos); }catch(e){} }
  }
}

// 01/12 (dono): chave "Tirar da venda quando o estoque chegar a zero". Ao ligar, avisa quantos itens já estão em zero.
const contagemEsgotar = singleFlight('contagemEsgotar', async function(el){
  if(!requirePerm('config-sistema')){ el.checked = esgotarSemEstoqueLigado(); return; } // settings: só quem grava configurações
  const ligar = !!el.checked;
  if(ligar){
    const zerados = contagemTodasLinhas().filter(l=>l.ins && !(l.est > 0)).length;
    if(zerados && !await confirmarAcao('Tirar da venda '+zerados+' ite'+(zerados===1?'m':'ns')+' que estão com estoque zero?', { message:'Eles voltam sozinhos quando o estoque for contado ou entrar por nota. Para conferir antes, marque "Só negativos e baixos".', confirmLabel:'Ligar', danger:false })){ el.checked = false; return; }
  }
  state.settings.esgotarSemEstoque = ligar;
  const ok = await save('settings');
  if(ok===false){ state.settings.esgotarSemEstoque = !ligar; el.checked = !ligar; toast('Não foi possível gravar agora. Tente de novo.', 'error'); return; }
  logAction((ligar?'Ligou':'Desligou')+' "Tirar da venda quando o estoque chegar a zero"');
  toast(ligar ? 'Ligado: produto com estoque zero sai da venda.' : 'Desligado: vende mesmo sem estoque.');
  renderAll();
});
// Ligar o controle: uma linha, ou tudo da categoria aberta. Começa em 0.
const contagemLigarLinha = singleFlight('contagemLigarLinha', async function(pid, sizeId){
  if(!requirePerm('insumos')) return;
  const p = state.products.find(x=>x.id===pid); if(!p) return;
  if(sizeId) ligarControleTamanho(p, sizeId); else ligarControleEstoque(p);
  sincronizarInsumoDoProduto(p);
  const okI = await save('insumos'), okP = await save('products');
  if(okI===false || okP===false){ toast('Não foi possível ligar o controle agora. Tente de novo.', 'error'); return; }
  logAction('Ligou o controle de estoque: '+p.name);
  renderContagemEstoque();
});
function contagemLigarCategoriaAtual(){
  const cat = contagemFiltro.cat; if(!cat) return;
  contagemControlarCategorias(cat==='__todos' ? contagemCategorias() : [cat]);
}
const contagemControlarCategorias = singleFlight('contagemLigar', async function(cats){
  if(!requirePerm('insumos')) return 0;
  const alvo = (state.products||[]).filter(p=>cats.includes(p.category||'Sem categoria') && produtoTemAlgoParaLigar(p));
  if(!alvo.length){ toast('Nenhum produto novo para controlar nessas categorias.'); return 0; }
  alvo.forEach(p=>{ if(produtoTemTamanhos(p)) ligarControleTodosTamanhos(p); else ligarControleEstoque(p); sincronizarInsumoDoProduto(p); });
  const okI = await save('insumos'), okP = await save('products');
  if(okI===false || okP===false){ toast('Não foi possível ligar o controle agora. Tente de novo.', 'error'); return 0; }
  logAction('Ligou o controle de estoque em '+alvo.length+' produto(s): '+cats.join(', '));
  toast(alvo.length+' produto'+(alvo.length===1?' passou':'s passaram')+' a controlar estoque.');
  renderContagemEstoque();
  return alvo.length;
});
const contagemSalvar = singleFlight('contagemSalvar', async function(){
  if(!requirePerm('insumos')) return false;
  const mapa = {}; let ruim = '';
  contagemAlterados().forEach(id=>{
    const ins = (state.insumos||[]).find(x=>x && x.id===id); if(!ins) return;
    const n = Number(String(contagemDraft[id]).trim().replace(',','.'));
    if(!isFinite(n) || n < -100000 || n > 1000000){ ruim = ins.name; return; }
    mapa[ins.id] = n;
  });
  if(ruim){ toast('Quantidade inválida em "'+ruim+'".'); return false; }
  if(!Object.keys(mapa).length){ toast('Digite ao menos uma quantidade.'); return false; }
  const ok = await ajustarEstoques(mapa, 'Contagem');
  if(!ok){ toast('Não foi possível salvar a contagem. Nada foi alterado; tente de novo.', 'error'); return false; }
  contagemDraft = {};
  toast('Contagem salva.');
  renderContagemEstoque();
  return true;
});
