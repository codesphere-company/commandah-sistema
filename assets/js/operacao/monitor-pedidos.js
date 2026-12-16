/* ============ MONITOR DE PEDIDOS ============
   02/12 (desenho aprovado pelo dono): TV para o cliente, ligada ao Monitor de Cozinha. Três colunas só com o nome
   (Na fila, Em preparo, Pronto) e, embaixo, os últimos chamados. "Iniciar preparo" faz o nome saltar para Em preparo;
   "Pronto" faz o nome explodir, ocupar a tela e cair nos últimos chamados. Fundo: Brasa, Piscina ou foto do
   estabelecimento (settings.monitorPedidos.fundo / fundoFoto). O Painel de Senhas continua à parte. A tela é montada uma vez e só recebe as mudanças
   (sync): refazer o HTML mataria as animações. */
let monitorPedidos = null;      // monitor montado na tela (só com a tela aberta)
let monitorFotoNova = null;     // foto escolhida na janela Configurar, ainda não salva
const MONITOR_ULTIMOS = 8;

function renderMonitorPedidos(){
  const el = document.getElementById('view-monitor-pedidos');
  if(!el.classList.contains('active')){ if(monitorPedidos){ monitorPedidos.parar(); monitorPedidos = null; el.innerHTML = ''; } return; }
  const cfg = state.settings.monitorPedidos||{};
  // 16/12 (dono): visual por TV, com padrão do estabelecimento (operacao/monitor-temas.js).
  const visual = monitorVisualAtual(), numero = visual==='numero', tvAtual = el.querySelector('.pn-tv');
  if(tvAtual && (tvAtual.dataset.visual||'colunas')!==visual){ if(monitorPedidos) monitorPedidos.parar(); monitorPedidos = null; el.innerHTML = ''; }
  if(monitorEhTema(visual) && (!monitorPedidos || !el.querySelector('.pn-tv'))){
    el.innerHTML = `<div class="pn-topo"><p class="sub">Para uma TV virada para o cliente. Os nomes mudam de coluna pelos botões do Monitor de Cozinha.</p><div><button class="op-btn" onclick="monitorVideoTestar()">▶ Testar</button> <button class="op-btn" onclick="telaCheiaMonitorPedidos()">⛶ Tela cheia</button> <button class="op-btn" onclick="openMonitorPedidosConfig()"><span class="b-ic" aria-hidden="true">${ICN.gear}</span> Configurar</button></div></div>`+monitorTemaHtml(visual);
    monitorPedidos = criarMonitorTema(el.querySelector('.pn-tv'), visual);
  }
  if(numero && (!monitorPedidos || !el.querySelector('.pn-tv'))){
    el.innerHTML = `<div class="pn-topo"><p class="sub">Para uma TV virada para o cliente. Os números mudam pelos botões do Monitor de Cozinha.</p><div><button class="op-btn" onclick="monitorVideoTestar()">▶ Testar</button> <button class="op-btn" onclick="telaCheiaMonitorPedidos()">⛶ Tela cheia</button> <button class="op-btn" onclick="openMonitorPedidosConfig()">Configurar</button></div></div>
      <div class="pn-tv pn-numero" data-visual="numero"><div class="pnn-cena"></div><div class="pn-fechada" hidden></div></div>`;
    monitorPedidos = criarMonitorNumero(el.querySelector('.pn-tv'));
  }
  if(!monitorPedidos || !el.querySelector('.pn-tv')){
    if(monitorPedidos) monitorPedidos.parar();
    el.innerHTML = `<div class="pn-topo"><p class="sub">Para uma TV virada para o cliente. Os nomes mudam de coluna pelos botões do Monitor de Cozinha.</p><div><button class="op-btn" onclick="monitorVideoTestar()">▶ Testar</button> <button class="op-btn" onclick="telaCheiaMonitorPedidos()">⛶ Tela cheia</button> <button class="op-btn" onclick="openMonitorPedidosConfig()"><span class="b-ic" aria-hidden="true">${ICN.gear}</span> Configurar</button></div></div>
      <div class="pn-tv"><canvas class="pn-bg"></canvas><img class="pn-foto" alt=""><div class="pn-veu"></div>
        <div class="pn-cena">
          <section class="pn-bloco pn-fila"><h3>Na fila <b>0</b></h3><div class="pn-lista" data-l="pendente"></div></section>
          <section class="pn-bloco pn-prep"><h3>Em preparo <b>0</b></h3><div class="pn-lista" data-l="preparo"></div></section>
          <section class="pn-bloco pn-pron"><h3>Pronto <b>0</b></h3><div class="pn-lista" data-l="pronto"></div></section>
          <section class="pn-bloco pn-ult"><h3>Últimos chamados</h3><div class="pn-lista" data-l="ult"></div></section>
        </div>
        <div class="pn-fechada" hidden></div>
        <div class="pn-escuro"></div><div class="pn-raios"></div><div class="pn-camada"></div><div class="pn-clarao"></div><canvas class="pn-fx"></canvas>
      </div>`;
    monitorPedidos = criarMonitorPedidos(el.querySelector('.pn-tv'));
  }
  monitorPedidos.fundo(cfg.fundo||'brasa', cfg.fundoFoto||'');
  if(monitorPedidos.recarregarFaixa) monitorPedidos.recarregarFaixa(); // recados novos salvos em Configurar
  el.querySelector('.pn-tv').classList.toggle('pn-calmo', monitorPedidosCalmo());
  const d = monitorPedidosLista();
  monitorPedidos.sync(d);
  monitorPedidosFechada(el.querySelector('.pn-tv'), d);
  monitorPromosCarregar();
}
/* 02/12 (pedido do dono): o Monitor fecha junto com a cozinha (Configurações › Horário da Cozinha). Fora do horário e
   sem pedido na fila ou em preparo, a TV mostra só o logo do estabelecimento e a próxima abertura ("Abre amanhã às
   11:00"), em cima do fundo. Pedido que ainda falta continua na tela até sair, como no Monitor de Cozinha. */
// 11/12 (dono): "seguir o Monitor da Cozinha": com a cozinha aberta e nenhum pedido esperando ou em preparo, passa as
// promoções com a faixa "Cozinha aberta", igual ao Monitor de Cozinha no Modo TV. Chegou pedido, as promoções saem.
// 11/12 noite (dono escolheu "igual à cozinha"): pronto não segura a propaganda. Com os prontos ficando 10 min na tela
// e pedido a cada poucos minutos, a propaganda quase nunca entrava. O nome que fica pronto ainda aparece com a
// animação (tv._festa) e fica MONITOR_FESTA_MS na tela antes de a propaganda voltar.
function monitorPedidosFechada(tv, d){
  if(!tv) return;
  const slides = monitorPromos && monitorPromos.slides || [];
  const fechada = !cozinhaAberta() && !(d.lista||[]).some(o=>o.st==='pendente'||o.st==='preparo');
  const festa = !!tv._festa || Date.now() < (tv._festaAte||0);
  const promoAberta = !fechada && cozinhaAberta() && !festa && !(d.lista||[]).some(o=>o.st==='pendente'||o.st==='preparo') && slides.length>0;
  tv.classList.toggle('pn-fechado', fechada || promoAberta);
  const box = tv.querySelector('.pn-fechada'); if(!box) return;
  box.hidden = !(fechada || promoAberta);
  if(promoAberta){
    const chave = monitorPromosChave(slides)+'#aberta';
    if(box.dataset.html!==chave || !box._promoTimer){ box.dataset.html = chave; monitorPromosMontar(box, slides, '', 'aberta'); }
    return;
  }
  if(!fechada){ monitorPromosParar(box); box.dataset.html = ''; return; }
  const prox = proximaAberturaCozinha();
  if(!slides.length){
    monitorPromosParar(box);
    const html = telaDescansoHtml(prox ? 'Abre '+prox : '');
    if(box.dataset.html!==html){ box.innerHTML = html; box.dataset.html = html; box.classList.remove('pn-promo','pnp-cheia'); }
    return;
  }
  const chave = monitorPromosChave(slides)+'#'+prox;
  if(box.dataset.html===chave && box._promoTimer) return;
  box.dataset.html = chave;
  monitorPromosMontar(box, slides, prox);
}
/* 10/12 (pedido do dono, prévia C aprovada): com a cozinha fechada a TV passa as promoções, uma imagem a cada 5 s, com a
   faixa "Cozinha fechada" embaixo. Depois da última, a faixa cresce até a tela toda por 15 s e volta a ser faixa.
   As imagens ficam no próprio site, em promocoes/<estabelecimento>/ (lista.json diz quais e os tempos): o dono manda as
   artes e elas entram por PR. Sem lista, a TV mostra o logo e a próxima abertura, como antes. O logo vai numa placa clara
   (logo escuro sumia no fundo preto). */
const MONITOR_FESTA_MS = 10000; // nome pronto fica 10 s na tela antes de a propaganda voltar
/* 13/12 (pedido do dono, visual B): os anúncios agora vêm do cadastro (Promoções e cupons › Na TV, gestao/promocoes-tv.js),
   com produto ou arte, dias e horário. A TV confere a lista a cada minuto (só a versão, poucos bytes) e baixa uma arte
   só quando ela muda. Sem cadastro ainda, vale o jeito antigo (promocoes/<estabelecimento>/lista.json). */
