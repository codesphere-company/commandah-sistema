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

// 11/12 (dono, visual A de 4): Maquininhas e TEF numa tela só, chamada TEF (Financeiro › Recebimentos). Antes eram
// duas telas (Financeiro › Maquininhas e a TEF com menu à esquerda). Agora é uma página com três blocos:
// Maquininhas (taxas, TEF e Em uso; Editar abre o cadastro, com a TEF da maquininha no fim), Quem recebe (TEF)
// (os fornecedores) e Ajustes (cobrar pelo caixa, qual atende cada uso quando há mais de um, avisos).
// Quem tem só 'pagamentos' (sem ser administrador) ou está sem nuvem vê só o bloco Maquininhas.
let recebimentosSelecionado = '';   // não usado na página nova; fica para quem chama recebimentosMarcar

function recebimentosPodeTef(){ return hasPerm('config-sistema') && isAdminUser() && !!(typeof isCloudMode==='function' && isCloudMode() && supabaseClient); }
function renderRecebimentos(){
  const el = document.getElementById('view-recebimentos'); if(!el) return;
  if(!hasPerm('pagamentos') && !(hasPerm('config-sistema') && isAdminUser())){ el.innerHTML = recebimentosCasca('<p class="hub-vazio">Só o administrador mexe nas maquininhas e na TEF.</p>'); return; }
  // Quem está digitando não perde o que escreveu por causa de um renderAll de fundo.
  const foco = document.activeElement;
  if(foco && el.contains(foco) && /^(INPUT|SELECT|TEXTAREA)$/.test(foco.tagName)) return;
  if(recebimentosPodeTef() && !recebimentosEstado.carregado && !recebimentosEstado.carregando && !recebimentosEstado.erro){
    recebimentosCarregar().then(()=>{ if(activeView==='recebimentos') recebimentosDesenhar(); });
  }
  recebimentosDesenhar();
}
// Casca no molde das Configurações: .workspace-gray > section.settings-window > .op-titlebar (o × vem do cabeçalho padrão).
function recebimentosCasca(corpo){
  return `<div class="workspace-gray"><section class="settings-window rec-page"><header class="op-titlebar">TEF</header><div class="settings-layout rec-sem-menu"><div class="settings-content"><section class="settings-pane active">${corpo}</section></div></div></section></div>`;
}
// Volta para a página (o formulário do fornecedor chama com 'forn'; o nome ficou por compatibilidade).
function recebimentosIrAba(){
  recebimentosSecao = ''; recebimentosEstado.msg = '';
  recebimentosDesenhar();
  const c = document.querySelector('#view-recebimentos .settings-content'); if(c) c.scrollTop = 0;
}
function recebimentosAbrir(secao){
  recebimentosSecao = secao||''; recebimentosEstado.msg = '';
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
  const E = recebimentosEstado, tef = recebimentosPodeTef();
  // O nome do fornecedor e o "ativa por QR" vêm do catálogo do servidor: lê uma vez.
  if(tef && E.carregado && E.fornecedores===null && !E.lendoFornecedores){
    E.lendoFornecedores = true;
    recebimentosCarregarFornecedores().then(()=>{ E.lendoFornecedores = false; if(activeView==='recebimentos') recebimentosDesenhar(); });
  }
  if(tef && recebimentosSecao && E.carregado){ el.innerHTML = recebimentosCasca(recebimentosFormHtml()); return; }
  let tefHtml = '';
  if(tef){
    if(E.erro) tefHtml = `<section class="tef-bloco"><p class="hub-vazio">${h(E.erro)}</p><button type="button" class="btn btn-primary hub-acao" onclick="recebimentosEstado.erro='';renderRecebimentos()">Tentar de novo</button></section>`;
    else if(!E.carregado) tefHtml = '<section class="tef-bloco"><p class="hub-vazio">Carregando a TEF…</p></section>';
    else tefHtml = recebimentosFornHtml() + recebimentosAjustesHtml();
  } else if(hasPerm('config-sistema') && isAdminUser()){
    tefHtml = '<section class="tef-bloco"><p class="hub-vazio">A TEF (maquininha integrada, Pix e link) só funciona com o sistema conectado à nuvem.</p></section>';
  }
  el.innerHTML = recebimentosCasca(`<div class="tef-pagina">${recebimentosMaqHtml()}${tefHtml}${recebimentosMsgHtml()}</div>`);
}

