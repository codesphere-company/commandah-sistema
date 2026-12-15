/* ============ DELIVERY: CONFIGURAR ============
   Delivery fase 1, etapa 4 (15/12/2026): Apps › Delivery › Configurar, no visual A escolhido pelo dono
   (janela com seções: https://claude.ai/artifact/4hHJwWhkGmpUJbStm1W9jy). Plataformas (conectar, desligar),
   Aceite (automático ou manual com rede de segurança), Impressão e som, Itens do app (ligar a produto).
   O front só lê as tabelas delivery_*: grava pelas RPCs delivery_config_salvar, delivery_loja_ligar,
   delivery_vincular e delivery_desvincular, e conecta loja pela Edge Function "delivery" (rota conectar).
   Plano: docs/superpowers/plans/2026-12-15-delivery-fase1-etapa4.md. Regra pura dlvItensDoApp testada (t248). */
let dlvCfg = null; // { secao, lojas, config, vinculos, pedidos, verLigados }

const DLV_CFG_SECOES = [
  ['plat',   'Plataformas',     'iFood, 99Food, Keeta'],
  ['aceite', 'Aceite',          'Automático ou manual'],
  ['imp',    'Impressão e som', 'Impressora, vias, som'],
  ['itens',  'Itens do app',    'Ligar a produtos']
];
const DLV_REDES = [[180,'3 minutos (rede de segurança)'],[60,'1 minuto'],[120,'2 minutos'],[240,'4 minutos'],[0,'Nunca (o app cancela em 8 min)']];

// Itens que chegaram dos apps (pedidos dos últimos 30 dias), um por plataforma e código. Separa os já ligados
// (delivery_vinculos) dos sem produto; para estes, sugere o produto de Código PDV igual ou de nome igual.
function dlvItensDoApp(pedidos, vinculos, produtos){
  const norm = t => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const ativos = (produtos || []).filter(x => x && x.active !== false);
  const vinc = {};
  (vinculos || []).forEach(v => { if(v) vinc[v.plataforma + '|' + v.ext_codigo] = v; });
  const vistos = {}, semProduto = [], ligados = [];
  (pedidos || []).forEach(p => (p.itens || []).forEach(i => {
    if(!i || !i.ext_codigo) return;
    const k = p.plataforma + '|' + i.ext_codigo;
    if(vistos[k]) return;
    vistos[k] = 1;
    const item = { plataforma:p.plataforma, ext_codigo:String(i.ext_codigo), nome:String(i.nome || ''), preco:Number(i.preco) || 0 };
    const v = vinc[k];
    if(v){ const pr = ativos.find(x => x.id === v.product_id); ligados.push({ ...item, vinculoId:v.id, produto:pr ? pr.name : 'Produto apagado' }); return; }
    const sug = ativos.find(x => String(x.pdvCode || '') === item.ext_codigo) || ativos.find(x => norm(x.name) === norm(item.nome));
    semProduto.push({ ...item, sugestao:sug ? sug.id : '' });
  }));
  // Vínculo de item que não apareceu nos últimos 30 dias continua listado (dá para desligar).
  (vinculos || []).forEach(v => {
    if(!v || vistos[v.plataforma + '|' + v.ext_codigo]) return;
    const pr = ativos.find(x => x.id === v.product_id);
    ligados.push({ plataforma:v.plataforma, ext_codigo:String(v.ext_codigo), nome:String(v.ext_codigo).replace(/^nome:/, ''), preco:0, vinculoId:v.id, produto:pr ? pr.name : 'Produto apagado' });
  });
  const ordem = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
  return { semProduto:semProduto.sort(ordem), ligados:ligados.sort(ordem) };
}

