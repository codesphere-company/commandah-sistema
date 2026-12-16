/* ============ PROMOÇÕES NA TV ============ */
/* 13/12/2026 (pedido do dono, visual B: lista e prévia da TV ao lado): o dono cadastra os anúncios que passam no
   Monitor de Pedidos e na TV da cozinha, sem depender de publicação. Cada anúncio é "do produto" (foto do cadastro,
   nome, preço e preço de promoção opcional) ou "arte pronta" (imagem feita no Canva/celular), com dias da semana,
   horário e chave de ligar.
   Guardado fora das configurações (que todo aparelho baixa): cantina2:promocoesTv (a lista) e uma linha por arte em
   cantina2:promoTvImg:<id>. Só a TV baixa as artes, e só quando mudam (campo img = marca da versão da arte).
   Migration 20270106000000_promocoes_tv.sql põe as duas na classe 'catalogo' (a TV lê; só admin/dono grava). */
const PROMO_TV_CHAVE = 'cantina2:promocoesTv';
const PROMO_TV_IMG = 'cantina2:promoTvImg:';
const PROMO_TV_DIAS = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const PROMO_TV_TEMPOS = [5, 8, 10, 15];
/* 15/12/2026 (pedido do dono, visual A): tipo Vídeo. O arquivo vai para o Storage (bucket propaganda-tv, pasta do
   estabelecimento; migration 20270112000000). A TV toca em tela cheia a cada N minutos (campo cada) e guarda o
   vídeo no aparelho (Cache Storage), baixando de novo só quando o arquivo muda (o caminho tem a versão). */
const PROMO_TV_VIDEO_BUCKET = 'propaganda-tv';
const PROMO_TV_VIDEO_CADA = [5, 10, 15, 20, 30, 60];
const PROMO_TV_VIDEO_MAX = 150*1024*1024;
let promoTv = null;            // { segundos, anuncios:[...] } como está no banco
let promoTvArtes = {};         // id do anúncio -> { img, src } (artes já baixadas nesta tela)
let promoTvSel = null;         // id do anúncio aberto no painel ('novo' = ainda não salvo)
let promoTvRasc = null;        // cópia em edição do anúncio aberto
let promoTvCarregando = false;

// Lê a lista do banco. Sem lista ainda (estabelecimento que nunca salvou), devolve null.
async function promoTvLer(){
  if(typeof storageApi!=='object' || !storageApi || typeof storageApi.get!=='function') return null;
  const r = await storageApi.get(PROMO_TV_CHAVE);
  if(!r || !r.value || r.value==='null') return null;
  try{ const j = JSON.parse(r.value); return j && Array.isArray(j.anuncios) ? j : null; }catch(e){ return null; }
}
async function promoTvLerArte(id){
  const r = await storageApi.get(PROMO_TV_IMG+id);
  if(!r || !r.value || r.value==='null') return '';
  try{ const j = JSON.parse(r.value); return j && typeof j.src==='string' && /^data:image\//.test(j.src) ? j.src : ''; }catch(e){ return ''; }
}
function promoTvMin(hhmm){ const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm||'')); return m ? Number(m[1])*60+Number(m[2]) : null; }
// O anúncio está no horário agora? Sem dias marcados = todos os dias; sem horário = o dia todo.
// Horário que passa da meia-noite (ex.: 18:00 às 02:00) vale; a parte depois da meia-noite conta do dia em que começou.
function promoTvNoHorario(a, agora){
  const d = agora || new Date(), dias = Array.isArray(a.dias) && a.dias.length ? a.dias.map(Number) : [0,1,2,3,4,5,6];
  const de = promoTvMin(a.de), ate = promoTvMin(a.ate), m = d.getHours()*60+d.getMinutes(), hoje = d.getDay(), ontem = (hoje+6)%7;
  if(de==null || ate==null || de===ate) return dias.includes(hoje);
  if(de < ate) return dias.includes(hoje) && m>=de && m<ate;
  return (dias.includes(hoje) && m>=de) || (dias.includes(ontem) && m<ate);
}
function promoTvSituacao(a){
  if(!a.ligado) return { t:'Desligado', c:'ptv-st-off' };
  if(a.tipo==='produto' && !(state.products||[]).some(p=>p.id===a.productId)) return { t:'Produto apagado', c:'ptv-st-fora' };
  return promoTvNoHorario(a) ? { t:'No ar', c:'ptv-st-ar' } : { t:'Fora do horário', c:'ptv-st-fora' };
}
function promoTvQuando(a){
  const dias = Array.isArray(a.dias) && a.dias.length && a.dias.length<7 ? a.dias.slice().sort().map(d=>PROMO_TV_DIAS[d]).join(', ') : 'Todos os dias';
  const de = promoTvMin(a.de), ate = promoTvMin(a.ate);
  return dias + (de!=null && ate!=null && de!==ate ? ' · '+a.de+' às '+a.ate : ' · o dia todo');
}
function promoTvNome(a){
  if(a.tipo==='produto'){ const p = (state.products||[]).find(x=>x.id===a.productId); return p ? p.name : (a.nome||'Produto apagado'); }
  return a.nome || (a.tipo==='video' ? 'Vídeo sem nome' : 'Arte sem nome');
}
// O que o anúncio de produto mostra na TV. Usado pela TV (monitor-pedidos.js) e pela prévia desta tela.
function promoTvProduto(a){
  const p = (state.products||[]).find(x=>x.id===a.productId); if(!p) return null;
  const normal = Number(p.price)||0, promo = Number(a.precoPromo)||0, temPromo = promo>0 && promo<normal;
  return { nome:p.name, foto:p.image||'', preco: temPromo ? promo : normal, antigo: temPromo ? normal : 0, frase: String(a.frase||'').trim() };
}

