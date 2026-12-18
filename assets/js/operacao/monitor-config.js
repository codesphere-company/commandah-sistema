/* ============ CONFIGURAR MONITOR DE PEDIDOS ============ */
/* 16/12/2026 noite (dono: "ainda aparece as configurações antigas"; escolheu a tela B do
   https://claude.ai/artifact/TfvHXeb1JD5QKeREPS7dwV): tudo do monitor numa página só. No topo, a galeria dos
   visuais. Embaixo, à esquerda, o que aparece, os recados e este aparelho. À direita, a prévia da TV (presa na tela
   ao rolar, muda na hora) e os anúncios da TV, que antes ficavam só em Marketing.
   O rascunho (mcfg) só vira configuração no Salvar; a prévia lê o rascunho. */
let mcfg = null;          // rascunho em edição
let mcfgPrevia = null;    // api da TV de exemplo (criarMonitorTema com amostra)
const MCFG_CORES = { colunas:['#2B1A14','#5A4038'], numero:['#14211B','#3A4A42'], lanchonete:['#FFF6E5','#C8102E'], placar:['#1C1D21','#3A3B40'], neon:['#1B1424','#3B2A4A'], piscina:['#0A6FB8','#5FB3E8'],
  brasa:['#1A0B05','#E8590C'], giz:['#2E4A3A','#5C3A1E'], fliperama:['#0B0B2B','#FF3DA8'], cinema:['#2A0E0E','#B8860B'] };
// Pedidos de exemplo da prévia: dois prontos, quatro em preparo (dois na fila) e três que já saíram.
function mcfgAmostra(comNovo){
  const agora = Date.now(), m = n=>agora-n*60000;
  const pr = [{ id:'x1', nome:'Helena', st:'pronto', em:m(2) }, { id:'x2', nome:'Fernanda', st:'pronto', em:m(4) }];
  if(comNovo) pr.unshift({ id:'x0'+Date.now(), nome:'Marcos', st:'pronto', em:agora });
  return { lista:[...pr, { id:'x3', nome:'Ana', st:'preparo', em:m(6) }, { id:'x4', nome:'Bruno', st:'preparo', em:m(8) }, { id:'x5', nome:'Mesa 12', st:'pendente', em:m(1) }, { id:'x6', nome:'Carla', st:'pendente', em:m(1) }],
    chamados:[{ id:'x7', nome:'Gustavo' }, { id:'x8', nome:'Mesa 5' }, { id:'x9', nome:'João' }, { id:'x10', nome:'Rita' }, { id:'x11', nome:'Paulo' }, { id:'x12', nome:'Lia' }, { id:'x13', nome:'Mesa 2' }, { id:'x14', nome:'Téo' }] };
}
const MCFG_NOMES = { colunas:'Colunas', numero:'Número grande', lanchonete:'Lanchonete', placar:'Placar', neon:'Neon', piscina:'Piscina', brasa:'Brasa', giz:'Quadro de giz', fliperama:'Fliperama', cinema:'Cinema' };
// Colunas e Número grande dependem do Monitor aberto; aqui a prévia é um desenho simples, com o fundo escolhido.
function mcfgPreviaSimples(v){
  const fundo = mcfg.fundo==='piscina' ? 'mcfg-s-piscina' : 'mcfg-s-brasa', d = mcfgAmostra();
  if(v==='numero') return `<div class="mcfg-s ${fundo} mcfg-s-num"><small>Pronto</small><b>${h(d.lista[0].nome)}</b><span>Pode retirar no balcão</span></div>`;
  const nomes = l=>l.map(o=>`<li>${h(o.nome)}</li>`).join('');
  return `<div class="mcfg-s ${fundo}"><div><small>Em preparo</small><ul>${nomes(d.lista.filter(o=>o.st!=='pronto'))}</ul></div><div class="mcfg-s-pr"><small>Pronto</small><ul>${nomes(d.lista.filter(o=>o.st==='pronto'))}</ul></div></div>`;
}
// 16/12 noite (dono: "não está mudando na hora"): com um "Visual nesta TV" escolhido, a prévia ficava presa nele e
// não mudava ao tocar na galeria. Agora mostra o último que a pessoa mexeu (galeria ou Visual nesta TV).
function mcfgVisualNaPrevia(){ if(mcfg.olhando==='tv' && monitorVisualValido(mcfg.tv)) return mcfg.tv; return mcfg.olhando==='padrao' ? mcfg.visual : (monitorVisualValido(mcfg.tv) ? mcfg.tv : mcfg.visual); }

