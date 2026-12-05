/* ============ MAQUININHAS (tela de cadastro) ============
   30/11 (t-maq, pedido do dono): Financeiro › Maquininhas, ao lado de Formas de Pagamento e com a
   mesma permissão ('pagamentos'). Cada maquininha tem um bloco por tipo (débito, crédito à vista,
   parcelado 2x–12x, Pix, vale); bloco desligado = a maquininha não faz aquilo e a opção não aparece
   no caixa. Desativar tira do caixa e mantém o histórico; apagar só a que nunca foi usada em venda
   (o pagamento guarda o nome, então apagar não quebra relatório: a trava evita engano).
   Modelo e helpers em core/maquininhas.js. */
const MAQ_BLOCOS = [
  { chave:'debito',  rotulo:'débito',            resumo:'Débito' },
  { chave:'credito', rotulo:'crédito à vista',   resumo:'Crédito' },
  { chave:'pix',     rotulo:'Pix',               resumo:'Pix' },
  { chave:'vale',    rotulo:'vale (alimentação e refeição)', resumo:'Vale' },
];
const MAQ_PARCELAS = [2,3,4,5,6,7,8,9,10,11,12];
const maqPct = v=>String(Number(v)||0).replace('.',',')+'%';

function maquininhaUsada(id){
  const e = p=>p && p.maquininhaId===id;
  return (state.sales||[]).some(s=> (s.payments||[]).some(e) || (s.partialPayments||[]).some(e));
}
function resumoMaquininha(m){
  const partes = [];
  MAQ_BLOCOS.forEach(b=>{ if(m[b.chave]) partes.push(b.resumo+' '+maqPct(m[b.chave].taxaPct)); });
  const ns = Object.keys(taxasDoParcelado(m)).map(Number).sort((a,b)=>a-b);
  if(ns.length) partes.push(ns.length===1 ? ns[0]+'x' : ns[0]+'x–'+ns[ns.length-1]+'x');
  return partes.length ? partes.join(' · ') : 'Nenhum tipo ligado';
}

// 04/12 (pedido do dono, desenho docs/superpowers/specs/2026-12-04-telas-novas-padrao-design.md): a lista vira a grade
// padrão dos cadastros (op-window, como Contas Bancárias): pesquisa, Editar, Desativar/Reativar e Nova maquininha na barra,
// uma coluna por forma e a coluna TEF (ativada na ConnectTEF ou não). Toque marca a linha; duplo toque edita.
let maqSelecionada = '';
let maqBusca = '';
function maqCelula(m, chave){
  const d = m[chave]; if(!d) return '—';
  const dias = Number(d.prazoDias)||0;
  return maqPct(d.taxaPct)+' · '+(dias===0 ? 'na hora' : dias===1 ? '1 dia' : dias+' dias');
}
function maqCelulaParcelado(m){
  const ns = Object.keys(taxasDoParcelado(m)).map(Number).sort((a,b)=>a-b);
  if(!ns.length) return '—';
  const faixa = ns.length===1 ? ns[0]+'x' : ns[0]+'x a '+ns[ns.length-1]+'x';
  return faixa+' · '+(jurosDoParcelado(m)==='administradora' ? 'com juros' : 'sem juros');
}
// TEF: só quando há fornecedor de recebimento cadastrado (recebimentosEstado é do administrador; sem ele, a coluna some).
function maqTemTef(){ return typeof recebimentosEstado!=='undefined' && recebimentosEstado.carregado && recebimentosEstado.conectores.length>0; }
function maqSituacaoTef(id){ return recebimentosEstado.terminais.some(t=>t.maquininha_id===id) ? '<span class="tag tag-green">Ativada</span>' : '<span class="tag tag-gray">Não ativada</span>'; }

