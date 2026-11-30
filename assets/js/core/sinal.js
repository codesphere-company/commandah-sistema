/* ============ SINAL DO APARELHO ============ */
// Centro de controle, etapa 1 (27/11/2026, pedido do dono: saber na hora quando "pedido não chegou à cozinha" ou
// "venda não subiu ao servidor" em qualquer cliente). Todo aparelho logado manda, a cada ~60 s, o RPC aparelho_sinal
// (migration 20261129000000_centro_controle): quem é o aparelho, a versão do site, o que está esperando para subir
// (vendas e lançamentos de caixa com mudança local ainda não confirmada pelo servidor — o mesmo critério do pushSales),
// as fichas que não foram para a impressora (failedPrintTickets) e os períodos sem internet anotados aqui.
// O banco confere tudo a cada minuto (controle_avaliar) e avisa o operador da plataforma. Falha de rede aqui nunca
// aparece na tela: só vira uma "queda" guardada, enviada no primeiro sinal que passar.
const SINAL_ID_KEY = 'commandah:aparelhoId', SINAL_QUEDAS_KEY = 'commandah:quedas', SINAL_MS = 60000;
let sinalTimer = null, sinalPendDesde = null, sinalEmVoo = null, sinalGeracao = 0;

function aparelhoId(){
  try{
    let id = localStorage.getItem(SINAL_ID_KEY);
    if(!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)){
      id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('ap-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
      localStorage.setItem(SINAL_ID_KEY, id);
    }
    return id;
  }catch(e){ return 'sem-localstorage'; }
}
function nomeDoAparelho(){
  const cx = typeof caixaDoAparelho==='function' ? caixaDoAparelho() : null;
  if(cx && typeof nomeDoCaixa==='function') return nomeDoCaixa(cx);
  const ua = navigator.userAgent || '', plat = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : 'Navegador';
  return (currentUser && typeof roleLabel==='function' ? roleLabel(currentUser.role) : 'Aparelho') + ' · ' + plat;
}
function versaoDoSite(){ const s = document.querySelector('script[src*="?v="]'); const m = s && s.src.match(/\?v=([^&]+)/); return m ? m[1] : ''; }
// O que este aparelho ainda não conseguiu gravar no servidor.
function pendenciasDoAparelho(){
  let vendas = 0, caixa = 0;
  try{ const d = cashMovementsDiff(salesBase, state.sales||[]); vendas = d.upserts.length + d.deletes.length; }catch(e){}
  try{ const d = cashMovementsDiff(cashMovementsBase, state.cashMovements||[]); caixa = d.upserts.length + d.deletes.length; }catch(e){}
  if(vendas + caixa > 0){ if(!sinalPendDesde) sinalPendDesde = new Date().toISOString(); } else sinalPendDesde = null;
  const fichas = (typeof failedPrintTickets!=='undefined' && Array.isArray(failedPrintTickets)) ? failedPrintTickets.filter(t=>t && t.printer) : [];
  const fichasDesde = fichas.length ? fichas.map(t=>t.at).filter(Boolean).sort()[0] || new Date().toISOString() : null;
  return { vendas, caixa, desde: sinalPendDesde, fichas: fichas.length, fichasDesde };
}
// ---- quedas de conexão (guardadas no aparelho até um sinal passar) ----
function sinalQuedas(){ try{ const l = JSON.parse(localStorage.getItem(SINAL_QUEDAS_KEY)||'[]'); return Array.isArray(l) ? l : []; }catch(e){ return []; } }
function sinalGuardarQuedas(l){ try{ localStorage.setItem(SINAL_QUEDAS_KEY, JSON.stringify(l.slice(-20))); }catch(e){} }
function sinalCaiu(){ const l = sinalQuedas(); const ult = l[l.length-1]; if(ult && !ult.fim) return; l.push({ inicio: new Date().toISOString(), fim: null }); sinalGuardarQuedas(l); }
function sinalVoltou(){ const l = sinalQuedas(); const ult = l[l.length-1]; if(!ult || ult.fim) return; ult.fim = new Date().toISOString(); const p = pendenciasDoAparelho(); ult.pendencias = p.vendas + p.caixa + p.fichas; sinalGuardarQuedas(l); }
window.addEventListener('offline', sinalCaiu);
window.addEventListener('online', ()=>{ sinalVoltou(); enviarSinal(); });

