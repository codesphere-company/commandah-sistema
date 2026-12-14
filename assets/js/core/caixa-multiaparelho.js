/* ============ CAIXA EM MAIS DE UM APARELHO (BD-03) ============
   Decisão do dono: mais de um aparelho opera o caixa. Antes cada aparelho regravava
   a lista inteira de lançamentos (cantina2:cashMovements) e um apagava o do outro.
   Agora o aparelho manda só o que ELE mudou desde a última leitura (novos/editados e
   apagados) para cash_movements_apply, que aplica sobre a lista atual do servidor com
   trava e devolve a lista completa. cashMovementsBase = a lista como o servidor a tinha
   na última leitura/gravação, por id. Abrir e fechar o caixa usam cash_session_open/close
   (migration 20261010010000). */
let cashMovementsBase = new Map();
function cashMovementsMap(list){ return new Map((list||[]).filter(m=>m&&m.id).map(m=>[m.id, JSON.stringify(m)])); }
function setCashMovementsBase(list){ cashMovementsBase = cashMovementsMap(list); }
function cashMovementsDiff(baseMap, list){
  const upserts = [], ids = new Set();
  (list||[]).forEach(m=>{ if(!m || !m.id) return; ids.add(m.id); if(baseMap.get(m.id)!==JSON.stringify(m)) upserts.push(m); });
  return { upserts, deletes:[...baseMap.keys()].filter(id=>!ids.has(id)) };
}
// Mesma regra do servidor: editado fica no lugar, apagado sai, novo entra no topo.
function applyCashMovementsDiffLocal(list, d){
  const up = new Map(d.upserts.map(m=>[m.id,m])), del = new Set(d.deletes);
  const kept = (list||[]).filter(m=>!(m && del.has(m.id))).map(m=>m && up.has(m.id) ? up.get(m.id) : m);
  const keptIds = new Set(kept.map(m=>m && m.id));
  return d.upserts.filter(m=>!keptIds.has(m.id)).concat(kept);
}
async function pushCashMovements(){
  const snapshot = JSON.parse(JSON.stringify(state.cashMovements||[]));
  const d = cashMovementsDiff(cashMovementsBase, snapshot);
  if(!d.upserts.length && !d.deletes.length) return;
  const { data, error } = await supabaseClient.rpc('cash_movements_apply', { p_upserts:d.upserts, p_delete_ids:d.deletes });
  if(error) throw error;
  const server = Array.isArray(data) ? data : [];
  setCashMovementsBase(server);
  // O que mudou neste aparelho enquanto a gravação ia e voltava continua pendente.
  const later = cashMovementsDiff(cashMovementsMap(snapshot), state.cashMovements||[]);
  state.cashMovements = applyCashMovementsDiffLocal(server, later);
}
/* BD-10: o cadastro de insumos também vai por diferença. Regravar a lista inteira
   desfazia as baixas de venda feitas em outro aparelho (consume_insumos). Agora o
   aparelho manda os insumos que mudou e, no estoque, só QUANTO mudou (delta); o
   servidor soma o delta ao estoque atual (insumos_apply, migration 20261010020000).
   insumosBase = a lista como o servidor a tinha na última leitura/gravação. Quando o
   estoque muda pelo servidor (venda, estorno, contagem), markInsumoServerStock acerta
   a base para essa mudança não ser mandada de novo como delta. */
