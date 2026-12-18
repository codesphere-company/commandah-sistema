/* ============ COBRAR FIADO POR PIX (link) ============ */
// Recebimentos integrados, etapa 2 (03/12/2026, t-rec2). Na Conta Corrente, com um recebimento de Pix ativo
// (Configurações › Recebimentos), quem recebe fiado gera um link de pagamento de 3 dias com o saldo do cliente
// (o valor vem do servidor). Quando o cliente paga na página pagar.html, a baixa entra no fiado sozinha (gatilho
// cobrancas_fiado_baixa) e o cliente desbloqueia. Sem Pix ativo, a Conta Corrente fica como antes.
// Decisões do dono (03/12): link vale 3 dias; "Cobrar todos" só quando alguém mandar; o link oferece só Pix.

const cobFiado = { sondaPara:null, abertas:{}, carregadoEm:0, carregando:false, atual:null };
const COB_FIADO_RELER_MS = 20000;

// Lê, uma vez por login, os recebimentos (o caixa também precisa saber se há Pix ativo) e as cobranças abertas.
// core/login.js zera cobFiado.sondaPara a cada login.
function cobFiadoAtivo(){
  if(!currentUser || !hasPerm('receber-fiado')) return false;
  if(!(typeof isCloudMode==='function' && isCloudMode() && supabaseClient)) return false;
  const quem = String(currentUser.id||currentUser.name||'');
  if(cobFiado.sondaPara!==quem){
    cobFiado.sondaPara = quem; cobFiado.carregadoEm = 0;
    recebimentosCarregar().then(()=>{ if(recebimentosAtivo('pix')) cobFiadoCarregarAbertas(true); });
    return false;
  }
  const ativo = !!recebimentosAtivo('pix');
  if(ativo) cobFiadoCarregarAbertas(false);
  return ativo;
}
function cobFiadoNaTela(){ return activeView==='contas' && typeof contasTab!=='undefined' && contasTab==='fiado'; }
async function cobFiadoCarregarAbertas(forcar){
  if(cobFiado.carregando || (!forcar && Date.now()-cobFiado.carregadoEm < COB_FIADO_RELER_MS)) return;
  cobFiado.carregando = true;
  try{
    const r = await supabaseClient.from('cobrancas').select('origem_id,situacao,expira_em,criada_em')
      .eq('origem','fiado').in('situacao',['criada','aguardando','desconhecida']).order('criada_em',{ascending:true});
    if(!r.error){
      const antes = cobFiado.abertas; cobFiado.abertas = {};
      (r.data||[]).forEach(c=>{ cobFiado.abertas[c.origem_id] = c; });
      // O link que deixou de estar aberto pode ter sido pago: relê o saldo do cliente na hora (sem esperar os 30 s).
      const sairam = Object.keys(antes).filter(id=>!cobFiado.abertas[id]);
      if(sairam.length && typeof MembersStore!=='undefined' && MembersStore.refreshOne)
        await Promise.all(sairam.slice(0, 20).map(id=>MembersStore.refreshOne(id).catch(()=>null)));
    }
  }catch(e){ /* sem rede: fica sem selo até a próxima leitura */ }
  cobFiado.carregadoEm = Date.now(); cobFiado.carregando = false;
  if(cobFiadoNaTela()) renderContas();
}
function cobFiadoAberta(memberId){
  const c = cobFiado.abertas[memberId]; if(!c) return null;
  if(c.situacao!=='desconhecida' && c.expira_em && new Date(c.expira_em).getTime() <= Date.now()) return null;
  return c;
}
// Selo ao lado da situação do cliente na lista.
function cobFiadoSelo(m){
  if(!m || !recebimentosAtivo('pix')) return '';
  const c = cobFiadoAberta(m.id); if(!c) return '';
  return c.situacao==='desconhecida'
    ? ' <span class="cobf-selo is-conferir">Conferindo</span>'
    : ` <span class="cobf-selo">Link enviado · vence ${h(recebimentosDataBR(c.expira_em))}</span>`;
}
// Botões da barra da Conta Corrente.
function cobFiadoBotoes(selected){
  if(!cobFiadoAtivo()) return '';
  const pode = selected && Number(selected.debt) > TOLERANCIA_CENTAVO;
  return `<button class="op-btn" data-cob-fiado onclick="${selected?`cobFiadoAbrir(${jsArg(selected.id)})`:''}" ${pode?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.pix}</span> Cobrar por Pix</button><button class="op-btn" data-cob-todos onclick="cobFiadoTodos()"><span class="b-ic" aria-hidden="true">${ICN.send}</span> Cobrar todos</button>`; // 04/12: ícone como os botões ao lado
}

