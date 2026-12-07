/* ============ RECEBIMENTOS INTEGRADOS (CONFIGURAÇÃO) ============
   03/12 (t-rec, etapa 1; desenho aprovado pelo dono: docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md).
   Apps › TEF (era Configurações › Integrações › Recebimentos até 04/12): o administrador cadastra QUALQUER fornecedor que receba pelo
   estabelecimento (TEF house, Pix do banco, link de cartão), testa a conexão, pausa, escolhe qual atende cada uso
   (Pix, link, maquininha) e liga cada maquininha cadastrada ao código do terminal.
   - A lista de fornecedores vem da função "cobranca" (catálogo do servidor): fornecedor novo não muda esta tela.
   - Os segredos vão direto para a função (Vault). Esta tela nunca os recebe de volta: mostra "Senha configurada em".
   - Lê pelo RLS (pagamento_conectores, pagamento_usos, pagamento_terminais); grava só pela função.
   - Sem nenhum recebimento cadastrado, nenhuma outra tela muda (recebimentosAtivo devolve null). */
let recebimentosSecao = '';  // '' = lista; 'novo'; ou o id do conector em edição
const recebimentosEstado = { carregado:false, carregando:false, erro:'', conectores:[], usos:{}, terminais:[], fornecedores:null, msg:'', msgOk:true, avisoFone:'' };
const REC_CAPACIDADES = { pix:'Pix com QR', link_cartao:'Link de cartão', maquininha:'Maquininha' };
const REC_FORA_DO_AR = 'Não foi possível falar com o servidor. Tente de novo.';

// Para as telas das etapas 3 e 4: o recebimento ativo que atende o uso, ou null (tela fica como hoje).
// 06/12 (dono não achou o Cobrar todos): sem escolha em "Qual atende cada uso", vale o primeiro fornecedor ativo
// que atende o uso (a função cobranca faz igual). Antes, sem escolha, o Pix do fiado ficava escondido.
function recebimentosAtivo(uso){
  const E = recebimentosEstado, id = E.usos[uso];
  const ativos = E.conectores.filter(c=>c.situacao==='ativo' && (c.capacidades||[]).includes(uso));
  const k = (id && ativos.find(c=>c.id===id)) || (!id ? ativos[0] : null);
  return k ? { conectorId:k.id, apelido:k.apelido } : null;
}

// t-rec (03/12): o menu pergunta se há recebimento cadastrado (Financeiro › Cobranças só aparece com um).
// Lê uma vez a cada login (três consultas pequenas, só para o administrador); depois usa o que já tem.
// Sair (core/login.js) zera recebimentosSondaPara, então entrar de novo relê.
let recebimentosSondaPara = null;
function recebimentosTemConector(){
  const quem = currentUser ? String(currentUser.id||currentUser.name||'') : '';
  const nuvem = typeof isCloudMode==='function' && isCloudMode() && supabaseClient;
  if(nuvem && quem && recebimentosSondaPara!==quem && isAdminUser() && !recebimentosEstado.carregando){
    recebimentosSondaPara = quem;
    recebimentosCarregar().then(()=>{ if(recebimentosEstado.conectores.length){ renderRibbonTabs(); renderRibbonToolbar(); renderAll(); } });
  }
  return recebimentosSondaPara===quem && recebimentosEstado.conectores.length>0;
}

async function recebimentosChamar(body){
  try{
    const r = await supabaseClient.functions.invoke('cobranca', { body });
    if(r.error){
      let corpo = null; try{ corpo = await r.error.context.json(); }catch(e){ /* sem corpo */ }
      // t-rec3 (revisão final I1): naoEnviada = o servidor garante que nada foi ao fornecedor.
      return { falha:(corpo && corpo.error) || REC_FORA_DO_AR, naoEnviada:!!(corpo && corpo.naoEnviada===true) };
    }
    return r.data || { falha:REC_FORA_DO_AR };
  }catch(e){ return { falha:REC_FORA_DO_AR }; }
}

async function recebimentosCarregar(){
  if(!(typeof isCloudMode==='function' && isCloudMode() && supabaseClient)) return;
  recebimentosEstado.carregando = true; recebimentosEstado.erro = '';
  try{
    const [k, u, t, cfg] = await Promise.all([
      supabaseClient.from('pagamento_conectores').select('id,fornecedor,apelido,capacidades,ambiente,situacao,dados_publicos,segredos_em,criado_em').order('criado_em'),
      supabaseClient.from('pagamento_usos').select('uso,conector_id'),
      supabaseClient.from('pagamento_terminais').select('id,maquininha_id,conector_id,codigo'),
      supabaseClient.from('pagamento_config').select('aviso_fone').maybeSingle(), // t-rec2: WhatsApp do administrador
    ]);
    const erro = k.error || u.error || t.error;
    if(erro) throw new Error(erro.message||'erro');
    recebimentosEstado.conectores = k.data||[];
    recebimentosEstado.usos = {}; (u.data||[]).forEach(x=>{ recebimentosEstado.usos[x.uso] = x.conector_id; });
    recebimentosEstado.terminais = t.data||[];
    recebimentosEstado.avisoFone = (cfg && !cfg.error && cfg.data && cfg.data.aviso_fone) || '';
    recebimentosEstado.carregado = true;
  }catch(e){ recebimentosEstado.erro = 'Não foi possível carregar os recebimentos: '+(e.message||'erro'); }
  recebimentosEstado.carregando = false;
}
async function recebimentosCarregarFornecedores(){
  const r = await recebimentosChamar({ acao:'fornecedores' });
  recebimentosEstado.fornecedores = r.falha ? [] : (r.fornecedores||[]);
  if(r.falha) recebimentosMensagem(r.falha, false);
}