function renderMaquininhas(){
  const el = document.getElementById('view-maquininhas');
  if(!el) return;
  // Quem está digitando na pesquisa não perde o foco por causa de um renderAll de fundo.
  const foco = document.activeElement;
  if(foco && foco.id==='maqBusca' && el.contains(foco)) return maqDesenharGrade();
  const pode = podeEditarCatalogo();
  const sel = (state.maquininhas||[]).find(m=>m && m.id===maqSelecionada) || null;
  el.innerHTML = `<div class="workspace-gray"><section class="op-window maq-page">
    <header class="op-titlebar"><span>Maquininhas</span></header>
    <div class="op-toolbar"><div class="op-search"><input id="maqBusca" placeholder="Pesquisar maquininha..." aria-label="Pesquisar maquininha" value="${h(maqBusca)}" oninput="maqBusca=this.value;maqDesenharGrade()"></div><div class="op-toolbar-spacer"></div>
      ${pode?`<button type="button" class="op-btn" id="maqExcluir" ${sel?'':'disabled'} onclick="maqSelecionada&&apagarMaquininha(maqSelecionada)"><span class="b-ic" aria-hidden="true">${ICN.trash}</span> Excluir</button><button type="button" class="op-btn" id="maqEditar" ${sel?'':'disabled'} onclick="abrirEdicaoMaquininha(maqSelecionada)"><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button><button type="button" class="op-btn" id="maqAlternar" ${sel?'':'disabled'} onclick="alternarMaquininha(maqSelecionada)">${sel && sel.ativa===false?'Reativar':'Desativar'}</button><button type="button" class="op-btn primary" id="maqNova" onclick="abrirEdicaoMaquininha(null)"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Nova maquininha</button>`:''}</div>
    <div class="op-grid" id="maqGradeBox"></div>
    <footer class="op-footer" id="maqRodape"></footer></section></div>`;
  maqDesenharGrade();
}
function maqDesenharGrade(){
  const box = document.getElementById('maqGradeBox'); if(!box) return;
  const pode = podeEditarCatalogo();
  const tef = maqTemTef();
  const todas = Array.isArray(state.maquininhas) ? state.maquininhas.filter(Boolean) : [];
  const b = maqBusca.trim().toLowerCase();
  const lista = b ? todas.filter(m=>String(m.nome||'').toLowerCase().includes(b)) : todas;
  const linha = m=>{
    const ativa = m.ativa!==false;
    return `<tr class="maq-linha ${m.id===maqSelecionada?'selected':''} ${ativa?'':'off'}" data-id="${h(m.id)}" tabindex="0" onclick="maqMarcar(${jsArg(m.id)})" ${pode?`ondblclick="abrirEdicaoMaquininha(${jsArg(m.id)})" onkeydown="if(event.key==='Enter')abrirEdicaoMaquininha(${jsArg(m.id)})"`:''}>
      <td data-label="Nome"><b>${h(m.nome)}</b></td><td data-label="Débito">${maqCelula(m,'debito')}</td><td data-label="Crédito à vista">${maqCelula(m,'credito')}</td><td data-label="Parcelado">${h(maqCelulaParcelado(m))}</td><td data-label="Pix">${maqCelula(m,'pix')}</td><td data-label="Vale">${maqCelula(m,'vale')}</td>${tef?`<td data-label="TEF">${maqSituacaoTef(m.id)}</td>`:''}<td data-label="Situação">${ativa?'<span class="tag tag-green">Ativa</span>':'<span class="tag tag-gray">Desativada</span>'}</td></tr>`;
  };
  const vazio = todas.length ? 'Nenhuma maquininha com esse nome.' : (pode ? 'Nenhuma maquininha cadastrada. Sem maquininha, vale a taxa de cada forma de pagamento.' : AVISO_SO_CONSULTA);
  const cols = 7 + (tef?1:0);
  box.innerHTML = `<table class="maq-grade"><thead><tr><th>Nome</th><th>Débito</th><th>Crédito à vista</th><th>Parcelado</th><th>Pix</th><th>Vale</th>${tef?'<th>TEF</th>':''}<th>Situação</th></tr></thead><tbody>${lista.length?lista.map(linha).join(''):`<tr><td colspan="${cols}" class="empty">${h(vazio)}</td></tr>`}</tbody></table>`;
  const rod = document.getElementById('maqRodape');
  if(rod) rod.innerHTML = `<span>Registros: ${lista.length}</span><span>${pode?'Duplo clique abre a edição':h(AVISO_SO_CONSULTA)}</span>`;
}
function maqMarcar(id){ maqSelecionada = id; renderMaquininhas(); }