/* 16/12 noite (dono: "quero editar ali mesmo"): o editor de anúncio também abre dentro do Configurar do Monitor de
   Pedidos (monitor-config.js). As ações daqui redesenham onde o editor estiver aberto. */
function promoTvRedesenhar(){
  if(document.getElementById('mcfgAds') && typeof mcfgDesenharAnuncios==='function'){ mcfgDesenharAnuncios(); return; }
  renderPromocoesTv();
}
async function renderPromocoesTv(){
  const el = document.getElementById('view-cupons'); if(!el) return;
  if(promoTv===null && !promoTvCarregando){
    promoTvCarregando = true;
    el.innerHTML = promoTvMoldura('<div class="ptv-vazio">Carregando os anúncios…</div>', '');
    try{ promoTv = await promoTvLer(); if(!promoTv) promoTv = await promoTvTrazerDoSite(); }
    catch(e){ console.error('[promo-tv] ler', e); promoTvCarregando = false; el.innerHTML = promoTvMoldura('<div class="ptv-vazio">Não foi possível carregar os anúncios. Confira a internet e abra de novo.</div>', ''); return; }
    promoTvCarregando = false;
    if(!promoTv) promoTv = { segundos:5, anuncios:[] };
    if(!promoTvSel && promoTv.anuncios.length) promoTvAbrir(promoTv.anuncios[0].id, true);
    if(marketingSub==='tv' && activeView==='cupons') renderPromocoesTv();
    return;
  }
  if(promoTvCarregando) return;
  const lista = promoTv.anuncios;
  const linhas = lista.map(a=>{
    const s = promoTvSituacao(a), arte = promoTvArtes[a.id] && promoTvArtes[a.id].src, prod = a.tipo==='produto' ? promoTvProduto(a) : null;
    const mini = a.tipo==='video' ? '<span>▶</span>' : a.tipo==='arte' ? (arte ? `<img src="${h(arte)}" alt="">` : '') : (prod && prod.foto ? `<img src="${h(prod.foto)}" alt="">` : `<span>${h((prod&&prod.nome||'?').slice(0,1))}</span>`);
    return `<button type="button" class="ptv-item${promoTvSel===a.id?' on':''}" onclick="promoTvAbrir(${jsArg(a.id)})"><span class="ptv-mini">${mini}</span>
      <span class="ptv-item-tx"><b>${h(promoTvNome(a))}</b><small>${a.tipo==='video'?'Vídeo · a cada '+(Number(a.cada)||10)+' min':a.tipo==='arte'?'Arte pronta':'Do produto'} · ${h(promoTvQuando(a))}</small></span>
      <span class="ptv-st ${s.c}">${s.t}</span></button>`;
  }).join('') || '<div class="ptv-vazio">Nenhum anúncio ainda. Toque em <b>Novo</b> para criar o primeiro.</div>';
  const esquerda = `<div class="ptv-lista"><div class="ptv-lista-topo"><b>Anúncios</b><button type="button" class="op-btn primary" onclick="promoTvNovo()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo</button></div><div class="ptv-itens">${linhas}</div></div>`;
  const tempo = `<label class="ptv-tempo">Cada anúncio fica <select id="ptvSegundos" onchange="promoTvTempo(this.value)">${PROMO_TV_TEMPOS.map(s=>`<option value="${s}" ${Number(promoTv.segundos||5)===s?'selected':''}>${s} s</option>`).join('')}</select> na tela</label>`;
  el.innerHTML = promoTvMoldura(`<div class="ptv-corpo">${esquerda}<div class="ptv-editor" id="ptvEditor">${promoTvEditorHtml()}</div></div>`, tempo, lista.length);
  promoTvPrevia();
}
function promoTvMoldura(corpo, tempo, n){
  return `<div class="workspace-gray"><section class="op-window"><header class="op-titlebar"><span>Promoções na TV</span><span class="op-controls"><button type="button" onclick="closeOperationalWindow()" aria-label="Fechar" title="Fechar">${ICN.x}</button></span></header>${marketingAbasHtml()}
    <div class="op-toolbar"><div class="ptv-ajuda"><b>Anúncios na TV</b><p class="sub">Passam no Monitor de Pedidos e na TV da cozinha quando não há pedido na tela ou a cozinha está fechada.</p></div><div class="op-toolbar-spacer"></div>${tempo}</div>
    ${corpo}<footer class="op-footer"><span>Anúncios: ${Number(n)||0}</span><span></span></footer></section></div>`;
}
function promoTvEditorHtml(){
  const a = promoTvRasc;
  if(!a) return '<div class="ptv-vazio">Escolha um anúncio na lista ou toque em <b>Novo</b>.</div>';
  const prods = (state.products||[]).filter(p=>p.active!==false).slice().sort((x,y)=>String(x.name).localeCompare(String(y.name),'pt-BR'));
  const p = a.tipo==='produto' ? (state.products||[]).find(x=>x.id===a.productId) : null;
  const tipo = (k,t)=>`<button type="button" role="tab" aria-selected="${a.tipo===k}" class="${a.tipo===k?'on':''}" onclick="promoTvCampo('tipo',${jsArg(k)})">${t}</button>`;
  const campos = a.tipo==='video'
    ? `<div class="field"><label for="ptvNome">Nome do anúncio</label><input id="ptvNome" maxlength="40" value="${h(a.nome||'')}" placeholder="Ex.: Vídeo do clube" oninput="promoTvCampo('nome',this.value,true)"></div>
       <div class="field"><label for="ptvVideo">Vídeo (MP4, até 150 MB)</label><input id="ptvVideo" type="file" accept="video/mp4,video/webm" onchange="promoTvEscolherVideo(this)"><p class="sub" id="ptvVideoMsg">${a.arquivoNovo?h(a.arquivoNovo.name)+' pronto. Toque em Salvar.':a.arquivo?'Vídeo salvo. Escolha outro para trocar.':'Vídeo deitado (16:9), em MP4.'}</p></div>
       <div class="field"><label for="ptvCada">Entra a cada</label><select id="ptvCada" onchange="promoTvCampo('cada',Number(this.value),true)">${PROMO_TV_VIDEO_CADA.map(m=>`<option value="${m}" ${Number(a.cada||10)===m?'selected':''}>${m} min</option>`).join('')}</select></div>
       <label class="ptv-ligar"><input type="checkbox" ${a.som!==false?'checked':''} onchange="promoTvCampo('som',this.checked,true)"> Tela cheia, com som</label>
       <label class="ptv-ligar"><input type="checkbox" ${a.pular!==false?'checked':''} onchange="promoTvCampo('pular',this.checked,true)"> Esperar se tiver número sendo chamado</label>`
    : a.tipo==='produto'
    ? `<div class="field"><label for="ptvProduto">Produto</label><select id="ptvProduto" onchange="promoTvCampo('productId',this.value)"><option value="">Escolha o produto</option>${prods.map(x=>`<option value="${h(x.id)}" ${x.id===a.productId?'selected':''}>${h(x.name)}</option>`).join('')}</select>${p && !p.image ? '<p class="sub">Este produto não tem foto. Na TV fica só o nome e o preço. A foto entra em Produtos › Editar.</p>' : ''}</div>
       <div class="row"><div class="field"><label>Preço normal</label><input value="${p?h(fmt(p.price)):''}" disabled></div><div class="field"><label for="ptvPromo">Preço da promoção (opcional)</label><input id="ptvPromo" inputmode="decimal" value="${Number(a.precoPromo)?h(String(a.precoPromo).replace('.',',')):''}" placeholder="Ex.: 14,90" oninput="promoTvCampo('precoPromo',this.value,true)"></div></div>
       <div class="field"><label for="ptvFrase">Frase (opcional)</label><input id="ptvFrase" maxlength="40" value="${h(a.frase||'')}" placeholder="Ex.: Só hoje na brasa!" oninput="promoTvCampo('frase',this.value,true)"></div>`
    : `<div class="field"><label for="ptvNome">Nome do anúncio</label><input id="ptvNome" maxlength="40" value="${h(a.nome||'')}" placeholder="Ex.: Chapa completa" oninput="promoTvCampo('nome',this.value,true)"></div>
       <div class="field"><label for="ptvArte">Arte (imagem)</label><input id="ptvArte" type="file" accept="image/*" onchange="promoTvEscolherArte(this)"><p class="sub" id="ptvArteMsg">${a.src?'Arte pronta. Escolha outra para trocar.':'Use imagem deitada (16:9), feita no Canva ou no celular.'}</p></div>`;
  const dias = PROMO_TV_DIAS.map((d,i)=>{ const on = !a.dias.length || a.dias.includes(i); return `<button type="button" class="ptv-dia${on?' on':''}" aria-pressed="${on}" onclick="promoTvDia(${i})">${d}</button>`; }).join('');
  return `<div class="ptv-editor-topo"><b>${a.id==='novo'?'Novo anúncio':h(promoTvNome(a))}</b><label class="ptv-ligar"><input type="checkbox" ${a.ligado?'checked':''} onchange="promoTvCampo('ligado',this.checked)"> Ligado</label></div>
    <div class="ptv-editor-corpo"><div class="ptv-form">
      <div class="ag-seg" role="tablist" aria-label="Tipo do anúncio">${tipo('produto','Do produto')}${tipo('arte','Arte pronta')}${tipo('video','Vídeo')}</div>
      ${campos}
      <div class="field"><label>Dias</label><div class="ptv-dias">${dias}</div></div>
      <div class="row"><div class="field"><label for="ptvDe">Das</label><input id="ptvDe" type="time" value="${h(a.de||'')}" onchange="promoTvCampo('de',this.value,true)"></div><div class="field"><label for="ptvAte">Às</label><input id="ptvAte" type="time" value="${h(a.ate||'')}" onchange="promoTvCampo('ate',this.value,true)"></div></div>
      <p class="sub">Sem horário, passa o dia todo.</p>
    </div><div class="ptv-lado"><span class="ptv-lado-tit">Como fica na TV</span><div class="ptv-tela" id="ptvTela"></div><p class="sub" id="ptvSituacao"></p></div></div>
    <div class="consumer-modal-actions ptv-rodape">${a.id!=='novo'?`<button type="button" class="ptv-excluir" onclick="promoTvExcluir()"><span class="b-ic" aria-hidden="true">${ICN.trash}</span> Excluir</button>`:'<span></span>'}<button type="button" class="consumer-save" id="ptvSalvar" onclick="promoTvSalvar()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar anúncio</button></div>`;
}
// Prévia: o mesmo desenho que a TV usa (monitorPromosSlideHtml), numa tela 16:9 pequena, com a faixa "Cozinha aberta".
function promoTvPrevia(){
  const tela = document.getElementById('ptvTela'), a = promoTvRasc; if(!tela || !a) return;
  if(a.tipo==='video'){
    tela.innerHTML = `<div class="pn-fechada pn-promo"><div class="pnp-slides"><div class="pnp-slide on ptv-sem"><span>▶ ${h(a.nome||'Vídeo')}<br><small>Tela cheia a cada ${Number(a.cada)||10} min</small></span></div></div></div>`;
    const st0 = document.getElementById('ptvSituacao'); if(st0){ const s = promoTvSituacao(a); st0.textContent = a.id==='novo' ? 'Ainda não salvo.' : (s.t==='No ar' ? 'Está no ar. Toca na TV no próximo intervalo.' : s.t+'.'); }
    return;
  }
  const slide = promoTvSlide(a);
  tela.innerHTML = `<div class="pn-fechada pn-promo"><div class="pnp-slides">${slide ? monitorPromosSlideHtml(slide, true) : '<div class="pnp-slide on ptv-sem"><span>'+(a.tipo==='arte'?'Escolha a arte':'Escolha o produto')+'</span></div>'}</div>
    <div class="pnp-aviso">${monitorPromosPlacaHtml()}<div class="pnp-tx">Cozinha aberta<small>Peça pelo garçom ou no caixa</small></div><span class="pnp-pilula">Peça já</span></div></div>`;
  const st = document.getElementById('ptvSituacao');
  if(st){ const s = promoTvSituacao(a); st.textContent = a.id==='novo' ? 'Ainda não salvo.' : (s.t==='No ar' ? 'Está passando na TV agora.' : s.t+'.'); }
}
// Slide no formato da TV: { k, src } para arte, { k, p:{...} } para produto. null quando falta o essencial.
function promoTvSlide(a, src){
  if(a.tipo==='video') return null; // vídeo não entra no carrossel: toca sozinho em tela cheia (monitorVideo*)
  if(a.tipo==='arte'){ const s = src || a.src || (promoTvArtes[a.id]&&promoTvArtes[a.id].src); return s ? { k:'a:'+a.id+':'+(a.img||''), src:s } : null; }
  const p = promoTvProduto(a); if(!p) return null;
  return { k:'p:'+a.id+':'+[p.nome,p.preco,p.antigo,p.frase,(p.foto||'').length].join('/'), p };
}

