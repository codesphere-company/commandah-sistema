/* ============ VENDAS: COBRANÇA NA MAQUININHA (t-rec3) ============ */
// Recebimentos etapa 3 (03/12/2026, pedido do dono): no caixa, a forma de maquininha com código ativado manda o
// valor, a forma e as parcelas para a maquininha (função "cobranca") e a parte só entra quando ela aprova.
// Só vale com "Cobrar na maquininha pelo caixa" ligado (maquininhaNoCaixa, Recebimentos). A tela de pagamento
// (vendas/pagamento.js) mostra a espera; aqui fica só a conversa com a função.

let _cobMaqTerminais = null; // lido uma vez por abertura da tela de pagamento
function cobMaqLimparCache(){ _cobMaqTerminais = null; }

// A maquininha cadastrada tem código ativado num recebimento? Sem a opção ligada ou sem nuvem: null (fluxo de hoje).
async function terminalDaMaquininha(maquininhaId){
  if(!maquininhaId || !maquininhaNoCaixa()) return null;
  if(!(typeof isCloudMode==='function' && isCloudMode() && typeof supabaseClient!=='undefined' && supabaseClient)) return null;
  if(!_cobMaqTerminais){
    try{
      const { data, error } = await supabaseClient.from('pagamento_terminais').select('id,maquininha_id,codigo');
      _cobMaqTerminais = error ? [] : (data||[]);
    }catch(e){ _cobMaqTerminais = []; }
  }
  return _cobMaqTerminais.find(t=>t.maquininha_id===maquininhaId) || null;
}

// Forma da maquininha no formato da função: débito, crédito, Pix ou voucher (vale).
function formaConnect(method){
  const b = blocoDoMetodo(method);
  if(b==='vale') return 'voucher';
  return ['debito','credito','pix'].includes(b) ? b : null;
}
// Forma que voltou da maquininha → forma de pagamento do sistema (a primeira ligada daquele tipo).
function metodoDaFormaConnect(forma, metodos){
  const bloco = forma==='voucher' ? 'vale' : forma;
  const m = (metodos||[]).find(x=>x && x.method && blocoDoMetodo(x.method)===bloco);
  return m ? m.method : null;
}

const COB_MAQ_FINAIS = ['paga','recusada','cancelada','expirada','devolvida','desconhecida'];
const COB_MAQ_INTERVALO = 2000;
const COB_MAQ_LIMITE = 16*60*1000; // a função expira em 15 min sem resposta; a tela desiste logo depois

// Cria a cobrança e pergunta a situação a cada 2 s até uma situação final.
// Devolve { promessa, cancelar }. promessa → { situacao, cobranca?, motivo? }; situacao 'falha' = não criou.
function cobrarNaMaquininha(o){
  let parar = false, id = null;
  const espera = ms => new Promise(r=>setTimeout(r, ms));
  const promessa = (async ()=>{
    const r = await recebimentosChamar({ acao:'cobrar', origem:'venda', origemId:o.origemId, valorCentavos:o.valorCentavos,
      capacidade:'maquininha', terminalId:o.terminalId, chave:o.chave, forma:o.forma||undefined, parcelas:o.parcelas||1,
      ...(o.parcelamento ? { parcelamento:o.parcelamento } : {}),
      // t-ctef-vias (10/12, dono): quem imprime as fichas na maquininha escolhe na maquininha as vias do cartão.
      ...(typeof fichasNaMaquininhaLigado==='function' && fichasNaMaquininhaLigado() ? { vias:'perguntar' } : {}) });
    // naoEnviada: só quando o servidor garante que nada foi à maquininha (rede caída, queda no criar ou maquininha
    // ocupada NÃO garantem: pode haver cobrança viva nela).
    if(!r || r.falha || !r.cobranca) return { situacao:'falha', naoEnviada:!!(r && r.naoEnviada), motivo:(r && r.falha) || 'Não deu para falar com a maquininha.' };
    let c = r.cobranca; id = c.id;
    cobMaqPendenteAdd(id, o.origemId); // revisão final I2: achar de novo se a página recarregar
    if(o.aoMudar) o.aoMudar(c);
    const ate = Date.now()+COB_MAQ_LIMITE;
    while(!COB_MAQ_FINAIS.includes(c.situacao) && Date.now()<ate){
      await espera(COB_MAQ_INTERVALO);
      const q = await recebimentosChamar({ acao:'consultar', id });
      if(q && q.cobranca){ c = q.cobranca; if(o.aoMudar) o.aoMudar(c); }
      if(parar && !COB_MAQ_FINAIS.includes(c.situacao)){
        // Cancelar pedido: a função tenta tirar da fila; a ConnectTEF não deixa (a cobrança segue aberta, revisão
        // final C1), então segue esperando a maquininha até ela responder ou vencer.
        const k = await recebimentosChamar({ acao:'cancelar', id });
        if(k && k.cobranca) c = k.cobranca;
        parar = false;
        if(!COB_MAQ_FINAIS.includes(c.situacao) && o.aoNaoCancelou) o.aoNaoCancelou();
      }
    }
    if(!COB_MAQ_FINAIS.includes(c.situacao)) return { situacao:'sem_resposta', cobranca:c, motivo:'A maquininha não respondeu.' };
    if(c.situacao!=='paga') cobMaqPendenteTirar(id);
    const d = c.dados_autorizacao || {};
    return { situacao:c.situacao, cobranca:c, motivo:d.mensagem || '' };
  })();
  return { promessa, cancelar(){ parar = true; } };
}

