/* ============ USUÁRIOS ============ */
// 17/12/2026 (dono escolheu o visual D, artifact SiotAN1HVp947kiaHeAsgj, prancha "D com ficha completa"): lista à
// esquerda com filtros por perfil e, à direita, a ficha de quem está escolhido: onde trabalha (origem, impressora,
// maquininha), acesso, o que pode fazer, contato e os últimos acessos. Antes era a tabela do molde de listas.
let colabSel = null, colabFiltro = 'todos', colabBusca = '', colabAcessosLidos = false;
const COLAB_FILTROS = [['todos','Todos'],['admin','Admin'],['caixa','Caixa'],['garcom','Garçom'],['cozinha','Cozinha'],['inativos','Inativos']];
function colabNoFiltro(u, f){ return f==='todos' ? true : f==='inativos' ? u.active===false : u.active!==false && u.role===f; }
function colabIniciais(nome){ return String(nome||'?').trim().split(/\s+/).map(w=>w[0]||'').slice(0,2).join('').toUpperCase() || '?'; }
function colabSemAcento(t){ return String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''); }
function colabVisiveis(){
  const q = colabSemAcento(colabBusca).trim();
  // Ativos primeiro (por perfil: admin, caixa, garçom, cozinha) e os inativos no fim, como na maquete.
  const ordem = { admin:0, caixa:1, garcom:2, cozinha:3 };
  return state.users.filter(u=>colabNoFiltro(u, colabFiltro) && (!q || colabSemAcento([u.name,u.username,u.email,u.phone,roleLabel(u.role)].filter(Boolean).join(' ')).includes(q)))
    .sort((a,b)=>((a.active===false)-(b.active===false)) || ((ordem[a.role]??9)-(ordem[b.role]??9)) || String(a.name).localeCompare(String(b.name),'pt-BR'));
}
function colabItemHtml(u){
  const ativo = u.active!==false, sel = colabSel===u.id;
  const extra = `${userHasOwnPermissions(u)?' <span class="tag tag-amber">Permissões próprias</span>':''}${u.role==='admin'&&pinLengthFor(u)!==6?' <span class="tag tag-amber">Trocar PIN</span>':''}`;
  return `<button type="button" class="colab-item${sel?' on':''}${ativo?'':' inativo'}" data-colab="${h(u.id)}" aria-pressed="${sel}" onclick="colabEscolher(${jsArg(u.id)})">
    <span class="colab-ini" aria-hidden="true">${h(colabIniciais(u.name))}</span>
    <span class="colab-item-tx"><b>${h(u.name)}</b><small>${h(roleLabel(u.role))} · @${h(u.username)}${extra}</small></span>
    <span class="colab-ponto${ativo?' ativo':''}" role="img" aria-label="${ativo?'Ativo':'Inativo'}"></span></button>`;
}
// O que a ficha mostra de cada campo do cadastro, em palavras (sem ids nem códigos).
function colabOrigemNome(u){ const o = (state.origens||[]).find(x=>x.chave===u.origem); return o ? o.nome : (u.origem ? u.origem : 'Caixa'); }
function colabImpressora(u){
  if(u.semImpressao) return 'Não imprime';
  if(u.fichasNaMaquininha && u.maquininhaId) return 'Na maquininha';
  if(u.origem==='app') return 'Nas impressoras das estações';
  return u.caixaPrinterOsName ? u.caixaPrinterOsName : 'Impressora padrão do caixa';
}
function colabMaquininha(u){ const m = (state.maquininhas||[]).find(x=>x && x.id===u.maquininhaId); return m ? m.nome : 'Escolhe na hora'; }
function colabPodeFazer(u){
  if(u.role==='admin') return { sim:['Tudo (administrador)'], nao:[] };
  const tem = new Set(userPermissions(u)), sim = [], nao = [];
  PERMISSION_GROUPS.forEach(g=>g[1].forEach(([rotulo, chave])=>{ (tem.has(chave) ? sim : nao).push(rotulo); }));
  if(u.recebeFiado===true) sim.unshift('Receber fiado para desbloquear');
  return { sim, nao };
}
function colabAcessos(u){ return accessLogEntries().filter(x=>(x.user||x.userName)===u.name).slice(0,5); }
function colabFichaHtml(u){
  if(!u) return `<div class="colab-ficha colab-ficha-vazia"><p>Escolha um colaborador na lista para ver a ficha.</p></div>`;
  const ativo = u.active!==false, pin = pinLengthFor(u), pode = colabPodeFazer(u), opera = u.role==='caixa' || u.operaCaixa===true;
  const linha = (r, v)=>`<dt>${h(r)}</dt><dd>${v}</dd>`;
  const chips = (l, cls, max)=>l.slice(0,max).map(t=>`<span class="colab-chip ${cls}">${h(t)}</span>`).join('') + (l.length>max?`<span class="colab-chip">+ ${l.length-max}</span>`:'');
  const acessos = colabAcessos(u);
  return `<div class="colab-ficha" aria-live="polite">
    <header class="colab-ficha-topo"><span class="colab-ini grande" aria-hidden="true">${h(colabIniciais(u.name))}</span>
      <div class="colab-ficha-nome"><h3>${h(u.name)}</h3><p><span class="tag tag-blue">${h(roleLabel(u.role))}</span><span class="colab-sit"><span class="colab-ponto${ativo?' ativo':''}" aria-hidden="true"></span>${ativo?'Ativo':'Inativo'}</span><span>@${h(u.username)}</span></p></div>
      <div class="colab-ficha-acoes"><button type="button" class="op-btn primary" onclick="editUser(${jsArg(u.id)})">Editar</button><button type="button" class="op-btn" onclick="colabAlternarAtivo(${jsArg(u.id)})">${ativo?'Desativar':'Reativar'}</button><button type="button" class="op-btn colab-excluir" onclick="deleteUser(${jsArg(u.id)})">Excluir</button></div></header>
    <div class="colab-blocos">
      <section class="colab-bloco"><h4>Onde trabalha</h4><dl>${linha('Pedidos saem como', h(colabOrigemNome(u)))}${linha('Imprime em', h(colabImpressora(u)))}${linha('Maquininha', h(colabMaquininha(u)))}${linha('Fichas na maquininha', u.fichasNaMaquininha?'Sim, as fichas saem nela':'Não')}${linha('Opera caixa', opera?'Sim':'Não')}</dl></section>
      <section class="colab-bloco"><h4>Acesso</h4><dl>${linha('PIN', `${pin} dígitos${u.role==='admin'&&pin!==6?' · <b class="colab-alerta">troque para 6</b>':''}`)}${linha('Login', u.migratedAuth?'Verificado pelo servidor':'Ainda no PIN local (salve o cadastro)')}${linha('Permissões', userHasOwnPermissions(u)?'Próprias deste colaborador':'As do perfil '+h(roleLabel(u.role)))}${linha('TV que entra sozinha', telaFixaDe(u)==='monitor-pedidos'?'Monitor de Pedidos':telaFixaDe(u)==='cozinha'?'Monitor de Cozinha':'Não')}${linha('Último acesso', acessos[0]?h(reportDateTime(acessos[0].at||acessos[0].createdAt)):(colabAcessosLidos?'Sem registro':'Carregando...'))}</dl></section>
      <section class="colab-bloco"><h4>Pode fazer</h4><div class="colab-chips">${chips(pode.sim,'sim',10)}${chips(pode.nao.length>6?[]:pode.nao.map(t=>'Não: '+t),'nao',6)}</div></section>
      <section class="colab-bloco"><h4>Contato e avisos</h4><dl>${linha('Telefone', u.phone?h(u.phone):'—')}${linha('E-mail', u.email?h(u.email):'—')}${linha('Avisos no WhatsApp', u.semAvisoWhatsapp?'Não recebe':'Recebe')}</dl></section>
    </div>
    <section class="colab-bloco"><h4>Últimos acessos</h4>${acessos.length?`<ul class="colab-acessos">${acessos.map(a=>`<li><span>${h(reportDateTime(a.at||a.createdAt))}</span><span>${h(a.action||a.message||a.text||'')}</span></li>`).join('')}</ul>`:`<p class="sub">${colabAcessosLidos?'Nenhum acesso registrado.':'Carregando...'}</p>`}</section>
  </div>`;
}
function renderUsuarios(){
  const el = document.getElementById('view-usuarios');
  if(colabSel && !state.users.some(u=>u.id===colabSel)) colabSel = null;
  const lista = colabVisiveis();
  if(!colabSel || !lista.some(u=>u.id===colabSel)) colabSel = (lista[0]||{}).id || null;
  const sel = state.users.find(u=>u.id===colabSel);
  const opcoes = `<div class="pdv-menu-wrap"><button class="op-btn" onclick="toggleUserOptions()"><span class="b-ic" aria-hidden="true">${ICN.dots}</span> Opções <span class="b-ic b-ic-fim" aria-hidden="true">${ICN.chevronDown}</span></button>${userOptionsOpen?`<div class="pdv-menu lista-menu"><button onclick="window.print()"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir</button><button onclick="exportUsersCsv()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar colaboradores</button><button onclick="openPermissionMatrix()"><span class="b-ic" aria-hidden="true">${ICN.grid}</span> Perfis e permissões</button><button onclick="openAccessLog()"><span class="b-ic" aria-hidden="true">${ICN.history}</span> Histórico de acesso</button>${supabaseClient?`<button onclick="migrateAllStaffAuth()"><span class="b-ic" aria-hidden="true">${ICN.lock}</span> Migrar acesso seguro (todos)</button>`:''}</div>`:''}</div>`;
  const conta = f=>state.users.filter(u=>colabNoFiltro(u,f)).length;
  const filtros = COLAB_FILTROS.filter(([f])=>f==='todos'||conta(f)).map(([f,r])=>`<button type="button" class="colab-filtro${colabFiltro===f?' on':''}" aria-pressed="${colabFiltro===f}" onclick="colabFiltrar(${jsArg(f)})">${h(r)} ${conta(f)}</button>`).join('');
  const ativos = state.users.filter(u=>u.active!==false).length;
  el.innerHTML = `<div class="workspace-gray"><section class="op-window colab-tela"><header class="op-titlebar"><span>Colaboradores</span><span class="op-controls"><button type="button" onclick="closeOperationalWindow()" aria-label="Fechar" title="Fechar">${ICN.x}</button></span></header>
    <div class="colab-corpo">
      <div class="colab-lado">
        <div class="colab-topo"><div class="op-search"><input id="userSearch" placeholder="Pesquisar nome, usuário ou perfil" aria-label="Pesquisar colaborador" value="${h(colabBusca)}" oninput="colabPesquisar(this.value)"></div>${opcoes}${listaNovo('openUserModal()')}</div>
        <div class="colab-filtros">${filtros}</div>
        <div class="colab-lista" id="userRows">${lista.map(colabItemHtml).join('') || '<p class="empty">Ninguém encontrado.</p>'}</div>
        <footer class="colab-rodape"><b>${state.users.length}</b> ${h(listaPlural(state.users.length,'colaborador','colaboradores'))} · ${ativos} ativos</footer>
      </div>
      <div id="colabFicha">${colabFichaHtml(sel)}</div>
    </div></section></div>`;
  if(sel && !colabAcessosLidos) colabLerAcessos();
}
function colabEscolher(id){ colabSel = id; renderUsuarios(); const f = document.getElementById('colabFicha'); if(f && window.matchMedia && matchMedia('(max-width: 900px)').matches) f.scrollIntoView({ block:'start' }); }
function colabFiltrar(f){ colabFiltro = f; colabSel = null; renderUsuarios(); }
// A busca só refaz a lista (não a tela inteira), para o campo não perder o foco enquanto digita.
function colabPesquisar(q){
  colabBusca = q; const lista = colabVisiveis(), box = document.getElementById('userRows'); if(!box) return;
  box.innerHTML = lista.map(colabItemHtml).join('') || '<p class="empty">Ninguém encontrado.</p>';
}
// Últimos acessos vêm do Histórico de Acesso (audit_log): lê uma vez ao abrir a tela.
const colabLerAcessos = singleFlight('colabLerAcessos', async ()=>{
  try{ await loadAuditLog(); }catch(e){}
  colabAcessosLidos = true;
  const f = document.getElementById('colabFicha'), u = state.users.find(x=>x.id===colabSel);
  if(f && u) f.innerHTML = colabFichaHtml(u);
});
// Desativar/Reativar direto da ficha, com as mesmas travas do Salvar do cadastro.
const colabAlternarAtivo = singleFlight('colabAlternarAtivo', async id=>{
  const u = state.users.find(x=>x.id===id); if(!u) return;
  const ativar = u.active===false;
  if(!ativar){
    if(currentUser && u.id===currentUser.id){ toast('Você não pode desativar o colaborador atualmente conectado.'); return; }
    if(u.role==='admin' && !state.users.some(x=>x.id!==u.id&&x.role==='admin'&&x.active!==false)){ toast('Mantenha ao menos um administrador ativo.'); return; }
    if(!await confirmarAcao(`Desativar ${u.name}? Não entra mais com o PIN até ser reativado.`)) return;
  }
  if(u.migratedAuth && supabaseClient && !await staffSetActive(id, ativar)){ toast('Não foi possível mudar o acesso agora. Tente de novo.','erro'); return; }
  u.active = ativar; logAction(`${u.name} ${ativar?'reativado':'desativado'}`);
  save('users'); renderUsuarios(); toast(ativar?'Colaborador reativado.':'Colaborador desativado.');
});
function toggleUserOptions(){userOptionsOpen=!userOptionsOpen;renderUsuarios();}
function exportUsersCsv(){userOptionsOpen=false;downloadCsvFile('colaboradores.csv',[['Nome','Usuario','Email','Telefone','Perfil','Situacao'],...state.users.map(u=>[u.name,u.username,u.email||'',u.phone||'',roleLabel(u.role),u.active===false?'Inativo':'Ativo'])]);renderUsuarios();}
// Telas e ações que cada permissão libera, por grupo (matriz dos perfis e lista própria do colaborador).
const PERMISSION_GROUPS=[['Atendimento',[['Caixa e pedidos','caixa'],['Balcão','balcao'],['Mesas e comandas','comandas'],['Cancelar item/comanda','cancelar-comanda'],['Delivery','delivery'],['Fila de atendimento','fila-atendimento'],['Agendamentos','agendamentos'],['Cardápio digital','cardapio'],['Cozinha','cozinha'],['Ativar e pausar produto','pausar-produto'],['WhatsApp (conversas e situação da conexão)','whatsapp']]],['Cadastros',[['Clientes','associados'],['Produtos','produtos'],['Insumos','insumos'],['Categorias','categorias'],['Complementos','complementos'],['Observações','observacoes'],['Perguntas','perguntas'],['Fornecedores','fornecedores']]],['Áreas e dispositivos',[['Locais e áreas','locais'],['Quem levou','quemlevou'],['Impressoras','impressoras'],['Estações','estacoes'],['Origens de pedido','origens'],['Acesso mobile (garçom)','mobile-qr']]],['Financeiro e gestão',[['Formas de pagamento','pagamentos'],['Categorias de contas','contascategorias'],['Contas e fiado','contas'],['Receber pagamento de fiado','receber-fiado'],['Relatórios de pedidos e estoque','relatorios'],['Relatórios com valores (vendas, caixa, financeiro)','relatorios-gerencia'],['Marketing (cupons, fidelidade, SMS)','cupons']]],['Administração',[['Colaboradores','usuarios'],['Configurações','config-sistema'],['Backup','backup'],['Logs e eventos','logs'],['Painel de senhas','painel-senhas'],['Diagnóstico','diagnostico'],['Ajuda','ajuda'],['Módulos e aplicativos','modulos'],['Trocar a própria senha','senha-propria']]]];
function openPermissionMatrix(){userOptionsOpen=false;const groups=PERMISSION_GROUPS,modules=groups.flatMap(g=>g[1]);openModal('Perfis e Permissões',`<div class="op-toolbar"><span class="op-toolbar-spacer"></span><button class="op-btn" onclick="setPermissionPreset('caixa')">Padrão Caixa</button><button class="op-btn" onclick="setPermissionPreset('garcom')">Padrão Garçom</button><button class="op-btn" onclick="setPermissionPreset('cozinha')">Padrão Cozinha</button></div><div class="finance-grid" style="height:440px"><table><thead><tr><th>Grupo / Módulo</th><th>Administrador</th><th>Caixa</th><th>Garçom</th><th>Cozinha</th></tr></thead><tbody>${groups.map(([group,items])=>`<tr><td colspan="5"><b>${h(group)}</b></td></tr>${items.map(([name,key])=>`<tr><td style="padding-left:28px">${name}</td><td style="text-align:center"><input type="checkbox" checked disabled></td>${['caixa','garcom','cozinha'].map(role=>`<td style="text-align:center"><input class="permission-choice" type="checkbox" data-role="${role}" value="${key}" ${rolePermissions(role).includes(key)?'checked':''}></td>`).join('')}</tr>`).join('')}`).join('')}</tbody></table></div><p class="sub">As permissões são aplicadas imediatamente à navegação do perfil. O Administrador permanece completo por segurança. Operador com permissões próprias (Editar colaborador › 4 · Ligar e desligar) não segue esta tabela.</p><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">〈 Voltar</button><button class="consumer-save" onclick="savePermissionMatrix()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button></div>`,true);document.querySelector('#modalRoot .modal').classList.add('app-config-modal');window.permissionMatrixModules=modules;}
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
  // 09/12 (dono escolheu o visual A, artifact K9RGcpGt7ENAVfi3DCPqb3): uma página só, em 4 seções numeradas
  // (Quem é, Como entra, No trabalho, Ligar e desligar), faixa roxa no título (cob-modal) e Salvar sempre no rodapé.
  // Os ids dos campos são os de antes: o salvar abaixo e as funções atualizar* não mudaram.
  // 09/12 (revisão do #595): o rótulo aponta para o campo (for = id do campo), para tocar no nome levar ao campo e o leitor de tela ler junto.
  const campo = (rotulo, html, cls)=>{ const id = (html.match(/id="([^"]+)"/)||[])[1]; return `<div class="field${cls?' '+cls:''}"><label${id?` for="${id}"`:''}>${rotulo}</label>${html}</div>`; };
  const liga = (id, titulo, sub, marcado, boxId)=>`<label class="colab-liga"${boxId?` id="${boxId}"`:''}><span><b>${titulo}</b>${sub?`<small${id==='uOperaCaixa'?' id="uOperaCaixaNota"':''}>${sub}</small>`:''}</span><input id="${id}" type="checkbox" ${marcado?'checked':''}></label>`;
  openModal(u?'Editar colaborador':'Novo colaborador', `<div class="colab">
    <section class="colab-sec"><h3>1 · Quem é</h3><div class="colab-grade">
      ${campo('Nome completo', `<input id="uName" value="${h(u?u.name:'')}" placeholder="Ex.: Cris Souza">`, 'colab-3')}
      ${campo('E-mail', `<input id="uEmail" type="email" value="${h(u?u.email||'':'')}" placeholder="opcional">`, 'colab-2')}
      ${campo('Telefone', `<input id="uPhone" value="${h(u?u.phone||'':'')}" placeholder="(44) 9 0000-0000">`)}
    </div></section>
    <section class="colab-sec"><h3>2 · Como entra</h3><div class="colab-grade">
      ${campo('Usuário', `<input id="uUsername" value="${h(u?u.username:'')}" autocomplete="off">`)}
      ${campo(isMigrated?'PIN novo':'PIN', `<input id="uPin" inputmode="numeric" maxlength="6" autocomplete="off" value="${isMigrated?'':h(u?u.pin:'')}" placeholder="${isMigrated?'em branco = mantém':''}">`)}
      ${campo('Perfil', `<select id="uRole" onchange="atualizarBlocoPermissoesProprias();escolherOrigemDoPerfil();atualizarOperaCaixa();atualizarSoMonitor();atualizarRecebeFiado()">
        <option value="admin" ${u&&u.role==='admin'?'selected':''}>Administrador</option>
        <option value="caixa" ${u&&u.role==='caixa'?'selected':''}>Caixa</option>
        <option value="garcom" ${u&&u.role==='garcom'?'selected':''}>Garçom</option>
        <option value="cozinha" ${u&&u.role==='cozinha'?'selected':''}>Cozinha</option>
      </select>`)}
    </div><p class="sub">4 números (administrador: 6).${isMigrated?' O PIN fica só no servidor.':''}</p></section>
    <section class="colab-sec"><h3>3 · No trabalho</h3><div class="colab-grade colab-grade-2">
      <div class="field" id="uSoMonitorBox"><label for="uTelaFixa">TV que entra sozinha</label><select id="uTelaFixa">
        <option value="" ${!(u&&u.soMonitor===true)?'selected':''}>Não (pede o PIN)</option>
        <option value="cozinha" ${telaFixaDe(u)==='cozinha'?'selected':''}>Monitor de Cozinha (preparos)</option>
        <option value="monitor-pedidos" ${telaFixaDe(u)==='monitor-pedidos'?'selected':''}>Monitor de Pedidos (TV do cliente)</option>
      </select></div>
      ${campo('Maquininha', `<select id="uMaquininha"><option value="">Nenhuma (escolher na hora)</option>${(state.maquininhas||[]).filter(m=>m && m.ativa!==false).map(m=>`<option value="${h(m.id)}" ${u&&u.maquininhaId===m.id?'selected':''}>${h(m.nome)}</option>`).join('')}</select>`)}
      ${campo('Origem dos pedidos', `<select id="uOrigem" onchange="document.getElementById('uCaixaPrinterBox').hidden = this.value==='app'">
        ${state.origens.map(o=>`<option value="${h(o.chave)}" ${(u&&u.origem===o.chave)||(!u&&o.chave==='caixa')?'selected':''}>${h(o.nome)}</option>`).join('')}
      </select>`)}
      <div class="field" id="uCaixaPrinterBox"${u&&u.origem==='app'?' hidden':''}><label for="uCaixaPrinter">Impressora deste ponto</label><input id="uCaixaPrinter" value="${h(u?u.caixaPrinterOsName||'':'')}" placeholder="Ex.: POS-80C (Caixa 1)"></div>
    </div></section>
    <section class="colab-sec"><h3>4 · Ligar e desligar</h3><div class="colab-ligas">
      ${liga('uOperaCaixa', 'Pode operar caixa', 'Abre e fecha turno de caixa.', u&&(u.role==='caixa'||u.operaCaixa===true), 'uOperaCaixaBox')}
      ${liga('uRecebeFiado', 'Pode receber fiado para desbloquear', 'No app, o titular bloqueado por fiado mostra Pagar para desbloquear: este garçom cobra a pendência na maquininha e a cota volta a pedir.', !!(u&&u.recebeFiado===true), 'uRecebeFiadoBox')}
      ${liga('uImprime', 'Imprimir fichas e comprovantes', '', !(u&&u.semImpressao))}
      ${liga('uFichasMaq', 'Imprimir as fichas na maquininha', 'Precisa da maquininha escolhida acima, ativada em Recebimentos. As fichas dos pedidos saem nela, não nas impressoras.', !!(u&&u.fichasNaMaquininha))}
      ${liga('uAvisoWhats', 'Receber avisos do WhatsApp', '', !(u&&u.semAvisoWhatsapp))}
      ${liga('uActive', 'Colaborador ativo', 'Desligado, não entra mais com o PIN.', !u||u.active!==false)}
    </div>${blocoPermissoesProprias(u)}</section>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button><button type="button" class="consumer-save" id="uSaveBtn">Salvar</button></div>
  </div>`, true);
  const md = document.querySelector('#modalRoot .modal');
  md.classList.add('cob-modal','janela-m','colab-modal');
  // Faixa roxa com as iniciais, o nome, o perfil e a situação (maquete A); no cadastro novo, só o título.
  const titulo = md.querySelector('.modal-title');
  if(u && titulo){
    const ini = String(u.name||'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase();
    titulo.innerHTML = `<span class="colab-avatar" aria-hidden="true">${h(ini)}</span><span class="colab-tit"><span>Editar colaborador</span><small>${h(u.name)} · ${h(roleLabel(u.role))} · ${u.active===false?'Inativo':'Ativo'}</small></span>`;
  }
  atualizarBlocoPermissoesProprias();
  atualizarOperaCaixa();
  atualizarSoMonitor();
  atualizarRecebeFiado();
  // 09/12 (revisão do #595): singleFlight = trava de duplo clique. Sem ela, dois cliques com internet lenta criavam o colaborador duas vezes.
  document.getElementById('uSaveBtn').onclick = singleFlight('salvarColaborador', async ()=>{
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
    data.fichasNaMaquininha = document.getElementById('uFichasMaq').checked; // t-ctef-imprimir (10/12)
    data.semAvisoWhatsapp = !document.getElementById('uAvisoWhats').checked;
    // t-monitor-fixo (08/12); 09/12 (dono): a TV pode ficar no Monitor de Cozinha (preparos) ou no Monitor de Pedidos.
    const telaFixa = data.role==='cozinha' ? document.getElementById('uTelaFixa').value : '';
    data.soMonitor = !!telaFixa;
    data.telaFixa = telaFixa || null;
    data.maquininhaId = document.getElementById('uMaquininha').value || null; // 04/12 (pedido do dono): garçom ligado a 1 maquininha
    data.operaCaixa = data.role==='caixa' ? true : data.role==='admin' ? false : document.getElementById('uOperaCaixa').checked;
    data.recebeFiado = data.role==='garcom' && document.getElementById('uRecebeFiado').checked; // 16/12 (pedido do dono)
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
  });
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
// 16/12 (pedido do dono): a marcação "Pode receber fiado para desbloquear" é só do garçom.
function atualizarRecebeFiado(){
  const box = document.getElementById('uRecebeFiadoBox'), role = document.getElementById('uRole');
  if(box && role) box.style.display = role.value==='garcom' ? '' : 'none';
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
  // 16/12 (pedido do dono): "Pode receber fiado para desbloquear" vale no servidor (staff-auth set_recebe_fiado; RPC garcom_paga_fiado).
  {
    const antes = !!(existing && existing.migratedAuth && existing.recebeFiado===true), quer = data.recebeFiado===true && data.migratedAuth===true;
    if(quer!==antes && data.migratedAuth){ if(!await staffSetRecebeFiado(id, quer)){ toast('O cadastro foi salvo, mas o servidor não confirmou "Pode receber fiado para desbloquear". Abra o colaborador e salve de novo.','erro'); data.recebeFiado = antes; } }
    else data.recebeFiado = quer;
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
// 16/12 (pedido do dono): marca/desmarca "Pode receber fiado para desbloquear" no servidor. true = o servidor confirmou.
async function staffSetRecebeFiado(id, recebeFiado){
  try{
    const { data, error } = await supabaseClient.functions.invoke('staff-auth', { body:{ action:'set_recebe_fiado', staff_id:id, recebe_fiado:!!recebeFiado, by:currentUser&&currentUser.name } });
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

