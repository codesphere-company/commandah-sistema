/* ============ DELIVERY — PROCESSADOR (etapa 3, 15/12/2026) ============
   Pedido aceito no app (iFood) vira venda de delivery do Commandah sozinho, no molde do cardápio digital
   (operacao/cardapio-pedidos.js): qualquer aparelho com o caixa e o delivery liberados olha a fila a cada 15 s,
   pega o pedido pela RPC atômica delivery_pedido_pegar (só um aparelho por pedido), cria a venda ABERTA, manda os
   itens para a cozinha e as fichas para a impressora e liga a venda ao pedido (delivery_pedido_ligar_venda).
   Quem fecha é o caixa, pelo botão Receber da fila (janela de pagamento normal). Pedido cancelado ou recusado pelo
   app com a venda ainda aberta: a venda é cancelada e o estoque volta.
   Plano: docs/superpowers/plans/2026-12-15-delivery-fase1-etapa3.md. Regras puras (dlvLinhasDoPedido,
   dlvVendaDoPedido) testadas na bancada (t247). */
const DLV_NOME_PLAT = { ifood:'iFood', '99food':'99Food', keeta:'Keeta', rappi:'Rappi' };
let dlvProcOcupado = false;
let dlvCfgAtual = null; // etapa 4: delivery_config lida a cada volta (impressora, vias, som, aceite)

function dlvSouProcessador(){
  return !!(isCloudMode() && currentUser && hasPerm('caixa') && hasPerm('delivery'));
}

// Linhas da venda a partir do pedido do app (Rulings 2 e 3 do plano): o preço é o do app; o produto vem do vínculo
// (delivery_vinculos) ou do Código PDV igual ao código do app; sem nenhum dos dois, item avulso (sem baixa de estoque).
function dlvLinhasDoPedido(p, vinculos, produtos){
  const porVinculo = {};
  (vinculos || []).forEach(v => { if(v && v.ext_codigo) porVinculo[String(v.ext_codigo)] = v.product_id; });
  return (p.itens || []).map(it => {
    const qtd = Math.max(1, Math.round(Number(it.qtd) || 1));
    const preco = Math.round(((Number(it.total) || (Number(it.preco) || 0) * qtd) / qtd) * 100) / 100;
    const cod = it.ext_codigo ? String(it.ext_codigo) : '';
    const pid = cod ? (porVinculo[cod] || null) : null;
    const prod = (produtos || []).find(x => x && x.active !== false && (pid ? x.id === pid : (cod && String(x.pdvCode || '') === cod)));
    const extras = (it.opcoes || []).map(o => (Number(o.qtd) > 1 ? o.qtd + 'x ' : '') + (o.nome || '')).filter(Boolean);
    const notes = [extras.join(', '), it.obs || ''].filter(Boolean).join(' · ').slice(0, 300);
    return prod
      ? { productId:prod.id, name:prod.name, price:preco, qty:qtd, notes, estacao:prod.estacao || 'cozinha' }
      : { productId:null, name:String(it.nome || 'Item do app').slice(0, 120), price:preco, qty:qtd, notes, estacao:'cozinha', avulso:true };
  });
}

// Etapa 4: fichas do pedido agrupadas por estação. Impressora da configuração (vazia = a da estação, como no
// garçom) e vias de 1 a 3 (cada via repete o grupo inteiro).
function dlvJobsImpressao(items, cfg, impressoras){
  const grupos = {};
  (items || []).forEach(i => { const k = i.estacao || 'cozinha'; (grupos[k] = grupos[k] || []).push(i); });
  const fixa = cfg && cfg.impressora ? (impressoras || []).find(x => x && x.nome === cfg.impressora) : null;
  const vias = Math.min(3, Math.max(1, Math.round(Number(cfg && cfg.vias) || 1)));
  const jobs = Object.keys(grupos).map(estacao => {
    const pr = fixa || resolvePrinterFor(estacao, 'caixa');
    return { estacao, items:grupos[estacao], printer:pr ? pr.nome : null };
  });
  const todas = [];
  for(let v = 0; v < vias; v++) jobs.forEach(j => todas.push({ ...j }));
  return todas;
}

// Etapa 4: Reimprimir da fila (grupo Em preparo). Usa os itens da venda do pedido neste aparelho e a configuração
// lida pela fila (mais nova que a da última volta do processador).
function dlvReimprimir(p){
  const s = p && p.sale_id ? (state.sales || []).find(x => x.id === p.sale_id) : null;
  if(!s){ toast('A venda deste pedido ainda não chegou neste aparelho. Tente de novo em alguns segundos.'); return false; }
  const itens = (s.items || []).filter(i => !i.canceled && !i.weight);
  if(!itens.length){ toast('Este pedido não tem itens para imprimir.'); return false; }
  const plat = DLV_NOME_PLAT[p.plataforma] || p.plataforma;
  printNovoPedidoTickets(plat + ' #' + (p.codigo_curto || ''), '', 'Delivery ' + plat, dlvJobsImpressao(itens, (typeof dlvDados !== 'undefined' && dlvDados && dlvDados.config) || dlvCfgAtual, state.impressoras), s.orderNumber);
  logAction('Delivery ' + plat + ' #' + (p.codigo_curto || '') + ' reimpresso');
  return true;
}