// Bloco com cabeçalho (título, uma linha de ajuda e botões à direita), no visual A.
function tefBloco(titulo, ajuda, acoes, corpo, id){
  return `<section class="tef-bloco"${id?` id="${id}"`:''}><header class="tef-bloco-cab"><div><h3>${h(titulo)}</h3>${ajuda?`<p class="sub">${h(ajuda)}</p>`:''}</div>${acoes?`<div class="tef-bloco-acoes">${acoes}</div>`:''}</header><div class="tef-bloco-corpo">${corpo}</div></section>`;
}

// Fornecedor que atende Maquininha: o escolhido em "Qual atende cada uso", senão o primeiro ativo.
function recebimentosConectorMaq(){
  const E = recebimentosEstado;
  const ativos = E.conectores.filter(k=>k.situacao==='ativo' && (k.capacidades||[]).includes('maquininha'));
  return ativos.find(k=>k.id===E.usos.maquininha) || ativos[0] || null;
}
// Situação da TEF de uma maquininha: { t (terminal), forn (fornecedor), porQr, ligar } ou null sem TEF disponível.
function recebimentosTefDaMaq(m){
  const E = recebimentosEstado;
  if(!recebimentosPodeTef() || !E.carregado) return null;
  const k = recebimentosConectorMaq();
  const t = E.terminais.find(x=>x.maquininha_id===m.id) || null;
  const dono = t ? E.conectores.find(c=>c.id===t.conector_id) : null;
  if(!k && !dono) return null;
  const forn = dono || k;
  const f = (E.fornecedores||[]).find(x=>x.id===forn.fornecedor) || null;
  const porQr = !!(f && f.terminal && f.terminal.ativarPorQr);
  return { t, forn, porQr, k };
}
function recebimentosMaqHtml(){
  const pode = typeof podeEditarCatalogo==='function' && podeEditarCatalogo();
  const todas = Array.isArray(state.maquininhas) ? state.maquininhas.filter(Boolean) : [];
  const temTef = recebimentosPodeTef() && recebimentosEstado.carregado && (recebimentosEstado.conectores.length>0);
  const linhas = todas.map(m=>{
    const ativa = m.ativa!==false, id = jsArg(m.id);
    const s = temTef ? recebimentosTefDaMaq(m) : null;
    const tefCel = !temTef ? '' : listaCel('TEF', s && s.t ? `<span class="tag tag-green">TEF ligada · ${h(s.forn.apelido)}</span>` : '<span class="tag tag-gray">Sem TEF</span>');
    return `<tr class="${ativa?'':'ab-inativo'}" data-id="${h(m.id)}" ${pode?`ondblclick="abrirEdicaoMaquininha(${id})"`:''}><td data-l="Nome"><b>${h(m.nome)}</b></td>${listaCel('Débito', maqCelula(m,'debito'))}${listaCel('Crédito', maqCelula(m,'credito'))}${listaCel('Parcelado', h(maqCelulaParcelado(m)))}${listaCel('Pix', maqCelula(m,'pix'))}${tefCel}${listaCel('Em uso', listaSwitchHtml(ativa, `alternarMaquininha(${id})`, (ativa?'Desligar ':'Ligar ')+(m.nome||'maquininha'), !pode))}<td class="lista-acoes">${pode?`<button type="button" class="lista-btn" data-maq-editar="${h(m.id)}" onclick="event.stopPropagation();abrirEdicaoMaquininha(${id})">Editar</button>`:''}</td></tr>`;
  }).join('');
  const cab = ['Nome','Débito','Crédito','Parcelado','Pix'].concat(temTef?['TEF']:[]).concat(['Em uso','']);
  const vazio = pode ? 'Nenhuma maquininha cadastrada. Sem maquininha, vale a taxa de cada forma de pagamento.' : AVISO_SO_CONSULTA;
  const tabela = `<div class="op-grid cel-cartoes tef-grade"><table id="maqGrade"><thead><tr>${cab.map(c=>`<th>${h(c)}</th>`).join('')}</tr></thead><tbody>${linhas || `<tr><td colspan="${cab.length}" class="empty">${h(vazio)}</td></tr>`}</tbody></table></div>`;
  const ajuda = temTef ? 'Taxa e prazo de cada uma e se recebe pela TEF. Toque em Editar para mudar a taxa ou o código da TEF.' : 'Taxa e prazo de cada maquininha. Desligue a que não usa: ela some do caixa sem apagar.';
  return tefBloco('Maquininhas', ajuda, pode ? `<button type="button" class="op-btn primary" id="maqNova" onclick="abrirEdicaoMaquininha(null)"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Nova maquininha</button>` : '', tabela, 'tefMaquininhas');
}
// A TEF da maquininha, dentro da janela Editar (cadastros/maquininhas.js): situação e os botões de ligar, trocar e desligar.
function recebimentosTefNaEdicaoHtml(m){
  if(!m || !recebimentosPodeTef() || !recebimentosEstado.carregado) return '';
  if(recebimentosEstado.fornecedores===null && recebimentosEstado.conectores.length) return '<div class="maq-tef-bloco"><b>TEF</b><p class="sub">Carregando a TEF… feche e abra de novo em instantes.</p></div>';
  const s = recebimentosTefDaMaq(m);
  if(!s){
    if(!recebimentosEstado.conectores.length) return '';
    return `<div class="maq-tef-bloco"><b>TEF</b><p class="sub">Nenhum fornecedor de maquininha ativo. Ligue a ConnectTEF (ou outro) em Quem recebe (TEF).</p></div>`;
  }
  const id = jsArg(m.id), kid = jsArg(s.forn.id);
  const ligar = s.porQr || (s.t && s.k && s.forn.id!==s.k.id) ? `recebimentosAtivar(${id},${kid})` : `recebimentosInformarCodigo(${id},${kid})`;
  const trocar = s.porQr ? `recebimentosAtivar(${id},${kid})` : `recebimentosInformarCodigo(${id},${kid})`;
  const acoes = s.t
    ? `<button type="button" class="op-btn" data-rec-trocar="${h(m.id)}" onclick="${trocar}">Trocar código</button><button type="button" class="op-btn" data-rec-desativar="${h(m.id)}" onclick="closeModal();recebimentosDesativarMaq(${id},${kid})">Desligar</button>`
    : (s.porQr ? `<button type="button" class="op-btn primary" data-rec-ativar="${h(m.id)}" onclick="${ligar}">Ativar pela maquininha</button>`
               : `<button type="button" class="op-btn primary" data-rec-informar="${h(m.id)}" onclick="${ligar}">Informar código</button>`);
  const sit = s.t ? `<span class="tag tag-green">Ligada</span> pela <b>${h(s.forn.apelido)}</b> · código ${h(s.t.codigo)}` : `<span class="tag tag-gray">Sem TEF</span> ${s.porQr?'Na maquininha, abra o app <b>Connect TEF</b> e toque em <b>Vincular PDV</b>.':'Informe o código da maquininha no fornecedor.'}`;
  return `<div class="maq-tef-bloco"><b>TEF</b><div class="maq-tef-linha"><span>${sit}</span><span class="rec-acoes">${acoes}</span></div></div>`;
}

