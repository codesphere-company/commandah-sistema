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
  monitorFotoNova = null; promoTvSel = null; promoTvRasc = null;
  mcfg = { minutes:Number(c.minutes)||10, sound:!!c.sound, visual:monitorVisualPadrao(c), tv:monitorVisualDaTv()||'', recados:c.recados||'',
    ultimos:c.ultimos!==false, ultimosQtd:Number(c.ultimosQtd)||5, ultimosMin:Number(c.ultimosMin)||10, animPronto:c.animPronto||'', fundo:c.fundo||'brasa', aparelho:ap };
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
        ${chave('mcfgUlt',c.ultimos,'Mostrar “Últimos que saíram” embaixo do Pronto')}
        <div class="mcfg-dupla"><div class="field"><label for="mcfgQtd">Quantos últimos</label>${sel('mcfgQtd',[3,4,5,6,8].map(n=>[n,n]),c.ultimosQtd,"mcfgCampo('ultimosQtd',Number(this.value))")}</div>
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
    <div class="consumer-modal-actions mcfg-acoes"><button type="button" onclick="closeModal()">Voltar</button><button type="button" class="consumer-save" onclick="saveMonitorPedidosConfig()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div>`;
}
// redesenhar=true refaz o formulário (galeria e botões de escolha); campos de digitar só mexem na prévia.
function mcfgCampo(k, v, redesenhar){
  if(!mcfg) return;
  mcfg[k] = v;
  if(k==='visual') mcfg.olhando = 'padrao'; else if(k==='tv') mcfg.olhando = v ? 'tv' : 'padrao';
  if(k==='fundo' && v==='foto' && !monitorFotoNova && !(state.settings.monitorPedidos||{}).fundoFoto) toast('Escolha a foto do fundo logo abaixo.');
  if(redesenhar){ const el = document.getElementById('mcfg'), y = el && el.closest('.modal') ? el.closest('.modal').scrollTop : 0; if(el){ el.innerHTML = mcfgHtml(); el.closest('.modal').scrollTop = y; mcfgDesenharAnuncios(); } mcfgDesenharPrevia(); return; }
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
  mcfgDesenharAnuncios();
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
    ultimos:!!mcfg.ultimos, ultimosQtd:Math.min(8, Math.max(1, Number(mcfg.ultimosQtd)||5)), ultimosMin:Math.min(120, Math.max(1, Number(mcfg.ultimosMin)||10)), fundo:mcfg.fundo, fundoFoto:foto };
  const tvGravou = monitorVisualGravarTv(mcfg.tv);
  try{ if(mcfg.aparelho==='auto') localStorage.removeItem(MONITOR_APARELHO_CHAVE); else localStorage.setItem(MONITOR_APARELHO_CHAVE, mcfg.aparelho); }catch(e){}
  if(mcfgPrevia){ mcfgPrevia.parar(); mcfgPrevia = null; }
  monitorFotoNova = null; mcfg = null; save('settings'); closeModal(); renderAll();
  toast(tvGravou ? 'Monitor configurado.' : 'Monitor configurado, mas este aparelho não guardou o "Visual nesta TV". Ele vai usar o visual padrão.');
}