async function dlvConfigCarregar(){
  const desde = new Date(Date.now() - 30 * 86400000).toISOString();
  const [l, c, v, p] = await Promise.all([
    supabaseClient.from('delivery_lojas').select('id,plataforma,merchant_id,nome,ligado,conectado_em').order('conectado_em'),
    supabaseClient.from('delivery_config').select('aceite,rede_seg,impressora,vias,som,sem_vinculo').limit(1),
    supabaseClient.from('delivery_vinculos').select('id,plataforma,ext_codigo,product_id'),
    supabaseClient.from('delivery_pedidos').select('plataforma,itens').gte('criado_em', desde).order('criado_em', { ascending:false }).limit(500)
  ]);
  const erro = l.error || c.error || v.error || p.error;
  if(erro) throw erro;
  return { lojas:l.data || [], config:(c.data && c.data[0]) || null, vinculos:v.data || [], pedidos:p.data || [] };
}

async function dlvConfigAbrir(secao){
  const el = document.getElementById('view-delivery'); if(!el) return;
  try {
    dlvCfg = { secao:secao || 'plat', verLigados:false, ...(await dlvConfigCarregar()) };
  } catch(e){
    console.error('[delivery] configurar', e);
    toast('Não deu para abrir a configuração agora. Confira a internet e tente de novo.');
    return;
  }
  dlvConfigDesenhar();
}

function dlvConfigFechar(){
  dlvCfg = null;
  if(dlvDados) dlvDesenhar(); // volta na hora para a fila; renderDelivery relê do banco
  renderDelivery();
}

function dlvConfigSecao(id){
  if(!dlvCfg) return;
  dlvCfg.secao = id;
  document.querySelectorAll('#view-delivery [data-dlv-secao]').forEach(b => b.classList.toggle('active', b.dataset.dlvSecao === id));
  document.querySelectorAll('#view-delivery [data-dlv-pane]').forEach(p => p.classList.toggle('active', p.dataset.dlvPane === id));
}

function dlvCfgPlataformasHtml(adm){
  const lojas = dlvCfg.lojas || [];
  const dt = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' }); };
  const linhas = lojas.map(l => `<div class="dlv-cfg-linha">${dlvPlatHtml(l.plataforma)}<div class="dlv-cfg-txt"><b>${h(l.nome || 'Loja ' + (DLV_PLATAFORMAS[l.plataforma] || l.plataforma))}</b><p class="ag-t2">${l.ligado ? 'Ligado desde ' + h(dt(l.conectado_em)) + ' · pedidos chegando' : 'Desligado · os pedidos não chegam'}</p></div>
    <span class="dlv-pill ${l.ligado ? 'dlv-pill--ok' : 'dlv-pill--neutro'}">${l.ligado ? 'Ligado' : 'Desligado'}</span>
    ${adm ? `<button class="ag-bt" onclick="dlvLojaLigar(${jsArg(l.id)},${l.ligado ? 'false' : 'true'})">${l.ligado ? 'Desligar' : 'Ligar'}</button>` : ''}</div>`).join('');
  const temIfood = lojas.some(l => l.plataforma === 'ifood');
  const conectar = temIfood ? '' : `<div class="dlv-cfg-linha dlv-cfg-conectar">${dlvPlatHtml('ifood')}<div class="dlv-cfg-txt"><b>Conectar a loja do iFood</b><p class="ag-t2">No Portal do Parceiro do iFood, autorize o Commandah e copie o ID da loja.</p>
    ${adm ? `<div class="dlv-cfg-form"><div class="field"><label for="dlvMerchant">ID da loja no iFood</label><input id="dlvMerchant" autocomplete="off" spellcheck="false" placeholder="00000000-0000-0000-0000-000000000000"></div><button class="ag-bt ag-prim" onclick="dlvConectar()">Conectar</button></div>` : '<p class="ag-t2">Só o administrador conecta.</p>'}</div></div>`;
  const breve = ['99food','keeta'].map(pl => `<div class="dlv-cfg-linha">${dlvPlatHtml(pl)}<div class="dlv-cfg-txt"><b>Não ligado</b><p class="ag-t2">Chega numa próxima atualização</p></div><span class="dlv-pill dlv-pill--neutro">Em breve</span></div>`).join('');
  return `<h3>Plataformas</h3><p class="ag-t2">Ligue a loja de cada aplicativo. Os pedidos dos ligados caem na fila.</p>${linhas}${conectar}${breve}
    <p class="dlv-cfg-nota">Desligue o aceite e a impressão no gestor de pedidos do iFood, para o pedido não sair em dobro.</p>`;
}