let monitorPromos = null; // { slides:[{k, src} | {k, p}], slide:ms, cheia:ms } ou { slides:[] }
let monitorPromosFonte = null, monitorPromosArquivo = null, monitorPromosRelogio = null;
const monitorPromosArtes = {}; // id do anúncio -> { img, src }
function monitorPromosChave(slides){ return (slides||[]).map(s=>s.k).join('|'); }
async function monitorPromosCarregar(){
  if(monitorPromos) return;
  monitorPromos = { slides:[] };
  const t = typeof storageApi==='object' && storageApi && storageApi.tenantId; if(!t) { monitorPromos = null; return; }
  if(!monitorVideoRelogio) monitorVideoRelogio = setInterval(monitorVideoTick, 15000);
  if(!monitorPromosRelogio) monitorPromosRelogio = setInterval(()=>{ monitorPromosAtualizar().catch(e=>console.warn('[monitor] promoções', e)); }, 60000);
  try{ await monitorPromosAtualizar(true); }catch(e){ console.warn('[monitor] promoções', e); }
}
// Depois de salvar no painel, a TV deste aparelho (se estiver aberta) relê na hora.
function monitorPromosRecarregar(){ if(!monitorPromos) return; monitorPromosFonte = null; monitorPromosAtualizar().catch(()=>{}); }
async function monitorPromosAtualizar(primeira){
  let cfg = monitorPromosFonte ? monitorPromosFonte.cfg : null;
  try{
    let versao = null;
    if(typeof storageApi.getVersions==='function'){ const v = await storageApi.getVersions([PROMO_TV_CHAVE]); versao = v && v[PROMO_TV_CHAVE]!=null ? v[PROMO_TV_CHAVE] : null; }
    if(!monitorPromosFonte || versao==null || versao!==monitorPromosFonte.versao){ cfg = await promoTvLer(); monitorPromosFonte = { cfg, versao }; }
  }catch(e){ if(primeira || !monitorPromosFonte) throw e; }
  let slides = [], slide = 5000, cheia = 15000;
  monitorVideos = cfg ? (cfg.anuncios||[]).filter(a=>a && a.tipo==='video' && a.arquivo) : [];
  monitorVideoPreparar();
  if(cfg){
    slide = Math.min(120, Math.max(2, Number(cfg.segundos)||5))*1000;
    for(const a of cfg.anuncios){
      if(!a || !a.ligado || !promoTvNoHorario(a)) continue;
      let src = '';
      if(a.tipo==='arte'){
        let c = monitorPromosArtes[a.id];
        if(!c || c.img!==a.img){ try{ c = { img:a.img, src: await promoTvLerArte(a.id) }; monitorPromosArtes[a.id] = c; }catch(e){ if(!c) continue; } }
        src = c.src;
      }
      const s = promoTvSlide(a, src); if(s) slides.push(s);
    }
  } else {
    if(!monitorPromosArquivo){
      monitorPromosArquivo = { slides:[] };
      try{
        const base = 'promocoes/'+encodeURIComponent(storageApi.tenantId)+'/';
        const r = await fetch(base+'lista.json', { cache:'no-cache' });
        if(r.ok){
          const j = await r.json(), seg = (v, d)=>{ const n = Number(v); return Number.isFinite(n) && n>=2 && n<=120 ? n*1000 : d; };
          monitorPromosArquivo = { slides:(Array.isArray(j.slides) ? j.slides : []).filter(s=>/^[\w.-]+\.(webp|jpe?g|png)$/i.test(String(s))).map(s=>({ k:'f:'+s, src:base+s })), slide:seg(j.segundosSlide, 5000), cheia:seg(j.segundosFechada, 15000) };
        }
      }catch(e){ /* sem lista: fica o logo */ }
    }
    ({ slides, slide = 5000, cheia = 15000 } = monitorPromosArquivo);
  }
  const mudou = !monitorPromos || monitorPromosChave(monitorPromos.slides)!==monitorPromosChave(slides) || monitorPromos.slide!==slide;
  monitorPromos = { slides, slide, cheia };
  if(mudou && (slides.length || !primeira)) monitorPromosRedesenhar();
}
/* 15/12/2026 (pedido do dono, visual A): propaganda em VÍDEO, tela cheia, a cada N minutos (Marketing › Na TV, tipo
   Vídeo). Toca por cima de tudo no Monitor de Pedidos e some no fim. Com "Esperar se tiver número sendo chamado",
   espera a festa do pronto acabar.
   16/12 (dono: "a TV trava ou recarrega" no navegador da Smart TV): antes o vídeo inteiro (44 MB) ia para a memória
   (blob) e mais uma cópia para o Cache Storage; a TV ficava sem memória. Agora o arquivo é baixado UMA vez, direto
   para o disco (Cache Storage, sem passar pela memória da página), assim que a TV abre; o sw.js entrega o vídeo aos
   pedaços (Range) num endereço do próprio site (propaganda-tv/...). Navegador sem service worker: toca aos pedaços
   direto da nuvem (link assinado). O caminho tem a versão, então trocar o vídeo baixa o novo e apaga o velho. */
let monitorVideos = [];
const monitorVideoUltimo = {}; // id do anúncio -> quando tocou (ou quando a TV abriu)
let monitorVideoTocando = false, monitorVideoRelogio = null;
const MONITOR_VIDEO_CACHE = 'commandah-propaganda-tv'; // o mesmo nome no sw.js
const monitorVideoBaixando = {}; // caminho -> Promise
function monitorVideoEndereco(caminho){ return new URL('propaganda-tv/'+encodeURIComponent(caminho), document.baseURI).href; }
function monitorVideoDisco(){ return !!(typeof caches==='object' && navigator.serviceWorker && navigator.serviceWorker.controller); }
// Já está no aparelho? Devolve o endereço local; senão null.
async function monitorVideoGuardado(caminho){
  if(!monitorVideoDisco()) return null;
  try{ const c = await caches.open(MONITOR_VIDEO_CACHE), r = await c.match(monitorVideoEndereco(caminho)); return r ? monitorVideoEndereco(caminho) : null; }catch(e){ return null; }
}
// Baixa para o disco (corpo em fluxo direto para o Cache Storage) e apaga os vídeos que saíram do cadastro.
function monitorVideoBaixar(caminho){
  if(!monitorVideoDisco()) return Promise.resolve(null);
  if(monitorVideoBaixando[caminho]) return monitorVideoBaixando[caminho];
  const p = (async ()=>{
    const c = await caches.open(MONITOR_VIDEO_CACHE), chave = monitorVideoEndereco(caminho);
    const atuais = monitorVideos.map(v=>monitorVideoEndereco(v.arquivo));
    for(const k of await c.keys()) if(!atuais.includes(k.url)) await c.delete(k).catch(()=>{});
    if(await c.match(chave)) return chave;
    const { data, error } = await supabaseClient.storage.from(PROMO_TV_VIDEO_BUCKET).createSignedUrl(caminho, 3600);
    if(error || !data || !data.signedUrl) throw error || new Error('sem acesso ao vídeo na nuvem');
    const r = await fetch(data.signedUrl);
    if(!r.ok || !r.body) throw new Error('download '+r.status);
    const cab = { 'Content-Type': r.headers.get('Content-Type')||'video/mp4' }, tam = r.headers.get('Content-Length'); if(tam) cab['Content-Length'] = tam;
    await c.put(chave, new Response(r.body, { headers:cab }));
    return chave;
  })().catch(e=>{ console.warn('[monitor] vídeo para o aparelho', e); return null; }).finally(()=>{ delete monitorVideoBaixando[caminho]; });
  monitorVideoBaixando[caminho] = p; return p;
}
// Chamado quando a lista de anúncios é lida: deixa os vídeos ligados no aparelho antes da hora de tocar.
function monitorVideoPreparar(){ if(monitorVideoTocando) return; monitorVideos.filter(a=>a.ligado).forEach(a=>{ monitorVideoGuardado(a.arquivo).then(ja=>{ if(!ja) monitorVideoBaixar(a.arquivo); }); }); }
function monitorVideoTick(){
  const el = document.getElementById('view-monitor-pedidos'), tv = el && el.classList.contains('active') && el.querySelector('.pn-tv');
  if(!tv || monitorVideoTocando || !monitorVideos.length) return;
  const agora = Date.now();
  for(const a of monitorVideos){
    if(!a.ligado || !promoTvNoHorario(a)) continue;
    if(monitorVideoUltimo[a.id]==null){ monitorVideoUltimo[a.id] = agora; continue; } // primeira vez: espera o intervalo
    if(agora - monitorVideoUltimo[a.id] < (Number(a.cada)||10)*60000) continue;
    if(a.pular!==false && (tv._festa || agora < (tv._festaAte||0))) return; // número sendo chamado: tenta de novo daqui a pouco
    monitorVideoTocar(tv, a); return;
  }
}
// 15/12 (dono): botão "Testar vídeo" no topo do Monitor: toca agora o primeiro vídeo ligado, fora do horário também.
async function monitorVideoTestar(){
  const tv = document.querySelector('#view-monitor-pedidos .pn-tv'); if(!tv) return;
  if(monitorVideoTocando){ toast('O vídeo já está passando.'); return; }
  if(!monitorPromos) await monitorPromosCarregar(); else await monitorPromosAtualizar().catch(()=>{});
  const a = monitorVideos.find(v=>v.ligado) || monitorVideos[0];
  if(!a){ toast('Nenhum vídeo cadastrado. Cadastre em Marketing › Promoções e cupons › Na TV.'); return; }
  toast('Carregando o vídeo "'+(a.nome||'')+'"…');
  monitorVideoTocar(tv, a, true);
}
/* 15/12 noite (dono: "trava o monitor porém não roda o vídeo"): no aparelho que não conseguia tocar, a tela preta
   ficava por cima até 10 min. Agora a camada fica invisível até o vídeo começar de verdade ('playing'); sem começar em
   20 s, sai e o monitor segue. Se o arquivo guardado no aparelho falhar, tenta uma vez tocar direto da nuvem (link
   assinado de 1 h, o navegador vai baixando aos poucos). */
const MONITOR_VIDEO_ESPERA = 20000;
/* 16/12/2026 (dono escolheu o modelo C da lateral, maquete https://claude.ai/artifact/UejApnza8hRX9r1p1GjTQJ;
   trocou a faixa de baixo do #663, que ficava por cima do vídeo; coluna estreitada para 24% a pedido dele): durante a propaganda, o monitor vira uma COLUNA na
   direita e o vídeo fica à esquerda, inteiro, sem nada por cima. Em cima da coluna, o quadro amarelo "Pode retirar"
   com o último pronto; embaixo, os outros prontos (até 5). Ficou pronto durante o vídeo: o quadro troca e dá um salto.
   A coluna entra cheia (parece o monitor) e encolhe; no fim, cresce até cobrir a TV e o monitor volta. Só largura,
   opacidade e transform (leve para Smart TV). Confere os prontos a cada 2 s. */
