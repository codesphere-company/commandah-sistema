/* ============ CÓPIA LOCAL DAS VENDAS (05/12/2026, aprovado pelo dono) ============
   Antes, cada abertura baixava TODAS as vendas do estabelecimento (1.534 vendas = 2,1 MB em 05/12,
   crescendo ~300/dia). Agora cada aparelho guarda no IndexedDB as linhas que já recebeu do servidor
   (id, seq, updated_at, data) e, na abertura, busca só o que mudou desde a última (SalesStore.load).
   Guarda SÓ o que veio do servidor (nunca mudança local ainda não gravada).
   Segurança da cópia: uma por estabelecimento (chave = tenantId); a abertura confere a contagem de
   vendas no servidor e, se não bater (venda apagada de vez, por exemplo), baixa tudo de novo; cópia
   com mais de 3 dias também é refeita do zero. Trocar de estabelecimento apaga todas as cópias.
   Sem IndexedDB (navegador antigo ou modo privado), tudo funciona como antes: baixa tudo. */
const VendasCache = (()=>{
  const DB = 'commandah-vendas', LOJA = 'copias', VERSAO = 1, VALIDADE_MS = 3*24*3600*1000;
  let abrindo = null, gravarTimer = null, atual = null; // atual = {tenant, cursor, rows: Map(id -> row)}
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
  // Lê a cópia do estabelecimento. Devolve null se não houver, for velha ou estiver estragada.
  async function ler(tenant){
    try{
      const c = await op('readonly', s=>s.get(tenant));
      if(!c || c.v!==1 || c.tenant!==tenant || !c.cursor || !Array.isArray(c.rows)) return null;
      if(!(Date.now() - (c.salvoEm||0) < VALIDADE_MS)) return null;
      atual = { tenant, cursor:c.cursor, rows:new Map(c.rows.map(r=>[r.id, r])) };
      return atual;
    }catch(e){ return null; }
  }
  // Começa uma cópia nova (depois de baixar tudo).
  function iniciar(tenant, rows, cursor){ atual = { tenant, cursor, rows:new Map((rows||[]).map(r=>[r.id, r])) }; agendar(); }
  // Aplica linhas que vieram do servidor (do poll ou da abertura).
  function aplicar(tenant, rows){
    if(!atual || atual.tenant!==tenant || !rows || !rows.length) return;
    rows.forEach(r=>{
      if(r.updated_at && (!atual.cursor || r.updated_at > atual.cursor)) atual.cursor = r.updated_at;
      if(r.deleted_at) atual.rows.delete(r.id);
      else { const old = atual.rows.get(r.id); atual.rows.set(r.id, { id:r.id, seq:(r.seq!=null ? r.seq : old && old.seq), updated_at:r.updated_at, data:r.data }); }
    });
    agendar();
  }
  function vendas(){ return atual ? [...atual.rows.values()].sort((a,b)=>(a.seq||0)-(b.seq||0)).map(r=>r.data) : []; }
  function agendar(){ if(gravarTimer) clearTimeout(gravarTimer); gravarTimer = setTimeout(gravar, 2000); }
  async function gravar(){
    gravarTimer = null;
    if(!atual) return;
    const c = { v:1, tenant:atual.tenant, cursor:atual.cursor, salvoEm:Date.now(), rows:[...atual.rows.values()] };
    try{ await op('readwrite', s=>s.put(c, c.tenant)); }catch(e){ /* cheio ou bloqueado: na próxima abertura baixa tudo */ }
  }
  async function apagarTudo(){
    atual = null; if(gravarTimer){ clearTimeout(gravarTimer); gravarTimer = null; }
    try{ await op('readwrite', s=>s.clear()); }catch(e){}
  }
  function descartar(){ atual = null; }
  return { ler, iniciar, aplicar, vendas, apagarTudo, descartar, get cursor(){ return atual && atual.cursor; }, get total(){ return atual ? atual.rows.size : 0; } };
})();
