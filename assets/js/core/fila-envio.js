/* ============ FILA DE ENVIO NO DISCO (venda sem internet, PR 1, 08/12/2026) ============
   Pedido do dono (item 2 da ordem de 07/12): o computador do caixa continua vendendo sem internet e o que
   foi feito sobe sozinho quando ela volta, sem duplicar, mesmo que a página seja recarregada no meio.
   Spec: docs/superpowers/specs/2026-12-08-venda-sem-internet-design.md.

   Como funciona:
   - save(chave) que falha POR REDE grava aqui a diferença que ainda não subiu (o mesmo diff que o push
     manda: novos/editados e apagados) + a versão base de cada venda/lançamento, como o aparelho a tinha lido.
     save() que dá certo apaga a entrada. Falha que não é de rede (recusa, teste vencido) não mexe na fila.
   - Ao abrir (carregarDados), a fila do estabelecimento é aplicada sobre o que veio do servidor, com a base
     antiga de volta: o envio cai na trava de versão (sales_apply) e junta como hoje se outro aparelho mexeu.
   - Envio automático: evento "online", a cada 15 s enquanto houver fila, e depois de cada poll que der certo.
     Reenviar é seguro: vendas e lançamentos vão por id, o histórico de estoque junta sem repetir id.
   - Lição do "Modo Local" antigo (gravava no localStorage e nunca subia): aqui nada fica só no aparelho.
   - Uma entrada por estabelecimento + chave; trocar de estabelecimento NÃO apaga (venda que não subiu
     sobe quando aquele estabelecimento entrar de novo neste computador).
   Sem IndexedDB: tudo segue como antes (a venda fica só na memória até a próxima gravação certa). */
