/* ============ RECEBIMENTOS INTEGRADOS (CONFIGURAÇÃO) ============
   03/12 (t-rec, etapa 1; desenho aprovado pelo dono: docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md).
   Configurações › Integrações › Recebimentos: o administrador cadastra QUALQUER fornecedor que receba pelo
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
function recebimentosAtivo(uso){
  const id = recebimentosEstado.usos[uso];
  const k = id && recebimentosEstado.conectores.find(c=>c.id===id && c.situacao==='ativo');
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

function renderRecebimentos(){
  const el = document.getElementById('view-recebimentos'); if(!el) return;
  if(!hasPerm('config-sistema') || !isAdminUser()){ el.innerHTML = recebimentosCasca('<p class="hub-vazio">Só o administrador cadastra recebimentos.</p>'); return; }
  if(!(typeof isCloudMode==='function' && isCloudMode() && supabaseClient)){ el.innerHTML = recebimentosCasca('<p class="hub-vazio">Os recebimentos integrados só funcionam com o sistema conectado à nuvem.</p>'); return; }
  // Quem está digitando não perde o que escreveu por causa de um renderAll de fundo.
  const foco = document.activeElement;
  if(recebimentosEstado.carregado && foco && el.contains(foco) && /^(INPUT|SELECT|TEXTAREA)$/.test(foco.tagName)) return;
  if(!recebimentosEstado.carregado && !recebimentosEstado.carregando && !recebimentosEstado.erro){
    recebimentosCarregar().then(()=>{ if(activeView==='recebimentos') recebimentosDesenhar(); });
  }
  recebimentosDesenhar();
}
function recebimentosCasca(corpo){
  // A janela já tem o título "Recebimentos" no cabeçalho; aqui só o corpo.
  return `<div class="hub rec-page">${corpo}</div>`;
}
function recebimentosAbrir(secao){
  recebimentosSecao = secao||''; recebimentosEstado.msg = '';
  if(recebimentosSecao && recebimentosEstado.fornecedores===null){
    recebimentosCarregarFornecedores().then(()=>{ if(activeView==='recebimentos') recebimentosDesenhar(); });
  }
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

function recebimentosDesenhar(){
  const el = document.getElementById('view-recebimentos'); if(!el) return;
  const E = recebimentosEstado;
  if(E.erro){ el.innerHTML = recebimentosCasca(`<p class="hub-vazio">${h(E.erro)}</p><button type="button" class="btn btn-primary hub-acao" onclick="recebimentosEstado.erro='';renderRecebimentos()">Tentar de novo</button>`); return; }
  if(!E.carregado){ el.innerHTML = recebimentosCasca('<p class="hub-vazio">Carregando…</p>'); return; }
  el.innerHTML = recebimentosCasca(recebimentosSecao ? recebimentosFormHtml() : recebimentosListaHtml());
}

function recebimentosListaHtml(){
  const E = recebimentosEstado;
  const itens = E.conectores.map(k=>{
    const caps = (k.capacidades||[]).map(c=>REC_CAPACIDADES[c]||c).join(', ');
    const amb = k.ambiente==='producao' ? 'Produção' : 'Teste';
    const senha = k.segredos_em ? ' · Senha configurada em '+recebimentosDataBR(k.segredos_em) : ' · Sem senha';
    const selo = k.situacao==='pausado' ? ' <span class="rec-selo is-pausado">Pausado</span>' : '';
    return `<button type="button" class="cc-item" onclick="recebimentosAbrir(${jsArg(k.id)})"><span class="ic">${ICN.plug}</span><span class="tx"><span class="t">${h(k.apelido)}${selo}</span><span class="d">${h(recebimentosNomeFornecedor(k.fornecedor))} · ${h(caps)} · ${amb}${h(senha)}</span></span><span class="go">${ICN.chevRight}</span></button>`;
  }).join('');
  const vazio = E.conectores.length ? '' : '<p class="hub-vazio">Nenhum recebimento cadastrado. Enquanto não houver, o caixa, o garçom e o fiado funcionam como hoje.</p>';
  const usos = Object.keys(REC_CAPACIDADES).map(uso=>{
    const ops = E.conectores.filter(k=>k.situacao==='ativo' && (k.capacidades||[]).includes(uso));
    const atual = E.usos[uso]||'';
    const opcoes = `<option value="">Nenhum</option>`+ops.map(k=>`<option value="${h(k.id)}" ${atual===k.id?'selected':''}>${h(k.apelido)}</option>`).join('');
    return `<div class="field"><label for="recUso-${uso}">${h(REC_CAPACIDADES[uso])}</label><select id="recUso-${uso}" onchange="recebimentosUso(${jsArg(uso)}, this.value)" ${ops.length?'':'disabled'}>${opcoes}</select></div>`;
  }).join('');
  return `<p class="sub rec-intro">Cadastre aqui quem recebe pelo estabelecimento: a TEF house da maquininha, o Pix do banco ou o link de cartão. Pode cadastrar mais de um e trocar quando quiser.</p>
    ${vazio}
    <div class="cc-lista">${itens}<button type="button" class="cc-item" onclick="recebimentosAbrir('novo')"><span class="ic">${ICN.plus}</span><span class="tx"><span class="t">Adicionar recebimento</span><span class="d">Escolher o fornecedor e informar os dados da conta.</span></span><span class="go">${ICN.chevRight}</span></button></div>
    ${E.conectores.length?`<section class="cc-grupo rec-usos"><h2>Qual atende cada uso</h2><div class="hub-form">${usos}</div></section>`:''}
    <section class="cc-grupo rec-usos" id="recCaixaBloco"><h2>No caixa</h2><div class="hub-form"><label class="kh-ligar"><input type="checkbox" id="recMaqCaixa" ${maquininhaNoCaixa()?'checked':''} onchange="recebimentosMaqCaixa(this.checked)"> <span><b>Cobrar na maquininha pelo caixa</b><small class="sub">Ligado: no pagamento do caixa, a forma de maquininha com código ativado manda o valor, a forma e as parcelas para a maquininha, e a parte só entra quando ela aprovar. Desligado: o caixa digita na maquininha como antes.</small></span></label></div></section>
    ${E.conectores.length?`<section class="cc-grupo rec-usos"><h2>Avisos</h2><div class="hub-form"><div class="field"><label for="recAvisoFone">WhatsApp do administrador para avisos</label><input id="recAvisoFone" type="tel" inputmode="tel" maxlength="20" placeholder="(44) 99999-0000" value="${h(E.avisoFone)}"><p class="sub">Recebe só o que precisa de conferência (valor diferente, pago depois de encerrar) e as devoluções. Vazio desliga. Sai pelo WhatsApp do Commandah.</p></div><button type="button" class="btn btn-primary hub-acao" id="recAvisoSalvar" onclick="recebimentosAvisoSalvar()">Salvar aviso</button></div></section>`:''}
    <p id="recMsg" class="rec-msg ${E.msgOk?'is-ok':'is-erro'}" role="status">${h(E.msg)}</p>`;
}

function recebimentosFormHtml(){
  const E = recebimentosEstado;
  const novo = recebimentosSecao==='novo';
  const k = novo ? null : E.conectores.find(x=>x.id===recebimentosSecao);
  const trilha = (titulo)=>`<div class="hub-trilha"><button type="button" class="cc-voltar" onclick="recebimentosAbrir('')">${ICN.chevLeft}Recebimentos</button><h2>${h(titulo)}</h2></div>`;
  if(!novo && !k) return trilha('Recebimento')+'<div class="hub-corpo"><p class="hub-vazio">Este recebimento não existe mais.</p></div>';
  if(E.fornecedores===null) return trilha(novo?'Novo recebimento':k.apelido)+'<div class="hub-corpo"><p class="hub-vazio">Carregando…</p></div>';
  if(novo && !E.fornecedores.length) return trilha('Novo recebimento')+'<div class="hub-corpo"><p class="hub-vazio">Nenhum fornecedor disponível ainda. Fale com o suporte do Commandah.</p></div>';

  const fid = novo ? (E.rascunhoFornecedor || '') : k.fornecedor;
  const f = E.fornecedores.find(x=>x.id===fid) || null;
  const escolha = novo ? `<div class="field"><label for="recFornecedor">Fornecedor</label><select id="recFornecedor" onchange="recebimentosEscolherFornecedor(this.value)"><option value="">Escolha…</option>${E.fornecedores.map(x=>`<option value="${h(x.id)}" ${fid===x.id?'selected':''}>${h(x.nome)}</option>`).join('')}</select></div>`
    : `<p class="sub">Fornecedor: <b>${h(f?f.nome:fid)}</b>${f?'':' (não está mais disponível no servidor)'}</p>`;
  if(!f) return trilha(novo?'Novo recebimento':k.apelido)+`<div class="hub-corpo"><div class="hub-form">${escolha}</div><p id="recMsg" class="rec-msg ${E.msgOk?'is-ok':'is-erro'}" role="status">${h(E.msg)}</p></div>`;

  const capsAtuais = k ? (k.capacidades||[]) : f.capacidades;
  const caps = f.capacidades.map(c=>`<label class="rec-cap"><input type="checkbox" data-rec-cap="${h(c)}" ${capsAtuais.includes(c)?'checked':''} onchange="recebimentosCapsMudou()"> ${h(REC_CAPACIDADES[c]||c)}</label>`).join('');
  const publicos = (k && k.dados_publicos) || {};
  const campos = (f.campos||[]).map(c=>{
    const id = 'recCampo-'+c.nome;
    if(c.segredo){
      const ph = (k && k.segredos_em) ? 'Configurada em '+recebimentosDataBR(k.segredos_em)+' — deixe em branco para manter' : (c.obrigatorio?'Obrigatório':'Opcional');
      return `<div class="field"><label for="${h(id)}">${h(c.rotulo)}</label><input id="${h(id)}" type="password" autocomplete="off" data-rec-campo="${h(c.nome)}" data-rec-segredo="1" maxlength="2000" placeholder="${h(ph)}"></div>`;
    }
    return `<div class="field"><label for="${h(id)}">${h(c.rotulo)}</label><input id="${h(id)}" type="text" autocomplete="off" data-rec-campo="${h(c.nome)}" maxlength="2000" value="${h(publicos[c.nome]||'')}" placeholder="${c.obrigatorio?'Obrigatório':'Opcional'}"></div>`;
  }).join('');
  const maqs = (state.maquininhas||[]).filter(m=>m && m.ativa!==false);
  const terminais = f.terminal ? `<section class="rec-terminais" id="recTerminais" ${capsAtuais.includes('maquininha')?'':'hidden'}><h3 class="rec-sub">${h(f.terminal.rotulo)} de cada maquininha</h3>${maqs.length ? maqs.map(m=>{
      const t = k && E.terminais.find(x=>x.maquininha_id===m.id && x.conector_id===k.id);
      // t-ctef-ativar: fornecedor que ativa por QR (ConnectTEF) ganha "Ativar pela maquininha" (já salvo, com Maquininha marcada).
      const ativar = (f.terminal.ativarPorQr && k) ? `<button type="button" class="btn rec-ativar" onclick="recebimentosAtivar(${jsArg(m.id)})">Ativar pela maquininha</button>` : '';
      return `<div class="field"><label for="recTerm-${h(m.id)}">${h(m.nome||m.id)}</label><div class="rec-term-linha"><input id="recTerm-${h(m.id)}" type="text" autocomplete="off" maxlength="80" data-rec-terminal="${h(m.id)}" value="${h(t?t.codigo:'')}" placeholder="Em branco: não integrada">${ativar}</div></div>`;
    }).join('') : '<p class="sub">Nenhuma maquininha cadastrada em Financeiro › Maquininhas.</p>'}</section>` : '';
  const amb = k ? k.ambiente : 'teste';
  const botoes = `<div class="rec-botoes"><button type="button" class="btn btn-primary hub-acao" id="recSalvar" onclick="recebimentosSalvar()">Salvar</button>${k?`<button type="button" class="btn hub-acao" id="recTestar" onclick="recebimentosTestar()">Testar conexão</button><button type="button" class="btn hub-acao" id="recPausar" onclick="recebimentosPausar()">${k.situacao==='pausado'?'Reativar':'Pausar'}</button>`:''}</div>`;
  return trilha(novo?'Novo recebimento':k.apelido)+`<div class="hub-corpo"><div class="hub-form">
      ${escolha}
      <div class="field"><label for="recApelido">Apelido</label><input id="recApelido" type="text" maxlength="60" value="${h(k?k.apelido:'')}" placeholder="Ex.: Maquininha do balcão"></div>
      <div class="field"><label for="recAmbiente">Ambiente</label><select id="recAmbiente"><option value="teste" ${amb==='teste'?'selected':''}>Teste</option><option value="producao" ${amb==='producao'?'selected':''}>Produção</option></select></div>
      <fieldset class="rec-caps"><legend>Atende</legend>${caps}</fieldset>
      ${campos}
      ${terminais}
      ${botoes}
      <p id="recMsg" class="rec-msg ${E.msgOk?'is-ok':'is-erro'}" role="status">${h(E.msg)}</p>
    </div></div>`;
}
function recebimentosEscolherFornecedor(id){ recebimentosEstado.rascunhoFornecedor = id; recebimentosEstado.msg = ''; recebimentosDesenhar(); }
function recebimentosCapsMudou(){
  const t = document.getElementById('recTerminais');
  const maq = document.querySelector('[data-rec-cap="maquininha"]');
  if(t) t.hidden = !(maq && maq.checked);
}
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
  if(capacidades.includes('maquininha')){
    const terms = [...document.querySelectorAll('#view-recebimentos [data-rec-terminal]')].map(i=>({ maquininhaId:i.dataset.recTerminal, codigo:i.value.trim() }));
    // Só manda o que muda: código novo, trocado ou apagado (apagar libera a maquininha).
    conector.terminais = terms.filter(t=>{ const a = k && E.terminais.find(x=>x.maquininha_id===t.maquininhaId && x.conector_id===k.id); return a ? a.codigo!==t.codigo : !!t.codigo; });
  }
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
  if(novo) recebimentosSecao = '';
  recebimentosDesenhar();
  recebimentosMensagem(novo ? 'Recebimento cadastrado.' : 'Alterações salvas.', true);
  toast(novo ? 'Recebimento cadastrado.' : 'Alterações salvas.');
});
const recebimentosTestar = singleFlight('recebimentos-testar', async function(){
  recebimentosMensagem('Testando…', true);
  const r = await recebimentosChamar({ acao:'testar', id:recebimentosSecao });
  if(r.falha){ recebimentosMensagem(r.falha, false); return; }
  recebimentosMensagem(r.ok ? 'Conexão ok.' : 'Não conectou: '+(r.motivo||'sem resposta do fornecedor.'), !!r.ok);
});
const recebimentosPausar = singleFlight('recebimentos-pausar', async function(){
  const k = recebimentosEstado.conectores.find(x=>x.id===recebimentosSecao); if(!k) return;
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
const recebimentosAtivar = singleFlight('recebimentos-ativar', async function(maquininhaId){
  if(!requirePerm('config-sistema')) return;
  const k = recebimentosEstado.conectores.find(x=>x.id===recebimentosSecao); if(!k) return;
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