// ---- Revisão final I2: página recarregada ou fechada no meio ----
// O navegador pergunta antes de sair enquanto a maquininha espera ou há parte já paga na tela.
window.addEventListener('beforeunload', e=>{
  const root = document.getElementById('modalRoot'), esp = document.getElementById('payMaqEspera');
  if(root && (root.dataset.maqPaga==='true' || (root.dataset.locked==='true' && esp && !esp.hidden))){ e.preventDefault(); e.returnValue = ''; }
});
// Este aparelho guarda os ids das cobranças que mandou até a venda ligar ou a parte sair; depois de recarregar,
// as que ficaram pagas e sem venda são oferecidas de novo.
const COB_MAQ_PENDENTES = 'commandah:cobMaqPendentes';
function cobMaqPendentes(){ try{ const v = JSON.parse(localStorage.getItem(COB_MAQ_PENDENTES)||'[]'); return Array.isArray(v) ? v.filter(x=>x && x.id) : []; }catch(e){ return []; } }
function cobMaqGuardar(lista){ try{ localStorage.setItem(COB_MAQ_PENDENTES, JSON.stringify(lista.slice(-20))); }catch(e){} }
function cobMaqPendenteAdd(id, origemId){ if(!id) return; const l = cobMaqPendentes().filter(x=>x.id!==id); l.push({ id, origemId:String(origemId||'') }); cobMaqGuardar(l); }
function cobMaqPendenteTirar(ids){ const s = new Set([].concat(ids||[])); cobMaqGuardar(cobMaqPendentes().filter(x=>!s.has(x.id))); }
// Cobranças desta conta já pagas na maquininha e ainda sem venda (antes de irem para Conferir).
// Comanda: só as desta comanda. Balcão (origem nova a cada abertura): as de qualquer balcão deste aparelho.
async function cobrancasAprovadasSemVenda(origemId){
  const pend = cobMaqPendentes().filter(x=>x.origemId===origemId || (/^balcao-/.test(origemId||'') && /^balcao-/.test(x.origemId)));
  if(!pend.length || !maquininhaNoCaixa()) return [];
  if(!(typeof isCloudMode==='function' && isCloudMode() && typeof supabaseClient!=='undefined' && supabaseClient)) return [];
  try{
    const { data, error } = await supabaseClient.from('cobrancas').select('id,situacao,vinculo,conferir,terminal_id,valor_centavos,valor_pago_centavos,dados_autorizacao,pago_em')
      .in('id', pend.map(x=>x.id));
    if(error) return [];
    const boas = (data||[]).filter(c=>c.situacao==='paga' && !c.vinculo && !c.conferir);
    // Limpa o que já se resolveu (ligada, em Conferir, recusada...). Aberta ainda fica guardada.
    const abertas = new Set((data||[]).filter(c=>['criada','aguardando','desconhecida'].includes(c.situacao)).map(c=>c.id));
    cobMaqPendenteTirar(pend.filter(x=>!abertas.has(x.id) && !boas.some(c=>c.id===x.id)).map(x=>x.id));
    await terminalDaMaquininha('__carregar'); // enche o cache dos terminais
    boas.sort((a,b)=>String(b.pago_em||'').localeCompare(String(a.pago_em||'')));
    return boas.map(c=>({ ...c, maquininhaId:((_cobMaqTerminais||[]).find(t=>t.id===c.terminal_id)||{}).maquininha_id||'' }));
  }catch(e){ return []; }
}