let insumosBase = new Map();
function setInsumosBase(list){ insumosBase = cashMovementsMap(list); }
function markInsumoServerStock(id, stock){
  const b = insumosBase.get(id); if(b===undefined) return;
  const o = JSON.parse(b); o.stock = stock; insumosBase.set(id, JSON.stringify(o));
}
// Insumo novo vai inteiro; insumo existente vai só com os campos que mudaram (dois
// aparelhos editando campos diferentes do mesmo insumo não se desfazem) e o estoque
// vai como delta.
function insumosDiff(baseMap, list){
  const upserts = [], deltas = {}, ids = new Set();
  (list||[]).forEach(i=>{
    if(!i || !i.id) return; ids.add(i.id);
    const b = baseMap.get(i.id); if(b===JSON.stringify(i)) return;
    if(b===undefined){ upserts.push(i); return; }
    const base = JSON.parse(b), patch = { id:i.id };
    new Set([...Object.keys(base), ...Object.keys(i)]).forEach(k=>{ if(k!=='id' && k!=='stock' && JSON.stringify(i[k])!==JSON.stringify(base[k])) patch[k] = i[k]===undefined ? null : i[k]; });
    const d = Math.round(((Number(i.stock)||0)-(Number(base.stock)||0))*1000)/1000;
    if(d) deltas[i.id] = d;
    if(Object.keys(patch).length>1 || d) upserts.push(patch);
  });
  return { upserts, deltas, deletes:[...baseMap.keys()].filter(id=>!ids.has(id)) };
}
// Mesma regra do servidor: estoque de insumo existente = estoque da lista + delta.
function applyInsumosDiffLocal(list, d){
  const up = new Map(d.upserts.map(i=>[i.id,i])), del = new Set(d.deletes);
  const out = (list||[]).filter(i=>!(i && del.has(i.id))).map(i=>{
    if(!i || !up.has(i.id)) return i;
    return { ...i, ...up.get(i.id), stock: Math.round(((Number(i.stock)||0)+(d.deltas[i.id]||0))*1000)/1000 };
  });
  const have = new Set(out.map(i=>i && i.id));
  return out.concat(d.upserts.filter(i=>!have.has(i.id) && 'name' in i));
}
// t-esc-editar (14/12/2026): a mesma diferença de insumosDiff, sem estoque, para as contas (pushContas, dados.js):
// item novo vai inteiro; item existente vai só com os campos que mudaram (campo apagado vai como null).
function diffPorId(baseMap, list){
  const upserts = [], ids = new Set();
  (list||[]).forEach(i=>{
    if(!i || !i.id) return; ids.add(i.id);
    const b = baseMap.get(i.id); if(b===JSON.stringify(i)) return;
    if(b===undefined){ upserts.push(i); return; }
    const base = JSON.parse(b), patch = { id:i.id };
    new Set([...Object.keys(base), ...Object.keys(i)]).forEach(k=>{ if(k!=='id' && JSON.stringify(i[k])!==JSON.stringify(base[k])) patch[k] = i[k]===undefined ? null : i[k]; });
    if(Object.keys(patch).length>1) upserts.push(patch);
  });
  return { upserts, deletes:[...baseMap.keys()].filter(id=>!ids.has(id)) };
}
async function pushInsumos(){
  const snapshot = JSON.parse(JSON.stringify(state.insumos||[]));
  const d = insumosDiff(insumosBase, snapshot);
  if(!d.upserts.length && !d.deletes.length) return;
  const { data, error } = await supabaseClient.rpc('insumos_apply', { p_upserts:d.upserts, p_deltas:d.deltas, p_delete_ids:d.deletes });
  if(error) throw error;
  const server = Array.isArray(data) ? data : [];
  setInsumosBase(server);
  const later = insumosDiff(cashMovementsMap(snapshot), state.insumos||[]);
  state.insumos = applyInsumosDiffLocal(server, later);
}
/* EST-01 (decisão do dono, 09/10: todo o histórico vai para a tabela): vendas na
   tabela public.sales, uma linha por venda (migration 20261010030000). O site continua
   trabalhando com state.sales (o JSON de sempre); o que muda é a gravação e a leitura:
   - save('sales') manda só as vendas que mudaram desde a última leitura/gravação
     (salesBase, por id) para sales_apply; venda tirada da lista vira deleted_at;
   - o poll de 6 s busca só as linhas com updated_at depois do último visto
     (salesCursor, com 15 s de folga para gravações que terminaram fora de ordem);
   - venda com mudança local ainda não gravada não é sobrescrita pelo poll.
   O blob cantina2:sales ficou só como cópia de segurança e recusa gravação. */