/* ---------- Um cliente ---------- */
function cobFiadoAbrir(memberId){
  const m = (state.members||[]).find(x=>x.id===memberId); if(!m) return;
  const c = cobFiadoAberta(m.id);
  const aviso = !c ? '' : c.situacao==='desconhecida'
    ? '<p class="cobf-aviso">A cobrança anterior está sem resposta do fornecedor. O administrador confere em Financeiro › Cobranças.</p>'
    : `<p class="cobf-aviso">Já há um link aberto (vence ${h(recebimentosDataBR(c.expira_em))}). Gerar outro cancela o anterior.</p>`;
  // 07/12 (dono escolheu o visual B): faixa com cliente e valor no alto, uma ação principal, rodapé padrão.
  openModal('Cobrar por Pix', `<div class="cobf" id="cobFiadoBox" aria-live="polite">
    ${cobFaixa(m.name, (m.code ? 'cota ' + m.code + ' · ' : '') + 'saldo no sistema', fmt(Number(m.debt)||0))}
    ${aviso}
    <p class="sub">O link vale 3 dias e cobra o saldo do cliente na hora de gerar. Quando ele pagar, a baixa entra no fiado sozinha.</p>
    <p class="wa-erro" id="cobFiadoErro" role="alert"></p>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button><button type="button" class="consumer-save" id="cobFiadoGerar" onclick="cobFiadoGerar(${jsArg(m.id)})">Gerar link</button></div>
  </div>`);
  cobModal();
}
const cobFiadoGerar = singleFlight('cob-fiado-gerar', async function(memberId){
  const b = document.getElementById('cobFiadoGerar'), err = document.getElementById('cobFiadoErro');
  if(b){ b.disabled = true; b.textContent = 'Gerando…'; }
  const r = await recebimentosChamar({ acao:'cobrar_fiado', memberId });
  const box = document.getElementById('cobFiadoBox'); if(!box) return;
  if(r.falha || !r.link){
    if(err) err.textContent = r.falha || REC_FORA_DO_AR;
    if(b){ b.disabled = false; b.textContent = 'Gerar link'; }
    return;
  }
  const m = (state.members||[]).find(x=>x.id===memberId) || { id:memberId, name:'' };
  cobFiado.atual = { memberId, link:r.link, copia:String(r.copiaECola||''), mensagem:r.mensagem, telefone:r.telefone||m.phone||'' };
  cobFiado.abertas[memberId] = { origem_id:memberId, situacao:r.cobranca.situacao, expira_em:r.cobranca.expira_em };
  if(typeof logAction==='function') logAction('Link de Pix do fiado gerado para '+m.name+' ('+fmt((Number(r.cobranca.valor_centavos)||0)/100)+')');
  const campo = (id, rotulo, valor, mono) => `<div class="field"><label for="${id}">${rotulo}</label><div class="cob-copiar"><input id="${id}" class="${mono ? 'is-mono' : ''}" readonly value="${h(valor)}" onfocus="this.select()"><button type="button" onclick="cobFiadoCopiar(document.getElementById('${id}').value)"><span class="b-ic" aria-hidden="true">${ICN.copy}</span> Copiar</button></div></div>`;
  box.innerHTML = `${cobFaixa(m.name, 'vale até ' + recebimentosDataBR(r.cobranca.expira_em), fmt((Number(r.cobranca.valor_centavos)||0)/100))}
    ${r.copiaECola ? campo('cobFiadoCopia', 'Pix copia e cola (Mercado Pago)', r.copiaECola, true) : ''}
    ${campo('cobFiadoLink', 'Link de pagamento', r.link, false)}
    <p class="sub">Quando o cliente pagar, a baixa entra no fiado sozinha.</p>
    <p class="wa-erro" id="cobFiadoErro" role="alert"></p>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Fechar</button><button type="button" class="consumer-save" id="cobFiadoWa" onclick="cobFiadoMandar()"><span class="b-ic" aria-hidden="true">${ICN.chat}</span> Mandar pelo WhatsApp</button></div>`;
  if(cobFiadoNaTela()) renderContas();
});
async function cobFiadoCopiar(texto){
  let ok = false;
  try{ if(navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(texto); ok = true; } }catch(e){ /* sem permissão: tenta o jeito antigo */ }
  if(!ok){
    const t = document.createElement('textarea'); t.value = texto; t.setAttribute('readonly',''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); try{ ok = document.execCommand('copy'); }catch(e){ ok = false; } t.remove();
  }
  toast(ok ? 'Copiado.' : 'Não deu para copiar sozinho: selecione o link e copie.');
}
// O WhatsApp do Commandah (plano Pro, conectado) manda por dentro; senão abre o wa.me com a mensagem pronta.
async function cobFiadoWhatsappDoCommandah(){
  if(!hasPerm('whatsapp') || typeof waPlano!=='function') return false;
  const p = await waPlano();
  return p.pro===true && p.conectado===true;
}
async function cobFiadoEnviarPeloCommandah(m, texto){
  const destino = typeof contaWhatsappDestino==='function' ? await contaWhatsappDestino(m) : null;
  if(!destino) return { ok:false, erro:'O cadastro do cliente não tem um telefone que dê para usar.' };
  const r = await waInvocar({ action:'enviar_texto', jid:destino.jid, texto });
  return r.ok ? { ok:true } : { ok:false, erro:r.erro || 'Não foi possível enviar pelo WhatsApp.' };
}
function cobFiadoWaMe(telefone, texto){
  const d = String(telefone||'').replace(/\D/g,''); if(!d) return false;
  window.open('https://wa.me/'+(d.length<=11 ? '55'+d : d)+'?text='+encodeURIComponent(texto), '_blank');
  return true;
}
const cobFiadoMandar = singleFlight('cob-fiado-mandar', async function(){
  const a = cobFiado.atual; if(!a) return;
  const m = (state.members||[]).find(x=>x.id===a.memberId) || { id:a.memberId, name:'', phone:a.telefone };
  const err = document.getElementById('cobFiadoErro'); if(err) err.textContent = '';
  // 07/12 (dono): a mensagem leva a comanda (itens, conta anterior, total) e o Pix do Mercado Pago desta cobrança.
  if(await cobFiadoWhatsappDoCommandah()){
    const destino = typeof contaWhatsappDestino==='function' ? await contaWhatsappDestino(m) : null;
    if(!destino){ if(err) err.textContent = 'O cadastro do cliente não tem um telefone que dê para usar.'; return; }
    const valor = Math.max(0, arredondaCentavos(Number(m.debt)||0));
    const c = await cobrancaConteudo(m, a.copia ? { brcode:a.copia, mp:true } : { link:a.link });
    const r = await waInvocar({ action:'enviar_conta', jid:destino.jid, texto:c.texto, brcode:c.brcode, qr_png:c.qr, rodape:c.rodape, valor, imagem_png:c.imagem, legenda:c.legenda, member_id:m.id,
      ...(typeof waModeloCorpo==='function' ? waModeloCorpo('cobranca_fiado', { nome:waNomeModelo(m) }) : {}) }); // t-wameta: janela fechada = mensagem pronta
    if(r && r.ok){ toast(r.na_fila && typeof waFilaTexto==='function' ? waFilaTexto(r.espera_s) : 'Cobrança enviada pelo WhatsApp.'); if(typeof logAction==='function') logAction('Cobrança do fiado com Pix do Mercado Pago enviada pelo WhatsApp para '+m.name); return; }
    if(err) err.textContent = (r && r.erro) || 'Não foi possível enviar pelo WhatsApp.';
    return;
  }
  const texto = cobrancaWhatsappTexto(m, false, false, '', 'texto') + '\n' + (a.copia ? a.copia + '\nOu pague pelo link: ' + a.link : a.link);
  if(!cobFiadoWaMe(a.telefone || m.phone, texto) && err) err.textContent = 'Este cliente não tem telefone cadastrado. Copie o link e mande por outro meio.';
});