// Etapa 4: som de pedido novo (aceite manual), pelo WebAudio, sem arquivo. Toca a cada volta enquanto houver pedido aguardando.
function dlvBip(){
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; if(!Ctx) return;
    const ctx = dlvBip.ctx || (dlvBip.ctx = new Ctx());
    [0, 0.25, 0.5].forEach(t => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = 988; g.gain.value = 0.1;
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.15);
    });
  } catch(e){ /* navegador bloqueou o som antes do primeiro clique: fica só a fila */ }
}

// Venda de delivery aberta para o pedido (sem itens: entram pelo envio à cozinha).
function dlvVendaDoPedido(p, orderNumber, agoraIso){
  const plat = DLV_NOME_PLAT[p.plataforma] || p.plataforma;
  const c = p.cliente || {}, e = p.endereco || null;
  const endereco = e ? [e.endereco, e.complemento, e.bairro, e.cidade].filter(Boolean).join(', ') : '';
  const pagoNoApp = !(p.pagamento && p.pagamento.tipo === 'entrega');
  const notas = [
    pagoNoApp ? 'Pago no ' + plat : 'Receber na entrega' + (p.pagamento && p.pagamento.forma ? ' (' + p.pagamento.forma + ')' : ''),
    Number(p.desconto) > 0 ? 'Desconto do app ' + fmt(p.desconto) : '',
    c.telefone ? 'Tel. ' + c.telefone + (c.localizador ? ' (localizador ' + c.localizador + ')' : '') : '',
    p.obs || ''
  ].filter(Boolean).join(' · ');
  return {
    id:uid(), type:'delivery', orderNumber, memberId:null,
    customerName:(plat + ' #' + (p.codigo_curto || '') + (c.nome ? ' · ' + c.nome : '')).slice(0, 120),
    address:endereco, deliveryReference:(e && e.referencia) || '', deliveryLocal:'', deliveryAreaId:null, estimatedMinutes:0,
    deliveryFee:p.entrega_por === 'loja' ? (Number(p.taxa_entrega) || 0) : 0, driver:'',
    items:[], total:0, status:'open', payments:[], notes:notas.slice(0, 500),
    openedAt:agoraIso, operatorName:'Delivery ' + plat,
    deliveryStatus:'preparando', deliveryStatusAt:agoraIso,
    origem:{ plataforma:p.plataforma, extId:p.ext_id, codigoCurto:p.codigo_curto || '', pagoNoApp, pedidoId:p.id }
  };
}

// Forma "Pago no iFood" em Recebimentos, criada na primeira vez (não entra no dinheiro do caixa: tipo Outros).
async function dlvFormaApp(plataforma){
  const method = 'app:' + plataforma;
  if(!Array.isArray(state.paymentMethods)) state.paymentMethods = [];
  if(state.paymentMethods.some(f => f && f.method === method)) return;
  state.paymentMethods.push({ method, nome:'Pago no ' + (DLV_NOME_PLAT[plataforma] || plataforma), tipo:'outros', naVenda:true, noFiado:false, confere:'ninguem' });
  await save('paymentMethods');
}

async function dlvProcessarPedido(id, vinculos){
  const { data, error } = await supabaseClient.rpc('delivery_pedido_pegar', { p_id:id });
  const p = Array.isArray(data) ? data[0] : data;
  if(error || !p) return;
  try {
    const fresh = await fetchFreshSales(); if(fresh) state.sales = fresh;
    // Já existe venda deste pedido (aparelho caiu depois de criar e antes de ligar): só liga.
    let s = state.sales.find(x => x.origem && x.origem.pedidoId === p.id);
    if(!s){
      await dlvFormaApp(p.plataforma);
      s = dlvVendaDoPedido(p, await nextOrderNumber(), new Date().toISOString());
      state.sales.push(s); await save('sales');
      const plat = DLV_NOME_PLAT[p.plataforma] || p.plataforma;
      const who = plat + ' #' + (p.codigo_curto || '');
      const agora = new Date().toISOString();
      const items = dlvLinhasDoPedido(p, (vinculos || []).filter(v => v.plataforma === p.plataforma), state.products).map(i => ({ ...i, lineId:uid(), sent:false, addedAt:agora, addedBy:'Delivery ' + plat, local:'Delivery ' + plat, requesterId:null, requesterName:who, requesterType:'avulso' }));
      // O app já aceitou: a cozinha recebe mesmo fora do horário (Ruling 4).
      const foi = items.length > 0 && await sendItemsToKitchen(s.id, items, who, 'delivery', 'Delivery ' + plat, { cozinhaConfirmada:true });
      if(foi){
        items.forEach(i => { i.sent = true; });
        printNovoPedidoTickets(who, '', 'Delivery ' + plat, dlvJobsImpressao(items, dlvCfgAtual, state.impressoras), s.orderNumber);
      } else {
        toast('Pedido ' + who + ' virou a venda #' + s.orderNumber + ', mas não foi para a cozinha. Abra o pedido e envie.', 'erro');
      }
      await commitSaleChange(s.id, cur => { cur.items = [...(cur.items || []), ...items]; cur.total = saleTotal(cur.items); });
      logAction('Delivery ' + who + ' virou a venda #' + s.orderNumber + ' (' + fmt(p.total) + ')');
      toast('Novo pedido ' + who + ' na cozinha.');
    }
    await supabaseClient.rpc('delivery_pedido_ligar_venda', { p_id:p.id, p_sale_id:s.id, p_order_number:s.orderNumber || null });
    if(!document.querySelector('#modalRoot .modal')) renderAll();
  } catch(e){
    console.error('[delivery] processar', e); // processando_em vence em 2 min e outro aparelho tenta de novo
  }
}