let salesBase = new Map(), salesCursor = null;
function setSalesBase(list){ salesBase = cashMovementsMap(list); }
function markSaleServer(sale){ if(sale && sale.id) salesBase.set(sale.id, JSON.stringify(sale)); }
function noteSalesCursor(rows){ (rows||[]).forEach(r=>{ if(r.updated_at && (!salesCursor || r.updated_at > salesCursor)) salesCursor = r.updated_at; }); }
const SalesStore = {
  /* 05/12/2026: abertura com a cópia local (vendas-cache.js). Com cópia válida busca só o que mudou desde
     ela (em páginas) e confere a contagem no servidor; sem cópia, ou se a contagem não bater, baixa tudo. */
  async load(){
    const tenant = storageApi.tenantId;
    const copia = await VendasCache.ler(tenant);
    if(copia){
      try{
        salesCursor = copia.cursor;
        const since = new Date(new Date(copia.cursor).getTime() - 15000).toISOString();
        for(let from = 0; ; from += 1000){
          const { data, error } = await supabaseClient.from('sales').select('id,seq,data,updated_at,deleted_at').eq('tenant_id', tenant)
            .gt('updated_at', since).order('updated_at', { ascending:true }).order('id', { ascending:true }).range(from, from + 999);
          if(error) throw error;
          noteSalesCursor(data); VendasCache.aplicar(tenant, data||[]);
          if(!data || data.length < 1000) break;
        }
        const { count, error } = await supabaseClient.from('sales').select('id', { count:'exact', head:true }).eq('tenant_id', tenant).is('deleted_at', null);
        if(error) throw error;
        if(count === VendasCache.total){ const out = VendasCache.vendas(); setSalesBase(out); return out; }
      }catch(e){ /* cai para a leitura completa */ }
      VendasCache.descartar(); salesCursor = null;
    }
    const out = [], rows = [];
    for(let from = 0; ; from += 1000){
      const { data, error } = await supabaseClient.from('sales').select('id,seq,data,updated_at').eq('tenant_id', tenant)
        .is('deleted_at', null).order('seq', { ascending:true }).range(from, from + 999);
      if(error) throw error;
      noteSalesCursor(data); out.push(...(data||[]).map(r=>r.data)); rows.push(...(data||[]));
      if(!data || data.length < 1000) break;
    }
    // Venda sem internet (PR 2, 08/12): estabelecimento sem nenhuma venda também começa a cópia (vazia, desde o início);
    // antes ela só nascia na abertura seguinte e o computador não abria sem internet com as vendas do dia.
    if(!salesCursor && !rows.length) salesCursor = '1970-01-01T00:00:00Z';
    if(salesCursor) VendasCache.iniciar(tenant, rows, salesCursor);
    setSalesBase(out);
    return out;
  },
  async changes(){
    const since = salesCursor ? new Date(new Date(salesCursor).getTime() - 15000).toISOString() : '1970-01-01T00:00:00Z';
    const { data, error } = await supabaseClient.from('sales').select('id,seq,data,updated_at,deleted_at').eq('tenant_id', storageApi.tenantId)
      .gt('updated_at', since).order('updated_at', { ascending:true }).limit(1000);
    if(error) throw error;
    noteSalesCursor(data);
    VendasCache.aplicar(storageApi.tenantId, data||[]);
    return data || [];
  }
};
// 05/12 (dono): abriam 2 comandas da mesma pessoa (garçom e caixa). A lista de cada aparelho pode estar alguns
// segundos atrasada; antes de abrir uma comanda, busca no servidor o que mudou e confere de novo.
async function comandaAbertaDoSocio(memberId, ignorarId){
  if(!memberId) return null;
  if(typeof isCloudMode==='function' && isCloudMode() && supabaseClient && storageApi){ try{ mergeSalesChanges(await SalesStore.changes()); }catch(e){ /* sem rede: confere com o que tem */ } }
  return state.sales.find(s=>s && s.status==='open' && !s.canceled && s.memberId===memberId && s.id!==ignorarId) || null;
}
// Junta no state.sales o que mudou no servidor. Devolve true se algo mudou na tela.
function mergeSalesChanges(rows){
  let changed = false;
  rows.forEach(r=>{
    const idx = state.sales.findIndex(x=>x && x.id===r.id), local = idx>-1 ? state.sales[idx] : null;
    if(local && salesBase.get(r.id)!==JSON.stringify(local)) return; // mudança local ainda indo para o servidor
    if(r.deleted_at){ if(idx>-1){ state.sales.splice(idx,1); changed = true; } salesBase.delete(r.id); return; }
    const js = JSON.stringify(r.data);
    if(local && JSON.stringify(local)===js){ salesBase.set(r.id, js); return; }
    if(idx>-1) state.sales[idx] = r.data; else state.sales.push(r.data);
    salesBase.set(r.id, js); changed = true;
  });
  return changed;
}
// Dois aparelhos na mesma venda (migration 20261011020000): cada venda vai com a versão que
// este aparelho tinha lido (salesBase). Se no banco ela mudou nesse meio tempo, o banco não grava
// e devolve a versão atual; aqui as duas mudanças são juntadas (mergeSaleThreeWay) e a venda é
// gravada de novo. Auditoria 03/11 (B2): a versão antiga do sales_apply (sem trava) saiu do banco.
function mergeArrayThreeWay(base, local, server, keyFn){
  const b = new Map((base||[]).map(i=>[keyFn(i), i])), l = new Map((local||[]).map(i=>[keyFn(i), i]));
  const out = [];
  (server||[]).forEach(i=>{
    const k = keyFn(i);
    if(b.has(k) && !l.has(k)) return; // tirado neste aparelho
    out.push(l.has(k) && b.has(k) && JSON.stringify(l.get(k))!==JSON.stringify(b.get(k)) ? l.get(k) : i); // mudado aqui
  });
  const seen = new Set(out.map(keyFn));
  (local||[]).forEach(i=>{ const k = keyFn(i); if(!b.has(k) && !seen.has(k)) out.push(i); }); // novo aqui
  return out;
}
function mergeSaleThreeWay(base, local, server){
  if(!server) return null; // apagada em outro aparelho
  base = base || {};
  const out = JSON.parse(JSON.stringify(server));
  new Set([...Object.keys(base), ...Object.keys(local)]).forEach(k=>{
    if(k==='items' || k==='partialPayments') return;
    if(JSON.stringify(base[k])!==JSON.stringify(local[k])){ if(local[k]===undefined) delete out[k]; else out[k] = local[k]; }
  });
  out.items = mergeArrayThreeWay(base.items, local.items, server.items, comandaItemKey);
  if(base.partialPayments || local.partialPayments || server.partialPayments) out.partialPayments = mergeArrayThreeWay(base.partialPayments, local.partialPayments, server.partialPayments, p=>p.id);
  if(out.status==='open') out.total = saleTotal(out.items);
  return out;
}
async function pushSales(){
  for(let attempt = 0; attempt < 3; attempt++){
    const snapshot = JSON.parse(JSON.stringify(state.sales||[]));
    const d = cashMovementsDiff(salesBase, snapshot);
    if(!d.upserts.length && !d.deletes.length) return;
    const bases = {};
    d.upserts.forEach(u=>{ const b = salesBase.get(u.id); if(b) bases[u.id] = JSON.parse(b); });
    const res = await supabaseClient.rpc('sales_apply', { p_upserts:d.upserts, p_delete_ids:d.deletes, p_bases:bases });
    if(res.error) throw res.error;
    const conflicts = (res.data && res.data.conflicts) || [];
    const conflictIds = new Set(conflicts.map(c=>c.id));
    d.upserts.filter(u=>!conflictIds.has(u.id)).forEach(markSaleServer); d.deletes.forEach(id=>salesBase.delete(id));
    if(!conflicts.length) return;
    let recusadas = null;
    conflicts.forEach(c=>{
      const idx = state.sales.findIndex(x=>x && x.id===c.id);
      if(c.data) salesBase.set(c.id, JSON.stringify(c.data)); else salesBase.delete(c.id);
      // Auditoria 03/11 (A4): venda fechada só muda por administrador; o banco recusa e devolve a venda
      // como está. Vale a do servidor (sem juntar), senão o aparelho tentaria gravar de novo para sempre.
      if(c.reason==='fechada'){ if(!c.data){ if(idx>-1) state.sales.splice(idx, 1); return; } if(idx>-1) state.sales[idx] = c.data; else state.sales.push(c.data); return; }
      // Item 4 (auditoria 11/11): o banco recusou a venda (conferência com o cadastro) ou a mudança (sem permissão
      // para cancelar). Não junta nem reenvia: vale a versão do servidor. Venda nova que o servidor não conhece
      // (c.data nulo) fica neste aparelho, mas a base passa a ser ela mesma para a fila não reenviar em loop.
      // O aviso sai uma vez por rodada (abaixo), nunca em silêncio.
      if(c.reason==='sem_permissao_cancelar' || c.reason==='venda_divergente'){
        if(c.reason==='venda_divergente' || !recusadas) recusadas = c.reason;
        semInternetRecusa(c.id, c.reason); // passo 5: aparece em "Vendas guardadas › Precisam de conferência"
        if(c.data){ if(idx>-1) state.sales[idx] = c.data; else state.sales.push(c.data); }
        else if(idx>-1) salesBase.set(c.id, JSON.stringify(state.sales[idx]));
        return;
      }
      if(idx<0) return;
      const merged = mergeSaleThreeWay(bases[c.id], state.sales[idx], c.data);
      if(merged===null) state.sales.splice(idx, 1); else state.sales[idx] = merged;
    });
    if(recusadas) toast(textoRecusaVenda({ message: recusadas==='venda_divergente' ? 'venda_divergente' : 'sem permissao para cancelar' }), 'erro');
    if(!document.querySelector('#modalRoot .modal')) renderAll();
  }
}
function parseAppDataValue(r, fallback){ if(!r) return fallback; const v = JSON.parse(r.value); return v===null ? null : v; }
/* ---- Caixa por operador (13/11): vários caixas, cada um com o seu turno em public.cash_turnos. ----
   Ajuste state.settings.caixaPorOperador (liga/desliga no admin). Desligado, tudo segue como antes
   (um caixa só, cantina2:cashSession). Ligado, state.cashTurnos guarda o turno de cada caixa e
   state.cashSession fica resolvido para o caixa DESTE aparelho: o código antigo que confere
   state.cashSession.status!=='open' para barrar pagamento continua valendo sem mudança. */
