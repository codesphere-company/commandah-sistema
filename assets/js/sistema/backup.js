/* ============ BACKUP ============ */
const BACKUP_VERSION = 3;
function backupInventory(source=state){
  const inventory={};
  Object.keys(STORE).forEach(key=>{const value=source[key];inventory[key]=Array.isArray(value)?value.length:(value==null?0:1);});
  return inventory;
}
// 11/12/2026 (dono, visual A): no alto a situação do backup automático (workflow backup-supabase.yml grava em
// public.backup_execucoes; a tela lê por backup_ultimo()), embaixo baixar a cópia e as fotos, e "Recuperar dados…"
// só para administrador, com PIN, digitando RESTAURAR e baixando antes uma cópia do que existe hoje.
// Saíram Google Drive, Dropbox, Restaurar fotos e XML (só mostravam aviso).
let backupAuto = null; // { ultimoOk, ultimo:{em,ok} } | { erro:true } | null (carregando)
async function backupCarregarAuto(){
  if(!isCloudMode() || !supabaseClient){ backupAuto = { semNuvem:true }; return; }
  try { const { data, error } = await supabaseClient.rpc('backup_ultimo'); backupAuto = error ? { erro:true } : (data || {}); }
  catch(e){ backupAuto = { erro:true }; }
}
function backupQuando(iso){
  const d = new Date(iso), hoje = new Date(), ontem = new Date(); ontem.setDate(ontem.getDate()-1);
  const hm = d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}), dm = d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});
  return (d.toDateString()===hoje.toDateString() ? 'hoje, ' : d.toDateString()===ontem.toDateString() ? 'ontem, ' : '') + dm + ' às ' + hm;
}
function backupSituacaoHtml(){
  const a = backupAuto;
  if(!a) return `<div class="backup-sit backup-sit-neutra"><span class="backup-sit-txt"><b>Conferindo o backup automático…</b></span></div>`;
  if(a.semNuvem) return `<div class="backup-sit backup-sit-neutra"><span class="backup-sit-txt"><b>Este aparelho não está ligado à nuvem</b><span>Baixe uma cópia abaixo para não perder os dados.</span></span></div>`;
  const okEm = a.ultimoOk ? new Date(a.ultimoOk) : null, horas = okEm ? (Date.now()-okEm.getTime())/3600000 : Infinity;
  const falhou = a.ultimo && a.ultimo.ok===false && (!okEm || new Date(a.ultimo.em) > okEm);
  if(!a.erro && okEm && horas <= 48 && !falhou)
    return `<div class="backup-sit backup-sit-ok"><span class="backup-sit-ic" aria-hidden="true">${ICN.check}</span><span class="backup-sit-txt"><b>Seus dados estão protegidos</b><span>Último backup automático: <b>${h(backupQuando(a.ultimoOk))}</b> · deu certo · roda uma vez por dia</span></span></div>`;
  const zap = COMMANDAH_WHATSAPP ? ` <a class="ts-link" href="https://wa.me/${COMMANDAH_WHATSAPP}?text=${encodeURIComponent('Olá! A tela de Backup do Commandah diz que o backup automático está atrasado.')}" target="_blank" rel="noopener">Avisar o suporte</a>` : '';
  if(a.erro || !okEm) return `<div class="backup-sit backup-sit-alerta"><span class="backup-sit-ic" aria-hidden="true">${ICN.alert}</span><span class="backup-sit-txt"><b>Ainda não há registro do backup automático</b><span>Enquanto isso, baixe uma cópia abaixo.${zap}</span></span></div>`;
  return `<div class="backup-sit backup-sit-alerta"><span class="backup-sit-ic" aria-hidden="true">${ICN.alert}</span><span class="backup-sit-txt"><b>O backup automático está atrasado</b><span>O último que deu certo foi ${h(backupQuando(a.ultimoOk))}. Baixe uma cópia abaixo.${zap}</span></span></div>`;
}
function renderBackup(){
  const el = document.getElementById('view-backup'); if(!el) return;
  if(backupAuto===null) backupCarregarAuto().then(()=>{ if(activeView==='backup') renderBackup(); });
  const last = state.settings.lastBackupAt ? backupQuando(state.settings.lastBackupAt) : 'nenhuma neste aparelho';
  const fotos = (state.products||[]).filter(p=>p.image).length;
  el.innerHTML = `<div class="workspace-gray"><section class="op-window backup-janela"><header class="op-titlebar">Backup</header><main class="backup-corpo">
    ${backupSituacaoHtml()}
    <div class="backup-cartoes">
      <div class="backup-cartao"><b class="backup-cartao-tit">Cópia no seu computador</b><span class="backup-cartao-txt">Baixa um arquivo com produtos, clientes, vendas e configurações. Bom para guardar num pen drive.</span><span class="backup-cartao-meta">Última cópia baixada: ${h(last)}</span><div><button class="btn btn-primary backup-btn" onclick="exportBackup()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Baixar uma cópia agora</button></div></div>
      <div class="backup-cartao"><b class="backup-cartao-tit">Fotos dos produtos</b><span class="backup-cartao-txt">As fotos ficam num arquivo separado, porque são grandes. Baixe quando trocar muitas fotos.</span><span class="backup-cartao-meta">${fotos} ${fotos===1?'foto':'fotos'}</span><div><button class="btn backup-btn" onclick="exportMediaBackup()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Baixar as fotos</button></div></div>
    </div>
    ${isAdminUser() ? `<div class="backup-recuperar"><span class="backup-recuperar-txt"><b>${isCloudMode() ? 'Recuperar dados' : 'Recuperar dados de um arquivo'}</b><span>${isCloudMode() ? 'Feito pelo suporte, a partir do backup automático. Nenhuma venda de hoje se perde.' : 'Só administrador, com PIN. Antes de trocar, baixamos uma cópia do que existe hoje.'}</span></span><button class="backup-btn backup-btn-perigo" onclick="abrirRecuperarBackup()"><span class="b-ic" aria-hidden="true">${ICN.lock}</span> Recuperar dados…</button></div>` : ''}
  </main><footer class="op-footer"><span>Cópia automática do banco inteiro, com senha</span><span>Guardamos 120 dias</span></footer></section></div>`;
}
async function exportBackup(){
  // Abertura leve (revisão final): na nuvem o histórico de estoque não vem mais na abertura; busca antes de exportar.
  if(isCloudMode() && !(await atualizarMovimentosDoServidor())){ toast('Não foi possível buscar o histórico de estoque. Confira a internet e tente de novo.'); return false; }
  const exportedAt=new Date().toISOString();
  state.settings.lastBackupAt=exportedAt;
  const dump = {}; Object.keys(STORE).forEach(k=> dump[k]=state[k]);
  const backup = { format:'cantina-clube-backup', version:BACKUP_VERSION, exportedAt, inventory:backupInventory(dump), data:dump };
  const blob = new Blob([JSON.stringify(backup,null,2)], {type:'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = (typeof backupNomeArquivo==='string' && backupNomeArquivo ? backupNomeArquivo : 'backup-commandah-'+todayStr()+'.json'); a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);save('settings');renderBackup();enhanceBackupActions();
  logAction('Backup exportado');
  return true;
}
function exportMediaBackup(){const media={version:1,exportedAt:new Date().toISOString(),products:state.products.filter(p=>p.image).map(p=>({id:p.id,image:p.image})),backgroundImage:state.settings.backgroundImage||'',printerLogos:Object.fromEntries(Object.entries(state.settings.printerConfig||{}).map(([k,v])=>[k,v.logo||'']))};const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(media)],{type:'application/json'}));a.download='backup-midias-'+todayStr()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);logAction('Backup de mídias exportado');}
function enhanceBackupActions(){const actions=document.querySelector('#view-backup .record-actions');if(!actions||actions.querySelector('[data-media-backup]'))return;const b=document.createElement('button');b.className='op-btn';b.dataset.mediaBackup='true';b.innerHTML='<span class="b-ic" aria-hidden="true">'+ICN.download+'</span> Fazer Backup de Mídias';b.onclick=exportMediaBackup;actions.prepend(b);}
function importMediaBackup(){const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.onchange=()=>{const file=input.files&&input.files[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const media=JSON.parse(reader.result);if(media.version!==1||!Array.isArray(media.products))throw new Error();media.products.forEach(x=>{const p=state.products.find(y=>y.id===x.id);if(p&&typeof x.image==='string')p.image=x.image;});if(typeof media.backgroundImage==='string')state.settings.backgroundImage=media.backgroundImage;if(media.printerLogos&&typeof media.printerLogos==='object')Object.entries(media.printerLogos).forEach(([k,logo])=>{if(state.settings.printerConfig&&state.settings.printerConfig[k])state.settings.printerConfig[k].logo=logo;});save('products');save('settings');renderAll();toast('Mídias restauradas.');}catch(e){toast('Backup de mídias inválido.');}};reader.readAsText(file);};input.click();}
function openCloudBackupConfig(provider){const all=state.settings.cloudBackup||{},c=all[provider]||{};openModal('Backup — '+provider,`<div class="consumer-form-frame"><div class="app-status"><b>${provider}</b><span class="tag ${c.enabled?'tag-green':'tag-gray'}">${c.enabled?'Configurado':'Não configurado'}</span></div><div class="field"><label>Identificador da conta</label><input id="cloudAccount" value="${h(c.account||'')}"></div><div class="field"><label>Pasta de destino</label><input id="cloudFolder" value="${h(c.folder||'Backups do Sistema')}"></div><label><input id="cloudDaily" type="checkbox" ${c.daily?'checked':''}> Preparar backup diário</label><br><label><input id="cloudEnabled" type="checkbox" ${c.enabled?'checked':''}> Ativar após autorizar o provedor</label><p class="sub">O arquivo local não executa OAuth nem envio externo sozinho. Esta tela armazena a configuração necessária para uma integração autorizada.</p></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="consumer-save" onclick="saveCloudBackupConfig(${jsArg(provider)})"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div>`);document.querySelector('#modalRoot .modal').classList.add('finance-record-modal');}
function saveCloudBackupConfig(provider){state.settings.cloudBackup=state.settings.cloudBackup||{};state.settings.cloudBackup[provider]={account:document.getElementById('cloudAccount').value.trim(),folder:document.getElementById('cloudFolder').value.trim(),daily:document.getElementById('cloudDaily').checked,enabled:document.getElementById('cloudEnabled').checked};save('settings');closeModal();toast('Configuração de backup salva.');}
if(typeof document.addEventListener==='function')document.addEventListener('click',event=>{const b=event.target.closest&&event.target.closest('#view-backup button');if(!b)return;const text=b.textContent.trim();if(text==='Configurar'){const panel=b.closest('.panel'),provider=panel&&panel.querySelector('b')?.textContent;if(provider){event.preventDefault();event.stopImmediatePropagation();openCloudBackupConfig(provider);}}else if(text.includes('Restaurar Backup de Fotos')){event.preventDefault();event.stopImmediatePropagation();importMediaBackup();}},true);
// Confere o arquivo e troca os dados (mesmas travas de antes). Lança erro com o motivo.
async function backupAplicar(parsed){
  if(parsed && parsed.version!=null && ![2,3].includes(Number(parsed.version))) throw new Error('Versão de backup não suportada');
  if(Number(parsed.version)===3 && parsed.format!=='cantina-clube-backup') throw new Error('Origem de backup inválida');
  const dump = parsed && parsed.data ? parsed.data : parsed;
  if(!dump || typeof dump!=='object' || Array.isArray(dump)) throw new Error('Formato inválido');
  const scalarTypes={cashSession:'object',settings:'object',orderCounter:'number'};
  for(const k of Object.keys(STORE)){
    if(!(k in dump)) continue;
    if(k==='cashSession' && dump[k]===null) continue;
    if(scalarTypes[k]){ if(typeof dump[k]!==scalarTypes[k] || Array.isArray(dump[k]) || (k==='settings'&&dump[k]===null) || (k==='orderCounter'&&(!Number.isFinite(dump[k])||dump[k]<0))) throw new Error('Tipo inválido em '+k); }
    else if(!Array.isArray(dump[k])) throw new Error('Lista inválida em '+k);
    else if(dump[k].some(item=>!item || typeof item!=='object' || (item.id!=null && !/^[A-Za-z0-9_-]+$/.test(String(item.id))))) throw new Error('Registro inválido em '+k);
  }
  const snapshot={};Object.keys(STORE).forEach(k=>snapshot[k]=state[k]);
  try{for(const k of Object.keys(STORE)){if(k in dump){state[k]=dump[k];if(!(await save(k)))throw new Error('Falha ao persistir '+k);}}}
  catch(saveError){for(const k of Object.keys(STORE)){state[k]=snapshot[k];await save(k);}throw saveError;}
  state.settings.lastRestoreAt=new Date().toISOString();await save('settings');
}
let backupArquivo = null; // { nome, parsed }
let backupNomeArquivo = '';
function abrirRecuperarBackup(){
  if(!isAdminUser()){ toast('Só o administrador recupera dados.'); return; }
  // 11/12 (dono): na nuvem a recuperação pelo navegador nunca funcionou (o histórico de ações só aceita registro novo,
  // e vendas/caixa/clientes moram em tabelas). Quem recupera é o suporte, pelo backup automático do banco inteiro
  // (docs/RECUPERACAO.md, ensaiado em 08/12). A janela com PIN e RESTAURAR fica para o modo local.
  if(isCloudMode()){
    const zap = COMMANDAH_WHATSAPP ? `https://wa.me/${COMMANDAH_WHATSAPP}?text=${encodeURIComponent('Olá! Preciso recuperar dados do Commandah'+(state.settings.clubName?' ('+state.settings.clubName+')':'')+'. O que aconteceu e desde quando:')}` : '';
    openModal('Recuperar dados', `<div class="backup-rec"><p class="backup-rec-aviso">Na nuvem, quem recupera os dados é o suporte do Commandah, a partir do backup automático do banco inteiro. Assim nenhuma venda de hoje se perde por engano.</p><p class="sub">Conte o que aconteceu e desde quando os dados estão errados. A gente escolhe o backup certo e recupera.</p></div><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">Fechar</button>${zap?`<a class="consumer-save" href="${h(zap)}" target="_blank" rel="noopener">Falar com o suporte</a>`:''}</div>`);
    return;
  }
  backupArquivo = null;
  openModal('Recuperar dados de um arquivo', `<div class="backup-rec">
    <p class="backup-rec-aviso"><b>Atenção:</b> os dados de hoje serão trocados pelos do arquivo. Antes, baixamos uma cópia do que existe agora.</p>
    <div class="field"><label for="backupFile">Arquivo de backup (.json)</label><input type="file" id="backupFile" accept=".json,application/json" onchange="backupLerArquivo(this)"></div>
    <div id="backupInfo" class="backup-rec-info" hidden></div>
    <div class="field"><label for="backupPin">PIN de administrador</label><input id="backupPin" class="input" type="password" inputmode="numeric" autocomplete="off" maxlength="12"></div>
    <div class="field"><label for="backupConfirma">Digite RESTAURAR para confirmar</label><input id="backupConfirma" class="input" autocomplete="off" maxlength="12"></div>
    <p class="backup-rec-erro" id="backupErro" role="alert"></p>
  </div><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">Cancelar</button><button class="consumer-save backup-btn-perigo-cheio" onclick="recuperarBackup()">Recuperar dados</button></div>`);
}
function backupLerArquivo(inp){
  const box = document.getElementById('backupInfo'), err = document.getElementById('backupErro'); backupArquivo = null;
  if(err) err.textContent = ''; if(box){ box.hidden = true; box.innerHTML = ''; }
  const f = inp.files && inp.files[0]; if(!f) return;
  if(f.size>50*1024*1024){ if(err) err.textContent = 'O arquivo passa de 50 MB.'; return; }
  const r = new FileReader();
  r.onload = ()=>{
    let parsed; try { parsed = JSON.parse(r.result); } catch(e){ if(err) err.textContent = 'Este arquivo não é um backup do Commandah.'; return; }
    const dump = parsed && parsed.data ? parsed.data : parsed;
    if(!dump || typeof dump!=='object'){ if(err) err.textContent = 'Este arquivo não é um backup do Commandah.'; return; }
    backupArquivo = { nome:f.name, parsed };
    const em = parsed.exportedAt ? new Date(parsed.exportedAt) : null, dias = em ? Math.floor((Date.now()-em.getTime())/86400000) : null;
    const vendas = Array.isArray(dump.sales) ? dump.sales.length : 0, clientes = Array.isArray(dump.members) ? dump.members.length : 0;
    box.innerHTML = `<b>${h(f.name)}</b><span>${em ? 'Feito em '+h(backupQuando(em.toISOString())) : 'Sem data'} · ${vendas.toLocaleString('pt-BR')} vendas · ${clientes.toLocaleString('pt-BR')} clientes</span>${dias!=null && dias>=1 ? `<span class="backup-rec-velho">${dias} ${dias===1?'dia':'dias'} atrás: o que foi feito depois de ${h(em.toLocaleDateString('pt-BR'))} some</span>` : ''}`;
    box.hidden = false;
  };
  r.readAsText(f);
}
const recuperarBackup = singleFlight('recuperar-backup', async function(){
  const err = document.getElementById('backupErro'), pin = (document.getElementById('backupPin')||{}).value || '', conf = ((document.getElementById('backupConfirma')||{}).value || '').trim().toUpperCase();
  const erro = m => { if(err) err.textContent = m; };
  if(!backupArquivo) return erro('Escolha o arquivo de backup.');
  if(!pin) return erro('Digite o PIN de administrador.');
  if(conf!=='RESTAURAR') return erro('Digite RESTAURAR para confirmar.');
  if(isCloudMode()){ const r = await staffAuthCall({ action:'verify', staff_id:currentUser.id, pin }); if(r.error) return erro(r.error); if(r.data && r.data.role && r.data.role!=='admin') return erro('Só o administrador recupera dados.'); }
  else if(String(currentUser.pin||'')!==String(pin)) return erro('PIN incorreto.');
  // Cópia do que existe hoje, antes de trocar.
  let copiou = false;
  try { backupNomeArquivo = 'backup-commandah-antes-de-recuperar-'+todayStr()+'.json'; copiou = await exportBackup(); } finally { backupNomeArquivo = ''; }
  if(!copiou) return erro('Não consegui baixar a cópia de hoje antes de trocar. Nada foi trocado.');
  try { await backupAplicar(backupArquivo.parsed); }
  catch(e){ return erro('Não recuperou: '+(e.message||'arquivo inválido')+'. Nada foi trocado.'); }
  closeModal(); logAction('Backup recuperado do arquivo '+backupArquivo.nome); toast('Dados recuperados.'); renderAll();
});