// Cancelado ou recusado pelo app: cancela a venda ainda aberta e devolve o estoque do que foi para a cozinha.
async function dlvCancelarVenda(saleId, plataforma){
  const s = state.sales.find(x => x.id === saleId);
  if(!s || s.status !== 'open' || s.canceled) return;
  const enviados = (s.items || []).filter(i => i.sent && !i.canceled);
  if(enviados.length && !await restoreInsumosForItems(enviados)) return; // tenta de novo na próxima volta
  const quem = 'Cancelado pelo ' + (DLV_NOME_PLAT[plataforma] || plataforma), agora = new Date().toISOString();
  await commitSaleChange(saleId, cur => {
    if(cur.status !== 'open' || cur.canceled) return false;
    (cur.items || []).forEach(i => { if(!i.canceled){ i.canceled = true; i.canceledAt = agora; i.canceledBy = quem; i.canceledReason = quem; } });
    cur.status = 'closed'; cur.canceled = true; cur.canceledAt = agora; cur.canceledBy = quem; cur.canceledReason = quem; cur.closedAt = agora;
    cur.deliveryStatus = 'cancelado'; cur.deliveryStatusAt = agora;
  });
  try { await OrdersStore.cancelBySale(saleId); } catch(e){ console.error('[delivery] cozinha', e); }
  logAction('Delivery #' + (s.orderNumber || '') + ' cancelado pelo app; estoque devolvido');
  toast('O app cancelou o pedido #' + (s.orderNumber || '') + '. Venda cancelada e estoque devolvido.', 'erro');
}

async function dlvProcTick(){
  if(!dlvSouProcessador() || dlvProcOcupado || typeof supabaseClient === 'undefined' || !supabaseClient) return;
  dlvProcOcupado = true;
  try {
    const desde = new Date(Date.now() - 2 * 86400000).toISOString();
    const { data:cfg } = await supabaseClient.from('delivery_config').select('aceite,impressora,vias,som').limit(1);
    dlvCfgAtual = (cfg && cfg[0]) || null;
    if(dlvCfgAtual && dlvCfgAtual.som && dlvCfgAtual.aceite === 'manual'){
      const { data:aguardando } = await supabaseClient.from('delivery_pedidos').select('id').eq('status', 'novo').gte('criado_em', desde).limit(1);
      if(aguardando && aguardando.length) dlvBip();
    }
    const { data:novos, error } = await supabaseClient.from('delivery_pedidos').select('id').is('sale_id', null)
      .in('status', ['aceito','preparo','pronto','saiu','concluido']).gte('criado_em', desde).order('criado_em').limit(5);
    if(!error && novos && novos.length){
      const { data:vinculos } = await supabaseClient.from('delivery_vinculos').select('plataforma,ext_codigo,product_id');
      for(const r of novos) await dlvProcessarPedido(r.id, vinculos || []); // filtrados pela plataforma em dlvProcessarPedido
    }
    const { data:cancelados } = await supabaseClient.from('delivery_pedidos').select('sale_id,plataforma')
      .in('status', ['cancelado','recusado']).not('sale_id', 'is', null).gte('criado_em', desde).limit(20);
    const abertas = (cancelados || []).filter(c => state.sales.some(x => x.id === c.sale_id && x.status === 'open' && !x.canceled));
    if(abertas.length){
      const fresh = await fetchFreshSales(); if(fresh) state.sales = fresh;
      for(const c of abertas) await dlvCancelarVenda(c.sale_id, c.plataforma);
      if(!document.querySelector('#modalRoot .modal')) renderAll();
    }
  } catch(e){ console.error('[delivery] fila do processador', e); }
  finally { dlvProcOcupado = false; }
}
setInterval(dlvProcTick, 15000);
setTimeout(dlvProcTick, 4000);
