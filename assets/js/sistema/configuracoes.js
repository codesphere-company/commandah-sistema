/* ============ CONFIGURAÇÕES DO SISTEMA ============ */
let settingsPane='geral';
function setSettingsPane(pane){settingsPane=pane;renderConfigSistema();}
// 05/12 (reorganização do menu): atalhos que abrem as Configurações do Sistema já no ajuste certo.
function abrirHorarioCozinha(){activeRibbonAction='Configurações do Sistema';settingsPane='cozinhahorario';switchView('config-sistema');}
// 07/12 (lote 4, visual A): Ajustes do Caixa abre a seção Caixa (antes rolava a Geral até o bloco e o menu da esquerda sumia).
function abrirAjustesDoCaixa(){activeRibbonAction='Configurações do Sistema';settingsPane='caixa';switchView('config-sistema');}
function openSystemSettings(){activeRibbonAction='Configurações do Sistema';settingsPane='geral';switchView('config-sistema');}
function openNumberingSettings(){activeRibbonAction='Numeração de Pedidos';settingsPane='numeracao';switchView('config-sistema');}
function renderNumberingStandalone(el,s){
  const preview=String(Math.max(Number(state.orderCounter)||0,s.customNumbering?(Number(s.numberingStart)||100)-1:0)+1),history=s.numberingHistory||[];
  // 07/12 (lote 2, visual A): Numeração não é lista; vira formulário numa coluna, no molde das telas, com Voltar e Salvar no rodapé.
  el.innerHTML=`<div class="workspace-gray"><section class="op-window lista-form"><header class="op-titlebar"><span>Numeração de Pedidos</span><span class="op-controls"><button type="button" onclick="closeOperationalWindow()" aria-label="Fechar" title="Fechar">${ICN.x}</button></span></header><div class="lista-form-corpo"><p class="lista-ajuda">Número que aparece em cada pedido. Use para começar de um número seu (ex.: 100) ou zerar a contagem.</p><label class="kh-ligar"><input id="numEnabled" type="checkbox" ${s.customNumbering?'checked':''} onchange="updateNumberingPreview()"> Usar numeração própria nos pedidos</label><div class="field"><label for="numStart">Começa com</label><input id="numStart" type="number" min="1" inputmode="numeric" value="${Number(s.numberingStart)||100}" oninput="updateNumberingPreview()"></div><div class="num-cartoes"><div><span>Próximo código</span><b id="numberingPreview" class="mono">${h(preview)}</b></div><div><span>Último criado</span><b class="mono">${h(String(state.orderCounter||'—'))}</b></div></div><div><button type="button" class="op-btn" onclick="resetOrderCounter()"><span class="b-ic" aria-hidden="true">${ICN.refresh}</span> Limpar / Resetar</button></div>${history.slice(0,3).map(x=>`<p class="sub">${reportDateTime(x.at)} · ${h(x.user)} · início ${h(String(x.start))}</p>`).join('')}</div><div class="lista-form-rodape"><button type="button" class="op-btn" onclick="openSystemSettings()"><span class="b-ic" aria-hidden="true">${ICN.chevLeft}</span> Voltar</button><button type="button" class="op-btn primary" id="numSave"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div></section></div>`;
  document.getElementById('numSave').onclick=()=>{const enabled=document.getElementById('numEnabled').checked,start=Math.max(1,parseInt(document.getElementById('numStart').value,10)||100);state.settings={...s,customNumbering:enabled,numberingStart:start};state.settings.numberingHistory=[{at:new Date().toISOString(),user:currentUser.name,start,enabled},...(s.numberingHistory||[])].slice(0,20);if(enabled)setOrderCounter(start-1,false);save('settings');logAction('Configuração da numeração de pedidos atualizada');renderAll();toast('Numeração salva.');};
}
function updateNumberingPreview(){const enabled=document.getElementById('numEnabled')?.checked,start=Math.max(1,parseInt(document.getElementById('numStart')?.value,10)||1),next=enabled?Math.max(Number(state.orderCounter)||0,start-1)+1:(Number(state.orderCounter)||0)+1,el=document.getElementById('numberingPreview');if(el)el.textContent=String(next);}
function renderConfigSistema(){
  const el = document.getElementById('view-config-sistema');
  const s = state.settings;
  if(settingsPane==='numeracao'){renderNumberingStandalone(el,s);return;}
  // Auditoria 31/10: saíram as abas e os campos que gravavam e nada lia (Minhas Definições,
  // Origem de Clientes, Código de Barras por KG, Mesa/Comanda, Razão Social, Inscrição Estadual,
  // prefixo/dígitos da numeração e as abas escondidas de numeração e impressora). Os valores já
  // gravados ficam em state.settings (o salvar espalha ...s); só não aparecem mais.
  // Áreas de Entrega só aparece com o módulo Delivery liberado (hoje em construção).
  const semDelivery=HIDDEN_MODULES.has('Delivery')||MODULOS_EM_CONSTRUCAO.has('Delivery');
  // 25/11 (padrão, lote 4): ícone do ICN no lugar dos símbolos ⚙ ▤ 🗺 🕒 ▣.
  const nav=[['geral','Geral','gear'],...(isAdminUser()?[['caixa','Caixa','cash'],['garcom','App do garçom','phone']]:[]),['cupom','Ajustes do Cupom','receipt'],...(semDelivery?[]:[['entrega','Áreas de Entrega','map']]),['sobre','Sobre','question']];
  // 11/12 (dono): o Horário da Cozinha fica só em Configurações › Áreas e impressão (abrirHorarioCozinha). Aberto
  // por lá, a tela aparece sozinha, sem o menu das Configurações do Sistema.
  const soHorario=settingsPane==='cozinhahorario';
  const kh=s.kitchenHours||{};
  if(settingsPane==='entrega'&&semDelivery)settingsPane='geral';
  if(settingsPane==='caixa'&&!isAdminUser())settingsPane='geral';
  if(settingsPane==='garcom'&&!isAdminUser())settingsPane='geral'; // 15/12 (dono): só o administrador liga e desliga os cards do garçom // revisão #570: a seção Caixa só tem conteúdo para admin
  el.innerHTML=`<div class="workspace-gray"><section class="settings-window"><header class="op-titlebar">${soHorario?'Horário da Cozinha':'Configurações'}</header><div class="settings-layout${soHorario?' settings-layout-sozinho':''}">${soHorario?'':`<nav class="settings-nav">${nav.map(([id,label,ic])=>`<button class="${settingsPane===id?'active':''}" onclick="setSettingsPane(${jsArg(id)})"><span class="b-ic" aria-hidden="true">${ICN[ic]}</span>${label}</button>`).join('')}</nav>`}<div class="settings-content">
  <section class="settings-pane ${settingsPane==='geral'?'active':''}"><h3>Dados do Estabelecimento</h3><div class="settings-section" style="display:grid;grid-template-columns:auto 1fr;gap:22px;align-items:center"><div class="brand-previews"><figure><div class="brand-preview" id="brandPreview">${s.brandLogo?`<img src="${s.brandLogo}" alt="Logotipo para o modo claro">`:'Logotipo'}</div><figcaption>Modo claro</figcaption></figure><figure><div class="brand-preview brand-preview-escuro">${s.brandLogoDark?`<img src="${s.brandLogoDark}" alt="Logotipo para o modo escuro">`:'Logotipo'}</div><figcaption>Modo escuro</figcaption></figure></div><div><b>Identidade visual</b><p class="sub">Personalize a instalação para cada estabelecimento.</p><div style="display:flex;gap:8px;margin-bottom:8px"><button class="op-btn" onclick="selectBrandLogo()">Logotipo do modo claro</button><button class="op-btn" onclick="clearBrandLogo()">Limpar</button><button class="op-btn" onclick="selectBrandLogo('escuro')">Logotipo do modo escuro</button><button class="op-btn" onclick="clearBrandLogo('escuro')">Limpar</button><input id="brandLogoFile" type="file" accept="image/*" hidden></div><p class="sub" style="margin:0 0 12px">No modo escuro o sistema usa o logotipo do modo escuro; sem ele, usa o do modo claro.</p><p class="sub">As cores do sistema são as do Commandah. O estabelecimento personaliza o logotipo e o nome.</p></div></div><div class="grid2"><div class="field"><label>Nome fantasia</label><input id="cfgName" value="${h(s.clubName||'')}"></div><div class="field"><label>CNPJ</label><input id="cfgCnpj" value="${h(s.cnpj||'')}"></div><div class="field"><label>Telefone Principal</label><input id="cfgPhone" value="${h(s.phone||'')}"></div><div class="field"><label>CEP</label><input id="cfgZip" value="${h(s.zip||'')}"></div></div><div class="row"><div class="field"><label>Endereço</label><input id="cfgAddress" value="${h(s.address||'')}"></div><div class="field"><label>Número</label><input id="cfgNumber" value="${h(s.addressNumber||'')}"></div></div><div class="grid3"><div class="field"><label>Bairro</label><input id="cfgDistrict" value="${h(s.district||'')}"></div><div class="field"><label>Cidade</label><input id="cfgCity" value="${h(s.city||'')}"></div><div class="field"><label>UF</label><input id="cfgUf" maxlength="2" value="${h(s.uf||'')}"></div></div><div class="settings-section"><h3>Modelo de negócio</h3><p class="sub">Isso muda como as comandas são abertas em todo o sistema.</p><div class="field"><label>Tipo de estabelecimento</label><select id="cfgOperationMode">
      <option value="clube" ${(s.operationMode||'clube')==='clube'?'selected':''}>Clube com associados (cota, titular e dependentes)</option>
      <option value="bar" ${s.operationMode==='bar'?'selected':''}>Bar/Restaurante/Lanchonete (mesa ou nome do cliente, sem cadastro de sócio)</option>
    </select></div></div><div class="settings-section"><h3>Outras configurações</h3><div class="grid3"><div class="field"><label>Taxa de serviço (%)</label><input id="cfgServiceRate" type="number" min="0" step="0.01" value="${Number(s.serviceRate)||0}"></div>${isAdminUser()?`<div class="field"><label for="cfgStaffDiscount">Desconto do colaborador (%)</label><input id="cfgStaffDiscount" type="number" min="0" max="100" step="0.5" value="${descontoColaborador()}"><small class="sub">Sozinho na comanda de cliente do tipo Colaborador.</small></div>`:''}</div></div>${blocoLocalEntrega(s)}${blocoParcelamento(s)}${blocoConferenciaBarrar(s)}</section>
  ${isAdminUser()?(()=>{const gc=s.garcomCards||{},isBar=(s.operationMode||'clube')==='bar';const lig=(id,nome,desc,on)=>`<label class="kh-ligar gc-cfg-card"><input type="checkbox" id="cfgGc_${id}" ${on?'checked':''}><span><b>${nome}</b><small>${desc}</small></span></label>`;return `<section class="settings-pane ${settingsPane==='garcom'?'active':''}"><h3>App do garçom</h3><p class="sub">Escolha os cards que aparecem no início do app do garçom. Num evento só à vista, deixe só a Ficha. Só o administrador muda.</p><div class="settings-section gc-cfg-lista">${lig('ficha','Ficha','Venda à vista com número. O número sai no papel do cliente e na TV.',gc.ficha!==false)}${lig('mesa','Mesa','Abre ou continua a comanda da mesa.',gc.mesa!==false)}${isBar?'':lig('cota','Cota','Lança na conta do sócio.',gc.cota!==false)}</div></section>`;})():''}
  <section class="settings-pane ${settingsPane==='caixa'?'active':''}"><h3>Caixa</h3>${blocoCaixaPorOperador(s)}</section>
  <section class="settings-pane ${settingsPane==='cupom'?'active':''}"><h3>Ajustes do Cupom</h3><div class="field"><label>Texto de rodapé</label><textarea id="cfgFooter" rows="4">${h(s.receiptFooter||'')}</textarea></div><div class="field"><label>Chave Pix</label><input id="cfgPix" value="${h(s.pixKey||'')}" placeholder="CNPJ, e-mail, +55 telefone ou chave aleatória"></div><div class="field"><label>Nome de quem recebe o Pix</label><input id="cfgPixNome" maxlength="25" value="${h(s.pixNome||'')}" placeholder="Como aparece no banco do cliente"></div><div class="field"><label>Cidade (Pix)</label><input id="cfgPixCidade" maxlength="15" value="${h(s.pixCidade||'')}" placeholder="Ex.: Maringá"></div><p class="sub">O rodapé sai no fim do comprovante de venda impresso pelo agente (Áreas do Clube › Impressoras). A chave Pix vai na mensagem de cobrança pelo WhatsApp. Com nome e cidade preenchidos, a conta mandada pelo WhatsApp (plano Pro) leva o Pix copia e cola e o QR com o valor.</p></section>
  <section class="settings-pane ${settingsPane==='fundo'?'active':''}"><h3>Imagem de Fundo</h3><p class="sub">Personalização visual local. Nenhuma imagem proprietária do sistema de referência é copiada.</p><div class="product-image-box" id="backgroundPreview" style="width:330px;height:185px">${s.backgroundImage?`<img src="${s.backgroundImage}" alt="Fundo" style="width:100%;height:100%;object-fit:cover">`:'Sem imagem selecionada'}</div><div style="display:flex;gap:8px;margin-top:10px"><button class="op-btn" onclick="selectBackgroundImage()">Selecionar imagem…</button><button class="op-btn" onclick="clearBackgroundImage()">Limpar</button></div><input id="backgroundImageFile" type="file" accept="image/*" hidden></section>
  <section class="settings-pane ${settingsPane==='entrega'?'active':''}"><h3>Áreas de Entrega</h3><p class="sub">Cadastre bairros, taxas e prazos. Cálculo automático de mapas e rotas depende de provedor externo.</p><div style="display:flex;justify-content:flex-end;margin-bottom:8px"><button class="op-btn primary" onclick="openDeliveryAreaModal()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Nova Área</button></div><div class="finance-grid" style="height:335px"><table><thead><tr><th>Bairro / Região</th><th>Cidade</th><th>Taxa</th><th>Prazo</th><th>Pedido Mínimo</th><th>Status</th><th>Ações</th></tr></thead><tbody>${(s.deliveryAreas||[]).map(a=>`<tr><td>${h(a.name)}</td><td>${h(a.city||'—')}</td><td>${fmt(a.fee)}</td><td>${Number(a.minutes)||0} min</td><td>${fmt(a.minimum)}</td><td>${a.active!==false?'Ativa':'Pausada'}</td><td><button class="op-mini" onclick="openDeliveryAreaModal(${jsArg(a.id)})" aria-label="Editar"><span class="b-ic" aria-hidden="true">${ICN.pencil}</span></button><button class="op-mini" onclick="deleteDeliveryArea(${jsArg(a.id)})" aria-label="Remover"><span class="b-ic" aria-hidden="true">${ICN.x}</span></button></td></tr>`).join('')||'<tr><td colspan="7" class="empty">Nenhuma área de entrega cadastrada.</td></tr>'}</tbody></table></div><button class="op-btn" style="margin-top:10px" onclick="openMapKeyConfig()"><span class="b-ic" aria-hidden="true">${ICN.gear}</span> Configurar mapas</button></section>
  <section class="settings-pane ${settingsPane==='cozinhahorario'?'active':''}">${soHorario?'':'<h3>Horário da Cozinha</h3>'}<p class="sub">Fora do horário, o monitor da cozinha mostra <b>Cozinha fechada</b> e quem lançar item da cozinha recebe um aviso (pode confirmar mesmo assim). O cardápio digital e o totem não enviam itens da cozinha fora do horário.</p><label class="kh-ligar"><input type="checkbox" id="khAtivo" ${kh.ativo?'checked':''} onchange="khAtualizarEstado()"> <b>Usar horário da cozinha</b></label><div id="khEstado" class="kh-estado">${khEstadoHtml(kh.ativo)}</div><div class="kh-grid">${[1,2,3,4,5,6,0].map(d=>{const c=(kh.dias||{})[d]||{abre:'11:00',fecha:'22:00'};return `<div class="kh-dia"><b>${DIAS_SEMANA[d]}</b><label class="kh-aberta"><input type="checkbox" class="kh-on" data-dia="${d}" ${c.fechado?'':'checked'}> Aberta</label><input type="time" class="kh-abre" data-dia="${d}" value="${h(c.abre||'11:00')}" aria-label="Abre (${DIAS_SEMANA[d]})"><span>às</span><input type="time" class="kh-fecha" data-dia="${d}" value="${h(c.fecha||'22:00')}" aria-label="Fecha (${DIAS_SEMANA[d]})"></div>`;}).join('')}</div><p class="sub">Fecha depois da meia-noite? Coloque o horário do dia seguinte, por exemplo 18:00 às 02:00.</p></section>
  <section class="settings-pane ${settingsPane==='sobre'?'active':''}"><h3>Sobre</h3><p>Commandah — comandas, caixa, cozinha e fiado do clube.</p><p class="sub">Armazenamento: ${storageApi.mode}. Produtos: ${state.products.length}. Clientes: ${state.members.length}. Vendas: ${state.sales.length}.</p>
    ${getTenantId()?`<div class="panel" style="margin-top:14px;background:var(--cream)"><b>Código deste estabelecimento</b><p class="sub">Use este mesmo código pra configurar qualquer outro computador/celular que precise ver os mesmos dados. Guarde em local seguro.</p><div class="row" style="align-items:center"><input readonly value="${h(getTenantId())}" class="mono" style="font-weight:700" onclick="this.select()"><button class="btn btn-sm" onclick="copyTenantCode()">Copiar</button></div><button class="btn btn-sm btn-danger" style="margin-top:10px" onclick="changeTenantSetup()">Trocar/reconfigurar este aparelho</button></div>`:''}
  </section>
  <div class="settings-save"><button class="op-btn primary" id="cfgSaveBtn">Salvar</button></div></div></div></section></div>`;
  document.getElementById('cfgSaveBtn').onclick = async ()=>{
    // Caixa por operador (13/11): mudar o modo com caixa aberto deixaria sessão órfã (liga) ou turno preso (desliga).
    // Relê do servidor antes: ligar exige o caixa único fechado; desligar exige todos os turnos fechados.
    const cbModo = document.getElementById('cfgCaixaPorOperador');
    if(cbModo && isAdminUser() && cbModo.checked !== modoCaixaPorOperador()){
      let aberto = true;
      try{
        if(isCloudMode()){
          if(cbModo.checked){ const r = await storageApi.get(STORE.cashSession); const ses = r && r.value ? JSON.parse(r.value) : null; aberto = !!(ses && ses.status!=='closed'); }
          else { const l = await lerTurnosDoServidor(); aberto = Object.values(l.turnos).some(t=>t); }
        } else aberto = cbModo.checked ? !!state.cashSession : Object.values(state.cashTurnos||{}).some(t=>t);
      }catch(e){ aberto = true; }
      if(aberto){ cbModo.checked = modoCaixaPorOperador(); toast('Feche o caixa antes de mudar o modo do caixa.','erro'); return; }
    }
    const val=(id,fallback='')=>document.getElementById(id)?document.getElementById(id).value.trim():fallback;const checked=(id,fallback=false)=>document.getElementById(id)?document.getElementById(id).checked:fallback;
    state.settings = {...s,operationMode:val('cfgOperationMode',s.operationMode||'clube'),clubName:val('cfgName',s.clubName||'')||'',brandPrimary:val('cfgBrandPrimary',s.brandPrimary||''),brandAccent:val('cfgBrandAccent',s.brandAccent||''),cnpj:val('cfgCnpj',s.cnpj||''),phone:val('cfgPhone',s.phone||''),zip:val('cfgZip',s.zip||''),address:val('cfgAddress',s.address||''),addressNumber:val('cfgNumber',s.addressNumber||''),district:val('cfgDistrict',s.district||''),city:val('cfgCity',s.city||''),uf:val('cfgUf',s.uf||'').toUpperCase(),tableCount:Math.max(1,Math.min(200,parseInt(val('cfgTables',s.tableCount||20),10)||20)),serviceRate:Math.max(0,parseFloat(val('cfgServiceRate',s.serviceRate||0))||0),compactMode:checked('cfgCompact',s.compactMode),receiptFooter:val('cfgFooter',s.receiptFooter||''),pixKey:val('cfgPix',s.pixKey||''),pixNome:val('cfgPixNome',s.pixNome||'').slice(0,25),pixCidade:val('cfgPixCidade',s.pixCidade||'').slice(0,15)};
    // Horário da cozinha (31/10): uma linha por dia; desmarcado = fechada o dia todo.
    if(document.getElementById('khAtivo')){ const dias={}; document.querySelectorAll('.kh-dia').forEach(row=>{ const d=row.querySelector('.kh-on').dataset.dia; dias[d]={ fechado:!row.querySelector('.kh-on').checked, abre:row.querySelector('.kh-abre').value||'11:00', fecha:row.querySelector('.kh-fecha').value||'22:00' }; }); state.settings.kitchenHours={ ativo:document.getElementById('khAtivo').checked, dias }; }
    // Desconto do colaborador (D2, 08/11, pedido do dono): só o admin/dono vê e grava; padrão 20, 0–100.
    // t-rec3 (03/12, pedido do dono): o estabelecimento escolhe se parcela no crédito.
    if(document.getElementById('cfgGc_ficha') && isAdminUser()){ // 15/12: cards do app do garçom (só administrador)
      const v = id=>{ const e=document.getElementById('cfgGc_'+id); return e ? e.checked : (s.garcomCards||{})[id]!==false; };
      const gc = { ficha:v('ficha'), mesa:v('mesa'), cota:v('cota') };
      const modoBar = val('cfgOperationMode', s.operationMode||'clube')==='bar'; // Cota não aparece no modo bar
      if(!gc.ficha && !gc.mesa && (modoBar || !gc.cota)){ state.settings = s; toast('Deixe ao menos um card ligado no app do garçom.','erro'); return; } // nada muda (nem o resto da tela)
      state.settings.garcomCards = gc;
    }
    if(document.getElementById('cfgPermiteParcelar') && isAdminUser()) state.settings.permiteParcelar = document.getElementById('cfgPermiteParcelar').checked;
    if(document.getElementById('cfgStaffDiscount') && isAdminUser()){ const v=parseFloat(String(document.getElementById('cfgStaffDiscount').value).replace(',','.')); state.settings.staffDiscountPct = Number.isFinite(v)?Math.min(100,Math.max(0,v)):20; }
    // Caixa por operador (13/11): só admin/dono vê e grava (a RLS de settings já é só do admin).
    if(document.getElementById('cfgCaixaPorOperador') && isAdminUser()){
      state.settings.caixaPorOperador = document.getElementById('cfgCaixaPorOperador').checked;
      // 26/11 (pedido do dono): contagem na passagem de caixa liga/desliga; ausente = ligada. O servidor lê daqui.
      const cnt = document.getElementById('cfgContarNaTroca'); if(cnt) state.settings.contarNaTroca = cnt.checked;
      // 02/12 (pedido do dono): uma pessoa com vários caixas abertos. O servidor (cash_turno_abrir) lê daqui.
      const vcx = document.getElementById('cfgVariosCaixas'); if(vcx) state.settings.caixaVariosPorPessoa = vcx.checked;
      // cofre (16/11): o troco de cada caixa vai junto do nome; o servidor lê daqui no fim da noite.
      const trocos = [...document.querySelectorAll('.cfg-caixa-troco')];
      const imps = [...document.querySelectorAll('.cfg-caixa-imp')]; // 01/12: impressora de cada caixa
      state.settings.caixas = [...document.querySelectorAll('.cfg-caixa-nome')].map(el=>{ const t=trocos.find(x=>x.dataset.id===el.dataset.id); const v=t?parseFloat(String(t.value).replace(',','.')):0; const im=imps.find(x=>x.dataset.id===el.dataset.id); return { id:el.dataset.id, nome:el.value.trim()||el.dataset.id, troco:Number.isFinite(v)&&v>0?Math.round(v*100)/100:0, ...(im&&im.value?{impressoraId:im.value}:{}) }; });
      const cdp = document.getElementById('cfgCaixaDoApp'); if(cdp) state.settings.caixaDoApp = cdp.value || 'cx1';
    }
    // Item 4 (auditoria 11/11): só admin/dono grava; ausente = desligado.
    if(document.getElementById('cfgConferenciaBarrar') && isAdminUser()) state.settings.conferenciaBarrar = document.getElementById('cfgConferenciaBarrar').checked;
    // Local obrigatório (15/11): ausente = ligado.
    if(document.getElementById('cfgLocalEntregaObrigatorio') && isAdminUser()) state.settings.localEntregaObrigatorio = document.getElementById('cfgLocalEntregaObrigatorio').checked;
    save('settings');applyBranding();
    toast(settingsPane==='cozinhahorario'&&!(state.settings.kitchenHours||{}).ativo?'Salvo, mas o horário da cozinha está DESLIGADO: marque "Usar horário da cozinha" para ele valer.':'Configurações salvas.'); logAction('Configurações do sistema atualizadas');
  };
}
// Pedido do dono (teste prático 15/11): nenhum lançamento sai sem local de entrega. Ausente = ligado.
function blocoLocalEntrega(s){
  if(!isAdminUser()) return ''; // só admin/dono, como a conferência (a RLS de settings é do admin)
  return `<div class="settings-section" id="cfgLocalEntregaBloco"><h3>Pedidos</h3><label class="kh-ligar"><input type="checkbox" id="cfgLocalEntregaObrigatorio" ${s.localEntregaObrigatorio!==false?'checked':''}> <b>Exigir local de entrega ao lançar pedido</b></label><p class="sub">Ligado, o garçom e o caixa escolhem o local (ou "Retirar no balcão") antes de enviar o pedido. Desligado, o pedido sem local sai como "Retirar no balcão".</p></div>`;
}
// Item 4 (auditoria 11/11): liga a recusa de venda que não bate com o cadastro (desligado, só registra no relatório).
function blocoConferenciaBarrar(s){
  if(!isAdminUser()) return '';
  return `<div class="settings-section" id="cfgConferenciaBloco"><h3>Conferência das vendas</h3><label class="kh-ligar"><input type="checkbox" id="cfgConferenciaBarrar" ${s.conferenciaBarrar?'checked':''}> <b>Recusar venda que não bate com o cadastro</b></label><p class="sub">Deixe desligado na primeira semana e confira o relatório Vendas com divergência antes de ligar. Item abaixo do preço do cadastro nunca é recusado, só aparece no relatório.</p></div>`;
}
// Caixa por operador (13/11): ajuste, lista de caixas, caixa do app e a marcação deste computador.
// 01/12: opções do "Impressora deste caixa" (uma por impressora cadastrada; vazio = automático pelo nome do caixa).
function opcoesImpressoraDoCaixa(caixaId){
  const cx = ((state.settings&&state.settings.caixas)||[]).find(c=>c&&c.id===caixaId) || {};
  const auto = typeof impressoraDoCaixa==='function' ? impressoraDoCaixa(caixaId) : null;
  const vistos = new Set();
  const lista = (state.impressoras||[]).filter(p=>p && p.id && !vistos.has(p.id) && vistos.add(p.id));
  return `<option value="">Automática${auto&&!cx.impressoraId?' ('+h(auto.nome)+')':''}</option>` + lista.map(p=>`<option value="${h(p.id)}" ${cx.impressoraId===p.id?'selected':''}>${h(p.nome)}</option>`).join('');
}
// t-rec3 (03/12, pedido do dono): "Permite parcelar". Desligado = crédito só à vista no caixa, no garçom e no parcial.
function blocoParcelamento(s){
  if(!isAdminUser()) return '';
  return `<div class="settings-section" id="cfgParcelarBloco"><h3>Parcelamento no crédito</h3><label class="kh-ligar"><input type="checkbox" id="cfgPermiteParcelar" ${s.permiteParcelar!==false?'checked':''}> <span><b>Permite parcelar</b><small class="sub">Ligado: o crédito mostra as parcelas que a maquininha tem com taxa em Financeiro › Maquininhas. Desligado: crédito só à vista.</small></span></label></div>`;
}
function blocoCaixaPorOperador(s){
  if(!isAdminUser()) return '';
  const caixas = listaDeCaixas(), doApp = s.caixaDoApp || 'cx1', deste = caixaDoAparelho() || '';
  return `<div class="settings-section" id="cfgCaixaBloco"><h3>Caixa por operador</h3><p class="sub">Cada caixa tem o seu turno, aberto e fechado por quem opera. Desligado, o estabelecimento usa um caixa só.</p><label class="kh-ligar"><input type="checkbox" id="cfgCaixaPorOperador" ${s.caixaPorOperador?'checked':''}> <b>Usar caixa por operador</b></label><label class="kh-ligar cfg-contar-troca"><input type="checkbox" id="cfgContarNaTroca" ${s.contarNaTroca!==false?'checked':''}> <span><b>Contar o dinheiro na passagem de caixa</b><small class="sub">Desligado: na troca de pessoa (por exemplo, na janta) ninguém conta. Quem sai só passa o caixa e quem entra abre e continua com o dinheiro da gaveta. O fechamento do fim da noite continua contado, e a diferença do dia aparece nele.</small></span></label><label class="kh-ligar cfg-contar-troca"><input type="checkbox" id="cfgVariosCaixas" ${s.caixaVariosPorPessoa?'checked':''}> <span><b>Uma pessoa pode abrir vários caixas</b><small class="sub">Ligado: a mesma pessoa abre e fecha o Caixa 1, o Caixa 2... ao mesmo tempo (cada caixa continua com a sua contagem e o seu fechamento). Desligado: cada pessoa fica com um caixa por vez.</small></span></label><div class="grid3" style="margin-top:10px">${caixas.map(c=>`<div class="field"><label>Nome do caixa (${h(c.id)})</label><input class="cfg-caixa-nome" data-id="${h(c.id)}" value="${h(c.nome)}"><label style="margin-top:6px">Troco (R$)</label><input class="cfg-caixa-troco" data-id="${h(c.id)}" type="number" min="0" step="0.01" inputmode="decimal" value="${c.troco?String(c.troco):''}" placeholder="0,00"><label style="margin-top:6px">Impressora deste caixa</label><select class="cfg-caixa-imp" data-id="${h(c.id)}">${opcoesImpressoraDoCaixa(c.id)}</select></div>`).join('')}</div><div style="margin:6px 0 10px"><button type="button" class="op-btn" onclick="adicionarCaixaNaLista()"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Adicionar caixa</button></div><div class="grid3"><div class="field"><label for="cfgCaixaDoApp">Caixa do app (celular do garçom)</label><select id="cfgCaixaDoApp">${caixas.map(c=>`<option value="${h(c.id)}" ${c.id===doApp?'selected':''}>${h(c.nome)}</option>`).join('')}</select></div><div class="field"><label for="cfgEsteComputador">Este computador é o…</label><select id="cfgEsteComputador" onchange="marcarEsteComputadorComoCaixa(this.value)"><option value="">(nenhum: usa o caixa do app)</option>${caixas.map(c=>`<option value="${h(c.id)}" ${c.id===deste?'selected':''}>${h(c.nome)}</option>`).join('')}</select><small class="sub">Vale só para este aparelho.</small></div></div></div>`;
}
function marcarEsteComputadorComoCaixa(id){
  if(!isAdminUser()) return;
  marcarCaixaDoAparelho(id||null);
  if(modoCaixaPorOperador() && state.cashTurnos) state.cashSession = state.cashTurnos[caixaQueVale()] || null;
  toast(id?'Este computador agora é o '+nomeDoCaixa(id)+'.':'Marcação deste computador removida.');
}
// Só acrescenta no formulário (campo + opções dos selects); tudo é gravado no Salvar, sem perder o que já foi editado.
function adicionarCaixaNaLista(){
  if(!isAdminUser()) return;
  const campos=[...document.querySelectorAll('.cfg-caixa-nome')];
  let n=campos.reduce((m,el)=>{ const x=/^cx(\d+)$/.exec(el.dataset.id); return x?Math.max(m,Number(x[1])):m; }, 0)+1; // maior cxN + 1: nunca reaproveita id
  while(campos.some(el=>el.dataset.id==='cx'+n)) n++;
  const id='cx'+n, nome='Caixa '+n;
  const grade=campos.length&&campos[campos.length-1].closest('.grid3'); if(!grade) return;
  grade.insertAdjacentHTML('beforeend',`<div class="field"><label>Nome do caixa (${h(id)})</label><input class="cfg-caixa-nome" data-id="${h(id)}" value="${h(nome)}"><label style="margin-top:6px">Troco (R$)</label><input class="cfg-caixa-troco" data-id="${h(id)}" type="number" min="0" step="0.01" inputmode="decimal" value="" placeholder="0,00"><label style="margin-top:6px">Impressora deste caixa</label><select class="cfg-caixa-imp" data-id="${h(id)}">${opcoesImpressoraDoCaixa(id)}</select></div>`);
  ['cfgCaixaDoApp','cfgEsteComputador'].forEach(sid=>{ const sel=document.getElementById(sid); if(sel) sel.insertAdjacentHTML('beforeend',`<option value="${h(id)}">${h(nome)}</option>`); });
}
async function resetOrderCounter(){ if(!await confirmarAcao('Reiniciar a numeração de pedidos para #1?')) return; if(!await setOrderCounter(0,true)) return; renderAll(); toast('Numeração reiniciada.'); }
function openDeliveryAreaModal(id){const item=(state.settings.deliveryAreas||[]).find(x=>x.id===id);openModal(item?'Editar Área de Entrega':'Nova Área de Entrega',`<div class="consumer-form-frame"><div class="row"><div class="field"><label>Bairro / Região</label><input id="areaName" value="${h(item&&item.name||'')}"></div><div class="field"><label>Cidade</label><input id="areaCity" value="${h(item&&item.city||state.settings.city||'')}"></div></div><div class="row"><div class="field"><label>Taxa de entrega</label><input id="areaFee" type="number" min="0" step="0.01" value="${Number(item&&item.fee)||0}"></div><div class="field"><label>Prazo estimado (min)</label><input id="areaMinutes" type="number" min="1" value="${Number(item&&item.minutes)||40}"></div></div><div class="field"><label>Pedido mínimo</label><input id="areaMinimum" type="number" min="0" step="0.01" value="${Number(item&&item.minimum)||0}"></div><label><input id="areaActive" type="checkbox" ${!item||item.active!==false?'checked':''}> Área ativa</label></div><div class="consumer-modal-actions"><button onclick="closeModal()">〈 Voltar</button><button class="consumer-save" onclick="saveDeliveryArea(${jsArg(id||'')})"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div>`);document.querySelector('#modalRoot .modal').classList.add('finance-record-modal');}
function saveDeliveryArea(id){const name=document.getElementById('areaName').value.trim(),fee=parseFloat(document.getElementById('areaFee').value),minutes=parseInt(document.getElementById('areaMinutes').value,10),minimum=parseFloat(document.getElementById('areaMinimum').value)||0;if(!name||!Number.isFinite(fee)||fee<0||!Number.isFinite(minutes)||minutes<1){toast('Informe região, taxa e prazo válidos.');return;}state.settings.deliveryAreas=state.settings.deliveryAreas||[];const item=state.settings.deliveryAreas.find(x=>x.id===id),data={name,city:document.getElementById('areaCity').value.trim(),fee,minutes,minimum,active:document.getElementById('areaActive').checked};if(item)Object.assign(item,data);else state.settings.deliveryAreas.push({id:uid(),...data});save('settings');closeModal();renderConfigSistema();toast('Área de entrega salva.');}
async function deleteDeliveryArea(id){if(!await confirmarAcao('Excluir esta área de entrega?'))return;state.settings.deliveryAreas=(state.settings.deliveryAreas||[]).filter(x=>x.id!==id);save('settings');renderConfigSistema();}
function applyBackgroundImage(){const main=document.querySelector('.content');if(!main)return;const image=state.settings.backgroundImage||'';main.style.backgroundImage=image?`linear-gradient(#ffffffdd,#ffffffdd),url("${image}")`:'';main.style.backgroundSize=image?'cover':'';main.style.backgroundPosition=image?'center':'';}
function selectBackgroundImage(){const input=document.getElementById('backgroundImageFile');if(!input)return;input.onchange=()=>{const file=input.files&&input.files[0];if(!file)return;if(file.size>900000){toast('Escolha uma imagem de até 900 KB.');return;}const reader=new FileReader();reader.onload=()=>{state.settings.backgroundImage=reader.result;save('settings');applyBackgroundImage();renderConfigSistema();toast('Imagem de fundo atualizada.');};reader.readAsDataURL(file);};input.click();}
function clearBackgroundImage(){state.settings.backgroundImage='';save('settings');applyBackgroundImage();renderConfigSistema();toast('Imagem de fundo removida.');}
/* Egress (26/11): o logo ia inteiro para as configurações (até 700 KB), e todo aparelho baixa as configurações
   ao abrir o sistema. Agora é reduzido aqui para no máximo 640 px (WebP com transparência; PNG se o navegador
   não gerar WebP), como a foto de produto (08/11). SVG pequeno vai como está. */
