/* ============ ASSOCIADOS ============ */
let selectedMemberId=null, memberOptionsOpen=false, memberShowMore=false, memberSearchQuery='', memberSearchTypeValue='Busca Padrão';
function selectMemberRow(id){selectedMemberId=id;renderAssociados();}
function toggleMemberOptions(){memberOptionsOpen=!memberOptionsOpen;renderAssociados();}
if(typeof document.addEventListener==='function')document.addEventListener('click',event=>{
  if(!memberOptionsOpen) return;
  const path = typeof event.composedPath==='function' ? event.composedPath() : [];
  if(path.some(node=>node.classList && node.classList.contains('pdv-menu-wrap'))) return;
  memberOptionsOpen=false; renderAssociados();
});
function editSelectedMember(){if(!selectedMemberId){toast('Selecione um cliente para editar.');return;}openMemberModal(selectedMemberId);}
function archiveSelectedMember(){if(!selectedMemberId){toast('Selecione um cliente para arquivar.');return;}deleteMember(selectedMemberId);}
function openMemberArchiveManager(){memberOptionsOpen=false;const archived=state.members.filter(m=>m.archived);openModal('Clientes Arquivados',`<div class="finance-grid cli-arquivados"><table><thead><tr><th>Cliente</th><th>Arquivado em</th><th>Arquivado por</th><th>Ação</th></tr></thead><tbody>${archived.map(m=>`<tr><td>${h(m.name)}</td><td>${reportDateTime(m.archivedAt)}</td><td>${h(m.archivedBy||'—')}</td><td><button class="op-mini" onclick="restoreMember(${jsArg(m.id)})">Restaurar</button>${isAdminUser()?` <button class="op-mini" onclick="excluirSocio(${jsArg(m.id)})">Excluir</button>`:''}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">Nenhum cliente arquivado.</td></tr>'}</tbody></table></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button></div>`,true);document.querySelector('#modalRoot .modal').classList.add('app-config-modal');}
async function restoreMember(id){const member=state.members.find(m=>m.id===id);if(!member)return;await MembersStore.restore(id);closeModal();renderAll();toast('Cliente restaurado.');}
/* Ordenar a lista pela coluna (pedido do dono, 24/11/2026), no mesmo jeito de Produtos
   (COLUNAS_PRODUTOS): 1º clique ▲, 2º ▼, 3º volta à ordem de cadastro. A ordem fica na
   renderização; a pesquisa só esconde linhas, então a ordem continua ao pesquisar.
   Cota só com dígitos compara como número (2 < 18 < 180); vazio fica no fim nas duas direções. */
const COLUNAS_CLIENTES = [
  ['Cota', m=>m.code], ['Nome', m=>m.name], ['Telefone Principal', m=>m.phone],
  ['Endereço', m=>m.address], ['Núm.', m=>m.addressNumber], ['Bairro', m=>m.district], ['E-mail', m=>m.email],
  ['Qtd. Pedidos', (m,vendas)=>vendas.length], ['Últ. Pedido', (m,vendas)=>vendas.length?new Date(vendas[0].closedAt).getTime():''],
  ['Saldo Devedor', m=>Number(m.debt)||0]
];
let clientesOrdem = { col:null, dir:1 };
function ordenarClientesPor(i){
  if(clientesOrdem.col!==i) clientesOrdem = { col:i, dir:1 };
  else if(clientesOrdem.dir===1) clientesOrdem.dir = -1;
  else clientesOrdem = { col:null, dir:1 };
  renderAssociados();
}
function valorOrdemCliente(v){
  if(v===null||v===undefined) return null;
  if(typeof v==='number') return v;
  const s = String(v).trim();
  if(!s) return null;
  return /^\d+$/.test(s) ? Number(s) : s;
}
function compararClientes(a,b){
  const pegar = COLUNAS_CLIENTES[clientesOrdem.col][1];
  const va = valorOrdemCliente(pegar(a.m,a.sales)), vb = valorOrdemCliente(pegar(b.m,b.sales));
  if(va===null||vb===null) return va===vb ? 0 : va===null ? 1 : -1;
  let r;
  if(typeof va==='number'&&typeof vb==='number') r = va-vb;
  else if(typeof va==='number') r = -1;
  else if(typeof vb==='number') r = 1;
  else r = va.localeCompare(vb,'pt-BR',{numeric:true,sensitivity:'base'});
  return r*clientesOrdem.dir;
}
function exportMembersCsv(){const cols=['Nome','Telefone','E-mail','Endereço','Número','Bairro','Cidade','UF','CPF/CNPJ','Cota','Saldo devedor'];const csv=[cols,...state.members.map(m=>[m.name,m.phone||'',m.email||'',m.address||'',m.addressNumber||'',m.district||'',m.city||'',m.uf||'',m.document||'',m.code||'',Number(m.debt)||0])].map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\r\n');const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='clientes-'+todayStr()+'.csv';a.click();URL.revokeObjectURL(a.href);logAction('Clientes exportados em CSV');}
function filterMemberRows(){memberSearchQuery=document.getElementById('memberSearch').value||'';memberSearchTypeValue=(document.getElementById('memberSearchType')||{}).value||'Busca Padrão';const q=memberSearchQuery.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),type=memberSearchTypeValue;document.querySelectorAll('#memberRows tr[data-search]').forEach(r=>{if(type==='Cota'){r.style.display=!q||r.dataset.code===q?'':'none';return;}/* Cota exata: "18" não traz 180 nem 1801 (pedido do dono, 15/11). Coluna 0 é a Cota. *//* 24/11: lê data- próprios da linha, não a posição da célula (a ordem das colunas pode mudar). */const text=type==='Nome'?r.dataset.name:type==='Telefone'?r.dataset.phone:type==='Endereço'?r.dataset.address:r.dataset.search;r.style.display=String(text||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q)?'':'none';});}
const IMPORT_MEMBER_FIELDS = [
  {key:'name', label:'Nome', required:true, guesses:['Nome','Cliente']},
  {key:'phone', label:'Telefone', required:false, guesses:['Telefone','Telefone Principal','Celular']},
  {key:'email', label:'E-mail', required:false, guesses:['E-mail','Email']},
  {key:'address', label:'Endereço', required:false, guesses:['Endereço','Endereco','Rua']},
  {key:'addressNumber', label:'Número', required:false, guesses:['Número','Numero','Núm.','Num.']},
  {key:'district', label:'Bairro', required:false, guesses:['Bairro']},
  {key:'city', label:'Cidade', required:false, guesses:['Cidade']},
  {key:'uf', label:'UF', required:false, guesses:['UF','Estado']},
  {key:'document', label:'CPF/CNPJ', required:false, guesses:['CPF','CNPJ','CPF/CNPJ','Documento']},
  {key:'code', label:'Cota/Código', required:false, guesses:['Cota','Código','Codigo','Cota/Código']},
  {key:'debt', label:'Saldo Devedor', required:false, guesses:['Saldo Devedor','Débito','Debito','Saldo']}
];
let importMembersWorkbook=null, importMembersSheetName='', importMembersHeaders=[], importMembersRows=[], importMembersMapping={};
function openMembersImportWizard(){
  memberOptionsOpen=false;
  importMembersWorkbook=null; importMembersSheetName=''; importMembersHeaders=[]; importMembersRows=[]; importMembersMapping={};
  openModal('Importar Clientes', `
    <div class="import-tabs">
      <button class="import-tab active" id="impMemTabConfigBtn" onclick="switchImportMembersTab('config')">Configurar Importação</button>
      <button class="import-tab" id="impMemTabPreviewBtn" onclick="switchImportMembersTab('preview')">Visualizar Registros da Planilha <span id="impMemRowCount"></span></button>
    </div>
    <div id="importMembersTabConfig">
      <button class="btn" onclick="pickImportMembersExcelFile()">📊 &nbsp; Abrir Arquivo Excel...</button>
      <label class="comp-switch cli-imp-cota"><input type="checkbox" id="impMemExtractCota" onchange="updateImportMembersStartState()"><span></span> Extrair cota do final do nome (ex: "Fabricio - 1801")</label>
      <div class="row cli-imp-mapa">
        <div class="cli-imp-abas">
          <label class="np-label">Planilha selecionada</label>
          <div id="importMembersSheetList" class="import-sheet-list"><p class="sub">Abra um arquivo para ver as planilhas.</p></div>
        </div>
        <div class="cli-imp-campos">
          <label class="np-label">Mapear colunas</label>
          <table class="finance-grid cli-imp-tabela"><thead><tr><th class="cli-imp-obrig">Obrigat.</th><th>Campo no Commandah</th><th>Coluna na Planilha</th></tr></thead><tbody id="importMembersMapRows"><tr><td colspan="3" class="empty">Abra um arquivo Excel para mapear as colunas.</td></tr></tbody></table>
        </div>
      </div>
    </div>
    <div id="importMembersTabPreview" style="display:none">
      <div class="finance-grid cli-imp-previa"><table><thead><tr id="importMembersPreviewHead"></tr></thead><tbody id="importMembersPreviewRows"></tbody></table></div>
    </div>
    <div class="record-actions">
      <button class="op-btn" onclick="closeModal()">〈 &nbsp; Voltar</button>
      <button class="op-btn primary" id="impMemStartBtn" disabled onclick="startMappedMembersImport()">▷ &nbsp; Iniciar Importação</button>
    </div>
  `, true);
  const modal=document.querySelector('#modalRoot .modal'); modal.classList.add('record-modal'); modal.style.width='860px';
}
function switchImportMembersTab(tab){
  document.getElementById('impMemTabConfigBtn').classList.toggle('active', tab==='config');
  document.getElementById('impMemTabPreviewBtn').classList.toggle('active', tab==='preview');
  document.getElementById('importMembersTabConfig').style.display = tab==='config'?'block':'none';
  document.getElementById('importMembersTabPreview').style.display = tab==='preview'?'block':'none';
}
function pickImportMembersExcelFile(){
  if(!window.XLSX){ toast('Não foi possível carregar o leitor de planilhas — verifique sua conexão e tente de novo.'); return; }
  const input=document.createElement('input'); input.type='file'; input.accept='.xlsx,.xls';
  input.onchange=()=>{
    const file=input.files&&input.files[0]; if(!file) return;
    const reader=new FileReader();
    reader.onload=()=>{
      try{
        importMembersWorkbook = XLSX.read(reader.result,{type:'array'});
        importMembersSheetName = importMembersWorkbook.SheetNames[0];
        renderImportMembersSheetList();
        loadImportMembersSheet();
      }catch(e){ toast('Não foi possível ler esse arquivo.'); }
    };
    reader.onerror=()=>toast('Não foi possível ler o arquivo.');
    reader.readAsArrayBuffer(file);
  };
  input.click();
}
function renderImportMembersSheetList(){
  const el=document.getElementById('importMembersSheetList'); if(!el) return;
  el.innerHTML = importMembersWorkbook.SheetNames.map(name=>`<button class="import-sheet-item ${name===importMembersSheetName?'active':''}" onclick="selectImportMembersSheet(${h(JSON.stringify(name))})">${h(name)}</button>`).join('');
}
function selectImportMembersSheet(name){ importMembersSheetName=name; renderImportMembersSheetList(); loadImportMembersSheet(); }
function loadImportMembersSheet(){
  const sheet = importMembersWorkbook.Sheets[importMembersSheetName];
  const raw = XLSX.utils.sheet_to_json(sheet,{header:1,defval:''});
  if(!raw.length){ importMembersHeaders=[]; importMembersRows=[]; }
  else{
    importMembersHeaders = raw[0].map(c=>String(c||'').trim()).filter(Boolean);
    importMembersRows = raw.slice(1).filter(r=>r.some(v=>String(v||'').trim()) && !r.some(v=>/^total\s*(itens|registros)/i.test(String(v||''))));
  }
  IMPORT_MEMBER_FIELDS.forEach(f=>{
    const guess = importMembersHeaders.find(col=>f.guesses.some(g=>g.toLowerCase()===col.toLowerCase()));
    importMembersMapping[f.key] = guess || '';
  });
  renderImportMembersMapTable();
  renderImportMembersPreview();
  updateImportMembersStartState();
}
function renderImportMembersMapTable(){
  const el=document.getElementById('importMembersMapRows'); if(!el) return;
  if(!importMembersHeaders.length){ el.innerHTML='<tr><td colspan="3" class="empty">Abra um arquivo Excel para mapear as colunas.</td></tr>'; return; }
  el.innerHTML = IMPORT_MEMBER_FIELDS.map(f=>`<tr>
    <td class="cli-imp-centro">${f.required?'<span class="cli-imp-marca">●</span>':''}</td>
    <td>${h(f.label)}</td>
    <td><select onchange="importMembersMapping[${jsArg(f.key)}]=this.value;updateImportMembersStartState()">
      <option value="">— Selecione uma coluna —</option>
      ${importMembersHeaders.map(col=>`<option value="${h(col)}" ${importMembersMapping[f.key]===col?'selected':''}>${h(col)}</option>`).join('')}
    </select></td>
  </tr>`).join('');
}
function renderImportMembersPreview(){
  const head=document.getElementById('importMembersPreviewHead'), body=document.getElementById('importMembersPreviewRows'), countEl=document.getElementById('impMemRowCount');
  if(countEl) countEl.textContent = importMembersRows.length ? '('+importMembersRows.length+')' : '';
  if(!head||!body) return;
  head.innerHTML = importMembersHeaders.map(c=>`<th>${h(c)}</th>`).join('');
  body.innerHTML = importMembersRows.length ? importMembersRows.slice(0,200).map(r=>`<tr>${importMembersHeaders.map((c,i)=>`<td>${h(String(r[i]!==undefined?r[i]:''))}</td>`).join('')}</tr>`).join('') : '<tr><td class="empty">Nenhum registro.</td></tr>';
}
function updateImportMembersStartState(){
  const btn=document.getElementById('impMemStartBtn'); if(!btn) return;
  btn.disabled = !(importMembersMapping.name && importMembersRows.length);
}
function extractCotaFromName(rawName){
  const m = String(rawName||'').trim().match(/^(.*?)\s*-\s*(\d+)\s*-?\s*(.*)$/);
  if(!m) return { name: String(rawName||'').trim(), code:'' };
  const cleanName = m[1].trim();
  const cota = m[2].trim();
  const trailing = m[3].trim();
  return { name: trailing ? `${cleanName} (${trailing})` : cleanName, code: cota };
}
function fixExistingMemberCotas(){
  memberOptionsOpen=false;
  const candidates = state.members.filter(m=>!m.code && /^(.*?)\s*-\s*\d+/.test(m.name||''));
  if(!candidates.length){ toast('Nenhum cliente com esse padrão pendente de correção foi encontrado.'); return; }
  const preview = candidates.slice(0,5).map(m=>{ const r=extractCotaFromName(m.name); return `${h(m.name)} → <b>${h(r.name)}</b> (cota ${h(r.code)})`; }).join('<br>');
  openModal('Corrigir Cota nos Nomes Já Importados', `
    <p class="sub">Encontrados <b>${candidates.length}</b> clientes sem cota cadastrada, cujo nome parece ter o código no final (ex: "Fabricio - 1801"). Isso corrige o cadastro que já existe — não cria clientes novos.</p>
    <div class="panel cli-cota-previa">${preview}${candidates.length>5?`<br><i>... e mais ${candidates.length-5}.</i>`:''}</div>
    <div class="row cli-cota-acoes">
      <button class="btn" onclick="closeModal()">Cancelar</button>
      <button class="btn btn-primary" onclick="confirmFixExistingMemberCotas()">Corrigir ${candidates.length} cliente(s)</button>
    </div>
  `);
}
async function confirmFixExistingMemberCotas(){
  const candidates = state.members.filter(m=>!m.code && /^(.*?)\s*-\s*\d+/.test(m.name||''));
  let fixed=0;
  const updates=[];
  candidates.forEach(m=>{
    const r = extractCotaFromName(m.name);
    if(!r.code) return;
    const dup = state.members.find(x=>x.id!==m.id && x.code===r.code);
    if(dup) return;
    updates.push(MembersStore.update(m.id, { name:r.name, code:r.code }));
    fixed++;
  });
  await Promise.all(updates);
  closeModal(); renderAll();
  toast(fixed+' cliente(s) corrigido(s).');
  logAction('Correção de cota aplicada em '+fixed+' clientes já cadastrados');
}
async function startMappedMembersImport(){
  const colIndex = name => importMembersHeaders.indexOf(name);
  const idx = {}; Object.keys(importMembersMapping).forEach(k=>idx[k]=colIndex(importMembersMapping[k]));
  const val = (r,k) => idx[k]>=0 ? r[idx[k]] : '';
  const extractCota = document.getElementById('impMemExtractCota')?.checked;
  let count=0;
  const newMembers=[]; const updates=[];
  importMembersRows.forEach(r=>{
    let name = String(val(r,'name')||'').trim();
    let code = String(val(r,'code')||'').trim();
    if(!name) return;
    if(extractCota){
      const extracted = extractCotaFromName(name);
      name = extracted.name;
      if(!code) code = extracted.code;
    }
    const document_ = String(val(r,'document')||'').trim();
    const existing = state.members.find(m=>(code && m.code===code) || (document_ && m.document===document_));
    const data = {
      name,
      phone: String(val(r,'phone')||'').trim(),
      email: String(val(r,'email')||'').trim(),
      address: String(val(r,'address')||'').trim(),
      addressNumber: String(val(r,'addressNumber')||'').trim(),
      district: String(val(r,'district')||'').trim(),
      city: String(val(r,'city')||'').trim(),
      uf: String(val(r,'uf')||'').trim().toUpperCase(),
      document: document_,
      code
    };
    if(existing) updates.push(MembersStore.update(existing.id, data));
    else newMembers.push({ debt:Number(String(val(r,'debt')||0).toString().replace(',','.'))||0, tags:[], ...data });
    count++;
  });
  await Promise.all(updates);
  if(newMembers.length) await MembersStore.bulkImport(newMembers);
  closeModal(); renderAll();
  toast(count+' cliente(s) importado(s) ou atualizado(s).');
  logAction('Clientes importados de '+(importMembersSheetName||'planilha selecionada'));
}
function openMemberTagManager(){memberOptionsOpen=false;const tags=[...new Set([...(state.settings.memberTags||[]),...state.members.flatMap(m=>Array.isArray(m.tags)?m.tags:[])])].sort();openModal('Gerenciar Tags de Clientes',`<div class="consumer-form-frame"><div class="field"><label>Nova tag</label><div class="inline-create"><input id="newMemberTag"><button onclick="addMemberTag()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Adicionar</button></div></div><div class="finance-grid cli-tags"><table><thead><tr><th>Tag</th><th>Clientes vinculados</th><th>Excluir</th></tr></thead><tbody>${tags.map(t=>`<tr><td>${h(t)}</td><td>${state.members.filter(m=>(m.tags||[]).includes(t)).length}</td><td><button class="op-mini" data-tag="${h(t)}" onclick="deleteMemberTag(this.dataset.tag)" aria-label="Remover"><span class="b-ic" aria-hidden="true">${ICN.x}</span></button></td></tr>`).join('')||'<tr><td colspan="3" class="empty">Nenhuma tag cadastrada.</td></tr>'}</tbody></table></div></div>`);document.querySelector('#modalRoot .modal').classList.add('finance-record-modal');}
/* Os 5 blocos abaixo gravam cantina2:settings, que na RLS por papel é escrita
   exclusiva de admin/dono (classe 'catalogo'). Regra adotada, uniforme e fácil de
   auditar: TODO botão que grava settings exige 'config-sistema'. Sem esta guarda o
   caixa clicaria em Salvar dentro de uma tela que ele tem (Clientes, Fila de
   Atendimento, Painel de Senhas, Impressoras, Cardápio Digital) e levaria erro de
   permissão do banco, com banner de falha ao salvar pendurado na tela. */
function addMemberTag(){if(!requirePerm('config-sistema'))return;const tag=document.getElementById('newMemberTag').value.trim();if(!tag){toast('Informe a tag.');return;}state.settings.memberTags=[...new Set([...(state.settings.memberTags||[]),tag])];save('settings');closeModal();openMemberTagManager();}
async function deleteMemberTag(tag){if(!requirePerm('config-sistema'))return;if(!await confirmarAcao('Remover esta tag de todos os clientes?'))return;try{await MembersStore.removeTagEverywhere(tag);}catch(e){toast(e.message,'erro');renderAll();return;}state.settings.memberTags=(state.settings.memberTags||[]).filter(x=>x!==tag);save('settings');closeModal();openMemberTagManager();}
function openMemberTagFilter(){memberOptionsOpen=false;const tags=[...new Set([...(state.settings.memberTags||[]),...state.members.flatMap(m=>m.tags||[])])].sort();openModal('Filtrar por Tags',`<div class="consumer-form-frame"><div class="field"><label>Tag</label><select id="memberTagFilter"><option value="">Todas</option>${tags.map(t=>`<option>${h(t)}</option>`).join('')}</select></div></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="consumer-save" onclick="applyMemberTagFilter()"><span class="b-ic" aria-hidden="true">${ICN.search}</span> Filtrar</button></div>`);}
function applyMemberTagFilter(){const tag=document.getElementById('memberTagFilter').value;closeModal();const input=document.getElementById('memberSearch');if(input)input.value=tag?`Tag: ${tag}`:'';document.querySelectorAll('#memberRows tr[data-member-id]').forEach(row=>{const member=state.members.find(m=>m.id===row.dataset.memberId);row.style.display=!tag||(member&&member.tags||[]).includes(tag)?'':'none';});}
if(typeof document.addEventListener==='function')document.addEventListener('click',event=>{const button=event.target.closest&&event.target.closest('button');if(!button)return;const label=button.textContent.trim();if(label.includes('Importar Clientes')){event.preventDefault();event.stopImmediatePropagation();openMembersImportWizard();}else if(label.includes('Gerenciar Tags')){event.preventDefault();event.stopImmediatePropagation();openMemberTagManager();}else if(label.includes('Filtrar Tags')){event.preventDefault();event.stopImmediatePropagation();openMemberTagFilter();}},true);
if(typeof document.addEventListener==='function')document.addEventListener('change',event=>{const checkbox=event.target.closest&&event.target.closest('#view-associados .op-footer input[type="checkbox"]');if(!checkbox)return;event.preventDefault();openMemberArchiveManager();checkbox.checked=false;});
// 08/12 (estilo C aos poucos): Clientes refeita no visual A escolhido pelo dono. A tabela de 9 colunas virou
// grupos pela última visita (últimos 7 dias, últimos 30 dias, sumidos há mais de 30 dias, nunca compraram), com
// resumo no topo, abas Todos / Sócios / Colaboradores / Com fiado / Arquivados, busca, etiqueta e ordem.
let cliFiltro = { aba:'todos', q:'', tag:'', ordem:'visita' };
function cliFiltrar(campo, valor){ cliFiltro[campo] = valor; renderAssociados(); if(campo==='q'){ const i = document.getElementById('memberSearch'); if(i){ i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } }
function cliMovimento(){ // por cliente: última visita, visitas e gasto no mês (vendas fechadas que contam como receita)
  const mes = todayStr().slice(0,7), mapa = {};
  (state.sales||[]).forEach(s=>{
    if(!s.memberId || !saleCountsAsRevenue(s)) return;
    const dia = localDay(s.closedAt||s.openedAt); if(!dia) return;
    const x = mapa[s.memberId] || (mapa[s.memberId] = { ultima:'', visitasMes:0, gastoMes:0, pedidos:0 });
    x.pedidos++; if(dia>x.ultima) x.ultima = dia;
    if(dia.slice(0,7)===mes){ x.visitasMes++; x.gastoMes += Number(s.total)||0; }
  });
  return mapa;
}
function cliDiasSemVir(ultima){ return ultima ? -cpDias(ultima) : null; }
function cliQuando(d){ if(!d) return ''; const n = cliDiasSemVir(d); return n===0 ? 'veio hoje' : n===1 ? 'veio ontem' : 'última visita '+d.slice(8,10)+'/'+d.slice(5,7); }
function cliAniversarioMes(m){ const b = String(m.birthDate||''); return /^\d{4}-\d{2}-\d{2}$/.test(b) && b.slice(5,7)===todayStr().slice(5,7); }
function cliLinha(m, mv, grupo){
  const x = mv[m.id] || { ultima:'', visitasMes:0, gastoMes:0 }, dias = cliDiasSemVir(x.ultima);
  const chips = (Number(m.debt)>TOLERANCIA_CENTAVO ? `<span class="ag-chip pagamento">Fiado ${fmt(m.debt)}</span>` : '')
    + (memberIsColaborador(m) ? '<span class="ag-chip venda">Funcionário</span>' : '')
    + (cliAniversarioMes(m) ? `<span class="ag-chip venda">Aniversário ${h(m.birthDate.slice(8,10)+'/'+m.birthDate.slice(5,7))}</span>` : '')
    + (m.tags||[]).map(t=>`<span class="ag-chip">${h(t)}</span>`).join('');
  const sub = [m.phone||'sem telefone', x.ultima ? cliQuando(x.ultima) : 'nunca comprou', x.visitasMes ? x.visitasMes+(x.visitasMes===1?' visita':' visitas')+' no mês' : ''].filter(Boolean).join(' · ');
  const valor = grupo==='sumidos' ? `<b class="ag-aviso">${dias} dias</b><small class="ag-aviso">sem vir</small>` : grupo==='nunca' || m.archived ? '' : `<b>${fmt(x.gastoMes)}</b><small class="cli-mes">no mês</small>`;
  const bts = m.archived
    ? `<button type="button" class="ag-bt" onclick="event.stopPropagation();restoreMember(${jsArg(m.id)})">Restaurar</button>`
    : (m.phone ? `<button type="button" class="ag-bt" onclick="event.stopPropagation();cliWhatsApp(${jsArg(m.id)})">WhatsApp</button>` : '') + `<button type="button" class="ag-bt" onclick="event.stopPropagation();editMember(${jsArg(m.id)})">Editar</button>`;
  return `<div class="ag-row ag-clicavel${selectedMemberId===m.id?' ag-sel':''}" data-member-id="${h(m.id)}" onclick="selectMemberRow(${jsArg(m.id)})" ondblclick="editMember(${jsArg(m.id)})"><div class="ag-blk"><b class="fiado-cota">${h(m.code||'—')}</b><small>Cota</small></div><div class="ag-info"><div class="ag-t1">${h(m.name)} ${chips}</div><div class="ag-t2">${h(sub)}</div></div><div class="ag-valor">${valor}</div>${bts}</div>`;
}
function cliBusca(m){
  const q = semAcento(cliFiltro.q).trim().toLowerCase(); if(!q) return true;
  if(/^\d+$/.test(q)){ // só números: cota exata ("18" não traz 180, pedido do dono 15/11) ou telefone/CPF com 4+ dígitos
    if(String(m.code||'').trim().toLowerCase()===q) return true;
    return q.length>=4 && [m.phone, m.document].some(v=>String(v||'').replace(/\D/g,'').includes(q));
  }
  const t = semAcento([m.name, m.code, m.phone, m.email, m.document, m.address, m.district, memberIsColaborador(m)?'colaborador':'', ...(m.tags||[])].join(' ')).toLowerCase();
  return q.split(/\s+/).every(p=>t.includes(p));
}
function renderAssociados(){
  const el = document.getElementById('view-associados'); if(!el) return;
  const rolagem = el.scrollTop; // 02/12: a tela é refeita ao salvar e na atualização de 30 s; fica onde a pessoa estava
  const mv = cliMovimento(), todos = state.members||[], ativos = todos.filter(m=>!m.archived);
  const conta = { todos: ativos, socios: ativos.filter(m=>!memberIsColaborador(m)), colab: ativos.filter(m=>memberIsColaborador(m)), fiado: ativos.filter(m=>Number(m.debt)>TOLERANCIA_CENTAVO), arquivados: todos.filter(m=>m.archived) };
  if(selectedMemberId && !todos.some(m=>m.id===selectedMemberId)) selectedMemberId = null;
  const lista = (conta[cliFiltro.aba]||conta.todos).filter(m=>(!cliFiltro.tag || (m.tags||[]).includes(cliFiltro.tag)) && cliBusca(m));
  const ult = m=>(mv[m.id]||{}).ultima||'', gasto = m=>(mv[m.id]||{}).gastoMes||0;
  const ord = cliFiltro.ordem==='nome' ? (a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR')
    : cliFiltro.ordem==='cota' ? (a,b)=>(!a.code)-(!b.code) || String(a.code||'').localeCompare(String(b.code||''),'pt-BR',{numeric:true}) || String(a.name).localeCompare(String(b.name),'pt-BR')
    : cliFiltro.ordem==='gasto' ? (a,b)=>gasto(b)-gasto(a) || String(a.name).localeCompare(String(b.name),'pt-BR')
    : (a,b)=>ult(b).localeCompare(ult(a)) || String(a.name).localeCompare(String(b.name),'pt-BR');
  const grupo = (nome, cls, l, chave, extra)=>l.length ? `<section class="ag-grupo"><div class="ag-gh"><h2 class="${cls}">${nome}</h2><span class="ag-t2">${l.length} ${l.length===1?'cliente':'clientes'}</span>${extra||''}</div><div class="ag-card">${l.slice().sort(ord).map(m=>cliLinha(m,mv,chave)).join('')}</div></section>` : '';
  const totalMes = l=>`<span class="ag-gtot">${fmt(l.reduce((s,m)=>s+gasto(m),0))}</span>`;
  let grupos;
  if(cliFiltro.aba==='arquivados') grupos = grupo('Arquivados','', lista, 'arq');
  else {
    const d = m=>cliDiasSemVir(ult(m));
    const g7 = lista.filter(m=>ult(m) && d(m)<=7), g30 = lista.filter(m=>ult(m) && d(m)>7 && d(m)<=30), sum = lista.filter(m=>ult(m) && d(m)>30), nunca = lista.filter(m=>!ult(m));
    grupos = grupo('Vieram nos últimos 7 dias','ag-ok', g7, '7', totalMes(g7)) + grupo('Vieram nos últimos 30 dias','ag-info-c', g30, '30', totalMes(g30))
      + grupo('Sumidos há mais de 30 dias','ag-aviso', sum, 'sumidos', sum.some(m=>m.phone)?`<button type="button" class="ag-bt cli-chamar" onclick="cliChamarSumidos()">Chamar todos no WhatsApp</button>`:'') + grupo('Nunca compraram','', nunca, 'nunca');
  }
  const mes = todayStr().slice(0,7);
  const resumo = `<div class="ag-card ag-resumo"><div><span class="ag-t2">Clientes ativos</span><b>${ativos.length}</b></div><div><span class="ag-t2">Vieram este mês</span><b class="ag-ok">${ativos.filter(m=>ult(m).slice(0,7)===mes).length}</b></div><div><span class="ag-t2">Sumidos há +30 dias</span><b class="ag-aviso">${ativos.filter(m=>ult(m) && cliDiasSemVir(ult(m))>30).length}</b></div><div><span class="ag-t2">Aniversariantes do mês</span><b class="ag-info-c">${ativos.filter(cliAniversarioMes).length}</b></div></div>`;
  const abas = [['todos','Todos'],['socios','Sócios'],['colab','Funcionários'],['fiado','Com fiado'],['arquivados','Arquivados']].map(([k,t])=>`<button type="button" role="tab" aria-selected="${cliFiltro.aba===k}" class="${cliFiltro.aba===k?'on':''}" onclick="cliFiltrar('aba',${jsArg(k)})">${t}<span class="ag-n">${conta[k].length}</span></button>`).join('');
  const tags = [...new Set([...(state.settings.memberTags||[]), ...todos.flatMap(m=>m.tags||[])])].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const sel = !!selectedMemberId;
  const dataTxt = new Date(todayStr()+'T12:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
  el.innerHTML = `<div class="ag-tela"><div class="ag-topo"><div class="ag-topo-tit"><p class="ag-kicker">${h(dataTxt.charAt(0).toUpperCase()+dataTxt.slice(1))}</p></div>
    <div class="ag-acoes ag-menu-pai pdv-menu-wrap"><button type="button" class="op-btn" onclick="toggleMemberOptions()"><span class="b-ic" aria-hidden="true">${ICN.dots}</span> Opções</button>${memberOptionsOpen?`<div class="pdv-menu cli-menu"><button onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button><button onclick="exportMembersCsv()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar CSV</button><button onclick="fixExistingMemberCotas()"><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Corrigir Cota nos Nomes Já Importados</button><button onclick="openMemberTagManager()"><span class="b-ic" aria-hidden="true">${ICN.gear}</span> Gerenciar etiquetas</button></div>`:''}<button type="button" class="op-btn" onclick="selectedMemberId&&excluirSocio(selectedMemberId)" ${sel?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.trash}</span> Excluir</button><button type="button" class="op-btn" onclick="archiveSelectedMember()" ${sel&&cliFiltro.aba!=='arquivados'?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.folder}</span> Arquivar</button><button type="button" class="op-btn" onclick="openMembersImportWizard()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Importar</button><button type="button" class="op-btn primary" onclick="openMemberModal()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo cliente</button></div></div>
    ${resumo}
    <div class="ag-barra"><div class="ag-seg" role="tablist" aria-label="Clientes">${abas}</div></div>
    <div class="ag-barra"><input id="memberSearch" class="ag-busca" type="search" value="${h(cliFiltro.q)}" placeholder="Nome, cota, telefone, CPF ou etiqueta…" aria-label="Pesquisar cliente" oninput="cliFiltrar('q',this.value)">${tags.length?`<select aria-label="Etiqueta" onchange="cliFiltrar('tag',this.value)"><option value="">Todas as etiquetas</option>${tags.map(t=>`<option ${cliFiltro.tag===t?'selected':''}>${h(t)}</option>`).join('')}</select>`:''}<select aria-label="Ordem" onchange="cliFiltrar('ordem',this.value)">${[['visita','Última visita'],['nome','Nome'],['cota','Cota'],['gasto','Mais gastou no mês']].map(([k,t])=>`<option value="${k}" ${cliFiltro.ordem===k?'selected':''}>${t}</option>`).join('')}</select></div>
    <div id="memberRows" class="ag-grupos">${grupos || `<div class="ag-card"><p class="ag-vazio">${cliFiltro.q||cliFiltro.tag?'Nenhum cliente com esse filtro.':cliFiltro.aba==='arquivados'?'Nenhum cliente arquivado.':'Nenhum cliente ainda. Use "Novo cliente" ou "Importar".'}</p></div>`}</div></div>`;
  el.scrollTop = rolagem;
}
function cliWhatsApp(id, texto){
  const m = state.members.find(x=>x.id===id); if(!m || !m.phone){ toast('Este cliente não tem telefone cadastrado.'); return; }
  const d = String(m.phone).replace(/\D/g,'');
  window.open('https://wa.me/'+(d.length<=11?'55'+d:d)+(texto?'?text='+encodeURIComponent(texto):''), '_blank');
}
// Sumidos: a mensagem fica pronta e cada cliente tem o botão que abre a conversa ({nome} vira o primeiro nome).
function cliChamarSumidos(){
  const mv = cliMovimento(), sum = (state.members||[]).filter(m=>!m.archived && m.phone && (mv[m.id]||{}).ultima && cliDiasSemVir(mv[m.id].ultima)>30).sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));
  openModal('Chamar clientes sumidos', `<div class="cli-chamar-janela"><label class="field"><span>Mensagem</span><textarea id="cliMsgSumidos" rows="3">Oi, {nome}! Faz tempo que você não aparece por aqui. Estamos com saudade, passa pra nos ver!</textarea></label><p class="ag-t2">${sum.length} ${sum.length===1?'cliente':'clientes'}. Toque em Abrir conversa em cada um: o WhatsApp abre com a mensagem pronta.</p><div class="ag-card">${sum.map(m=>`<div class="ag-row"><div class="ag-info"><div class="ag-t1">${h(m.name)}</div><div class="ag-t2">${h(m.phone)} · ${h(cliQuando(mv[m.id].ultima))}</div></div><button type="button" class="ag-bt" onclick="this.textContent='Aberta';cliWhatsApp(${jsArg(m.id)}, document.getElementById('cliMsgSumidos').value.split('{nome}').join(${jsArg(String(m.name).split(' ')[0])}))">Abrir conversa</button></div>`).join('')}</div></div><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 &nbsp; Voltar</button></div>`);
}
function openMemberModal(id){
  const m = id ? state.members.find(x=>x.id===id) : null;
  // Tipo de cliente (D2, 08/11, pedido do dono): "Sócio" ou "Colaborador" (sem cota, desconto na
  // comanda, dívida que não bloqueia). Só o admin/dono escolhe; para o caixa o campo aparece travado
  // (novo = Sócio; existente = o tipo atual) e o tipo nunca vai na gravação (o banco também barra).
  const podeTipo = isAdminUser(), kindAtual = memberIsColaborador(m) ? 'colaborador' : 'socio';
  openModal(m?'Editar Cliente':'Novo Cliente', `<div class="record-body"><div class="record-tabs"><button data-tab="principal" class="active" onclick="setProductModalTab('principal')">Dados Principais</button><button data-tab="secundarios" onclick="setProductModalTab('secundarios')">Dados Secundários</button></div><section class="record-pane active" data-pane="principal"><div class="grid3"><div class="field"><label>Cota / Código</label><input id="mCode" value="${h(m?m.code||'':'')}" placeholder="Opcional (colaborador fica sem cota)"></div></div><div class="grid3"><div class="field cli-span2"><label>Nome</label><input id="mName" value="${h(m?m.name:'')}"></div><div class="field"><label for="mKind">Tipo</label><select id="mKind" ${podeTipo?'':'disabled title="Só o administrador define o tipo do cliente"'}><option value="socio" ${kindAtual==='socio'?'selected':''}>Sócio</option><option value="colaborador" ${kindAtual==='colaborador'?'selected':''}>Funcionário</option></select></div></div><div class="grid3"><div class="field"><label>Telefone Principal</label><input id="mPhone" value="${h(m?m.phone||'':'')}"></div><div class="field"><label>E-mail</label><input id="mEmail" type="email" value="${h(m?m.email||'':'')}"></div><div class="field"><label>Sexo</label><select id="mGender"><option value="">—</option><option ${m&&m.gender==='Feminino'?'selected':''}>Feminino</option><option ${m&&m.gender==='Masculino'?'selected':''}>Masculino</option><option ${m&&m.gender==='Outro'?'selected':''}>Outro</option></select></div></div><div class="grid3"><div class="field"><label>CPF ou CNPJ</label><input id="mDocument" value="${h(m?m.document||'':'')}"></div><div class="field"><label>RG ou IE</label><input id="mRegistry" value="${h(m?m.registry||'':'')}"></div><div class="field"><label>Data de Nascimento</label><input id="mBirth" type="date" value="${h(m?m.birthDate||'':'')}"></div></div><h3 class="cli-secao">Endereço Principal</h3><div class="grid4"><div class="field"><label>CEP</label><input id="mZip" value="${h(m?m.zip||'':'')}"></div><div class="field cli-span2"><label>Endereço</label><input id="mAddress" value="${h(m?m.address||'':'')}"></div><div class="field"><label>Número</label><input id="mNumber" value="${h(m?m.addressNumber||'':'')}"></div></div><div class="grid4"><div class="field"><label>Complemento</label><input id="mComplement" value="${h(m?m.addressComplement||'':'')}"></div><div class="field"><label>Bairro</label><input id="mDistrict" value="${h(m?m.district||'':'')}"></div><div class="field"><label>Cidade</label><input id="mCity" value="${h(m?m.city||'São Paulo':'São Paulo')}"></div><div class="field"><label>UF</label><input id="mUf" maxlength="2" value="${h(m?m.uf||'SP':'SP')}"></div></div><div class="row"><div class="field"><label>Ponto de Referência</label><input id="mReference" value="${h(m?m.reference||'':'')}"></div><div class="field"><label>Código IBGE</label><input id="mIbge" value="${h(m?m.ibge||'':'')}"></div></div></section><section class="record-pane" data-pane="secundarios"><div class="grid3"><div class="field"><label>Tags</label><input id="mTags" value="${h(m?(m.tags||[]).join(', '):'')}" placeholder="VIP, delivery, clube"></div><div class="field"><label>Pontos de fidelidade</label><input value="${Number(m&&m.points)||0}" disabled></div></div><div class="field"><label>Observações</label><textarea id="mNotes" rows="5">${h(m?m.notes||'':'')}</textarea></div><label class="item-line lgpd-optin"><span>Aceita receber campanhas e promoções <small class="sub">(LGPD: consentimento; a cobrança de fiado não depende disto)</small></span><input id="mMarketing" type="checkbox" ${m&&m.marketingOptIn?'checked':''}></label>${m?`<div class="lgpd-actions"><span class="sub">Privacidade (LGPD):</span><button type="button" class="op-btn" onclick="exportMemberData(${jsArg(m.id)})"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar dados</button>${isAdminUser()?`<button type="button" class="op-btn" onclick="anonymizeMember(${jsArg(m.id)})">Anonimizar</button><button type="button" class="op-btn" onclick="excluirSocio(${jsArg(m.id)})">Excluir</button>`:''}<button type="button" class="link-btn" onclick="openPrivacyNotice()">Aviso de privacidade</button></div>`:''}<p class="sub">${memberIsColaborador(m)?`Colaborador: ${h(String(descontoColaborador()).replace('.',','))}% de desconto na comanda. Saldo devedor atual: <b>${fmt(m.debt)}</b>; a dívida do colaborador não bloqueia o consumo e é descontada do salário pelo administrador.`:(Number(m&&m.debt)||0)<-TOLERANCIA_CENTAVO?`✓ Crédito disponível: <b>${fmt(-(Number(m&&m.debt)||0))}</b>. É abatido automaticamente no total da próxima compra vinculada a este sócio.`:`Saldo devedor atual: <b>${fmt(m?m.debt:0)}</b>. Com fiado em aberto o sócio fica bloqueado até pagar (o administrador pode liberar com a senha).`} Lançamentos ficam em Financeiro → Fiado.</p></section><div class="record-actions"><button class="op-btn" onclick="closeModal()">Voltar</button><button class="op-btn primary" id="mSaveBtn">Salvar e Voltar</button></div></div>`,true);
  document.querySelector('#modalRoot .modal').classList.add('record-modal','janela-g'); // 25/11 (padrão, lote 9): largura G (960)
  document.getElementById('mSaveBtn').onclick = async ()=>{
    const name = document.getElementById('mName').value.trim();
    if(!name){ toast('Informe o nome do associado.'); return; }
    const data = { name, code:document.getElementById('mCode').value.trim(), phone:document.getElementById('mPhone').value.trim(),email:document.getElementById('mEmail').value.trim(),gender:document.getElementById('mGender').value,document:document.getElementById('mDocument').value.trim(),registry:document.getElementById('mRegistry').value.trim(),birthDate:document.getElementById('mBirth').value,zip:document.getElementById('mZip').value.trim(),address:document.getElementById('mAddress').value.trim(),addressNumber:document.getElementById('mNumber').value.trim(),addressComplement:document.getElementById('mComplement').value.trim(),district:document.getElementById('mDistrict').value.trim(),city:document.getElementById('mCity').value.trim(),uf:document.getElementById('mUf').value.trim().toUpperCase(),reference:document.getElementById('mReference').value.trim(),ibge:document.getElementById('mIbge').value.trim(),tags:document.getElementById('mTags').value.split(',').map(x=>x.trim()).filter(Boolean),notes:document.getElementById('mNotes').value.trim(),marketingOptIn:!!document.getElementById('mMarketing')?.checked };
    if(podeTipo) data.kind = document.getElementById('mKind').value==='colaborador' ? 'colaborador' : 'socio';
    // 18/12/2026 (dono, cota 4023): toque duplo no Salvar criava o sócio duas vezes. O botão trava enquanto grava.
    const btn = document.getElementById('mSaveBtn');
    if(btn.dataset.salvando==='1') return;
    btn.dataset.salvando = '1'; btn.disabled = true;
    try{
      if(!await resolverCotaRepetida(data.code, m && m.id, m ? m.code : '')) return;
      const saved = m ? await MembersStore.update(m.id, data) : await MembersStore.create(data);
      closeModal(); renderAll(); toast('Associado salvo.');
      return saved;
    }catch(e){ toast('Não foi possível salvar o cliente agora. Confira a internet e tente de novo.', 'erro'); }
    finally{ btn.dataset.salvando = ''; btn.disabled = false; }
  };
}
/* 18/12/2026 (dono): cota que já é de outro cliente ativo. Pergunta antes de gravar:
   "Cota vendida" arquiva o antigo (histórico guardado; com fiado em aberto não deixa, igual ao Arquivar),
   "Salvar mesmo assim" deixa os dois, "Voltar" não grava. Só confere quando a cota é nova ou mudou. true = pode gravar. */
function cotaRepetidaDe(code, idAtual){
  const c = String(code||'').trim();
  return c ? (state.members||[]).find(x=>x && x.id!==idAtual && !x.archived && String(x.code||'').trim()===c) || null : null;
}
async function resolverCotaRepetida(code, idAtual, codeAntes){
  if(String(code||'').trim()===String(codeAntes||'').trim()) return true;
  const outro = cotaRepetidaDe(code, idAtual);
  if(!outro) return true;
  const deve = Number(outro.debt)||0, comFiado = deve > TOLERANCIA_CENTAVO;
  const r = await new Promise(resolve=>{
    const old = document.getElementById('confirmRoot'); if(old) old.remove();
    const root = document.createElement('div');
    root.id = 'confirmRoot'; root.className = 'confirm-backdrop';
    root.innerHTML = `<div class="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="cotaTit" aria-describedby="cotaMsg"><h3 id="cotaTit">A cota ${h(String(code).trim())} já é de ${h(outro.name)}</h3>`
      + `<p id="cotaMsg" class="sub">${comFiado ? `${h(outro.name)} tem fiado em aberto de <b>${h(fmt(deve))}</b>. Para a cota vendida, receba o fiado antes de arquivar.` : 'Se a cota foi vendida, o cliente antigo é arquivado: o histórico dele fica guardado em Arquivados.'}</p>`
      + `<div class="confirm-actions cota-acoes"><button type="button" class="btn" data-a="voltar">Voltar</button><button type="button" class="btn" data-a="salvar">Salvar mesmo assim</button><button type="button" class="btn btn-primary" data-a="vendida" ${comFiado?'disabled':''}>Cota vendida: arquivar ${h(String(outro.name).split(' ')[0])}</button></div></div>`;
    const done = v=>{ document.removeEventListener('keydown', onKey, true); root.remove(); resolve(v); };
    const onKey = e=>{ if(e.key==='Escape'){ e.preventDefault(); e.stopImmediatePropagation(); done('voltar'); } };
    root.addEventListener('click', e=>{ const b = e.target.closest && e.target.closest('[data-a]'); if(b && !b.disabled) done(b.dataset.a); else if(e.target===root) done('voltar'); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(root);
    root.querySelector('[data-a="voltar"]').focus();
  });
  if(r==='voltar') return false;
  if(r==='vendida'){
    try{ await MembersStore.archive(outro.id, currentUser ? currentUser.name : ''); }
    catch(e){ toast('Não foi possível arquivar '+outro.name+' agora. Nada foi salvo; tente de novo.', 'erro'); return false; }
    if(selectedMemberId===outro.id) selectedMemberId = null;
    logAction('Cota '+String(code).trim()+' vendida: '+outro.name+' arquivado');
  }
  return true;
}
const openMemberModalBase=openMemberModal;
openMemberModal=function(id){openMemberModalBase(id);const member=id?state.members.find(x=>x.id===id):null;window.memberDependentsDraft=Array.isArray(member&&member.dependents)?member.dependents.map(d=>({...d})):[];const tabs=document.querySelector('#modalRoot .record-tabs'),actions=document.querySelector('#modalRoot .record-actions'),body=actions&&actions.parentElement;if(!tabs||!actions||!body)return;tabs.insertAdjacentHTML('beforeend','<button data-tab="dependentes" onclick="setProductModalTab(\'dependentes\');renderMemberDependents()">Dependentes</button>');actions.insertAdjacentHTML('beforebegin','<section class="record-pane" data-pane="dependentes"><div class="op-toolbar cli-dep-barra"><div><b>Dependentes vinculados à cota</b><p class="sub">Controle individualmente quem pode fazer pedidos.</p></div><span class="op-toolbar-spacer"></span><button type="button" class="op-btn primary" onclick="addMemberDependentRow()"><span class="b-ic" aria-hidden="true">'+ICN.plus+'</span> Novo Dependente</button></div><div class="finance-grid cli-dep"><table><thead><tr><th>Nome</th><th>Parentesco</th><th>Documento/Identificação</th><th>Pode pedir</th><th>Excluir</th></tr></thead><tbody id="memberDependentRows"></tbody></table></div></section>');const saveButton=document.getElementById('mSaveBtn'),originalSave=saveButton.onclick;saveButton.onclick=async ()=>{syncMemberDependentsDraft();const saved=await originalSave();if(saved){const dependents=window.memberDependentsDraft.map(d=>({...d,name:String(d.name||'').trim()})).filter(d=>d.name);try{await MembersStore.saveDependents(saved.id,dependents);}catch(e){toast('O cadastro foi salvo, mas os dependentes não. Confira a internet e salve de novo.','erro');}}};renderMemberDependents();};
function renderMemberDependents(){const body=document.getElementById('memberDependentRows');if(!body)return;body.innerHTML=(window.memberDependentsDraft||[]).map((d,index)=>`<tr data-dependent-index="${index}"><td><input class="dep-name" value="${h(d.name||'')}" placeholder="Nome completo"></td><td><input class="dep-relationship" value="${h(d.relationship||'')}" placeholder="Filho, cônjuge..."></td><td><input class="dep-document" value="${h(d.document||'')}"></td><td class="cli-imp-centro"><label><input class="dep-can-order" type="checkbox" ${d.canOrder!==false?'checked':''}> <span>${d.canOrder!==false?'Autorizado':'Bloqueado'}</span></label></td><td><button type="button" class="op-mini" onclick="removeMemberDependent(${index})" aria-label="Remover"><span class="b-ic" aria-hidden="true">${ICN.x}</span></button></td></tr>`).join('')||'<tr><td colspan="5" class="empty">Nenhum dependente cadastrado.</td></tr>';body.querySelectorAll('.dep-can-order').forEach(input=>input.onchange=()=>{input.nextElementSibling.textContent=input.checked?'Autorizado':'Bloqueado';});}
function syncMemberDependentsDraft(){document.querySelectorAll('#memberDependentRows tr[data-dependent-index]').forEach(row=>{const d=window.memberDependentsDraft[Number(row.dataset.dependentIndex)];if(!d)return;d.name=row.querySelector('.dep-name').value.trim();d.relationship=row.querySelector('.dep-relationship').value.trim();d.document=row.querySelector('.dep-document').value.trim();d.canOrder=row.querySelector('.dep-can-order').checked;});}
function addMemberDependentRow(){syncMemberDependentsDraft();window.memberDependentsDraft.push({id:uid(),name:'',relationship:'',document:'',canOrder:true});renderMemberDependents();setTimeout(()=>document.querySelector('#memberDependentRows tr:last-child .dep-name')?.focus(),0);}
function removeMemberDependent(index){syncMemberDependentsDraft();window.memberDependentsDraft.splice(index,1);renderMemberDependents();}
function editMember(id){ openMemberModal(id); }
// 30/11 (pedido do dono): Excluir sócio. Sem histórico, o cadastro sai de vez (member_excluir no banco).
// Com histórico (vendas, fiado, pontos, pedidos), oferece anonimizar: apaga nome, documento e contatos e
// mantém os valores nos relatórios. Saldo em aberto ou comanda aberta bloqueiam. Só administrador.
const EXCLUIR_RECUSAS={'sem permissao para excluir':'Só o administrador exclui cadastro.','socio nao encontrado':'Sócio não encontrado.','saldo diferente de zero':'Zere o saldo (fiado ou crédito) antes de excluir.'};
const excluirSocio = singleFlight('excluirSocio', async function(id){
  const m=state.members.find(x=>x.id===id); if(!m) return;
  if(!isAdminUser()){ toast('Só o administrador exclui cadastro.'); return; }
  if(Math.abs(Number(m.debt)||0)>TOLERANCIA_CENTAVO){ toast('Zere o saldo (fiado ou crédito) antes de excluir.'); return; }
  if(state.sales.some(s=>s.memberId===id && s.status==='open' && !s.canceled)){ toast('Feche a comanda aberta deste sócio antes de excluir.'); return; }
  if(!await confirmarAcao('Excluir '+m.name+'?', { message:'O cadastro e os dependentes são apagados de vez. Não dá para desfazer.', confirmLabel:'Excluir', danger:true })) return;
  let temHistorico=false;
  if(isCloudMode()){
    let r;
    try{ const { data, error } = await supabaseClient.rpc('member_excluir', { p_member_id:id }); if(error) throw error; r=data||{}; }
    catch(e){ toast('Não foi possível excluir agora: '+(e.message||'erro')+'. Tente de novo.','error'); return; }
    if(r.erro==='tem historico') temHistorico=true;
    else if(r.erro){ toast(EXCLUIR_RECUSAS[r.erro]||r.erro,'error'); return; }
  } else {
    temHistorico = state.sales.some(s=>s.memberId===id) || (Number(m.points)||0)!==0 || (Array.isArray(m.pointsHistory)&&m.pointsHistory.length>0) || (Array.isArray(m.debtHistory)&&m.debtHistory.length>0);
    if(!temHistorico){ state.members=state.members.filter(x=>x.id!==id); await save('members'); }
  }
  if(temHistorico){
    if(m.anonymizedAt){ toast('Este cadastro tem histórico e já foi anonimizado: os valores ficam nos relatórios.'); return; }
    if(await confirmarAcao('Este sócio tem histórico', { message:'Ele tem vendas, fiado ou pontos registrados, e apagar quebraria os relatórios. Quer anonimizar? Apaga nome, documento e contatos e mantém só os valores.', confirmLabel:'Anonimizar', cancelLabel:'Cancelar', danger:true })) anonymizeMember(id);
    return;
  }
  state.members=state.members.filter(x=>x.id!==id);
  if(selectedMemberId===id) selectedMemberId=null;
  logAction('Sócio excluído: '+(m.code?'cota '+m.code:'sem cota'));
  closeModal(); renderAll(); toast('Cadastro excluído.');
});
async function deleteMember(id){const member=state.members.find(m=>m.id===id);if(!member)return;if(Number(member.debt)>0){toast('Quite o saldo devedor antes de arquivar este cliente.');return;}if(!await confirmarAcao('Arquivar este cliente? O histórico de pedidos será preservado.'))return;await MembersStore.archive(id,currentUser.name);selectedMemberId=null;renderAll();toast('Cliente arquivado.');}