function openMonitorPedidosConfig(){
  if(!requirePerm('config-sistema')) return;
  const c = state.settings.monitorPedidos||{};
  let ap = 'auto'; try{ ap = localStorage.getItem(MONITOR_APARELHO_CHAVE)||'auto'; }catch(e){}
  monitorFotoNova = null; promoTvSel = null; promoTvRasc = null; mcfgPubSel = null; mcfgPubRasc = null;
  mcfg = { minutes:Number(c.minutes)||10, sound:!!c.sound, visual:monitorVisualPadrao(c), tv:monitorVisualDaTv()||'', recados:c.recados||'',
    ultimos:c.ultimos!==false, ultimosQtd:Math.min(4, Number(c.ultimosQtd)||4), prontosMax:Number(c.prontosMax)||4, ultimosMin:Number(c.ultimosMin)||10, animPronto:c.animPronto||'', fundo:c.fundo||'brasa', aparelho:ap };
  openModal('Configurar Monitor de Pedidos', `<div class="mcfg" id="mcfg">${mcfgHtml()}</div>`);
  document.querySelector('#modalRoot .modal').classList.add('mcfg-modal');
  mcfgDesenharPrevia();
  mcfgCarregarAnuncios();
}
function mcfgHtml(){
  const c = mcfg, sel = (id,ops,v,on)=>`<select id="${id}" onchange="${on}">${ops.map(([k,t])=>`<option value="${h(k)}" ${String(v)===String(k)?'selected':''}>${h(t)}</option>`).join('')}</select>`;
  const chave = (id,on,txt)=>`<label class="mcfg-chave"><span>${txt}</span><input id="${id}" type="checkbox" role="switch" ${on?'checked':''} onchange="mcfgCampo('${id==='mcfgUlt'?'ultimos':'sound'}',this.checked)"></label>`;
  const galeria = MONITOR_VISUAIS.map(([v,t])=>{ const [a,b] = MCFG_CORES[v]||['#333','#666'];
    return `<button type="button" class="mcfg-vis${c.visual===v?' on':''}" aria-pressed="${c.visual===v}" onclick="mcfgCampo('visual',${jsArg(v)},true)"><span class="mcfg-vis-tela" style="background:${a}"><i style="background:${b}"></i><i style="background:${b}"></i></span><span>${h(MCFG_NOMES[v]||t)}</span></button>`; }).join('');
  const anims = MONITOR_ANIMS.map(([k,t])=>`<button type="button" class="mcfg-chip${c.animPronto===k?' on':''}" aria-pressed="${c.animPronto===k}" onclick="mcfgCampo('animPronto',${jsArg(k)},true)">${h(t)}</button>`).join('');
  return `<section class="mcfg-card"><h3>Visual padrão das TVs</h3><div class="mcfg-galeria">${galeria}</div>
      <div class="field mcfg-curto"><label for="mcfgTv">Visual nesta TV</label>${sel('mcfgTv',[['','Usar o padrão'],...MONITOR_VISUAIS],c.tv,"mcfgCampo('tv',this.value)")}<p class="sub">Vale só para este aparelho.</p></div></section>
    <div class="mcfg-cols"><div class="mcfg-col">
      <section class="mcfg-card"><h3>O que aparece na TV</h3>
        <div class="field"><label>Animação quando o pedido fica pronto</label><div class="mcfg-chips">${anims}</div>
          <p class="sub mcfg-linha">Vale para Lanchonete, Placar, Neon e Piscina. “Do visual” usa a de cada um. <button type="button" class="op-btn" onclick="mcfgTestar()">▶ Testar animação</button></p></div>
        <div class="field"><label for="mcfgMin">Tempo que o nome fica em Pronto</label>${sel('mcfgMin',[3,5,10,15,20,30].concat([c.minutes]).filter((v,i,a)=>a.indexOf(v)===i).sort((x,y)=>x-y).map(m=>[m,m+' minutos']),c.minutes,"mcfgCampo('minutes',Number(this.value))")}</div>
        <div class="field mcfg-curto"><label for="mcfgPrMax">Máximo de nomes em Pronto</label>${sel('mcfgPrMax',[2,3,4,5,6].map(n=>[n,n]),c.prontosMax,"mcfgCampo('prontosMax',Number(this.value))")}<p class="sub">Passou disso, os mais antigos vão para os Últimos que saíram.</p></div>
        ${chave('mcfgUlt',c.ultimos,'Mostrar “Últimos que saíram” embaixo do Pronto')}
        <div class="mcfg-dupla"><div class="field"><label for="mcfgQtd">Quantos últimos</label>${sel('mcfgQtd',[2,3,4].map(n=>[n,n]),c.ultimosQtd,"mcfgCampo('ultimosQtd',Number(this.value))")}</div>
          <div class="field"><label for="mcfgUltMin">Ficam nos últimos por</label>${sel('mcfgUltMin',[5,10,15,20,30,60].concat([c.ultimosMin]).filter((v,i,a)=>a.indexOf(v)===i).sort((x,y)=>x-y).map(m=>[m,m+' minutos']),c.ultimosMin,"mcfgCampo('ultimosMin',Number(this.value))")}</div></div>
        <p class="sub">Depois de sair do Pronto, o nome fica nos últimos por esse tempo e some.</p>
        ${chave('mcfgSom',c.sound,'Aviso sonoro quando fica pronto')}</section>
      <section class="mcfg-card"><h3>Recados do rodapé</h3><div class="field"><label for="mcfgRecados" class="mcfg-oculto">Recados</label><textarea id="mcfgRecados" rows="4" maxlength="400" placeholder="Um recado por linha (até 5)" oninput="mcfgCampo('recados',this.value)">${h(c.recados)}</textarea><p class="sub">Um por linha, até 5. A propaganda do Commandah entra junto.</p></div></section>
      <section class="mcfg-card"><h3>Este aparelho e fundo</h3>
        <div class="field"><label for="mcfgAp">Este aparelho</label>${sel('mcfgAp',[['auto','Automático (reconhece Smart TV)'],['fraca','TV ou aparelho fraco (economiza memória)'],['forte','Computador (tudo no máximo)']],c.aparelho,"mcfgCampo('aparelho',this.value)")}<p class="sub">Agora: ${monitorTvFraca()?'modo TV':'modo computador'}.</p></div>
        <div class="field"><label for="monitorFundo">Fundo</label>${sel('monitorFundo',[['brasa','Brasa'],['piscina','Piscina'],['foto','Minha foto']],c.fundo,"mcfgCampo('fundo',this.value)")}<p class="sub">Só no visual Colunas.</p></div>
        <div class="field"><label for="monitorFoto">Foto do fundo</label><input id="monitorFoto" type="file" accept="image/*" onchange="escolherFotoMonitor(this)"><p class="sub" id="monitorFotoMsg">${(state.settings.monitorPedidos||{}).fundoFoto?'Já existe uma foto salva. Escolha outra para trocar.':'Nenhuma foto salva.'}</p></div></section>
    </div><div class="mcfg-col mcfg-dir">
      <section class="mcfg-card"><h3>Como fica <small class="sub" id="mcfgMostrando"></small></h3><div class="mcfg-tela" id="mcfgTela"></div></section>
      <section class="mcfg-card"><div class="mcfg-ads-topo"><h3>Anúncios na TV</h3><button type="button" class="op-btn primary" onclick="mcfgAnuncioNovo()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo anúncio</button></div>
        <div id="mcfgAds"><p class="sub">Carregando os anúncios…</p></div></section>
    </div></div>
    <section class="mcfg-card"><div class="mcfg-ads-topo"><div><h3>Publicidade paga</h3><p class="sub">Espaços para vender a anunciantes de fora. Sem anunciante no ar, nada aparece na TV.</p></div><button type="button" class="op-btn primary" onclick="mcfgPubNovo()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo anunciante</button></div>
      <div id="mcfgPub"><p class="sub">Carregando…</p></div></section>
    <div class="consumer-modal-actions mcfg-acoes"><button type="button" onclick="closeModal()">Voltar</button><button type="button" class="consumer-save" onclick="saveMonitorPedidosConfig()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div>`;
}
// redesenhar=true refaz o formulário (galeria e botões de escolha); campos de digitar só mexem na prévia.
function mcfgCampo(k, v, redesenhar){
  if(!mcfg) return;
  mcfg[k] = v;
  if(k==='visual') mcfg.olhando = 'padrao'; else if(k==='tv') mcfg.olhando = v ? 'tv' : 'padrao';
  if(k==='fundo' && v==='foto' && !monitorFotoNova && !(state.settings.monitorPedidos||{}).fundoFoto) toast('Escolha a foto do fundo logo abaixo.');
  if(redesenhar){ const el = document.getElementById('mcfg'), y = el && el.closest('.modal') ? el.closest('.modal').scrollTop : 0; if(el){ el.innerHTML = mcfgHtml(); el.closest('.modal').scrollTop = y; mcfgDesenharAnuncios(); mcfgDesenharPub(); } mcfgDesenharPrevia(); return; }
  if(k==='tv' || k==='fundo') mcfgDesenharPrevia();
  else if(mcfgPrevia){ mcfgPrevia.recarregarFaixa(); mcfgPrevia.sync(mcfgAmostra()); }
}
function mcfgDesenharPrevia(){
  const box = document.getElementById('mcfgTela'); if(!box) return;
  if(mcfgPrevia){ mcfgPrevia.parar(); mcfgPrevia = null; }
  const v = mcfgVisualNaPrevia();
  const rot = document.getElementById('mcfgMostrando'); if(rot) rot.textContent = '· '+(MCFG_NOMES[v]||v);
  if(!monitorEhTema(v)){ box.innerHTML = mcfgPreviaSimples(v); return; }
  box.innerHTML = monitorTemaHtml(v);
  const tv = box.querySelector('.pn-tv');
  mcfgPrevia = criarMonitorTema(tv, v, { amostra:true, cfg:()=>mcfg });
  mcfgPrevia.sync(mcfgAmostra());
}
// Testar: entra um pedido novo em Pronto, com a animação escolhida.
function mcfgTestar(){
  if(!mcfgPrevia){ toast('A animação aparece nos visuais Lanchonete, Placar, Neon e Piscina.'); return; }
  mcfgPrevia.sync(mcfgAmostra(true));
  setTimeout(()=>{ if(mcfgPrevia) mcfgPrevia.sync(mcfgAmostra()); }, 2600);
}

