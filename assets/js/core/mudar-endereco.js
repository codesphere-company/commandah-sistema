/* ============ MUDANÇA DE ENDEREÇO (t-app, 09/12/2026) ============
   Pedido do dono: o sistema passa para app.commandah.com.br (commandah.com.br vira o site de vendas, exigência da
   Meta) e cada aparelho muda sozinho, levando o que guarda no navegador (escolha B do dono).
   Spec: docs/superpowers/specs/2026-12-09-app-subdominio-design.md. Plano: docs/superpowers/plans/2026-12-09-app-subdominio.md.

   No endereço antigo (commandah.com.br ou www), a cada 30 s, com o aparelho ocioso (podeDerrubarAgora):
   1. venda na fila sem enviar: tenta enviar e espera (não muda com venda pendente);
   2. monta o pacote com TODO o localStorage e as bases commandah-fila/copias/vendas do IndexedDB;
   3. abre app.commandah.com.br/receber.html num iframe escondido e entrega por postMessage (origem exata);
   4. só troca de endereço se as contagens da resposta baterem e não houver conflito na fila. Grava
      commandah:mudouPara=app no antigo; da próxima vez o <head> do index.html redireciona antes do boot
      (o token de renovação da sessão gira: o antigo não pode renová-lo depois de entregar).
   Falha ou falta de resposta (15 s): continua no antigo e tenta de novo depois. Os dados antigos não são apagados.
   ?ficar na URL desliga tudo (socorro no dia da virada).
   No endereço novo: com a marca commandah:chegouDe e alguém conectado, registra no log "Aparelho mudou para
   app.commandah.com.br" (o dono confere quais aparelhos já mudaram) e apaga a marca. */
const MUDANCA = Object.assign({
  DESTINO: 'https://app.commandah.com.br',
  ORIGENS: ['https://commandah.com.br', 'https://www.commandah.com.br'],
  BASES: { 'commandah-fila':'pendentes', 'commandah-copias':'copias', 'commandah-vendas':'copias' },
  TEMPO_MS: 15000,
  INTERVALO_MS: 30000
}, (typeof window!=='undefined' && window.mudancaTeste) || {});

function mudancaVale(){
  return MUDANCA.ORIGENS.includes(location.origin) && !/[?&]ficar(=|&|$)/.test(location.search);
}

function mudancaLerBase(nome, loja){
  return new Promise(ok=>{
    let q; try{ q = indexedDB.open(nome, 1); }catch(e){ return ok([]); }
    q.onupgradeneeded = ()=>{ if(!q.result.objectStoreNames.contains(loja)) q.result.createObjectStore(loja); };
    q.onerror = ()=>ok([]);
    q.onsuccess = ()=>{
      const db = q.result, itens = [];
      let c; try{ c = db.transaction(loja, 'readonly').objectStore(loja).openCursor(); }catch(e){ db.close(); return ok([]); }
      c.onsuccess = ()=>{ const cur = c.result; if(cur){ itens.push([cur.key, cur.value]); cur.continue(); } else { db.close(); ok(itens); } };
      c.onerror = ()=>{ db.close(); ok(itens); };
    };
  });
}

async function mudancaMontarPacote(){
  const local = {};
  for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k !== 'commandah:mudouPara') local[k] = localStorage.getItem(k); }
  const bases = {};
  for(const [nome, loja] of Object.entries(MUDANCA.BASES)) bases[nome] = await mudancaLerBase(nome, loja);
  return { tipo:'commandah-mudanca', versao:1, local, bases };
}

function mudancaEnviar(pacote){
  return new Promise(ok=>{
    const f = document.createElement('iframe');
    f.style.display = 'none'; f.setAttribute('aria-hidden', 'true'); f.src = MUDANCA.DESTINO + '/receber'; // sem .html: a Cloudflare redireciona /receber.html (307)
    const fim = setTimeout(()=>terminar(null), MUDANCA.TEMPO_MS);
    function ouvir(e){ if(e.origin !== MUDANCA.DESTINO || e.source !== f.contentWindow) return; terminar(e.data); }
    function terminar(r){ clearTimeout(fim); window.removeEventListener('message', ouvir); f.remove(); ok(r || null); }
    window.addEventListener('message', ouvir);
    f.onload = ()=>{ try{ f.contentWindow.postMessage(pacote, MUDANCA.DESTINO); }catch(e){ terminar(null); } };
    document.body.appendChild(f);
  });
}

function mudancaConfere(pacote, resposta){
  if(!resposta || resposta.tipo !== 'commandah-mudanca-ok') return false;
  if(Array.isArray(resposta.conflitos) && resposta.conflitos.length) return false;
  if(resposta.local !== Object.keys(pacote.local).length) return false;
  return Object.entries(pacote.bases).every(([nome, itens])=>!itens.length || (resposta.bases && resposta.bases[nome] === itens.length));
}

let mudancaEmAndamento = false;
async function mudancaTentar(){
  if(mudancaEmAndamento || !mudancaVale()) return 'esperando';
  if(typeof podeDerrubarAgora==='function' && !podeDerrubarAgora()) return 'esperando';
  mudancaEmAndamento = true;
  try{
    if(typeof FilaEnvio!=='undefined' && FilaEnvio.haPendencia()){
      try{ await FilaEnvio.enviar(); }catch(e){}
      if(FilaEnvio.haPendencia()) return 'esperando';
    }
    const pacote = await mudancaMontarPacote();
    const resposta = await mudancaEnviar(pacote);
    if(!mudancaConfere(pacote, resposta)){
      const motivo = !resposta ? 'sem resposta' : (resposta.conflitos && resposta.conflitos.length) ? 'fila nos dois endereços: ' + resposta.conflitos.join(',') : 'contagem não confere: ' + JSON.stringify(resposta).slice(0, 200);
      if(typeof reportClientError==='function') reportClientError('mudança de endereço: ' + motivo, 'mudar-endereco.js', 0, 0, '');
      return 'falhou';
    }
    localStorage.setItem('commandah:mudouPara', 'app');
    location.replace(MUDANCA.DESTINO + '/' + location.search + location.hash);
    return 'mudou';
  }catch(e){
    if(typeof reportClientError==='function') reportClientError('mudança de endereço: ' + (e && e.message || e), 'mudar-endereco.js', 0, 0, e && e.stack || '');
    return 'falhou';
  }finally{ mudancaEmAndamento = false; }
}

function mudancaRegistrarChegada(){
  if(location.origin !== MUDANCA.DESTINO || typeof currentUser==='undefined' || !currentUser) return;
  let chegou = null; try{ chegou = localStorage.getItem('commandah:chegouDe'); }catch(e){}
  if(!chegou) return;
  let detalhe = '';
  try{
    const cx = localStorage.getItem('commandah:caixaDoAparelho');
    if(cx) detalhe = ' (' + (typeof nomeDoCaixa==='function' ? nomeDoCaixa(cx) : cx) + ')';
    else if(localStorage.getItem('commandah:monitorFixo')) detalhe = ' (TV)';
  }catch(e){}
  if(typeof logAction==='function') logAction('Aparelho mudou para app.commandah.com.br' + detalhe);
  try{ localStorage.removeItem('commandah:chegouDe'); }catch(e){}
}

if(typeof window!=='undefined' && !(window.mudancaTeste && window.mudancaTeste.manual)){
  setInterval(()=>{ if(mudancaVale()) mudancaTentar(); else mudancaRegistrarChegada(); }, MUDANCA.INTERVALO_MS);
}
