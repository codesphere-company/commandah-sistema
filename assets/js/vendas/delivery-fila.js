/* ============ DELIVERY: FILA DOS APPS ============
   Delivery fase 1, etapa 1 (15/12/2026): pedidos do iFood, 99Food, Keeta e Rappi numa fila só, no visual A
   (estilo C) escolhido pelo dono. Design: docs/superpowers/specs/2026-12-15-delivery-fase1-design.md.
   Maquete: https://claude.ai/artifact/6zVNAW94REMWPxqcf7AYDG. Nesta etapa ainda não há conector: sem plataforma
   ligada, a tela mostra os pedidos de demonstração (dlvDemo). As regras abaixo são puras (teste t244).
   Etapa 2 (15/12): os botões falam com o iFood pela Edge Function "delivery" e o aparelho manda sinal de vida.
   Etapa 4 (15/12): aviso de item sem produto com "Ligar a um produto", Reimprimir e Configurar (vendas/delivery-config.js). */
const DLV_GRUPOS = [
  { id:'novo',    nome:'Aguardando aceite' },
  { id:'cancel',  nome:'Cliente pediu cancelamento' },
  { id:'preparo', nome:'Em preparo' },
  { id:'pronto',  nome:'Pronto' },
  { id:'saiu',    nome:'Saiu para entrega' },
  { id:'receber', nome:'Concluído, falta receber' } // etapa 3: venda do pedido ainda aberta no caixa
];
const DLV_PLATAFORMAS = { ifood:'iFood', '99food':'99Food', keeta:'Keeta', rappi:'Rappi' };

// Em qual grupo da fila o pedido aparece. O pedido de cancelamento do cliente vence a etapa: é o que precisa de resposta.
function dlvGrupoDe(p){
  const st = p && p.status;
  if(p && p.cancel_pedido_ate && (st==='aceito' || st==='preparo' || st==='pronto')) return 'cancel';
  if(st==='novo') return 'novo';
  if(st==='aceito' || st==='preparo') return 'preparo';
  if(st==='pronto') return 'pronto';
  if(st==='saiu') return 'saiu';
  if(st==='concluido' && p._receber) return 'receber'; // etapa 3: dlvCarregar marca quando a venda está aberta
  return null; // concluido, recusado, cancelado
}

// Grupos com pedido, na ordem de DLV_GRUPOS, com o total somado em centavos (sem erro de vírgula).
function dlvAgrupar(pedidos){
  return DLV_GRUPOS.map(g => {
    const lista = (pedidos || []).filter(p => dlvGrupoDe(p) === g.id);
    const cent = lista.reduce((s, p) => s + Math.round((Number(p.total) || 0) * 100), 0);
    return { id:g.id, nome:g.nome, pedidos:lista, total:cent / 100 };
  }).filter(g => g.pedidos.length);
}

// Contagem até o prazo (aceite ou resposta ao cancelamento). Nunca negativa: passou do prazo = '0:00' e vencido.
function dlvRelogio(ateIso, agoraMs){
  if(!Number.isFinite(Date.parse(ateIso))) return { texto:'—', vencido:false }; // prazo nulo (revisão 15/12): nunca 'NaN:NaN'
  const resta = Math.max(0, Math.floor((Date.parse(ateIso) - agoraMs) / 1000));
  return { texto: Math.floor(resta / 60) + ':' + String(resta % 60).padStart(2, '0'), vencido: resta === 0 };
}