// Anúncios: a mesma lista de Marketing › Promoções na TV. Ligar e o tempo gravam na hora; editar e criar abrem o editor de lá.
async function mcfgCarregarAnuncios(){
  try{ if(promoTv===null){ promoTv = await promoTvLer(); if(!promoTv) promoTv = { segundos:5, anuncios:[] }; } }
  catch(e){ console.error('[monitor] anúncios', e); const el = document.getElementById('mcfgAds'); if(el) el.innerHTML = '<p class="sub">Não foi possível carregar os anúncios. Confira a internet e abra de novo.</p>'; return; }
  mcfgDesenharAnuncios(); mcfgDesenharPub();
}
function mcfgDesenharAnuncios(){
  const el = document.getElementById('mcfgAds'); if(!el || !promoTv) return;
  const ic = a=>a.tipo==='video' ? '▶' : a.tipo==='arte' ? '▣' : '◧';
  const tipo = a=>a.tipo==='video' ? 'Vídeo · a cada '+(Number(a.cada)||10)+' min' : a.tipo==='arte' ? 'Arte' : 'Produto';
  // O anúncio aberto (Editar ou Novo) mostra o editor de Promoções na TV logo abaixo dele, aqui mesmo.
  const editor = ()=>`<div class="ptv-editor mcfg-editor" id="ptvEditor">${promoTvEditorHtml()}<button type="button" class="mcfg-link" onclick="mcfgAnuncioFechar()">Fechar o editor</button></div>`;
  const linhas = promoTv.anuncios.map(a=>`<div class="mcfg-ad${promoTvSel===a.id?' on':''}"><span class="mcfg-ad-ic" aria-hidden="true">${ic(a)}</span><span class="mcfg-ad-tx"><b>${h(promoTvNome(a))}</b><small>${h(tipo(a))} · ${h(promoTvQuando(a))}</small></span>
    <label class="mcfg-chave mcfg-chave-so"><span class="mcfg-oculto">Ligado</span><input type="checkbox" role="switch" ${a.ligado?'checked':''} onchange="mcfgAnuncioLigar(${jsArg(a.id)},this.checked)"></label>
    <button type="button" class="mcfg-link" onclick="mcfgAnuncioEditar(${jsArg(a.id)})">${promoTvSel===a.id?'Editando':'Editar'}</button></div>${promoTvSel===a.id&&promoTvRasc?editor():''}`).join('') + (promoTvSel==='novo'&&promoTvRasc?editor():'') || '<p class="sub">Nenhum anúncio ainda. Toque em <b>Novo anúncio</b>.</p>';
  el.innerHTML = `<div class="field mcfg-curto"><label for="mcfgSeg">Cada anúncio fica</label><select id="mcfgSeg" onchange="promoTvTempo(this.value)">${PROMO_TV_TEMPOS.map(s=>`<option value="${s}" ${Number(promoTv.segundos||5)===s?'selected':''}>${s} segundos</option>`).join('')}</select></div>
    <div class="mcfg-ads">${linhas}</div><p class="sub">Passam quando não há pedido na tela. O vídeo entra no meio dos pedidos, com os prontos ao lado.</p>`;
  if(promoTvRasc && document.getElementById('ptvTela')) promoTvPrevia();
}
async function mcfgAnuncioLigar(id, on){
  if(!requirePerm('cupons')){ mcfgDesenharAnuncios(); return; }
  const anterior = promoTv;
  promoTv = { ...promoTv, anuncios: promoTv.anuncios.map(a=>a.id===id ? { ...a, ligado:!!on } : a) };
  try{ await promoTvGravarLista(); monitorPromosRecarregar(); toast(on ? 'Anúncio ligado.' : 'Anúncio desligado.'); }
  catch(e){ promoTv = anterior; toast('Não foi possível salvar. Só o dono ou um administrador pode mudar os anúncios.'); }
  mcfgDesenharAnuncios();
}
// 16/12 noite (dono): editar e criar ficam aqui mesmo, sem ir para Marketing.
function mcfgAnuncioEditar(id){
  if(promoTvSel===id){ mcfgAnuncioFechar(); return; }
  mcfgSoltarMarketing(); promoTvAbrir(id, true); mcfgDesenharAnuncios();
  const ed = document.getElementById('ptvEditor'); if(ed) ed.scrollIntoView({ block:'nearest', behavior:'smooth' });
}
function mcfgAnuncioNovo(){
  if(!promoTv){ toast('Espere os anúncios carregarem.'); return; }
  mcfgSoltarMarketing(); promoTvNovo();
  const ed = document.getElementById('ptvEditor'); if(ed) ed.scrollIntoView({ block:'nearest', behavior:'smooth' });
}
function mcfgAnuncioFechar(){ promoTvSel = null; promoTvRasc = null; mcfgDesenharAnuncios(); }
// A tela de Marketing escondida também tem um #ptvEditor; limpa para os ids do editor serem só os daqui.
function mcfgSoltarMarketing(){ const v = document.getElementById('view-cupons'); if(v && !v.classList.contains('active')) v.innerHTML = ''; }