// 04/12 (pedido do dono): "no TEF das maquininhas não consigo trocar o nome delas" — o nome vinha só do cadastro
// em Financeiro › Maquininhas. Renomear direto aqui grava no mesmo cadastro (o pagamento guarda o nome, então
// relatório velho continua com o nome antigo). 11/12: o nome agora se troca no Editar; isto fica para quem chama.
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
  const linhas = E.conectores.map(k=>{
    const caps = (k.capacidades||[]).map(c=>REC_CAPACIDADES[c]||c).join(', ');
    const pausado = k.situacao==='pausado', kid = jsArg(k.id);
    const sit = pausado ? '<span class="tag tag-amber">Pausado</span>' : '<span class="tag tag-green">Ativo</span>';
    const senha = k.segredos_em ? 'Senha de '+recebimentosDataBR(k.segredos_em) : 'Sem senha';
    const nome = recebimentosNomeFornecedor(k.fornecedor);
    return `<tr data-id="${h(k.id)}" ondblclick="recebimentosAbrir(${kid})"><td data-l="Fornecedor"><b>${h(k.apelido)}</b>${nome && nome!==k.apelido?` <span class="sub">· ${h(nome)}</span>`:''}</td>${listaCel('Atende', h(caps))}${listaCel('Ambiente', k.ambiente==='producao'?'Produção':'Teste')}${listaCel('Senha', h(senha))}${listaCel('Situação', sit)}<td class="lista-acoes"><button type="button" class="lista-btn" onclick="event.stopPropagation();recebimentosTestar(${kid})">Testar</button><button type="button" class="lista-btn" onclick="event.stopPropagation();recebimentosPausar(${kid})">${pausado?'Ligar':'Pausar'}</button><button type="button" class="lista-btn" onclick="event.stopPropagation();recebimentosAbrir(${kid})">Editar</button></td></tr>`;
  }).join('');
  const corpo = E.conectores.length
    ? `<div class="op-grid cel-cartoes tef-grade"><table id="recFornGrade"><thead><tr><th>Fornecedor</th><th>Atende</th><th>Ambiente</th><th>Senha</th><th>Situação</th><th></th></tr></thead><tbody>${linhas}</tbody></table></div>`
    : '<p class="hub-vazio">Nenhum fornecedor cadastrado. Enquanto não houver, o caixa, o garçom e o fiado funcionam como hoje.</p>';
  return tefBloco('Quem recebe (TEF)', 'A empresa que liga as maquininhas ao sistema, o Pix do banco ou o link de cartão.', `<button type="button" class="op-btn" id="recNovoForn" onclick="recebimentosAbrir('novo')"><span class="b-ic" aria-hidden="true">${ICN.plus}</span> Novo fornecedor</button>`, corpo, 'tefFornecedores');
}
function recebimentosMarcar(id){ recebimentosSelecionado = id; recebimentosDesenhar(); }