// Janela de editar no molde da janela de cadastro (crud-modal): uma linha por forma (faz / taxa / dias), o juros do
// parcelado na linha e as taxas por parcela embaixo. Desmarcar a forma desliga os campos dela (não some da janela).
function maqLinhaForma(chave, rotulo, dado, extra){
  const on = !!dado, taxa = chave!=='parcelado';
  return `<tr data-bloco="${chave}"><td data-label="Faz"><label class="maq-faz"><input type="checkbox" id="maqFaz_${chave}" ${on?'checked':''}> ${h(rotulo)}</label></td>
    <td data-label="Taxa (%)">${taxa?`<input id="maqTaxa_${chave}" inputmode="decimal" aria-label="Taxa do ${h(rotulo)} (%)" value="${on?h(String(dado.taxaPct).replace('.',',')):''}" placeholder="0" ${on?'':'disabled'}>`:'<span class="sub">por parcela, abaixo</span>'}</td>
    <td data-label="Cai na conta em (dias)"><input id="maqPrazo_${chave}" inputmode="numeric" aria-label="Dias para cair na conta (${h(rotulo)})" value="${on?h(String(dado.prazoDias)):''}" placeholder="0" ${on?'':'disabled'}></td>
    <td data-label="">${extra||''}</td></tr>`;
}
// 04/12 (pedido do dono): usar a mesma tabela de taxas de outra maquininha (as 2 Stones têm o mesmo contrato).
function maqTemTaxa(m){ return !!(m && (m.debito || m.credito || m.parcelado || m.pix || m.vale || (m.bandeiras && Object.keys(m.bandeiras).length))); }
function maqCopiarTaxas(origemId){
  const o = (state.maquininhas||[]).find(x=>x && x.id===origemId); if(!o) return;
  const pct = v=>v===undefined||v===null||v==='' ? '' : String(v).replace('.',',');
  const porVal = (id, v)=>{ const el = document.getElementById(id); if(el) el.value = v; };
  ['debito','credito','parcelado','pix','vale'].forEach(c=>{
    const d = o[c], chk = document.getElementById('maqFaz_'+c); if(!chk) return;
    chk.checked = !!d; chk.onchange && chk.onchange();
    porVal('maqTaxa_'+c, d && c!=='parcelado' ? pct(d.taxaPct) : ''); porVal('maqPrazo_'+c, d ? String(d.prazoDias??'') : '');
  });
  const tx = taxasDoParcelado(o);
  MAQ_PARCELAS.forEach(n=>porVal('maqParc_'+n, n in tx ? pct(tx[n]) : ''));
  if(o.parcelado) porVal('maqJuros', jurosDoParcelado(o));
  BANDEIRAS.forEach(([k])=>{ const b = (o.bandeiras||{})[k]||{}, pc = b.parcelado||{};
    porVal('maqBand_'+k+'_debito', pct(b.debito)); porVal('maqBand_'+k+'_credito', pct(b.credito)); MAQ_PARCELAS.forEach(n=>porVal('maqBand_'+k+'_'+n, pct(pc[String(n)]))); });
  const det = document.querySelector('.maq-bandeiras'); if(det && o.bandeiras && Object.keys(o.bandeiras).length) det.open = true;
  toast('Taxas de '+o.nome+' copiadas. Confira e toque em Salvar.');
}
function abrirEdicaoMaquininha(id){
  if(!podeEditarCatalogo()){ toast(AVISO_SO_CONSULTA); return; }
  const maq = id ? (state.maquininhas||[]).find(m=>m && m.id===id) : null;
  if(id && !maq){ toast('Maquininha não encontrada.'); return; }
  const m = maq || { nome:'', cnpjCredenciadora:null, ativa:true, debito:null, credito:null, parcelado:null, pix:null, vale:null };
  const usada = !!maq && maquininhaUsada(maq.id);
  const taxas = taxasDoParcelado(m);
  const parc = m.parcelado;
  const juros = `<select id="maqJuros" aria-label="Juros do parcelado" ${parc?'':'disabled'}><option value="estabelecimento" ${jurosDoParcelado(m)!=='administradora'?'selected':''}>Sem juros para o cliente (a casa paga)</option><option value="administradora" ${jurosDoParcelado(m)==='administradora'?'selected':''}>Com juros para o cliente (a administradora cobra)</option></select>`;
  const tef = maq && maqTemTef() ? `<p class="sub maq-tef">TEF: ${maqSituacaoTef(maq.id)} Ativar ou trocar em Financeiro › Recebimentos › TEF.</p>` : '';
  openModal(maq?'Editar maquininha':'Nova maquininha', `<div class="crud-modal-body maq-form">
    <div class="grid2"><div class="field"><label for="maqNome">Nome</label><input id="maqNome" value="${h(m.nome)}" maxlength="40" placeholder="Ex.: Stone, Rede"></div>
    <div class="field"><label for="maqCnpj">CNPJ da credenciadora (opcional)</label><input id="maqCnpj" inputmode="numeric" value="${h(m.cnpjCredenciadora||'')}" maxlength="18" placeholder="Só os números"></div></div>
    ${(()=>{ const outras = (state.maquininhas||[]).filter(x=>x && x.id!==(maq&&maq.id) && maqTemTaxa(x)); return outras.length ? `<div class="field maq-copiar"><label for="maqCopiar">Copiar as taxas de</label><select id="maqCopiar" onchange="maqCopiarTaxas(this.value)"><option value="">Nenhuma (preencher as taxas desta)</option>${outras.map(x=>`<option value="${h(x.id)}">${h(x.nome)}</option>`).join('')}</select><p class="sub">Mesma tabela de outra maquininha (ex.: as 2 Stones). Copia formas, parcelas e bandeiras; depois dá para ajustar.</p></div>` : ''; })()}
    <div class="op-grid maq-formas"><table><thead><tr><th>Faz</th><th>Taxa (%)</th><th>Cai na conta em (dias)</th><th></th></tr></thead><tbody>
      ${maqLinhaForma('debito','Débito',m.debito)}${maqLinhaForma('credito','Crédito à vista',m.credito)}${maqLinhaForma('parcelado','Crédito parcelado',parc,juros)}${maqLinhaForma('pix','Pix',m.pix)}${maqLinhaForma('vale','Vale',m.vale)}
    </tbody></table></div>
    <div class="maq-parcelas-box" id="maqCampos_parcelado" ${parc?'':'hidden'}><p class="sub">Taxa do parcelado por número de parcelas (%). Em branco, a opção não aparece no caixa. Com juros para o cliente, a casa recebe como crédito à vista.</p>
      <div class="maq-parcelas">${MAQ_PARCELAS.map(n=>`<label class="maq-parcela" for="maqParc_${n}"><span>${n}x</span><input id="maqParc_${n}" inputmode="decimal" value="${n in taxas?h(String(taxas[n]).replace('.',',')):''}" placeholder="—"></label>`).join('')}</div></div>
    <details class="maq-bandeiras" ${m.bandeiras && Object.keys(m.bandeiras).length?'open':''}><summary>Taxas por bandeira (opcional)</summary>
      <p class="sub">Copie a tabela da credenciadora. Vale quando a maquininha integrada (TEF) informa a bandeira do cartão. Em branco: usa a taxa geral acima.</p>
      <div class="op-grid maq-band-grade"><table><thead><tr><th>Bandeira</th><th>Débito</th><th>Crédito</th>${MAQ_PARCELAS.map(n=>`<th>${n}x</th>`).join('')}</tr></thead><tbody>
      ${BANDEIRAS.map(([k,nome])=>{ const b = (m.bandeiras||{})[k]||{}, pc = b.parcelado||{}; const cel = (col,v,rot)=>`<td><input id="maqBand_${k}_${col}" inputmode="decimal" aria-label="${h(nome)} ${rot} (%)" value="${v===undefined||v===null?'':h(String(v).replace('.',','))}" placeholder="—"></td>`;
        return `<tr><th scope="row">${h(nome)}</th>${cel('debito',b.debito,'débito')}${cel('credito',b.credito,'crédito')}${MAQ_PARCELAS.map(n=>cel(n,pc[String(n)],n+'x')).join('')}</tr>`; }).join('')}
      </tbody></table></div></details>
    ${tef}
    <div class="field maq-caixa"><label for="maqCaixa">Fica no caixa</label><select id="maqCaixa"><option value="">Nenhum (escolher na hora)</option>${(typeof listaDeCaixas==='function'?listaDeCaixas():[]).map(c=>`<option value="${h(c.id)}" ${m.caixaId===c.id?'selected':''}>${h(c.nome)}</option>`).join('')}</select>
      <p class="sub">No computador desse caixa, esta maquininha já vem marcada no pagamento. Dá para trocar na hora.</p></div>
    <label class="maq-faz maq-ativa"><input type="checkbox" id="maqAtiva" ${m.ativa!==false?'checked':''}> Maquininha ativa (aparece no caixa)</label>
    ${usada?'<p class="sub">Já usada em vendas: desative em vez de apagar.</p>':''}
  </div>
  <div class="crud-modal-actions">${maq && !usada?`<button type="button" class="op-btn danger maq-apagar" id="maqApagar">Apagar</button>`:''}<button type="button" class="btn" onclick="closeModal()">Cancelar</button><button type="button" class="btn btn-primary" id="maqSalvar">Salvar</button></div>`);
  const modal = document.querySelector('#modalRoot .modal'); if(modal) modal.classList.add('crud-modal','maq-modal');
  ['debito','credito','parcelado','pix','vale'].forEach(c=>{
    const chk = document.getElementById('maqFaz_'+c);
    chk.onchange = ()=>{
      document.querySelectorAll(`#maqTaxa_${c}, #maqPrazo_${c}${c==='parcelado'?', #maqJuros':''}`).forEach(i=>{ i.disabled = !chk.checked; });
      if(c==='parcelado') document.getElementById('maqCampos_parcelado').hidden = !chk.checked;
    };
  });
  document.getElementById('maqSalvar').onclick = ()=>salvarMaquininha(maq ? maq.id : null);
  const ap = document.getElementById('maqApagar'); if(ap) ap.onclick = ()=>apagarMaquininha(maq.id);
  const nm = document.getElementById('maqNome'); if(nm) nm.focus();
}