// Revisão do #670 mantida: o visual da TV é por aparelho e avisa se o aparelho não guardou.
function saveMonitorPedidosConfig(){
  if(!requirePerm('config-sistema') || !mcfg) return;
  const antes = state.settings.monitorPedidos||{}, foto = monitorFotoNova||antes.fundoFoto||'';
  if(mcfg.fundo==='foto' && !foto){ toast('Escolha a foto do fundo ou outro fundo.'); return; }
  const tema = monitorEhTema(mcfg.visual);
  // "Calma" também acalma o visual Colunas; as outras deixam o Colunas como estava (ou completo, se estava calmo).
  const animacao = mcfg.animPronto==='calma' ? 'calma' : (antes.animacao && antes.animacao!=='calma' ? antes.animacao : 'completa');
  state.settings.monitorPedidos = { ...antes, minutes:Math.max(1, Number(mcfg.minutes)||10), sound:!!mcfg.sound, animacao, animPronto:mcfg.animPronto,
    ...(tema ? { layout:'colunas', visual:mcfg.visual } : { layout:mcfg.visual==='numero'?'numero':'colunas', visual:'' }), recados:String(mcfg.recados||'').slice(0,400),
    ultimos:!!mcfg.ultimos, ultimosQtd:Math.min(4, Math.max(1, Number(mcfg.ultimosQtd)||4)) /* 16/12 (dono): no máximo 4 */, prontosMax:Math.min(6, Math.max(2, Number(mcfg.prontosMax)||4)), ultimosMin:Math.min(120, Math.max(1, Number(mcfg.ultimosMin)||10)), fundo:mcfg.fundo, fundoFoto:foto };
  const tvGravou = monitorVisualGravarTv(mcfg.tv);
  try{ if(mcfg.aparelho==='auto') localStorage.removeItem(MONITOR_APARELHO_CHAVE); else localStorage.setItem(MONITOR_APARELHO_CHAVE, mcfg.aparelho); }catch(e){}
  if(mcfgPrevia){ mcfgPrevia.parar(); mcfgPrevia = null; }
  monitorFotoNova = null; mcfg = null; save('settings'); closeModal(); renderAll();
  toast(tvGravou ? 'Monitor configurado.' : 'Monitor configurado, mas este aparelho não guardou o "Visual nesta TV". Ele vai usar o visual padrão.');
}