/* 04/12 (pedido do dono): "quando o cliente vai pagar o fiado, não está conectando direto com a maquininha".
   Pagamento do fiado em cartão/Pix com a maquininha ligada (colaborador ou caixa deste aparelho) e ativada no TEF:
   manda o valor e só lança depois de aprovado. Devolve: undefined = sem integração (segue como antes, digitado na
   maquininha); null = não aprovado / cancelado (não lança); objeto = dados da maquininha para o lançamento. */
function cobMaqTela(html){
  let el = document.getElementById('cobMaqTela');
  if(!html){ if(el) el.remove(); return; }
  if(!el){ el = document.createElement('div'); el.id = 'cobMaqTela'; el.className = 'gc-maq-espera'; el.setAttribute('role','alertdialog'); el.setAttribute('aria-live','polite'); document.body.appendChild(el); }
  el.innerHTML = `<div class="gc-maq-caixa">${html}</div>`;
}
async function cobrarFiadoNaMaquininha(method, valor, member, entryId){
  if(typeof maquininhaPadraoAqui!=='function' || !maquininhaNoCaixa()) return undefined;
  cobMaqLimparCache();
  let maq = maquininhaPadraoAqui(method), term = maq ? await terminalDaMaquininha(maq.id) : null;
  if(!maq){
    // 04/12 (dono): sem maquininha ligada, pergunta em qual mandar (só as integradas); "Sem maquininha" segue digitado nela.
    const integ = [];
    for(const m of maquininhasDoMetodo(method)){ const t = await terminalDaMaquininha(m.id); if(t) integ.push({ m, t }); }
    if(!integ.length) return undefined;
    const esc = await new Promise(res=>{
      cobMaqTela(`<p class="gc-maq-t">Mandar para qual maquininha?</p><p class="gc-maq-v mono">${fmt(valor)}</p><p class="sub">Fiado de ${h(member.name)} · ${h(methodLabel(method))}</p>`
        + integ.map((x,i)=>`<button type="button" class="btn btn-primary" data-i="${i}">${h(x.m.nome||'Maquininha')}</button>`).join(' ')
        + ` <button type="button" class="btn" data-i="-1">Sem maquininha</button> <button type="button" class="btn" data-i="-2">Voltar</button>`);
      document.querySelectorAll('#cobMaqTela button[data-i]').forEach(b=>b.onclick=()=>res(Number(b.dataset.i)));
    });
    cobMaqTela('');
    if(esc===-2) return null;
    if(esc<0) return undefined;
    maq = integ[esc].m; term = integ[esc].t;
  }
  if(!term) return undefined;
  return cobrarValorNaMaquininha({ method, valor, maq, term, parcelas:1, origemId:'fiado-'+entryId, chave:'fiado:'+entryId, sub:'Fiado de '+member.name });
}

/* 04/12 (pedido do dono: "com a TEF não deixa dividir a conta, a pessoa pagar só o que consumiu"): cobrança de um valor
   avulso na maquininha integrada, usada no fiado e no Dividir por produto. Devolve undefined = seguir sem integração
   (nada enviado); null = não aprovado; objeto = dados da aprovação (cobrancaId, bandeira, nsu, taxa da bandeira). */