// Os 7 pedidos da maquete, no formato de delivery_pedidos. Os prazos e horários são relativos a "agora".
function dlvDemo(agoraMs){
  const em = s => new Date(agoraMs + s * 1000).toISOString();
  const it = (qtd, nome, preco, semVinculo) => ({ qtd, nome, preco, product_id: semVinculo ? null : 'demo' });
  return [
    { id:'demo-4821', plataforma:'ifood', codigo_curto:'4821', status:'novo', cliente:{nome:'Mariana S.'}, itens:[it(2,'Marmita grande frango',24.9), it(1,'Coca-Cola 2 L',12)], total:61.8, pagamento:{tipo:'app'}, entrega_por:'plataforma', prazo_aceite:em(134), criado_em:em(-166) },
    { id:'demo-7310', plataforma:'99food', codigo_curto:'7310', status:'novo', cliente:{nome:'João P.'}, itens:[it(1,'Marmita média bife acebolado',24.5), it(1,'Suco de laranja',8)], total:32.5, pagamento:{tipo:'entrega', forma:'Cartão'}, entrega_por:'loja', prazo_aceite:em(171), criado_em:em(-129) },
    { id:'demo-4810', plataforma:'ifood', codigo_curto:'4810', status:'preparo', cancel_pedido_ate:em(450), cliente:{nome:'Paulo V.'}, itens:[it(1,'Marmita grande costela',34.9)], total:34.9, pagamento:{tipo:'app'}, entrega_por:'plataforma', criado_em:em(-600) },
    { id:'demo-4819', plataforma:'ifood', codigo_curto:'4819', status:'preparo', cliente:{nome:'Carla M.'}, itens:[it(3,'Marmita fit',22.9,true), it(1,'Água sem gás',6)], total:74.7, pagamento:{tipo:'app'}, entrega_por:'plataforma', aceito_em:em(-480), criado_em:em(-540) },
    { id:'demo-5502', plataforma:'keeta', codigo_curto:'5502', status:'preparo', cliente:{nome:'Rafael T.'}, itens:[it(1,'Feijoada individual',39.9)], total:39.9, pagamento:{tipo:'app'}, entrega_por:'plataforma', aceito_em:em(-180), criado_em:em(-240) },
    { id:'demo-4815', plataforma:'ifood', codigo_curto:'4815', status:'pronto', cliente:{nome:'Bruno L.'}, itens:[it(1,'Marmita grande costela',34.9), it(1,'Guaraná lata',6.5)], total:41.4, pagamento:{tipo:'app'}, entrega_por:'plataforma', aceito_em:em(-1200), pronto_em:em(-120), criado_em:em(-1260) },
    { id:'demo-7302', plataforma:'99food', codigo_curto:'7302', status:'saiu', cliente:{nome:'Luciana R.'}, itens:[it(2,'Marmita média frango',26)], total:52, pagamento:{tipo:'entrega', forma:'Pix'}, entrega_por:'loja', aceito_em:em(-2400), saiu_em:em(-900), criado_em:em(-2460) }
  ];
}

/* ---------- Tela (visual A) ---------- */
let dlvDados = null, dlvTimer = null;

// Lê as lojas ligadas, a configuração e os pedidos do dia. Sem loja ligada (ou banco ainda sem as tabelas): demonstração.
async function dlvCarregar(){
  try {
    const { data:lojas, error:e1 } = await supabaseClient.from('delivery_lojas').select('plataforma,nome,ligado').eq('ligado', true);
    if(e1) throw e1;
    if(!lojas || !lojas.length) return { lojas:[], config:null, pedidos:dlvDemo(Date.now()), demo:true };
    const ini = new Date(); ini.setHours(0,0,0,0);
    const { data:pedidos, error:e2 } = await supabaseClient.from('delivery_pedidos').select('id,plataforma,codigo_curto,status,cancel_pedido_ate,cliente,entrega_por,pagamento,itens,total,prazo_aceite,aceito_em,pronto_em,saiu_em,criado_em,sale_id,order_number').gte('criado_em', ini.toISOString()).order('criado_em');
    if(e2) throw e2;
    // Etapa 3: concluído com a venda ainda aberta neste aparelho = falta receber no caixa.
    (pedidos || []).forEach(p => { p._receber = !!(p.sale_id && (state.sales || []).some(s => s.id === p.sale_id && s.status === 'open' && !s.canceled)); });
    const { data:cfg } = await supabaseClient.from('delivery_config').select('aceite,rede_seg,impressora,vias,som,sem_vinculo').limit(1);
    const { data:vinculos } = await supabaseClient.from('delivery_vinculos').select('plataforma,ext_codigo,product_id');
    return { lojas, config:(cfg && cfg[0]) || null, pedidos:pedidos || [], vinculos:vinculos || [], demo:false };
  } catch(e) {
    return { lojas:[], config:null, pedidos:dlvDemo(Date.now()), demo:true };
  }
}