/* ---------- Publicidade paga (monitor-publicidade.js) ----------
   16/12 noite (dono: "cria toda a estrutura"): espaços (ligar, cotas, segundos, preço por mês) e anunciantes (logo,
   frase, link do QR, espaço, período, dias, horário, valor). Grava junto da lista de anúncios da TV, como os anúncios. */
let mcfgPubSel = null, mcfgPubRasc = null;
function mcfgPub(){ const p = promoTv && promoTv.publicidade; return { espacos:Object.assign({}, p && p.espacos), anunciantes:(p && Array.isArray(p.anunciantes)) ? p.anunciantes.slice() : [] }; }
const mcfgReais = n=>'R$ '+(Number(n)||0).toLocaleString('pt-BR', { minimumFractionDigits:0, maximumFractionDigits:2 });
function mcfgPubSituacao(a){
  if(!a.ligado) return ['Desligado','ptv-st-off'];
  if(!pubNoPeriodo(a)) return ['Fora do período','ptv-st-fora'];
  if(!pubEspaco(mcfgPub(), a.espaco).ligado) return ['Espaço desligado','ptv-st-fora'];
  return promoTvNoHorario(a) ? ['No ar','ptv-st-ar'] : ['Fora do horário','ptv-st-fora'];
}
function mcfgDesenharPub(){
  const el = document.getElementById('mcfgPub'); if(!el) return;
  if(!promoTv){ el.innerHTML = '<p class="sub">Carregando…</p>'; return; }
  const pub = mcfgPub(), ocup = k=>pub.anunciantes.filter(a=>a.espaco===k && a.ligado && pubNoPeriodo(a)).length;
  let lotado = 0;
  const linhas = PUB_ESPACOS.map(([k,nome,desc])=>{ const e = pubEspaco(pub,k); if(e.ligado) lotado += (Number(e.cotas)||0)*(Number(e.preco)||0);
    return `<tr><td><label class="mcfg-chave mcfg-chave-so"><span class="mcfg-oculto">Ligar ${h(nome)}</span><input type="checkbox" role="switch" data-pub="${k}" data-c="ligado" ${e.ligado?'checked':''}></label></td>
      <td><b>${h(nome)}</b><small>${h(desc)}</small></td>
      <td><input type="number" min="0" max="20" data-pub="${k}" data-c="cotas" value="${Number(e.cotas)||0}" aria-label="Cotas de ${h(nome)}"></td>
      <td>${k==='topo'?'<span class="sub">fixo</span>':`<input type="number" min="3" max="120" data-pub="${k}" data-c="segundos" value="${Number(e.segundos)||0}" aria-label="Segundos de ${h(nome)}">`}${k==='intervalo'?`<small>a cada <input type="number" min="1" max="60" data-pub="${k}" data-c="cadaMin" value="${Number(e.cadaMin)||5}" aria-label="Minutos entre intervalos"> min</small>`:''}</td>
      <td><input type="number" min="0" step="10" data-pub="${k}" data-c="preco" value="${Number(e.preco)||0}" aria-label="Preço por mês de ${h(nome)}"></td>
      <td>${ocup(k)}/${Number(e.cotas)||0}</td></tr>`; }).join('');
  const noAr = pub.anunciantes.filter(a=>mcfgPubSituacao(a)[0]==='No ar'||mcfgPubSituacao(a)[0]==='Fora do horário');
  const receita = noAr.reduce((t,a)=>t+(Number(a.valor)||0),0);
  const nomeEsp = k=>(PUB_ESPACOS.find(e=>e[0]===k)||[,k])[1];
  const editor = ()=>`<div class="mcfg-editor mcfg-pub-ed">${mcfgPubEditorHtml()}</div>`;
  const anunc = pub.anunciantes.map(a=>{ const [st,c] = mcfgPubSituacao(a), logo = (monitorPubLogos[a.id]||{}).src;
    return `<div class="mcfg-ad${mcfgPubSel===a.id?' on':''}"><span class="mcfg-ad-ic" aria-hidden="true">${logo?`<img src="${h(logo)}" alt="">`:h(String(a.nome||'?').slice(0,1))}</span>
      <span class="mcfg-ad-tx"><b>${h(a.nome||'')}</b><small>${h(nomeEsp(a.espaco))} · ${h(mcfgReais(a.valor))}/mês${a.fim?' · até '+h(a.fim.split('-').reverse().join('/')):''}</small></span>
      <span class="ptv-st ${c}">${st}</span><button type="button" class="mcfg-link" onclick="mcfgPubEditar(${jsArg(a.id)})">${mcfgPubSel===a.id?'Editando':'Editar'}</button></div>${mcfgPubSel===a.id&&mcfgPubRasc?editor():''}`; }).join('')
    + (mcfgPubSel==='novo'&&mcfgPubRasc?editor():'') || (mcfgPubSel==='novo'?'':'<p class="sub">Nenhum anunciante ainda. A TV não mostra nenhum espaço.</p>');
  el.innerHTML = `<div class="mcfg-pub-resumo"><span><b>${noAr.length}</b> anunciante${noAr.length===1?'':'s'} no contrato</span><span>Recebendo <b>${h(mcfgReais(receita))}</b>/mês</span><span>Lotado daria <b>${h(mcfgReais(lotado))}</b>/mês</span></div>
    <div class="mcfg-tabela"><table class="mcfg-pub-esp"><thead><tr><th>Ligado</th><th>Espaço</th><th>Cotas</th><th>Segundos</th><th>R$/mês</th><th>Ocupadas</th></tr></thead><tbody>${linhas}</tbody></table></div>
    <p class="mcfg-linha"><button type="button" class="op-btn" onclick="mcfgPubSalvarEspacos()">Salvar espaços</button><span class="sub">Preço de cada cota por mês. Comece com estes valores e ajuste depois de falar com 3 anunciantes.</span></p>
    <h4 class="mcfg-sub">Anunciantes</h4><div class="mcfg-ads">${anunc}</div>`;
}
function mcfgPubEditorHtml(){
  const a = mcfgPubRasc; if(!a) return '';
  const esp = PUB_ESPACOS.map(([k,n])=>`<option value="${k}" ${a.espaco===k?'selected':''}>${h(n)}</option>`).join('');
  const dias = PROMO_TV_DIAS.map((d,i)=>{ const on = !a.dias.length || a.dias.includes(i); return `<button type="button" class="ptv-dia${on?' on':''}" aria-pressed="${on}" onclick="mcfgPubDia(${i})">${d}</button>`; }).join('');
  const inp = (id,campo,rot,extra)=>`<div class="field"><label for="${id}">${rot}</label><input id="${id}" ${extra||''} value="${h(a[campo]==null?'':String(a[campo]))}" oninput="mcfgPubCampo('${campo}',this.value)"></div>`;
  return `<div class="mcfg-pub-form">
    <div class="mcfg-dupla">${inp('pubNome','nome','Anunciante','maxlength="40" placeholder="Ex.: Ótica do Centro"')}${inp('pubRamo','ramo','Ramo','maxlength="30" placeholder="Ex.: ótica"')}</div>
    <div class="mcfg-dupla"><div class="field"><label for="pubEsp">Espaço</label><select id="pubEsp" onchange="mcfgPubCampo('espaco',this.value)">${esp}</select></div>${inp('pubValor','valor','Valor por mês (R$)','inputmode="decimal" placeholder="Ex.: 150"')}</div>
    ${inp('pubFrase','frase','Frase','maxlength="60" placeholder="Ex.: Óculos completo a partir de R$ 199"')}
    ${inp('pubLink','link','Link do QR (site ou WhatsApp, opcional)','maxlength="200" placeholder="https://wa.me/55..."')}
    <div class="field"><label for="pubLogo">Logo (imagem)</label><input id="pubLogo" type="file" accept="image/*" onchange="mcfgPubLogo(this)"><p class="sub" id="pubLogoMsg">${a.src?'Logo pronto. Escolha outro para trocar.':'Sem logo, a TV mostra o nome do anunciante.'}</p></div>
    <div class="mcfg-dupla"><div class="field"><label for="pubIni">Começa em</label><input id="pubIni" type="date" value="${h(a.inicio||'')}" onchange="mcfgPubCampo('inicio',this.value)"></div><div class="field"><label for="pubFim">Termina em</label><input id="pubFim" type="date" value="${h(a.fim||'')}" onchange="mcfgPubCampo('fim',this.value)"></div></div>
    <div class="field"><label>Dias</label><div class="ptv-dias">${dias}</div></div>
    <div class="mcfg-dupla"><div class="field"><label for="pubDe">Das</label><input id="pubDe" type="time" value="${h(a.de||'')}" onchange="mcfgPubCampo('de',this.value)"></div><div class="field"><label for="pubAte">Às</label><input id="pubAte" type="time" value="${h(a.ate||'')}" onchange="mcfgPubCampo('ate',this.value)"></div></div>
    <label class="mcfg-chave"><span>Ligado</span><input type="checkbox" role="switch" ${a.ligado?'checked':''} onchange="mcfgPubCampo('ligado',this.checked)"></label>
    <div class="mcfg-linha">${a.id!=='novo'?`<button type="button" class="ptv-excluir" onclick="mcfgPubExcluir()"><span class="b-ic" aria-hidden="true">${ICN.trash}</span> Excluir</button>`:''}<button type="button" class="mcfg-link" onclick="mcfgPubFechar()">Fechar</button><button type="button" class="consumer-save" onclick="mcfgPubSalvar()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar anunciante</button></div></div>`;
}
function mcfgPubNovo(){
  if(!promoTv){ toast('Espere carregar.'); return; }
  mcfgPubSel = 'novo'; mcfgPubRasc = { id:'novo', nome:'', ramo:'', espaco:'rodape', frase:'', link:'', valor:'', inicio:'', fim:'', dias:[], de:'', ate:'', ligado:true, src:'', srcNova:false };
  mcfgDesenharPub(); const n = document.getElementById('pubNome'); if(n){ n.scrollIntoView({ block:'nearest', behavior:'smooth' }); n.focus(); }
}
function mcfgPubEditar(id){
  if(mcfgPubSel===id){ mcfgPubFechar(); return; }
  const a = mcfgPub().anunciantes.find(x=>x.id===id); if(!a) return;
  mcfgPubSel = id; mcfgPubRasc = Object.assign({}, a, { dias:Array.isArray(a.dias)?a.dias.slice():[], valor:a.valor?String(a.valor).replace('.',','):'', src:(monitorPubLogos[id]||{}).src||'', srcNova:false });
  mcfgDesenharPub();
  if(a.img && !mcfgPubRasc.src) promoTvLerArte(id).then(src=>{ monitorPubLogos[id] = { img:a.img, src }; if(mcfgPubRasc && mcfgPubRasc.id===id && !mcfgPubRasc.srcNova){ mcfgPubRasc.src = src; mcfgDesenharPub(); } }).catch(()=>{});
}
function mcfgPubFechar(){ mcfgPubSel = null; mcfgPubRasc = null; mcfgDesenharPub(); }
function mcfgPubCampo(k, v){ if(mcfgPubRasc) mcfgPubRasc[k] = v; }
function mcfgPubDia(i){
  const a = mcfgPubRasc; if(!a) return;
  const todos = !a.dias.length ? [0,1,2,3,4,5,6] : a.dias.slice(), j = todos.indexOf(i);
  if(j>=0) todos.splice(j,1); else todos.push(i);
  a.dias = todos.length===7 ? [] : todos.sort();
  if(!todos.length){ a.dias = [i]; toast('Deixe pelo menos um dia.'); }
  mcfgDesenharPub();
}
// Logo: reduzido a 480 px, até cerca de 120 KB (a TV baixa uma vez e guarda).
async function mcfgPubLogo(input){
  const msg = document.getElementById('pubLogoMsg'), f = input.files && input.files[0]; if(!f || !mcfgPubRasc) return;
  if(!f.type.startsWith('image/') || f.size>25*1024*1024){ input.value=''; msg.textContent = 'Escolha uma imagem de até 25 MB.'; return; }
  const url = URL.createObjectURL(f);
  try{
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 480/Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth*k)); cv.height = Math.max(1, Math.round(img.naturalHeight*k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    let dado = cv.toDataURL('image/png'); if(dado.length>160000){ for(const q of [.85,.7,.55]){ dado = cv.toDataURL('image/jpeg', q); if(dado.length<=160000) break; } }
    mcfgPubRasc.src = dado; mcfgPubRasc.srcNova = true; msg.textContent = 'Logo pronto. Toque em Salvar anunciante.';
  }catch(e){ input.value=''; msg.textContent = 'Não foi possível ler esta imagem. Tente outra.'; }
  finally{ URL.revokeObjectURL(url); }
}
async function mcfgPubGravar(pub, okMsg){
  if(!requirePerm('cupons')) return false;
  const anterior = promoTv; promoTv = Object.assign({}, promoTv, { publicidade:pub });
  try{ await promoTvGravarLista(); monitorPromosRecarregar(); if(okMsg) toast(okMsg); return true; }
  catch(e){ promoTv = anterior; console.error('[publicidade] salvar', e); toast('Não foi possível salvar. Só o dono ou um administrador pode mudar a publicidade.'); return false; }
}
async function mcfgPubSalvarEspacos(){
  const pub = mcfgPub(), num = (v,min,max)=>Math.min(max, Math.max(min, Number(v)||0));
  document.querySelectorAll('#mcfgPub [data-pub]').forEach(inp=>{
    const k = inp.dataset.pub, c = inp.dataset.c, e = pub.espacos[k] = Object.assign({}, pubEspaco(pub,k));
    if(c==='ligado') e.ligado = inp.checked;
    else if(c==='cotas') e.cotas = num(inp.value,0,20);
    else if(c==='segundos') e.segundos = num(inp.value,3,120);
    else if(c==='cadaMin') e.cadaMin = num(inp.value,1,60);
    else if(c==='preco') e.preco = Math.round(num(inp.value,0,100000)*100)/100;
  });
  if(await mcfgPubGravar(pub, 'Espaços de publicidade salvos.')) mcfgDesenharPub();
}
async function mcfgPubSalvar(){
  const a = mcfgPubRasc; if(!a) return;
  const nome = String(a.nome||'').trim(); if(!nome){ toast('Escreva o nome do anunciante.'); return; }
  if(!PUB_ESPACOS.some(e=>e[0]===a.espaco)){ toast('Escolha o espaço.'); return; }
  const link = String(a.link||'').trim(); if(link && !pubLinkSeguro(link)){ toast('O link do QR precisa começar com https://'); return; }
  if(a.inicio && a.fim && a.fim < a.inicio){ toast('A data de término é antes do começo.'); return; }
  if((a.de && promoTvMin(a.de)==null) || (a.ate && promoTvMin(a.ate)==null) || (!!a.de !== !!a.ate)){ toast('Preencha as duas horas (das e às) ou deixe as duas vazias.'); return; }
  const pub = mcfgPub(), novo = a.id==='novo', id = novo ? 'pub-'+uid() : a.id, antes = pub.anunciantes.find(x=>x.id===id);
  const ramo = String(a.ramo||'').trim().toLowerCase();
  // Regra das maquetes: um anunciante por ramo em cada espaço (ex.: duas óticas no rodapé brigam pelo cliente).
  if(ramo && a.ligado && pub.anunciantes.some(x=>x.id!==id && x.ligado && x.espaco===a.espaco && String(x.ramo||'').trim().toLowerCase()===ramo && pubNoPeriodo(x))
    && !(await confirmarAcao('Já tem um anunciante do ramo "'+a.ramo+'" neste espaço. Salvar mesmo assim?'))) return;
  const esp = pubEspaco(pub, a.espaco), ocupadas = pub.anunciantes.filter(x=>x.id!==id && x.ligado && x.espaco===a.espaco && pubNoPeriodo(x)).length;
  if(a.ligado && ocupadas >= (Number(esp.cotas)||0)) toast('Este espaço já está com as cotas cheias: o anunciante novo só aparece quando abrir vaga.');
  const valor = Number(String(a.valor||'').replace(/\./g,'').replace(',','.'))||0;
  const item = { id, nome:nome.slice(0,40), ramo:String(a.ramo||'').trim().slice(0,30), espaco:a.espaco, frase:String(a.frase||'').trim().slice(0,60), link:pubLinkSeguro(link),
    valor:Math.round(valor*100)/100, inicio:a.inicio||'', fim:a.fim||'', dias:a.dias.slice(), de:a.de||'', ate:a.ate||'', ligado:!!a.ligado,
    img: a.srcNova ? uid() : (antes && antes.img) || '' };
  if(!requirePerm('cupons')) return;
  try{ if(a.srcNova && a.src) await storageApi.set(PROMO_TV_IMG+id, JSON.stringify({ src:a.src })); }
  catch(e){ console.error('[publicidade] logo', e); toast('Não foi possível enviar o logo. Confira a internet.'); return; }
  pub.anunciantes = novo ? pub.anunciantes.concat(item) : pub.anunciantes.map(x=>x.id===id ? item : x);
  if(await mcfgPubGravar(pub, 'Anunciante salvo. A TV troca em até 1 minuto.')){
    if(a.srcNova && a.src) monitorPubLogos[id] = { img:item.img, src:a.src };
    logAction((novo?'Anunciante criado: ':'Anunciante alterado: ')+item.nome);
    mcfgPubSel = null; mcfgPubRasc = null; mcfgDesenharPub();
  }
}
async function mcfgPubExcluir(){
  const a = mcfgPubRasc; if(!a || a.id==='novo') return;
  if(!(await confirmarAcao('Excluir o anunciante "'+a.nome+'"? Ele sai da TV.'))) return;
  const pub = mcfgPub(); pub.anunciantes = pub.anunciantes.filter(x=>x.id!==a.id);
  if(await mcfgPubGravar(pub, 'Anunciante excluído.')){
    storageApi.set(PROMO_TV_IMG+a.id, 'null').catch(()=>{}); delete monitorPubLogos[a.id];
    logAction('Anunciante excluído: '+a.nome);
    mcfgPubSel = null; mcfgPubRasc = null; mcfgDesenharPub();
  }
}
