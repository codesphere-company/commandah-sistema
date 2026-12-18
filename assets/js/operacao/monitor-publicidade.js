/* ============ PUBLICIDADE PAGA NO MONITOR DE PEDIDOS ============ */
/* 16/12/2026 noite (dono: "os anúncios, cria toda a estrutura, porém por enquanto deixamos só pronto se aparecer
   nenhum anúncio"). Os 5 espaços para vender a anunciantes de fora, das maquetes de 02/12 refeitas em
   https://claude.ai/artifact/Gb1r9b4gXLBR5hqqKyvw7w:
     rodape     logo e frase na faixa de baixo, no rodízio dos recados
     coluna     coluna à direita com logo, oferta e QR
     intervalo  quase a tela toda por alguns segundos, de tempos em tempos; os prontos ficam numa faixa
     chamado    "oferecido por" junto do nome que acabou de ficar pronto
     topo       uma marca fixa no alto da TV (patrocinador do monitor)
   Sem anunciante cadastrado e no ar, a TV fica exatamente como antes: nenhum espaço aparece.
   Onde fica: dentro da mesma lista dos anúncios da TV (cantina2:promocoesTv, campo `publicidade`), que a TV já lê a
   cada minuto e que só o dono ou administrador grava. O logo de cada anunciante fica em cantina2:promoTvImg:<id>
   (ids começam com "pub-"), como as artes. Assim não precisa de migration.
   Vale nos visuais de duas colunas (Lanchonete, Placar, Neon, Piscina, Brasa, Quadro de giz, Fliperama, Cinema). */
const PUB_ESPACOS = [
  ['rodape', 'Rodapé', 'Logo e frase na faixa de baixo, no rodízio dos recados', { cotas:6, segundos:15, preco:150 }],
  ['coluna', 'Coluna lateral', 'Coluna à direita com logo, oferta e QR', { cotas:4, segundos:20, preco:250 }],
  ['intervalo', 'Intervalo', 'Quase a tela toda por alguns segundos; os prontos ficam numa faixa embaixo', { cotas:4, segundos:10, preco:300, cadaMin:5 }],
  ['chamado', 'Chamado patrocinado', '"Oferecido por" junto do nome que ficou pronto', { cotas:2, segundos:6, preco:400 }],
  ['topo', 'Patrocinador do monitor', 'Uma marca fixa no alto da TV', { cotas:1, segundos:0, preco:900 }]
];
let monitorPub = null;          // { espacos:{...}, anunciantes:[...] } como veio da lista da TV
const monitorPubLogos = {};     // id do anunciante -> { img, src }

function pubEspaco(pub, k){
  const d = PUB_ESPACOS.find(e=>e[0]===k);
  return Object.assign({ ligado:true }, d ? d[3] : {}, (pub && pub.espacos && pub.espacos[k]) || {});
}
// Período do contrato (datas AAAA-MM-DD, as duas opcionais) e dias/horário, como os anúncios da casa.
function pubNoPeriodo(a, agora){
  const d = agora || new Date(), hoje = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  if(a.inicio && hoje < a.inicio) return false;
  if(a.fim && hoje > a.fim) return false;
  return true;
}
function pubNoAr(a){ return !!a && !!a.ligado && pubNoPeriodo(a) && promoTvNoHorario(a); }
// Link do QR: só http(s). Qualquer outra coisa (javascript:, data:) é ignorada.
function pubLinkSeguro(u){ const s = String(u||'').trim(); return /^https?:\/\/[^\s]+$/i.test(s) ? s : ''; }
// Anunciantes no ar num espaço, respeitando o número de cotas (os primeiros da lista ficam).
function monitorPubAtivos(k){
  const pub = monitorPub; if(!pub || !Array.isArray(pub.anunciantes)) return [];
  const esp = pubEspaco(pub, k); if(!esp.ligado) return [];
  return pub.anunciantes.filter(a=>a && a.espaco===k && pubNoAr(a)).slice(0, Math.max(0, Number(esp.cotas)||0))
    .map(a=>Object.assign({}, a, { src:(monitorPubLogos[a.id]||{}).src||'' }));
}
// Chamado por monitorPromosAtualizar quando a lista da TV muda: guarda a publicidade e baixa os logos que mudaram.
async function monitorPubAtualizar(cfg){
  monitorPub = cfg && cfg.publicidade && typeof cfg.publicidade==='object' ? cfg.publicidade : null;
  const lista = monitorPub && Array.isArray(monitorPub.anunciantes) ? monitorPub.anunciantes : [];
  for(const a of lista){
    if(!a || !a.img || !pubNoAr(a)) continue;
    const c = monitorPubLogos[a.id];
    if(c && c.img===a.img) continue;
    try{ monitorPubLogos[a.id] = { img:a.img, src: await promoTvLerArte(a.id) }; }catch(e){ console.warn('[monitor] logo do anunciante', e); }
  }
}
function pubLogoHtml(a, cls){
  return a.src ? `<img class="${cls}" src="${h(a.src)}" alt="${h(a.nome||'')}">` : `<span class="${cls} pub-logo-tx">${h(a.nome||'')}</span>`;
}
function pubQr(el, link){
  if(!el || el.firstChild || !link || !window.QRCode) return;
  try{ new QRCode(el, { text:link, width:200, height:200, colorDark:'#000000', colorLight:'#ffffff', correctLevel:QRCode.CorrectLevel.M }); }catch(e){ console.warn('[monitor] QR do anunciante', e); }
}

/* Na TV (criarMonitorTema): um objeto por TV que cuida dos 4 espaços que ficam por cima do visual.
   O rodapé entra pela faixa (monitorPubRecados). tick() roda junto com o relógio de 5 s do monitor. */
