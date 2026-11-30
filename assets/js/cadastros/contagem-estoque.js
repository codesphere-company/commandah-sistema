/* ============ ESTOQUE DOS PRODUTOS (contagem por categoria) ============
   30/11 (t-estoque, pedido da dona): ligar o controle de estoque de uma vez pelas categorias de revenda e digitar
   as quantidades numa lista só, tipo planilha. O número digitado vira o estoque (ajuste de inventário, valor
   absoluto, tudo ou nada pela RPC ajustar_insumos); campo vazio não mexe. Modelo em cadastros/estoque-produto.js.
   (A "Contagem de estoque" de Insumos › Opções é a contagem dos insumos; esta é a dos produtos controlados.) */
const contagemFiltro = { cat:'', busca:'', so:false };
let contagemDraft = {};

function contagemCategorias(){
  const m = new Map();
  (state.products||[]).forEach(p=>{ const c = p.category || 'Sem categoria'; if(!m.has(c)) m.set(c, 0); if(produtoPodeControlar(p)) m.set(c, m.get(c)+1); });
  return [...m.entries()].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0], 'pt-BR'));
}
function contagemLinhas(){
  const q = contagemFiltro.busca.trim().toLowerCase();
  return (state.products||[]).filter(p=>produtoControlado(p))
    .filter(p=>!contagemFiltro.cat || (p.category||'Sem categoria')===contagemFiltro.cat)
    .filter(p=>!q || String(p.name||'').toLowerCase().includes(q))
    .filter(p=>{ if(!contagemFiltro.so) return true; const e = estoqueDoProduto(p); return e < 0 || e <= (Number(p.minStock)||0); })
    .sort((a,b)=>String(a.category||'').localeCompare(String(b.category||''), 'pt-BR') || String(a.name).localeCompare(String(b.name), 'pt-BR'));
}
function contagemAlterados(){ return Object.keys(contagemDraft).filter(id=>String(contagemDraft[id]).trim()!==''); }
function contagemTextoBotao(){ const n = contagemAlterados().length; return 'Salvar contagem' + (n ? ` (${n} ${n===1?'alterado':'alterados'})` : ''); }
function contagemDigitou(input){
  contagemDraft[input.closest('tr').dataset.pid] = input.value;
  const b = document.getElementById('contSalvar'); if(b){ b.textContent = contagemTextoBotao(); b.disabled = !contagemAlterados().length; }
}

function renderContagemEstoque(){
  const el = document.getElementById('view-contagem'); if(!el) return;
  const cats = contagemCategorias(), linhas = contagemLinhas();
  const catsHtml = cats.map(([c, n])=>`<label class="cont-cat forma-check"><input type="checkbox" class="cont-cat-chk" value="${h(c)}" ${n?'':'disabled'}> ${h(c)} (${n})</label>`).join('');
  const linhasHtml = linhas.map(p=>{
    const e = estoqueDoProduto(p), min = Number(p.minStock)||0, v = contagemDraft[p.id];
    return `<tr data-pid="${h(p.id)}"><td>${h(p.name)}</td><td>${h(p.category||'—')}</td>
      <td class="mono${e<0?' low-stock':''}">${e}${e<=min?' <span class="tag tag-red">Estoque baixo</span>':''}</td>
      <td><input class="cont-qtd" inputmode="decimal" aria-label="${h('Contado — '+p.name)}" value="${v===undefined?'':h(String(v))}" oninput="contagemDigitou(this)"></td></tr>`;
  }).join('');
  const opCat = `<option value="">Todas</option>` + cats.map(([c])=>`<option value="${h(c)}" ${contagemFiltro.cat===c?'selected':''}>${h(c)}</option>`).join('');
  el.innerHTML = `<section class="finance-page cont-page">
    <div class="finance-top"><span class="finance-title-tab" style="margin-left:0">Estoque dos produtos</span></div>
    <div class="cont-corpo">
      <details class="cont-ligar" ${linhas.length || contagemFiltro.busca || contagemFiltro.so || contagemFiltro.cat ? '' : 'open'}><summary>Controlar estoque por categoria</summary>
        <p class="formas-ajuda">Marque as categorias de revenda. Os produtos simples delas passam a controlar estoque, começando em 0. Produto com tamanhos, combo, por peso ou com ficha técnica fica fora.</p>
        <div class="cont-cats">${catsHtml || '<span class="formas-ajuda">Nenhum produto cadastrado.</span>'}</div>
        <button type="button" class="op-btn" id="contLigar" onclick="contagemLigarMarcadas()">Controlar estoque destas categorias</button>
      </details>
      <div class="cont-filtros">
        <label>Buscar <input id="contBusca" value="${h(contagemFiltro.busca)}" oninput="contagemFiltro.busca=this.value;renderContagemEstoque();document.getElementById('contBusca').focus()"></label>
        <label>Categoria <select onchange="contagemFiltro.cat=this.value;renderContagemEstoque()">${opCat}</select></label>
        <label class="forma-check"><input type="checkbox" ${contagemFiltro.so?'checked':''} onchange="contagemFiltro.so=this.checked;renderContagemEstoque()"> Só negativos e baixos</label>
      </div>
      <p class="formas-ajuda">Digite o que contou na prateleira. Campo vazio não mexe. Vale o número contado, mesmo que tenha vendido durante a contagem.</p>
      <div class="hub-tabela"><table class="cont-tabela"><thead><tr><th>Produto</th><th>Categoria</th><th>No sistema</th><th>Contado</th></tr></thead>
        <tbody>${linhasHtml || '<tr><td colspan="4" class="empty">Nenhum produto com estoque controlado' + (contagemFiltro.busca||contagemFiltro.so||contagemFiltro.cat ? ' neste filtro.' : '. Comece ligando as categorias acima.') + '</td></tr>'}</tbody></table></div>
      <div class="cont-acoes"><button type="button" class="op-btn primary" id="contSalvar" onclick="contagemSalvar()" ${contagemAlterados().length?'':'disabled'}>${contagemTextoBotao()}</button></div>
    </div></section>`;
}

function contagemLigarMarcadas(){
  const cats = [...document.querySelectorAll('.cont-cat-chk:checked')].map(x=>x.value);
  if(!cats.length){ toast('Marque ao menos uma categoria.'); return; }
  contagemControlarCategorias(cats);
}
const contagemControlarCategorias = singleFlight('contagemLigar', async function(cats){
  if(!requirePerm('insumos')) return 0;
  const alvo = (state.products||[]).filter(p=>cats.includes(p.category||'Sem categoria') && produtoPodeControlar(p) && !produtoControlado(p));
  if(!alvo.length){ toast('Nenhum produto novo para controlar nessas categorias.'); return 0; }
  alvo.forEach(p=>{ ligarControleEstoque(p); sincronizarInsumoDoProduto(p); });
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
  contagemAlterados().forEach(pid=>{
    const p = state.products.find(x=>x.id===pid), ins = p && insumoDoProduto(p); if(!ins) return;
    const n = Number(String(contagemDraft[pid]).trim().replace(',','.'));
    if(!isFinite(n) || n < -100000 || n > 1000000){ ruim = p.name; return; }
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
