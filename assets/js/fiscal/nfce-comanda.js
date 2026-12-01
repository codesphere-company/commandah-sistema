// ---------- t207: NFC-e da comanda (Edge Function "nfce"; por enquanto só homologação) ----------
function nfceCanUse(sale){ return !!(sale && sale.status==='closed' && !sale.canceled && isCloudMode() && supabaseClient && ((currentUser && (currentUser.role==='admin'||currentUser.role==='caixa'||currentUser.role==='garcom')) || sessionIsOwner)); }
async function nfceCall(action, saleId, extra){
  try{
    const { data, error } = await supabaseClient.functions.invoke('nfce', { body:{ action, sale_id:saleId, ...(extra||{}) } });
    if(error){
      let j = null; try{ j = await error.context.json(); }catch(e){}
      if(j && j.error) return { error:j.error, problemas:j.problemas||[] };
      return { error: /Failed to send|fetch/i.test(error.message||'') ? 'Sem conexão com o servidor. Confira a internet.' : 'O emissor de NFC-e ainda não está ativo no servidor.' };
    }
    return data || {};
  }catch(e){ return { error:'Sem conexão com o servidor. Confira a internet.' }; }
}
// Prazo da SEFAZ para cancelar NFC-e: 30 minutos depois da autorização.
const NFCE_CANCEL_MIN = 30;
function nfceMinutesSince(t){ return t ? Math.floor((Date.now() - new Date(t).getTime())/60000) : Infinity; }
function nfceNotaHtml(n){
  const amb = n.ambiente===2 ? ' <span class="tag tag-gray">homologação (teste)</span>' : '';
  const when = n.created_at ? reportDateTime(n.created_at) : '';
  if(n.status==='cancelada') return `<p style="margin:4px 0"><span class="tag tag-gray">⊘ Cancelada</span>${amb} nº ${h(String(n.numero||'—'))} · série ${h(String(n.serie||'—'))}<br><span class="sub">Cancelada ${n.cancelada_em?h(reportDateTime(n.cancelada_em)):''}${n.cancelada_por?' por '+h(n.cancelada_por):''}: ${h(n.cancel_motivo||'')}</span></p>`;
  if(n.status==='autorizada'){
    const left = NFCE_CANCEL_MIN - nfceMinutesSince(n.created_at);
    return `<p style="margin:4px 0"><span class="tag tag-green">✓ Autorizada</span>${amb} nº ${h(String(n.numero||'—'))} · série ${h(String(n.serie||'—'))} · ${h(when)}<br><span class="sub mono" style="word-break:break-all">Chave ${h(n.chave||'—')}</span></p>
    ${n.id?`<button class="op-btn" onclick="printNfceDanfe(${jsArg(n.id)})"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir cupom da NFC-e</button>`:''}
    ${left>0?(isAdminUser()?`<button class="op-btn" onclick="openCancelNfce(${jsArg(n.sale_id)})">⊘ &nbsp; Cancelar NFC-e (faltam ${left} min)</button>`:'<span class="sub">Só o administrador cancela NFC-e.</span>'):'<span class="sub">Prazo de cancelamento (30 min) encerrado.</span>'}`;
  }
  return `<p style="margin:4px 0"><span class="tag tag-red">✗ ${n.status==='rejeitada'?'Recusada pela SEFAZ':'Falha no envio'}</span>${amb} ${h(when)}<br><span class="sub">${n.cod_status?h(String(n.cod_status))+' · ':''}${h(n.motivo||'')}</span></p>`;
}
async function loadNfceBox(saleId, flash){
  const box = document.getElementById('nfceBox'); if(!box) return;
  const r = await nfceCall('consultar', saleId);
  if(document.getElementById('nfceBox')!==box) return;
  const notas = r.notas || [], ok = notas.find(n=>n.status==='autorizada');
  box.innerHTML = `<b>NFC-e</b>${flash||''}
    ${r.error?`<p class="sub" style="margin:4px 0">${h(r.error)}</p>`:notas.length?notas.slice(0,3).map(nfceNotaHtml).join(''):'<p class="sub" style="margin:4px 0">Nenhuma NFC-e emitida para esta comanda.</p>'}
    ${!ok&&!r.error?`<div class="field nfce-doc"><label for="nfceDocNota">CPF ou CNPJ na nota (opcional)</label><input id="nfceDocNota" inputmode="numeric" maxlength="18" placeholder="Só os números" value="${h(docNotaFormatado(((state.sales.find(x=>x.id===saleId)||{}).cpfNaNota)||''))}"></div>`:''}
    ${!ok&&!r.error?`<button class="op-btn" id="nfceEmitBtn" onclick="emitNfceForSale(${jsArg(saleId)})"><span class="b-ic" aria-hidden="true">${ICN.doc}</span> ${nfceSettings().ambiente===1?'Emitir NFC-e':'Emitir NFC-e de teste (homologação)'}</button>`:''}`;
}
// 08/11 (pedido do dono): só o administrador (ou o dono) cancela NFC-e; a função nfce também recusa.
function openCancelNfce(saleId){
  if(!isAdminUser()){ toast('Só o administrador cancela NFC-e.'); return; }
  openModal('Cancelar NFC-e', `
    <p class="sub" style="margin-top:0">A SEFAZ aceita o cancelamento até 30 minutos depois da autorização. Depois de cancelada, a comanda pode receber uma NFC-e nova.</p>
    <div class="field"><label for="nfceCancelMotivo">Motivo (mínimo 15 letras) *</label><input id="nfceCancelMotivo" maxlength="255" placeholder="Ex.: pagamento lançado na forma errada"></div>
    <p id="nfceCancelErr" class="sub" style="color:var(--c-danger)" hidden></p>
    <div class="row"><button class="btn" id="nfceCancelBack">Voltar</button><button class="btn btn-danger-solid" id="nfceCancelBtn">Cancelar a NFC-e</button></div>`);
  document.getElementById('nfceCancelMotivo').focus();
  document.getElementById('nfceCancelBack').onclick = ()=>{ closeModal(); openOrderHistoryDetail(saleId); };
  document.getElementById('nfceCancelBtn').onclick = async ()=>{
    const motivo = document.getElementById('nfceCancelMotivo').value.trim(), err = document.getElementById('nfceCancelErr'), btn = document.getElementById('nfceCancelBtn');
    if(motivo.length<15){ err.hidden=false; err.textContent='Escreva o motivo com pelo menos 15 letras.'; return; }
    btn.disabled = true; btn.textContent = 'Cancelando…';
    const r = await nfceCall('cancelar', saleId, { justificativa: motivo });
    if(r.error){ err.hidden=false; err.textContent=r.error; btn.disabled=false; btn.textContent='Cancelar a NFC-e'; return; }
    toast('NFC-e cancelada.'); logAction('NFC-e cancelada: pedido '+saleId+' — '+motivo);
    closeModal(); openOrderHistoryDetail(saleId);
  };
}
// Reabrir comanda com NFC-e autorizada: dentro dos 30 min a nota é cancelada junto; depois, bloqueia.
async function nfceAutorizadaDaComanda(saleId){
  if(!isCloudMode() || !supabaseClient) return null;
  try{
    const { data } = await supabaseClient.from('nfce_notas').select('id, numero, serie, ambiente, created_at').eq('sale_id', saleId).eq('status','autorizada').order('created_at',{ascending:false}).limit(1);
    return (data && data[0]) || null;
  }catch(e){ return null; }
}
// 01/12 (pedido do dono): CPF ou CNPJ do cliente na NFC-e. A função nfce já lê sale.cpfNaNota (11 ou 14 dígitos).
function docNotaDigitos(v){ return String(v||'').replace(/\D/g,''); }
function cpfValido(c){
  if(!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  const dv = n=>{ let s=0; for(let i=0;i<n;i++) s += Number(c[i])*(n+1-i); const r=(s*10)%11; return r===10?0:r; };
  return dv(9)===Number(c[9]) && dv(10)===Number(c[10]);
}
function cnpjValido(c){
  if(!/^\d{14}$/.test(c) || /^(\d)\1{13}$/.test(c)) return false;
  const dv = n=>{ const pesos = n===12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; let s=0; for(let i=0;i<n;i++) s += Number(c[i])*pesos[i]; const r=s%11; return r<2?0:11-r; };
  return dv(12)===Number(c[12]) && dv(13)===Number(c[13]);
}
// '' = vazio (sem documento); null = inválido; senão os dígitos.
function docNotaLido(v){ const d = docNotaDigitos(v); if(!d) return ''; return (d.length===11 && cpfValido(d)) || (d.length===14 && cnpjValido(d)) ? d : null; }
function docNotaFormatado(d){ d = docNotaDigitos(d); return d.length===11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4') : d.length===14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/,'$1.$2.$3/$4-$5') : d; }
async function emitNfceForSale(saleId){
  const docEl = document.getElementById('nfceDocNota');
  if(docEl){
    const d = docNotaLido(docEl.value);
    if(d===null){ toast('CPF ou CNPJ inválido. Confira os números ou deixe em branco.'); docEl.focus(); return; }
    const sale = state.sales.find(x=>x.id===saleId);
    if(sale && (sale.cpfNaNota||'')!==d){ if(d) sale.cpfNaNota = d; else delete sale.cpfNaNota; await save('sales'); }
  }
  const btn = document.getElementById('nfceEmitBtn'); if(btn){ btn.disabled = true; btn.textContent = 'Emitindo…'; }
  const r = await nfceCall('emitir', saleId);
  let flash = '';
  if(r.error){
    flash = `<div class="sub" style="margin:6px 0;color:var(--c-danger)">${h(r.error)}${(r.problemas||[]).length?'<ul style="margin:4px 0 0 18px">'+r.problemas.map(p=>'<li>'+h(p)+'</li>').join('')+'</ul>':''}</div>`;
  } else if(r.nota){
    toast(r.nota.status==='autorizada' ? 'NFC-e autorizada'+(r.nota.ambiente===2?' (homologação)':'')+'.' : 'A SEFAZ recusou a NFC-e: '+(r.nota.motivo||''));
    if(r.nota.status==='autorizada') logAction('NFC-e '+(r.nota.ambiente===2?'de teste ':'')+'autorizada: pedido '+saleId);
  }
  await loadNfceBox(saleId, flash);
}