// 04/12 (pedido do dono, desenho docs/superpowers/specs/2026-12-04-telas-novas-padrao-design.md): Apps › TEF no molde das
// Configurações — menu à esquerda (settings-nav) e uma parte por vez. A ativação sai do formulário do fornecedor e vira a
// parte Maquininhas, uma linha por maquininha (o dono ativou a Rede na linha da Stone no formulário antigo).
let recebimentosAba = 'maq';        // 'maq' | 'forn' | 'uso' | 'caixa' | 'avisos'
let recebimentosSelecionado = '';   // fornecedor marcado na grade de Fornecedores
const REC_ABAS = [['maq','Maquininhas','card'],['forn','Fornecedores','plug'],['uso','Qual atende cada uso','sliders'],['caixa','No caixa','cash'],['avisos','Avisos','chat']];

function renderRecebimentos(){
  const el = document.getElementById('view-recebimentos'); if(!el) return;
  if(!hasPerm('config-sistema') || !isAdminUser()){ el.innerHTML = recebimentosCasca('<p class="hub-vazio">Só o administrador cadastra recebimentos.</p>', true); return; }
  if(!(typeof isCloudMode==='function' && isCloudMode() && supabaseClient)){ el.innerHTML = recebimentosCasca('<p class="hub-vazio">Os recebimentos integrados só funcionam com o sistema conectado à nuvem.</p>', true); return; }
  // Quem está digitando não perde o que escreveu por causa de um renderAll de fundo.
  const foco = document.activeElement;
  if(recebimentosEstado.carregado && foco && el.contains(foco) && /^(INPUT|SELECT|TEXTAREA)$/.test(foco.tagName)) return;
  if(!recebimentosEstado.carregado && !recebimentosEstado.carregando && !recebimentosEstado.erro){
    recebimentosCarregar().then(()=>{ if(activeView==='recebimentos') recebimentosDesenhar(); });
  }
  recebimentosDesenhar();
}
// Casca no molde das Configurações: .workspace-gray > section.settings-window > .op-titlebar (o × vem do cabeçalho padrão).
function recebimentosCasca(corpo, semMenu){
  const menu = semMenu ? '' : `<nav class="settings-nav" aria-label="Partes do TEF">${REC_ABAS.map(([id,rot,ic])=>`<button type="button" class="${recebimentosAba===id?'active':''}" onclick="recebimentosIrAba(${jsArg(id)})"><span class="b-ic" aria-hidden="true">${ICN[ic]||ICN.gear}</span>${h(rot)}</button>`).join('')}</nav>`;
  return `<div class="workspace-gray"><section class="settings-window rec-page"><header class="op-titlebar">TEF</header><div class="settings-layout${semMenu?' rec-sem-menu':''}">${menu}<div class="settings-content"><section class="settings-pane active">${corpo}</section></div></div></section></div>`;
}
function recebimentosIrAba(aba){
  recebimentosAba = REC_ABAS.some(a=>a[0]===aba) ? aba : 'maq';
  recebimentosSecao = ''; recebimentosEstado.msg = '';
  recebimentosDesenhar();
  const c = document.querySelector('#view-recebimentos .settings-content'); if(c) c.scrollTop = 0;
}
function recebimentosAbrir(secao){
  recebimentosSecao = secao||''; recebimentosEstado.msg = '';
  if(recebimentosSecao) recebimentosAba = 'forn';
  recebimentosDesenhar();
  const el = document.getElementById('view-recebimentos'); if(el) el.scrollTop = 0;
}
function recebimentosMensagem(texto, ok){
  recebimentosEstado.msg = texto||''; recebimentosEstado.msgOk = ok!==false;
  const m = document.getElementById('recMsg');
  if(m){ m.textContent = recebimentosEstado.msg; m.className = 'rec-msg '+(recebimentosEstado.msgOk?'is-ok':'is-erro'); }
}
function recebimentosDataBR(iso){ if(!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0'); }
function recebimentosNomeFornecedor(id){
  const f = (recebimentosEstado.fornecedores||[]).find(x=>x.id===id);
  return f ? f.nome : id;
}
function recebimentosMsgHtml(){ const E = recebimentosEstado; return `<p id="recMsg" class="rec-msg ${E.msgOk?'is-ok':'is-erro'}" role="status">${h(E.msg)}</p>`; }

function recebimentosDesenhar(){
  const el = document.getElementById('view-recebimentos'); if(!el) return;
  const E = recebimentosEstado;
  if(E.erro){ el.innerHTML = recebimentosCasca(`<p class="hub-vazio">${h(E.erro)}</p><button type="button" class="btn btn-primary hub-acao" onclick="recebimentosEstado.erro='';renderRecebimentos()">Tentar de novo</button>`); return; }
  if(!E.carregado){ el.innerHTML = recebimentosCasca('<p class="hub-vazio">Carregando…</p>'); return; }
  // O nome do fornecedor e o "ativa por QR" vêm do catálogo do servidor: lê uma vez.
  if(E.fornecedores===null && !E.lendoFornecedores && (recebimentosAba==='maq' || recebimentosAba==='forn')){
    E.lendoFornecedores = true;
    recebimentosCarregarFornecedores().then(()=>{ E.lendoFornecedores = false; if(activeView==='recebimentos') recebimentosDesenhar(); });
  }
  const partes = { maq:recebimentosMaqHtml, forn:()=>recebimentosSecao ? recebimentosFormHtml() : recebimentosFornHtml(), uso:recebimentosUsoHtml, caixa:recebimentosCaixaHtml, avisos:recebimentosAvisosHtml };
  el.innerHTML = recebimentosCasca((partes[recebimentosAba]||recebimentosMaqHtml)());
}

// Fornecedor que atende Maquininha: o escolhido em "Qual atende cada uso", senão o primeiro ativo.
function recebimentosConectorMaq(){
  const E = recebimentosEstado;
  const ativos = E.conectores.filter(k=>k.situacao==='ativo' && (k.capacidades||[]).includes('maquininha'));
  return ativos.find(k=>k.id===E.usos.maquininha) || ativos[0] || null;
}
function recebimentosMaqHtml(){
  const E = recebimentosEstado;
  const titulo = '<h3>Maquininhas</h3>';
  const k = recebimentosConectorMaq();
  if(!k) return titulo+`<div id="recMaqSemForn" class="rec-vazio"><p class="sub">Nenhum fornecedor de maquininha ativo. Cadastre a TEF house (por exemplo, a ConnectTEF) para ativar as maquininhas aqui.</p><button type="button" class="op-btn primary" onclick="recebimentosAbrir('novo')"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Cadastrar fornecedor</button></div>`+recebimentosMsgHtml();
  const f = (E.fornecedores||[]).find(x=>x.id===k.fornecedor) || null;
  const porQr = !!(f && f.terminal && f.terminal.ativarPorQr);
  const maqs = (state.maquininhas||[]).filter(m=>m && m.ativa!==false);
  const intro = porQr ? 'Ative pelo QR Code: na maquininha, abra o app <b>Connect TEF</b> e toque em <b>Vincular PDV</b>.' : 'Informe o código de cada maquininha no fornecedor.';
  if(!maqs.length) return titulo+`<p class="sub">Nenhuma maquininha cadastrada. Cadastre em Financeiro › Maquininhas e volte aqui para ativar.</p><button type="button" class="op-btn" onclick="openRibbonView('maquininhas','Maquininhas')">Abrir Maquininhas</button>`+recebimentosMsgHtml();
  const linhas = maqs.map(m=>{
    const t = E.terminais.find(x=>x.maquininha_id===m.id);
    const dono = t ? E.conectores.find(c=>c.id===t.conector_id) : null;
    const forn = dono || k;
    const id = jsArg(m.id), kid = jsArg(forn.id);
    const ligar = porQr || (t && dono && dono.id!==k.id) ? `recebimentosAtivar(${id},${kid})` : `recebimentosInformarCodigo(${id},${kid})`;
    const acoes = t
      ? `<button type="button" class="op-btn" data-rec-trocar="${h(m.id)}" onclick="${porQr?`recebimentosAtivar(${id},${kid})`:`recebimentosInformarCodigo(${id},${kid})`}">Trocar</button><button type="button" class="op-btn" data-rec-desativar="${h(m.id)}" onclick="recebimentosDesativarMaq(${id},${kid})">Desativar</button>`
      : (porQr ? `<button type="button" class="op-btn primary" data-rec-ativar="${h(m.id)}" onclick="${ligar}">Ativar pela maquininha</button>`
               : `<button type="button" class="op-btn primary" data-rec-informar="${h(m.id)}" onclick="${ligar}">Informar código</button>`);
    return `<tr><td data-label="Maquininha"><b>${h(m.nome||m.id)}</b> <button type="button" class="op-mini" data-rec-renomear="${h(m.id)}" onclick="recebimentosRenomear(${id})" aria-label="Trocar o nome de ${h(m.nome||'')}">Renomear</button></td><td data-label="Fornecedor">${h(forn.apelido)}</td><td data-label="Código">${t?h(t.codigo):'—'}</td><td data-label="Situação">${t?'<span class="tag tag-green">Ativada</span>':'<span class="tag tag-gray">Não ativada</span>'}</td><td data-label="Ações"><div class="rec-acoes">${acoes}</div></td></tr>`;
  }).join('');
  return titulo+`<p class="sub rec-intro">Cada maquininha cadastrada em Financeiro › Maquininhas aparece aqui. ${intro}</p>
    <div class="op-grid rec-grade"><table id="recMaqGrade"><thead><tr><th>Maquininha</th><th>Fornecedor</th><th>Código</th><th>Situação</th><th>Ações</th></tr></thead><tbody>${linhas}</tbody></table></div>`+recebimentosMsgHtml();
}

// 04/12 (pedido do dono): "no TEF das maquininhas não consigo trocar o nome delas" — o nome vinha só do cadastro
// em Financeiro › Maquininhas. Renomear direto aqui grava no mesmo cadastro (o pagamento guarda o nome, então
// relatório velho continua com o nome antigo).
function recebimentosRenomear(id){
  const m = (state.maquininhas||[]).find(x=>x && x.id===id); if(!m) return;
  if(typeof podeEditarCatalogo==='function' && !podeEditarCatalogo()){ toast('Só quem edita o cadastro pode trocar o nome.'); return; }
  openModal('Nome da maquininha', `<div class="crud-modal-body"><div class="field"><label for="recNomeMaq">Nome</label><input id="recNomeMaq" maxlength="40" value="${h(m.nome||'')}" placeholder="Ex.: Stone do bar" onkeydown="if(event.key==='Enter'){event.preventDefault();recebimentosRenomearSalvar(${jsArg(id)});}"></div>
    <button type="button" class="btn btn-primary btn-block" onclick="recebimentosRenomearSalvar(${jsArg(id)})">Salvar</button></div>`);
  const i = document.getElementById('recNomeMaq'); if(i){ i.focus(); i.select(); }
}
async function recebimentosRenomearSalvar(id){
  const lista = state.maquininhas||[], m = lista.find(x=>x && x.id===id); if(!m) return;
  const nome = String((document.getElementById('recNomeMaq')||{}).value||'').trim().replace(/\s+/g,' ');
  if(!nome){ toast('Dê um nome à maquininha.'); return; }
  if(nome===m.nome){ closeModal(); return; }
  if(lista.some(x=>x && x.id!==id && semAcento(x.nome)===semAcento(nome))){ toast('Já existe uma maquininha com esse nome.'); return; }
  const antes = m.nome; m.nome = nome;
  if(!await save('maquininhas')){ m.nome = antes; return; }
  logAction('Renomeou a maquininha "'+antes+'" para "'+nome+'" (TEF)');
  closeModal(); toast('Nome trocado.'); recebimentosDesenhar();
}

function recebimentosFornHtml(){
  const E = recebimentosEstado;
  if(recebimentosSelecionado && !E.conectores.some(k=>k.id===recebimentosSelecionado)) recebimentosSelecionado = '';
  if(!recebimentosSelecionado && E.conectores.length===1) recebimentosSelecionado = E.conectores[0].id;
  const sel = E.conectores.find(k=>k.id===recebimentosSelecionado) || null;
  const dis = sel ? '' : 'disabled';
  const barra = `<div class="rec-barra"><button type="button" class="op-btn" ${dis} onclick="recebimentosTestar(recebimentosSelecionado)"><span class="b-ic" aria-hidden="true">${ICN.pulse}</span> Testar conexão</button><button type="button" class="op-btn" ${dis} onclick="recebimentosPausar(recebimentosSelecionado)">${sel && sel.situacao==='pausado'?'Reativar':'Pausar'}</button><button type="button" class="op-btn" ${dis} onclick="recebimentosAbrir(recebimentosSelecionado)"><span class="b-ic" aria-hidden="true">${ICN.pencil}</span> Editar</button><button type="button" class="op-btn primary" onclick="recebimentosAbrir('novo')"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo</button></div>`;
  const linhas = E.conectores.map(k=>{
    const caps = (k.capacidades||[]).map(c=>REC_CAPACIDADES[c]||c).join(', ');
    const sit = k.situacao==='pausado' ? '<span class="tag tag-gray">Pausado</span>' : '<span class="tag tag-green">Ativo</span>';
    const senha = k.segredos_em ? 'Configurada em '+recebimentosDataBR(k.segredos_em) : 'Sem senha';
    return `<tr class="${k.id===recebimentosSelecionado?'selected':''}" data-id="${h(k.id)}" tabindex="0" onclick="recebimentosMarcar(${jsArg(k.id)})" ondblclick="recebimentosAbrir(${jsArg(k.id)})" onkeydown="if(event.key==='Enter')recebimentosAbrir(${jsArg(k.id)})"><td data-label="Apelido"><b>${h(k.apelido)}</b></td><td data-label="Fornecedor">${h(recebimentosNomeFornecedor(k.fornecedor))}</td><td data-label="Atende">${h(caps)}</td><td data-label="Ambiente">${k.ambiente==='producao'?'Produção':'Teste'}</td><td data-label="Senha">${h(senha)}</td><td data-label="Situação">${sit}</td></tr>`;
  }).join('');
  const grade = E.conectores.length
    ? `<div class="op-grid rec-grade"><table id="recFornGrade"><thead><tr><th>Apelido</th><th>Fornecedor</th><th>Atende</th><th>Ambiente</th><th>Senha</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table></div><p class="sub">Toque para marcar; duplo toque ou Editar abre o cadastro.</p>`
    : '<p class="hub-vazio">Nenhum fornecedor cadastrado. Enquanto não houver, o caixa, o garçom e o fiado funcionam como hoje.</p>';
  return `<h3>Fornecedores</h3><p class="sub rec-intro">Quem recebe pelo estabelecimento: a TEF house da maquininha, o Pix do banco ou o link de cartão. Pode cadastrar mais de um e trocar quando quiser.</p>${barra}${grade}`+recebimentosMsgHtml();
}
function recebimentosMarcar(id){ recebimentosSelecionado = id; recebimentosDesenhar(); }

function recebimentosUsoHtml(){
  const E = recebimentosEstado;
  const usos = Object.keys(REC_CAPACIDADES).map(uso=>{
    const ops = E.conectores.filter(k=>k.situacao==='ativo' && (k.capacidades||[]).includes(uso));
    const atual = E.usos[uso]||'';
    const opcoes = `<option value="">${ops.length ? 'Automático ('+h(ops[0].apelido)+')' : 'Nenhum'}</option>`+ops.map(k=>`<option value="${h(k.id)}" ${atual===k.id?'selected':''}>${h(k.apelido)}</option>`).join('');
    return `<div class="field"><label for="recUso-${uso}">${h(REC_CAPACIDADES[uso])}</label><select id="recUso-${uso}" onchange="recebimentosUso(${jsArg(uso)}, this.value)" ${ops.length?'':'disabled'}>${opcoes}</select></div>`;
  }).join('');
  return `<h3>Qual atende cada uso</h3><p class="sub rec-intro">Quando mais de um fornecedor atende a mesma coisa, escolha qual o sistema usa. Em Automático, vale o primeiro cadastrado. Só aparecem os fornecedores ativos que atendem aquele uso.</p><div class="grid3 rec-usos-grade">${usos}</div>`+recebimentosMsgHtml();
}
function recebimentosCaixaHtml(){
  return `<h3>No caixa</h3><label class="kh-ligar"><input type="checkbox" id="recMaqCaixa" ${maquininhaNoCaixa()?'checked':''} onchange="recebimentosMaqCaixa(this.checked)"> <b>Cobrar na maquininha pelo caixa</b></label><p class="sub">Ligado: no pagamento do caixa, a forma de maquininha com código ativado manda o valor, a forma e as parcelas para a maquininha, e a parte só entra quando ela aprovar. Desligado: o caixa digita na maquininha como antes.</p>`+recebimentosMsgHtml();
}
function recebimentosAvisosHtml(){
  const E = recebimentosEstado;
  return `<h3>Avisos</h3><div class="field rec-campo-curto"><label for="recAvisoFone">WhatsApp do administrador para avisos</label><input id="recAvisoFone" type="tel" inputmode="tel" maxlength="20" placeholder="(44) 99999-0000" value="${h(E.avisoFone)}"></div><p class="sub">Recebe só o que precisa de conferência (valor diferente, pago depois de encerrar) e as devoluções. Vazio desliga. Sai pelo WhatsApp do Commandah.</p><button type="button" class="op-btn primary" id="recAvisoSalvar" onclick="recebimentosAvisoSalvar()">Salvar aviso</button>`+recebimentosMsgHtml();
}

function recebimentosFormHtml(){
  const E = recebimentosEstado;
  const novo = recebimentosSecao==='novo';
  const k = novo ? null : E.conectores.find(x=>x.id===recebimentosSecao);
  const trilha = (titulo)=>`<div class="hub-trilha"><button type="button" class="cc-voltar" onclick="recebimentosIrAba('forn')">${ICN.chevLeft}Fornecedores</button><h2>${h(titulo)}</h2></div>`;
  if(!novo && !k) return trilha('Fornecedor')+'<p class="hub-vazio">Este fornecedor não existe mais.</p>';
  if(E.fornecedores===null) return trilha(novo?'Novo fornecedor':k.apelido)+'<p class="hub-vazio">Carregando…</p>';
  if(novo && !E.fornecedores.length) return trilha('Novo fornecedor')+'<p class="hub-vazio">Nenhum fornecedor disponível ainda. Fale com o suporte do Commandah.</p>';

  const fid = novo ? (E.rascunhoFornecedor || '') : k.fornecedor;
  const f = E.fornecedores.find(x=>x.id===fid) || null;
  const escolha = novo ? `<div class="field"><label for="recFornecedor">Fornecedor</label><select id="recFornecedor" onchange="recebimentosEscolherFornecedor(this.value)"><option value="">Escolha…</option>${E.fornecedores.map(x=>`<option value="${h(x.id)}" ${fid===x.id?'selected':''}>${h(x.nome)}</option>`).join('')}</select></div>`
    : `<p class="sub">Fornecedor: <b>${h(f?f.nome:fid)}</b>${f?'':' (não está mais disponível no servidor)'}</p>`;
  if(!f) return trilha(novo?'Novo fornecedor':k.apelido)+`<div class="hub-form">${escolha}</div>`+recebimentosMsgHtml();

  const capsAtuais = k ? (k.capacidades||[]) : f.capacidades;
  const caps = f.capacidades.map(c=>`<label class="rec-cap"><input type="checkbox" data-rec-cap="${h(c)}" ${capsAtuais.includes(c)?'checked':''}> ${h(REC_CAPACIDADES[c]||c)}</label>`).join('');
  const publicos = (k && k.dados_publicos) || {};
  const campos = (f.campos||[]).map(c=>{
    const id = 'recCampo-'+c.nome;
    if(c.segredo){
      const ph = (k && k.segredos_em) ? 'Configurada em '+recebimentosDataBR(k.segredos_em)+' — deixe em branco para manter' : (c.obrigatorio?'Obrigatório':'Opcional');
      return `<div class="field"><label for="${h(id)}">${h(c.rotulo)}</label><input id="${h(id)}" type="password" autocomplete="off" data-rec-campo="${h(c.nome)}" data-rec-segredo="1" maxlength="2000" placeholder="${h(ph)}"></div>`;
    }
    return `<div class="field"><label for="${h(id)}">${h(c.rotulo)}</label><input id="${h(id)}" type="text" autocomplete="off" data-rec-campo="${h(c.nome)}" maxlength="2000" value="${h(publicos[c.nome]||'')}" placeholder="${c.obrigatorio?'Obrigatório':'Opcional'}"></div>`;
  }).join('');
  const amb = k ? k.ambiente : 'teste';
  const dica = f.terminal ? '<p class="sub">Depois de salvar, ative cada maquininha em <b>Maquininhas</b>, no menu ao lado.</p>' : '';
  const botoes = `<div class="rec-botoes"><button type="button" class="op-btn primary" id="recSalvar" onclick="recebimentosSalvar()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Salvar</button>${k?`<button type="button" class="op-btn" id="recTestar" onclick="recebimentosTestar(${jsArg(k.id)})">Testar conexão</button><button type="button" class="op-btn" id="recPausar" onclick="recebimentosPausar(${jsArg(k.id)})">${k.situacao==='pausado'?'Reativar':'Pausar'}</button>`:''}</div>`;
  return trilha(novo?'Novo fornecedor':k.apelido)+`<div class="hub-form rec-form">
      ${escolha}
      <div class="grid2"><div class="field"><label for="recApelido">Apelido</label><input id="recApelido" type="text" maxlength="60" value="${h(k?k.apelido:'')}" placeholder="Ex.: Maquininha do balcão"></div>
      <div class="field"><label for="recAmbiente">Ambiente</label><select id="recAmbiente"><option value="teste" ${amb==='teste'?'selected':''}>Teste</option><option value="producao" ${amb==='producao'?'selected':''}>Produção</option></select></div></div>
      <fieldset class="rec-caps"><legend>Atende</legend>${caps}</fieldset>
      <div class="grid2">${campos}</div>
      ${dica}
      ${botoes}
      ${recebimentosMsgHtml()}
    </div>`;
}
function recebimentosEscolherFornecedor(id){ recebimentosEstado.rascunhoFornecedor = id; recebimentosEstado.msg = ''; recebimentosDesenhar(); }
function recebimentosDoForm(){
  const E = recebimentosEstado, novo = recebimentosSecao==='novo';
  const k = novo ? null : E.conectores.find(x=>x.id===recebimentosSecao);
  const fornecedor = novo ? E.rascunhoFornecedor : k.fornecedor;
  const publicos = {}, segredos = {};
  document.querySelectorAll('#view-recebimentos [data-rec-campo]').forEach(i=>{ const v = i.value.trim(); if(i.dataset.recSegredo){ if(v) segredos[i.dataset.recCampo] = v; } else publicos[i.dataset.recCampo] = v; });
  const capacidades = [...document.querySelectorAll('#view-recebimentos [data-rec-cap]')].filter(c=>c.checked).map(c=>c.dataset.recCap);
  const conector = { fornecedor, apelido:(document.getElementById('recApelido')||{}).value||'', ambiente:(document.getElementById('recAmbiente')||{}).value||'teste', capacidades, publicos };
  if(k) conector.id = k.id;
  if(Object.keys(segredos).length) conector.segredos = segredos;
  // 04/12: os códigos das maquininhas não estão mais aqui (parte Maquininhas); sem "terminais", a função não mexe neles.
  return conector;
}
const recebimentosSalvar = singleFlight('recebimentos-salvar', async function(){
  if(!requirePerm('config-sistema')) return;
  const conector = recebimentosDoForm();
  if(!conector.fornecedor){ recebimentosMensagem('Escolha o fornecedor.', false); return; }
  if(!conector.apelido.trim()){ recebimentosMensagem('Informe um apelido.', false); return; }
  if(!conector.capacidades.length){ recebimentosMensagem('Marque o que este recebimento atende.', false); return; }
  recebimentosMensagem('Salvando…', true);
  const r = await recebimentosChamar({ acao:'salvar', conector });
  if(r.falha){ recebimentosMensagem(r.falha, false); return; }
  const novo = recebimentosSecao==='novo';
  await recebimentosCarregar();
  recebimentosEstado.rascunhoFornecedor = '';
  if(novo){ recebimentosSecao = ''; recebimentosSelecionado = r.id || ''; }
  recebimentosDesenhar();
  recebimentosMensagem(novo ? 'Fornecedor cadastrado.' : 'Alterações salvas.', true);
  toast(novo ? 'Fornecedor cadastrado.' : 'Alterações salvas.');
});
const recebimentosTestar = singleFlight('recebimentos-testar', async function(id){
  if(!id) return;
  recebimentosMensagem('Testando…', true);
  const r = await recebimentosChamar({ acao:'testar', id });
  if(r.falha){ recebimentosMensagem(r.falha, false); return; }
  recebimentosMensagem(r.ok ? 'Conexão ok.' : 'Não conectou: '+(r.motivo||'sem resposta do fornecedor.'), !!r.ok);
});
const recebimentosPausar = singleFlight('recebimentos-pausar', async function(id){
  const k = recebimentosEstado.conectores.find(x=>x.id===id); if(!k) return;
  const situacao = k.situacao==='pausado' ? 'ativo' : 'pausado';
  const r = await recebimentosChamar({ acao:'salvar', conector:{ id:k.id, fornecedor:k.fornecedor, apelido:k.apelido, ambiente:k.ambiente, capacidades:k.capacidades, publicos:k.dados_publicos||{}, situacao } });
  if(r.falha){ recebimentosMensagem(r.falha, false); return; }
  await recebimentosCarregar(); recebimentosDesenhar();
  recebimentosMensagem(situacao==='pausado' ? 'Pausado: não recebe até reativar.' : 'Reativado.', true);
});
// t-rec2: WhatsApp do administrador para os avisos de conferência e devolução (função cobranca, ação config).
const recebimentosAvisoSalvar = singleFlight('recebimentos-aviso', async function(){
  const i = document.getElementById('recAvisoFone'); if(!i) return;
  const r = await recebimentosChamar({ acao:'config', avisoFone:i.value.trim() });
  if(r.falha){ recebimentosMensagem(r.falha, false); return; }
  await recebimentosCarregar(); recebimentosDesenhar();
  recebimentosMensagem(recebimentosEstado.avisoFone ? 'Aviso salvo.' : 'Avisos desligados.', true);
});
const recebimentosUso = singleFlight('recebimentos-uso', async function(uso, conectorId){
  const r = await recebimentosChamar({ acao:'uso', uso, conectorId:conectorId||null });
  if(r.falha){ recebimentosMensagem(r.falha, false); await recebimentosCarregar(); recebimentosDesenhar(); return; }
  await recebimentosCarregar(); recebimentosDesenhar();
  recebimentosMensagem('Uso atualizado.', true);
});

// t-rec3 (03/12): liga/desliga o envio do valor para a maquininha pelo caixa (state.settings, entra desligado).
function recebimentosMaqCaixa(ligado){
  if(!isAdminUser()) return;
  state.settings.maquininhaNoCaixa = !!ligado; save('settings');
  logAction(ligado ? 'Cobrar na maquininha pelo caixa: ligado' : 'Cobrar na maquininha pelo caixa: desligado');
  recebimentosMensagem(ligado ? 'O caixa passa a mandar o valor para a maquininha.' : 'O caixa volta a digitar na maquininha.', true);
}

// t-ctef-ativar (03/12, pedido do dono): ativar a maquininha pelo QR Code. A função "cobranca" gera o QR na ConnectTEF;
// na maquininha, o app Connect TEF ("Vincular PDV") lê o QR e a ConnectTEF manda o código dela à função, que liga a
// maquininha cadastrada. Esta janela pergunta a cada 3 s até ativar, vencer ou fechar.
let recAtivacaoTimer = null;
function recAtivacaoParar(){ if(recAtivacaoTimer){ clearTimeout(recAtivacaoTimer); recAtivacaoTimer = null; } }
const recebimentosAtivar = singleFlight('recebimentos-ativar', async function(maquininhaId, conectorId){
  if(!requirePerm('config-sistema')) return;
  const k = recebimentosEstado.conectores.find(x=>x.id===conectorId); if(!k) return;
  if(!(k.capacidades||[]).includes('maquininha')){ recebimentosMensagem('Marque Maquininha e salve antes de ativar.', false); return; }
  const m = (state.maquininhas||[]).find(x=>x.id===maquininhaId);
  recebimentosMensagem('Gerando o QR Code…', true);
  const r = await recebimentosChamar({ acao:'ativar', conectorId:k.id, maquininhaId });
  if(r.falha){ recebimentosMensagem(r.falha, false); return; }
  recebimentosMensagem('', true);
  recAtivacaoParar();
  openModal('Ativar '+(m&&m.nome?m.nome:'maquininha'), `<div class="rec-ativacao">
      <ol class="rec-ativacao-passos"><li>Na maquininha, abra o app <b>Connect TEF</b>.</li><li>Toque em <b>Vincular PDV</b>.</li><li>Aponte a câmera para este QR Code.</li></ol>
      <div id="recAtivQr" class="rec-ativacao-qr" aria-label="QR Code de ativação"></div>
      <p id="recAtivMsg" class="rec-msg is-ok" role="status">Aguardando a maquininha ler o QR Code…</p>
      <div class="rec-botoes"><button type="button" class="btn hub-acao" onclick="recAtivacaoParar();closeModal()">Fechar</button></div>
    </div>`);
  const box = document.getElementById('recAtivQr');
  if(box && window.QRCode) new QRCode(box, { text:r.qrCode, width:240, height:240, colorDark:'#000000', colorLight:'#ffffff', correctLevel:QRCode.CorrectLevel.M });
  else if(box) box.textContent = r.qrCode;
  const fim = Date.parse(r.expiraEm) || (Date.now()+600000);
  const perguntar = async ()=>{
    recAtivacaoTimer = null;
    const msg = document.getElementById('recAtivMsg'); if(!msg) return; // janela fechada
    const s = await recebimentosChamar({ acao:'ativacao', referencia:r.referencia });
    const msg2 = document.getElementById('recAtivMsg'); if(!msg2) return;
    if(s.situacao==='ativada'){
      msg2.textContent = 'Maquininha ativada. Código: '+s.codigo;
      await recebimentosCarregar(); recebimentosDesenhar();
      recebimentosMensagem('Maquininha ativada (código '+s.codigo+').', true); toast('Maquininha ativada.');
      return;
    }
    if(s.situacao==='falhou'){ msg2.textContent = s.motivo || 'Não deu para ativar. Tente de novo.'; msg2.className = 'rec-msg is-erro'; return; }
    if(s.situacao==='expirada' || Date.now() > fim){ msg2.textContent = 'O QR Code venceu. Feche e gere outro.'; msg2.className = 'rec-msg is-erro'; return; }
    if(s.falha) msg2.textContent = 'Aguardando… (sem resposta do servidor, tentando de novo)';
    recAtivacaoTimer = setTimeout(perguntar, 3000);
  };
  recAtivacaoTimer = setTimeout(perguntar, 3000);
});

// 04/12: parte Maquininhas do TEF. Os dois gravam pela ação "salvar" do fornecedor só com o terminal daquela maquininha
// (código em branco apaga a ligação; os outros terminais não vão no pedido, então não mudam).
function recebimentosConectorPayload(k, extra){
  return Object.assign({ id:k.id, fornecedor:k.fornecedor, apelido:k.apelido, ambiente:k.ambiente, capacidades:k.capacidades, publicos:k.dados_publicos||{} }, extra||{});
}
const recebimentosGravarTerminal = singleFlight('recebimentos-terminal', async function(maquininhaId, conectorId, codigo){
  if(!requirePerm('config-sistema')) return false;
  const k = recebimentosEstado.conectores.find(x=>x.id===conectorId); if(!k) return false;
  recebimentosMensagem('Salvando…', true);
  const r = await recebimentosChamar({ acao:'salvar', conector:recebimentosConectorPayload(k, { terminais:[{ maquininhaId, codigo }] }) });
  if(r.falha){ recebimentosMensagem(r.falha, false); return false; }
  await recebimentosCarregar(); recebimentosDesenhar();
  const m = (state.maquininhas||[]).find(x=>x.id===maquininhaId);
  const nome = m && m.nome ? m.nome : 'maquininha';
  recebimentosMensagem(codigo ? nome+' ativada (código '+codigo+').' : nome+' desativada: o caixa volta a digitar nela.', true);
  logAction(codigo ? 'TEF: '+nome+' ligada ao código '+codigo : 'TEF: '+nome+' desativada');
  return true;
});
function recebimentosDesativarMaq(maquininhaId, conectorId){ return recebimentosGravarTerminal(maquininhaId, conectorId, ''); }
function recebimentosInformarCodigo(maquininhaId, conectorId){
  const m = (state.maquininhas||[]).find(x=>x.id===maquininhaId);
  const t = recebimentosEstado.terminais.find(x=>x.maquininha_id===maquininhaId);
  openModal('Código da '+(m&&m.nome?m.nome:'maquininha'), `<div class="crud-modal-body"><div class="field"><label for="recCodigoNovo">Código da maquininha no fornecedor</label><input id="recCodigoNovo" type="text" autocomplete="off" maxlength="80" value="${h(t?t.codigo:'')}"></div></div>
    <div class="crud-modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button type="button" class="btn btn-primary" id="recCodigoSalvar" onclick="recebimentosCodigoSalvar(${jsArg(maquininhaId)},${jsArg(conectorId)})">Salvar</button></div>`);
  const i = document.getElementById('recCodigoNovo'); if(i) i.focus();
}
async function recebimentosCodigoSalvar(maquininhaId, conectorId){
  const i = document.getElementById('recCodigoNovo'); const codigo = i ? i.value.trim() : '';
  if(!codigo){ toast('Informe o código.'); return; }
  closeModal();
  await recebimentosGravarTerminal(maquininhaId, conectorId, codigo);
}