function dlvMin(iso){ return iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)) + ' min' : '—'; }

// Bloco de tempo à esquerda da linha: contagem nos grupos que pedem resposta, minutos ou hora nos outros.
function dlvTempoHtml(p, g){
  if(g==='novo' || g==='cancel'){
    const ate = g==='novo' ? p.prazo_aceite : p.cancel_pedido_ate, r = dlvRelogio(ate, Date.now());
    return `<div class="dlv-tempo dlv-tempo--urgente"><b data-dlv-ate="${h(ate||'')}">${r.texto}</b><small>${r.vencido ? 'prazo vencido' : (g==='novo' ? 'para aceitar' : 'para responder')}</small></div>`;
  }
  if(g==='preparo') return `<div class="dlv-tempo"><b>${dlvMin(p.aceito_em)}</b><small>em preparo</small></div>`;
  if(g==='pronto') return `<div class="dlv-tempo"><b>${dlvMin(p.pronto_em || p.aceito_em)}</b><small>pronto</small></div>`;
  if(g==='receber') return `<div class="dlv-tempo"><b>${p.order_number ? '#' + h(String(p.order_number)) : '—'}</b><small>a receber</small></div>`;
  return `<div class="dlv-tempo"><b>${p.saiu_em ? h(timeFmt(p.saiu_em)) : '—'}</b><small>saiu</small></div>`;
}

function dlvPlatHtml(pl){ return `<span class="dlv-plat dlv-plat--${h(pl)}">${h(DLV_PLATAFORMAS[pl] || pl)}</span>`; }

// Botões da próxima ação de cada grupo (texto igual à maquete A).
function dlvBotoes(p, g){
  const b = (txt, acao, prim) => `<button class="ag-bt${prim ? ' ag-prim' : ''}${acao === 'recusar' || acao === 'cancelar' ? ' dlv-perigo' : ''}" onclick="dlvAcao(${jsArg(p.id)},${jsArg(acao)})">${txt}</button>`;
  if(g==='novo') return b('Recusar','recusar') + b('Aceitar e imprimir','aceitar',1);
  if(g==='cancel') return b('Manter pedido','manter') + b('Aceitar cancelamento','cancelar');
  if(g==='preparo') return b('Reimprimir','reimprimir') + b('Marcar pronto','pronto',1);
  if(g==='pronto') return p.entrega_por==='loja' ? b('Saiu para entrega','despachar',1) : b('Entregue ao entregador','despachar',1);
  if(g==='receber') return b('Receber','receber',1);
  return b('Concluir','concluir',1);
}

// Etapa 4: itens do pedido sem produto (nem ligado na tela, nem com Código PDV igual ao código do app). Mesma regra do processador.
function dlvSemProduto(p, vinculos, produtos){
  const ligados = new Set((vinculos || []).filter(v => v && v.plataforma === p.plataforma).map(v => String(v.ext_codigo)));
  return (p.itens || []).filter(i => {
    const cod = i && i.ext_codigo ? String(i.ext_codigo) : '';
    if(cod && ligados.has(cod)) return false;
    return !(cod && (produtos || []).some(x => x && x.active !== false && String(x.pdvCode || '') === cod));
  });
}