// Prazo digitado: vazio = 0; inteiro de 0 a 120; fora disso = null.
function lerPrazoDigitado(txt){
  const s = String(txt==null?'':txt).trim();
  if(s==='') return 0;
  if(!/^\d+$/.test(s)) return null;
  const n = parseInt(s,10);
  return n<=120 ? n : null;
}

// Lê o formulário. Devolve { item } ou { erro } (texto do aviso).
function lerFormularioMaquininha(){
  const val = id=>document.getElementById(id).value;
  const liga = c=>document.getElementById('maqFaz_'+c).checked;
  const nome = val('maqNome').trim().replace(/\s+/g,' ');
  if(!nome) return { erro:'Dê um nome à maquininha.' };
  const cnpjTxt = val('maqCnpj').replace(/\D/g,'');
  if(cnpjTxt && cnpjTxt.length!==14) return { erro:'CNPJ com 14 números.' };
  const ativaChk = document.getElementById('maqAtiva');
  const item = { nome, cnpjCredenciadora: cnpjTxt || null };
  if(ativaChk) item.ativa = ativaChk.checked; // 04/12: "Maquininha ativa" na janela de editar
  const caixaSel = document.getElementById('maqCaixa'); // 04/12 (pedido do dono): maquininha fixa no caixa
  item.caixaId = caixaSel && caixaSel.value ? caixaSel.value : null;
  for(const b of MAQ_BLOCOS){
    if(!liga(b.chave)){ item[b.chave] = null; continue; }
    const taxaPct = lerTaxaDigitada(val('maqTaxa_'+b.chave));
    if(taxaPct===null) return { erro:'A taxa vai de 0 a 20%.' };
    const prazoDias = lerPrazoDigitado(val('maqPrazo_'+b.chave));
    if(prazoDias===null) return { erro:'O prazo vai de 0 a 120 dias.' };
    item[b.chave] = { taxaPct, prazoDias };
  }
  if(liga('parcelado')){
    const prazoDias = lerPrazoDigitado(val('maqPrazo_parcelado'));
    if(prazoDias===null) return { erro:'O prazo vai de 0 a 120 dias.' };
    const taxas = {};
    for(const n of MAQ_PARCELAS){
      const txt = val('maqParc_'+n).trim();
      if(txt==='') continue;
      const t = lerTaxaDigitada(txt);
      if(t===null) return { erro:'A taxa vai de 0 a 20%.' };
      taxas[String(n)] = t;
    }
    if(!Object.keys(taxas).length) return { erro:'Preencha a taxa de pelo menos uma parcela.' };
    item.parcelado = { prazoDias, taxas, juros: val('maqJuros')==='administradora' ? 'administradora' : 'estabelecimento' }; // t-rec3
  } else item.parcelado = null;
  // 04/12: taxas por bandeira (só as preenchidas)
  const bandeiras = {};
  for(const [k] of BANDEIRAS){
    const b = {}, pc = {};
    for(const col of ['debito','credito', ...MAQ_PARCELAS]){
      const el = document.getElementById('maqBand_'+k+'_'+col); if(!el) continue;
      const txt = el.value.trim(); if(txt==='') continue;
      const t = lerTaxaDigitada(txt);
      if(t===null) return { erro:'A taxa vai de 0 a 20%.' };
      if(typeof col==='number') pc[String(col)] = t; else b[col] = t;
    }
    if(Object.keys(pc).length) b.parcelado = pc;
    if(Object.keys(b).length) bandeiras[k] = b;
  }
  item.bandeiras = Object.keys(bandeiras).length ? bandeiras : null;
  return { item };
}