function monitorVideoFaixa(box){
  box.classList.add('pnv-com-coluna');
  const f = document.createElement('div'); f.className = 'pnv-coluna pnv-cheia';
  f.innerHTML = '<div class="pnv-conteudo"><div class="pnv-quadro"><span>Pode retirar</span><b></b></div><div class="pnv-titulo">Também prontos</div><div class="pnv-outros"></div></div>';
  box.appendChild(f);
  let chave = '', vistos = null, fechando = false, relogio = null;
  const quadro = f.querySelector('.pnv-quadro'), nome = quadro.querySelector('b'), outros = f.querySelector('.pnv-outros'), titulo = f.querySelector('.pnv-titulo');
  const prontos = ()=>{ try{ return (monitorPedidosLista().lista||[]).filter(o=>o.st==='pronto'); }catch(e){ console.warn('[monitor] coluna do vídeo', e); return null; } }; // erro: mantém a última lista
  // 16/12 (dono): nome que não cabe passa dentro do próprio card (vai até o fim, para, volta). Web Animations só no
  // texto (transform); mede depois de entrar na TV (as medidas cqw só valem com a coluna na tela).
  let medir = null;
  const passar = ()=>{
    const calmo = monitorPedidosCalmo(); // revisão do #670: a animação "Calma" também para o nome que passa
    f.querySelectorAll('.pnv-texto').forEach(t=>{
      if(t._an){ t._an.cancel(); t._an = null; }
      const caixa = t.parentNode, cs = getComputedStyle(caixa);
      const d = Math.ceil(t.offsetWidth - (caixa.clientWidth - (parseFloat(cs.paddingLeft)||0) - (parseFloat(cs.paddingRight)||0)));
      caixa.classList.toggle('pnv-passa', d>2);
      if(d<=2 || calmo || !t.animate) return;
      t._an = t.animate([{ transform:'translateX(0)' },{ transform:'translateX(0)', offset:.2 },{ transform:'translateX('+(-d)+'px)', offset:.8 },{ transform:'translateX('+(-d)+'px)' }],
        { duration:Math.max(3500, d*45), iterations:Infinity, direction:'alternate', easing:'ease-in-out' });
    });
  };
  const conferir = ()=>{
    const l = prontos(); if(!l) return; const k = l.map(o=>o.id+'\u0001'+o.nome).join('|'); if(k===chave) return; chave = k;
    const topo = l[0];
    if(!topo){ quadro.classList.add('pnv-vazio'); nome.innerHTML = '<span class="pnv-texto">Seu nome aparece aqui</span>'; }
    else {
      const grande = monitorNumeroRotulo(topo.nome).grande;
      quadro.classList.remove('pnv-vazio'); nome.innerHTML = `<span class="pnv-texto">${h(grande)}</span>`;
      quadro.classList.toggle('pnv-longo', grande.length > 6);
      if(vistos && !vistos.has(topo.id) && !fechando){ /* só quando ENTRA um pronto novo (o do topo sair não conta) */ quadro.classList.remove('pnv-salta'); void quadro.offsetWidth; quadro.classList.add('pnv-salta'); }
    }
    vistos = new Set(l.map(o=>o.id));
    const resto = l.slice(1, 6);
    titulo.style.visibility = resto.length ? '' : 'hidden';
    outros.innerHTML = resto.map(o=>`<span class="pnv-item"><span class="pnv-janela"><span class="pnv-texto">${h(o.nome)}</span></span></span>`).join('');
    clearTimeout(medir); medir = setTimeout(passar, 60);
  };
  conferir(); relogio = setInterval(conferir, 2000);
  return {
    abrir(){ requestAnimationFrame(()=>requestAnimationFrame(()=>f.classList.remove('pnv-cheia'))); },
    fechar(){ fechando = true; clearInterval(relogio); clearTimeout(medir); f.classList.add('pnv-cheia'); return new Promise(r=>setTimeout(r, 900)); },
    parar(){ fechando = true; clearInterval(relogio); clearTimeout(medir); f.querySelectorAll('.pnv-texto').forEach(t=>{ if(t._an) t._an.cancel(); }); }
  };
}
/* 16/12 (Smart TV trava): TV costuma ter UM decodificador de vídeo. Enquanto a propaganda passa, o vídeo "tela acesa"
   (t-tv-acesa) solta o dele (sem fontes + load) e o canvas do monitor para de desenhar por baixo (tv._videoPassando).
   No fim, as fontes voltam e o relógio de 5 s manda tocar de novo. */
function monitorAcordadoSoltar(tv){
  tv.querySelectorAll('video.pn-acordado').forEach(v=>{ try{ v.pause(); if(!v._fontes){ v._fontes = [...v.children]; v._fontes.forEach(f=>f.remove()); v.load(); } }catch(e){} });
}
function monitorAcordadoVoltar(tv){
  tv.querySelectorAll('video.pn-acordado').forEach(v=>{ try{ if(v._fontes){ v.append(...v._fontes); v._fontes = null; v.load(); } }catch(e){} });
}
async function monitorVideoTocar(tv, a, teste){
  monitorVideoTocando = true; monitorVideoUltimo[a.id] = Date.now();
  let box = null, trava = null, acabou = false, faixa = null;
  const limpar = ()=>{ clearTimeout(trava); if(faixa){ faixa.parar(); faixa = null; } if(box){ const v = box.querySelector('video'); if(v){ try{ v.pause(); v.removeAttribute('src'); v.load(); }catch(e){} } box.remove(); box = null; } };
  const fim = (motivo)=>{
    if(acabou) return; acabou = true; limpar();
    tv._videoPassando = false; monitorAcordadoVoltar(tv);
    monitorVideoTocando = false; monitorVideoUltimo[a.id] = Date.now();
    if(motivo){ console.warn('[monitor] vídeo:', motivo); if(teste) toast('O vídeo não tocou neste aparelho ('+motivo+').'); }
  };
  // Fim do vídeo: a coluna cresce até cobrir a TV, a camada some devagar e o monitor volta.
  const encerrar = async ()=>{ if(acabou) return; clearTimeout(trava); try{ if(faixa) await faixa.fechar(); if(box){ box.classList.add('pn-video-saindo'); await new Promise(r=>setTimeout(r, 450)); } }catch(e){} fim(); };
  const tentar = (src)=>new Promise(ok=>{
    box = document.createElement('div'); box.className = 'pn-video pn-video-carregando';
    const v = document.createElement('video'); v.playsInline = true; v.setAttribute('playsinline',''); v.preload = 'auto'; v.muted = a.som===false;
    let comecou = false;
    v.addEventListener('playing', ()=>{ if(comecou) return; comecou = true; clearTimeout(trava); box.classList.remove('pn-video-carregando'); if(faixa) faixa.abrir();
      trava = setTimeout(()=>fim(), Math.max(60, (Number(v.duration)||300)+30)*1000); ok(true); });
    v.addEventListener('ended', ()=>encerrar());
    v.addEventListener('error', ()=>{ if(!comecou) ok(false); else fim('erro no meio do vídeo'); });
    v.src = src; box.appendChild(v); faixa = monitorVideoFaixa(box); tv.appendChild(box);
    clearTimeout(trava); trava = setTimeout(()=>{ if(!comecou) ok(false); }, MONITOR_VIDEO_ESPERA);
    const p = v.play(); if(p && p.catch) p.catch(()=>{ v.muted = true; const q = v.play(); if(q && q.catch) q.catch(()=>{}); }); // sem toque na tela: toca mudo
  });
  try{
    tv._videoPassando = true; monitorAcordadoSoltar(tv);
    let foi = false;
    const local = await monitorVideoGuardado(a.arquivo);
    if(!tv.isConnected) return fim();
    if(local){ foi = await tentar(local); if(!foi) limpar(); }
    if(!foi && !acabou){
      const { data, error } = await supabaseClient.storage.from(PROMO_TV_VIDEO_BUCKET).createSignedUrl(a.arquivo, 3600);
      if(error || !data || !data.signedUrl) return fim('sem acesso ao vídeo na nuvem');
      if(!tv.isConnected) return fim();
      foi = await tentar(data.signedUrl);
      if(!foi) return fim('o navegador da TV não conseguiu tocar o MP4');
    }
  }catch(e){ fim(e && e.message ? e.message : 'falha ao carregar'); }
}
function monitorPromosRedesenhar(){
  const tv = document.querySelector('#view-monitor-pedidos .pn-tv');
  if(tv) monitorPedidosFechada(tv, monitorPedidosLista());
  if(typeof activeView!=='undefined' && activeView==='cozinha') renderCozinha();
}
function monitorPromosParar(box){ if(box && box._promoTimer){ clearTimeout(box._promoTimer); box._promoTimer = null; } }
function monitorPromosPlacaHtml(){
  const s = state.settings||{}, logo = s.brandLogo || s.brandLogoDark || '';
  return logo ? `<span class="pnp-placa"><img src="${h(logo)}" alt=""></span>` : `<span class="pnp-placa">${ICN.brandmark(undefined,undefined,140)}</span>`;
}
// Um anúncio na tela: arte (imagem inteira sobre o fundo borrado) ou produto (foto à esquerda, nome e preço à direita).
function monitorPromosSlideHtml(s, on){
  const cl = on ? ' on' : '';
  if(!s.p) return `<div class="pnp-slide${cl}"><div class="pnp-fundo" style="background-image:url('${h(s.src)}')"></div><img src="${h(s.src)}" alt="Promoção"></div>`;
  const p = s.p;
  return `<div class="pnp-slide pnp-prod${p.foto?'':' pnp-sem-foto'}${cl}">${p.foto?`<div class="pnp-fundo" style="background-image:url('${h(p.foto)}')"></div><div class="pnp-prod-foto"><img src="${h(p.foto)}" alt=""></div>`:''}
    <div class="pnp-prod-tx">${p.frase?`<span class="pnp-frase">${h(p.frase)}</span>`:''}<b class="pnp-nome">${h(p.nome)}</b>${p.antigo?`<s class="pnp-antigo">${fmt(p.antigo)}</s>`:''}<span class="pnp-preco">${fmt(p.preco)}</span></div></div>`;
}
// modo 'aberta' (10/12 noite, dono): cozinha aberta e sem pedido na tela = propaganda dos pratos, faixa "Cozinha aberta",
// sem a fase de tela cheia.
function monitorPromosMontar(box, slides, prox, modo){
  monitorPromosParar(box);
  const aberta = modo==='aberta';
  box.classList.add('pn-promo'); box.classList.remove('pnp-cheia');
  box.innerHTML = `<div class="pnp-slides">${slides.map(s=>monitorPromosSlideHtml(s, false)).join('')}</div>
    <div class="pnp-aviso">${monitorPromosPlacaHtml()}${aberta ? '<div class="pnp-tx">Cozinha aberta<small>Peça pelo garçom ou no caixa</small></div><span class="pnp-pilula">Peça já</span>'
      : `<div class="pnp-tx">Cozinha fechada<small>Confira as nossas promoções</small></div>${prox ? `<span class="pnp-pilula">Abre ${h(prox)}</span>` : ''}`}</div>`;
  const els = [...box.querySelectorAll('.pnp-slide')];
  let k = -1;
  const passo = ()=>{
    if(!box.isConnected || box.hidden){ box._promoTimer = null; return; }
    k = (k+1) % (els.length + (aberta ? 0 : 1));
    const cheia = !aberta && k===els.length;
    els.forEach((el, i)=>el.classList.toggle('on', i===k));
    box.classList.toggle('pnp-cheia', cheia);
    box._promoTimer = setTimeout(passo, cheia ? monitorPromos.cheia : monitorPromos.slide);
  };
  passo();
}
// O que o monitor mostra agora: só pedidos com item da estação Cozinha (02/12, pedido do dono; Churrasqueira e Bar ficam de
// fora); pronto fica pelo tempo de permanência. Pedido misto: com tudo da cozinha pronto, o cliente já é chamado.
function monitorPedidosLista(){
  const cfg = state.settings.monitorPedidos||{}, corte = Date.now()-(Number(cfg.minutes)||10)*60000;
  const daCozinha = o=>(o.items||[]).filter(i=>!i.canceled && itemStation(i)==='cozinha');
  const misto = o=>(o.items||[]).some(i=>!i.canceled && itemStation(i)!=='cozinha');
  const etapa = o=>(o.status==='pendente'||o.status==='preparo') && misto(o) && daCozinha(o).every(i=>i.ready) ? 'pronto' : o.status;
  const quando = o=>{ const t = misto(o) ? daCozinha(o).map(i=>new Date(i.readyAt||0).getTime()) : []; return Math.max(...t, 0) || new Date(kitchenReadyAt(o)).getTime(); };
  const vivo = o=>daCozinha(o).length>0;
  const lista = state.orders.filter(o=>vivo(o) && (etapa(o)==='pronto' ? quando(o)>=corte
    : (o.status==='pendente'||o.status==='preparo') && daCozinha(o).some(i=>!i.ready)));
  const chamados = state.orders.filter(o=>vivo(o) && (etapa(o)==='pronto'||o.status==='entregue') && (etapa(o)!==o.status || (o.statusHistory||[]).some(x=>x.to==='pronto')) && quando(o)>=Date.now()-3*3600000)
    .sort((a,b)=>quando(b)-quando(a)).slice(0,MONITOR_ULTIMOS);
  const simples = o=>({ id:o.id, nome:String(o.who||'').trim()||'Cliente', st:etapa(o), em:etapa(o)==='pronto'?-quando(o):new Date(o.createdAt).getTime() });
  return { lista:lista.map(simples).sort((a,b)=>a.em-b.em), chamados:chamados.map(simples) };
}