async function promoTvAbrir(id, semDesenhar){
  const a = promoTv && promoTv.anuncios.find(x=>x.id===id); if(!a) return;
  promoTvSel = id;
  promoTvRasc = { ...a, dias: Array.isArray(a.dias) ? a.dias.slice() : [], src:'', srcNova:false };
  if(a.tipo==='arte'){
    const c = promoTvArtes[a.id];
    if(c && c.img===a.img) promoTvRasc.src = c.src;
    else promoTvLerArte(a.id).then(src=>{ promoTvArtes[a.id] = { img:a.img, src }; if(promoTvRasc && promoTvRasc.id===a.id && !promoTvRasc.srcNova){ promoTvRasc.src = src; } if(document.getElementById('mcfgAds')) mcfgDesenharAnuncios(); else if(marketingSub==='tv' && activeView==='cupons') renderPromocoesTv(); }).catch(e=>console.error('[promo-tv] arte', e));
  }
  if(!semDesenhar) promoTvRedesenhar();
}
function promoTvNovo(){
  promoTvSel = 'novo';
  promoTvRasc = { id:'novo', tipo:'produto', productId:'', precoPromo:0, frase:'', nome:'', dias:[], de:'', ate:'', ligado:true, src:'', srcNova:false, cada:10, som:true, pular:true };
  promoTvRedesenhar();
}
// Campos de texto (manterFoco) só atualizam a prévia: redesenhar o painel tiraria o cursor do campo.
function promoTvCampo(campo, valor, manterFoco){
  if(!promoTvRasc) return;
  if(campo==='precoPromo'){ const n = parseFloat(String(valor).replace(/[^\d,.-]/g,'').replace(/\.(?=\d{3}(\D|$))/g,'').replace(',','.')); valor = Number.isFinite(n) && n>0 ? Math.round(n*100)/100 : 0; }
  promoTvRasc[campo] = valor;
  if(manterFoco) promoTvPrevia(); else { const ed = document.getElementById('ptvEditor'); if(ed){ ed.innerHTML = promoTvEditorHtml(); promoTvPrevia(); } }
}
function promoTvDia(i){
  const a = promoTvRasc; if(!a) return;
  let d = a.dias.length ? a.dias.slice() : [0,1,2,3,4,5,6];
  d = d.includes(i) ? d.filter(x=>x!==i) : d.concat(i);
  a.dias = d.length===7 ? [] : d.sort();
  if(!d.length){ a.dias = []; toast('Sem nenhum dia marcado, o anúncio passa todos os dias.'); }
  promoTvCampo('dias', a.dias);
}
// Arte: até 1280 px e cerca de 250 KB (a TV baixa cada arte uma vez; o mesmo limite da foto de fundo do Monitor).
async function promoTvEscolherArte(input){
  const msg = document.getElementById('ptvArteMsg'), f = input.files && input.files[0]; if(!f || !promoTvRasc) return;
  if(!f.type.startsWith('image/') || f.size>25*1024*1024){ input.value=''; msg.textContent = 'Escolha uma imagem de até 25 MB.'; return; }
  const url = URL.createObjectURL(f);
  try{
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 1280/Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth*k)); cv.height = Math.max(1, Math.round(img.naturalHeight*k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    let dado = ''; for(const q of [.82,.7,.55,.4]){ dado = cv.toDataURL('image/jpeg', q); if(dado.length<=340000) break; }
    promoTvRasc.src = dado; promoTvRasc.srcNova = true;
    if(!promoTvRasc.nome) promoTvRasc.nome = String(f.name||'').replace(/\.[^.]+$/,'').replace(/[-_]+/g,' ').slice(0,40);
    const n = document.getElementById('ptvNome'); if(n && !n.value) n.value = promoTvRasc.nome;
    msg.textContent = 'Arte pronta. Toque em Salvar.';
    promoTvPrevia();
  }catch(e){ input.value=''; msg.textContent = 'Não foi possível ler esta imagem. Tente outra.'; }
  finally{ URL.revokeObjectURL(url); }
}
function promoTvEscolherVideo(input){
  const msg = document.getElementById('ptvVideoMsg'), f = input.files && input.files[0]; if(!f || !promoTvRasc) return;
  if(!/^video\/(mp4|webm)$/.test(f.type)){ input.value=''; msg.textContent = 'Escolha um vídeo MP4.'; return; }
  if(f.size>PROMO_TV_VIDEO_MAX){ input.value=''; msg.textContent = 'O vídeo tem '+Math.round(f.size/1048576)+' MB. O limite é 150 MB: diminua o vídeo e tente de novo.'; return; }
  promoTvRasc.arquivoNovo = f;
  if(!promoTvRasc.nome){ promoTvRasc.nome = String(f.name||'').replace(/\.[^.]+$/,'').replace(/[-_]+/g,' ').slice(0,40); const n = document.getElementById('ptvNome'); if(n && !n.value) n.value = promoTvRasc.nome; }
  msg.textContent = f.name+' ('+Math.round(f.size/1048576)+' MB) pronto. Toque em Salvar.';
  promoTvPrevia();
}
// Envia o vídeo para o Storage. Caminho com versão nova a cada troca: a TV percebe e baixa de novo.
async function promoTvEnviarVideo(id, f){
  const t = storageApi && storageApi.tenantId; if(!t || !supabaseClient) throw new Error('sem nuvem');
  const ext = f.type==='video/webm' ? 'webm' : 'mp4', caminho = t+'/'+id+'-'+uid()+'.'+ext;
  const { error } = await supabaseClient.storage.from(PROMO_TV_VIDEO_BUCKET).upload(caminho, f, { contentType:f.type, upsert:false, cacheControl:'31536000' });
  if(error) throw error;
  return caminho;
}
function promoTvApagarVideo(caminho){
  if(!caminho || !supabaseClient) return;
  supabaseClient.storage.from(PROMO_TV_VIDEO_BUCKET).remove([caminho]).catch(()=>{});
}
async function promoTvGravarLista(){ await storageApi.set(PROMO_TV_CHAVE, JSON.stringify(promoTv)); }
async function promoTvSalvar(){
  if(!requirePerm('cupons')) return;
  const a = promoTvRasc; if(!a) return;
  if(a.tipo==='produto' && !a.productId){ toast('Escolha o produto do anúncio.'); return; }
  const jaTemArte = a.id!=='novo' && (promoTv.anuncios.find(x=>x.id===a.id)||{}).tipo==='arte';
  if(a.tipo==='arte' && !a.src && !jaTemArte){ toast('Escolha a arte do anúncio.'); return; }
  if(a.tipo==='arte' && !String(a.nome||'').trim()){ toast('Dê um nome ao anúncio.'); return; }
  const antesV = a.id!=='novo' ? promoTv.anuncios.find(x=>x.id===a.id) : null;
  if(a.tipo==='video' && !a.arquivoNovo && !(antesV && antesV.tipo==='video' && antesV.arquivo)){ toast('Escolha o vídeo do anúncio.'); return; }
  if(a.tipo==='video' && !String(a.nome||'').trim()){ toast('Dê um nome ao anúncio.'); return; }
  const de = promoTvMin(a.de), ate = promoTvMin(a.ate);
  if((a.de && de==null) || (a.ate && ate==null) || (!!a.de !== !!a.ate)){ toast('Preencha as duas horas (das e às) ou deixe as duas vazias.'); return; }
  const btn = document.getElementById('ptvSalvar'); if(btn) btn.disabled = true;
  const novo = a.id==='novo', id = novo ? uid() : a.id, antes = promoTv.anuncios.find(x=>x.id===id);
  const item = { id, tipo:a.tipo, ligado:!!a.ligado, dias:a.dias.slice(), de:a.de||'', ate:a.ate||'' };
  if(a.tipo==='produto') Object.assign(item, { productId:a.productId, precoPromo:Number(a.precoPromo)||0, frase:String(a.frase||'').trim().slice(0,40) });
  else if(a.tipo==='video') Object.assign(item, { nome:String(a.nome).trim().slice(0,40), arquivo: antes && antes.tipo==='video' ? antes.arquivo : '', tam: antes && antes.tam || 0, cada: PROMO_TV_VIDEO_CADA.includes(Number(a.cada)) ? Number(a.cada) : 10, som: a.som!==false, pular: a.pular!==false });
  else Object.assign(item, { nome:String(a.nome).trim().slice(0,40), img: a.srcNova || !antes || !antes.img ? uid() : antes.img });
  let enviado = '';
  try{
    if(a.tipo==='video' && a.arquivoNovo){
      toast('Enviando o vídeo… não feche esta tela.');
      enviado = item.arquivo = await promoTvEnviarVideo(id, a.arquivoNovo); item.tam = a.arquivoNovo.size;
    }
    if(a.tipo==='arte' && a.src && (a.srcNova || !antes || antes.img!==item.img)) await storageApi.set(PROMO_TV_IMG+id, JSON.stringify({ src:a.src }));
    if(antes && antes.tipo==='arte' && a.tipo!=='arte') await storageApi.set(PROMO_TV_IMG+id, 'null');
    const lista = novo ? promoTv.anuncios.concat(item) : promoTv.anuncios.map(x=>x.id===id ? item : x);
    const anterior = promoTv; promoTv = { ...promoTv, anuncios:lista };
    try{ await promoTvGravarLista(); }catch(e){ promoTv = anterior; if(enviado) promoTvApagarVideo(enviado); throw e; }
    if(antes && antes.tipo==='video' && antes.arquivo && antes.arquivo!==item.arquivo) promoTvApagarVideo(antes.arquivo);
    if(a.tipo==='arte' && a.src) promoTvArtes[id] = { img:item.img, src:a.src };
    logAction((novo?'Anúncio da TV criado: ':'Anúncio da TV alterado: ')+promoTvNome(item));
    promoTvSel = null; await promoTvAbrir(id, true);
    toast('Anúncio salvo. A TV troca em até 1 minuto.');
    monitorPromosRecarregar();
  }catch(e){ console.error('[promo-tv] salvar', e); toast(/size|large|exceed|413/i.test(String(e&&(e.message||e.statusCode)||'')) ? 'O vídeo passou do limite de tamanho da nuvem. Diminua o vídeo e tente de novo.' : 'Não foi possível salvar. Só o dono ou um administrador pode mudar os anúncios.'); }
  promoTvRedesenhar();
}
async function promoTvExcluir(){
  if(!requirePerm('cupons')) return;
  const a = promoTvRasc; if(!a || a.id==='novo') return;
  if(!(await confirmarAcao('Excluir o anúncio "'+promoTvNome(a)+'"? Ele sai da TV.'))) return;
  {
    const anterior = promoTv;
    promoTv = { ...promoTv, anuncios: promoTv.anuncios.filter(x=>x.id!==a.id) };
    try{
      await promoTvGravarLista();
      if(a.tipo==='arte') storageApi.set(PROMO_TV_IMG+a.id, 'null').catch(()=>{});
      if(a.tipo==='video') promoTvApagarVideo(a.arquivo);
      delete promoTvArtes[a.id];
      logAction('Anúncio da TV excluído: '+promoTvNome(a));
      promoTvSel = null; promoTvRasc = null;
      if(promoTv.anuncios.length) await promoTvAbrir(promoTv.anuncios[0].id, true);
      toast('Anúncio excluído.'); monitorPromosRecarregar();
    }catch(e){ promoTv = anterior; console.error('[promo-tv] excluir', e); toast('Não foi possível excluir. Só o dono ou um administrador pode mudar os anúncios.'); }
    promoTvRedesenhar();
  }
}
async function promoTvTempo(v){
  if(!requirePerm('cupons')) return;
  const anterior = promoTv; promoTv = { ...promoTv, segundos: PROMO_TV_TEMPOS.includes(Number(v)) ? Number(v) : 5 };
  try{ await promoTvGravarLista(); toast('Tempo de cada anúncio: '+promoTv.segundos+' s.'); monitorPromosRecarregar(); }
  catch(e){ promoTv = anterior; toast('Não foi possível salvar. Só o dono ou um administrador pode mudar os anúncios.'); promoTvRedesenhar(); }
}
// Primeira vez: as artes que já passavam na TV (promocoes/<estabelecimento>/lista.json, do jeito antigo) entram na
// lista, para o dono não perder o que já estava no ar. Só quem pode gravar faz isso; os outros veem a lista vazia.
async function promoTvTrazerDoSite(){
  const t = storageApi && storageApi.tenantId; if(!t || !hasPerm('cupons')) return null;
  try{
    const base = 'promocoes/'+encodeURIComponent(t)+'/', r = await fetch(base+'lista.json', { cache:'no-cache' }); if(!r.ok) return null;
    const j = await r.json(), nomes = (Array.isArray(j.slides)?j.slides:[]).filter(s=>/^[\w.-]+\.(webp|jpe?g|png)$/i.test(String(s)));
    if(!nomes.length) return null;
    const anuncios = [];
    for(const nome of nomes){
      const b = await fetch(base+nome); if(!b.ok) continue;
      let arq = await b.blob();
      // servidor que não diz o tipo (application/octet-stream): o tipo vem da extensão, senão a TV recusa a arte
      if(!/^image\//.test(arq.type)){ const ext = nome.split('.').pop().toLowerCase(); arq = new Blob([arq], { type:'image/'+(ext==='jpg'?'jpeg':ext) }); }
      const src = await new Promise((ok, falha)=>{ const l = new FileReader(); l.onload = ()=>ok(String(l.result||'')); l.onerror = falha; l.readAsDataURL(arq); });
      const id = uid(), img = uid();
      await storageApi.set(PROMO_TV_IMG+id, JSON.stringify({ src }));
      const rot = nome.replace(/\.[^.]+$/,'').replace(/[-_]+/g,' ');
      anuncios.push({ id, tipo:'arte', nome: rot.charAt(0).toUpperCase()+rot.slice(1), img, ligado:true, dias:[], de:'', ate:'' });
      promoTvArtes[id] = { img, src };
    }
    if(!anuncios.length) return null;
    const seg = Number(j.segundosSlide), cfg = { segundos: PROMO_TV_TEMPOS.includes(seg) ? seg : 5, anuncios };
    await storageApi.set(PROMO_TV_CHAVE, JSON.stringify(cfg));
    logAction('Anúncios da TV: '+anuncios.length+' arte(s) que já passavam na TV trazidas para o cadastro');
    toast(anuncios.length+' arte(s) que já passavam na TV foram trazidas para cá.');
    return cfg;
  }catch(e){ console.error('[promo-tv] trazer do site', e); return null; }
}