async function cobrarValorNaMaquininha({ method, valor, maq, term, parcelas, origemId, chave, sub }){
  parcelas = Math.max(1, Number(parcelas)||1);
  const forma = formaConnect(method);
  const parcelamento = forma==='credito' && parcelas>1 && typeof jurosDoParcelado==='function' ? jurosDoParcelado(maq) : undefined;
  const nome = h(maq.nome||'maquininha');
  cobMaqTela(`<p class="gc-maq-t">Aguardando na ${nome}</p><p class="gc-maq-v mono">${fmt(valor)}</p><p class="sub">${h(sub||'')} · ${h(methodLabel(method))}${parcelas>1?' '+parcelas+'x':''}</p><p class="sub" id="cobMaqMsg">Passe o cartão na maquininha.</p><button type="button" class="btn" id="cobMaqCancelar">Cancelar</button>`);
  const cob = cobrarNaMaquininha({ terminalId:term.id, origemId, valorCentavos:Math.round(valor*100), forma, parcelas, parcelamento, chave:chave+':'+Date.now().toString(36), // nova a cada tentativa (recusada não volta igual)
    aoNaoCancelou:()=>{ const m = document.getElementById('cobMaqMsg'); if(m) m.textContent = 'A maquininha não deixa cancelar daqui. Cancele nela; esta tela segue quando ela responder.'; } });
  const bc = document.getElementById('cobMaqCancelar');
  if(bc) bc.onclick = ()=>{ bc.disabled = true; const m = document.getElementById('cobMaqMsg'); if(m) m.textContent = 'Pedindo para cancelar…'; cob.cancelar(); };
  const res = await cob.promessa;
  cobMaqTela('');
  if(res.situacao==='paga'){
    const c = res.cobranca, d = c.dados_autorizacao || {};
    const nParc = Number(d.parcelas)||parcelas;
    const r = retratoMaquininha(method, maq.id, nParc, d.bandeira) || {};
    const pago = Number.isInteger(c.valor_pago_centavos) ? arredondaCentavos(c.valor_pago_centavos/100) : valor;
    if(Math.abs(pago-valor)>TOLERANCIA_CENTAVO) toast('A maquininha recebeu '+fmt(pago)+' (pedido: '+fmt(valor)+'). Confira em Financeiro › Cobranças.');
    return { cobrancaId:c.id, maquininhaId:maq.id, maquininhaNome:maq.nome, parcelas:nParc, bandeira:String(d.bandeira||''), nsu:String(d.nsu||''), autorizacao:String(d.autorizacao||''), taxaPct:r.taxaPct, prazoDias:r.prazoDias };
  }
  if(res.situacao==='falha' && res.naoEnviada){
    const ok = await askConfirm({ title:'Maquininha fora da integração', message:(res.motivo||'Não deu para mandar à maquininha.')+' Nada foi enviado a ela. Passar digitando o valor na maquininha e lançar?', confirmLabel:'Lançar sem integração', cancelLabel:'Voltar', danger:false });
    return ok ? undefined : null;
  }
  const motivos = { recusada:'Recusado na maquininha'+(res.motivo?': '+res.motivo:'.'), cancelada:'Cancelado na maquininha.', expirada:'A maquininha não respondeu. Confira nela antes de cobrar de novo.',
    sem_resposta:'A maquininha não respondeu. Confira nela antes de cobrar de novo.', falha:(res.motivo||'Não deu para falar com a maquininha.')+' Confira nela antes de tentar de novo.',
    desconhecida:'Sem resposta da maquininha. Confira nela; o administrador resolve em Financeiro › Cobranças.' };
  toast(motivos[res.situacao] || res.motivo || 'Não aprovado.');
  return null;
}


/* 04/12 (pedido do dono): "quando o cliente for pagar o fiado (botão Pagar do bloqueio ou Conta do Cliente), antes de
   lançar para a maquininha, perguntar se quer pegar mais alguma coisa para lançar junto". Pagamento em débito, crédito
   ou Pix. Devolve 'sim' (vai para a Ficha com o cliente e o fiado junto), 'nao' (cobra só o fiado) ou 'voltar'. */
function perguntarLevarMais(member, valor, o){
  o = o || {};
  return new Promise(res=>{
    cobMaqTela(`<p class="gc-maq-t">${h(o.titulo||'Vai levar mais alguma coisa?')}</p><p class="sub">${o.linha?h(o.linha):`Fiado de ${h(member.name)}: <b class="mono">${fmt(valor)}</b>`}</p><p class="sub">${h(o.dica||'Lance os produtos e passe tudo de uma vez na maquininha.')}</p>`
      + `<button type="button" class="btn btn-primary" data-r="sim">Sim, adicionar produtos</button> <button type="button" class="btn" data-r="nao">${h(o.nao||'Não, só o fiado')}</button> <button type="button" class="btn" data-r="voltar">Voltar</button>`);
    document.querySelectorAll('#cobMaqTela button[data-r]').forEach(b=>b.onclick=()=>{ cobMaqTela(''); res(b.dataset.r); });
    const p = document.querySelector('#cobMaqTela button[data-r="sim"]'); if(p) p.focus();
  });
}
// "Sim": abre a Ficha com o cliente ligado. No Cobrar, o pagamento já traz "Cobrar a pendência anterior junto" marcado.
function irParaFichaComFiado(member){
  afterFiadoPaid = null; blockedContinue = null;
  closeModal();
  switchView('balcao');
  if(typeof newDraft==='function') newDraft('balcao');
  currentSaleDraft.memberId = member.id; currentSaleDraft.customerName = member.name;
  if(typeof renderBalcao==='function') renderBalcao();
  toast('Adicione os produtos e toque em Cobrar: o fiado de '+fmt(Number(member.debt)||0)+' vai junto.');
}