/* ---------- Todos com saldo ---------- */
function cobFiadoDevedores(){
  return (state.members||[]).filter(m=>!m.archived && Number(m.debt) > TOLERANCIA_CENTAVO && !(typeof memberIsColaborador==='function' && memberIsColaborador(m)))
    .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'pt-BR'));
}
// 06/12 (pedido do dono): "só quem deve há mais de X dias" (padrão 7) e, com o WhatsApp do Commandah conectado,
// a mensagem vai para a fila do servidor (cobranca_mensagens tipo 'lote', migration 20261230000000): sai no ritmo
// que não bloqueia o número (contato frio: 1 a cada 2 min, 15 por hora) e só das 8h às 21h. A tela não precisa
// ficar aberta. Sem WhatsApp do Commandah, mostra os links para copiar, como antes.
const COB_LOTE_POR_HORA = 15;
let cobTodosDias = 7;
function cobFiadoDiasEmAberto(m){
  const open = typeof fiadoOpenDebts==='function' ? fiadoOpenDebts(m) : [];
  if(!open.length || !open[0].at) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(open[0].at).getTime()) / 86400000));
}
function cobFiadoFiltrados(){
  const d = Math.max(0, Math.floor(Number(cobTodosDias)||0));
  return cobFiadoDevedores().filter(m => cobFiadoDiasEmAberto(m) > d || (d===0));
}
function cobFiadoTempoFila(n){
  const horas = n / COB_LOTE_POR_HORA;
  if(n <= 1) return 'na hora';
  if(typeof waMotorMeta==='function' && waMotorMeta()) return 'em poucos minutos'; // t-wameta: API oficial sem o ritmo de 15 por hora
  if(horas < 1) return 'menos de 1 hora';
  return 'cerca de ' + Math.ceil(horas) + ' hora' + (Math.ceil(horas) > 1 ? 's' : '');
}
// 07/12: o mesmo tempo, curto, para o número do topo (15 por hora = 4 minutos cada).
function cobFiadoTempoCurto(n){
  if(n <= 1) return 'na hora';
  if(typeof waMotorMeta==='function' && waMotorMeta()) return 'alguns min'; // t-wameta: API oficial sem o ritmo de 15 por hora
  const min = Math.ceil(n * 60 / COB_LOTE_POR_HORA);
  return min < 60 ? '~' + min + ' min' : '~' + Math.ceil(min / 60) + ' h';
}
// 07/12 (dono escolheu o visual B + a situação de cada devedor do visual C): números no topo (clientes, a receber,
// tempo na fila), dias em botões, lista com a situação na frente de cada nome enquanto os links são gerados.
const COB_TODOS_DIAS = [0, 3, 7, 15, 30];
function cobFiadoTodos(){
  if(!cobFiadoDevedores().length){ toast('Nenhum cliente com saldo para cobrar.'); return; }
  openModal('Cobrar todos por Pix', `<div class="cobf" id="cobTodosBox" aria-live="polite"><div id="cobTodosLista" class="cobf-corpo"></div></div>`);
  cobModal();
  cobFiadoTodosLista();
}
function cobFiadoTodosLista(){
  const alvo = document.getElementById('cobTodosLista'); if(!alvo) return;
  const lista = cobFiadoFiltrados(), d = Math.floor(Number(cobTodosDias)||0);
  const total = lista.reduce((s,m)=>s+(Number(m.debt)||0),0), n = lista.length;
  const dias = `<div class="cob-dias" role="group" aria-label="Só quem deve há mais de"><span>Deve há mais de</span>${COB_TODOS_DIAS.map(x=>`<button type="button" class="cob-pil${x===d?' is-on':''}" aria-pressed="${x===d}" onclick="cobTodosDias=${x};cobFiadoTodosLista()">${x ? x + ' dias' : 'Todos'}</button>`).join('')}</div>`;
  const resumo = `<div class="cob-resumo"><div><b>${n}</b><span>cliente${n===1?'':'s'}</span></div><div><b>${h(fmt(total))}</b><span>a receber</span></div><div><b>${h(cobFiadoTempoCurto(n))}</b><span>na fila do WhatsApp</span></div></div>`;
  if(!n){ alvo.innerHTML = `${resumo}${dias}<p class="sub">Ninguém deve há mais de ${h(String(d))} dias.</p><div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Fechar</button></div>`; return; }
  alvo.innerHTML = `${resumo}${dias}
    <p id="cobTodosProg" class="sub" role="status"></p>
    <ul class="cobf-lista">${lista.map(m=>`<li data-cob-membro="${h(m.id)}"><span class="cobf-nome">${h(m.name)} <small class="sub">${cobFiadoDiasEmAberto(m)} dias</small></span><span class="cobf-dir"><span class="cob-st-lugar">${cobTodosSituacaoInicial(m)}</span><span class="mono">${h(fmt(Number(m.debt)||0))}</span></span></li>`).join('')}</ul>
    <p class="sub">${typeof waMotorMeta==='function' && waMotorMeta() ? 'Sai das 8h às 21h como mensagem pronta da Meta (cerca de R$ 0,04 cada), em poucos minutos.' : `Sai das 8h às 21h, ${COB_LOTE_POR_HORA} por hora.`} Pode fechar esta tela. Colaboradores ficam de fora.</p>
    <div class="consumer-modal-actions" id="cobTodosAcoes"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button><button type="button" class="consumer-save" id="cobTodosConfirmar" onclick="cobFiadoTodosConfirmar()"><span class="b-ic" aria-hidden="true">${ICN.send}</span> Cobrar ${n} cliente${n>1?'s':''}</button></div>`;
}
// 07/12 (dono): a situação aparece desde o início, no canto direito da linha (como na maquete C).
function cobTodosSituacaoInicial(m){
  const c = cobFiadoAberta(m.id);
  const chip = (tipo, texto, titulo) => `<span class="cob-st is-${tipo}"${titulo ? ` title="${h(titulo)}"` : ''}>${h(texto)}</span>`;
  if(c) return c.situacao==='desconhecida' ? chip('aviso', 'Conferir', 'Cobrança anterior sem resposta do fornecedor: confira em Financeiro › Cobranças.') : chip('info', 'Link aberto', 'Vence ' + recebimentosDataBR(c.expira_em) + '. Cobrar de novo cancela o anterior.');
  if(String(m.phone||'').replace(/\D/g,'').length < 10) return chip('aviso', 'Sem telefone', 'Sem celular com DDD no cadastro: o link aparece para copiar.');
  return chip('neutro', 'A cobrar');
}
// Situação no canto direito da linha: ok (na fila / link pronto), info (gerando), aviso (aguardando / sem telefone), erro.
function cobTodosSituacao(memberId, tipo, texto, titulo){
  const li = [...document.querySelectorAll('#cobTodosLista li[data-cob-membro]')].find(x=>x.dataset.cobMembro===String(memberId));
  const lugar = li && li.querySelector('.cob-st-lugar'); if(!lugar) return null;
  lugar.innerHTML = `<span class="cob-st is-${tipo}"${titulo ? ` title="${h(titulo)}"` : ''}>${h(texto)}</span>`;
  return li;
}
const cobFiadoTodosConfirmar = singleFlight('cob-fiado-todos', async function(){
  const lista = cobFiadoFiltrados(), n = lista.length;
  if(!document.getElementById('cobTodosBox') || !n) return;
  const wa = await cobFiadoWhatsappDoCommandah();
  document.querySelectorAll('#cobTodosLista .cob-pil').forEach(b=>{ b.disabled = true; });
  const acoes = document.getElementById('cobTodosAcoes');
  if(acoes) acoes.innerHTML = `<button type="button" class="consumer-back" onclick="closeModal()">Fechar</button>`;
  lista.forEach(m=>cobTodosSituacao(m.id, 'aviso', 'Aguardando'));
  let naFila = 0, falhas = 0;
  for(let i=0; i<n; i++){
    const m = lista[i];
    if(!document.getElementById('cobTodosLista')) return; // fecharam a janela: para
    cobTodosSituacao(m.id, 'info', 'Gerando…');
    const r = await recebimentosChamar({ acao:'cobrar_fiado', memberId:m.id, fila:!!wa, texto:wa ? cobrancaWhatsappTexto(m, false, false, '', 'texto') : undefined }); // 07/12: comanda + Pix do Mercado Pago
    if(!document.getElementById('cobTodosLista')) return;
    if(r.falha || !r.link){ falhas++; cobTodosSituacao(m.id, 'erro', 'Erro', r.falha || REC_FORA_DO_AR); }
    else{
      cobFiado.abertas[m.id] = { origem_id:m.id, situacao:r.cobranca.situacao, expira_em:r.cobranca.expira_em };
      if(r.na_fila){ naFila++; cobTodosSituacao(m.id, 'ok', 'Na fila'); }
      else{
        const li = cobTodosSituacao(m.id, wa ? 'aviso' : 'ok', wa ? 'Sem telefone' : 'Link pronto', wa ? 'Sem telefone que dê para usar: copie o link e mande por outro meio.' : '');
        const valor = li && li.querySelector('.mono');
        if(valor) valor.insertAdjacentHTML('afterend', `<button type="button" class="op-mini" data-link="${h(r.link)}" onclick="cobFiadoCopiar(this.dataset.link)" aria-label="${h('Copiar o link de ' + m.name)}"><span class="b-ic" aria-hidden="true">${ICN.copy}</span> Copiar</button>`);
      }
    }
    const prog = document.getElementById('cobTodosProg'); if(prog) prog.textContent = `${i+1} de ${n}…`;
  }
  const prog = document.getElementById('cobTodosProg');
  if(prog) prog.textContent = `Pronto: ${n-falhas} de ${n} links gerados`+(naFila ? `, ${naFila} na fila do WhatsApp (${cobFiadoTempoFila(naFila)}, das 8h às 21h)` : '')+(falhas ? `, ${falhas} com erro (passe o mouse no Erro para ver o motivo)` : '')+'.';
  if(typeof logAction==='function') logAction(`Cobrar todos por Pix (mais de ${Math.floor(Number(cobTodosDias)||0)} dias): ${n-falhas} links gerados, ${naFila} na fila do WhatsApp`);
  const ac = document.getElementById('cobTodosAcoes');
  if(ac) ac.innerHTML = `<button type="button" class="consumer-save" onclick="closeModal()">Fechar</button>`;
});