function dlvCfgAceiteHtml(cfg){
  const manual = cfg.aceite === 'manual';
  return `<h3>Aceite dos pedidos</h3>
    <label class="dlv-cfg-linha dlv-cfg-opc"><input type="radio" name="dlvAceite" value="auto" ${manual ? '' : 'checked'}><span class="dlv-cfg-txt"><b>Automático</b> <span class="dlv-pill dlv-pill--ok">recomendado</span><span class="ag-t2 dlv-cfg-bloco">O pedido é aceito na hora, vai para a cozinha e sai na impressora.</span></span></label>
    <label class="dlv-cfg-linha dlv-cfg-opc"><input type="radio" name="dlvAceite" value="manual" ${manual ? 'checked' : ''}><span class="dlv-cfg-txt"><b>Manual</b><span class="ag-t2 dlv-cfg-bloco">Alguém toca em Aceitar. Se ninguém tocar, aceita sozinho depois de:</span>
      <select id="dlvRede" aria-label="Aceitar sozinho depois de">${DLV_REDES.map(([v, t]) => `<option value="${v}" ${Number(cfg.rede_seg) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></span></label>
    <p class="dlv-cfg-nota">Só aceita sozinho com o Commandah aberto em algum computador ou celular da loja.</p>`;
}

function dlvCfgImpressaoHtml(cfg){
  const imps = [...new Set((state.impressoras || []).map(x => x && x.nome).filter(Boolean))];
  if(cfg.impressora && !imps.includes(cfg.impressora)) imps.push(cfg.impressora);
  return `<h3>Impressão e som</h3>
    <div class="dlv-cfg-grade"><div class="field"><label for="dlvImpressora">Impressora do pedido</label><select id="dlvImpressora"><option value="">A da estação de cada item (como no garçom)</option>${imps.map(n => `<option value="${h(n)}" ${cfg.impressora === n ? 'selected' : ''}>${h(n)}</option>`).join('')}</select></div>
      <div class="field"><label for="dlvVias">Vias</label><select id="dlvVias">${[1,2,3].map(n => `<option value="${n}" ${Number(cfg.vias) === n ? 'selected' : ''}>${n} via${n > 1 ? 's' : ''}</option>`).join('')}</select></div></div>
    <label class="dlv-cfg-linha dlv-cfg-opc"><span class="dlv-cfg-txt"><b>Som de pedido novo</b><span class="ag-t2 dlv-cfg-bloco">Toca enquanto houver pedido aguardando aceite (aceite manual).</span></span><input type="checkbox" id="dlvSom" ${cfg.som === false ? '' : 'checked'}></label>
    <div><button class="ag-bt" onclick="dlvImprimirTeste()">Imprimir um pedido de teste</button></div>`;
}

function dlvCfgItensHtml(cfg){
  const { semProduto, ligados } = dlvItensDoApp(dlvCfg.pedidos, dlvCfg.vinculos, state.products);
  const prods = (state.products || []).filter(x => x && x.active !== false).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
  const opcoes = sel => `<option value="">Escolher produto…</option>${prods.map(x => `<option value="${h(x.id)}" ${x.id === sel ? 'selected' : ''}>${h(x.name || '')}</option>`).join('')}`;
  const linhaSem = (it, n) => `<div class="dlv-cfg-item"><span class="dlv-cfg-txt">${dlvPlatHtml(it.plataforma)} <b>${h(it.nome)}</b><span class="ag-t2 dlv-cfg-bloco">${it.preco ? h(fmt(it.preco)) : ''}</span></span>
    <select id="dlvProd${n}" aria-label="Produto para ${h(it.nome)}">${opcoes(it.sugestao)}</select>
    <button class="ag-bt ag-prim" onclick="dlvVincular(${jsArg(it.plataforma)},${jsArg(it.ext_codigo)},'dlvProd${n}')">Ligar</button></div>`;
  const linhaLig = it => `<div class="dlv-cfg-item"><span class="dlv-cfg-txt">${dlvPlatHtml(it.plataforma)} <b>${h(it.nome)}</b></span><span class="ag-t2">${h(it.produto)}</span>
    <button class="ag-bt" onclick="dlvDesvincular(${jsArg(it.vinculoId)})">Desligar</button></div>`;
  return `<h3>Itens do app</h3><p class="ag-t2">Ligue cada item do aplicativo a um produto do sistema: o estoque baixa e a ficha sai na estação certa.</p>
    <div class="dlv-cfg-linha"><span class="dlv-cfg-txt"><b>Item sem produto ligado</b><span class="ag-t2 dlv-cfg-bloco">O que fazer quando chega um item assim</span></span>
      <select id="dlvSemVinculo" aria-label="Item sem produto ligado"><option value="aceitar" ${cfg.sem_vinculo === 'segurar' ? '' : 'selected'}>Aceitar mesmo assim</option><option value="segurar" ${cfg.sem_vinculo === 'segurar' ? 'selected' : ''}>Segurar para alguém aceitar</option></select></div>
    <div class="dlv-cfg-lista">
      ${semProduto.length ? `<div class="dlv-cfg-lista-cab dlv-cfg-lista-cab--alerta">${semProduto.length} ite${semProduto.length > 1 ? 'ns' : 'm'} sem produto</div>${semProduto.map(linhaSem).join('')}` : '<div class="dlv-cfg-lista-cab">Nenhum item sem produto nos pedidos dos últimos 30 dias.</div>'}
      <div class="dlv-cfg-lista-pe">${ligados.length} ite${ligados.length === 1 ? 'm' : 'ns'} já ligado${ligados.length === 1 ? '' : 's'}${ligados.length ? ` · <button class="dlv-cfg-link" onclick="dlvVerLigados()">${dlvCfg.verLigados ? 'esconder' : 'ver e desligar'}</button>` : ''}</div>
      ${dlvCfg.verLigados ? ligados.map(linhaLig).join('') : ''}
    </div>`;
}

function dlvConfigDesenhar(){
  const el = document.getElementById('view-delivery'); if(!el || !dlvCfg) return;
  const adm = isAdminUser();
  const cfg = dlvCfg.config || { aceite:'auto', rede_seg:180, impressora:null, vias:1, som:true, sem_vinculo:'aceitar' };
  const nav = DLV_CFG_SECOES.map(([id, nome, desc]) => `<button class="${dlvCfg.secao === id ? 'active' : ''}" data-dlv-secao="${id}" onclick="dlvConfigSecao(${jsArg(id)})"><span class="dlv-cfg-nav"><span>${nome}</span><small>${desc}</small></span></button>`).join('');
  const pane = (id, html) => `<section class="settings-pane dlv-cfg-pane${dlvCfg.secao === id ? ' active' : ''}" data-dlv-pane="${id}">${html}</section>`;
  el.innerHTML = `<div class="workspace-gray"><section class="settings-window dlv-cfg"><header class="op-titlebar">Configurar o Delivery</header>
    <div class="settings-layout"><nav class="settings-nav">${nav}</nav><div class="settings-content">
      ${pane('plat', dlvCfgPlataformasHtml(adm))}${pane('aceite', dlvCfgAceiteHtml(cfg))}${pane('imp', dlvCfgImpressaoHtml(cfg))}${pane('itens', dlvCfgItensHtml(cfg))}
      ${adm ? '' : '<p class="dlv-cfg-nota">Só o administrador muda o aceite, a impressão e as plataformas. Ligar itens a produtos o caixa também pode.</p>'}
    </div></div>
    <div class="dlv-cfg-rodape"><button class="op-btn" onclick="dlvConfigFechar()">Voltar</button>${adm ? '<button class="op-btn primary" onclick="dlvConfigSalvar()">Salvar</button>' : ''}</div></section></div>`;
}

// Erro de RPC/rede numa frase para quem opera.
function dlvCfgErro(e){
  return /Failed to fetch|NetworkError/i.test((e && e.message) || '') ? 'Sem conexão com o servidor. Confira a internet.' : 'Não deu para gravar agora. Tente de novo.';
}

async function dlvConfigRecarregar(){
  try { Object.assign(dlvCfg, await dlvConfigCarregar()); } catch(e){ console.error('[delivery] configurar', e); }
  dlvConfigDesenhar();
}

function dlvConfigSalvar(){
  if(!dlvConfigSalvar._f) dlvConfigSalvar._f = singleFlight('dlvCfg', async function(){
    if(!dlvCfg) return;
    const v = id => { const x = document.getElementById(id); return x ? x.value : ''; };
    const aceite = (document.querySelector('#view-delivery input[name="dlvAceite"]:checked') || {}).value || 'auto';
    const som = document.getElementById('dlvSom');
    const novo = { p_aceite:aceite, p_rede_seg:Number(v('dlvRede')) || 0, p_impressora:v('dlvImpressora') || null,
      p_vias:Number(v('dlvVias')) || 1, p_som:!!(som && som.checked), p_sem_vinculo:v('dlvSemVinculo') === 'segurar' ? 'segurar' : 'aceitar' };
    const { data, error } = await supabaseClient.rpc('delivery_config_salvar', novo);
    if(error || data !== true){ toast(error ? dlvCfgErro(error) : 'Só o administrador muda a configuração do Delivery.'); return; }
    logAction('Delivery: configuração salva (aceite ' + aceite + ')');
    toast('Configuração do Delivery salva.');
    dlvConfigFechar();
  });
  return dlvConfigSalvar._f();
}

function dlvConectar(){
  if(!dlvConectar._f) dlvConectar._f = singleFlight('dlvConectar', async function(){
    const campo = document.getElementById('dlvMerchant');
    const mid = campo ? campo.value.trim() : '';
    if(!mid){ toast('Cole o ID da loja do iFood.'); return; }
    let r;
    try {
      const { data, error } = await supabaseClient.functions.invoke('delivery', { body:{ rota:'conectar', merchantId:mid } });
      if(error){ let j = null; try { j = await error.context.json(); } catch(e2){} r = j || { ok:false }; }
      else r = data || { ok:false };
    } catch(e){ r = { ok:false, erro:'Sem conexão com o servidor. Confira a internet.' }; }
    if(!r.ok){ toast(r.erro || 'Não deu para conectar agora. Tente de novo.'); return; }
    logAction('Delivery: loja do iFood conectada' + (r.nome ? ' (' + r.nome + ')' : ''));
    toast('Loja do iFood conectada' + (r.nome ? ': ' + r.nome : '') + '. Os pedidos começam a chegar.');
    dlvDados = null; // a fila sai da demonstração
    await dlvConfigRecarregar();
  });
  return dlvConectar._f();
}

function dlvLojaLigar(id, ligado){
  if(!dlvLojaLigar._f) dlvLojaLigar._f = singleFlight('dlvLoja', async function(id, ligado){
    if(!ligado && !(await askConfirm({ title:'Desligar a loja?', message:'Os pedidos desta loja param de chegar no Commandah até você ligar de novo.', confirmLabel:'Desligar' }))) return;
    const { data, error } = await supabaseClient.rpc('delivery_loja_ligar', { p_id:id, p_ligado:!!ligado });
    if(error || data !== true){ toast(error ? dlvCfgErro(error) : 'Só o administrador liga e desliga lojas.'); return; }
    logAction('Delivery: loja ' + (ligado ? 'ligada' : 'desligada'));
    dlvDados = null;
    await dlvConfigRecarregar();
  });
  return dlvLojaLigar._f(id, ligado);
}

function dlvVincular(plataforma, ext, selId){
  if(!dlvVincular._f) dlvVincular._f = singleFlight('dlvVinc', async function(plataforma, ext, selId){
    const sel = document.getElementById(selId);
    const pid = sel ? sel.value : '';
    if(!pid){ toast('Escolha o produto.'); return false; }
    const { data, error } = await supabaseClient.rpc('delivery_vincular', { p_plataforma:plataforma, p_ext_codigo:ext, p_product_id:pid });
    if(error || data !== true){ toast(error ? dlvCfgErro(error) : 'Sem permissão para ligar itens.'); return false; }
    const pr = (state.products || []).find(x => x.id === pid);
    logAction('Delivery: item do app ligado a ' + (pr ? pr.name : 'produto'));
    toast('Item ligado' + (pr ? ' a ' + pr.name : '') + '. Vale para os próximos pedidos.');
    if(dlvCfg) await dlvConfigRecarregar();
    return true;
  });
  return dlvVincular._f(plataforma, ext, selId);
}

function dlvDesvincular(id){
  if(!dlvDesvincular._f) dlvDesvincular._f = singleFlight('dlvVinc', async function(id){
    const { data, error } = await supabaseClient.rpc('delivery_desvincular', { p_id:id });
    if(error || data !== true){ toast(error ? dlvCfgErro(error) : 'Sem permissão para desligar itens.'); return; }
    logAction('Delivery: item do app desligado do produto');
    await dlvConfigRecarregar();
  });
  return dlvDesvincular._f(id);
}

function dlvVerLigados(){
  if(!dlvCfg) return;
  dlvCfg.verLigados = !dlvCfg.verLigados;
  const pane = document.querySelector('#view-delivery [data-dlv-pane="itens"]');
  const cfg = dlvCfg.config || {};
  const sel = document.getElementById('dlvSemVinculo'); // mantém a escolha ainda não salva
  if(pane) pane.innerHTML = dlvCfgItensHtml({ ...cfg, sem_vinculo:sel ? sel.value : cfg.sem_vinculo });
}

// Ficha de teste com a impressora e as vias escolhidas na tela (ainda sem salvar).
function dlvImprimirTeste(){
  const v = id => { const x = document.getElementById(id); return x ? x.value : ''; };
  const cfg = { impressora:v('dlvImpressora') || null, vias:Number(v('dlvVias')) || 1 };
  const item = { productId:null, name:'Pedido de teste do Delivery', price:0, qty:1, notes:'', estacao:'cozinha' };
  printNovoPedidoTickets('iFood #TESTE', '', 'Delivery teste', dlvJobsImpressao([item], cfg, state.impressoras), 0);
}

// Pela fila (aviso "sem produto ligado"): liga os itens do pedido sem sair da fila.
function dlvLigarItens(p){
  const sem = dlvSemProduto(p, dlvDados && dlvDados.vinculos, state.products).filter(i => i.ext_codigo);
  if(!sem.length){ toast('Este item não tem código no app e não dá para ligar.'); return; }
  const r = dlvItensDoApp([{ plataforma:p.plataforma, itens:sem }], [], state.products).semProduto;
  const prods = (state.products || []).filter(x => x && x.active !== false).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
  const linhas = r.map((it, n) => `<div class="field"><label for="dlvLig${n}">${h(it.nome)}</label><div class="dlv-cfg-form"><select id="dlvLig${n}"><option value="">Escolher produto…</option>${prods.map(x => `<option value="${h(x.id)}" ${x.id === it.sugestao ? 'selected' : ''}>${h(x.name || '')}</option>`).join('')}</select>
    <button class="ag-bt ag-prim" onclick="dlvLigarDaFila(${jsArg(it.plataforma)},${jsArg(it.ext_codigo)},'dlvLig${n}',this)">Ligar</button></div></div>`).join('');
  openModal('Ligar a um produto', `<p class="sub">Vale para os próximos pedidos: o estoque baixa e a ficha sai na estação do produto. Este pedido já lançado não muda.</p>${linhas}
    <div class="consumer-modal-actions"><button onclick="closeModal()">Fechar</button></div>`);
}
async function dlvLigarDaFila(plataforma, ext, selId, bt){
  if(await dlvVincular(plataforma, ext, selId)){
    if(bt) bt.closest('.field').remove();
    if(!document.querySelector('#modalRoot .modal .field')) closeModal();
    renderDelivery();
  }
}