const CAIXA_DO_APARELHO_KEY = 'commandah:caixaDoAparelho';
function modoCaixaPorOperador(){ return !!(state.settings && state.settings.caixaPorOperador); }
function listaDeCaixas(){
  const l = state.settings && state.settings.caixas;
  const ok = Array.isArray(l) ? l.filter(c=>c && typeof c.id==='string' && c.id) : [];
  // cofre (16/11): troco = o que fica na gaveta no fim da noite; inválido ou negativo vira 0 (o servidor lê o dele).
  const troco = c=>{ const v=Number(c&&c.troco); return Number.isFinite(v)&&v>0 ? Math.round(v*100)/100 : 0; };
  return ok.length ? ok.map(c=>({ id:c.id, nome:String(c.nome||'').trim() || c.id, troco:troco(c) })) : [{ id:'cx1', nome:'Caixa 1', troco:0 }, { id:'cx2', nome:'Caixa 2', troco:0 }];
}
function caixaDoAparelho(){ try{ return localStorage.getItem(CAIXA_DO_APARELHO_KEY) || null; }catch(e){ return null; } }
function marcarCaixaDoAparelho(id){ try{ if(id) localStorage.setItem(CAIXA_DO_APARELHO_KEY, String(id)); else localStorage.removeItem(CAIXA_DO_APARELHO_KEY); }catch(e){} }
// Sem marcação neste aparelho vale o "caixa do app" (celular do garçom etc.), padrão cx1.
function caixaQueVale(){ return caixaDoAparelho() || (state.settings && state.settings.caixaDoApp) || 'cx1'; }
// Caixa por operador (13/11): dinheiro recebido fora de um caixa fica proibido nesse modo. Só o aparelho
// marcado como caixa (computador do caixa) oferece a forma Dinheiro; celular do garçom, cozinha, notebook
// do admin e computador sem marcação só recebem em cartão, Pix etc. Desligado: sempre true (como antes).
function dinheiroPermitidoAqui(){ return !modoCaixaPorOperador() || !!caixaDoAparelho(); }
// Tira da lista de formas a de dinheiro quando este aparelho não pode receber dinheiro.
function formasSemDinheiroSePreciso(lista){ return dinheiroPermitidoAqui() ? lista : lista.filter(f=>methodBucket(f.method)!=='dinheiro'); }
function nomeDoCaixa(id){ const c = listaDeCaixas().find(x=>x.id===id); return c ? c.nome : String(id||''); }
// Caixa por operador (13/11): turno deste aparelho travado (contagem não confere). Travado não recebe
// pagamento nem lançamento; as telas e avisos dizem "travado" em vez de "fechado". Desligado: sempre false.
function caixaTravadoAqui(){ return modoCaixaPorOperador() && !!state.cashSession && /^travado/.test(String(state.cashSession.status||'')); }
function textoCaixaTravado(){ return 'Caixa travado: a contagem não confere. Veja a tela do Caixa.'; }
// Lê os turnos pela RPC cash_turnos_ler (redigida para quem não é admin/dono; leitura direta da tabela
// só vale para admin/dono). Devolve { turnos:{[caixaId]:turno}, contagens:{[caixaId]:ultima_contagem} }.
async function lerTurnosDoServidor(){
  const { data, error } = await supabaseClient.rpc('cash_turnos_ler');
  if(error) throw error;
  const turnos = {}, contagens = {}, semContagem = {};
  (Array.isArray(data) ? data : []).forEach(r=>{ if(r && r.caixa_id){ turnos[r.caixa_id] = r.turno || null; if(r.ultima_contagem!=null) contagens[r.caixa_id] = r.ultima_contagem; if(r.abrir_sem_contagem===true) semContagem[r.caixa_id] = true; } });
  return { turnos, contagens, semContagem };
}
function aplicarTurnosNoEstado(lidos){
  state.cashTurnosFalhou = false; // leitura deu certo: limpa o aviso (Task 4 mostra "Não foi possível ler o caixa. Tentando de novo…" enquanto true)
  state.cashTurnos = lidos.turnos; state.cashUltimaContagem = lidos.contagens;
  state.cashAbrirSemContagem = lidos.semContagem || {}; // 26/11: caixa passado sem contagem abre sem contar
  state.cashSession = lidos.turnos[caixaQueVale()] || null;
}
// cofre (16/11): com o modo ligado, toda saída manual (sangria, pagamento de funcionário, outro pagamento) grava pelo
// servidor (cash_turno_saida), nunca por save('cashMovements'). O id do lançamento é gerado UMA vez por formulário
// (mov.id): repetir a chamada com o mesmo id não grava de novo. true = gravou (lista do servidor já no estado).
async function lancarSaidaDoTurno(mov){
  if(!isCloudMode() || !state.cashSession){ toast('O caixa por operador precisa da conexão com o servidor.', 'error'); return false; }
  const cx = caixaQueVale();
  // Espera a fila de lançamentos deste aparelho (troco, estorno ainda não enviados) antes do rpc e reaplica o
  // que ainda restar pendente depois, para a lista do servidor não apagar lançamento local (cofre, 16/11).
  await (saveQueues.cashMovements||Promise.resolve()).catch(()=>{});
  const { data, error } = await supabaseClient.rpc('cash_turno_saida', { p_caixa:cx, p_turno_id:state.cashSession.id, p_mov:mov });
  if(error || !data){
    const m = String((error && error.message) || '');
    toast(/nome de quem recebeu/.test(m) ? 'Informe o nome de quem recebeu.' : /motivo obrigatorio/.test(m) ? 'Informe o motivo do pagamento.' : /so administrador/.test(m) ? 'Só o administrador lança outro pagamento.' : /valor invalido/.test(m) ? 'Informe um valor válido.' : 'Não foi possível lançar a saída: '+(m||'erro no servidor')+'. Tente de novo.', 'error');
    return false;
  }
  if(!data.ok){ await aplicarRespostaDoTurno(cx, data); return false; }
  if(Array.isArray(data.movements)){
    const later = cashMovementsDiff(cashMovementsBase, state.cashMovements||[]);
    setCashMovementsBase(data.movements);
    state.cashMovements = applyCashMovementsDiffLocal(data.movements, later);
  }
  return true;
}
// Polling do caixa por operador (sem realtime, decisão do plano): 5 s enquanto o turno deste aparelho
// está travado ou, na sessão do dono, há pendência com pedido ao dono; senão 30 s. Desligado ou fora
// da nuvem não faz nada (o setInterval de 30 s de estabelecimento.js cuida do caminho antigo).
// Dono de longe (13/11): sessão do dono (e-mail e senha) parada na tela do PIN, num aparelho que NÃO é caixa marcado
// e com o modo ligado. Só aí a faixa de liberação aparece e o polling roda sem currentUser.
function donoDeLonge(){ return sessionIsOwner && modoCaixaPorOperador() && !caixaDoAparelho(); }
let caixaPollingUltimo = 0;
function caixaPollingIntervalo(){
  const travado = state.cashSession && /^travado/.test(String(state.cashSession.status||''));
  const pedidoAoDono = sessionIsOwner && Object.values(state.cashTurnos||{}).some(t=>t && t.pendencia && t.pendencia.pedidoDono);
  // Dono de longe (13/11): a sessão do dono olha a cada 7 s mesmo sem pedido, para a faixa aparecer logo.
  return travado || pedidoAoDono ? 5000 : (donoDeLonge() ? 7000 : 30000);
}
let caixaPollingIniciado = false; // startApp() pode rodar mais de uma vez: o timer não empilha
function iniciarPollingCaixa(){
  if(caixaPollingIniciado) return; caixaPollingIniciado = true;
  setInterval(()=>{
    // Dono de longe (13/11): a sessão do dono (e-mail e senha, sem PIN) não tem currentUser, mas precisa ver o
    // pedido de liberação; por isso entra aqui também. Saiu da sessão do dono (entrou com PIN): a faixa some.
    if(!currentUser && !donoDeLonge()){ if(typeof atualizarFaixaDoDono==='function') atualizarFaixaDoDono(); return; }
    if(!modoCaixaPorOperador() || !isCloudMode()) return;
    if(Date.now() - caixaPollingUltimo < caixaPollingIntervalo() - 500) return;
    caixaPollingUltimo = Date.now();
    refreshCashState().then(changed=>{
      if(typeof atualizarFaixaDoDono==='function') atualizarFaixaDoDono();
      if(!currentUser) return; // sessão do dono sem PIN: não há tela para redesenhar
      if(changed && !document.querySelector('#modalRoot .modal')) renderAll(); else if(changed) renderScoreboard();
    });
  }, 1000);
}
/* Egress (04/12, auditoria de desempenho do banco): cantina2:cashMovements (~85 KB) era baixado inteiro a cada volta
   do polling (30 s; 5 s com o caixa travado) em todo aparelho. Agora pergunta antes só a versão da linha
   (app_data.version sobe em toda gravação, trigger da migration 20261109000000) e só baixa o valor quando ela mudou
   desde a última leitura APLICADA aqui. Versão igual = o servidor não mudou: devolve CAIXA_MOV_SEM_MUDANCA. */
