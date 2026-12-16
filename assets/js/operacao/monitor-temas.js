/* ============ MONITOR DE PEDIDOS: VISUAIS NOVOS ============
   16/12/2026 (dono, a partir da foto do monitor de uma rede de lanchonetes: "podemos utilizar como base, e criar a
   nossa, claro que animado"). Ele recusou a 1ª rodada de maquetes e pediu TODOS os da 2ª rodada
   (https://claude.ai/artifact/JaedNmWZQzwJDtx5PME3vF), trocando de um para o outro:
   E Lanchonete, F Placar, G Neon e H Piscina. Duas colunas (Preparando e Prontos) e uma faixa embaixo.
   Na faixa ficam os recados do estabelecimento, se houver, e a propaganda do Commandah com o QR do WhatsApp do
   Commandah (pedido do dono). O visual vale por TV (localStorage), com um padrão do estabelecimento
   (settings.monitorPedidos.layout). O vídeo de propaganda continua igual (monitorVideoFaixa); a coluna dele
   ganha as cores do visual pelo CSS (.pnt-<tema> .pnv-*).
   Leve para Smart TV: sem canvas. Só troca o HTML quando a lista muda, e as animações são CSS (transform e opacity).
   Na TV fraca, os enfeites que ficam se mexendo (vapor, sol, bolhas) param; a entrada do nome continua. */
const MONITOR_TEMAS = {
  lanchonete:{ nome:'Lanchonete (vermelho e mostarda)', prep:'Na chapa', sub:'Preparando com capricho', pron:'Tá pronto!', fonte:'Anton' },
  placar:{ nome:'Placar de aeroporto (letras que viram)', prep:'Em preparo', pron:'Pode retirar', fonte:'Roboto+Mono:wght@700' },
  neon:{ nome:'Neon de bar', prep:'Preparando', pron:'Prontos', fonte:'Monoton&family=Righteous' },
  piscina:{ nome:'Piscina do clube (água e boias)', prep:'Preparando', sub:'Já já sai, aproveita a água!', pron:'Pode retirar!', fonte:'Baloo+2:wght@600;700;800' },
  // 16/12 noite (dono: "pode colocar todas", maquetes I-L em https://claude.ai/artifact/W5uzxMdxrVNhWSDNhEW9eR)
  brasa:{ nome:'Brasa (carvão e faíscas)', prep:'Na brasa', sub:'Preparando', pron:'Saiu da brasa!', fonte:'Oswald:wght@400;600' },
  giz:{ nome:'Quadro de giz', prep:'Na chapa', pron:'Pronto! ✓', fonte:'Caveat:wght@500;700' },
  fliperama:{ nome:'Fliperama (videogame antigo)', prep:'Preparando', sub:'Loading...', pron:'Pronto!', fonte:'Press+Start+2P' },
  cinema:{ nome:'Letreiro de cinema', prep:'Em cartaz', sub:'Preparando', pron:'Agora · Pronto', fonte:'Limelight' }
};
const MONITOR_VISUAIS = [['colunas','Colunas com brasa ou piscina (o de antes)'],['numero','Número grande (o pronto ocupa a TV)'],
  ...Object.keys(MONITOR_TEMAS).map(k=>[k, MONITOR_TEMAS[k].nome])];
const MONITOR_VISUAL_CHAVE = 'commandah:monitorVisual';
const MONITOR_RECADO_MS = 6000;
// WhatsApp do Commandah (o mesmo do site de vendas). A mensagem já vem escrita para o dono saber de onde veio.
const MONITOR_WHATS_COMMANDAH = 'https://wa.me/5544997138363?text='+encodeURIComponent('Olá! Vi o Commandah no monitor de pedidos e quero saber mais.');
const MONITOR_PROPAGANDA = ['Commandah: comandas, mesas, caixa e monitor de pedidos', 'Quer este sistema no seu negócio? Aponte a câmera para o QR'];