// Um envio por vez: quem chama durante um envio recebe o mesmo envio (e espera por ele).
// saindo = true: último sinal antes do logout (o servidor não conta "aparelho sumiu" para quem foi para a tela de PIN).
function enviarSinal(saindo){
  if(sinalEmVoo && !saindo) return sinalEmVoo;
  if(!currentUser || typeof isCloudMode!=='function' || !isCloudMode() || !supabaseClient) return Promise.resolve();
  const antes = sinalEmVoo || Promise.resolve();
  sinalEmVoo = antes.then(()=>enviarSinalAgora(!!saindo)).finally(()=>{ sinalEmVoo = null; });
  return sinalEmVoo;
}
async function enviarSinalAgora(saindo){
  try{
    const p = pendenciasDoAparelho();
    const quedas = sinalQuedas().filter(q=>q && q.fim);
    const cx = typeof caixaDoAparelho==='function' ? caixaDoAparelho() : null;
    const tempos = sinalTempos();
    const { error } = await supabaseClient.rpc('aparelho_sinal', { p: {
      aparelhoId: aparelhoId(), nome: nomeDoAparelho(), papel: currentUser.role || '', usuario: currentUser.name || '',
      versao: versaoDoSite(), tela: (typeof activeView!=='undefined' && activeView) || '',
      caixaId: cx, caixaAberto: !!(cx && state.cashSession && state.cashSession.status==='open'),
      pendVendas: p.vendas, pendCaixa: p.caixa, pendDesde: p.desde, fichas: p.fichas, fichasDesde: p.fichasDesde,
      quedas, saindo: !!saindo,
      // t-controle-saude: comandas recusadas e tempo de resposta do último minuto
      comandasRecusadas: sinalRecusas(), respMediaMs: tempos.mediaMs, respPiorMs: tempos.piorMs, respLentas: tempos.lentas, lentoDesde: tempos.lentoDesde
    } });
    if(error){ if(/fetch|network|Failed/i.test(String(error.message||''))) sinalCaiu(); return; }
    sinalVoltou(); // um sinal passou: se havia queda aberta, fecha (o próximo sinal leva)
    if(quedas.length){ const resto = sinalQuedas().filter(q=>!quedas.some(x=>x.inicio===q.inicio)); sinalGuardarQuedas(resto); }
  }catch(e){ sinalCaiu(); }
}
// Cada início é uma geração nova: a cadeia de uma geração antiga para sozinha (relogin não duplica o sinal).
function iniciarSinalDoAparelho(){
  aparelhoId();
  const g = ++sinalGeracao;
  if(sinalTimer) clearTimeout(sinalTimer);
  const ciclo = ()=>{ if(g!==sinalGeracao) return; sinalTimer = setTimeout(async ()=>{ if(g!==sinalGeracao) return; await enviarSinal(); ciclo(); }, SINAL_MS + Math.round((Math.random()-0.5)*20000)); };
  setTimeout(()=>{ if(g===sinalGeracao) enviarSinal(); }, 0);
  ciclo();
}
// Logout: manda o sinal de saída (no máximo 3 s, para não segurar a troca de usuário) e para a cadeia.
async function pararSinalDoAparelho(){
  sinalGeracao++;
  if(sinalTimer){ clearTimeout(sinalTimer); sinalTimer = null; }
  try{ await Promise.race([enviarSinal(true), new Promise(r=>setTimeout(r, 3000))]); }catch(e){}
}