const CAIXA_MOV_SEM_MUDANCA = { semMudanca:true };
let caixaMovVersaoAplicada = null;
async function lerCashMovementsSeMudou(){
  if(caixaMovVersaoAplicada!=null){
    const { data, error } = await supabaseClient.from('app_data').select('version').eq('tenant_id', storageApi.tenantId).eq('key', STORE.cashMovements).maybeSingle();
    if(error) throw error;
    if(data && data.version!=null && storageApi.tenantId + '|' + data.version===caixaMovVersaoAplicada) return CAIXA_MOV_SEM_MUDANCA; // com o estabelecimento: versão de outro não vale
  }
  const { data, error } = await supabaseClient.from('app_data').select('value, version').eq('tenant_id', storageApi.tenantId).eq('key', STORE.cashMovements).maybeSingle();
  if(error) throw error;
  if(!data) return null;
  const value = (data.value && data.value[APP_DATA_NULL] === true) ? 'null' : JSON.stringify(data.value);
  return { value, version: data.version };
}
// Traz o caixa (sessão, lançamentos e, se a sessão mudou, o histórico) feito em outro aparelho.
async function refreshCashState(){
  if(!isCloudMode() || (!currentUser && !donoDeLonge())) return false; // dono de longe (13/11); modo desligado fica como antes
  try{
    await (saveQueues.cashMovements||Promise.resolve()).catch(()=>{});
    const porOperador = modoCaixaPorOperador();
    const [rs, rm, rt] = await Promise.all([porOperador ? null : storageApi.get(STORE.cashSession), lerCashMovementsSeMudou(), porOperador ? lerTurnosDoServidor() : null]);
    let changed = false;
    if(porOperador){
      const antes = JSON.stringify([state.cashTurnos||null, state.cashSession||null]);
      const before = state.cashSession && state.cashSession.id;
      const travadoFech = state.cashSession && state.cashSession.status==='travado_fechamento' ? state.cashSession.id : null;
      aplicarTurnosNoEstado(rt);
      if(JSON.stringify([state.cashTurnos, state.cashSession]) !== antes) changed = true;
      if((state.cashSession && state.cashSession.id) !== before){ const rh = await storageApi.get(STORE.cashHistory); state.cashHistory = parseAppDataValue(rh, []) || [];
        // cofre (16/11): o dono liberou o fechamento travado, que era de fim da noite: avisa o que separar.
        if(travadoFech && !state.cashSession && currentUser && typeof avisoSeparaCofreDoTurno==='function' && !document.querySelector('#modalRoot .modal')) setTimeout(()=>avisoSeparaCofreDoTurno(travadoFech), 0); }
    }else{
      const session = parseAppDataValue(rs, null);
      if(JSON.stringify(session) !== JSON.stringify(state.cashSession)){
        const before = state.cashSession && state.cashSession.id;
        state.cashSession = session; changed = true;
        if((session && session.id) !== before){ const rh = await storageApi.get(STORE.cashHistory); state.cashHistory = parseAppDataValue(rh, []) || []; }
      }
    }
    const pending = cashMovementsDiff(cashMovementsBase, state.cashMovements||[]);
    // Egress (04/12): versão igual à última aplicada = nada mudou no servidor. Com lançamento daqui ainda por subir,
    // a versão não é guardada: a próxima volta lê de novo, como antes.
    if(rm !== CAIXA_MOV_SEM_MUDANCA && !pending.upserts.length && !pending.deletes.length){
      const movements = parseAppDataValue(rm, []) || [];
      if(JSON.stringify(movements) !== JSON.stringify(state.cashMovements)){ state.cashMovements = movements; setCashMovementsBase(movements); changed = true; }
      caixaMovVersaoAplicada = rm && rm.version!=null ? storageApi.tenantId + '|' + rm.version : null;
    }
    return changed;
  }catch(e){ if(modoCaixaPorOperador() && !state.cashTurnos) state.cashTurnosFalhou = true; return false; }
}