function dlvLinhaHtml(p, g){
  const itens = (p.itens || []).map(i => `${Number(i.qtd)||1}x ${i.nome || ''}`).join(' · ');
  const pl = DLV_PLATAFORMAS[p.plataforma] || p.plataforma;
  const pg = p.pagamento && p.pagamento.tipo === 'entrega' ? `${p.pagamento.forma || 'Pagar'} na entrega` : 'Pago no app';
  const semV = (dlvDados && !dlvDados.demo ? dlvSemProduto(p, dlvDados.vinculos, state.products) : (p.itens || []).filter(i => !i.product_id)).map(i => i.nome || ''); // demonstração: pelos dados de exemplo
  return `<div class="ag-row">${dlvTempoHtml(p, g)}<div class="ag-info"><div class="ag-t1">#${h(p.codigo_curto || '')} · ${h((p.cliente && p.cliente.nome) || 'Cliente')}${p.order_number ? ` <span class="ag-t2">· venda #${h(String(p.order_number))}</span>` : ''}</div>
    <div class="ag-t2">${h(itens)}</div>
    <div class="dlv-tags">${dlvPlatHtml(p.plataforma)}<span class="ag-chip">${h(pg)}</span><span class="ag-chip">${h(p.entrega_por === 'loja' ? 'Entrega da loja' : 'Entrega ' + pl)}</span></div>
    ${semV.length ? `<div class="dlv-aviso"><span>${h(semV.join(', '))} sem produto ligado</span><button class="ag-bt" onclick="dlvAcao(${jsArg(p.id)},'ligar')">Ligar a um produto</button></div>` : ''}</div>
    <div class="ag-valor"><b>${h(fmt(p.total))}</b></div><div class="ag-acoes dlv-acoes">${dlvBotoes(p, g)}</div></div>`;
}

// Números do dia: pedidos, vendido, tempo médio de preparo e recusados ou cancelados.
function dlvNumerosHtml(pedidos){
  const validos = pedidos.filter(p => p.status !== 'recusado' && p.status !== 'cancelado');
  const vendido = validos.reduce((s, p) => s + Math.round((Number(p.total) || 0) * 100), 0) / 100;
  const preps = pedidos.filter(p => p.aceito_em && p.pronto_em).map(p => (Date.parse(p.pronto_em) - Date.parse(p.aceito_em)) / 60000);
  const medio = preps.length ? Math.round(preps.reduce((a, b) => a + b, 0) / preps.length) + ' min' : '—';
  const perdidos = pedidos.length - validos.length;
  const n = (t, v) => `<div><span class="ag-t2">${t}</span><b>${h(String(v))}</b></div>`;
  return `<div class="ag-card"><div class="ag-resumo">${n('Pedidos hoje', pedidos.length)}${n('Vendido hoje', fmt(vendido))}${n('Tempo médio de preparo', medio)}${n('Recusados ou cancelados', perdidos)}</div></div>`;
}

// Pedidos de delivery manual de antes da fase 1 que ainda estão abertos: continuam acessíveis até fechar.
function dlvAntigosHtml(){
  const antigos = (state.sales || []).filter(s => s.type === 'delivery' && s.status !== 'closed' && !s.canceled && !s.origem);
  if(!antigos.length) return '';
  const linhas = antigos.map(s => `<div class="ag-row"><div class="dlv-tempo"><b>#${h(String(s.orderNumber || '—'))}</b><small>manual</small></div><div class="ag-info"><div class="ag-t1">${h(s.customerName || 'Cliente')}</div><div class="ag-t2">${h(deliveryStatusLabel(s.deliveryStatus))}</div></div><div class="ag-valor"><b>${h(fmt(s.total))}</b></div><div class="ag-acoes dlv-acoes"><button class="ag-bt" onclick="openDeliveryModal(${jsArg(s.id)})">Abrir</button></div></div>`).join('');
  return `<section class="ag-grupo"><div class="ag-gh"><h2>Pedidos manuais antigos</h2><span class="ag-t2">${antigos.length}</span></div><div class="ag-card">${linhas}</div></section>`;
}