function monitorVisualValido(v){ return MONITOR_VISUAIS.some(x=>x[0]===v); }
function monitorEhTema(v){ return typeof v==='string' && Object.prototype.hasOwnProperty.call(MONITOR_TEMAS, v); } // 'constructor' etc. não valem
// Revisão do #670 (adiado, resolvido 16/12): a escolha da TV é por estabelecimento. O mesmo navegador usado em outro
// estabelecimento volta ao padrão de lá. A chave antiga, sem estabelecimento, de quem escolheu antes disso, passa
// para a chave nova uma vez.
function monitorVisualChaveTv(){ const t = typeof getTenantId==='function' ? getTenantId() : ''; return t ? MONITOR_VISUAL_CHAVE+':'+t : ''; }
function monitorVisualDaTv(){
  try{
    const k = monitorVisualChaveTv(); if(!k) return '';
    let v = localStorage.getItem(k);
    const velho = localStorage.getItem(MONITOR_VISUAL_CHAVE);
    if(velho!==null){ if(v===null && monitorVisualValido(velho)){ localStorage.setItem(k, velho); v = velho; } localStorage.removeItem(MONITOR_VISUAL_CHAVE); }
    return monitorVisualValido(v) ? v : '';
  }catch(e){ return ''; }
}
// Grava a escolha desta TV. Devolve false se o aparelho não deixou gravar (o Configurar avisa).
function monitorVisualGravarTv(v){
  try{
    const k = monitorVisualChaveTv(); if(!k) return !monitorVisualValido(v);
    if(monitorVisualValido(v)){ localStorage.setItem(k, v); return localStorage.getItem(k)===v; }
    localStorage.removeItem(k); return true;
  }catch(e){ try{ localStorage.removeItem(monitorVisualChaveTv()); }catch(e2){} return false; } // falhou: tira a escolha velha, vale o padrão (como o aviso diz)
}
/* Padrão do estabelecimento. Revisão do #670 (adiado, resolvido 16/12): os visuais novos ficam em `visual`, e
   `layout` continua só com 'colunas' ou 'numero'. Assim uma aba aberta antes da atualização, que só conhece `layout` e
   grava 'colunas' ou 'numero', não apaga o visual novo (o salvar dela copia os outros campos). Se essa aba escolher
   Número grande, vale a escolha dela. Quem salvou pelo #670 tem o visual novo em `layout`, e ele continua valendo. */
function monitorVisualPadrao(cfg){
  cfg = cfg || state.settings.monitorPedidos || {};
  if(monitorEhTema(cfg.layout)) return cfg.layout;
  if(cfg.layout!=='numero' && monitorEhTema(cfg.visual)) return cfg.visual;
  return cfg.layout==='numero' ? 'numero' : 'colunas';
}
function monitorVisualAtual(){ return monitorVisualDaTv() || monitorVisualPadrao(); }
function monitorTemaFonte(tema){
  const t = MONITOR_TEMAS[tema]; if(!t || document.getElementById('pnt-fonte-'+tema)) return;
  const l = document.createElement('link'); l.id = 'pnt-fonte-'+tema; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family='+t.fonte+'&display=swap'; document.head.appendChild(l);
}
function monitorTemaHtml(tema){
  const t = MONITOR_TEMAS[tema];
  const topo = tema==='placar' ? '<div class="pnt-placa-topo"><span>Pedidos · Retirada</span><b class="pnt-hora"></b></div>' : '';
  return `<div class="pn-tv pn-tema pnt-${tema}" data-visual="${tema}">${topo}<div class="pnt-pub-topo" hidden></div>
    <div class="pnt-cena">
      <section class="pnt-col pnt-prep"><h3 class="pnt-tit">${h(t.prep)}</h3>${t.sub?`<small class="pnt-sub">${h(t.sub)}</small>`:''}<div class="pnt-lista" data-l="prep"></div></section>
      <section class="pnt-col pnt-pron"><span class="pnt-sol" aria-hidden="true"></span><span class="pnt-bolhas" aria-hidden="true">${'<i></i>'.repeat(6)}</span><h3 class="pnt-tit">${h(t.pron)}</h3><div class="pnt-lista" data-l="pron"></div><div class="pnt-ult" hidden><span class="pnt-ult-tit">Últimos que saíram</span><div class="pnt-ult-nomes"></div></div></section>
      <aside class="pnt-pub-col" hidden></aside>
    </div>
    <div class="pnt-faixa"><div class="pnt-corre"><div class="pnt-trilho"></div></div><div class="pnt-qr"><span>Fale com o<br>Commandah</span><div class="pnt-qr-img"></div></div></div>
    <div class="pn-fechada" hidden></div></div>`;
}
// Nome em plaquinhas (placar): até 10 letras, o resto é cortado.
function monitorTemaFlaps(nome){
  const s = [...String(nome).toUpperCase()].slice(0,10);
  return s.map((c,i)=>`<span class="pnt-flap" style="animation-delay:${(i*.07).toFixed(2)}s">${c===' '?'&nbsp;':h(c)}</span>`).join('');
}
/* 16/12 noite (dono, tela B do Configurar https://claude.ai/artifact/TfvHXeb1JD5QKeREPS7dwV): animação do pronto
   escolhida para qualquer visual (settings.monitorPedidos.animPronto, vazio = a do visual) e "Últimos que saíram"
   embaixo do Pronto (ultimos, ultimosQtd). opts.amostra: prévia do Configurar, com pedidos de exemplo, sem relógio,
   sem vídeo de tela acesa; opts.cfg devolve o rascunho em edição em vez das configurações salvas. */