/* 08/11 (pedido do dono): "Produtos em falta". Caixa e cozinha pausam produto pela RPC
   product_set_active, que troca só o "active" no servidor. O save('products') do administrador
   regravava a lista inteira e, com a cópia lida antes da pausa, desfazia a pausa sem aviso.
   Agora o "active" é mesclado em três vias: produtosAtivoBase = o "active" de cada produto como o
   servidor tinha na última leitura/gravação deste aparelho. Produto cujo "active" este aparelho NÃO
   mudou (igual à base) fica com o do servidor; produto que o admin pausou/ativou de propósito vai com
   o daqui. O resto (preço, nome, produtos novos/excluídos) continua como antes: vale a lista daqui.
   A gravação é condicionada à versão lida (app_data.version, migration 20261109000000): se outro
   aparelho gravou no meio, lê e mescla de novo. */
let produtosAtivoBase = new Map();
function setProdutosAtivoBase(list){ produtosAtivoBase = new Map((list||[]).filter(p=>p&&p.id).map(p=>[p.id, p.active!==false])); }
function marcarAtivoDoProdutoNoServidor(id, ativo){ if(id) produtosAtivoBase.set(id, !!ativo); }
// Aplica em `list` o "active" do servidor nos produtos que este aparelho não mudou (e acerta a base).
function mesclarAtivoDosProdutos(list, server){
  const srv = new Map((server||[]).filter(p=>p&&p.id).map(p=>[p.id, p.active!==false]));
  let mudou = false;
  (list||[]).forEach(p=>{
    if(!p || !p.id || !srv.has(p.id) || !produtosAtivoBase.has(p.id)) return;
    const local = p.active!==false, s = srv.get(p.id);
    if(local!==produtosAtivoBase.get(p.id)) return; // mudado aqui de propósito: vale o daqui
    if(local!==s){ p.active = s; mudou = true; }
    produtosAtivoBase.set(p.id, s);
  });
  return mudou;
}
// { list, version } do servidor; null se a linha não existe. semVersao: banco sem a migration.
async function lerProdutosDoServidor(){
  const { data, error } = await supabaseClient.from('app_data').select('value, version').eq('tenant_id', storageApi.tenantId).eq('key', STORE.products).maybeSingle();
  if(error){ if(/version/i.test(String(error.message||''))) return { semVersao:true, list:[] }; throw error; }
  if(!data) return null;
  return { list: Array.isArray(data.value) ? data.value : [], version: data.version };
}
async function pushProducts(){
  let versaoTentada = null;
  for(let tentativa = 0; tentativa < 3; tentativa++){
    const atual = await lerProdutosDoServidor();
    if(!atual || atual.semVersao){ // chave nova (ou banco antigo): grava como antes
      const payload = JSON.parse(JSON.stringify(state.products||[]));
      await storageApi.set(STORE.products, JSON.stringify(payload));
      setProdutosAtivoBase(payload); produtosVersao = null;
      return;
    }
    // A gravação anterior não mudou nenhuma linha e a versão continua a mesma: ninguém gravou no meio,
    // então foi a RLS que recusou (só o administrador grava o catálogo).
    if(versaoTentada!==null && String(atual.version)===String(versaoTentada)) throw new Error('Sem permissão para gravar o catálogo.');
    mesclarAtivoDosProdutos(state.products, atual.list);
    const payload = JSON.parse(JSON.stringify(state.products||[]));
    versaoTentada = atual.version;
    const { data, error } = await supabaseClient.from('app_data').update({ value: payload, updated_at: new Date().toISOString() })
      .eq('tenant_id', storageApi.tenantId).eq('key', STORE.products).eq('version', atual.version).select('version');
    if(error) throw error;
    if(data && data.length){ setProdutosAtivoBase(payload); produtosVersao = data[0].version; return; }
  }
  throw new Error('O catálogo mudou no servidor durante a gravação. Tente de novo.');
}
/* Revisão B2 (08/11): a pausa feita na cozinha não chegava aos aparelhos já abertos (garçom, Ficha,
   totem, cardápio): o catálogo só era lido no login. O poll de 30 s lê só a versão da linha
   cantina2:products (nunca o blob inteiro a cada volta: pode ter foto em base64). Quando a versão muda,
   lê o catálogo uma vez e troca o daqui pelo do servidor (preço, nome, produtos novos e excluídos
   chegam também), menos o "active" que este aparelho mudou e ainda não gravou. Não roda com o cadastro
   de produto aberto nem com gravação de produtos na fila, para não atropelar edição em andamento. */