function dlvDesenhar(){
  const el = document.getElementById('view-delivery'); if(!el || !dlvDados) return;
  const d = dlvDados;
  const plats = d.demo ? ['ifood','99food','keeta'] : [...new Set(d.lojas.map(l => l.plataforma))];
  const cfg = d.config || (d.demo ? { aceite:'manual', rede_seg:180 } : { aceite:'auto', rede_seg:180 });
  const aceite = cfg.aceite === 'manual' ? (cfg.rede_seg ? `Aceite manual · rede de ${Math.round(cfg.rede_seg / 60)} min` : 'Aceite manual') : 'Aceite automático';
  const grupos = dlvAgrupar(d.pedidos).map(g => `<section class="ag-grupo"><div class="ag-gh"><h2>${h(g.nome)}</h2><span class="ag-t2">${g.pedidos.length} pedido${g.pedidos.length > 1 ? 's' : ''}</span><span class="ag-gtot">${h(fmt(g.total))}</span></div>
    <div class="ag-card${g.id === 'novo' ? ' dlv-grupo--urgente' : ''}">${g.pedidos.map(p => dlvLinhaHtml(p, g.id)).join('')}</div></section>`).join('');
  el.innerHTML = `<div class="ag-tela"><div class="ag-topo"><div class="ag-topo-tit"><h1 class="ag-tit">Delivery</h1></div></div>
    ${d.demo ? '<div class="dlv-faixa-demo">Demonstração: estes pedidos são de exemplo. Quando o iFood, a 99Food ou a Keeta estiverem conectados, os pedidos de verdade aparecem aqui.</div>' : ''}
    <div class="ag-barra">${plats.map(pl => `<span class="dlv-ligada"><i></i>${dlvPlatHtml(pl)}${d.demo ? 'exemplo' : 'ligado'}</span>`).join('')}<span class="ag-chip">${h(aceite)}</span>
      <div class="dlv-barra-dir"><button class="ag-bt" onclick="dlvAcao(null,'dia')">Pedidos do dia</button><button class="ag-bt" onclick="dlvAcao(null,'configurar')">Configurar</button></div></div>
    ${dlvNumerosHtml(d.pedidos)}
    <div class="ag-grupos">${grupos || '<p class="ag-vazio">Nenhum pedido aberto agora.</p>'}${dlvAntigosHtml()}</div></div>`;
}

// Atualiza só os relógios, a cada 1 s, enquanto a tela está visível.
function dlvTique(){
  const el = document.getElementById('view-delivery');
  if(!el || !el.offsetParent){ clearInterval(dlvTimer); dlvTimer = null; return; }
  el.querySelectorAll('[data-dlv-ate]').forEach(b => {
    const r = dlvRelogio(b.dataset.dlvAte, Date.now()); b.textContent = r.texto;
    if(r.vencido && b.nextElementSibling) b.nextElementSibling.textContent = 'prazo vencido';
  });
}

async function renderDelivery(){
  const el = document.getElementById('view-delivery'); if(!el) return;
  if(typeof dlvCfg !== 'undefined' && dlvCfg) return; // etapa 4: Configurar aberto; não apaga o que está sendo editado
  if(!dlvDados) el.innerHTML = '<div class="ag-tela"><p class="ag-vazio">Carregando os pedidos…</p></div>';
  dlvDados = await dlvCarregar();
  dlvDesenhar();
  if(!dlvTimer) dlvTimer = setInterval(dlvTique, 1000);
}

/* ---------- Ações (etapa 2, 15/12/2026) ----------
   Os botões falam com a Edge Function "delivery" (rota acao), que chama a plataforma e só então muda o status.
   Cancelamento pedido pelo cliente e Pedidos do dia chegam nas próximas etapas. */
const DLV_ACOES_SERVIDOR = new Set(['aceitar','preparo','pronto','despachar','concluir']);

async function dlvChamar(corpo){
  try{
    const { data, error } = await supabaseClient.functions.invoke('delivery', { body:{ rota:'acao', ...corpo } });
    if(error){
      let j = null; try{ j = await error.context.json(); }catch(e){}
      if(j && j.erro) return { ok:false, erro:j.erro };
      return { ok:false, erro: /Failed to send|fetch/i.test(error.message||'') ? 'Sem conexão com o servidor. Confira a internet.' : 'Não deu para falar com o servidor agora. Tente de novo.' };
    }
    return data || { ok:false, erro:'Resposta vazia do servidor. Tente de novo.' };
  }catch(e){ return { ok:false, erro:'Sem conexão com o servidor. Confira a internet.' }; }
}