const MONITOR_ANIMS = [['','Do visual'],['carimbo','Carimbo'],['vira','Letras que viram'],['liga','Neon acendendo'],['mergulho','Boia caindo'],['calma','Calma']];
function monitorTemaAnimClasse(tv, anim){
  MONITOR_ANIMS.forEach(([k])=>{ if(k) tv.classList.remove('pnt-anim-'+k); });
  if(MONITOR_ANIMS.some(x=>x[0]===anim) && anim) tv.classList.add('pnt-anim-'+anim);
}
/* 16/12 noite (dono: "como ficou os efeitos de quando sai do preparando para o pronto?"): o nome sai de onde estava em
   Preparando, atravessa a tela num arco e pousa no Pronto; só então entra a animação do pronto (carimbo etc.).
   Feito com uma cópia do nome (as cores e a letra do Pronto) movida por transform: leve até para Smart TV.
   Não voa com a animação Calma, com o Monitor calmo (vídeo passando) nem com "reduzir movimento" do aparelho. */
function monitorTemaPodeVoar(tv, cfg){
  if(cfg.animPronto==='calma' || tv.classList.contains('pn-calmo') || !tv.animate) return false;
  try{ if(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return false; }catch(e){}
  return true;
}
function monitorTemaVoo(tv, tvR, de, L, id, ordem){
  const alvo = L.pron.querySelector('[data-id="'+(window.CSS&&CSS.escape?CSS.escape(id):id)+'"]'); if(!alvo) return;
  const para = alvo.getBoundingClientRect();
  if(!de){ const c = L.prep.getBoundingClientRect(); de = { left:c.left+c.width*.15, top:c.top+c.height*.4, width:para.width, height:para.height }; }
  const st = getComputedStyle(alvo), copia = alvo.cloneNode(true);
  copia.classList.remove('pnt-novo'); copia.classList.add('pnt-voo'); copia.removeAttribute('data-id');
  ['fontFamily','fontSize','fontWeight','color','textTransform','letterSpacing','background','borderRadius','padding','boxShadow','textShadow','gap'].forEach(k=>{ copia.style[k] = st[k]; });
  Object.assign(copia.style, { left:(para.left-tvR.left)+'px', top:(para.top-tvR.top)+'px', width:para.width+'px', height:para.height+'px' });
  alvo.style.visibility = 'hidden'; tv.append(copia);
  const dx = de.left-para.left, dy = de.top-para.top, alto = tvR.height*.16;
  const anim = copia.animate([
    { transform:`translate(${dx}px,${dy}px) scale(.9)`, opacity:.2 },
    { transform:`translate(${dx*.5}px,${Math.min(dy,0)*.5-alto}px) scale(1.15)`, opacity:1, offset:.5 },
    { transform:'translate(0,0) scale(1)', opacity:1 }
  ], { duration:1100, delay:ordem*180, easing:'cubic-bezier(.45,0,.25,1)', fill:'both' });
  const pousar = ()=>{ copia.remove(); alvo.style.visibility = ''; void alvo.offsetWidth; alvo.classList.add('pnt-novo'); };
  anim.onfinish = pousar; anim.oncancel = pousar;
}
function criarMonitorTema(tv, tema, opts){
  opts = opts || {};
  const cfgDe = ()=>(opts.cfg ? opts.cfg() : state.settings.monitorPedidos) || {};
  const L = { prep:tv.querySelector('[data-l="prep"]'), pron:tv.querySelector('[data-l="pron"]') };
  const U = { box:tv.querySelector('.pnt-ult'), nomes:tv.querySelector('.pnt-ult-nomes') };
  let chave = '', parado = false, trava = null, vistos = null, chaveFaixa = '', trocaRecado = null;
  tv.classList.toggle('pnt-fraca', monitorTvFraca());
  monitorTemaFonte(tema);
  // Faixa: recados do estabelecimento (Configurar) e a propaganda do Commandah. Repetida duas vezes para a volta não ter emenda.
  const faixa = ()=>{
    const qr = tv.querySelector('.pnt-qr-img');
    if(qr && !qr.firstChild && window.QRCode){ try{ new QRCode(qr, { text:MONITOR_WHATS_COMMANDAH, width:240, height:240, colorDark:'#000000', colorLight:'#ffffff', correctLevel:QRCode.CorrectLevel.M }); }catch(e){ console.warn('[monitor] QR', e); } }
    const cfg = cfgDe();
    const recados = String(cfg.recados||'').split('\n').map(s=>s.trim()).filter(Boolean).slice(0,5);
    // 16/12 noite: anunciantes do espaço Rodapé (monitor-publicidade.js) entram no rodízio, entre os recados e a
    // propaganda do Commandah. Sem anunciante no ar, a faixa fica como antes.
    const pub = typeof monitorPubRecados==='function' ? monitorPubRecados() : [];
    const itens = [...recados.map(t=>({ k:t, html:h(t) })), ...pub, ...MONITOR_PROPAGANDA.map(t=>({ k:t, html:h(t) }))];
    const k = itens.map(x=>x.k).join('\n'); if(k===chaveFaixa) return; chaveFaixa = k; // refazer reinicia a troca dos recados
    // 16/12 (dono: "a escrita está bem grande e descentralizada"): em vez de correr, um recado por vez, parado e
    // centralizado, trocando a cada MONITOR_RECADO_MS (troca só por opacidade, leve para Smart TV).
    const trilho = tv.querySelector('.pnt-trilho');
    trilho.innerHTML = itens.map((t,i)=>`<span class="pnt-recado${t.k.startsWith('pub:')?' pnt-pub-rec':''}${i===0?' on':''}">${t.html}</span>`).join('');
    clearInterval(trocaRecado); let r = 0;
    if(itens.length>1) trocaRecado = setInterval(()=>{ const els = trilho.children; if(!els.length) return; els[r%els.length].classList.remove('on'); r++; els[r%els.length].classList.add('on'); }, MONITOR_RECADO_MS);
  };
  function sincronizar(d){
      const lista = d.lista||[], todosPr = lista.filter(o=>o.st==='pronto'), todosPrep = lista.filter(o=>o.st!=='pronto');
      // 16/12 (dono): com mais de 4 prontos os nomes passavam por cima dos "Últimos que saíram". Agora o Pronto
      // mostra no máximo cfg.prontosMax (padrão 4, Configurar); os mais antigos passam para os Últimos que saíram
      // (com os Últimos desligados, viram "+N pedidos").
      const ultLigado = cfgDe().ultimos!==false && !!U.box;
      const prMax = Math.min(6, Math.max(2, Number(cfgDe().prontosMax)||4));
      const prontos = todosPr.slice(0,prMax), prep = todosPrep.slice(0,7);
      // revisão do #670: o que não cabe vira "+N" em vez de sumir sem aviso
      const mais = n=>n>0 ? `<p class="pnt-mais">+ ${n} ${n===1?'pedido':'pedidos'}</p>` : '';
      const min = o=>Math.max(0, Math.floor((Date.now()-o.em)/60000));
      const k = JSON.stringify([todosPr.length, todosPrep.length, prontos.map(o=>o.id+o.nome), prep.map(o=>o.id+o.nome+o.st+(tema==='placar'?min(o):'')), (d.chamados||[]).slice(0,10).map(o=>o.id), cfgDe().ultimos, cfgDe().ultimosQtd, prMax]); if(k===chave) return; chave = k;
      const novos = vistos ? prontos.filter(o=>!vistos.has(o.id)).map(o=>o.id) : [];
      vistos = new Set(lista.filter(o=>o.st==='pronto').map(o=>o.id));
      const nome = o=>tema==='placar' ? `<span class="pnt-flaps">${monitorTemaFlaps(o.nome)}</span>` : `<span class="pnt-nome">${h(o.nome)}</span>`;
      // Revisão do #670 (adiado, resolvido 16/12): pedido que a cozinha ainda não começou fica na mesma coluna, mas com
      // a etiqueta "na fila" e mais apagado, para o cliente não achar que já está sendo feito.
      const lado = o=>o.st==='pendente' ? '<span class="pnt-lado pnt-fila-tag">na fila</span>' : (tema==='placar' ? `<span class="pnt-lado">${min(o)} min</span>` : '');
      L.prep.innerHTML = prep.map(o=>`<div class="pnt-item${o.st==='pendente'?' pnt-fila':''}" data-id="${h(o.id)}"><span class="pnt-ic" aria-hidden="true"><i></i><i></i><i></i></span>${nome(o)}${lado(o)}</div>`).join('')
        + mais(todosPrep.length-prep.length) || '<p class="pnt-vazio">Nenhum pedido agora</p>';
      // Onde cada nome estava em Preparando, antes de redesenhar: é dali que ele sai voando.
        const tvR = tv.getBoundingClientRect(), origem = {};
        L.prep.querySelectorAll('[data-id]').forEach(e=>{ origem[e.dataset.id] = e.getBoundingClientRect(); });
        const voa = novos.length && monitorTemaPodeVoar(tv, cfgDe());
        L.pron.innerHTML = prontos.map((o,i)=>`<div class="pnt-item${i===0?' pnt-topo':''}${novos.includes(o.id)&&!voa?' pnt-novo':''}" data-id="${h(o.id)}"><span class="pnt-ic" aria-hidden="true"></span>${nome(o)}${tema==='placar'?`<span class="pnt-lado">${i===0?'Agora':'Pronto'}</span>`:''}</div>`).join('')
        + (ultLigado ? '' : mais(todosPr.length-prontos.length)) || '<p class="pnt-vazio">Seu nome aparece aqui quando ficar pronto</p>';
      if(voa) novos.forEach((id,i)=>monitorTemaVoo(tv, tvR, origem[id], L, id, i));
      // Pronto novo segura a propaganda por MONITOR_FESTA_MS, como no visual de colunas.
      if(novos.length){ tv._festaAte = Date.now()+MONITOR_FESTA_MS; if(pub){ const o = prontos.find(x=>x.id===novos[0]); pub.pronto(o ? o.nome : ''); } }
      // Últimos que saíram: chamados das últimas horas que já não estão em Pronto.
      const cfg = cfgDe(), mostrar = cfg.ultimos!==false && U.box;
      if(U.box){
        const naTela = new Set(prontos.map(o=>o.id)), qtd = Math.min(4, Math.max(1, Number(cfg.ultimosQtd)||4)); // 16/12 (dono): no máximo 4
        const sobra = todosPr.slice(prontos.length), jaVai = new Set(sobra.map(o=>o.id));
        const ult = mostrar ? sobra.concat((d.chamados||[]).filter(o=>!naTela.has(o.id) && !jaVai.has(o.id))).slice(0, qtd) : [];
        U.box.hidden = !ult.length;
        U.nomes.innerHTML = ult.map(o=>`<span>${h(o.nome)}</span>`).join('');
      }
    }
  faixa();
  const pub = typeof criarMonitorPub==='function' ? criarMonitorPub(tv) : null;
  if(pub) pub.tick();
  monitorTemaAnimClasse(tv, cfgDe().animPronto||'');
  if(opts.amostra){
    // Prévia do Configurar: só a faixa, a hora e o sync com os pedidos de exemplo (quem chama manda).
    const hora0 = ()=>{ const b = tv.querySelector('.pnt-hora'); if(b){ const d = new Date(); b.textContent = String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); } };
    hora0();
    const apiA = { fundo(){}, recarregarFaixa(){ faixa(); if(pub) pub.tick(); monitorTemaAnimClasse(tv, cfgDe().animPronto||''); chave = ''; }, parar(){ parado = true; clearInterval(trocaRecado); if(pub) pub.parar(); } };
    apiA.sync = d=>sincronizar(d);
    return apiA;
  }
  // Igual aos outros visuais (t-tv-acesa, 11/12): vídeo mudo em repetição + Wake Lock para a TV não descansar.
  const video = document.createElement('video');
  video.className = 'pn-acordado'; video.muted = true; video.defaultMuted = true; video.loop = true; video.playsInline = true;
  video.setAttribute('muted',''); video.setAttribute('playsinline',''); video.setAttribute('aria-hidden','true');
  [['assets/midia/tela-acesa.mp4','video/mp4'],['assets/midia/tela-acesa.webm','video/webm']].forEach(([src,type])=>{ const f = document.createElement('source'); f.src = src; f.type = type; video.append(f); });
  tv.append(video);
  const acordar = ()=>{
    if(parado || document.hidden) return;
    if(video.paused && !tv._videoPassando){ const t = video.play(); if(t && t.catch) t.catch(()=>{}); }
    if(!trava && navigator.wakeLock && navigator.wakeLock.request){ trava = 'pedindo'; navigator.wakeLock.request('screen').then(t=>{ if(parado){ t.release().catch(()=>{}); trava = null; return; } trava = t; t.addEventListener('release',()=>{ trava = null; }); }).catch(()=>{ trava = null; }); }
  };
  ['keydown','pointerdown'].forEach(ev=>document.addEventListener(ev, acordar, { passive:true }));
  const hora = ()=>{ const b = tv.querySelector('.pnt-hora'); if(b){ const d = new Date(); b.textContent = String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); } };
  const relogio = setInterval(()=>{ acordar(); hora(); if(!parado){ faixa(); if(pub) pub.tick(); } if(!parado && currentUser){ const d = monitorPedidosLista(); api.sync(d); monitorPedidosFechada(tv, d); } }, 5000);
  acordar(); hora();
  const api = {
    fundo(){ tv.classList.toggle('pnt-fraca', monitorTvFraca()); }, // revisão do #670: troca em "Este aparelho" vale na hora
    recarregarFaixa(){ faixa(); if(pub) pub.tick(); },
    parar(){ parado = true; clearInterval(relogio); clearInterval(trocaRecado); if(pub) pub.parar(); ['keydown','pointerdown'].forEach(ev=>document.removeEventListener(ev, acordar)); if(trava && trava.release) trava.release().catch(()=>{}); video.pause(); video.remove(); },
    sync(d){ sincronizar(d); }
  };
  return api;
}