function criarMonitorPub(tv){
  const topo = tv.querySelector('.pnt-pub-topo'), col = tv.querySelector('.pnt-pub-col');
  let chaveTopo = '', chaveCol = '', iCol = 0, troca = 0, iCham = 0, intervaloAte = 0, ultimoIntervalo = Date.now(), fimCham = null, fimInt = null;
  const desenharTopo = ()=>{
    const a = monitorPubAtivos('topo')[0], k = a ? a.id+(a.src?'1':'0')+a.frase : '';
    if(k===chaveTopo) return; chaveTopo = k;
    topo.hidden = !a; tv.classList.toggle('pnt-com-topo', !!a);
    topo.innerHTML = a ? `<span class="pub-tag">Monitor oferecido por</span>${pubLogoHtml(a,'pub-logo')}<b class="pub-frase">${h(a.frase||'')}</b>` : '';
  };
  const desenharCol = forcar=>{
    const lista = monitorPubAtivos('coluna'), esp = pubEspaco(monitorPub,'coluna');
    tv.classList.toggle('pnt-com-coluna', !!lista.length); col.hidden = !lista.length;
    if(!lista.length){ col.innerHTML = ''; chaveCol = ''; return; }
    if(forcar || Date.now()>=troca){ iCol = (iCol+(chaveCol?1:0))%lista.length; troca = Date.now()+Math.max(5, Number(esp.segundos)||20)*1000; }
    const a = lista[iCol%lista.length], link = pubLinkSeguro(a.link), k = a.id+(a.src?'1':'0')+a.frase+link;
    if(k===chaveCol) return; chaveCol = k;
    col.innerHTML = `<span class="pub-tag">Oferecimento</span>${pubLogoHtml(a,'pub-logo')}<b class="pub-frase">${h(a.frase||'')}</b>${a.ramo?`<small>${h(a.ramo)}</small>`:''}${link?'<div class="pub-qr"></div>':''}`;
    pubQr(col.querySelector('.pub-qr'), link);
  };
  const tirar = cls=>{ const el = tv.querySelector('.'+cls); if(el) el.remove(); };
  // Intervalo: de cadaMin em cadaMin minutos, se não tem nome novo na tela nem vídeo passando.
  const talvezIntervalo = ()=>{
    const lista = monitorPubAtivos('intervalo'), esp = pubEspaco(monitorPub,'intervalo');
    if(!lista.length || intervaloAte) return;
    if(Date.now()-ultimoIntervalo < Math.max(1, Number(esp.cadaMin)||5)*60000) return;
    if((tv._festaAte||0) > Date.now() || tv._videoPassando || tv.classList.contains('pn-fechado')) return;
    ultimoIntervalo = Date.now();
    const a = lista[Math.floor(Date.now()/60000)%lista.length], link = pubLinkSeguro(a.link), ms = Math.max(5, Number(esp.segundos)||10)*1000;
    const nomes = [...tv.querySelectorAll('.pnt-pron .pnt-item')].slice(0,3).map(e=>`<span>${h(e.textContent.trim())}</span>`).join('');
    const el = document.createElement('div'); el.className = 'pnt-pub-intervalo';
    el.innerHTML = `<div class="pub-cartaz">${pubLogoHtml(a,'pub-logo')}<div class="pub-tx"><span class="pub-tag">Anúncio</span><b class="pub-frase">${h(a.frase||a.nome||'')}</b>${a.ramo?`<small>${h(a.ramo)}</small>`:''}</div>${link?'<div class="pub-qr"></div>':''}</div>
      <div class="pub-prontos"><b>Prontos</b>${nomes||'<span>—</span>'}</div>`;
    tv.append(el); pubQr(el.querySelector('.pub-qr'), link);
    intervaloAte = Date.now()+ms;
    fimInt = setTimeout(()=>{ intervaloAte = 0; tirar('pnt-pub-intervalo'); }, ms);
  };
  const api = {
    tick(){ if(!topo || !col) return; desenharTopo(); desenharCol(false); talvezIntervalo(); },
    // Nome novo em Pronto: corta o intervalo na hora e mostra o chamado patrocinado, se houver.
    pronto(nome){
      if(intervaloAte){ clearTimeout(fimInt); intervaloAte = 0; tirar('pnt-pub-intervalo'); ultimoIntervalo = Date.now(); }
      const lista = monitorPubAtivos('chamado'); if(!lista.length || !nome) return;
      const a = lista[iCham++ % lista.length], ms = Math.max(3, Number(pubEspaco(monitorPub,'chamado').segundos)||6)*1000;
      tirar('pnt-pub-chamado'); clearTimeout(fimCham);
      const el = document.createElement('div'); el.className = 'pnt-pub-chamado';
      el.innerHTML = `<span class="pub-tag">Pedido pronto!</span><b class="pub-nome">${h(nome)}</b><div class="pub-ofer"><span>oferecido por</span>${pubLogoHtml(a,'pub-logo')}${a.frase?`<b class="pub-frase">${h(a.frase)}</b>`:''}</div>`;
      tv.append(el);
      fimCham = setTimeout(()=>tirar('pnt-pub-chamado'), ms);
    },
    parar(){ clearTimeout(fimCham); clearTimeout(fimInt); tirar('pnt-pub-chamado'); tirar('pnt-pub-intervalo'); }
  };
  return api;
}
// Itens do rodapé que entram no rodízio da faixa, como HTML já escapado, mais a chave para saber se mudou.
function monitorPubRecados(){
  return monitorPubAtivos('rodape').map(a=>({ k:'pub:'+a.id+':'+(a.src?1:0)+':'+(a.frase||''),
    html:`${pubLogoHtml(a,'pub-logo')}<span class="pub-frase">${h(a.frase||a.nome||'')}</span><em class="pub-tag">Anúncio</em>` }));
}