// Trava de duplo clique por pedido ('dlv:'+id). Criada na primeira chamada: o arquivo também carrega sozinho (teste t244).
function dlvAcaoServidor(id, acao, motivo){
  if(!dlvAcaoServidor._f) dlvAcaoServidor._f = singleFlight('dlv', async function(id, acao, motivo){
    const r = await dlvChamar({ acao, id, ...(motivo ? { motivo } : {}) });
    if(!r.ok) toast(r.erro || 'Não deu certo. Tente de novo.');
    await renderDelivery();
    return r;
  });
  return dlvAcaoServidor._f(id, acao, motivo);
}

async function dlvRecusar(id){
  const r = await dlvChamar({ acao:'motivos', id });
  if(!r.ok){ toast(r.erro || 'Não deu para buscar os motivos. Tente de novo.'); return; }
  const motivos = Array.isArray(r.motivos) ? r.motivos : [];
  if(!motivos.length){ toast('A plataforma não mandou motivos de recusa. Tente de novo.'); return; }
  openModal('Recusar pedido', `<p class="sub">Escolha o motivo. A plataforma avisa o cliente e recusar demais pode gerar penalidade.</p>
    <div class="field"><label for="dlvMotivo">Motivo</label><select id="dlvMotivo">${motivos.map(m => `<option value="${h(String(m.code||''))}">${h(String(m.description||m.code||''))}</option>`).join('')}</select></div>
    <div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="ag-bt dlv-perigo" onclick="dlvRecusarConfirmar(${jsArg(id)})">Recusar pedido</button></div>`);
}
async function dlvRecusarConfirmar(id){
  const sel = document.getElementById('dlvMotivo'); const motivo = sel && sel.value;
  if(!motivo){ toast('Escolha o motivo.'); return; }
  const r = await dlvAcaoServidor(id, 'recusar', motivo);
  if(r && r.ok) closeModal();
}

function dlvAcao(id, acao){
  if(acao === 'configurar') return dlvConfigAbrir('plat'); // etapa 4: abre mesmo sem loja ligada (é por ali que se conecta)
  if(!dlvDados || dlvDados.demo){ toast('Disponível quando uma plataforma estiver conectada.'); return; }
  if(acao === 'recusar') return dlvRecusar(id);
  if(acao === 'receber'){ // etapa 3: janela de pagamento normal do delivery (forma "Pago no iFood" para pedido pago no app)
    const p = (dlvDados.pedidos || []).find(x => x.id === id);
    if(!p || !p.sale_id || !(state.sales || []).some(s => s.id === p.sale_id)){ toast('A venda deste pedido ainda não chegou neste aparelho. Tente de novo em alguns segundos.'); return; }
    return openDeliveryPayment(p.sale_id);
  }
  if(DLV_ACOES_SERVIDOR.has(acao)) return dlvAcaoServidor(id, acao);
  const ped = (dlvDados.pedidos || []).find(x => x.id === id);
  if(acao === 'reimprimir' && ped) return dlvReimprimir(ped);
  if(acao === 'ligar' && ped) return dlvLigarItens(ped);
  toast('Esta ação chega numa próxima atualização do Delivery.');
}

// Sinal de vida (etapa 2): sem sinal de nenhum aparelho há 2 min, o servidor não aceita pedido sozinho.
// No máximo 1 chamada a cada 60 s; o próprio sinal se repete enquanto a página está aberta. Erro só no console.
function dlvSinal(){
  if(typeof supabaseClient === 'undefined' || !supabaseClient) return;
  if(!dlvSinal._timer) dlvSinal._timer = setInterval(dlvSinal, 60000);
  const agora = Date.now();
  if(dlvSinal._ult && agora - dlvSinal._ult < 60000) return;
  dlvSinal._ult = agora;
  Promise.resolve(supabaseClient.rpc('delivery_sinal')).then(r => { if(r && r.error) console.warn('[delivery] sinal:', r.error.message); }, e => console.warn('[delivery] sinal:', e && e.message));
}