let produtosVersao = null;
function definirVersaoDosProdutos(v){ produtosVersao = v==null ? null : v; } // carga inicial (dados.js), egress 26/11
function notarVersaoDosProdutos(v){
  // Só anda uma casa: se outro aparelho gravou no meio, a próxima volta do poll ainda lê o catálogo.
  if(v!=null && produtosVersao!=null && Number(v)===Number(produtosVersao)+1) produtosVersao = v;
}
function aplicarCatalogoDoServidor(server){
  const locais = new Map((state.products||[]).filter(p=>p&&p.id).map(p=>[p.id,p]));
  const ids = new Set();
  const out = (server||[]).filter(s=>s&&s.id).map(s=>{
    ids.add(s.id);
    const p = locais.get(s.id), novo = JSON.parse(JSON.stringify(s));
    if(p && produtosAtivoBase.has(s.id) && (p.active!==false)!==produtosAtivoBase.get(s.id)) novo.active = p.active;
    if(!p) return novo;
    Object.keys(p).forEach(k=>{ delete p[k]; }); Object.assign(p, novo); // mesmo objeto: quem guardou a referência vê o novo
    return p;
  });
  // Produto criado aqui e ainda não gravado (não está no servidor nem na base) continua.
  (state.products||[]).forEach(p=>{ if(p && p.id && !ids.has(p.id) && !produtosAtivoBase.has(p.id)) out.push(p); });
  state.products = out;
  (server||[]).forEach(s=>{ if(s && s.id) produtosAtivoBase.set(s.id, s.active!==false); });
}
let catalogoLendo = false;
async function atualizarCatalogoSeMudou(){
  if(!isCloudMode() || !supabaseClient || !storageApi || catalogoLendo) return false;
  catalogoLendo = true;
  try{
    const { data, error } = await supabaseClient.from('app_data').select('version').eq('tenant_id', storageApi.tenantId).eq('key', STORE.products).maybeSingle();
    if(error || !data || data.version==null) return false;
    if(produtosVersao!=null && String(data.version)===String(produtosVersao)) return false;
    if(document.getElementById('pSaveBtn')) return false; // cadastro de produto aberto: tenta na próxima volta
    const fila = saveQueues.products;
    await (fila||Promise.resolve()).catch(()=>{});
    const atual = await lerProdutosDoServidor();
    if(!atual || atual.semVersao) return false;
    // Durante a leitura alguém abriu o cadastro ou mandou gravar: deixa para a próxima volta.
    if(document.getElementById('pSaveBtn') || saveQueues.products!==fila) return false;
    aplicarCatalogoDoServidor(atual.list);
    produtosVersao = atual.version;
    return true;
  }catch(e){ return false; }
  finally{ catalogoLendo = false; }
}
/* 05/12 (dono): estoque lançado em outro aparelho (contagem, nota de compra) não aparecia na Ficha nem no Novo
   pedido até sair e voltar, e sair perdia o pedido. Mesmo jeito do catálogo: confere só a versão da linha de
   insumos (app_data.version, sobe a cada gravação) e, mudou, relê a lista. Não sobrescreve estoque deste aparelho
   ainda não gravado (fila de gravação ou diferença da base). */