const LOGO_LADO = 640;
function reduzirLogo(file){
  return new Promise((resolve, reject)=>{
    if(file.type==='image/svg+xml' && file.size<=150000){ const r=new FileReader(); r.onload=()=>resolve(r.result); r.onerror=()=>reject(new Error('imagem ilegível')); r.readAsDataURL(file); return; }
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = ()=>{
      URL.revokeObjectURL(url);
      const escala = Math.min(1, LOGO_LADO/Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth*escala)), hgt = Math.max(1, Math.round(img.naturalHeight*escala));
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = hgt;
      const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, w, hgt);
      let dado = canvas.toDataURL('image/webp', 0.9);
      if(!dado.startsWith('data:image/webp')) dado = canvas.toDataURL('image/png');
      resolve(dado);
    };
    img.onerror = ()=>{ URL.revokeObjectURL(url); reject(new Error('imagem ilegível')); };
    img.src = url;
  });
}
function selectBrandLogo(tema){const campo=tema==='escuro'?'brandLogoDark':'brandLogo';const input=document.getElementById('brandLogoFile');if(!input)return;input.onchange=async()=>{const file=input.files&&input.files[0];input.value='';if(!file)return;if(!file.type.startsWith('image/')||file.size>25*1024*1024){toast('Escolha uma imagem (PNG, JPG, WebP ou SVG) de até 25 MB.');return;}let dado;try{dado=await reduzirLogo(file);}catch(e){toast('Não foi possível ler esta imagem. Tente outra.','erro');return;}state.settings[campo]=dado;save('settings');applyBranding();renderConfigSistema();toast('Logotipo atualizado.');};input.click();}
function clearBrandLogo(tema){state.settings[tema==='escuro'?'brandLogoDark':'brandLogo']='';save('settings');applyBranding();renderConfigSistema();toast('Logotipo removido.');}
function resetBrandColors(){state.settings.brandPrimary='';state.settings.brandAccent='';save('settings');applyBranding();renderConfigSistema();toast('Cores restauradas para o padrão Commandah.');}
// BD-04: ajuste do contador pela função set_order_counter (só admin, atômica). Antes as
// telas de configuração gravavam o contador inteiro a partir do valor da memória (até 6 s
// velho) e podiam voltar o número com o salão funcionando: pedido com número repetido.
// force=false só sobe; force=true grava exatamente (edição de propósito ou "Reiniciar").
// value = último número usado (o próximo pedido é value+1).
async function setOrderCounter(value, force){
  value = Math.max(0, Math.floor(Number(value)||0));
  if(isCloudMode()){
    const { data, error } = await supabaseClient.rpc('set_order_counter', { p_value: value, p_force: !!force });
    if(error){ console.error('set_order_counter', error); toast('Não foi possível alterar a numeração agora. Tente de novo.'); return false; }
    state.orderCounter = data;
    return true;
  }
  state.orderCounter = force ? value : Math.max(Number(state.orderCounter)||0, value);
  await save('orderCounter');
  return true;
}
async function nextOrderNumber(){
  const start=state.settings.customNumbering?Math.max(1,Number(state.settings.numberingStart)||1):1;
  if(isCloudMode()){
    // Incremento atomico no servidor (RPC next_order_number): INSERT...ON CONFLICT DO UPDATE
    // trava a linha de cantina2:orderCounter, sem o risco de dois dispositivos lerem o mesmo
    // valor e gravarem o mesmo numero de pedido.
    let data, error;
    try{ ({ data, error } = await supabaseClient.rpc('next_order_number', { p_start: start })); }catch(e){ error = e; }
    // Venda sem internet (passo 3, D1): sem rede, o número vem da faixa reservada neste computador (sem-internet.js).
    if(error && falhaDeRede(error)) return numeroSemInternet();
    if(error){ toast('Não foi possível gerar o número do pedido agora. Tente de novo.'); throw error; }
    state.orderCounter = data;
    manterFaixaDeNumeros(data, start); // não espera: reserva a faixa só quando falta
    return data;
  }
  state.orderCounter=Math.max(Number(state.orderCounter)||0,start-1)+1;save('orderCounter');return state.orderCounter;
}
// Horário da cozinha (31/10): mostra se o horário está valendo e se a cozinha está aberta agora.
function khEstadoHtml(ativo){
  if(!ativo) return '<span class="tag tag-amber">Desligado</span> A cozinha conta como sempre aberta. Marque a opção acima e salve para o horário valer.';
  const aberta=cozinhaAberta(), prox=aberta?'':proximaAberturaCozinha();
  return aberta?'<span class="tag tag-green">Aberta agora</span> pelo horário salvo.':'<span class="tag tag-red">Fechada agora</span>'+(prox?' · abre '+h(prox):' · nenhum dia marcado como aberto')+'.';
}
function khAtualizarEstado(){ const el=document.getElementById('khEstado'), on=document.getElementById('khAtivo'); if(el&&on) el.innerHTML=on.checked?'<span class="tag tag-blue">Será ligado</span> Clique em Salvar para o horário valer.':khEstadoHtml(false); }