const salvarMaquininha = singleFlight('salvarMaquininha', async function(id){
  if(!podeEditarCatalogo()){ toast(AVISO_SO_CONSULTA); return; }
  const lista = Array.isArray(state.maquininhas) ? state.maquininhas : (state.maquininhas = []);
  const atual = id ? lista.find(m=>m && m.id===id) : null;
  if(id && !atual){ toast('Maquininha não encontrada.'); return; }
  const r = lerFormularioMaquininha();
  if(r.erro){ toast(r.erro); return; }
  const chave = s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
  if(lista.some(m=>m && m.id!==id && chave(m.nome)===chave(r.item.nome))){ toast('Já existe uma maquininha com esse nome.'); return; }
  const antes = JSON.stringify(lista);
  const item = { id: atual ? atual.id : uid(), ativa: atual ? atual.ativa!==false : true, ...r.item };
  if(atual) lista[lista.indexOf(atual)] = item; else lista.push(item);
  if(!await save('maquininhas')){ state.maquininhas = JSON.parse(antes); return; }
  logAction((atual?'Alterou':'Cadastrou')+' a maquininha "'+item.nome+'"'+(atual && atual.nome!==item.nome?' (antes "'+atual.nome+'")':'')+' — '+resumoMaquininha(item));
  closeModal();
  toast(atual?'Maquininha atualizada.':'Maquininha cadastrada.');
  renderMaquininhas();
  return item;
});