let insumosVersao = null, estoqueLendo = false;
async function atualizarEstoqueSeMudou(){
  if(!isCloudMode() || !supabaseClient || !storageApi || estoqueLendo) return false;
  estoqueLendo = true;
  try{
    const { data, error } = await supabaseClient.from('app_data').select('version').eq('tenant_id', storageApi.tenantId).eq('key', STORE.insumos).maybeSingle();
    if(error || !data || data.version==null) return false;
    if(insumosVersao==null){ insumosVersao = data.version; return false; } // primeira volta: só marca (a lista veio no carregamento)
    if(String(data.version)===String(insumosVersao)) return false;
    const fila = saveQueues.insumos;
    await (fila||Promise.resolve()).catch(()=>{});
    const pend = insumosDiff(insumosBase, state.insumos||[]);
    if(pend.upserts.length || pend.deletes.length) return false; // mudança daqui ainda não gravada: próxima volta
    const r = await supabaseClient.from('app_data').select('value, version').eq('tenant_id', storageApi.tenantId).eq('key', STORE.insumos).maybeSingle();
    if(r.error || !r.data || !Array.isArray(r.data.value)) return false;
    if(saveQueues.insumos!==fila) return false; // gravou durante a leitura: próxima volta
    state.insumos = r.data.value; setInsumosBase(state.insumos); insumosVersao = r.data.version;
    return true;
  }catch(e){ return false; }
  finally{ estoqueLendo = false; }
}
// Redesenha o que mostra produto: a tela ativa e, no app do garçom, a etapa em que ele está.
function redesenharDepoisDoCatalogo(){
  const gc = document.getElementById('garcomApp');
  if(gc && gc.classList.contains('show')){
    try{
      if(!gcFlow || gcFlow.step==='home') gcRenderHome();
      else if(gcFlow.step==='products') gcRenderProducts((document.getElementById('gcProdSearch2')||{}).value||'');
      else if(gcFlow.step==='categories'){ const q = (document.getElementById('gcProdSearch')||{}).value||''; if(q) gcSearchAllProducts(q); }
    }catch(e){}
    return;
  }
  // 05/12: Novo pedido aberto (janela): redesenha só a grade e as abas; o carrinho (npCart) fica.
  if(document.getElementById('npProductGrid')){
    try{ renderNpCatTabs(); renderNpProductGrid((document.getElementById('npProductSearch')||{}).value||''); }catch(e){}
    return;
  }
  if(document.querySelector('#modalRoot .modal')) return;
  // Ficha: a busca de produto guarda o foco ao redesenhar (renderBalcaoPdv); outro campo em uso (nome, local) perderia: tenta na próxima volta.
  const foco = document.activeElement;
  if(foco && foco.closest && foco.closest('#view-balcao') && foco.id!=='balcaoSearch' && /^(INPUT|TEXTAREA|SELECT)$/.test(foco.tagName)){ produtosRedesenharDepois = true; return; }
  renderAll();
}
let produtosRedesenharDepois = false;
