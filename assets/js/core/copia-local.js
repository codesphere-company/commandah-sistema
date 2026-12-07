/* ============ CÓPIA LOCAL DOS CADASTROS (abertura leve, 07/12/2026, aprovado pelo dono) ============
   Cada aparelho guarda no IndexedDB o que já recebeu do servidor (configurações/cadastros de app_data,
   sócios e lançamentos do fiado) e, na abertura, busca só o que mudou (spec 2026-12-07-abertura-leve-design).
   Mesma ideia da cópia das vendas (vendas-cache.js), num banco próprio ('commandah-copias').
   Uma cópia por estabelecimento + visão do papel (dono/admin, caixa, garçom...): o garçom recebe menos campos
   do sócio, então a cópia dele nunca serve para o admin. Validade de 3 dias; formato v:1.
   Guarda SÓ o que veio do servidor. cantina2:users nunca entra (quem chama já tira).
   Sem IndexedDB (navegador antigo, modo privado): ler devolve null e gravar não faz nada = abre como antes. */
const CopiaLocal = (()=>{
  const DB = 'commandah-copias', LOJA = 'copias', VERSAO = 1, VALIDADE_MS = 3*24*3600*1000;
  let abrindo = null, dono = null; const pendentes = new Map(); let timer = null;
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
  const chave = item => dono + '|' + item;
  // Quem é o dono das cópias desta abertura. Visão desconhecida (null) = sem cópia.
  function definirDono(tenantId, visao){ dono = tenantId && visao ? tenantId + '|' + visao : null; }
  async function ler(item){
    if(!dono) return null;
    try{
      const c = await op('readonly', s=>s.get(chave(item)));
      // Revisão final: a validade conta da última LEITURA COMPLETA (baseEm), não da última gravação; senão um
      // aparelho usado todo dia nunca refazia a cópia e um erro nela nunca se corrigia. Relógio voltando = refaz.
      const idade = Date.now() - (c.baseEm||0);
      if(!c || c.v!==1 || !c.baseEm || idade < 0 || idade >= VALIDADE_MS) return null;
      return c;
    }catch(e){ return null; }
  }
  // Grava 2 s depois (junta as gravações da abertura numa ida só ao IndexedDB). dados.baseEm = hora da leitura
  // completa que originou a cópia (quem lê com cópia repassa o baseEm que leu).
  function gravar(item, dados){
    if(!dono) return;
    pendentes.set(chave(item), Object.assign({}, dados, { v:1, salvoEm:Date.now() }));
    if(timer) clearTimeout(timer);
    timer = setTimeout(descarregar, 2000);
  }
  async function descarregar(){
    timer = null;
    const itens = [...pendentes]; pendentes.clear();
    try{ await op('readwrite', s=>{ itens.forEach(([k, v])=>s.put(v, k)); return null; }); }catch(e){ /* cheio ou bloqueado: na próxima abertura baixa tudo */ }
  }
  async function apagarTudo(){
    pendentes.clear(); if(timer){ clearTimeout(timer); timer = null; }
    try{ await op('readwrite', s=>s.clear()); }catch(e){}
  }
  return { definirDono, ler, gravar, apagarTudo };
})();
// app_data com a cópia: pede só as versões, baixa o valor só do que mudou (e sempre cantina2:users, que não fica
// guardado). Devolve o mesmo formato de storageApi.getMany ({ chave: { value, version } }). Qualquer erro sobe
// e quem chama faz a leitura completa, como antes.
// Revisão final: tokens de integração (stripIntegrationTokens) nunca vão para o disco do aparelho.
function semTokens(chave, valor){
  if(chave!=='cantina2:settings' || typeof stripIntegrationTokens!=='function') return valor;
  try{ const s = JSON.parse(valor); stripIntegrationTokens(s); return JSON.stringify(s); }catch(e){ return valor; }
}
async function lerAppDataComCopia(chaves){
  const USERS = 'cantina2:users';
  const copia = typeof storageApi.getVersions==='function' ? await CopiaLocal.ler('app_data') : null;
  let out, baseEm = Date.now();
  if(copia && copia.chaves){
    baseEm = copia.baseEm;
    const versoes = await storageApi.getVersions(chaves);
    // Chave fora de versoes = não existe no servidor (ou a RLS esconde). Versão nula = baixa sempre.
    const tem = k=>Object.prototype.hasOwnProperty.call(versoes, k);
    const baixar = chaves.filter(k=>tem(k) && (k===USERS || versoes[k]==null || !copia.chaves[k] || copia.chaves[k].version!==versoes[k]));
    const novos = baixar.length ? await storageApi.getMany(baixar) : {};
    out = {};
    chaves.forEach(k=>{ if(!tem(k)) return; if(novos[k]) out[k] = novos[k]; else if(k!==USERS && copia.chaves[k]) out[k] = copia.chaves[k]; });
  } else {
    out = await storageApi.getMany(chaves);
  }
  const guardar = {};
  Object.keys(out).forEach(k=>{ if(k!==USERS && out[k] && out[k].version!=null) guardar[k] = { value: semTokens(k, out[k].value), version: out[k].version }; });
  CopiaLocal.gravar('app_data', { chaves: guardar, baseEm });
  return out;
}