/* 15/12 (dono, visual B do Monitor): "Número grande". O último pronto ocupa a TV ("Pode retirar 128") e, embaixo,
   uma faixa com os que estão preparando e os outros prontos. Venda por Ficha (nome "Ficha 128") mostra só o número.
   Sem animação pesada: só troca o HTML quando a lista muda. Configurar › Visual da TV. */
function monitorNumeroRotulo(nome){
  const m = /^Ficha (\d+)$/.exec(String(nome||'').trim());
  return m ? { grande:m[1], tipo:'Ficha' } : { grande:String(nome||'Cliente'), tipo:'' };
}
function criarMonitorNumero(tv){
  const cena = tv.querySelector('.pnn-cena'); let chave = '', parado = false, trava = null;
  // Igual às colunas (t-tv-acesa, 11/12): vídeo mudo de 2 s em repetição + Wake Lock para a TV não descansar, e o
  // relógio de 5 s tira o pronto que passou do tempo e liga a tela de fechado/anúncios.
  const video = document.createElement('video');
  video.className = 'pn-acordado'; video.muted = true; video.defaultMuted = true; video.loop = true; video.playsInline = true;
  video.setAttribute('muted',''); video.setAttribute('playsinline',''); video.setAttribute('aria-hidden','true');
  [['assets/midia/tela-acesa.mp4','video/mp4'],['assets/midia/tela-acesa.webm','video/webm']].forEach(([src,type])=>{ const f = document.createElement('source'); f.src = src; f.type = type; video.append(f); });
  tv.append(video);
  const acordar = ()=>{
    if(parado || document.hidden) return;
    if(video.paused){ const t = video.play(); if(t && t.catch) t.catch(()=>{}); }
    if(!trava && navigator.wakeLock && navigator.wakeLock.request){ trava = 'pedindo'; navigator.wakeLock.request('screen').then(t=>{ trava = t; t.addEventListener('release',()=>{ trava = null; }); }).catch(()=>{ trava = null; }); }
  };
  ['keydown','pointerdown'].forEach(ev=>document.addEventListener(ev, acordar, { passive:true }));
  const relogio = setInterval(()=>{ acordar(); if(!parado && currentUser){ const d = monitorPedidosLista(); api.sync(d); monitorPedidosFechada(tv, d); } }, 5000);
  acordar();
  const api = {
    parar(){ parado = true; clearInterval(relogio); ['keydown','pointerdown'].forEach(ev=>document.removeEventListener(ev, acordar)); if(trava && trava.release) trava.release().catch(()=>{}); },
    fundo(){},
    sync(d){
      const lista = d.lista||[], prontos = lista.filter(o=>o.st==='pronto'), prep = lista.filter(o=>o.st!=='pronto');
      const k = JSON.stringify([prontos.map(o=>o.id+o.nome), prep.map(o=>o.id+o.nome)]); if(k===chave) return; chave = k;
      const topo = prontos[0], r = topo ? monitorNumeroRotulo(topo.nome) : null;
      const curto = o=>{ const x = monitorNumeroRotulo(o.nome); return `<b>${h(x.grande)}</b>`; };
      cena.innerHTML = (topo
        ? `<div class="pnn-chamado"><p>Pode retirar</p><div class="pnn-num${r.grande.length>6?' pnn-nome':''}">${h(r.grande)}</div>${r.tipo?`<p>${h(r.tipo)} · retire no balcão</p>`:''}</div>`
        : `<div class="pnn-chamado pnn-vazio"><p>Seu número aparece aqui quando o pedido ficar pronto</p></div>`)
        + `<div class="pnn-faixa"><span class="pnn-prep">Preparando</span>${prep.slice(0,8).map(curto).join('')||'<small>—</small>'}<span class="pnn-outros">${prontos.length>1?'Prontos: '+prontos.slice(1,5).map(o=>h(monitorNumeroRotulo(o.nome).grande)).join(' · '):''}</span></div>`;
      if(topo){ const n = cena.querySelector('.pnn-chamado'); n.classList.add('pnn-entra'); }
    }
  };
  return api;
}
/* Lote 4 do design system (03/12): versão calma. Configurar › Animação "Calma", ou o aparelho pedindo menos movimento
   (prefers-reduced-motion). O nome pronto aparece e some devagar, sem clarão, raios, tremor nem partículas; fundo parado. */
function monitorPedidosCalmo(){
  if((state.settings.monitorPedidos||{}).animacao==='calma') return true;
  try{ return matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){ return false; }
}
/* t-monitor-tv (11/12, pedido do dono): o navegador da TV travava na animação. O dono quer a animação completa,
   só mais leve de desenhar: confete e brasas por imagem pronta (drawImage) em vez de desenhar círculo a círculo,
   brilho do fundo por imagem pronta em vez de 6 gradientes na tela toda, confete em até 1280 px de largura,
   tela do confete sem limpar quando está vazia, ondas por transform (antes mexiam em largura e altura = refaz o
   layout a cada quadro) e raios com transform (o "rotate" sozinho não existe em navegador de TV antigo).
   Configurar › Animação "Leve" continua como opção para aparelho muito fraco (só por escolha, nunca sozinha). */
/* 16/12 (dono: "otimizar para colocar em qualquer TV"): aparelho fraco. Vale por aparelho (localStorage), escolhido em
   Configurar › Este aparelho; no automático, navegador de Smart TV (Tizen, webOS, VIDAA, Fire TV, Android TV...) ou
   com até 2 GB de memória. A festa do pronto continua completa; muda o que pesa sem aparecer: fundo parado (desenhado
   uma vez, não 30 vezes por segundo) e confete desenhado em meia resolução. */