const alternarMaquininha = singleFlight('alternarMaquininha', async function(id){
  if(!podeEditarCatalogo()){ toast(AVISO_SO_CONSULTA); return; }
  const lista = Array.isArray(state.maquininhas) ? state.maquininhas : [];
  const i = lista.findIndex(m=>m && m.id===id);
  if(i<0) return;
  const antes = JSON.stringify(lista);
  const ativa = lista[i].ativa===false;
  lista[i] = { ...lista[i], ativa };
  if(!await save('maquininhas')){ state.maquininhas = JSON.parse(antes); renderMaquininhas(); return; }
  logAction((ativa?'Reativou':'Desativou')+' a maquininha "'+lista[i].nome+'"');
  toast(ativa?'Maquininha reativada.':'Maquininha desativada: não aparece mais no caixa.');
  renderMaquininhas();
});

const apagarMaquininha = singleFlight('apagarMaquininha', async function(id){
  if(!podeEditarCatalogo()){ toast(AVISO_SO_CONSULTA); return; }
  const maq = (state.maquininhas||[]).find(m=>m && m.id===id);
  if(!maq) return;
  if(maquininhaUsada(id)){ toast('Já usada em vendas: desative em vez de apagar.'); return; }
  if(!await confirmarAcao('Apagar a maquininha "'+maq.nome+'"?')) return;
  const antes = JSON.stringify(state.maquininhas);
  state.maquininhas = state.maquininhas.filter(m=>!(m && m.id===id));
  if(!await save('maquininhas')){ state.maquininhas = JSON.parse(antes); return; }
  logAction('Apagou a maquininha "'+maq.nome+'"');
  closeModal();
  toast('Maquininha apagada.');
  if(maqSelecionada===id) maqSelecionada = '';
  renderMaquininhas();
});
