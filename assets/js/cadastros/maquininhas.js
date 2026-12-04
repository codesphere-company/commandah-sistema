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

function renderMaquininhas(){
  const el = document.getElementById('view-maquininhas');
  if(!el) return;
  const pode = podeEditarCatalogo();
  const lista = Array.isArray(state.maquininhas) ? state.maquininhas.filter(Boolean) : [];
  const linha = m=>{
    const ativa = m.ativa!==false;
    return `<div class="maq-linha ${ativa?'':'off'}" data-id="${h(m.id)}">
      <button type="button" class="maq-abrir" onclick="abrirEdicaoMaquininha(${jsArg(m.id)})"><span class="maq-nome">${h(m.nome)}</span>
        <span class="maq-resumo">${h(resumoMaquininha(m))}</span></button>
      <span class="maq-situacao">${ativa?'Ativa':'Desativada'}</span>
      ${pode?`<button type="button" class="op-btn maq-alternar" onclick="alternarMaquininha(${jsArg(m.id)})">${ativa?'Desativar':'Reativar'}</button>`:''}
    </div>`;
  };
  el.innerHTML = `<section class="finance-page maq-page">
    <div class="finance-top"><span class="finance-title-tab" style="margin-left:0">Maquininhas</span><div class="finance-actions">${pode?`<button type="button" class="op-btn primary" id="maqNova" onclick="abrirEdicaoMaquininha(null)"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Nova maquininha</button>`:''}</div></div>
    <div class="formas-corpo">
      <p class="formas-ajuda">${pode?'Cadastre cada maquininha de cartão com a taxa e o prazo do contrato. Ao receber em cartão, o caixa escolhe em qual passou.':h(AVISO_SO_CONSULTA)}</p>
      ${lista.length ? `<div class="maq-lista">${lista.map(linha).join('')}</div>` : '<p class="formas-ajuda">Nenhuma maquininha cadastrada. Sem maquininha, vale a taxa de cada forma de pagamento.</p>'}
    </div></section>`;
}

function maqCampoBloco(b, dado){
  const on = !!dado;
  return `<fieldset class="maq-bloco" data-bloco="${b.chave}"><legend><label class="forma-check"><input type="checkbox" id="maqFaz_${b.chave}" ${on?'checked':''}> Esta maquininha faz ${h(b.rotulo)}</label></legend>
    <div class="maq-campos" id="maqCampos_${b.chave}" ${on?'':'hidden'}>
      <div class="field"><label for="maqTaxa_${b.chave}">Taxa (%)</label><input id="maqTaxa_${b.chave}" inputmode="decimal" value="${on?h(String(dado.taxaPct).replace('.',',')):''}" placeholder="0"></div>
      <div class="field"><label for="maqPrazo_${b.chave}">Cai na conta em (dias)</label><input id="maqPrazo_${b.chave}" inputmode="numeric" value="${on?h(String(dado.prazoDias)):''}" placeholder="0"></div>
    </div></fieldset>`;
}

function abrirEdicaoMaquininha(id){
  if(!podeEditarCatalogo()){ toast(AVISO_SO_CONSULTA); return; }
  const maq = id ? (state.maquininhas||[]).find(m=>m && m.id===id) : null;
  if(id && !maq){ toast('Maquininha não encontrada.'); return; }
  const m = maq || { nome:'', cnpjCredenciadora:null, ativa:true, debito:null, credito:null, parcelado:null, pix:null, vale:null };
  const usada = !!maq && maquininhaUsada(maq.id);
  const taxas = taxasDoParcelado(m);
  const parc = m.parcelado;
  const bloco = c=>maqCampoBloco(MAQ_BLOCOS.find(b=>b.chave===c), m[c]);
  openModal(maq?'Editar maquininha':'Nova maquininha', `<div class="consumer-form-frame forma-form maq-form">
    <div class="field"><label for="maqNome">Nome</label><input id="maqNome" value="${h(m.nome)}" maxlength="40" placeholder="Ex.: Stone, Itaú laranjinha"></div>
    <div class="field"><label for="maqCnpj">CNPJ da credenciadora (opcional)</label><input id="maqCnpj" inputmode="numeric" value="${h(m.cnpjCredenciadora||'')}" maxlength="18"></div>
    ${bloco('debito')}${bloco('credito')}
    <fieldset class="maq-bloco" data-bloco="parcelado"><legend><label class="forma-check"><input type="checkbox" id="maqFaz_parcelado" ${parc?'checked':''}> Esta maquininha faz crédito parcelado</label></legend>
      <div class="maq-campos" id="maqCampos_parcelado" ${parc?'':'hidden'}>
        <div class="field"><label for="maqPrazo_parcelado">Cai na conta em (dias)</label><input id="maqPrazo_parcelado" inputmode="numeric" value="${parc?h(String(parc.prazoDias)):''}" placeholder="0"></div>
        <div class="field"><label for="maqJuros">Juros do parcelado</label><select id="maqJuros"><option value="estabelecimento" ${jurosDoParcelado(m)!=='administradora'?'selected':''}>Sem juros para o cliente (a casa paga)</option><option value="administradora" ${jurosDoParcelado(m)==='administradora'?'selected':''}>Com juros para o cliente (a administradora cobra)</option></select><small class="forma-dica">Com juros para o cliente, a casa recebe como crédito à vista (vale a taxa do crédito à vista).</small></div>
        <small class="forma-dica">Taxa de cada número de parcelas. Em branco = essa opção não aparece no caixa.</small>
        <div class="maq-parcelas">${MAQ_PARCELAS.map(n=>`<label class="maq-parcela" for="maqParc_${n}"><span>${n}x</span><input id="maqParc_${n}" inputmode="decimal" value="${n in taxas?h(String(taxas[n]).replace('.',',')):''}" placeholder="—"></label>`).join('')}</div>
      </div></fieldset>
    ${bloco('pix')}${bloco('vale')}
    ${usada?'<small class="forma-dica">Já usada em vendas: desative em vez de apagar.</small>':''}
    <div class="forma-acoes">${maq && !usada?`<button type="button" class="op-btn danger" id="maqApagar">Apagar</button>`:'<span></span>'}<span><button type="button" class="op-btn" onclick="closeModal()">Cancelar</button> <button type="button" class="op-btn primary" id="maqSalvar">Salvar</button></span></div></div>`);
  const modal = document.querySelector('#modalRoot .modal'); if(modal) modal.classList.add('forma-modal');
  ['debito','credito','parcelado','pix','vale'].forEach(c=>{
    const chk = document.getElementById('maqFaz_'+c);
    chk.onchange = ()=>{ document.getElementById('maqCampos_'+c).hidden = !chk.checked; };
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
  const item = { nome, cnpjCredenciadora: cnpjTxt || null };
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
  renderMaquininhas();
});