// Ajustes: cobrar pelo caixa, avisos e, só quando mais de um fornecedor ativo atende o mesmo uso, qual atende cada uso.
function recebimentosAjustesHtml(){
  const E = recebimentosEstado;
  const disputa = Object.keys(REC_CAPACIDADES).some(uso=>E.conectores.filter(k=>k.situacao==='ativo' && (k.capacidades||[]).includes(uso)).length>1);
  const usos = !disputa ? '' : `<div class="tef-ajuste tef-ajuste-largo"><b>Qual atende cada uso</b><p class="sub">Mais de um fornecedor atende a mesma coisa: escolha qual o sistema usa. Em Automático, vale o primeiro cadastrado.</p><div class="grid3 rec-usos-grade">${Object.keys(REC_CAPACIDADES).map(uso=>{
    const ops = E.conectores.filter(k=>k.situacao==='ativo' && (k.capacidades||[]).includes(uso));
    const atual = E.usos[uso]||'';
    const opcoes = `<option value="">${ops.length ? 'Automático ('+h(ops[0].apelido)+')' : 'Nenhum'}</option>`+ops.map(k=>`<option value="${h(k.id)}" ${atual===k.id?'selected':''}>${h(k.apelido)}</option>`).join('');
    return `<div class="field"><label for="recUso-${uso}">${h(REC_CAPACIDADES[uso])}</label><select id="recUso-${uso}" onchange="recebimentosUso(${jsArg(uso)}, this.value)" ${ops.length?'':'disabled'}>${opcoes}</select></div>`;
  }).join('')}</div></div>`;
  const caixa = `<div class="tef-ajuste"><div><b>Cobrar na maquininha pelo caixa</b><p class="sub">Ligado: o valor, a forma e as parcelas vão sozinhos para a maquininha com TEF, e o pagamento só entra quando ela aprovar. Desligado: o caixa digita na maquininha.</p></div><label class="tef-check"><input type="checkbox" id="recMaqCaixa" ${maquininhaNoCaixa()?'checked':''} onchange="recebimentosMaqCaixa(this.checked)"> <span>${maquininhaNoCaixa()?'Ligado':'Desligado'}</span></label></div>`;
  const avisos = `<div class="tef-ajuste tef-ajuste-col"><label for="recAvisoFone"><b>WhatsApp do administrador para avisos</b></label><div class="tef-aviso-linha"><input id="recAvisoFone" type="tel" inputmode="tel" maxlength="20" placeholder="(44) 99999-0000" value="${h(E.avisoFone)}"><button type="button" class="op-btn primary" id="recAvisoSalvar" onclick="recebimentosAvisoSalvar()">Salvar</button></div><p class="sub">Só o que precisa de conferência e as devoluções. Vazio desliga.</p></div>`;
  return tefBloco('Ajustes', 'Valem para todo o estabelecimento.', '', `<div class="tef-ajustes">${caixa}${avisos}${usos}</div>`, 'tefAjustes');
}

function recebimentosFormHtml(){
  const E = recebimentosEstado;
  const novo = recebimentosSecao==='novo';
  const k = novo ? null : E.conectores.find(x=>x.id===recebimentosSecao);
  const trilha = (titulo)=>`<div class="hub-trilha"><button type="button" class="cc-voltar" onclick="recebimentosIrAba('forn')">${ICN.chevLeft}TEF</button><h2>${h(titulo)}</h2></div>`;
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