const MONITOR_APARELHO_CHAVE = 'commandah:monitorAparelho';
function monitorAparelhoEscolha(){ try{ const v = localStorage.getItem(MONITOR_APARELHO_CHAVE); return v==='fraca'||v==='forte' ? v : 'auto'; }catch(e){ return 'auto'; } }
function monitorTvFraca(){
  const e = monitorAparelhoEscolha(); if(e!=='auto') return e==='fraca';
  const ua = navigator.userAgent||'';
  if(/Tizen|Web0S|webOS|NetCast|SmartTV|SMART-TV|HbbTV|BRAVIA|VIDAA|Hisense|AFT[A-Z]|Android TV|GoogleTV|CrKey|Roku|Viera|PhilipsTV|TPM\d|NETTV/i.test(ua)) return true;
  return typeof navigator.deviceMemory==='number' && navigator.deviceMemory<=2;
}
function monitorPedidosLeve(){ return !monitorPedidosCalmo() && (state.settings.monitorPedidos||{}).animacao==='leve'; }
function criarMonitorPedidos(tv){
  const $ = s=>tv.querySelector(s), cena = $('.pn-cena'), camada = $('.pn-camada'), esc = $('.pn-escuro'), raios = $('.pn-raios');
  const ST = ['pendente','preparo','pronto'], L = {}; [...ST,'ult'].forEach(s=>L[s] = $(`[data-l="${s}"]`));
  const rnd = (a,b)=>a+Math.random()*(b-a), espera = ms=>new Promise(r=>setTimeout(r,ms)), lerp = (a,b,t)=>a+(b-a)*t;
  // t-monitor-tv: tamanho guardado (o ResizeObserver atualiza). Ler clientWidth a cada quadro, com animação rodando,
  // obrigava o navegador a refazer o layout da tela toda a cada leitura (o maior gasto medido na explosão).
  let tam = { w:tv.clientWidth, h:tv.clientHeight };
  const TV = ()=>tam, un = ()=>tam.w/1400;
  const rect = e=>{ const a = tv.getBoundingClientRect(), b = e.getBoundingClientRect(); return { x:b.left-a.left, y:b.top-a.top, w:b.width, h:b.height, cx:b.left-a.left+b.width/2, cy:b.top-a.top+b.height/2 }; };
  // Navegador antigo (TV) não tem Animation.finished: espera o onfinish, com limite, para a fila nunca parar.
  const fim = an=>{ if(!an) return Promise.resolve(); if(an.finished && typeof an.finished.then==='function') return an.finished.catch(()=>{});
    return new Promise(r=>{ an.onfinish = r; an.oncancel = r; setTimeout(r, 4000); }); };
  let leve = monitorPedidosLeve(), calmoAqui = monitorPedidosCalmo(), contaPart = 0; // guardados: matchMedia a cada quadro custava
  let fraca = monitorTvFraca();
  const conferirLeve = ()=>{ leve = monitorPedidosLeve(); calmoAqui = monitorPedidosCalmo(); fraca = monitorTvFraca(); tv.classList.toggle('pn-leve', leve); }; conferirLeve();
  // Imagens prontas: um círculo por cor, desenhado uma vez e carimbado com drawImage (bem mais barato que arc()+fill()).
  const sprites = new Map();
  function bola(c){ let s = sprites.get(c); if(!s){ s = document.createElement('canvas'); s.width = s.height = 32; const x = s.getContext('2d'); x.fillStyle = c; x.beginPath(); x.arc(16,16,16,0,7); x.fill(); sprites.set(c,s); } return s; }
  let brilho = null;
  function brilhoFundo(){ if(!brilho){ brilho = document.createElement('canvas'); brilho.width = brilho.height = 128; const x = brilho.getContext('2d'), q = x.createRadialGradient(64,64,0,64,64,64);
    q.addColorStop(0,'rgba(255,122,20,.42)'); q.addColorStop(1,'rgba(255,80,0,0)'); x.fillStyle = q; x.fillRect(0,0,128,128); } return brilho; }
  const pedidos = new Map(); let fila = [], explodindo = false, parado = false, primeira = true, tema = '', foto = '';

  /* ---------- partículas ---------- */
  const fx = $('.pn-fx'), fc = fx.getContext('2d'); let P = [];
  function part(o){ if(leve && (P.length>=300 || ++contaPart%4)) return; P.push({ x:0,y:0,vx:0,vy:0,g:0,a:.985,r:4,v:1,d:.02,c:'#fff',q:false,rot:0,vr:0,add:false, ...o }); const teto = fraca ? 600 : 1200; if(P.length>teto) P.splice(0, P.length-teto); }
  function estouro(x, y, q, o={}){
    const u = un(), cs = o.c||['#FFF3C4','#FFD166','#FF9F1C','#FF5A1F','#A3D139'];
    for(let i=0;i<q;i++){ const an = rnd(o.a0??0,o.a1??6.283), f = rnd(o.f0??3,o.f1??22)*u;
      part({ x, y, vx:Math.cos(an)*f, vy:Math.sin(an)*f, g:(o.g??.28)*u, a:.972, r:rnd(o.r0??3,o.r1??9)*u, d:rnd(.008,.022), c:cs[i%cs.length], q:o.add?false:i%3===0, vr:rnd(-.3,.3), add:!!o.add }); }
  }
  function poeira(x, y, w){
    const u = un();
    for(let i=0;i<34;i++){ const l = i%2?1:-1; part({ x:x+l*rnd(0,w/2), y, vx:l*rnd(1,9)*u, vy:rnd(-3.5,-.2)*u, a:.93, r:rnd(5,14)*u, d:rnd(.03,.05), c:'rgba(241,227,207,.45)' }); }
    estouro(x, y, 26, { a0:3.3, a1:6.1, f0:4, f1:15, r0:2, r1:5 });
  }

  /* ---------- fundo vivo (resolução limitada: TV box é fraca) ---------- */
  const bg = $('.pn-bg'), bc = bg.getContext('2d'); let B = [];
  function fundo(t){
    const w = bg.width, hh = bg.height, u = w/1400;
    const g = bc.createLinearGradient(0,0,0,hh);
    if(tema==='piscina'){
      g.addColorStop(0,'#0FA3D9'); g.addColorStop(1,'#063C78'); bc.fillStyle = g; bc.fillRect(0,0,w,hh);
      bc.lineWidth = 2.4*u;
      for(let k=0;k<11;k++){ bc.strokeStyle = `rgba(210,246,255,${.10+.05*Math.sin(t/900+k)})`; bc.beginPath();
        for(let x=0;x<=w;x+=24*u){ const y = hh*(k/10)+Math.sin(x/(95*u)+t/1100+k*1.7)*22*u+Math.sin(x/(41*u)-t/800+k)*10*u; x?bc.lineTo(x,y):bc.moveTo(x,y); } bc.stroke(); }
      B.forEach(b=>{ b.y -= .0022*b.s; if(b.y<-.03){ b.y = 1.03; b.x = Math.random(); }
        const x = b.x*w+Math.sin(t/700+b.f)*14*u, y = b.y*hh, r = (4+9*b.s)*u;
        bc.strokeStyle = 'rgba(255,255,255,.4)'; bc.lineWidth = 1.6*u; bc.beginPath(); bc.arc(x,y,r,0,7); bc.stroke(); });
      return;
    }
    g.addColorStop(0,'#1A0B07'); g.addColorStop(.55,'#4A1608'); g.addColorStop(1,'#B93A08'); bc.fillStyle = g; bc.fillRect(0,0,w,hh);
    bc.globalCompositeOperation = 'lighter';
    const gl = brilhoFundo();
    for(let k=0;k<6;k++){ const x = w*(.5+.5*Math.sin(t/2600+k*1.9)), y = hh*(1.02+.05*Math.sin(t/900+k)), r = hh*(.42+.09*Math.sin(t/700+k*2));
      bc.drawImage(gl, x-r, y-r, r*2, r*2); }
    B.forEach(b=>{ b.y -= .0052*b.s; if(b.y<-.03){ b.y = 1.03; b.x = Math.random(); }
      const x = b.x*w+Math.sin(t/600+b.f)*26*u*b.s, y = b.y*hh, r = (1.6+3*b.s)*u, al = Math.max(0,Math.min(1,b.y*1.25))*(.55+.45*Math.sin(t/130+b.f));
      if(!b.halo){ const n = Math.round(b.s*4)/4; b.halo = bola(`rgb(255,${120+90*n|0},50)`); b.miolo = bola(`rgb(255,${170+70*n|0},110)`); } // 5 tons, como antes
      const rh = r*3.6; bc.globalAlpha = Math.max(0,al*.22); bc.drawImage(b.halo, x-rh, y-rh, rh*2, rh*2);
      bc.globalAlpha = Math.max(0,Math.min(1,al)); bc.drawImage(b.miolo, x-r, y-r, r*2, r*2); });
    bc.globalAlpha = 1; bc.globalCompositeOperation = 'source-over';
  }
  let ult = 0, par = false, estatico = '', sujo = false;

  function quadro(t){
    if(parado) return;
    const k = Math.min(3,(t-ult)/16.7||1); ult = t; par = !par;
    const { w, h:alt } = TV();
    if(tv._videoPassando){ requestAnimationFrame(quadro); return; } // propaganda por cima: nada para desenhar embaixo
    if(w && alt){
      const ex = (leve || fraca) ? .5 : Math.min(1, 1280/w), fw = Math.round(w*ex), fh = Math.round(alt*ex); // TV 1920: confete em 1280
      if(fx.width!==fw || fx.height!==fh){ fx.width = fw; fx.height = fh; sujo = true; }
      fc.setTransform(ex,0,0,ex,0,0);
      const bw = Math.min(960,w), bh = Math.round(bw*alt/w);
      if(bg.width!==bw || bg.height!==bh){ bg.width = bw; bg.height = bh; }
      const calmo = calmoAqui || leve || fraca, chave = bw+'x'+bh+tema;
      if(!tv.classList.contains('pn-tem-foto') && (calmo ? estatico!==chave : par)){ fundo(calmo ? 0 : t); estatico = calmo ? chave : ''; }
      if(sujo || P.length) fc.clearRect(0,0,w,alt); // sem confete na tela, não limpa a tela cheia a cada quadro
      sujo = P.length>0;
      let modo = 'source-over'; fc.globalCompositeOperation = modo;
      P = P.filter(p=>{
        const ak = Math.pow(p.a,k); p.vx *= ak; p.vy = p.vy*ak+p.g*k; p.x += p.vx*k; p.y += p.vy*k; p.v -= p.d*k; p.rot += p.vr*k;
        if(p.v<=0) return false;
        const m = p.add?'lighter':'source-over'; if(m!==modo){ modo = m; fc.globalCompositeOperation = m; }
        fc.globalAlpha = Math.min(1,p.v*1.4);
        if(p.q){ const c = Math.cos(p.rot)*ex, sn = Math.sin(p.rot)*ex; fc.setTransform(c,sn,-sn,c,p.x*ex,p.y*ex); fc.fillStyle = p.c; fc.fillRect(-p.r,-p.r*.6,p.r*2,p.r*1.2); fc.setTransform(ex,0,0,ex,0,0); }
        else { fc.fillStyle = p.c; fc.beginPath(); fc.arc(p.x,p.y,p.r*(.35+.65*p.v),0,7); fc.fill(); }
        return true;
      });
      fc.globalAlpha = 1; fc.globalCompositeOperation = 'source-over';
    }
    requestAnimationFrame(quadro);
  }

  /* ---------- listas ---------- */
  function cartao(nome){
    const d = document.createElement('div'), s = document.createElement('span');
    d.className = 'pn-card'; s.textContent = nome; d.append(s);
    d.style.setProperty('--k', Math.max(.72, Math.min(1, 17/nome.length)));
    return d;
  }
  // Só aparece o que cabe inteiro; nas colunas o resto vira "+ n".
  function podar(){
    [...ST,'ult'].forEach(s=>{
      const box = L[s], cs = [...box.querySelectorAll('.pn-card')], cont = box.parentElement.querySelector('b');
      box.querySelectorAll('.pn-mais,.pn-vazio').forEach(e=>e.remove()); cs.forEach(e=>{ e.hidden = false; });
      if(cont) cont.textContent = cs.length;
      if(!cs.length){ const v = document.createElement('div'); v.className = 'pn-vazio'; v.textContent = { pendente:'Nenhum pedido na fila', preparo:'Nada em preparo', pronto:'Nenhum pedido pronto', ult:'Ninguém chamado ainda' }[s]; box.append(v); return; }
      const m = document.createElement('div'); m.className = 'pn-mais';
      const passou = ()=>s==='ult' ? box.scrollWidth>box.clientWidth+1 : box.scrollHeight>box.clientHeight+1;
      let q = 0; while(passou() && q<cs.length-1){ cs[cs.length-1-q].hidden = true; q++; if(s!=='ult'){ m.textContent = '+ '+q; box.append(m); } }
    });
  }
  // Muda as listas; quem continua na tela desliza até a vaga nova.
  function rearrumar(fn){
    const antes = new Map([...cena.querySelectorAll('.pn-card')].map(e=>[e,rect(e)]));
    fn(); podar();
    if(document.hidden) return;
    cena.querySelectorAll('.pn-card').forEach(e=>{
      const a = antes.get(e); if(!a || !a.w || e.style.visibility==='hidden' || e.hidden) return;
      const b = rect(e), dx = a.x-b.x, dy = a.y-b.y;
      if(Math.abs(dx)>1 || Math.abs(dy)>1) e.animate([{ transform:`translate(${dx}px,${dy}px)` },{ transform:'none' }],{ duration:480, easing:'cubic-bezier(.2,1.25,.4,1)' });
    });
  }
  function porNaLista(p, s, noTopo){ p.st = s; noTopo ? L[s].prepend(p.el) : L[s].append(p.el); p.el.classList.toggle('pn-vivo', s==='preparo'); }
  function porChamado(p){
    L.ult.querySelectorAll('.pn-card').forEach(e=>{ if(e.dataset.pedido===p.id) e.remove(); });
    const c = cartao(p.nome); c.dataset.pedido = p.id; L.ult.prepend(c);
    [...L.ult.querySelectorAll('.pn-card')].slice(MONITOR_ULTIMOS).forEach(e=>e.remove());
    return c;
  }
  function fantasma(el, r, st){
    const g = el.cloneNode(true); g.hidden = false; g.className = 'pn-card pn-c-'+st;
    g.style.cssText = `--k:${el.style.getPropertyValue('--k')||1};left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
    camada.append(g); return g;
  }
  function baque(lista, forca=1){ lista.parentElement.animate([{ transform:'none' },{ transform:`translateY(${1.3*forca}cqh)` },{ transform:`translateY(${-.5*forca}cqh)` },{ transform:'none' }],{ duration:380, easing:'ease-out' }); }
  // De onde o nome sai: o lugar dele; escondido no "+ n" (ou coluna oculta), o fim da coluna; sem coluna, o centro.
  function origem(p){
    const alt = TV().h*.083, r = p.el.hidden || !p.el.isConnected ? null : rect(p.el);
    if(r && r.w) return r;
    const l = rect(L[p.st]), x = l.w ? l.x : TV().w*.35, w = l.w || TV().w*.3, y = l.w ? l.y+Math.max(0,l.h-alt) : TV().h*.45;
    return { x, y, w, h:alt, cx:x+w/2, cy:y+alt/2 };
  }

  /* ---------- salto: agacha, pula com cambalhota, cai amassando ---------- */
  async function saltar(p){
    p.ocup = true;
    const a = origem(p);
    p.el.style.visibility = 'hidden'; rearrumar(()=>porNaLista(p,'preparo'));
    const b = origem(p), g = fantasma(p.el, a, 'pendente'), dx = b.x-a.x, dy = b.y-a.y, K = [], u = un();
    const pico = Math.max(TV().h*.07, Math.min(TV().h*.30, a.y+dy/2-a.h*.1)); // o ponto mais alto fica dentro da tela
    for(let i=0;i<=60;i++){
      const t = i/60; let x = 0, y = 0, sx = 1, sy = 1, ro = 0;
      if(t<.2){ const e = Math.sin(t/.2*Math.PI/2); y = a.h*.22*e; sx = 1+.10*e; sy = 1-.38*e; }
      else if(t<.76){ const v = (t-.2)/.56, f = Math.abs(1-2*v); x = dx*v; y = lerp(0,dy,v)-pico*4*v*(1-v); sx = 1-.10*f; sy = 1+.16*f; ro = 360*(v<.5 ? 2*v*v : 1-Math.pow(-2*v+2,2)/2); }
      else { const v = (t-.76)/.24, m = Math.cos(v*Math.PI*3)*Math.exp(-v*3.6); x = dx; y = dy+a.h*.24*Math.max(0,m)-a.h*.5*Math.max(0,-m); sx = 1+.16*m; sy = 1-.46*m; ro = 360; }
      K.push({ transform:`translate(${x}px,${y}px) rotate(${ro}deg) scale(${sx},${sy})` });
    }
    const an = g.animate(K,{ duration:1350, fill:'forwards' }); let vivo = true, solo = false;
    const rastro = ()=>{
      if(!vivo || parado) return;
      const f = (an.currentTime||0)/1350;
      if(f>.2 && f<.76 && !leve){ const r = rect(g); for(let i=0;i<5;i++) part({ x:r.cx+rnd(-.3,.3)*a.w*.6, y:r.cy+rnd(-.4,.4)*a.h, vx:rnd(-1,1)*u, vy:rnd(-.5,2)*u, g:.05*u, r:rnd(3,8)*u, d:rnd(.02,.04), c:['#FFD166','#FF9F1C','#FFF3C4'][i%3], add:true }); }
      if(f>.45) g.className = 'pn-card pn-c-preparo';
      if(f>=.76 && !solo){ solo = true; poeira(b.x+b.w/2, b.y+b.h, b.w); baque(L.preparo); }
      requestAnimationFrame(rastro);
    };
    rastro();
    try { await fim(an); } finally { vivo = false; g.remove(); p.el.style.visibility = ''; p.ocup = false; }
  }

  /* ---------- explosão: carrega, estoura, o nome toma a tela e cai nos últimos chamados ---------- */
  function montarGigante(nome){
    const { w, h:alt } = TV(), pal = nome.split(/\s+/).slice(0,6), m = document.createElement('canvas').getContext('2d');
    m.font = "800 100px 'Plus Jakarta Sans',system-ui,sans-serif";
    let melhor = null;
    for(let q=1;q<=Math.min(3,pal.length);q++){
      (function testar(i, linhas){
        if(linhas.length===q){
          if(i<pal.length) return;
          const tam = Math.min(w*.94/Math.max(...linhas.map(l=>m.measureText(l).width))*100, alt*.68/(q*.98));
          if(!melhor || tam>melhor.tam) melhor = { tam, linhas };
          return;
        }
        for(let j=i+1;j<=pal.length;j++) testar(j,[...linhas,pal.slice(i,j).join(' ')]);
      })(0,[]);
    }
    const g = document.createElement('div'); g.className = 'pn-gigante'; g.style.fontSize = melhor.tam+'px';
    melhor.linhas.forEach(l=>{ const d = document.createElement('div'); [...l].forEach(c=>{ const i = document.createElement('i'); i.textContent = c===' '?' ':c; d.append(i); }); g.append(d); });
    camada.append(g); return g;
  }
  async function explodirCalmo(p){
    const soltos = [];
    p.el.style.visibility = 'hidden';
    try {
      if((state.settings.monitorPedidos||{}).sound && typeof waBip==='function') waBip();
      esc.animate([{ opacity:0 },{ opacity:1 }],{ duration:400, fill:'forwards' });
      const G = montarGigante(p.nome); soltos.push(G);
      const selo = document.createElement('div'); selo.className = 'pn-selo'; selo.textContent = 'Pedido pronto!'; camada.append(selo); soltos.push(selo);
      selo.style.transform = 'translateX(-50%) rotate(-3deg)';
      await Promise.all([G, selo].map(e=>fim(e.animate([{ opacity:0 },{ opacity:1 }],{ duration:500, fill:'forwards' }))));
      await espera(fila.length ? 1800 : 3200); // com mais nomes esperando, mostra por menos tempo
      if(!parado) await Promise.all([G, selo].map(e=>fim(e.animate([{ opacity:1 },{ opacity:0 }],{ duration:500, fill:'forwards' }))));
    } catch(e){ console.warn('[monitor]', e); }
    finally {
      soltos.forEach(e=>e.remove()); apagarPalco();
      rearrumar(()=>{ porNaLista(p,'pronto',true); porChamado(p); });
      p.el.style.visibility = ''; L.ult.querySelectorAll('.pn-card').forEach(e=>{ e.style.visibility = ''; }); p.ocup = false;
    }
  }
  async function explodirLeve(p){
    const soltos = [], { w, h:alt } = TV(), a = origem(p);
    p.el.style.visibility = 'hidden';
    try {
      if((state.settings.monitorPedidos||{}).sound && typeof waBip==='function') waBip();
      estouro(a.cx, a.cy, 80, { f0:4, f1:24, r0:4, r1:12 });
      esc.animate([{ opacity:0 },{ opacity:1 }],{ duration:300, fill:'forwards' });
      const G = montarGigante(p.nome); soltos.push(G);
      const selo = document.createElement('div'); selo.className = 'pn-selo'; selo.textContent = 'Pedido pronto!'; camada.append(selo); soltos.push(selo);
      selo.style.transform = 'translateX(-50%) rotate(-3deg)';
      await Promise.all([
        fim(G.animate([{ transform:'translate(-50%,-50%) scale(.3)', opacity:0 },{ transform:'translate(-50%,-50%) scale(1.08)', opacity:1, offset:.7 },{ transform:'translate(-50%,-50%) scale(1)', opacity:1 }],{ duration:600, easing:'ease-out', fill:'forwards' })),
        fim(selo.animate([{ opacity:0 },{ opacity:1 }],{ duration:400, delay:350, fill:'forwards' }))
      ]);
      estouro(w/2, alt*.85, 80, { a0:3.4, a1:6, f0:6, f1:20 });
      await espera(fila.length ? 1600 : 2800); // com mais nomes esperando, mostra por menos tempo
      if(!parado) await Promise.all([G, selo].map(e=>fim(e.animate([{ opacity:1 },{ opacity:0 }],{ duration:400, fill:'forwards' }))));
    } catch(e){ console.warn('[monitor]', e); }
    finally {
      soltos.forEach(e=>e.remove()); apagarPalco();
      rearrumar(()=>{ porNaLista(p,'pronto',true); porChamado(p); });
      p.el.style.visibility = ''; L.ult.querySelectorAll('.pn-card').forEach(e=>{ e.style.visibility = ''; }); p.ocup = false;
    }
  }
  async function explodir(p){
    if(monitorPedidosCalmo()){ p.ocup = true; p.el.classList.remove('pn-vivo'); return explodirCalmo(p); }
    if(leve){ p.ocup = true; p.el.classList.remove('pn-vivo'); return explodirLeve(p); }
    p.ocup = true; p.el.classList.remove('pn-vivo');
    const { w, h:alt } = TV(), u = un(), a = origem(p), g = fantasma(p.el, a, p.st), soltos = [g];
    p.el.style.visibility = 'hidden';
    let vivo = true, gira = null;
    try {
      const K = []; for(let i=0;i<=44;i++){ const f = (i/44)**2; K.push({ transform:`translate(${rnd(-1,1)*16*f*u}px,${rnd(-1,1)*12*f*u}px) rotate(${rnd(-1,1)*4*f}deg) scale(${1+.34*f})`, filter:`brightness(${1+.9*f})` }); }
      const puxa = ()=>{ if(!vivo || parado) return; for(let i=0;i<5;i++){ const q = rnd(0,6.28), d = rnd(120,300)*u; part({ x:a.cx+Math.cos(q)*d, y:a.cy+Math.sin(q)*d, vx:-Math.cos(q)*d/22, vy:-Math.sin(q)*d/22, a:1, r:rnd(2,6)*u, d:.045, c:'#FFE08A', add:true }); } requestAnimationFrame(puxa); };
      puxa(); await fim(g.animate(K,{ duration:1050, fill:'forwards' })); vivo = false; g.remove();
      if((state.settings.monitorPedidos||{}).sound && typeof waBip==='function') waBip();
      $('.pn-clarao').animate([{ opacity:.95 },{ opacity:0 }],{ duration:420, easing:'ease-out' });
      for(let i=0;i<3;i++){ const o = document.createElement('div'); o.className = 'pn-onda'; o.style.left = a.cx+'px'; o.style.top = a.cy+'px'; o.style.width = o.style.height = w*1.7+'px'; tv.append(o); soltos.push(o);
        fim(o.animate([{ transform:'translate(-50%,-50%) scale(0)', opacity:1 },{ transform:'translate(-50%,-50%) scale(1)', opacity:0 }],{ duration:900, delay:i*130, easing:'cubic-bezier(.1,.7,.3,1)', fill:'both' })).then(()=>o.remove()); }
      estouro(a.cx,a.cy,190,{ f0:4, f1:34, r0:3, r1:13 }); estouro(a.cx,a.cy,90,{ f0:2, f1:17, r0:4, r1:12, add:true });
      cena.animate(Array.from({ length:16 },(_,i)=>({ transform:`translate(${rnd(-1,1)*(16-i)*1.6*u}px,${rnd(-1,1)*(16-i)*1.6*u}px)` })).concat({ transform:'none' }),{ duration:620 });
      esc.animate([{ opacity:0 },{ opacity:1 }],{ duration:260, fill:'forwards' }); raios.animate([{ opacity:0 },{ opacity:1 }],{ duration:600, fill:'forwards' });
      gira = raios.animate([{ transform:'rotate(0deg)' },{ transform:'rotate(36deg)' }],{ duration:6000, iterations:Infinity });
      const G = montarGigante(p.nome), letras = [...G.querySelectorAll('i')]; soltos.push(G);
      letras.forEach((e,i)=>{ const r = rect(e); e.animate([{ transform:`translate(${a.cx-r.cx}px,${a.cy-r.cy}px) scale(.04) rotate(${rnd(-540,540)}deg)`, opacity:0 },{ opacity:1, offset:.2 },{ transform:'translate(0,0) scale(1.22) rotate(0deg)', offset:.66 },{ transform:'scale(.94)', offset:.84 },{ transform:'none' }],{ duration:820, delay:60+i*26, easing:'cubic-bezier(.2,.75,.3,1)', fill:'backwards' }); });
      const selo = document.createElement('div'); selo.className = 'pn-selo'; selo.textContent = 'Pedido pronto!'; camada.append(selo); soltos.push(selo);
      selo.animate([{ transform:'translateX(-50%) scale(4) rotate(-14deg)', opacity:0 },{ transform:'translateX(-50%) scale(.88) rotate(-3deg)', opacity:1, offset:.7 },{ transform:'translateX(-50%) scale(1) rotate(-3deg)', opacity:1 }],{ duration:430, delay:1000, easing:'ease-in', fill:'forwards' });
      await espera(1330); estouro(w/2, alt*.88, 60, { a0:3.4, a1:6, f0:6, f1:20 });
      letras.forEach((e,i)=>e.animate([{ transform:'none' },{ transform:'translateY(-.07em) rotate(-2deg)' },{ transform:'none' }],{ duration:760, delay:i*55, iterations:3 }));
      for(let i=0, n=fila.length?3:7;i<n && !parado;i++){ estouro(rnd(.08,.92)*w, rnd(.08,.5)*alt, 44, { f0:2, f1:13, g:.16 }); await espera(300); } // com mais nomes esperando, mostra por menos tempo
      selo.animate([{ opacity:1 },{ opacity:0 }],{ duration:180, fill:'forwards' });
      const gb = rect(G); let c;
      rearrumar(()=>{ porNaLista(p,'pronto',true); c = porChamado(p); c.style.visibility = 'hidden'; });
      const b = rect(c), ex = b.w/(gb.w||1)*.86, ey = Math.min(ex, b.h/(gb.h||1)*.9), bx = b.cx-gb.cx, by = b.cy-gb.cy, Q = [];
      for(let i=0;i<=40;i++){
        const t = i/40; let x = 0, y, s, sv;
        if(t<.28){ const e = Math.sin(t/.28*Math.PI/2); y = -alt*.07*e; s = sv = 1-.10*e; }
        else { const k = (t-.28)/.72, e = k*k*k; x = bx*e; y = lerp(-alt*.07,by,e); s = lerp(.90,ex,Math.pow(k,.85)); sv = lerp(.90,ey,Math.pow(k,.85))*(1+.28*Math.sin(k*Math.PI)); }
        Q.push({ transform:`translate(-50%,-50%) translate(${x}px,${y}px) scale(${s},${sv})` });
      }
      setTimeout(apagarPalco, 400);
      await fim(G.animate(Q,{ duration:820, fill:'forwards' })); G.remove();
      const f = fantasma(c, b, 'ult'); soltos.push(f);
      poeira(b.cx, b.y+b.h, b.w*1.5); baque(L.ult,1.8); estouro(b.cx, b.y, 70, { a0:3.5, a1:5.9, f0:5, f1:22, c:['#A3D139','#E6FF9E','#FFFFFF','#FFD166'] });
      await fim(f.animate([{ transform:'scale(1.35,.5) translateY(30%)' },{ transform:'scale(.88,1.28) translateY(-22%)', offset:.3 },{ transform:'scale(1.1,.84)', offset:.55 },{ transform:'scale(.97,1.05)', offset:.78 },{ transform:'none' }],{ duration:720, easing:'ease-out' }));
      c.style.visibility = ''; p.el.style.visibility = '';
      if(!p.el.hidden){ const q = rect(p.el); estouro(q.cx,q.cy,40,{ f0:2, f1:12, c:['#A3D139','#E6FF9E','#fff'] }); baque(L.pronto,.7); p.el.animate([{ transform:'scale(.2)', opacity:0 },{ transform:'scale(1.16)', opacity:1, offset:.55 },{ transform:'scale(.95)', offset:.8 },{ transform:'none' }],{ duration:520, easing:'ease-out' }); }
    } catch(e){ console.warn('[monitor]', e); }
    finally {
      // Qualquer falha no meio não pode deixar a TV presa na tela escura nem um nome escondido.
      vivo = false; if(gira) gira.cancel(); soltos.forEach(e=>e.remove()); if(p.st!=='pronto'){ apagarPalco(); rearrumar(()=>{ porNaLista(p,'pronto',true); porChamado(p); }); }
      p.el.style.visibility = ''; L.ult.querySelectorAll('.pn-card').forEach(e=>{ e.style.visibility = ''; }); p.ocup = false;
    }
  }
  // Some a partir de onde está: começar de 1 fazia os raios piscarem no fim da Leve e da Calma (eles nem tinham aparecido).
  function apagarPalco(){ [esc,raios].forEach(e=>{ const o = +getComputedStyle(e).opacity||0; if(o>0) e.animate([{ opacity:o },{ opacity:0 }],{ duration:300, fill:'forwards' }); }); }
  async function rodar(){
    if(explodindo) return; explodindo = true;
    tv._festa = true; monitorPedidosFechada(tv, monitorPedidosLista()); // tira a propaganda para o nome aparecer
    while(fila.length && !parado){ const p = fila.shift(); p.naFila = false; if(pedidos.get(p.id)===p) await explodir(p); }
    explodindo = false;
    tv._festa = false; tv._festaAte = Date.now() + MONITOR_FESTA_MS;
    setTimeout(()=>{ if(!parado) monitorPedidosFechada(tv, monitorPedidosLista()); }, MONITOR_FESTA_MS + 50);
    if(!parado) sync(monitorPedidosLista()); // o que mudou durante as animações
  }
  function sair(p){
    pedidos.delete(p.id);
    const tirar = ()=>{ if(p.el.isConnected) rearrumar(()=>p.el.remove()); };
    if(document.hidden || p.el.hidden) return tirar();
    fim(p.el.animate([{ transform:'none' },{ transform:'translateY(-130%) scale(.6)', opacity:0 }],{ duration:340, easing:'ease-in' })).then(tirar);
  }

  /* ---------- recebe os pedidos e anima só o que mudou ---------- */
  function sync({ lista, chamados }){
    conferirLeve();
    if(primeira){
      primeira = false;
      lista.forEach(o=>{ const p = { id:o.id, nome:o.nome, el:cartao(o.nome) }; pedidos.set(p.id,p); porNaLista(p,o.st); });
      [...chamados].reverse().forEach(porChamado); podar(); return;
    }
    const vistos = new Set(lista.map(o=>o.id));
    [...pedidos.values()].forEach(p=>{ if(!vistos.has(p.id) && !p.ocup && !p.naFila) sair(p); });
    lista.forEach(o=>{
      let p = pedidos.get(o.id);
      if(p && (p.ocup || p.naFila)) return; // em animação: o rodar() confere de novo no fim
      if(p && p.nome!==o.nome){ const novo = cartao(o.nome); novo.classList.toggle('pn-vivo',p.st==='preparo'); p.el.replaceWith(novo); p.el = novo; p.nome = o.nome; podar(); }
      if(!p){
        p = { id:o.id, nome:o.nome, el:cartao(o.nome) }; pedidos.set(p.id,p);
        rearrumar(()=>porNaLista(p, o.st==='pronto'?'preparo':o.st));
        if(!document.hidden && o.st!=='pronto') p.el.animate([{ transform:'translateX(-60%) scale(.7) rotate(-6deg)', opacity:0 },{ transform:'translateX(4%) scale(1.04) rotate(1deg)', opacity:1, offset:.65 },{ transform:'none' }],{ duration:620, easing:'cubic-bezier(.2,.8,.3,1)' });
      }
      if(p.st===o.st) return;
      if(o.st==='pronto'){ if(document.hidden) rearrumar(()=>{ porNaLista(p,'pronto',true); porChamado(p); }); else { p.naFila = true; fila.push(p); } }
      else if(o.st==='preparo' && p.st==='pendente' && !document.hidden) saltar(p).then(()=>{ if(!parado) sync(monitorPedidosLista()); });
      else rearrumar(()=>{ if(p.st==='pronto') L.ult.querySelectorAll('.pn-card').forEach(e=>{ if(e.dataset.pedido===p.id) e.remove(); }); porNaLista(p,o.st); }); // voltou de etapa
    });
    if(fila.length) rodar();
  }

  const aoMudarTamanho = new ResizeObserver(()=>{ tam = { w:tv.clientWidth, h:tv.clientHeight }; podar(); }); aoMudarTamanho.observe(tv);
  // t-monitor-tv (11/12): a TV entrava em descanso. Pede ao navegador para manter a tela acesa (Wake Lock, só em https);
  // o navegador solta o pedido quando a aba some, então o relógio de 5 s pede de novo. Sem suporte: nada muda.
  let telaAcesa = null;
  const manterAcesa = ()=>{ if(parado || telaAcesa || document.hidden || !(navigator.wakeLock && navigator.wakeLock.request)) return;
    telaAcesa = 'pedindo'; navigator.wakeLock.request('screen').then(t=>{ telaAcesa = t; t.addEventListener('release',()=>{ telaAcesa = null; }); }).catch(()=>{ telaAcesa = null; }); };
  // t-tv-acesa (11/12): o navegador da TV do clube não tem Wake Lock e a TV continuou entrando em descanso. Um vídeo
  // mudo de 2 s (preto, 64 px, quase invisível) tocando em repetição faz a TV entender que há vídeo passando.
  // Pausou (aba escondida, economia)? O relógio de 5 s manda tocar de novo.
  const video = document.createElement('video');
  video.className = 'pn-acordado'; video.muted = true; video.defaultMuted = true; video.loop = true; video.playsInline = true;
  video.setAttribute('muted',''); video.setAttribute('playsinline',''); video.setAttribute('aria-hidden','true');
  [['assets/midia/tela-acesa.mp4','video/mp4'],['assets/midia/tela-acesa.webm','video/webm']].forEach(([src,type])=>{ const f = document.createElement('source'); f.src = src; f.type = type; video.append(f); });
  tv.append(video);
  const tocarVideo = ()=>{ if(!parado && video.paused && !document.hidden){ const t = video.play(); if(t && t.catch) t.catch(()=>{}); } };
  // TV que bloqueia vídeo sem gesto (revisão do #641): o primeiro toque no controle remoto libera e manda tocar.
  const liberar = ()=>tocarVideo(); ['keydown','pointerdown'].forEach(ev=>document.addEventListener(ev, liberar, { passive:true }));
  manterAcesa(); tocarVideo();
  const relogio = setInterval(()=>{ manterAcesa(); tocarVideo(); if(!parado && currentUser){ const d = monitorPedidosLista(); sync(d); monitorPedidosFechada(tv, d); } }, 5000); // tira o pronto que passou do tempo; fecha/abre com o horário da cozinha
  requestAnimationFrame(quadro);
  return {
    sync,
    fundo(nome, src){
      if(nome!==tema){ tema = nome; B = Array.from({ length:nome==='piscina'?46:95 },()=>({ x:Math.random(), y:Math.random(), s:rnd(.3,1), f:rnd(0,6.28) })); }
      const usa = nome==='foto' && /^data:image\//.test(src);
      if(usa && src!==foto){ foto = src; $('.pn-foto').src = src; }
      tv.classList.toggle('pn-tem-foto', usa);
    },
    parar(){ parado = true; fila = []; clearInterval(relogio); aoMudarTamanho.disconnect(); if(telaAcesa && telaAcesa.release) telaAcesa.release().catch(()=>{}); telaAcesa = null; video.pause(); video.remove(); ['keydown','pointerdown'].forEach(ev=>document.removeEventListener(ev, liberar)); }
  };
}
function telaCheiaMonitorPedidos(){const el=document.querySelector('#view-monitor-pedidos .pn-tv');if(!el)return;if(!document.fullscreenElement){el.requestFullscreen?.();}else document.exitFullscreen?.();}

/* ---------- Configurar ---------- */
function openMonitorPedidosConfig(){
  const c=state.settings.monitorPedidos||{}, f=c.fundo||'brasa'; monitorFotoNova=null;
  openModal('Configurar Monitor de Pedidos',`<div class="consumer-form-frame"><div class="field"><label>Tempo que o nome fica em Pronto (min)</label><input id="monitorMinutes" type="number" min="1" value="${Number(c.minutes)||10}"></div>
    <div class="field"><label for="monitorLayout">Visual padrão das TVs</label><select id="monitorLayout">${MONITOR_VISUAIS.map(([v,t])=>`<option value="${v}" ${monitorVisualPadrao(c)===v?'selected':''}>${h(t)}</option>`).join('')}</select></div>
    <div class="field"><label for="monitorVisualTv">Visual nesta TV</label><select id="monitorVisualTv"><option value="">Usar o padrão</option>${MONITOR_VISUAIS.map(([v,t])=>`<option value="${v}" ${monitorVisualDaTv()===v?'selected':''}>${h(t)}</option>`).join('')}</select><p class="sub">Vale só para este aparelho. Cada TV pode ter o seu.</p></div>
    <div class="field"><label for="monitorRecados">Recados da faixa de baixo</label><textarea id="monitorRecados" rows="3" maxlength="400" placeholder="Um recado por linha (até 5)">${h(c.recados||'')}</textarea><p class="sub">Só nos visuais Lanchonete, Placar, Neon e Piscina. A faixa também mostra a propaganda do Commandah.</p></div>
    <div class="field"><label>Fundo</label><select id="monitorFundo"><option value="brasa" ${f==='brasa'?'selected':''}>Brasa</option><option value="piscina" ${f==='piscina'?'selected':''}>Piscina</option><option value="foto" ${f==='foto'?'selected':''}>Minha foto</option></select></div>
    <div class="field"><label>Foto do fundo</label><input id="monitorFoto" type="file" accept="image/*" onchange="escolherFotoMonitor(this)"><p class="sub" id="monitorFotoMsg">${c.fundoFoto?'Já existe uma foto salva. Escolha outra para trocar.':'Nenhuma foto salva.'}</p></div>
    <div class="field"><label for="monitorAnimacao">Animação do pedido pronto</label><select id="monitorAnimacao"><option value="completa" ${c.animacao==='calma'||c.animacao==='leve'?'':'selected'}>Completa (explosão, raios e confete)</option><option value="leve" ${c.animacao==='leve'?'selected':''}>Leve (o nome entra inteiro, pouco confete)</option><option value="calma" ${c.animacao==='calma'?'selected':''}>Calma (o nome aparece e some devagar)</option></select><p class="sub">Aparelho configurado para reduzir movimento usa sempre a calma. Leve: para aparelho muito fraco.</p></div>
    <div class="field"><label for="monitorAparelho">Este aparelho</label><select id="monitorAparelho">${[['auto','Automático (reconhece Smart TV)'],['fraca','TV ou aparelho fraco (economiza memória)'],['forte','Computador (tudo no máximo)']].map(([v,t])=>`<option value="${v}" ${monitorAparelhoEscolha()===v?'selected':''}>${t}</option>`).join('')}</select><p class="sub">Vale só para este aparelho. No modo TV, o fundo fica parado e o confete é desenhado mais leve; a festa do pronto continua igual. Agora: ${monitorTvFraca()?'modo TV':'modo computador'}.</p></div>
    <label><input id="monitorSound" type="checkbox" ${c.sound?'checked':''}> Emitir aviso sonoro ao marcar como pronto</label>
    <div class="field"><label>Anúncios na TV</label><p class="sub">Promoções e produtos que passam quando não há pedido na tela. <button type="button" class="op-btn" onclick="closeModal();openMarketingView('tv')"><span class="b-ic" aria-hidden="true">${ICN.monitor}</span> Cadastrar anúncios</button></p></div>
    <div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="consumer-save" onclick="saveMonitorPedidosConfig()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div></div>`);
  document.querySelector('#modalRoot .modal').classList.add('finance-record-modal');
}
// A foto vai nas configurações, que todo aparelho baixa: até 1280 px e cerca de 200 KB (egress, 26/11).
async function escolherFotoMonitor(input){
  const msg=document.getElementById('monitorFotoMsg'), file=input.files&&input.files[0]; if(!file) return;
  if(!file.type.startsWith('image/')||file.size>25*1024*1024){ input.value=''; msg.textContent='Escolha uma imagem de até 25 MB.'; return; }
  const url=URL.createObjectURL(file);
  try{
    const img=new Image(); img.src=url; await img.decode();
    const k=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight)), cv=document.createElement('canvas');
    cv.width=Math.max(1,Math.round(img.naturalWidth*k)); cv.height=Math.max(1,Math.round(img.naturalHeight*k));
    cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
    let dado=''; for(const q of [.8,.65,.5,.35]){ dado=cv.toDataURL('image/jpeg',q); if(dado.length<=270000) break; }
    monitorFotoNova=dado; msg.textContent='Foto pronta. Toque em Salvar.';
    const sel=document.getElementById('monitorFundo'); if(sel) sel.value='foto';
  }catch(e){ input.value=''; msg.textContent='Não foi possível ler esta imagem. Tente outra.'; }
  finally{ URL.revokeObjectURL(url); }
}
function saveMonitorPedidosConfig(){
  if(!requirePerm('config-sistema'))return;
  const antes=state.settings.monitorPedidos||{}, fundo=document.getElementById('monitorFundo').value, foto=monitorFotoNova||antes.fundoFoto||'';
  if(fundo==='foto'&&!foto){ toast('Escolha a foto do fundo ou outro fundo.'); return; }
  state.settings.monitorPedidos={...antes,minutes:Math.max(1,parseInt(document.getElementById('monitorMinutes').value,10)||10),sound:document.getElementById('monitorSound').checked,animacao:['calma','leve'].includes(document.getElementById('monitorAnimacao').value)?document.getElementById('monitorAnimacao').value:'completa',fundo,fundoFoto:foto,...(()=>{ const v=document.getElementById('monitorLayout').value; return monitorEhTema(v) ? { layout:'colunas', visual:v } : { layout:v==='numero'?'numero':'colunas', visual:'' }; })(),recados:String(document.getElementById('monitorRecados').value||'').slice(0,400)};
  const tvGravou = monitorVisualGravarTv(document.getElementById('monitorVisualTv').value); // 16/12: visual por TV
  try{ const ap=document.getElementById('monitorAparelho').value; if(ap==='auto') localStorage.removeItem(MONITOR_APARELHO_CHAVE); else localStorage.setItem(MONITOR_APARELHO_CHAVE, ap); }catch(e){} // 16/12: por aparelho
  monitorFotoNova=null; save('settings');closeModal();renderAll();
  // Revisão do #670 (adiado, resolvido 16/12): aparelho que não deixa gravar (modo anônimo, memória cheia) avisa.
  toast(tvGravou ? 'Monitor configurado.' : 'Monitor configurado, mas este aparelho não guardou o "Visual nesta TV". Ele vai usar o visual padrão.');
}