const FilaEnvio = (()=>{
  const DB = 'commandah-fila', LOJA = 'pendentes', VERSAO = 1;
  // Ordem de envio (spec): caixa, vendas, movimentos de caixa, estoque.
  const CHAVES = ['cashSession', 'sales', 'cashMovements', 'stockMovements', 'insumos'];
  const POR_DIFERENCA = { sales:true, cashMovements:true, insumos:true, stockMovements:true };
  const pendentesNaMemoria = new Set(); // chaves do estabelecimento atual com entrada no disco
  const ultimoPendente = {}; // passo 5: o que está no disco por chave (a faixa e "Vendas guardadas" contam as vendas)
  let abrindo = null, enviando = false;
  function abrir(){
    if(abrindo) return abrindo;
    abrindo = new Promise((ok, falha)=>{
      if(typeof indexedDB==='undefined'){ falha(new Error('sem IndexedDB')); return; }
      const req = indexedDB.open(DB, VERSAO);
      req.onupgradeneeded = ()=>{ if(!req.result.objectStoreNames.contains(LOJA)) req.result.createObjectStore(LOJA); };
      req.onsuccess = ()=>ok(req.result);
      req.onerror = ()=>falha(req.error);
    }).catch(e=>{ abrindo = null; throw e; });
    return abrindo;
  }
  async function op(modo, fn){
    const db = await abrir();
    return new Promise((ok, falha)=>{
      const tx = db.transaction(LOJA, modo), req = fn(tx.objectStore(LOJA));
      tx.oncomplete = ()=>ok(req && req.result);
      tx.onerror = tx.onabort = ()=>falha(tx.error);
    });
  }
  const id = (tenant, chave)=>tenant + '|' + chave;
  function tenantAtual(){ return storageApi && storageApi.tenantId ? String(storageApi.tenantId) : null; }
  function vale(chave){ return CHAVES.includes(chave) && typeof isCloudMode==='function' && isCloudMode() && !!tenantAtual(); }
  // Mapa base (id -> JSON como o servidor tinha) de cada chave por diferença.
  function mapaBase(chave){ return chave==='sales' ? salesBase : chave==='cashMovements' ? cashMovementsBase : chave==='insumos' ? insumosBase : null; }
  // O que ainda não subiu, no formato guardado: { upserts, deletes, bases } ou { valor } nas chaves inteiras.
  function pendenteDe(chave){
    if(chave==='stockMovements') return { upserts:(state.stockMovements||[]).filter(m=>m && m.id && !movimentosBase.has(m.id)), deletes:[], bases:{} };
    if(!POR_DIFERENCA[chave]) return { valor: state[chave]===undefined ? null : state[chave] };
    const base = mapaBase(chave), d = cashMovementsDiff(base, state[chave]||[]), bases = {};
    d.upserts.forEach(u=>{ const b = base.get(u.id); if(b!==undefined) bases[u.id] = b; });
    return { upserts:d.upserts, deletes:d.deletes, bases };
  }
  function vazio(p){ return p && !('valor' in p) && !p.upserts.length && !p.deletes.length; }
  // save() falhou por rede: guarda (ou troca) a entrada desta chave.
  async function guardar(chave){
    if(!vale(chave)) return;
    const tenant = tenantAtual();
    try{
      const p = JSON.parse(JSON.stringify(pendenteDe(chave)));
      if(vazio(p)){ await apagar(chave); return; }
      await op('readwrite', s=>s.put({ v:1, tenant, chave, pendente:p, em:new Date().toISOString() }, id(tenant, chave)));
      pendentesNaMemoria.add(chave); ultimoPendente[chave] = p;
    }catch(e){ /* sem IndexedDB: segue como antes */ }
  }
  // save() deu certo: a chave não tem mais nada para subir.
  async function apagar(chave){
    if(!vale(chave)) return;
    if(!pendentesNaMemoria.has(chave)) return; // nada no disco (aplicarNoEstado leu o disco na abertura): sem IDB a cada venda
    try{ await op('readwrite', s=>s.delete(id(tenantAtual(), chave))); }catch(e){}
    pendentesNaMemoria.delete(chave);
    if(chave==='sales' && ultimoPendente.sales) semInternetMarcarEnviadas((ultimoPendente.sales.upserts||[]).map(u=>state.sales.find(s=>s && s.id===u.id) || u));
    delete ultimoPendente[chave];
  }
  // Entradas do estabelecimento atual, na ordem de envio.
  async function ler(){
    const tenant = tenantAtual(); if(!tenant) return [];
    try{
      const todas = await op('readonly', s=>s.getAll());
      return (todas||[]).filter(e=>e && e.v===1 && e.tenant===tenant && CHAVES.includes(e.chave) && e.pendente)
        .sort((a,b)=>CHAVES.indexOf(a.chave)-CHAVES.indexOf(b.chave));
    }catch(e){ return []; }
  }
  // Abertura: aplica a fila sobre o estado que acabou de vir do servidor (antes do primeiro render).
  async function aplicarNoEstado(){
    pendentesNaMemoria.clear(); Object.keys(ultimoPendente).forEach(k=>delete ultimoPendente[k]);
    if(typeof isCloudMode!=='function' || !isCloudMode()) return 0;
    const entradas = await ler();
    entradas.forEach(e=>{
      const p = e.pendente, chave = e.chave;
      pendentesNaMemoria.add(chave); ultimoPendente[chave] = p;
      if('valor' in p){ state[chave] = p.valor; return; }
      const del = new Set(p.deletes||[]), ups = new Map((p.upserts||[]).filter(u=>u && u.id).map(u=>[u.id, u]));
      let lista = (state[chave]||[]).filter(x=>!(x && del.has(x.id))).map(x=>x && ups.has(x.id) ? ups.get(x.id) : x);
      const tem = new Set(lista.map(x=>x && x.id));
      const novos = [...ups.values()].filter(u=>!tem.has(u.id));
      lista = chave==='sales' ? lista.concat(novos) : novos.concat(lista); // lançamentos e estoque: novo no topo
      state[chave] = lista;
      // Base antiga de volta: o envio confere a versão (vendas) e manda o delta certo (insumos).
      const base = mapaBase(chave);
      if(base) Object.entries(p.bases||{}).forEach(([k, v])=>base.set(k, v));
    });
    return entradas.length;
  }
  // Tenta subir tudo o que está na fila (save usa o estado atual e as mesmas regras de sempre).
  async function enviar(){
    if(enviando || !pendentesNaMemoria.size || typeof currentUser==='undefined' || !currentUser) return;
    if(typeof navigator!=='undefined' && navigator.onLine===false) return;
    enviando = true;
    try{
      // PR 2: entrou sem internet = sem sessão no servidor; refaz o login do operador antes de subir.
      if(!(await semInternetReautenticar())) return;
      for(const chave of CHAVES){
        if(!pendentesNaMemoria.has(chave)) continue;
        const ok = await save(chave);
        if(!ok) break; // sem rede de novo: espera a próxima volta
      }
    }finally{ enviando = false; }
    if(!pendentesNaMemoria.size) semInternetDepoisDoEnvio(); // passo 4: fichas e notas que esperavam a internet
  }
  function haPendencia(){ return pendentesNaMemoria.size > 0; }
  if(typeof window!=='undefined'){
    window.addEventListener('online', ()=>{ enviar(); });
    setInterval(()=>{ if(pendentesNaMemoria.size) enviar(); }, 15000);
  }
  const vendasGuardadas = ()=>(ultimoPendente.sales && ultimoPendente.sales.upserts) || [];
  return { guardar, apagar, ler, aplicarNoEstado, enviar, haPendencia, vale, vendasGuardadas, pendentes:()=>[...pendentesNaMemoria] };
})();
// Falha de rede (sem internet, servidor fora do ar) x recusa do servidor. Só a de rede vai para a fila.
function falhaDeRede(e){
  if(typeof navigator!=='undefined' && navigator.onLine===false) return true;
  if(!e) return false;
  if(e.name==='TypeError' || e.name==='AbortError' || e.name==='FunctionsFetchError' || e.name==='AuthRetryableFetchError') return true;
  const m = String(e.message||'') + ' ' + String(e.details||'');
  return /Failed to send a request|FunctionsFetchError|Failed to fetch|NetworkError|Load failed|fetch failed|network|ERR_INTERNET|ERR_NAME|timed? ?out/i.test(m);
}