// ---- t-controle-saude (30/11): comanda que o garçom mandou e o servidor recusou ----
// sendItemsToKitchen (operacao/cozinha.js) anota aqui cada envio recusado; a lista vai no sinal e o painel abre
// "comanda não chegou ao servidor". Envio que dá certo na mesma comanda (saleId) ou do mesmo lote (batchId) tira a
// anotação — o reenvio monta cópias novas dos itens, com batchId novo (revisão final); sem nenhum dos dois igual,
// a anotação sai quando houver um envio bom 30 min ou mais depois dela. Nada aparece na tela do garçom.
const SINAL_RECUSAS_KEY = 'commandah:recusas', SINAL_RECUSA_OK_KEY = 'commandah:recusaOk';
function sinalRecusasGuardadas(){ try{ const l = JSON.parse(localStorage.getItem(SINAL_RECUSAS_KEY)||'[]'); return Array.isArray(l) ? l.filter(r=>r && typeof r==='object') : []; }catch(e){ return []; } }
function sinalGuardarRecusas(l){ try{ localStorage.setItem(SINAL_RECUSAS_KEY, JSON.stringify(l.slice(-20))); }catch(e){} }
function sinalAnotarRecusa(r){
  const l = sinalRecusasGuardadas();
  l.push({ at: new Date().toISOString(), local: String((r&&r.local)||'').slice(0,60), quem: String((r&&r.quem)||'').slice(0,60),
    itens: Math.max(0, Math.floor(Number(r&&r.itens))||0), erro: String((r&&r.erro)||'').slice(0,120), batchId: String((r&&r.batchId)||'').slice(0,60),
    saleId: String((r&&r.saleId)||'').slice(0,60) });
  sinalGuardarRecusas(l);
}
function sinalLimparRecusa(batchId, saleId){
  try{ localStorage.setItem(SINAL_RECUSA_OK_KEY, new Date().toISOString()); }catch(e){}
  sinalGuardarRecusas(sinalRecusasGuardadas().filter(r=>!((batchId && r.batchId===batchId) || (saleId && r.saleId===saleId))));
}
function sinalRecusas(){
  let ok = null; try{ ok = localStorage.getItem(SINAL_RECUSA_OK_KEY); }catch(e){}
  const okMs = ok ? new Date(ok).getTime() : NaN;
  const l = sinalRecusasGuardadas();
  const resto = isFinite(okMs) ? l.filter(r=>{ const t = new Date(r.at).getTime(); return !(isFinite(t) && okMs - t >= 30*60000); }) : l;
  if(resto.length!==l.length) sinalGuardarRecusas(resto);
  return resto.slice(-20);
}

// ---- t-controle-saude (30/11): tempo de resposta do Supabase ----
// O cliente Supabase usa fetchMedido (core/boot.js, opção global.fetch). Cada resposta entra na janela do minuto;
// só contam /rest/v1 e /auth/v1 (Edge Functions esperam SEFAZ/Gemini; Storage é upload), sem o próprio sinal e com
// a aba visível; falha de rede (fetch que rejeita) não conta: sem internet não é "servidor lento". Minuto lento =
// média acima de 2 s com 5+ chamadas, ou 3+ chamadas acima de 5 s. Janela aberta por mais de 2 sinais (aba congelada)
// é descartada; lentoDesde = início da sequência, no máximo 60 s antes do fim da 1ª janela lenta (revisão final).
const SINAL_LENTA_MS = 5000, SINAL_MEDIA_LENTA_MS = 2000;
let sinalRelogio = ()=>performance.now();
let sinalJanela = { ms: [], inicio: new Date().toISOString() }, sinalLentoDesde = null;
function fetchMedido(input, init){
  const url = typeof input==='string' ? input : (input && input.url) || String(input||'');
  if(!/\/(rest|auth)\/v1\//.test(url) || /\/rpc\/aparelho_sinal\b/.test(url) || (typeof document!=='undefined' && document.hidden)) return window.fetch(input, init);
  const t0 = sinalRelogio();
  return window.fetch(input, init).then(resp=>{
    const ms = Math.max(0, Math.round(sinalRelogio() - t0));
    if(sinalJanela.ms.length < 2000) sinalJanela.ms.push(ms);
    return resp;
  });
}
// Fecha a janela do minuto (chamado a cada sinal) e devolve os números dela.
function sinalTempos(){
  const j = sinalJanela, agora = Date.now(); sinalJanela = { ms: [], inicio: new Date(agora).toISOString() };
  if(agora - Date.parse(j.inicio) > 2*SINAL_MS){ sinalLentoDesde = null; return { mediaMs: null, piorMs: null, lentas: 0, lentoDesde: null }; }
  if(!j.ms.length) return { mediaMs: null, piorMs: null, lentas: 0, lentoDesde: sinalLentoDesde };
  const mediaMs = Math.round(j.ms.reduce((a,b)=>a+b,0) / j.ms.length);
  const piorMs = Math.max(...j.ms), lentas = j.ms.filter(x=>x > SINAL_LENTA_MS).length;
  if((mediaMs > SINAL_MEDIA_LENTA_MS && j.ms.length >= 5) || lentas >= 3){ if(!sinalLentoDesde) sinalLentoDesde = new Date(Math.max(Date.parse(j.inicio), agora - 60000)).toISOString(); }
  else sinalLentoDesde = null;
  return { mediaMs: Math.min(mediaMs, 120000), piorMs: Math.min(piorMs, 120000), lentas: Math.min(lentas, 1000), lentoDesde: sinalLentoDesde };
}
