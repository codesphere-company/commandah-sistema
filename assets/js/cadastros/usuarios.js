/* ============ USUÁRIOS ============ */
function renderUsuarios(){
  const el = document.getElementById('view-usuarios');
  // 07/12 (lote 2, visual A): molde das listas (core/crud.js); E-mail e Telefone saíram da tabela (continuam na busca e no cadastro).
  const rows = state.users.map(u=>`<tr data-search="${h([u.name,u.username,u.email,u.phone,roleLabel(u.role)].filter(Boolean).join(' '))}">${listaCel('Nome', `<b>${h(u.name)}</b>`)}${listaCel('Usuário', h(u.username))}${listaCel('Perfil', `<span class="tag tag-blue">${h(roleLabel(u.role))}</span>${userHasOwnPermissions(u)?' <span class="tag tag-amber" title="Este colaborador tem permissões próprias">Permissões próprias</span>':''}${u.role==='admin'&&pinLengthFor(u)!==6?' <span class="tag tag-amber" title="Redefina o PIN deste administrador para 6 dígitos">PIN de 4 dígitos</span>':''}`)}${listaCel('Situação', `${u.active===false?'<span class="tag tag-gray">Inativo</span>':'<span class="tag tag-green">Ativo</span>'}${u.migratedAuth?' <span class="tag tag-green" title="Login verificado pelo servidor" aria-label="Login verificado pelo servidor">'+ICN.shield+'</span>':' <span class="tag tag-gray" title="Ainda no PIN local: salve o cadastro para migrar">local</span>'}`)}${listaAcoes(false, `editUser(${jsArg(u.id)})`, `deleteUser(${jsArg(u.id)})`)}</tr>`).join('');
  const opcoes = `<div class="pdv-menu-wrap"><button class="op-btn" onclick="toggleUserOptions()"><span class="b-ic" aria-hidden="true">${ICN.dots}</span> Opções <span class="b-ic b-ic-fim" aria-hidden="true">${ICN.chevronDown}</span></button>${userOptionsOpen?`<div class="pdv-menu lista-menu"><button onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button><button onclick="exportUsersCsv()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar colaboradores</button><button onclick="openPermissionMatrix()"><span class="b-ic" aria-hidden="true">${ICN.grid}</span> Perfis e permissões</button><button onclick="openAccessLog()"><span class="b-ic" aria-hidden="true">${ICN.history}</span> Histórico de acesso</button>${supabaseClient?`<button onclick="migrateAllStaffAuth()"><span class="b-ic" aria-hidden="true">${ICN.lock}</span> Migrar acesso seguro (todos)</button>`:''}</div>`:''}</div>`;
  el.innerHTML = listaPadraoHtml({ titulo:'Colaboradores', buscaId:'userSearch', linhasId:'userRows', opcoes, novo:listaNovo('openUserModal()'),
    cab:['Nome','Usuário','Perfil','Situação'], linhas:rows, total:state.users.length, rotuloTotal:listaPlural(state.users.length,'colaborador','colaboradores') });
  listaBusca('userSearch','userRows');
}
function toggleUserOptions(){userOptionsOpen=!userOptionsOpen;renderUsuarios();}
function exportUsersCsv(){userOptionsOpen=false;downloadCsvFile('colaboradores.csv',[['Nome','Usuario','Email','Telefone','Perfil','Situacao'],...state.users.map(u=>[u.name,u.username,u.email||'',u.phone||'',roleLabel(u.role),u.active===false?'Inativo':'Ativo'])]);renderUsuarios();}
// Telas e ações que cada permissão libera, por grupo (matriz dos perfis e lista própria do colaborador).
const PERMISSION_GROUPS=[['Atendimento',[['Caixa e pedidos','caixa'],['Balcão','balcao'],['Mesas e comandas','comandas'],['Cancelar item/comanda','cancelar-comanda'],['Delivery','delivery'],['Fila de atendimento','fila-atendimento'],['Agendamentos','agendamentos'],['Cardápio digital','cardapio'],['Cozinha','cozinha'],['Ativar e pausar produto','pausar-produto'],['WhatsApp (conversas e situação da conexão)','whatsapp']]],['Cadastros',[['Clientes','associados'],['Produtos','produtos'],['Insumos','insumos'],['Categorias','categorias'],['Complementos','complementos'],['Observações','observacoes'],['Perguntas','perguntas'],['Fornecedores','fornecedores']]],['Áreas e dispositivos',[['Locais e áreas','locais'],['Quem levou','quemlevou'],['Impressoras','impressoras'],['Estações','estacoes'],['Origens de pedido','origens'],['Acesso mobile (garçom)','mobile-qr']]],['Financeiro e gestão',[['Formas de pagamento','pagamentos'],['Categorias de contas','contascategorias'],['Contas e fiado','contas'],['Receber pagamento de fiado','receber-fiado'],['Relatórios de pedidos e estoque','relatorios'],['Relatórios com valores (vendas, caixa, financeiro)','relatorios-gerencia'],['Marketing (cupons, fidelidade, SMS)','cupons']]],['Administração',[['Colaboradores','usuarios'],['Configurações','config-sistema'],['Backup','backup'],['Logs e eventos','logs'],['Painel de senhas','painel-senhas'],['Diagnóstico','diagnostico'],['Ajuda','ajuda'],['Módulos e aplicativos','modulos'],['Trocar a própria senha','senha-propria']]]];
function openPermissionMatrix(){userOptionsOpen=false;const groups=PERMISSION_GROUPS,modules=groups.flatMap(g=>g[1]);openModal('Perfis e Permissões',`<div class="op-toolbar"><span class="op-toolbar-spacer"></span><button class="op-btn" onclick="setPermissionPreset('caixa')">Padrão Caixa</button><button class="op-btn" onclick="setPermissionPreset('garcom')">Padrão Garçom</button><button class="op-btn" onclick="setPermissionPreset('cozinha')">Padrão Cozinha</button></div><div class="finance-grid" style="height:440px"><table><thead><tr><th>Grupo / Módulo</th><th>Administrador</th><th>Caixa</th><th>Garçom</th><th>Cozinha</th></tr></thead><tbody>${groups.map(([group,items])=>`<tr><td colspan="5"><b>${h(group)}</b></td></tr>${items.map(([name,key])=>`<tr><td style="padding-left:28px">${name}</td><td style="text-align:center"><input type="checkbox" checked disabled></td>${['caixa','garcom','cozinha'].map(role=>`<td style="text-align:center"><input class="permission-choice" type="checkbox" data-role="${role}" value="${key}" ${rolePermissions(role).includes(key)?'checked':''}></td>`).join('')}</tr>`).join('')}`).join('')}</tbody></table></div><p class="sub">As permissões são aplicadas imediatamente à navegação do perfil. O Administrador permanece completo por segurança. Operador com permissões próprias (Editar colaborador › Acesso e Permissões) não segue esta tabela.</p><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 Voltar</button><button class="consumer-save" onclick="savePermissionMatrix()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div>`,true);document.querySelector('#modalRoot .modal').classList.add('app-config-modal');window.permissionMatrixModules=modules;}
// 08/11 (pedido do dono): quem entra como Garçom atende pelo app, então a origem dos pedidos vira "App do Garçom"
// sozinha (o dono ainda pode trocar). Só mexe quando a origem existe no cadastro.
// Ao tirar o perfil Garçom, a origem 'app' volta para 'caixa' (senão a pessoa seguiria caindo no app do garçom pela regra de compatibilidade).
function escolherOrigemDoPerfil(){const role=document.getElementById('uRole'),or=document.getElementById('uOrigem');if(!role||!or)return;const tem=v=>[...or.options].some(o=>o.value===v);if(role.value==='garcom'){if(!tem('app'))return;or.value='app';}else if(or.value==='app'&&tem('caixa'))or.value='caixa';else return;or.dispatchEvent(new Event('change'));}
function setPermissionPreset(role){document.querySelectorAll(`.permission-choice[data-role="${role}"]`).forEach(input=>input.checked=(ROLE_PERMS[role]||[]).includes(input.value));}
function savePermissionMatrix(){if(!requirePerm('usuarios'))return;state.settings.rolePermissions=state.settings.rolePermissions||{};state.settings.rolePermissionsVersion=ROLE_PERMS_VERSAO;['caixa','garcom','cozinha'].forEach(role=>{state.settings.rolePermissions[role]=[...document.querySelectorAll(`.permission-choice[data-role="${role}"]:checked`)].map(x=>x.value);});save('settings');closeModal();renderAll();logAction('Matriz de permissões atualizada');toast('Permissões salvas.');}
function accessLogEntries(){return(state.logs||[]).filter(x=>/login|logout|acesso|usuário|usuario|senha|pin/i.test(String(x.action||x.message||'')));}
async function openAccessLog(){userOptionsOpen=false;await loadAuditLog();const entries=accessLogEntries(),users=[...new Set(entries.map(x=>x.user||x.userName).filter(Boolean))].sort(),rows=entries.map(x=>{const action=String(x.action||x.message||'Acesso'),status=/incorreto|falha|bloque/i.test(action)?'Falha':/logout|saída|saida/i.test(action)?'Saída':'Sucesso';return `<tr data-access-user="${h(x.user||x.userName||'')}" data-access-status="${status}" data-access-date="${reportDate(x.at||x.createdAt)}"><td>${reportDateTime(x.at||x.createdAt)}</td><td>${h(x.user||x.userName||'—')}</td><td>${h(action)}</td><td><span class="tag ${status==='Falha'?'tag-red':status==='Saída'?'tag-gray':'tag-green'}">${status}</span></td></tr>`}).join('');openModal('Histórico de Acesso',`<div class="op-toolbar"><div class="op-search"><input id="accessLogSearch" placeholder="Pesquisar evento..."></div><select id="accessLogUser" class="op-btn"><option value="">Todos os colaboradores</option>${users.map(u=>`<option>${h(u)}</option>`).join('')}</select><select id="accessLogStatus" class="op-btn"><option value="">Todos os eventos</option><option>Sucesso</option><option>Falha</option><option>Saída</option></select><button class="op-btn" onclick="exportAccessLog()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar CSV</button></div><div class="finance-grid" style="height:410px"><table><thead><tr><th>Data/Hora</th><th>Colaborador</th><th>Evento</th><th>Status</th></tr></thead><tbody id="accessLogRows">${rows||'<tr><td colspan="4" class="empty">Nenhum evento de acesso registrado.</td></tr>'}</tbody></table></div>`,true);const modal=document.querySelector('#modalRoot .modal');modal.classList.add('app-config-modal');['accessLogSearch','accessLogUser','accessLogStatus'].forEach(id=>document.getElementById(id).oninput=filterAccessLog);}
function filterAccessLog(){const q=(document.getElementById('accessLogSearch')?.value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),user=document.getElementById('accessLogUser')?.value||'',status=document.getElementById('accessLogStatus')?.value||'';document.querySelectorAll('#accessLogRows tr[data-access-user]').forEach(row=>row.style.display=(!q||row.textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q))&&(!user||row.dataset.accessUser===user)&&(!status||row.dataset.accessStatus===status)?'':'none');}
function exportAccessLog(){downloadCsvFile('historico-acesso-'+todayStr()+'.csv',[['Data/Hora','Colaborador','Evento'],...accessLogEntries().map(x=>[reportDateTime(x.at||x.createdAt),x.user||x.userName||'',x.action||x.message||'Acesso'])]);logAction('Histórico de acesso exportado');}
function openUserModal(id){
  const u = id ? state.users.find(x=>x.id===id) : null;
  // Colaborador já migrado pro acesso seguro: o PIN existe só como hash (bcrypt) no servidor.
  // Nunca trazemos PIN em texto puro pro formulário — campo vazio = "mantém o PIN atual",
  // campo preenchido = "troca o PIN". Quem ainda não migrou continua como sempre foi.
  const isMigrated = !!(u && u.migratedAuth);
  openModal(u?'Editar Colaborador':'Novo Colaborador', `<div class="record-body"><div class="record-tabs"><button data-tab="principal" class="active" onclick="setProductModalTab('principal')">Dados Principais</button><button data-tab="acesso" onclick="setProductModalTab('acesso')">Acesso e Permissões</button></div><section class="record-pane active" data-pane="principal">
    <div class="field"><label>Nome completo</label><input id="uName" value="${h(u?u.name:'')}"></div><div class="row"><div class="field"><label>E-mail</label><input id="uEmail" type="email" value="${h(u?u.email||'':'')}"></div><div class="field"><label>Telefone</label><input id="uPhone" value="${h(u?u.phone||'':'')}"></div></div></section><section class="record-pane" data-pane="acesso"><div class="row">
      <div class="field"><label>Usuário (login)</label><input id="uUsername" value="${h(u?u.username:'')}"></div>
      <div class="field"><label>PIN (4 dígitos; administrador: 6)</label><input id="uPin" inputmode="numeric" maxlength="6" autocomplete="off" value="${isMigrated?'':h(u?u.pin:'')}" placeholder="${isMigrated?'Manter atual':''}"></div>
    </div>
    ${isMigrated?'<p class="sub"><span class="b-ic" aria-hidden="true">'+ICN.lock+'</span>O PIN deste colaborador é verificado pelo servidor e não fica guardado aqui. Deixe o campo em branco pra manter o PIN atual — preencha só se quiser definir um PIN novo.</p>':''}
    <div class="field"><label>Perfil</label><select id="uRole" onchange="atualizarBlocoPermissoesProprias();escolherOrigemDoPerfil();atualizarOperaCaixa();atualizarSoMonitor()">
      <option value="admin" ${u&&u.role==='admin'?'selected':''}>Administrador</option>
      <option value="caixa" ${u&&u.role==='caixa'?'selected':''}>Caixa</option>
      <option value="garcom" ${u&&u.role==='garcom'?'selected':''}>Garçom</option>
      <option value="cozinha" ${u&&u.role==='cozinha'?'selected':''}>Cozinha</option>
    </select></div>
    <div class="field" id="uOperaCaixaBox"><label class="item-line"><span>Pode operar caixa</span><input id="uOperaCaixa" type="checkbox" ${u&&(u.role==='caixa'||u.operaCaixa===true)?'checked':''}></label><p class="sub" id="uOperaCaixaNota">Caixa por operador (13/11): com a marcação, este colaborador abre e fecha turno de caixa. O perfil Caixa sempre pode; Administrador também (não precisa marcar).</p></div>
    <div class="field"><label for="uMaquininha">Maquininha deste colaborador</label><select id="uMaquininha"><option value="">Nenhuma (escolher na hora)</option>${(state.maquininhas||[]).filter(m=>m && m.ativa!==false).map(m=>`<option value="${h(m.id)}" ${u&&u.maquininhaId===m.id?'selected':''}>${h(m.nome)}</option>`).join('')}</select>
      <p class="sub">Ex.: a Stone que fica com o garçom. No pagamento dele ela já vem marcada; dá para trocar na hora.</p></div>
    <div class="field" id="uSoMonitorBox"><label for="uTelaFixa">TV que entra sozinha</label><select id="uTelaFixa">
      <option value="" ${!(u&&u.soMonitor===true)?'selected':''}>Não (pede o PIN)</option>
      <option value="cozinha" ${typeof telaFixaDe==='function'&&telaFixaDe(u)==='cozinha'?'selected':''}>Monitor de Cozinha (preparos)</option>
      <option value="monitor-pedidos" ${typeof telaFixaDe==='function'&&telaFixaDe(u)==='monitor-pedidos'?'selected':''}>Monitor de Pedidos (TV do cliente)</option>
    </select>
      <p class="sub">Para a TV: depois do primeiro PIN, ela volta sozinha para a tela escolhida a cada atualização do sistema. Tocar em Sair pede o PIN de novo.</p></div>
    ${blocoPermissoesProprias(u)}
    <div class="field"><label>Origem dos pedidos deste usuário</label><select id="uOrigem" onchange="document.getElementById('uCaixaPrinterBox').style.display=this.value!=='app'?'block':'none'">
      ${state.origens.map(o=>`<option value="${h(o.chave)}" ${(u&&u.origem===o.chave)||(!u&&o.chave==='caixa')?'selected':''}>${h(o.nome)}</option>`).join('')}
    </select><p class="sub">Define para qual impressora o pedido vai quando esse usuário confirma um "Novo Pedido" (bar e churrasqueira têm impressoras diferentes por origem). Cadastre novas origens em Configurações → Áreas do Clube → Origens de Pedido.</p></div>
    <div class="field" id="uCaixaPrinterBox" style="display:${!u||u.origem!=='app'?'block':'none'}"><label>Impressora local deste usuário (nome exato no Windows)</label><input id="uCaixaPrinter" value="${h(u?u.caixaPrinterOsName||'':'')}" placeholder="Ex: POS-80C (Caixa 1)"><p class="sub">Se este usuário fica num ponto fixo com impressora própria (caixa, totem etc.), informe o nome exato dela. Toda venda de balcão feita por este usuário imprime automaticamente aqui, além de ir pra cozinha/bar/churrasqueira normalmente.</p></div>
    <label class="item-line"><span>Imprimir fichas e comprovantes</span><input id="uImprime" type="checkbox" ${u&&u.semImpressao?'':'checked'}></label>
    <label class="item-line"><span>Receber avisos do WhatsApp</span><input id="uAvisoWhats" type="checkbox" ${u&&u.semAvisoWhatsapp?'':'checked'}></label>
    <label class="item-line"><span>Colaborador ativo</span><input id="uActive" type="checkbox" ${!u||u.active!==false?'checked':''}></label><p class="sub">O perfil define quais módulos podem ser acessados. O PIN é usado para entrar e trocar de operador.</p></section><div class="record-actions"><button class="op-btn" onclick="closeModal()">Voltar</button><button class="op-btn primary" id="uSaveBtn">Salvar e Voltar</button></div></div>`,true);
  document.querySelector('#modalRoot .modal').classList.add('record-modal','janela-m'); // 25/11 (padrão, lote 9): largura M (720); eram 1000 px para 3 campos
  atualizarBlocoPermissoesProprias();
  atualizarOperaCaixa();
  atualizarSoMonitor();
  document.getElementById('uSaveBtn').onclick = async ()=>{
    const name = document.getElementById('uName').value.trim();
    const username = document.getElementById('uUsername').value.trim();
    const pin = document.getElementById('uPin').value.trim();
    // PIN só é obrigatório pra colaborador novo ou pra quem ainda não migrou.
    // Migrado com campo vazio = mantém o PIN que já está no servidor.
    const changingPin = !isMigrated || pin!=='';
    if(!name || !username){ toast('Preencha nome e usuário.'); return; }
    const pinLen = document.getElementById('uRole').value==='admin' ? 6 : 4;
    if(changingPin && !validPin(pin, pinLen)){ toast(pinLen===6?'Administrador precisa de um PIN numérico de 6 dígitos.':'Informe um PIN numérico de 4 dígitos.'); return; }
    const data = { name, username, role:document.getElementById('uRole').value, origem:document.getElementById('uOrigem').value, caixaPrinterOsName:document.getElementById('uCaixaPrinter').value.trim(), email:document.getElementById('uEmail').value.trim(), phone:document.getElementById('uPhone').value.trim(), active:document.getElementById('uActive').checked };
    if(changingPin){ data.pin = pin; data.pinLength = pin.length; }
    // Caixa por operador (13/11): caixa sempre opera; admin não usa a marcação; garçom/cozinha seguem a caixa de seleção.
    data.semImpressao = !document.getElementById('uImprime').checked;
    data.semAvisoWhatsapp = !document.getElementById('uAvisoWhats').checked;
    // t-monitor-fixo (08/12); 09/12 (dono): a TV pode ficar no Monitor de Cozinha (preparos) ou no Monitor de Pedidos.
    const telaFixa = data.role==='cozinha' ? document.getElementById('uTelaFixa').value : '';
    data.soMonitor = !!telaFixa;
    data.telaFixa = telaFixa || null;
    data.maquininhaId = document.getElementById('uMaquininha').value || null; // 04/12 (pedido do dono): garçom ligado a 1 maquininha
    data.operaCaixa = data.role==='caixa' ? true : data.role==='admin' ? false : document.getElementById('uOperaCaixa').checked;
    const proprias = permissoesPropriasDoFormulario(data.role);
    if(proprias) data.permissions = proprias;
    if(state.users.some(x=>x.id!==(u&&u.id)&&String(x.username).toLowerCase()===username.toLowerCase())){toast('Já existe um colaborador com este usuário.');return;}
    if(u&&u.id===currentUser.id&&!data.active){toast('Você não pode desativar o colaborador atualmente conectado.');return;}
    // A2: o perfil agora vale no servidor na hora; rebaixar a si mesmo tiraria o acesso de quem está salvando.
    if(u&&u.id===currentUser.id&&u.role==='admin'&&data.role!=='admin'){toast('Você não pode tirar o seu próprio perfil de administrador. Peça a outro administrador.');return;}
    if(u&&u.role==='admin'&&(!data.active||data.role!=='admin')&&!state.users.some(x=>x.id!==u.id&&x.role==='admin'&&x.active!==false)){toast('Mantenha ao menos um administrador ativo.');return;}
    // Auditoria 03/11 (A2): virar administrador pede PIN de 6 dígitos (SEG-01); quem tinha PIN de 4 digita um novo.
    if(u && isMigrated && data.role==='admin' && u.role!=='admin' && !changingPin && pinLengthFor(u)!==6){ toast('Para virar administrador, digite um PIN novo de 6 dígitos.'); return; }
    const id = u ? u.id : uid();
    await syncStaffAuth(id, u, data);
    // 02/12: sem acesso criado no servidor o colaborador não entra; a janela fica aberta para corrigir o PIN (antes salvava sem login).
    if(isCloudMode() && !isMigrated && !data.migratedAuth) return;
    // O blob app_data do tenant é legível por QUALQUER operador autenticado (a RLS isola por
    // tenant, não por papel). Então, assim que o servidor passa a validar o PIN, ele não pode
    // sobreviver aqui em texto puro — senão um caixa lê o PIN do admin e loga como admin.
    // SEG-08: na nuvem o PIN nunca fica em texto no cadastro (legível por todo operador). Se a conta
    // segura não foi criada agora, o login fica barrado até o admin salvar de novo com o PIN.
    if(data.migratedAuth || isCloudMode()) delete data.pin;
    const tinhaProprias = !!(u && userHasOwnPermissions(u));
    if(u){ Object.assign(u,data); if(u.migratedAuth) delete u.pin; if(!proprias) delete u.permissions; } else { state.users.push({id, ...data}); }
    if(proprias || tinhaProprias) logAction(proprias ? `Permissões próprias definidas para ${name}` : `${name} voltou a seguir as permissões do perfil`);
    save('users'); closeModal(); renderAll(); toast('Usuário salvo.');
  };
}
// 07/11 (pedido do dono): permissões próprias do colaborador. Só para o operador de caixa: o administrador
// tem tudo e o perfil Cozinha só abre o Monitor. Ao personalizar, a lista começa com o que o perfil libera.
function blocoPermissoesProprias(u){
  const proprias = userHasOwnPermissions(u);
  const marcadas = proprias ? u.permissions : rolePermissions('caixa');
  // Permissão sem caixinha (ex.: 'totem') não pode sumir ao salvar: vai guardada no próprio bloco.
  const naLista = new Set(PERMISSION_GROUPS.flatMap(g=>g[1].map(x=>x[1])));
  const ocultas = marcadas.filter(k=>!naLista.has(k));
  const lista = PERMISSION_GROUPS.map(([grupo,itens])=>`<div class="perm-proprias-grupo"><b>${h(grupo)}</b>${itens.map(([nome,chave])=>`<label class="item-line"><span>${h(nome)}</span><input type="checkbox" class="perm-propria" value="${h(chave)}" ${marcadas.includes(chave)?'checked':''}></label>`).join('')}</div>`).join('');
  return `<div class="field" id="uPermBox"><label for="uPermMode">Permissões deste colaborador</label><select id="uPermMode" onchange="atualizarBlocoPermissoesProprias()">
      <option value="perfil" ${proprias?'':'selected'}>Seguir o perfil (Perfis e permissões)</option>
      <option value="proprias" ${proprias?'selected':''}>Personalizar só para este colaborador</option>
    </select><div id="uPermList" class="perm-proprias-lista" data-ocultas="${h(ocultas.join(','))}">${lista}</div>
    <p class="sub" id="uPermNota">Vale para as telas e botões do sistema. Gravar cadastros e configurações continua só para o administrador: com a permissão marcada, o operador abre a tela só para consulta.</p></div>`;
}
// Caixa por operador (13/11): caixa = marcada e travada; admin = não aparece; garçom/cozinha = caixa de seleção livre.
// Saindo do perfil Caixa a marcação travada some (não vira marcação escolhida sem querer).
// t-monitor-fixo (08/12): a opção só existe no perfil Cozinha.
function atualizarSoMonitor(){
  const box = document.getElementById('uSoMonitorBox'), role = document.getElementById('uRole');
  if(box && role) box.style.display = role.value==='cozinha' ? '' : 'none';
}
function atualizarOperaCaixa(){
  const box = document.getElementById('uOperaCaixaBox'), cb = document.getElementById('uOperaCaixa'), role = document.getElementById('uRole');
  if(!box || !cb || !role) return;
  // Caixa por operador (13/11): com o ajuste desligado a marcação não tem efeito na tela; esconde.
  box.style.display = (role.value==='admin' || !modoCaixaPorOperador()) ? 'none' : '';
  if(role.value==='caixa'){ cb.checked = true; cb.disabled = true; }
  else { if(cb.disabled) cb.checked = false; cb.disabled = false; }
}
function atualizarBlocoPermissoesProprias(){
  const box = document.getElementById('uPermBox'); if(!box) return;
  const caixa = document.getElementById('uRole').value==='caixa';
  box.style.display = caixa ? '' : 'none';
  document.getElementById('uPermList').style.display = caixa && document.getElementById('uPermMode').value==='proprias' ? '' : 'none';
}
// Lista marcada no formulário, ou null quando o colaborador segue o perfil.
function permissoesPropriasDoFormulario(role){
  if(role!=='caixa' || document.getElementById('uPermMode')?.value!=='proprias') return null;
  const ocultas = (document.getElementById('uPermList').dataset.ocultas||'').split(',').filter(Boolean);
  return [...document.querySelectorAll('#uPermList .perm-propria:checked')].map(x=>x.value).concat(ocultas);
}
// Mantém a conta de acesso real (Edge Function staff-auth) alinhada com o cadastro local.
// Sem Supabase (modo local) ou sem sessão, só grava localmente como sempre — nada quebra.
async function syncStaffAuth(id, existing, data){
  if(!supabaseClient) return;
  const isMigrated = !!(existing && existing.migratedAuth);
  // Antes se comparava existing.pin!==data.pin pra saber se o PIN mudou — era isso que
  // obrigava a manter o PIN em texto puro no cadastro local. Agora quem manda é o formulário:
  // em colaborador migrado, só mexe no PIN do servidor se o admin digitou um PIN novo.
  const needsCreateOrReset = !isMigrated || !!data.pin;
  if(needsCreateOrReset){
    const action = isMigrated ? 'reset_pin' : 'create_operator';
    // 02/12: o motivo da recusa (ex.: PIN fácil demais) vem no corpo do erro; antes aparecia sempre "sem conexão".
    let erro = 'sem conexão';
    try{ const r = await staffAuthCall({ action, staff_id:id, name:data.name, role:data.role, pin:data.pin, by:currentUser&&currentUser.name }); erro = r.error || ''; }catch(e){}
    if(!erro) data.migratedAuth = true;
    else toast(isMigrated ? 'O PIN não mudou: '+erro : 'Colaborador não salvo: '+erro,'erro');
  } else {
    data.migratedAuth = true;
  }
  // Auditoria 03/11 (A2): o perfil vale no servidor (a RLS usa tenant_staff.role). Com PIN novo ele vai junto
  // no reset_pin; sem PIN novo, set_role. Se o servidor não confirmar, o perfil fica o antigo aqui também.
  const roleChanged = !!(existing && existing.role !== data.role);
  if(roleChanged && isMigrated && needsCreateOrReset && !data.migratedAuth){ data.role = existing.role; delete data.pinLength; }
  else if(roleChanged && isMigrated && !needsCreateOrReset && !await staffSetRole(id, data.role)){
    toast('O perfil não mudou: o servidor não confirmou. Os outros dados foram salvos; tente de novo.','erro');
    data.role = existing.role;
  }
  // Caixa por operador (13/11): garçom/cozinha com marcação. O servidor zera a marcação ao virar garçom/cozinha,
  // então depois de uma troca de perfil a base do servidor é "falso". Se ele não confirmar, o cadastro fica como o servidor.
  if(data.role==='garcom' || data.role==='cozinha'){
    const noServidor = !!(existing && existing.migratedAuth && existing.role===data.role && existing.operaCaixa===true);
    const quer = data.operaCaixa===true && data.migratedAuth===true;
    if(quer !== noServidor && data.migratedAuth){
      if(!await staffSetOperaCaixa(id, quer)){ toast('O cadastro foi salvo, mas o servidor não confirmou "Pode operar caixa". Abra o colaborador e salve de novo.','erro'); data.operaCaixa = noServidor; }
    } else data.operaCaixa = quer;
  }
  if(existing && existing.migratedAuth && (existing.active!==false) !== (data.active!==false)){
    if(!await staffSetActive(id, data.active!==false)) toast('O cadastro foi salvo, mas o servidor não '+(data.active!==false?'reativou':'desativou')+' o acesso agora. Abra o colaborador e salve de novo.','erro');
  }
}
// Troca o perfil do colaborador no servidor (staff-auth set_role). true = o servidor confirmou.
async function staffSetRole(id, role){
  try{
    const { data, error } = await supabaseClient.functions.invoke('staff-auth', { body:{ action:'set_role', staff_id:id, role, by:currentUser&&currentUser.name } });
    return !error && !!data && !data.error;
  }catch(e){ return false; }
}
// Caixa por operador (13/11): marca/desmarca "Pode operar caixa" no servidor (staff-auth set_opera_caixa). true = o servidor confirmou.
async function staffSetOperaCaixa(id, operaCaixa){
  try{
    const { data, error } = await supabaseClient.functions.invoke('staff-auth', { body:{ action:'set_opera_caixa', staff_id:id, opera_caixa:!!operaCaixa, by:currentUser&&currentUser.name } });
    return !error && !!data && !data.error;
  }catch(e){ return false; }
}
// Liga/desliga a conta de acesso do colaborador no servidor (staff-auth). true = o servidor confirmou.
async function staffSetActive(id, active){
  try{
    const { data, error } = await supabaseClient.functions.invoke('staff-auth', { body:{ action:'set_active', staff_id:id, active } });
    return !error && !!data && !data.error;
  }catch(e){ return false; }
}
async function migrateAllStaffAuth(){
  userOptionsOpen=false;
  if(!supabaseClient){ toast('Disponível só no modo nuvem (Supabase).'); return; }
  const pending = state.users.filter(u=>!u.migratedAuth);
  if(!pending.length){ toast('Todos os colaboradores já estão com acesso seguro.'); renderUsuarios(); return; }
  if(!await confirmarAcao(`Migrar ${pending.length} colaborador(es) pro acesso seguro agora? Não muda os PINs — só passa a validá-los pelo servidor.`)) return;
  let ok=0, fail=0;
  for(const u of pending){
    try{
      const { data: fnData, error } = await supabaseClient.functions.invoke('staff-auth', { body:{ action:'create_operator', staff_id:u.id, name:u.name, role:u.role, pin:u.pin, legacy_migration:true } });
      // Migrou: o PIN passa a viver como hash no servidor e sai do cadastro local,
      // que é legível por qualquer operador do tenant.
      if(error || !fnData || fnData.error) fail++; else { u.migratedAuth = true; delete u.pin; ok++; }
    }catch(e){ fail++; }
  }
  await save('users'); renderUsuarios();
  toast(`Migração concluída: ${ok} colaborador(es) migrado(s)`+(fail?`, ${fail} falharam (tente de novo depois)`:'.'));
}
function editUser(id){ openUserModal(id); }
async function deleteUser(id){
  if(state.users.length<=1){ toast('É preciso manter ao menos um usuário.'); return; }
  if(id===currentUser.id){ toast('Você não pode excluir o usuário com que está logado.'); return; }
  if(!await confirmarAcao('Excluir este usuário?')) return;
  // Auditoria 03/11 (A3): excluir só tirava da lista; a conta no servidor seguia ativa e o PIN ainda
  // abria sessão pela API. Agora desliga a conta antes; se o servidor não confirmar, não exclui.
  const u = state.users.find(x=>x.id===id);
  if(u && u.migratedAuth && supabaseClient && !await staffSetActive(id, false)){ toast('Não foi possível desligar o acesso deste colaborador agora. Tente de novo.','erro'); return; }
  state.users = state.users.filter(x=>x.id!==id); save('users'); renderAll();
}