// 05/12 (dono): a cobrança do fiado que vai pelo WhatsApp (manual ou automática ao fechar no fiado) leva junto o
// link do Mercado Pago, quando há recebimento de Pix ativo. Gera o link do mesmo jeito do "Cobrar por Pix" (vale
// 3 dias, cancela o anterior; pago, a baixa entra sozinha). Sem Pix ativo ou se falhar, a mensagem sai sem o link.
// 07/12 (dono: "pix do mercado pago, para identificação automática"): devolve o link e o Pix copia e cola da cobrança
// nova ({ link, copia, erro }). Vazio quando não há Pix ativo ou falhou.
async function cobFiadoPixMp(m, texto){
  const nada = { link:'', copia:'', erro:'' };
  if(!m || !(typeof isCloudMode==='function' && isCloudMode() && supabaseClient) || typeof recebimentosAtivo!=='function') return nada;
  if(!(Number(m.debt) > TOLERANCIA_CENTAVO)) return nada;
  try{
    if(!recebimentosAtivo('pix') && typeof recebimentosCarregar==='function') await recebimentosCarregar();
    if(!recebimentosAtivo('pix')) return nada;
    const r = await recebimentosChamar({ acao:'cobrar_fiado', memberId:m.id, texto });
    if(!r || r.falha || !r.link) return { ...nada, erro:(r && r.falha) || '' };
    if(r.cobranca) cobFiado.abertas[m.id] = { origem_id:m.id, situacao:r.cobranca.situacao, expira_em:r.cobranca.expira_em };
    return { link:String(r.link), copia:String(r.copiaECola || ''), erro:'' };
  }catch(e){ return nada; }
}
async function cobFiadoLinkParaMensagem(m){ return (await cobFiadoPixMp(m)).link; }
